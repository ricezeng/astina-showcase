"""Suspension seen through the wheels and arches, the fuel tank, and the heater lines in the rear glass -> detail.pkl (right half).
Runs after trim.py, whose rear glass it follows."""
import sys, pickle
from geo import *; from misc import bar
M = Mesh()

def tube(mat, a, b, r, n=20, ends=True):
    """round bar from a to b"""
    a, b = np.asarray(a, float), np.asarray(b, float); L = np.linalg.norm(b-a); prof = [(0, 1e-5), (0, r), (L, r), (L, 1e-5)] if ends else [(0, r), (L, r)]
    put(M, mat, *lathe(prof, n, b-a, a), 50)

def coil(mat, a, b, radius, turns, wire, n=14):
    """coil spring round the line a-b, flattened at both ends as real ones are"""
    a, b = np.asarray(a, float), np.asarray(b, float); ax = unit(b-a); L = np.linalg.norm(b-a); e1 = unit(np.cross(ax, [0, 0, 1.] if abs(ax[2]) < .9 else [1., 0, 0])); e2 = np.cross(ax, e1)
    t = np.linspace(0, 1, int(turns*36)); ang = 2*np.pi*turns*t; h = np.interp(t, [0, .06, .94, 1], [0, .015, .985, 1])*(L-wire*2)+wire
    X = a+ax*h[:, None]+(np.cos(ang)[:, None]*e1+np.sin(ang)[:, None]*e2)*radius; Nn = unit(X-a-ax*h[:, None])
    q = np.linspace(0, 2*np.pi, n+1); prof = np.c_[np.cos(q), np.sin(q)]*wire; V, T = sweep(X, Nn, prof); put(M, mat, V, T, 70)

def boot(mat, a, b, r0, r1, folds=6, n=20):
    """rubber gaiter: ribbed cone from radius r0 at a to r1 at b"""
    a, b = np.asarray(a, float), np.asarray(b, float); L = np.linalg.norm(b-a); s = np.linspace(0, 1, folds*4+1); r = r0+(r1-r0)*s+.0045*np.abs(np.sin(s*folds*np.pi))
    put(M, mat, *lathe(list(zip(s*L, r)), n, b-a, a), 60)

def corner(hub, front):
    """MacPherson strut, spring, arms and (at the front) the driveshaft, for the wheel centred at hub"""
    x, y, z = hub; k = 1 if front else -1
    knuckle = np.array([x+.010*k, y-.130, z+.020]); top = np.array([x+.035*k, y-.235, z+(.540 if front else .470)])
    tube('steeldark', knuckle+[0, 0, .05], top, .026)                                                      # strut body and rod
    tube('steel', top-unit(top-knuckle)*.10, top+[0, 0, .02], .011)
    coil('spring', knuckle+(top-knuckle)*.42, top-unit(top-knuckle)*.03, .062, 4.6, .0062)                 # spring between its seats
    for f in (.42, .95): put(M, 'steeldark', *lathe([(0, 1e-5), (0, .078), (.006, .078), (.006, 1e-5)], 28, top-knuckle, knuckle+(top-knuckle)*f), 50)
    put(M, 'steeldark', *box(knuckle+[0, .005, -.06], (.045, .028, .085)), 40)                              # knuckle behind the disc
    bar(M, 'black', [(x+.02*k, y-.12, z-.09), (x+.02*k, y-.30, z-.10), (x-.10*k, y-.46, z-.085)], (0, 0, 1), .045, .022, n=18, e=3.)   # lower arm
    tube('rubber', (x-.10*k, y-.40, z-.085), (x-.10*k, y-.52, z-.085), .024)                                # its bush
    if front:
        tube('steeldark', (x, y-.12, z), (x+.025, y-.62, z-.01), .0125, 16)                                 # driveshaft
        boot('rubber', (x, y-.115, z), (x+.004, y-.215, z-.002), .040, .016)
        boot('rubber', (x+.020, y-.52, z-.008), (x+.025, y-.62, z-.01), .016, .043)
        tube('steeldark', (x-.11, y-.14, z+.06), (x-.12, y-.44, z+.07), .009, 12)                          # tie rod
        boot('rubber', (x-.12, y-.38, z+.07), (x-.12, y-.48, z+.07), .012, .022, folds=5)
    else:
        bar(M, 'black', [(x+.01, y-.12, z-.07), (x-.10, y-.20, z-.08), (x-.42, y-.30, z-.05)], (0, 0, 1), .040, .020, n=18, e=3.)  # trailing link
corner((.002, .814, .287), True); corner((2.604, .808, .288), False)

# fuel tank under the back seat
put(M, 'well', *box((2.16, .22, .262), (.165, .22, .055), r=.03), 40)

# heater lines in the rear glass: thin dark strips just inside it, level across the car, about 2.5 cm apart up the glass
d = pickle.loads((WORK/'trim.pkl').read_bytes())['glassR']; V, N, T = d['V'], d['N'], d['T']
n0 = unit(np.median(N, axis=0)*[1, 0, 1]); up = unit(np.array([0, 0, 1.])-n0*n0[2])      # up the glass, along its surface
s = V@up; f0, f1 = np.percentile(s, 4)+.055, np.percentile(s, 96)-.035; count = 0
for level in np.arange(f0, f1, .025):
    f = s-level; t = T[np.ptp(np.sign(f[T]), axis=1) > 0]; pts, nrm = [], []
    for tri in t:
        for i, j in ((0, 1), (1, 2), (2, 0)):
            a, b = tri[i], tri[j]
            if (f[a] > 0) != (f[b] > 0): w = f[a]/(f[a]-f[b]); pts.append(V[a]+(V[b]-V[a])*w); nrm.append(N[a]+(N[b]-N[a])*w)
    if len(pts) < 8: continue
    P, Nn = np.array(pts), unit(np.array(nrm)); o = np.argsort(P[:, 1]); P, Nn = P[o], Nn[o]; keep = np.r_[True, np.linalg.norm(np.diff(P, axis=0), axis=1) > .004]; P, Nn = P[keep], Nn[keep]
    P, Nn = P[P[:, 1] < np.max(V[:, 1])-.045], Nn[P[:, 1] < np.max(V[:, 1])-.045]                            # stop short of the side edge, under the black band
    if len(P) < 4: continue
    tg = unit(np.gradient(P, axis=0)); side = unit(np.cross(Nn, tg)); P = P-Nn*.0009; w = .0007
    G = np.stack([P-side*w, P+side*w], 1); n = len(P); i = np.arange(n-1); TT = np.vstack([np.c_[i*2, i*2+2, i*2+1], np.c_[i*2+1, i*2+2, i*2+3]]); VV = G.reshape(-1, 3)
    put(M, 'heater', VV, orient(VV, TT, lambda c: -np.broadcast_to(Nn.mean(0), c.shape)), 80); count += 1
print('heater lines', count)
save(M, 'detail.pkl')
