// The infected with a counterpart in Left 4 Dead 2 hurt as it does, on every difficulty and in Versus: measured on a running game, not read from the table.
let fake = 1.8e12, s0 = 77; Date.now = () => fake; Math.random = () => { s0 = (s0 + 0x6D2B79F5) | 0; let t = Math.imul(s0 ^ (s0 >>> 15), 1 | s0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { Room } = await import('../server/room.js'), { INF, VALVE } = await import('../shared/outbreak.js'), { hitBox } = await import('../shared/physics.js');
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; }, near = (a, b, k = 0.06) => Math.abs(a - b) <= Math.max(0.6, b * k);
function make(level) {
  const vs = level === 'versus', r = new Room('V' + s0, { settings: { map: 'blackout', mode: vs ? 'versus' : 'campaign', difficulty: vs ? 'normal' : level } }); clearInterval(r.interval); const me = r.join({ readyState: 1, send() {} }, 'Me', 0); r.startMatch(); for (let i = 0; i < 120; i++) { fake += 1000 / 30; r.update(); }
  const ob = r.ob; r.phase = 'play'; ob.ents.length = 0; ob.director.tick = () => {}; ob.tickHeli = () => {}; ob.checkEnd = () => {}; for (const p of r.players.values()) { p.bot = null; if (p.team === 0) Object.assign(p, { x: 500, z: 500 }); }
  const v = ob.survivors()[0], n = ob.map.nav.nodes.find(n => Math.abs(n.y) < 0.1 && ob.base.flow[n.i] < Infinity && [...Array(12).keys()].every(i => [1.5, 3].every(d => !hitBox(ob.map.boxes, n.x + Math.cos(i * 0.52) * d, 0.6, n.z + Math.sin(i * 0.52) * d, 0.5, 1.2))));
  const put = (o = {}) => { ob.ents.length = 0; ob.areas.length = 0; ob.projs.length = 0; Object.assign(v, { x: n.x, y: n.y, z: n.z, hp: 1e5, tmp: 0, down: false, dead: false, alive: true, pinBy: null, fling: null, downs: 0, bileUntil: 0, ...o }); ob.now = fake / 1000; };
  const tick = (s, f) => { for (let i = 0; i < Math.round(s * 30); i++) { fake += 1000 / 30; ob.now = fake / 1000; ob.tick(1 / 30, ob.now); if (f) f(); } };
  const mk = (k, d = 1, o = {}) => { const e = ob.spawnInfected(k, n); Object.assign(e, { x: n.x + d, y: n.y, z: n.z, yaw: Math.PI / 2, tgt: v.id, retarget: 1e12, delay: 0, abAt: 1e12, carAt: 1e12, los: true, st: 'chase', ...o }); return e; }; return { r, ob, v, n, put, tick, mk, hit: (f) => { const h = v.hp; f(); return h - v.hp; } };
}
const LV = ['easy', 'normal', 'hard', 'expert', 'versus'];
for (const [c, level] of LV.entries()) {
  console.log(level); const { r, ob, v, put, tick, mk, hit, n } = make(level), V = VALVE;
  ok(Object.keys(V).every(k => { put(); return Math.abs(mk(k).hp - V[k].hp[c]) < 0.01; }), `health: ${Object.keys(V).map(k => V[k].hp[c]).join(', ')}`);
  for (const k of ['lurker', 'tether', 'bloater', 'spitter', 'rammer']) { put(); const e = mk(k); const d = hit(() => ob.clawAt(e, v, ob.now)); if (!near(d, V[k].dmg[c])) ok(false, `${k} swipes for ${V[k].dmg[c]} (${d.toFixed(1)})`); } ok(true, 'swipes');
  put(); let e = mk('brute'), d = hit(() => ob.punch(e, v)); ok(near(d, V.brute.dmg[c]), `the Brute's fist ${d.toFixed(0)}`);
  put(); e = mk('brute', 9); let hurts = 0, was = v.hp; d = hit(() => { ob.rock(e, v); e.st = 'stun'; e.stunUntil = 1e15; tick(2.5, () => { if (v.hp < was - 1) hurts++; was = v.hp; }); }); ok(hurts === 1 && near(d, V.brute.rockDmg[c]), `his rock, once: ${d.toFixed(0)} (${hurts})`);
  put(); e = mk('lurker', 0); ob.pin(v, e, 'pounce'); d = hit(() => tick(1)); const L = hit(() => tick(2)) / 2; ok(d < 0.5 + L * 0.1 && near(L, V.lurker.pinDps[c]), `the Lurker: nothing for a second, then ${L.toFixed(1)} a second`); ob.release(v, 'x');
  put(); e = mk('tether', 0.8); ob.pin(v, e, 'tongue'); e.tongueLos = 1e12; d = hit(() => tick(2)) / 2; ok(near(d, V.tether.pinDps[c]), `the Tether, holding: ${d.toFixed(1)} a second`); ob.release(v, 'x');
  put(); e = mk('rammer', -0.6, { yaw: -Math.PI / 2 }); ob.pin(v, e, 'carry'); e.charge = {}; d = hit(() => ob.endCharge(e, false)); let pounds = 0, last = v.hp; const P = hit(() => tick(8, () => { if (v.hp < last - 1) pounds++; last = v.hp; })); ok(near(d, V.rammer.slam[c]) && pounds === 4 && near(P, 60), `the Rammer: ${d.toFixed(0)} where the charge ends, then ${pounds} pounds in eight seconds, ${(P / pounds).toFixed(0)} each`); ob.release(v, 'x');
  put(); ob.areas.push({ id: 9e5, kind: 'acid', x: v.x, y: v.y, z: v.z, r: INF.spitter.poolR, born: ob.now, until: ob.now + INF.spitter.pool, ownerEnt: mk('spitter', 9) }); d = hit(() => tick(6)); ok(near(d, V.spitter.acid[c]), `a whole pool of acid: ${d.toFixed(0)}`); r.destroy();
}
console.log('Recharge'); ok(INF.lurker.cd === 1 && INF.tether.cd === 20 && INF.tether.miss === 15 && INF.bloater.cd === 30 && INF.spitter.cd === 20 && INF.rammer.cd === 12 && INF.brute.cd === 5, 'as in the original');
console.log(fails ? `${fails} FAILED` : 'Valve OK'); process.exit(fails ? 1 : 0);
