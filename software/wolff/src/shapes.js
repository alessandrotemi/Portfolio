// Outlines with arcs and fillets, and prisms made from them (millimetres, printed flat on XY).
import earcut from '../vendor/earcut.js';
import { weld, settle } from './geometry.js';

export const arc = (cx, cy, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
export const circle = (cx, cy, r, n = 40) => arc(cx, cy, r, 0, 360, n).slice(0, -1);

export function extrude(outline, holes, height, z0 = 0) {
  const signed = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
  const fix = (p, ccw) => (signed(p) > 0) === ccw ? p : p.slice().reverse();
  const rings = [fix(outline, true), ...holes.map(h => fix(h, false))], flat = [], hi = [], soup = [];
  for (const [i, r] of rings.entries()) { if (i) hi.push(flat.length / 2); for (const p of r) flat.push(p[0], p[1]); }
  const T = earcut(flat, hi), P = (i, z) => [flat[2 * i], flat[2 * i + 1], z];
  for (let i = 0; i < T.length; i += 3) {
    const [a, b, c] = [T[i], T[i + 1], T[i + 2]];
    const s = (flat[2 * b] - flat[2 * a]) * (flat[2 * c + 1] - flat[2 * a + 1]) - (flat[2 * c] - flat[2 * a]) * (flat[2 * b + 1] - flat[2 * a + 1]);
    const [x, y] = s > 0 ? [b, c] : [c, b];
    soup.push(...P(a, z0 + height), ...P(x, z0 + height), ...P(y, z0 + height), ...P(a, z0), ...P(y, z0), ...P(x, z0));
  }
  let o = 0;
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) { const a = o + i, b = o + (i + 1) % r.length; soup.push(...P(a, z0), ...P(b, z0), ...P(b, z0 + height), ...P(a, z0), ...P(b, z0 + height), ...P(a, z0 + height)); }
    o += r.length;
  }
  return settle(weld(Float32Array.from(soup)));
}

export function fillet(pts, n = 8) { // pts: [x, y, r]
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y, r] = pts[i]; if (!r) { out.push([x, y]); continue; }
    const p = pts[(i + pts.length - 1) % pts.length], q = pts[(i + 1) % pts.length];
    const u = [p[0] - x, p[1] - y], v = [q[0] - x, q[1] - y], lu = Math.hypot(...u), lv = Math.hypot(...v);
    u[0] /= lu; u[1] /= lu; v[0] /= lv; v[1] /= lv;
    const half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2, d = r / Math.tan(half);
    const b = [u[0] + v[0], u[1] + v[1]], lb = Math.hypot(...b), D = r / Math.sin(half), c = [x + b[0] / lb * D, y + b[1] / lb * D];
    const s = [x + u[0] * d, y + u[1] * d], e = [x + v[0] * d, y + v[1] * d];
    let a0 = Math.atan2(s[1] - c[1], s[0] - c[0]), a1 = Math.atan2(e[1] - c[1], e[0] - c[0]), da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    for (let k = 0; k <= n; k++) { const a = a0 + da * k / n; out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
  }
  return out;
}
