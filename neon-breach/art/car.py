"""Abandoned sedan, modelled in Blender -> client/models/car.bin (static, vertex-coloured, one mesh baked into the map per parked car).
Vertex: position 3 x f32, normal 3 x i8, class u8, shade 4 x u8. Classes: 0 paint, 1 trim (own colour), 2 glass, 3 lit lamp. Front is +z; fits the old collision boxes."""
import math, os, sys, json
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from infected import clear, active, mod, co, nor, setco, noise, fbm, sst, lerp, C, OUT, TMP

PAINT, TRIM, GLASS, LAMP = range(4); parts = []
def obj(name, bm, cls, col=(1, 1, 1), smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); m = bpy.data.meshes.new(name); bm.to_mesh(m); bm.free(); o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o)
    if smooth: m.shade_smooth()
    o['cls'], o['col'] = cls, col; parts.append(o); return o
def grid_box(xs, ys, zs):
    """Closed box subdivided at the given coordinates."""
    bm = bmesh.new(); V = {}
    v = lambda i, j, k: V.get((i, j, k)) or V.setdefault((i, j, k), bm.verts.new((xs[i], ys[j], zs[k])))
    X, Y, Z = len(xs) - 1, len(ys) - 1, len(zs) - 1
    for j in range(Y):
        for k in range(Z):
            for i in (0, X): bm.faces.new((v(i, j, k), v(i, j + 1, k), v(i, j + 1, k + 1), v(i, j, k + 1)))
    for i in range(X):
        for k in range(Z):
            for j in (0, Y): bm.faces.new((v(i, j, k), v(i + 1, j, k), v(i + 1, j, k + 1), v(i, j, k + 1)))
        for j in range(Y):
            for k in (0, Z): bm.faces.new((v(i, j, k), v(i + 1, j, k), v(i + 1, j + 1, k), v(i, j + 1, k)))
    return bm
def cyl(r, h, at, axis='X', seg=40, r2=None):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h); R = {'X': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'Y': Matrix.Rotation(math.pi / 2, 4, 'X'), 'Z': Matrix()}[axis]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ R, verts=bm.verts); return bm
def box(s, at, rot=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); M = Matrix.Translation(at) @ (rot or Matrix()) @ Matrix.Diagonal((*s, 1)); bmesh.ops.transform(bm, matrix=M, verts=bm.verts); return bm
def rbox(name, s, at, cls, col, r=0.02, rot=None, seg=2): o = obj(name, box(s, at, rot), cls, col); mod(o, 'BEVEL', width=min(r, min(s) * 0.45), segments=seg); return o
def cut(o, bm):
    """Boolean difference; the cutter is thrown away."""
    n = len(parts); c = obj('cut', bm, 0); parts.pop(); mod(o, 'BOOLEAN', object=c, operation='DIFFERENCE', solver='EXACT'); bpy.data.objects.remove(c)
interp = lambda z, pts: np.interp(z, [p[0] for p in pts], [p[1] for p in pts])
def smooth_interp(z, pts):
    k = np.linspace(-0.12, 0.12, 9); return np.mean([interp(z + d, pts) for d in k], 0)

def shape():
    """The whole car as separate objects in `parts`, before dents, dirt and export (art/scenes.py makes a police car out of it)."""
    clear(); rnd = np.random.default_rng(5)
    # ---- lower body: a subdivided box pushed into shape by the car's own curves
    zs = np.linspace(-2.1, 2.1, 64); ys = np.linspace(0, 1, 16); xs = np.linspace(-1, 1, 25); body = obj('body', grid_box(xs, ys, zs), PAINT); p = co(body); x, y, z = p.T
    top = smooth_interp(z, [(-2.3, 0.86), (-2.08, 0.93), (-1.35, 0.985), (-1.1, 0.99), (0.85, 0.985), (1.0, 0.97), (1.85, 0.86), (2.1, 0.74), (2.3, 0.7)]); bot = smooth_interp(z, [(-2.3, 0.42), (-2.0, 0.32), (-1.7, 0.24), (1.7, 0.22), (2.0, 0.28), (2.3, 0.36)])
    plan = smooth_interp(z, [(-2.3, 0.76), (-2.0, 0.87), (-1.4, 0.925), (0, 0.935), (1.4, 0.92), (1.95, 0.84), (2.3, 0.72)])
    Y = bot + (top - bot) * y; side = 1 - 0.055 * np.clip((y - 0.62) / 0.38, 0, 1) ** 1.6 - 0.05 * np.clip((0.35 - y) / 0.35, 0, 1) ** 1.5 + 0.014 * np.exp(-((y - 0.68) / 0.05) ** 2)          # tumble-home, tucked sills, a crease along the shoulder
    corner = np.clip((np.abs(z) - 1.86) / 0.24, 0, 1) ** 2 * 0.10 * np.abs(x) ** 3
    crown = 0.05 * (1 - np.abs(x) ** 2.4) * (y > 0.99) - 0.06 * np.clip((np.abs(x) - 0.86) / 0.14, 0, 1) ** 2 * (y > 0.93); crease = 0.012 * np.exp(-((np.abs(x) - 0.55) / 0.06) ** 2) * (z > 0.95) * (y > 0.99)
    P = np.stack([x * plan * side, Y + crown + crease, z - np.sign(z) * corner], 1); setco(body, P); mod(body, 'SMOOTH', factor=0.4, iterations=2)
    for sz in (1.3, -1.3): cut(body, cyl(0.43, 3, (0, 0.35, sz), seg=56))
    # panel gaps: doors, bonnet, boot
    g = 0.009
    for sx in (-1, 1):
        for zz, h in ((0.78, 0.62), (-0.12, 0.62), (-0.98, 0.42)): cut(body, box((0.06, h, g), (sx * 0.93, 0.98 - h / 2 + 0.05, zz)))
        cut(body, box((0.06, g, 0.92), (sx * 0.93, 0.34, 0.33))); cut(body, box((0.06, g, 0.66), (sx * 0.93, 0.34, -0.43)))
        cut(body, box((g, 0.06, 1.14), (sx * 0.72, 0.93, 1.46), Matrix.Rotation(0.10, 4, 'X')))
        cut(body, box((g, 0.08, 0.7), (sx * 0.7, 0.98, -1.74), Matrix.Rotation(-0.05, 4, 'X')))
    cut(body, box((1.46, 0.09, g), (0, 0.99, 0.9))); cut(body, box((1.42, 0.09, g), (0, 1.0, -1.38)))
    # ---- glasshouse: tapered cabin, each window inset from its frame
    bm = bmesh.new(); sec = lambda yy, hw, z0, z1: [bm.verts.new(q) for q in ((-hw, yy, z0), (hw, yy, z0), (hw, yy, z1), (-hw, yy, z1))]; lo_, hi_ = sec(0.955, 0.83, -1.40, 0.98), sec(1.56, 0.64, -0.86, 0.32)
    bm.faces.new(lo_); bm.faces.new(hi_); win = []
    for i in range(4): win.append(bm.faces.new((lo_[i], lo_[(i + 1) % 4], hi_[(i + 1) % 4], hi_[i])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    sidef = [f for f in win if abs(f.normal.x) > 0.5]; e = [ed for f in sidef for ed in f.edges if abs(ed.verts[0].co.y - ed.verts[1].co.y) < 0.01]
    bmesh.ops.subdivide_edges(bm, edges=e, cuts=1); glass = []
    for f in list(bm.faces):
        if abs(f.normal.y) < 0.9: glass.append(f)
    bmesh.ops.bevel(bm, geom=[ed for ed in bm.edges if abs(ed.calc_face_angle(0)) > 0.4 and max(v.co.y for v in ed.verts) > 1.0], offset=0.045, segments=4, affect='EDGES', profile=0.6)
    glass = [f for f in bm.faces if abs(f.normal.y) < 0.9 and f.calc_area() > 0.15]; bmesh.ops.inset_individual(bm, faces=glass, thickness=0.032, depth=-0.012); gl = [f for f in glass]
    gb = bmesh.new(); 
    for f in gl: gb.faces.new([gb.verts.new(v.co) for v in f.verts])
    bmesh.ops.delete(bm, geom=gl, context='FACES_ONLY'); cab = obj('cabin', bm, PAINT)
    # roof crown and a denser roof so dents and dirt have something to work on
    mod(cab, 'TRIANGULATE'); mod(cab, 'SUBSURF', levels=2, render_levels=2, subdivision_type='SIMPLE'); q = co(cab); m = q[:, 1] > 1.5; q[m, 1] += 0.045 * (1 - np.clip(np.abs(q[m, 0]) / 0.66, 0, 1) ** 2) * (1 - np.clip(np.abs(q[m, 2] + 0.27) / 0.66, 0, 1) ** 2); setco(cab, q)
    go = obj('glass', gb, GLASS, (0.05, 0.07, 0.085)); mod(go, 'TRIANGULATE'); mod(go, 'SUBSURF', levels=4, render_levels=4, subdivision_type='SIMPLE')
    # one side window is smashed out: only jagged teeth remain around the frame
    q = co(go); s = (q[:, 0] > 0.6) & (q[:, 2] > -0.1); c0 = q[s].mean(0); d = np.abs((q - c0) / np.maximum(np.abs(q[s] - c0).max(0), 1e-3)).max(1); from infected import drop; drop(go, s & (d < 0.6 + 0.35 * noise(q, 22, 3)))
    rbox('dash', (1.3, 0.1, 0.3), (0, 0.97, 0.62), TRIM, (0.05, 0.05, 0.05)); 
    for sx in (-0.36, 0.36): rbox('seat', (0.46, 0.5, 0.14), (sx, 1.08, -0.02), TRIM, (0.09, 0.075, 0.06), 0.06, Matrix.Rotation(-0.2, 4, 'X')); rbox('head', (0.24, 0.16, 0.09), (sx, 1.36, -0.09), TRIM, (0.09, 0.075, 0.06), 0.04)
    rbox('bench', (1.2, 0.42, 0.14), (0, 1.06, -0.86), TRIM, (0.09, 0.075, 0.06), 0.06, Matrix.Rotation(-0.2, 4, 'X'))
    w = bmesh.new(); bmesh.ops.create_circle(w, segments=8, radius=0.012); w.free(); bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.013, major_segments=24, minor_segments=6, location=(0.36, 1.08, 0.47), rotation=(-0.4, 0, 0)); o = bpy.context.object; o.data.shade_smooth(); o['cls'], o['col'] = TRIM, (0.04, 0.04, 0.04); parts.append(o); bpy.ops.object.transform_apply()
    # ---- wheels: lathed tyre with tread blocks, dished rim, spokes, hub, wheel nuts
    for i, (sx, sz) in enumerate(((1, 1.3), (-1, 1.3), (1, -1.3), (-1, -1.3))):
        flat = i == 2; r0 = 0.345; prof = [(0.215, -0.1), (0.25, -0.112), (0.31, -0.112), (0.338, -0.095), (r0, -0.07), (r0, 0.07), (0.338, 0.095), (0.31, 0.112), (0.25, 0.112), (0.215, 0.1)]; seg = 30; bm = bmesh.new(); ring = []
        for a in range(seg):
            t = a / seg * math.tau; tr = 0.007 if a % 2 else 0; ring.append([bm.verts.new((hx, 0.345 + (r - tr * (r >= 0.338)) * math.sin(t), sz + (r - tr * (r >= 0.338)) * math.cos(t))) for r, hx in prof])
        for a in range(seg):
            for k in range(len(prof) - 1): bm.faces.new((ring[a][k], ring[(a + 1) % seg][k], ring[(a + 1) % seg][k + 1], ring[a][k + 1]))
        ty = obj('tyre', bm, TRIM, (0.035, 0.034, 0.033)); q = co(ty)
        if flat: q[:, 1] = np.maximum(q[:, 1] - 0.0, 0.055); b = np.clip((0.2 - q[:, 1]) / 0.2, 0, 1); q[:, 0] *= 1 + 0.25 * b
        q[:, 0] += sx * 0.80; setco(ty, q); X = sx * 0.80
        o = obj('dish', cyl(0.225, 0.02, (X + sx * 0.045, 0.345, sz), seg=24), TRIM, (0.16, 0.16, 0.165)); o = obj('rim', cyl(0.228, 0.05, (X + sx * 0.085, 0.345, sz), seg=26), TRIM, (0.42, 0.42, 0.44)); cut(o, cyl(0.2, 0.2, (X + sx * 0.085, 0.345, sz), seg=26))
        for k in range(5): a = k / 5 * math.tau + i; rbox('spoke', (0.025, 0.185, 0.05), (X + sx * 0.082, 0.345 + math.sin(a) * 0.115, sz + math.cos(a) * 0.115), TRIM, (0.46, 0.46, 0.48), 0.01, Matrix.Rotation(math.pi / 2 - a, 4, 'X'), 1)
        obj('hub', cyl(0.05, 0.03, (X + sx * 0.088, 0.345, sz), seg=20), TRIM, (0.4, 0.4, 0.42)); bm = cyl(0.425, 0.46, (sx * 0.66, 0.35, sz), seg=24); obj('well', bm, TRIM, (0.015, 0.015, 0.015))
    # ---- trim
    blk, chrome = (0.055, 0.055, 0.06), (0.5, 0.5, 0.52)
    for sz, yy, w_ in ((1, 0.44, 1.66), (-1, 0.5, 1.68)):
        o = obj('bumper', grid_box(np.linspace(-1, 1, 17), np.linspace(-1, 1, 4), np.linspace(-1, 1, 3)), TRIM, blk); q = co(o); q = np.stack([q[:, 0] * w_ / 2, yy + q[:, 1] * 0.085, sz * (2.12 - 0.13 * np.abs(q[:, 0]) ** 3) + q[:, 2] * 0.045], 1); setco(o, q); mod(o, 'BEVEL', width=0.02, segments=2)
    rbox('grille', (0.86, 0.13, 0.04), (0, 0.635, 2.07), TRIM, (0.02, 0.02, 0.02), 0.015)
    for k in range(4): rbox('bar', (0.82, 0.01, 0.03), (0, 0.59 + k * 0.03, 2.092), TRIM, chrome, 0.004, seg=1)
    for sx in (-1, 1):
        rbox('lampcase', (0.33, 0.14, 0.08), (sx * 0.62, 0.65, 2.02), TRIM, chrome, 0.03, Matrix.Rotation(sx * 0.22, 4, 'Y')); rbox('lens', (0.29, 0.105, 0.05), (sx * 0.62, 0.65, 2.048), TRIM, (0.62, 0.62, 0.56), 0.025, Matrix.Rotation(sx * 0.22, 4, 'Y'))
        rbox('tail', (0.34, 0.13, 0.06), (sx * 0.58, 0.77, -2.075), TRIM, (0.3, 0.015, 0.012), 0.025, Matrix.Rotation(-sx * 0.2, 4, 'Y')); rbox('rev', (0.08, 0.1, 0.05), (sx * 0.36, 0.77, -2.1), TRIM, (0.5, 0.5, 0.46), 0.015)
        rbox('mirror', (0.17, 0.11, 0.08), (sx * 0.98, 1.03, 0.7), PAINT, (1, 1, 1), 0.035); rbox('glassm', (0.13, 0.08, 0.01), (sx * 0.985, 1.03, 0.657), GLASS, (0.3, 0.33, 0.36), 0.004, seg=1); rbox('stalk', (0.1, 0.03, 0.05), (sx * 0.87, 1.0, 0.71), TRIM, blk, 0.01)
        for zz in (0.02, -0.86): rbox('handle', (0.03, 0.028, 0.15), (sx * 0.925, 0.86, zz), TRIM, chrome, 0.01)
        rbox('strip', (0.02, 0.035, 1.72), (sx * 0.935, 0.62, -0.1), TRIM, blk, 0.008); a = Matrix.Rotation(0.0, 4, 'X'); rbox('wiper', (0.5, 0.012, 0.014), (-0.22 + sx * 0.3, 1.0, 0.96), TRIM, (0.02, 0.02, 0.02), 0.004, Matrix.Rotation(0.1, 4, 'Z'), 1)
    rbox('plate', (0.36, 0.11, 0.012), (0, 0.63, -2.105), TRIM, (0.6, 0.6, 0.55), 0.004, seg=1); obj('pipe', cyl(0.028, 0.2, (0.5, 0.27, -2.02), 'Z', 14), TRIM, (0.2, 0.18, 0.16)); rbox('floor', (1.5, 0.05, 3.7), (0, 0.27, 0), TRIM, (0.02, 0.02, 0.02), 0.01, seg=1); rbox('tray', (1.55, 0.05, 2.1), (0, 0.93, -0.2), TRIM, (0.03, 0.03, 0.03), 0.01, seg=1)

def build():
    shape()
    # ---- dents, dirt, rust and shading per vertex
    out = []
    from mathutils.bvhtree import BVHTree
    dents = [((0.45, 0.93, 1.5), 0.42, 0.035), ((-0.9, 0.66, 0.35), 0.4, 0.045), ((0.86, 0.62, -1.75), 0.35, 0.05), ((-0.3, 1.6, -0.3), 0.4, 0.04)]
    for o in parts:                                                                          # shapes are final: thin out whatever is flat
        k = next((r for n, r in (('body', 0.3), ('cabin', 0.3), ('glass.', 1), ('glassm', 1), ('glass', 0.3)) if o.name.startswith(n)), 1)
        if k < 1: mod(o, 'DECIMATE', ratio=k)
        p = co(o)
        if o['cls'] == PAINT:
            for c, r, k in dents: d = np.linalg.norm(p - np.array(c), axis=1) / r; w = np.clip(1 - d ** 2, 0, 1) ** 2 * (0.6 + 0.8 * noise(p, 6, 9)); dirn = np.array([0, -1.0, 0]) if c[1] > 0.9 else np.array([-np.sign(c[0]), 0, 0]); p = p + dirn * (w * k)[:, None]
            setco(o, p)
        o.data.update()
    allv, allf, off = [], [], 0
    for o in parts:
        p = co(o); allv += p.tolist(); allf += [[i + off for i in f.vertices] for f in o.data.polygons]; off += len(p)
    allv += [(-9, 0, -9), (9, 0, -9), (9, 0, 9), (-9, 0, 9)]; allf.append([off, off + 1, off + 2, off + 3]); tree = BVHTree.FromPolygons(allv, allf)
    dirs = [Vector(d).normalized() for d in np.random.default_rng(1).normal(size=(40, 3))]
    rec = np.dtype([('p', '<f4', 3), ('n', 'i1', 3), ('c', 'u1'), ('s', 'u1', 4)]); blob = b''; tris = 0
    for o in parts:
        mod(o, 'TRIANGULATE'); me = o.data; big = o.name.startswith(('body', 'cabin')); 
        if big: active(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(32))
        elif o.name.startswith(('tyre',)): active(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50))
        else: active(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
        p = co(o); vi = np.array([l.vertex_index for l in me.loops]); ln = np.empty(len(vi) * 3, np.float32); me.corner_normals.foreach_get('vector', ln); ln = ln.reshape(-1, 3); vn = np.zeros_like(p); np.add.at(vn, vi, ln); vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-6)
        ao = np.empty(len(p))
        for i in range(len(p)):
            a, n = Vector(p[i]), Vector(vn[i]); h = t = 0
            for d in dirs:
                if d.dot(n) < 0.05: d = d - 2 * d.dot(n) * n
                w = d.dot(n); t += w; hit = tree.ray_cast(a + n * 0.006, d, 0.8); h += w * (0 if hit[0] is None else 1 - hit[3] / 0.8)
            ao[i] = 1 - 0.85 * h / max(t, 1e-3)
        N = len(p); c = np.tile(np.array(o['col'], float), (N, 1)); mixk = np.zeros(N)
        dirt = np.clip((1 - sst(0.25, 0.75, p[:, 1])) * 0.75 * sst(0.25, 0.7, fbm(p, 5, 4, 3)) + 0.45 * sst(0.5, 0.75, fbm(p * C(1, 0.4, 1), 4, 4, 4)), 0, 1)
        if o['cls'] == PAINT:
            rust = sst(0.6, 0.72, fbm(p, 6, 4, 11) + 0.16 * (1 - sst(0.3, 0.55, p[:, 1])) - 0.03); c *= (0.85 + 0.25 * fbm(p, 3, 3, 12))[:, None]; mixk = np.maximum(rust, 0.6 * dirt); own = lerp(np.tile(C(0.2, 0.16, 0.12), (N, 1)), C(0.23, 0.1, 0.045) * 1.0, rust)
            shade = lerp(c, own, mixk)
        else: shade = lerp(c, C(0.17, 0.14, 0.11) * (0.5 if max(o['col']) < 0.06 else 1), (0.55 if o['cls'] != GLASS else 0.35) * dirt); 
        shade = np.clip(shade * (0.25 + 0.75 * ao)[:, None], 0, 1)
        r = np.zeros(len(vi), rec); r['p'] = p[vi]; r['n'] = np.clip(np.round(ln * 127), -127, 127); r['c'] = o['cls']; r['s'][:, :3] = np.round(shade[vi] * 255); r['s'][:, 3] = np.round((1 - mixk[vi]) * 255); lp = np.array([f.loop_indices[:] for f in me.polygons]); blob += r[lp.ravel()].tobytes(); tris += len(lp)
        a = me.attributes.new('col', 'FLOAT_COLOR', 'POINT'); pc = lerp(shade * C(0.25, 0.4, 0.6), shade, mixk) if o['cls'] == PAINT else shade; a.data.foreach_set('color', np.concatenate([pc ** 1.6, np.ones((N, 1))], 1).astype(np.float32).ravel())
    os.makedirs(OUT, exist_ok=True); open(f'{OUT}/car.bin', 'wb').write(blob); print('car', tris, 'tris', len(blob) // 1024, 'KB')
    # preview
    m = bpy.data.materials.new('m'); m.use_nodes = True; at = m.node_tree.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'col'; b = m.node_tree.nodes['Principled BSDF']; m.node_tree.links.new(at.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.35
    for o in parts: o.data.materials.clear(); o.data.materials.append(m)
    gp = obj('ground', box((30, 0.01, 30), (0, -0.005, 0)), TRIM); sc = bpy.context.scene; sc.cycles.samples = 24; sc.world.color = (0.25, 0.27, 0.32); sc.render.resolution_x = 900; sc.render.resolution_y = 520; sc.view_settings.view_transform = 'Standard'
    l = bpy.data.lights.new('s', 'SUN'); l.energy = 2.6; lo = bpy.data.objects.new('s', l); lo.rotation_euler = (-1.0, 0.5, 0); bpy.context.collection.objects.link(lo); c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o); sc.camera = o; c.lens = 45
    for tag, pos in (('a', (3.9, 1.7, 4.6)), ('b', (-4.3, 2.1, -4.0))):
        o.location = pos; z = (Vector(pos) - Vector((0, 0.68, 0))).normalized(); x = Vector((0, 1, 0)).cross(z).normalized(); y = z.cross(x); o.rotation_euler = Matrix((x, y, z)).transposed().to_euler(); sc.render.filepath = f'{TMP}/car_{tag}.png'; bpy.ops.render.render(write_still=True)
if __name__ == '__main__': build()
