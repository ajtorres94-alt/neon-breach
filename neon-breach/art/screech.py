#!/usr/bin/env python3
"""The ones who scream while the horde runs: eight infected, each with a throat, a place in the crowd and a rhythm of its own. 16 seconds, seamless.   python3 art/screech.py && python3 art/roar.py
Built from the CC0 cries art/sounds.py uses. None of them is the Lurker's clean shriek or the Spitter's hiss, which players listen for: these are torn, lower and overdriven."""
import json, os, sys, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sounds import load, pitch, bp, hp, lp, sat, SR, OUT, write
N = 16 * SR; out = np.zeros((N, 2)); R = np.random.default_rng(21)
def bend(x, r0, r1, wob, hz):
    """Play x at a rate that slides from r0 to r1 and shakes."""
    n = int(len(x) / ((r0 + r1) / 2)); t = np.linspace(0, 1, n); r = r0 + (r1 - r0) * t ** 1.3 + wob * np.sin(2 * np.pi * hz * np.arange(n) / SR + R.uniform(0, 6)); return np.interp(np.clip(np.cumsum(r), 0, len(x) - 1), np.arange(len(x)), x)
def torn(x, hz, depth, drive):
    """Vocal cords coming apart: a rattle that never keeps quite the same speed, then overdrive."""
    n = len(x); f = hz * (1 + .18 * np.interp(np.arange(n), np.linspace(0, n, 14), R.normal(size=14))); s = .5 + .5 * np.sin(2 * np.pi * np.cumsum(f) / SR); return sat(x * (1 - depth + depth * s ** 1.6) / (np.abs(x).max() + 1e-9), drive)
# name, recordings, lowest and highest rate, rattle Hz, rattle depth, drive, band, where (pan), how near, cries in 16 s
WHO = [('woman', ['scream-1'], .80, .92, 34, .45, 2.6, (420, 6200), -.72, 1.0, 6), ('hoarse', ['scream-1', 'roar-3'], .58, .68, 47, .75, 4.0, (300, 4800), .55, .95, 6), ('cat', ['cat-2', 'cat-1'], .62, .80, 58, .6, 3.5, (500, 6800), -.25, .8, 7), ('pig', ['pig-1', 'pig-3', 'pig-5'], .78, 1.05, 29, .4, 3.0, (380, 5600), .85, .75, 6),
       ('wet', ['zombie-4', 'zombie-3'], 1.55, 1.85, 41, .5, 3.4, (450, 6000), .12, .85, 7), ('broken', ['roar-5', 'roar-2'], 1.6, 2.0, 66, .7, 3.6, (500, 6400), -.92, .7, 6), ('gull', ['bird-3', 'bird-5'], .34, .46, 52, .7, 4.2, (520, 5600), .34, .6, 6), ('far one', ['scream-1', 'cat-3'], .98, 1.06, 38, .6, 3.0, (600, 4200), -.48, .5, 5)]
starts = []
for name, src, lo, hi, hz, depth, drive, band, pan, near, count in WHO:
    off = R.uniform(0, 16)
    for k in range(count):
        x = load(src[k % len(src)]); x = x[:int(1.9 * SR)]; r = R.uniform(lo, hi); y = bend(x, r * R.uniform(.86, .96), r * R.uniform(1.0, 1.14) if k % 3 else r * R.uniform(.72, .86), .018, R.uniform(6, 9)); y = y[:int(1.7 * SR)]
        y = bp(torn(y, hz * R.uniform(.85, 1.15), depth, drive), *band); a = min(len(y) // 4, int(.035 * SR)); b = min(len(y) // 2, int(.30 * SR)); y[:a] *= np.linspace(0, 1, a); y[-b:] *= np.linspace(1, 0, b) ** 1.4
        y = y / (np.sqrt((y ** 2).mean()) + 1e-9) * near * R.uniform(.75, 1.15); at = off + (k + R.uniform(-.30, .30)) * 16 / count; starts.append((at % 16, len(y) / SR, name))
        i = (np.arange(len(y)) + int(at * SR)) % N; q = (pan + 1) * np.pi / 4; np.add.at(out[:, 0], i, y * np.cos(q)); np.add.at(out[:, 1], i, y * np.sin(q))
        for d, g, sw in ((.061, .30, .5), (.137, .22, -.6), (.253, .15, .7), (.41, .09, -.4)):                                  # it comes back off the walls of the street, duller and from the other side
            e = lp(y, 2600) * g * (1.4 - near * .6); i = (np.arange(len(e)) + int((at + d) * SR)) % N; q = (np.clip(-pan * .6 + sw * .4, -1, 1) + 1) * np.pi / 4; np.add.at(out[:, 0], i, e * np.cos(q)); np.add.at(out[:, 1], i, e * np.sin(q))
x = out / np.sqrt((out ** 2).mean()) * .2; x = np.tanh(x * 1.2) / 1.2; p = int(.3 * SR); write('screechloop', np.concatenate([x[-p:], x, x[:p]]), '96k')
M = json.load(open(OUT + '/manifest.json')); M['screechloop'] = {'f': 'screechloop.mp3', 'loop': [.3, 16.3]}; json.dump(M, open(OUT + '/manifest.json', 'w'), indent=0)
on = [sum(1 for s, l, _ in starts if (t - s) % 16 < l) for t in np.arange(0, 16, .05)]; who = [len({n for s, l, n in starts if (t - s) % 16 < l + 1.5}) for t in np.arange(0, 16, .05)]
print(f'{len(WHO)} voices, {len(starts)} cries; at once: {min(on)}-{max(on)}, average {np.mean(on):.1f}; different voices heard in any 1.5 s: {min(who)}-{max(who)}')
