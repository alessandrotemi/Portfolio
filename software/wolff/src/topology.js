// Topology optimisation of the part itself, before its infill.
// Density method on the voxel model: linear filter -> robust projection -> self-supporting (layer by layer) filter.
// Objective: worst-case compliance over the load cases plus a p-norm of the failure index, with exact adjoint gradients,
// at a prescribed volume. Update: method of moving asymptotes (Svanberg 1987).
// Filter and projection: Bourdin 2001; Wang, Lazarov, Sigmund 2011. Overhang filter: Langelaar 2016.
import { Mma } from './mma.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const EMIN = 1e-4, P_AM = 40, XI0 = 0.5, EPS_AM = 1e-4;

export class Topology {
  // S: Study on the design domain, already initialised. o: { member, keep, overhang: no supports at all, props: price of supports, stress, sf }
  constructor(S, o) {
    this.S = S; this.o = o; const { fem, g, ne } = S, h = g.h;
    this.R = Math.max(o.member, 2.6 * h); this.ker = fem.kernel(S.kernel(this.R));
    this.fr = S.fr; this.Hs = fem.conv(S.fr, this.ker);
    // solid zones: a pad of material behind every support, load and kept surface
    this.solid = new Uint8Array(ne); this.free = new Uint8Array(ne);
    if (o.keep > 0) { const near = fem.conv(Float32Array.from(S.pad, (v, e) => v || S.held[e]), fem.kernel(S.kernel(o.keep + 0.6 * h))); for (let e = 0; e < ne; e++) if (near[e] > 0) this.solid[e] = 1; }
    else for (let e = 0; e < ne; e++) this.solid[e] = S.pad[e] | S.held[e];
    let v = 0, vs = 0; for (let e = 0; e < ne; e++) { v += S.fr[e]; if (this.solid[e]) vs += S.fr[e]; } this.vfull = v; this.vsolid = vs / v;
    this.supports();
    this.x = new Float32Array(ne).fill(1); this.opt = new Mma(); this.lam = []; this.it = 0; this.hist = [];
  }
  // For the overhang filter: the five voxels under each voxel. A voxel on the underside of the original part
  // counts as supported, because there the original needs support as well.
  supports() {
    const { fem, g, ne } = this.S, { nx, ny, nz } = g, low = this.low = new Int32Array(5 * ne).fill(-1), open = this.open = new Uint8Array(ne);
    for (let e = 0; e < ne; e++) {
      const q = fem.eg[e], i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / nx / ny); if (!k) { open[e] = 1; continue; }
      const at = (a, b) => a < 0 || b < 0 || a >= nx || b >= ny ? -1 : fem.emap[a + nx * (b + ny * (k - 1))];
      low.set([at(i, j), at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)], 5 * e); if (low[5 * e] < 0) open[e] = 1;
    }
    void nz;
  }
  filter(x) { const { fr, Hs } = this, v = new Float32Array(x.length); for (let e = 0; e < v.length; e++) v[e] = x[e] * fr[e]; this.S.fem.conv(v, this.ker, v); for (let e = 0; e < v.length; e++) v[e] /= Hs[e]; return v; }
  filterT(d) { const { fr, Hs } = this, v = new Float32Array(d.length); for (let e = 0; e < v.length; e++) v[e] = d[e] / Hs[e]; this.S.fem.conv(v, this.ker, v); for (let e = 0; e < v.length; e++) v[e] *= fr[e]; return v; }
  project(x, b, n) { const a = Math.tanh(b * n), c = a + Math.tanh(b * (1 - n)), o = new Float32Array(x.length); for (let e = 0; e < o.length; e++) o[e] = this.solid[e] ? 1 : (a + Math.tanh(b * (x[e] - n))) / c; return o; }
  projectT(x, b, n, d) { const c = Math.tanh(b * n) + Math.tanh(b * (1 - n)), o = new Float32Array(x.length); for (let e = 0; e < o.length; e++) { if (this.solid[e]) continue; const t = Math.tanh(b * (x[e] - n)); o[e] = d[e] * b * (1 - t * t) / c; } return o; }
  // Printed density: no more than what the layer below can carry (45 degrees). Solid zones are not exempt: if nothing holds
  // them from below they cannot carry the load, so the optimiser has to build something under them
  print(x) {
    if (!this.o.overhang) return { y: x };
    const n = x.length, y = new Float32Array(n), sup = new Float32Array(n), Q = P_AM + Math.log(5) / Math.log(XI0), low = this.low;
    for (let e = 0; e < n; e++) { // elements are stored layer by layer from the bottom
      if (this.open[e]) { y[e] = x[e]; sup[e] = 2; continue; }
      let s = 0; for (let a = 5 * e; a < 5 * e + 5; a++) if (low[a] >= 0) s += Math.pow(y[low[a]], P_AM);
      const X = Math.pow(s + 1e-30, 1 / Q); sup[e] = X; y[e] = 0.5 * (x[e] + X - Math.sqrt((x[e] - X) ** 2 + EPS_AM) + Math.sqrt(EPS_AM));
    }
    return { x, y, sup };
  }
  printT(pr, d) {
    if (!this.o.overhang) return d;
    const { x, y, sup } = pr, n = d.length, L = Float64Array.from(d), o = new Float32Array(n), Q = P_AM + Math.log(5) / Math.log(XI0), low = this.low;
    for (let e = n - 1; e >= 0; e--) {
      if (sup[e] === 2) { o[e] = L[e]; continue; }
      const X = sup[e], r = (x[e] - X) / Math.sqrt((x[e] - X) ** 2 + EPS_AM), dx = 0.5 * (1 - r), dX = 0.5 * (1 + r); o[e] = L[e] * dx;
      if (X > 1e-6) { const k = L[e] * dX * Math.pow(X, 1 - Q) * P_AM / Q; for (let a = 5 * e; a < 5 * e + 5; a++) if (low[a] >= 0) L[low[a]] += k * Math.pow(y[low[a]], P_AM - 1); }
    }
    return o;
  }

  // Material spent on supports: a voxel that sticks out more than 45 degrees over the layer below needs a column under it, down
  // to the plate or to the part. Returns its volume (share of the solid domain); d gets the derivative times k.
  columns() {
    const { fem, g, ne } = this.S, { nx, ny, nz } = g, X = nx * ny, up = new Int32Array(ne).fill(-1), gap = new Float32Array(ne); for (let e = 0; e < ne; e++) { const q = fem.eg[e], k = Math.floor(q / X); if (k < nz - 1) up[e] = fem.emap[q + X]; if (this.open[e] && k) { let n = 0; for (let z = q - X; z >= 0 && fem.emap[z] < 0; z -= X) n++; gap[e] = n; } }
    let low = nz; for (let e = 0; e < ne; e++) low = Math.min(low, Math.floor(fem.eg[e] / X)); for (let e = 0; e < ne; e++) { const k = Math.floor(fem.eg[e] / X); if (this.open[e] && gap[e] >= k) gap[e] = k - low; } return this.col = { up, gap }; // the plate touches the lowest voxel
  }
  props(y, d, k = 1) {
    const { up, gap } = this.col || this.columns(), { low, open, fr, vfull } = this, n = y.length, Q = P_AM + Math.log(5) / Math.log(XI0), S = new Float32Array(n), over = new Float32Array(n), s = new Float32Array(n); let v = 0;
    for (let e = 0; e < n; e++) { if (open[e]) { v += y[e] * gap[e]; continue; } let t = 0; for (let a = 5 * e; a < 5 * e + 5; a++) if (low[a] >= 0) t += Math.pow(y[low[a]], P_AM); S[e] = Math.min(1, Math.pow(t + 1e-30, 1 / Q)); over[e] = y[e] * (1 - S[e]); }
    const q = new Float32Array(n); for (let e = n - 1; e >= 0; e--) { const a = up[e]; if (a < 0) continue; q[e] = over[a] + (1 - over[a]) * s[a]; s[e] = (1 - y[e]) * q[e]; v += fr[e] * s[e]; }
    if (d) { const L = new Float32Array(n), w = k / vfull; for (let e = 0; e < n; e++) {
      const b = open[e] ? -1 : low[5 * e], u = b >= 0 ? L[b] * (1 - y[b]) : 0; L[e] = w * fr[e] + u * (1 - over[e]); d[e] -= L[e] * q[e]; if (open[e]) { d[e] += w * gap[e]; continue; }
      const o = u * (1 - s[e]); if (!o) continue; d[e] += o * (1 - S[e]); if (S[e] < 1 && S[e] > 1e-6) { const z = -o * y[e] * Math.pow(S[e], 1 - Q) * P_AM / Q; for (let a = 5 * e; a < 5 * e + 5; a++) if (low[a] >= 0) d[low[a]] += z * Math.pow(y[low[a]], P_AM - 1); }
    } }
    return v / vfull;
  }

  // Finite element analysis of a density field and gradients of the objective with respect to it
  async analyse(phi, w) {
    const { S, fr } = this, { fem, ne } = S, p = 3, A = new Int32Array(ne), co = new Float32Array(ne), zero = new Float32Array(ne);
    for (let e = 0; e < ne; e++) co[e] = fr[e] * (EMIN + (1 - EMIN) * phi[e] ** p);
    fem.setElements(A, co, A, zero); fem.assemble();
    const NC = S.cases.length, U = [], dC = [], S6 = [], PN = [], dP = []; let its = 0, fmax = 0; const use = this.use = new Float32Array(ne);
    const { its: n0, C } = await S.settle(w.tol, 120, q => this.weight(q, phi)); its += n0;
    for (let c = 0; c < NC; c++) {
      const q = S.cases[c], E = fem.energy(q.px, q.px), d = new Float32Array(ne);
      for (let e = 0; e < ne; e++) d[e] = -p * (1 - EMIN) * phi[e] ** (p - 1) * fr[e] * E[e]; dC.push(d); U.push(q.px);
      if (w.tick) await w.tick();
      if (!w.stress) { this.failure(phi, fem.strain(q.px, S.g.h), w.P, use); continue; }
      const r = this.failure(phi, fem.strain(q.px, S.g.h), w.P, use); PN.push(r.pn); fmax = Math.max(fmax, r.max);
      S6.push(r.s6); dP.push(r.d);
      if (w.tick) await w.tick();
    }
    // every situation gets its share k(c) of the objective, known once all are read; the adjoint solutions then give the rest at once
    const rest = async k => { const d = new Float32Array(ne); if (!S6.length) return d; its += await S.adjoint(this.lam, (c, p) => { const s = S6[c], f = k(c); for (let i = 0; i < s.length; i++) s[i] *= f; fem.strainT(s, S.g.h, p); }, Math.max(1e-3, w.tol), w.tick); S.basis.forEach((q, i) => { const G = fem.energy(this.lam[i], q.px); for (let e = 0; e < ne; e++) d[e] -= p * (1 - EMIN) * phi[e] ** (p - 1) * fr[e] * G[e]; }); return d; };
    return { C, dC, PN, dP, rest, its, fmax: fmax || this.reading(use, phi) };
  }
  // highest index once the 0.2 % most loaded volume is left out
  reading(use, phi) { const { S, fr } = this, v = []; let tot = 0; for (let e = 0; e < use.length; e++) { const w = fr[e] * phi[e]; if (S.hot[e] || w < 0.05) continue; tot += w; v.push([use[e], w]); } v.sort((a, b) => b[0] - a[0]); const most = S.spare(tot); let s = 0, i = 0; while (i < v.length - 1 && s < most) s += v[i++][1]; return v.length ? v[i][0] : 1; }
  // load vector of a case that includes self weight. share: mass per voxel relative to solid
  weight(c, share) { const { S, fr } = this, { fem, mat } = S, p = this.pgr ||= fem.vec(), b = fem.f64(p); b.set(fem.f64(c.pb)); const k = S.V * S.volScale * mat.rho * 1e-6 / 8; for (let e = 0; e < S.ne; e++) { const m = fr[e] * share[e] * k; for (let n = 0; n < 8; n++) { const v = 3 * fem.en[8 * e + n]; for (let a = 0; a < 3; a++) b[v + a] += m * c.gravity[a]; } } return p; }
  // p-norm of the failure index (von Mises along the layers, separation across them), with its derivatives
  failure(phi, eps, P, use) {
    const { S, fr } = this, { ne, Cs, sxy: sx, sz } = S, A = new Float64Array(6), g = new Float64Array(6), s6 = new Float32Array(6 * ne), d = new Float32Array(ne), h = P / 2, ref = this.ref || 1; let sum = 0, max = 0;
    const vol = this.vfull;
    for (let e = 0; e < ne; e++) {
      if (S.hot[e] || phi[e] < 1e-3) continue; const o = 6 * e; for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 6; j++) v += Cs[i * 6 + j] * eps[o + j]; A[i] = v; }
      const c1 = (A[0] * A[0] + A[1] * A[1] + A[2] * A[2] - A[0] * A[1] - A[1] * A[2] - A[0] * A[2] + 3 * (A[3] ** 2 + A[4] ** 2 + A[5] ** 2)) / (sx * sx), zt = Math.max(0, A[2]), c2 = zt * zt / (sz * sz) + (A[3] ** 2 + A[4] ** 2) / (0.36 * sz * sz);
      const f = Math.sqrt(Math.max(c1, c2)) * Math.sqrt(phi[e]); use[e] = Math.max(use[e], f); if (f > max) max = f;
      const a1 = Math.pow(c1 / (ref * ref), h), a2 = Math.pow(c2 / (ref * ref), h), wv = fr[e] / vol, ph = Math.pow(phi[e], h); sum += wv * ph * (a1 + a2);
      const k1 = c1 > 0 ? wv * ph * a1 / c1 * 0.5 : 0, k2 = c2 > 0 ? wv * ph * a2 / c2 * 0.5 : 0; d[e] = 0.5 * wv * ph / phi[e] * (a1 + a2);
      g[0] = k1 * (2 * A[0] - A[1] - A[2]) / (sx * sx); g[1] = k1 * (2 * A[1] - A[0] - A[2]) / (sx * sx); g[2] = k1 * (2 * A[2] - A[0] - A[1]) / (sx * sx) + k2 * 2 * zt / (sz * sz);
      const t = 6 * k1 / (sx * sx), u = k2 * 2 / (0.36 * sz * sz); g[3] = (t + u) * A[3]; g[4] = (t + u) * A[4]; g[5] = t * A[5];
      for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 6; j++) v += Cs[j * 6 + i] * g[j]; s6[o + i] = v; }
    }
    const pn = Math.pow(sum, 1 / P), k = Math.pow(sum, 1 / P - 1); for (let i = 0; i < s6.length; i++) s6[i] *= k * ref; for (let e = 0; e < ne; e++) d[e] *= k * ref; return { pn: pn * ref, max, s6, d };
  }

  // One optimisation step towards volume fraction vf. Returns the figures of the current design.
  async step(vf, { beta, delta = 0.2, move = 0.2, stress = 0, tol = 5e-4, P = 10, tick }) {
    const { S, fr, x } = this, ne = S.ne, xt = this.filter(x), pe = this.print(this.project(xt, beta, 0.5 + delta)), pn = this.print(this.project(xt, beta, 0.5)), R = await this.analyse(pe.y, { tol, stress: stress > 0, P, tick });
    this.phi = pn.y; this.ero = pe.y; if (!this.C0) this.C0 = R.C.slice(); if (!this.PN0 && R.PN.length) this.PN0 = R.PN.slice();
    // worst case over the load cases, smoothly
    const q = 6, J = Math.pow(R.C.reduce((s, c, i) => s + (c / this.C0[i]) ** q, 0), 1 / q), d = new Float32Array(ne); R.C.forEach((c, i) => { const k = Math.pow(c / this.C0[i], q - 1) * Math.pow(J, 1 - q) / this.C0[i] / J; for (let e = 0; e < ne; e++) d[e] += k * R.dC[i][e]; });
    let T = 0; if (stress > 0) { T = Math.pow(R.PN.reduce((s, c) => s + c ** q, 0), 1 / q); const K = c => stress * Math.pow(R.PN[c], q - 1) * Math.pow(T, 1 - q) / T, D = await R.rest(K); R.PN.forEach((_, i) => { const k = K(i); for (let e = 0; e < ne; e++) d[e] += k * R.dP[i][e]; }); for (let e = 0; e < ne; e++) d[e] += D[e]; this.ref = R.fmax; }
    if (this.o.props > 0) this.props(pe.y, d, 1.5 * this.o.props / vf); // at a fixed volume, a percent of material is worth about 1.5 percent of stiffness
    const df = this.filterT(this.projectT(xt, beta, 0.5 + delta, this.printT(pe, d)));
    let v = 0; const dv = new Float32Array(ne); for (let e = 0; e < ne; e++) { v += fr[e] * pn.y[e]; dv[e] = fr[e] / this.vfull; } v /= this.vfull;
    const dg = this.filterT(this.projectT(xt, beta, 0.5, this.printT(pn, dv)));
    this.opt.step(this.x, df, v - vf, dg, move); for (let e = 0; e < ne; e++) if (this.solid[e]) this.x[e] = 1; let gray = 0; for (let e = 0; e < ne; e++) gray += 4 * fr[e] * pn.y[e] * (1 - pn.y[e]); this.it++;
    const info = { it: this.it, v, J, sf: 1 / R.fmax, C: R.C, its: R.its, fmax: R.fmax, gray: gray / this.vfull / v }; this.hist.push(info); return info;
  }
}

// Volume (mm3) of the columns a finished body needs under everything that sticks out more than 45 degrees
export function propVolume(S) {
  const { fem, g, fr, ne } = S, { nx, ny, nz, h } = g, X = nx * ny, on = new Uint8Array(X * nz), need = new Uint8Array(X); for (let e = 0; e < ne; e++) if (fr[e] >= 0.5) on[fem.eg[e]] = 1; let n = 0, low = 0; while (low < nz && !on.subarray(low * X, low * X + X).includes(1)) low++;
  for (let k = nz - 1; k >= low; k--) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const c = i + nx * j, q = c + X * k; if (!on[q]) { n += need[c]; continue; } need[c] = 0; if (k === low) continue; let held = 0; for (let v = -1; v < 2 && !held; v++) for (let u = -1; u < 2; u++) if (on[q - X + u + nx * v]) { held = 1; break; } if (!held) need[c] = 1; }
  return n * h ** 3;
}
