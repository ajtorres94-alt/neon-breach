"""Turns our own models into standard .glb files with physically based maps: python3 art/to_glb.py op_teacher rifle -> client/glb/<name>.glb
Everything goes out through Blender's own glTF exporter, so client/glb.js is tested against what other tools write: albedo (sRGB), tangent-space normals, occlusion / roughness / metal, tangents, and for characters a 17-bone skin."""
import json, math, os, sys, tempfile
import numpy as np, bpy
HERE = os.path.dirname(os.path.abspath(__file__)); M = os.path.join(HERE, '..', 'client', 'models'); OUT = os.path.join(HERE, '..', 'client', 'glb'); SIZE = int(os.environ.get('GLB_SIZE', 1024))
NAMES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uaL', 'laL', 'haL', 'uaR', 'laR', 'haR', 'thL', 'caL', 'ftL', 'thR', 'caR', 'ftR']; UP = dict(spine='pelvis', chest='spine', neck='chest', head='neck', uaL='chest', laL='uaL', haL='laL', uaR='chest', laR='uaR', haR='laR', thL='pelvis', caL='thL', ftL='caL', thR='pelvis', caR='thR', ftR='caR')

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 4; s.render.bake.margin = 8
def active(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def mesh(name, P, T, uv=None, N=None):
    m = bpy.data.meshes.new(name); T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; m.from_pydata(P.tolist(), [], T.tolist()); m.shade_smooth(); o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o)
    if uv is not None: m.uv_layers.new(name='uv').data.foreach_set('uv', uv[T.ravel()].astype(np.float32).ravel())
    if N is not None: m.normals_split_custom_set_from_vertices(N.tolist())
    return o
def image(name, a=None, colour=False, alpha=False):
    i = bpy.data.images.new(name, SIZE, SIZE, alpha=alpha, is_data=not colour); i.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    if a is not None: i.pixels.foreach_set(np.concatenate([a[::-1, :, :3], np.ones((SIZE, SIZE, 1))], 2).astype(np.float32).ravel())
    i.update(); return i
def onfile(i, ext):
    """Through a file, so that the exporter keeps the format: pictures as JPEG, the one that is cut out as PNG."""
    i.file_format = 'PNG' if ext == 'png' else 'JPEG'; f = f'{tempfile.mkdtemp()}/{i.name}.{ext}'; i.filepath_raw = f; i.save(quality=90) if ext != 'png' else i.save(); q = bpy.data.images.load(f); q.colorspace_settings.name = i.colorspace_settings.name; return q
def read(f):
    from PIL import Image
    im = Image.open(f'{M}/{f}'); return np.asarray(im.resize((SIZE, SIZE), Image.LANCZOS)).astype(np.float32) / 255
def soften(c, k): g = (c * np.array([.3, .59, .11])).sum(-1, keepdims=True); return c + (g - c) * k
STRIP, TALL = 128, 512
def strands(col, seed=3):
    """Sixteen strips of hair side by side, root at the top: every strand drawn on its own, thinner towards its tip and not all equally long. Colour runs on under the gaps, so that no dark line shows round a strand."""
    rnd = np.random.default_rng(seed); W = STRIP * 16; A = np.zeros((TALL, W), np.float32); L = np.full((TALL, W), .55, np.float32); y = np.arange(TALL) / (TALL - 1); xs = np.arange(STRIP)[None, :]
    for k in range(16):
        n = int(rnd.integers(20, 30)); a = np.zeros((TALL, STRIP), np.float32); l = np.full((TALL, STRIP), .55, np.float32); lean = rnd.normal(0, 7); clump = rnd.uniform(.2, .8, 4) * STRIP
        for q in range(n):
            x0 = rnd.uniform(.05, .95) * STRIP; to = clump[np.argmin(abs(clump - x0))]; end = rnd.uniform(.50, 1.0) if rnd.random() < .7 else rnd.uniform(.85, 1.02); x = x0 + (to - x0) * .55 * y ** 1.5 + lean * y ** 2 + rnd.uniform(1, 5) * np.sin(y * rnd.uniform(2, 6) + rnd.uniform(0, 6)) * y
            w = rnd.uniform(1.5, 3.6) * np.clip((end - y) / (end * .75), 0, 1) ** .6 + .5 * (y < end); c = np.clip(w[:, None] - abs(xs - x[:, None]) + .5, 0, 1) * (y < end)[:, None]; lum = rnd.uniform(.60, 1.35) * (.55 + .55 * np.clip(y / .40, 0, 1)) * (1 + .15 * np.clip(y - .7, 0, 1)); l = np.where(c > .05, lum[:, None], l); a = np.maximum(a, c)
        A[:, k * STRIP:(k + 1) * STRIP] = a; L[:, k * STRIP:(k + 1) * STRIP] = l
    A[:, ::STRIP] = A[:, STRIP - 1::STRIP] = 0; A[-3:] = 0; px = np.concatenate([np.clip(np.array(col)[None, None] * L[..., None], 0, 1), A[..., None]], 2)
    i = bpy.data.images.new('strands', W, TALL, alpha=True); i.alpha_mode = 'CHANNEL_PACKED'; i.pixels.foreach_set(px[::-1].astype(np.float32).ravel()); i.update(); i = onfile(i, 'png'); i.alpha_mode = 'CHANNEL_PACKED'; return i
def haircut(name, img, cut=.4):
    """The strips' material: cut out below `cut`, seen from both sides."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; g = nt.nodes.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = cut
    nt.links.new(t.outputs[0], b.inputs['Base Color']); nt.links.new(t.outputs[1], g.inputs[0]); nt.links.new(g.outputs[0], b.inputs['Alpha']); b.inputs['Roughness'].default_value = .45; m.use_backface_culling = False; m['kind'] = 'hair'; return m
def principled(name, col, nrm, orm, extra=None):
    """Blender's standard material, wired the way its exporter understands."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
    def tex(i): t = nt.nodes.new('ShaderNodeTexImage'); t.image = i; return t
    L(tex(col).outputs[0], b.inputs['Base Color']); s = nt.nodes.new('ShaderNodeSeparateColor'); L(tex(orm).outputs[0], s.inputs[0]); L(s.outputs[1], b.inputs['Roughness']); L(s.outputs[2], b.inputs['Metallic']); k = nt.nodes.new('ShaderNodeNormalMap'); L(tex(nrm).outputs[0], k.inputs['Color']); L(k.outputs[0], b.inputs['Normal'])
    m.use_backface_culling = True
    for a, v in (extra or {}).items(): m[a] = v
    return m
def bake(o, kind, build, name):
    """Bake o onto its own uv: build(nodes, links) returns the socket to show (EMIT) or to bend the surface with (NORMAL)."""
    m = bpy.data.materials.new('b'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); ou = nt.nodes.new('ShaderNodeOutputMaterial'); s = build(nt)
    if kind == 'EMIT': e = nt.nodes.new('ShaderNodeEmission'); nt.links.new(s, e.inputs[0]); nt.links.new(e.outputs[0], ou.inputs[0])
    else: e = nt.nodes.new('ShaderNodeBsdfDiffuse'); nt.links.new(s, e.inputs['Normal']); nt.links.new(e.outputs[0], ou.inputs[0])
    i = bpy.data.images.new(name, SIZE, SIZE, float_buffer=True, is_data=True); t = nt.nodes.new('ShaderNodeTexImage'); t.image = i; nt.nodes.active = t; old = list(o.data.materials); o.data.materials.clear(); o.data.materials.append(m); mi = np.zeros(len(o.data.polygons), np.int32); was = mi.copy(); o.data.polygons.foreach_get('material_index', was); o.data.polygons.foreach_set('material_index', mi)
    active(o); bpy.ops.object.bake(type=kind, **({'normal_space': 'TANGENT'} if kind == 'NORMAL' else {})); a = np.empty(SIZE * SIZE * 4, np.float32); i.pixels.foreach_get(a); o.data.materials.clear(); [o.data.materials.append(q) for q in old]; o.data.polygons.foreach_set('material_index', was); return a.reshape(SIZE, SIZE, 4)[::-1, :, :3]
def export(name, objs):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; os.makedirs(OUT, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{name}.glb', export_format='GLB', use_selection=True, export_yup=False, export_tangents=True, export_image_format='AUTO', export_animations=True, export_extras=True, export_normals=True, export_texcoords=True, export_image_quality=90); print(name, os.path.getsize(f'{OUT}/{name}.glb') // 1024, 'KB')

def character(name):
    clear(); I = json.load(open(f'{M}/models.json'))[name]; b = open(f'{M}/{name}.bin', 'rb').read(); l = I['lods'][0]
    R = np.frombuffer(b, np.dtype([('p', '<u2', 3), ('r', '<u2'), ('uv', '<u2', 2), ('j', 'u1', 4), ('w', 'u1', 4), ('x', 'i1', 16)]), l['nv'], l['v']); T = np.frombuffer(b, '<u2', l['ni'], l['i']).reshape(-1, 3).astype(int); T = T[R['r'][T[:, 0]] != 6]                     # the strips of hair are laid afresh below, thicker than in the game's own file
    use = np.unique(T); mp = -np.ones(len(R), int); mp[use] = np.arange(len(use)); R, T = R[use], mp[T]; P = R['p'] / 65535 * I['ext'] + np.array(I['min']); uv = R['uv'] / 65535; uv[:, 1] = 1 - uv[:, 1]
    c, n, k = read(name + '.c.webp').copy(), read(name + '.n.webp')[..., :3], read(name + '.m.webp'); reg = R['r'][T[:, 0]]; J = {a: np.array(b) for a, b in I['j'].items()}; eye = (J['eyeL'] + J['eyeR']) / 2; hs = I['hs']; W = np.zeros((len(P), 17)); [np.add.at(W, (np.arange(len(P)), R['j'][:, q]), R['w'][:, q] / 255.) for q in range(4)]
    def weld(t): u, a, b = np.unique(np.round(P[t.ravel()], 5), axis=0, return_index=True, return_inverse=True); return u, b.reshape(-1, 3), W[t.ravel()[a]]
    # hair: the shell shrinks to a cap of short hair close to the skin, and strips of strands grow out of it
    hair = None; shell = T[reg == 3]
    if len(shell) and I.get('hair'):
        import topo
        from mathutils.bvhtree import BVHTree
        sk = T[reg == 0]; bv = BVHTree.FromPolygons([tuple(q) for q in P], [tuple(int(a) for a in t) for t in sk]); hc = eye + np.array([0, .02, .085]) * hs; long = P[np.unique(shell)][:, 1].min() < J['neck'][1]
        for i in np.unique(shell): a, _, _, d = bv.find_nearest(tuple(P[i])); a = np.array(a); P[i] = a + (P[i] - a) * (min(1, max(.0015, d * .30) / max(d, 1e-5)) if d < .04 else 1)
        sp, st, sw = weld(shell); C = topo.cards('long' if long else 'short', sp, st, sw, J, eye, hs, int(os.environ.get('HAIRS', 1700)), 65, *((.150, .017) if long else (.046, .012))); rnd = np.random.default_rng(7)
        # body and disorder: each strip rises by its own amount and leans its own way, a few stand right off
        for q, (pts, w_, k_) in enumerate(C):
            t = np.linspace(0, 1, len(pts))[:, None, None]; m = pts.mean(1, keepdims=True); out = m - hc; out /= np.linalg.norm(out, axis=2, keepdims=True); wild = rnd.random() < .07; up = rnd.uniform(.004, .017) * (1.7 if wild else 1) * (.45 if long else 1); side = rnd.normal(0, .007 if wild else .0035, 3)
            front = np.clip((eye[2] + .02 * hs - m[0, 0, 2]) / (.05 * hs), 0, 1); pts += (out * up * (1 - .45 * front) * np.sin(t * 2.0) + side * t ** 1.5 + np.array([0, -.006, -.004]) * front * t ** 2) * hs
        hp, hu, hw, hf, ht = topo.card_rows(C); ht = ht.reshape(-1, 4, 3)[:, :2].reshape(-1, 3); hn = hp - hc; hn /= np.linalg.norm(hn, axis=1, keepdims=True); hu = np.c_[hu[:, 0], 1 - (.01 + .98 * hu[:, 1])]; hair = (hp, hu, hw, ht, hn)
    o = mesh(name, P, T, uv)
    nt_ = image('on', n); nr = bake(o, 'NORMAL', lambda nt: (lambda t, q: (setattr(t, 'image', nt_), setattr(q, 'space', 'OBJECT'), nt.links.new(t.outputs[0], q.inputs['Color']), q.outputs[0])[-1])(nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeNormalMap')), 'nr')
    rough = np.clip(.80 - .55 * k[..., 1], .28, .9); wide = k[..., 3] if k.shape[2] > 3 else np.ones_like(rough)
    def touch(nt): a = nt.nodes.new('ShaderNodeAmbientOcclusion'); a.samples = 48; a.inputs['Distance'].default_value = .030; return a.outputs['AO']
    near = bake(o, 'EMIT', touch, 'touch')[..., 0]; orm = np.stack([wide * np.clip(near * 1.12 - .04, .05, 1) ** 1.4, rough, np.zeros_like(rough)], 2)           # the wide shadows from the game's own bake, and close ones: under the collar, the strap, the lanyard
    # the jacket: patches where the shirt came through in the game's own bake are painted over from round about, and the brown loses some of its orange
    from scipy import ndimage as nd
    a = c[..., :3]; blue = a[..., 2] > a[..., 0] * .92; empty = a.sum(2) < .03; lb, nb = nd.label(blue & ~empty); size = np.bincount(lb.ravel(), minlength=nb + 1); brown = (a[..., 0] > a[..., 2] * 2.2) & (a[..., 0] > .12) & (a[..., 0] < .45)
    for q, sl in enumerate(nd.find_objects(lb), 1):
        if not 6 < size[q] < 900: continue
        y, x = (slice(max(0, z.start - 9), z.stop + 9) for z in sl); me = lb[y, x] == q; grow = nd.binary_dilation(me, iterations=4); ring = nd.binary_dilation(grow, iterations=4) & ~grow; br = brown[y, x] & ring
        if br.sum() > .7 * ring.sum(): a[y, x][grow] = a[y, x][br].mean(0); nr[y, x][grow] = nr[y, x][br].mean(0)
    brown = (a[..., 0] > a[..., 2] * 2.2) & (a[..., 0] < .45); a[brown] = soften(a[brown], .25) * 1.12
    col, nrm, om = (onfile(image(*q), 'jpg') for q in (('albedo', c[..., :3], True), ('normal', nr), ('orm', orm)))
    # which face is made of what. The jacket and the shirt share one mesh, so colour tells them apart; small hard things (glasses, buckles, pencil) keep a plain surface
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    fv = np.array([q.vertices[:] for q in o.data.polygons]); rg = R['r'][fv[:, 0]]; _, wd = np.unique(R['p'], axis=0, return_inverse=True); e = wd.ravel()[fv]; nw = wd.max() + 1; lab = connected_components(coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 2]])), (nw, nw)), False)[1][e[:, 0]]
    cu = R['uv'][fv].mean(1) / 65535; px = np.clip((cu * SIZE).astype(int), 0, SIZE - 1); fc = c[px[:, 1], px[:, 0], :3]; fs = k[px[:, 1], px[:, 0], 1]; cool = fc[:, 2] > fc[:, 0] * .92; KIND = ['gear', 'skin', 'hair', 'leather', 'fabric']; mi = np.zeros(len(fv), np.int32); mi[rg == 0] = 1; mi[rg == 3] = 2; mi[rg == 1] = np.where(cool[rg == 1], 4, 3); mi[rg == 2] = 4
    for q in np.unique(lab[rg == 4]):
        f = (lab == q) & (rg == 4); blue = fc[f].mean(0); blue = blue[2] > blue[0] * 1.05; mi[f] = 4 if blue and fs[f].mean() < .2 else 3 if f.sum() > 90 and fs[f].mean() < .40 else 0
    for q in KIND: o.data.materials.append(principled('scalp' if q == 'hair' else q, col, nrm, om, {} if q in ('gear', 'hair') else {'kind': 'weave' if q == 'fabric' else q}))
    b = o.data.materials[2].node_tree; f = b.nodes['Principled BSDF'].inputs; [(b.links.remove(f[z].links[0]), setattr(f[z], 'default_value', v)) for z, v in (('Roughness', 1.0), ('Metallic', 0.0))]                     # the cap is only what shows between the strips
    o.data.polygons.foreach_set('material_index', mi); print({q: int((mi == i).sum()) for i, q in enumerate(KIND)})
    objs = [o]
    if hair:
        hp, hu, hw, ht, hn = hair; h = mesh('hair', hp, ht, hu, hn); h.data.materials.append(haircut('hair strands', strands(soften(np.array(I['hair']), .42) * 1.02))); objs.append(h)
        for bi, nm in enumerate(NAMES):
            g = h.vertex_groups.new(name=nm)
            for i in np.nonzero(hw[:, bi] > .01)[0]: g.add([int(i)], float(hw[i, bi]), 'REPLACE')
    for bi, nm in enumerate(NAMES):
        g = o.vertex_groups.new(name=nm); w = np.where(R['j'] == bi, R['w'], 0).sum(1) / 255
        for i in np.nonzero(w > 0)[0]: g.add([int(i)], float(w[i]), 'REPLACE')
    a = bpy.data.armatures.new('rig'); ao = bpy.data.objects.new('rig', a); bpy.context.collection.objects.link(ao); active(ao); bpy.ops.object.mode_set(mode='EDIT'); J = I['j']
    for nm in NAMES: e = a.edit_bones.new(nm); e.head = J[nm]; e.tail = np.array(J[nm]) + np.array([0, .06, 0])
    for nm, u in UP.items(): a.edit_bones[nm].parent = a.edit_bones[u]
    bpy.ops.object.mode_set(mode='OBJECT'); [(setattr(q, 'parent', ao), setattr(q.modifiers.new('rig', 'ARMATURE'), 'object', ao)) for q in objs]
    # a short clip, so that animation is tried too: standing, breathing, looking round, an arm bent
    bpy.context.scene.render.fps = 24; act = bpy.data.actions.new('idle'); ao.animation_data_create(); ao.animation_data.action = act
    for f in (1, 13, 25, 37, 49):
        t = (f - 1) / 48 * math.tau
        for nm, r in (('head', (.06 * math.sin(t * 2), .45 * math.sin(t), 0)), ('chest', (.03 * math.sin(t * 2), .08 * math.sin(t), 0)), ('uaR', (0, 0, -.55)), ('uaL', (0, 0, .55)), ('laR', (1.25 + .25 * math.sin(t), 0, 0)), ('laL', (.35, 0, 0))): pb = ao.pose.bones[nm]; pb.rotation_mode = 'XYZ'; pb.rotation_euler = r; pb.keyframe_insert('rotation_euler', frame=f)
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 1, 49; export(name, objs + [ao])

# how each thing on a gun is made: (metal, roughness, how much the roughness varies, grain). Classes as in art/guns.py
MAKE = {0: (1, .34, .16, 0), 1: (0, .68, .08, 1), 2: (0, .52, .14, 2), 3: (0, .70, .08, 1), 4: (1, .24, .12, 0), 5: (1, .30, .14, 0), 6: (0, .06, 0, 3), 7: (0, .4, 0, 3), 8: (0, .55, .1, 1)}
ALB = {0: (.115, .118, .126), 1: (.060, .060, .064), 2: (.44, .20, .085), 3: (.13, .16, .085), 4: (.52, .52, .53), 5: (.66, .46, .20), 6: (.01, .02, .035), 7: (.8, .1, .05), 8: (.3, .3, .3)}
def gun(name):
    clear(); I = json.load(open(f'{M}/guns.json'))[name]; b = open(f'{M}/guns/{name}.bin', 'rb').read(); nv = I['nv']; R = np.frombuffer(b, np.dtype([('p', '<f4', 3), ('n', 'i1', 3), ('c', 'u1'), ('s', 'u1', 4)]), nv); ix = np.frombuffer(b, '<u2', -1, nv * 20).astype(int); P, N, T, C, S, nvs = [], [], [], [], [], 0
    for k in ('body', 'mov', 'pump', 'spin', 'mag'):
        if k in I['parts']: v0, n, i0, ni = I['parts'][k]; r = R[v0:v0 + n]; P.append(r['p']); N.append(r['n'] / 127); C.append(r['c']); S.append(r['s']); T.append(ix[i0:i0 + ni].reshape(-1, 3) + nvs); nvs += n
    P, N, T, C, S = (np.concatenate(q) for q in (P, N, T, C, S)); N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6); o = mesh(name, P.astype(float), T, None, N); active(o)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-6, use_sharp_edge_from_normals=True); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.002); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.002); bpy.ops.object.mode_set(mode='OBJECT')
    from scipy.spatial import cKDTree
    # every corner takes its class from the face's own side of a border, so that wood stays wood right up to the steel
    p = np.array([v.co[:] for v in o.data.vertices]); fc = np.array([q.vertices[:3] for q in o.data.polygons]); cen = p[fc].mean(1); _, near = cKDTree(P[T].mean(1)).query(cen); cls = C[T[near][:, 0]]; _, vi = cKDTree(P).query(p); wear = S[vi, 3] / 255.; ao = np.clip(S[vi, :3].mean(1) / 255. / np.maximum(np.percentile(S[:, :3].mean(1), 90) / 255., .05), .25, 1)
    def attr(nm, a, dom): q = o.data.attributes.new(nm, 'FLOAT_COLOR', dom); q.data.foreach_set('color', np.c_[a, np.ones(len(a))].astype(np.float32).ravel())
    nl = len(o.data.loops); lc = np.empty(nl, np.int32); [lc.__setitem__(slice(q.loop_start, q.loop_start + q.loop_total), cls[i]) for i, q in enumerate(o.data.polygons)]; attr('alb', np.array([ALB[c] for c in lc]), 'CORNER'); attr('kind', np.array([(MAKE[c][0], MAKE[c][1], MAKE[c][3] / 4) for c in lc]), 'CORNER'); attr('ao', np.c_[ao, wear, ao], 'POINT')
    def parts(nt):
        N_, L = nt.nodes.new, nt.links.new
        def at(k): a = N_('ShaderNodeAttribute'); a.attribute_name = k; return a
        def noise(scale, stretch=(1, 1, 1), det=3): g = N_('ShaderNodeTexCoord'); m = N_('ShaderNodeMapping'); m.inputs['Scale'].default_value = stretch; t = N_('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = det; L(g.outputs['Object'], m.inputs[0]); L(m.outputs[0], t.inputs['Vector']); return t.outputs[0]
        def math_(op, a, b=0., c=0.):
            m = N_('ShaderNodeMath'); m.operation = op
            for i, v in enumerate((a, b, c)):
                if hasattr(v, 'links') or hasattr(v, 'node'): L(v, m.inputs[i])
                else: m.inputs[i].default_value = v
            return m.outputs[0]
        k = N_('ShaderNodeSeparateColor'); L(at('kind').outputs[0], k.inputs[0]); w = math_('MULTIPLY', math_('GREATER_THAN', k.outputs[2], .4), math_('LESS_THAN', k.outputs[2], .6)); return N_, L, at, noise, math_, k.outputs, w
    def albedo(nt):
        N_, L, at, noise, math_, k, w = parts(nt); g = math_('MULTIPLY_ADD', noise(330, (1, 1, .03), 4), .9, math_('MULTIPLY', noise(60, (1, 1, .12), 2), .7)); grain = math_('SMOOTHSTEP' if False else 'MULTIPLY_ADD', g, 1.15, -.12); other = math_('MULTIPLY_ADD', noise(45), .28, .86); f = math_('ADD', math_('MULTIPLY', w, grain), math_('MULTIPLY', math_('SUBTRACT', 1., w), other)); m = N_('ShaderNodeVectorMath'); m.operation = 'SCALE'; L(at('alb').outputs[0], m.inputs[0]); L(f, m.inputs['Scale']); return m.outputs[0]
    def orm(nt):
        N_, L, at, noise, math_, k, w = parts(nt); r = math_('ADD', k[1], math_('MULTIPLY', math_('SUBTRACT', noise(38, (1, 1, 1), 5), .5), .42)); s = N_('ShaderNodeSeparateColor'); L(at('ao').outputs[0], s.inputs[0]); c = N_('ShaderNodeCombineColor'); L(s.outputs[0], c.inputs[0]); L(math_('MINIMUM', math_('MAXIMUM', r, .12), .95), c.inputs[1]); L(k[0], c.inputs[2]); return c.outputs[0]
    def bump(nt):
        N_, L, at, noise, math_, k, w = parts(nt); h = math_('ADD', math_('MULTIPLY', noise(900, (1, 1, 1), 2), .35), math_('MULTIPLY', w, math_('MULTIPLY', noise(420, (1, 1, .03), 3), 2.2))); b = N_('ShaderNodeBump'); b.inputs['Strength'].default_value = .35; b.inputs['Distance'].default_value = .0006; L(h, b.inputs['Height']); return b.outputs[0]
    lin = np.clip(bake(o, 'EMIT', albedo, 'a'), 0, 1); sr = np.where(lin < .0031308, lin * 12.92, 1.055 * np.maximum(lin, 1e-6) ** (1 / 2.4) - .055); col, nrm, om = (onfile(image(*q), 'jpg') for q in (('albedo', sr, True), ('normal', bake(o, 'NORMAL', bump, 'n')), ('orm', np.clip(bake(o, 'EMIT', orm, 'r'), 0, 1)))); o.data.materials.append(principled('gun', col, nrm, om))
    for k in ('alb', 'kind', 'ao'): o.data.attributes.remove(o.data.attributes[k])
    export(name, [o])

for n in sys.argv[1:] or ['op_teacher', 'rifle']: (character if os.path.exists(f'{M}/{n}.bin') else gun)(n)
