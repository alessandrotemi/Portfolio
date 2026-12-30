// The thread that draws the moving shape. See flow.js
import { Geo } from './finish.js';
import { Glide } from './flow.js';
import { film } from './demo.js';

const start = Geo.create(), spare = []; let geo = null, glide = null, scene = null, age = -1, last = null, n = 0, queue = Promise.resolve();
// arrays that came back from the page are filled again instead of being thrown away
const fill = a => { const i = spare.findIndex(b => b.byteLength >= a.byteLength && b.byteLength < 3 * a.byteLength + 65536), b = i < 0 ? new ArrayBuffer(Math.ceil(a.byteLength * 1.25 / 4) * 4) : spare.splice(i, 1)[0], o = new a.constructor(b, 0, a.length); o.set(a); return o; };
const handle = async m => {
  geo ||= await start; if (m.age < age) return; if (m.age > age) { age = m.age; glide = null; scene = null; last = null; n = 0; }
  if (m.type === 'to') { (glide ||= new Glide(geo)).to(m.F); n++; return; }
  if (m.type === 'open') { scene = await film(geo); postMessage({ type: 'ready', age }); return; }
  for (const b of m.back || []) if (spare.length < 6) spare.push(b); const t0 = performance.now(); let q = null, moving = false;
  if (scene && m.t !== undefined) { if (m.t !== last) { q = scene(m.t); last = m.t; } } else if (glide) { q = glide.step(m.dt); moving = glide.moving; }
  if (!q) return postMessage({ type: 'skin', age, moving, n, t: m.t }); const o = { type: 'skin', age, moving, n, t: m.t, pos: fill(q.pos), nor: fill(q.nor), tri: fill(q.tri), cost: (performance.now() - t0) / 1000 }; postMessage(o, [o.pos.buffer, o.nor.buffer, o.tri.buffer]);
};
onmessage = ({ data }) => { queue = queue.then(() => handle(data)).catch(e => { console.warn('live shape', e); postMessage({ type: 'skin', age, moving: false, n, t: data.t }); }); };
