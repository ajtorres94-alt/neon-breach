"""The county rescue helicopter -> client/models/heli.bin + heli.json: heli (body), rotor (main rotor and hub, turning about y at the origin), fan (tail fan, about x).
Our own design: a light twin with a wrap-round canopy, a fan built into the fin and tubular skids. No real maker, service or type is shown.
Nose is +z, skids stand on y = 0. Same vertices as scenes.py."""
import json, math, os, sys
import numpy as np, bpy, bmesh
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import car, props
from car import obj, cyl, PAINT, TRIM, GLASS, LAMP
from props import lathe, tubep
from bigprops import bar, BLK, STEEL
from scenes import text, SIDE, rot
from infected import clear, co, setco, fbm, sst, lerp, C, OUT, TMP
NAVY, PALE, ORANGE, DK = (.022, .042, .085), (.60, .61, .60), (.62, .17, .02), (.03, .032, .036)
ST = [  # z, middle, half width, half height, squareness
    (2.62, 1.02, .02, .02, 2), (2.55, 1.03, .24, .19, 2), (2.38, 1.06, .44, .35, 2.1), (2.10, 1.12, .62, .52, 2.2), (1.70, 1.22, .75, .70, 2.4), (1.20, 1.32, .82, .84, 2.6), (.60, 1.37, .85, .90, 2.8), (0, 1.38, .85, .90, 2.8), (-.60, 1.38, .82, .88, 2.7),
    (-1.10, 1.42, .74, .78, 2.5), (-1.60, 1.54, .56, .56, 2.3), (-2.10, 1.66, .36, .37, 2.1), (-2.60, 1.72, .25, .27, 2), (-3.60, 1.76, .205, .22, 2), (-4.70, 1.80, .165, .18, 2), (-5.55, 1.84, .13, .15, 2), (-5.62, 1.84, .02, .02, 2)]
def ring(z, n=72, grow=0):
    a = np.array(ST)[::-1]; m, w, h, e = [np.interp(z, a[:, 0], a[:, k]) for k in range(1, 5)]; t = np.arange(n) / n * math.tau; c, s = np.cos(t), np.sin(t); r = 2 / e
    return np.stack([(w + grow) * np.sign(c) * np.abs(c) ** r, m + (h + grow) * np.sign(s) * np.abs(s) ** r, np.full(n, z)], 1)
def skin():
    zs = np.concatenate([np.linspace(2.62, 2.3, 8), np.linspace(2.2, -2.2, 56)[0:], np.linspace(-2.35, -5.62, 18)]); R = [ring(z) for z in zs]; n = 72
    k = np.array([[.25, .5, .25]]);                                                            # ease the kinks between stations
    P = np.array(R); P[1:-1] = .25 * P[:-2] + .5 * P[1:-1] + .25 * P[2:]
    side = lambda c: abs(c[0]); L = [[], [], [], []]
    def kind(c, nz):
        x, y, z = abs(c[0]), c[1], c[2]
        ws = z > 1.02 and y > 1.06 + .10 * max(0, z - 1.6) and not (y > 1.98 and z < 1.25)
        if ws and x > .035 and not (1.10 < z < 1.20 and x > .3) and z < 2.33: return 1                                       # the canopy, split by a centre post and door pillars
        if .10 < z < .98 and 1.42 < y < 1.98 and x > .55: return 1
        if -.86 < z < -.06 and 1.42 < y < 1.94 and x > .55: return 1
        if z > 1.25 and .52 < y < .86 and x > .25 and z < 2.15: return 1                                                         # chin windows
        return 0
    for i in range(len(P) - 1):
        for j in range(n): q = [P[i][j], P[i][(j + 1) % n], P[i + 1][(j + 1) % n], P[i + 1][j]]; L[kind(np.mean(q, 0), 0)].append(q)
    for g, (cls, col) in enumerate([(PAINT, (1, 1, 1)), (GLASS, (.018, .024, .030))]):
        bm = bmesh.new(); V = {}
        for q in L[g]:
            vs = [V.get(tuple(np.round(p, 5))) or V.setdefault(tuple(np.round(p, 5)), bm.verts.new(p * (1 if g == 0 else 1))) for p in q]
            if len(set(vs)) == 4: bm.faces.new(vs)
        o = obj('skin%d' % g, bm, cls, col)
    # rubber seals round every pane
    E = {}
    for q in L[1]:
        for a in range(4): e = frozenset((tuple(np.round(q[a], 4)), tuple(np.round(q[(a + 1) % 4], 4)))); E[e] = E.get(e, 0) + 1
    adj = {}
    for e, c in E.items():
        if c == 1: a, b = tuple(e); adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    seen = set()
    for a in list(adj):
        if a in seen: continue
        path = [a]; seen.add(a)
        while True:
            nx = [b for b in adj[path[-1]] if b not in seen]
            if not nx: break
            path.append(nx[0]); seen.add(nx[0])
        if len(path) > 6:
            P2 = np.array(path + path[:1]); m = np.array([np.interp(P2[:, 2], np.array(ST)[::-1][:, 0], np.array(ST)[::-1][:, 1])]).T
            for _ in range(2): P2[1:-1] = .25 * P2[:-2] + .5 * P2[1:-1] + .25 * P2[2:]
            tubep('seal', [tuple(p) for p in P2], .012, TRIM, DK, 5)
def body():
    skin()
    for s in (-1, 1):
        for z0, z1, y0, y1 in ((.02, 1.08, .72, 2.06), (-.96, .02, .72, 2.06)):                                                 # door seams, handles, hinges
            e = [(z0, y0), (z1, y0), (z1, y1), (z0, y1), (z0, y0)]; pts = []
            for (a, b), (c, d) in zip(e, e[1:]):
                for t in np.linspace(0, 1, 9)[:-1]: z, y = a + (c - a) * t, b + (d - b) * t; r = ring(z); r = r[r[:, 0] * s > 0]; pts.append((s * float(np.interp(y, r[np.argsort(r[:, 1])][:, 1], np.abs(r[np.argsort(r[:, 1])][:, 0]))) + s * .002, y, z))
            tubep('seam', pts + pts[:1], .006, TRIM, DK, 5); bar((.03, .035, .16), (s * .862, 1.28, z0 + .16), TRIM, STEEL, .01, 2); [bar((.025, .09, .05), (s * .858, y, z1 - .03), TRIM, DK, .008) for y in (.95, 1.36)]
        # engines on the roof: cowls, intakes, exhausts
        o = lathe('cowl', [(.02, 0), (.15, .03), (.215, .18), (.235, .55), (.225, 1.15), (.17, 1.62), (.13, 1.70)], 28, PAINT, (1, 1, 1)); p = co(o); setco(o, np.stack([p[:, 0] * .95 + s * .27, p[:, 2] * .85 + 2.32, .82 - p[:, 1]], 1))
        lathe('int', [(.0, 0), (.10, .005), (.145, .0), (.165, .03), (.15, .06)], 24, TRIM, DK); o = car.parts[-1]; p = co(o); setco(o, np.stack([p[:, 0] + s * .27, p[:, 2] + 2.33, .845 - p[:, 1]], 1))
        for k in range(9): bar((.010, .16, .02), (s * .485, 2.34, .34 - .075 * k), TRIM, DK, .003)
        tubep('exh', [(s * .28, 2.34, -.72), (s * .34, 2.38, -.95), (s * .46, 2.44, -1.12)], [.10, .105, .115], TRIM, (.16, .12, .10), 20); obj('eh', cyl(.09, .01, (s * .50, 2.462, -1.17), 'Z', 20), TRIM, (.005, .005, .005))
        # skids
        tubep('skid', [(s * 1.10, .30, 2.02), (s * 1.10, .13, 1.86), (s * 1.10, .055, 1.62), (s * 1.10, .045, 1.2), (s * 1.10, .045, -1.35), (s * 1.10, .07, -1.55)], .045, TRIM, DK, 14)
        for z in (.98, -.72): tubep('strut', [(0, .60, z), (s * .45, .58, z), (s * .86, .42, z), (s * 1.06, .10, z), (s * 1.10, .05, z)], .038, TRIM, DK, 12); obj('clamp', cyl(.058, .13, (s * 1.10, .05, z), 'Z', 14), TRIM, STEEL)
        bar((.20, .025, 1.35), (s * 1.02, .30, .12), TRIM, (.10, .10, .11), .01); [tubep('ss', [(s * 1.10, .06, z), (s * 1.02, .30, z)], .014, TRIM, STEEL, 8) for z in (-.4, .64)]; [bar((.18, .004, .02), (s * 1.02, .315, -.5 + .1 * k), TRIM, (.3, .3, .3), .001) for k in range(13)]
        # tail plane with end plates
        bar((.95, .035, .34), (s * .60, 1.86, -4.55), PAINT, (1, 1, 1), .015, 3); bar((.035, .50, .42), (s * 1.08, 1.88, -4.58), PAINT, (1, 1, 1), .015, 3)
        obj('nav', cyl(.028, .05, (s * 1.105, 1.90, -4.36), 'X', 12), LAMP, (.7, .03, .02) if s < 0 else (.02, .55, .10))
        text('RESCUE', .30, (s * .862, 1.16, -.02 - .0), SIDE(s), (.75, .76, .74), depth=.003); text('NB-07', .17, (s * .212, 1.77, -3.3), SIDE(s), (.75, .76, .74), depth=.003); text('COUNTY AIR', .10, (s * .858, .92, -.02), SIDE(s), (.62, .30, .06), depth=.003)
        tubep('rail', [(s * .60, 2.23, .75), (s * .62, 2.29, .60), (s * .60, 2.29, -.5), (s * .58, 2.2, -.7)], .014, TRIM, STEEL, 8)
    # spine between the engines, mast fairing, beacon, aerials
    bar((.34, .26, 1.7), (0, 2.38, -.02), PAINT, (1, 1, 1), .10, 5); lathe('mast', [(.24, 2.44), (.20, 2.56), (.10, 2.64), (.062, 2.66), (.062, 2.98)], 28, TRIM, DK); obj('bcn', cyl(.05, .09, (0, 2.56, -.72), 'Y', 16), LAMP, (.75, .04, .02))
    for z, h, a in ((-1.55, .34, .5), (1.05, .22, .3)): tubep('ant', [(0, 2.1 if z < 0 else 2.18, z), (0, (2.1 if z < 0 else 2.18) + h, z - a * h)], .008, TRIM, DK, 6)
    bar((.02, .16, .22), (0, 1.98 + .02, -3.1), TRIM, (.5, .5, .5), .006); tubep('pitot', [(.12, .98, 2.5), (.12, .95, 2.86)], .012, TRIM, STEEL, 8); [tubep('wip', [(s * .06, 1.36, 2.30), (s * .30, 1.70, 1.93)], .010, TRIM, DK, 6) for s in (-1, 1)]
    # the drive shaft cover and rivet lines along the boom
    bar((.10, .06, 2.7), (0, 2.02, -3.35), PAINT, (1, 1, 1), .02, 2)
    for z in np.linspace(-2.3, -5.0, 9):
        r = ring(z, 28, .001)
        for q in r: obj('riv', cyl(.006, .004, tuple(q), 'X', 5), TRIM, (.18, .19, .2), False) if abs(q[0]) > .06 else None
    # belly: winch, landing lamp, the searchlight on its yoke
    bar((.55, .12, 1.5), (0, .50, .1), TRIM, DK, .04, 3); obj('ll', cyl(.09, .05, (.25, .52, 1.55), 'Y', 20), LAMP, (.7, .7, .62)); bar((.09, .16, .09), (-.0, .46, 1.35), TRIM, DK, .02)
    lathe('spot', [(.0, 0), (.10, .0), (.135, .05), (.165, .26), (.175, .30), (.165, .31)], 28, TRIM, DK); o = car.parts[-1]; R = np.array(rot(2.0, 'X'))[:3, :3]; setco(o, co(o) @ R.T + C(0, .36, 1.32)); f = R @ C(0, 1, 0)
    obj('lens', cyl(.158, .012, (0, 0, 0), 'Y', 28), LAMP, (.95, .95, .88)); o = car.parts[-1]; setco(o, co(o) @ R.T + C(0, .36, 1.32) + f * .305); [tubep('yoke', [(s * .0, .46, 1.35), (s * .19, .42, 1.36), (s * .19, .34, 1.42)], .014, TRIM, STEEL, 8) for s in (-1, 1)]
    bar((.14, .14, .5), (.62, 2.10, -.15), TRIM, (.35, .08, .02), .03, 3); obj('drum', cyl(.10, .16, (.90, 2.16, .12), 'Z', 20), TRIM, STEEL); tubep('arm', [(.60, 2.16, .12), (1.02, 2.16, .12)], .03, TRIM, DK, 10); tubep('hook', [(1.0, 2.10, .12), (1.0, 1.72, .12)], .006, TRIM, STEEL, 6); bar((.05, .09, .05), (1.0, 1.68, .12), TRIM, ORANGE, .015, 2)
    # fin with the fan built into it
    n = 48; Y0, Z0, RR = 2.10, -5.42, .42; out = [(-4.62, 1.98), (-4.95, 2.28), (-5.24, 2.72), (-5.42, 3.02), (-5.86, 3.05), (-5.92, 2.9), (-5.90, 2.2), (-5.86, 1.7), (-5.70, 1.42), (-5.40, 1.36), (-5.10, 1.46), (-4.84, 1.66)]
    t = np.linspace(0, 1, len(out) + 1); c = np.array(out + out[:1]); s_ = np.linspace(0, 1, n, endpoint=False); O = np.stack([np.interp(s_, t, c[:, 0]), np.interp(s_, t, c[:, 1])], 1)
    for _ in range(2): O = .25 * np.roll(O, 1, 0) + .5 * O + .25 * np.roll(O, -1, 0)
    ang = np.arctan2(O[:, 1] - Y0, O[:, 0] - Z0); bm = bmesh.new(); rows = []
    for x, k in ((-.10, 0), (-.085, .04), (.085, .04), (.10, 0)): pass
    rings = [[(x, Y0 + math.sin(a) * RR, Z0 + math.cos(a) * RR) for a in ang] for x in (-.11, .11)]; outer = [[(x, o[1], o[0]) for o in O] for x in (-.035, .035)]; mid = [[(x, Y0 + math.sin(a) * (RR + .05), Z0 + math.cos(a) * (RR + .05)) for a in ang] for x in (-.13, .13)]
    order = [rings[0], mid[0], outer[0], outer[1], mid[1], rings[1]]; rows = [[bm.verts.new(p) for p in r] for r in order]
    for i in range(6):
        for j in range(n): a, b = rows[i], rows[(i + 1) % 6]; bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    obj('fin', bm, PAINT, (1, 1, 1)); [tubep('sp', [(-.02, Y0 + math.sin(a) * .06, Z0 + math.cos(a) * .06), (-.02, Y0 + math.sin(a) * RR, Z0 + math.cos(a) * RR)], .016, TRIM, DK, 8) for a in np.arange(5) / 5 * math.tau + .3]; tubep('tskid', [(0, 1.44, -5.5), (0, 1.22, -5.72), (0, 1.20, -5.9)], .018, TRIM, DK, 8); obj('tl', cyl(.03, .05, (0, 2.62, -5.92), 'Z', 12), LAMP, (.8, .8, .75))
def rotor():
    lathe('hub', [(.0, -.03), (.13, -.03), (.16, 0), (.16, .05), (.09, .09), (.05, .15), (.0, .16)], 28, TRIM, STEEL)
    for k in range(4):
        R = rot(k * math.pi / 2, 'Y'); f = lambda p: tuple(R @ Vector(p)); bar((.42, .05, .10), f((.30, .02, 0)), TRIM, DK, .012, 2, R); [obj('bolt', cyl(.016, .07, f((.30 + d, .03, .03 * e)), 'Y', 8), TRIM, STEEL) for d in (-.12, 0, .12) for e in (-1, 1)]; tubep('link', [f((.10, -.16, .12)), f((.24, .0, .09))], .012, TRIM, STEEL, 8)
        xs = np.linspace(.48, 5.0, 26); prof = [(-.17, 0), (-.05, .012), (.05, .018), (.115, .014), (.135, 0), (.10, -.009), (-.05, -.008)]; bm = bmesh.new(); rows = []
        for i, x in enumerate(xs): w = min(1, .45 + (x - .48) * 1.6) * (1 if x < 4.9 else .75); tw = .16 - .025 * x; dr = -.010 * max(0, x - .5) ** 1.35; rows.append([bm.verts.new(f((x, .03 + h + dr + z * tw * .5, z * w))) for z, h in prof])
        for a, b in zip(rows, rows[1:]):
            for j in range(7): bm.faces.new((a[j], a[(j + 1) % 7], b[(j + 1) % 7], b[j]))
        bm.faces.new(rows[0]); bm.faces.new(rows[-1]); o = obj('blade', bm, TRIM, (.045, .047, .05)); xt = 4.62; bar((.40, .020, .31), f((4.72, .03 - .010 * 4.2 ** 1.35 - .012, -.01)), TRIM, (.62, .42, .03), .006, 1, R)
    return 'heli'
def fan():
    obj('h', cyl(.075, .14, (0, 0, 0), 'X', 24), TRIM, STEEL)
    for k in range(10): a = k / 10 * math.tau; R = rot(a, 'X'); bar((.015, .32, .075), tuple(R @ Vector((0, .235, 0))), TRIM, DK, .006, 1, R @ rot(.6, 'Y'))
    return 'heli'
def coat(r):
    """Navy over a pale belly with an orange line, grime from the exhausts and oil streaks."""
    p = r['p'].astype(float); paint = r['c'] == 0; z, y = p[:, 2], p[:, 1]; line = .98 + .16 * sst(1.0, -2.2, z) + .62 * sst(-1.2, -3.2, z); b = np.where((y < line)[:, None], C(*PALE), C(*NAVY)); b = np.where((np.abs(y - line - .035) < .035)[:, None], C(*ORANGE), b)
    b = np.where(((z < -5.0) & (y > 2.62))[:, None], C(*ORANGE), b); d = .55 * sst(.45, .75, fbm(p * C(1, 1, .3), 3, 4, 7)) * (1 - .4 * sst(.8, 1.6, y)) + .5 * sst(-.9, -1.6, z) * sst(-4.5, -1.8, z) * sst(1.75, 2.1, y); c = lerp(b, C(.045, .04, .035), np.clip(d, 0, .8)) * (r['s'][:, :3] / 255.)
    r['s'][paint, :3] = np.round(np.clip(c, 0, 1)[paint] * 255); r['s'][paint, 3] = 0; r['c'][paint] = 0; return r
if __name__ == '__main__':
    blob, idx, n = b'', {}, 0; os.makedirs(TMP, exist_ok=True)
    for name, f in (('heli', body), ('rotor', rotor), ('fan', fan)):
        clear(); car.parts.clear(); f(); props.AO_DIST = .7; r = props.finish('big'); r = coat(r) if name == 'heli' else r; lo, hi = r['p'].min(0), r['p'].max(0); idx[name] = [n, len(r), [round(float(v), 3) for v in (*lo, *hi)]]; n += len(r); blob += r.tobytes(); print(name, len(r) // 3, 'tris', lo.round(2), hi.round(2), flush=True)
    open(f'{OUT}/heli.bin', 'wb').write(blob); json.dump(idx, open(f'{OUT}/heli.json', 'w')); print(len(blob) // 1024, 'KB')
