// What specials leave behind, how fire spreads, throwing, and the Brute's gait: each rule checked directly on simulated time.
import fs from 'fs';
let fake = 1.8e12, a0 = 77; Date.now = () => fake;
Math.random = () => { a0 = (a0 + 0x6D2B79F5) | 0; let t = Math.imul(a0 ^ (a0 >>> 15), 1 | a0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { Room } = await import('../server/room.js'), { INF, ITEMS, THROW, unpackEnts } = await import('../shared/outbreak.js'), { burnPlan, burnMap } = await import('../shared/fire.js'), { hitBox } = await import('../shared/physics.js');
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
function make() {
  const r = new Room('D' + a0, { settings: { map: 'harbor', mode: 'campaign', difficulty: 'normal' } }); clearInterval(r.interval); const got = [], me = r.join({ readyState: 1, send: (s) => got.push(JSON.parse(s)) }, 'Tester', 0); r.startMatch(); for (let i = 0; i < 120; i++) { fake += 1000 / 30; r.update(); }
  const ob = r.ob; ob.ents.length = 0; ob.director.tick = () => {}; ob.director.mobAtVictim = () => {}; ob.tickHeli = () => {}; ob.checkEnd = () => {}; const V = ob.survivors(); for (const p of V) p.bot = null;
  const n = ob.map.nav.nodes.find(n => n.y < 0.1 && ob.base.flow[n.i] > 60 && isFinite(ob.base.flow[n.i]) && !hitBox(ob.map.boxes, n.x, 0.3, n.z, 5.5, 2)), ev = [], em = r.emit.bind(r); r.emit = (e, to) => { ev.push(e); return em(e, to); };
  for (const p of V) Object.assign(p, { x: n.x, y: 0, z: n.z + 60, alive: true, dead: false, down: false, pinBy: null, hp: 100, tmp: 0 });
  const tick = (s, f) => { for (let i = 0; i < Math.round(s * 30); i++) { fake += 1000 / 30; ob.tick(1 / 30, fake / 1000); if (f) f(); } }; return { r, ob, me, V, n, ev, got, tick };
}
const put = (p, x, z, o = {}) => Object.assign(p, { x, y: 0, z, vx: 0, vz: 0, hp: 100, tmp: 0, down: false, dead: false, alive: true, pinBy: null, bileUntil: 0, ...o });
const kill = (q, k) => { const e = q.ob.spawnInfected(k, q.n); e.x = q.n.x; e.z = q.n.z; e.y = 0; e.delay = 0; q.ob.killEnt(e, q.me, 'rifle', false); return e; };

console.log('What they leave');
{ const q = make(); kill(q, 'tether'); const a = q.ob.areas.find(x => x.kind === 'smoke'); ok(a && Math.abs(a.until - q.ob.now - 10) < 0.01, 'a Tether leaves smoke for 10 seconds');
  q.tick(1); const L = [q.n.x - 9, 1.6, q.n.z, q.n.x + 9, 1.3, q.n.z]; ok(q.ob.smoked(...L), 'nobody sees through it'); ok(!q.ob.smoked(q.n.x - 9, 1.6, q.n.z + 7, q.n.x + 9, 1.3, q.n.z + 7), 'but past it they do'); q.tick(8.5); ok(q.ob.areas.includes(a), 'still there after 9.5 seconds'); q.tick(0.7); ok(!q.ob.areas.includes(a) && !q.ob.smoked(...L), 'gone after 10'); }
{ const q = make(); kill(q, 'spitter'); const a = q.ob.areas.find(x => x.kind === 'acid'); ok(a && Math.abs(a.until - q.ob.now - 5) < 0.01, 'a Spitter leaves acid for 5 seconds'); put(q.V[1], q.n.x + 1, q.n.z); q.tick(2); ok(q.V[1].hp < 90, `it burns whoever stands in it (${Math.round(q.V[1].hp)} hp)`); q.tick(3.2); ok(!q.ob.areas.includes(a), 'gone after 5'); }
{ let hit = 0, far = 0; for (let k = 0; k < 12; k++) { const q = make(), an = k / 12 * 6.283; put(q.V[1], q.n.x + Math.cos(an) * 5.4, q.n.z + Math.sin(an) * 5.4); put(q.V[2], q.n.x + 14, q.n.z); kill(q, 'bloater'); if (!k) { const g = q.ob.projs.filter(p => p.kind === 'gob').length; ok(g === INF.bloater.gobs, `a Bloater throws out ${g} gobs of bile as it bursts`); } ok(k || !(q.V[1].bileUntil > q.ob.now), k ? 'burst' : 'out of the splash at first'); q.tick(2.5); if (q.V[1].bileUntil) hit++; if (q.V[2].bileUntil) far++; if (!k) ok(!q.ob.projs.length, 'all of them land'); }
  ok(hit >= 2 && hit <= 11, `they reach some of those standing past the splash (${hit} of 12)`); ok(!far, 'nobody 14 m away is touched'); }

console.log('Fire');
{ const wall = [{ x0: 1, x1: 1.3, z0: -20, z1: 20, y0: 0, y1: 3 }], P = burnPlan(wall, 0, 0, 0, { r: 3.4, burn: 12, dir: [0, 9], seed: 3 }), at = (T) => P.filter(c => T >= c[3] && T < c[4]).length;
  ok(P.every(c => c[0] < 1), 'it does not go through a wall'); ok(at(0.2) < P.length * 0.6 && at(0.2) >= 5, `a splash first (${at(0.2)} of ${P.length} patches)`); ok(at(5) > P.length * 0.9 && at(1.2) < P.length * 0.75, 'then it creeps to its full size'); ok(at(10.5) < P.length * 0.5 && at(10.5) > 0, 'and dies back from the rim'); ok(P.reduce((s, c) => s + c[2], 0) / P.length > 0.3, 'thrown forward, it lies further forward');
  const on = burnMap(0, 0, P), c = P[0]; ok(on(c[0], 0, c[2], 1) && !on(c[0], 0, c[2], 12.5) && !on(9, 0, 9, 3), 'what burns you is what is alight');
  const step = burnPlan([{ x0: 1, x1: 4, z0: -3, z1: 3, y0: 0, y1: 0.95 }], 0, 0, 0, { r: 3.4, burn: 12, seed: 3 }); ok(step.every(c => c[1] < 0.1), 'nor up onto a table'); }
{ const q = make(); q.ob.ignite({ x: q.n.x, y: 0, z: q.n.z, r: 3.4, burn: 12, owner: q.me.id }); const e = q.ob.spawnInfected('rammer', q.n); Object.assign(e, { x: q.n.x, z: q.n.z, y: 0, delay: 0 }); q.tick(0.3); const h = e.hp; ok(h < INF.rammer.hp, 'infected in it burn'); e.x += 30; q.ob.areas.length = 0; q.tick(1.2); ok(e.hp < h, 'and go on burning for a moment after they get out'); ok(unpackEnts(q.ob.snapshot(q.ob.now, true).z).some(z => z[0] === e.id && z[9] & 4) && q.ev.some(x => x.e === 'blaze'), 'everybody is told'); }

console.log('Throwing');
{ const q = make(); put(q.me, q.n.x, q.n.z, { thr: 'molotov', yaw: 0, pitch: 0 }); q.ob.onThrowItem(q.me, [q.n.x, 1.6, q.n.z], [0, 0, -1]); ok(q.ev.some(e => e.e === 'throwup') && !q.ob.projs.length && q.me.thr, 'the arm goes back first'); q.tick(THROW.release * 0.6); q.me.yaw = Math.PI / 2; q.tick(THROW.release * 0.4 + 0.07); const p = q.ob.projs[0]; ok(p && !q.me.thr, 'then it leaves the hand'); ok(p && p.vx < -10, 'the way you look when you let go'); q.tick(2.5); ok(q.ob.areas.some(a => a.kind === 'fire'), 'and burns where it lands'); }
{ const q = make(); put(q.me, q.n.x, q.n.z, { thr: 'pipe' }); q.ob.onThrowItem(q.me, [q.n.x, 1.6, q.n.z], [0, 0, -1]); q.tick(0.1); Object.assign(q.me, { down: true, downHp: 300 }); q.tick(0.6); ok(!q.ob.projs.length && q.me.thr === 'pipe', 'knocked down half way through, you still have it'); }

console.log('The Brute on its knuckles');
{ const m = await import('../client/models.js'), J = JSON.parse(fs.readFileSync(new URL('../client/models/models.json', import.meta.url))).brute.j, one = 1 / m.apeTurns({ walk: 1, seed: 0.5 }), N = 240, last = [null, null, null, null]; let slip = 0, reach = 0, air = 0, low = 9, top = 0;
  for (let i = 0; i < N; i++) { const walk = i / N * one * 2, x = -walk / 1.3, p = m.poseApe(J, { k: 'brute', rx: 0, ry: 0, rz: x, ra: 0, st: 1, speed: 6.6, walk, seed: 0.5, rear: 0 }, 0), g = [p.T[7], p.T[10], p.T[13], p.T[16]], floor = [0.33, 0.33, 0.13, 0.13]; let down = 0;
    g.forEach((q, k) => { const on = q[1] < floor[k] + 0.03; if (on) down++; if (on && last[k]) slip = Math.max(slip, Math.hypot(q[0] - last[k][0], q[2] - last[k][2])); last[k] = on ? q : null; low = Math.min(low, q[1]); }); if (!down) air++; top = Math.max(top, p.head[1]); }
  ok(low > 0.05, 'nothing goes through the ground'); ok(slip < 0.05, `a planted fist or foot stays put (moves ${(slip * 100).toFixed(1)} cm between frames)`); ok(top < INF.brute.low + 0.25, `it runs low (head at ${top.toFixed(2)} m)`);
  const up = m.poseApe(J, { k: 'brute', rx: 0, ry: 0, rz: 0, ra: 0, st: 2, speed: 0, walk: 0, seed: 0.5, rear: 1 }, 0); ok(up.head[1] > 2.4 && up.hands.every(h => h[1] > 2.4), 'and rears up to hit'); }
console.log(fails ? `${fails} FAILED` : 'Deaths, fire, throwing and the Brute OK'); process.exit(fails ? 1 : 0);
