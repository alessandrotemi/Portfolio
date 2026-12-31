// Load study and infill optimisation on a voxel model.
// Design variables: local infill density (core) and local thickness of the solid skin (walls, floors, roofs).
import { Fem } from './fem.js';
import { hexStiffness } from './element.js';
import { makeGrid, fillFraction, skinDistance } from './voxel.js';
import { triNormals, volume, bounds } from './geometry.js';
import { Law, PATTERNS, solidC, layered, scaleC } from './laws.js';
import { fatigueFactor } from './materials.js';
import { Round } from './crew.js';

const G0 = 9.80665, clamp = (v, a, b) => v < a ? a : v > b ? b : v, KNOCK = 0.6, HOT = 0.002;
export class Stop extends Error {}
// two directions across d, and across each other
export function sideways(dir) { const l = Math.hypot(...dir) || 1, d = dir.map(v => v / l), u = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], x = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], m = Math.hypot(...x), a = x.map(v => v / m); return [a, [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]]]; }

export class Study {
  // o: { mesh, fixed:[{tris, kind}], open:[tris], cases:[{name, loads:[...]}], mat, pattern, target, limits, sf, cycles, useBuckling }
  constructor(o, tick) { this.o = o; this.tick = tick || (async () => {}); }

  async init() {
    const { mesh, target = 40000 } = this.o, g = this.g = makeGrid(mesh, target), f = fillFraction(mesh, g), { nx, ny, nz, h, org } = g;
    this.vol = Math.abs(volume(mesh)); this.oddRays = f.oddRays;
    const act = f.frac.map(v => v > 0.12 ? 1 : 0), active = Uint8Array.from(act); this.keepLargest(active, nx, ny, nz);
    const fem = this.fem = await Fem.create(); fem.setup(nx, ny, nz, g.levels, active);
    const ne = this.ne = fem.ne, lim = this.o.limits; this.V = h * h * h;
    const D = skinDistance(mesh, g, lim.tmax + 3 * h, active), N = this.N = triNormals(mesh), T = mesh.tri, p = mesh.pos;
    this.fr = new Float32Array(ne); this.dep = new Float32Array(ne); this.nt = new Int32Array(ne); this.nrm = new Float32Array(3 * ne); this.loc = new Float32Array(3 * ne);
    let sum = 0;
    for (let e = 0; e < ne; e++) {
      const q = fem.eg[e], fr = f.frac[q]; this.fr[e] = Math.min(1, fr); sum += this.fr[e];
      const t = D.near[q], c = [org[0] + (q % nx + .5) * h, org[1] + (Math.floor(q / nx) % ny + .5) * h, org[2] + (Math.floor(q / nx / ny) + .5) * h];
      this.nt[e] = t; let d = D.dist[q];
      if (t >= 0 && d < 2 * h) { // inside or outside, from the fill and the plane of the nearest facet
        const a = 3 * T[3 * t], s = (c[0] - p[a]) * N.normal[3 * t] + (c[1] - p[a + 1]) * N.normal[3 * t + 1] + (c[2] - p[a + 2]) * N.normal[3 * t + 2];
        if (d < 0.9 * h && s > 0 && fr < 0.6) d = -d;
      }
      this.dep[e] = d;
      if (t >= 0) for (let a = 0; a < 3; a++) this.nrm[3 * e + a] = N.normal[3 * t + a];
    }
    this.volScale = this.vol / (sum * this.V);
    // each skin voxel looks for the surface voxel it belongs to
    this.col = new Int32Array(ne); this.surf = [];
    for (let e = 0; e < ne; e++) {
      this.col[e] = e; const d = this.dep[e]; if (d > lim.tmax + 1.5 * h || this.nt[e] < 0) { this.col[e] = -1; continue; }
      if (d <= 0.6 * h) continue;
      const q = fem.eg[e], i = [q % nx, Math.floor(q / nx) % ny, Math.floor(q / nx / ny)], m = d / h - 0.3; let best = -1, bd = 1e9;
      const x = i.map((v, a) => v + this.nrm[3 * e + a] * m), r = x.map(Math.round);
      for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const u = r[0] + a, v = r[1] + b, w = r[2] + c; if (u < 0 || v < 0 || w < 0 || u >= nx || v >= ny || w >= nz) continue;
        const k = fem.emap[u + nx * (v + ny * w)]; if (k < 0 || this.dep[k] > 0.6 * h) continue; const l = (u - x[0]) ** 2 + (v - x[1]) ** 2 + (w - x[2]) ** 2; if (l < bd) { bd = l; best = k; }
      }
      this.col[e] = best >= 0 ? best : e;
    }
    for (let e = 0; e < ne; e++) if (this.col[e] === e) this.surf.push(e);
    // point where the skin stress is read: on the outer surface of the voxel
    for (let e = 0; e < ne; e++) { const k = clamp(this.dep[e], -h / 2, h / 2) * 2 / h; for (let a = 0; a < 3; a++) this.loc[3 * e + a] = clamp(this.nrm[3 * e + a] * k, -1, 1); }
    this.setBoundary(); this.setMaterial();
    return this;
  }

  // Finished studies keep what exports and edits read, and let go of the solver, which is by far the largest part
  slim() { const f = this.fem; if (f.asleep) return this; this.fem = { asleep: true, ne: f.ne, nn: f.nn, eg: f.eg, emap: f.emap, ng: f.ng }; for (const k of ['K0', 'K1', 'loc', 'N']) delete this[k]; if (this.cases) { this.drawn = this.drawn.map(c => ({ name: c.name, total: c.total })); this.cases = this.basis = this.drawn; } return this; }
  async wake() { if (!this.fem.asleep) return; const { nx, ny, nz, levels } = this.g, f = await Fem.create(); f.setup(nx, ny, nz, levels, Uint8Array.from(this.fem.emap, v => v >= 0 ? 1 : 0)); this.fem = f; }

  keepLargest(a, nx, ny, nz) { // drop voxel crumbs that are not attached to the part
    const N = a.length, lab = new Int32Array(N), st = new Int32Array(N); let best = 0, bn = 0, L = 0;
    for (let s = 0; s < N; s++) {
      if (!a[s] || lab[s]) continue; L++; let n = 0, c = 0; st[n++] = s; lab[s] = L;
      while (n) { const q = st[--n]; c++; const i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / nx / ny);
        for (const [ok, r] of [[i > 0, q - 1], [i < nx - 1, q + 1], [j > 0, q - nx], [j < ny - 1, q + nx], [k > 0, q - nx * ny], [k < nz - 1, q + nx * ny]]) if (ok && a[r] && !lab[r]) { lab[r] = L; st[n++] = r; } }
      if (c > bn) { bn = c; best = L; }
    }
    this.pieces = L; if (L > 1) for (let i = 0; i < N; i++) if (lab[i] !== best) a[i] = 0;
  }

  // Points sampled over a set of triangles: fn(x, y, z, area, triangle)
  samples(tris, fn) {
    const { mesh } = this.o, p = mesh.pos, T = mesh.tri, st = this.g.h * 0.45;
    for (const t of tris) {
      const a = 3 * T[3 * t], b = 3 * T[3 * t + 1], c = 3 * T[3 * t + 2], l = Math.max(Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]), Math.hypot(p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]), Math.hypot(p[c] - p[b], p[c + 1] - p[b + 1], p[c + 2] - p[b + 2]));
      const n = clamp(Math.ceil(l / st), 1, 400), A = this.N.area[t] / (n * n);
      for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) for (let k = 0; k < (i + j < n - 1 ? 2 : 1); k++) {
        const u = (i + (k ? 2 : 1) / 3) / n, v = (j + (k ? 2 : 1) / 3) / n;
        fn(p[a] + u * (p[b] - p[a]) + v * (p[c] - p[a]), p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]), p[a + 2] + u * (p[b + 2] - p[a + 2]) + v * (p[c + 2] - p[a + 2]), A, t);
      }
    }
  }
  voxelAt(x, y, z, t) { // active voxel just under the surface point
    const { nx, ny, nz, h, org } = this.g, n = this.N.normal, em = this.fem.emap;
    for (const d of [0.25, 0.6, 1.0, 1.5, -0.3]) {
      const i = Math.floor((x - n[3 * t] * d * h - org[0]) / h), j = Math.floor((y - n[3 * t + 1] * d * h - org[1]) / h), k = Math.floor((z - n[3 * t + 2] * d * h - org[2]) / h);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) continue; const e = em[i + nx * (j + ny * k)]; if (e >= 0) return e;
    }
    return -1;
  }

  setBoundary() {
    const { fem, g, ne } = this, { nx, ny, h, org } = g, fix = new Uint8Array(fem.n), hot = new Uint8Array(ne), o = this.o;
    this.pad = new Uint8Array(ne); this.held = new Uint8Array(ne); let fixed = 0; // held: surfaces to keep that carry nothing
    for (const k of o.keep || []) this.samples(k, (x, y, z, A, t) => { const e = this.voxelAt(x, y, z, t); if (e >= 0) this.held[e] = 1; });
    const mark = e => { hot[e] = 1; this.pad[e] = 1; }, edge = new Uint8Array(ne);
    for (const f of o.fixed) { const flat = f.kind !== 'slide' && this.flat(f.tris); this.samples(f.tris, (x, y, z, A, t) => {
      const e = this.voxelAt(x, y, z, t); if (e < 0) return; mark(e); if (flat) edge[e] = 1;
      const n = [0, 1, 2].map(a => this.N.normal[3 * t + a]), ax = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : (Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2);
      let near = -1, nd = 1e9;
      for (let c = 0; c < 8; c++) {
        const v = fem.en[8 * e + c], q = fem.ng[v], X = [org[0] + (q % (nx + 1)) * h, org[1] + (Math.floor(q / (nx + 1)) % (ny + 1)) * h, org[2] + Math.floor(q / (nx + 1) / (ny + 1)) * h];
        const d = Math.abs((X[0] - x) * n[0] + (X[1] - y) * n[1] + (X[2] - z) * n[2]), r = Math.hypot(X[0] - x, X[1] - y, X[2] - z); if (r < nd) { nd = r; near = v; }
        if (d < 0.55 * h && r < 1.3 * h) near = near === -2 ? -2 : (this.fixNode(fix, v, f.kind, ax), near);
      }
      if (near >= 0) this.fixNode(fix, near, f.kind, ax);
    }); }
    for (let i = 0; i < fix.length; i++) fixed += fix[i];
    this.nfixed = fixed; fem.setFixed(fix); this.fix = fix;
    // one force vector per situation. Where the load may lean (o.lean: sideways force as a share of the load), the two sideways
    // directions are solved as well, and the design has to hold in four combinations of the three: drawn load plus or minus
    // each sideways one. Solutions add up, so four readings cost three solutions
    const slot = (c, loads) => ({ name: c.name, pb: fem.vec(), px: fem.vec(), loads }), basis = this.basis = [], cases = []; this.drawn = [];
    for (const c of o.cases) { const m = basis.length, F = o.lean ? c.loads.filter(l => l.kind === 'force') : []; basis.push(slot(c, c.loads)); this.drawn.push(basis[m]); this.loadCase(basis[m], mark); if (!F.length) { cases.push({ parts: [[m, 1]] }); continue; }
      for (const k of [0, 1]) { const q = slot(c, F.map(l => ({ ...l, dir: sideways(l.dir)[k] }))); basis.push(q); this.loadCase(q); for (const g of [1, -1]) cases.push({ parts: [[m, 1], [m + 1 + k, g * o.lean]] }); } }
    this.cases = cases.length === basis.length && cases.every(c => c.parts.length === 1) ? basis : cases.map(c => c.parts.length === 1 ? basis[c.parts[0][0]] : { ...slot(basis[c.parts[0][0]]), parts: c.parts });
    // stresses next to supports and loads are not meaningful: leave them out of the safety factor
    // A flat face held perfectly still has an infinite stress along its rim, which no real wall or screw gives: there the distance
    // grows with the thickness of the branches. Around holes the short one stays, or a lug that tears out would go unnoticed
    const st = [1, nx, nx * ny], N = hot.slice(), more = (A, n) => { for (let r = 0; r < n; r++) { const p = A.slice(); for (let e = 0; e < ne; e++) if (p[e]) { const q = fem.eg[e]; for (const s of st) for (const d of [-s, s]) { const k = fem.emap[q + d]; if (k >= 0) A[k] = 1; } } } return A; };
    const rings = Math.max(1, o.clear ? Math.round(o.clear / h) - 1 : Math.round(2.5 / h)), wide = Math.max(rings, Math.round((o.member ? Math.max(4.5, 0.75 * o.member) : 0) / h)); more(N, rings); if (wide > rings && edge.includes(1)) { more(edge, wide); for (let e = 0; e < ne; e++) if (edge[e]) N[e] = 1; } // fixed distances, so that the result does not depend on the grid
    this.hot = N; this.clear = (rings + 1) * h;
    this.noskin = new Uint8Array(ne); const open = new Set((o.open || []).flat()); for (let e = 0; e < ne; e++) if (open.has(this.nt[e])) this.noskin[e] = 1;
  }
  // Solves every situation. own(c): right side of a case with its own weight. Returns the work done by the loads
  async settle(tol, maxit, own) {
    const { fem, basis, cases } = this, round = new Round(fem, basis.length), rhs = c => c.gravity ? own(c) : c.pb; for (const c of basis) round.add(rhs(c), c.px, tol, maxit); const its = await round.done();
    const C = cases.map(c => { if (!c.parts) return fem.x.dot(rhs(c), c.px, fem.n); this.mix(c.pb, c.parts.map(([i, w]) => [rhs(basis[i]), w])); this.mix(c.px, c.parts.map(([i, w]) => [basis[i].px, w])); return fem.x.dot(c.pb, c.px, fem.n); }); return { its, C };
  }
  mix(to, list) { const { fem } = this, o = fem.f64(to); o.fill(0); for (const [p, w] of list) { const a = fem.f64(p); for (let i = 0; i < o.length; i++) o[i] += w * a[i]; } }
  // The adjoint systems. put(k, p): writes the right side of case k into the empty vector p; lam: one start and result for each
  // solved direction. Also here three solutions do for four combinations
  async adjoint(lam, put, tol, tick) {
    const { fem, basis, cases } = this, n = basis.length, round = new Round(fem, n), p = this.pa ||= fem.vec(), same = cases === basis, sum = same ? null : this.sum ||= basis.map(() => fem.vec()); for (let i = 0; i < n; i++) lam[i] ||= fem.vec(); if (sum) for (const q of sum) fem.f64(q).fill(0);
    for (let k = 0; k < cases.length; k++) { fem.f64(p).fill(0); put(k, p); if (same) round.add(p, lam[k], tol, 120); else { const a = fem.f64(p); for (const [i, w] of cases[k].parts || [[basis.indexOf(cases[k]), 1]]) { const o = fem.f64(sum[i]); for (let j = 0; j < o.length; j++) o[j] += w * a[j]; } } if (tick) await tick(); }
    if (sum) for (let i = 0; i < n; i++) round.add(sum[i], lam[i], tol, 120); return round.done();
  }
  // nodal forces of one load case
  loadCase(c, mark = () => {}) {
      const b = this.fem.f64(c.pb); b.fill(0); c.gravity = null; c.total = [0, 0, 0];
      for (const l of c.loads) {
        if (l.kind === 'gravity') { const d = Math.hypot(...l.dir) || 1; c.gravity = l.dir.map(v => v / d * l.value * G0); continue; }
        let area = 0, cen = [0, 0, 0]; const S = [];
        this.samples(l.tris, (x, y, z, A, t) => { const e = this.voxelAt(x, y, z, t); if (e < 0) return; mark(e); area += A; cen[0] += A * x; cen[1] += A * y; cen[2] += A * z; S.push([x, y, z, A, t, e]); });
        if (!area) continue; cen = cen.map(v => v / area); l.area = area; l.centre = cen;
        const u = l.dir ? l.dir.map(v => v / (Math.hypot(...l.dir) || 1)) : null; let J = 0;
        if (l.kind === 'moment') for (const s of S) { const r = [s[0] - cen[0], s[1] - cen[1], s[2] - cen[2]], k = r[0] * u[0] + r[1] * u[1] + r[2] * u[2]; J += s[3] * (r[0] ** 2 + r[1] ** 2 + r[2] ** 2 - k * k); }
        for (const [x, y, z, A, t, e] of S) {
          let F;
          if (l.kind === 'pressure') F = [0, 1, 2].map(a => -this.N.normal[3 * t + a] * l.value * A);
          else if (l.kind === 'normal') F = [0, 1, 2].map(a => this.N.normal[3 * t + a] * l.value * A / area);
          else if (l.kind === 'moment') { const r = [x - cen[0], y - cen[1], z - cen[2]], k = l.value * A / J; F = [(u[1] * r[2] - u[2] * r[1]) * k, (u[2] * r[0] - u[0] * r[2]) * k, (u[0] * r[1] - u[1] * r[0]) * k]; }
          else F = u.map(v => v * l.value * A / area);
          this.spread(b, e, x, y, z, F); for (let a = 0; a < 3; a++) c.total[a] += F[a];
        }
      }
  }
  flat(tris) { const n = this.N.normal, a = tris[0]; return a !== undefined && tris.every(t => n[3 * t] * n[3 * a] + n[3 * t + 1] * n[3 * a + 1] + n[3 * t + 2] * n[3 * a + 2] > 0.98); }
  fixNode(fix, v, kind, ax) { if (kind === 'slide') fix[3 * v + ax] = 1; else fix[3 * v] = fix[3 * v + 1] = fix[3 * v + 2] = 1; }
  spread(b, e, x, y, z, F) {
    const { nx, ny, h, org } = this.g, q = this.fem.eg[e], i = [q % nx, Math.floor(q / nx) % ny, Math.floor(q / nx / ny)], r = [x, y, z].map((v, a) => clamp((v - org[a]) / h - i[a], 0, 1));
    for (let c = 0; c < 8; c++) { const w = (c & 1 ? r[0] : 1 - r[0]) * (c & 2 ? r[1] : 1 - r[1]) * (c & 4 ? r[2] : 1 - r[2]), v = 3 * this.fem.en[8 * e + c]; for (let a = 0; a < 3; a++) b[v + a] += w * F[a]; }
  }

  setMaterial() {
    const { o, g } = this, m = this.mat = o.mat, L = o.limits, key = this.pattern = o.pattern;
    this.ff = o.cycles ? fatigueFactor(m, o.cycles) : 1; this.sxy = m.s * this.ff; this.sz = m.sz * this.ff;
    this.Cs = solidC(m); this.ratios = key === 'lines' ? [50, 65, 80] : [50]; this.nang = PATTERNS[key].angles || 1;
    this.NL = key === 'lines' ? 20 : 88; this.lev = Array.from({ length: this.NL }, (_, i) => L.rmin * Math.pow(1 / L.rmin, i / (this.NL - 1)));
    const nt = 1 + this.NL * this.nang * this.ratios.length, K = new Float64Array(nt * 576), h = g.h; this.CT = [this.Cs];
    hexStiffness(this.Cs, K, 0); let q = 1; this.laws = this.ratios.map(r => new Law(key, r));
    for (const law of this.laws) for (let a = 0; a < this.nang; a++) for (let l = 0; l < this.NL; l++, q++) { const C = layered(scaleC(law.C(this.lev[l], a * Math.PI / this.nang), m.E), m.ez); this.CT[q] = C; hexStiffness(C, K, q * 576); }
    for (let i = 0; i < K.length; i++) K[i] *= h; this.fem.setTables(K);
    this.str = this.laws.map(law => this.lev.map(r => { const s = law.strength(r), b = law.buckling(r); return [s[0] * this.sxy, s[1] * this.sxy, s[1] * this.sz, s[2] * this.sxy * Math.min(1, 1.05 * m.sz / m.s), s[3] * this.sxy, b[0] * m.E * KNOCK, b[1] * m.E * KNOCK]; }));
  }

  // uniform design: density r everywhere, skin thickness t everywhere
  uniform(r, t) { const ne = this.ne, s = { r: new Float32Array(ne).fill(r), t: new Float32Array(ne).fill(t), a: new Uint8Array(ne), q: new Uint8Array(ne) }; if (this.nang > 1) { s.a.fill(Math.round(this.nang / 4)); } return s; }

  skinShare(s) { // share of each voxel occupied by the solid skin
    const { ne, fr, dep, col } = this, h = this.g.h, P = this.ps || (this.ps = new Float32Array(ne));
    for (let e = 0; e < ne; e++) {
      const c = col[e]; if (c < 0 || this.noskin[e]) { P[e] = 0; continue; }
      const t = s.t[c], top = dep[e] + h / 2, lo = Math.max(0, dep[e] - h / 2), span = Math.min(top, h); P[e] = span <= 0 ? fr[e] : fr[e] * clamp((Math.min(t, top) - lo) / Math.max(1e-6, top - lo), 0, 1);
    }
    return P;
  }
  mass(s) { const P = this.skinShare(s); let m = 0; for (let e = 0; e < this.ne; e++) m += P[e] + (this.fr[e] - P[e]) * s.r[e]; return m * this.V * this.volScale * this.mat.rho / 1000; }
  levelOf(r) { return clamp(Math.round(Math.log(r / this.lev[0]) / Math.log(this.lev[this.NL - 1] / this.lev[0]) * (this.NL - 1)), 0, this.NL - 1); }
  tableOf(s, e) { return 1 + this.levelOf(s.r[e]) + this.NL * (s.a[e] + this.nang * s.q[e]); }

  async evaluate(s, opt = {}) {
    const { ne, fem, fr } = this, P = this.skinShare(s), tA = new Int32Array(ne), cA = new Float32Array(ne), tB = new Int32Array(ne), cB = new Float32Array(ne);
    for (let e = 0; e < ne; e++) { cA[e] = P[e]; tB[e] = this.tableOf(s, e); cB[e] = Math.max(0, fr[e] - P[e]); if (cA[e] < 1e-3) cA[e] = 0; if (cB[e] < 1e-3) cB[e] = 0; }
    fem.setElements(tA, cA, tB, cB); fem.assemble();
    const R = { fi: new Float32Array(ne), fc: new Float32Array(ne), fs: new Float32Array(ne), C: [], its: 0, u: [], eps: [], dmax: [], tab: tB, ps: P.slice() };
    const q = await this.settle(opt.tol || 2e-4, opt.maxit || 160, c => this.withGravity(c, s, P)); R.its = q.its; R.C = q.C; R.res = fem.res;
    for (const c of this.cases) { const ec = fem.strain(c.px, this.g.h), es = fem.strain(c.px, this.g.h, this.loc); R.eps.push(ec); this.stresses(s, P, ec, es, tB, R); await this.tick(); }
    // what is shown afterwards is always the load as it was drawn
    for (const c of this.drawn) { const u = fem.f64(c.px); let d = 0; for (let i = 0; i < fem.n; i += 3) d = Math.max(d, u[i] ** 2 + u[i + 1] ** 2 + u[i + 2] ** 2); R.dmax.push(Math.sqrt(d)); if (!opt.full) continue; R.u.push(Float32Array.from(u)); const V = { fs: new Float32Array(ne), fc: new Float32Array(ne) }; this.stresses(s, P, fem.strain(c.px, this.g.h), fem.strain(c.px, this.g.h, this.loc), tB, V, true); (R.sig ||= []).push(V.sig); }
    // average between neighbouring voxels: removes the ripple that a voxel grid leaves on slanted walls
    const K = this.near(), sk = new Uint8Array(ne), co = new Uint8Array(ne); for (let e = 0; e < ne; e++) { sk[e] = P[e] > 0.02 && this.dep[e] < 0.75 * this.g.h ? 1 : 0; co[e] = fr[e] - P[e] > 0.02 ? 1 : 0; }
    R.fs = this.smooth(R.fs, P, K, sk); R.fc = this.smooth(R.fc, null, K, co);
    this.safety(R, P); return R;
  }
  withGravity(c, s, P) {
    const fem = this.fem, p = this.pg || (this.pg = fem.vec()), b = fem.f64(p); b.set(fem.f64(c.pb)); const k = this.V * this.volScale * this.mat.rho * 1e-6; // N per (m/s2)
    for (let e = 0; e < this.ne; e++) { const m = (P[e] + (this.fr[e] - P[e]) * s.r[e]) * k / 8; for (let n = 0; n < 8; n++) { const v = 3 * fem.en[8 * e + n]; for (let a = 0; a < 3; a++) b[v + a] += m * c.gravity[a]; } }
    return p;
  }

  // Utilisation (1 = at the limit with safety factor 1) for skin and core, envelope over the load cases
  stresses(s, P, ec, es, tab, R, full) {
    const { ne, Cs, CT, nrm } = this, A = new Float64Array(6), bk = this.o.useBuckling, sz = this.sz, sx = this.sxy, NL = this.NL;
    const sig = full ? R.sig = new Float32Array(6 * ne) : null;
    const S2 = R.S2 || (R.S2 = new Float32Array(3 * ne));
    for (let e = 0; e < ne; e++) {
      let f = 0; const o = 6 * e;
      if (P[e] > 0.02) {
        for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 6; j++) v += Cs[i * 6 + j] * es[o + j]; A[i] = v; }
        if (this.dep[e] < 0.6 * this.g.h && !this.pad[e]) { // free surface: no stress across it
          const n0 = nrm[3 * e], n1 = nrm[3 * e + 1], n2 = nrm[3 * e + 2], M = [n0 * n0, n1 * n1, n2 * n2, 2 * n1 * n2, 2 * n0 * n2, 2 * n0 * n1]; let nn = 0, d = 0; const Q = [0, 0, 0, 0, 0, 0];
          for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 6; j++) v += Cs[i * 6 + j] * M[j]; Q[i] = v; d += v * M[i]; nn += A[i] * M[i]; }
          for (let i = 0; i < 6; i++) A[i] -= nn / d * Q[i];
        }
        const vm = Math.sqrt(0.5 * ((A[0] - A[1]) ** 2 + (A[1] - A[2]) ** 2 + (A[2] - A[0]) ** 2) + 3 * (A[3] ** 2 + A[4] ** 2 + A[5] ** 2)), zt = Math.max(0, A[2]) / sz, tz = (A[3] ** 2 + A[4] ** 2) / (0.6 * sz) ** 2;
        f = Math.max(vm / sx, Math.sqrt(zt * zt + tz)); if (f > R.fs[e]) R.fs[e] = f;
        if (sig) for (let i = 0; i < 6; i++) sig[o + i] += P[e] * A[i];
      }
      if (this.fr[e] - P[e] > 0.02) {
        const t = tab[e], C = CT[t], l = (t - 1) % NL, q = this.str[s.q[e]][l];
        for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 6; j++) v += C[i * 6 + j] * ec[o + j]; A[i] = v; }
        if (sig) for (let i = 0; i < 6; i++) sig[o + i] += (this.fr[e] - P[e]) * A[i];
        const w = Math.abs(A[0]) + Math.abs(A[1]) + Math.abs(A[5]); if (w > 0) { S2[3 * e] += A[0] ** 2 + A[5] ** 2; S2[3 * e + 1] += A[1] ** 2 + A[5] ** 2; S2[3 * e + 2] += (A[0] + A[1]) * A[5]; }
        let x = A[0], y = A[1], xy = A[5], xz = A[4], yz = A[3]; const z = A[2];
        if (s.a[e]) { const a = s.a[e] * Math.PI / this.nang, c = Math.cos(a), d = Math.sin(a); const X = x * c * c + y * d * d + 2 * xy * c * d, Y = x * d * d + y * c * c - 2 * xy * c * d; xy = (y - x) * c * d + xy * (c * c - d * d); x = X; y = Y; const u = xz * c + yz * d; yz = -xz * d + yz * c; xz = u; }
        const a = x / q[0], b = y / q[0], c = z / (z > 0 ? q[2] : q[1]);
        f = Math.sqrt(Math.max(0, a * a + b * b + c * c - 0.5 * (a * b + b * c + a * c) + (xz * xz + yz * yz) / (q[3] * q[3]) + xy * xy / (q[4] * q[4])));
        if (bk) { const m = (x + y) / 2 - Math.hypot((x - y) / 2, xy); f = Math.max(f, -m / q[5], -z / q[6]); }
        if (f > R.fc[e]) R.fc[e] = f;
      }
    }
  }
  // How much of the most stressed volume a reading may leave out: voxel corners always read too high. At most 0.2 %, and never
  // enough to overlook the section of a slender branch, however large the part is
  spare(tot) { const m = this.o.member; return Math.min(HOT * tot, m ? Math.max(3, 0.2 * m ** 3 / this.V) : Infinity); }
  // Safety factor, without that volume and without the voxels touching supports and loads
  safety(R, P) {
    const v = [], w = []; let tot = 0;
    for (let e = 0; e < this.ne; e++) { R.fi[e] = Math.max(R.fs[e], R.fc[e]); if (this.hot[e]) continue; v.push(e); tot += this.fr[e]; }
    v.sort((a, b) => R.fi[b] - R.fi[a]); const most = this.spare(tot); let s = 0, i = 0; while (i < v.length - 1 && s < most) s += this.fr[v[i++]];
    R.fmax = v.length ? R.fi[v[Math.max(0, i - 1)]] : 0; R.sf = R.fmax > 0 ? 1 / R.fmax : 99; R.worst = v[Math.max(0, i - 1)];
  }

  // Stresses are averaged over a fixed distance before they are read. That removes the ripple of the voxels, and printed plastic
  // does not feel a peak much narrower than this either (Ahmed, Susmel 2018 measured a critical distance of 4.6 mm for PLA; less is safer)
  near() { return this.K0 ||= this.kernel(Math.max(2.4, 1.9 * this.g.h)); }
  kernel(rad) { const h = this.g.h, r = Math.max(1, Math.floor(rad / h)), K = []; for (let c = -r; c <= r; c++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const w = rad - Math.hypot(a, b, c) * h; if (w > 0) K.push([a, b, c, w]); } return K; }
  // weighted average over the neighbours in K; with `only`, among the marked voxels alone
  smooth(v, wt, K, only) {
    const { fem, ne } = this, k = K.fem || Object.defineProperty(K, 'fem', { value: fem.kernel(K), enumerable: false }).fem, g = new Float32Array(ne), a = new Float32Array(ne), out = new Float32Array(ne);
    for (let e = 0; e < ne; e++) { const w = only && !only[e] ? 0 : wt ? wt[e] : 1; g[e] = w; a[e] = w * v[e]; }
    const s = fem.conv(a, k), n = fem.conv(g, k); for (let e = 0; e < ne; e++) out[e] = (only && !only[e]) || !(n[e] > 1e-30) ? v[e] : s[e] / n[e]; return out;
  }

  orient(s, R) { // stress lines: follow the smoothed principal directions of all load cases together
    if (this.nang < 2 && this.pattern !== 'growth') return; const Kq = this.K1 || (this.K1 = this.kernel(Math.max(5, 2.5 * this.g.h))), c = [0, 1, 2].map(k => { const v = new Float32Array(this.ne); for (let e = 0; e < this.ne; e++) v[e] = R.S2[3 * e + k]; return this.smooth(v, null, Kq); });
    this.dir = new Float32Array(this.ne); this.bal = new Float32Array(this.ne);
    for (let e = 0; e < this.ne; e++) {
      const x = c[0][e], y = c[1][e], xy = c[2][e], m = (x + y) / 2, d = Math.hypot((x - y) / 2, xy), a = 0.5 * Math.atan2(2 * xy, x - y), s1 = Math.sqrt(Math.max(0, m + d)), s2 = Math.sqrt(Math.max(0, m - d)), f = s1 + s2 > 0 ? s1 / (s1 + s2) : 0.5;
      this.dir[e] = a; this.bal[e] = f; if (this.nang < 2) continue; s.a[e] = ((Math.round(a / Math.PI * this.nang) % this.nang) + this.nang) % this.nang; s.q[e] = f > 0.73 ? 2 : f > 0.575 ? 1 : 0;
    }
  }
}
