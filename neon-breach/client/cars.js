// The cars a Brute can hit (shared/loose.js): drawn one by one, where the server says they are. Where they stand is solid for the player too, so the boxes in the map move with them.
import { carBoxes } from '/shared/loose.js';
import { drawLooseCar } from './mapmesh.js';
let forMap = null, now = new Map();                       // car index -> { x, y, z, yaw, st, boxes }
export function resetCars() { if (forMap) for (const [i, c] of now) place(forMap, i, c, null); now = new Map(); forMap = null; }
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
export function drawCars(R, map, cam, dt) {
  if (!map || !map.loose) return; const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), k = 1 - Math.exp(-dt * 16);
  for (const L of map.loose) {
    const c = now.get(L.i); if (c) { if (c.st === 2) continue; c.rx += (c.x - c.rx) * k; c.ry += (c.y - c.ry) * k; c.rz += (c.z - c.rz) * k; c.ra += (c.yaw - c.ra) * k; }
    const x = c ? c.rx : L.x, y = c ? c.ry : L.y, z = c ? c.rz : L.z, dx = x - cam.x, dz = z - cam.z, d = Math.hypot(dx, dz); if (d > 62 || d > 6 && (dx * fx + dz * fz) / d < 0.15 || Math.abs(y - cam.y) > 14) continue;
    drawLooseCar(R, L.deco, [x, y, z], c ? c.ra : 0, c && c.st === 1 ? 0.12 : 0); R.blob(x, y + 0.01, z, 1.9, 0.5); R.blob(x, y + 0.012, z, 1.3, 0.45);
  }
}
