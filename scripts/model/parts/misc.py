"""Mirrors, washer jets, mud flap -> misc.pkl (right half) ; wipers, fuel door -> miscc.pkl (whole)"""
import sys, time
from shell import *; import mirfit as MF
from shapely.geometry import Polygon
lg = CH['long']; se = lambda a, b, e=4., n=24: (lambda q: np.vstack([q, q[:1]]))(superellipse(a, b, e, n))
def grid(G, closed=True, cen=None):
    n, m = G.shape[:2]; i, j = np.meshgrid(np.arange(n-1), np.arange(m if closed else m-1), indexing='ij'); i, j = i.ravel(), j.ravel(); j2 = (j+1) % m; V = G.reshape(-1, 3); T = np.vstack([np.c_[i*m+j, i*m+j2, (i+1)*m+j], np.c_[i*m+j2, (i+1)*m+j2, (i+1)*m+j]]); c0 = G.mean(1) if cen is None else np.asarray(cen, float).reshape(-1, 3); return V, orient(V, T, lambda c: c-c0[cKDTree(c0).query(c)[1]])
def fan(ring, out):
    V = np.vstack([ring.mean(0), ring]); n = len(ring); T = np.array([(0, 1+k, 1+(k+1) % n) for k in range(n)]); return V, orient(V, T, lambda c: np.broadcast_to(np.asarray(out, float), c.shape))
def bar(M, mat, P, N, w, h, n=36, e=4., s=0., crease=45, m=20):
    """rounded bar along a curve; w, h (full width / height) and N given at the points P"""
    P = np.asarray(P, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; X = spline(P, s, n) if len(P) > 2 else P[0]+(P[1]-P[0])*np.linspace(0, 1, n)[:, None]; l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=1))]; l *= L[-1]/l[-1]; f = lambda a: np.interp(l, L, np.broadcast_to(a, len(P))); N = np.broadcast_to(np.asarray(N, float), P.shape); Nn = unit(np.stack([f(N[:, k]) for k in range(3)], 1)); V, T = sweep(X, Nn, se(.5, .5, e, m), w=f(w), hgt=f(h)); put(M, mat, V, orient(V, T, lambda c: c-X[cKDTree(X).query(c)[1]]), crease); return X
def onglass(a, b, n=26, off=lambda P: 0.):
    q = np.asarray(a, float)+(np.asarray(b, float)-a)*np.linspace(0, 1, n)[:, None]; s_ = np.sign(q[:, 1]+1e-9); uv = lg.inv(q*np.c_[np.ones(n), s_, np.ones(n)]); P, N = lg.pos(uv), lg.nrm(uv); k = np.c_[np.ones(n), s_, np.ones(n)]; from scipy.ndimage import gaussian_filter1d; P = P+N*np.broadcast_to(off(P), n)[:, None]; P, N = P*k, N*k; N = unit(gaussian_filter1d(N, 2, axis=0, mode='nearest')); return P, N
def wiper(M, piv, elb, cov, b0, b1, bend=None, off=lambda P: 0., width=.017, up=(0, 0, 1.), stem=.028):
    P, N = onglass(b0, b1, off=off); n = len(P); tp = np.interp(np.linspace(0, 1, n), [0, .03, .97, 1], [.75, 1, 1, .75])
    put(M, 'rubber', *(lambda V, T: (V, orient(V, T, lambda c: c-(P+N*.004)[cKDTree(P).query(c)[1]])))(*sweep(P, N, [(-.0012, .0004), (.0012, .0004), (.0030, .0075), (-.0030, .0075), (-.0012, .0004)])), 40)
    put(M, 'black', *(lambda V, T: (V, orient(V, T, lambda c: c-(P+N*.010)[cKDTree(P).query(c)[1]])))(*sweep(P, N, np.array([(-.5, .0070), (.5, .0070), (.5, .0100), (.36, .0135), (.10, .0150), (-.10, .0150), (-.36, .0135), (-.5, .0100), (-.5, .0070)])*[width, 1], w=tp)), 35)
    k = np.linalg.norm(P-np.asarray(cov), axis=1).argmin(); k = min(max(k, 2), n-3); C = P[k]+N[k]*.019; d = unit(P[k+1]-P[k-1]); R = np.c_[d, np.cross(N[k], d), N[k]]; s_ = se(.030, .0125, 2.6, 28)[:-1]; G = np.stack([C+np.c_[s_*q, np.full(28, z)]@R.T for q, z in ((.90, -.011), (1., -.006), (1., .002), (.90, .006), (.62, .0085), (.02, .0092))]); V, T = grid(G, cen=C); put(M, 'blackgloss', V, T, 40)
    piv, elb = np.asarray(piv, float), np.asarray(elb, float); up = unit(np.asarray(up, float)); mids = [elb]+([np.asarray(bend, float)] if bend is not None else []); path = np.vstack([piv+up*.002, *mids, C+N[k]*.001]); m = len(path)
    e1 = elb+(piv-elb)*.12; bar(M, 'black', [piv+up*.001, (piv+elb)/2+up*.002, elb], up, [.026, .022, .019], [.015, .014, .011], n=12); bar(M, 'black', np.vstack([e1, *mids, C]), np.vstack([np.tile(up, (len(mids)+1, 1)), N[k]]), np.linspace(.019, .009, len(mids)+2), np.linspace(.0105, .0045, len(mids)+2), n=40)
    put(M, 'black', *lathe([(-stem, .0150), (.006, .0150), (.010, .0138), (.0125, .0105), (.0135, 1e-5)], 28, up, piv), 40)
if __name__ == '__main__':
    M, C_ = Mesh(), Mesh()
    # ---- mirror (right) ----
    p = np.load(DATA/'mirror.npy'); G = MF.shell(p, 15, 96, 2.4); O = G[0]; nr = unit(np.array([1., -np.tan(p[1]), 0])); c0 = O.mean(0); cen = np.array([[p[0]-p[8]*.4, p[2], p[4]]]); V, T = grid(G, cen=cen); put(M, 'paint', V, T, 60)
    ins = lambda d, x: c0+(O-c0)*(1-d/np.linalg.norm(O-c0, axis=1))[:, None]+nr*x; R_ = np.stack([O, ins(.0012, .0016), ins(.0035, .0022), ins(.0058, .0010), ins(.0070, -.0080)]); V, T = grid(R_, cen=[c0-nr*.2]); V2, T2 = V, orient(V, T, lambda c: np.broadcast_to(nr, c.shape)); put(M, 'black', V2, T2, 40)
    g = np.stack([ins(.0068, -.0055)]+[c0+(ins(.0068, -.0055)-c0-nr*-.0055)*q+nr*(-.0055+.0016*(1-q*q)) for q in (.8, .6, .4, .2, .002)]); V, T = grid(g); put(M, 'mirror', V, orient(V, T, lambda c: np.broadcast_to(nr, c.shape)), 60)
    zb = lambda y: np.interp(y, [.72, .80, .87, .90], [.903, .902, .909, .916]); sec = []
    for y, zc, hx, hz, xc in ((.700, .9035, .058, .019, .722), (.725, .9030, .056, .0185, .724), (.765, .9025, .050, .0165, .728), (.805, .9035, .043, .0135, .733), (.845, .9070, .036, .0100, .738), (.868, .9105, .028, .0065, .741), (.876, .9120, .012, .0030, .742)): q = superellipse(hx, hz, 3.2, 40); sec.append(np.c_[xc+q[:, 0], np.full(40, y), zc+q[:, 1]])
    S_ = np.stack(sec); V, T = grid(S_); put(M, 'black', V, T, 45); put(M, 'black', *fan(S_[-1], (0, 1, 0)), 45)
    q = superellipse(.034, .032, 3.4, 36); S_ = np.stack([np.c_[.722+q[:, 0]*k, np.full(36, y), .947+q[:, 1]*k] for y, k in ((.690, 1.06), (.742, .94), (.760, .9))]); V, T = grid(S_); put(M, 'black', V, T, 45)
    # ---- sunk panel between bonnet and windscreen, where the wiper pivots stand. It is whole, not mirrored: the shade of a pivot belongs on one side only ----
    st = lambda q: (lambda k: k*k*(3-2*k))(np.clip(q, 0, 1)); dip = lambda P: -.0075-.0165*st(-hoodRear_f.d(P)/.015)*st(cowl_f.d(P)/.015)*(1-st((P[:, 1]-.32)/.12))
    t = Mesh(); relief(t, Region('long', (0, .74), (-1.5, 2.2)), lambda P: np.minimum(np.minimum(-hoodRear_f.d(P)+.012, cowl_f.d(P)+.010), np.minimum(I_in.d(P)+.004, hoodSide_in.d(P)+.02)), dip, 'trim', maxd=.012, grid=.006, smooth=True); d = t.both()['trim']; C_.add('trim', d['V'], d['N'], d['T'], d['U'])
    # ---- washer jet ----
    J = snap((.073, .151, .888))[0]; Nj = N4[KT.query(J[None])[1]][0]; s_ = superellipse(.011, .0085, 2.4, 24); ex = unit(np.array([1., 0, 0])-Nj*Nj[0]); ey = np.cross(Nj, ex); G = np.stack([J+(s_[:, :1]*ex+s_[:, 1:]*ey)*k+Nj*h for k, h in ((1.08, -.002), (1., .002), (.9, .0052), (.6, .0070), (.02, .0075))]); V, T = grid(G, cen=J); put(M, 'black', V, T, 45)
    # ---- mud flap behind the front wheel, outline read from p6633 ----
    from views import tl as tile_
    def onplane(q, y): u = tile_('p6633', 20, [(.28, .84, .14), (.52, .84, .50), (.30, .70, .2)], np.asarray(q, float), w=640, K=1.); O_, D = rays('p6633', u); O_ = np.atleast_2d(O_); t = (y-O_[:, 1])/D[:, 1]; return O_+D*t[:, None]
    rearq = [(437, 332), (400, 335), (370, 357), (345, 405), (325, 460), (305, 520), (285, 580), (265, 615), (235, 634), (192, 645), (152, 648), (151, 690), (158, 722), (205, 728), (245, 755), (285, 800), (320, 850), (355, 888), (385, 900)]; frontq = [(440, 333), (432, 390), (414, 470), (398, 560), (388, 650), (386, 740), (390, 800), (398, 850), (392, 896)]
    A, B_ = onplane([(q[0], q[1]-139) for q in rearq], .845), onplane([(q[0], q[1]-139) for q in frontq], .850); print('flap outline x,z (mm)', (A[:, [0, 2]]*1000).round().astype(int).tolist(), (B_[:, [0, 2]]*1000).round().astype(int).tolist())
    np.save(WORK/'flap.npy', dict(A=A, B=B_), allow_pickle=True)
    poly = Polygon(np.vstack([A[:, [0, 2]], B_[::-1][:, [0, 2]]])).buffer(.0012).buffer(-.0012); poly = poly if poly.geom_type == 'Polygon' else max(poly.geoms, key=lambda g: g.area)
    fr = LineString(B_[:, [0, 2]]) if 'LineString' in globals() else __import__('shapely').LineString(B_[:, [0, 2]]); rb = __import__('shapely').LineString(A[:, [0, 2]])
    import shapely
    ys = lambda q: np.interp(q[:, 1], [.18, .24, .30, .36, .42, .48], [.842, .838, .836, .842, .848, .852])-np.clip(q[:, 0]-.36, 0, .2)*np.interp(q[:, 1], [.25, .33, .45], [.16, .10, .02])
    def frame(q):
        s3 = shapely.points(q); d1 = shapely.distance(rb, s3); b = .012*(1-np.exp(-d1/.022)); P = np.c_[q[:, 0], ys(q)+b, q[:, 1]]; return P, np.broadcast_to([0, 1., 0], P.shape)
    V, T = emboss(poly, .0030, .0040, .006, .012, 5, frame); V, T = V, orient(V, T, lambda c: np.broadcast_to([0, 1., 0], c.shape)); put(M, 'flap', V, T, 45)
    F = along(B_, 26); F[:, 1] = frame(F[:, [0, 2]])[0][:, 1]; G = np.stack([F+[.001, .0015, 0], F+[-.004, -.004, 0], F+[-.006, -.012, 0], F+[-.004, -.07, 0], F+[.004, -.15, 0]], 1); V, T = grid(G, closed=False); put(M, 'flap', V, orient(V, T, lambda c: np.broadcast_to([-1., 0, 0], c.shape)), 45)
    for k in (2, 9, 15): put(M, 'steel', *lathe([(-.001, .0062), (.0018, .0056), (.0026, .003), (.0027, 1e-5)], 14, (-1, 0, 0), F[k]+[-.0052, -.014, 0]), 40)
    save(M, 'misc.pkl')
    # ---- wipers ----
    wiper(C_, (.176, .104, .895), (.190, .010, .919), (.369, -.435, .943), (.275, -.192, .895), (.485, -.672, .935)); pv = snap((.238, .499, .899))[0]; nv = N4[KT.query(pv[None])[1]][0]; wiper(C_, pv+nv*.001, (.246, .400, .917), (.265, .100, .929), (.300, .372, .93), (.234, -.174, .908), up=nv, stem=.003)
    gd = lambda P: -.0012-.023*(1-(lambda q: q*q*(3-2*q))(np.clip((P[:, 0]-2.56)/.20, 0, 1))); wiper(C_, (3.202, -.256, 1.030), (3.144, -.308, 1.051), (2.819, -.388, 1.151), (2.639, -.387, 1.205), (2.982, -.378, 1.056), bend=(3.058, -.371, 1.071), off=gd, width=.019)
    put(C_, 'rubber', *lathe([(-.004, .021), (.003, .0205), (.008, .0165), (.0085, .010)], 28, (.12, 0, 1.), (3.204, -.256, 1.008)), 40)
    # ---- fuel door (left) ----
    X = snap([(2.723, .827, .726), (2.927, .788, .735), (2.922, .757, .859), (2.720, .777, .856)]); uv = g_.inv(X); pg = Polygon(uv).buffer(-.026).buffer(.026, quad_segs=10); r = np.asarray(pg.exterior.coords)[:-1]; r = along(np.vstack([r, r[:1]]), step=.006)[:-1]; P, N = g_.pos(r), g_.nrm(r); V, T = sweep(P, N, [(-.0017, .0004), (.0017, .0004)], closed=True); V = V*[1, -1, 1]; T = T[:, ::-1]; Nm = N*[1, -1, 1]; V_, T_ = V, orient(V, T, lambda c: Nm[cKDTree(P*[1, -1, 1]).query(c)[1]]); put(C_, 'gap', V_, T_, 50)
    save(C_, 'miscc.pkl')
