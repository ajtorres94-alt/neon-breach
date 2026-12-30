// Up to six people in one campaign, dealt out evenly over the places a chapter can start from; each group has its own way in and its own alarm, and they go on together.
let fake = 1.8e12, a0 = 7; Date.now = () => fake; Math.random = () => { a0 = (a0 + 0x6D2B79F5) | 0; let t = Math.imul(a0 ^ (a0 >>> 15), 1 | a0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { Room } = await import('../server/room.js'), { MAP_IDS, STARTS, getMap } = await import('../shared/maps.js'); let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
function make(map, n, mode = 'campaign') {
  const r = new Room('S' + map + n, { settings: { map, mode, difficulty: 'normal' } }); clearInterval(r.interval); const got = [], H = Array.from({ length: n }, (_, i) => { got[i] = []; return r.join({ readyState: 1, send: (s) => got[i].push(JSON.parse(s)) }, 'P' + i, i); });
  r.startMatch(); for (let i = 0; i < 100; i++) { fake += 1000 / 30; r.update(); } const ob = r.ob; ob.director.tick = () => {}; ob.checkEnd = () => {}; ob.ents.length = 0;
  const tick = (s, f) => { for (let i = 0; i < s * 30; i++) { fake += 1000 / 30; for (const p of ob.survivors()) if (p.alive && !p.closet) Object.assign(p, { hp: 100, down: false, pinBy: null }); if (f) f(); r.update(); ob.ents.length = 0; } }; return { r, ob, H, got, tick };
}
const put = (p, q) => Object.assign(p, { x: q.x, y: q.y, z: q.z, vx: 0, vy: 0, vz: 0 }), sizes = (ob, L) => ob.base.starts.map((_, k) => L.filter(p => p.startK === k).length);

console.log('Dealing out');
for (const map of MAP_IDS) for (let n = 1; n <= 6; n++) {
  const { r, ob, H } = make(map, n), all = ob.survivors(), g = sizes(ob, all), h = sizes(ob, H.filter(Boolean)), want = Math.min(STARTS[map], Math.max(4, n) >> 1);
  const even = (a) => Math.max(...a) - Math.min(...a) <= 1, home = all.every(p => { const z = ob.base.starts[p.startK].zone; return p.x > z.x0 && p.x < z.x1 && p.z > z.z0 && p.z < z.z1 && Math.abs(p.y - z.y) < 0.3; });
  ok(all.length === Math.max(4, n) && ob.base.starts.length === want && even(g) && even(h) && Math.min(...g) >= 2 && home, `${map}, ${n} ${n > 1 ? 'people' : 'person'}: ${g.join(' + ')}${n < 4 ? ` (people ${h.join(' + ')})` : ''}`);
  if (map === 'blackout' && n === 6) { ok(r.join({ readyState: 1, send() {} }, 'seventh', 0) === null, 'a seventh is turned away'); ok(r.roomInfo().max === 6, 'the lobby says 6'); ok(new Set(all.map(p => p.x.toFixed(1) + p.z.toFixed(1))).size === 6, 'nobody stands in anybody'); }
}
{ const { ob } = make('blackout', 6, 'versus'); ok(ob.base.starts.length === 1 && ob.survivors().length === 6, 'Versus keeps one squad of six at one start'); }
{ const r = new Room('V12', { settings: { map: 'blackout', mode: 'versus' } }); clearInterval(r.interval); const j = () => r.join({ readyState: 1, send() {} }, 'v', 0), L = Array.from({ length: 12 }, j); ok(L.every(Boolean) && j() === null && r.roomInfo().max === 12, 'Versus seats twelve and turns the thirteenth away');
  for (const p of L) r.handleTeam(p, 0); const a = L.filter(p => p.team === 0).length; ok(a === 6, `no more than six on a squad (${a})`); r.startMatch(); for (let i = 0; i < 300; i++) { fake += 1000 / 30; r.update(); } ok(r.ob.survivors().length === 6 && r.ob.infectedHumans().length === 6, 'six against six'); ok(new Set(r.ob.infectedHumans().map(p => p.ghost && p.cls)).size === 6, 'and no two infected players are the same kind'); r.destroy(); }

console.log('Specials by the size of the team');
for (const [n, want] of [[1, 3], [4, 3], [5, 5], [6, 7]]) { const { ob } = make('blackout', n); ok(ob.director.maxSpecials === want, `${Math.max(4, n)} survivors: up to ${want}`); }
{ const { ob, tick } = make('blackout', 6), D = ob.director; for (const p of ob.survivors()) put(p, ob.base.meet); tick(1); ok(D.groupFor() === null, 'one team: no limit of its own'); }
{ const { ob } = make('blackout', 6), D = ob.director, S = ob.base.starts; const n = ob.map.nav.nodes[0]; for (const w of ob.groups.keys()) { ob.spawnInfected('lurker', n).hw = w; } ok(ob.groups.size === 3 && D.groupFor() === undefined, 'a pair on its own never has two on it'); }

console.log('Each group its own way');
for (const map of MAP_IDS) {
  const { ob, H, got, tick } = make(map, STARTS[map] * 2), S = ob.base.starts; let doors = 0;
  for (const [k, s] of S.entries()) { const me = H.find(p => p.startK === k), d = ob.doors.get(s.door), b = d.dyn.box, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, mx = (s.zone.x0 + s.zone.x1) / 2, mz = (s.zone.z0 + s.zone.z1) / 2, L = Math.hypot(cx - mx, cz - mz); const was = ob.shut(d); put(me, { x: cx - (cx - mx) / L * 1.3, y: s.zone.y, z: cz - (cz - mz) / L * 1.3 }); me.yaw = Math.atan2(-(cx - me.x), -(cz - me.z)); ob.onUse(me, 1); tick(0.1); ob.onUse(me, 0); if (was && !ob.shut(d)) doors++; }
  ok(doors === S.length, `${map}: every shelter's door opens from inside, on any floor`);
  const A = ob.alarms.filter(a => a.c.way >= 0), [first, ...rest] = S.map((s, k) => [k, A.find(a => a.c.way === s.way)]), press = (p, q) => { put(p, { x: q.x, y: q.y - 1.3, z: q.z }); tick(0.5); ob.onUse(p, 1); ob.onUse(p, 0); };
  const go = ([k, a], keep) => { const p = H.find(q => q.startK === k); got.forEach(l => l.length = 0); for (const q of [a.c, ...(a.c.sw || [])]) press(p, q); tick(a.c.open + 1, keep); return p; };
  go(first); const heard = (k) => H.some((p, i) => p && p.startK === k && got[i].some(m => (m.ev || []).some(e => e.e === 'alarm'))); ok(first[1].opened && !ob.closed.has(first[1].c.gate), `${map}: ${S[first[0]].name} opens its own gate`); ok(rest.every(([, a]) => !a.started && ob.closed.has(a.c.gate)), 'and nobody else\'s'); ok(heard(first[0]) && !heard(rest[0][0]), 'only that group hears its alarm');
  const next = ob.alarms.find(a => a.c.way < 0), one = H.find(p => p.startK === first[0]); for (const p of H) if (p.startK === first[0]) put(p, ob.base.meet); tick(1); ok(ob.away().length === H.length - 2 && ob.groups.size === S.length, `${ob.away().length} are still on their way`);
  press(one, next.c); tick(0.2); ok(!next.started && got[H.indexOf(one)].some(m => (m.ev || []).some(e => e.e === 'doorno' && /WAIT FOR/.test(e.why))) , 'the next alarm waits for them'); tick(77); ob.onUse(one, 1); ok(next.started, 'but not for ever'); next.started = false; next.on.length = 0; next.openAt = 0; ob.meetAt = 0;
  for (const p of H) put(p, ob.base.meet); tick(1); ok(!ob.away().length && ob.groups.size === 1 && H.every(p => p.grp === -1), 'together they are one group'); press(one, next.c); ok(next.started, 'and the alarm can be raised at once');
}

console.log('Coming and going');
{ const { r, ob, H, tick } = make('blackout', 4); tick(2); const late = r.join({ readyState: 1, send() {} }, 'late', 0); ok(late && ob.survivors().length === 5 && late.alive && !late.dead && H.some(p => Math.hypot(p.x - late.x, p.z - late.z) < 1), 'a fifth joins beside a teammate'); r.removePlayer(late); ok(ob.survivors().length === 4, 'and is not replaced by a bot'); r.removePlayer(H[3]); ok(ob.survivors().length === 4 && ob.survivors().some(p => p.bot && p.startK === H[3].startK), 'one of the first four is, in the same place'); }
{ const m = getMap('blackout~m7'), n = m.nav.nodes; ok([0, 1, 2].every(w => n.filter(q => m.way[q.i] === w).length > 200), 'three ways in, each with its own streets'); }
console.log(fails ? `${fails} FAILED` : 'Split starts OK'); process.exit(fails ? 1 : 0);
