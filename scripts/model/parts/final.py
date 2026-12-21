"""All parts -> one GLB for the site: few nodes, one mesh per material, baked shading in _AO. python final.py out.glb"""
import sys, json, base64, pickle, numpy as np; from pathlib import Path; import glb
R = glb.R; ao = {k: np.frombuffer(base64.b64decode(v), np.uint8) for k, v in json.loads((R/'ao.json').read_text()).items()}
def part(f, node=None):
    d = pickle.loads((R/f'{f}.pkl').read_bytes()); o = {}
    for m, p in d.items():
        if m == 'seatinsert': p = {**p, 'U': p['U']+[.5, 0]}      # seat cloth into 0..1 so that it can be stored compactly
        a = ao.get(f'{node or f}|{m}'); assert a is not None and len(a) == len(p['V']), (f, m, None if a is None else len(a), len(p['V'])); o[m] = {**p, 'A': a}
    return o
def join(*fs):
    out = {}
    for f in fs:
        for m, p in part(f).items(): out.setdefault(m, []).append(p)
    r = {}
    for m, L in out.items(): n = np.cumsum([0]+[len(p['V']) for p in L]); r[m] = dict(V=np.vstack([p['V'] for p in L]), N=np.vstack([p['N'] for p in L]), T=np.vstack([p['T']+k for p, k in zip(L, n)]), U=np.vstack([p['U'] if 'U' in p else np.zeros((len(p['V']), 2)) for p in L]), A=np.hstack([p['A'] for p in L]))
    return r
st = {m: {**p, 'V': p['V'][:, [1, 0, 2]], 'N': p['N'][:, [1, 0, 2]], 'T': p['T'][:, ::-1]} for m, p in part('swheel', 'steering').items()}; wh, br = part('wheel', 'wheelF'), part('brake', 'brakeF')
groups = [('body', join('shell', 'trim', 'front', 'rear', 'misc', 'under', 'detail'), True, None, False, 0), ('centre', join('frontc', 'rearc', 'miscc', 'underc'), False, None, False, 0), ('cabin', join('cabin'), True, None, False, 0), ('dash', join('cabinc'), False, None, False, 0), ('steering', st, False, [1.0, .36, .79], False, 24.), ('wheelF', wh, True, [.002, .814, .287], True, 0), ('wheelR', wh, True, [2.604, .808, .288], True, 0), ('brakeF', br, True, [.002, .814, .287], False, 0), ('brakeR', br, True, [2.604, .808, .288], False, 0)]
# GROUND: a grid on the road whose shading is the soft shadow under the car (glTF axes -> car axes)
GX, GZ, GW, GL = 73, 121, 3.6, 6.4; i, j = np.meshgrid(np.arange(GZ), np.arange(GX), indexing='ij'); X, Z = (j/(GX-1)-.5)*GW, (i/(GZ-1)-.5)*GL; ss = lambda q: (lambda a: a*a*(3-2*a))(np.clip(q, 0, 1)); fade = ss((1-np.abs(X)/(GW/2))/.42)*ss((1-np.abs(Z)/(GL/2))/.30); V = np.c_[1.3025-Z.ravel(), -X.ravel(), np.zeros(X.size)]; i, j = i[:-1, :-1].ravel(), j[:-1, :-1].ravel(); k = i*GX+j; T = np.vstack([np.c_[k, k+GX, k+1], np.c_[k+1, k+GX, k+GX+1]]); e = np.cross(V[T[:, 1]]-V[T[:, 0]], V[T[:, 2]]-V[T[:, 0]]); T = np.where(e[:, 2:] < 0, T[:, ::-1], T)
groups.append(('ground', {'ground': dict(V=V, N=np.tile([0, 0, 1.], (len(V), 1)), T=T, A=np.round(255-(255-ao['ground|ground'].astype(float))*fade.ravel()).astype(np.uint8))}, False, None, False, 0))
n = glb.write(sys.argv[1], groups); t = {g[0]: sum(len(p['T']) for p in g[1].values()) for g in groups}; print(sys.argv[1], Path(sys.argv[1]).stat().st_size//1024, 'KB', n, 'materials; triangles', t, 'drawn', sum(v*(2 if g[2] else 1) for v, g in zip(t.values(), groups)), 'draw calls', sum(len(g[1])*(2 if g[2] else 1) for g in groups))
