// Versus on simulated time: one human on the infected side against four survivor bots. The harness plays the infected:
// waits for the ghost, picks a hidden spot near the team, materialises and uses the class ability (pounce, tongue,
// vomit, spit, rock). Then the squads swap, and the match must end with both halves scored.
const realNow = Date.now; let fake = realNow(); Date.now = () => fake;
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
ok(room.ob.survivors().length === 4 && room.ob.survivors().every(p => p.bot), 'four survivor bots');
const step = (secs) => { for (let i = 0; i < secs * 30; i++) { fake += 1000 / 30; room.update(); } };
const used = new Set(), events = new Map();
const count = (e) => sent.filter(m => m.t === 'ev' && m.e === e).length;
let halfOneDone = false, spawns = 0;
for (let s = 0; s < 1000 && room.ob && room.vsHalf === 1; s++) {
  step(1);
  const ob = room.ob; if (!ob) break;
  if (me.ghost) {
    // a hidden spot 12-25 m from the nearest survivor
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
    if (!me.cls) { console.log("DBG", me.alive, me.ghost, me.cls, me.team, me.hp); break; }
    ob.claw(me);
  }
}
if (room.vsHalf === 1 && room.ob) { const ob = room.ob; console.log('    DBG half1', ob.state, ob.director.started, JSON.stringify(ob.teamFlow), ob.survivors().map(p => `${p.name} ${p.dead ? 'dead' : p.down ? 'down' : p.pinBy ? 'pinned' : Math.round(p.hp)} @${p.x.toFixed(1)},${p.z.toFixed(1)}${p.use ? ' use:' + p.use.kind : ''}`).join(' | '), 'cresc', JSON.stringify(ob.cresc), 'me', me.cls, me.alive, me.ghost, me.x.toFixed(1), me.z.toFixed(1), me.pinV ? 'pinning' : ''); }
ok(spawns >= 1, `the infected player spawned ${spawns} times as ${[...used].join(', ')}`);
ok(count('pin') > 0, `pins happened (${count('pin')}), and were broken (${count('unpin')})`);
ok(count('chapter') >= 1 || room.vsHalf === 2, 'the first half ended');
ok(room.vsHalf === 2 && me.team === 0, 'squads swapped: the human now plays a survivor');
ok(room.vsScore[0] > 0, `squad A (bot survivors) scored ${room.vsScore[0]} in the first half`);
// second half: the human survivor goes down for good so the bots carry on; the director fills the infected
if (room.ob) { step(4); room.ob.die(me, null, 'test'); }
let ended = null;
for (let s = 0; s < 900 && !ended; s++) { step(1); ended = sent.find(m => m.t === 'end'); }
if (!ended && room.ob) { const ob = room.ob; console.log('    DBG half2', ob.state, ob.director.started, ob.teamFlow, ob.survivors().map(p => `${p.name}${p.bot ? '' : '(H)'} ${p.dead ? 'dead' : p.down ? 'down' : Math.round(p.hp)} @${p.x.toFixed(1)},${p.z.toFixed(1)} cl:${p.closet ? 1 : 0}`).join(' | '), 'cresc', ob.cresc); }
ok(!!ended, 'the match ended after the second half');
if (ended) { ok(ended.winner.type === 'draw' || ended.winner.squads, `winner: ${ended.winner.type === 'draw' ? 'draw' : 'squad ' + 'AB'[ended.winner.id]}`); console.log(`    final score A ${room.vsScore[0]} · B ${room.vsScore[1]}`); }
room.destroy();
console.log(fails ? `\n${fails} failure(s)` : '\nVersus tests OK');
process.exit(fails ? 1 : 0);
