"""Cameras of the ten photos the car was measured from: car frame (metres) <-> pixels.

Car frame: x = metres behind the front axle, y = metres to the car's right, z = metres above the road.
Views are called p6633 and so on, after the photo. A trailing L means mirrored, for the car's left side.
The photos themselves are not needed: only where the camera stood (data/ba.npz).
"""
import json
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as Rot

HERE = Path(__file__).resolve().parent
DATA, WORK = HERE.parent/'data', HERE.parent/'work'
WORK.mkdir(exist_ok=True)

_solved = np.load(DATA/'ba.npz')
_f, _k = float(_solved['f']), float(_solved['k1'])
PH = {str(name)[4:]: pose for name, pose in zip(_solved['photos'], _solved['poses'])}
MIR = np.array([1., -1., 1.])
# the part of each photo that was enlarged on screen while measuring: left, top, right, bottom
SHEETS = {'p6631': (120, 720, 1500, 1970), 'p6636': (70, 720, 1470, 1810), 'p6639': (0, 500, 2400, 1500), 'p6632': (150, 740, 1700, 1830), 'p6629': (30, 540, 1720, 1850),
          'p6637': (0, 560, 1800, 1990), 'p66352': (20, 770, 1800, 1940), 'p6633': (0, 980, 1730, 1880), 'p66342': (0, 830, 1800, 1860), 'p6638': (0, 830, 1800, 1990)}
CROPS = json.loads((DATA/'crops.json').read_text())


def split(v):
    v = v.split('@')[0]
    return (v[:-1], True) if v.endswith('L') else (v, False)


def size(v):
    """width and height in the pixels used for measuring"""
    return (2400, 1800) if split(v)[0] == 'p6639' else (1800, 2400)


def hires(v):
    """how much larger the original photo is (4284 x 5712)"""
    return 2.38


def box(v):
    return CROPS[v.split('@')[1]]['box'] if '@' in v else SHEETS[split(v)[0]]


def zm(v):
    if '@' in v: return CROPS[v.split('@')[1]]['zoom']
    b = box(v)
    return min(1.4, 1900/(b[2]-b[0]))


def crop2img(v, p):
    """a point picked in an enlarged part -> pixels in the photo"""
    return np.atleast_2d(np.asarray(p, float))/zm(v)+np.array(box(v)[:2])


def pj(v, X):
    """car frame -> pixels"""
    v, mirrored = split(v)
    X = np.atleast_2d(X)*(MIR if mirrored else 1)
    q = PH[v[1:]]
    c = (X-q[3:6])@Rot.from_rotvec(q[:3]).as_matrix().T
    z = np.maximum(c[:, 2], 1e-3)
    x, y = c[:, 0]/z, c[:, 1]/z
    r = 1+_k*(x*x+y*y)
    w, h = size(v)
    return np.c_[_f*x*r+w/2, _f*y*r+h/2]


def rays(v, uv):
    """pixels -> (where the camera stood, directions) in the car frame"""
    v, mirrored = split(v)
    uv = np.atleast_2d(np.asarray(uv, float))
    w, h = size(v)
    xd, yd = (uv[:, 0]-w/2)/_f, (uv[:, 1]-h/2)/_f
    x, y = xd, yd
    for _ in range(10):
        r = 1+_k*(x*x+y*y)
        x, y = xd/r, yd/r
    q = PH[v[1:]]
    D = np.c_[x, y, np.ones_like(x)]@Rot.from_rotvec(q[:3]).as_matrix()
    D = D/np.linalg.norm(D, axis=1, keepdims=True)
    return q[3:6]*(MIR if mirrored else 1), D*(MIR if mirrored else 1)


def on_plane(v, uv, axis, value):
    """where the line of sight through a pixel meets the plane x, y or z = value"""
    O, D = rays(v, uv)
    i = 'xyz'.index(axis)
    return O+((value-O[i])/D[:, i])[:, None]*D


def tl(v, pad, pts, q, w=1200, K=1.2):
    """a point picked in a picture cropped around the given points -> pixels in the photo"""
    u = pj(v, np.array(pts))
    lo, hi = u.min(0)-pad, u.max(0)+pad
    H = hires(v)
    lo = np.maximum((lo*H).astype(int), 0)/H
    return np.array(q, float)*K*(int(hi[0]*H)/H-lo[0])/w+lo
