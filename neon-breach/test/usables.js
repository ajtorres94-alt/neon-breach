// Oil drums, fire extinguishers and shop tables; and that supplies lie where they make sense.
let fake = 1.8e12, a0 = 21; Date.now = () => fake;
Math.random = () => { a0 = (a0 + 0x6D2B79F5) | 0; let t = Math.imul(a0 ^ (a0 >>> 15), 1 | a0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { Room } = await import('../server/room.js'), { USABLES } = await import('../shared/outbreak.js'), { getMap, MAP_IDS } = await import('../shared/maps.js'), { obWeapon } = await import('../shared/gunsmith.js'), { hitBox } = await import('../shared/physics.js');
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
function make(map) {
  const r = new Room('U' + map, { settings: { map, mode: 'campaign', difficulty: 'normal' } }); clearInterval(r.interval); const got = [], me = r.join({ readyState: 1, send: (s) => got.push(JSON.parse(s)) }, 'Tester', 0); r.startMatch(); for (let i = 0; i < 120; i++) { fake += 1000 / 30; r.update(); }
  const ob = r.ob; ob.ents.length = 0; ob.director.tick = () => {}; ob.tickHeli = () => {}; ob.checkEnd = () => {}; const V = ob.survivors(); for (const p of V) { p.bot = null; Object.assign(p, { x: 0, y: -40, z: 0, alive: true }); }
  const tick = (s, f) => { for (let i = 0; i < s * 30; i++) { fake += 1000 / 30; ob.tick(1 / 30, fake / 1000); if (f) f(); } }; return { r, ob, me, got, V, tick };
}
const put = (p, x, z, o = {}) => Object.assign(p, { x, y: 0, z, hp: 100, tmp: 0, down: false, dead: false, alive: true, pinBy: null, ...o });
const shoot = (q, from, to) => { const d = to.map((v, i) => v - from[i]), l = Math.hypot(...d), ends = []; q.ob.shotThrough(q.me, obWeapon('rifle'), 'rifle', from, d.map(v => v / l), l - 0.2, ends); };

console.log('Supplies');
const NEAR = { ammo: null, molotov: ['jerry'], pipe: ['tools', 'bench'], bile: ['biocase'], med: ['medcab', 'medbag', 'ambulance', 'stretcher'], gun: ['police', 'locker'] };
for (const id of MAP_IDS) {
  const m = getMap(id), S = m.decor.filter(d => d.k === 'scene'), out = m.pickups.filter(p => p.spot !== 'air' && p.y < 0.5 && !(m.start && p.x > m.start.x0 && p.x < m.start.x1 && p.z > m.start.z0 && p.z < m.start.z1) && !(m.end && p.x > m.end.x0 && p.x < m.end.x1 && p.z > m.end.z0 && p.z < m.end.z1)), alone = [];
  for (const p of out) { if (p.spot === 'melee' || p.spot === 'part') continue; const g = p.spot === 'weapon' ? 'gun' : p.kinds[0] === 'medkit' || p.kinds[0] === 'pills' ? 'med' : p.kinds[0]; if (NEAR[g] && !S.some(d => NEAR[g].includes(d.model) && Math.hypot(d.x - p.x, d.z - p.z) < (['police', 'ambulance'].includes(d.model) ? 4.6 : 2.2))) alone.push(g); }
  ok(alone.length <= out.length * 0.06, `${id}: ${out.length - alone.length} of ${out.length} supplies lie by something that explains them${alone.length ? ' (not: ' + alone + ')' : ''}`);
  ok(m.pickups.filter(p => p.kinds).every(p => new Set(p.kinds.map(k => k === 'pills' ? 'medkit' : k)).size === 1), `${id}: no spot mixes kinds`);
  const n = (k) => m.props.filter(p => p.kind === k).length; ok(n('oil') >= 20 && n('ext') >= 7 && n('table') >= 3, `${id}: ${n('oil')} oil drums, ${n('ext')} extinguishers, ${n('table')} tables`);
  ok(m.dyn.filter(d => d.kind === 'oil' || d.kind === 'table').every(d => !hitBox(m.boxes.filter(b => !b.dyn && b.y1 > 0.1), (d.box.x0 + d.box.x1) / 2, d.box.y0 + 0.1, (d.box.z0 + d.box.z1) / 2, 0.28, 0.6)), `${id}: none stands inside something else`);
}

console.log('Oil drum');
{ const q = make('blackout'), { ob, me, V, tick } = q, o = ob.use.oil.find(p => ob.use.oil.every(x => x === p || Math.hypot(x.x - p.x, x.z - p.z) > 7) && ob.los({ x: p.x, y: 0, z: p.z + 3 }, 1, p, 1.2)); put(me, o.x, o.z + 14);
  const E = Array.from({ length: 8 }, (_, i) => { const e = ob.spawnInfected('common', ob.node(o.x, 0, o.z)); Object.assign(e, { x: o.x + Math.cos(i) * 2, z: o.z + Math.sin(i) * 2 }); return e; }); put(V[1], o.x, o.z + 3);
  shoot(q, [o.x, 1.5, o.z + 3.5], [o.x, 0.5, o.z]); ok(o.used && !ob.closed.has(o.id), 'one rifle bullet sets it off, and it is gone'); ok(E.every(e => e.dead || e.hp <= 0), 'all eight around it die'); ok(V[1].hp < 100 && V[1].hp > 50, `it hurts a survivor three metres away too (${Math.round(100 - V[1].hp)})`); ok(ob.areas.some(a => a.kind === 'fire'), 'and leaves burning oil');
  const p = make('blackout'), D = p.ob.use.oil, A = D.find(x => D.some(y => y !== x && Math.hypot(x.x - y.x, x.z - y.z) < 2)), B = D.find(y => y !== A && Math.hypot(A.x - y.x, A.z - y.z) < 2); put(p.me, 0, 20); p.ob.use.damage(A, 99, p.me); ok(!B.used, 'its neighbour goes a moment later'); p.tick(1); ok(B.used, '... and does go');
  const c = make('harbor'), k = c.ob.use.oil[0]; put(c.me, k.x, k.z + 20); c.ob.areas.push({ id: 1, kind: 'fire', x: k.x + 1, y: 0, z: k.z, r: 3, born: 0, until: 1e12 }); c.tick(2.2); ok(k.used, 'a fire sets it off'); }

console.log('Fire extinguisher');
{ const q = make('underpass'), { ob, me, V, tick } = q, x = ob.use.ext[0], f = [Math.sin(x.yaw), Math.cos(x.yaw)], c = { x: x.x + f[0] * 1.8, z: x.z + f[1] * 1.8 }; put(me, c.x + f[0] * 8, c.z + f[1] * 8); put(V[1], c.x, c.z);
  const l = ob.spawnInfected('lurker', ob.node(c.x, 0, c.z)); Object.assign(l, { x: c.x, z: c.z, st: 'pin', pinV: V[1] }); V[1].pinBy = l; const e = ob.spawnInfected('common', ob.node(c.x, 0, c.z)); Object.assign(e, { x: c.x + 0.5, z: c.z + 0.5, st: 'chase' }); ob.areas.push({ id: 2, kind: 'fire', x: c.x, y: 0, z: c.z, r: 2, born: 0, until: 1e12 });
  shoot(q, [c.x + f[0] * 2, 1.4, c.z + f[1] * 2], [x.x - f[0] * 0.3, 1.1, x.z - f[1] * 0.3]); ok(x.used, 'a bullet bursts it'); ok(!V[1].pinBy, 'whoever was pinned beside it is free'); ok(e.st === 'stun', 'the infected near it reel'); ok(!ob.areas.some(a => a.kind === 'fire') && ob.areas.some(a => a.kind === 'mist'), 'the fire goes out'); ok(ob.snapshot(fake / 1000, true).ob.px.split(',').includes(x.id), 'everyone is told it is empty');
  e.st = 'chase'; e.mistUntil = 1e12; const x0 = e.x; ob.map.boxes = ob.map.boxes; ob.moveEnt(e, 4, 0, 0.1, 0.3); ok(Math.abs(e.x - x0) < 0.25, 'and they are slow in the cloud'); }

console.log('Shop table');
for (const id of MAP_IDS) { const q = make(id), { ob, me, got, tick } = q; let good = 0; for (const T of ob.use.tables) { const h = T.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2, d = [T.door.x - cx, T.door.z - cz]; const n = ob.map.nav.nodes.filter(n => Math.abs(n.y - h.y0) < 0.1 && ob.use.gap(h, n) < 1.6 && ob.use.gap(h, n) > 0.35).sort((a, b) => ob.use.gap(h, a) - ob.use.gap(h, b))[0]; if (!n) continue; put(me, n.x, n.z); me.y = n.y; me.yaw = Math.atan2(-(cx - n.x), -(cz - n.z)); for (const s of ob.room.pickups) if (Math.hypot(s.x - me.x, s.z - me.z) < 2) s.active = false; ob.onUse(me, 1); if (T.up && ob.closed.has(T.id + 'b') && !ob.closed.has(T.id) && !ob.walls.has(T.id + 'b')) good++; } ok(good === ob.use.tables.length, `${id}: ${good} of ${ob.use.tables.length} can be thrown into their doorways`); }
{ const q = make('blackout'), { ob, me, tick } = q, T = ob.use.tables[0], w = T.wall, z = (w.z0 + w.z1) / 2, x = (w.x0 + w.x1) / 2, inn = Math.sign((T.home.z0 + T.home.z1) / 2 - z); put(me, x, z + inn * 1.6); ob.use.turn(T, me); const far = ob.map.nav.nodes.filter(n => !n.perch && !n.dyn && n.y < 0.1).sort((a, b) => Math.hypot(a.x - x, a.z - (z - inn * 3.4)) - Math.hypot(b.x - x, b.z - (z - inn * 3.4)))[0];
  put(me, x, z + inn * 6); const E = Array.from({ length: 10 }, () => ob.spawnInfected('common', far, { jitter: 1 })); for (const e of E) { e.st = 'chase'; e.tgt = me.id; } let broke = 0, through = 0, t = 0; tick(30, () => { t += 1 / 30; me.hp = 100; if (T.used && !broke) broke = t; if (!T.used && E.some(e => (e.z - z) * inn > 0.4 && !e.trav && e.y < 0.5)) through++; });
  ok(broke > 4 && broke < 25, `ten infected need ${broke.toFixed(1)} s to break it down`); ok(through < 5, 'and nobody slips past while it stands'); ok(!ob.closed.has(T.id + 'b'), 'then the way is open again'); }
console.log(fails ? `\n${fails} FAILED` : '\nUsables OK'); process.exit(fails ? 1 : 0);
