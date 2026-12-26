// Bullet impacts: the right effect for each surface, on the surface, within limits, and gone afterwards.
import { createImpacts, surfaceOf } from '../client/impacts.js';
import { raycast } from '../shared/physics.js';
import { CAMPAIGN, CAMPAIGN_IDS } from '../shared/campaign.js';
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('  x ' + m); } };
const R = () => { const o = { cards: [], boxes: 0, card: (k, p, r, u, c, s) => o.cards.push([k, ...p, ...r, ...u, ...c, s]), box: (...a) => { o.boxes++; ok(a.slice(0, 8).every(Number.isFinite), 'bad box'); }, viewBasis: () => ({ f: [0, 0, -1], r: [1, 0, 0], u: [0, 1, 0] }) }; return o; };
ok(surfaceOf('rust') === 'steel' && surfaceOf('crate') === 'wood' && surfaceOf('brick') === 'brick' && surfaceOf('floor') === 'concrete' && surfaceOf('unknown') === 'concrete', 'materials map to surfaces');
const wall = (mat, vis) => [{ x0: -5, x1: 5, y0: 0, y1: 5, z0: -4, z1: -3, mat, vis }];
for (const [mat, kind, hole] of [['metal', 'steel', 2], ['brick', 'brick', 1], ['concrete', 'concrete', 1], ['wood', 'wood', 3]]) {
  const I = createImpacts(); ok(I.world(wall(mat), [0, 1.6, 0], [0.4, 1.8, -3], 1) === kind, mat + ' is ' + kind);
  const r = R(); I.draw(r, 1.02); const h = r.cards.find(c => c[0] === hole); ok(h && Math.abs(h[3] + 2.994) < 1e-6, mat + ': hole sits just proud of the wall'); ok(r.cards.some(c => c[0] === 5) === (kind === 'steel' || kind === 'concrete'), mat + ': sparks only where they belong'); ok(r.cards.every(c => c.every(Number.isFinite)), mat + ': finite');
  for (let t = 1; t < 4; t += 0.05) I.draw(R(), t); ok(I.counts().join() === '1,0,0', mat + ': dust and bits are gone after 3 s, got ' + I.counts());
}
{ const I = createImpacts(); I.world(wall('rust', false), [0, 1.6, 0], [0, 1.6, -3], 1); ok(I.counts()[0] === 0 && I.counts()[2] > 0, 'no hole on a hidden box'); ok(I.world(wall('metal'), [0, 1.6, 0], [0, 1.6, -40], 1) === null && I.world([], [0, 1.6, 0], [0, 1.6, -3], 1) === null, 'a miss leaves nothing'); }
{ const I = createImpacts(); for (let i = 0; i < 900; i++) { I.world(wall('brick'), [0, 1.6, 0], [i % 9 / 9, 1.6, -3], 1, 1, i % 8); I.flesh([0, 1, 0], 1); I.muzzle([0, 1, 0], [0, 1, 0], [0, 0, -1], [1, 0, 0], 1); } const c = I.counts(); ok(c[0] <= 140 && c[1] <= 90 && c[2] <= 220, 'limits hold: ' + c); const r = R(); I.draw(r, 1.01); ok(r.cards.length <= 460, 'fits one batch'); I.clear(); ok(I.counts().join() === '0,0,0', 'clears'); }
for (const id of CAMPAIGN_IDS) { const m = CAMPAIGN[id](), I = createImpacts(); let hits = 0; for (let i = 0; i < 400; i++) { const s = m.boxes[i % m.boxes.length], o = [(s.x0 + s.x1) / 2, s.y1 + 1.2, (s.z0 + s.z1) / 2], a = i * 2.4, d = [Math.cos(a) * 0.9, -0.436, Math.sin(a) * 0.9], h = raycast(m.boxes, o, d, 60); if (h && h.t > 0.1) { const r2 = v => Math.round(v * 100) / 100; if (I.world(m.boxes, o, o.map((v, k) => r2(v + d[k] * h.t)), 1)) hits++; else ok(false, id + ': a rounded hit point was not matched'); } } ok(hits > 50, id + ': hits found'); }
console.log(bad ? `${bad} of ${n} FAILED` : `Impacts OK (${n} checks)`); process.exit(bad ? 1 : 0);
