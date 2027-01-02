// The guns as physically based models: what art/guns.py built, taken apart by part (body, bolt, magazine, pump) and by material (steel, wood, polymer, brass, glass), each with its own metal and roughness,
// in the same form as a loaded .glb (client/glb.js). So a gun from somebody else's .glb can take the place of ours without the rest of the game noticing: see FIT at the end.
import { mat } from './glb.js';
const lin = (c) => c.map(v => Math.max(0, v) ** 2.2), hex = (h) => [16, 8, 0].map(s => { const v = (h >> s & 255) / 255; return v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** The finishes. Blued steel and oiled laminate are the AKM's; the other guns share them, apart from the ones that are stainless or nickel. */
export const FINISH = {
  blued: { base: hex(0x1e2022), metal: 0.88, rough: 0.38, kind: 'steel' }, bright: { base: null, metal: 0.95, rough: 0.30, kind: 'steel' }, bare: { base: [0.40, 0.395, 0.38], metal: 1, rough: 0.28, kind: 'steel' },
  wood: { base: lin([0.60, 0.345, 0.20]), metal: 0, rough: 0.45, kind: 'wood' }, polymer: { base: null, metal: 0, rough: 0.60, kind: 'polymer' }, bakelite: { base: null, metal: 0, rough: 0.36, kind: 'polymer' },
  brass: { base: [0.80, 0.56, 0.24], metal: 1, rough: 0.30, kind: '' }, gold: { base: [1.0, 0.70, 0.28], metal: 1, rough: 0.20, kind: '' }, glass: { base: [0.008, 0.012, 0.030], metal: 0, rough: 0.06, kind: '' }, dot: { base: [0.5, 0.02, 0.01], metal: 0, rough: 0.5, kind: '', emit: [2.2, 0.16, 0.10] },
};
const WOODS = { mossberg: [0.47, 0.30, 0.19], revolver: [0.42, 0.245, 0.16] };
const CLASS = ['blued', 'polymer', 'wood', 'polymer', 'bare', 'brass', 'glass', 'dot', 'polymer'];
/**
 * buf: the gun's file (see client/gunmodels.js), nv: its vertices, parts: { name: [first vertex, count, first index, count] } to take. cut: boxes [z0, z1, y0, y1] to leave out (a stock or sight that a fitted part replaces).
 * Returns { meshes, nodes, materials ... } as parseGLB does. Uvs are in metres, u along the barrel, so that every pattern has its true size and the grain of the wood runs the right way.
 */
export function buildGun(id, buf, nv, parts, { cut = null, gold = false } = {}) {
  const d = new DataView(buf), materials = [], meshes = [], nodes = [], byName = new Map(), box = { min: [9, 9, 9], max: [-9, -9, -9] }, lum = (o) => (d.getUint8(o + 16) * 0.3 + d.getUint8(o + 17) * 0.59 + d.getUint8(o + 18) * 0.11) / 255;
  // the plain colour of each class on this gun: what most of it has where nothing shades it
  const seen = Array.from({ length: 9 }, () => []); for (const [v0, n] of Object.values(parts)) for (let i = v0; i < v0 + n; i++) seen[d.getUint8(i * 20 + 15)].push(i); const ref = seen.map(a => { if (!a.length) return null; const s = a.map(i => [lum(i * 20), i]).sort((p, q) => p[0] - q[0]), k = s.slice(s.length * 0.55 | 0, Math.max((s.length * 0.75 | 0), (s.length * 0.55 | 0) + 1)), m = [16, 17, 18].map(c => k.reduce((t, [, i]) => t + d.getUint8(i * 20 + c), 0) / k.length / 255); return { c: m, l: m[0] * 0.3 + m[1] * 0.59 + m[2] * 0.11 }; });
  const material = (part, cls) => {
    let f = CLASS[cls]; if (cls === 0 && ref[0].l > 0.35) f = 'bright'; if (gold && cls === 4) f = 'gold'; if (part === 'mag' && cls === 1 && ref[1].c[0] > 0 && id === 'rifle') f = 'bakelite'; const F = FINISH[f], name = `${{ mag: 'magazine ', mov: 'action ', pump: 'forend ' }[part] || ''}${f}`;
    if (!byName.has(name)) { byName.set(name, materials.length); const base = cls === 2 && WOODS[id] ? lin(WOODS[id]) : F.base || (f === 'bright' ? lin(ref[0].c).map(v => Math.min(0.75, v * 1.25)) : [1, 1, 1]); materials.push({ name, base: [...base, 1], metal: F.metal, rough: F.rough, emit: F.emit || [0, 0, 0], baseTex: null, mrTex: null, nrmTex: null, aoTex: null, emitTex: null, alpha: 'OPAQUE', cut: 0.5, both: false, kind: F.kind, detail: 30, own: true }); }
    return byName.get(name);
  };
  for (const [part, [v0, , i0, ni]] of Object.entries(parts)) {
    const at = nv * 20 + i0 * 2, groups = new Map();
    for (let t = 0; t < ni; t += 3) {
      const V = [0, 1, 2].map(q => (v0 + d.getUint16(at + (t + q) * 2, true)) * 20), P = V.map(o => [0, 4, 8].map(k => d.getFloat32(o + k, true)));
      if (cut) { const y = (P[0][1] + P[1][1] + P[2][1]) / 3, z = (P[0][2] + P[1][2] + P[2][2]) / 3; if (cut.some(b => z > b[0] && z < b[1] && y > b[2] && y < b[3])) continue; }
      const cls = d.getUint8(V[0] + 15), m = material(part, cls), N = V.map(o => [12, 13, 14].map(k => d.getInt8(o + k) / 127)), a = [0, 1, 2].map(k => Math.abs(N[0][k] + N[1][k] + N[2][k])), ax = a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2;      // the side this triangle faces decides how the pattern is laid on it
      let g = groups.get(m); if (!g) groups.set(m, g = { P: [], N: [], T: [], U: [], C: [], I: [], had: new Map() });
      V.forEach((o, q) => {
        const key = o * 3 + ax; let i = g.had.get(key);
        if (i === undefined) {
          i = g.P.length / 3; g.had.set(key, i); const p = P[q], n = N[q], l = Math.hypot(...n) || 1, [x, y, z] = n.map(v => v / l); g.P.push(...p); g.N.push(x, y, z); g.U.push(...(ax === 0 ? [p[2], p[1]] : ax === 1 ? [p[2], p[0]] : [p[1], p[0]]));
          const u = ax === 2 ? [0, 1, 0] : [0, 0, 1], w = ax === 0 ? [0, 1, 0] : [1, 0, 0], k = u[0] * x + u[1] * y + u[2] * z, T = [u[0] - x * k, u[1] - y * k, u[2] - z * k], tl = Math.hypot(...T) || 1, B = [y * T[2] - z * T[1], z * T[0] - x * T[2], x * T[1] - y * T[0]]; g.T.push(T[0] / tl, T[1] / tl, T[2] / tl, B[0] * w[0] + B[1] * w[1] + B[2] * w[2] < 0 ? -1 : 1);
          // what the bake left in the colours: shade in the corners, rubbed edges
          const L = lum(o), R = ref[cls], F = materials[m]; let c = [1, 1, 1], worn = 0; if (F.kind === 'steel' || cls === 2 || cls >= 5 && cls < 8) { const dark = R.l < 0.35; worn = cls === 0 && dark ? Math.min(1, Math.min(0.14, Math.max(0, L - R.l * 1.3)) + Math.max(0, L - 0.36) / 0.34) : 0; const s = cls >= 5 ? 1 : Math.min(1, L / (R.l * 1.05)) ** (cls === 2 ? 1.2 : 1.6); c = [s, s, s]; } else c = [16, 17, 18].map(k => (d.getUint8(o + k) / 255) ** 1.7 * 0.62);
          g.C.push(...c, 1 - worn); for (let k = 0; k < 3; k++) { box.min[k] = Math.min(box.min[k], p[k]); box.max[k] = Math.max(box.max[k], p[k]); }
        }
        g.I.push(i);
      });
    }
    const A = (data, size, normalized = false, type = 5126) => ({ data, size, type, count: data.length / size, normalized });
    nodes.push({ name: part, children: [], mesh: meshes.length, skin: -1, matrix: null, translation: new Float32Array(3), rotation: new Float32Array([0, 0, 0, 1]), scale: new Float32Array([1, 1, 1]) });
    meshes.push({ name: part, prims: [...groups].map(([m, g]) => ({ attrs: { POSITION: A(new Float32Array(g.P), 3), NORMAL: A(new Float32Array(g.N), 3), TEXCOORD_0: A(new Float32Array(g.U), 2), TANGENT: A(new Float32Array(g.T), 4), COLOR_0: A(Uint16Array.from(g.C, v => Math.round(Math.min(1, Math.max(0, v)) * 65535)), 4, true, 5123) }, index: g.P.length / 3 > 65535 ? new Uint32Array(g.I) : new Uint16Array(g.I), count: g.I.length, mat: m, metres: 1 })) });
  }
  return { meshes, nodes, roots: nodes.map((_, i) => i), skins: [], animations: [], materials, images: [], textures: [], samplers: [], box };
}

// ---------------------------------------------------------------- guns from a .glb file
/**
 * Put a file in client/glb/ and name it here, and it takes the place of our gun in the player's hands. All of it is optional but url:
 *   url      '/glb/akm.glb'
 *   forward  the way its muzzle points in the file: '-z' (ours), '+z', '+x', '-x'
 *   grip     where the web of the shooting hand sits, in the file's own units and axes. Becomes the origin
 *   muzzle   the end of the barrel, in the same units. With grip it gives the scale: the barrel ends exactly where the flash and the tracers start
 *   length   or, without a grip: overall length in metres (an AKM: 0.88). scale: or simply a factor
 *   nudge    [right, up, back] in metres, and turn [pitch, yaw, roll] in degrees, to finish by eye
 *   muzzleScale  thickness of everything in front of `from` (metres ahead of the grip): { from: 0.45, scale: 1.05 }, for barrels that look thin in first person
 *   parts    names of its nodes that move: { mag: 'Magazine', mov: 'Bolt' }. Left out: found by name
 *   finish   which material gets which finish: { Receiver: 'blued', Stock: 'wood' }. Left out: a material without a picture of its own gets one by its name
 */
export const FIT = {
  // rifle: { url: '/glb/akm.glb', forward: '-z', grip: [0, 0, 0], muzzle: [0, 0.028, -0.744], parts: { mag: 'mag', mov: 'mov' } },
};
const AXES = { '-z': [1, 0, 0, 0, 1, 0, 0, 0, 1], '+z': [-1, 0, 0, 0, 1, 0, 0, 0, -1], '+x': [0, 0, -1, 0, 1, 0, 1, 0, 0], '-x': [0, 0, 1, 0, 1, 0, -1, 0, 0] };      // columns: where the file's x, y and z go
const mul3 = (m, v) => [0, 1, 2].map(r => m[r] * v[0] + m[3 + r] * v[1] + m[6 + r] * v[2]);
/** The matrix that puts a model with this fit into weapon space: origin at the trigger hand, muzzle at -z. want: z of the muzzle there (negative, metres). */
export function fitMatrix(g, fit, want) {
  const ax = AXES[fit.forward || '-z']; if (!ax) throw new Error(`fit: forward must be one of ${Object.keys(AXES).join(' ')}`); const a = mul3(ax, g.box.min), b = mul3(ax, g.box.max), lo = a.map((v, i) => Math.min(v, b[i])), hi = a.map((v, i) => Math.max(v, b[i]));
  const muz = fit.muzzle ? mul3(ax, fit.muzzle) : [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]], grip = fit.grip ? mul3(ax, fit.grip) : null, s = fit.scale ?? (grip && want ? want / (muz[2] - grip[2]) : fit.length ? fit.length / (hi[2] - lo[2]) : 1); if (!(s > 0) || !Number.isFinite(s)) throw new Error('fit: the muzzle must lie in front of the grip');
  const o = grip || [muz[0], muz[1], muz[2] - (want || 0) / s], n = fit.nudge || [0, 0, 0], [p, y, r] = (fit.turn || [0, 0, 0]).map(v => v * Math.PI / 360), q = [[Math.sin(p), 0, 0, Math.cos(p)], [0, Math.sin(y), 0, Math.cos(y)], [0, 0, Math.sin(r), Math.cos(r)]].map(k => mat.trs([0, 0, 0], k, [1, 1, 1]));
  const M = new Float32Array([ax[0] * s, ax[1] * s, ax[2] * s, 0, ax[3] * s, ax[4] * s, ax[5] * s, 0, ax[6] * s, ax[7] * s, ax[8] * s, 0, -o[0] * s, -o[1] * s, -o[2] * s, 1]); return mat.mul(mat.trs(n, [0, 0, 0, 1], [1, 1, 1]), mat.mul(q[1], mat.mul(q[0], mat.mul(q[2], M))));
}
const PARTS = { mag: /mag(azine)?/i, mov: /bolt|charg|carrier|slide/i, pump: /pump|fore_?end/i };
/** After loading: which node belongs to which moving part (children go with their parent), which finish each material gets, and the thicker barrel. Before uploading. */
export function prepare(g, fit, M) {
  const own = g.nodes.map(n => Object.keys(PARTS).find(k => fit.parts && fit.parts[k] ? n.name === fit.parts[k] : PARTS[k].test(n.name)) || null), walk = (i, p) => { g.nodes[i].part = own[i] || p; for (const c of g.nodes[i].children) walk(c, g.nodes[i].part); }; g.roots.forEach(i => walk(i, 'body'));
  for (const m of g.materials) { const f = fit.finish && fit.finish[m.name], F = FINISH[f || (!m.baseTex && !m.own ? { steel: 'blued', wood: 'wood', polymer: 'polymer' }[m.kind] : '')]; if (f && !F) throw new Error(`fit: no finish called ${f}`); if (F) { m.kind = F.kind; m.metal = F.metal; m.rough = F.rough; if (F.base) m.base = [...F.base, 1]; } }
  if (fit.muzzleScale) { const inv = mat.inv(M), ms = fit.muzzleScale, ax = mat.mul(M, mat.one()), c = fit.muzzle ? [0, 1, 2].map(r => ax[r] * fit.muzzle[0] + ax[4 + r] * fit.muzzle[1] + ax[8 + r] * fit.muzzle[2] + ax[12 + r]) : [0, 0, 0]; for (const m of g.meshes) for (const p of m.prims) { const P = p.attrs.POSITION.data; for (let i = 0; i < P.length; i += 3) { const v = [0, 1, 2].map(r => M[r] * P[i] + M[4 + r] * P[i + 1] + M[8 + r] * P[i + 2] + M[12 + r]), k = Math.min(1, Math.max(0, (-v[2] - ms.from) / 0.04)), s = 1 + (ms.scale - 1) * k; if (k <= 0) continue; v[0] = c[0] + (v[0] - c[0]) * s; v[1] = c[1] + (v[1] - c[1]) * s; for (let r = 0; r < 3; r++) P[i + r] = inv[r] * v[0] + inv[4 + r] * v[1] + inv[8 + r] * v[2] + inv[12 + r]; } } }
  return g;
}
