"""What you hit them with -> client/models/guns/melee.bin + melee.json.   python3 art/melee.py
Five things in the guns' own space and format (art/guns.py): metres, the tip at -z, the right hand's middle at the origin, the side that lands at -y."""
import json, os, sys, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guns as g
from guns import *
TAU = math.tau
def wrap(z0, z1, r, step, cls=AC, col=(.05, .05, .055), h=.0016, tilt=.35):
    """Tape or cord wound round a round handle."""
    n = int(abs(z1 - z0) / step)
    for i in range(n): z = z0 + (z1 - z0) * (i + .5) / n; add(cyl(r + h * (1 if i % 2 else .55), step * .96, (0, 0, z), 'Z', 26), cls, tuple(c * (1.1 if i % 3 else .8) for c in col))
def dents(o, spots, r): K(o, [cyl(r * k, .2, (x, y, z), ax, 14) for x, y, z, k, ax in spots])

def steelpipe():                 # half a metre of water pipe with the elbow still on it
    IR = (.225, .205, .185); RU = (.30, .135, .06)
    o = Z(ST, [(.125, .0135), (-.520, .0135)], 0, seg=36, col=IR); K(o, [cyl(.0105, .05, (0, 0, .125), 'Z', 24)])
    for i in range(7): Z(BR, [(.122 - i * .0036, .0137), (.1205 - i * .0036, .0143), (.119 - i * .0036, .0137)], 0, seg=30, col=(.34, .29, .24))
    Z(ST, [(-.500, .0165), (-.503, .0205), (-.522, .0205), (-.526, .0185)], 0, seg=36, col=RU)                 # the elbow: a collar, a bend and the other collar
    for i in range(9): a = i / 8 * math.pi / 2; add(cyl(.0188, .0125, (0, -.026 + .026 * math.cos(a), -.522 - .026 * math.sin(a)), 'Z', 30), ST, RU).data.transform(Matrix.Translation((0, 0, 0)))
    o = add(cyl(.0205, .022, (0, -.044, -.548), 'Y', 34), ST, RU); K(o, [cyl(.0140, .03, (0, -.056, -.548), 'Y', 28)]); add(cyl(.0186, .030, (0, -.024, -.548), 'Y', 32), ST, RU)
    for z, k in ((-.16, 1.0), (-.29, .7), (-.41, 1.1)): Z(ST, [(z, .0137), (z - .008 * k, .0141), (z - .030 * k, .0141), (z - .038 * k, .0137)], 0, seg=32, col=RU)      # where the coating has gone
    wrap(.090, -.060, .0135, .0135, AC, (.075, .07, .06))
def knife():                # a fixed-blade field knife
    o = V(PO, (.062, 0), (-.052, 0), .0115, .0155, 2.4, 9, .05, col=(.055, .055, .06)) if False else P(PO, [(-.052, -.0145, .003), (-.030, -.0165, .006), (0, -.0140, .012), (.030, -.0160, .008), (.060, -.0170, .005), (.066, -.006, .004), (.066, .010, .004), (.050, .0145, .006), (-.052, .0135, .004)], .0225, .0070, seg=5, col=(.05, .052, .055))
    K(o, [box((.04, .0022, .0028), (0, y, z)) for z in np.arange(-.040, .052, .0085) for y in (-.0180,)] + [box((.0020, .022, .0024), (s * .0116, 0, z)) for z in np.arange(-.036, .050, .0085) for s in (-1, 1)])
    R(ST, -.060, -.052, -.0300, .0220, .0190, .0025, seg=3, col=(.12, .12, .13)); R(ST, .064, .072, -.0130, .0115, .0200, .0030, seg=3, col=(.12, .12, .13)); X(BR, .058, .004, .0032, .0232)
    o = P(BR, [(-.058, .0150), (-.150, .0150), (-.196, .0100, .03), (-.232, -.0060, .02), (-.200, -.0140, .03), (-.150, -.0165, .05), (-.072, -.0165, .004), (-.058, -.0120)], .0046, .0016, seg=1, col=(.40, .41, .43))
    K(o, [box((.0024, .0052, .080), (s * .0026, .0062, -.112)) for s in (-1, 1)] + [box((.02, .0040, .0030), (0, .0160, z), Matrix.Rotation(.5, 4, 'X')) for z in np.arange(-.074, -.128, -.0072)])      # fuller, and teeth along the back
    P(BR, [(-.076, -.0130), (-.150, -.0130), (-.200, -.0105, .03), (-.230, -.0058), (-.200, -.0142, .03), (-.150, -.0172, .05), (-.076, -.0172)], .0014, 0, seg=1, col=(.74, .75, .77))
def bat():                  # ash, taped, with a season's worth of dents
    A = (1, .93, .80)
    o = Z(WO, [(.158, .0215), (.154, .0245), (.146, .0245), (.140, .0190), (.128, .0142), (.060, .0132), (-.080, .0142), (-.200, .0185), (-.320, .0255), (-.420, .0312), (-.520, .0330), (-.600, .0325), (-.636, .0290), (-.650, .0200), (-.655, .0060)], 0, seg=48, col=A)
    dents(o, [(.050, .008, -.500, .62, 'Y'), (-.049, -.010, -.560, .6, 'Y'), (.006, -.0505, -.470, .6, 'X'), (-.012, -.0500, -.585, .58, 'X')], .030)
    wrap(.126, -.070, .0136, .0125, AC, (.045, .045, .05)); [Z(AC, [(z + .009, .0333 - .0002 * k), (z - .009, .0336 - .0002 * k)], 0, seg=48, col=(.33, .04, .03)) for k, z in ((0, -.448),)]
    [Z(AC, [(z + .0022, .0287), (z - .0022, .0292)], 0, seg=44, col=(.05, .04, .035)) for z in (-.372, -.382)]
def sword():                # a long single-edged blade off somebody's wall
    bend = lambda z: .035 * ((z + .10) / .72) ** 2 if z < -.10 else 0.
    o = Z(PO, [(.200, .0150), (.196, .0168), (.150, .0162), (.040, .0150), (-.075, .0165), (-.082, .0165)], 0, seg=32, col=(.045, .04, .045)); p = co(o); p[:, 0] *= .78; setco(o, p)
    for i in range(15):
        z = .186 - i * .0178
        for s in (-1, 1): o = add(box((.0050, .0370, .0060), (s * .0118, 0, z), Matrix.Rotation(s * .62, 4, 'X')), AC, (.30, .035, .03)); o = add(box((.0050, .0370, .0060), (s * .0121, 0, z - .0089), Matrix.Rotation(-s * .62, 4, 'X')), AC, (.26, .03, .028))
    o = Z(BR, [(.204, .0168), (.200, .0184), (.186, .0182)], 0, seg=32, col=(.36, .30, .16)); p = co(o); p[:, 0] *= .8; setco(o, p)
    o = add(cyl(.0400, .0056, (0, 0, -.087), 'Z', 48), ST, (.10, .095, .09)); mod(o, 'BEVEL', width=.0015, segments=2, limit_method='ANGLE'); K(o, [cyl(.0075, .02, (.026 * math.cos(a), .026 * math.sin(a), -.087), 'Z', 20) for a in (.5, math.pi - .5, math.pi + .5, -.5)]); Z(BS, [(-.0835, .0190), (-.0800, .0190)], 0, seg=32)
    R(BS, -.120, -.090, -.0165, .0150, .0098, .0020, seg=2)
    zs = np.linspace(-.092, -.800, 20); top = [(float(z), .0135 + bend(z)) for z in zs]; bot = [(float(z), -.0150 + bend(z) + .002 * (z + .8)) for z in zs]
    P(BR, top + [(-.846, .004 + bend(-.846) - .006)] + bot[::-1], .0062, .0024, seg=1, col=(.30, .31, .33))
    P(BR, [(z, y + .0125) for z, y in bot] + [(-.8445, .003 + bend(-.846) - .006)] + [(z, y - .0012) for z, y in bot[::-1]], .0026, 0, seg=1, col=(.72, .73, .76))                                             # the ground edge
    P(ST, [(z, y - .0040) for z, y in top[:15]] + [(z, y - .0080) for z, y in top[:15][::-1]], .0068, 0, seg=1, col=(.13, .135, .145))                                                                       # the groove
def sledgehammer():
    o = Z(WO, [(.300, .0150), (.296, .0190), (.270, .0190), (.200, .0165), (0, .0165), (-.250, .0160), (-.420, .0185), (-.560, .0190)], 0, seg=36, col=(.98, .86, .70)); p = co(o); p[:, 0] *= .84; setco(o, p)
    wrap(.262, .110, .0162, .0135, AC, (.06, .06, .065)); Z(AC, [(-.430, .0215), (-.434, .0228), (-.486, .0228), (-.490, .0212)], 0, seg=32, col=(.05, .05, .05))
    o = P(ST, [(-.492, -.052), (-.492, .052), (-.566, .052), (-.566, -.052)], .070, .006, seg=2, col=(.17, .165, .165)); K(o, [box((.003, .05, .03), (s * .0355, 0, -.529)) for s in (-1, 1)])
    for s in (-1, 1):
        o = add(cyl(.0365, .052, (0, s * .076, -.529), 'Y', 8), ST, (.17, .165, .165)); mod(o, 'BEVEL', width=.005, segments=2, limit_method='ANGLE'); o = add(cyl(.0385, .014, (0, s * .101, -.529), 'Y', 40), BR, (.36, .355, .35)); mod(o, 'BEVEL', width=.0035, segments=2, limit_method='ANGLE')
    R(BR, -.570, -.564, -.012, .012, .006, .001, col=(.4, .4, .4)); R(AC, -.490, -.482, -.030, .030, .050, .003, col=(.40, .30, .03))

if __name__ == '__main__':
    B, I, J, nv, ni = [], [], {}, 0, 0; g.BUDGET = 9000
    for n in ('steelpipe', 'knife', 'bat', 'sword', 'sledgehammer'):
        clear(); parts.clear(); GRP[0] = ''; globals()[n](); res, tot = g.bake(n); e = {}
        for k, r in (('p', res['body']), ('l', res['lod2'])): u, ix = np.unique(r, return_inverse=True); ix = ix.ravel(); assert len(u) < 65536; e[k] = [nv, len(u), ni, len(ix)]; nv += len(u); ni += len(ix); B.append(u); I.append(ix.astype('<u2'))
        J[n] = e; q = res['body']['p']; print(n, tot, '->', e['p'][3] // 3, e['l'][3] // 3, 'z', q[:, 2].min().round(3), q[:, 2].max().round(3), flush=True)
    b = np.concatenate(B).tobytes() + np.concatenate(I).tobytes(); open(f'{OUT}/guns/melee.bin', 'wb').write(b); json.dump(dict(nv=nv, parts=J), open(f'{OUT}/guns/melee.json', 'w')); print(len(b) // 1024, 'KB')
