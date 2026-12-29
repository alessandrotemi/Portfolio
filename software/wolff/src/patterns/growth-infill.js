// Runs the differential growth curve up through the layers: each layer starts from the one below and may only move
// by a fraction of the bead, so every strand always lands on plastic.
import { Growth, saturate, treeEdges } from './growth.js';
import { Field2, islands, area, strip, union, ringArea, box as bbox } from '../poly.js';
export const LEN = 1.17; // strand length per unit area times spacing, measured on periodic cells
export class GrowthPattern {
  constructor(design, { bead, rmin, rmax }) { this.D = design; this.w = bead; this.lim = [LEN * bead / rmax, LEN * bead / rmin]; this.live = []; this.sig = ''; }
  spacing(x, y, z) { return Math.min(this.lim[1], Math.max(this.lim[0], LEN * this.w / this.D.density(x, y, z))); }
  layer(z, region) {
    const isl = islands(region).filter(p => area(p) > 6), used = new Set(), out = [], next = [];
    for (const P of isl) {
      const b = bbox(P), sig = P.length + ':' + area(P).toFixed(2) + ':' + b.map(v => v.toFixed(2)).join();
      let g = this.live.find(l => !used.has(l) && l.sig === sig) || this.live.filter(l => !used.has(l)).map(l => [l, overlap(l.box, b)]).filter(q => q[1] > 0.5).sort((p, q) => q[1] - p[1]).map(q => q[0])[0];
      const F = g && g.sig === sig ? g.F : new Field2(P, 0.4, 3), env = { spacing: (x, y) => this.spacing(x, y, z), wall: (x, y, q) => F.at(x, y, q) };
      if (g) {
        used.add(g); g.G.env = env; g.G.anchor(); const q = [0, 0];
        for (const c of g.G.curves) for (let i = 0; i < c.x.length; i++) { const d = F.at(c.x[i], c.y[i], q); if (d < 0) { c.x[i] += q[0] * -d; c.y[i] += q[1] * -d; } }
        const n = g.sig === sig ? 4 : 8; for (let i = 0; i < n; i++) g.G.step(0.12, 0.38 * this.w);
      } else g = { G: new Growth(env, { width: this.w, seed: 3 + next.length }), fresh: true };
      if (g.fresh || g.sig !== sig || (g.age = (g.age | 0) + 1) % 8 === 0) this.colonise(g.G, F, b, z, g.fresh); if (g.fresh) { saturate(g.G, 500); this.colonise(g.G, F, b, z); g.fresh = false; }
      Object.assign(g, { sig, F, box: b }); for (const c of g.G.curves) { delete c.ax; delete c.ay; }
      next.push(g); for (const L of g.G.pinched(1)) if (L.length > 5) out.push({ p: Float64Array.from(L.flat()), closed: true });
    }
    this.live = next; return out;
  }
  // Starts new closed strands wherever the region has room that no strand has reached yet.
  colonise(G, F, b, z, first) {
    const D = this.D, c = 2, nx = Math.ceil((b[2] - b[0]) / c) + 1, ny = Math.ceil((b[3] - b[1]) / c) + 1, near = new Float32Array(nx * ny).fill(1e9), q = [];
    for (const k of G.curves) for (let i = 0; i < k.x.length; i++) { const u = Math.round((k.x[i] - b[0]) / c), v = Math.round((k.y[i] - b[1]) / c), R = Math.ceil(1.6 * this.lim[1] / c); if (first) break; for (let n = -R; n <= R; n++) for (let m = -R; m <= R; m++) { const p = u + m, r = v + n; if (p < 0 || r < 0 || p >= nx || r >= ny) continue; const d = Math.hypot(b[0] + p * c - k.x[i], b[1] + r * c - k.y[i]), j = p + nx * r; if (d < near[j]) near[j] = d; } }
    let room = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = b[0] + i * c, y = b[1] + j * c; if (F.at(x, y) <= 0) continue; const s = this.spacing(x, y, z); if (near[i + nx * j] > 1.1 * s) { q.push(s); room += c * c; } }
    if (!q.length) return; q.sort((m, n) => m - n); const pitch = 1.12 * q[q.length >> 1]; if (!first && room < 2.5 * pitch * pitch) return;
    const free = (x, y) => { const n = near[Math.min(nx - 1, Math.max(0, Math.round((x - b[0]) / c))) + nx * Math.min(ny - 1, Math.max(0, Math.round((y - b[1]) / c)))]; return Math.min(F.at(x, y), n - 0.95 * pitch); };
    const T = treeEdges(free, b, pitch, 5 + G.curves.length, D.dirs ? (x, y) => D.angle(x, y, z) : null), old = G.curves.length;
    for (const r of T.length ? union(strip(T.map(e => stretch(e, pitch * 0.5)), pitch), []) : []) if (ringArea(r) > 0) { const k = { x: [], y: [] }; for (let i = 0; i < r.length; i += 2) { k.x.push(r[i]); k.y.push(r[i + 1]); } G.curves.push(k); }
    if (first && !G.curves.length) { let best = [0, 0], bd = -1; for (let j = 0; j < F.ny; j++) for (let i = 0; i < F.nx; i++) { const v = F.D[i + F.nx * j]; if (v > bd) { bd = v; best = [F.x0 + i * F.d, F.y0 + j * F.d]; } } G.seedCircle(best[0], best[1], Math.max(0.8, Math.min(bd * 0.6, 4))); }
if (!first && G.curves.length > old) { G.resample(0.2, old); for (let i = 0; i < 140; i++) G.step(0.14, 0, old); }
  }
  width() { return 1; }
}
function overlap(a, b) { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return w > 0 && h > 0 ? w * h / Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])) : 0; }
const stretch = (e, d) => { const l = Math.hypot(e[2] - e[0], e[3] - e[1]) || 1, u = (e[2] - e[0]) / l * d, v = (e[3] - e[1]) / l * d; return [e[0] - u, e[1] - v, e[2] + u, e[3] + v]; };
