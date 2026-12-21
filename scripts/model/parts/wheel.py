"""15-inch five-spoke alloy, tyre, disc -> wheel.pkl. Wheel axis = +y (outwards), centre at the origin; the centre-cap face is at y = 0."""
from geo import *; import shapely.geometry as sg; from spokes import BOLT, BOLTS, CAPR, LIP, circle as circ, face
def build():
    M = Mesh(); q, y, N, T, ringw, out = face(); P = np.c_[-q[:, 0], y, q[:, 1]]; M.add('alloy', P, N, orient(P, T, lambda c: np.broadcast_to([0, 1., 0], c.shape))); print('spoke face', len(T)); bolts = list(BOLTS)
    def wall(r, foot, mat):
        """the side of a hole: from the edge of the face straight in, to a depth or by a distance"""
        n = len(r); top = np.c_[-r[:, 0], out(r), r[:, 1]]; low = top.copy(); low[:, 1] = foot if foot > -.02 else top[:, 1]+foot+.02 if foot > -.05 else -.024
        k = np.arange(n); j = (k+1) % n; V = np.vstack([top, low]); c = V.mean(0); put(M, mat, V, orient(V, np.vstack([np.c_[k, j, k+n], np.c_[j, j+n, k+n]]), lambda x: (c-x)*[1, 0, 1]), 50)
    for r in ringw: wall(r, -.032, 'alloy')
    for b in bolts: wall(circ(BOLT, 40, b), -1, 'alloydark')
    # rim: lip, barrel
    put(M, 'alloy', *lathe([(.0100, LIP), (.0106, .2020), (.0110, .2050), (.0104, .2068), (.0088, .2078), (.0040, .2080), (-.010, .2070)][::-1], 144), 40)
    put(M, 'alloydark', *lathe([(-.004, .1960), (-.030, .1870), (-.050, .1790), (-.10, .176), (-.146, .1800), (-.152, .1880), (-.1590, .2020), (-.1602, .2050), (-.1594, .2074), (-.153, .2078)], 96), 40)
    # the backs of the spokes, which show from behind the car
    rim = circ(.188, 120); back = sg.Polygon(rim).difference(shapely.union_all([sg.Polygon(x) for x in ringw])); g = np.arange(-.18, .18, .012); g = np.stack(np.meshgrid(g, g), -1).reshape(-1, 2); edges = np.vstack([rim]+[r[::2] for r in ringw]); g = g[shapely.contains(back, shapely.points(g)) & (cKDTree(edges).query(g)[0] > .005)]
    qb = np.vstack([edges, g]); Tb = Delaunay(qb).simplices.astype(int); Tb = Tb[shapely.contains(back.buffer(1e-6), shapely.points(qb[Tb].mean(1)))]; Vb = np.c_[-qb[:, 0], np.minimum(out(qb)-.012, -.018), qb[:, 1]]; print('backs of the spokes', put(M, 'alloydark', Vb, orient(Vb, Tb, lambda c: np.broadcast_to([0, -1., 0], c.shape)), 40))
    for b in bolts:
        c = np.array([-b[0], 0, b[1]]); a = np.arange(6)*np.pi/3; hx = np.c_[np.cos(a), np.sin(a)]*.0100; put(M, 'alloydark', *lathe([(-.0172, .0150), (-.0172, 1e-5)], 24, (0, 1, 0), c), 40)
        prof = [(-.024, 1.), (-.0055, 1.), (-.0032, .86), (-.0024, .55), (-.0020, 1e-3)]; V = np.vstack([np.c_[c[0]+hx[:, 0]*s_, np.full(6, y_), c[2]+hx[:, 1]*s_] for y_, s_ in prof]); i, j = np.meshgrid(np.arange(4), np.arange(6), indexing='ij'); i, j = i.ravel(), j.ravel(); j2 = (j+1) % 6; T = np.vstack([np.c_[i*6+j, i*6+j2, (i+1)*6+j], np.c_[i*6+j2, (i+1)*6+j2, (i+1)*6+j]]); put(M, 'steel', V, orient(V, T, lambda q: (q-c)+[0, .012, 0]), 25)
    put(M, 'alloycap', *lathe([(-.020, .0262), (-.0022, .0262), (-.0006, .0254), (.0002, .0240), (.0002, 1e-5)], 48), 40)
    E = emboss(mazda(.036, .0295), .0011, .0010, .0012, .0006, 3, lambda q: (np.c_[-q[:, 0], np.full(len(q), .0002), q[:, 1]], np.broadcast_to([0, 1., 0], (len(q), 3)))); put(M, 'silver', E[0], orient(*E, lambda c: np.broadcast_to([0, 1., 0], c.shape)), 40)
    foot = np.array([[.008, .1755]]); u = unit(foot)[0]; c = np.array([-foot[0, 0], out(foot)[0], foot[0, 1]]); ax = unit(np.array([.62*u[0], 1., -.62*u[1]])); put(M, 'black', *lathe([(-.004, .0070), (.003, .0066), (.0045, .0046), (.020, .0044), (.0205, .0052), (.031, .0052), (.0325, .0042), (.0328, 1e-5)], 18, ax, c), 40)     # the valve
    # tyre 195/60 R15: sidewall with rim protector and fine rings, shoulder, three grooves
    half = [(-.0035, .2050), (.0045, .2085), (.0120, .2150), (.0158, .2200), (.0172, .2207), (.0185, .2240), (.0225, .2360), (.0240, .2480), (.0232, .2600), (.0211, .2700), (.0214, .2712), (.0204, .2728), (.0165, .2830), (.0112, .2915), (.0050, .2968), (-.0030, .2995), (-.0120, .3010)]; cw = -.0745; left = [(2*cw-a_, r_) for a_, r_ in half[::-1]]; gr = []
    for g in (-.0320, cw, 2*cw+.0320): gr += [(g+.0050, .3018), (g+.0034, .2945), (g-.0034, .2945), (g-.0050, .3018)]
    prof = np.array(half+gr+left); V, N, T = facet(*lathe(prof[::-1], 128), 32); M.add('tyre', V, N, T, .5+np.c_[-V[:, 0], V[:, 2]]/.64); print('tyre', len(T))     # with where each point is, seen from outside, for the relief of the sidewall (textures.js)
    # shoulder and centre sipes: thin dark strips just above the tread
    def strip(ys, n, w0, skew, off=0.):
        ys = np.asarray(ys, float); tr_ = prof[prof[:, 1] > .280]; tr_ = tr_[np.argsort(-tr_[:, 0])]; rr_ = np.interp(-ys, -tr_[:, 0], tr_[:, 1])+.0004; V, T = [], []   # on the tread, whose radius is single-valued across it
        for k in range(n):
            a = 2*np.pi*(k+off)/n+np.linspace(0, skew, len(ys)); d = w0/rr_/2; b = len(ys)
            V.append(np.vstack([np.c_[-rr_*np.cos(a-d), ys, rr_*np.sin(a-d)], np.c_[-rr_*np.cos(a+d), ys, rr_*np.sin(a+d)]])); i = np.arange(b-1); T.append(np.vstack([np.c_[i, i+1, i+b], np.c_[i+1, i+b+1, i+b]])+k*2*b)
        V, T = np.vstack(V), np.vstack(T); return put(M, 'gap', V, orient(V, T, lambda c: c*[1, 0, 1]), 60)
    n_ = strip([.0150, .0112, .0050, -.0030, -.0120, -.0250], 70, .0026, .035)+strip([2*cw-.0150, 2*cw-.0112, 2*cw-.0050, 2*cw+.0030, 2*cw+.0120, 2*cw+.0250], 70, .0026, -.035, .5)+strip([-.0385, -.052, -.066], 64, .0020, .05)+strip([2*cw+.0385, 2*cw+.052, 2*cw+.066], 64, .0020, -.05, .5); print('sipes', n_)
    put(M, 'disc', *lathe([(-.075, .072), (-.075, .1265), (-.0745, .128), (-.0545, .128), (-.054, .1265), (-.054, .074)], 72), 35); put(M, 'caliper', *lathe([(-.075, .030), (-.054, .0735), (-.030, .0715), (-.026, .068), (-.026, .030)], 48), 35)
    return M
if __name__ == '__main__': save(build(), 'wheel.pkl')
