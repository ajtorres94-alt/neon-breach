// How a fire spreads. A petrol bomb is not a circle. The bottle breaks and its fuel flies on as burning drops, which bounce, splatter on walls, slide and leave
// a trail of puddles; every puddle is a cell with fuel and heat of its own, and a burning cell heats its neighbours until they catch too. Wood, crates, hedges
// and dry ground burn by themselves, and fire climbs them; bare concrete burns only as long as the petrol on it lasts; water puts it out. The wind leans on all of it.
// The server works this out once, uses it for the damage and sends it to everyone: the flames you see are the flames that burn.
import { floorAt, raycast } from './physics.js';

export const CELL = 0.72;
/** The wind over the whole city, as a direction and a strength 0-1. Fires creep with it and flames lean with it. */
export const WIND = { x: 0.83, z: 0.55, k: 0.55 };
/** How readily things burn: heat to catch fire, and seconds of their own fuel. Everything else burns only while there is petrol on it. */
export const BURNS = { wood: { at: 0.8, fuel: 1 }, crate: { at: 0.75, fuel: 1 }, hedge: { at: 0.5, fuel: 0.8 }, dirt: { at: 1.5, fuel: 0.55 } };
const STEP = 0.25, G = 14, key = (i, j) => i * 4096 + j, r2 = (v) => Math.round(v * 100) / 100, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rng = (s) => () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; let h = Math.imul(s ^ (s >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** What a box is made of, as far as fire cares. (The crates nobody sees are the iron barrels people light fires in.) */
const burns = (b) => b && !(b.mat === 'crate' && b.vis === false) ? BURNS[b.mat] || null : null;

/**
 * o: { r: size as the radius of a free circle, burn: seconds, dir: [x, z] the way it was moving, seed, y1: height it broke at, n: [x, z] the wall it broke on, wind }
 * Returns patches [x, y, z, lit, out, edge]: where, when it catches and when it dies (seconds from the start), and how near the rim it lies (0 the middle, 1 the rim).
 * Two numbers more, [..., nx, nz], and it is fire on a wall (the way the wall faces; 0, 0 on top of something). `.drops`, for show: the drops as [vx, vy, vz, seconds in the air].
 */
export function burnPlan(all, x, y, z, o) {
  const { r, burn, dir = [0, 0], seed = 1, y1 = y + 0.2, n: hitN = null, wind = WIND } = o, rnd = rng(seed | 0), reach = r * 2, boxes = all.filter(b => b.x1 > x - reach - 1 && b.x0 < x + reach + 1 && b.z1 > z - reach - 1 && b.z0 < z + reach + 1);
  const want = Math.max(5, Math.round(Math.PI * r * r / (CELL * CELL) * 0.92)), cells = new Map(), walls = [], drops = [], dl = Math.hypot(...dir), fwd = dl ? [dir[0] / dl, dir[1] / dl] : [0, 0], hard = Math.min(1, dl / 8);
  const under = (px, pz, top) => { let h = -Infinity, box = null; for (const b of boxes) if (px >= b.x0 && px <= b.x1 && pz >= b.z0 && pz <= b.z1 && b.y1 <= top + 1e-4 && b.y1 > h) { h = b.y1; box = b; } return { y: Math.max(0, h), m: burns(box), water: h < -0.5 && h > -30 }; };
  /** Petrol on the ground: a new puddle, or more in an old one. */
  const pour = (px, py, pz, fuel, t) => {
    const i = Math.round((px - x) / CELL), j = Math.round((pz - z) / CELL), k = key(i, j), c = cells.get(k); if (c) { c.fuel = Math.min(1.25, c.fuel + fuel); c.lit = Math.min(c.lit, t); return; }
    const u = under(px, pz, py + 0.1); if (u.water) return; cells.set(k, { i, j, x: px, y: u.y, z: pz, fuel, m: u.m, lit: t, heat: 9, gen: 0 });
  };
  const splat = (h, px, py, pz, fuel, t) => { if (Math.abs(h.n[1]) > 0.5) return; const m = burns(h.box); walls.push({ x: px, y: py, z: pz, n: h.n, lit: t, out: t + (m ? burn * (0.7 + 0.3 * rnd()) : 1.6 + 2.4 * fuel + rnd()), m, box: h.box }); };

  // ---- the splash: most of it in a pool where the bottle broke, the rest as drops with a life of their own
  pour(x, y, z, 1.25, 0); for (let i = 0; i < 5; i++) { const a = rnd() * 6.283, q = CELL * (0.7 + 0.5 * rnd()), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; if (!raycast(boxes, [x, y + 0.3, z], [Math.cos(a), 0, Math.sin(a)], q + 0.1)) pour(px, y, pz, 0.8, 0.03 + rnd() * 0.12); }
  if (hitN && y1 > y + 0.5) for (let h = y1; h > y + 0.3; h -= 0.5) splat({ n: [hitN[0], 0, hitN[1]], box: boxes.find(b => x - hitN[0] * 0.25 > b.x0 && x - hitN[0] * 0.25 < b.x1 && z - hitN[1] * 0.25 > b.z0 && z - hitN[1] * 0.25 < b.z1 && h > b.y0 && h < b.y1) }, x, h, z, 0.9, (y1 - h) * 0.22);      // it runs down the wall it broke on
  const N = clamp(Math.round(r * 5), 10, 20);
  for (let n = 0; n < N; n++) {
    const a = (n + rnd() * 0.8) / N * 6.283, out = (1.5 + 3.8 * rnd() * rnd()) * r / 3.4, carry = Math.min(9, dl) * (0.12 + 0.5 * rnd()) * r / 3.4; let px = x, py = Math.max(y + 0.22, y1), pz = z, fuel = 0.55 + 0.5 * rnd();
    let vx = Math.cos(a) * out + fwd[0] * carry, vy = 1 + 2 * rnd(), vz = Math.sin(a) * out + fwd[1] * carry; if (hitN) { const into = vx * hitN[0] + vz * hitN[1]; if (into < 0) { vx -= into * 1.35 * hitN[0]; vz -= into * 1.35 * hitN[1]; } px += hitN[0] * 0.12; pz += hitN[1] * 0.12; }
    const drop = [r2(vx), r2(vy), r2(vz), 0]; let t = 0, ground = false, run = 0, lost = false; const dt = 1 / 30;
    while (t < 1.5 && !lost) {
      t += dt; if (!ground) vy -= G * dt; const sp = Math.hypot(vx, vy, vz); if (sp < 0.35 && ground) break;
      const h = raycast(boxes, [px, py + 0.04, pz], [vx / sp, vy / sp, vz / sp], sp * dt + 0.08);
      if (h && Math.abs(h.n[1]) < 0.5) { if (!drop[3]) drop[3] = r2(t); if (!ground || rnd() < 0.5) splat(h, px, py + 0.04, pz, fuel, t); const d = vx * h.n[0] + vz * h.n[2]; vx = (vx - 1.25 * d * h.n[0]) * 0.55; vz = (vz - 1.25 * d * h.n[2]) * 0.55; fuel *= 0.8; continue; }       // splattered on a wall, and back off it
      px += vx * dt; pz += vz * dt; const f = under(px, pz, py + 0.12); py += vy * dt;
      if (py > f.y + 0.03 && !(ground && py - f.y < 0.06)) { ground = false; continue; }                                            // in the air, or over the edge of a step
      if (!drop[3]) drop[3] = r2(t); if (f.water) { lost = true; break; } const fell = -vy; py = f.y; if (!ground) { pour(px, py, pz, fuel * 0.6, t); fuel *= 0.75; run = 0; } if (fell > 3.2) { vy = fell * 0.24; ground = false; vx *= 0.75; vz *= 0.75; continue; }
      ground = true; vy = 0; const s = Math.hypot(vx, vz), k = Math.max(0, 1 - 4.2 * dt / Math.max(0.6, s)); vx *= k; vz *= k; run += s * dt; if (run > CELL * 0.6) { run = 0; pour(px, py, pz, fuel * 0.45, t); fuel *= 0.82; }      // sliding, and leaving a streak
    }
    if (!drop[3]) drop[3] = r2(t); drops.push(drop); if (!lost && ground) pour(px, py, pz, fuel * 0.5, t);
  }

  // ---- the creep: four times a second every burning cell heats the ones next to it
  const near = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], shut = new Map(), cold = new Map(); let wet = cells.size, own = 0; const wl = Math.hypot(wind.x, wind.z) || 1;
  for (let t = STEP; t < burn * 0.42; t += STEP) for (const c of [...cells.values()]) {
    if (c.lit > t) continue;
    for (const [a, e] of near) {
      const i = c.i + a, j = c.j + e, k = key(i, j); if (cells.has(k)) continue; const len = Math.hypot(a, e), nx = x + i * CELL, nz = z + j * CELL; if (Math.hypot(nx - x, nz - z) > reach) continue;
      const ek = k * 16 + near.findIndex(q => q[0] === a && q[1] === e); let g = shut.get(ek);
      if (g === undefined) {                                                                                              // can it get there: round corners but not through walls, down steps but not up onto a table
        const dx = nx - c.x, dz = nz - c.z, d = Math.hypot(dx, dz) || 1, u = under(nx, nz, c.y + 0.42), fall = c.y - u.y; g = raycast(boxes, [c.x, c.y + 0.5, c.z], [dx / d, 0, dz / d], d + 0.12) || fall < -0.4 || fall > 2.6 || u.water ? null : { ...u, fall }; shut.set(ek, g);
      }
      if (!g) continue; const fuel = Math.min(0.9, c.fuel * (0.74 + 0.18 * rnd())), petrol = wet < want && fuel > 0.16, dry = g.m && own < want * 0.6; if (!petrol && !dry) continue;
      let q = cold.get(k); if (!q) cold.set(k, q = { heat: 0, at: (petrol ? 1 : g.m.at * 1.6) * (0.55 + 0.9 * rnd()) }); const along = (a * wind.x + e * wind.z) / len / wl * wind.k;
      q.heat += STEP * (0.35 + rnd()) * (petrol ? 0.46 : 0.5) * (0.5 + 0.5 * Math.min(1, c.fuel)) * (1 + 0.8 * along) * (g.fall > 0.08 ? 1.7 : g.fall < -0.08 ? 0.6 : 1) / len; if (q.heat < q.at) continue;
      if (petrol) wet++; else own++; cells.set(k, { i, j, x: nx + (rnd() - 0.5) * 0.34, y: g.y, z: nz + (rnd() - 0.5) * 0.34, fuel: petrol ? fuel : g.m.fuel * 0.7, m: g.m, lit: t + rnd() * STEP, heat: 1, gen: c.gen + 1 });
    }
  }

  // ---- up anything that burns, faster than it ran along the ground
  const climbed = new Set();
  const climb = (b, px, py, pz, n, t) => { const ck = Math.round(px / 0.6) + ',' + Math.round(pz / 0.6) + ',' + n; if (climbed.has(ck) || climbed.size > 16) return; climbed.add(ck); let s = t, h = py + 0.35; for (; h < Math.min(b.y1 - 0.15, py + 3.1); h += 0.55) { s += 0.2 + 0.3 * rnd(); walls.push({ x: px + n[2] * (rnd() - 0.5) * 0.3, y: h, z: pz + n[0] * (rnd() - 0.5) * 0.3, n, lit: s, out: Math.min(burn, s + burn * (0.45 + 0.35 * rnd())) }); } if (b.y1 < py + 1.6) walls.push({ x: px - n[0] * 0.3, y: b.y1, z: pz - n[2] * 0.3, n: [0, 1, 0], lit: s + 0.3, out: Math.min(burn, s + burn * (0.5 + 0.3 * rnd())) }); };
  for (const w of walls.slice()) if (w.m) climb(w.box, w.x, w.y, w.z, w.n, w.lit);
  for (const c of cells.values()) for (const [a, e] of near.slice(0, 4)) { const h = raycast(boxes, [c.x, c.y + 0.3, c.z], [a, 0, e], CELL * 0.85), m = h && burns(h.box); if (m) climb(h.box, c.x + a * h.t, c.y, c.z + e * h.t, h.n, c.lit + m.at * (0.4 + rnd() * 0.8)); }

  // ---- burning out: the thin rim first, so that it shrinks back to where the petrol lay deep
  const list = [...cells.values()], far = Math.max(...list.map(c => Math.hypot(c.x - x, c.z - z)), 0.1);
  const plan = list.map((c, n) => { const q = Math.hypot(c.x - x, c.z - z) / far, life = n ? burn * clamp(0.5 + 0.42 * Math.min(1, c.fuel) * (1 - 0.45 * q) + (c.m ? 0.18 : 0) + 0.16 * (rnd() - 0.3), 0.5, 1) : burn, lit = Math.min(c.lit, burn * 0.45); return [r2(c.x), r2(c.y), r2(c.z), r2(lit), r2(Math.min(burn, Math.max(lit + 1.6, life))), r2(q)]; });
  for (const w of walls.slice(0, 70)) plan.push([r2(w.x), r2(w.y), r2(w.z), r2(w.lit), r2(Math.min(burn, w.out)), 0.6, w.n[0], w.n[2]]);
  plan.drops = drops; return plan;
}
/** Fast lookup for the server: is this spot alight `age` seconds in? (Fire on walls is only for show: what is at the foot of them is what burns you.) `soon`: or about to be, within so many seconds. */
export function burnMap(x, z, plan) {
  const m = new Map(); for (const c of plan) { if (c.length > 6) continue; const k = key(Math.round((c[0] - x) / CELL), Math.round((c[2] - z) / CELL)); const l = m.get(k); if (l) l.push(c); else m.set(k, [c]); }
  return (px, py, pz, age, pad = 0, soon = 0) => {
    const i = Math.round((px - x) / CELL), j = Math.round((pz - z) / CELL), w = pad > 0.25 ? 2 : 1;
    for (let a = -w; a <= w; a++) for (let e = -w; e <= w; e++) { const l = m.get(key(i + a, j + e)); if (l) for (const c of l) if (age + soon >= c[3] && age < c[4] && Math.abs(py - c[1]) < 1.5 && Math.hypot(px - c[0], pz - c[2]) < CELL * 0.72 + pad) return true; }
    return false;
  };
}
