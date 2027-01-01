// Several simulations of the same part. Each one computes in its own thread, as many at a time as the machine can take,
// and stays there for the exports; versions made by editing a surface share the thread of the run they come from.
const cores = globalThis.navigator?.hardwareConcurrency || 4, memory = globalThis.navigator?.deviceMemory || 8;
export const LANES = memory <= 4 ? 1 : Math.max(1, Math.min(3, Math.floor(cores / 2) - 1));

export class Runs {
  // on: { change(run), live(run, message), done(run), drawn(run), error(run, message) }. drawn: its lines to print are there
  constructor(on) { this.list = []; this.on = on; this.n = 0; this.asks = new Map(); this.k = 0; }
  get(id) { return this.list.find(r => r.id === id) || null; }
  get working() { return this.list.filter(r => r.state === 'work' || r.state === 'wait'); }
  // info: { name, p, job, ... } shown by the page. from: { run, finish } when only the surface changed
  add(info, from = null) { const r = { id: ++this.n, state: 'wait', live: { stage: 'prepare' }, trace: [], ...info, from }; this.list.push(r); this.pump(); return r; }
  pump() {
    let n = this.list.filter(r => r.state === 'work').length; for (const r of this.list) { if (n >= LANES) break; if (r.state !== 'wait' || (r.from && (!r.from.run.worker || r.from.run.worker.busy))) continue; n++; r.state = 'work'; r.t0 = Date.now();
      if (r.from) { r.worker = r.from.run.worker; r.worker.busy = r.id; r.worker.postMessage({ type: 'refine', id: r.id, from: r.from.run.id, finish: r.from.finish, job: { p: r.job.p } }); } else { r.worker = this.thread(); r.worker.busy = r.id; r.worker.postMessage({ type: 'run', id: r.id, job: r.job }); } this.on.change?.(r); }
  }
  thread() {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    w.onerror = e => { const r = this.get(w.busy); w.busy = 0; if (r) this.fail(r, { code: 'any', data: { m: e.message || 'worker' } }); };
    w.onmessage = ({ data: m }) => {
      if (m.ask) { const a = this.asks.get(m.ask); this.asks.delete(m.ask); return m.type === 'error' ? a?.[1](m) : a?.[0](m); }
      const r = this.get(m.id); if (!r) return; if (m.type === 'done') { w.busy = m.result.later ? r.id : 0; Object.assign(r, { state: 'done', result: m.result, path: m.path, body: m.body, seed: m.seed, job: null }); if (m.result.later) { r.waking = new Promise((ok, no) => { r.up = [ok, no]; }); r.waking.catch(() => {}); } this.on.done?.(r); this.pump(); }
      else if (m.type === 'views') { r.result = { ...r.result, fields: m.result.fields, paths: m.result.paths }; r.body = m.body; r.seen?.[0](r); } else if (m.type === 'awake') { w.busy = 0; if (m.path) r.path = m.path; if (m.print && !r.result.print) { const { later, ...result } = r.result; r.result = { ...result, print: m.print }; this.on.drawn?.(r); } r.up?.[0](r); this.pump(); } else if (m.type === 'progress' && m.stage === 'open') { r.opening = m.f; this.on.opening?.(r); }
      else if (m.type === 'error') { w.busy = 0; if (r.up && r.state === 'done') { r.up[1](m); r.seen?.[1](m); r.waking = null; } else this.fail(r, m); } else this.on.live?.(r, m);
    }; return w;
  }
  fail(r, m) { if (m.code === 'stopped') return; r.state = 'fail'; this.on.error?.(r, m); this.pump(); }
  // a version that was saved: its numbers are there at once, everything else when somebody looks at it
  restore(info) { const r = { id: ++this.n, state: 'done', live: { stage: 'prepare' }, trace: [], from: null, ...info }; this.list.push(r); return r; }
  // brings a saved version back into a thread. views: what the 3D views show is missing too; resolves as soon as that is there.
  // r.waking resolves when files and edits are possible as well
  wake(r, seed, views) {
    if (!r.waking) { const pair = k => new Promise((ok, no) => { r[k] = [ok, no]; }); r.sight = views ? pair('seen') : Promise.resolve(r); r.waking = pair('up'); r.waking.catch(() => {}); r.sight.catch(() => {}); r.worker = this.thread(); r.worker.busy = r.id; r.worker.postMessage({ type: 'revive', id: r.id, seed, views }); }
    return r.sight;
  }
  // only what is needed to look at it: the thread ends afterwards
  peek(r, seed) { return r.peeking ||= new Promise((ok, no) => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), end = f => { w.terminate(); r.peeking = null; f(); }; w.onerror = e => end(() => no(e)); w.onmessage = ({ data: m }) => { if (m.type === 'views') { r.result = { ...r.result, fields: m.result.fields, paths: m.result.paths }; r.body = m.body; end(() => ok(r)); } else if (m.type === 'error') end(() => no(m)); else if (m.type === 'progress') { r.opening = m.f; this.on.opening?.(r); } }; w.postMessage({ type: 'revive', id: r.id, seed, views: true, path: false }); }); }
  // a question to the thread of a run, answered once
  async ask(run, m, move = []) { await run.waking; return new Promise((ok, no) => { const ask = ++this.k; this.asks.set(ask, [ok, no]); run.worker.postMessage({ id: run.id, ...m, ask }, move); }); }
  drop(r) {
    const i = this.list.indexOf(r); if (i < 0) return; this.list.splice(i, 1); const w = r.worker; if (w) { if (w.busy === r.id) w.busy = 0; if (this.list.some(q => q.worker === w)) { if (r.state === 'work') w.postMessage({ type: 'stop' }); w.postMessage({ type: 'drop', id: r.id }); } else w.terminate(); }
    for (const q of this.list.filter(q => q.from?.run === r && q.state === 'wait')) this.drop(q); this.pump();
  }
  clear() { for (const w of new Set(this.list.map(r => r.worker).filter(Boolean))) w.terminate(); this.list = []; this.asks.clear(); }
}
