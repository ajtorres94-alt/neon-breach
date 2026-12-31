// How a fire spreads. A petrol bomb is not a circle: the fuel lands in a splash thrown forward by the flight of the bottle, then runs and creeps from there,
// round corners but not through walls, down steps but not up onto a table. A given amount of fuel covers a given area, so in a narrow place it reaches further.
// The server works out the plan once, uses it for the damage and sends it to everyone: the flames you see are the flames that burn.
import { floorAt, raycast } from './physics.js';

export const CELL = 0.72;
const key = (i, j) => i * 4096 + j;
const rng = (s) => () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; let h = Math.imul(s ^ (s >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/**
 * o: { r: size as the radius of a free circle, burn: seconds, dir: [x, z] the way it was moving, seed }
 * Returns patches [x, y, z, lit, out, edge]: where, when it catches and when it dies (seconds from the start), and how near the rim it lies (0 the middle, 1 the rim).
 */
export function burnPlan(all, x, y, z, o) {
  const { r, burn, dir = [0, 0], seed = 1 } = o, rnd = rng(seed | 0), reach = r * 2, boxes = all.filter(b => b.x1 > x - reach - 1 && b.x0 < x + reach + 1 && b.z1 > z - reach - 1 && b.z0 < z + reach + 1);
  const want = Math.max(5, Math.round(Math.PI * r * r / (CELL * CELL) * 0.92)), done = new Map(), open = [{ i: 0, j: 0, y, t: 0, d: 0 }], dl = Math.hypot(...dir), dx = dl ? dir[0] / dl : 0, dz = dl ? dir[1] / dl : 0, throwK = Math.min(1, dl / 8), out = [];
  while (open.length && out.length < want) {
    let b = 0; for (let i = 1; i < open.length; i++) if (open[i].t < open[b].t) b = i; const c = open.splice(b, 1)[0], k = key(c.i, c.j); if (done.has(k)) continue; done.set(k, 1);
    const cx = x + c.i * CELL, cz = z + c.j * CELL; out.push(c);
    for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) {
      if (!a && !e || done.has(key(c.i + a, c.j + e))) continue; const len = Math.hypot(a, e), nx = cx + a * CELL, nz = cz + e * CELL, d = c.d + len * CELL; if (d > reach) continue;
      const wall = raycast(boxes, [cx, c.y + 0.5, cz], [a / len, 0, e / len], len * CELL + 0.12); if (wall) continue;
      const ny = Math.max(0, floorAt(boxes, nx, nz, c.y + 0.42)), drop = c.y - ny; if (drop < -0.4 || drop > 2.6) continue;
      const along = (a * dx + e * dz) / len * throwK, splash = r * (0.5 + 0.45 * Math.max(0, ((nx - x) * dx + (nz - z) * dz) / (Math.hypot(nx - x, nz - z) || 1) * throwK));       // inside the splash it is alight almost at once
      const pace = (d < splash ? 0.05 : 2.5) * (0.35 + rnd() * 1.5) * (1 - 0.45 * along) * (drop > 0.08 ? 0.5 : drop < -0.08 ? 1.8 : 1);
      open.push({ i: c.i + a, j: c.j + e, y: ny, t: c.t + pace * len * CELL, d });
    }
  }
  const far = Math.max(...out.map(c => c.d), 0.1);
  return out.map((c, n) => {
    const q = c.d / far, life = burn * (n ? 1 - 0.55 * q * q - 0.22 * rnd() : 1), lit = Math.min(c.t, burn * 0.5), r2 = (v) => Math.round(v * 100) / 100;
    return [r2(x + c.i * CELL + (n ? (rnd() - 0.5) * 0.34 : 0)), r2(c.y), r2(z + c.j * CELL + (n ? (rnd() - 0.5) * 0.34 : 0)), r2(lit), r2(Math.max(lit + 1.6, life)), r2(q)];
  });
}
/** Fast lookup for the server: is this spot alight `age` seconds in? */
export function burnMap(x, z, plan) {
  const m = new Map(); for (const c of plan) { const k = key(Math.round((c[0] - x) / CELL), Math.round((c[2] - z) / CELL)); const l = m.get(k); if (l) l.push(c); else m.set(k, [c]); }
  return (px, py, pz, age, pad = 0) => {
    const i = Math.round((px - x) / CELL), j = Math.round((pz - z) / CELL);
    for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) { const l = m.get(key(i + a, j + e)); if (l) for (const c of l) if (age >= c[3] && age < c[4] && Math.abs(py - c[1]) < 1.5 && Math.hypot(px - c[0], pz - c[2]) < CELL * 0.72 + pad) return true; }
    return false;
  };
}
