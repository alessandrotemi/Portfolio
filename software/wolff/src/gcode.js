// G-code writer. Start and end sequences come from a file the user sliced with their own slicer (template), which keeps
// the calibrations of their machine. For three Prusa printers there is also a plain built-in sequence.
import { length } from './poly.js';
import { T } from './toolpath.js';
import { MACHINES } from './printers.js';
import { unzipSync, strFromU8 } from '../vendor/fflate.js';

export const PRINTERS = {
  marlin: { name: 'Marlin', flavour: 'prusa', bed: [220, 220, 250], retract: 1, rspeed: 35, travel: 150, acc: [1000, 700, 1200], start: c => `G90\nM83\nM140 S${c.bed}\nM104 S150\nM190 S${c.bed}\nG28\nM109 S${c.noz}\nG92 E0\nG1 Z2 F600\nG1 X10 Y5 F4200\nG1 Z0.28 F600\nG1 X100 E10 F1200\nG1 X100 Y5.4 F1200\nG1 X10 E10 F1200\nG92 E0\nG1 Z2 F600` },
  mk4s: { name: 'Prusa MK4 / MK4S', flavour: 'prusa', bed: [250, 210, 220], retract: 0.7, rspeed: 35, travel: 300, acc: [2500, 1500, 4000], start: (c, b) => `M17\nM862.3 P "MK4S"\nM555 X${b[0]} Y${b[1]} W${b[2] - b[0]} H${b[3] - b[1]}\nG90\nM83\nM140 S${c.bed}\nM104 S170\nM109 R170\nG28\nM190 S${c.bed}\nG29 P1\nG29 P1 X0 Y0 W50 H20 C\nG29 P3.2\nG29 P3.13\nG29 A\nM104 S${c.noz}\nG0 X0 Y-4 Z15 F4800\nM109 S${c.noz}\nG92 E0\nG0 E7 X15 Z0.2 F500\nG0 X25 E4 F500\nG0 X35 E4 F650\nG0 X45 E4 F800\nG0 X48 Z0.05 F8000\nG0 X51 Z0.2 F8000\nG92 E0\nM221 S100` },
  mk3s: { name: 'Prusa i3 MK3S / MK3S+', flavour: 'prusa', bed: [250, 210, 210], retract: 0.8, rspeed: 35, travel: 180, acc: [1000, 800, 1250], start: c => `M862.3 P "MK3S"\nG90\nM83\nM104 S${c.noz}\nM140 S${c.bed}\nM190 S${c.bed}\nM109 S${c.noz}\nG28 W\nG80\nG1 Z0.2 F720\nG1 Y-3 F1000\nG92 E0\nG1 X60 E9 F1000\nG1 X100 E12.5 F1000\nG92 E0` },
  mini: { name: 'Prusa MINI / MINI+', flavour: 'prusa', bed: [180, 180, 180], retract: 3.2, rspeed: 70, travel: 150, acc: [1250, 800, 1250], start: c => `M862.3 P "MINI"\nG90\nM83\nM104 S170\nM140 S${c.bed}\nM109 R170\nM190 S${c.bed}\nG28\nG29\nM104 S${c.noz}\nG92 E0\nG1 Y-2 X179 F2400\nG1 Z3 F720\nM109 S${c.noz}\nG1 X170 F1000\nG1 Z0.2 F720\nG1 X110 E8 F900\nG1 X40 E10 F700\nG92 E0` }
};
const END = (p, z) => `G1 E-1 F2100\nG1 Z${Math.min(p.bed[2], z + 5).toFixed(2)} F720\nM104 S0\nM140 S0\nM107\nG1 X${(p.bed[0] - 10)} Y${p.bed[1] - 10} F4200\nM84`;

const LAYER = /^; ?(CHANGE_LAYER|LAYER_CHANGE)\s*$/m;
// Reads a sliced file (.gcode or .gcode.3mf): machine blocks, settings, bed. Throws a readable message if it is not usable.
export function readTemplate(bytes, name = '') {
  let files = null, text;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) { files = unzipSync(bytes); const g = Object.keys(files).find(k => /Metadata\/plate_\d+\.gcode$/.test(k)); const c = files['Metadata/project_settings.config']; text = g ? strFromU8(files[g]) : null; if (!g && !c) throw new Error('noPrinter'); const T0 = { name, files, project: c ? JSON.parse(strFromU8(c)) : null, app: application(files) }; if (!text) return finish(T0, T0.project, null); return finish(T0, T0.project, text); }
  text = strFromU8(bytes.subarray(0, 4)) === 'GCDE' ? null : strFromU8(bytes); if (text === null) throw new Error('binaryGcode');
  return finish({ name, files: null, project: null, app: null }, null, text);
}
function application(files) { const m = files['3D/3dmodel.model'] && strFromU8(files['3D/3dmodel.model'].subarray(0, 4000)).match(/name="Application">([^<]*)</); return m ? m[1] : null; }
function finish(t, project, text) {
  const cfg = {}; if (project) for (const [k, v] of Object.entries(project)) cfg[k] = Array.isArray(v) ? v.join(',') : String(v);
  if (text) { for (const m of text.matchAll(/^; ([a-z_0-9]+) = (.*)$/gm)) if (!(m[1] in cfg)) cfg[m[1]] = m[2]; }
  const num = (...k) => { for (const q of k) if (cfg[q] !== undefined) { const v = parseFloat(String(cfg[q]).split(',')[0]); if (!Number.isNaN(v)) return v; } return undefined; };
  t.cfg = cfg; t.flavour = cfg.printable_area || project ? 'bambu' : 'prusa'; const area = (cfg.printable_area || cfg.bed_shape || '').split(',').map(p => p.split('x').map(Number)).filter(p => p.length === 2 && p.every(v => !Number.isNaN(v)));
  t.bed = area.length ? [Math.min(...area.map(p => p[0])), Math.min(...area.map(p => p[1])), Math.max(...area.map(p => p[0])), Math.max(...area.map(p => p[1]))] : null; t.height = num('printable_height', 'max_print_height') || 250;
  t.printer = cfg.printer_model || cfg.printer_settings_id || 'printer'; t.filament = cfg.filament_type ? cfg.filament_type.split(/[,;]/)[0].replace(/"/g, '') : '';
  Object.assign(t, { noz1: num('nozzle_temperature_initial_layer', 'first_layer_temperature'), noz: num('nozzle_temperature', 'temperature'), diameter: num('filament_diameter') || 1.75, ratio: num('filament_flow_ratio', 'extrusion_multiplier') || 1, maxflow: num('filament_max_volumetric_speed'), nozzle: num('nozzle_diameter') || 0.4, density: num('filament_density'), retract: num('filament_retraction_length', 'retraction_length', 'retract_length'), rspeed: num('retraction_speed', 'retract_speed'), travel: num('travel_speed') });
  if (!text) { t.head = null; return t; }
  if (cfg.use_relative_e_distances === '0') throw new Error('absoluteE');
  const L = text.match(LAYER); if (!L) throw new Error('noFirstLayer');
  t.head = text.slice(0, L.index);
  // tail: everything after the last printing move
  const lines = text.slice(L.index).split('\n'); let last = -1, z = 0; for (let i = 0; i < lines.length; i++) { const l = lines[i]; if (/^G[0123] /.test(l) && /E\d*\.?\d+/.test(l) && !/E-/.test(l) && /[XY]/.test(l)) last = i; } let mz = 0; for (let i = 0; i <= last; i++) { const m = lines[i].match(/^; ?(?:Z_HEIGHT: ?|Z:)([\d.]+)/); if (m) mz = Math.max(mz, +m[1]); } void z;
  t.maxZ = mz || num('max_z_height') || +(text.match(/max_z_height: ([\d.]+)/) || [])[1] || 0; if (!t.maxZ) throw new Error('readTemplate');
  t.foot = lines.slice(last + 1).filter(l => !/^; (WIPE_START|WIPE_END)/.test(l)).join('\n'); const cb = t.foot.indexOf('; CONFIG_BLOCK_START'); void cb;
  return t;
}

const F = v => v.toFixed(3).replace(/\.?0+$/, ''), F5 = v => v.toFixed(5).replace(/^0\./, '.').replace(/^-0\./, '-.');
// line speeds of a machine by type of line; pace: 0.6 careful, 1 normal, 1.4 quick
const speeds = (key, pace = 1) => { const [a, b, c, d] = (MACHINES[key]?.v || [60, 110, 120, 120]).map(v => v * pace); return { [T.OUTER]: a, [T.INNER]: b, [T.EXTRA]: 0.9 * b, [T.SOLID]: c, [T.INFILL]: d, [T.SKIRT]: 40, [T.SUPPORT]: 0.8 * d, [T.ROOF]: 0.6 * c }; };
const NAME = { bambu: ['Outer wall', 'Inner wall', 'Inner wall', 'Internal solid infill', 'Sparse infill', 'Skirt', 'Support', 'Support interface'], prusa: ['External perimeter', 'Perimeter', 'Perimeter', 'Solid infill', 'Internal infill', 'Skirt/Brim', 'Support material', 'Support material interface'] };

export function writeGcode(tp, o) {
  // o: { mat, printer (key) or template, w, lh, name }
  const t = o.template, pr = t ? { flavour: t.flavour, bed: [t.bed[2] - t.bed[0], t.bed[3] - t.bed[1], t.height], x0: t.bed[0], y0: t.bed[1], retract: Math.min(6, t.retract || 0.8), rspeed: t.rspeed || 30, travel: Math.min(500, t.travel || 300), acc: t.flavour === 'bambu' ? [5000, 3000, 8000] : [2500, 1500, 4000] } : { x0: 0, y0: 0, ...PRINTERS[o.printer] };
  const SPEED = speeds(o.machine, o.pace); if (o.machine && MACHINES[o.machine]?.acc && t) pr.acc = [MACHINES[o.machine].acc, 0.5 * MACHINES[o.machine].acc, 8000];
  const mat = o.mat, bambu = pr.flavour === 'bambu', cx = pr.x0 + pr.bed[0] / 2, cy = pr.y0 + pr.bed[1] / 2, A = Math.PI / 4 * (t ? t.diameter : 1.75) ** 2, ratio = t ? t.ratio : 1, flow = Math.min(mat.flow * melt(o.w), t && t.maxflow ? t.maxflow : 99), out = [], N = tp.layers.length, P = (x, y) => [x + cx, y + cy];
  let lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (const l of tp.layers.slice(0, 3)) for (const p of l.paths) for (let i = 0; i < p.p.length; i += 2) { lo = [Math.min(lo[0], p.p[i]), Math.min(lo[1], p.p[i + 1])]; hi = [Math.max(hi[0], p.p[i]), Math.max(hi[1], p.p[i + 1])]; }
  let all = [1e9, 1e9, -1e9, -1e9]; for (const l of tp.layers) for (const p of l.paths) for (let i = 0; i < p.p.length; i += 2) all = [Math.min(all[0], p.p[i]), Math.min(all[1], p.p[i + 1]), Math.max(all[2], p.p[i]), Math.max(all[3], p.p[i + 1])];
  const zmax = tp.layers[N - 1].z; if (all[2] - all[0] > pr.bed[0] - 14 || all[3] - all[1] > pr.bed[1] - 14 || zmax > pr.bed[2]) throw Object.assign(new Error('bedSize'), { code: 'bedSize', data: { a: [all[2] - all[0], all[3] - all[1], zmax].map(Math.ceil).join(' × '), b: pr.bed.map(Math.round).join(' × ') } });
  const box = [lo[0] + cx - 5, lo[1] + cy - 5, hi[0] + cx + 5, hi[1] + cy + 5].map(v => +v.toFixed(1)), noz1 = t && t.noz1 ? t.noz1 : mat.noz + 5, noz = t && t.noz ? t.noz : mat.noz;
  // skirt: two loops around the first layer
  const sk = 4, S = [0, 1].map(k => { const d = sk + k * 0.45, r = 3, [x0, y0, x1, y1] = [lo[0] - d, lo[1] - d, hi[0] + d, hi[1] + d]; return Float64Array.from([x0 + r, y0, x1 - r, y0, x1, y0 + r, x1, y1 - r, x1 - r, y1, x0 + r, y1, x0, y1 - r, x0, y0 + r]); });
  const layers = tp.layers.map((l, i) => i ? l : { ...l, paths: [...S.map(p => ({ k: T.SKIRT, p, closed: true, w: o.w })), ...l.paths] });
  let E = 0, time = 0, x = 0, y = 0, k = -1, wd = -1, feed = 0, vol = 0; const body = [], put = s => body.push(s), marks = [];
  const f = v => { const q = Math.round(v * 60); if (q === feed) return ''; feed = q; return ` F${q}`; };
  layers.forEach((l, i) => {
    marks.push([body.length, time]);
    put(bambu ? '; CHANGE_LAYER' : ';LAYER_CHANGE'); put(bambu ? `; Z_HEIGHT: ${F(l.z)}` : `;Z:${F(l.z)}`); put(bambu ? `; LAYER_HEIGHT: ${F(l.h)}` : `;HEIGHT:${F(l.h)}`);
    if (bambu) { put(`; layer num/total_layer_count: ${i + 1}/${N}`); put(`M73 L${i + 1}`); put(`M991 S0 P${i}`); }
    put('G92 E0'); if (i === 1) { if (noz !== noz1) put(`M104 S${noz}`); put(`M106 S${Math.round(255 * mat.fan / 100)}`); } if (i === 0) { put(bambu ? 'M106 S0' : 'M107'); }
    feed = 0; k = -1; wd = -1; put(`G1 Z${F(l.z)} F${bambu ? 1200 : 720}`); feed = 0;
    // slow down short layers so that plastic can cool
    const plan = l.paths.map(p => { const v = i === 0 ? (p.k === T.SKIRT ? 30 : 35) : SPEED[p.k], area = l.h * (p.w - l.h * (1 - Math.PI / 4)); return { p, v: Math.min(v, flow / area), area }; });
    let raw = 0; for (const q of plan) raw += pathTime(q.p, q.v, pr.acc[q.p.k === T.OUTER ? 1 : 0]) + 0.12; const slow = i && raw < 8 ? Math.max(0.2, raw / 8) : 1;
    for (const { p, v, area } of plan) {
      const q = p.p, [sx, sy] = P(q[0], q[1]), d = Math.hypot(sx - x, sy - y), lift = d > 1.6;
      if (lift) { put(`G1 E-${F5(pr.retract)}${f(pr.rspeed)}`); put(`G1 Z${F(l.z + 0.3)}${f(20)}`); time += 2 * pr.retract / pr.rspeed + 0.05; }
      if (d > 0.02) { put(`G1 X${F(sx)} Y${F(sy)}${f(pr.travel)}`); time += d / pr.travel + pr.travel / pr.acc[2] * (d > 20 ? 1 : 0.4); }
      if (lift) { put(`G1 Z${F(l.z)}${f(20)}`); put(`G1 E${F5(pr.retract)}${f(pr.rspeed)}`); } x = sx; y = sy;
      if (p.k !== k) { k = p.k; put(bambu ? `; FEATURE: ${NAME.bambu[k]}` : `;TYPE:${NAME.prusa[k]}`); put(`M204 ${bambu ? 'S' : 'P'}${i === 0 ? Math.min(800, pr.acc[1]) : k === T.OUTER ? pr.acc[1] : pr.acc[0]}`); }
      const w2 = Math.round(p.w * 100) / 100; if (w2 !== wd) { wd = w2; put(bambu ? `; LINE_WIDTH: ${w2}` : `;WIDTH:${w2}`); }
      const sp = v * slow, e1 = area / A * ratio, n = q.length / 2 + (p.closed ? 1 : 0); let first = true, er = 0;
      for (let j = 1; j < n; j++) { const m = j % (q.length / 2), [ax, ay] = P(q[2 * m], q[2 * m + 1]), dd = Math.hypot(ax - x, ay - y); if (dd < 0.004) continue; const e = dd * e1 + er, s = +e.toFixed(5); er = e - s; put(`G1 X${F(ax)} Y${F(ay)} E${F5(s)}${first ? f(sp) : ''}`); first = false; E += s; x = ax; y = ay; }
      vol += length(q, p.closed) * area; time += pathTime(p, sp, pr.acc[k === T.OUTER ? 1 : 0]);
    }
  });
  const total = time + 60, mins = v => Math.max(0, Math.round(v / 60)); for (let i = marks.length - 1; i >= 0; i--) body.splice(marks[i][0], 0, `M73 P${Math.round(100 * marks[i][1] / total)} R${mins(total - marks[i][1])}`);
  const grams = vol * mat.rho / 1000, hms = `${Math.floor(total / 3600)}h ${Math.floor(total / 60) % 60}m ${Math.floor(total) % 60}s`;
  if (t) {
    let h = t.head.replace(/^(; total layer number: ?)\d+/m, `$1${N}`).replace(/^(; total layers count = )\d+/m, `$1${N}`).replace(/^(; max_z_height: ?)[\d.]+/m, `$1${zmax.toFixed(2)}`).replace(/^; model printing time: .*$/m, `; model printing time: ${hms}; total estimated time: ${hms}`);
    // bed levelling limited to the footprint of the reference part: move it under this part
    h = h.replace(/^(\s*G29 A\d? X)[-\d.]+ Y[-\d.]+ I[-\d.]+ J[-\d.]+/gm, `$1${box[0]} Y${box[1]} I${+(box[2] - box[0]).toFixed(1)} J${+(box[3] - box[1]).toFixed(1)}`).replace(/^(\s*M555 X)[-\d.]+ Y[-\d.]+ W[-\d.]+ H[-\d.]+/gm, `$1${box[0]} Y${box[1]} W${+(box[2] - box[0]).toFixed(1)} H${+(box[3] - box[1]).toFixed(1)}`);
    out.push(h.replace(/^; generated by .*$/m, m => m + '\n; toolpath replaced by Wolff'), 'G90\nM83');
  } else out.push(`; generated by Wolff\n; ${o.name || ''}\n; estimated printing time (normal mode) = ${hms}\n; filament used [g] = ${grams.toFixed(2)}`, pr.start({ bed: mat.bed, noz: noz1 }, box));
  out.push(body.join('\n')); if (t) {
    // absolute Z moves of the end sequence refer to the height of the reference part
    const dz = zmax - t.maxZ, foot = t.foot.split('\n').map(l => { if (!/^\s*G[01] /.test(l)) return l; return l.replace(/Z([\d.]+)/, (m, v) => +v >= t.maxZ - 0.011 ? 'Z' + Math.min(t.height, +v + dz).toFixed(2) : m); });
    // plain position moves left from the last wipe would drag the nozzle over this part
    const cut = foot.findIndex(l => /^;/.test(l) || /^\s*M/.test(l)); out.push(`G1 E-${pr.retract} F1800`, `G1 Z${Math.min(t.height, zmax + 0.6).toFixed(2)} F1200`, foot.slice(Math.max(0, cut)).join('\n'));
  } else out.push(END(pr, zmax));
  return { text: out.join('\n') + '\n', grams, metres: E / 1000, time: total, layers: N, bounds: all };
}
// a wider nozzle melts more per second
const melt = w => Math.pow(Math.max(0.2, w / 1.125) / 0.4, 0.8);
// Minutes of printing without writing the file: same speeds, same limits
export function printTime(tp, o) {
  const V = speeds(o.machine, o.pace), a = MACHINES[o.machine]?.acc || 2500, flow = o.mat.flow * melt(o.w); let s = 60; tp.layers.forEach((l, i) => { let t = 0; for (const p of l.paths) { const area = l.h * (p.w - l.h * (1 - Math.PI / 4)), v = Math.min(i ? V[p.k] : 35, flow / area); t += pathTime(p, v, p.k === T.OUTER ? 0.5 * a : a) + 0.12; } s += Math.max(t, i ? 8 : 0); }); return s / 60;
}
function pathTime(p, v, a) { // trapezoid between corners; junction speed from the turning angle
  const q = p.p, n = q.length / 2, m = n + (p.closed ? 0 : -1); let t = 0, vin = 0; const c = []; for (let i = 0; i < m; i++) { const j = (i + 1) % n; c.push([q[2 * j] - q[2 * i], q[2 * j + 1] - q[2 * i + 1]]); }
  for (let i = 0; i < c.length; i++) { const l = Math.hypot(c[i][0], c[i][1]); if (l < 1e-6) continue; let vo = 0; if (i + 1 < c.length) { const d = c[i + 1], k = Math.hypot(d[0], d[1]) || 1, co = (c[i][0] * d[0] + c[i][1] * d[1]) / (l * k); vo = v * Math.max(0.08, Math.min(1, (co + 0.1) / 1.05)); } vo = Math.min(vo, Math.sqrt(vin * vin + 2 * a * l)); const pk = Math.min(v, Math.sqrt((2 * a * l + vin * vin + vo * vo) / 2)), d1 = (pk * pk - vin * vin) / (2 * a), d2 = (pk * pk - vo * vo) / (2 * a); t += Math.max(0, pk - vin) / a + Math.max(0, pk - vo) / a + Math.max(0, l - Math.max(0, d1) - Math.max(0, d2)) / Math.max(pk, 1); vin = vo; } return t;
}
// Puts new G-code inside the user's own .gcode.3mf, so that Bambu Studio can open and send it. md5(bytes) -> hex
export function repack(template, text, zipSync, strToU8, stats) {
  const f = {}; for (const [k, v] of Object.entries(template.files)) if (!/\.png$/.test(k)) f[k] = v; const g = Object.keys(f).find(k => /plate_\d+\.gcode$/.test(k)), b = strToU8(text); f[g] = b; f[g + '.md5'] = strToU8(md5(b).toUpperCase());
  const s = f['Metadata/slice_info.config']; if (s) f['Metadata/slice_info.config'] = strToU8(strFromU8(s).replace(/(key="prediction" value=")\d+/, `$1${Math.round(stats.time)}`).replace(/(key="weight" value=")[\d.]+/, `$1${stats.grams.toFixed(2)}`).replace(/used_m="[\d.]+"/, `used_m="${stats.metres.toFixed(2)}"`).replace(/used_g="[\d.]+"/, `used_g="${stats.grams.toFixed(2)}"`));
  return zipSync(f, { level: 6 });
}
export function md5(b) {
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0), R = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21], n = b.length, L = ((n + 8 >> 6) + 1) * 64, m = new Uint8Array(L); m.set(b); m[n] = 128; const dv = new DataView(m.buffer); dv.setUint32(L - 8, n * 8, true); dv.setUint32(L - 4, Math.floor(n / 536870912), true);
  let a = 0x67452301, c = 0xefcdab89 | 0, d = 0x98badcfe | 0, e = 0x10325476; const W = new Int32Array(16);
  for (let o = 0; o < L; o += 64) { for (let i = 0; i < 16; i++) W[i] = dv.getInt32(o + 4 * i, true); let A = a, B = c, C = d, D = e; for (let i = 0; i < 64; i++) { let F, g; if (i < 16) { F = (B & C) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) & 15; } else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) & 15; } else { F = C ^ (B | ~D); g = (7 * i) & 15; } F = (F + A + K[i] + W[g]) | 0; A = D; D = C; C = B; const s = R[(i >> 4) * 4 + (i & 3)]; B = (B + ((F << s) | (F >>> (32 - s)))) | 0; } a = (a + A) | 0; c = (c + B) | 0; d = (d + C) | 0; e = (e + D) | 0; }
  return [a, c, d, e].map(v => [0, 8, 16, 24].map(s => ((v >>> s) & 255).toString(16).padStart(2, '0')).join('')).join('');
}
