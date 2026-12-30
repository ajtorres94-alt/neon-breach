// Regression: nobody may get stranded, or be safe, on top of a table, car or crate. Those tops are standable but linked to
// nothing in the nav graph; bots used to freeze there and the horde lost its path to anyone standing on one.
import { MAP_IDS, getMap } from '../shared/maps.js';
import { hitBox, P } from '../shared/physics.js';
let fake = 1.8e12; Date.now = () => fake;
{ let a = 99; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const { Room } = await import('../server/room.js');
let fails = 0;
for (const id of MAP_IDS.flatMap(i => getMap(i).versions ? [i + '~0', i + '~4', i + '~2'] : [i])) {                // one version at a time: between them, every start and both crossings
  const mk = () => { const r = new Room('P', { settings: { map: id, mode: 'campaign' } }); clearInterval(r.interval); r.simulateEmpty = true; r.fillBots(true); r.startMatch(); for (let i = 0; i < 100; i++) { fake += 1000 / 30; r.update(); } return r; };
  const HX = getMap(id).hx - 1, HZ = getMap(id).hz - 1, base = mk(), boxes = base.ob.map.boxes, tops = [];
  for (const b of boxes) {
    if (b.dyn || b.y1 < 0.7 || b.y1 > 3 || b.x1 - b.x0 > 7 || b.z1 - b.z0 > 7) continue;
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
    if (Math.abs(x) > HX || Math.abs(z) > HZ || hitBox(boxes, x, b.y1 + 0.02, z, P.r, P.h)) continue;
    tops.push({ x, z, y: b.y1 });
  }
  let stranded = 0, unreachable = 0;
  for (const tp of tops) {
    const n = base.ob.node(tp.x, tp.y, tp.z); if (!n || !isFinite(base.ob.base.flow[n.i])) stranded++;
  }
  const far = (tp, ob) => { const s = ob.base.spawns.t0[1]; return Math.hypot(s.x - tp.x, s.z - tp.z) > 40 ? s : ob.map.nav.nodes.find(q => ob.base.flow[q.i] < Infinity && Math.hypot(q.x - tp.x, q.z - tp.z) > 60); };      // the others wait well away, or the horde rightly goes for them
  // the horde gets up there: one common against a survivor who stays put on the prop
  for (const tp of tops) {
    const r = mk(), ob = r.ob, v = ob.survivors()[0]; ob.ents.length = 0; ob.director.tick = () => {};
    for (const p of ob.survivors()) p.bot = null;
    for (const p of ob.survivors()) if (p !== v) { const h = far(tp, ob); p.x = h.x; p.z = h.z; p.y = h.y; }
    Object.assign(v, { x: tp.x, y: tp.y, z: tp.z, grounded: true, hp: 100 }); ob.fieldAt = 0;
    const g = ob.node(tp.x, tp.y, tp.z); let start = g; for (const j of g.links) if (ob.base.flow[j] < Infinity && !ob.walls.has(ob.map.nav.nodes[j].dyn) && !Object.values(ob.map.nav.nodes[j].lb || {}).some(b => String(b).startsWith('closet'))) start = ob.map.nav.nodes[j];
    const e = ob.spawnInfected('common', start, {}); e.tgt = v.id;
    let hit = false; for (let i = 0; i < 30 * 12 && !hit; i++) { fake += 1000 / 30; ob.tick(1 / 30, fake / 1000); e.retarget = Infinity; e.tgt = v.id; hit = v.hp < 100; }
    if (!hit) { unreachable++; console.log(`  ✗ [${id}] infected can't reach a survivor on the prop at ${tp.x.toFixed(1)},${tp.y.toFixed(2)},${tp.z.toFixed(1)} (common ended at ${e.x.toFixed(1)},${e.y.toFixed(2)},${e.z.toFixed(1)})`); }
    r.destroy();
  }
  if (stranded) console.log(`  ✗ [${id}] ${stranded} prop tops with no way back to the route`);
  console.log(`${id}: ${tops.length} prop tops, ${stranded} stranding, ${unreachable} out of the horde's reach`);
  fails += stranded + unreachable; base.destroy();
}
console.log(fails ? `\n${fails} problem(s)` : '\nProps OK');
process.exit(fails ? 1 : 0);
