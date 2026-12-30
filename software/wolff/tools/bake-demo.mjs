// Records the opening scene: node tools/bake-demo.mjs  ->  assets/demo-data.js
// A real run of the optimiser on the wall bracket, stored as two fields: the finished part (distance to its surface) and the
// moment in which every point was carved away. The page draws any instant in between, so nothing ever jumps.
import fs from 'node:fs';
import { buildModel } from '../src/models.js';
import { patches } from '../src/features.js';
import { shape } from '../src/shape.js';
import { limitsFor, material, memberFor, finishTo } from '../src/pipeline.js';
import { finish, Geo } from '../src/finish.js';
import { preview } from '../src/surface.js';
import { bounds } from '../src/geometry.js';
import { gzipSync } from '../vendor/fflate.js';
const { mesh: m, fixed, cases } = await buildModel('bracket'), st = { fixed, cases: cases.map((c, i) => ({ name: String(i + 1), ...c })) }, keep = patches(m).filter(q => q.type === 'hole').map(q => q.tris), F = [];
const p = { tech: 'fdm', material: 'pla', build: 'normal', sf: 3, w: .45, lh: .2, walls: 3, wallsMax: 12, rmin: .15, rmax: .5 }, limits = limitsFor(p), mat = material(p), member = memberFor(p, bounds(m).size);
const effort = { coarse: 30000, starts: [0.4], explore: 0, finish: 60, fine: 0 };
const r = await shape({ mesh: m, ...st, keep }, { mat, limits, pattern: 'gyroid', sf: 3, cycles: 0, buckling: false, lean: Math.sin(Math.PI / 12), effort, member, keep: Math.max(2.5, 0.45 * member), overhang: false, props: 0.6, finish: finishTo(p, member) }, async q => { F.push(preview(q.S, q.phi)); });
// worked out on half the cell and then thinned, so that the coarse picture keeps the smooth surface of the fine one
const half = q => { const mid = z => Math.abs(((z - q.org[2]) / (2 * q.h) % 1 + 1) % 1 - 0.5), b = [0, 1].map(c => mid(0 - c * q.h) + mid(Math.max(...m.pos.filter((_, i) => i % 3 === 2)) - c * q.h)), c = b[1] < b[0] ? 1 : 0; // flat faces are drawn best halfway between two grid planes
  const n = [Math.ceil(q.nx / 2), Math.ceil(q.ny / 2), Math.ceil((q.nz - c) / 2)], take = a => { const o = new Float32Array(n[0] * n[1] * n[2]); let g = 0; for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) o[g++] = a[2 * i + q.nx * (2 * j + q.ny * (2 * k + c))]; return o; }; return { f: take(q.f), block: take(q.block), nx: n[0], ny: n[1], nz: n[2], h: 2 * q.h, org: [q.org[0], q.org[1], q.org[2] + c * q.h] }; };
const G = half((await finish(r.base, { ...r.keep.finish, smooth: 1.8, cell: 0.475, field: true })).field), N = G.f.length, A = F[0], n = F.length, last = new Float32Array(A.f.length);
// distance to the original part, exact near its surface: small holes stay round
{ const geo = await Geo.create(), { x } = geo, n = m.tri.length / 3, P = geo.put(Float32Array, m.pos), T = geo.put(Int32Array, m.tri), v = geo.room(N), d = geo.room(4 * N), id = geo.room(4 * N); x.inside(P, T, n, G.nx, G.ny, G.nz, G.h, ...G.org, v); x.near_mesh(P, T, n, G.nx, G.ny, G.nz, G.h, ...G.org, 2.8, d, id); const D = geo.f32(d, N), V = new Uint8Array(x.memory.buffer, v, N), I = new Int32Array(x.memory.buffer, id, N); for (let g = 0; g < N; g++) if (I[g] >= 0) G.block[g] = (V[g] > 1 ? -1 : 1) * D[g]; }
// last moment in which a point still belongs to the part, with fractions between two steps
for (let g = 0; g < last.length; g++) { let t = 0, hi = -1; for (let i = n - 1; i >= 0; i--) { const v = Math.max(hi, F[i].f[g]); if (v > 0) { t = i + (i < n - 1 ? v / (v - hi) : 1); break; } hi = v; } last[g] = t; }
const T = new Float32Array(N), X = A.nx * A.ny, rd = (x, y, z) => { const q = [x, y, z].map((v, a) => Math.min([A.nx, A.ny, A.nz][a] - 1.001, Math.max(0, (v - A.org[a]) / A.h))), c = q.map(Math.floor), f = q.map((v, a) => v - c[a]); let s = 0; for (let e = 0; e < 8; e++) s += (e & 1 ? f[0] : 1 - f[0]) * (e & 2 ? f[1] : 1 - f[1]) * (e & 4 ? f[2] : 1 - f[2]) * last[c[0] + (e & 1) + A.nx * (c[1] + (e >> 1 & 1)) + X * (c[2] + (e >> 2))]; return s; };
for (let k = 0, g = 0; k < G.nz; k++) for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, g++) T[g] = rd(G.org[0] + i * G.h, G.org[1] + j * G.h, G.org[2] + k * G.h);
{ const geo = await Geo.create(), a = geo.put(Float32Array, T), b = geo.room(4 * N); geo.x.blur(a, b, G.nx, G.ny, G.nz, 1.6); T.set(geo.f32(a, N)); }
// steady pace: the same amount of material goes in every second
const gone = []; for (let g = 0; g < N; g++) if (G.block[g] < 0 && G.f[g] < 0) gone.push(T[g]); gone.sort((a, b) => a - b); const rank = v => { let lo = 0, hi = gone.length; while (lo < hi) { const c = (lo + hi) >> 1; if (gone[c] < v) lo = c + 1; else hi = c; } return lo / gone.length; };
const out = [Buffer.alloc(4 * 7), Buffer.alloc(2 * N), Buffer.alloc(2 * N), Buffer.alloc(N)]; [G.nx, G.ny, G.nz, G.h, ...G.org].forEach((v, i) => out[0].writeFloatLE(v, 4 * i)); const lim = 2.5, q = v => Math.round(Math.max(-lim, Math.min(lim, v)) * 400);
for (let g = 0, a = 0, b = 0, c = 0; g < N; g++) { const u = q(G.f[g]), w = q(-G.block[g]), t = Math.round(255 * rank(T[g])); out[1].writeInt16LE(u - a, 2 * g); out[2].writeInt16LE(w - b, 2 * g); out[3][g] = (t - c) & 255; a = u; b = w; c = t; }
const z = Buffer.from(gzipSync(Buffer.concat(out), { level: 9 })); fs.mkdirSync(new URL('../assets/', import.meta.url), { recursive: true }); fs.writeFileSync(new URL('../assets/demo-data.js', import.meta.url), `// Recorded by tools/bake-demo.mjs: gzip, base64\nexport default '${z.toString('base64')}';\n`); console.log(n, 'steps,', G.nx, G.ny, G.nz, 'grid,', z.length, 'bytes');
