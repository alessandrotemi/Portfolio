import { Fem } from '../src/fem.js'; import { hexStiffness, isotropic } from '../src/element.js';
const E = 3000, nu = 0.3;
for (const [nx, ny, nz, lv, h] of [[64, 8, 8, 3, 1.25], [64, 8, 8, 1, 1.25], [128, 16, 16, 4, 0.625], [256, 32, 32, 5, 0.3125]]) {
  const f = await Fem.create(); const act = new Uint8Array(nx * ny * nz).fill(1);
  f.setup(nx, ny, nz, lv, act);
  const K = hexStiffness(isotropic(E, nu)); for (let i = 0; i < 576; i++) K[i] *= h;
  f.setTables(K);
  f.setElements(new Int32Array(f.ne), new Float32Array(f.ne).fill(1), new Int32Array(f.ne), new Float32Array(f.ne));
  const fix = new Uint8Array(f.n), pb = f.vec(), px = f.vec(), b = f.f64(pb); let tip = [];
  for (let n = 0; n < f.nn; n++) { const i = f.ng[n] % (nx + 1); if (i === 0) fix[3 * n] = fix[3 * n + 1] = fix[3 * n + 2] = 1; if (i === nx) tip.push(n); }
  // consistent load on end face
  const g = f.ng; for (const n of tip) { const j = Math.floor(g[n] / (nx + 1)) % (ny + 1), k = Math.floor(g[n] / (nx + 1) / (ny + 1)); const w = (j % ny ? 1 : .5) * (k % nz ? 1 : .5) / (ny * nz); b[3 * n + 2] = -100 * w; }
  f.setFixed(fix); let t = performance.now(); f.assemble(); const ta = performance.now() - t; t = performance.now();
  const it = f.solve(pb, px, 1e-7, 500); const ts = performance.now() - t; const u = f.f64(px); let d = 0; for (const n of tip) d += u[3 * n + 2] / tip.length;
  const Lx = nx * h, H = nz * h, I = H ** 4 / 12, G = E / 2 / (1 + nu), th = 100 * Lx ** 3 / (3 * E * I) + 100 * Lx / (5 / 6 * G * H * H);
  console.log(nx, ny, nz, 'lv', lv, 'it', it, 'asm', ta.toFixed(0), 'ms solve', ts.toFixed(0), 'ms', 'tip', d.toFixed(4), 'timoshenko', (-th).toFixed(4), 'err%', ((-d / th - 1) * 100).toFixed(2), 'res', f.x.last_residual());
}
