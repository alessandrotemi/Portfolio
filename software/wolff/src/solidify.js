// Solid lattice for powder and resin printing: original outer skin plus the exact inner cavity surface.
import { isosurface } from './isosurface.js';
import { bounds, triNormals } from './geometry.js';
import { makeGrid, skinDistance, fillFraction } from './voxel.js';
import { Ladder, evalPlane, STEP } from './patterns/implicit.js';
import { GrowthPattern } from './patterns/growth-infill.js';
import { offset, sliceAll, subtract, open_ } from './poly.js';
import { Design } from './fields.js';

// strut layouts in a unit cell
const mid = [[.5, .5, 0], [.5, .5, 1], [.5, 0, .5], [.5, 1, .5], [0, .5, .5], [1, .5, .5]], cor = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1, (i >> 1) & 1, i >> 2]), d2 = (a, b) => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);
const kel = (() => { const V = []; for (const p of [[0, .25, .5], [0, .5, .25], [.25, 0, .5], [.25, .5, 0], [.5, 0, .25], [.5, .25, 0]]) for (let s = 0; s < 8; s++) { const q = p.map((v, a) => .5 + (s >> a & 1 ? -v : v)); if (!V.some(w => d2(w, q) < 1e-9)) V.push(q); } const L = []; V.forEach((a, i) => V.slice(i + 1).forEach(b => { if (Math.abs(d2(a, b) - .125) < 1e-6) L.push([a, b]); })); return L; })();
export const STRUTS = { bcc: cor.map(c => [[.5, .5, .5], c]), octet: [...mid.flatMap(f => cor.filter(c => Math.abs(d2(f, c) - .5) < 1e-6).map(c => [f, c])), ...mid.flatMap((f, i) => mid.slice(i + 1).filter(g => Math.abs(d2(f, g) - .5) < 1e-6).map(g => [f, g]))], kelvin: kel };
function strutTable(key, n = 40) { // distance to the nearest strut on a unit cell, and radius for each density
  const L = STRUTS[key], D = new Float32Array((n + 1) ** 3); let q = 0; const S = [];
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++, q++) { const p = [i / n, j / n, k / n]; let m = 9; for (const [a, b] of L) { const u = b.map((v, c) => v - a[c]), w = p.map((v, c) => v - a[c]), t = Math.max(0, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / d2(a, b))), e = d2(w, u.map(v => v * t)); if (e < m) m = e; } D[q] = Math.sqrt(m); if (i < n && j < n && k < n) S.push(D[q]); }
  S.sort((a, b) => a - b); return { n, D, radius: r => S[Math.min(S.length - 1, Math.floor(r * S.length))] };
}

export async function solidify(S, state, o, tick = async () => {}) {
  // o: { wall: thickness of sheets or diameter of the thinnest strut, res }
  const mesh = S.o.mesh, b = bounds(mesh), L = S.o.limits, key = S.pattern, D = new Design(S, state), d = o.res, pad = 2, dim = b.size.map(v => Math.ceil(v / d) + 2 * pad + 1), [nx, ny, nz] = dim, org = b.lo.map(v => v - pad * d), X = nx * ny;
  if (nx * ny * nz > 60e6) throw new Error('tooBig');
  const open = S.noskin.some(v => v), f = new Float32Array(X * nz).fill(-1), g = S.g;
  // signed depth under the skin, interpolated from the study grid (positive inside)
  const dep = new Float32Array(g.nx * g.ny * g.nz).fill(-g.h), known = new Uint8Array(dep.length), thk = new Float32Array(dep.length); for (let e = 0; e < S.ne; e++) { const q = S.fem.eg[e], c = S.col[e]; dep[q] = Math.min(S.dep[e], 50); known[q] = 1; thk[q] = c < 0 ? 0 : S.noskin[e] ? -0.5 * g.h : state.t[c]; }
  { const st = [1, -1, g.nx, -g.nx, g.nx * g.ny, -g.nx * g.ny], k0 = known.slice(); for (let q = 0; q < dep.length; q++) if (!k0[q]) { let m = 1e9, t = 0, c = 0; for (const s of st) { const r = q + s; if (r >= 0 && r < dep.length && k0[r]) { m = Math.min(m, dep[r]); t += thk[r]; c++; } } if (c) { dep[q] = Math.min(m, 0.5 * g.h) - g.h; thk[q] = t / c; } } }
  let sheet;
  const strut = STRUTS[key] ? strutTable(key) : null, ladder = strut || key === 'growth' ? null : new Ladder(key, L.rmin, o.wall, false), cell = strut ? o.wall / 2 / strut.radius(L.rmin) : 0;
  const grow = key === 'growth' ? { pat: new GrowthPattern(D, { bead: o.wall, rmin: L.rmin, rmax: L.rmax }), sl: sliceAll(mesh, Array.from({ length: nz }, (_, k) => Math.min(b.hi[2] - 1e-3, Math.max(b.lo[2] + 1e-3, org[2] + k * d)))) } : null;
  for (let k = pad; k < nz - pad; k++) {
    const z = org[2] + k * d; let A = null, B = {}, dist = null;
    if (grow) { dist = new Float32Array(X).fill(9); const R = open_(offset(grow.sl[k], -L.tmin), 0.4); if (R.length) for (const l of grow.pat.layer(z, R)) { const p = l.p, n = p.length / 2, w = Math.ceil(o.wall * 0.8 / d) + 1; for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = p[2 * i], ay = p[2 * i + 1], ux = p[2 * j] - ax, uy = p[2 * j + 1] - ay, l2 = ux * ux + uy * uy || 1e-9, i0 = Math.floor((Math.min(ax, ax + ux) - org[0]) / d) - w, i1 = Math.ceil((Math.max(ax, ax + ux) - org[0]) / d) + w, j0 = Math.floor((Math.min(ay, ay + uy) - org[1]) / d) - w, j1 = Math.ceil((Math.max(ay, ay + uy) - org[1]) / d) + w; for (let v = Math.max(0, j0); v <= Math.min(ny - 1, j1); v++) for (let u = Math.max(0, i0); u <= Math.min(nx - 1, i1); u++) { const x = org[0] + u * d - ax, y = org[1] + v * d - ay, t = Math.max(0, Math.min(1, (x * ux + y * uy) / l2)), e = Math.hypot(x - t * ux, y - t * uy); if (e < dist[u + nx * v]) dist[u + nx * v] = e; } } } }
    for (let j = pad; j < ny - pad; j++) for (let i = pad; i < nx - pad; i++) {
      const x = org[0] + i * d, y = org[1] + j * d, h = D.tri(dep, x, y, z); if (h < -0.8 * g.h) continue; const q = i + nx * j, t = D.tri(thk, x, y, z), r = D.density(x, y, z); let s;
      if (strut) { const u = [x, y, z].map(v => { const w = v / cell; return (w - Math.floor(w)) * strut.n; }), a = u.map(Math.floor), c = u.map((v, m) => v - a[m]), N = strut.n + 1, Q = a[0] + N * (a[1] + N * a[2]), T = strut.D, l = m => T[m] * (1 - c[0]) + T[m + 1] * c[0]; s = strut.radius(Math.min(0.9, r)) * cell - ((l(Q) * (1 - c[1]) + l(Q + N) * c[1]) * (1 - c[2]) + (l(Q + N * N) * (1 - c[1]) + l(Q + N * N + N) * c[1]) * c[2]) * cell; }
      else if (grow) s = o.wall / 2 - dist[q];
      else { // distance to a graded sheet: |F| / |grad F|
        const [n, m] = ladder.at(r), F = v => B[v] || (B[v] = [evalPlane(key, ladder.size(v), org[0], org[1], z, d, nx, ny, new Float32Array(X)), evalPlane(key, ladder.size(v), org[0], org[1], z + d / 2, d, nx, ny, new Float32Array(X))]), U = F(n), V = m > 0 ? F(n + 1) : U, G = (c, l) => (1 - m) * U[l][c] + m * V[l][c], v = G(q, 0), gx = (G(q + 1, 0) - G(q - 1, 0)) / (2 * d), gy = (G(q + nx, 0) - G(q - nx, 0)) / (2 * d), gz = (G(q, 1) - v) / (d / 2), w = 2 * Math.PI / ladder.size(n + m), th = o.wall * Math.min(1.3, Math.max(0.8, r / (ladder.density(n) * Math.pow(STEP, m)))); s = th / 2 - Math.abs(v) / Math.sqrt(gx * gx + gy * gy + gz * gz + 0.06 * w * w); }
      void A; f[q + X * k] = Math.min(h - t, -s); // cavity: below the skin and outside the lattice
    }
    if (k % 6 === 0) await tick(0.8 * k / nz);
  }
  if (!open) { const cav = isosurface(f, nx, ny, nz, org, d); for (let i = 0; i < cav.tri.length; i += 3) { const a = cav.tri[i + 1]; cav.tri[i + 1] = cav.tri[i + 2]; cav.tri[i + 2] = a; } return { meshes: [mesh, cav], open }; }
  // with openings the cavity cuts through the skin: rebuild the whole solid
  const grid = { nx, ny, nz, h: d, org: org.map(v => v - d / 2) }, fr = fillFraction(mesh, grid, 1).frac, sd = skinDistance({ pos: mesh.pos, tri: mesh.tri }, grid, 0, new Uint8Array(X * nz)).dist, N = triNormals(mesh); void N; void makeGrid; void subtract;
  for (let q = 0; q < f.length; q++) { const a = Math.min(sd[q], 3 * d), s = fr[q] > 0.5 ? a : -a; f[q] = Math.min(s, -f[q]); } for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!i || !j || !k || i === nx - 1 || j === ny - 1 || k === nz - 1) f[i + nx * j + X * k] = -1;
  await tick(0.95); return { meshes: [isosurface(f, nx, ny, nz, org, d)], open };
}
