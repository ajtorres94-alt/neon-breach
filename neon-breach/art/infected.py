"""Builds the infected in Blender: python3 art/infected.py [name ...]  ->  client/models/<name>.{bin,c.webp,n.webp,m.webp}, models.json
CC0 MakeHuman body + morphs -> claw hands -> cloth-simulated clothes -> high-poly wounds/veins/dirt -> decimated, skinned low-poly with baked maps."""
import json, os, sys, time, math
import numpy as np
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import human
import gear
import outfits
import topo
from specs import SPECS

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'models')
TMP = os.environ.get('ART_TMP', '/tmp')
SIZE = int(os.environ.get('ART_SIZE', 2048))
BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uaL', 'laL', 'haL', 'uaR', 'laR', 'haR', 'thL', 'caL', 'ftL', 'thR', 'caR', 'ftR']
SRC = {'pelvis': 0, 'spine_01': 1, 'spine_02': 1, 'spine_03': 2, 'clavicle_l': 2, 'clavicle_r': 2, 'neck_01': 3, 'head': 4, 'upperarm_l': 5, 'lowerarm_l': 6, 'hand_l': 7, 'upperarm_r': 8, 'lowerarm_r': 9, 'hand_r': 10,
       'thigh_l': 11, 'calf_l': 12, 'foot_l': 13, 'ball_l': 13, 'thigh_r': 14, 'calf_r': 15, 'foot_r': 16, 'ball_r': 16}
SKIN, SHIRT, PANTS, HAIR, OTHER = range(5)

# ------------------------------------------------------------------ numpy helpers
def _h(i, s):
    n = (i[..., 0] * 374761393 + i[..., 1] * 668265263 + i[..., 2] * 1274126177 + s * 1013904223) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; n = ((n ^ (n >> 16)) * 2246822519) & 0xffffffff
    return ((n ^ (n >> 15)) & 0xffffffff) / 4294967296.0
def noise(p, f=1.0, s=0):
    p = np.asarray(p) * f; i = np.floor(p).astype(np.int64); t = p - i; t = t * t * (3 - 2 * t); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) * (t[:, 2] if dz else 1 - t[:, 2])
                r = r + w * _h(i + np.array([dx, dy, dz]), s)
    return r
def fbm(p, f, o=4, s=0):
    a, t, r = 0.5, 0, 0
    for k in range(o): r = r + a * noise(p, f * 2.03 ** k, s + k * 17); t += a; a *= 0.5
    return r / t
def ridge(p, f, s=0, w=0.06): return np.clip(1 - np.abs(noise(p, f, s) - 0.5) / w, 0, 1)
def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def lerp(a, b, t): return a + (b - a) * (t[:, None] if np.ndim(t) else t)
C = lambda *c: np.array(c, float)

# ------------------------------------------------------------------ blender helpers
def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.gravity = (0, -9.8, 0); s.render.engine = 'CYCLES'; s.cycles.samples = 1; s.render.threads_mode = 'FIXED'; s.render.threads = 2
    s.world = bpy.data.worlds.new('w')
def active(o, *more):
    bpy.ops.object.select_all(action='DESELECT')
    for x in (o, *more): x.select_set(True)
    bpy.context.view_layer.objects.active = o
def mod(o, kind, **kw):
    m = o.modifiers.new(kind, kind)
    for k, v in kw.items(): setattr(m, k, v)
    active(o); bpy.ops.object.modifier_apply(modifier=m.name); return o
FACES = {}
def mesh_obj(name, v, faces, W=None, region=0):
    """Mesh from the vertices the faces use; W = (n, 17) bone weights -> vertex groups."""
    idx = np.unique(np.concatenate([np.array(f) for f in faces])); mp = -np.ones(len(v), int); mp[idx] = np.arange(len(idx))
    m = bpy.data.meshes.new(name); m.from_pydata(v[idx].tolist(), [], [[int(mp[i]) for i in f] for f in faces]); m.shade_smooth()
    o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o)
    if W is not None:
        for b, n in enumerate(BONES):
            g = o.vertex_groups.new(name=n)
            for k in np.nonzero(W[idx, b] > 0.004)[0]: g.add([int(k)], float(W[idx[k], b]), 'REPLACE')
    o['region'] = region; o['n0'] = len(idx); FACES[o.name] = [[int(mp[i]) for i in f] for f in faces]
    if topo.D and len(v) == len(topo.D[0]): topo.stamp(m, idx)
    return o
def co(o): a = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype(float)
def nor(o): a = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('normal', a); return a.reshape(-1, 3).astype(float)
def setco(o, v): o.data.vertices.foreach_set('co', v.astype(np.float32).ravel()); o.data.update()
def wts(o):
    W = np.zeros((len(o.data.vertices), len(BONES)))
    for v in o.data.vertices:
        for g in v.groups:
            if g.group < len(BONES): W[v.index, g.group] = g.weight
    return W / np.maximum(W.sum(1, keepdims=True), 1e-6)
def drop(o, mask):
    """Delete vertices where mask is True."""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); b.verts.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[b.verts[i] for i in np.nonzero(mask)[0]], context='VERTS'); b.to_mesh(o.data); b.free(); o.data.update()
def attr(o, name, c):
    a = o.data.attributes.get(name) or o.data.attributes.new(name, 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.concatenate([np.clip(c, 0, 1), np.ones((len(c), 1))], 1).astype(np.float32).ravel())
def boundary(o):
    """Distance-in-edges to an open border, up to 6."""
    n = len(o.data.vertices); e = np.array([x.vertices[:] for x in o.data.edges]); cnt = {}
    for p in o.data.polygons:
        for k in p.edge_keys: cnt[k] = cnt.get(k, 0) + 1
    d = np.full(n, 9.0); b = [k for k, c in cnt.items() if c == 1]
    if b: d[np.unique(np.array(b))] = 0
    for _ in range(6): np.minimum.at(d, e[:, 0], d[e[:, 1]] + 1); np.minimum.at(d, e[:, 1], d[e[:, 0]] + 1)
    return d

# ------------------------------------------------------------------ body
def joints(v):
    g = human.groups(); c = lambda k: v[np.unique(np.concatenate([np.array(f) for f in g['joint-' + k]]))].mean(0)
    J = {'pelvis': c('pelvis'), 'spine': c('spine-4'), 'chest': c('spine-2'), 'neck': c('neck'), 'head': c('head'), 'headTop': c('head-2')}
    for s, S in (('l', 'L'), ('r', 'R')):
        for a, b in (('shoulder', 'ua'), ('elbow', 'la'), ('hand', 'ha'), ('upper-leg', 'th'), ('knee', 'ca'), ('ankle', 'ft'), ('foot-1', 'toe')): J[b + S] = c(f'{s}-{a}')
        J['eye' + S] = c(f'{s}-eye')
        for f in range(1, 6):
            for k in range(1, 5): J[f'f{f}{k}{S}'] = c(f'{s}-finger-{f}-{k}')
    return J
def rotm(ax, a):
    ax = ax / np.linalg.norm(ax); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K
def claw(v, J, curl):
    names = {1: 'thumb', 2: 'index', 3: 'middle', 4: 'ring', 5: 'pinky'}; w = human.weights()
    for S, s in (('L', 'l'), ('R', 'r')):
        across = J['f51' + S] - J['f21' + S]
        for f, nm in names.items():
            T = [np.eye(4)]; tip0 = J[f'f{f}4{S}']
            along = J[f'f{f}4{S}'] - J[f'f{f}1{S}']; ax = across if f > 1 else np.cross(along, across)
            inward = J['pelvis'] * C(1, 0, 1) + C(0, tip0[1] - 0.35, 0) - tip0                      # towards the palm side
            if (rotm(ax, 0.3) @ along - along) @ inward < 0: ax = -ax
            full = np.zeros(len(v)); P = v.copy(); acc = np.zeros_like(v)
            M = np.eye(4)
            for k in range(3):
                j = J[f'f{f}{k + 1}{S}']; a = curl[k] * (0.45 if f == 1 else 1 + 0.12 * (f - 3)); R = rotm(ax, a); L = np.eye(4); L[:3, :3] = R; L[:3, 3] = j - R @ j
                M = M @ L; key = f'{nm}_0{k + 1}_{s}'
                if key not in w: continue
                i, x = w[key][:, 0].astype(int), w[key][:, 1]; full[i] += x; acc[i] += x[:, None] * ((v[i] @ M[:3, :3].T) + M[:3, 3])
            v = v * (1 - np.minimum(full, 1))[:, None] + acc / np.maximum(full, 1)[:, None]
    return v
def bone_weights(n):
    W = np.zeros((n, len(BONES)))
    for k, a in human.weights().items():
        if k == 'Root': continue
        b = SRC.get(k, 7 if k.endswith('_l') else 10)
        np.add.at(W, (a[:, 0].astype(int), b), a[:, 1])
    return W / np.maximum(W.sum(1, keepdims=True), 1e-6)

# ------------------------------------------------------------------ clothes
def simulate(o, body, frames, grow, pin, stiff=8):
    """Blender cloth: slightly oversized fabric falls over the body, giving real folds."""
    g = o.vertex_groups.new(name='pin')
    for i in range(len(pin)):
        if pin[i] > 0.01: g.add([i], float(pin[i]), 'REPLACE')
    if 'Collision' not in body.modifiers: c = body.modifiers.new('Collision', 'COLLISION'); body.collision.thickness_outer = 0.004; body.collision.cloth_friction = 18
    m = o.modifiers.new('cloth', 'CLOTH'); s = m.settings; s.quality = 6; s.mass = 0.25; s.vertex_group_mass = 'pin'; s.shrink_min = -grow; s.shrink_max = -grow
    s.tension_stiffness = s.compression_stiffness = stiff; s.shear_stiffness = 4; s.bending_stiffness = 0.35; s.air_damping = 2
    m.collision_settings.distance_min = 0.004; m.collision_settings.collision_quality = 3; m.collision_settings.use_self_collision = False
    m.point_cache.frame_start = 1; m.point_cache.frame_end = frames
    sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = frames
    for f in range(1, frames + 1): sc.frame_set(f)
    active(o); bpy.ops.object.modifier_apply(modifier=m.name); sc.frame_set(1)
    mod(o, 'SMOOTH', factor=0.5, iterations=3)                                                # keep the big folds, lose grid-sized ripples
    bad = np.abs(co(o)).max(); assert bad < 4, f'cloth exploded {bad}'
    o.vertex_groups.remove(o.vertex_groups['pin'])

def build(name, S):
    t0 = time.time(); clear(); rnd = np.random.default_rng(S.get('seed', 1)); G = human.groups()
    v = human.build(S['morphs']); bi = np.unique(np.concatenate([np.array(f) for f in G['body']])); S = S | {'scale': S['height'] / v[bi, 1].max()}; v = v * S['scale']; v[:, [0, 2]] *= -1                # game space: facing -z, right hand at +x
    if S.get('bulk'): hw = np.clip((v[:, 1] / v[bi, 1].max() - 0.84) / 0.05, 0, 1); v[:, [0, 2]] *= (1 + (np.array([S['bulk']]) - 1) * (1 - 0.75 * hw[:, None]))      # wider below the chin
    if S.get('warp'): v = S['warp'](v, joints(v), joints)
    J = joints(v); v = claw(v, J, S.get('curl', (0.45, 0.65, 0.45))); J = joints(v) | {k: J[k] for k in J if k[0] == 'f' and k[1].isdigit()}
    topo.shapes(len(v), S['scale']); CAGE = {}; CROWD = bool(S.get('crowd')); CARDS = []
    W = bone_weights(len(v)); arm = W[:, 5:11].sum(1); floor = 0.0
    eye = (J['eyeL'] + J['eyeR']) / 2; mouth = v[np.unique(np.concatenate([np.array(f) for f in G['helper-upper-teeth'] + G['helper-lower-teeth']]))].mean(0); H = J['headTop'][1]
    hs = np.linalg.norm(J['eyeL'] - J['eyeR']) / 0.064
    crotch = J['thL'][1] - 0.09 * S.get('scale', 1); waist = J['pelvis'][1] + S.get('waist', 0.04)
    faces = lambda grp, keep: [f for f in G[grp] if keep[f].all()]
    parts = {}; GEAR = {}; clean = bool(S.get('kit'))
    body = mesh_obj('body', v, G['body'], W, SKIN); parts['body'] = body
    collider = mesh_obj('collider', v, G['body'])
    # how far down each arm (0 shoulder .. 1 wrist) and leg (0 hip .. 1 ankle)
    def along(p, a, b): d = J[b] - J[a]; return ((p - J[a]) @ d) / (d @ d)
    side = np.where(v[:, 0] > 0, 1, 0)
    armT = np.where(side, along(v, 'uaR', 'haR'), along(v, 'uaL', 'haL'))
    torn = lambda p, f, s: (fbm(p, f, 3, s) - 0.5)
    cover = np.zeros(len(v), bool); hem = sl = ank = 0.0
    if S.get('shirt'):
        q = S['shirt']; hem = crotch + q.get('hem', 0.06); sl = q.get('sleeve', 0.4); neckY = J['neck'][1] + q.get('collar', 0.035)
        isarm = (arm > 0.45) & (np.abs(v[:, 0]) > abs(J['uaL'][0]) * 0.98)
        keep = (v[:, 1] > hem) & (v[:, 1] < neckY) & (~isarm | (armT < sl)) & (W[:, 11:].sum(1) < 0.9)
        o = mesh_obj('shirt', v, faces('helper-tights', keep), W, SHIRT); mod(o, 'SUBSURF', levels=1, render_levels=1)
        p = co(o); p = p + nor(o) * q.get('ease', 0.012); setco(o, p); b = boundary(o)
        pin = np.where((b < 1.5) & (p[:, 1] > J['chest'][1]) & (np.abs(p[:, 0]) < 0.14), 1.0, 0.0)
        simulate(o, collider, q.get('frames', 26), q.get('grow', 0.07), pin); parts['shirt'] = o
        cover |= (v[:, 1] > hem + 0.05) & (v[:, 1] < neckY - 0.045) & (~isarm | (armT < sl - 0.14)) & (W[:, 11:].sum(1) < 0.9) & (W[:, 3:5].sum(1) < 0.4)
    if S.get('pants') is not False:
        q = S.get('pants') or {}; ank = J['ftL'][1] + q.get('hem', 0.03)
        keep = (v[:, 1] < waist) & (v[:, 1] > ank) & (arm < 0.3)
        o = mesh_obj('pants', v, faces('helper-tights', keep), W, PANTS); mod(o, 'SUBSURF', levels=1, render_levels=1)
        p = co(o) + nor(o) * q.get('ease', 0.01); setco(o, p); b = boundary(o)
        simulate(o, collider, q.get('frames', 26), q.get('grow', 0.08), np.where((b < 2.5) & (p[:, 1] > crotch), 1.0, 0.0)); parts['pants'] = o
        cover |= (v[:, 1] < waist - 0.045) & (v[:, 1] > ank + 0.05) & (arm < 0.3)
    if S.get('dress'):
        keep = np.ones(len(v), bool); o = mesh_obj('dress', v, G['helper-skirt'], W, SHIRT); mod(o, 'SUBSURF', levels=1, render_levels=1); p = co(o); b = boundary(o)
        ctr = J['pelvis'] * C(1, 0, 1); jk = S.get('jacket'); p = p + nor(o) * (jk['ease'] if jk else 0.006); dn_ = np.clip(J['pelvis'][1] - p[:, 1], 0, None); p[:, 1] -= dn_ * (S.get('coat', 1) - 1); p[:, [0, 2]] *= (1 + ((jk['flare'] if jk else 0.22) * sst(0, 0.7, dn_) if S.get('coat') or jk else 0 * dn_))[:, None]; setco(o, p)
        simulate(o, collider, 34, 0.12, np.where((b < 2) & (p[:, 1] > J['pelvis'][1] - 0.02), 1.0, 0.0), 5)
        # skirt weights: split smoothly between the pelvis and the two thighs
        p = co(o); dn = 1 - sst(J['caL'][1] - 0.05, J['pelvis'][1] - 0.02, p[:, 1]); r = sst(-0.13, 0.13, p[:, 0]); nw = np.zeros((len(p), 17)); nw[:, 0] = 1 - dn * 0.8; nw[:, 14] = dn * 0.8 * r; nw[:, 11] = dn * 0.8 * (1 - r)
        o.vertex_groups.clear()
        for bi, n in enumerate(BONES):
            g = o.vertex_groups.new(name=n)
            for k in np.nonzero(nw[:, bi] > 0.004)[0]: g.add([int(k)], float(nw[k, bi]), 'REPLACE')
        parts['dress'] = o; cover |= (v[:, 1] < J['pelvis'][1] + 0.02) & (v[:, 1] > J['caL'][1] - 0.02) & (arm < 0.3)
    if S.get('boots', True):
        keep = (v[:, 1] < J['ftL'][1] + S.get('boot', 0.075)) & (arm < 0.3); o = mesh_obj('boots', v, faces('helper-tights', keep), W, OTHER)
        mod(o, 'SUBSURF', levels=2, render_levels=2); mod(o, 'SMOOTH', factor=0.5, iterations=6)
        p = co(o); n = nor(o); sole = 1 - sst(0.012, 0.034, p[:, 1]); p = p + n * (0.009 + 0.006 * sole)[:, None]; p[:, 1] = np.where(p[:, 1] < 0.012, np.minimum(p[:, 1], 0.0), p[:, 1]); setco(o, p); parts['boots'] = o
        cover |= (v[:, 1] < J['ftL'][1] + 0.04) & (arm < 0.3)
    OPEN = S['open'](J, mouth, hs) if S.get('open') else []                                                       # the places where a body has come apart: (centre, radii, what shows). Clothes tear over them
    for q, r, kind in OPEN: cover &= ~(np.linalg.norm((v - q) / (r + 0.03), axis=1) < 1.25)
    def cuts(key, o, p):
        """Which points of a garment are torn away: the ragged hem and cuffs, and the holes over a wound."""
        low = p[:, 1] < (hem + 0.14 if key == 'shirt' else ank + 0.17 if key == 'pants' else J['caL'][1] + 0.12); sleeve = (key == 'shirt') & (np.abs(p[:, 0]) > abs(J['uaL'][0]) + 0.03)
        rag = S.get('rag', 0.05); raw = noise(p, 16, 40) * 0.6 + noise(p, 45, 41) * 0.4; lim = {'shirt': hem, 'pants': ank, 'dress': p[:, 1].min()}[key]
        cut = (low & ~sleeve & (p[:, 1] < lim + rag * sst(0.35, 0.75, raw) * 1.6))
        if key == 'shirt': aT = np.where(p[:, 0] > 0, along(p, 'uaR', 'haR'), along(p, 'uaL', 'haL')); cut |= sleeve & (aT > sl - rag * 2.2 * sst(0.35, 0.75, raw))
        if S.get('coat'):                                                                                          # a coat hangs open: a V down the chest, and a gap from the belt to the hem
            fr_ = p[:, 2] < J['chest'][2] + 0.02; y0 = J['pelvis'][1] + 0.10; ax_ = np.abs(p[:, 0] - 0.012) + 0.018 * (noise(p, 14, 43) - 0.5)
            cut |= fr_ & (ax_ < (0.008 + 0.060 * sst(y0, J['neck'][1], p[:, 1]))) & (p[:, 1] > y0) & (np.abs(p[:, 0]) < 0.2) if key == 'shirt' else (fr_ & (ax_ < 0.012 + 0.070 * sst(0, 0.75, J['pelvis'][1] - p[:, 1]))) if key == 'dress' else np.zeros(len(p), bool)
        if S.get('jacket'):                                                                                        # a survivor's jacket: how long the skirt is, how far it stands open above and below the button (None = shut)
            jk = S['jacket']; fr_ = p[:, 2] < J['chest'][2] + 0.02; y0 = J['pelvis'][1] + jk.get('button', 0.10); ax_ = np.abs(p[:, 0])
            if key == 'dress': cut |= p[:, 1] < crotch - jk['len'] + rag * sst(0.35, 0.75, raw) * 1.6
            if key == 'shirt' and jk.get('top'): cut |= fr_ & (ax_ < jk['top'][0] + (jk['top'][1] - jk['top'][0]) * sst(y0, J['neck'][1], p[:, 1])) & (p[:, 1] > y0) & (ax_ < 0.2)
            if key == 'dress' and jk.get('skirt'): cut |= fr_ & (ax_ < jk['skirt'][0] + jk['skirt'][1] * sst(0, 0.6, y0 - p[:, 1]))
        for i, (q, r, kind) in enumerate(OPEN):
            if S.get('only'): continue
            if kind not in ('jaw', 'skull'): cut |= np.linalg.norm((p - q) / (r + 0.012), axis=1) < 0.78 + 0.62 * noise(p, 19, 401 + i) - 0.10 * noise(p * C(1, 0.15, 1), 90, 411)
        return cut
    # skin may only go where whole cloth really lies over it: not near a tear or an edge, and not where the cloth hangs somewhere else
    if S.get('solid'):
        from mathutils.kdtree import KDTree
        def tree(P): kd = KDTree(max(1, len(P))); [kd.insert(q, i) for i, q in enumerate(P)]; kd.balance(); return kd
        whole, gone = [], []
        for key in ('shirt', 'pants', 'dress'):
            if key in parts: o = parts[key]; p = co(o); c = cuts(key, o, p) | (boundary(o) < 1.5); whole.append(p[~c]); gone.append(p[c])
        A, B = tree(np.concatenate(whole)), tree(np.concatenate(gone))
        for i in np.nonzero(cover & (v[:, 1] > J['ftL'][1] + 0.05))[0]:
            if A.find(v[i])[2] > S['solid'] or B.find(v[i])[2] < S['solid']: cover[i] = False
    # eyes, teeth, tongue
    parts['eyes'] = mesh_obj('eyes', v, G['helper-l-eye'] + G['helper-r-eye'], W, OTHER)
    parts['mouth'] = mesh_obj('mouth', v, G['helper-upper-teeth'] + G['helper-lower-teeth'] + G['helper-tongue'], W, OTHER)
    # hair: a clumped shell over the scalp, or the long hair shell
    headW = W[:, 4] > 0.6
    if S.get('hair') == 'long':
        o = mesh_obj('hair', v, G['helper-hair'], W, HAIR); mod(o, 'SOLIDIFY', thickness=0.012 * hs, offset=0); mod(o, 'REMESH', mode='VOXEL', voxel_size=0.006 * hs); mod(o, 'SMOOTH', factor=0.5, iterations=8)
        P = co(o); half = S.get('part', 0.058) * hs * (0.8 + 0.5 * noise(P * C(0, 1, 0), 38, 7)); dy = (P[:, 1] - eye[1] + 0.03 * hs) / (0.088 * hs); face = (P[:, 2] < eye[2] + 0.055 * hs) & (np.abs(P[:, 0]) < half * np.sqrt(np.clip(1 - np.clip(dy, 0, None) ** 2, 0, 1)))
        if S.get('sweep'): face = (P[:, 2] < eye[2] + 0.055 * hs) & (np.abs(P[:, 0] - (S['sweep'] - 0.35 * np.clip(P[:, 1] - eye[1], 0, 0.06)) * hs) < half * np.sqrt(np.clip(1 - np.clip(dy * 0.9, 0, None) ** 2, 0, 1)))           # the fringe falls over one eye
        tips = P[:, 1] < P[:, 1].min() + 0.11 * hs * sst(0.25, 0.8, noise(P * C(1, 0, 1), 60, 8))
        if S.get('hairlen'): tips = P[:, 1] < eye[1] - (S['hairlen'] - 0.055 * noise(P * C(1, 0, 1), 55, 8)) * hs
        drop(o, face | tips)          # part it over the face, ragged ends
        if clean: mod(o, 'SMOOTH', factor=0.5, iterations=10)
        src = mesh_obj('hsrc', v, G['helper-hair'], W); active(o)
        from mathutils.kdtree import KDTree
        hv = np.unique(np.concatenate([np.array(f) for f in G['helper-hair']])); kd = KDTree(len(hv)); [kd.insert(v[i], k) for k, i in enumerate(hv)]; kd.balance()
        nw = np.zeros((len(o.data.vertices), 17)); P = co(o)
        d = 1 - sst(J['neck'][1] - 0.08, J['neck'][1] + 0.05, P[:, 1]); nw[:, 4] = 1 - d; nw[:, 2] = d
        o.vertex_groups.clear()
        for bi, n in enumerate(BONES):
            g = o.vertex_groups.new(name=n)
            for k in np.nonzero(nw[:, bi] > 0.004)[0]: g.add([int(k)], float(nw[k, bi]), 'REPLACE')
        bpy.data.objects.remove(src); parts['hair'] = o
    elif S.get('hair'):
        z = v[:, 2] - eye[2]; line = eye[1] + (0.062 - 0.75 * np.clip(z - 0.03, 0, 0.13) - 0.25 * np.clip(np.abs(v[:, 0]) - 0.05, 0, 1)) * hs
        ear = (np.abs(v[:, 0]) > 0.071 * hs) & (v[:, 1] < eye[1] + 0.03 * hs) & (z < 0.115 * hs)
        o = mesh_obj('hair', v, faces('body', headW & (v[:, 1] > line) & ~ear & (z > -0.02)), W, HAIR); mod(o, 'SUBSURF', levels=3, render_levels=3); parts['hair'] = o
    if clean:
        fn = dict(mesh_obj=mesh_obj, mod=mod, co=co, nor=nor, setco=setco, drop=drop, boundary=boundary, noise=noise, faces=faces, along=along, wts=wts, BONES=BONES, OTHER=OTHER, G=G); S = S | {'mouth_': mouth}
        gear.build_kit(S, parts, GEAR, v, W, J, eye, hs, fn); gear.headgear(S, parts, GEAR, v, W, J, eye, hs, fn)
        cover |= (W[:, 7] + W[:, 10] > 0.35) | ((arm > 0.5) & (armT > 0.95))                                                      # the game draws the hands, wrapped round whichever gun is held
        if S['kit'].get('hat') and 'hair' in parts and S['hair'] != 'long': P = co(parts['hair']); drop(parts['hair'], P[:, 1] > eye[1] + 0.075 * hs)
        if S['kit'].get('hat') and S.get('hair') == 'long': P = co(parts['hair']); drop(parts['hair'], P[:, 1] > eye[1] + 0.045 * hs)
    if S.get('costume'):                                                                                                     # the horde's specialists: hats, wigs and badges on an ordinary infected
        fn = dict(mesh_obj=mesh_obj, mod=mod, co=co, nor=nor, setco=setco, drop=drop, boundary=boundary, noise=noise, faces=faces, along=along, BONES=BONES, OTHER=OTHER, G=G)
        gear.headgear(S | {'kit': S['costume']}, parts, GEAR, v, W, J, eye, hs, fn)
        if 'hair' in parts and S['costume'].get('hat') not in ('wig', None): P = co(parts['hair']); drop(parts['hair'], P[:, 1] > eye[1] + 0.06 * hs)
    if S.get('only') == 'arms':
        cover |= W[:, 5:11].sum(1) < 0.42
        for k in ('eyes', 'mouth'): bpy.data.objects.remove(parts.pop(k))
    if clean: bpy.data.objects.remove(parts.pop('mouth'))
    drop(body, cover[np.unique(np.concatenate([np.array(f) for f in G['body']]))])
    bpy.data.objects.remove(collider)

    # ---------------------------------------------------------------- high-poly sculpt + paint
    TONE = np.array(S['skin']); wounds = []
    bp = co(body); bn = nor(body); bw = wts(body)
    pool = np.nonzero((bw[:, 4] < 0.3) & (bw[:, 7] + bw[:, 10] < 0.5))[0]
    for k in range(S.get('wounds', 6)): i = rnd.choice(pool); wounds.append((bp[i], rnd.uniform(0.018, 0.05)))
    if S.get('bite', True): s = rnd.choice([-1, 1]); q = mouth + C(s * 0.05, -0.02, 0.045) * hs; i = np.argmin(((bp - q) ** 2).sum(1)); wounds.append((bp[i], 0.03 * hs))
    lumps = []
    for region, count, r0, r1, cond in S.get('lumps', []):
        src = parts.get(region) or body; q = co(src); ok = np.nonzero(cond(q, J))[0]
        for i in rnd.choice(ok, min(count, len(ok)), replace=False): lumps.append((q[i], rnd.uniform(r0, r1)))
    blood_src = [(mouth + C(0, -0.03, -0.01) * hs, 0.05 * hs, 1.0)] + [(w, r * 1.7, 0.8) for w, r in wounds] + [(J['chest'] + C(rnd.uniform(-0.1, 0.1), rnd.uniform(-0.2, 0.05), -0.12), rnd.uniform(0.07, 0.13), S.get('gore', 0.8)) for _ in range(3)] + [(J[k], 0.09, S.get('gore', 0.8)) for k in ('haL', 'haR')]
    def blood(p):
        """Splatter near sources with drips running downwards."""
        b = np.zeros(len(p)); st = p * C(1, 0.16, 1); dr = fbm(st, 75, 3, 5); sp = fbm(p, 34, 4, 9)
        for c, r, k in blood_src:
            d = p - c; below = np.clip(-d[:, 1], 0, None); lat = np.hypot(d[:, 0], d[:, 2]); up = np.clip(d[:, 1], 0, None)
            m = 1 - np.sqrt(lat ** 2 + up ** 2 + (below * 0.42) ** 2) / (r * 1.5)
            b = np.maximum(b, k * sst(0.02, 0.2, m - 0.55 * (1 - np.clip(dr * 0.75 + sp * 0.55, 0, 1)) + 0.12))
        return b
    G0 = S.get('glow'); hi = []
    for key, o in parts.items():
        n0 = len(o.data.polygons); lim = None
        if key in ('body', 'shirt', 'pants', 'dress', 'boots', 'eyes'):
            first = key == 'boots' or (CROWD and key in ('shirt', 'pants', 'dress'))
            if first: cg = topo.coarse(o, dict(FACES=FACES, co=co, wts=wts, BONES=BONES))
            else: cg = o.copy(); cg.data = o.data.copy(); bpy.context.collection.objects.link(cg)
            if key == 'eyes' and not CROWD: mod(cg, 'SUBSURF', levels=1, render_levels=1)
            nc = len(cg.data.vertices)
            if (first and key != 'boots') or key == 'body': topo.loops(cg, J, S['scale'], key == 'dress')
            CAGE[key] = cg
        if key == 'body': mod(o, 'SUBSURF', levels=3, render_levels=3); lim = co(o)[:nc]
        elif key in ('shirt', 'pants', 'dress'):
            mod(o, 'SUBSURF', levels=2, render_levels=2); p = co(o); lim = p[:nc]
            drop(o, cuts(key, o, p)); edge = topo.rim(o); mod(o, 'SOLIDIFY', thickness=0.004, offset=-1, use_rim_only=True)
        elif key in ('eyes', 'mouth'): mod(o, 'SUBSURF', levels=2, render_levels=2)
        if key in CAGE and lim is None: lim = co(CAGE[key])
        p = co(o); n = nor(o); w = wts(o); N = len(p); disp = np.zeros(N); reg = o['region']; spec = np.zeros(N); emit = np.zeros(N); tint = np.ones(N)
        dirt = sst(0.45, 0.75, fbm(p, 7, 4, 60)) * 0.5 + 0.5 * (1 - sst(0.05, 0.5, p[:, 1])) * sst(0.3, 0.6, fbm(p, 14, 3, 61))
        for c, r in lumps:
            d = np.linalg.norm(p - c, axis=1) / r
            if key in S.get('lump_on', ('body', 'shirt')): disp += r * S.get('lump_h', 0.62) * np.sqrt(np.clip(1 - d ** 2, 0, 1)) * (0.8 + 0.4 * noise(p, 40, 3))
        if key == 'body':
            mott = fbm(p, 11, 4, 1); fine = fbm(p, 60, 3, 2); c = TONE * (0.72 + 0.5 * mott)[:, None] * (0.9 + 0.2 * fine)[:, None]
            c = lerp(c, TONE * C(0.72, 0.62, 0.74), 0.55 * sst(0.52, 0.72, fbm(p, 5, 3, 8)))                      # livid patches
            vein = np.maximum(ridge(p + 0.02 * fbm(p, 9, 2, 5)[:, None], 13, 21, 0.035), 0.6 * ridge(p, 27, 22, 0.03)) * sst(0.4, 0.6, fbm(p, 4, 2, 23)) * S.get('veins', 0.6)
            c = lerp(c, C(0.2, 0.2, 0.27), 0.5 * vein); disp += 0.0011 * vein
            disp += 0.0016 * (fbm(p, 38, 3, 31) - 0.5) + 0.0009 * (fbm(p, 130, 2, 32) - 0.5); spec += 0.12 + 0.1 * fine
            hd = sst(0.35, 0.7, w[:, 4])
            for s in ('eyeL', 'eyeR'):                                                                           # sunken, bruised sockets
                d = np.linalg.norm((p - J[s] - C(0, -0.004, -0.012) * hs) * C(0.85, 1.1, 0.7), axis=1) / hs; k = (1 - sst(0.012, 0.034, d)) * hd; c = lerp(c, C(0.13, 0.07, 0.085), 0.86 * k); disp -= 0.0035 * hs * (1 - sst(0.014, 0.03, d)) * hd
            d = np.linalg.norm((p - mouth - C(0, 0, -0.022) * hs) * C(0.8, 1.1, 0.6), axis=1) / hs; k = (1 - sst(0.016, 0.034, d)) * hd; c = lerp(c, C(0.2, 0.05, 0.05), 0.8 * k); spec += 0.4 * k
            inside = hd * (1 - sst(0.0, 0.012 * hs, (mouth[2] - 0.028 * hs) - p[:, 2] + 0.012 * hs)) * (np.linalg.norm((p - mouth) * C(1, 1, 0.5), axis=1) < 0.036 * hs)
            c = lerp(c, C(0.07, 0.01, 0.012), np.clip(inside, 0, 1))
            hand = w[:, 7] + w[:, 10]; 
            for S_ in 'LR':
                for f in range(1, 6): d = np.linalg.norm(p - J[f'f{f}4{S_}'], axis=1); c = lerp(c, C(0.12, 0.09, 0.07), 0.8 * (1 - sst(0.006, 0.02, d)))
            c = lerp(c, C(0.13, 0.1, 0.08), 0.45 * dirt * (0.4 + 0.6 * hand)); tint *= 1 - 0.35 * dirt
            for q, r in wounds:
                jag = r * (0.75 + 0.7 * fbm(p, 55, 3, 71)); d = np.linalg.norm(p - q, axis=1) / jag; k = 1 - sst(0.55, 0.95, d); rim = np.exp(-((d - 1.0) / 0.16) ** 2)
                meat = lerp(np.tile(C(0.2, 0.02, 0.02), (N, 1)), C(0.4, 0.11, 0.08), sst(0.4, 0.7, noise(p * C(1, 0.3, 1), 160, 72)))
                c = lerp(c, meat * (0.45 + 0.55 * np.clip(d, 0, 1))[:, None], k); c = lerp(c, C(0.12, 0.03, 0.04), 0.7 * rim); disp += -0.16 * r * k + 0.0025 * rim + 0.002 * k * noise(p, 220, 73); spec += 0.7 * k; tint *= 1 - k
            if S.get('rot'): c, spec, disp, tint = S['rot'](OPEN, p, c, spec, disp, tint, w, J, hs, eye, mouth, along, noise, fbm, ridge, sst, lerp)
            if S.get('shell'): c, spec, disp, tint = S['shell'](p, c, spec, disp, tint, J, noise, fbm, ridge, sst, lerp)
            if clean: c, spec, disp = gear.clean_skin(p, w, J, eye, mouth, hs, TONE, S['haircol'], S, fbm, noise, sst, lerp); tint *= 0
            if 'paint_skin' in S: c, emit = S['paint_skin'](p, c, emit, J, mouth, hs, sst, fbm, lerp)
        elif key in ('shirt', 'pants', 'dress'):
            weave = 0.5 + 0.5 * np.sin(p[:, 1] * 2600) * np.sin((p[:, 0] + p[:, 2]) * 2600); base = 0.8 + 0.05 * (weave - 0.5) + 0.3 * (fbm(p, 9, 4, 81) - 0.5)
            c = np.tile(C(1, 1, 1), (N, 1)) * base[:, None]; e = boundary(o); c *= (0.72 + 0.28 * sst(0, 5, e))[:, None]; disp += 0.0022 * (1 - sst(1, 4, e)) + 0.0025 * (fbm(p, 42, 3, 82) - 0.5)
            if key == 'pants': fade = sst(0.45, 0.75, fbm(p, 6, 2, 83)); c = c * (0.85 + 0.35 * fade)[:, None]; seam = np.exp(-((p[:, 2] - np.where(p[:, 1] > J['caL'][1], J['thL'][2], J['caL'][2])) / 0.0035) ** 2); c *= (1 - 0.4 * seam)[:, None]; disp += 0.0015 * seam
            if key == 'shirt' and S['shirt'].get('placket'): f = (p[:, 2] < J['chest'][2]) ; pl = f * np.exp(-((np.abs(p[:, 0]) - 0.016) / 0.0022) ** 2); c *= (1 - 0.45 * pl)[:, None]; disp += 0.002 * f * (np.abs(p[:, 0]) < 0.016); bt = f * (np.hypot(p[:, 0], (p[:, 1] % 0.085) - 0.04) < 0.006); c = np.where(bt[:, None], 0.9, c); disp += 0.0025 * bt
            if key == 'shirt' and S['shirt'].get('dots'):                                                  # big polka dots on a staggered grid; the dots keep their own colour
                a = np.arctan2(p[:, 0], -(p[:, 2] - J['chest'][2])) * .17; u = a / .085; q = p[:, 1] / .078; row = np.floor(q); u = u + .5 * (row % 2); dd = np.hypot((u % 1 - .5) * .085, (q % 1 - .5) * .078); on = 1 - sst(.017, .020, dd); hue = np.array([(.75, .05, .05), (.05, .2, .65), (.08, .5, .15)])[((np.floor(u) + row) % 3).astype(int)]; c = lerp(c, hue * base[:, None], on); tint *= 1 - on
            if key == 'shirt' and S['shirt'].get('trim') is not None: sl_ = np.abs(p[:, 0]) > abs(J['uaL'][0]) + .02; aT = np.where(p[:, 0] > 0, along(p, 'uaR', 'haR'), along(p, 'uaL', 'haL')); k = np.maximum(sl_ * (aT > sl - .07), (p[:, 1] > neckY - .03) * 1.); c = lerp(c, np.array(S['shirt']['trim']) * base[:, None], k); tint *= 1 - k
            if key == 'shirt' and S['shirt'].get('stripes'): c *= np.where(((p[:, 1] / 0.034) % 1 < 0.5)[:, None], 1.0, 0.62)
            if key == 'pants' and (S.get('pants') or {}).get('studs'):                                                # a belt with two rows of studs, a chain on the hip
                b = p[:, 1] > waist - 0.05; a = np.arctan2(p[:, 0], -p[:, 2]) * 0.15 / 0.017; q = np.hypot((a % 1 - 0.5) * 0.017, ((p[:, 1] - waist) % 0.018) - 0.009) < 0.0052; c = np.where(b[:, None], np.where(q[:, None], 0.62, 0.035), c); tint = np.where(b, 0, tint); disp += 0.004 * (b & q); spec += 0.7 * (b & q)
            if key == 'shirt' and S['shirt'].get('cuffs'):                                                            # red and black hoops from the elbow down
                aT = np.where(p[:, 0] > 0, along(p, 'uaR', 'haR'), along(p, 'uaL', 'haL')); k = (np.abs(p[:, 0]) > abs(J['uaL'][0]) + .02) & (aT > .50); c = np.where(k[:, None], np.where(((aT * 13) % 1 < .5)[:, None], C(.30, .022, .032), C(.030, .028, .034)) * base[:, None] * 1.2, c); tint = np.where(k, 0, tint)
            if key == 'shirt' and S['shirt'].get('print'):                                                            # a cracked white skull with crosses for eyes across the chest
                f = p[:, 2] < J['chest'][2]; x = p[:, 0]; y = p[:, 1] - J['chest'][1] + .02; inside = (np.hypot(x / .062, (y - .012) / .055) < 1) | ((np.abs(x) < .034) & (y < -.02) & (y > -.068)); X_ = np.minimum(np.abs(np.abs(np.abs(x) - .026) - np.abs(y - .010)), 9) < .0052; eyes_ = X_ & (np.hypot(np.abs(x) - .026, y - .010) < .019); teeth = (y < -.036) & (np.abs((x / .0115 + .5) % 1 - .5) < .13); nose_ = np.hypot(x / .008, (y + .018) / .010) < 1
                k = f & inside & ~eyes_ & ~teeth & ~nose_ & (fbm(p, 60, 3, 93) > .40); c = np.where(k[:, None], C(.62, .60, .56) * base[:, None], c); tint = np.where(k, 0, tint)
            if key in ('shirt', 'dress') and S.get('coat'):                                                           # trench coat: lapels, two rows of buttons, a storm flap, a belt, a vent up the back
                f = p[:, 2] < J['chest'][2]; y0 = J['pelvis'][1] + 0.10; t_ = np.clip((p[:, 1] - y0) / (J['neck'][1] - y0), 0, 1); ax_ = np.abs(p[:, 0] - .012); lap = f & (p[:, 1] > y0 + .06) & (ax_ < .055 + .11 * t_) & (np.abs(p[:, 0]) < .19); line = f & (np.abs(ax_ - (.055 + .11 * t_)) < .003) & (p[:, 1] > y0 + .06)
                c = np.where(lap[:, None], c * 1.18, c); c = np.where(line[:, None], c * .45, c); disp += .005 * lap; bt = f & (np.hypot(ax_ - .085, ((p[:, 1] - y0) % .11) - .055) < .011) & (p[:, 1] < y0 + .16) & (key == 'shirt'); c = np.where(bt[:, None], C(.05, .035, .025), c); tint = np.where(bt, 0, tint); disp += .005 * bt; spec += .5 * bt
                belt = np.abs(p[:, 1] - J['pelvis'][1] - .075) < .024; c = np.where(belt[:, None], c * .62, c); disp += .007 * belt; bk = belt & f & (np.abs(p[:, 0] - .05) < .026) & ~(np.abs(p[:, 0] - .05) < .017); c = np.where(bk[:, None], C(.45, .40, .28), c); tint = np.where(bk, 0, tint); spec += .7 * bk
                flap = (~f) & (np.abs(p[:, 1] - J['chest'][1] + .10 + .05 * np.cos(p[:, 0] * 9)) < .003); vent = (~f) & (np.abs(p[:, 0]) < .003) & (key == 'dress'); c = np.where((flap | vent)[:, None], c * .4, c); wet_ = sst(.5, .75, fbm(p * C(1, .25, 1), 9, 4, 94)); c *= (1 - .45 * wet_)[:, None]; spec += .16 + .2 * wet_
            if clean:
                tint *= 0
                c, spec, disp = outfits.paint(S, key, p, c, spec, disp, J, crotch, along, noise, fbm, sst, lerp)
            c = lerp(c, C(0.17, 0.13, 0.1), (0.2 if clean else 0.62) * dirt); tint *= 1 - 0.55 * dirt; spec += 0.03
            slash = np.zeros(N)
            for k in range(S.get('slashes', 3)):
                i = rnd.integers(N); a = rnd.uniform(-0.9, 0.9); d = p - p[i]; u = d[:, 0] * math.cos(a) + d[:, 1] * math.sin(a); q = -d[:, 0] * math.sin(a) + d[:, 1] * math.cos(a) + 0.008 * (noise(p, 60, 91) - 0.5)
                slash = np.maximum(slash, (np.abs(d[:, 2]) < 0.09) * (np.abs(u) < 0.055) * (1 - sst(0.35, 1.0, np.abs(q) / (0.0085 * np.sqrt(np.clip(1 - (u / 0.055) ** 2, 0, 1)) + 1e-5))))
            for q, r, kind in OPEN:                                                                               # what has soaked into the cloth round a hole, and run down it
                if kind in ('jaw', 'skull'): continue
                rel = (p - q) / (r + 0.02); rel[:, 1] = np.where(rel[:, 1] < 0, rel[:, 1] * 0.45, rel[:, 1]); k = 1 - sst(0.98, 1.42, np.linalg.norm(rel, axis=1) + 0.9 * (fbm(p * C(1, 0.3, 1), 26, 3, 421) - 0.5)); c = lerp(c, lerp(np.tile(C(0.050, 0.014, 0.010), (N, 1)), C(0.115, 0.018, 0.012), fbm(p, 18, 3, 422)), 0.97 * k); tint *= 1 - 0.97 * k; spec += 0.3 * k
            c = lerp(c, C(0.16, 0.03, 0.03), slash); tint *= 1 - slash; disp -= 0.004 * slash; spec += 0.4 * slash
        elif key == 'boots':
            c = np.tile(C(0.16, 0.12, 0.09), (N, 1)) * (0.7 + 0.6 * fbm(p, 18, 3, 95))[:, None]; sole = 1 - sst(0.022, 0.028, p[:, 1]); c = lerp(c, C(0.06, 0.06, 0.06), sole); f = p[:, 2] - np.where(p[:, 0] > 0, J['ftR'][2], J['ftL'][2])
            x = p[:, 0] - np.where(p[:, 0] > 0, 1, -1) * abs(J['ftL'][0]) + 0 * f; lace = (n[:, 1] > 0.35) * (f < -0.015) * (f > -0.1) * (np.abs(np.sin(f * 330)) > 0.72); c = lerp(c, C(0.5, 0.46, 0.38), 0.8 * lace); disp += 0.0022 * lace + 0.002 * (fbm(p, 50, 3, 96) - 0.5); c = lerp(c, C(0.2, 0.15, 0.11), 0.6 * dirt); spec += 0.25; tint *= 0
            if S.get('shoes') == 'skate':                                                                                 # canvas skate shoes: thick white rubber, a checked side, fat laces
                sole = 1 - sst(0.030, 0.034, p[:, 1]); chk = ((np.floor(f / 0.013) + np.floor(p[:, 1] / 0.013)) % 2 == 0) & (n[:, 1] < 0.55) & (f > -0.03); c = np.tile(C(.030, .028, .034), (N, 1)) * (0.8 + 0.4 * fbm(p, 30, 3, 95))[:, None]; c = np.where((chk & (sole < .5))[:, None], C(.50, .48, .44), c); c = lerp(c, C(.55, .53, .48), sole); c = np.where(((sole > .5) & (np.abs(p[:, 1] - .024) < .0025))[:, None], C(.30, .02, .03), c)
                fat = (n[:, 1] > 0.35) * (f < -0.015) * (f > -0.1) * (np.abs(np.sin(f * 210)) > 0.55); c = lerp(c, C(.58, .56, .50), .9 * fat); c = lerp(c, C(0.16, 0.12, 0.09), 0.65 * dirt)
        elif key in GEAR:
            g = GEAR[key]; soft = g.get('cloth') or g.get('molle'); base = 0.82 + 0.36 * (fbm(p, 16, 4, 171) - 0.5) + (0.1 * (np.sin(p[:, 1] * 2200) * np.sin((p[:, 0] + p[:, 2]) * 2200)) if soft else 0)
            c = np.array(g['col']) * base[:, None]; disp += (0.0016 if soft else 0.0004) * (fbm(p, 45, 3, 172) - 0.5)
            if g.get('knitv'): r = np.sin(p[:, 0] * 900); c = c * (0.85 + 0.2 * r)[:, None]; disp += 0.0008 * r
            if g.get('molle'): m = (np.sin(p[:, 1] / 0.034 * math.tau) > 0.15); c = c * np.where(m, 1.12, 0.72)[:, None]; stitch = np.abs(((np.arctan2(p[:, 0], -(p[:, 2] - J['chest'][2])) * 0.16) % 0.036) - 0.018) < 0.0016; c = np.where((m & stitch)[:, None], c * 0.55, c); disp += 0.0016 * m
            if g.get('knit'): r = np.sin(np.arctan2(p[:, 0], p[:, 2] - J['head'][2]) * 60); c = c * (0.85 + 0.2 * r)[:, None]; disp += 0.0008 * r
            if g.get('strands'): st_ = noise(p * C(1, 0.06, 1), 420, 173); c = np.array(g['col']) * (0.6 + 1.0 * st_)[:, None]; disp += 0.002 * st_
            t = g.get('tint', 0); tint = tint * t * (1 - 0.3 * dirt); emit += g.get('emit', 0); spec += g.get('spec', 0.05); c = lerp(c, C(0.17, 0.14, 0.11), (0.12 if t else 0.35) * dirt)
        elif key == 'hair':
            st = p.copy(); ang = np.arctan2(p[:, 0], p[:, 2] - J['head'][2]) if S['hair'] != 'long' else None
            q = np.stack([ang * 0.09 if ang is not None else p[:, 0], p[:, 1] * 0.07, np.linalg.norm(p[:, [0, 2]] - J['head'][[0, 2]], axis=1) if ang is not None else p[:, 2]], 1)
            clump = fbm(q, 90, 3, 101); strand = noise(q, 700, 102); disp += (0.004 + 0.012 * clump + 0.0025 * strand) * hs * (1 if S['hair'] != 'long' else 0.8)
            if S['hair'] != 'long': disp *= sst(0, 9, boundary(o) * 1.6 + 1)
            c = np.tile(C(1, 1, 1), (N, 1)) * (0.45 + 0.55 * clump + 0.25 * (strand - 0.5))[:, None]; c = lerp(c, C(0.12, 0.09, 0.07), 0.35 * dirt); spec += 0.22; 
        elif key == 'eyes':
            c = np.tile(C(0.62, 0.58, 0.46), (N, 1)); near = np.where(p[:, 0] > 0, 1, 0)[:, None]; ce = np.where(near, J['eyeR'], J['eyeL']); f = np.linalg.norm((p - ce)[:, :2], axis=1) / hs; front = p[:, 2] < ce[:, 2]
            iris = front * (1 - sst(0.0052, 0.0062, f)); c = lerp(c, np.array(S.get('iris', (0.5, 0.55, 0.52))), iris); c = lerp(c, C(0.05, 0.04, 0.04), front * (1 - sst(0.0016, 0.0024, f)) * S.get('pupil', 0.8)); c = lerp(c, C(0.45, 0.06, 0.05), 0.75 * sst(0.0065, 0.012, f) * sst(0.35, 0.6, noise(p, 420, 111))); spec += 0.9; tint *= 0
            if S.get('eyeglow'): c = lerp(c, np.array(S['eyeglow']), 0.9 * (1 - sst(0.006, 0.0085, f))); emit += (1 - sst(0.005, 0.0085, f)) * front
        elif key == 'mouth':
            teeth = np.linalg.norm(p - mouth, axis=1) < 1; tongue = np.abs(p[:, 0]) < 0; c = np.tile(C(0.95, 0.84, 0.58), (N, 1)) * (0.6 + 0.6 * noise(p * C(1, 0.2, 1), 230, 121))[:, None]; gum = sst(0.006, 0.013, np.abs(p[:, 1] - mouth[1]) / hs); c = lerp(c, C(0.25, 0.05, 0.05), 0.8 * gum); spec += 0.6; tint *= 0
            if G0 is not None: c = lerp(c, np.array(G0), 0.75); emit += 0.8
        if clean and key == 'eyes': c = lerp(np.tile(C(0.86, 0.84, 0.8), (N, 1)), np.array(S['iris']), iris); c = lerp(c, C(0.02, 0.02, 0.02), front * (1 - sst(0.0021, 0.0027, f)))
        if key == 'boots' and S.get('bootcol'): c = c * np.array(S['bootcol'])
        if key == 'hair' and clean: c = c * np.array(S['haircol']) * 1.25; tint *= 0
        if key != 'eyes' and not clean:
            b = blood(p) * {'hair': 0.5, 'mouth': 0.3}.get(key, 1); fresh = sst(0.4, 0.8, fbm(p, 20, 3, 131)); bc = lerp(np.tile(C(0.07, 0.016, 0.013), (N, 1)), C(0.135, 0.01, 0.01), fresh)
            c = lerp(c, bc, 0.93 * b); tint *= 1 - b; spec += b * (0.15 + 0.45 * fresh)
        if lumps and key in S.get('lump_on', ('body', 'shirt')):
            k = np.zeros(N)
            for q, r in lumps: k = np.maximum(k, 1 - sst(0.55, 1.0, np.linalg.norm(p - q, axis=1) / r))
            c = lerp(c, np.array(S['lump_col']) * (0.65 + 0.6 * fbm(p, 50, 3, 141))[:, None], 0.92 * k); tint *= 1 - k; spec += 0.45 * k; emit += S.get('lump_glow', 0) * k * sst(0.5, 0.8, fbm(p, 30, 2, 142))
        if key == 'hair': c = c * .62                                                                           # under the cards: what is seen between the strands
        if key in CAGE: topo.settle(CAGE[key], lim, p, p + n * disp[:, None], edge if key in ('shirt', 'pants', 'dress') else [], (lambda q, key=key, o=o: cuts(key, o, q)) if key in ('shirt', 'pants', 'dress') else None)
        setco(o, p + n * disp[:, None]); attr(o, 'col', c); attr(o, 'msk', np.stack([tint, spec, emit], 1)); hi.append(o)

    # ---------------------------------------------------------------- low-poly: decimate each part to its own budget, unwrap, pack
    poly = S.get('poly', 1.5); B = {'body': 3600, 'shirt': 1500, 'pants': 1300, 'dress': 900, 'boots': 420, 'eyes': 96, 'mouth': 200, 'hair': 1100 if S.get('hair') == 'long' else 620} | S.get('budget', {}); B = {k: int(n * (1 if k in ('eyes', 'mouth') else poly)) for k, n in B.items()}; lows = []
    for ki, (key, o) in enumerate(parts.items()):
        o['key'] = ki
        if key in CAGE: l = CAGE[key]; l.name = 'low_' + key
        else: l = o.copy(); l.data = o.data.copy(); bpy.context.collection.objects.link(l); l.name = 'low_' + key
        if key in CAGE: pass
        elif key == 'body':                                                                          # keep the density where people look: face and hands
            w = wts(l); g = l.vertex_groups.new(name='dens'); keep = 1 - 0.8 * np.clip(w[:, 4] + 0.6 * (w[:, 7] + w[:, 10]), 0, 1)
            for i in range(len(keep)): g.add([i], float(keep[i]), 'REPLACE')
            tris = sum(len(p.vertices) - 2 for p in l.data.polygons); mod(l, 'DECIMATE', ratio=min(1, B[key] / tris), vertex_group='dens', vertex_group_factor=1.0); l.vertex_groups.remove(l.vertex_groups['dens']); n = len(l.data.polygons); (mod(l, 'DECIMATE', ratio=B[key] / n) if n > B[key] * 1.15 else None)
        else:
            tris = sum(len(p.vertices) - 2 for p in l.data.polygons); mod(l, 'DECIMATE', ratio=min(1, (B.get(key) or (GEAR[key].get('tris') or 0) * 1.6 or {'cuffs': 260, 'band': 160}.get(key) or (220 if key.startswith('strap') else 140)) / tris))
        mod(l, 'TRIANGULATE'); print('  ', key, len(o.data.polygons), '->', len(l.data.polygons)); l.data.shade_smooth(); active(l); l.data.uv_layers.new(name='uv')
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.004); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
        uv = np.empty(len(l.data.loops) * 2, np.float32); l.data.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        ti = np.array([p.vertices[:] for p in l.data.polygons]); lt = np.array([p.loop_indices[:] for p in l.data.polygons]); P = co(l)
        a3 = np.linalg.norm(np.cross(P[ti[:, 1]] - P[ti[:, 0]], P[ti[:, 2]] - P[ti[:, 0]]), axis=1).sum(); e1, e2 = uv[lt[:, 1]] - uv[lt[:, 0]], uv[lt[:, 2]] - uv[lt[:, 0]]; a2 = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum()
        k = math.sqrt(a3 / max(a2, 1e-9)); scale = np.full(len(uv), k)
        if key == 'body': hw = wts(l)[:, 4]; hl = np.array([x.vertex_index for x in l.data.loops]); isl = hw[ti].mean(1) > 0.5; scale[lt[isl].ravel()] *= 1.0
        uv *= (scale * {'body': 1.0, 'eyes': 2.2, 'mouth': 1.3, 'hair': 0.95, 'boots': 0.7, 'pants': 0.8, 'shirt': 0.95, 'dress': 0.8}.get(key, 0.8))[:, None]; l.data.uv_layers[0].data.foreach_set('uv', uv.ravel())
        a = l.data.attributes.new('region', 'INT', 'POINT'); a.data.foreach_set('value', np.full(len(l.data.vertices), 5 if key == 'eyes' else o['region'], np.int32))
        a = l.data.attributes.new('part', 'INT', 'POINT'); a.data.foreach_set('value', np.full(len(l.data.vertices), ki, np.int32))
        fl = np.zeros((len(P), 3)); lw = wts(l)                                                               # how loosely it hangs: from the hips (x), from the head (y)
        if key == 'dress': fl[:, 0] = sst(J['pelvis'][1] + .02, J['pelvis'][1] - .55 * S['scale'], P[:, 1])
        if key == 'shirt': fl[:, 0] = .22 * (1 - sst(hem, hem + .14, P[:, 1])) * (lw[:, 5:11].sum(1) < .2)
        if key == 'hair' and S['hair'] == 'long': fl[:, 1] = .55 * (1 - sst(P[:, 1].min(), eye[1] + .02 * hs, P[:, 1]))
        if key == 'beard': fl[:, 1] = .35 * sst(mouth[1] - .03 * hs, mouth[1] - .13 * hs, P[:, 1])
        topo.put(l.data, 'loose', fl); lows.append(l)
        if key in ('hair', 'beard'):
            kd = 'beard' if key == 'beard' else S['hair']; n_ = {'short': 620, 'long': 380, 'beard': 300}[kd]; bl = (S.get('kit') or {}).get('beard', {}).get('len', .02)
            CARDS += topo.cards(kd, P, ti, lw, J, eye, hs, int(n_ * (.42 if CROWD else 1)), S.get('seed', 1), *{'short': (.036, .012 if not CROWD else .017), 'long': (.150, .019 if not CROWD else .027), 'beard': (.012 + bl * .9, .011)}[kd])
    active(lows[0], *lows); bpy.ops.object.join(); low = bpy.context.view_layer.objects.active
    # islands on the face get extra texels, then everything is packed together
    import bmesh
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bm = bmesh.from_edit_mesh(low.data); uvl = bm.loops.layers.uv[0]; dl = bm.verts.layers.deform.active; seen = set()
    for f in bm.faces:
        if f.index in seen: continue
        st = [f]; isl = []; seen.add(f.index)
        while st:
            q = st.pop(); isl.append(q)
            for lp in q.loops:
                for l2 in lp.edge.link_loops:
                    if l2.face.index in seen: continue
                    a, b = (lp[uvl].uv, lp.link_loop_next[uvl].uv), (l2.link_loop_next[uvl].uv, l2[uvl].uv)
                    if (a[0] - b[0]).length < 1e-5 and (a[1] - b[1]).length < 1e-5: seen.add(l2.face.index); st.append(l2.face)
        h = np.mean([lp.vert[dl].get(4, 0) for q in isl for lp in q.loops]); front = np.mean([q.normal[2] for q in isl])
        if h > 0.5:
            k = 1.7 if front < 0.35 else 1.25
            for q in isl:
                for lp in q.loops: lp[uvl].uv *= k
    bmesh.update_edit_mesh(low.data); bpy.ops.uv.pack_islands(margin=0.003, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
    pairs = []
    lowp = []
    for h in hi:
        k = h['key']
        if list(parts)[k] not in CAGE and list(parts)[k] not in ('hair', 'beard'): continue                # small hard things: the whole figure's bake is good enough
        q = low.copy(); q.data = low.data.copy(); bpy.context.collection.objects.link(q); part = np.empty(len(q.data.vertices), np.int32); q.data.attributes['part'].data.foreach_get('value', part); drop(q, part != k); d = h.copy(); d.data = h.data.copy(); bpy.context.collection.objects.link(d); lowp.append((q, d))
    active(hi[0], *hi); bpy.ops.object.join(); high = bpy.context.view_layer.objects.active
    print(f'{name}: high {len(high.data.polygons)} faces, low {len(low.data.polygons)} tris, sculpt {time.time() - t0:.0f}s', flush=True)

    # ---------------------------------------------------------------- bake
    m = bpy.data.materials.new('hi'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); at = nt.nodes.new('ShaderNodeAttribute'); em = nt.nodes.new('ShaderNodeEmission'); ou = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(at.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs[0], ou.inputs['Surface']); high.data.materials.clear(); high.data.materials.append(m)
    for _, d in lowp: d.data.materials.clear(); d.data.materials.append(m); d.hide_render = True
    ml = bpy.data.materials.new('lo'); ml.use_nodes = True; im = ml.node_tree.nodes.new('ShaderNodeTexImage'); ml.node_tree.nodes.active = im; low.data.materials.clear(); low.data.materials.append(ml)
    for q, _ in lowp: q.data.materials.clear(); q.data.materials.append(ml); q.hide_render = True
    for p in (*high.data.polygons,): p.material_index = 0
    sc = bpy.context.scene; bk = sc.render.bake; bk.use_selected_to_active = True; bk.cage_extrusion = 0.012; bk.max_ray_distance = 0.03; bk.margin = 6; bk.normal_space = 'OBJECT'; bk.normal_r, bk.normal_g, bk.normal_b = 'POS_X', 'POS_Y', 'POS_Z'
    sc.world.light_settings.distance = 0.22
    hits = {}                                                                                  # where each part's own sculpt was met: found with the normals, which are never black
    def bake(kind, layer=None, samples=1, own=True):
        i = bpy.data.images.new('b', SIZE, SIZE, float_buffer=True, is_data=True); im.image = i
        if layer: at.attribute_name = layer
        sc.cycles.samples = samples; active(low, high); bpy.context.view_layer.objects.active = low; bpy.ops.object.bake(type=kind)
        a = np.empty(SIZE * SIZE * 4, np.float32); i.pixels.foreach_get(a); a = a.reshape(SIZE, SIZE, 4)
        if own:
            high.hide_render = low.hide_render = True
            if kind == 'AO':
                for _, d in lowp: d.hide_render = False                                                       # everything shades everything, but each part is measured on its own surface
            for z, (q, d) in enumerate(lowp):
                q.hide_render = d.hide_render = False; active(q, d); bpy.context.view_layer.objects.active = q; bpy.ops.object.bake(type=kind); b = np.empty(SIZE * SIZE * 4, np.float32); i.pixels.foreach_get(b); b = b.reshape(SIZE, SIZE, 4); hits.setdefault(z, b[..., :3].sum(2) > .05); k = hits[z]; a[k] = b[k]; q.hide_render = True; d.hide_render = kind != 'AO'
            for _, d in lowp: d.hide_render = True
            high.hide_render = low.hide_render = False
        bpy.data.images.remove(i); return a[::-1, :, :3]
    nrm, col, msk, ao = bake('NORMAL', None, 4), bake('EMIT', 'col', 4), bake('EMIT', 'msk', 4), bake('AO', None, 24)
    ao = ao[..., :1]; col = col * (0.90 + 0.10 * ao); msk = np.concatenate([msk, np.clip(ao, .06, 1)], 2)                       # no shadows in the colour: they go in the mask's fourth channel, and only dim the light that comes from everywhere
    from PIL import Image
    os.makedirs(OUT, exist_ok=True); files = {}
    for ext, a, q in (('c', col, 88 if clean else 82), ('n', nrm, 88 if clean else 80), ('m', msk, 74)):
        im8 = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)); im8 = im8 if ext != 'm' else im8.resize((SIZE // 2, SIZE // 2), Image.LANCZOS); im8.save(f'{OUT}/{name}.{ext}.webp', quality=q, method=6, **({'alpha_quality': 80, 'exact': True} if ext == 'm' else {}))

    # ---------------------------------------------------------------- export (near + far mesh sharing one texture set)
    lods = [low]
    for q, d in lowp: bpy.data.objects.remove(q); bpy.data.objects.remove(d)
    full = len(low.data.polygons); src = co(low); reg0 = np.empty(len(src), np.int32); low.data.attributes['region'].data.foreach_get('value', reg0); ok = reg0 != 5; SK = topo.tree(src[ok]); SD = [topo.vec(low.data, f'd{k}')[ok] for k in range(4)]; SL = topo.vec(low.data, 'loose')[ok]; near = CROWD and .62 or .34
    for ratio in (min(near, 7000 / full), min(.16, 2300 / full)): far = low.copy(); far.data = low.data.copy(); bpy.context.collection.objects.link(far); mod(far, 'DECIMATE', ratio=ratio); mod(far, 'TRIANGULATE'); lods.append(far)
    lo, hiB = None, None; meta = {'lods': []}; blob = b''; P0 = co(low); lo = P0.min(0) - 1e-4; CP = topo.card_rows(CARDS, 3, 1.9)[0] if CARDS else P0; CQ = topo.card_rows(CARDS)[0] if CARDS else P0; lo = np.minimum(lo, np.minimum(CP.min(0), CQ.min(0)) - 1e-4); ext = (np.maximum(P0.max(0), np.maximum(CP.max(0), CQ.max(0))) + 1e-4 - lo).max()
    for o in lods:
        me = o.data; P = co(o); w = wts(o); reg = np.empty(len(P), np.int32); me.attributes['region'].data.foreach_get('value', reg)
        vi = np.array([l.vertex_index for l in me.loops]); uv = np.empty(len(vi) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); uv[:, 1] = 1 - uv[:, 1]
        qp = np.clip(np.round((P - lo) / ext * 65535), 0, 65535).astype(np.uint16); qu = np.clip(np.round(uv * 65535), 0, 65535).astype(np.uint16)
        top = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top, 1); tw /= np.maximum(tw.sum(1, keepdims=True), 1e-6); qw = np.floor(tw * 255 + 0.5).astype(int); qw[:, 0] += 255 - qw.sum(1)
        rec = np.zeros(len(vi), dtype=[('p', '<u2', 3), ('r', '<u2'), ('uv', '<u2', 2), ('j', 'u1', 4), ('w', 'u1', 4)]); rec['p'] = qp[vi]; rec['r'] = reg[vi]; rec['uv'] = qu; rec['j'] = top[vi]; rec['w'] = np.clip(qw, 0, 255)[vi]
        # the second set of bytes: four face shapes, and how thin (w of the first), how loose from the head (second) and from the hips (third) each vertex is
        ni = np.array([SK.find(q)[1] for q in P]); ex = np.zeros((len(P), 16)); ey = reg != 5
        for k, (_, rg, _) in enumerate(topo.SHAPES): ex[:, k * 4:k * 4 + 3] = SD[k][ni] / (rg * S['scale']) * ey[:, None]
        ex[:, 3] = topo.thin(P, w, J, eye, hs) * (reg == 0); ex[:, 7] = SL[ni, 1]; ex[:, 11] = SL[ni, 0]; ex = np.round(np.clip(ex, -1, 1) * 127).astype(np.int8)
        rec2 = np.zeros(len(vi), dtype=rec.dtype.descr + [('x', 'i1', 16)]); [rec2.__setitem__(k, rec[k]) for k in rec.dtype.names]; rec2['x'] = ex[vi]; rec = rec2
        uniq, inv = np.unique(rec, return_inverse=True); loops = np.array([p.loop_indices[:] for p in me.polygons]); idx = inv.ravel()[loops].astype(np.uint32);
        if CARDS and o is not lods[2]:
            cp, cu, cw, cf, ct = topo.card_rows(CARDS, *((1, 1.0) if o is low else (3, 1.9))); rc = np.zeros(len(cp), dtype=rec.dtype); tp = np.argsort(-cw, 1)[:, :4]; t4 = np.take_along_axis(cw, tp, 1); t4 /= t4.sum(1, keepdims=True); q4 = np.floor(t4 * 255 + .5).astype(int); q4[:, 0] += 255 - q4.sum(1)
            rc['p'] = np.clip(np.round((cp - lo) / ext * 65535), 0, 65535); rc['r'] = 6; rc['uv'] = np.round(cu * 65535); rc['j'] = tp; rc['w'] = np.clip(q4, 0, 255); ci = np.array([SK.find(q)[1] for q in cp]); xx = np.zeros((len(cp), 16)); beard = cp[:, 1] < mouth[1] + .03 * hs
            for k in (0, 1, 2): xx[:, k * 4:k * 4 + 3] = SD[k][ci] / (topo.SHAPES[k][1] * S['scale'])
            xx[:, 7] = np.clip(SL[ci, 1] + cf * (.5 if S.get('hair') == 'long' else .14), 0, 1); rc['x'] = np.round(np.clip(xx, -1, 1) * 127); idx = np.concatenate([idx, (ct + len(uniq)).astype(np.uint32)]); uniq = np.concatenate([uniq, rc])
        assert len(uniq) < 65535, len(uniq); idx = idx.astype(np.uint16)
        ib = idx.tobytes(); ib += b'\0' * (-len(ib) % 4); meta['lods'].append({'v': len(blob), 'nv': len(uniq), 'i': len(blob) + len(uniq) * rec.dtype.itemsize, 'ni': int(idx.size)}); blob += uniq.tobytes() + ib
    open(f'{OUT}/{name}.bin', 'wb').write(blob)
    meta |= {'min': [round(float(x), 5) for x in lo], 'ext': round(float(ext), 5), 'j': {k: [round(float(x), 4) for x in J[k]] for k in ('pelvis', 'spine', 'chest', 'neck', 'head', 'headTop', 'uaL', 'laL', 'haL', 'uaR', 'laR', 'haR', 'thL', 'caL', 'ftL', 'thR', 'caR', 'ftR', 'toeL', 'toeR', 'eyeL', 'eyeR')}, 'f': round(float(S['scale']), 4), 'hs': round(float(hs), 4), 'hair': [round(float(x) * 1.25, 4) for x in S['haircol']] if clean else [.8, .8, .8], 'iris': [round(float(x), 4) for x in S['iris']] if clean else None, 'stride': 36}
    import fcntl; lk = open(f'{TMP}/models.lock', 'w'); fcntl.flock(lk, fcntl.LOCK_EX)
    fn = f'{OUT}/models.json'; allm = json.load(open(fn)) if os.path.exists(fn) else {}; allm[name] = meta; json.dump(dict(sorted(allm.items())), open(fn, 'w'), separators=(',', ':'))
    lk.close()
    if os.environ.get('ART_BLEND'): bpy.ops.wm.save_as_mainfile(filepath=f'{TMP}/{name}.blend')
    preview(name, low, col, nrm); print(f'{name}: done {time.time() - t0:.0f}s  tris ' + '/'.join(str(l['ni'] // 3) for l in meta['lods']) + '  ' + ' '.join(f'{e} {os.path.getsize(f"{OUT}/{name}.{e}") // 1024}K' for e in ('bin', 'c.webp', 'n.webp', 'm.webp')), flush=True)

def preview(name, low, col, nrm):
    """Render the finished low-poly model with its baked maps, front three-quarter and face."""
    for o in list(bpy.data.objects):
        if o is not low: bpy.data.objects.remove(o)
    low.data.materials.clear(); m = bpy.data.materials.new('p'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; low.data.materials.append(m)
    def img(a):
        i = bpy.data.images.new('i', SIZE, SIZE, float_buffer=True, is_data=True); i.pixels.foreach_set(np.concatenate([a[::-1], np.ones((SIZE, SIZE, 1), np.float32)], 2).astype(np.float32).ravel()); t = nt.nodes.new('ShaderNodeTexImage'); t.image = i; return t
    nt.links.new(img(np.clip(col, 0, 1) ** 1.8).outputs[0], b.inputs['Base Color']); nm = nt.nodes.new('ShaderNodeNormalMap'); nm.space = 'OBJECT'; nt.links.new(img(nrm * [1, 1, 1]).outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal']); b.inputs['Roughness'].default_value = 0.6
    sc = bpy.context.scene; sc.cycles.samples = 10; sc.world.color = (0.12, 0.13, 0.16); sc.render.resolution_x = 460; sc.render.resolution_y = 640; sc.view_settings.view_transform = 'Standard'
    for e, r in ((3.2, (-0.7, 2.6, 0)), (1.2, (0.4, 4.3, 0))): l = bpy.data.lights.new('s', 'SUN'); l.energy = e; lo = bpy.data.objects.new('s', l); lo.rotation_euler = r; bpy.context.collection.objects.link(lo)
    from mathutils import Vector
    top = co(low)[:, 1].max(); c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o); sc.camera = o
    for tag, pos, at, lens in (('full', (1.3, top * 0.62, -4.4), (0, top * 0.5, 0), 62 * 1.75 / top), ('face', (0.32, top - 0.05, -1.3), (0, top - 0.17, 0), 85)):
        o.location = pos; d = Vector(at) - Vector(pos); z = -d.normalized(); x = Vector((0, 1, 0)).cross(z).normalized(); y = z.cross(x); from_m = __import__('mathutils').Matrix((x, y, z)).transposed(); o.rotation_euler = from_m.to_euler(); c.lens = lens
        sc.render.filepath = f'{TMP}/{name}_{tag}.png'; bpy.ops.render.render(write_still=True)

if __name__ == '__main__':
    from specs import SURVIVORS
    ALL = SPECS | SURVIVORS
    for n in (sys.argv[1:] or ALL): build(n, ALL[n])
