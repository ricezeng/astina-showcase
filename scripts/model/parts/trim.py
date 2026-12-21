"""Glass, seals, mouldings, rear lights (right half) -> trim.pkl"""
import sys, time
from shell import *
M = Mesh(); t1 = time.time(); R0 = dict(flange=False, gap=0., r=0.)
def lay(name, reg, f, mat, lift=0., **k): print(f'{time.time()-t1:5.1f}s {name:14s}', panel2(M, reg, f, gap=0., r=k.pop('r', 1e-5), flange=k.pop('flange', False), mat=mat, lift=lift, **k))
def rib(name, ch, A, B_, mat, **k): V, T = ribbon(ch, A, B_, **k); print(f'{time.time()-t1:5.1f}s {name:14s}', put(M, mat, V, T, 50))
def sew(A, B_, n=260): return along(A, n), along(B_, n)
girth = Region('girth', (.44, 2.80), (.42, 1.02)); lp = Region('long', (0, .74), (-1.5, 2.2)); rr = Region('rear', (.70, .99), (0, 1.0))
def rounded(C, R, n=14):
    """closed outline with straight sides: corners C, each rounded with its own radius"""
    C = np.asarray(C, float); out = []
    for i, r in enumerate(R):
        p, a, b = C[i], unit(C[i-1]-C[i]), unit(C[(i+1) % len(C)]-C[i]); h = np.arccos(np.clip(a@b, -1, 1))/2; t = r/np.tan(h); c = p+unit(a+b)*r/np.sin(h); f = p+a*t-c; g = p+b*t-c; w = np.arccos(np.clip(f@g/r**2, -1, 1))
        out += [c+(f*np.sin((1-q)*w)+g*np.sin(q*w))/np.sin(w) for q in np.linspace(0, 1, n)]
    return np.array(out+out[:1])
if __name__ == '__main__':
    # ---- side windows ----
    win, belt = uvl('winTop'), uvl('belt')[::-1]                       # front to back
    wz = lambda P: np.minimum(W_(P), 1.)
    tip = lambda P: rmin(win_dn.d(P), belt_up.d(P), r=.010)
    side = lambda P: rmin(rmin(winTop(P), belt_up.d(P), r=.010), winFront(P), r=.003)
    lay('side glass', girth, lambda P: side(P)-.004, 'glassS', -.0055)
    inner = lambda P: rmin(winTop(P)-.0135, belt_up.d(P)-.019, winFront(P)-.010, r=.010)
    lay('window seal', girth, lambda P: np.minimum(side(P), np.maximum(-inner(P), -1.)), 'rubber', -.0015, r=.0012, flange=True, depth=.006, gapmat='rubber', floor=0.)
    for n, a, b in (('belt front', gFD_b, gM_f), ('belt rear', gM_b, gR_f), ('belt quarter', gR_b, None)):
        q = cutuv('girth', belt, lambda P: np.minimum(np.minimum(a.d(P)-.002, 1 if b is None else b.d(P)-.002), 1 if b is not None else 2.692-P[:, 0])); rib(n, 'girth', shift('girth', q, (1.5, .64, 1.1), -.0042), shift('girth', q, (1.5, .64, 1.1), .0195), 'black', lift=.0046, r=.003, crown=.0012, below=.0035)
    # pillar strip, rubber between rear door and quarter glass, rubber round the quarter glass
    k = lambda uv: cutuv('girth', uv, lambda P: side(P)-.010)
    pf, pr = k(uvl('pilF')), k(uvl('pilR')); rib('pillar', 'girth', *sew(pf, pr, 40), 'blackgloss', lift=-.0015, r=.0012, below=.004)
    bf, br = k(uvl('bandF')), k(uvl('bandR')); rib('band', 'girth', *sew(bf, br, 40), 'rubber', lift=.0012, r=.003, below=.006)
    qg = LN('qGlass', (2.45, .64, 1.06), closed=True); band_b = LN('bandR', (2.45, .64, 1.06), (.05, .05))
    lay('quarter rubber', Region('girth', (2.10, 2.75), (.55, .95)), lambda P: np.minimum(np.minimum(side(P)-.006, band_b.d(P)), -qg.d(P)), 'rubber', -.0005, r=.0015, flange=True, depth=.007, gapmat='rubber', floor=0.)
    # mirror triangle
    sail = lambda P: np.minimum(side(P)-.006, (.735+(P[:, 2]-.90)*.10)-P[:, 0]); lay('mirror sail', girth, sail, 'trim', .0005, r=.002, flange=True, depth=.007, gapmat='black', floor=0.)
    # ---- windscreen ----
    ws = lambda P: np.minimum(np.minimum(I_in.d(P), wsTop_f.d(P)), cowl_b.d(P)); lay('windscreen', lp, lambda P: ws(P)+.004, 'glassF', -.0015, ang=2.5)
    fr = lambda P: rmin(I_in.d(P)-np.interp(P[:, 0], [.36, .48, .70], [.085, .050, .028]), wsTop_f.d(P)-.030, cowl_b.d(P)-.045, r=.04); lay('windscreen frit', lp, lambda P: np.minimum(ws(P)+.004, -fr(P)), 'frit', -.0040)
    wt2 = np.vstack([wsTop_f.uv[20:-30]]); rib('screen top trim', 'girth', shift('girth', wt2, (1.5, .2, 1.33), .004), shift('girth', wt2, (.8, .2, 1.2), .007), 'trim', lift=.0016, r=.0012, below=.003)
    o, i = sew(O, I_, 330); rib('roof moulding', 'girth', o, i, 'trim', lift=.0026, r=.0022, crown=.0008, below=.006)
    # ---- rear glass ----
    rg = lambda P: np.minimum(np.minimum(glassB_f.d(P)-.0005, hatch_in.d(P)-.0035), P[:, 0]-2.50); gd = lambda P: -.0012-.023*(1-(lambda q: q*q*(3-2*q))(np.clip((P[:, 0]-2.56)/.20, 0, 1))); print('rear glass', relief(M, lp, rg, gd, 'glassR', maxd=.02, grid=.03, smooth=True))
    rf = lambda P: rmin(glassB_f.d(P)-.045, hatch_in.d(P)-.050, P[:, 0]-2.60, r=.05); print('rear frit', relief(M, lp, lambda P: np.minimum(rg(P), -rf(P)), lambda P: gd(P)-.0026, 'frit', maxd=.02, grid=.03, smooth=True))
    # ---- tail ----
    lay('black strip', rr, lambda P: np.minimum(np.minimum(stripT_dn.d(P)-.0005, -pTop_dn.d(P)-.0005), lid_in.d(P)-.003), 'blackgloss', -.0010, r=.0012, flange=True, depth=.006, floor=0.)
    lay('thin strip', rr, lambda P: np.minimum(np.minimum(-pBot_up.d(P)+.0005, pBot_up.d(P)+.0055), lid_in.d(P)-.003), 'black', -.0015)
    # reverse light, traced from photo 6637: glass with round corners in a black rubber ring
    RV = LN('reverse', (3.29, .39, .89), closed=True, ch='rear', uv=rounded([(.9148, .4776), (.9196, .3268), (.8597, .3208), (.8552, .4560)], [.0085, .017, .0085, .017]))
    red = lambda P: np.minimum(np.minimum(pTop_dn.d(P), pBot_up.d(P)-.001), lid_in.d(P)-.0025)
    lay('red panel', rr, lambda P: np.minimum(red(P), -RV.d(P)-.0056), 'panelred', -.0012, r=.0012, flange=True, depth=.006, floor=0.)
    out_ = -np.sign(RV.d(RV.X[:1]+RV.B[:1]*.003)[0]); Xr = RV.X[::4]+RV.B[::4]*out_*.0027; Nr = CH['rear'].nrm(CH['rear'].inv(Xr)); V, T = sweep(Xr, Nr, [(-.0032, -.004), (-.0030, -.0002), (-.0019, .0009), (0, .0013), (.0019, .0009), (.0030, -.0002), (.0032, -.004)], closed=True); put(M, 'rubber', V, orient(V, T, lambda c: np.broadcast_to(Nr.mean(0), c.shape)), 50)
    lay('reverse light', rr, lambda P: RV.d(P), 'revlens', -.0016, r=.001, flange=True, depth=.005, gapmat='black', floor=0.)
    LZ = lambda P: np.minimum(tl_in.d(P), lid_out.d(P)-.0025); lens = LN('tlLens', (3.2, .62, .85), (.05, .05)); am = LN('amber', (3.22, .62, .88), closed=True, ch='rear', uv=spline([(.8602, .7500), (.8658, .7444), (.8746, .7291), (.8886, .6960), (.8992, .6620), (.9047, .6309), (.9082, .6009), (.9086, .5788), (.9076, .5679), (.9047, .5611), (.8990, .5572), (.8886, .5517), (.8746, .5454), (.8631, .5398), (.8559, .5365), (.8518, .5379), (.8511, .5443), (.8507, .5768), (.8496, .6067), (.8477, .6415), (.8482, .6662), (.8503, .6914), (.8526, .7168), (.8544, .7360), (.8563, .7474)], .3, 400, True)); rx = LN('reflex', (3.25, .55, .81), closed=True, ch='rear', uv=rounded([(.8352, .6000), (.8432, .5262), (.7852, .4978), (.7792, .5822)], [.0035, .008, .006, .008]))          # both traced from photo 6637
    LE = lambda P: np.minimum(lens.d(P), lid_out.d(P)-.0035)
    lay('lamp rubber', rr, lambda P: np.minimum(LZ(P), -LE(P)), 'trim', .0005, r=.002, flange=True, depth=.010, gapmat='black', floor=0.)
    lay('lamp red', rr, lambda P: np.minimum(np.minimum(LE(P), -am.d(P)), -rx.d(P)), 'red', -.0002, r=.0012, flange=True, depth=.006, gapmat='red', floor=0.)
    lay('lamp amber', rr, lambda P: np.minimum(am.d(P), LE(P)), 'amber', -.0002, r=.0012, flange=True, depth=.006, gapmat='amber', floor=0.)
    lay('lamp reflex', rr, lambda P: np.minimum(rx.d(P), LE(P)), 'reflex', -.0002, r=.0012, flange=True, depth=.006, gapmat='red', floor=0.)
    save(M, 'trim.pkl')
