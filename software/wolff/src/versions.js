// Versions of a part: keeping them, bringing them back, and putting them side by side.
import { S, app, btn, seg, day, hours, mat, toJob, rangeOf, partName, runName, NAMES, LABEL, MODELS, total, moves, isDone, loadsKey, sized, LIBRARY } from './core.js';
import { LANES } from './runs.js';
import { newId, clean } from './library.js';
import { unbox } from './box.js';
import { survey, claim } from './select.js';
import { num, grams, esc } from './chart.js';
import { t } from './i18n.js';

/* ---------- keeping ---------- */
// every finished version is kept at once. What the page needs to show it later goes into its card; the rest is in the seed
export function keep(r) {
  if (r.saved || !r.seed) return; r.saved = newId(); const { fields, paths, ...numbers } = r.result; r.thumb = app.view.thumb(r.body, 150, 108, 'image/webp');
  const card = { id: r.saved, project: r.project, no: r.no, name: r.name, title: r.title || '', model: r.model ? { key: r.model.key, values: r.model.values } : null, ui: r.ui, option: r.option, touchUp: !!r.touchUp, kinds: r.fixed.map(f => f.kind), setup: (r.cases0raw || r.setup).map(c => ({ grav: c.grav, loads: c.loads.map(({ preset, kind, value, dir, way, edited }) => ({ preset, kind, value, dir, way, edited: !!edited })) })), result: numbers, thumb: r.thumb };
  app.library.add(JSON.parse(JSON.stringify(card)), r.seed, { body: r.body, fields, paths, path: r.path }).catch(e => console.warn('keep', e));
}
const picture = s => /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s || '') ? s : '';
// a card from the library as a version in the list. Its body comes later, when somebody looks at it
export function recall(m) {
  const had = app.runs.list.find(r => r.saved === m.id); if (had) return had; const p = toJob(m.ui);
  return app.runs.restore({ saved: m.id, project: m.project, no: m.no, name: m.name, title: m.title, model: m.model && MODELS[m.model.key] ? m.model : null, ui: m.ui, p, option: m.option, touchUp: m.touchUp, setup: m.setup, kinds: m.kinds, result: m.result, thumb: picture(m.thumb), limits: rangeOf(p), mat: mat(m.ui), cases0: [], fixed: [], open: [], rev: -1 });
}
// The part with its holds and loads, as the page had them
function rebuild(r) {
  const { head, arrays: A } = unbox(r.seed), j = clean(head.job), mesh = { pos: A.pos, tri: A.tri }, g = survey(mesh, A.face || null, r.ui.angle || 24), sets = [...j.fixed.map(f => f.tris), ...j.cases.flatMap(c => c.loads.filter(l => l.tris).map(l => l.tris)), ...(j.open || [])]; for (const s of sets) claim(g, s); // splits first
  r.fixed = j.fixed.map((f, i) => ({ ...claim(g, f.tris), kind: r.kinds?.[i] || f.kind })); r.setup = r.setup.map((c, i) => ({ grav: c.grav, loads: c.loads.map((l, k) => ({ ...claim(g, j.cases[i].loads[k].tris), ...l })) })); r.open = (j.open || []).map(s => claim(g, s)); r.cases0 = j.cases; r.cases0raw = r.setup; r.geo = g; r.mesh = mesh; r.face = A.face || null; r.rev = 'saved' + r.id;
}
const slots = { n: 0, line: [] }, slot = async f => { if (slots.n >= LANES) await new Promise(ok => slots.line.push(ok)); slots.n++; try { return await f(); } finally { slots.n--; slots.line.shift()?.(); } };
// everything the 3D views need. stay: the thread that rebuilds it stays, for files and edits
export function sight(r, stay = false) {
  if (r.body && r.mesh) return Promise.resolve(r); return r.loading ||= (async () => {
    try {
      if (!r.seed) r.seed = await app.library.seed(r.saved); if (!r.mesh) rebuild(r); if (r.body) return r; const v = await app.library.view(r.saved);
      if (v?.fields) { r.result = { ...r.result, fields: v.fields, paths: v.paths }; r.body = v.body; r.path = v.path || r.path; }
      else if (stay) { await app.runs.wake(r, r.seed, true); r.waking.then(() => app.library.keepView(r.saved, { body: r.body, fields: r.result.fields, paths: r.result.paths, path: r.path })).catch(() => {}); } else await slot(() => app.runs.peek(r, r.seed));
      return r;
    } finally { r.loading = null; }
  })();
}
// what files and edits need: the finished design in a thread
export async function awake(r) { if (r.worker && !r.waking) return r; await sight(r, true); if (!r.worker) app.runs.wake(r, r.seed, false); await r.waking; return r; }

// Finished versions of other parts leave the memory; they are in the library
export function prune() { for (const r of app.runs.list.slice()) if (isDone(r) && r.saved && r.project !== S.project && !S.among?.includes(r.id)) { if (r.result.fields) app.view.forget(r.result.fields); app.runs.drop(r); } }
export async function openSaved(id) {
  const m = app.library.get(id); if (!m) return; const r = recall(m); S.among = null; S.project = m.project; for (const q of app.library.list) if (q.project === m.project) recall(q); app.runs.list.sort((a, b) => (a.no || 0) - (b.no || 0)); await app.openRun(r.id); prune();
}
export const family = () => app.runs.list.filter(r => r.project === S.project); // versions of the part on the stage

/* ---------- the row of versions above a result ---------- */
export const share = r => app.share(r);
export function strip() { const L = family(); return L.length < 2 ? '' : `<div class="strip"><button data-act="cmp" class="cmp">${t('compareV')}</button>${L.map(r => `<button data-act="open:${r.id}" aria-pressed="${r.id === S.run}">${r.thumb ? `<img src="${r.thumb}" alt="">` : '<span class="pic"></span>'}<b>${esc(runName(r))}</b><span>${isDone(r) ? grams(r.result.mass) : r.state === 'fail' ? t('failed') : r.state === 'wait' ? t('waiting') : `<i class="mini"><u data-far="${r.id}" style="width:${100 * share(r)}%"></u></i>`}</span></button>`).join('')}</div>`; }

/* ---------- side by side ---------- */
export const group = () => S.among ? S.among.map(i => app.runs.get(i)).filter(Boolean) : family(), rivals = () => group().filter(isDone);
const VALUE = { total, mass: r => r.result.mass, time: r => r.result.print?.minutes ?? 0, stiff: r => r.result.C / 1000 };
export function ranked() { const L = rivals(), by = L.some(r => r.result.print) || S.by !== 'time' ? S.by : 'total', v = VALUE[by], keys = L.map(loadsKey), alike = new Set(keys).size < 2 && new Set(L.map(r => r.project)).size < 2, ok = r => r.result.met; return { by, v, ok, alike, list: L.sort((a, b) => ok(b) - ok(a) || v(a) - v(b)) }; }
export function comparing() {
  const { by, v, ok, alike, list } = ranked(), rest = group().filter(r => !isDone(r)), fdm = list.some(r => r.result.print || r.result.later), many = new Set(list.map(r => r.project)).size > 1, first = list[0], next = list[1], gain = next && ok(first) && ok(next) ? 100 * (1 - v(first) / v(next)) : 0;
  // rows: name, value to show, number to rank (null: nothing to rank), whether small is good
  const rows = [['total', t('cAll'), r => grams(total(r)), total, 1], ['mass', t('cPart'), r => grams(r.result.mass), r => r.result.mass, 1], ...(fdm ? [['sup', t('cSup'), r => r.result.print ? grams(r.result.print.support) : r.result.later ? '…' : '–', r => r.result.print?.support, 1], ['time', t('cTime'), r => r.result.print ? hours(r.result.print.minutes) : r.result.later ? '…' : '–', r => r.result.print?.minutes, 1]] : []), ['sf', t('cSafe'), r => num(r.result.sf), null], ['move', t('cMove'), r => num(moves(r), 2) + ' mm', moves, 1], ['stiff', t('cStiff'), r => '× ' + num(Math.max(...list.map(q => q.result.C)) / r.result.C, 2), alike ? r => r.result.C : null, 1]];
  const settings = [...Object.keys(NAMES).filter(k => new Set(list.map(r => JSON.stringify(r.ui[k]))).size > 1).map(k => [t(LABEL[k]), r => NAMES[k](r.ui[k])]), ...(!many && first?.model ? MODELS[first.model.key].params.filter(p => new Set(list.map(r => r.model?.values[p.key])).size > 1).map(p => [t(p.label), r => r.model ? sized(r.model.values[p.key], p.step, p.unit) : '–']) : [])];
  const cell = (r, i, [, , show, rank]) => { const best = rank && list.length > 1 && ok(r) && list.filter(ok).every(q => rank(r) <= rank(q) || show(q) === show(r)) && list.some(q => rank(q) > rank(r) && show(q) !== show(r)); return `<td class="${best ? 'top' : ''}">${show(r)}</td>`; };
  return `<h1>${t('cTitle')}</h1>${next ? `<p class="lede">${ok(first) ? gain > 0.5 && alike ? t('cWin', { a: esc(runName(first)), v: num(gain, 0), b: esc(runName(next)), w: t('w_by_' + by) }) : alike ? t('cTie') : t('cUnlike') : t('cNone')}</p>` : ''}${seg('by', [['total', t('by_total')], ['mass', t('by_mass')], ...(fdm ? [['time', t('by_time')]] : []), ['stiff', t('by_stiff')]], by)}
  ${list.length ? `<div class="table"><table class="versus"><thead><tr><th></th>${list.map((r, i) => `<th><button data-act="open:${r.id}">${r.thumb ? `<img src="${r.thumb}" alt="">` : ''}<b>${many ? esc(partName(r)) + '<br>' : ''}${esc(runName(r))}</b></button>${i === 0 && ok(r) && next && alike ? `<em>${t('best')}</em>` : ok(r) ? '' : `<em class="weak">${t('weak')}</em>`}</th>`).join('')}</tr></thead><tbody>${rows.map(q => `<tr class="${q[0] === by ? 'by' : ''}"><th>${q[1]}</th>${list.map((r, i) => cell(r, i, q)).join('')}</tr>`).join('')}${settings.length ? `<tr class="gap"><th colspan="${list.length + 1}">${t('cDiffer')}</th></tr>${settings.map(([n, f]) => `<tr><th>${n}</th>${list.map(r => `<td>${esc(f(r))}</td>`).join('')}</tr>`).join('')}` : ''}<tr><th></th>${list.map(r => `<td>${btn('drop:' + r.id, t(S.among ? 'cOut' : 'deleteV'), 'link')}</td>`).join('')}</tr></tbody></table></div>` : ''}
  ${rest.map(r => `<div class="ver"><button data-act="open:${r.id}"><div><b>${esc(runName(r))}</b><span>${esc(r.state === 'fail' ? r.why : r.state === 'wait' ? t('waiting') : t('st_' + r.live.stage))}</span></div></button>${r.state === 'fail' ? '' : `<div class="stack"><u data-far="${r.id}" style="width:${100 * share(r)}%"></u></div>`}${btn('drop:' + r.id, t(r.state === 'fail' ? 'deleteV' : 'stop'), 'link')}</div>`).join('')}
  ${list.length > 1 ? `<p class="note">${t('cNote')}</p>` : ''}${rest.some(r => r.state !== 'fail') ? `<p class="note">${t('keepOpen')}</p>` : ''}`;
}
export async function compareSaved(ids) {
  const L = ids.map(i => app.library.get(i)).filter(Boolean).map(recall); if (L.length < 2) return; S.among = L.map(r => r.id); S.run = L[0].id; S.project = L[0].project; app.compare(); prune();
}
// bodies that are still missing on the stage arrive one after the other
export function gather() { for (const r of rivals()) if ((!r.body || !r.mesh) && !r.loading && !r.lost) sight(r).then(() => app.arrived(r)).catch(e => { r.lost = app.problem(e); app.arrived(r); }); }

/* ---------- the library ---------- */
export function shelf() {
  const { list, where } = app.library, parts = new Map(); for (const m of list) { if (!parts.has(m.project)) parts.set(m.project, []); parts.get(m.project).push(m); } const work = app.runs.working;
  return `<h1>${t('sTitle')}</h1><p class="lede">${list.length ? t('sText') : t('sEmpty')}</p>${work.length ? `<h2>${t('sWork')}</h2><div class="vers">${work.map(r => `<div class="ver"><button data-act="open:${r.id}"><div><b>${esc(partName(r))}</b><span>${esc(runName(r))}</span></div></button><div class="stack"><u data-far="${r.id}" style="width:${100 * share(r)}%"></u></div></div>`).join('')}</div>` : ''}
  ${[...parts.values()].map(L => `<div class="part"><h2>${esc(partName(L[0]))}</h2>${L.length > 1 ? btn('markall:' + L[0].project, t(L.every(m => S.marked.has(m.id)) ? 'sUnmark' : 'sMark', { n: L.length }), 'link') : ''}</div><div class="kept">${L.map(m => `<div class="card ${S.marked.has(m.id) ? 'on' : ''}"><button data-act="saved:${m.id}"><img src="${picture(m.thumb)}" alt=""><b>${esc(runName(m))}</b><span>${grams(m.result.mass)}${m.result.met ? '' : `, ${t('weak')}`}</span><small>${day(m.made)}</small></button><label><input type="checkbox" data-mark="${m.id}" ${S.marked.has(m.id) ? 'checked' : ''} aria-label="${t('sPick')}"></label></div>`).join('')}</div>`).join('')}
  <p class="note">${t('where_' + where)}</p>${btn('bring', t('sOpenFile'), 'small')}`;
}
export const shelfFoot = () => { const n = [...S.marked].filter(i => app.library.get(i)).length; return !n ? '' : (n > 1 ? btn('versus', t('sCompare', { n }), 'primary', n > 8 ? 'disabled' : '') : btn('saved:' + [...S.marked][0], t('openV'), 'primary')) + btn('takeout', t('download'), 'line') + `<button class="line bin" data-act="bin" aria-label="${t('deleteV')}" title="${t('deleteV')}"><svg viewBox="0 0 20 20"><path d="M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11"/></svg></button>`; };
export const recent = () => { const L = app.library.list.slice(0, 8); return !L.length ? '' : `<div class="part"><h2>${t('sRecent')}</h2>${btn('step:' + LIBRARY, t('sAll', { n: app.library.list.length }), 'link')}</div><div class="strip flat">${L.map(m => `<button data-act="saved:${m.id}"><img src="${picture(m.thumb)}" alt=""><b>${esc(partName(m))}</b><span>${grams(m.result.mass)}, ${day(m.made)}</span></button>`).join('')}</div>`; };
