// Finds what a person would call "the holes", "the back", "the bottom": smooth patches of the surface, with holes recognised.
import { triNormals, adjacency, bounds } from './geometry.js';

function smallestAxis(M) { // eigenvector of the smallest eigenvalue of a symmetric 3x3 (Jacobi)
  const A = M.map(r => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let s = 0; s < 20; s++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) { if (Math.abs(A[p][q]) < 1e-15) continue; const t0 = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(t0 || 1) / (Math.abs(t0) + Math.sqrt(t0 * t0 + 1)), c = 1 / Math.sqrt(t * t + 1), n = t * c; for (let k = 0; k < 3; k++) { const x = A[k][p], y = A[k][q]; A[k][p] = c * x - n * y; A[k][q] = n * x + c * y; } for (let k = 0; k < 3; k++) { const x = A[p][k], y = A[q][k]; A[p][k] = c * x - n * y; A[q][k] = n * x + c * y; } for (let k = 0; k < 3; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - n * y; V[k][q] = n * x + c * y; } }
  const i = [0, 1, 2].sort((a, b) => A[a][a] - A[b][b])[0]; return { v: V.map(r => r[i]), l: A[i][i] };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Splits the surface into patches. True flat faces come first, so that a face with rounded edges does not run into them:
// a coplanar region counts as a face when it is much larger than the facets it blends into.
export function segments(mesh, N, nb, angle = 24) {
  const n = mesh.tri.length / 3, id = new Int32Array(n).fill(-1), P = mesh.pos, T = mesh.tri, nn = N.normal, cos = (t, q) => nn[3 * t] * nn[3 * q] + nn[3 * t + 1] * nn[3 * q + 1] + nn[3 * t + 2] * nn[3 * q + 2], ca = Math.cos(angle * Math.PI / 180), C = [], area = [];
  for (let s = 0; s < n; s++) { if (id[s] >= 0) continue; const o = [s], k = C.length, a0 = 3 * T[3 * s], off = P[a0] * nn[3 * s] + P[a0 + 1] * nn[3 * s + 1] + P[a0 + 2] * nn[3 * s + 2]; id[s] = k; let A = N.area[s]; for (let i = 0; i < o.length; i++) for (let e = 0; e < 3; e++) { const q = nb[3 * o[i] + e]; if (q < 0 || id[q] >= 0 || cos(s, q) < 0.99993) continue; const a = 3 * T[3 * q]; if (Math.abs(P[a] * nn[3 * s] + P[a + 1] * nn[3 * s + 1] + P[a + 2] * nn[3 * s + 2] - off) > 0.02) continue; id[q] = k; A += N.area[q]; o.push(q); } C.push(o); area.push(A); }
  const big = C.map((o, k) => { let m = 0; for (const t of o) for (let e = 0; e < 3; e++) { const q = nb[3 * t + e]; if (q >= 0 && id[q] !== k && cos(t, q) > ca) m = Math.max(m, area[id[q]]); } return area[k] > 4 * m && o.length > 1; });
  const out = C.filter((_, k) => big[k]), done = new Uint8Array(n); for (const o of out) for (const t of o) done[t] = 1;
  for (let s = 0; s < n; s++) { if (done[s]) continue; const o = [s]; done[s] = 1; for (let i = 0; i < o.length; i++) for (let e = 0; e < 3; e++) { const q = nb[3 * o[i] + e]; if (q < 0 || done[q] || cos(o[i], q) < ca) continue; done[q] = 1; o.push(q); } out.push(o); }
  return out;
}
// face: optional id per triangle (STEP files). Returns [{ tris, type: 'flat' | 'hole' | 'round', area, n, c, axis, r }]
export function patches(mesh, face = null, N = triNormals(mesh), nb = adjacency(mesh).nb, angle = 24) {
  const n = mesh.tri.length / 3, P = mesh.pos, T = mesh.tri, out = []; let raw;
  if (face) { const m = new Map(); for (let t = 0; t < n; t++) { const k = face[t] >= 0 ? face[t] : 'x' + t; if (!m.has(k)) m.set(k, []); m.get(k).push(t); } raw = [...m.values()]; } else raw = segments(mesh, N, nb, angle);
  for (const tris of raw) {
    let A = 0; const s = [0, 0, 0], c = [0, 0, 0], M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const t of tris) { const a = N.area[t], v = [N.normal[3 * t], N.normal[3 * t + 1], N.normal[3 * t + 2]]; A += a; for (let i = 0; i < 3; i++) { s[i] += a * v[i]; c[i] += a * (P[3 * T[3 * t] + i] + P[3 * T[3 * t + 1] + i] + P[3 * T[3 * t + 2] + i]) / 3; for (let j = 0; j < 3; j++) M[i][j] += a * v[i] * v[j]; } }
    if (!(A > 0)) continue; const len = Math.hypot(...s), q = { tris, area: A, c: c.map(v => v / A), n: len > 1e-9 ? s.map(v => v / len) : [0, 0, 1], type: len > 0.985 * A ? 'flat' : 'round' };
    if (q.type === 'round' && len < 0.75 * A) { // cylinder? every normal square to one axis, every vertex at one radius
      const { v: ax, l } = smallestAxis(M); q.axis = ax; if (l < 0.004 * A) {
        const u = Math.abs(ax[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], e1 = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]], l1 = Math.hypot(...e1), a = e1.map(x => x / l1), b = [ax[1] * a[2] - ax[2] * a[1], ax[2] * a[0] - ax[0] * a[2], ax[0] * a[1] - ax[1] * a[0]];
        let S = [0, 0, 0, 0, 0, 0, 0, 0], m = 0; const pts = []; for (const t of tris) for (let k = 0; k < 3; k++) { const p = 3 * T[3 * t + k], w = [P[p], P[p + 1], P[p + 2]], x = dot(w, a), y = dot(w, b); pts.push([x, y, dot(w, ax)]); const z = x * x + y * y; S = [S[0] + x, S[1] + y, S[2] + x * x, S[3] + y * y, S[4] + x * y, S[5] + x * z, S[6] + y * z, S[7] + z]; m++; }
        const [sx, sy, sxx, syy, sxy, sxz, syz, sz] = S, C1 = m * sxx - sx * sx, D1 = m * sxy - sx * sy, E1 = m * sxz - sx * sz, G1 = m * syy - sy * sy, H1 = m * syz - sy * sz, det = 2 * (C1 * G1 - D1 * D1), cx = (E1 * G1 - H1 * D1) / det, cy = (C1 * H1 - D1 * E1) / det;
        if (Number.isFinite(cx)) { const R = pts.map(p => Math.hypot(p[0] - cx, p[1] - cy)), r = R.reduce((x, y) => x + y, 0) / m, dev = Math.max(...R.slice(0, 5000).map(x => Math.abs(x - r))); if (dev < 0.03 * r + 0.02) { let inw = 0, z0 = 1e9, z1 = -1e9; for (const t of tris) { const p = 3 * T[3 * t], w = [P[p], P[p + 1], P[p + 2]], d = [dot(w, a) - cx, dot(w, b) - cy]; inw += (d[0] * dot(a, N.normal.slice(3 * t, 3 * t + 3)) + d[1] * dot(b, N.normal.slice(3 * t, 3 * t + 3))) * N.area[t]; } for (const p of pts) { z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); } q.r = r; q.len = z1 - z0; q.at = [0, 1, 2].map(i => cx * a[i] + cy * b[i] + (z0 + z1) / 2 * ax[i]); q.sweep = A / (2 * Math.PI * r * q.len); if (inw < 0) q.type = 'hole'; } }
      }
    }
    out.push(q);
  }
  // half cylinders of the same hole (common in STEP files) become one hole
  for (let i = 0; i < out.length; i++) for (let j = out.length - 1; j > i; j--) { const p = out[i], q = out[j]; if (p.type !== 'hole' || q.type !== 'hole' || Math.abs(p.r - q.r) > 0.02 * p.r + 0.01 || Math.abs(dot(p.axis, q.axis)) < 0.999) continue; const d = p.at.map((v, k) => v - q.at[k]), h = dot(d, p.axis); if (Math.hypot(...d.map((v, k) => v - h * p.axis[k])) > 0.05 * p.r + 0.02 || Math.abs(h) > (p.len + q.len) / 2 + 0.05) continue; p.tris = p.tris.concat(q.tris); p.area += q.area; p.sweep += q.sweep; out.splice(j, 1); }
  for (const q of out) if (q.type === 'hole' && !(q.sweep > 0.8)) q.type = 'round';
  return out;
}

// Suggestions for a first tap: groups of equal holes, and the large flat faces, named by where they look
export function suggest(mesh, list) {
  const b = bounds(mesh), holes = list.filter(q => q.type === 'hole' && q.r < 0.3 * Math.max(...b.size)), G = []; for (const h of holes) { const g = G.find(q => Math.abs(q[0].r - h.r) < 0.02 * h.r + 0.02 && Math.abs(dot(q[0].axis, h.axis)) > 0.99); if (g) g.push(h); else G.push([h]); }
  const flat = list.filter(q => q.type === 'flat').sort((p, q) => q.area - p.area).slice(0, 6), side = n => { const i = [0, 1, 2].sort((a, c) => Math.abs(n[c]) - Math.abs(n[a]))[0]; return Math.abs(n[i]) > 0.9 ? ['left', 'right', 'front', 'back', 'bottom', 'top'][2 * i + (n[i] > 0 ? 1 : 0)] : 'slanted'; };
  return { holes: G.map(g => ({ kind: 'holes', count: g.length, d: 2 * g[0].r, tris: g.flatMap(h => h.tris), items: g })), faces: flat.map(q => ({ kind: 'face', side: side(q.n), area: q.area, tris: q.tris, items: [q] })) };
}
