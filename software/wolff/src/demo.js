// The opening scene: a real run of the optimiser on the wall bracket, recorded by tools/bake-demo.mjs as fields, not as frames.
import { gunzipSync } from '../vendor/fflate.js';
import { Flow, surface } from './flow.js';
import { buildModel } from './models.js';

export function unpack(raw) { // { f, block: positive inside; when: 0 carved first ... 1 last }
  const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), [nx, ny, nz, h, ...org] = Array.from({ length: 7 }, (_, i) => v.getFloat32(4 * i, true)), N = nx * ny * nz, f = new Float32Array(N), block = new Float32Array(N), when = new Float32Array(N); let a = 0, b = 0, c = 0;
  for (let g = 0; g < N; g++) { a += v.getInt16(28 + 2 * g, true); b += v.getInt16(28 + 2 * (N + g), true); c = (c + v.getUint8(28 + 4 * N + g)) & 255; f[g] = a / 400; block[g] = b / 400; when[g] = c / 255; } return { f, block, when, nx, ny, nz, h, org };
}
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10);
// In the drawing thread: at(t) gives the part at moment t, from the whole block (-0.12) to the finished shape (1).
export async function film(geo) {
  const D = await import('../assets/demo-data.js').then(m => unpack(gunzipSync(Uint8Array.from(atob(m.default), c => c.charCodeAt(0))))), N = D.f.length, now = new Float32Array(N), dim = [D.nx, D.ny, D.nz]; { const m0 = geo.x.mark(), a = geo.put(Float32Array, D.when), b = geo.room(4 * N); geo.x.blur(a, b, ...dim, 2.4); D.when.set(geo.f32(a, N)); geo.x.release(m0); }
  // what is still there: the finished part, and everything around it that is carved later
  return t => { const s = 26, k = 2.2, { f, block, when } = D; for (let g = 0; g < N; g++) { const u = f[g], w = block[g]; let v = u; if (t < 1) { const e = s * (when[g] - t), c = e < w ? e : w, d = u > c ? u - c : c - u, q = d < k ? k - d : 0; v = (u > c ? u : c) + q * q / k * 0.25; if (v > w) v = w; } now[g] = v; } return surface(geo, now, dim, D.h, D.org); };
}
// On the page: the scene without its clock. at(t) shows the part at moment t; the shape follows as fast as it can be drawn
export async function carving(view, wanted = () => true) {
  const model = await buildModel('bracket'); if (!wanted()) return null; view.setMesh(model.mesh); view.ghost(model.mesh); view.show('part'); const flow = view.flow ||= new Flow(); await flow.open(); if (!wanted()) return null; return t => flow.at(1.12 * t - 0.12);
}
export function playDemo(view, wanted) {
  let on = true; const was = view.on.frame;
  carving(view, () => on && wanted()).then(at => {
    if (!at) return; let t = 0; view.spin = true; at(view.still ? 1 : 0); if (view.still) return;
    view.on.frame = dt => { if (!on || !wanted()) return false; t += dt; if (t < 8) at(ease((t - 1.1) / 6.5)); return false; };
  }).catch(e => console.warn('demo', e));
  return { stop() { if (!on) return; on = false; view.on.frame = was; view.flow?.stop(); } };
}
