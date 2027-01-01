// Burning ground and the smoke a dead Tether leaves. The patches of a fire come from the server (shared/fire.js); this file only makes them look alive:
// each catches, climbs, wavers, sinks and goes out by itself, and leaves the ground scorched.
import { burnPlan, WIND } from '/shared/fire.js';
import { ITEMS } from '/shared/outbreak.js';

const FIRES = new Map(), SCORCH = [], SMOKES = new Map(), ALIGHT = new Map(); let boxes = () => [], gore = null;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }, fr = (v) => v - Math.floor(v), h1 = (n) => fr(Math.sin(n * 127.1) * 43758.5453);
export function initBlaze(getBoxes, g) { boxes = getBoxes; gore = g; }
export function clearBlaze() { FIRES.clear(); SCORCH.length = 0; SMOKES.clear(); ALIGHT.clear(); }
/** The server's plan for a fire that has just started. */
export function addBlaze(id, plan, t, drops = null, from = null) { FIRES.set(id, { t0: t, plan: plan.map((c, i) => ({ x: c[0], y: c[1], z: c[2], a: c[3], b: c[4], q: c[5], wall: c.length > 6 && (c[6] || c[7]) ? [c[6], c[7]] : null, s: h1(id % 997 + i * 3.7), mark: false })), drops: drops && from ? { from, list: drops } : null, puff: 0, ember: 0 }); }
/** Somebody who joined while it was burning works out the same plan alone. */
function find(a, t) {
  let f = FIRES.get(a[0]); if (!f) { const left = a[6]; addBlaze(a[0], burnPlan(boxes(), a[2], a[3], a[4], { r: ITEMS.molotov.radius, burn: ITEMS.molotov.burn, seed: a[0] }), t - Math.max(0, ITEMS.molotov.burn - left)); f = FIRES.get(a[0]); } return f;
}
/** How strongly a patch burns: 0 out, 1 full. */
const heat = (c, age) => age < c.a || age >= c.b ? 0 : ease((age - c.a) / (0.45 + c.s * 0.5)) * ease((c.b - age) / (1.3 + c.s));
export function fireLight(a, t) {
  const f = find(a, t), age = t - f.t0; let n = 0, x = 0, y = 0, z = 0; for (const c of f.plan) { const k = heat(c, age); n += k; x += c.x * k; y += c.y * k; z += c.z * k; } if (n < 0.3) return null;
  const k = Math.min(1, 0.25 + n / 34) * (1 + Math.sin(t * 23) * 0.07 + Math.sin(t * 9.1 + 2) * 0.09); return { x: x / n + Math.sin(t * 6.3) * 0.12, y: y / n + 0.85, z: z / n + Math.cos(t * 5.1) * 0.12, r: 6 + Math.sqrt(n) * 0.75, c: [1.9 * k, 0.84 * k, 0.25 * k] };
}
export function drawBlaze(R, areas, t, cam) {
  const live = new Set();
  for (const a of areas) {
    if (a[1] !== 'fire') continue; live.add(a[0]); const f = find(a, t), age = t - f.t0; let any = null, n = 0; const d0 = Math.hypot(a[2] - cam.x, a[4] - cam.z); if (d0 > 60) continue;
    if (f.drops && age < 1.6) f.drops.list.forEach(([vx, vy, vz, T], i) => {                                                    // the burning drops the bottle throws out, each with a tail of fire
      if (age > T + 0.1) return; const u = Math.min(age, T), at = (w) => [f.drops.from[0] + vx * w, f.drops.from[1] + vy * w - 7 * w * w, f.drops.from[2] + vz * w], p = at(u), q = at(Math.max(0, u - 0.05)), r0 = 0.035 + 0.03 * h1(i * 3.3);
      R.tube(q[0], q[1], q[2], p[0], p[1], p[2], r0 * 0.3, r0, [1, 0.62, 0.2], 1); for (let j = 0; j < 3; j++) { const b = at(Math.max(0, u - j * 0.035)); R.flame(b[0], b[1] - 0.06, b[2], 0.30 - j * 0.06, 0.36 - j * 0.07, h1(i + j * 7), 0.95 - j * 0.25, -vx * 0.05, -vz * 0.05); } R.haze(p[0], p[1], p[2], 0.5, [1, 0.42, 0.1], 0.16);
    });
    const gust = WIND.k * (0.75 + 0.25 * Math.sin(t * 0.9) + 0.18 * Math.sin(t * 2.3 + 1)), wx = WIND.x * gust, wz = WIND.z * gust;
    f.plan.forEach((c, i) => {
      const k = heat(c, age); if (age >= c.a && !c.mark) { c.mark = true; SCORCH.push({ x: c.x, y: c.y, z: c.z, t: t - (age - c.a), s: c.s, r: (c.wall ? 0.40 : 0.52) + c.s * 0.3, wall: c.wall }); if (SCORCH.length > 260) SCORCH.shift(); }
      if (k < 0.02) return; n++; if (Math.random() < 1 / n) any = c; if (d0 > 26 && i % 2) return;
      // low at the creeping edge, tall where the fuel lies deep; every tongue leaps and drops in its own time
      const leap = 0.72 + 0.28 * Math.sin(t * (3.1 + c.s * 2.6) + c.s * 40) + 0.22 * Math.sin(t * (7.7 + c.s * 3) + i), tall = (0.50 + (1 - c.q) * 1.15 + (c.s > 0.8 ? 0.45 : 0)) * leap, wide = (0.62 + 0.42 * c.s) * (d0 > 26 ? 1.5 : 1), young = clamp((age - c.a) / 0.9, 0, 1);
      if (c.wall) { const h = (0.95 + 0.5 * c.s) * leap * k; R.flame(c.x + c.wall[0] * 0.10, c.y - 0.22, c.z + c.wall[1] * 0.10, (0.5 + 0.3 * c.s) * (0.45 + 0.55 * k), Math.max(0.16, h), c.s + i * 0.13, Math.min(1, 0.3 + k), c.wall[0] * 0.05, c.wall[1] * 0.05); return; }      // it clings to a wall and stretches up it
      const high = Math.max(0.16, tall * k * (0.5 + 0.5 * young)), flick = 0.8 + 0.4 * Math.sin(t * 5.3 + i * 1.7); R.flame(c.x + Math.sin(t * 2.3 + i) * 0.03, c.y - 0.03, c.z, wide * (0.45 + 0.55 * k), high, c.s + i * 0.13, Math.min(1, 0.35 + k), wx * high * 0.55 * flick, wz * high * 0.55 * flick);
      if (d0 < 15 && (c.q < 0.8 || i % 2)) { const w = c.s * 6.283 + i, h2 = high * (0.42 + 0.22 * Math.sin(t * 6.1 + i * 2.9)); R.flame(c.x + Math.cos(w) * 0.32, c.y - 0.03, c.z + Math.sin(w) * 0.32, wide * 0.72 * k, Math.max(0.12, h2), c.s * 0.7 + i * 0.31, Math.min(1, 0.25 + k * 0.8), wx * h2 * 0.5, wz * h2 * 0.5); }      // smaller licks between, so that it reads as one burning pool
      if (i % 2 === 0 && d0 < 24) R.haze(c.x, c.y + 0.10, c.z, 1.0, [1.0, 0.34, 0.06], 0.13 * k);
    });
    if (any && gore && d0 < 34 && t > f.puff) { f.puff = t + 0.16; const g = 0.035 + Math.random() * 0.03; gore.smoke(any.x + wx * 0.7, any.y + 0.9 + Math.random() * 0.5, any.z + wz * 0.7, t, [g, g * 0.93, g * 0.86]); }
    if (any && t > f.ember) f.ember = t + 0.05;
    for (let i = 0; i < 7 && any && d0 < 18; i++) { const u = fr(t * (0.32 + 0.05 * i) + i * 0.31), c = f.plan[Math.floor(h1(i * 7 + Math.floor(t * (0.32 + 0.05 * i) + i * 0.31)) * f.plan.length)]; if (heat(c, age) < 0.4) continue; const r = 0.008 * (1 - u) + 0.003; R.sphere(c.x + Math.sin(u * 9 + i) * 0.16 + wx * u * u * 2.2, c.y + 0.3 + u * 2.3, c.z + Math.cos(u * 7 + i * 2) * 0.16 + wz * u * u * 2.2, r, r, r, [1, 0.5, 0.12], 1, 1 - u); }
  }
  for (const id of [...FIRES.keys()]) if (!live.has(id) && t - FIRES.get(id).t0 > 0.6) FIRES.delete(id);
  for (let i = SCORCH.length - 1; i >= 0; i--) { const s = SCORCH[i], age = t - s.t; if (age > 40) { SCORCH.splice(i, 1); continue; } if (Math.hypot(s.x - cam.x, s.z - cam.z) > 30) continue; const g = 0.35 + 0.65 * ease(age / 2.5), r = s.r * g, a = s.s * 6.283, c = Math.cos(a) * r, q = Math.sin(a) * r, dark = [0.012, 0.010, 0.009, 0.72 * g * Math.min(1, (40 - age) / 8)]; if (s.wall) { const [nx, nz] = s.wall, o = 0.012 + s.s * 0.006; R.card(6, [s.x + nx * o, s.y, s.z + nz * o], [nz * c, q * 1.25, -nx * c], [-nz * q, c * 1.25, nx * q], dark, s.s); continue; } R.card(6, [s.x, s.y + 0.010 + s.s * 0.006, s.z], [c, 0, q], [-q, 0, c], dark, s.s); }
}
/** Flames on somebody who is on fire. b: { id, x, y, z, h: height, w: half width } */
export function drawAlight(R, b, t, cam) {
  const d = Math.hypot(b.x - cam.x, b.z - cam.z); if (d > 40) return; const n = d > 20 ? 2 : b.w > 0.6 ? 9 : 5;
  for (let i = 0; i < n; i++) { const s = h1(b.id % 911 + i * 5.3), a = s * 6.283 + i * 2.4, k = 0.75 + 0.25 * Math.sin(t * (8 + s * 6) + i * 2); R.flame(b.x + Math.cos(a) * b.w * 0.7, b.y + b.h * (0.12 + 0.68 * i / n), b.z + Math.sin(a) * b.w * 0.7, (0.42 + 0.3 * s) * (1 + b.w * 0.5), (0.55 + 0.35 * s) * k * (1 + b.w * 0.4), s, 0.85); }
}

// ---------------------------------------------------------------- smoke
const PUFFS = 58;
/** How deep in a cloud a point is, 0-1. */
function depth(a, x, y, z, k) { const r = a[5] * k, q = Math.hypot(x - a[2], z - a[4]) / r, v = (y - a[3]) / 3.6; return clamp((1 - q) * 3.2, 0, 1) * (v < -0.2 ? 0 : clamp((1.05 - v) * 3, 0, 1)); }
function strength(a, t) { let s = SMOKES.get(a[0]); if (!s) SMOKES.set(a[0], s = { t0: t, left: a[6], at: t }); if (a[6] !== s.left) { s.left = a[6]; s.at = t; } const left = Math.max(0, s.left - (t - s.at)); return { grow: 0.35 + 0.65 * (1 - Math.exp(-(t - s.t0) * 3.2)), thick: Math.min(1, (t - s.t0) * 5) * ease(left / 2.2), age: t - s.t0 }; }
/** 0-1: how blind the smoke makes somebody whose eyes are here. */
export function smokeAt(areas, x, y, z, t) { let k = 0; for (const a of areas) if (a[1] === 'smoke') { const s = strength(a, t); k = Math.max(k, depth(a, x, y, z, s.grow) * s.thick); } return k; }
export function drawSmoke(R, areas, t, cam) {
  const live = new Set(), B = R.viewBasis(), veils = R.state.veils = []; let blind = 0;
  for (const a of areas) {
    if (a[1] !== 'smoke') continue; live.add(a[0]); const { grow, thick, age } = strength(a, t), r = a[5] * grow, far = Math.hypot(a[2] - cam.x, a[4] - cam.z); if (far > 60) continue; veils.push({ x: a[2], y: a[3], z: a[4], r, k: thick }); blind = Math.max(blind, depth(a, cam.x, cam.y, cam.z, grow) * thick);
    for (let i = 0; i < PUFFS; i++) {
      const s = h1(a[0] % 877 + i * 1.9), s2 = h1(a[0] % 877 + i * 5.7 + 3), s3 = h1(i * 9.1 + 7), an = i * 2.39996 + age * (0.05 + 0.10 * s) * (i % 2 ? 1 : -1), rr = Math.sqrt((i + 0.5) / PUFFS) * r * 0.86, y = a[3] + 0.35 + (0.2 + 2.5 * s2) * grow * (1 - 0.35 * rr / r) + Math.sin(age * 0.6 + i) * 0.12;
      const p = [a[2] + Math.cos(an) * rr, y, a[4] + Math.sin(an) * rr], near = Math.hypot(p[0] - cam.x, p[1] - cam.y, p[2] - cam.z); if (near < 0.9) continue; const sz = (1.35 + 0.85 * s) * (0.45 + 0.55 * grow), w = s3 * 6.28 + age * (s - 0.5) * 0.5, c = Math.cos(w) * sz, q = Math.sin(w) * sz, g = 0.75 + 0.5 * s3;
      R.card(8, p, B.r.map((v, k) => v * c + B.u[k] * q), B.u.map((v, k) => v * c - B.r[k] * q), [0.120 * g, 0.114 * g, 0.096 * g, 0.90 * thick * clamp((near - 0.9) * 1.4, 0, 1)], s);
    }
  }
  for (const id of [...SMOKES.keys()]) if (!live.has(id)) SMOKES.delete(id);
  // inside: it is right in front of your eyes, three slow layers deep
  if (blind > 0.02) for (let i = 0; i < 3; i++) { const d = 0.75 - i * 0.16, w = t * (0.11 + 0.05 * i) * (i % 2 ? 1 : -1) + i * 2.1, sz = 2.3, c = Math.cos(w) * sz, q = Math.sin(w) * sz, ox = Math.sin(t * 0.31 + i * 2) * 0.22, oy = Math.cos(t * 0.27 + i) * 0.16, g = 0.8 + i * 0.14; R.card(8, [0, 1, 2].map(k => [cam.x, cam.y, cam.z][k] + B.f[k] * d + B.r[k] * ox + B.u[k] * oy), B.r.map((v, k) => v * c + B.u[k] * q), B.u.map((v, k) => v * c - B.r[k] * q), [0.088 * g, 0.084 * g, 0.071 * g, blind * (i ? 0.72 : 0.86)], 0.13 + i * 0.29 + Math.floor(0)); }
  return blind;
}
