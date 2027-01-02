// The cars a Brute can send flying: a few per chapter, out in the open. Everything else about a parked car stays as shared/campaign.js puts it.
import { hitBox } from './physics.js';
import { CARALARM } from './outbreak.js';
/** What a parked car is made of for everyone who walks or shoots into it. */
export function carBoxes(x, y, z, alongZ, paint = 'rust') {
  const w = alongZ ? 1.9 : 4.2, d = alongZ ? 4.2 : 1.9, a = alongZ ? 0.85 : 1.1, b = alongZ ? 1.1 : 0.85;
  return [{ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: y + 0.15, y1: y + 1.05, mat: paint, vis: false }, { x0: x - a, x1: x + a, z0: z - b, z1: z + b, y0: y + 1.05, y1: y + 1.65, mat: 'dark', vis: false }];
}
const same = (a, b) => ['x0', 'x1', 'y0', 'y1', 'z0', 'z1'].every(k => Math.abs(a[k] - b[k]) < 0.02);
/** Chosen once per map: [{ x, y, z, alongZ, boxes, deco }]. The decor piece is marked `loose`, so the baked map leaves it out (client/cars.js draws it). */
export function looseCars(map, most = 16) {
  const out = [], away = [...(map.safe || []), ...(map.closets || []).map(c => c.out || c), ...(map.benches || [])];
  for (const d of map.decor) {
    if (d.k !== 'car' || out.length >= most) continue; const y = d.y || 0, along = d.alongZ !== false, want = carBoxes(d.x, y, d.z, along), boxes = want.map(w => map.boxes.find(b => same(b, w))); if (boxes.some(b => !b)) continue;
    if (out.some(c => Math.hypot(c.x - d.x, c.z - d.z) < 11) || away.some(s => s.x != null && Math.hypot(s.x - d.x, s.z - d.z) < 5) || map.pickups.some(p => Math.abs(p.x - d.x) < 2.4 && Math.abs(p.z - d.z) < 2.4)) continue;
    const rest = map.boxes.filter(b => !boxes.includes(b) && Math.abs((b.x0 + b.x1) / 2 - d.x) < 12 + (b.x1 - b.x0) / 2 && Math.abs((b.z0 + b.z1) / 2 - d.z) < 12 + (b.z1 - b.z0) / 2); let open = 0;
    for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let ok = true; for (let s = 2.5; s < 8 && ok; s += 0.7) ok = !hitBox(rest, d.x + ux * s, y + 0.35, d.z + uz * s, 0.9, 0.9); if (ok) open++; } if (open < 2) continue;
    d.loose = true; out.push({ i: out.length, x: d.x, y, z: d.z, alongZ: along, boxes, deco: d });
  }
  // some still have their alarm on: every third one, never on the doorstep of a safe room
  let k = 0, n = 0; for (const c of out) { if ((map.safe || []).some(s => s.x != null && Math.hypot(s.x - c.x, s.z - c.z) < CARALARM.clear)) continue; if (k++ % CARALARM.every === 1 && n < CARALARM.most) { c.alarm = true; n++; } }
  return out;
}
