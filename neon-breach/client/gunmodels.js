// Blender-built guns and hands (art/guns.py, art/hands.py): loading, and unpacking into the renderer's vertex format.
// File: shared 20-byte vertices (position 3f, normal 3b, class b, colour 4b) of every part, then 16-bit indices. The json says where each part starts.
// Until a file has arrived (or if it never does) the callers draw the older procedural shapes from guns.js / hands.js.
import * as G from './geom.js';
import { GUNS } from './guns.js';
import { cutsFor, placed } from './kits.js';
import { FIT, buildGun, fitMatrix, prepare } from './gunpbr.js';
import { mat } from './glb.js';

const get = (u, bin) => fetch(u).then(q => { if (!q.ok) throw new Error('missing ' + u); return bin ? q.arrayBuffer() : q.json(); });
let index = null, handIndex = null, hands = null, started = null;
const files = new Map();                                             // gun id -> { buf } once loaded, null while loading or failed

/** Unpack one part. `keep(cls)` picks classes, `col(rgb, cls)` maps the baked colour. `cut`: boxes [z0, z1, y0, y1]; triangles whose middle falls in one are left out (a stock or a sight that a fitted part replaces). */
function unpack(buf, nv, [v0, , i0, ni], keepCls, col, cut, soft = false) {
  const d = new DataView(buf), at = nv * 20 + i0 * 2, vtx = (i) => (v0 + d.getUint16(at + i * 2, true)) * 20; let n = 0, T = 0;
  const gone = cut ? (t) => { let y = 0, z = 0; for (let q = 0; q < 3; q++) { const o = vtx(t + q); y += d.getFloat32(o + 4, true) / 3; z += d.getFloat32(o + 8, true) / 3; } return cut.some(b => z > b[0] && z < b[1] && y > b[2] && y < b[3]); } : () => false;
  const keep = (c) => keepCls(c) && !gone(T);
  for (let t = 0; t < ni; t += 3) { T = t; if (keep(d.getUint8(vtx(t) + 15))) n += 3; }
  const out = new Float32Array(n * G.STRIDE); let k = 0;
  for (let t = 0; t < ni; t += 3) {
    T = t; if (!keep(d.getUint8((v0 + d.getUint16(at + t * 2, true)) * 20 + 15))) continue;
    // how sharply this triangle bends (radians per centimetre): where the finish has rubbed off. Flat plates 0, barrels about 1, the edge of a milled part 5 and up
    let bend = 0; if (!soft) for (let q = 0; q < 3; q++) { const a = vtx(t + q), b = vtx(t + (q + 1) % 3); let dn = 0, dp = 0; for (let k = 0; k < 3; k++) { dn += ((d.getInt8(a + 12 + k) - d.getInt8(b + 12 + k)) / 127) ** 2; dp += (d.getFloat32(a + k * 4, true) - d.getFloat32(b + k * 4, true)) ** 2; } bend = Math.max(bend, Math.sqrt(dn) / Math.max(Math.sqrt(dp), 2e-4) / 100); }
    for (let q = 0; q < 3; q++, k += G.STRIDE) {
      const o = (v0 + d.getUint16(at + (t + q) * 2, true)) * 20, c = col([d.getUint8(o + 16) / 255, d.getUint8(o + 17) / 255, d.getUint8(o + 18) / 255], d.getUint8(o + 15));
      for (let a = 0; a < 3; a++) { out[k + a] = d.getFloat32(o + a * 4, true); out[k + 3 + a] = d.getInt8(o + 12 + a) / 127; out[k + 6 + a] = c[a]; }
      out[k + 9] = soft ? out[k + 2] * 6 : bend; out[k + 10] = soft ? out[k + 1] * 6 : 0;
    }
  }
  return out;
}

async function loadGun(id) {
  if (files.has(id) || !index || !index[id]) return; files.set(id, null);
  try {
    const buf = await get(`/models/guns/${id}.bin`, true), want = index[id]; let nv = 0, ni = 0; for (const p of Object.values(want.parts)) { nv += p[1]; ni += p[3]; }
    if (nv !== want.nv || buf.byteLength !== nv * 20 + ni * 2) throw new Error('file and index are out of step');
    const g = GUNS[id], m = want.meta; g.ads = { y: m.ads[0], z: m.ads[1] }; g.foreY = m.foreY; g.foreV = !!m.foreV; g.meta = m; files.set(id, { buf });
  } catch (e) { console.warn(`gun ${id}: ${e.message}`); }
}
const FIRST = ['pistol', 'smg', 'mp5', 'mossberg', 'shotgun', 'rifle', 'm4', 'aug', 'spas', 'sniper', 'p90', 'revolver', 'deagle', 'launcher'];      // what the campaign uses, in the order it turns up
/** Start downloading: hands and the campaign's guns now, the others the first time they are drawn. */
export function preloadGuns() {
  return started ||= (async () => {
    try { const [j, b] = await Promise.all([get('/models/hands.json'), get('/models/hands.bin', true)]); handIndex = j; hands = b; } catch (e) { console.warn('hands: ' + e.message); }
    try { index = await get('/models/guns.json'); } catch (e) { return console.warn('guns: ' + e.message); }
    for (const id of FIRST) await loadGun(id);
  })();
}
// ---- the gunsmith's parts: one file with all of them, fetched the first time one is needed
let kitIndex = null, kitBuf = null, kitAsked = false;
export function loadKits() {
  if (kitAsked) return; kitAsked = true;
  Promise.all([get('/models/guns/parts.json'), get('/models/guns/parts.bin', true)]).then(([j, b]) => { if (b.byteLength !== j.nv * 20 + Object.values(j.parts).reduce((a, p) => a + (p.p[3] + p.l[3]) * 2, 0)) throw new Error('file and index are out of step'); kitIndex = j; kitBuf = b; }).catch(e => console.warn('gun parts: ' + e.message));
}
/** Height of every scope's sight line above its rail, once loaded. */
export const scopeHeights = () => kitIndex && (kitIndex.heights ||= Object.fromEntries(Object.entries(kitIndex.parts).filter(([, p]) => p.h).map(([k, p]) => [k, p.h])));
export function drawKitPart(R, name, at, rot, { scale = 1, low = false } = {}) {
  const p = kitIndex && kitIndex.parts[name]; if (!p) return false;
  if (usePBR(R)) { const g = pbrModel(R, `kit:${name}${low ? ':mid' : ''}`, () => buildGun(name, kitBuf, kitIndex.nv, { body: low ? p.l : p.p })); if (g) return drawPBR(R, g, at, Array.from(rot), scale, { body: {} }); }
  GROUPS.forEach(([tex, cls, spec, emit], gi) => { const mesh = R.loftMesh(`kit:${name}:${gi}${low ? 'l' : ''}`, () => unpack(kitBuf, kitIndex.nv, low ? p.l : p.p, c => cls.includes(c), c => c)); if (mesh && mesh.count) { R.texture(tex, 1); R.drawBaked(mesh, at[0], at[1], at[2], rot, spec, emit, scale); } });
  R.texture('plain'); return true;
}
// ---- melee weapons: one file with all five
let blunt = null, bluntBuf = null, bluntAsked = false;
export function loadMelee() {
  if (bluntAsked) return; bluntAsked = true;
  Promise.all([get('/models/guns/melee.json'), get('/models/guns/melee.bin', true)]).then(([j, b]) => { if (b.byteLength !== j.nv * 20 + Object.values(j.parts).reduce((a, p) => a + (p.p[3] + p.l[3]) * 2, 0)) throw new Error('file and index are out of step'); blunt = j; bluntBuf = b; }).catch(e => console.warn('melee: ' + e.message));
}
export const meleeReady = () => { loadMelee(); return !!blunt; };
export function drawMeleeModel(R, id, at, rot, { scale = 1, low = false } = {}) {
  if (!meleeReady()) return false; const p = blunt.parts[id]; if (!p) return false;
  GROUPS.forEach(([tex, cls, spec, emit], gi) => { const mesh = R.loftMesh(`melee:${id}:${gi}${low ? 'l' : ''}`, () => unpack(bluntBuf, blunt.nv, low ? p.l : p.p, c => cls.includes(c), c => c)); if (mesh && mesh.count) { R.texture(tex, 1); R.drawBaked(mesh, at[0], at[1], at[2], rot, spec, emit, scale); } });
  R.texture('plain'); return true;
}
// ---- what you throw (art/throwables.py): z up. Glass is a part of its own, drawn see-through over what is inside it
let thr = null, thrBuf = null, thrAsked = false;
export function loadThrow() {
  if (thrAsked) return; thrAsked = true;
  Promise.all([get('/models/guns/throw.json'), get('/models/guns/throw.bin', true)]).then(([j, b]) => { if (b.byteLength !== j.nv * 20 + Object.values(j.parts).reduce((a, p) => a + (p.p[3] + (p.l ? p.l[3] : 0)) * 2, 0)) throw new Error('file and index are out of step'); thr = j; thrBuf = b; }).catch(e => console.warn('throwables: ' + e.message));
}
export function drawThrowModel(R, id, at, rot, { low = false } = {}) {
  loadThrow(); const p = thr && thr.parts[id]; if (!p) return false;
  GROUPS.forEach(([tex, cls, spec, emit], gi) => { const mesh = R.loftMesh(`throw:${id}:${gi}${low ? 'l' : ''}`, () => unpack(thrBuf, thr.nv, low ? p.l : p.p, c => cls.includes(c), c => c)); if (mesh && mesh.count) { R.texture(gi === 1 ? 'fabric' : tex, 1); R.drawBaked(mesh, at[0], at[1], at[2], rot, gi === 1 ? 0.04 : spec, emit); } });
  const g = !low && thr.parts[id + '_g']; if (g) { const mesh = R.loftMesh(`throw:${id}:glass`, () => unpack(thrBuf, thr.nv, g.p, () => true, c => c)); R.texture('plain', 1); R.drawBaked(mesh, at[0], at[1], at[2], rot, 2.4, 0, 1, id === 'bile' ? 0.36 : 0.5); }
  R.texture('plain'); return true;
}
export const gunReady = (id) => { const f = files.get(id); if (!f && index && !files.has(id)) loadGun(id); return !!f; };

// ---- the same guns with physically based materials (client/gunpbr.js, client/pbr.js): what is drawn up close. Until one is ready, or without WebGL 2, the plain drawing below does it
const pbr = new Map(); let fits = null;
/** Ready model, or null while it is being made. Keeps the newest sixty: fitted parts cut a gun differently each time. */
function pbrModel(R, key, make) { const had = pbr.get(key); if (had) { had.used = performance.now(); return had.g; } const e = { g: null, used: performance.now() }; pbr.set(key, e); Promise.resolve().then(make).then(g => R.glb.upload(g)).then(g => { e.g = g; }).catch(x => console.warn(`gun ${key}: ${x.message}`)); if (pbr.size > 60) { const old = [...pbr].filter(([, v]) => v.g).sort((a, b) => a[1].used - b[1].used)[0]; if (old) { R.glb.free(old[1].g); pbr.delete(old[0]); } } return null; }
/** parts: { name: metres back } or null for those not drawn. */
function drawPBR(R, g, at, rot, scale, parts, place = null) {
  const M = new Float32Array([rot[0] * scale, rot[1] * scale, rot[2] * scale, 0, rot[3] * scale, rot[4] * scale, rot[5] * scale, 0, rot[6] * scale, rot[7] * scale, rot[8] * scale, 0, at[0], at[1], at[2], 1]);
  const rest = place ? g.rest : null, world = g.nodes.map((n, i) => { const k = n.part || n.name, b = parts[k]; if (b === undefined || b === null) return null; const m = mat.trs([b.x || 0, b.y || 0, b.z || 0], [0, 0, 0, 1], [1, 1, 1]); return place ? mat.mul(m, mat.mul(place, rest[i])) : m; });
  return R.glb.draw(g, { matrix: M, world, exposure: R.state.inVM ? 2.9 : undefined });
}
/** A gun out of a .glb file instead of ours (FIT in client/gunpbr.js). */
function fitted(R, id) {
  const fit = FIT[id]; if (!fit) return null; fits ||= {}; const f = fits[id] ||= { M: null }; const g = pbrModel(R, 'file:' + id, async () => { const g = await R.glb.read(fit.url); f.M = fitMatrix(g, fit, GUNS[id].muzzle); return prepare(g, fit, f.M); }); return g && { g, M: f.M };
}
const own = (R, id, gold, cut) => pbrModel(R, `${id}${gold ? ':gold' : ''}${cut ? ':' + cut.key : ''}`, () => { const ps = index[id].parts; return buildGun(id, files.get(id).buf, index[id].nv, Object.fromEntries(['body', 'mov', 'pump', 'mag'].filter(k => ps[k]).map(k => [k, ps[k]])), { gold, cut: cut && cut.out }); });
const usePBR = (R) => R.glb && R.glb.ok && !(typeof window !== 'undefined' && window.__noPbrGuns);
// ---- guns. Class: 0 blued steel, 1 polymer, 2 wood, 3 olive polymer, 4 bare steel, 5 brass, 6 lens, 7 lit dot, 8 accent
const GROUPS = [['gunmetalS', [0, 4], 0.5, 0], ['polymerS', [1, 3, 8], 0.22, 0], ['gunwoodS', [2], 0.3, 0], ['brassS', [5], 0.7, 0], ['lensS', [6], 1.2, 0], ['plain', [7], 0, 1]];
/** Draw one part of a gun (body | mov | mag | pump | lod1 | lod2) with its origin at `at` and orientation `rot`. `about` re-centres the part (loose magazines turn about their middle). */
export function drawGunPart(R, id, part, at, rot, { gold = false, scale = 1, about = null, cut = null } = {}) {
  const f = files.get(id), p = f && index[id].parts[part]; if (!p) return false;
  if (!part.startsWith('lod') && usePBR(R)) { const file = !cut && fitted(R, id), g = file ? file.g : own(R, id, gold, cut); if (g) return drawPBR(R, g, at, rot, scale, { [part]: about ? { x: -about[0], y: -about[1], z: -about[2] } : {} }, file ? file.M : null); }
  GROUPS.forEach(([tex, cls, spec, emit], gi) => {
    const make = (keep, col) => () => { const m = unpack(f.buf, index[id].nv, p, keep, col, cut && cut.out); if (about) for (let i = 0; i < m.length; i += G.STRIDE) for (let a = 0; a < 3; a++) m[i + a] -= about[a]; return m; };
    const key = `gunB:${id}:${part}:${gi}${about ? 'c' : ''}${cut ? 'x' + cut.key : ''}`, plate = gold && gi === 0;
    const mesh = R.loftMesh(key + (plate ? 'x' : ''), make(c => cls.includes(c) && !(plate && c === 4), c => c));
    if (mesh && mesh.count) { R.texture(tex, 1); R.drawBaked(mesh, at[0], at[1], at[2], rot, spec, emit, scale); }
    if (plate) { const g = R.loftMesh(key + 'g', make(c => c === 4, c => { const v = Math.min(1, c[1] / 0.5); return [v, v * 0.76, v * 0.2]; })); if (g && g.count) { R.texture('plain', 1); R.drawBaked(g, at[0], at[1], at[2], rot, 1.1, 0.2, scale); } }
  });
  R.texture('plain'); return true;
}
/** Whole gun. kick 0..1 slides the action back, pump = metres the forend is pulled, noMag hides the magazine. */
export function drawGunModel(R, id, at, rot, { lod = 0, gold = false, scale = 1, kick = 0, pump = 0, noMag = false, kit = null } = {}) {
  if (!gunReady(id)) return false;
  let cut = null;
  if (kit && kit !== '000000' && lod < 2) {
    loadKits();
    if (kitIndex) {
      cut = cutsFor(id, kit);
      for (const [name, p, moves, sc = 1] of placed(id, kit)) { if (moves === 'mag' && noMag) continue; const z = p[2] + (moves === 'pump' ? Math.min(pump, index[id].meta.pump || 0) : 0), w = [p[0] * scale, p[1] * scale, z * scale]; drawKitPart(R, name, [0, 1, 2].map(a => at[a] + rot[a] * w[0] + rot[3 + a] * w[1] + rot[6 + a] * w[2]), rot, { scale: scale * sc, low: lod > 0 }); }
    }
  }
  if (lod === 1 && usePBR(R)) { const g = pbrModel(R, `${id}:mid${gold ? ':gold' : ''}${cut ? ':' + cut.key : ''}`, () => buildGun(id, files.get(id).buf, index[id].nv, { body: index[id].parts.lod1 }, { gold, cut: cut && cut.out })); if (g) return drawPBR(R, g, at, rot, scale, { body: {} }); }      // in a teammate's hands: the same metal and wood on a lighter mesh
  if (lod) return drawGunPart(R, id, 'lod' + lod, at, rot, { gold, scale, cut });
  const ps = index[id].parts, m = index[id].meta, back = (d) => [at[0] + rot[6] * d * scale, at[1] + rot[7] * d * scale, at[2] + rot[8] * d * scale];
  if (usePBR(R)) { const file = !cut && fitted(R, id), g = file ? file.g : own(R, id, gold, cut); if (g) return drawPBR(R, g, at, rot, scale, { body: {}, mov: { z: kick * (m.travel || 0) }, pump: { z: Math.min(pump, m.pump || 0) }, mag: noMag ? null : {} }, file ? file.M : null); }
  drawGunPart(R, id, 'body', at, rot, { gold, scale, cut });
  if (ps.mov) drawGunPart(R, id, 'mov', back(kick * (m.travel || 0)), rot, { gold, scale, cut });
  if (ps.pump) drawGunPart(R, id, 'pump', back(Math.min(pump, m.pump || 0)), rot, { gold, scale });
  if (ps.mag && !noMag) drawGunPart(R, id, 'mag', at, rot, { gold, scale });
  return true;
}
export const magCentre = (id) => index && index[id] && index[id].meta.mag;

// ---- hands. Class: 0 glove, 1 skin, 2 dark trim
export const handsReady = () => !!hands;
export const handMeta = (pose) => handIndex.meta[pose];
/** Draw a hand: pose grip | cup | support as modelled; mirror = the other hand. */
export function drawHandModel(R, pose, mirror, skin, glove, M, pos, lod = 0) {
  const q = (c) => c.map(v => Math.round(v * 30)).join('.');
  for (const [tex, cls, tint, spec] of [['gloveS', [0, 2], glove, 0.1], ['skinS', [1], skin, 0.3]]) {
    const mesh = R.loftMesh(`handB:${pose}${lod}${mirror ? 'm' : ''}:${tex}:${q(tint)}`, () => {
      const m = unpack(hands, handIndex.nv, handIndex.parts[pose + (lod ? 1 : 0)], c => cls.includes(c), (c, k) => c.map((v, a) => v * 1.6 * tint[a] * (k === 2 ? 0.55 : 1)), null, true);
      if (mirror) for (let i = 0; i < m.length; i += G.STRIDE * 3) { for (let v = 0; v < 3; v++) { m[i + v * G.STRIDE] *= -1; m[i + v * G.STRIDE + 3] *= -1; } for (let a = 0; a < G.STRIDE; a++) { const x = m[i + G.STRIDE + a]; m[i + G.STRIDE + a] = m[i + 2 * G.STRIDE + a]; m[i + 2 * G.STRIDE + a] = x; } }
      return m;
    });
    R.texture(tex); R.drawBaked(mesh, pos[0], pos[1], pos[2], M, spec, 0, 1);
  }
  R.texture('plain');
}
/** Sleeve with soft folds: SLEEVE metres along y, the cuff at the negative end. */
export const SLEEVE = 0.6;
export function sleeveMesh(R, tint) {
  return R.loftMesh('sleeve:' + tint.map(v => Math.round(v * 30)).join('.'), () => {
    const NU = 40, NV = 46, P = [], out = []; const r = (t, a) => { const cuff = t < 0.055 ? 0.0022 : t < 0.075 ? -0.0012 : 0, fold = (G.fbm3(Math.cos(a) * 1.3 + 3, t * 9 + Math.sin(a * 1.0) * 0.8, Math.sin(a) * 1.3, 4) - 0.5) * 0.017 * Math.min(1, t * 6); return 0.0355 + 0.019 * t + cuff + fold; };
    const pt = (t, a) => { const q = r(t, a); return [q * Math.cos(a), (t - 0.5) * SLEEVE, q * Math.sin(a)]; };
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const t = j / NV, a = i / NU * 2 * Math.PI, p = pt(t, a), u = pt(t, a + 0.02), v = pt(Math.min(1, t + 0.006), a), w = pt(Math.max(0, t - 0.006), a), e1 = [u[0] - p[0], 0, u[2] - p[2]], e2 = [v[0] - w[0], v[1] - w[1], v[2] - w[2]];
      let n = [e2[1] * e1[2] - e2[2] * e1[1], e2[2] * e1[0] - e2[0] * e1[2], e2[0] * e1[1] - e2[1] * e1[0]]; if (n[0] * p[0] + n[2] * p[2] < 0) n = n.map(x => -x); const l = Math.hypot(...n) || 1, sh = 0.72 + Math.max(-0.25, Math.min(0.35, (r(t, a) - 0.0355 - 0.019 * t) * 40));
      P.push([...p, n[0] / l, n[1] / l, n[2] / l, tint[0] * sh, tint[1] * sh, tint[2] * sh, i / NU * 2, t * 3]); }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; for (const k of [a, b, a + 1, a + 1, b, b + 1]) out.push(...P[k]); }
    return new Float32Array(out);
  });
}
