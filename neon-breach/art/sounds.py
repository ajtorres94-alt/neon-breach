"""Sounds and music -> client/sounds/*.mp3 + manifest.json.   python3 art/sounds.py [group ...]
Everything is mixed here from CC0 recordings: SFX = the npm package game-sound-effects (Kenney, OpenGameArt and Freesound CC0 clips), VCSL = the Versilian Community Sample Library (instruments).
Set SND_SFX and SND_VCSL to where they are unpacked. Shots, voices and blows are layered, pitched, saturated and given a tail; loops are rendered on a circle so they have no seam."""
import glob, json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, resample_poly, fftconvolve
SR = 44100; SFX = os.environ.get('SND_SFX', '/home/claude/snd/dl/game-sound-effects-0.2.6/package/public/sounds'); VC = os.environ.get('SND_VCSL', '/home/claude/snd/VCSL'); OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'sounds')
rng = np.random.default_rng(7); cache = {}; MAN = {}
MOST = {'melee': .55, 'throw': .5, 'heal': 2., 'gun:launcher': 2.2, 'radio': 2.4, 'bile': 1.6, 'rasp': 2.6, 'groan': 3.2, 'die': 4., 'crawler': 2.4, 'sdie': 2.4} | {k + '_idle': 2.4 for k in ('lurker', 'tether', 'bloater', 'spitter', 'rammer', 'crawler', 'vanguard', 'spider', 'brute')} | {k + '_atk': 2.0 for k in ('lurker', 'tether', 'bloater', 'spitter', 'rammer', 'crawler', 'vanguard', 'spider', 'brute')}      # longest take, seconds
def load(name):
    if name in cache: return cache[name].copy()
    p = name if name.startswith('/') else next(iter(glob.glob(f'{SFX}/*/{name}.mp3')), None); assert p, name
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float); a = np.abs(x); m = a.max() or 1
    i = np.argmax(a > m * .012); x = x[max(0, i - 60):] / m; cache[name] = x; return x.copy()
def pitch(x, r): return np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x)
def filt(x, kind, f, n=2): return sosfilt(butter(n, np.clip(np.array(f) / (SR / 2), 1e-4, .98), kind, output='sos'), x)
lp = lambda x, f, n=2: filt(x, 'lowpass', f, n); hp = lambda x, f, n=2: filt(x, 'highpass', f, n); bp = lambda x, a, b, n=2: filt(x, 'bandpass', [a, b], n)
sat = lambda x, k: np.tanh(x * k) / np.tanh(k); norm = lambda x, p=1.: x / (np.abs(x).max() or 1) * p; sec = lambda t: int(t * SR)
def cut(x, t, fade=.04): n = min(len(x), sec(t)); y = x[:n].copy(); f = min(n, sec(fade)); y[n - f:] *= np.linspace(1, 0, f) ** 1.5; return y
def dec(x, t): return x * np.exp(-np.arange(len(x)) / SR / t)
def rise(x, t): n = min(len(x), sec(t)); y = x.copy(); y[:n] *= np.linspace(0, 1, n) ** 1.5; return y
def mix(*L):
    """(sound, gain, start)..."""
    n = max(len(x) + sec(t) for x, g, t in L); y = np.zeros(n)
    for x, g, t in L: y[sec(t):sec(t) + len(x)] += x * g
    return y
def noise(t): return rng.normal(size=sec(t)) * .35
def sub(f0, f1, t, d): n = sec(t); f = f1 + (f0 - f1) * np.exp(-np.arange(n) / SR / d); return np.sin(np.cumsum(f) / SR * 2 * np.pi) * np.exp(-np.arange(n) / SR / (t * .28))
def room(t, bright=4000, pre=(), seed=0):
    r = np.random.default_rng(seed); n = sec(t); y = r.normal(size=n) * np.exp(-6.9 * np.arange(n) / n) * .06; y = lp(y, bright, 1); y = y * .5 + lp(y, bright * .3, 1) * 1.2
    for d, g in pre: y[sec(d):sec(d) + 90] += g * np.hanning(90) * .22
    return y
def wet(x, ir, w): y = fftconvolve(np.r_[x, np.zeros(len(ir))], ir)[:len(x) + len(ir)]; y = y / (np.abs(y).max() or 1); return mix((x, 1, 0), (y, w, 0))
def write(name, x, br='64k'):
    f = f'{OUT}/{name}.mp3'; y = np.asarray(x, np.float32); ch = 1 if y.ndim == 1 else 2
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-codec:a', 'libmp3lame', '-b:a', br, f], input=y.tobytes(), check=True)
def put(name, takes, peak=.9, br='64k', trim=True):
    """Save the takes of one game sound."""
    L = []; most = MOST.get(name)
    for i, x in enumerate(takes):
        if most: x = cut(x, most, most * .4)
        x = norm(x, peak * .92)
        if trim: a = np.abs(x) > .004; e = len(a) - np.argmax(a[::-1]); x = cut(x, e / SR + .01, .03)
        fn = f"{name.replace(':', '_')}{i + 1 if len(takes) > 1 else ''}"; write(fn, x, br); L.append(fn + '.mp3')
    MAN[name] = L if len(L) > 1 else L[0]

# ---------------------------------------------------------------- weapons
STREET = room(1.5, 5200, ((.055, .8), (.098, .55), (.171, .4), (.262, .26)), 3)
def shot(src, r, body, low, crack, thump, tail, k=2.4, dur=.5, mech=None):
    """A recorded report pitched to size, a hard transient, the push in the chest and the street answering."""
    out = []
    for i in range(3):
        q = r * (1 + (i - 1) * .025); g = cut(pitch(load(src[i % len(src)]), q), dur, dur * .5); g = lp(hp(g, 95), body * 1.25); air = norm(bp(g, 1100, min(body * 1.6, 12000))) ; o = load(src[(i + 1) % len(src)]); o = cut(pitch(o, q * .62), dur * .8, dur * .4)
        n = noise(.09) * np.exp(-np.arange(sec(.09)) / SR / .010); n = norm(hp(n, crack)); mid = noise(.22) * np.exp(-np.arange(sec(.22)) / SR / (.022 + .03 * tail)); mid = norm(bp(mid, low * 6, low * 34)); s = sub(low * 2.4, low, .30, .025)
        dry = sat(mix((g, .75, 0), (air, .75, 0), (lp(hp(o, 90), 1100), .4, 0), (n, .9, 0), (mid, .8, 0), (s, thump * .42, .001)), k); w = wet(dry, STREET, tail)
        L = [(w, 1, 0)]
        if mech: L += [(cut(hp(load(m), 500), .25), v, t) for m, v, t in mech]
        out.append(cut(mix(*L), dur + 1.1, .5))
    return out
def guns():
    A, B, C, D = 'gunshot-1', 'gunshot-2', 'gunshot-3', 'gunshot-4'
    put('gun:pistol', shot([C, D], 1.18, 7500, 78, 2600, .55, .28, 2.2, .34)); put('gun:golden', shot([C, D], .95, 8000, 62, 2400, .8, .4, 2.8, .45))
    put('gun:revolver', shot([D, B], .84, 6800, 58, 2000, .9, .5, 3.2, .55)); put('gun:deagle', shot([B, D], .76, 6200, 50, 1800, 1.05, .55, 3.6, .6))
    put('gun:smg', shot([C, D], 1.42, 8200, 88, 3000, .4, .16, 2.0, .2)); put('gun:mp5', shot([D, C], 1.32, 6200, 82, 2600, .42, .15, 1.9, .2)); put('gun:p90', shot([C, D], 1.62, 9500, 98, 3600, .3, .12, 1.8, .16))
    put('gun:rifle', shot([B, C], .92, 6600, 56, 1800, .85, .42, 3.4, .36)); put('gun:m4', shot([C, B], 1.12, 8600, 66, 2600, .68, .36, 3.0, .3)); put('gun:aug', shot([D, C], 1.02, 7600, 62, 2300, .7, .34, 2.8, .32))
    put('gun:shotgun', shot([B, D], .70, 5400, 46, 1500, 1.15, .5, 3.8, .55)); put('gun:spas', shot([D, B], .64, 5000, 43, 1400, 1.2, .52, 4.0, .6))
    put('gun:mossberg', shot([B, A], .60, 5200, 42, 1500, 1.25, .55, 4.0, .6, [('reload-2', .30, .36)]))
    put('gun:sniper', shot([B, A], .66, 9000, 44, 2200, 1.2, .8, 4.0, .75, [('reload-1', .22, .55)]))
    put('gun:launcher', [mix((norm(lp(pitch(load('thrusterFire_001'), .8), 5000)), .8, 0), (sub(130, 38, .5, .05), .9, 0), (cut(load('whoosh-3'), 1.), .5, .02))])
    for n, L in dict(magout=[('metalClick', 1., .9), ('cloth2', .35, 1.2)], magin=[('metalLatch', 1., .85), ('impactPlate_light_001', .5, .8)], rack=[('reload-1', 1., 1.05), ('metalClick', .5, 1.2)], cyl=[('metalClick', 1., .8), ('lever-1', .5, 1.2)], loader=[('metalClick', .8, 1.3), ('impactMetal_light_002', .3, 1.1)],
                      cylclose=[('metalLatch', 1., 1.1)], shell=[('reload-4', .9, 1.), ('impactPlastic', 0, 1)], pump=[('reload-2', 1., .9)], boltup=[('metalClick', .9, .85)], boltback=[('reload-3', 1., .9)], boltfwd=[('reload-4', 1., .85), ('metalLatch', .6, 1.)], bolt=[('reload-3', 1., 1.05)], rocketin=[('impactMetal_medium_001', .6, .7), ('metalLatch', .8, .7)], rocketlock=[('unlock-2', 1., .9)], empty=[('metalClick', 1., 1.35)]).items():
        put(n, [mix(*[(cut(hp(pitch(load(s), r), 120), .9), g, 0) for s, g, r in L if g])], .75)
    put('eject', [mix(*[(cut(pitch(load(f'casing-{k % 3 + 1}'), 1 + k * .06), .7), .7, k * .05) for k in range(5)])], .5)
    put('brass', [cut(pitch(load(f'casing-{k}'), r), .8) for k in (1, 2, 3) for r in (1., 1.18)], .5); put('weapon', [mix((cut(load('metalLatch'), .5), .8, 0), (cut(load('cloth3'), .4), .5, 0), (cut(load('reload-3'), .3), .6, .11))], .7)
    # explosion: crack, fireball, the ground, then rubble coming down
    put('boom', [wet(sat(mix((lp(pitch(load(f'explosionCrunch_00{k}'), .55), 6000), 1, 0), (pitch(load(f'lowFrequency_explosion_00{k % 2}'), .7), 1, 0), (sub(95, 26, 1.1, .09), 1.2, 0), (lp(cut(pitch(load('gunshot-1'), .45), 1.6), 3000), .8, 0), (cut(lp(pitch(load('thunder-1'), .8), 1500), 3.2, 1.6), .5, .12), *[(cut(hp(load(f'impactMining_00{j}'), 300), .5), .10 + .1 * rng.random(), .45 + rng.random() * 1.3) for j in range(5)]), 2.6), STREET, .35) for k in (0, 2, 3)], .97, '80k')

# ---------------------------------------------------------------- the infected
GR = room(1.1, 2200, ((.04, .4), (.09, .25)), 5)
def vox(L, k=1.6, w=.2, top=6500):
    return wet(sat(lp(mix(*[(norm(pitch(load(s), r)), g, t) for s, r, g, t in L]), top), k), GR, w)
def infected():
    Zs = [f'zombie-{k}' for k in range(1, 6)]; Rs = [f'roar-{k}' for k in range(1, 6)]
    put('groan', [vox([('zombie-1', .82, 1, 0), ('breath-3', .7, .25, 0)]), vox([('zombie-2', .74, 1, 0)]), vox([('zombie-1', .66, 1, 0), ('snore-2', .8, .3, .1)]), vox([('zombie-2', .92, 1, 0), ('breath-1', .6, .5, 1.1)]), vox([('zombie-3', .58, 1, 0), ('zombie-4', .6, .7, .7)]), vox([('zombie-1', .97, 1, 0)])], .8)
    put('snarl', [vox([(z, r, 1, 0), (q, p, .55, .03)], 2.6, .22) for z, r, q, p in [('zombie-3', .95, 'roar-1', 1.25), ('zombie-4', .9, 'roar-2', 1.3), ('zombie-5', .8, 'roar-3', 1.2), ('zombie-3', 1.15, 'roar-4', 1.35), ('zombie-4', 1.12, 'roar-5', 1.25), ('zombie-2', 1.25, 'roar-1', 1.5)]], .85)
    put('zdie', [mix((vox([(z, r, 1, 0)], 2.2, .2), .8, 0), (cut(load(f'squish-{i % 5 + 1}'), .5), .6, .02), (cut(load(f'impactPunch_medium_00{i}'), .3), .5, 0), (cut(load(f'impactSoft_heavy_00{i}'), .5), .7, .42)) for i, (z, r) in enumerate([('zombie-5', .9), ('zombie-4', .75), ('zombie-3', .8), ('zombie-5', 1.1)])], .8)
    put('sdie', [mix((vox([('roar-2', .8, 1, 0), ('scream-1', .62, .4, .05)], 2.2, .35), 1, 0), (load('squish-3'), .5, .1)), mix((vox([('roar-4', .75, 1, 0), ('zombie-1', 1.1, .5, .2)], 2.2, .35), 1, 0), (load('squish-5'), .5, .1))], .85)
    # warnings: each special has its own voice
    put('lurker', [vox([('scream-1', 1.28, 1, 0), ('hiss-1', 1.1, .35, .05)], 2.4, .45, 9000), vox([('scream-1', 1.12, 1, 0), ('roar-3', 1.7, .4, .1)], 2.4, .45, 9000)], .8)
    put('tether', [vox([('zombie-5', .62, 1, 0), ('burp-1', .8, .5, .1), ('zombie-5', .55, .9, .62), ('squish-2', .7, .4, .7)], 2, .35)], .8)
    put('bloater', [vox([('burp-2', .62, 1, 0), ('bubbles-2', .7, .5, 0), ('zombie-2', .55, .4, .1)], 1.8, .25, 4200), vox([('burp-3', .58, 1, 0), ('bubbles-4', .6, .5, .1), ('zombie-1', .5, .4, .1)], 1.8, .25, 4200)], .8)
    put('spitter', [vox([('hiss-2', .8, .8, 0), ('spray-1', .7, .4, .1), ('zombie-4', 1.5, .5, 0)], 2, .3, 9500)], .75)
    put('rammer', [mix((vox([('roar-5', .62, 1, 0), ('roar-1', .55, .8, .08)], 3, .4), 1, 0), *[(cut(load(f'ground_slam-{j % 5 + 1}'), .3), .5, .5 + j * .16) for j in range(5)])], .95)
    put('crawler', [vox([('roar-3', .85, 1, 0), ('snore-1', 1.3, .5, 0), ('squish-1', .8, .5, .1)], 2.6, .25)], .85); put('rasp', [vox([('snore-3', .62, 1, 0), ('breath-3', .55, .5, 0)], 1.4, .2, 3600), vox([('snore-2', .55, 1, 0)], 1.4, .2, 3600)], .5)
    # the Vanguard: a chest like a barrel, and bone knocking on bone
    knock = lambda k: mix((pitch(load(f'impactPlank_medium_00{k}'), .55), 1, 0), (pitch(load(f'impactWood_heavy_00{k}'), .5), .9, .004), (sub(95, 50, .16, .03), .6, 0))
    put('vanguard', [mix((vox([('roar-2', .55, 1, 0), ('roar-4', .5, .8, .12)], 2.4, .4, 3600), 1, 0), (knock(1), .7, .75), (knock(3), .8, 1.02)), mix((knock(2), .8, 0), (knock(0), .9, .24), (vox([('roar-5', .6, 1, 0)], 2.4, .4, 3400), .9, .35))], .92)
    put('bash', [mix((vox([('roar-1', .7, 1, 0)], 2.6, .3, 4200), .7, 0), (cut(pitch(load('whoosh-1'), .7), .4), .6, 0), (knock(k), 1, .10), (pitch(load(f'impactPunch_heavy_00{k}'), .6), 1, .10), (sub(88, 32, .4, .05), .9, .10)) for k in (1, 3)], .97)
    # her crying: short breaths caught on a falling voice
    def sob(seed):
        r = np.random.default_rng(seed); L = []; t = 0
        for k in range(4):
            d = r.uniform(.28, .5); n = sec(d); f = r.uniform(430, 520) * (1 - .24 * np.linspace(0, 1, n) ** .7) * (1 + .018 * np.sin(np.arange(n) / SR * 2 * np.pi * 6.2)); ph = np.cumsum(f) / SR * 2 * np.pi; v = sum(np.sin(ph * h) * a for h, a in ((1, 1), (2, .5), (3, .32), (4, .12), (5, .08))); v = bp(v + noise(d) * .25, 350, 3200) * np.hanning(n) ** .6; L.append((norm(v), r.uniform(.6, 1), t)); g = cut(hp(pitch(load(f'gasp-{k % 3 + 1}'), 1.25), 500), .3); L.append((norm(g), .22, t + d)); t += d + r.uniform(.12, .3)
        return wet(mix(*L), room(2.6, 3800, (), 11), .5)
    put('sob', [sob(1), sob(2), sob(3)], .6); put('weeperrage', [vox([('scream-1', 1.0, 1, 0), ('scream-1', .74, .8, .06), ('roar-4', 1.1, .6, .1)], 3.2, .5, 10000)], .97)
    put('brute', [mix((vox([('roar-1', .46, 1, 0), ('roar-5', .42, .9, .1), ('thunder-1', .7, .3, 0)], 3.4, .5, 3800), 1, 0), (sub(60, 27, 1.6, .3), .7, 0))], .98)
    put('squeak', [mix(*[(cut(pitch(load(f'plastic-{k + 1}'), 1.7), .2), .0, 0) for k in range(1)], *[(norm(np.sin(np.cumsum(np.linspace(750 + 130 * (k % 2), 1350, sec(.09))) / SR * 2 * np.pi) * np.hanning(sec(.09)) + .3 * np.sin(np.cumsum(np.linspace(1500, 2700, sec(.09))) / SR * 2 * np.pi) * np.hanning(sec(.09))), .9, k * .27) for k in range(3)])], .5)
    # the crowd: dozens of voices at different distances
    def crowd(t, n, seed, loud=1., circ=False):
        r = np.random.default_rng(seed); N = sec(t); y = np.zeros(N * (1 if circ else 1) + sec(3)); src = Zs + Rs + ['scream-1', 'gasp-2']
        for k in range(n):
            s = src[r.integers(len(src))]; q = r.uniform(.6, 1.35); d = r.uniform(0, 1) ** .7; x = lp(norm(pitch(load(s), q)), 5200 - 4200 * d); x = cut(x, 2.5); at = int(r.uniform(0, 1) * N); g = (1.1 - .8 * d) * loud * (.5 if s == 'scream-1' else 1); e = min(len(y), at + len(x)); y[at:e] += x[:e - at] * g
        y[:len(y) - N] += y[N:] if circ else 0; y = y[:N] if circ else y; return y
    put('horde', [wet(sat(crowd(2.6, 34, s) * .4, 2.), room(2.2, 1800, (), 21), .6) for s in (1, 2)], .9); put('hordebig', [mix((wet(sat(rise(crowd(4.2, 90, s), .5) * .3, 2.4), room(3, 1500, (), 22), .7), 1, 0), (sub(52, 34, 3.5, 1.), .35, 0)) for s in (3, 4)], .97, '80k')
    loop('hordeloop', circ_verb(sat(crowd(9, 170, 5, circ=True) * .22, 1.8), room(1.8, 1700, (), 23), .5), .8)
    r = np.random.default_rng(9); N = sec(6); y = np.zeros(N)
    for k in range(330): x = cut(lp(pitch(load(f'footstep_concrete_00{r.integers(5)}'), r.uniform(.75, 1.1)), r.uniform(700, 3800)), .16); at = r.integers(N); i = (at + np.arange(len(x))) % N; y[i] += x * r.uniform(.15, 1)
    loop('feetloop', circ_verb(y, room(.7, 1500, (), 24), .3), .7)
def voices():
    """Two sounds for every special and boss, and no two kinds alike: <kind>_idle while it waits and moves about, <kind>_atk the moment it strikes."""
    knock = lambda k: mix((pitch(load(f'impactPlank_medium_00{k}'), .55), 1, 0), (pitch(load(f'impactWood_heavy_00{k}'), .5), .9, .004), (sub(95, 50, .16, .03), .6, 0)); P = lambda n, r, t=9, f=.05: cut(pitch(load(n), r), t, f)
    slam = lambda k: cut(load(f'ground_slam-{k % 5 + 1}'), .5, .2); skitter = lambda seed, n, t, r0=1.5: (lambda r: mix(*[(cut(hp(pitch(load(f'impactWood_light_00{r.integers(5)}'), r0 * r.uniform(.8, 1.35)), 700), .07), r.uniform(.4, 1), i * t / n + r.uniform(0, .02)) for i in range(n)]))(np.random.default_rng(seed))
    gulps = lambda seed, n, dt, r0: (lambda r: mix(*[(cut(pitch(load(f'bubbles-{r.integers(5) + 1}'), r0 * r.uniform(.8, 1.25)), .5, .2), r.uniform(.5, 1), i * dt) for i in range(n)]))(np.random.default_rng(seed))
    A = lambda n, i, a: (put(n + '_idle', i, .72), put(n + '_atk', a, .95))
    # Lurker: nails on the ground and a thin whistle of breath; then the shriek of the leap
    creep = lambda k: mix(*[(cut(pitch(load(f'scratch_00{(k + i) % 5 + 1}'), 1.25 + .1 * i), .16, .1), .55 + .15 * (i & 1), .05 + i * .26) for i in range(4)])
    A('lurker', [mix((creep(1), .8, 0), (vox([('breath-1', 1.5, .8, 0), ('hiss-3', 1.5, .3, .3)], 1.6, .3, 9000), .9, .5)), mix((creep(3), .8, 0), (vox([('laugh-1', .82, .8, 0)], 1.8, .4, 5200), .55, .55))], [vox([('scream-1', 1.34, 1, 0), ('hiss-1', 1.1, .35, .05), ('roar-3', 1.8, .4, .1)], 2.6, .45, 9500), vox([('scream-1', 1.16, 1, 0), ('cat-2', .8, .6, .05)], 2.6, .45, 9500)])
    # Tether: a smoker's cough from the bottom of a well; then the tongue: a slap of wet rope and a choking gulp
    A('tether', [vox([('zombie-5', .62, 1, 0), ('burp-1', .8, .5, .1), ('zombie-5', .55, .9, .62), ('zombie-5', .58, .7, 1.05)], 2, .35), vox([('snore-1', .6, .8, 0), ('zombie-5', .52, 1, .7), ('zombie-5', .57, .8, 1.1)], 2, .35)], [mix((P('whoosh-2', 1.3, .5), .9, 0), (P('squish-4', .8, .6), 1, .16), (vox([('zombie-4', .7, 1, 0), ('burp-2', .9, .6, .1)], 2.6, .3), .9, .10)), mix((P('whoosh-4', 1.2, .5), .9, 0), (P('squish-2', .75, .6), 1, .16), (vox([('roar-2', 1.0, .8, 0), ('burp-4', .8, .7, .15)], 2.6, .3), .9, .10))])
    # Bloater: a stomach talking to itself; then the heave
    A('bloater', [mix((gulps(1, 6, .22, .55), .9, 0), (vox([('burp-2', .5, .8, 0)], 1.6, .2, 2600), .8, .5)), mix((gulps(2, 7, .2, .5), .9, 0), (vox([('burp-3', .46, .8, 0)], 1.6, .2, 2600), .8, .7))], [mix((vox([('burp-4', .62, 1, 0), ('roar-5', .8, .7, .05)], 2.8, .3, 5200), 1, 0), (P('spray-1', .5, 1.1, .4), .9, .25), (P('slime_000', .6, .8), .7, .2)), mix((vox([('burp-1', .56, 1, 0), ('roar-3', .75, .7, .05)], 2.8, .3, 5200), 1, 0), (P('spray-1', .45, 1.1, .4), .9, .25), (P('slime_001', .6, .8), .7, .2))])
    # Spitter: a kettle that never quite boils; then hawk and spit
    A('spitter', [vox([('hiss-4', .7, .8, 0), ('bubbles-5', 1.8, .5, .1), ('breath-2', 1.2, .4, .4)], 1.6, .25, 9500), vox([('hiss-2', .62, .8, 0), ('bubbles-3', 1.7, .5, .2)], 1.6, .25, 9500)], [mix((vox([('zombie-4', 1.6, .9, 0), ('snore-3', 1.7, .7, 0)], 2.6, .3, 9000), 1, 0), (P('spray-1', 1.0, .5, .2), .9, .42), (P('squish-1', 1.3, .4), .8, .42), (P('hiss-1', 1.0, .9, .4), .5, .45)), mix((vox([('zombie-3', 1.7, .9, 0), ('snore-2', 1.7, .7, 0)], 2.6, .3, 9000), 1, 0), (P('spray-1', 1.1, .5, .2), .9, .42), (P('squish-3', 1.3, .4), .8, .42))])
    # Rammer: a bull breathing and pawing the ground; then the bellow and the gallop
    snort = lambda r, t: (vox([('breath-3', r, 1, 0), ('horse-1', r * .8, .5, 0)], 2.2, .2, 3400), .9, t)
    A('rammer', [mix(snort(.7, 0), (slam(1), .5, .55), (slam(3), .45, .85), snort(.6, .95)), mix((slam(2), .5, 0), snort(.62, .2), (slam(4), .45, 1.0))], [mix((vox([('roar-5', .62, 1, 0), ('roar-1', .55, .8, .08), ('horse-1', .6, .5, .05)], 3, .4), 1, 0), *[(slam(j), .7, .45 + j * .15) for j in range(6)]), mix((vox([('roar-1', .66, 1, 0), ('roar-5', .56, .8, .08)], 3, .4), 1, 0), *[(slam(j + 2), .7, .45 + j * .15) for j in range(6)])])
    # Crawler: nails and a dragged body on stone; then a bark right at your feet
    drag = lambda k: mix((lp(cut(pitch(load(f'sawing-{k}'), .55), 1.2, .5), 2400), .6, 0), (skitter(k, 7, 1.0, 1.0), .6, .1), (vox([('snore-3', .8, 1, 0)], 1.4, .2, 3200), .5, .5))
    A('crawler', [drag(1), drag(2)], [vox([('dog-2', .62, 1, 0), ('roar-3', .95, .9, .02), ('squish-1', .8, .5, .1)], 3, .25), vox([('dog-4', .6, 1, 0), ('roar-4', 1.0, .9, .02), ('squish-5', .8, .5, .1)], 3, .25)])
    # Vanguard: a chest like a barrel behind two doors of bone; then both of them at once
    A('vanguard', [mix((knock(1), .6, 0), (vox([('zombie-1', .42, 1, 0)], 1.8, .35, 2400), .9, .15), (knock(3), .5, 1.2)), mix((vox([('zombie-2', .42, 1, 0)], 1.8, .35, 2400), .9, 0), (knock(2), .6, .7), (knock(0), .5, .95))], [mix((vox([('roar-2', .62, 1, 0)], 2.8, .3, 4200), .9, 0), (P('whoosh-1', .7, .4), .6, 0), (knock(k), 1, .14), (knock(k + 1), 1, .20), (sub(88, 32, .4, .05), .9, .14)) for k in (1, 3)])
    # Spider: a run of hard little feet and a throat that clicks; then a screech with a rip of silk in it
    clicks = lambda seed: (lambda r: mix(*[(cut(pitch(load(f'click_00{r.integers(5) + 1}'), r.uniform(.5, .75)), .05), r.uniform(.5, 1), t) for t in np.cumsum(r.uniform(.03, .07, 16))]))(np.random.default_rng(seed))
    A('spider', [mix((skitter(11, 22, 1.0), .9, 0), (clicks(3), .8, .55), (vox([('hiss-3', .7, .7, 0)], 1.6, .3, 8000), .45, .5)), mix((clicks(4), .8, 0), (skitter(12, 26, 1.1), .9, .35), (vox([('pig-3', .6, .6, 0)], 1.8, .3, 4200), .5, .6))], [mix((vox([('scream-1', .8, .9, 0), ('pig-5', 1.2, .7, .02), ('hiss-1', .8, .7, .05)], 3.2, .4, 9500), 1, 0), (P('whoosh-5', 1.4, .5), .8, .1), (hp(P('sawing-2', 1.9, .35, .1), 900), .5, .12), (skitter(13, 9, .3), .5, .3)), mix((vox([('scream-1', .7, .9, 0), ('pig-2', 1.1, .7, .02), ('hiss-4', .8, .7, .05)], 3.2, .4, 9500), 1, 0), (P('whoosh-3', 1.4, .5), .8, .1), (hp(P('sawing-1', 1.9, .35, .1), 900), .5, .12))])
    # Brute: something the size of a van breathing; then all of it
    A('brute', [mix((vox([('breath-2', .42, 1, 0), ('snore-1', .42, .8, .2)], 2, .4, 2200), 1, 0), (sub(48, 30, 1.2, .3), .6, .1), (slam(1), .6, 1.0)), mix((slam(3), .6, 0), (vox([('zombie-1', .36, 1, 0)], 2, .4, 2000), 1, .3), (sub(46, 30, 1.2, .3), .6, .3))], [mix((vox([('roar-1', .5, 1, 0), ('roar-5', .46, .9, .06)], 3.6, .4, 4200), 1, 0), (P('whoosh-1', .5, .6), .7, .05), (sub(70, 27, 1., .15), .9, .1)), mix((vox([('roar-4', .5, 1, 0), ('roar-2', .44, .9, .06)], 3.6, .4, 4200), 1, 0), (P('whoosh-2', .5, .6), .7, .05), (sub(70, 27, 1., .15), .9, .1))])
def strikes():
    """What a blow sounds like where it lands. flesh: claws in you; rip: the Lurker tearing at somebody he has pinned; hit_<kind>: how each of them strikes, no two alike; ram, carhit, carwall: the big ones."""
    P = lambda n, r, t=9, f=.05: cut(pitch(load(n), r), t, f); sq = lambda k, r, t=.4: P(f'squish-{k % 5 + 1}', r, t, .12); punch = lambda k, r=1., t=.3: P(f'impactPunch_heavy_00{k % 5}', r, t); soft = lambda k, r=1., t=.3: cut(lp(pitch(load(f'impactSoft_heavy_00{k % 5}'), r), 900), t)
    tear = lambda k, r, t=.3: cut(hp(pitch(load(f'paper-{k % 3 + 1}'), r), 500), t, .08); scrape = lambda k, r, t=.3: cut(pitch(load(f'scratch_00{k % 5 + 1}'), r), t, .08); bone = lambda k, r=.55: mix((P(f'impactPlank_medium_00{k % 5}', r, .3), 1, 0), (P(f'impactWood_heavy_00{k % 5}', r * .9, .3), .8, .004)); wh = lambda k, r, t=.35: P(f'whoosh-{k % 5 + 1}', r, t, .1); M = lambda k, drive, t, *L: cut(sat(mix(*L), drive), t, .15)
    put('flesh', [M(k, 2., .5, (cut(lp(punch(k, .85), 2400), .25), 1, 0), (soft(k + 1), .9, .004), (sq(k, .8), 1., .015), (sq(k + 2, .55, .45), .7, .06), (cut(lp(load('slap-1'), 3600), .1), .7, 0), (sub(110, 48, .2, .03), .5, 0)) for k in range(4)], .85)
    put('rip', [M(k, 2.2, .55, (tear(k, .62 + .06 * k, .34), 1, 0), (tear(k + 1, .45, .4), .8, .05), (sq(k, .7, .42), 1, .03), (sq(k + 3, .95, .3), .7, .14), (scrape(k, .7, .2), .25, 0), (cut(lp(punch(k, .7), 1500), .2), .6, 0)) for k in range(4)], .85)
    A = lambda n, *t: put('hit_' + n, list(t), .9)
    A('lurker', *[M(k, 2., .55, (wh(k, 1.9, .2), .6, 0), (scrape(k, 1.5, .16), .5, .03), (tear(k, .9, .2), .9, .05), (wh(k + 2, 2.1, .2), .5, .13), (tear(k + 1, 1.05, .2), .9, .17), (sq(k, 1.1, .25), .6, .18)) for k in (0, 1)])                       # two quick cuts
    A('tether', *[M(k, 1.8, .7, (wh(k, 1.0, .3), .6, 0), (P('whip-1', r, .5), 1, .06), (sq(k, .9, .3), .6, .15), (cut(lp(load('slap-1'), 4200), .12), .9, .14)) for k, r in ((1, .82), (3, .95))])                                                          # a lash
    A('bloater', *[M(k, 2.2, .9, (cut(lp(pitch(load('impactSoft_heavy_001'), .55), 500), .5), 1.2, 0), (P(f'slime_00{k}', .6, .6, .2), .8, .02), (P(f'bubbles-{k + 1}', .5, .7, .3), .7, .08), (sub(80, 34, .4, .06), 1, 0), (P('splash-4', .6, .5, .2), .35, .05)) for k in (0, 1)])       # a belly full of water
    A('spitter', *[M(k, 2., .6, (P('hiss-3', 1.5, .3, .1), .7, 0), (P(f'chop_food-{k + 1}', 1.3, .2), 1, .07), (sq(k, 1.35, .25), .8, .08), (P('hiss-1', 1.6, .35, .2), .6, .14), (P('frying_sizzle-2', 1.3, .4, .25), .4, .12)) for k in (0, 2)])                          # a snap of teeth and a sizzle
    A('rammer', *[M(k, 2.6, .7, (wh(k, .75, .3), .5, 0), (punch(k, .55, .4), 1.2, .05), (P(f'ground_slam-{k + 1}', .9, .45, .2), .9, .05), (sub(95, 34, .35, .05), 1, .05)) for k in (1, 3)])                                                                  # one arm like a wrecking ball
    A('crawler', *[M(k, 2.4, .7, (P(f'dog-{k}', .8, .3, .1), .7, 0), *[(P(f'chop_food-{(k + j) % 7 + 1}', .75 + .08 * j, .16), 1, .05 + j * .10) for j in range(3)], (sq(k, .9, .35), .9, .08)) for k in (2, 4)])                                                    # gnawing
    A('vanguard', *[M(k, 1.9, .6, (wh(k, .8, .3), .5, 0), (bone(k), 1, .06), (bone(k + 1, .48), 1, .09), (sub(100, 44, .2, .03), .8, .06)) for k in (1, 3)])                                                                                            # two doors of bone slamming
    A('weeper', *[M(k, 2.4, .8, *[(mix((scrape(k + j, 1.9 - .1 * j, .14), .8, 0), (tear(k + j, 1.3, .14), .8, .01)), 1, j * .085) for j in range(5)], (P('scream-1', 1.7, .5, .3), .35, 0)) for k in (0, 2)])                                                     # nails, faster than you can count
    A('spider', *[M(k, 2., .5, *[(mix((cut(hp(pitch(load(f'impactWood_light_00{(k + j) % 5}'), .9), 500), .09), 1, 0), (P(f'chop_food-{(k + j) % 7 + 1}', 1.6, .1), .8, .005), (sq(k + j, 1.6, .2), .6, .01)), 1, j * .12) for j in range(2)], (P('hiss-4', 1.3, .3, .15), .35, .02)) for k in (0, 3)])        # two stings
    A('brute', *[M(k, 3., 1.1, (wh(0, .5, .45), .7, 0), (punch(k, .45, .6), 1.3, .08), (P(f'ground_slam-{k + 1}', .6, .9, .3), 1.1, .08), (sub(80, 25, .8, .1), 1.2, .08), (P('impactMining_001', .5, .4), .4, .10)) for k in (0, 2)])                                         # the street itself
    put('swipe', [M(k, 2., .55, (wh(k, 1.25, .28), .9, 0), (scrape(k, 1.15, .2), .45, .05), (tear(k + 1, .85, .22), .9, .07), (sq(k + 2, .95, .28), .6, .09), (cut(lp(punch(k, .9), 1900), .16), .5, .06)) for k in range(4)], .85)                            # the plain claw swipe they all have
    put('ram', [M(1, 3., 1.3, (wh(0, .55, .5), .8, 0), (punch(2, .5, .5), 1.3, .03), (bone(2, .6), .7, .03), (P('ground_slam-3', .65, .8, .3), 1, .03), (sub(90, 26, .7, .09), 1.2, .03), (wh(3, .7, .6), .7, .12))], .72)
    put('carhit', [M(k, 2.6, 2.2, (P(f'car_crash-{k}', .8, 2.1, .9), 1.1, .02), (P('impactMetal_heavy_001', .4, .9, .3), 1.1, 0), (P('ground_slam-2', .6, .9, .3), .9, 0), (sub(75, 26, .9, .12), 1.1, 0), (P('impactGlass_heavy_002', .8, .9, .3), .6, .05)) for k in (1, 2)], .85)
    put('carwall', [M(k, 2.2, 1.3, (P(f'impactMetal_heavy_00{k}', .45, .9, .3), 1, 0), (P(f'impactPlate_heavy_00{k}', .5, .9, .3), .9, .01), (P(f'impactGlass_medium_00{k}', .9, .6, .2), .5, .03), (P(f'impactMetal_medium_00{k}', .6, .5, .2), .5, .14), (sub(80, 34, .5, .07), .8, 0)) for k in (0, 2)], .92)
# ---------------------------------------------------------------- people in trouble
def screams():
    """A survivor held down: scream (long, at the start), cry (shorter, over and over), choke (the tongue round the throat). _m and _f voices.
    The timbre comes from real throats (a man's laugh, a woman's gasp, both CC0), held open and driven at a scream's pitch: WORLD vocoder, so pip install pyworld for this one."""
    import pyworld as pw
    def throat(names, warp, seed):
        """The mean shape of a voice: voiced frames of the recordings, formants moved by warp, then opened up towards a shouted AH."""
        E = []
        for n in names:
            x = load(n).astype(float); f, t = pw.harvest(x, SR, f0_floor=90, f0_ceil=700); sp = pw.cheaptrick(x, f, t, SR); v = f > 0; w = sp[v]; E += list(np.log(w / w.sum(1, keepdims=True) + 1e-14))
        return np.array(E)
    def voice(frames, warp, F, f0, d, seed, rough=.5, air=.25, open_=1., fry=0.):
        """f0: pitch at evenly spaced moments (0 = the voice breaks off); F: the vowel's formants."""
        r = np.random.default_rng(seed); n = int(d / .005); u = np.linspace(0, 1, n); k = np.interp(u, np.linspace(0, 1, len(f0)), f0); drift = np.cumsum(r.normal(size=n)); drift -= np.linspace(drift[0], drift[-1], n)
        k = k * (1 + .010 * drift / (np.abs(drift).max() + 1e-9) * 3) * (1 + .022 * np.sin(2 * np.pi * 6.1 * u * d + r.uniform(0, 6)) * np.clip(u * 3 - .6, 0, 1)) * (1 + r.normal(size=n) * .012 * (1 + rough)); k[np.interp(u, np.linspace(0, 1, len(f0)), np.array(f0) > 0) < .5] = 0
        m = frames.shape[1]; fr = np.arange(m) * SR / 2 / (m - 1); idx = np.clip(np.cumsum(r.choice([-1, 0, 0, 1], n)) + r.integers(len(frames)), 0, len(frames) - 1); base = np.array([np.interp(fr / warp, fr, frames[i]) for i in idx]); ker = np.hanning(25); ker /= ker.sum()
        base = np.apply_along_axis(lambda c: np.convolve(np.pad(c, 12, mode='edge'), ker, 'valid'), 0, base); base -= base.max(1, keepdims=True); base = np.maximum(base, -9)
        sway = np.interp(u, np.linspace(0, 1, 6), 1 + r.normal(size=6) * .05)[:, None]; shape = np.zeros((n, m)) + 1e-4
        for f, bw, g in F: shape += g / (1 + ((fr[None] - f * sway) / bw) ** 2)
        tilt = -np.log1p((fr / 4200) ** 2.2) - 1.2 * np.exp(-(fr / 420) ** 2); env = np.exp(base * .38 + 2 * np.log(shape) * .8 * open_ + tilt); env /= env.sum(1, keepdims=True)
        vol = np.interp(u, [0, .04, .2, .75, 1], [0, .8, 1, .85, 0]) * (1 + .10 * np.interp(u, np.linspace(0, 1, 14), r.normal(size=14))); env *= (vol ** 2)[:, None] + 1e-9
        ap = np.clip(air + .55 * (fr / 9000) ** 1.1 + .10 * r.normal(size=(n, 1)), .01, .95)[:, :] * np.ones((n, m)); y = pw.synthesize(k, env.copy(order='C'), ap.copy(order='C'), SR); y = norm(y); t = np.arange(len(y)) / SR
        # a scream is rough: the folds lock into every second or third beat and lose it again
        beat = np.interp(t, np.linspace(0, d, 24), r.uniform(62, 118, 24)); am = np.sin(np.cumsum(beat) / SR * 2 * np.pi); on = np.clip(np.interp(t, np.linspace(0, d, 12), r.uniform(-.2, 1.1, 12)), 0, 1); y = y * (1 - rough * .5 * on * (1 + am) * .9)
        if fry: y *= np.clip(.25 + np.abs(np.sin(np.cumsum(np.interp(t, np.linspace(0, d, 9), r.uniform(13, 34, 9))) / SR * np.pi)) ** .5, 0, 1) ** (1 + fry)
        return sat(norm(y), 1.6 + rough * 1.6)
    AHm = [(820, 150, 1), (1250, 170, .8), (2600, 260, .55), (3350, 320, .42), (4300, 500, .2)]; AHf = [(1020, 170, 1), (1620, 200, .75), (3050, 300, .6), (3950, 380, .4), (5000, 600, .2)]
    UHm = [(560, 130, 1), (1050, 160, .6), (2350, 280, .22)]; UHf = [(680, 140, 1), (1300, 180, .6), (2800, 300, .25)]; GR = room(.9, 3600, (), 31)
    for g, src, warp, AH, UH, p in (('m', ['laugh-2', 'laugh-1'], 1.0, AHm, UHm, 1.), ('f', ['gasp-2', 'gasp-3'], 1.06, AHf, UHf, 1.72)):
        T = throat(src, warp, 0); V = lambda *a, **k: voice(T, warp, *a, **k); P = lambda *q: [v * p for v in q]; G = lambda n, r, t=.5: cut(pitch(load(n), r * (1.12 if g == 'f' else .84)), t, .1); W = lambda *L: wet(lp(mix(*L), 9000), GR, .16)
        put('scream_' + g, [W((V(AH, P(260, 390, 430, 425, 400, 350, 250), 1.45, 1, rough=.55), 1, 0)), W((V(AH, P(300, 440, 415, 450, 430, 300), 1.2, 2, rough=.7), 1, 0), (G('gasp-1', 1.05), .5, 1.22)), W((V(AH, P(240, 330, 400, 460, 455, 440, 380, 230), 1.7, 3, rough=.6), 1, 0)), W((V(AH, P(330, 410, 380, 300), .5, 4, rough=.5), .9, 0), (V(AH, P(300, 450, 440, 410, 270), 1.05, 5, rough=.75), 1, .58))], .9)
        put('cry_' + g, [W((V(AH, P(270, 350, 330, 220), .48, 11, rough=.45), 1, 0), (G('gasp-1', 1.), .55, .52)), W((V(AH, P(300, 380, 300), .36, 12, rough=.5), 1, 0), (V(AH, P(260, 340, 310, 210), .5, 13, rough=.6), .95, .44)), W((V(UH, P(180, 230, 250, 200), .5, 14, rough=.7, air=.35), .9, 0), (V(AH, P(290, 400, 380, 260), .6, 15, rough=.6), 1, .5)), W((V(AH, P(330, 390, 410, 360, 240), .8, 16, rough=.65), 1, 0), (G('gasp-1', .92), .5, .84)), W(*[(V(AH, P(280 + 22 * j, 360 + 18 * j, 260), .26, 17 + j, rough=.5), .85 + .07 * j, j * .31) for j in range(3)])], .88)
        put('choke_' + g, [W((V(UH, P(230, 260, 240, 210), .7, 21, rough=.8, air=.55, fry=1.2), 1, 0), (G('gasp-1', .8), .6, .72), (cut(pitch(load('bubbles-2'), .8), .4, .2), .25, .2)), W((V(UH, P(250, 0, 260, 250, 0, 220), .9, 22, rough=.8, air=.6, fry=1.5), 1, 0), (cut(pitch(load('burp-1'), 1.1), .35, .15), .22, .5)), W((G('gasp-1', .7), .7, 0), (V(UH, P(210, 250, 270, 230, 190), .8, 24, rough=.9, air=.55, fry=1.), 1, .34))], .85)
    put('pinalert', [mix((sat(sub(210, 70, .3, .05), 2), .8, 0), (cut(lp(pitch(load('impactMetal_heavy_001'), .8), 2600), .4, .25), .8, 0), (sat(sub(210, 70, .3, .05), 2), .8, .17), (cut(lp(pitch(load('impactMetal_heavy_001'), .95), 3000), .5, .3), .9, .17))], .6)

def circ_verb(x, ir, w): n = len(x); y = np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(np.r_[ir, np.zeros(max(0, n - len(ir)))][:n]), n); return x + norm(y, np.abs(x).max()) * w
LOOPS = {}
def loop(name, x, peak=.8, br='64k', pad=.5):
    """A seamless loop: written with half a second of itself on either side; the player loops the middle, so the encoder's silence never shows."""
    x = norm(x, peak); n = sec(pad); y = np.concatenate([x[-n:], x, x[:n]]); write(name, y, br); MAN[name] = {'f': name + '.mp3', 'loop': [round(pad * .6, 4), round(pad * .6 + len(x) / SR, 4)]}

# ---------------------------------------------------------------- people, blows, things
def foley():
    put('step', [mix((cut(load(f'footstep_concrete_00{k}'), .3), 1, 0), (cut(lp(load(f'impactSoft_medium_00{k}'), 700), .12), .12, 0), (cut(hp(load(f'impactMining_00{k}'), 1500), .12), .16, .01)) for k in range(5)], .6); put('stepin', [cut(load(f'footstep0{k}'), .35) for k in (0, 2, 4, 6, 8)], .5)
    put('land', [mix((load('impactSoft_heavy_001'), 1, 0), (load('footstep_concrete_002'), .7, .02), (load('cloth1'), .4, 0))], .7); put('jump', [cut(load('cloth4'), .35)], .35)
    put('melee', [mix((pitch(load(f'whoosh-{k}'), .95), 1, 0), (cut(load('cloth2'), .3), .35, 0)) for k in (1, 2, 4)], .6); put('throw', [pitch(load('whoosh-1'), 1.15), pitch(load('whoosh-4'), 1.2)], .5)
    put('meleehit', [sat(mix((load(f'impactPunch_heavy_00{k}'), 1, 0), (lp(load(f'impactSoft_heavy_00{k}'), 900), .9, 0), (sub(120, 48, .2, .03), .6, 0)), 2) for k in range(4)], .85)
    # your own hits: flesh giving way under a bullet. No tones: a slap of skin, a dull body underneath, something wet tearing; bone in it for the head
    def flesh(k, r, w=1., bone=0., body=1., t=.55):
        L = [(cut(lp(pitch(load(f'impactPunch_heavy_00{k % 5}'), .78 * r), 2600), .3), 1. * body, 0), (cut(lp(load(f'impactSoft_heavy_00{(k + 2) % 5}'), 750), .3), .9 * body, .004), (sub(105 * r, 44, .26, .03), .75 * body, 0),
             (cut(pitch(load(f'squish-{k % 5 + 1}'), .72 * r), .42), .95 * w, .022), (cut(pitch(load(f'squish-{(k + 3) % 5 + 1}'), .50 * r), .5), .55 * w, .075), (cut(lp(load('slap-1'), 3200), .1), .4, 0)]
        if bone: L += [(cut(hp(pitch(load(f'impactPlank_medium_00{k % 5}'), .92 * r), 350), .10), .85 * bone, 0), (cut(hp(pitch(load(f'chop_food-{k % 7 + 1}'), .8), 500), .12), .8 * bone, .012), (cut(hp(pitch(load(f'impactWood_light_00{(k + 1) % 5}'), .7), 600), .07), .5 * bone, .045)]
        return cut(sat(mix(*L), 1.9), t, .2)
    put('kill', [flesh(k, 1 + .05 * (k - 2)) for k in range(5)], .9); put('killhead', [flesh(k, 1.04 + .05 * (k - 2), 1.15, 1., .9, .6) for k in range(5)], .95)
    put('hit', [flesh(k, 1.45, .5, .25, .3, .17) for k in range(4)], .8); put('headshot', [flesh(k, 1.25, .8, 1.1, .35, .28) for k in range(4)], .85)
    put('punch', [sat(mix((pitch(load('impactPunch_heavy_002'), .6), 1, 0), (pitch(load(f'ground_slam-{k}'), .7), 1, 0), (sub(90, 30, .5, .06), 1, 0)), 2.6) for k in (1, 3)], .97)
    put('claw', [mix((cut(hp(load(f'whoosh-{k % 5 + 1}'), 400), .2), .5, 0), (cut(load(f'impactPunch_medium_00{k}'), .25), .9, .05), (cut(load(f'squish-{k + 1}'), .3), .45, .06), (cut(load('paper-2'), .2), .3, .05)) for k in range(4)], .75)
    put('block', [cut(mix((pitch(load(f'impactPlank_medium_00{k}'), 1.05 + .08 * k), 1, 0), (cut(hp(load(f'impactMining_00{k}'), 900), .1), .6, 0), (cut(pitch(load(f'impactWood_heavy_00{k}'), .8), .12), .6, .004)), .24, .1) for k in range(5)], .7)
    put('exthiss', [cut(mix((pitch(load('impactMetal_heavy_001'), 1.5), .9, 0), (sat(sub(150, 50, .3, .04), 1.5), .7, 0), (rise(hp(noise(2.6), 1800) * np.exp(-np.arange(sec(2.6)) / SR / .75), .02), 1.5, .015), (bp(noise(1.2), 500, 2400) * np.exp(-np.arange(sec(1.2)) / SR / .22), 1.3, .01), (cut(load('hiss-3'), 2), .5, .1)), 2.6, 1.2)], .9)
    put('tableflip', [mix((pitch(load('impactWood_heavy_001'), .62), 1, .16), (pitch(load('impactPlank_medium_002'), .6), .8, .19), (pitch(load('impactWood_heavy_003'), .8), .5, .27), (cut(pitch(load('creak2'), 1.1), .25), .5, 0), (load('impactGlass_heavy_001'), .25, .3), (sub(90, 40, .3, .05), .6, .16))], .85)
    put('tablehit', [mix((pitch(load(f'impactWood_heavy_00{k}'), .72 + .05 * k), 1, 0), (cut(pitch(load(f'impactPlank_medium_00{k}'), .8), .2), .5, .01)) for k in range(4)], .7)
    put('tablebreak', [sat(mix((pitch(load('impactWood_heavy_002'), .6), 1, 0), *[(pitch(load(f'impactPlank_medium_00{k}'), .7 + .12 * k), .8, .03 + .055 * k) for k in range(5)], (pitch(load('impactWood_heavy_004'), .85), .7, .22), (sub(95, 38, .35, .05), .7, 0)), 1.5)], .92)
    put('pop', [mix((sat(mix((pitch(load('lowFrequency_explosion_000'), .95), 1, 0), (pitch(load('explosionCrunch_001'), .7), .45, 0), (sub(100, 34, .4, .04), .9, 0)), 2.4), 1, 0), (pitch(load('squish-1'), .6), .9, .02), (pitch(load('squish-4'), .75), .8, .09), (pitch(load('splash-2'), .75), .7, .05), (load('slime_000'), .5, .15), *[(cut(pitch(load(f'squish-{j % 5 + 1}'), 1.1 + .1 * j), .3), .35, .4 + j * .14) for j in range(6)])], .97)
    put('bile', [mix((pitch(load('splash-4'), .8), 1, 0), (load('slime_001'), .6, .05), (load('squish-2'), .6, .1))], .75); put('acid', [cut(mix((load('frying_sizzle-2'), 1, 0), (hp(load('hiss-3'), 2000), .4, 0)), 2.4, 1.2)], .6)
    put('molotov', [mix((load('impactGlass_heavy_001'), 1, 0), (load('glass_003'), .5, .03), (rise(cut(load('campfire-2'), 3, 1.4), .1), .9, .06), (sub(80, 40, .5, .1), .5, .05), (cut(load('thrusterFire_002'), .9, .6), .5, .05))], .9)
    put('hurt', [mix((load(f'impactPunch_medium_00{k}'), 1, 0), (cut(pitch(load(f'gasp-{k + 1}'), .82), .6), .55, .03)) for k in range(3)], .75); put('dieo', [mix((vox([('gasp-1', .7, 1, 0)], 2, .1), .7, 0), (load('impactSoft_heavy_003'), 1, .35))], .8)
    put('die', [mix((vox([('gasp-3', .6, 1, 0)], 2, .3), .7, 0), (load('impactSoft_heavy_004'), 1, .4), (sub(70, 30, 1.6, .4), .7, 0))], .85); put('downed', [mix((vox([('gasp-2', .72, 1, 0)], 2, .2), .9, 0), (load('impactSoft_heavy_000'), .9, .25), (load('cloth1'), .5, .2))], .85)
    put('thud', [mix((pitch(load(f'impactMetal_heavy_00{k}'), .55), 1, 0), (pitch(load(f'impactPlate_heavy_00{k}'), .6), .8, 0), (sub(75, 40, .35, .05), .8, 0)) for k in range(4)], .95)
    put('door', [mix((pitch(load('creak2'), .75), .6, 0), (cut(load('gate-2'), 1.2), .8, 0), (pitch(load('impactMetal_heavy_003'), .7), .8, .55), (load('metalLatch'), .7, .62))], .85); put('lock', [mix((load('metalLatch'), 1, 0), (pitch(load('unlock-3'), .8), .9, .08), (pitch(load('impactMetal_medium_002'), .8), .4, .12))], .8)
    put('heal', [mix((load('zipper-1'), .8, 0), (load('cloth3'), .9, .25), (load('paper-3'), .7, .5), (load('cloth1'), .8, .8))], .6); put('pills', [mix((load('plastic-2'), .9, 0), *[(cut(load(f'impactPlank_medium_00{j}'), .05), .3, .1 + j * .05) for j in range(4)], (load('drink-2'), .7, .4))], .6)
    put('pickup', [mix((load('cloth2'), 1, 0), (load('metalClick'), .35, .06))], .55); put('radio', [mix((cut(load('electric-1'), .7), .6, 0), (load('computerNoise_002'), .4, .4), (hp(noise(1.2), 1500) * np.exp(-np.arange(sec(1.2)) / SR / .5), .35, 0))], .6)
    put('alarm', [cut(wet(sat(load('siren-1') if len(load('siren-1')) else 0, 1.5), STREET, .5), 13, 3)], .75, '56k'); put('tink', [load('impactMetal_light_001'), load('impactMetal_light_003')], .6)
    h = mix((sub(62, 38, .3, .05), 1, 0), (sub(55, 34, .28, .05), .75, .24)); loop('heartloop', np.r_[h, np.zeros(sec(.95) - len(h))] if len(h) < sec(.95) else h[:sec(.95)], .9)
def ambience():
    def bed(L, t, seed, rt=1.5):
        r = np.random.default_rng(seed); N = sec(t); y = np.zeros(N)
        for s, q, f, g in L:
            x = lp(pitch(load(s), q), f); f_ = sec(1.2)
            if len(x) < f_ * 2.5: x = np.tile(x, 6)
            e = np.ones(len(x)); e[:f_] = np.linspace(0, 1, f_) ** .5; e[-f_:] = np.linspace(1, 0, f_) ** .5; x = x * e; at = 0
            while at < N: i = (at + np.arange(len(x))) % N; np.add.at(y, i, x * g); at += len(x) - f_
        return y
    loop('amb_blackout', bed([('wind-4', .62, 1400, 1), ('wind-1', .45, 700, .8), ('traffic-3', .5, 260, .25)], 24, 1), .7, '56k'); loop('amb_underpass', bed([('wind-2', .35, 420, 1), ('fridge-2', .6, 500, .35), ('generator-1', .5, 220, .4)], 20, 2) + .0, .7, '56k'); loop('amb_harbor', bed([('ocean_wave-2', .7, 1600, .9), ('ocean_wave-4', .6, 1100, .8), ('wind-4', .55, 900, .6)], 24, 3), .7, '56k')
    # sirens a few streets off: three cars, each with its own habit (a long wail, a yelp, a two-tone), swelling and turning corners; and the helicopter
    def siren():
        t = 52; N = sec(t); y = np.zeros(N); r = np.random.default_rng(71); x_ = np.arange(N) / SR
        def car(at, dur, kind, base, g):
            n = sec(dur); q = np.arange(n) / SR; k = {'wail': .5 - .5 * np.cos(2 * np.pi * q / 4.7), 'yelp': 1 - ((q * 3.1) % 1), 'hilo': (np.floor(q / .62) % 2).astype(float)}[kind]; f = base * (1 + (.95 if kind != 'hilo' else .33) * k) * (1.035 - .07 * sst_(q / dur)); ph = np.cumsum(f) / SR * 2 * np.pi
            s = sum(np.sin(ph * h) * a for h, a in ((1, 1), (2, .5), (3, .42), (4, .2), (5, .16))); e = np.sin(np.pi * np.clip(q / dur, 0, 1)) ** 1.3 * (.62 + .38 * np.interp(q, np.linspace(0, dur, 14), r.uniform(0, 1, 14))); i = (sec(at) + np.arange(n)) % N; np.add.at(y, i, s * e * g)
        sst_ = lambda v: v * v * (3 - 2 * v)
        car(0, 24, 'wail', 640, 1.); car(15, 15, 'yelp', 690, .55); car(24, 22, 'wail', 610, .8); car(33, 13, 'hilo', 720, .5); car(41, 21, 'wail', 655, .9); car(4, 14, 'yelp', 650, .35)
        z = lp(bp(y, 420, 2300), 1500); return circ_verb(z * .35, room(3.2, 1500, ((.18, .7), (.37, .5), (.61, .35)), 72), 1.15)
    loop('sirenloop', siren(), .7, '72k')
    h = load('helicopter-1'); h = lp(hp(h, 32), 5200); n_ = min(len(h), sec(9)); h = h[:n_]; f_ = sec(.6); e = h[-f_:] * np.linspace(1, 0, f_) ** .5; h = h[:-f_].copy(); h[:f_] = h[:f_] * np.linspace(0, 1, f_) ** .5 + e; loop('heliloop', sat(h + .35 * norm(lp(h, 160)), 1.4), .85, '80k')
    FAR = room(4.5, 900, ((.21, .5), (.44, .3)), 31); far = lambda s, r, f=900, t=3: cut(wet(cut(lp(pitch(load(s), r), f), t), FAR, 1.1), t + 3.5, 2)
    put('far', [far('clang-2', .5), far('dog-3', .8, 1100), far('scream-1', .8, 900), far('gunshot-2', .6, 600), far('impactMetal_heavy_001', .4), far('creak3', .45, 1200), far('wolf_howl-1', .85, 1000, 5), far('roar-2', .6, 700), far('car_crash-1', .7, 700, 4), far('crow-1', .8, 1200)], .75)
    put('farin', [far('clang-3', .45, 1300), far('chain-2', .6, 1800), far('impactMetal_heavy_004', .35, 1000), far('roar-5', .55, 800), far('creak1', .4, 1500), far('ground_slam-2', .5, 700), far('zombie-1', .6, 900), far('drip-2', .9, 5000), far('drip-4', .8, 5000)], .7)
    put('drip', [wet(cut(load(f'drip-{k}'), .5), room(3, 5000, (), 33), .7) for k in (1, 2, 3)], .5); loop('fireloop', bed([('campfire-1', .9, 5000, 1), ('campfire-3', .75, 3000, .6)], 9, 4), .7, '56k')

# ---------------------------------------------------------------- the score: four layers that fade in and out over one another (client/audio.js), all in D
def inst(path): f = glob.glob(f'{VC}/**/{glob.escape(path)}.wav', recursive=True); assert f, path; return load(f[0])
NOTE = {n: i for i, n in enumerate('C C# D D# E F F# G G# A A# B'.split())}
def midi(s): i = 2 if s[1] == '#' else 1; return NOTE[s[:i]] + 12 * (int(s[i:]) + 1)
class Tape:
    """A circular stereo tape: whatever runs past the end comes round to the beginning."""
    def __init__(s, t): s.n = sec(t); s.y = np.zeros((2, s.n)); s.send = np.zeros((2, s.n))
    def put(s, x, t, g=1., pan=0., w=.5):
        i = (sec(t) + np.arange(len(x))) % s.n; l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        for c, a in enumerate((l, r)): np.add.at(s.y[c], i, x * g * a); np.add.at(s.send[c], i, x * g * a * w)
    def done(s, rt=5., bright=3000, wetg=1.):
        out = []
        for c in range(2): ir = room(rt, bright, (), 50 + c); ir = np.r_[ir, np.zeros(max(0, s.n - len(ir)))][:s.n]; v = np.fft.irfft(np.fft.rfft(s.send[c]) * np.fft.rfft(ir), s.n); out.append(s.y[c] + v * wetg)
        return np.stack(out, 1)
def swell(x, a=1.5, r=2.): n, m = min(len(x) // 2, sec(a)), min(len(x) // 2, sec(r)); y = x.copy(); y[:n] *= np.sin(np.linspace(0, np.pi / 2, n)) ** 2; y[-m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2; return y
def tuned(path, root, note): return pitch(inst(path), 2 ** ((midi(note) - midi(root)) / 12))
def long(x, t):
    """Stretch a held note by overlapping copies of its middle."""
    a, b = int(len(x) * .22), int(len(x) * .72); m = x[a:b]; f = len(m) // 3; e = np.ones(len(m)); e[:f] = np.linspace(0, 1, f) ** .5; e[-f:] = np.linspace(1, 0, f) ** .5; N = sec(t); y = np.zeros(N + len(m)); at = 0
    while at < N: y[at:at + len(m)] += m * e; at += len(m) - f
    return y[:N]
def music():
    r = np.random.default_rng(12); PED = lambda n: tuned('NT5_PedalQuiet_C1_rr1', 'C1', n); VIB = lambda n: tuned('Vibes_bowed_D4_rr1_Main', 'D4', n) if midi(n) > 55 else tuned('Vibes_bowed_A2_rr1_Main', 'A2', n); GLS = lambda n: tuned('glass1_D#4_Slow_1_Main', 'D#4', n); PSA = lambda n: tuned('BowedPsaltery_D4_Main_LongBow_rr1', 'D4', n); PNO = lambda n: tuned('GPiano_sus_C1_v2_rr1_Player', 'C1', n) if midi(n) < 34 else tuned('GPiano_sus_D3_v2_rr1_Player', 'D3', n) if midi(n) < 60 else tuned('GPiano_sus_C5_v2_rr1_Player', 'C5', n)
    # 1. dread: always there. A drone that beats against itself, bowed metal, a piano note nobody answers
    T = Tape(80); dr = lp(long(PED('D1'), 40), 420); T.put(swell(dr, 6, 6), 0, .50, 0, .3); T.put(swell(lp(long(PED('D#1'), 26), 380), 7, 7), 38, .34, .2, .3); T.put(swell(lp(long(PED('D1'), 24), 420), 6, 6), 62, .46, -.1, .3)
    dg = lp(pitch(inst('Didgeridoo1_Sus2_Main'), .5), 700); [T.put(swell(cut(dg, 14), 4, 5), t, .22, p, .7) for t, p in ((8, -.5), (44, .5))]
    for t, n, g, p in ((3, 'A3', .12, -.6), (14, 'A#3', .11, .5), (25, 'D4', .12, -.2), (33, 'D#4', .10, .6), (47, 'A3', .12, .4), (56, 'G#3', .12, -.6), (67, 'C#4', .11, .1)): T.put(swell(cut(VIB(n), 9), 2.5, 4), t, g, p, 1.4)
    for t, n, p in ((10, 'A5', .7), (30, 'D#6', -.7), (52, 'A5', -.4), (70, 'E6', .5)): T.put(swell(cut(GLS(n), 9), 3, 4), t, .035, p, 2)
    for t, n, g, p in ((6, 'D3', .16, .1), (7.4, 'D#3', .10, .2), (22, 'A2', .16, -.2), (41, 'D3', .15, .1), (42.4, 'C#3', .10, .2), (59, 'F3', .13, -.1), (61.2, 'E3', .11, 0), (74, 'D2', .16, 0)): T.put(cut(PNO(n), 7, 4), t, g, p, 1.6)
    for t, s, q, g in ((18, 'susCymb1_scrape_1', .5, .10), (50, 'gong_scrape_mf', .6, .13), (64, 'susCymb1_bow_13', .6, .08), (36, 'BrakeDrum1_Bowed_rr2_Mid', .45, .10)): T.put(cut(pitch(inst(s), q), 9, 3), t, g, r.uniform(-.7, .7), 1.6)
    loop('mus_dread', T.done(6.5, 2600, 1.5), .62, '112k')
    # 2. unease: they have noticed you. Clusters sliding out of tune, a slow heart
    T = Tape(48)
    for t in np.arange(0, 48, 1.5): T.put(lp(pitch(inst('BDrumNew_hit_v3_rr1_Sum'), .72), 260), t, .50, 0, .4); T.put(lp(pitch(inst('BDrumNew_hit_v2_rr2_Sum'), .68), 240), t + .34, .32, 0, .4)
    for t, ns in ((0, ('D3', 'D#3', 'A3')), (12, ('D3', 'E3', 'A#3')), (24, ('C#3', 'D3', 'G#3')), (36, ('D3', 'D#3', 'F3', 'B3'))):
        for k, n in enumerate(ns): x = long(PSA(n), 13); w = 1 + .008 * np.sin(np.arange(len(x)) / SR * 2 * np.pi * (.21 + .07 * k)) + .02 * np.linspace(0, 1, len(x)) * (k - 1); x = np.interp(np.cumsum(w), np.arange(len(x)), x); x *= .7 + .3 * np.sin(np.arange(len(x)) / SR * 2 * np.pi * (7.5 + k)); T.put(swell(lp(x, 2600), 3.5, 3.5), t, .085, (k - 1) * .6, 1.1)
    for t, s, q, g in ((8, 'susCymb1_cresc_4s', .8, .16), (20, 'susCymb1_bow_17', .7, .10), (31.5, 'susCymb1_cresc_4s', .7, .18), (44, 'susCymb1_cresc_4s', .9, .16)): T.put(cut(pitch(inst(s), q), 7, 2), t, g, r.uniform(-.5, .5), .9)
    for t in (11.6, 35.6): T.put(cut(pitch(inst('Timpani1_Roll_v3_rr1_Sum'), .8), 4, 2), t - 3, .3, .3, .7)
    loop('mus_unease', T.done(4.5, 3200, 1.2), .7, '112k')
    # 3. the horde: 132 beats a minute, toms, timpani and struck iron, strings sawing at a semitone
    b = 60 / 132; T = Tape(b * 64); BD, TH, TI = inst('BDrumNew_hit_v7_rr1_Sum'), inst('TomH_HitM_v4_rr1_Mid'), inst('Timpani1_Hit_v4_rr1_Sum'); BR, AN = inst('BrakeDrum1_Hammer_v3_rr1_Mid'), inst('Anvil_Hit1_v3_rr1_Mid')
    for bar in range(16):
        t0 = bar * 4 * b; hot = bar % 4 == 3
        for q, g in ((0, 1), (.75, .7), (1.5, .85), (2.5, .8), (3, .95), (3.5, .6)): T.put(pitch(BD, .8), t0 + q * b, .55 * g, 0, .25)
        for q in np.arange(0, 4, .25): a = q in (.5, 1.25, 2, 2.75, 3.25) or (hot and q >= 2); T.put(cut(pitch(TH, .62 + .12 * (int(q * 4) % 3)), .5), t0 + (q + r.normal(0, .008)) * b, (.36 if a else .12) * r.uniform(.8, 1.1), .5 if int(q * 4) % 2 else -.5, .35)
        T.put(pitch(TI, .75 if bar % 8 < 4 else .7), t0, .5, -.2, .5); T.put(pitch(TI, .794 if bar % 2 else .75), t0 + 2.5 * b, .35, .2, .5)
        if bar % 2: T.put(cut(pitch(BR, .6), 1.5), t0 + 1 * b, .20, .6, .8); T.put(cut(pitch(AN, .5), 1.5), t0 + 3 * b, .13, -.6, .8)
        for q in np.arange(0, 4, .5): n = ('D3', 'D3', 'D#3', 'D3', 'D3', 'F3', 'D#3', 'D3')[int(q * 2)] if bar % 8 < 6 else ('G#3', 'G3', 'F#3', 'F3', 'E3', 'D#3', 'D3', 'C#3')[int(q * 2)]; [T.put(swell(cut(lp(sat(PSA(n)[sec(.35):], 3) , 2400), b * .48, .05), .012, .05), t0 + q * b, .13, p, .3) for p in (-.35, .35)]; T.put(cut(lp(sat(PED(n[:-1] + '1'), 4), 800), b * .45, .06), t0 + q * b, .22, 0, .1)
        if bar % 4 == 0: T.put(cut(inst('susCymb1_hit_f1'), 3, 2), t0, .16, .3, .6)
        if bar % 8 == 7: T.put(cut(inst('susCymb1_cresc_1.5s'), 2.4, .5), t0 + 4 * b - 1.6, .3, 0, .6)
    loop('mus_horde', T.done(1.9, 4200, .8), .85, '112k')
    # 4. the Brute: half as fast, twice as heavy
    b = 60 / 88; T = Tape(b * 32)
    for bar in range(8):
        t0 = bar * 4 * b
        for q, g in ((0, 1), (.5, .6), (2, .9), (3, .7), (3.5, .7)): T.put(pitch(BD, .62), t0 + q * b, .8 * g, 0, .4); T.put(pitch(TI, .56 if bar % 2 == 0 else .594), t0 + q * b, .5 * g, .1, .5)
        for k, n in enumerate(('D1', 'D2', 'G#2') if bar % 2 == 0 else ('D#1', 'D#2', 'A2')): x = cut(lp(sat(long(PED(n), 4 * b), 5), 1500), 2.6 * b, .8 * b); T.put(rise(x, .05), t0, .27, (k - 1) * .5, .5)
        T.put(cut(pitch(BR, .42), 2), t0 + 2 * b, .28, -.5, .9); 
        if bar % 4 == 0: T.put(cut(pitch(inst('gong_f'), .7), 7, 4), t0, .35, .3, .5)
        T.put(cut(pitch(inst('Didgeridoo1_Bark1_Main_rr3'), .62), 1.4), t0 + 1 * b, .3, .5, .6)
    loop('mus_brute', T.done(2.6, 3000, .9), .9, '112k')
    # stings
    def sting(L, rt=4): T = Tape(9); [T.put(x, t, g, p, w) for x, t, g, p, w in L]; return T.done(rt, 3000, 1.2).mean(1)
    put('sting', [sting([(cut(PNO(n), 6, 3), .02 * k, .35, 0, 1) for k, n in enumerate(ns)] + [(cut(pitch(inst('gong_mf'), .8), 5, 3), 0, .3, 0, .7), (cut(swell(VIB(v), .02, 3), 5), 0, .22, 0, 1.4)]) for ns, v in ((('C1', 'C#1', 'F#1', 'G1'), 'D#5'), (('D1', 'D#1', 'A1', 'A#1'), 'E5'))], .85, '80k')
    put('stinghorde', [sting([(cut(inst('susCymb1_cresc_2s'), 2.6, .4), 0, .5, 0, .6), (cut(pitch(inst('gong_fff'), .7), 6, 3), 1.9, .5, 0, .6), (pitch(BD, .6), 1.9, .9, 0, .5), (cut(pitch(TI, .56), 3), 1.9, .7, 0, .6)] + [(cut(swell(PSA(n), .5, 1.), 3.4), .1, .16, 0, .9) for n in ('D4', 'D#4', 'G#4', 'A4')])], .95, '80k')
    put('lost', [sting([(cut(PNO(n), 7, 4), t, .4, 0, 1.4) for n, t in (('D3', 0), ('C#3', .9), ('A2', 1.8), ('D2', 2.8))] + [(cut(PED('D1'), 6, 3), 2.8, .4, 0, .6)])], .8, '80k'); put('win', [sting([(cut(PNO(n), 7, 4), t, .32, 0, 1.4) for n, t in (('D3', 0), ('A3', .3), ('D4', .6), ('F#4', .9), ('A4', 1.4))] + [(cut(swell(VIB('D4'), .5, 3), 5), .8, .2, 0, 1)])], .7, '80k')

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); fj = f'{OUT}/manifest.json'; G = dict(guns=guns, infected=infected, voices=voices, foley=foley, strikes=strikes, screams=screams, ambience=ambience, music=music); want = sys.argv[1:] or list(G)
    if os.path.exists(fj): MAN.update(json.load(open(fj)))
    for g in want: G[g](); print(g, 'done', flush=True)
    json.dump(MAN, open(fj, 'w'), indent=0, sort_keys=True); used = {f for v in MAN.values() for f in ([v] if isinstance(v, str) else [v['f']] if isinstance(v, dict) else v)}
    for f in os.listdir(OUT):
        if f.endswith('.mp3') and f not in used: os.remove(f'{OUT}/{f}')
    print(len(MAN), 'sounds,', len(used), 'files,', sum(os.path.getsize(f'{OUT}/{f}') for f in used) // 1024, 'KB')
