// The surface workshop: sliders for the whole part, a brush for single spots, maps that show what will not print well.
// Every change is an instruction kept with the version, never a change to the triangles, so it can be undone, saved and
// drawn again at any fineness.
import { $, all, S, app, run, btn, seg, chips, slider, sized, fold, branch } from './core.js';
import { finishTo } from './pipeline.js';
import { bounds } from './geometry.js';
import { num } from './chart.js';
import { t } from './i18n.js';
import { awake } from './versions.js';

const KNOBS = [['smooth', 'edSmooth', 0, 8, 0.1], ['edge', 'edEdge', 0, 4, 0.05], ['inner', 'edInner', 0, 6, 0.1], ['slim', 'edSlim', 0, 14, 0.1], ['grow', 'edGrow', -0.8, 3, 0.05]], FINE = [['blend', 'edBlend', 0, 6, 0.1], ['cell', 'edCell', 0.3, 1.5, 0.05]], KEYS = [...KNOBS, ...FINE].map(k => k[0]);
const looks = q => { const f = { slim: 0, gap: 0, ...finishTo(q.p, branch(q.ui, q.mesh)) }, r = (v, k) => Math.round(v / k) * k, by = (a, b, c, d) => ({ ...f, smooth: r(a * f.smooth, 0.1), edge: r(b * f.edge, 0.05), inner: r(c * f.inner, 0.1), blend: r(d * f.blend, 0.1) }); return { edCrisp: by(0.5, 0.6, 0.5, 0.5), edPrint: f, edSoft: by(2, 1.5, 1.8, 1.4), edFluid: by(4.5, 2, 3, 1.8) }; };
const like = (a, b) => KEYS.every(k => Math.abs(a[k] - b[k]) < 1e-6), copy = v => ({ slim: 0, gap: 0, ...v, dabs: v.dabs ? v.dabs.slice() : [] });
const same = (a, b) => KEYS.every(k => a[k] === b[k]) && (a.dabs?.length || 0) === (b.dabs?.length || 0) && (a.dabs || []).every((d, i) => d === (b.dabs || [])[i]);

export function open() {
  const r = run(), v = copy(r.result.finish); S.edit = { v, first: copy(v), tab: 'all', tool: 'soft', size: Math.round(Math.max(4, Math.min(16, Math.max(...bounds(r.mesh || r.body).size) * 0.08))), force: 0.5, mirror: '', map: 'plain', past: [], next: [], level: {}, wait: true, thinAt: r.p.tech === 'fdm' ? 2 * r.p.w : Math.max(0.6, 0.75 * r.p.wall) }; S.before = false; app.view.spin = false; app.fresh(); app.draw(false);
  awake(r).then(() => { if (S.edit && run() === r) refresh(); }).catch(e => { S.error = app.problem(e); app.draw(); });
}
export function close() { const e = S.edit; clearTimeout(e?.timer); S.edit = null; const v = app.view; v.hand = null; v.felt = null; v.tipAt(null); app.fresh(); }
export const changed = () => !!S.edit && !same(S.edit.v, S.edit.first);

export function panel() {
  const e = S.edit, p = run().p, L = looks(run()), n = e.v.dabs.length;
  return `<div class="head"><h1>${t('edTitle')}</h1><div class="undo"><button data-act="edundo" id="edundo" aria-label="${t('undo')}" title="${t('undo')}" ${e.past.length ? '' : 'disabled'}><svg viewBox="0 0 20 20"><path d="M7 4L3 8l4 4M3 8h8a5 5 0 010 10H8"/></svg></button><button data-act="edredo" id="edredo" aria-label="${t('redo')}" title="${t('redo')}" ${e.next.length ? '' : 'disabled'}><svg viewBox="0 0 20 20"><path d="M13 4l4 4-4 4M17 8H9a5 5 0 000 10h3"/></svg></button></div></div>
  ${seg('edtab', [['all', t('edAll')], ['brush', t('edBrush') + (n ? ' •' : '')]], e.tab)}
  ${e.tab === 'all' ? `${chips('look', Object.keys(L).map(k => [k, t(k)]), k => like(L[k], e.v))}<div class="slides">${KNOBS.map(([k, w, lo, hi, st]) => slider('knob', k, t(w), t(w + 'T'), lo, hi, st, e.v[k], 'mm')).join('')}</div>${fold('edfine', t('edMore'), `<div class="slides">${FINE.map(([k, w, lo, hi, st]) => slider('knob', k, t(w), t(w + 'T'), lo, hi, st, e.v[k], 'mm')).join('')}</div>`)}`
    : `<div class="tools3" role="radiogroup">${[['soft', '<path d="M4 30c8 0 8-14 16-14s8 14 16 14 8-14 16-14 6 8 8 10"/>'], ['add', '<path d="M4 32h14c4 0 4-16 14-16s10 16 14 16h14"/><path class="r" d="M32 4v7M28.500 7.500h7"/>'], ['cut', '<path d="M4 16h14c4 0 4 16 14 16s10-16 14-16h14"/><path class="r" d="M28.500 7.500h7"/>']].map(([k, d]) => `<button role="radio" data-act="edtool:${k}" aria-checked="${e.tool === k}"><svg viewBox="0 0 64 40">${d}</svg>${t('br_' + k)}</button>`).join('')}</div><p class="note">${t('edBrushT')}</p><div class="slides">${slider('brush', 'size', t('brSize'), '', 2, 40, 1, e.size, 'mm')}${slider('brush', 'force', t('brForce'), '', 0.1, 1, 0.05, e.force, '').replace(/(<output[^>]*>)[^<]*/, `$1${num(100 * e.force, 0)}%`)}</div><div class="field"><span>${t('brMirror')}</span>${seg('edmirror', [['', t('no')], ['0', 'X'], ['1', 'Y'], ['2', 'Z']], e.mirror)}</div>${n ? btn('edclean', t('brClean'), 'link') : ''}`}
  <div class="health" id="health">${health()}</div>${fold('ednow', t('edNow'), `<p class="note">${t('edNowT')}</p><div class="row">${btn('skinout:stl', 'STL')}${btn('skinout:3mf', '3MF')}</div>`)}`;
}
// what the printer will think of it
function health() {
  const e = S.edit, p = run().p; if (e.wait || !e.now) return `<p class="note">${t('edWork')}…</p>`; const n = e.now, d = 100 * (n.volume / (e.level[n.key] || e.level.live || n.volume) - 1), row = (ok, a, b) => `<li class="${ok ? 'ok' : 'bad'}"><span>${a}</span><b>${b}</b></li>`;
  return `<ul>${row(n.bodies === 1, t('hOne'), n.bodies === 1 ? t('yes') : t('hApart', { n: n.bodies }))}${row(n.thin < 0.4, t('hThin', { v: num(e.thinAt, 1) }), n.thin < 0.05 ? t('hNone') : num(n.thin, 1) + '%')}${p.tech === 'sls' ? '' : row(true, t('hOver'), num(n.over, 0) + '%')}${row(Math.abs(d) < 12, t('hVol'), Math.abs(d) < 0.3 ? t('hSame') : (d > 0 ? '+' : '−') + num(Math.abs(d), 1) + '%')}</ul>${p.tech === 'fdm' && e.v.edge < p.w ? `<p class="note">${t('edThin', { v: num(p.w, 2) })}</p>` : ''}${n.bodies > 1 ? `<p class="warn">${t('edApart')}</p>` : ''}`;
}
const tell = () => { if ($('health')) $('health').innerHTML = health(); for (const [k, L] of [['edundo', 'past'], ['edredo', 'next']]) if ($(k)) $(k).disabled = !S.edit[L].length; };
export const foot = () => btn('edapply', t('edApply'), 'primary', changed() ? '' : 'disabled') + btn('edcancel', t('cancel'), 'line');
export const maps = () => ['plain', 'thin', ...(run().p.tech === 'sls' ? [] : ['over'])].map(k => `<button data-act="edmap:${k}" aria-pressed="${S.edit.map === k}">${t('map_' + k)}</button>`).join('') + `<button data-act="before" aria-pressed="${!!S.before}">${t('before')}</button>`;
export const legend = () => { const e = S.edit, k = (c, s) => `<span style="--c:${c}">${s}</span>`; return e.map === 'plain' ? '' : `<div class="key" style="justify-content:center">${e.map === 'thin' ? k('#e5383b', t('mThin', { v: num(e.thinAt, 1) })) + k('#e0a83a', t('mSlim', { v: num(2 * e.thinAt, 1) })) : k('#4f7fa8', t('mOver'))}</div>`; };

/* ---------- the live surface ---------- */
// one request at a time, coarse while something moves, finer as soon as it rests
export function refresh(fine = false) {
  const e = S.edit, r = run(); if (!e || !r.worker) return; if (e.asked) { e.again = true; return; } const size = Math.max(...bounds(r.mesh).size), live = Math.max(0.6, Math.min(1.7, size / 105)), cell = fine ? Math.max(e.v.cell, 0.62 * live) : live, key = fine ? 'fine' : 'live'; e.asked = true; if (!e.now) e.wait = true; clearTimeout(e.timer);
  r.worker.postMessage({ type: 'skin', id: r.id, seq: key, finish: copy(e.v), cell, thick: 3 * e.thinAt, field: true });
}
export function skinned(m) {
  const e = S.edit; if (!e || m.id !== S.run) return; e.asked = false; if (e.level[m.seq] === undefined && same(e.v, e.first)) e.level[m.seq] = m.volume; e.mesh = m; app.view.felt = m.field; const N = m.mesh.nor, P = m.mesh.pos, T = m.mesh.tri; let low = Infinity; for (let i = 2; i < P.length; i += 3) if (P[i] < low) low = P[i];
  // shares by surface, not by number of points
  let a = 0, thin = 0, over = 0; for (let i = 0; i < T.length; i += 3) { const [x, y, z] = [T[i], T[i + 1], T[i + 2]], u = [0, 1, 2].map(k => P[3 * y + k] - P[3 * x + k]), v = [0, 1, 2].map(k => P[3 * z + k] - P[3 * x + k]), c = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); a += c; if (m.thin[x] < e.thinAt) thin += c; if (N[3 * x + 2] < -0.72 && P[3 * x + 2] > low + 0.6) over += c; }
  e.now = { volume: m.volume, bodies: m.bodies, thin: 100 * thin / a, over: 100 * over / a, key: m.seq, low }; e.wait = false; show(); tell(); if (e.again) { e.again = false; return refresh(); } clearTimeout(e.timer); if (m.seq === 'live') e.timer = setTimeout(() => { if (app.view.stroke) return; refresh(true); }, 450);
}
function show() { // the surface with the chosen map on it
  const e = S.edit, m = e.mesh; if (!m) return; const n = m.mesh.nor.length / 3; let C = null; if (e.map !== 'plain') { C = new Float32Array(3 * n); const lin = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255); return c.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, body = lin('#c4c0b6'), red = lin('#e5383b'), amber = lin('#e0a83a'), blue = lin('#4f7fa8'), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), sm = (a, b, x) => { const q = Math.max(0, Math.min(1, (x - a) / (b - a))); return q * q * (3 - 2 * q); };
    for (let i = 0; i < n; i++) { let c; if (e.map === 'thin') { const w = m.thin[i] / e.thinAt; c = w < 1 ? red : w < 1.35 ? mix(red, amber, (w - 1) / 0.35) : mix(amber, body, sm(1.35, 2.2, w)); } else c = mix(body, blue, m.mesh.pos[3 * i + 2] > e.now.low + 0.6 ? sm(0.62, 0.78, -m.mesh.nor[3 * i + 2]) : 0); C[3 * i] = c[0]; C[3 * i + 1] = c[1]; C[3 * i + 2] = c[2]; } }
  app.view.growing(m.mesh, C); app.view.keepGhost = !!S.before; app.view.show('live');
}
// the brush listens to the stage only while its tab is open
export function hold() {
  const e = S.edit, v = app.view; v.hand = e && e.tab === 'brush' ? hand : null; if (e) v.tipR = e.size; if (!v.hand) v.tipAt(null);
}
let last = null; const hand = {
  start(at) { const e = S.edit; e.trace = copy(e.v); last = null; hand.move(at); },
  move(at) {
    const e = S.edit, step = 0.33 * e.size; if (last && Math.hypot(...at.p.map((v, k) => v - last[k])) < step) return; if (e.v.dabs.length > 4000) return; last = at.p; const a = Math.round((e.tool === 'soft' ? 0.55 * e.force : 0.11 * e.force * e.size) * 1000) / 1000, one = p => ({ p: p.map(v => Math.round(v * 100) / 100), r: e.size, k: e.tool, a }), b = bounds(run().mesh), add = [one(at.p)];
    if (e.mirror !== '') { const k = +e.mirror, q = at.p.slice(); q[k] = b.lo[k] + b.hi[k] - q[k]; add.push(one(q)); } e.v = { ...e.v, dabs: [...e.v.dabs, ...add] }; refresh();
  },
  end(undo) { const e = S.edit; if (!e?.trace) return; if (undo) e.v = e.trace; else { e.past.push(e.trace); e.next = []; } e.trace = null; refresh(); tell(); app.foot(); }
};
const mark = () => { const e = S.edit; e.past.push(e.held || copy(e.v)); e.held = null; e.next = []; if (e.past.length > 80) e.past.shift(); };

export const ACTIONS = {
  edtab: k => { S.edit.tab = k; app.draw(); hold(); }, edtool: k => { S.edit.tool = k; app.draw(); }, edmirror: (k = '') => { S.edit.mirror = k; app.draw(); }, edmap: k => { S.edit.map = k; app.stage(); show(); },
  look: k => { mark(); S.edit.v = { ...looks(run())[k], dabs: S.edit.v.dabs }; app.draw(); refresh(); }, edclean: () => { mark(); S.edit.v = { ...S.edit.v, dabs: [] }; app.draw(); refresh(); },
  edundo: () => { const e = S.edit; if (!e.past.length) return; e.next.push(copy(e.v)); e.v = e.past.pop(); app.draw(); refresh(); }, edredo: () => { const e = S.edit; if (!e.next.length) return; e.past.push(copy(e.v)); e.v = e.next.pop(); app.draw(); refresh(); }
};
export function slide(x) { // a slider of this panel moves
  const e = S.edit, d = x.dataset; if (d.brush) { e[d.brush] = +x.value; $(`brush_${d.brush}_v`).textContent = d.brush === 'size' ? sized(x.value, 1, 'mm') : num(100 * x.value, 0) + '%'; app.view.tipR = e.size; return; }
  e.held ||= copy(e.v); e.v = { ...e.v, [d.knob]: +x.value }; const o = [...KNOBS, ...FINE].find(q => q[0] === d.knob); $(`knob_${d.knob}_v`).textContent = sized(x.value, o[4], 'mm'); const L = looks(run()); for (const b of all('[data-act^="look:"]')) b.setAttribute('aria-pressed', like(L[b.dataset.act.slice(5)], e.v)); refresh(); app.foot();
}
export function slid(x) { if (x.dataset.knob && S.edit?.held) { mark(); tell(); } } // released: one step to undo
export const result = () => copy(S.edit.v);
