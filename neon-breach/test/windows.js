// Nothing may run across a window: builds every campaign map's mesh and looks at what stands in front of each window, door and shop front.
import { buildMapMesh, NAILED } from '../client/mapmesh.js';
import { getMap } from '../shared/maps.js';
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
for (const id of ['blackout', 'underpass', 'harbor', 'harrow']) {
  const map = getMap(id); let W, S; const t0 = Date.now(); buildMapMesh(map, (w, s) => { W = w; S = s; }); const ms = Date.now() - t0;
  const cell = new Map(), key = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4); for (const q of [...S, ...map.boxes.filter(b => b.vis !== false && !b.dyn).map(b => [[(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2], [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0], 'box', b.mat])]) { const [c, s] = q; for (let i = Math.floor((c[0] - s[0] / 2) / 4); i <= Math.floor((c[0] + s[0] / 2) / 4); i++) for (let j = Math.floor((c[2] - s[2] / 2) / 4); j <= Math.floor((c[2] + s[2] / 2) / 4); j++) { const k = i * 4096 + j; (cell.get(k) || cell.set(k, []).get(k)).push(q); } }
  let bad = 0; const by = {};
  for (const o of W) {
    const i = o.ax ? 0 : 2, j = 2 - i, near = new Set(); for (let a = o.a0; a < o.a1 + 2; a += 2) { const p = []; p[i] = o.p; p[j] = Math.min(a, o.a1); for (const q of cell.get(key(p[0], p[2])) || []) near.add(q); }
    const hit = [...near].filter(([c, s, k]) => { if ((k === 'clutter' || k === 'car') && c[1] + s[1] / 2 < 0.9) return false;        // rubbish or a bumper at the foot of a door
      const f = (c[i] - o.p) * o.s, near = f - s[i] / 2, far = f + s[i] / 2; return far > 0.02 && near < 0.3 && c[j] - s[j] / 2 < o.a1 - 0.25 && c[j] + s[j] / 2 > o.a0 + 0.25 && c[1] - s[1] / 2 < o.y1 - 0.2 && c[1] + s[1] / 2 > o.y0 + 0.2; });
    if (hit.length) { bad++; for (const h of new Set(hit.map(h => h[2] + '/' + h[3]))) by[h] = (by[h] || 0) + 1; if (process.env.V && bad < 6) console.log('    ', o.id, JSON.stringify(hit.slice(0, 2))); }
  }
  const ways = NAILED.k.filter(n => n > 0).length, all = NAILED.k.reduce((p, q) => p + q, 0); ok(ways >= 5, `${id}: ${all} openings boarded up in ${ways} different ways (${NAILED.k.join(' ')})`);
  ok(W.length > 30, `${id}: ${W.length} windows, doors and shop fronts (${ms} ms)`); ok(bad === 0, `${id}: nothing crosses a window (${bad} blocked${bad ? ': ' + JSON.stringify(by) : ''})`);
}
console.log(fails ? `\n${fails} FAILED` : '\nWindow tests OK'); process.exit(fails ? 1 : 0);
