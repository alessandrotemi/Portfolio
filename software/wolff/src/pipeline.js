// The complete job, from mesh and loads to an optimised, checked and printable design. Runs in a worker or in Node.
// Everything the person reads is sent as a code with its numbers; the page puts it into words.
import { Study, sideways } from './study.js';
import { optimize, baselines, massFor, valueAt, copy } from './optimize.js';
import { grade } from './grade.js';
import { shape, thicken, trim, refinish, redraw, resample, tagFaces, retag, envelope, EFFORT } from './shape.js';
import { box, unbox } from './box.js';
import { preview } from './surface.js';
import { finishFor, rest } from './finish.js';
import { loadPaths } from './paths3d.js';
import { failureSum } from './failure.js';
import { hire, dismiss, Round } from './crew.js';
import { bucklingFactor } from './buckling.js';
import { propVolume } from './topology.js';
import { MATERIALS } from './materials.js';
import { bounds } from './geometry.js';
import { PATTERNS } from './laws.js';
import { beadSpacing, buildToolpath, volumes } from './toolpath.js';
import { printTime } from './gcode.js';

export class Problem extends Error { constructor(code, data = {}) { super(code); this.code = code; this.data = data; } }
// voxels: comparison prints, final design, check on a finer model
export const CELLS = { swift: [10000, 26000, 100000], fast: [18000, 28000, 50000], balanced: [32000, 75000, 160000], maximum: [50000, 230000, 440000] };

export function limitsFor(p) {
  if (p.tech === 'fdm') { const s = beadSpacing(p.w, p.lh), top = Math.max(p.walls, p.wallsMax); return { rmin: p.rmin, rmax: Math.max(p.rmin * 1.3, p.rmax), tmin: p.walls * s, tmax: top * s, pad: Math.min(top, p.walls + 1) * s, bead: s }; }
  return { rmin: p.rmin, rmax: Math.max(p.rmin * 1.3, p.rmax), tmin: p.skin, tmax: Math.max(p.skin, p.skinMax), pad: Math.min(p.skinMax, 1.5 * p.skin), bead: 0 };
}
// price of a cubic millimetre of support against one of part: it is printed at about 15 %, then somebody has to remove it
const PROP = 0.6;
// somebody who asks for a new shape gets one, unless the original with graded infill is lighter by more than this
const HEAVIER = 1.12;
export const material = p => ({ ...MATERIALS[p.material], ...(p.custom || {}) });
// How sturdy a part should be. sf: how many times the load; lean: the load may come from a slightly different direction,
// slant: by how many degrees; k: thinnest branch, as a share of the size of the part. Extreme is for the least weight: thinner
// walls, sparser infill, thinner faces, and a search that starts from far emptier layouts
export const BUILD = { extreme: { sf: 1.5, lean: true, slant: 8, k: 0.03, walls: 2, rmin: 10, skin: 0.8, keep: 1.6, effort: { swift: { coarse: 16000, starts: [0.36, 0.2], finals: 2, spare: true, finish: 32 }, fast: { starts: [0.36] }, balanced: { starts: [0.45, 0.3, 0.2], finals: 2 }, maximum: { starts: [0.5, 0.36, 0.25, 0.17], explore: 24, finish: 60, fine: 0, finals: 2 } } }, light: { sf: 2, lean: true, slant: 8, k: 0.045 }, normal: { sf: 3, lean: true, slant: 15, k: 0.07 }, sturdy: { sf: 4, lean: true, slant: 15, k: 0.1 } };
// Thinnest branch: never less than walls on both sides with some infill between them, thicker on larger parts, where
// a branch that can just be printed looks and is too frail. size: of the part along x, y and z
export function memberFor(p, size) {
  if (p.member) return p.member; const L = limitsFor(p), least = Math.max(p.tech === 'fdm' ? Math.max(2.2 * L.tmin + 1.6, (p.build === 'extreme' ? 7 : 10) * p.w) : 2.4 * p.skin + 1.2, 3); if (!size) return least; const [a, b] = size.slice().sort((x, y) => y - x);
  return Math.round(2 * Math.max(least, Math.min(16, (BUILD[p.build] || BUILD.normal).k * Math.sqrt(a * b)))) / 2;
}

// Starting values of the finishing for branches of this thickness: corners and passages grow with them
export function finishTo(p, member) { const f = finishFor(p), r = v => Math.round(v * 20) / 20; return { ...f, inner: r(Math.max(f.inner, 0.45 * member)), blend: r(Math.max(f.blend, 0.45 * member)), slim: r(0.85 * member), gap: r(0.9 * member) }; }

// Loads that may lean: the design holds the drawn load together with this share of it from any side. 15 degrees along the two
// directions that are solved cover 10 in every other
const leans = p => p.lean ? Math.sin((BUILD[p.build] || BUILD.normal).slant * Math.PI / 180) : 0, systems = (cases, p) => cases.reduce((n, c) => n + (p.lean && c.loads.some(l => l.kind === 'force') ? 3 : 1), 0);

export async function runJob(job, say) { try { return await compute(job, say); } finally { dismiss(); } }
async function compute(job, say) {
  // job: { mesh, fixed, open, keep, cases, grow, p } with p = print and goal settings.
  // job.from: a finished job whose surface was edited (job.finish: the new settings); only the inside is worked out again
  const p = job.p, swift = p.precision === 'swift', limits = limitsFor(p), mat = material(p), t0 = Date.now(), warn = [], [nBase, nFinal, nCheck] = CELLS[p.precision], tick = () => say({ type: 'tick' }), step = (stage, a = 0, b = 1) => async f => say({ type: 'progress', stage, f: a + (b - a) * Math.min(1, f || 0) });
  const member = memberFor(p, bounds((job.from ? job.from.origin : job).mesh).size); let made = null; const study = async (j, cells) => { const S = new Study({ member, lean: leans(p), mesh: j.mesh, fixed: j.fixed, open: j.open || [], keep: j.keep || [], cases: j.cases, mat, pattern: p.pattern, target: cells, limits, cycles: p.cycles, useBuckling: p.buckling }); await S.init(); if (made) sound(S); return S; };
  const origin = job.from ? job.from.origin : job; hire(systems(origin.cases, p));
  const from = job.from; await step('prepare')(0); const S0 = from ? null : await study(job, nBase);
  if (S0 && !S0.nfixed) throw new Problem('noFixed');
  if (S0) for (const c of S0.drawn) if (!c.gravity && Math.hypot(...c.total) < 1e-9 && !c.loads.some(l => ['moment', 'pressure', 'normal'].includes(l.kind))) throw new Problem('noLoad', { name: c.name });
  if (S0?.oddRays > 20) warn.push({ code: 'openMesh' }); if (S0?.pieces > 1) warn.push({ code: 'bodies', n: S0.pieces });
  const weight = p.goal !== 'stiffness', goal = { mode: weight ? 'weight' : 'stiffness', sf: p.sf };

  // what a slicer would do with the part as it is: uniform infill, or simply more walls
  const base = from ? from.ref.base : await baselines(S0, step('baseline', 0, 0.7)), vol = from ? from.ref.vol : S0.vol, best = Math.max(...base.density.map(b => b.sf)); if (weight && best < p.sf * 0.98) { if (!from && p.shape !== 'grow') throw new Problem('tooWeak', { sf: best, goal: p.sf }); warn.push({ code: 'tooWeak', sf: best }); }
  if (!weight) goal.mass = from ? from.ref.mass : S0.mass(S0.uniform(p.uniform || 0.25, limits.tmin));
  // the original shape with graded infill: the reference that the new shape has to beat
  const q0 = from ? null : await optimize(S0, { ...goal, iterations: swift ? 10 : 16 }, async q => { await step('baseline', 0.7, 1)((q.it + 1) / (swift ? 10 : 16)); }), plain = from ? from.ref.plain : { mass: q0.mass, sf: q0.sf, met: q0.met !== false, C: q0.history.at(-1).C };

  // 1. the shape
  let body = job;
  if (from) { await step('sharpen')(0); made = await refinish(from.made, job.finish); body = attach(job, made); await say({ type: 'body', mesh: made.mesh }); }
  else if (p.shape !== 'keep') {
    let n = 0; const o = { mat, limits, pattern: p.pattern, sf: p.sf, cycles: p.cycles, buckling: p.buckling, lean: leans(p), effort: { ...EFFORT[p.precision], ...BUILD[p.build]?.effort?.[p.precision] }, finish: { ...finishTo(p, member), ...(swift ? { cell: Math.max(0.65, finishTo(p, member).cell) } : {}), ...(p.finish || {}) }, member, keep: Math.max(BUILD[p.build]?.keep || p.keepDepth, 0.45 * member), overhang: p.tech !== 'sls' && p.supports === 'none', props: p.tech !== 'sls' && p.supports === 'few' ? PROP : 0, envelope: p.shape === 'grow' ? job.grow : null };
    // a shape is judged by its real body with the walls and infill found so far: weight, corrected for the strength still missing
    if (!weight) { o.mass = goal.mass; o.judge = async m => { let b; try { b = attach(job, m); } catch { return { score: 1e99 }; } let S; try { S = sound(await study(b, nBase)); } catch { return { score: 1e99 }; } const q = await optimize(S, { ...goal, iterations: 10 }, tick); return { score: q.history.reduce((a, h) => h.mass < 1.02 * goal.mass ? Math.min(a, h.C) : a, 1e98) }; }; }
    if (weight) o.judge = async m => { let b; try { b = attach(job, m); } catch { return { score: 1e9, sf: 0 }; } let S; try { S = sound(await study(b, nBase)); } catch { return { score: 1e9, sf: 0 }; } const w = warm(S, m.keep, limits), self = places(S, S); let R; for (let i = 0; i < 4; i++) { R = await S.evaluate(w, { tol: 1e-3 }); await tick(); if (i < 2) S.orient(w, R); if (i === 0 && S.nang > 1) continue; if (R.sf >= 0.985 * p.sf || !repair(S, w, S, R, self, p.sf, limits)) break; } const q = { mass: S.mass(w), sf: R.sf, sup: propVolume(S) * mat.rho / 1000 }; const lack = Math.max(1, p.sf / R.sf); /* what the missing strength will cost. A body with little left of it is weak in a few spots, which take little to mend, unless a branch is missing altogether */ q.score = q.mass * (p.build === 'extreme' ? Math.pow(Math.min(lack, 2), 0.35) * Math.pow(Math.max(1, lack / 2), 2) : Math.pow(lack, 1.2)) + o.props * q.sup; if (globalThis.process?.env?.WOLFF_LOG) console.log('    body', q.mass.toFixed(2), 'g, safety', q.sf.toFixed(2), 'supports', (0.15 * q.sup).toFixed(2), 'g', 'score', q.score.toFixed(2)); return q; };
    made = await shape(job, o, async q => { say({ type: 'iter', stage: q.stage, f: q.f, mass: q.mass, sf: q.sf, start: q.start, starts: q.starts }); if (n++ % (q.S.ne > 60000 ? 2 : 1) === 0) await say({ type: 'field', F: preview(q.S, q.phi) }); else await tick(); }, tick);
    if (made.info.lost > 0.01 * vol * made.ratio) warn.push({ code: 'pieces' });
    // branches that broke on the way, or never got anywhere, end in the air and carry nothing: off they go
    if (weight && !(swift && p.build !== 'extreme')) for (let i = 0, was = null; i < 5; i++) {
      const S = sound(await study(attach(job, made), nBase)), w = warm(S, made.keep, limits), R = await S.evaluate(w, { tol: 1e-3 }), dead = idle(S, R, p.sf, p.build === 'extreme' ? [0.1, 0.45] : [0.04, 0.3], (2.5 * member / S.g.h) ** 3); await tick(); if (globalThis.process?.env?.WOLFF_LOG) console.log('    idle', dead.length, S.mass(w).toFixed(2), 'g, safety', R.sf.toFixed(2));
      if (was && R.sf < Math.min(0.88 * was.sf, 0.95 * p.sf)) { made = was.made; break; } if (!dead.length || i === 4 || dead.length === was?.n) break; was = { made, sf: R.sf, n: dead.length };
      let M; try { M = await trim(made, dead); sound(await study(attach(job, M), nBase)); } catch { break; } if (M === made || M.info.lost > made.info.lost + 0.01 * vol) break; made = M;
    }
    body = attach(job, made); await say({ type: 'body', mesh: made.mesh });
  }

  // 2. the infill inside it
  let S = made ? await study(body, nFinal) : nFinal > 1.2 * S0.ne ? await study(job, nFinal) : S0; if (made) rest(); say({ type: 'info', voxels: S.ne, h: S.g.h });
  const it = q => say({ type: 'iter', stage: 'infill', f: q.f, mass: q.mass, sf: q.sf });
  let r, source = 'graded'; const note = (n, s) => globalThis.process?.env?.WOLFF_LOG && console.log('   ', n, S.mass(s).toFixed(2), 'g');
  const quick = () => optimize(S, { ...goal, iterations: swift ? 11 : 18 }, async q => it({ f: 0.5 * (q.it + 1) / (swift ? 11 : 18), mass: q.mass, sf: q.sf })), its = swift ? 9 : p.precision === 'fast' ? 16 : 28, fine1 = (q, a) => it({ f: a + (1 - a) * (q.it + 1) / q.n, mass: q.mass, sf: q.sf });
  if (weight && made) {
    // starts from the walls and infill found together with the shape. If they reach their limit somewhere before the part is
    // strong enough, the shape gets more material exactly there
    let R, best = null, last = null; const rounds = swift ? 2 : p.precision === 'fast' ? 4 : 7;
    for (let k = 0; k < rounds; k++) {
      const w = from && !k ? hold(transfer(from.S, from.s, S), S, limits) : last?.r.met ? hold(transfer(last.S, last.r.state, S), S, limits) : warm(S, made.keep, limits), self = places(S, S); let was = 0;
      for (let i = 0; i < 9; i++) { R = await S.evaluate(w, { tol: 5e-4 }); await it({ f: 0.03 * i, mass: S.mass(w), sf: R.sf }); note('warm ' + R.sf.toFixed(3), w); if (i < 3) S.orient(w, R); if (i === 0 && S.nang > 1) continue; if (R.sf >= 0.985 * p.sf || (i > 3 && R.sf < 1.03 * was) || !repair(S, w, S, R, self, p.sf, limits)) break; was = R.sf; }
      const m0 = S.mass(w), weak = R.sf < 0.985 * p.sf ? overloaded(S, R, p.sf) : [];
      r = await grade(S, { state: w, mass: m0, sf: R.sf, met: false }, { sf: p.sf, iterations: its, tick, ceiling: best?.mass }, q => fine1(q, 0.3)); note('graded ' + r.met + ' ' + r.history.map(q => q.mass.toFixed(1) + '/' + q.sf.toFixed(2)).join(' '), r.state);
      if (!r.met && last && r.sf < 0.8 * p.sf && r.sf < 1.1 * last.r.sf) { best ||= { r, S, made, body }; break; } // no use going on
      const score = q => q.r.met ? q.r.mass : 1e6 / q.r.sf, was1 = best && score(best); last = { r, S, made, body }; if (!best || score(last) < was1) best = { ...last, mass: r.met ? r.mass : undefined }; else if (r.met || k > 3) break; if (r.met && was1 && was1 < 1e5 && score(last) > 0.985 * was1) break;
      // where walls and infill were at their limit the body itself gets more section, and the inside is graded again. Worth
      // trying whenever the grading had to add much weight elsewhere to make up for it
      if (!weak.length || k === rounds - 1 || (r.met && r.mass < 1.04 * m0)) break; note('weak ' + weak.length + ' ' + where(weak), w); made = await thicken(made, weak, Math.max(0.7, 0.75 * made.info.h)); body = attach(job, made); await say({ type: 'body', mesh: made.mesh }); S = await study(body, nFinal);
    }
    ({ r, S, made, body } = best);
    if (!r.met) { const q = await quick(); if (q.met) r = await grade(S, q, { sf: p.sf, iterations: its, tick }, z => fine1(z, 0.5)); else if (q.sf > r.sf) r = q; }
    if (!from && plain.met && (!r.met || r.mass > HEAVIER * plain.mass)) { // the new shape is clearly worse than the original with graded infill: check that one properly and keep the lighter
      const S1 = await study(job, nFinal), was = S; S = S1; let q = await quick(); if (q.met) q = await grade(S, q, { sf: p.sf, iterations: its, tick }, z => fine1(z, 0.5)); note('original ' + q.met, q.state);
      if (q.met && (!r.met || q.mass < r.mass)) { r = q; made = null; body = job; warn.push({ code: 'kept' }); await say({ type: 'body', mesh: job.mesh }); } else S = was;
    }
  } else if (made) { // stiffest part for a given weight: keep the original shape if its closed box is stiffer, as it often is
    r = await quick(); if (!from) { const S1 = await study(job, nFinal), was = S; S = S1; const q = await quick(); if (q.history.at(-1).C < r.history.at(-1).C) { r = q; made = null; body = job; warn.push({ code: 'keptStiff' }); await say({ type: 'body', mesh: job.mesh }); } else S = was; }
  } else { r = await quick(); if (weight) r = await grade(S, r, { sf: p.sf, iterations: its, tick }, q => fine1(q, 0.5)); }
  note('graded', r.state);
  // 3. printable: whole beads only, then give back the strength lost by rounding
  let s = copy(r.state), R; const check = step('check', 0, 0.35), beads = () => { if (limits.bead) for (const e of S.surf) { const n = Math.max(p.walls, Math.min(Math.max(p.walls, p.wallsMax), Math.ceil(s.t[e] / limits.bead - 0.3))); if (!S.noskin[e]) s.t[e] = n * limits.bead; } };
  const restore = async (sf, n) => { for (let k = 0; k < n; k++) { R = await S.evaluate(s, { tol: 3e-4 }); await check(k / n); const q = sf / R.sf; if (!weight || (q < 1.005 && (q > 0.97 || k > 2))) break; const g = Math.min(1.25, Math.max(0.9, Math.pow(q, 0.8))); let moved = false; for (let e = 0; e < S.ne; e++) { const v = Math.min(limits.rmax, Math.max(limits.rmin, s.r[e] * (g < 1 ? g : 1 + (g - 1) * Math.min(1, 0.35 + R.fi[e] * sf)))); if (Math.abs(v - s.r[e]) > 1e-4) moved = true; s.r[e] = v; } if (g > 1.01 && limits.bead) for (const e of S.surf) { if (!S.noskin[e] && R.fs[e] * sf > 1.02 && s.t[e] < limits.tmax - 0.01) { s.t[e] += limits.bead; moved = true; } } if (!moved) break; } };
  // the same design on a finer model: says how far the numbers depend on the voxels
  let fine = null; const enough = swift ? 0.955 : 0.975, proof = async () => {
  beads(); note('beads', s); await restore(p.sf, 7); note('restored ' + R.sf.toFixed(3), s);
  let F = await study(body, nCheck), at = places(S, F), was = 0, top = null, spread = 0; const rounds = weight ? 16 : 1, body0 = body;
  const look = async (S, s, F, k) => { const RF = await F.evaluate(transfer(S, s, F), { tol: swift ? 4e-4 : 1e-4, maxit: 300 }); await step('check', 0.35, 0.6)((k + 1) / rounds); note('fine ' + RF.sf.toFixed(3), s); const q = { S, s: copy(s), made, body, fine: { cells: F.ne, h: F.g.h, sf: RF.sf, C: RF.C.reduce((a, b) => a + b, 0), rounds: k } }; const ok = v => v >= enough * p.sf; if (!top || !weight || (ok(RF.sf) && ok(top.fine.sf) ? S.mass(s) < top.S.mass(top.s) : RF.sf > top.fine.sf)) top = q; return RF; };
  const bulk = async (weak, more) => { made = await thicken(made, weak, more); body = attach(job, made); const S1 = await study(body, nFinal); s = transfer(S, s, S1); S = S1; const self = places(S, S); for (let i = 0; i < 7; i++) { R = await S.evaluate(s, { tol: 5e-4 }); await tick(); if (i < 2) S.orient(s, R); if (R.sf >= p.sf || !repair(S, s, S, R, self, p.sf, limits)) break; } beads(); F = await study(body, nCheck); at = places(S, F); was = 0; note('thicker ' + R.sf.toFixed(3), s); };
  // goes back to the best design so far, with the body it belongs to
  const back = async () => { const other = top.body !== body; ({ S, made, body } = top); s = copy(top.s); was = 0; if (other) { F = await study(body, nCheck); at = places(S, F); } };
  let slim = 0; for (let k = 0; k < rounds; k++) { // the light level is content a little earlier: the last few percent cost as much time as all the rest
    const RF = await look(S, s, F, k); if (!weight || RF.sf >= 0.99 * p.sf || k === rounds - 1) break;
    // the further it goes on, the more is added each time
    const stuck = !repair(S, s, F, RF, at, p.sf * (1 + (swift ? 0.02 + 0.05 * Math.min(k, 4) : 0.03 * Math.min(k, 6))), limits) || (k > 1 && RF.sf < (swift ? 1.012 : 1.004) * was); was = RF.sf; if (!stuck) continue; if (swift && top.fine.sf >= enough * p.sf) break;
    // walls and infill can do no more there: the body itself gets more section around those points, once, and only if it is worth it
    const weak = overloaded(F, RF, p.sf), near = top.fine.sf > 0.9 * p.sf; note('spots ' + weak.length + where(weak), s);
    // almost there: a little more section right around the weak spots costs far less than stiffening everything
    if (near && made && weak.length && slim < (swift ? 1 : 2)) { slim++; await back(); await bulk(weak, Math.max(0.45, 0.45 * made.info.h)); continue; }
    if (near && spread++ < 4) { // almost there, and the weak spots are full: the load finds other ways if everything around gets a little stiffer
      await back(); const g = 1 + 1.6 * (p.sf / top.fine.sf - 1) + 0.02; for (let e = 0; e < S.ne; e++) s.r[e] = Math.min(limits.rmax, s.r[e] * Math.pow(g, spread)); continue; }
    if (!made || !weak.length || body !== body0 || near) break; await bulk(weak, Math.max(0.7, 0.75 * made.info.h));
  }
  // slender branches of a strong material bend sideways long before they break: they get thicker where they bend most
  if (weight && made && p.buckling && (p.build === 'extreme' || mat.s > 0.02 * mat.E)) for (let k = 0; k < 4; k++) {
    if (!k) ({ S, s, made, body, fine } = top); R = await S.evaluate(s, { tol: 3e-4, full: true }); const q = await sway(S, R); note('buckling ' + q.f.toFixed(2) + where(q.at), s); if (q.f >= p.sf || !q.at.length || k === 3) break;
    s = copy(s); F ||= await study(body, nCheck); await bulk(q.at, Math.max(0.5, 0.6 * made.info.h)); top = null; await look(S, s, F, rounds - 1);
  }
  ({ S, s, made, body, fine } = top); if (body !== body0) await say({ type: 'body', mesh: made.mesh });
  };
  await proof();
  if (weight && made && !from && plain.met && (fine.sf < (enough - 0.003) * p.sf || S.mass(s) > HEAVIER * plain.mass)) { // a new shape that fails the check, or ends up heavier, is not a result: try the original one
    const had = { S, s, made, body, fine, r }, ok = q => Math.min(1, q.sf / ((enough - 0.003) * p.sf)), m0 = S.mass(s); S = await study(job, nFinal); made = null; body = job; let q = await quick(); if (q.met) q = await grade(S, q, { sf: p.sf, iterations: its, tick }, z => fine1(z, 0.5));
    if (q.met) { r = q; s = copy(q.state); await proof(); } if (q.met && (ok(fine) > ok(had.fine) || (ok(fine) === ok(had.fine) && S.mass(s) < m0))) { warn.push({ code: 'kept' }); await say({ type: 'body', mesh: job.mesh }); } else ({ S, s, made, body, fine, r } = had);
  }
  neat(S, s, limits); R = await S.evaluate(s, { tol: 1e-5, full: true, maxit: 400 }); const shown = S.drawn; await step('check', 0.6, 0.7)(1);
  const mass = S.mass(s), C = R.C.reduce((a, b) => a + b, 0), cases = [];
  for (let i = 0; i < shown.length; i++) {
    const c = shown[i]; let b = null; if (p.buckling) { try { const q = await bucklingFactor(S, R.sig[i]); b = Number.isFinite(q.factor) ? Math.min(q.factor, 999) : 999; } catch { b = null; } }
    cases.push({ name: c.name, dmax: R.dmax[i], buckling: b, total: c.total, lean: await lean(S, s, c, tick) }); await step('check', 0.7, 0.9)((i + 1) / shown.length);
  }
  // the lower of the two readings is the one to trust
  const sf = fine ? Math.min(R.sf, fine.sf) : R.sf, met = !weight || sf >= p.sf * (enough - 0.005), bmin = Math.min(...cases.map(c => c.buckling ?? 999));
  if (weight && !met) warn.push({ code: 'short', sf, goal: p.sf }); else if (weight && sf > p.sf * 1.08) warn.push({ code: 'atMinimum', sf });
  if (bmin < p.sf) warn.push({ code: 'buckling', f: bmin }); if (R.res > 1e-3) warn.push({ code: 'precision' }); if (weight && made && plain.met && mass > 1.03 * plain.mass) warn.push({ code: 'shapeHeavier', mass: plain.mass });
  const slant = cases.filter(c => c.lean).map(c => c.lean[0].sf); if (weight && met && !p.lean && slant.length && Math.min(...slant) < 0.8 * Math.min(sf, p.sf)) warn.push({ code: 'lean', sf: Math.min(...slant) });
  if (p.pattern === 'lines' && zShare(R, S) > 0.45) warn.push({ code: 'linesVertical' });
  const paths = shown.map((_, i) => loadPaths(S, R.sig[i]));
  const result = { mass, sf, sfModel: R.sf, met, C, cases, source, warn, voxels: S.ne, h: S.g.h, fine, plain, shape: made ? { ratio: made.ratio, ...made.info } : null, cycles: p.cycles || 0, fatigue: S.ff, solid: vol * mat.rho / 1000, bodySolid: S.vol * mat.rho / 1000, history: r.history.map(h => ({ mass: h.mass, sf: h.sf })), base,
    sameSf: { density: massFor(base.density, 'sf', Math.min(sf, p.sf)), walls: massFor(base.walls, 'sf', Math.min(sf, p.sf)) }, sameMass: { C: valueAt(base.density, 'C', mass), Cw: valueAt(base.walls, 'C', mass), sf: valueAt(base.density, 'sf', mass) }, split: split(S, s), paths };
  // job.later: the lines to print are drawn afterwards, see lines(), so that nobody has to wait for them to see the result
  let tp = null; if (printed(p)) { if (job.later) result.later = true; else { tp = await pathFor(S, s, p, step('path')); result.print = bill(tp, p, mat); } }
  result.seconds = (Date.now() - t0) / 1000; result.fields = fields(S, s, R); result.finish = made ? made.keep.finish : null; rest();
  // the solver is not needed any more: what is left is enough for the exports and for another finish of the surface
  S.slim(); if (made) made.keep.S.slim(); return { S, s, R: { fi: R.fi }, tp, result, limits, mat, job: body, made, origin, ref: { base, plain, vol, mass: goal.mass } };
}

// What the lines add up to: grams by kind, time
function bill(tp, p, mat) { const v = volumes(tp).map(x => x * mat.rho / 1000); return { wall: v[0] + v[1], extra: v[2], solid: v[3], infill: v[4], support: v[6] + v[7], total: v[0] + v[1] + v[2] + v[3] + v[4], layers: tp.layers.length, minutes: printTime(tp, { machine: p.machine, pace: p.pace, mat, w: p.w }) }; }
// Every line to print of a finished design
export async function lines(d, say = async () => {}) { if (d.tp) return d.tp; const p = d.origin.p; d.tp = await pathFor(d.S, d.s, p, f => say({ type: 'progress', stage: 'open', f })); d.result.print = bill(d.tp, p, d.mat); delete d.result.later; return d.tp; }

// Densities in 255 steps, so that a saved design is exactly the one that was checked
function neat(S, s, L) { const k = 255 / (L.rmax - L.rmin); for (let e = 0; e < S.ne; e++) s.r[e] = L.rmin + Math.round((Math.min(L.rmax, Math.max(L.rmin, s.r[e])) - L.rmin) * k) / k; }
const pathFor = (S, s, p, say) => buildToolpath(S, s, { w: p.w, lh: p.lh, first: Math.max(0.2, p.lh), nmin: p.walls, nmax: Math.max(p.walls, p.wallsMax), skins: p.skins, supports: true }, say), printed = p => p.tech === 'fdm' && PATTERNS[p.pattern].tech.includes('fdm');

// What a finished design comes back from: the drawing, the density of the shape, walls and infill. All the rest follows from
// these, step by step and without optimising again. Voxel values are written on their full grid
export function plant(d) {
  const { S, s, made, origin, ref, result } = d, { fields: _f, paths: _p, ...numbers } = result, { mesh, face, ...job } = origin, L = d.limits, onGrid = (Q, T, f) => { const g = Q.g, a = new T(g.nx * g.ny * g.nz); for (let e = 0; e < Q.ne; e++) a[Q.fem.eg[e]] = f(e); return a; }, k = made?.keep, k8 = 255 / (L.rmax - L.rmin);
  return box({ v: 1, job: { ...job, from: undefined, later: undefined }, ref, result: numbers, final: S.o.target, seen: S.g, made: k ? { target: k.S.o.target, clear: k.S.o.clear, seen: k.S.g, finish: k.finish, member: k.member, feet: k.feet, own: k.own, info: k.info } : null },
    { pos: mesh.pos, tri: mesh.tri, face, r: onGrid(S, Uint8Array, e => Math.round((s.r[e] - L.rmin) * k8)), t: onGrid(S, Float32Array, e => S.col[e] === e ? s.t[e] : 0), a: onGrid(S, Uint8Array, e => s.a[e]), q: onGrid(S, Uint8Array, e => s.q[e]), ...(k ? { phi: onGrid(k.S, Uint8Array, e => Math.round(255 * k.phi[e])), solid: onGrid(k.S, Uint8Array, e => k.solid?.[e] ? 1 : 0) } : {}) });
}
// views: also work out again what the 3D views show; `early` gets them before the toolpath is drawn. path: whether to draw it at all
export async function revive(bytes, { views = true, path = true, early = null, say = async () => {} } = {}) {
  const { head: h, arrays: A } = unbox(bytes), origin = { ...h.job, mesh: { pos: A.pos, tri: A.tri }, face: A.face }, p = origin.p, limits = limitsFor(p), mat = material(p), job = origin, more = { member: memberFor(p, bounds(origin.mesh).size), lean: leans(p) }, step = (stage, f) => say({ type: 'progress', stage, f });
  // voxel values by place: the grid is the same, unless another browser rounds differently
  const read = (Q, g, a) => { const q = Q.g, same = q.nx === g.nx && q.ny === g.ny && q.nz === g.nz, o = new Float32Array(Q.ne); for (let e = 0; e < Q.ne; e++) { const c = Q.fem.eg[e]; if (same) { o[e] = a[c]; continue; } const i = [c % q.nx, Math.floor(c / q.nx) % q.ny, Math.floor(c / q.nx / q.ny)].map((v, k) => Math.max(0, Math.min([g.nx, g.ny, g.nz][k] - 1, Math.floor((q.org[k] + (v + .5) * q.h - g.org[k]) / g.h)))); o[e] = a[i[0] + g.nx * (i[1] + g.ny * i[2])]; } return o; };
  let made = null, body = job; await step('open', 0.05);
  if (h.made) {
    const m = h.made, tags = tagFaces(job), dom = p.shape === 'grow' && job.grow ? await envelope(job, tags, job.grow) : { mesh: job.mesh, patch: tags.tag }, S = new Study({ ...more, mesh: dom.mesh, ...retag(job, tags, dom.patch), mat, pattern: p.pattern === 'lines' ? 'gyroid' : p.pattern, target: m.target, limits, cycles: p.cycles, useBuckling: p.buckling, clear: m.clear }); await S.init(); await step('open', 0.25);
    made = await redraw({ finish: m.finish, member: m.member, feet: m.feet, job, tags, dom, S, t: null, r: null, phi: read(S, m.seen, A.phi).map(v => v / 255), solid: Uint8Array.from(read(S, m.seen, A.solid)), own: m.own, info: m.info }); body = attach(job, made); await step('open', 0.5);
  }
  const S = new Study({ ...more, mesh: body.mesh, fixed: body.fixed, open: body.open || [], keep: body.keep || [], cases: body.cases, mat, pattern: p.pattern, target: h.final, limits, cycles: p.cycles, useBuckling: p.buckling }); await S.init(); if (made) sound(S); await step('open', 0.65);
  const k = (limits.rmax - limits.rmin) / 255, s = S.uniform(limits.rmin, limits.tmin), r = read(S, h.seen, A.r), t = read(S, h.seen, A.t), a = read(S, h.seen, A.a), q = read(S, h.seen, A.q); for (let e = 0; e < S.ne; e++) { s.r[e] = limits.rmin + r[e] * k; s.a[e] = a[e]; s.q[e] = q[e]; if (S.col[e] === e) s.t[e] = S.noskin[e] ? 0 : t[e] || limits.tmin; }
  if (made) { made.keep.t = resample(S, transfer(S, s, S).t, made.keep.S); made.keep.r = resample(S, s.r, made.keep.S); }
  const result = h.result; let R = null; if (views) { R = await S.evaluate(s, { tol: 1e-3, full: true, maxit: 400 }); result.fields = fields(S, s, R); result.paths = S.drawn.map((_, i) => loadPaths(S, R.sig[i])); } if (views && early) await early(result, body.mesh);
  const tp = path && printed(p) ? await pathFor(S, s, p, f => step('open', 0.85 + 0.15 * f)) : null; if (tp) { result.print ||= bill(tp, p, mat); delete result.later; } rest(); S.slim(); if (made) made.keep.S.slim();
  return { S, s, R: R && { fi: R.fi }, tp, result, limits, mat, job: body, made, origin, ref: h.ref };
}

// A body that came apart would be judged by the piece without the load, which of course never breaks
function sound(S) { if (!S.nfixed || S.drawn.some(c => !c.gravity && Math.hypot(...c.total) < 1e-9 && !c.loads.some(l => ['moment', 'pressure', 'normal'].includes(l.kind)))) throw new Problem('lostFaces'); return S; }
function attach(job, m) { const b = { ...job, mesh: m.mesh, fixed: m.fixed, cases: m.cases, open: m.open, keep: m.keepFaces || [] }; if (!b.fixed.some(f => f.tris.length) || !b.cases.every(c => c.loads.every(l => !l.tris || l.tris.length))) throw new Problem('lostFaces'); return b; }
// Walls and infill of the shape stage, read on the model of the finished body
function warm(S, k, limits) { const t = resample(k.S, k.t, S), r = resample(k.S, k.r, S), w = S.uniform(limits.rmin, limits.tmin); for (let e = 0; e < S.ne; e++) { w.r[e] = Math.min(limits.rmax, Math.max(limits.rmin, r[e])); if (S.col[e] === e && !S.noskin[e]) w.t[e] = Math.min(limits.tmax, Math.max(S.pad[e] ? limits.pad : limits.tmin, t[e])); } return w; }
// Centres of the voxels that really are too weak. A graded design works close to its limit everywhere, so only those clearly
// above it count: material added elsewhere would be dead weight
function overloaded(S, R, sf) { let top = 0; for (let e = 0; e < S.ne; e++) if (!S.hot[e]) top = Math.max(top, R.fi[e] * sf); const cut = 1 + Math.max(0.01, 0.3 * (top - 1)), { nx, ny, h, org } = S.g, out = []; if (top < 1.01) return out; for (let e = 0; e < S.ne; e++) if (!S.hot[e] && R.fi[e] * sf > cut) { const q = S.fem.eg[e]; out.push([org[0] + (q % nx + .5) * h, org[1] + (Math.floor(q / nx) % ny + .5) * h, org[2] + (Math.floor(q / nx / ny) + .5) * h, Math.max(0, S.dep[e])]); } return out; }
// keeps a design carried over from another body within its limits
function hold(w, S, limits) { for (let e = 0; e < S.ne; e++) { w.r[e] = Math.min(limits.rmax, Math.max(limits.rmin, w.r[e])); w.t[e] = S.noskin[e] ? 0 : Math.min(limits.tmax, Math.max(S.pad[e] ? limits.pad : limits.tmin, w.t[e])); } return w; }
// for the log: extent and middle of the weak spots along x, y and z
// Smallest buckling factor over the drawn loads, and where the part bends most in that mode
async function sway(S, R) {
  let f = 999, at = []; for (let i = 0; i < S.drawn.length; i++) {
    let q; try { q = await bucklingFactor(S, R.sig[i]); } catch { continue; } if (!(q.factor < f)) continue; f = q.factor; const x = S.fem.x, m = x.heap_mark(), v = S.fem.vec(); S.fem.f64(v).set(q.mode); const en = S.fem.energy(v, v).slice(); x.heap_release(m);
    let top = 0; for (let e = 0; e < S.ne; e++) if (S.fr[e] > 0.3 && !S.pad[e]) top = Math.max(top, en[e] / S.fr[e]); at = []; for (let e = 0; e < S.ne; e++) if (S.fr[e] > 0.3 && !S.pad[e] && en[e] / S.fr[e] > 0.3 * top) { const { nx, ny, h, org } = S.g, g = S.fem.eg[e]; at.push([org[0] + (g % nx + .5) * h, org[1] + (Math.floor(g / nx) % ny + .5) * h, org[2] + (Math.floor(g / nx / ny) + .5) * h, Math.max(0, S.dep[e])]); }
  }
  return { f, at };
}
// Voxels of dead ends: next to no stress in any situation, joined to the rest of the part by a small share of their surface, and few
function idle(S, R, sf, [cut, tie], most) {
  const { nx, ny, h, org } = S.g, { eg, emap } = S.fem, st = [1, -1, nx, -nx, nx * ny, -nx * ny], low = e => !S.hot[e] && !S.pad[e] && R.fi[e] * sf < cut, seen = new Uint8Array(S.ne), out = [];
  for (let s = 0; s < S.ne; s++) { if (seen[s] || !low(s)) continue; const Q = [s]; seen[s] = 1; let tied = 0, free = 0; for (let i = 0; i < Q.length; i++) for (const d of st) { const f = emap[eg[Q[i]] + d]; if (f < 0) free++; else if (!low(f)) tied++; else if (!seen[f]) { seen[f] = 1; Q.push(f); } }
    if (Q.length > 2 && Q.length < most && tied < tie * (tied + free)) for (const e of Q) { const q = eg[e]; out.push([org[0] + (q % nx + .5) * h, org[1] + (Math.floor(q / nx) % ny + .5) * h, org[2] + (Math.floor(q / nx / ny) + .5) * h, 0.5 * h]); } }
  return out;
}
const where = L => !globalThis.process?.env?.WOLFF_LOG || !L.length ? '' : ' at ' + [0, 1, 2, 3].map(a => { const v = L.map(q => q[a]).sort((x, y) => x - y); return [v[0], v[v.length >> 1], v.at(-1)].map(x => x.toFixed(0)).join('|'); }).join('  ');
// The voxel of A in which each voxel of B lies, or the nearest one: along the surface the two models do not quite cover each other
function places(A, B) {
  const g = A.g, b = B.g, o = new Int32Array(B.ne), m = A.fem.emap, n = [g.nx, g.ny, g.nz], near = []; for (let z = -2; z < 3; z++) for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) near.push([x, y, z]); near.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
  for (let e = 0; e < B.ne; e++) { const c = B.fem.eg[e], i = [c % b.nx, Math.floor(c / b.nx) % b.ny, Math.floor(c / b.nx / b.ny)].map((v, k) => Math.max(0, Math.min(n[k] - 1, Math.floor((b.org[k] + (v + .5) * b.h - g.org[k]) / g.h)))); o[e] = m[i[0] + g.nx * (i[1] + g.ny * i[2])]; if (o[e] >= 0) continue; for (const [x, y, z] of near) { const u = i[0] + x, v = i[1] + y, w = i[2] + z; if (u < 0 || v < 0 || w < 0 || u >= n[0] || v >= n[1] || w >= n[2]) continue; const k = m[u + g.nx * (v + g.ny * w)]; if (k >= 0) { o[e] = k; break; } } } return o;
}
// Where the finer model finds a weak spot, the design gets a little more wall or infill there and nowhere else
function repair(S, s, F, RF, at, sf, limits) {
  const ne = S.ne, c = new Float32Array(ne), w = new Float32Array(ne), { nx, ny } = S.g, st = [1, nx, nx * ny]; let moved = false;
  for (let e = 0; e < F.ne; e++) { const k = at[e]; if (k < 0 || F.hot[e]) continue; if (RF.fc[e] * sf > c[k]) c[k] = RF.fc[e] * sf; if (RF.fs[e] * sf > w[k]) w[k] = RF.fs[e] * sf; }
  for (let e = 0; e < ne; e++) if (S.col[e] >= 0 && w[e] > w[S.col[e]]) w[S.col[e]] = w[e];
  const near = a => { const o = a.slice(); for (let e = 0; e < ne; e++) { const q = S.fem.eg[e]; for (const d of st) for (const z of [-d, d]) { const k = S.fem.emap[q + z]; if (k >= 0) o[e] = Math.max(o[e], 1 + 0.6 * (a[k] - 1)); } } return o; }, C = near(c), W = near(w);
  for (let e = 0; e < ne; e++) { const k = Math.max(C[e], 1 + 0.5 * (W[e] - 1)); if (k > 1.005) { const v = Math.min(limits.rmax, s.r[e] * Math.min(1.5, k)); if (v > s.r[e] * 1.0005) { s.r[e] = v; moved = true; } } if (S.col[e] === e && !S.noskin[e] && W[e] > 1.03) { const v = Math.min(limits.tmax, s.t[e] + (limits.bead || 0.15 * limits.tmin)); if (v > s.t[e] + 1e-4) { s.t[e] = v; moved = true; } } }
  return moved;
}
// A design moved to another voxel model of the same part
export function transfer(A, s, B) {
  const tf = new Float32Array(A.ne), first = s.t[A.surf[0]] || A.o.limits.tmin; for (let e = 0; e < A.ne; e++) tf[e] = A.col[e] >= 0 ? s.t[A.col[e]] : first; const r = resample(A, s.r, B), t = resample(A, tf, B), a = new Uint8Array(B.ne), q = new Uint8Array(B.ne), g = A.g, b = B.g;
  if (A.nang > 1) for (let e = 0; e < B.ne; e++) { const c = B.fem.eg[e], i = [c % b.nx, Math.floor(c / b.nx) % b.ny, Math.floor(c / b.nx / b.ny)].map((v, k) => Math.max(0, Math.min([g.nx, g.ny, g.nz][k] - 1, Math.floor((b.org[k] + (v + .5) * b.h - g.org[k]) / g.h)))), m = A.fem.emap[i[0] + g.nx * (i[1] + g.ny * i[2])]; if (m >= 0) { a[e] = s.a[m]; q[e] = s.q[m]; } }
  return { r, t, a, q };
}

// Safety factor when the load leans away from its nominal direction, by superposition of three solutions
async function lean(S, s, c, tick) {
  const F = c.loads.filter(l => l.kind === 'force'); if (!F.length) return null; const { fem, ne, fr } = S, P = S.skinShare(s).slice(), tab = new Int32Array(ne), ws = new Float32Array(ne), wc = new Float32Array(ne); for (let e = 0; e < ne; e++) { tab[e] = S.tableOf(s, e); ws[e] = P[e] > 0.02 ? P[e] : 0; wc[e] = fr[e] - P[e] > 0.02 ? fr[e] - P[e] : 0; }
  const main = { c: fem.strain(c.px, S.g.h), s: fem.strain(c.px, S.g.h, S.loc) }, side = [], mark = fem.x.heap_mark(), pb = fem.vec(), px = fem.vec();
  for (const k of [0, 1]) { const loads = F.map(l => { return { ...l, dir: sideways(l.dir)[k] }; }); fem.f64(px).fill(0); S.loadCase({ pb, loads }); const one = new Round(fem, 1); one.add(pb, px, 1e-3, 200); await one.done(); side.push({ c: fem.strain(px, S.g.h), s: fem.strain(px, S.g.h, S.loc) }); await tick(); }
  fem.x.heap_release(mark); const K = S.near(), m1 = new Uint8Array(ne), m2 = new Uint8Array(ne); for (let e = 0; e < ne; e++) { m1[e] = ws[e] && S.dep[e] < 0.75 * S.g.h ? 1 : 0; m2[e] = wc[e] ? 1 : 0; }
  const out = []; for (const deg of [10, 20]) { const t = deg * Math.PI / 180; let sf = 99; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.7071, .7071], [.7071, -.7071], [-.7071, .7071], [-.7071, -.7071]]) { const mix = f => { const o = new Float32Array(6 * ne), a = Math.cos(t), b = Math.sin(t) * u, d = Math.sin(t) * v; for (let i = 0; i < o.length; i++) o[i] = a * main[f][i] + b * side[0][f][i] + d * side[1][f][i]; return o; }, o = { fs: new Float32Array(ne), fc: new Float32Array(ne) }; failureSum(S, { ws, wc, tab, state: s, eps: mix('c'), es: mix('s'), P: 2, ref: 1, out: o, all: true }); const R = { fs: S.smooth(o.fs, P, K, m1), fc: S.smooth(o.fc, null, K, m2), fi: new Float32Array(ne) }; S.safety(R); sf = Math.min(sf, R.sf); await tick(); } out.push({ deg, sf }); } return out;
}
function split(S, s) { // how the mass is distributed: skin, infill, and the spread of the infill density
  const P = S.skinShare(s), k = S.V * S.volScale * S.mat.rho / 1000, H = new Array(12).fill(0), L = S.o.limits; let a = 0, b = 0; for (let e = 0; e < S.ne; e++) { const c = S.fr[e] - P[e]; a += P[e]; b += c * s.r[e]; if (c > 0.02) H[Math.min(11, Math.floor(12 * Math.log(s.r[e] / L.rmin) / Math.log(L.rmax / L.rmin)))] += c * S.V; } return { skin: a * k, infill: b * k, hist: H };
}
function zShare(R, S) { let z = 0, a = 0; const s = R.sig[0]; for (let e = 0; e < S.ne; e++) { z += Math.abs(s[6 * e + 2]); a += Math.abs(s[6 * e]) + Math.abs(s[6 * e + 1]) + Math.abs(s[6 * e + 2]); } return a ? z / a : 0; }

// Values for the 3D view on the study grid: utilisation, density, skin, von Mises stress, signed principal stress, energy, displacement
export function fields(S, s, R) {
  const { nx, ny, nz, h, org } = S.g, N = nx * ny * nz, mk = () => new Float32Array(N).fill(NaN), out = { nx, ny, nz, h, org: org.slice(), use: mk(), dens: mk(), skin: mk(), stress: mk(), sign: mk(), disp: [] };
  for (let e = 0; e < S.ne; e++) { const q = S.fem.eg[e]; out.use[q] = R.fi[e]; const P = R.ps[e], f = S.fr[e]; out.dens[q] = s.r[e]; out.skin[q] = S.col[e] >= 0 ? s.t[S.col[e]] : 0; let v = 0, m = 0; for (const g of R.sig) { const o = 6 * e, a = g[o], b = g[o + 1], c = g[o + 2], k = Math.sqrt(0.5 * ((a - b) ** 2 + (b - c) ** 2 + (c - a) ** 2) + 3 * (g[o + 3] ** 2 + g[o + 4] ** 2 + g[o + 5] ** 2)); if (k > v) { v = k; m = (a + b + c) >= 0 ? k : -k; } } void P; out.stress[q] = v / Math.max(0.3, f); out.sign[q] = m / Math.max(0.3, f); }
  { // a wall that crosses the voxels at a slant leaves a pattern in the map that is not in the part: every value is blended with its neighbours
    const st = [1, -1, nx, -nx, nx * ny, -nx * ny]; for (let k = 0; k < 2; k++) { const was = out.use.slice(); for (let e = 0; e < S.ne; e++) { const q = S.fem.eg[e]; let v = was[q], w = 1; for (const d of st) { const u = was[q + d]; if (u >= 0) { v += 0.5 * u; w += 0.5; } } out.use[q] = v / w; } } }
  for (const u of R.u) { const d = new Float32Array(3 * (nx + 1) * (ny + 1) * (nz + 1)).fill(NaN); for (let i = 0; i < S.fem.nn; i++) for (let a = 0; a < 3; a++) d[3 * S.fem.ng[i] + a] = u[3 * i + a]; out.disp.push(d); }
  return out;
}

// Quick ranking of every family that suits the process, on a coarse model of the part
export async function compareJob(job, say) {
  const p = job.p, list = Object.keys(PATTERNS).filter(k => PATTERNS[k].tech.includes(p.tech)), out = [];
  for (let i = 0; i < list.length; i++) {
    say({ type: 'progress', stage: 'compare', f: i / list.length, key: list[i] });
    const S = new Study({ member: memberFor(p, bounds(job.mesh).size), lean: leans(p), mesh: job.mesh, fixed: job.fixed, open: job.open, cases: job.cases, mat: material(p), pattern: list[i], target: 12000, limits: limitsFor(p), cycles: p.cycles, useBuckling: p.buckling }); await S.init();
    const mode = p.goal === 'stiffness' ? 'stiffness' : 'weight', r = await optimize(S, { mode, sf: p.sf, mass: S.mass(S.uniform(p.uniform || 0.25, limitsFor(p).tmin)), iterations: 16 }); out.push({ key: list[i], mass: r.mass, sf: r.sf, met: mode === 'stiffness' || r.met, C: r.history.at(-1).C });
    await say({ type: 'compare', list: out.slice() });
  }
  return out;
}
