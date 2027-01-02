// The cars a Brute can hit (shared/loose.js): drawn one by one, where the server says they are. Where they stand is solid for the player too, so the boxes in the map move with them.
import { carBoxes } from '/shared/loose.js';
import { drawLooseCar, carYaw } from './mapmesh.js';
let forMap = null, now = new Map(), rings = new Map();                       // car index -> { x, y, z, yaw, st, boxes }
export function resetCars() { if (forMap) for (const [i, c] of now) place(forMap, i, c, null); now = new Map(); rings = new Map(); forMap = null; }
function place(map, i, c, want) { const was = c.boxes || map.loose[i].boxes; for (const b of was) { const k = map.boxes.indexOf(b); if (k >= 0) map.boxes.splice(k, 1); } c.boxes = want || map.loose[i].boxes; if (want !== false) map.boxes.push(...c.boxes); else c.boxes = []; }
/** What the snapshot says about the cars that have moved: [index, x, y, z, turned, 0 at rest / 1 flying / 2 in pieces, lengthwise]. */
export function syncCars(map, list) {
  if (!map || !map.loose) return; if (forMap !== map) { resetCars(); forMap = map; } const seen = new Set();
  for (const [i, x, y, z, yaw, st, al] of list || []) {
    const L = map.loose[i]; if (!L) continue; seen.add(i); let c = now.get(i); if (!c) now.set(i, c = { rx: L.x, ry: L.y, rz: L.z, ra: 0, st: -1, boxes: null }); Object.assign(c, { x, y, z, yaw });
    const key = st + '|' + x + '|' + z; if (c.key === key) continue; if (st !== 1 || c.st !== 1) place(map, i, c, st === 0 ? carBoxes(x, y, z, !!al) : false); c.key = key; c.st = st;
  }
  for (const [i, c] of now) if (!seen.has(i)) { place(map, i, c, null); now.delete(i); }
}
/** Alarms: [index, 1 howling / 2 done]. */
export function syncAlarms(list) { rings = new Map(list || []); }
/** How brightly a car's lamps burn at this moment. Armed: two soft blinks every couple of seconds. Howling: all of them, as fast as the horn. */
export function blink(L, t) {
  if (!L.alarm) return 0; const s = rings.get(L.i); if (s === 2) return 0; if (s === 1) return (t * 1.9 + L.i * 0.3) % 1 < 0.52 ? 1 : 0.02;
  const u = (t + L.i * 0.77) % 2.3, one = (a) => Math.max(0, 1 - Math.abs(u - a) / 0.13); return 0.42 * Math.max(one(0.2), one(0.55));
}
const at = (L) => { const c = now.get(L.i); return c ? c.st === 2 ? null : { x: c.rx, y: c.ry, z: c.rz, ra: c.ra } : { x: L.x, y: L.y, z: L.z, ra: 0 }; };
/** The alarm cars near you: what they light up, and whether they are making a noise. */
export function alarmCars(map, cam, t) {
  const out = []; for (const L of map && map.loose || []) { const k = blink(L, t), p = L.alarm && at(L); if (!p || rings.get(L.i) === 2) continue; const d = Math.hypot(p.x - cam.x, p.z - cam.z), yaw = carYaw(L.deco, p.ra); out.push({ L, p, k, d, on: rings.get(L.i) === 1, f: [Math.sin(yaw), Math.cos(yaw)] }); } return out.sort((a, b) => a.d - b.d);
}
export function carLights(map, cam, t, room) {
  const out = []; for (const q of alarmCars(map, cam, t)) { if (out.length >= room || q.d > 32) break; if (q.k < 0.05) continue; out.push({ x: q.p.x + q.f[0] * 2.35, y: q.p.y + 0.72, z: q.p.z + q.f[1] * 2.35, r: q.on ? 17 : 7, c: [1.5 * q.k, 1.32 * q.k, 0.95 * q.k], dir: [q.f[0] * 0.98, -0.12, q.f[1] * 0.98], cone: 0.55 }); } return out;
}
/** The lamps themselves, over the glass of the model. */
function lamps(R, L, p, k, cam) {
  const yaw = carYaw(L.deco, p.ra), s = Math.sin(yaw), c = Math.cos(yaw), w = (x, y, z) => [p.x + c * x + s * z, p.y + y, p.z - s * x + c * z], big = Math.min(2.2, 1 + Math.hypot(p.x - cam.x, p.z - cam.z) / 22);
  for (const sd of [-1, 1]) { const a = w(sd * 0.66, 0.72, 2.40), b = w(sd * 0.68, 0.78, -2.36); R.haze(a[0], a[1], a[2], 0.13 * big, [1.0, 0.93, 0.72], 0.95 * k); R.haze(a[0], a[1], a[2], 0.55 * big, [1.0, 0.85, 0.55], 0.34 * k); R.haze(b[0], b[1], b[2], 0.10 * big, [1.0, 0.10, 0.03], 0.8 * k); R.haze(b[0], b[1], b[2], 0.38 * big, [1.0, 0.08, 0.02], 0.26 * k); }
}
export function drawCars(R, map, cam, dt, t = 0) {
  if (!map || !map.loose) return; const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), k = 1 - Math.exp(-dt * 16);
  for (const L of map.loose) {
    const c = now.get(L.i); if (c) { if (c.st === 2) continue; c.rx += (c.x - c.rx) * k; c.ry += (c.y - c.ry) * k; c.rz += (c.z - c.rz) * k; c.ra += (c.yaw - c.ra) * k; }
    const x = c ? c.rx : L.x, y = c ? c.ry : L.y, z = c ? c.rz : L.z, dx = x - cam.x, dz = z - cam.z, d = Math.hypot(dx, dz); if (d > 62 || d > 6 && (dx * fx + dz * fz) / d < 0.15 || Math.abs(y - cam.y) > 14) continue;
    drawLooseCar(R, L.deco, [x, y, z], c ? c.ra : 0, c && c.st === 1 ? 0.12 : 0); if (L.alarm) { const k = blink(L, t); if (k > 0.02) lamps(R, L, { x, y, z, ra: c ? c.ra : 0 }, k, cam); } R.blob(x, y + 0.01, z, 1.9, 0.5); R.blob(x, y + 0.012, z, 1.3, 0.45);
  }
}
