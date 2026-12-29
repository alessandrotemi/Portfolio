// Failure index of skin and infill, summed as a weighted p-norm, with its derivatives. Shared by the shape and the infill optimisers.
// Skin: von Mises stress along the layers, separation across them. Infill: strength surface of the pattern (from homogenisation),
// wall buckling, both at the local density. An index of 1 is failure; the squared index is multiplied by `rel` in void regions.

// sum over elements of ws * skin^P + wc * core^P for one load case
// o: { ws, wc, rel, tab, state, eps, es, P, ref, out: { fs, fc }, all: also read the index next to supports and loads (never summed) }
export function failureSum(S, o) {
  const { ne, Cs, CT, sxy: sx, sz, NL, nang, dep, pad, nrm } = S, { ws, wc, rel, tab, state, eps, es, P, out } = o, h = P / 2, i2 = 1 / (o.ref * o.ref), bk = S.o.useBuckling, near = 0.6 * S.g.h;
  const A = new Float64Array(6), g = new Float64Array(6), sk = new Float32Array(6 * ne), co = es === eps ? sk : new Float32Array(6 * ne), dws = new Float32Array(ne), dwc = new Float32Array(ne), drel = new Float32Array(ne), dr = new Float32Array(ne), M = new Float64Array(6), Q = new Float64Array(6); let sum = 0;
  const mul = (C, e6, at) => { for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 6; j++) v += C[i * 6 + j] * e6[at + j]; A[i] = v; } }, mulT = (C, to, at, k) => { for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 6; j++) v += C[j * 6 + i] * g[j]; to[at + i] += k * v; } };
  for (let e = 0; e < ne; e++) {
    const p = rel ? rel[e] : 1, at = 6 * e, hot = S.hot[e]; if (p < 0.02 || (hot && !o.all)) continue; const f1 = Math.sqrt(p);
    if (ws[e] > 1e-12) {
      mul(Cs, es, at); const free = es !== eps && dep[e] < near && !pad[e]; let d = 0;
      if (free) { // no stress across a free surface
        const a = nrm[3 * e], b = nrm[3 * e + 1], c = nrm[3 * e + 2]; let nn = 0; M[0] = a * a; M[1] = b * b; M[2] = c * c; M[3] = 2 * b * c; M[4] = 2 * a * c; M[5] = 2 * a * b;
        for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 6; j++) v += Cs[i * 6 + j] * M[j]; Q[i] = v; d += v * M[i]; nn += A[i] * M[i]; } for (let i = 0; i < 6; i++) A[i] -= nn / d * Q[i];
      }
      const zt = Math.max(0, A[2]), c1 = (A[0] * A[0] + A[1] * A[1] + A[2] * A[2] - A[0] * A[1] - A[1] * A[2] - A[0] * A[2] + 3 * (A[3] ** 2 + A[4] ** 2 + A[5] ** 2)) / (sx * sx), c2 = zt * zt / (sz * sz) + (A[3] ** 2 + A[4] ** 2) / (0.36 * sz * sz), f = Math.sqrt(Math.max(c1, c2)) * f1;
      if (f > out.fs[e]) out.fs[e] = f; if (!hot) { const a1 = Math.pow(p * c1 * i2, h), a2 = Math.pow(p * c2 * i2, h), T = a1 + a2, k1 = c1 > 0 ? ws[e] * h * a1 / c1 : 0, k2 = c2 > 0 ? ws[e] * h * a2 / c2 : 0;
      sum += ws[e] * T; dws[e] = T; drel[e] += ws[e] * T * h / p; const s2 = 1 / (sx * sx), t = 6 * k1 * s2, u = 2 * k2 / (0.36 * sz * sz);
      g[0] = k1 * s2 * (2 * A[0] - A[1] - A[2]); g[1] = k1 * s2 * (2 * A[1] - A[0] - A[2]); g[2] = k1 * s2 * (2 * A[2] - A[0] - A[1]) + 2 * k2 * zt / (sz * sz); g[3] = (t + u) * A[3]; g[4] = (t + u) * A[4]; g[5] = t * A[5];
      if (free) { let v = 0; for (let i = 0; i < 6; i++) v += g[i] * Q[i]; for (let i = 0; i < 6; i++) g[i] -= v / d * M[i]; }
      mulT(Cs, sk, at, 1); }
    }
    if (wc[e] > 1e-12) {
      const t = tab[e], l = (t - 1) % NL, an = state ? state.a[e] : 0, c = Math.cos(an * Math.PI / nang), d = Math.sin(an * Math.PI / nang), str = S.str[state ? state.q[e] : 0], lu = Math.min(NL - 1, l + 1), ld = Math.max(0, l - 1), at2 = L => { mul(CT[t - l + L], eps, at); if (an) turn(A, c, d); return core(A, str[L], bk, null); };
      const fu = at2(lu), fd = at2(ld); mul(CT[t], eps, at); if (an) turn(A, c, d); const c0 = core(A, str[l], bk, g); if (!(c0 > 0)) continue;
      const f = Math.sqrt(c0) * f1; if (f > out.fc[e]) out.fc[e] = f; if (hot) continue; const T = Math.pow(p * c0 * i2, h), k = wc[e] * h * T / c0; sum += wc[e] * T; dwc[e] = T; drel[e] += wc[e] * T * h / p; dr[e] = k * (fu - fd) / (S.lev[lu] - S.lev[ld]); if (an) turnT(g, c, d); mulT(CT[t], co, at, k);
    }
  }
  return { sum, sk, co, dws, dwc, drel, dr };
}
// stress seen in axes turned by an angle around Z, and the transpose of that map
function turn(A, c, s) { const [x, y, , yz, xz, xy] = A; A[0] = x * c * c + y * s * s + 2 * xy * c * s; A[1] = x * s * s + y * c * c - 2 * xy * c * s; A[5] = (y - x) * c * s + xy * (c * c - s * s); A[4] = xz * c + yz * s; A[3] = -xz * s + yz * c; }
function turnT(g, c, s) { const [x, y, , yz, xz, xy] = g; g[0] = x * c * c + y * s * s - xy * c * s; g[1] = x * s * s + y * c * c + xy * c * s; g[5] = 2 * c * s * (x - y) + xy * (c * c - s * s); g[4] = xz * c - yz * s; g[3] = xz * s + yz * c; }
// squared index of the infill; g: derivative with respect to the stress
export function core(A, q, bk, g) {
  const a = A[0] / q[0], b = A[1] / q[0], zq = A[2] > 0 ? q[2] : q[1], c = A[2] / zq; let v = a * a + b * b + c * c - 0.5 * (a * b + b * c + a * c) + (A[3] ** 2 + A[4] ** 2) / (q[3] * q[3]) + A[5] ** 2 / (q[4] * q[4]);
  if (g) { g[0] = (2 * a - 0.5 * (b + c)) / q[0]; g[1] = (2 * b - 0.5 * (a + c)) / q[0]; g[2] = (2 * c - 0.5 * (a + b)) / zq; g[3] = 2 * A[3] / (q[3] * q[3]); g[4] = 2 * A[4] / (q[3] * q[3]); g[5] = 2 * A[5] / (q[4] * q[4]); }
  if (!bk) return v; const d = Math.sqrt(((A[0] - A[1]) / 2) ** 2 + A[5] ** 2 + 1e-12), m = Math.max(0, d - (A[0] + A[1]) / 2) / q[5], z = Math.max(0, -A[2]) / q[6], w = Math.max(m, z) ** 2; if (w <= v) return v;
  if (g) { g.fill(0); if (m >= z) { const t = (A[0] - A[1]) / (4 * d), k = 2 * m / q[5]; g[0] = k * (t - 0.5); g[1] = k * (-t - 0.5); g[5] = k * A[5] / d; } else g[2] = -2 * z / q[6]; } return w;
}
