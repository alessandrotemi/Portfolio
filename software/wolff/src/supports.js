// Supports for filament: as few as the shape allows. A slope or a short bridge that prints by itself gets none; the rest gets
// columns that taper on the way down, stop one layer short of the part and end in a dense roof.
import * as P from './poly.js';

// A: slices of the part, hs: layer heights. Returns for every layer { area, roof } or null
export async function planSupports(A, hs, o, tick = async () => {}) {
  const n = A.length, need = new Array(n).fill(null), slope = Math.tan((o.angle || 50) * Math.PI / 180), wide = o.stub || 0.8, bridge = (o.bridge ?? 6) / 2; let held = A[0], any = false;
  for (let i = 1; i < n; i++) { // from the plate up: what the layers below can carry
    if (!A[i].length) { held = []; continue; } if (!A[i - 1].length || !held.length) { need[i] = i === 0 ? null : A[i]; held = A[i]; any ||= !!need[i]; continue; }
    if (A[i] === A[i - 1] && held === A[i - 1]) { held = A[i]; continue; }
    let ok = P.intersect(A[i], P.offset(held, slope * hs[i])), out = P.drop(P.subtract(A[i], ok), 0.02);
    if (out.length && bridge > 0 && P.open_(out, wide / 2).length) { ok = P.union(ok, P.intersect(A[i], P.offset(P.offset(ok, bridge), -bridge))); out = P.drop(P.subtract(A[i], ok), 0.02); } // short bridges span between two sides
    if (!out.length) { held = A[i]; continue; }
    const strong = P.open_(out, wide / 2), loose = P.islands(out).filter(q => P.area(q) > 0.15 && !P.intersect(P.offset(q, 0.06), ok).length).flat();
    if (!strong.length && !loose.length) { held = ok; continue; } const S = [...(strong.length ? P.intersect(P.offset(strong, wide), out) : []), ...(loose.length ? P.offset(loose, 0.5) : [])]; need[i] = S; any = true; held = P.union(ok, S); held = P.intersect(held, A[i]);
    if (i % 24 === 0) await tick();
  }
  const out = new Array(n).fill(null); if (!any) return { layers: out, any };
  const gap = Math.max(1, o.gap ?? 1), xy = o.xy ?? 0.5, taper = Math.tan(16 * Math.PI / 180); let cur = [];
  for (let i = n - 1 - gap; i >= 0; i--) { // from the top down: columns that shrink towards the plate
    if (cur.length) cur = P.islands(cur).flatMap(q => { const a = P.area(q); if (a < 16) return q; const r = P.offset(q, -taper * hs[i]); return P.area(r) > 14 && P.open_(r, 1.2).length ? r : q; });
    const w = need[i + gap]; if (w) cur = P.union(cur, P.offset(w, 0.4)); if (!cur.length) continue;
    let R = cur; for (const k of [i, i - 1]) if (k >= 0 && A[k].length) R = P.subtract(R, P.offset(A[k], k === i ? xy : 0.1)); if (i + 1 < n && A[i + 1].length && gap > 0) R = P.subtract(R, P.offset(A[i + 1], need[i + 1] ? 0 : 0.15)); R = P.drop(P.open_(R, 0.35), 1.2);
    cur = A[i].length ? P.subtract(cur, A[i]) : cur; if (!R.length) continue; if (i === 0) R = P.subtract(P.offset(R, 1.6), P.offset(A[0], xy));
    let roof = []; for (let k = i + gap; k < Math.min(n, i + gap + 2); k++) if (need[k]) roof = P.union(roof, P.offset(need[k], 0.4)); out[i] = { area: R, roof: roof.length ? P.intersect(R, roof) : [] }; if (i % 24 === 0) await tick();
  }
  return { layers: out, any, need };
}
