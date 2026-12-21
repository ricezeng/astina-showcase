"""The rear wing and the roof spoiler. Their edges and thickness were drawn over photos 6636, 6637 and 6638."""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from cut import spline
unit = lambda v: v/np.linalg.norm(v, axis=-1, keepdims=True)
# ---- the wing: one thick moulding from foot to foot ----
# front and rear edge of the outer skin, from the foot over the rounded corner to the middle (right half)
FRONT = [(2.966, .641, 1.010), (3.022, .612, 1.072), (3.078, .576, 1.132), (3.112, .546, 1.170), (3.134, .505, 1.192), (3.148, .45, 1.1985)], [(3.170, .31, 1.2005), (3.1785, .192, 1.2010), (3.1760, .138, 1.2160), (3.1755, 0, 1.2165)]
REAR = [(3.226, .610, 1.008), (3.262, .590, 1.050), (3.302, .574, 1.106), (3.334, .553, 1.156), (3.350, .524, 1.188), (3.357, .484, 1.202), (3.360, .43, 1.2065)], [(3.367, .30, 1.2085), (3.3715, .192, 1.2090), (3.3720, .138, 1.2110), (3.3725, 0, 1.2115)]
LEG, TOP = 60, 100          # steps along the leg and along the top, about 4.5 mm each


def edge(leg, top):
    a = spline(np.array(leg), 0, LEG+1); k = np.array([leg[-1]]+top); y = np.linspace(k[0, 1], 0, TOP+1)[1:]
    X = np.vstack([a, np.c_[np.interp(-y, -k[:, 1], k[:, 0]), y, np.interp(-y, -k[:, 1], k[:, 2])]])
    n = 40; before, after = 2*X[0]-X[n:0:-1], X[-2:-n-2:-1]*[1, -1, 1]; X = gaussian_filter1d(np.vstack([before, X, after]), 2.6, axis=0)[n:-n]; X[-1, 1] = 0; return X


def hoop(rear_face=(.036, .014), depth=(.060, .027), step=3):
    """sections (stations, points, 3), front edge, rear edge. rear_face: its height on the leg and on the top; depth: greatest thickness on both"""
    L, R = edge(*FRONT), edge(*REAR); s = np.arange(len(L)); D = unit(R-L); W = np.linalg.norm(R-L, axis=1); t = unit(np.gradient((L+R)/2, axis=0)); up = unit(np.cross(t, D)); up *= np.sign(up[-1, 2]); up[-1, 1] = 0; up = unit(gaussian_filter1d(up, 3, axis=0, mode='nearest'))
    on_top = gaussian_filter1d(np.clip((s-(LEG-22))/34., 0, 1), 5, mode='nearest'); a = rear_face[0]+(rear_face[1]-rear_face[0])*on_top; b = depth[0]+(depth[1]-depth[0])*on_top
    keep = np.unique(np.r_[0:LEG+12:step, LEG+12:LEG+48:2*step, LEG+48:LEG+80:step, LEG+80:len(L):2*step, len(L)-1]); G = []
    for k in keep:
        w, f, g = W[k], a[k], b[k]
        outer = [(0, -.0075), (.0012, -.0040), (.0050, -.0008), (.013, .0016), (.030, .0036), (.060, .0050), (.100, .0052), (w*.62, .0040), (w*.80, .0024), (w-.012, .0006), (w-.0035, -.0002), (w-.0010, -.0010), (w, -.0034)]          # over the top to the crease
        inner = [(w-.0006, -f*.5), (w-.0020, -f+.0030), (w-.0040, -f+.0008), (w-.0085, -f-.0006), (w*.82, -f-(g-f)*.42), (w*.66, -f-(g-f)*.80), (w*.48, -g), (w*.32, -g*.97), (w*.18, -g*.80), (w*.08, -g*.53), (.0060, -g*.30), (.0014, -.0110)]          # rear face, then forwards along the inside
        q = np.array(outer+inner); G.append(L[k]+D[k]*q[:, :1]+up[k]*q[:, 1:])
    G = np.stack(G); mid = (L+R)[keep]/2; r = .050
    for i, k in enumerate(keep):          # the lower rear corner of the leg is round
        d = np.linalg.norm(mid[i]-mid[0])
        if d < r: cut = r-np.sqrt(max(r**2-(r-d)**2, 0)); G[i] -= D[k]*(np.clip((G[i]-L[k])@D[k]/W[k], 0, 1)**6*cut)[:, None]
    return G, L, R


# ---- the roof spoiler: a flat, satin moulding with a crisp rear crease ----
# crease and lower edge of its rear face, from the middle to the tip where they meet: (y, x, z)
CREASE = [(0, 2.578, 1.2722), (.12, 2.5775, 1.2717), (.22, 2.572, 1.2700), (.31, 2.560, 1.2660), (.38, 2.541, 1.2605), (.43, 2.520, 1.2525), (.47, 2.497, 1.2422), (.495, 2.4815, 1.2310), (.508, 2.474, 1.2222)]
LOWER = [(0, 2.560, 1.2374), (.12, 2.558, 1.2366), (.22, 2.550, 1.2345), (.31, 2.538, 1.2315), (.38, 2.522, 1.2285), (.43, 2.507, 1.2262), (.47, 2.491, 1.2240), (.495, 2.4800, 1.2222), (.508, 2.474, 1.2214)]


def visor(front, height):
    """front(y): x of its front edge; height(x, y): the body below. Returns the skin and the dark underside, as sections (stations, points, 3), and its rear face."""
    from scipy.interpolate import PchipInterpolator
    y = np.r_[np.linspace(0, .40, 33), np.linspace(.41, .47, 11), np.linspace(.4745, .5075, 13)]; at = lambda P: (lambda a: np.c_[PchipInterpolator(a[:, 0], a[:, 1])(y), y, PchipInterpolator(a[:, 0], a[:, 2])(y)])(np.array(P))
    C, B = at(CREASE), at(LOWER); xf = front(y); zf = gaussian_filter1d(height(xf, y), 2, mode='nearest'); F = np.c_[xf, y, zf+.0030]
    fade = np.clip((.5085-y)/.03, .12, 1)[:, None]; d1, d2 = C-F, B-C; e1 = unit(d1); n1 = unit(np.cross(e1, np.gradient(C, axis=0))); n1 *= np.sign(n1[:, 2:]); e2 = d2/np.maximum(np.linalg.norm(d2, axis=1, keepdims=True), 2e-3)
    skin = [np.c_[xf-.0012, y, zf-.006], F-[0, 0, .0012], F+e1*.0010]+[F+d1*t+n1*.0022*np.sin(np.pi*t) for t in (.12, .3, .5, .7, .86)]
    skin += [C-e1*.0040*fade, C-e1*.0014*fade-n1*.0002*fade, C+e2*.0012*fade-n1*.0002*fade, C+e2*.0036*fade]+[C+d2*t for t in (.30, .55, .80)]+[B-e2*.0022*fade, B-e2*.0006*fade-[.0006, 0, 0], B-[.0026, 0, .0006]*fade, B-[.0095, 0, -.0010]*fade]
    xg = B[:, 0]-.030; under = [skin[-1], np.c_[xg, y, np.minimum(height(xg, y)-.026, B[:, 2]-.012)]]
    return np.stack(skin, 1), np.stack(under, 1), C, B
