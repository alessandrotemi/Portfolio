// Closed-cell Voronoi foam with graded cell size. Each printed layer cuts the 3D cells exactly (half-plane clipping),
// and every cell is drawn as its own closed loop. Cells are stretched along Z so that walls stay printable without support.
import { rng } from './growth.js';
export const STRETCH = 1.7;
const CAL = 3.55; // measured: density * seed distance / bead
export class VoronoiPattern {
  constructor(design, { bead, box3, rmin, rmax }) {
    this.D = design; this.w = bead; const R = rng(5), rad = r => CAL * bead / Math.min(rmax, Math.max(rmin, r)), rs = rad(rmax), rl = rad(rmin), [x0, y0, z0, x1, y1, z1] = box3, m = rl;
    const c = this.c = rl, nx = this.nx = Math.ceil((x1 - x0 + 2 * m) / c) + 1, ny = this.ny = Math.ceil((y1 - y0 + 2 * m) / c) + 1, nz = this.nz = Math.ceil(((z1 - z0) / STRETCH + 2 * m) / c) + 1; this.o = [x0 - m, y0 - m, z0 / STRETCH - m]; this.H = Array.from({ length: nx * ny * nz }, () => []); this.P = [];
    const vol = (x1 - x0 + 2 * m) * (y1 - y0 + 2 * m) * ((z1 - z0) / STRETCH + 2 * m), tries = Math.min(900000, Math.ceil(vol / (rs ** 3) * 9));
    for (let i = 0; i < tries; i++) {
      const p = [this.o[0] + R() * (x1 - x0 + 2 * m), this.o[1] + R() * (y1 - y0 + 2 * m), this.o[2] + R() * ((z1 - z0) / STRETCH + 2 * m)], r = rad(design.density(p[0], p[1], p[2] * STRETCH)); let ok = true;
      const a = this.cell(p), k = Math.ceil(r / c); for (let u = -k; u <= k && ok; u++) for (let v = -k; v <= k && ok; v++) for (let w = -k; w <= k && ok; w++) for (const q of this.get(a[0] + u, a[1] + v, a[2] + w)) { const s = this.P[q]; if ((s[0] - p[0]) ** 2 + (s[1] - p[1]) ** 2 + (s[2] - p[2]) ** 2 < r * r) { ok = false; break; } }
      if (ok) { this.get(...a).push(this.P.length); this.P.push([...p, r]); }
    }
  }
  cell(p) { return [0, 1, 2].map(a => Math.floor((p[a] - this.o[a]) / this.c)); }
  get(i, j, k) { return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz ? [] : this.H[i + this.nx * (j + this.ny * k)]; }
  layer(z, region, box) {
    const zs = z / STRETCH, out = [], half = this.w / 2;
    for (let i = 0; i < this.P.length; i++) {
      const p = this.P[i], dz = zs - p[2], R = 2.2 * p[3]; if (Math.abs(dz) > R || p[0] < box[0] - R || p[0] > box[2] + R || p[1] < box[1] - R || p[1] > box[3] + R) continue;
      let poly = [[p[0] - R, p[1] - R], [p[0] + R, p[1] - R], [p[0] + R, p[1] + R], [p[0] - R, p[1] + R]];
      const a = this.cell(p), k = Math.ceil(2 * R / this.c), nb = []; for (let u = -k; u <= k; u++) for (let v = -k; v <= k; v++) for (let w = -k; w <= k; w++) for (const q of this.get(a[0] + u, a[1] + v, a[2] + w)) if (q !== i) { const s = this.P[q], e = (s[0] - p[0]) ** 2 + (s[1] - p[1]) ** 2 + (s[2] - p[2]) ** 2; if (e < 4 * R * R) nb.push([e, s]); }
      nb.sort((m, n) => m[0] - n[0]);
      for (const [, s] of nb) { // keep points closer to p than to s, shrunk by half a bead
        const ax = s[0] - p[0], ay = s[1] - p[1], l = Math.hypot(ax, ay), b = (s[0] ** 2 + s[1] ** 2 + (s[2] - zs) ** 2 - p[0] ** 2 - p[1] ** 2 - (p[2] - zs) ** 2) / 2; if (l < 1e-6) { if (b < 0) { poly = []; break; } continue; }
        const lim = b - half * l; let any = false; for (const v of poly) if (v[0] * ax + v[1] * ay > lim) { any = true; break; } if (!any) continue;
        const n = []; for (let m = 0; m < poly.length; m++) { const u = poly[m], v = poly[(m + 1) % poly.length], du = u[0] * ax + u[1] * ay - lim, dv = v[0] * ax + v[1] * ay - lim; if (du <= 0) n.push(u); if ((du < 0 && dv > 0) || (du > 0 && dv < 0)) { const t = du / (du - dv); n.push([u[0] + t * (v[0] - u[0]), u[1] + t * (v[1] - u[1])]); } } poly = n; if (poly.length < 3) { poly = []; break; }
      }
      if (poly.length < 3) continue; const r = []; let per = 0; for (let m = 0; m < poly.length; m++) { const u = poly[m], v = poly[(m + 1) % poly.length], l = Math.hypot(v[0] - u[0], v[1] - u[1]); per += l; const c = Math.min(0.45, 0.3 * this.w * 2 / Math.max(l, 1e-6)); r.push(u[0] + c * (v[0] - u[0]), u[1] + c * (v[1] - u[1]), u[0] + (1 - c) * (v[0] - u[0]), u[1] + (1 - c) * (v[1] - u[1])); }
      if (per > 4 * this.w) out.push({ p: Float64Array.from(r), closed: true });
    }
    return out;
  }
  width() { return 1; }
}
