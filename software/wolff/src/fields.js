// Continuous access to the optimised design (density, skin thickness, stress directions) from any point.
export class Design {
  constructor(S, s) {
    const { fem, g, ne } = S, { nx, ny, nz } = g, N = nx * ny * nz; this.g = g; this.S = S; this.s = s;
    const core = new Float32Array(N).fill(NaN), T = new Float32Array(N), F = new Float32Array(N).fill(-9), n2 = 2 * Math.PI;
    this.dirs = !!S.dir;
    const cx = this.dirs && new Float32Array(N), sx = this.dirs && new Float32Array(N), ba = this.dirs && new Float32Array(N).fill(0.5);
    for (let e = 0; e < ne; e++) {
      const q = fem.eg[e], c = S.col[e], t = c >= 0 ? s.t[c] : 0; core[q] = s.r[e]; T[q] = t;
      if (c >= 0) F[q] = Math.abs(S.nrm[3 * e + 2]) > 0.7 ? t - S.dep[e] : -9; // solid floors and roofs
      if (this.dirs) { cx[q] = Math.cos(2 * S.dir[e]); sx[q] = Math.sin(2 * S.dir[e]); ba[q] = S.bal[e]; }
    }
    this.rho = this.spread(core, [cx, sx, ba, T].filter(Boolean)); this.T = T; this.F = F; this.cx = cx; this.sx = sx; this.ba = ba; void n2;
  }
  // fills empty voxels around the part so that interpolation near the skin is well defined
  spread(a, more) {
    const { nx, ny, nz } = this.g, st = [1, -1, nx, -nx, nx * ny, -nx * ny], N = a.length; let miss = true;
    for (let r = 0; r < 4 && miss; r++) { miss = false; const o = a.slice(), m = more.map(v => v.slice()); for (let q = 0; q < N; q++) if (Number.isNaN(o[q])) { let s = 0, n = 0; const u = more.map(() => 0), i = q % nx, j = Math.floor(q / nx) % ny; st.forEach((d, k) => { if ((k === 0 && i === nx - 1) || (k === 1 && !i) || (k === 2 && j === ny - 1) || (k === 3 && !j)) return; const p = q + d; if (p >= 0 && p < N && !Number.isNaN(o[p])) { s += o[p]; n++; m.forEach((v, w) => u[w] += v[p]); } }); if (n) { a[q] = s / n; more.forEach((v, w) => v[q] = u[w] / n); } else miss = true; } }
    let mean = 0, c = 0; for (const v of a) if (!Number.isNaN(v)) { mean += v; c++; } for (let q = 0; q < N; q++) if (Number.isNaN(a[q])) a[q] = mean / c; return a;
  }
  tri(A, x, y, z) {
    const { nx, ny, nz, h, org } = this.g, u = Math.min(nx - 1.0001, Math.max(0, (x - org[0]) / h - 0.5)), v = Math.min(ny - 1.0001, Math.max(0, (y - org[1]) / h - 0.5)), w = Math.min(nz - 1.0001, Math.max(0, (z - org[2]) / h - 0.5)), i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k, q = i + nx * (j + ny * k), X = nx * ny;
    return ((A[q] * (1 - a) + A[q + 1] * a) * (1 - b) + (A[q + nx] * (1 - a) + A[q + nx + 1] * a) * b) * (1 - c) + ((A[q + X] * (1 - a) + A[q + X + 1] * a) * (1 - b) + (A[q + X + nx] * (1 - a) + A[q + X + nx + 1] * a) * b) * c;
  }
  density(x, y, z) { return this.tri(this.rho, x, y, z); }
  skin(x, y, z) { return this.tri(this.T, x, y, z); }
  // the thickest wall that skin() can find at this height
  thickest(z) {
    const { nx, ny, nz, h, org } = this.g, X = nx * ny; if (!this.top) { this.top = new Float32Array(nz); for (let k = 0; k < nz; k++) { let m = 0; for (let q = k * X; q < (k + 1) * X; q++) if (this.T[q] > m) m = this.T[q]; this.top[k] = m; } }
    const k = Math.min(nz - 1.0001, Math.max(0, (z - org[2]) / h - 0.5)) | 0; return Math.max(this.top[k], this.top[Math.min(nz - 1, k + 1)]);
  }
  floor(x, y, z) { return this.tri(this.F, x, y, z); }
  angle(x, y, z) { return 0.5 * Math.atan2(this.tri(this.sx, x, y, z), this.tri(this.cx, x, y, z)); }
  balance(x, y, z) { return this.tri(this.ba, x, y, z); }
}
