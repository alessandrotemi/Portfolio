// 8-node voxel element with incompatible bending modes (Wilson-Taylor), any 6x6 elasticity.
// Strain order: xx yy zz yz xz xy (engineering shear). Node order: i + 2j + 4k.
const GP = 1 / Math.sqrt(3);

function strainRow(B, col, dx, dy, dz, comp, n) {
  // displacement component `comp` with gradient (dx,dy,dz) -> 6 strains
  const g = [dx, dy, dz];
  B[comp * n + col] += g[comp];
  if (comp === 0) { B[4 * n + col] += dz; B[5 * n + col] += dy; }
  if (comp === 1) { B[3 * n + col] += dz; B[5 * n + col] += dx; }
  if (comp === 2) { B[3 * n + col] += dy; B[4 * n + col] += dx; }
}

// Unit cube stiffness for elasticity matrix C (36 numbers, row major). Scale by voxel size.
export function hexStiffness(C, out = new Float64Array(576), offset = 0) {
  const N = 33, K = new Float64Array(N * N), B = new Float64Array(6 * N), CB = new Float64Array(6 * N);
  for (let p = 0; p < 8; p++) {
    const X = [(p & 1 ? GP : -GP), (p & 2 ? GP : -GP), (p & 4 ? GP : -GP)];
    B.fill(0);
    for (let n = 0; n < 8; n++) {
      const s = [n & 1 ? 1 : -1, n & 2 ? 1 : -1, n & 4 ? 1 : -1];
      const w = s.map((v, a) => 0.5 * (1 + v * X[a]));
      const d = [s[0] * w[1] * w[2], w[0] * s[1] * w[2], w[0] * w[1] * s[2]];
      for (let c = 0; c < 3; c++) strainRow(B, 3 * n + c, d[0], d[1], d[2], c, N);
    }
    for (let m = 0; m < 3; m++) { // modes 1 - xi_m^2
      const d = [0, 0, 0]; d[m] = -4 * X[m];
      for (let c = 0; c < 3; c++) strainRow(B, 24 + 3 * m + c, d[0], d[1], d[2], c, N);
    }
    for (let i = 0; i < 6; i++) for (let j = 0; j < N; j++) {
      let v = 0; for (let k = 0; k < 6; k++) v += C[i * 6 + k] * B[k * N + j];
      CB[i * N + j] = v;
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      let v = 0; for (let k = 0; k < 6; k++) v += B[k * N + i] * CB[k * N + j];
      K[i * N + j] += 0.125 * v;
    }
  }
  // static condensation of the 9 internal modes
  for (let p = N - 1; p >= 24; p--) {
    const d = K[p * N + p];
    for (let i = 0; i < p; i++) {
      const f = K[i * N + p] / d; if (!f) continue;
      for (let j = 0; j < p; j++) K[i * N + j] -= f * K[p * N + j];
    }
  }
  for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) out[offset + i * 24 + j] = 0.5 * (K[i * N + j] + K[j * N + i]);
  return out;
}

export function isotropic(E, nu) {
  const l = E * nu / ((1 + nu) * (1 - 2 * nu)), m = E / (2 * (1 + nu)), C = new Float64Array(36);
  for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) C[i * 6 + j] = l; C[i * 7] += 2 * m; C[(i + 3) * 7] = m; }
  return C;
}

// Rotates an elasticity matrix by an angle around Z (build direction).
export function rotateZ(C, a) {
  const c = Math.cos(a), s = Math.sin(a), R = [[c, -s, 0], [s, c, 0], [0, 0, 1]];
  return rotate(C, R);
}
export function rotate(C, R) {
  const P = [[0, 0], [1, 1], [2, 2], [1, 2], [0, 2], [0, 1]], T = new Float64Array(36), out = new Float64Array(36);
  // stress transformation (Voigt), C' = T C T^t
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const [a, b] = P[i], [k, l] = P[j];
    T[i * 6 + j] = j < 3 ? R[a][k] * R[b][k] : R[a][k] * R[b][l] + R[a][l] * R[b][k];
  }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    let v = 0; for (let k = 0; k < 6; k++) for (let l = 0; l < 6; l++) v += T[i * 6 + k] * C[k * 6 + l] * T[j * 6 + l];
    out[i * 6 + j] = v;
  }
  return out;
}
