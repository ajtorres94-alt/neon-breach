// The Spider: how she hunts, the web, how it ends, and that she can get everywhere. Also: the Brute's size, part colours, voices.
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s.startsWith('/shared/')) return { url: new URL('..' + s, ${JSON.stringify(import.meta.url)}).href, shortCircuit: true }; return n(s, c); }`));
let fake = 1.8e12, a0 = 11; Date.now = () => fake;
Math.random = () => { a0 = (a0 + 0x6D2B79F5) | 0; let t = Math.imul(a0 ^ (a0 >>> 15), 1 | a0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { Room } = await import('../server/room.js'), { INF, SPECIALS, KIND_IDS, unpackEnts } = await import('../shared/outbreak.js'), { packEnts } = await import('../server/outbreak.js'), { getMap, MAP_IDS } = await import('../shared/maps.js'), { obWeapon } = await import('../shared/gunsmith.js'), { WEAPONS } = await import('../shared/weapons.js'), { raycast } = await import('../shared/physics.js');
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
function make(map, mode = 'campaign') {
  const r = new Room('V' + map, { settings: { map, mode, difficulty: 'normal' } }); clearInterval(r.interval); const got = []; const me = r.join({ readyState: 1, send: (s) => got.push(JSON.parse(s)) }, 'Tester', 0); r.settings.map = map + '~0'; r.startMatch(); for (let i = 0; i < 120; i++) { fake += 1000 / 30; r.update(); }
  const ob = r.ob; const end = ob.checkEnd.bind(ob); ob.checkEnd = () => {}; ob.ents.length = 0; ob.director.tick = () => {}; for (const p of ob.survivors()) p.bot = null; const tick = (s, f) => { for (let i = 0; i < s * 30; i++) { fake += 1000 / 30; ob.tick(1 / 30, fake / 1000); if (f) f(i / 30); } }; return { end, r, ob, me, got, tick, V: ob.survivors() };
}
const at = (ob, f, tol = 1.5) => ob.base.nav.nodes.find(n => !n.perch && !n.dyn && !(ob.base.side && ob.base.side[n.i]) && Math.abs(ob.base.flow[n.i] - f) < tol && !ob.base.closets.some(c => Math.hypot(c.x - n.x, c.z - n.z) < 3)), pin = (V, n) => V.forEach(p => Object.assign(p, { x: n.x, y: n.y, z: n.z, hp: 100, tmp: 0, down: false, dead: false, alive: true, pinBy: null }));


console.log('Spider');
const I = INF.spider, far = { x: 0, y: -40, z: 0 };
for (const id of MAP_IDS) {                                        // everywhere: she reaches the team, webs somebody and feeds
  const q = make(id), T = at(q.ob, 70), S = at(q.ob, 95); pin(q.V, T); q.V.forEach((p, i) => { p.x += (i % 2) * 0.8; p.z += (i >> 1) * 0.8; }); const e = q.ob.spawnInfected('spider', S), hp = q.V.map(p => p.hp); let webs = 0, pins = 0, fed = 0, near = 99, moved = 0, bad = 0, lx = e.x, lz = e.z; const em = q.r.emit.bind(q.r); q.r.emit = (v, to) => { if (v.e === 'web') webs++; if (v.e === 'pin' && v.k === 'web') pins++; em(v, to); };
  q.tick(30, () => { for (const p of q.V) { if (p.hp < 30) { p.hp = 100; } } near = Math.min(near, ...q.V.map(p => Math.hypot(p.x - e.x, p.z - e.z))); moved += Math.hypot(e.x - lx, e.z - lz); lx = e.x; lz = e.z; if (e.st === 'pin') fed++; if (![e.x, e.y, e.z].every(Number.isFinite)) bad++; });
  ok(near < 2.2 && !bad, `${id}: she gets to them (${near.toFixed(1)} m, ${moved.toFixed(0)} m covered)`); ok(webs > 0 && pins > 0 && fed > 5, `${id}: ${webs} webs spat, ${pins} caught somebody, fed for ${(fed / 30).toFixed(1)} s`);
}
const caught = (b) => { const n = at(b.ob, 60), v = b.V[1]; pin(b.V, far); Object.assign(v, { x: n.x, y: n.y, z: n.z }); const e = b.ob.spawnInfected('spider', n); e.x += 1.2; e.webUntil = b.ob.now + I.hold; e.webHurt = 0; b.ob.pin(v, e, 'web'); e.st = 'chase'; return [e, v, n]; };
{ const b = make('blackout'), [e, v] = caught(b); b.tick(2); ok(v.pinBy === e && e.st === 'pin' && v.hp < 90 && v.hp > 70, `stuck, she feeds: ${(100 - v.hp).toFixed(0)} damage in two seconds`); b.tick(I.hold); ok(!v.pinBy, 'the web dries and tears by itself'); }
{ const b = make('blackout'), [e, v] = caught(b); b.ob.damageEnt(e, I.tear * 0.6, b.me, 'rifle'); ok(v.pinBy === e, 'a few bullets do not make her let go'); b.ob.damageEnt(e, I.tear * 0.6, b.me, 'rifle'); ok(!v.pinBy && !e.dead, 'enough of them do'); }
{ const b = make('blackout'), [e, v] = caught(b); Object.assign(b.V[2], { x: v.x, y: v.y, z: v.z + 1.4, yaw: 0, hp: 100, down: false, alive: true, lastShove: 0 }); e.x = v.x + 9; b.ob.shove(b.V[2]); ok(!v.pinBy, 'a teammate shoves them free'); }
{ const b = make('blackout'), [e, v] = caught(b); b.ob.damageEnt(e, 1e6, b.me, 'rifle'); ok(e.dead && !v.pinBy, 'killing her frees them'); }
{ const b = make('blackout'), [e, v] = caught(b); b.V.forEach(p => { if (p !== v) { p.alive = false; p.dead = true; } }); b.ob.director.started = true; let wiped = 0; b.ob.wipe = () => wiped++; b.end(b.ob.now); ok(!wiped, 'the last survivor in a web has not lost yet'); }
{ const b = make('blackout'), n = at(b.ob, 60); pin(b.V, far); const e = b.ob.spawnInfected('spider', n); Object.assign(b.me, { x: n.x, y: n.y, z: n.z + 1.2, yaw: 0 }); b.ob.shove(b.me); ok(e.st !== 'stun', 'she is too heavy to shove'); ok(unpackEnts(packEnts([e]))[0][1] === KIND_IDS.indexOf('spider'), 'she fits in a snapshot'); }
{ const seen = new Set(); for (let i = 0; i < 60; i++) { const b = i ? null : make('blackout'); if (b) globalThis.B = b; seen.add(B.ob.director.setup(null)); } ok(['brute', 'spider', 'weeper', 'none'].every(k => seen.has(k)), 'the director picks between the Brute, the Spider, the Weeper and nobody'); }

console.log('Looks and voices');
ok(INF.brute.h === 3 && INF.brute.hit.h === 3 && INF.brute.hit.r >= 0.9, 'the Brute is 3 m tall, 20% bigger, and so is what you can hit');
const { SLOTS, SLOT_COLORS } = await import('../shared/gunsmith.js'); { const C = SLOTS.map(([k]) => SLOT_COLORS[k]); let d = 9; C.forEach((a, i) => C.forEach((b, j) => { if (i < j) d = Math.min(d, Math.hypot(...a.map((v, k) => v - b[k]))); })); ok(C.every(Boolean) && d > 0.4, `six kinds of part, six colours (closest pair ${d.toFixed(2)} apart)`); }
const fs = await import('node:fs'), man = JSON.parse(fs.readFileSync(new URL('../client/sounds/manifest.json', import.meta.url))), files = new Set(); for (const k of [...SPECIALS, 'brute', 'spider']) for (const w of ['idle', 'atk']) { const f = [].concat(man[`${k}_${w}`] || []); if (f.length < 2 || f.some(q => files.has(q) || !fs.existsSync(new URL('../client/sounds/' + q, import.meta.url)))) ok(false, `${k} ${w}`); f.forEach(q => files.add(q)); } ok(files.size === 36, `${files.size} recordings: one set for moving about and one for attacking, for every special and both bosses`);
console.log(fails ? `\n${fails} FAILED` : '\nSpider, looks and voices OK'); process.exit(fails ? 1 : 0);
