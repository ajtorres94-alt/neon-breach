"""What you throw -> client/models/guns/throw.bin + throw.json.   python3 art/throwables.py
Three things in the format of art/melee.py, but standing up: +z is up (along the pipe), the hand closes round the origin. Glass is a part of its own (`<name>_g`), drawn see-through after the rest."""
import json, os, sys, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guns as g
from guns import *
TAU = math.tau

def tube(cls, pts, r, col, seg=10, n=40):
    """A wire or string along a smooth curve through pts."""
    P_ = np.array(pts, float); t = np.linspace(0, len(P_) - 1, n); Q = np.zeros((n, 3))
    for j, u in enumerate(t):
        i = min(int(u), len(P_) - 2); f = u - i; a, b, c, d = P_[max(i - 1, 0)], P_[i], P_[i + 1], P_[min(i + 2, len(P_) - 1)]; Q[j] = .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)
    bm = bmesh.new(); rings = []; up = np.array([.31, .2, .93])
    for j in range(n):
        d = Q[min(j + 1, n - 1)] - Q[max(j - 1, 0)]; d /= np.linalg.norm(d) + 1e-12; x = np.cross(d, up); x /= np.linalg.norm(x) + 1e-12; y = np.cross(d, x); up = np.cross(x, d); rings.append([bm.verts.new(Q[j] + r * (math.cos(a) * x + math.sin(a) * y)) for a in np.arange(seg) / seg * TAU])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1]); return add(bm, cls, col)
def sheet(cls, f, nu, nv, col, closed=False, thick=.0011):
    """Cloth or paper: f(u, v) -> point, given a little thickness."""
    bm = bmesh.new(); V_ = [[bm.verts.new(f(i / nu, j / nv)) for i in range(nu + (not closed))] for j in range(nv + 1)]
    for j in range(nv):
        for i in range(nu): k = (i + 1) % len(V_[0]); bm.faces.new((V_[j][i], V_[j][k], V_[j + 1][k], V_[j + 1][i]))
    if not thick: return onto(bm, cls, col)
    o = add(bm, cls, col); mod(o, 'SOLIDIFY', thickness=thick, offset=0); return o
def around(cls, shapes, r, col, th0=-math.pi / 2):
    """Flat outlines (x, z) laid on a cylinder of radius r: print on a label."""
    for pts in shapes:
        bm = bmesh.new(); bm.faces.new([bm.verts.new((x, 0, z)) for x, z in pts]); bmesh.ops.triangulate(bm, faces=bm.faces)
        for _ in range(8):
            e = [e for e in bm.edges if e.calc_length() > .0045]
            if e: bmesh.ops.subdivide_edges(bm, edges=e, cuts=1); bmesh.ops.triangulate(bm, faces=bm.faces)
        for v in bm.verts: a = th0 + v.co.x / r; v.co = (r * math.cos(a), r * math.sin(a), v.co.z)
        onto(bm, cls, col)
def onto(bm, cls, col):
    bm.normal_update()
    for f in bm.faces:
        c = f.calc_center_median()
        if f.normal.x * c.x + f.normal.y * c.y < 0: f.normal_flip()
    m = bpy.data.meshes.new('p'); bm.to_mesh(m); bm.free(); o = bpy.data.objects.new('p', m); bpy.context.collection.objects.link(o); m.shade_smooth(); o['cls'], o['col'], o['grp'] = cls, col, GRP[0]; parts.append(o); return o
def text(s, size, z, r, col, th0=-math.pi / 2, squeeze=1.):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = size; c.align_x = 'CENTER'; c.resolution_u = 2; o = bpy.data.objects.new('t', c); bpy.context.collection.objects.link(o); active(o); bpy.ops.object.convert(target='MESH'); bm = bmesh.new(); bm.from_mesh(o.data); bpy.data.objects.remove(o)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts: a = th0 + v.co.x * squeeze / r; v.co = (r * math.cos(a), r * math.sin(a), z + v.co.y)
    onto(bm, AC, col)
def folds(z0, z1, r0, r1, col, seed, k=5, lean=(0, 0), nu=76, nv=26, rag=.010):
    """A wad of cloth pushed into a neck: tight below, opening out in folds above, its edge torn."""
    R_ = np.random.default_rng(seed); ph = R_.uniform(0, TAU, 5); tear = np.convolve(np.tile(R_.uniform(0, 1, nu), 3), np.ones(3) / 3, 'same')[nu:2 * nu]
    def f(u, v):
        a = u * TAU; zz = z0 + (z1 - z0) * v - rag * tear[int(u * nu) % nu] * max(0, v - .72) / .28; o = sst(.16, 1., np.array(v)); r = r0 + (r1 - r0) * float(o) ** .8; d = .05 + .30 * float(o)
        r *= 1 + d * math.sin(k * a + ph[0] + 2.2 * v) + d * .55 * math.sin((2 * k + 1) * a + ph[1] - 3 * v) + d * .22 * math.sin((4 * k + 3) * a + ph[2] + 5 * v); return (r * math.cos(a) + lean[0] * v * v, r * math.sin(a) + lean[1] * v * v, zz + .004 * float(o) * math.sin(2 * a + ph[3]))
    return sheet(AC, f, nu, nv, col, True, .0010)

LABEL = (.52, .45, .32)
def molotov():             # a long-neck beer bottle, two thirds full of petrol, a torn strip of bedsheet stuffed down its neck and tied on with string
    B = [(-.1165, .0200), (-.1185, .0270), (-.1180, .0318), (-.1160, .0344), (-.1125, .0356), (-.108, .0360), (-.090, .0360), (-.045, .0360), (.000, .0360), (.024, .0359), (.036, .0352), (.046, .0336), (.055, .0308), (.064, .0268), (.073, .0226), (.082, .0191), (.092, .0167), (.104, .0151), (.118, .0142), (.128, .0139)]
    GRP[0] = 'glass'; G_ = (.020, .046, .010); Z(LE, B, 0, seg=72, col=G_); Z(LE, [(.1270, .0139), (.1276, .0158), (.1296, .0166), (.1330, .0166), (.1348, .0158), (.1356, .0152), (.1392, .0150), (.1408, .0144), (.1412, .0128), (.1400, .0108)], 0, seg=60, col=G_)
    for i in range(40): a = i / 40 * TAU; add(cyl(.0011, .0030, (.0352 * math.cos(a), .0352 * math.sin(a), -.1125), 'Z', 5), LE, G_)                         # the knurled ring round the foot
    GRP[0] = ''; lvl = .012; Z(LE, [(-.1120, .0270), (-.1100, .0322), (-.106, .0334), (-.05, .0335), (lvl - .0015, .0335), (lvl, .0338)], 0, seg=60, col=(.50, .27, .035)); Z(LE, [(lvl - .0002, .0336), (lvl + .0004, .0326), (lvl + .0001, .0300)], 0, seg=60, col=(.78, .50, .12))
    # the label: paper gone soft and brown, one corner torn off
    r = .03635; rng = np.random.default_rng(4); te = np.cumsum(rng.normal(size=80)) * .0004
    def lab(u, v):
        a = -math.pi / 2 + (u - .5) * 5.1; top = -.012 + (-.020 * float(sst(.80, 1., np.array(u))) + te[round(u * 79)] * float(sst(.7, .9, np.array(u)))); q = r + .0010 * float(sst(.965, 1., np.array(u))) + .00012 * math.sin(a * 9 + v * 7); return (q * math.cos(a), q * math.sin(a), -.082 + (top + .082) * v)
    sheet(AC, lab, 79, 10, LABEL, thick=0); rr = r + .00042; bar = lambda x0, x1, z0, z1: [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]; RED, INK = (.33, .035, .022), (.050, .040, .034)
    around(AC, [bar(-.052, .052, -.0560, -.0355)], rr, RED); around(AC, [bar(-.052, .052, -.0338, -.0330), bar(-.052, .052, -.0585, -.0577), bar(-.056, .056, -.0790, -.0780)], rr, INK)
    text('ROPEWALK', .0135, -.0502, rr + .0002, (.62, .55, .40), squeeze=.98); text('HARBOR LAGER', .0060, -.0268, rr + .0001, INK); text('BREWED ON THE PIER', .0040, -.0660, rr + .0001, INK); text('33 cl', .0046, -.0745, rr + .0001, INK)
    # the wick
    W = (.56, .50, .39); folds(.098, .1720, .0100, .0205, W, 3, 5, (.004, -.002)); folds(.112, .1610, .0088, .0150, W, 8, 4, (-.004, .003), 52, 16)
    def tail(u, v):                 # the end that hangs down the outside
        t = v * 1.0; a = .9 + .10 * math.sin(3 * v); out = .0155 + .0045 * math.sin(math.pi * min(1, t * 1.5)) + .0030 * math.sin(u * 9 + v * 8) * (.3 + t); x = (u - .5) * .021 * (1 - .25 * t) ; z = .1440 + .0085 * math.sin(math.pi * min(1, t * 2.2)) * (t < .4545) - .070 * max(0, t - .20) + .0025 * math.sin(u * 14) * (t > .97)
        out = (.009 + (out - .009) * min(1, t / .16)) + .016 * float(sst(.62, 1., np.array(t))); return (out * math.cos(a) - x * math.sin(a), out * math.sin(a) + x * math.cos(a), z)
    sheet(AC, tail, 14, 28, W, thick=.0011)
    for i in range(5): tube(AC, [((.0160 + .0006 * math.sin(k * 1.7 + i)) * math.cos(k * TAU / 16), (.0160 + .0006 * math.sin(k * 1.7 + i)) * math.sin(k * TAU / 16), .1140 + i * .00205 + .0010 * math.sin(k * .8 + i * 2)) for k in range(17)], .00105, (.34, .26, .15), 5, 44)
    tube(AC, [(.0158, -.003, .117), (.0205, -.005, .1135), (.0215, -.0085, .1010), (.0245, -.0065, .0900)], .0010, (.34, .26, .15), 7, 26); tube(AC, [(.0158, -.003, .118), (.0212, .000, .1170), (.0238, .0035, .1080)], .0010, (.34, .26, .15), 7, 22)
def soot(r):
    """After the bake: petrol soaks the lower cloth, fire has blackened the end of it, the paper is stained."""
    p, c = r['p'], r['s'][:, :3].astype(float) / 255; cloth = (r['c'] == AC) & (p[:, 2] > .0965); n = fbm(p, 60, 4, 31); wet = cloth * (1 - sst(.128, .150, p[:, 2] + .010 * (n - .5))); c *= 1 - .48 * wet[:, None]
    char = cloth * sst(.1500, .1665, p[:, 2] + .016 * (n - .5)) * (np.hypot(p[:, 0], p[:, 1]) < .04); c = c * (1 - char)[:, None] + char[:, None] * np.array([.018, .015, .013]); rim = cloth * np.exp(-((p[:, 2] + .016 * (n - .5) - .1545) / .0035) ** 2); c = c * (1 - .55 * rim)[:, None] + .55 * rim[:, None] * np.array([.20, .095, .030])
    lab = (r['c'] == AC) & (p[:, 2] < -.005); st = sst(.50, .66, fbm(p, 34, 4, 12)); c *= 1 - .42 * (lab * st)[:, None]; c *= 1 - .20 * (lab * sst(.45, .7, fbm(p, 130, 3, 13)))[:, None]; r['s'][:, :3] = np.round(np.clip(c, 0, 1) * 255)

def pipe():                # galvanised pipe with a cap on each end, a battery and a smoke-alarm board taped to its side
    GA = (.33, .345, .36); Z(ST, [(-.0900, .0195), (-.0900, .0212), (.0900, .0212), (.0900, .0195)], 0, seg=56, col=GA)
    for s in (-1, 1):
        for i in range(5): z = s * (.0655 + i * .0021); Z(BR, [(z - .0010, .0212), (z, .0221), (z + .0010, .0212)], 0, seg=44, col=(.40, .40, .40))
        st = [(.0770, .0245), (.0775, .0272), (.0800, .0282), (.0860, .0282), (.0885, .0272), (.1060, .0268), (.1120, .0245), (.1150, .0190), (.1160, .0090)]; Z(ST, [(s * z, r_) for z, r_ in st], 0, seg=56, col=(.135, .135, .145)); o = add(cyl(.0305, .0125, (0, 0, s * .0965), 'Z', 6), ST, (.135, .135, .145)); mod(o, 'BEVEL', width=.0022, segments=3, limit_method='ANGLE')
    TP = (.040, .040, .044)
    for z in (-.040, .042):
        for k in range(3): Z(PO, [(z - .0095 + k * .0022, .0214), (z - .0093 + k * .0022, .0219 + k * .0003), (z + .0085 + k * .0012, .0219 + k * .0003), (z + .0087 + k * .0012, .0214)], 0, seg=48, col=tuple(c * (1 + .3 * k) for c in TP))
    o = L(PO, [(.0300, 0, z, .0092, .0135, 7) for z in (-.0230, -.0222, .0222, .0230)], 48, (.05, .05, .055)); L(BR, [(.0301, 0, z, .0095, .0138, 7) for z in (.0070, .0072, .0236, .0240)], 48, (.45, .29, .07))          # the battery
    for y in (-.0062, .0062): Z(BR, [(.0238, .0034), (.0275, .0034), (.0278, .0026)], y, .0300, 20, (.55, .55, .56))
    for z in (-.0125, .0115): L(PO, [(.0165, 0, zz, .0243, .0175, 3.2) for zz in (z - .0052, z - .0050, z + .0050, z + .0052)], 56, TP)
    o = add(box((.0020, .0250, .0360), (-.0232, 0, .002)), OL, (.045, .16, .07)); mod(o, 'BEVEL', width=.0006, segments=1, limit_method='ANGLE')                                                              # the board
    for y, z, w, h, t, col in ((-.004, .008, .009, .009, .0034, (.035, .035, .04)), (.007, -.006, .005, .008, .0030, (.035, .035, .04)), (-.0065, -.009, .003, .006, .0022, (.45, .30, .10)), (.0070, .010, .003, .005, .0022, (.30, .05, .04))): o = add(box((t, w, h), (-.0242 - t / 2, y, z)), PO, col); mod(o, 'BEVEL', width=.0005, segments=1, limit_method='ANGLE')
    for i in range(5): [add(cyl(.0007, .0010, (-.0245, y, -.0135 + i * .0022), 'X', 10), BR, (.6, .55, .35)) for y in (-.0015, .0015)]
    Z(BR, [(.0165, .0030), (.0185, .0030), (.0215, .0026), (.0228, .0012)], 0, -.0258, 18, (.30, .04, .03))
    tube(AC, [(.0300, -.0062, .0278), (.0290, -.0100, .0360), (.0150, -.0215, .0330), (-.0060, -.0260, .0230), (-.0220, -.0110, .0190), (-.0245, -.0040, .0135)], .0011, (.42, .025, .020), 9, 70); tube(AC, [(.0300, .0062, .0278), (.0300, .0130, .0370), (.0130, .0235, .0350), (-.0080, .0255, .0240), (-.0225, .0110, .0180), (-.0245, .0050, .0110)], .0011, (.030, .030, .034), 9, 70)
    tube(AC, [(-.0245, .0030, -.0140), (-.0270, .0050, -.0260), (-.0230, .0110, -.0450), (-.0215, .0080, -.0660), (-.0190, .0060, -.0800), (-.0150, .0040, -.0905)], .0011, (.05, .13, .42), 9, 60); tube(AC, [(-.0245, -.0030, -.0140), (-.0275, -.0070, -.0270), (-.0235, -.0110, -.0480), (-.0215, -.0070, -.0690), (-.0180, -.0050, -.0820), (-.0140, -.0030, -.0905)], .0011, (.55, .42, .04), 9, 60)

def bile():                # a preserving jar of what comes out of a Bloater
    GRP[0] = 'glass'; G_ = (.075, .085, .060); Z(LE, [(-.0790, .0300), (-.0800, .0380), (-.0790, .0430), (-.0760, .0452), (-.0700, .0460), (.0260, .0460), (.0350, .0452), (.0420, .0425), (.0465, .0390), (.0490, .0375), (.0560, .0372)], 0, seg=72, col=G_)
    for z in (.0310, -.0700): Z(LE, [(z - .0014, .0452), (z, .0470), (z + .0014, .0452)], 0, seg=64, col=G_)
    GRP[0] = ''; Z(LE, [(-.0755, .0330), (-.0735, .0410), (-.0690, .0432), (.0270, .0432), (.0350, .0424), (.0410, .0398), (.0432, .0385)], 0, seg=64, col=(.265, .285, .045)); Z(LE, [(.0428, .0384), (.0436, .0372), (.0430, .0340)], 0, seg=64, col=(.50, .50, .16))
    R_ = np.random.default_rng(6)
    for i in range(26):                                                                                                                                           # what floats in it, against the glass
        a, z, q = R_.uniform(0, TAU), R_.uniform(-.066, .020), R_.uniform(.0030, .0085); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=q)
        for v in bm.verts: d = np.array(v.co); k = 1 + .35 * (float(noise(np.array([d * 150 + i * 3]), 1)[0]) if False else math.sin(d[0] * 700 + i) * math.sin(d[1] * 610 + 2 * i) * .6); v.co = ((.0405 + d[0] * .45 * k) * math.cos(a) - d[1] * k * math.sin(a), (.0405 + d[0] * .45 * k) * math.sin(a) + d[1] * k * math.cos(a), z + d[2] * k)
        add(bm, LE, [(.34, .32, .10), (.26, .09, .055), (.40, .38, .20), (.17, .20, .03)][i % 4])
    ZN = (.42, .40, .34); Z(BR, [(.0480, .0388), (.0484, .0412), (.0500, .0418), (.0620, .0418), (.0640, .0410), (.0646, .0395), (.0640, .0345), (.0630, .0335), (.0628, .0100)], 0, seg=72, col=ZN)
    for i in range(48): a = i / 48 * TAU; add(cyl(.0011, .0110, (.0418 * math.cos(a), .0418 * math.sin(a), .0560), 'Z', 5), BR, ZN)
    r = .0464; te = np.cumsum(np.random.default_rng(9).normal(size=60)) * .0003
    def lab(u, v): a = -math.pi / 2 + (u - .5) * 1.55; q = r + .0002 + .0003 * math.sin(v * 9); return (q * math.cos(a), q * math.sin(a), -.036 + .034 * v + te[int(u * 59)] * .5)
    sheet(AC, lab, 44, 6, (.60, .56, .44), thick=0); text('BILE', .0175, -.0205, r + .0008, (.045, .04, .04)); text('DO NOT OPEN', .0062, -.0315, r + .0008, (.36, .04, .03))

if __name__ == '__main__':
    B_, I_, J, nv, ni = [], [], {}, 0, 0
    def put(name, r):
        global nv, ni
        u, ix = np.unique(r, return_inverse=True); ix = ix.ravel(); assert len(u) < 65536; e = [nv, len(u), ni, len(ix)]; nv += len(u); ni += len(ix); B_.append(u); I_.append(ix.astype('<u2')); return e
    for n, bud in (('molotov', 40000), ('pipe', 16000), ('bile', 30000)):
        clear(); parts.clear(); GRP[0] = ''; g.BUDGET = bud; globals()[n](); res, tot = g.bake(n); body, low = res['body'], res['lod2']
        if n == 'molotov': soot(body); soot(low)
        J[n] = dict(p=put(n, body), l=put(n, low)); 
        if 'glass' in res: J[n + '_g'] = dict(p=put(n, res['glass']))
        print(n, tot, '->', len(body) // 3, len(res.get('glass', [])) // 3, len(low) // 3, 'z', body['p'][:, 2].min().round(3), body['p'][:, 2].max().round(3), flush=True)
    b = np.concatenate(B_).tobytes() + np.concatenate(I_).tobytes(); open(f'{OUT}/guns/throw.bin', 'wb').write(b); json.dump(dict(nv=nv, parts=J), open(f'{OUT}/guns/throw.json', 'w')); print(len(b) // 1024, 'KB')
