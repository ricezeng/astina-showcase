"""Mesh tools on top of cut.py: panels with rounded returned edges, swept strips, revolved and extruded parts."""
import sys
from cut import *
FIN = np.load(DATA/'final.npz'); FCH = {k.split('|')[0]: k.split('|')[1] for k in FIN.files}
def uvl(n): return FIN[f'{n}|{FCH[n]}'] if n not in CALM else CALM[n]
def calm(n):
    """a line that is straight or gently curved on the car, without the small wanders left from measuring (at most 3 mm)"""
    from scipy.interpolate import make_smoothing_spline
    uv = along(FIN[f'{n}|{FCH[n]}'], step=.004); u, k = np.unique(uv[:, 0], return_index=True); o = np.c_[u, make_smoothing_spline(u, uv[k, 1], lam=.003)(u)]; return o if uv[0, 0] < uv[-1, 0] else o[::-1]
CALM = {}; CALM = {n: calm(n) for n in ('belt', 'hoodSide')}
KT = cKDTree(V4)
def snap(p): p = np.atleast_2d(np.asarray(p, float)); return V4[KT.query(p)[1]]
def LN(name, ref, ext=(0., 0.), uv=None, ch=None, closed=False, X=None):
    """line by name (or uv / X), turned so that the reference point is on its positive side"""
    ch = ch or FCH[name]; l = Line(ch, uv=uv if uv is not None else (None if X is not None else uvl(name)), X=X, ext=ext, closed=closed); return l if l.d(snap(ref))[0] > 0 else -l
def curve(P, step=.004, s=0., closed=False):
    P = np.asarray(P, float); L = np.linalg.norm(np.diff(P, axis=0), axis=1).sum(); return along(spline(P, s, max(int(L/step)*2, 20), closed), step=step)
def onbody(ch, uv, lift=0.): c = CH[ch]; P, N = c.pos(uv), c.nrm(uv); g = np.isfinite(P[:, 0]); return P[g]+N[g]*lift, N[g]
def loops_left(uv, L, h, outer):
    a = uv[L]; ar = np.sum(a[:, 0]*np.roll(a[:, 1], -1)-np.roll(a[:, 0], -1)*a[:, 1]); ccw = (ar > 0) == (h > 0); return L if ccw == outer else L[::-1]
def panel2(mesh, reg, f, gap=.004, r=.0016, depth=.012, mat='paint', gapmat='gap', ang=4., maxd=.02, flange=True, centre=True, free=None, lift=0., detail=None, floor=None, minarea=2e-4, extra=None, wall=None, wallmat=None):
    """centre: boundary points on y=0 join the mirrored half. free(P) -> True where the edge must stay open (join to the next patch)."""
    c = reg.c; info = []
    for poly in reg.polys(f, gap/2+r, minarea):
        uv, T, loops, miss = tessellate2(c, poly, ang, maxd=maxd, extra=extra); P, N = c.pos(uv), c.nrm(uv); on = np.abs(P[:, 1]) < 2e-4; P, N = exact(P, N); P[on, 1] = 0; on = np.zeros(len(uv), bool)
        if centre: on = np.abs(P[:, 1]) < 2e-4; P[on, 1] = 0; N[on, 1] = 0; N = unit(N)
        fr = on | (free(P) if free else False); h = hand(c, uv[::max(1, len(uv)//300)])
        P0, N0 = P, N
        if detail: P, N = detail(P, N)
        if lift: P = P+N0*lift
        T, _ = flips(uv, T, N, P)
        mesh.add(mat, P, N, T if h > 0 else T[:, ::-1], uv); ne = 0
        if flange:
            for a, L in enumerate(loops):
                I = loops_left(uv, L, h, a == 0); p, n = P[I], N[I]; sm = fr[I]; k = len(I); nx, pv = np.roll(np.arange(k), -1), np.roll(np.arange(k), 1); t = p[nx]-p[pv]
                st = sm & ~sm[nx]; en = sm & ~sm[pv]; t[st] = p[nx][st]-p[st]; t[en] = p[en]-p[pv][en]; t = unit(t); o = unit(np.cross(t, n)); c0 = on[I]; o[c0, 1] = 0; o = unit(o)
                i = np.where(~(sm & sm[nx]))[0]; j = nx[i]; gl = .0 if floor is None else floor
                def strip(A, B_, m_, NA, NB): mesh.add(m_, np.vstack([A, B_]), np.vstack([NA, NB]), np.vstack([np.c_[i, i+k, j], np.c_[j, i+k, j+k]]))
                th = (0, np.pi/4, np.pi/2); R_ = [(p+o*r*np.sin(q)-n*r*(1-np.cos(q)), np.cos(q)*n+np.sin(q)*o) for q in th]
                for (a_, na), (b_, nb) in zip(R_[:-1], R_[1:]): strip(a_, b_, mat, na, nb)
                dw = np.zeros(k) if wall is None else wall(p); W1 = (dw[i] > 0) & (dw[j] > 0); a_ = R_[-1][0]; dp = np.where(dw > 0, dw, depth); b_ = a_-n*(dp-r)[:, None]; fw = np.where((o[:, 2] < -.5) & (p[:, 2] < .36), 0., gap+.004) if floor is None else np.full(k, floor); e_ = b_+o*fw[:, None]; i0, j0 = i, j      # under edges have no floor: nothing hangs below them
                i, j = i0[~W1], j0[~W1]; strip(a_, b_, gapmat, o, o); strip(b_, e_, gapmat, n, n); i, j = i0[W1], j0[W1]
                if len(i): strip(a_, b_, wallmat or mat, o, o)
                i, j = i0, j0; ne += len(i)
        info.append((len(T), ne, miss))
    return info
_INC = None
def exact(P, N, k=10, far=.0025):
    """move chart samples onto the body mesh itself and take its normals there: the charts blur across creases, which shows up as stepped reflections"""
    global _INC
    if _INC is None:
        f = T4.ravel(); o = np.argsort(f, kind='stable'); st = np.searchsorted(f[o], np.arange(len(V4)+1)); m = np.diff(st).max(); tab = np.full((len(V4), m), -1); j = np.arange(len(f))-st[f[o]]; tab[f[o], j] = o//3; _INC = tab
    P, N = P.copy(), N.copy(); g = np.where(np.isfinite(P).all(1))[0]; Q = P[g]; best = np.full(len(Q), 1e9); X = Q.copy(); Nn = N[g].copy(); nb = KT.query(Q, k=k)[1]
    for c in range(k):
        for m in range(_INC.shape[1]):
            f = _INC[nb[:, c], m]; w = np.where(f >= 0)[0]
            if not len(w): continue
            t = T4[f[w]]; a, b, d = V4[t[:, 0]], V4[t[:, 1]], V4[t[:, 2]]; q = Q[w]; e1, e2, r = b-a, d-a, q-a; d11, d12, d22, r1, r2 = (e1*e1).sum(1), (e1*e2).sum(1), (e2*e2).sum(1), (r*e1).sum(1), (r*e2).sum(1); D = np.maximum(d11*d22-d12*d12, 1e-20); v = (d22*r1-d12*r2)/D; u = (d11*r2-d12*r1)/D; B = np.stack([1-v-u, v, u], 1); out = (B < 0).any(1)
            if out.any():     # nearest point on the border of the triangle
                i = np.where(out)[0]; C = np.stack([a[i], b[i], d[i]], 1); bd = np.full(len(i), 1e9); bb = B[i].copy()
                for s in range(3): p0, p1 = C[:, s], C[:, (s+1) % 3]; ee = p1-p0; h = np.clip(((q[i]-p0)*ee).sum(1)/np.maximum((ee*ee).sum(1), 1e-20), 0, 1); dd = np.linalg.norm(p0+ee*h[:, None]-q[i], axis=1); z = dd < bd; bd[z] = dd[z]; L = np.zeros((len(i), 3)); L[np.arange(len(i)), s] = 1-h; L[np.arange(len(i)), (s+1) % 3] = h; bb[z] = L[z]
                B[i] = bb
            x = B[:, :1]*a+B[:, 1:2]*b+B[:, 2:]*d; dd = np.linalg.norm(x-q, axis=1); n_ = unit(B[:, :1]*N4[t[:, 0]]+B[:, 1:2]*N4[t[:, 1]]+B[:, 2:]*N4[t[:, 2]]); z = (dd < best[w]-1e-9) & ((n_*N[g][w]).sum(1) > .3); best[w[z]] = dd[z]; X[w[z]] = x[z]; Nn[w[z]] = n_[z]
    ok = best < far; P[g[ok]] = X[ok]; N[g[ok]] = Nn[ok]; return P, N
def flips(uv, T, N, P, passes=14, mu=1.5):
    """swap diagonals so that edges run where the normal changes least: clean reflections without more triangles"""
    T = np.asarray(T, np.int64).copy(); n = len(uv); o2 = lambda a, b, c: (uv[b, 0]-uv[a, 0])*(uv[c, 1]-uv[a, 1])-(uv[b, 1]-uv[a, 1])*(uv[c, 0]-uv[a, 0]); cost = lambda a, b: ((N[a]-N[b])**2).sum(1)+mu*((P[a]-P[b])**2).sum(1); total = 0
    for _ in range(passes):
        a = T[:, [0, 1, 2]].ravel(); b = T[:, [1, 2, 0]].ravel(); c = T[:, [2, 0, 1]].ravel(); f = np.repeat(np.arange(len(T)), 3); key = np.minimum(a, b)*n+np.maximum(a, b); od = np.argsort(key, kind='stable'); k = key[od]; s_ = np.where(k[1:] == k[:-1])[0]; i, j = od[s_], od[s_+1]; A, B_, C_, D_, F1, F2 = a[i], b[i], c[i], c[j], f[i], f[j]
        g = cost(A, B_)-cost(C_, D_); q1, q2 = o2(C_, D_, A), o2(C_, D_, B_); h1, h2 = o2(A, B_, C_), o2(A, B_, D_); ar = np.abs(h1)+np.abs(h2); ok = (g > 2e-6+.02*cost(A, B_)) & (q1*q2 < 0) & (np.minimum(np.abs(q1), np.abs(q2)) > .06*ar) & (h1*h2 < 0); w = np.where(ok)[0]
        if not len(w): break
        w = w[np.argsort(-g[w])]; used = np.zeros(len(T), bool); m = 0
        for e in w.tolist():
            x, y = F1[e], F2[e]
            if used[x] or used[y]: continue
            used[x] = used[y] = True; m += 1; A_, B2, C2, D2 = A[e], B_[e], C_[e], D_[e]; T[x] = (C2, A_, D2); T[y] = (D2, B2, C2)
        total += m
        if m < 3: break
    return T, total
def follow(c, r, ang=7., small=.0014):
    """adds points to an outline where it bends with the body, so that it doesn't cut across a crease"""
    for _ in range(5):
        q = np.roll(r, -1, 0); k = ((c.nrm(r)*c.nrm(q)).sum(1) < np.cos(np.radians(ang))) & (np.linalg.norm(q-r, axis=1) > 2*small)
        if not k.any(): break
        r = np.vstack([np.vstack([a, (a+b)/2]) if s else a[None] for a, b, s in zip(r, q, k)])
    return r
def tessellate2(c, poly, ang=4., tol=1.2e-4, maxd=.02, extra=None):
    rs = [follow(c, ring(r.coords, tol, maxd)) for r in [poly.exterior]+list(poly.interiors)]; ins = interior(c, poly, ang)
    if extra is not None and len(extra):
        g = shapely.points(extra); e = extra[shapely.contains(poly, g) & (shapely.distance(poly.boundary, g) > .002)]
        if len(e): ins = np.vstack([ins[cKDTree(e).query(ins)[0] > .009], e]) if len(ins) else e
    for _ in range(8):
        n = np.cumsum([0]+[len(r) for r in rs]); B_ = np.vstack(rs)
        if len(ins): ins = ins[cKDTree(B_).query(ins)[0] > .0012]
        p = np.vstack([B_, ins]) if len(ins) else B_; t = Delaunay(p).simplices.astype(np.int64); E = np.unique(np.sort(np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0); key = set((E[:, 0]*10**7+E[:, 1]).tolist()); miss = 0; new = []
        for r, a in zip(rs, n[:-1]):
            k = len(r); i = np.arange(k)+a; j = (np.arange(k)+1) % k+a; q = np.minimum(i, j)*10**7+np.maximum(i, j); bad = np.array([x not in key for x in q.tolist()]); miss += bad.sum(); o = []
            for m in range(k):
                o.append(r[m])
                if bad[m]: o.append((r[m]+r[(m+1) % k])/2)
            new.append(np.array(o))
        if not miss: break
        rs = new
    q = p[t]; a2 = (q[:, 1, 0]-q[:, 0, 0])*(q[:, 2, 1]-q[:, 0, 1])-(q[:, 1, 1]-q[:, 0, 1])*(q[:, 2, 0]-q[:, 0, 0]); t = np.where(a2[:, None] < 0, t[:, ::-1], t); ok = (np.abs(a2) > 1e-11) & shapely.contains(poly.buffer(1e-7), shapely.points(q.mean(1))); return p, t[ok], [np.arange(a, b) for a, b in zip(n[:-1], n[1:])], int(miss)
def facet(V, T, crease=35.):
    """vertex normals with hard edges where faces meet at more than crease degrees -> V, N, T (vertices split as needed)"""
    V, T = np.asarray(V, float), np.asarray(T, int); e = np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]); ar = np.linalg.norm(e, axis=1); g = ar > 1e-13; T, e, ar = T[g], e[g], ar[g]; fn = e/ar[:, None]; key = np.round(V*1e6).astype(np.int64); _, w = np.unique(key, axis=0, return_inverse=True); w = w.ravel(); cor = w[T].ravel(); fi = np.repeat(np.arange(len(T)), 3); od = np.argsort(cor, kind='stable'); cc, ff = cor[od], fi[od]; st = np.r_[0, np.where(np.diff(cc))[0]+1, len(cc)]; Nn = np.zeros((len(T)*3, 3)); cs = np.cos(np.radians(crease))
    for a, b in zip(st[:-1], st[1:]): f = ff[a:b]; M_ = fn[f]@fn[f].T > cs; Nn[od[a:b]] = M_@(e[f])
    Nn = unit(Nn); P = V[T.ravel()]; k = np.round(np.c_[P*1e6, Nn*1e3]).astype(np.int64); _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); return P[first], Nn[first], inv.reshape(-1, 3)
def sweep(X, N, prof, closed=False, w=None, hgt=None, caps=True, twist=None):
    """profile [(across, up)...] (an open or closed outline, travel = left to right seen from the front) carried along X with surface normals N. w / hgt scale it along the way. -> V, T"""
    X, N = np.asarray(X, float), unit(np.asarray(N, float)); n = len(X); t = np.roll(X, -1, 0)-np.roll(X, 1, 0)
    if not closed: t[0] = X[1]-X[0]; t[-1] = X[-1]-X[-2]
    t = unit(t); B_ = unit(np.cross(N, t)); Nn = unit(np.cross(t, B_)); w = np.ones(n) if w is None else np.broadcast_to(w, n); hgt = np.ones(n) if hgt is None else np.broadcast_to(hgt, n); prof = np.asarray(prof, float); m = len(prof); cp = np.allclose(prof[0], prof[-1]) ; q = prof[:-1] if cp else prof; m = len(q)
    V = (X[:, None]+B_[:, None]*(q[None, :, 0]*w[:, None])[..., None]+Nn[:, None]*(q[None, :, 1]*hgt[:, None])[..., None]).reshape(-1, 3); T = []; rows = n if closed else n-1; cols = m if cp else m-1
    i, j = np.meshgrid(np.arange(rows), np.arange(cols), indexing='ij'); i, j = i.ravel(), j.ravel(); i2, j2 = (i+1) % n, (j+1) % m; a, b, c, d = i*m+j, i*m+j2, i2*m+j, i2*m+j2; T = np.vstack([np.c_[a, b, c], np.c_[b, d, c]])
    if caps and cp and not closed:
        import mapbox_earcut as ec; tr = ec.triangulate_float64(q, np.array([m], np.uint32)).reshape(-1, 3).astype(int); T = np.vstack([T, tr[:, ::-1], tr+(n-1)*m])
    return V, T
def orient(V, T, out):
    """flip the triangles if most of them face away from the direction field out(centres)"""
    c = V[T].mean(1); e = np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]); return T if (e*out(c)).sum() > 0 else T[:, ::-1]
def rounded(w, h, r, k=3, base=0., below=.004):
    """cross-section of a raised strip: w wide, h high, rounded shoulders r; sides go down to -below"""
    r = min(r, w/2-1e-5, h+below-1e-5); a = np.linspace(0, np.pi/2, k+1); L = [(-w/2, -below)]+[(-w/2+r-r*np.cos(t), h-r+r*np.sin(t)) for t in a]; return np.array(L+[(-x, y) for x, y in L[::-1]])+[0, base]
def ribbon(ch, A, B_, n=None, step=.012, prof=None, lift=.002, r=.002, below=.004, crown=0., k=3):
    """raised strip lying between two body lines A and B (uv). -> V, T, normals direction"""
    n = n or max(int(np.linalg.norm(np.diff(CH[ch].pos(A), axis=0), axis=1).sum()/step), 4); a, b = along(A, n), along(B_, n); Pa, Na = CH[ch].pos(a), CH[ch].nrm(a); Pb, Nb = CH[ch].pos(b), CH[ch].nrm(b); w = np.linalg.norm(Pb-Pa, axis=1); m = CH[ch]; mid = m.pos((a+b)/2); Nm = m.nrm((a+b)/2); X = mid; W = w
    t = np.gradient(X, axis=0); t = unit(t); d = unit(Pb-Pa); out = []; R_ = np.minimum(r, W/2*.95); ang = np.linspace(0, np.pi/2, k+1); cols = []
    cols.append((Pa-Na*below, None))
    for q in ang: cols.append((Pa+d*(R_*(1-np.cos(q)))[:, None]+Na*(lift-r+r*np.sin(q)), None))
    if crown:
        for s_ in (.25, .5, .75): cols.append((Pa*(1-s_)+Pb*s_+unit(Na*(1-s_)+Nb*s_)*(lift+crown*4*s_*(1-s_))+(mid-(Pa+Pb)/2)*4*s_*(1-s_), None))
    for q in ang[::-1]: cols.append((Pb-d*(R_*(1-np.cos(q)))[:, None]+Nb*(lift-r+r*np.sin(q)), None))
    cols.append((Pb-Nb*below, None)); G = np.stack([c[0] for c in cols], 1); m_ = G.shape[1]; V = G.reshape(-1, 3); i, j = np.meshgrid(np.arange(n-1), np.arange(m_-1), indexing='ij'); i, j = i.ravel(), j.ravel(); q = i*m_+j; T = np.vstack([np.c_[q, q+1, q+m_], np.c_[q+1, q+m_+1, q+m_]])
    e1 = np.r_[0:m_]; cap = np.array([(0, k_+1, k_) for k_ in range(1, m_-1)]); T = np.vstack([T, cap, cap[:, ::-1]+(n-1)*m_]); nm = np.repeat(Nm, m_, 0); tr = V[T]; e = np.cross(tr[:, 1]-tr[:, 0], tr[:, 2]-tr[:, 0]); s_ = (e[:2*(n-1)*(m_-1)]*nm[T[:2*(n-1)*(m_-1), 0]]).sum(); return V, T if s_ > 0 else T[:, ::-1]
def put(mesh, mat, V, T, crease=35.): P, N, t = facet(V, T, crease); mesh.add(mat, P, N, t); return len(t)
def lathe(prof, n=96, axis=(0, 1, 0), at=(0, 0, 0), arc=None):
    """profile [(axial, radius)...] spun round an axis"""
    prof = np.asarray(prof, float); ax = unit(np.asarray(axis, float)); u = unit(np.cross(ax, [0, 0, 1.] if abs(ax[2]) < .9 else [1., 0, 0])); v = np.cross(ax, u); a = np.linspace(0, 2*np.pi, n, endpoint=False); m = len(prof); V = (np.asarray(at, float)+prof[None, :, :1]*ax+prof[None, :, 1:]*(np.cos(a)[:, None, None]*u+np.sin(a)[:, None, None]*v)).reshape(-1, 3); i, j = np.meshgrid(np.arange(n), np.arange(m-1), indexing='ij'); i, j = i.ravel(), j.ravel(); i2 = (i+1) % n; return V, np.vstack([np.c_[i*m+j, i2*m+j, i*m+j+1], np.c_[i*m+j+1, i2*m+j, i2*m+j+1]])
def save(mesh, f):
    import pickle; d = mesh.done() if isinstance(mesh, Mesh) else mesh; (WORK/f).write_bytes(pickle.dumps(d)); n = {k: len(a['T']) for k, a in d.items()}; print(f, 'triangles', sum(n.values()), n)
def corner_chart():
    """oblique view of the quarter panel's rear corner, rastered at 3 mm"""
    import pickle, hashlib; key = hashlib.md5((DATA/'body.npz').read_bytes()+(HERE/'cage.py').read_bytes()).hexdigest()[:10]; f = WORK/f'corner_{key}.pkl'
    if f.exists(): return Chart('corner', pickle.loads(f.read_bytes()))
    d = unit(np.array([.75, .55, .45])); e1 = unit(np.cross([0, 0, 1.], d)); e2 = np.cross(d, e1); c = V4[T4].mean(1); fn = np.cross(V4[T4[:, 1]]-V4[T4[:, 0]], V4[T4[:, 2]]-V4[T4[:, 0]]); m = (c[:, 0] > 2.80) & (c[:, 1] > .25) & (c[:, 2] > .50) & (fn@d > 0); T = T4[m]; A = np.stack([V4@e1, V4@e2], 1); q = A[T]; h = .003; lo = q.reshape(-1, 2).min(0)-h; hi = q.reshape(-1, 2).max(0)+h; n = ((hi-lo)/h).astype(int)+1; P = np.full((*n, 3), np.nan); Nn = P.copy(); Z = np.full(n, -1e9)
    for t, w in zip(T, q):
        a = np.floor((w.min(0)-lo)/h).astype(int); b = np.ceil((w.max(0)-lo)/h).astype(int)+1; i, j = np.meshgrid(np.arange(a[0], min(b[0], n[0])), np.arange(a[1], min(b[1], n[1])), indexing='ij'); p = np.c_[i.ravel(), j.ravel()]*h+lo; D = (w[1, 0]-w[0, 0])*(w[2, 1]-w[0, 1])-(w[2, 0]-w[0, 0])*(w[1, 1]-w[0, 1])
        if abs(D) < 1e-14: continue
        l1 = ((p[:, 0]-w[0, 0])*(w[2, 1]-w[0, 1])-(w[2, 0]-w[0, 0])*(p[:, 1]-w[0, 1]))/D; l2 = ((w[1, 0]-w[0, 0])*(p[:, 1]-w[0, 1])-(p[:, 0]-w[0, 0])*(w[1, 1]-w[0, 1]))/D; l0 = 1-l1-l2; g = (l0 > -1e-6) & (l1 > -1e-6) & (l2 > -1e-6)
        if not g.any(): continue
        L = np.c_[l0, l1, l2][g]; X = L@V4[t]; z = X@d; ii, jj = i.ravel()[g], j.ravel()[g]; k = z > Z[ii, jj]; Z[ii[k], jj[k]] = z[k]; P[ii[k], jj[k]] = X[k]; Nn[ii[k], jj[k]] = (L@N4[t])[k]
    o = dict(u0=lo[0], du=h, v0=lo[1], P=P.astype(np.float32), N=unit(Nn).astype(np.float32)); f.write_bytes(pickle.dumps(o)); return Chart('corner', o)
CH['corner'] = corner_chart()
def even(name, deg=(0, 2, 4), n=200, axis=1, cut=None):
    """refit a line that crosses the centre line as an even polynomial u(v), so that the two halves meet without a kink"""
    uv = uvl(name); a, b = uv[:, axis], uv[:, 1-axis]; m = np.ones(len(a), bool) if cut is None else a < cut; w = np.ones(m.sum())
    for _ in range(6): A = np.stack([a[m]**d for d in deg], 1); c = np.linalg.lstsq(A*w[:, None], b[m]*w, rcond=None)[0]; r = b[m]-A@c; w = 1/(1+(r/.0015)**2)
    q = np.linspace(0, a.max(), n); p = np.stack([q**d for d in deg], 1)@c; return (np.c_[p, q] if axis == 1 else np.c_[q, p]), np.sqrt(np.mean(r**2))*1000

def rows(line, offs, step=.012, ch=None, trim=0.):
    """points in rows parallel to a line (chart coordinates), so that triangles follow a crease"""
    c = CH[ch or line.ch]; n = max(int(len(line.X)/(step*1000)), 2); k = np.linspace(trim*1000, len(line.X)-1-trim*1000, n).astype(int); o = []
    for q in offs: X = line.X[k]+line.B[k]*q; w = c.inv(X); e = np.linalg.norm(c.pos(w)-X, axis=1); o.append(w[np.isfinite(e) & (e < .0015)])
    return np.vstack(o)
def shift(ch, uv, side, d):
    """move a chart polyline sideways by d metres (scalar or per point) towards the positive side of the line through it"""
    c = CH[ch]; P, N = c.pos(uv), c.nrm(uv); t = unit(np.gradient(P, axis=0)); B_ = np.cross(N, t); s_ = np.sign(((snap(side)-P)*B_)[np.linalg.norm(P-snap(side), axis=1).argmin()].sum()); return c.inv(P+B_*s_*(np.asarray(d)*np.ones(len(P)))[:, None])
def cutuv(ch, uv, f):
    """keep the part of a polyline where f(P) > 0 (first to last such point)"""
    c = CH[ch]; q = along(uv, step=.002); g = np.where(f(c.pos(q)) > 0)[0]; return q[g[0]:g[-1]+1]
def relief(mesh, reg, f, h, mat, ang=4., maxd=.007, grid=.006, crease=60, level=0., minarea=2e-5, uvs=None, split=None, smooth=False, dirn=None):
    """patch of the body pushed in or out by h(P); normals are taken from the result. split(P)->True sends those triangles to a second material (mat, mat2)"""
    c = reg.c; n_ = 0
    for poly in reg.polys(f, level, minarea):
        x0, y0, x1, y1 = poly.bounds; a, b = np.meshgrid(np.arange(x0, x1, grid), np.arange(y0, y1, grid), indexing='ij'); ex = np.c_[a.ravel()+(np.arange(a.size) % 2)*grid*.3, b.ravel()]; uv, T, L, miss = tessellate2(c, poly, 90., maxd=maxd, extra=ex); P, N = c.pos(uv), c.nrm(uv); V = P+(N if dirn is None else dirn)*h(P)[:, None]; hd = hand(c, uv[::max(1, len(uv)//200)]); T = T if hd > 0 else T[:, ::-1]
        if smooth:   # exact normals of the displaced surface
            e = .0012; D = lambda q: (lambda A, B: A+B*h(A)[:, None])(c.pos(q), c.nrm(q) if dirn is None else dirn); g = np.cross(D(uv+[e, 0])-D(uv-[e, 0]), D(uv+[0, e])-D(uv-[0, e])); g = unit(g*np.sign((g*N).sum(1))[:, None]); T, _ = flips(uv, T, g, V); mesh.add(mat, V, g, T, uv); n_ += len(T)
        elif split is None: n_ += put(mesh, mat, V, T, crease)
        else:
            s_ = split(P[T].mean(1)); 
            for m_, g in ((mat[0], ~s_), (mat[1], s_)):
                if g.any(): n_ += put(mesh, m_, V, T[g], crease)
    return n_
def emboss(poly, H, R, step=.0015, base=.001, levels=6, frame=None, crease=50):
    """domed flat shape (metres, 2D). frame = (origin, ex, ey) or a function 2D -> (P, N)"""
    a = np.linspace(0, np.pi/2, levels); ins = R*(1-np.cos(a)); hs = H*np.sin(a); pts, hh = [], []
    for d, z in zip(ins, hs):
        g = poly.buffer(-d, quad_segs=4) if d > 0 else poly
        for q in (g.geoms if hasattr(g, 'geoms') else [g]):
            if q.is_empty: continue
            for r in [q.exterior]+list(q.interiors): L = r.length; n = max(int(L/step), 6); s_ = np.linspace(0, L, n, endpoint=False); e = np.array([r.interpolate(t).coords[0] for t in s_]); pts.append(e); hh.append(np.full(n, z))
    n0 = sum(len(p) for p, z in zip(pts, hh) if z[0] == 0); P = np.vstack(pts); Z = np.hstack(hh); _, k = np.unique(np.round(P*2e5), axis=0, return_index=True); k = np.sort(k); P, Z = P[k], Z[k]; T = Delaunay(P).simplices.astype(int); g = shapely.contains(poly.buffer(step*.02), shapely.points(P[T].mean(1))); T = T[g]; e1, e2 = P[T[:, 1]]-P[T[:, 0]], P[T[:, 2]]-P[T[:, 0]]; a2 = e1[:, 0]*e2[:, 1]-e1[:, 1]*e2[:, 0]; T = T[np.abs(a2) > 1e-12]; a2 = a2[np.abs(a2) > 1e-12]; T = np.where(a2[:, None] < 0, T[:, ::-1], T)
    V = [P]; ZZ = [Z]; TT = [T]; off = len(P)      # skirt down to the surface
    for q in (poly.geoms if hasattr(poly, 'geoms') else [poly]):
        for i, r in enumerate([q.exterior]+list(q.interiors)):
            L = r.length; n = max(int(L/step), 6); e = np.array([r.interpolate(t).coords[0] for t in np.linspace(0, L, n, endpoint=False)]); ar = np.sum(e[:, 0]*np.roll(e[:, 1], -1)-np.roll(e[:, 0], -1)*e[:, 1]); e = e if (ar > 0) == (i == 0) else e[::-1]; V += [e, e]; ZZ += [np.zeros(n), np.full(n, -base)]; k = np.arange(n); j = (k+1) % n; TT.append(np.vstack([np.c_[k+n, j, k], np.c_[k+n, j+n, j]])+off); off += 2*n
    V, Z, T = np.vstack(V), np.hstack(ZZ), np.vstack(TT); X, N = frame(V) if callable(frame) else (frame[0]+V[:, :1]*frame[1]+V[:, 1:]*frame[2], np.broadcast_to(np.cross(frame[1], frame[2]), (len(V), 3))); return X+N*Z[:, None], T
def superellipse(a, b, e=2.3, n=160): t = np.linspace(0, 2*np.pi, n, endpoint=False); return np.c_[a*np.sign(np.cos(t))*np.abs(np.cos(t))**(2/e), b*np.sign(np.sin(t))*np.abs(np.sin(t))**(2/e)]
def mazda(w=.082, hgt=.070):
    """the winged-M emblem, as traced from the nose badge"""
    k = np.array([w/2/127, hgt/2/103]); s_ = lambda p: spline(p, 0, 60); F = lambda p: (np.array(p, float)-[223, 147])*k*[1, -1]
    up = np.vstack([s_(F([(150, 92), (172, 72), (223, 62), (274, 72), (296, 92)])), s_(F([(296, 92), (268, 106), (242, 126), (223, 156)]))[1:], s_(F([(223, 156), (204, 126), (178, 106), (150, 92)]))[1:-1]])
    lo = np.vstack([s_(F([(140, 136), (168, 133), (196, 148), (223, 186)])), s_(F([(223, 186), (250, 148), (278, 133), (306, 136)]))[1:], s_(F([(306, 136), (305, 172), (286, 206), (223, 216), (160, 206), (141, 172), (140, 136)]))[1:-1]]); return shapely.Polygon(superellipse(w/2, hgt/2, 2.25), [up, lo]).buffer(0)
def tri2(v1, p1, v2, p2):
    """3D point seen at image pixels p1 and p2 -> point, miss distance (mm)"""
    O1, D1 = rays(v1, [p1]); O2, D2 = rays(v2, [p2]); d1, d2 = D1[0], D2[0]; w = O1-O2; a, b, c, d, e = d1@d1, d1@d2, d2@d2, d1@w, d2@w; q = a*c-b*b; s_, t = (b*e-c*d)/q, (a*e-b*d)/q; A, B_ = O1+s_*d1, O2+t*d2; return (A+B_)/2, np.linalg.norm(A-B_)*1000
def box(c, half, R=np.eye(3), r=.003):
    """box with bevelled edges; R columns = its axes"""
    import itertools; half = np.asarray(half, float); r = min(r, half.min()*.9); V = []
    for s_ in itertools.product((-1, 1), repeat=3):
        for k in range(3): d = np.array(s_, float)*half; q = d-np.array(s_)*r; q[k] = d[k]; V.append(q)
    from scipy.spatial import ConvexHull; V = np.array(V); h = ConvexHull(V); T = h.simplices.copy(); n = h.equations[:, :3]; a = np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]); T = np.where(((a*n).sum(1) < 0)[:, None], T[:, ::-1], T); return np.asarray(c)+V@np.asarray(R).T, T
