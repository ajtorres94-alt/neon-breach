// Blender model files are intact, and the skeleton pose never breaks (no NaN, no stretched bones, no feet through the floor) in any state.
import fs from 'node:fs';
import { pose, skinFS } from '../client/models.js';
import { buildMapMesh, setCar } from '../client/mapmesh.js';
import { CAMPAIGN, CAMPAIGN_IDS } from '../shared/campaign.js';
let bad = 0; const no = (m) => { if (bad++ < 25) console.log('✗ ' + m); };
const dir = new URL('../client/models/', import.meta.url), idx = JSON.parse(fs.readFileSync(new URL('models.json', dir)));
const KIND = { common_a: 'common', common_b: 'common', common_c: 'common', common_d: 'common', lurker: 'lurker', tether: 'tether', bloater: 'bloater', spitter: 'spitter', brute: 'brute', weeper: 'weeper' };
let poses = 0, bytes = 0;
for (const [name, k] of Object.entries(KIND)) {
  const m = idx[name]; if (!m) { no(name + ' missing from models.json'); continue; }
  const b = fs.readFileSync(new URL(name + '.bin', dir)); bytes += b.length;
  for (const e of ['c', 'n', 'm']) { const f = fs.readFileSync(new URL(`${name}.${e}.webp`, dir)); bytes += f.length; if (f.toString('latin1', 8, 12) !== 'WEBP') no(`${name}.${e} is not webp`); }
  m.lods.forEach((l, q) => {
    if (l.i + l.ni * 2 > b.length) return no(`${name} lod ${q}: file too short`);
    for (let i = 0; i < l.nv; i++) { const o = l.v + i * 20; if (b.readUInt16LE(o + 6) > 4) no(`${name}: bad region`); let w = 0; for (let j = 0; j < 4; j++) { if (b[o + 12 + j] > 16) no(`${name}: bad bone`); w += b[o + 16 + j]; } if (w !== 255) no(`${name} lod ${q} vertex ${i}: weights add up to ${w}`); }
    for (let i = 0; i < l.ni; i++) if (b.readUInt16LE(l.i + i * 2) >= l.nv) no(`${name}: index out of range`);
  });
  const J = m.j, N = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uaL', 'laL', 'haL', 'uaR', 'laR', 'haR', 'thL', 'caL', 'ftL', 'thR', 'caR', 'ftR'], at = (B, i, v) => [0, 1, 2].map(r => B[i * 12 + r * 4] * v[0] + B[i * 12 + r * 4 + 1] * v[1] + B[i * 12 + r * 4 + 2] * v[2] + B[i * 12 + r * 4 + 3]), D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (let st = 0; st < 10; st++) for (let s = 0; s < 40; s++) for (const corpse of [null, { t0: 0 }, { t0: 0, hs: 1 }]) {
    if (corpse && st) continue; poses++;
    const e = { k, rx: 5, ry: 1.5, rz: -7, ra: s, st, walk: s * 1.37, speed: s % 4 * 2.2, seed: (s + 0.5) / 40, atk: s % 5 * 0.1 }, p = pose(J, e, s * 0.22, { corpse });
    if (p.B.some(v => !Number.isFinite(v))) { no(`${name} state ${st}: NaN`); continue; }
    for (const [a, b2] of [[5, 6], [6, 7], [8, 9], [9, 10], [11, 12], [12, 13], [14, 15], [15, 16], [0, 1], [1, 2], [2, 3], [3, 4]]) {       // both ends of every joint agree: nothing tears
      const g = D(at(p.B, a, J[N[b2]]), at(p.B, b2, J[N[b2]])); if (g > 0.03) no(`${name} state ${st}${corpse ? ' corpse' : ''} seed ${s}: ${N[a]}-${N[b2]} gap ${g.toFixed(3)}`); }
    if (st !== 4) for (const f of [13, 16]) { const y = at(p.B, f, J[N[f]])[1] - 1.5; if (y < 0 || y > 1.1) no(`${name} state ${st}: ankle at ${y.toFixed(2)}`); }
    if (!corpse && D(p.head, [5, 1.5, -7]) > 3) no(`${name} state ${st}: head far away`);
  }
}
{ const src = fs.readFileSync(new URL('../client/gl.js', import.meta.url), 'utf8'), a = src.indexOf('const FS = `') + 12; try { const f = skinFS(src.slice(a, src.indexOf('`;', a))); if (/vNor/.test(f)) no('character shader still uses vNor'); } catch (e) { no(e.message); } }
const car = fs.readFileSync(new URL('car.bin', dir)); bytes += car.length; if (car.length % 60) no('car.bin is not whole triangles');
let y1 = 0, hx = 0, hz = 0; for (let o = 0; o < car.length; o += 20) { hx = Math.max(hx, Math.abs(car.readFloatLE(o))); y1 = Math.max(y1, car.readFloatLE(o + 4)); hz = Math.max(hz, Math.abs(car.readFloatLE(o + 8))); }
if (hx > 1.12 || hz > 2.25 || y1 > 1.68 || y1 < 1.5) no(`car no longer matches its collision box: ${hx.toFixed(2)} ${y1.toFixed(2)} ${hz.toFixed(2)}`);
setCar(car.buffer.slice(car.byteOffset, car.byteOffset + car.length));
for (const id of CAMPAIGN_IDS) { const map = CAMPAIGN[id](), t = Date.now(); const g = buildMapMesh(map), cars = (map.decor || []).filter(d => d.k === 'car').length; if (cars && !g.carpaint) no(id + ': cars missing'); console.log(`${id}: ${cars} cars, ${(Object.values(g).reduce((n, a) => n + a.length, 0) / 33000 | 0)}k triangles, built in ${Date.now() - t} ms`); }
console.log(`${poses} poses, ${(bytes / 1048576).toFixed(1)} MB of models`); console.log(bad ? `Models: ${bad} problems` : 'Models OK'); process.exit(bad ? 1 : 0);
