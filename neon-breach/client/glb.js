import { kindOf } from './detail.js';
// Reads glTF 2.0 binary files (.glb) with no library: meshes, materials, pictures, skins and animation clips, into plain arrays (parseGLB, loadGLB) and then into WebGL buffers (uploadGLB).
// The first half touches neither the page nor WebGL, so test/glb.js runs it in Node.
// Not read: Draco / meshopt compression and KTX2 pictures (export without them), morph targets, cameras, lights.
const COMP = { 5120: [Int8Array, 1, 'getInt8'], 5121: [Uint8Array, 1, 'getUint8'], 5122: [Int16Array, 2, 'getInt16'], 5123: [Uint16Array, 2, 'getUint16'], 5125: [Uint32Array, 4, 'getUint32'], 5126: [Float32Array, 4, 'getFloat32'] };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }, FULL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const CAN = new Set(['KHR_mesh_quantization', 'KHR_texture_transform', 'KHR_materials_emissive_strength']);

// ---------------------------------------------------------------- 4x4 matrices, column by column, as glTF and WebGL have them
export const mat = {
  mul(a, b, o = new Float32Array(16)) { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  trs(t, q, s) { const [x, y, z, w] = q, [a, b, c] = s; return new Float32Array([(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, t[0], t[1], t[2], 1]); },
  one: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  /** Inverse of a matrix whose last row is 0 0 0 1. */
  inv(m) {
    const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10], A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, k = 1 / (a * A + b * B + c * C || 1e-12);
    const o = new Float32Array([A * k, (c * h - b * i) * k, (b * f - c * e) * k, 0, B * k, (a * i - c * g) * k, (c * d - a * f) * k, 0, C * k, (b * g - a * h) * k, (a * e - b * d) * k, 0, 0, 0, 0, 1]);
    for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14]); return o;
  },
};

// ---------------------------------------------------------------- the file
/** The two chunks of a .glb: its JSON and its bytes. */
export function chunks(buf) {
  const v = new DataView(buf); if (buf.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file'); if (v.getUint32(4, true) !== 2) throw new Error('glTF version ' + v.getUint32(4, true) + ', only 2 can be read');
  const end = v.getUint32(8, true); if (end > buf.byteLength) throw new Error('the .glb file is cut short'); let json = null, bin = null;
  for (let o = 12; o + 8 <= end;) { const n = v.getUint32(o, true), kind = v.getUint32(o + 4, true); o += 8; if (o + n > end) throw new Error('the .glb file is cut short'); if (kind === 0x4e4f534a && !json) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o, n))); else if (kind === 0x004e4942 && !bin) bin = new Uint8Array(buf, o, n); o += n + (4 - n % 4) % 4; }
  if (!json) throw new Error('no JSON in the .glb file'); return { json, bin };
}
/** One accessor as a tightly packed array: strides taken out, sparse values put in. normalized: whole numbers that stand for 0..1 or -1..1. */
export function accessor(json, bin, i) {
  const a = json.accessors[i], [T, bytes, get] = COMP[a.componentType] || [], n = SIZE[a.type]; if (!T || !n) throw new Error('accessor ' + i + ': unknown type');
  const read = (view, off, count, size, type, out, at) => {
    const [K, b, g] = COMP[type], bv = json.bufferViews[view]; if (bv.buffer || !bin) throw new Error('the data must be inside the .glb file'); const s = bv.byteStride || b * size, o = (bv.byteOffset || 0) + (off || 0);
    if (o + (count - 1) * s + b * size > bin.byteLength && count) throw new Error('accessor ' + i + ' runs past the end of the file');
    if (s === b * size && (bin.byteOffset + o) % b === 0 && !at) { out.set(new K(bin.buffer, bin.byteOffset + o, count * size)); return; }
    const d = new DataView(bin.buffer, bin.byteOffset, bin.byteLength); for (let k = 0; k < count; k++) for (let c = 0; c < size; c++) out[(at ? at[k] : k) * size + c] = d[g](o + k * s + c * b, true);
  };
  const data = new T(a.count * n); if (a.bufferView !== undefined) read(a.bufferView, a.byteOffset, a.count, n, a.componentType, data);
  if (a.sparse) { const q = a.sparse, at = new Uint32Array(q.count); read(q.indices.bufferView, q.indices.byteOffset, q.count, 1, q.indices.componentType, at); read(q.values.bufferView, q.values.byteOffset, q.count, n, a.componentType, data, at); }
  return { data, size: n, type: a.componentType, count: a.count, normalized: !!a.normalized, min: a.min, max: a.max };
}
/** The same as floating point numbers, whatever they were stored as. */
export function floats(a) { if (a.data instanceof Float32Array) return a.data; const k = a.normalized ? 1 / FULL[a.type] : 1, o = new Float32Array(a.data.length); for (let i = 0; i < o.length; i++) o[i] = Math.max(a.normalized ? -1 : -Infinity, a.data[i] * k); return o; }

/** Normals for a mesh that came without (one per corner, averaged by area). */
export function normalsFor(P, I) {
  const N = new Float32Array(P.length); for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, u = [0, 1, 2].map(k => P[b + k] - P[a + k]), v = [0, 1, 2].map(k => P[c + k] - P[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[q + k] += n[k]; }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N;
}
/** Tangents for a mesh with a normal map but none of its own: xyz along +u, w = which way +v goes round. */
export function tangentsFor(P, N, UV, I) {
  const n = P.length / 3, A = new Float32Array(n * 3), B = new Float32Array(n * 3), T = new Float32Array(n * 4);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2], x = [0, 1, 2].map(k => P[b * 3 + k] - P[a * 3 + k]), y = [0, 1, 2].map(k => P[c * 3 + k] - P[a * 3 + k]), s1 = UV[b * 2] - UV[a * 2], t1 = UV[b * 2 + 1] - UV[a * 2 + 1], s2 = UV[c * 2] - UV[a * 2], t2 = UV[c * 2 + 1] - UV[a * 2 + 1], d = s1 * t2 - s2 * t1; if (Math.abs(d) < 1e-14) continue; const r = 1 / d;
    for (let k = 0; k < 3; k++) { const q = (x[k] * t2 - y[k] * t1) * r, w = (y[k] * s1 - x[k] * s2) * r; for (const v of [a, b, c]) { A[v * 3 + k] += q; B[v * 3 + k] += w; } }
  }
  for (let v = 0; v < n; v++) {
    const N3 = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]], t = [A[v * 3], A[v * 3 + 1], A[v * 3 + 2]], d = N3[0] * t[0] + N3[1] * t[1] + N3[2] * t[2]; let q = t.map((c, k) => c - N3[k] * d), l = Math.hypot(...q);
    if (l < 1e-8) { q = Math.abs(N3[1]) < 0.9 ? [N3[2], 0, -N3[0]] : [1, 0, 0]; l = Math.hypot(...q) || 1; } q = q.map(c => c / l); const c = [N3[1] * q[2] - N3[2] * q[1], N3[2] * q[0] - N3[0] * q[2], N3[0] * q[1] - N3[1] * q[0]];
    T.set([...q, c[0] * B[v * 3] + c[1] * B[v * 3 + 1] + c[2] * B[v * 3 + 2] < 0 ? -1 : 1], v * 4);
  } return T;
}

/** Skeletons, the tree of nodes and the keyframe clips. getAccessorData(i): accessor i as a Float32Array. */
export function extractSkinsAndAnimations(gltf, getAccessorData) {
  // 1. skeletons: joints + inverse bind matrices (the format lets a file leave those out: they are then all identity)
  const skins = (gltf.skins || []).map(skin => ({
    joints: skin.joints,                                            // node indices
    inverseBindMatrices: skin.inverseBindMatrices !== undefined ? getAccessorData(skin.inverseBindMatrices) : Float32Array.from({ length: skin.joints.length * 16 }, (_, i) => i % 16 % 5 === 0 ? 1 : 0),
  }));
  // 2. the tree of nodes. A node has either translation / rotation / scale or one whole matrix
  const nodes = (gltf.nodes || []).map(node => ({
    name: node.name || '', children: node.children || [], mesh: node.mesh ?? -1, skin: node.skin ?? -1, matrix: node.matrix ? new Float32Array(node.matrix) : null,
    translation: new Float32Array(node.translation || [0, 0, 0]), rotation: new Float32Array(node.rotation || [0, 0, 0, 1]), scale: new Float32Array(node.scale || [1, 1, 1]),
  }));
  // 3. keyframe clips (walk, idle, shoot...). Tracks for morph weights, or for no node at all, are left out
  const animations = (gltf.animations || []).map((anim, k) => {
    const channels = anim.channels.filter(ch => ch.target.node !== undefined && ['translation', 'rotation', 'scale'].includes(ch.target.path)).map(ch => {
      const sampler = anim.samplers[ch.sampler];
      return { targetNode: ch.target.node, targetPath: ch.target.path, interpolation: sampler.interpolation || 'LINEAR', times: getAccessorData(sampler.input), values: getAccessorData(sampler.output) };
    });
    return { name: anim.name || 'clip ' + k, channels, duration: channels.reduce((m, c) => Math.max(m, c.times[c.times.length - 1] || 0), 0) };
  });
  return { skins, nodes, animations };
}

/** How many metres one unit of uv covers on this surface, on average: thread counts can then be given per metre, whatever the texture layout. */
export function density(P, T, I) {
  let a = 0, b = 0; for (let i = 0; i + 2 < I.length; i += 3) { const [x, y, z] = [I[i], I[i + 1], I[i + 2]], e = [0, 1, 2].map(k => P[y * 3 + k] - P[x * 3 + k]), f = [0, 1, 2].map(k => P[z * 3 + k] - P[x * 3 + k]); a += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]); b += Math.abs((T[y * 2] - T[x * 2]) * (T[z * 2 + 1] - T[x * 2 + 1]) - (T[y * 2 + 1] - T[x * 2 + 1]) * (T[z * 2] - T[x * 2])); }
  return b > 1e-12 ? Math.sqrt(a / b) : 1;
}
/**
 * A whole .glb file as plain data.
 * { meshes: [{ name, prims: [{ attrs: { POSITION, NORMAL, TANGENT, TEXCOORD_0, JOINTS_0, WEIGHTS_0, COLOR_0 }, index, mat }] }], nodes, roots, skins, animations (see above), materials, images, samplers, textures, box: { min, max } }
 */
export function parseGLB(buf) {
  const { json, bin } = chunks(buf); for (const e of json.extensionsRequired || []) if (!CAN.has(e)) throw new Error(`this .glb needs ${e}, which the game cannot read: export it without compression`);
  const acc = (i) => accessor(json, bin, i), box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const materials = (json.materials || []).map(m => {
    const p = m.pbrMetallicRoughness || {}, tex = (t) => t ? { i: t.index, uv: t.texCoord || 0, scale: t.scale, strength: t.strength, xf: t.extensions && t.extensions.KHR_texture_transform || null } : null, es = m.extensions && m.extensions.KHR_materials_emissive_strength;
    return { name: m.name || '', base: p.baseColorFactor || [1, 1, 1, 1], metal: p.metallicFactor ?? 1, rough: p.roughnessFactor ?? 1, emit: (m.emissiveFactor || [0, 0, 0]).map(c => c * (es ? es.emissiveStrength ?? 1 : 1)), baseTex: tex(p.baseColorTexture), mrTex: tex(p.metallicRoughnessTexture), nrmTex: tex(m.normalTexture), aoTex: tex(m.occlusionTexture), emitTex: tex(m.emissiveTexture), alpha: m.alphaMode || 'OPAQUE', cut: m.alphaCutoff ?? 0.5, both: !!m.doubleSided, kind: m.extras && m.extras.kind || (m.extras && m.extras.skin ? 'skin' : kindOf(m.name || '')), detail: m.extras && m.extras.detail || 30, own: !!(m.extras && m.extras.kind) };
  });
  const meshes = (json.meshes || []).map(m => ({ name: m.name || '', prims: m.primitives.filter(p => (p.mode ?? 4) === 4 && p.attributes.POSITION !== undefined).map(p => {
    const attrs = {}; for (const k of ['POSITION', 'NORMAL', 'TANGENT', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0', 'COLOR_0']) if (p.attributes[k] !== undefined) attrs[k] = acc(p.attributes[k]);
    const P = attrs.POSITION, mat = p.material ?? -1; let index = p.indices !== undefined ? acc(p.indices).data : null; if (index instanceof Uint8Array) index = Uint16Array.from(index);
    const all = () => index || Uint32Array.from({ length: P.count }, (_, i) => i); for (const i of index || []) if (i >= P.count) throw new Error(`${m.name || 'mesh'}: index ${i} of ${P.count} vertices`);
    const made = (data, size) => ({ data, size, type: 5126, count: P.count, normalized: false }); if (!attrs.NORMAL) attrs.NORMAL = made(normalsFor(floats(P), all()), 3);
    if (!attrs.TANGENT && attrs.TEXCOORD_0 && mat >= 0 && (materials[mat].nrmTex || materials[mat].kind)) attrs.TANGENT = made(tangentsFor(floats(P), floats(attrs.NORMAL), floats(attrs.TEXCOORD_0), all()), 4);
    if (attrs.WEIGHTS_0) { const w = floats(attrs.WEIGHTS_0); let off = attrs.WEIGHTS_0.data !== w; for (let i = 0; i < w.length; i += 4) { const s = w[i] + w[i + 1] + w[i + 2] + w[i + 3]; if (Math.abs(s - 1) > 0.002) { off = true; for (let k = 0; k < 4; k++) w[i + k] = s > 0 ? w[i + k] / s : k ? 0 : 1; } } if (off) attrs.WEIGHTS_0 = made(w, 4); }
    const F = floats(P); for (let i = 0; i < F.length; i++) { const k = i % 3; if (F[i] < box.min[k]) box.min[k] = F[i]; if (F[i] > box.max[k]) box.max[k] = F[i]; }
    return { attrs, index, count: index ? index.length : P.count, mat, metres: attrs.TEXCOORD_0 ? density(F, floats(attrs.TEXCOORD_0), all()) : 1 };
  }) }));
  const { skins, nodes, animations } = extractSkinsAndAnimations(json, (i) => floats(acc(i)));
  const roots = json.scenes && json.scenes[json.scene || 0] ? json.scenes[json.scene || 0].nodes || [] : nodes.map((_, i) => i).filter(i => !nodes.some(n => n.children.includes(i)));
  const images = (json.images || []).map(i => { if (i.bufferView === undefined) { if (/^data:/.test(i.uri || '')) return { uri: i.uri }; throw new Error('a picture is outside the .glb file: embed it'); } const b = json.bufferViews[i.bufferView]; return { type: i.mimeType || 'image/png', bytes: bin.slice(b.byteOffset || 0, (b.byteOffset || 0) + b.byteLength) }; });
  return { meshes, nodes, roots, skins, animations, materials, images, textures: (json.textures || []).map(t => ({ image: t.source ?? (t.extensions && t.extensions.EXT_texture_webp ? t.extensions.EXT_texture_webp.source : -1), sampler: t.sampler })), samplers: json.samplers || [], box };
}

// ---------------------------------------------------------------- posing
const mix4 = (a, b, k) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1; d *= s; let p = 1 - k, q = k; if (d < 0.9995) { const th = Math.acos(d), sn = Math.sin(th); p = Math.sin(p * th) / sn; q = Math.sin(q * th) / sn; } const o = a.map((v, i) => v * p + b[i] * q * s), l = Math.hypot(...o) || 1; return o.map(v => v / l); };
function track(c, t) {
  const n = c.targetPath === 'rotation' ? 4 : 3, T = c.times, L = T.length - 1, cubic = c.interpolation === 'CUBICSPLINE', at = (i, w = 1) => Array.from(c.values.subarray((cubic ? i * 3 + w : i) * n, (cubic ? i * 3 + w : i) * n + n)); if (t <= T[0]) return at(0); if (t >= T[L]) return at(L);
  let a = 0, b = L; while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; } const h = T[b] - T[a], k = (t - T[a]) / h; if (c.interpolation === 'STEP') return at(a);
  if (cubic) { const p = at(a), q = at(b), o = at(a, 2), i = at(b, 0), k2 = k * k, k3 = k2 * k, r = p.map((v, j) => (2 * k3 - 3 * k2 + 1) * v + h * (k3 - 2 * k2 + k) * o[j] + (3 * k2 - 2 * k3) * q[j] + h * (k3 - k2) * i[j]); if (n < 4) return r; const l = Math.hypot(...r) || 1; return r.map(v => v / l); }
  return n === 4 ? mix4(at(a), at(b), k) : at(a).map((v, i) => v + (at(b)[i] - v) * k);
}
/** What the clip says at t seconds, node by node, each against its parent (null: as it was modelled). Fresh copies, to be changed freely. over: { node name: { translation, rotation, scale } } to move single bones by hand on top of it. */
export function localsOf(g, clip = null, t = 0, over = null) {
  const L = g.nodes.map(n => ({ translation: n.translation, rotation: n.rotation, scale: n.scale, matrix: n.matrix })); if (clip) { const at = clip.duration > 0 ? ((t % clip.duration) + clip.duration) % clip.duration : 0; for (const c of clip.channels) { L[c.targetNode][c.targetPath] = track(c, at); L[c.targetNode].matrix = null; } }
  if (over) g.nodes.forEach((n, i) => { const o = over[n.name]; if (o) { Object.assign(L[i], o); L[i].matrix = null; } });
  return L;
}
/** From each node's own place to its place in the model. */
export function worldsOf(g, L) {
  const world = new Array(g.nodes.length), go = (i, up) => { const l = L[i]; world[i] = mat.mul(up, l.matrix || mat.trs(l.translation, l.rotation, l.scale)); for (const k of g.nodes[i].children) go(k, world[i]); }; for (const r of g.roots) go(r, mat.one()); return world.map(w => w || mat.one());
}
export const poseGLB = (g, clip, t, over) => worldsOf(g, localsOf(g, clip, t, over));
/** Joint matrices of a skin in a pose, three rows of four per joint: what the vertex shader multiplies by. */
export function jointsOf(g, skin, world, out = new Float32Array(skin.joints.length * 12)) { const m = new Float32Array(16); skin.joints.forEach((j, i) => { mat.mul(world[j], skin.inverseBindMatrices.subarray(i * 16, i * 16 + 16), m); for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[i * 12 + r * 4 + c] = m[c * 4 + r]; }); return out; }

// ---------------------------------------------------------------- into WebGL 2
/** Vertex attribute slots, the same in every shader that draws these models (client/pbr.js). */
export const SLOT = { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, TANGENT: 3, JOINTS_0: 4, WEIGHTS_0: 5, COLOR_0: 6 };
async function picture(gl, img, smp, srgb) {
  const bmp = await createImageBitmap(img.uri ? await (await fetch(img.uri)).blob() : new Blob([img.bytes], { type: img.type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = gl.createTexture(), s = smp || {}; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp); gl.generateMipmap(gl.TEXTURE_2D);      // colour pictures are stored as sRGB: the graphics card turns them into linear light as it reads them
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, s.magFilter || gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, s.wrapS || gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, s.wrapT || gl.REPEAT);
  const af = gl.getExtension('EXT_texture_filter_anisotropic'); if (af) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(af.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); t.size = [bmp.width, bmp.height]; if (bmp.close) bmp.close(); return t;
}
/** Buffers, vertex arrays and textures for a parsed file. Returns the same object with prims[].vao and textures filled in. */
export async function uploadGLB(gl, g) {
  const colour = new Set(); for (const m of g.materials) for (const t of [m.baseTex, m.emitTex]) if (t) colour.add(t.i);
  const maps = await Promise.all(g.textures.map((t, i) => t.image >= 0 ? picture(gl, g.images[t.image], g.samplers[t.sampler], colour.has(i)) : null)); g.maps = maps; g.images = [];
  for (const m of g.meshes) for (const p of m.prims) {
    p.vao = gl.createVertexArray(); gl.bindVertexArray(p.vao); p.bufs = [];
    for (const [k, slot] of Object.entries(SLOT)) { const a = p.attrs[k]; if (!a) { if (k === 'JOINTS_0') gl.vertexAttribI4ui(slot, 0, 0, 0, 0); continue; } const b = gl.createBuffer(); p.bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); const d = a.size === 3 && a.data.BYTES_PER_ELEMENT < 4 ? floats(a) : a.data; gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); gl.enableVertexAttribArray(slot); if (k === 'JOINTS_0') gl.vertexAttribIPointer(slot, 4, a.type, 0, 0); else gl.vertexAttribPointer(slot, a.size, d === a.data ? a.type : gl.FLOAT, d === a.data && a.normalized, 0, 0); }
    if (p.index) { const b = gl.createBuffer(); p.bufs.push(b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.index, gl.STATIC_DRAW); p.itype = p.index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; }
    gl.bindVertexArray(null); p.skinned = !!(p.attrs.JOINTS_0 && p.attrs.WEIGHTS_0); p.coloured = !!p.attrs.COLOR_0; p.tangents = !!p.attrs.TANGENT; p.attrs = null; p.index = p.index ? true : null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, null); g.rest = poseGLB(g); g.ready = true; return g;
}
export function freeGLB(gl, g) { for (const t of g.maps || []) if (t) gl.deleteTexture(t); for (const m of g.meshes) for (const p of m.prims) { gl.deleteVertexArray(p.vao); for (const b of p.bufs || []) gl.deleteBuffer(b); } g.ready = false; }
export async function readGLB(url) { const r = await fetch(url); if (!r.ok) throw new Error('missing ' + url); return parseGLB(await r.arrayBuffer()); }
export async function loadGLB(gl, url) { return uploadGLB(gl, await readGLB(url)); }
