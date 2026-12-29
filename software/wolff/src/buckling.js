// Linear buckling of the whole part: smallest load multiplier, by preconditioned block iteration (LOBPCG).
export async function bucklingFactor(S, sig, { block = 3, iterations = 40, tol = 2e-3 } = {}, tick = async () => {}) {
  const fem = S.fem, n = fem.n, x = fem.x, mark = x.heap_mark(), ps = fem.alloc(Float32Array, 6 * S.ne);
  fem.view(Float32Array, ps, 6 * S.ne).set(sig);
  const M = 3 * block, mk = () => Array.from({ length: M }, () => fem.vec());
  let V = mk(), KV = mk(), GV = mk(), V2 = mk(), KV2 = mk(), GV2 = mk(); const W = fem.vec();
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  // smooth starting vectors: precondition random and low-order fields
  for (let i = 0; i < block; i++) {
    const b = fem.f64(W), { nx, ny, h } = S.g; for (let k = 0; k < S.fem.nn; k++) { const q = S.fem.ng[k], c = [q % (nx + 1), Math.floor(q / (nx + 1)) % (ny + 1), Math.floor(q / (nx + 1) / (ny + 1))]; for (let a = 0; a < 3; a++) b[3 * k + a] = S.fix[3 * k + a] ? 0 : (a === i ? 1 : 0.05) + 0.2 * rnd(); }
    x.precond(W, V[i]); x.precond(W, V[i]);
  }
  const apply = i => { x.apply(V[i], KV[i]); x.apply_geo(ps, S.g.h, V[i], GV[i]); };
  for (let i = 0; i < block; i++) apply(i);
  let m = block, mu = null, prev = 0, it = 0;
  for (; it < iterations; it++) {
    // Rayleigh-Ritz on the current basis: maximise (v' G v) / (v' K v)
    const A = [], B = [], nrm = []; for (let i = 0; i < m; i++) nrm.push(1 / Math.sqrt(Math.max(1e-300, x.dot(V[i], KV[i], n))));
    for (let i = 0; i < m; i++) { A.push([]); B.push([]); for (let j = 0; j < m; j++) { A[i][j] = j < i ? A[j][i] : x.dot(V[i], KV[j], n) * nrm[i] * nrm[j]; B[i][j] = j < i ? B[j][i] : x.dot(V[i], GV[j], n) * nrm[i] * nrm[j]; } }
    const { val, vec } = ritz(A, B); if (!val.length) break;
    const k = Math.min(block, val.length); mu = val.slice(0, k);
    const comb = (src, dst, c, from) => { const d = fem.f64(dst); d.fill(0); for (let i = from; i < m; i++) if (c[i]) x.axpy(dst, src[i], c[i] * nrm[i], n); };
    for (let j = 0; j < k; j++) { comb(V, V2[j], vec[j], 0); comb(KV, KV2[j], vec[j], 0); comb(GV, GV2[j], vec[j], 0); }
    let mm = k; if (it > 0) for (let j = 0; j < k; j++) { comb(V, V2[mm], vec[j], block); comb(KV, KV2[mm], vec[j], block); comb(GV, GV2[mm], vec[j], block); mm++; }
    if (it > 4 && Math.abs(mu[0] - prev) < tol * Math.abs(mu[0])) { [V, V2] = [V2, V]; it++; break; } prev = mu[0];
    [V, V2] = [V2, V];[KV, KV2] = [KV2, KV];[GV, GV2] = [GV2, GV];
    for (let j = 0; j < k; j++) { const w = fem.f64(W), g = fem.f64(GV[j]), q = fem.f64(KV[j]), u = mu[j]; for (let i = 0; i < n; i++) w[i] = g[i] - u * q[i]; x.precond(W, V[mm]); apply(mm); mm++; }
    if (k < block) break; m = mm; // reorder so that the first `block` stay the current vectors
    await tick(it / iterations);
  }
  const mode = Float32Array.from(fem.f64(V[0])), f = mu && mu[0] > 1e-12 ? 1 / mu[0] : Infinity;
  x.heap_release(mark);
  return { factor: f, mode, iterations: it };
}
// generalised symmetric eigenproblem by Cholesky-free whitening, Jacobi rotations. Largest first.
function ritz(A, B) {
  const { val: a, vec: U } = jacobi(A), n = A.length, keep = a.map((v, i) => i).filter(i => a[i] > 1e-9 * Math.max(...a)), T = keep.map(i => U[i].map(v => v / Math.sqrt(a[i]))), k = T.length;
  const C = T.map(p => T.map(q => { let s = 0; for (let i = 0; i < n; i++) { let r = 0; for (let j = 0; j < n; j++) r += B[i][j] * q[j]; s += p[i] * r; } return s; }));
  const { val, vec } = jacobi(C), o = val.map((v, i) => i).sort((p, q) => val[q] - val[p]);
  return { val: o.map(i => val[i]), vec: o.map(i => Array.from({ length: n }, (_, r) => { let s = 0; for (let q = 0; q < k; q++) s += T[q][r] * vec[i][q]; return s; })) };
}
function jacobi(M) {
  const n = M.length, A = M.map(r => r.slice()), V = A.map((_, i) => A.map((_, j) => i === j ? 1 : 0));
  for (let sweep = 0; sweep < 40; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) off += A[i][j] ** 2; if (off < 1e-22) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue; const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = A[k][p], y = A[k][q]; A[k][p] = c * x - s * y; A[k][q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = A[p][k], y = A[q][k]; A[p][k] = c * x - s * y; A[q][k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = V[p][k], y = V[q][k]; V[p][k] = c * x - s * y; V[q][k] = s * x + c * y; }
    }
  }
  return { val: A.map((r, i) => r[i]), vec: V };
}
