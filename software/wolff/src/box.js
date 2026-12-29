// One file with a heading and plain arrays, compressed: how finished designs are kept.
import { gzipSync, gunzipSync, strToU8, strFromU8 } from '../vendor/fflate.js';
const TYPES = { Float32Array, Float64Array, Uint32Array, Int32Array, Uint16Array, Int16Array, Uint8Array, Int8Array };
export function box(head, arrays = {}, level = 6) {
  const list = Object.entries(arrays).filter(([, a]) => a).map(([k, a]) => [k, a.constructor.name, a.length]), h = strToU8(JSON.stringify({ head, list }, (k, v) => ArrayBuffer.isView(v) ? Array.from(v) : v)), pad = n => (n + 7) & ~7;
  const start = pad(8 + h.length); let n = start; for (const [k] of list) n += pad(arrays[k].byteLength); const o = new Uint8Array(n); new DataView(o.buffer).setUint32(0, 0x574c4631); new DataView(o.buffer).setUint32(4, h.length); o.set(h, 8);
  let at = start; for (const [k] of list) { const a = arrays[k]; o.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at); at += pad(a.byteLength); } return gzipSync(o, { level });
}
export function unbox(bytes) {
  const o = gunzipSync(bytes), v = new DataView(o.buffer, o.byteOffset, o.byteLength); if (v.getUint32(0) !== 0x574c4631) throw new Error('unreadable'); const n = v.getUint32(4), { head, list } = JSON.parse(strFromU8(o.subarray(8, 8 + n))), arrays = {}; let at = (8 + n + 7) & ~7;
  for (const [k, T, len] of list) { const b = len * TYPES[T].BYTES_PER_ELEMENT; arrays[k] = new TYPES[T](o.slice(at, at + b).buffer); at += (b + 7) & ~7; } return { head, arrays };
}
