// Versus on simulated time: one human on the infected side against four survivor bots. The harness plays the infected:
// waits for the ghost, picks a hidden spot near the team, materialises and uses the class ability (pounce, tongue,
// vomit, spit, rock). Then the squads swap, and the match must end with both halves scored.
// Fully seeded, so a failure can be replayed: node test/versus.js <seed>
const seed = +(process.argv[2] || 1);
{ let a = seed * 7919 + 13; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let fake = 1.8e12; Date.now = () => fake;
const { Room } = await import('../server/room.js');
const { INF } = await import('../shared/outbreak.js');
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
const sent = [];
const ws = { readyState: 1, send: (s) => { const m = JSON.parse(s); if (m.t !== 's') sent.push(m); else for (const e of m.ev || []) sent.push({ t: 'ev', ...e }); } };
const room = new Room('VS1', { settings: { map: 'blackout', mode: 'versus' } }); clearInterval(room.interval);
const me = room.join(ws, 'Infector', 0);
room.handleTeam(me, 1);
ok(me.team === 1, 'the human can pick the infected squad in the lobby');
room.startMatch();
ok(room.ob && room.ob.versus, 'versus chapter started');
ok(room.ob.survivors().length === 6 && room.ob.survivors().every(p => p.bot), 'six survivor bots');
const step = (secs) => { for (let i = 0; i < secs * 30; i++) { fake += 1000 / 30; room.update(); } };
const used = new Set(), events = new Map();
const count = (e) => sent.filter(m => m.t === 'ev' && m.e === e).length;
let spawns = 0;
/** What everyone was doing when a half failed to finish. */
function dump(label) {
  const ob = room.ob;
  console.log(`    stalled in ${label}: state ${ob.state}, closed ${[...ob.closed].join(',')}, alarms ${ob.alarms.map(a => a.opened ? 2 : a.started ? 1 : 0)}`);
  for (const p of ob.survivors()) {
    const n = ob.node(p.x, p.y, p.z), b = p.sb || {};
    console.log(`      ${p.name}${p.bot ? '' : ' (human)'} ${p.dead ? 'dead' : p.down ? 'down' : p.pinBy ? 'pinned' : Math.round(p.hp)} at ${p.x.toFixed(1)},${p.y.toFixed(2)},${p.z.toFixed(1)} · node ${n && n.i} y ${n && n.y.toFixed(2)} links ${n && n.links.length} flow ${n && ob.base.flow[n.i].toFixed(0)} · goal ${b.goalKey} path ${b.path ? b.path.length : 'none'}`);
  }
  for (const e of ob.ents) { const d = Math.min(...ob.survivorsUp().map(p => Math.hypot(p.x - e.x, p.z - e.z))); if (d < 25 || e.k !== 'common') console.log(`      ${e.k} ${e.st} hp ${Math.round(e.hp)} at ${e.x.toFixed(1)},${e.y.toFixed(2)},${e.z.toFixed(1)}, ${d.toFixed(1)} m off`); }
}
for (let s = 0; s < 600 && room.ob && room.vsHalf === 1; s++) {
  step(1);
  const ob = room.ob; if (!ob || room.vsHalf !== 1) break;              // swapped sides during this second
  if (me.ghost) {
    // a hidden spot 12-25 m from the nearest survivor
    if (!count('pin')) me.cls = spawns % 2 ? 'tether' : 'lurker';          // make sure a pinning class gets played
    const n = ob.director.pickSpawn('any', { min: 12, max: 25 });
    if (n) { me.x = n.x; me.y = n.y; me.z = n.z; ob.materialize(me); if (me.alive) { spawns++; used.add(me.cls); } }
  } else if (me.alive && !me.pinV) {
    const tgt = ob.survivorsUp().filter(p => !p.pinBy).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
    if (!tgt) continue;
    const d = Math.hypot(tgt.x - me.x, tgt.z - me.z);
    // close in (as a client would), then use the ability
    if (d > (me.cls === 'tether' ? 12 : me.cls === 'spitter' ? 14 : 3)) { const k = Math.min(1, 5 / d); me.x += (tgt.x - me.x) * k; me.z += (tgt.z - me.z) * k; me.y = tgt.y; continue; }
    const dir = [tgt.x - me.x, tgt.y + 1 - (me.y + 1.6), tgt.z - me.z];
    me.yaw = Math.atan2(-dir[0], -dir[2]);
    ob.ability(me, dir);
    if (me.cls === 'lurker' && me.pounceUntil > ob.now) { me.x = tgt.x + 0.3; me.z = tgt.z; me.y = tgt.y + 0.5; }
    ob.claw(me);
  }
}
if (room.vsHalf === 1 && room.ob) dump('half 1');
ok(spawns >= 1, `the infected player spawned ${spawns} times as ${[...used].join(', ')}`);
console.log(`    pins during the half: ${count('pin')}, broken: ${count('unpin')}`);
ok(count('chapter') >= 1 || room.vsHalf === 2, 'the first half ended');
ok(room.vsHalf === 2 && me.team === 0, 'squads swapped: the human now plays a survivor');
ok(room.vsScore[0] > 0, `squad A (bot survivors) scored ${room.vsScore[0]} in the first half`);
// second half: the human survivor goes down for good so the bots carry on; the director fills the infected
if (room.ob) { step(4); room.ob.die(me, null, 'test'); }
let ended = null; const h2 = fake;
for (let s = 0; s < 900 && !ended; s++) { step(1); ended = sent.find(m => m.t === 'end'); }
if (!ended && room.ob) dump('half 2'); else console.log(`    the second half took ${Math.round((fake - h2) / 1000)} s`);
ok(!!ended, 'the match ended after the second half');
if (ended) { ok(ended.winner.type === 'draw' || ended.winner.squads, `winner: ${ended.winner.type === 'draw' ? 'draw' : 'squad ' + 'AB'[ended.winner.id]}`); console.log(`    final score A ${room.vsScore[0]} · B ${room.vsScore[1]}`); }
room.destroy();
{ // pins, directly: the Lurker's leap pins whoever it lands on, the pin hurts, and a teammate's shove breaks it
  const r = new Room('VS2', { settings: { map: 'blackout', mode: 'versus' } }); clearInterval(r.interval);
  const L = r.join({ readyState: 1, send() {} }, 'Lurk', 0); r.handleTeam(L, 1); r.startMatch();
  for (let i = 0; i < 120; i++) { fake += 1000 / 30; r.update(); }
  const ob = r.ob, [v, mate] = ob.survivors(); for (const p of ob.survivors()) p.bot = null; ob.ents.length = 0; ob.director.tick = () => {};
  const tick = (n) => { for (let i = 0; i < n; i++) { fake += 1000 / 30; ob.tick(1 / 30, fake / 1000); } };
  Object.assign(L, { ghost: false, alive: true, cls: 'lurker', hp: 250, x: v.x + 0.5, y: v.y, z: v.z, abAt: 0 });
  ob.ability(L, [-1, 0, 0]); tick(2);
  ok(v.pinBy === L && L.pinV === v, 'a pouncing Lurker pins the survivor it lands on');
  const hp = v.hp; tick(30); ok(v.hp < hp, `the pin hurts (${hp} -> ${Math.round(v.hp)})`);
  Object.assign(mate, { x: v.x + 1, y: v.y, z: v.z, yaw: Math.PI / 2 }); ob.shove(mate);
  ok(!v.pinBy && !L.pinV, 'a shove from a teammate breaks the pin'); r.destroy();
}
console.log(fails ? `\n${fails} failure(s)` : '\nVersus tests OK');
process.exit(fails ? 1 : 0);
