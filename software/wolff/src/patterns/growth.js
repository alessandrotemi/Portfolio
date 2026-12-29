// Differential growth infill: closed curves that lengthen until strands sit at a prescribed local spacing.
// Strands repel each other, edges split as they stretch, and the walls of the region contain them.
// Neighbouring strands are then pinched together at regular spots so that they fuse into a load-carrying net.

export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Growth {
  // env: { spacing(x,y) -> mm, wall(x,y,out) -> signed distance to the boundary (inside > 0), out = inward gradient }, period: periodic side or 0
  constructor(env, { width = 0.45, seed = 1, period = 0 } = {}) { this.env = env; this.w = width; this.R = rng(seed); this.L = period; this.curves = []; this.tick = 0; }

  seedCircle(x, y, r) { const n = Math.max(12, Math.round(2 * Math.PI * r / 0.8)), c = { x: [], y: [] }; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n, q = r * (1 + 0.12 * (this.R() - 0.5)); c.x.push(x + q * Math.cos(a)); c.y.push(y + q * Math.sin(a)); } this.curves.push(c); }

  wrap(d) { return this.L ? d - this.L * Math.round(d / this.L) : d; }

  flatten() {
    let n = 0; for (const c of this.curves) n += c.x.length;
    const X = new Float64Array(n), Y = new Float64Array(n), prev = new Int32Array(n), next = new Int32Array(n), id = new Int32Array(n), S = new Float64Array(n); let o = 0;
    this.curves.forEach((c, k) => { const m = c.x.length; for (let i = 0; i < m; i++) { X[o + i] = c.x[i]; Y[o + i] = c.y[i]; prev[o + i] = o + (i + m - 1) % m; next[o + i] = o + (i + 1) % m; id[o + i] = k; S[o + i] = this.env.spacing(c.x[i], c.y[i]); } o += m; });
    const arc = new Float64Array(n), len = []; o = 0;
    for (const c of this.curves) { const m = c.x.length; let l = 0; for (let i = 0; i < m; i++) { arc[o + i] = l; const j = o + (i + 1) % m; l += Math.hypot(this.wrap(X[j] - X[o + i]), this.wrap(Y[j] - Y[o + i])); } len.push(l); o += m; }
    return { n, X, Y, prev, next, id, S, arc, len };
  }
  hash(f, cell) {
    const L = this.L; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    if (L) { x0 = y0 = 0; x1 = y1 = L; } else for (let i = 0; i < f.n; i++) { x0 = Math.min(x0, f.X[i]); x1 = Math.max(x1, f.X[i]); y0 = Math.min(y0, f.Y[i]); y1 = Math.max(y1, f.Y[i]); }
    if (!f.n) x0 = y0 = x1 = y1 = 0; const nx = L ? Math.max(1, Math.floor(L / cell)) : Math.floor((x1 - x0) / cell) + 1, ny = L ? nx : Math.floor((y1 - y0) / cell) + 1, cs = L ? L / nx : cell;
    const head = new Int32Array(nx * ny).fill(-1), link = new Int32Array(f.n), M = (v, q) => ((v % q) + q) % q;
    const ix = v => L ? M(Math.floor(v / cs), nx) : Math.floor((v - x0) / cs), iy = v => L ? M(Math.floor(v / cs), ny) : Math.floor((v - y0) / cs);
    for (let i = 0; i < f.n; i++) { const c = ix(f.X[i]) + nx * iy(f.Y[i]); link[i] = head[c]; head[c] = i; }
    return { nx, ny, cs, head, link, ix, iy, M };
  }

  // One relaxation step. grow: 0..1 share of deficit filled. cap: max move from the anchor (layer below).
  step(grow, anchorCap = 0, from = 0) { // from: only strands with this index or higher move
    const f = this.flatten(), { n, X, Y, prev, next, S } = f, H = this.hash(f, 2), g = [0, 0], dx = new Float64Array(n), dy = new Float64Array(n), crowd = new Float32Array(n);
    const lx = new Float64Array(n), ly = new Float64Array(n);
    for (let i = 0; i < n; i++) { const p = prev[i], q = next[i]; lx[i] = this.wrap(X[p] - X[i]) + this.wrap(X[q] - X[i]); ly[i] = this.wrap(Y[p] - Y[i]) + this.wrap(Y[q] - Y[i]); }
    for (let i = 0; i < n; i++) {
      if (f.id[i] < from) continue;
      const R = S[i], rc = Math.min(Math.ceil(R / H.cs), this.L ? (H.nx - 1) >> 1 : 99), cx = H.ix(X[i]), cy = H.iy(Y[i]); let fx = 0, fy = 0;
      for (let b = -rc; b <= rc; b++) for (let a = -rc; a <= rc; a++) {
        let u = cx + a, v = cy + b; if (this.L) { u = H.M(u, H.nx); v = H.M(v, H.ny); } else if (u < 0 || v < 0 || u >= H.nx || v >= H.ny) continue;
        for (let j = H.head[u + H.nx * v]; j >= 0; j = H.link[j]) {
          if (j === i) continue;
          const ex = this.wrap(X[i] - X[j]), ey = this.wrap(Y[i] - Y[j]), q = ex * ex + ey * ey; if (q >= R * R) continue;
          const d = Math.sqrt(q) + 1e-9, t = this.near(f, i, j, R); if (t) continue;
          const m = (R - d) / R; fx += ex / d * m; fy += ey / d * m; crowd[i] += m;
        }
      }
      // buckling law: where there is room the strand is pushed away from its chord (it lengthens),
      // where it is crowded it relaxes; the fourth-order term keeps bends wide and smooth
      const p = prev[i], q = next[i], room = Math.max(0, 1 - 1.5 * crowd[i]), c = grow * room - 0.06 * (1 - room);
      let mx = fx * 0.11 * R - c * lx[i] - 0.07 * (lx[p] - 2 * lx[i] + lx[q]), my = fy * 0.11 * R - c * ly[i] - 0.07 * (ly[p] - 2 * ly[i] + ly[q]);
      const lim = 0.07 * R, l = Math.hypot(mx, my); if (l > lim) { mx *= lim / l; my *= lim / l; }
      if (this.env.wall) { const d = this.env.wall(X[i] + mx, Y[i] + my, g), min = this.w * 0.5; if (d < min) { const k = Math.min(min - d, 1.2); mx += g[0] * k; my += g[1] * k; } }
      dx[i] = mx; dy[i] = my;
    }
    let o = 0; this.total = 0;
    for (const c of this.curves) {
      const m = c.x.length;
      for (let i = 0; i < m; i++) {
        const k = o + i; let x = X[k] + dx[k], y = Y[k] + dy[k];
        if (anchorCap && c.ax) { const u = x - c.ax[i], v = y - c.ay[i], l = Math.hypot(u, v); if (l > anchorCap) { x = c.ax[i] + u * anchorCap / l; y = c.ay[i] + v * anchorCap / l; } }
        c.x[i] = x; c.y[i] = y;
      }
      o += m; this.total += f.len[f.id[o - 1]];
    }
    if (++this.tick % 4 === 0) this.resample(0.2, from);
    return this.total;
  }
  // true when j lies on the same strand, close enough along the curve to be a plain neighbour
  near(f, i, j, R) {
    if (f.id[i] !== f.id[j]) return false;
    const d = Math.abs(f.arc[i] - f.arc[j]); return Math.min(d, f.len[f.id[i]] - d) < 1.25 * R;
  }

  // even node spacing along every strand (about a fifth of the local spacing)
  resample(q = 0.2, from = 0) {
    for (const c of this.curves.slice(from)) {
      const m = c.x.length, nx = [], ny = [], ax = c.ax && [], ay = c.ay && []; let carry = 0;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m, ex = this.wrap(c.x[j] - c.x[i]), ey = this.wrap(c.y[j] - c.y[i]), l = Math.hypot(ex, ey), h = Math.min(1.2, Math.max(0.3, q * this.env.spacing(c.x[i], c.y[i])));
        let t = carry; for (; t < l; t += h) { const u = t / l; nx.push(c.x[i] + ex * u); ny.push(c.y[i] + ey * u); if (ax) { ax.push(c.ax[i] + this.wrap(c.ax[j] - c.ax[i]) * u); ay.push(c.ay[i] + this.wrap(c.ay[j] - c.ay[i]) * u); } }
        carry = t - l;
      }
      if (nx.length >= 6) { c.x = nx; c.y = ny; if (ax) { c.ax = ax; c.ay = ay; } }
    }
  }
  anchor() { for (const c of this.curves) { c.ax = c.x.slice(); c.ay = c.y.slice(); } }

  // Nearest facing strand (or wall) seen from node i along its normal.
  facing(f, H, i) {
    const { X, Y, prev, next, S } = f, p = prev[i], q = next[i], g = [0, 0], w = this.w;
    let tx = this.wrap(X[q] - X[p]), ty = this.wrap(Y[q] - Y[p]); const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const nx = -ty, ny = tx, R = 1.5 * S[i], rc = Math.min(Math.ceil(R / H.cs), this.L ? (H.nx - 1) >> 1 : 99), cx = H.ix(X[i]), cy = H.iy(Y[i]);
    let best = R, hit = null;
    for (let b = -rc; b <= rc; b++) for (let a = -rc; a <= rc; a++) {
      let u = cx + a, v = cy + b; if (this.L) { u = H.M(u, H.nx); v = H.M(v, H.ny); } else if (u < 0 || v < 0 || u >= H.nx || v >= H.ny) continue;
      for (let j = H.head[u + H.nx * v]; j >= 0; j = H.link[j]) {
        const ex = this.wrap(X[j] - X[i]), ey = this.wrap(Y[j] - Y[i]), s = Math.abs(ex * nx + ey * ny), t = Math.abs(ex * tx + ey * ty);
        if (t > 0.3 * s || s >= best || s < 0.3 * w || this.near(f, i, j, 2.4 * S[i])) continue;
        best = s; hit = { j, vx: ex / 2, vy: ey / 2, gap: Math.hypot(ex, ey) };
      }
    }
    if (this.env.wall) { const d = this.env.wall(X[i], Y[i], g); if (d < 0.55 * best && d < 1.1 * S[i]) hit = { j: -1, vx: -g[0] * d, vy: -g[1] * d, gap: d }; }
    return hit;
  }

  // true on the outside of a hairpin bend: pulling there would draw a spike
  tip(f, i, vx, vy) {
    let a = i, b = i, s = 0; const { X, Y, prev, next, S } = f, d = 0.55 * S[i]; while (s < d) { const p = prev[a]; s += Math.hypot(this.wrap(X[p] - X[a]), this.wrap(Y[p] - Y[a])) + 1e-6; a = p; } s = 0; while (s < d) { const p = next[b]; s += Math.hypot(this.wrap(X[p] - X[b]), this.wrap(Y[p] - Y[b])) + 1e-6; b = p; }
    const kx = this.wrap(X[a] - X[i]) + this.wrap(X[b] - X[i]), ky = this.wrap(Y[a] - Y[i]) + this.wrap(Y[b] - Y[i]); return (kx * vx + ky * vy) / (Math.hypot(vx, vy) + 1e-9) < -0.5 * d;
  }

  // Printed path: strands are pulled into contact at bonding spots about 1.3 spacings apart, alternating sides,
  // so that the closed curve becomes a fused cellular net. Spots persist from layer to layer.
  pinched(amount = 1) {
    const f = this.flatten(), { n, X, Y, prev, next, S } = f, H = this.hash(f, 2), w = this.w, ox = new Float64Array(n), oy = new Float64Array(n), sw = new Float64Array(n), sites = [];
    const free = (x, y, d) => { for (const s of sites) if (Math.hypot(this.wrap(s.x - x), this.wrap(s.y - y)) < d) return false; return true; };
    const pull = (i, vx, vy, scale) => { // smooth bump along the strand
      const half = 1.1 * S[i];
      for (const dir of [prev, next]) { let k = i, s = 0; for (;;) { if (!(dir === next && k === i)) { const b = Math.cos(Math.min(1, s / half) * Math.PI / 2) ** 2; ox[k] += b * vx * scale; oy[k] += b * vy * scale; sw[k] += b; } const q = dir[k]; s += Math.hypot(this.wrap(X[q] - X[k]), this.wrap(Y[q] - Y[k])); k = q; if (s >= half || k === i) break; } }
    };
    const tryNode = (i, near) => {
      const h = this.facing(f, H, i); if (!h) return; const x = X[i] + h.vx, y = Y[i] + h.vy; if (near && Math.hypot(this.wrap(x - near.x), this.wrap(y - near.y)) > 0.7 * S[i]) return;
      if (!free(x, y, 1.3 * S[i])) return; sites.push({ x, y });
      if (h.j < 0) { pull(i, h.vx, h.vy, Math.max(0, 1 - 0.15 * w / Math.max(h.gap, 1e-6))); return; }
      if (this.tip(f, i, h.vx, h.vy) || this.tip(f, h.j, -h.vx, -h.vy)) { sites.pop(); return; }
      const k = Math.max(0, 1 - 0.95 * w / h.gap); pull(i, h.vx, h.vy, k); pull(h.j, -h.vx, -h.vy, k);
    };
    if (amount > 0) {
      for (const s of this.sites || []) { let b = 1e9, i = -1; const c = H.ix(s.x), d = H.iy(s.y); for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { let p = c + u, q = d + v; if (this.L) { p = H.M(p, H.nx); q = H.M(q, H.ny); } else if (p < 0 || q < 0 || p >= H.nx || q >= H.ny) continue; for (let j = H.head[p + H.nx * q]; j >= 0; j = H.link[j]) { const e = Math.hypot(this.wrap(X[j] - s.x), this.wrap(Y[j] - s.y)); if (e < b) { b = e; i = j; } } } if (i >= 0) tryNode(i, s); }
      for (let i = 0; i < n; i += 2) tryNode(i, null);
      this.sites = sites;
    }
    const out = []; let o = 0;
    for (const c of this.curves) {
      const m = c.x.length, P = []; for (let i = 0; i < m; i++) { const k = o + i, d = Math.max(1, sw[k]) / amount || 1; P.push([c.x[i] + ox[k] / d, c.y[i] + oy[k] / d]); }
      o += m; for (const k of [0.45, -0.47, 0.45, -0.47]) { const Q = P.map(p => p.slice()); for (let i = 0; i < m; i++) { const a = Q[(i + m - 1) % m], b = Q[(i + 1) % m]; for (const q of [0, 1]) P[i][q] += k * (this.wrap(a[q] - Q[i][q]) + this.wrap(b[q] - Q[i][q])) / 2; } }
      for (let r = 0; r < 8; r++) { const Q = P.map(p => p.slice()); let hit = false; for (let i = 0; i < m; i++) { const a = Q[(i + m - 1) % m], b = Q[i], c2 = Q[(i + 1) % m], ux = this.wrap(b[0] - a[0]), uy = this.wrap(b[1] - a[1]), vx = this.wrap(c2[0] - b[0]), vy = this.wrap(c2[1] - b[1]); if (ux * vx + uy * vy < 0.45 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) { hit = true; P[i][0] += 0.4 * (vx - ux); P[i][1] += 0.4 * (vy - uy); } } if (!hit) break; } // no spikes
      if (this.env.wall) { const g = [0, 0]; for (const p of P) { const d = this.env.wall(p[0], p[1], g); if (d < 0) { p[0] -= g[0] * d; p[1] -= g[1] * d; } } } // never through the walls
      out.push(P);
    }
    return out;
  }
}

export const curveLength = (P, closed = true, L = 0) => { let s = 0; const w = d => L ? d - L * Math.round(d / L) : d; for (let i = 0; i + (closed ? 0 : 1) < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += Math.hypot(w(b[0] - a[0]), w(b[1] - a[1])); } return s; };

// Starting curve for a region: the outline of a random tree on a grid, i.e. one closed loop that already visits the
// whole region. Branches prefer the direction angle(x, y), so strands tend to run along the load.
export function treeEdges(inside, box, pitch, seed, angle) {
  const R = rng(seed), g = 2 * pitch, nx = Math.max(1, Math.floor((box[2] - box[0]) / g)), ny = Math.max(1, Math.floor((box[3] - box[1]) / g)), x0 = (box[0] + box[2] - (nx - 1) * g) / 2, y0 = (box[1] + box[3] - (ny - 1) * g) / 2, id = [], P = [], E = [], up = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * g, y = y0 + j * g; if (inside(x, y) > 0.55 * pitch) { id[i + nx * j] = P.length; up.push(P.length); P.push([x, y]); } else id[i + nx * j] = -1; }
  const find = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = id[i + nx * j]; if (a < 0) continue; for (const [u, v] of [[1, 0], [0, 1]]) { if (i + u >= nx || j + v >= ny) continue; const b = id[i + u + nx * (j + v)]; if (b < 0) continue; const x = (P[a][0] + P[b][0]) / 2, y = (P[a][1] + P[b][1]) / 2; if (inside(x, y) < 0.5 * pitch) continue; const t = angle ? angle(x, y) : null, al = t === null ? 0.5 : (u ? Math.cos(t) : Math.sin(t)) ** 2; E.push([R() - 0.75 * al, a, b]); } }
  E.sort((p, q) => p[0] - q[0]); const out = [], used = new Uint8Array(P.length); for (const [, a, b] of E) { const p = find(a), q = find(b); if (p === q) continue; up[p] = q; used[a] = used[b] = 1; out.push([P[a][0], P[a][1], P[b][0], P[b][1]]); }
  P.forEach((p, i) => { if (!used[i]) out.push([p[0] - 0.2 * pitch, p[1], p[0] + 0.2 * pitch, p[1]]); });
  return out;
}

// Same idea on a periodic square: closed loop around a random spanning tree of n x n nodes (used for the unit cells).
export function periodicLoop(n, L, seed) {
  const R = rng(seed), up = Array.from({ length: n * n }, (_, i) => i), find = a => { while (up[a] !== a) a = up[a]; return a; }, E = [], X = new Set(), Y = new Set(), m = 2 * n, w = v => (v + m) % m;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) E.push([R(), i, j, 0], [R(), i, j, 1]);
  for (const [, i, j, d] of E.sort((a, b) => a[0] - b[0])) { const a = find(i + n * j), b = find(d ? i + n * ((j + 1) % n) : (i + 1) % n + n * j); if (a === b) continue; up[a] = b; (d ? Y : X).add(i + n * j); }
  const nb = (i, j) => { const bi = i >> 1, bj = j >> 1, r = i & 1, t = j & 1, q = [], l = (bi + n - 1) % n, u = (bj + n - 1) % n;
    if (!(t ? Y.has(bi + n * bj) : Y.has(bi + n * u))) q.push([i ^ 1, j]); if (!(r ? X.has(bi + n * bj) : X.has(l + n * bj))) q.push([i, j ^ 1]); if (r ? X.has(bi + n * bj) : X.has(l + n * bj)) q.push([w(i + (r ? 1 : -1)), j]); if (t ? Y.has(bi + n * bj) : Y.has(bi + n * u)) q.push([i, w(j + (t ? 1 : -1))]); return q; };
  const seen = new Set(), loops = [], h = L / m; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { if (seen.has(i + m * j)) continue; const c = { x: [], y: [] }; let p = [i, j], from = null; for (;;) { seen.add(p[0] + m * p[1]); c.x.push((p[0] + .5) * h); c.y.push((p[1] + .5) * h); const q = nb(...p).find(v => !seen.has(v[0] + m * v[1])); from = p; if (!q) break; p = q; } void from; loops.push(c); }
  return loops;
}

// Grows from scratch until the curve stops finding room.
export function saturate(G, maxIter = 1600, onTick) {
  let last = 0, still = 0;
  G.resample();
  for (let i = 0; i < maxIter; i++) {
    const L = G.step(0.16);
    if (i % 40 === 39) { if (i > 240 && Math.abs(L - last) < 0.006 * L) still++; else still = 0; last = L; if (still >= 2) break; if (onTick) onTick(i / maxIter); }
  }
  for (let i = 0; i < 40; i++) G.step(0.02);
  G.resample();
  return G;
}
