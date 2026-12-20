"""Wheel-arch liners, floor, exhaust, brakes -> under.pkl (right half), underc.pkl (whole), brake.pkl (round the hub)"""
import sys
from shell import *; from misc import grid, fan, bar, se
M, C_, B = Mesh(), Mesh(), Mesh()
def liner(line, hub, lo, y_in, r_in, shrink=.012):
    X = line.X[::12]; X = X[X[:, 2] > lo]; X = X[np.argsort(X[:, 0]*0+np.arange(len(X)))]; c = np.array([hub[0], 0, hub[1]]); d = X-c; d[:, 1] = 0; r = np.linalg.norm(d, axis=1); u = d/r[:, None]; r = r+(.030*np.clip((.56-X[:, 2])/.08, 0, 1)*(X[:, 0] < hub[0]) if hub[0] > 1 else 0); cols = []
    for t in np.linspace(0, 1, 9): rr = (r-shrink*min(t*4, 1))*(1-t)+(r_in)*t; rr = r-shrink*min(t*6, 1)+(r_in-r)*t**1.4; y = (X[:, 1]-.010)*(1-t)+y_in*t; cols.append(c+u*rr[:, None]+np.c_[np.zeros(len(X)), y, np.zeros(len(X))])
    G = np.stack(cols, 1); V, T = grid(G, closed=False); put(M, 'liner', V, orient(V, T, lambda q: -(q-c)*[1, 0, 1]), 60)
    E = G[:, -1]; put(M, 'well', *fan(E, (0, 1, 0)), 60)
liner(archF, (0., .287), .246, .50, .335); liner(archR, (2.604, .288), .285, .52, .335)
# floor: between the sills and across, with a dark lip up to the bodywork
xs = np.r_[np.linspace(-.78, -.30, 14), np.linspace(-.25, 2.95, 40), np.linspace(3.0, 3.20, 8)]; yo = np.interp(xs, [-.80, -.76, -.70, -.60, -.50, -.36, .40, .50, .60, 2.20, 2.28, 2.90, 3.0, 3.10, 3.2, 3.26, 3.30], [.20, .42, .58, .70, .74, .50, .50, .74, .755, .77, .52, .52, .74, .64, .50, .36, .20]); zo = np.interp(xs, [-.80, -.6, -.3, .5, 2.2, 2.9, 3.0, 3.1, 3.3], [.232, .240, .250, .240, .250, .275, .315, .345, .36])
G = np.stack([np.c_[xs, yo*k, zo+q] for k, q in ((1.03, .030), (1., .004), (.97, 0), (.75, -.004), (.5, .006), (.28, .012), (.16, .050), (0, .060))], 1); G[:, -1, 1] = 0; V, T = grid(G, closed=False); put(M, 'well', V, orient(V, T, lambda c: np.broadcast_to([0, 0, -1.], c.shape)), 50)
# exhaust: pipe, rear muffler, tail pipe (left side)
bar(C_, 'steel', [(.35, .02, .235), (1.0, .0, .225), (1.9, -.02, .228), (2.25, -.10, .25), (2.60, -.16, .30), (2.80, -.22, .27)], (0, 0, 1), .050, .050, n=70, e=2., m=20)
q = superellipse(.088, .062, 2.8, 40); G = np.stack([np.c_[np.full(40, x), -.33+q[:, 0]*k, .258+q[:, 1]*k] for x, k in ((2.735, .02), (2.737, .80), (2.746, .95), (2.760, 1.), (3.045, 1.), (3.059, .95), (3.068, .80), (3.070, .02))]); V, T = grid(G); put(C_, 'steeldark', V, T, 40); bar(C_, 'steeldark', [(3.06, -.352, .262), (3.12, -.362, .262), (3.16, -.364, .259)], (0, 0, 1), .046, .046, n=16, e=2., m=24)
# cross members and springs seen through the arches
for x, z in ((0., .24), (2.604, .27)): bar(M, 'well', [(x+.02, .12, z), (x+.02, .45, z), (x, .66, z+.01)], (0, 0, 1), .085, .05, n=14, e=3.); bar(M, 'well', [(x+.03, .56, z+.08), (x+.05, .53, z+.40)], (1, 0, 0), .09, .09, n=10, e=2.)
save(M, 'under.pkl'); save(C_, 'underc.pkl')
# brake: caliper ahead of the axle and a dust shield behind the disc (wheel-centred, y outwards)
a = np.radians(np.linspace(-34, 30, 18)); rr = [(.079, -.103), (.079, -.030), (.086, -.024), (.112, -.022), (.133, -.026), (.139, -.036), (.139, -.098), (.133, -.106)]; G = np.stack([np.c_[-np.cos(t)*np.array([r for r, _ in rr]), np.array([y for _, y in rr]), np.sin(t)*np.array([r for r, _ in rr])] for t in a]); V, T = grid(G); put(B, 'caliper', V, T, 35); put(B, 'caliper', *fan(G[0], (0, 0, -1)), 35); put(B, 'caliper', *fan(G[-1], (0, 0, 1)), 35)
put(B, 'well', *lathe([(-.112, 1e-4), (-.110, .139), (-.096, .142), (-.094, .138), (-.104, .134), (-.106, 1e-4)], 48), 40); save(B, 'brake.pkl')
