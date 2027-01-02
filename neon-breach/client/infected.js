import { barAt, BAR } from './survive.js';
import { drawThrowable } from './throwables.js';
import { drawInfectedBody } from './avatar.js';

// Procedural infected: commons, the four specials, the Brute and the Weeper, plus corpses, Outbreak items and
// dynamic map pieces (barricades, gates, closet doors, the alarm panel, the radio). Built from the renderer's
// capsules, spheres and rounded boxes so nothing has to be downloaded.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hash = (n) => { let h = Math.imul((n | 0) + 0x9e3779b9, 2654435761); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };

const SKIN = [[0.55, 0.58, 0.5], [0.5, 0.52, 0.47], [0.6, 0.55, 0.5], [0.42, 0.45, 0.4], [0.47, 0.4, 0.36]];
const SHIRT = [[0.42, 0.12, 0.1], [0.16, 0.22, 0.34], [0.5, 0.48, 0.42], [0.22, 0.28, 0.18], [0.12, 0.12, 0.13], [0.55, 0.42, 0.2], [0.3, 0.16, 0.3], [0.62, 0.62, 0.6]];
const PANTS = [[0.15, 0.17, 0.22], [0.25, 0.22, 0.18], [0.12, 0.12, 0.12], [0.3, 0.28, 0.22], [0.2, 0.25, 0.32]];
const BLOOD = [0.18, 0.015, 0.015];

/** Kind looks: proportions and colours. */
const LOOK = {
  common:  { h: 1.74, hunch: 0.25, armR: 0.05, legR: 0.065, torsoW: 0.38, torsoD: 0.22, head: 0.115 },
  lurker:  { h: 1.74, hunch: 0.55, armR: 0.05, legR: 0.065, torsoW: 0.36, torsoD: 0.22, head: 0.11, hood: [0.12, 0.17, 0.3], pants: [0.14, 0.14, 0.16], skin: [0.6, 0.6, 0.62] },
  tether:  { h: 2.05, hunch: 0.15, armR: 0.045, legR: 0.06, torsoW: 0.34, torsoD: 0.2, head: 0.11, shirt: [0.3, 0.33, 0.3], pants: [0.2, 0.22, 0.2], skin: [0.5, 0.55, 0.42], growth: [0.55, 0.62, 0.3] },
  bloater: { h: 1.8, hunch: 0.05, armR: 0.075, legR: 0.11, torsoW: 0.9, torsoD: 0.85, head: 0.13, shirt: [0.62, 0.58, 0.44], pants: [0.2, 0.22, 0.26], skin: [0.66, 0.6, 0.38], fat: true },
  spitter: { h: 1.85, hunch: 0.3, armR: 0.04, legR: 0.055, torsoW: 0.3, torsoD: 0.18, head: 0.1, shirt: [0.18, 0.2, 0.14], pants: [0.14, 0.14, 0.12], skin: [0.52, 0.58, 0.44], glow: [0.6, 1, 0.25] },
  brute:   { h: 2.5, hunch: 0.35, armR: 0.17, legR: 0.13, torsoW: 1.15, torsoD: 0.7, head: 0.13, shirt: null, pants: [0.18, 0.16, 0.14], skin: [0.6, 0.5, 0.45], brute: true },
  vanguard: { h: 2.1, hunch: 0.2, armR: 0.16, legR: 0.1, torsoW: 0.7, torsoD: 0.45, head: 0.12, shirt: null, pants: [0.21, 0.2, 0.17], skin: [0.52, 0.49, 0.42] },
  weeper:  { h: 1.62, hunch: 0.2, armR: 0.035, legR: 0.05, torsoW: 0.3, torsoD: 0.17, head: 0.1, shirt: [0.78, 0.76, 0.72], pants: [0.78, 0.76, 0.72], skin: [0.85, 0.84, 0.86], dress: true },
};

/**
 * Draw one infected. e: { k, rx, ry, rz, ra (yaw), st (state code), walk, speed, seed, atk (time of last swing), hp (0-9), rage }
 * state codes: 0 idle, 1 run, 2 attack, 3 stunned, 4 airborne, 5 pinning, 6 sitting, 7 enraged, 8 wind-up, 9 fleeing
 */
export function drawInfected(R, e, t, o = {}) {
  return drawInfectedBody(R, { ...e, atk: e.atk != null && e.atk > -9 ? t - e.atk : 9 }, t, o);
}
export function drawInfectedOld(R, e, t, o = {}) {
  const L = LOOK[e.k] || LOOK.common, s = e.seed || 0.5, idx = Math.floor(s * 997);
  const skin = L.skin || SKIN[idx % SKIN.length], shirt = L.shirt === undefined ? SHIRT[(idx >> 2) % SHIRT.length] : L.shirt, pants = L.pants || PANTS[(idx >> 4) % PANTS.length];
  const ghost = o.ghost ? 0.35 : 1, sc = L.h / 1.74 * (0.94 + s * 0.1);
  const yaw = e.ra, cy = Math.cos(yaw), sy = Math.sin(yaw);
  const st = e.st, run = st === 1 || st === 7 || st === 9, sp = clamp((e.speed || 0) / 6, 0, 1.3);
  // pose parameters
  let hunch = L.hunch, crouch = 0, phase = (e.walk || 0) * 1.1, armF = run ? 0.9 : 0.35, swing = 0;
  if (e.k === 'lurker' && (st !== 4 && st !== 5)) { crouch = 0.42; hunch = 0.75; }
  if (st === 5) { crouch = e.k === 'lurker' ? 0.5 : 0; hunch = e.k === 'lurker' ? 0.9 : hunch; }
  if (st === 6) { crouch = 0.62; hunch = 0.95; }
  if (st === 3) { hunch -= 0.35; }
  const sinceAtk = t - (e.atk || -9);
  if (sinceAtk < 0.45) swing = Math.sin(sinceAtk / 0.45 * Math.PI);
  if (st === 2) swing = Math.max(swing, 0.5 + 0.5 * Math.sin(t * 9 + s * 6));
  if (st === 8) swing = Math.min(1, (t % 1.1) / 0.9);
  // local -> world (x right, y up, z forward towards the facing direction)
  const W = (lx, ly, lz) => [e.rx + cy * lx - sy * lz, e.ry + ly, e.rz - sy * lx - cy * lz];
  const hipY = (0.92 - crouch * 0.5) * sc, legLen = 0.92 * sc;
  const shoulderY = hipY + 0.55 * sc * (1 - hunch * 0.18), fwd = hunch * 0.32 * sc;
  const lean = st === 4 ? 0.9 : 0;
  const col = (c, k = 1) => c.map(v => v * k);
  const draw = (fn) => fn();
  R.texture('plain');
  // ---- legs
  for (const side of [-1, 1]) {
    const ph = phase + (side > 0 ? Math.PI : 0), stride = run ? 0.42 * sp : 0.18 * sp;
    const footZ = Math.sin(ph) * stride * sc + (st === 6 ? 0.35 * side * 0 : 0), lift = Math.max(0, Math.cos(ph)) * (run ? 0.18 : 0.08) * sp;
    const hip = W(side * L.torsoW * 0.3, hipY, 0);
    let foot = W(side * (L.torsoW * 0.32 + (st === 6 ? 0.18 : 0)), lift + 0.06, footZ + (st === 6 ? 0.35 : 0) + (crouch * 0.1));
    if (st === 4) foot = W(side * 0.2, hipY - 0.25, -0.5);
    const kneeOut = crouch > 0.3 ? 0.42 : 0.18;
    const knee = W(side * L.torsoW * 0.32, (hipY + foot[1] - e.ry) / 2 + 0.02, (footZ + (st === 6 ? 0.35 : 0)) * 0.5 + kneeOut * sc);
    R.limb(hip[0], hip[1], hip[2], knee[0], knee[1], knee[2], L.legR * sc, pants);
    R.limb(knee[0], knee[1], knee[2], foot[0], foot[1], foot[2], L.legR * 0.85 * sc, pants);
    R.sphere(foot[0], foot[1] - 0.02, foot[2], 0.06 * sc, 0.05 * sc, 0.11 * sc, L.dress ? skin : [0.12, 0.1, 0.09], 0, ghost, 0, yaw);
  }
  // ---- torso
  const chest = W(0, shoulderY - 0.12 * sc, fwd * 0.7 + lean * 0.3), belly = W(0, hipY + 0.12 * sc, fwd * 0.15);
  if (L.fat) {
    R.sphere(belly[0], belly[1] + 0.2 * sc, belly[2], L.torsoW * 0.55 * sc, 0.55 * sc, L.torsoD * 0.55 * sc, shirt, 0, ghost, 0, yaw);
    for (let i = 0; i < 5; i++) { const a = s * 30 + i * 1.7, b = W(Math.cos(a) * 0.42 * sc, hipY + (0.25 + (i % 3) * 0.18) * sc, Math.sin(a) * 0.32 * sc + 0.1); R.sphere(b[0], b[1], b[2], 0.1 * sc, 0.09 * sc, 0.1 * sc, mix(skin, [0.8, 0.7, 0.3], 0.5), 0.05, ghost); }
  } else if (L.brute) {
    R.sphere(chest[0], chest[1], chest[2], L.torsoW * 0.5 * sc, 0.48 * sc, L.torsoD * 0.55 * sc, skin, 0, ghost, 0, yaw);
    R.sphere(belly[0], belly[1] + 0.1, belly[2], L.torsoW * 0.36 * sc, 0.36 * sc, L.torsoD * 0.45 * sc, col(skin, 0.9), 0, ghost, 0, yaw);
    const hump = W(0, shoulderY + 0.08 * sc, fwd * 0.2 - 0.18); R.sphere(hump[0], hump[1], hump[2], 0.45 * sc, 0.3 * sc, 0.32 * sc, col(skin, 0.85), 0, ghost);
  } else {
    R.limb(belly[0], belly[1], belly[2], chest[0], chest[1], chest[2], L.torsoW * 0.42 * sc, shirt || skin);
    if (L.dress) { const d0 = W(0, hipY * 0.5, 0.05); R.tube(d0[0], d0[1], d0[2], belly[0], belly[1], belly[2], 0.28 * sc, 0.16 * sc, shirt, 0, 0, ghost); }
    if (shirt && hash(idx) < 0.6) { const bl = W(0.05, shoulderY - 0.2 * sc, fwd * 0.7 + 0.14 * sc); R.sphere(bl[0], bl[1], bl[2], 0.09 * sc, 0.12 * sc, 0.03, BLOOD, 0, ghost * 0.9, 0, yaw); }
  }
  if (L.hood) { const hd = W(0, shoulderY + 0.05 * sc, fwd + 0.02); R.sphere(hd[0], hd[1], hd[2], 0.21 * sc, 0.2 * sc, 0.2 * sc, L.hood, 0, ghost, 0, yaw); }
  if (L.growth) for (let i = 0; i < 6; i++) { const a = i * 1.3 + s * 4, g = W(Math.cos(a) * 0.16 * sc, shoulderY - 0.05 * sc - i * 0.09 * sc, fwd * 0.6 + Math.sin(a) * 0.1 * sc); R.sphere(g[0], g[1], g[2], (0.06 + (i % 2) * 0.03) * sc, 0.06 * sc, 0.06 * sc, L.growth, 0.1, ghost); }
  // ---- head
  const neck = W(0, shoulderY + (L.k === 'tether' ? 0.2 : 0.06) * sc, fwd + 0.05 + lean * 0.4);
  const headP = W(0, shoulderY + (e.k === 'tether' ? 0.32 : 0.16) * sc + (L.brute ? -0.12 : 0), fwd + 0.1 * sc + lean * 0.45 + (L.brute ? 0.25 : 0));
  if (e.k === 'tether') R.limb(neck[0], neck[1] - 0.05, neck[2], headP[0], headP[1], headP[2], 0.045 * sc, skin);
  const hr = L.head * sc;
  R.sphere(headP[0], headP[1], headP[2], hr * 0.95, hr * 1.12, hr, skin, 0, ghost, 0, yaw);
  if (!L.hood) { const hair = W(0, (headP[1] - e.ry) + hr * 0.45, fwd + 0.1 * sc + lean * 0.45 - 0.02); if (!L.brute) R.sphere(hair[0], hair[1], hair[2], hr * 0.98, hr * 0.62, hr * 1.02, e.k === 'weeper' ? [0.85, 0.85, 0.82] : [0.12, 0.1, 0.08], 0, ghost, 0, yaw); }
  if (e.k === 'weeper') for (const side of [-1, 1]) { const h = W(side * 0.07, (headP[1] - e.ry) - 0.25 * sc, fwd + 0.12 * sc); R.limb(headP[0] + side * 0.07 * cy, headP[1] - 0.02, headP[2] - side * 0.07 * sy, h[0], h[1], h[2], 0.04, [0.85, 0.85, 0.82]); }
  // eyes: dull for commons, glowing for specials (red for an angry Weeper / the Brute)
  const eyeC = e.k === 'common' ? [0.75, 0.7, 0.55] : e.k === 'spitter' ? L.glow : (e.k === 'brute' || st === 7) ? [1, 0.15, 0.1] : e.k === 'weeper' ? [1, 0.6, 0.4] : [0.95, 0.85, 0.3];
  const emis = e.k === 'common' ? 0.2 : 0.9;
  for (const side of [-1, 1]) { const ep = W(side * hr * 0.38, (headP[1] - e.ry) + hr * 0.15, fwd + 0.1 * sc + lean * 0.45 + hr * 0.85 + (L.brute ? 0.25 : 0)); R.sphere(ep[0], ep[1], ep[2], hr * 0.16, hr * 0.12, hr * 0.08, eyeC, emis, ghost); }
  if (e.k === 'spitter') { const j = W(0, (headP[1] - e.ry) - hr * 0.7, fwd + 0.1 * sc + hr * 0.6); R.sphere(j[0], j[1], j[2], hr * 0.55, hr * 0.7, hr * 0.5, L.glow, 0.8, ghost); }
  if (e.k === 'bloater') { const j = W(0, (headP[1] - e.ry) - hr * 0.9, fwd + 0.1 * sc + hr * 0.3); R.sphere(j[0], j[1], j[2], hr * 1.05, hr * 0.6, hr * 0.9, col(skin, 0.95), 0, ghost); }
  // ---- arms
  for (const side of [-1, 1]) {
    const sh = W(side * L.torsoW * 0.5 * sc * (L.brute ? 0.85 : 1.05), shoulderY - (L.brute ? 0.05 : 0), fwd * 0.9 + lean * 0.3);
    const ph = phase + (side > 0 ? 0 : Math.PI);
    const reach = (run ? armF : 0.3) + swing * (side > 0 ? 0.6 : 0.35);
    const armLen = (L.brute ? 1.05 : e.k === 'tether' ? 0.82 : 0.66) * sc;
    let hz = reach * armLen + Math.sin(ph) * 0.08 * sp, hy = -armLen * (1 - reach * 0.75) + swing * 0.35 * sc, hx = side * (L.torsoW * 0.5 * sc + 0.05);
    if (st === 6) { hz = 0.18; hy = -armLen * 0.35; hx = side * 0.12; }                               // the Weeper hides her face in her hands
    if (st === 5 && e.k === 'lurker') { hz = 0.45 + Math.sin(t * 16 + side) * 0.18; hy = -0.45; }       // slashing
    if (st === 4) { hz = armLen; hy = 0.1; }
    if (st === 8) { hz = -0.2; hy = armLen * 0.9; }                                                     // rock held over the head
    const hand = W(hx, (sh[1] - e.ry) + hy, (fwd * 0.9) + hz);
    const elbow = W(side * (L.torsoW * 0.55 * sc + 0.08), (sh[1] - e.ry + (hand[1] - e.ry)) / 2 - 0.05, ((fwd * 0.9) + hz) * 0.45 - 0.08);
    R.limb(sh[0], sh[1], sh[2], elbow[0], elbow[1], elbow[2], L.armR * sc * (L.brute ? 1.15 : 1), shirt && !L.brute && hash(idx + side) < 0.7 ? shirt : skin);
    R.limb(elbow[0], elbow[1], elbow[2], hand[0], hand[1], hand[2], L.armR * 0.85 * sc, skin);
    R.sphere(hand[0], hand[1], hand[2], (L.brute ? 0.16 : 0.055) * sc, (L.brute ? 0.14 : 0.05) * sc, (L.brute ? 0.16 : 0.07) * sc, skin, 0, ghost, 0, yaw);
    if (e.k === 'weeper') for (let f = -1; f <= 1; f++) { const c = W(hx + f * 0.025, (hand[1] - e.ry) - 0.03, hz + 0.12 + (fwd * 0.9)); R.limb(hand[0], hand[1], hand[2], c[0], c[1], c[2], 0.008, [0.9, 0.9, 0.85]); }
    if (L.brute && side > 0 && st === 8) R.rbox(hand[0] - side * 0.55 * cy, hand[1] + 0.25, hand[2] + side * 0.55 * sy, 0.75, 0.6, 0.65, yaw + 0.4, 0.3, [0.5, 0.48, 0.45], 0.12);
  }
  return headP;
}

/** One of the bodies that were here before you (client/gorescape.js): it has settled, doesn't sink, and its blood is part of the map. */
export function drawBody(R, b, t) { return drawInfectedBody(R, { k: b.k, rx: b.rx, ry: b.ry, rz: b.rz, ra: b.yaw, st: 0, walk: 0, speed: 0, seed: b.seed, pc: b.pc }, t, { batch: true, corpse: { t0: t - 5, hs: b.hs, still: true } }); }
/** A body on the ground (kind code k, seed, yaw) that sinks away after a while. */
export function drawCorpse(R, c, t) {
  return drawInfectedBody(R, { k: c.k, rx: c.x, ry: c.y - Math.max(0, t - c.t0 - 10) * 0.22, rz: c.z, ra: c.yaw, st: 0, walk: 0, speed: 0, seed: c.seed, pc: c.pc ||= {} }, t, { batch: true, corpse: { t0: c.t0, hs: c.hs, fire: c.fire, fz: c.fz, rag: c.rag } });
}
export function drawCorpseOld(R, c, t) {
  const age = t - c.t0, L = LOOK[c.k] || LOOK.common, sc = L.h / 1.74, sink = age > 9 ? (age - 9) * 0.25 : 0, fall = clamp(age / 0.45, 0, 1);
  const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), idx = Math.floor(c.seed * 997);
  const skin = L.skin || SKIN[idx % SKIN.length], shirt = L.shirt === undefined ? SHIRT[(idx >> 2) % SHIRT.length] : (L.shirt || skin), pants = L.pants || PANTS[(idx >> 4) % PANTS.length];
  const burnt = c.fire ? 0.35 : 1, tone = (a) => a.map(v => v * burnt);
  const W = (lx, ly, lz) => [c.x + cy * lx - sy * lz, c.y + ly - sink, c.z - sy * lx - cy * lz];
  const up = 1 - fall;
  const hip = W(0, 0.15 + up * 0.75 * sc, 0), chest = W(0, 0.18 + up * 1.3 * sc, -0.55 * sc * fall);
  if (L.fat) R.sphere((hip[0] + chest[0]) / 2, hip[1] + 0.2, (hip[2] + chest[2]) / 2, 0.5 * sc, 0.38, 0.5 * sc, tone(shirt), 0, 1, 0, c.yaw);
  else R.limb(hip[0], hip[1], hip[2], chest[0], chest[1], chest[2], L.torsoW * 0.42 * sc * (L.brute ? 0.7 : 1), tone(shirt));
  if (!c.hs) { const h = W(0, 0.14 + up * 1.55 * sc, -0.78 * sc * fall); R.sphere(h[0], h[1], h[2], L.head * sc, L.head * sc, L.head * sc, tone(skin)); }
  for (const side of [-1, 1]) {
    const a = c.seed * 10 + side; const hand = W(side * (0.35 + Math.sin(a) * 0.15) * sc, 0.08, -0.45 * sc * fall + Math.cos(a) * 0.2);
    const sh = W(side * 0.18 * sc, chest[1] - c.y + 0.02, -0.5 * sc * fall);
    R.limb(sh[0], sh[1], sh[2], hand[0], hand[1], hand[2], L.armR * sc, tone(skin));
    const foot = W(side * (0.2 + Math.cos(a) * 0.1) * sc, 0.07, 0.85 * sc * fall + 0.05);
    R.limb(hip[0], hip[1], hip[2], foot[0], foot[1], foot[2], L.legR * sc, tone(pants));
  }
  if (!c.fire && age < 12) R.sphere(c.x, c.y + 0.012 - sink * 0.1, c.z, 0.3 + Math.min(0.45, age * 0.12), 0.006, 0.28 + Math.min(0.4, age * 0.1), BLOOD, 0, 0.7);
}

/** Outbreak pickups: medkit, pills, throwables (weapons and ammo are drawn by items.js). Returns false for kinds it doesn't know. */
export function drawObItem(R, kind, x, y, z, spin, t) {
  const cs = Math.cos(spin), sn = Math.sin(spin);
  if (kind === 'medkit') {                                                                       // a canvas first-aid bag that has been carried about for weeks: dark, faded, dirty red, nothing about it shines
    const at = (u, h, v) => [x + cs * u + sn * v, y + h, z - sn * u + cs * v], b = (u, h, v, sx, sy, sz, c, r = 0.008, a = 0) => { const q = at(u, h, v); R.rbox(q[0], q[1], q[2], sx, sy, sz, spin + a, 0, c, r, 0, 1, 0.02); }, red = [0.128, 0.036, 0.031], worn = [0.092, 0.029, 0.026], strap = [0.052, 0.047, 0.041], pale = [0.27, 0.255, 0.225];
    R.texture('fabric', 2); b(0, 0, 0, 0.42, 0.14, 0.3, red, 0.035); b(0, -0.045, 0, 0.428, 0.05, 0.308, worn, 0.02); b(0, 0.02, 0.155, 0.30, 0.085, 0.03, worn, 0.015);                                   // the pocket in front
    for (const u of [-0.13, 0.13]) { b(u, 0.072, 0, 0.032, 0.008, 0.30, strap); b(u, 0.0, 0.151, 0.032, 0.14, 0.008, strap); } b(0, 0.088, -0.125, 0.15, 0.018, 0.026, strap, 0.008); R.texture('plain');
    b(0, 0.074, -0.02, 0.12, 0.006, 0.034, pale, 0.002, 0.03); b(0, 0.074, -0.02, 0.034, 0.006, 0.12, pale, 0.002, 0.03); b(0.045, 0.075, 0.07, 0.07, 0.004, 0.05, [0.060, 0.024, 0.020], 0.002, 0.5); for (const u of [-0.13, 0.13]) b(u, 0.035, 0.158, 0.038, 0.022, 0.006, [0.20, 0.19, 0.17], 0.003);      // a faded cross, a stain, dull buckles
    return true;
  }
  if (kind === 'pills') {
    R.tube(x, y - 0.07, z, x, y + 0.06, z, 0.045, 0.045, [0.95, 0.75, 0.2], 0.2, 0, 0.92);
    R.tube(x, y + 0.06, z, x, y + 0.1, z, 0.048, 0.048, [0.95, 0.95, 0.95], 0.2);
    R.rbox(x, y - 0.005, z, 0.093, 0.07, 0.093, spin, 0, [0.95, 0.95, 0.92], 0.04);
    return true;
  }
  if (kind === 'pipe') { drawThrowable(R, kind, [x, y + 0.01, z], [0, 1, 0, cs, 0, -sn, -sn, 0, -cs], t); return true; }                 // lying on its side
  if (kind === 'molotov' || kind === 'bile') { drawThrowable(R, kind, [x, y + (kind === 'bile' ? 0.06 : 0.1), z], [cs, 0, -sn, 0, 1, 0, sn, 0, cs], t); return true; }
  return false;
}

/** Dynamic map pieces while they are closed. */
export function drawDyn(R, d, t) {
  const b = d.box, w = b.x1 - b.x0, dd = b.z1 - b.z0, h = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, alongX = w > dd, thin = Math.min(w, dd), size = (l, h2, th) => alongX ? [l, h2, th] : [th, h2, l];      // size: length, height, thickness, whichever way the piece faces
  if (d.kind === 'barricade') {
    const n = Math.max(3, Math.round(h / 0.38));
    for (let i = 0; i < n; i++) {
      const y = b.y0 + (i + 0.5) * h / n, tilt = (hash(i * 7 + w * 13) - 0.5) * 0.25;
      R.rbox(cx, y, cz, alongX ? w * 1.04 : thin * 0.7, h / n * 0.78, alongX ? thin * 0.7 : dd * 1.04, 0, 0, [0.42 - i % 2 * 0.06, 0.3 - i % 2 * 0.04, 0.18], 0.02, 0, 1, 0, tilt);
    }
    for (const s of [-0.4, 0.4]) R.rbox(cx + (alongX ? s * w : 0), b.y0 + h / 2, cz + (alongX ? 0 : s * dd), alongX ? 0.16 : thin * 0.9, h, alongX ? thin * 0.9 : 0.16, 0, 0, [0.3, 0.2, 0.12], 0.02);
    R.rbox(cx, b.y0 + 0.35, cz, alongX ? w * 0.5 : 1.2, 0.7, alongX ? 1.2 : dd * 0.5, 0.3, 0, [0.2, 0.2, 0.22], 0.15);                       // rubble / a wrecked car door at the foot
  } else if (d.kind === 'gate') {
    const n = Math.round(h / 0.16);
    for (let i = 0; i < n; i++) R.rbox(cx, b.y0 + (i + 0.5) * h / n, cz, alongX ? w : thin * 0.6, h / n * 0.86, alongX ? thin * 0.6 : dd, 0, 0, i % 2 ? [0.4, 0.42, 0.45] : [0.32, 0.34, 0.37], 0.01, 0, 1, 0.5);
    for (let i = 0; i < 6; i++) { const f = i / 5 - 0.5; R.rbox(cx + (alongX ? f * w * 0.9 : 0), b.y0 + 0.25, cz + (alongX ? 0 : f * dd * 0.9), 0.3, 0.08, 0.3, 0, 0, i % 2 ? [0.95, 0.75, 0.1] : [0.08, 0.08, 0.08], 0.01); }
  } else if (d.kind === 'safedoor') {
    // two steel leaves; `open` 0..1 swings them into the safe room (`into` = +1 / -1 along the thin axis), `locked` lights the lock red and drops the bar
    const k = d.open || 0, W2 = w / 2, half = alongX ? w / 2 : dd / 2, red = [0.42, 0.07, 0.05], steel = [0.3, 0.31, 0.33], into = d.into || 1;
    for (const s of [-1, 1]) {
      const a = k * 1.75 * -s * into * (alongX ? 1 : -1), hx = alongX ? cx + s * half : cx, hz = alongX ? cz : cz + s * half, base = alongX ? 0 : Math.PI / 2, yaw = base + a, c = Math.cos(yaw), sn = Math.sin(yaw), dir = alongX ? -s : s;          // hinge on the outer edge
      const at = (u, y, v) => [hx + c * u * dir + sn * v, b.y0 + y, hz - sn * u * dir + c * v], bx = (u, y, v, sx, sy, sz, col, r = 0.015, sp = 0.35) => { const q = at(u, y, v); R.rbox(q[0], q[1], q[2], sx, sy, sz, yaw, 0, col, r, 0, 1, sp); };
      R.texture('metal', 1); bx(half / 2, h / 2, 0, half - 0.03, h - 0.04, 0.09, red); R.texture('plain');
      for (const y of [0.12, h / 2 - 0.1, h - 0.14]) bx(half / 2, y, 0, half - 0.03, 0.12, 0.13, steel); for (const u of [0.07, half - 0.09]) bx(u, h / 2, 0, 0.12, h - 0.06, 0.13, steel);
      bx(half / 2, h * 0.74, 0, half * 0.5, 0.3, 0.115, [0.03, 0.035, 0.04], 0.01, 1); for (let i = 0; i < 4; i++) bx(half * (0.32 + i * 0.12), h * 0.74, 0, 0.022, 0.32, 0.135, steel, 0.008);                        // barred window
      for (const y of [0.35, h - 0.4]) bx(0.02, y, 0, 0.07, 0.2, 0.17, [0.2, 0.2, 0.22], 0.03); for (const v of [-0.1, 0.1]) bx(half - 0.16, h * 0.42, v, 0.035, 0.26, 0.035, [0.6, 0.6, 0.58], 0.015, 1);
      for (const v of [-0.075, 0.075]) { const q = at(half - 0.16, h * 0.58, v); R.sphere(q[0], q[1], q[2], 0.032, 0.032, 0.02, d.locked ? [1, 0.1, 0.06] : [0.15, 1, 0.3], 1); }
    }
    if (d.locked && k < 0.05) R.rbox(cx + (alongX ? 0 : into * 0.13), b.y0 + h * 0.5, cz + (alongX ? into * 0.13 : 0), alongX ? w * 0.72 : 0.06, 0.1, alongX ? 0.06 : dd * 0.72, 0, 0, [0.62, 0.5, 0.12], 0.02, 0, 1, 0.6);
  } else if (d.kind === 'closet') {
    // a rescue room: two worn green steel leaves in a frame, a white cross, and a length of timber pushed through both handles. d.out: which side people come from (+1 / -1 along the thin way), d.bar: how far the bar is off (0-1), d.open: how far the leaves have swung in
    const L = alongX ? w : dd, green = [0.13, 0.19, 0.15], steel = [0.20, 0.21, 0.22], side = d.out || 1, open = d.open || 0, k = d.bar || 0, right = alongX ? side : -side;
    const put = (x, y, z, l, h2, th, yaw, col, rad, sp, tilt) => R.rbox(x, y, z, l, h2, th, yaw, 0, col, rad, 0, 1, sp, tilt), base = alongX ? 0 : Math.PI / 2, fix = (u, y, v, l, h2, th, col) => { const z = size(l, h2, th); R.rbox(alongX ? cx + u : cx + v, b.y0 + y, alongX ? cz + v : cz + u, z[0], z[1], z[2], 0, 0, col, 0.01, 0, 1, 0.2); };
    R.texture('metal', 1); for (const e of [-1, 1]) fix(e * (L / 2 - 0.05), h / 2, 0, 0.1, h, 0.2, steel); fix(0, h - 0.05, 0, L, 0.1, 0.2, steel);
    for (const e of [-1, 1]) {                                                                         // each leaf in its own frame: q metres from the hinge, v towards the street
      const half = L / 2 - 0.1, a = open * 1.62, c = Math.cos(a), sn = Math.sin(a), hu = e * (L / 2 - 0.1), at = (q, v) => { const u = hu - e * (q * c - v * sn * 0), o = side * (v * c - q * sn); return alongX ? [cx + u - e * v * sn, cz + o] : [cx + o, cz + u - e * v * sn]; }, yaw = base + (alongX ? -1 : 1) * e * side * a;
      const bx = (q, y, v, l, h2, th, col, rad = 0.01, sp = 0.2, tilt = 0) => { const p = at(q, v); put(p[0], b.y0 + y, p[1], l, h2, th, yaw, col, rad, sp, tilt); };
      R.texture('metal', 1); bx(half / 2, h / 2 - 0.04, 0, half - 0.02, h - 0.1, 0.07, green); for (const v of [-1, 1]) { bx(half / 2, h * 0.71, v * 0.045, half - 0.34, h * 0.34, 0.03, green.map(q => q * 0.72)); bx(half / 2, 0.17, v * 0.045, half - 0.08, 0.26, 0.03, steel); } bx(half - 0.012, h * 0.5, 0, 0.024, h - 0.12, 0.085, steel); R.texture('plain');
      for (const v of [-1, 1]) { bx(half - 0.17, 1.14, v * 0.168, 0.032, 0.36, 0.030, [0.42, 0.42, 0.40], 0.013, 0.9); for (const y of [-0.16, 0.16]) bx(half - 0.17, 1.14 + y, v * 0.105, 0.030, 0.030, 0.135, [0.34, 0.34, 0.33], 0.008, 0.8); bx(half - 0.17, 1.14, v * 0.040, 0.075, 0.44, 0.012, [0.25, 0.25, 0.25], 0.004, 0.6); }      // a pull handle standing off the door on two stubs: the bar goes behind it
      if (e < 0) for (const v of [-1, 1]) { bx(half / 2, h * 0.71, v * 0.066, 0.42, 0.12, 0.012, [0.62, 0.62, 0.57], 0.004); bx(half / 2, h * 0.71, v * 0.066, 0.12, 0.42, 0.012, [0.62, 0.62, 0.57], 0.004); }
    }
    { const q = barAt(k), u = right * q.x, v = side * q.v, tl = (k > 0 ? q.tip : 0.022) * right, lie = k >= 1, z = [BAR.len, 0.092, 0.046], wood = [0.23, 0.155, 0.085]; R.texture('wood', 0.3);
      const yaw = base + (lie ? 0.35 : 0.9 * Math.max(0, k - 0.84)), y = lie ? 0.03 : BAR.y + q.y; put(alongX ? cx + u : cx + v, b.y0 + Math.max(0.03, y), alongX ? cz + v : cz + u, z[0], lie ? z[2] : z[1], lie ? z[1] : z[2], yaw, wood, 0.008, 0.06, lie ? 0 : tl); R.texture('plain'); }
  }
}

/** Alarm panel (crescendo) and the radio (finale). on: 0 idle, 1 running, 2 done */
export function drawPanel(R, p, kind, on, t) {
  if (kind === 'radio') {
    R.rbox(p.x, p.y - 0.15, p.z, 0.55, 0.32, 0.36, 0.3, 0, [0.28, 0.3, 0.26], 0.03, 0, 1, 0.3);
    R.tube(p.x + 0.18, p.y, p.z, p.x + 0.22, p.y + 0.9, p.z + 0.05, 0.008, 0.005, [0.6, 0.6, 0.62], 0.7);
    R.sphere(p.x - 0.12, p.y - 0.05, p.z + 0.17, 0.03, 0.03, 0.01, on ? [0.3, 1, 0.4] : [1, 0.6, 0.1], Math.sin(t * (on ? 10 : 3)) > 0 ? 1 : 0.3);
    return;
  }
  R.rbox(p.x, p.y, p.z, 0.4, 0.6, 0.12, 0, 0, [0.22, 0.24, 0.27], 0.02, 0, 1, 0.4);
  R.rbox(p.x, p.y + 0.12, p.z, 0.16, 0.16, 0.16, 0, 0, on === 2 ? [0.2, 0.9, 0.3] : [0.95, 0.15, 0.1], 0.04, on === 1 ? (Math.sin(t * 12) > 0 ? 1 : 0.2) : 0.7);
  R.rbox(p.x, p.y - 0.15, p.z, 0.3, 0.06, 0.14, 0, 0, [0.95, 0.75, 0.1], 0.01);
}

/** First-person infected claws (Versus). swing: 0..1 */
export function drawClaws(R, cls, t, swing, sp, lead = 1) {
  if (cls === 'vanguard') for (const q of [-1, 1]) { const b = Math.sin(t * 7 + q) * 0.01 * sp, z = -0.62 - swing * 0.28; R.texture('skin', 1); R.sphere(q * 0.36, -0.34 + b, z, 0.30, 0.40, 0.05, [0.33, 0.29, 0.2], 0, 1, 0.25); for (let i = 0; i < 5; i++) R.sphere(q * (0.18 + (i * 7 % 5) * 0.09), -0.12 - (i * 3 % 5) * 0.09 + b, z + 0.045, 0.03, 0.025, 0.012, [0.14, 0.04, 0.03], 0, 1, 0.5); R.texture('plain'); }      // the backs of his own shields
  const L = LOOK[cls] || LOOK.common, skin = (L.skin || [0.55, 0.58, 0.5]).map(v => v * 0.62), big = cls === 'brute' ? 1.75 : cls === 'rammer' || cls === 'bloater' || cls === 'vanguard' ? 1.3 : 1, dark = skin.map(v => v * 0.55), nail = cls === 'weeper' ? [0.9, 0.9, 0.85] : [0.16, 0.12, 0.09], sleeve = cls === 'lurker' ? L.hood : cls === 'tether' || cls === 'spitter' || cls === 'bloater' ? L.shirt : null;
  for (const side of [-1, 1]) {
    // each arm runs from an elbow below the picture to a hand in front; a swipe goes up and across, the arms take turns
    const sw = Math.max(0, Math.min(1, swing * (side === lead ? 1.1 : 0.28))), bob = Math.sin(t * 8 + side) * 0.012 * sp, br = Math.sin(t * 1.6 + side) * 0.006;
    const el = [side * (0.34 + 0.06 * (big - 1)) - side * sw * 0.05, -0.5 + sw * 0.08, -0.22], h = [side * (0.2 + 0.05 * (big - 1)) - side * sw * 0.27, -0.17 + sw * 0.13 + bob + br, -0.52 - sw * 0.2];
    const d = [h[0] - el[0], h[1] - el[1], h[2] - el[2]], l = Math.hypot(...d), u = d.map(v => v / l), at = (k) => [el[0] + d[0] * k, el[1] + d[1] * k, el[2] + d[2] * k], w = at(1);
    R.texture('skin', 1); { const m = at(0.45), e0 = at(-0.6); R.tube(e0[0], e0[1], e0[2], m[0], m[1], m[2], 0.062 * big, 0.052 * big, skin, 0); R.tube(m[0], m[1], m[2], w[0], w[1], w[2], 0.052 * big, 0.031 * big, skin, 0); R.sphere(m[0], m[1], m[2], 0.052 * big, 0.052 * big, 0.052 * big, skin); }
    if (sleeve) { const e0 = at(-0.6), m = at(0.55); R.texture('fabric', 2); R.tube(e0[0], e0[1], e0[2], m[0], m[1], m[2], 0.078 * big, 0.064 * big, sleeve, 0); R.texture('skin', 1); }
    // a flat palm facing away and long fingers reaching up and forward, hooked at the tips; they close as the swipe lands
    const curl = sw, cw = (v) => Math.hypot(...v) || 1, F = [-side * (0.12 + sw * 0.5), 0.5 - sw * 0.62, -1], fl = cw(F), f3 = F.map(v => v / fl), X = [-f3[2], 0, f3[0]], xl = cw(X), x3 = X.map(v => v / xl), n3 = [x3[1] * f3[2] - x3[2] * f3[1], x3[2] * f3[0] - x3[0] * f3[2], x3[0] * f3[1] - x3[1] * f3[0]];
    const P = (x, n, f) => [w[0] + (x3[0] * x + n3[0] * n + f3[0] * f) * big, w[1] + (x3[1] * x + n3[1] * n + f3[1] * f) * big, w[2] + (x3[2] * x + n3[2] * n + f3[2] * f) * big];
    R.sphere(...w, 0.031 * big, 0.031 * big, 0.031 * big, skin);
    for (let k = 0; k < 4; k++) { const x = (k - 1.5) * 0.0185; R.tube(...P(x * 0.55, 0, -0.008), ...P(x, 0, 0.078), 0.017 * big, 0.0135 * big, skin, 0); R.sphere(...P(x, 0.002, 0.08), 0.0142 * big, 0.0142 * big, 0.0142 * big, k % 2 ? skin : dark); }
    for (let f = 0; f < 5; f++) {
      const th = f === 4, x0 = th ? -side * 0.03 : (f - 1.5) * 0.0195, sp0 = th ? -side * 0.95 : (f - 1.5) * 0.17, ln = th ? 0.8 : [0.88, 1, 0.96, 0.78][f], j = [P(x0, 0, th ? 0.02 : 0.08)]; let x = x0, n = 0, z = th ? 0.02 : 0.08, bend = 0.05 + curl * 0.35;
      for (const l2 of [0.047, 0.036, 0.034]) { bend += -0.42 - curl * 0.28; x += Math.sin(sp0) * l2 * ln * Math.cos(bend); n += Math.sin(bend) * l2 * ln; z += Math.cos(sp0) * l2 * ln * Math.cos(bend); j.push(P(x, n, z)); }
      const r = (th ? 1.12 : 1) * big; R.tube(...j[0], ...j[1], 0.0122 * r, 0.0102 * r, skin, 0); R.sphere(...j[1], 0.0112 * r, 0.0112 * r, 0.0112 * r, dark); R.tube(...j[1], ...j[2], 0.0102 * r, 0.0086 * r, skin, 0); R.sphere(...j[2], 0.0092 * r, 0.0092 * r, 0.0092 * r, dark); R.tube(...j[2], ...j[3], 0.0082 * r, 0.0018 * r, nail, 0, 0);
    }
    R.texture('plain'); const s = at(0.86); R.sphere(s[0], s[1] + 0.012 * big, s[2], 0.034 * big, 0.022 * big, 0.05 * big, BLOOD, 0, 1, 0.6);
  }
}
