"""Large set pieces -> client/models/big.bin + big.json. Built W x H x L (x, y, z) to the size given; the game scales them onto their collision boxes.
Class 0 is painted surface: the game gives it the matching world material (rust, scratches, relief). 1 own colour, 2 glass, 3 glow."""
import json, math, os, sys
import numpy as np, bpy, bmesh
from mathutils import Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car, props
from car import obj, cyl, box, rbox, cut, grid_box, PAINT, TRIM, GLASS, LAMP
from props import tubep, lathe
from infected import clear, active, mod, co, setco, noise, fbm, sst, lerp, C, OUT
W1 = (1, 1, 1); BLK = (.03, .03, .032); STEEL = (.2, .2, .205); RUB = (.032, .031, .03)
def corr(name, a, b, y0, y1, axis, at, depth, pitch, cls=PAINT, col=W1, flip=1):
    """Trapezoid-corrugated sheet from a to b along `axis` (0 = x, 2 = z) at the fixed coordinate `at`."""
    n = max(2, round((b - a) / pitch)); p = []
    for i in range(n):
        s = a + (b - a) * i / n; w = (b - a) / n; p += [(s, 0), (s + w * .32, 0), (s + w * .5, 1), (s + w * .82, 1)]
    p.append((b, 0)); bm = bmesh.new(); Y = (y0, y0 + .2, y1 - .2, y1); V = [[bm.verts.new((s, y, at - flip * depth * k) if axis == 0 else (at - flip * depth * k, y, s)) for s, k in p] for y in Y]      # extra rows keep the shade of the rails near the rails
    for r in range(3):
        for i in range(len(p) - 1): bm.faces.new((V[r][i], V[r][i + 1], V[r + 1][i + 1], V[r + 1][i]))
    m = bpy.data.meshes.new(name); bm.normal_update()
    for f in bm.faces:
        out = f.normal[2 if axis == 0 else 0] * flip
        if out < -1e-4: f.normal_flip()
    bm.to_mesh(m); bm.free(); o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); m.shade_flat(); o['cls'], o['col'] = cls, col; car.parts.append(o); return o
def bar(s, at, cls=PAINT, col=W1, r=.012, seg=1, rot=None): return rbox('b', s, at, cls, col, r, rot, seg)
def wheel(x, z, r=.48, w=.28, dual=False, rim=(.33, .33, .34)):
    s = 1 if x > 0 else -1; prof = [(r * .6, -w / 2), (r * .72, -w / 2 - .01), (r * .94, -w / 2), (r, -w * .36), (r, w * .36), (r * .94, w / 2), (r * .72, w / 2 + .01), (r * .6, w / 2)]; seg = 36; bm = bmesh.new()
    ring = [[bm.verts.new((x + h, r + (q - (.012 if a % 2 and q > r * .97 else 0)) * math.sin(a / seg * math.tau), z + (q - (.012 if a % 2 and q > r * .97 else 0)) * math.cos(a / seg * math.tau))) for q, h in prof] for a in range(seg)]
    for a in range(seg):
        for k in range(len(prof) - 1): bm.faces.new((ring[a][k], ring[(a + 1) % seg][k], ring[(a + 1) % seg][k + 1], ring[a][k + 1]))
    obj('tyre', bm, TRIM, RUB); obj('rim', cyl(r * .6, w * .5, (x, r, z), seg=26), TRIM, tuple(c * .55 for c in rim)); obj('hub', cyl(r * .26, w * 1.02, (x, r, z), seg=18), TRIM, rim)
    for k in range(8): a = k / 8 * math.tau; obj('nut', cyl(.02, .03, (x + s * w * .27, r + r * .42 * math.sin(a), z + r * .42 * math.cos(a)), seg=6), TRIM, (.4, .4, .4))

def container():
    w, h, l = 1.25, 2.6, 2.7
    for s in (-1, 1):
        corr('side', -l + .14, l - .14, .16, h - .12, 2, s * (w - .012), .036, .27, flip=s)
        bar((.12, .16, 2 * l), (s * (w - .06), .08, 0)); bar((.08, .1, 2 * l), (s * (w - .04), h - .05, 0))
        for z in (-l + .08, l - .08): bar((.15, h - .2, .16), (s * (w - .075), h / 2, z))
        for z in (-l + .09, l - .09):
            for y in (.06, h - .06): o = bar((.18, .12, .18), (s * (w - .09), y, z), TRIM, (.12, .1, .09), .01)
        bar((.02, .1, .35), (s * (w + .001), .42, 0), TRIM, BLK, .002); [bar((.03, .11, .36), (s * (w - .02), .085, z), TRIM, (.01, .01, .01), .004) for z in (-.7, .7)]
    corr('front', -w + .14, w - .14, .16, h - .12, 0, -l + .012, .04, .25, flip=-1); corr_top = obj('roof', grid_box(np.linspace(-w + .05, w - .05, 3), [h - .05, h - .02], np.linspace(-l + .06, l - .06, 41)), PAINT, W1, False); p = co(corr_top); p[:, 1] += .014 * (np.arange(len(p)) * 0 + (np.round((p[:, 2] + l) / (2 * l) * 40).astype(int) % 2)) * (p[:, 1] > h - .03); setco(corr_top, p)
    bar((2 * w, .16, .1), (0, .08, -l + .05)); bar((2 * w, .16, .1), (0, .08, l - .05)); bar((2 * w, .1, .1), (0, h - .05, -l + .05)); bar((2 * w, .14, .1), (0, h - .07, l - .05))
    for s in (-1, 1):
        bar((w - .17, h - .34, .05), (s * (w - .15) / 2, h / 2 + .01, l - .06), r=.01)
        for y in (.55, 1.05, 1.55, 2.05): bar((w - .3, .26, .02), (s * (w - .15) / 2, y, l - .035), r=.012)
        for x in (.22, .78): tubep('rod', [(s * x, .12, l + .005), (s * x, h - .1, l + .005)], .017, TRIM, STEEL, 8); [bar((.07, .05, .04), (s * x, y, l - .005), TRIM, STEEL, .005) for y in (.2, .85, 1.75, h - .2)]; bar((.3, .03, .02), (s * (x + (.11 if x < .5 else -.11)), 1.1, l + .02), TRIM, STEEL, .004)
        for y in (.35, 1., 1.65, 2.25): bar((.05, .14, .06), (s * (w - .13), y, l - .015), TRIM, (.1, .1, .1), .005)
    bar((.34, .24, .006), (.5, 1.85, l - .018), TRIM, (.62, .62, .58), .001); bar((2 * w - .3, .04, 2 * l - .3), (0, .12, 0), TRIM, BLK)
def dumpster():
    w, h, l = 1.05, 1.4, 1.5; o = obj('tub', grid_box(np.linspace(-w, w, 9), np.linspace(.14, 1.12, 5), np.linspace(-l, l, 13)), PAINT); p = co(o); t = (p[:, 1] - .14) / .98; p[:, 0] *= .84 + .13 * t; p[:, 2] *= .93 + .05 * t; p += (np.stack([noise(p, 2.2, k) for k in range(3)], 1) - .5) * .05; setco(o, p)
    for s in (-1, 1):
        for z in np.linspace(-1.2, 1.2, 6): bar((.05, .86, .07), (s * .945, .64, z), rot=Matrix.Rotation(-s * .1, 4, 'Z')); 
        bar((.09, .08, 2 * l + .04), (s * 1.0, 1.12, 0)); bar((.12, .13, .5), (s * 1.0, .72, 0), TRIM, STEEL, .01)
        for x in (-.75, .75): obj('cw', cyl(.075, .05, (x, .075, s * 1.25), seg=18), TRIM, RUB); bar((.09, .1, .1), (x, .15, s * 1.25), TRIM, STEEL, .01)
        a = .16 if s < 0 else .62; o = bar((2 * w - .06, .05, l - .05), (0, 1.17 + math.sin(a) * .36, s * .74), TRIM, (.035, .037, .04), .02, 2, Matrix.Rotation(-s * 0 + (a if s > 0 else -a) * 0, 4, 'X')); p = co(o); q = (p[:, 2] * s) / l; p[:, 1] = 1.15 + (p[:, 1] - p[:, 1].min()) + (.02 + .05 * np.sin(p[:, 0] * 3) * 0) + (.2 * q if s > 0 else .02) + .015 * (np.abs(((p[:, 0] + 2) * 3) % 1 - .5) < .2); setco(o, p)
    bar((2 * w, .08, .09), (0, 1.12, l - .02)); bar((2 * w, .08, .09), (0, 1.12, -l + .02))
    bar((.5, .3, .006), (.2, .7, -l + .035), TRIM, (.55, .5, .1), .001)
def vehicle_glass(s, at, frame=.05):
    bar((s[0] if s[0] > .04 else .012, s[1], s[2] if s[2] > .04 else .012), at, GLASS, (.035, .045, .05), .004); 
def bus():
    w, h, l = 1.3, 3.0, 4.45; o = obj('shell', grid_box(np.linspace(-w, w, 13), np.linspace(.42, 2.86, 21), np.linspace(-l, l, 41)), PAINT); p = co(o); y = (p[:, 1] - .42) / 2.44; r = np.clip((y - .82) / .18, 0, 1); p[:, 0] *= 1 - .2 * r ** 2.2; e = np.clip((np.abs(p[:, 2]) - l + .3) / .3, 0, 1); p[:, 2] -= np.sign(p[:, 2]) * (.16 * r ** 2 + .1 * np.clip((y - .5) / .5, 0, 1)) * e; p[:, 0] *= 1 - .05 * e ** 2; p[:, 1] += .06 * (1 - (p[:, 0] / w) ** 2) * (y > .98); setco(o, p); mod(o, 'BEVEL', width=.03, segments=2, limit_method='ANGLE')
    for z in (-2.7, 2.9): cut(o, cyl(.6, 4, (0, .5, z), seg=36))
    for k in range(6): cut(o, box((4, .78, .98), (0, 1.86, -3.35 + k * 1.12)))
    cut(o, box((.5, 2.0, .95), (w, 1.5, 3.72))); cut(o, box((2.2, 1.05, .6), (0, 1.86, l))); cut(o, box((1.7, .6, .6), (0, 2.05, -l)))
    bar((2 * w - .16, .08, 2 * l - .2), (0, .62, 0), TRIM, (.05, .05, .05)); r_ = np.random.default_rng(3)
    for s in (-1, 1):
        for k in range(6):
            z = -3.35 + k * 1.12
            if r_.random() < .62: vehicle_glass((.012, .76, .96), (s * (w - .05), 1.86, z))
            bar((.02, .03, .98), (s * (w - .03), 1.92, z), TRIM, BLK, .003); bar((.05, .84, .05), (s * (w - .02), 1.86, z + .56), TRIM, BLK, .008)
        bar((.02, .06, 2 * l - .5), (s * (w + .005), 1.3, 0), TRIM, (.06, .06, .06), .006); bar((.02, .04, 2 * l - .5), (s * (w + .005), .98, 0), TRIM, (.5, .5, .48), .006)
        for z in (-2.7, 2.9): wheel(s * (w - .2), z, .5, .28)
        for x in (.45, .95): bar((.2, .2, .05), (s * x, .82, l + .0), TRIM, (.58, .58, .52), .03, 2); bar((.12, .16, .05), (s * x * 1.05, 1.0, -l + .0), TRIM, (.3, .02, .015), .02, 2)
        bar((.06, .34, .2), (s * (w + .14), 2.1, l - .05), TRIM, BLK, .03, 2); tubep('arm', [(s * (w - .1), 2.42, l - .12), (s * (w + .14), 2.4, l - .02), (s * (w + .14), 2.2, l - .04)], .014, TRIM, BLK, 6)
        for k in range(7):
            bar((.42, .08, .4), (s * .8, 1.12, -3.6 + k * .95), TRIM, (.08, .1, .14), .03, 2); bar((.42, .62, .08), (s * .8, 1.45, -3.78 + k * .95), TRIM, (.08, .1, .14), .03, 2)
    vehicle_glass((1.02, 1.0, .012), (-.55, 1.86, l - .13)); bar((2 * w - .1, .3, .12), (0, .6, l - .02), TRIM, BLK, .04, 2); bar((2 * w - .1, .3, .12), (0, .6, -l + .02), TRIM, BLK, .04, 2); bar((1.7, .26, .05), (0, 2.66, l - .16), TRIM, (.03, .03, .03), .02); bar((1.4, .15, .02), (0, 2.66, l - .125), TRIM, (.55, .3, .04), .004)
    tubep('wheel', [(-.62 + .22 * math.cos(t), 1.5 + .1 * math.sin(t), 3.55 + .2 * math.sin(t)) for t in np.linspace(0, 6.28, 20)], .016, TRIM, BLK, 6); bar((1.0, .3, 1.6), (.2, 2.93, -1.6), TRIM, (.35, .35, .34), .06, 2)
def truck():
    w, h, l = 1.25, 3.0, 2.7; bz0, bz1 = -l, 1.0
    for s in (-1, 1): corr('bs', bz0 + .06, bz1 - .06, .8, 2.88, 2, s * (w - .01), .012, .3, flip=s); bar((.07, .09, bz1 - bz0), (s * (w - .035), 2.92, (bz0 + bz1) / 2), TRIM, (.45, .45, .44)); bar((.07, .1, bz1 - bz0), (s * (w - .035), .78, (bz0 + bz1) / 2), TRIM, (.42, .42, .41)); [bar((.08, 2.2, .08), (s * (w - .04), 1.85, z), TRIM, (.45, .45, .44)) for z in (bz0 + .04, bz1 - .04)]
    bar((2 * w - .02, .05, bz1 - bz0), (0, 2.96, (bz0 + bz1) / 2)); bar((2 * w - .06, 2.16, .04), (0, 1.85, bz1 - .02)); bar((2 * w - .1, .06, bz1 - bz0), (0, .76, (bz0 + bz1) / 2), TRIM, (.1, .09, .08))
    for k in range(7): bar((2 * w - .2, .27, .03), (0, .98 + k * .285, bz0 + .035), r=.012)
    bar((.3, .07, .05), (0, .92, bz0 + .0), TRIM, STEEL); bar((2 * w - .2, .12, .1), (0, .5, bz0 + .05), TRIM, STEEL); bar((.18, .14, 5.0), (.42, .6, -.1), TRIM, BLK); bar((.18, .14, 5.0), (-.42, .6, -.1), TRIM, BLK)
    o = obj('cab', grid_box(np.linspace(-1.08, 1.08, 13), np.linspace(.5, 2.42, 17), np.linspace(1.08, l - .02, 15)), PAINT); p = co(o); y = (p[:, 1] - .5) / 1.92; f = np.clip((p[:, 2] - 1.08) / (l - 1.1), 0, 1); hood = f > .55; p[:, 2] -= np.clip((y - .42) / .58, 0, 1) * f * .75; p[:, 0] *= 1 - .13 * np.clip((y - .45) / .55, 0, 1) ** 1.6; p[:, 2] -= .07 * f * (p[:, 0] / 1.08) ** 4; setco(o, p); mod(o, 'BEVEL', width=.035, segments=3, limit_method='ANGLE'); cut(o, cyl(.56, 3, (0, .46, 1.78), seg=36))
    g = obj('gl', box((1.75, .66, .03), (0, 1.94, 2.245), Matrix.Rotation(-.60, 4, 'X')), GLASS, (.035, .045, .05), False)
    for s in (-1, 1):
        bar((.02, .56, .62), (s * 1.012, 1.92, 1.5), GLASS, (.035, .045, .05), .01, 1, Matrix.Rotation(s * .13, 4, 'Z')); bar((.012, 1.5, .012), (s * 1.085, 1.25, 1.16), TRIM, BLK, .002); bar((.03, .03, .13), (s * 1.095, 1.45, 1.27), TRIM, BLK, .008)
        wheel(s * .96, 1.78, .46, .25); wheel(s * .98, -1.7, .46, .25); wheel(s * .7, -1.7, .46, .24); bar((.3, .18, .06), (s * .76, 1.0, l - .05), TRIM, (.6, .6, .55), .03, 2); bar((.09, .36, .2), (s * 1.32, 1.95, 1.98), TRIM, BLK, .03, 2); tubep('ma', [(s * 1.04, 1.7, 2.0), (s * 1.3, 1.8, 2.0)], .013, TRIM, BLK, 6); bar((.2, .1, .04), (s * .95, .66, bz0 + .0), TRIM, (.32, .02, .015), .01)
        bar((.3, .5, .9), (s * .9, .5, .1), TRIM, (.16, .16, .16), .05, 2)
    bar((1.05, .34, .05), (0, 1.02, l - .04), TRIM, BLK, .02); [bar((1.0, .02, .03), (0, .9 + k * .06, l - .01), TRIM, (.4, .4, .4), .003) for k in range(5)]; bar((2.2, .22, .14), (0, .56, l - .05), TRIM, (.25, .25, .25), .03, 2)
def train():
    w, h, l = 1.7, 3.3, 7.45; o = obj('shell', grid_box(np.linspace(-w, w, 15), np.linspace(.75, 3.16, 25), np.linspace(-l, l, 61)), PAINT); p = co(o); y = (p[:, 1] - .75) / 2.41; r = np.clip((y - .78) / .22, 0, 1); p[:, 0] *= 1 - .3 * r ** 2.4; p[:, 0] *= 1 - .025 * np.clip(.25 - y, 0, 1) * 4; p[:, 1] += .13 * (1 - (p[:, 0] / w) ** 2) * (y > .98); setco(o, p); mod(o, 'BEVEL', width=.04, segments=2, limit_method='ANGLE')
    doors, wins = (-4.9, 0, 4.9), (-6.5, -3.3, -1.65, 1.65, 3.3, 6.5)
    for z in doors: cut(o, box((6, 1.98, 1.3), (0, 1.82, z)))
    for z in wins: cut(o, box((6, .82, 1.15 if abs(z) < 6 else .8), (0, 2.12, z)))
    for s in (-1, 1): cut(o, box((.86, 1.95, .5), (0, 1.8, s * l))); [cut(o, box((.62, .7, .5), (x, 2.2, s * l))) for x in (-1.0, 1.0)]
    q = np.random.default_rng(6)
    for s in (-1, 1):
        for z in doors:
            for d in (-1, 1):
                gap = .33 if q.random() < .75 else .56; bar((.05, 1.96, .63), (s * (w - .07), 1.82, z + d * gap), TRIM, (.36, .37, .38), .01); bar((.02, .75, .38), (s * (w - .045), 2.15, z + d * gap), GLASS, (.03, .04, .045), .02)
            bar((.03, .05, 1.36), (s * (w + .0), 2.84, z), TRIM, STEEL); bar((.02, .1, .1), (s * (w - .02), 2.95, z), TRIM, (.45, .1, .05), .01)
        for z in wins:
            L = 1.15 if abs(z) < 6 else .8; bar((.05, .06, L + .1), (s * (w - .01), 1.69, z), TRIM, BLK, .01); bar((.05, .06, L + .1), (s * (w - .01), 2.55, z), TRIM, BLK, .01); [bar((.05, .92, .05), (s * (w - .01), 2.12, z + d * (L / 2 + .02)), TRIM, BLK, .01) for d in (-1, 1)]
            if q.random() < .7: bar((.012, .8, L - .02), (s * (w - .06), 2.12, z), GLASS, (.03, .04, .045), .002)
        for y in np.linspace(.9, 1.5, 7):
            for a, b in ((-l + .2, -5.6), (-4.2, -.7), (.7, 4.2), (5.6, l - .2)): bar((.022, .035, b - a), (s * (w + .002) * (1 - .025 * max(0, .25 - (y - .75) / 2.41) * 4), y, (a + b) / 2), TRIM, (.33, .335, .345), .008)
        bar((.02, .12, 2 * l - .2), (s * (w + .004), 1.6, 0), TRIM, (.42, .07, .05), .004)
        for z in (-5.2, -3.6, 3.6, 5.2): obj('wh', cyl(.42, .13, (s * .82, .42, z), seg=30), TRIM, (.13, .1, .085)); obj('fl', cyl(.47, .03, (s * .75, .44, z), seg=30), TRIM, (.16, .14, .13)); bar((.14, .26, .3), (s * .95, .44, z), TRIM, (.07, .065, .06), .03, 2)
        for z in (-4.4, 4.4): bar((.12, .2, 2.5), (s * .95, .52, z), TRIM, (.07, .065, .06), .03, 2)
        for z in (-1.6, -.2, 1.3): bar((.7, .45, 1.1), (s * .8, .5, z), TRIM, (.09, .09, .09), .04, 2)
        for z in np.linspace(-6.6, 6.6, 9): 
            if min(abs(z - d) for d in doors) > .9: bar((.42, .09, .9), (s * 1.3, 1.2, z), TRIM, (.42, .22, .05), .03, 2); bar((.08, .5, .9), (s * 1.52, 1.5, z), TRIM, (.42, .22, .05), .03, 2)
        for z in doors: tubep('pole', [(s * .55, .85, z), (s * .55, 3.0, z)], .018, TRIM, (.5, .5, .5), 8)
        for x in (-1, 1): bar((.6, .66, .012), (x, 2.2, s * (l - .06)), GLASS, (.03, .04, .045), .002); obj('hl', cyl(.1, .05, (x * 1.05, 1.15, s * l), 'Z', 18), TRIM, (.6, .6, .54))
        bar((.8, 1.92, .04), (0, 1.8, s * (l - .1)), TRIM, (.3, .31, .32), .01); bar((.4, .5, .012), (0, 2.25, s * (l - .075)), GLASS, (.03, .04, .045), .01); bar((.36, .2, .3), (0, .72, s * (l + .02)), TRIM, BLK, .03); bar((3.0, .2, .1), (0, .82, s * l), TRIM, (.06, .06, .06), .02)
    bar((2 * w - .2, .07, 2 * l - .1), (0, .82, 0), TRIM, (.07, .065, .06)); [bar((1.1, .16, 1.7), (0, 3.24, z), TRIM, (.24, .245, .25), .05, 2) for z in (-4.5, 0, 4.5)]
def generator():
    w, h, l = 1.25, 1.95, 1.45; bar((2 * w, .16, 2 * l), (0, .08, 0), TRIM, (.08, .08, .08), .02); o = bar((2 * w - .16, 1.5, 2 * l - .16), (0, .93, 0), r=.05, seg=3)
    for s in (-1, 1):
        for z in (-.72, .72):
            bar((.02, 1.2, 1.18), (s * (w - .075), .93, z), r=.01); bar((.03, .14, .05), (s * (w - .05), .95, z + .45), TRIM, BLK, .006)
            for k in range(9): bar((.03, .02, .8), (s * (w - .055), .5 + k * .075, z - .08), TRIM, (.03, .03, .03), .004, 1, Matrix.Rotation(s * .5, 4, 'Z'))
        for k in range(14): bar((2 * w - .5, .022, .03), (0, .4 + k * .085, s * (l - .07)), TRIM, (.03, .03, .03), .004)
        bar((.16, .1, .3), (s * .9, 1.72, 0), TRIM, STEEL, .02)
    tubep('ex', [(.6, 1.65, -.8), (.6, 1.9, -.8), (.6, 1.93, -.7), (.6, 1.95, -.4)], .07, TRIM, (.16, .1, .07), 14); obj('muf', cyl(.13, .9, (.6, 1.8, 0), 'Z', 20), TRIM, (.15, .1, .075)); bar((.5, .36, .03), (-.5, 1.2, l - .055), TRIM, (.1, .1, .1), .01); [obj('dial', cyl(.05, .02, (-.66 + k * .16, 1.27, l - .035), 'Z', 16), TRIM, (.5, .5, .45)) for k in range(3)]; bar((.05, .05, .02), (-.35, 1.12, l - .035), LAMP, (.9, .1, .05), .01); bar((.3, .3, .006), (.55, 1.15, l - .045), TRIM, (.6, .5, .05), .001)
def boat():
    w, h, l = .8, 1.0, 3.0; n = 40; bm = bmesh.new(); rows = []
    for i in range(n + 1):
        z = -l + 2 * l * i / n; t = i / n; b = w * (1 - max(0, (t - .55) / .45) ** 2.4) * (.9 + .1 * min(1, t * 4)) + .004; sh = .62 + .28 * max(0, t - .35) ** 1.6; keel = .02 + .45 * max(0, (t - .72) / .28) ** 2.2
        rows.append([bm.verts.new((b * x, keel + (sh - keel) * y, z)) for x, y in ((-1, 1), (-.98, .75), (-.9, .42), (-.62, .14), (0, 0), (.62, .14), (.9, .42), (.98, .75), (1, 1), (.88, 1.0), (.84, .6), (.6, .3), (0, .24), (-.6, .3), (-.84, .6), (-.88, 1.0))])
    for i in range(n):
        for k in range(16): bm.faces.new((rows[i][k], rows[i][(k + 1) % 16], rows[i + 1][(k + 1) % 16], rows[i + 1][k]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1]); obj('hull', bm, PAINT); [bar((1.36, .05, .3), (0, .5, z), TRIM, (.3, .19, .1), .015) for z in (-1.9, -.5, .9)]
    for s in (-1, 1): tubep('rail', [(s * w * (1 - max(0, (t - .55) / .45) ** 2.4) * (.9 + .1 * min(1, t * 4)), .64 + .28 * max(0, t - .35) ** 1.6, -l + 2 * l * t) for t in np.linspace(0, .99, 30)], .028, TRIM, (.24, .15, .08), 8)
    bar((.3, .42, .26), (0, .8, -l + .02), TRIM, (.04, .04, .045), .06, 3); bar((.12, .7, .14), (0, .35, -l - .02), TRIM, (.05, .05, .055), .03, 2); tubep('till', [(0, .85, -l + .15), (.05, .9, -l + .55)], .02, TRIM, BLK, 8)
def burn(r):
    """Burnt-out shell: paint gone to rust in patches (class 4), soot licking up from every window and over the rear, everything else faded and smoked."""
    p = r['p'].astype(float); s = fbm(p * C(1, .8, 1), 1.1, 4, 31) + .5 * (fbm(p, 5, 3, 32) - .5); up = sst(2.2, 2.75, p[:, 1]); rear = 1 - sst(-4.2, .8, p[:, 2])
    heat = s + .26 * up + .16 * rear; paint = r['c'] == 0; q = heat.reshape(-1, 3).mean(1); q = np.repeat(q, 3); r['c'][paint & (q > .72)] = 4
    soot = np.clip(sst(.6, .8, heat) * (1 - .55 * sst(.8, .95, heat)) + .4 * sst(2.05, 2.5, p[:, 1]) * sst(.35, .6, fbm(p * C(2.2, .5, 2.2), 2, 3, 33)), 0, .78); c = r['s'][:, :3] / 255.
    k = np.where(paint, 1, .6); c = c * (1 - soot * k)[:, None] * np.where(paint, .85, .9)[:, None]; r['s'][:, :3] = np.round(np.clip(c, 0, 1) * 255); return r
if __name__ == '__main__':
    props.AO_DIST = .9; blob, idx, n = b'', {}, 0
    for f in (container, dumpster, bus, truck, train, generator, boat):
        clear(); car.parts.clear(); f(); r = props.finish('big'); r = burn(r) if f is bus else r; lo, hi = r['p'].min(0), r['p'].max(0); idx[f.__name__] = [n, len(r), [round(float(v), 3) for v in (*lo, *hi)]]; n += len(r); blob += r.tobytes(); print(f.__name__, len(r) // 3, 'tris', lo.round(2), hi.round(2), flush=True)
    open(f'{OUT}/big.bin', 'wb').write(blob); json.dump(idx, open(f'{OUT}/big.json', 'w')); print(len(blob) // 1024, 'KB')
