// Infill optimisation.
//  weight:    lightest design that keeps the requested safety factor in every load case
//  stiffness: stiffest design with a given mass
// Both share one optimality-criteria update. In "weight" mode the mass target follows the measured safety factor and the
// most stressed zones receive an extra local reinforcement.
import { Study, Stop } from './study.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export async function optimize(S, o, progress = async () => {}) {
  const { ne, V, volScale, mat } = S, L = S.o.limits, rhoM = V * volScale * mat.rho / 1000, h = S.g.h;
  const Kr = S.kernel(Math.max(1.8 * h, o.smooth || 4)), Kt = S.kernel(Math.max(2.2 * h, 5)), isSurf = new Uint8Array(ne); for (const e of S.surf) isSurf[e] = 1;
  const s = S.uniform(o.start || Math.max(L.rmin, 0.15), Math.max(L.tmin, Math.min(L.tmax, 1.5 * L.tmin))), tminOf = e => S.noskin[e] ? 0 : S.pad[e] ? Math.min(L.tmax, Math.max(L.tmin, L.pad || L.tmin)) : L.tmin;
  for (const e of S.surf) s.t[e] = Math.max(s.t[e], tminOf(e));
  const boostR = new Float32Array(ne).fill(1), boostT = new Float32Array(ne).fill(1); // local multipliers driven by stress
  let target = o.mode === 'stiffness' ? o.mass : S.mass(s), best = null, hist = [];
  const n = o.iterations || 24;
  for (let it = 0; it < n; it++) {
    const R = await S.evaluate(s, { tol: it < 4 ? 1e-3 : 4e-4 }), m = S.mass(s), P = R.ps, sf = R.sf / o.sf;
    hist.push({ it, mass: m, sf: R.sf, C: R.C.reduce((a, b) => a + b, 0) });
    if (o.mode !== 'stiffness') { if (sf >= 0.985 && (!best || m < best.mass)) best = { mass: m, s: copy(s), sf: R.sf, it }; }
    else { const c = hist[it].C; if (!best || (c < best.C && m <= target * 1.01)) best = { mass: m, C: c, s: copy(s), sf: R.sf, it }; }
    await progress({ it, n, mass: m, sf: R.sf, C: hist[it].C, state: s, R });
    if (it > 8 && o.mode !== 'stiffness') { const a = hist.slice(-4); if (Math.max(...a.map(x => x.mass)) / Math.min(...a.map(x => x.mass)) < 1.006 && Math.abs(sf - 1) < 0.02) break; }
    if (it > 8 && o.mode === 'stiffness') { const a = hist.slice(-3); if (Math.max(...a.map(x => x.C)) / Math.min(...a.map(x => x.C)) < 1.0015) break; }
    if (it === n - 1) break;
    if (it < 8) S.orient(s, R);
    // energy per unit of mass: core densification and skin thickening
    const { CT, Cs, NL } = S, eR = new Float32Array(ne), eT = new Float32Array(ne), wR = new Float32Array(ne), sumT = new Float32Array(ne), sumW = new Float32Array(ne), NC = S.cases.length;
    const wc = R.C.map(c => 1 / Math.max(c, 1e-12)); // load cases weigh the same whatever their size
    for (let e = 0; e < ne; e++) {
      const core = S.fr[e] - P[e], t = R.tab[e], l = (t - 1) % NL, up = l < NL - 1 ? t + 1 : t, dn = l > 0 ? t - 1 : t, dr = S.lev[(up - 1) % NL] - S.lev[(dn - 1) % NL], A = CT[up], B = CT[dn], C = CT[t]; let a = 0, b = 0;
      for (let c = 0; c < NC; c++) {
        const E = R.eps[c], q = 6 * e; let x = 0, y = 0;
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const w = E[q + i] * E[q + j]; if (w === 0) continue; x += w * (A[i * 6 + j] - B[i * 6 + j]); y += w * (Cs[i * 6 + j] - C[i * 6 + j]); }
        a += wc[c] * x / dr; b += wc[c] * y;
      }
      eR[e] = a; wR[e] = core; const k = S.col[e];
      if (k >= 0 && P[e] > 0) { sumT[k] += b / Math.max(0.3, 1 - s.r[e]) * P[e]; sumW[k] += P[e]; }
    }
    for (const e of S.surf) eT[e] = sumW[e] > 0 ? sumT[e] / sumW[e] : 0;
    // local reinforcement where the safety factor is not met
    if (o.mode !== 'stiffness') {
      const g = new Float32Array(ne);
      for (let e = 0; e < ne; e++) { if (S.hot[e]) continue; boostR[e] = clamp(boostR[e] * Math.pow(clamp(R.fc[e] * o.sf, 0.7, 1.6), R.fc[e] * o.sf > 1 ? 0.7 : 0.25), 1, 60); const k = S.col[e]; if (k >= 0) g[k] = Math.max(g[k], R.fs[e] * o.sf); }
      for (const e of S.surf) boostT[e] = clamp(boostT[e] * Math.pow(clamp(g[e], 0.7, 1.6), g[e] > 1 ? 0.7 : 0.25), 1, 60);
      const bT = S.smooth(boostT, null, Kt, isSurf); for (const e of S.surf) boostT[e] = bT[e];
      const f = clamp(Math.pow(1 / sf, 0.55), 0.8, 1.3); target *= f;
      target = clamp(target, 0.75 * m, 1.35 * m);
    }
    const sR = S.smooth(eR, wR, Kr), sT = S.smooth(eT, null, Kt, isSurf), old = copy(s), move = it < 6 ? 0.35 : 0.2;
    const put = lam => {
      for (let e = 0; e < ne; e++) { const v = Math.sqrt(Math.max(0, sR[e]) * lam) * Math.sqrt(boostR[e]); s.r[e] = clamp(old.r[e] * clamp(v, 1 - move, 1 + move), L.rmin, L.rmax); }
      for (const e of S.surf) { const v = Math.sqrt(Math.max(0, sT[e]) * lam) * Math.sqrt(boostT[e]); s.t[e] = clamp(old.t[e] * clamp(v, 1 - move, 1 + move), tminOf(e), L.tmax); }
      return S.mass(s);
    };
    let lo = 1e-12, hi = 1e12; for (let k = 0; k < 45; k++) { const mid = Math.sqrt(lo * hi); if (put(mid) < target) lo = mid; else hi = mid; if (hi / lo < 1.002) break; }
    s.r = S.smooth(s.r, wR.map(v => v + 0.02), S.kernel(1.6 * h)); const t2 = S.smooth(s.t, null, Kt, isSurf); for (const e of S.surf) s.t[e] = Math.max(t2[e], tminOf(e));
  }
  const out = best || { mass: S.mass(s), s, sf: hist.at(-1).sf, it: hist.length - 1 };
  return { state: out.s, mass: out.mass, sf: out.sf, history: hist, met: o.mode === 'stiffness' ? null : !!best };
}
export const copy = s => ({ r: s.r.slice(), t: s.t.slice(), a: s.a.slice(), q: s.q.slice() });

// Uniform infill, the way a slicer does it: same minimum walls, one density. Also "more walls, 15 % infill".
export async function baselines(S, progress = async () => {}) {
  const L = S.o.limits, base = Math.max(L.rmin, 0.15), dens = [L.rmin, .15, .25, .4, .6, .8, 1].filter((v, i, a) => i === 0 || v > a[0] * 1.2), walls = [1, 1.5, 2, 3, 4, 5].map(k => k * L.tmin).filter(t => t <= Math.max(L.tmax, 3 * L.tmin) + 1e-6), D = [], W = []; let k = 0;
  const run = async (r, t) => { const s = S.uniform(r, t); for (const e of S.surf) if (S.pad[e]) s.t[e] = Math.max(t, L.pad || t); const R = await S.evaluate(s, { tol: 4e-4 }); await progress(++k / (dens.length + walls.length)); return { r, t, mass: S.mass(s), sf: R.sf, C: R.C.reduce((a, b) => a + b, 0), Cs: R.C, dmax: Math.max(...R.dmax) }; };
  for (const r of dens) D.push(await run(r, L.tmin));
  for (const t of walls) W.push(await run(base, t));
  return { density: D, walls: W };
}
// Mass a uniform family needs for a value of `key`, by interpolation. null when out of reach.
export function massFor(list, key, value) { const a = list.slice().sort((x, y) => x.mass - y.mass); if (a[0][key] >= value) return a[0].mass; for (let i = 1; i < a.length; i++) if (a[i][key] >= value) { const p = a[i - 1], q = a[i], t = (value - p[key]) / (q[key] - p[key]); return p.mass + t * (q.mass - p.mass); } return null; }
export function valueAt(list, key, mass) { const a = list.slice().sort((x, y) => x.mass - y.mass); if (mass <= a[0].mass) return a[0][key]; for (let i = 1; i < a.length; i++) if (a[i].mass >= mass) { const p = a[i - 1], q = a[i], t = (mass - p.mass) / (q.mass - p.mass); return Math.exp(Math.log(p[key]) * (1 - t) + Math.log(q[key]) * t); } return a.at(-1)[key]; }
