"""Turns our own models into standard .glb files with physically based maps: python3 art/to_glb.py op_teacher rifle -> client/glb/<name>.glb
Everything goes out through Blender's own glTF exporter, so client/glb.js is tested against what other tools write: albedo (sRGB), tangent-space normals, occlusion / roughness / metal, tangents, and for characters a 17-bone skin."""
import json, math, os, sys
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
def read(f):
    from PIL import Image
    im = Image.open(f'{M}/{f}'); return np.asarray(im.resize((SIZE, SIZE), Image.LANCZOS)).astype(np.float32) / 255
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
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{name}.glb', export_format='GLB', use_selection=True, export_yup=False, export_tangents=True, export_image_format='JPEG', export_animations=True, export_extras=True, export_normals=True, export_texcoords=True, export_image_quality=90); print(name, os.path.getsize(f'{OUT}/{name}.glb') // 1024, 'KB')

def character(name):
    clear(); I = json.load(open(f'{M}/models.json'))[name]; b = open(f'{M}/{name}.bin', 'rb').read(); l = I['lods'][0]
    R = np.frombuffer(b, np.dtype([('p', '<u2', 3), ('r', '<u2'), ('uv', '<u2', 2), ('j', 'u1', 4), ('w', 'u1', 4), ('x', 'i1', 16)]), l['nv'], l['v']); T = np.frombuffer(b, '<u2', l['ni'], l['i']).reshape(-1, 3).astype(int); T = T[R['r'][T[:, 0]] != 6]                     # the strands of hair are cut out by a shader of our own: the shell under them goes along instead
    use = np.unique(T); mp = -np.ones(len(R), int); mp[use] = np.arange(len(use)); R, T = R[use], mp[T]; P = R['p'] / 65535 * I['ext'] + np.array(I['min']); uv = R['uv'] / 65535; uv[:, 1] = 1 - uv[:, 1]
    c, n, k = read(name + '.c.webp'), read(name + '.n.webp')[..., :3], read(name + '.m.webp'); o = mesh(name, P, T, uv)
    nt_ = image('on', n); nr = bake(o, 'NORMAL', lambda nt: (lambda t, q: (setattr(t, 'image', nt_), setattr(q, 'space', 'OBJECT'), nt.links.new(t.outputs[0], q.inputs['Color']), q.outputs[0])[-1])(nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeNormalMap')), 'nr')
    rough = np.clip(.80 - .55 * k[..., 1], .28, .9); orm = np.stack([k[..., 3] if k.shape[2] > 3 else np.ones_like(rough), rough, np.zeros_like(rough)], 2); col, nrm, om = image('albedo', c[..., :3], True), image('normal', nr), image('orm', orm)
    for q, ex in (('cloth', {}), ('skin', {'skin': True})): o.data.materials.append(principled(q, col, nrm, om, ex))
    o.data.polygons.foreach_set('material_index', (R['r'][T[:, 0]] == 0).astype(np.int32))
    for bi, nm in enumerate(NAMES):
        g = o.vertex_groups.new(name=nm); w = np.where(R['j'] == bi, R['w'], 0).sum(1) / 255
        for i in np.nonzero(w > 0)[0]: g.add([int(i)], float(w[i]), 'REPLACE')
    a = bpy.data.armatures.new('rig'); ao = bpy.data.objects.new('rig', a); bpy.context.collection.objects.link(ao); active(ao); bpy.ops.object.mode_set(mode='EDIT'); J = I['j']
    for nm in NAMES: e = a.edit_bones.new(nm); e.head = J[nm]; e.tail = np.array(J[nm]) + np.array([0, .06, 0])
    for nm, u in UP.items(): a.edit_bones[nm].parent = a.edit_bones[u]
    bpy.ops.object.mode_set(mode='OBJECT'); o.parent = ao; md = o.modifiers.new('rig', 'ARMATURE'); md.object = ao
    # a short clip, so that animation is tried too: standing, breathing, looking round, an arm bent
    bpy.context.scene.render.fps = 24; act = bpy.data.actions.new('idle'); ao.animation_data_create(); ao.animation_data.action = act
    for f in (1, 13, 25, 37, 49):
        t = (f - 1) / 48 * math.tau
        for nm, r in (('head', (.06 * math.sin(t * 2), .45 * math.sin(t), 0)), ('chest', (.03 * math.sin(t * 2), .08 * math.sin(t), 0)), ('uaR', (0, 0, -.55)), ('uaL', (0, 0, .55)), ('laR', (1.25 + .25 * math.sin(t), 0, 0)), ('laL', (.35, 0, 0))): pb = ao.pose.bones[nm]; pb.rotation_mode = 'XYZ'; pb.rotation_euler = r; pb.keyframe_insert('rotation_euler', frame=f)
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 1, 49; export(name, [o, ao])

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
    lin = np.clip(bake(o, 'EMIT', albedo, 'a'), 0, 1); sr = np.where(lin < .0031308, lin * 12.92, 1.055 * np.maximum(lin, 1e-6) ** (1 / 2.4) - .055); col, nrm, om = image('albedo', sr, True), image('normal', bake(o, 'NORMAL', bump, 'n')), image('orm', np.clip(bake(o, 'EMIT', orm, 'r'), 0, 1)); o.data.materials.append(principled('gun', col, nrm, om))
    for k in ('alb', 'kind', 'ao'): o.data.attributes.remove(o.data.attributes[k])
    export(name, [o])

for n in sys.argv[1:] or ['op_teacher', 'rifle']: (character if os.path.exists(f'{M}/{n}.bin') else gun)(n)
