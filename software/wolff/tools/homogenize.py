"""Numerical homogenisation of every infill family (periodic unit cells, linear elasticity).

For each pattern and relative density it computes, normalised by the solid's Young modulus:
  - the full effective stiffness (C11 C12 C13 C33 C44 C66, transversely averaged),
  - a relative yield strength along X, Z and in shear,
  - the critical stress for elastic buckling of the cell walls.
Output: src/patterns-data.js  (read by the app) and docs/homogenization.json
"""
import ctypes as ct, numpy as np, json, os, sys, time
from multiprocessing import Pool
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
NU = 0.35

def iso(E, nu):
    l = E*nu/((1+nu)*(1-2*nu)); m = E/(2*(1+nu)); C = np.zeros((6, 6)); C[:3, :3] = l
    C[range(3), range(3)] += 2*m; C[range(3, 6), range(3, 6)] = m; return C

def hexK(C):
    g = 1/np.sqrt(3); K = np.zeros((33, 33))
    def put(B, col, comp, d):
        B[comp, col] += d[comp]
        if comp == 0: B[4, col] += d[2]; B[5, col] += d[1]
        if comp == 1: B[3, col] += d[2]; B[5, col] += d[0]
        if comp == 2: B[3, col] += d[1]; B[4, col] += d[0]
    for p in range(8):
        X = [g if p >> a & 1 else -g for a in range(3)]; B = np.zeros((6, 33))
        for n in range(8):
            s = [1 if n >> a & 1 else -1 for a in range(3)]; w = [0.5*(1+s[a]*X[a]) for a in range(3)]
            d = [s[0]*w[1]*w[2], w[0]*s[1]*w[2], w[0]*w[1]*s[2]]
            for c in range(3): put(B, 3*n+c, c, d)
        for m in range(3):
            d = [0, 0, 0]; d[m] = -4*X[m]
            for c in range(3): put(B, 24+3*m+c, c, d)
        K += 0.125*B.T@C@B
    Kuu, Kua, Kaa = K[:24, :24], K[:24, 24:], K[24:, 24:]
    return Kuu-Kua@np.linalg.solve(Kaa, Kua.T)

class Rve:
    def __init__(s, solid):
        s.l = ct.CDLL(os.path.join(ROOT, 'engine/libfem.so')); l = s.l
        for f in 'alloc p_en p_eg p_ng p_tabA p_tabB p_coA p_coB p_fix'.split(): getattr(l, f).restype = ct.c_void_p
        l.alloc.argtypes = [ct.c_ulong]; l.dot.restype = ct.c_double; l.last_residual.restype = ct.c_double
        l.solve.argtypes = [ct.c_void_p, ct.c_void_p, ct.c_double, ct.c_int]; l.apply.argtypes = l.precond.argtypes = [ct.c_void_p]*2
        l.strain.argtypes = [ct.c_void_p, ct.c_void_p, ct.c_double, ct.c_void_p]; l.set_tables.argtypes = [ct.c_int, ct.c_void_p]
        l.apply_geo.argtypes = [ct.c_void_p, ct.c_double, ct.c_void_p, ct.c_void_p]
        nz, ny, nx = solid.shape; s.vol = solid.size
        lv = 1
        while lv < 8 and all(n % (1 << lv) == 0 and n >> lv >= 1 for n in (nx, ny, nz)) and (nx >> lv)*(ny >> lv)*(nz >> lv) >= 48: lv += 1
        a = np.ascontiguousarray(solid.astype(np.uint8)); l.setup.argtypes = [ct.c_int]*5+[ct.c_void_p]
        s.ne = l.setup(nx, ny, nz, lv, 1, a.ctypes.data); s.nn = l.get_nn(); s.C = iso(1, NU); s.K = np.ascontiguousarray(hexK(s.C))
        s.Kt = s.K.copy(); l.set_tables(1, s.Kt.ctypes.data)
        v = lambda p, T, n: np.ctypeslib.as_array(ct.cast(p, ct.POINTER(T)), (n,))
        v(l.p_coA(), ct.c_float, s.ne)[:] = 1
        s.fix = v(l.p_fix(), ct.c_ubyte, 3*s.nn); s.fix[:3] = 1
        s.en = v(l.p_en(), ct.c_int, 8*s.ne).reshape(-1, 8); l.assemble()
        s.lv = lv
    def solve6(s):
        n = 3*s.nn; dof = (s.en[:, :, None]*3+np.arange(3)).reshape(s.ne, 24); s.eps = np.zeros((6, s.ne, 6), np.float32)
        P = np.array([[(i >> a) & 1 for a in range(3)] for i in range(8)], float)
        s.U = []
        for c in range(6):
            G = np.zeros((3, 3)); I, J = [(0, 0), (1, 1), (2, 2), (1, 2), (0, 2), (0, 1)][c]
            if I == J: G[I, I] = 1
            else: G[I, J] = G[J, I] = .5
            u0 = (P@G.T).reshape(24); f = -(s.K@u0)
            b = np.bincount(dof.ravel(), np.tile(f, s.ne), n); b[:3] = 0; x = np.zeros(n)
            it = s.l.solve(b.ctypes.data, x.ctypes.data, 1e-5, 400)
            e = np.zeros((s.ne, 6), np.float32); s.l.strain(x.ctypes.data, None, 1.0, e.ctypes.data)
            e[:, c] += 1; s.eps[c] = e; s.it = it
        # effective C from averaged stress
        s.sig = np.einsum('ij,cej->cei', s.C.astype(np.float32), s.eps)
        Ce = s.sig.sum(1)/s.vol
        s.Ce = 0.5*(Ce+Ce.T); return s.Ce
    def stress_for(s, macro):  # local stress field for a macroscopic stress
        a = np.linalg.solve(s.Ce, macro); return np.einsum('c,cei->ei', a.astype(np.float32), s.sig)
    def buckling(s, macro, m=4, its=60):
        sg = np.ascontiguousarray(s.stress_for(macro).astype(np.float32)); n = 3*s.nn; rng = np.random.default_rng(1)
        free = s.fix == 0
        def ap(f, X):
            Y = np.zeros_like(X)
            for i in range(X.shape[0]): f(X[i], Y[i])
            return Y
        fK = lambda x, y: s.l.apply(x.ctypes.data, y.ctypes.data)
        fG = lambda x, y: s.l.apply_geo(sg.ctypes.data, 1.0, x.ctypes.data, y.ctypes.data)
        fM = lambda x, y: s.l.precond(x.ctypes.data, y.ctypes.data)
        X = rng.standard_normal((m, n))*free; X = ap(fM, ap(fM, X)*0+X)
        Pm = None; mu = None
        for it in range(its):
            KX, GX = ap(fK, X), ap(fG, X)
            if mu is not None:
                R = GX-mu[:, None]*KX; W = ap(fM, R); S = np.vstack([X, W]+([Pm] if Pm is not None else []))
            else: S = X
            S /= np.linalg.norm(S, axis=1)[:, None]+1e-300
            KS, GS = ap(fK, S), ap(fG, S); A = S@KS.T; B = S@GS.T; A = (A+A.T)/2; B = (B+B.T)/2
            w, V = np.linalg.eigh(A); k = w > w.max()*1e-10; T = V[:, k]/np.sqrt(w[k])
            mu2, Y = np.linalg.eigh(T.T@B@T); Y = (T@Y)[:, ::-1][:, :m]; mu2 = mu2[::-1][:m]
            Xn = Y.T@S
            if mu is not None: Pm = Y[m:].T@S[m:]
            done = mu is not None and abs(mu2[0]-mu[0]) < 3e-4*abs(mu2[0]) and it > 6
            X, mu = Xn, mu2
            if done: break
        return 1/mu[0] if mu[0] > 0 else np.inf

def grid(N, M=None, Q=None):
    M = M or N; Q = Q or N
    x = (np.arange(N)+.5)/N; y = (np.arange(M)+.5)/M; z = (np.arange(Q)+.5)/Q
    return np.meshgrid(z, y, x, indexing='ij')[::-1]
def sheet(F, rho):  # constant-thickness sheet: threshold |f|/|grad f|
    N = F.shape[0]; g = [(np.roll(F, -1, a)-np.roll(F, 1, a))*N/2 for a in range(3)]
    d = np.abs(F)/np.sqrt(sum(q*q for q in g)+.5*(np.abs(F).max()*2)**2*0.05); return d <= np.quantile(d, rho)
def tpms(kind, rho, N):
    x, y, z = [2*np.pi*q for q in grid(N)]; s, c = np.sin, np.cos
    F = {'gyroid': lambda: s(x)*c(y)+s(y)*c(z)+s(z)*c(x),
         'diamond': lambda: s(x)*s(y)*s(z)+s(x)*c(y)*c(z)+c(x)*s(y)*c(z)+c(x)*c(y)*s(z),
         'schwarz': lambda: c(x)+c(y)+c(z),
         'iwp': lambda: 2*(c(x)*c(y)+c(y)*c(z)+c(z)*c(x))-(c(2*x)+c(2*y)+c(2*z)),
         'neovius': lambda: 3*(c(x)+c(y)+c(z))+4*c(x)*c(y)*c(z),
         'fischer': lambda: c(2*x)*s(y)*c(z)+c(x)*c(2*y)*s(z)+s(x)*c(y)*c(2*z),
         'lidinoid': lambda: .5*(s(2*x)*c(y)*s(z)+s(2*y)*c(z)*s(x)+s(2*z)*c(x)*s(y))-.5*(c(2*x)*c(2*y)+c(2*y)*c(2*z)+c(2*z)*c(2*x))+.15}[kind](); return sheet(F, rho)
def struts(kind, rho, N):
    x, y, z = grid(N); P = np.stack([x, y, z], -1); d = np.full(x.shape, 9.)
    S = {'bcc': [((.5, .5, .5), (a, b, c)) for a in (0, 1) for b in (0, 1) for c in (0, 1)],
         'octet': []}
    if kind == 'octet':
        fcs = [(.5, .5, 0), (.5, .5, 1), (.5, 0, .5), (.5, 1, .5), (0, .5, .5), (1, .5, .5)]
        cor = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]
        L = [(f, q) for f in fcs for q in cor if abs(sum((np.array(f)-q)**2)-.5) < 1e-6]
        L += [(f, g) for i, f in enumerate(fcs) for g in fcs[i+1:] if abs(sum((np.array(f)-g)**2)-.5) < 1e-6]
    elif kind == 'kelvin':
        import itertools
        V = set()
        for p in set(itertools.permutations((0, .25, .5))):
            for sg in itertools.product((1, -1), repeat=3): V.add(tuple(p[i]*sg[i] for i in range(3)))
        V = [np.array(v)+.5 for v in V]; L = [(a, b) for i, a in enumerate(V) for b in V[i+1:] if abs(((a-b)**2).sum()-.125) < 1e-6]
    else: L = S[kind]
    for a, b in L:
        a, b = np.array(a, float), np.array(b, float); ab = b-a; t = np.clip(((P-a)@ab)/(ab@ab), 0, 1); d = np.minimum(d, np.sqrt(((P-a-t[..., None]*ab)**2).sum(-1)))
    return d <= np.quantile(d, rho)
def voronoi(rho, N, seed, n=8, ez=1.7):
    from scipy.spatial import cKDTree
    rng = np.random.default_rng(seed); p = rng.random((n, 3)); box = np.array([1, 1, 1/ez]); x, y, z = grid(N)
    Q = np.stack([x, y, z/ez], -1).reshape(-1, 3)
    for _ in range(3):  # Lloyd relaxation, periodic
        t = cKDTree(p*box, boxsize=box); sm = rng.random((20000, 3))*box; i = t.query(sm)[1]
        for k in range(n):
            q = sm[i == k]; d = q-p[k]*box; d -= box*np.round(d/box); p[k] = ((p[k]*box+d.mean(0)) % box)/box
    t = cKDTree(p*box, boxsize=box); D, I = t.query(Q, k=2); a, b = p[I[:, 0]]*box, p[I[:, 1]]*box
    ab = b-a; ab -= box*np.round(ab/box)
    # true wall distance in the printed (stretched) space
    dd = (D[:, 1]**2-D[:, 0]**2)/2; nrm = np.sqrt(ab[:, 0]**2+ab[:, 1]**2+(ab[:, 2]/ez)**2); d = (dd/nrm).reshape(x.shape)
    return d <= np.quantile(d, rho)
def spinodal(rho, N, seed):  # zero set of a band-limited random field (Turing / spinodal labyrinth)
    rng = np.random.default_rng(seed); x, y, z = [2*np.pi*q for q in grid(N)]; F = np.zeros(x.shape); r = range(-3, 4)
    K = [(a, b, c) for a in r for b in r for c in r if 8 <= a*a+b*b+c*c <= 10 and (a, b, c) > (0, 0, 0)]
    for k in K: F += rng.normal()*np.cos(k[0]*x+k[1]*y+k[2]*z+rng.random()*2*np.pi)
    return sheet(F, rho)
def growth(rho, seed):  # unit cells written by tools/growth-cells.mjs with the app's own generator
    M = np.load(os.path.join(ROOT, 'docs/cells/growth_%d_%d.npy' % (round(rho*100), seed))); return M
def stresslines(rho, ratio, wv=6):
    # bead width wv voxels, layer height wv/2; family 1 along x on even layers, family 2 along y on odd layers
    r1, r2 = 2*rho*ratio, 2*rho*(1-ratio); d1, d2 = wv/r1, wv/r2
    f = lambda d: max(8, int(round(d/8))*8); ny, nx = f(d1), f(d2)
    hz = 4; A = np.zeros((2*hz, ny, nx), bool); w1 = max(1, int(round(ny*r1))); w2 = max(1, int(round(nx*r2)))
    A[:hz, :w1, :] = 1; A[hz:, :, :w2] = 1; return A
TPMS = ('gyroid', 'diamond', 'schwarz', 'iwp', 'neovius', 'fischer', 'lidinoid')
RH = [.08, .12, .18, .27, .40, .60]
def jobs():
    J = []
    for r in RH:
        for k in TPMS: J.append((k, r, 0))
        for k in ('bcc', 'octet', 'kelvin'): J.append((k, r, 0))
        for s in range(2): J.append(('voronoi', r, s)); J.append(('spinodal', r, s))
        for ra in (.5, .65, .8):
            if 2*r*ra < .98: J.append(('lines%d' % (ra*100), r, ra))
    return J
def run(j):
    k, r, s = j; t = time.time(); N = 96 if r < .2 else 64
    if k in TPMS: G = tpms(k, r, N)
    elif k in ('bcc', 'octet', 'kelvin'): G = struts(k, r, N)
    elif k == 'voronoi': G = voronoi(r, 128 if r < .2 else 96, s)
    elif k == 'spinodal': G = spinodal(r, 128 if r < .2 else 96, s)
    elif k == 'growth': G = growth(r, s)
    else: G = stresslines(r, s)
    v = Rve(G); C = v.solve6(); rho = G.mean(); out = dict(k=k, r=r, s=s, rho=float(rho), C=C.tolist(), ne=v.ne, it=v.it)
    S = {}
    for nm, i in dict(x=0, y=1, z=2, yz=3, xz=4, xy=5).items():
        m = np.zeros(6); m[i] = 1; q = v.stress_for(m)
        vm = np.sqrt(.5*((q[:, 0]-q[:, 1])**2+(q[:, 1]-q[:, 2])**2+(q[:, 2]-q[:, 0])**2)+3*(q[:, 3:]**2).sum(1)).astype(float)
        S[nm] = {str(p): float((vm**p).mean()**(1/p)) for p in (2, 3, 4, 6, 8, 12)}
    out['vm'] = S
    if r <= .27 and not k.startswith('lines'):
      try:
        out['bz'] = float(v.buckling(np.array([0, 0, -1, 0, 0, 0.]))); out['bx'] = float(v.buckling(np.array([-1, 0, 0, 0, 0, 0.])))
      except np.linalg.LinAlgError: pass
    out['t'] = time.time()-t; v.l.heap_release(0)
    print(k, r, s, 'rho %.3f' % rho, 'ne', v.ne, 'it', v.it, 'C11 %.4f C33 %.4f C44 %.4f C66 %.4f' % (C[0, 0], C[2, 2], C[3, 3], C[5, 5]), 'b', out.get('bz'), out.get('bx'), '%.0fs' % out['t'], flush=True)
    return out
if __name__ == '__main__':
    if len(sys.argv) == 2:  # add or refresh one family
        F = os.path.join(ROOT, 'docs/homogenization.json'); K = sys.argv[1]
        with Pool(2, maxtasksperchild=1) as p: N = p.map(run, [(K, r, s) for K in sys.argv[1].split(',') for r in RH for s in range(1 if K in TPMS else 2)], 1)
        R = [q for q in json.load(open(F)) if q['k'] not in sys.argv[1].split(',')] if os.path.exists(F) else []
        json.dump(R+N, open(F, 'w')); sys.exit()
    if len(sys.argv) > 1: run((sys.argv[1], float(sys.argv[2]), float(sys.argv[3]) if sys.argv[1].startswith('lines') else int(sys.argv[3]))); sys.exit()
    os.makedirs(os.path.join(ROOT, 'docs'), exist_ok=True)
    with Pool(2, maxtasksperchild=1) as p: R = list(p.imap_unordered(run, jobs()))
    json.dump(R, open(os.path.join(ROOT, 'docs/homogenization.json'), 'w'))
