"""Lamps, indicators, grille, lip, markers, handles (right half) -> front.pkl ; badge, plate, bracket -> frontc.pkl"""
import sys, time
from shell import *
from scipy.ndimage import gaussian_filter1d
fc = CH['front']; M = Mesh(); C_ = Mesh(); t1 = time.time()
def lay(name, reg, f, mat, lift=0., m=None, **k): print(f'{time.time()-t1:5.1f}s {name:14s}', panel2(M if m is None else m, reg, f, gap=0., r=k.pop('r', 1e-5), flange=k.pop('flange', False), mat=mat, lift=lift, **k))
def spot(arc, z, depth=0.): """point on the front face at arc / height, pushed in horizontally"""; q = np.atleast_2d(np.c_[np.broadcast_to(z, np.shape(arc)) if np.ndim(arc) else z, arc]); P, N = fc.pos(q), fc.nrm(q)*[1, 1, 0]; N = unit(N); N[np.abs(P[:, 1]) < 1e-4, 1] = 0; return P-N*np.atleast_1d(depth)[:, None], N
lampR = Region('front', (.46, .66), (.28, .90)); indR = Region('front', (.40, .51), (.35, .78)); opR = Region('front', (.212, .42), (0, .56))
if __name__ == '__main__':
    # ---- headlight ----
    gw = lambda P: np.interp(S_dn.d(P), [-.012, .020], [.0095, .0035])          # rubber ring: wide above, thin below
    ring_ = lambda P: np.minimum(hl.d(P)+.001, -GLS.d(P)-gw(P)+.001); dip = lambda P: -.021*np.clip(np.maximum(hl.d(P), 0)/.013, 0, 1)**.8
    # tray: rows from the edge of the bodywork down to the lamp, so that reflections run cleanly along it
    A = along(np.vstack([hl.X, hl.X[:1]]), 221)[:-1]; NA = unit(N4[KT.query(A)[1]]); g_o = GLS.X[::2]; s_g = np.sign(GLS.d(GLS.X[:1]+GLS.B[:1]*.004)[0]); Q_ = g_o-GLS.B[::2]*s_g*gw(g_o)[:, None]; cA, cq = A.mean(0), Q_.mean(0); ey = unit(np.cross([0, 0, 1.], NA.mean(0))); ez = np.cross(NA.mean(0), ey); an = lambda X, c: np.unwrap(np.arctan2((X-c)@ez*2.6, (X-c)@ey)); aq = an(Q_, cA); aa = an(A, cA); o = np.argsort(aq % (2*np.pi)); B_ = np.stack([np.interp(aa % (2*np.pi), (aq % (2*np.pi))[o], Q_[o, k], period=2*np.pi) for k in range(3)], 1)
    from scipy.ndimage import gaussian_filter1d as gf; B_ = gf(B_, 3.5, axis=0, mode='wrap'); wd = np.linalg.norm(B_-A, axis=1); wd = gf(wd, 5, mode='wrap'); NA = unit(gf(NA, 3, axis=0, mode='wrap')); D_ = np.minimum(.75*wd+.006, .030)*np.clip((S_dn.d(A)+.006)/.014, .10, 1); tt = np.array([0, .04, .12, .24, .40, .58, .78, 1., 1.12]); rows_ = []
    for k, q in enumerate(tt): de = .0022+D_*(1-(1-np.clip(q, 0, 1))**2.1); rows_.append(A+(B_-A)*q-NA*(de if k else .0016)[:, None] if k else A-NA*.0016)
    G = np.stack(rows_, 1); n, m = G.shape[:2]; V = G.reshape(-1, 3); i_, j_ = np.meshgrid(np.arange(n), np.arange(m-1), indexing='ij'); i_, j_ = i_.ravel(), j_.ravel(); i2 = (i_+1) % n; T = np.vstack([np.c_[i_*m+j_, i2*m+j_, i_*m+j_+1], np.c_[i_*m+j_+1, i2*m+j_, i2*m+j_+1]]); T = orient(V, T, lambda c: NA[cKDTree(A).query(c)[1]]); low = S_dn.d(A) > .004; col = T.min(1)//m; col = np.where(T.max(1)//m-col > 1, n-1, col); g = low[col]; print('tray', put(M, 'paint', V, T[g], 60), put(M, 'gap', V, T[~g], 60), 'widths mm', (wd[::20]*1000).round(1).tolist())
    lay('lamp gasket', lampR, lambda P: np.minimum(-GLS.d(P)+.001, gw(P)+GLS.d(P)), 'rubber', -.0035, r=.0016, flange=True, depth=.007, gapmat='rubber', floor=0.)
    lay('lamp glass', lampR, lambda P: GLS.d(P), 'headglass', -.0015, r=.0025, flange=True, depth=.010, gapmat='headglass', floor=0., ang=2.5, maxd=.008)
    h_ = M.m['headglass']; ax = unit(np.array([-1., .16, .05])); at = np.array([-.623, .601, .568])+[.016, 0, 0]     # ribs in the glass: U = along the lamp (m), V = how strong; clear in front of the projector
    for k in range(len(h_['U'])): X = h_['V'][k]-at; r_ = np.linalg.norm(X-(X@ax)[:, None]*ax, axis=1); u_ = h_['U'][k]; fl = np.abs(u_).max() == 0; h_['U'][k] = np.c_[np.where(u_[:, 1] == 0, .5, u_[:, 1]), np.where(fl, 0, np.clip((r_-.044)/.010, 0, 1))]
    # inner bowl: reflector shell behind the glass with a deep centre for the main beam
    pc = np.array([-.623, .601, .568]); gc = CH['front'].pos(np.array([[.585, .50]]))[0]; pj_ = lambda P: np.hypot(P[:, 1]-pc[1], (P[:, 2]-pc[2])*1.05)
    ax = unit(np.array([-1., .16, .05])); at = pc+[.016, 0, 0]
    def bowl(P):       # pushed straight back along the projector's axis, so distances from that axis stay true
        g_s = GLS.d(P)-.004; s_ = (P-at)@ax; r_ = np.linalg.norm(P-at-s_[:, None]*ax, axis=1); ss = lambda q: (lambda a: a*a*(3-2*a))(np.clip(q, 0, 1)); main = np.clip(1-((P[:, 1]-.462)/.090)**2-((P[:, 2]-.585)/.050)**2, 0, 1); d = .030*ss(g_s/.030)+.030*main**1.3; cone = s_+.030-.034*ss((r_-.049)/.028); w = 1-ss((r_-.060)/.026); d = d*(1-w)+np.maximum(cone, d*(r_ > .05))*w
        return -(.0035+d*ss(g_s/.009))
    # along the bottom, past the projector, the dark floor of the housing shows instead
    gx = GLS.X[np.argsort(GLS.X[:, 1])]; edges_ = np.arange(gx[0, 1], gx[-1, 1], .006); low_ = np.array([gx[np.abs(gx[:, 1]-v) < .006][:, 2].min() for v in edges_]); low_ = gf(low_, 1.5, mode='nearest')
    floor_ = lambda P: np.minimum(np.interp(P[:, 1], edges_, low_)+.0100-P[:, 2], .565-P[:, 1])
    print('bowl', relief(M, lampR, lambda P: np.minimum(GLS.d(P)-.004, -floor_(P)), bowl, 'reflector', maxd=.004, grid=.0034, smooth=True, dirn=ax), 'floor', relief(M, lampR, lambda P: np.minimum(GLS.d(P)-.004, floor_(P)), bowl, 'lamphousing', maxd=.004, grid=.005, smooth=True, dirn=ax))
    print('lamp back', relief(M, lampR, lambda P: GLS.d(P)-.004, lambda P: bowl(P)-.045, 'well', maxd=.006, grid=.006, dirn=ax))
    put(M, 'chrome', *lathe([(-.045, .0450), (.002, .0455), (.010, .0445), (.0120, .0420), (.0105, .0390), (-.002, .0368), (-.014, .0350), (-.016, .0335)], 72, ax, at), 40)
    a = np.linspace(0, np.pi/2, 9); put(M, 'lensball', *lathe([(-.016+.020*np.sin(t), .0340*np.cos(t)+1e-5) for t in a], 48, ax, at), 60)
    b0 = np.array([-.640, .475, .587]); put(M, 'chrome', *lathe([(-.03, .004), (.004, .0045), (.010, .0075), (.016, .0075), (.0175, .006), (.018, 1e-5)], 24, (-1, 0, 0), b0), 40)
    # ---- indicator ----
    lay('indicator lens', indR, lambda P: IND.d(P)-.0012, 'clearlens', .0012, r=.0028, flange=True, depth=.010, gapmat='clearlens', floor=0.)
    iv = fc.inv(IND.X[::10])[:, 1]; va, vb = iv.min(), iv.max(); v_of = lambda P: fc.inv(P)[:, 1]; o1_, o2_ = vb-(vb-va)*.31, vb-(vb-va)*.80; zm_ = fc.inv(IND.X)[:, 0].mean(); print('indicator, |y| and z at 31, 58 and 80 % from the outer end', np.abs(fc.pos(np.c_[np.full(5, zm_), vb-(vb-va)*np.array([0, .31, .58, .80, 1])])[:, 1:]).round(3).tolist()); print('indicator arcs', round(va, 3), round(vb, 3), 'orange', round(o2_, 3), round(o1_, 3))
    box_ = lambda P: (lambda e: -.0012-e*e*(3-2*e)*(.0052+.0015*np.sin(np.pi*np.clip((v_of(P)-va)/(vb-va), 0, 1))))(np.clip((IND.d(P)-.0030)/.0022, 0, 1))
    print('indicator reflector', relief(M, indR, lambda P: np.minimum(IND.d(P)-.0014, np.maximum(np.maximum(v_of(P)-o1_, o2_-v_of(P)), .0054-IND.d(P))), box_, 'indclear', maxd=.0026, grid=.0028, smooth=True))     # with the clear edge of the box all round
    print('indicator orange', relief(M, indR, lambda P: np.minimum(IND.d(P)-.0054, np.minimum(o1_-v_of(P), v_of(P)-o2_)), box_, 'indorange', maxd=.0035, grid=.0035, smooth=True))
    ab = vb-(vb-va)*.085; zb_ = fc.inv(IND.X)[:, 0][np.abs(fc.inv(IND.X)[:, 1]-ab) < .006].mean(); B0, N_b = spot(np.array([ab]), np.array([zb_]), .0062); put(M, 'chrome', *lathe([(0, .0088), (.0012, .0092), (.0022, .0085), (.0010, .0066), (.0004, .0052), (.0026, .0040), (.0038, .0020), (.0041, 1e-5)], 32, N_b[0], B0[0]), 40)          # the bulb's cover at the outer end
    # ---- side marker ----
    MK = oval((.350, .838, .6765), .0465, .0172, 0); g = Region('girth', (.28, .42), (.90, 1.02)); rho = lambda P: np.clip(1-((P[:, 0]-.350)/.0468)**2-(((P[:, 2]-.6765))/.0174)**2, 0, 1)
    print('marker', relief(M, g, lambda P: MK.d(P), lambda P: .0012+.0062*np.sqrt(rho(P)), 'orange', maxd=.004, grid=.004)); V, T = ribbon('girth', MK.uv[::2], shift('girth', np.vstack([MK.uv[:-1:2], MK.uv[:1]]), (.350, .838, .80), .0016) if False else MK.uv[::2], lift=.0015) if False else (None, None)
    # ---- intake: lip, bars, louvres ----
    lt = hit('p6631@openF', [(115,290),(200,305),(330,325),(500,345),(700,355),(828,357)]); lb_ = hit('p6631@openF', [(75,320),(150,335),(300,362),(500,383),(700,393),(828,396)]); print('lip top', (lt*1000).round().astype(int).tolist()); print('lip bottom', (lb_*1000).round().astype(int).tolist())
    arc_ = lambda X: fc.inv(X)
    ua, ub = arc_(lt), arc_(lb_); ua[-1, 1] = ub[-1, 1] = 0.; ua[:, 0] -= .003; ub[:, 0] -= .003
    LT = LN('lt', (-.80, .3, .262), (.04, 0), uv=spline(ua, .8), ch='front'); LB = LN('lb', (-.80, .3, .262), (.04, 0), uv=spline(ub, .8), ch='front'); dl = .013
    a = np.linspace(0, .494, 60); zt = np.interp(a, ua[::-1, 1], ua[::-1, 0]); zb = np.interp(a, ub[::-1, 1], ub[::-1, 0])
    def shelf(z0, d0, z1, d1, mat, up=True, a=a):   # sheet joining two lines across the car
        A, _ = spot(a, z0, d0); B_, _ = spot(a, z1, d1); A = A.copy(); B_ = B_.copy(); n = len(a); V = np.vstack([A, B_]); i = np.arange(n-1); T = np.vstack([np.c_[i, i+n, i+1], np.c_[i+1, i+n, i+1+n]]); T = orient(V, T, lambda c: np.broadcast_to([0, 0, 1. if up else -1.], c.shape)); put(M, mat, V, T, 60)
    # the lip: one moulding with a rounded nose that catches the sky, and a dark tray behind it (photos 6631, 6632)
    al = np.r_[np.linspace(0, .44, 45), np.linspace(.447, .491, 8)]; zl, hl = np.interp(al, a, zb), np.interp(al, a, zt)-np.interp(al, a, zb); hl = gaussian_filter1d(hl, 4, mode='nearest'); zl = gaussian_filter1d(zl, 3, mode='nearest')
    nose = [(.060, .05), (.012, .0), (.0050, .035), (.0016, .13), (.0002, .27), (.0004, .41), (.0026, .55), (.0072, .68), (.0140, .79), (.0230, .89), (.0350, 1.)]; G_ = np.stack([spot(al, zl+hl*h, d)[0] for d, h in nose], 1); G_[0, :, 1] = 0; n, m = G_.shape[:2]; V = G_.reshape(-1, 3); i, j = np.meshgrid(np.arange(n-1), np.arange(m-1), indexing='ij'); q = (i*m+j).ravel(); T = np.vstack([np.c_[q, q+1, q+m], np.c_[q+1, q+m+1, q+m]])
    cen = G_[:, [1, 8]].mean(1); put(M, 'paint', V, orient(V, T, lambda c: (lambda k: c-cen[k])(cKDTree(cen).query(c)[1])), 60); cap = np.arange(m)+(n-1)*m; kk = np.array([(cap[0], cap[a_], cap[a_+1]) for a_ in range(1, m-1)]); put(M, 'paint', V, orient(V, kk, lambda c: np.broadcast_to([0, 1., 0], c.shape)), 60)
    shelf(zt-.0008, .034, zt+.020, .095, 'well'); shelf(zt+.020, .095, np.full(60, .40), .150, 'well'); shelf(zb+.0015, .055, zb+.004, .150, 'black', False)
    # box behind: side wall and roof
    A, N0 = spot(np.full(2, .497), np.array([.230, .392]), .010); B_ = A+np.array([.20, -.01, 0]); V = np.vstack([A, B_]); put(M, 'well', V, np.array([[0, 2, 1], [1, 2, 3]])); put(M, 'well', V, np.array([[0, 1, 2], [1, 3, 2]])); shelf(np.full(60, .395), .012, np.full(60, .40), .150, 'well', False)
    br = arc_(hit('p6631@openF', [(340,243),(500,256),(670,268),(830,278)])); br[-1, 1] = 0; print('bar', (fc.pos(br)*1000).round().astype(int).tolist())
    ad = .336; bz = lambda q: .3405+.005*(np.asarray(q)/ad)**2
    q = np.linspace(0, ad, 40); X, N = spot(q, bz(q), .030); prof = [(-.0022, -.050), (-.0026, -.004), (-.0020, .0004), (0, .0014), (.0020, .0004), (.0026, -.004), (.0022, -.050)]; V, T = sweep(X, N, prof+prof[:1], caps=False); put(M, 'paint', V, orient(V, T, lambda c: np.repeat(N, len(T)//len(N)+1, 0)[:len(T)]*0+(c-np.array([-.70, 0, .33]))*[1, 1, 0]+np.array([-.2, 0, 0])) , 50)
    def plate_(arc, z0, z1, d0, d1, t, mat):         # thin upright fin across the opening
        c, n = spot(np.array([arc]), np.array([(z0+z1)/2]), (d0+d1)/2); R = np.c_[n[0], np.cross([0, 0, 1], n[0]), [0, 0, 1.]]; V, T = box(c[0], ((d1-d0)/2, t/2, (z1-z0)/2), R, .0008); put(M, mat, V, T, 30)
    plate_(ad+.006, .272, .394, .020, .110, .0045, 'black')
    for q in (.055, .155, .262): plate_(q, .285, .394, .062, .120, .0030, 'black')
    for k in range(4):                                # louvres beside the main opening
        q = np.linspace(ad+.014, .490-.004*k, 14); z = .3845-.0172*k; X, N = spot(q, np.full(14, z), .019+.0025*k); pr = np.array([(-.0074, -.034), (-.0072, -.004), (-.0062, -.0006), (-.0040, .0008), (-.0010, .0002), (.0045, -.0040), (.0068, -.0068), (.0074, -.0110), (.0050, -.034)]); V, T = sweep(X, N, np.vstack([pr, pr[:1]])); C0 = X.mean(0); put(M, 'trim', V, orient(V, T, lambda c: (c-C0)*[1, 0, 1]), 40)
    q = np.linspace(ad+.010, .640, 14); w_ = np.interp(q, [.50, .64], [.060, .026]); A, N0 = spot(q, np.full(14, .270), w_); B_ = A*[1, 1, 0]+[0, 0, .415]; A = A*[1, 1, 0]+[0, 0, .222]; V = np.vstack([A, B_]); i = np.arange(13); T = np.vstack([np.c_[i, i+14, i+1], np.c_[i+1, i+14, i+15]]); put(M, 'well', V, orient(V, T, lambda c: N0[cKDTree(A).query(c)[1]]), 60)          # dark behind the louvres
    # ---- door handles ----
    # The rim round each opening is raised and rounded like the edge of a coin, and the flap in its upper half stands out towards its lower edge.
    def raised(h, e=.0008):
        def detail(P, N): t1 = unit(np.cross(N, [0, 0, 1.])); t2 = np.cross(N, t1); g1, g2 = [(h(P+t*e)-h(P-t*e))/(2*e) for t in (t1, t2)]; return P+N*h(P)[:, None], unit(N-t1*g1[:, None]-t2*g2[:, None])
        return detail
    quarter = lambda x: np.sqrt(np.clip(1-(1-np.clip(x, 0, 1))**2, 0, 1))
    for nm, o, i, c, lock in (('F', HFo, HFi, (1.335, .82, .779), (1.4065, .7615)), ('R', HRo, HRi, (2.243, .802, .8125), None)):
        def rim(P): d_, e_ = np.maximum(o.d(P), 0), np.maximum(-i.d(P), 0); w = np.maximum(d_+e_, 1e-4); return -.0016+.0060*quarter(d_/np.minimum(.46*w, .0085))-.0052*(1-quarter(e_/np.minimum(.42*w, .0055)))
        rg_ = Region('girth', (c[0]-.14, c[0]+.14), (.85, 1.16)); print('handle rim '+nm, relief(M, rg_, lambda P: np.minimum(o.d(P), -i.d(P)), rim, 'paint', maxd=.0035, grid=.0026, smooth=True))
        z0 = c[2]; s_ = g_; up_ = lambda P: P[:, 2]-(z0-.002)+(P[:, 0]-c[0])*.02
        print(' cup', relief(M, rg_, lambda P: np.minimum(i.d(P)+.001, .004-up_(P)), lambda P: -.001-.030*np.clip(i.d(P)/.016, 0, 1)**.6, 'paintdark', maxd=.006, grid=.005, crease=70))
        flap = lambda P: -.0022+.0062*(1-(1-np.clip(i.d(P)/.026, 0, 1))**2)
        lay('handle flap '+nm, rg_, lambda P: np.minimum(i.d(P)-.0012, up_(P)), 'paint', 0., r=.0022, flange=True, depth=.009, gapmat='paint', floor=0., maxd=.006, detail=raised(flap))
        if lock: X = snap((lock[0], .82, lock[1])); n = g_.nrm(g_.inv(X))[0]; X = X[0]+n*.0042; V, T = lathe([(-.006, .0098), (.0006, .0098), (.0014, .0090), (.0014, .0082), (.0008, .0079), (.0008, 1e-5)], 28, n, X); put(M, 'silver', V, T, 40); e1 = unit(np.cross([0, 0, 1], n)); V, T = box(X+n*.0010, (.0005, .0011, .0050), np.c_[n, e1, np.cross(n, e1)], .0002); put(M, 'gap', V, T)
    save(M, 'front.pkl')
    # ---- nose badge, number plate and its holder (whole, not mirrored) ----
    c0 = CH['long'].inv(np.array([[-.814, 0, .552]])); c0[0, 0] = 0; X0, n0 = CH['long'].pos(c0)[0], CH['long'].nrm(c0)[0]; X0[1] = 0; n0[1] = 0; n0 = unit(n0); ex = np.array([0, -1., 0]); ey = np.cross(n0, ex); print('badge at', X0.round(3), 'normal', n0.round(2), 'up', ey.round(2))
    put(C_, 'badge', *emboss(mazda(), .0050, .0058, .0011, .002, 7, (X0+n0*.0006, ex, ey)), 55)
    tilt = np.radians(12); pn = np.array([-np.cos(tilt), 0, np.sin(tilt)]); pu = np.cross(pn, ex); pcn = np.array([-.8535, 0, .4505]); import shapely.geometry as sg
    rp = lambda w, h, r: sg.box(-w/2+r, -h/2+r, w/2-r, h/2-r).buffer(r, quad_segs=8)
    def numberplate(mesh, P0, pn, pu, ex):
        o = rp(.372, .100, .012); V, T = emboss(o, .0012, .0015, .006, .0015, 4, (P0, ex, pu)); k = len(mesh.m.get('plate', dict(V=[]))['V']); q = (V-P0)@np.c_[ex, pu]; P, N, t = facet(V, T, 50); uv = (P-P0)@np.c_[ex, pu]/[.372, .100]+.5; mesh.add('plate', P, N, t, uv)
        put(mesh, 'plateedge', *emboss(o.difference(rp(.364, .092, .009)), .0016, .0016, .004, 0., 4, (P0+pn*.0011, ex, pu)), 50)
        for s_ in (-1, 1): c = P0+ex*.107*s_+pu*.037; V, T = lathe([(0, .0062), (.0022, .0060), (.0034, .0045), (.0036, 1e-5)], 20, pn, c+pn*.001); put(mesh, 'steel', V, T, 40)
        V, T = box(P0-pn*.006, (.0035, .184, .046), np.c_[pn, ex, pu], .002); put(mesh, 'black', V, T, 30); V, T = box(P0-pn*.003+pu*.0535, (.0045, .155, .0035), np.c_[pn, ex, pu], .0015); put(mesh, 'trim', V, T, 30)
    numberplate(C_, pcn, pn, pu, ex); save(C_, 'frontc.pkl')
