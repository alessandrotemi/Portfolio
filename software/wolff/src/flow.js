// A shape that keeps changing without ever jumping. The optimiser sends its density every few tenths of a second; what is on
// screen glides from one to the next and its surface is drawn again on every frame, with normals taken from the field.
import { Geo } from './finish.js';

export class Flow {
  constructor() { Geo.create().then(g => { this.geo = g; }); this.now = null; this.goal = null; this.calm = 0.3; }
  stop() { this.now = this.goal = null; }
  // F: { f, nx, ny, nz, h, org }, positive inside
  to(F) {
    const G = this.now; if (G && (G.nx !== F.nx || G.ny !== F.ny || G.nz !== F.nz || G.h !== F.h)) this.now = { ...F, f: onto(G, F) }; else if (!G) this.now = { ...F, f: F.f.slice() }; this.goal = F.f; this.moving = true; this.fresh = true;
  }
  step(dt) { // the surface of this moment, or null when nothing moved
    if (!this.geo || !this.now || !this.moving) return null; const { f, nx, ny, nz, h, org } = this.now, g = this.goal, k = 1 - Math.exp(-dt / this.calm); let far = 0; for (let i = 0; i < f.length; i++) { const d = g[i] - f[i]; f[i] += k * d; const a = d < 0 ? -d : d; if (a > far) far = a; }
    if (far < 0.006 && !this.fresh) this.moving = false; this.fresh = false; return surface(this.geo, f, [nx, ny, nz], h, org);
  }
}
export function surface(geo, f, dim, h, org) { const m0 = geo.x.mark(); try { const p = geo.put(Float32Array, f), m = geo.iso(p, dim, h, org); if (!m.nt) return null; const n = geo.normals(p, dim, h, org, m, 0.8); return geo.take(m, n); } finally { geo.x.release(m0); } }
// one field read on the grid of another
function onto(A, B) {
  const o = new Float32Array(B.nx * B.ny * B.nz), X = A.nx * A.ny, n = [A.nx, A.ny, A.nz], ax = [0, 1, 2].map(a => Array.from({ length: [B.nx, B.ny, B.nz][a] }, (_, i) => { const u = Math.min(n[a] - 1.001, Math.max(0, (B.org[a] + i * B.h - A.org[a]) / A.h)), c = Math.floor(u); return [c, u - c]; }));
  for (let k = 0, g = 0; k < B.nz; k++) { const [c, z] = ax[2][k]; for (let j = 0; j < B.ny; j++) { const [b, y] = ax[1][j]; for (let i = 0; i < B.nx; i++, g++) { const [a, x] = ax[0][i], q = a + A.nx * b + X * c, f = A.f, l = e => f[e] + x * (f[e + 1] - f[e]), m = e => l(e) + y * (l(e + A.nx) - l(e)), u = m(q); o[g] = u + z * (m(q + X) - u); } } } return o;
}
