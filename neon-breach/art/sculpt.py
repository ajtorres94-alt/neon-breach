"""Rounded, organic shapes for the map models: strokes of balls melted together (voxel remesh, smoothed, reduced), and the carousel horse made of them."""
import math
import numpy as np, bpy, bmesh
from mathutils import Matrix, Vector
import car
from car import obj, TRIM
from props import tubep
from infected import co, setco, mod, C

def _ball(u=14, v=9):
    P = [(0, 1, 0)] + [(math.sin(a) * math.cos(b), math.cos(a), math.sin(a) * math.sin(b)) for a in np.linspace(0, math.pi, v + 1)[1:-1] for b in np.arange(u) / u * math.tau] + [(0, -1, 0)]; i = lambda r, k: 1 + r * u + k % u; n = len(P) - 1
    return np.array(P), np.array([(0, i(0, k + 1), i(0, k)) for k in range(u)] + [q for r in range(v - 2) for k in range(u) for q in ((i(r, k), i(r, k + 1), i(r + 1, k)), (i(r, k + 1), i(r + 1, k + 1), i(r + 1, k)))] + [(n, i(v - 2, k), i(v - 2, k + 1)) for k in range(u)])
BALL, BFACE = _ball()
def sculpt(name, strokes, col, voxel=.012, tris=1500, smooth=6, M=Matrix(), cls=TRIM, noise=None):
    """strokes: (points, radii, (sx, sy, sz)) - a rope of balls along the points, thick as the radii say, squashed by the last three."""
    V, F, off = [], [], 0
    for pts, rad, *sq in strokes:
        P = np.array(pts, float); r = np.array(rad if hasattr(rad, '__len__') else [rad] * len(P), float); q = np.array(sq[0] if sq else (1, 1, 1), float)
        if len(P) == 1: seq = [(P[0], r[0])]
        else:
            L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); n = max(2, int(L[-1] / max(.004, r.min() * .30)) + 1); t = np.linspace(0, L[-1], min(n, 90)); k = np.clip(np.searchsorted(L, t, 'right') - 1, 0, len(P) - 2); u = (t - L[k]) / np.maximum(L[k + 1] - L[k], 1e-6)
            A = lambda i: P[np.clip(i, 0, len(P) - 1)]; u_ = u[:, None]; p = .5 * (2 * A(k) + (A(k + 1) - A(k - 1)) * u_ + (2 * A(k - 1) - 5 * A(k) + 4 * A(k + 1) - A(k + 2)) * u_ ** 2 + (3 * A(k) - A(k - 1) - 3 * A(k + 1) + A(k + 2)) * u_ ** 3); w = u * u * (3 - 2 * u); seq = zip(p, r[k] * (1 - w) + r[k + 1] * w)
        for p, a in seq: V.append(BALL * (a * q) + p); F.append(BFACE + off); off += len(BALL)
    me = bpy.data.meshes.new(name); me.from_pydata(np.concatenate(V).tolist(), [], np.concatenate(F).tolist()); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o['cls'], o['col'] = cls, col; car.parts.append(o); mod(o, 'REMESH', mode='VOXEL', voxel_size=voxel); mod(o, 'SMOOTH', factor=.5, iterations=smooth); n = sum(len(f.vertices) - 2 for f in o.data.polygons)
    if n > tris: mod(o, 'DECIMATE', ratio=tris / n)
    if noise: noise(o)
    A = np.array(M); setco(o, co(o) @ A[:3, :3].T + A[:3, 3]); return o

GOLD, CREAM, BLK, DARK = (.52, .34, .07), (.62, .56, .42), (.03, .03, .032), (.055, .035, .025)
def horse(M, coat, mane=CREAM, cloth=(.42, .05, .04), saddle=(.20, .075, .03), pose=0):
    """A carved carousel jumper, 1.4 m nose to tail, on its brass pole. Faces +z; pose 0-2 changes the legs, the head and the tail."""
    at = lambda p: tuple(M @ Vector(p)); up = (0, .03, -.02)[pose]; mir = -1 if pose == 1 else 1
    N = lambda y, z: (0, y + up * max(0, (y - 1.4) / .4), z - .02 * (pose == 2))
    fore = {0: ([(.085, 1.18, .33), (.095, 1.02, .52), (.095, .985, .60), (.092, .83, .555), (.092, .745, .52), (.092, .70, .485)], [(-.085, 1.16, .33), (-.095, .97, .42), (-.095, .90, .455), (-.092, .77, .35), (-.092, .70, .275), (-.092, .665, .235)]),
            1: ([(.085, 1.18, .33), (.095, 1.05, .54), (.095, 1.01, .62), (.092, .86, .62), (.092, .78, .60), (.092, .735, .575)], [(-.085, 1.16, .33), (-.095, 1.0, .47), (-.095, .95, .53), (-.092, .80, .45), (-.092, .72, .39), (-.092, .68, .35)]),
            2: ([(.085, 1.18, .33), (.095, 1.04, .56), (.095, 1.0, .65), (.092, .92, .80), (.092, .87, .88), (.092, .83, .93)], [(-.085, 1.16, .33), (-.095, .95, .40), (-.095, .87, .42), (-.092, .73, .32), (-.092, .66, .25), (-.092, .625, .21)])}[pose]
    hind = {0: ([(.085, 1.20, -.36), (.105, 1.04, -.32), (.105, .90, -.50), (.10, .855, -.56), (.098, .70, -.595), (.098, .62, -.61), (.098, .575, -.585)], [(-.085, 1.20, -.36), (-.105, 1.05, -.38), (-.105, .95, -.60), (-.10, .915, -.67), (-.098, .78, -.78), (-.098, .715, -.835), (-.098, .67, -.845)]),
            1: ([(.085, 1.20, -.36), (.105, 1.03, -.26), (.105, .88, -.40), (.10, .83, -.46), (.098, .68, -.43), (.098, .60, -.41), (.098, .56, -.38)], [(-.085, 1.20, -.36), (-.105, 1.04, -.34), (-.105, .92, -.55), (-.10, .88, -.62), (-.098, .73, -.70), (-.098, .66, -.74), (-.098, .615, -.735)]),
            2: ([(.085, 1.20, -.36), (.105, 1.06, -.42), (.105, .97, -.66), (.10, .94, -.73), (.098, .82, -.87), (.098, .76, -.93), (.098, .715, -.95)], [(-.085, 1.20, -.36), (-.105, 1.05, -.38), (-.105, .94, -.60), (-.10, .90, -.67), (-.098, .76, -.77), (-.098, .69, -.82), (-.098, .645, -.825)])}[pose]
    S = [([(0, 1.29, -.42), (0, 1.27, -.30), (0, 1.235, -.12), (0, 1.23, .08), (0, 1.26, .27), (0, 1.29, .39)], [.150, .168, .158, .162, .168, .140], (.92, 1, 1)), ([(0, 1.20, -.06), (0, 1.17, .10)], [.12, .125]),
         ([(0, 1.30, .33), N(1.44, .45), N(1.58, .545), N(1.70, .60), N(1.785, .635)], [.150, .125, .098, .080, .072], (.72, 1, 1)),
         ([N(1.80, .66), N(1.765, .735), N(1.70, .82), N(1.635, .905), N(1.605, .945)], [.077, .068, .053, .043, .042], (.80, 1, 1)), ([N(1.735, .69), N(1.69, .75)], [.060, .046], (.86, 1, 1)), ([N(1.600, .945)], [.040], (1.0, .85, .8))]
    for s in (-1, 1): S += [([(s * .075, 1.27, -.36), (s * .09, 1.17, -.36)], [.125, .115], (.8, 1, 1)), ([(s * .08, 1.26, .32), (s * .085, 1.17, .34)], [.10, .085], (.75, 1, 1)), ([N(1.855, .640 ) if 0 else tuple(np.array(N(1.855, .640)) + (s * .036, 0, 0)), tuple(np.array(N(1.91, .635)) + (s * .043, 0, 0)), tuple(np.array(N(1.955, .645)) + (s * .043, 0, 0))], [.020, .019, .007], (.8, 1, .7)), ([tuple(np.array(N(1.79, .715)) + (s * .050, 0, 0))], [.018], (.6, .8, 1.2))]
    for L in fore: S.append(([(mir * x, y, z) for x, y, z in L], [.075, .052, .041, .026, .031, .029]))
    for L in hind: S.append(([(mir * x, y, z) for x, y, z in L], [.10, .080, .048, .042, .027, .033, .030]))
    sculpt('horse', S, coat, .0125, 3400, 5, M)
    for L in (*fore, *hind):                                                          # hooves
        a, b = Vector(L[-2]), Vector(L[-1]); d = (b - a).normalized(); a.x *= mir; b.x *= mir; d.x *= mir; tubep('hoof', [at(b - d * .010), at(b + d * .012), at(b + d * .048), at(b + d * .052)], [.029, .034, .041, .001], TRIM, DARK, 14)
    for s in (-1, 1):
        q = Vector(N(1.772, .752)) + Vector((s * .0525, 0, 0)); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=.0135, matrix=M @ Matrix.Translation(q)); obj('eye', bm, TRIM, (.012, .008, .006)); q = Vector(N(1.618, .965)) + Vector((s * .020, 0, 0)); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=.008, matrix=M @ Matrix.Translation(q)); obj('nos', bm, TRIM, BLK)
    # mane: locks off the crest that fall to one side and curl; the tail in long waves
    R = np.random.default_rng(3 + pose); K = []; side = mir
    for k, t in enumerate(np.linspace(0, 1, 11)):
        y, z = np.interp(t, (0, .3, .65, 1), (1.42, 1.60, 1.76, 1.88)), np.interp(t, (0, .3, .65, 1), (.30, .435, .535, .640)); y += up * max(0, (y - 1.4) / .4); l = .20 + .05 * R.uniform() - .05 * t; w = R.uniform(-.02, .02)
        K.append(([(0, y, z), (side * .055, y + .010, z - .015), (side * .092, y - l * .42, z - .030 + w), (side * .078, y - l * .8, z - .055 + w), (side * .098, y - l * 1.05, z - .030 + w)], [.026, .025, .021, .015, .005], (.8, 1, 1.05)))
    K += [([N(1.90, .665), N(1.905, .70), N(1.845, .745), N(1.80, .770)], [.022, .021, .016, .005])]
    sculpt('mane', K, mane, .0085, 1000, 2, M)
    sw = (.05, -.07, .02)[pose]; ln = (0, .06, -.04)[pose]; sculpt('tail', [([(0, 1.355, -.50), (dx * .3, 1.36, -.60), (dx + sw * .5, 1.22, -.70 - dz), (dx * 1.6 + sw, 1.02, -.68 - dz - ln), (dx * 1.2 + sw * 1.4, .84, -.75 - dz - ln), (dx * 1.8 + sw * 1.2, .74 + 2 * abs(dx), -.70 - dz - ln)], [.022, .032, .036, .034, .024, .006]) for dx, dz in ((0, 0), (.030, .02), (-.030, .015), (.012, .05))], mane, .010, 600, 2, M)
    # what it wears: a blanket with a gold edge, a saddle, a girth and breast strap with rosettes, a bridle and reins
    def ring(z, y0, rx, ry, r, col, n=30, lo=0, hi=math.tau, tilt=0): tubep('st', [at((math.sin(a) * rx, y0 + math.cos(a) * ry, z + tilt * math.cos(a))) for a in np.linspace(lo, hi, n)], r, TRIM, col, 7)
    def drape(z0, z1, off, a1, col, name, thick=.008):
        bm = bmesh.new(); G = [[bm.verts.new((math.sin(a) * (.152 + off), 1.236 + math.cos(a) * (.163 + off) + .035 * abs((z - (z0 + z1) / 2) / (z1 - z0) * 2) ** 2.5, z)) for a in np.linspace(-a1, a1, 25)] for z in np.linspace(z0, z1, 13)]; [bm.faces.new((G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1])) for i in range(12) for j in range(24)]; o = obj(name, bm, TRIM, col); mod(o, 'SOLIDIFY', thickness=thick, offset=1); A = np.array(M); setco(o, co(o) @ A[:3, :3].T + A[:3, 3])
        return [[at((math.sin(a) * (.158 + off), 1.236 + math.cos(a) * (.169 + off) + .035 * abs((z - (z0 + z1) / 2) / (z1 - z0) * 2) ** 2.5, z)) for a in np.linspace(-a1, a1, 25)] for z in (z0, z1)] + [[at((math.sin(a) * (.158 + off), 1.236 + math.cos(a) * (.169 + off) + .035 * abs((z - (z0 + z1) / 2) / (z1 - z0) * 2) ** 2.5, z)) for z in np.linspace(z0, z1, 9)] for a in (-a1, a1)]
    for e in drape(-.27, .20, .012, 1.95, cloth, 'blanket'): tubep('hem', e, .0085, TRIM, GOLD, 6)
    sculpt('saddle', [([(0, 1.49, -.20), (0, 1.455, -.12), (0, 1.435, -.02), (0, 1.45, .07), (0, 1.50, .125)], [.050, .058, .060, .050, .028], (1.75, .55, 1)), ([(-.10, 1.495, -.215), (0, 1.530, -.225), (.10, 1.495, -.215)], [.020, .026, .020]), ([(-.13, 1.40, -.02), (-.165, 1.27, 0), (-.168, 1.17, .02)], [.05, .055, .04], (.22, 1, 1.4)), ([(.13, 1.40, -.02), (.165, 1.27, 0), (.168, 1.17, .02)], [.05, .055, .04], (.22, 1, 1.4))], saddle, .010, 700, 4, M)
    ring(.055, 1.228, .182, .190, .011, saddle)
    for s in (-1, 1): tubep('sl', [at((s * .178, 1.20, .02)), at((s * .185, 1.06, .03))], .006, TRIM, saddle, 6); tubep('si', [at((s * .185 + q, 1.02 + r_, .03)) for q, r_ in ((0, .045), (.034, .0), (.034, -.035), (-.034, -.035), (-.034, 0), (0, .045))], .006, TRIM, GOLD, 7)
    tubep('breast', [at((math.sin(a) * .158, 1.275 - .055 * math.cos(a), .235 + .275 * math.cos(a))) for a in np.linspace(-1.75, 1.75, 25)], .012, TRIM, cloth, 8)
    from props import lathe
    for a in (-1.1, -.55, 0, .55, 1.1): p = Vector((math.sin(a) * .172, 1.275 - .055 * math.cos(a), .235 + .290 * math.cos(a))); n = Vector((math.sin(a), 0, math.cos(a))); tubep('ros', [at(p - n * .004), at(p + n * .004), at(p + n * .009), at(p + n * .012)], [.024, .024, .014, .001], TRIM, GOLD, 14)
    for (y, z, rx, ry, tl) in ((1.655, .885, .040, .050, .030), (1.762, .705, .064, .088, .035)): Y, Z = N(y, z)[1:]; tubep('br', [at((math.sin(a) * rx, Y + math.cos(a) * ry * .80, Z + math.cos(a) * ry * .62)) for a in np.linspace(0, math.tau, 23)], .0065, TRIM, cloth, 7)
    for s in (-1, 1): tubep('ck', [at((s * .062, *N(1.755, .70)[1:])), at((s * .052, *N(1.70, .80)[1:])), at((s * .042, *N(1.65, .885)[1:]))], .0055, TRIM, cloth, 6); tubep('rein', [at((s * .043, *N(1.640, .880)[1:])), at((s * .10, 1.58, .70)), at((s * .115, 1.52, .45)), at((s * .06, 1.515, .20)), at((0, 1.505, .13))], .0055, TRIM, cloth, 6)
    tubep('pole', [at((0, .35, .06)), at((0, 3.3, .06))], .021, TRIM, GOLD, 14); tubep('tw', [at((math.cos(t * 26) * .0235, .35 + 2.95 * t, .06 + math.sin(t * 26) * .0235)) for t in np.linspace(0, 1, 84)], .0055, TRIM, (.62, .44, .12), 4)
