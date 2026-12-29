// Turns the example descriptions (patch selectors) into triangle lists.
import { triNormals } from './geometry.js';
export function selectTris(mesh, sel) {
  const { normal } = triNormals(mesh), out = [], p = mesh.pos, T = mesh.tri, far = (n, c) => n[0] * c[0] + n[1] * c[1] + n[2] * c[2]; let top = -1e9; if (sel.normal) for (let i = 0; i < p.length; i += 3) top = Math.max(top, far(sel.normal, [p[i], p[i + 1], p[i + 2]]));
  for (let t = 0; t < T.length / 3; t++) {
    const n = [normal[3 * t], normal[3 * t + 1], normal[3 * t + 2]], c = [0, 1, 2].map(a => (p[3 * T[3 * t] + a] + p[3 * T[3 * t + 1] + a] + p[3 * T[3 * t + 2] + a]) / 3);
    if (sel.normal && n[0] * sel.normal[0] + n[1] * sel.normal[1] + n[2] * sel.normal[2] > 0.995 && far(sel.normal, c) > top - 0.5) out.push(t);
    if (sel.near && Math.abs(n[2]) < 0.1 && Math.hypot(c[0] - sel.near[0], c[1] - sel.near[1]) < sel.radius && (sel.below === undefined || c[1] < sel.below)) out.push(t);
  }
  return out;
}
