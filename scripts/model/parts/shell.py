"""Painted panels, glass and mouldings of the right half -> shell.pkl"""
import sys, time
from geo import *
g_ = CH['girth']; t0 = time.time()
def P3(n): P = CH[FCH[n]].pos(uvl(n)); return P[np.isfinite(P[:, 0])]
def G(X): return g_.inv(snap(X) if len(X) < 3 else X)
# ---- lines -------------------------------------------------------------------------------------------------
hoodSide_in = LN('hoodSide', (-.1, .4, .80), (.02, .05)); hoodSide_out = -hoodSide_in
hr, e1_ = even('hoodRear', (0, 2, 4, 6)); hoodRear_f = LN('hoodRear', (-.1, .3, .84), (.02, .06), uv=hr)
S = np.vstack([uvl('fenBum'), uvl('hoodFront')]); S = spline(S, 1., 400); S_up = LN('S', (-.3, .78, .68), (.05, .01), uv=S, ch='front'); S_dn = -S_up
hl = LN('hlHole', (-.70, .52, .57), closed=True); hl_out = -hl
gFD_b = LN('gapFDf', (1., .84, .6), (.055, .06)); gFD_f = -gFD_b
gM_f = LN('gapFDr', (1., .84, .6), (.09, .08)); gM_b = -gM_f
gR_f = LN('gapRDr', (2.0, .85, .6), (.06, .06)); gR_b = -gR_f
belt_dn = LN('belt', (1.5, .84, .7), (.10, .12)); belt_up = -belt_dn
win_dn = LN('winTop', (1.5, .64, 1.1), (.09, .10)); win_up = -win_dn
sill_up = LN('sill', (1.2, .84, .6), (.12, .12)); sill_dn = -sill_up
pil_b = LN('pilCut', (.75, .64, 1.04), (.10, .16)); pil_f = -pil_b
aF = np.vstack([uvl('flapF')[::-1], uvl('archF')[2:]]); archF = LN('aF', (-.05, .84, .78), (.06, .10), uv=spline(aF, 2., 400), ch='girth')
r1, r2 = uvl('archR'), uvl('archR2'); foot = r2[r2[:, 0] < 2.262]; tail = r2[r2[:, 0] > 2.90]; aR = np.vstack([foot, r1[::-1][4:-4], tail]); archR = LN('aR', (2.5, .80, .85), (.05, .10), uv=spline(aR, 3., 400), ch='girth')
ht, e2_ = even('hatchTop', (0, 2, 4)); hatchTop_b = LN('hatchTop', (2.42, .2, 1.31), (.02, .04), uv=ht); hatchTop_f = -hatchTop_b
hs = P3('hatchSide'); ls = P3('lidSide'); he = np.vstack([hs[:-6], ls[ls[:, 2] < .985]]); he = curve(he, .004, 2.); heX = snap(he); HE = Line('long', uv=spline(CH['long'].inv(he), 1.5, 500), ext=(.06, .05)); hatch_in = HE if HE.d(snap((2.8, .2, 1.1)))[0] > 0 else -HE; hatch_out = -hatch_in
tl = uvl('tlTrim'); bg = uvl('bumGapR'); k = np.linalg.norm(CH['rear'].pos(tl)-CH['rear'].pos(bg[:1]), axis=1).argmin(); Q = np.vstack([bg[::-1][:-4], tl[:k-6][::-1]]); R_ = np.vstack([bg[::-1][:-4], tl[k+6:]])
Q_up = LN('Q', (2.95, .78, .85), (.03, .04), uv=spline(Q, 1., 500), ch='rear')
lb = uvl('lidBot'); lb = lb[(lb[:, 1] < .45)]; lb[:, 0] = np.where(lb[:, 1] < .24, np.interp(lb[:, 1], [0, .24], [.745, .7425]), lb[:, 0]); R_ = np.vstack([R_, lb[::-1]]); R_dn = LN('R', (3.3, .3, .66), (.03, .01), uv=spline(R_, 1., 700), ch='rear')
tl_in = LN('tlTrim', (3.2, .62, .85), (.05, .05)); lid_in = LN('lidSide', (3.3, .2, .85), (.03, .06)); lid_out = -lid_in
zbF = lambda P: P[:, 2]-np.interp(P[:, 0], [-.76, -.67, -.55, -.36, -.2], [.2165, .2165, .235, .245, .25])
openTop_dn = LN('openTop', (-.83, .2, .34), (.06, .40)); openSide_in = LN('openSide', (-.83, .2, .30), (.06, .20)); OPN = lambda P: rmin(openTop_dn.d(P), openSide_in.d(P), r=.018)
BR = np.vstack([uvl('slotTop')[:-1], [(.341, .655), (.324, .70), (.308, .76), (.294, .83), (.283, .90), (.276, .96)]]); botR = LN('botR', (3.3, .3, .55), (.02, .06), uv=BR, ch='rear')
rc = uvl('recess').copy(); st_ = uvl('slotTop'); lo_ = rc[:, 0] < .56; rc[lo_, 0] = np.maximum(rc[lo_, 0], np.interp(rc[lo_, 1], st_[:, 1], st_[:, 0])+.015); REC = LN('recess', (3.35, .05, .56), (.02, .02), uv=spline(rc, .6, 400)); zone_slot = None
sillBot = LN('sillBot', (1.2, .80, .27), (.05, .40)); glassB_b = LN('glassB', (3.2, .2, 1.01), (.01, .10)); glassB_f = -glassB_b
stripT_up = LN('stripT', (3.2, .2, 1.01), (.01, .08)); stripT_dn = -stripT_up; pTop_dn = LN('panelTop', (3.3, .2, .86), (.01, .08)); pBot_up = LN('panelBot', (3.3, .2, .86), (.01, .08)); lidBot_up = LN('R2', (3.33, .2, .86), (.02, .01), uv=spline(R_[-len(lb)-4:], 1.), ch='rear')
wt, e3_ = even('wsTop', (0, 2, 4)); wsTop_f = LN('wsTop', (.7, .2, 1.17), (.02, .03), uv=wt); wsTop_b = -wsTop_f
# roof moulding: outer and inner edges in girth coordinates
hsu = uvl('hatchSide'); o1, o2 = uvl('wsOut')[::-1], uvl('stripOut'); i1, i2 = uvl('wsIn')[::-1], uvl('stripIn'); wd = np.interp(hsu[:, 0], [2.33, 2.6, 2.95], [.026, .018, .015]); m = hsu[:, 0] > 2.40
O = spline(np.vstack([o1, o2[o2[:, 0] < 2.28], np.c_[hsu[m, 0], hsu[m, 1]+wd[m]]]), 1.2, 900); O = np.vstack([[[.367, O[0, 1]]], O]); iu = np.linspace(.354, .45, 12); i1 = np.vstack([np.c_[iu, np.interp(iu, O[:, 0], O[:, 1])-.0243], i1[i1[:, 0] > .48]])          # beside the screen the moulding keeps its width down to the corner of the bonnet
I_ = spline(np.vstack([i1, i2[i2[:, 0] < 2.28], np.c_[hsu[m, 0], hsu[m, 1]+.0035]]), 1.2, 900)
from scipy.interpolate import make_smoothing_spline; iu = np.unique(I_[:, 0]); iw = np.interp(iu, O[:, 0], O[:, 1])-np.interp(iu, I_[:, 0], I_[:, 1]); I_ = np.c_[iu, np.interp(iu, O[:, 0], O[:, 1])-iw-(make_smoothing_spline(iu, iw, lam=.02)(iu)-iw)*np.clip((2.3-iu)/.3, 0, 1)]          # and its width changes slowly
O_out = LN('O', (1.5, .75, .85), (.03, .03), uv=O, ch='girth'); I_in = LN('I', (1.5, .2, 1.33), (.05, .03), uv=I_, ch='girth'); I_out = -I_in
cow = hit('p6632@cowlR', [(165,364),(400,366),(600,362),(750,352),(900,338),(1100,318),(1200,306),(1400,285)]); cow = cow[np.isfinite(cow[:, 0])]
if __name__ == '__main__': print('even-fit rms mm', round(e1_, 1), round(e2_, 1), round(e3_, 1)); print('cowl line', (cow*1000).round().astype(int).tolist()); print('widths of the roof moulding (mm):', [int(1000*np.linalg.norm(g_.pos(along(O, 12)[k:k+1])-g_.pos(along(I_, 12)[k:k+1]))) for k in range(12)])
wb = np.vstack([cow[cow[:, 1] > .02], ]); wb = wb[np.argsort(wb[:, 1])]; wbuv = CH['long'].inv(np.vstack([snap((.188, .0, .909)), wb])); wbuv[0, 0] = 0; wbuv = spline(np.vstack([wbuv[:0:-1]*[-1, 1], wbuv]), 1., 500); wbuv = wbuv[wbuv[:, 0] >= 0]; wbuv[0, 0] = 0; cowl_b = LN('cowl', (.6, .2, 1.13), (0, .06), uv=wbuv, ch='long'); cowl_f = -cowl_b
# ---- holes for lamps and handles ----
def evened(l, ends, radii, ref):
    """a traced lamp outline as it was moulded: even edges above and below, upright ends, round corners. ends: arcs of the inner and outer end; radii: inner end above and below, then outer end above and below"""
    z, v = l.uv[:, 0], l.uv[:, 1]; a, b = ends; g = (v > a+.035) & (v < b-.045); m = np.median(z); above, below = [np.poly1d(np.polyfit(v[g & s], z[g & s], 2)) for s in (z > m, z < m)]
    t = np.linspace(0, np.pi/2, 10); corner = lambda end, way, edge, up, r: (lambda q: np.c_[edge(q)-up*r*(1-np.cos(t)), q])(end+way*r*(1-np.sin(t))); side = lambda edge, p, q: (lambda k: np.c_[edge(k), k])(np.linspace(p, q, 80)[1:-1])
    return LN('indOut', ref, uv=np.vstack([side(above, a+radii[0], b-radii[2]), corner(b, -1, above, 1, radii[2]), corner(b, -1, below, -1, radii[3])[::-1], side(below, b-radii[3], a+radii[1]), corner(a, 1, below, -1, radii[1]), corner(a, 1, above, 1, radii[0])[::-1]]), closed=True)
IND = evened(LN('indOut', (-.76, .50, .46), closed=True), (.3664, .6630), (.011, .014, .013, .021), (-.76, .50, .46)); GLS = LN('hlOut', (-.69, .52, .585), closed=True)
def oval(center, a, b, tilt=0., e=2.0, ch='girth', n=120):
    """closed superellipse on the body: a = half length, b = half height (m), tilt in degrees"""
    c = CH[ch]; X0 = snap(center)[0]; uv0 = c.inv(X0[None])[0]; N0 = c.nrm(uv0[None])[0]; ex = unit(np.array([1., 0, 0])-N0*N0[0]); ey = np.cross(N0, ex); ey = ey*np.sign(ey[2]); q = superellipse(a, b, e, n); t_ = np.radians(tilt); q = q@np.array([[np.cos(t_), np.sin(t_)], [-np.sin(t_), np.cos(t_)]]); X = X0+q[:, :1]*ex+q[:, 1:]*ey; l = Line(ch, uv=c.inv(X), closed=True); return l if l.d(X0[None])[0] > 0 else -l
def traced(center, corners, ch='girth', n=140):
    """closed outline on the body through these points, given as [x, z] in mm from the centre"""
    c = CH[ch]; X0 = snap(center)[0]; uv0 = c.inv(X0[None])[0]; N0 = c.nrm(uv0[None])[0]; ex = unit(np.array([1., 0, 0])-N0*N0[0]); ey = np.cross(N0, ex); ey = ey*np.sign(ey[2]); q = spline(np.array(corners)/1000, .6, n, closed=True); l = Line(ch, uv=c.inv(X0+q[:, :1]*ex+q[:, 1:]*ey), closed=True); return l if l.d(X0[None])[0] > 0 else -l
# Door handles, traced from photo 6639: egg-shaped, blunt at the rear, where the front doors have their lock.
HFo = traced((1.346, .82, .779), [[-103.4, -20.7], [-98.0, -5.8], [-85.4, 11.6], [-62.3, 27.3], [-32.8, 39.0], [-3.4, 45.3], [34.4, 48.5], [63.8, 47.3], [82.7, 41.7], [94.5, 30.9], [98.7, 17.2], [96.6, 0.3], [89.0, -16.8], [76.4, -27.8], [51.2, -33.9], [17.6, -37.9], [-24.4, -41.3], [-58.1, -41.9], [-83.3, -38.8], [-98.0, -31.8]]); HFi = traced((1.335, .82, .779), [[-78.6, -25.6], [-74.4, -7.3], [-63.9, 5.7], [-42.9, 19.2], [-13.4, 28.8], [20.2, 34.5], [45.4, 35.1], [58.0, 30.6], [61.3, 19.4], [60.1, 2.5], [53.8, -14.5], [45.4, -27.5], [32.8, -34.3], [-0.8, -36.6], [-34.5, -36.3], [-59.7, -36.1], [-72.3, -32.4]])
HRo = traced((2.255, .802, .816), [[-105.7, -19.2], [-101.5, -4.3], [-88.1, 11.0], [-67.0, 24.6], [-37.5, 35.5], [-3.8, 42.1], [38.3, 44.8], [67.7, 43.1], [86.7, 35.5], [97.2, 23.4], [98.1, 6.6], [93.8, -12.6], [84.6, -27.7], [69.8, -35.5], [38.3, -38.2], [-3.8, -40.0], [-45.9, -40.6], [-79.6, -38.3], [-98.6, -30.7]]); HRi = traced((2.243, .802, .816), [[-76.9, -23.6], [-72.7, -9.9], [-59.2, 5.4], [-38.2, 17.7], [-8.7, 25.8], [29.2, 31.2], [54.5, 31.5], [67.1, 25.7], [71.3, 15.4], [69.2, 0.6], [62.9, -14.5], [52.4, -27.6], [37.6, -33.7], [-0.3, -36.2], [-38.2, -37.0], [-63.4, -33.9]])
# ---- combined zones -----------------------------------------------------------------------------------------
winTop = lambda P: np.maximum(win_dn.d(P), np.minimum(pil_f.d(P), .62-P[:, 0])); winFront = lambda P: np.maximum(gFD_b.d(P), P[:, 0]-.64)          # the front corner follows the edge of the guard
W_ = lambda P: rmin(rmin(winTop(P), belt_up.d(P), r=.012), winFront(P), r=.003)          # side window opening
WS = lambda P: np.minimum(I_in.d(P), wsTop_f.d(P))                            # windscreen side of the body
HT = lambda P: rmin(hatchTop_b.d(P), hatch_in.d(P), r=.012)                   # tailgate
DZ = lambda P: rmin(belt_dn.d(P), gR_f.d(P), r=.010)                          # doors and fender
XS = 2.953
def lipped(*lines, h=.0036, a=.0095, b=.0175):
    """rolled wheel-arch lip: raised by h next to the edge, easing back to the panel between a and b metres from it"""
    KD = [(cKDTree(l.X), l) for l in lines]
    def f(P, N):
        P, N = P.copy(), N.copy()
        for kd, l in KD:
            d, i = kd.query(P); g = (d < b) & (np.abs(l.d(P)) < b)
            if not g.any(): continue
            q = np.clip((d[g]-a)/(b-a), 0, 1); s_ = 1-q*q*(3-2*q); ds = -6*q*(1-q)/(b-a); v = P[g]-l.X[i[g]]; v = v-l.T[i[g]]*(v*l.T[i[g]]).sum(1)[:, None]; v = v/np.maximum(np.linalg.norm(v, axis=1), 1e-9)[:, None]; n0 = N[g].copy(); P[g] += n0*(h*s_)[:, None]; N[g] = unit(n0-v*(h*ds)[:, None])
        return P, N
    return f
def liprows(ch, *lines): return np.vstack([rows(l, (.006, .0095, .0118, .0135, .0152, .0175, .021), step=.008, ch=ch) for l in lines])
# bonnet: the middle lies a few millimetres lower; a sloping band, narrow at the screen and wide at the nose, joins it to the outer parts
BCx = np.array([-.74, -.70, -.645, -.57, -.48, -.37, -.25, -.10, 0., .14, .20]); BCo = np.array([.338, .349, .362, .371, .379, .387, .391, .395, .398, .404, .407]); BCi = np.array([.332, .334, .324, .326, .334, .347, .359, .374, .380, .388, .392])
def bonnetcrease(P, N):
    from scipy.interpolate import PchipInterpolator as PI
    fo, fi = PI(BCx, BCo), PI(BCx, BCi)
    def h(x, y):
        x = np.clip(x, -.74, .20); o, i = fo(x), fi(x); w = np.maximum(o-i, .004); t = np.clip((y-i)/w, 0, 1); S3 = t*t*(3-2*t); H = np.minimum(.0062, .16*w)*np.clip((.17-x)/.10, 0, 1)*np.clip((x+.735)/.05, 0, 1); out = np.maximum(np.maximum(y-o, i-y), 0); return H*(S3-.5)*np.exp(-(out/.13)**2)
    e = 3e-4; x, y = P[:, 0], P[:, 1]; g = np.c_[(h(x+e, y)-h(x-e, y))/2/e, (h(x, y+e)-h(x, y-e))/2/e, np.zeros(len(P))]; g = g-N*(g*N).sum(1)[:, None]; return P+N*h(x, y)[:, None], unit(N-g)
def creaserows():
    from scipy.interpolate import PchipInterpolator as PI, LinearNDInterpolator as LI
    m = (V4[:, 0] < .30) & (V4[:, 2] > .52) & (N4[:, 2] > .3); z = LI(V4[m][:, :2], V4[m][:, 2]); x = np.arange(-.735, .17, .011); fo, fi = PI(BCx, BCo)(x), PI(BCx, BCi)(x); o = []
    for t in (-.9, -.35, -.08, .08, .24, .42, .58, .76, .92, 1.08, 1.35, 1.9): y = fi+(fo-fi)*t; q = np.c_[x, y, z(x, y)]; o.append(q[np.isfinite(q[:, 2])])
    return CH['long'].inv(np.vstack(o))
def run(name, *a, **k):
    k.setdefault('ang', 2.6)
    i = panel2(M, *a, **k); print(f'{time.time()-t0:5.1f}s {name:12s}', i)
def crease_of(name, reach=.03, ch='long', n=90):
    from scipy.interpolate import make_smoothing_spline
    c = CH[ch]; uv = along(uvl(name), n); o = []; q = np.arange(-reach, reach, .001)
    for a, b in uv:
        N = c.nrm(np.c_[np.full(len(q), a), b+q]); k = 4; w = 1-(N[2*k:]*N[:-2*k]).sum(1); w = np.where(w > .5*w.max(), w, 0); o.append((a, b+(q[k:-k]*w).sum()/w.sum()))
    o = np.array(o); m = np.r_[-o[:0:-1, 0], o[:, 0]]; y = np.r_[o[:0:-1, 1], o[:, 1]]; f = make_smoothing_spline(m, y, lam=2e-7); r = o[:, 1]-f(o[:, 0]); return np.c_[o[:, 0], f(o[:, 0])], np.abs(r).max()*1000
if __name__ == '__main__':
    M = Mesh(); gap = .0042; DK, e_ = crease_of('deckE'); print('deck crease follows within mm', round(e_, 2))
    run('bonnet', Region('long', (0, .76), (-2.95, -1.05)), lambda P: rmin(S_up.d(P), hl_out.d(P), hoodSide_in.d(P), hoodRear_f.d(P), r=.006), gap, detail=bonnetcrease, extra=creaserows())
    run('fender', Region('girth', (-.70, .62), (.55, 1.50)), lambda P: rmin(np.maximum(hoodSide_out.d(P), P[:, 0]-.372), np.maximum(O_out.d(P)+.0095, .37-P[:, 0]), pil_f.d(P), gFD_f.d(P), archF.d(P)+.002, np.maximum(S_up.d(P), P[:, 0]+.12), hl_out.d(P), r=.005), gap, depth=.016, detail=lipped(archF), extra=liprows('girth', archF))
    run('front door', Region('girth', (.40, 1.60), (.70, 1.70)), lambda P: rmin(gFD_b.d(P), gM_f.d(P), belt_dn.d(P), sill_up.d(P), -HFi.d(P)-.001, r=.009), gap)
    run('rear door', Region('girth', (1.48, 2.50), (.80, 1.70)), lambda P: rmin(gM_b.d(P), gR_f.d(P), belt_dn.d(P), sill_up.d(P), -HRi.d(P)-.001, r=.009), gap)
    L_ = gap/2+.0016
    run('body shell', Region('girth', (.40, 2.96), (0, 1.66)), lambda P: np.minimum(rmin(-W_(P), -DZ(P), pil_b.d(P), -HT(P), archR.d(P)+.002, Q_up.d(P), sill_up.d(P)+.004, r=.006), np.minimum(-WS(P)+.004, XS-P[:, 0]+L_)), gap, free=lambda P: np.abs(P[:, 0]-XS) < 2e-4, depth=.016, detail=lipped(archR), extra=liprows('girth', archR))
    run('bumper front', Region('front', (.208, .80), (0, 1.6)), lambda P: rmin(S_dn.d(P), hl_out.d(P), archF.d(P)+.002, zbF(P)+.002, -OPN(P)+.002, -IND.d(P), -.20-P[:, 0], r=.005), gap, depth=.02, wall=lambda P: np.where(np.abs(OPN(P)) < .008, .030, np.where((np.abs(hl.d(P)) < .008) & (S_dn.d(P) > .012), .045, 0.)), detail=lipped(archF), extra=liprows('front', archF))
    run('bumper rear', Region('rear', (.208, .80), (0, 1.3)), lambda P: rmin(R_dn.d(P), archR.d(P)+.002, botR.d(P)+.002, -REC.d(P)+.002, P[:, 0]-2.6, r=.004), gap, depth=.02, wall=lambda P: np.where(np.abs(REC.d(P)) < .008, np.interp(P[:, 2], [.48, .65], [.032, .075]), np.where((botR.d(P) < .008) & (P[:, 1] < .60), .026, 0.)), detail=lipped(archR), extra=liprows('rear', archR))
    ca = CH['corner']; cu, cv = ca.grid(); run('quarter rear', Region('corner', (cu[0], cu[-1]), (cv[0], cv[-1])), lambda P: np.minimum(rmin(hatch_out.d(P), Q_up.d(P), archR.d(P)+.002, r=.006), np.minimum(P[:, 0]-(XS-.0015)+L_, np.where(P[:, 1] < .40, -1., 1.))), gap, free=lambda P: np.abs(P[:, 0]-(XS-.0015)) < 2e-4, centre=False, depth=.016, detail=lipped(archR), extra=liprows('corner', archR), ang=1.6, maxd=.012)
    run('lid strip', Region('long', (0, .60), (.70, 1.06)), lambda P: rmin(hatchTop_b.d(P), hatch_in.d(P), -(P[:, 0]-2.505), r=.008), gap)
    run('boot deck', Region('long', (0, .62), (1.30, 2.2)), lambda P: rmin(glassB_b.d(P), hatch_in.d(P), stripT_up.d(P), r=.006), gap, extra=rows(Line('long', uv=DK, ext=(.0, .03)), (-.052, -.044, -.037, -.030, -.023, -.016, -.010, -.006, -.003, 0, .003, .006, .010, .016, .023, .031, .040), step=.010, trim=.004), ang=2.5)
    run('lid low', Region('rear', (.70, .80), (0, .60)), lambda P: rmin(-pBot_up.d(P)-.004, lidBot_up.d(P), lid_in.d(P), r=.004), gap)
    run('sill', Region('girth', (.44, 2.30), (1.30, 1.80)), lambda P: rmin(sill_dn.d(P), sillBot.d(P), P[:, 0]-.487, 2.249-P[:, 0], r=.004), gap, depth=.02)
    d_ = M.done(); p_ = d_['paint']; c_ = p_['V'][p_['T']].mean(1); nz = p_['N'][p_['T']][:, :, 2]; low = c_[:, 0] < -.5
    p_['T'] = p_['T'][~(low & (c_[:, 2] < .2325) & (nz.mean(1) > .10) | low & (c_[:, 2] < .2376) & (np.abs(np.abs(c_[:, 1])-.487) < .012) & (nz.min(1) < -.9) & (nz.max(1) > -.1))]          # the bumper's lower edge folds over at its corners: those slivers would catch the sky
    save(d_, 'shell.pkl')
