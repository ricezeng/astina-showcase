"""Rear details: plate recess, lower blade, spoiler, wing -> rear.pkl (right half) ; plate, badges, exhaust tip -> rearc.pkl (whole)"""
import sys, time
from shell import *; import front as FR; from spoilers import hoop, visor; from scipy.ndimage import gaussian_filter1d
rc_ = CH['rear']; M = Mesh(); C_ = Mesh(); t1 = time.time(); Y = np.array([0, 1., 0]); lay = lambda *a, **k: FR.lay(*a, m=k.pop('m', M), **k)
def tailspot(arc, z, depth=0.):
    q = np.c_[np.broadcast_to(z, np.shape(arc)), arc]; P, N = rc_.pos(q), unit(rc_.nrm(q)*[1, 1, 0]); N[np.abs(P[:, 1]) < 1e-4, 1] = 0; return P-N*np.broadcast_to(depth, np.shape(arc))[:, None], N
def sheet(A, B_, mat, up): n = len(A); V = np.vstack([A, B_]); i = np.arange(n-1); T = np.vstack([np.c_[i, i+n, i+1], np.c_[i+1, i+n, i+1+n]]); T = orient(V, T, lambda c: np.broadcast_to(np.asarray(up, float), c.shape)); put(M, mat, V, T, 60)
def text2d(s, size, font='/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf', slant=0., track=0., wide=1.):
    """outline of a word as shapely polygons, height `size` (m), centred"""
    from fontTools.ttLib import TTFont; from fontTools.pens.recordingPen import DecomposingRecordingPen; import shapely.geometry as sg; from shapely.ops import unary_union
    f = TTFont(font, fontNumber=0) if font.endswith('ttc') else TTFont(font); gs, cm = f.getGlyphSet(), f.getBestCmap(); x = 0; out = []; cap = f['OS/2'].sCapHeight or 1400; k = size/cap
    for ch in s:
        g = gs[cm[ord(ch)]]; pen = DecomposingRecordingPen(gs); g.draw(pen); rings, cur = [], []
        for op, a in pen.value:
            if op == 'moveTo': cur = [a[0]]
            elif op == 'lineTo': cur.append(a[0])
            elif op == 'qCurveTo':
                p = [cur[-1]]+list(a); on = [p[0]]
                for i in range(1, len(p)-1): c = p[i]; e = p[i+1] if i == len(p)-2 else ((p[i][0]+p[i+1][0])/2, (p[i][1]+p[i+1][1])/2); s0 = cur[-1]; cur += [((1-t)**2*s0[0]+2*t*(1-t)*c[0]+t*t*e[0], (1-t)**2*s0[1]+2*t*(1-t)*c[1]+t*t*e[1]) for t in (.25, .5, .75, 1)]
            elif op == 'curveTo': s0 = cur[-1]; c1, c2, e = a; cur += [((1-t)**3*s0[0]+3*t*(1-t)**2*c1[0]+3*t*t*(1-t)*c2[0]+t**3*e[0], (1-t)**3*s0[1]+3*t*(1-t)**2*c1[1]+3*t*t*(1-t)*c2[1]+t**3*e[1]) for t in (.2, .4, .6, .8, 1)]
            elif op in ('closePath', 'endPath') and len(cur) > 2: rings.append(np.array(cur))
        P = None
        for r in sorted(rings, key=lambda r: -sg.Polygon(r).area): q = sg.Polygon(r).buffer(0); P = q if P is None else (P.difference(q) if P.contains(q.representative_point()) else P.union(q))
        if P is not None: out.append(shapely.transform(P, lambda a: np.c_[(a[:, 0]+x+a[:, 1]*slant)*k*wide, a[:, 1]*k]))
        x += g.width+track*cap
    U = unary_union(out); b = U.bounds; return shapely.transform(U, lambda a: a-[(b[0]+b[2])/2, (b[1]+b[3])/2])
def strokes(word, size, track, slant, w):
    """the car's own lettering, as in photo 6637: letters drawn with a pen of width w (all sizes as a share of the height)"""
    import shapely.geometry as sg; from shapely.ops import unary_union
    A = ([[(0, 0), (.27, .86), (.36, 1), (.54, 1), (.63, .86), (.90, 0)], [(.15, .30), (.75, .30)]], .90); S = ([[(0, 0), (.58, 0), (.70, .10), (.70, .40), (.60, .50), (.12, .50), (.02, .60), (.02, .90), (.12, 1), (.72, 1)]], .72); T = ([[(0, 1), (.72, 1)], [(.36, 1), (.36, 0)]], .72); I = ([[(0, 0), (0, 1)]], 0.); N = ([[(0, 0), (0, 1), (.52, 1), (.66, .86), (.66, 0)]], .66)
    three = ([[(0, 1), (1.45, 1), (1.62, .86), (1.62, .62), (1.45, .5), (.30, .5)], [(1.45, .5), (1.62, .38), (1.62, .14), (1.45, 0), (0, 0)]], 1.62); two = ([[(0, 1), (1.45, 1), (1.62, .86), (1.62, .62), (1.45, .5), (.17, .5), (0, .38), (0, 0), (1.66, 0)]], 1.66)
    x = 0; out = []; k = 1-w
    for ch in word:
        L, wide = {'A': A, 'S': S, 'T': T, 'I': I, 'N': N, '3': three, '2': two}[ch]; out += [sg.LineString([(x+a, w/2+b*k) for a, b in l]).buffer(w/2, cap_style='flat', join_style='mitre') for l in L]; x += wide+w+track
    U = unary_union(out).intersection(sg.box(-9, 0, 99, 1)); U = shapely.transform(U, lambda a: np.c_[a[:, 0]+a[:, 1]*slant, a[:, 1]]*size); b = U.bounds; return shapely.transform(U, lambda a: a-[(b[0]+b[2])/2, (b[1]+b[3])/2])
if __name__ == '__main__':
    # ---- plate recess ----
    rgr = Region('rear', (.42, .70), (0, .36)); pq = np.array([np.cos(np.radians(15)), 0, np.sin(np.radians(15))]); p0_ = np.array([3.3135, 0, .5555])-pq*.013; dp_ = lambda P: ((p0_-P)@pq)/np.maximum(rc_.nrm(rc_.inv(P))@pq, .35); print('recess floor', relief(M, rgr, lambda P: REC.d(P)+.001, lambda P: np.minimum(dp_(P), -.024-.010*np.clip(REC.d(P)/.03, 0, 1)), 'recess', maxd=.010, grid=.008, smooth=True))
    # ---- lower blade and the dark space round it ----
    sb, lb2 = uvl('slotBot'), uvl('lipBot'); a = np.linspace(0, .606, 70); zm_ = (np.interp(a, sb[:, 1], sb[:, 0])+np.interp(a, lb2[:, 1], lb2[:, 0]))/2-.006; X, N = tailspot(a, zm_, .016); X[0, 1] = 0; N[0] = [1, 0, 0]
    tp = np.interp(a, [0, .53, .606], [1, 1, .45]); prof = np.array([(-.0135, -.085), (-.0150, -.020), (-.0140, -.009), (-.0105, -.0025), (-.004, .0), (.003, -.001), (.0085, -.0055), (.0115, -.0135), (.0125, -.030), (.0105, -.085)]); V, T = sweep(X, N, np.vstack([prof, prof[:1]]), w=tp); C0 = X-N*.04; put(M, 'paint', V, orient(V, T, lambda c: c-C0[cKDTree(C0).query(c)[1]]), 45)
    z_up = np.interp(a, BR[:, 1], BR[:, 0]); A1, _ = tailspot(a, z_up, .024); A2, _ = tailspot(a, z_up, .11); A3 = np.c_[A2[:, :2], np.minimum(zm_+.010, A2[:, 2]-.004)]; sheet(A1, A2, 'well', (0, 0, -1)); sheet(A2, A3, 'well', (1, 0, 0))
    # ---- roof spoiler with the high brake light ----
    sf = even('spoilFront', (0, 2, 4))[0]; gy = g_.pos(sf)
    zs = lambda x, y: np.array([np.interp(a_, *(lambda L: (L[:, 0], L[:, 2]))((lambda R_: R_[np.isfinite(R_[:, 0]) & (R_[:, 2] > .9)])(CH['long'].P[int(round(b_/.004))]))) for a_, b_ in zip(x, y)])
    def grid(G_, mat, out, crease=40):          # skin through sections (stations, points, 3), facing the way out(c) points
        n, m = G_.shape[:2]; V = G_.reshape(-1, 3); i, j = np.meshgrid(np.arange(n-1), np.arange(m-1), indexing='ij'); q = (i*m+j).ravel(); T = np.vstack([np.c_[q, q+1, q+m], np.c_[q+1, q+m+1, q+m]]); put(M, mat, V, orient(V, T, out), crease)
    XF = np.interp(np.arange(0, .56, .004), np.r_[gy[:, 1], .497], np.r_[gy[:, 0], 2.3816]); XF = gaussian_filter1d(XF, 3, mode='nearest'); skin, under, Cr, Lo = visor(lambda q: np.interp(q, np.arange(0, .56, .004), XF), zs); cen = skin.mean(1)-[0, 0, .010]
    grid(skin, 'spoiler', lambda c: (c-cen[cKDTree(cen).query(c)[1]])*[1, .2, 1]); grid(under, 'black', lambda c: np.broadcast_to([.6, 0, -.8], c.shape))
    # high brake light and the cover beside it, in the upper half of the rear face
    yb = np.linspace(0, .2165, 28); on = lambda q, t: np.stack([np.interp(q, Cr[:, 1], (Cr+(Lo-Cr)*t)[:, k]) for k in range(3)], 1); Xb = on(yb, .39); nb = np.cross(np.gradient(Xb, axis=0), on(yb, .7)-on(yb, .1)); nb = unit(nb*np.sign(nb[:, :1])); half = np.where(yb > .213, .0045, .0066)[:, None]
    put(M, 'black', *sweep(Xb+nb*.0002, nb, [(.0084, 0), (.0084, .0007), (-.0084, .0007), (-.0084, 0), (.0084, 0)]), 30); put(M, 'brakelamp', *sweep(Xb[:-1]+nb[:-1]*.0003, nb[:-1], [(.0064, 0), (.0060, .0014), (0, .0020), (-.0060, .0014), (-.0064, 0), (.0064, 0)]), 30)
    pl = on(np.array([.262]), .40)[0]; put(M, 'black', *lathe([(0, .0082), (.0013, .0080), (.0015, .0066), (.0004, .0060), (.0004, 1e-5)], 24, nb[-1], pl), 40)
    # ---- rear wing ----
    G_, _, _ = hoop(); n, m = G_.shape[:2]; V = G_.reshape(-1, 3); V[(n-1)*m:, 1] = 0; i, j = np.meshgrid(np.arange(n-1), np.arange(m), indexing='ij'); i, j = i.ravel(), j.ravel(); j2 = (j+1) % m; T = np.vstack([np.c_[i*m+j, i*m+j2, (i+1)*m+j], np.c_[i*m+j2, (i+1)*m+j2, (i+1)*m+j]]); cen = G_.mean(1); T = orient(V, T, lambda c: c-cen[cKDTree(cen).query(c)[1]]); put(M, 'paint', V, T, 42); kk = np.array([(0, a_, a_+1) for a_ in range(1, m-1)]); put(M, 'paint', V, orient(V, kk, lambda c: np.broadcast_to([0, 0, -1.], c.shape)), 42)
    # foot: rounded shoe reaching inwards on the boot lid
    yy = np.linspace(0, 1, 34); Yf = .632-.142*yy; end = np.sqrt(np.clip(1-np.clip((yy-.62)/.38, 0, 1)**2.2, 0, 1))*np.sqrt(np.clip(1-np.clip((.10-yy)/.10, 0, 1)**2, 0, 1)); hw = (.100-.036*yy)*end; hh_ = (.030+.034*np.exp(-np.maximum(yy-.08, 0)/.16))*np.clip(1-np.clip((yy-.70)/.30, 0, 1)**2.4, 0, 1)**.5*np.sqrt(np.clip(1-np.clip((.10-yy)/.10, 0, 1)**2, 0, 1)); xc = 3.108+.006*yy; ph = np.linspace(0, np.pi, 23); G_ = []
    for a_ in range(34): q = np.c_[np.sign(np.cos(ph))*np.abs(np.cos(ph))**.75*max(hw[a_], 1e-4), np.sin(ph)**.8*max(hh_[a_], 1e-4)]; zb_ = zs(np.clip(xc[a_]+q[:, 0], 2.9, 3.225), np.full(23, min(Yf[a_], .58))); zb_ = np.minimum(zb_, 1.012)+np.clip(Yf[a_]-.585, 0, .1)*.22; G_.append(np.c_[xc[a_]+q[:, 0], np.full(23, Yf[a_]), zb_-.004+q[:, 1]])
    G_ = np.stack(G_); n, m = G_.shape[:2]; V = G_.reshape(-1, 3); i, j = np.meshgrid(np.arange(n-1), np.arange(m-1), indexing='ij'); q = (i*m+j).ravel(); T = np.vstack([np.c_[q, q+1, q+m], np.c_[q+1, q+m+1, q+m]]); cc_ = np.array([3.11, .57, .98]); put(M, 'paint', V, orient(V, T, lambda c: c-cc_), 60)
    Xs = snap((3.004, .645, 1.0)); ns = N4[KT.query(Xs)[1]][0]; put(M, 'rubber', *lathe([(-.004, .0085), (.008, .0078), (.011, .006), (.012, 1e-5)], 18, ns, Xs[0]), 40)
    save(M, 'rear.pkl')
    # ---- whole parts ----
    ex = np.array([0, 1., 0]); tl_ = np.radians(15); pn = np.array([np.cos(tl_), 0, np.sin(tl_)]); pu = np.cross(pn, ex); FR.C_ = C_; FR_np = np.array([3.3135, 0, .5555])
    import shapely.geometry as sg
    rp = lambda w, h, r: sg.box(-w/2+r, -h/2+r, w/2-r, h/2-r).buffer(r, quad_segs=8)
    V, T = emboss(rp(.372, .100, .012), .0012, .0015, .006, .0015, 4, (FR_np, ex, pu)); P, N, t = facet(V, T, 50); C_.add('plate', P, N, t, (P-FR_np)@np.c_[ex, pu]/[.372, .100]+.5); put(C_, 'plateedge', *emboss(rp(.372, .100, .012).difference(rp(.364, .092, .009)), .0016, .0016, .004, 0., 4, (FR_np+pn*.0011, ex, pu)), 50)
    for s_1 in (-1, 1): put(C_, 'steel', *lathe([(0, .0062), (.0022, .0060), (.0034, .0045), (.0036, 1e-5)], 20, pn, FR_np+ex*.107*s_1+pu*.037+pn*.001), 40)
    V, T = box(FR_np-pn*.007, (.0045, .184, .046), np.c_[pn, ex, pu], .002); put(C_, 'black', V, T, 30)
    def onpanel(center):   # flat drawing -> red panel surface
        uv0 = rc_.inv(snap(center))[0]; s0 = 1. if center[1] >= 0 else -1.
        def f(q): yv = center[1]+q[:, 0]; uv = np.c_[uv0[0]+q[:, 1]*(rc_.nrm(uv0[None])[0] @ np.array([1., 0, 0])), np.abs(yv)]; P, N = rc_.pos(uv), rc_.nrm(uv); sg_ = np.where(yv >= 0, 1., -1.); return P*np.c_[np.ones(len(P)), sg_, np.ones(len(P))], N*np.c_[np.ones(len(P)), sg_, np.ones(len(P))]
        return f
    put(C_, 'badge', *emboss(mazda(.076, .062), .0048, .0056, .0011, .002, 7, onpanel((3.312, 0., .873))), 55)
    for word, size, track, slant, w, long, at_ in (('ASTINA', .0167, .10, .13, .20, .0732, (3.31, -.3533, .8093)), ('323', .0102, .26, .10, .27, .0452, (3.30, -.4125, .8056))):
        U = strokes(word, size, track, slant, w); b_ = U.bounds; U = shapely.transform(U, lambda a: a*[long/(b_[2]-b_[0]), 1]); put(C_, 'silver', *emboss(U, .0026, .0008, .0012, .0008, 3, onpanel(at_)), 40); put(C_, 'black', *emboss(U.buffer(.0013), .0010, .0003, .0020, .0008, 2, onpanel(at_)), 40)
    Xk = onpanel((3.309, .218, .889))(np.zeros((1, 2))); put(C_, 'black', *lathe([(-.001, .0095), (.0012, .0092), (.0016, .0080), (.0016, .0070)], 24, Xk[1][0], Xk[0][0]), 40); put(C_, 'chrome', *lathe([(-.001, .0072), (.0008, .0070), (.0010, 1e-5)], 24, Xk[1][0], Xk[0][0]), 40)
    # exhaust tip (left side)
    ax_ = unit(np.array([1., -.06, -.10])); put(C_, 'exhaust', *lathe([(-.50, .022), (-.10, .022), (-.085, .0255), (.0, .0258), (.0010, .0250)], 48, ax_, (3.191, -.366, .256)), 35); put(C_, 'soot', *lathe([(.0010, .0250), (.0, .0238), (-.085, .0232)], 48, ax_, (3.191, -.366, .256)), 35); put(C_, 'well', *lathe([(-.085, .0236), (-.0851, 1e-5)], 24, ax_, (3.191, -.366, .256)), 35)
    save(C_, 'rearc.pkl')
