// Load cases solved side by side. Every helper thread keeps its own copy of the solver; the thread that computes a run hands
// out one equation system to each and takes one itself. Without helpers (old browsers, a single core) everything is
// solved here, one after the other, with the same results.
const node = typeof process !== 'undefined' && !!process.versions?.node;
let crew = null; // one run at a time per thread

export class Crew {
  constructor(n) { this.team = []; for (let i = 0; i < n; i++) this.open().catch(() => {}); }
  async open() {
    const url = new URL('./solve-worker.js', import.meta.url), h = { ready: false, fem: 0, tables: 0, elements: 0, jobs: new Map(), k: 0 }, hear = m => { if (m.ready) { h.ready = true; return; } const j = h.jobs.get(m.k); h.jobs.delete(m.k); if (m.error) j?.[1](new Error(m.error)); else j?.[0](m); }, lost = e => { h.dead = true; for (const j of h.jobs.values()) j[1](e); h.jobs.clear(); };
    if (node) { const { Worker } = await import('node:worker_threads'); if (this.over) return; h.w = new Worker(url); h.w.unref(); h.w.on('message', hear); h.w.on('error', lost); }
    else { h.w = new Worker(url, { type: 'module' }); h.w.onmessage = ({ data }) => hear(data); h.w.onerror = e => { e.preventDefault?.(); lost(new Error(e.message || 'helper')); }; } this.team.push(h);
  }
  get free() { return this.team.filter(h => h.ready && !h.dead); }
  end() { this.over = true; for (const h of this.team) h.w.terminate(); this.team = []; if (crew === this) crew = null; }
  ask(h, fem, b, x, tol, maxit) {
    const m = { k: ++h.k, b, x, tol, maxit }, move = [x.buffer]; if (h.fem !== fem.id) { m.grid = fem.grid; h.fem = fem.id; h.tables = h.elements = 0; } if (h.tables !== fem.tables) { m.tables = fem.K; m.fix = fem.fix; h.tables = fem.tables; } if (h.elements !== fem.version) { m.elements = fem.elements; h.elements = fem.version; }
    return new Promise((ok, no) => { h.jobs.set(m.k, [ok, no]); h.w.postMessage(m, move); });
  }
}
export function hire(cases, cores = (node && +process.env.WOLFF_CORES) || globalThis.navigator?.hardwareConcurrency || 2, memory = globalThis.navigator?.deviceMemory || 8) {
  crew?.end(); const n = Math.min(cases - 1, cores - 1, memory <= 4 ? 1 : 3); return crew = n > 0 && (node || typeof Worker !== 'undefined') ? new Crew(n) : null;
}
export const dismiss = () => crew?.end();

// A round of equation systems with the same matrix: add(right side, start and result, tolerance, limit), then await done().
// The right side may be overwritten as soon as add() returns
export class Round {
  constructor(fem, n) { this.fem = fem; this.n = n; this.i = 0; this.own = []; this.away = []; this.team = crew?.free || []; this.its = 0; fem.res = 0; }
  add(pb, px, tol, maxit) {
    const { fem, team } = this, i = this.i++, h = i < this.n - 1 ? team[i % (team.length + 1)] : null; if (!h) { if (team.length && i < this.n - 1) { this.own.push([fem.f64(pb).slice(), px, tol, maxit]); return; } this.its += fem.solve(pb, px, tol, maxit); fem.res = Math.max(fem.res, fem.x.last_residual()); return; }
    const b = fem.f64(pb).slice(), x = fem.f64(px).slice(); this.away.push(crew.ask(h, fem, b, x, tol, maxit).then(m => { fem.f64(px).set(m.x); this.its += m.its; fem.res = Math.max(fem.res, m.res); }).catch(() => { this.own.push([b, px, tol, maxit]); }));
  }
  async done() {
    const { fem } = this, run = () => { while (this.own.length) { const [b, px, tol, maxit] = this.own.pop(), mark = fem.x.heap_mark(), p = fem.vec(); fem.f64(p).set(b); this.its += fem.solve(p, px, tol, maxit); fem.res = Math.max(fem.res, fem.x.last_residual()); fem.x.heap_release(mark); } };
    run(); if (this.away.length) { await Promise.all(this.away); run(); } return this.its;
  }
}
