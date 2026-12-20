"""Glass, seals, mouldings, rear lights (right half) -> trim.pkl"""
import sys, time
from shell import *
M = Mesh(); t1 = time.time(); R0 = dict(flange=False, gap=0., r=0.)
def lay(name, reg, f, mat, lift=0., **k): print(f'{time.time()-t1:5.1f}s {name:14s}', panel2(M, reg, f, gap=0., r=k.pop('r', 1e-5), flange=k.pop('flange', False), mat=mat, lift=lift, **k))
def rib(name, ch, A, B_, mat, **k): V, T = ribbon(ch, A, B_, **k); print(f'{time.time()-t1:5.1f}s {name:14s}', put(M, mat, V, T, 50))
def sew(A, B_, n=260): return along(A, n), along(B_, n)
girth = Region('girth', (.44, 2.80), (.42, 1.02)); lp = Region('long', (0, .74), (-1.5, 2.2)); rr = Region('rear', (.70, .99), (0, 1.0))
if __name__ == '__main__':
    # ---- side windows ----
    win, belt = uvl('winTop'), uvl('belt')[::-1]                       # front to back
    wz = lambda P: np.minimum(W_(P), 1.)
    tip = lambda P: rmin(win_dn.d(P), belt_up.d(P), r=.010)
    side = lambda P: rmin(win_dn.d(P), belt_up.d(P), pil_b.d(P), r=.010)
    lay('side glass', girth, lambda P: side(P)-.004, 'glassS', -.0055)
    inner = lambda P: rmin(win_dn.d(P)-.0135, belt_up.d(P)-.019, pil_b.d(P)-.010, r=.010)
    lay('window seal', girth, lambda P: np.minimum(side(P), np.maximum(-inner(P), -1.)), 'rubber', -.0015, r=.0012, flange=True, depth=.006, gapmat='rubber', floor=0.)
    for n, a, b in (('belt front', gFD_b, gM_f), ('belt rear', gM_b, gR_f), ('belt quarter', gR_b, None)):
        q = cutuv('girth', belt, lambda P: np.minimum(np.minimum(a.d(P)-.002 if a is not gFD_b else pil_b.d(P)-.004, 1 if b is None else b.d(P)-.002), 1 if b is not None else 2.692-P[:, 0])); rib(n, 'girth', shift('girth', q, (1.5, .64, 1.1), -.0042), shift('girth', q, (1.5, .64, 1.1), .0195), 'black', lift=.0046, r=.003, crown=.0012, below=.0035)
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
    lay('cowl', lp, lambda P: np.minimum(np.minimum(-hoodRear_f.d(P)+.012, cowl_f.d(P)+.010), np.minimum(I_in.d(P)+.004, hoodSide_in.d(P)+.02)), 'trim', -.0075)
    wt2 = np.vstack([wsTop_f.uv[20:-30]]); rib('screen top trim', 'girth', shift('girth', wt2, (1.5, .2, 1.33), .004), shift('girth', wt2, (.8, .2, 1.2), .007), 'trim', lift=.0016, r=.0012, below=.003)
    o, i = sew(O, I_, 330); rib('roof moulding', 'girth', o, i, 'trim', lift=.0026, r=.0022, crown=.0008, below=.006)
    # ---- rear glass ----
    rg = lambda P: np.minimum(np.minimum(glassB_f.d(P)-.0005, hatch_in.d(P)-.0035), P[:, 0]-2.50); gd = lambda P: -.0012-.023*(1-(lambda q: q*q*(3-2*q))(np.clip((P[:, 0]-2.56)/.20, 0, 1))); print('rear glass', relief(M, lp, rg, gd, 'glassR', maxd=.02, grid=.03, smooth=True))
    rf = lambda P: rmin(glassB_f.d(P)-.045, hatch_in.d(P)-.050, P[:, 0]-2.60, r=.05); print('rear frit', relief(M, lp, lambda P: np.minimum(rg(P), -rf(P)), lambda P: gd(P)-.0026, 'frit', maxd=.02, grid=.03, smooth=True))
    # ---- tail ----
    lay('black strip', rr, lambda P: np.minimum(np.minimum(stripT_dn.d(P)-.0005, -pTop_dn.d(P)-.0005), lid_in.d(P)-.003), 'blackgloss', -.0010, r=.0012, flange=True, depth=.006, floor=0.)
    lay('thin strip', rr, lambda P: np.minimum(np.minimum(-pBot_up.d(P)+.0005, pBot_up.d(P)+.0055), lid_in.d(P)-.003), 'black', -.0015)
    rv = Line('rear', X=snap([(3.2960, .322, .921), (3.2720, .475, .916), (3.2890, .440, .860), (3.3030, .319, .858)]), closed=True); print('reverse light outline', (rv.X[::60]*1000).round().astype(int).tolist())
    q = [(.921, .322), (.916, .475), (.860, .440), (.858, .319)]; cr = CH['rear'].inv(snap([(3.296, .322, .921), (3.272, .475, .916), (3.289, .440, .860), (3.303, .319, .858)])); print('reverse light corners (z, arc)', cr.round(3).tolist())
    import shapely as sh; pg = sh.Polygon(cr).buffer(-.009).buffer(.009); ro = np.asarray(pg.exterior.coords)[:-1]; RV = Line('rear', uv=ro, closed=True); RV = RV if RV.d(snap((3.29, .39, .89)))[0] > 0 else -RV
    red = lambda P: np.minimum(np.minimum(pTop_dn.d(P), pBot_up.d(P)-.001), lid_in.d(P)-.0025)
    lay('red panel', rr, lambda P: np.minimum(red(P), -RV.d(P)-.0008), 'panelred', -.0012, r=.0012, flange=True, depth=.006, floor=0.)
    lay('reverse light', rr, lambda P: RV.d(P), 'revlens', -.0016, r=.001, flange=True, depth=.005, gapmat='black', floor=0.)
    LZ = lambda P: np.minimum(tl_in.d(P), lid_out.d(P)-.0025); lens = LN('tlLens', (3.2, .62, .85), (.05, .05)); am = LN('amber', (3.2, .63, .88), closed=True, ch='rear', uv=np.vstack([spline([(.8565, .48), (.8560, .54), (.8545, .60), (.8535, .66), (.8545, .705), (.8595, .735), (.872, .757), (.900, .775)], .2, 200), [(.96, .80), (.98, .60), (.97, .48), (.8565, .48)]])); rx = LN('reflex', (3.25, .55, .81), closed=True, ch='rear', uv=spline([(.788, .502), (.812, .504), (.834, .516), (.842, .534), (.841, .560), (.836, .588), (.826, .596), (.800, .588), (.783, .576), (.779, .548), (.780, .515)], .3, 400, True))
    LE = lambda P: np.minimum(lens.d(P), lid_out.d(P)-.0035)
    lay('lamp rubber', rr, lambda P: np.minimum(LZ(P), -LE(P)), 'trim', .0005, r=.002, flange=True, depth=.010, gapmat='black', floor=0.)
    lay('lamp red', rr, lambda P: np.minimum(np.minimum(LE(P), -am.d(P)), -rx.d(P)), 'red', -.0002, r=.0012, flange=True, depth=.006, gapmat='red', floor=0.)
    lay('lamp amber', rr, lambda P: np.minimum(am.d(P), LE(P)), 'amber', -.0002, r=.0012, flange=True, depth=.006, gapmat='amber', floor=0.)
    lay('lamp reflex', rr, lambda P: np.minimum(rx.d(P), LE(P)), 'reflex', -.0002, r=.0012, flange=True, depth=.006, gapmat='red', floor=0.)
    save(M, 'trim.pkl')
