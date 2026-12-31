"""What people left behind -> client/models/story.bin + story.json: the ammunition pile, luggage, bedding, candles, evacuation signs, furniture.
Same vertices as scenes.py; front is +z, standing on y = 0."""
import json, math, os, sys
import numpy as np, bpy, bmesh
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car, props
from car import obj, cyl, grid_box, PAINT, TRIM, GLASS, LAMP
from props import lathe, tubep
from bigprops import bar, BLK, STEEL
from scenes import text, SIDE, rot, grubby
from infected import clear, co, setco, mod, noise, fbm, sst, lerp, C, OUT, TMP
from sculpt import sculpt
W, DW = (.32, .215, .125), (.17, .11, .065); BRASS, COPPER = (.56, .38, .10), (.45, .20, .08); T = lambda x, y, z, a=0: Matrix.Translation((x, y, z)) @ rot(a, 'Y')
def at(M, p): return tuple(M @ Vector(p))
def b(M, s, p, col, r=.012, seg=1, R=None, cls=TRIM): return bar(s, at(M, p), cls, col, r, seg, M.to_3x3().to_4x4() @ (R or Matrix()))
def lump(M, s, p, col, amp=.03, f=6, seed=1, n=9):
    """A soft box: cushion, bag, padded seat. Rounded all the way (a superellipsoid), a little uneven, never creased."""
    n = max(11, n); o = obj('l', grid_box(np.linspace(-1, 1, n), np.linspace(-1, 1, n), np.linspace(-1, 1, n)), TRIM, col); u = co(o); u = np.sin(u * math.pi / 2 * .96) / math.sin(math.pi / 2 * .96); u = u / (np.abs(u) ** 5).sum(1)[:, None] ** .2; h = C(*s) / 2; q = u * h; k = min(1, min(s) / .12)
    w = np.stack([fbm(q + C(3 * d, d, 0), f * .6, 2, seed + d) - .5 for d in range(3)], 1); q += w * amp * 1.3 * k; A = np.array(M); setco(o, (q + C(*p)) @ A[:3, :3].T + A[:3, 3]); area = 2 * (s[0] * s[1] + s[1] * s[2] + s[0] * s[2]); want = 200 + 900 * math.sqrt(area); have = 12 * (n - 1) ** 2; (mod(o, 'DECIMATE', ratio=want / have) if have > want else None); return o
def round_(p, d, r=.0062, l=.05):
    d = Vector(d).normalized(); p = Vector(p); tubep('c', [tuple(p), tuple(p + d * l * .72)], r, TRIM, BRASS, 5); tubep('b', [tuple(p + d * l * .72), tuple(p + d * l)], [r * .72, r * .2], TRIM, COPPER, 5)
def ammopile():
    R = np.random.default_rng(4); H = lambda x, z: .20 * max(0, 1 - (x / .50) ** 2 - (z / .36) ** 2) ** .8
    H = lambda x, z: .19 * max(0, 1 - (x / .40) ** 2 - (z / .30) ** 2) ** .7; lathe('heap', [(0, 0), (.36, 0), (.33, .035), (.26, .085), (.17, .125), (.08, .15), (0, .155)], 26, TRIM, (.30, .19, .055)); o = car.parts[-1]; q = co(o); q[:, 2] *= .75; q[:, 1] += .02 * noise(q, 14, 3); setco(o, q)
    for i in range(210):                                                                                     # loose rounds, thickest in the middle
        a, d = R.uniform(0, math.tau), R.uniform(0, 1) ** .7; x, z = math.cos(a) * d * .43, math.sin(a) * d * .33; big = i % 5 == 0; round_((x, H(x, z) * .86 + .012, z), (R.normal(), R.normal() * .22, R.normal()), .0125 if big else .0095, .10 if big else .072)
    for x, y, z, a, tilt, c in ((-.24, .12, .08, .5, .25, (.36, .10, .06)), (.18, .19, -.05, -.3, .12, (.10, .17, .10)), (.02, .18, .16, 1.2, -.3, (.40, .33, .22)), (.34, .035, .20, .9, .0, (.36, .10, .06)), (-.12, .22, -.14, -.8, .2, (.40, .33, .22))):      # cartons, some torn open
        M = T(x, y, z, a) @ rot(tilt, 'X'); b(M, (.15, .055, .095), (0, 0, 0), c, .004); b(M, (.152, .018, .097), (0, .004, 0), tuple(v * 1.9 for v in c), .002); b(M, (.15, .003, .06), (0, .034, .058), tuple(v * .9 for v in c), .001, 1, rot(-.7, 'X')); [round_(at(M, (-.055 + .0185 * k, .026, -.02)), (0, 1, 0), .0066, .03) for k in range(7)]
    for x, z, a, y in ((.28, -.20, .4, .05), (.36, -.14, .7, .05), (-.42, -.10, -.5, .035), (-.20, .25, 1.4, .04), (.12, .30, .2, .03)):              # loaded magazines
        M = T(x, y, z, a) @ rot(math.pi / 2 - .1, 'X'); [b(M, (.062, .075, .026), (.010 * k * k * .5, -.075 + .073 * k, 0), (.045, .047, .05), .006, 2) for k in range(3)]; b(M, (.068, .012, .031), (0, -.115, 0), BLK, .003); round_(at(M, (-.01, .118, 0)), M.to_3x3() @ Vector((1, .1, 0)), .0066, .045)
    pts = [(-.42 + .028 * k, .012 + H(-.42 + .028 * k, .02 * math.sin(k * .35)) * .95, .06 + .13 * math.sin(k * .17)) for k in range(30)]                              # a belt over the top
    for p, q in zip(pts, pts[1:]): d = Vector(q) - Vector(p); round_(Vector(p) + Vector((0, .008, -.032)), (0, 0, 1), .0078, .068); bar((.012, .008, .014), (p[0], p[1] + .008, p[2] - .006), TRIM, (.10, .10, .10), .002)
    for k in range(9): a = k * .7; obj('sh', cyl(.0105, .062, (.44 + .10 * math.cos(a * 2.1), .012, .02 + .20 * math.sin(a)), 'X' if k % 2 else 'Z', 12), TRIM, (.42, .04, .03)); obj('sb', cyl(.0112, .014, (.44 + .10 * math.cos(a * 2.1) + (.026 if k % 2 else 0), .012, .02 + .20 * math.sin(a) + (0 if k % 2 else .026)), 'X' if k % 2 else 'Z', 12), TRIM, BRASS)
    return 'vinyl'
def case_(M, s, col, wheels=True):
    w, h, d = s; b(M, s, (0, h / 2 + .03, 0), col, .035, 3); b(M, (w + .006, .022, d + .006), (0, h * .55, 0), tuple(c * .5 for c in col), .004); [b(M, (.03, h - .05, d + .012), (q * w * .28, h / 2 + .03, 0), tuple(c * .6 for c in col), .004) for q in (-1, 1)]; tubep('h', [at(M, (-.08, h + .03, 0)), at(M, (-.07, h + .075, 0)), at(M, (.07, h + .075, 0)), at(M, (.08, h + .03, 0))], .011, TRIM, BLK, 8)
def trolley(M, s, col):       # a hard case on wheels: moulded ribs, corner guards, a zip all round, a pulled-out handle
    w, h, d = s; b(M, (w, h, d), (0, h / 2 + .045, 0), col, min(.05, d * .3), 5); dk = tuple(c * .55 for c in col); [b(M, (.022, h * .86, d + .010), (x, h / 2 + .045, 0), tuple(c * 1.15 for c in col), .008, 2) for x in np.linspace(-w * .36, w * .36, 6)]
    tubep('zip', [at(M, (math.copysign(abs(math.cos(a)) ** .35, math.cos(a)) * (w / 2 + .002), h / 2 + .045 + math.copysign(abs(math.sin(a)) ** .35, math.sin(a)) * (h / 2 + .002), 0)) for a in np.linspace(0, math.tau, 49)], .006, TRIM, BLK, 6)
    [lump(M, (.085, .085, d + .014), (x * (w / 2 - .036), y, 0), dk, .002, 5, 2, 7) for x in (-1, 1) for y in (.085, h + .005)]; [obj('wh', cyl(.026, .022, at(M, (x * (w / 2 - .06), .026, z * (d / 2 - .035))), 'X', 18), TRIM, BLK) for x in (-1, 1) for z in (-1, 1)]
    tubep('hd', [at(M, p) for p in ((-.085, h + .02, -d * .25), (-.085, h + .26, -d * .25), (-.070, h + .285, -d * .25), (.070, h + .285, -d * .25), (.085, h + .26, -d * .25), (.085, h + .02, -d * .25))], .0085, TRIM, STEEL, 9); tubep('gr', [at(M, p) for p in ((-.07, h + .042, .02), (-.05, h + .072, .02), (.05, h + .072, .02), (.07, h + .042, .02))], .011, TRIM, BLK, 9); b(M, (.055, .085, .004), (w * .30, h * .80, d / 2 + .012), (.55, .52, .44), .004, 2)
def suitcases():
    trolley(T(-.30, 0, 0, .3), (.46, .60, .24), (.075, .125, .21)); trolley(T(.22, 0, .10, -.25), (.38, .46, .21), (.34, .080, .055)); M = T(.05, .10, .55, .9)           # and an old leather one on its side
    b(M, (.55, .17, .40), (0, 0, 0), (.25, .135, .065), .028, 4); [b(M, (.036, .182, .412), (x, 0, 0), (.13, .065, .03), .008, 2) for x in (-.16, .16)]; [lump(M, (.07, .182, .07), (x * .245, 0, z * .17), (.13, .065, .03), .001, 5, 3, 7) for x in (-1, 1) for z in (-1, 1)]; tubep('hd', [at(M, p) for p in ((-.06, .01, .20), (-.05, .01, .245), (.05, .01, .245), (.06, .01, .20))], .010, TRIM, (.13, .065, .03), 9); [b(M, (.045, .035, .012), (x, .01, .206), BRASS, .003, 2) for x in (-.16, .16)]; return 'vinyl'
def spilled():                # an open case, everything it held thrown out
    M = T(0, 0, 0, .15); b(M, (.62, .09, .42), (0, .05, 0), (.22, .12, .07), .02, 2); b(M, (.62, .05, .42), (0, .20, -.30), (.22, .12, .07), .02, 2, rot(-1.15, 'X')); cs = [(.32, .33, .36), (.36, .08, .10), (.10, .18, .30), (.40, .36, .26), (.12, .22, .14)]
    for k, (x, z, w, d) in enumerate(((-.12, .02, .3, .26), (.16, .0, .24, .3), (.45, .28, .36, .26), (-.42, .42, .42, .3), (.12, .55, .3, .34))): lump(T(x, .10 if k < 2 else .025, z, k * 1.3), (w, .07 if k < 2 else .04, d), (0, 0, 0), cs[k], .05, 7, k + 3)
    b(T(.52, 0, -.05, .4), (.15, .012, .2), (0, .01, 0), (.30, .22, .12), .002); b(T(.52, 0, -.05, .4), (.12, .004, .17), (0, .018, 0), (.55, .52, .46), .001); [lump(T(-.35 + .12 * i, 0, .78 - .1 * i, .4 + i), (.09, .07, .24), (0, .04, 0), (.13, .08, .05), .01, 9, 11 + i) for i in (0, 1)]; return 'vinyl'
def backpack():
    lump(Matrix(), (.34, .46, .20), (0, .24, 0), (.12, .17, .10), .03, 5, 2, 13); lump(Matrix(), (.26, .22, .10), (0, .18, .13), (.10, .145, .085), .02, 6, 5); b(Matrix(), (.36, .10, .22), (0, .44, .01), (.09, .13, .075), .05, 3); obj('roll', cyl(.075, .42, (0, .54, -.02), 'X', 20), TRIM, (.25, .13, .06)); [b(Matrix(), (.025, .3, .012), (s * .08, .26, .187), BLK, .003) for s in (-1, 1)]; return 'vinyl'
def bed():                    # mattress on the floor with a sleeping bag
    lump(Matrix(), (.92, .17, 1.92), (0, .09, 0), (.36, .34, .30), .025, 3, 2, 17); lump(Matrix(), (.74, .12, 1.45), (.03, .21, .18), (.09, .13, .20), .07, 4, 8, 19); lump(Matrix(), (.55, .13, .34), (-.02, .23, -.72), (.42, .41, .38), .05, 5, 12, 11); b(T(.62, 0, -.4, .3), (.16, .03, .22), (0, .015, 0), (.30, .06, .05), .004); obj('cup', cyl(.04, .09, (.62, .045, -.05), 'Y', 16), TRIM, (.45, .45, .42)); return 'vinyl'
def candle(x, z, h, r=.03, y=0): lathe('c', [(0, y), (r * 1.25, y), (r * 1.05, y + .012), (r, y + h * .5), (r * .94, y + h), (r * .3, y + h - .008), (0, y + h - .01)], 16, TRIM, (.60, .55, .42)); p = co(car.parts[-1]); p[:, 0] += x; p[:, 2] += z; setco(car.parts[-1], p); lathe('f', [(0, y + h), (.007, y + h + .012), (.005, y + h + .03), (0, y + h + .045)], 8, LAMP, (1, .62, .18)); p = co(car.parts[-1]); p[:, 0] += x; p[:, 2] += z; setco(car.parts[-1], p)
def flowers(x, z, a, cs):
    M = T(x, .03, z, a)
    for i in range(7): e = (i - 3) * .07; tubep('s', [at(M, (0, 0, .16)), at(M, (e * .5, .02, 0)), at(M, (e, .05 + .02 * (i % 2), -.16))], .004, TRIM, (.07, .13, .04), 5); obj('fl', cyl(.03, .022, at(M, (e, .055 + .02 * (i % 2), -.17)), 'Y', 9, .014), TRIM, cs[i % len(cs)])
    b(M, (.13, .05, .17), (0, .02, .07), (.45, .43, .36), .02, 2)
def memorial():
    for x, z, h in ((-.30, .12, .11), (-.18, .24, .07), (-.03, .28, .15), (.12, .25, .06), (.26, .18, .12), (.36, .05, .08), (-.40, -.02, .06), (.03, .14, .05)): candle(x, z, h)
    for x, y, a, w in ((-.13, .17, .12, .26), (.17, .14, -.18, .20)): M = T(x, 0, -.06, a); b(M, (w, w * 1.25, .02), (0, y, 0), DW, .004, 1, rot(-.18, 'X')); b(M, (w * .8, w * 1.02, .004), (0, y + .002, .013), (.50, .47, .40), .001, 1, rot(-.18, 'X')); obj('hd', cyl(w * .15, .004, at(M, (0, y + w * .18, .012)), 'Z', 18), TRIM, (.16, .12, .10)); b(M, (w * .46, w * .34, .003), (0, y - w * .22, .024), (.16, .12, .10), .001, 1, rot(-.18, 'X'))
    flowers(-.42, .30, .5, [(.50, .05, .06), (.55, .52, .46)]); flowers(.42, .32, -.6, [(.55, .40, .05), (.45, .10, .20)]); lump(T(.40, 0, -.12, -.4), (.15, .17, .11), (0, .09, 0), (.28, .17, .09), .01, 9, 3); lump(T(.40, 0, -.12, -.4), (.12, .11, .11), (0, .21, .005), (.28, .17, .09), .008, 9, 5); [lump(T(.40, 0, -.12, -.4), (.045, .045, .03), (s * .05, .27, 0), (.26, .15, .08), .004, 9, 7) for s in (-1, 1)]; return 'vinyl'
def bodybag():
    o = lump(Matrix(), (.60, .30, 1.95), (0, .15, 0), (.05, .055, .06), .06, 3, 4, 23); p = co(o); k = 1 - .35 * sst(.5, 1, np.abs(p[:, 2]) / .97); p[:, 1] *= k; p[:, 0] *= .72 + .28 * k; setco(o, p); tubep('zip', [(0, float(.27 + .02 * math.sin(z * 5)) * (1 - .3 * abs(z)), z) for z in np.linspace(-.8, .8, 20)], .009, TRIM, (.42, .42, .42), 6); b(T(.12, .285, .55, .3), (.10, .004, .06), (0, 0, 0), (.60, .56, .40), .001); return 'vinyl'
def cart():                   # shopping cart
    w = .27; Z = (.48, .49, .5); tp = lambda p, r=.007, c=Z: tubep('w', p, r, TRIM, c, 6)
    A = [(-w, .52, -.42), (w, .52, -.42), (w * .8, .52, .40), (-w * .8, .52, .40)]; B = [(-w * 1.05, .98, -.46), (w * 1.05, .98, -.46), (w * .86, .90, .50), (-w * .86, .90, .50)]
    for P in (A, B): tp(P + P[:1], .010)
    for k in range(4):
        for t in np.linspace(0, 1, 8)[:-1]: m = lambda P: tuple(np.array(P[k]) * (1 - t) + np.array(P[(k + 1) % 4]) * t); tp([m(A), m(B)], .0045)
    for h in (.33, .66): tp([tuple(np.array(A[k % 4]) * (1 - h) + np.array(B[k % 4]) * h) for k in range(5)], .0045)
    for t in np.linspace(-.9, .9, 9): tp([(t * w, .52, -.42), (t * w * .8, .52, .40)], .0045)
    for s in (-1, 1): tp([(s * w * 1.05, .98, -.46), (s * w, 1.02, -.56)], .012); tp([(s * w, .52, -.40), (s * w * .95, .16, -.36), (s * w * .8, .16, .42), (s * w * .8, .40, .36)], .012); [obj('wh', cyl(.06, .03, (s * w * q, .06, z), 'X', 18), TRIM, BLK) for q, z in ((.95, -.36), (.8, .40))]
    obj('hd', cyl(.017, .56, (0, 1.02, -.56), 'X', 12), TRIM, (.42, .06, .05)); lump(Matrix(), (.34, .2, .5), (0, .64, -.02), (.10, .16, .28), .05, 6, 3); obj('w1', cyl(.05, .28, (-.1, .78, .12), 'Y', 14), TRIM, (.30, .42, .48)); bar((.2, .16, .16), (.09, .80, -.1), TRIM, (.38, .27, .15), .005); return 'vinyl'
def chair_(M, col=W):
    b(M, (.44, .035, .42), (0, .45, 0), col, .01, 2); [b(M, (.036, .45, .036), (x * .19, .225, z * .18), tuple(c * .8 for c in col), .006) for x in (-1, 1) for z in (-1, 1)]; [b(M, (.036, .46, .032), (x * .19, .69, -.19), tuple(c * .85 for c in col), .006) for x in (-1, 1)]; [b(M, (.36, .06, .02), (0, y, -.19), col, .005) for y in (.62, .76, .89)]
def chair(): chair_(Matrix()); return 'wood2'
def chairdown(): chair_(Matrix.Translation((0, .22, .2)) @ rot(-1.5708, 'X') @ rot(.35, 'Z')); return 'wood2'
def dinner():                 # a table laid for four, left half way through
    [b(Matrix(), (1.5, .035, .20), (0, .74, -.31 + .207 * k), tuple(c * q for c in W), .006) for k, q in enumerate((1, .88, 1.07, .95))]; [b(Matrix(), (.07, .73, .07), (x * .66, .365, z * .32), DW, .008) for x in (-1, 1) for z in (-1, 1)]; chair_(T(-.38, 0, .68, math.pi + .1)); chair_(T(.42, 0, -.72, .15)); chair_(T(1.02, 0, .05, -math.pi / 2 - .2))
    for i, (x, z) in enumerate(((-.38, .22), (.40, .22), (.42, -.22), (-.40, -.24))): lathe('pl', [(0, .760), (.085, .760), (.125, .776), (.12, .780), (.08, .766), (0, .766)], 24, TRIM, (.58, .57, .54)); p = co(car.parts[-1]); p[:, 0] += x; p[:, 2] += z; setco(car.parts[-1], p); lump(Matrix(), (.10, .03, .08), (x, .78, z), (.22, .13, .05) if i % 2 else (.20, .20, .07), .02, 12, i); b(Matrix(), (.012, .004, .17), (x + .16, .762, z), STEEL, .001); obj('gl', cyl(.03, .10, (x - .15, .81, z + .06), 'Y', 14, .034), TRIM, (.30, .36, .38))
    lathe('pot', [(0, .76), (.11, .76), (.12, .86), (.115, .87), (.10, .85), (0, .82)], 24, TRIM, (.36, .08, .05)); candle(.0, .20, .13, .018, .76); candle(.06, -.2, .10, .018, .76); return 'wood2'
def sofa():
    c = (.17, .20, .17); lump(Matrix(), (1.95, .32, .85), (0, .24, 0), c, .02, 4, 2, 15); lump(Matrix(), (1.95, .62, .24), (0, .52, -.33), c, .025, 4, 5, 15); [lump(Matrix(), (.22, .48, .86), (s * .92, .36, .0), c, .02, 4, 7 + s, 11) for s in (-1, 1)]; [lump(Matrix(), (.78, .17, .60), (s * .40, .46, .08), tuple(v * 1.15 for v in c), .03, 5, 11 + s, 13) for s in (-1, 1)]; lump(T(-.5, .60, .05, .5), (.42, .14, .40), (0, 0, 0), (.36, .12, .07), .04, 6, 21); return 'vinyl'
def tv():
    b(Matrix(), (1.15, .42, .40), (0, .21, 0), DW, .01, 2); [b(Matrix(), (.52, .32, .015), (s * .28, .21, .203), W, .006) for s in (-1, 1)]; b(Matrix(), (.98, .58, .06), (0, .78, -.02), BLK, .012, 2); obj('scr', car.box((.92, .52, .01), (0, .78, .013)), GLASS, (.01, .012, .014), False); b(Matrix(), (.32, .03, .2), (0, .435, 0), BLK, .006); b(Matrix(), (.06, .08, .04), (0, .47, -.02), BLK, .004); return 'wood2'
def cot():
    for s in (-1, 1): tubep('r', [(s * .33, .40, -.95), (s * .33, .40, .95)], .016, TRIM, STEEL, 8); [tubep('l', [(s * .33, .40, z), (-s * .30, .02, z)], .014, TRIM, STEEL, 8) for z in (-.8, 0, .8)]
    o = lump(Matrix(), (.66, .04, 1.86), (0, .40, 0), (.13, .16, .10), .015, 5, 2, 15); lump(Matrix(), (.64, .09, 1.15), (0, .45, .28), (.42, .41, .38), .05, 5, 5, 15); lump(Matrix(), (.44, .10, .28), (0, .46, -.72), (.50, .50, .47), .03, 6, 8); tubep('iv', [(.46, .02, -.7), (.46, 1.75, -.7), (.38, 1.80, -.7)], .011, TRIM, STEEL, 8); lump(Matrix(), (.11, .18, .04), (.38, 1.66, -.7), (.42, .46, .44), .008, 9, 3); [tubep('f', [(.46, .02, -.7), (.46 + .18 * math.cos(a), .02, -.7 + .18 * math.sin(a))], .010, TRIM, STEEL, 6) for a in (.4, 2.5, 4.6)]; return 'vinyl'
def evac():                   # a folding road sign
    for s in (-1, 1): R = rot(-.20 * s, 'X'); b(Matrix(), (.80, 1.15, .025), (0, .60, .13 * s), (.60, .40, .03), .006, 1, R); b(Matrix(), (.72, 1.07, .004), (0, .60, .13 * s + s * .013), (.66, .46, .05), .002, 1, R); text('EVACUATION', .098, (0, .93, s * (.13 - .066 + .020)), R @ rot(0 if s > 0 else math.pi, 'Y'), (.02, .02, .02), depth=.002); text('POINT', .15, (0, .76, s * (.13 - .032 + .020)), R @ rot(0 if s > 0 else math.pi, 'Y'), (.02, .02, .02), depth=.002)
    for s in (-1, 1): R = rot(-.20 * s, 'X'); [b(Matrix(), (.24, .065, .006), (-.17, .42 + .07 * q, s * (.183 - .014 * q)), (.02, .02, .02), .002, 1, R @ rot(q * .78 * 1, 'Z')) for q in (-1, 1)]; b(Matrix(), (.44, .065, .006), (.03, .42, s * .183), (.02, .02, .02), .002, 1, R)
    return 'vinyl'
def barrier():                # striped road barrier with a lamp
    [b(Matrix(), (1.8, .22, .03), (0, y, 0), (.60, .60, .57), .006) for y in (.95, .58)]; [b(Matrix(), (.13, .222, .034), (-.75 + .25 * k, y, 0), (.60, .16, .03), .002, 1, rot(.5, 'Z')) for k in range(7) for y in (.95, .58)]
    for s in (-1, 1): [tubep('l', [(s * .72, 1.08, 0), (s * .72, .0, z)], .020, TRIM, STEEL, 8) for z in (-.28, .28)]; obj('lm', cyl(.075, .05, (s * .72, 1.18, 0), 'Z', 20), LAMP if s > 0 else TRIM, (.85, .38, .03) if s > 0 else (.25, .12, .02)); bar((.09, .06, .06), (s * .72, 1.09, 0), TRIM, BLK, .01)
    return 'vinyl'
def camp():                   # stove, pot, tins and a stool: somebody lived here
    b(Matrix(), (.34, .10, .24), (0, .05, 0), (.10, .20, .12), .012, 2); lathe('pot', [(0, .11), (.10, .11), (.105, .22), (.10, .225), (.09, .20), (0, .19)], 24, TRIM, STEEL); tubep('hd', [(.10, .20, 0), (.27, .22, .03)], .009, TRIM, BLK, 8); obj('gas', cyl(.055, .16, (.30, .08, -.14), 'Y', 18), TRIM, (.40, .07, .05)); R = np.random.default_rng(3)
    for i in range(9): a = R.uniform(0, 6.28); d = R.uniform(.32, .6); lie = i % 2; obj('tin', cyl(.038, .10, (math.cos(a) * d, .038 if lie else .05, math.sin(a) * d), 'X' if lie else 'Y', 16), TRIM, [(.38, .37, .34), (.36, .10, .06), (.12, .20, .10)][i % 3])
    for i in range(4): lathe('btl', [(0, 0), (.036, .002), (.038, .16), (.015, .20), (.015, .225), (0, .225)], 12, TRIM, (.34, .44, .50)); p = co(car.parts[-1]); p[:, 0] += -.42 + .09 * (i % 2); p[:, 2] += -.28 + .09 * (i // 2); setco(car.parts[-1], p)
    return 'vinyl'
def radio():                  # a radio set on a crate, still switched on
    b(Matrix(), (.62, .42, .42), (0, .21, 0), W, .006); [b(Matrix(), (.64, .05, .44), (0, y, 0), DW, .004) for y in (.06, .36)]; b(Matrix(), (.44, .22, .28), (0, .53, 0), (.10, .13, .09), .014, 2); b(Matrix(), (.18, .08, .006), (-.09, .57, .142), (.55, .40, .12), .002, cls=LAMP); [obj('k', cyl(r, .025, (x, y, .15), 'Z', 16), TRIM, BLK) for x, y, r in ((.09, .57, .03), (.17, .57, .022), (.08, .48, .018), (.14, .48, .018), (-.12, .48, .018))]; tubep('a', [(.19, .64, -.1), (.21, 1.35, -.14)], .005, TRIM, STEEL, 6); tubep('cd', [(-.2, .50, .14), (-.32, .30, .24), (-.40, .03, .30), (-.30, .03, .42)], .007, TRIM, BLK, 6); b(T(-.27, .03, .46, .6), (.07, .05, .13), (0, 0, 0), BLK, .015, 2); return 'vinyl'
def desk():
    b(Matrix(), (1.45, .04, .70), (0, .74, 0), W, .006); [b(Matrix(), (.42, .70, .64), (s * .50, .36, 0), DW, .008) for s in (-1, 1)]; [b(Matrix(), (.36, .18, .012), (s * .50, y, .325), W, .004) for s in (-1, 1) for y in (.16, .38, .60)]; b(Matrix(), (.42, .28, .03), (-.3, .93, -.12), BLK, .008); b(Matrix(), (.16, .02, .12), (-.3, .77, -.12), BLK, .004); [b(T(x, .765 + .004 * k, z, a), (.21, .003, .29), (0, 0, 0), (.56, .55, .50), .001) for k, (x, z, a) in enumerate(((.2, .05, .2), (.28, .1, -.3), (.05, .16, .7), (.48, -.05, .1)))]; tubep('l', [(.55, .76, -.2), (.55, 1.1, -.22), (.40, 1.18, -.08)], .012, TRIM, BLK, 8); lathe('sh', [(.09, 1.10), (.03, 1.19), (0, 1.19)], 18, TRIM, (.08, .22, .10)); p = co(car.parts[-1]); p[:, 0] += .38; p[:, 2] -= .06; setco(car.parts[-1], p); return 'wood2'
def shelves():                # looted
    [b(Matrix(), (.03, 1.9, .36), (s * .60, .95, 0), STEEL, .004) for s in (-1, 1)]; [b(Matrix(), (1.2, .025, .38), (0, y, 0), (.36, .37, .37), .004) for y in (.12, .56, 1.0, 1.44, 1.86)]; R = np.random.default_rng(6)
    for y in (.12, .56, 1.0, 1.44):
        for x in np.arange(-.5, .55, .14):
            if R.uniform() < .42: q = R.integers(0, 3); c = [(.40, .08, .05), (.09, .18, .32), (.42, .33, .08), (.16, .26, .12)][R.integers(0, 4)]; (bar((.10, .17, .12), (x, y + .10, R.uniform(-.08, .1)), TRIM, c, .004) if q else obj('t', cyl(.04, .11, (x, y + .07, R.uniform(-.1, .12)), 'Y', 14), TRIM, c))
    return 'vinyl'
def fridge(): b(Matrix(), (.68, 1.72, .62), (0, .88, 0), (.56, .56, .53), .03, 3); b(Matrix(), (.66, 1.12, .05), (.24, .62, .58), (.58, .58, .55), .02, 2, rot(1.0, 'Y')); b(Matrix(), (.60, 1.06, .02), (0, .62, .305), (.14, .15, .15), .004); [b(Matrix(), (.58, .012, .10), (0, y, .33), (.5, .5, .5), .002) for y in (.35, .62, .88)]; b(Matrix(), (.66, .50, .05), (0, 1.46, .33), (.58, .58, .55), .02, 2); tubep('h', [(-.26, 1.30, .37), (-.26, 1.40, .40), (-.26, 1.58, .40), (-.26, 1.66, .37)], .012, TRIM, STEEL, 8); [b(Matrix(), (.13, .17, .004), (x, y, .357), c, .001, 1, rot(a, 'Z')) for x, y, c, a in ((.05, 1.50, (.60, .58, .50), .1), (.18, 1.42, (.55, .45, .20), -.15))]; return 'vinyl'
def stroller():               # the frame, a slung seat, a folded hood with its hoops, a blanket left in it
    tp = lambda p, r=.012, c=STEEL: tubep('w', p, r, TRIM, c, 12); F, H = (.13, .17, .28), (.10, .13, .22)
    for s in (-1, 1):
        tp([(s * .24, 1.00, -.52), (s * .245, .94, -.44), (s * .235, .56, -.04), (s * .215, .14, .36)]); tp([(s * .235, .60, -.08), (s * .24, .13, -.34)]); tp([(s * .238, .66, -.12), (s * .235, .70, .10), (s * .215, .62, .26)], .010); [(tubep('ty', [(s * .235 + .012 * u, .10 + .088 * math.cos(a), z + .088 * math.sin(a)) for a in np.linspace(0, math.tau, 33)], .013, TRIM, BLK, 9), tubep('hub', [(s * .235 - .018, .10, z), (s * .235 + .018, .10, z)], .020, TRIM, STEEL, 14), [tubep('sp', [(s * .235, .10, z), (s * .235, .10 + .08 * math.cos(a), z + .08 * math.sin(a))], .0035, TRIM, STEEL, 5) for a in np.arange(6) / 6 * math.tau]) for z in (.36, -.34) for u in (0,)]
    tp([(-.24, 1.00, -.52), (-.12, 1.012, -.545), (.12, 1.012, -.545), (.24, 1.00, -.52)], .019, BLK); tp([(-.225, .62, .27), (0, .635, .33), (.225, .62, .27)], .017, BLK); tp([(-.24, .13, -.34), (.24, .13, -.34)], .009); tp([(-.215, .14, .36), (.215, .14, .36)], .009)
    sculpt('seat', [([(x, .86, -.30), (x, .70, -.22), (x, .53, -.12), (x, .465, .0), (x, .47, .14), (x, .455, .24), (x, .33, .30), (x, .22, .345)], [.030, .038, .044, .048, .044, .038, .026, .022], (1.7, 1, 1)) for x in np.linspace(-.15, .15, 5)] + [([(s * .195, .80, -.28), (s * .20, .62, -.14), (s * .195, .56, .06), (s * .185, .53, .22)], [.018, .026, .030, .020]) for s in (-1, 1)], F, .013, 2200, 6)
    bm = bmesh.new(); G = [[bm.verts.new((math.cos(a) * .215, .80 + math.sin(a) * .20 * math.sin(q) + .06, -.27 + math.sin(a) * .24 * math.cos(q) - .02 + .010 * math.cos(q * 18) * math.sin(a))) for a in np.linspace(0, math.pi, 25)] for q in np.linspace(.55, 2.5, 26)]; [bm.faces.new((G[i][j], G[i][j + 1], G[i + 1][j + 1], G[i + 1][j])) for i in range(25) for j in range(24)]; o = obj('hood', bm, TRIM, H); mod(o, 'SOLIDIFY', thickness=.008, offset=0)
    [tp([(math.cos(a) * .220, .86 + math.sin(a) * .205 * math.sin(q), -.29 + math.sin(a) * .245 * math.cos(q)) for a in np.linspace(0, math.pi, 21)], .006, BLK) for q in (.55, 1.2, 1.85, 2.5)]; sculpt('blanket', [([(-.13, .55, .02), (-.03, .575, .10), (.09, .545, .17), (.155, .44, .27), (.17, .33, .30)], [.045, .060, .055, .040, .028], (1.3, .6, 1.2)), ([(-.10, .54, .17), (.0, .55, .06), (.12, .56, .03)], [.04, .05, .035], (1.2, .6, 1.2))], (.44, .40, .34), .012, 900, 5); return 'vinyl'
def bike():
    for z in (-.52, .52): bpy.ops.mesh.primitive_torus_add(major_radius=.32, minor_radius=.018, major_segments=36, minor_segments=7); o = bpy.context.object; q = co(o); setco(o, np.stack([q[:, 2], q[:, 0] + .34, q[:, 1] + z], 1)); o['cls'], o['col'] = TRIM, BLK; car.parts.append(o); [tubep('sp', [(0, .34, z), (0, .34 + .31 * math.sin(a), z + .31 * math.cos(a))], .002, TRIM, STEEL, 4) for a in np.arange(14) / 14 * math.tau]
    F = (.32, .06, .04); [tubep('f', p, .015, TRIM, F, 8) for p in ([(0, .34, -.52), (0, .32, -.06), (0, .78, -.20)], [(0, .32, -.06), (0, .74, .32)], [(0, .76, -.18), (0, .78, .31)], [(0, .34, -.52), (0, .76, -.19)], [(0, .92, .28), (0, .60, .38), (0, .34, .52)])]; tubep('hb', [(-.27, .97, .18), (-.1, .96, .28), (.1, .96, .28), (.27, .97, .18)], .012, TRIM, BLK, 8); bar((.13, .05, .24), (0, .88, -.21), TRIM, BLK, .02, 3); obj('cr', cyl(.09, .012, (.03, .32, -.06), 'X', 22), TRIM, STEEL); [bar((.09, .02, .06), (s * .1, .32 + s * .15, -.06), TRIM, BLK, .004) for s in (-1, 1)]
    for o in car.parts: q = co(o); R = np.array(rot(-1.42, 'Z'))[:3, :3]; setco(o, q @ R.T + C(0, .13, 0))                          # lying where it fell
    return 'vinyl'
def news():                   # newspaper box
    [bar((.05, .32, .05), (x * .18, .16, z * .16), TRIM, BLK, .006) for x in (-1, 1) for z in (-1, 1)]; bar((.48, .82, .42), (0, .72, 0), TRIM, (.09, .16, .30), .02, 2); bar((.40, .36, .012), (0, .86, .214), TRIM, (.52, .51, .47), .003); text('LAST EDITION', .042, (0, .99, .224), Matrix(), (.02, .02, .02), depth=.002); text('STAY INSIDE', .056, (0, .92, .224), Matrix(), (.02, .02, .02), depth=.002); [bar((.34, .010, .003), (0, .85 - .03 * k, .222), TRIM, (.18, .18, .17), .001) for k in range(5)]; bar((.36, .05, .04), (0, .56, .22), TRIM, STEEL, .008); return 'vinyl'
ALL = (ammopile, suitcases, spilled, backpack, bed, memorial, bodybag, cart, chair, chairdown, dinner, sofa, tv, cot, evac, barrier, camp, radio, desk, shelves, fridge, stroller, bike, news)
if __name__ == '__main__':
    os.makedirs(TMP, exist_ok=True); only = sys.argv[1:]; J = f'{OUT}/story.json'; B = f'{OUT}/story.bin'; old = {}
    if only and os.path.exists(J): d = json.load(open(J)); raw = open(B, 'rb').read(); old = {k: (raw[v[0] * 20:(v[0] + v[1]) * 20], v[2]) for k, v in d.items()}
    blob, idx, n = b'', {}, 0
    for f in ALL:
        k = f.__name__
        if only and k not in only and k in old: r, bb = old[k]; c = len(r) // 20
        else: clear(); car.parts.clear(); kind = f(); props.AO_DIST = .3; q = grubby(props.finish({'wood2': 'wood', 'vinyl': 'vinyl'}[kind]), .12 if k == 'ammopile' else .3); bb = [round(float(v), 3) for v in (*q['p'].min(0), *q['p'].max(0))]; r = q.tobytes(); c = len(q); print(k, c // 3, 'tris', bb, flush=True)
        idx[k] = [n, c, bb]; n += c; blob += r
    open(B, 'wb').write(blob); json.dump(idx, open(J, 'w')); print(len(blob) // 1024, 'KB')
