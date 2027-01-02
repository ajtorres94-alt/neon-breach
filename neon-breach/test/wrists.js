// Nobody's wrist may bend further than a wrist does: every gun, looking up, level and down, standing and crouched, on all six survivors.
import fs from 'node:fs';
import { GUNS } from '../client/guns.js';
import { poseSoldier, elbowFor } from '../client/models.js';
const read = (f) => JSON.parse(fs.readFileSync(new URL('../client/models/' + f, import.meta.url))), H = read('hands.json').meta, G = read('guns.json'), M = read('models.json');
const src = fs.readFileSync(new URL('../client/hands.js', import.meta.url), 'utf8'), HOLD = new Function('return ' + src.match(/export const HOLD = (\{.*\});/)[1])(), CUP3 = src.match(/CUP3 = cupTurn\(([\d.]+), ([\d.]+)\)/).slice(1).map(Number);
const mv = (A, v) => [0, 1, 2].map(r => A[r] * v[0] + A[3 + r] * v[1] + A[6 + r] * v[2]), mm = (A, B) => [0, 1, 2].flatMap(c => mv(A, B.slice(c * 3, c * 3 + 3))), add = (a, b) => a.map((v, i) => v + b[i]), sub = (a, b) => a.map((v, i) => v - b[i]), X = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, s, 0, -s, c]; };
const cup = ((a, b) => { const c = Math.cos(a), s = Math.sin(a), d = Math.cos(b), e = Math.sin(b); return mm([d, 0, -e, 0, 1, 0, e, 0, d], [c, s, 0, -s, c, 0, 0, 0, 1]); })(...CUP3), angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(...a) / Math.hypot(...b)))) * 57.3;
const BEND = +fs.readFileSync(new URL('../client/avatar.js', import.meta.url), 'utf8').match(/AIMBEND = ([\d.]+)/)[1]; let bad = 0, n = 0, sum = 0, worst = 0; const LIMIT = 68, STEEP = 72;
for (const op of Object.keys(M).filter(k => k.startsWith('op_'))) for (const [id, g] of Object.entries(GUNS)) for (const rp of [-0.95, -0.6, 0, 0.6, 0.95]) for (const cr of [0, 1]) {
  const J = M[op].j, m = G[id].meta, h = m.hand || [-0.062, g.grip + 0.012, g.rake ?? 0.38], short = HOLD.isShort(g), ch = cr ? 0.72 : 1, gm = X(rp);
  const q = { hip: [0, (J.pelvis[1] - 0.02) * ch - (cr ? 0.05 : 0), 0], yaw: 0, pit: cr ? -0.3 : -0.05, aim: rp * BEND, roll: 0, twist: HOLD.twist[short ? 1 : 0], headPitch: 0, ankles: [[-0.11, 0.1, 0], [0.11, 0.1, 0]], kneeHint: [0, 0, -1], wrists: [[0, 1, -0.3], [0, 1, -0.3]], elbowHint: () => [0, -1, 0] };
  const at = add(poseSoldier(J, q).T[8], mv(gm, short ? HOLD.short : HOLD.long)), og = sub(at, mv(gm, [0, h[0], h[1]])), Mg = mm(gm, X(-h[2] + HOLD.turn + (h[2] > 0.5 ? HOLD.stock : 0))), f = m.foreV ? (v) => [-v[0], v[1], v[2]] : (v) => v;
  const [Mo, pose, a2] = short ? [Mg, 'support', at] : m.foreV ? [mm(gm, X(0.08 + HOLD.foreV)), 'grip', add(og, mv(gm, [0, m.foreY, g.fore]))] : [mm(gm, cup), 'cup', add(og, mv(gm, [0, m.foreY || 0, g.fore]))];
  q.wrists = [add(a2, mv(Mo, f(H[pose].wrist))), add(at, mv(Mg, H.grip.wrist))]; q.arms = [mv(Mo, f(H[pose].arm)), mv(Mg, H.grip.arm)]; const T = poseSoldier(J, q).T;
  for (const i of [0, 1]) { const an = angle(q.arms[i], sub(T[i ? 9 : 6], q.wrists[i])); n++; sum += an; worst = Math.max(worst, an); if (an > (Math.abs(rp) > 0.6 ? STEEP : LIMIT)) { if (bad++ < 12) console.log(`✗ ${op} ${id} ${i ? 'right' : 'left'} wrist ${an.toFixed(0)}° (look ${rp}, ${cr ? 'crouched' : 'standing'})`); } }
}
console.log(`${n} wrists: ${(sum / n).toFixed(0)}° on average, ${worst.toFixed(0)}° at worst`); console.log(bad ? bad + ' bent too far' : 'Wrists OK'); process.exit(bad ? 1 : 0);
