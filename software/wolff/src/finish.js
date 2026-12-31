// Finishing: from the raw density to the surface that is printed. Everything happens on a signed distance field, so the
// result is one closed mesh without slivers: edges rounded, details too small for the nozzle removed, inner corners
// filled, original faces put back exactly where they were drawn.
import GEO from './geo-wasm.js';
import { TA, TB, RISK } from './isosurface.js';
import { adjacency } from './geometry.js';

let mod = null, shared = null;
// gives the memory back: the next call starts a new instance
export const rest = () => { shared = null; };
export class Geo {
  static async create() { if (!mod) { const b = atob(GEO), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); mod = WebAssembly.compile(u); } const g = new Geo(); g.x = (await WebAssembly.instantiate(await mod, {})).exports; g.tabs = [TA, TB, RISK].map(t => g.put(Int8Array, t)); return g; }
  put(T, a) { const p = this.x.alloc(a.length * T.BYTES_PER_ELEMENT) >>> 0; if (!p) throw new Error('memory'); new T(this.x.memory.buffer, p, a.length).set(a); return p; }
  room(n) { const p = this.x.alloc(n) >>> 0; if (!p) throw new Error('memory'); return p; }
  f32(p, n) { return new Float32Array(this.x.memory.buffer, p, n); }
  // surface where the field at pf crosses zero, positive inside. Returns places in memory; `take` copies them out
  iso(pf, [nx, ny, nz], h, org) { const o = this.room(16); this.x.iso(pf, nx, ny, nz, h, ...org, ...this.tabs, o); const [p, nv, t, nt] = new Int32Array(this.x.memory.buffer, o, 4); return { p: p >>> 0, nv, t: t >>> 0, nt }; }
  take(m, n) { const B = this.x.memory.buffer; return { pos: new Float32Array(B, m.p, 3 * m.nv).slice(), tri: new Uint32Array(B, m.t, 3 * m.nt).slice(), ...(n ? { nor: new Float32Array(B, n, 3 * m.nv).slice() } : {}) }; }
  normals(pf, [nx, ny, nz], h, org, m, step = 0.6) { const n = this.room(12 * m.nv + 16); this.x.shade(pf, nx, ny, nz, h, ...org, m.p, m.nv, step, n); return n; }
}

// What a machine can print well decides the starting values, all in millimetres.
// smooth: evens out waves; edge: radius of outer edges (nothing thinner than twice this survives); inner: radius of inner
// corners; blend: how softly new surfaces run into original faces; slim: thickness that every branch and wall reaches;
// gap: openings narrower than this are closed; // grow: added all over; cell: size of the mesh
export function finishFor(p) {
  const r = v => Math.round(v * 20) / 20; if (p.tech === 'fdm') { const e = Math.max(1.8 * p.w, 3 * p.lh); return { smooth: 1.6, edge: r(e), inner: r(1.6 * e), blend: r(1.6 * e), grow: 0, least: r(e), cell: r(Math.max(0.35, Math.min(1.2, p.w))) }; }
  return p.tech === 'sla' ? { smooth: 0.8, edge: 0.4, inner: 0.8, blend: 0.8, grow: 0, least: 0.4, cell: 0.35 } : { smooth: 1, edge: 0.6, inner: 1, blend: 1, grow: 0, least: 0.6, cell: 0.45 };
}

// base: { f, nx, ny, nz, h, org, mesh, tag, seeds, wave } with f > 0 inside; mesh and tag: the original part (or the room it may fill)
// live: keep what the sliders do not change, so that the next call only repeats the rest
export async function finish(base, o, geo, live = false) {
  geo ||= shared ||= await Geo.create(); const { x } = geo, near = base.near ||= new Map(), kept = near.get(o.cell), G = kept?.G || regrid(base, o.cell), { nx, ny, nz, h, org } = G, dim = [nx, ny, nz], N = nx * ny * nz, m0 = x.mark(), P = geo.put(Float32Array, base.mesh.pos), T = geo.put(Int32Array, base.mesh.tri), nt = base.mesh.tri.length / 3;
  try {
    const pb = geo.room(4 * N), pd = geo.room(4 * N), tmp = geo.room(4 * N), pid = geo.room(4 * N), pv = geo.room(N), D = () => geo.f32(pd, N), B = () => geo.f32(pb, N), dist = (p, band) => x.redistance(p, tmp, nx, ny, nz, h, band);
    const far = 6 + 2 * h, reach = Math.min(far, Math.max(o.edge, o.inner, o.blend, 0.55 * (o.slim || 0)) + 2 * h + Math.abs(o.grow)); let id;
    if (kept) { id = kept.id; D().set(kept.d); B().set(kept.b); new Int32Array(x.memory.buffer, pid, N).set(id); }
    else { // the original part and the design as distance fields
      const R = live ? far : reach; x.inside(P, T, nt, nx, ny, nz, h, ...org, pv); x.near_mesh(P, T, nt, nx, ny, nz, h, ...org, 1.9, pd, pid); id = new Int32Array(x.memory.buffer, pid, N).slice();
      { const d = D(), v = new Uint8Array(x.memory.buffer, pv, N); for (let i = 0; i < N; i++) d[i] = (v[i] > 1 ? -1 : 1) * Math.min(d[i], R); } const exact = D().slice(); dist(pd, R); { const d = D(); for (let i = 0; i < N; i++) if (id[i] >= 0) d[i] = exact[i]; }
      const b = B(), f = G.f; for (let i = 0; i < N; i++) b[i] = -f[i]; dist(pb, R); if (live) { if (near.size > 1) near.delete(near.keys().next().value); near.set(o.cell, { G, id, d: D().slice(), b: B().slice() }); }
    }
    const union = (F, k) => { if (!F) return; const b = B(); for (let i = 0; i < N; i++) { const u = b[i], v = F[i], q = k - Math.abs(u - v); b[i] = (u < v ? u : v) - (q > 0 ? q * q / k * 0.25 : 0); } };
    if (o.smooth > 0) { // the volume of the design stays the same
      const before = x.amount(pb, pd, N, h, 0), core = o.smooth > 1.3 ? B().slice() : null; x.blur(pb, tmp, nx, ny, nz, o.smooth / h); let lo = -reach, hi = reach; for (let k = 0; k < 12; k++) { const c = (lo + hi) / 2; if (x.amount(pb, pd, N, h, c) > before) lo = c; else hi = c; } const c = (lo + hi) / 2, b = B(); for (let i = 0; i < N; i++) b[i] += c; dist(pb, reach);
      // strong smoothing would eat slender branches and thin walls away. What lies deep enough inside the design stays, softly
      // joined to the rest; how deep depends on how thick the design is there, so that a slender branch stays nearly whole
      if (core) {
        const deep = Math.max(0.9 * o.edge, 0.32 * o.smooth), give = slack(core, G, deep, live ? far : reach, id, base.tag), join = (k, more) => { const b = B(); for (let i = 0; i < N; i++) { const u = b[i], v = core[i] + more * give[i], q = Math.max(0, k - Math.abs(u - v)); b[i] = Math.min(u, v) - q * q / k * 0.25; } };
        join(0.6 * o.smooth, 1); x.blur(pb, tmp, nx, ny, nz, Math.min(0.35 * o.smooth, 1.1) / h); join(0.15 * o.smooth, 1.25); dist(pb, reach); } }
    if (o.dabs?.length) paint(geo, o.dabs, G, pb, pd, tmp, () => dist(pb, reach + 1), id, base, o.blend);
    const shift = c => { const b = B(); for (let i = 0; i < N; i++) b[i] += c; }, meet = k => x.meet(pb, pd, N, k); if (o.grow) shift(-o.grow);
    const want = x.amount(pb, pd, N, h, 0), H0 = o.edge > 1.2 || o.inner > 3 || o.blend > 2.5 ? B().slice() : null; meet(o.blend);
    // what several strong effects together must not wear through: the heart of the slender branches, as they are now
    const strong = !!H0, H = strong ? (() => { const d = D(); return heart(geo, H0.map((v, i) => Math.max(v, d[i])), G, Math.max(0.35 * o.edge, 0.2 * o.blend, 0.8), reach); })() : null;
    // the nozzle needs `least`; anything rounder is a matter of taste, and softer where a branch or a gap is too slender for it
    const least = Math.min(o.edge, o.least || 1), wide = o.inner > 2 * Math.max(least, 0.8);
    if (o.edge > 1.1 * least) { const e = o.edge; dist(pb, reach + e); const I = B().slice(); x.blur(pb, tmp, nx, ny, nz, 0.62 * e / h); const b = B(), k = 0.3 * e; for (let i = 0; i < N; i++) { const u = b[i], v = I[i], q = k - Math.abs(u - v); b[i] = (u > v ? u : v) + (q > 0 ? q * q / k * 0.25 : 0); } const lim = slack(I, G, 0.45 * e, reach + e, id, base.tag); for (let i = 0; i < N; i++) lim[i] += I[i]; union(lim, 0.3 * e); }
    if (o.edge > 0) {
      const r = least, round = () => { dist(pb, reach); const was = B().slice(); shift(r); dist(pb, reach + r); shift(-r); return was; }, I = round();
      // rounding erases whatever is thinner than twice the radius. A thin wall or strut may be carrying load, so its middle
      // line is brought up to the smallest printable thickness instead; short spikes go
      const b = B(), X = nx * ny, mid = new Uint8Array(N), top = -0.22 * r, low = 0.45 * r; let n = 0; for (let i = X; i < N - X; i++) { const v = I[i]; if (v > top || b[i] < low) continue; if ((v <= I[i - 1] && v <= I[i + 1]) || (v <= I[i - nx] && v <= I[i + nx]) || (v <= I[i - X] && v <= I[i + X])) { mid[i] = 1; n++; } }
      n = n && lines(mid, nx, ny, 4 * r / h); if (n) { const b = B(); for (let i = 0; i < N; i++) b[i] = mid[i] ? -0.5 * h : reach; dist(pb, reach); const q = B(), d = D(); for (let i = 0; i < N; i++) q[i] = Math.max(d[i], Math.min(I[i], q[i] - 1.04 * r + 0.3 * h)); round(); }
    }
    const close = () => { // inner corners get their radius, narrow openings go
      let gap = null; if (wide) { dist(pb, reach); gap = heart(geo, B().map(v => -v), G, 0.5 * o.inner, reach, Math.max(1.2 * least, 0.3 * o.inner, 0.5 * (o.gap || 0))); } // slender gaps stay open too, unless they are mere grooves
      shift(-o.inner); dist(pb, reach + o.inner); shift(o.inner); if (gap) { const b = B(), k = 0.4 * o.inner; for (let i = 0; i < N; i++) { const u = b[i], v = -gap[i], q = k - Math.abs(u - v); b[i] = (u > v ? u : v) + (q > 0 ? q * q / k * 0.25 : 0); } } meet(0); };
    // narrow openings are closed first: what fills them is a thin skin, which then becomes as thick as everything else
    const fill = () => { if (!(o.slim > 2 * least)) return; dist(pb, reach); const F = firm(geo, B(), G, 0.5 * o.slim, reach); if (F) { union(F, 0.6 * o.slim); dist(pb, reach); meet(0); } };
    if (o.inner > 0) { if (o.slim > 2 * least) { close(); fill(); } close(); } fill();
    // several effects together could still have worn a slender branch through: its heart comes back
    if (strong) { union(H, 0.8); dist(pb, reach); meet(0); }
    // moving a surface back and forth on a grid leaves scratches one cell wide: they go, the original faces stay
    x.blur(pb, tmp, nx, ny, nz, Math.min(0.9, 0.5 / h)); meet(0);
    { // rounding takes a little material away: the new surfaces move out until the weight of the design is back
      let lo = 0, hi = 0.25 * Math.max(o.edge, h); if (x.amount(pb, pd, N, h, 0) < want) { for (let k = 0; k < 9; k++) { const c = (lo + hi) / 2; if (x.amount(pb, pd, N, h, -c) < want) lo = c; else hi = c; } shift(-lo); meet(0); } }
    // what still sticks out like a needle, held at one end only, carries nothing and breaks off in the hand
    if (o.slim) { const R = Math.min(2.2, 0.62 * o.slim, reach - h), was = B().slice(); dist(pb, reach + R); shift(R); dist(pb, reach + R); shift(-R); const cut = needles(was, B(), G, R, i => id[i] >= 0 && base.tag[id[i]] > 0, (o.dabs || []).filter(d => d.k === 'add').map(d => d.p)), b = B(); b.set(was); if (cut) for (let i = 0; i < N; i++) if (cut[i] > b[i]) b[i] = cut[i]; }
    const seed = new Uint8Array(x.memory.buffer, pv, N); for (let i = 0; i < N; i++) seed[i] = id[i] >= 0 && base.tag[id[i]] > 0 ? 1 : 0; const lost = x.connected(pb, pv, nx, ny, nz); { const b = B(); for (let i = 0; i < N; i++) b[i] = -b[i]; }
    const m = geo.iso(pb, dim, h, org); if (!m.nt) throw new Error('empty'); const tg = geo.put(Int32Array, base.tag), pp = geo.room(4 * m.nt + 16); x.settle(m.p, m.nv, m.t, m.nt, P, T, nt, pid, tg, nx, ny, nz, h, ...org, live ? 1 : 6, pp); const n = geo.normals(pb, dim, h, org, m), mesh = geo.take(m, n), patch = new Int32Array(x.memory.buffer, pp, m.nt).slice(); let thin = null; if (o.thick) { const q = geo.room(4 * m.nv + 16); x.thick(pb, nx, ny, nz, h, ...org, m.p, n, m.nv, o.thick, q); thin = geo.f32(q, m.nv).slice(); }
    const p = mesh.pos, t = mesh.tri; let vol = 0; for (let i = 0; i < t.length; i += 3) { const a = 3 * t[i], b = 3 * t[i + 1], c = 3 * t[i + 2]; vol += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6; }
    const adj = live ? null : adjacency(mesh); return { ...(o.field ? { field: { f: B().slice(), block: D().slice(), nx, ny, nz, h, org } } : {}), mesh, patch, thin, volume: vol, open: adj ? adj.open + adj.nonManifold : 0, lost: lost * h ** 3, cell: h, bodies: bodies(mesh) };
  } finally { x.release(m0); }
}
// Needles: what an opening with radius R takes away in one lump that touches the rest in a single small spot and is longer than
// that spot is wide. Thin struts touch at both ends and ribs along their length, so both stay. f, open: distances, negative
// inside. Returns a field that is positive where the needles are, or nothing
function needles(f, open, { nx, ny, nz, h, org }, R, held, keep) {
  const X = nx * ny, N = f.length, out = new Uint8Array(N), at = i => [i % nx, Math.floor(i / nx) % ny, Math.floor(i / X)]; for (let i = X; i < N - X; i++) if (f[i] < 0 && open[i] > 0.4 * h) out[i] = 1; const st = []; for (const c of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const a of [-1, 0, 1]) if (a || b || c) st.push(a + nx * b + X * c); let cut = null;
  for (const p of keep) { const [a, b, c] = p.map((v, k) => Math.round((v - org[k]) / h)); if (a > 0 && b > 0 && c > 0 && a < nx - 1 && b < ny - 1 && c < nz - 1) for (const d of [0, ...st]) if (out[a + nx * b + X * c + d]) out[a + nx * b + X * c + d] = 3; }
  for (let s = X; s < N - X; s++) {
    if (out[s] !== 1 && out[s] !== 3) continue; const Q = [s]; let own = out[s] === 3; out[s] = 2; const root = []; for (let i = 0; i < Q.length; i++) { const g = Q[i]; if (held(g)) own = true; let r = false; for (const d of st) { const e = g + d; if (e < X || e >= N - X) continue; if (out[e] === 1 || out[e] === 3) { if (out[e] === 3) own = true; out[e] = 2; Q.push(e); } else if (!out[e] && f[e] < 0) r = true; } if (r) root.push(g); }
    if (own || Q.length < 4 || !root.length) continue; const box = L => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of L) at(i).forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); return [lo, hi]; }, [a, b] = box(root), wide = h * (1 + Math.max(...b.map((v, k) => v - a[k]))), mid = a.map((v, k) => (v + b[k]) / 2); if (wide > 4.2 * R) continue;
    let far = 0; for (const i of Q) { const q = at(i); far = Math.max(far, Math.hypot(q[0] - mid[0], q[1] - mid[1], q[2] - mid[2]) * h); } if (far < 1.1 * wide || far < 1.6 * R) continue;
    cut ||= new Float32Array(N).fill(-1e3); for (const i of Q) { cut[i] = Math.max(cut[i], Math.max(0.6 * h, open[i])); for (const d of st) if (!(f[i + d] < 0) || out[i + d] === 2) cut[i + d] = Math.max(cut[i + d], 0.5 * h); }
  }
  return cut;
}
// How far under its surface a design may be worn down: `deep` where it is thick, a quarter of its half thickness where it is
// slender, with a gentle passage between the two. The middle of a branch or wall is where the distance to the surface stops
// growing in every direction; at a convex edge it never does, so edges still get smoothed
function slack(core, { nx, ny, nz, h }, deep, band, id, tag) {
  const X = nx * ny, N = X * nz, o = new Float32Array(N).fill(deep), g = 0.5 / h, top = Math.min(4 * deep, 0.96 * band), slope = 0.6;
  // the limit of a branch holds all the way to its own surface, and fades beyond it
  for (let i = X; i < N - X; i++) { const r = -core[i]; if (r < 0.3 * h || r >= top) continue; const a = (core[i + 1] - core[i - 1]) * g, b = (core[i + nx] - core[i - nx]) * g, c = (core[i + X] - core[i - X]) * g; if (a * a + b * b + c * c < 0.2) o[i] = (0.25 - slope) * r; }
  for (let i = 0; i < N; i++) if (id[i] >= 0 && tag[id[i]] > 0 && o[i] > 0.1) o[i] = 0.1; // and behind the faces that hold the part or take the load
  spread(o, nx, ny, nz, slope * h); for (let i = 0; i < N; i++) if (o[i] < 0.06) o[i] = 0.06; return o;
}
// The heart of slender branches and thin walls: balls along their middle, as thick as the branch itself where it is no thicker
// than what the settings can wear away (`deep`), about half as thick where it is much thicker. Whatever the
// settings do around it, this stays, so nothing ever comes apart. The middle is where the distance to the surface stops
// growing in every direction; at an edge or a corner it never does, so those are still free to become round.
// f: distance, negative inside; valid up to `band`
function heart(geo, f, { nx, ny, nz, h }, deep, band, low = 0.3 * h) {
  const X = nx * ny, N = X * nz, o = new Float32Array(N).fill(1e3), g = 0.5 / h, top = Math.min(10, 0.96 * band), rays = [], ease = x => { const q = x < 0 ? 0 : x > 1 ? 1 : x; return q * q * (3 - 2 * q); }; let n = 0; for (const c of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const a of [-1, 0, 1]) if (a || b || c) rays.push([a, b, c].map(v => v / Math.hypot(a, b, c)));
  for (let i = X; i < N - X; i++) {
    const r = -f[i]; if (r < low || r >= top) continue; const a = (f[i + 1] - f[i - 1]) * g, b = (f[i + nx] - f[i - nx]) * g, c = (f[i + X] - f[i - X]) * g, w = a * a + b * b + c * c; if (w > 0.4) continue;
    // close to an edge the material gets much thicker within a step; in the middle of a branch it does not
    let q = r; const s = 1.1 * r / h, x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / X); for (const [a, b, c] of rays) { const u = Math.round(x + a * s), v = Math.round(y + b * s), w = Math.round(z + c * s); if (u >= 0 && v >= 0 && w >= 0 && u < nx && v < ny && w < nz) { const d = -f[u + nx * (v + ny * w)]; if (d > q) q = d; } }
    const k = 0.75 * (1 - 0.4 * ease((r / deep - 1) / 1.2)) * (1 - ease((w - 0.05) / 0.35)) * (1 - ease((q / r - 1.35) / 0.4)); if (k > 0.05) { o[i] = -r * k; n++; }
  }
  if (!n) return null; spread(o, nx, ny, nz, h);
  even(geo, o, 1.1, 0.33, nx, ny, nz, h); return o;
}
// Balls sit on grid points, which leaves bumps and ripples: evened out, without losing more than `most` millimetres
function even(geo, o, wide, most, nx, ny, nz, h) {
  const N = o.length, m0 = geo.x.mark(), p = geo.put(Float32Array, o), t = geo.room(4 * N); geo.x.blur(p, t, nx, ny, nz, wide / h); const e = geo.f32(p, N); for (let i = 0; i < N; i++) { const v = o[i] + most; o[i] = e[i] < v ? e[i] : v; } geo.x.release(m0);
}
// Branches and walls thinner than 2 * half: balls of that radius along their middle, less and less of them where the middle is
// not clear. Short stubs are not worth it: a group of cells has to be longer than the thickness it would get.
// f: distance, negative inside; valid up to `band`
function firm(geo, f, { nx, ny, nz, h }, half, band) {
  const X = nx * ny, N = X * nz, o = new Float32Array(N).fill(1e3), g = 0.5 / h, top = Math.min(half, 0.96 * band), rays = [], on = new Uint8Array(N), neck = new Uint8Array(N), ease = x => { const q = x < 0 ? 0 : x > 1 ? 1 : x; return q * q * (3 - 2 * q); }; for (const c of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const a of [-1, 0, 1]) if (a || b || c) rays.push([a, b, c].map(v => v / Math.hypot(a, b, c)));
  for (let i = X; i < N - X; i++) {
    const r = -f[i]; if (r < 0.5 * h || r >= top) continue; const a = (f[i + 1] - f[i - 1]) * g, b = (f[i + nx] - f[i - nx]) * g, c = (f[i + X] - f[i - X]) * g, w = a * a + b * b + c * c; if (w > 0.35) continue;
    // next to something thicker the branch is only its root, and on a rounded edge the depth keeps growing, on one side only.
    // Where it grows on both sides this is a neck, the weakest spot there is: it counts however short it is
    let q = r, waist = 0; const s = 1.1 * r / h, x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / X), deep = (s, a, b, c) => { const u = Math.round(x + a * s), v = Math.round(y + b * s), w = Math.round(z + c * s); return u >= 0 && v >= 0 && w >= 0 && u < nx && v < ny && w < nz ? -f[u + nx * (v + ny * w)] : 0; };
    for (let e = 0; e < 13; e++) { const [a, b, c] = rays[e], t = Math.max(s, 2), g = deep(t, a, b, c), m = deep(-t, a, b, c); if (g > 1.12 * r && m > 1.12 * r) waist++; else q = Math.max(q, deep(s, a, b, c), deep(-s, a, b, c)); }
    const k = (1 - ease((w - 0.04) / 0.31)) * (1 - ease((q / r - 1.35) / 0.4)); if (k > 0.05) { o[i] = -(r + (half - r) * k); on[i] = 1; if (waist) neck[i] = 1; }
  }
  const n = lines(on, nx, ny, 2 * half / h); let any = n; for (let i = 0; i < N; i++) if (!on[i]) { if (neck[i]) any++; else o[i] = 1e3; } if (!any) return null; spread(o, nx, ny, nz, h); even(geo, o, 0.4 * half, 0.2 * half, nx, ny, nz, h); return o;
}
// every cell takes the smallest of its neighbours plus the way there, in two passes
function spread(o, nx, ny, nz, h) {
  const X = nx * ny, a = h, b = h * 1.4142, c = h * 1.7321, st = [[-1, a], [-nx, a], [-nx - 1, b], [-nx + 1, b], [-X, a], [-X - 1, b], [-X + 1, b], [-X - nx, b], [-X + nx, b], [-X - nx - 1, c], [-X - nx + 1, c], [-X + nx - 1, c], [-X + nx + 1, c]], d = Int32Array.from(st, q => q[0]), w = Float32Array.from(st, q => q[1]);
  for (let k = 1; k < nz; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1, g = 1 + nx * (j + ny * k); i < nx - 1; i++, g++) { let v = o[g]; for (let e = 0; e < 13; e++) { const u = o[g + d[e]] + w[e]; if (u < v) v = u; } o[g] = v; }
  for (let k = nz - 2; k >= 0; k--) for (let j = ny - 2; j > 0; j--) for (let i = nx - 2, g = nx - 2 + nx * (j + ny * k); i > 0; i--, g--) { let v = o[g]; for (let e = 0; e < 13; e++) { const u = o[g - d[e]] + w[e]; if (u < v) v = u; } o[g] = v; }
}
// Local touches, painted by hand, in the order in which they were made. dabs: [{ p, r, k: 'add' | 'cut' | 'soft', a }], a being
// millimetres, or the strength of the smoothing from 0 to 1; every one fades out towards its edge. Surfaces that hold the part
// or take the load are never cut away. What is added may also stick out of the original part, but not under the plate
function paint(geo, dabs, G, pb, pd, tmp, again, id, base, blend) {
  // the design reaches a little beyond the faces of the original part, so there a cut is measured from the face itself
  const press = (d, w) => d + w - (blend + 0.1) * Math.exp(-w / 0.3), tag = base.tag, floor = base.mesh.pos.reduce((m, v, i) => i % 3 === 2 && v < m ? v : m, Infinity);
  const { nx, ny, nz, h, org } = G, N = nx * ny * nz, n = [nx, ny, nz], each = (d, f) => { const c = d.p.map((v, a) => (v - org[a]) / h), r = d.r / h, lo = c.map(v => Math.max(0, Math.ceil(v - r))), hi = c.map((v, a) => Math.min(n[a] - 1, Math.floor(v + r))), k1 = 1 / (r * r); for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) { const m = (j - c[1]) ** 2 + (k - c[2]) ** 2; for (let i = lo[0]; i <= hi[0]; i++) { const q = ((i - c[0]) ** 2 + m) * k1; if (q < 1) f(i + nx * (j + ny * k), (1 - q) ** 2); } } };
  for (let i = 0; i < dabs.length;) {
    const soft = dabs[i].k === 'soft', W = new Float32Array(N); let R = 0; for (; i < dabs.length && (dabs[i].k === 'soft') === soft; i++) { const d = dabs[i], a = d.k === 'add' ? -d.a : d.a; R = Math.max(R, d.r); if (soft) each(d, (g, w) => { W[g] = Math.min(1, W[g] + a * w); }); else each(d, (g, w) => { W[g] += a * w; }); }
    const kept = g => id[g] >= 0 && tag[id[g]] > 0;
    if (soft) {
      const s = Math.min(5, 0.36 * R) / h, was = geo.f32(pb, N).slice(), all = geo.f32(pd, N).map((v, g) => Math.max(v, was[g])); geo.f32(pb, N).set(all); geo.x.blur(pb, tmp, nx, ny, nz, s); const full = geo.f32(pb, N).slice(); geo.f32(pb, N).set(was); geo.x.blur(pb, tmp, nx, ny, nz, s);
      const b = geo.f32(pb, N), d = geo.f32(pd, N); for (let g = 0; g < N; g++) { b[g] = was[g] + W[g] * (b[g] - was[g]); const w = W[g] * (full[g] - d[g]); if (w > 0 && !kept(g)) b[g] = Math.max(b[g], press(d[g], w)); }
    } else {
      const b = geo.f32(pb, N), d = geo.f32(pd, N), X = nx * ny; for (let g = 0; g < N; g++) { const w = Math.max(-6, Math.min(6, W[g])); if (!w || kept(g)) continue; if (w < 0) { if (org[2] + Math.floor(g / X) * h < floor + 0.01) continue; d[g] += w; b[g] += w; } else b[g] = Math.max(b[g] + w, press(d[g], w)); }
    }
    again();
  }
  // nothing may touch the border of the grid, or the surface would stay open there
  const b = geo.f32(pb, N), d = geo.f32(pd, N); for (let k = 0, g = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, g++) if (!i || !j || !k || i === nx - 1 || j === ny - 1 || k === nz - 1) { b[g] = Math.max(b[g], 0.6 * h); d[g] = Math.max(d[g], 0.6 * h); }
}
// number of separate pieces of a mesh; closed hollows have a surface of their own but turn inwards, so they do not count
export function bodies(m) {
  const nv = m.pos.length / 3, p = new Int32Array(nv).map((_, i) => i), T = m.tri, P = m.pos, find = a => { while (p[a] !== a) a = p[a] = p[p[a]]; return a; }; for (let i = 0; i < T.length; i += 3) for (const j of [1, 2]) { const a = find(T[i]), b = find(T[i + j]); if (a !== b) p[a] = b; }
  const vol = new Map(); for (let i = 0; i < T.length; i += 3) { const [a, b, c] = [3 * T[i], 3 * T[i + 1], 3 * T[i + 2]], k = find(T[i]); vol.set(k, (vol.get(k) || 0) + P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])); } let n = 0; for (const v of vol.values()) if (v > 0) n++; return n;
}
// Keeps only groups of marked cells that span at least `len` cells; returns how many are left
function lines(m, nx, ny, len) {
  const X = nx * ny, st = []; let left = 0; for (const c of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const a of [-1, 0, 1]) if (a || b || c) st.push(a + nx * b + X * c); const seen = new Uint8Array(m.length);
  for (let g = 0; g < m.length; g++) { if (!m[g] || seen[g]) continue; const q = [g]; seen[g] = 1; const lo = [1e9, 1e9, 1e9], hi = [-1, -1, -1]; for (let n = 0; n < q.length; n++) { const c = q[n], p = [c % nx, Math.floor(c / nx) % ny, Math.floor(c / X)]; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); } for (const s of st) { const e = c + s; if (m[e] && !seen[e]) { seen[e] = 1; q.push(e); } } } if (Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < len) for (const c of q) m[c] = 0; else left += q.length; }
  return left;
}
// The design on a grid of the wanted size, by smooth interpolation, with an empty margin
function regrid(b, cell) {
  const size = [b.nx, b.ny, b.nz].map(n => (n - 1) * b.h), lim = b.limit || 9e6; let h = Math.max(cell, Math.cbrt(size[0] * size[1] * size[2] / lim)); const pad = Math.max(1, Math.ceil((6.5 - 2.5 * (b.voxel || 2 * b.h)) / h)), n = size.map(s => Math.floor(s / h) + 1 + 2 * pad), [nx, ny, nz] = n, f = new Float32Array(nx * ny * nz).fill(-1), org = b.org.map((v, a) => v + (size[a] - (n[a] - 1 - 2 * pad) * h) / 2 - pad * h);
  const ax = [0, 1, 2].map(a => { const m = [b.nx, b.ny, b.nz][a], q = []; for (let i = 0; i < n[a]; i++) { const u = Math.min(m - 1.0001, Math.max(0, (org[a] + i * h - b.org[a]) / b.h)), c = Math.floor(u); q.push([c, u - c]); } return q; }), X = b.nx, Y = b.nx * b.ny, v = b.f;
  for (let k = pad; k < nz - pad; k++) { const [c, z] = ax[2][k]; for (let j = pad; j < ny - pad; j++) { const [e, y] = ax[1][j], o = nx * (j + ny * k), r = X * e + Y * c; for (let i = pad; i < nx - pad; i++) { const [a, x] = ax[0][i], q = a + r; f[i + o] = ((v[q] * (1 - x) + v[q + 1] * x) * (1 - y) + (v[q + X] * (1 - x) + v[q + X + 1] * x) * y) * (1 - z) + ((v[q + Y] * (1 - x) + v[q + Y + 1] * x) * (1 - y) + (v[q + Y + X] * (1 - x) + v[q + Y + X + 1] * x) * y) * z; } } }
  return { f, nx, ny, nz, h, org };
}
