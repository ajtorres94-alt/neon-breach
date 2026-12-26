"""The gunsmith's parts -> client/models/guns/parts.bin + parts.json.   python3 art/attach.py [part ...]
Forty-eight parts (shared/gunsmith.js lists them) in their own space, metres, -z towards the muzzle. Where each one sits on each gun is in client/kits.js. Origins:
scope: top of the rail; barrel: centre of the muzzle; mag: middle of the magazine's floor plate; grip: underside of the forend; stock: back of the receiver, bore height; extra: right side of the forend."""
import json, os, sys, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guns as g
from guns import *

RED, GRN, ORG, YEL = (.55, .04, .03), (.10, .30, .08), (.75, .22, .02), (.62, .46, .06)

# ---- scopes. Return the height of the sight line above the rail.
def clamp(z0, z1, h, w=.022): R(ST, z0, z1, -.001, h, w, .0012); [X(BR, z, .005, .0042, w + .008) for z in ((z0 * .75 + z1 * .25), (z0 * .25 + z1 * .75))]
def tube(st, y, bore, cls=ST): o = Z(cls, st, y, seg=40); K(o, [cyl(bore, 1, (0, y, 0), 'Z', 36)]); return o
def dot(y, z=-.02, r=.0009): add(cyl(r, .0004, (0, y, z), 'Z', 12), GL)
def knob(x, y, z, r, h, ax): k = add(cyl(r, h, (x, y, z), ax, 28), ST); K(k, [box((.0011, h * 1.2, .0014) if ax == 'Y' else (h * 1.2, .0011, .0014), (x + r * math.cos(a), y, z + r * math.sin(a)) if ax == 'Y' else (x, y + r * math.cos(a), z + r * math.sin(a))) for a in np.linspace(0, math.tau, 17)[:-1]])
def reddot(): dotsight(0, 0, .036); return .036
def holo():
    clamp(-.045, .045, .010, .030); o = P(ST, [(.048, .008), (-.048, .008), (-.048, .022, .004), (-.036, .066, .006), (-.004, .066, .006), (.004, .026, .006), (.048, .022, .004)], .046, .0025); K(o, [box((.036, .040, .10), (0, .046, -.02))]); [knob(s * .0245, .016, .028, .005, .005, 'X') for s in (-1, 1)]; [X(BR, z, .013, .002, .047) for z in (-.036, .036)]; dot(.040, -.024, .0011)
    for a in np.linspace(0, math.tau, 13)[:-1]: add(box((.0006, .0014, .0004), (.0085 * math.cos(a), .040 + .0085 * math.sin(a), -.0238), Matrix.Rotation(a - math.pi / 2, 4, 'Z')), GL)
    return .040
def reflex():
    o = P(ST, [(.024, -.001), (-.022, -.001), (-.022, .010, .003), (-.018, .040, .004), (-.012, .040, .003), (-.010, .013, .003), (.024, .010, .003)], .028, .002); K(o, [box((.021, .022, .02), (0, .0265, -.017))]); K(o, [box((.008, .002, .0016), (0, .0125, z)) for z in (.008, .012, .016)]); X(BR, .015, .004, .002, .029); dot(.0265, -.0150); return .0265
def prism():
    clamp(-.034, .030, .016); tube([(.046, .0165), (.044, .0185), (.024, .0185), (.020, .0165), (-.020, .0165), (-.026, .0205), (-.056, .0205), (-.058, .019)], .038, .0145); R(ST, -.014, .014, .050, .062, .026, .003); knob(0, .066, 0, .0075, .008, 'Y'); knob(.021, .038, 0, .0070, .010, 'X'); dot(.038, -.03); return .038
def combat():
    clamp(-.040, .036, .018); tube([(.066, .0175), (.064, .0195), (.046, .0195), (.040, .0155), (-.030, .0155), (-.044, .0225), (-.082, .0225), (-.084, .021)], .041, .0135); o = R(ST, -.022, .020, .052, .064, .028, .004); K(o, [box((.03, .002, .003), (0, .064, z)) for z in np.arange(-.016, .018, .006)]); knob(.021, .041, 0, .008, .012, 'X'); knob(0, .069, 0, .008, .009, 'Y'); [Z(AC, [(z, .0205), (z - .006, .0205)], .041, col=(.06, .06, .06)) for z in (.060, -.070)]; dot(.041, -.03); return .041
def _long(k, h, big, eye):
    for z in (-.050 * k, .040 * k): clamp(z - .009, z + .009, h - .014, .020); o = Z(ST, [(z + .009, .0205), (z - .009, .0205)], h); X(BR, z, h - .012, .003, .038); R(ST, z - .008, z + .008, h + .015, h + .0215, .014, .001)
    Z(ST, [(.150 * k, eye * .93), (.147 * k, eye), (.095 * k, eye), (.080 * k, .0155), (-.080 * k, .0155), (-.105 * k, big), (-.175 * k, big), (-.178 * k, big * .95)], h, seg=44); add(cyl(big * .88, .001, (0, h, -.1785 * k), 'Z', 36), LE); add(cyl(eye * .85, .001, (0, h, .1505 * k), 'Z', 36), LE)
    Z(ST, [(.014, .0190), (-.016, .0190)], h); knob(0, h + .026, 0, .0105, .015, 'Y'); knob(.026, h, 0, .0100, .014, 'X'); knob(-.024, h, 0, .0100, .011, 'X'); o = Z(PO, [(.140 * k, eye + .0022), (.112 * k, eye + .0022)], h, seg=44); K(o, [box((.0016, .0016, .1), ((eye + .0022) * math.cos(a), h + (eye + .0022) * math.sin(a), .12 * k)) for a in np.linspace(0, math.tau, 25)[:-1]]); return h
def marksman(): return _long(.82, .044, .0230, .0205)
def longrange(): h = _long(1.12, .050, .0290, .0225); [Z(PO, [(z, .0305), (z - .012, .0305)], .050, seg=44) for z in (-.150, -.182)]; return h
def thermal():
    clamp(-.045, .040, .012, .026); o = P(OL, [(.060, .010), (-.070, .010), (-.076, .020, .006), (-.076, .058, .008), (-.030, .068, .006), (.030, .068, .006), (.060, .056, .008)], .052, .005, seg=3); K(o, [cyl(.0165, 1, (0, .040, 0), 'Z', 36)]); tube([(.078, .0195), (.055, .0215)], .040, .0155, PO); tube([(-.070, .0245), (-.092, .0245), (-.094, .023)], .040, .0185, PO); [add(cyl(.0042, .004, (z, .0695, q), 'Y', 18), AC, (.05, .05, .05)) for z in (-.012, 0, .012) for q in (-.008,)]; R(AC, .006, .024, .066, .0695, .030, .001, col=(.08, .08, .08)); knob(.030, .040, .010, .009, .010, 'X'); [X(BR, z, .020, .0022, .053) for z in (-.055, .045)]; dot(.040, -.05, .0012); return .040

# ---- barrels and muzzle devices
def dev(st, bore=.0055, seg=36, cls=ST): o = Z(cls, st, 0, seg=seg); K(o, [cyl(bore, 2, (0, 0, 0), 'Z', 24)]); return o
def suppressor(): dev([(.016, .0125), (.012, .0165), (-.150, .0165), (-.153, .0150)]); o = dev([(.004, .0172), (-.030, .0172)], cls=ST); K(o, [box((.0022, .0022, .04), (.0174 * math.cos(a), .0174 * math.sin(a), -.013)) for a in np.linspace(0, math.tau, 21)[:-1]]); [dev([(z, .0170), (z - .0022, .0170)]) for z in (-.060, -.100, -.138)]
def comp():
    o = dev([(.014, .0115), (.010, .0135), (-.052, .0135), (-.055, .0122)]); K(o, [box((.010, .03, .0055), (0, .014, z)) for z in (-.012, -.023, -.034, -.045)]); K(o, [box((.0025, .03, .02), (s * .0125, 0, .004)) for s in (-1, 1)])
def brake():
    o = P(ST, [(.014, -.013), (-.062, -.013), (-.066, -.009), (-.066, .009), (-.062, .013), (.014, .013)], .034, .003, seg=3); K(o, [cyl(.0055, 1, (0, 0, 0), 'Z', 24)]); K(o, [box((.08, .017, .010), (0, 0, z), Matrix.Rotation(0, 4, 'Y')) for z in (-.012, -.031, -.050)])
def hider():
    o = dev([(.014, .0110), (.010, .0128), (-.020, .0128), (-.060, .0150), (-.062, .0142)], .0058); K(o, [box((.0046, .05, .046), (0, 0, -.044), Matrix.Rotation(a, 4, 'Z')) for a in (0, math.pi / 3, 2 * math.pi / 3)])
def long(): dev([(.02, .0098), (.016, .0112), (-.004, .0112), (-.008, .0092), (-.150, .0088), (-.152, .0080)]); o = dev([(-.128, .0118), (-.160, .0118), (-.162, .0106)]); K(o, [box((.03, .0040, .006), (0, 0, z)) for z in (-.138, -.149)])
def short(): dev([(.030, .0100), (.026, .0125), (-.004, .0125), (-.024, .0170), (-.026, .0160)], .0062); o = dev([(.022, .0136), (.006, .0136)]); K(o, [box((.0018, .0018, .03), (.0138 * math.cos(a), .0138 * math.sin(a), .014)) for a in np.linspace(0, math.tau, 17)[:-1]])
def heavy():
    o = dev([(.160, .0120), (.156, .0148), (-.018, .0148), (-.021, .0132)]); K(o, [box((.0050, .0050, .11), (.0152 * math.cos(a), .0152 * math.sin(a), .070)) for a in np.linspace(0, math.tau, 9)[:-1]])
def match():
    o = Z(BR, [(.140, .0108), (.137, .0126), (-.020, .0126), (-.022, .0112), (-.0205, .0080)], 0, seg=40); K(o, [cyl(.0055, 1, (0, 0, 0), 'Z', 24)]); K(o, [box((.0030, .0030, .10), (.0130 * math.cos(a), .0130 * math.sin(a), .072), Matrix.Rotation(a, 4, 'Z')) for a in np.linspace(0, math.tau, 13)[:-1]]); dev([(.012, .0140), (.002, .0140)])

# ---- magazines (added below / around the gun's own one)
W, D = .030, .056
def body(y0, y1, cls=ST, col=None, w=W, d=D, ribs=True):
    o = R(cls, -d / 2, d / 2, y1, y0, w, .003, seg=3, col=col)
    if ribs: K(o, [box((.0020, abs(y1 - y0) * .8, .0035), (s * w / 2, (y0 + y1) / 2, z)) for s in (-1, 1) for z in (-.014, 0, .014)])
    return o
def plate(y, cls=PO, col=None): R(cls, -D / 2 - .003, D / 2 + .003, y - .008, y, W + .004, .002, col=col)
def extended(): body(.022, -.062); plate(-.062)
def drum():
    body(.030, -.012, ribs=False); o = add(cyl(.062, .050, (0, -.052, 0), 'X', 56), ST); mod(o, 'BEVEL', width=.004, segments=3, limit_method='ANGLE'); K(o, [box((.0030, .034, .0045), (s * .025, -.052 + .040 * math.cos(a), .040 * math.sin(a)), Matrix.Rotation(a, 4, 'X')) for s in (-1, 1) for a in np.linspace(0, math.tau, 13)[:-1]]); [add(cyl(.014, .055, (0, -.052, 0), 'X', 32), PO), X(BR, 0, -.052, .005, .058)]
def fast(): plate(.004); o = P(PO, [(-.026, -.002), (-.022, -.040, .012), (.022, -.040, .012), (.026, -.002)], .020, .003, seg=3, col=(.10, .10, .11)); K(o, [box((.05, .022, .030), (0, -.018, 0))])
def taped():
    body(.095, -.045, w=.026, d=.048).data.transform(Matrix.Translation((.031, 0, .006))); R(PO, -.028 + .006, .028 + .006, .087, .095, .030, .002, x=.031)
    for y in (.012, .046): R(AC, -.030, .034, y - .010, y + .010, .066, .003, x=.0155, col=(.13, .12, .10))
def _band(col, n=3):
    o = R(AC, -D / 2, D / 2, .004, .040, W + .0008, .002, col=col); plate(.004); K(o, [box((.05, .0016, .1), (0, .012 + i * .009, 0)) for i in range(n)]); [Z(BS, [(.012, .0046), (-.008, .0046), (-.013, .0036), (-.022, .0010)], .010 + i * .011, x=-.0165) for i in range(3)]
def hollow(): _band((.50, .36, .10))
def ap(): _band(GRN)
def light(): plate(.006, AC, (.42, .43, .45)); o = R(AC, -D / 2, D / 2, .006, .030, W + .0006, .002, col=(.36, .37, .39)); K(o, [cyl(.0045, .1, (0, .018, z), 'X', 20) for z in (-.016, 0, .016)])
def fire(): _band(ORG)
def saddle():                                                                                             # guns without a box magazine carry their rounds on the left of the receiver
    R(PO, -.046, .046, -.020, .016, .005, .0015, x=-.0025)
    for i in range(6): z = -.038 + i * .0152; add(cyl(.0066, .036, (-.0095, .006, z), 'Y', 20), AC, RED); add(cyl(.0070, .009, (-.0095, -.014, z), 'Y', 20), BS)
    o = R(PO, -.046, .046, -.012, .000, .019, .002, x=-.0095); K(o, [cyl(.0068, .1, (-.0095, 0, -.038 + i * .0152), 'Y', 20) for i in range(6)])

# ---- grips
def mount(z0, z1): R(PO, z0, z1, -.010, .002, .026, .002); X(BR, (z0 + z1) / 2, -.005, .0028, .028)
def ribbed(o, y0, y1, hw, hd, n): K(o, [box((.0030, .0018, hd * 1.2), (s * hw, y, 0)) for s in (-1, 1) for y in np.linspace(y0, y1, n)])
def vertical(): mount(-.026, .026); o = V(PO, (-.006, 0), (-.098, 0), .0145, .0165, 2.4, 12, .06); ribbed(o, -.026, -.084, .0152, .0165, 10); o = V(PO, (-.096, 0), (-.104, 0), .0160, .0180, 2.4, 3)
def angled(): mount(-.050, .034); o = P(PO, [(-.056, -.006), (.036, -.006), (.036, -.016, .006), (.014, -.056, .012), (-.004, -.056, .008), (-.056, -.014, .004)], .027, .006, seg=4); K(o, [box((.003, .0022, .05), (s * .0135, -.018 - i * .007, .006 - i * .001), Matrix.Rotation(-.55, 4, 'X')) for s in (-1, 1) for i in range(4)])
def stubby(): mount(-.022, .022); o = V(PO, (-.006, 0), (-.056, 0), .0165, .0185, 2.2, 8, .10); ribbed(o, -.022, -.046, .0178, .0185, 5)
def bipod():
    R(ST, -.020, .020, -.018, .002, .030, .002)
    for s in (-1, 1): o = add(cyl(.0052, .150, (s * .042, -.080, -.012), 'Y', 18), ST); o.data.transform(Matrix.Translation((s * .012, -.012, 0)) @ Matrix.Rotation(s * .36, 4, 'Z') @ Matrix.Translation((-s * .012, .012, 0))); q = add(cyl(.0074, .030, (s * .042, -.150, -.012), 'Y', 18), PO, (.09, .09, .09)); q.data.transform(Matrix.Translation((s * .012, -.012, 0)) @ Matrix.Rotation(s * .36, 4, 'Z') @ Matrix.Translation((-s * .012, .012, 0)))
    X(BR, 0, -.012, .006, .044)
def stop(): mount(-.030, .020); P(PO, [(-.030, -.006), (.020, -.006), (.012, -.012, .003), (-.012, -.034, .005), (-.024, -.032, .004)], .024, .004, seg=3)
def skeleton():
    mount(-.026, .026); o = P(AC, [(-.018, -.006), (.018, -.006), (.018, -.092, .006), (-.014, -.092, .006)], .018, .003, seg=3, col=(.40, .41, .43)); K(o, [cyl(.0085, .1, (0, y, 0), 'X', 26) for y in (-.026, -.050, -.074)])
def broom(): mount(-.022, .022); o = Z(WO, [(.0, .0), (.0001, .0)], 0) if 0 else V(WO, (-.006, 0), (-.112, 0), .0125, .0125, 2, 14, .22, 1.12); ribbed(o, -.030, -.100, .0160, .0130, 12)
def damped():
    mount(-.030, .030); o = V(PO, (-.030, 0), (-.104, 0), .0170, .0190, 2.6, 10, .04); ribbed(o, -.044, -.094, .0176, .0190, 7)
    for z in (-.012, .012): Z(BR, [(0, .001), (.0001, .001)], 0) if 0 else add(cyl(.0055, .030, (0, -.020, z), 'Y', 18), BR); [add(cyl(.0078, .0024, (0, y, z), 'Y', 18), AC, YEL) for y in (-.014, -.020, -.026)]

# ---- stocks
def butt(z, y0, y1, w=.034): R(ST, z - .004, z + .002, y0, y1, w, .002); o = R(AC, z + .002, z + .016, y0 - .002, y1 + .002, w + .002, .004, seg=3, col=(.055, .055, .055)); K(o, [box((.1, .0022, .004), (0, y, z + .016)) for y in np.linspace(y0 + .010, y1 - .010, 8)])
def block(): R(ST, -.012, .006, -.030, .026, .034, .003); 
def buffer(z1): block(); o = Z(ST, [(0, .0155), (z1, .0155)], 0, seg=32); K(o, [box((.006, .006, .008), (0, -.016, z)) for z in np.arange(.05, z1 - .01, .022)])
def s_light(): buffer(.170); o = P(PO, [(.090, .020), (.232, .022, .004), (.232, -.082, .006), (.214, -.082, .006), (.205, -.030, .012), (.090, -.020, .004)], .030, .005, seg=3); K(o, [box((.05, .020, .070), (0, -.002, .160)), box((.05, .024, .016), (0, -.046, .219))]); butt(.232, -.080, .020, .030)
def s_heavy(): block(); o = P(OL, [(-.004, .024), (.236, .030, .006), (.236, -.100, .010), (.160, -.060, .040), (-.004, -.030)], .044, .008, seg=4); K(o, [box((.004, .020, .10), (s * .022, -.012, .11)) for s in (-1, 1)]); butt(.236, -.096, .028, .044); R(ST, .060, .190, .026, .046, .034, .007, seg=4)
def s_folding():
    block(); X(BR, .004, .0, .009, .046, slot=False); [R(ST, .000, .205, y - .005, y + .005, .012, .003, seg=3) for y in (.014, -.022)]; R(ST, .196, .210, -.080, .024, .014, .004, seg=3); P(ST, [(.100, -.017), (.198, -.076), (.198, -.064), (.112, -.017)], .010, .002); butt(.210, -.082, .026, .026)
def s_padded(): buffer(.150); P(PO, [(.070, .024), (.222, .026, .005), (.222, -.086, .008), (.190, -.074, .020), (.070, -.024, .006)], .038, .007, seg=4); R(ST, .222, .228, -.084, .026, .038, .002); o = R(AC, .228, .258, -.088, .030, .042, .010, seg=4, col=(.075, .06, .05)); K(o, [box((.1, .0030, .006), (0, y, .258)) for y in np.linspace(-.074, .016, 7)]); K(o, [box((.004, .1, .0022), (s * .021, -.03, z)) for s in (-1, 1) for z in (.236, .243, .250)])
def s_precision():
    block(); o = P(PO, [(-.004, .022), (.120, .020), (.128, .024), (.246, .024, .004), (.246, -.092, .006), (.200, -.092, .006), (.150, -.034, .02), (-.004, -.030)], .034, .005, seg=3); K(o, [box((.06, .030, .060), (0, -.032, .205)), box((.06, .014, .080), (0, -.004, .060))]); R(PO, .100, .215, .034, .050, .032, .006, seg=4); [add(cyl(.0045, .020, (0, .028, z), 'Y', 16), BR) for z in (.125, .190)]; butt(.250, -.094, .026); [add(cyl(.0040, .012, (0, y, .247), 'Z', 16), BR) for y in (-.06, .0)]; add(cyl(.0095, .008, (.020, .028, .150), 'X', 24), AC, (.08, .08, .08))
def s_none(): block(); Z(ST, [(.004, .0165), (.020, .0165), (.024, .014)], 0, seg=32); [add(cyl(.0075, .003, (s * .018, -.006, .010), 'X', 20), BR) for s in (-1, 1)]
def s_tactical():
    buffer(.180); o = P(PO, [(.080, .024), (.238, .026, .005), (.238, -.074, .010), (.220, -.074, .008), (.176, -.034, .012), (.080, -.026, .005)], .040, .006, seg=4); K(o, [box((.007, .012, .10), (s * .020, .008, .150)) for s in (-1, 1)] + [box((.06, .014, .026), (0, -.036, .206))]); [R(PO, .090, .230, -.012, -.002, .006, .002, x=s * .021) for s in (-1, 1)]; butt(.238, -.076, .024, .038); X(ST, .110, -.028, .005, .030)
def s_wire():
    block()
    for s in (-1, 1): o = add(cyl(.0042, .220, (s * .015, .006, .112), 'Z', 16), ST); o = add(cyl(.0042, .100, (s * .015, -.034, .222), 'Y', 16), ST)
    for y, z in ((.012, .222), (-.084, .222)): add(cyl(.0042, .034, (0, y, z), 'X', 16), ST)
    R(AC, .216, .232, -.070, .000, .036, .005, seg=3, col=(.06, .06, .06))
def s_pad(): R(AC, 0, .016, -.050, .042, .040, .005, seg=3, col=(.06, .06, .06)); R(PO, -.012, .001, -.048, .040, .042, .003)

# ---- attachments
def sidemount(): R(ST, -.026, .026, -.009, .009, .010, .0015, x=.004); [X(BR, z, 0, .0024, .012, x=.005) for z in (-.016, .016)]
def _laser(col): sidemount(); o = R(PO, -.036, .034, -.014, .014, .026, .003, x=.021, seg=3); K(o, [cyl(.0062, .02, (.021, .002, -.036), 'Z', 24)]); add(cyl(.0050, .002, (.021, .002, -.029), 'Z', 20), GL if col is RED else AC, None if col is RED else (.1, .9, .2)); R(AC, .002, .022, .012, .0155, .014, .001, x=.021, col=col); add(cyl(.0050, .006, (.021, -.004, .035), 'Z', 18), AC, (.07, .07, .07)); X(BR, -.022, -.006, .0020, .027, x=.021)
def laserR(): _laser(RED)
def laserG(): _laser(GRN)
def _torch(k, strobe=False):
    sidemount(); x = .024; R(ST, -.010, .010, -.012, .012, .020, .003, x=.014); o = Z(ST, [(.058, .0105), (.056, .0125), (-.030, .0125), (-.040, .0165 * k), (-.066, .0165 * k), (-.068, .0155 * k)], 0, x, 36); K(o, [cyl(.0138 * k, .016, (x, 0, -.066), 'Z', 32)]); add(cyl(.0136 * k, .001, (x, 0, -.0595), 'Z', 28), LE, (.55, .60, .62)); add(cyl(.0045, .003, (x, 0, -.0585), 'Z', 16), BR, (.9, .9, .8)); [K(o, [box((.0020, .0020, .05), (x + .0125 * math.cos(a), .0125 * math.sin(a), .010)) for a in np.linspace(0, math.tau, 13)[:-1]])]; add(cyl(.0075, .006, (x, 0, .060), 'Z', 20), AC, ORG if strobe else (.07, .07, .07))
    if strobe:
        for a in np.linspace(0, math.tau, 7)[:-1]: add(box((.008, .005, .007), (x + .0185 * math.cos(a), .0185 * math.sin(a), -.065), Matrix.Rotation(a, 4, 'Z')), ST)
def torch(): _torch(1.12)
def strobe(): _torch(1.0, True)
def bayonet():                                                                                            # origin: under the muzzle
    R(ST, -.010, .030, -.016, .004, .012, .002); o = P(PO, [(.030, -.018), (.118, -.018, .004), (.118, -.042, .008), (.030, -.040, .003)], .018, .004, seg=3); K(o, [box((.05, .0030, .004), (0, -.042, z)) for z in (.05, .065, .08, .095)]); R(ST, .022, .030, -.050, -.004, .014, .002); o = P(BR, [(.024, -.017), (-.150, -.017), (-.196, -.030), (-.150, -.040, .02), (.024, -.041)], .0052, .0022, seg=1); K(o, [box((.0020, .0040, .13), (s * .0026, -.023, -.060)) for s in (-1, 1)])
def pouch(): o = R(OL, -.045, .045, -.036, .030, .026, .007, x=.013, seg=4); R(OL, -.048, .048, .012, .034, .032, .005, x=.014, seg=3); [R(OL, z - .006, z + .006, -.030, .034, .0335, .002, x=.015, col=(.17, .20, .14)) for z in (-.022, .022)]; [add(cyl(.0045, .036, (.014, .004, z), 'X', 18), BR) for z in (-.022, .022)]
def loader(): sidemount(); R(ST, -.030, .030, -.006, .010, .010, .002, x=.012); P(BR, [(-.028, .006), (.020, .006), (.034, -.022, .006), (.026, -.026, .005), (.012, -.004, .006), (-.028, -.004)], .0055, .0015, x=.0195); add(cyl(.0085, .010, (.023, -.022, .029), 'X', 24), AC, RED)
def sensor(): sidemount(); o = R(OL, -.040, .038, -.022, .030, .026, .004, x=.022, seg=3); R(LE, .0375, .0392, -.010, .024, .020, .0005, x=.022, col=(.05, .25, .14)); [R(GL, .0390, .0396, y, y + .0016, .0024, 0, x=q) for q, y in ((.018, .004), (.027, .012))]; add(cyl(.0100, .012, (.022, .012, -.044), 'Z', 28), PO); add(cyl(.0080, .0140, (.022, .012, -.0445), 'Z', 28), LE); o = add(cyl(.0026, .060, (.022, .056, .020), 'Y', 14), AC, (.06, .06, .06)); add(cyl(.0042, .010, (.022, .086, .020), 'Y', 14), AC, (.06, .06, .06)); X(BR, -.030, -.014, .0022, .027, x=.022)

SETS = {'scope': 'reddot holo reflex prism combat marksman longrange thermal'.split(), 'barrel': 'suppressor comp brake hider long short heavy match'.split(), 'mag': 'extended drum fast taped hollow ap light fire saddle'.split(), 'grip': 'vertical angled stubby bipod stop skeleton broom damped'.split(),
        'stock': 'light heavy folding padded precision none tactical wire pad'.split(), 'extra': 'laserR laserG torch strobe bayonet pouch loader sensor'.split()}
if __name__ == '__main__':
    B, I, J, nv, ni = [], [], {}, 0, 0; g.BUDGET = 4200
    for s, names in SETS.items():
        for n in names:
            clear(); parts.clear(); GRP[0] = ''; h = globals()[('s_' if s == 'stock' else '') + n]()
            res, tot = g.bake(s + n); r = res['body']; u, ix = np.unique(r, return_inverse=True); ix = ix.ravel(); lo = res['lod2']; u2, i2 = np.unique(lo, return_inverse=True); i2 = i2.ravel()
            e = dict(p=[nv, len(u), ni, len(ix)]); nv += len(u); ni += len(ix); B.append(u); I.append(ix.astype('<u2')); e['l'] = [nv, len(u2), ni, len(i2)]; nv += len(u2); ni += len(i2); B.append(u2); I.append(i2.astype('<u2'))
            if s == 'scope': e['h'] = h
            J[s + '_' + n] = e; print(s, n, tot, '->', len(ix) // 3, len(i2) // 3, flush=True)
    b = np.concatenate(B).tobytes() + np.concatenate(I).tobytes(); open(f'{OUT}/guns/parts.bin', 'wb').write(b); json.dump(dict(nv=nv, parts=J), open(f'{OUT}/guns/parts.json', 'w')); print(len(J), 'parts', len(b) // 1024, 'KB')
