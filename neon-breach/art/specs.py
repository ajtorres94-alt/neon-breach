"""What each infected is made of. Morph weights over 1 exaggerate. height = metres in the rest pose. All of them are adults."""
import numpy as np
from human import macro

def both(name, w): return {name.replace('@', s): w for s in 'lr'}
U = 'expression/units/caucasian/'
def snarl(k=1.0): return {U + 'mouth-open': 0.75 * k, U + 'nose-compression': 0.7 * k, U + 'mouth-upward-retraction': 0.5 * k, U + 'eyebrows-left-down': 0.9 * k, U + 'eyebrows-right-down': 0.9 * k}
def gaunt(k=1.0): return {**both('cheek/@-cheek-volume-decr', 0.9 * k), **both('cheek/@-cheek-bones-incr', 0.6 * k), **both('eyes/@-eye-bag-incr', 0.7 * k), 'head/head-fat-decr': 0.6 * k}
def long_fingers(k): return both('hands/@-hand-fingers-length-incr', k)

def acid(p, c, emit, J, mouth, hs, sst, fbm, lerp):
    """Glowing slime from the jaw down the throat and chest."""
    d = p - mouth; below = np.clip(-d[:, 1], 0, None); run = fbm(p * np.array([1, 0.15, 1]), 70, 3, 201)
    m = 1 - np.sqrt((d[:, 0] / (0.05 * hs)) ** 2 + (np.clip(d[:, 1], 0, None) / (0.025 * hs)) ** 2 + (below / (0.3 * hs)) ** 2 + (np.clip(d[:, 2] - 0.02, 0, None) / 0.05) ** 2)
    k = sst(0.0, 0.3, m + 0.7 * (run - 0.5)); return lerp(c, np.array([0.42, 0.85, 0.16]), 0.9 * k), np.maximum(emit, 0.75 * k)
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

back = lambda p, J: (p[:, 1] > J['chest'][1] - 0.12) & (p[:, 1] < J['head'][1]) & (np.abs(p[:, 0]) < 0.24) & (p[:, 2] > -0.02)
belly = lambda p, J: (p[:, 1] > J['pelvis'][1] - 0.05) & (p[:, 1] < J['chest'][1] + 0.18) & (np.abs(p[:, 0]) < 0.42)
brow = lambda p, J: (p[:, 1] > J['eyeL'][1] + 0.035) & (p[:, 2] < J['head'][2] + 0.01)
shoulders = lambda p, J: (p[:, 1] > J['uaL'][1] - 0.03) & (p[:, 1] < J['neck'][1] - 0.01) & (np.abs(p[:, 0]) > 0.1) & (np.abs(p[:, 0]) < abs(J['uaL'][0]) + 0.12)
hulk = {**both('arms/@-upperarm-muscle-incr', 1.6), **both('arms/@-upperarm-shoulder-muscle-incr', 1.6), **both('arms/@-lowerarm-muscle-incr', 1.7), **both('arms/@-lowerarm-scale-depth-incr', 1.2), **both('arms/@-lowerarm-scale-vert-incr', 1.0),
        **both('hands/@-hand-scale-incr', 1.6), 'torso/torso-vshape-incr': 1.5, 'torso/torso-muscle-dorsi-incr': 1.5, 'torso/torso-muscle-pectoral-incr': 1.4, 'torso/measure-shoulder-dist-incr': 1.6, 'torso/torso-scale-depth-incr': 1.2,
        'neck/neck-scale-horiz-incr': 1.4, 'neck/neck-scale-depth-incr': 1.4, 'neck/neck-scale-vert-decr': 1.2, 'chin/chin-width-incr': 1.0, 'chin/chin-prognathism-incr': 0.8, 'head/head-scale-horiz-decr': 0.5, 'head/head-scale-vert-decr': 0.6, 'head/head-scale-depth-decr': 0.4}

def rotten(hue=(.84, .98, .62), green=.80, dim=.76, livid=.62, black=0., veins=.66, vein_col=(.10, .085, .10), blisters=.70, blister_col=(.50, .43, .17), sz=.6, limbs=0.):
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
    'brute': spots(lambda at, V, ch, pv, m, top, hs: [(ch + V(.21, -.15, -.17), V(.17, .21, .24), 'ribs'), (at('uaL', 'laL', .30, (-.07, .05, -.08)), V(.12, .17, .13), 'meat'), (at('laR', 'haR', .35, (.03, 0, -.07)), V(.085, .15, .10), 'bone'), (ch + V(-.18, .02, .24), V(.20, .26, .20), 'meat'),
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
    'weeper': spots(lambda at, V, ch, pv, m, top, hs: [(ch + V(-.095, -.11, -.05), V(.070, .115, .11), 'ribs'), (at('uaR', 'laR', .60, (0, 0, -.02)), V(.040, .095, .045), 'meat'), (at('laL', 'haL', .35, (0, 0, -.02)), V(.036, .085, .04), 'bone'), CHEEK(m, V, hs, -1), (ch + V(.06, .05, -.09), V(.045, .055, .05), 'meat')]),
}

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
    'lurker': dict(poly=2.1, seed=31, height=1.76, morphs={**macro('male', 0.65, -0.95), **snarl(1.15), **gaunt(1.3), **long_fingers(1.4), 'measure-none': 0}, skin=(0.6, 0.57, 0.55), hair=None, shirt=None, pants=dict(hem=0.16), boots=False, rot=rotten(hue=(.92, .90, .80), green=.5, livid=.8, black=-.022, limbs=.15, sz=.6), open=OPEN['lurker'], wounds=9, veins=1.0, rag=0.1,
                   curl=(0.3, 0.45, 0.4), eyeglow=(1.0, 0.86, 0.35), gore=0.5, budget=dict(body=6000)),
    'tether': dict(poly=2.1, seed=37, height=2.06, morphs={**macro('male', -0.5, -0.9, height=0.8), **snarl(1.2), **gaunt(1.4), 'arms/measure-lowerarm-length-incr': 1.3, 'arms/measure-upperarm-length-incr': 0.9, 'neck/neck-scale-vert-incr': 1.6, **long_fingers(0.8)}, skin=(0.5, 0.55, 0.42), hair=None,
                   shirt=dict(sleeve=0.3, hem=0.04), rot=rotten(hue=(.80, 1.0, .56), green=.75, blisters=.62, sz=.62), open=OPEN['tether'], wounds=8, slashes=6, rag=.12, budget=dict(body=4600), lumps=[('body', 9, 0.025, 0.05, back), ('shirt', 12, 0.03, 0.065, back)], lump_col=(0.56, 0.58, 0.3), eyeglow=(0.95, 0.85, 0.3), gore=0.5),
    'bloater': dict(poly=2.1, seed=43, height=1.86, bulk=1.24, morphs={**macro('male', -0.6, 1.35), **snarl(0.8), 'stomach/stomach-pregnant-incr': 1.5, 'neck/neck-double-incr': 1.6, 'torso/torso-scale-depth-incr': 1.3, 'torso/torso-scale-horiz-incr': 1.3, 'hip/hip-scale-horiz-incr': 0.8, 'head/head-fat-incr': 1.2, **both('cheek/@-cheek-volume-incr', 1.2)},
                    skin=(0.64, 0.58, 0.4), hair=None, shirt=dict(sleeve=0.3, hem=0.2, ease=0.008, grow=0.03), rot=rotten(hue=(.98, .96, .50), green=.7, livid=.75, blisters=.60, blister_col=(.62, .52, .16), sz=.75), open=OPEN['bloater'], wounds=8, slashes=7, rag=.12, lumps=[('body', 14, 0.025, 0.06, belly), ('shirt', 12, 0.03, 0.065, belly)], lump_col=(0.72, 0.6, 0.24), lump_glow=0.12, eyeglow=(0.95, 0.8, 0.3), gore=0.4, budget=dict(body=5600, shirt=1800)),
    'spitter': dict(poly=2.1, seed=47, height=1.87, morphs={**macro('female', -0.4, -0.95), **snarl(1.35), **gaunt(1.5), 'neck/neck-scale-vert-incr': 1.5, 'chin/chin-jaw-drop-incr': 1.4, **long_fingers(0.9)}, skin=(0.5, 0.55, 0.43), hair='long', part=0.066, shirt=dict(sleeve=0.25, hem=0.12), rot=rotten(hue=(.74, 1.0, .48), green=.85, black=.01, blisters=.60, blister_col=(.42, .55, .12), sz=.58), open=OPEN['spitter'], wounds=6, slashes=6, budget=dict(body=4600),
                    glow=(0.5, 1.0, 0.2), eyeglow=(0.6, 1.0, 0.25), iris=(0.6, 1.0, 0.25), paint_skin=acid, bite=False, gore=0.2, rag=0.09),
    'rammer': dict(seed=71, height=1.98, bulk=1.2, poly=2.1, morphs={**macro('male', 1.0, 0.3), **snarl(1.2), **both('arms/@-upperarm-shoulder-muscle-incr', 1.5), **both('arms/@-upperarm-muscle-incr', 1.1), 'torso/torso-vshape-incr': 1.2, 'torso/torso-muscle-dorsi-incr': 1.4, 'neck/neck-scale-horiz-incr': 1.5, 'neck/neck-scale-depth-incr': 1.4, 'neck/neck-scale-vert-decr': 0.8,
                   'chin/chin-width-incr': 1.0, 'chin/chin-prognathism-incr': 0.9, 'head/head-scale-vert-decr': 0.3}, skin=(0.6, 0.45, 0.38), hair=None, shirt=dict(sleeve=0.1, hem=0.05), rot=rotten(hue=(.98, .88, .66), green=.6, livid=.85, sz=.75), open=OPEN['rammer'], wounds=14, veins=1.5, slashes=8, rag=0.14, budget=dict(body=5400), gore=0.7, eyeglow=(1.0, 0.55, 0.2), curl=(0.7, 0.9, 0.6),
                   lump_h=0.2, lumps=[('body', 6, 0.022, 0.04, brow), ('body', 16, 0.03, 0.075, shoulders), ('shirt', 10, 0.03, 0.06, shoulders)], lump_col=(0.5, 0.42, 0.33)),
    'crawler': dict(seed=77, height=1.76, poly=2.1, morphs={**macro('male', -0.3, -0.75), **snarl(0.9), **gaunt(1.4), **long_fingers(1.0)}, skin=(0.52, 0.52, 0.47), hair='short', shirt=dict(sleeve=0.6, hem=0.1), pants=dict(hem=0.12), boots=False, rot=rotten(hue=(.84, .92, .66), green=.7, black=.03, sz=.6), open=OPEN['crawler'], wounds=18, budget=dict(body=5400), slashes=9, rag=0.13, gore=1.0, curl=(0.35, 0.5, 0.4)),
    'brute': dict(poly=2.1, seed=53, height=2.5, bulk=1.42, morphs={**macro('male', 1.0, 0.15), **snarl(1.2), **hulk}, skin=(0.6, 0.48, 0.42), hair=None, shirt=None, pants=dict(hem=0.2), boots=False, rot=rotten(sz=1), open=OPEN['brute'], wounds=14, veins=1.6, rag=0.16, slashes=9, lump_h=0.3, lumps=[('body', 13, 0.022, 0.055, shoulders), ('body', 9, 0.02, 0.05, belly)], lump_col=(0.36, 0.35, 0.2), eyeglow=(1.0, 0.2, 0.12), curl=(0.7, 0.9, 0.6), gore=0.6, budget=dict(body=6200)),
    'weeper': dict(poly=2.1, seed=59, height=1.66, morphs={**macro('female', -0.6, -1.0), **snarl(0.5), **gaunt(1.3), **long_fingers(2.2)}, skin=(0.8, 0.79, 0.82), hair='long', shirt=dict(sleeve=0.5, hem=0.03), dress=True, pants=False, boots=False, rot=rotten(hue=(.86, .95, 1.0), green=.55, dim=.86, livid=.5, black=-.045, veins=.85, vein_col=(.10, .10, .17), blisters=.80, limbs=.17, sz=.56), open=OPEN['weeper'], wounds=2, bite=False, veins=1.2, slashes=1,
                   part=0.036, curl=(0.25, 0.4, 0.35), eyeglow=(1.0, 0.5, 0.35), gore=0.25),
}
for s in SPECS.values(): s['morphs'].pop('measure-none', None)

# ---- the six playable survivors (names match OPERATORS in client/settings.js); hands are left off, the game draws them on the gun
for _s in SPECS.values(): _s['eyeglow'] = (1.0, 0.66, 0.06)             # every infected has the same dull yellow eyes
def stern(k=1.0): return {U + 'eyebrows-left-down': 0.35 * k, U + 'eyebrows-right-down': 0.35 * k}
def survivor(**k): return dict(poly=2.0, wounds=0, bite=False, rag=0.004, slashes=0, veins=0, gore=0, boot=0.15, pants=dict(hem=0.09, grow=0.06), shirt=dict(sleeve=0.97, hem=0.0, grow=0.05), budget=dict(body=3600, shirt=1300, pants=1300, boots=520)) | k
SURVIVORS = {
    'op_viper': survivor(seed=61, height=1.80, morphs={**macro('male', 0.5, -0.1), **stern(1.4)}, skin=(0.78, 0.6, 0.48), hair=None, haircol=(0.1, 0.07, 0.05), iris=(0.3, 0.42, 0.5), mask=True, camo='urban', bootcol=(0.45, 0.5, 0.6),
                         kit=dict(col=(0.13, 0.135, 0.15), web=(0.1, 0.1, 0.115), packh=0.3, headset=True)),
    'op_halo': survivor(seed=62, height=1.82, morphs={**macro('male', 0.6, 0.1, race='african'), **stern()}, skin=(0.5, 0.35, 0.26), hair='short', haircol=(0.06, 0.05, 0.045), iris=(0.16, 0.09, 0.05), stubble=0.45, strap=True, camo='desert', bootcol=(2.3, 2.2, 1.9),
                        kit=dict(col=(0.47, 0.39, 0.27), web=(0.36, 0.3, 0.21), hat='helmet', camo='desert', roll=(0.3, 0.27, 0.2))),
    'op_moss': survivor(seed=63, height=1.78, morphs={**macro('male', 0.2, -0.3, age='old', race='asian'), **stern(0.6)}, skin=(0.62, 0.45, 0.33), hair='short', haircol=(0.3, 0.29, 0.27), iris=(0.14, 0.09, 0.05), stubble=0.6, camo='wood',
                        kit=dict(col=(0.24, 0.23, 0.14), web=(0.17, 0.17, 0.11), hat='boonie', camo='wood', packh=0.42, roll=(0.15, 0.18, 0.1))),
    'op_saffron': survivor(seed=64, height=1.72, morphs={**macro('female', 0.3, -0.25), **stern(0.7)}, skin=(0.82, 0.62, 0.49), hair='short', haircol=(0.42, 0.25, 0.11), iris=(0.26, 0.4, 0.28), cloth=(0.42, 0.36, 0.25), bootcol=(1.8, 1.6, 1.3),
                           kit=dict(col=(0.34, 0.27, 0.17), web=(0.25, 0.2, 0.13), tail=True, hat='cap', hatcol=(0.3, 0.25, 0.16), headset=True, packh=0.32)),
    'op_orchid': survivor(seed=65, height=1.70, morphs={**macro('female', 0.35, -0.2, race='asian'), **stern(0.8)}, skin=(0.76, 0.58, 0.45), hair='short', haircol=(0.09, 0.06, 0.05), iris=(0.17, 0.1, 0.06), camo='multi',
                          kit=dict(col=(0.22, 0.23, 0.18), web=(0.16, 0.17, 0.14), tail=True, hat='beanie', hatcol=(0.13, 0.15, 0.18))),
    'op_slate': survivor(poly=2.7, seed=66, height=1.83, morphs={**macro('male', 0.3, -0.2, race='african'), **stern()}, skin=(0.4, 0.28, 0.21), hair='short', haircol=(0.05, 0.045, 0.045), iris=(0.14, 0.09, 0.05), cloth=(0.085, 0.09, 0.115), boot=0.05, bootcol=(0.3, 0.32, 0.4), pants=dict(hem=0.0, grow=0.04),
                         shirt=dict(sleeve=0.93, hem=-0.05, grow=0.03, ease=0.026), kit=dict(suit=True, shades=True)),
}
