// Number formats and the strength-against-weight chart.
import { t, locale } from './i18n.js';
export const num = (v, d = 1) => v === null || v === undefined || Number.isNaN(v) ? '–' : v.toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });
export const brief = v => num(v, Math.abs(v - Math.round(v)) < 0.05 ? 0 : 1); // 3, not 3.0
export const grams = v => v >= 1000 ? num(v / 1000, 2) + '\u00a0kg' : num(v, v < 100 ? 1 : 0) + '\u00a0g';
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const SERIES = { wolff: '#e5383b', density: '#3d8bd9', walls: '#b8811f' };
const nice = v => { const p = Math.pow(10, Math.floor(Math.log10(v))), q = v / p; return (q < 1.5 ? 1 : q < 3.5 ? 2 : q < 7.5 ? 5 : 10) * p; };

export function curveChart(r, W, H, ink = { text: '#b9b9b4', line: '#2b2b29', panel: '#161616' }) {
  const sets = [['bar1', r.base.density, SERIES.density], ['bar1b', r.base.walls, SERIES.walls]], me = r.sf, reach = sets.map(([, a]) => { const o = a.slice().sort((p, q) => p.mass - q.mass).find(q => q.sf >= me); return o ? o.mass : a.at(-1).mass; });
  const far = Math.max(r.mass, ...reach) * 1.12, near = Math.min(r.mass, ...sets.flatMap(s => s[1].map(q => q.mass))) * 0.82, top = Math.max(me * 1.35, 1.2), L = 34, B = 36, T = 12, R = 16, X = m => L + (m - near) / (far - near) * (W - L - R), Y = v => H - B - v / top * (H - B - T), o = [], sy = nice(top / 4), sx = nice((far - near) / 4);
  for (let v = 0; v <= top; v += sy) o.push(`<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${ink.line}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${num(v, sy < 1 ? 1 : 0)}</text>`);
  for (let m = Math.ceil(near / sx) * sx; m <= far; m += sx) o.push(`<text x="${X(m)}" y="${H - B + 18}" text-anchor="middle">${num(m, sx < 1 ? 1 : 0)}</text>`);
  o.push(`<text x="${W - R}" y="${H - 3}" text-anchor="end">${t('cx')}</text><line x1="${L}" x2="${W - R}" y1="${Y(me)}" y2="${Y(me)}" stroke="${SERIES.wolff}" stroke-dasharray="3 4"/>`);
  for (const [name, a, c] of sets) {
    const p = a.slice().sort((x, y) => x.mass - y.mass), d = [], dots = [];
    p.forEach((q, i) => { if (q.mass <= far && q.sf <= top) { d.push(`${X(q.mass)},${Y(q.sf)}`); dots.push(`<circle cx="${X(q.mass)}" cy="${Y(q.sf)}" r="4" fill="${c}" stroke="${ink.panel}" stroke-width="2"><title>${esc(t(name))}: ${grams(q.mass)}, ${num(q.sf)}</title></circle>`); } else if (i && p[i - 1].mass <= far && p[i - 1].sf <= top) { const b = p[i - 1], k = Math.min((far - b.mass) / Math.max(1e-9, q.mass - b.mass), (top - b.sf) / Math.max(1e-9, q.sf - b.sf), 1); d.push(`${X(b.mass + k * (q.mass - b.mass))},${Y(b.sf + k * (q.sf - b.sf))}`); } });
    o.push(`<polyline points="${d.join(' ')}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>${dots.join('')}`);
  }
  o.push(`<circle cx="${X(r.mass)}" cy="${Y(me)}" r="8" fill="${SERIES.wolff}" stroke="${ink.panel}" stroke-width="2"><title>Wolff: ${grams(r.mass)}, ${num(r.sf)}</title></circle>`);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('curve'))}" style="fill:${ink.text}">${o.join('')}</svg>`;
}
