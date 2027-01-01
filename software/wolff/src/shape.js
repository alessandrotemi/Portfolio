// First stage: the shape of the part. Carves the design domain down to the volume its loads need, then refines shape,
// skin and infill together, and returns a clean closed mesh with supports and loads still attached to their faces.
import { Study } from './study.js';
import { Topology } from './topology.js';
import { Coupled } from './coupled.js';
import { manifold, toSolid, fromSolid, shapeMesh } from './surface.js';
import { bounds, volume } from './geometry.js';

// Gives every triangle an id that says which selections it belongs to, so that selections survive the change of mesh
export function tagFaces(job) {
  const n = job.mesh.tri.length / 3, sig = new Array(n).fill(''), sets = [...job.fixed.map(f => f.tris), ...job.cases.flatMap(c => c.loads.filter(l => l.tris).map(l => l.tris)), ...(job.keep || []), ...(job.open || [])];
  sets.forEach((s, i) => s.forEach(t => sig[t] += i + ',')); const ids = new Map([['', 0]]), tag = sig.map(s => { if (!ids.has(s)) ids.set(s, ids.size); return ids.get(s); });
  return { tag: Uint32Array.from(tag), of: sets.map((_, i) => new Set([...ids].filter(([s]) => s.split(',').includes(String(i))).map(([, v]) => v))) };
}
export function retag(job, tags, patch) { // same job on another mesh
  let i = 0; const next = () => { const s = tags.of[i++], o = []; for (let t = 0; t < patch.length; t++) if (patch[t] > 0 && s.has(patch[t])) o.push(t); return o; };
  const fixed = job.fixed.map(f => ({ ...f, tris: next() })), cases = job.cases.map(c => ({ ...c, loads: c.loads.map(l => l.tris ? { ...l, tris: next() } : l) })), keep = (job.keep || []).map(next), open = (job.open || []).map(next); return { fixed, cases, keep, open, keepFaces: keep };
}

// Room to grow: the part plus a box around it, cut back wherever something else has to fit.
// grow: millimetres on each side { x0, x1, y0, y1, z1 }; planes: [{ n, at }] nothing beyond; holes: [{ at, axis, r }] kept clear
export async function envelope(job, tags, o) {
  const w = await manifold(), b = bounds(job.mesh), g = o.grow, e = 0.05, { s: part, id } = toSolid(w, job.mesh, tags.tag), size = [b.size[0] + g.x0 + g.x1, b.size[1] + g.y0 + g.y1, b.size[2] + g.z1];
  let box = w.Manifold.cube(size).translate([b.lo[0] - g.x0, b.lo[1] - g.y0, b.lo[2]]);
  for (const p of o.planes) box = box.trimByPlane(p.n.map(v => -v), -(p.at[0] * p.n[0] + p.at[1] * p.n[1] + p.at[2] * p.n[2]) + e);
  const L = 4 * Math.hypot(...size); for (const h of o.holes) { const c = w.Manifold.cylinder(L, h.r, h.r, 48, true), a = h.axis, ry = Math.acos(Math.max(-1, Math.min(1, a[2]))) * 180 / Math.PI, rz = Math.atan2(a[1], a[0]) * 180 / Math.PI; box = box.subtract(c.rotate([0, ry, 0]).rotate([0, 0, rz]).translate(h.at)); }
  const all = w.Manifold.union(part, box), r = fromSolid(all, id); return { mesh: r.mesh, patch: r.patch.map(p => Math.max(0, p)) };
}

// How much work each precision level puts in: voxels, starting volumes, steps per start, steps on the winner, fine steps.
// swift, for a phone: larger steps, and the design is sharpened before its first real body instead of after it
export const EFFORT = {
  swift:    { coarse: 11000, starts: [0.52], explore: 0, finish: 28, fine: 0, first: [13, 9], sharp: [[30, 8]], stride: 1.6 },
  fast:     { coarse: 18000, starts: [0.56], explore: 0, finish: 45, fine: 0 },
  balanced: { coarse: 38000, starts: [0.58, 0.42], explore: 22, finish: 60, fine: 0 },
  maximum:  { coarse: 45000, starts: [0.6, 0.47, 0.36], explore: 26, finish: 10, fine: 110000, polish: 100 }
};

export async function shape(job, o, say = async () => {}, tick = async () => {}) {
  // o: { mat, limits, pattern, sf, cycles, buckling, effort, member, keep, overhang, envelope }
  const tags = tagFaces(job), E = o.effort; let dom = { mesh: job.mesh, patch: tags.tag };
  if (o.envelope) dom = await envelope(job, tags, o.envelope);
  const J = retag(job, tags, dom.patch), mk = async (cells, clear) => { const S = new Study({ member: o.member, lean: o.lean, mesh: dom.mesh, ...J, mat: o.mat, pattern: o.pattern === 'lines' ? 'gyroid' : o.pattern, target: cells, limits: o.limits, cycles: o.cycles, useBuckling: o.buckling, clear }); await S.init(); return S; };
  const cfg = { member: o.member, keep: o.keep, overhang: o.overhang, props: o.props }, first = { ...cfg, overhang: o.overhang || o.props > 0 }; /* where supports have a price the layouts start without any; the refinement adds the ones that pay off */ const own = Math.abs(volume(job.mesh)), more = Math.min(2.6, Math.pow(Math.abs(volume(dom.mesh)) / own, 0.65)); // room to grow needs more voxels for the same detail
  let S = await mk(E.coarse * more), T = new Topology(S, first), r, v = 1; const full = S.vol * o.mat.rho / 1000, rel = Math.min(1, own / S.vol), base = T.vsolid + 0.1 * rel, starts = [];
  // 1. carve: the stiffest layout with less and less material. The layouts met on the way are the starting shapes
  const goals = [...new Set(E.starts.map(q => Math.min(0.92, Math.max(q * rel, base))))].sort((a, b) => b - a), less = (v, V) => Math.max(V, v > 0.5 ? v - 0.04 * (E.stride || 1) : v * (1 - 0.08 * (E.stride || 1))); let steps = 5 * goals.length, k = 0; for (let q = 1; q > goals.at(-1); steps++) q = less(q, goals.at(-1));
  const show = (stage, f, m, sf, phi, extra) => say({ stage, f, mass: m, sf, S, phi, ...extra });
  for (const V of goals) {
    while (v > V) { v = less(v, V); r = await T.step(v, { beta: 2, tick }); await show('carve', ++k / steps, r.v * full, r.sf, T.phi); }
    T.opt.reset(); for (let i = 0; i < 5; i++) { r = await T.step(V, { beta: 4, delta: 0.15, tick }); await show('carve', ++k / steps, r.v * full, r.sf, T.phi); } T.opt.reset();
    starts.push({ V, x: T.x.slice(), sf: r.sf }); if (!o.mass && r.sf < 0.7 * o.sf) break; // thinner layouts would only be weaker
  }
  // 2. each start becomes a printed design: shape, skin and infill move together
  const run = async (C, n, stage, a, b, grow = 1.12) => { let q, mark = 1e9, since = 0; for (let i = 0; i < n; i++) { q = await C.advance({ beta: C.beta || 8, sf: o.sf, slack: o.slack || 2, grow, fixed: o.mass ? o.mass / full : 0, tick }); if (o.mass) { if (q.m < 1.015 * o.mass / full && q.J < (C.best ?? 1e9)) C.best = q.J; } else if (q.sf > 0.97 * o.sf && q.m < (C.best ?? 9)) C.best = q.m; await show(stage, a + (b - a) * (i + 1) / n, q.m * full, q.sf, C.phi, { start: C.no, starts: goals.length }); if (C.best && C.best < 0.996 * mark) { mark = C.best; since = 0; } else if (C.best && ++since >= 14 && (o.mass || Math.abs(q.g) < 0.03)) break; } return q; };
  let ref = null; const settle = async C => { if (o.mass) { C.t.fill(0.15); C.r.fill(0.1); C.Cref = ref; return; } for (let n = 0; n < 5; n++) r = await C.equalise({ sf: o.sf, tick }); };
  const list = []; for (const [i, s] of starts.entries()) { const C = new Coupled(S, cfg); C.no = i; C.start(s.x); await settle(C); if (E.explore) await run(C, E.explore, 'explore', i / starts.length, (i + 1) / starts.length); ref ||= C.Cref; C.score = C.best ?? 1e8 + i; list.push(C); }
  let C = list.sort((a, b) => a.score - b.score)[0], best = null, mark; const tried = list.map(q => ({ volume: starts[q.no].V, mass: q.best && !o.mass ? q.best * full : null }));
  const rough = { ...o.finish, cell: E.first ? o.finish.cell : Math.max(o.finish.cell, 0.9) }, cast = () => { const D = C.fields(C.beta || 8); return cast_({ finish: rough, member: o.member, feet: !!o.overhang, job, tags, dom, S, t: D.t, r: D.r, phi: C.phi.slice(), solid: C.solid, busy: C.fi?.map(v => v * o.sf), own, info: { sf: r.sf, mass: r.m * full, gray: r.gray, h: S.g.h, cells: S.ne, tried } }); };
  // the emptier the layout, the more the drawing on the screen and the real body differ: the best few are finished and compared as bodies
  // a real body that lost a branch on the way: where the design carries load through half-present material, that becomes firm
  const mend = async (M, q) => { for (const gain of [1.6, 2.4]) { if (o.mass || q.sf > 0.65 * o.sf || !M.keep.busy) break; let M1, q1; try { M1 = await firm(M, gain); q1 = await o.judge(M1); } catch { break; } if (q1.score < q.score) { M = M1; q = q1; } } return [M, q]; };
  const sharper = async (beta, n, grow) => { C.beta = beta; C.opt.reset(); C.mv = 0.05; C.best = null; r = await run(C, n, 'sharpen', 0, 1, grow); };
  const finals = o.judge && !o.mass ? Math.min(E.finals || 1, list.length) : 1; if (finals === 1) r = await run(C, E.finish, 'refine', 0, 1); else { let top = null; for (let i = 0; i < finals; i++) { if (E.spare && top?.q.sf > 0.65 * o.sf) break; /* the second one is only there in case the first one breaks */ C = list[i]; r = await run(C, E.finish, 'refine', E.spare ? 0 : i / finals, E.spare ? 1 : (i + 1) / finals); if (E.first) await sharper(...E.first, 1.04); let M = await cast(), q = await o.judge(M); [M, q] = await mend(M, q); if (!top || q.score < top.q.score) top = { C, r, M, q }; } ({ C, r } = top); best = top.M; mark = top.q; }
  // 3. at the highest precision the best start is worked out again from its layout, on a finer grid. Carrying the finished
  // design over does not work as well: thin walls fall between the voxels and the search spends its steps repairing them
  if (E.fine * more > 1.3 * S.ne) {
    const s0 = S, V = starts[C.no].V, x0 = starts[C.no].x, no = C.no; S = await mk(E.fine * Math.min(more, 1.5), s0.clear); T = new Topology(S, first); T.x.set(resample(s0, x0, S)); T.v = V;
    for (let i = 0; i < 9; i++) { r = await T.step(V, { beta: i < 4 ? 2 : 4, delta: 0.15, tick }); await show('polish', 0.12 * (i + 1) / 9, r.v * full, r.sf, T.phi); }
    C = new Coupled(S, cfg); C.no = no; C.start(T.x); await settle(C); r = await run(C, E.polish, 'polish', 0.12, 1);
  }
  // 4. half-present material vanishes in the real shape. Each candidate becomes a real body and is measured as such: the design
  // as it is, then with a sharper line between full and empty, and sharper again only if the real body turns out too weak
  const final = m => m.keep.finish.cell === o.finish.cell ? m : cast_({ ...m.keep, finish: o.finish });
  if (E.first && !best) await sharper(...E.first, 1.04);
  best ||= await cast(); if (!o.judge) return final(best); if (!mark) [best, mark] = await mend(best, await o.judge(best)); let worse = 0;
  for (const [beta, n] of E.sharp || [[13, 14], [24, 14], [40, 16]]) {
    if (beta > 13 && (o.mass || mark.sf > 0.75 * o.sf)) break; await sharper(beta, n, beta > 13 ? 1.12 : 1.04);
    let M = await cast(), q = await o.judge(M); [M, q] = await mend(M, q); if (q.score < mark.score) { best = M; mark = q; worse = 0; } else if (++worse > 1) break;
  }
  return final(best);
}
// density in 255 steps: a saved shape is then drawn again exactly as it was
const crisp = phi => phi.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255) / 255);
async function cast_(k) {
  await k.S.wake(); const whole = k.S.pieces === 1; let M; for (let i = 0; i < 4; i++) {
    if (whole) k.phi = bridge(k.S, k.phi, (k.member || 3) * (1 + 0.35 * i)); k.phi = crisp(k.phi); M = await shapeMesh(k.S, k.phi, k.dom.patch, { domain: k.dom.mesh, solid: k.solid, feet: k.feet, finish: k.finish });
    // the drawing of the surface can still cut a branch that was only half there: such branches are made firmer, then drawn again
    if (!whole || M.bodies === 1 || i === 3) break; const { fr } = k.S; k.phi = k.phi.map((v, e) => fr[e] > 0.1 && v > 0.12 ? Math.min(1, v * (1.35 + 0.15 * i) + 0.05) : v);
  }
  M.mesh.patch = Int8Array.from(M.patch, v => v < 0 ? -1 : 0); return { mesh: M.mesh, patch: M.patch, ...retag(k.job, k.tags, M.patch), ratio: M.volume / k.own, info: { ...k.info, lost: M.lost, open: M.open }, keep: k, base: M.base };
}
// Separate feet or pads can each carry their own load and still be useless: a part has to come out in one piece. The islands
// that hold something are joined to the largest one along the path that already has most material
function bridge(S, phi, member) {
  const { ne, fr } = S, { nx, ny, nz, h } = S.g, { eg, emap } = S.fem, X = nx * ny, N = X * nz, on = e => phi[e] > 0.5 && fr[e] > 0.3, st = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([a, b, c]) => a + nx * b + X * c), edge = (q, i) => { const a = q % nx, b = Math.floor(q / nx) % ny; return i === 0 && a === nx - 1 || i === 1 && !a || i === 2 && b === ny - 1 || i === 3 && !b || q + st[i] < 0 || q + st[i] >= N; };
  const r = Math.max(0.5 * member / h, 2), m = Math.ceil(r); // thinner bars would not survive the smoothing
  for (let round = 0; round < 16; round++) {
    const lab = new Int32Array(ne), size = [0], use = [0]; let n = 0; for (let s = 0; s < ne; s++) { if (lab[s] || !on(s)) continue; n++; const Q = [s]; lab[s] = n; let u = 0; for (let i = 0; i < Q.length; i++) { const e = Q[i]; if (S.pad[e] || S.held?.[e]) u++; for (let d = 0; d < 6; d++) { if (edge(eg[e], d)) continue; const f = emap[eg[e] + st[d]]; if (f >= 0 && !lab[f] && on(f)) { lab[f] = n; Q.push(f); } } } size.push(Q.length); use.push(u); }
    const L = size.map((v, i) => i).filter(i => i && use[i] > 2); if (L.length < 2) return phi; const main = L.reduce((a, b) => size[a] > size[b] ? a : b), dist = new Float32Array(ne).fill(1e9), from = new Int32Array(ne).fill(-1), B = [[]]; for (let e = 0; e < ne; e++) if (lab[e] === main) { dist[e] = 0; B[0].push(e); }
    let hit = -1; for (let b = 0; b < B.length && hit < 0; b++) for (let i = 0; i < (B[b]?.length || 0); i++) { const e = B[b][i]; if (Math.floor(dist[e] * 4) !== b) continue; if (lab[e] && lab[e] !== main && use[lab[e]] > 2) { hit = e; break; } for (let d = 0; d < 6; d++) { if (edge(eg[e], d)) continue; const f = emap[eg[e] + st[d]]; if (f < 0 || fr[f] < 0.4) continue; const c = dist[e] + 0.3 + 1.2 * (1 - phi[f]) + Math.max(0, 1.5 - S.dep[f] / (r * h)); if (c < dist[f] - 1e-4) { dist[f] = c; from[f] = e; const k = Math.floor(c * 4); (B[k] ||= []).push(f); } } }
    if (hit < 0) return phi; phi = phi.slice(); for (let e = hit; e >= 0; e = from[e]) { const q = eg[e], a = q % nx, b = Math.floor(q / nx) % ny, c = Math.floor(q / X); for (let z = -m; z <= m; z++) for (let y = -m; y <= m; y++) for (let x = -m; x <= m; x++) { if (x * x + y * y + z * z > r * r || a + x < 0 || b + y < 0 || c + z < 0 || a + x >= nx || b + y >= ny || c + z >= nz) continue; const f = emap[q + x + nx * y + X * z]; if (f >= 0 && fr[f] > 0.1) phi[f] = Math.max(phi[f], 1); } }
  }
  return phi;
}
// a shape that was saved
export const redraw = k => cast_(k);
// The same design with another finish: what the surface editor asks for
export const refinish = (made, finish) => cast_({ ...made.keep, finish: { ...made.keep.finish, ...finish } });
// Adds material where walls and infill are at their limit and the body is still too weak. More material exactly at the
// weak point does not help if it is already solid there: what is missing is section, so the whole body grows by `more`
// millimetres within a few centimetres of it. points: [x, y, z, depth under the surface]
export async function thicken(made, points, more) {
  const k = made.keep, { g, fem, fr, ne } = k.S, { nx, ny, nz, h, org } = g, X = nx * ny, phi = k.phi.slice(), zone = new Uint8Array(ne), at = e => { const q = fem.eg[e]; return [q % nx, Math.floor(q / nx) % ny, Math.floor(q / X)]; };
  const reach = Math.max(7, 6 * h), n = Math.ceil(reach / h), seen = new Set(); for (const p of points) { const c = [0, 1, 2].map(a => Math.floor((p[a] - org[a]) / h)), key = c.map(v => v >> 1).join(); if (seen.has(key)) continue; seen.add(key); for (let z = -n; z <= n; z++) for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) { const i = c[0] + x, j = c[1] + y, l = c[2] + z; if (i < 0 || j < 0 || l < 0 || i >= nx || j >= ny || l >= nz || x * x + y * y + z * z > n * n) continue; const e = fem.emap[i + nx * (j + ny * l)]; if (e >= 0) zone[e] = 1; } }
  const m = Math.ceil(more / h + 0.5), old = k.phi; for (let e = 0; e < ne; e++) { if (!zone[e] || old[e] > 0.95 || fr[e] < 0.1) continue; const [i, j, l] = at(e); let v = old[e]; for (let z = -m; z <= m; z++) for (let y = -m; y <= m; y++) for (let x = -m; x <= m; x++) { const a = i + x, b = j + y, c = l + z; if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue; const f = fem.emap[a + nx * (b + ny * c)]; if (f < 0 || old[f] <= v) continue; const w = Math.min(1, Math.max(0, more / h + 1 - Math.hypot(x, y, z))); v = Math.max(v, w * old[f]); } phi[e] = v; }
  return cast_({ ...k, phi });
}
// average over the voxel and its 26 neighbours, for changes that should not leave steps behind
function soften(S, v) { const { nx, ny, nz } = S.g, { eg, emap } = S.fem, o = new Float32Array(S.ne); for (let e = 0; e < S.ne; e++) { const q = eg[e], a = q % nx, b = Math.floor(q / nx) % ny, c = Math.floor(q / nx / ny); let s = 0, n = 0; for (let z = Math.max(0, c - 1); z <= Math.min(nz - 1, c + 1); z++) for (let y = Math.max(0, b - 1); y <= Math.min(ny - 1, b + 1); y++) for (let x = Math.max(0, a - 1); x <= Math.min(nx - 1, a + 1); x++) { const f = emap[x + nx * (y + ny * z)]; if (f < 0) continue; const w = S.fr[f] / (1 + Math.abs(x - a)) / (1 + Math.abs(y - b)) / (1 + Math.abs(z - c)); s += w * v[f]; n += w; } o[e] = n ? s / n : v[e]; } return o; }
async function firm(made, gain) {
  const k = made.keep, { fr } = k.S, busy = soften(k.S, soften(k.S, k.busy.map(v => Math.min(v, 1)))), more = soften(k.S, k.phi.map((v, e) => fr[e] < 0.1 || v < 0.08 ? 0 : Math.min(1, busy[e] / 0.15) * Math.max(0, Math.min(1, v * gain + 0.05) - v)));
  return cast_({ ...k, phi: k.phi.map((v, e) => Math.min(1, v + more[e])) });
}
// Takes away what carries nothing. points: [x, y, z, half the width of the voxel it stands for]
export async function trim(made, points) {
  const k = made.keep, { g, fem, ne } = k.S, { nx, ny, nz, h, org } = g, phi = k.phi.slice(); let n = 0;
  for (const p of points) { const lo = [0, 1, 2].map(a => Math.floor((p[a] - p[3] - org[a]) / h)), hi = [0, 1, 2].map(a => Math.floor((p[a] + p[3] - org[a]) / h)); for (let z = Math.max(0, lo[2]); z <= Math.min(nz - 1, hi[2]); z++) for (let y = Math.max(0, lo[1]); y <= Math.min(ny - 1, hi[1]); y++) for (let x = Math.max(0, lo[0]); x <= Math.min(nx - 1, hi[0]); x++) { const e = fem.emap[x + nx * (y + ny * z)]; if (e >= 0 && !k.solid?.[e] && !k.S.pad[e] && phi[e] > 0) { phi[e] = 0; n++; } } }
  if (!n) return made; const cut = soften(k.S, phi.map((v, e) => v - k.phi[e])); return cast_({ ...k, phi: k.phi.map((v, e) => k.solid?.[e] || k.S.pad[e] ? v : phi[e] ? Math.max(0, v + 0.5 * cut[e]) : Math.min(0.4, Math.max(0, v + cut[e]))) });
}
// values of a voxel field on another voxel model of the same domain
export function resample(A, v, B) {
  const g = A.g, em = A.fem.emap, o = new Float32Array(B.ne), b = B.g;
  for (let e = 0; e < B.ne; e++) {
    const q = B.fem.eg[e], X = [q % b.nx, Math.floor(q / b.nx) % b.ny, Math.floor(q / b.nx / b.ny)].map((i, a) => (b.org[a] + (i + 0.5) * b.h - g.org[a]) / g.h - 0.5), f = X.map(Math.floor); let s = 0, n = 0;
    for (let c = 0; c < 8; c++) { const i = f[0] + (c & 1), j = f[1] + (c >> 1 & 1), k = f[2] + (c >> 2); if (i < 0 || j < 0 || k < 0 || i >= g.nx || j >= g.ny || k >= g.nz) continue; const m = em[i + g.nx * (j + g.ny * k)]; if (m < 0) continue; const w = Math.max(1e-3, (c & 1 ? X[0] - f[0] : 1 - X[0] + f[0]) * (c & 2 ? X[1] - f[1] : 1 - X[1] + f[1]) * (c & 4 ? X[2] - f[2] : 1 - X[2] + f[2])); s += w * v[m]; n += w; }
    o[e] = n ? s / n : 0.5;
  }
  return o;
}
