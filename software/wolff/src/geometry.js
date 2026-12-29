// Triangle mesh helpers. A mesh is { pos: Float32Array(3n), tri: Uint32Array(3m) }, millimetres, Z = build direction.

export function weld(soup, tol = 1e-4) {
  // soup: Float32Array of 9 numbers per triangle
  const n = soup.length / 3, map = new Map(), pos = [], idx = new Uint32Array(n), q = 1 / tol;
  for (let i = 0; i < n; i++) {
    const x = soup[3 * i], y = soup[3 * i + 1], z = soup[3 * i + 2];
    const k = Math.round(x * q) + ',' + Math.round(y * q) + ',' + Math.round(z * q);
    let v = map.get(k);
    if (v === undefined) { v = pos.length / 3; map.set(k, v); pos.push(x, y, z); }
    idx[i] = v;
  }
  const tri = [];
  for (let t = 0; t < n; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if (a !== b && b !== c && a !== c) tri.push(a, b, c); }
  return { pos: Float32Array.from(pos), tri: Uint32Array.from(tri) };
}

export function bounds(m) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < m.pos.length; i++) { const a = i % 3; if (m.pos[i] < lo[a]) lo[a] = m.pos[i]; if (m.pos[i] > hi[a]) hi[a] = m.pos[i]; }
  return { lo, hi, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
}

export function triNormals(m) {
  const n = m.tri.length / 3, out = new Float32Array(3 * n), area = new Float32Array(n);
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [m.tri[3 * t] * 3, m.tri[3 * t + 1] * 3, m.tri[3 * t + 2] * 3], p = m.pos;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    out[3 * t] = x / l; out[3 * t + 1] = y / l; out[3 * t + 2] = z / l; area[t] = l / 2;
  }
  return { normal: out, area };
}

export function volume(m) {
  let v = 0; const p = m.pos;
  for (let t = 0; t < m.tri.length; t += 3) {
    const a = 3 * m.tri[t], b = 3 * m.tri[t + 1], c = 3 * m.tri[t + 2];
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

// Edge adjacency: for every triangle the 3 neighbours (-1 when open). Also counts open and non-manifold edges.
export function adjacency(m) {
  const T = m.tri, L = T.length, nb = new Int32Array(L).fill(-1), nv = m.pos.length / 3, head = new Int32Array(nv).fill(-1), next = new Int32Array(L), end = new Int32Array(L), used = new Uint8Array(L); let bad = 0, open = 0;
  // edges in a list per vertex (their lower one): much faster than a map with one key per edge
  for (let i = 0; i < L; i++) {
    const t = i / 3 | 0, p = T[i], q = T[i % 3 === 2 ? i - 2 : i + 1], a = p < q ? p : q, b = p < q ? q : p; let o = head[a]; while (o >= 0 && end[o] !== b) o = next[o];
    if (o < 0) { end[i] = b; next[i] = head[a]; head[a] = i; open++; } else if (used[o]) bad++; else { nb[i] = o / 3 | 0; nb[o] = t; used[o] = 1; open--; }
  }
  return { nb, open, nonManifold: bad };
}

// Grows a smooth patch from a seed triangle: neighbours whose normals turn less than `angle` degrees.
export function growPatch(m, nb, normal, seed, angle = 25) {
  const c = Math.cos(angle * Math.PI / 180), seen = new Uint8Array(m.tri.length / 3), out = [seed], N = (t, a) => normal[3 * t + a];
  seen[seed] = 1;
  for (let i = 0; i < out.length; i++) for (let e = 0; e < 3; e++) {
    const t = out[i], q = nb[3 * t + e]; if (q < 0 || seen[q]) continue;
    if (N(t, 0) * N(q, 0) + N(t, 1) * N(q, 1) + N(t, 2) * N(q, 2) >= c) { seen[q] = 1; out.push(q); }
  }
  return out;
}

export function transform(m, R, drop = true) {
  // R: 9 numbers row-major. Puts the part back on the plate, centred on the origin.
  const p = new Float32Array(m.pos.length);
  for (let i = 0; i < p.length; i += 3) for (let a = 0; a < 3; a++) p[i + a] = R[3 * a] * m.pos[i] + R[3 * a + 1] * m.pos[i + 1] + R[3 * a + 2] * m.pos[i + 2];
  const out = { pos: p, tri: m.tri };
  return drop ? settle(out) : out;
}
export function settle(m) {
  const b = bounds(m), cx = (b.lo[0] + b.hi[0]) / 2, cy = (b.lo[1] + b.hi[1]) / 2;
  for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] -= cx; m.pos[i + 1] -= cy; m.pos[i + 2] -= b.lo[2]; }
  return m;
}
export function scaleMesh(m, s) { const p = m.pos.map(v => v * s); return settle({ pos: p, tri: m.tri }); }

// Rotation taking unit vector a to unit vector b
export function rotationBetween(a, b) {
  const v = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (c > 0.999999) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (c < -0.999999) { return Math.abs(a[0]) < 0.9 ? [1, 0, 0, 0, -1, 0, 0, 0, -1] : [-1, 0, 0, 0, 1, 0, 0, 0, -1]; }
  const k = 1 / (1 + c), [x, y, z] = v;
  return [c + x * x * k, x * y * k - z, x * z * k + y, y * x * k + z, c + y * y * k, y * z * k - x, z * x * k - y, z * y * k + x, c + z * z * k];
}

export function pointTriangle(px, py, pz, p, a, b, c, out) {
  // closest point on triangle (Ericson). a,b,c: offsets into p
  const ax = p[a], ay = p[a + 1], az = p[a + 2], bx = p[b], by = p[b + 1], bz = p[b + 2], cx = p[c], cy = p[c + 1], cz = p[c + 2];
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az, apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let u, v;
  if (d1 <= 0 && d2 <= 0) { u = 0; v = 0; }
  else {
    const bpx = px - bx, bpy = py - by, bpz = pz - bz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { u = 1; v = 0; }
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { u = d1 / (d1 - d3); v = 0; }
      else {
        const cpx = px - cx, cpy = py - cy, cpz = pz - cz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) { u = 0; v = 1; }
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) { u = 0; v = d2 / (d2 - d6); }
          else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); u = 1 - w; v = w; }
            else { const s = 1 / (va + vb + vc); u = vb * s; v = vc * s; }
          }
        }
      }
    }
  }
  const x = ax + abx * u + acx * v, y = ay + aby * u + acy * v, z = az + abz * u + acz * v;
  if (out) { out[0] = x; out[1] = y; out[2] = z; }
  return (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2;
}
