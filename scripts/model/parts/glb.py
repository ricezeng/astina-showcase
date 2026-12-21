"""pickled part meshes -> GLB. python glb.py out.glb a.pkl b.pkl:whole ...   (right half is mirrored by a second node)"""
import sys, json, struct, pickle, numpy as np; from pathlib import Path
R = Path(__file__).resolve().parent.parent/'work'
def conv(a, pos): return np.c_[-a[:, 1], a[:, 2], (1.3025 if pos else 0)-a[:, 0]].astype(np.float32)
def write(out, groups):
    """groups: [(node name, {material: dict(V,N,T,U,A?)}, mirrored?, position or None)]"""
    buf = bytearray(); bv, ac, meshes, nodes, mats, mi, roots = [], [], [], [], [], {}, []
    def add(arr, typ, comp, target, mm=False):
        while len(buf) % 4: buf.append(0)
        o = len(buf); b = arr.tobytes(); buf.extend(b); bv.append(dict(buffer=0, byteOffset=o, byteLength=len(b), target=target)); a = dict(bufferView=len(bv)-1, componentType=comp, count=int(arr.shape[0] if typ != 'SCALAR' else arr.size), type=typ)
        if mm: a['min'], a['max'] = arr.min(0).tolist(), arr.max(0).tolist()
        ac.append(a); return len(ac)-1
    shared = {}
    for name, d, mir, at, turn, tilt in groups:
        prims = []
        for k, p in (d.items() if id(d) not in shared else ()):
            if k not in mi: mi[k] = len(mats); mats.append(dict(name=k))
            V = p['V']; T = p['T']; at_ = dict(POSITION=add(conv(V, at is None), 'VEC3', 5126, 34962, True), NORMAL=add(conv(p['N'], False), 'VEC3', 5126, 34962))
            if 'U' in p and np.abs(p['U']).max() > 0 and k in UVMATS: at_['TEXCOORD_0'] = add(p['U'].astype(np.float32), 'VEC2', 5126, 34962)
            if 'A' in p: at_['_AO'] = add((p['A']/255).astype(np.float32) if p['A'].dtype == np.uint8 else p['A'].astype(np.float32), 'SCALAR', 5126, 34962)
            prims.append(dict(attributes=at_, indices=add(T.astype(np.uint32).ravel(), 'SCALAR', 5125, 34963), material=mi[k]))
        if id(d) not in shared: meshes.append(dict(name=name, primitives=prims)); shared[id(d)] = len(meshes)-1
        mx = shared[id(d)]; n = dict(name=name, mesh=mx)
        if at is not None: n['translation'] = conv(np.array([at], float), True)[0].tolist()
        if tilt: n['rotation'] = [float(np.sin(np.radians(tilt)/2)), 0., 0., float(np.cos(np.radians(tilt)/2))]
        def place(n):      # pivot: a node at the axis with the mesh underneath (compression moves the mesh's own node)
            if at is not None: nodes.append(dict(name=n['name']+'Mesh', mesh=n.pop('mesh'))); n['children'] = [len(nodes)-1]
            nodes.append(n); roots.append(len(nodes)-1)
        place(n)
        if mir: m = dict(name=name+'.L', mesh=mx, **(dict(rotation=[0, 1, 0, 0]) if turn else dict(scale=[-1, 1, 1]))); m.update({} if at is None else dict(translation=(conv(np.array([at], float), True)[0]*[-1, 1, 1]).tolist())); place(m)
    while len(buf) % 4: buf.append(0)
    g = dict(asset=dict(version='2.0', generator='astina build'), scene=0, scenes=[dict(nodes=roots)], nodes=nodes, meshes=meshes, materials=mats, accessors=ac, bufferViews=bv, buffers=[dict(byteLength=len(buf))]); j = json.dumps(g, separators=(',', ':')).encode(); j += b' '*(-len(j) % 4)
    Path(out).write_bytes(struct.pack('<III', 0x46546C67, 2, 28+len(j)+len(buf))+struct.pack('<II', len(j), 0x4E4F534A)+j+struct.pack('<II', len(buf), 0x004E4942)+bytes(buf)); return len(mats)
UVMATS = {'revlens', 'clearlens', 'amber', 'red', 'plate', 'panelred', 'seatinsert', 'gauges', 'headglass', 'tyre'}
if __name__ == '__main__':
    gr = []; seen = {}
    for f in sys.argv[2:]:
        q = f.split(':'); o = dict(a.split('=') for a in q[1:] if '=' in a); k = q[0]; d = seen.setdefault(k, pickle.loads((R/k).read_bytes()))
        if 'tilt' in o: d = {m: {**p, 'V': p['V'][:, [1, 0, 2]], 'N': p['N'][:, [1, 0, 2]], 'T': p['T'][:, ::-1]} for m, p in d.items()}   # wheel frame (right, to the driver, up) -> car axes
        gr.append((o.get('name', k[:-4]), d, 'whole' not in q, [float(a) for a in o['at'].split(',')] if 'at' in o else None, 'turn' in q, float(o.get('tilt', 0))))
    n = write(sys.argv[1], gr); print(sys.argv[1], Path(sys.argv[1]).stat().st_size//1024, 'KB', n, 'materials', sum(len(p['T'])*(2 if g[2] else 1) for g in gr for p in g[1].values()), 'triangles')
