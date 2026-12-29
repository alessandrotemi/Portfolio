// 2D polygon toolbox on top of Clipper. Polygons are arrays of flat rings [x0,y0,x1,y1,...] in mm (outer CCW, holes CW).
import C from '../vendor/clipper.js';
const K = 10000;
const toC = P => P.map(r => { const o = new Array(r.length / 2); for (let i = 0; i < o.length; i++) o[i] = { X: Math.round(r[2 * i] * K), Y: Math.round(r[2 * i + 1] * K) }; return o; });
const fromC = P => P.map(r => { const o = new Float64Array(2 * r.length); for (let i = 0; i < r.length; i++) { o[2 * i] = r[i].X / K; o[2 * i + 1] = r[i].Y / K; } return o; });
const { ctUnion, ctIntersection, ctDifference } = C.ClipType, { ptSubject, ptClip } = C.PolyType, NZ = C.PolyFillType.pftNonZero, EO = C.PolyFillType.pftEvenOdd;

function bool(op, A, B, fill = NZ) { const c = new C.Clipper(), out = new C.Paths(); if (A.length) c.AddPaths(toC(A), ptSubject, true); if (B && B.length) c.AddPaths(toC(B), ptClip, true); c.Execute(op, out, fill, NZ); return fromC(out); }
export const union = (A, B) => bool(ctUnion, A, B);
export const evenOdd = A => bool(ctUnion, A, null, EO);
export const intersect = (A, B) => A.length && B.length ? bool(ctIntersection, A, B) : [];
export const subtract = (A, B) => !A.length ? [] : B.length ? bool(ctDifference, A, B) : A;
export function offset(P, d, round = false) {
  if (!P.length) return []; const o = new C.ClipperOffset(round ? 2 : 2.5, 0.01 * K), out = new C.Paths();
  o.AddPaths(toC(P), round ? C.JoinType.jtRound : C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(out, d * K); return fromC(out);
}
export const open_ = (P, d) => offset(offset(P, -d), d); // removes slivers thinner than 2d
export function strip(lines, w) { if (!lines.length) return []; const o = new C.ClipperOffset(2, 0.02 * K), out = new C.Paths(); o.AddPaths(toC(lines), C.JoinType.jtRound, C.EndType.etOpenButt); o.Execute(out, w / 2 * K); return fromC(out); }
// Open polylines inside a polygon set. Edges are bucketed on a grid; crossings use half-open orientation tests,
// so passing exactly through a vertex never flips the inside/outside state twice.
export function clipLines(lines, R) {
  if (!lines.length || !R.length) return [];
  const b = box(R), c = 2.5, nx = Math.floor((b[2] - b[0]) / c) + 1, ny = Math.floor((b[3] - b[1]) / c) + 1, H = new Map(), E = []; for (const r of R) for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; E.push(r[i], r[i + 1], r[j], r[j + 1]); }
  for (let e = 0; e < E.length; e += 4) { const i0 = Math.floor((Math.min(E[e], E[e + 2]) - b[0]) / c), i1 = Math.floor((Math.max(E[e], E[e + 2]) - b[0]) / c), j0 = Math.floor((Math.min(E[e + 1], E[e + 3]) - b[1]) / c), j1 = Math.floor((Math.max(E[e + 1], E[e + 3]) - b[1]) / c); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = i + nx * j, l = H.get(k); if (l) l.push(e); else H.set(k, [e]); } }
  const inside = (x, y) => { let w = false; for (let e = 0; e < E.length; e += 4) if ((E[e + 1] > y) !== (E[e + 3] > y) && x < E[e] + (y - E[e + 1]) / (E[e + 3] - E[e + 1]) * (E[e + 2] - E[e])) w = !w; return w; };
  const out = [], mark = new Int32Array(E.length / 4); let stamp = 0;
  for (const p of lines) {
    let on = inside(p[0], p[1]), cur = on ? [p[0], p[1]] : null;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3], i0 = Math.max(0, Math.floor((Math.min(ax, bx) - b[0]) / c)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) - b[0]) / c)), j0 = Math.max(0, Math.floor((Math.min(ay, by) - b[1]) / c)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by) - b[1]) / c)), X = []; stamp++;
      for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) { const l = H.get(q + nx * j); if (l) for (const e of l) { if (mark[e >> 2] === stamp) continue; mark[e >> 2] = stamp; const cx = E[e], cy = E[e + 1], dx = E[e + 2], dy = E[e + 3], s1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), s2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax); if ((s1 > 0) === (s2 > 0)) continue; const t1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), t2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx); if ((t1 > 0) === (t2 > 0)) continue; X.push(t1 / (t1 - t2)); } }
      if (X.length > 1) X.sort((u, v) => u - v);
      for (const t of X) { const x = ax + t * (bx - ax), y = ay + t * (by - ay); if (on) { cur.push(x, y); if (cur.length > 3) out.push(Float64Array.from(cur)); cur = null; } else cur = [x, y]; on = !on; }
      if (on) cur.push(bx, by);
    }
    if (cur && cur.length > 3) out.push(Float64Array.from(cur));
  }
  return out;
}
export const area = P => P.reduce((s, r) => s + ringArea(r), 0);
export function ringArea(r) { let a = 0; for (let i = 0, n = r.length; i < n; i += 2) { const j = (i + 2) % n; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return a / 2; }
export function length(r, closed) { let l = 0; for (let i = 0; i + 2 < r.length + (closed ? 2 : 0); i += 2) { const j = (i + 2) % r.length; l += Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]); } return l; }
export function box(P) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const r of P) for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); } return [a, b, c, d]; }
export const drop = (P, min) => P.filter(r => Math.abs(ringArea(r)) > min);
export function islands(P) { // outer rings with their holes
  const c = new C.Clipper(), t = new C.PolyTree(); if (!P.length) return []; c.AddPaths(toC(P), ptSubject, true); c.Execute(ctUnion, t, NZ, NZ); return C.JS.PolyTreeToExPolygons(t).map(e => fromC([e.outer, ...e.holes]));
}
export function simplify(r, tol, closed) { // Douglas-Peucker
  const n = r.length / 2; if (n < 4) return r; const keep = new Uint8Array(n), st = []; keep[0] = keep[n - 1] = 1;
  if (closed) { let m = 0, d = -1; for (let i = 1; i < n; i++) { const q = (r[2 * i] - r[0]) ** 2 + (r[2 * i + 1] - r[1]) ** 2; if (q > d) { d = q; m = i; } } keep[m] = 1; st.push([0, m], [m, n - 1]); } else st.push([0, n - 1]);
  while (st.length) { const [a, b] = st.pop(); if (b - a < 2) continue; const x = r[2 * a], y = r[2 * a + 1], u = r[2 * b] - x, v = r[2 * b + 1] - y, l = Math.hypot(u, v); let m = -1, d = tol; for (let i = a + 1; i < b; i++) { const p = r[2 * i] - x, q = r[2 * i + 1] - y, e = l > 1e-9 ? Math.abs(p * v - q * u) / l : Math.hypot(p, q); if (e > d) { d = e; m = i; } } if (m >= 0) { keep[m] = 1; st.push([a, m], [m, b]); } }
  const o = []; for (let i = 0; i < n; i++) if (keep[i]) o.push(r[2 * i], r[2 * i + 1]); return Float64Array.from(o);
}

// Closed outlines of a mesh at height z (exact chaining along shared edges).
export function sliceAll(mesh, zs) {
  const { pos: p, tri: T } = mesh, nv = p.length / 3, L = zs.length, S = Array.from({ length: L }, () => []);
  const first = z => { let a = 0, b = L; while (a < b) { const m = (a + b) >> 1; if (zs[m] >= z) b = m; else a = m + 1; } return a; }; // a corner exactly on the plane counts as below it, on both sides
  for (let t = 0; t < T.length; t += 3) {
    const v = [T[t], T[t + 1], T[t + 2]], z = v.map(i => p[3 * i + 2]), lo = Math.min(...z), hi = Math.max(...z);
    for (let l = first(lo); l < L && zs[l] < hi; l++) {
      const q = zs[l], up = z.map(a => a > q); let s = null, e = null;
      for (let k = 0; k < 3; k++) { const a = k, b = (k + 1) % 3; if (up[a] === up[b]) continue; const i = v[a], j = v[b], key = i < j ? i * nv + j : j * nv + i, [m, n] = i < j ? [i, j] : [j, i], f = (q - p[3 * m + 2]) / (p[3 * n + 2] - p[3 * m + 2]), P = [key, p[3 * m] + f * (p[3 * n] - p[3 * m]), p[3 * m + 1] + f * (p[3 * n + 1] - p[3 * m + 1])]; if (up[a]) s = P; else e = P; }
      if (s && e) S[l].push([s, e]);
    }
  }
  return S.map(seg => {
    const next = new Map(), rings = []; for (const g of seg) next.set(g[0][0], g);
    while (next.size) { let g = next.values().next().value; const start = g[0][0], r = []; while (g) { next.delete(g[0][0]); r.push(g[0][1], g[0][2]); if (g[1][0] === start) break; const n = next.get(g[1][0]); if (!n) { r.push(g[1][1], g[1][2]); } g = n; } if (r.length >= 6) rings.push(Float64Array.from(r)); }
    return evenOdd(rings);
  });
}

// Zero lines of a scalar grid f[nx*ny] (points x0 + i*d). ok: optional mask. Returns { p, closed }.
export function contours(f, nx, ny, x0, y0, d, ok) {
  const E = new Map(), out = [], H = (i, j) => 2 * (i + nx * j), Ve = (i, j) => 2 * (i + nx * j) + 1, pt = new Map();
  const add = (a, b) => { let q = E.get(a); if (!q) E.set(a, q = []); q.push(b); q = E.get(b); if (!q) E.set(b, q = []); q.push(a); };
  const hx = (i, j) => { const k = H(i, j); if (!pt.has(k)) { const a = f[i + nx * j], b = f[i + 1 + nx * j]; pt.set(k, [x0 + (i + a / (a - b)) * d, y0 + j * d]); } return k; };
  const vy = (i, j) => { const k = Ve(i, j); if (!pt.has(k)) { const a = f[i + nx * j], b = f[i + nx * (j + 1)]; pt.set(k, [x0 + i * d, y0 + (j + a / (a - b)) * d]); } return k; };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = i + nx * j; if (ok && !(ok[q] && ok[q + 1] && ok[q + nx] && ok[q + nx + 1])) continue;
    const a = f[q] > 0, b = f[q + 1] > 0, c = f[q + nx + 1] > 0, e = f[q + nx] > 0, m = a + 2 * b + 4 * c + 8 * e; if (m === 0 || m === 15) continue;
    const B = () => hx(i, j), T = () => hx(i, j + 1), L = () => vy(i, j), R = () => vy(i + 1, j);
    if (m === 5 || m === 10) { const s = f[q] + f[q + 1] + f[q + nx] + f[q + nx + 1] > 0; if ((m === 5) === s) { add(B(), R()); add(L(), T()); } else { add(B(), L()); add(R(), T()); } continue; }
    const s = []; if (a !== b) s.push(B()); if (b !== c) s.push(R()); if (c !== e) s.push(T()); if (e !== a) s.push(L()); add(s[0], s[1]);
  }
  const walk = (s, closed) => { const r = []; let k = s, prev = -1; for (;;) { r.push(...pt.get(k)); const n = E.get(k); E.delete(k); let q = -1; for (const v of n) if (v !== prev && E.has(v)) { q = v; break; } if (q < 0) break; prev = k; k = q; } if (r.length > 4) out.push({ p: Float64Array.from(r), closed }); };
  for (const [k, n] of E) if (E.has(k) && n.length === 1) walk(k, false);
  for (const k of E.keys()) if (E.has(k)) walk(k, true);
  return out;
}

// Signed distance to a polygon set on a grid: positive inside. Exact near the edges, propagated elsewhere.
export class Field2 {
  constructor(P, step = 0.5, pad = 2) {
    const b = box(P); this.d = step; this.x0 = b[0] - pad; this.y0 = b[1] - pad; const nx = this.nx = Math.ceil((b[2] + pad - this.x0) / step) + 1, ny = this.ny = Math.ceil((b[3] + pad - this.y0) / step) + 1, N = nx * ny;
    const D = new Float32Array(N).fill(1e9), X = new Float32Array(N), Y = new Float32Array(N), row = Array.from({ length: ny }, () => []);
    for (const r of P) for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length, ax = r[i], ay = r[i + 1], bx = r[j], by = r[j + 1], ux = bx - ax, uy = by - ay, l2 = ux * ux + uy * uy; if (l2 < 1e-12) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - this.x0) / step) - 1), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) - this.x0) / step) + 1), j0 = Math.max(0, Math.floor((Math.min(ay, by) - this.y0) / step) - 1), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) - this.y0) / step) + 1), L = Math.sqrt(l2);
      for (let q = j0; q <= j1; q++) for (let p = i0; p <= i1; p++) { const x = this.x0 + p * step, y = this.y0 + q * step; if (Math.abs((x - ax) * uy - (y - ay) * ux) > 1.6 * step * L) continue; const t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / l2)), cx = ax + t * ux, cy = ay + t * uy, d = (x - cx) ** 2 + (y - cy) ** 2, k = p + nx * q; if (d < D[k]) { D[k] = d; X[k] = cx; Y[k] = cy; } }
      if ((ay > this.y0) !== (by > this.y0) || true) { const a = Math.min(ay, by), c = Math.max(ay, by); for (let q = Math.max(0, Math.ceil((a - this.y0) / step)); q < ny && this.y0 + q * step < c; q++) row[q].push(ax + (this.y0 + q * step - ay) / uy * ux); }
    }
    for (let s = 0; s < 4; s++) { const dx = s & 1 ? -1 : 1, dy = s & 2 ? -1 : 1; for (let q = dy > 0 ? 0 : ny - 1; q >= 0 && q < ny; q += dy) for (let p = dx > 0 ? 0 : nx - 1; p >= 0 && p < nx; p += dx) { const k = p + nx * q, x = this.x0 + p * step, y = this.y0 + q * step; for (const o of [p - dx >= 0 && p - dx < nx ? k - dx : -1, q - dy >= 0 && q - dy < ny ? k - dy * nx : -1]) if (o >= 0 && D[o] < 1e8) { const d = (x - X[o]) ** 2 + (y - Y[o]) ** 2; if (d < D[k]) { D[k] = d; X[k] = X[o]; Y[k] = Y[o]; } } } }
    for (let q = 0; q < ny; q++) { const L = row[q].sort((a, b) => a - b); let c = 0; for (let p = 0; p < nx; p++) { const x = this.x0 + p * step; while (c < L.length && L[c] <= x) c++; const k = p + nx * q; D[k] = Math.sqrt(D[k]) * (c & 1 ? 1 : -1); } }
    this.D = D;
  }
  at(x, y, g) {
    const u = Math.max(0, Math.min(this.nx - 1.001, (x - this.x0) / this.d)), v = Math.max(0, Math.min(this.ny - 1.001, (y - this.y0) / this.d)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = i + this.nx * j, D = this.D, p = D[k], q = D[k + 1], r = D[k + this.nx], s = D[k + this.nx + 1];
    if (g) { const gx = (q - p) * (1 - b) + (s - r) * b, gy = (r - p) * (1 - a) + (s - q) * a, l = Math.hypot(gx, gy) || 1; g[0] = gx / l; g[1] = gy / l; }
    return (p * (1 - a) + q * a) * (1 - b) + (r * (1 - a) + s * a) * b;
  }
}
