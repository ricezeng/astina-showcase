"""The face of the alloy wheel, as one surface stretched between measured lines.

data/wheel.json holds two lines of one spoke, in mm (to the right, outwards, and how deep behind the lip of the rim):
the edge of a window, and the sharp crease round it. Both were measured on one photo of a wheel. Its five spokes are the
same shape seen from five sides, which gives the depth.
"""
import json
from geo import *
import shapely.geometry as sg
from scipy.ndimage import gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve

LIP = .1985     # where the face meets the lip of the rim (metres from the middle)
MIDDLE = .0575  # how far the flat middle goes
CAP = .0110     # how deep the cap lies behind the lip
BOLT, CAPR = .0168, .0272   # the holes for the wheel nuts and for the cap
BOLTS = np.array([[0, 1], [-1, 0], [0, -1], [1, 0]])*.0508
STEP = .0005    # the grid that the surface is worked out on


def turned(q, k):
    """a line of the first spoke, on the k-th"""
    a = np.radians(72*k); q = np.asarray(q)
    return np.c_[q[:, :2]@np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]), q[:, 2:]]


def lines():
    d = json.load(open(DATA/'wheel.json')); w, c = (np.array(d[k])/1000 for k in ('window', 'crease'))
    w = along(spline(w, .3, 900, True), 151)[:-1]; c = along(spline(c, .35, 700), 110)
    # its sharp end runs on to the lip
    out = unit(c[:1]-c[8:9])[0]; far = (.1945-np.hypot(*c[0, :2]))/(out[:2]@unit(c[:1, :2])[0]); tip = c[0]+out*far; tip[2] = .0008
    return w, np.vstack([along(np.vstack([tip, c[0]]), max(3, int(far/.002)))[:-1], c])


def stretch(w, c):
    """How deep the face lies, on a grid: like a skin between the lip, the creases, the windows and the flat middle."""
    n = int(.2/STEP); axis = np.arange(-n, n+1)*STEP; X, Y = np.meshgrid(axis, axis); R = np.hypot(X, Y)
    deep = np.full(X.shape, np.nan); deep[R >= .1965] = np.interp(R[R >= .1965], [.1965, .2], [.0012, .0006]); deep[R <= MIDDLE] = CAP+.0006
    def lay(q): q = along(q, step=STEP*.4); i = np.round(q[:, :2]/STEP).astype(int)+n; deep[i[:, 1], i[:, 0]] = q[:, 2]
    for k in range(5):
        ring = turned(w, k); inside = shapely.contains_xy(sg.Polygon(ring[:, :2]), X, Y)
        deep[inside] = ring[cKDTree(ring[:, :2]).query(np.c_[X[inside], Y[inside]])[1], 2]; lay(np.vstack([ring, ring[:1]])); lay(turned(c, k))
    free = np.isnan(deep); number = np.full(X.shape, -1); number[free] = np.arange(free.sum()); y, x = np.where(free); known = np.zeros(len(y))
    rows, cols, values = [number[y, x]], [number[y, x]], [np.full(len(y), 4.)]
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        o = number[y+dy, x+dx]; g = o >= 0; rows.append(number[y, x][g]); cols.append(o[g]); values.append(np.full(g.sum(), -1.)); known[~g] += deep[y[~g]+dy, x[~g]+dx]
    deep[free] = spsolve(coo_matrix((np.concatenate(values), (np.concatenate(rows), np.concatenate(cols)))).tocsc(), known)
    # The creases are a little rounded, and the flat middle and the lip go over into the spokes softly.
    sharp, soft, softer = (gaussian_filter(deep, x/STEP) for x in (.0012, .0030, .0070)); a, b = (np.exp(-((R-at)/wide)**4) for at, wide in ((MIDDLE, .013), (.1935, .0075)))
    return sharp+(softer-sharp)*a+(soft-sharp)*b*(1-a)


def look(field, q): return map_coordinates(field, [q[:, 1]/STEP+(len(field)-1)/2, q[:, 0]/STEP+(len(field)-1)/2], order=1)


def circle(r, n, at=(0, 0)): a = np.linspace(0, 2*np.pi, n, endpoint=False); return np.c_[at[0]+r*np.cos(a), at[1]+r*np.sin(a)]


def beside(line, off, step):
    """points along a line, a little to one side of it"""
    g = sg.LineString(line).parallel_offset(abs(off), 'left' if off > 0 else 'right') if off else sg.LineString(line)
    return np.vstack([along(np.asarray(x.coords), step=step) for x in getattr(g, 'geoms', [g]) if x.length > step*2])


def weave(area, edge, rows, grid):
    """triangles over an area whose edge is given by points, following rows of points, with a grid between them"""
    pts = edge
    for row in rows+[None]:
        if row is None: a = np.arange(-LIP, LIP, grid); x, y = np.meshgrid(a, a*np.sqrt(.75)); x = x+(np.arange(len(a)) % 2)[:, None]*grid/2; row = np.c_[x.ravel(), y.ravel()]
        gap = grid*.62 if len(row) > 9000 or row is rows[-1] else None; row = row[shapely.contains_xy(area, row)]
        near = cKDTree(pts).query(row)[0]; pts = np.vstack([pts, row[near > (gap or .0009)]])
    T = Delaunay(pts).simplices; a, b, c = (pts[T[:, i]] for i in range(3)); size = np.abs(np.cross(np.c_[b-a, np.zeros(len(T))], np.c_[c-a, np.zeros(len(T))])[:, 2])
    return pts, T[shapely.contains_xy(area, pts[T].mean(1)) & (size > 1e-9)].astype(int)


def face():
    """points (flat), how far out they are, normals, triangles, the edges of the windows, and out(q) for any place"""
    w, c = lines(); deep = stretch(w, c); gy, gx = np.gradient(deep, STEP); out = lambda q: CAP-look(deep, np.asarray(q))
    windows = [turned(w, k)[:, :2] for k in range(5)]; holes = [sg.Polygon(x) for x in windows]+[sg.Point(b).buffer(BOLT, quad_segs=10) for b in BOLTS]+[sg.Point(0, 0).buffer(CAPR, quad_segs=16)]
    area = sg.Polygon(circle(LIP, 200)).difference(shapely.union_all(holes)); edge = np.vstack([circle(LIP, 200), circle(CAPR, 64)]+windows+[circle(BOLT, 40, b) for b in BOLTS])
    rows = [np.vstack([circle(BOLT+d, 40, b) for b in BOLTS for d in (.001, .0024)]+[circle(r, n) for r, n in ((.1965, 190), (.1940, 180), (.1912, 160), (.1880, 140), (CAPR+.0012, 56))]+[circle(r, 72) for r in (.046, .052, .057, .062, .068)])]
    crease = [turned(c, k)[:, :2] for k in range(5)]
    for off, step in ((0, .0028), (.0010, .0028), (-.0010, .0028), (.0022, .0030), (-.0022, .0030), (.0038, .0036), (-.0038, .0036)): rows.append(np.vstack([beside(x, off, step) for x in crease]))
    for off, step in ((.0010, .0030), (.0026, .0033), (.0050, .0040), (.0082, .0048)): rows.append(np.vstack([along(np.asarray(sg.Polygon(x).buffer(off, quad_segs=6).exterior.coords), step=step)[:-1] for x in windows]))
    q, T = weave(area, edge, rows, .0062)
    # the rims of the nut holes are rounded, and the edges of the windows turn inwards
    bolt = np.min([np.hypot(*(q-b).T) for b in BOLTS], 0)-BOLT; y = out(q)-.0010*np.clip(1-bolt/.0016, 0, 1)**2
    return q, y, unit(np.c_[-look(gx, q), np.ones(len(q)), look(gy, q)]), T, windows, out
