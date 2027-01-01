// Oil drums, fire extinguishers and shop tables (server/usables.js), drawn where the server says they still are, plus the lights and smoke
// of the crashed police cars. The models are art/scenes.py's; simple shapes stand in until they have downloaded.
import { drawProp } from './mapmesh.js';
import { raycast } from '/shared/physics.js';
const seenBits = new Map();                              // prop id -> { at, vis }: how long ago we checked whether it is behind a wall
export const flips = new Map();                          // table id -> { t, up }
export function resetUsables() { seenBits.clear(); flips.clear(); }
export const gone = (st) => new Set((st && st.px || '').split(','));
const ease = (k) => k * k * (3 - 2 * k);

function visible(p, B, cam, d, t, y) {
  if (d < 5) return true; let v = seenBits.get(p.id); if (!v) seenBits.set(p.id, v = { at: 0, vis: true });
  if (t > v.at) { v.at = t + 0.2 + d * 0.006; const o = [cam.x, cam.y, cam.z]; v.vis = [y, y + 0.7].some(h => { const q = [p.x - o[0], h - o[1], p.z - o[2]], l = Math.hypot(...q); return !raycast(B, o, q.map(k => k / l), l - 0.75); }); }
  return v.vis;
}
/** Draw what is left of them. */
export function drawUsables(R, map, st, cam, t) {
  const used = gone(st), fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
  for (const p of map.props || []) {
    const dx = p.x - cam.x, dz = p.z - cam.z, d = Math.hypot(dx, dz); if (d > 48 || d > 4 && (dx * fx + dz * fz) / d < 0.2) continue;
    if (p.kind === 'oil') {
      const b = (p.box ||= map.dyn.find(q => q.id === p.id).box); if (!map.boxes.includes(b)) continue; if (!visible(p, map.solid ||= map.boxes.filter(q => !q.dyn), cam, d, t, p.y + 0.45)) continue;
      if (!drawProp(R, 'oil', [p.x, p.y, p.z], (p.x * 7.3 + p.z * 3.1) % 6.28)) { R.tube(p.x, p.y, p.z, p.x, p.y + 0.95, p.z, 0.29, 0.29, [0.5, 0.05, 0.03], 0.4); R.tube(p.x, p.y + 0.6, p.z, p.x, p.y + 0.68, p.z, 0.296, 0.296, [0.7, 0.5, 0.05], 0.2); }
    } else if (p.kind === 'ext') {
      if (used.has(p.id) || d > 34) continue; if (!visible(p, map.solid ||= map.boxes.filter(q => !q.dyn), cam, d, t, 1.15)) continue;
      if (!drawProp(R, 'ext', [p.x, p.y, p.z], p.yaw)) R.tube(p.x + Math.sin(p.yaw) * 0.1, p.y - 0.27, p.z + Math.cos(p.yaw) * 0.1, p.x + Math.sin(p.yaw) * 0.1, p.y + 0.18, p.z + Math.cos(p.yaw) * 0.1, 0.08, 0.07, [0.6, 0.04, 0.03], 0.5);
    } else drawTable(R, map, p, t);
  }
}
function drawTable(R, map, p, t) {
  const h = (p.home ||= map.dyn.find(q => q.id === p.id).box), w = (p.wall ||= map.dyn.find(q => q.id === p.id + 'b').box), up = map.boxes.includes(w); if (!up && !map.boxes.includes(h)) return;
  const f = flips.get(p.id), k = f ? ease(Math.min(1, (t - f.t) / 0.32)) : 1, m = up ? k : 1 - k, yawOf = (b) => b.x1 - b.x0 > b.z1 - b.z0 ? 0 : Math.PI / 2, mid = (b) => [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2], H = mid(h), W = mid(w), mix = (a, b) => a + (b - a) * m;
  // which way it goes over: the legs end up on the side it came from
  const y0 = yawOf(h); let y1 = yawOf(w); const back = [Math.sin(y1), Math.cos(y1)], s = (H[0] - W[0]) * back[0] + (H[1] - W[1]) * back[1] > 0 ? 1 : -1; if (s < 0) y1 += Math.PI; let dy = y1 - y0; if (dy > Math.PI / 2) dy -= Math.PI; if (dy < -Math.PI / 2) dy += Math.PI;
  const yaw = m > 0.5 || up ? y1 - dy * (1 - m) : y0 + dy * m, pitch = -m * 1.5, x = mix(H[0], W[0]), z = mix(H[1], W[1]), sn = Math.sin(yaw), cs = Math.cos(yaw), off = 0.80 * m, lift = h.y0 + 0.52 * m + Math.sin(m * Math.PI) * 0.12;
  if (!drawProp(R, 'table', [x + sn * off, lift, z + cs * off], yaw, pitch, 1)) R.rbox(x, m > 0.5 ? 0.55 : 0.88, z, 3.2, m > 0.5 ? 1.05 : 0.06, m > 0.5 ? 0.06 : 0.9, yaw, 0, [0.36, 0.24, 0.14], 0.01);
  if (!up && !f) drawProp(R, 'goods', [x, h.y0, z], yaw);
}
/** Blue and red, turn about, over the nearest wrecked police cars. */
export function beaconLights(map, cam, t, room) {
  const out = []; for (const b of map.beacons || []) { const d = Math.hypot(b.x - cam.x, b.z - cam.z); if (d < 30 && out.length < room) { const f = flash(b, t); if (f) out.push({ x: b.x, y: b.y + 0.3, z: b.z, r: 13, c: f }); } } return out;
}
const flash = (b, t) => { const q = (t * 1.25 + b.x * 0.13) % 1, on = (q % 0.5) % 0.13 < 0.085 && (q % 0.5) < 0.3; return !on ? null : q < 0.5 ? [1.7, 0.08, 0.06] : [0.10, 0.25, 2.0]; };
export function drawBeacons(R, map, cam, t, smoke) {
  for (const b of map.beacons || []) {
    const d = Math.hypot(b.x - cam.x, b.z - cam.z); if (d > 46) continue; const f = flash(b, t); if (f) R.haze(b.x, b.y - 0.05, b.z, 1.5, f.map(v => Math.min(1, v * 0.6 + 0.05)), 0.5);
    if (smoke && d < 32 && t > (b.puff || 0)) { b.puff = t + 0.22; smoke(b.hood[0] + (Math.random() - 0.5) * 0.7, b.y - 0.75, b.hood[1] + (Math.random() - 0.5) * 0.7, t, [0.11, 0.11, 0.115]); }
  }
}
