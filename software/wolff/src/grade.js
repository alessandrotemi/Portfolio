// Grading of infill density and skin thickness inside a given shape, with exact gradients.
// Lightest design whose failure index, over every load case, stays under 1 / safety factor.
// Starts from the quick design of optimize.js and refines it.
import { failureSum } from './failure.js';
import { Mma, Guard } from './mma.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export class Grade {
  constructor(S, state, o = {}) {
    this.S = S; const { fem, ne, g } = S, L = S.o.limits, h = g.h; this.s = { ...state, r: state.r.slice(), t: state.t.slice() }; this.o = o;
    this.kr = fem.kernel(S.kernel(Math.max(1.6 * h, o.smooth || 3))); this.kt = fem.kernel(S.kernel(Math.max(1.6 * h, o.smoothSkin || 4))); const one = new Float32Array(ne).fill(1), su = this.su = new Float32Array(ne); for (const e of S.surf) su[e] = 1; this.nr = fem.conv(one, this.kr); this.ns = fem.conv(su, this.kt);
    this.lr = Math.log(L.rmax / L.rmin); this.lo = new Float32Array(ne); for (const e of S.surf) this.lo[e] = S.noskin[e] ? 0 : S.pad[e] ? Math.min(L.tmax, Math.max(L.tmin, L.pad || L.tmin)) : L.tmin; this.hi = L.tmax;
    this.v = new Float32Array(ne); this.w = new Float32Array(ne); for (let e = 0; e < ne; e++) { this.v[e] = clamp(Math.log(state.r[e] / L.rmin) / this.lr, 0.001, 1); if (su[e]) this.w[e] = clamp((state.t[e] - this.lo[e]) / Math.max(1e-6, this.hi - this.lo[e]), 0.001, 1); }
    this.opt = new Mma(); this.lam = []; this.guard = new Guard({ get: () => ({ v: this.v.slice(), w: this.w.slice(), opt: this.opt.save(), cc: this.cc, ref: this.ref }), set: q => { this.v = q.v.slice(); this.w = q.w.slice(); this.opt.load(q.opt); this.cc = q.cc; this.ref = q.ref; }, step: m => this.step(m) }, 0.05, 0.12);
  }
  state() {
    const { S, su, s, lr } = this, { fem, ne } = S, L = S.o.limits, a = fem.conv(this.v, this.kr), m = new Float32Array(ne); for (let e = 0; e < ne; e++) { s.r[e] = L.rmin * Math.exp(lr * a[e] / this.nr[e]); m[e] = this.w[e] * su[e]; } const b = fem.conv(m, this.kt); for (const e of S.surf) s.t[e] = this.lo[e] + b[e] / this.ns[e] * Math.max(0, this.hi - this.lo[e]); return s;
  }
  back(dr, dt) { const { S, su, s, lr } = this, { fem, ne } = S, a = new Float32Array(ne), b = new Float32Array(ne); for (let e = 0; e < ne; e++) { a[e] = dr[e] * s.r[e] * lr / this.nr[e]; if (su[e]) b[e] = dt[e] * Math.max(0, this.hi - this.lo[e]) / this.ns[e]; } const A = fem.conv(a, this.kr), B = fem.conv(b, this.kt), o = new Float32Array(2 * ne); o.set(A); for (let e = 0; e < ne; e++) o[ne + e] = B[e] * su[e]; return o; }
  slope() { // derivative of the skin share of each voxel by the thickness of its surface voxel
    const { S, s } = this, { ne, dep, col, fr } = S, h = S.g.h, o = this.sl ||= new Float32Array(ne); for (let e = 0; e < ne; e++) { o[e] = 0; const c = col[e]; if (c < 0 || S.noskin[e]) continue; const top = dep[e] + h / 2, lo = Math.max(0, dep[e] - h / 2), t = s.t[c]; if (Math.min(top, h) > 0 && t > lo && t < top) o[e] = fr[e] / Math.max(1e-6, top - lo); } return o;
  }
  async step(move) {
    const { S, o } = this, { fem, ne, fr, NL, lev, col } = S, P = o.P || 10, tick = o.tick || (async () => {}), s = this.state(), sk = S.skinShare(s).slice(), A = new Int32Array(ne), cA = new Float32Array(ne), B = new Int32Array(ne), cB = new Float32Array(ne), up = new Int32Array(ne), dn = new Int32Array(ne), wc = new Float32Array(ne), ws = new Float32Array(ne); let V = 0; for (let e = 0; e < ne; e++) V += fr[e];
    for (let e = 0; e < ne; e++) { B[e] = S.tableOf(s, e); const l = (B[e] - 1) % NL; up[e] = l < NL - 1 ? B[e] + 1 : B[e]; dn[e] = l ? B[e] - 1 : B[e]; cA[e] = sk[e] < 1e-3 ? 0 : sk[e]; cB[e] = fr[e] - sk[e] < 1e-3 ? 0 : fr[e] - sk[e]; ws[e] = sk[e] > 0.02 ? sk[e] / V : 0; wc[e] = fr[e] - sk[e] > 0.02 ? (fr[e] - sk[e]) / V : 0; }
    fem.setElements(A, cA, B, cB); fem.assemble(); const out = { fs: new Float32Array(ne), fc: new Float32Array(ne) }, parts = [], C = []; this.ref ||= 1; let its = 0;
    for (const c of S.cases) { const pb = c.gravity ? S.withGravity(c, s, sk) : c.pb; its += fem.solve(pb, c.px, o.tol || 4e-4, 120); C.push(fem.x.dot(pb, c.px, fem.n)); const eps = fem.strain(c.px, S.g.h), es = fem.strain(c.px, S.g.h, S.loc); parts.push(failureSum(S, { ws, wc, tab: B, state: s, eps, es, P, ref: this.ref, out, all: true })); await tick(); }
    const sum = parts.reduce((a, q) => a + q.sum, 0), PN = this.ref * Math.pow(sum, 1 / P), kk = this.ref * Math.pow(sum, 1 / P - 1) / P, dP = new Float32Array(ne), dr = new Float32Array(ne);
    for (let i = 0; i < parts.length; i++) {
      const q = parts[i], c = S.cases[i]; this.pa ||= fem.vec(); this.lam[i] ||= fem.vec(); fem.f64(this.pa).fill(0); for (let j = 0; j < 6 * ne; j++) { q.sk[j] *= kk; q.co[j] *= kk; } fem.strainT(q.co, S.g.h, this.pa); fem.strainT(q.sk, S.g.h, this.pa, S.loc); its += fem.solve(this.pa, this.lam[i], 1e-3, 120);
      const a = fem.energy(this.lam[i], c.px), b = fem.energyTab(this.lam[i], c.px, B), u = fem.energyTab(this.lam[i], c.px, up), d = fem.energyTab(this.lam[i], c.px, dn);
      for (let e = 0; e < ne; e++) { dP[e] += kk * (q.dws[e] - q.dwc[e]) / V - (a[e] - b[e]); dr[e] += kk * q.dr[e] - cB[e] * (u[e] - d[e]) / (lev[(up[e] - 1) % NL] - lev[(dn[e] - 1) % NL]); } await tick();
    }
    // the same reading of the safety factor as the final check: neighbour average, 0.2 % most loaded volume left out
    const K = S.K0 || (S.K0 = S.kernel(1.9 * S.g.h)), m1 = new Uint8Array(ne), m2 = new Uint8Array(ne); for (let e = 0; e < ne; e++) { m1[e] = sk[e] > 0.02 && S.dep[e] < 0.75 * S.g.h ? 1 : 0; m2[e] = fr[e] - sk[e] > 0.02 ? 1 : 0; } const R = { fs: S.smooth(out.fs, sk, K, m1), fc: S.smooth(out.fc, null, K, m2), fi: new Float32Array(ne) }; S.safety(R);
    const top = 1 / R.sf, c0 = top / PN, cc = this.cc = this.cc ? 0.6 * this.cc + 0.4 * c0 : c0, a1 = cc * PN * o.sf; this.ref = PN; const mass = S.mass(s), info = { mass, sf: R.sf, C, g: a1 - 1, its };
    if (R.sf >= 0.985 * o.sf && (!this.best || mass < this.best.mass)) this.best = { mass, sf: R.sf, s: { ...s, r: s.r.slice(), t: s.t.slice() } };
    const sl = this.slope(), mP = new Float32Array(ne), mr = new Float32Array(ne), gt = new Float32Array(ne), mt = new Float32Array(ne); for (let e = 0; e < ne; e++) { mP[e] = (1 - s.r[e]) / V; mr[e] = (fr[e] - sk[e]) / V; dr[e] *= cc * o.sf; const c = col[e]; if (c >= 0 && sl[e]) { gt[c] += dP[e] * sl[e] * cc * o.sf; mt[c] += mP[e] * sl[e]; } }
    const X = new Float32Array(2 * ne); X.set(this.v); X.set(this.w, ne); this.opt.step(X, this.back(mr, mt), clamp(info.g, -0.2, 0.2), this.back(dr, gt), move); this.v = X.slice(0, ne); this.w = X.slice(ne); return info;
  }
}
export async function grade(S, start, o, progress = async () => {}) {
  const G = new Grade(S, start.state, o), n = o.iterations || 24, hist = []; let was = 0;
  for (let i = 0; i < n; i++) { const r = await G.guard.next(); hist.push(r); await progress({ it: i, n, ...r, state: G.s }); if (i > 8 && G.best) { if (Math.abs(was - G.best.mass) < 0.0015 * G.best.mass && !r.back) { if (++G.idle > 3) break; } else G.idle = 0; was = G.best.mass; } if (!G.best && i > 7 && r.sf < 0.97 * o.sf && r.sf < 1.02 * hist[i - 4].sf) break; if (o.ceiling && i > 9 && r.mass > 1.08 * o.ceiling && r.mass > 0.995 * hist[i - 3].mass) break; }
  return G.best ? { state: G.best.s, mass: G.best.mass, sf: G.best.sf, met: true, history: hist } : { ...start, history: hist };
}
