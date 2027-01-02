// Blender model files are intact, and the skeleton pose never breaks (no NaN, no stretched bones, no feet through the floor) in any state.
import fs from 'node:fs';
import { pose, poseSpider, poseSoldier, skinFS } from '../client/models.js';
import { buildMapMesh, setCar, setProps } from '../client/mapmesh.js';
import { GUNS } from '../client/guns.js';
import { getMap, MAP_IDS } from '../shared/maps.js';
import { SET_PIECES } from '../shared/campaign.js';
let bad = 0; const no = (m) => { if (bad++ < 25) console.log('✗ ' + m); };
const dir = new URL('../client/models/', import.meta.url), idx = JSON.parse(fs.readFileSync(new URL('models.json', dir)));
const KIND = { common_a: 'common', common_b: 'common', common_c: 'common', common_d: 'common', lurker: 'lurker', tether: 'tether', bloater: 'bloater', spitter: 'spitter', brute: 'brute', weeper: 'weeper', rammer: 'rammer', crawler: 'crawler', vanguard: 'vanguard', spider: 'spider' };
/** Triangles close up, never below Left 4 Dead 2: about 5,000 for its common infected and 13,836 for its average player model. */
const floorOf = (n) => n.startsWith('common') ? 5000 : 13836;
let poses = 0, bytes = 0;
for (const [name, k] of Object.entries(KIND)) {
  const m = idx[name]; if (!m) { no(name + ' missing from models.json'); continue; }
  const b = fs.readFileSync(new URL(name + '.bin', dir)); bytes += b.length;
  for (const e of ['c', 'n', 'm']) { const f = fs.readFileSync(new URL(`${name}.${e}.webp`, dir)); bytes += f.length; if (f.toString('latin1', 8, 12) !== 'WEBP') no(`${name}.${e} is not webp`); }
  if (m.lods[0].ni / 3 < floorOf(name)) no(`${name}: only ${m.lods[0].ni / 3 | 0} triangles`); if (m.lods.length !== 3) no(name + ': needs 3 levels of detail');
  if (m.stride !== 36 || !m.j.eyeL || !m.hs || !m.hair) no(name + ': built by an old art/infected.py');
  m.lods.forEach((l, q) => {
    if (l.i + l.ni * 2 > b.length) return no(`${name} lod ${q}: file too short`);
    for (let i = 0; i < l.nv; i++) { const o = l.v + i * 36; if (b.readUInt16LE(o + 6) > 6) no(`${name}: bad region`); let w = 0; for (let j = 0; j < 4; j++) { if (b[o + 12 + j] > 16) no(`${name}: bad bone`); w += b[o + 16 + j]; } if (w !== 255) no(`${name} lod ${q} vertex ${i}: weights add up to ${w}`); }
    for (let i = 0; i < l.ni; i++) if (b.readUInt16LE(l.i + i * 2) >= l.nv) no(`${name}: index out of range`);
  });
  const J = m.j, N = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uaL', 'laL', 'haL', 'uaR', 'laR', 'haR', 'thL', 'caL', 'ftL', 'thR', 'caR', 'ftR'], at = (B, i, v) => [0, 1, 2].map(r => B[i * 12 + r * 4] * v[0] + B[i * 12 + r * 4 + 1] * v[1] + B[i * 12 + r * 4 + 2] * v[2] + B[i * 12 + r * 4 + 3]), D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (let st = 0; st < 13; st++) for (let s = 0; s < 40; s++) for (const corpse of [null, { t0: 0 }, { t0: 0, hs: 1 }]) {
    if (corpse && st) continue; poses++;
    const e = { k, rx: 5, ry: 1.5, rz: -7, ra: s, st, walk: s * 1.37, speed: s % 4 * 2.2, seed: (s + 0.5) / 40, atk: s % 5 * 0.1 }, p = k === 'spider' ? poseSpider(J, idx.spiderarm.j, e, s * 0.22, { corpse }) : pose(J, e, s * 0.22, { corpse });
    if (p.arms) for (const B of p.arms) { if (B.some(v => !Number.isFinite(v))) no('spider arms: NaN'); for (const [a, b2] of [[5, 6], [6, 7], [8, 9], [9, 10]]) { const Q = idx.spiderarm.j, g = D(at(B, a, Q[N[b2]]), at(B, b2, Q[N[b2]])); if (g > 0.03) no(`spider extra arm state ${st}: gap ${g.toFixed(3)}`); } if (!corpse) for (const h of [7, 10]) { const y = at(B, h, idx.spiderarm.j[N[h]])[1] - 1.5; if (y < -0.02 || y > 1.9) no(`spider extra hand at ${y.toFixed(2)} in state ${st}`); } }
    if (p.B.some(v => !Number.isFinite(v))) { no(`${name} state ${st}: NaN`); continue; }
    for (const [a, b2] of [[5, 6], [6, 7], [8, 9], [9, 10], [11, 12], [12, 13], [14, 15], [15, 16], [0, 1], [1, 2], [2, 3], [3, 4]]) {       // both ends of every joint agree: nothing tears
      const g = D(at(p.B, a, J[N[b2]]), at(p.B, b2, J[N[b2]])); if (g > 0.03) no(`${name} state ${st}${corpse ? ' corpse' : ''} seed ${s}: ${N[a]}-${N[b2]} gap ${g.toFixed(3)}`); }
    if (st !== 4) for (const f of [13, 16]) { const y = at(p.B, f, J[N[f]])[1] - 1.5; if (y < 0 || y > 1.1) no(`${name} state ${st}: ankle at ${y.toFixed(2)}`); }
    if (!corpse && D(p.head, [5, 1.5, -7]) > 3) no(`${name} state ${st}: head far away`);
  }
}
{ const src = fs.readFileSync(new URL('../client/gl.js', import.meta.url), 'utf8'), a = src.indexOf('const FS = `') + 12; try { const f = skinFS(src.slice(a, src.indexOf('`;', a))); if (/vNor/.test(f)) no('character shader still uses vNor'); } catch (e) { no(e.message); } }
const opsrc = fs.readFileSync(new URL('../client/settings.js', import.meta.url), 'utf8'), ops = [...opsrc.matchAll(/\{ name: '(\w+)',\s+camo:/g)].map(m => 'op_' + m[1].toLowerCase()); if (ops.length !== 6) no('expected 6 operators, found ' + ops.length);
for (const name of ops) {
  const m = idx[name]; if (!m) { no(name + ' missing from models.json'); continue; }
  const b = fs.readFileSync(new URL(name + '.bin', dir)), J = m.j; bytes += b.length; for (const e of ['c', 'n', 'm']) bytes += fs.statSync(new URL(`${name}.${e}.webp`, dir)).size;
  if (m.lods[0].ni / 3 < floorOf(name)) no(`${name}: only ${m.lods[0].ni / 3 | 0} triangles`);
  for (const l of m.lods) { if (l.i + l.ni * 2 > b.length) no(name + ': file too short'); for (let i = 0; i < l.ni; i++) if (b.readUInt16LE(l.i + i * 2) >= l.nv) no(name + ': index out of range'); }
  if (J.headTop[1] > 1.95 || J.uaL[1] < 1.25) no(name + ' no longer fits the player hitbox');
  for (let s = 0; s < 300; s++) for (const lying of [false, true]) {
    const y = s, c = Math.cos(y), n = Math.sin(y), W = (x, h, z) => [3 + c * x + n * z, 2 + h, 4 - n * x + c * z], r = (k) => (Math.sin(s * 12.9 + k * 78.2) * 43758.5) % 1; poses++;
    const w = [W(-0.05 + r(1) * 0.2, 1.3 + r(2) * 0.4, -0.55), W(0.12, 1.25 + r(3) * 0.4, -0.2)], p = poseSoldier(J, { lying, hip: W(0, lying ? 0.26 : 0.7 + Math.abs(r(4)) * 0.26, 0), yaw: y, pit: lying ? (s % 2 ? 1.5 : -1.5) : r(5) * 0.4, roll: r(6) * 0.2, twist: -0.5, headPitch: r(7), ankles: [W(-0.1, 0.1, r(8) * 0.4), W(0.1, 0.1, r(9) * 0.4)], kneeHint: [-n, 0, -c], wrists: w, elbowHint: () => [0, -1, 0] });
    if (p.B.some(v => !Number.isFinite(v))) { no(name + ': NaN'); continue; }
    if (!lying) for (const [i, k] of [[0, 7], [1, 10]]) { const arm = (a, b) => Math.hypot(...J[a].map((v, q) => v - J[b][q])), S_ = i ? 'R' : 'L'; if (Math.hypot(...p.T[k - 2].map((v, a) => v - w[i][a])) > 1.27 * (arm('ua' + S_, 'la' + S_) + arm('la' + S_, 'ha' + S_))) continue; /* no gun is held that far out */ const g = Math.hypot(...p.T[k].map((v, a) => v - w[i][a])); if (g > 0.04) no(`${name} seed ${s}: hand ${i ? 'R' : 'L'} misses the gun by ${g.toFixed(2)}`); }
  }
}
const cars = ['car', 'car_hatch', 'car_suv'].map(n => {
  const car = fs.readFileSync(new URL(n + '.bin', dir)); bytes += car.length; if (car.length % 60) no(n + '.bin is not whole triangles'); if (car.length / 60 < 14000 || car.length / 60 > 24000) no(`${n}: ${car.length / 60} triangles`);
  let y1 = 0, hx = 0, hz = 0; for (let o = 0; o < car.length; o += 20) { hx = Math.max(hx, Math.abs(car.readFloatLE(o))); y1 = Math.max(y1, car.readFloatLE(o + 4)); hz = Math.max(hz, Math.abs(car.readFloatLE(o + 8))); }
  if (hx > 1.12 || hz > 2.27 || y1 > 1.70 || y1 < 1.5) no(`${n} no longer matches its collision box: ${hx.toFixed(2)} ${y1.toFixed(2)} ${hz.toFixed(2)}`); return car.buffer.slice(car.byteOffset, car.byteOffset + car.length);
});
setCar(cars);
const read = (f) => { const b = fs.readFileSync(new URL(f, dir)); bytes += b.length; return b; }, buf = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
for (const f of ['props', 'big']) {
  const b = read(f + '.bin'), ix = JSON.parse(read(f + '.json')); let end = 0;
  for (const [n, [first, count, box]] of Object.entries(ix)) {
    if (first !== end || count % 3 || !count) no(`${f}: ${n} is out of step with its index`); end = first + count;
    if (box) { const want = SET_PIECES[n]; if (!want) no(n + ' is not used'); else [box[3] - box[0], box[4] - box[1], box[5] - box[2]].forEach((v, a) => { if (Math.abs(v - want[a]) > (a === 2 ? 0.3 : 0.16)) no(`${n}: axis ${a} is ${v.toFixed(2)} m, the map expects ${want[a]}`); }); }
  }
  if (end * 20 !== b.length) no(f + '.bin has the wrong length'); setProps(buf(b), ix);
}
// ---- guns and hands: files match their index, enough detail close up, every part inside the gun, all three levels there
{ const G = JSON.parse(read('guns.json')), ids = Object.keys(GUNS);
  const check = (what, b, nv, parts) => { let v = 0, i = 0; for (const [k, [v0, n, i0, ni]] of Object.entries(parts)) { if (v0 !== v || i0 !== i || ni % 3) no(`${what} ${k}: out of step with its index`); v += n; i += ni; for (let t = 0; t < ni; t++) if (b.readUInt16LE(nv * 20 + (i0 + t) * 2) >= n) { no(`${what} ${k}: index out of range`); break; } } if (v !== nv || b.length !== nv * 20 + i * 2) no(what + ': wrong length'); };
  for (const id of ids) { const g = G[id]; if (!g) { no('no model for ' + id); continue; } const b = read(`guns/${id}.bin`); check(id, b, g.nv, g.parts);
    const held = ['body', 'mov', 'mag', 'pump'].reduce((n, k) => n + (g.parts[k] ? g.parts[k][3] / 3 : 0), 0); if (held < 15000) no(`${id}: only ${held | 0} triangles`); for (const k of ['lod1', 'lod2']) if (!g.parts[k]) no(`${id}: no ${k}`);
    let z = 9; for (let i = 0; i < g.nv; i++) z = Math.min(z, b.readFloatLE(i * 20 + 8)); if (Math.abs(z - GUNS[id].muzzle) > 0.05) no(`${id}: muzzle at ${z.toFixed(3)}, the game fires from ${GUNS[id].muzzle}`); if (!(g.meta.ads[0] > 0.04)) no(id + ': no sight height'); }
  // gunsmith parts: every part a player can pick is modelled in two levels, and the index matches the file
  { const { PARTS } = await import('../shared/gunsmith.js'), K = JSON.parse(read('guns/parts.json')), pb = read('guns/parts.bin'); let e = 0, v = 0; for (const [n, m] of Object.entries(K.parts)) for (const l of ['p', 'l']) { const [v0, c, i0, ni] = m[l] || []; if (v0 !== v || i0 !== e || ni % 3) no(`part ${n}: out of step with its index`); v += c; e += ni; }
    if (v !== K.nv || pb.length !== K.nv * 20 + e * 2) no('gun parts: wrong length'); let n = 0; for (const [slot, list] of Object.entries(PARTS)) { if (list.length !== 8) no(`${slot}: ${list.length} parts, not 8`); for (const q of list) { n++; if (!K.parts[`${slot}_${q.id}`] && q.id !== 'none' && !Object.keys(K.parts).some(k => k.startsWith(slot + '_'))) no(`no model for ${slot} ${q.id}`); else if (!K.parts[`${slot}_${q.id}`]) console.log(`  drawn with the gun's own mesh: ${slot} ${q.id}`); } } console.log(`${n} gun parts`); }
  const H = JSON.parse(read('hands.json')), hb = read('hands.bin'); check('hands', hb, H.nv, H.parts); for (const p of ['grip', 'cup', 'support']) if (!H.parts[p + 0] || !H.parts[p + 1] || !H.meta[p]) no('hand pose missing: ' + p); console.log(`${ids.length} guns, 3 hand poses`); }
const TEX = new URL('../client/textures/', import.meta.url); let tex = 0;
for (const n of ['brick', 'asphalt', 'concrete', 'floor', 'stone', 'wood', 'crate', 'metal', 'rust', 'olive', 'blue', 'red', 'wall']) for (const e of ['c', 'd']) { try { const b = fs.readFileSync(new URL(`${n}.${e}.webp`, TEX)); tex += b.length; if (b.toString('latin1', 8, 12) !== 'WEBP') no(`${n}.${e} is not webp`); } catch { no(`texture ${n}.${e} missing`); } }
console.log(`${(tex / 1048576).toFixed(1)} MB of surfaces`);
for (const id of MAP_IDS) { const map = getMap(id), t = Date.now(); const g = buildMapMesh(map), cars = (map.decor || []).filter(d => d.k === 'car').length; if (cars && !g.carpaint) no(id + ': cars missing'); console.log(`${id}: ${cars} cars, ${(Object.values(g).reduce((n, a) => n + a.length, 0) / 33000 | 0)}k triangles, built in ${Date.now() - t} ms`); }
console.log(`${poses} poses, ${(bytes / 1048576).toFixed(1)} MB of models`); console.log(bad ? `Models: ${bad} problems` : 'Models OK'); process.exit(bad ? 1 : 0);
