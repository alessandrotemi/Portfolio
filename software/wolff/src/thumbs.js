// Pattern previews drawn by the real generators, sparse on the left and dense on the right.
import { makePattern, beadSpacing } from './toolpath.js';
import { clipLines, box, length } from './poly.js';
import { STRUTS } from './solidify.js';
const INK = '#d8d5cd';
export function thumb(canvas, key) {
  const W = 56, H = 35, w = beadSpacing(.6, .2), dpr = Math.min(2, devicePixelRatio || 1), cw = canvas.clientWidth || 170, s = cw * dpr / W; canvas.width = cw * dpr; canvas.height = canvas.width * H / W; const c = canvas.getContext('2d'); c.strokeStyle = INK; c.lineJoin = c.lineCap = 'round';
  if (STRUTS[key]) { // three cells in isometric view, struts thicker to the right
    const P = (x, y, z) => [(0.5 + (x - y) * 0.866 / 4.6) * canvas.width, (0.68 - ((x + y) * 0.5 / 4.6 * -1 + z / 4.6 * 1.0 + 0.06) * 0.9) * canvas.height * 1.35], q = [];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (const [a, b] of STRUTS[key]) q.push([[a[0] + i, a[1] + j, a[2]], [b[0] + i, b[1] + j, b[2]]]);
    q.sort((a, b) => (b[0][0] + b[0][1] - b[0][2]) - (a[0][0] + a[0][1] - a[0][2])).reverse(); for (const [a, b] of q) { const [x, y] = P(...a), [u, v] = P(...b); c.lineWidth = canvas.width / 34; c.strokeStyle = INK; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); c.lineWidth = canvas.width / 62; c.strokeStyle = INK; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); } return;
  }
  const D = { density: x => .10 + .34 * Math.max(0, Math.min(1, (x - 12) / 40)), angle: (x, y) => 0.75 * Math.sin((x / W - .15) * 2.4) + (y / H - .5) * .9, balance: () => .62, dirs: true }, R = [Float64Array.from([0, 0, W, 0, W, H, 0, H])], pat = makePattern(key, D, { bead: w, rmin: .1, rmax: .5, box3: [0, 0, 0, W, H, 8] }), L = [];
  const add = (z, i) => { const r = pat.layer(z, R, box(R), i); for (const q of r) { let p = q.p; if (q.closed) { const o = new Float64Array(p.length + 2); o.set(p); o[p.length] = p[0]; o[p.length + 1] = p[1]; p = o; } L.push(p); } };
  if (key === 'lines') { add(2, 0); add(2, 1); } else add(4.1, 0); c.lineWidth = .6 * s; for (const p of clipLines(L, R)) { if (length(p) < 1) continue; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i] * s, (H - p[i + 1]) * s); c.stroke(); }
}
