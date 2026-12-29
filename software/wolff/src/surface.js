// Smooth, closed surface of a topology result. The organic faces come from the density field; every face of the
// original part that survives is kept exactly, by an exact boolean intersection (Manifold library).
import { finish } from './finish.js';
import { adjacency } from './geometry.js';

let ready = null;
export function manifold() { // loaded once, on demand
  return ready ||= (async () => {
    const node = typeof process !== 'undefined' && process.versions?.node, url = new URL('../vendor/manifold.wasm', import.meta.url), { default: init } = await import('../vendor/manifold.js');
    const w = await init(node ? { wasmBinary: (await import('node:fs')).readFileSync(url) } : { locateFile: () => url.href }); w.setup(); return w;
  })();
}

// Triangles of a mesh as a Manifold solid; `patch` gives each triangle an id that survives the boolean
export function toSolid(w, mesh, patch) {
  const id = w.Manifold.reserveIDs(1), m = new w.Mesh({ numProp: 3, vertProperties: Float32Array.from(mesh.pos), triVerts: Uint32Array.from(mesh.tri), runIndex: Uint32Array.of(0, mesh.tri.length), runOriginalID: Uint32Array.of(id), ...(patch ? { faceID: Uint32Array.from(patch) } : {}) });
  let s; try { s = new w.Manifold(m); } catch { m.merge(); s = new w.Manifold(m); } // second try: join seams and duplicate vertices
  return { s, id };
}
export function fromSolid(s, source) { // back to a plain mesh; `source`: original id of the solid whose faceIDs we want
  const m = s.getMesh(), n = m.triVerts.length / 3, np = m.numProp, pos = new Float32Array(m.vertProperties.length / np * 3), patch = new Int32Array(n).fill(-1);
  for (let i = 0; i < pos.length / 3; i++) for (let a = 0; a < 3; a++) pos[3 * i + a] = m.vertProperties[np * i + a];
  const to = new Uint32Array(pos.length / 3).map((_, i) => i); for (let i = 0; i < (m.mergeFromVert?.length || 0); i++) to[m.mergeFromVert[i]] = m.mergeToVert[i];
  for (let r = 0; r < m.runOriginalID.length; r++) if (m.runOriginalID[r] === source) for (let t = m.runIndex[r] / 3; t < m.runIndex[r + 1] / 3; t++) patch[t] = m.faceID[t];
  return { mesh: compact({ pos, tri: Uint32Array.from(m.triVerts, v => to[v]) }), patch };
}
function compact(m) { const id = new Int32Array(m.pos.length / 3).fill(-1), pos = []; let n = 0; const tri = m.tri.map(v => { if (id[v] < 0) { id[v] = n++; pos.push(m.pos[3 * v], m.pos[3 * v + 1], m.pos[3 * v + 2]); } return id[v]; }); return { pos: Float32Array.from(pos), tri }; }

// Skin voxels take the value found one or two voxels further in, averaged along the skin: an original face is then either
// kept or clearly left behind, and the line where it ends is smooth
function snap(S, phi, solid) {
  const { fem, g, ne, dep, nrm } = S, { nx, ny, nz, h } = g, o = phi.slice(), on = new Uint8Array(ne), d = new Float32Array(ne);
  for (let e = 0; e < ne; e++) {
    if (dep[e] > 0.95 * h || S.nt[e] < 0) continue; const q = fem.eg[e], i = [q % nx, Math.floor(q / nx) % ny, Math.floor(q / nx / ny)]; let deep = 0;
    for (const m of [1, 1.6]) { const u = i.map((v, a) => Math.round(v - nrm[3 * e + a] * m)); if (u[0] < 0 || u[1] < 0 || u[2] < 0 || u[0] >= nx || u[1] >= ny || u[2] >= nz) continue; const k = fem.emap[u[0] + nx * (u[1] + ny * u[2])]; if (k >= 0) deep = Math.max(deep, phi[k]); }
    on[e] = 1; d[e] = solid?.[e] ? 1 : 0.35 * phi[e] + 0.65 * deep;
  }
  const a = S.smooth(d, null, S.kernel(2.6 * h), on); for (let e = 0; e < ne; e++) { if (on[e]) o[e] = Math.min(1, Math.max(0, 0.5 + 1.8 * (a[e] - 0.45))); if (solid?.[e]) o[e] = 1; } return o;
}
// Density on a refined grid, extended past the skin of the domain so that the boolean trims it cleanly
export function densitySurface(S, phi, { refine = 2, rad = 1, volume = null, solid = null, feet = false } = {}) {
  phi = snap(S, phi, solid); const { fem, g, ne, fr } = S, pad = 3, nx = g.nx + 2 * pad, ny = g.ny + 2 * pad, nz = g.nz + 2 * pad, X = nx * ny, N = X * nz; let v = new Float32Array(N).fill(-1);
  const at = q => (q % g.nx) + pad + nx * ((Math.floor(q / g.nx) % g.ny) + pad + ny * (Math.floor(q / g.nx / g.ny) + pad));
  for (let e = 0; e < ne; e++) v[at(fem.eg[e])] = phi[e];
  const st = [1, -1, nx, -nx, X, -X], inside = (q, s) => { const i = q % nx, j = Math.floor(q / nx) % ny; return !(s === 1 && i === nx - 1 || s === -1 && !i || s === nx && j === ny - 1 || s === -nx && !j) && q + s >= 0 && q + s < N; };
  let front = []; for (let q = 0; q < N; q++) if (v[q] >= 0) for (const s of st) if (inside(q, s) && v[q + s] < 0) front.push(q + s);
  for (let r = 0; r < pad + 1 && front.length; r++) { const val = new Map(); for (const q of front) { if (v[q] >= 0 || val.has(q)) continue; let m = 0, c = 0; for (const s of st) if (inside(q, s) && v[q + s] >= 0) { m += v[q + s]; c++; } if (c) val.set(q, m / c); } front = []; for (const [q, x] of val) { v[q] = x; for (const s of st) if (inside(q, s) && v[q + s] < 0) front.push(q + s); } }
  for (let q = 0; q < N; q++) if (v[q] < 0) v[q] = 0;
  // smoothing: separable binomial, about `rad` voxels wide
  const pass = Math.max(1, Math.round(rad)); for (let p = 0; p < pass; p++) for (const s of [1, nx, X]) { const o = v.slice(); for (let q = s; q < N - s; q++) o[q] = 0.25 * v[q - s] + 0.5 * v[q] + 0.25 * v[q + s]; v = o; }
  // threshold that keeps the volume of the design
  let want = 0; for (let e = 0; e < ne; e++) want += fr[e] * phi[e]; if (volume) want = volume; const L = []; for (let e = 0; e < ne; e++) L.push([v[at(fem.eg[e])], fr[e]]); L.sort((a, b) => b[0] - a[0]); let s = 0, iso = 0.5; for (const [d, f] of L) { s += f; if (s >= want) { iso = d; break; } } iso = Math.min(0.75, Math.max(0.2, iso));
  const R = refine, mx = (nx - 1) * R + 1, my = (ny - 1) * R + 1, mz = (nz - 1) * R + 1, f = new Float32Array(mx * my * mz), d = g.h / R, org = g.org.map(o => o + (0.5 - pad) * g.h);
  for (let k = 0; k < mz; k++) for (let j = 0; j < my; j++) for (let i = 0; i < mx; i++) {
    const a = Math.min(nx - 2, Math.floor(i / R)), b = Math.min(ny - 2, Math.floor(j / R)), c = Math.min(nz - 2, Math.floor(k / R)), x = i / R - a, y = j / R - b, z = k / R - c, q = a + nx * (b + ny * c), l = p => v[p] * (1 - x) + v[p + 1] * x;
    f[i + mx * (j + my * k)] = (i && j && k && i < mx - 1 && j < my - 1 && k < mz - 1) ? (l(q) * (1 - y) + l(q + nx) * y) * (1 - z) + (l(q + X) * (1 - y) + l(q + X + nx) * y) * z - iso : -1;
  }
  if (feet) { const a = new Float32Array(N); for (let e = 0; e < ne; e++) a[at(fem.eg[e])] = fr[e]; const inn = new Uint8Array(f.length); for (let k = 1; k < mz - 1; k++) for (let j = 1; j < my - 1; j++) for (let i = 1; i < mx - 1; i++) { const q = Math.round(i / R) + nx * (Math.round(j / R) + ny * Math.round(k / R)); inn[i + mx * (j + my * k)] = a[q] > 0.3 ? 1 : 0; } ground(f, inn, mx, my, mz, Math.round(8 / d), pad * R); }
  return { f, nx: mx, ny: my, nz: mz, h: d, org, iso };
}
// A tip that would start printing in mid-air, close to the plate or to material below, gets a small foot down to it
function ground(f, inn, mx, my, mz, deep, rim) {
  const X = mx * my, solid = q => f[q] > 0 && inn[q], seen = new Uint8Array(X); for (let k = 1; k < mz - 1; k++) { seen.fill(0);
    for (let c = 0; c < X; c++) { if (seen[c] || !solid(c + X * k)) continue; const part = [c], st = [c]; seen[c] = 1; let held = false; while (st.length) { const a = st.pop(); for (let v = -1; v < 2 && !held; v++) for (let u = -1; u < 2; u++) if (!inn[a + X * (k - 1)] || solid(a + u + mx * v + X * (k - 1))) { held = true; break; } for (const s of [1, -1, mx, -mx]) { const b = a + s; if (b < 0 || b >= X || seen[b] || !solid(b + X * k)) continue; seen[b] = 1; st.push(b); part.push(b); } }
      if (held) continue; const foot = new Set(); let x = 0, y = 0; for (const a of part) { foot.add(a); x += a % mx; y += Math.floor(a / mx); } const m = Math.round(x / part.length) + mx * Math.round(y / part.length); for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) foot.add(m + u + mx * v);
      let n = 1; while (n <= deep && k - n > 0 && inn[m + X * (k - n)] && !solid(m + X * (k - n))) n++; if (n > deep) continue; const low = inn[m + X * (k - n)] ? n : n + rim + 2; for (let j = 0; j <= low && k - j > 0; j++) for (const a of foot) if (f[a + X * (k - j)] <= 0 && (inn[a + X * (k - j)] || j >= n)) f[a + X * (k - j)] = 0.15; } }
}
// The finished body of a design. patch: id for every triangle of the domain mesh (>= 0). `base` is what the editor starts from
export async function shapeMesh(S, phi, patch, o = {}) {
  const base = { ...densitySurface(S, phi, o), mesh: o.domain || S.o.mesh, tag: patch, voxel: S.g.h }; return { ...await finish(base, o.finish), base, iso: base.iso };
}

// The density as the live view needs it: evened out, cut at the original skin, empty all around. Positive where there is material
export function preview(S, phi) {
  const { fem, g, ne, fr } = S, pad = 2, nx = g.nx + 2 * pad, ny = g.ny + 2 * pad, nz = g.nz + 2 * pad, X = nx * ny; let v = new Float32Array(X * nz);
  for (let e = 0; e < ne; e++) { const q = fem.eg[e]; v[(q % g.nx) + pad + nx * ((Math.floor(q / g.nx) % g.ny) + pad + ny * (Math.floor(q / g.nx / g.ny) + pad))] = phi[e] * Math.min(1, fr[e]); }
  for (let r = 0; r < 2; r++) for (const s of [1, nx, X]) { const o = v.slice(); for (let q = s; q < v.length - s; q++) o[q] = 0.2 * v[q - s] + 0.6 * v[q] + 0.2 * v[q + s]; v = o; }
  for (let q = 0; q < v.length; q++) v[q] -= 0.42; for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!i || !j || !k || i === nx - 1 || j === ny - 1 || k === nz - 1) v[i + nx * j + X * k] = -0.42;
  return { f: v, nx, ny, nz, h: g.h, org: g.org.map(o => o + (0.5 - pad) * g.h) };
}
