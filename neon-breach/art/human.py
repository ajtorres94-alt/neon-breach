"""Loads the CC0 MakeHuman base mesh and blends its CC0 morph targets (data files only; none of the project's code is used)."""
import gzip, json, os
import numpy as np

DATA = os.environ.get('MPFB_DATA', 'mpfb2/src/mpfb/data')
_cache = {}

def _load():
    if 'v' in _cache: return
    v, vt, groups, cur = [], [], {}, None
    for ln in open(f'{DATA}/3dobjs/base.obj'):
        if ln.startswith('v '): v.append([float(x) for x in ln.split()[1:4]])
        elif ln.startswith('g '): cur = groups.setdefault(ln.split()[1], [])
        elif ln.startswith('f '): cur.append([int(p.split('/')[0]) - 1 for p in ln.split()[1:]])
    _cache.update(v=np.array(v), g=groups)
    w = json.load(open(f'{DATA}/rigs/standard/weights.game_engine.json'))['weights']
    _cache['w'] = {k: np.array([(int(a), b) for a, b in x]) for k, x in w.items() if x}

def groups(): _load(); return _cache['g']
def weights(): _load(); return _cache['w']

def target(name):
    if name not in _cache:
        rows = [l.split() for l in gzip.open(f'{DATA}/targets/{name}.target.gz', 'rt') if l.strip() and l[0] != '#']
        _cache[name] = (np.array([int(r[0]) for r in rows], int), np.array([[float(x) for x in r[1:4]] for r in rows], float).reshape(-1, 3))
    return _cache[name]

def build(morphs):
    """morphs: {target path: weight}. Returns vertices in metres, y up, facing +z, feet at y=0."""
    _load(); v = _cache['v'].copy()
    for name, w in morphs.items():
        i, d = target(name); v[i] += d * w
    v *= 0.1
    body = np.unique(np.concatenate([np.array(f) for f in groups()['body']]))
    v[:, 1] -= v[body, 1].min()
    return v

def macro(gender, muscle, weight, age='young', height=0.0, race='caucasian'):
    """Adult macro morphs. gender 'male'/'female'; muscle, weight in -1..1 (0 = average); height -1..1."""
    out = {f'macrodetails/{race}-{gender}-{age}': 1.0}
    def mix(x, lo, hi): return {'average': 1 - abs(x), (hi if x > 0 else lo): abs(x)} if x else {'average': 1.0}
    ms, ws = mix(muscle, 'min', 'max'), mix(weight, 'min', 'max')
    for m, a in ms.items():
        for w, b in ws.items():
            if a * b: out[f'macrodetails/universal-{gender}-{age}-{m}muscle-{w}weight'] = a * b
            if a * b and height: out[f'macrodetails/height/{gender}-{age}-{m}muscle-{w}weight-{"max" if height > 0 else "min"}height'] = a * b * abs(height)
    return out
