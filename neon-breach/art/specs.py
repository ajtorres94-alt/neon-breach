"""What each infected is made of. Morph weights over 1 exaggerate. height = metres in the rest pose. All of them are adults."""
import numpy as np
from human import macro
import warp as Wp

def both(name, w): return {name.replace('@', s): w for s in 'lr'}
U = 'expression/units/caucasian/'
def snarl(k=1.0): return {U + 'mouth-open': 0.75 * k, U + 'nose-compression': 0.7 * k, U + 'mouth-upward-retraction': 0.5 * k, U + 'eyebrows-left-down': 0.9 * k, U + 'eyebrows-right-down': 0.9 * k}
def gaunt(k=1.0): return {**both('cheek/@-cheek-volume-decr', 0.9 * k), **both('cheek/@-cheek-bones-incr', 0.6 * k), **both('eyes/@-eye-bag-incr', 0.7 * k), 'head/head-fat-decr': 0.6 * k}
def long_fingers(k): return both('hands/@-hand-fingers-length-incr', k)

def acid(p, c, emit, J, mouth, hs, sst, fbm, lerp):
    """Glowing slime from the jaw down the throat and chest."""
    d = p - mouth; below = np.clip(-d[:, 1], 0, None); run = fbm(p * np.array([1, 0.15, 1]), 70, 3, 201)
    m = 1 - np.sqrt((d[:, 0] / (0.05 * hs)) ** 2 + (np.clip(d[:, 1], 0, None) / (0.025 * hs)) ** 2 + (below / (0.3 * hs)) ** 2 + (np.clip(d[:, 2] - 0.02, 0, None) / 0.05) ** 2)
    k = sst(0.0, 0.3, m + 0.7 * (run - 0.5)); c = lerp(c, np.array([0.42, 0.85, 0.16]), 0.9 * k); emit = np.maximum(emit, 0.75 * k)
    # the sac in her throat: thin skin, lit from inside, with dark veins across it
    q = np.stack([p[:, 0] / .15, (p[:, 1] - (J['neck'][1] * .62 + J['head'][1] * .38)) / .165], 1); w = 1 - sst(.62, 1.0, np.linalg.norm(q, axis=1)); w = w * sst(-.05, .03, J['neck'][2] + .02 - p[:, 2]) * (1 - .8 * sst(-.105, -.08, d[:, 1] / hs))
    vein = 1 - sst(.002, .016, np.abs(fbm(p, 20, 2, 205) - .5)); lit = w * (1 - .8 * vein) * (.55 + .7 * fbm(p, 14, 2, 206))
    return lerp(lerp(c, np.array([.52, .70, .20]), .85 * w), np.array([.07, .09, .03]), .75 * w * vein), np.maximum(emit, .95 * lit)
def ash(p, c, emit, J, mouth, hs, sst, fbm, lerp):
    """Soot-black hands, forearms and a smeared band over the eyes."""
    hand = np.minimum(np.linalg.norm(p - J['haL'], axis=1), np.linalg.norm(p - J['haR'], axis=1)); y = (p[:, 1] - J['eyeL'][1]) / hs
    k = np.maximum(1 - sst(0.1, 0.3, hand + 0.14 * (fbm(p, 24, 3, 211) - 0.5)), (np.abs(y) < 0.06) * (p[:, 1] > J['neck'][1]) * (1 - sst(0.012, 0.032, np.abs(y) + 0.02 * (fbm(p, 60, 3, 212) - 0.5))))
    return lerp(c, np.array([0.055, 0.05, 0.055]), 0.9 * k), emit

def greasepaint(p, c, emit, J, mouth, hs, sst, fbm, lerp):
    """Clown make-up, cracked and running: white face, blue diamonds over the eyes, a wide red mouth."""
    face = (p[:, 2] < J['eyeL'][2] + .055 * hs) * (p[:, 1] > mouth[1] - .055 * hs); wear = sst(.30, .50, fbm(p, 34, 4, 221)); c = lerp(c, np.array([.80, .79, .74]), .92 * face * wear)
    for s in ('eyeL', 'eyeR'):
        d = (p - J[s]) / hs; k = 1 - sst(.85, 1.0, np.abs(d[:, 0]) / .022 + np.abs(d[:, 1] - .004) / .056); drip = (np.abs(d[:, 0]) < .004 + .003 * fbm(p, 60, 2, 222)) * (d[:, 1] < 0) * (d[:, 1] > -.075); c = lerp(c, np.array([.05, .12, .42]), .9 * np.maximum(k * (np.hypot(d[:, 0], d[:, 1]) > .013), .7 * drip) * face)
    d = (p - mouth) / hs; r = np.hypot(d[:, 0] / .046, (d[:, 1] - .016 * np.abs(d[:, 0] / .046) ** 2) / .026); return lerp(c, np.array([.55, .02, .02]), .92 * (1 - sst(.85, 1.05, r)) * (r > .42) * face), emit

def liner(p, c, emit, J, mouth, hs, sst, fbm, lerp):
    """The Lurker's make-up: black liner that ran down both cheeks, black lips."""
    for s in ('eyeL', 'eyeR'):
        d = (p - J[s]) / hs; near = p[:, 2] < J[s][2] + .02 * hs; ring = 1 - sst(.016, .026, np.hypot(d[:, 0] * .8, d[:, 1] * 1.1)); wob = .004 * (fbm(p, 60, 2, 231) - .5)
        run = np.maximum.reduce([(1 - sst(.0022, .0042, np.abs(d[:, 0] - x + wob))) * (d[:, 1] < -.008) * (d[:, 1] > -l) for x, l in ((-.008, .070), (.002, .092), (.010, .055))]); c = lerp(c, np.array([.012, .011, .014]), .92 * np.maximum(ring, run) * near)
    d = (p - mouth) / hs; return lerp(c, np.array([.020, .012, .018]), .8 * (1 - sst(.8, 1.1, np.hypot(d[:, 0] / .030, d[:, 1] / .015))) * (p[:, 2] < mouth[2] + .01)), emit
def many_eyes(p, c, emit, J, mouth, hs, sst, fbm, lerp):
    """The Spider: six more eyes across the brow, black round the rim and lit like the other two; the mouth split at the corners."""
    e = (J['eyeL'] + J['eyeR']) / 2; f = p[:, 2] < J['head'][2] - .02 * hs
    for x, y, r in ((.022, .034, .0105), (.050, .030, .0085), (.034, .055, .0070)):
        for s in (-1, 1): d = np.hypot((p[:, 0] - s * x * hs) , p[:, 1] - e[1] - y * hs) / (r * hs); c = lerp(c, np.array([.015, .010, .008]), (1 - sst(1.25, 1.7, d)) * f); k = (1 - sst(.62, .85, d)) * f; c = lerp(c, np.array([.95, .55, .06]), k); emit = np.maximum(emit, .95 * k)
    d = (p - mouth) / hs; cut = (1 - sst(.0035, .008, np.abs(d[:, 1] - .30 * np.abs(d[:, 0])))) * (np.abs(d[:, 0]) > .022) * (np.abs(d[:, 0]) < .062) * f; return lerp(c, np.array([.10, .008, .008]), .95 * cut), emit
back = lambda p, J: (p[:, 1] > J['chest'][1] - 0.12) & (p[:, 1] < J['head'][1]) & (np.abs(p[:, 0]) < 0.24) & (p[:, 2] > -0.02)
belly = lambda p, J: (p[:, 1] > J['pelvis'][1] - 0.05) & (p[:, 1] < J['chest'][1] + 0.18) & (np.abs(p[:, 0]) < 0.42)
brow = lambda p, J: (p[:, 1] > J['eyeL'][1] + 0.035) & (p[:, 2] < J['head'][2] + 0.01)
shoulders = lambda p, J: (p[:, 1] > J['uaL'][1] - 0.03) & (p[:, 1] < J['neck'][1] - 0.01) & (np.abs(p[:, 0]) > 0.1) & (np.abs(p[:, 0]) < abs(J['uaL'][0]) + 0.12)
hulk = {**both('arms/@-upperarm-muscle-incr', 1.6), **both('arms/@-upperarm-shoulder-muscle-incr', 1.6), **both('arms/@-lowerarm-muscle-incr', 1.7), **both('arms/@-lowerarm-scale-depth-incr', 1.2), **both('arms/@-lowerarm-scale-vert-incr', 1.0),
        **both('hands/@-hand-scale-incr', 1.6), 'torso/torso-vshape-incr': 1.5, 'torso/torso-muscle-dorsi-incr': 1.5, 'torso/torso-muscle-pectoral-incr': 1.4, 'torso/measure-shoulder-dist-incr': 1.6, 'torso/torso-scale-depth-incr': 1.2,
        'neck/neck-scale-horiz-incr': 1.4, 'neck/neck-scale-depth-incr': 1.4, 'neck/neck-scale-vert-decr': 1.2, 'chin/chin-width-incr': 1.0, 'chin/chin-prognathism-incr': 0.8, 'head/head-scale-horiz-decr': 0.5, 'head/head-scale-vert-decr': 0.6, 'head/head-scale-depth-decr': 0.4}

def rotten(hue=(.84, .98, .62), green=.80, dim=.76, livid=.62, black=0., veins=.66, vein_col=(.10, .085, .10), blisters=.70, blister_col=(.50, .43, .17), sz=.6, limbs=0., shade=.70):
  def go(OPEN, p, c, spec, disp, tint, w, J, hs, eye, mouth, along, noise0, fbm0, ridge0, sst, lerp):
    """black: how far the dead patches spread. blisters: lower = more. sz: size of the body against the Brute's. limbs: hands gone black up the forearms.
    A body that has been dead for weeks: green-grey marbled skin, black patches eaten through with pits, blisters, skin peeled back off the muscle, and ribs, an elbow, a shin and half the jaw showing."""
    fq = sz ** -.6; noise = lambda q, f, s=0: noise0(q, f * fq, s); fbm = lambda q, f, o=4, s=0: fbm0(q, f * fq, o, s); ridge = lambda q, f, s=0, wd=.06: ridge0(q, f * fq, s, wd); D = min(1, sz * 1.05)
    A = np.array; N = len(p); tile = lambda *q: np.tile(A(q, float), (N, 1)); C = lambda *q: A(q, float)
    g = sst(.34, .66, fbm(p, 3.1, 4, 301)); c = c * dim; c = lerp(c, c.mean(1)[:, None] * A(hue) * 1.0, green * g); c = lerp(c, c.mean(1)[:, None] * A([.92, .70, .86]) * .8, livid * sst(.52, .70, fbm(p, 4.3, 4, 302)))
    mar = np.maximum(ridge(p + .03 * fbm(p, 7, 3, 303)[:, None], 7.5, 304, .035), .7 * ridge(p + .02 * fbm(p, 12, 2, 305)[:, None], 17, 306, .03)); c = lerp(c, C(*vein_col), veins * mar * sst(.36, .56, fbm(p, 3.7, 3, 307)))          # veins gone black under the skin
    fine = np.clip(w[:, 4] * 1.3 + (w[:, 7] + w[:, 10]) * 1.3 + (w[:, 13] + w[:, 16]), 0, 1); amp = 1 - .86 * fine; nz = black - .055 * fine + fbm(p, 2.7, 4, 311) * .7 + fbm(p, 11, 3, 312) * .3 + limbs * np.maximum(sst(.35, 1.0, along(p, 'laL', 'haL')) * (w[:, 6:8].sum(1) > .3), sst(.35, 1.0, along(p, 'laR', 'haR')) * (w[:, 9:11].sum(1) > .3)); dead = sst(.535, .575, nz); edge = sst(.49, .535, nz) * (1 - dead)
    c = lerp(c, C(.36, .33, .12) * 1.0, .75 * edge); crust = fbm(p, 48, 3, 313); c = lerp(c, tile(.060, .050, .040) * (.55 + .9 * crust)[:, None], .94 * dead * (1 - .30 * fine)); disp += (-.005 * dead + .006 * dead * (crust - .5)) * amp * D; spec += .30 * edge + .22 * dead * sst(.5, .7, crust)
    pit = sst(.635, .70, noise(p, 46, 314)) * np.clip(dead + .8 * edge, 0, 1); c = lerp(c, C(.045, .008, .010), pit); disp -= .011 * pit * amp * D; spec += .6 * pit                                                         # eaten through
    b = noise(p, 62, 315); bl = sst(blisters, blisters + .10, b) * sst(.50, .62, fbm(p, 5, 3, 316)) * (1 - dead) * (1 - .7 * fine); c = lerp(c, C(*blister_col), .62 * bl); disp += .0055 * bl * (.3 + .7 * amp) * D; spec += .7 * bl
    # the big open places: skin peeled back in a ragged, curled edge
    if shade < 1: c = lerp(c, c.mean(1)[:, None] * A([.70, 1.12, .50]), .55) * shade                                                                  # a darker, greener skin; what lies under it stays as red as it was
    ch = J['chest']
    for i, (q, r, kind) in enumerate(OPEN):
        rel = (p - q) / r; f = 9 / max(r.max(), .06) * .16; d = np.linalg.norm(rel, axis=1) / (.70 + .62 * fbm0(p, f * 3, 3, 321 + i)); k = 1 - sst(.90, .985, d); lip = np.exp(-((d - 1.045) / .055) ** 2); halo = np.exp(-((d - 1.12) / .16) ** 2)
        if not k.any(): continue
        c = lerp(c, C(.13, .035, .045), .75 * halo * (1 - k)); c = lerp(c, C(.48, .43, .27), .55 * lip * (1 - k)); disp += (.010 * D if kind not in ('jaw', 'skull') else .002) * lip * (1 - k)
        fib = noise(p * (C(1, .10, 1) if kind != 'meat' or i == 1 else C(.35, .35, 1)), 150, 331 + i) * .65 + noise(p * C(1, .15, 1), 330, 341 + i) * .35; m = lerp(tile(.105, .010, .012), C(.36, .075, .055), sst(.36, .68, fib)); m = lerp(m, C(.46, .37, .25), .75 * sst(.60, .72, noise(p * C(1, .07, 1), 70, 351 + i)))
        m = lerp(m, C(.09, .075, .035), .7 * sst(.52, .66, fbm(p, 14, 3, 361 + i))); dep = (.017 + .006 * (.5 - fib)) * D
        if kind == 'ribs':
            s = (p[:, 1] - q[1] + .42 * np.abs(p[:, 0] - ch[0]) + .10 * (p[:, 2] - q[2])) / (.058 * max(sz, .62)); u = np.abs((s % 1) - .5); rib = (1 - sst(.17, .27, u)); m = lerp(m * .55, tile(.56, .50, .36) * (.62 + .6 * fbm(p, 30, 4, 371))[:, None], rib); dep = D * .040 - D * .032 * np.sqrt(np.clip(1 - (u / .27) ** 2, 0, 1)); m = lerp(m, C(.12, .02, .015), .55 * rib * sst(.5, .66, fbm(p, 24, 3, 372)))
        if kind == 'skull': m = tile(.58, .52, .37) * (.55 + .7 * fbm(p, 30, 4, 376))[:, None]; m = lerp(m, C(.10, .05, .03), .8 * ridge(p + .01 * fbm(p, 60, 2, 377)[:, None], 16, 378, .02)); m = lerp(m, C(.20, .02, .02), .8 * sst(.72, .95, d)); dep = np.full(N, .0035) * hs
        if kind in ('bone', 'jaw'):
            core = 1 - sst(.40, .56, np.abs(rel[:, 0]) + (0 if kind == 'bone' else .2 * np.abs(rel[:, 1]))) if kind == 'bone' else np.zeros(N); m = lerp(m, tile(.60, .54, .39) * (.65 + .55 * fbm(p, 34, 4, 373))[:, None], core); dep = dep - .010 * D * core
            if kind == 'jaw': t = (np.abs(p[:, 1] - mouth[1]) < .015 * hs); tooth = np.abs(((np.arctan2(p[:, 0] - mouth[0], -(p[:, 2] - mouth[2] - .05 * hs)) / .30) % 1) - .5); m = np.where(t[:, None], lerp(tile(.62, .54, .34), C(.10, .03, .02), sst(.34, .46, tooth)), m); dep = np.full(N, .004) * hs - .003 * hs * t * (tooth < .40)
        if kind == 'gut': coil = np.cos((noise(p * C(1, 1.25, 1), 15, 374) * 1.0 + .25 * noise(p, 31, 375)) * 34); m = lerp(tile(.13, .02, .025), C(.42, .19, .16), .5 + .5 * coil); dep = D * .022 - D * .012 * np.sqrt(np.clip(.5 + .5 * coil, 0, 1))
        c = lerp(c, m, k); disp = disp * (1 - k) - dep * k; spec = spec * (1 - k) + (.62 if kind != 'bone' else .5) * k; tint = tint * (1 - k)
    drip = sst(.60, .74, noise(p * C(1, .06, 1), 60, 381)) * sst(.45, .62, fbm(p, 4, 3, 382)); c = lerp(c, C(.09, .045, .022), .6 * drip); spec += .35 * drip                                  # what runs out of it
    return c, spec, disp, tint * .6
  return go

def spots(f):
    """f(at, v, ch, pv, m, top) -> openings; at(a, b, t, off) is a point t of the way from joint a to joint b, m and top are the mouth and the crown, scaled to the head."""
    def go(J, mouth, hs):
        V = lambda *q: np.array(q, float); return f(lambda a, b, t, o=(0, 0, 0): J[a] + (J[b] - J[a]) * t + V(*o), V, J['chest'], J['pelvis'], lambda *q: mouth + V(*q) * hs, lambda *q: J['headTop'] + V(*q) * hs, hs)
    return go
CHEEK = lambda m, V, hs, s=1: (m(.040 * s, .004, .006), V(.030, .032, .045) * hs, 'jaw')
OPEN = {
    'brute': spots(lambda at, V, ch, pv, m, top, hs: [(ch + V(.21, -.15, -.30), V(.17, .21, .24), 'ribs'), (at('uaL', 'laL', .30, (-.10, .13, -.20)), V(.13, .18, .15), 'meat'), (at('laR', 'haR', .35, (.06, 0, -.21)), V(.10, .17, .12), 'bone'), (ch + V(-.18, .02, .40), V(.20, .26, .20), 'meat'),
        (at('caL', 'ftL', .42, (0, 0, -.09)), V(.075, .16, .10), 'bone'), (pv + V(-.17, .16, -.17), V(.13, .11, .15), 'gut'), (m(.050, .004, .012), V(.034, .034, .05) * hs, 'jaw')]),
    # the Lurker has starved: ribs on both sides, a flayed back with the spine in it, scalp torn off the skull, a shoulder and a shin to the bone
    'lurker': spots(lambda at, V, ch, pv, m, top, hs: [(ch + V(.105, -.10, -.07), V(.085, .125, .12), 'ribs'), (ch + V(-.115, -.15, -.05), V(.070, .085, .11), 'ribs'), (ch + V(0, -.05, .13), V(.060, .24, .09), 'bone'), (at('uaR', 'laR', .10, (.02, .02, -.02)), V(.065, .075, .07), 'meat'),
        (at('laL', 'haL', .45, (0, 0, -.03)), V(.045, .095, .05), 'bone'), (at('caR', 'ftR', .40, (0, 0, -.05)), V(.040, .11, .05), 'bone'), (top(-.040, -.020, -.030), V(.050, .042, .060) * hs, 'skull'), CHEEK(m, V, hs)]),
    # the Tether: a throat laid open round the tongue, tumours, one arm hanging by the muscle
    'tether': spots(lambda at, V, ch, pv, m, top, hs: [(at('neck', 'head', .10, (.012, -.01, -.045)), V(.050, .075, .05), 'meat'), (ch + V(-.10, -.10, -.09), V(.080, .115, .11), 'ribs'), (at('uaR', 'laR', .55, (0, 0, -.02)), V(.055, .13, .06), 'meat'), (at('laL', 'haL', .40, (0, 0, -.03)), V(.045, .12, .05), 'bone'),
        (pv + V(.08, .10, -.10), V(.065, .055, .09), 'gut'), (ch + V(.06, .02, .13), V(.10, .13, .10), 'meat'), CHEEK(m, V, hs, -1), (top(.035, -.018, -.02), V(.036, .032, .046) * hs, 'skull')]),
    # the Bloater has split: the belly is open and what fills it is coming out
    'bloater': spots(lambda at, V, ch, pv, m, top, hs: [(pv + V(-.11, .17, -.33), V(.17, .15, .22), 'gut'), (pv + V(.24, .27, -.20), V(.085, .12, .14), 'gut'), (ch + V(.14, .00, -.20), V(.085, .075, .12), 'meat'), (at('laL', 'haL', .30, (0, 0, -.04)), V(.060, .11, .07), 'meat'),
        (at('uaR', 'laR', .60, (.01, 0, -.03)), V(.065, .11, .075), 'meat'), (at('thR', 'caR', .55, (.02, 0, -.11)), V(.075, .14, .08), 'meat'), CHEEK(m, V, hs), (top(.03, -.02, -.035), V(.036, .03, .04) * hs, 'skull')]),
    # the Spitter dissolves itself: chin, throat and breastbone eaten away from the inside
    'spitter': spots(lambda at, V, ch, pv, m, top, hs: [(ch + V(.015, .03, -.11), V(.075, .12, .08), 'ribs'), CHEEK(m, V, hs), CHEEK(m, V, hs, -1), (pv + V(-.03, .16, -.11), V(.075, .075, .09), 'gut'), (at('laR', 'haR', .35, (0, 0, -.03)), V(.042, .11, .05), 'bone'), (at('uaL', 'laL', .55, (0, 0, -.02)), V(.048, .10, .055), 'meat'),
        (at('thL', 'caL', .60, (0, 0, -.07)), V(.060, .11, .06), 'meat')]),
    # the Rammer has worn itself down on walls: the leading arm and shoulder are raw meat and bone, the brow is bare skull
    'rammer': spots(lambda at, V, ch, pv, m, top, hs: [(at('uaR', 'laR', .20, (.03, .03, -.03)), V(.11, .16, .11), 'meat'), (at('uaR', 'laR', .85, (.01, 0, -.04)), V(.070, .11, .075), 'bone'), (at('laR', 'haR', .50, (.01, 0, -.03)), V(.065, .13, .07), 'meat'), (ch + V(.14, -.12, -.12), V(.11, .14, .15), 'ribs'),
        (ch + V(-.10, .03, .17), V(.13, .15, .12), 'meat'), (pv + V(-.10, .13, -.13), V(.075, .065, .10), 'gut'), (top(.030, -.028, -.055), V(.052, .046, .055) * hs, 'skull'), CHEEK(m, V, hs, -1), (at('thL', 'caL', .60, (0, 0, -.09)), V(.075, .13, .08), 'meat')]),
    # the Crawler has been dragged: legs gnawed to the bone, the belly opened on the ground, the back flayed
    'crawler': spots(lambda at, V, ch, pv, m, top, hs: [(at('caL', 'ftL', .40, (0, 0, -.02)), V(.055, .16, .075), 'bone'), (at('caR', 'ftR', .55, (0, 0, -.02)), V(.055, .13, .075), 'bone'), (at('thR', 'caR', .55, (0, 0, -.06)), V(.070, .15, .08), 'meat'), (pv + V(.02, .12, -.11), V(.115, .085, .10), 'gut'),
        (ch + V(-.02, -.04, .13), V(.13, .20, .10), 'meat'), (ch + V(.11, -.10, .02), V(.070, .12, .12), 'ribs'), (at('laL', 'haL', .45, (0, 0, -.02)), V(.045, .10, .05), 'bone'), (top(-.035, -.022, .02), V(.050, .040, .055) * hs, 'skull'), CHEEK(m, V, hs)]),
    # the Weeper drowned: bloodless, blue-veined, hands gone black; a hole in her side and one cheek
    # the Vanguard: what is behind the shields is as rotten as the rest of them
    'vanguard': spots(lambda at, V, ch, pv, m, top, hs: [(ch + V(.13, -.12, -.12), V(.11, .15, .15), 'ribs'), (ch + V(-.05, .06, .20), V(.16, .18, .14), 'meat'), (pv + V(-.10, .14, -.14), V(.09, .075, .11), 'gut'), (at('thR', 'caR', .55, (.02, 0, -.09)), V(.075, .15, .085), 'meat'), (top(-.034, -.024, -.03), V(.048, .042, .058) * hs, 'skull'), CHEEK(m, V, hs)]),
    'weeper': spots(lambda at, V, ch, pv, m, top, hs: [(ch + V(-.095, -.11, -.05), V(.070, .115, .11), 'ribs'), (at('uaR', 'laR', .60, (0, 0, -.02)), V(.040, .095, .045), 'meat'), (at('laL', 'haL', .35, (0, 0, -.02)), V(.036, .085, .04), 'bone'), CHEEK(m, V, hs, -1), (ch + V(.06, .05, -.09), V(.045, .055, .05), 'meat')]),
}

OPEN['spider'] = spots(lambda at, V, ch, pv, m, top, hs: [(ch + V(.11, -.10, -.06), V(.080, .13, .12), 'ribs'), (ch + V(-.10, .02, .14), V(.09, .12, .10), 'meat'), (pv + V(.02, .15, -.10), V(.09, .08, .09), 'gut'), (at('laL', 'haL', .45, (0, 0, -.02)), V(.040, .12, .05), 'bone'), (at('thR', 'caR', .55, (0, 0, -.06)), V(.065, .14, .08), 'meat'), CHEEK(m, V, hs), CHEEK(m, V, hs, -1)])
OPEN['spiderarm'] = spots(lambda at, V, ch, pv, m, top, hs: [(at('laL', 'haL', .35, (0, 0, -.02)), V(.040, .12, .05), 'bone'), (at('uaR', 'laR', .55, (0, 0, -.02)), V(.050, .13, .06), 'meat')])

# ---- shapes no slider reaches
def w_lurker(v, J, joints):          # all arms and hands, no waist, a spine like a ridge
    for q in 'LR': v = Wp.longer(v, J, q, .05, .09)
    J = joints(v)
    for q in 'LR': v = Wp.arm(v, J, q, .86, .84, 1.42, 1.22)
    v = Wp.swell(v, J, J['pelvis'] + [0, .17, -.02], (.17, .10, .16), -.055); v = Wp.swell(v, J, J['chest'] + [0, .02, .10], (.10, .20, .10), .055); return Wp.neck(v, joints(v), .05, .06, .82)
def w_tether(v, J, joints):          # a neck like a hose
    v = Wp.neck(v, J, .30, .07, .80); J = joints(v)
    for q in 'LR': v = Wp.longer(v, J, q, .05, .10)
    J = joints(v)
    for q in 'LR': v = Wp.arm(v, J, q, .82, .80, 1.18, 1.35)
    v = Wp.swell(v, J, J['neck'] + [.05, .05, .05], (.07, .06, .07), .055); v = Wp.swell(v, J, J['neck'] + [-.03, .17, .03], (.05, .05, .06), .045); return Wp.swell(v, J, J['pelvis'] + [0, .15, 0], (.18, .10, .16), -.05)
def w_bloater(v, J, joints):         # a belly he has to lean back from
    p = J['pelvis']; v = Wp.swell(v, J, p + [0, .10, -.10], (.52, .36, .55), .34, (1.0, .55, 1.35)); v = Wp.swell(v, J, p + [0, -.02, -.34], (.38, .16, .32), .10, (1, 1.2, .9)); v = Wp.swell(v, J, J['neck'] + [0, .03, -.06], (.17, .08, .14), .075); return Wp.head(v, joints(v), .90)
def w_spitter(v, J, joints):         # a goitre full of acid under a jaw that no longer shuts
    v = Wp.neck(v, J, .15, .10, .88); J = joints(v); v = Wp.swell(v, J, (J['neck'] + J['head']) / 2 + [0, -.035, -.055], (.085, .075, .075), .085, (1.1, .9, 1.2))
    for q in 'LR': v = Wp.arm(v, J, q, .80, .78, 1.15, 1.45)
    v = Wp.swell(v, J, J['pelvis'] + [0, .11, -.09], (.15, .13, .13), .085); return Wp.swell(v, J, J['chest'] + [0, .02, .10], (.13, .16, .10), .05)
def w_rammer(v, J, joints):          # one arm like a battering ram, the other withered
    v = Wp.longer(v, J, 'R', .02, .07); J = joints(v); v = Wp.arm(v, J, 'R', 1.62, 1.95, 1.95); v = Wp.arm(v, J, 'L', .74, .68, .82); v = Wp.swell(v, J, J['uaR'] + [.01, .06, .02], (.17, .15, .17), .15, arms=True); v = Wp.swell(v, J, J['chest'] + [.10, .10, .12], (.20, .16, .16), .10); return Wp.head(v, joints(v), .88)
def w_crawler(v, J, joints):         # hauls itself along: long arms, big hands, legs gone to sticks
    for q in 'LR': v = Wp.longer(v, J, q, .05, .09)
    J = joints(v)
    for q in 'LR': v = Wp.arm(v, J, q, 1.12, 1.16, 1.45, 1.15); v = Wp.leg(v, J, q, .62)
    v = Wp.swell(v, J, J['pelvis'] + [0, .15, 0], (.18, .12, .16), -.05); return Wp.swell(v, J, J['chest'] + [0, .06, .10], (.17, .12, .10), .06)
def w_weeper(v, J, joints):          # fingers as long as her forearms
    for q in 'LR': v = Wp.longer(v, J, q, .03, .07)
    J = joints(v)
    for q in 'LR': v = Wp.arm(v, J, q, .78, .72, 1.12, 1.95)
    return Wp.neck(v, joints(v), .06, .05, .78)
def w_brute(v, J, joints):           # built like a silverback: everything hangs off the shoulders. Arms like tree trunks all the way down to the fists, a hump of back higher than the head, short bowed legs
    v = v0 = Wp.squat(v, J, .84); J = joints(v); n = J['neck']
    v = Wp.swell(v, J, J['chest'] + [0, .30, .20], (.62, .34, .34), .24, (.8, .9, 1.1))                               # back
    for s in (-1, 1): v = Wp.swell(v, J, np.array([s * .36, n[1] - .10, n[2] + .06]), (.30, .22, .28), .15, (.5, 1.2, .8), arms=True)                                                                      # the ridge from neck to shoulder
    h = Wp.skull(v0, J); v = v0 + (v - v0) * (1 - h)[:, None]; c = J['head']; v = v + (np.array([0, -.09, -.27]) + (v - c) * -.06) * h[:, None]                         # but the head keeps its own shape, and hangs forward and low between the shoulders
    v = Wp.trunk(v, joints(v), [(1.22, .37), (1.45, .41), (1.7, .46), (1.95, .50), (2.15, .48), (2.32, .39)], [(1.22, .45), (1.45, .465), (1.7, .50), (1.95, .61), (2.15, .70), (2.32, .70)], .5)      # belly, ribs and chest are one slab: no shelf of pectorals, and a waist as wide as the hips
    J = joints(v)
    for q in 'LR': v = Wp.limb(v, J, q, Wp.ARM_[q], [(-.2, .30), (0, .300), (.25, .292), (.5, .265), (.8, .236), (1, .230), (1.2, .240), (1.45, .232), (1.7, .205), (1.9, .180), (2, .175)], .45, (.10, .16), 1.32)
    J = joints(v)
    for q in 'LR': v = Wp.limb(v, J, q, Wp.LEG_[q], [(-.2, .225), (0, .235), (.3, .232), (.7, .206), (1, .186), (1.3, .192), (1.6, .175), (1.85, .150), (2, .150)], .35, (0, 0), 1.12)
    return v
def w_spider(v, J, joints):          # arms like legs, a waist like a wasp's, everything behind it blown up into an abdomen
    for q in 'LR': v = Wp.longer(v, J, q, .16, .24)
    J = joints(v)
    for q in 'LR': v = Wp.arm(v, J, q, .84, .78, 1.15, 1.35); v = Wp.leg(v, J, q, .78)
    p = J['pelvis']; v = Wp.swell(v, J, p + [0, .20, 0], (.20, .09, .20), -.06); v = Wp.swell(v, J, p + [0, .00, .10], (.24, .19, .26), .19, (1.05, .9, 1.25)); v = Wp.swell(v, J, J['chest'] + [0, .06, .10], (.20, .16, .14), .06); return Wp.neck(v, joints(v), .05, .06, .85)
def w_vanguard(v, J, joints):        # forearms grown into two oval shields
    for q in 'LR': v = Wp.longer(v, J, q, .05, .26)
    J = joints(v)
    for q in 'LR': v = Wp.arm(v, J, q, 1.45, 1.0, 1.25)
    v = Wp.swell(v, J, J['chest'] + [0, .12, .16], (.26, .18, .18), .13)
    for q in 'LR': v = Wp.swell(v, J, J['ua' + q] + [0, .04, 0], (.15, .14, .15), .09, arms=True)
    v = Wp.head(v, J, .9); return Wp.shields(v, joints(v))
def carapace(p, c, spec, disp, tint, J, noise, fbm, ridge, sst, lerp):
    """The Vanguard's shields: horn laid down in rings over the back of the forearm, chipped, cracked through to the red and shot full of old holes; raw and veined on the inside."""
    N = len(p); tile = lambda *q: np.tile(np.array(q, float), (N, 1)); C = lambda *q: np.array(q, float)
    for S in 'LR':
        t, U, O, _ = Wp.shield_uv(p, J, S); near = (p[:, 0] * np.sign(J['la' + S][0]) > abs(J['ua' + S][0])) & (t > -.75) & (t < 1.6) & (np.abs(U) < .74) & (np.abs(O) < .35); q = np.sqrt((U / Wp.SHIELD) ** 2 + ((t - .42) / .98) ** 2); on = near * np.maximum(sst(.075, .13, np.abs(U)), (O > .03) * sst(-.05, .05, t)) * (1 - sst(1.02, 1.10, t) * (np.abs(U) < .12)); 
        out = sst(-.01, .03, O - .02 + .03 * q); wob = q + .10 * fbm(p, 6, 3, 501) + .03 * fbm(p, 22, 3, 502); ring = .5 + .5 * np.sin(wob * 74); big = .5 + .5 * np.sin(wob * 19 + 1); g = fbm(p, 9, 4, 503); f = fbm(p, 70, 3, 504)
        horn = lerp(tile(.115, .098, .076), tile(.315, .285, .225), sst(.30, .75, .55 * g + .30 * ring + .25 * big)) * (.68 + .55 * f)[:, None]; rim = sst(.84, 1.02, q); horn = lerp(horn, tile(.42, .385, .30) * (.6 + .6 * f)[:, None], .7 * rim); horn = lerp(horn, C(.10, .13, .05), .55 * sst(.52, .68, fbm(p, 5, 4, 505)))
        crack = np.maximum(ridge(p + .035 * fbm(p, 8, 3, 506)[:, None], 7.5, 507, .024), .8 * ridge(p + .02 * fbm(p, 14, 3, 508)[:, None], 17, 509, .018) * sst(.45, .6, fbm(p, 6, 3, 510))); horn = lerp(horn, C(.075, .012, .010), .93 * crack)
        pit = sst(.835, .865, noise(p, 27, 511)); lip = sst(.775, .83, noise(p, 27, 511)) * (1 - pit); horn = lerp(horn, C(.55, .49, .36), .55 * lip); horn = lerp(horn, C(.035, .008, .008), pit); chip = sst(.60, .66, fbm(p, 13, 4, 512)) * sst(.62, .95, q); horn = lerp(horn, C(.22, .06, .045), .75 * chip)
        flesh = lerp(tile(.17, .035, .035), C(.42, .22, .17), sst(.35, .7, fbm(p, 12, 4, 513))); flesh = lerp(flesh, C(.10, .02, .05), .8 * ridge(p + .02 * fbm(p, 11, 2, 514)[:, None], 13, 515, .035)); m = lerp(flesh, horn, out)
        d = out * (.0050 * ring + .010 * big + .012 * (g - .5) + .004 * (f - .5) - .015 * crack - .013 * pit + .005 * lip - .014 * chip) + (1 - out) * .010 * (fbm(p, 15, 3, 516) - .5)
        c = lerp(c, m, on); disp = disp * (1 - on) + d * on; spec = spec * (1 - on) + ((.13 + .55 * np.maximum(crack, pit)) * out + .55 * (1 - out)) * on; tint = tint * (1 - on)
    return c, spec, disp, tint

SPECS = {
    # ---- the horde: neutral cloth and hair, tinted per zombie in the game
    'common_a': dict(seed=3, height=1.76, morphs={**macro('male', 0.0, -0.45), **snarl(), **gaunt()}, skin=(0.56, 0.58, 0.5), hair='short', shirt=dict(sleeve=0.42), wounds=5),
    'common_b': dict(seed=8, height=1.68, morphs={**macro('female', 0.0, -0.4), **snarl(0.9), **gaunt(0.9)}, skin=(0.6, 0.58, 0.53), hair='long', shirt=dict(sleeve=0.86, hem=0.02), wounds=4, slashes=5),
    'common_c': dict(seed=14, height=1.79, morphs={**macro('male', -0.2, 0.75, age='old'), **snarl(1.1), **both('eyes/@-eye-bag-incr', 1.0)}, skin=(0.58, 0.54, 0.5), hair='short', shirt=dict(sleeve=0.9, placket=True, hem=0.03), wounds=4),
    'common_d': dict(seed=21, height=1.83, morphs={**macro('male', 0.35, -0.7, race='african'), **snarl(1.0), **gaunt(1.0)}, skin=(0.4, 0.36, 0.32), hair=None, shirt=dict(sleeve=0.2, stripes=True, hem=0.08), wounds=8, rag=0.08, slashes=4),
    # ---- the horde's own specialists: commons that lift the ones around them
    'clown': dict(seed=91, height=1.75, morphs={**macro('male', -0.2, 0.2), **snarl(1.25), **gaunt(0.7), U + 'mouth-corner-puller': 0.8}, skin=(0.6, 0.57, 0.52), hair=None, shirt=dict(sleeve=0.92, hem=0.0, dots=True, trim=(.75, .72, .66)), wounds=2, slashes=2, gore=0.45, paint_skin=greasepaint, eyeglow=(1.0, 0.9, 0.5),
                  costume=dict(hat='wig', hatcol=(0.62, 0.06, 0.03), ruff=(0.72, 0.68, 0.6)), budget=dict(boots=520)),
    'cop': dict(seed=95, height=1.80, morphs={**macro('male', 0.3, 0.35), **snarl(1.0), **both('eyes/@-eye-bag-incr', 0.8)}, skin=(0.56, 0.54, 0.49), hair='short', shirt=dict(sleeve=0.4, hem=0.1, placket=True, trim=(.03, .04, .09)), wounds=3, slashes=2, gore=0.5, costume=dict(hat='police', hatcol=(0.035, 0.05, 0.12), badge=True)),
    'coach': dict(seed=99, height=1.80, morphs={**macro('male', 0.45, 0.6, age='old'), **snarl(1.2), **both('arms/@-upperarm-muscle-incr', 0.5)}, skin=(0.62, 0.52, 0.46), hair='short', shirt=dict(sleeve=0.4, hem=0.08, trim=(.75, .73, .68)), pants=dict(hem=0.36), wounds=3, slashes=2, gore=0.5, costume=dict(hat='cap', hatcol=(0.5, 0.05, 0.04), whistle=True)),
    # ---- specials
    'lurker': dict(poly=2.1, seed=31, height=1.76, morphs={**macro('male', 0.65, -0.95), **snarl(1.15), **gaunt(1.3), **long_fingers(1.4), 'measure-none': 0}, skin=(0.6, 0.57, 0.55), hair='long', part=0.050, sweep=0.030, hairlen=0.105, shirt=dict(sleeve=0.97, hem=0.02, ease=0.008, grow=0.05, cuffs=True, print=True), pants=dict(hem=0.05, ease=0.006, grow=0.02, studs=True), shoes='skate', paint_skin=liner, costume=dict(hat='beanie', hatcol=(0.115, 0.018, 0.026), hood=(0.040, 0.038, 0.046)), warp=w_lurker, rot=rotten(hue=(.92, .90, .80), green=.5, livid=.8, black=-.022, limbs=.15, sz=.6), open=OPEN['lurker'], wounds=9, veins=1.0, rag=0.06,
                   curl=(0.3, 0.45, 0.4), eyeglow=(1.0, 0.86, 0.35), gore=0.5, budget=dict(body=4200, shirt=2000, pants=1300, hair=1200, boots=560)),
    'tether': dict(poly=2.1, seed=37, height=2.06, morphs={**macro('male', -0.5, -0.9, height=0.8), **snarl(1.2), **gaunt(1.4), 'arms/measure-lowerarm-length-incr': 1.3, 'arms/measure-upperarm-length-incr': 0.9, 'neck/neck-scale-vert-incr': 1.6, **long_fingers(0.8)}, skin=(0.5, 0.55, 0.42), hair=None,
                   shirt=dict(sleeve=0.95, hem=0.02, coat=True), dress=True, coat=1.30, pants=dict(hem=0.03), costume=dict(hat=None, collar=(0.110, 0.084, 0.052)), warp=w_tether, rot=rotten(hue=(.80, 1.0, .56), green=.75, blisters=.62, sz=.62), open=OPEN['tether'], wounds=8, slashes=6, rag=.12, budget=dict(body=3800, shirt=2000, dress=1900), lumps=[('body', 9, 0.025, 0.05, back), ('shirt', 12, 0.03, 0.065, back)], lump_col=(0.56, 0.58, 0.3), eyeglow=(0.95, 0.85, 0.3), gore=0.5),
    'bloater': dict(solid=.11, poly=2.1, seed=43, height=1.86, bulk=1.24, morphs={**macro('male', -0.6, 1.35), **snarl(0.8), 'stomach/stomach-pregnant-incr': 1.5, 'neck/neck-double-incr': 1.6, 'torso/torso-scale-depth-incr': 1.3, 'torso/torso-scale-horiz-incr': 1.3, 'hip/hip-scale-horiz-incr': 0.8, 'head/head-fat-incr': 1.2, **both('cheek/@-cheek-volume-incr', 1.2)},
                    skin=(0.64, 0.58, 0.4), hair=None, shirt=dict(sleeve=0.3, hem=0.2, ease=0.008, grow=0.03), warp=w_bloater, rot=rotten(hue=(.98, .96, .50), green=.7, livid=.75, blisters=.60, blister_col=(.62, .52, .16), sz=.75), open=OPEN['bloater'], wounds=8, slashes=7, rag=.12, lumps=[('body', 14, 0.025, 0.06, belly), ('shirt', 12, 0.03, 0.065, belly)], lump_col=(0.72, 0.6, 0.24), lump_glow=0.12, eyeglow=(0.95, 0.8, 0.3), gore=0.4, budget=dict(body=6600, shirt=1800)),
    'spitter': dict(poly=2.1, seed=47, height=1.87, morphs={**macro('female', -0.4, -0.95), **snarl(1.35), **gaunt(1.5), 'neck/neck-scale-vert-incr': 1.5, 'chin/chin-jaw-drop-incr': 2.3, **long_fingers(0.9)}, skin=(0.5, 0.55, 0.43), hair='long', part=0.066, shirt=dict(sleeve=0.25, hem=0.12), warp=w_spitter, rot=rotten(hue=(.74, 1.0, .48), green=.85, black=.01, blisters=.60, blister_col=(.42, .55, .12), sz=.58), open=OPEN['spitter'], wounds=6, slashes=6, budget=dict(body=4600),
                    glow=(0.5, 1.0, 0.2), eyeglow=(0.6, 1.0, 0.25), iris=(0.6, 1.0, 0.25), paint_skin=acid, bite=False, gore=0.2, rag=0.09),
    'rammer': dict(solid=.11, seed=71, height=1.98, bulk=1.2, poly=2.1, morphs={**macro('male', 1.0, 0.3), **snarl(1.2), **both('arms/@-upperarm-shoulder-muscle-incr', 1.5), **both('arms/@-upperarm-muscle-incr', 1.1), 'torso/torso-vshape-incr': 1.2, 'torso/torso-muscle-dorsi-incr': 1.4, 'neck/neck-scale-horiz-incr': 1.5, 'neck/neck-scale-depth-incr': 1.4, 'neck/neck-scale-vert-decr': 0.8,
                   'chin/chin-width-incr': 1.0, 'chin/chin-prognathism-incr': 0.9, 'head/head-scale-vert-decr': 0.3}, skin=(0.6, 0.45, 0.38), hair=None, shirt=dict(sleeve=0.1, hem=0.05), warp=w_rammer, rot=rotten(hue=(.98, .88, .66), green=.6, livid=.85, sz=.75), open=OPEN['rammer'], wounds=14, veins=1.5, slashes=8, rag=0.14, budget=dict(body=5400), gore=0.7, eyeglow=(1.0, 0.55, 0.2), curl=(0.7, 0.9, 0.6),
                   lump_h=0.2, lumps=[('body', 6, 0.022, 0.04, brow), ('body', 16, 0.03, 0.075, shoulders), ('shirt', 10, 0.03, 0.06, shoulders)], lump_col=(0.5, 0.42, 0.33)),
    'crawler': dict(seed=77, height=1.76, poly=2.1, morphs={**macro('male', -0.3, -0.75), **snarl(0.9), **gaunt(1.4), **long_fingers(1.0)}, skin=(0.52, 0.52, 0.47), hair='short', shirt=dict(sleeve=0.6, hem=0.1), pants=dict(hem=0.12), boots=False, warp=w_crawler, rot=rotten(hue=(.84, .92, .66), green=.7, black=.03, sz=.6), open=OPEN['crawler'], wounds=18, budget=dict(body=5400), slashes=9, rag=0.13, gore=1.0, curl=(0.35, 0.5, 0.4)),
    'vanguard': dict(poly=2.1, seed=67, height=2.02, bulk=1.24, morphs={**macro('male', 1.0, 0.45), **snarl(1.1), **both('arms/@-upperarm-shoulder-muscle-incr', 1.5), **both('arms/@-upperarm-muscle-incr', 1.3), 'torso/torso-vshape-incr': 1.0, 'torso/torso-muscle-dorsi-incr': 1.4, 'neck/neck-scale-horiz-incr': 1.5, 'neck/neck-scale-depth-incr': 1.4, 'neck/neck-scale-vert-decr': 1.0, 'chin/chin-width-incr': 1.0},
                     skin=(0.52, 0.49, 0.42), hair=None, shirt=None, pants=dict(hem=0.14), boots=False, warp=w_vanguard, shell=carapace, rot=rotten(hue=(.90, .94, .70), green=.65, livid=.7, sz=.78), open=OPEN['vanguard'], wounds=9, veins=1.3, rag=0.14, slashes=7, lump_h=0.35, lumps=[('body', 12, 0.022, 0.05, shoulders)], lump_col=(0.42, 0.38, 0.27), curl=(0.5, 0.7, 0.5), gore=0.6, budget=dict(body=8000)),
    'brute': dict(poly=2.1, seed=53, height=3.0, bulk=1.42, morphs={**macro('male', 1.0, 0.15), **snarl(1.2), **hulk}, skin=(0.6, 0.48, 0.42), hair=None, shirt=None, pants=dict(hem=0.2, grow=0.02), boots=False, warp=w_brute, rot=rotten(sz=1), open=OPEN['brute'], wounds=14, veins=1.6, rag=0.16, slashes=9, lump_h=0.3, lumps=[('body', 13, 0.022, 0.055, shoulders), ('body', 9, 0.02, 0.05, belly)], lump_col=(0.36, 0.35, 0.2), eyeglow=(1.0, 0.2, 0.12), curl=(0.7, 0.9, 0.6), gore=0.6, budget=dict(body=6200)),
    'spider': dict(poly=2.1, seed=83, height=1.92, morphs={**macro('male', 0.1, -0.9), **snarl(1.5), **gaunt(1.5), 'chin/chin-jaw-drop-incr': 1.8, **long_fingers(1.6)}, skin=(0.46, 0.47, 0.40), hair=None, shirt=None, pants=dict(hem=0.52, ease=0.008), boots=False, warp=w_spider, paint_skin=many_eyes, rot=rotten(shade=.52, hue=(.80, 1.0, .60), green=.8, black=.03, limbs=.25, blisters=.60, sz=.6), open=OPEN['spider'], wounds=10, veins=1.6, rag=0.16, slashes=6,
                   lump_h=0.5, lumps=[('body', 16, 0.03, 0.065, lambda p, J: (np.abs(p[:, 1] - J['pelvis'][1]) < .20) & (p[:, 2] > J['pelvis'][2] + .06)), ('body', 7, 0.02, 0.04, back)], lump_col=(0.40, 0.42, 0.20), curl=(0.35, 0.5, 0.4), gore=0.7, budget=dict(body=7400)),
    # the second and third pair of arms: the same body, only its arms kept. The game draws it twice, sunk into the Spider's sides
    'spiderarm': dict(poly=1.0, seed=84, height=1.92, morphs={**macro('male', 0.1, -0.9), **snarl(1.0), **gaunt(1.0), **long_fingers(1.6)}, skin=(0.46, 0.47, 0.40), hair=None, shirt=None, pants=False, boots=False, only='arms', warp=w_spider, rot=rotten(shade=.52, hue=(.80, 1.0, .60), green=.8, black=.04, limbs=.35, blisters=.60, sz=.6), open=OPEN['spiderarm'], wounds=7, bite=False, veins=1.6, curl=(0.35, 0.5, 0.4), gore=0.7, budget=dict(body=5600)),
    'weeper': dict(poly=2.1, seed=59, height=1.66, morphs={**macro('female', -0.6, -1.0), **snarl(0.5), **gaunt(1.3), **long_fingers(2.2)}, skin=(0.8, 0.79, 0.82), hair='long', shirt=dict(sleeve=0.5, hem=0.03), dress=True, pants=False, boots=False, warp=w_weeper, rot=rotten(shade=1, hue=(.86, .95, 1.0), green=.55, dim=.86, livid=.5, black=-.045, veins=.85, vein_col=(.10, .10, .17), blisters=.80, limbs=.17, sz=.56), open=OPEN['weeper'], wounds=2, bite=False, veins=1.2, slashes=1,
                   part=0.036, curl=(0.25, 0.4, 0.35), eyeglow=(1.0, 0.5, 0.35), gore=0.25),
}
for s in SPECS.values(): s['morphs'].pop('measure-none', None)
for _n in ('common_a', 'common_b', 'common_c', 'common_d', 'clown', 'cop', 'coach'): SPECS[_n]['crowd'] = True              # many at once: their clothes keep the coarser set of loops

# ---- the six playable survivors, ordinary people (names match OPERATORS in client/settings.js); hands are left off, the game draws them on the gun
for _s in SPECS.values(): _s['eyeglow'] = (1.0, 0.66, 0.06)             # every infected has the same dull yellow eyes
def stern(k=1.0): return {U + 'eyebrows-left-down': 0.35 * k, U + 'eyebrows-right-down': 0.35 * k}
def survivor(**k): return dict(poly=2.0, wounds=0, bite=False, rag=0.004, slashes=0, veins=0, gore=0, boot=0.05, pants=dict(hem=0.0, grow=0.05), shirt=dict(sleeve=0.95, hem=0.05, grow=0.04), budget=dict(body=3600, shirt=1500, pants=1200, boots=520, dress=900)) | k
SURVIVORS = {
    'op_lawyer': survivor(seed=61, height=1.74, morphs={**macro('female', 0.2, -0.2, race='african'), **stern(1.0)}, skin=(0.44, 0.30, 0.22), hair='short', haircol=(0.045, 0.035, 0.032), iris=(0.14, 0.09, 0.05), boot=0.02, bootcol=(0.30, 0.30, 0.36),
                          shirt=dict(sleeve=0.93, hem=0.06, grow=0.03, ease=0.018), dress=True, jacket=dict(len=0.03, ease=0.020, flare=0.10, top=(0.010, 0.072), skirt=(0.006, 0.10)), kit=dict(outfit='lawyer', tail=True, cuffs=(0.70, 0.69, 0.66))),
    'op_teacher': survivor(seed=65, height=1.68, morphs={**macro('female', 0.0, 0.15)}, skin=(0.80, 0.61, 0.50), hair='short', haircol=(0.26, 0.10, 0.045), iris=(0.24, 0.36, 0.26), boot=0.02, bootcol=(1.15, 0.85, 0.65), budget=dict(body=3600, shirt=1500, pants=1200, boots=520),
                           shirt=dict(sleeve=0.95, hem=0.045, grow=0.06, ease=0.018), jacket=dict(len=0, ease=0.02, flare=0, button=0.0, top=(0.012, 0.072)), kit=dict(outfit='teacher', bun=True, cuffs=(0.46, 0.55, 0.62))),
    'op_bouncer': survivor(poly=2.3, seed=62, height=1.90, bulk=1.13, morphs={**macro('male', 1.0, 0.45, race='african'), **stern(1.3), **both('arms/@-upperarm-shoulder-muscle-incr', 0.9), **both('arms/@-upperarm-muscle-incr', 0.8), 'neck/neck-scale-horiz-incr': 0.8, 'neck/neck-scale-depth-incr': 0.6, 'torso/torso-vshape-incr': 0.6}, skin=(0.36, 0.24, 0.175), hair=None, haircol=(0.04, 0.035, 0.032), stubble=0.35, iris=(0.13, 0.08, 0.05), bootcol=(0.35, 0.36, 0.42), boot=0.045,
                           shirt=dict(sleeve=0.38, hem=0.075, grow=0.0, ease=0.007), kit=dict(outfit='bouncer', beard=dict(kind='goatee', len=0.010, col=(0.035, 0.030, 0.028)))),
    'op_fireman': survivor(seed=64, height=1.83, morphs={**macro('male', 0.6, 0.15), **stern(0.8)}, skin=(0.74, 0.54, 0.43), hair='short', haircol=(0.16, 0.085, 0.045), stubble=0.4, iris=(0.25, 0.37, 0.48), bootcol=(0.42, 0.42, 0.48), boot=0.045, pants=dict(hem=0.02, grow=0.10, ease=0.018),
                           shirt=dict(sleeve=0.96, hem=0.06, grow=0.07, ease=0.024), dress=True, jacket=dict(len=0.09, ease=0.028, flare=0.10), kit=dict(outfit='fireman', cuffs=(0.09, 0.085, 0.08), hat='fire', hatcol=(0.60, 0.43, 0.05), beard=dict(kind='stache', len=0.010, col=(0.17, 0.09, 0.045)))),
    'op_lumberjack': survivor(seed=66, height=1.86, bulk=1.05, morphs={**macro('male', 0.75, 0.35), **stern(0.7), **both('arms/@-lowerarm-muscle-incr', 0.6)}, skin=(0.76, 0.55, 0.44), hair='short', haircol=(0.27, 0.115, 0.045), stubble=0.7, iris=(0.24, 0.33, 0.20), bootcol=(2.0, 1.45, 1.0), boot=0.06, pants=dict(hem=0.045, grow=0.05),
                              shirt=dict(sleeve=0.95, hem=0.115, grow=0.05), kit=dict(outfit='lumberjack', cuffs=(0.20, 0.03, 0.028), hat='beanie', hatcol=(0.085, 0.10, 0.075), beard=dict(len=0.055, col=(0.27, 0.115, 0.045)))),
    'op_drifter': survivor(seed=63, height=1.77, morphs={**macro('male', -0.3, -0.5, age='old'), **gaunt(0.5)}, skin=(0.66, 0.47, 0.375), hair='long', part=0.056, hairlen=0.165, haircol=(0.34, 0.32, 0.29), stubble=0.7, iris=(0.27, 0.36, 0.42), bootcol=(1.0, 0.95, 0.9), boot=0.045, rag=0.05, pants=dict(hem=0.02, grow=0.10, ease=0.014), budget=dict(body=3600, shirt=1500, pants=1100, boots=520, hair=1300, dress=1100),
                           shirt=dict(sleeve=0.97, hem=0.06, grow=0.08, ease=0.020), dress=True, jacket=dict(len=0.36, ease=0.024, flare=0.20, button=0.09, top=(0.020, 0.105), skirt=(0.020, 0.09)), kit=dict(outfit='drifter', cuffs=(0.21, 0.22, 0.235), hood=(0.21, 0.22, 0.235), hat='beanie', hatcol=(0.20, 0.075, 0.055), beard=dict(len=0.065, col=(0.40, 0.38, 0.35)))),
}
