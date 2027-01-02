"""Clean topology for the characters. The low-poly mesh is not a decimated sculpt: it is the body's own quads (edge loops round the eyes, the mouth and every joint),
with a second set of loops across elbows, knees and wrists, laid on the sculpt's surface. Also: the face shapes, which places are thin or hang loose, and hair as cards."""
import math
import numpy as np
import bpy, bmesh
import human
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree

U = 'expression/units/caucasian/'
# how far a vertex may move in each face shape (metres on an ordinary head): the range its byte covers, client/models.js has the same
SHAPES = [('blink', .020, {U + 'eye-left-closure': 1, U + 'eye-right-closure': 1}), ('brow', .012, {U + 'eyebrows-left-down': 1, U + 'eyebrows-right-down': 1, U + 'nose-compression': .5}),
          ('jaw', .050, {U + 'mouth-open': 1}), ('squint', .010, {U + 'eye-left-slit': .8, U + 'eye-right-slit': .8, 'cheek/l-cheek-volume-incr': .25, 'cheek/r-cheek-volume-incr': .25})]
D = []                                                     # the shapes of the figure being built
sst = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def shapes(n, scale):
    D.clear()
    for _, _, mix in SHAPES:
        d = np.zeros((n, 3))
        for name, w in mix.items(): i, x = human.target(name); d[i] += x * w * .1 * scale
        d[:, [0, 2]] *= -1; D.append(d)

def stamp(m, idx):
    for k, d in enumerate(D): a = m.attributes.new(f'd{k}', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', d[idx].astype(np.float32).ravel())
def vec(m, name):
    a = m.attributes.get(name); o = np.zeros(len(m.vertices) * 3, np.float32)
    if a: a.data.foreach_get('vector', o)
    return o.reshape(-1, 3).astype(float)
def put(m, name, v): a = m.attributes.get(name) or m.attributes.new(name, 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', v.astype(np.float32).ravel())
def tree(P): k = KDTree(max(1, len(P))); [k.insert(q, i) for i, q in enumerate(P)]; k.balance(); return k
def rim(o):
    m = o.data; e = np.empty(len(m.loops), np.int32); m.loops.foreach_get('edge_index', e); ev = np.empty(len(m.edges) * 2, np.int32); m.edges.foreach_get('vertices', ev); return np.unique(ev.reshape(-1, 2)[np.bincount(e, minlength=len(m.edges)) == 1])

def coarse(o, fn):
    """The garment on its first, unsubdivided quads: for the horde, where there are many on screen."""
    F = [tuple(f) for f in fn['FACES'][o.name]]; n = o['n0']; P = fn['co'](o)[:n]; W = fn['wts'](o)[:n]; m = bpy.data.meshes.new('c'); m.from_pydata(P.tolist(), [], F); c = bpy.data.objects.new('cage', m); bpy.context.collection.objects.link(c)
    for b, name in enumerate(fn['BONES']):
        g = c.vertex_groups.new(name=name)
        for k in np.nonzero(W[:, b] > .004)[0]: g.add([int(k)], float(W[k, b]), 'REPLACE')
    return c
def loops(c, J, scale, skirt=False):
    """A second set of edge loops across every elbow, knee and wrist, so the bend is shared out over more rings."""
    if skirt: return
    for q in 'LR':
        for a, b, d, z, r in (('ua', 'la', 'ha', .075, .13), ('la', 'ha', None, .045, .09), ('th', 'ca', 'ft', .095, .17)):
            j = J[b + q]; ax = j - J[a + q]; ax = ax / np.linalg.norm(ax); ax2 = ax if d is None else (J[d + q] - j) / np.linalg.norm(J[d + q] - j); bm = bmesh.new(); bm.from_mesh(c.data); E = []
            for e in bm.edges:
                p, s = np.array(e.verts[0].co), np.array(e.verts[1].co); m = (p + s) / 2 - j; L = np.linalg.norm(s - p)
                if L < 1e-5 or abs(m @ ax) > z * scale or np.linalg.norm(m - ax * (m @ ax)) > r * scale: continue
                if max(abs((s - p) @ ax), abs((s - p) @ ax2)) / L > .80: E.append(e)
            if E: bmesh.ops.subdivide_edges(bm, edges=E, cuts=1, use_grid_fill=True)
            bm.to_mesh(c.data); bm.free()
def settle(c, L, P0, P1, border, cut):
    """Lay the cage on the finished sculpt. L: where its first vertices ended up when the sculpt was subdivided; P0/P1: the sculpt before and after the detail was pushed in and out; border: the sculpt's torn edge; cut(p): what was torn off."""
    m = c.data; p = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', p); p = p.reshape(-1, 3).astype(float); p[:len(L)] = L; gone = cut(p) if cut else np.zeros(len(p), bool); K = tree(P0); out = np.array([P1[K.find(q)[1]] for q in p])
    if gone.any() and len(border):
        B = tree(P0[border]); i = np.nonzero(gone)[0]; out[i] = [P1[border[B.find(p[k])[1]]] for k in i]
    m.vertices.foreach_set('co', out.astype(np.float32).ravel()); bm = bmesh.new(); bm.from_mesh(m); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(gone[v.index] for v in f.verts)], context='FACES'); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bm.to_mesh(m); bm.free(); m.update()

def thin(P, w, J, eye, hs):
    """How much light comes through: ears, the tip and wings of the nose, fingers."""
    hd = sst(.35, .7, w[:, 4]); ear = sst(.066 * hs, .078 * hs, np.abs(P[:, 0])) * (np.abs(P[:, 1] - eye[1] + .006 * hs) < .05 * hs); nose = 1 - sst(.010, .030, np.linalg.norm((P - eye - np.array([0, -.036, -.045]) * hs) * np.array([1, 1, .6]), axis=1) / hs)
    f = np.zeros(len(P))
    for q in 'LR':
        for k in range(1, 6):
            a, b = J[f'f{k}2{q}'], J[f'f{k}4{q}']; d = b - a; t = np.clip((P - a) @ d / (d @ d), 0, 1); f = np.maximum(f, 1 - sst(.008, .020, np.linalg.norm(P - a - t[:, None] * d, axis=1)))
    return np.clip(np.maximum(hd * np.maximum(ear, .38 * nose), .7 * f * (w[:, 7] + w[:, 10] > .3)) + .03 * hd, 0, 1)

def cards(kind, P, T, W, J, eye, hs, n, seed=1, length=.04, width=.012, low=None):
    """Hair as strips that follow the head. Each has a root on the shell, is combed along it and lifts off towards its tip; client/models.js cuts the strands out of it.
    Returns [(4 or more rows of left/right points, weights, which pattern)]."""
    rnd = np.random.default_rng(seed); bvh = BVHTree.FromPolygons([tuple(p) for p in P], [tuple(int(i) for i in t) for t in T]); a = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1); K = tree(P); out = []
    crown = eye + np.array([0, .115, .105]) * hs; hc = eye + np.array([0, .02, .085]) * hs; rows = {'short': 4, 'long': 8, 'beard': 4}[kind]; bottom = P[:, 1].min() if low is None else low
    for t in rnd.choice(len(T), n * 3, p=a / a.sum()):
        if len(out) >= n: break
        r = rnd.random(3) ** .5; u, v = 1 - r[0], r[0] * (1 - r[1]); p = P[T[t, 0]] * u + P[T[t, 1]] * v + P[T[t, 2]] * (1 - u - v); no = p - hc; no /= np.linalg.norm(no)
        nn = np.cross(P[T[t, 1]] - P[T[t, 0]], P[T[t, 2]] - P[T[t, 0]]); nn /= np.linalg.norm(nn) + 1e-9
        if nn @ no < .1: continue                                                          # the inside of the shell
        if kind == 'long' and p[1] < bottom + .35 * (crown[1] - bottom) and rnd.random() < .75: continue
        L = length * hs * rnd.uniform(.7, 1.25) * (1 - .72 * sst(.045, .065, abs(p[0]) / hs) if kind == 'beard' else 1); st = L / (rows - 1); w = width * hs * rnd.uniform(.75, 1.25); jit = rnd.normal(0, .22, 3); pts, side = [], None; q = p.copy(); lift = rnd.uniform(.001, .004) * hs; gone = False
        for i in range(rows):
            k = i / (rows - 1); loc, nl, _, _ = bvh.find_nearest(tuple(q)); loc = np.array(loc); nl = np.array(nl); nl = nl if nl @ (loc - hc) > 0 else -nl
            if gone or (kind != 'short' and np.linalg.norm(q - loc) > .012 * hs): gone = True; loc = q; nl = (q - hc) * np.array([1, .2, 1]); nl /= np.linalg.norm(nl)
            dirn = {'short': (q - crown) / np.linalg.norm(q - crown) * 1.0 + np.array([0, -.55, -.15]), 'long': np.array([0, -1., 0]) + (q - crown) * 1.5 * (q[1] > eye[1] + .03 * hs), 'beard': np.array([0, -1., -.28])}[kind] + jit * (1.0 if kind == 'short' else .45)
            dirn = dirn - nl * (dirn @ nl) * (0 if gone else 1); dirn /= np.linalg.norm(dirn) + 1e-9; s = np.cross(nl, dirn); s /= np.linalg.norm(s) + 1e-9; side = s if side is None else (side * .5 + s * .5) / np.linalg.norm(side * .5 + s * .5)
            c = loc + nl * (lift + {'short': .0075, 'long': .004, 'beard': .007}[kind] * hs * k ** 1.6); pts.append((c - side * w / 2, c + side * w / 2)); q = loc + dirn * st
        out.append((np.array(pts), W[K.find(p)[1]], int(rnd.integers(16))))
    return out
def card_rows(C, every=1, wide=1.0, region=6):
    """-> positions, uv, weights, loose, triangles (both sides)."""
    P, V, W, F, T = [], [], [], [], []
    for pts, w, k in C[::every]:
        b = len(P); n = len(pts)
        for i, (l, r) in enumerate(pts):
            m = (l + r) / 2
            for a, q in ((.02, l), (.98, r)): P.append(m + (q - m) * wide); V.append(((k + a) / 16, i / (n - 1))); W.append(w); F.append(i / (n - 1))
        for i in range(n - 1): a = b + i * 2; T += [(a, a + 1, a + 3), (a, a + 3, a + 2), (a, a + 3, a + 1), (a, a + 2, a + 3)]
    return np.array(P), np.array(V), np.array(W), np.array(F), np.array(T)
