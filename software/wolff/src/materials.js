// Typical values for printed parts. Every field can be edited in the app.
// E: modulus along the layers (MPa). ez: stiffness across the layers / along them. s: strength along layers, sz: across (MPa).
// rho: g/cm3. fat: fatigue strength at 2e6 cycles / strength, k: S-N slope.
// noz, bed: temperatures. fan: %. flow: mm3/s through a 0.4 mm nozzle. box: wants a closed, warm chamber. hard: wears brass nozzles.
// src: where the mechanical values come from (printed test bars unless said otherwise).
// set: 1 filled with fibres or meant for engineering, 2 for very hot nozzles, without a number for everyday use.
// Fatigue: PLA from Ezeh & Susmel 2018 (10 %, k = 5.5); PA12 17 % from Polymers 18(2) 302; the others use the PLA curve.
const F = { fat: 0.10, k: 5.5, tech: 'fdm' }, B = 'Bambu Lab data sheet', H = 'HP data sheet', L = 'Formlabs data sheet', U = 'usual range', P = 'Prusament data sheet';
export const MATERIALS = {
  pla:     { ...F, name: 'PLA', E: 2750, ez: 0.86, s: 39, sz: 35, nu: 0.35, rho: 1.24, noz: 215, bed: 60, fan: 100, flow: 14, src: B },
  platough:{ ...F, name: 'Tough PLA', E: 2330, ez: 0.91, s: 44, sz: 39, nu: 0.36, rho: 1.24, noz: 220, bed: 60, fan: 90, flow: 13, src: B },
  placf:   { ...F, set: 1, name: 'PLA-CF', E: 3950, ez: 0.57, s: 38, sz: 26, nu: 0.34, rho: 1.22, noz: 225, bed: 60, fan: 90, flow: 13, hard: true, src: B },
  petg:    { ...F, name: 'PETG', E: 1900, ez: 0.90, s: 40, sz: 25, nu: 0.38, rho: 1.27, noz: 245, bed: 75, fan: 40, flow: 11, src: U },
  petgcf:  { ...F, set: 1, name: 'PETG-CF', E: 2460, ez: 0.54, s: 59, sz: 38, nu: 0.36, rho: 1.25, noz: 250, bed: 75, fan: 40, flow: 11, hard: true, src: B },
  abs:     { ...F, name: 'ABS', E: 1880, ez: 0.85, s: 36, sz: 24, nu: 0.37, rho: 1.05, noz: 255, bed: 100, fan: 20, flow: 14, box: true, src: U },
  absgf:   { ...F, set: 1, name: 'ABS-GF', E: 3160, ez: 0.71, s: 36, sz: 29, nu: 0.36, rho: 1.08, noz: 260, bed: 100, fan: 20, flow: 12, box: true, hard: true, src: B },
  asa:     { ...F, name: 'ASA', E: 2450, ez: 0.87, s: 37, sz: 31, nu: 0.37, rho: 1.05, noz: 260, bed: 100, fan: 25, flow: 14, box: true, src: B },
  asacf:   { ...F, set: 1, name: 'ASA-CF', E: 4200, ez: 0.55, s: 34, sz: 30, nu: 0.35, rho: 1.09, noz: 265, bed: 100, fan: 20, flow: 12, box: true, hard: true, src: B },
  pc:      { ...F, set: 1, name: 'PC', E: 2310, ez: 0.90, s: 55, sz: 38, nu: 0.38, rho: 1.20, noz: 275, bed: 110, fan: 20, flow: 12, box: true, src: U },
  pa:      { ...F, set: 1, name: 'Nylon (PA6, PA12)', E: 1500, ez: 0.90, s: 45, sz: 30, nu: 0.39, rho: 1.10, fat: 0.17, noz: 265, bed: 90, fan: 15, flow: 10, box: true, src: U },
  pacf:    { ...F, set: 1, name: 'PAHT-CF', E: 3860, ez: 0.56, s: 92, sz: 47, nu: 0.37, rho: 1.06, noz: 285, bed: 100, fan: 10, flow: 8, box: true, hard: true, dry: true, src: B },
  petcf:   { ...F, set: 1, name: 'PET-CF', E: 4730, ez: 0.46, s: 74, sz: 35, nu: 0.36, rho: 1.29, noz: 285, bed: 100, fan: 10, flow: 8, box: true, hard: true, src: B },
  // PA6 drinks water: dry bars reach 102 and 48 MPa, 4430 MPa. These are the values left in humid air, by the ratios Bambu gives for bending
  pa6cf:   { ...F, set: 1, name: 'PA6-CF', E: 2890, ez: 0.49, s: 64, sz: 27, nu: 0.37, rho: 1.09, noz: 280, bed: 100, fan: 10, flow: 8, box: true, hard: true, dry: true, src: B + ', humid' },
  ppacf:   { ...F, set: 1, name: 'PPA-CF', E: 11800, ez: 0.36, s: 168, sz: 57, nu: 0.36, rho: 1.25, noz: 295, bed: 110, fan: 10, flow: 6, box: true, hard: true, dry: true, src: B },
  ppscf:   { ...F, set: 2, name: 'PPS-CF', E: 8230, ez: 0.35, s: 87, sz: 24, nu: 0.36, rho: 1.26, noz: 325, bed: 110, fan: 5, flow: 6, box: true, hard: true, dry: true, src: B },
  pei:     { ...F, set: 2, name: 'PEI (Ultem 1010)', E: 2300, ez: 0.91, s: 95, sz: 72, nu: 0.36, rho: 1.27, noz: 390, bed: 150, fan: 0, flow: 6, box: true, dry: true, src: P },
  peek:    { ...F, set: 2, name: 'PEEK', E: 4000, ez: 0.91, s: 98, sz: 87, nu: 0.38, rho: 1.30, noz: 420, bed: 150, fan: 0, flow: 5, box: true, dry: true, src: 'Ensinger data sheet' },
  peekcf:  { ...F, set: 2, name: 'PEEK-CF', E: 10100, ez: 0.37, s: 125, sz: 55, nu: 0.37, rho: 1.39, noz: 420, bed: 150, fan: 0, flow: 5, box: true, hard: true, dry: true, src: 'Roboze data sheet' },
  tpu:     { ...F, name: 'TPU 95A', E: 65, ez: 0.95, s: 18, sz: 14, nu: 0.45, rho: 1.21, noz: 228, bed: 45, fan: 60, flow: 3.2, src: U },
  pa12:    { name: 'PA12', tech: 'sls', E: 1700, ez: 1, s: 48, sz: 48, nu: 0.39, rho: 1.01, fat: 0.17, k: 5.5, src: H },
  pa11:    { name: 'PA11', tech: 'sls', E: 1800, ez: 1, s: 50, sz: 50, nu: 0.39, rho: 1.04, fat: 0.10, k: 5.5, src: H },
  pa12gb:  { name: 'PA12, glass beads', tech: 'sls', E: 2500, ez: 1, s: 30, sz: 30, nu: 0.38, rho: 1.30, fat: 0.10, k: 5.5, src: H },
  tpusls:  { name: 'TPU powder', tech: 'sls', E: 70, ez: 0.95, s: 9, sz: 7, nu: 0.45, rho: 1.10, fat: 0.10, k: 5.5, src: U },
  resin:   { name: 'Standard resin', tech: 'sla', E: 2600, ez: 1, s: 55, sz: 52, nu: 0.38, rho: 1.18, fat: 0.10, k: 5.5, src: U },
  tough:   { name: 'Tough 2000', tech: 'sla', E: 1800, ez: 1, s: 40, sz: 38, nu: 0.40, rho: 1.18, fat: 0.10, k: 5.5, src: L },
  rigid:   { name: 'Glass-filled resin', tech: 'sla', E: 4100, ez: 1, s: 65, sz: 60, nu: 0.36, rho: 1.36, fat: 0.10, k: 5.5, src: U }
};
// Data sheets measure bars printed slowly and warm. In an ordinary print the layers hold less: across them no more than 70 % of
// the strength along them is ever used
for (const m of Object.values(MATERIALS)) if (m.tech === 'fdm') m.sz = Math.min(m.sz, Math.round(0.7 * m.s));
// Strength for its weight, along and across the layers together, against PLA. Roughly how much less a part made for its strength weighs
const perGram = m => Math.sqrt(m.s * m.sz) / m.rho;
export const edge = m => perGram(m) / perGram(MATERIALS.pla);
// Allowed share of the static strength after n cycles (maximum stress of the cycle)
export function fatigueFactor(mat, n) {
  if (!n || n < 2) return 1;
  return Math.min(1, mat.fat * Math.pow(2e6 / Math.min(n, 1e8), 1 / mat.k));
}
