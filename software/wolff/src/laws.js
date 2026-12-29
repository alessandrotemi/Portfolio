// Effective properties of each infill family as a function of relative density.
// Data: src/patterns-data.js, computed by tools/homogenize.py (see docs/method.md).
import { DATA } from './patterns-data.js';
import { rotateZ, isotropic } from './element.js';

// C components stored per family: 11 22 33 12 13 23 44(yz) 55(xz) 66(xy), relative to the solid modulus.
const IJ = [[0, 0], [1, 1], [2, 2], [0, 1], [0, 2], [1, 2], [3, 3], [4, 4], [5, 5]];

export const PATTERNS = {
  gyroid:   { tech: ['fdm', 'sls', 'sla'], s: 3.0915 },
  diamond:  { tech: ['fdm', 'sls', 'sla'], s: 3.8378 },
  schwarz:  { tech: ['fdm', 'sls', 'sla'], s: 2.3451 },
  iwp:      { tech: ['fdm', 'sls', 'sla'], s: 3.5473 },
  neovius:  { tech: ['fdm', 'sls', 'sla'], s: 3.5215 },
  fischer:  { tech: ['fdm', 'sls', 'sla'], s: 5.4147 },
  lidinoid: { tech: ['fdm', 'sls', 'sla'], s: 6.2199 },
  spinodal: { tech: ['fdm', 'sls', 'sla'], s: 2.31 },
  voronoi:  { tech: ['fdm'], s: 2.9 },
  lines:    { tech: ['fdm'], s: 1, angles: 12 },
  growth:   { tech: ['fdm', 'sls', 'sla'], s: 1.12 },
  bcc:      { tech: ['sls', 'sla'], strut: true },
  octet:    { tech: ['sls', 'sla'], strut: true },
  kelvin:   { tech: ['sls', 'sla'], strut: true }
};

function interp(R, V, r) { // log-log, with the solid at r = 1
  const n = R.length; if (r <= R[0]) { const a = Math.log(V[1] / V[0]) / Math.log(R[1] / R[0]); return V[0] * Math.pow(r / R[0], a); }
  if (r >= 1) return V[n - 1];
  let i = 0; while (i < n - 2 && r > R[i + 1]) i++;
  const t = Math.log(r / R[i]) / Math.log(R[i + 1] / R[i]); return Math.exp(Math.log(V[i]) * (1 - t) + Math.log(V[i + 1]) * t);
}

export class Law {
  constructor(key, ratio = 50) {
    this.key = key; this.ang = PATTERNS[key].angles || 1;
    this.d = DATA[key === 'lines' ? 'lines' + ratio : key];
  }
  // relative 6x6 stiffness at density r, rotated by angle a around Z
  C(r, a = 0) {
    const C = new Float64Array(36);
    for (let k = 0; k < 9; k++) { const [i, j] = IJ[k], v = interp(this.d.rho, this.d.C[k], r); C[i * 6 + j] = v; C[j * 6 + i] = v; }
    return a ? rotateZ(C, a) : C;
  }
  // relative strengths along X, Z, shear XZ, shear XY
  strength(r) { const s = this.d.S; return [interp(this.d.rho, s.x, r), interp(this.d.rho, s.z, r), interp(this.d.rho, s.xz, r), interp(this.d.rho, s.xy, r)]; }
  // critical macroscopic stress / solid modulus for buckling of the cell walls, along X and Z
  buckling(r) { const b = this.d.B; return [b.x[0] * Math.pow(r, b.x[1]), b.z[0] * Math.pow(r, b.z[1])]; }
}

// Applies the weaker bond between layers: stiffness across Z scaled by k, symmetric positive definite.
export function layered(C, k) {
  const s = Math.sqrt(k), g = Math.sqrt((1 + k) / 2), D = [1, 1, s, g, g, 1], out = new Float64Array(36);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) out[i * 6 + j] = C[i * 6 + j] * D[i] * D[j]; return out;
}
export const solidC = mat => layered(isotropic(mat.E, mat.nu), mat.ez);
export const scaleC = (C, s) => C.map(v => v * s);
