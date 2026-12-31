"""Clothes paint and kit for the survivors (used by infected.build when a spec has `kit`)."""
import math
import numpy as np
import bpy, bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

CAMO = {   # base, then three blotch colours
    'urban': [(.30, .32, .35), (.19, .21, .24), (.42, .44, .46), (.10, .11, .13)], 'desert': [(.60, .51, .37), (.47, .38, .26), (.70, .62, .48), (.34, .27, .19)],
    'wood': [(.27, .31, .18), (.16, .20, .11), (.36, .30, .19), (.08, .09, .06)], 'multi': [(.42, .39, .28), (.27, .31, .20), (.52, .47, .35), (.21, .16, .11)],
}
def camo(p, kind, fbm, sst, lerp):
    k = CAMO[kind]; q = p * np.array([1, 1.7, 1]); c = np.tile(np.array(k[0]), (len(p), 1))
    for i, (f, a) in enumerate(((9, .53), (12, .57), (15, .62))): c = lerp(c, np.array(k[i + 1]), sst(a - .012, a + .012, fbm(q, f, 3, 300 + i * 9)))
    return c

def clean_skin(p, w, J, eye, mouth, hs, tone, hair, S, fbm, noise, sst, lerp):
    """Living skin: warm cheeks and nose, lips, brows, stubble, optional balaclava and chin strap. Returns colour, spec, displacement."""
    N = len(p); t = np.array(tone); hd = sst(.35, .7, w[:, 4]); c = t * (.9 + .2 * fbm(p, 14, 3, 1))[:, None] * (.95 + .1 * noise(p, 160, 2))[:, None]; disp = .0005 * (fbm(p, 150, 2, 32) - .5); spec = .2 + .08 * noise(p, 90, 3)
    D = lambda q, s: np.linalg.norm((p - q) * np.array(s), axis=1) / hs; front = p[:, 2] < eye[2] + .03 * hs
    for sx in (-1, 1): c = lerp(c, t * np.array([1.12, .8, .74]), .4 * hd * (1 - sst(.008, .034, D(eye + np.array([sx * .042, -.04, 0]) * hs, (1, 1, .4)))))
    c = lerp(c, t * np.array([1.1, .8, .74]), .35 * hd * (1 - sst(.005, .022, D(eye + np.array([0, -.035, -.03]) * hs, (1, 1, .5)))))
    if S.get('stubble'): c = lerp(c, np.array(hair) * .8, S['stubble'] * hd * front * (.55 + .45 * noise(p, 500, 5)) * sst(.0, .02, (mouth[1] + .022 * hs - p[:, 1]) + .4 * np.clip(np.abs(p[:, 0]) - .03 * hs, 0, .05)) * sst(-.085, -.055, (p[:, 1] - mouth[1]) / hs))
    lip = hd * front * (1 - sst(.75, 1.05, np.sqrt((p[:, 0] / (.026 * hs)) ** 2 + ((p[:, 1] - mouth[1] + .001 * hs) / (.0095 * hs)) ** 2))) * (p[:, 2] < mouth[2] - .004 * hs); c = lerp(c, t * np.array([.92, .56, .54]), .75 * lip); spec += .15 * lip
    c = lerp(c, t * .28, .8 * hd * front * (np.abs(p[:, 0]) < .024 * hs) * np.exp(-((p[:, 1] - mouth[1]) / (.0014 * hs)) ** 2) * (p[:, 2] < mouth[2]))
    for k in ('eyeL', 'eyeR'):
        e = J[k]; x = (p[:, 0] - e[0]) * np.sign(e[0]) / hs; y = (p[:, 1] - e[1]) / hs; c = lerp(c, t * .72, .5 * hd * front * (1 - sst(.012, .024, np.hypot(x * .8, y * 1.2))))
        c = lerp(c, np.array([.05, .035, .03]), .85 * hd * front * (np.abs(x) < .016) * np.exp(-((np.hypot(x * .62, y) - .0085) / .0014) ** 2) * (y > -.002))      # lash line
        c = lerp(c, np.array(hair) * .8, .85 * hd * front * sst(-.024, -.017, x) * (1 - sst(.014, .026, x)) * np.exp(-((y - .0215 - .1 * (x + .01) * (x < .012)) / .0036) ** 2) * (.65 + .5 * noise(p * np.array([1, .3, 1]), 700, 6)))
    if S.get('mask'):
        slit = front * (np.abs(p[:, 0]) < .058 * hs) * (1 - sst(.017, .02, np.abs(p[:, 1] - eye[1] - .004 * hs) / hs)); k = sst(.02, .5, w[:, 3] + w[:, 4]) * (1 - slit); knit = .5 + .5 * np.sin(p[:, 1] * 1500)
        c = lerp(c, np.array([.05, .05, .057]) * (.8 + .5 * knit)[:, None], k); disp += k * (.0035 + .0005 * knit); spec = spec * (1 - k) + .04 * k
    if S.get('strap'): k = hd * np.exp(-((p[:, 2] - eye[2] - (.06 - .25 * np.clip(eye[1] - p[:, 1], 0, .1)) * hs) / (.006 * hs)) ** 4) * (p[:, 1] < eye[1] + .04 * hs); c = lerp(c, np.array([.06, .06, .055]), k); disp += .0025 * k
    return c, spec, disp

def build_kit(S, parts, GEAR, v, W, J, eye, hs, fn):
    """Adds modelled kit to `parts`. GEAR[key] = dict(col, spec, tint, emit, camo, molle)."""
    mesh_obj, mod, co, nor, setco, drop, boundary, noise, faces, along, BONES, OTHER = (fn[k] for k in ('mesh_obj', 'mod', 'co', 'nor', 'setco', 'drop', 'boundary', 'noise', 'faces', 'along', 'BONES', 'OTHER'))
    from mathutils.kdtree import KDTree
    K = S['kit']; tv = np.unique(np.concatenate([np.array(f) for f in fn['G']['helper-tights']])); kd = KDTree(len(tv))
    for i, a in enumerate(tv): kd.insert(v[a], i)
    kd.balance(); near = lambda q: W[tv[kd.find(q)[1]]]; arm = W[:, 5:11].sum(1); x, y, z = v.T; n = [0]
    armT = np.where(x > 0, along(v, 'uaR', 'haR'), along(v, 'uaL', 'haL')); tan, blk, web = K.get('col', (.33, .28, .2)), (.055, .055, .06), K.get('web', (.2, .19, .16))
    def shell(key, keep, off, thick, smooth=4, **g):
        o = mesh_obj(key, v, faces('helper-tights', keep), W, OTHER); mod(o, 'SUBSURF', levels=1, render_levels=1); p = co(o) + nor(o) * off; setco(o, p); mod(o, 'SMOOTH', factor=.5, iterations=smooth)
        mod(o, 'SOLIDIFY', thickness=thick, offset=1, use_rim_only=True); mod(o, 'SUBSURF', levels=1, render_levels=1); parts[key] = o; GEAR[key] = g; return o
    def solid(bm, col, w, key=None, bevel=0, rot=None, tris=None, **g):
        if rot is not None: bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); m = bpy.data.meshes.new('k'); bm.to_mesh(m); bm.free(); n[0] += 1; key = key or f'k{n[0]}'; o = bpy.data.objects.new(key, m); bpy.context.collection.objects.link(o)
        for b, nm in enumerate(BONES):
            gr = o.vertex_groups.new(name=nm)
        if bevel: mod(o, 'BEVEL', width=bevel, segments=2)
        m = o.data; m.shade_smooth()
        for b in range(len(BONES)):
            if w[b] > .004: o.vertex_groups[b].add(list(range(len(m.vertices))), float(w[b]), 'REPLACE')
        o['region'] = OTHER; parts[key] = o; GEAR[key] = dict(col=col, tris=tris) | g; return o
    def box(s, at, col, w=None, r=.008, rot=None, **g):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ (rot or Matrix()) @ Matrix.Diagonal((*s, 1)), verts=bm.verts); return solid(bm, col, near(Vector(at)) if w is None else w, bevel=min(r, min(s) * .45), **g)
    one = lambda b: np.eye(len(BONES))[b]; HEAD, CH = one(4), J['chest']; sc = S['scale']

    # ---- cuffs that meet the separately drawn gun hands, and the team armband
    shell('cuffs', (arm > .5) & (armT > .8) & (armT < .99), .004, .003, 3, col=(.1, .097, .085) if not K.get('suit') else (.75, .75, .77), spec=.12)
    shell('band', (arm > .5) & (x < 0) & (armT > .24) & (armT < .44), .014, .003, 2, col=(1, 1, 1), tint=1, emit=.3)
    if K.get('suit'): return
    legs = (W[:, 11:17].sum(1) > .5)
    knee = np.minimum(np.linalg.norm(v - J['caL'], axis=1), np.linalg.norm(v - J['caR'], axis=1)); shell('pads', legs & (knee < .105) & (z < J['caL'][2] + .0), .017, .009, 5, col=blk, spec=.3)
    shell('belt', (np.abs(y - J['pelvis'][1] - .035) < .042) & (arm < .3), .017, .004, 3, col=blk, spec=.25); fb = J['pelvis'][1] + .03
    # ---- plate carrier
    lo, hi = J['pelvis'][1] + .1, J['neck'][1] - .035; sx = abs(J['uaL'][0]); keep = (y > lo) & (y < hi) & (np.abs(x) < sx * .86) & (arm < .55); vest = shell('vest', keep, .02, .012, 7, col=web, molle=True, spec=.06)
    s = parts['shirt']; p = co(s); drop(s, (p[:, 1] > lo + .05) & (p[:, 1] < hi - .07) & (np.abs(p[:, 0]) < sx * .5)); p = co(vest)
    tree = BVHTree.FromPolygons(p.tolist(), [f.vertices[:] for f in vest.data.polygons])
    def surf(px, py, d): h = tree.ray_cast(Vector((px, py, d * 2)), Vector((0, 0, -d))); return h[0][2] if h[0] is not None else CH[2] + d * .13
    F = lambda px, py, out: (px, py, surf(px, py, -1) - out); Bk = lambda px, py, out: (px, py, surf(px, py, 1) + out); base = lo + .1
    dk = tuple(c * .72 for c in tan)
    for i in (-1, 0, 1):
        q = F(i * .078, base, .014); box((.068, .125, .042), q, tan, r=.012, cloth=True); box((.07, .05, .046), (q[0], q[1] + .05, q[2] - .002), dk, r=.01, cloth=True); box((.014, .016, .012), (q[0], q[1] + .032, q[2] - .026), blk, r=.003, spec=.5)
    q = F(0, base + .135, .008); box((.15, .062, .02), q, dk, r=.008, cloth=True); box((.13, .02, .008), (q[0], q[1] + .004, q[2] - .012), (1, 1, 1), r=.003, tint=1, emit=.45)
    q = F(-.105, base + .15, .012); box((.045, .1, .032), q, blk, r=.01, spec=.3); a = Vector((q[0] - .012, q[1] + .05, q[2])); bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=.005, radius2=.003, depth=.16); solid(bm, blk, near(a), rot=Matrix.Translation(a + Vector((0, .075, 0))) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    for d in (-1, 1): box((.05, .13, .1), (d * (np.abs(p[np.abs(p[:, 1] - base) < .02, 0]).max() + .012), base - .005, CH[2]), tan if d < 0 else dk, r=.014, cloth=True)
    # shoulder straps
    for d in (-1, 1): shell(f'strap{d}', (np.abs(x - d * sx * .56) < .035) & (y > J['chest'][1] + .03) & (arm < .75) & (y > hi - .16), .034, .006, 3, col=dk, cloth=True)
    # ---- pack
    if K.get('pack', True):
        h = K.get('packh', .36); q = Bk(0, base + .1, .065); wq = near(Vector((0, q[1], CH[2] + .08))); box((.28, h, .13), q, tan, wq, r=.04, cloth=True); box((.21, h * .42, .05), (0, q[1] - h * .2, q[2] + .078), dk, wq, r=.02, cloth=True); box((.23, .07, .1), (0, q[1] + h * .47, q[2] + .005), dk, wq, r=.03, cloth=True)
        for d in (-1, 1): box((.02, h * 1.02, .006), (d * .075, q[1], q[2] + .067 + .002), blk, wq, r=.002); box((.05, h * .5, .085), (d * .155, q[1] - h * .18, q[2] - .01), dk, wq, r=.02, cloth=True)
        if K.get('roll'):
            bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=.058, radius2=.058, depth=.36); solid(bm, K['roll'], wq, bevel=.012, rot=Matrix.Translation((0, q[1] - h * .5 - .045, q[2])) @ Matrix.Rotation(math.pi / 2, 4, 'Y'), cloth=True)
    # ---- holster on the right thigh, pouch on the left hip
    tw = one(14); q = J['thR'] + (J['caR'] - J['thR']) * .33; hx = v[(np.abs(y - q[1]) < .03) & legs, 0].max(); box((.035, .17, .085), (hx + .022, q[1], q[2]), blk, tw, r=.012, spec=.3); box((.03, .07, .04), (hx + .024, q[1] + .095, q[2] + .02), (.09, .09, .095), tw, r=.01, spec=.5); box((.045, .1, .11), (-hx - .006, fb - .03, J['pelvis'][2] + .02), tan, near(Vector((-.12, fb, 0))), r=.018, cloth=True)
    box((.05, .04, .012), (0, fb, v[(np.abs(y - fb) < .03) & (arm < .3), 2].min() - .03), (.3, .3, .3), one(0), r=.004, spec=.7)

    # ---- headgear, sized from the skull
from mathutils import Vector
def headgear(S, parts, GEAR, v, W, J, eye, hs, fn, solid=None):
    mod, co, setco, noise, BONES, OTHER = (fn[k] for k in ('mod', 'co', 'setco', 'noise', 'BONES', 'OTHER')); K = S['kit']; hat = K.get('hat'); hw = W[:, 4] > .6; hv = v[hw]; up = hv[hv[:, 1] > eye[1] + .03 * hs]; ear = np.abs(up[:, 0]) < 9
    c0 = np.array([0, eye[1] + .035 * hs, (up[:, 2].min() + up[:, 2].max()) / 2]); R = np.array([np.abs(up[up[:, 1] > eye[1] + .05 * hs, 0]).max(), up[:, 1].max() - c0[1], (up[:, 2].max() - up[:, 2].min()) / 2]); n = [0]
    def add(bm, col, bevel=0, **g):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); m = bpy.data.meshes.new('h'); bm.to_mesh(m); bm.free(); n[0] += 1; key = g.pop('key', f'h{n[0]}'); o = bpy.data.objects.new(key, m); bpy.context.collection.objects.link(o)
        for nm in BONES: o.vertex_groups.new(name=nm)
        if bevel: mod(o, 'BEVEL', width=bevel, segments=2)
        o.data.shade_smooth(); o['region'] = OTHER; parts[key] = o; GEAR[key] = dict(col=col) | g; return o
    def finish(o, bone=4): o.vertex_groups[bone].add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
    def box(s, at, col, r=.006, rot=None, **g):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ (rot or Matrix()) @ Matrix.Diagonal((*s, 1)), verts=bm.verts); finish(add(bm, col, min(r, min(s) * .45), **g))
    def dome(off, rim, col, squash=2.0, **g):
        """Superellipsoid shell over the skull; rim(angle) = lower edge height above the eyes (0 = front)."""
        bm = bmesh.new(); seg, rings = 64, 24; rows = []; r = R + off
        for i in range(rings + 1):
            row = []
            for a in range(seg):
                th = a / seg * math.tau; d = np.array([math.sin(th), 0, -math.cos(th)]); lo = eye[1] + rim(th) * hs; f = i / rings; yy = lo + (c0[1] + r[1] - lo) * math.sin(f * math.pi / 2); h = np.clip((yy - c0[1]) / r[1], -1, 1); rad = max(1 - abs(h) ** squash, 0) ** (1 / 2.0) if h > 0 else 1 - .1 * h * h
                row.append(bm.verts.new((c0[0] + d[0] * r[0] * rad, yy, c0[2] + d[2] * r[2] * rad)))
            rows.append(row)
        for i in range(rings):
            for a in range(seg): bm.faces.new((rows[i][a], rows[i][(a + 1) % seg], rows[i + 1][(a + 1) % seg], rows[i + 1][a]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0004); o = add(bm, col, **g); mod(o, 'SOLIDIFY', thickness=.004, offset=-1, use_rim_only=False); finish(o); return o
    front = c0[2] - R[2]; top = c0[1] + R[1]; blk = (.05, .05, .055); hc = K.get('hatcol', (.2, .2, .2)); fr = lambda th: .5 + .5 * math.cos(th)
    rimh = lambda th: .052 * fr(th) ** 2 - .035 * (1 - fr(th)) + .03 * math.exp(-((abs(math.sin(th)) - 1) / .18) ** 2) * (abs(math.cos(th)) < .5)
    if hat == 'helmet':
        dome(.021, rimh, hc, 2.4, key='hat', camo=K.get('camo'), spec=.1, tris=900); box((.05, .045, .018), (0, top - .035, front - .012), blk, spec=.4)
        for d in (-1, 1): box((.012, .022, .11), (d * (R[0] + .024), c0[1] + .018, c0[2]), blk, .004, spec=.3); box((.018, .06, .062), (d * (R[0] + .012), eye[1] - .012 * hs, c0[2] - .004), blk, .012, spec=.3)
        box((.05, .035, .012), (0, c0[1] + .06, c0[2] + R[2] + .012), (1, 1, 1), .003, tint=1, emit=.5)
        for d in (-1, 1): box((.062, .042, .022), (d * .034, c0[1] + .045, front - .024), blk, .01, Matrix.Rotation(-d * .22, 4, 'Y'), spec=.4); box((.048, .03, .008), (d * .035, c0[1] + .045, front - .036), (.1, .16, .19), .004, Matrix.Rotation(-d * .22, 4, 'Y'), spec=1)
    elif hat in ('cap', 'boonie'):
        rim = lambda th: .05 * fr(th) - .012 * (1 - fr(th)); dome(.011, rim, hc, 2.2, key='hat', camo=K.get('camo') if hat == 'boonie' else None, cloth=True, tris=700)
        bm = bmesh.new(); seg, w = 48, 7; rows = []
        for i in range(w):
            row = []
            for a in range(seg):
                th = a / seg * math.tau; ext = (i / (w - 1)) * ((.078 * max(0, math.cos(1.45 * (th if th < math.pi else th - math.tau))) ** .5 * (math.cos(th) > .3) + .002) if hat == 'cap' else .068); drop_ = (ext * .25 + .9 * ext * math.sin(th) ** 2 * .5) if hat == 'cap' else ext * .3 + .012 * math.sin(th * 2 + .6) * i / w
                row.append(bm.verts.new((math.sin(th) * (R[0] + .01 + ext), eye[1] + rim(th) * hs - drop_ + .004, c0[2] - math.cos(th) * (R[2] + .01 + ext))))
            rows.append(row)
        for i in range(w - 1):
            for a in range(seg): bm.faces.new((rows[i][a], rows[i][(a + 1) % seg], rows[i + 1][(a + 1) % seg], rows[i + 1][a]))
        o = add(bm, tuple(c * .85 for c in hc), key='brim', camo=K.get('camo') if hat == 'boonie' else None, cloth=True, tris=500); mod(o, 'SOLIDIFY', thickness=.005, offset=0); finish(o)
        if hat == 'cap': box((.055, .034, .006), (0, c0[1] + .045, front - .012), (1, 1, 1), .003, Matrix.Rotation(.25, 4, 'X'), tint=1, emit=.4)
    elif hat == 'beanie':
        dome(.012, lambda th: .046 * fr(th) - .02 * (1 - fr(th)), hc, 2.0, key='hat', knit=True, tris=700)
        bm = bmesh.new(); rows = []
        for i in range(6):
            t = i / 5; row = []
            for a in range(56): th = a / 56 * math.tau; o_ = .013 + .009 * math.sin(t * math.pi); row.append(bm.verts.new((math.sin(th) * (R[0] + o_), eye[1] + (.044 * fr(th) - .022 * (1 - fr(th)) + .04 * t) * hs, c0[2] - math.cos(th) * (R[2] + o_))))
            rows.append(row)
        for i in range(5):
            for a in range(56): bm.faces.new((rows[i][a], rows[i][(a + 1) % 56], rows[i + 1][(a + 1) % 56], rows[i + 1][a]))
        o = add(bm, tuple(c * .8 for c in hc), key='fold', knit=True, tris=450); finish(o)
    elif hat == 'police':                                                                      # peaked cap: band, flared crown, patent visor, badge
        def ring(rows_, col, key, **g):
            bm = bmesh.new(); rows = [[bm.verts.new((math.sin(a / 56 * math.tau) * (R[0] + off), eye[1] + (.05 * fr(a / 56 * math.tau) + .004 + h) * hs + tip * math.cos(a / 56 * math.tau), c0[2] - math.cos(a / 56 * math.tau) * (R[2] + off))) for a in range(56)] for off, h, tip in rows_]
            for i in range(len(rows) - 1):
                for a in range(56): bm.faces.new((rows[i][a], rows[i][(a + 1) % 56], rows[i + 1][(a + 1) % 56], rows[i + 1][a]))
            bm.faces.new(rows[-1]); o = add(bm, col, key=key, **g); finish(o)
        ring([(.004, -.012, 0), (.012, -.008, 0), (.013, .030, 0), (.006, .034, 0)], blk, 'band', spec=.15, tris=380); ring([(.010, .026, 0), (.036, .052, .004), (.042, .062, .008), (.034, .072, .010), (-.02, .078, .010), (-.06, .080, .008)], hc, 'hat', cloth=True, tris=620)
        bm = bmesh.new(); rows = [[bm.verts.new((math.sin(t_) * (R[0] + .010 + e * max(0, math.cos(t_ * 1.15)) ** .6), eye[1] + (.05 * fr(t_) - .004) * hs - e * .55 - .2 * e * math.sin(t_) ** 2, c0[2] - math.cos(t_) * (R[2] + .010 + e * max(0, math.cos(t_ * 1.15)) ** .6))) for t_ in np.linspace(-1.25, 1.25, 32)] for e in np.linspace(0, .062, 6)]
        [bm.faces.new((rows[i][a], rows[i][a + 1], rows[i + 1][a + 1], rows[i + 1][a])) for i in range(5) for a in range(31)]; o = add(bm, (.03, .03, .035), key='brim', spec=.9, tris=300); mod(o, 'SOLIDIFY', thickness=.004, offset=0); finish(o)
        box((.034, .040, .008), (0, eye[1] + .098 * hs, front - .040), (.75, .6, .2), .004, Matrix.Rotation(-.25, 4, 'X'), spec=.9)
    elif hat == 'wig':                                                                         # clown: curls round the sides and back, a red nose, a ruffled collar
        rng = np.random.default_rng(5); bm = bmesh.new()
        for i in range(150):
            th = rng.uniform(.62, math.tau - .62); el = rng.uniform(-.35, .95); q = np.array([math.sin(th) * (R[0] + .030) * math.cos(el * .9), c0[1] + (R[1] + .028) * math.sin(el) - .012, c0[2] - math.cos(th) * (R[2] + .026) * math.cos(el * .9)]); side = abs(math.sin(th)); q[0] *= 1 + .28 * side * (el < .55)
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=rng.uniform(.020, .034) * (1 + .35 * side), matrix=Matrix.Translation(q))
        o = add(bm, hc, key='wig', strands=True, tris=1300); mod(o, 'REMESH', mode='VOXEL', voxel_size=.007); finish(o)
        f = v[hw & (np.abs(v[:, 0]) < .012) & (v[:, 1] < eye[1]) & (v[:, 1] > eye[1] - .07 * hs)]; tip = f[np.argmin(f[:, 2])]; bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=.021 * hs, matrix=Matrix.Translation(tip + np.array([0, 0, -.004]))); finish(add(bm, (.75, .02, .02), key='nose', spec=.8, tris=260))
    if K.get('ruff'):
        bm = bmesh.new(); ny = J['neck'][1] - .012; nr = .066; rows = []
        for i in range(9):
            t = i / 8; rows.append([bm.verts.new((math.sin(th) * (nr + t * .085), ny - .030 * t + .018 * t * math.sin(th * 14) + .012 * math.sin(t * math.pi), J['neck'][2] + .008 - math.cos(th) * (nr + t * .085))) for th in np.linspace(0, math.tau, 141)[:-1]])
        [bm.faces.new((rows[i][a], rows[i][(a + 1) % 140], rows[i + 1][(a + 1) % 140], rows[i + 1][a])) for i in range(8) for a in range(140)]; o = add(bm, K['ruff'], key='ruff', cloth=True, tris=900); mod(o, 'SOLIDIFY', thickness=.004, offset=0); finish(o, 2)
    chest = lambda x, y: v[(np.abs(v[:, 0] - x) < .022) & (np.abs(v[:, 1] - y) < .022) & (W[:, 5:11].sum(1) < .3), 2].min()
    if K.get('badge'):
        y = J['chest'][1] + .06; x = -.075; bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=7, radius1=.026, radius2=.020, depth=.007, matrix=Matrix.Translation((x, y, chest(x, y) - .020)) @ Matrix.Rotation(math.pi, 4, 'Y')); finish(add(bm, (.8, .64, .22), key='badge', spec=1.0, tris=60), 2)
        for d in (-1, 1): box((.070, .010, .045), (d * .135, J['uaL'][1] + .030, J['uaL'][2] + .004), (.03, .035, .06), .003, Matrix.Rotation(-d * .32, 4, 'Z'), key=f'epaulette{d}', spec=.1); finish(parts[f'epaulette{d}'], 2); parts[f'epaulette{d}'].vertex_groups[4].remove(list(range(len(parts[f'epaulette{d}'].data.vertices))))
        bm = bmesh.new(); y0 = J['pelvis'][1] + .045; b = v[(np.abs(v[:, 1] - y0) < .02) & (W[:, 5:11].sum(1) < .2)]; rx, rz, cz = np.abs(b[:, 0]).max() + .017, (b[:, 2].max() - b[:, 2].min()) / 2 + .017, (b[:, 2].max() + b[:, 2].min()) / 2; rows = [[bm.verts.new((math.sin(t_) * rx, y0 + h, cz - math.cos(t_) * rz)) for t_ in np.linspace(0, math.tau, 57)[:-1]] for h in (-.024, .024)]
        [bm.faces.new((rows[0][a], rows[0][(a + 1) % 56], rows[1][(a + 1) % 56], rows[1][a])) for a in range(56)]; o = add(bm, (.035, .03, .03), key='belt', spec=.4, tris=240); mod(o, 'SOLIDIFY', thickness=.008, offset=1); finish(o, 0)
        for q, (x, z, c_) in enumerate(((rx + .012, cz, (.04, .04, .045)), (-rx - .010, cz - .02, (.05, .05, .055)), (0, cz - rz - .006, (.7, .6, .3)))): box((.034 if q < 2 else .048, .11 if q == 0 else .06 if q == 1 else .040, .060 if q < 2 else .010), (x, y0 - (.03 if q == 0 else 0), z), c_, .006, key=f'duty{q}', spec=.35); o = parts[f'duty{q}']; o.vertex_groups[4].remove(list(range(len(o.data.vertices)))); finish(o, 0)
    if K.get('whistle'):
        y = J['chest'][1] - .02; z = chest(0, y) - .026; bm = bmesh.new()
        for d in (-1, 1):
            pts = [np.array([d * .062, J['neck'][1] - .030, J['neck'][2] + .0])] + [np.array([d * .062 * (1 - t) ** .8, J['neck'][1] - .03 + (y - J['neck'][1] + .03) * t, 0]) for t in np.linspace(.12, 1, 9)]
            for q in pts[1:]: q[2] = chest(q[0], q[1]) - .021 if q[1] < J['neck'][1] - .035 else J['neck'][2] - .075
            for a, b in zip(pts, pts[1:]): m = Vector((b - a)); bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=.0035, radius2=.0035, depth=m.length * 1.05, matrix=Matrix.Translation(Vector((a + b) / 2)) @ m.to_track_quat('Z', 'Y').to_matrix().to_4x4())
        finish(add(bm, (.75, .72, .65), key='cord', tris=320), 2); bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=.015, radius2=.015, depth=.020, matrix=Matrix.Translation((0, y - .014, z)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation((0, y - .004, z - .018)) @ Matrix.Diagonal((.018, .010, .034, 1))); finish(add(bm, (.8, .8, .78), key='whistle', spec=1.0, tris=160), 2)
    if K.get('tail'):                                                                          # hair tied back in a tail
        bm = bmesh.new(); rows = []; a0 = np.array([0, eye[1] + .012 * hs, c0[2] + R[2] - .004]); rings = 22
        for i in range(rings + 1):
            t = i / rings; ctr = a0 + np.array([.012 * math.sin(t * 4), -.21 * t ** 1.25 + .02 * math.sin(t * math.pi), .042 * math.sin(min(1, t * 1.7) * math.pi / 2) + .012 * t]); rad = (.017 + .017 * math.sin(min(1, t * 1.35) * math.pi)) * (1 - max(0, t - .6) / .4 * .85); row = []
            for a in range(40): th = a / 40 * math.tau; rr = rad * (1 + .13 * noise(np.array([[math.cos(th) * 3, math.sin(th) * 3, t * 1.3]]), 2.2, 77)[0]); row.append(bm.verts.new((ctr[0] + math.cos(th) * rr, ctr[1] - math.sin(th) * rr * .25, ctr[2] + math.sin(th) * rr)))
            rows.append(row)
        for i in range(rings):
            for a in range(40): bm.faces.new((rows[i][a], rows[i][(a + 1) % 40], rows[i + 1][(a + 1) % 40], rows[i + 1][a]))
        bm.faces.new(rows[0]); bm.faces.new(rows[-1]); finish(add(bm, S['haircol'], key='tail', strands=True, spec=.2, tris=420)); box((.036, .02, .03), a0 + np.array([0, .004, .012]), blk, .008)
    if K.get('hood'):                                                                          # a hood thrown back: a thick roll of cloth round the neck that hangs down between the shoulders
        bm = bmesh.new(); rows = []; nk = J['neck']; seg = 44
        for i in range(12):
            a = i / 12 * math.tau; row = []
            for k in range(seg):
                th = k / (seg - 1) * (math.tau - 1.0) + .5; bk = .5 - .5 * math.cos(th); rr = .026 + .034 * bk ** 2; mid = .088 + .045 * bk; hang = .085 * bk ** 3
                row.append(bm.verts.new((nk[0] + math.sin(th) * (mid + rr * math.cos(a)) * 1.12, nk[1] + .012 - hang + rr * math.sin(a) * (1 + .5 * bk) + .006 * math.sin(th * 7 + a), nk[2] + .012 - math.cos(th) * (mid + rr * math.cos(a)))))
            rows.append(row)
        for i in range(12):
            for k in range(seg - 1): bm.faces.new((rows[i][k], rows[i][k + 1], rows[(i + 1) % 12][k + 1], rows[(i + 1) % 12][k]))
        for k in (0, seg - 1): bm.faces.new([rows[i][k] for i in range(12)])
        o = add(bm, K['hood'], key='hood', cloth=True, tris=520); finish(o, 2)
        for d in (-1, 1): bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=.0032, radius2=.0032, depth=.15, matrix=Matrix.Translation((d * .042, nk[1] - .085, nk[2] - .125)) @ Matrix.Rotation(math.pi / 2 + .12, 4, 'X')); finish(add(bm, (.5, .48, .44), tris=40), 2)
    if K.get('board'):                                                                         # his skateboard, strapped across his back
        ch = J['chest']; zb = v[(np.abs(v[:, 0]) < .08) & (np.abs(v[:, 1] - ch[1]) < .12), 2].max() + .062; M = Matrix.Translation((0, ch[1] - .06, zb)) @ Matrix.Rotation(.42, 4, 'Z') @ Matrix.Rotation(-.10, 4, 'X'); L_, Wd = .40, .104
        def plate(off, col, key, **g):
            bm = bmesh.new(); rows = []
            for i in range(29):
                t = i / 28 * 2 - 1; w_ = Wd * (1 - max(0, (abs(t) - .74) / .26) ** 2.4) ** .5 if abs(t) < 1 else .002; kick = .055 * max(0, abs(t) - .70) ** 1.5 / .30 ** 1.5
                rows.append([bm.verts.new((max(w_, .004) * x, t * L_, off - kick * 1.0 + .010 * x * x)) for x in np.linspace(-1, 1, 9)])
            for i in range(28):
                for k in range(8): bm.faces.new((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]))
            bmesh.ops.transform(bm, matrix=M, verts=bm.verts); o = add(bm, col, key=key, **g); mod(o, 'SOLIDIFY', thickness=.006, offset=0); finish(o, 2)
        plate(0, (.030, .030, .032), 'grip', tris=420); plate(.0075, (.36, .045, .055), 'deck', spec=.35, tris=420)
        for t in (-1, 1):
            q = M @ Matrix.Translation((0, t * .235, .030)); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=q @ Matrix.Diagonal((.052, .055, .032, 1))); finish(add(bm, (.42, .42, .44), .004, spec=.8, tris=80), 2)
            bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=.0055, radius2=.0055, depth=.19, matrix=q @ Matrix.Translation((0, 0, .018)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')); finish(add(bm, (.42, .42, .44), spec=.8, tris=60), 2)
            for s in (-1, 1): bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=26, radius1=.027, radius2=.027, depth=.034, matrix=q @ Matrix.Translation((s * .084, 0, .018)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')); finish(add(bm, (.66, .62, .50), .005, spec=.4, tris=150), 2)
        f_ = v[(np.abs(v[:, 0]) < .1) & (np.abs(v[:, 1] - ch[1]) < .1), 2].min(); st = bmesh.new(); rows = []
        for i in range(25): t = i / 24; x = -.17 + .34 * t; yy = ch[1] + .14 - .30 * t; w2 = v[(np.abs(v[:, 0] - x) < .03) & (np.abs(v[:, 1] - yy) < .04) & (W[:, 5:11].sum(1) < .4)]; z = (w2[:, 2].min() if len(w2) else f_) - .030; rows.append([st.verts.new((x + e * .012, yy + e * .014, z)) for e in (-1, 1)])
        for i in range(24): st.faces.new((rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]))
        o = add(st, (.05, .045, .045), key='strapb', tris=90); mod(o, 'SMOOTH', factor=.5, iterations=6); mod(o, 'SOLIDIFY', thickness=.005, offset=0); finish(o, 2)
    if K.get('collar'):                                                                        # a coat collar turned up round the neck, open at the front
        bm = bmesh.new(); nk = J['neck']; rows = []
        for i in range(8):
            t = i / 7; row = []
            for k in range(48): th = k / 47 * (math.tau - 1.25) + .625; bk = .5 - .5 * math.cos(th); rr = .082 + .050 * t + .010 * bk + .006 * math.sin(th * 5 + 1); row.append(bm.verts.new((nk[0] + math.sin(th) * rr * 1.15, nk[1] - .035 + t * (.115 + .035 * bk) + .008 * math.sin(th * 3), nk[2] + .018 - math.cos(th) * rr)))
            rows.append(row)
        for i in range(7):
            for k in range(47): bm.faces.new((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]))
        o = add(bm, K['collar'], key='collar', cloth=True, spec=.15, tris=620); mod(o, 'SOLIDIFY', thickness=.009, offset=0); finish(o, 2)
    if K.get('shades'):
        fz = min(v[hw & (np.abs(v[:, 0]) < .012) & (np.abs(v[:, 1] - eye[1]) < .012), 2].min(), eye[2] - .012 * hs)
        for d in (-1, 1): box((.054 * hs, .036 * hs, .006), (d * .031 * hs, eye[1] - .002, eye[2] - .024 * hs), (.018, .018, .022), .003, Matrix.Rotation(-d * .2, 4, 'Y'), spec=1.0); box((.004, .007, .095 * hs), (d * .0735 * hs, eye[1] + .008 * hs, eye[2] + .03 * hs), blk, .001, spec=.3)
        box((.018, .006, .005), (0, eye[1] + .007 * hs, fz - .003), blk, .002, spec=.3)
    if K.get('headset'):
        for d in (-1, 1): box((.026, .068, .058), (d * (R[0] + .013), eye[1] - .008 * hs, c0[2] + .0), blk, .012, spec=.3)
        box((.006, .006, .075), (-(R[0] + .012) * .9, eye[1] - .05 * hs, c0[2] - .055), blk, .002, Matrix.Rotation(.5, 4, 'X'), spec=.3)

def suit_paint(p, c, tint, emit, disp, J, sst):
    """Jacket front: white shirt in the V, team-coloured tie, lapels, buttons."""
    f = p[:, 2] < J['chest'][2]; y0, y1 = J['chest'][1] - .1, J['neck'][1] + .02; t = np.clip((p[:, 1] - y0) / (y1 - y0), 0, 1); ax = np.abs(p[:, 0]); wv = .004 + .046 * t ** 1.2; on = f * (p[:, 1] > y0)
    v = on * (ax < wv); c = np.where(v[:, None], .78, c); tint = np.where(v, 0, tint); disp -= .004 * v; tie = v * (ax < .011 + .012 * (1 - t)); c = np.where(tie[:, None], .9, c); disp += .004 * tie
    lap = on * (ax > wv) * (ax < wv + .034 * np.sin(np.clip(t, .05, 1) * 2.6)); c = np.where(lap[:, None], c * 1.35, c); disp += .003 * lap; line = f * (p[:, 1] <= y0) * (np.abs(p[:, 0] - .006) < .0022); c = np.where(line[:, None], c * .4, c)
    b = f * (np.hypot(p[:, 0] + .008, ((p[:, 1] - y0 + .03 + .1) % .1) - .05) < .007) * (p[:, 1] < y0 + .01) * (p[:, 1] > y0 - .22); c = np.where(b[:, None], .03, c); disp += .003 * b
    return c, tint, disp, tie
