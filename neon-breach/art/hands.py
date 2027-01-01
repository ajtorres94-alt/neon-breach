"""First-person hands -> client/models/hands.bin + hands.json. The CC0 MakeHuman right hand, its finger joints solved so every finger wraps the thing it holds,
then a half-finger tactical glove sculpted over it. Poses: 'grip' (round a pistol grip, axis -y) and 'cup' (under a handguard, axis z; solved as a right hand, saved mirrored = left).
Vertex as in car.py: p 3f, n 3b, class, shade rgb + alpha. Classes: 0 glove, 1 skin, 2 dark trim. 'support' is the off hand round a pistol; 'fist' is closed round a handle, axis -y. Frames match client/hands.js."""
import json, math, os, sys
import numpy as np, bpy, bmesh
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Rot
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import human
from infected import clear, active, mod, mesh_obj, co, nor, setco, noise, fbm, ridge, sst, lerp, C, OUT, joints, boundary
NAMES = {1: 'thumb', 2: 'index', 3: 'middle', 4: 'ring', 5: 'pinky'}; SCALE = 0.92
V = human.build({**human.macro('male', 0.35, -0.15)}) ; body = np.unique(np.concatenate([np.array(f) for f in human.groups()['body']])); V = V * (1.80 / V[body, 1].max()) * SCALE
J = joints(V); H = {(f, k): J[f'f{f}{k}R'] for f in range(1, 6) for k in range(1, 5)}; WR = J['haR'].copy(); unit = lambda a: a / np.linalg.norm(a)
ORG = WR.copy(); V = V - ORG; H = {k: v - ORG for k, v in H.items()}; EL = J['laR'] - ORG; WR = WR * 0
along = unit(H[3, 1]); across = unit(H[5, 1] - H[2, 1]); N = unit(np.cross(along, across))                 # N: out of the palm
if sum((H[f, 4] - H[f, 1]) @ N for f in (2, 3, 4, 5)) < 0: N = -N
AX = {f: unit(np.cross(unit(H[f, 4] - H[f, 1]), N)) for f in range(2, 6)}                                      # + angle curls towards the palm
for f in AX:
    if (Rot.from_rotvec(AX[f] * .3).apply(H[f, 4] - H[f, 1]) - (H[f, 4] - H[f, 1])) @ N < 0: AX[f] = -AX[f]
TA = unit(H[1, 4] - H[1, 1]); T1 = unit(np.cross(TA, N)); T2 = N; 
if (Rot.from_rotvec(T1 * .3).apply(TA) - TA) @ N < 0: T1 = -T1
print('hand length', round(np.linalg.norm(H[3, 4]) * 1000), 'mm')

def chain(x, f):
    """Local transforms (R, t) of the three finger bones for the parameter vector."""
    a = x[6 + (f - 2) * 4: 10 + (f - 2) * 4] if f > 1 else x[22:27]
    if f > 1: rs = [Rot.from_rotvec(N * a[1]) * Rot.from_rotvec(AX[f] * a[0]), Rot.from_rotvec(AX[f] * a[2]), Rot.from_rotvec(AX[f] * a[3])]
    else: ax = unit(T1 + .55 * T2 * 0); rs = [Rot.from_rotvec(TA * a[2]) * Rot.from_rotvec(T2 * a[1]) * Rot.from_rotvec(T1 * a[0]), Rot.from_rotvec(ax * a[3]), Rot.from_rotvec(ax * a[4])]
    M, out = np.eye(4), []
    for k, r in enumerate(rs):
        j = H[f, k + 1]; L = np.eye(4); L[:3, :3] = r.as_matrix(); L[:3, 3] = j - L[:3, :3] @ j; M = M @ L; out.append(M.copy())
    return out
def pose(x):
    G = np.eye(4); G[:3, :3] = Rot.from_rotvec(x[:3]).as_matrix(); G[:3, 3] = x[3:6]; ap = lambda M, p: (G @ M @ np.append(p, 1))[:3]
    P = {'w': G[:3, 3], 'n': G[:3, :3] @ N, 'e': G[:3, :3] @ unit(EL)}
    for f in range(1, 6):
        c = chain(x, f); P[f, 1] = ap(np.eye(4), H[f, 1])
        for k in range(3): P[f, k + 2] = ap(c[k], H[f, k + 2])
    return P, G
REST = np.zeros(27)
def solve(kind):
    A, B = {'grip': (.0165, .0225), 'support': (.0285, .0385), 'cup': (.0265, .0265), 'fist': (.0145, .0145)}[kind]                                                # what is being held: half-width and half-depth of a pistol grip / handguard
    def sd(p):                                                                                                # signed distance to the ellipse that the thing's cross-section is
        q = (p[0], p[2]) if kind != 'cup' else (p[0], p[1]); k = math.hypot(q[0] / A, q[1] / B); g = math.hypot(q[0] / A ** 2, q[1] / B ** 2); return (k - 1) * k / max(g, 1e-9)
    def cost(x):
        P, G = pose(x); e = []
        if kind == 'grip':
            e += list((P['w'] - C(.021, -.006, .078)) * 25); e += [(P['e'] @ C(.18, -.45, .87) - 1) * 1.2]
            for f, y in ((3, .021), (4, 0), (5, -.0205)):
                e += [(sd(P[f, 1]) - .016) * 60, (sd(P[f, 2]) - .0095) * 130, (sd(P[f, 3]) - .0085) * 130, (sd(P[f, 4]) - .0068) * 130]; e += [(P[f, k][1] - y) * w for k, w in ((1, 40), (2, 60), (3, 60), (4, 60))]
            e += list((P[2, 2] - C(.0275, .0445, -.040)) * 70); e += list((P[2, 3] - C(.0245, .0440, -.061)) * 60); e += list((P[2, 4] - C(.0125, .0405, -.0765)) * 70)
            e += list((P[1, 2] - C(-.0125, .049, .037)) * 35); e += list((P[1, 3] - C(-.0275, .050, .006)) * 60); e += list((P[1, 4] - C(-.0265, .052, -.026)) * 70)
        elif kind == 'fist':                                                                                  # closed round a handle, the thumb over the fingers
            e += list((P['w'] - C(.020, -.004, .074)) * 25); e += [(P['e'] @ C(.18, -.45, .87) - 1) * 1.2]
            for f, y in ((2, .032), (3, .0105), (4, -.0105), (5, -.0305)):
                e += [(sd(P[f, 1]) - .016) * 60, (sd(P[f, 2]) - .0095) * 130, (sd(P[f, 3]) - .0085) * 130, (sd(P[f, 4]) - .0068) * 130]; e += [(P[f, k][1] - y) * w for k, w in ((1, 40), (2, 60), (3, 60), (4, 60))]
            e += list((P[1, 2] - C(-.006, .044, .034)) * 30); e += list((P[1, 3] - C(-.029, .034, .010)) * 60); e += list((P[1, 4] - C(-.031, .022, -.016)) * 70)
        elif kind == 'support':                                                                               # the other hand over the first one's fingers, thumb forward along the frame
            e += list((P['w'] - C(.036, -.024, .086)) * 22); e += [(P['e'] @ C(.42, -.42, .80) - 1) * 1.2]
            for f, y in ((2, .023), (3, .002), (4, -.019), (5, -.039)):
                e += [(sd(P[f, 1]) - .015) * 50, (sd(P[f, 2]) - .0100) * 120, (sd(P[f, 3]) - .0088) * 120, (sd(P[f, 4]) - .0070) * 120]; e += [(P[f, k][1] - y) * w for k, w in ((1, 35), (2, 55), (3, 55), (4, 55))]
            e += list((P[1, 2] - C(.0365, .026, .022)) * 35); e += list((P[1, 3] - C(.0350, .041, -.008)) * 60); e += list((P[1, 4] - C(.0290, .047, -.038)) * 70)
        else:
            e += list((P['w'] - C(.060, -.052, .018)) * 22); e += [(P['e'] @ C(.35, -.55, .75) - 1) * 1.2]
            for f, z in ((2, -.034), (3, -.0115), (4, .0110), (5, .0325)):
                e += [(sd(P[f, 1]) - .0165) * 60, (sd(P[f, 2]) - .0098) * 130, (sd(P[f, 3]) - .0085) * 130, (sd(P[f, 4]) - .0070) * 130]; e += [(P[f, k][2] - z) * w for k, w in ((1, 40), (2, 55), (3, 50), (4, 45))]
            e += [(P[3, 1][0] + .012) * 25]
            e += list((P[1, 2] - C(.036, -.022, -.012)) * 30); e += list((P[1, 3] - C(.0345, .008, -.024)) * 55); e += [(sd(P[1, 4]) + .0015) * 110, (P[1, 4][2] + .037) * 50, (P[1, 4][1] - .029) * 50]                    # the thumb lies up across the side of the guard, not out along it
        a = x[6:]; e += list(a * .012); e += [.05 * (a[2 + 4 * i] - 1.45 * a[3 + 4 * i]) for i in range(4)]                       # DIP follows PIP, as tendons do
        return np.array(e)
    lo = np.r_[[-9] * 3, [-1] * 3, [-.25, -.30, 0, 0] * 4, [-.7, -.9, -.9, -.15, -.2]]; hi = np.r_[[9] * 3, [1] * 3, [1.6, .30, 1.95, 1.25] * 4, [.9, .9, .9, 1.0, 1.35]]; best = None
    t = C(.02, 0, .08) if kind != 'cup' else C(.06, -.05, .02); fwd, nrm = (C(0, 0, -1), C(-1, 0, 0)) if kind != 'cup' else (C(-1, 0, 0), C(0, 1, 0))
    s = np.stack([along, N, np.cross(along, N)], 1); d = np.stack([fwd, nrm, np.cross(fwd, nrm)], 1); r0 = Rot.from_matrix(d @ np.linalg.inv(s)) if abs(np.linalg.det(s)) > .1 else Rot.identity()
    for seed in range(5):
        x0 = np.zeros(27); x0[:3] = (Rot.from_rotvec(np.random.default_rng(seed).normal(size=3) * .15 * (seed > 0)) * Rot.from_matrix(np.linalg.qr(r0.as_matrix())[0] * np.sign(np.diag(np.linalg.qr(r0.as_matrix())[1])))).as_rotvec(); x0[3:6] = t
        x0[6:22] = np.tile([.5, 0, .9, .6], 4); x0[22:27] = [0, 0, 0, .2, .2]; r = least_squares(cost, np.clip(x0, lo + 1e-3, hi - 1e-3), bounds=(lo, hi), max_nfev=400)
        if best is None or r.cost < best.cost: best = r
    P, _ = pose(best.x); print(kind, 'cost', round(best.cost, 4), 'gap mm', {f: [round(sd(P[f, k]) * 1000, 1) for k in (1, 2, 3, 4)] for f in range(1, 6)}, 'wrist', P['w'].round(3), 'deg', np.degrees(best.x[6:]).round().astype(int).tolist()); return best.x

def build(kind, tris):
    clear(); x = solve(kind); W = human.weights(); n = len(V); w = np.zeros((n, 17))                               # 0 palm/arm, 1..15 finger bones
    for f, nm in NAMES.items():
        for k in range(3):
            q = W[f'{nm}_0{k + 1}_r']; w[q[:, 0].astype(int), 1 + (f - 1) * 3 + k] += q[:, 1]
    hand = W['hand_r']; w[hand[:, 0].astype(int), 0] += hand[:, 1]; arm = W['lowerarm_r']; w[arm[:, 0].astype(int), 0] += arm[:, 1]; keep = (w.sum(1) > .3) & ((V @ unit(EL)) < .05)
    w /= np.maximum(w.sum(1, keepdims=True), 1e-6); faces = [f for f in human.groups()['body'] if all(keep[i] for i in f)]; used = np.unique(np.concatenate([np.array(f) for f in faces])); m = np.full(n, -1); m[used] = np.arange(len(used))
    o = mesh_obj('hand', V[used], [[int(m[i]) for i in f] for f in faces], w[used]); mod(o, 'SUBSURF', levels=2, render_levels=2)
    P0 = co(o); nv = len(P0)
    ww = weights_after(o, V[used], w[used])
    M = [np.eye(4)] + [c for f in range(1, 6) for c in chain(x, f)] + [np.eye(4)]; _, G = pose(x)
    hom = np.c_[P0, np.ones(nv)]; lin = sum(ww[:, i:i + 1] * (hom @ M[i].T)[:, :3] for i in range(17)); setco(o, lin); bend = 1 - ww.max(1)
    for _ in range(3):                                                                                        # corrective smoothing only where bones blend
        c0 = co(o); e = np.array([q.vertices[:] for q in o.data.edges]); s = np.zeros_like(c0); k = np.zeros(nv); np.add.at(s, e[:, 0], c0[e[:, 1]]); np.add.at(s, e[:, 1], c0[e[:, 0]]); np.add.at(k, e.ravel(), 1); setco(o, lerp(c0, s / k[:, None], .5 * np.clip(bend * 2.5, 0, 1)))
    # ---- glove, in the hand's rest space so patterns follow the fingers
    R = P0; seg = np.argmax(np.stack([ww[:, 0]] + [ww[:, 1 + (f - 1) * 3:4 + (f - 1) * 3].sum(1) for f in range(1, 6)], 1), 1); s = np.zeros(nv)
    for f in range(1, 6):
        q = seg == f; a, b = H[f, 1], H[f, 2] if f > 1 else H[f, 3]; s[q] = ((R[q] - a) @ unit(b - a)) / np.linalg.norm(b - a)
    edge = np.where(seg == 0, -9, s - np.where(seg == 1, .62, .80)); E_ = np.array([q.vertices[:] for q in o.data.edges]); posed = co(o)
    def snap(fn):                                                                                             # slide the nearest vertices onto the line fn = 0, so a colour border is a clean line and not a zigzag
        A, B = E_.T; a, b = fn[A], fn[B]; x = (a * b < 0) & (np.abs(a) < 5) & (np.abs(b) < 5); t = np.abs(a) / np.maximum(np.abs(a) + np.abs(b), 1e-9); done = np.zeros(nv, bool)
        for i in np.nonzero(x)[0]:
            v, u, k = (A[i], B[i], t[i]) if t[i] < .5 else (B[i], A[i], 1 - t[i])
            if done[v]: continue
            done[v] = True; R[v] = R[v] + (R[u] - R[v]) * k; posed[v] = posed[v] + (posed[u] - posed[v]) * k; fn[v] = 0
    al0 = R @ along; snap(edge); sa = np.where(seg == 0, al0 - .004, 9.); snap(sa); sb = np.where(seg == 0, al0 - .026, 9.); snap(sb); setco(o, posed)
    glove = edge <= 0; hem = np.exp(-((edge + .07) / .05) ** 2) * (seg > 0)
    dors = nor_rest(R, o) @ -N; back = sst(.25, .7, dors); al, ac = R @ along, R @ across; mcp = [H[f, 1] for f in range(2, 6)]; L31 = H[3, 1] @ along
    knuck = np.max([np.exp(-(((R - j) @ along) ** 2 / .0105 ** 2 + ((R - j) @ across) ** 2 / .0085 ** 2)) for j in mcp], 0) * back
    strap = ((sa >= 0) & (sb <= 0) & (seg == 0)) * 1.; u = (al - .035) / (L31 - .035); pad = sst(0, .1, u) * (1 - sst(.72, .8, u)) * back * (seg == 0); vent = pad * (.5 - .5 * np.cos(ac / .0098 * 2 * math.pi + 2.2 * (ac > 9))) ** 2
    seam = np.exp(-(dors / .10) ** 2) * (seg >= 0) * glove; wr = fbm(R * 1.0, 260, 3, 4) - .5; bendl = sst(.12, .4, bend)
    h = np.where(glove, .0011 + .0006 * hem + .0030 * sst(.25, .75, knuck) + .0011 * strap + .0007 * pad - .0012 * vent - .0006 * seam + .0009 * wr * (1 + 1.5 * bendl), 0) + np.where(glove, 0, .00035 * (fbm(R, 700, 3, 7) - .5))
    crease = np.zeros(nv)
    for f in range(1, 6):
        for k in (2, 3):
            t = (R - H[f, k]) @ unit(H[f, k + 1] - H[f, k]); q = (seg == f) & ~glove; crease[q] = np.maximum(crease[q], np.max([np.exp(-((t[q] - z) / .0007) ** 2) for z in (-.0022, 0, .0022)], 0) * np.clip(dors[q] + .3, 0, 1))
    h -= .0005 * crease; setco(o, co(o) + nor(o) * h[:, None])
    # ---- colour
    nail = np.zeros(nv)
    for f in range(1, 6):
        d = unit(H[f, 4] - H[f, 3]); t = (R - H[f, 4]) @ d; tip = ((R - H[f, 4]) @ d)[seg == f].max(); q = seg == f; 
        nn = nor_rest(R, o); top = nn @ -unit(np.cross(AX.get(f, T1), d))
        nail[q] = (sst(.72, .86, top) * sst(tip - .0135, tip - .0125, t) * (1 - sst(tip - .0016, tip - .0008, t)))[q]
    g1 = 1 + .30 * (fbm(R, 120, 4, 9) - .5) + .18 * (noise(R, 900, 3) - .5); cg = np.ones((nv, 3)) * g1[:, None]; cg *= (1 + .5 * sst(.5, .9, knuck) * noise(R, 300, 5))[:, None]; cg *= (1 - .45 * seam - .3 * vent)[:, None]; cg = lerp(cg, cg * C(.80, .74, .66), .7 * sst(.5, .7, fbm(R, 40, 4, 12)))
    cs = np.ones((nv, 3)) * (1 + .16 * (fbm(R, 220, 3, 14) - .5))[:, None]; tipd = np.min([np.linalg.norm(R - H[f, 4], axis=1) for f in range(1, 6)], 0); joint = np.max([np.exp(-(np.linalg.norm(R - H[f, k], axis=1) / .010) ** 2) for f in range(1, 6) for k in (2, 3)], 0)
    cs = cs * lerp(np.ones((nv, 3)), np.tile(C(1.05, .84, .80), (nv, 1)), np.clip(joint * .6 + .7 * (1 - sst(.004, .014, tipd)), 0, 1)); cs *= (1 - .35 * crease)[:, None]; cs = lerp(cs, np.tile(C(1.18, 1.02, .98), (nv, 1)), nail); dirt = sst(.52, .72, fbm(R, 70, 4, 16)); cs = lerp(cs, cs * C(.62, .55, .48), .55 * dirt); rim = np.clip(np.abs(nail - .5) * -2 + 1, 0, 1); cs *= (1 - .45 * rim)[:, None]
    cls = np.where(~glove, 1, np.where(strap > .5, 2, 0)); cg *= (1 - .42 * sst(.45, .6, knuck) - .30 * hem)[:, None]; col = np.where(glove[:, None], cg, cs)
    # ---- to the game's frame, ambient occlusion with the held thing in place
    p = (np.c_[co(o), np.ones(nv)] @ G.T)[:, :3]; setco(o, p); mesh = o.data; tree = BVHTree.FromPolygons(p.tolist(), [q.vertices[:] for q in mesh.polygons]); nn = nor(o); dirs = np.random.default_rng(2).normal(size=(40, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True); ao = np.zeros(nv)
    for i in range(nv):
        a, k = Vector(p[i]), nn[i]; hsum = t = 0
        for d in dirs:
            c = d @ k
            if c < 0: d, c = d - 2 * c * k, -c
            t += c; hit = tree.ray_cast(a + Vector(k * .0008), Vector(d), .03); hsum += c * (0 if hit[0] is None else 1 - hit[3] / .03)
        ao[i] = 1 - .8 * hsum / t
    col = col * (.2 + .8 * ao)[:, None]
    for name, val in (('col', np.c_[np.clip(col / 1.6, 0, 1), np.ones(nv)]), ('cls', np.c_[(cls == 1) * 1., (cls == 2) * 1., np.zeros(nv), np.ones(nv)])):
        a = mesh.color_attributes.new(name, 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', val.astype(np.float32).ravel())
    out = []; full = len(mesh.polygons) * 2
    print('full', full)
    for tr in tris:
        q = o.copy(); q.data = o.data.copy(); bpy.context.collection.objects.link(q); mod(q, 'TRIANGULATE')
        if tr < full: mod(q, 'DECIMATE', ratio=tr / full)
        me = q.data; k = len(me.vertices); pp, nn = co(q), nor(q); ca, cl = np.empty(k * 4, np.float32), np.empty(k * 4, np.float32); me.color_attributes['col'].data.foreach_get('color', ca); me.color_attributes['cls'].data.foreach_get('color', cl); ca, cl = ca.reshape(-1, 4), cl.reshape(-1, 4)
        F = np.array([f.vertices[:] for f in me.polygons]); fc = cl[F]; kc = np.where(fc[:, :, 0].max(1) > .5, 1, np.where(fc[:, :, 1].min(1) > .5, 2, 0))
        if kind not in ('grip', 'fist'): pp, nn, F = pp * C(-1, 1, 1), nn * C(-1, 1, 1), F[:, ::-1]
        r = np.zeros(len(F) * 3, np.dtype([('p', '<f4', 3), ('n', 'i1', 3), ('c', 'u1'), ('s', 'u1', 4)])); i = F.ravel(); r['p'] = pp[i]; r['n'] = np.round(nn[i] * 127); r['c'] = np.repeat(kc, 3); r['s'][:, :3] = np.round(np.clip(ca[i, :3], 0, 1) * 255); r['s'][:, 3] = 255; out.append(r); print(kind, len(F), 'tris', flush=True)
    return out, G
def nor_rest(R, o):
    c = co(o); setco(o, R); n = nor(o).copy(); setco(o, c); return n
def weights_after(o, v0, w0):
    """Weights of the subdivided mesh: read back from the vertex groups when they survived, else nearest original vertices."""
    from scipy.spatial import cKDTree
    p = co(o); d, i = cKDTree(v0).query(p, k=4); k = 1 / (d + 1e-4) ** 2; w = (w0[i] * k[:, :, None]).sum(1) / k.sum(1)[:, None]
    e = np.array([q.vertices[:] for q in o.data.edges]); n = len(p)
    for _ in range(4): s = np.zeros_like(w); c = np.zeros(n); np.add.at(s, e[:, 0], w[e[:, 1]]); np.add.at(s, e[:, 1], w[e[:, 0]]); np.add.at(c, e.ravel(), 1); w = .5 * w + .5 * s / c[:, None]
    return w / w.sum(1, keepdims=True)
if __name__ == '__main__':
    V_, I_, J_, nv, ni = [], [], dict(parts={}, meta={}), 0, 0
    for kind in ('grip', 'cup', 'support', 'fist'):
        rs, G = build(kind, (14000, 2000)); m = C(-1, 1, 1) if kind not in ('grip', 'fist') else 1
        for l, r in enumerate(rs): u, ix = np.unique(r, return_inverse=True); ix = ix.ravel(); J_['parts'][f'{kind}{l}'] = [nv, len(u), ni, len(ix)]; nv += len(u); ni += len(ix); V_.append(u); I_.append(ix.astype('<u2'))
        J_['meta'][kind] = dict(wrist=[round(float(a), 4) for a in G[:3, 3] * m], arm=[round(float(a), 4) for a in G[:3, :3] @ unit(EL) * m])
    b = np.concatenate(V_).tobytes() + np.concatenate(I_).tobytes(); open(f'{OUT}/hands.bin', 'wb').write(b); J_['nv'] = nv; json.dump(J_, open(f'{OUT}/hands.json', 'w')); print(len(b) // 1024, 'KB', J_['meta'])
