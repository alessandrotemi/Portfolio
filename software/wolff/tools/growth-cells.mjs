// Writes periodic unit cells of the differential growth pattern for tools/homogenize.py
import fs from 'fs'; import { Growth, saturate, periodicLoop, curveLength } from '../src/patterns/growth.js';
fs.mkdirSync(new URL('../docs/cells/', import.meta.url), { recursive: true });
const N = 256, L = 40, nz = 16, S = L / 7, RH = [.08, .12, .18, .27, .40, .60];
function npy(file, data, shape) { const h = `{'descr': '|b1', 'fortran_order': False, 'shape': (${shape.join(', ')}), }`; const pad = 64 - (10 + h.length + 1) % 64, H = h + ' '.repeat(pad) + '\n', b = Buffer.alloc(10 + H.length); b.write('\x93NUMPY', 'latin1'); b[6] = 1; b[7] = 0; b.writeUInt16LE(H.length, 8); b.write(H, 10); fs.writeFileSync(file, Buffer.concat([b, Buffer.from(data)])); }
for (const seed of [0, 1]) {
  const t0 = Date.now(), G = new Growth({ spacing: () => S }, { width: 0.45, seed: seed + 1, period: L }); G.curves = periodicLoop(3, L, 20 + seed); saturate(G, 500);
  const base = G.curves.reduce((s, c) => s + curveLength(c.x.map((x, i) => [x, c.y[i]]), true, L), 0);
  for (const r of RH) {
    G.w = r * S / 1.12; G.sites = null; const PP = G.pinched(1), len = PP.reduce((s, P) => s + curveLength(P, true, L), 0), D = new Float32Array(N * N).fill(1e9), h = L / N;
    // distance field to the pinched curve
    for (const P of PP) for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; let ex = b[0] - a[0], ey = b[1] - a[1]; ex -= L * Math.round(ex / L); ey -= L * Math.round(ey / L); const m = Math.max(1, Math.ceil(Math.hypot(ex, ey) / (h * 0.5)));
      for (let q = 0; q < m; q++) { const x = a[0] + ex * q / m, y = a[1] + ey * q / m, ci = Math.floor(x / h), cj = Math.floor(y / h), R = Math.ceil(0.5 * S / h); for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const I = ((ci + u) % N + N) % N, J = ((cj + v) % N + N) % N, d = Math.hypot((ci + u + .5) * h - x, (cj + v + .5) * h - y); if (d < D[I + N * J]) D[I + N * J] = d; } } }
    const s = Float32Array.from(D).sort(), th = s[Math.floor(r * N * N)], M = new Uint8Array(N * N * nz); for (let i = 0; i < N * N; i++) if (D[i] <= th) for (let k = 0; k < nz; k++) M[i + k * N * N] = 1;
    npy(new URL(`../docs/cells/growth_${Math.round(r * 100)}_${seed}.npy`, import.meta.url), M, [nz, N, N]);
    console.log('loops', PP.length, 'bonds', G.sites.length, 'seed', seed, 'rho', r, 'base', (base * S / L / L).toFixed(3), 'pinched', (len * S / L / L).toFixed(3), 'width', (2 * th).toFixed(3), 'nominal', (r * S).toFixed(3));
  }
  console.log('time', Date.now() - t0, 'nodes', G.curves[0].x.length);
}
