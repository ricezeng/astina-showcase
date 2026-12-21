"""15-inch five-spoke alloy, tyre, disc -> wheel.pkl. Wheel axis = +y (outwards), centre at the origin; the centre-cap face is at y = 0."""
import sys
from geo import *; import shapely.geometry as sg; from scipy.interpolate import PchipInterpolator
# traced on the flattened photo of the front wheel (rect.jpg, .43 mm per pixel, cap centre at 497, 505): windows and the edge of the pocket round each window
W = [[(290,147),(320,155),(337,185),(348,220),(355,260),(356,300),(352,345),(338,378),(310,400),(272,409),(240,405),(210,392),(180,365),(158,335),(152,300),(158,270),(172,238),(200,205),(230,180),(260,155)],
     [(540,95),(580,93),(620,103),(670,125),(710,150),(737,172),(747,195),(742,215),(725,240),(700,262),(670,285),(640,300),(600,309),(565,305),(535,290),(515,265),(503,235),(501,200),(505,160),(515,125)],
     [(850,397),(870,405),(880,430),(880,480),(876,530),(866,580),(850,620),(830,637),(805,632),(775,615),(745,590),(718,560),(700,525),(695,490),(700,460),(715,440),(740,425),(780,412),(820,400)],
     [(585,680),(615,685),(645,710),(665,740),(680,770),(687,795),(680,805),(650,825),(600,845),(550,855),(500,859),(465,857),(454,848),(456,815),(465,775),(480,735),(500,705),(530,687),(560,680)],
     [(128,556),(165,555),(215,562),(260,575),(300,590),(330,612),(347,638),(351,665),(340,695),(315,725),(290,750),(268,762),(250,757),(225,735),(195,700),(170,665),(148,620),(132,585)]]
PK = [[(80,365),(140,395),(190,425),(240,442),(290,440),(330,420),(355,385),(368,340),(368,290),(362,240),(350,190),(335,155),(310,135),(285,128)],
      [(500,62),(492,110),(488,160),(486,210),(492,260),(510,300),(540,328),(580,342),(620,343),(670,330),(720,300),(760,270),(790,240),(798,205)],
      [(925,378),(880,385),(820,393),(770,402),(730,418),(700,440),(685,470),(680,500),(690,540),(710,575),(740,610),(780,645),(820,675),(855,690)],
      [(750,872),(720,820),(695,765),(670,720),(640,690),(605,672),(570,668),(535,675),(500,695),(475,725),(455,765),(440,810),(430,860),(425,880)],
      [(235,870),(250,820),(290,775),(330,735),(355,700),(366,660),(362,625),(345,598),(310,578),(260,560),(210,550),(160,543),(125,545),(95,560)]]
mm = lambda p: np.c_[np.array(p, float)[:, 0]-497, 505-np.array(p, float)[:, 1]]*.43e-3
def rot(q, a): a = np.radians(a); return np.asarray(q)@np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
def shape():
    """average window and pocket edge, turned so that the window points straight up"""
    al, pk = [], []
    for k, (w, p) in enumerate(zip(W, PK)):
        q = spline(mm(w), .25, 300, True); al.append(rot(q, 72*k-138+90)); pk.append(rot(along(mm(p), 60), 72*k-138+90))
    c = [q.mean(0) for q in al]; C = np.mean(c, 0); th = np.linspace(-np.pi, np.pi, 240, endpoint=False); rr = []
    for q, o_ in zip(al, c): d = q-o_; a = np.arctan2(d[:, 1], d[:, 0]); o = np.argsort(a); rr.append(np.interp(th, a[o], np.hypot(*d.T)[o], period=2*np.pi))
    rr = np.array(rr); print('five traced windows agree within (mm): shape', (rr.std(0).mean()*1000).round(1), 'centre', (np.std(c, 0)*1000).round(1)); w = C+np.c_[np.cos(th), np.sin(th)]*rr.mean(0)[:, None]
    P = np.mean([q-o_+C for q, o_ in zip(pk, c)], 0); print('pocket edge spread (mm)', (np.std([q-o_+C for q, o_ in zip(pk, c)], 0).mean()*1000).round(1), 'tips at radius', np.hypot(*P[[0, -1]].T).round(3)); return spline(w, .12, 240, True), spline(P, .4, 80)
FH = PchipInterpolator([0, .030, .045, .065, .10, .14, .170, .187, .1965, .2035], [-.0010, -.0010, -.0026, -.0040, -.0025, .0016, .0056, .0080, .0096, .0100])
def build():
    M = Mesh(); w, pe = shape(); R0 = .1985; t = np.linspace(0, 2*np.pi, 168, endpoint=False); circ = lambda r, n, c=(0, 0): np.c_[c[0]+r*np.cos(np.linspace(0, 2*np.pi, n, endpoint=False)), c[1]+r*np.sin(np.linspace(0, 2*np.pi, n, endpoint=False))]
    wins = [sg.Polygon(rot(w[:-1] if np.allclose(w[0], w[-1]) else w, 72*k)) for k in range(5)]; bolts = [rot([[0, .0508]], 90*k)[0] for k in range(4)]
    tip = [pe[0]*(.1935/np.hypot(*pe[0])), pe[-1]*(.1935/np.hypot(*pe[-1]))]; pl = np.vstack([tip[0], pe, tip[1]]); a0, a1 = np.arctan2(*tip[1][::-1]), np.arctan2(*tip[0][::-1]); a1 = a1+2*np.pi if a1 < a0 else a1
    arc = np.c_[np.cos(np.linspace(a0, a1, 40)), np.sin(np.linspace(a0, a1, 40))]*.1935; PP = sg.Polygon(np.vstack([pl, arc[1:-1]])).buffer(0); pq = np.asarray(PP.exterior.coords)[:-1]; pockets = [(sg.Polygon(rot(pq, 72*k)), sg.LineString(rot(pl, 72*k))) for k in range(5)]
    def drop(q):
        s3 = shapely.points(q); out = np.zeros(len(q)); r = np.hypot(*q.T); e = .0016
        for P_, L_ in pockets: g = shapely.contains(P_, s3); d = shapely.distance(L_, s3); s_ = np.where(g, np.minimum(d, np.maximum(.1935-r, 0)*1.15), -np.where(r < .1925, d, .01)); s_ = e*np.logaddexp(0, s_/e); out = np.maximum(out, .0125*(1-np.exp(-s_/.0135)))
        return out
    cut_ = shapely.union_all(wins+[sg.Point(b).buffer(.0150, quad_segs=10) for b in bolts]+[sg.Point(0, 0).buffer(.0285, quad_segs=16)]); dom = sg.Polygon(circ(R0, 168)).difference(cut_)
    pts = [circ(R0, 168), circ(.0285, 64)]+[np.asarray(sg.Point(b).buffer(.0150, quad_segs=10).exterior.coords)[:-1] for b in bolts]+[np.asarray(sg.Point(b).buffer(.0163, quad_segs=10).exterior.coords)[:-1] for b in bolts]
    ringw = [along(np.vstack([rot(w, 72*k), rot(w, 72*k)[:1]]), 72)[:-1] for k in range(5)]
    rows_ = []
    for k in range(5):
        for d in (.0009, .0024): rows_.append(along(np.asarray(wins[k].buffer(d, quad_segs=6).exterior.coords), 73)[:-1])
        L_ = pockets[k][1]
        for d in (-.0060, -.0036, -.0016, 0, .0016, .0036, .0062): g = L_.parallel_offset(abs(d), 'left' if d > 0 else 'right') if d else L_; q = np.vstack([np.asarray(x.coords) for x in (g.geoms if hasattr(g, 'geoms') else [g])]); rows_.append(along(q, 62))
    B_ = np.vstack(pts+ringw); X_ = np.vstack(rows_); ok = shapely.contains(dom, shapely.points(X_)) & (cKDTree(B_).query(X_)[0] > .0008); X_ = X_[ok]; g = np.arange(-R0, R0, .0078); gx, gy = np.meshgrid(g, g); gx = gx+(np.arange(len(g)) % 2)[:, None]*.0039; G_ = np.c_[gx.ravel(), gy.ravel()]; G_ = G_[shapely.contains(dom, shapely.points(G_))]; G_ = G_[cKDTree(np.vstack([B_, X_])).query(G_)[0] > .0042]
    q = np.vstack([B_, X_, G_]); _, k = np.unique(np.round(q*1e5), axis=0, return_index=True); q = q[np.sort(k)]; T = Delaunay(q).simplices.astype(int); T = T[shapely.contains(dom.buffer(1e-6), shapely.points(q[T].mean(1)))]; a2 = np.cross(np.c_[q[T[:, 1]]-q[T[:, 0]], np.zeros(len(T))], np.c_[q[T[:, 2]]-q[T[:, 0]], np.zeros(len(T))])[:, 2]; T = T[np.abs(a2) > 2e-9]
    edge = shapely.distance(shapely.union_all([x.exterior for x in wins]), shapely.points(q)); rnd = .0020*np.clip(1-edge/.0024, 0, 1)**2; be = np.min([np.hypot(*(q-b).T) for b in bolts], 0)-.0150; rnd = np.maximum(rnd, .0010*np.clip(1-be/.0013, 0, 1)**2); hf = lambda q: FH(np.minimum(np.hypot(*q.T), .2034))-drop(q); y = hf(q)-rnd; P = np.c_[-q[:, 0], y, q[:, 1]]; e = 4e-4; gx_ = (hf(q+[e, 0])-hf(q-[e, 0]))/2/e; gy_ = (hf(q+[0, e])-hf(q-[0, e]))/2/e
    near = np.clip(1-edge/.0024, 0, 1); ce = shapely.shortest_line(shapely.points(q), shapely.union_all([x.exterior for x in wins])); v_ = shapely.get_coordinates(ce).reshape(-1, 2, 2); v_ = v_[:, 1]-v_[:, 0]; v_ = v_/np.maximum(np.hypot(*v_.T), 1e-9)[:, None]; N_ = unit(np.c_[gx_, np.ones(len(q)), -gy_]); tow = np.c_[-v_[:, 0], np.zeros(len(q)), v_[:, 1]]; N_ = unit(N_+tow*(near**1.5*1.1)[:, None]*(edge > 2e-5)[:, None]); from geo import flips; T = np.where((np.cross(np.c_[q[T[:, 1]]-q[T[:, 0]], np.zeros(len(T))], np.c_[q[T[:, 2]]-q[T[:, 0]], np.zeros(len(T))])[:, 2] < 0)[:, None], T[:, ::-1], T); T, nf = flips(q, T, N_, P); M.add('alloy', P, N_, orient(P, T, lambda c: np.broadcast_to([0, 1., 0], c.shape))); print('spoke face', len(T), 'flips', nf)
    tr = cKDTree(q)
    def wall(r, depth, mat, flare=0.):
        n = len(r); i = tr.query(r)[1]; c = r.mean(0); A = P[i]; r2 = c+(r-c)*(1+flare); m1 = np.c_[-r2[:, 0], A[:, 1]*.6-depth*.4, r2[:, 1]]; m2 = np.c_[-r2[:, 0], np.full(n, -depth), r2[:, 1]]; V = np.vstack([A, m1, m2]); k = np.arange(n); j = (k+1) % n; T = np.vstack([np.c_[k+a*n, j+a*n, k+(a+1)*n] for a in (0, 1)]+[np.c_[j+a*n, j+(a+1)*n, k+(a+1)*n] for a in (0, 1)]); cc = np.array([-c[0], 0, c[1]]); put(M, mat, V, orient(V, T, lambda x: (cc-x)*[1, 0, 1]), 50)
    for r in ringw: wall(r, .042, 'alloy', .03)
    for k in range(4): wall(pts[2+k], .024, 'alloydark')
    # rim: lip, barrel
    put(M, 'alloy', *lathe([(.0090, .2076), (.0108, .2062), (.0105, .2040), (float(FH(.1985)), .1985)][::1] and [(float(FH(.1985)), .1985), (.0102, .2036), (.0110, .2060), (.0096, .2076), (.0040, .2078), (-.010, .2070)][::-1], 128), 40)
    put(M, 'alloydark', *lathe([(-.004, .1960), (-.045, .1800), (-.10, .176), (-.146, .1800), (-.152, .1880), (-.1590, .2020), (-.1602, .2050), (-.1594, .2074), (-.153, .2078)], 96), 40)
    # the backs of the spokes, which show from behind the car
    holes = [r.mean(0)+(r-r.mean(0))*1.03 for r in ringw]; back = sg.Polygon(circ(.1815, 96)).difference(shapely.union_all([sg.Polygon(x) for x in holes])); g = np.arange(-.18, .18, .013); g = np.stack(np.meshgrid(g, g), -1).reshape(-1, 2); edges = np.vstack([circ(.1815, 96)]+holes); g = g[shapely.contains(back, shapely.points(g)) & (cKDTree(edges).query(g)[0] > .005)]
    qb = np.vstack([edges, g]); Tb = Delaunay(qb).simplices.astype(int); Tb = Tb[shapely.contains(back.buffer(1e-6), shapely.points(qb[Tb].mean(1)))]; Vb = np.c_[-qb[:, 0], np.full(len(qb), -.042), qb[:, 1]]; print('backs of the spokes', put(M, 'alloydark', Vb, orient(Vb, Tb, lambda c: np.broadcast_to([0, -1., 0], c.shape)), 40))
    for b in bolts:
        c = np.array([-b[0], 0, b[1]]); a = np.arange(6)*np.pi/3; hx = np.c_[np.cos(a), np.sin(a)]*.0100; put(M, 'alloydark', *lathe([(-.0236, 1e-5), (-.0236, .0150)], 24, (0, 1, 0), c), 40)
        prof = [(-.024, 1.), (-.0055, 1.), (-.0032, .86), (-.0024, .55), (-.0020, 1e-3)]; V = np.vstack([np.c_[c[0]+hx[:, 0]*s_, np.full(6, y_), c[2]+hx[:, 1]*s_] for y_, s_ in prof]); i, j = np.meshgrid(np.arange(4), np.arange(6), indexing='ij'); i, j = i.ravel(), j.ravel(); j2 = (j+1) % 6; T = np.vstack([np.c_[i*6+j, i*6+j2, (i+1)*6+j], np.c_[i*6+j2, (i+1)*6+j2, (i+1)*6+j]]); put(M, 'steel', V, orient(V, T, lambda q: (q-c)+[0, .012, 0]), 25)
    put(M, 'alloy', *lathe([(-.020, .0275), (-.0022, .0275), (-.0006, .0266), (.0002, .0250), (.0002, 1e-5)], 48), 40)
    E = emboss(mazda(.036, .0295), .0011, .0010, .0012, .0006, 3, lambda q: (np.c_[-q[:, 0], np.full(len(q), .0002), q[:, 1]], np.broadcast_to([0, 1., 0], (len(q), 3)))); put(M, 'silver', E[0], orient(*E, lambda c: np.broadcast_to([0, 1., 0], c.shape)), 40)
    a = np.radians(90+21); c = np.array([-.172*np.cos(a), -.012, .172*np.sin(a)]); ax = unit(np.array([.5*np.cos(a), 1., -.5*np.sin(a)])); put(M, 'black', *lathe([(-.03, .0045), (.002, .0042), (.004, .0038), (.016, .0038), (.017, .003), (.0172, 1e-5)], 14, ax, c), 40)
    # tyre 195/60 R15: sidewall with rim protector and fine rings, shoulder, three grooves
    half = [(-.0035, .2050), (.0045, .2085), (.0120, .2150), (.0158, .2200), (.0172, .2207), (.0185, .2240), (.0225, .2360), (.0240, .2480), (.0232, .2600), (.0211, .2700), (.0214, .2712), (.0204, .2728), (.0165, .2830), (.0112, .2915), (.0050, .2968), (-.0030, .2995), (-.0120, .3010)]; cw = -.0745; left = [(2*cw-a_, r_) for a_, r_ in half[::-1]]; gr = []
    for g in (-.0320, cw, 2*cw+.0320): gr += [(g+.0050, .3018), (g+.0034, .2945), (g-.0034, .2945), (g-.0050, .3018)]
    prof = np.array(half+gr+left); print('tyre', put(M, 'tyre', *lathe(prof[::-1], 112), 32))
    # shoulder and centre sipes: thin dark strips just above the tread
    def strip(ys, n, w0, skew, off=0.):
        ys = np.asarray(ys, float); tr_ = prof[prof[:, 1] > .280]; tr_ = tr_[np.argsort(-tr_[:, 0])]; rr_ = np.interp(-ys, -tr_[:, 0], tr_[:, 1])+.0004; V, T = [], []   # on the tread, whose radius is single-valued across it
        for k in range(n):
            a = 2*np.pi*(k+off)/n+np.linspace(0, skew, len(ys)); d = w0/rr_/2; b = len(ys)
            V.append(np.vstack([np.c_[-rr_*np.cos(a-d), ys, rr_*np.sin(a-d)], np.c_[-rr_*np.cos(a+d), ys, rr_*np.sin(a+d)]])); i = np.arange(b-1); T.append(np.vstack([np.c_[i, i+1, i+b], np.c_[i+1, i+b+1, i+b]])+k*2*b)
        V, T = np.vstack(V), np.vstack(T); return put(M, 'gap', V, orient(V, T, lambda c: c*[1, 0, 1]), 60)
    n_ = strip([.0150, .0112, .0050, -.0030, -.0120, -.0250], 70, .0026, .035)+strip([2*cw-.0150, 2*cw-.0112, 2*cw-.0050, 2*cw+.0030, 2*cw+.0120, 2*cw+.0250], 70, .0026, -.035, .5)+strip([-.0385, -.052, -.066], 64, .0020, .05)+strip([2*cw+.0385, 2*cw+.052, 2*cw+.066], 64, .0020, -.05, .5); print('sipes', n_); k = 0
    from rear import text2d
    for word, mid_, size, wide in (('YOKOHAMA', 270, .0215, 1.10), ('BluEarth-Es', 90, .0205, .98)):
        s_ = text2d(word, size, '/System/Library/Fonts/Supplemental/Arial Bold.ttf', track=.12, wide=wide)
        def arc_(q): a = np.radians(mid_)-q[:, 0]/.2470; r = .2470+q[:, 1]; y = np.interp(r, [.2240, .2360, .2480, .2600, .2700], [.0185, .0225, .0240, .0232, .0211]); return np.c_[-r*np.cos(a), y-.0001, r*np.sin(a)], np.broadcast_to([0, 1., 0], (len(q), 3))
        V, T = emboss(s_, .0008, .0006, .0024, .0008, 2, arc_); k += put(M, 'tyremark', V, orient(V, T, lambda c: np.broadcast_to([0, 1., 0], c.shape)), 40)
    print('lettering', k)
    put(M, 'disc', *lathe([(-.075, .072), (-.075, .1265), (-.0745, .128), (-.0545, .128), (-.054, .1265), (-.054, .074)], 72), 35); put(M, 'caliper', *lathe([(-.075, .030), (-.054, .0735), (-.030, .0715), (-.026, .068), (-.026, .030)], 48), 35)
    return M
if __name__ == '__main__': save(build(), 'wheel.pkl')
