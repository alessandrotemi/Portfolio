// Faces, holes and what a person chose on them.
import { triNormals, adjacency } from './geometry.js';
import { patches, suggest } from './features.js';
import { num } from './chart.js';
import { t } from './i18n.js';

const flags = g => { g.of = new Int32Array(g.mesh.tri.length / 3).fill(-1); g.list.forEach((q, i) => { for (const f of q.tris) g.of[f] = i; }); g.tips = suggest(g.mesh, g.list); return g; };
// everything known about the surface of a part: normals, neighbours, its faces and holes, and a few to suggest
export function survey(mesh, face, angle) { const N = triNormals(mesh), adj = adjacency(mesh); return flags({ mesh, angle, N, adj, list: patches(mesh, face, N, adj.nb, angle) }); }
export function select(items) { // patches -> one selection
  const tris = items.flatMap(q => q.tris), A = items.reduce((s, q) => s + q.area, 0), c = [0, 1, 2].map(k => items.reduce((s, q) => s + q.c[k] * q.area, 0) / A), h = items.every(q => q.type === 'hole'), flat = items.length === 1 && items[0].type === 'flat', ax = items.find(q => q.axis)?.axis; return { tris, area: A, c, n: items[0].n, flat, holes: h ? items.length : 0, d: h ? 2 * items[0].r : 0, axis: ax ? [...ax] : items[0].n, items };
}
// Triangles as a selection a person could have made. If they are only a piece of a larger surface, that piece becomes a surface of its own
export function claim(g, tris) {
  const got = new Map(); let A = 0; for (const f of tris) { got.set(g.of[f], (got.get(g.of[f]) || 0) + g.N.area[f]); A += g.N.area[f]; } const full = [...got].filter(([i, a]) => a > 0.9 * g.list[i].area).map(([i]) => i), sum = full.reduce((s, i) => s + g.list[i].area, 0);
  if (Math.abs(sum - A) < 0.08 * A) return select(full.map(i => g.list[i])); const id = Int32Array.from(g.of), n = g.list.length; for (const f of tris) id[f] = n; g.list = patches(g.mesh, id, g.N, g.adj.nb, g.angle); flags(g); return select([g.list[g.of[tris[0]]]]);
}
export function sideName(n) { const i = [0, 1, 2].sort((a, c) => Math.abs(n[c]) - Math.abs(n[a]))[0]; return Math.abs(n[i]) > 0.9 ? t('side_' + ['left', 'right', 'front', 'back', 'bottom', 'top'][2 * i + (n[i] > 0 ? 1 : 0)]) : t('side_slanted'); }
const label = q => q.type === 'hole' ? t('holes1', { d: num(2 * q.r) }) : q.type === 'flat' ? sideName(q.n) : t('round');
export const nameOf = s => s.holes ? (s.holes > 1 ? t('holesN', { n: s.holes, d: num(s.d) }) : t('holes1', { d: num(s.d) })) : s.items.length > 1 ? t('surface') : label(s.items[0]);
