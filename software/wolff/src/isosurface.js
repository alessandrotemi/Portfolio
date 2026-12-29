// Dual marching cubes: closed, smooth quads around the zero level of a scalar grid (positive = kept side).
// One vertex per surface sheet inside each cell, so thin walls and tangent struts stay manifold.
const EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]; // corners i+2j+4k
const FACE = [[0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6], [0, 1, 3, 2], [4, 5, 7, 6]];
const EID = (() => { const m = {}; EDGE.forEach(([a, b], i) => { m[a * 8 + b] = i; m[b * 8 + a] = i; }); return m; })();
const table = keep => { // for each of the 256 sign patterns: component index of every edge (-1 = not crossed)
  const T = new Int8Array(256 * 13).fill(-1);
  for (let c = 0; c < 256; c++) {
    const on = i => !!((c >> i) & 1), up = Array.from({ length: 12 }, (_, i) => i), find = a => { while (up[a] !== a) a = up[a]; return a; }, join = (a, b) => { up[find(a)] = find(b); };
    for (const f of FACE) { const e = f.map((v, k) => EID[v * 8 + f[(k + 1) % 4]]), x = e.filter((_, k) => on(f[k]) !== on(f[(k + 1) % 4])); if (x.length === 2) join(x[0], x[1]); else if (x.length === 4) for (let k = 0; k < 4; k++) if (on(f[k]) === keep) join(e[k], e[(k + 3) % 4]); }
    const id = new Map(); for (let e = 0; e < 12; e++) { const [a, b] = EDGE[e]; if (on(a) === on(b)) continue; const r = find(e); if (!id.has(r)) id.set(r, id.size); T[c * 13 + e] = id.get(r); } T[c * 13 + 12] = id.size;
  }
  return T;
};
export const TA = table(true), TB = table(false);
// Patterns with a single ambiguous face whose four edges fall on one sheet: two such cells sharing that face would
// create an edge with four triangles, so both switch to the other pairing (Wenger's manifold dual contouring).
export const RISK = (() => { const R = new Int8Array(256).fill(-1); for (let c = 0; c < 256; c++) { const a = []; FACE.forEach((f, i) => { const s = f.map(v => (c >> v) & 1); if (s[0] !== s[1] && s[1] !== s[2] && s[2] !== s[3]) a.push(i); }); if (a.length !== 1) continue; const f = FACE[a[0]], q = f.map((v, k) => TA[c * 13 + EID[v * 8 + f[(k + 1) % 4]]]); if (q.every(v => v === q[0])) R[c] = a[0]; } return R; })();

export function isosurface(f, nx, ny, nz, org, d) {
  // f: nx*ny*nz samples; the outermost layer must be negative for a closed result
  const X = nx * ny, first = new Int32Array(X * nz).fill(-1), pos = [], tri = [], off = [0, 1, nx, nx + 1, X, X + 1, X + nx, X + nx + 1], code = new Uint8Array(X * nz), alt = new Uint8Array(X * nz), side = [-1, 1, -nx, nx, -X, X];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const q = i + nx * j + X * k; let c = 0; for (let v = 0; v < 8; v++) if (f[q + off[v]] > 0) c |= 1 << v; code[q] = c; }
  for (let q = 0; q < code.length; q++) { const r = RISK[code[q]]; if (r < 0) continue; const n = q + side[r]; if (n >= 0 && n < code.length && RISK[code[n]] === (r ^ 1)) alt[q] = alt[n] = 1; }
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = i + nx * j + X * k, c = code[q], TABLE = alt[q] ? TB : TA; if (c === 0 || c === 255) continue;
    const n = TABLE[c * 13 + 12], S = new Float64Array(4 * n); first[q] = pos.length / 3;
    for (let e = 0; e < 12; e++) { const m = TABLE[c * 13 + e]; if (m < 0) continue; const [a, b] = EDGE[e], u = f[q + off[a]], v = f[q + off[b]], t = Math.min(0.97, Math.max(0.03, u / (u - v))); S[4 * m] += (a & 1) + t * ((b & 1) - (a & 1)); S[4 * m + 1] += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); S[4 * m + 2] += (a >> 2) + t * ((b >> 2) - (a >> 2)); S[4 * m + 3]++; }
    for (let m = 0; m < n; m++) pos.push(org[0] + (i + S[4 * m] / S[4 * m + 3]) * d, org[1] + (j + S[4 * m + 1] / S[4 * m + 3]) * d, org[2] + (k + S[4 * m + 2] / S[4 * m + 3]) * d);
  }
  const V = (q, e) => first[q] + (alt[q] ? TB : TA)[code[q] * 13 + e], quad = (a, b, c, e, flip) => { if (a === c || b === e) return; const D = (p, q) => (pos[3 * p] - pos[3 * q]) ** 2 + (pos[3 * p + 1] - pos[3 * q + 1]) ** 2 + (pos[3 * p + 2] - pos[3 * q + 2]) ** 2; const t = D(a, c) <= D(b, e) ? [[a, b, c], [a, c, e]] : [[b, c, e], [b, e, a]]; for (const [x, y, z] of t) if (x !== y && y !== z && x !== z) flip ? tri.push(x, z, y) : tri.push(x, y, z); };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = i + nx * j + X * k, s = f[q] > 0;
    if (j && k && s !== f[q + 1] > 0) quad(V(q - nx - X, 3), V(q - X, 2), V(q, 0), V(q - nx, 1), !s);
    if (i && k && s !== f[q + nx] > 0) quad(V(q - 1 - X, 7), V(q - X, 6), V(q, 4), V(q - 1, 5), s);
    if (i && j && s !== f[q + X] > 0) quad(V(q - 1 - nx, 11), V(q - nx, 10), V(q, 8), V(q - 1, 9), !s);
  }
  return { pos: Float32Array.from(pos), tri: Uint32Array.from(tri) };
}
