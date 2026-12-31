// Horde sizes, the horde's specialists, high ground, safe-room doors, sprinting, headshots, gun parts and the infected's hit reports, on simulated time.
let fake = 1.8e12, a0 = 77; Date.now = () => fake;
Math.random = () => { a0 = (a0 + 0x6D2B79F5) | 0; let t = Math.imul(a0 ^ (a0 >>> 15), 1 | a0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { Room } = await import('../server/room.js'); const O = await import('../shared/outbreak.js'), { INF, SURV, DIRECTOR, KIND_IDS, VARIANTS, unpackEnts } = O; const { packEnts } = await import('../server/outbreak.js');
const { hitBox, raycast } = await import('../shared/physics.js'); const { getMap, MAP_IDS } = await import('../shared/maps.js'); const { WEAPONS } = await import('../shared/weapons.js'); const GS = await import('../shared/gunsmith.js');
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
function make(map = 'blackout', mode = 'campaign', o = {}) {
  const r = new Room('H' + map, { settings: { map, mode, difficulty: o.diff || 'normal' } }); clearInterval(r.interval); const got = [];
  const me = r.join({ readyState: 1, send: (s) => got.push(JSON.parse(s)) }, 'Tester', 0); if (o.team) r.handleTeam(me, o.team); r.startMatch(); for (let i = 0; i < 120; i++) { fake += 1000 / 30; r.update(); }
  const ob = r.ob; if (!o.live) { ob.ents.length = 0; for (const p of ob.survivors()) p.bot = null; ob.checkEnd = () => {}; if (!o.dir) ob.director.tick = () => {}; }
  const tick = (s, each) => { for (let i = 0; i < s * 30; i++) { fake += 1000 / 30; ob.tick(1 / 30, fake / 1000); if (each) each(); } };
  const log = [], em = r.emit.bind(r); r.emit = (ev, to) => { if (to === me.id) log.push(ev); em(ev, to); }; return { r, ob, me, tick, log, V: ob.survivors() };
}
/** A spot on the street, on the way the team is really going, so far along it. */
const onWay = (ob, f, tol) => { const S = ob.base.side; const free = (q) => [-6, -3, 3, 5.5].every(d => !hitBox(ob.map.boxes, q.x + d, 0.6, q.z, 0.3, 1)) && !hitBox(ob.map.boxes, q.x, 0.6, q.z - 1, 0.3, 1) && !raycast(ob.map.boxes, [q.x - 6, 1, q.z], [1, 0, 0], 11.5); return ob.base.nav.nodes.find(q => !q.perch && !q.dyn && q.y < 0.05 && !(S && S[q.i]) && Math.abs(ob.base.flow[q.i] - f) < tol + 12 && free(q)) || ob.base.nav.nodes.find(q => !q.perch && !q.dyn && q.y < 0.2 && q.links.length > 5 && !(S && S[q.i]) && Math.abs(ob.base.flow[q.i] - f) < tol) || ob.base.nav.nodes.find(q => !q.perch && !(S && S[q.i]) && Math.abs(ob.base.flow[q.i] - f) < tol + 4); };
const put = (p, x, z, y = 0) => Object.assign(p, { x, y, z, vx: 0, vz: 0, hp: 100, tmp: 0, down: false, dead: false, alive: true, pinBy: null });
const immortal = (V) => { for (const v of V) { v.hp = 100; v.down = false; v.pinBy = null; v.int = 0; } };

console.log('Hordes');
for (const diff of ['easy', 'normal', 'hard', 'expert']) {
  const { ob, tick, V } = make('blackout', 'campaign', { dir: true, diff }), n = onWay(ob, 95, 3); V.forEach((v, i) => put(v, n.x + i * 0.3, n.z)); ob.setDyn('doorS', false);
  let amb = [], peak = 0, over = 0, most = 0, D = ob.director; for (const c of O.SPECIALS) D.specAt[c] = 1e12; D.boss = null;
  const quiet = () => { immortal(V); D.mobAt = 1e12; for (const c of O.SPECIALS) D.specAt[c] = 1e12; }; tick(25, quiet); for (let i = 0; i < 10; i++) { tick(1, quiet); amb.push(ob.commonsNear(50)); }
  const avg = amb.reduce((a, b) => a + b) / amb.length; ob.ents.length = 0; for (const c of O.SPECIALS) D.specAt[c] = 1e12; D.startHorde(1, 'any'); tick(9, () => { immortal(V); const c = ob.countCommons(); peak = Math.max(peak, c); if (c >= 100) over++; });
  D.startHorde(1, 'any'); tick(25, () => { immortal(V); most = Math.max(most, ob.countCommons()); });
  ok(avg >= 14 && avg <= 30, `${diff}: about ${avg.toFixed(0)} infected around the team between hordes`); ok(peak >= 100 && over > 45, `${diff}: ${peak} alive at once in a horde`); ok(most <= 200, `${diff}: never more than 200 (${most})`);
}
{ const { ob } = make(), nd = ob.base.nav.nodes[100]; for (let i = 0; i < 200; i++) ob.spawnInfected('common', nd, { v: i % 9 === 0 ? VARIANTS[i % 3] : null }); const e = ob.ents[9]; Object.assign(e, { x: -12.34, y: 3.5, z: 27.9, yaw: 5 }); const p = packEnts(ob.ents), u = unpackEnts(p);
  ok(p.length < 4000 && u.length === 200, `200 infected fit in ${p.length} bytes`); ok(u[9][0] === e.id && KIND_IDS[u[9][1]] === e.v && Math.abs(u[9][2] + 12.34) < 0.011 && Math.abs(u[9][4] - 27.9) < 0.011 && Math.abs(u[9][5] - 5) < 0.03, 'and come out the same'); }

console.log('Clown, policeman, coach');
{ const { ob, tick, V } = make(), n = onWay(ob, 95, 2), far = ob.base.spawns.t0[0]; V.forEach(v => put(v, far.x, far.z, far.y)); const at = (dx, dz, o) => { const e = ob.spawnInfected('common', n, o); e.x = n.x + dx; e.z = n.z + dz; e.st = 'idle'; return e; };
  const cop = at(0, 0, { v: 'cop' }), near = at(1.5, 0, {}); tick(0.5); ok(Math.abs(cop.hp / near.hp - 1.3) < 1e-6, 'policeman: 30% more health'); ok(near.dm === 1.1 && near.sm === 1 && cop.dm === 1, 'infected near him hit 10% harder, he himself does not'); near.x += 30; ob.auraAt = 0; tick(0.1); ok(near.dm === 1, 'out of his reach the boost is gone');
  const v = V[0]; put(v, n.x, n.z); near.x = n.x + 0.6; near.z = n.z; near.dm = 1.1; v.hp = 100; near.atkAt = 0; ob.clawAt(near, v, ob.now); ok(Math.abs(100 - v.hp - INF.common.dmg * 1.1) < 1e-6, 'and it shows in the damage'); put(v, far.x, far.z, far.y);
  const lane = (kind, sp) => { ob.ents.length = 0; const c = ob.spawnInfected('common', n, { v: kind }); return INF[kind].speed / INF.common.speed; }; ok(Math.abs(lane('coach') - 1.15) < 1e-6, 'coach: 15% faster'); const f = at(2, 0, {}); ob.auraAt = 0; tick(0.1); ok(f.sm === 1.15, 'and so are the infected near him');
  ob.ents.length = 0; const clown = at(0, 0, { v: 'clown' }), crowd = [at(6, 0, {}), at(-5, 0, {})]; clown.x = n.x; const d0 = crowd.map(e => Math.hypot(e.x - clown.x, e.z - clown.z)); tick(3); ok(crowd.some((e, i) => Math.hypot(e.x - clown.x, e.z - clown.z) < d0[i] - 1.5), 'clown: idle infected walk after him'); clown.st = 'chase'; ob.auraAt = 0; tick(0.1); ok(crowd.every(e => e.st !== 'idle'), 'when he attacks, they all do'); }

console.log('High ground');
for (const id of MAP_IDS) { const m = getMap(id), P = m.nav.nodes.filter(n => n.perch); ok(P.length >= 12 && P.every(n => n.cl && n.cl.length) && P.filter(n => n.window).length >= 6 && P.every(n => !(m.flow[n.i] < Infinity) && !n.links.length), `${id}: ${P.length} spots on roofs, balconies and in windows, all joined up, none a survivor's path uses`); }
{ const { ob, tick, V } = make('underpass'), P = ob.base.nav.nodes.filter(n => n.perch), W0 = P.find(n => n.window && n.cl.some(c => ob.base.nav.nodes[c.j].perch)), win = [W0, ob.base.nav.nodes[W0.cl.find(c => ob.base.nav.nodes[c.j].perch).j]], B = win[0], ground = (n) => ob.base.nav.nodes[n.cl.find(c => !ob.base.nav.nodes[c.j].perch).j], a = ground(win[1]), b = ground(win[0]);
  V.forEach(v => put(v, b.x, b.z, b.y)); const e = ob.spawnInfected('common', a); let high = 0, t = 0; tick(12, () => { immortal(V); if (e.st === 'climb') high = Math.max(high, e.y); if (Math.hypot(e.x - b.x, e.z - b.z) > 1.5) t += 1 / 30; }); ok(high > 3.2 && t < 9, `a common climbs through the window to reach a survivor on the other side (${t.toFixed(1)} s)`);
  let bad = 0; for (const n of P) { const g = ob.base.nav.nodes[n.base]; ob.ents.length = 0; V.forEach(v => put(v, g.x, g.z, g.y)); const q = ob.spawnInfected('common', n); tick(6, () => immortal(V)); if (Math.abs(q.y - g.y) > 0.6 || Math.hypot(q.x - g.x, q.z - g.z) > 3) { bad++; console.log('    stuck', n.x, n.y, n.z, '->', q.x.toFixed(1), q.y.toFixed(1), q.z.toFixed(1), q.st); } } ok(!bad, `infected come down from every one of the ${P.length} spots`);
  ob.ents.length = 0; V.forEach(v => put(v, 0, 0, -50)); V.forEach(v => { v.closet = true; }); const v = V[0]; v.closet = null; const far = ob.base.nav.nodes.find(q => ob.base.flow[q.i] < Infinity && Math.hypot(q.x - B.x, q.z - B.z) > 6 && Math.hypot(q.x - B.x, q.z - B.z) < 10 && ob.los(B, 1, q, 1)); put(v, far.x, far.z, far.y); const T = ob.spawnInfected('tether', B); T.holdUntil = 1e12; T.abAt = ob.now + 1; tick(0.8); ok(T.y > 3, 'a Tether with a clear view stays up in the window'); tick(1.5); ok(v.pinBy === T, 'and takes a survivor from there'); }

console.log('Safe-room doors');
{ const { ob, r, me, tick, V } = make(), D = ob.doors.get('doorS'), b = D.dyn.box, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, S = ob.base.start, inZ = Math.sign((S.z0 + S.z1) / 2 - cz), stand = (dz) => { put(me, cx, cz + inZ * dz); me.yaw = Math.atan2(0, Math.sign(inZ * dz)); };
  const tap = () => { ob.onUse(me, 1); tick(0.1); ob.onUse(me, 0); }, hold = (s) => { ob.onUse(me, 1); tick(s); ob.onUse(me, 0); }; V.forEach(v => v !== me && put(v, (S.x0 + S.x1) / 2, (S.z0 + S.z1) / 2)); stand(1.4);
  ok(ob.shut(D) && !D.locked, 'the start room begins shut'); tap(); ok(!ob.shut(D), 'a tap opens it'); tap(); ok(ob.shut(D), 'another closes it'); hold(0.8); ok(D.locked, 'holding locks it'); tap(); ok(ob.shut(D) && D.locked, 'a locked door does not open');
  const node = ob.node(cx, 0, cz - inZ * 3); for (let i = 0; i < 12; i++) ob.spawnInfected('common', node, { jitter: 1 }); tick(12, () => immortal(V)); ok(ob.shut(D) && ob.ents.every(e => Math.sign(e.z - cz) === -inZ), 'the horde cannot get through a locked door'); hold(0.8); ok(!D.locked, 'holding again unlocks it'); tick(3, () => immortal(V)); ok(!ob.shut(D), 'an unlocked door gives way when enough of them push');
  ob.ents.length = 0; ob.closeDoor(D); ob.lockDoor(D, true); stand(-1.4); hold(1); ok(D.locked, 'from outside, a second is not enough to unlock'); hold(3.2); ok(!D.locked, 'three seconds are'); tap(); put(me, cx, cz); ok(!ob.closeDoor(D, me) && !ob.shut(D), 'it does not close on someone in the doorway');
  const { ob: o2, V: W } = make('blackout', 'campaign'), E = o2.doors.get('doorE'), Z = o2.base.end; delete o2.checkEnd; o2.setDyn('doorE', false); W.forEach((v, i) => put(v, (Z.x0 + Z.x1) / 2 + i, (Z.z0 + Z.z1) / 2)); const go = (s) => { for (let i = 0; i < s * 30; i++) { fake += 1000 / 30; o2.tick(1 / 30, fake / 1000); } }; go(3); ok(o2.state === 'play', 'the chapter goes on until the end room is shut'); o2.closeDoor(E); go(2); ok(o2.state === 'done', 'and ends when it is'); }

console.log('Sprint');
{ const { ob, r, me, tick } = make(); put(me, 0, 0); me.lastIn = fake / 1000; let t = 0; me.stam = 5; while (me.stam > 0 && t < 20) { fake += 1000 / 30; ob.now = fake / 1000; ob.sprint(me, true, SURV.run * SURV.sprint, 1 / 30); t += 1 / 30; } ok(Math.abs(t - 5) < 0.1, `stamina lasts ${t.toFixed(1)} s`); ok(ob.speedCap(me) < SURV.run * SURV.sprint * 1.6, 'then the extra speed is refused'); tick(5); ok(me.stam > 2 && me.stam < 4, 'it comes back after a rest'); tick(5); ok(me.stam === 5, 'all of it'); }

console.log('Headshots and the Brute');
{ ok(INF.brute.hp === 6000, 'the Brute has 50% more health (6000)'); let bad = []; const hp = { brute: INF.brute.hp, special: 250, common: INF.common.hp };
  for (const id of Object.keys(WEAPONS)) { if (id === 'launcher' || id === 'golden') continue; const w = GS.obWeapon(id), row = Object.values(hp).map(h => [GS.ttk(w, h, false), GS.ttk(w, h, true)]); if (row.some(([b, h]) => b.shots > 1 && h.time >= b.time - 1e-9)) bad.push(id); } ok(!bad.length, 'every gun kills every size of infected faster with headshots' + (bad.length ? ': not ' + bad : ''));
  const { ob, me, tick } = make(), n = onWay(ob, 95, 2), e = ob.spawnInfected('brute', n), ends = []; ob.shotThrough(me, GS.obWeapon('rifle'), 'rifle', [e.x, e.y + 1, e.z + 4], [0, 0, -1], 60, ends); const body = 6000 - e.hp; ob.shotThrough(me, GS.obWeapon('rifle'), 'rifle', [e.x, e.y + 2.35, e.z + 4], [0, 0, -1], 60, ends); ok(6000 - e.hp - body > body * 2.5, 'measured on a real shot too'); }

console.log('Gun parts');
{ ok(GS.SLOTS.length === 6 && GS.SLOTS.every(([s]) => GS.PARTS[s].length === 8 && new Set(GS.PARTS[s].map(p => p.id)).size === 8), 'eight different parts in each of six slots'); ok(GS.SLOTS.every(([s]) => GS.PARTS[s].every(p => GS.describe(p).length)), 'each of them changes something');
  ok(GS.cleanKit('pistol', '111111') === '111101' && GS.cleanKit('rifle', '19') === '000000' && GS.cleanKit('rifle', '888888') === '888888' && GS.cleanKit('golden', '111111') === '000000', 'made-up or misplaced parts are refused');
  const { ob, r, me, tick } = make(), n = onWay(ob, 95, 2); r.handle(me, { t: 'kit', k: { smg: '020000', mossberg: '000005', rifle: 'x', nope: '111111' } }); ok(me.plan.smg === '020000' && !me.plan.rifle && !('nope' in me.plan), 'the server keeps what is valid');
  const line = (w) => { ob.ents.length = 0; const es = [0, 1, 2, 3].map(i => { const e = ob.spawnInfected('common', n); Object.assign(e, { x: 0, y: 40, z: -3 - i }); return e; }); ob.shotThrough(me, w, 'rifle', [0, 41, 0], [0, 0, -1], 60, []); return es.filter(e => e.hp < INF.common.hp).length; }; ok(line(GS.obWeapon('rifle')) === 2 && line(GS.obWeapon('rifle', '006000')) === 4 && line(GS.obWeapon('rifle', '005000')) === 1, 'bullets pass through 2, armour piercing 4, hollow points stop in the first');
  me.kits.mossberg = '000005'; me.owned.add('mossberg'); me.wpn = 'mossberg'; put(me, n.x, n.z); me.yaw = 0; ob.ents.length = 0; const e = ob.spawnInfected('common', n); e.x = n.x; e.z = n.z - 1; ob.shove(me); ok(e.dead, 'a bayonet shove kills a common'); }

console.log('What the infected see of their hits');
{ const { ob, r, me, tick, log, V } = make('blackout', 'versus', { team: 1 }), v = V[0], n = onWay(ob, 95, 2); put(v, n.x, n.z); Object.assign(me, { cls: 'lurker', alive: true, ghost: false, hp: 250, x: n.x, y: 0, z: n.z + 1, yaw: 0, clawAt: 0, stunUntil: 0 }); ob.now = fake / 1000; log.length = 0; ob.claw(me); const h = log.filter(e => e.e === 'hit'); ok(h.length === 1 && h[0].d === INF.lurker.dmg && h[0].v === v.id, `a claw reports its damage (${h[0] && h[0].d})`);
  log.length = 0; ob.pin(v, me, 'pounce'); tick(2); const p = log.filter(e => e.e === 'hit'); ok(p.length >= 6 && p.length <= 9 && Math.abs(p.reduce((a, e) => a + e.d, 0) - 20) <= 6, `a pin reports ${p.length} times in 2 s, ${p.reduce((a, e) => a + e.d, 0)} damage in all`); v.hp = 1; log.length = 0; tick(0.5); ok(log.some(e => e.e === 'hit' && e.kill), 'and says so when the survivor goes down'); }
console.log('Going down, dying and being rescued');
for (const [diff, n] of [['easy', 3], ['normal', 2], ['hard', 1], ['expert', 0]]) {
  const { ob, V } = make('blackout', 'campaign', { diff }), v = V[1]; let k = 0; const nd = onWay(ob, 60, 3); V.forEach((q, i) => put(q, nd.x + i * 0.4, nd.z)); v.downs = 0;
  for (let i = 0; i < 6 && !v.dead; i++) { ob.goDown(v, null, 'common'); if (!v.dead) { k++; v.down = false; v.hp = 30; } } ok(k === n && v.dead, `${diff}: goes down ${k} time(s), the next one is death`);
}
{ const { ob, tick, V, me } = make('blackout'), v = V.find(p => p !== me), nd = onWay(ob, 60, 3); V.forEach((q, i) => put(q, nd.x + i * 0.4, nd.z)); ob.die(v, null, 'common'); tick(SURV.closetWait - 2); ok(v.dead && !v.closet, 'the dead wait first'); tick(4);
  ok(v.alive && v.closet && ob.flowOf(v.closet.out.x, 0, v.closet.out.z) > 60, 'then stand in a closet further along the route'); const c = v.closet; Object.assign(me, { x: c.out.x, y: 0, z: c.out.z, yaw: Math.atan2(-(c.x - c.out.x), -(c.z - c.out.z)) }); ob.onUse(me, 1); tick(0.5); ok(!v.closet && v.alive && !ob.closed.has(c.door), 'a teammate opens the door and they are back');
  ok(ob.base.closets.length >= 4, `${ob.base.closets.length} closets in the chapter`); }

console.log(fails ? `\n${fails} FAILED` : '\nHorde OK'); process.exit(fails ? 1 : 0);
