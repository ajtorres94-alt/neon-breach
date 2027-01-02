"""The guns -> client/models/guns.bin + guns.json.   python3 art/guns.py [name ...] (names given: only those are rebuilt, the rest is kept)
Weapon space, metres: +x right, +y up, -z muzzle, origin at the trigger hand. Each gun has a body, a 'mov' part (slide / bolt / cylinder, kicks back when firing) and a 'mag' part (reload.js carries it about).
Vertex as in car.py; class: 0 blued steel, 1 polymer, 2 wood, 3 olive polymer, 4 bare steel, 5 brass, 6 lens, 7 lit dot, 8 accent. shade = colour x baked shadow, brightened along worn edges."""
import json, math, os, sys
import numpy as np, bpy, bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car
from car import cyl, box
from infected import clear, active, mod, co, nor, setco, noise, fbm, sst, lerp, C, OUT
ST, PO, WO, OL, BR, BS, LE, GL, AC = range(9)
COL = {ST: (.205, .212, .228), PO: (.19, .19, .20), WO: (1, .92, .82), OL: (.24, .29, .20), BR: (.50, .51, .53), BS: (.46, .33, .13), LE: (.025, .055, .085), GL: (1, .15, .1), AC: (.30, .30, .30)}
# each gun's own finish, after the real thing it is modelled on: black service pistol, stainless magnum, nickel hand cannon, wood-and-orange rifle, sand-coloured carbine...
PAL = {
    'pistol': {ST: (.085, .088, .098), PO: (.075, .076, .080)},
    'revolver': {ST: (.70, .71, .735), BR: (.74, .75, .77), WO: (.52, .30, .21)},
    'deagle': {ST: (.69, .68, .655), BR: (.74, .73, .70), PO: (.055, .055, .06)},
    'smg': {ST: (.15, .165, .16), PO: (.085, .085, .09)},
    'mp5': {ST: (.105, .108, .12), PO: (.07, .07, .076)},
    'p90': {ST: (.12, .122, .13), PO: (.085, .088, .085)},
    'rifle': {ST: (.11, .115, .135), WO: (1.0, .60, .40)},
    'm4': {ST: (.10, .102, .112), PO: (.56, .455, .315)},
    'aug': {ST: (.10, .103, .11), OL: (.27, .33, .19)},
    'shotgun': {ST: (.095, .096, .10), PO: (.075, .075, .08)},
    'mossberg': {ST: (.105, .115, .15), WO: (.66, .46, .34)},
    'spas': {ST: (.27, .275, .275), PO: (.07, .07, .074)},
    'sniper': {ST: (.10, .10, .11), OL: (.25, .31, .17)},
}
parts = []; GRP = ['']
def add(bm, cls, col=None, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); m = bpy.data.meshes.new('p'); bm.to_mesh(m); bm.free(); o = bpy.data.objects.new('p', m); bpy.context.collection.objects.link(o); m.shade_smooth(); o['cls'], o['col'], o['grp'] = cls, col or COL[cls], GRP[0]; parts.append(o); return o
def rounded(pts, seg=5):
    out = []; n = len(pts)
    for i, p in enumerate(pts):
        if len(p) < 3 or not p[2]: out.append(p[:2]); continue
        a, b, c = np.array(pts[i - 1][:2]), np.array(p[:2]), np.array(pts[(i + 1) % n][:2]); u, v = a - b, c - b; lu, lv = np.linalg.norm(u), np.linalg.norm(v); u, v = u / lu, v / lv; ang = math.acos(np.clip(u @ v, -1, 1)); d = min(p[2] / math.tan(ang / 2), lu * .49, lv * .49); r = d * math.tan(ang / 2); m = b + (u + v) / np.linalg.norm(u + v) * r / math.sin(ang / 2); s, e = b + u * d - m, b + v * d - m; t0 = math.atan2(s[1], s[0]); dt = (math.atan2(e[1], e[0]) - t0 + math.pi) % (2 * math.pi) - math.pi
        out += [tuple(m + r * np.array([math.cos(t0 + dt * k / seg), math.sin(t0 + dt * k / seg)])) for k in range(seg + 1)]
    return out
def poly(pts, w, x=0):
    pts = rounded(pts); bm = bmesh.new(); A, B = [[bm.verts.new((x + s * w / 2, y, z)) for z, y in pts] for s in (-1, 1)]; n = len(pts); bm.faces.new(A); bm.faces.new(B[::-1])
    for i in range(n): bm.faces.new((A[i], B[i], B[(i + 1) % n], A[(i + 1) % n]))
    return bm
def P(cls, pts, w, r=.0016, x=0, seg=3, col=None):
    """Side profile [(z, y, corner radius)...] extruded to width w, edges rounded by r."""
    o = add(poly(pts, w, x), cls, col)
    if r: mod(o, 'BEVEL', width=min(r, w * .45), segments=seg, limit_method='ANGLE', angle_limit=math.radians(35))
    return o
def PZ(cls, xy, z0, z1, r=.002, seg=3):
    """Cross-section [(x, y)...] pushed along z."""
    bm = bmesh.new(); A, B = [[bm.verts.new((x, y, z)) for x, y in xy] for z in (z0, z1)]; n = len(xy); bm.faces.new(A); bm.faces.new(B[::-1])
    for i in range(n): bm.faces.new((A[i], B[i], B[(i + 1) % n], A[(i + 1) % n]))
    o = add(bm, cls); mod(o, 'BEVEL', width=r, segments=seg, limit_method='ANGLE', angle_limit=math.radians(25)); return o
def R(cls, z0, z1, y0, y1, w, r=.0016, x=0, seg=3, col=None): return P(cls, [(z0, y0), (z1, y0), (z1, y1), (z0, y1)], w, r, x, seg, col)
def Z(cls, st, y=0, x=0, seg=44, col=None):
    """Turned part along z: stations (z, radius); ends are capped."""
    bm = bmesh.new(); rings = [[bm.verts.new((x + max(r, 1e-5) * math.cos(a / seg * math.tau), y + max(r, 1e-5) * math.sin(a / seg * math.tau), z)) for a in range(seg)] for z, r in st]
    for a, b in zip(rings, rings[1:]):
        for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1]); return add(bm, cls, col)
def barrel(cls, z0, z1, r, bore, y, x=0, seg=44, extra=()): return Z(cls, [(z0, r), *extra, (z1 + .0012, r), (z1, r - .0012), (z1, bore + .0006), (z1 + .001, bore), (z1 + .03, bore * .98)], y, x, seg)
def L(cls, st, seg=48, col=None):
    """Loft through superellipse stations (x, y, z, half-width, half-height, exponent, pitch)."""
    bm = bmesh.new(); rings = []
    for s in st:
        x, y, z, a, b, n = s[:6]; t = s[6] if len(s) > 6 else 0; ring = []
        for i in range(seg):
            q = (i + .5) / seg * math.tau; c, d = math.cos(q), math.sin(q); u, v = a * math.copysign(abs(c) ** (2 / n), c), b * math.copysign(abs(d) ** (2 / n), d); ring.append(bm.verts.new((x + u, y + v * math.cos(t), z + v * math.sin(t))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1]); return add(bm, cls, col)
def V(cls, top, bot, hw, hd, n=2.6, k=9, swell=0, flare=1.0, col=None, cap=.004):
    """Upright loft (grips, magazines) from top (y, z) to bot (y, z); sections stay level."""
    bm = bmesh.new(); rings = []; seg = 36; ts = [0] + list(np.linspace(.02, .98, k)) + [1]
    for t in ts:
        e = 1 - (.12 if t in (0, 1) else 0); a = hw * (1 + swell * math.sin(t * math.pi)) * lerp(1., flare, t) * e; b = hd * (1 + swell * .7 * math.sin(t * math.pi)) * lerp(1., flare, t) * e; y, z = top[0] + (bot[0] - top[0]) * t, top[1] + (bot[1] - top[1]) * t
        rings.append([bm.verts.new((a * math.copysign(abs(math.cos(q)) ** (2 / n), math.cos(q)), y, z + b * math.copysign(abs(math.sin(q)) ** (2 / n), math.sin(q)))) for q in ((i + .5) / seg * math.tau for i in range(seg))])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1]); return add(bm, cls, col)
def X(cls, z, y, r=.0022, w=.034, x=0, slot=True, col=None):
    """Cross pin or screw through the receiver, flush with both sides."""
    o = add(cyl(r, w, (x, y, z), 'X', 28), cls, col); mod(o, 'BEVEL', width=r * .22, segments=1, limit_method='ANGLE')
    if slot: K(o, [box((.0016, r * .42, r * 3), (x + s * w / 2, y, z), Matrix.Rotation(.7, 4, 'X')) for s in (-1, 1)])
    return o
def K(o, bms):
    """Cut shapes out of a part. If the exact solver chokes on it, cut one shape at a time and skip any that would destroy the part."""
    keep = o.data.copy(); size = len(keep.polygons); lo = lambda m: np.ptp(np.array([v.co[:] for v in m.vertices]), axis=0) if len(m.vertices) else np.zeros(3); want = lo(keep)
    def go(bs, solver):
        bm = bmesh.new()
        for b in bs: m = bpy.data.meshes.new('t'); b.to_mesh(m); bm.from_mesh(m); bpy.data.meshes.remove(m)
        c = add(bm, 0); parts.pop(); mod(o, 'BOOLEAN', object=c, operation='DIFFERENCE', solver=solver); bpy.data.objects.remove(c); return len(o.data.polygons) and np.all(lo(o.data) > want * .8)
    if not go(bms, 'EXACT'):
        o.data = keep.copy(); lost = 0
        for b in bms:
            before = o.data.copy()
            if not go([b], 'EXACT'):
                o.data = before.copy()
                if not go([b], 'FLOAT'): o.data = before; lost += 1
        print('  ~ part', len(parts) - 1, 'cut one by one, skipped', lost, 'of', len(bms))
    for b in bms: b.free()
def Kp(pts, w, x=0): return poly(pts, w, x)
def serr(o, z0, n, step, y0, y1, hw, depth=.0011, lean=.0):
    """Slanted grasping grooves on both sides."""
    K(o, [box((depth * 2, abs(y1 - y0) * 1.0, step * .5), (s * hw, (y0 + y1) / 2, z0 - i * step), Matrix.Rotation(lean, 4, 'X')) for s in (-1, 1) for i in range(n)])
def rail(z0, z1, y, w=.021, cls=ST, col=None):
    o = R(cls, z0, z1, y - .001, y + .0065, w, .0011, seg=1, col=col); n = int(abs(z1 - z0) / .010); K(o, [box((w * 1.2, .0032 * 2, .0052), (0, y + .0065, max(z0, z1) - .006 - i * .010)) for i in range(n)]); K(o, [box((.004, .0024, 2), (s * w / 2, y + .0012, 0), Matrix.Rotation(s * .7, 4, 'Z')) for s in (-1, 1)]); return o
def guard(z0, z1, y0, y1, t=.0028, w=.009, cls=ST, rad=.011):
    """Trigger guard: a bent strip open at the top."""
    P(cls, [(z0, y1), (z0, y0, rad), (z1, y0, rad), (z1, y1), (z1 + t, y1), (z1 + t, y0 + t, rad - t), (z0 - t, y0 + t, rad - t), (z0 - t, y1)], w, .0009)
def trigger(z, y, h=.021, cls=ST, w=.0062): P(cls, [(z + .004, y), (z + .0036, y - h * .4, .012), (z - .0015, y - h, .0012), (z - .0045, y - h * .96, .0012), (z - .0008, y - h * .4, .012), (z - .003, y)], w, .0010)
def grip(cls, g, hw=.0150, hd=.0205, y0=-.004, y1=-.116, n=2.7, flare=1.03, ribs=True, col=None):
    z = lambda y: g + .012 - (y + .062) * math.tan(.38); o = V(cls, (y0, z(y0)), (y1, z(y1)), hw, hd, n, 12, .04, flare, col); p = co(o); t = (y0 - p[:, 1]) / (y0 - y1); zc = np.array([z(a) for a in p[:, 1]]); f = p[:, 2] < zc - hd * .4; p[f, 2] += .0011 * np.cos(t[f] * math.pi * 6.2) * sst(.1, .25, t[f]); b = p[:, 2] > zc + hd * .3; p[b, 2] += .0026 * np.exp(-((t[b] - .33) / .22) ** 2); setco(o, p); mod(o, 'SUBSURF', levels=1)
    if ribs:
        q = [box((.0016 * 2, .0016, hd * 1.15), (s * hw * 1.045, y, z(y) + .001), Matrix.Rotation(0, 4, 'X')) for s in (-1, 1) for y in np.linspace(y0 - .034, y1 + .016, 15)]; K(o, q)
    return o
def rearsight(z, y, tip, w=.0205, cls=ST, dots=True):
    o = P(cls, [(z + .007, y - .002), (z - .008, y - .002), (z - .004, tip), (z + .006, tip)], w, .0007); K(o, [box((.0040, .0058, .04), (0, tip, z))])
    if dots: [add(cyl(.0011, .0006, (s * .0056, tip - .0024, z + .0063), 'Z', 12), BR, (.95, .95, .9)) for s in (-1, 1)]
def frontsight(z, y, tip, w=.0032, cls=ST, dot=True):
    P(cls, [(z + .007, y - .002), (z - .008, y - .002), (z - .003, tip), (z + .0025, tip)], w, .0005)
    if dot: add(cyl(.0011, .0006, (0, tip - .0022, z + .0030), 'Z', 12), BR, (.95, .95, .9))
def aperture(z, y, tip, cls=ST):
    """Rear aperture sight on a base: ring you look through, wings either side."""
    R(cls, z - .012, z + .010, y - .001, tip - .009, .020, .001); o = Z(cls, [(z + .003, .0085), (z - .003, .0085)], tip); K(o, [cyl(.0046, .05, (0, tip, z), 'Z', 24)]); [R(cls, z - .008, z + .006, y, tip + .006, .0026, .0007, s * .0112) for s in (-1, 1)]
def hooded(z, y, tip, cls=ST):
    R(cls, z - .008, z + .008, y - .002, tip - .010, .016, .001); o = Z(cls, [(z + .008, .0125), (z - .008, .0125)], tip - .001); K(o, [cyl(.0108, .05, (0, tip - .001, z), 'Z', 28)]); R(cls, z - .0015, z + .0015, tip - .012, tip, .0022, .0004)
def dotsight(z, y, tip, cls=ST):
    """Tube red-dot on a rail clamp; you aim through the open tube."""
    R(cls, z - .022, z + .022, y - .001, tip - .012, .022, .0015); X(BR, z - .012, y + .004, .0045, .030); X(BR, z + .012, y + .004, .0045, .030); o = Z(cls, [(z + .036, .0165), (z + .034, .0178), (z + .024, .0178), (z + .022, .0158), (z - .020, .0158), (z - .022, .0185), (z - .038, .0185), (z - .040, .0172)], tip, seg=56); K(o, [cyl(.0142, .2, (0, tip, z), 'Z', 40)])
    k = add(cyl(.0075, .010, (0, tip + .019, z), 'Y', 24), cls); K(k, [box((.0012, .004, .0014), (.0072 * math.cos(a), tip + .0225, z + .0072 * math.sin(a))) for a in np.linspace(0, 6.28, 14)[:-1]]); add(cyl(.0065, .010, (.0185, tip, z), 'X', 24), cls); add(cyl(.0009, .0004, (0, tip, z - .030), 'Z', 12), GL)
def boxmag(z, y0, y1, w, d, lean=0, curve=0, cls=ST, base=PO, ribs=2, rounds=True, window=False, col=None):
    """Box magazine: feed lips and a round at the top, pressed ribs, floor plate. lean = z shift at the bottom, curve = extra bow."""
    GRP[0] = 'mag'; n = 14; f = lambda t: z + lean * t + curve * t * t; F, B = [], []
    for i in range(n + 1): t = i / n; y = y0 + (y1 - y0) * t; F.append((f(t) - d / 2, y)); B.append((f(t) + d / 2, y))
    o = P(cls, F + B[::-1], w, .0022, seg=3, col=col); K(o, [box((.0009 * 2, abs(y1 - y0) * .7 / n * 1.6, .0028), (s * w / 2, y0 + (y1 - y0) * t, f(t) + q), Matrix.Rotation(-math.atan2(lean + 2 * curve * t, abs(y1 - y0)), 4, 'X')) for s in (-1, 1) for q in np.linspace(-d * .24, d * .24, ribs) for t in np.linspace(.22, .9, 9)]) if ribs else None
    R(base, f(1) - d / 2 - .003, f(1) + d / 2 + .003, y1 - .007, y1 + .0015, w + .004, .0018)
    if rounds: Z(BS, [(f(0) + d * .36, .0045), (f(0) - d * .12, .0045), (f(0) - d * .2, .0036), (f(0) - d * .42, .0012)], y0 + .0025, seg=16)
    GRP[0] = ''
def arcmag(z, y, w, d, length, lean, bend, cls=ST, base=ST, col=None):
    """Magazine of a rifle with tapered rounds: it follows a real arc, and every section stands square to it. lean: how far it already points forward at the top, bend: how much more by the floor plate (radians)."""
    GRP[0] = 'mag'; n = 22; S, zc, yc = [], z, y
    for i in range(n + 1): a = lean + bend * (i / n) ** .85; S.append((zc, yc, a)); zc -= math.sin(a) * length / n; yc -= math.cos(a) * length / n
    at = lambda i, q: (S[i][0] + q * math.cos(S[i][2]), S[i][1] - q * math.sin(S[i][2])); k = lambda i: d / 2 * (1 + .05 * i / n)
    o = P(cls, [at(i, -k(i)) for i in range(n + 1)] + [at(i, k(i)) for i in range(n, -1, -1)], w, .0024, seg=3, col=col)
    for q, hw in ((-d * .30, .0026), (-d * .06, .0026), (d * .20, .0034)):                                      # the long ribs pressed into both sides
        [P(cls, [at(i, q - hw) for i in range(5, n - 1)] + [at(i, q + hw) for i in range(n - 2, 4, -1)], .0028, .0011, s * (w / 2 + .0001), 2, col) for s in (-1, 1)]
    P(cls, [at(i, k(i) - .001) for i in range(4, n)] + [at(i, k(i) + .0034) for i in range(n - 1, 3, -1)], .0060, .0010, 0, 2, col); a = S[-1][2]; e = lambda q, t: (S[-1][0] + q * math.cos(a) - t * math.sin(a), S[-1][1] - q * math.sin(a) - t * math.cos(a)); h = k(n) + .0030
    P(base, [e(-h, -.005), e(-h, .0035), e(h, .0035), e(h, -.005)], w + .0036, .0016, col=col); Z(BS, [(z + d * .30, .0045), (z - d * .16, .0045), (z - d * .24, .0036), (z - d * .42, .0012)], y + .0035, seg=16); GRP[0] = ''
def mark(z, y, w, hw, n=7):
    """Rolled markings on the left side: a row of little stamped strokes."""
    q = np.random.default_rng(int(abs(z) * 1e4)); return [box((.0007 * 2, .0030 * q.uniform(.5, 1), w / n * .55), (-hw, y + q.uniform(-.0006, .0006), z - w / 2 + w * (i + .5) / n)) for i in range(n)]

def word(txt, z, y, x, size=.0052, cls=ST, col=(.33, .33, .32), up=.00022):
    """Markings on the left side, read from muzzle to butt: letters standing a fifth of a millimetre proud, the paint left in them."""
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = txt; cu.size = size; cu.extrude = up; cu.resolution_u = 1; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.space_character = 1.12; t = bpy.data.objects.new('t', cu); bpy.context.collection.objects.link(t); bpy.context.view_layer.update()
    m = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t); bm = bmesh.new(); bm.from_mesh(m); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bm.transform(Matrix(((0, 0, -1, x), (0, 1, 0, y), (1, 0, 0, z), (0, 0, 0, 1)))); o = add(bm, cls, col); o['keep'] = 1; return o
def groove(o, w, z0, z1, y, d=.0007, h=.0011): K(o, [box((d * 2, h, abs(z1 - z0)), (s * w / 2, y, (z0 + z1) / 2)) for s in (-1, 1)])
def across(o, w, z, y0, y1, d=.0007, h=.0011): K(o, [box((d * 2, abs(y1 - y0), h), (s * w / 2, (y0 + y1) / 2, z)) for s in (-1, 1)])
def panel(o, w, z0, z1, y0, y1, d=.0011): K(o, [box((d * 2, abs(y1 - y0), abs(z1 - z0)), (s * w / 2, (y0 + y1) / 2, (z0 + z1) / 2)) for s in (-1, 1)])
def capscrew(z, y, x=0, r=.0026, cls=ST):
    """A small screw in the top, a hex in its head."""
    o = add(cyl(r, .0016, (x, y, z), 'Y', 18), cls); mod(o, 'BEVEL', width=.0003, segments=1, limit_method='ANGLE'); K(o, [cyl(r * .5, .002, (x, y + .0009, z), 'Y', 6)])
def detail(name):
    """What a machinist and a stamping press leave on a receiver. parts[0] is the receiver (or the slide)."""
    r = parts[0] if parts else None
    if name in ('mossberg', 'shotgun', 'spas'):
        z0, z1, w, top, port = dict(mossberg=(.092, -.152, .0365, .050, -.055), shotgun=(.066, -.180, .0390, .052, -.085), spas=(.106, -.190, .0410, .058, -.075))[name]
        K(r, [box((.0009, .0016, z0 - z1 - .050), (x, top, (z0 + z1) / 2 - .010)) for x in np.linspace(-.0062, .0062, 7)]); panel(r, w, z0 - .030, z1 + .016, .006, .0300); groove(r, w, z0 - .012, z1 + .006, .0355); across(r, w, z1 + .010, -.012, .034)
        if name != 'shotgun': [capscrew(z, top + .0002, 0) for z in np.linspace(z0 - .040, z1 + .030, 4)]
        word(dict(mossberg='RANGER 500', shotgun='BREACHER AUTO', spas='S-12 COMBAT')[name], port + .030, .0215, -w / 2 + .0009, .0074); word('12 GA  2 3/4 & 3 IN', port + .030, .0120, -w / 2 + .0009, .0040); add(cyl(.0036, w + .0016, (0, -.004, port + .085), 'X', 22), BR)
    elif name == 'mp5':
        for s in (-1, 1): P(ST, [(.030, .0395), (-.085, .0395), (-.085, .0445, .002), (.030, .0445, .002)], .0022, .0009, s * .0196); P(ST, [(-.155, .0200), (-.215, .0200), (-.215, .0245, .002), (-.155, .0245, .002)], .0022, .0009, s * .0200)
        K(r, [box((.0012, .0014, .26), (0, .0522, -.09))]); across(r, .0400, .040, .008, .046); across(r, .0400, -.222, .006, .046); [R(ST, z, z + .011, .0505, .0540, .013, .0010) for z in (-.010, -.125)]; word('MK-5  CAL. 9 MM', -.045, .0300, -.0200, .0058); word('KAL. 9x19  084417', -.045, .0225, -.0200, .0036)
    elif name == 'smg':
        [across(r, .0420, z, .024, .046, .0009, .0022) for z in (-.165, -.180, -.195, -.210, -.225)]; K(r, [box((.030, .0010, .0016), (0, .0520, z)) for z in (.008, -.250)]); groove(r, .0420, .016, -.268, .0480); word('VX  9 MM', -.055, .0380, -.0210, .0078); word('SAFE   SEMI   AUTO', -.040, .0250, -.0210, .0036); [X(BR, z, y, .0026, .0430) for z, y in ((.008, .006), (-.150, .004))]
    elif name == 'rifle':
        K(r, [box((.0016 * 2, .0110, .046), (s * .01725, .0125, -.168)) for s in (-1, 1)]); groove(r, .0345, .070, -.205, .0235); word('K-47   7.62x39', -.030, .0165, -.01725, .0056); word('1974   3 06 21', -.095, .0165, -.01725, .0046); add(cyl(.0052, .0060, (0, .0420, .0800), 'Z', 20), BR); K(parts[-1], [box((.02, .0012, .0012), (0, .042, .0832))])
    elif name == 'm4':
        across(r, .0330, -.020, .014, .056); across(r, .0330, -.176, .014, .056); groove(r, .0330, .046, -.190, .0150, .0005, .0008); word('CR-4', -.085, .0330, -.0165, .0080); word('CAL. 5.56 MM', -.085, .0240, -.0165, .0044); word('SAFE  SEMI  AUTO', -.022, -.0095, -.0145, .0026); [capscrew(z, .0600, .0118, .0015) for z in (.030, -.150)]
    elif name == 'aug':
        word('A3  5.56x45', .070, .0330, -.0230, .0066, OL, (.10, .12, .07)); word('SERIES 2', .070, .0240, -.0230, .0040, OL, (.10, .12, .07)); groove(r, .0460, .235, .125, .0420, .0009, .0016); [X(ST, z, y, .0032, .0468) for z, y in ((.045, .010), (.205, .036))]
    elif name == 'sniper':
        word('LR-308', .190, -.0300, -.0220, .0090, OL, (.09, .11, .06)); [X(ST, z, y, .0036, .0446) for z, y in ((.040, -.004), (-.150, -.006), (.300, -.060))]; word('.308 WIN', -.250, .0320, -.0139, .0040)
    elif name in ('pistol', 'golden'):
        w = .0262; groove(r, w, -.060, -.150, .0215, .0005, .0008); K(r, [box((.0150, .0008, .0016), (0, .0395, .0300)), box((.0150, .0008, .0016), (0, .0195, .0300)), box((.0008, .0200, .0016), (.0075, .0295, .0300)), box((.0008, .0200, .0016), (-.0075, .0295, .0300)), cyl(.0024, .004, (0, .0295, .0300), 'Z', 20)]); GRP[0] = 'mov'; word('PP9', -.100, .0350, -w / 2, .0072, BR if name == 'golden' else ST); word('9x19  TYPE C', -.100, .0270, -w / 2, .0036, BR if name == 'golden' else ST); GRP[0] = ''
    elif name == 'deagle': GRP[0] = 'mov' if r['grp'] == 'mov' else ''; x = co(r)[:, 0].min(); word('DE-7  .50', -.110, .0330, x, .0076, BR, (.16, .16, .16)); GRP[0] = ''
    elif name == 'p90': x = co(r)[:, 0].min(); word('PD-90', .040, .0200, x + .0002, .0070, PO, (.30, .30, .30))
# ================================================================== the guns
def pistol(d=0, gold=False):
    s, f = (BR, BR) if gold else (ST, PO); GRP[0] = 'mov'; o = P(s, [(.030, .0145), (-.212, .0145), (-.214, .018, .004), (-.214, .038, .005), (-.206, .0445, .003), (.030, .0445, .002)], .0262, .0026, seg=3); serr(o, .020, 7, .0056, .016, .043, .0131, .0010, .22); serr(o, -.172, 5, .0056, .018, .041, .0131, .0010, .22)
    K(o, [box((.020, .016, .036), (.008, .040, -.098)), cyl(.0074, .06, (0, .0295, -.21), 'Z', 28), box((.008, .010, .16), (0, .012, -.12))]); K(o, mark(-.075, .030, .035, .0131)); rearsight(.012, .0445, .0535, cls=ST if not gold else ST); frontsight(-.200, .0445, .0535); P(s, [(-.108, .043), (-.070, .043), (-.070, .0455), (-.108, .0455)], .0085, .0006, .0045); GRP[0] = ''
    barrel(BR, -.06, -.2205, .0070, .0047, .0295); Z(BR, [(-.06, .0098), (-.112, .0098)], .031); Z(ST, [(-.05, .0040), (-.213, .0040), (-.2145, .003)], .0175)
    o = P(f, [(.034, .0140), (.034, .004, .004), (.018, -.012, .004), (-.050, -.0125, .003), (-.058, -.006, .003), (-.190, -.006, .003), (-.196, .0140)], .0272, .0030, seg=3); K(o, [box((.05, .0038, .0055), (0, -.006, z)) for z in (-.150, -.163, -.176)] + [box((.003, .004, .06), (q * .0136, -.0005, -.165)) for q in (-1, 1)]); P(f, [(.026, .013), (.047, .010, .004), (.043, .002, .004), (.026, -.006)], .020, .003, seg=3)      # frame, dust cover rail, beavertail
    guard(-.018, -.086, -.0335, -.008, .0032, .0095, f); trigger(-.047, -.010, .021, f if not gold else ST); R(ST, -.052, -.020, .009, .0125, .0035, .0006, -.0150); R(ST, -.092, -.078, .006, .012, .0036, .0006, -.0148); X(ST, -.030, -.028, .0040, .0292, slot=False); X(BR, -.040, .003, .0018, .0276); X(BR, .012, .004, .0018, .0276); X(BR, -.075, .001, .0016, .0276)
    grip(f, 0, .0146, .0215, -.002, -.112); boxmag(.012 + (.062 - .010) * -.4, -.010, -.119, .0215, .030, .0436, cls=ST, base=f, ribs=0); return dict(foreY=0, ads=[.0528, .012], travel=.032)
def golden(): return pistol(gold=True)
def deagle():
    GRP[0] = 'mov'; WD = [(-.0158, .016), (.0158, .016), (.0158, .038), (.0092, .058), (-.0092, .058), (-.0158, .038)]; o = PZ(ST, WD, .034, -.176); serr(o, .026, 9, .0052, .018, .054, .0158, .0012, .18); K(o, [box((.022, .021, .046), (.009, .051, -.092))]); K(o, mark(-.13, .036, .05, .0158)); GRP[0] = ''
    o = PZ(ST, [(x * .95, y) for x, y in WD], -.172, -.325); K(o, [cyl(.0066, .1, (0, .0405, -.32), 'Z', 28)] + [box((.004, .005, .11), (s * .0152, .026, -.245)) for s in (-1, 1)]);  R(ST, -.305, -.155, .0570, .0610, .0170, .001); K(parts[-1], [box((.04, .0026 * 2, .0045), (0, .0612, -.170 - i * .0115)) for i in range(12)])
    Z(BR, [(-.060, .012), (-.115, .012)], .0405); P(ST, [(.040, .0155), (.040, .006, .003), (.022, -.012, .004), (-.055, -.0125, .003), (-.064, -.007, .003), (-.300, -.007, .004), (-.310, .0150)], .0320, .0035, seg=3); X(BR, -.060, .005, .0030, .0332); X(BR, .012, .004, .0022, .0326); X(BR, -.150, .004, .0024, .0326)
    rearsight(.018, .058, .0690, .024); frontsight(-.300, .0610, .0690, .0036); guard(-.018, -.096, -.036, -.008, .0036, .012, ST); trigger(-.052, -.010, .022); P(ST, [(.022, .038), (.040, .040, .003), (.050, .056, .003), (.045, .062, .002), (.034, .052, .003), (.022, .050)], .0095, .0015); [P(ST, [(.030, .046), (.006, .050), (.004, .044, .002), (.026, .040, .002)], .0032, .0008, s * .0172) for s in (-1, 1)]; X(ST, -.026, -.024, .0044, .0345, slot=False)
    grip(PO, 0, .0168, .0230, -.002, -.118, 2.8); X(BR, .012, -.055, .0034, .0368); boxmag(-.009, -.010, -.126, .0235, .034, .0464, cls=ST, base=PO, ribs=0); return dict(foreY=0, ads=[.0682, .018], travel=.036)
def revolver():
    o = P(ST, [(.030, .010), (.020, -.012, .004), (-.030, -.014, .003), (-.056, -.010, .003), (-.138, -.010, .004), (-.146, .006, .003), (-.146, .062, .004), (-.010, .064, .006), (.016, .056, .008), (.030, .034, .008)], .0178, .0040, seg=4); K(o, [box((.05, .0485, .066), (0, .0305, -.096))]); K(o, mark(-.030, .010, .03, .0100, 5))
    GRP[0] = 'mov'; c = Z(BR, [(-.0645, .0205), (-.0665, .0222), (-.119, .0222), (-.1265, .0196)], .0305, seg=48); K(c, [cyl(.0062, .026, (.0238 * math.cos(a), .0305 + .0238 * math.sin(a), -.122), 'Z', 20) for a in np.linspace(0, math.tau, 7)[:-1] + .52]); K(c, [cyl(.0050, .2, (.0140 * math.cos(a), .0305 + .0140 * math.sin(a), -.09), 'Z', 18) for a in np.linspace(0, math.tau, 7)[:-1]]); [Z(BS, [(-.0635, .0060), (-.0645, .0062), (-.0660, .0062), (-.0670, .0048), (-.12, .0046)], .0305 + .0140 * math.sin(a), .0140 * math.cos(a), 16) for a in np.linspace(0, math.tau, 7)[:-1]]; GRP[0] = ''
    b = Z(ST, [(-.140, .0122), (-.170, .0112), (-.296, .0100), (-.300, .0108), (-.303, .0100), (-.303, .0052), (-.27, .005)], .0445, seg=56); u = P(ST, [(-.142, .0125, .003), (-.284, .0165, .010), (-.300, .028, .008), (-.300, .040), (-.142, .040)], .0128, .0052, seg=4); K(u, [cyl(.0052, .11, (0, .0235, -.190), 'Z', 20)]); Z(BR, [(-.142, .0032), (-.226, .0032), (-.232, .0040), (-.240, .0036)], .0225); r = R(ST, -.300, -.142, .052, .0640, .0066, .0010); K(r, [box((.03, .0068, .017), (0, .0588, z)) for z in (-.178, -.212, -.246, -.278)]); K(r, [box((.02, .0012, .0012), (0, .0640, -.150 - i * .0042)) for i in range(35)])
    rearsight(-.012, .0625, .0775, .015); P(ST, [(-.300, .063), (-.266, .063), (-.291, .0775, .001), (-.297, .0775)], .0032, .0005); P(GL, [(-.2905, .0768), (-.2790, .0705), (-.2815, .0695), (-.2920, .0755)], .0022, 0, col=(.9, .12, .05))
    P(ST, [(.020, .046), (.030, .062, .003), (.043, .072, .003), (.046, .067, .002), (.036, .054, .004), (.032, .038)], .0088, .0014); R(ST, -.052, -.032, .030, .038, .0050, .0014, -.0120); guard(-.008, -.076, -.040, -.010, .0034, .0105, ST); trigger(-.036, -.012, .024); [X(BR, z, y, .0024, .0208) for z, y in ((-.020, .000), (-.048, -.004), (.004, .020), (-.132, .000))]
    grip(WO, .020, .0140, .0200, .014, -.112, 2.2, 1.22, False); X(BR, .030, -.055, .0045, .0335); return dict(foreY=0, ads=[.0768, -.012], travel=0, spin=[.0305])
def smg():
    o = P(ST, [(.020, -.004), (-.275, -.004), (-.275, .052, .006), (.020, .052, .006)], .0420, .0040, seg=3); K(o, [box((.02, .020, .050), (.020, .036, -.110)), box((.0062, .02, .130), (0, .054, -.125))]); K(o, [box((.0016 * 2, .004, .20), (s * .021, y, -.12)) for s in (-1, 1) for y in (.008, .016)]); K(o, mark(-.03, .034, .05, .021)); GRP[0] = 'mov'; R(BR, -.140, -.085, .024, .046, .034, .002); add(cyl(.0062, .013, (0, .059, -.125), 'Y', 24), ST); add(cyl(.0085, .006, (0, .067, -.125), 'Y', 28), ST); GRP[0] = ''
    Z(ST, [(-.270, .0205), (-.288, .0205), (-.291, .0190)], .030, seg=52); K(parts[-1], [box((.003, .004, .03), (.0205 * math.cos(a), .030 + .0205 * math.sin(a), -.281), Matrix.Rotation(a, 4, 'Z')) for a in np.linspace(0, math.tau, 19)[:-1]]); barrel(ST, -.285, -.370, .0088, .0052, .030)
    o = L(PO, [(0, .004, -.168, .021, .018, 3), (0, .003, -.176, .0235, .0205, 3), (0, .003, -.262, .0225, .0195, 3), (0, .004, -.270, .019, .017, 3)]); K(o, [box((.0016 * 2, .003, .078), (s * .0235, y, -.219)) for s in (-1, 1) for y in (-.008, -.001, .006, .013)])
    grip(PO, -.010, .0168, .0225, 0, -.112, 3.2); boxmag(-.0195, -.010, -.155, .0225, .031, .0580, cls=ST, base=ST, ribs=0); guard(-.028, -.094, -.036, -.002, .0030, .011); trigger(-.055, -.004, .022)
    rearsight(-.012, .052, .0760, .026, dots=False); [R(ST, -.022, -.002, .050, .079, .0026, .0008, s * .0145) for s in (-1, 1)]; R(ST, -.268, -.250, .050, .060, .020, .001); frontsight(-.259, .058, .0760, .0026, dot=False); [R(ST, -.268, -.250, .056, .079, .0024, .0008, s * .0105) for s in (-1, 1)]
    P(ST, [(.018, .040), (.030, .044, .003), (.205, .044, .010), (.222, .034, .008), (.222, -.044, .008), (.212, -.050, .004), (.208, -.044), (.210, .028, .006), (.200, .036, .006), (.018, .030)], .0040, .0010, .0165); P(ST, [(.018, .040), (.030, .044, .003), (.205, .044, .010), (.222, .034, .008), (.222, -.044, .008), (.212, -.050, .004), (.208, -.044), (.210, .028, .006), (.200, .036, .006), (.018, .030)], .0040, .0010, -.0165); R(ST, .206, .222, -.052, -.034, .044, .0025); R(ST, .206, .216, .026, .036, .034, .002); X(BR, .012, .035, .004, .0440); [X(BR, z, .002, .0024, .0428) for z in (-.150, -.240, .008)]; return dict(foreY=.004, ads=[.0755, -.012], travel=.030)
def mp5():
    o = P(ST, [(.052, .002), (-.232, .002), (-.236, .012), (-.236, .040, .006), (-.225, .052, .006), (.052, .052, .006)], .0400, .0090, seg=4); K(o, [box((.02, .017, .052), (.020, .034, -.120))]); K(o, [box((.0018 * 2, .0055, .22), (s * .020, .014, -.09)) for s in (-1, 1)]); K(o, mark(-.05, .030, .05, .020)); GRP[0] = 'mov'; R(BR, -.146, -.094, .024, .044, .034, .003); GRP[0] = ''
    o = P(PO, [(.062, .004), (.062, -.018, .006), (.030, -.030, .004), (-.050, -.030, .004), (-.060, -.024, .003), (-.070, .004)], .0300, .0030, seg=3); X(BR, -.045, -.004, .0040, .0316, slot=False); add(cyl(.0060, .034, (0, -.010, .022), 'X', 24), ST); [P(ST, [(.022, -.013), (-.002, -.010), (-.002, -.006, .001), (.022, -.005)], .0030, .0008, s * .0178) for s in (-1, 1)]; o = P(ST, [(-.078, .006), (-.084, -.030, .003), (-.134, -.036, .003), (-.142, .006)], .0290, .0024)
    Z(ST, [(-.232, .0112), (-.426, .0112), (-.432, .0098), (-.440, .0098)], .0510, seg=44); K(parts[-1], [box((.02, .0062, .056), (-.009, .053, -.292))]); P(ST, [(-.300, .0475), (-.312, .0475), (-.314, .055), (-.298, .055)], .026, .0024, -.020)
    o = L(PO, [(0, .012, -.218, .0215, .0245, 2.8), (0, .011, -.230, .0262, .0285, 2.8), (0, .010, -.300, .0270, .0290, 2.8), (0, .012, -.390, .0245, .0260, 2.8), (0, .014, -.402, .0200, .0215, 2.8)], 44); K(o, [box((.0018 * 2, .0034, .012), (s * .0268, y, -.248 - i * .018)) for s in (-1, 1) for y in (-.004, .006, .016) for i in range(8)])
    barrel(ST, -.39, -.485, .0078, .0047, .024); Z(ST, [(-.455, .0098), (-.4575, .0110), (-.480, .0110), (-.4825, .0098)], .024); R(ST, -.478, -.470, .022, .026, .0265, .0006); hooded(-.418, .058, .0820); P(ST, [(-.408, .040), (-.430, .040), (-.428, .066), (-.410, .066)], .016, .002)
    R(ST, -.050, .020, .050, .056, .018, .0015); o = Z(ST, [(-.004, .0125), (-.030, .0125)], .0720, seg=44); K(o, [cyl(.0050, .2, (0, .082, 0), 'Z', 18), cyl(.0040, .06, (0, .0665, -.012), 'X', 14)]); R(ST, -.036, .002, .055, .064, .024, .002); grip(PO, .030, .0150, .0205, -.012, -.114); guard(.010, -.052, -.052, -.026, .0030, .011, PO); trigger(-.018, -.028, .020)
    boxmag(-.110, -.012, -.198, .0232, .046, -.004, -.022, ribs=2); L(PO, [(0, .018, .050, .0190, .0330, 3.2), (0, .017, .062, .0205, .0345, 3.2), (0, .016, .110, .0180, .0290, 3), (0, .014, .200, .0185, .0320, 3), (0, .004, .285, .0200, .0460, 3), (0, .002, .300, .0200, .0480, 3)]); o = P(PO, [(.298, -.050, .004), (.311, -.048, .004), (.313, .050, .006), (.298, .052, .004)], .0410, .0040, col=(.09, .09, .095)); K(o, [box((.06, .0016, .004), (0, y, .3135)) for y in np.linspace(-.040, .040, 15)]); [X(BR, z, y, .0030, .0412) for z, y in ((.058, .034), (.058, -.004), (-.226, .004))]; return dict(foreY=.010, ads=[.0820, -.016], travel=.034)
def p90():
    o = P(PO, [(.150, .040, .006), (.150, -.052, .014), (.098, -.054, .010), (.070, -.028, .014), (.052, -.010, .012), (-.030, -.008, .010), (-.046, -.024, .012), (-.038, -.082, .014), (-.080, -.092, .014), (-.094, -.050, .016), (-.102, -.014, .010), (-.154, -.014, .010), (-.164, -.056, .016), (-.196, -.070, .014), (-.236, -.044, .018), (-.274, .000, .012), (-.282, .034, .008), (-.262, .050, .006)], .0460, .0105, seg=5)
    K(o, [box((.0018 * 2, .0030, .080), (s * .023, y, .085)) for s in (-1, 1) for y in (.006, .014, .022)] + [box((.004, .034, .0022), (s * .023, .020, z)) for s in (-1, 1) for z in (.032, -.215)]); trigger(-.122, -.012, .020); guard(-.094, -.160, -.050, -.012, .0034, .012, PO, .014)
    R(ST, -.262, .030, .046, .056, .034, .0030); GRP[0] = 'mag'; o = R(AC, -.215, .055, .0560, .0735, .0320, .0040, seg=3, col=(.13, .11, .09)); [add(cyl(.0034, .0215, (0, .0725, z), 'X', 12), BS) for z in np.linspace(-.200, .010, 24)]; R(PO, .020, .060, .0545, .0760, .0345, .0035); GRP[0] = ''
    [P(ST, [(-.262, .050), (-.244, .050), (-.244, .094, .004), (-.262, .090, .004)], .0040, .001, s * .0175) for s in (-1, 1)]; [R(ST, -.060, -.036, .050, .094, .0040, .001, s * .0190) for s in (-1, 1)]; rail(-.262, -.030, .0885, .0215); [R(ST, -.262, -.030, .0835, .0895, .0050, .001, s * .0165) for s in (-1, 1)]; dotsight(-.140, .0945, .1230)
    barrel(ST, -.27, -.345, .0088, .0036, .020); o = Z(ST, [(-.300, .0112), (-.304, .0128), (-.352, .0128), (-.356, .0112), (-.356, .0045), (-.31, .0040)], .020); K(o, [box((.05, .0034, .024), (0, .020, -.331)), box((.0034, .05, .024), (0, .020, -.331))])
    P(PO, [(.148, -.054, .008), (.160, -.052, .008), (.160, .042, .008), (.148, .044, .006)], .0420, .0040, col=(.09, .09, .095)); [X(BR, z, y, .0034, .0470) for z, y in ((.128, .026), (.128, -.034), (-.246, .026))]; R(ST, -.200, -.170, .033, .045, .050, .0022); return dict(foreY=-.040, foreV=1, ads=[.1230, -.140], travel=0)
def rifle():
    o = P(ST, [(.075, -.016, .004), (-.215, -.016), (-.232, -.008, .003), (-.232, .026, .003), (.075, .030)], .0345, .0032, seg=3); K(o, [box((.0014 * 2, .012, .050), (s * .0172, -.006, -.118)) for s in (-1, 1)] + [box((.02, .013, .060), (.017, .0225, -.130))]); K(o, mark(-.185, .012, .045, .0172)); [X(BR, z, y, .0030, .0362, slot=False) for z, y in ((-.215, .010), (-.215, -.004), (.056, -.004), (.030, .004), (-.012, .002), (-.030, .002), (.060, .016))]
    arch = lambda k: [(.0163 * k * math.copysign(abs(math.cos(t)) ** .62, math.cos(t)), .026 + .0325 * k * math.sin(t) ** .80) for t in np.linspace(0, math.pi, 25)]; o = PZ(ST, arch(1.0), -.156, .070, .0022, 3); PZ(ST, arch(.93), .066, .079, .0030, 3)
    for i in range(7): PZ(ST, arch(1.045), .046 - i * .026, .0385 - i * .026, .0007, 2)
    GRP[0] = 'mov'; R(BR, -.162, -.090, .018, .029, .0290, .002); P(ST, [(-.142, .0215), (-.152, .0215), (-.154, .031, .002), (-.146, .032, .002)], .026, .0024, .026); GRP[0] = ''
    P(ST, [(.026, .011), (-.110, .0085), (-.118, .013, .002), (-.116, .0165, .002), (.026, .020)], .0024, .0007, .0188); X(ST, .020, .0150, .0055, .0400, slot=False)
    R(ST, -.232, -.150, .026, .064, .0220, .0025); o = P(ST, [(-.155, .062), (-.222, .062), (-.222, .068, .002), (-.170, .078, .002), (-.150, .078, .002)], .0150, .0010); rearsight(-.158, .072, .0885, .0165, dots=False); L(WO, [(0, .052, -.236, .0165, .0140, 2.4), (0, .052, -.244, .0195, .0165, 2.4), (0, .051, -.420, .0180, .0150, 2.4), (0, .051, -.428, .0160, .0130, 2.4)]); Z(ST, [(-.428, .0085), (-.500, .0085), (-.504, .0095), (-.520, .0095)], .054)
    o = L(WO, [(0, .008, -.236, .0185, .0205, 2.6), (0, .007, -.246, .0225, .0245, 2.6), (0, .004, -.340, .0245, .0265, 2.4), (0, .008, -.445, .0215, .0225, 2.5), (0, .009, -.455, .0190, .0205, 2.5)], 44); R(ST, -.468, -.452, -.012, .038, .0400, .003); R(ST, -.240, -.228, -.014, .040, .0400, .002)
    Z(ST, [(-.232, .0100), (-.440, .0092), (-.640, .0084), (-.700, .0084)], .028); Z(ST, [(-.505, .0118), (-.508, .0132), (-.546, .0132), (-.549, .0118)], .028); P(ST, [(-.512, .030), (-.546, .030), (-.546, .0375, .002), (-.5235, .0620, .003), (-.498, .0620, .002), (-.498, .0450, .002)], .0172, .0030); Z(ST, [(-.492, .0092), (-.494, .0112), (-.508, .0112), (-.510, .0100)], .054); Z(ST, [(-.621, .0116), (-.624, .0130), (-.658, .0130), (-.661, .0116)], .028); P(ST, [(-.623, .034), (-.659, .034), (-.650, .052, .006), (-.649, .068), (-.633, .068), (-.632, .052, .006)], .0140, .0026); P(ST, [(-.626, .018), (-.654, .018), (-.654, .0060, .002), (-.626, .0060, .002)], .0100, .0020); hooded(-.641, .068, .0885); o = Z(ST, [(-.690, .0098), (-.694, .0118), (-.742, .0118), (-.744, .0105), (-.744, .0060), (-.70, .0058)], .028); K(o, [Kp([(-.722, .052), (-.752, .010), (-.752, .052)], .05)]); Z(BR, [(-.470, .0020), (-.690, .0020)], .0095)
    arcmag(-.104, -.008, .0250, .0585, .208, .08, .56, cls=PO, base=PO, col=(.40, .185, .090)); guard(-.016, -.080, -.050, -.012, .0026, .013); trigger(-.036, -.014, .023); grip(PO, .030, .0150, .0205, -.012, -.114, col=(.13, .075, .045)); P(ST, [(-.052, -.014), (-.060, -.014), (-.066, -.034, .002), (-.060, -.036, .002)], .010, .001)
    L(WO, [(0, .006, .070, .0155, .0215, 3), (0, .004, .080, .0175, .0245, 3), (0, -.004, .160, .0185, .0300, 2.8), (0, -.022, .290, .0200, .0480, 2.8), (0, -.026, .330, .0200, .0540, 2.8)], 44); o = P(ST, [(.328, -.082, .003), (.336, -.080, .003), (.336, .028, .005), (.328, .030)], .0410, .0020); K(o, [box((.06, .0012, .003), (0, y, .3362)) for y in np.linspace(-.070, .020, 20)]); [R(ST, z - .002, z + .002, -.046, -.036, .012, .001) for z in (.250,)]; return dict(foreY=.004, ads=[.0880, -.158], travel=.034)
def m4():
    GRP[0] = ''; o = P(ST, [(.060, .012), (-.196, .012), (-.200, .020), (-.200, .054, .004), (-.190, .060), (.050, .060, .003), (.060, .050, .006)], .0330, .0040, seg=3); K(o, [box((.02, .0165, .060), (.0175, .034, -.095))]); GRP[0] = 'mov'; o = Z(BR, [(-.040, .0095), (-.150, .0095)], .036, .004, 24); GRP[0] = ''; P(ST, [(-.066, .024), (-.124, .024), (-.124, .0275), (-.066, .0275)], .0030, .0008, .0175); P(ST, [(-.032, .030), (-.052, .034), (-.052, .044), (-.032, .046, .002)], .010, .002, .0165); add(cyl(.0068, .012, (.020, .034, -.022), 'X', 24), ST)
    o = P(ST, [(.078, .013), (.078, -.014, .006), (.056, -.018, .004), (-.056, -.018, .003), (-.062, -.046, .002), (-.138, -.052, .002), (-.142, -.012, .003), (-.158, .000, .003), (-.158, .013)], .0290, .0026, seg=3); K(o, mark(-.10, -.020, .05, .0145)); K(o, [box((.0014 * 2, .020, .0022), (s * .0145, -.034, -.075 - i * .012)) for s in (-1, 1) for i in range(5)]); [X(BR, z, y, .0036, .0318, slot=False) for z, y in ((-.148, .006), (.062, .006))]; [X(BR, z, y, .0018, .0300) for z, y in ((-.010, .000), (-.032, -.002))]; P(ST, [(.028, .002), (.004, .004), (.004, .008, .001), (.028, .009, .002)], .0030, .0007, -.0165); X(ST, -.052, -.004, .0048, .0325, slot=False); P(ST, [(.080, .052), (.066, .052), (.066, .058), (.080, .058)], .036, .0016)
    rail(.050, -.198, .0595); dotsight(-.080, .0660, .0985); P(ST, [(-.196, .004), (-.206, .000), (-.212, .062), (-.196, .062)], .0400, .004)
    o = L(PO, [(0, .031, -.206, .0255, .0255, 2.6), (0, .031, -.212, .0275, .0275, 2.6), (0, .031, -.410, .0275, .0275, 2.6), (0, .031, -.416, .0250, .0250, 2.6)], 48); K(o, [box((.12, .0085, .020), (0, .031, -.236 - i * .030)) for i in range(6)] + [box((.0085, .12, .020), (0, .031, -.236 - i * .030)) for i in range(6)]); Z(ST, [(-.205, .0150), (-.41, .0140)], .031); [rail(-.214, -.408, y, .0205) for y in (.0570,)]
    [R(ST, -.408, -.214, .0240, .0380, .0058, .0010, s * .0290) for s in (-1, 1)]; [K(parts[-1 - i], [box((.006, .02, .0052), ((1 - 2 * i) * .0325, .031, -.222 - j * .010)) for j in range(19)]) for i in (0, 1)]
    Z(ST, [(-.400, .0092), (-.640, .0082)], .031); P(ST, [(-.436, .020), (-.470, .020), (-.466, .062, .003), (-.444, .064, .003)], .0170, .0030); o = Z(ST, [(-.618, .0088), (-.622, .0112), (-.666, .0112), (-.670, .0100), (-.670, .0050), (-.62, .0045)], .031); K(o, [box((.0036, .02, .026), (.0112 * math.cos(a), .031 + .0112 * math.sin(a), -.650), Matrix.Rotation(a + math.pi / 2, 4, 'Z')) for a in (.35, 1.05, 1.57, 2.1, 2.8)])
    boxmag(-.100, -.046, -.176, .0222, .058, -.012, -.014, ribs=2, col=(.24, .25, .26)); guard(-.012, -.066, -.046, -.014, .0026, .010); trigger(-.034, -.016, .020); grip(PO, .040, .0148, .0205, -.012, -.114); o = Z(ST, [(.074, .0165), (.080, .0165), (.082, .0145), (.262, .0145), (.264, .013)], .031)
    o = L(PO, [(0, .018, .150, .0170, .0300, 3), (0, .016, .158, .0195, .0330, 3), (0, .010, .230, .0205, .0400, 3), (0, .000, .300, .0205, .0530, 3), (0, -.002, .312, .0190, .0520, 3)], 40); K(o, [box((.0018 * 2, .003, .10), (s * .0205, y, .235)) for s in (-1, 1) for y in (.022, .030)]); o = P(PO, [(.309, -.056, .004), (.321, -.054, .005), (.321, .048, .006), (.309, .050, .004)], .0400, .0040, col=(.09, .09, .095)); K(o, [box((.06, .0016, .003), (0, y, .3212)) for y in np.linspace(-.046, .040, 15)]); return dict(foreY=.031, ads=[.0985, -.080], travel=.030)
def aug():
    o = P(OL, [(.248, .050, .008), (.252, -.052, .008), (.236, -.060, .006), (.176, -.040, .014), (.150, -.024, .010), (.060, -.024, .010), (-.036, -.016, .010), (-.150, -.014, .010), (-.190, -.002, .010), (-.246, .004, .008), (-.250, .040, .006), (-.200, .050, .006), (.120, .056, .010)], .0460, .0095, seg=5); K(o, [box((.02, .018, .062), (.0225, .032, .108))] + [box((.0018 * 2, .003, .10), (s * .023, y, .19)) for s in (-1, 1) for y in (-.008, .002, .012)] + [box((.004, .05, .0022), (s * .023, .018, -.150)) for s in (-1, 1)]); GRP[0] = 'mov'; R(BR, .082, .134, .024, .040, .040, .002); GRP[0] = ''
    P(ST, [(-.235, .048), (.040, .052), (.030, .066, .006), (-.190, .068, .004), (-.240, .060, .004)], .0300, .0040); P(ST, [(-.110, .064), (-.090, .064), (-.086, .078), (-.114, .078)], .0160, .002); P(ST, [(.004, .062), (.024, .062), (.028, .078), (.000, .078)], .0160, .002); o = Z(ST, [(.066, .0165), (.064, .0195), (.036, .0195), (.032, .0160), (-.120, .0160), (-.134, .0205), (-.166, .0205), (-.170, .0195)], .0930, seg=56); K(o, [cyl(.0138, .5, (0, .093, 0), 'Z', 40)]); K(o, [box((.0016, .004, .024), (.0197 * math.cos(a), .093 + .0197 * math.sin(a), .050), Matrix.Rotation(a, 4, 'Z')) for a in np.linspace(0, math.tau, 25)[:-1]]); add(cyl(.0070, .009, (0, .112, -.050), 'Y', 24), ST); add(cyl(.0070, .009, (.0185, .093, -.050), 'X', 24), ST); add(cyl(.0009, .0004, (0, .093, -.120), 'Z', 12), GL)
    Z(ST, [(-.240, .0165), (-.300, .0165), (-.304, .0120), (-.420, .0092)], .026); Z(ST, [(-.236, .0075), (-.330, .0075), (-.334, .006)], .050); R(ST, -.334, -.318, .022, .054, .0150, .002); barrel(ST, -.41, -.470, .0088, .0048, .026); o = Z(ST, [(-.428, .0098), (-.432, .0120), (-.476, .0120), (-.479, .0105), (-.479, .0058), (-.43, .005)], .026); K(o, [box((.05, .0032, .028), (0, .026, -.455)), box((.0032, .05, .028), (0, .026, -.455))]); X(ST, -.200, .050, .0055, .052, slot=False)
    V(OL, (.000, -.226), (-.108, -.216), .0150, .0185, 2.6, 9, .05); K(parts[-1], [box((.0014 * 2, .0016, .028), (s * .0158, y, -.221)) for s in (-1, 1) for y in np.linspace(-.030, -.094, 11)]); grip(OL, -.060, .0150, .0205, -.006, -.114); guard(-.080, -.150, -.050, -.012, .0034, .012, OL, .016); trigger(-.108, -.014, .021)
    boxmag(.112, -.018, -.172, .0250, .058, .002, -.012, cls=AC, base=PO, ribs=3, col=(.16, .15, .13)); o = P(PO, [(.247, -.058, .006), (.260, -.056, .006), (.258, .050, .007), (.246, .052, .005)], .0440, .0045, col=(.09, .09, .095)); K(o, [box((.06, .0016, .003), (0, y, .2595)) for y in np.linspace(-.046, .042, 15)]); [X(BR, z, y, .0036, .0470) for z, y in ((.222, .030), (-.020, .010))]; return dict(foreY=-.052, foreV=1, ads=[.0930, -.05], travel=0)
def _shot(z0, z1, w, port, top=.052, cls=ST, bot=-.016):
    o = P(cls, [(z0, bot + .006, .005), (z0 - .012, bot, .004), (z1 + .010, bot, .003), (z1, bot + .008, .003), (z1, top - .004, .004), (z1 + .01, top), (z0 - .03, top, .012), (z0, top - .020, .010)], w, .0125, seg=6); K(o, [box((.022, .020, .068), (w / 2 - .003, .034, port)), box((.020, .014, .075), (0, bot, port + .010))]); K(o, mark(port + .02, .020, .06, w / 2)); GRP[0] = 'mov'; R(BR, port - .032, port + .032, .024, .044, w * .82, .003); GRP[0] = ''; return o
def shotgun():
    _shot(.066, -.180, .0390, -.085); GRP[0] = 'mov'; P(BR, [(-.092, .030), (-.101, .030), (-.103, .038, .002), (-.092, .039, .002)], .024, .0025, .030); GRP[0] = ''; [X(BR, z, y, .0032, .0402, slot=False) for z, y in ((-.020, -.004), (.030, -.004))]; add(cyl(.0055, .042, (0, -.010, -.046), 'X', 22), ST)
    barrel(ST, -.17, -.690, .0118, .0092, .036, seg=48); Z(ST, [(-.170, .0142), (-.560, .0142), (-.572, .0160), (-.590, .0160), (-.594, .0140)], .0045, seg=48); P(ST, [(-.585, -.010), (-.600, -.010), (-.600, .046, .004), (-.585, .046, .004)], .0290, .004)
    o = L(PO, [(0, .008, -.190, .0220, .0230, 2.8), (0, .007, -.200, .0252, .0262, 2.8), (0, .006, -.330, .0262, .0270, 2.6), (0, .008, -.430, .0240, .0245, 2.7), (0, .009, -.438, .0215, .0225, 2.7)], 44); K(o, [box((.0020 * 2, .0040, .130), (s * .0258, y, -.315)) for s in (-1, 1) for y in (-.008, .000, .008, .016)]); rail(.045, -.165, .0515); R(PO, -.004, -.150, .004, .046, .0030, .0008, -.0208, col=(.05, .05, .055)); [(add(cyl(.0100, .052, (-.0318, .028, -.016 - i * .0242), 'Y', 22), PO, (.56, .035, .025)), add(cyl(.0104, .013, (-.0318, -.003, -.016 - i * .0242), 'Y', 22), BS)) for i in range(6)]; rearsight(.018, .0580, .0760, .022, dots=False); [R(ST, .008, .028, .056, .080, .0026, .0008, s * .0135) for s in (-1, 1)]; P(ST, [(-.668, .045), (-.684, .045), (-.680, .0760, .001), (-.676, .0760, .001)], .0034, .0006); [P(ST, [(-.664, .044), (-.686, .044), (-.684, .078, .002), (-.670, .078, .002)], .0022, .0006, s * .0085) for s in (-1, 1)]; R(ST, -.686, -.664, .042, .048, .019, .0010)
    guard(.004, -.064, -.046, -.014, .0032, .0125); trigger(-.026, -.015, .022); grip(PO, .040, .0152, .0208, -.010, -.114); Z(ST, [(.062, .0165), (.072, .0165), (.076, .0140), (.200, .0140)], .026); L(PO, [(0, .020, .165, .0165, .0270, 3), (0, .018, .173, .0190, .0300, 3), (0, .008, .260, .0200, .0420, 3), (0, .000, .312, .0205, .0530, 3)], 40); o = P(PO, [(.310, -.056, .005), (.326, -.054, .006), (.326, .048, .008), (.310, .050, .005)], .0410, .0050, col=(.08, .08, .085)); K(o, [box((.06, .0018, .004), (0, y, .3262)) for y in np.linspace(-.046, .040, 13)]); return dict(foreY=.006, ads=[.0755, .018], travel=.036)
def mossberg():
    _shot(.092, -.152, .0365, -.055, .050); [X(BR, z, y, .0030, .0378) for z, y in ((.000, -.004), (.050, -.006))]; R(PO, .052, .072, .049, .054, .010, .0015); barrel(ST, -.145, -.775, .0112, .0090, .036, seg=48); o = R(ST, -.768, -.150, .0480, .0520, .0070, .0006); K(o, [box((.02, .0042, .020), (0, .0476, -.185 - i * .034)) for i in range(17)]); add(cyl(.0022, .004, (0, .0545, -.764), 'Y', 14), BS)
    Z(ST, [(-.150, .0125), (-.600, .0125), (-.604, .0150), (-.624, .0150), (-.628, .0120)], .0040, seg=48); K(parts[-1], [box((.0022, .004, .020), (.0152 * math.cos(a), .004 + .0152 * math.sin(a), -.614), Matrix.Rotation(a, 4, 'Z')) for a in np.linspace(0, math.tau, 17)[:-1]]); R(ST, -.612, -.600, .006, .042, .0100, .002)
    GRP[0] = 'pump'; o = L(WO, [(0, .003, -.300, .0195, .0195, 2.3), (0, .003, -.310, .0235, .0235, 2.3), (0, .003, -.400, .0245, .0245, 2.3), (0, .003, -.490, .0235, .0235, 2.3), (0, .003, -.500, .0195, .0195, 2.3)], 44); K(o, [Matrixring(z, .003, .0262, .0016) for z in np.linspace(-.325, -.475, 13)]); [R(ST, -.305, -.170, -.002, .008, .0024, .0006, s * .0150) for s in (-1, 1)]; GRP[0] = ''
    guard(.036, -.034, -.046, -.014, .0032, .0125); trigger(.004, -.015, .022); L(WO, [(0, .010, .084, .0165, .0240, 3), (0, .006, .100, .0175, .0245, 2.8), (0, -.022, .150, .0165, .0235, 2.4), (0, -.030, .190, .0175, .0290, 2.4), (0, -.032, .260, .0195, .0440, 2.6), (0, -.036, .345, .0205, .0580, 2.7)], 44); o = P(PO, [(.343, -.095, .005), (.361, -.092, .006), (.361, .018, .008), (.343, .022, .005)], .0420, .0050, col=(.16, .05, .035)); K(o, [box((.012, .009, .008), (0, y, .361)) for y in np.linspace(-.076, .002, 6)]); return dict(foreY=.003, ads=[.0560, -.02], travel=.0, pump=.075, hand=[-.026, .106, .62])
def Matrixring(z, y, r, d):
    """Cutter ring that turns a groove round a forend."""
    bm = bmesh.new(); seg = 32; P_ = [(r - d, z - .0014), (r + .004, z - .0024), (r + .004, z + .0024), (r - d, z + .0014)]; rg = [[bm.verts.new((q * math.cos(a / seg * math.tau), y + q * math.sin(a / seg * math.tau), w)) for q, w in P_] for a in range(seg)]
    for a in range(seg):
        for k in range(4): bm.faces.new((rg[a][k], rg[(a + 1) % seg][k], rg[(a + 1) % seg][(k + 1) % 4], rg[a][(k + 1) % 4]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm
def spas():
    _shot(.106, -.190, .0410, -.075, .058); GRP[0] = 'mov'; P(BR, [(-.082, .032), (-.092, .032), (-.094, .040, .002), (-.082, .041, .002)], .024, .0025, .031); GRP[0] = ''; o = P(ST, [(-.180, .052), (-.480, .052, .002), (-.480, .066, .004), (-.470, .072, .002), (-.180, .072)], .0270, .0040, seg=3); K(o, [box((.06, .0078, .022), (0, .0625, -.215 - i * .034)) for i in range(8)]); barrel(ST, -.18, -.722, .0125, .0092, .040, seg=48); Z(ST, [(-.700, .0130), (-.703, .0148), (-.722, .0148), (-.725, .0135), (-.725, .0094), (-.70, .0092)], .040, seg=48)
    Z(ST, [(-.180, .0142), (-.605, .0142), (-.610, .0158), (-.628, .0158), (-.632, .0130)], .0055, seg=48); R(ST, -.625, -.608, .000, .050, .0250, .004); o = L(PO, [(0, .004, -.292, .0215, .0225, 3), (0, .003, -.300, .0258, .0262, 3), (0, .003, -.500, .0258, .0262, 3), (0, .004, -.508, .0215, .0225, 3)], 44); K(o, [box((.0024 * 2, .050, .0060), (s * .0258, .003, z)) for s in (-1, 1) for z in np.linspace(-.320, -.480, 11)] + [box((.05, .0024 * 2, .0060), (0, -.0232, z)) for z in np.linspace(-.320, -.480, 11)])
    rearsight(.020, .0580, .0830, .022, dots=False); [R(ST, .010, .030, .056, .087, .0026, .0008, s * .0135) for s in (-1, 1)]; P(ST, [(-.690, .050), (-.712, .050), (-.706, .0830, .001), (-.702, .0830, .001)], .0034, .0006); guard(-.006, -.074, -.046, -.014, .0032, .0125); trigger(-.036, -.015, .022); grip(PO, .030, .0152, .0208, -.010, -.114); [X(BR, z, y, .0032, .0424, slot=False) for z, y in ((-.030, -.004), (.050, -.004))]
    [P(ST, [(.092, .044), (.100, .054, .004), (.262, .040, .010), (.300, -.040, .010), (.294, -.054, .004), (.284, -.048, .004), (.284, -.038, .008), (.252, .028, .010), (.092, .038)], .0050, .0014, s * .0185) for s in (-1, 1)]; o = P(PO, [(.284, -.062, .005), (.299, -.058, .005), (.268, .040, .008), (.254, .040, .006)], .0440, .0045); return dict(foreY=.003, ads=[.0825, .020], travel=.036)
def sniper():
    o = P(OL, [(.340, .030, .010), (.345, -.092, .008), (.300, -.094, .008), (.215, -.062, .020), (.165, -.034, .020), (.140, -.016, .012), (.060, -.014, .008), (-.140, -.022, .006), (-.200, -.030, .010), (-.600, -.022, .014), (-.655, -.008, .012), (-.660, .014, .004), (-.200, .016), (.100, .016), (.150, .018, .012), (.190, .034, .012)], .0440, .0085, seg=5); K(o, [Kp([(.170, -.012, .014), (.250, -.040, .014), (.290, -.044, .012), (.288, -.012, .012), (.200, .008, .014)], .2)] + [box((.0016 * 2, .0034, .24), (s * .022, y, -.420)) for s in (-1, 1) for y in (-.012, -.004)]); P(OL, [(.180, .032), (.310, .030), (.310, .052, .010), (.190, .050, .010)], .0320, .0080, seg=4); [X(ST, z, .036, .006, .030) for z in (.215, .285)]
    o = Z(ST, [(.105, .0170), (.100, .0185), (-.205, .0185), (-.210, .0165)], .032, seg=52); K(o, [box((.03, .020, .075), (.015, .040, -.060))]); GRP[0] = 'mov'; Z(BR, [(.128, .0100), (.120, .0125), (-.110, .0125)], .032); o = P(BR, [(.076, .030), (.064, .030), (.064, .038), (.076, .038)], .040, .003, .034); Z(BR, [(.060, .0040), (.080, .0040)], .034, .052, 14); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=.0115); bmesh.ops.translate(bm, vec=(.062, .031, .070), verts=bm.verts); add(bm, ST); GRP[0] = ''
    Z(ST, [(-.205, .0145), (-.260, .0135), (-.300, .0118), (-.935, .0098)], .032, seg=48); K(parts[-1], [box((.0032, .004, .50), (.0118 * math.cos(a), .032 + .0118 * math.sin(a), -.62), Matrix.Rotation(a, 4, 'Z')) for a in np.linspace(0, math.tau, 7)[:-1] + .3]); o = Z(ST, [(-.930, .0110), (-.936, .0150), (-1.016, .0150), (-1.020, .0135), (-1.020, .0052), (-.95, .0050)], .032, seg=52); K(o, [box((.06, .016, .010), (0, .032, z), Matrix.Rotation(.0, 4, 'X')) for z in (-.956, -.976, -.996)])
    rail(.070, -.190, .0505); [(R(ST, z - .010, z + .010, .056, .082, .0240, .002), Z(ST, [(z + .010, .0200), (z - .010, .0200)], .1000, seg=52), X(BR, z, .0645, .0042, .0300)) for z in (.010, -.125)]; o = Z(ST, [(.105, .0205), (.102, .0225), (.060, .0225), (.054, .0165), (-.150, .0165), (-.190, .0275), (-.262, .0275), (-.265, .0262), (-.265, .0240), (-.235, .0235)], .1000, seg=44); K(o, [box((.0014, .004, .026), (.0227 * math.cos(a), .1 + .0227 * math.sin(a), .080), Matrix.Rotation(a, 4, 'Z')) for a in np.linspace(0, math.tau, 31)[:-1]]); add(cyl(.0238, .0010, (0, .1, -.2485), 'Z', 40), LE); add(cyl(.0190, .0010, (0, .1, .1052), 'Z', 40), LE); [add(cyl(.0095, .016, a, ax, 28), ST) for a, ax in (((0, .121, -.055), 'Y'), ((.021, .1, -.055), 'X'), ((-.021, .1, -.055), 'X'))]
    boxmag(-.080, -.012, -.092, .0250, .078, 0, 0, base=ST, ribs=0); guard(.024, -.034, -.044, -.012, .0032, .012); trigger(.000, -.013, .020); grip(OL, .060, .0155, .0210, -.010, -.114); [Z(ST, [(-.585, .0050), (-.440, .0050), (-.436, .0062), (-.424, .0062)], -.038, s * .020, 16) for s in (-1, 1)]; R(ST, -.600, -.576, -.044, -.018, .034, .003); P(PO, [(.342, -.094, .006), (.358, -.090, .006), (.356, .030, .008), (.340, .034, .006)], .0430, .0050, col=(.08, .08, .085)); return dict(foreY=-.006, ads=[.1, 0], travel=0)
def launcher():
    Z(ST, [(.300, .0235), (.290, .0250), (-.500, .0250), (-.505, .0300), (-.560, .0310), (-.566, .0300), (-.566, .0245), (-.50, .0240)], .030, seg=44); Z(ST, [(.290, .0250), (.300, .0290), (.330, .0300), (.420, .0540), (.424, .0530), (.424, .0500), (.33, .0260), (.28, .022)], .030, seg=48); o = Z(WO, [(-.130, .0300), (-.140, .0370), (-.400, .0370), (-.410, .0300)], .030, seg=44); [Z(ST, [(z + .007, .0385), (z - .007, .0385)], .030, seg=44) for z in (-.135, -.405, -.270)]; Z(ST, [(.120, .0262), (.110, .0285), (.090, .0285), (.080, .0262)], .030, seg=44)
    GRP[0] = 'mag'; Z(OL, [(-.560, .0130), (-.600, .0130), (-.604, .0165), (-.640, .0165), (-.655, .0230), (-.700, .0410), (-.735, .0440), (-.760, .0425), (-.850, .0150), (-.862, .0110)], .030, seg=48); Z(BR, [(-.858, .0110), (-.880, .0095), (-.890, .0060), (-.894, .0040)], .030, seg=24); Z(BS, [(-.7345, .0444), (-.7395, .0444)], .030, seg=48); GRP[0] = ''
    R(ST, -.080, .030, -.002, .008, .0160, .002); grip(WO, 0, .0152, .0208, .002, -.112, ribs=False); guard(-.018, -.080, -.036, .000, .0032, .011); trigger(-.046, -.002, .021); V(WO, (.000, -.280), (-.108, -.272), .0150, .0190, 2.5, 9, .06); R(ST, -.300, -.258, -.002, .006, .0200, .002); P(ST, [(-.030, .050), (-.048, .050), (-.046, .100, .003), (-.034, .100, .003)], .0040, .0010); rearsight(-.040, .054, .1000, .018, dots=False); P(ST, [(-.470, .052), (-.490, .052), (-.484, .1000, .002), (-.478, .1000, .002)], .0034, .0008)
    R(ST, -.260, -.120, .042, .086, .0300, .0050, -.052); Z(ST, [(-.110, .0150), (-.106, .0165), (-.080, .0165), (-.076, .0150)], .066, -.052, 28); Z(ST, [(-.256, .0170), (-.300, .0190), (-.302, .0175)], .066, -.052, 32); add(cyl(.0165, .001, (-.052, .066, -.3022), 'Z', 28), LE); R(ST, -.200, -.160, .034, .046, .040, .003, -.034); X(BR, -.180, .040, .005, .030, -.045); [X(BR, z, .003, .0030, .0190) for z in (-.060, .015)]; return dict(foreY=-.052, foreV=1, ads=[.0995, -.040], travel=0)
ALL = dict(pistol=pistol, revolver=revolver, deagle=deagle, smg=smg, mp5=mp5, p90=p90, rifle=rifle, m4=m4, aug=aug, shotgun=shotgun, mossberg=mossberg, spas=spas, sniper=sniper, launcher=launcher, golden=golden)

# ================================================================== shading and export
BUDGET = 46000
REC = np.dtype([('p', '<f4', 3), ('n', 'i1', 3), ('c', 'u1'), ('s', 'u1', 4)])
def bake(name):
    """One mesh per part group: vertex shadow, worn edges and grime, then three levels of detail."""
    T = []; seed = sum(map(ord, name)); allv, allf, off = [], [], 0
    for o in [o for o in parts]:
        if not len(o.data.polygons): print('  !', name, 'part', parts.index(o), 'is empty', o['grp']); continue
        mod(o, 'TRIANGULATE'); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-6)
        for lim in (.034, .020, .014):                                                                    # long flat panels need points in the middle for shadow and wear
            e = [e for e in bm.edges if e.calc_length() > lim]
            if e: bmesh.ops.subdivide_edges(bm, edges=e, cuts=1); bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(o.data); bm.free(); active(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(34)); p = co(o); F = np.array([f.vertices[:] for f in o.data.polygons]); ln = np.empty(len(F) * 9, np.float32); o.data.corner_normals.foreach_get('vector', ln); T.append((o, p, F, ln.reshape(-1, 3))); allv.append(p); allf += (F + off).tolist(); off += len(p)
    VV = np.concatenate(allv); tree = BVHTree.FromPolygons(VV.tolist(), allf); dirs = np.random.default_rng(1).normal(size=(26, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True); out = {}
    for o, p, F, ln in T:
        n = len(p); vn = np.zeros_like(p); np.add.at(vn, F.ravel(), ln); vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-9); fn = np.cross(p[F[:, 1]] - p[F[:, 0]], p[F[:, 2]] - p[F[:, 0]]); fa = np.linalg.norm(fn, axis=1, keepdims=True); fn = fn / np.maximum(fa, 1e-12); ao = np.empty(n)
        for i in range(n):
            a, k = Vector(p[i]) + Vector(vn[i] * .0006), vn[i]; h = t = 0.
            d = dirs * np.where(dirs @ k < 0, -1, 1)[:, None]; c = d @ k
            for q, w in zip(d, c): t += w; hit = tree.ray_cast(a, Vector(q), .028); h += w * (0 if hit[0] is None else 1 - hit[3] / .028)
            ao[i] = 1 - h / t
        ao = .30 + .70 * ao; mean = np.zeros_like(p); cnt = np.zeros(n); np.add.at(mean, F.ravel(), p[F].mean(1).repeat(3, 0)); np.add.at(cnt, F.ravel(), 1); dv = p - mean / np.maximum(cnt, 1)[:, None]; size = np.zeros(n); np.add.at(size, F.ravel(), np.sqrt(np.maximum(fa[:, 0], 0)).repeat(3)); size /= np.maximum(cnt, 1)
        spread = np.zeros(n); np.add.at(spread, F.ravel(), 1 - np.einsum('ij,ij->i', fn.repeat(3, 0), vn[F.ravel()])); spread /= np.maximum(cnt, 1); convex = np.einsum('ij,ij->i', dv, vn) > 1e-6; edge = np.clip(spread * 5, 0, 1) * convex                    # a corner that sticks out
        cls = o['cls']; c = np.tile(np.array(o['col'], float), (n, 1)); rub = sst(.46, .66, fbm(p, 38, 3, seed) + .10 * sst(.5, .9, ao)); wear = edge * rub * sst(.45, .8, ao)
        if cls in (ST, BR, AC): c = lerp(c, np.tile(C(.66, .66, .66), (n, 1)), .85 * wear)
        elif cls in (PO, OL): c = c * (1 + .55 * wear)[:, None]
        elif cls == WO: g = fbm(p * C(3, 3, .35), 90, 4, 5); c = c * (.55 + .62 * g)[:, None]; c = lerp(c, c * C(1.25, 1.2, 1.1), .6 * wear); c = lerp(c, c * .45, sst(.60, .74, fbm(p, 60, 3, 9)) * .5)
        if cls not in (LE, GL): c = c * ao[:, None]; dirt = sst(.35, .75, 1 - ao) * .35; c = lerp(c, c * C(1.05, .95, .82), dirt)
        r = np.zeros(len(F) * 3, REC); i = F.ravel(); r['p'] = p[i]; r['n'] = np.round(np.clip(ln, -1, 1) * 127); r['c'] = cls; r['s'][:, :3] = np.round(np.clip(c[i], 0, 1) * 255); r['s'][:, 3] = 255; out.setdefault(o['grp'], []).append((r, o, p, c))
    res = {}
    tot = sum(len(r) // 3 for L_ in out.values() for r, *_ in L_)
    for lod, budget, grps in [(0, BUDGET * sum(len(r) // 3 for r, *_ in L_) / tot, [g]) for g, L_ in out.items()] + [(1, 5200, list(out)), (2, 1300, list(out))]:
        R_ = []
        for g in grps:
            for r, o, p, c in out[g]:
                k = len(r) // 3; q = o.copy(); q.data = o.data.copy(); bpy.context.collection.objects.link(q); bm = bmesh.new(); bm.from_mesh(q.data); (bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(4 if lod == 1 else 12), verts=bm.verts, edges=bm.edges), bmesh.ops.triangulate(bm, faces=bm.faces)) if lod else None; bm.to_mesh(q.data); bm.free(); R_.append((q, o, p, c))
        have = sum(len(q.data.polygons) for q, *_ in R_); acc = []
        for q, o, p, c in R_:
            want = budget / have
            if want < 1 and not (o.get('keep') and not lod): mod(q, 'DECIMATE', ratio=max(want, 10 / max(len(q.data.polygons), 10)))
            if not len(q.data.polygons): continue
            active(q); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(34 if lod == 0 else 40)); pp = co(q); F = np.array([f.vertices[:] for f in q.data.polygons]); ln = np.empty(len(F) * 9, np.float32); q.data.corner_normals.foreach_get('vector', ln); _, j = cKDTree(p).query(pp); r = np.zeros(len(F) * 3, REC); i = F.ravel(); r['p'] = pp[i]; r['n'] = np.round(np.clip(ln.reshape(-1, 3), -1, 1) * 127); r['c'] = o['cls']; r['s'][:, :3] = np.round(np.clip(c[j][i], 0, 1) * 255); r['s'][:, 3] = 255; acc.append(r)
        res[f'lod{lod}' if lod else grps[0] or 'body'] = np.concatenate(acc)
    return res, tot
if __name__ == '__main__':
    os.makedirs(f'{OUT}/guns', exist_ok=True); fj = f'{OUT}/guns.json'; J = json.load(open(fj)) if os.path.exists(fj) else {}; total = 0
    for name in (sys.argv[1:] or ALL):
        clear(); parts.clear(); GRP[0] = ''; keep = dict(COL); COL.update(PAL.get(name, {})); meta = ALL[name](); detail(name); COL.update(keep); res, tot = bake(name); mg = res.get('mag'); V_, I_, pt, nv, ni = [], [], {}, 0, 0
        if mg is not None: meta['mag'] = [round(float(v), 4) for v in (mg['p'].min(0) + mg['p'].max(0)) / 2]
        for g, r in res.items():                                                                          # shared vertices + 16-bit indices, per part
            u, ix = np.unique(r, return_inverse=True); ix = ix.ravel()
            assert len(u) < 65536, name
            pt[g] = [nv, len(u), ni, len(ix)]; nv += len(u); ni += len(ix); V_.append(u); I_.append(ix.astype('<u2'))
        b = np.concatenate(V_).tobytes() + np.concatenate(I_).tobytes(); open(f'{OUT}/guns/{name}.bin', 'wb').write(b); J[name] = dict(nv=nv, parts=pt, meta=meta); total += len(b)
        print(name, tot, '->', {k: len(v) // 3 for k, v in res.items()}, len(b) // 1024, 'KB', flush=True)
    json.dump({k: J[k] for k in ALL if k in J}, open(fj, 'w')); print(total // 1024, 'KB')
