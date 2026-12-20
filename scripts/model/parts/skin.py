"""The fitted body surface: dense mesh, photo -> surface projection, and unrolled charts used to cut panels."""
import sys
from views import *; import cage, pickle, hashlib
from scipy.spatial import cKDTree
from scipy.ndimage import map_coordinates
def unit(a): return a/np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
def dense(level, f='body.npz'):
    P0, Q, G, cl, A, M, sgn, Qf = cage.limit_matrix(level); P = np.load(DATA/f)['P']; V = A@(M@P*np.c_[np.ones(len(sgn)), sgn, np.ones(len(sgn))]); N = cage.normals(V, Qf); return V, N, Qf
def _load():
    key = hashlib.md5((DATA/'body.npz').read_bytes()+(HERE/'cage.py').read_bytes()).hexdigest()[:10]; f = WORK/f'cache_{key}.pkl'
    if f.exists(): return pickle.loads(f.read_bytes())
    V, N, Q = dense(4); h = V[Q][:, :, 1].mean(1) > 0; Q = Q[h]; u, inv = np.unique(Q, return_inverse=True); Q = inv.reshape(Q.shape); V, N = V[u], N[u]   # right half
    c = np.abs(V[:, 1]) < 1e-6; V[c, 1] = 0; N[c, 1] = 0; N = unit(N); T = np.vstack([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
    d = dict(V=V, N=N, T=T); d['charts'] = {k: _table(V, N, T, k) for k in SPEC}; f.write_bytes(pickle.dumps(d)); return d
# name: (slicing axis, first, last, step, end used as arclength zero, length kept)
SPEC = {'girth': ('x', -.70, 3.22, .004, 'top', 2.2), 'front': ('z', .208, .80, .003, 'front', 2.4), 'rear': ('z', .208, 1.06, .003, 'rear', 2.4), 'long': ('y', 0., .76, .004, 'roof', 2.6)}
DV = .003
def slices(V, N, T, ax, vals):
    """ordered polylines (points, normals) of the half mesh cut by planes ax = val"""
    i = 'xyz'.index(ax); W = V[T][:, :, i]; lo, hi = W.min(1), W.max(1); out = []
    for c in vals:
        c = c+1.37e-7; m = np.where((lo < c) & (hi > c))[0]; t = T[m]; s_ = V[t][:, :, i] > c; pts, seg = {}, []
        for tri, sg in zip(t, s_):
            e = []
            for a, b in ((0, 1), (1, 2), (2, 0)):
                if sg[a] != sg[b]: k = (min(tri[a], tri[b]), max(tri[a], tri[b])); e.append(k); pts[k] = None
            seg.append(e)
        if not seg: out.append(None); continue
        keys = np.array(list(pts)); pa, pb = V[keys[:, 0]], V[keys[:, 1]]; w = (c-pa[:, i])/(pb[:, i]-pa[:, i]); X = pa+w[:, None]*(pb-pa); Nn = unit(N[keys[:, 0]]*(1-w[:, None])+N[keys[:, 1]]*w[:, None]); idx = {tuple(k): j for j, k in enumerate(keys.tolist())}; adj = {}
        for a, b in seg: a, b = idx[tuple(map(int, a))], idx[tuple(map(int, b))]; adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
        best = []; left = set(adj)
        while left:
            st = next((q for q in left if len(adj[q]) == 1), None)
            if st is None: st = next(iter(left))
            ch = [st]; left.discard(st)
            while True:
                nx = [q for q in adj[ch[-1]] if q in left]
                if not nx: break
                ch.append(nx[0]); left.discard(nx[0])
            if len(ch) > len(best): best = ch
        out.append((X[best], Nn[best]))
    return out
def _table(V, N, T, name):
    ax, a, b, du, zero, L = SPEC[name]; us = np.arange(a, b+1e-9, du); S = slices(V, N, T, ax, us); nv = int(L/DV)+1; two = zero == 'roof'; vs = (np.arange(nv)-(nv//2 if two else 0))*DV
    if two: vs = np.arange(int(-3.0/DV), int(3.0/DV)+1)*DV
    P = np.full((len(us), len(vs), 3), np.nan); Nn = P.copy()
    for i, s_ in enumerate(S):
        if s_ is None: continue
        X, M = s_
        if zero == 'top' and X[0, 1] > X[-1, 1]: X, M = X[::-1], M[::-1]
        if zero == 'front' and X[0, 0] > X[-1, 0]: X, M = X[::-1], M[::-1]
        if zero == 'rear' and X[0, 0] < X[-1, 0]: X, M = X[::-1], M[::-1]
        if zero == 'roof' and X[0, 0] > X[-1, 0]: X, M = X[::-1], M[::-1]
        l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=1))]; keep = np.r_[True, np.diff(l) > 1e-9]; X, M, l = X[keep], M[keep], l[keep]
        if two:
            cr = np.where((X[:-1, 0] < 1.5) & (X[1:, 0] >= 1.5))[0]+1
            if not len(cr): continue
            j = cr[X[cr, 2].argmax()]; w = (1.5-X[j-1, 0])/(X[j, 0]-X[j-1, 0]); l = l-(l[j-1]+w*(l[j]-l[j-1]))
        for k in range(3): P[i, :, k] = np.interp(vs, l, X[:, k], np.nan, np.nan); Nn[i, :, k] = np.interp(vs, l, M[:, k], np.nan, np.nan)
    if ax == 'y': P[0, :, 1] = 0; Nn[0, :, 1] = 0
    return dict(u0=us[0], du=du, v0=vs[0], P=P.astype(np.float32), N=unit(Nn).astype(np.float32))
class Chart:
    def __init__(self, name, d):
        self.name = name; self.u0, self.du, self.v0 = d['u0'], d['du'], d['v0']; self.P, self.N = d['P'].astype(float), d['N'].astype(float); self.shape = self.P.shape[:2]; self.ok = np.isfinite(self.P[..., 0]); self._t = None
    def grid(self): return self.u0+np.arange(self.shape[0])*self.du, self.v0+np.arange(self.shape[1])*DV
    def _s(self, A, uv):
        uv = np.atleast_2d(uv); c = [(uv[:, 0]-self.u0)/self.du, (uv[:, 1]-self.v0)/DV]; c = [np.clip(c[0], 0, self.shape[0]-1.0001), np.clip(c[1], 0, self.shape[1]-1.0001)]; i, j = c[0].astype(int), c[1].astype(int); a, b = (c[0]-i)[:, None], (c[1]-j)[:, None]
        return A[i, j]*(1-a)*(1-b)+A[i+1, j]*a*(1-b)+A[i, j+1]*(1-a)*b+A[i+1, j+1]*a*b
    def pos(self, uv): return self._s(self.P, uv)
    def nrm(self, uv): return unit(self._s(self.N, uv))
    def inv(self, X):
        """3D points near the surface -> (u, v)"""
        if self._t is None: ii, jj = np.where(self.ok); ii, jj = ii[::3], jj[::3]; self._ij = np.c_[ii, jj]; self._t = cKDTree(self.P[ii, jj])
        X = np.atleast_2d(X); _, k = self._t.query(X); uv = np.c_[self.u0+self._ij[k, 0]*self.du, self.v0+self._ij[k, 1]*DV].astype(float); e = .004
        for _ in range(6):
            p = self.pos(uv); du = (self.pos(uv+[e, 0])-self.pos(uv-[e, 0]))/(2*e); dv = (self.pos(uv+[0, e])-self.pos(uv-[0, e]))/(2*e); r = X-p; a, b, c = (du*du).sum(1), (du*dv).sum(1), (dv*dv).sum(1); g, h = (du*r).sum(1), (dv*r).sum(1); D = np.maximum(a*c-b*b, 1e-9); st = np.c_[(c*g-b*h)/D, (a*h-b*g)/D]; st = np.where(np.isfinite(st), np.clip(st, -.02, .02), 0); uv = uv+st
        return uv
_D = _load(); V4, N4, T4 = _D['V'], _D['N'], _D['T']; CH = {k: Chart(k, d) for k, d in _D['charts'].items()}
def hit(v, pts, raw=False, chunk=24):
    """where the pixels traced in view v (crop pixels, or image pixels if raw) meet the body; works on the right half (use the L views for the left side)"""
    O, D = rays(v, np.asarray(pts, float) if raw else crop2img(v, pts)); A, E1, E2 = V4[T4[:, 0]], V4[T4[:, 1]]-V4[T4[:, 0]], V4[T4[:, 2]]-V4[T4[:, 0]]; out = np.full((len(D), 3), np.nan)
    for i, d in enumerate(D):
        h = np.cross(d, E2); a = (E1*h).sum(1); ok = np.abs(a) > 1e-12; f = np.where(ok, 1/np.where(ok, a, 1), 0); s_ = O-A; u = f*(s_*h).sum(1); q = np.cross(s_, E1); w = f*(q@d); t = f*(E2*q).sum(1); m = ok & (u >= -1e-5) & (w >= -1e-5) & (u+w <= 1.00001) & (t > .05) & (a > 0)
        if m.any(): out[i] = O+t[m].min()*d
    return out
if __name__ == '__main__':
    print('half mesh', V4.shape, T4.shape)
    for k, c in CH.items():
        g = c.ok; e = np.linalg.norm(np.diff(c.P, axis=0), axis=2)/c.du; w = np.linalg.norm(np.diff(c.P, axis=1), axis=2)/DV; print(f'{k:6s} table {c.shape} filled {g.mean():.2f} | stretch u 5-95% {np.nanpercentile(e, [5, 50, 95]).round(2)} v {np.nanpercentile(w, [5, 50, 95]).round(3)}')
    X = V4[(V4[:, 0] > .3) & (V4[:, 0] < 2.2) & (V4[:, 2] > .3)][::500]; c = CH['girth']; uv = c.inv(X); print('inverse round trip mm', (np.linalg.norm(c.pos(uv)-X, axis=1)*1000).max().round(3))
    b = np.load(DATA/'body.npz'); p = b['c_gapFDr'][10:80:10]; u = pj('p6633', p); print('photo->surface along the door gap, mm from the fitted line', (np.linalg.norm(hit('p6633', u, raw=True)-p, axis=1)*1000).round(1))
