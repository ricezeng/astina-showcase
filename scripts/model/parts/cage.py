"""Coarse control cage of the right half of the body (x back, y right, z up; metres) and Catmull-Clark subdivision as sparse matrices."""
import numpy as np, scipy.sparse as sp
NJ, NK = 6, 6   # columns centre->shoulder, rows shoulder->sill
TOP = np.array([  # rows i, columns j0 centre .. j6 shoulder
 [(-.805,0,.612),(-.795,.16,.611),(-.750,.32,.608),(-.700,.45,.612),(-.655,.56,.612),(-.620,.64,.605),(-.585,.69,.598)],
 [(-.660,0,.672),(-.655,.17,.672),(-.620,.34,.662),(-.585,.48,.655),(-.550,.60,.645),(-.520,.69,.630),(-.490,.745,.600)],
 [(-.460,0,.738),(-.455,.18,.738),(-.440,.365,.733),(-.420,.52,.722),(-.400,.65,.705),(-.385,.735,.675),(-.370,.79,.620)],
 [(-.200,0,.818),(-.195,.19,.818),(-.180,.385,.808),(-.155,.55,.792),(-.130,.69,.770),(-.115,.765,.735),(-.105,.815,.672)],
 [( .030,0,.880),( .040,.20,.878),( .080,.395,.872),( .160,.57,.862),( .220,.70,.845),( .250,.775,.800),( .270,.822,.730)],
 [( .160,0,.918),( .180,.22,.914),( .250,.44,.903),( .420,.685,.888),( .470,.715,.884),( .515,.74,.878),( .560,.758,.870)],
 [( .420,0,1.045),( .435,.20,1.043),( .490,.42,1.030),( .620,.64,.985),( .700,.68,.955),( .740,.712,.920),( .780,.748,.876)],
 [( .700,0,1.165),( .710,.20,1.163),( .750,.39,1.148),( .840,.57,1.120),( .920,.615,1.085),( .970,.672,.990),(1.020,.738,.883)],
 [( .950,0,1.272),( .955,.19,1.270),( .985,.36,1.258),(1.060,.515,1.237),(1.150,.575,1.185),(1.200,.652,1.040),(1.240,.732,.892)],
 [(1.280,0,1.325),(1.285,.19,1.323),(1.300,.36,1.312),(1.330,.505,1.288),(1.380,.555,1.235),(1.400,.637,1.070),(1.420,.727,.905)],
 [(1.650,0,1.352),(1.650,.19,1.350),(1.650,.36,1.338),(1.650,.500,1.312),(1.650,.548,1.250),(1.650,.630,1.085),(1.650,.720,.918)],
 [(2.000,0,1.352),(2.000,.19,1.350),(2.000,.355,1.335),(2.000,.498,1.303),(2.000,.552,1.232),(2.000,.632,1.090),(2.000,.712,.937)],
 [(2.318,0,1.335),(2.318,.19,1.331),(2.315,.35,1.312),(2.310,.495,1.262),(2.310,.572,1.178),(2.310,.640,1.070),(2.310,.703,.958)],
 [(2.550,0,1.240),(2.550,.20,1.237),(2.550,.37,1.221),(2.550,.520,1.180),(2.560,.600,1.095),(2.570,.655,1.032),(2.580,.702,.977)],
 [(2.790,0,1.128),(2.790,.20,1.126),(2.785,.39,1.112),(2.765,.555,1.080),(2.757,.630,1.033),(2.737,.676,1.004),(2.720,.706,.983)],
 [(2.945,0,1.048),(2.943,.21,1.046),(2.932,.41,1.038),(2.905,.580,1.024),(2.890,.645,1.006),(2.870,.690,.990),(2.845,.718,.970)],
 [(3.030,0,1.009),(3.028,.21,1.008),(3.018,.42,1.006),(2.995,.590,1.001),(2.985,.655,.990),(2.972,.702,.969),(2.955,.738,.940)],
 [(3.276,0,1.004),(3.273,.21,1.005),(3.262,.42,1.006),(3.225,.575,.995),(3.180,.655,.972),(3.125,.708,.945),(3.070,.750,.915)]])
FRONT = np.array([  # rows k1..k6, columns j0..j6
 [(-.825,0,.560),(-.818,.16,.560),(-.785,.33,.560),(-.735,.47,.563),(-.680,.58,.566),(-.630,.655,.568),(-.585,.705,.570)],
 [(-.845,0,.505),(-.838,.16,.505),(-.805,.34,.505),(-.755,.48,.508),(-.695,.59,.512),(-.640,.668,.516),(-.580,.722,.520)],
 [(-.850,0,.440),(-.843,.16,.440),(-.812,.34,.440),(-.762,.485,.443),(-.700,.597,.447),(-.640,.676,.452),(-.575,.730,.458)],
 [(-.848,0,.365),(-.841,.16,.365),(-.810,.34,.365),(-.760,.485,.367),(-.698,.597,.370),(-.637,.676,.373),(-.570,.730,.378)],
 [(-.835,0,.285),(-.828,.16,.285),(-.797,.34,.285),(-.746,.48,.285),(-.685,.590,.286),(-.625,.667,.288),(-.560,.718,.290)],
 [(-.800,0,.205),(-.793,.16,.205),(-.762,.33,.205),(-.710,.465,.205),(-.650,.572,.206),(-.592,.645,.208),(-.530,.692,.210)]])
REAR = np.array([
 [(3.293,0,.925),(3.288,.21,.922),(3.268,.42,.918),(3.215,.60,.910),(3.160,.68,.905),(3.110,.735,.895),(3.070,.775,.880)],
 [(3.325,0,.800),(3.320,.21,.800),(3.295,.43,.800),(3.235,.62,.800),(3.180,.71,.800),(3.120,.765,.800),(3.060,.802,.800)],
 [(3.385,0,.680),(3.380,.21,.680),(3.350,.43,.680),(3.280,.64,.680),(3.210,.74,.680),(3.130,.800,.680),(3.040,.830,.680)],
 [(3.370,0,.520),(3.365,.21,.520),(3.335,.43,.520),(3.265,.64,.520),(3.190,.74,.520),(3.110,.800,.520),(3.020,.832,.520)],
 [(3.330,0,.360),(3.325,.21,.360),(3.290,.42,.360),(3.220,.61,.360),(3.140,.71,.360),(3.070,.775,.360),(2.980,.812,.360)],
 [(3.270,0,.260),(3.265,.21,.260),(3.230,.41,.260),(3.160,.59,.260),(3.080,.69,.260),(3.010,.750,.260),(2.930,.790,.260)]])
NI = len(TOP)-1
SZ = {0:(.570,.520,.458,.378,.290,.210),1:(.575,.530,.465,.385,.295,.210),2:(.592,.545,.480,.395,.300,.210),3:(.640,.590,.520,.430,.310,.210),4:(.700,.650,.570,.450,.310,.210),5:(.832,.745,.620,.460,.310,.210)}
SY = {0:(.705,.722,.730,.730,.718,.692),1:(.763,.780,.787,.787,.775,.748),2:(.806,.820,.827,.826,.815,.788),3:(.829,.842,.848,.846,.835,.802),4:(.836,.847,.851,.846,.826,.782),5:(.800,.835,.850,.842,.820,.772)}
SIDE = np.zeros((NI+1, NK, 3))
for i in range(NI+1):
    x0, y0, z0 = TOP[i, NJ]
    if i in SZ: z, y = SZ[i], SY[i]; x = np.full(6, x0) if i else FRONT[:, NJ, 0]
    elif i == NI: SIDE[i] = REAR[:, NJ]; continue
    else:
        z = (z0-.036, z0-.125, .645, .465, .310, .210); y = (y0+.034, y0+.082, .846, .840, .816, .768); x = np.full(6, x0)
        if i >= 14:
            f = (i-13)/4; R_ = REAR[:, NJ]; y = tuple(np.array(y)*(1-f)+R_[:, 1]*f); z = tuple(np.array(z)*(1-f)+R_[:, 2]*f); x = TOP[13, NJ, 0]+(R_[:, 0]-TOP[13, NJ, 0])*{14: .30, 15: .56, 16: .79}[i]
    SIDE[i] = np.c_[x, y, z]
def build():
    """-> P0 (n,3), quads, dict of named index grids, creases {(a,b): sharpness}, centre-line vertex mask"""
    P, T_, S_, F_, R_ = [], np.zeros((NI+1, NJ+1), int), np.zeros((NI+1, NK+1), int), np.zeros((NJ+1, NK+1), int), np.zeros((NJ+1, NK+1), int)
    def add(p): P.append(p); return len(P)-1
    for i in range(NI+1):
        for j in range(NJ+1): T_[i, j] = add(TOP[i, j])
    S_[:, 0] = T_[:, NJ]
    for i in range(NI+1):
        for k in range(NK): S_[i, k+1] = add(SIDE[i, k])
    F_[:, 0] = T_[0]; R_[:, 0] = T_[NI]; F_[NJ] = S_[0]; R_[NJ] = S_[NI]
    for j in range(NJ):
        for k in range(NK): F_[j, k+1] = add(FRONT[k, j]); R_[j, k+1] = add(REAR[k, j])
    Q = []
    for i in range(NI):
        for j in range(NJ): Q.append((T_[i, j], T_[i+1, j], T_[i+1, j+1], T_[i, j+1]))
        for k in range(NK): Q.append((S_[i, k], S_[i+1, k], S_[i+1, k+1], S_[i, k+1]))
    for j in range(NJ):
        for k in range(NK): Q.append((F_[j, k], F_[j+1, k], F_[j+1, k+1], F_[j, k+1])); Q.append((R_[j, k], R_[j, k+1], R_[j+1, k+1], R_[j+1, k]))
    C = {}
    def cr(a, b, s): C[(min(a, b), max(a, b))] = s
    for j in range(3): cr(T_[5, j], T_[5, j+1], 4)                            # windscreen base
    for i in range(5, 15): cr(T_[i, NJ], T_[i+1, NJ], 1 if i == 5 else 3 if i < 12 else (2 if i < 13 else 1))   # belt line, fading to the rear
    for i in range(5, 8): cr(T_[i, 3], T_[i+1, 3], 2)                          # windscreen pillar
    for i in range(8, 15): cr(T_[i, 3], T_[i+1, 3], 1)                         # roof side
    for j in range(3): cr(T_[8, j], T_[8, j+1], 1)                             # windscreen top
    for j in range(NJ-1): cr(T_[0, j], T_[0, j+1], 1)                          # nose
    for j in range(NJ-2): cr(T_[NI, j], T_[NI, j+1], 3 if j < 3 else 2)        # boot edge
    for j in range(3): cr(T_[16, j], T_[16, j+1], 1)                           # rear glass base
    P = np.array(P, float); cl = np.zeros(len(P), bool); cl[T_[:, 0]] = cl[F_[0]] = cl[R_[0]] = True
    return P, np.array(Q), dict(T=T_, S=S_, F=F_, R=R_), C, cl
def mirror(n, Q, cl, C):
    """full cage from the half: matrix (2n-half) and faces"""
    idx = np.full(n, -1); other = np.where(~cl)[0]; idx[cl] = np.where(cl)[0]; idx[other] = n+np.arange(len(other)); N = n+len(other)
    M = sp.coo_matrix((np.ones(N), (np.arange(N), np.r_[np.arange(n), other])), (N, n)).tocsr(); sgn = np.r_[np.ones(n), -np.ones(len(other))]
    Qm = idx[Q][:, ::-1]; Cm = {(min(idx[a], idx[b]), max(idx[a], idx[b])): s for (a, b), s in C.items()}
    return M, sgn, np.vstack([Q, Qm]), {**C, **Cm}
def subdivide(n, Q, C):
    """one Catmull-Clark step: (matrix, new quads, new creases). Open borders are sharp."""
    m = len(Q); E = np.vstack([np.c_[Q[:, i], Q[:, (i+1) % 4]] for i in range(4)]); Es = np.sort(E, 1); U, inv = np.unique(Es, axis=0, return_inverse=True); inv = inv.ravel(); ne = len(U); fe = inv.reshape(4, m).T
    cnt = np.bincount(inv, minlength=ne); sh = np.array([C.get((a, b), 0) for a, b in U], float); sh[cnt == 1] = 99
    Ff = sp.coo_matrix((np.full(4*m, .25), (np.repeat(np.arange(m), 4), Q.ravel())), (m, n)).tocsr()
    mid = sp.coo_matrix((np.full(2*ne, .5), (np.repeat(np.arange(ne), 2), U.ravel())), (ne, n)).tocsr()
    ef = sp.coo_matrix((np.ones(4*m), (inv, np.tile(np.arange(m), 4))), (ne, m)).tocsr(); smooth = mid*.5+(sp.diags(.5/np.maximum(cnt, 1))@ef)@Ff
    w = np.clip(sh, 0, 1); Ee = sp.diags(1-w)@smooth+sp.diags(w)@mid
    nf = np.bincount(Q.ravel(), minlength=n); val = np.bincount(U.ravel(), minlength=n); vf = sp.coo_matrix((np.ones(4*m), (Q.ravel(), np.repeat(np.arange(m), 4))), (n, m)).tocsr(); ve = sp.coo_matrix((np.ones(2*ne), (U.ravel(), np.repeat(np.arange(ne), 2))), (n, ne)).tocsr()
    I = sp.identity(n, format='csr'); vs = sp.diags(1/val)@(sp.diags(1/np.maximum(nf, 1))@vf@Ff+2*sp.diags(1/val)@ve@mid+sp.diags(val-3.)@I)
    shp = (sh > 0).astype(float); ns = np.bincount(U.ravel(), weights=np.repeat(shp, 2), minlength=n); vmin = np.zeros(n); 
    avg = np.bincount(U.ravel(), weights=np.repeat(np.minimum(sh, 1)*shp, 2), minlength=n)/np.maximum(ns, 1)
    nb = sp.coo_matrix((np.r_[shp, shp], (np.r_[U[:, 0], U[:, 1]], np.r_[U[:, 1], U[:, 0]])), (n, n)).tocsr(); crs = .75*I+.125*nb
    tc = np.where(ns == 2, avg, 0); tk = np.where(ns > 2, avg, 0); Vv = sp.diags(1-tc-tk)@vs+sp.diags(tc)@crs+sp.diags(tk)@I
    M = sp.vstack([Vv, Ee, Ff]).tocsr(); vid = Q; e0, e1, e2, e3 = (n+fe[:, i] for i in range(4)); fc = n+ne+np.arange(m)
    Qn = np.vstack([np.c_[Q[:, 0], e0, fc, e3], np.c_[e0, Q[:, 1], e1, fc], np.c_[fc, e1, Q[:, 2], e2], np.c_[e3, fc, e2, Q[:, 3]]])
    Cn = {}
    for i, (a, b) in enumerate(U):
        if 0 < sh[i] < 90 and sh[i] > 1: Cn[(a, n+i)] = sh[i]-1; Cn[(b, n+i)] = sh[i]-1
    return M, Qn, Cn
def limit_matrix(levels=2, P=None):
    P0, Q, G, C, cl = build(); M, sgn, Qf, Cf = mirror(len(P0), Q, cl, C); A = sp.identity(M.shape[0], format='csr'); n = M.shape[0]
    for _ in range(levels): S_, Qf, Cf = subdivide(n, Qf, Cf); A = S_@A; n = A.shape[0]
    return P0, Q, G, cl, A, M, sgn, Qf
def normals(V, Q):
    a, b, c, d = (V[Q[:, i]] for i in range(4)); fn = np.cross(c-a, d-b); N = np.zeros_like(V)
    for i in range(4): np.add.at(N, Q[:, i], fn)
    return N/np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
if __name__ == '__main__':
    P0, Q, G, cl, A, M, sgn, Qf = limit_matrix(2); V = A@(M@P0*np.c_[np.ones(len(sgn)), sgn, np.ones(len(sgn))]); N = normals(V, Qf)
    print('cage', len(P0), 'quads', len(Q), '| level 2', V.shape, 'quads', len(Qf), '| bounds', V.min(0).round(3), V.max(0).round(3), '| rows sum to 1:', np.allclose(A.sum(1), 1)); c = V.mean(0); print('outward normals', round(float(((V-c)*N).sum(1).__gt__(0).mean()), 3))
