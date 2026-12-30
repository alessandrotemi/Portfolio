// A shape that keeps changing without ever jumping. The optimiser sends its density every few tenths of a second; what is on
// screen glides from one to the next, with normals taken from the field. The drawing happens in a thread of its own, so the
// page only has to show it and the camera keeps moving evenly.
import { Geo } from './finish.js';

// on the page: asks for the next shape as soon as the last one is on screen
export class Flow {
  constructor() { this.age = 0; this.sent = 0; this.wait = 0; this.old = []; this.time = 0; }
  thread() { if (this.w) return this.w; const w = this.w = new Worker(new URL('./flow-worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data: m }) => { this.busy = false; if (m.age !== this.age) return; if (m.type === 'ready') { this.ready?.(); return; } this.moving = this.film ? m.t !== this.moment : m.moving || m.n < this.sent; if (m.pos) this.next = m; }; w.onerror = e => { console.warn('live shape', e.message); this.busy = false; this.moving = false; }; return w; }
  stop() { this.age++; this.sent = 0; this.moving = false; this.next = null; this.film = false; }
  end() { this.stop(); this.w?.terminate(); this.w = null; this.busy = false; }
  // F: { f, nx, ny, nz, h, org }, positive inside
  to(F) { if (this.film) this.stop(); this.thread().postMessage({ type: 'to', age: this.age, F }, [F.f.buffer]); this.sent++; this.moving = true; }
  // the recorded scene; at(t) asks for its shape at moment t
  open() { this.stop(); this.film = true; return new Promise(ok => { this.ready = ok; this.thread().postMessage({ type: 'open', age: this.age }); }); }
  at(t) { this.moment = t; this.moving = true; }
  // called on every frame; returns a new shape when there is one
  step(dt) {
    this.time += dt; const m = this.next; this.next = null; if (m) this.wait = Math.min(0.12, 0.5 * m.cost); this.wait -= dt;
    if (this.moving && !this.busy && this.w && this.wait <= 0) { this.busy = true; this.w.postMessage({ type: 'step', age: this.age, dt: Math.min(0.25, this.time), t: this.film ? this.moment : undefined, back: this.old }, this.old); this.old = []; this.time = 0; }
    if (m) this.old.push(m.pos.buffer, m.nor.buffer, m.tri.buffer); return m;
  }
}
// in the thread: the state between two densities
export class Glide {
  constructor(geo) { this.geo = geo; this.now = null; this.goal = null; this.calm = 0.3; }
  to(F) {
    const G = this.now; if (G && (G.nx !== F.nx || G.ny !== F.ny || G.nz !== F.nz || G.h !== F.h)) this.now = { ...F, f: onto(G, F) }; else if (!G) this.now = { ...F, f: F.f.slice() }; this.goal = F.f; this.moving = true; this.fresh = true;
  }
  step(dt) { // the surface of this moment, or null when nothing moved
    if (!this.now || !this.moving) return null; const { f, nx, ny, nz, h, org } = this.now, g = this.goal, k = 1 - Math.exp(-dt / this.calm); let far = 0; for (let i = 0; i < f.length; i++) { const d = g[i] - f[i]; f[i] += k * d; const a = d < 0 ? -d : d; if (a > far) far = a; }
    if (far < 0.006 && !this.fresh) this.moving = false; this.fresh = false; return surface(this.geo, f, [nx, ny, nz], h, org);
  }
}
export function surface(geo, f, dim, h, org) { const m0 = geo.x.mark(); try { const p = geo.put(Float32Array, f), m = geo.iso(p, dim, h, org); if (!m.nt) return null; const n = geo.normals(p, dim, h, org, m, 0.8); return geo.take(m, n); } finally { geo.x.release(m0); } }
// one field read on the grid of another
function onto(A, B) {
  const o = new Float32Array(B.nx * B.ny * B.nz), X = A.nx * A.ny, n = [A.nx, A.ny, A.nz], ax = [0, 1, 2].map(a => Array.from({ length: [B.nx, B.ny, B.nz][a] }, (_, i) => { const u = Math.min(n[a] - 1.001, Math.max(0, (B.org[a] + i * B.h - A.org[a]) / A.h)), c = Math.floor(u); return [c, u - c]; }));
  for (let k = 0, g = 0; k < B.nz; k++) { const [c, z] = ax[2][k]; for (let j = 0; j < B.ny; j++) { const [b, y] = ax[1][j]; for (let i = 0; i < B.nx; i++, g++) { const [a, x] = ax[0][i], q = a + A.nx * b + X * c, f = A.f, l = e => f[e] + x * (f[e + 1] - f[e]), m = e => l(e) + y * (l(e + A.nx) - l(e)), u = m(q); o[g] = u + z * (m(q + X) - u); } } } return o;
}
