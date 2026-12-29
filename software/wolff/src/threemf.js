// 3MF packages: part with nested density zones (Bambu Studio / OrcaSlicer / PrusaSlicer) and plain meshes.
import { zipSync, strToU8 } from '../vendor/fflate.js';
import { isosurface } from './isosurface.js';

const TYPES = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>';
const RELS = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const n5 = v => +v.toFixed(5);

function meshXml(m, out) {
  out.push('<mesh><vertices>'); const p = m.pos, T = m.tri; let s = [];
  for (let i = 0; i < p.length; i += 3) { s.push(`<vertex x="${n5(p[i])}" y="${n5(p[i + 1])}" z="${n5(p[i + 2])}"/>`); if (s.length > 4000) { out.push(s.join('')); s = []; } }
  s.push('</vertices><triangles>'); for (let i = 0; i < T.length; i += 3) { s.push(`<triangle v1="${T[i]}" v2="${T[i + 1]}" v3="${T[i + 2]}"/>`); if (s.length > 4000) { out.push(s.join('')); s = []; } }
  s.push('</triangles></mesh>'); out.push(s.join(''));
}
const pack = files => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])), { level: 6 });
const join = parts => { const E = new TextEncoder(), b = parts.map(p => E.encode(p)), o = new Uint8Array(b.reduce((s, x) => s + x.length, 0)); let q = 0; for (const x of b) { o.set(x, q); q += x.length; } return o; };

// Density zones from the optimised design. Zone k is the region denser than threshold k; later zones override earlier ones.
export function zones(D, { rmin, tmin, bead, count = 4 }) {
  const { S, s } = D, { ne } = S, P = S.skinShare(s), h = [], { nx, ny, nz, h: vx, org } = S.g;
  for (let e = 0; e < ne; e++) { const c = S.fr[e] - P[e]; if (c > 0.05) h.push([s.r[e], c]); }
  h.sort((a, b) => a[0] - b[0]); const top = h.length ? h[Math.floor(h.length * 0.995)][0] : rmin, out = [];
  // thresholds evenly spaced on a log scale, zone density = volume average inside the zone
  const n = top / rmin < 1.15 ? 1 : Math.min(count, Math.max(2, Math.ceil(Math.log(top / rmin) / Math.log(1.25)))), th = Array.from({ length: n }, (_, k) => rmin * Math.pow(top / rmin, k / n));
  const avg = (a, b) => { let m = 0, v = 0; for (const [r, c] of h) if (r >= a && r < b) { m += r * c; v += c; } return v ? m / v : a; };
  const base = avg(0, n > 1 ? th[1] : 9), pad = 2, X = nx + 2 * pad, Y = ny + 2 * pad, Z = nz + 2 * pad, o = org.map(v => v + (0.5 - pad) * vx);
  const field = fn => { const f = new Float32Array(X * Y * Z).fill(-1); for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) f[i + X * (j + Y * k)] = fn(o[0] + i * vx, o[1] + j * vx, o[2] + k * vx); return f; };
  for (let k = 1; k < n; k++) { const m = isosurface(field((x, y, z) => (D.density(x, y, z) - th[k]) / rmin), X, Y, Z, o, vx); if (m.tri.length > 60) out.push({ mesh: m, density: avg(th[k], k + 1 < n ? th[k + 1] : 9), name: `Infill ${Math.round(100 * avg(th[k], k + 1 < n ? th[k + 1] : 9))}%` }); }
  // thicker skin: solid band under the surface where the optimiser asks for more than the standard walls
  const G = new Float32Array(nx * ny * nz).fill(-9), dd = new Float32Array(nx * ny * nz); for (let e = 0; e < ne; e++) { const c = S.col[e], q = S.fem.eg[e]; if (c < 0) continue; const t = s.t[c]; dd[q] = 1; G[q] = t > tmin + 0.35 * bead ? t - S.dep[e] : -0.5 * vx - Math.max(0, S.dep[e]); }
  for (let r = 0; r < 2; r++) { const p = G.slice(), w = dd.slice(), st = [1, -1, nx, -nx, nx * ny, -nx * ny]; for (let q = 0; q < G.length; q++) if (!w[q]) { let s2 = 0, c = 0; for (const d of st) { const v = q + d; if (v >= 0 && v < G.length && w[v]) { s2 += p[v]; c++; } } if (c) { G[q] = s2 / c; dd[q] = 1; } } }
  const m = isosurface(field((x, y, z) => D.tri(G, x, y, z)), X, Y, Z, o, vx); if (m.tri.length > 60) out.push({ mesh: m, density: 1, name: 'Reinforced walls' });
  return { base, zones: out };
}

// slicer pattern closest to each family
const TPMS = ['iwp', 'neovius', 'fischer', 'lidinoid'], NAMES = { bambu: { gyroid: 'gyroid', diamond: 'gyroid', schwarz: 'gyroid', spinodal: 'gyroid', voronoi: 'honeycomb', lines: 'zig-zag', growth: 'gyroid' }, orca: { gyroid: 'gyroid', diamond: 'tpmsd', schwarz: 'gyroid', spinodal: 'gyroid', voronoi: 'honeycomb', lines: 'zig-zag', growth: 'gyroid' }, prusa: { gyroid: 'gyroid', diamond: 'gyroid', schwarz: 'gyroid', spinodal: 'gyroid', voronoi: 'honeycomb', lines: 'rectilinear', growth: 'gyroid' } };
export const slicerPattern = (app, key) => NAMES[app][key] || (TPMS.includes(key) && app === 'orca' && key === 'fischer' ? 'tpmsfk' : 'gyroid');

// template: project saved by the user's own Bambu Studio / OrcaSlicer. Recent versions discard modifier settings when the
// file does not also carry a complete printer project, so its settings travel along.
export function zoned3mf(mesh, Z, { app, name, pattern, walls, skins, lh, template, supports, bed }) {
  const pat = slicerPattern(app, pattern), pct = v => `${Math.round(100 * v)}%`, x = []; const head = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"${app === 'prusa' ? ' xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06"' : ' xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"'}>`;
  if (app === 'prusa') { // one mesh, volumes given as triangle ranges
    const all = [mesh, ...Z.zones.map(z => z.mesh)], nv = all.reduce((s, m) => s + m.pos.length, 0), nt = all.reduce((s, m) => s + m.tri.length, 0), pos = new Float32Array(nv), tri = new Uint32Array(nt), R = []; let a = 0, b = 0;
    for (const m of all) { pos.set(m.pos, a); for (let i = 0; i < m.tri.length; i++) tri[b + i] = m.tri[i] + a / 3; R.push([b / 3, (b + m.tri.length) / 3 - 1]); a += m.pos.length; b += m.tri.length; }
    x.push(head, '<metadata name="slic3rpe:Version3mf">1</metadata><metadata name="Application">Wolff</metadata><resources><object id="1" type="model">'); meshXml({ pos, tri }, x); x.push(`</object></resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 ${bed ? `${bed[0] / 2} ${bed[1] / 2}` : '125 105'} 0" printable="1"/></build></model>`);
    const md = (t, k, v) => `<metadata type="${t}" key="${k}" value="${esc(v)}"/>`, cfg = ['<?xml version="1.0" encoding="UTF-8"?>\n<config>\n<object id="1" instances_count="1">', md('object', 'name', name), md('object', 'fill_density', pct(Z.base)), md('object', 'fill_pattern', pat), md('object', 'perimeters', walls), md('object', 'top_solid_layers', skins), md('object', 'bottom_solid_layers', skins), md('object', 'layer_height', lh), md('object', 'solid_infill_below_area', 0), ...(supports ? [md('object', 'support_material', 1), md('object', 'support_material_auto', 1), md('object', 'support_material_style', 'organic')] : [])];
    R.forEach(([f, l], i) => { cfg.push(`<volume firstid="${f}" lastid="${l}">`, md('volume', 'name', i ? Z.zones[i - 1].name : name)); if (i) cfg.push(md('volume', 'modifier', 1), md('volume', 'volume_type', 'ParameterModifier'), md('volume', 'fill_density', pct(Z.zones[i - 1].density)), md('volume', 'fill_pattern', Z.zones[i - 1].density >= 1 ? 'concentric' : pat)); cfg.push('</volume>'); });
    cfg.push('</object>\n</config>');
    return pack({ '[Content_Types].xml': TYPES, '_rels/.rels': RELS, '3D/3dmodel.model': join(x), 'Metadata/Slic3r_PE_model.config': cfg.join('\n') });
  }
  const parts = [{ mesh, name }, ...Z.zones], N = parts.length + 1; x.push(head, '<metadata name="Application">' + esc(template && template.app || 'BambuStudio-02.00.00.00') + '</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources>');
  parts.forEach((p, i) => { x.push(`<object id="${i + 1}" type="model">`); meshXml(p.mesh, x); x.push('</object>'); });
  x.push(`<object id="${N}" type="model"><components>${parts.map((_, i) => `<component objectid="${i + 1}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>`).join('')}</components></object></resources><build><item objectid="${N}" transform="1 0 0 0 1 0 0 0 1 ${template && template.bed ? `${(template.bed[0] + template.bed[2]) / 2} ${(template.bed[1] + template.bed[3]) / 2}` : bed ? `${bed[0] / 2} ${bed[1] / 2}` : '128 128'} 0" printable="1"/></build></model>`);
  const md = (k, v) => `<metadata key="${k}" value="${esc(v)}"/>`, I = '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1';
  const cfg = `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n<object id="${N}">${md('name', name)}${md('extruder', 1)}${md('sparse_infill_density', pct(Z.base))}${md('sparse_infill_pattern', pat)}${md('wall_loops', walls)}${md('top_shell_layers', skins)}${md('bottom_shell_layers', skins)}${md('layer_height', lh)}${md('minimum_sparse_infill_area', 0)}${supports ? md('enable_support', 1) + md('support_type', 'tree(auto)') + md('support_threshold_angle', 40) : ''}\n${parts.map((p, i) => `<part id="${i + 1}" subtype="${i ? 'modifier_part' : 'normal_part'}">${md('name', p.name)}${md('matrix', I)}${i ? md('sparse_infill_density', pct(p.density)) + md('sparse_infill_pattern', p.density >= 1 ? 'concentric' : pat) + (p.density >= 1 ? md('internal_solid_infill_pattern', 'concentric') : '') : ''}</part>`).join('\n')}\n</object>\n<plate>${md('plater_id', 1)}${md('locked', 'false')}<model_instance>${md('object_id', N)}${md('instance_id', 0)}</model_instance></plate>\n</config>`;
  const files = { '[Content_Types].xml': TYPES, '_rels/.rels': RELS, '3D/3dmodel.model': join(x), 'Metadata/model_settings.config': cfg }; if (template && template.files) files['Metadata/project_settings.config'] = template.files['Metadata/project_settings.config']; return pack(files);
}

export function mesh3mf(meshes, name) {
  const x = ['<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">Wolff</metadata><metadata name="Title">' + esc(name) + '</metadata><resources><object id="1" type="model">'];
  const nv = meshes.reduce((s, m) => s + m.pos.length, 0), nt = meshes.reduce((s, m) => s + m.tri.length, 0), pos = new Float32Array(nv), tri = new Uint32Array(nt); let a = 0, b = 0; for (const m of meshes) { pos.set(m.pos, a); for (let i = 0; i < m.tri.length; i++) tri[b + i] = m.tri[i] + a / 3; a += m.pos.length; b += m.tri.length; }
  meshXml({ pos, tri }, x); x.push('</object></resources><build><item objectid="1"/></build></model>'); return pack({ '[Content_Types].xml': TYPES, '_rels/.rels': RELS, '3D/3dmodel.model': join(x) });
}
export function stl(meshes) {
  const n = meshes.reduce((s, m) => s + m.tri.length / 3, 0), b = new ArrayBuffer(84 + 50 * n), v = new DataView(b); new Uint8Array(b).set(strToU8('Wolff')); v.setUint32(80, n, true); let o = 84;
  for (const m of meshes) for (let t = 0; t < m.tri.length; t += 3) { const P = [0, 1, 2].map(k => [0, 1, 2].map(a => m.pos[3 * m.tri[t + k] + a])), u = P[1].map((q, a) => q - P[0][a]), w = P[2].map((q, a) => q - P[0][a]), N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...N) || 1; for (const q of N) { v.setFloat32(o, q / l, true); o += 4; } for (const p of P) for (const q of p) { v.setFloat32(o, q, true); o += 4; } o += 2; }
  return new Uint8Array(b);
}
