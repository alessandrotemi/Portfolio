// What all parts of the page share: its state, the numbers behind a version, and the pieces the panel is made of.
import { MODELS, defaults } from './models.js';
import { MATERIALS, edge } from './materials.js';
import { MACHINES, melts } from './printers.js';
import { limitsFor, memberFor, BUILD } from './pipeline.js';
import { bounds } from './geometry.js';
import { num } from './chart.js';
import { t, getLang } from './i18n.js';

export const $ = i => document.getElementById(i), all = (q, r = document) => [...r.querySelectorAll(q)];
// a phone, or a small tablet: less computing power, less memory, a battery
export const phone = !!globalThis.matchMedia?.('(pointer: coarse)').matches && Math.min(globalThis.screen?.width || 9999, globalThis.screen?.height || 9999) <= 860;
export const DEFAULTS = { tech: 'fdm', machine: 'a1', nozzle: 0.4, grain: 1, pace: 1, material: 'pla', pattern: 'gyroid', goal: 'weight', build: 'normal', sf: 3, uniform: 25, cycles: 0, buckling: true, lean: true, shape: 'organic', supports: 'few', keepDepth: 2.5, member: 0, room: 15, precision: phone ? 'swift' : 'balanced', w: 0.45, lh: 0.2, walls: 3, wallsMax: 12, skins: 4, rmin: 15, rmax: 50, skin: 1.2, skinMax: 4, wall: 0.8, angle: 24, custom: {} };
export const FRESH = { fixed: [], open: [], cur: 0, tool: null, rank: null, error: '', said: {}, edit: null, model: null };
export const LIBRARY = 5; // the step that shows what was saved
export const S = { ...FRESH, step: 0, mesh: null, name: '', face: null, cases: [], p: { ...DEFAULTS }, run: 0, project: '', compare: false, among: null, duel: null, by: 'total', rev: 0, view: 'shape', tab: 'sum', cut: {}, axis: 1, layer: 1, template: null, details: {}, vary: '', marked: new Set(), picks: { shape: ['organic', 'grow', 'keep'], build: ['extreme', 'normal'], supports: ['none', 'few', 'free'], pattern: ['gyroid', 'diamond', 'fischer'], material: [] } };
// filled in by app.js: { view, runs, library, geo, draw, stage, ... }
export const app = {};
export const run = () => app.runs.get(S.run);

export const mat = (p = S.p) => ({ ...MATERIALS[p.material], ...p.custom });
// settings as the page shows them -> as the pipeline takes them
export const toJob = p => ({ ...p, supports: p.tech === 'sls' ? 'none' : p.supports, rmin: p.rmin / 100, rmax: p.rmax / 100, uniform: p.uniform / 100, custom: { ...p.custom } });
// how sturdy: safety factor, leaning loads and the thickness of the branches in one choice
// Extreme also takes thinner walls and sparser infill; leaving it puts back what it had changed
export const wallsFor = d => d < 0.3 ? 5 : d > 0.5 ? 2 : 3, thinWalls = p => Math.max(2, Math.round(0.9 / p.w));
export const built = (p, v) => {
  const B = BUILD[v], o = { ...p, build: v, sf: B.sf, lean: B.lean, member: 0 }; if (v === p.build) return o;
  if (B.walls) return { ...o, walls: Math.min(p.walls, thinWalls(p)), rmin: Math.min(p.rmin, B.rmin), skin: Math.min(p.skin, B.skin) };
  return BUILD[p.build]?.walls ? { ...o, walls: wallsFor(p.nozzle), rmin: DEFAULTS.rmin, skin: DEFAULTS.skin } : o;
};
// the material with the most strength for its weight that this printer can melt, and by how much it beats the present one.
// far: the one it could melt inside a closed chamber
export const strongest = p => { const m = MACHINES[p.machine], now = mat(p), L = Object.keys(MATERIALS).filter(k => melts(m, MATERIALS[k])).sort((a, b) => edge(MATERIALS[b]) - edge(MATERIALS[a])), far = Object.keys(MATERIALS).filter(k => melts({ ...m, box: true }, MATERIALS[k])).sort((a, b) => edge(MATERIALS[b]) - edge(MATERIALS[a]))[0]; return { key: L[0], gain: edge(MATERIALS[L[0]]) / edge(now), far, more: edge(MATERIALS[far]) / edge(now) }; };
// How long a level takes, in seconds: first a guess for a laptop, then better with every run on this device
const EST = { swift: 45, fast: 120, balanced: 300, maximum: 900 }; let rate = 0; try { rate = +localStorage.getItem('wolff-rate') || 0; } catch { /* private window */ }
const expected = p => EST[p.precision] * (p.build === 'extreme' ? { swift: 2.8, fast: 1.6, balanced: 1.6, maximum: 1 }[p.precision] : 1);
export const span = s => s < 55 ? t('secs', { n: Math.max(5, 5 * Math.round(s / 5)) }) : t('mins', { n: Math.max(1, Math.round(s / 60)) });
export const lasts = (p, k = p.precision) => span(expected({ ...p, precision: k }) * (rate || (phone ? 1.5 : 1)));
export function learn(p, seconds) { const q = Math.max(0.2, Math.min(8, seconds / expected(p))); rate = rate ? rate + 0.4 * (q - rate) : q; try { localStorage.setItem('wolff-rate', rate.toFixed(3)); } catch { /* private window */ } }
export const isBuilt = p => p.build && BUILD[p.build].sf === p.sf && BUILD[p.build].lean === p.lean && !p.member ? p.build : '';
export const branch = (p, mesh, free) => memberFor({ ...toJob(p), ...(free ? { member: 0 } : {}) }, mesh && bounds(mesh).size);
export const rangeOf = p => ({ rmin: p.rmin, rmax: limitsFor(p).rmax });

/* ---------- the panel ---------- */
export const btn = (act, text, cls = 'small', more = '') => `<button class="${cls}" data-act="${act}" ${more}>${text}</button>`;
export const seg = (act, list, cur, cls = '') => `<div class="seg ${cls}" role="group">${list.map(([k, n]) => `<button data-act="${act}:${k}" aria-pressed="${String(k) === String(cur)}">${n}</button>`).join('')}</div>`;
export const chips = (act, list, on) => `<div class="chips">${list.map(([k, n]) => `<button data-act="${act}:${k}" aria-pressed="${on(k)}">${n}</button>`).join('')}</div>`;
export const fold = (k, title, inner) => `<details data-fold="${k}" ${S.details[k] ? 'open' : ''}><summary>${title}</summary>${inner}</details>`;
// a question with its present answer: one line until somebody taps it, and only one open at a time
export const line = (k, title, value, inner, group = 'print') => `<details class="ask" name="${group}" data-fold="${k}" ${S.details[k] ? 'open' : ''}><summary><span>${title}</span><b>${value}</b></summary><div>${inner}</div></details>`;
export const sized = (v, st, unit) => num(+v, st < 0.1 ? 2 : st < 1 ? 1 : 0) + (unit ? (unit === '°' || unit === '%' ? '' : ' ') + unit : '');
export const slider = (act, k, text, sub, lo, hi, st, v, unit) => `<div class="slide"><div class="field"><label for="${act}_${k}">${text}${sub ? `<small>${sub}</small>` : ''}</label><output id="${act}_${k}_v">${sized(v, st, unit)}</output></div><input type="range" id="${act}_${k}" data-${act}="${k}" data-unit="${unit}" min="${lo}" max="${hi}" step="${st}" value="${v}" style="--at:${100 * (v - lo) / (hi - lo)}%"></div>`;
export const hours = m => m >= 60 ? t('hm', { h: Math.floor(m / 60), m: Math.round(m % 60) }) : t('min', { m: Math.max(1, Math.round(m)) });
export const day = ms => { const d = new Date(ms), n = new Date(), l = getLang() === 'it' ? 'it-IT' : 'en-GB', near = d.toDateString() === n.toDateString(); return near ? d.toLocaleTimeString(l, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(l, { day: 'numeric', month: 'short', ...(d.getFullYear() === n.getFullYear() ? {} : { year: 'numeric' }) }); };

/* ---------- versions and their names ---------- */
export const partName = (q = S) => q.model ? t(q.model.key) : q.name || t('partTitle');
export const optionName = (k, v) => k === 'shape' ? t('shape_' + v) : k === 'supports' ? t('sup_' + v) : k === 'build' ? t('build_' + v) : k === 'pattern' ? t(v) : MATERIALS[v].name;
export const runName = r => r.title ? r.title : r.option ? (r.option[0] === 'supports' ? t('run_' + r.option[1]) : optionName(...r.option)) + (r.touchUp ? ', ' + t('touched') : '') : t(r.touchUp ? 'versionE' : 'version', { n: r.no });
export const NAMES = { shape: v => t('shape_' + v), build: v => v ? t('build_' + v) : '–', supports: v => t('sup_' + v), pattern: v => t(v), material: v => MATERIALS[v].name, sf: v => num(v), precision: v => t(v), machine: v => MACHINES[v].name, nozzle: v => num(v, 1) + ' mm', lh: v => num(v, 2) + ' mm', goal: v => t(v === 'weight' ? 'goalWeight' : 'goalStiff'), cycles: v => t({ 0: 'c0', 1000: 'c1e3', 10000: 'c1e4', 100000: 'c1e5', 1000000: 'c1e6' }[v]), lean: v => t(v ? 'yes' : 'no') };
export const LABEL = { shape: 'l_shape', build: 'buildQ', supports: 'supQ', pattern: 'patQ', material: 'matQ', sf: 'l_sf', precision: 'l_precision', machine: 'printerQ', nozzle: 'nozzle', lh: 'lh', goal: 'goal', cycles: 'cycles', lean: 'l_lean' };
export const total = r => r.result.mass + (r.result.print?.support || 0), moves = r => Math.max(...r.result.cases.map(c => c.dmax));
export const isDone = r => r.state === 'done';
// loads of a version, to know whether two of them can be compared at all
export const loadsKey = r => JSON.stringify((r.cases0raw || r.setup).map(c => [!!c.grav, c.loads.map(l => [l.kind, l.kind === 'pressure' ? 0 : l.dir, l.value])]));
export { MODELS, MATERIALS, MACHINES, defaults };
