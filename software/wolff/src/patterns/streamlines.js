// Stress lines: evenly spaced curves along the principal directions, one family per layer (0 on even layers, 90 degrees on odd).
// The same set of curves is kept for a slab of layers so that crossings stack into columns.
export class StressLines {
  constructor(design, { bead, slab = 3 }) { this.D = design; this.w = bead; this.slab = slab; this.cache = new Map(); }
  spacing(x, y, z, fam) { const r = Math.min(0.5, Math.max(0.03, this.D.density(x, y, z) || 0.1)), b = Math.min(0.8, Math.max(0.5, this.D.balance(x, y, z) || 0.5)); return this.w / Math.min(0.95, 2 * r * (fam ? 1 - b : b)); }
  layer(z, region, box, index) {
    const fam = index & 1, k = Math.floor(z / this.slab), key = k * 2 + fam; if (!this.cache.has(key)) { for (const q of this.cache.keys()) if (q < key - 3) this.cache.delete(q); this.cache.set(key, this.trace((k + 0.5) * this.slab, fam, box)); }
    return this.cache.get(key);
  }
  trace(z, fam, box) {
    if (!this.D.dirs) throw new Error('stress lines need directions');
    const D = this.D, off = fam ? Math.PI / 2 : 0, ds = 0.6, pad = 2, [x0, y0, x1, y1] = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad], c = 2, nx = Math.ceil((x1 - x0) / c) + 1, H = new Map(), out = [], Q = [];
    const key = (x, y) => Math.floor((x - x0) / c) + nx * Math.floor((y - y0) / c), sp = (x, y) => this.spacing(x, y, z, fam), dir = (x, y, px, py) => { const a = D.angle(x, y, z) + off; let u = Math.cos(a), v = Math.sin(a); if (u * px + v * py < 0) { u = -u; v = -v; } return [u, v]; };
    const near = (x, y, r, id, s) => { const k = Math.ceil(r / c), i = Math.floor((x - x0) / c), j = Math.floor((y - y0) / c); for (let b = -k; b <= k; b++) for (let a = -k; a <= k; a++) { const l = H.get(i + a + nx * (j + b)); if (l) for (const p of l) if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < r * r && (p[2] !== id || Math.abs(p[3] - s) > 2.2 * r)) return true; } return false; };
    const line = (sx, sy) => {
      const id = out.length, a = D.angle(sx, sy, z) + off, half = [[], []];
      for (const s of [1, -1]) { let x = sx, y = sy, u = s * Math.cos(a), v = s * Math.sin(a), l = 0; for (let n = 0; n < 4000; n++) { const [p, q] = dir(x, y, u, v), [m, o] = dir(x + p * ds / 2, y + q * ds / 2, p, q); x += m * ds; y += o * ds; l += ds; u = m; v = o; if (x < x0 || y < y0 || x > x1 || y > y1 || near(x, y, 0.55 * sp(x, y), id, s * l)) break; half[s > 0 ? 0 : 1].push([x, y, id, s * l]); if (l > 6 && Math.hypot(x - sx, y - sy) < ds) break; } }
      const P = [...half[1].reverse(), [sx, sy, id, 0], ...half[0]]; if (P.length < 5) return false;
      for (const p of P) { const k = key(p[0], p[1]); let l = H.get(k); if (!l) H.set(k, l = []); l.push(p); }
      out.push({ p: Float64Array.from(P.flatMap(p => [p[0], p[1]])), closed: false }); Q.push(P); return true;
    };
    const spread = () => { while (Q.length) { const P = Q.shift(); for (let i = 0; i < P.length; i += 2) { const [x, y] = P[i], d = sp(x, y), a = D.angle(x, y, z) + off; for (const s of [1, -1]) { const u = x - s * Math.sin(a) * d, v = y + s * Math.cos(a) * d; if (u < x0 || v < y0 || u > x1 || v > y1 || near(u, v, 0.94 * Math.min(d, sp(u, v)), -1, 0)) continue; line(u, v); } } } };
    line((x0 + x1) / 2, (y0 + y1) / 2); spread();
    for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += 3) if (!near(x, y, 0.94 * sp(x, y), -1, 0)) { line(x, y); spread(); }
    return out;
  }
  width() { return 1; }
}
