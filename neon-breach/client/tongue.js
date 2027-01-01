// The Tether's tongue: one wet, tapering muscle, out of its mouth, slung through the air and wound round you from the waist to the throat, with slime running off it.
// Built afresh every frame as one smooth skin (pos, normal, colour, uv), so it bends, pulses and tightens; the slime is a second, thinner skin over it plus the strings that hang, snap and fall.
import { HELD } from './pinned.js';
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, mix = (a, b, k) => a + (b - a) * k;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const SIDES = 12, AIR = 36, COIL = 104, TURNS = 2.35, NECK = 1.35, h1 = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
/** Where the mouth of every Tether was last drawn: id -> [x, y, z, ahead x, y, z] (client/avatar.js). */
export const MOUTHS = new Map();
/** The line down the middle of it. mouth: [x,y,z], look: which way it faces, held: HELD entry or null, end: where it goes if there is nobody, age: seconds since it was shot out. Returns [{ p, r, out }], out = away from the body it lies on. */
export function tonguePath(mouth, look, held, end, age, t) {
  const shot = clamp(age / 0.15, 0.02, 1), wind = held ? ease((age - 0.12) / 0.38) : 0, L = [], w = held ? held.w : 0, fat = held && held.fat || 0;
  const coil = (q) => {                                                        // 0 where it first touches your back, 1 the tip, by the cheek
    const a = q * (TURNS + NECK) * TAU + Math.PI / 2, up = ease((q * (TURNS + NECK) - TURNS + 0.55) / 0.9), sq = 1 - 0.03 * Math.sin(t * 5.2 - q * 9), rx = (mix(w + 0.075 + fat * 0.7, 0.088, up) + 0.05 * Math.sin(up * Math.PI)) * sq, rz = mix(0.190 + fat, 0.096, up) * sq, y = up < 1 ? mix(0.10 + q * 0.46, 0.575 + (q - 0.62) * 0.16, up) : 0.575 + (q - 0.62) * 0.16;
    const tip = ease((q - 0.95) / 0.05), c = [Math.cos(a) * rx * (1 + tip * 0.5), y + tip * 0.05 + Math.sin(t * 9) * 0.012 * tip + Math.sin(a * 0.93 + 0.8) * 0.030 * (1 - up), Math.sin(a) * rz * (1 + tip * 0.35) - (0.015 + fat * 0.3) * (1 - up)], o = [Math.cos(a), 0, Math.sin(a)], z = held.at(0, 0, 0);
    return { p: held.at(...c), out: unit(sub(held.at(...o), z)) };
  };
  const goal = held ? coil(0).p : end, far = held ? goal : end, tipAt = add(mouth, sub(far, mouth), shot), d = Math.hypot(...sub(tipAt, mouth)), slack = held ? 0.05 + 0.03 * Math.sin(t * 2.1) + 0.10 * Math.exp(-age * 3) : 0.02, side = unit(cross(sub(tipAt, mouth), [0, 1, 0]));
  for (let i = 0; i <= AIR; i++) {
    const q = i / AIR, arch = 4 * q * (1 - q), p = add(mouth, sub(tipAt, mouth), q), lead = Math.min(0.16, d * 0.2) * clamp((Math.hypot(tipAt[0] - mouth[0], tipAt[2] - mouth[2]) - 0.35) / 0.8, 0, 1) * q * (1 - q) ** 3 * 9;      // it leaves the mouth the way the face looks, then hangs
    p[1] -= slack * d * arch * 0.55; for (let k = 0; k < 3; k++) { p[k] += look[k] * lead + side[k] * Math.sin(q * 7 - t * 7.5) * 0.022 * arch * Math.min(1, d / 2); } p[1] += Math.sin(q * 11 - t * 9) * 0.016 * arch;
    L.push({ p, r: mix(0.039, 0.030, Math.pow(q, 0.7)) * (1 + 0.16 * Math.max(0, Math.sin(q * 16 - t * 8)) ** 3), out: null });
  }
  if (wind > 0.01) for (let i = 1; i <= COIL; i++) { const q = i / COIL * wind, c = coil(q), k = i / COIL; L.push({ p: c.p, out: c.out, r: (mix(0.031, 0.024, k) * (1 + 0.10 * Math.sin(q * 40 - t * 8)) * (k > 0.93 ? mix(1, 0.34, (k - 0.93) / 0.07) : 1)) }); }
  else L.forEach((s, i) => { if (i > AIR - 5) s.r *= [0.95, 0.85, 0.66, 0.42, 0.16][i - AIR + 4]; });
  return L;
}
/** The skin over that line. fat: how much thicker than the flesh itself (the slime). */
function skin(L, t, fat, col) {
  const n = L.length, V = new Float32Array((n - 1) * SIDES * 6 * 11), P = [], N = [], C = []; let up = null, run = 0;
  for (let i = 0; i < n; i++) {
    const s = L[i], f = unit(sub(L[Math.min(n - 1, i + 1)].p, L[Math.max(0, i - 1)].p)); let u = s.out || up || [0, 1, 0]; if (up && s.out) u = add(up.map(v => v * 0.4), s.out, 0.6); const dt = u[0] * f[0] + u[1] * f[1] + u[2] * f[2]; u = unit(add(u, f, -dt)); up = u; const r = cross(f, u); if (i) run += Math.hypot(...sub(s.p, L[i - 1].p));
    const pr = [], nr = [], cr = [];
    for (let j = 0; j <= SIDES; j++) {                                          // wider than it is thick, a groove down the middle of the upper side, buds all over it
      const a = j / SIDES * TAU, c = Math.cos(a), sn = Math.sin(a), bud = (h1(i * 13.7 + (j % SIDES) * 5.3) - 0.5) * 0.17, groove = c > 0.8 ? -0.20 : 0, k = s.r * (1 + bud + groove) * fat, x = sn * k * 1.28, y = c * k * 0.82;
      pr.push([s.p[0] + r[0] * x + u[0] * y, s.p[1] + r[1] * x + u[1] * y, s.p[2] + r[2] * x + u[2] * y]); nr.push(unit([r[0] * sn * 0.82 + u[0] * c * 1.28, r[1] * sn * 0.82 + u[1] * c * 1.28, r[2] * sn * 0.82 + u[2] * c * 1.28]));
      const m = 0.72 + 0.55 * h1(i * 3.1 + (j % SIDES) * 17.9) - (groove ? 0.34 : 0), vein = Math.sin(i * 0.55 + j * 1.9) > 0.86 ? 0.55 : 1; cr.push(col ? col : [0.215 * m * vein, 0.026 * m, 0.034 * m / vein]);
    }
    P.push(pr); N.push(nr); C.push(cr); s.run = run;
  }
  let w = 0; const v = (i, j) => { V.set(P[i][j], w); V.set(N[i][j], w + 3); V.set(C[i][j], w + 6); V[w + 9] = j / SIDES; V[w + 10] = L[i].run * 4; w += 11; };
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < SIDES; j++) { v(i, j); v(i + 1, j); v(i + 1, j + 1); v(i, j); v(i + 1, j + 1); v(i, j + 1); }
  return V;
}
const lines = new Map();                                                         // this frame's lines, so that the slime pass uses what the flesh pass built
/** The flesh. key: whose tongue it is. */
export function drawTongue(R, key, mouth, look, victim, end, age, t) {
  const L = tonguePath(mouth, look, victim != null ? HELD.get(victim) : null, end, age, t); lines.set(key, { L, t });
  R.texture('plain'); R.drawBaked(R.live('tongue' + key, skin(L, t, 1, null)), 0, 0, 0, null, 2);
}
/** The slime: call it in the see-through pass. floorY: where the drops land. */
export function drawSlime(R, key, floorY, t) {
  const e = lines.get(key); if (!e || e.t !== t) { lines.delete(key); return; } const L = e.L, n = L.length;
  R.texture('plain'); R.drawBaked(R.live('slime' + key, skin(L, t, 1.16, [0.030, 0.026, 0.020])), 0, 0, 0, null, 2, 0, 1, 0.26); R.transparent(true);
  for (let i = 0; i < 13; i++) {
    const at = Math.floor((0.06 + 0.9 * (i + h1(i * 7.7) * 0.6) / 13) * (n - 1)), s = L[at], T = 1.1 + h1(i + 3) * 1.5, u = ((t + h1(i * 2.9) * 9) % T) / T, top = add(s.p, [0, -s.r * 0.75, 0]), full = 0.10 + h1(i * 5.1) * 0.24, c = [0.30, 0.31, 0.16];
    const len = u < 0.62 ? full * (u / 0.62) ** 2 : full * Math.max(0, 1 - (u - 0.62) / 0.10), tip = [top[0], top[1] - len, top[2]];
    if (len > 0.012) { R.tube(...top, top[0], top[1] - len * 0.45, top[2], 0.0065, 0.0026, c, 1, 0, 0.62); R.tube(top[0], top[1] - len * 0.45, top[2], ...tip, 0.0026, 0.0032, c, 1, 0, 0.62); if (u < 0.62) R.sphere(...tip, 0.009 + len * 0.02, 0.013 + len * 0.03, 0.009 + len * 0.02, c, 0, 0.75, 1); }
    if (u >= 0.62) { const a = (u - 0.62) * T, y = top[1] - full - 4.9 * a * a; if (y > floorY + 0.01) R.sphere(top[0], y, top[2], 0.010, 0.020, 0.010, c, 0, 0.75, 1); else { const g = Math.max(0, 1 - (1 - u) * 2.2); R.sphere(top[0], floorY + 0.008, top[2], 0.03 + g * 0.05, 0.004, 0.03 + g * 0.05, c, 0, 0.5 * Math.min(1, (1 - u) * 6), 1); } }
  }
}
