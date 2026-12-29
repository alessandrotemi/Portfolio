// Load paths: curves that follow the main principal stress through the part, from the loads to the supports.
// Positive magnitude = tension, negative = compression.
export function principal(s, seed = null) { // largest-magnitude principal stress of [xx yy zz yz xz xy] and its direction
  const [a, b, c, f, e, d] = s, q = (a + b + c) / 3, p1 = d * d + e * e + f * f, p2 = (a - q) ** 2 + (b - q) ** 2 + (c - q) ** 2 + 2 * p1; if (p2 < 1e-20) return { v: q, n: seed || [0, 0, 1] };
  const p = Math.sqrt(p2 / 6), B = [(a - q) / p, (b - q) / p, (c - q) / p, f / p, e / p, d / p], det = B[0] * (B[1] * B[2] - B[3] * B[3]) - B[5] * (B[5] * B[2] - B[3] * B[4]) + B[4] * (B[5] * B[3] - B[1] * B[4]), phi = Math.acos(Math.max(-1, Math.min(1, det / 2))) / 3;
  const l1 = q + 2 * p * Math.cos(phi), l3 = q + 2 * p * Math.cos(phi + 2 * Math.PI / 3), v = Math.abs(l1) >= Math.abs(l3) ? l1 : l3, R = [[a - v, d, e], [d, b - v, f], [e, f, c - v]], X = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const C = [X(R[0], R[1]), X(R[0], R[2]), X(R[1], R[2])].map(n => [Math.hypot(...n), n]).sort((m, n) => n[0] - m[0])[0]; return { v, n: C[0] > 1e-12 ? C[1].map(k => k / C[0]) : seed || [0, 0, 1] };
}
export function loadPaths(S, sig, { count = 220, step = 0.6 } = {}) {
  const { fem, g, ne } = S, { nx, ny, nz, h, org } = g, em = fem.emap, T = [0, 0, 0, 0, 0, 0];
  const at = p => { const u = [0, 1, 2].map(a => (p[a] - org[a]) / h - 0.5), f = u.map(Math.floor); let n = 0; T.fill(0); for (let c = 0; c < 8; c++) { const i = f[0] + (c & 1), j = f[1] + (c >> 1 & 1), k = f[2] + (c >> 2); if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) continue; const e = em[i + nx * (j + ny * k)]; if (e < 0) continue; const w = (c & 1 ? u[0] - f[0] : 1 - u[0] + f[0]) * (c & 2 ? u[1] - f[1] : 1 - u[1] + f[1]) * (c & 4 ? u[2] - f[2] : 1 - u[2] + f[2]); for (let m = 0; m < 6; m++) T[m] += w * sig[6 * e + m]; n += w; } return n > 0.35; };
  const mag = new Float32Array(ne); let mx = 0; for (let e = 0; e < ne; e++) { mag[e] = Math.abs(principal(sig.subarray(6 * e, 6 * e + 6)).v); } const sorted = mag.slice().sort(), ref = sorted[Math.floor(0.97 * ne)] || 1; mx = ref;
  const order = Array.from({ length: ne }, (_, e) => e).filter(e => mag[e] > 0.12 * ref).sort((a, b) => mag[b] - mag[a]), used = new Uint8Array(nx * ny * nz), out = [], L = 1.2 * Math.hypot(nx, ny, nz) * h, cell = p => { const i = Math.floor((p[0] - org[0]) / h), j = Math.floor((p[1] - org[1]) / h), k = Math.floor((p[2] - org[2]) / h); return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + nx * (j + ny * k); };
  const gap = Math.max(1, Math.round(Math.cbrt(ne / count) * 0.5)), near = q => { const i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / nx / ny); for (let c = -gap; c <= gap; c++) for (let b = -gap; b <= gap; b++) for (let a = -gap; a <= gap; a++) { const x = i + a, y = j + b, z = k + c; if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue; if (used[x + nx * (y + ny * z)]) return true; } return false; };
  for (const e of order) {
    if (out.length >= count) break; const q = fem.eg[e]; if (near(q)) continue; const p0 = [org[0] + (q % nx + .5) * h, org[1] + (Math.floor(q / nx) % ny + .5) * h, org[2] + (Math.floor(q / nx / ny) + .5) * h], half = [], cells = [];
    for (const s of [1, -1]) { let p = p0.slice(), d = null, sign = 0; const pts = []; for (let i = 0; i < L / (step * h); i++) { if (!at(p)) break; const r = principal(T, d); if (Math.abs(r.v) < 0.05 * ref) break; if (!sign) sign = Math.sign(r.v); if (Math.sign(r.v) !== sign) break; let n = r.n; if (d ? n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0 : s < 0) n = n.map(v => -v); if (d && n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0.5) break; d = n; pts.push([...p, r.v]); const c = cell(p); if (c >= 0) cells.push(c); p = p.map((v, a) => v + step * h * n[a]); } half.push(pts); }
    const line = [...half[1].reverse(), ...half[0].slice(1)]; for (const c of cells) used[c] = 1; used[q] = 1; if (line.length * step * h > 0.09 * Math.hypot(nx, ny, nz) * h) out.push(Float32Array.from(line.flat()));
  }
  return { lines: out, max: mx };
}
