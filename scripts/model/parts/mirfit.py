"""mirror housing (right side): rounded, tapered shell fitted to its outline boxes in six photos"""
import sys
from views import *; from scipy.optimize import least_squares
K = 1.24
def tile(v, pad, side, q, w=620):
    P = np.array([(.60, .80*side, .88), (.80, 1.02*side, 1.03)]); u = pj(v, P); lo, hi = u.min(0)-pad, u.max(0)+pad; H = hires(v); lo = np.maximum((lo*H).astype(int), 0)/H; k = (np.array([(hi[0]*H)]).astype(int)[0]/H-lo[0])/w; return [None if a is None else a*K*k+lo[i % 2] for i, a in enumerate(q)]
# view, pad, side, (left, top, right, bottom) in the shown sheet, tile-relative; None = not visible
OB = [('p6633', 24, 1, (100, 38, 362, 210)), ('p6632', 24, 1, (182, 70, 490, 240)), ('p6631', 24, 1, (227, 122, None, None)), ('p6631', 24, -1, (None, 105, 220, None)), ('p6629', 24, -1, (15, 32, 283, 209)), ('p6636', 16, 1, (None, 74, 295, None))]
obs = [(v, s, tile(v, p, s, q)) for v, p, s, q in OB]
def outline(p, n=96):
    """(y, z) outline of the rim, counter-clockwise seen from behind"""
    yc, hy, zc, hz, tp, sl = p[2:8]; t = np.linspace(0, 2*np.pi, n, endpoint=False); c, s = np.cos(t), np.sin(t); ex = np.where(c > 0, 2.7, 4.6); a = np.sign(c)*np.abs(c)**(2/ex); b = np.sign(s)*np.abs(s)**(2/ex); return np.c_[yc+hy*a, zc+sl*a+(hz-tp*a)*b]
def shell(p, ns=13, n=96, e=2.5):
    """grid (ns, n, 3) from the rim (0) to the front (last)"""
    xr, yaw, yc, hy, zc, hz, tp, sl, d = p; O = outline(p, n); c = np.array([yc-.006, zc+.002]); s = np.sin(np.linspace(0, np.pi/2, ns)); f = (1-s**e)**(1/e); f[-1] = 0; G = []
    for k in range(ns): q = c+(O-c)*np.clip(f[k], 0, 1); x = xr-d*s[k]+np.tan(yaw)*(q[:, 0]-yc); G.append(np.c_[x, q])
    return np.stack(G)
def res(p):
    V = shell(p, 9, 48).reshape(-1, 3); r = []
    for v, s, o in obs:
        u = pj(v, V*[1, s, 1]); e = [u[:, 0].min(), u[:, 1].min(), u[:, 0].max(), u[:, 1].max()]; r += [0. if b is None else (a-b)/1.5 for a, b in zip(e, o)]
    return np.r_[np.array(r), (p-p0)/np.array([.05, .15, .03, .02, .02, .015, .006, .006, .02])*.6]
p0 = np.array([.79, .10, .915, .100, .955, .060, .006, .004, .115])
if __name__ == '__main__':
    s_ = least_squares(res, p0); p = s_.x; print(dict(zip('xr yaw yc hy zc hz taper slope depth'.split(), p.round(4)))); r = (s_.fun[:24]*1.5).reshape(-1, 4).round(1); print(*[f'{o[0]}{o[1]:+d} {q}' for o, q in zip(obs, r.tolist())], sep='\n'); np.save(DATA/'mirror.npy', p)
