// Shape, skin and infill optimised together: the lightest part, weighed as it will be printed, that keeps its strength.
// Three fields: body (is there a part here?), skin thickness, infill density. The skin is found from the depth under the
// surface of the smoothed body, after the coating approach of Clausen, Aage, Sigmund 2015 and Wu, Clausen, Sigmund 2017,
// here with a thickness that varies from place to place. Objective: printed mass. Constraint: p-norm of the failure index of
// skin and infill over every load case, with exact adjoint gradients. Update: method of moving asymptotes.
import { Topology } from './topology.js';
import { failureSum } from './failure.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, EMIN = 1e-4;

export class Coupled extends Topology {
  constructor(S, o) {
    super(S, o); const { fem, ne, g } = S, h = g.h, L = this.L0 = S.o.limits; this.tr = [L.tmin, Math.max(L.tmin * 1.001, L.tmax)]; this.rr = [L.rmin, L.rmax];
    this.t = new Float32Array(ne).fill(0.1); this.r = new Float32Array(ne).fill(0.05);
    // depth under the surface is read from the body smoothed with a cone filter: on a flat face the filtered value at depth
    // d is 1/2 + q - q^3 + q^4/2 with q = d / R, which is inverted here once
    this.Rs = Math.max(L.tmax + 1.3 * h, 2.4 * h); const K = S.kernel(this.Rs); this.ks = fem.kernel(K); this.Ws = K.reduce((a, k) => a + k[3], 0);
    const N = this.Nd = 512, D = this.depth = new Float32Array(N + 1); for (let n = 0, q = -1; n <= N; n++) { const F = n / N, f = q => q < 0 ? 0.5 + q - q ** 3 - q ** 4 / 2 : 0.5 + q - q ** 3 + q ** 4 / 2; while (q < 1 && f(q) < F) q += 0.0005; D[n] = Math.min(q, 1) * this.Rs; }
  }
  start(x, t, r) { this.x.set(x); if (t) this.t.set(t); if (r) this.r.set(r); this.opt.reset(); this.mv = 0; }
  // body field -> skin share: solid where the depth is less than the local thickness
  skin(phi, t) {
    const { S, fr, Ws, Nd, depth } = this, ne = phi.length, h = S.g.h, w = new Float32Array(ne), s = new Float32Array(ne), H = new Float32Array(ne), dH = new Float32Array(ne), dd = new Float32Array(ne); for (let e = 0; e < ne; e++) w[e] = fr[e] * phi[e]; const f = S.fem.conv(w, this.ks), E = 0.02;
    for (let e = 0; e < ne; e++) { if (S.noskin[e]) continue; const x = clamp(f[e] / Ws, 0, 1) * Nd, n = Math.min(Nd - 1, Math.floor(x)), d = depth[n] + (x - n) * (depth[n + 1] - depth[n]), u = (t[e] - d) / h + 0.5, a = Math.sqrt(u * u + E), b = Math.sqrt((u - 1) ** 2 + E); H[e] = 0.5 * (1 + a - b); dH[e] = 0.5 * (u / a - (u - 1) / b) / h; dd[e] = (depth[n + 1] - depth[n]) * Nd / Ws; s[e] = phi[e] * H[e]; }
    return { s, H, dH, dd };
  }
  // derivatives with respect to the skin share -> body and thickness
  skinT(k, phi, t, ds, dphi, dt) {
    const { S, fr } = this, ne = phi.length, v = new Float32Array(ne); for (let e = 0; e < ne; e++) { if (!ds[e]) continue; dphi[e] += ds[e] * k.H[e]; const q = ds[e] * phi[e] * k.dH[e]; dt[e] += q; v[e] = -q * k.dd[e]; }
    const c = S.fem.conv(v, this.ks); for (let e = 0; e < ne; e++) dphi[e] += fr[e] * c[e];
  }
  fields(beta, eta = 0.5) {
    const xt = this.filter(this.x), pr = this.print(this.project(xt, beta, eta)), tf = this.filter(this.t), rf = this.filter(this.r), ne = xt.length, t = new Float32Array(ne), r = new Float32Array(ne), lr = Math.log(this.rr[1] / this.rr[0]);
    for (let e = 0; e < ne; e++) { t[e] = this.tr[0] + tf[e] * (this.tr[1] - this.tr[0]); r[e] = this.rr[0] * Math.exp(lr * rf[e]); }
    return { xt, pr, phi: pr.y, t, r, lr, k: this.skin(pr.y, t) };
  }
  massOf(F, d) { // printed mass, relative to the solid domain
    const { fr, vfull } = this, ne = fr.length; let m = 0; for (let e = 0; e < ne; e++) { const s = F.k.s[e]; m += fr[e] * (s + (F.phi[e] - s) * F.r[e]); if (d) { const w = fr[e] / vfull; d.s[e] = w * (1 - F.r[e]); d.phi[e] = w * F.r[e]; d.r[e] = w * (F.phi[e] - s); } } return m / vfull;
  }
  back(F, d, beta, eta = 0.5) { // chain rule down to the design variables
    const ne = this.fr.length, dphi = Float32Array.from(d.phi), dt = new Float32Array(ne); this.skinT(F.k, F.phi, F.t, d.s, dphi, dt); const kt = this.tr[1] - this.tr[0], dr = new Float32Array(ne); for (let e = 0; e < ne; e++) { dt[e] *= kt; dr[e] = d.r[e] * F.r[e] * F.lr; }
    return [this.filterT(this.projectT(F.xt, beta, eta, this.printT(F.pr, dphi))), this.filterT(dt), this.filterT(dr)];
  }

  async strength(F, { tol, P, tick, quick }) {
    const { S, fr } = this, { fem, ne, NL } = S, A = new Int32Array(ne), B = new Int32Array(ne), cA = new Float32Array(ne), cB = new Float32Array(ne), up = new Int32Array(ne), dn = new Int32Array(ne);
    for (let e = 0; e < ne; e++) { const p2 = F.phi[e] ** 2, l = S.levelOf(F.r[e]); B[e] = 1 + l; up[e] = 1 + Math.min(NL - 1, l + 1); dn[e] = 1 + Math.max(0, l - 1); cA[e] = fr[e] * (EMIN + F.k.s[e] * p2); cB[e] = fr[e] * (F.phi[e] - F.k.s[e]) * p2; if (cB[e] < 1e-7) cB[e] = 0; }
    fem.setElements(A, cA, B, cB); fem.assemble(); const out = { PN: 0, C: [], its: 0, f: new Float32Array(ne), fs: new Float32Array(ne), fc: new Float32Array(ne) }, d = { s: new Float32Array(ne), phi: new Float32Array(ne), r: new Float32Array(ne) }, parts = [], ws = new Float32Array(ne), wc = new Float32Array(ne), V = this.vfull;
    for (let e = 0; e < ne; e++) { const s = F.k.s[e], c = F.phi[e] - s; ws[e] = s > 0.02 ? fr[e] * s / V : 0; wc[e] = c > 1e-3 ? fr[e] * c / V : 0; }
    const own = S.cases.some(c => c.gravity) && F.phi.map((p, e) => F.k.s[e] + (p - F.k.s[e]) * F.r[e]);
    const q0 = await S.settle(tol, 120, c => this.weight(c, own)); out.its += q0.its; out.C = q0.C;
    for (const c of S.cases) { const eps = fem.strain(c.px, S.g.h); parts.push(failureSum(S, { ws, wc, rel: F.phi, tab: B, state: null, eps, es: eps, P, ref: this.ref2(), out })); if (tick) await tick(); }
    if (quick) return out;
    const sum = parts.reduce((a, p) => a + p.sum, 0), pn = Math.pow(sum, 1 / P), k0 = Math.pow(sum, 1 / P - 1) / P; out.PN = pn * this.ref2(); const kk = k0 * this.ref2(), grads = [];
    out.its += await S.adjoint(this.lam, (i, p) => { const q = parts[i]; for (let j = 0; j < 6 * ne; j++) q.sk[j] *= kk; fem.strainT(q.sk, S.g.h, p); }, Math.max(tol, 1e-3), tick);
    for (const q of parts) for (let e = 0; e < ne; e++) { const w = fr[e] / V; d.s[e] += kk * w * (q.dws[e] - q.dwc[e]); d.phi[e] += kk * (w * q.dwc[e] + q.drel[e]); d.r[e] += kk * q.dr[e]; }
    for (let i = 0; i < S.basis.length; i++) {
      const c = S.basis[i], a = fem.energy(this.lam[i], c.px), e0 = fem.energyTab(this.lam[i], c.px, B), e1 = fem.energyTab(this.lam[i], c.px, up), e2 = fem.energyTab(this.lam[i], c.px, dn);
      for (let e = 0; e < ne; e++) { const p = F.phi[e], s = F.k.s[e], w = fr[e], dl = S.lev[up[e] - 1] - S.lev[dn[e] - 1]; d.s[e] -= w * p * p * (a[e] - e0[e]); d.phi[e] -= w * (2 * p * s * a[e] + (3 * p * p - 2 * p * s) * e0[e]); d.r[e] -= w * (p - s) * p * p * (e1[e] - e2[e]) / dl; }
    }
    for (const c of S.cases) {
      // stiffness guard: gradient of the worst-case compliance, relative to the reference design
      const u = fem.energy(c.px, c.px), u0 = fem.energyTab(c.px, c.px, B), u1 = fem.energyTab(c.px, c.px, up), u2 = fem.energyTab(c.px, c.px, dn); grads.push([u, u0, u1, u2]);
      if (tick) await tick();
    }
    this.Cref ||= out.C.slice(); const J = Math.pow(out.C.reduce((a, c, i) => a + (c / this.Cref[i]) ** 6, 0), 1 / 6), dc = { s: new Float32Array(ne), phi: new Float32Array(ne), r: new Float32Array(ne) };
    out.C.forEach((c, i) => { const k = -Math.pow(c / this.Cref[i], 5) * Math.pow(J, -5) / this.Cref[i], [u, u0, u1, u2] = grads[i]; for (let e = 0; e < ne; e++) { const p = F.phi[e], s = F.k.s[e], w = k * fr[e], dl = S.lev[up[e] - 1] - S.lev[dn[e] - 1]; dc.s[e] += w * p * p * (u[e] - u0[e]); dc.phi[e] += w * (2 * p * s * u[e] + (3 * p * p - 2 * p * s) * u0[e]); dc.r[e] += w * (p - s) * p * p * (u1[e] - u2[e]) / dl; } });
    out.J = J; out.dc = dc; out.d = d; return out;
  }
  ref2() { return this.refv || 1; }
  // Quick start: thickness and density follow the local failure index (stress-ratio resizing), the body stays as it is
  async equalise({ beta = 8, sf, tol = 1e-3, P = 10, tick }) {
    const { S, fr, rr, tr } = this, ne = S.ne, F = this.fields(beta), R = await this.strength(F, { tol, P, tick, quick: true }), lr = Math.log(rr[1] / rr[0]);
    // targets where they matter (skin for thickness, core for density), carried to the neighbours by a weighted average
    const put = (to, wt, val) => { const a = new Float32Array(ne), b = new Float32Array(ne); for (let e = 0; e < ne; e++) { const w = fr[e] * (wt(e) + 1e-4); a[e] = w * clamp(val(e), 0.01, 1); b[e] = w; } const A = S.fem.conv(a, this.ker), B = S.fem.conv(b, this.ker); for (let e = 0; e < ne; e++) to[e] = clamp(1.25 * A[e] / B[e] - 0.0025, 0.01, 1); };
    put(this.t, e => F.k.s[e], e => (F.t[e] * clamp(Math.pow(R.fs[e] * sf, 0.8), 0.6, 1.8) - tr[0]) / (tr[1] - tr[0])); put(this.r, e => F.phi[e] - F.k.s[e], e => Math.log(F.r[e] * clamp(Math.pow(R.fc[e] * sf, 0.6), 0.6, 1.8) / rr[0]) / lr);
    this.phi = F.phi; let gray = 0; const top = this.reading(R.fs.map((v, e) => Math.max(v, R.fc[e])), F.phi); return { m: this.massOf(F), sf: 1 / top, gray, g: top * sf - 1, C: R.C };
  }
  async advance(o) { return this.lighten({ move: this.mv = Math.max(0.03, (this.mv || 0.1) * 0.985), ...o }); }
  // One step of: minimum printed mass, failure index times safety factor <= 1. level: multiplies the measured index
  // (the caller sets it from checks on the real geometry).
  async lighten({ beta = 8, sf, move = 0.05, grow = 1.12, fixed = 0, tol = 5e-4, P = 10, level = 1, slack = 2, tick }) {
    const { S, fr } = this, ne = S.ne, F = this.fields(beta), R = await this.strength(F, { tol, P, tick }), dm = { s: new Float32Array(ne), phi: new Float32Array(ne), r: new Float32Array(ne) }, m = this.massOf(F, dm), sup = this.o.props > 0 ? this.o.props * this.props(F.phi, dm.phi, this.o.props) : 0, mt = m + sup;
    // measured index: read like the final check, see Study.spare
    const v = []; let tot = 0; for (let e = 0; e < ne; e++) { const w = fr[e] * F.phi[e]; if (S.hot[e] || w < 0.05) continue; tot += w; v.push([Math.max(R.fs[e], R.fc[e]), w]); } v.sort((a, b) => b[0] - a[0]); const most = S.spare(tot); let s = 0, i = 0; while (i < v.length - 1 && s < most) s += v[i++][1]; const top = v.length ? v[i][0] : 1;
    const c = top / R.PN, sc = this.cc = this.cc ? 0.6 * this.cc + 0.4 * c : c, lim = 1 / (sf * level), a1 = fixed ? 0 : sc * R.PN / lim, b1 = R.J / (fixed ? 1 : slack), q = 8, G = Math.pow(a1 ** q + b1 ** q, 1 / q), gs = G - 1; this.refv = Math.max(1e-6, R.PN);
    // strongest and stiffest layout for a given mass; the mass target follows the measured strength
    const A = this.back(F, dm, beta), ka = Math.pow(a1 / G, q - 1) * sc / lim, kb = Math.pow(b1 / G, q - 1) / (fixed ? 1 : slack), mix = f => { const o = new Float32Array(ne); for (let e = 0; e < ne; e++) o[e] = ka * R.d[f][e] + kb * R.dc[f][e]; return o; }, D = this.back(F, { s: mix('s'), phi: mix('phi'), r: mix('r') }, beta), join = a => { const o = new Float32Array(3 * ne); o.set(a[0]); o.set(a[1], ne); o.set(a[2], 2 * ne); return o; }, X = new Float32Array(3 * ne); X.set(this.x); X.set(this.t, ne); X.set(this.r, 2 * ne);
    const want = fixed ? clamp(fixed + sup, 0.93 * mt, 1.07 * mt) : mt * clamp(Math.pow(G, 0.6), 0.94, grow), dg = join(A); for (let j = 0; j < dg.length; j++) dg[j] /= want;
    this.opt.step(X, join(D), mt / want - 1, dg, move); this.x.set(X.subarray(0, ne)); this.t.set(X.subarray(ne, 2 * ne)); this.r.set(X.subarray(2 * ne)); for (let e = 0; e < ne; e++) if (this.solid[e]) this.x[e] = 1;
    this.phi = F.phi; this.F = F; this.fi = R.fs.map((v, e) => Math.max(v, R.fc[e])); let vol = 0; for (let e = 0; e < ne; e++) vol += fr[e] * F.phi[e]; let gray = 0; for (let e = 0; e < ne; e++) gray += 4 * fr[e] * F.phi[e] * (1 - F.phi[e]); return { m, sup: this.o.props > 0 ? sup / this.o.props : 0, sf: 1 / top / level, g: gs, its: R.its, vol: vol / this.vfull, gray: gray / vol, C: R.C, J: R.J, a: a1 };
  }
}
