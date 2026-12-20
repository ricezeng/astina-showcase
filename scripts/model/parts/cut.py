"""Cut panels out of the body surface. A panel = region where every chosen line's signed distance is positive."""
import sys
from skin import *; import contourpy, shapely
from shapely.geometry import Polygon
from scipy.spatial import Delaunay
from scipy.interpolate import splprep, splev
BODY = np.load(DATA/'body.npz'); CURV = np.load(DATA/'curves.npz')
def C(name): return BODY['c_'+name] if 'c_'+name in BODY.files else CURV[name]
def along(X, n=None, step=None):
    X = np.asarray(X, float); l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=1))]; n = n or max(int(l[-1]/step)+1, 2); q = np.linspace(0, l[-1], n); return np.c_[tuple(np.interp(q, l, X[:, k]) for k in range(X.shape[1]))]
def spline(X, s=0., n=200, closed=False):
    """smooth curve through points; s = allowed rms wander in mm"""
    X = np.asarray(X, float); X = X[np.r_[True, np.linalg.norm(np.diff(X, axis=0), axis=1) > 1e-7]]; X = np.vstack([X, X[:1]]) if closed else X; w = 1000/max(s, 1e-3); tck, _ = splprep(X.T, w=np.full(len(X), w), s=len(X) if s > 0 else 0, k=min(3, len(X)-1), per=closed); return np.array(splev(np.linspace(0, 1, n), tck)).T
class Line:
    """a line lying on the body. Positive side = left of travel seen from outside. ext = straight extensions (m) at start and end"""
    def __init__(self, ch, X=None, uv=None, ext=(0, 0), closed=False, _raw=None):
        if _raw: self.X, self.B, self.T, self.ch, self.uv, self.closed, self.tree = _raw; return
        self.ch, self.closed = ch, closed; c = CH[ch]; uv = c.inv(X) if uv is None else np.asarray(uv, float); uv = along(uv, step=.003)
        if closed: uv = np.vstack([uv, uv[:1]]) if np.linalg.norm(uv[0]-uv[-1]) > 1e-6 else uv
        if not closed:
            k = min(8, len(uv)-1)
            if ext[0]: d = uv[0]-uv[k]; d = d/np.linalg.norm(d); uv = np.vstack([uv[0]+d*np.linspace(ext[0], .003, max(int(ext[0]/.003), 2))[:, None], uv])
            if ext[1]: d = uv[-1]-uv[-1-k]; d = d/np.linalg.norm(d); uv = np.vstack([uv, uv[-1]+d*np.linspace(.003, ext[1], max(int(ext[1]/.003), 2))[:, None]])
        P = c.pos(uv); g = np.isfinite(P[:, 0]); uv, P = uv[g], P[g]; l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; kp = np.r_[True, np.diff(l) > 1e-7]; uv, P, l = uv[kp], P[kp], l[kp]; q = np.linspace(0, l[-1], int(l[-1]/.001)+2); f = lambda A: np.c_[tuple(np.interp(q, l, A[:, k]) for k in range(A.shape[1]))]
        self.X, self.uv = f(P), f(uv); N = c.nrm(self.uv); w = 3; X_ = np.vstack([self.X[-1-w:-1], self.X, self.X[1:1+w]]) if closed else np.vstack([self.X[:1]-(self.X[1]-self.X[0])*np.arange(w, 0, -1)[:, None], self.X, self.X[-1:]+(self.X[-1]-self.X[-2])*np.arange(1, w+1)[:, None]]); self.T = unit(X_[2*w:]-X_[:-2*w]); self.B = unit(np.cross(N, self.T)); self.tree = cKDTree(self.X)
    def __neg__(self): return Line(None, _raw=(self.X, -self.B, self.T, self.ch, self.uv, self.closed, self.tree))
    def d(self, P):
        r, k = self.tree.query(P); s_ = ((P-self.X[k])*self.B[k]).sum(-1); return np.where(s_ >= 0, r, -r)
def rmin(*a, r=0.):
    """intersection of regions with corners rounded to radius r"""
    o = a[0]
    for b in a[1:]: o = np.minimum(o, b) if r <= 0 else -(np.minimum(-r, np.maximum(-o, -b))+np.hypot(np.maximum(r-o, 0), np.maximum(r-b, 0)))
    return o
def rmax(*a, r=0.): return -rmin(*[-x for x in a], r=r)
class Region:
    """evaluates f(P) on part of a chart and returns polygons in chart coordinates"""
    def __init__(self, ch, urange, vrange, step=1):
        c = CH[ch]; u, v = c.grid(); i = np.where((u >= urange[0]-1e-9) & (u <= urange[1]+1e-9))[0][::step]; j = np.where((v >= vrange[0]-1e-9) & (v <= vrange[1]+1e-9))[0][::step]; self.c, self.ch, self.u, self.v = c, ch, u[i], v[j]; self.P = c.P[np.ix_(i, j)]; self.ok = np.isfinite(self.P[..., 0])
    def polys(self, f, level, minarea=2e-4):
        F_ = np.full(self.ok.shape, -1.); F_[self.ok] = f(self.P[self.ok]); g = contourpy.contour_generator(self.v, self.u, F_, name='serial', fill_type='OuterOffset'); pts, off = g.filled(level, 1e9); out = []
        for p, o in zip(pts, off):
            p = p[:, ::-1]; R_ = [p[a:b] for a, b in zip(o[:-1], o[1:])]; q = Polygon(R_[0], [r for r in R_[1:] if len(r) > 3]).buffer(0)
            for g_ in (q.geoms if hasattr(q, 'geoms') else [q]):
                if g_.area > minarea: out.append(g_)
        return out
class Mesh:
    """grows lists of vertices / normals / triangles per material"""
    def __init__(self): self.m = {}
    def add(self, mat, V, N, T, uv=None):
        a = self.m.setdefault(mat, dict(V=[], N=[], T=[], U=[], n=0)); a['T'].append(np.asarray(T, int).reshape(-1, 3)+a['n']); a['V'].append(np.asarray(V, float)); a['N'].append(np.asarray(N, float)); a['U'].append(np.zeros((len(V), 2)) if uv is None else np.asarray(uv, float)); a['n'] += len(V)
    def merge(self, o, mirror=False, remap=None):
        for k, a in o.items(): self.add((remap or {}).get(k, k), a['V']*(MIR if mirror else 1), a['N']*(MIR if mirror else 1), a['T'][:, ::-1] if mirror else a['T'], a['U'])
        return self
    def done(self): return {k: dict(V=np.vstack(a['V']), N=np.vstack(a['N']), T=np.vstack(a['T']), U=np.vstack(a['U'])) for k, a in self.m.items()}
    def both(self): d = self.done(); return Mesh().merge(d).merge(d, True).done()
def hand(c, uv):
    e = .002; a = np.cross(c.pos(uv+[e, 0])-c.pos(uv-[e, 0]), c.pos(uv+[0, e])-c.pos(uv-[0, e])); return np.sign(np.nanmedian((a*c.nrm(uv)).sum(1)))
def ring(poly_ring, tol, maxd):
    p = np.asarray(shapely.LineString(poly_ring).simplify(tol).coords)[:-1]; o = []
    for a, b in zip(p, np.roll(p, -1, axis=0)): n = max(int(np.ceil(np.linalg.norm(b-a)/maxd)), 1); o.append(a+(b-a)*(np.arange(n)/n)[:, None])
    return np.vstack(o)
def interior(c, poly, ang=5., big=.096, small=.006):
    """graded points: dense only where the surface curves"""
    x0, y0, x1, y1 = poly.bounds; cells = [(x0+i*big, y0+j*big, big) for i in range(int((x1-x0)/big)+1) for j in range(int((y1-y0)/big)+1)]; out = {}
    cells = np.array(cells)
    while len(cells):
        o, h = cells[:, :2], cells[:, 2]; g = np.array([(a, b) for a in (0, .5, 1) for b in (0, .5, 1)]); uv = (o[:, None]+g[None]*h[:, None, None]); n = c.nrm(uv.reshape(-1, 2)).reshape(len(o), 9, 3); n = np.where(np.isfinite(n), n, 0); m = unit(n.mean(1)); dev = np.degrees(np.arccos(np.clip((n*m[:, None]).sum(2), -1, 1))).max(1); box_ = shapely.box(o[:, 0], o[:, 1], o[:, 0]+h, o[:, 1]+h); tch = shapely.intersects(poly, box_); sp = tch & (dev > ang/2) & (h > small*1.01)
        fin = tch & ~sp
        for (a, b), k in zip(o[fin], h[fin]): out[(round((a+k/2)*1e5), round((b+k/2)*1e5))] = k
        q = cells[sp]; cells = np.vstack([np.c_[q[:, 0]+a*q[:, 2]/2, q[:, 1]+b*q[:, 2]/2, q[:, 2]/2] for a in (0, 1) for b in (0, 1)]) if len(q) else np.zeros((0, 3))
    p = np.array(list(out), float)/1e5; h = np.array(list(out.values())); g = shapely.points(p); ok = shapely.contains(poly, g) & (shapely.distance(poly.boundary, g) > .35*h); return p[ok]
def tessellate(c, poly, ang=5., tol=1.2e-4, maxd=.022, seam=None):
    """-> uv points, triangles, loops (index lists)"""
    rs = [ring(r.coords, tol, maxd) for r in [poly.exterior]+list(poly.interiors)]; ins = interior(c, poly, ang)
    for _ in range(6):
        n = np.cumsum([0]+[len(r) for r in rs]); B_ = np.vstack(rs); p = np.vstack([B_, ins]) if len(ins) else B_; t = Delaunay(p, qhull_options='QJ Qbb Qc').simplices if False else Delaunay(p).simplices; E = set(map(tuple, np.sort(np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1).tolist())); miss = False; new = []
        for r, a in zip(rs, n[:-1]):
            k = len(r); o = []
            for i in range(k):
                o.append(r[i]); j = (i+1) % k
                if (min(a+i, a+j), max(a+i, a+j)) not in E: o.append((r[i]+r[j])/2); miss = True
            new.append(np.array(o))
        if not miss: break
        rs = new; bd = shapely.MultiLineString([np.vstack([r, r[:1]]) for r in rs]); 
    q = p[t]; a2 = np.cross(q[:, 1]-q[:, 0], q[:, 2]-q[:, 0]); t = np.where(a2[:, None] < 0, t[:, ::-1], t); ok = (np.abs(a2) > 1e-11) & shapely.contains(poly.buffer(1e-7), shapely.points(q.mean(1))); t = t[ok]; used = np.zeros(len(p), bool); used[t] = True
    return p, t, [np.arange(a, b) for a, b in zip(n[:-1], n[1:])], miss
def panel(mesh, reg, f, gap=.004, r=.0016, depth=.012, mat='paint', gapmat='gap', ang=5., seam=None, lift=0., maxd=.022, flange=True, minarea=2e-4, detail=None, lip=None):
    """cut f > gap/2 out of the chart region and give it rounded, returned edges. seam(uv) -> True for points on the centre line (no edge there)"""
    c = reg.c; info = []
    for poly in reg.polys(f, gap/2+r, minarea):
        uv, T, loops, miss = tessellate(c, poly, ang, maxd=maxd); P, N = c.pos(uv), c.nrm(uv)
        if seam is not None: s_ = seam(uv); P[s_, 1] = 0; N[s_, 1] = 0; N = unit(N)
        if lift: P = P+N*lift
        if detail: P, N = detail(P, N)
        h_ = hand(c, uv[::max(1, len(uv)//200)]); Tn = T if h_ > 0 else T[:, ::-1]; mesh.add(mat, P, N, Tn); ne = 0
        if flange:
            for L in loops:
                a = uv[L]; ar = np.sum(a[:, 0]*np.roll(a[:, 1], -1)-np.roll(a[:, 0], -1)*a[:, 1])/2; outer = L[0] == 0; ccw = (ar > 0) == (h_ > 0); ccw = ccw if outer else not ccw   # travel with the panel on the left
                I = L if (ccw if outer else not ccw) else L[::-1]
                if not outer: # holes: panel must also be on the left, i.e. clockwise seen from outside
                    ar_ = (ar > 0) == (h_ > 0); I = L[::-1] if ar_ else L
                p, n_ = P[I], N[I]; sm = seam(uv[I]) if seam is not None else np.zeros(len(I), bool); t = unit(np.roll(p, -1, 0)-np.roll(p, 1, 0))
                if sm.any():   # at the centre line the edge runs straight across
                    k = np.where(sm)[0]
                    for q_ in k:
                        if not sm[(q_+1) % len(I)]: t[q_] = unit((p[(q_+1) % len(I)]-p[q_])*[1, 1, 1]); 
                        elif not sm[q_-1]: t[q_] = unit(p[q_]-p[q_-1])
                o = unit(np.cross(t, n_))
                if sm.any(): o[sm, 1] = 0; o = unit(o)
                rings = [(p+o*r*np.sin(th)-n_*r*(1-np.cos(th)), np.cos(th)*n_+np.sin(th)*o) for th in (0, np.pi/4, np.pi/2)]; k = len(I); i = np.arange(k); j = (i+1) % k; g = ~(sm[i] & sm[j])
                def strip(A, B_, m_, NA, NB): v = np.vstack([A, B_]); mesh.add(m_, v, np.vstack([NA, NB]), np.vstack([np.c_[i, i+k, j], np.c_[j, i+k, j+k]])[np.r_[g, g]][:, ::1])
                for (a_, na), (b_, nb) in zip(rings[:-1], rings[1:]): strip(a_, b_, mat, na, nb)
                a_ = rings[-1][0]; b_ = a_-n_*(depth-r); strip(a_, b_, gapmat, o, o); e_ = b_+o*(gap+.003 if lip is None else lip); strip(b_, e_, gapmat, n_, n_); ne += k
        info.append((len(T), ne, miss))
    return info
