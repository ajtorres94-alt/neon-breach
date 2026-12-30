// Where people and infected really go: the server must accept a player's position anywhere on the map, and neither the horde nor the bots may walk in single file.
let fake = 1.8e12, a0 = 5; Date.now = () => fake;
Math.random = () => { a0 = (a0 + 0x6D2B79F5) | 0; let t = Math.imul(a0 ^ (a0 >>> 15), 1 | a0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { Room } = await import('../server/room.js'); const { getMap, MAP_IDS } = await import('../shared/maps.js'); const { findPath, nearestNode } = await import('../shared/nav.js'); const { INF } = await import('../shared/outbreak.js');
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
const make = (map, quiet = true) => {
  const got = [], r = new Room('P' + map, { settings: { map, mode: 'campaign', difficulty: 'normal' } }); clearInterval(r.interval); r.settings.map = map + '~0';                 // one start: this is about a team that walks together
  const me = r.join({ readyState: 1, send: (s) => got.push(JSON.parse(s)) }, 'Tester', 0); r.startMatch(); const ob = r.ob; if (quiet) { ob.director.tick = () => {}; ob.checkEnd = () => {}; ob.ents.length = 0; }
  const step = (n = 1, f) => { for (let i = 0; i < n; i++) { fake += 1000 / 30; r.update(); if (f) f(i); } }; return { r, me, ob, got, step };
};
const inZ = (q, Z) => q.x > Z.x0 && q.x < Z.x1 && q.z > Z.z0 && q.z < Z.z1, across = (m, q) => { const v = m.lane.swap ? q.z : q.x; let u = 99; for (const c of m.lane.c) if (Math.abs(v - c) < Math.abs(u)) u = v - c; return u; };
const laneOf = (m, q) => { const v = m.lane.swap ? q.z : q.x; let b = 0; m.lane.c.forEach((c, i) => { if (Math.abs(v - c) < Math.abs(v - m.lane.c[b])) b = i; }); return b; };

console.log('Starting and walking the whole map with a real client\'s messages');
for (const id of MAP_IDS) {
  const { r, me, ob, got, step } = make(id), m = ob.base, sp = got.filter(x => x.t === 'spawn').pop(); let c = { x: sp.x, y: sp.y, z: sp.z };
  const say = () => r.onInput(me, { x: c.x, y: c.y, z: c.z, a: 0, p: 0, w: 'pistol', l: 0 }); got.length = 0; step(150, say);
  ok(inZ(me, m.start) && Math.hypot(me.x - sp.x, me.z - sp.z) < 0.1 && !got.some(x => x.t === 'tp'), `${id}: you start in the safe room and stay there`);
  ok(ob.survivors().every(p => inZ(p, m.start)), `${id}: so does the rest of the team`);
  for (const d of ob.base.dyn) ob.setDyn(d.id, false); ob.director.tick = () => {}; const N = m.nav.nodes, P = findPath(m.nav, nearestNode(m.nav, c.x, 0, c.z).i, nearestNode(m.nav, (m.goal.x0 + m.goal.x1) / 2, 0, (m.goal.z0 + m.goal.z1) / 2).i, new Set()); let off = 0, spread = [], n = 0;
  for (const i of P) { const q = N[i]; for (let k = 0; k < 60; k++) { const dx = q.x - c.x, dz = q.z - c.z, d = Math.hypot(dx, dz); if (d < 0.05) break; const s = Math.min(d, 5 / 30); c = { x: c.x + dx / d * s, y: q.y, z: c.z + dz / d * s }; r.onInput(me, { ...c, vx: dx / d * 5, vz: dz / d * 5, a: Math.atan2(-dx, -dz), p: 0, w: 'pistol', l: 0 }); step(); off = Math.max(off, Math.hypot(me.x - c.x, me.z - c.z)); if (++n % 30 === 0) { const B = ob.survivors().filter(b => b.bot && !b.dead); let s2 = 0, far = 0; for (const b of B) { far = Math.max(far, Math.hypot(b.x - me.x, b.z - me.z)); for (const e of B) s2 = Math.max(s2, Math.hypot(b.x - e.x, b.z - e.z)); } spread.push([s2, far]); } } }
  ok(off < 0.1 && !got.some(x => x.t === 'tp'), `${id}: every step from one safe room to the other is accepted (${P.length} points, at most ${off.toFixed(2)} m off)`);
  const S = spread.map(x => x[0]).sort((a, b) => a - b), F = spread.map(x => x[1]).sort((a, b) => a - b); ok(S[S.length >> 1] > 3 && F[F.length >> 1] < 9 && F[Math.floor(F.length * 0.95)] < 20, `${id}: the bots stay ${S[S.length >> 1].toFixed(1)} m apart, usually within ${F[F.length >> 1].toFixed(1)} m of you (worst 5%: ${F[Math.floor(F.length * 0.95)].toFixed(0)} m)`);
}

console.log('The horde comes by several ways'); a0 = 4242;
for (const id of MAP_IDS) {
  if (!getMap(id).lane) continue;                                                  // the split square is a piece of the lane maps
  const { ob } = make(id), m = ob.base; for (const d of m.dyn) if (d.kind !== 'closet') ob.setDyn(d.id, false); for (const p of ob.survivors()) p.bot = null;
  // survivors stand at the end of lane 2 (the square, split in two); the horde comes from the start of it
  const bar = m.dyn.find(d => d.id === 'bar2a').box, L2 = laneOf(m, { x: (bar.x0 + bar.x1) / 2, z: (bar.z0 + bar.z1) / 2 }), N = m.nav.nodes.filter(n => !n.perch && m.flow[n.i] < Infinity && laneOf(m, n) === L2), lo = Math.min(...N.map(n => m.flow[n.i])), hi = Math.max(...N.map(n => m.flow[n.i])), T = N.find(n => m.flow[n.i] > hi - 4), F = N.filter(n => m.flow[n.i] < lo + 4)[0];
  for (const p of ob.survivors()) Object.assign(p, { x: T.x, y: 0, z: T.z, alive: true }); const E = []; for (let i = 0; i < 40; i++) E.push(ob.spawnInfected('common', F, { jitter: 1.5, delay: i * 0.12 }));
  const sides = new Map(), mid = (lo + hi) / 2, us = [], arrive = new Set(), ang = [];
  const tick = (n, f) => { for (let i = 0; i < n; i++) { fake += 1000 / 30; ob.tick(1 / 30, fake / 1000); f(); } };
  tick(30 * 25, () => { for (const p of ob.survivors()) { p.hp = 100; p.down = false; p.x = T.x; p.z = T.z; } for (const e of E) { const f = m.flow[ob.node(e.x, e.y, e.z).i]; if (!sides.has(e.id) && f > mid - 2 && f < mid + 4) { sides.set(e.id, across(m, e)); us.push(across(m, e)); } const d = Math.hypot(e.x - T.x, e.z - T.z); if (d < 4 && !arrive.has(e.id)) { arrive.add(e.id); ang.push(Math.atan2(e.x - T.x, e.z - T.z)); } } });
  const L = us.filter(u => u < 0).length, R = us.length - L, bins = new Set(us.map(u => Math.round(u / 2))).size, ab = new Set(ang.map(a => Math.round(a / 0.5))).size;
  ok(us.length >= 34 && Math.min(L, R) >= 8, `${id}: at the split, ${L} go one side and ${R} the other`); ok(bins >= 4, `${id}: they are spread over ${bins} strips of the street`); ok(arrive.size >= 36, `${id}: ${arrive.size} of 40 arrive`); ok(ab >= 3, `${id}: and close in from ${ab} directions`);
}
console.log(fails ? `\n${fails} FAILED` : '\nPaths OK'); process.exit(fails ? 1 : 0);
