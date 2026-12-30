// Harrow Creek: six versions, alarms with several switches, a siren somebody has to shut off, two ways out, and a Versus half played on the same version.
let fake = 1e6; Date.now = () => fake; let a0 = 99; Math.random = () => { a0 = (a0 + 0x6D2B79F5) | 0; let t = Math.imul(a0 ^ (a0 >>> 15), 1 | a0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { Room } = await import('../server/room.js'), { getMap, drawMap } = await import('../shared/maps.js');
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
function make(k, mode = 'campaign') {
  const r = new Room('H' + k, { settings: { map: 'harrow', mode, difficulty: 'normal' } }); clearInterval(r.interval); const got = [], me = r.join({ readyState: 1, send: (s) => got.push(JSON.parse(s)) }, 'Tester', 0);
  if (k != null) r.settings.map = 'harrow~' + k; r.startMatch(); const ob = r.ob; ob.director.populateWanderers = () => {}; ob.checkEnd = () => {}; for (const p of ob.survivors()) p.bot = null;
  const tick = (s) => { for (let i = 0; i < s * 30; i++) { fake += 1000 / 30; for (const p of ob.survivors()) Object.assign(p, { hp: 100, down: false, dead: false, alive: true, pinBy: null }); ob.tick(1 / 30, fake / 1000); ob.ents.length = 0; } };
  const at = (q) => { Object.assign(me, { x: q.x, y: 0, z: q.z }); }; tick(1); return { r, ob, me, got, tick, at };
}
console.log('Versions'); { const s = new Set(Array.from({ length: 200 }, () => drawMap('harrow'))); ok(s.size === 6, 'all six come up'); const f = new Set([...s].map(k => getMap(k).from)), c = new Set([...s].map(k => getMap(k).crossing)); ok(f.size === 3 && c.size === 2, 'three places to start, two crossings'); }
const press = (q, spot, a) => { q.at(spot); const c = a.c, all = [c, ...(c.sw || [])], i = all.findIndex(w => w === spot); q.ob.startCrescendo(q.me, a, Math.max(0, i)); };
console.log('An alarm with two switches'); for (const k of [2, 3]) { const q = make(k), a = q.ob.alarms.find(a => a.c.sw.length), c = a.c; for (const b of q.ob.alarms) { if (b === a) break; q.ob.setDyn(b.c.gate, false); b.opened = true; }
  press(q, c.sw[0], a); q.tick(c.open + 6); ok(q.ob.closed.has(c.gate), `${c.gate}: one switch alone does not open it`); press(q, c, a); q.tick(c.open - 2); ok(q.ob.closed.has(c.gate), 'with both on, the clock runs'); q.tick(4); ok(!q.ob.closed.has(c.gate), 'and the gate opens'); }
console.log('The storm siren'); { const q = make(0), a = q.ob.alarms[0], c = a.c; press(q, c, a); q.tick(5); ok(!q.ob.closed.has(c.gate) && a.siren, 'the gate opens at once and the siren goes on'); ok(!!q.ob.director.panic, 'the horde keeps coming'); q.ob.sirenOff(q.me, a); q.tick(6); ok(!a.siren && !q.ob.director.panic && !q.ob.director.horde, 'until somebody shuts it off'); }
console.log('Two ways out'); for (const i of [0, 1]) { const q = make(4), f = q.ob.base.finales[i]; for (const d of q.ob.base.dyn) if (d.kind === 'gate') q.ob.setDyn(d.id, false); q.ob.finN = i; q.ob.startFinale(q.me); q.got.length = 0; const z = q.ob.goal; ok(z === f.box, `${f.sign}: that is where it ends`); q.tick(3);
  q.ob.onRescueArrived(); let done = null; q.ob.chapterDone = (l) => { done = l.length; }; const mid = { x: (z.x0 + z.x1) / 2, z: (z.z0 + z.z1) / 2 }; for (const p of q.ob.survivors()) Object.assign(p, { x: mid.x, y: 1.2, z: mid.z }); q.ob.rescueLeaves(); ok(done === q.ob.survivors().length, 'whoever is there gets out'); }
console.log('Versus'); { const q = make(null, 'versus'), k = q.ob.base.key; q.r.broadcast = q.r.send = () => {}; q.r.startOutbreak(null, q.ob.layout); ok(q.r.ob !== q.ob && q.r.ob.base.key === k, 'the second half is given the same version'); }
console.log(fails ? `\n${fails} FAILED` : '\nHarrow Creek OK'); process.exit(fails ? 1 : 0);
