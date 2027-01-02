// Burning ground and the smoke a dead Tether leaves. The patches of a fire come from the server (shared/fire.js); this file only makes them look alive:
// each catches, climbs, wavers, sinks and goes out by itself, and leaves the ground scorched.
import { burnPlan, WIND } from '/shared/fire.js';
import { ITEMS } from '/shared/outbreak.js';
import { NAMES } from './models.js';

const FIRES = new Map(), SCORCH = [], SMOKES = new Map(), ALIGHT = new Map(); let boxes = () => [], gore = null;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }, fr = (v) => v - Math.floor(v), h1 = (n) => fr(Math.sin(n * 127.1) * 43758.5453);
export function initBlaze(getBoxes, g) { boxes = getBoxes; gore = g; }
export function clearBlaze() { FIRES.clear(); SCORCH.length = 0; PUFF.length = 0; SPARKS.length = 0; ASH.length = 0; SMOKES.clear(); ALIGHT.clear(); }
/** The server's plan for a fire that has just started. */
export function addBlaze(id, plan, t, drops = null, from = null) { FIRES.set(id, { t0: t, plan: plan.map((c, i) => ({ x: c[0], y: c[1], z: c[2], a: c[3], b: c[4], q: c[5], wall: c.length > 6 && (c[6] || c[7]) ? [c[6], c[7]] : null, s: h1(id % 997 + i * 3.7), mark: false })), drops: drops && from ? { from, list: drops } : null, puff: 0, ember: 0 }); }
/** Somebody who joined while it was burning works out the same plan alone. */
function find(a, t) {
  let f = FIRES.get(a[0]); if (!f) { const left = a[6]; addBlaze(a[0], burnPlan(boxes(), a[2], a[3], a[4], { r: ITEMS.molotov.radius, burn: ITEMS.molotov.burn, seed: a[0] }), t - Math.max(0, ITEMS.molotov.burn - left)); f = FIRES.get(a[0]); } return f;
}
/** How strongly a patch burns: 0 out, 1 full. */
const heat = (c, age) => age < c.a || age >= c.b ? 0 : ease((age - c.a) / (0.45 + c.s * 0.5)) * ease((c.b - age) / (1.3 + c.s));
/** One light for the whole fire, low over the middle of it, wavering in strength and place; in the first instants it is the flash of the fireball, gone as fast as it came.
 *  `shadow`: where its shadows are thrown from (that point stays put) and how far the flicker sways them. */
export function fireLight(a, t) {
  const f = find(a, t), age = t - f.t0, flash = f.drops ? 5.5 * Math.exp(-age * 7.5) : 0; let n = 0, x = 0, y = 0, z = 0; for (const c of f.plan) { if (c.wall) continue; const k = heat(c, age); n += k; x += c.x * k; y += c.y * k; z += c.z * k; } if (n < 0.3 && flash < 0.3) return null;
  const at = n > 1 ? [x / n, y / n, z / n] : f.drops ? [f.drops.from[0], f.drops.from[1] - 0.2, f.drops.from[2]] : [a[2], a[3], a[4]]; if (!f.lamp || Math.hypot(at[0] - f.lamp[0], at[2] - f.lamp[2]) > 0.45) f.lamp = [at[0], at[1] + 0.62, at[2]];
  const k = Math.min(1, 0.25 + n / 34) * (1 + Math.sin(t * 23) * 0.07 + Math.sin(t * 9.1 + 2) * 0.09) * Math.min(1, n) + flash, [lx, ly, lz] = f.lamp;
  return { x: lx + Math.sin(t * 6.3) * 0.10, y: ly + Math.sin(t * 11.3) * 0.05, z: lz + Math.cos(t * 5.1) * 0.10, r: 6.5 + Math.sqrt(n) * 0.85 + Math.min(5, flash * 2), c: [2.0 * k, 0.86 * k, 0.24 * k], shadow: [lx, ly, lz, Math.sin(t * 6.3) * 0.016 + Math.sin(t * 15.7) * 0.007, Math.sin(t * 9.7 + 1) * 0.012 + Math.sin(t * 19.1) * 0.005] };
}
export function drawBlaze(R, areas, t, cam) {
  const live = new Set();
  for (const a of areas) {
    if (a[1] !== 'fire') continue; live.add(a[0]); const f = find(a, t), age = t - f.t0; let any = null, n = 0; const d0 = Math.hypot(a[2] - cam.x, a[4] - cam.z); if (d0 > 60) continue;
    if (f.drops && age < 1.6) f.drops.list.forEach(([vx, vy, vz, T], i) => {                                                    // the burning drops the bottle throws out, each with a tail of fire
      if (age > T + 0.1) return; const u = Math.min(age, T), at = (w) => [f.drops.from[0] + vx * w, f.drops.from[1] + vy * w - 7 * w * w, f.drops.from[2] + vz * w], p = at(u), q = at(Math.max(0, u - 0.05)), r0 = 0.035 + 0.03 * h1(i * 3.3);
      R.tube(q[0], q[1], q[2], p[0], p[1], p[2], r0 * 0.3, r0, [1, 0.62, 0.2], 1); for (let j = 0; j < 3; j++) { const b = at(Math.max(0, u - j * 0.035)); R.flame(b[0], b[1] - 0.06, b[2], 0.30 - j * 0.06, 0.36 - j * 0.07, h1(i + j * 7), 0.95 - j * 0.25, -vx * 0.05, -vz * 0.05); } R.haze(p[0], p[1], p[2], 0.5, [1, 0.42, 0.1], 0.16);
    });
    // petrol vapour going up all at once: a third of a second of fireball, which rolls over into black smoke
    if (f.drops && age < 0.62) { const B = R.viewBasis(), o = f.drops.from, hot = Math.exp(-age * 3.6), out = 1 - Math.exp(-age * 8); for (let i = 0; i < 11; i++) { const an = i * 2.4, e = h1(i * 4.7 + id0(a[0])), up = 0.25 + 0.75 * h1(i * 8.3), d = (0.35 + 0.75 * e) * out * (1.05 - 0.45 * up), sz = (0.42 + 0.80 * out) * (0.75 + 0.45 * e); R.card(11, [o[0] + Math.cos(an) * d, o[1] + 0.12 + up * (1.35 * out + age * 0.7), o[2] + Math.sin(an) * d], B.r.map(v => v * sz), B.u.map(v => v * sz), [0.05, 1 + hot * (1.25 - 0.35 * up), 0.5, ease((0.62 - age) / 0.34) * Math.min(1, age * 30) * 0.95], i * 3 + Math.min(0.95, 0.30 + 0.12 * e + age * (0.55 + 0.3 * e))); } }
    if (f.drops && !f.burst && age > 0.16) { f.burst = true; const o = f.drops.from; for (let i = 0; i < 9; i++) { const q = { x: o[0] + (h1(i * 3.1) - 0.5) * 1.3, y: o[1] + 0.3 + h1(i * 7.9), z: o[2] + (h1(i * 5.3) - 0.5) * 1.3 }; puff(q, t, 0, 0.9); } for (let i = 0; i < 34 && d0 < 30; i++) spark(o[0], o[1] + 0.2, o[2], t, 2.6); }
    const gust = WIND.k * (0.75 + 0.25 * Math.sin(t * 0.9) + 0.18 * Math.sin(t * 2.3 + 1)), wx = WIND.x * gust, wz = WIND.z * gust, N = d0 < 13 ? 2 : 1; let hx = 0, hz = 0, hy = 0, hk = 0;
    f.plan.forEach((c, i) => {
      if (!c.mark && age >= c.a - 0.7) { c.mark = true; SCORCH.push({ id: a[0], x: c.x, y: c.y, z: c.z, t: f.t0 + c.a, end: f.t0 + c.b, s: c.s, r: (c.wall ? 0.62 : 0.90) + c.s * 0.40, wall: c.wall }); if (SCORCH.length > 320) SCORCH.shift(); }
      if (!c.gone && age >= c.b) { c.gone = true; if (d0 < 34 && !(i % 2) || c.s > 0.8) puff(c, t, 1, 0.5); }                                   // out of fuel: it steams
      const k = heat(c, age); if (k < 0.02) return; n++; if (Math.random() < 1 / n) any = c; if (!c.wall) { hx += c.x * k; hy += c.y * k; hz += c.z * k; hk += k; } if (d0 > 30 && i % 2) return;
      // low at the creeping edge, tall where the fuel lies deep. A bed of fire that stays, and tongues that leave it: each is born small, is fullest a fifth of the way through its life and tapers away as it climbs
      const young = clamp((age - c.a) / 0.9, 0, 1), deep = (1 - c.q) * 1.0 + (c.s > 0.8 ? 0.35 : 0), tall = (0.62 + deep) * (0.45 + 0.55 * k) * (0.5 + 0.5 * young), big = d0 > 20 ? 1.45 : 1;
      if (c.wall) {
        for (let j = 0; j < Math.min(2, N); j++) { const L = 0.55 + 0.3 * h1(i * 5.1 + j), u = t / L + h1(i * 2.7 + j * 9.1), q = fr(u), e = h1(Math.floor(u) * 1.3 + i * 7.7 + j), sz = swell(q) * k, sx = (e - 0.5) * 0.42; R.flame(c.x + c.wall[0] * 0.09 + c.wall[1] * sx, c.y - 0.28 + q * 0.5, c.z + c.wall[1] * 0.09 - c.wall[0] * sx, (0.85 + 0.35 * e) * (0.35 + 0.65 * sz) * big, Math.max(0.14, (1.15 + 0.6 * e) * (0.4 + 0.6 * sz)), 100 + e + i * 0.13, Math.min(1, 0.15 + sz), c.wall[0] * 0.06, c.wall[1] * 0.06, q); }
        return;
      }
      R.flame(c.x, c.y - 0.04, c.z, (1.15 + 0.45 * c.s) * (0.4 + 0.6 * k) * big, Math.max(0.2, tall * 1.02), c.s + i * 0.17, Math.min(1, 0.2 + k * 0.8), wx * tall * 0.42, wz * tall * 0.42, 0.10 + 0.5 * (1 - k));
      for (let j = 0; j < N; j++) {
        const L = 0.70 + 0.45 * h1(i * 5.1 + j * 3.3), u = t / L + h1(i * 2.7 + j * 9.1), q = fr(u), cyc = Math.floor(u) % 997, e = h1(cyc * 1.3 + i * 7.7 + j), b = h1(cyc * 2.9 + i * 3.1 + j * 5), sz = swell(q) * k, an = e * 6.283, off = 0.40 * Math.sqrt(b), up = q * tall * 0.62, h = tall * (0.85 + 0.70 * e) * (0.35 + 0.65 * sz) * (1 + 0.35 * q);
        R.flame(c.x + Math.cos(an) * off + wx * up * 0.5, c.y - 0.04 + up, c.z + Math.sin(an) * off + wz * up * 0.5, (0.72 + 0.50 * b) * (0.3 + 0.7 * sz) * big, Math.max(0.12, h), e + i * 0.31 + j * 0.47, Math.min(1, 0.1 + sz), wx * h * (0.35 + 0.5 * q), wz * h * (0.35 + 0.5 * q), q);
      }
      if (i % 2 === 0 && d0 < 24) R.haze(c.x, c.y + 0.14, c.z, 1.05, [1.0, 0.32, 0.055], 0.10 * k);
    });
    if (hk > 1) { const sp = Math.min(3, 0.9 + Math.sqrt(hk) * 0.26); R.heat(hx / hk + wx * 0.7, hy / hk + 1.5, hz / hk + wz * 0.7, sp, Math.min(1, hk / 14) * clamp((30 - d0) / 10, 0, 1)); f.mid = [hx / hk, hy / hk, hz / hk, Math.min(1, hk / 16)]; }
    if (f.puff < t - 0.25) f.puff = t - 0.06; if (f.ember < t - 0.25) f.ember = t - 0.06;
    while (any && d0 < 36 && t > f.puff) { f.puff += 0.055; const c = f.plan[Math.floor(Math.random() * f.plan.length)], k = heat(c, age); if (k > 0.35 && (c.q < 0.7 || Math.random() < 0.4)) puff(c, t, 0, k); }
    while (any && d0 < 26 && t > f.ember) { f.ember += 0.022; const c = f.plan[Math.floor(Math.random() * f.plan.length)]; if (heat(c, age) > 0.3) spark(c.x, c.y, c.z, t, 1); }
    if (any && d0 < 22 && t > (f.ash || 0)) { f.ash = t + 0.09; const c = f.plan[Math.floor(Math.random() * f.plan.length)]; if (heat(c, age) > 0.3 && ASH.length < 70) { const m = Math.random; ASH.push({ p: [c.x, c.y + 0.5 + m() * 0.8, c.z], v: [(m() - 0.5) * 0.6, 1.5 + m() * 1.3, (m() - 0.5) * 0.6], t, life: 3 + m() * 3.5, r: 0.011 + m() * 0.020, a: m() * 6.28, b: m() * 6.28, w: 3 + m() * 6, u: 2 + m() * 5, s: m() }); } }
  }
  for (const [id, f] of [...FIRES]) if (!live.has(id) && t - f.t0 > 0.6) { FIRES.delete(id); for (const s of SCORCH) if (s.id === id && s.end > t) { s.end = t; if (s.s > 0.45) puff(s, t, 1, 0.6); } }      // put out early: it goes up in steam
  const dt = clamp(t - last, 0, 0.1); last = t; drift(R, t, dt, cam);
  // the burnt ground: petrol glistens before it catches, the ground under the fire glows like embers, cools to soot, and the soot wears off 20 to 40 seconds after the fire is out
  for (let i = SCORCH.length - 1; i >= 0; i--) {
    const s = SCORCH[i], on = t - s.t, off = t - s.end, fade = 20 + 20 * s.s; if (off > fade) { SCORCH.splice(i, 1); continue; } if (Math.hypot(s.x - cam.x, s.z - cam.z) > 32) continue;
    const grow = on < 0 ? 0.45 + 0.35 * ease((on + 0.7) / 0.7) : 0.80 + 0.20 * ease(on / 2), glow = on < 0 ? 0 : off > 0 ? Math.exp(-off / (1.5 + 1.7 * s.s)) * 0.50 : 0.80 * ease(on / 1.2), soot = on < 0 ? 0 : ease(on / 1.6), wet = s.wall ? 0 : on < 0 ? ease((on + 0.7) / 0.35) : clamp(1 - on / Math.max(1, (s.end - s.t) * 0.92), 0, 1), col = [glow, soot, wet, off > 0 ? Math.min(1, (fade - off) / (fade * 0.6)) : 1];
    const r = s.r * grow, a = s.s * 6.283, c = Math.cos(a) * r, q = Math.sin(a) * r, o = 0.011 + s.s * 0.007;
    if (s.wall) { const [nx, nz] = s.wall; R.card(10 + (nx > 0.5 ? 0.1 : nx < -0.5 ? 0.2 : nz > 0 ? 0.3 : 0.4), [s.x + nx * o, s.y, s.z + nz * o], [nz * c, q * 1.3, -nx * c], [-nz * q, c * 1.3, nx * q], col, s.s); } else R.card(10, [s.x, s.y + o, s.z], [c, 0, q], [-q, 0, c], col, s.s);
  }
}
/** A tongue's size through its life: quick to full at a fifth of the way, then tapering to nothing. */
const swell = (q) => q < 0.2 ? ease(q / 0.2) : Math.pow(1 - (q - 0.2) / 0.8, 0.75);
const PUFF = [], SPARKS = [], ASH = [], id0 = (n) => n % 101; let last = 0;
function spark(x, y, z, t, k) { if (SPARKS.length >= 120) return; const r = Math.random, an = r() * 6.283, v = (0.3 + r() * 0.7) * k; SPARKS.push({ p: [x + (r() - 0.5) * 0.5, y + 0.2 + r() * 0.4, z + (r() - 0.5) * 0.5], v: [Math.cos(an) * v, 1.6 + r() * 2.2 * (k > 1 ? 1.5 : 1), Math.sin(an) * v], t, life: (1.1 + r() * 2.2) / (k > 1 ? 1.6 : 1), r: 0.010 + r() * 0.012 }); }
/** kind 0: thin black smoke going up fast from the burning petrol; 1: slow pale steam from a patch that has just gone out. */
function puff(c, t, kind, k) { if (PUFF.length > 150) PUFF.shift(); const r = Math.random; PUFF.push(kind ? { p: [c.x, c.y + 0.12, c.z], v: [0, 0.35 + r() * 0.3, 0], t, life: 2.8 + r() * 2.2, s0: 0.28, s1: 1.05 + r() * 0.7, grey: 0.36 + r() * 0.14, a: 0.62, seed: Math.floor(r() * 30), kind } : { p: [c.x, c.y + 0.55 + r() * 0.5, c.z], v: [0, 1.5 + r() * 0.9, 0], t, life: 1.9 + r() * 1.5, s0: 0.42, s1: 1.35 + r() * 1.0, grey: 0.020 + r() * 0.018, a: 0.92 * k, seed: Math.floor(r() * 30), kind }); }
/** Air that turns in on itself (an ABC flow: it swirls but never piles up), so nothing rises in a straight line. */
const curl = (p, t) => [Math.sin(p[2] * 1.7 + t * 0.9) + Math.cos(p[1] * 1.9 - t * 0.7), 0.5 * (Math.sin(p[0] * 1.5 + t * 0.8) + Math.cos(p[2] * 1.3 + t)), Math.sin(p[1] * 1.8 - t) + Math.cos(p[0] * 1.6 + t * 0.6)];
function drift(R, t, dt, cam) {
  const B = R.viewBasis(), w = WIND.k * 1.1, lit = (p) => { let g = 0, x = 0; for (const f of FIRES.values()) if (f.mid) { const dx = f.mid[0] - p[0], dy = p[1] - f.mid[1], dz = f.mid[2] - p[2], d = Math.hypot(dx, dz), k = f.mid[3] / (1 + 0.16 * (d * d + dy * dy)); if (k > g) { g = k; x = (dx * B.r[0] + dz * B.r[2]) / (d + 0.8); } } return [g, x]; };
  for (let i = PUFF.length - 1; i >= 0; i--) {
    const q = PUFF[i], a = (t - q.t) / q.life; if (a >= 1 || a < 0) { PUFF.splice(i, 1); continue; } const C = curl(q.p, t), sw = q.kind ? 0.16 : 0.34, sl = Math.exp(-0.7 * dt); q.v[1] *= sl;
    q.p[0] += (q.v[0] + WIND.x * w * (0.35 + a) + C[0] * sw) * dt; q.p[1] += (q.v[1] + 0.25 + C[1] * sw) * dt; q.p[2] += (q.v[2] + WIND.z * w * (0.35 + a) + C[2] * sw) * dt;
    const sz = q.s0 + (q.s1 - q.s0) * Math.pow(a, 0.6), [g, x] = lit(q.p); R.card(11, q.p, B.r.map(v => v * sz), B.u.map(v => v * sz), [q.grey * (q.kind ? 1 : 1 + 4.5 * a), Math.min(1, g * (q.kind ? 0.6 : 1)), clamp(x, -1, 1) * 0.5 + 0.5, q.a * ease(a / 0.14) * Math.pow(1 - a, q.kind ? 1.1 : 1.35)], q.seed + 0.06 + a * 0.90);      // greasy and black where it leaves the flames, thinner and greyer as it cools
  }
  for (let i = ASH.length - 1; i >= 0; i--) {                                                                                  // flakes of ash, up with the heat and then down, turning over and over
    const q = ASH[i], a = (t - q.t) / q.life; if (a >= 1 || a < 0) { ASH.splice(i, 1); continue; } const C = curl(q.p.map(v => v * 1.3), t * 1.2 + i % 5), d = Math.exp(-1.5 * dt), to = [WIND.x * w * 1.2 + C[0] * 0.7, 0.55 - 1.15 * a + C[1] * 0.5, WIND.z * w * 1.2 + C[2] * 0.7]; for (let k = 0; k < 3; k++) { q.v[k] = to[k] + (q.v[k] - to[k]) * d; q.p[k] += q.v[k] * dt; }
    const A = q.a + t * q.w, E = q.b + t * q.u, ca = Math.cos(A), sa = Math.sin(A), cb = Math.cos(E), sb = Math.sin(E), [g] = lit(q.p); R.card(12, q.p, [ca * q.r, sa * sb * q.r, sa * cb * q.r], [0, cb * q.r * 0.8, -sb * q.r * 0.8], [0.035, Math.min(1, g * 1.4), 0, Math.min(1, a * 8) * Math.min(1, (1 - a) * 4)], q.s);
  }
  for (let i = SPARKS.length - 1; i >= 0; i--) {
    const q = SPARKS[i], a = (t - q.t) / q.life; if (a >= 1 || a < 0) { SPARKS.splice(i, 1); continue; } const C = curl(q.p.map(v => v * 1.6), t * 1.7 + i % 7), d = Math.exp(-1.9 * dt), to = [WIND.x * w * 1.5 + C[0] * 0.95, 0.75 + C[1] * 0.9, WIND.z * w * 1.5 + C[2] * 0.95];
    for (let k = 0; k < 3; k++) { q.v[k] = to[k] + (q.v[k] - to[k]) * d; q.p[k] += q.v[k] * dt; }
    const sp = Math.hypot(...q.v) || 1, n = q.v.map(v => v / sp), e = [q.p[0] - cam.x, q.p[1] - cam.y, q.p[2] - cam.z], r = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]], l = Math.hypot(...r) || 1, k = (1 - a) * (0.7 + 0.3 * Math.sin(t * 21 + i)); R.card(5, q.p, r.map(v => v / l * q.r * 1.7), n.map(v => v * (q.r * 2 + sp * 0.014)), [1.9 * k + 0.1, (0.85 - 0.55 * a) * k, 0.20 * (1 - a) * k, 1], 0.3);
  }
}
// ---------------------------------------------------------------- bodies on fire
// The fire belongs to the body: the skin burns in its own shader (client/models.js), and the flames here grow out of the limbs as they are posed this frame. Each tongue
// is born on a limb, moves with it for a moment, then tears off and rises where it was let go, so a burning runner trails fire behind him.
const LIMBS = [['pelvis', 'pelvis', 'spine', 0.15, 1.1], ['spine', 'spine', 'chest', 0.16, 1.3], ['chest', 'chest', 'neck', 0.17, 1.7], ['head', 'head', 'headTop', 0.10, 1.2], ...['L', 'R'].flatMap(q => [['ua' + q, 'ua' + q, 'la' + q, 0.060, 1.0], ['la' + q, 'la' + q, 'ha' + q, 0.050, 1.1], ['th' + q, 'th' + q, 'ca' + q, 0.085, 0.9], ['ca' + q, 'ca' + q, 'ft' + q, 0.065, 0.7]])], HEAVY = LIMBS.reduce((a, q) => a + q[4], 0);
const BONE = new Map(NAMES.map((n, i) => [n, i])); let crowded = 1;
/** A point on a limb, in the world: u along it, 0-1. */
function onLimb(b, q, u) {
  const P = b.pc && b.pc.p, J = b.pc && b.pc.m && b.pc.m.J, A = J && J[q[1]], E = J && (J[q[2]] || A); if (!P || !A) return null; const o = BONE.get(q[0]) * 12, B = P.B, r = [0, 1, 2].map(k => A[k] + (E[k] - A[k]) * u);
  return [[0, 1, 2].map(k => B[o + k * 4] * r[0] + B[o + k * 4 + 1] * r[1] + B[o + k * 4 + 2] * r[2] + B[o + k * 4 + 3]), r[1]];
}
/** Keeps count of how each body burns. b: a zombie or its corpse; on: is it burning now. Leaves b.fz for the skin: [how strongly, how charred, how high it has climbed, seed]. */
export function tendAlight(id, b, on, t) {
  let f = ALIGHT.get(id); if (!f) { if (!on) { if (!b.fz || !b.fz[1]) b.fz = null; return; } ALIGHT.set(id, f = { k: 0, char: b.fz ? b.fz[1] : 0, front: 0.15, at: t, seed: h1(id % 991), T: [], puff: t, ember: t, v: [0, 0], p: null }); }
  const dt = clamp(t - f.at, 0, 0.1); f.at = t; f.k = clamp(f.k + (on ? dt / 0.28 : -dt / 0.9), 0, 1); if (on) { f.front = Math.min(9, f.front + dt * 2.6); f.char = Math.min(1, f.char + dt / 3.2); }        // from the feet up in under a second
  b.fz = [f.k * (0.90 + 0.10 * Math.sin(t * 17 + f.seed * 40)), f.char, f.front, f.seed]; if (!on && f.k <= 0 && !f.T.length) ALIGHT.delete(id);
}
export const burningNow = () => ALIGHT.size;
/** The light of burning bodies: the nearest few, those close together sharing one. L: lights there are already (a burning street needs no more of them). */
export function alightLights(list, cam, t, L, room) {
  const out = []; for (const [id, b] of list.filter(q => ALIGHT.has(q[0])).sort((a, c) => Math.hypot(a[1].fx - cam.x, a[1].fz0 - cam.z) - Math.hypot(c[1].fx - cam.x, c[1].fz0 - cam.z))) {
    const f = ALIGHT.get(id); if (Math.hypot(b.fx - cam.x, b.fz0 - cam.z) > 34) break; const g = out.find(q => Math.hypot(q.x - b.fx, q.z - b.fz0) < 2.6); if (g) { if (g.n < 4) { g.n++; for (let i = 0; i < 3; i++) g.c[i] *= 1.16; } continue; } if (out.length >= room || L.some(q => q.shadow && Math.hypot(q.x - b.fx, q.z - b.fz0) < 2)) continue;
    const k = f.k * 0.52 * (1 + Math.sin(t * 21 + id) * 0.10 + Math.sin(t * 8.7 + id * 2) * 0.10); out.push({ x: b.fx + Math.sin(t * 7 + id) * 0.05, y: b.fy + 2.35, z: b.fz0, r: 6.2, c: [1.75 * k, 0.72 * k, 0.19 * k], n: 1 });
  } return out;
}
/** Flames on a burning body. b: { pc, rx, ry, rz } (or a corpse: x, y, z), id, r: how wide it is beside an ordinary zombie, n: how many burn at the moment */
export function drawAlight(R, id, b, t, cam, r = 1, n = 1) {
  const f = ALIGHT.get(id); if (!f) return; const x = b.rx ?? b.x, y = b.ry ?? b.y, z = b.rz ?? b.z, d = Math.hypot(x - cam.x, z - cam.z), dt = clamp(t - (f.drawn || t), 0, 0.1); f.drawn = t; if (d > 45) { f.T.length = 0; return; }
  if (f.p && dt > 0) { const k = 1 - Math.exp(-dt * 9); f.v[0] += (clamp((x - f.p[0]) / dt, -9, 9) - f.v[0]) * k; f.v[1] += (clamp((z - f.p[1]) / dt, -9, 9) - f.v[1]) * k; } f.p = [x, z];
  const down = b.rx === undefined, wr = Math.sqrt(r), many = Math.max(3, Math.min(d < 9 ? 36 : d < 16 ? 22 : d < 26 ? 7 : 4, 340 / n)) * (r > 1.3 ? 1.5 : 1) * (down ? 0.7 : 1), big = d > 26 ? 1.7 : d > 16 ? 1.3 : 1, gx = WIND.x * WIND.k * 0.5, gz = WIND.z * WIND.k * 0.5;
  const near = (p, by) => { const a = [cam.x - p[0], cam.y - p[1], cam.z - p[2]], l = Math.hypot(...a) || 1; return [p[0] + a[0] / l * by, p[1] + a[1] / l * by, p[2] + a[2] / l * by]; };
  while (f.k > 0.15 && f.T.length < many * f.k) {                                                                              // new tongues, at any age at first so that they don't pulse together
    let w = Math.random() * HEAVY, q = LIMBS[0]; for (const s of LIMBS) if ((w -= s[4]) <= 0) { q = s; break; } const u = Math.random(), at = onLimb(b, q, u); if (b.pc && b.pc.p && at && at[1] > f.front) break;
    const life = 0.34 + Math.random() * 0.34; f.T.push({ q, u, an: Math.random() * 6.283, t0: t - (f.T.length ? 0 : Math.random() * 0.2) - Math.random() * 0.06, life, s: Math.random(), e: Math.random(), p: null, v: null }); if (Math.random() < 0.25) break;
  }
  // two broad sheets behind the body: it stands in the fire, dark against it
  if (f.k > 0.05 && !down) for (let i = 0; i < 2; i++) { const at = onLimb(b, LIMBS[i ? 2 : 0], 0.3); if (!at || at[1] > f.front + 0.1) continue; const p = near(at[0], -0.14 * wr), h = (i ? 0.95 : 0.85) * wr * f.k * (0.9 + 0.12 * Math.sin(t * 9 + id + i * 2)); R.flame(p[0], p[1] - 0.22 * wr, p[2], (i ? 0.78 : 0.70) * r * big, h, f.seed + i * 0.43, 0.72 * f.k, clamp(-f.v[0] * 0.13 + gx * h, -0.6, 0.6), clamp(-f.v[1] * 0.13 + gz * h, -0.6, 0.6), 0.2); }
  for (let i = f.T.length - 1; i >= 0; i--) {
    const q = f.T[i], a = (t - q.t0) / q.life; if (a >= 1) { f.T.splice(i, 1); continue; }
    if (a < 0.72 || !q.p) { const at = onLimb(b, q.q, q.u), rr = q.q[3] * r; if (at) { const o = at[0]; q.p = near([o[0] + Math.cos(q.an) * rr, o[1], o[2] + Math.sin(q.an) * rr], rr + 0.19); q.top = clamp(at[1] / 1.7, 0, 1.1); } else { q.p = [x + Math.cos(q.an) * 0.25 * r, y + (down ? 0.15 : 0.2 + q.u * 1.1 * r), z + Math.sin(q.an) * 0.25 * r]; q.top = 0.5; } q.v = null; }
    else { q.v ||= [f.v[0] * 0.42, 0.5, f.v[1] * 0.42]; const k = Math.exp(-dt * 3.5); q.v[0] = q.v[0] * k + gx * (1 - k); q.v[2] = q.v[2] * k + gz * (1 - k); q.v[1] += (1.9 - q.v[1]) * (1 - k); for (let c = 0; c < 3; c++) q.p[c] += q.v[c] * dt; }
    const sz = swell(a), h = (down ? 0.34 + 0.34 * q.e : 0.32 + 0.40 * q.e + 0.28 * q.top) * wr * big * (0.3 + 0.7 * sz), w = (0.30 + 0.24 * q.s) * wr * big * (0.35 + 0.65 * sz), rel = q.v ? [f.v[0] - q.v[0], f.v[1] - q.v[2]] : f.v;
    R.flame(q.p[0], q.p[1] - 0.05, q.p[2], w, Math.max(0.1, h), 100 + q.s + 0.001 * i, Math.min(1, 0.25 + sz) * (0.35 + 0.65 * f.k), clamp(-rel[0] * 0.10 * (q.v ? 0.3 : 1) + gx * h, -h, h), clamp(-rel[1] * 0.10 * (q.v ? 0.3 : 1) + gz * h, -h, h), a < 0.72 ? a * 0.5 : 0.36 + (a - 0.72) * 2);
  }
  if (f.k > 0.1 && d < 24) R.haze(x, y + (down ? 0.3 : 0.95 * wr), z, 1.15 * wr, [1.0, 0.34, 0.06], 0.13 * f.k);
  if (f.k > 0.3 && d < 32 && t > f.puff) { f.puff = t + 0.13 * Math.max(1, n / 5) * (0.7 + Math.random() * 0.6); const at = onLimb(b, LIMBS[2], 0.8); puff(at ? { x: at[0][0], y: at[0][1] - 0.2, z: at[0][2] } : { x, y: y + 0.4, z }, t, 0, 0.55); }
  if (f.k > 0.3 && d < 20 && t > f.ember) { f.ember = t + 0.05 * Math.max(1, n / 4); const at = onLimb(b, LIMBS[Math.floor(Math.random() * LIMBS.length)], Math.random()); if (at) spark(at[0][0], at[0][1] - 0.3, at[0][2], t, 0.7); }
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
