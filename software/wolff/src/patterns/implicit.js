// Sheet patterns defined by a scalar field: TPMS and spinodal labyrinth.
// Density is graded through cell size: sizes form a geometric ladder and neighbouring sizes are blended by
// interpolating their fields, which keeps every line continuous. Bead width takes up the remainder.
import { contours } from '../poly.js';
import { rng } from './growth.js';
export const STEP = 1.4; // ratio between consecutive cell sizes
// surface in a unit cell, and length of line per area of layer relative to it (average over the height of the cell)
const SA = { gyroid: 3.0915, diamond: 3.8378, schwarz: 2.3451, iwp: 3.5473, neovius: 3.5215, fischer: 5.4147, lidinoid: 6.2199, spinodal: 2.31 };
const LA = { gyroid: 0.7953, diamond: 0.7941, schwarz: 0.8018, iwp: 0.7734, neovius: 0.7609, fischer: 0.787, lidinoid: 0.7821, spinodal: Math.PI / 4 };

// Waves of the spinodal field: many random directions, one wavelength (deterministic).
export const WAVES = (() => { const R = rng(11), W = []; for (let i = 0; i < 26; i++) { const z = 1 - 2 * (i + 0.5) / 26, a = i * 2.399963 + R() * 0.6, r = Math.sqrt(1 - z * z); W.push([r * Math.cos(a), r * Math.sin(a), z, R() * 2 * Math.PI, 0.7 + 0.6 * R()]); } return W; })();

// Cell size for a target density: fdm uses a bead of fixed width, solid sheets use an explicit thickness.
export const cellFor = (key, rho, bead, layered = true) => (layered ? LA[key] : 1) * SA[key] * bead / rho;

export function evalPlane(key, a, x0, y0, z, d, nx, ny, out) {
  const w = 2 * Math.PI / a;
  if (key === 'spinodal') {
    out.fill(0);
    for (const [kx, ky, kz, ph, amp] of WAVES) for (let j = 0; j < ny; j++) { // rotation recurrence along x
      const p = w * (kx * x0 + ky * (y0 + j * d) + kz * z) + ph; let c = Math.cos(p) * amp, s = Math.sin(p) * amp; const cd = Math.cos(w * kx * d), sd = Math.sin(w * kx * d); let q = j * nx;
      for (let i = 0; i < nx; i++, q++) { out[q] += c; const t = c * cd - s * sd; s = s * cd + c * sd; c = t; }
    }
    for (let q = 0; q < nx * ny; q++) out[q] *= 0.35; return out;
  }
  const sx = new Float64Array(nx), cx = new Float64Array(nx), sz = Math.sin(w * z), cz = Math.cos(w * z); for (let i = 0; i < nx; i++) { sx[i] = Math.sin(w * (x0 + i * d)); cx[i] = Math.cos(w * (x0 + i * d)); }
  for (let j = 0, q = 0; j < ny; j++) {
    const sy = Math.sin(w * (y0 + j * d)), cy = Math.cos(w * (y0 + j * d));
    if (key === 'gyroid') for (let i = 0; i < nx; i++, q++) out[q] = sx[i] * cy + sy * cz + sz * cx[i];
    else if (key === 'diamond') for (let i = 0; i < nx; i++, q++) out[q] = 1.3 * (sx[i] * sy * sz + sx[i] * cy * cz + cx[i] * sy * cz + cx[i] * cy * sz);
    else if (key === 'schwarz') for (let i = 0; i < nx; i++, q++) out[q] = 0.8 * (cx[i] + cy + cz);
    else if (key === 'neovius') for (let i = 0; i < nx; i++, q++) out[q] = 0.5 * (3 * (cx[i] + cy + cz) + 4 * cx[i] * cy * cz);
    else { const c2y = 2 * cy * cy - 1, s2y = 2 * sy * cy, c2z = 2 * cz * cz - 1, s2z = 2 * sz * cz; for (let i = 0; i < nx; i++, q++) { const c = cx[i], s = sx[i], c2 = 2 * c * c - 1, s2 = 2 * s * c;
      out[q] = key === 'iwp' ? 0.35 * (2 * (c * cy + cy * cz + cz * c) - (c2 + c2y + c2z)) : key === 'fischer' ? 0.83 * (c2 * sy * cz + c * c2y * sz + s * cy * c2z) : 0.5 * (s2 * cy * sz + s2y * cz * s + s2z * c * sy) - 0.5 * (c2 * c2y + c2y * c2z + c2z * c2) + 0.15; } }
  }
  return out;
}

// Ladder position of a density: integer part = cell size index, sharpened so that most of the volume sits on a pure size
export class Ladder {
  constructor(key, rmin, bead, layered) { this.key = key; this.a0 = cellFor(key, rmin, bead, layered); this.r0 = rmin; }
  size(n) { return this.a0 / Math.pow(STEP, n); }
  at(rho) { const L = Math.max(0, Math.log(rho / this.r0) / Math.log(STEP)), n = Math.floor(L), f = L - n, t = Math.min(1, Math.max(0, (f - 0.36) / 0.28)); return [n, t * t * (3 - 2 * t)]; }
  density(n) { return this.r0 * Math.pow(STEP, n); }
}

export class SheetPattern {
  constructor(key, design, { bead, rmin }) { this.key = key; this.D = design; this.L = new Ladder(key, rmin, bead, true); }
  layer(z, region, box) {
    const D = this.D, coarse = 2, gx = Math.ceil((box[2] - box[0]) / coarse) + 2, gy = Math.ceil((box[3] - box[1]) / coarse) + 2, G = new Float32Array(gx * gy); let top = 0;
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) { const r = D.density(box[0] + i * coarse, box[1] + j * coarse, z); G[i + gx * j] = r; if (r > top) top = r; }
    const nmax = this.L.at(top)[0] + 1, d = Math.min(0.6, Math.max(0.2, this.L.size(nmax) / 11)), x0 = box[0] - d, y0 = box[1] - d, nx = Math.ceil((box[2] - x0) / d) + 2, ny = Math.ceil((box[3] - y0) / d) + 2, N = nx * ny;
    const lv = new Uint8Array(N), be = new Float32Array(N), use = new Set();
    for (let j = 0, q = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) {
      const u = Math.min(gx - 1.001, Math.max(0, (x0 + i * d - box[0]) / coarse)), v = Math.min(gy - 1.001, Math.max(0, (y0 + j * d - box[1]) / coarse)), a = u | 0, b = v | 0, s = u - a, t = v - b, k = a + gx * b, r = (G[k] * (1 - s) + G[k + 1] * s) * (1 - t) + (G[k + gx] * (1 - s) + G[k + gx + 1] * s) * t, [n, f] = this.L.at(r);
      lv[q] = n; be[q] = f; if (f < 1) use.add(n); if (f > 0) use.add(n + 1);
    }
    const F = {}; for (const n of use) F[n] = evalPlane(this.key, this.L.size(n), x0, y0, z, d, nx, ny, new Float32Array(N));
    const f = new Float32Array(N); for (let q = 0; q < N; q++) { const n = lv[q], t = be[q]; f[q] = (t < 1 ? (1 - t) * F[n][q] : 0) + (t > 0 ? t * F[n + 1][q] : 0) + 1e-7; }
    return contours(f, nx, ny, x0, y0, d);
  }
  // bead width factor that brings the local line density onto the target
  width(x, y, z) { const r = this.D.density(x, y, z), [n, t] = this.L.at(r), q = this.L.density(n) * Math.pow(STEP, t); return Math.min(1.25, Math.max(0.85, r / q)); }
}
