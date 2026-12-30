// A helper thread: holds a copy of the solver and answers one equation system at a time. See crew.js
import { Fem } from './fem.js';

const port = typeof self === 'undefined' ? (await import('node:worker_threads')).parentPort : null, say = (m, t) => port ? port.postMessage(m, t) : self.postMessage(m, t);
let fem = null, queue = Promise.resolve();
const handle = async m => {
  if (m.grid) { fem = await Fem.create(); fem.setup(...m.grid); fem.pb = fem.vec(); fem.px = fem.vec(); } if (m.tables) { fem.setTables(m.tables); fem.setFixed(m.fix); } if (m.elements) { fem.setElements(...m.elements); fem.assemble(); }
  fem.f64(fem.pb).set(m.b); fem.f64(fem.px).set(m.x); const its = fem.solve(fem.pb, fem.px, m.tol, m.maxit); m.x.set(fem.f64(fem.px)); say({ k: m.k, x: m.x, its, res: fem.x.last_residual() }, [m.x.buffer]);
};
const take = m => { queue = queue.then(() => handle(m)).catch(e => { fem = null; say({ k: m.k, error: String(e?.message || e) }); }); };
if (port) port.on('message', take); else self.onmessage = ({ data }) => take(data); say({ ready: true });
