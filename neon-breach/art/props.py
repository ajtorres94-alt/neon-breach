"""Street and yard props, modelled in Blender -> client/models/props.bin + props.json ({name: [first vertex, count]}). Same 20-byte vertex as car.py.
Class 0 takes the tint given in the game, 1 keeps its own colour, 3 glows."""
import json, math, os, sys
import numpy as np, bpy, bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car
from car import obj, cyl, box, rbox, cut, PAINT, TRIM, LAMP
from infected import clear, active, mod, co, setco, noise, fbm, sst, lerp, C, OUT
R = np.random.default_rng(9); AO_DIST = .35
def lathe(name, prof, seg, cls, col, bend=None):
    """prof: [(radius, y)] from bottom to top."""
    bm = bmesh.new(); rows = [[bm.verts.new((r * math.cos(a / seg * math.tau), y, r * math.sin(a / seg * math.tau))) for a in range(seg)] for r, y in prof]
    for i in range(len(rows) - 1):
        for a in range(seg): bm.faces.new((rows[i][a], rows[i + 1][a], rows[i + 1][(a + 1) % seg], rows[i][(a + 1) % seg]))
    for r_ in (rows[0], rows[-1]): bm.faces.new(r_)
    return obj(name, bm, cls, col)
def tubep(name, pts, r, cls, col, seg=12):
    bm = bmesh.new(); rows = []
    for i, p in enumerate(pts):
        d = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized(); a = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized(); b = d.cross(a); rr = r[i] if hasattr(r, '__len__') else r
        rows.append([bm.verts.new(Vector(p) + (a * math.cos(k / seg * math.tau) + b * math.sin(k / seg * math.tau)) * rr) for k in range(seg)])
    for i in range(len(rows) - 1):
        for k in range(seg): bm.faces.new((rows[i][k], rows[i + 1][k], rows[i + 1][(k + 1) % seg], rows[i][(k + 1) % seg]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1]); return obj(name, bm, cls, col)
def warp(o, f): p = co(o); setco(o, f(p))
def dent(o, amt, f=5, s=1): p = co(o); n = np.empty(len(p) * 3, np.float32); o.data.vertices.foreach_get('normal', n); setco(o, p + n.reshape(-1, 3) * ((fbm(p, f, 3, s) - .5) * amt)[:, None])

def barrel():
    prof = [(.0, .012), (.262, .012), (.268, .0), (.282, .0), (.288, .012)]
    for y in np.linspace(.03, .92, 40): rib = sum(math.exp(-((y - q) / .013) ** 2) for q in (.32, .62)); small = sum(math.exp(-((y - q) / .008) ** 2) for q in (.12, .17, .78, .83)); prof.append((.285 + .013 * rib + .004 * small, y))
    prof += [(.290, .932), (.294, .945), (.288, .952), (.274, .950), (.270, .925), (.10, .925), (.0, .925)]; o = lathe('drum', prof, 48, PAINT, (1, 1, 1)); p = co(o); a = np.arctan2(p[:, 2], p[:, 0]); d = np.exp(-(((a - .7 + np.pi) % math.tau - np.pi) / .5) ** 2 - ((p[:, 1] - .45) / .14) ** 2); p[:, [0, 2]] *= (1 - .11 * d)[:, None]; setco(o, p * C(1.12, 1, 1.12)); dent(o, .008, 6)
    obj('bung', cyl(.034, .02, (.19, .935, 0), 'Y', 16), TRIM, (.2, .2, .2)); obj('bung2', cyl(.018, .016, (-.18, .935, .05), 'Y', 12), TRIM, (.2, .2, .2)); return 'metal'
def lamp():
    col = (.09, .1, .105); lathe('base', [(.0, 0), (.17, 0), (.17, .03), (.13, .05), (.115, .3), (.12, .32), (.09, .36), (.075, .42)], 20, TRIM, col); tubep('pole', [(0, y, 0) for y in np.linspace(.4, 4.7, 12)] + [(.05, 4.88, 0), (.17, 4.98, 0), (.4, 5.02, 0), (.62, 5.02, 0)], [.068 - .0022 * i for i in range(12)] + [.042] * 4, TRIM, col, 14)
    for a in range(4): t = a * math.pi / 2 + .78; obj('bolt', cyl(.014, .03, (.145 * math.cos(t), .045, .145 * math.sin(t)), 'Y', 6), TRIM, (.25, .24, .22))
    o = rbox('head', (.52, .1, .22), (.85, 5.01, 0), TRIM, col, .04, seg=3); warp(o, lambda p: np.stack([p[:, 0], p[:, 1], p[:, 2] * (1 - .35 * np.clip((.75 - p[:, 0]) / .2, 0, 1))], 1)); rbox('lens', (.34, .03, .16), (.9, 4.952, 0), LAMP, (1, .95, .8), .012); rbox('hatch', (.1, .2, .012), (0, .62, .064), TRIM, (.13, .14, .145), .004); rbox('ped', (.09, .13, .05), (0, 1.15, .085), TRIM, (.42, .33, .06), .01); return 'metal'
def trashbag():
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1); o = obj('bag', bm, TRIM, (.022, .023, .026)); p = co(o); y = p[:, 1]; a = np.arctan2(p[:, 2], p[:, 0]); neck = sst(.55, 1, y); w = 1 - .82 * neck ** .8 + .1 * np.sin(a * 3 + 1) * (1 - neck); q = np.stack([p[:, 0] * .27 * w, np.where(y < -.45, -.45 + (y + .45) * .15, y) * .25 + .135 + neck * .05, p[:, 2] * .24 * w], 1)
    pl = np.abs(noise(np.stack([a * 2.6, y * 1.2, 0 * a], 1), 2.2, 3) - .5); fold = np.abs(fbm(p, 2.6, 4, 7) - .5); q *= (1 + (.16 * pl * (.4 + neck) - .26 * fold + .05))[:, None]; setco(o, q); mod(o, 'DECIMATE', ratio=.09); tubep('tie', [(.045 * math.cos(t), .385, .045 * math.sin(t)) for t in np.linspace(0, 6.2, 12)], .007, TRIM, (.5, .08, .05), 6); return 'vinyl'
def cone():
    rbox('foot', (.36, .03, .36), (0, .015, 0), TRIM, (.03, .03, .03), .012); lathe('cone', [(.0, .03), (.145, .03), (.142, .05), (.13, .06)] + [(.13 - .098 * t, .06 + .62 * t) for t in np.linspace(.05, 1, 14)] + [(.026, .69), (.018, .69), (.0, .66)], 28, TRIM, (.72, .16, .03)); return 'cone'
def tire():
    prof = [(.19, .03), (.2, .008), (.27, .0), (.315, .012), (.33, .04), (.33, .15), (.315, .178), (.27, .19), (.2, .182), (.19, .16), (.215, .15), (.225, .095), (.215, .04)]; seg = 60; bm = bmesh.new(); rows = [[bm.verts.new(((r - (.008 if r > .325 and a % 2 else 0)) * math.cos(a / seg * math.tau), y, (r - (.008 if r > .325 and a % 2 else 0)) * math.sin(a / seg * math.tau))) for a in range(seg)] for r, y in prof]
    for i in range(len(rows)):
        for a in range(seg): j = (i + 1) % len(rows); bm.faces.new((rows[i][a], rows[j][a], rows[j][(a + 1) % seg], rows[i][(a + 1) % seg]))
    obj('tyre', bm, TRIM, (.035, .034, .033)); return 'rubber'
def pallet():
    w = (.33, .25, .165)
    for i in range(7):
        if i == 4: continue
        rbox('top', (.098, .018, 1.0), (-.5 + i * .1667, .132, R.normal() * .006), TRIM, tuple(c * R.uniform(.75, 1.15) for c in w), .003, Matrix.Rotation(R.normal() * .012, 4, 'Y'), 1)
    rbox('broken', (.098, .018, .52), (-.5 + 4 * .1667, .132, -.24), TRIM, w, .003, None, 1)
    for z in (-.45, 0, .45): rbox('run', (1.1, .02, .09), (0, .113, z), TRIM, tuple(c * .8 for c in w), .003, None, 1); rbox('bot', (1.1, .018, .09), (0, .01, z), TRIM, tuple(c * .7 for c in w), .003, None, 1); [rbox('blk', (.12, .084, .09), (x, .061, z), TRIM, tuple(c * .85 for c in w), .004, None, 1) for x in (-.48, 0, .48)]
    return 'wood'
def carton():
    c = (.42, .30, .185); T = .006; W, H, D = .46, .32, .36
    for s in (-1, 1): rbox('sx', (T, H, D), (s * W / 2, H / 2, 0), TRIM, c, .002, None, 1); rbox('sz', (W, H, T), (0, H / 2, s * D / 2), TRIM, tuple(k * .93 for k in c), .002, None, 1)
    rbox('fl', (W, T, D), (0, T / 2, 0), TRIM, tuple(k * .6 for k in c), .002, None, 1)
    for s, a in ((-1, .5), (1, 1.9)): rbox('flap', (W * .98, T * .7, D * .48), (0, H + math.sin(a) * D * .24, s * (D / 2 + -math.cos(a) * D * .24 * -1)), TRIM, c, .001, Matrix.Rotation(s * a, 4, 'X'), 1)
    for s, a in ((-1, .2), (1, 2.4)): rbox('flap2', (D * .48, T * .7, D * .97), (s * (W / 2 + math.cos(a) * -D * .24 * -1), H + math.sin(a) * D * .24, 0), TRIM, tuple(k * .9 for k in c), .001, Matrix.Rotation(-s * a, 4, 'Z'), 1)
    rbox('tape', (.05, .002, D * 1.001), (0, .16, 0), TRIM, (.5, .4, .25), .0005, None, 1); return 'card'
def bucket():
    lathe('pail', [(.0, .008), (.108, .008), (.112, .0), (.116, .004), (.145, .27), (.152, .275), (.152, .29), (.145, .29), (.14, .28), (.108, .02), (.0, .016)], 36, PAINT, (1, 1, 1)); tubep('grip', [(.15 * math.cos(t), .27 - .13 * math.sin(t) * .3, .02 + .16 * math.sin(t)) for t in np.linspace(0, math.pi, 16)], .004, TRIM, (.3, .3, .3), 6); return 'metal'
def rubble():
    for k in range(26):
        s = R.uniform(.03, .11) * (1.6 if k < 4 else 1); a, r = R.uniform(0, 6.28), abs(R.normal()) * .3; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=2, use_grid_fill=True); red = R.random() < .45; o = obj('chunk', bm, TRIM, (.30, .135, .095) if red else (.33, .325, .31)); p = co(o) * (C(.215, .065, .1) if red else C(1, .7, .8) * s * 1.5); p += (np.stack([noise(p, 26, k + j * 40) for j in range(3)], 1) - .5) * (.018 if red else .5 * s)
        M = np.array(Matrix.Rotation(R.uniform(0, 6), 3, 'Y') @ Matrix.Rotation(R.normal() * .35, 3, 'X')); p = p @ M.T; p += C(r * math.cos(a), max(0, .11 - r * .22) * R.random() - p[:, 1].min(), r * math.sin(a)); setco(o, p); mod(o, 'BEVEL', width=.004, segments=1) if red else None
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=16, y_segments=16, size=.62); bmesh.ops.transform(bm, matrix=Matrix.Rotation(-math.pi / 2, 4, 'X'), verts=bm.verts); o = obj('dust', bm, TRIM, (.25, .235, .215)); p = co(o); d = np.hypot(p[:, 0], p[:, 2]); p[:, 1] = np.maximum(.07 * (1 - d / .55), -.01) + .02 * noise(p, 14, 5) * (d < .5); setco(o, p); drop_ = d > .6 + .05 * noise(p, 7, 2); from infected import drop; drop(o, drop_); return 'dust'
def sandbag(kind):
    """A filled burlap bag lying down, 0.60 x 0.20 x 0.36: heavy, sagging, wrinkled towards its neck. a: sewn flat at one end, tied at the other. b: sewn at both ends. c: tied, and bent over the one below."""
    nu, nv, s = 46, 56, 'abc'.index(kind); U, A = np.linspace(-1, 1, nu), np.arange(nv) / nv * math.tau; u, a = np.meshgrid(U, A, indexing='ij'); tied = s != 1
    sewn = lambda t: (np.clip(1 - np.clip(t, 0, 1) ** 5, 0, 1) ** .5, 1 - .10 * np.clip(t, 0, 1) ** 6 + .05 * np.exp(-((np.clip(t, 0, 1) - 1) / .05) ** 2))       # thick in the middle, a flat seam with two corners at the end
    hL, wL = sewn(-u); hR, wR = sewn(u)
    if tied: k = sst(.55, .93, u); fl = sst(.93, 1.0, u); hR, wR = (1 - .80 * k) + .22 * fl, (1 - .84 * k) + .36 * fl
    h, w = np.where(u < 0, hL, hR), np.where(u < 0, wL, wR); c, sn = np.cos(a), np.sin(a); q = (np.abs(c) ** 2.7 + np.abs(sn) ** 2.7) ** (-1 / 2.7)
    P = np.stack([u * .30, sn * q * .100 * h, c * q * .180 * w], 2); F = P.reshape(-1, 3); lump = (fbm(F, 7, 3, 31 + s * 9) - .5) * .040 + (fbm(F, 16, 2, 37 + s) - .5) * .014; body = np.minimum(h, 1).reshape(-1)
    near = np.exp(-np.clip(1 - u, 0, 2) / .34) * (1 - sst(.97, 1, u)) if tied else 0 * u; fold = near * .013 * (np.sin(a * 9 + 2 * np.sin(a * 2 + s)) + .5 * np.sin(a * 17 + 1)) + .0045 * np.sin(a * 5 + u * 7 + s) * (1 - np.abs(u) ** 4); crease = -.010 * np.exp(-((u - .12 + .10 * np.sin(a * 2 + s)) / .045) ** 2) * (sn > -.2)
    d = lump * body + (fold + crease).reshape(-1); N = np.stack([0 * c, sn, c], 2).reshape(-1, 3); F = F + N * d[:, None]; y = F[:, 1]; F[:, 1] = np.where(y < -.070, -.070 + (y + .070) * .30, y) + .080; F[:, 1] -= .030 * np.clip(np.abs(F[:, 0]) / .30, 0, 1) ** 3
    if s == 2: F[:, 1] -= .055 * np.clip((F[:, 0] - .02) / .28, 0, 1) ** 1.6; F[:, 0] -= .012 * np.clip((F[:, 0] - .02) / .28, 0, 1)
    F[:, 1] = np.maximum(F[:, 1], .001 if s != 2 else -.05); bm = bmesh.new(); V = [bm.verts.new(p) for p in F]; i = lambda r, k: V[r * nv + k % nv]
    [bm.faces.new((i(r, k), i(r, k + 1), i(r + 1, k + 1), i(r + 1, k))) for r in range(nu - 1) for k in range(nv)]; bm.faces.new([i(0, k) for k in range(nv)][::-1]); bm.faces.new([i(nu - 1, k) for k in range(nv)]); o = obj('bag', bm, TRIM, (1, .98, .95)); mod(o, 'TRIANGULATE'); q = co(o); f = np.array([p.vertices[:] for p in o.data.polygons]); (o.data.flip_normals() if np.einsum('ij,ij->i', q[f[:, 0]], np.cross(q[f[:, 1]], q[f[:, 2]])).sum() < 0 else None); mod(o, 'DECIMATE', ratio=320 / len(o.data.polygons))
    if tied: x = .30 * .925; yk = .080 - .030 * .925 ** 3 - (.055 * ((x - .02) / .28) ** 1.6 if s == 2 else 0); [tubep('string', [(x + e * .006, yk + math.sin(t) * .026, math.cos(t) * .034) for t in np.linspace(0, math.tau, 9)], .0045, TRIM, (.62, .55, .42), 4) for e in (-1, 1)]
    return 'vinyl'
def sandbag_a(): return sandbag('a')
def sandbag_b(): return sandbag('b')
def sandbag_c(): return sandbag('c')
def toolbox():
    red = (.42, .05, .035); rbox('case', (.46, .17, .2), (0, .095, 0), TRIM, red, .012, seg=2); rbox('lid', (.47, .06, .21), (0, .205, 0), TRIM, tuple(c * .9 for c in red), .02, seg=2); tubep('hdl', [(-.1, .235, 0), (-.09, .27, 0), (.09, .27, 0), (.1, .235, 0)], .011, TRIM, (.05, .05, .05), 8); [rbox('latch', (.035, .05, .012), (x, .175, .105), TRIM, (.5, .5, .5), .003) for x in (-.14, .14)]; return 'metal'

def finish(kind):
    rec = np.dtype([('p', '<f4', 3), ('n', 'i1', 3), ('c', 'u1'), ('s', 'u1', 4)]); V, F, off, out = [], [], 0, []
    for o in car.parts: p = co(o); V += p.tolist(); F += [[i + off for i in f.vertices] for f in o.data.polygons]; off += len(p)
    V += [(-9, 0, -9), (9, 0, -9), (9, 0, 9), (-9, 0, 9)]; F.append([off, off + 1, off + 2, off + 3]); tree = BVHTree.FromPolygons(V, F); dirs = [Vector(d).normalized() for d in np.random.default_rng(1).normal(size=(36, 3))]
    for o in car.parts:
        mod(o, 'TRIANGULATE'); me = o.data; active(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38)); p = co(o); vi = np.array([l.vertex_index for l in me.loops]); ln = np.empty(len(vi) * 3, np.float32); me.corner_normals.foreach_get('vector', ln); ln = ln.reshape(-1, 3); vn = np.zeros_like(p); np.add.at(vn, vi, ln); vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-6); N = len(p); ao = np.empty(N)
        for i in range(N):
            a, n = Vector(p[i]), Vector(vn[i]); h = t = 0
            for d in dirs:
                if d.dot(n) < .05: d = d - 2 * d.dot(n) * n
                w = d.dot(n); t += w; hit = tree.ray_cast(a + n * .003, d, AO_DIST); h += w * (0 if hit[0] is None else 1 - hit[3] / AO_DIST)
            ao[i] = 1 - .85 * h / max(t, 1e-3)
        c = np.tile(np.array(o['col'], float), (N, 1)); k = np.zeros(N); dirt = np.clip((1 - sst(0, .35, p[:, 1])) * .6 * sst(.3, .7, fbm(p, 9, 4, 3)) + .35 * sst(.5, .75, fbm(p, 6, 4, 4)), 0, 1)
        if kind == 'metal' and o['cls'] != LAMP: rust = sst(.56, .66, fbm(p * C(1, .5, 1), 9, 4, 11) + .1 * (1 - sst(.0, .15, p[:, 1]))); c = lerp(c, lerp(np.tile(C(.2, .09, .04), (N, 1)), C(.3, .14, .06), fbm(p, 40, 3, 12)), rust * .9); k = np.maximum(rust, .5 * dirt)
        if kind == 'cone' and o.name.startswith('cone'): band = (np.abs(p[:, 1] - .42) < .055) | (np.abs(p[:, 1] - .56) < .03); c = np.where(band[:, None], C(.68, .68, .64), c); c *= (.8 + .3 * fbm(p, 12, 3, 2))[:, None]
        if kind in ('wood', 'card'): c *= (.72 + .55 * fbm(p * (C(6, 1, 1) if kind == 'wood' else 1), 8, 3, 6))[:, None]
        if kind == 'big' and o['cls'] == PAINT: dirt *= 0
        if o['cls'] != LAMP: c = lerp(c, C(.12, .1, .08), dirt * (.5 if kind != 'vinyl' else .2)); c = c * (.25 + .75 * ao)[:, None]
        r = np.zeros(len(vi), rec); r['p'] = p[vi]; r['n'] = np.clip(np.round(ln * 127), -127, 127); r['c'] = o['cls']; r['s'][:, :3] = np.round(np.clip(c, 0, 1)[vi] * 255); r['s'][:, 3] = np.round((1 - np.clip(k, 0, 1)[vi]) * 255); lp = np.array([f.loop_indices[:] for f in me.polygons]); out.append(r[lp.ravel()])
    return np.concatenate(out)
if __name__ == '__main__':
    blob, idx, n = b'', {}, 0
    for f in (barrel, lamp, trashbag, cone, tire, pallet, carton, bucket, rubble, toolbox, sandbag_a, sandbag_b, sandbag_c):
        clear(); car.parts.clear(); r = finish(f()); idx[f.__name__] = [n, len(r)]; n += len(r); blob += r.tobytes(); print(f.__name__, len(r) // 3, 'tris', r['p'].min(0).round(2), r['p'].max(0).round(2), flush=True)
    open(f'{OUT}/props.bin', 'wb').write(blob); json.dump(idx, open(f'{OUT}/props.json', 'w')); print(len(blob) // 1024, 'KB')
