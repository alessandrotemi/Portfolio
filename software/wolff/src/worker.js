// Background thread: keeps the page responsive while it computes. One job at a time; results stay here for the exports.
import { runJob, compareJob, plant, revive, lines } from './pipeline.js';
import { writeGcode, readTemplate, repack } from './gcode.js';
import { zones, zoned3mf, mesh3mf, stl } from './threemf.js';
import { dxf, curvesJson } from './curves.js';
import { solidify } from './solidify.js';
import { finish } from './finish.js';
import { MACHINES } from './printers.js';
import { zipSync, strToU8 } from '../vendor/fflate.js';

// finished runs by id; a run and the versions made by editing its surface live in the same thread
const done = new Map(); let template = null, halted = false, seq = 0;
const say = (m, t) => postMessage(m, t || []);

// Toolpath as flat arrays for the viewer: bead ribbons grouped by layer
function pack(tp) {
  let n = 0; for (const l of tp.layers) for (const p of l.paths) n += p.p.length / 2 - (p.closed ? 0 : 1);
  const seg = new Float32Array(5 * n), kind = new Uint8Array(n), start = new Uint32Array(tp.layers.length + 1), z = new Float32Array(tp.layers.length); let o = 0;
  tp.layers.forEach((l, i) => { start[i] = o; z[i] = l.z; for (const p of l.paths) { const q = p.p, m = q.length / 2; for (let a = 0; a < m - (p.closed ? 0 : 1); a++) { const b = (a + 1) % m; seg[5 * o] = q[2 * a]; seg[5 * o + 1] = q[2 * a + 1]; seg[5 * o + 2] = q[2 * b]; seg[5 * o + 3] = q[2 * b + 1]; seg[5 * o + 4] = p.w; kind[o++] = p.k; } } }); start[tp.layers.length] = o;
  return { seg, kind, start, z };
}

const job = async (m, make) => {
  halted = false; const pause = q => { say({ ...q, id: m.id }, q.type === 'field' ? [q.F.f.buffer] : []); return new Promise((ok, no) => setTimeout(() => halted ? no(Object.assign(new Error('stopped'), { code: 'stopped' })) : ok(), 0)); };
  const r = await make(pause); done.set(m.id, r); const path = r.tp ? pack(r.tp) : null, seed = plant(r);
  say({ type: 'done', id: m.id, result: r.result, path, body: r.job.mesh, seed }, [...moved(r.result.fields), ...(path ? Object.values(path).map(a => a.buffer) : []), seed.buffer]); delete r.result.fields; delete r.result.paths;
  if (r.result.later) await drawn(m.id, r);
};
// the lines to print follow on their own
async function drawn(id, r) { await lines(r, q => { say({ ...q, id }); return new Promise(ok => setTimeout(ok, 0)); }); const path = pack(r.tp); say({ type: 'awake', id, path, print: r.result.print }, Object.values(path).map(a => a.buffer)); }
const moved = f => [f.use, f.dens, f.skin, f.stress, f.sign, ...f.disp].map(a => a.buffer);
onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'run') await job(m, p => runJob({ ...m.job, later: true }, p));
    else if (m.type === 'refine') { const from = done.get(m.from); if (!from?.made) throw new Error('notRun'); await job(m, p => runJob({ ...from.origin, ...m.job, from, finish: m.finish, later: true }, p)); }
    else if (m.type === 'revive') { // a saved version comes back: first what is seen, then the toolpath
      const pause = q => { say({ ...q, id: m.id }); return new Promise(ok => setTimeout(ok, 0)); }, r = await revive(m.seed, { views: m.views, path: m.path !== false, say: pause, early: async (result, body) => { say({ type: 'views', id: m.id, result, body }, moved(result.fields)); delete result.fields; delete result.paths; } }); done.set(m.id, r);
      const path = r.tp ? pack(r.tp) : null; say({ type: 'awake', id: m.id, path, print: r.result.print }, path ? Object.values(path).map(a => a.buffer) : []); }
    else if (m.type === 'skin') { // live preview of the surface editor: only the latest request counts
      const n = ++seq; await new Promise(r => setTimeout(r, 0)); if (n !== seq) return; const from = done.get(m.id); if (!from?.made) throw new Error('notRun'); const t = Date.now(), k = from.made.keep, o = { ...k.finish, ...m.finish }, r = await finish(from.made.base, { ...o, cell: m.cell || o.cell, thick: m.thick || 0, field: !!m.field }, null, true); if (n !== seq) return;
      const F = r.field ? { ...r.field, block: null } : null; say({ type: 'skin', id: m.id, seq: m.seq, mesh: r.mesh, thin: r.thin, field: F, volume: r.volume, bodies: r.bodies, cell: r.cell, coarse: !!m.cell, ms: Date.now() - t }, [r.mesh.pos.buffer, r.mesh.nor.buffer, r.mesh.tri.buffer, ...(F ? [F.f.buffer] : []), ...(r.thin ? [r.thin.buffer] : [])]);
    } else if (m.type === 'compare') { halted = false; say({ type: 'compared', id: m.id, list: await compareJob(m.job, q => { say({ ...q, id: m.id }); return new Promise(r => setTimeout(r, 0)); }) }); }
    else if (m.type === 'stop') halted = true; else if (m.type === 'drop') done.delete(m.id);
    else if (m.type === 'template') { const T = readTemplate(new Uint8Array(m.bytes), m.name); say({ type: 'template', id: m.id, info: { name: m.name, printer: T.printer, filament: T.filament, flavour: T.flavour, gcode: !!T.head, project: !!T.project, bed: T.bed } }); }
    else if (m.type === 'export') { if (m.template && template?.key !== m.template.key) template = Object.assign(readTemplate(new Uint8Array(m.template.bytes), m.template.name), { key: m.template.key }); else if (!m.template) template = null; const f = await make(m); say({ type: 'file', id: m.id, ask: m.ask, ...f }, [f.data.buffer]); }
  } catch (e) { say({ type: 'error', id: m.id, ask: m.ask, code: e.code || e.message, data: e.data || {}, stack: String(e.stack || '') }); }
};
async function make({ id, kind, name, app, res, wall, use, finish: touch }) {
  const last = done.get(id); if (last?.made && (kind === 'skinstl' || kind === 'skin3mf')) { const k = last.made.keep, { mesh } = await finish(last.made.base, { ...k.finish, ...touch }), stats = { tris: mesh.tri.length / 3 }; return kind === 'skinstl' ? { name: `${name}.stl`, data: stl([mesh]), stats } : { name: `${name}.3mf`, data: mesh3mf([mesh], name), stats }; }
  const pause = q => { say({ ...q, id }); return new Promise(r => setTimeout(r, 0)); }; if (!last) throw new Error('notRun'); if (!last.tp && last.result.later && ['gcode', 'zones', 'dxf', 'json'].includes(kind)) await lines(last); const { S, s, tp, job, mat, limits } = last, p = job.p, mesh = job.mesh, info = { name, pattern: p.pattern, material: mat.name, mass_g: +last.result.mass.toFixed(2), safety_factor: +last.result.sf.toFixed(2) };
  if (kind === 'gcode') { const useT = template && template.head && app === 'template', g = writeGcode(tp, { mat, template: useT ? template : null, printer: MACHINES[p.machine]?.start || app, machine: p.machine, pace: p.pace, w: p.w, lh: p.lh, name }), stats = { grams: g.grams, time: g.time, metres: g.metres }; return useT && template.files ? { name: `${name}.gcode.3mf`, data: repack(template, g.text, zipSync, strToU8, g), stats } : { name: `${name}.gcode`, data: strToU8(g.text), stats }; }
  if (kind === 'zones') { const Z = zones(tp.design, { rmin: limits.rmin, tmin: limits.tmin, bead: limits.bead }); return { name: `${name}_${app}.3mf`, data: zoned3mf(mesh, Z, { app, name, pattern: p.pattern, walls: p.walls, skins: p.skins, lh: p.lh, template, supports: p.supports !== 'none', bed: MACHINES[p.machine]?.bed }), stats: { zones: Z.zones.map(z => z.name), base: Z.base } }; }
  if (kind === 'dxf') return { name: `${name}_toolpath.dxf`, data: strToU8(dxf(tp)) };
  if (kind === 'json') return { name: `${name}_toolpath.json`, data: strToU8(curvesJson(tp, info)) };
  if (kind === 'shapestl') return { name: `${name}_shape.stl`, data: stl([mesh]), stats: { tris: mesh.tri.length / 3 } };
  if (kind === 'shape3mf') return { name: `${name}_shape.3mf`, data: mesh3mf([mesh], name), stats: { tris: mesh.tri.length / 3 } };
  if (kind === 'vti') return { name: `${name}_fields.vti`, data: strToU8(vti(last, use)) };
  if (kind === 'solid3mf' || kind === 'solidstl') { const m = await solidify(S, s, { wall, res }, f => pause({ type: 'progress', stage: 'solid', f })), stats = { tris: m.meshes.reduce((a, q) => a + q.tri.length / 3, 0), open: m.open }; return kind === 'solidstl' ? { name: `${name}_lattice.stl`, data: stl(m.meshes), stats } : { name: `${name}_lattice.3mf`, data: mesh3mf(m.meshes, name), stats }; }
  throw new Error('unknown');
}
// Voxel fields as a VTK image file, for ParaView, nTop or a script
function vti({ S, s }, use) {
  const { nx, ny, nz, h, org } = S.g, N = nx * ny * nz, put = f => { const a = new Array(N).fill('0'); for (let e = 0; e < S.ne; e++) a[S.fem.eg[e]] = f(e); return a.join(' '); }, arr = (n, f) => `<DataArray type="Float32" Name="${n}" format="ascii">${put(f)}</DataArray>`;
  return `<?xml version="1.0"?>\n<VTKFile type="ImageData" version="1.0" byte_order="LittleEndian"><ImageData WholeExtent="0 ${nx} 0 ${ny} 0 ${nz}" Origin="${org.join(' ')}" Spacing="${h} ${h} ${h}"><Piece Extent="0 ${nx} 0 ${ny} 0 ${nz}"><CellData Scalars="infill_density">${arr('part', e => S.fr[e].toFixed(3))}${arr('infill_density', e => s.r[e].toFixed(4))}${arr('skin_mm', e => (S.col[e] >= 0 ? s.t[S.col[e]] : 0).toFixed(3))}${arr('strength_used', e => use[S.fem.eg[e]].toFixed(4))}</CellData></Piece></ImageData></VTKFile>`;
}
