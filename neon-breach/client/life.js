// What makes a figure look alive between the big movements: eyes that go first and a head and back that follow, blinking, breath, weight thrown into a turn,
// hair and coats that lag behind, feet that find the step they stand on, and what people do with themselves in the rain. Used by client/avatar.js and client/models.js.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2, ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const wave = (t, n) => Math.sin(t * 0.61 + n) * 0.5 + Math.sin(t * 1.13 + n * 2.7) * 0.3 + Math.sin(t * 0.29 + n * 5.1) * 0.2;
const all = new Map();
/** No life at all: far away, dead, or in a test. face: blink, brow, jaw, squint. gaze: yaw, pitch, pupil (0-1). hair, coat: how far they trail (metres, world). */
export const STILL = { B: new Float32Array(16), head: [0, 0], chest: 0, bank: 0, breath: 0, lift: 0, hunch: 0, shield: 0, cr: 0, tired: 0, step: [0, 0], drop: 0 }; STILL.B[6] = 0.5;

// ---- the ground under each foot. The map's boxes sorted into squares, so a foot only asks the few near it
let grid = null, gridOf = null; const CELL = 3;
function floorNear(boxes, x, z, top) {
  if (gridOf !== boxes) { gridOf = boxes; grid = new Map(); for (const b of boxes) { if (b.clip || (b.x1 - b.x0) * (b.z1 - b.z0) > 6000) continue; for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++) for (let j = Math.floor(b.z0 / CELL); j <= Math.floor(b.z1 / CELL); j++) { const k = i * 4096 + j; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(b); } } }
  let best = null; for (const b of grid.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) || []) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.y1 <= top && (best === null || b.y1 > best)) best = b.y1; return best;
}
/** How much higher or lower than the body's own floor the ground is at (x, z): one step at most, 0 where there is nothing to stand on. */
export function rise(boxes, x, z, y) { if (!boxes) return 0; const f = floorNear(boxes, x, z, y + 0.42); return f === null || f < y - 0.42 ? 0 : f - y; }

const fresh = (t, n) => ({ t, n, blink: t + 1 + n % 3, bl: 9, sac: 0, sx: 0, sy: 0, glance: t + 2 + n % 4, gx: 0, gy: 0, hist: [], ey: 0, ep: 0, hy: 0, hp: 0, vy: 0, vp: 0, cy: 0, yaw: null, rate: 0, dir: null, bank: 0, tired: 0, ph: n, wet: 0, out: 9, shield: -9, nextShield: 0, cr: 0, pos: null, hv: [0, 0, 0], h: [0, 0, 0], hd: [0, 0, 0], c: [0, 0, 0], cd: [0, 0, 0], step: [0, 0], jaw: 0, brow: 0.1, B: new Float32Array(16), r: { ...STILL, head: [0, 0], step: [0, 0] } });
const spring = (x, v, push, k, d, h, lim) => { for (let i = 0; i < 3; i++) { v[i] += (-k * x[i] - d * v[i] - push[i]) * h; x[i] += v[i] * h; } const l = Math.hypot(...x); if (l > lim) { const q = lim / l; for (let i = 0; i < 3; i++) { x[i] *= q; v[i] *= q; } } };
/**
 * One figure, one frame. id: who. s: { x, y, z, yaw, size: 1, sp: metres a second, crouch, aim: looking down the gun (0-1), look: [x, y, z] what has their attention or null, mad: infected, pain: 0-1, shout: 0-1, flash, rain: 0-1 standing in it, busy: both hands taken }
 */
export function live(id, t, s) {
  let q = all.get(id); if (!q || t < q.t || t - q.t > 1) { if (all.size > 160) all.clear(); all.set(id, q = fresh(t, (Math.abs(typeof id === 'number' ? id : 7) * 7.13) % 97)); }
  const dt = Math.min(0.1, t - q.t), r = q.r, S = s.size || 1; if (dt <= 0 && q.pos) return r; q.t = t; const to = (a, b, tau) => a + (b - a) * (1 - Math.exp(-dt / tau));
  // ---- which way the body is going, and the lean that goes with it
  if (q.yaw === null) { q.yaw = s.yaw; q.pos = [s.x, s.y, s.z]; } const turn = dt > 0 ? clamp(wrap(s.yaw - q.yaw) / dt, -9, 9) : 0; q.yaw = s.yaw; q.rate = to(q.rate, turn, 0.07);
  const vel = dt > 0 ? [(s.x - q.pos[0]) / dt, (s.y - q.pos[1]) / dt, (s.z - q.pos[2]) / dt] : [0, 0, 0], jump = Math.hypot(...vel) > 25; if (jump) { vel.fill(0); q.hv.fill(0); } q.pos = [s.x, s.y, s.z];
  const old = q.hv.slice(), nv = vel.map((v, i) => to(old[i], v, 0.05)), acc = nv.map((v, i) => dt > 0 ? clamp((v - old[i]) / dt, -45, 45) : 0); q.hv = nv; const side = acc[0] * Math.cos(s.yaw) - acc[2] * Math.sin(s.yaw);       // pushed to the right: + ; they lean into it
  q.bank = to(q.bank, clamp(-side * 0.016 + q.rate * 0.018 * Math.min(1, s.sp / 4), -0.24, 0.24), 0.13); r.bank = q.bank;
  q.cr = to(q.cr, s.crouch ? 1 : 0, 0.075); if (Math.abs(q.cr - (s.crouch ? 1 : 0)) < 0.004) q.cr = s.crouch ? 1 : 0; r.cr = q.cr;
  // ---- breath. Running fills it up, standing still lets it go again
  q.tired = clamp(q.tired + (s.sp > 6.5 ? dt / 7 : s.sp > 3 ? dt / 30 : -dt / 9), s.mad ? 0.25 : 0, 1); q.ph += dt * mix(1.55, 5.4, q.tired); const br = Math.sin(q.ph), deep = mix(0.6, 1.5, q.tired); r.tired = q.tired;
  r.breath = br * deep; r.lift = (0.5 + 0.5 * br) * 0.008 * deep; r.chest = (0.5 + 0.5 * br) * 0.022 * deep;
  // ---- where the attention is: straight ahead with a wandering glance, or on something
  if (t > q.glance) { const away = q.gx || q.gy; q.glance = t + (away ? 2.5 + wave(t * 3, q.n) ** 2 * 9 : 0.7 + Math.abs(wave(t * 5, q.n)) * 1.6); q.gx = away ? 0 : wave(t * 7, q.n) * 1.15; q.gy = away ? 0 : wave(t * 9, q.n + 3) * 0.22; }
  let wy = q.gx, wp = q.gy; if (s.look) { const d = [s.look[0] - s.x, s.look[1] - (s.y + 1.6 * S), s.look[2] - s.z], flat = Math.hypot(d[0], d[2]), a = wrap(Math.atan2(-d[0], -d[2]) - s.yaw); if (Math.abs(a) < 2.0) { wy = clamp(a, -1.25, 1.25); wp = clamp(Math.atan2(d[1], flat), -0.7, 0.6); } }
  const calm = 1 - (s.aim || 0); wy = wy * calm + clamp(q.rate * 0.16, -0.55, 0.55); wp *= calm;                                                                          // turning: they look where they are turning to
  q.hist.push([t, wy, wp]); while (q.hist.length > 1 && q.hist[1][0] <= t - 0.10) q.hist.shift(); const [, dy, dp] = q.hist[0];                                                                          // the head hears of it a tenth of a second after the eyes
  for (let i = 0, n = Math.max(1, Math.ceil(dt / 0.017)), h = dt / n; i < n; i++) { q.vy += ((dy * 0.72 - q.hy) * 120 - q.vy * 19) * h; q.hy += q.vy * h; q.vp += ((dp * 0.72 - q.hp) * 120 - q.vp * 19) * h; q.hp += q.vp * h; }
  q.cy = to(q.cy, q.hy * 0.30, 0.20); r.head[0] = clamp(q.hy, -1.1, 1.1); r.head[1] = clamp(q.hp, -0.6, 0.5); r.chestYaw = q.cy;
  // ---- eyes: small jumps all the time, big ones at once, and a blink with every big one
  if (t > q.sac) { q.sac = t + 0.5 + Math.abs(wave(t * 11, q.n)) * 2.4; q.sx = wave(t * 23, q.n) * 0.085; q.sy = wave(t * 31, q.n + 9) * 0.05; }
  const ex = clamp(wy - q.hy + q.sx, -0.52, 0.52), ey = clamp(wp - q.hp + q.sy, -0.32, 0.30); if (Math.abs(ex - q.ey) > 0.34 && q.bl > 1.8) q.blink = Math.min(q.blink, t); q.ey = to(q.ey, ex, 0.022); q.ep = to(q.ep, ey, 0.022);
  q.bl += dt; if (t >= q.blink) { q.bl = 0; q.blink = t + (s.mad ? 5.5 : 3.3) + Math.abs(wave(t * 13, q.n)) * (s.mad ? 8 : 3) - (q.wet > 0.5 ? 1.1 : 0); } const shut = q.bl < 0.05 ? q.bl / 0.05 : q.bl < 0.08 ? 1 : clamp(1 - (q.bl - 0.08) / 0.11, 0, 1);
  // ---- rain: squinting, shoulders up, chin down; a hand over the eyes on the way out from under a roof, and now and then after that
  const wet = s.rain || 0; if (wet < 0.5) q.out += dt; else { if (q.out > 1.0 && !s.busy) { q.shield = t; q.nextShield = t + 14; } else if (t > q.nextShield && !s.busy && s.sp < 3) { q.shield = t; q.nextShield = t + 16 + Math.abs(wave(t, q.n)) * 20; } q.out = 0; }
  if (s.busy && t - q.shield < 2.4) q.shield = Math.min(q.shield, t - 2.1); q.wet = to(q.wet, wet, 0.45); const u = t - q.shield; r.shield = ease(u / 0.35) * (1 - ease((u - 2.0) / 0.45)); r.hunch = q.wet * (1 - 0.55 * (s.aim || 0));
  // ---- the face
  const pain = s.pain || 0, shout = s.shout || 0; q.brow = to(q.brow, clamp(0.10 + wave(t * 0.5, q.n) * 0.05 + pain * 0.7 + shout * 0.4 + (s.aim || 0) * 0.22 + q.wet * 0.22 + (s.mad ? 0.3 : 0), 0, 1), 0.12);
  const chew = s.mad ? 0.10 + 0.16 * Math.max(0, wave(t * 4.1, q.n)) : 0.02 + 0.02 * Math.max(0, wave(t * 1.3, q.n)); q.jaw = to(q.jaw, clamp(chew + q.tired * (s.mad ? 0.1 : 0.16) * (0.6 + 0.4 * br) + shout * (0.75 + 0.2 * Math.sin(t * 19)) + pain * 0.22, 0, 1), 0.06);
  // ---- what hangs: pulled back by every change of speed, pushed by the air, bounced by each step
  const gust = wave(t * 2.3, q.n) * 0.5 + 0.5, wind = [0.9 * gust, 0, 0.35 * gust], bob = s.sp > 1 ? Math.sin(t * 2 * Math.PI * clamp(s.sp / 1.2, 1.4, 4.4)) * Math.min(1, s.sp / 5) : 0, spin = [Math.cos(s.yaw) * q.rate, 0, -Math.sin(s.yaw) * q.rate];
  for (let i = 0, n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n; i < n; i++) {
    spring(q.h, q.hd, [0, 1, 2].map(k => acc[k] * 0.55 + nv[k] * 0.85 - wind[k] * 0.9 + (k === 1 ? bob * 2.6 : 0) + spin[k] * 0.55), 190, 11, h, 0.055 * S);
    spring(q.c, q.cd, [0, 1, 2].map(k => acc[k] * 0.75 + nv[k] * 1.25 - wind[k] * 1.3 + (k === 1 ? bob * 2.2 : 0) + spin[k] * 0.9), 62, 6.5, h, 0.17 * S);
  }
  const B = q.B; B[0] = shut; B[1] = q.brow; B[2] = q.jaw; B[3] = clamp(q.wet * 0.55 + (s.aim || 0) * 0.35 + pain * 0.7 + (s.mad ? 0 : 0.05), 0, 1); B[4] = q.ey; B[5] = q.ep; B[6] = s.flash ? 0.1 : to(B[6] || 0.5, 0.62 + wave(t * 0.7, q.n) * 0.09 - pain * 0.1, 0.5); B[7] = q.wet; for (let i = 0; i < 3; i++) { B[8 + i] = q.h[i]; B[12 + i] = q.c[i]; } r.B = B;
  return r;
}
/** Each foot finds its own step. feet: two [x, y, z] (changed in place, y of the ankle), floor: where the body stands. Returns how far the hips have to come down. */
export function plant(id, t, boxes, feet, floor, air = 0) {
  const q = all.get(id); if (!q || !boxes) return 0; let low = 0; const dt = clamp(t - (q.pt ?? t), 0, 0.1); q.pt = t;
  for (let i = 0; i < 2; i++) { const want = air > 0.3 ? 0 : rise(boxes, feet[i][0], feet[i][2], floor); q.step[i] += (want - q.step[i]) * (1 - Math.exp(-dt / 0.045)); feet[i][1] += q.step[i]; low = Math.min(low, q.step[i]); }
  q.r.drop = low; return low;
}
export const forget = (id) => all.delete(id);
