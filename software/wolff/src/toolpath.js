// Slices the part and lays out every line to print: walls (with local extra walls), solid floors and roofs, graded infill.
import * as P from './poly.js';
import { planSupports } from './supports.js';
import { bounds } from './geometry.js';
import { Design } from './fields.js';
import { SheetPattern } from './patterns/implicit.js';
import { VoronoiPattern } from './patterns/voronoi.js';
import { StressLines } from './patterns/streamlines.js';
import { GrowthPattern } from './patterns/growth-infill.js';

// Centre-to-centre distance of beads of width w and height h (rounded sides), i.e. material per mm divided by h
export const beadSpacing = (w, h) => w - h * (1 - Math.PI / 4);
export const T = { OUTER: 0, INNER: 1, EXTRA: 2, SOLID: 3, INFILL: 4, SKIRT: 5, SUPPORT: 6, ROOF: 7 };

export function makePattern(key, D, o) {
  if (key === 'voronoi') return new VoronoiPattern(D, o);
  if (key === 'lines') return new StressLines(D, o);
  if (key === 'growth') return new GrowthPattern(D, o);
  return new SheetPattern(key, D, o);
}

export async function buildToolpath(S, state, o, tick = async () => {}) {
  // o: { w, lh, first, nmin, nmax, skins }
  const mesh = S.o.mesh, b = bounds(mesh), H = b.size[2], s = beadSpacing(o.w, o.lh), D = new Design(S, state), L = S.o.limits, zs = [], hs = [];
  for (let z = 0, i = 0; z < H - 0.3 * o.lh; i++) { const h = i ? o.lh : o.first; zs.push(z + h / 2); hs.push(h); z += h; }
  const A = P.sliceAll(mesh, zs.map(z => Math.min(z, H - 1e-3))).map(p => p.map(r => P.simplify(r, 0.012, true)).filter(r => r.length > 5)), n = zs.length, layers = [], core = A.map(p => P.offset(p, -o.nmin * s));
  const props = o.supports ? await planSupports(A, hs, { w: o.w }, () => tick(0)) : { layers: [], any: false };
  const pat = makePattern(S.pattern, D, { bead: s, rmin: L.rmin, rmax: L.rmax, box3: [...b.lo, ...b.hi] });
  let same = null; const sig = p => p.length + ':' + P.area(p).toFixed(3) + ':' + P.box(p).map(v => v.toFixed(3)).join(), sg = A.map(p => p.length ? sig(p) : '');
  for (let i = 0; i < n; i++) {
    const z = zs[i], h = hs[i], paths = [], add = (k, p, closed, w = o.w) => { if (P.length(p, closed) > 0.8) paths.push({ k, p, closed, w }); };
    const q = props.layers[i]; if (q) { const body = q.roof.length ? P.subtract(q.area, q.roof) : q.area; for (const r of P.offset(q.area, -0.5 * s)) add(T.SUPPORT, r, true); for (const r of hatch(P.offset(body, -0.8 * s), i === 0 ? 2 * s : 2.6, Math.PI / 4)) add(T.SUPPORT, r, false); for (const r of hatch(P.offset(q.roof, -0.8 * s), 1.9 * s, -Math.PI / 4)) add(T.ROOF, r, false); }
    if (!A[i].length) { layers.push({ z: z + h / 2, h, paths }); continue; }
    // walls present everywhere
    if (same?.sig !== sg[i]) same = { sig: sg[i], loops: [] }; const { loops } = same, loop = k => loops[k] ||= P.offset(A[i], -(k + 0.5) * s).map(r => P.simplify(r, 0.012, true));
    for (let k = 1; k < o.nmin; k++) for (const r of loop(k)) add(T.INNER, r, true);
    for (const r of loop(0)) add(T.OUTER, r, true);
    // local extra walls, only where the optimised skin is thicker
    let taken = []; const zq = z, most = D.thickest(z);
    for (let k = o.nmin; k < o.nmax && most > (k + 0.30) * s; k++) { const seg = []; for (const r of loop(k)) for (const q of runs(r, (x, y) => D.skin(x, y, zq) > (k + 0.30) * s, 5, 4)) seg.push(q); for (const q of seg) add(T.EXTRA, q.p, q.closed); if (seg.length) taken = P.union(taken, [...P.strip(seg.filter(q => !q.closed).map(q => q.p), s * 1.02), ...band(seg.filter(q => q.closed).map(q => q.p), s)]); }
    // solid floors and roofs: the usual count plus the thickness asked by the optimiser
    let inner = core[i], solid = [];
    if (inner.length) {
      let cover = inner; for (let d = 1; d <= o.skins && cover.length; d++) for (const j of [i - d, i + d]) { if (j < 0 || j >= n) { cover = []; break; } if (sg[j] !== sg[i]) cover = P.intersect(cover, A[j]); }
      solid = cover.length ? P.subtract(inner, cover) : inner;
      if (cover.length && L.tmax > o.skins * o.lh) { const extra = P.intersect(patch(D, z, P.box(cover)), cover); if (extra.length) solid = P.union(solid, extra); }
      solid = P.open_(solid, 0.45 * s);
      if (solid.length) solid = P.intersect(P.offset(solid, 0.6 * s), inner);
    }
    let sparse = P.subtract(inner, solid);
    if (taken.length) { sparse = P.subtract(sparse, taken); solid = P.subtract(solid, taken); }
    sparse = P.drop(P.open_(sparse, 0.3 * s), 1.5); solid = P.drop(P.open_(solid, 0.3 * s), 0.8);
    for (const q of hatch(P.offset(solid, -0.28 * s), s, (i & 1 ? 1 : -1) * Math.PI / 4)) add(T.SOLID, q, false);
    if (S.pattern === 'growth') { if (sparse.length) for (const q of pat.layer(z, P.offset(sparse, -0.35 * s))) add(T.INFILL, q.p, true); else pat.live = []; }
    else if (sparse.length) {
      const box = P.box(sparse), raw = pat.layer(z, sparse, box, i), clip = P.offset(sparse, -0.25 * s), lines = [];
      for (const q of raw) { const r = q.closed ? close(q.p) : q.p; lines.push(r); }
      for (const q of P.clipLines(lines, clip)) { const r = P.simplify(q, 0.02), m = P.length(r); if (m < 1.2) continue; let w = 1; if (pat.key) { let t = 0, c = 0; for (let k = 0; k < r.length; k += Math.max(2, 2 * Math.floor(r.length / 24))) { t += pat.width(r[k], r[k + 1], z); c++; } w = t / c; } const cl = Math.hypot(r[0] - r[r.length - 2], r[1] - r[r.length - 1]) < 1e-3 && r.length > 6; add(T.INFILL, cl ? r.slice(0, -2) : r, cl, o.w + (w - 1) * s); }
    }
    layers.push({ z: z + h / 2, h, paths: order(paths) });
    if (i % 4 === 3) await tick(i / n);
  }
  return { layers, bead: s, design: D, supports: props.any };
}
const close = p => { const r = new Float64Array(p.length + 2); r.set(p); r[p.length] = p[0]; r[p.length + 1] = p[1]; return r; };
const band = (rings, w) => rings.length ? P.subtract(P.offset(rings, w * 0.51), P.offset(rings, -w * 0.51)) : [];

// Parts of a ring where test() holds; short gaps are bridged and short runs dropped.
function runs(r, test, minRun, minGap) {
  const pts = [], st = 0.8, n = r.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n, l = Math.hypot(r[2 * j] - r[2 * i], r[2 * j + 1] - r[2 * i + 1]), m = Math.max(1, Math.ceil(l / st)); for (let k = 0; k < m; k++) { const x = r[2 * i] + (r[2 * j] - r[2 * i]) * k / m, y = r[2 * i + 1] + (r[2 * j + 1] - r[2 * i + 1]) * k / m; pts.push([x, y, l / m]); } }
  const N = pts.length, on = pts.map(p => test(p[0], p[1]) ? 1 : 0), all = on.reduce((a, b) => a + b, 0); if (!all) return []; if (all === N) return [{ p: r, closed: true }];
  const fill = (v, lim) => { const s0 = on.findIndex((q, i) => q !== v && on[(i + 1) % N] === v); if (s0 < 0) return; let i = 1; while (i <= N) { let k = (s0 + i) % N; if (on[k] !== v) { i++; continue; } let l = 0, j = i; while (j <= N && on[(s0 + j) % N] === v) { l += pts[(s0 + j) % N][2]; j++; } if (l < lim) for (let q = i; q < j; q++) on[(s0 + q) % N] = 1 - v; i = j + 1; } };
  fill(0, minGap); fill(1, minRun); if (on.every(v => v)) return [{ p: r, closed: true }]; const out = [], s0 = on.findIndex((q, i) => !q && on[(i + 1) % N]); if (s0 < 0) return [];
  let cur = null; for (let i = 1; i <= N; i++) { const k = (s0 + i) % N; if (on[k]) (cur || (cur = [])).push(pts[k][0], pts[k][1]); else if (cur) { out.push({ p: P.simplify(Float64Array.from(cur), 0.012), closed: false }); cur = null; } } return out;
}
// Region where the optimised floor or roof is thicker than the standard count
function patch(D, z, b) { const d = 0.9, nx = Math.ceil((b[2] - b[0]) / d) + 5, ny = Math.ceil((b[3] - b[1]) / d) + 5, x0 = b[0] - 2 * d, y0 = b[1] - 2 * d, f = new Float32Array(nx * ny); let any = false; for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const v = D.floor(x0 + i * d, y0 + j * d, z); f[i + nx * j] = v; if (v > 0) any = true; } for (let i = 0; i < nx; i++) f[i] = f[i + nx * (ny - 1)] = -1; for (let j = 0; j < ny; j++) f[nx * j] = f[nx * j + nx - 1] = -1; if (!any) return []; return P.drop(P.evenOdd(P.contours(f, nx, ny, x0, y0, d).filter(c => c.closed).map(c => c.p)), 6); }

// Parallel lines at spacing s and angle a, joined into a serpentine where neighbours touch
export function hatch(R, s, a) {
  if (!R.length) return []; const c = Math.cos(a), d = Math.sin(a), Q = R.map(r => { const o = new Float64Array(r.length); for (let i = 0; i < r.length; i += 2) { o[i] = r[i] * c + r[i + 1] * d; o[i + 1] = -r[i] * d + r[i + 1] * c; } return o; }), b = P.box(Q), out = [], k0 = Math.ceil(b[1] / s), k1 = Math.floor(b[3] / s), rows = [];
  for (let k = k0; k <= k1; k++) rows.push([]);
  for (const r of Q) for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, y0 = r[i + 1], y1 = r[j + 1], lo = Math.min(y0, y1), hi = Math.max(y0, y1); for (let k = Math.max(k0, Math.ceil(lo / s)); k <= k1 && k * s < hi; k++) rows[k - k0].push(r[i] + (k * s - y0) / (y1 - y0) * (r[j] - r[i])); }
  let live = []; const back = (x, y) => [x * c - y * d, x * d + y * c];
  rows.forEach((X, k) => { X.sort((p, q) => p - q); const y = (k + k0) * s, nx = []; for (let i = 0; i + 1 < X.length; i += 2) { const u = X[i], v = X[i + 1]; if (v - u < 0.15) continue; const m = live.findIndex(l => !l.used && Math.abs((l.right ? v : u) - l.x) < 2.2 * s && Math.min(v, l.hi) - Math.max(u, l.lo) > 0); let l; if (m >= 0) { l = live[m]; l.used = true; const a1 = l.right ? v : u, a2 = l.right ? u : v; l.p.push(...back(a1, y), ...back(a2, y)); nx.push({ p: l.p, right: !l.right, x: a2, lo: u, hi: v }); } else { const p = [...back(u, y), ...back(v, y)]; out.push(p); nx.push({ p, right: true, x: v, lo: u, hi: v }); } } live = nx; });
  return out.map(p => Float64Array.from(p));
}
// Inner walls, outer wall, extra walls, solid, infill; nearest neighbour inside each group
function order(paths) {
  const G = [T.SUPPORT, T.ROOF, T.INNER, T.EXTRA, T.OUTER, T.SOLID, T.INFILL], out = []; let x = 0, y = 0;
  for (const g of G) {
    const L = paths.filter(p => p.k === g), used = new Uint8Array(L.length);
    for (let c = 0; c < L.length; c++) {
      let b = -1, bd = 1e18, flip = false, at = 0;
      for (let i = 0; i < L.length; i++) { if (used[i]) continue; const p = L[i].p, m = p.length, a = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (a < bd) { bd = a; b = i; flip = false; } if (!L[i].closed) { const e = (p[m - 2] - x) ** 2 + (p[m - 1] - y) ** 2; if (e < bd) { bd = e; b = i; flip = true; } } }
      used[b] = 1; const q = L[b]; let p = q.p;
      if (q.closed) { // seam: rearmost corner for walls, nearest point for infill
        let s = -1e18; for (let i = 0; i < p.length; i += 2) { const v = g === T.INFILL ? -((p[i] - x) ** 2 + (p[i + 1] - y) ** 2) : p[i + 1] + 0.05 * p[i]; if (v > s) { s = v; at = i; } } if (at) { const r = new Float64Array(p.length); r.set(p.subarray(at)); r.set(p.subarray(0, at), p.length - at); p = r; } x = p[0]; y = p[1];
      } else { if (flip) { const r = new Float64Array(p.length); for (let i = 0; i < p.length; i += 2) { r[i] = p[p.length - 2 - i]; r[i + 1] = p[p.length - 1 - i]; } p = r; } x = p[p.length - 2]; y = p[p.length - 1]; }
      out.push({ ...q, p });
    }
  }
  return out;
}
export function volumes(tp, w0) { const v = [0, 0, 0, 0, 0, 0, 0, 0]; for (const l of tp.layers) for (const p of l.paths) v[p.k] += P.length(p.p, p.closed) * l.h * (p.w - l.h * (1 - Math.PI / 4)); void w0; return v; }
