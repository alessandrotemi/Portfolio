// Toolpath as curves: DXF for Rhino (one layer per line type) and JSON for the Grasshopper component.
import { length } from './poly.js';
const LAY = ['Parete_esterna', 'Pareti', 'Pareti_rinforzo', 'Pieni', 'Infill'], COL = [5, 4, 1, 2, 7];
export function dxf(tp) {
  const o = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', String(LAY.length)]; LAY.forEach((n, i) => o.push('0', 'LAYER', '2', n, '70', '0', '62', String(COL[i]), '6', 'CONTINUOUS')); o.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'); const parts = [o.join('\n')], f = v => v.toFixed(3);
  for (const l of tp.layers) { const b = [], z = f(l.z); for (const p of l.paths) { if (p.k > 4) continue; b.push('0', 'POLYLINE', '8', LAY[p.k], '66', '1', '70', p.closed ? '9' : '8', '10', '0', '20', '0', '30', z); for (let i = 0; i < p.p.length; i += 2) b.push('0', 'VERTEX', '8', LAY[p.k], '10', f(p.p[i]), '20', f(p.p[i + 1]), '30', z, '70', '32'); b.push('0', 'SEQEND', '8', LAY[p.k]); } if (b.length) parts.push(b.join('\n')); }
  parts.push('0\nENDSEC\n0\nEOF\n'); return parts.join('\n');
}
export function curvesJson(tp, info) {
  const r = v => Math.round(v * 1000) / 1000, D = tp.design;
  return JSON.stringify({ format: 'wolff-curves', version: 1, units: 'mm', info, types: LAY, layers: tp.layers.map(l => ({ z: r(l.z), h: r(l.h), paths: l.paths.filter(p => p.k <= 4 && length(p.p, p.closed) > 0.5).map(p => ({ type: p.k, closed: p.closed, width: r(p.w), density: p.k === 4 ? r(D.density(p.p[0], p.p[1], l.z)) : 1, pts: Array.from(p.p, r) })) })) });
}
export const GH_COMPONENT = `"""Wolff: legge il file .json dei percorsi e lo ricostruisce come polilinee.
Rhino 8, componente Python 3 Script. Ingressi: path (str), first (int), last (int), types (list di int, vuoto = tutti).
Uscite: curves, widths, heights, densities, kinds (alberi: un ramo per strato), info (testo).
"""
import json
import Rhino.Geometry as rg
import Rhino
from Grasshopper import DataTree
from Grasshopper.Kernel.Data import GH_Path

curves, widths, heights, densities, kinds = DataTree[object](), DataTree[object](), DataTree[object](), DataTree[object](), DataTree[object]()
info = "Waiting for a file"
if path:
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    # files are in millimetres: converted here to the units of the document
    k = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, Rhino.RhinoDoc.ActiveDoc.ModelUnitSystem)
    a = first if first is not None else 0
    b = last if last is not None else len(data["layers"]) - 1
    keep = set(types) if types else None
    n = 0
    for i, layer in enumerate(data["layers"]):
        if i < a or i > b:
            continue
        branch = GH_Path(i)
        for p in layer["paths"]:
            if keep is not None and p["type"] not in keep:
                continue
            q = p["pts"]
            pl = rg.Polyline([rg.Point3d(q[j] * k, q[j + 1] * k, layer["z"] * k) for j in range(0, len(q), 2)])
            if p["closed"]:
                pl.Add(pl[0])
            if pl.Count < 2:
                continue
            curves.Add(pl.ToPolylineCurve(), branch)
            widths.Add(p["width"] * k, branch)
            heights.Add(layer["h"] * k, branch)
            densities.Add(p["density"], branch)
            kinds.Add(data["types"][p["type"]], branch)
            n += 1
    info = "INFO: {} polylines, {} layers, units x{:g}".format(n, len(data["layers"]), k)
`;
