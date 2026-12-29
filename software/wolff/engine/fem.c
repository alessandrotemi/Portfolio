// Wolff FEM core
// Matrix-free voxel elasticity with a Galerkin multigrid-preconditioned CG solver.
// One source, two targets: WebAssembly SIMD (browser) and native (offline homogenisation, tests).
// Element: 8-node cube, nodes ordered i + 2j + 4k, 3 dofs per node.
typedef unsigned char u8; typedef unsigned int u32; typedef int i32; typedef float f32; typedef double f64;
typedef unsigned long uptr; typedef long iptr;

#ifdef __wasm__
#define EXPORT(n) __attribute__((export_name(#n)))
extern unsigned char __heap_base;
static u32 hp = 0;
EXPORT(alloc) void *alloc(u32 n) {
  if (!hp) hp = (u32)&__heap_base;
  hp = (hp + 63u) & ~63u;
  u32 p = hp; hp += n + 16; // vector loads may read a few bytes past the end
  u32 need = (hp + 65535u) >> 16, cur = __builtin_wasm_memory_size(0);
  if (need > cur && __builtin_wasm_memory_grow(0, need - cur) == (u32)-1) { hp = p; return 0; }
  __builtin_memset((void *)p, 0, n);
  return (void *)p;
}
EXPORT(heap_mark) u32 heap_mark(void) { if (!hp) hp = (u32)&__heap_base; return hp; }
EXPORT(heap_release) void heap_release(u32 m) { hp = m; }
static inline f64 SQRT(f64 x) { return __builtin_sqrt(x); }
#else
#include <stdlib.h>
#include <math.h>
#define EXPORT(n) __attribute__((visibility("default")))
static void *owned[4096]; static int nowned = 0;
EXPORT(alloc) void *alloc(uptr n) { void *p = 0; if (posix_memalign(&p, 64, n + 64)) return 0; __builtin_memset(p, 0, n); owned[nowned++] = p; return p; }
EXPORT(heap_mark) u32 heap_mark(void) { return nowned; }
EXPORT(heap_release) void heap_release(u32 m) { while (nowned > (int)m) free(owned[--nowned]); }
static inline f64 SQRT(f64 x) { return sqrt(x); }
#endif

typedef f32 v4 __attribute__((vector_size(16), aligned(4)));
typedef f64 v2 __attribute__((vector_size(16), aligned(8)));

typedef struct {
  int nx, ny, nz, nn, ne;
  i32 *en;      // 8 node ids per element
  i32 *eg;      // element -> grid index
  i32 *emap;    // grid -> element or -1
  i32 *ng;      // node -> grid node index
  i32 *pp, *pi; // node -> coarse parents (CSR), weight = 1/count
  f32 *K;       // 576 per element (levels >= 1)
  f32 *idg, *x, *b, *r, *d, *t, *ev;
  f64 lmax;
} Level;

#define MAXL 9
static Level L[MAXL];
static int nl, periodic, nt;
static f64 *K64; static f32 *K32, *PKP;
static f64 *H64; static f32 *H32; static u8 *hok; static int nh; // tables split by symmetry, see symmetric()
static int symmetric(const f64 *K, f64 *h, f32 *hf);
static i32 *tabA, *tabB; static f32 *coA, *coB;
static u8 *fix; static i32 *fixl; static int nfix;
static u8 *efix;
static f64 *chol; static i32 *cperm; static int cn, cbw;
static f64 *cx;
static f64 P1[8][8][8]; // child, fine node, coarse node
static f64 *cg_r, *cg_z, *cg_p, *cg_q;

static void initP(void) {
  for (int c = 0; c < 8; c++) for (int n = 0; n < 8; n++) for (int m = 0; m < 8; m++) {
    f64 w = 1;
    for (int a = 0; a < 3; a++) {
      f64 s = (((c >> a) & 1) + ((n >> a) & 1)) * 0.5;
      w *= ((m >> a) & 1) ? s : 1 - s;
    }
    P1[c][n][m] = w;
  }
}

static int nodeIndex(const Level *l, int i, int j, int k) {
  if (periodic) return (i % l->nx) + l->nx * ((j % l->ny) + l->ny * (k % l->nz));
  return i + (l->nx + 1) * (j + (l->ny + 1) * k);
}

static void buildNodes(Level *l) {
  int tot = periodic ? l->nx * l->ny * l->nz : (l->nx + 1) * (l->ny + 1) * (l->nz + 1);
  i32 *nm = alloc((uptr)tot * 4);
  l->en = alloc((uptr)l->ne * 32);
  for (int e = 0; e < l->ne; e++) {
    int g = l->eg[e], i = g % l->nx, j = (g / l->nx) % l->ny, k = g / (l->nx * l->ny);
    for (int n = 0; n < 8; n++) {
      int q = nodeIndex(l, i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2));
      nm[q] = 1; l->en[8 * e + n] = q;
    }
  }
  int c = 0;
  for (int q = 0; q < tot; q++) nm[q] = nm[q] ? c++ : -1;
  l->nn = c;
  l->ng = alloc((uptr)c * 4);
  for (int q = 0; q < tot; q++) if (nm[q] >= 0) l->ng[nm[q]] = q;
  for (int e = 0; e < 8 * l->ne; e++) l->en[e] = nm[l->en[e]];
}

// active: nx*ny*nz bytes. Dimensions must be divisible by 2^(levels-1).
EXPORT(setup) int setup(int nx, int ny, int nz, int levels, int per, const u8 *active) {
  initP(); nl = levels; periodic = per;
  for (int l = 0; l < nl; l++) {
    Level *q = &L[l];
    q->nx = nx >> l; q->ny = ny >> l; q->nz = nz >> l;
    int tot = q->nx * q->ny * q->nz;
    q->emap = alloc((uptr)tot * 4);
    int ne = 0;
    if (l == 0) { for (int g = 0; g < tot; g++) q->emap[g] = active[g] ? ne++ : -1; }
    else {
      Level *f = &L[l - 1];
      for (int e = 0; e < f->ne; e++) {
        int g = f->eg[e], i = g % f->nx, j = (g / f->nx) % f->ny, k = g / (f->nx * f->ny);
        q->emap[(i >> 1) + q->nx * ((j >> 1) + q->ny * (k >> 1))] = 1;
      }
      for (int g = 0; g < tot; g++) q->emap[g] = q->emap[g] ? ne++ : -1;
    }
    q->ne = ne;
    q->eg = alloc((uptr)ne * 4);
    for (int g = 0; g < tot; g++) if (q->emap[g] >= 0) q->eg[q->emap[g]] = g;
    buildNodes(q);
    q->idg = alloc((uptr)q->nn * 12); q->x = alloc((uptr)q->nn * 12); q->b = alloc((uptr)q->nn * 12);
    q->r = alloc((uptr)q->nn * 12); q->d = alloc((uptr)q->nn * 12); q->t = alloc((uptr)q->nn * 12); q->ev = alloc((uptr)q->nn * 12);
    q->lmax = 0;
    if (l) q->K = alloc((uptr)ne * 576 * 4);
  }
  // transfer: parents of each fine node
  for (int l = 0; l + 1 < nl; l++) {
    Level *f = &L[l], *c = &L[l + 1];
    int tot = periodic ? c->nx * c->ny * c->nz : (c->nx + 1) * (c->ny + 1) * (c->nz + 1);
    i32 *nm = alloc((uptr)tot * 4);
    for (int q = 0; q < tot; q++) nm[q] = -1;
    for (int q = 0; q < c->nn; q++) nm[c->ng[q]] = q;
    f->pp = alloc((uptr)(f->nn + 1) * 4);
    int sx = periodic ? f->nx : f->nx + 1, sy = periodic ? f->ny : f->ny + 1, cnt = 0;
    for (int pass = 0; pass < 2; pass++) {
      if (pass) f->pi = alloc((uptr)cnt * 4);
      cnt = 0;
      for (int n = 0; n < f->nn; n++) {
        int g = f->ng[n], i = g % sx, j = (g / sx) % sy, k = g / (sx * sy);
        f->pp[n] = cnt;
        for (int c2 = 0; c2 <= (k & 1); c2++) for (int b2 = 0; b2 <= (j & 1); b2++) for (int a2 = 0; a2 <= (i & 1); a2++) {
          if (pass) f->pi[cnt] = nm[nodeIndex(c, (i >> 1) + a2, (j >> 1) + b2, (k >> 1) + c2)];
          cnt++;
        }
      }
      f->pp[f->nn] = cnt;
    }
  }
  Level *f = &L[0];
  tabA = alloc((uptr)f->ne * 4); tabB = alloc((uptr)f->ne * 4); coA = alloc((uptr)f->ne * 4); coB = alloc((uptr)f->ne * 4);
  fix = alloc((uptr)f->nn * 3); efix = alloc(f->ne); fixl = alloc((uptr)f->nn * 12);
  cg_r = alloc((uptr)f->nn * 24); cg_z = alloc((uptr)f->nn * 24); cg_p = alloc((uptr)f->nn * 24); cg_q = alloc((uptr)f->nn * 24);
  chol = 0;
  return f->ne;
}
EXPORT(get_nn) int get_nn(void) { return L[0].nn; }
EXPORT(get_ne) int get_ne(void) { return L[0].ne; }
EXPORT(p_en) i32 *p_en(void) { return L[0].en; }
EXPORT(p_eg) i32 *p_eg(void) { return L[0].eg; }
EXPORT(p_ng) i32 *p_ng(void) { return L[0].ng; }
EXPORT(p_emap) i32 *p_emap(void) { return L[0].emap; }
EXPORT(p_tabA) i32 *p_tabA(void) { return tabA; }
EXPORT(p_tabB) i32 *p_tabB(void) { return tabB; }
EXPORT(p_coA) f32 *p_coA(void) { return coA; }
EXPORT(p_coB) f32 *p_coB(void) { return coB; }
EXPORT(p_fix) u8 *p_fix(void) { return fix; }
EXPORT(set_periodic) void set_periodic(int p) { periodic = p; }

// PtKP for one child position; adds s * result to out
static void galerkin(const f64 *K, int c, f32 *out, f64 s) {
  f64 T[24][24];
  for (int r = 0; r < 24; r++) for (int m = 0; m < 24; m++) T[r][m] = 0;
  for (int n = 0; n < 8; n++) for (int m = 0; m < 8; m++) {
    f64 w = P1[c][n][m]; if (w == 0) continue;
    for (int r = 0; r < 24; r++) for (int a = 0; a < 3; a++) T[r][3 * m + a] += w * K[r * 24 + 3 * n + a];
  }
  for (int n = 0; n < 8; n++) for (int m = 0; m < 8; m++) {
    f64 w = P1[c][n][m] * s; if (w == 0) continue;
    for (int a = 0; a < 3; a++) for (int q = 0; q < 24; q++) out[(3 * m + a) * 24 + q] += (f32)(w * T[3 * n + a][q]);
  }
}

// tables: n matrices 24x24 (f64). Kept by the caller's allocation.
EXPORT(set_tables) void set_tables(int n, f64 *K) {
  if (n > nt || !K32) { K32 = alloc((uptr)n * 576 * 4); PKP = alloc((uptr)n * 8 * 576 * 4); }
  if (n > nh || !H32) { H32 = alloc((uptr)n * 48 * 4); H64 = alloc((uptr)n * 48 * 8); hok = alloc((uptr)n); nh = n; }
  for (int t = 0; t < n; t++) hok[t] = symmetric(K + (uptr)t * 576, H64 + t * 48, H32 + t * 48);
  nt = n; K64 = K;
  for (int i = 0; i < n * 576; i++) K32[i] = (f32)K[i];
  for (int i = 0; i < n * 8 * 576; i++) PKP[i] = 0;
  for (int t = 0; t < n; t++) for (int c = 0; c < 8; c++) galerkin(K + t * 576, c, PKP + (t * 8 + c) * 576, 1.0);
}
EXPORT(reset_tables) void reset_tables(void) { nt = 0; K32 = 0; PKP = 0; H32 = 0; nh = 0; }

static inline void mv32(const f32 *K, const f32 *u, f32 s, v4 *y) {
  v4 a = y[0], b = y[1], c = y[2], d = y[3], e = y[4], f = y[5];
  for (int j = 0; j < 24; j++, K += 24) {
    f32 uj = u[j] * s; v4 q = {uj, uj, uj, uj};
    const v4 *k = (const v4 *)K;
    a += q * k[0]; b += q * k[1]; c += q * k[2]; d += q * k[3]; e += q * k[4]; f += q * k[5];
  }
  y[0] = a; y[1] = b; y[2] = c; y[3] = d; y[4] = e; y[5] = f;
}
static inline void mv64(const f64 *K, const f64 *u, f64 s, v2 *y) {
  for (int j = 0; j < 24; j++, K += 24) {
    f64 uj = u[j] * s; v2 q = {uj, uj};
    const v2 *k = (const v2 *)K;
    for (int i = 0; i < 12; i++) y[i] += q * k[i];
  }
}

// A cube whose material is symmetric about the three axis planes splits into eight independent 3 x 3 problems once the
// corner values are replaced by their sums and differences along x, y and z. That is about a third of the work of the
// full 24 x 24 product. Rotated materials (stress lines) keep the full product.
// Mode (kx, ky, kz) sits in vector ky, lane 2 kx + kz. Coefficients: xx, xy, xz, yy, yz, zz for the eight modes of x.
static int symmetric(const f64 *K, f64 *h, f32 *hf) {
  static f64 T[576]; f64 mx = 0;
  for (int i = 0; i < 24; i++) for (int j = 0; j < 24; j++) { f64 s = 0; for (int a = 0; a < 8; a++) for (int b = 0; b < 8; b++) { int g = __builtin_popcount(i / 3 & a) + __builtin_popcount(j / 3 & b); s += (g & 1 ? -1 : 1) * K[(3 * a + i % 3) * 24 + 3 * b + j % 3]; } T[i * 24 + j] = s / 64; if (s / 64 > mx) mx = s / 64; }
  for (int i = 0; i < 24; i++) for (int j = 0; j < 24; j++) if (((i / 3) ^ (1 << i % 3)) != ((j / 3) ^ (1 << j % 3)) && (T[i * 24 + j] > 1e-6 * mx || T[i * 24 + j] < -1e-6 * mx)) return 0;
  for (int v = 0; v < 2; v++) for (int l = 0; l < 4; l++) {
    int k = (l >> 1) | v << 1 | (l & 1) << 2, m[3] = {3 * k, 3 * (k ^ 3) + 1, 3 * (k ^ 5) + 2}, q = 0;
    for (int a = 0; a < 3; a++) for (int b = a; b < 3; b++, q++) { f64 w = T[m[a] * 24 + m[b]]; h[q * 8 + 4 * v + l] = w; hf[q * 8 + 4 * v + l] = (f32)w; }
  }
  return 1;
}
#define SH __builtin_shufflevector
#define UZ0(a, b) SH(a, b, 0, 2, 4, 6)
#define UZ1(a, b) SH(a, b, 1, 3, 5, 7)
#define FWD(lo, hi, E, F) { v4 p_ = lo + hi, q_ = lo - hi, e_ = UZ0(p_, q_), o_ = UZ1(p_, q_), s_ = e_ + o_, d_ = e_ - o_; e_ = UZ0(s_, d_); o_ = UZ1(s_, d_); E = e_ + o_; F = e_ - o_; }
#define BCK(E, F, lo, hi) { v4 p_ = E + F, q_ = E - F, e_ = UZ0(p_, q_), o_ = UZ1(p_, q_), s_ = e_ + o_, d_ = e_ - o_; e_ = UZ0(s_, d_); o_ = UZ1(s_, d_); s_ = e_ + o_; d_ = e_ - o_; lo = SH(s_, d_, 0, 4, 1, 5); hi = SH(s_, d_, 2, 6, 3, 7); }
#define TIN(a, b, c, d, X, Y, Z) { v4 t0 = SH(a, b, 0, 4, 1, 5), t1 = SH(c, d, 0, 4, 1, 5), t2 = SH(a, b, 2, 6, 3, 7), t3 = SH(c, d, 2, 6, 3, 7); X = SH(t0, t1, 0, 1, 4, 5); Y = SH(t0, t1, 2, 3, 6, 7); Z = SH(t2, t3, 0, 1, 4, 5); }
static inline void quick32(const i32 *n, const f32 *x, f32 *y, const f32 *ha, f32 ca, const f32 *hb, f32 cb) {
#define LD(i) (*(const v4 *)(x + 3 * n[i]))
  v4 X0, X1, Y0, Y1, Z0, Z1, a = LD(0), b = LD(1), c = LD(2), d = LD(3); TIN(a, b, c, d, X0, Y0, Z0) a = LD(4); b = LD(5); c = LD(6); d = LD(7); TIN(a, b, c, d, X1, Y1, Z1)
  v4 xe, xf, ye, yf, ze, zf; FWD(X0, X1, xe, xf) FWD(Y0, Y1, ye, yf) FWD(Z0, Z1, ze, zf)
  v4 u = SH(yf, yf, 2, 3, 0, 1), v = SH(ye, ye, 2, 3, 0, 1), s = SH(ze, ze, 3, 2, 1, 0), t = SH(zf, zf, 3, 2, 1, 0), h[12]; const v4 *A = (const v4 *)ha, *B = (const v4 *)hb; v4 wa = {ca, ca, ca, ca}, wb = {cb, cb, cb, cb};
  if (hb) for (int i = 0; i < 12; i++) h[i] = wa * A[i] + wb * B[i]; else for (int i = 0; i < 12; i++) h[i] = wa * A[i];
  v4 fxe = h[0] * xe + h[2] * u + h[4] * s, fxf = h[1] * xf + h[3] * v + h[5] * t, fu = h[2] * xe + h[6] * u + h[8] * s, fv = h[3] * xf + h[7] * v + h[9] * t, fs = h[4] * xe + h[8] * u + h[10] * s, ft = h[5] * xf + h[9] * v + h[11] * t;
  yf = SH(fu, fu, 2, 3, 0, 1); ye = SH(fv, fv, 2, 3, 0, 1); ze = SH(fs, fs, 3, 2, 1, 0); zf = SH(ft, ft, 3, 2, 1, 0);
  BCK(fxe, fxf, X0, X1) BCK(ye, yf, Y0, Y1) BCK(ze, zf, Z0, Z1) const v4 o = {0, 0, 0, 0};
#define ADD(i, w) *(v4 *)(y + 3 * n[i]) += w;
#define OUT(X, Y, Z, i) { v4 p0 = SH(X, Y, 0, 4, 1, 5), p1 = SH(X, Y, 2, 6, 3, 7), q0 = SH(Z, o, 0, 4, 1, 5), q1 = SH(Z, o, 2, 6, 3, 7); ADD(i, SH(p0, q0, 0, 1, 4, 5)) ADD(i + 1, SH(p0, q0, 2, 3, 6, 7)) ADD(i + 2, SH(p1, q1, 0, 1, 4, 5)) ADD(i + 3, SH(p1, q1, 2, 3, 6, 7)) }
  OUT(X0, Y0, Z0, 0) OUT(X1, Y1, Z1, 4)
}
// the same in double precision, two lanes: lane = x bit, vector = y + 2 z
static inline void walsh64(v2 *w) { // w[4], lanes x; result in place, mode (kx in the lane, ky + 2 kz the vector)
  v2 a = w[0] + w[1], b = w[0] - w[1], c = w[2] + w[3], d = w[2] - w[3], e = a + c, f = b + d, g = a - c, h = b - d; const v2 s = {1, -1};
#define XB(q) (SH(q, q, 0, 0) + SH(q, q, 1, 1) * s)
  w[0] = XB(e); w[1] = XB(f); w[2] = XB(g); w[3] = XB(h);
}
static inline void quick64(const i32 *n, const f64 *x, f64 *y, const f64 *ha, f64 ca, const f64 *hb, f64 cb) {
  v2 U[3][4]; f64 *u = (f64 *)U; for (int i = 0; i < 8; i++) { const f64 *q = x + 3 * n[i]; u[i] = q[0]; u[8 + i] = q[1]; u[16 + i] = q[2]; }
  walsh64(U[0]); walsh64(U[1]); walsh64(U[2]); f64 f[24];
  for (int v = 0; v < 2; v++) for (int l = 0; l < 4; l++) {
    int j = 4 * v + l, k = (l >> 1) | v << 1 | (l & 1) << 2; f64 h[6]; for (int q = 0; q < 6; q++) h[q] = ca * ha[q * 8 + j] + (hb ? cb * hb[q * 8 + j] : 0);
    f64 a = u[k], b = u[8 + (k ^ 3)], c = u[16 + (k ^ 5)]; f[k] = h[0] * a + h[1] * b + h[2] * c; f[8 + (k ^ 3)] = h[1] * a + h[3] * b + h[4] * c; f[16 + (k ^ 5)] = h[2] * a + h[4] * b + h[5] * c;
  }
  for (int i = 0; i < 24; i++) u[i] = f[i]; walsh64(U[0]); walsh64(U[1]); walsh64(U[2]);
  for (int i = 0; i < 8; i++) { f64 *q = y + 3 * n[i]; q[0] += u[i]; q[1] += u[8 + i]; q[2] += u[16 + i]; }
}

static void apply32(int l, const f32 *x, f32 *y) {
  Level *q = &L[l];
  __builtin_memset(y, 0, (uptr)q->nn * 12);
  f32 u[24]; v4 r[6]; const v4 z = {0, 0, 0, 0};
  for (int e = 0; e < q->ne; e++) {
    const i32 *n = q->en + 8 * e;
    if (!l) {
      int A = coA[e] > 0, B = coB[e] > 0, ta = tabA[e], tb = tabB[e]; if (!A && !B) continue;
      if ((!A || hok[ta]) && (!B || hok[tb])) { if (A) quick32(n, x, y, H32 + ta * 48, coA[e], B ? H32 + tb * 48 : 0, coB[e]); else quick32(n, x, y, H32 + tb * 48, coB[e], 0, 0); continue; }
    }
    for (int a = 0; a < 8; a++) { const f32 *s = x + 3 * n[a]; u[3 * a] = s[0]; u[3 * a + 1] = s[1]; u[3 * a + 2] = s[2]; }
    r[0] = r[1] = r[2] = r[3] = r[4] = r[5] = z;
    if (l) mv32(q->K + (uptr)e * 576, u, 1, r);
    else {
      if (coA[e] > 0) mv32(K32 + tabA[e] * 576, u, coA[e], r);
      if (coB[e] > 0) mv32(K32 + tabB[e] * 576, u, coB[e], r);
    }
    const f32 *w = (const f32 *)r;
    for (int a = 0; a < 8; a++) { f32 *s = y + 3 * n[a]; s[0] += w[3 * a]; s[1] += w[3 * a + 1]; s[2] += w[3 * a + 2]; }
  }
  if (!l) for (int i = 0; i < nfix; i++) y[fixl[i]] = 0;
}

EXPORT(apply) void apply(const f64 *x, f64 *y) {
  Level *q = &L[0];
  __builtin_memset(y, 0, (uptr)q->nn * 24);
  f64 u[24]; v2 r[12];
  for (int e = 0; e < q->ne; e++) {
    const i32 *n = q->en + 8 * e; int A = coA[e] > 0, B = coB[e] > 0, ta = tabA[e], tb = tabB[e]; if (!A && !B) continue;
    if ((!A || hok[ta]) && (!B || hok[tb])) { if (A) quick64(n, x, y, H64 + ta * 48, coA[e], B ? H64 + tb * 48 : 0, coB[e]); else quick64(n, x, y, H64 + tb * 48, coB[e], 0, 0); continue; }
    for (int a = 0; a < 8; a++) { const f64 *s = x + 3 * n[a]; u[3 * a] = s[0]; u[3 * a + 1] = s[1]; u[3 * a + 2] = s[2]; }
    __builtin_memset(r, 0, sizeof r);
    if (coA[e] > 0) mv64(K64 + tabA[e] * 576, u, coA[e], r);
    if (coB[e] > 0) mv64(K64 + tabB[e] * 576, u, coB[e], r);
    const f64 *w = (const f64 *)r;
    for (int a = 0; a < 8; a++) { f64 *s = y + 3 * n[a]; s[0] += w[3 * a]; s[1] += w[3 * a + 1]; s[2] += w[3 * a + 2]; }
  }
  for (int i = 0; i < nfix; i++) y[fixl[i]] = 0;
}

static void invDiag(Level *q) {
  f64 mx = 0;
  for (int i = 0; i < 3 * q->nn; i++) if (q->idg[i] > mx) mx = q->idg[i];
  for (int i = 0; i < 3 * q->nn; i++) q->idg[i] = q->idg[i] > mx * 1e-9 ? 1 / q->idg[i] : 0;
}

static f64 powerMax(int l) { // largest eigenvalue of D^-1 K; the eigenvector estimate is kept between calls
  Level *q = &L[l]; int n = 3 * q->nn; u32 s = 12345;
  f64 lam = 1; int first = q->lmax == 0;
  if (first) for (int i = 0; i < n; i++) { s = s * 1664525u + 1013904223u; q->ev[i] = (f32)((s >> 8) & 0xffff) / 65536.f - 0.5f; }
  for (int i = 0; i < n; i++) if (q->idg[i] == 0) q->ev[i] = 0;
  for (int it = 0; it < (first ? 20 : 8); it++) {
    f64 nn = 0; for (int i = 0; i < n; i++) nn += (f64)q->ev[i] * q->ev[i];
    f32 sc = (f32)(1 / SQRT(nn + 1e-300));
    for (int i = 0; i < n; i++) q->ev[i] *= sc;
    apply32(l, q->ev, q->t);
    f64 m = 0; for (int i = 0; i < n; i++) { f32 v = q->t[i] * q->idg[i]; m += (f64)v * v; q->ev[i] = v; }
    lam = SQRT(m);
  }
  return lam;
}

static void factorCoarse(void) {
  Level *q = &L[nl - 1]; int n = q->nn;
  int sx = periodic ? q->nx : q->nx + 1, sy = periodic ? q->ny : q->ny + 1, sz = periodic ? q->nz : q->nz + 1;
  if (!cperm || !chol) {
    cperm = alloc((uptr)n * 4);
    // order nodes along the longest axis to keep the band narrow
    int ax = sx >= sy && sx >= sz ? 0 : (sy >= sz ? 1 : 2), len = ax == 0 ? sx : ax == 1 ? sy : sz, c = 0;
    for (int s = 0; s < len; s++) for (int i = 0; i < n; i++) {
      int g = q->ng[i], p = ax == 0 ? g % sx : ax == 1 ? (g / sx) % sy : g / (sx * sy);
      if (p == s) cperm[i] = c++;
    }
    cbw = 0;
    for (int e = 0; e < q->ne; e++) for (int a = 0; a < 8; a++) for (int b = 0; b < 8; b++) {
      int d = cperm[q->en[8 * e + a]] - cperm[q->en[8 * e + b]]; if (d > cbw) cbw = d;
    }
    cbw = 3 * cbw + 3; cn = 3 * n;
    chol = alloc((uptr)cn * cbw * 8); cx = alloc((uptr)cn * 8);
  }
  __builtin_memset(chol, 0, (uptr)cn * cbw * 8);
#define A(i, j) chol[(uptr)(i) * cbw + (j) - (i) + cbw - 1]
  for (int e = 0; e < q->ne; e++) {
    const f32 *K = q->K + (uptr)e * 576;
    for (int a = 0; a < 24; a++) for (int b = 0; b < 24; b++) {
      int i = 3 * cperm[q->en[8 * e + a / 3]] + a % 3, j = 3 * cperm[q->en[8 * e + b / 3]] + b % 3;
      if (j <= i) A(i, j) += K[a * 24 + b];
    }
  }
  f64 mx = 0; for (int i = 0; i < cn; i++) if (A(i, i) > mx) mx = A(i, i);
  for (int i = 0; i < cn; i++) {
    int lo = i - cbw + 1; if (lo < 0) lo = 0;
    for (int j = lo; j <= i; j++) {
      int l2 = j - cbw + 1; if (l2 < lo) l2 = lo;
      f64 s = A(i, j); const f64 *p = &A(i, l2), *r = &A(j, l2);
      for (int k = 0; k < j - l2; k++) s -= p[k] * r[k];
      if (i == j) A(i, i) = s > mx * 1e-7 ? 1 / SQRT(s) : 0;
      else A(i, j) = s * A(j, j);
    }
  }
}
static void solveCoarse(const f32 *b, f32 *x) {
  Level *q = &L[nl - 1];
  for (int i = 0; i < q->nn; i++) for (int a = 0; a < 3; a++) cx[3 * cperm[i] + a] = b[3 * i + a];
  for (int i = 0; i < cn; i++) {
    int lo = i - cbw + 1; if (lo < 0) lo = 0;
    f64 s = cx[i]; for (int j = lo; j < i; j++) s -= A(i, j) * cx[j];
    cx[i] = s * A(i, i);
  }
  for (int i = cn - 1; i >= 0; i--) {
    f64 v = cx[i] * A(i, i); cx[i] = v;
    int lo = i - cbw + 1; if (lo < 0) lo = 0;
    for (int j = lo; j < i; j++) cx[j] -= A(i, j) * v;
  }
  for (int i = 0; i < q->nn; i++) for (int a = 0; a < 3; a++) x[3 * i + a] = (f32)cx[3 * cperm[i] + a];
}
#undef A

// call after changing tables, element coefficients or fixed dofs
EXPORT(assemble) void assemble(void) {
  Level *f = &L[0];
  nfix = 0;
  for (int i = 0; i < 3 * f->nn; i++) if (fix[i]) fixl[nfix++] = i;
  for (int e = 0; e < f->ne; e++) { efix[e] = 0; for (int a = 0; a < 8; a++) { int n = 3 * f->en[8 * e + a]; if (fix[n] | fix[n + 1] | fix[n + 2]) efix[e] = 1; } }
  __builtin_memset(f->idg, 0, (uptr)f->nn * 12);
  for (int e = 0; e < f->ne; e++) for (int a = 0; a < 24; a++) {
    f32 v = 0; if (coA[e] > 0) v += coA[e] * K32[tabA[e] * 576 + a * 25]; if (coB[e] > 0) v += coB[e] * K32[tabB[e] * 576 + a * 25];
    f->idg[3 * f->en[8 * e + a / 3] + a % 3] += v;
  }
  for (int i = 0; i < nfix; i++) f->idg[fixl[i]] = 0;
  invDiag(f);
  for (int l = 1; l < nl; l++) {
    Level *c = &L[l]; f = &L[l - 1];
    __builtin_memset(c->K, 0, (uptr)c->ne * 576 * 4);
    for (int e = 0; e < f->ne; e++) {
      int g = f->eg[e], i = g % f->nx, j = (g / f->nx) % f->ny, k = g / (f->nx * f->ny);
      int ch = (i & 1) + 2 * (j & 1) + 4 * (k & 1);
      f32 *out = c->K + (uptr)c->emap[(i >> 1) + c->nx * ((j >> 1) + c->ny * (k >> 1))] * 576;
      if (l == 1 && !efix[e]) {
        for (int s = 0; s < 2; s++) {
          f32 co = s ? coB[e] : coA[e]; if (!(co > 0)) continue;
          const v4 *p = (const v4 *)(PKP + ((s ? tabB[e] : tabA[e]) * 8 + ch) * 576); v4 *o = (v4 *)out; v4 q = {co, co, co, co};
          for (int m = 0; m < 144; m++) o[m] += q * p[m];
        }
      } else {
        f64 T[576];
        if (l == 1) {
          for (int m = 0; m < 576; m++) T[m] = (coA[e] > 0 ? coA[e] * K64[tabA[e] * 576 + m] : 0) + (coB[e] > 0 ? coB[e] * K64[tabB[e] * 576 + m] : 0);
          for (int a = 0; a < 24; a++) if (fix[3 * f->en[8 * e + a / 3] + a % 3]) for (int b = 0; b < 24; b++) T[a * 24 + b] = T[b * 24 + a] = 0;
        } else for (int m = 0; m < 576; m++) T[m] = f->K[(uptr)e * 576 + m];
        galerkin(T, ch, out, 1.0);
      }
    }
    __builtin_memset(c->idg, 0, (uptr)c->nn * 12);
    for (int e = 0; e < c->ne; e++) for (int a = 0; a < 24; a++) c->idg[3 * c->en[8 * e + a / 3] + a % 3] += c->K[(uptr)e * 576 + a * 25];
    invDiag(c);
  }
  for (int l = 0; l < nl - 1; l++) L[l].lmax = powerMax(l);
  factorCoarse();
}

#define CHEB_LO 0.12
static void vcycle(int l) { // solves K x = b on level l; destroys r
  Level *q = &L[l]; int n = 3 * q->nn;
  if (l == nl - 1) { solveCoarse(q->b, q->x); return; }
  f64 hi = 1.15 * q->lmax, lo = CHEB_LO * hi, th = (hi + lo) / 2, de = (hi - lo) / 2, sg = th / de;
  f32 *x = q->x, *r = q->r, *d = q->d, *t = q->t, *D = q->idg, *b = q->b;
  // pre-smoothing: Chebyshev degree 2 from zero
  f64 rho = 1 / sg; f32 it = (f32)(1 / th);
  for (int i = 0; i < n; i++) { d[i] = D[i] * b[i] * it; x[i] = d[i]; }
  apply32(l, d, t);
  f64 rn = 1 / (2 * sg - rho); f32 c1 = (f32)(rn * rho), c2 = (f32)(2 * rn / de);
  for (int i = 0; i < n; i++) { r[i] = b[i] - t[i]; d[i] = c1 * d[i] + c2 * D[i] * r[i]; x[i] += d[i]; }
  apply32(l, d, t);
  for (int i = 0; i < n; i++) r[i] -= t[i];
  if (!l) for (int i = 0; i < nfix; i++) r[fixl[i]] = 0;
  // coarse correction
  Level *c = &L[l + 1];
  __builtin_memset(c->b, 0, (uptr)c->nn * 12);
  for (int m = 0; m < q->nn; m++) {
    int s = q->pp[m], e = q->pp[m + 1]; f32 w = 1.f / (e - s);
    f32 a0 = r[3 * m] * w, a1 = r[3 * m + 1] * w, a2 = r[3 * m + 2] * w;
    for (int p = s; p < e; p++) { f32 *o = c->b + 3 * q->pi[p]; o[0] += a0; o[1] += a1; o[2] += a2; }
  }
  vcycle(l + 1);
  for (int m = 0; m < q->nn; m++) {
    int s = q->pp[m], e = q->pp[m + 1]; f32 w = 1.f / (e - s), a0 = 0, a1 = 0, a2 = 0;
    for (int p = s; p < e; p++) { const f32 *o = c->x + 3 * q->pi[p]; a0 += o[0]; a1 += o[1]; a2 += o[2]; }
    d[3 * m] = a0 * w; d[3 * m + 1] = a1 * w; d[3 * m + 2] = a2 * w;
  }
  for (int i = 0; i < n; i++) if (D[i] == 0) d[i] = 0;
  apply32(l, d, t);
  // post-smoothing, same polynomial (keeps the preconditioner symmetric)
  for (int i = 0; i < n; i++) { x[i] += d[i]; r[i] -= t[i]; d[i] = D[i] * r[i] * it; x[i] += d[i]; }
  apply32(l, d, t);
  for (int i = 0; i < n; i++) { r[i] -= t[i]; d[i] = c1 * d[i] + c2 * D[i] * r[i]; x[i] += d[i]; }
}

EXPORT(precond) void precond(const f64 *r, f64 *z) {
  Level *q = &L[0]; int n = 3 * q->nn; f64 m = 0;
  for (int i = 0; i < n; i++) { f64 a = r[i] < 0 ? -r[i] : r[i]; if (a > m) m = a; }
  if (m == 0) { __builtin_memset(z, 0, (uptr)n * 8); return; }
  f64 s = 1 / m;
  for (int i = 0; i < n; i++) q->b[i] = (f32)(r[i] * s);
  if (nl == 1) for (int i = 0; i < n; i++) z[i] = q->b[i] * q->idg[i] * m;
  else { vcycle(0); for (int i = 0; i < n; i++) z[i] = q->x[i] * m; }
}
EXPORT(dot) f64 dot(const f64 *a, const f64 *b, int n) { v2 s = {0, 0}; int i = 0; for (; i + 1 < n; i += 2) s += *(const v2 *)(a + i) * *(const v2 *)(b + i); f64 r = s[0] + s[1]; for (; i < n; i++) r += a[i] * b[i]; return r; }
EXPORT(axpy) void axpy(f64 *y, const f64 *x, f64 a, int n) { for (int i = 0; i < n; i++) y[i] += a * x[i]; }

static f64 lastres;
EXPORT(last_residual) f64 last_residual(void) { return lastres; }
// flexible PCG with warm start in x
EXPORT(solve) int solve(const f64 *b, f64 *x, f64 tol, int maxit) {
  int n = 3 * L[0].nn;
  for (int i = 0; i < nfix; i++) x[fixl[i]] = 0;
  apply(x, cg_q);
  f64 bb = 0, rr = 0;
  for (int i = 0; i < n; i++) { f64 v = b[i]; if (L[0].idg[i] == 0) v = 0; cg_r[i] = v - (L[0].idg[i] == 0 ? 0 : cg_q[i]); bb += v * v; rr += cg_r[i] * cg_r[i]; }
  if (bb == 0) { __builtin_memset(x, 0, (uptr)n * 8); lastres = 0; return 0; }
  f64 rz = 0; int it = 0;
  lastres = SQRT(rr / bb);
  while (it < maxit && lastres > tol) {
    precond(cg_r, cg_z);
    f64 rzn = dot(cg_r, cg_z, n), beta = 0;
    if (it) { f64 pr = 0; for (int i = 0; i < n; i++) pr += cg_z[i] * cg_q[i]; beta = -pr / rz; if (!(beta > 0)) beta = 0; }
    for (int i = 0; i < n; i++) cg_p[i] = cg_z[i] + beta * cg_p[i];
    if (tol >= 3e-5) { f32 *a = L[0].d, *c = L[0].t; for (int i = 0; i < n; i++) a[i] = (f32)cg_p[i]; apply32(0, a, c); for (int i = 0; i < n; i++) cg_q[i] = c[i]; } // single precision is plenty for a loose tolerance
    else apply(cg_p, cg_q);
    f64 pq = dot(cg_p, cg_q, n); if (!(pq > 0)) break;
    f64 al = dot(cg_p, cg_r, n) / pq; rr = 0;
    for (int i = 0; i < n; i++) { x[i] += al * cg_p[i]; cg_r[i] -= al * cg_q[i]; rr += cg_r[i] * cg_r[i]; }
    // store p'Ap so that beta = -(z,Ap)/(p,Ap) (exact A-conjugation for a varying preconditioner)
    rz = pq; (void)rzn;
    it++; lastres = SQRT(rr / bb);
  }
  return it;
}

// Engineering strain (xx yy zz yz xz xy) at local coords loc (3 per element, -1..1) or the centre. h = voxel size.
EXPORT(strain) void strain(const f64 *u, const f32 *loc, f64 h, f32 *out) {
  Level *q = &L[0];
  for (int e = 0; e < q->ne; e++) {
    f64 X[3] = {0, 0, 0}, G[3][3] = {{0}}; if (loc) for (int a = 0; a < 3; a++) X[a] = loc[3 * e + a];
    for (int n = 0; n < 8; n++) {
      f64 s[3], w[3], dN[3];
      for (int a = 0; a < 3; a++) { s[a] = ((n >> a) & 1) ? 1 : -1; w[a] = 0.5 * (1 + s[a] * X[a]); }
      dN[0] = s[0] * w[1] * w[2] / h; dN[1] = w[0] * s[1] * w[2] / h; dN[2] = w[0] * w[1] * s[2] / h;
      const f64 *v = u + 3 * q->en[8 * e + n];
      for (int a = 0; a < 3; a++) for (int b = 0; b < 3; b++) G[a][b] += v[a] * dN[b];
    }
    f32 *o = out + 6 * e;
    o[0] = (f32)G[0][0]; o[1] = (f32)G[1][1]; o[2] = (f32)G[2][2];
    o[3] = (f32)(G[1][2] + G[2][1]); o[4] = (f32)(G[0][2] + G[2][0]); o[5] = (f32)(G[0][1] + G[1][0]);
  }
}

// y = -Kg(sigma) x : geometric stiffness (linear buckling). sig: 6 per element (xx yy zz yz xz xy), MPa
EXPORT(apply_geo) void apply_geo(const f32 *sig, f64 h, const f64 *x, f64 *y) {
  Level *q = &L[0];
  __builtin_memset(y, 0, (uptr)q->nn * 24);
  static f64 g[6][8][8]; static int ready = 0;
  if (!ready) {
    ready = 1; const f64 gp = 0.577350269189625764;
    static const int I[6] = {0, 1, 2, 1, 0, 0}, J[6] = {0, 1, 2, 2, 2, 1};
    for (int p = 0; p < 8; p++) {
      f64 X[3], dN[8][3]; for (int a = 0; a < 3; a++) X[a] = ((p >> a) & 1) ? gp : -gp;
      for (int n = 0; n < 8; n++) { f64 s[3], w[3]; for (int a = 0; a < 3; a++) { s[a] = ((n >> a) & 1) ? 1 : -1; w[a] = 0.5 * (1 + s[a] * X[a]); }
        dN[n][0] = s[0] * w[1] * w[2]; dN[n][1] = w[0] * s[1] * w[2]; dN[n][2] = w[0] * w[1] * s[2]; }
      for (int c = 0; c < 6; c++) for (int a = 0; a < 8; a++) for (int b = 0; b < 8; b++)
        g[c][a][b] += 0.125 * (I[c] == J[c] ? dN[a][I[c]] * dN[b][I[c]] : dN[a][I[c]] * dN[b][J[c]] + dN[a][J[c]] * dN[b][I[c]]);
    }
  }
  for (int e = 0; e < q->ne; e++) {
    const f32 *s = sig + 6 * e; const i32 *n = q->en + 8 * e; f64 m[64];
    if (s[0] == 0 && s[1] == 0 && s[2] == 0) continue;
    for (int k = 0; k < 64; k++) { f64 v = 0; for (int c = 0; c < 6; c++) v += s[c] * ((f64 *)g[c])[k]; m[k] = -v * h; }
    for (int a = 0; a < 8; a++) { f64 r0 = 0, r1 = 0, r2 = 0;
      for (int b = 0; b < 8; b++) { const f64 *v = x + 3 * n[b]; f64 w = m[a * 8 + b]; r0 += w * v[0]; r1 += w * v[1]; r2 += w * v[2]; }
      f64 *o = y + 3 * n[a]; o[0] += r0; o[1] += r1; o[2] += r2; }
  }
  for (int i = 0; i < nfix; i++) y[fixl[i]] = 0;
}

// ---- Topology optimisation support ----

// out[e] = u_e' K_t v_e for the unit element of table t
EXPORT(energy) void energy(const f64 *u, const f64 *v, int t, f32 *out) {
  Level *q = &L[0];
  for (int e = 0; e < q->ne; e++) {
    const i32 *n = q->en + 8 * e; f64 a[24], b[24]; v2 r[12];
    for (int k = 0; k < 8; k++) for (int c = 0; c < 3; c++) { a[3 * k + c] = u[3 * n[k] + c]; b[3 * k + c] = v[3 * n[k] + c]; }
    __builtin_memset(r, 0, sizeof r);
    mv64(K64 + t * 576, b, 1, r);
    f64 s = 0; const f64 *w = (const f64 *)r; for (int k = 0; k < 24; k++) s += a[k] * w[k];
    out[e] = (f32)s;
  }
}

// out[e] = u_e' K_tab[e] v_e, one table per element (tab < 0: zero)
EXPORT(energy_tab) void energy_tab(const f64 *u, const f64 *v, const i32 *tab, f32 *out) {
  Level *q = &L[0];
  for (int e = 0; e < q->ne; e++) {
    if (tab[e] < 0) { out[e] = 0; continue; }
    const i32 *n = q->en + 8 * e; f64 a[24], b[24]; v2 r[12];
    for (int k = 0; k < 8; k++) for (int c = 0; c < 3; c++) { a[3 * k + c] = u[3 * n[k] + c]; b[3 * k + c] = v[3 * n[k] + c]; }
    __builtin_memset(r, 0, sizeof r);
    mv64(K64 + tab[e] * 576, b, 1, r);
    f64 s = 0; const f64 *w = (const f64 *)r; for (int k = 0; k < 24; k++) s += a[k] * w[k];
    out[e] = (f32)s;
  }
}

// Transpose of strain() at the same points (loc, or the element centre): out += sum_e B' s_e, with s = 6 numbers per element
EXPORT(strain_t) void strain_t(const f32 *s6, const f32 *loc, f64 h, f64 *out) {
  Level *q = &L[0];
  for (int e = 0; e < q->ne; e++) {
    const f32 *s = s6 + 6 * e; const i32 *n = q->en + 8 * e; f64 X[3] = {0, 0, 0}; if (loc) for (int a = 0; a < 3; a++) X[a] = loc[3 * e + a];
    if (s[0] == 0 && s[1] == 0 && s[2] == 0 && s[3] == 0 && s[4] == 0 && s[5] == 0) continue;
    for (int k = 0; k < 8; k++) {
      f64 g[3], w[3]; for (int a = 0; a < 3; a++) { g[a] = ((k >> a) & 1) ? 1 : -1; w[a] = 0.5 * (1 + g[a] * X[a]); }
      f64 dx = g[0] * w[1] * w[2] / h, dy = w[0] * g[1] * w[2] / h, dz = w[0] * w[1] * g[2] / h; f64 *o = out + 3 * n[k];
      o[0] += dx * s[0] + dz * s[4] + dy * s[5]; o[1] += dy * s[1] + dz * s[3] + dx * s[5]; o[2] += dz * s[2] + dy * s[3] + dx * s[4];
    }
  }
}

// out[e] = sum over neighbours of w * v[neighbour]. ker: m entries of (di, dj, dk), wt: weights. Missing cells count as zero.
// Works on whole rows of a padded copy of the grid, four cells at a time.
EXPORT(conv) void conv(const f32 *v, f32 *out, int m, const i32 *ker, const f32 *wt) {
  Level *q = &L[0]; int nx = q->nx, ny = q->ny, nz = q->nz, R = 0; for (int a = 0; a < 3 * m; a++) { int k = ker[a] < 0 ? -ker[a] : ker[a]; if (k > R) R = k; }
  int X = nx + 2 * R + 4, Y = ny + 2 * R; u32 keep = heap_mark(); f32 *D = alloc((uptr)X * Y * (nz + 2 * R) * 4), *row = alloc((uptr)(nx + 8) * 4); iptr *off = alloc((uptr)m * sizeof(iptr));
  if (!D || !row || !off) { heap_release(keep); return; }
  for (int e = 0; e < q->ne; e++) { int g = q->eg[e]; D[g % nx + R + (uptr)X * ((g / nx) % ny + R + (uptr)Y * (g / (nx * ny) + R))] = v[e]; }
  for (int a = 0; a < m; a++) off[a] = ker[3 * a] + (iptr)X * (ker[3 * a + 1] + (iptr)Y * ker[3 * a + 2]);
  for (int e = 0; e < q->ne;) {
    int g = q->eg[e], r = g / nx, f = e; while (f + 1 < q->ne && q->eg[f + 1] / nx == r) f++; // all cells of one row
    int lo = g % nx, n = q->eg[f] % nx - lo + 1; const f32 *c = D + lo + R + (uptr)X * (r % ny + R + (uptr)Y * (r / ny + R)); int nv = (n + 3) / 4; v4 *o = (v4 *)row;
    for (int i = 0; i < nv; i++) o[i] = (v4){0, 0, 0, 0};
    for (int a = 0; a < m; a++) { v4 w = {wt[a], wt[a], wt[a], wt[a]}; const v4 *s = (const v4 *)(c + off[a]); for (int i = 0; i < nv; i++) o[i] += w * s[i]; }
    for (; e <= f; e++) out[e] = row[q->eg[e] % nx - lo];
  }
  heap_release(keep);
}
