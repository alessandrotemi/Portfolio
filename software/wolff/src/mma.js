// Method of moving asymptotes (Svanberg 1987) for one objective and one constraint g <= 0, variables in [0, 1].
// The dual has a single multiplier, found by bisection, so a step costs a few passes over the variables.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export class Mma {
  reset() { this.x1 = this.x2 = this.L = this.U = null; }
  save() { return { x1: this.x1, x2: this.x2, L: this.L?.slice(), U: this.U?.slice() }; }
  load(s) { Object.assign(this, { x1: s.x1, x2: s.x2, L: s.L?.slice(), U: s.U?.slice() }); }
  step(x, d0, g, d1, move) { // updates x in place
    const n = x.length, first = !this.x2, L = this.L ||= new Float32Array(n), U = this.U ||= new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (first) { L[i] = x[i] - 0.4; U[i] = x[i] + 0.4; continue; }
      const s = (x[i] - this.x1[i]) * (this.x1[i] - this.x2[i]), k = s > 0 ? 1.2 : s < 0 ? 0.7 : 1;
      L[i] = clamp(x[i] - k * (this.x1[i] - L[i]), x[i] - 10, x[i] - 0.02); U[i] = clamp(x[i] + k * (U[i] - this.x1[i]), x[i] + 0.02, x[i] + 10);
    }
    this.x2 = this.x1; this.x1 = x.slice();
    let m0 = 0, m1 = 0; for (let i = 0; i < n; i++) { m0 = Math.max(m0, Math.abs(d0[i])); m1 = Math.max(m1, Math.abs(d1[i])); }
    const s0 = 1 / (m0 || 1), s1 = 1 / (m1 || 1), F = () => new Float32Array(n), p0 = F(), q0 = F(), p1 = F(), q1 = F(), a = F(), b = F(); let r = -g * s1;
    for (let i = 0; i < n; i++) {
      const u = U[i] - x[i], l = x[i] - L[i], f = d0[i] * s0, c = d1[i] * s1, u2 = u * u, l2 = l * l;
      a[i] = Math.max(0, x[i] - move, L[i] + 0.1 * l); b[i] = Math.min(1, x[i] + move, U[i] - 0.1 * u);
      p0[i] = u2 * (1.001 * Math.max(f, 0) + 0.001 * Math.max(-f, 0) + 1e-5); q0[i] = l2 * (0.001 * Math.max(f, 0) + 1.001 * Math.max(-f, 0) + 1e-5);
      p1[i] = u2 * (1.001 * Math.max(c, 0) + 0.001 * Math.max(-c, 0) + 1e-7); q1[i] = l2 * (0.001 * Math.max(c, 0) + 1.001 * Math.max(-c, 0) + 1e-7);
      r += p1[i] / u + q1[i] / l;
    }
    const at = (lam, out) => {
      let s = 0;
      for (let i = 0; i < n; i++) { const P = Math.sqrt(p0[i] + lam * p1[i]), Q = Math.sqrt(q0[i] + lam * q1[i]), v = clamp((P * L[i] + Q * U[i]) / (P + Q), a[i], b[i]); if (out) out[i] = v; else s += p1[i] / (U[i] - v) + q1[i] / (v - L[i]); }
      return s - r;
    };
    let lo = 1e-9, hi = 1e9;
    if (at(lo) <= 0) hi = lo; else for (let k = 0; k < 60 && hi / lo > 1.0005; k++) { const m = Math.sqrt(lo * hi); if (at(m) > 0) lo = m; else hi = m; }
    at(hi, x);
  }
}
// Runs steps inside a trust region: a step that breaks the constraint is undone and tried again, shorter.
// o.get / o.set: read and restore the caller's variables; o.step(move): one step, returns { g, ... }.
export class Guard {
  constructor(o, move = 0.04, max = 0.08) { this.o = o; this.move = move; this.max = max; }
  async next() {
    const before = this.o.get(), info = await this.o.step(this.move), was = this.last;
    if (was && info.g > Math.max(0.12, was.g + 0.08) && this.good && this.move > 0.003) { this.o.set(this.good); this.move *= 0.4; this.last = null; return { ...info, back: true }; }
    this.good = before; this.last = info; this.move = Math.min(this.max, this.move * 1.15); return info;
  }
}
