// Wolff geometry core: signed distance fields on a regular grid, for the finishing of the printed surface.
// Grid value (i, j, k) sits at origin + h * (i, j, k); index i + nx * (j + ny * k). Negative inside.
#include <wasm_simd128.h>
typedef unsigned int u32; typedef int i32; typedef float f32; typedef unsigned char u8; typedef unsigned long uptr;
#define EXPORT(n) __attribute__((export_name(#n)))
extern unsigned char __heap_base; static u32 hp = 0;
EXPORT(alloc) void *alloc(u32 n) {
  if (!hp) hp = (u32)&__heap_base; hp = (hp + 63u) & ~63u; u32 p = hp; hp += n + 16;
  u32 need = (hp + 65535u) >> 16, cur = __builtin_wasm_memory_size(0);
  if (need > cur && __builtin_wasm_memory_grow(0, need - cur) == (u32)-1) { hp = p; return 0; }
  return (void *)p;
}
EXPORT(mark) u32 mark(void) { if (!hp) hp = (u32)&__heap_base; return hp; }
EXPORT(release) void release(u32 m) { hp = m; }
typedef f32 v4 __attribute__((vector_size(16), aligned(4)));
static inline f32 SQ(f32 x) { return __builtin_sqrtf(x); }
static inline f32 AB(f32 x) { return __builtin_fabsf(x); }
static inline f32 MN(f32 a, f32 b) { return a < b ? a : b; }
static inline f32 MX(f32 a, f32 b) { return a > b ? a : b; }

// squared distance from a point to a triangle, closest point in q
static f32 triangle(const f32 *p, const f32 *a, const f32 *b, const f32 *c, f32 *q) {
  f32 ab[3], ac[3], ap[3]; for (int i = 0; i < 3; i++) { ab[i] = b[i] - a[i]; ac[i] = c[i] - a[i]; ap[i] = p[i] - a[i]; }
#define D3(u, v) (u[0] * v[0] + u[1] * v[1] + u[2] * v[2])
  f32 d1 = D3(ab, ap), d2 = D3(ac, ap), v = 0, w = 0; if (d1 <= 0 && d2 <= 0) goto end;
  { f32 bp[3] = {p[0] - b[0], p[1] - b[1], p[2] - b[2]}, d3 = D3(ab, bp), d4 = D3(ac, bp); if (d3 >= 0 && d4 <= d3) { v = 1; goto end; }
    f32 vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); goto end; }
    f32 cp[3] = {p[0] - c[0], p[1] - c[1], p[2] - c[2]}, d5 = D3(ab, cp), d6 = D3(ac, cp); if (d6 >= 0 && d5 <= d6) { w = 1; goto end; }
    f32 vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { w = d2 / (d2 - d6); goto end; }
    f32 va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + d5 - d6); v = 1 - w; goto end; }
    f32 dn = 1 / (va + vb + vc); v = vb * dn; w = vc * dn; }
end:; f32 s = 0; for (int i = 0; i < 3; i++) { q[i] = a[i] + v * ab[i] + w * ac[i]; s += (p[i] - q[i]) * (p[i] - q[i]); } return s;
}
// Closest triangle within `band` cells of a surface. d: unsigned distance (big where nothing is near), id: its triangle or -1
EXPORT(near_mesh) void near_mesh(const f32 *pos, const i32 *tri, int nt, int nx, int ny, int nz, f32 h, f32 ox, f32 oy, f32 oz, f32 band, f32 *d, i32 *id) {
  int N = nx * ny * nz, n[3] = {nx, ny, nz}; f32 o[3] = {ox, oy, oz}, big = 1e6f; for (int i = 0; i < N; i++) { d[i] = big; id[i] = -1; }
  for (int t = 0; t < nt; t++) {
    const f32 *a = pos + 3 * tri[3 * t], *b = pos + 3 * tri[3 * t + 1], *c = pos + 3 * tri[3 * t + 2]; int lo[3], hi[3];
    for (int x = 0; x < 3; x++) { f32 l = MN(a[x], MN(b[x], c[x])), u = MX(a[x], MX(b[x], c[x])); lo[x] = (int)__builtin_ceilf((l - o[x]) / h - band); hi[x] = (int)__builtin_floorf((u - o[x]) / h + band); if (lo[x] < 0) lo[x] = 0; if (hi[x] > n[x] - 1) hi[x] = n[x] - 1; }
    f32 u[3], v[3], m[3]; for (int x = 0; x < 3; x++) { u[x] = b[x] - a[x]; v[x] = c[x] - a[x]; } m[0] = u[1] * v[2] - u[2] * v[1]; m[1] = u[2] * v[0] - u[0] * v[2]; m[2] = u[0] * v[1] - u[1] * v[0]; f32 l = SQ(D3(m, m)); if (l > 0) for (int x = 0; x < 3; x++) m[x] /= l; f32 reach = band * h;
    for (int k = lo[2]; k <= hi[2]; k++) for (int j = lo[1]; j <= hi[1]; j++) for (int i = lo[0]; i <= hi[0]; i++) {
      f32 p[3] = {ox + h * i, oy + h * j, oz + h * k}, w[3] = {p[0] - a[0], p[1] - a[1], p[2] - a[2]}, e = AB(D3(w, m)); int g = i + nx * (j + ny * k); if (l > 0 && (e > reach || e * e >= d[g])) continue;
      f32 q[3], s = triangle(p, a, b, c, q); if (s < d[g] && s <= reach * reach) { d[g] = s; id[g] = t; }
    }
  }
  for (int i = 0; i < N; i++) if (d[i] < big) d[i] = SQ(d[i]);
}
// Inside or outside, by counting crossings along rays in x, y and z: two votes out of three win, so small holes in a file do no harm.
// vote: nx * ny * nz bytes, returns the votes
EXPORT(inside) void inside(const f32 *pos, const i32 *tri, int nt, int nx, int ny, int nz, f32 h, f32 ox, f32 oy, f32 oz, u8 *vote) {
  int n[3] = {nx, ny, nz}, st[3] = {1, nx, nx * ny}; f32 o[3] = {ox, oy, oz}; for (int i = 0; i < nx * ny * nz; i++) vote[i] = 0;
  u32 keep = mark(); u8 *flip = alloc((uptr)nx * ny * nz);
  for (int x = 0; x < 3; x++) {
    int y = (x + 1) % 3, z = (x + 2) % 3; for (int i = 0; i < nx * ny * nz; i++) flip[i] = 0;
    for (int t = 0; t < nt; t++) {
      const f32 *a = pos + 3 * tri[3 * t], *b = pos + 3 * tri[3 * t + 1], *c = pos + 3 * tri[3 * t + 2]; const f32 jy = 0.00137f, jz = 0.00231f; // rays never pass exactly through a corner of a drawn part
      double ay = (a[y] - o[y]) / h - jy, by = (b[y] - o[y]) / h - jy, cy = (c[y] - o[y]) / h - jy, az = (a[z] - o[z]) / h - jz, bz = (b[z] - o[z]) / h - jz, cz = (c[z] - o[z]) / h - jz, ar = (by - ay) * (cz - az) - (cy - ay) * (bz - az); if (ar == 0) continue;
      double ly = ay < by ? ay : by, hy = ay > by ? ay : by, lz = az < bz ? az : bz, hz = az > bz ? az : bz; if (cy < ly) ly = cy; if (cy > hy) hy = cy; if (cz < lz) lz = cz; if (cz > hz) hz = cz;
      for (int k = (int)__builtin_ceil(lz); k <= hz; k++) for (int j = (int)__builtin_ceil(ly); j <= hy; j++) {
        if (j < 0 || k < 0 || j >= n[y] || k >= n[z]) continue;
        double e0 = (by - ay) * (k - az) - (j - ay) * (bz - az), e1 = (cy - by) * (k - bz) - (j - by) * (cz - bz), e2 = (ay - cy) * (k - cz) - (j - cy) * (az - cz); int s0 = e0 > 0 || (e0 == 0 && ar > 0), s1 = e1 > 0 || (e1 == 0 && ar > 0), s2 = e2 > 0 || (e2 == 0 && ar > 0), s = ar > 0;
        if (s0 != s || s1 != s || s2 != s) continue; double X = ((e1 * a[x] + e2 * b[x] + e0 * c[x]) / ar - o[x]) / h; int i = (int)__builtin_ceil(X); if (i < 0) i = 0; if (i < n[x]) flip[i * st[x] + j * st[y] + k * st[z]] ^= 1;
      }
    }
    for (int k = 0; k < n[z]; k++) for (int j = 0; j < n[y]; j++) { u8 s = 0; int g = j * st[y] + k * st[z]; for (int i = 0; i < n[x]; i++, g += st[x]) { s ^= flip[g]; vote[g] += s; } }
  }
  release(keep);
}
// Turns any field with the right zero surface into a distance: exact next to the surface, then sweeps of the eikonal equation over
// the rows that lie within `band` (mm) of it, four cells at a time. Values stop at the band. t: scratch, same size
EXPORT(redistance) void redistance(f32 *d, f32 *t, int nx, int ny, int nz, f32 h, f32 band) {
  int X = nx * ny, R = ny * nz; static f32 lo[4104], hi[4104], buf[4112], out[4112]; if (nx > 4096) return; u32 keep = mark(); u8 *act = alloc(R + 1);
  const v128_t zero = wasm_f32x4_splat(0), B = wasm_f32x4_splat(band), H = wasm_f32x4_splat(h), H2 = wasm_f32x4_splat(2 * h * h), HH = wasm_f32x4_splat(h * h), half = wasm_f32x4_splat(0.5f), third = wasm_f32x4_splat(1.f / 3), three = wasm_f32x4_splat(3), eps = wasm_f32x4_splat(1e-4f * h);
  for (int r = 0; r < R; r++) { // distance of the cells that touch the surface; negative = fixed
    int j = r % ny, k = r / ny; const f32 *q = d + (uptr)r * nx, *yl = j ? q - nx : q, *yu = j < ny - 1 ? q + nx : q, *zl = k ? q - X : q, *zu = k < nz - 1 ? q + X : q; f32 *o = t + (uptr)r * nx; u8 any = 0;
    for (int i = 0; i < nx; i++) {
      f32 v = q[i]; int in = v < 0; f32 xl = i ? q[i - 1] : v, xu = i < nx - 1 ? q[i + 1] : v; if (v != 0 && (xl < 0) == in && (xu < 0) == in && (yl[i] < 0) == in && (yu[i] < 0) == in && (zl[i] < 0) == in && (zu[i] < 0) == in) { o[i] = band; continue; }
      any = 1; if (v == 0) { o[i] = 0; continue; } f32 s = 0, m = 0; if ((xl < 0) != in) m = (v - xl) / v; if ((xu < 0) != in) m = MX(m, (v - xu) / v); s += m * m; m = 0; if ((yl[i] < 0) != in) m = (v - yl[i]) / v; if ((yu[i] < 0) != in) m = MX(m, (v - yu[i]) / v); s += m * m; m = 0; if ((zl[i] < 0) != in) m = (v - zl[i]) / v; if ((zu[i] < 0) != in) m = MX(m, (v - zu[i]) / v); s += m * m;
      o[i] = -MN(band, h / SQ(s));
    }
    act[r] = any;
  }
  int rounds = (int)(band / h / 9) + 1;
  for (int p = 0; p < 4 * rounds; p++) {
    int dy = p & 1 ? -1 : 1, dz = p & 2 ? -1 : 1; static int moved; if (!(p & 3)) { if (p && !moved) break; moved = 0; }
    for (int kk = 0; kk < nz; kk++) { int k = dz > 0 ? kk : nz - 1 - kk; for (int jj = 0; jj < ny; jj++) {
      int j = dy > 0 ? jj : ny - 1 - jj, r = j + ny * k; if (!(act[r] | (j ? act[r - 1] : 0) | (j < ny - 1 ? act[r + 1] : 0) | (k ? act[r - ny] : 0) | (k < nz - 1 ? act[r + ny] : 0))) continue;
      f32 *q = t + (uptr)r * nx; const f32 *yl = j ? q - nx : q, *yu = j < ny - 1 ? q + nx : q, *zl = k ? q - X : q, *zu = k < nz - 1 ? q + X : q; int i = 0;
      for (; i + 4 <= nx; i += 4) { v128_t b = wasm_f32x4_pmin(wasm_f32x4_abs(wasm_v128_load(yl + i)), wasm_f32x4_abs(wasm_v128_load(yu + i))), c = wasm_f32x4_pmin(wasm_f32x4_abs(wasm_v128_load(zl + i)), wasm_f32x4_abs(wasm_v128_load(zu + i))); wasm_v128_store(lo + i, wasm_f32x4_pmin(b, c)); wasm_v128_store(hi + i, wasm_f32x4_pmax(b, c)); }
      for (; i < nx; i++) { f32 b = MN(AB(yl[i]), AB(yu[i])), c = MN(AB(zl[i]), AB(zu[i])); lo[i] = MN(b, c); hi[i] = MX(b, c); } for (int e = nx; e < nx + 4; e++) lo[e] = hi[e] = band;
      f32 *A = buf, *C = out; A[0] = band; for (i = 0; i < nx; i++) A[i + 1] = q[i]; for (i = nx + 1; i < nx + 8; i++) A[i] = -band; A[nx + 1] = band; C[0] = band; int hit = 0;
      for (int in = 0; in < 3; in++) { // three steps along the row, each reading the last one
        v128_t ch = zero; for (i = 0; i < nx; i += 4) {
          v128_t u = wasm_v128_load(A + i + 1), U = wasm_f32x4_abs(u), a = wasm_f32x4_pmin(wasm_f32x4_abs(wasm_v128_load(A + i)), wasm_f32x4_abs(wasm_v128_load(A + i + 2))), o = wasm_v128_load(lo + i), m = wasm_v128_load(hi + i), s0 = wasm_f32x4_pmin(a, o), x = wasm_f32x4_pmax(a, o), s1 = wasm_f32x4_pmin(x, m), s2 = wasm_f32x4_pmax(x, m);
          v128_t e1 = wasm_f32x4_add(s0, H), df = wasm_f32x4_sub(s0, s1), sm = wasm_f32x4_add(s0, s1), e2 = wasm_f32x4_mul(half, wasm_f32x4_add(sm, wasm_f32x4_sqrt(wasm_f32x4_max(zero, wasm_f32x4_sub(H2, wasm_f32x4_mul(df, df)))))), S = wasm_f32x4_add(sm, s2), Q = wasm_f32x4_sub(wasm_f32x4_add(wasm_f32x4_add(wasm_f32x4_mul(s0, s0), wasm_f32x4_mul(s1, s1)), wasm_f32x4_mul(s2, s2)), HH), e3 = wasm_f32x4_mul(third, wasm_f32x4_add(S, wasm_f32x4_sqrt(wasm_f32x4_max(zero, wasm_f32x4_sub(wasm_f32x4_mul(S, S), wasm_f32x4_mul(three, Q))))));
          v128_t e = wasm_v128_bitselect(wasm_v128_bitselect(e3, e2, wasm_f32x4_gt(e2, s2)), e1, wasm_f32x4_gt(e1, s1)), go = wasm_v128_and(wasm_f32x4_gt(u, zero), wasm_f32x4_lt(wasm_f32x4_add(e, eps), U)); ch = wasm_v128_or(ch, go); wasm_v128_store(C + i + 1, wasm_v128_bitselect(e, u, go));
        }
        C[nx + 1] = band; if (!wasm_v128_any_true(ch)) break; hit = 1; f32 *z = A; A = C; C = z; C[0] = band;
      }
      if (hit) { for (i = 0; i < nx; i++) q[i] = A[i + 1]; act[r] = 1; moved = 1; }
    } }
  }
  release(keep); (void)B; int N = X * nz, g = 0; const v128_t sign = wasm_i32x4_splat((int)0x80000000);
  for (; g + 4 <= N; g += 4) { v128_t s = wasm_v128_load(d + g), v = wasm_f32x4_abs(wasm_v128_load(t + g)); wasm_v128_store(d + g, wasm_v128_or(v, wasm_v128_and(wasm_f32x4_lt(s, zero), sign))); } for (; g < N; g++) { f32 v = AB(t[g]); d[g] = d[g] < 0 ? -v : v; }
}
// Volume, in cells, enclosed by both fields at once when the first one is moved by c (partly filled cells count in part)
EXPORT(amount) double amount(const f32 *b, const f32 *d, int N, f32 h, f32 c) {
  double s = 0; const v128_t K = wasm_f32x4_splat(1 / h), C = wasm_f32x4_splat(c), half = wasm_f32x4_splat(0.5f), one = wasm_f32x4_splat(1), zero = wasm_f32x4_splat(0); int g = 0;
  while (g + 4 <= N) { v128_t a = zero; int e = g + 4096 < N - 3 ? g + 4096 : N - 3; for (; g < e; g += 4) { v128_t v = wasm_f32x4_mul(wasm_f32x4_pmax(wasm_f32x4_add(wasm_v128_load(b + g), C), wasm_v128_load(d + g)), K); a = wasm_f32x4_add(a, wasm_f32x4_pmax(zero, wasm_f32x4_pmin(one, wasm_f32x4_sub(half, v)))); } s += wasm_f32x4_extract_lane(a, 0) + wasm_f32x4_extract_lane(a, 1) + wasm_f32x4_extract_lane(a, 2) + wasm_f32x4_extract_lane(a, 3); }
  for (; g < N; g++) { f32 v = MX(b[g] + c, d[g]) / h; s += MX(0, MN(1, 0.5f - v)); } return s;
}
// b = the larger of both, joined softly over k millimetres (k = 0: a plain intersection)
EXPORT(meet) void meet(f32 *b, const f32 *d, int N, f32 k) {
  int g = 0; const v128_t K = wasm_f32x4_splat(k), Q = wasm_f32x4_splat(k > 0 ? 0.25f / k : 0), zero = wasm_f32x4_splat(0);
  for (; g + 4 <= N; g += 4) { v128_t u = wasm_v128_load(b + g), v = wasm_v128_load(d + g), q = wasm_f32x4_max(zero, wasm_f32x4_sub(K, wasm_f32x4_abs(wasm_f32x4_sub(u, v)))); wasm_v128_store(b + g, wasm_f32x4_add(wasm_f32x4_pmax(u, v), wasm_f32x4_mul(Q, wasm_f32x4_mul(q, q)))); }
  for (; g < N; g++) { f32 u = b[g], v = d[g], q = k > 0 ? MX(0, k - AB(u - v)) : 0; b[g] = MX(u, v) + (k > 0 ? q * q / k * 0.25f : 0); }
}

// Dual marching cubes on f > lev. TA, TB, RISK: tables made in isosurface.js. o: { positions, vertices, triangles, triangles count }
static const u8 EA[12] = {0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3}, EB[12] = {1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7};
EXPORT(iso) int iso(const f32 *f, int nx, int ny, int nz, f32 h, f32 ox, f32 oy, f32 oz, const signed char *TA, const signed char *TB, const signed char *RISK, i32 *o) {
  int X = nx * ny, N = X * nz, off[8] = {0, 1, nx, nx + 1, X, X + 1, X + nx, X + nx + 1}, side[6] = {-1, 1, -nx, nx, -X, X}; u8 *sg = alloc(N + X + nx + 16), *code = alloc(N + 16), *alt = alloc(N + 16); i32 *first = alloc((uptr)N * 4 + 16); if (!first) return 0;
  for (int g = 0; g < N; g++) sg[g] = f[g] > 0; for (int g = N; g < N + X + nx + 16; g++) sg[g] = 0; for (int g = 0; g < N; g++) { code[g] = 0; alt[g] = 0; }
  for (int k = 0; k < nz - 1; k++) for (int j = 0; j < ny - 1; j++) { int g = nx * j + X * k; const u8 *s0 = sg + g, *s1 = s0 + nx, *s2 = s0 + X, *s3 = s2 + nx; u8 *c = code + g; for (int i = 0; i < nx - 1; i++) c[i] = (u8)(s0[i] | s0[i + 1] << 1 | s1[i] << 2 | s1[i + 1] << 3 | s2[i] << 4 | s2[i + 1] << 5 | s3[i] << 6 | s3[i + 1] << 7); }
  int nv = 0, nq = 0; for (int g = 0; g < N; g++) { int c = code[g], r; if (c == 0 || c == 255) continue; r = RISK[c]; if (r >= 0) { int n = g + side[r]; if (n >= 0 && n < N && RISK[code[n]] == (r ^ 1)) alt[g] = alt[n] = 1; } }
  for (int g = 0; g < N; g++) { int c = code[g]; if (c == 0 || c == 255) continue; nv += (alt[g] ? TB : TA)[c * 13 + 12]; int s = c & 1; nq += (s != (c >> 1 & 1)) + (s != (c >> 2 & 1)) + (s != (c >> 4 & 1)); }
  f32 *P = alloc((uptr)nv * 12 + 16); i32 *T = alloc((uptr)nq * 24 + 16); if (!T) return 0; int v = 0, n = 0; f32 O[3] = {ox, oy, oz};
  for (int k = 0, g = 0; k < nz; k++) for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++, g++) {
    int c = code[g]; if (c == 0 || c == 255) continue; const signed char *tb = (alt[g] ? TB : TA) + c * 13; int m = tb[12]; f32 S[16] = {0}; first[g] = v;
    for (int e = 0; e < 12; e++) { int q = tb[e]; if (q < 0) continue; int a = EA[e], b = EB[e]; f32 u = f[g + off[a]], w = f[g + off[b]], t = u / (u - w); t = t < 0.03f ? 0.03f : t > 0.97f ? 0.97f : t; S[4 * q] += (a & 1) + t * ((b & 1) - (a & 1)); S[4 * q + 1] += (a >> 1 & 1) + t * ((b >> 1 & 1) - (a >> 1 & 1)); S[4 * q + 2] += (a >> 2) + t * ((b >> 2) - (a >> 2)); S[4 * q + 3]++; }
    for (int q = 0; q < m; q++, v++) { P[3 * v] = O[0] + (i + S[4 * q] / S[4 * q + 3]) * h; P[3 * v + 1] = O[1] + (j + S[4 * q + 1] / S[4 * q + 3]) * h; P[3 * v + 2] = O[2] + (k + S[4 * q + 2] / S[4 * q + 3]) * h; }
  }
#define VX(g, e) (first[g] + (alt[g] ? TB : TA)[code[g] * 13 + e])
  for (int k = 0, g = 0; k < nz; k++) for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++, g++) {
    int c = code[g]; if (c == 0 || c == 255) continue; int s = c & 1; for (int w = 0; w < 3; w++) {
      if (s == (c >> (1 << w) & 1)) continue; int a, b, d, e, flip; if (w == 0) { if (!j || !k) continue; a = VX(g - nx - X, 3); b = VX(g - X, 2); d = VX(g, 0); e = VX(g - nx, 1); flip = !s; } else if (w == 1) { if (!i || !k) continue; a = VX(g - 1 - X, 7); b = VX(g - X, 6); d = VX(g, 4); e = VX(g - 1, 5); flip = s; } else { if (!i || !j) continue; a = VX(g - 1 - nx, 11); b = VX(g - nx, 10); d = VX(g, 8); e = VX(g - 1, 9); flip = !s; }
      if (a == d || b == e) continue; f32 p = 0, q = 0; for (int x = 0; x < 3; x++) { f32 y = P[3 * a + x] - P[3 * d + x], z = P[3 * b + x] - P[3 * e + x]; p += y * y; q += z * z; } int t[6]; if (p <= q) { t[0] = a; t[1] = b; t[2] = d; t[3] = a; t[4] = d; t[5] = e; } else { t[0] = b; t[1] = d; t[2] = e; t[3] = b; t[4] = e; t[5] = a; }
      for (int x = 0; x < 6; x += 3) if (t[x] != t[x + 1] && t[x + 1] != t[x + 2] && t[x] != t[x + 2]) { T[3 * n] = t[x]; T[3 * n + 1] = flip ? t[x + 2] : t[x + 1]; T[3 * n + 2] = flip ? t[x + 1] : t[x + 2]; n++; }
    }
  }
  o[0] = (i32)P; o[1] = v; o[2] = (i32)T; o[3] = n; return v;
}
// trilinear reading of a field
static inline f32 at(const f32 *f, int nx, int ny, int nz, f32 x, f32 y, f32 z) {
  x = MX(0, MN(nx - 1.001f, x)); y = MX(0, MN(ny - 1.001f, y)); z = MX(0, MN(nz - 1.001f, z)); int i = (int)x, j = (int)y, k = (int)z, X = nx * ny, g = i + nx * j + X * k; f32 a = x - i, b = y - j, c = z - k;
#define L1(q) (f[q] + a * (f[(q) + 1] - f[q]))
#define L2(q) (L1(q) + b * (L1((q) + nx) - L1(q)))
  f32 u = L2(g), v = L2(g + X); return u + c * (v - u);
}
// Normals of the surface from the slope of the field (positive inside): smooth however coarse the triangles are. s: step in cells
EXPORT(shade) void shade(const f32 *f, int nx, int ny, int nz, f32 h, f32 ox, f32 oy, f32 oz, const f32 *p, int nv, f32 s, f32 *n) {
  for (int v = 0; v < nv; v++) { f32 x = (p[3 * v] - ox) / h, y = (p[3 * v + 1] - oy) / h, z = (p[3 * v + 2] - oz) / h, a = at(f, nx, ny, nz, x - s, y, z) - at(f, nx, ny, nz, x + s, y, z), b = at(f, nx, ny, nz, x, y - s, z) - at(f, nx, ny, nz, x, y + s, z), c = at(f, nx, ny, nz, x, y, z - s) - at(f, nx, ny, nz, x, y, z + s), l = 1 / SQ(a * a + b * b + c * c + 1e-20f); n[3 * v] = a * l; n[3 * v + 1] = b * l; n[3 * v + 2] = c * l; }
}
// Thickness under each vertex, looking straight into the part; stops at `most` millimetres
EXPORT(thick) void thick(const f32 *f, int nx, int ny, int nz, f32 h, f32 ox, f32 oy, f32 oz, const f32 *p, const f32 *n, int nv, f32 most, f32 *o) {
  for (int v = 0; v < nv; v++) { f32 s = 0.7f * h, x = (p[3 * v] - ox) / h, y = (p[3 * v + 1] - oy) / h, z = (p[3 * v + 2] - oz) / h; while (s < most) { f32 q = s / h, d = at(f, nx, ny, nz, x - q * n[3 * v], y - q * n[3 * v + 1], z - q * n[3 * v + 2]); if (d <= 0) { s += d; break; } s += MX(0.35f * h, 0.9f * d); } o[v] = MN(s, most); }
}
static void cross(const f32 *a, const f32 *b, const f32 *c, f32 *n) { f32 u[3], v[3]; for (int i = 0; i < 3; i++) { u[i] = b[i] - a[i]; v[i] = c[i] - a[i]; } n[0] = u[1] * v[2] - u[2] * v[1]; n[1] = u[2] * v[0] - u[0] * v[2]; n[2] = u[0] * v[1] - u[1] * v[0]; }
// Vertices next to an original face go exactly onto it, the others are evened out, and what stays creased is relaxed.
// id: closest original triangle of every cell. tag: what each of those belongs to. on: triangle under each vertex, patch: tag of each new triangle
EXPORT(settle) void settle(f32 *p, int nv, const i32 *T, int nt, const f32 *mp, const i32 *mt, int mn, const i32 *id, const i32 *tag, int nx, int ny, int nz, f32 h, f32 ox, f32 oy, f32 oz, int creases, i32 *patch) {
  u32 keep = mark(); int X = nx * ny, N = X * nz, st[8] = {0, 1, nx, nx + 1, X, X + 1, X + nx, X + nx + 1}; f32 *vn = alloc((uptr)nv * 12), *q = alloc((uptr)nv * 12), *mN = alloc((uptr)mn * 12); i32 *on = alloc((uptr)nv * 4), *L = alloc((uptr)nv * 4 + 8), *to = alloc((uptr)nt * 12 + 4); f32 O[3] = {ox, oy, oz};
  for (int t = 0; t < mn; t++) { f32 *n = mN + 3 * t; cross(mp + 3 * mt[3 * t], mp + 3 * mt[3 * t + 1], mp + 3 * mt[3 * t + 2], n); f32 l = SQ(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]); l = l > 0 ? 1 / l : 0; for (int a = 0; a < 3; a++) n[a] *= l; }
  for (int i = 0; i < 3 * nv; i++) vn[i] = 0; for (int i = 0; i <= nv; i++) L[i] = 0; for (int t = 0; t < nt; t++) { f32 n[3]; cross(p + 3 * T[3 * t], p + 3 * T[3 * t + 1], p + 3 * T[3 * t + 2], n); for (int e = 0; e < 3; e++) { int v = T[3 * t + e]; L[v + 1]++; for (int a = 0; a < 3; a++) vn[3 * v + a] += n[a]; } }
  for (int i = 0; i < nv; i++) L[i + 1] += L[i]; for (int t = 0; t < nt; t++) for (int e = 0; e < 3; e++) to[L[T[3 * t + e]]++] = T[3 * t + (e + 1) % 3]; for (int i = nv; i > 0; i--) L[i] = L[i - 1]; L[0] = 0;
  for (int v = 0; v < nv; v++) {
    f32 *P = p + 3 * v, *n = vn + 3 * v, l = SQ(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]), best = 0.16f * h, at3[3]; l = l > 0 ? 1 / l : 1; int c[3], hit = -1, last[8], m = 0; for (int a = 0; a < 3; a++) c[a] = (int)__builtin_floorf((P[a] - O[a]) / h); int g = c[0] + nx * c[1] + X * c[2]; on[v] = -1;
    for (int s = 0; s < 8; s++) { int k = g + st[s]; if (k < 0 || k >= N) continue; int t = id[k]; if (t < 0) continue; int old = 0; for (int e = 0; e < m; e++) old |= last[e] == t; if (old) continue; last[m++] = t; const f32 *w = mN + 3 * t; if ((w[0] * n[0] + w[1] * n[1] + w[2] * n[2]) * l < 0.94f) continue; f32 y[3], d = SQ(triangle(P, mp + 3 * mt[3 * t], mp + 3 * mt[3 * t + 1], mp + 3 * mt[3 * t + 2], y)); if (d < best) { best = d; hit = t; at3[0] = y[0]; at3[1] = y[1]; at3[2] = y[2]; } }
    if (hit >= 0) { on[v] = hit; P[0] = at3[0]; P[1] = at3[1]; P[2] = at3[2]; }
  }
#define MEAN f32 x = 0, y = 0, z = 0; for (int e = L[v]; e < L[v + 1]; e++) { const f32 *w = A + 3 * to[e]; x += w[0]; y += w[1]; z += w[2]; } f32 r = 1.f / (L[v + 1] > L[v] ? L[v + 1] - L[v] : 1); x *= r; y *= r; z *= r;
  f32 *A = p, *C = q; for (int it = 0; it < 6; it++) { f32 w = it & 1 ? -0.53f : 0.5f; for (int v = 0; v < nv; v++) { f32 *o = C + 3 * v; const f32 *s = A + 3 * v; if (on[v] >= 0) { o[0] = s[0]; o[1] = s[1]; o[2] = s[2]; continue; } MEAN o[0] = s[0] + w * (x - s[0]); o[1] = s[1] + w * (y - s[1]); o[2] = s[2] + w * (z - s[2]); } f32 *b = A; A = C; C = b; } // even number of steps: back in p
  i32 *head = alloc((uptr)nv * 4), *next = alloc((uptr)nt * 12), *end = alloc((uptr)nt * 12); f32 *fn = alloc((uptr)nt * 12); u8 *bad = alloc(nv + 1);
  for (int it = 0; it < creases; it++) {
    for (int t = 0; t < nt; t++) { f32 *n = fn + 3 * t; cross(p + 3 * T[3 * t], p + 3 * T[3 * t + 1], p + 3 * T[3 * t + 2], n); f32 l = SQ(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]); l = l > 0 ? 1 / l : 1; for (int a = 0; a < 3; a++) n[a] *= l; } int any = 0; for (int v = 0; v < nv; v++) { head[v] = -1; bad[v] = 0; }
    for (int i = 0; i < 3 * nt; i++) { int a = T[i], b = T[i % 3 == 2 ? i - 2 : i + 1]; if (a > b) { int x = a; a = b; b = x; } int e = head[a]; while (e >= 0 && end[e] != b) e = next[e]; if (e < 0) { end[i] = b; next[i] = head[a]; head[a] = i; continue; } const f32 *n = fn + 3 * (i / 3), *m = fn + 3 * (e / 3); if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0.7f) { bad[a] = bad[b] = 1; any = 1; } }
    if (!any) break; A = p; for (int v = 0; v < nv; v++) if (bad[v]) { MEAN q[3 * v] = 0.3f * p[3 * v] + 0.7f * x; q[3 * v + 1] = 0.3f * p[3 * v + 1] + 0.7f * y; q[3 * v + 2] = 0.3f * p[3 * v + 2] + 0.7f * z; } for (int v = 0; v < nv; v++) if (bad[v]) { for (int a = 0; a < 3; a++) p[3 * v + a] = q[3 * v + a]; if (it) on[v] = -1; }
  }
  for (int t = 0; t < nt; t++) { int a = on[T[3 * t]], b = on[T[3 * t + 1]], c = on[T[3 * t + 2]]; if (a < 0 || b < 0 || c < 0) { patch[t] = -1; continue; } a = tag[a]; b = tag[b]; c = tag[c]; patch[t] = a == b || a == c ? a : b == c ? b : a; } release(keep);
}
// Gaussian blur, width sg in cells, in place. tmp: same size
EXPORT(blur) void blur(f32 *d, f32 *t, int nx, int ny, int nz, f32 sg) {
  int R = (int)__builtin_ceilf(2.5f * sg); if (R < 1) R = 1; if (R > 24) R = 24; f32 w[25], s = 0; for (int r = 0; r <= R; r++) { f32 x = r / sg, y = -0.5f * x * x, e = 1 + y / 256; for (int q = 0; q < 8; q++) e *= e; w[r] = e; s += r ? 2 * e : e; } for (int r = 0; r <= R; r++) w[r] /= s;
  int n[3] = {nx, ny, nz}, st[3] = {1, nx, nx * ny}, N = nx * ny * nz;
  for (int a = 0; a < 3; a++) {
    for (int g = 0; g < N; g++) t[g] = d[g];
    if (a == 0) { for (int r = 0; r < N; r += nx) for (int i = 0; i < nx; i++) { f32 v = w[0] * t[r + i]; for (int q = 1; q <= R; q++) v += w[q] * (t[r + (i - q < 0 ? 0 : i - q)] + t[r + (i + q > nx - 1 ? nx - 1 : i + q)]); d[r + i] = v; } continue; }
    int S = st[a], M = n[a], O = a == 1 ? nz : 1; for (int o = 0; o < O; o++) for (int m = 0; m < M; m++) { int len = a == 1 ? nx : nx * ny, g = o * nx * ny + m * S; f32 *y = d + g; const f32 *c = t + g; for (int i = 0; i < len; i++) y[i] = w[0] * c[i]; for (int q = 1; q <= R; q++) { const f32 *l = t + g - (m - q < 0 ? m : q) * S, *u = t + g + (m + q > M - 1 ? M - 1 - m : q) * S; f32 e = w[q]; for (int i = 0; i < len; i++) y[i] += e * (l[i] + u[i]); } }
  }
}
// Keeps the connected solid parts that touch a seed (or the largest one when there are none); the others become empty.
// Returns the number of cells removed.
EXPORT(connected) int connected(f32 *d, const u8 *seed, int nx, int ny, int nz) {
  int N = nx * ny * nz, X = nx * ny, st[6] = {1, -1, nx, -nx, X, -X}, top = 0, best = -1, nb = 0, lab = 0, has = 0; u32 keep = mark(); i32 *l = alloc((uptr)N * 4), *q = alloc((uptr)N * 4); for (int g = 0; g < N; g++) l[g] = 0;
  static u8 good[4096]; for (int i = 0; i < 4096; i++) good[i] = 0;
  for (int g = 0; g < N; g++) { if (d[g] >= 0 || l[g]) continue; if (lab < 4094) lab++; int n = 0, sd = 0; top = 0; q[top++] = g; l[g] = lab; while (n < top) { int c = q[n++], i = c % nx, j = (c / nx) % ny; if (seed && seed[c]) sd = 1; for (int a = 0; a < 6; a++) { if ((a == 0 && i == nx - 1) || (a == 1 && !i) || (a == 2 && j == ny - 1) || (a == 3 && !j)) continue; int e = c + st[a]; if (e < 0 || e >= N || l[e] || d[e] >= 0) continue; l[e] = lab; q[top++] = e; } } if (sd) { good[lab] = 1; has = 1; } if (n > nb) { nb = n; best = lab; } }
  int out = 0; for (int g = 0; g < N; g++) if (l[g] && !(has ? good[l[g]] : l[g] == best)) { d[g] = AB(d[g]) + 1e-3f; out++; } release(keep); return out;
}
