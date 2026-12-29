// Model import: STL (binary, text), OBJ, 3MF, STEP. Always returns a closed-as-possible mesh in millimetres.
import { weld, settle, bounds } from './geometry.js';
import { unzipSync, strFromU8 } from '../vendor/fflate.js';

export async function readModel(file) {
  const ext = file.name.split('.').pop().toLowerCase(), buf = await file.arrayBuffer(); let m;
  if (ext === 'stl') m = stl(buf); else if (ext === 'obj') m = obj(new TextDecoder().decode(buf)); else if (ext === '3mf') m = threemf(new Uint8Array(buf)); else if (ext === 'step' || ext === 'stp') m = await step(new Uint8Array(buf));
  else throw new Error('format');
  if (!m.tri.length) throw new Error('noGeometry');
  const s = Math.max(...bounds(m).size); if (s < 1.5) for (let i = 0; i < m.pos.length; i++) m.pos[i] *= 1000; // metres
  return { mesh: settle(m), face: m.face || null, metres: s < 1.5 };
}
function stl(buf) {
  const v = new DataView(buf), n = buf.byteLength > 84 ? v.getUint32(80, true) : 0;
  if (n && 84 + 50 * n === buf.byteLength) { const s = new Float32Array(9 * n); for (let t = 0, o = 96; t < n; t++, o += 50) for (let i = 0; i < 9; i++) s[9 * t + i] = v.getFloat32(o + 4 * i, true); return weld(s); }
  const s = []; for (const m of new TextDecoder().decode(buf).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) s.push(+m[1], +m[2], +m[3]); return weld(Float32Array.from(s));
}
function obj(t) { const p = [], s = []; for (const l of t.split('\n')) { const w = l.trim().split(/\s+/); if (w[0] === 'v') p.push([+w[1], +w[2], +w[3]]); else if (w[0] === 'f') { const i = w.slice(1).map(q => { const k = parseInt(q); return k < 0 ? p.length + k : k - 1; }); for (let k = 1; k + 1 < i.length; k++) s.push(...p[i[0]], ...p[i[k]], ...p[i[k + 1]]); } } return weld(Float32Array.from(s)); }
function threemf(b) {
  const z = unzipSync(b), P = new DOMParser(), S = [], models = {}; for (const k of Object.keys(z)) if (/\.model$/.test(k)) models['/' + k] = P.parseFromString(strFromU8(z[k]), 'application/xml'); const root = Object.keys(models).find(k => /3dmodel\.model$/.test(k)) || Object.keys(models)[0]; if (!root) throw new Error('empty3mf');
  const unit = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }[models[root].documentElement.getAttribute('unit') || 'millimeter'] || 1, mat = s => s ? s.trim().split(/\s+/).map(Number) : [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], ap = (m, p) => [0, 1, 2].map(a => m[a] * p[0] + m[3 + a] * p[1] + m[6 + a] * p[2] + m[9 + a]);
  const put = (doc, id, T, d) => { const o = [...models[doc].getElementsByTagName('object')].find(e => e.getAttribute('id') === id); if (!o || d > 8) return; const mesh = o.getElementsByTagName('mesh')[0]; if (mesh) { const v = [...mesh.getElementsByTagName('vertex')].map(e => T.reduce((p, m) => ap(m, p), ['x', 'y', 'z'].map(a => +e.getAttribute(a)))); for (const t of mesh.getElementsByTagName('triangle')) for (const a of ['v1', 'v2', 'v3']) S.push(...v[+t.getAttribute(a)].map(q => q * unit)); return; } for (const c of o.getElementsByTagName('component')) put([...c.attributes].find(a => a.localName === 'path')?.value || doc, c.getAttribute('objectid'), [mat(c.getAttribute('transform')), ...T], d + 1); };
  for (const it of models[root].getElementsByTagName('item')) put([...it.attributes].find(a => a.localName === 'path')?.value || root, it.getAttribute('objectid'), [mat(it.getAttribute('transform'))], 0); return weld(Float32Array.from(S));
}
let occt = null;
async function step(bytes) {
  if (!occt) { await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../vendor/occt-import-js.js', import.meta.url).href; s.onload = ok; s.onerror = () => no(new Error('stepReader')); document.head.append(s); }); occt = await window.occtimportjs({ locateFile: f => new URL('../vendor/' + f, import.meta.url).href }); }
  const r = occt.ReadStepFile(bytes, { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.0008, angularDeflection: 0.35 }); if (!r.success) throw new Error('stepBad');
  const s = [], F = []; let f0 = 0; for (const m of r.meshes) { const p = m.attributes.position.array, i = m.index.array, id = new Int32Array(i.length / 3); (m.brep_faces || []).forEach((f, k) => { for (let t = f.first; t <= f.last; t++) id[t] = k; }); for (let t = 0; t < i.length; t += 3) { const q = [i[t], i[t + 1], i[t + 2]].flatMap(v => [p[3 * v], p[3 * v + 1], p[3 * v + 2]]); s.push(...q); F.push(f0 + id[t / 3]); } f0 += (m.brep_faces || []).length || 1; }
  // weld() drops degenerate triangles, so face ids are re-matched on what is left
  const soup = Float32Array.from(s), w = weld(soup), key = (a, b, c) => [a, b, c].map(v => v.toFixed(3)).join(), M = new Map(); for (let t = 0; t < F.length; t++) M.set(key((s[9 * t] + s[9 * t + 3] + s[9 * t + 6]) / 3, (s[9 * t + 1] + s[9 * t + 4] + s[9 * t + 7]) / 3, (s[9 * t + 2] + s[9 * t + 5] + s[9 * t + 8]) / 3), F[t]);
  w.face = new Int32Array(w.tri.length / 3).fill(-1); for (let t = 0; t < w.face.length; t++) { const c = [0, 1, 2].map(a => (w.pos[3 * w.tri[3 * t] + a] + w.pos[3 * w.tri[3 * t + 1] + a] + w.pos[3 * w.tri[3 * t + 2] + a]) / 3), k = key(...c); if (M.has(k)) w.face[t] = M.get(k); } return w;
}
