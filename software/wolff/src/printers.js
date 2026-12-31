// Machines: what fits, what they can melt, how fast they lay lines down.
// bed: usable volume (mm), round: its base is a disc. heat: hottest nozzle (C). box: closed chamber. v: outer wall, inner walls, solid, infill (mm/s).
// start: name of a built-in G-code start sequence; without one the G-code needs a reference file from the user's slicer.
const fast = [160, 250, 220, 250], calm = [60, 100, 110, 120], core = [140, 200, 200, 220];
export const MACHINES = {
  a1mini: { name: 'Bambu Lab A1 mini', tech: 'fdm', brand: 'bambu', bed: [180, 180, 180], heat: 300, v: fast, acc: 6000 },
  a1:     { name: 'Bambu Lab A1', tech: 'fdm', brand: 'bambu', bed: [256, 256, 256], heat: 300, v: fast, acc: 6000 },
  p1s:    { name: 'Bambu Lab P1S', tech: 'fdm', brand: 'bambu', bed: [256, 256, 256], heat: 300, box: true, v: fast, acc: 8000 },
  p2s:    { name: 'Bambu Lab P2S', tech: 'fdm', brand: 'bambu', bed: [256, 256, 256], heat: 300, box: true, hard: true, v: fast, acc: 8000 },
  x1c:    { name: 'Bambu Lab X1 Carbon', tech: 'fdm', brand: 'bambu', bed: [256, 256, 256], heat: 300, box: true, hard: true, v: fast, acc: 8000 },
  x2d:    { name: 'Bambu Lab X2D', tech: 'fdm', brand: 'bambu', bed: [256, 256, 260], heat: 300, box: true, hard: true, v: fast, acc: 8000 },
  h2s:    { name: 'Bambu Lab H2S', tech: 'fdm', brand: 'bambu', bed: [340, 320, 340], heat: 350, box: true, hard: true, v: fast, acc: 8000 },
  h2d:    { name: 'Bambu Lab H2D', tech: 'fdm', brand: 'bambu', bed: [325, 320, 325], heat: 350, box: true, hard: true, v: fast, acc: 8000 },
  mini:   { name: 'Prusa MINI+', tech: 'fdm', brand: 'prusa', bed: [180, 180, 180], heat: 280, v: calm, acc: 1250, start: 'mini' },
  mk3s:   { name: 'Prusa MK3S+', tech: 'fdm', brand: 'prusa', bed: [250, 210, 210], heat: 300, v: [45, 70, 90, 110], acc: 1000, start: 'mk3s' },
  mk4s:   { name: 'Prusa MK4S', tech: 'fdm', brand: 'prusa', bed: [250, 210, 220], heat: 300, v: [110, 170, 170, 180], acc: 2500, start: 'mk4s' },
  coreone:{ name: 'Prusa CORE One+', tech: 'fdm', brand: 'prusa', bed: [250, 220, 270], heat: 300, box: true, v: core, acc: 4000 },
  coreonel:{ name: 'Prusa CORE One L', tech: 'fdm', brand: 'prusa', bed: [300, 300, 330], heat: 290, box: true, v: core, acc: 4000 },
  ht90:   { name: 'Prusa Pro HT90', tech: 'fdm', brand: 'prusa', bed: [300, 300, 400], round: true, heat: 500, box: true, hard: true, v: core, acc: 8000 },
  xl:     { name: 'Prusa XL', tech: 'fdm', brand: 'prusa', bed: [360, 360, 360], heat: 290, v: core, acc: 3000 },
  marlin: { name: 'Ender 3 (Marlin)', tech: 'fdm', brand: 'orca', bed: [220, 220, 250], heat: 260, v: [40, 60, 70, 80], acc: 1000, start: 'marlin' },
  k1max:  { name: 'Creality K1 Max', tech: 'fdm', brand: 'orca', bed: [300, 300, 300], heat: 300, box: true, v: fast, acc: 8000 },
  k2plus: { name: 'Creality K2 Plus', tech: 'fdm', brand: 'orca', bed: [350, 350, 350], heat: 350, box: true, hard: true, v: fast, acc: 8000 },
  centauri:{ name: 'Elegoo Centauri Carbon', tech: 'fdm', brand: 'orca', bed: [256, 256, 256], heat: 320, box: true, hard: true, v: fast, acc: 8000 },
  sv08:   { name: 'Sovol SV08 (Voron 2.4)', tech: 'fdm', brand: 'orca', bed: [350, 350, 345], heat: 300, v: fast, acc: 8000 },
  fuse:   { name: 'Formlabs Fuse 1', tech: 'sls', bed: [165, 165, 300] },
  jf580:  { name: 'HP Jet Fusion 580', tech: 'sls', bed: [332, 190, 248] },
  mjf:    { name: 'HP Jet Fusion 5200', tech: 'sls', bed: [380, 284, 380] },
  form4:  { name: 'Formlabs Form 4', tech: 'sla', bed: [200, 125, 210] },
  saturn: { name: 'Elegoo Saturn', tech: 'sla', bed: [218, 122, 220] }
};
// Line width and layer height for a nozzle. grain: 0 fine, 1 standard, 2 strong and quick
export const NOZZLES = [0.2, 0.4, 0.6, 0.8];
export const lineFor = (d, grain = 1) => ({ w: +(d * 1.125).toFixed(2), lh: +(d * [0.3, 0.5, 0.7][grain]).toFixed(2) });
// What does not match between part, material and machine. size: [x, y, z]
export function clashes(m, mat, size) {
  const out = []; if (size && (size.some((v, a) => v > m.bed[a] - (m.tech === 'fdm' && a < 2 ? 10 : 0)) || (m.round && Math.hypot(size[0], size[1]) > m.bed[0] - 10))) out.push('m_size'); if (mat && mat.noz > (m.heat || 999)) out.push('m_heat'); if (mat?.box && !m.box) out.push('m_box'); if (mat?.hard && !m.hard) out.push('m_hard'); if (mat?.dry) out.push('m_dry'); return out;
}
// Can this machine print it at all? A hardened nozzle can be bought, more heat or a closed chamber cannot
export const melts = (m, mat) => mat.tech === m.tech && (mat.noz || 0) <= (m.heat || 999) && (!mat.box || !!m.box || m.tech !== 'fdm');
