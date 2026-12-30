// Campaign chapters: every route variant is walkable start -> goal, the crescendo panel is reachable before the gate
// opens, every item / weapon spot can be reached (within use range), closets open onto the route, spawns are clear.
import { getMap, MAP_IDS } from '../shared/maps.js';
import { hitBox, floorAt, stepBody, P } from '../shared/physics.js';
import { nearestNode, findPath } from '../shared/nav.js';

let problems = 0;
const bad = (m, msg) => { problems++; console.log(`  ✗ [${m.key || m.id}] ${msg}`); };
const ALL = MAP_IDS.flatMap(id => Array.from({ length: getMap(id).versions || 1 }, (_, k) => getMap(id).versions ? id + '~' + k : id)).concat(['blackout~m3', 'blackout~m5', 'blackout~m6', 'blackout~m7', 'underpass~m3', 'harbor~m3', 'harrow~m7.0', 'harrow~m7.1', 'harrow~m5.0', 'harrow~m3.1', 'harrow~m6.0']);       // every version of a map that has several
for (const id of ALL) {
  const m = getMap(id), nav = m.nav;
  console.log(`${m.name} (chapter ${m.chapter}): ${m.boxes.length} boxes, ${nav.nodes.length} nav nodes, route ${m.routeLen.toFixed(0)} m`);
  for (const S of m.starts) for (const [i, s] of S.spawns.entries()) {
    const b = hitBox(m.boxes, s.x, s.y + 0.02, s.z, P.r, P.h); if (b) bad(m, `survivor spawn ${i} overlaps geometry`);
    if (!(s.x > S.zone.x0 && s.x < S.zone.x1 && s.z > S.zone.z0 && s.z < S.zone.z1)) bad(m, `survivor spawn ${i} is outside the start safe room`);
  }
  const start = nearestNode(nav, m.spawns.t0[0].x, m.spawns.t0[0].y, m.spawns.t0[0].z);
  const g = m.goal, goal = nearestNode(nav, (g.x0 + g.x1) / 2, g.y || 0, (g.z0 + g.z1) / 2);
  if (m.starts.length > 1) {                                                                             // several places to start in one run: each group gets out by its own alarm and nobody else's, and they all meet
    const N = nav.nodes, cl = new Set(m.dyn.filter(d => ['closet', 'oil', 'table'].includes(d.kind)).map(d => d.id)), own = m.crescendos.filter(c => c.way >= 0), at = m.starts.map(q => nearestNode(nav, q.spawns[0].x, q.spawns[0].y, q.spawns[0].z).i), meet = nearestNode(nav, m.meet.x, m.meet.y, m.meet.z).i;
    if (m.way[meet] !== -1) bad(m, 'the meeting place is on one of the ways in'); if (own.length !== m.starts.length) bad(m, `${own.length} alarms on the ways in, for ${m.starts.length} starts`);
    m.starts.forEach((q, k) => { const c = own.find(c => c.way === q.way); if (m.way[at[k]] !== q.way) bad(m, `${q.name} is not on its own way`); if (!c) return bad(m, `no alarm for ${q.name}`);
      const only = new Set([...cl, ...own.filter(o => o !== c).flatMap(o => [o.gate])]); if (!findPath(nav, at[k], meet, only)) bad(m, `${q.name} can't reach the others`); if (findPath(nav, at[k], meet, new Set([...cl, c.gate]))) bad(m, `${q.name}: there is a way round the alarm`);
      for (const w of [c, ...(c.sw || []), ...(c.off ? [c.off] : [])]) { const n = nearestNode(nav, w.x, w.y - 1.3, w.z).i; if (m.way[n] !== q.way && w !== c.off) bad(m, `a switch for ${q.name} is on somebody else's street`); if (!findPath(nav, at[k], n, w === c.off ? cl : new Set([...cl, c.gate]))) bad(m, `a switch for ${q.name} is out of reach`); } });
    const L = at.map(i => m.flow[i]); if (Math.max(...L) - Math.min(...L) > 45) bad(m, 'the ways in are too uneven: ' + L.map(v => v.toFixed(0))); console.log(`  ${m.starts.map((q, k) => q.name + ' ' + L[k].toFixed(0)).join(', ')}; ${N.filter(n => m.way[n.i] >= 0).length} spots before they meet`);
  }
  const serial = m.crescendos.filter(c => m.starts.length < 2 || c.way < 0);                                // the alarms everybody has to get past, one after the other
  if (m.exits) {                                                                                         // two safe rooms: each one walkable, as far as the other, and shut off until the last alarm is done
    const cl = new Set(m.dyn.filter(d => ['closet', 'oil', 'table'].includes(d.kind)).map(d => d.id)), len = m.exits.map(e => { const n = nearestNode(nav, (e.box.x0 + e.box.x1) / 2, 0, (e.box.z0 + e.box.z1) / 2);
      if (!findPath(nav, start.i, n.i, cl)) bad(m, `no way to ${e.sign}`); if (!m.safe.some(q => q.id === e.door)) bad(m, `${e.sign} has no door`); for (const c of serial) if (findPath(nav, start.i, n.i, new Set([...cl, c.gate, ...(c.also || [])]))) bad(m, `${e.sign} can be reached with ${c.gate} shut`); return m.flow[n.i]; });
    if (Math.abs(len[0] - len[1]) > 4) bad(m, 'progress is not the same at both exits: ' + len.map(v => v.toFixed(0)));
  }
  { const up = new Set(); const p = findPath(nav, start.i, goal.i, new Set(m.dyn.filter(d => ['closet', 'oil', 'table'].includes(d.kind)).map(d => d.id))) || []; for (const i of p) if (nav.nodes[i].y > 2.4) up.add(i); console.log(`  upstairs: ${up.size * 2} m of the way`); if (m.chapter < 4 && up.size < 20) bad(m, 'hardly any of the way is upstairs'); }
  if (m.finales) {                                                                                       // every way out: walkable, as long as the others, its radio in reach, and only once all the alarms are done
    const len = m.finales.map(f => { const n = nearestNode(nav, (f.box.x0 + f.box.x1) / 2, (f.box.y || 0) + 0.5, (f.box.z0 + f.box.z1) / 2), r = nearestNode(nav, f.radio.x, f.radio.y - 1.1, f.radio.z), cl = new Set(m.dyn.filter(d => ['closet', 'oil', 'table'].includes(d.kind)).map(d => d.id));
      if (!findPath(nav, start.i, n.i, cl)) bad(m, `no way to ${f.sign}`); if (Math.hypot(r.x - f.radio.x, r.z - f.radio.z) > 2.2 || !findPath(nav, start.i, r.i, cl)) bad(m, `the radio at ${f.sign} is out of reach`);
      for (const c of serial) if (findPath(nav, start.i, r.i, new Set([...cl, c.gate]))) bad(m, `${f.sign} can be reached with ${c.gate} shut`); return m.flow[n.i]; });
    if (Math.max(...len) - Math.min(...len) > 4) bad(m, 'progress is not the same at both ways out: ' + len.map(v => v.toFixed(0)));
    for (const c of serial) { const cl = new Set([c.gate]); for (const q of c.sw || []) { const n = nearestNode(nav, q.x, q.y - 1.3, q.z); if (Math.hypot(n.x - q.x, n.z - q.z) > 2.2 || !findPath(nav, start.i, n.i, cl)) bad(m, `a switch of ${c.gate} is out of reach`); } if (c.off) { const n = nearestNode(nav, c.off.x, 0, c.off.z); if (!findPath(nav, start.i, n.i, new Set())) bad(m, 'the siren switch is out of reach'); } }
  }
  // every combination of barricades, and every alarm gate really holds the team up
  let variants = [[]]; for (const pair of m.routes) variants = variants.flatMap(v => [v, ...pair.map(x => [...v, x])]);
  for (const v of variants) {
    const closed = new Set([...v, ...m.dyn.filter(d => ['closet', 'oil', 'table'].includes(d.kind)).map(d => d.id)]);
    const p = findPath(nav, start.i, goal.i, closed);
    if (!p) bad(m, `no route to the goal with ${v.join(',') || 'nothing'} closed`); else console.log(`  route with ${v.join(',') || '-'} closed: ${p.length} nodes`);
    serial.forEach((c, i) => {
      const cl = new Set([...closed, c.gate]), panel = nearestNode(nav, c.x, c.y - 1.3, c.z);
      if (findPath(nav, start.i, goal.i, cl)) bad(m, `the goal is reachable while ${c.gate} is shut`);
      if (!findPath(nav, start.i, panel.i, cl)) bad(m, `the panel of ${c.gate} is not reachable with the gate shut`);
      if (i && m.flow[panel.i] < m.flow[nearestNode(nav, serial[i - 1].x, serial[i - 1].y - 1.3, serial[i - 1].z).i]) bad(m, 'alarm gates out of order');
    });
  }
  if (m.routeLen < (m.finales ? 450 : 520)) bad(m, `the route is only ${m.routeLen.toFixed(0)} m`);
  if (m.closets.length < 3) bad(m, 'too few rescue closets');
  if (m.finale) { const r = nearestNode(nav, m.finale.radio.x, m.finale.radio.y - 1.3, m.finale.radio.z); if (!findPath(nav, start.i, r.i)) bad(m, 'the finale radio is unreachable'); }
  // standing still on any spot of the way never throws anybody anywhere
  for (const n of nav.nodes) if (!n.perch && m.flow[n.i] < Infinity && !m.dyn.some(d => hitBox([d.box], n.x, n.y + 0.02, n.z, P.r, P.h))) { const q = { x: n.x, y: n.y, z: n.z, vx: 0, vy: 0, vz: 0, grounded: true }; for (let k = 0; k < 6; k++) stepBody(m.boxes.filter(b => Math.abs((b.x0 + b.x1) / 2 - n.x) < (b.x1 - b.x0) / 2 + 3 && Math.abs((b.z0 + b.z1) / 2 - n.z) < (b.z1 - b.z0) / 2 + 3), q, { f: 0, r: 0, yaw: 0 }, 1 / 30); if (Math.hypot(q.x - n.x, q.z - n.z) > 0.6 || Math.abs(q.y - n.y) > 0.6) bad(m, `standing at ${n.x.toFixed(1)},${n.y.toFixed(1)},${n.z.toFixed(1)} ends at ${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}`); }
  // every pickup: some reachable ground node within use range
  const reachable = new Set(); { const q = [start.i]; reachable.add(start.i); while (q.length) { const i = q.pop(); for (const j of nav.nodes[i].links) if (!reachable.has(j)) { reachable.add(j); q.push(j); } } }
  for (const pk of m.pickups) {
    const near = nav.nodes.some(n => reachable.has(n.i) && Math.hypot(n.x - pk.x, n.z - pk.z) < 1.8 && Math.abs(n.y - pk.y) < 1.5);
    if (!near) bad(m, `pickup ${pk.id} (${pk.kinds ? pk.kinds.join('/') : pk.kind}) at ${pk.x.toFixed(1)},${pk.z.toFixed(1)} is out of reach`);
  }
  for (const c of m.closets) { const n = nearestNode(nav, c.out.x, c.y || 0, c.out.z); if (!n || !reachable.has(n.i)) bad(m, `closet ${c.door} opens onto an unreachable spot`); if (hitBox(m.boxes, c.x, (c.y || 0) + 0.02, c.z, P.r, P.h)) bad(m, `closet ${c.door} interior is blocked`); }
  console.log(`  ${m.pickups.length} item spots, ${m.closets.length} closet(s), ${m.dyn.length} dynamic pieces${m.crescendos.length ? ', ' + m.crescendos.length + ' alarm gate(s)' : ''}${m.finale ? ', finale' : ''}`);
}
console.log(problems ? `\n${problems} problem(s)` : '\nAll chapters OK');
process.exit(problems ? 1 : 0);
