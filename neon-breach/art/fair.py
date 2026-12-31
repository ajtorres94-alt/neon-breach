"""The fairground, the hospital and the roofs -> client/models/fair.bin + fair.json. Same vertices as scenes.py; front is +z, standing on y = 0."""
import json, math, os, sys
import numpy as np, bpy, bmesh
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car, props
from car import obj, cyl, TRIM, GLASS, LAMP
from props import lathe, tubep
from bigprops import bar, BLK, STEEL
from scenes import text, rot, grubby
from infected import clear, co, setco, C, OUT, TMP
from story import T, at, b, lump, W, DW
from sculpt import sculpt, horse
_lathe = lathe
def lathe(name, prof, *a, **k):                                                    # bottom, out, up and in again, so the outside is the outside
    A = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(prof, prof[1:] + prof[:1])); return _lathe(name, prof if A > 0 else prof[::-1], *a, **k)
I = Matrix(); RED, CREAM, TEAL, GOLD, NAVY = (.42, .05, .04), (.62, .56, .42), (.05, .24, .25), (.52, .34, .07), (.05, .07, .16); WARM = (1, .62, .22); GAL = (.36, .37, .38); WHITE = (.60, .61, .59)
def tube(p, r=.03, c=STEEL, n=10, cls=TRIM): tubep('t', [tuple(q) for q in p], r, cls, c, n)
def ring(r, y, k=.03, c=STEEL, n=28, axis='Y', at_=(0, 0, 0)):
    P = [(math.cos(a / n * math.tau) * r, math.sin(a / n * math.tau) * r) for a in range(n + 1)]; x, _, z = at_; tube([(x + p, y, z + q) if axis == 'Y' else (x + p, y + q, z) for p, q in P], k, c, 6)
def globe(x, y, z, r=.05, c=WARM, seg=12): lathe('g', [(0, y - r), (r * .62, y - r * .78), (r * .95, y - r * .3), (r * .95, y + r * .3), (r * .62, y + r * .78), (0, y + r)], seg, LAMP, c); p = co(car.parts[-1]); p[:, 0] += x; p[:, 2] += z; setco(car.parts[-1], p)
def moved(n0, M):
    A = np.array(M)
    for o in car.parts[n0:]: setco(o, co(o) @ A[:3, :3].T + A[:3, 3])
def awning(w, z0, z1, y0, y1, cs, n=12, valance=.24):                              # striped canvas, sloping down to the front
    for k in range(n):
        x = -w / 2 + w * (k + .5) / n; a = math.atan2(y0 - y1, z1 - z0); b(I, (w / n + .002, .025, math.hypot(z1 - z0, y1 - y0)), (x, (y0 + y1) / 2, (z0 + z1) / 2), cs[k % 2], .004, 1, rot(a, 'X')); b(I, (w / n * .92, valance, .02), (x, y1 - valance / 2, z1), cs[k % 2], .008, 1)
def stall():                                                                       # a game stall: counter, shelves of prizes, half of them gone
    w, d = 3.4, 2.2; b(I, (w, .95, .12), (0, .475, d / 2 - .1), CREAM, .01); b(I, (w + .15, .06, .5), (0, .98, d / 2 - .12), W, .012, 2)
    for k in range(9): b(I, (.19, .82, .02), (-1.52 + .38 * k, .47, d / 2 - .03), RED, .004)
    for s in (-1, 1): b(I, (.08, 2.6, .08), (s * w / 2, 1.3, d / 2 - .1), DW, .008); b(I, (.08, 3.0, .08), (s * w / 2, 1.5, -d / 2), DW, .008); b(I, (.05, 1.0, d - .1), (s * w / 2, .5, -.05), RED, .006)
    b(I, (w, 2.9, .05), (0, 1.45, -d / 2), NAVY, .006); awning(w + .3, -d / 2 - .05, d / 2 + .25, 3.05, 2.55, (RED, CREAM)); [b(I, (w - .2, .04, .3), (0, y, -d / 2 + .2), W, .006) for y in (1.2, 1.7, 2.2)]
    R = np.random.default_rng(5); cs = [(.45, .14, .20), (.16, .30, .42), (.50, .38, .08), (.20, .34, .14), (.36, .22, .42)]
    for y in (1.22, 1.72, 2.22):
        for x in np.arange(-1.45, 1.5, .32):
            if R.uniform() < .62: c = cs[R.integers(0, 5)]; M = T(x, y, -d / 2 + .2, R.uniform(-.4, .4)); lump(M, (.17, .18, .13), (0, .09, 0), c, .01, 9, 3, 6); lump(M, (.14, .13, .13), (0, .23, .01), c, .008, 9, 5, 6); [lump(M, (.05, .05, .03), (s * .06, .30, 0), c, .003, 9, 7, 4) for s in (-1, 1)]
    for k in range(3): [obj('can', cyl(.055, .15, (-.9 + .9 * k + q * .12, 1.09 + h * .152, .7), 'Y', 12), TRIM, (.42, .43, .44)) for h, qs in ((0, (-1, 0, 1)), (1, (-.5, .5))) for q in qs if (k, h) != (1, 1)]
    [globe(-1.6 + .4 * k, 2.62, d / 2 + .30, .045) for k in range(9)]; return 'vinyl'
def booth():                                                                       # ticket booth
    for s in (-1, 1): b(I, (.08, 2.5, 1.5), (s * .75, 1.25, 0), TEAL, .01)
    b(I, (1.5, 2.5, .08), (0, 1.25, -.75), TEAL, .01); b(I, (1.5, 1.05, .08), (0, .525, .75), TEAL, .01); b(I, (1.5, .42, .08), (0, 2.29, .75), TEAL, .01); b(I, (1.62, .05, .42), (0, 1.07, .8), W, .01, 2); obj('gl', car.box((1.4, 1.0, .015), (0, 1.58, .74)), GLASS, (.02, .03, .03), False); [b(I, (.05, 1.0, .06), (x, 1.58, .75), CREAM, .006) for x in (-.72, 0, .72)]
    lathe('rf', [(0, 3.35), (.12, 3.25), (.5, 2.95), (1.18, 2.55), (1.2, 2.48), (0, 2.48)], 40, TRIM, RED); lathe('fl', [(0, 3.32), (.05, 3.36), (.09, 3.44), (.05, 3.53), (0, 3.56)], 12, TRIM, GOLD); b(I, (1.3, .32, .05), (0, 2.31, .82), CREAM, .02, 2); text('TICKETS', .21, (0, 2.31, .85), I, RED, depth=.006); [b(I, (.5, .26, .02), (-.36 + .72 * k, .62, .80), CREAM, .006) for k in (0, 1)]; text('CASH ONLY', .07, (-.36, .62, .815), I, BLK, depth=.002); text('NO REFUNDS', .065, (.36, .62, .815), I, BLK, depth=.002); [globe(math.cos(a) * 1.12, 2.50, math.sin(a) * 1.12, .04) for a in np.arange(12) / 12 * math.tau]; return 'vinyl'
def arch():                                                                        # the park gate: spans 9 m
    for s in (-1, 1):
        b(I, (.9, 5.2, .9), (s * 4.4, 2.6, 0), CREAM, .03, 2); [b(I, (.94, .5, .94), (s * 4.4, y, 0), RED, .02) for y in (.26, 1.6, 2.9, 4.2)]; lathe('tp', [(0, 6.5), (.1, 6.3), (.35, 5.8), (.72, 5.35), (.74, 5.2), (0, 5.2)], 40, TRIM, TEAL); p = co(car.parts[-1]); p[:, 0] += s * 4.4; setco(car.parts[-1], p); [globe(s * 4.4 + q * .46, 1 + .55 * k, .47, .045) for q in (-1, 1) for k in range(8)]
    P = [(4.4 * math.cos(a), 4.6 + 1.5 * math.sin(a), 0) for a in np.linspace(0, math.pi, 15)]
    for p, q in zip(P, P[1:]): d = Vector(q) - Vector(p); m = (Vector(p) + Vector(q)) / 2; b(I, (d.length + .06, 1.15, .22), tuple(m), RED, .02, 1, rot(math.atan2(d.y, d.x), 'Z'))
    for r, k in ((.62, 1), (-.62, -1)): [globe(x * (1 + .09 * k), y + r * .95, .16, .05) for x, y, _ in P[1:-1]]
    for t, k in zip('LANTERN PARK', range(12)):
        a = math.pi * (1 - (k + 1.6) / 14.2); 
        if t != ' ': text(t, .74, (4.4 * math.cos(a), 4.62 + 1.5 * math.sin(a), .125), rot((a - math.pi / 2) * .42, 'Z'), CREAM, depth=.02)
    return 'vinyl'
def horse_a(): horse(I, (.60, .61, .58), CREAM, (.42, .05, .04), pose=0); return 'vinyl'                  # five horses; shared/underpass.js stands them on the carousel
def horse_b(): horse(I, (.050, .042, .040), (.025, .022, .022), TEAL, pose=1); return 'vinyl'
def horse_c(): horse(I, (.30, .145, .065), (.07, .04, .025), NAVY, pose=2); return 'vinyl'
def horse_d(): horse(I, (.33, .34, .35), (.60, .60, .58), (.30, .10, .24), pose=1); return 'vinyl'
def horse_e(): horse(I, (.52, .36, .17), (.64, .58, .44), (.12, .26, .12), pose=0); return 'vinyl'
def plank(z0, col, r=3.87, w=.285):                                                # a floor board cut to the round edge
    zs = np.linspace(z0, z0 + w, 4); e = [math.sqrt(max(.0004, r * r - z * z)) for z in zs]; bm = bmesh.new(); V = [[bm.verts.new((s * x, y, z)) for s, x, z in [(-1, x, z) for x, z in zip(e, zs)] + [(1, x, z) for x, z in zip(e[::-1], zs[::-1])]] for y in (.345, .366)]; n = 8
    bm.faces.new(V[1]); bm.faces.new(V[0][::-1]); [bm.faces.new((V[0][i], V[0][(i + 1) % n], V[1][(i + 1) % n], V[1][i])) for i in range(n)]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); obj('pl', bm, TRIM, col, False)
def carousel():                                                                    # 8 m across; it stopped with everybody on it
    [obj('bs', cyl(3.86, .02, (0, .34, 0), 'Y', 72), TRIM, DW), [plank(z, tuple(c * (.85 + .3 * (k % 3) / 2) for c in W)) for k, z in enumerate(np.arange(-3.84, 3.70, .295))]]; lathe('rim', [(3.86, .35), (3.94, .30), (3.94, .12), (3.86, .07)], 72, TRIM, RED); [b(I, (.44, 3.0, .10), (math.sin(q) * 1.08, 1.9, math.cos(q) * 1.08), CREAM, .008, 1, rot(q, 'Y')) for q in np.arange(16) / 16 * math.tau]; [obj('mir', car.box((.34, 1.5, .02), (0, 0, 0)), GLASS, (.10, .11, .12), False) or setco(car.parts[-1], co(car.parts[-1]) @ np.array(rot(a, 'Y'))[:3, :3].T + C(math.sin(a) * 1.15, 1.9, math.cos(a) * 1.15)) for a in np.arange(8) / 8 * math.tau]
    lathe('rf', [(0, 5.2), (.2, 5.0), (1.6, 4.3), (4.0, 3.55), (4.05, 3.45), (4.0, 3.2), (3.9, 3.2), (3.9, 3.42), (0, 3.5)], 60, TRIM, RED)
    for k in range(12): a = k / 12 * math.tau; tube([(math.cos(a) * 1.5, 4.36, math.sin(a) * 1.5), (math.cos(a) * 4.02, 3.58, math.sin(a) * 4.02)], .06, CREAM, 5); lump(T(math.cos(a) * 4.0, 3.32, math.sin(a) * 4.0, -a + math.pi / 2), (.7, .36, .06), (0, 0, 0), GOLD if k % 2 else TEAL, .01, 5, k, 6); globe(math.cos(a + .13) * 4.05, 3.18, math.sin(a + .13) * 4.05, .05)
    lathe('fin', [(0, 5.15), (.1, 5.25), (.16, 5.42), (.08, 5.6), (0, 5.75)], 12, TRIM, GOLD); return 'vinyl'
def ferris():                                                                      # the big wheel, dark but for a few lamps: 17 m
    H, r = 9.2, 7.6
    for z in (-.9, .9):
        ring(r, H, .09, WHITE, 36, 'Z', (0, 0, z)); ring(r * .82, H, .05, WHITE, 36, 'Z', (0, 0, z)); [tube([(0, H, z * 1.0), (math.cos(a) * r, H + math.sin(a) * r, z)], .045, WHITE, 5) for a in np.arange(18) / 18 * math.tau]; [tube([(s * 4.2, 0, z * 2.1), (0, H, z * 1.35)], .15, RED, 8) for s in (-1, 1)]; tube([(-2.5, 3.7, z * 1.85), (2.5, 3.7, z * 1.85)], .08, RED, 6)
    obj('hub', cyl(.55, 2.9, (0, H, 0), 'Z', 20), TRIM, GOLD)
    for k in range(12):
        a = (k + .3) / 12 * math.tau; x, y = math.cos(a) * r, H + math.sin(a) * r; tube([(x, y, -.95), (x, y, .95)], .05, STEEL, 6); c = (RED, TEAL, GOLD)[k % 3]; M = T(x, y - 1.35, 0) @ rot(.12 * math.sin(k * 3), 'Z'); [tube([at(M, (s * .55, .45, 0)), at(M, (0, 1.35, 0))], .03, STEEL, 5) for s in (-1, 1)]; b(M, (1.25, .55, 1.3), (0, .2, 0), c, .08, 3); b(M, (1.05, .04, 1.1), (0, .485, 0), BLK, .01); b(M, (1.4, .06, 1.4), (0, 1.25, 0), CREAM, .03, 2)
        if k % 3 == 0: globe(math.cos(a + .2) * r, H + math.sin(a + .2) * r, 1.02, .11)
    return 'vinyl'
def bumper():
    lump(I, (1.10, .42, 1.62), (0, .36, 0), TEAL, .01, 3, 2, 17); b(I, (1.28, .20, 1.82), (0, .24, 0), BLK, .09, 4); b(I, (.72, .10, .62), (0, .56, -.08), (.06, .05, .05), .04, 3); b(I, (.76, .52, .14), (0, .74, -.50), (.30, .05, .04), .05, 3, rot(-.15, 'X')); b(I, (.92, .16, .5), (0, .60, .48), TEAL, .06, 3); tube([(0, .60, .28), (0, .82, .16)], .022, BLK); ring(.15, .84, .018, BLK, 18, 'Y', (0, 0, .13)); tube([(0, .6, -.66), (0, 2.75, -.80)], .018, STEEL); b(I, (.14, .05, .3), (0, 2.76, -.80), BLK, .01); [obj('hl', cyl(.075, .05, (s * .30, .50, .80), 'Z', 16), LAMP if s > 0 else TRIM, (.9, .75, .4) if s > 0 else WHITE) for s in (-1, 1)]; text('7', .30, (0, .705, .48), rot(-math.pi / 2, 'X'), CREAM, depth=.004); return 'vinyl'
def boatride():                                                                     # a lantern boat off its rails, 3.4 m
    P = np.linspace(-1, 1, 15); n0 = len(car.parts); lump(I, (1.15, .55, 3.3), (0, .34, 0), RED, .01, 3, 2, 17); o = car.parts[-1]; q = co(o); k = np.abs(q[:, 2]) / 1.65; q[:, 0] *= 1 - .75 * k ** 2.6; q[:, 1] += .32 * k ** 3; setco(o, q); b(I, (.86, .30, 2.2), (0, .52, 0), BLK, .05, 2); [b(I, (.84, .07, .38), (0, .60, z), W, .02, 2) for z in (-.55, .45)]; [b(I, (.84, .42, .06), (0, .84, z - .2), W, .02, 2) for z in (-.55, .45)]
    for z in (1.55, -1.55): tube([(0, .78, z), (0, 1.55, z * 1.08), (0, 1.85, z * .92), (0, 1.80, z * .82)], .035, GOLD); lathe('ln', [(0, 1.75), (.10, 1.72), (.15, 1.58), (.13, 1.44), (.07, 1.40), (0, 1.40)], 14, LAMP if z > 0 else TRIM, (1, .45, .15) if z > 0 else (.36, .20, .12)); p = co(car.parts[-1]); p[:, 2] += z * .82; setco(car.parts[-1], p)
    tube([(s, .72 + .3 * abs(p) ** 3, 0) for s, p in ()] or [(.58, .62, -.9), (.60, .62, 0), (.58, .62, .9)], .03, GOLD); tube([(-.58, .62, -.9), (-.60, .62, 0), (-.58, .62, .9)], .03, GOLD); return 'vinyl'
def striker():                                                                      # test your strength
    b(I, (.62, 4.4, .16), (0, 2.5, -.3), CREAM, .02, 2); b(I, (.10, 4.0, .03), (0, 2.5, -.205), BLK, .004); [b(I, (.30, .02, .01), (.12, .8 + .42 * k, -.212), RED, .002) for k in range(9)]; obj('bell', cyl(.22, .10, (0, 4.85, -.24), 'Z', 24), TRIM, GOLD); obj('puck', cyl(.05, .04, (0, 1.9, -.18), 'Z', 14), TRIM, RED); b(I, (1.1, .30, .95), (0, .15, 0), RED, .02, 2); obj('pad', cyl(.17, .10, (0, .35, .18), 'Y', 20), TRIM, BLK); [text(t, .10, (-.15, y, -.21), I, NAVY, depth=.003) for t, y in (('WEAK', 1.15), ('OK', 2.0), ('BRAVE', 2.9), ('HERO', 3.9))]; M = T(.78, .06, .4, .5) @ rot(math.pi / 2, 'Z'); tube([at(M, (0, -.5, 0)), at(M, (0, .5, 0))], .022, W); obj('hd', cyl(.10, .28, (0, 0, 0), 'X', 16), TRIM, DW); setco(car.parts[-1], co(car.parts[-1]) + C(*at(M, (0, .5, 0)))); [globe(s * .33, .9 + .44 * k, -.24, .04) for s in (-1, 1) for k in range(9)]; return 'vinyl'
def popcorn():
    b(I, (.86, .72, .60), (0, .72, 0), RED, .02, 2); b(I, (.92, .05, .66), (0, 1.10, 0), GOLD, .01); [b(I, (.04, .75, .04), (x * .40, 1.48, z * .27), GOLD, .006) for x in (-1, 1) for z in (-1, 1)]; obj('gl', car.box((.80, .72, .54), (0, 1.48, 0)), GLASS, (.10, .09, .06), False); lump(I, (.74, .24, .48), (0, 1.22, 0), (.62, .52, .24), .05, 16, 3, 13); awning(1.1, -.45, .5, 2.18, 2.0, (RED, CREAM), 8, .14); b(I, (.92, .04, .66), (0, 1.87, 0), GOLD, .01); text('POPCORN', .13, (0, .78, .305), I, CREAM, depth=.004)
    for s in (-1, 1): ring(.33, .34, .02, GOLD, 26, 'Z'); q = co(car.parts[-1]); setco(car.parts[-1], np.stack([q[:, 2] + s * .47, q[:, 1], q[:, 0] + .05], 1)); [tube([(s * .47, .34, .05), (s * .47, .34 + .32 * math.sin(a), .05 + .32 * math.cos(a))], .009, GOLD, 5) for a in np.arange(8) / 8 * math.tau]
    tube([(-.36, .85, -.3), (-.36, .92, -.75), (.36, .92, -.75), (.36, .85, -.3)], .02, BLK); return 'vinyl'
def truss(w=11.0, h=5.6):                                                           # over a stage: lamps, most of them dead
    def leg(p, q):
        p, q = Vector(p), Vector(q); d = (q - p); n = max(2, int(d.length / .55)); u = Vector((0, 0, 1)); v = d.normalized().cross(u); O = [(u * x + v * y) * .16 for x, y in ((1, 1), (1, -1), (-1, -1), (-1, 1))]; [tube([p + o, q + o], .022, GAL, 5) for o in O]; [tube([p + d * (k / n) + O[(k + j) % 4], p + d * ((k + 1) / n) + O[(k + j + 1) % 4]], .012, GAL, 4) for k in range(n) for j in (0, 2)]
    for s in (-1, 1): leg((s * w / 2, 0, 0), (s * w / 2, h, 0)); b(I, (.7, .05, .7), (s * w / 2, .025, 0), BLK, .01)
    leg((-w / 2, h, 0), (w / 2, h, 0))
    for k in range(8): x = -4.4 + 1.26 * k; M = T(x, h - .42, .1, .2 * math.sin(k * 2)) @ rot(.5 + .2 * math.sin(k * 5), 'X'); obj('can', cyl(.13, .36, (0, 0, 0), 'Z', 14, .10), TRIM, BLK); setco(car.parts[-1], co(car.parts[-1]) @ np.array(M)[:3, :3].T + np.array(M)[:3, 3]); obj('ls', cyl(.115, .02, (0, 0, .185), 'Z', 14), LAMP if k in (1, 4, 6) else TRIM, ((1, .3, .15), (.4, .6, 1), (1, .7, .3))[k % 3] if k in (1, 4, 6) else (.1, .1, .1)); setco(car.parts[-1], co(car.parts[-1]) @ np.array(M)[:3, :3].T + np.array(M)[:3, 3]); tube([(x, h - .16, 0), (x, h - .30, .08)], .015, BLK, 5)
    return 'vinyl'
def speakers():
    for y, h, r in ((0, 1.05, .40), (1.07, 1.05, .40), (2.14, .62, .22)):
        b(I, (1.05, h, .85), (0, y + h / 2, 0), (.035, .035, .038), .02, 2); obj('cone', cyl(r, .03, (0, y + h / 2, .43), 'Z', 26), TRIM, (.07, .07, .075)); obj('cap', cyl(r * .35, .05, (0, y + h / 2, .44), 'Z', 18), TRIM, (.02, .02, .02)); ring(r, y + h / 2, .018, STEEL, 26, 'Z', (0, 0, .44)); [obj('c', bpy_corner(s, y + v * h), TRIM, GAL) for s in (-1, 1) for v in (.03, .97)]
    return 'vinyl'
def bpy_corner(s, y): return car.box((.10, .07, .10), (s * .49, y, .39))
def drums():
    S = (.36, .05, .06)
    def dr(x, y, z, r, h, ax='Y', tilt=0): M = T(x, y, z) @ rot(tilt, 'X'); n = len(car.parts); obj('sh', cyl(r, h, (0, 0, 0), ax, 26), TRIM, S); obj('hd', cyl(r * .97, h + .012, (0, 0, 0), ax, 26), TRIM, (.58, .57, .53)); moved(n, M)
    dr(0, .30, .25, .30, .42, 'Z'); dr(-.24, .82, .25, .16, .20, 'Y', .3); dr(.18, .82, .25, .17, .22, 'Y', .3); dr(.62, .42, -.12, .21, .36); dr(-.55, .60, -.15, .18, .14); [tube([(x, 0, z), (x, h, z)], .012, STEEL, 6) for x, z, h in ((-.85, .15, .92), (-.55, .6, 1.25), (.70, .5, 1.2), (-.55, -.15, .55))]
    for x, y, z, r, t in ((-.85, .93, .15, .19, .05), (-.55, 1.25, .6, .24, .25), (.70, 1.2, .5, .26, .3)): n = len(car.parts); lathe('cy', [(0, .02), (.04, .02), (r, 0), (r, -.004), (0, .012)], 26, TRIM, GOLD); moved(n, T(x, y, z) @ rot(t, 'X'))
    obj('st', cyl(.17, .08, (0, .52, -.55), 'Y', 18), TRIM, BLK); tube([(0, 0, -.55), (0, .5, -.55)], .025, STEEL); return 'vinyl'
def bale(M, s, seed):
    b(M, s, (0, 0, 0), (.40, .29, .10), .045, 2); R = np.random.default_rng(seed)
    for _ in range(150):                                                              # stalks lying every way on its faces
        a = R.integers(0, 3); q = [R.uniform(-.5, .5) * v for v in s]; q[a] = (s[a] / 2 + .002) * R.choice((-1, 1)); d = R.normal(0, .07, 3); d[a] = R.normal(0, .012); c = R.uniform(.7, 1.35); tube([at(M, q), at(M, [u + v for u, v in zip(q, d)])], .005, (.44 * c, .33 * c, .12 * c), 3)
def hay():                                                                          # a stack of bales, 2.4 x 1.2 x 1.4
    for x, y, z, a in ((-.62, 0, 0, .03), (.62, 0, .02, -.04), (-.3, .46, 0, .06), (.86, .46, .0, 1.55), (-.55, .92, .03, -.1)): M = T(x, y + .23, z, a); bale(M, (1.16, .45, .98 if y < .4 else .62), int(9 * x + 20 * y) % 13 + 2); [tube([at(M, (q, .23, -.30)), at(M, (q, .23, .30)), at(M, (q, .2, .32)), ], .007, (.30, .10, .04), 5) for q in (-.3, .3)]
    R = np.random.default_rng(2); [tube([(x, .012, z), (x + R.normal() * .10, .02, z + R.normal() * .10)], .006, (.42, .32, .12), 3) for x, z in R.normal(0, .75, (60, 2))]; return 'wood2'
def motelsign():                                                                    # 7 m of dead neon
    [obj('p', cyl(.13, 6.6, (s * .9, 3.3, 0), 'Y', 14), TRIM, GAL) for s in (-1, 1)]; b(I, (3.8, 1.5, .4), (0, 5.6, 0), NAVY, .05, 2); b(I, (3.96, .10, .44), (0, 6.36, 0), RED, .02); b(I, (3.96, .10, .44), (0, 4.84, 0), RED, .02); b(I, (2.6, .62, .34), (0, 4.45, 0), CREAM, .03, 2)
    for s in (-1, 1): R = rot(0 if s > 0 else math.pi, 'Y'); text('MOONRISE', .56, (0, 5.80, s * .205), R, (1, .30, .35), LAMP, .012); text('MOTOR COURT', .28, (0, 5.20, s * .205), R, (.50, .46, .36), depth=.01); text('NO VACANCY', .30, (0, 4.45, s * .175), R, RED, depth=.01)
    n = len(car.parts); lathe('mn', [(0, 0), (.42, 0), (.42, .12), (0, .12)], 28, LAMP, (1, .82, .42)); moved(n, T(1.35, 6.85, -.06) @ rot(math.pi / 2, 'X')); return 'vinyl'
def vending():
    b(I, (.95, 1.85, .78), (0, .97, 0), (.36, .05, .05), .03, 3); obj('fr', car.box((.60, 1.15, .012), (-.12, 1.20, .392)), GLASS, (.10, .14, .16), False); R = np.random.default_rng(6); [b(I, (.10, .16, .02), (-.36 + .12 * k, .78 + .22 * j, .386), [(.45, .10, .06), (.08, .25, .40), (.40, .32, .06), (.10, .34, .14)][R.integers(0, 4)], .006) for j in range(5) for k in range(5) if R.uniform() < .55]; b(I, (.18, .5, .02), (.34, 1.3, .395), BLK, .006); b(I, (.55, .16, .03), (-.10, .42, .39), BLK, .01); obj('lt', car.box((.60, .05, .02), (-.12, 1.82, .395)), LAMP, (.7, .9, 1)); [b(I, (.10, .08, .10), (s * .38, .04, z), BLK, .006) for s in (-1, 1) for z in (-.3, .3)]; return 'vinyl'
def coaster():                                                                      # 7 m of wooden trestle, 6 m high, with the track on it (runs along x)
    for x in (-3.5, 0, 3.5):
        [tube([(x, 0, s * 1.7), (x, 6, s * .95)], .10, (.40, .38, .33), 6) for s in (-1, 1)]; [b(I, (.08, .16, 2.2 + 1.4 * (1 - y / 6)), (x, y, 0), CREAM, .008) for y in (1.6, 3.4, 5.2, 5.95)]; [tube([(x, y, s * (1.7 - .125 * y)), (x, y + 1.75, -s * (1.7 - .125 * (y + 1.75)))], .045, CREAM, 5) for y in (1.6, 3.4) for s in (-1, 1)]
    for x in (-3.5, 0): [tube([(x, y, s * (1.7 - .125 * y)), (x + 3.5, y + 1.8, s * (1.7 - .125 * (y + 1.8)))], .05, CREAM, 5) for y in (0, 1.6, 3.4) for s in (-1, 1)]
    for s in (-1, 1): b(I, (7.1, .22, .16), (0, 6.12, s * .62), (.40, .38, .33), .01); b(I, (7.1, .06, .09), (0, 6.32, s * .55), RED, .008)
    [b(I, (.16, .09, 2.1), (-3.3 + .6 * k, 6.27, 0), DW, .008) for k in range(12)]; [tube([(-3.5, 7.2, s * 1.1), (3.5, 7.2, s * 1.1)], .03, GAL, 5) for s in (-1, 1)]; [tube([(x, 6.2, s * 1.0), (x, 7.2, s * 1.1)], .03, GAL, 5) for x in (-3.5, 0, 3.5) for s in (-1, 1)]; return 'wood2'
def coastercar():
    lump(I, (1.12, .55, 2.2), (0, .55, 0), RED, .01, 3, 2, 15); lump(I, (1.0, .40, .8), (0, .62, .95), GOLD, .01, 3, 5, 13); b(I, (.86, .30, 1.5), (0, .72, -.15), BLK, .04, 2); [b(I, (.84, .12, .45), (0, .66, z), (.10, .05, .04), .04, 3) for z in (-.55, .2)]; [b(I, (.84, .60, .12), (0, .98, z - .26), (.10, .05, .04), .05, 3) for z in (-.55, .2)]; [tube([(-.4, .92, z), (-.38, 1.02, z + .22), (.38, 1.02, z + .22), (.4, .92, z)], .025, STEEL) for z in (-.42, .33)]; [obj('wh', cyl(.13, .08, (s * .55, .15, z), 'X', 18), TRIM, BLK) for s in (-1, 1) for z in (-.8, .8)]; b(I, (.9, .12, 2.0), (0, .26, 0), STEEL, .02); return 'vinyl'
def acunit():                                                                       # roof plant, 2.4 x 1.3 x 1.4
    b(I, (2.4, 1.15, 1.4), (0, .70, 0), GAL, .02, 2); [b(I, (.1, .14, 1.5), (s * .95, .07, 0), BLK, .008) for s in (-1, 1)]
    for s in (-1, 1): obj('fan', cyl(.46, .10, (s * .58, 1.32, 0), 'Y', 26), TRIM, (.22, .23, .24)); obj('dk', cyl(.40, .02, (s * .58, 1.375, 0), 'Y', 26), TRIM, (.03, .03, .035)); [tube([(s * .58 - .4 * math.cos(a), 1.39, -.4 * math.sin(a)), (s * .58 + .4 * math.cos(a), 1.39, .4 * math.sin(a))], .008, STEEL, 4) for a in np.arange(8) / 8 * math.pi]
    for y in np.arange(.28, 1.2, .085): b(I, (2.1, .03, .03), (0, y, .71), (.24, .25, .26), .004, 1, rot(.5, 'X')); b(I, (2.1, .03, .03), (0, y, -.71), (.24, .25, .26), .004, 1, rot(-.5, 'X'))
    tube([(1.2, .4, .3), (1.5, .4, .3), (1.55, .05, .3)], .05, (.45, .30, .14)); return 'vinyl'
def tank():                                                                         # a wooden water tank on legs, 6 m
    lathe('tk', [(0, 2.2), (1.30, 2.2), (1.34, 2.3), (1.38, 3.4), (1.34, 4.6), (1.28, 4.65), (0, 4.65)], 26, TRIM, W); lathe('rf', [(0, 5.55), (.1, 5.5), (1.5, 4.68), (1.5, 4.62), (0, 4.62)], 26, TRIM, DW); [ring(1.385 - .01 * abs(k - 3), 2.45 + .34 * k, .018, BLK, 26) for k in range(7)]; [tube([(math.cos(a) * 1.355, 2.22, math.sin(a) * 1.355), (math.cos(a) * 1.385, 3.4, math.sin(a) * 1.385), (math.cos(a) * 1.35, 4.62, math.sin(a) * 1.35)], .012, DW, 4) for a in np.arange(26) / 26 * math.tau]
    Q = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for k, (x, z) in enumerate(Q): X, Z = Q[(k + 1) % 4]; b(I, (.16, 2.2, .16), (x * .95, 1.1, z * .95), STEEL, .01); tube([(x * .95, .2, z * .95), (X * .95, 2.0, Z * .95)], .03, STEEL, 5); tube([(x * .95, 2.0, z * .95), (X * .95, .2, Z * .95)], .03, STEEL, 5); b(I, (2.1 if z == Z else .14, .16, .14 if z == Z else 2.1), ((x + X) / 2 * .95, 2.12, (z + Z) / 2 * .95), STEEL, .01)
    return 'wood2'
def skylight(): b(I, (2.4, .35, 1.6), (0, .175, 0), GAL, .02, 2); [obj('gl', car.box((2.3, .03, .95), (0, 0, 0)), GLASS, (.10, .10, .07), False) or setco(car.parts[-1], co(car.parts[-1]) @ np.array(rot(s * .5, 'X'))[:3, :3].T + C(0, .57, s * .39)) for s in (-1, 1)]; [b(I, (.05, .05, .95), (x, .59, s * .39), GAL, .006, 1, rot(s * .5, 'X')) for x in (-1.15, -.4, .4, 1.15) for s in (-1, 1)]; b(I, (2.4, .08, .10), (0, .82, 0), GAL, .01); return 'vinyl'
def ivstand(): [tube([(0, .10, 0), (math.cos(a) * .28, .06, math.sin(a) * .28)], .016, STEEL, 6) for a in np.arange(5) / 5 * math.tau]; tube([(0, .08, 0), (0, 1.95, 0)], .014, STEEL); tube([(-.16, 1.90, 0), (0, 1.95, 0), (.16, 1.90, 0)], .010, STEEL, 6); lump(I, (.13, .22, .04), (-.15, 1.76, 0), (.50, .54, .52), .01, 6, 4, 7); lump(I, (.12, .20, .04), (.15, 1.77, 0), (.36, .05, .04), .01, 6, 5, 7); tube([(-.15, 1.65, 0), (-.10, 1.1, .08), (.12, .7, .10), (.20, .45, .16)], .005, (.5, .5, .48), 4); return 'vinyl'
def wheelchair():
    for s in (-1, 1): ring(.30, .31, .018, BLK, 28, 'Z'); q = co(car.parts[-1]); setco(car.parts[-1], np.stack([q[:, 2] + s * .30, q[:, 1], q[:, 0] - .10], 1)); [tube([(s * .30, .31, -.10), (s * .30, .31 + .29 * math.sin(a), -.10 + .29 * math.cos(a))], .004, STEEL, 4) for a in np.arange(12) / 12 * math.tau]; obj('fw', cyl(.09, .03, (s * .24, .09, .38), 'X', 16), TRIM, BLK); tube([(s * .24, .94, -.36), (s * .24, .90, -.24), (s * .24, .14, -.20)], .014, STEEL); tube([(s * .24, .48, -.22), (s * .24, .48, .26), (s * .22, .16, .46)], .014, STEEL); tube([(s * .25, .70, -.22), (s * .25, .70, .14), (s * .25, .48, .16)], .014, STEEL); b(I, (.05, .03, .30), (s * .25, .72, -.04), BLK, .01, 2); b(I, (.15, .02, .20), (s * .12, .13, .52), BLK, .006)
    lump(I, (.44, .06, .44), (0, .49, .02), (.06, .10, .17), .01, 5, 3, 9); lump(I, (.44, .44, .05), (0, .72, -.23), (.06, .10, .17), .01, 5, 4, 9); return 'vinyl'
def hbed():                                                                         # a hospital bed with its back raised, 1 x 2.1 m
    b(I, (.92, .08, 2.0), (0, .42, 0), GAL, .02, 2); lump(I, (.86, .13, 1.25), (0, .54, .36), (.46, .50, .49), .02, 4, 2, 15); n = len(car.parts); lump(I, (.86, .13, .80), (0, 0, 0), (.46, .50, .49), .02, 4, 3, 13); lump(I, (.56, .13, .34), (0, .12, -.18), (.56, .57, .54), .03, 5, 4, 9); moved(n, T(0, .72, -.60) @ rot(.62, 'X')); lump(I, (.94, .10, .95), (.04, .60, .48), (.22, .33, .34), .07, 5, 6, 17)
    for z, h in ((-1.02, 1.05), (1.02, .85)): b(I, (.92, .42, .04), (0, h - .22, z), (.50, .46, .36), .03, 3); [tube([(s * .43, .12, z), (s * .43, h, z)], .020, STEEL) for s in (-1, 1)]; [obj('wh', cyl(.075, .04, (s * .43, .075, z * .96), 'X', 16), TRIM, BLK) for s in (-1, 1)]
    for s in (-1, 1): tube([(s * .47, .50, -.35), (s * .47, .82, -.30), (s * .47, .82, .30), (s * .47, .50, .35)], .014, STEEL); tube([(s * .47, .66, -.33), (s * .47, .66, .33)], .010, STEEL, 6)
    b(I, (.22, .16, .02), (.1, .72, 1.05), WHITE, .003); return 'vinyl'
def scaffold():                                                                      # 3 x 1.2, 4.4 m high: two lifts, scenery only
    for x in (-1.5, 1.5):
        for z in (-.6, .6): tube([(x, 0, z), (x, 4.4, z)], .026, GAL, 7); obj('ft', cyl(.09, .02, (x, .01, z), 'Y', 12), TRIM, STEEL)
        [tube([(x, y, -.6), (x, y, .6)], .02, GAL, 6) for y in (.4, 1.0, 1.95, 2.9, 3.85)]
    [tube([(-1.5, y, z), (1.5, y, z)], .02, GAL, 6) for y in (.4, 1.95, 3.85) for z in (-.6, .6)]; [tube([(-1.5, .4, z), (1.5, 1.95, z)], .018, GAL, 6) for z in (-.6, .6)]; [tube([(1.5, 1.95, z), (-1.5, 3.85, z)], .018, GAL, 6) for z in (-.6, .6)]; [b(I, (3.1, .05, .23), (0, y + .05, -.46 + .235 * k), W, .006) for y in (1.95, 3.85) for k in range(5) if (k, y) != (3, 3.85)]; [tube([(-1.5, y, .6), (1.5, y, .6)], .016, GAL, 6) for y in (2.45, 2.9)]; return 'vinyl'
def pad():                                                                            # helipad: a painted deck with an H on it, 11 m across, 6 cm high
    [b(I, (.66, .012, .30), (math.cos(a) * 4.86, .056, math.sin(a) * 4.86), (.62, .58, .20), .002, 1, rot(-a + math.pi / 2, 'Y')) for a in np.arange(48) / 48 * math.tau]; [b(I, (.55, .012, 3.4), (s * 1.05, .056, 0), WHITE, .002) for s in (-1, 1)]; b(I, (1.6, .012, .55), (0, .056, 0), WHITE, .002); [globe(math.cos(a) * 5.35, .09, math.sin(a) * 5.35, .07, (.2, 1, .35)) for a in np.arange(12) / 12 * math.tau]; return 'vinyl'
ALL = (stall, booth, arch, carousel, horse_a, horse_b, horse_c, horse_d, horse_e, ferris, bumper, boatride, striker, popcorn, truss, speakers, drums, hay, motelsign, vending, coaster, coastercar, acunit, tank, skylight, ivstand, wheelchair, hbed, scaffold, pad)
if __name__ == '__main__':
    os.makedirs(TMP, exist_ok=True); only = sys.argv[1:]; J = f'{OUT}/fair.json'; B = f'{OUT}/fair.bin'; old = {}
    if only and os.path.exists(J): d = json.load(open(J)); raw = open(B, 'rb').read(); old = {k: (raw[v[0] * 20:(v[0] + v[1]) * 20], v[2]) for k, v in d.items()}
    blob, idx, n = b'', {}, 0
    for f in ALL:
        k = f.__name__
        if only and k not in only and k in old: r, bb = old[k]; c = len(r) // 20
        else: clear(); car.parts.clear(); kind = f(); props.AO_DIST = .3; q = grubby(props.finish({'wood2': 'wood', 'vinyl': 'vinyl'}[kind]), .3); bb = [round(float(v), 3) for v in (*q['p'].min(0), *q['p'].max(0))]; r = q.tobytes(); c = len(q); print(k, c // 3, 'tris', bb, flush=True)
        idx[k] = [n, c, bb]; n += c; blob += r
    open(B, 'wb').write(blob); json.dump(idx, open(J, 'w')); print(len(blob) // 1024, 'KB')
