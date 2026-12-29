// Voxel model of a closed mesh: exact fill fraction, signed distance to the skin, nearest triangle.
import { bounds, pointTriangle, volume } from './geometry.js';

export function makeGrid(mesh, targetCount, opts = {}) {
  const b = bounds(mesh), vol = Math.abs(volume(mesh));
  let h = opts.h || Math.cbrt(vol / targetCount);
  const thin = Math.min(...b.size); h = thin / Math.max(3, Math.round(thin / h)); // whole voxels across the thinnest side
  let lv = 1, n = b.size.map(s => Math.max(2, Math.ceil(s / h - 1e-6)));
  // multigrid levels: coarsest grid at least 2 cells thick on the thinnest side, at most ~500 cells
  const count = l => n.reduce((p, v) => p * Math.ceil(v / (1 << l)), 1);
  while (lv < 7 && (count(lv - 1) > 260) && Math.min(...n) / (1 << lv) >= 0.9) lv++;
  while (lv < 8 && count(lv - 1) > 1200) lv++;
  const m = 1 << (lv - 1); n = n.map(v => Math.ceil(v / m) * m);
  const org = b.lo.slice();
  return { nx: n[0], ny: n[1], nz: n[2], h, org, levels: lv };
}

// Fraction of each voxel inside the mesh, by exact intervals along X on S x S rays per voxel.
export function fillFraction(mesh, g, S = 3) {
  const { nx, ny, nz, h, org } = g, frac = new Float32Array(nx * ny * nz), p = mesh.pos, T = mesh.tri;
  const ry = ny * S, rz = nz * S, step = h / S, eps = step * 0.0137, y0 = org[1] + step / 2 + eps, z0 = org[2] + step / 2 + eps * 0.71;
  const count = new Uint32Array(ry * rz + 1); let hits = null, odd = 0;
  for (let pass = 0; pass < 2; pass++) {
    if (pass) { let s = 0; for (let i = 0; i <= ry * rz; i++) { const c = count[i]; count[i] = s; s += c; } hits = new Float32Array(s); }
    for (let t = 0; t < T.length; t += 3) {
      const a = 3 * T[t], b = 3 * T[t + 1], c = 3 * T[t + 2];
      const ay = p[a + 1], az = p[a + 2], by = p[b + 1], bz = p[b + 2], cy = p[c + 1], cz = p[c + 2];
      const det = (by - ay) * (cz - az) - (cy - ay) * (bz - az); if (Math.abs(det) < 1e-14) continue;
      const k0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / step)), k1 = Math.min(rz - 1, Math.floor((Math.max(az, bz, cz) - z0) / step));
      const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / step)), j1 = Math.min(ry - 1, Math.floor((Math.max(ay, by, cy) - y0) / step));
      for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) {
        const y = y0 + j * step - ay, z = z0 + k * step - az;
        const u = (y * (cz - az) - (cy - ay) * z) / det, v = ((by - ay) * z - y * (bz - az)) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const r = j + ry * k;
        if (pass) hits[count[r]++] = p[a] + u * (p[b] - p[a]) + v * (p[c] - p[a]); else count[r]++;
      }
    }
  }
  const w = 1 / (S * S);
  for (let r = 0, s = 0; r < ry * rz; r++) {
    const e = count[r]; if (e === s) continue;
    const L = hits.subarray(s, e).sort(); s = e; if (L.length & 1) odd++;
    const j = Math.floor((r % ry) / S), k = Math.floor(Math.floor(r / ry) / S), base = nx * (j + ny * k);
    for (let i = 0; i + 1 < L.length; i += 2) {
      let a = (L[i] - org[0]) / h, b = (L[i + 1] - org[0]) / h; a = Math.max(0, a); b = Math.min(nx, b); if (b <= a) continue;
      const i0 = Math.floor(a), i1 = Math.min(nx - 1, Math.floor(b));
      for (let q = i0; q <= i1; q++) frac[base + q] += w * (Math.min(b, q + 1) - Math.max(a, q));
    }
  }
  return { frac, oddRays: odd };
}

// Distance from voxel centres to the skin (positive), within `band` mm; also nearest triangle.
export function skinDistance(mesh, g, band, mask) {
  const { nx, ny, nz, h, org } = g, N = nx * ny * nz, dist = new Float32Array(N).fill(1e9), near = new Int32Array(N).fill(-1), p = mesh.pos, T = mesh.tri;
  const cxyz = (i, a) => org[a] + (i + 0.5) * h;
  for (let t = 0; t < T.length; t += 3) {
    const a = 3 * T[t], b = 3 * T[t + 1], c = 3 * T[t + 2], lo = [0, 0, 0], hi = [0, 0, 0], n = [nx, ny, nz];
    for (let q = 0; q < 3; q++) { lo[q] = Math.max(0, Math.floor((Math.min(p[a + q], p[b + q], p[c + q]) - org[q]) / h - 1)); hi[q] = Math.min(n[q] - 1, Math.floor((Math.max(p[a + q], p[b + q], p[c + q]) - org[q]) / h + 1)); }
    // large triangles: skip voxels far from the plane
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx; const l = Math.hypot(mx, my, mz); if (l < 1e-14) continue; mx /= l; my /= l; mz /= l;
    const off = mx * p[a] + my * p[a + 1] + mz * p[a + 2];
    for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) {
      const y = cxyz(j, 1), z = cxyz(k, 2), pl = my * y + mz * z - off;
      for (let i = lo[0]; i <= hi[0]; i++) {
        const x = cxyz(i, 0); if (Math.abs(pl + mx * x) > 1.75 * h) continue;
        const d = pointTriangle(x, y, z, p, a, b, c), q = i + nx * (j + ny * k);
        if (d < dist[q]) { dist[q] = d; near[q] = t / 3; }
      }
    }
  }
  const b2 = band * band, st = [1, nx, nx * ny];
  for (let sweep = 0; sweep < 2; sweep++) for (let o = 0; o < 8; o++) {
    const dx = o & 1 ? -1 : 1, dy = o & 2 ? -1 : 1, dz = o & 4 ? -1 : 1;
    for (let k = dz > 0 ? 0 : nz - 1; k >= 0 && k < nz; k += dz) for (let j = dy > 0 ? 0 : ny - 1; j >= 0 && j < ny; j += dy) for (let i = dx > 0 ? 0 : nx - 1; i >= 0 && i < nx; i += dx) {
      const q = i + nx * (j + ny * k); if (mask && !mask[q]) continue;
      const x = cxyz(i, 0), y = cxyz(j, 1), z = cxyz(k, 2);
      for (let a = 0; a < 3; a++) {
        const pi = a === 0 ? i - dx : a === 1 ? j - dy : k - dz, lim = a === 0 ? nx : a === 1 ? ny : nz; if (pi < 0 || pi >= lim) continue;
        const r = q - (a === 0 ? dx * st[0] : a === 1 ? dy * st[1] : dz * st[2]), t = near[r];
        if (t < 0 || t === near[q] || dist[r] > b2) continue;
        const d = pointTriangle(x, y, z, p, 3 * T[3 * t], 3 * T[3 * t + 1], 3 * T[3 * t + 2]);
        if (d < dist[q]) { dist[q] = d; near[q] = t; }
      }
    }
  }
  for (let q = 0; q < N; q++) dist[q] = near[q] < 0 ? 1e6 : Math.sqrt(dist[q]);
  return { dist, near };
}
