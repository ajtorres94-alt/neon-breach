"""What tells you where the supplies are -> client/models/scene.bin + scene.json: a police car run into a wall, an abandoned ambulance, gun lockers,
stretchers, tool benches, fuel cans; and the things a team can use: oil drums, fire extinguishers, shop tables. Same 20-byte vertices as props.py.
Class 0 is glossy paint in its own colours here, 1 own colour, 2 glass, 3 glow. Front is +z, standing on y = 0. No real force, service or brand is shown."""
import json, math, os, sys
import numpy as np, bpy, bmesh
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car, props, bigprops as big
from car import obj, cyl, box, rbox, cut, grid_box, PAINT, TRIM, GLASS, LAMP
from props import lathe, tubep
from bigprops import bar, wheel, BLK, STEEL
from infected import clear, active, mod, co, setco, noise, fbm, sst, lerp, C, OUT, TMP
rot = lambda a, ax: Matrix.Rotation(a, 4, ax)
def text(t, size, at, R, col, cls=TRIM, depth=.004):
    """Raised lettering: built flat facing +z, then turned by R."""
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = t; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = depth; cu.resolution_u = 2; cu.offset = size * .02
    o = bpy.data.objects.new('text', cu); bpy.context.collection.objects.link(o); active(o); bpy.ops.object.convert(target='MESH'); o = bpy.context.view_layer.objects.active; p = co(o); M = np.array(R)[:3, :3]; setco(o, p @ M.T + np.array(at)); o['cls'], o['col'] = cls, col; car.parts.append(o); return o
SIDE = lambda s: rot(s * math.pi / 2, 'Y')

def police():
    car.shape(); W, K = (.74, .75, .76), (.035, .037, .042)
    body = next(o for o in car.parts if o.name == 'body'); WH, BK = (.66, .67, .68), (.045, .048, .055)
    for nm, reg in [('door', car.prism([(.868, .30), (.868, .925), (-1.00, .945), (-.99, .82), (-.785, .56), (-.768, .30)], *sorted((s * .5, s * 1.3)), 'X')) for s in (-1, 1)] + [('roof', box((3, .6, 1.12), (0, 1.735, -.24)))]:      # the white panels are cut along the door gaps and the edge of the roof
        w = body.copy(); w.data = body.data.copy(); bpy.context.collection.objects.link(w); w.name = nm; c = obj('c', reg, 0); car.parts.pop(); mod(w, 'BOOLEAN', object=c, operation='INTERSECT', solver='EXACT'); mod(body, 'BOOLEAN', object=c, operation='DIFFERENCE', solver='EXACT'); bpy.data.objects.remove(c); w['cls'], w['col'] = PAINT, WH; car.parts.append(w)
    for o in car.parts:
        if o['cls'] == PAINT and not o.name.startswith(('door', 'roof')): o['col'] = BK
    car.thin()
    for s in (-1, 1): text('POLICE', .30, (s * .924, .66, -.06), SIDE(s), (.02, .035, .10)); text('911', .13, (s * .905, .66, -1.72), SIDE(s), (.6, .6, .6))
    text('POLICE', .2, (0, .90, -2.200), rot(math.pi, 'Y'), (.7, .7, .7))
    bar((1.12, .05, .26), (0, 1.545, -.28), TRIM, BLK, .015); [bar((.44, .12, .22), (s * .32, 1.615, -.28), LAMP, (.5, .03, .03) if s < 0 else (.03, .08, .6), .03, 2) for s in (-1, 1)]; bar((.16, .10, .2), (0, 1.615, -.28), TRIM, (.5, .5, .5), .02)      # light bar
    for s in (-1, 1): bar((.05, .42, .06), (s * .38, .55, 2.22), TRIM, BLK, .015); obj('spot', cyl(.07, .12, (s * .90, 1.16, .66), 'Z', 16), TRIM, (.4, .4, .4))
    bar((1.1, .06, .06), (0, .70, 2.23), TRIM, BLK, .02); bar((1.1, .06, .06), (0, .42, 2.23), TRIM, BLK, .02); tubep('ant', [(-.3, .98, -1.8), (-.3, 1.75, -1.95)], .006, TRIM, BLK, 6)
    for o in car.parts:                                                                                    # the front has met a wall: everything ahead of the windscreen is folded back and up
        p = co(o); z = p[:, 2]; k = np.clip((z - 1.0) / 1.15, 0, 1); f = k ** 1.2; hood = (p[:, 1] > .78) & (z > .95) & (np.abs(p[:, 0]) < .8)
        p[:, 2] = z - f * (.50 + .16 * np.sin(p[:, 0] * 3 + .6) + .20 * (noise(p, 3.2, 21) - .5)); p[:, 1] += np.where(hood, .30 * np.exp(-((k - .45) / .24) ** 2) * (.7 + .6 * noise(p, 2.4, 22)), .10 * f * (noise(p, 4, 23) - .5)); p[:, 0] += f * .13 * (noise(p, 3.5, 24) - .4) * np.sign(p[:, 0]) + .05 * f; p[:, 1] = np.maximum(p[:, 1], 0); setco(o, p)
    return 'police'
def ambulance():
    w, h, l = 1.15, 2.75, 2.9; W, OR = (.70, .71, .70), (.72, .20, .03); z0, z1 = -l + .06, .95
    for s in (-1, 1):
        bar((.06, 2.05, z1 - z0), (s * (w - .03), 1.66, (z0 + z1) / 2), PAINT, W, .02, 2); bar((.015, .26, z1 - z0 - .02), (s * (w + .004), 1.22, (z0 + z1) / 2), TRIM, OR, .003); bar((.015, .05, z1 - z0 - .02), (s * (w + .004), 1.42, (z0 + z1) / 2), TRIM, (.03, .06, .25), .003)
        text('AMBULANCE', .33, (s * (w + .012), 1.80, -.42), SIDE(s), (.03, .06, .25)); bar((.02, .42, .8), (s * (w + .002), 2.28, .35), GLASS, (.05, .07, .08), .01)
        a = s * 1.02; bar((.05, 1.86, 1.06), (s * (w + .06), 1.70, z0 - .02 + .53), PAINT, W, .02, 2); bar((.02, .5, .55), (s * (w + .09), 2.2, z0 + .5), GLASS, (.05, .07, .08), .01); bar((.02, .05, .3), (s * (w + .1), 1.5, z0 + .85), TRIM, STEEL, .01)     # rear doors, folded right back against the sides
        for z in (-1.75, 1.95): wheel(s * (w - .17), z, .40, .24)
        bar((.12, .1, .1), (s * (w - .12), 2.62, z0 + .02), LAMP, (.6, .04, .03), .02); bar((.18, .34, .06), (s * (w - .13), .72, z0 - .02), LAMP if s > 0 else TRIM, (.45, .02, .02), .02)
        bar((.5, .1, .16), (s * .5, h + .08, 1.35), LAMP, (.55, .03, .03) if s < 0 else (.5, .5, .5), .03, 2); bar((.34, .17, .06), (s * .7, .86, l - .02), TRIM, (.6, .6, .55), .03, 2)
        bar((.46, .42, 1.7), (s * .80, .92, -1.2), TRIM, (.10, .16, .20), .05, 2); [bar((.34, .30, .5), (s * .88, 2.2, -1.9 + k * .56), TRIM, (.55, .57, .56), .02) for k in range(4)]                  # benches and lockers inside
    bar((2 * w, .07, z1 - z0), (0, h - .03, (z0 + z1) / 2), PAINT, W, .03, 2); bar((2 * w - .1, .07, z1 - z0), (0, .66, (z0 + z1) / 2), TRIM, (.22, .22, .22)); bar((2 * w - .1, 2.05, .05), (0, 1.66, z1 - .04), TRIM, (.62, .63, .62)); bar((1.2, .04, 1.9), (0, h - .1, -1.1), LAMP, (.88, .88, .82), .01)
    bar((2 * w - .1, .10, .34), (0, .46, z0 - .1), TRIM, STEEL, .02); bar((1.5, .2, 5.2), (0, .48, 0), TRIM, BLK); text('AMBULANCE', .2, (0, 2.62, z1 + .02), Matrix(), (.03, .06, .25))
    o = obj('cab', grid_box(np.linspace(-w + .05, w - .05, 13), np.linspace(.42, 2.25, 17), np.linspace(.95, l - .02, 21)), PAINT, W); p = co(o); y = (p[:, 1] - .42) / 1.83; f = (p[:, 2] - .95) / (l - .97); top = 1.18 + .0 * f; k = f > .42; lim = np.where(f > .42, 2.25 - (f - .42) / .24 * 1.05, 2.25); lim = np.maximum(lim, 1.22 - .12 * np.clip((f - .66) / .34, 0, 1)); p[:, 1] = .42 + y * (lim - .42); p[:, 0] *= 1 - .10 * np.clip((p[:, 1] - 1.25) / 1.0, 0, 1); p[:, 2] -= .08 * np.abs(p[:, 0]) ** 3 * f; setco(o, p)
    g = obj('ws', box((1.78, .02, .98), (0, 1.77, 1.985), rot(1.147, 'X')), GLASS, (.04, .055, .06), False)
    for s in (-1, 1): bar((.02, .60, .62), (s * 1.035, 1.70, 1.42), GLASS, (.04, .055, .06), .01, 1, rot(s * .1, 'Z')); bar((.02, .1, 1.7), (s * 1.105, 1.02, 1.95), TRIM, OR, .003); bar((.08, .32, .18), (s * 1.24, 1.65, 1.9), TRIM, BLK, .03, 2)
    bar((1.2, .28, .04), (0, .86, l - .02), TRIM, BLK, .02); bar((2.1, .2, .16), (0, .52, l - .02), TRIM, (.3, .3, .3), .04, 2)
    return 'big2'
def stretcher_at(x, z, y0=0):
    for s in (-1, 1):
        tubep('rail', [(x + s * .29, y0 + .62, z - .95), (x + s * .29, y0 + .62, z + .95)], .018, TRIM, (.5, .42, .06), 8); tubep('x1', [(x + s * .27, y0 + .60, z - .6), (x + s * .27, y0 + .10, z + .55)], .016, TRIM, (.4, .4, .4), 8); tubep('x2', [(x + s * .27, y0 + .60, z + .6), (x + s * .27, y0 + .10, z - .55)], .016, TRIM, (.4, .4, .4), 8)
        for q in (-.6, .6): obj('cast', cyl(.065, .04, (x + s * .27, y0 + .065, z + q), 'X', 16), TRIM, big.RUB)
        tubep('side', [(x + s * .31, y0 + .66, z - .3), (x + s * .33, y0 + .86, z - .25), (x + s * .33, y0 + .86, z + .25), (x + s * .31, y0 + .66, z + .3)], .011, TRIM, (.5, .5, .5), 8)
    o = bar((.56, .10, 1.86), (x, y0 + .69, z), TRIM, (.06, .09, .14), .04, 3); o = obj('sheet', grid_box(np.linspace(-.29, .29, 15), [.745, .765], np.linspace(-.62, .75, 30)), TRIM, (.62, .62, .58)); p = co(o); p[:, 1] += .03 * noise(p, 7, 4) + y0; p[:, 0] += x; p[:, 2] += z
    d = np.hypot(p[:, 0] - x + .05, (p[:, 2] - z) * .8); setco(o, p); bar((.42, .09, .26), (x, y0 + .80, z - .78), TRIM, (.6, .6, .57), .04, 3); [bar((.6, .012, .06), (x, y0 + .80, z + q), TRIM, (.45, .16, .03), .004) for q in (-.2, .4)]
def stretcher(): stretcher_at(0, 0); medbag_at(.0, .05, .79); return 'big2'
CROSS = (.62, .64, .62)
def medbag_at(x, z, y0=0):
    bar((.46, .26, .28), (x, y0 + .14, z), TRIM, (.42, .05, .03), .05, 3); bar((.30, .14, .05), (x, y0 + .12, z + .155), TRIM, (.36, .04, .025), .03, 2); bar((.47, .03, .29), (x, y0 + .20, z), TRIM, (.55, .55, .5), .01); tubep('h', [(x - .12, y0 + .26, z), (x - .1, y0 + .34, z), (x + .1, y0 + .34, z), (x + .12, y0 + .26, z)], .012, TRIM, BLK, 8)
    bar((.12, .04, .012), (x, y0 + .12, z + .185), TRIM, CROSS, .003); bar((.04, .12, .012), (x, y0 + .12, z + .185), TRIM, CROSS, .003)
def medbag(): medbag_at(0, 0); [obj('roll', cyl(.045, .06, (.36 + .1 * k, .045, .1 - .16 * k), 'X', 16), TRIM, (.62, .62, .58)) for k in range(2)]; bar((.16, .02, .1), (-.34, .012, .16), TRIM, (.55, .55, .55), .004); return 'vinyl'
def medcab():               # on a wall: back at z = 0, facing +z
    bar((.52, .62, .16), (0, 1.45, .08), TRIM, (.60, .61, .59), .02, 2); bar((.50, .60, .02), (.50, 1.45, .30), TRIM, (.62, .63, .61), .01, 1, rot(-1.15, 'Y')); bar((.46, .56, .01), (0, 1.45, .158), TRIM, (.10, .11, .11), .003)
    for y in (1.28, 1.45, 1.62): bar((.46, .014, .08), (0, y, .20), TRIM, (.5, .5, .5), .003)
    for i in range(7): obj('btl', cyl(.024, .08 + .02 * (i % 3), (-.17 + .06 * i, 1.29 + (.17 if i % 2 else 0) + .05, .205), 'Y', 10), TRIM, [(.6, .3, .05), (.6, .6, .56), (.1, .25, .4)][i % 3])
    bar((.24, .24, .014), (0, 1.92, .008), TRIM, (.02, .22, .08), .003); bar((.17, .055, .012), (0, 1.92, .02), LAMP, (.45, .62, .48), .003); bar((.055, .17, .012), (0, 1.92, .02), LAMP, (.45, .62, .48), .003); return 'vinyl'
def biocase():
    Y = (.55, .42, .03); bar((.74, .30, .46), (0, .17, 0), TRIM, Y, .035, 3); bar((.76, .10, .48), (0, .39, -.05), TRIM, tuple(c * .9 for c in Y), .03, 3, rot(-.22, 'X')); [bar((.07, .1, .03), (s * .24, .32, .235), TRIM, BLK, .008) for s in (-1, 1)]
    for k in range(3): a = k / 3 * math.tau + math.pi / 2; bpy.ops.mesh.primitive_torus_add(major_radius=.052, minor_radius=.010, major_segments=20, minor_segments=6, ); o = bpy.context.object; setco(o, co(o) + C(.055 * math.cos(a), .17 + .055 * math.sin(a), .234)); o['cls'], o['col'] = TRIM, BLK; car.parts.append(o)
    for s in (-1, 1): obj('jar', cyl(.05, .15, (s * .14, .47, .02), 'Y', 14), TRIM, (.20, .34, .05)); obj('lid', cyl(.053, .03, (s * .14, .56, .02), 'Y', 14), TRIM, BLK)
    return 'vinyl'
def jerry():                # fuel: two cans and a crate of bottles
    for x, z, a in ((-.28, 0, .2), (-.02, -.18, -.35)):
        R = rot(a, 'Y'); T = lambda q: tuple(Matrix.Translation((x, 0, z)) @ R @ Vector(q)); bar((.17, .40, .32), T((0, .21, 0)), TRIM, (.40, .045, .02), .04, 3, R); bar((.175, .26, .05), T((0, .2, 0)), TRIM, (.32, .035, .015), .01, 1, R @ rot(.75, 'X')); obj('cap', cyl(.03, .06, T((0, .44, .1)), 'Y', 14), TRIM, BLK); bar((.03, .03, .18), T((0, .465, -.03)), TRIM, (.34, .04, .02), .01, 1, R)
    W = (.30, .22, .13)
    for s in (-1, 1): bar((.02, .22, .32), (.36 + s * .20, .12, .06), TRIM, W, .003); bar((.40, .22, .02), (.36, .12, .06 + s * .16), TRIM, W, .003)
    bar((.4, .02, .32), (.36, .02, .06), TRIM, W, .003)
    for i in range(6): X, Z = .24 + (i % 3) * .12, -.02 + (i // 3) * .15; lathe('b', [(0, .03), (.040, .03), (.042, .20), (.016, .27), (.015, .34), (0, .34)], 12, TRIM, (.05, .14, .05)); p = co(car.parts[-1]); p[:, 0] += X; p[:, 2] += Z; setco(car.parts[-1], p); bar((.02, .06, .02), (X, .36, Z), TRIM, (.6, .56, .45), .004)
    return 'vinyl'
def ammobox():
    G = (.13, .16, .08); bar((.86, .30, .42), (0, .16, 0), TRIM, G, .012); bar((.86, .03, .42), (0, .46, -.26), TRIM, tuple(c * 1.15 for c in G), .01, 1, rot(-1.25, 'X')); [bar((.05, .32, .44), (s * .40, .16, 0), TRIM, tuple(c * .8 for c in G), .006) for s in (-1, 1)]
    for i in range(9): bar((.075, .13, .05), (-.31 + .077 * i, .32, .06 + .02 * (i % 2)), TRIM, (.30, .22, .10) if i % 3 else (.12, .12, .13), .006)
    for i in range(16): obj('rd', cyl(.006, .035, (-.3 + .04 * i, .325, -.09 + .02 * (i % 3)), 'Y', 8), TRIM, (.55, .38, .12))
    text('AMMO', .12, (0, .17, .213), Matrix(), (.55, .5, .2), depth=.002); bar((.12, .11, .28), (.60, .055, .05), TRIM, G, .01, 1, rot(.4, 'Y')); return 'vinyl'
def locker():               # gun cabinet, broken open. Back at z = -.25
    S_ = (.10, .12, .15); h = 2.0
    bar((1.8, h, .04), (0, h / 2, -.23), TRIM, S_, .005); [bar((.04, h, .5), (x, h / 2, 0), TRIM, S_, .005) for x in (-.88, 0, .88)]; bar((1.8, .04, .5), (0, h - .02, 0), TRIM, S_, .005); bar((1.8, .10, .5), (0, .05, 0), TRIM, S_, .005)
    bar((.86, 1.86, .025), (-.44, 1.02, .25), TRIM, tuple(c * 1.3 for c in S_), .008); [bar((.4, .012, .03), (-.44, 1.62 + .05 * k, .255), TRIM, BLK, .003) for k in range(5)]; bar((.04, .14, .03), (-.10, 1.0, .275), TRIM, STEEL, .008)
    bar((.86, 1.86, .025), (1.18, 1.02, .52), TRIM, tuple(c * 1.3 for c in S_), .008, 1, rot(-1.05, 'Y')); bar((.82, .03, .4), (.44, 1.62, -.02), TRIM, tuple(c * .8 for c in S_), .004); bar((.82, .05, .1), (.44, 1.05, -.12), TRIM, (.06, .05, .04), .01)
    for i, x in enumerate((.16, .34, .70)):                                                               # what is left in the rack
        bar((.035, .80, .05), (x, .95, -.10), TRIM, (.045, .045, .05), .008); bar((.035, .32, .09), (x, .32, -.08), TRIM, (.12, .07, .035) if i % 2 else BLK, .015); obj('br', cyl(.010, .34, (x, 1.50, -.10), 'Y', 10), TRIM, (.05, .05, .055))
    for x in (.2, .42, .62): bar((.15, .16, .22), (x, 1.72, -.05), TRIM, (.13, .16, .08), .008)
    text('ARMS', .11, (-.44, 1.42, .266), Matrix(), (.55, .5, .1), depth=.002); return 'big2'
def bench():                # a tool bench with pegboard. Back at z = -.35
    W = (.26, .18, .10); bar((1.9, .07, .7), (0, .90, 0), TRIM, W, .012); [bar((.08, .87, .08), (sx * .86, .435, sz * .28), TRIM, tuple(c * .7 for c in W), .008) for sx in (-1, 1) for sz in (-1, 1)]; bar((1.75, .04, .6), (0, .28, 0), TRIM, tuple(c * .8 for c in W), .008)
    bar((1.9, .85, .03), (0, 1.42, -.33), TRIM, (.33, .27, .19), .005); R = np.random.default_rng(6)
    for i in range(9): x = -.8 + i * .2; l = R.uniform(.16, .34); bar((.028, l, .02), (x, 1.62 - l / 2, -.30), TRIM, (.42, .05, .03) if i % 3 == 0 else (.3, .3, .31), .006); bar((.08 if i % 2 else .05, .05, .025), (x, 1.64, -.30), TRIM, (.36, .36, .37), .006)
    bar((.14, .13, .22), (-.74, 1.0, .16), TRIM, (.08, .12, .2), .015); bar((.2, .06, .06), (-.74, 1.09, .3), TRIM, STEEL, .01); bar((.46, .22, .22), (.55, 1.05, -.1), TRIM, (.42, .05, .035), .015, 2); bar((.47, .02, .23), (.55, 1.12, -.1), TRIM, (.5, .5, .5), .004)
    for i in range(4): obj('pip', cyl(.032, .24, (.02 + .02 * i, .97 + .012 * (i % 2), .16 - .09 * i), 'X', 14), TRIM, (.3, .3, .32))
    for x in (-.5, .1, .6): bar((.36, .22, .4), (x, .41, 0), TRIM, (.30, .21, .12), .006)
    return 'wood2'
def gunbench():             # where a safe room's guns are worked on: a steel-framed bench with a rubber mat, drawers, a vice, a rack board and a lamp. Back at z = -.35
    W, S_ = (.23, .155, .085), (.10, .115, .13); R = np.random.default_rng(12)
    bar((2.1, .06, .72), (0, .90, 0), TRIM, W, .010, 2); bar((2.12, .045, .03), (0, .90, .365), TRIM, S_, .006); [bar((.07, .87, .07), (sx * .99, .435, sz * .30), TRIM, S_, .006) for sx in (-1, 1) for sz in (-1, 1)]; bar((2.0, .035, .60), (0, .22, 0), TRIM, tuple(c * .8 for c in W), .006)
    bar((1.10, .008, .46), (-.10, .934, .08), TRIM, (.035, .085, .055), .003); [bar((1.06, .003, .004), (-.10, .9385, -.12 + .1 * k), TRIM, (.10, .22, .15), .0004) for k in range(5)]                                            # the mat
    bar((.52, .50, .60), (.70, .62, 0), TRIM, (.34, .045, .03), .008, 2); [(bar((.46, .125, .02), (.70, .44 + .155 * k, .305), TRIM, (.40, .055, .038), .005), bar((.20, .018, .03), (.70, .46 + .155 * k, .325), TRIM, STEEL, .005)) for k in range(3)]      # drawers
    bar((2.1, .95, .03), (0, 1.48, -.335), TRIM, (.20, .17, .13), .005); bar((2.1, .05, .05), (0, 1.97, -.33), TRIM, S_, .006); [bar((.05, 1.10, .05), (s * 1.03, 1.45, -.33), TRIM, S_, .006) for s in (-1, 1)]
    for i in range(20):
        for k in range(8): bar((.010, .010, .004), (-.95 + .1 * i, 1.10 + .1 * k, -.318), TRIM, (.05, .04, .03), .0008)
    text('GUNSMITH', .13, (0, 1.80, -.312), Matrix(), (.62, .52, .30), depth=.003)
    for i, (x, l) in enumerate(((-.94, .20), (-.86, .26), (-.78, .17), (.80, .24), (.88, .18), (.96, .28))): bar((.018, l, .014), (x, 1.58 - l / 2, -.30), TRIM, (.34, .34, .36), .005); bar((.030, .10, .028), (x, 1.56 - l - .03, -.30), TRIM, (.42, .06, .035) if i % 2 else (.10, .10, .11), .008)
    bar((.10, .10, .16), (-.90, .98, .20), TRIM, (.07, .11, .17), .012, 2); bar((.18, .055, .045), (-.90, 1.055, .29), TRIM, STEEL, .008); bar((.18, .055, .045), (-.90, 1.055, .22), TRIM, STEEL, .008); obj('vs', cyl(.010, .20, (-.90, 1.00, .36), 'Z', 12), TRIM, STEEL); obj('vh', cyl(.006, .15, (-.90, 1.00, .455), 'X', 10), TRIM, STEEL)      # the vice
    tubep('lamp', [(.96, .93, -.24), (.96, 1.28, -.24), (.70, 1.55, -.10)], .011, TRIM, BLK, 10); o = lathe('shade', [(.030, 0), (.036, .03), (.105, -.085), (.098, -.085), (.030, .015)], 28, TRIM, (.07, .18, .11)); p = co(car.parts[-1]); p[:, 0] += .66; p[:, 1] += 1.56; p[:, 2] += -.08; setco(car.parts[-1], p); obj('glow', cyl(.058, .012, (.66, 1.505, -.08), 'Y', 24), LAMP, (1, .86, .62))
    for i, c in enumerate(((.16, .20, .10), (.30, .22, .09), (.16, .20, .10))): bar((.30, .17, .34), (-.72 + .42 * i, .325, .02), TRIM, c, .006); bar((.31, .02, .35), (-.72 + .42 * i, .405, .02), TRIM, tuple(v * .8 for v in c), .004)
    lathe('tin', [(0, .93), (.042, .93), (.042, 1.02), (.018, 1.05), (.014, 1.09), (0, 1.09)], 18, TRIM, (.45, .30, .05)); p = co(car.parts[-1]); p[:, 0] += .62; p[:, 2] += .18; setco(car.parts[-1], p); bar((.20, .03, .14), (.82, .945, .16), TRIM, (.40, .37, .30), .010, 2, rot(.3, 'Y'))
    return 'wood2'
def tools():                # on the floor: an open toolbox, lengths of pipe, a coil of wire
    red = (.42, .05, .035); bar((.50, .20, .24), (0, .11, 0), TRIM, red, .012, 2); bar((.44, .02, .18), (0, .205, 0), TRIM, BLK, .004); bar((.50, .05, .24), (0, .30, -.15), TRIM, tuple(c * .9 for c in red), .012, 2, rot(-1.1, 'X'))
    for i in range(5): bar((.02, .02, .3 - .03 * i), (-.16 + .08 * i, .225, .0), TRIM, (.4, .4, .42) if i % 2 else (.5, .38, .05), .005, 1, rot(.3 * i - .5, 'Y'))
    for i in range(3): obj('pip', cyl(.034, .36, (.50, .036 + (.058 if i == 2 else 0), -.05 + .07 * i - (.105 if i == 2 else 0)), 'X', 14), TRIM, (.3, .3, .32))
    tubep('wire', [((.09 + .004 * k) * math.cos(k * .5) - .42, .02 + .0006 * k, (.09 + .004 * k) * math.sin(k * .5) + .1) for k in range(38)], .007, TRIM, (.45, .06, .02), 6); return 'vinyl'
def diamond(z, r=.13):
    for s in (-1, 1):
        R = rot(0 if s > 0 else math.pi, 'Y'); bar((r * 1.42, r * 1.42, .008), (0, .52, s * z), TRIM, (.62, .03, .02), .004, 1, R @ rot(math.pi / 4, 'Z')); bar((r * 1.2, r * 1.2, .010), (0, .52, s * (z + .001)), TRIM, (.72, .70, .64), .004, 1, R @ rot(math.pi / 4, 'Z')); bar((r * 1.12, r * 1.12, .012), (0, .52, s * (z + .001)), TRIM, (.62, .03, .02), .004, 1, R @ rot(math.pi / 4, 'Z'))
        bm = bmesh.new(); P = [(0, -.055), (.032, -.045), (.045, -.012), (.03, .022), (.022, .006), (.008, .065), (-.018, .03), (-.026, .008), (-.042, -.012), (-.034, -.044)]; V = [bm.verts.new((x * s, .52 + y, s * (z + .009))) for x, y in P]; bm.faces.new(V); ex = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:]); [setattr(v, 'co', v.co + Vector((0, 0, -s * .004))) for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)]; obj('flame', bm, TRIM, (.78, .76, .7), False)
def oil():
    props.barrel(); BR = max(float(np.hypot(co(o)[:, 0], co(o)[:, 2]).max()) for o in car.parts) + .002
    for o in car.parts:
        if o['cls'] == PAINT: o['cls'], o['col'] = TRIM, (.46, .035, .02)
    for y in (.20, .74): lathe('band', [(.30, y - .035), (BR, y - .034), (BR, y + .034), (.30, y + .035)], 48, TRIM, (.62, .45, .04))
    diamond(BR); return 'vinyl'
def ext():                  # on its bracket: back at z = 0, facing +z; middle at y = 0
    R_ = (.50, .025, .018); bar((.24, .74, .012), (0, .05, .006), TRIM, (.55, .55, .52), .004); bar((.20, .16, .006), (0, .33, .014), TRIM, (.55, .03, .02), .002); lathe('cyl', [(0, -.27), (.070, -.27), (.078, -.255), (.078, .10), (.066, .15), (.030, .185), (.022, .20), (.022, .225), (0, .225)], 28, TRIM, R_); p = co(car.parts[-1]); p[:, 2] += .10; setco(car.parts[-1], p)
    lathe('lab', [(.0785, -.12), (.080, -.119), (.080, .03), (.0785, .031)], 28, TRIM, (.62, .60, .54)); p = co(car.parts[-1]); p[:, 2] += .10; setco(car.parts[-1], p); bar((.05, .04, .06), (0, .235, .10), TRIM, STEEL, .008); bar((.022, .018, .15), (0, .275, .135), TRIM, BLK, .005, 1, rot(-.25, 'X')); bar((.022, .014, .13), (0, .24, .165), TRIM, BLK, .005, 1, rot(.2, 'X')); obj('gauge', cyl(.018, .015, (.03, .225, .12), 'Z', 12), TRIM, (.6, .6, .5))
    tubep('hose', [(-.03, .22, .10), (-.10, .20, .11), (-.115, .08, .11), (-.105, -.10, .11), (-.098, -.16, .11)], [.011, .011, .011, .013, .020], TRIM, BLK, 10); bar((.17, .025, .10), (0, .02, .08), TRIM, STEEL, .005); return 'vinyl'
def table():                # shop table, 3.2 long (x), .9 deep, .9 high
    W = (.30, .20, .115); [bar((3.2, .045, .215), (0, .88, -.335 + .223 * k), TRIM, tuple(c * q for c in W), .006) for k, q in enumerate((1, .86, 1.08, .94))]; [bar((.09, .86, .09), (sx * 1.46, .43, sz * .36), TRIM, tuple(c * .75 for c in W), .008) for sx in (-1, 1) for sz in (-1, 1)]
    for sz in (-1, 1): bar((2.9, .11, .035), (0, .80, sz * .37), TRIM, tuple(c * .8 for c in W), .006)
    for sx in (-1, 1): bar((.035, .11, .74), (sx * 1.46, .80, 0), TRIM, tuple(c * .8 for c in W), .006); bar((.05, .08, .74), (sx * 1.46, .22, 0), TRIM, tuple(c * .7 for c in W), .006)
    bar((2.9, .08, .05), (0, .22, 0), TRIM, tuple(c * .7 for c in W), .006); return 'wood2'
def goods():                # what stood on it
    R = np.random.default_rng(8)
    for i in range(13):
        x, z = -1.35 + i * .225 + R.uniform(-.04, .04), R.uniform(-.27, .27); q = i % 4
        if q == 0: bar((.24, .16, .2), (x, .985, z), TRIM, (.36, .25, .14), .006, 1, rot(R.uniform(-.4, .4), 'Y'))
        elif q == 1: obj('tin', cyl(.05, .13, (x, .97, z), 'Y', 18), TRIM, [(.45, .05, .03), (.06, .16, .3), (.5, .38, .06)][i % 3])
        elif q == 2: bar((.2, .05, .15), (x, .93, z), TRIM, (.12, .2, .12), .005, 1, rot(R.uniform(-.6, .6), 'Y'))
        else: lathe('jug', [(0, .905), (.055, .905), (.06, 1.05), (.02, 1.12), (.02, 1.15), (0, 1.15)], 16, TRIM, (.5, .5, .46)); p = co(car.parts[-1]); p[:, 0] += x; p[:, 2] += z; setco(car.parts[-1], p)
    return 'vinyl'

def livery(r):
    """Black and white, with the front scraped to bare metal where it hit."""
    p = r['p'].astype(float); paint = (r['c'] == 0); door = (p[:, 2] > -1.0) & (p[:, 2] < .80) & (p[:, 1] < .985) | (p[:, 1] > 1.42); q = np.repeat(door.reshape(-1, 3).mean(1) > .5, 3); s = r['s'][:, :3] / 255.; base = np.ones((len(p), 3));  hit = sst(1.05, 1.6, p[:, 2]) * sst(.42, .62, fbm(p, 7, 3, 41)); dirt = sst(.45, .7, fbm(p, 4, 4, 42) + .25 * (1 - sst(.3, .8, p[:, 1])))
    c = lerp(lerp(base, C(.22, .19, .17) / np.maximum(s, .05), .8 * hit), C(.13, .11, .09) / np.maximum(s, .05), .45 * dirt) * s; r['s'][paint, :3] = np.round(np.clip(c, 0, 1)[paint] * 255); r['s'][paint, 3] = 0; return r
def grubby(r, k=.35):
    p = r['p'].astype(float); d = (sst(.45, .72, fbm(p * C(1, .35, 1), 3.2, 4, 51)) * k + .5 * k * (1 - sst(.2, .9, p[:, 1]))) * (r["c"] < 2); r['s'][:, :3] = np.round(lerp(r['s'][:, :3] / 255., C(.10, .085, .07), d) * 255); r['s'][:, 3] = np.where(r['c'] == 0, 0, r['s'][:, 3]); return r
if __name__ == '__main__':
    blob, idx, n = b'', {}, 0; rec = {'police': 'big', 'big2': 'big', 'wood2': 'wood', 'vinyl': 'vinyl'}; os.makedirs(TMP, exist_ok=True)
    for f in (police, ambulance, stretcher, medbag, medcab, biocase, jerry, ammobox, locker, bench, tools, oil, ext, table, goods, gunbench):
        clear(); car.parts.clear(); kind = f(); props.AO_DIST = .9 if kind in ('police', 'big2') else .35; r = props.finish(rec[kind]); r = livery(r) if kind == 'police' else grubby(r, .35 if kind == 'big2' else .22)
        lo, hi = r['p'].min(0), r['p'].max(0); idx[f.__name__] = [n, len(r), [round(float(v), 3) for v in (*lo, *hi)]]; n += len(r); blob += r.tobytes(); print(f.__name__, len(r) // 3, 'tris', lo.round(2), hi.round(2), flush=True)
    open(f'{OUT}/scene.bin', 'wb').write(blob); json.dump(idx, open(f'{OUT}/scene.json', 'w')); print(len(blob) // 1024, 'KB')
