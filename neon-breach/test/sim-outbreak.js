// Headless campaign run: four survivor bots against the Director on every chapter, on simulated time.
// node test/sim-outbreak.js [chapter] [minutes] [difficulty]
// Seeded: OB_SEED=<n> replays a run. A wipe is a legitimate result (the horde won); a chapter that never ends is a bug and fails the test.
const realNow = Date.now;
{ let a = +(process.env.OB_SEED || 1) * 7919 + 13; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let fake = 1.8e12; Date.now = () => fake;
const { Room } = await import('../server/room.js');
const { MAP_IDS } = await import('../shared/maps.js');
const chapters = process.argv[2] && process.argv[2] !== 'all' ? [process.argv[2]] : MAP_IDS;
const minutes = +(process.argv[3] || 8), diff = process.argv[4] || 'normal';
let failures = 0, stalls = 0;
for (const id of chapters) {
  const room = new Room('T' + id.slice(0, 3), { settings: { map: id, mode: 'campaign', difficulty: diff } }); room.simulateEmpty = true;
  clearInterval(room.interval);
  room.fillBots(true);
  room.startMatch();
  const ob0 = room.ob, start = fake, ticks = minutes * 60 * 30;
  let result = null, maxPr = 0, peakEnts = 0, events = {}, lastLog = 0, t0 = realNow();
  const origEmit = room.emit.bind(room);
  room.emit = (ev, to) => { events[ev.e] = (events[ev.e] || 0) + 1; if (ev.e === 'chapter' && !result) result = { ...ev, at: Math.round((fake - start) / 1000) }; return origEmit(ev, to); };
  for (let i = 0; i < ticks; i++) {
    fake += 1000 / 30; room.update();
    const ob = room.ob; if (!ob) break;
    if (ob !== ob0) break;                                     // the next chapter (or a retry) started
    peakEnts = Math.max(peakEnts, ob.ents.length);
    if (ob.teamFlow) maxPr = Math.max(maxPr, ob.teamFlow.max / ob.base.routeLen);
    if (result) break;
  }
  const ob = ob0, d = ob.director;
  const surv = ob.survivors().map(p => `${p.name}:${p.dead ? 'dead' : p.down ? 'down' : Math.round(p.hp + p.tmp)}${p.closet ? '(closet)' : ''}`).join(' ');
  console.log(`\n== ${id} (${diff}) sim ${Math.round((fake - start) / 1000)}s in ${((realNow() - t0) / 1000).toFixed(1)}s real`);
  console.log(`   result: ${result ? (result.ok ? 'MADE IT' : 'WIPED') + ' at ' + result.at + 's' : 'unfinished'}  progress ${(maxPr * 100).toFixed(0)}%  peak infected ${peakEnts}`);
  console.log(`   survivors: ${surv}`);
  console.log(`   boss: ${d.boss && d.boss.kind}  events: ${Object.entries(events).filter(([k]) => ['horde', 'brute', 'down', 'revived', 'pin', 'unpin', 'biled', 'zd', 'healed', 'alarm', 'radio', 'rescue', 'kill', 'closet', 'rescued'].includes(k)).map(([k, v]) => k + '=' + v).join(' ')}`);
  console.log(`   director: ${d.log.filter(x => x.ev !== 'boss').slice(0, 40).map(x => x.t + 's:' + x.ev + (x.n ? '(' + x.n + ')' : '') + (x.int != null ? '[' + x.int + ']' : '')).join(' ')}`);
  if (!result || !result.ok) failures++;
  if (!result) { stalls++; console.log('   ✗ stalled: ' + ob.survivors().map(p => { const n = ob.node(p.x, p.y, p.z), b = p.sb || {}; return `${p.name} ${p.x.toFixed(1)},${p.y.toFixed(2)},${p.z.toFixed(1)} goal ${b.goalKey} path ${b.path ? b.path.length : 'none'} flow ${n && ob.base.flow[n.i].toFixed(0)}`; }).join(' | ')); }
  room.destroy();
}
process.exitCode = stalls ? 1 : 0;
console.log(failures ? `\n${failures} chapter(s) not completed by the bot team` : '\nall chapters completed by the bot team');
