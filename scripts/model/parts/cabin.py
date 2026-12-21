"""Interior -> cabin.pkl (right half, mirrored) ; cabinc.pkl (whole) ; swheel.pkl (steering wheel round its own centre, axis = local y towards the driver)"""
import sys
from shell import *; from misc import grid, fan, bar, se; from rear import text2d; import shapely.geometry as sg; from scipy.interpolate import PchipInterpolator as PI; from scipy.ndimage import gaussian_filter1d as gf
M, C_, SW = Mesh(), Mesh(), Mesh(); V3 = lambda *a: np.array(a, float)
def inner(reg, f, lift, mat, ang=7., maxd=.03):
    t = Mesh(); panel2(t, reg, f, gap=0., r=1e-5, flange=False, mat=mat, lift=-lift, ang=ang, maxd=maxd); d = t.done()[mat]; M.add(mat, d['V'], -d['N'], d['T'][:, ::-1], d['U']); print('inner', mat, len(d['T']))
def uvput(m, mat, V, T, U, crease=60):   # keeps texture coordinates (no splitting by crease): smooth normals
    V, T = np.asarray(V, float), np.asarray(T, int); e = np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]); N = np.zeros_like(V); [np.add.at(N, T[:, k], e) for k in range(3)]; m.add(mat, V, unit(N), T, np.asarray(U, float))
def cushion(m, X, N, w, t, bol, crown=.012, ins=(.12, .90), iw=.60, nu=45, nv=46, e=2.6, side=V3(0, 1, 0), mats=('cloth', 'seatinsert'), split=True):
    """padded part: X = middle line of the sitting surface, N = its direction, w width, t thickness, bol = height of the side bolsters (all given at the points X)"""
    X, N = np.asarray(X, float), unit(np.asarray(N, float)); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=1))]; s = np.r_[0, .004, .012, .025, .045, np.linspace(.07, .93, nv-10), .955, .975, .988, .996, 1]*L[-1]; s[np.abs(s-ins[0]*L[-1]).argmin()] = ins[0]*L[-1]; s[np.abs(s-ins[1]*L[-1]).argmin()] = ins[1]*L[-1]; f = lambda a: PI(L, np.broadcast_to(np.asarray(a, float), len(L)))(s); P = np.stack([PI(L, X[:, k])(s) for k in range(3)], 1); Q = unit(np.stack([PI(L, N[:, k])(s) for k in range(3)], 1)); w, t, bol = f(w), f(t), f(bol); q = np.clip(s/L[-1], 0, 1); en = (1-np.abs(2*q-1)**14)**(1/3.2); en[[0, -1]] = .02
    u = np.linspace(-1, 1, nu); u[np.abs(u-iw).argmin()] = iw; u[np.abs(u+iw).argmin()] = -iw; G = []; B = []
    for k in range(len(s)):
        a = np.abs(u); h = crown*(1-a**2)+bol[k]*np.clip((a-iw+.06)/.28, 0, 1)**2*(3-2*np.clip((a-iw+.06)/.28, 0, 1)); seam = -.006*np.exp(-((a-iw)/.022)**2); edge = (1-np.clip((a-.80)/.20, 0, 1)**2.4)**.5; top = (h+seam+t[k]*.5)*edge-t[k]*.5; top = top-(1-en[k])*(t[k]*.5+h); hw = w[k]/2*(en[k]*.06+.94); G.append(P[k]+side*(u*hw)[:, None]+Q[k]*top[:, None]); v = np.linspace(1, -1, 15); bt = -t[k]*.5-t[k]*.5*(1-np.abs(v)**3.5)**.6*en[k]; B.append(P[k]+side*(v*hw)[:, None]+Q[k]*bt[:, None])
    G, B = np.stack(G), np.stack(B); n, c = G.shape[:2]; V = G.reshape(-1, 3); i, j = np.meshgrid(np.arange(n-1), np.arange(c-1), indexing='ij'); i, j = i.ravel(), j.ravel(); r = i*c+j; T = np.vstack([np.c_[r, r+1, r+c], np.c_[r+1, r+c+1, r+c]]); d = np.repeat(Q, c, 0); T = orient(V, T, lambda x: d[cKDTree(V).query(x)[1]]); U = np.c_[np.tile(u, n)*np.repeat(w/2, c), np.repeat(s, c)]; e_ = np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]); Nn = np.zeros_like(V); [np.add.at(Nn, T[:, k], e_) for k in range(3)]; Nn = unit(Nn); iq, jq = np.r_[i, i], np.r_[j, j]; uc = np.abs((u[jq]+u[jq+1])/2); qc = (q[iq]+q[iq+1])/2; g = (uc < iw)   # whole quads
    g = g & (qc > ins[0]) & (qc < ins[1]) & split
    for mt, z in ((mats[0], ~g), (mats[1], g)):
        if z.any(): m.add(mt, V, Nn, T[z], U)
    n, c = B.shape[:2]; V = B.reshape(-1, 3); i, j = np.meshgrid(np.arange(n-1), np.arange(c-1), indexing='ij'); r = (i*c+j).ravel(); T = np.vstack([np.c_[r, r+1, r+c], np.c_[r+1, r+c+1, r+c]]); d2 = np.repeat(Q, c, 0); put(m, mats[0], V, orient(V, T, lambda x: -d2[cKDTree(V).query(x)[1]]), 60)
def rbox(m, mat, c, half, R=np.eye(3), e=5., nz=7, rnd=.35, crease=50):
    """soft box: superellipse outline, rounded top and bottom; R columns = axes, third one = up"""
    c, R = np.asarray(c, float), np.asarray(R, float); q = superellipse(half[0], half[1], e, 64); lv = [(-1, .02), (-1, 1-rnd*.5), (-1+rnd*.35, 1-rnd*.1), (-1+rnd*.8, 1), (1-rnd*.8, 1), (1-rnd*.35, 1-rnd*.1), (1-rnd*.08, 1-rnd*.32), (1, 1-rnd*.62), (1, .02)]; G = np.stack([c+np.c_[q*k, np.full(64, z*half[2])]@R.T for z, k in lv]); V, T = grid(G, cen=c); return put(m, mat, V, T, crease)
def plate(m, mat, poly, H, R_, fr, step=.004, base=.002, lv=3, crease=40): V, T = emboss(poly, H, R_, step, base, lv, fr); o, ex, ey = fr; nn = np.cross(ex, ey); return put(m, mat, V, orient(V, T, lambda c: np.broadcast_to(nn, c.shape)), crease)
def rrect(w, h, r, k=7):
    r = min(r, w/2-1e-5, h/2-1e-5); a = np.linspace(0, np.pi/2, k); o = [np.c_[cx+r*np.cos(a+q), cy+r*np.sin(a+q)] for cx, cy, q in ((w/2-r, h/2-r, 0), (-w/2+r, h/2-r, np.pi/2), (-w/2+r, -h/2+r, np.pi), (w/2-r, -h/2+r, 1.5*np.pi))]; return np.vstack(o)
def slabmesh(w, h, r, H, R_, base, fr, wrap=None, nx=1):
    """raised rounded rectangle with evenly matched rings; fr = (origin, ex, ey) or a function (u, v) -> point, normal"""
    a = np.linspace(0, np.pi/2, 5); lv = [(0, -base)]+[(R_*(1-np.cos(t)), H*np.sin(t)) for t in a]; rings = []
    sub = lambda q, n: q if n == 1 else np.vstack([q[i]+(q[(i+1) % len(q)]-q[i])*k/n for i in range(len(q)) for k in range(n if np.linalg.norm(q[(i+1) % len(q)]-q[i]) > .03 else 1)])
    q0 = rrect(w, h, r); big = [np.linalg.norm(q0[(i+1) % len(q0)]-q0[i]) > .03 for i in range(len(q0))]
    def ring(d):
        q = rrect(w-2*d, h-2*d, max(r-d, .0004)); return np.vstack([q[i]+(q[(i+1) % len(q)]-q[i])*k/nx for i in range(len(q)) for k in range(nx if big[i] else 1)])
    P = []
    for d, z in lv:
        q = ring(d)
        if callable(fr): X, N = fr(q); P.append(X+N*z)
        else: o, ex, ey = fr; nn = np.cross(ex, ey); P.append(o+q[:, :1]*ex+q[:, 1:]*ey+nn*z)
    q = ring(lv[-1][0]); 
    for s_ in ((.66, .33, .01) if callable(fr) else (.01,)):
        if callable(fr): X, N = fr(q*s_); P.append(X+N*lv[-1][1])
        else: P.append(o+q[:, :1]*s_*ex+q[:, 1:]*s_*ey+nn*lv[-1][1])
    G = np.stack(P); n, m = G.shape[:2]; V = G.reshape(-1, 3); i, j = np.meshgrid(np.arange(n-1), np.arange(m), indexing='ij'); i, j = i.ravel(), j.ravel(); j2 = (j+1) % m; e = np.arange(m); last = (n-1)*m    # the fan closes the middle
    return np.vstack([V, V[last:].mean(0)]), np.vstack([np.c_[i*m+j, i*m+j2, (i+1)*m+j], np.c_[i*m+j2, (i+1)*m+j2, (i+1)*m+j], np.c_[last+e, last+(e+1) % m, np.full(m, n*m)]])
rr_ = lambda w, h, r: sg.box(-w/2+r, -h/2+r, w/2-r, h/2-r).buffer(r, quad_segs=6)
# ================= steering wheel (local: x = driver's right, y = towards the driver, z = up in the wheel plane) =================
def swheel():
    m = SW; Rm = .1590; th = np.linspace(0, 2*np.pi, 145)[:-1]; ph = np.linspace(0, 2*np.pi, 21)[:-1]; G = []
    for a in th:
        deg = (np.degrees(a)+180) % 360-180; bump = sum(np.exp(-((((deg-c+180) % 360)-180)/13)**2) for c in (0, 180, -90)); ra, rb = .0150+.0016*bump, .0158+.0010*bump; G.append(np.c_[(Rm-.0010*bump+ra*np.cos(ph))*np.cos(a), rb*np.sin(ph), (Rm-.0010*bump+ra*np.cos(ph))*np.sin(a)])
    G = np.stack(G); n, c = G.shape[:2]; V = G.reshape(-1, 3); i, j = np.meshgrid(np.arange(n), np.arange(c), indexing='ij'); i, j = i.ravel(), j.ravel(); i2, j2 = (i+1) % n, (j+1) % c; T = np.vstack([np.c_[i*c+j, i2*c+j, i*c+j2], np.c_[i*c+j2, i2*c+j, i2*c+j2]]); cc = np.c_[np.cos(th), 0*th, np.sin(th)]*Rm; T = orient(V, T, lambda x: x-cc[cKDTree(cc).query(x)[1]]); ang_ = np.degrees(np.arctan2(V[T].mean(1)[:, 2], V[T].mean(1)[:, 0])); seg = np.r_[i, i]; y_ = np.abs(np.degrees((seg+.5)*2*np.pi/n)-90) < 3.9; U = np.c_[np.repeat(th, c)*Rm, np.tile(ph, n)*.0155]; e_ = np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]); N = np.zeros_like(V); [np.add.at(N, T[:, k], e_) for k in range(3)]; m.add('leather', V, unit(N), T[~y_], U); m.add('yellow', V, unit(N), T[y_], U)
    # stitching on the inside of the rim, on the side facing the dash
    for k in range(0, 120): a = 2*np.pi*k/120; d = V3(np.cos(a), 0, np.sin(a)); p0 = d*(Rm-.0150)+V3(0, -.0035, 0); t_ = V3(-np.sin(a), 0, np.cos(a)); put(m, 'stitch', *box(p0, (.0022, .0007, .0007), np.c_[unit(t_+V3(0, .7, 0)), d, np.cross(unit(t_+V3(0, .7, 0)), d)], .0003), 30) if min(abs(((np.degrees(a)-c+180) % 360)-180) for c in (0, 180, 270)) > 11 else None
    dep = PI([0, .036, .050, .085, .125, .1455, .16], [-.0700, -.0700, -.0690, -.0420, -.0140, -.0060, -.0050])
    for c in (0, 180, 270):
        a = np.radians(c); d = V3(np.cos(a), 0, np.sin(a)); s = V3(-np.sin(a), 0, np.cos(a)); hw = lambda r: np.interp(r, [.03, .050, .085, .130, .15], [.0215, .0200, .0175, .0185, .020]); shp = sg.Polygon([(r, hw(r)) for r in np.linspace(.030, .1460, 24)]+[(r, -hw(r)) for r in np.linspace(.1460, .030, 24)]); 
        for r, q in ((.074, .0072), (.0985, .0060)): shp = shp.difference(sg.Point(r, 0).buffer(q, quad_segs=8))
        V, T = emboss(shp, .0016, .0008, .0035, .0016, 3, lambda q: (np.stack([d*r+s*v+V3(0, float(dep(r)), 0) for r, v in q]), np.stack([unit(V3(0, 1, 0)-d*float(dep.derivative()(r))) for r, v in q]))); put(m, 'spoke', V, orient(V, T, lambda x: np.broadcast_to([0, 1., 0], x.shape)), 35)
        Vb = V.copy(); Vb[:, 1] -= .0030; put(m, 'spoke', Vb, orient(Vb, T, lambda x: np.broadcast_to([0, -1., 0], x.shape)), 35)
        # leather sleeve where the spoke meets the rim
        S_ = []
        for r, w_, t_ in ((.1135, .0185, .0030), (.1150, .0200, .0062), (.120, .0208, .0076), (.130, .0225, .0090), (.140, .0262, .0108), (.1485, .0330, .0125), (.1560, .0400, .0120)): q = superellipse(w_, t_, 3., 30); S_.append(np.stack([d*r+s*a_+V3(0, float(dep(r))*(1-np.clip((r-.135)/.02, 0, 1)*.6)+b_, 0) for a_, b_ in q]))
        V, T = grid(np.stack(S_)); put(m, 'leather', V, T, 60); put(m, 'leather', *fan(S_[0], -d), 60)
    ax = (0, 1, 0); put(m, 'spoke', *lathe([(-.0760, .0400), (-.0695, .0405), (-.0685, .0398)], 64, ax), 40); put(m, 'blackgloss', *lathe([(-.0685, .0398), (-.0640, .0392), (-.0622, .0378), (-.0620, .0285), (-.0600, .0272), (-.0575, .0262)], 64, ax), 40); put(m, 'blackgloss', *lathe([(-.0575, .0262), (-.0555, .0235), (-.0530, .0150), (-.0520, 1e-5)], 64, ax), 60)
    for k in range(6): a = np.radians(60*k+30); put(m, 'chrome', *lathe([(-.0625, .0036), (-.0600, .0034), (-.0592, .0024), (-.0604, .0017), (-.0604, 1e-5)], 14, ax, (.0338*np.cos(a), 0, .0338*np.sin(a))), 35)
    dome = lambda q: (np.c_[q[:, 0], -.0521-.0036*(np.hypot(*q.T)/.0235)**2, q[:, 1]], np.broadcast_to([0, 1., 0], (len(q), 3))); lg_ = text2d('SAAS', .0088, '/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf', track=.02, wide=.92); ov = sg.Polygon(superellipse(.0172, .0098, 2.2, 60)).difference(sg.Polygon(superellipse(.0158, .0084, 2.2, 60)))
    for shp in (lg_, ov): V, T = emboss(shp, .0005, .0003, .0008, .0006, 2, dome); put(m, 'logored', V, orient(V, T, lambda x: np.broadcast_to([0, 1., 0], x.shape)), 40)
    save(m, 'swheel.pkl')
# wheel in the car: centre, axis towards the driver
WC = V3(1.000, .360, .790); TA = np.radians(24); WN = V3(np.cos(TA), 0, np.sin(TA)); WU = V3(-np.sin(TA), 0, np.cos(TA)); WX = V3(0, 1, 0); loc = lambda p: WC+np.asarray(p, float)[..., 0:1]*WX+np.asarray(p, float)[..., 1:2]*WN+np.asarray(p, float)[..., 2:3]*WU
if __name__ == '__main__':
    swheel()
    # ================= inner shell: doors, pillars, roof =================
    g1 = Region('girth', (.34, 2.95), (0, 1.02)); g2 = Region('girth', (.42, 2.30), (.80, 1.64))
    inner(g1, lambda P: np.minimum(np.minimum(I_in.d(P)+.012, wsTop_b.d(P)-.012), hatchTop_f.d(P)-.01), .026, 'headliner', 6.)
    inner(g1, lambda P: np.minimum(np.minimum(-W_(P)+.010, belt_up.d(P)+.02), np.minimum(-I_in.d(P)+.016, np.minimum(P[:, 0]-.36, 2.93-P[:, 0]))), .022, 'dash', 7.)
    inner(g2, lambda P: np.minimum(np.minimum(belt_dn.d(P)+.018, P[:, 2]-.290), np.minimum(P[:, 0]-.455, 2.262-P[:, 0])), .062, 'dash', 8.)
    # from the front edge of the dash to the windscreen, just inside the glass
    ease = lambda q: (lambda k: k*k*(3-2*k))(np.clip(q, 0, 1)); lg = CH['long']; w = shift('long', along(cowl_b.uv, 70), (.6, .2, 1.13), .012); top = lg.pos(w)-lg.nrm(w)*.0055; top = top[np.isfinite(top).all(1)]
    def tuck(G, lim):       # keeps the dash under the windscreen: at least lim below the body surface
        q = np.asarray(G, float).reshape(-1, 3).copy(); s_ = np.where(q[:, 1] < 0, -1., 1.); q[:, 1] *= s_; m = (q[:, 0] < .64) & (q[:, 2] > .80); k = KT.query(q[m])[1]; q[m] -= N4[k]*np.clip(((q[m]-V4[k])*N4[k]).sum(1)+lim, 0, .08)[:, None]; q[:, 1] *= s_; return q.reshape(np.shape(G))
    dy = np.minimum(top[:, 1], .698)
    edge = np.c_[np.interp(dy, [0, .30, .40, .49, .59, .70], [.215, .225, .240, .266, .318, .420])-(1-ease((.700-dy)/.03))*.030, dy, np.full(len(dy), .8845)]
    G = np.stack([tuck(edge+[.030, 0, -.008], .022), tuck(edge+[.004, 0, 0], .012), tuck(edge*.55+top*.45-[0, 0, .002], .008), top], 1); V, T = grid(G, closed=False); put(M, 'dash', V, orient(V, T, lambda c: np.broadcast_to([0, 0, 1.], c.shape)), 60)
    # cover on the inside of the mirror triangle, curving out to the glass at its rear edge
    sl = lambda P: .739+(P[:, 2]-.90)*.10-P[:, 0]; t = Mesh(); relief(t, Region('girth', (.44, .80), (.60, 1.0)), lambda P: np.minimum(W_(P)+.012, sl(P)), lambda P: -.0062-.0125*ease(sl(P)/.018), 'dash', maxd=.012, grid=.009, smooth=True); d = t.done()['dash']; M.add('dash', d['V'], -d['N'], d['T'][:, ::-1], d['U'])
    # inside of the tailgate: a frame from the headliner round the rear window, down behind the parcel shelf
    window = lambda P: rmin(glassB_f.d(P)-.022, hatch_in.d(P)-.022, P[:, 0]-2.585, r=.05); frame = lambda P: np.minimum(np.minimum(np.minimum(hatchTop_b.d(P)+.060, hatch_in.d(P)+.012+.06*ease((P[:, 0]-2.92)/.10)), np.minimum(P[:, 2]-.90, P[:, 0]-1.5)), -window(P))
    t = Mesh(); relief(t, Region('long', (0, .74), (-1.5, 2.2)), frame, lambda P: (lambda up, d: d+(-.0048-d)*up)(ease((.095-np.abs(glassB_f.d(P)))/.07)*ease((P[:, 0]-2.75)/.10), -.034+.011*ease((P[:, 0]-2.60)/.20)), 'dash', maxd=.03, grid=.04, smooth=True); d = t.done()['dash']; d['V'][np.abs(d['V'][:, 1]) < .002, 1] = -.0006; M.add('dash', d['V'], -d['N'], d['T'][:, ::-1], d['U'])
    def side(x, z, off): # exact x and z on the door skin, then inwards
        uv = g_.inv(snap((x, .80, z))); e = 1e-3
        for _ in range(8):
            p = g_.pos(uv)[0]; a = (g_.pos(uv+[e, 0])-g_.pos(uv-[e, 0]))[0]/(2*e); b = (g_.pos(uv+[0, e])-g_.pos(uv-[0, e]))[0]/(2*e); J = np.array([[a[0], b[0]], [a[2], b[2]]]); d = np.linalg.solve(J, [x-p[0], z-p[2]]); uv = uv+np.clip(d, -.02, .02)
            if np.abs(d).max() < 1e-6: break
        p, n = g_.pos(uv)[0], g_.nrm(uv)[0]; return p-n*off, n
    def carry(uv, prof, mat, n=60, crease=50):       # strip that follows a body line inside the car: prof = (sideways towards `to`, inwards)
        uv = along(uv, n); G = np.stack([(lambda w: g_.pos(w)-g_.nrm(w)*i)(shift('girth', uv, to, d) if d else uv) for d, i in prof], 1); ok = np.isfinite(G).all((1, 2)); V, T = grid(G[ok], closed=False); c0 = G[ok].mean(1); put(M, mat, V, orient(V, T, lambda c: c-(c0+V3(0, .06, 0))[cKDTree(c0).query(c)[1]]), crease); return G[ok]
    def oncard(cx, cz, off=.0625):      # flat drawing (forwards, up) on the door card, facing inwards
        def f(q): r = [side(cx-a, cz+b, off) for a, b in q]; return np.stack([p for p, _ in r]), -np.stack([n for _, n in r])
        return f
    cpoly = lambda w, h, r: rr_(w, h, r)
    # window sills: from the top of the door cards to the glass
    bl = cutuv('girth', uvl('belt'), lambda P: np.minimum(P[:, 0]-.50, 2.262-P[:, 0])); to = (1.5, .64, 1.1); carry(bl, [(.010, .0640), (.0185, .0625), (.0225, .0560), (.0235, .0400), (.0190, .0180), (.0150, .0020)], 'dash', 90)
    # trim beside the rear seat, from the door to the back of the parcel shelf. It bulges over the wheel arch and the strut
    bz = lambda x: float(np.interp(x, BZ[:, 0], BZ[:, 2])); BZ = g_.pos(uvl('belt')); BZ = BZ[np.argsort(BZ[:, 0])]; xs = np.r_[2.198, np.arange(2.212, 2.93, .0155)]
    def qt(x, z):
        P = side(x, z, .0625)[0]; y = min(P[1], float(np.interp(x, [2.20, 2.26, 2.32, 2.50, 2.66], [.80, .700, .662, .640, .625]))); wheel, strut = ease((.450-np.hypot(x-2.604, z-.288))/.095), ease((.190-abs(x-2.575))/.095)*ease((.915-z)/.115); P[1] = y+min(.485-y, 0)*(1-(1-wheel)*(1-strut)); return P
    G = np.stack([np.stack([qt(x, z) for z in np.r_[.330, np.arange(.36, .885, .0165), bz(x)+.004]]) for x in xs]); V, T = grid(G, closed=False); put(M, 'dash', V, orient(V, T, lambda c: np.broadcast_to([-.3, -1., 0], c.shape)), 85)
    tp = [qt(x, bz(x)+.004) for x in xs]; gl = [side(x, bz(x)+.016, .003)[0] for x in xs]; G = np.stack([np.stack([a+(b-a)*q+V3(0, 0, .014*np.sin(np.pi*min(q*1.6, 1))*(1-q)) for q in (0, .06, .16, .35, .7, 1)]) for a, b in zip(tp, gl)]); V, T = grid(G, closed=False); put(M, 'dash', V, orient(V, T, lambda c: np.broadcast_to([0, 0, 1.], c.shape)), 50)
    # pillar between the doors, with the belt guide
    up_ = lambda P: np.minimum(P[:, 2]-.885, win_dn.d(P)+.030); pF, pR = [along(cutuv('girth', uvl(k), up_), 40) for k in ('pilF', 'pilR')]; pF = pF if g_.pos(pF[:1])[0, 2] < g_.pos(pF[-1:])[0, 2] else pF[::-1]; pR = pR if g_.pos(pR[:1])[0, 2] < g_.pos(pR[-1:])[0, 2] else pR[::-1]; on = lambda p: np.vstack([p, p[-1]+unit(p[-1]-p[-5])*np.linspace(.006, .048, 8)[:, None]]); pF, pR = on(pF), on(pR); sink = np.r_[np.ones(40), 1-.62*ease(np.linspace(.1, 1, 8))][:, None]; a_ = shift('girth', pF, (1.0, .66, 1.1), .022); b_ = shift('girth', pR, (2.3, .66, 1.1), .040)
    G = np.stack([(lambda w: g_.pos(w)-g_.nrm(w)*i*sink)(a_*(1-q)+b_*q) for q, i in ((0, .002), (0, .030), (.03, .036), (.12, .0400), (.5, .0425), (.88, .0400), (.97, .036), (1, .030), (1, .002))], 1); V, T = grid(G, closed=False); put(M, 'dash', V, orient(V, T, lambda c: c-(G.mean(1)+V3(0, .05, 0))[cKDTree(G.mean(1)).query(c)[1]]), 50); print('pillar x', G[0, 4].round(3), G[-1, 4].round(3)); PIL = G[:40, 4]
    for cx, w in ((1.04, .60), (1.86, .42)):
        V, T = slabmesh(w, .155, .055, .010, .014, .004, oncard(cx, .800), nx=8); put(M, 'doorcloth', V, orient(V, T, lambda c: np.broadcast_to([0, -1., 0], c.shape)), 60)
        S_ = []                                             # arm rest
        for k, q in ((-.5, .55), (-.47, .9), (-.36, 1.), (.2, 1.), (.40, .86), (.47, .6), (.5, .25)): x = cx+.02+k*w*.98; p, n = side(x, .675, .060); e1 = superellipse(.052*q, .030, 3.2, 26); S_.append(np.c_[np.full(26, x), p[1]-.020*q+e1[:, 0]*.7, p[2]+e1[:, 1]])
        V, T = grid(np.stack(S_)); put(M, 'dash', V, T, 50); put(M, 'dash', *fan(S_[0], (-1, 0, 0)), 50); put(M, 'dash', *fan(S_[-1], (1, 0, 0)), 50)
        V, T = slabmesh(w*.62, .085, .03, .003, .003, .004, oncard(cx+.06, .500, .0650), nx=8); put(M, 'black', V, orient(V, T, lambda c: np.broadcast_to([0, -1., 0], c.shape)), 40)
        hx = cx-w*.33; p, n = side(hx, .765, .076); q = superellipse(.042, .020, 3., 30); put(M, 'black', *(lambda V, T: (V, orient(V, T, lambda c: np.broadcast_to([0, -1., 0], c.shape))))(*fan(np.c_[p[0]+q[:, 0], np.full(30, p[1]), p[2]+q[:, 1]], (0, -1, 0))), 40); bar(M, 'chrome', [p+V3(.030, -.004, 0), p+V3(0, -.010, .001), p+V3(-.022, -.006, 0)], (0, -1, 0), [.016, .020, .022], .006, n=12)
    p, n = side(.72, .475, .063); put(M, 'black', *lathe([(0, .082), (.006, .080), (.008, .074), (.005, .071), (.005, 1e-5)], 40, -n, p), 40)
    # floor, tunnel side, sill, footwell, rear floor
    fx = np.array([.36, .42, .50, .62, 1.0, 1.5, 1.92, 1.97, 2.10]); fz = np.array([.50, .38, .315, .290, .285, .285, .290, .40, .42]); yo = np.array([.13, .22, .30, .50, .62, .690, .735, .775]); G = np.stack([np.stack([np.r_[x, y, z+(.060 if y > .76 else .050 if y > .70 else (.012 if y > .68 else 0))] for y in yo]) for x, z in zip(fx, fz)]); V, T = grid(G, closed=False); put(M, 'carpet', V, orient(V, T, lambda c: np.broadcast_to([0, 0, 1.], c.shape)), 40)
    ty = [(0, .425), (.085, .425), (.125, .40), (.14, .30), (.142, .28)]; G = np.stack([np.stack([V3(x, y, np.interp(x, [.36, .70, 1.0, 1.9, 2.1], [.60, .50, .425, .400, .43])/.425*z if z > .31 else z) for y, z in ty]) for x in np.linspace(.36, 2.1, 24)]); V, T = grid(G, closed=False); put(M, 'carpet', V, orient(V, T, lambda c: np.broadcast_to([0, .5, 1.], c.shape)), 60)
    G = np.stack([np.stack([V3(.355, y, z) for y in (0, .3, w)]) for z, w in ((.26, .78), (.6, .78), (.75, .765), (.83, .73), (.90, .67))]);          # stays inside the front wings
    V, T = grid(G, closed=False); put(M, 'well', V, orient(V, T, lambda c: np.broadcast_to([1., 0, 0], c.shape)), 40)
    G = np.stack([np.stack([V3(x, y, .26), V3(x, y, .55), V3(x, y, .80), V3(x, top, .895)]) for x, y, top in ((.355, .700, .650), (.46, .715, .694), (.58, .765, .706))]); V, T = grid(G, closed=False); put(M, 'carpet', V, orient(V, T, lambda c: np.broadcast_to([0, -1., 0], c.shape)), 60)   # leans in at the top, inside the bodywork
    G = np.stack([np.stack([V3(x, y, z) for y in (0, .3, .56, .62)]) for x, z in ((2.60, .955), (2.64, .970), (2.80, .980), (3.02, .972), (3.06, .955))]); V, T = grid(G, closed=False); put(M, 'dash', V, orient(V, T, lambda c: np.broadcast_to([0, 0, 1.], c.shape)), 60)
    mp = sg.Polygon([(-.215, -.28), (-.20, .25), (-.10, .33), (.16, .33), (.20, .24), (.215, -.28)]).buffer(.03).buffer(0); plate(M, 'mat', mp, .006, .005, (V3(.80, .40, .288), V3(0, 1, 0), V3(-1, 0, 0)), .03, .002, 2)
    # ================= seats =================
    ys = .365
    cushion(M, [(1.065, ys, .425), (1.10, ys, .475), (1.18, ys, .492), (1.36, ys, .466), (1.50, ys, .448), (1.575, ys, .452)], [(-1, 0, .55), (-.45, 0, 1), (-.02, 0, 1), (.12, 0, 1), (.10, 0, 1), (.0, 0, 1)], [.47, .49, .50, .515, .50, .46], [.12, .15, .16, .16, .15, .13], [.006, .016, .030, .036, .034, .02], ins=(.13, .95), iw=.60)
    bx, bz = np.array([1.560, 1.585, 1.622, 1.680, 1.745, 1.790, 1.812]), np.array([.430, .500, .620, .780, .920, .995, 1.030]); cushion(M, np.c_[bx, np.full(7, ys), bz], [(-1, 0, .30), (-1, 0, .28), (-1, 0, .22), (-1, 0, .33), (-1, 0, .40), (-.9, 0, .55), (-.5, 0, 1)], [.44, .48, .515, .515, .480, .43, .36], [.12, .13, .135, .125, .105, .09, .07], [.012, .030, .048, .046, .026, .010, .004], ins=(.06, .80), iw=.58)
    hr = np.c_[superellipse(.130, .046, 2.8, 80)]; tb = unit(V3(.30, 0, 1)); fb = unit(np.cross(V3(0, 1, 0), tb)); S_ = []
    zk = np.array([(-.088, .10), (-.087, .62), (-.078, .86), (-.055, .97), (-.02, 1.), (.02, 1.), (.052, .95), (.073, .82), (.084, .60), (.087, .10)])
    for z, k in PI(np.arange(10), zk)(np.linspace(0, 9, 28)): S_.append(V3(1.850, ys, 1.128)+np.c_[hr[:, 0]*k]*V3(0, 1, 0)+np.c_[hr[:, 1]*(k**.6)]*fb+tb*z)
    V, T = grid(np.stack(S_)); put(M, 'cloth', V, T, 70)
    for s_ in (-.055, .055): bar(M, 'chrome', [V3(1.806, ys+s_, 1.000), V3(1.830, ys+s_, 1.060)], (0, 1, 0), .010, .010, n=4, e=2., m=12)
    # rear bench (half; the centre stays open to the mirrored half)
    cushion(M, [(1.965, .315, .42), (2.00, .315, .485), (2.08, .315, .505), (2.25, .315, .490), (2.40, .315, .475), (2.44, .315, .47)], [(-1, 0, .5), (-.5, 0, 1), (0, 0, 1), (.08, 0, 1), (.05, 0, 1), (0, 0, 1)], .632, [.12, .16, .17, .17, .15, .12], [.0, .006, .012, .014, .012, .006], ins=(.14, .96), iw=.70)
    cushion(M, np.c_[[2.385, 2.410, 2.455, 2.520, 2.580, 2.612, 2.628], np.full(7, .300), [.455, .520, .640, .790, .905, .965, .985]], [(-1, 0, .3), (-1, 0, .3), (-1, 0, .34), (-1, 0, .42), (-1, 0, .45), (-.8, 0, .7), (-.4, 0, 1)], [.600, .600, .600, .600, .57, .50, .42], [.12, .14, .14, .12, .10, .08, .06], [.004, .010, .016, .016, .010, .004, .0], ins=(.06, .80), iw=.68)
    # belts
    nP = unit(np.cross(PIL[-1]-PIL[0], (1., 0, 0))); nP = nP*np.sign(-nP[1]); k = int(len(PIL)*.80); D_ = PIL[k]+nP*.011; bar(M, 'black', [PIL[k]+nP*.001+V3(0, 0, .012), PIL[k]+nP*.016+V3(0, 0, .012)], (1, 0, 0), .040, .024, n=4, e=3.); bar(M, 'chrome', [D_+V3(-.030, 0, -.010), D_+V3(.030, 0, -.010)], nP, .010, .006, n=4, e=3.)
    bar(M, 'belt', [D_+V3(0, 0, -.008), PIL[len(PIL)//3]+nP*.016, side(PIL[0][0]+.008, .80, .083)[0], side(PIL[0][0]+.004, .60, .086)[0], side(PIL[0][0]-.005, .40, .080)[0]], (0, -1, 0), .046, .0024, n=40, e=6., m=12); q = side(PIL[0][0]+.006, .70, .088)[0]; bar(M, 'black', [q+V3(0, 0, .016), q-V3(0, 0, .016)], (0, -1, 0), .056, .011, n=4, e=4.); bar(M, 'chrome', [q-V3(0, 0, .016), q-V3(0, 0, .042)], (0, -1, 0), .030, .003, n=4, e=6.)
    bar(M, 'belt', [(2.640, .520, .985), (2.600, .512, .990), (2.552, .505, .940), (2.470, .480, .800), (2.395, .458, .640), (2.350, .450, .520), (2.345, .450, .490)], (-1, 0, .35), .046, .0024, n=40, e=6., m=12)
    # grab handles, sun visors
    wt = along(cutuv('girth', shift('girth', uvl('winTop'), (1.5, .2, 1.33), .040), lambda P: np.minimum(P[:, 0]-1.86, 2.06-P[:, 0])), 9); q, n_ = g_.pos(wt), g_.nrm(wt); bar(M, 'headliner', q-n_*np.array([.024, .046, .055, .058, .058, .058, .055, .046, .024])[:, None], (0, -1, -.4), .020, .012, n=26, e=3.)
    q = snap((.975, .375, 1.40))[0]; w = g_.inv(q[None]); q, n_ = g_.pos(w)[0], g_.nrm(w)[0]; ey = unit(np.cross(V3(0, 1, 0), n_)); ex = np.cross(n_, ey); fr = (q-n_*.034, ex, ey) if np.cross(ex, ey)@n_ < 0 else (q-n_*.034, -ex, ey); V, T = slabmesh(.330, .125, .030, .009, .006, .006, fr, nx=6); put(M, 'headliner', V, orient(V, T, lambda c: c-(q-n_*.030)), 50)
    save(M, 'cabin.pkl')
    # ================= dashboard (whole) =================
    Yd = np.unique(np.r_[np.linspace(-.700, .700, 71), .140, .150, .160, -.140, -.150, -.160, np.linspace(.126, .162, 10), np.linspace(.588, .640, 14)]); sst = lambda q: (lambda t: t*t*(3-2*t))(np.clip(q, 0, 1)); pr = []
    A_ = np.array([(.20, .885), (.36, .900), (.50, .914), (.585, .915), (.632, .900), (.655, .872), (.668, .835), (.685, .775), (.712, .735), (.728, .712), (.726, .682), (.700, .650), (.640, .620), (.560, .600), (.45, .590), (.36, .60)])          # passenger
    B2 = np.array([(.20, .885), (.36, .902), (.50, .922), (.590, .930), (.640, .926), (.672, .908), (.688, .880), (.702, .830), (.718, .770), (.732, .715), (.745, .660), (.758, .605), (.772, .550), (.780, .505), (.70, .46), (.50, .45)])       # middle
    for y in Yd:
        t = (y-.372)/.262; zl = .972-.190*np.abs(t)**2.5; f = np.clip(1-np.abs(t)**6, 0, 1); xl = .795-.05*np.abs(t)**2; D2 = np.array([(.20, .885), (.36, .905), (.50, .5*(.925+zl)-.012*f), (.62, zl-.004), (.72, zl+.001), (xl-.012, zl), (xl, zl-.007), (xl-.004, zl-.015), (.712, zl-.026), (.700, np.minimum(zl-.05, .86)), (.708, .775), (.752, .762), (.772, .745), (.770, .690), (.735, .630), (.40, .590)]); wd = sst((y-.128)/.030)*sst((.634-y)/.042); wm = 1-sst((np.abs(y)-.125)/.035); wm = np.where(y > 0, 1-wd if y < .3 else 0, wm); base = A_*(1-wm)+B2*wm if y < .3 else A_; q = base*(1-wd)+D2*wd; q = np.c_[np.maximum(q[:, 0], np.interp(np.abs(y), [0, .30, .40, .49, .59, .70], [.215, .225, .240, .266, .318, .420])+np.arange(16)*.004), q[:, 1]]; ed = sst((.700-np.abs(y))/.03); q = q*[1, 1]-np.c_[(1-ed)*.030*np.ones(16), 0*q[:, 1]]; pr.append(np.c_[q[:, 0], np.full(16, y), q[:, 1]])
    def dense(q, k=4): s = np.arange(16); sn = np.linspace(0, 15, 15*k+1); return np.stack([PI(s, q[:, c])(sn) for c in range(3)], 1)
    G = tuck(np.stack([dense(q) for q in pr]), .012); n, c = G.shape[:2]; DG = G; V = G.reshape(-1, 3); i, j = np.meshgrid(np.arange(n-1), np.arange(c-1), indexing='ij'); r = (i*c+j).ravel(); T = np.vstack([np.c_[r, r+1, r+c], np.c_[r+1, r+c+1, r+c]]); T = orient(V, T, lambda x: x-V3(.45, 0, .72)*[1, 0, 1]-x*[0, 1, 0]); put(C_, 'dash', V, T, 42)
    for e_, s_ in ((0, -1), (-1, 1)): put(C_, 'dash', *fan(G[e_], (0, s_, 0)), 40)
    def onface(y, z):       # point and frame on the rear face of the dash at height z: origin, right (as the driver sees it), up
        k = np.abs(Yd-y).argmin(); p = DG[k]; m_ = np.where((p[:, 2] < .925) & (np.arange(len(p)) > 18))[0]; q = p[m_]; a = np.abs(q[:, 2]-z).argmin(); o = np.array([np.interp(z, q[::-1, 2], q[::-1, 0]) if np.all(np.diff(q[:, 2]) <= 1e-9) else q[a, 0], y, z]); d = q[max(a-2, 0)]-q[min(a+2, len(q)-1)]; up = unit(d*[1, 0, 1]); return o, V3(0, 1, 0), up
    def slab(y, z, w, h, mat, H=.004, r=.006, lift=0., tilt=None, step=.012): o, ex, up = onface(y, z); nn = np.cross(ex, up); nn = nn*np.sign(nn[0]); ex = np.cross(up, nn); V, T = slabmesh(w, h, r, H, min(H*.7, r*.6), .006, (o+nn*lift, ex, up)); put(C_, mat, V, orient(V, T, lambda c: c-(o+nn*(lift-.02))), 40); return o, ex, up, nn
    # glove box lid, its handle, lower line
    slab(-.395, .800, .440, .125, 'dash', .010, .022); o, ex, up, nn = slab(-.335, .800, .050, .045, 'black', .012, .010); slab(-.335, .806, .036, .026, 'gap', .0126, .006)
    # side vents and centre vents: bezel and slats
    def vent(y, z, w, h, n_, oval_=False):
        o, ex, up, nn = slab(y, z, w+.016, h+.016, 'dash', .005, min(w, h)*.42 if oval_ else .012); V, T = slabmesh(w, h, min(w, h)*.40 if oval_ else .008, .0056, .0005, .002, (o, ex, up)); put(C_, 'gap', V, orient(V, T, lambda c: c-(o-nn*.02)), 40)
        for k in range(n_): q = (k+.5)/n_*2-1; ww = w*(np.sqrt(max(1-abs(q)**3.2, .05)) if oval_ else .96); V, T = box(o+nn*.0072+up*q*h*.46, (ww/2, .0012, h/n_*.34), np.c_[ex, unit(nn*.8+up*.6), np.cross(ex, unit(nn*.8+up*.6))], .0006); put(C_, 'black', V, T, 30)
        V, T = box(o+nn*.0085, (.0035, .004, h*.42), np.c_[ex, nn, np.cross(ex, nn)], .001); put(C_, 'black', V, T, 30)
    vent(-.632, .790, .052, .135, 9, True); vent(.652, .810, .034, .085, 6, True); vent(-.058, .868, .082, .062, 5); vent(.058, .868, .082, .062, 5)
    # centre stack: hazard row, climate, radio, pocket, ashtray
    for y, mt in ((-.018, 'logored'), (.018, 'black'), (.052, 'black')): slab(y, .818, .026, .016, 'black', .006, .004); slab(y, .818, .011, .009, mt if mt == 'logored' else 'indicatorwhite', .0064, .002)
    slab(-.062, .818, .044, .022, 'blackgloss', .004, .004); slab(0, .778, .176, .050, 'black', .0035, .004)
    for k in range(6): slab(-.060+.026*k, .788, .022, .015, 'trim', .0055, .002)
    for y in (-.048, .030): slab(y, .766, .010, .014, 'trim', .012, .002)
    slab(0, .766, .150, .004, 'gap', .0040, .001); o, ex, up, nn = slab(0, .722, .180, .050, 'blackgloss', .0045, .003); slab(.022, .730, .092, .018, 'screen', .0049, .002); put(C_, 'black', *lathe([(0, .0150), (.014, .0145), (.016, .0125), (.016, 1e-5)], 28, nn, o-ex*.062+nn*.004), 40)
    for k in range(6): slab(-.022+.017*k, .707, .013, .006, 'trim', .0062, .001)
    slab(0, .668, .180, .046, 'gap', .0005, .003); slab(0, .668, .190, .056, 'dash', .0035, .005, lift=-.0042); slab(-.028, .612, .110, .048, 'black', .004, .006); o, ex, up, nn = slab(.058, .612, .036, .036, 'black', .004, .014); put(C_, 'white', *lathe([(0, .0125), (.005, .0120), (.006, .0105), (.004, .0095), (.004, 1e-5)], 24, nn, o+nn*.004), 40)
    # instrument cluster: face, clear cover
    cl = sg.Polygon([(-.218, -.040), (-.205, .020), (-.155, .062), (-.06, .080), (.06, .080), (.155, .062), (.205, .020), (.218, -.040), (.20, -.052), (-.20, -.052)]).buffer(.006); o = V3(.7065, .372, .822); ex, up = V3(0, 1, 0), unit(V3(-.06, 0, 1)); nn = np.cross(ex, up); nn *= np.sign(nn[0]); V, T = emboss(cl, .0002, .0001, .012, .0002, 2, (o+nn*.003, ex, up)); T = orient(V, T, lambda x: np.broadcast_to(nn, x.shape)); P, N, t = facet(V, T, 40); C_.add('gauges', P, N, t, np.c_[(P-o)@ex/.44+.5, (P-o)@up/.17+.40])
    for y, rr, uz in ((-.125+.372, .046, .012), (-.015+.372, .050, .012), (.098+.372, .027, .034), (.098+.372, .027, -.022)): put(C_, 'trim', *lathe([(0, rr+.0028), (.0035, rr+.0020), (.0035, rr+.0005), (0, rr)], 48, nn, o+nn*.003+ex*(y-.372)+up*uz), 40)
    # column shroud, stalks, bellows of the boss kit
    D_ = lambda d, w, h, zc, e=4.: np.c_[superellipse(w, h, e, 40)]; S_ = []
    for d, w, h, zc in ((-.150, .004, .004, -.012), (-.1502, .052, .050, -.014), (-.154, .058, .055, -.016), (-.180, .062, .060, -.018), (-.235, .066, .064, -.022), (-.30, .068, .066, -.026)): q = superellipse(w, h, 4.2, 40); S_.append(loc(np.c_[q[:, 0], np.full(40, d), q[:, 1]+zc]))
    V, T = grid(np.stack(S_)); put(C_, 'dash', V, T, 45)
    bel = [(-.074, .0405)]; 
    for k in range(9): a = -.080-.0070*k; bel += [(a, .0425+.0007*k), (a-.0024, .0468+.0008*k), (a-.0046, .0468+.0008*k), (a-.0066, .0428+.0007*k)]
    bel += [(-.146, .052), (-.151, .052)]; V, T = lathe(bel[::-1], 56, WN, WC); put(C_, 'rubber', V, T, 40)
    for s_, l_ in ((1, .150), (-1, .140)): p0, p1, p2 = loc([[s_*.055, -.170, .004], [s_*.100, -.166, .012], [s_*(l_+.028), -.150, .020]]); bar(C_, 'black', [p0, p1, p2], WN, [.018, .024, .026], [.016, .021, .020], n=16, e=3.); bar(C_, 'blackgloss', [p2-(p2-p1)*.03, p2+unit(p2-p1)*.020], WN, .0265, .0205, n=5, e=3.)
    for y, mt in ((.168, 'black'), (.205, 'black'), (.560, 'black'), (.598, 'black')): slab(y, .725, .030, .042, mt, .006, .005)
    o, ex, up, nn = onface(.598, .725)+(None,) if False else slab(.598, .725, .020, .020, 'black', .008, .009); put(C_, 'chrome', *lathe([(.006, .0115), (.016, .0108), (.018, .009), (.018, 1e-5)], 24, nn, o), 40)
    # lower trim, pedals
    slab(.40, .660, .46, .050, 'dash', .004, .015)
    for y, w, h, z in ((.245, .060, .050, .440), (.345, .070, .050, .440), (.455, .045, .110, .400)): R = np.c_[V3(0, 1, 0), unit(V3(.42, 0, .9)), unit(np.cross(V3(0, 1, 0), unit(V3(.42, 0, .9))))]; V, T = box((.500, y, z), (w/2, h/2, .006), R, .004); put(C_, 'rubber', V, T, 40); bar(C_, 'steeldark', [V3(.492, y, z+.02), V3(.44, y, .56), V3(.43, y, .64)], (0, 1, 0), .010, .016, n=10, e=3.)
    # ================= console, gear lever, hand brake, arm rest =================
    S_ = []
    for x, w, z0, z1 in ((.74, .100, .40, .545), (.80, .098, .36, .520), (.86, .096, .34, .492), (.93, .094, .33, .478), (1.05, .088, .33, .474), (1.20, .080, .33, .470), (1.34, .078, .33, .478), (1.42, .076, .33, .500)): q = [(-w, z0), (-w, z1-.014), (-w+.004, z1-.005), (-w+.014, z1), (0, z1+.002), (w-.014, z1), (w-.004, z1-.005), (w, z1-.014), (w, z0)]; S_.append(np.array([(x, a, b) for a, b in q]))
    G = np.stack([np.stack([PI([q[0, 0] for q in S_], [q[k, c] for q in S_])(np.linspace(.74, 1.42, 30)) for c in range(3)], 1) for k in range(9)], 1); V, T = grid(G, closed=False, cen=G.mean(1)-[0, 0, .05]); put(C_, 'dash', V, T, 40); gc = V3(.935, .0, .478); lv = []
    for k in range(4): a = k/4; w = .064-.020*a; z = .018*k; lv += [(z, w*.93), (z+.004, w), (z+.009, w), (z+.0135, w*.90)]
    lv += [(.076, .040), (.092, .032), (.110, .022), (.124, .017), (.128, .0155)]; S_ = [gc+np.c_[superellipse(w*1.10, w*.92, 4. if z < .08 else 2.6, 40), np.full(40, z)]+V3(z*.10, 0, 0) for z, w in lv]; V, T = grid(np.stack(S_)); put(C_, 'rubber', V, T, 38); ax = unit(V3(.10, 0, 1)); put(C_, 'blackgloss', *lathe([(-.045, .0125), (-.030, .0155), (-.008, .0200), (.010, .0235), (.024, .0240), (.034, .0215), (.0405, .0140), (.0425, .006), (.0428, 1e-5)], 36, ax, gc+V3(.0155, 0, .155)), 60)
    plate(C_, 'dash', rr_(.170, .150, .03), .006, .005, (gc+V3(0, 0, -.004), V3(0, 1, 0), V3(-1, 0, 0)), .012, .004, 3)
    hb = [V3(1.40, .020, .500), V3(1.30, .020, .530), V3(1.175, .020, .580)]; bar(C_, 'black', hb[:2], (0, 0, 1), .022, .026, n=6, e=3.); bar(C_, 'carbon', [hb[1], hb[2]], (0, 0, 1), [.030, .032], [.034, .036], n=8, e=2.6); put(C_, 'black', *lathe([(-.002, .013), (.006, .013), (.009, .010), (.010, 1e-5)], 20, unit(hb[2]-hb[1]), hb[2]), 40)
    rbox(C_, 'dash', (1.575, 0, .480), (.165, .074, .095), e=7., rnd=.25); rbox(C_, 'leather', (1.570, 0, .592), (.172, .077, .026), e=5., rnd=.9)
    for s_ in (-1, 1): rbox(C_, 'black', (1.50, s_*.112, .470), (.022, .011, .060), e=4.); rbox(C_, 'logored', (1.502, s_*.112, .536), (.014, .0085, .008), e=4.)
    # mirror, visors, roof light
    # The mirror is turned so that the driver, whose eyes are at (1.57, .35, 1.13), sees the middle of the rear window in it.
    c_ = V3(.880, 0, 1.166); nn = unit(unit(V3(1.57, .35, 1.13)-c_)+unit(V3(2.80, 0, 1.13)-c_)); ex = unit(np.cross([0, 0, 1.], nn)); ez = np.cross(nn, ex); print('mirror faces', nn.round(3)); R = np.c_[ex, ez]; shell_ = [(.112, .027, .0120), (.1135, .0285, .0136), (.1160, .0305, .0130), (.1180, .0320, .0095), (.1180, .0320, .0030), (.1150, .0300, -.0060), (.1050, .0250, -.0140), (.0800, .0170, -.0200), (.0400, .0080, -.0225), (.0010, .0010, -.0230)]; G = np.stack([c_+superellipse(a_, b_, 5., 96)@R.T+nn*d_ for a_, b_, d_ in shell_]); V, T = grid(G); put(C_, 'black', V, orient(V, T, lambda k: k-c_), 50); q = superellipse(.112, .027, 5., 40); put(C_, 'mirror', *fan(V3(.880, 0, 1.166)+nn*.0126+q@R.T, nn), 40); bar(C_, 'black', [V3(.868, 0, 1.176), V3(.866, 0, 1.192), V3(.876, 0, 1.203)], (0, 1, 0), .016, .012, n=8)
    save(C_, 'cabinc.pkl'); np.save(WORK/'swpose.npy', dict(c=WC, tilt=24.), allow_pickle=True)
