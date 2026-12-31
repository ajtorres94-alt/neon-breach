#!/usr/bin/env python3
"""The roar of a horde on its way: 16 seconds, seamless. python3 art/roar.py
Built only from the CC0 takes already in client/sounds: some 180 throats, most of them slowed until they sound far bigger than a man, over the weight of the crowd's feet.
Two files come out: roarloop (close) and roarfar (the same crowd two streets away: no edge left, all chest and rumble). client/audio.js fades from one to the other as they come."""
import json, os, random, subprocess, numpy as np
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'sounds'); SR = 44100; N = 16 * SR; rng = np.random.default_rng(7); random.seed(7); M = json.load(open(D + '/manifest.json'))
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'{D}/{f}', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32).astype(float)
def takes(n): m = M[n]; return [load(f) for f in (m if isinstance(m, list) else [m] if isinstance(m, str) else [m['f']])]
def band(x, lo, hi):                                     # circular, so the loop stays seamless
    F = np.fft.rfft(x, axis=0); f = np.fft.rfftfreq(len(x), 1 / SR); k = 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 6) / np.sqrt(1 + (f / hi) ** 6); return np.fft.irfft(F * (k[:, None] if x.ndim > 1 else k), len(x), axis=0)
def unit(x): return x / (np.sqrt((x ** 2).mean()) + 1e-9)
V = {n: takes(n) for n in ['snarl', 'groan', 'brute', 'brute_atk', 'rammer_atk', 'bloater_atk', 'hordebig', 'horde']}; out = np.zeros((N, 2))
def put(x, at, pan, g):
    a = (pan + 1) * np.pi / 4; i = (np.arange(len(x)) + int(at * SR)) % N; np.add.at(out[:, 0], i, x * np.cos(a) * g); np.add.at(out[:, 1], i, x * np.sin(a) * g)
for n, count, lo, hi, g in [('snarl', 70, .5, .85, .55), ('groan', 40, .55, .9, .5), ('brute', 12, .7, 1, .6), ('brute_atk', 16, .7, 1, .75), ('rammer_atk', 18, .6, .9, .7), ('bloater_atk', 10, .7, 1, .45), ('hordebig', 9, .6, .85, .9), ('horde', 9, .6, .85, .8)]:
    for k in range(count):
        x = unit(random.choice(V[n])); r = rng.uniform(lo, hi); x = np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x); e = min(len(x) // 3, int(.12 * SR)); x[:e] *= np.linspace(0, 1, e); x[-e:] *= np.linspace(1, 0, e); put(x, (k + rng.uniform(-.4, .4)) * 16 / count, rng.uniform(-.85, .85), g * rng.uniform(.6, 1.2))
voices = unit(np.tanh(unit(band(out, 70, 5200)) * 1.5)); t = np.arange(N) / SR
wave = 1 + .16 * np.sin(2 * np.pi * t / 8 + 1) + .11 * np.sin(2 * np.pi * t * 3 / 16) + .07 * np.sin(2 * np.pi * t * 7 / 16 + 2)      # it comes in surges
rumble = np.stack([unit(band(rng.normal(size=N), 34, 95)) for _ in (0, 1)], 1) * (1 + .3 * np.sin(2 * np.pi * t * 5 / 16))[:, None]
air = np.stack([unit(band(rng.normal(size=N), 260, 900)) for _ in (0, 1)], 1); air *= np.abs(band(np.abs(voices).mean(1), .5, 9))[:, None] ** 1.2
near = (voices + rumble * .42 + air * .22) * wave[:, None]; far = (band(voices, 60, 420) * 1.5 + rumble * .75) * wave[:, None]
if 'screechloop' in M:                                    # the ones screaming (art/screech.py), two streets off: smeared by the walls, no top left, but still there over the rumble
    q = np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'{D}/screechloop.mp3', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32).astype(float).reshape(-1, 2)[int(.3 * SR):][:N]; q = unit(band(q, 380, 1500)); far = unit(far) + .30 * sum(g * np.roll(q[:, ::s], int(d * SR), 0) for d, g, s in ((0, 1, 1), (.09, .6, -1), (.21, .45, 1), (.37, .3, -1), (.56, .2, 1)))
for name, x, br in [('roarloop', near, '96k'), ('roarfar', far, '64k')]:
    x = unit(x) * .2; x = np.tanh(x * 1.15) / 1.15; pad = int(.3 * SR); x = np.concatenate([x[-pad:], x, x[:pad]]); raw = x.astype(np.float32).tobytes()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', br, f'{D}/{name}.mp3'], input=raw, check=True); M[name] = {'f': name + '.mp3', 'loop': [.3, 16.3]}
json.dump(M, open(D + '/manifest.json', 'w'), indent=0); print('ok')
