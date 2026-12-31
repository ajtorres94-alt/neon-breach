// Every light on every campaign map has something to hang from: a ceiling, a wall, a cable between two walls, a pole on the ground, a street lamp or a model that glows.
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { return s.startsWith('/shared/') ? n(new URL('../' + s.slice(1), ${JSON.stringify(import.meta.url)}).href, c) : n(s, c); }`));
const { hang } = await import('../client/lights.js'), { getMap } = await import('../shared/maps.js'), { raycast } = await import('../shared/physics.js');
let bad = 0; const no = (m) => { bad++; console.log('✗ ' + m); };
for (const id of ['blackout', 'underpass', 'harbor', 'harrow']) {
  const map = getMap(id), L = map.lights.map(l => ({ ...l })), B = map.boxes.filter(b => !b.clip && b.vis !== false || b.roof), n = {}; hang(L, map);
  const at = (l) => `${id}: ${l.kind} at ${l.x.toFixed(1)},${l.y.toFixed(1)},${l.z.toFixed(1)}`, near = (k, l, r) => map.decor.some(d => d.k === k && Math.hypot(d.x - l.x, d.z - l.z) < r);
  for (const l of L) {
    const k = l.kind === 'bulb' ? l.on || l.m.k : l.kind; n[k] = (n[k] || 0) + 1;
    if (l.kind === 'fire' && !near('barrel', l, 0.2)) no(at(l) + ' burns without a barrel');
    if (l.on === 'post' && !near('lamp', l, 0.95)) no(at(l) + ' has lost its street lamp');
    if (!l.m) continue;
    if (l.m.k === 'wall') { const h = raycast(B, [l.x, l.y, l.z], [l.m.x, 0, l.m.z], 0.5); if (!h) no(at(l) + ' has no wall behind its bracket'); }
    if (l.m.k === 'cord' && !raycast(B, [l.x, l.m.y - 0.1, l.z], [0, 1, 0], 0.3)) no(at(l) + ' hangs from nothing');
    if (l.m.k === 'span') for (const [x, z] of [l.m.a, l.m.b]) { const d = Math.hypot(x - l.x, z - l.z); if (!raycast(B, [l.x, l.m.y, l.z], [(x - l.x) / d, 0, (z - l.z) / d], d + 0.1)) no(at(l) + ': its cable ends in the air'); }
    if (l.m.k === 'pole' && !raycast(B, [l.x, l.m.y + 0.1, l.z], [0, -1, 0], 0.3)) no(at(l) + ': its pole stands on nothing');
  }
  console.log(`${id}: ${L.length} lights, ${Object.entries(n).map(([k, v]) => v + ' ' + k).join(', ')}`);
}
console.log(bad ? bad + ' problem(s)' : 'Lights OK'); process.exit(bad ? 1 : 0);
