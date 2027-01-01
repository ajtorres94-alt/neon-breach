// Nothing may run across a window: builds every campaign map's mesh and looks at what stands in front of each window, door and shop front.
import { buildMapMesh, NAILED, AWNING } from '../client/mapmesh.js';
import { register } from 'node:module';
import { getMap } from '../shared/maps.js';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { return s.startsWith('/shared/') ? n(new URL('../' + s.slice(1), ${JSON.stringify(import.meta.url)}).href, c) : n(s, c); }`));
const { buildLights } = await import('../client/lights.js');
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
  // no pole, pillar, bracket or sign may come through a canopy over a shop
  const L = buildLights(map).list, through = [], posts = [...L.filter(l => l.m && l.m.k !== 'span').map(l => l.m.k === 'pole' ? [[l.x, (l.y + l.m.y) / 2, l.z], [0.14, l.y - l.m.y, 0.14], 'light pole'] : l.m.k === 'cord' ? [[l.x, (l.y + l.m.y) / 2, l.z], [0.2, l.m.y - l.y + 0.3, 0.2], 'hanging lamp'] : [[l.x + l.m.x * 0.17, l.y, l.z + l.m.z * 0.17], [0.34, 0.5, 0.34], 'wall lamp']), ...map.decor.filter(d => d.k === 'lamp').map(d => [[d.x, (d.y || 0) + (d.h || 5) / 2, d.z], [0.2, d.h || 5, 0.2], 'lamp post'])];
  for (const w of AWNING.at) { const i = w.ax ? 0 : 2, j = 2 - i, lo = w.ax ? w.z0 : w.x0, hi = w.ax ? w.z1 : w.x1, c = [(w.x0 + w.x1) / 2, 0, (w.z0 + w.z1) / 2], Q = new Set(posts); for (let a = lo; a < hi + 2; a += 2) { const q = [...c]; q[j] = Math.min(a, hi); for (const e of cell.get(key(q[0], q[2])) || []) Q.add(e); }
    for (const [e, z, k, m] of Q) { const f = (e[i] - w.p) * w.s, a = Math.max(0.06, f - z[i] / 2), b = Math.min(1.0, f + z[i] / 2); if (b <= a || e[j] + z[j] / 2 < lo + 0.02 || e[j] - z[j] / 2 > hi - 0.02) continue; const top = w.yt - a * 0.577 + 0.01, low = w.yt - b * 0.577 - 0.04; if (e[1] - z[1] / 2 < top && e[1] + z[1] / 2 > low) through.push([k || 'trim', m || '', e.map(v => +v.toFixed(2)), z.map(v => +v.toFixed(2))]); } }
  const meet = AWNING.at.filter((a, i) => AWNING.at.some((b, j) => j > i && a.x0 < b.x1 - 0.02 && a.x1 > b.x0 + 0.02 && a.z0 < b.z1 - 0.02 && a.z1 > b.z0 + 0.02 && a.y0 < b.y1 && a.y1 > b.y0)).length; ok(!meet, `${id}: no two of them cut into each other (${meet})`);
  ok(AWNING.at.length > (id === 'blackout' ? 20 : 0), `${id}: ${AWNING.at.length} canopies, all at ${Math.round(AWNING.angle * 180 / Math.PI)} degrees (${AWNING.at.filter(w => w.cut).length} made narrower for a pillar, ${AWNING.off} left off, ${AWNING.moved} street lamps moved out of the way)`); ok(!through.length, `${id}: nothing comes through one of them${through.length ? ' - ' + through.length + ': ' + JSON.stringify(through.slice(0, 6)) : ''}`);
  const ways = NAILED.k.filter(n => n > 0).length, all = NAILED.k.reduce((p, q) => p + q, 0); ok(ways >= 5, `${id}: ${all} openings boarded up in ${ways} different ways (${NAILED.k.join(' ')})`);
  ok(W.length > 30, `${id}: ${W.length} windows, doors and shop fronts (${ms} ms)`); ok(bad === 0, `${id}: nothing crosses a window (${bad} blocked${bad ? ': ' + JSON.stringify(by) : ''})`);
}
console.log(fails ? `\n${fails} FAILED` : '\nWindow tests OK'); process.exit(fails ? 1 : 0);
