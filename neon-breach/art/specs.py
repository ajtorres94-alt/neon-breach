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

back = lambda p, J: (p[:, 1] > J['chest'][1] - 0.12) & (p[:, 1] < J['head'][1]) & (np.abs(p[:, 0]) < 0.24) & (p[:, 2] > -0.02)
belly = lambda p, J: (p[:, 1] > J['pelvis'][1] - 0.05) & (p[:, 1] < J['chest'][1] + 0.18) & (np.abs(p[:, 0]) < 0.42)
hulk = {**both('arms/@-upperarm-muscle-incr', 1.6), **both('arms/@-upperarm-shoulder-muscle-incr', 1.6), **both('arms/@-lowerarm-muscle-incr', 1.7), **both('arms/@-lowerarm-scale-depth-incr', 1.2), **both('arms/@-lowerarm-scale-vert-incr', 1.0),
        **both('hands/@-hand-scale-incr', 1.6), 'torso/torso-vshape-incr': 1.5, 'torso/torso-muscle-dorsi-incr': 1.5, 'torso/torso-muscle-pectoral-incr': 1.4, 'torso/measure-shoulder-dist-incr': 1.6, 'torso/torso-scale-depth-incr': 1.2,
        'neck/neck-scale-horiz-incr': 1.4, 'neck/neck-scale-depth-incr': 1.4, 'neck/neck-scale-vert-decr': 1.2, 'chin/chin-width-incr': 1.0, 'chin/chin-prognathism-incr': 0.8, 'head/head-scale-horiz-decr': 0.5, 'head/head-scale-vert-decr': 0.6, 'head/head-scale-depth-decr': 0.4}

SPECS = {
    # ---- the horde: neutral cloth and hair, tinted per zombie in the game
    'common_a': dict(seed=3, height=1.76, morphs={**macro('male', 0.0, -0.45), **snarl(), **gaunt()}, skin=(0.56, 0.58, 0.5), hair='short', shirt=dict(sleeve=0.42), wounds=5),
    'common_b': dict(seed=8, height=1.68, morphs={**macro('female', 0.0, -0.4), **snarl(0.9), **gaunt(0.9)}, skin=(0.6, 0.58, 0.53), hair='long', shirt=dict(sleeve=0.86, hem=0.02), wounds=4, slashes=5),
    'common_c': dict(seed=14, height=1.79, morphs={**macro('male', -0.2, 0.75, age='old'), **snarl(1.1), **both('eyes/@-eye-bag-incr', 1.0)}, skin=(0.58, 0.54, 0.5), hair='short', shirt=dict(sleeve=0.9, placket=True, hem=0.03), wounds=4),
    'common_d': dict(seed=21, height=1.83, morphs={**macro('male', 0.35, -0.7, race='african'), **snarl(1.0), **gaunt(1.0)}, skin=(0.4, 0.36, 0.32), hair=None, shirt=dict(sleeve=0.2, stripes=True, hem=0.08), wounds=8, rag=0.08, slashes=4),
    # ---- specials
    'lurker': dict(seed=31, height=1.76, morphs={**macro('male', 0.65, -0.95), **snarl(1.15), **gaunt(1.3), **long_fingers(1.4), 'measure-none': 0}, skin=(0.6, 0.57, 0.55), hair=None, shirt=None, pants=dict(hem=0.16), boots=False, wounds=6, veins=1.0, rag=0.1,
                   curl=(0.3, 0.45, 0.4), eyeglow=(1.0, 0.86, 0.35), paint_skin=ash, gore=0.5, budget=dict(body=5200)),
    'tether': dict(seed=37, height=2.06, morphs={**macro('male', -0.5, -0.9, height=0.8), **snarl(1.2), **gaunt(1.4), 'arms/measure-lowerarm-length-incr': 1.3, 'arms/measure-upperarm-length-incr': 0.9, 'neck/neck-scale-vert-incr': 1.6, **long_fingers(0.8)}, skin=(0.5, 0.55, 0.42), hair=None,
                   shirt=dict(sleeve=0.3, hem=0.04), wounds=4, lumps=[('body', 9, 0.025, 0.05, back), ('shirt', 12, 0.03, 0.065, back)], lump_col=(0.56, 0.58, 0.3), eyeglow=(0.95, 0.85, 0.3), gore=0.5),
    'bloater': dict(seed=43, height=1.86, bulk=1.24, morphs={**macro('male', -0.6, 1.35), **snarl(0.8), 'stomach/stomach-pregnant-incr': 1.5, 'neck/neck-double-incr': 1.6, 'torso/torso-scale-depth-incr': 1.3, 'torso/torso-scale-horiz-incr': 1.3, 'hip/hip-scale-horiz-incr': 0.8, 'head/head-fat-incr': 1.2, **both('cheek/@-cheek-volume-incr', 1.2)},
                    skin=(0.64, 0.58, 0.4), hair=None, shirt=dict(sleeve=0.3, hem=0.2, ease=0.008, grow=0.03), wounds=3, lumps=[('body', 14, 0.025, 0.06, belly), ('shirt', 12, 0.03, 0.065, belly)], lump_col=(0.72, 0.6, 0.24), lump_glow=0.12, eyeglow=(0.95, 0.8, 0.3), gore=0.4, budget=dict(body=4200, shirt=1800)),
    'spitter': dict(seed=47, height=1.87, morphs={**macro('female', -0.4, -0.95), **snarl(1.35), **gaunt(1.5), 'neck/neck-scale-vert-incr': 1.5, 'chin/chin-jaw-drop-incr': 1.4, **long_fingers(0.9)}, skin=(0.5, 0.55, 0.43), hair='long', part=0.066, shirt=dict(sleeve=0.25, hem=0.12), wounds=4,
                    glow=(0.5, 1.0, 0.2), eyeglow=(0.6, 1.0, 0.25), iris=(0.6, 1.0, 0.25), paint_skin=acid, bite=False, gore=0.2, rag=0.09),
    'brute': dict(seed=53, height=2.5, bulk=1.42, morphs={**macro('male', 1.0, 0.15), **snarl(1.2), **hulk}, skin=(0.6, 0.48, 0.42), hair=None, shirt=None, pants=dict(hem=0.2), boots=False, wounds=9, veins=1.6, rag=0.1, eyeglow=(1.0, 0.2, 0.12), curl=(0.7, 0.9, 0.6), gore=0.6, budget=dict(body=6200)),
    'weeper': dict(seed=59, height=1.66, morphs={**macro('female', -0.6, -1.0), **snarl(0.5), **gaunt(1.3), **long_fingers(2.2)}, skin=(0.8, 0.79, 0.82), hair='long', shirt=dict(sleeve=0.5, hem=0.03), dress=True, pants=False, boots=False, wounds=1, bite=False, veins=1.2, slashes=1,
                   part=0.036, curl=(0.25, 0.4, 0.35), eyeglow=(1.0, 0.5, 0.35), gore=0.25),
}
for s in SPECS.values(): s['morphs'].pop('measure-none', None)
