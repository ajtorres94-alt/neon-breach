// The Rammer, the Crawler and steering a common while waiting: each rule checked directly on simulated time.
let fake = 1.8e12, a0 = 4242; Date.now = () => fake;
Math.random = () => { a0 = (a0 + 0x6D2B79F5) | 0; let t = Math.imul(a0 ^ (a0 >>> 15), 1 | a0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { Room } = await import('../server/room.js'); const { INF, BODY, KIND_IDS, unpackEnts } = await import('../shared/outbreak.js'); const { hitBox } = await import('../shared/physics.js');
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
function make(n = 0) {
  const r = new Room('SP' + n, { settings: { map: 'blackout', mode: 'versus' } }); clearInterval(r.interval); const got = [];
  const me = r.join({ readyState: 1, send: (s) => got.push(JSON.parse(s)) }, 'Infector', 0); r.handleTeam(me, 1); r.startMatch();
  for (let i = 0; i < 120; i++) { fake += 1000 / 30; r.update(); }
  const ob = r.ob, dir = ob.director; ob.ents.length = 0; for (const p of ob.survivors()) p.bot = null; dir.tick = () => {}; ob.checkEnd = () => {};
  const tick = (s) => { for (let i = 0; i < s * 30; i++) { fake += 1000 / 30; ob.tick(1 / 30, fake / 1000); } };
  return { r, ob, me, tick, got, V: ob.survivors() };
}
// a straight, open lane with a wall at the end, found on the real map
function lane(ob) {
  for (const n of ob.map.nav.nodes) { if (n.y > 0.1 || ob.base.side && ob.base.side[n.i] || ob.base.flow[n.i] < 60 || !isFinite(ob.base.flow[n.i])) continue;
    for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let d = 0; while (d < 26 && !hitBox(ob.map.boxes, n.x + ux * d, 0.6, n.z + uz * d, 0.6, 1.2)) d += 0.25; if (d > 12 && d < 22) return { n, ux, uz, d }; } }
}
const put = (p, x, z, y = 0) => Object.assign(p, { x, y, z, vx: 0, vz: 0, hp: 100, tmp: 0, down: false, dead: false, alive: true, pinBy: null });
console.log('Rammer');
for (const who of ['ai', 'player']) {
  const { r, ob, me, tick, V } = make(1), L = lane(ob), [v, w, m, far] = V, at = (d, s = 0) => [L.n.x + L.ux * d - L.uz * s, L.n.z + L.uz * d + L.ux * s]; const park = [ob.base.spawns.t0[0].x, ob.base.spawns.t0[0].z];
  put(v, ...at(6)); put(w, ...at(8)); put(m, ...park); put(far, ...park); ob.now = fake / 1000;
  let R; if (who === 'ai') { R = ob.spawnInfected('rammer', { x: at(0)[0], y: 0, z: at(0)[1], i: L.n.i }); R.abAt = 0; R.tgt = v.id; R.retarget = 1e12; R.los = true; ob.charge(R, L.ux, L.uz); }
  else { Object.assign(me, { cls: 'rammer', alive: true, ghost: false, hp: 600, x: at(0)[0], y: 0, z: at(0)[1], abAt: 0, body: false }); R = me; ob.ability(me, [L.ux, 0, L.uz]); }
  tick(0.4); ok(Math.hypot(R.x - at(0)[0], R.z - at(0)[1]) < 0.1, `${who}: braces before it moves`);
  if (who === 'player') ok(!ob.acceptInput(me), 'player: the server drives the charge');
  tick(0.75); ok(v.pinBy === R && R.pinMode === 'carry', `${who}: scoops up the first survivor in its path`); ok(w.hp < 100 && !w.pinBy, `${who}: knocks the next one aside`);
  tick(1.6); const run = Math.hypot(R.x - at(0)[0], R.z - at(0)[1]); ok(run > L.d - 2.5 && run < L.d + 0.5, `${who}: stops at the wall (ran ${run.toFixed(1)} of ${L.d} m)`); ok(!hitBox(ob.map.boxes, R.x, 0.6, R.z, 0.3, 1), `${who}: is not inside the wall`);
  ok(R.pinMode === 'pummel' && v.hp < 90, `${who}: slams and pounds the victim (${Math.round(v.hp)} hp)`);
  put(m, v.x - L.ux * 1.2, v.z - L.uz * 1.2); m.yaw = Math.atan2(-L.ux, -L.uz); m.lastShove = 0; ob.shove(m); ok(v.pinBy === R, `${who}: a shove does not free the victim`);
  if (who === 'ai') ob.damageEnt(R, 1e4, m, 'rifle'); else ob.damagePlayer(R, 1e4, m, 'rifle'); ok(!v.pinBy, `${who}: killing it does`); r.destroy();
}
{ const { r, ob, tick, V } = make(2), L = lane(ob); for (const p of V) put(p, ob.base.spawns.t0[0].x, ob.base.spawns.t0[0].z); ob.now = fake / 1000; const R = ob.spawnInfected('rammer', { x: L.n.x, y: 0, z: L.n.z, i: L.n.i }); ob.charge(R, L.ux, L.uz); tick(0.55 + L.d / 14 + 0.3); ok(R.st === 'stun' && !R.charge, 'a miss ends stunned against the wall'); r.destroy(); }
console.log('Crawler');
{ const { r, ob, me, tick, V } = make(3), L = lane(ob), [v, m, ...rest] = V, at = (d) => [L.n.x + L.ux * d, L.n.z + L.uz * d]; for (const p of rest) put(p, ob.base.spawns.t0[0].x, ob.base.spawns.t0[0].z);
  ob.now = fake / 1000; const C = ob.spawnInfected('crawler', { x: at(6)[0], y: 0, z: at(6)[1], i: L.n.i }, { lie: true }); put(v, ...at(1)); put(m, ...at(0));
  const p0 = [C.x, C.z]; tick(3); ok(C.st === 'lie' && C.x === p0[0] && C.z === p0[1], 'lies perfectly still while a survivor stands 5 m away'); ok(unpackEnts(ob.snapshot(ob.now, true).z)[0][6] === 10, 'the client is told it is lying');
  put(v, ...at(4.6)); tick(0.1); ok(v.pinBy === C && C.pinMode === 'grab', 'grabs a survivor who walks past'); const hold = [v.x, v.z]; tick(2); ok(v.x === hold[0] && v.z === hold[1] && v.hp < 100, 'holds them on the spot and hurts them'); ok(!ob.acceptInput(v), 'the victim cannot walk away');
  put(m, C.x - L.ux * 1.4, C.z - L.uz * 1.4); m.yaw = Math.atan2(-L.ux, -L.uz); m.lastShove = 0; ob.shove(m); ok(!v.pinBy, 'a teammate can shove it off');
  Object.assign(me, { cls: 'crawler', alive: true, ghost: false, hp: 200, x: at(9)[0], y: 0, z: at(9)[1], abAt: 0 }); ob.ents.length = 0; put(v, ...at(3)); put(m, ...at(2)); tick(1); ok(me.lying && ob.playerExtra(me, ob.now).li === 1, 'a player who keeps still plays dead'); me.x += L.ux * -0.5; me.z += L.uz * -0.5; tick(0.1); ok(!me.lying, 'and gets up when they move');
  put(v, me.x - L.ux * 1.5, me.z - L.uz * 1.5); ob.ability(me, [-L.ux, 0, -L.uz]); ok(v.pinBy === me, 'a player can grab too'); r.destroy(); }
console.log('Steering a common while waiting');
{ const { r, ob, me, tick, got, V } = make(4), L = lane(ob); for (const p of V) { put(p, L.n.x, L.n.z); p.hp = 1e6; } ob.director.started = true; ob.now = fake / 1000; ob.fieldAt = 0; tick(0.1);
  Object.assign(me, { alive: true, ghost: false, body: false, cls: 'spitter', hp: 1, x: L.n.x + 3, y: 0, z: L.n.z }); const n = ob.director.spawnAnywhere('any', { min: 14, max: 40 }), their = ob.spawnInfected('common', n), stay = (s) => { for (let i = 0; i < s * 10 && ob.ents.includes(their); i++) { Object.assign(their, { x: n.x, y: n.y || 0, z: n.z, trav: null, st: 'chase' }); tick(0.1); } }; got.length = 0;
  ob.damagePlayer(me, 99, V[0], 'rifle'); const ready = me.respawnAt; ok(!me.alive, 'the special dies'); stay(BODY.after + 0.4); ok(me.alive && me.body && me.cls === 'common' && !ob.ents.includes(their) && Math.hypot(me.x - their.x, me.z - their.z) < 3, 'two seconds later they are one of the horde (it left the AI)');
  ok(got.some(m => m.t === 'materialized' && m.body), 'the client is moved into it'); const ex = ob.playerExtra(me, ob.now); ok(ex.bd === 1 && ex.rs > 5 && KIND_IDS[ex.cl] === 'common', `the wait keeps running (${ex.rs}s)`);
  Object.assign(me, { x: V[0].x + 0.8, z: V[0].z, yaw: Math.PI / 2 }); const h = V.reduce((s, p) => s + p.hp, 0); ob.claw(me); ok(V.reduce((s, p) => s + p.hp, 0) === h - BODY.dmg, 'and can claw survivors');
  ob.damagePlayer(me, 99, V[0], 'rifle'); ok(!me.alive && me.respawnAt === ready, 'dying as a common does not restart the wait'); ob.spawnInfected('common', n); tick(BODY.after + 0.3); ok(me.body && me.alive, 'they get another body');
  ob.onUse(me, 1); ok(me.body, 'the use key does nothing before the special is ready'); while (ob.now < ready) tick(0.2); ok(me.body && me.alive, 'being ready does not rip them out of the fight'); const c2 = ob.ents.length; ob.onUse(me, 1); ok(me.ghost && !me.body && me.cls !== 'common' && ob.ents.length === c2 + 1, 'the use key swaps to the special, and the common goes back to the horde');
  Object.assign(me, { ghost: false, alive: true, body: true, cls: 'common', hp: 1, respawnAt: ob.now - 1 }); ob.damagePlayer(me, 9, V[0], 'rifle'); tick(0.1); ok(me.ghost, 'dying with the special ready goes straight to it'); r.destroy(); }
console.log(fails ? `\n${fails} failure(s)` : '\nSpecials OK'); process.exit(fails ? 1 : 0);
