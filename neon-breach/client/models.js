// Skinned characters built in Blender (art/infected.py): loads client/models/*, poses a 17-bone skeleton from the
// server state and draws it with the world's own lighting. Until a model has arrived (or if it can't be loaded)
// draw() returns null and the caller falls back to the old procedural body.
//
// Files per model: .bin (two levels of detail, 20-byte vertices), .c.webp colour, .n.webp object-space normals,
// .m.webp masks (R = how much the per-zombie tint applies, G = wet/shiny, B = glows).

import { twoBone, aimPitch, share } from './kinematics.js';
import { RIP, RAKE, fists } from './rip.js';
import { manner, TREAD } from './manners.js';
import { LIVE, family } from '../shared/tuning.js';
import { ragPose } from './ragdoll.js';
import { jumpPose, landing } from './jumps.js';
import { strike } from './attacks.js';
import { live, plant, STILL } from './life.js';
const BONES = 17, PEL = 0, SPI = 1, CHE = 2, NEC = 3, HEA = 4, ARM = [[5, 6, 7], [8, 9, 10]], LEG = [[11, 12, 13], [14, 15, 16]];
const KINDS = { common: ['common_a', 'common_b', 'common_c', 'common_d'], lurker: ['lurker'], tether: ['tether'], bloater: ['bloater'], spitter: ['spitter'], brute: ['brute'], weeper: ['weeper'], rammer: ['rammer'], crawler: ['crawler'], vanguard: ['vanguard'], spider: ['spider'], clown: ['clown'], cop: ['cop'], coach: ['coach'] };

// ---------------------------------------------------------------- small vector / matrix kit (3x3 column-major)
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mul = (A, B) => { const o = new Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = A[r] * B[c * 3] + A[3 + r] * B[c * 3 + 1] + A[6 + r] * B[c * 3 + 2]; return o; };
const mulT = (A, B) => { const o = new Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = A[r] * B[c] + A[3 + r] * B[3 + c] + A[6 + r] * B[6 + c]; return o; };   // A * transpose(B)
const app = (M, v) => [M[0] * v[0] + M[3] * v[1] + M[6] * v[2], M[1] * v[0] + M[4] * v[1] + M[7] * v[2], M[2] * v[0] + M[5] * v[1] + M[8] * v[2]];
/** Rotation: yaw about y, then pitch about the character's right axis, then roll. */
export const kit = () => ({ sub, add, dot, cross, len, unit, mul, mulT, app, ypr, frame, pack, zh, ease, mix, NAMES, BONES });
export const ypr = (y, p, r = 0) => {
  const cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p), Y = [cy, 0, -sy, 0, 1, 0, sy, 0, cy], P = [1, 0, 0, 0, cp, sp, 0, -sp, cp];
  if (!r) return mul(Y, P); const cr = Math.cos(r), sr = Math.sin(r); return mul(mul(Y, P), [cr, sr, 0, -sr, cr, 0, 0, 0, 1]);
};
/** Frame whose y axis runs along d and whose z axis points as close as possible to `side`. */
const frame = (d, side) => { const y = unit(d); let x = cross(y, side); if (len(x) < 1e-4) x = cross(y, Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]); x = unit(x); const z = cross(x, y); return [...x, ...y, ...z]; };
const ik = twoBone;

const zh = (n) => { let h = Math.imul((n | 0) + 0x9e3779b9, 2654435761); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const mix = (a, b, k) => a + (b - a) * k, clamp01 = (v) => Math.max(0, Math.min(1, v)), ease = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };

// how each kind carries itself; everything else comes from the skeleton's own proportions
const GAIT = {
  common: { hunch: 0.3 }, lurker: { hunch: 0.5, prowl: true }, tether: { hunch: 0.2 }, bloater: { hunch: 0.02, wide: 0.2, out: 0.3 }, spitter: { hunch: 0.34 }, brute: { hunch: 0.42, wide: 0.24, out: 0.34 }, weeper: { hunch: 0.22 }, rammer: { hunch: 0.36, wide: 0.19, out: 0.3 }, crawler: { hunch: 0.3, prone: true }, vanguard: { hunch: 0.2, wide: 0.2, out: 0.3, guard: true },
};

export const NAMES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uaL', 'laL', 'haL', 'uaR', 'laR', 'haR', 'thL', 'caL', 'ftL', 'thR', 'caR', 'ftR'];
/** Skinning matrices: x' = R*(x - rest)*S + T, packed as three vec4 rows per bone. */
function pack(J, R, T, S, headless, st) {
  const B = new Float32Array(BONES * 12);
  for (let b = 0; b < BONES; b++) {
    const k = b === HEA && headless ? 0.02 : S; let M = R[b]; if (st && st[b]) { const [u, e] = st[b], K = new Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) K[c * 3 + r] = (c === r ? 1 : 0) + e * u[c] * u[r]; M = mul(M, K); }      // st: a bone drawn out along its own length
    const off = sub(T[b], app(M, J[NAMES[b]]).map(v => v * k));
    for (let r = 0; r < 3; r++) { B[b * 12 + r * 4] = M[r] * k; B[b * 12 + r * 4 + 1] = M[3 + r] * k; B[b * 12 + r * 4 + 2] = M[6 + r] * k; B[b * 12 + r * 4 + 3] = off[r]; }
  }
  return B;
}
/** One arm or leg: joints from IK, then a frame per bone built the same way at rest and in the pose. */
function reachLimb(J, R, T, S, ids, root, [ja, jb, jc], target, hint, restHint, endR) {
  const l1 = len(sub(J[ja], J[jb])) * S, l2 = len(sub(J[jb], J[jc])) * S, q = ik(root, target, l1, l2, hint), r1 = frame(sub(J[jb], J[ja]), restHint), r2 = frame(sub(J[jc], J[jb]), restHint);
  T[ids[0]] = root; T[ids[1]] = q.mid; T[ids[2]] = q.end; R[ids[0]] = mulT(frame(sub(q.mid, root), q.bend), r1); R[ids[1]] = mulT(frame(sub(q.end, q.mid), q.bend), r2); R[ids[2]] = endR || R[ids[1]];
}

/** The Spider: a body slung low between eight limbs. J = her joints, A = joints of the extra pair of arms (drawn twice, sunk into her sides); returns their matrices as `arms`. */
export function poseSpider(J, A, e, t, o = {}) {
  const idx = Math.floor((e.seed || 0.5) * 9973), S = (1.22 + zh(idx) * 0.05) * LIVE.specialSize, st = e.st, yaw = e.ra, R = new Array(BONES), T = new Array(BONES), fwd = [-Math.sin(yaw), 0, -Math.cos(yaw)], right = [Math.cos(yaw), 0, -Math.sin(yaw)], up = [0, 1, 0];
  const amp = Math.min(1, (e.speed || 0) / 5), ph = (e.walk || 0) * 3.6 + idx, atk = e.atk == null ? 9 : e.atk, swing = atk < 0.5 ? (atk < 0.06 ? 1 : atk < 0.26 ? 1 - ease((atk - 0.06) / 0.2) * 1.5 : -0.5 + ease((atk - 0.26) / 0.24) * 0.5) : 0, pin = st === 5, stun = st === 3, wind = st === 8, clb = st === 13;
  const age = o.corpse ? t - o.corpse.t0 : 0, lie = o.corpse ? ease(age / 0.55) : 0, sink = age > 9 ? (age - 9) * 0.22 : 0, floor = e.ry - sink, breath = Math.sin(t * 2.3 + idx) * 0.015;
  let hipH = (0.66 + Math.abs(Math.sin(ph * 2)) * 0.035 * amp + breath) * S, pit = -1.42 + swing * 0.30 + (wind ? 0.55 : 0) + (stun ? 0.12 : 0) + (pin ? -0.12 + Math.sin(t * 9) * 0.07 : 0), roll = Math.sin(ph) * 0.05 * amp, tw = Math.sin(ph) * 0.08 * amp, back = 0.42 * S;
  if (stun) hipH = 0.36 * S; if (st === 14) { const u = e.hop ?? 0.5; pit = mix(-1.05, -1.80, u); hipH = (0.72 + 0.16 * Math.sin(u * Math.PI)) * S; roll = Math.sin(u * 9) * 0.06; } else hipH -= landing(e, t) * 0.26 * S; if (clb) { pit = -0.22; hipH = 0.75 * S; back = 0.1; } if (lie) { hipH = mix(hipH, 0.30 * S, lie); pit = mix(-1.42, 1.50, lie); roll = 0.12 * lie; back = mix(back, -0.35, lie); }             // dead: over on her back
  R[PEL] = ypr(yaw + tw, pit - 0.10 * (1 - lie), roll); T[PEL] = [e.rx - fwd[0] * back, floor + hipH, e.rz - fwd[2] * back]; const child = (b, p, jb, jp) => { T[b] = add(T[p], app(R[p], sub(J[jb], J[jp])), S); };
  R[SPI] = ypr(yaw, pit, roll * 0.5); child(SPI, PEL, 'spine', 'pelvis'); R[CHE] = ypr(yaw - tw, pit + 0.12 * (1 - lie), -roll); child(CHE, SPI, 'chest', 'spine');
  const twitch = Math.sin(t * 6.1 + idx) > 0.9 ? 0.25 : 0, hp = lie ? pit * lie : pin ? -0.75 : 0.10 + swing * 0.25 - (wind ? 0.1 : 0); R[NEC] = ypr(yaw, (pit + hp) / 2, 0); child(NEC, CHE, 'neck', 'chest'); R[HEA] = ypr(yaw + twitch * 0.6, hp, twitch + Math.sin(t * 1.1 + idx) * 0.10); child(HEA, NEC, 'head', 'neck');
  // where each of the eight stands: how far out, how far forward of its root; neighbours step in turn
  const foot = (k, s, root, out, ahead, reach) => {
    if (lie) { const c = add(add(root, right, s * (0.20 + 0.10 * (k & 1)) * S), up, (0.42 + 0.10 * Math.sin(k * 2.1 + s)) * S), f = add(add(root, right, s * out * S), fwd, ahead * S); f[1] = floor + 0.05; const q = f.map((v, i) => mix(v, c[i], lie)); if (t - o.corpse.t0 < 2.5) q[1] += Math.sin(t * 21 + k * 2 + s) * 0.05 * (1 - (age / 2.5)); return q; }      // legs folded over her, still kicking
    const f = ph + ((k + (s > 0 ? 1 : 0)) % 2) * Math.PI + k * 0.22, q = add(add(root, right, s * out * S), fwd, (ahead + Math.sin(f) * 0.34 * amp) * S); q[1] = floor + 0.05 + Math.max(0, Math.cos(f)) * 0.20 * amp * S + (amp < 0.1 && Math.sin(t * 1.3 + k * 1.9 + s + idx) > 0.93 ? 0.09 : 0);
    if (st === 14) { const u = Math.max(0, Math.min(1, (e.hop ?? 0.5) * 1.5 - k * 0.16)), a = Math.sin(u * Math.PI); q[0] += fwd[0] * (u - 0.35) * 0.95 * S; q[2] += fwd[2] * (u - 0.35) * 0.95 * S; q[1] = floor + (0.05 + a * (0.95 - k * 0.12)) * S; return q; }                 // over something: pair after pair reaches up, over and down
    if (clb) q[1] = root[1] + ahead * S + Math.sin(f) * 0.25 * S; return q;
  };
  const knee = (s, k) => lie ? add(right.map(v => v * s * 1.4), [0, 0.4, 0]) : add(add(right.map(v => v * s * 0.55), up, 1.25), fwd, k);
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, sd = i ? 'R' : 'L', hip = add(T[PEL], app(R[PEL], sub(J['th' + sd], J.pelvis)), S), sh = add(T[CHE], app(R[CHE], sub(J['ua' + sd], J.chest)), S);
    const a = foot(3, s, hip, 0.42, -0.46); a[1] = Math.max(a[1], floor + 0.06); reachLimb(J, R, T, S, LEG[i], hip, ['th' + sd, 'ca' + sd, 'ft' + sd], a, knee(s, -0.5), [0, 0, -1], ypr(yaw - s * 0.7, lie ? 0.6 : -0.75));
    let h = foot(0, s, sh, 0.34, 0.62); const jab = pin ? Math.max(0, Math.sin(t * 13 + i * Math.PI)) : atk < 0.5 || st === 2 ? 0.45 + Math.max(0, swing) * (i === ((e.atkN || 0) & 1) ? 0.9 : 0.55) : 0, rise = atk < 0.5 || st === 2 ? Math.max(0, -swing) * 1.1 + (atk > 0.26 ? 0.25 : 0) : 0;
    const swp = e.plain && atk < 0.5 && !pin && !wind && i === ((e.atkN || 0) & 1) ? atk : -1;
    if (!lie && swp >= 0) { const k = ease(swp / 0.24), b = ease((swp - 0.30) / 0.20); h = add(add(add(sh, fwd, (1.02 - k * 0.22 - b * 0.15) * S), right, s * (0.34 - k * 0.86 + b * 0.75) * S), up, (0.22 - k * 0.12 - b * 0.30) * S); }        // a swipe: one front leg, flat and right across
    else if (!lie && (jab > 0 || wind)) h = add(add(add(sh, fwd, (0.72 + jab * 0.25) * S), right, s * (0.30 - jab * 0.16) * S), up, (wind ? 0.45 : pin ? -0.42 + jab * 0.5 : 0.40 - jab * 0.45 + rise) * S);
    reachLimb(J, R, T, S, ARM[i], sh, ['ua' + sd, 'la' + sd, 'ha' + sd], h, knee(s, 0.2), [0, 0, 1]);
  }
  const B = pack(J, R, T, S, o.corpse && o.corpse.hs), arms = [];
  if (A) for (const [k, q, out, ahead] of [[1, 0.24, 0.80, 0.26], [2, 0.80, 0.78, -0.20]]) {                            // the extra pairs: everything that is not arm hangs rigidly on her back
    const r = new Array(BONES), p = new Array(BONES), W = R[q < 0.5 ? CHE : SPI], mid = A.uaL.map((v, i) => (v + A.uaR[i]) / 2), c = T[CHE].map((v, i) => mix(v, T[PEL][i], q)), S2 = S * 0.92, at = (n) => add(c, app(W, sub(A[n], mid)), S2);
    for (let b = 0; b < BONES; b++) { r[b] = W; p[b] = at(NAMES[b]); }
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, sd = i ? 'R' : 'L', root = add(at('ua' + sd), right, -s * 0.05); reachLimb(A, r, p, S2, ARM[i], root, ['ua' + sd, 'la' + sd, 'ha' + sd], foot(k, s, root, out - 0.18, ahead), knee(s, ahead), [0, 0, 1]); }
    arms.push(pack(A, r, p, S2));
  }
  const eye = add(T[HEA], app(R[HEA], sub(J.headTop, J.head)), S * 0.5), gaze = (s) => add(T[HEA], app(R[HEA], [s * 0.032 + J.headTop[0] - J.head[0], (J.headTop[1] - J.head[1]) * 0.20, -0.088]), S);
  return { B, T, R, arms, head: eye, look: app(R[HEA], [0, 0, -1]), eyes: [gaze(-1), gaze(1)], hands: [T[7], T[10]], S };
}

// ---- the Brute goes like a gorilla: on the soles of its feet and the knuckles of both fists
const APE = { cyc: 3.3, arm: 1.0, hands: [0, 0.11], feet: [0.5, 0.6], sf: 0.34 };
const apeS = (idx) => (0.96 + zh(idx) * 0.08) * LIVE.bruteSize;
/** How many bounds this one has made, as a number that grows: it comes down on its fists at every whole one and on its feet half way between. */
export const apeTurns = (e) => (e.walk || 0) / 1.3 / (APE.cyc * apeS(Math.floor((e.seed || 0.5) * 9973)));
/**
 * One bound: both fists come down, nearly together, and the weight swings over them; the feet land close behind and push; for a moment nothing touches the ground.
 * Slower than a trot it walks instead, a fist and the opposite foot at a time. To hit or throw it rears up on its hind legs (e.rear, 0-1, eased by the caller).
 */
export function poseApe(J, e, t) {
  const idx = Math.floor((e.seed || 0.5) * 9973), S = apeS(idx), st = e.st, hop = st === 14, yaw = e.ra, fwd = [-Math.sin(yaw), 0, -Math.cos(yaw)], right = [Math.cos(yaw), 0, -Math.sin(yaw)], R = new Array(BONES), T = new Array(BONES), floor = e.ry;
  const HT = react(e, t, yaw, 0.30), hopK = e.hop ?? 0.5, ride = (...q) => { const x = Math.min(0.9999, hopK) * 4, n = Math.floor(x), u = x - n; return mix(q[n], q[n + 1], u * u * (3 - 2 * u)); }; const rear = ease(e.rear ?? (st === 2 || st === 8 || st === 3 ? 1 : 0)), gr = 1 - rear, amp = Math.min(1, (e.speed || 0) / 5), run = ease((amp - 0.35) / 0.4), go = Math.min(1, amp * 1.6) * gr, u = apeTurns(e), W = 6.2832, breath = Math.sin(t * 1.5 + idx) * 0.02;
  const atk = e.atk == null ? 9 : e.atk, up = st === 3 ? 0 : atk < 0.15 ? 1 - ease(atk / 0.15) : atk < 0.42 ? 0 : ease((atk - 0.42) / 0.5), slam = atk < 0.42 ? ease(atk / 0.15) : 1 - ease((atk - 0.42) / 0.5), wind = st === 8, stun = st === 3;
  // the back: level and rocking on the run, tail end high while the weight is on the fists; nearly upright when it rears
  const rock = Math.cos(W * (u - 0.17)) * run * go, hipH = mix((0.98 + rock * 0.13 + (1 - run) * Math.abs(Math.sin(W * u)) * 0.03 * go + breath * 0.5) * S, (J.pelvis[1] * 0.93 - slam * 0.2) * S, rear), lift = Math.max(0, Math.sin(W * (u - 0.80))) * 0.10 * run * go;
  const pit = mix(hop ? ride(-0.85, -0.50, -1.02, -1.22, -0.98) : -0.95 - rock * 0.17 - landing(e, t) * 0.16 + breath, wind ? 0.12 : stun ? 0.25 : -0.12 + up * 0.22 - slam * 0.62, rear), sway = Math.sin(W * u) * (1 - run) * go, back = 0.50 * S * gr;
  R[PEL] = ypr(yaw + sway * 0.10, pit * mix(0.82, 0.5, rear), sway * 0.07); T[PEL] = [e.rx - fwd[0] * back + right[0] * sway * 0.06, floor + hipH + lift, e.rz - fwd[2] * back + right[2] * sway * 0.06];
  const child = (b, p, jb, jp) => { T[b] = add(T[p], app(R[p], sub(J[jb], J[jp])), S); };
  R[SPI] = ypr(yaw, pit, 0); child(SPI, PEL, 'spine', 'pelvis'); R[CHE] = ypr(yaw - sway * 0.12 + (HT ? HT.s * HT.fb * HT.k : 0), pit * 1.1 - (HT ? HT.fb * HT.k * 0.5 : 0), -sway * 0.08 - (HT ? HT.lr * HT.k * 0.6 : 0)); child(CHE, SPI, 'chest', 'spine');
  const hp = mix(-0.02 + rock * 0.10, stun ? 0.4 : -0.1 - slam * 0.25, rear), look = Math.sin(t * 0.9 + idx) * 0.10; R[NEC] = ypr(yaw + look * 0.5, (pit * 1.1 + hp) / 2, 0); child(NEC, CHE, 'neck', 'chest'); R[HEA] = ypr(yaw + look, hp - (HT ? HT.fb * HT.k * (0.5 + HT.head * 1.6) : 0), HT ? -HT.lr * HT.k * (0.4 + HT.head) : 0); child(HEA, NEC, 'head', 'neck');
  // one limb's path along the ground, relative to where it stands: planted while the body passes over it, then swung through
  const half = APE.sf * APE.cyc * 0.5 * S, path = (off, high) => { const q = (((u + 0.0 - off) % 1) + 1) % 1; if (q < APE.sf) return [half * (1 - 2 * q / APE.sf) * go, 0, 0]; const k = (q - APE.sf) / (1 - APE.sf); return [half * (2 * ease(k) - 1) * go, Math.sin(Math.PI * k) * high * go, Math.sin(Math.PI * k) * go]; };
  const st2 = new Array(BONES).fill(null);
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, sd = i ? 'R' : 'L', at = (p, fw, side, y) => [p[0] + fwd[0] * fw + right[0] * s * side, floor + y, p[2] + fwd[2] * fw + right[2] * s * side], base = [e.rx, 0, e.rz];
    const hip = add(T[PEL], app(R[PEL], sub(J['th' + sd], J.pelvis)), S), walkF = i ? 0 : 0.5, F = path(mix(walkF, APE.feet[i], run > 0.5 ? 1 : 0), 0.34);
    const ank = hop ? at(base, (ride(-0.55, -0.62, -0.05, 0.50, 0.05) + (i ? 0.1 : -0.06)) * S, 0.44 * S, ride(0, 0.30, 0.62, 0.30, 0) * S) : at(base, mix((-0.42 + (i ? 0.07 : -0.05) * (1 - go)) * S + F[0], (i ? -0.32 : 0.20) * S, rear), mix(0.34, 0.42, rear) * S, J.ftL[1] * S + F[1] * gr);
    reachLimb(J, R, T, S, LEG[i], hip, ['th' + sd, 'ca' + sd, 'ft' + sd], ank, add(add(fwd, right, s * 0.75), [0, 1, 0], 0.25), [0, 0, -1], ypr(yaw - s * 0.32, -F[2] * 0.75 * gr));
    const sh = add(T[CHE], app(R[CHE], sub(J['ua' + sd], J.chest)), S), a1 = len(sub(J['ua' + sd], J['la' + sd])) * S * APE.arm, a2 = len(sub(J['la' + sd], J['ha' + sd])) * S * APE.arm, A = a1 + a2, H = path(mix(i ? 0.5 : 0, APE.hands[i], run > 0.5 ? 1 : 0), 0.40);
    const want = (fw, y, out) => [sh[0] + fwd[0] * fw * A + right[0] * s * out * A, sh[1] + y * A, sh[2] + fwd[2] * fw * A + right[2] * s * out * A];
    const ground = hop ? at(sh, (ride(0.10, 0.62, 0.12, -0.20, 0.45) + (i ? 0.08 : -0.06)) * S, 0.06 * S, ride(0.10, 0.30, 0, 0.34, 0.04) * S) : at(sh, 0.10 * S + H[0], 0.10 * S, 0.33 * S + H[1]), hit = want(0.72, -0.62, -0.12), high = wind ? want(0.12, 0.86, -0.10) : stun ? want(0.2, 0.1, 0.6) : want(0.30 - (i ? 0 : 0.08), 0.72, 0.10); hit[1] = Math.max(hit[1], floor + 0.3 * S);
    const dig = wind && e.wind != null ? e.wind : null, torn = at(e.rx == null ? sh : [e.rx, 0, e.rz], 0.95 * S, 0.30 * S, 0.16 * S), thrown = !wind && e.threw != null && e.threw < 0.5 ? 1 - ease((e.threw - 0.12) / 0.38) : 0, flung = want(0.86, -0.34 - Math.min(0.3, (e.threw || 0) * 2), 0.10);      // a slab torn out of the ground with both hands, over the head, and away
    const sw = e.swat != null && e.swat < 0.9 ? e.swat : -1, sk = sw < 0 ? 0 : sw < 0.12 ? sw / 0.12 : 1 - ease((sw - 0.45) / 0.45), side = want(0.80 - (i ? 0 : 0.5), 0.02 + sw * 0.5, i ? -0.45 : 0.55);                      // at a car: one arm, flat and right through it
    const hand = ground.map((v, k) => { if (dig != null) return mix(mix(v, torn[k], ease(dig / 0.26)), high[k], ease((dig - 0.42) / 0.34)); if (thrown > 0) return mix(mix(v, mix(high[k], hit[k], slam), rear), flung[k], thrown); return mix(mix(v, mix(high[k], hit[k], wind || stun ? 0 : slam), rear), side[k], sk); }), hint = mix(1, 0, rear) > 0.5 ? add(add(right.map(v => v * s * 0.9), fwd, -0.55), [0, 1, 0], 0.15) : add(add(right.map(v => v * s * 1.1), fwd, 0.35), [0, 1, 0], -0.5);
    const names = ['ua' + sd, 'la' + sd, 'ha' + sd], [ja, jb, jc] = names, q = ik(sh, hand, a1, a2, hint), d1 = sub(J[jb], J[ja]), d2 = sub(J[jc], J[jb]), r1 = frame(d1, [0, 0, 1]), r2 = frame(d2, [0, 0, 1]), fr = frame(sub(q.end, q.mid), q.bend), bend = -0.55 * gr + 0.1, c = Math.cos(bend), n = Math.sin(bend);
    const [b0, b1, b2] = ARM[i]; T[b0] = sh; T[b1] = q.mid; T[b2] = q.end; R[b0] = mulT(frame(sub(q.mid, sh), q.bend), r1); R[b1] = mulT(fr, r2); R[b2] = mulT(mul(fr, [1, 0, 0, 0, c, -n, 0, n, c]), r2); st2[b0] = [unit(d1), APE.arm - 1]; st2[b1] = [unit(d2), APE.arm - 1];
  }
  const B = pack(J, R, T, S, false, st2), eye = add(T[HEA], app(R[HEA], sub(J.headTop, J.head)), S * 0.5), gaze = (s) => add(T[HEA], app(R[HEA], [s * 0.032 + J.headTop[0] - J.head[0], (J.headTop[1] - J.head[1]) * 0.20, -0.088]), S);
  return { B, T, R, head: eye, look: app(R[HEA], [0, 0, -1]), eyes: [gaze(-1), gaze(1)], hands: [T[7], T[10]], S };
}

const pinned = (e) => !!e.pin;
/** What the last blow is still doing to this body, or null. e.hit = { t0, a: which way it was going, y: how high it landed (0-1), s: how far to the side (-1..1), f: how hard }.
 *  k swells within a twentieth of a second, swings back past straight and dies away; fb and lr are the blow seen from the body: + is towards where it faces, + is to its right. */
function react(e, t, yaw, stiff = 1) {
  const h = e.hit; if (!h) return null; const a = t - h.t0; if (a < 0 || a > 0.9) return null;
  const x = Math.sin(h.a), z = Math.cos(h.a), k = Math.min(1.25, 0.34 + h.f * 0.24) * Math.min(1, a / 0.045) * Math.exp(-Math.max(0, a - 0.045) * 5.2) * Math.cos(Math.max(0, a - 0.045) * 5.5) * stiff;
  return { k, fb: -x * Math.sin(yaw) - z * Math.cos(yaw), lr: x * Math.cos(yaw) - z * Math.sin(yaw), s: h.s, head: ease((h.y - 0.78) / 0.08), legs: 1 - ease((h.y - 0.36) / 0.10), belly: ease((h.y - 0.38) / 0.06) * (1 - ease((h.y - 0.58) / 0.08)) };
}
/** Works out every bone for one infected. J = rest joints of the model. Returns { B: Float32Array(17*12), head, wound }. */
export { RIP };
const ATTACK_OF = (k) => strike(k, 0.1, 0, 0);
export function pose(J, e, t, o = {}) {
  const K = GAIT[e.k] || GAIT.common, idx = Math.floor((e.seed || 0.5) * 9973), S = (0.96 + zh(idx) * 0.08) * LIVE[family(e.k) + 'Size'], st = e.st, yaw = e.ra;
  const fwd = [-Math.sin(yaw), 0, -Math.cos(yaw)], right = [Math.cos(yaw), 0, -Math.sin(yaw)], up = [0, 1, 0], L = (n, m) => len(sub(J[n], J[m])) * S;
  const run = st === 1 || st === 7 || st === 9 || st === 11, amp = Math.min(1.15, (e.speed || 0) / 5.5), stalk = K.prowl && amp < 0.34, TR = TREAD[e.k], jog = run && !stalk && !K.prone && !K.guard && !o.corpse, cyc = (2.75 + zh(idx + 7) * 0.75) * S * (K.wide ? 1.1 : 1),                       // metres covered by two steps at a run
    ph = st === 13 ? t * 10 + idx : jog ? (e.walk || 0) / 1.3 * 6.2832 / cyc + idx : (e.walk || 0) * (2.4 + zh(idx + 7) * 0.7), style = zh(idx + 21), limp = jog && !TR && zh(idx + 17) < 0.22 ? 1 : 0, stag = jog ? Math.max(0, Math.sin(t * 1.9 + idx) - 0.8) * 2.2 : 0;
  const atk = e.atk == null ? 9 : e.atk, swing = ATTACK_OF(e.k) ? 0 : st === 2 ? 0.55 + 0.45 * Math.sin(t * 8 + idx) : atk < 0.45 ? Math.sin(atk / 0.45 * Math.PI) : 0;
  const lurk = stalk && st < 3, sit = st === 6, air = st === 4, pin = st === 5, stun = st === 3, wind = st === 8, charge = st === 11, brace = st === 12, clb = st === 13, hop = st === 14, dead = st === 10, prone = K.prone && !dead && !o.corpse && !hop, JP = hop ? jumpPose(e.k, e.hop ?? 0.5) : null, AP = hop || dead || o.corpse || [3, 4, 5, 6, 8, 11, 12, 13].includes(st) ? null : strike(e.k, e.atk == null ? 9 : e.atk, e.atkN || 0, t, !!e.plain), MN = hop || dead || o.corpse || K.prone ? null : manner(e, t, ph, amp, zh(idx + 44)), body = o.corpse || (dead && { t0: t - 3 }), ankH = J.ftL[1] * S;
  const HT = o.corpse ? null : react(e, t, yaw, K.guard || e.k === 'rammer' ? 0.5 : 1), shot = stun && e.hit && t - e.hit.t0 < 1.6;                       // reeling from a blow rather than shoved over
  const legL = L('thL', 'caL') + L('caL', 'ftL'), standH = J.pelvis[1] * S, breath = Math.sin(t * 1.7 + idx) * 0.012;
  let hipH = standH * (0.975 - 0.02 * amp) + Math.abs(Math.sin(ph)) * 0.035 * amp, pit = -(K.hunch + amp * 0.2) + breath, sway = Math.sin(ph) * 0.045 * amp, roll = Math.sin(ph) * 0.05 * amp + (zh(idx + 5) - 0.5) * 0.14, twist = Math.sin(ph) * 0.16 * amp;
  if (jog) {                                                             // a real run: both feet leave the ground, the body drops onto each landing and is thrown forward again
    const go = Math.min(1, amp); hipH = standH * mix(0.97, 0.915, go) - Math.cos(ph * 2 - 1.05) * 0.052 * go * S - stag * 0.05; pit = -(K.hunch * 0.75 + 0.30 * go + stag * 0.22 + (style > 0.66 ? 0.12 : 0)) + breath + Math.sin(ph * 2) * 0.035 * go;
    sway = Math.sin(ph) * 0.035 * go; roll = Math.sin(ph) * (0.075 + limp * 0.1) * go + (zh(idx + 5) - 0.5) * 0.16; twist = Math.cos(ph) * 0.26 * go;
  }
  if (lurk) { hipH = standH * 0.56; pit = -1.0 + breath; }
  if (MN) { const w = MN.w; hipH = mix(hipH, standH * MN.hip, w); pit = mix(pit, MN.pit + breath, w); twist = mix(twist, MN.tw, w); roll = mix(roll, MN.ro, w); if (TR) sway *= 1 - w * 0.5; }                                                       // client/manners.js: its own way of running, and the gesture of its special attack
  if (pin && K.prowl) { const u = Math.sin(t * RIP * 6.2832 + 0.6); hipH = standH * (0.50 + Math.abs(u) * 0.05); pit = -1.05 + Math.abs(u) * 0.16; twist = u * 0.42; roll = -u * 0.16; }
  if (pin && e.k === 'rammer') { const f = fists(e.pound ?? t % 2); const k = (f + 1) / 2; hipH = standH * mix(0.64, 0.93, k); pit = mix(-1.02, 0.06, k); twist = mix(-0.30, 0.34, k); roll = 0.10; }                   // bent over whoever is under it, the back behind every blow
  const rake = pin && e.k === 'tether' && e.near; if (rake) { const u = Math.sin(t * RAKE * 6.2832 + 0.6); hipH = standH * (0.93 - Math.abs(u) * 0.02); pit = -0.46 - Math.abs(u) * 0.08; twist = u * 0.42; roll = -u * 0.14; }                    // the tongue has brought them in: it holds them up and claws at them from both sides
  if (sit) { hipH = 0.17 * standH + 0.03; pit = -0.62 + Math.sin(t * 5.2) * 0.02; }
  if (air) { hipH = standH; pit = -1.15; }
  if (stun) pit = shot ? -0.10 + Math.sin(t * 5 + idx) * 0.05 : 0.24; if (wind) pit = 0.14;
  if (hop) { hipH = standH * JP.hip; pit = JP.pit; twist = JP.tw; roll = JP.ro; sway = 0; } else if (e.landAt && !prone) { const q = landing(e, t); hipH -= standH * 0.24 * q; pit -= 0.30 * q; }
  if (AP) { pit = mix(pit, AP.pit, AP.w); twist = mix(twist, AP.tw * 0.55, AP.w); roll = mix(roll, AP.ro, AP.w); e = { ...e, rx: e.rx + fwd[0] * AP.go * AP.w, rz: e.rz + fwd[2] * AP.go * AP.w }; if (prone) hipH += 0.10 * AP.w * S; }               // client/attacks.js: thrown at you
  if (HT) {                                                               // the blow itself: the part it hit goes with it, the rest follows late
    const { k, fb, lr, legs, belly, head } = HT, body = 1 - legs - belly - head; pit += -fb * k * (0.62 * Math.max(0, body) + 0.26 * head) + fb * k * 0.70 * belly - k * 0.42 * legs; roll -= lr * k * (0.55 * Math.max(0, body) + 0.2) + HT.s * k * 0.40 * legs; hipH -= standH * k * (0.05 + 0.15 * legs + 0.07 * belly); sway += lr * k * 0.12;
  }
  if (charge && !MN) { pit = -0.85; hipH = standH * 0.9; twist = 0.35; roll = 0.12; }
  if (brace && !MN) { pit = -0.75; hipH = standH * 0.8; twist = 0.25; sway = Math.sin(t * 22) * 0.02; }
  if (prone) { hipH = 0.17 * S + Math.abs(Math.sin(ph)) * 0.03; pit = -1.38; sway = Math.sin(ph) * 0.06 * amp; roll = Math.sin(ph) * 0.22 * amp; twist = Math.sin(ph) * 0.2 * amp; }
  if (clb) { pit = -0.16; hipH = standH * 0.86; sway = Math.sin(ph) * 0.05; roll = Math.sin(ph) * 0.1; twist = Math.sin(ph) * 0.18; }
  let sink = 0, lie = 0, face = 1;
  if (body) { const age = t - body.t0; lie = Math.min(1, age / 0.5); lie = lie * lie * (3 - 2 * lie); face = zh(idx + 3) < 0.5 ? 1 : -1; const depth = Math.abs(J.chest[2] - J.pelvis[2]) + (K.wide ? 0.24 : 0.13); hipH = mix(standH * 0.97, depth * S, lie); pit = face * 1.53 * lie; roll = (zh(idx + 6) - 0.5) * 0.3 * lie; twist = 0; sway = 0; if (dead) roll += Math.sin(t * 1.3 + idx) > 0.985 ? 0.03 * Math.sin(t * 30) : 0; sink = age > 9 ? (age - 9) * 0.22 : 0; }
  const LF = !o.corpse && !dead && e.lf || STILL; if (LF !== STILL && !clb && !air && !hop) { roll += LF.bank; pit += LF.breath * 0.012; if (!prone) hipH += LF.lift * 0.6; if (!prone && !sit && !lurk) pit -= LF.hunch * 0.05; }
  const floor = e.ry - sink, R = new Array(BONES), T = new Array(BONES);                      // R = world rotation of each bone, T = where its rest joint goes
  if (prone) { const back = 0.42 * S; T[PEL] = null; e = { ...e, rx: e.rx - fwd[0] * back, rz: e.rz - fwd[2] * back }; }       // the torso, not the hips, is where the entity stands
  const k1 = body || prone ? 1 : (lurk && !hop) || pin ? 0.8 : hop ? 0.75 : sit ? 0.55 : 0.45, k3 = body ? 1 : prone ? 0.72 : lurk || pin ? 1.12 : hop ? 1.05 : 1.3;                          // the spine curls: hips tilt less than the shoulders
  R[PEL] = ypr(yaw + twist, pit * k1, roll); T[PEL] = [e.rx + right[0] * sway, floor + hipH, e.rz + right[2] * sway];
  const child = (b, p, jb, jp) => { T[b] = add(T[p], app(R[p], sub(J[jb], J[jp])), S); };
  R[SPI] = ypr(yaw, pit * (body ? 1 : 0.9), roll * 0.3); child(SPI, PEL, 'spine', 'pelvis');
  const hitTw = (HT ? HT.s * HT.fb * HT.k * 0.95 * (1 - HT.legs) : 0) + (AP ? AP.tw * 0.55 * AP.w : 0);
  R[CHE] = ypr(yaw - twist * 1.4 + hitTw + (body ? 0 : swing * 0.22), pit * k3, -roll * 0.8); child(CHE, SPI, 'chest', 'spine');
  const lookK = body || prone || sit || hop || clb || stun || e.k === 'brute' ? 0 : 1, lookY = LF.head[0] * 0.85 * lookK, lookP = LF.head[1] * 0.7 * lookK;
  const twitch = body ? 0 : Math.sin(t * 7.3 + idx) > 0.93 ? 0.12 : 0;
  const hp = prone ? 0.12 + swing * 0.2 : (charge || brace) && !MN ? -0.35 : body ? pit + 0.12 * face : sit ? -1.05 : lurk || pin ? -0.12 : air ? -0.2 : stun ? (shot ? -0.05 : 0.45) : (hop ? JP.hd - 0.35 : pit * 0.25 + 0.05), hy = yaw + (body ? (zh(idx + 8) - 0.5) * 1.2 * lie : twitch + Math.sin(t * 0.9 + idx) * 0.09), hr = body ? 0 : (zh(idx + 9) - 0.5) * 0.4 + twitch + (jog ? Math.sin(ph + 0.6) * 0.13 * Math.min(1, amp) : 0);
  const hpH = (AP ? (AP.hd - hp) * AP.w : MN ? (MN.hd - hp) * MN.w : 0) + (HT ? HT.k * (HT.head > 0.5 ? -HT.fb * 1.15 : HT.fb * 0.55) : 0), hrH = HT ? -HT.lr * HT.k * (0.35 + HT.head * 0.7) : 0;                    // hit in the face it snaps back; hit in the chest it whips forward
  R[NEC] = ypr((yaw + hy) / 2 + lookY * 0.45, (pit * k3 + hp + hpH + lookP) / 2, (hr + hrH) * 0.5); child(NEC, CHE, 'neck', 'chest');
  R[HEA] = ypr(hy + hitTw * 0.3 + lookY, hp + hpH + lookP, hr + hrH); child(HEA, NEC, 'head', 'neck');
  // ---- limbs: joints from IK, then a frame per bone built the same way at rest and in the pose
  const limb = (ids, root, names, target, hint, l1, l2, restHint, endR) => {
    const [ja, jb, jc] = names, q = ik(root, target, l1, l2, hint), r1 = frame(sub(J[jb], J[ja]), restHint), r2 = frame(sub(J[jc], J[jb]), restHint);
    T[ids[0]] = root; T[ids[1]] = q.mid; T[ids[2]] = q.end;
    R[ids[0]] = mulT(frame(sub(q.mid, root), q.bend), r1); R[ids[1]] = mulT(frame(sub(q.end, q.mid), q.bend), r2); R[ids[2]] = endR || R[ids[1]]; return q;
  };
  const steps = LF !== STILL && e.steps && !prone && !body && !air && !hop && !clb && !sit ? e.steps : null; if (steps) T[PEL][1] += Math.min(0, steps[0], steps[1]) * 0.9;                            // client/life.js: each foot stands on its own step
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, sd = i ? 'R' : 'L', f = (stun ? -ph * 1.5 : ph) + i * Math.PI, stp = Math.sin(f), lift = Math.max(0, Math.cos(f)) * (run ? 0.2 : 0.1) * amp;
    const hip = add(T[PEL], app(R[PEL], sub(J['th' + sd], J.pelvis)), S), at = (sideM, fw, y) => [e.rx + right[0] * s * sideM + fwd[0] * fw, floor + ankH + y, e.rz + right[2] * s * sideM + fwd[2] * fw];
    let ank, hint = add(fwd, right, s * (K.wide ? 0.3 : 0.1)), toe = 0, fy = yaw - s * (0.12 + zh(idx + i * 3) * 0.2);
    if (body) { ank = add(add(T[PEL], app(R[PEL], [s * (0.13 + zh(idx + i) * 0.14), -1, 0]), 1), app(R[PEL], [0, -1, 0]), mix(standH, legL * 0.97, lie) - 1 - ankH * 0.6 * (1 - lie)); ank[1] = Math.max(ank[1], floor + 0.07); hint = add(app(R[PEL], [s * 0.5, 0, -1]), [0, 0.4, 0]); }
    else if (prone) { const pull = Math.max(0, stp) * 0.22 * amp; ank = at(0.13 + pull * 0.6, -legL * (0.94 - pull), 0.0); ank[1] = floor + 0.07; hint = add(right.map(v => v * s), [0, -0.2, 0]); }
    else if (sit) { ank = at(0.13, 0.3 * standH, 0); hint = add([0, 1, 0], right, s * 0.25); }
    else if (hop) { const q = i ? JP.r : JP.l; ank = at(q[0] * S, q[1] * S * standH, q[2] * standH); hint = add(app(R[PEL], [0, 0, -1]), right, s * 0.45); toe = -0.9 * Math.min(1, q[2] * 2.2) + (q[1] > 0.4 ? 0.5 : 0); }      // client/jumps.js
    else if (air) { ank = add(add(T[PEL], fwd, -0.5 * standH), right, s * 0.15); ank[1] -= 0.3 * standH; toe = -1.1; }
    else if (lurk || (pin && K.prowl)) { ank = at(0.24 * S, (0.02 + stp * 0.34 * amp) * S, lift); hint = add(add(fwd, right, s * 0.8), up, 0.3); toe = -lift * 2; }
    else if (pin && e.k === 'rammer') { ank = at(0.25 * S, (i ? -0.16 : 0.10) * S, 0); hint = add(add(fwd, right, s * 0.8), up, 0.2); toe = i ? -0.35 : 0; }
    else if (clb) { const k = Math.max(0, stp); ank = at(0.15 * S, 0.1, 0.02 + k * 0.42 * standH); hint = add(add(fwd, right, s * 0.7), up, 0.2); toe = 0.5; }                 // up a wall: knees out, one foot over the other
    else if (jog) {
      // one foot's path relative to the hips: planted for a third of the cycle (it moves back exactly as fast as the ground), then the heel comes up behind and the knee drives through
      const go = Math.min(1, amp), u = (((ph / 6.2832 + i * 0.5) % 1) + 1) % 1, sf = 0.34, lame = limp && i === (idx & 1) ? 0.7 : TR && TR.limp && i === 0 ? 1 - TR.limp : 1, half = sf * cyc * 0.5 * go * (TR ? TR.stride : 1), heel = TR ? TR.lift : 1; let x, y;
      if (u < sf) { const q = u / sf; x = half * (0.9 - 2 * q); y = Math.max(0, q - 0.62) * 0.36 * go * S; toe = q < 0.2 ? (0.2 - q) * 1.1 : -Math.max(0, q - 0.5) * 1.9; }
      else { const q = (u - sf) / (1 - sf), f = q * q * (3 - 2 * q), kick = Math.sin(Math.PI * Math.pow(q, 0.72)); x = mix(-1.1 * half, 0.9 * half, f) + Math.sin(Math.PI * q) * 0.16 * go * (q > 0.45 ? 1 : 0.2); y = (0.137 * (1 - q) + kick * 0.46 * lame) * go * standH * heel; toe = q < 0.55 ? -0.95 - kick * 0.35 : mix(-1.3, 0.22, (q - 0.55) / 0.45); }
      ank = at(((K.wide ? K.wide * 0.8 : 0.075) + (TR ? TR.apart : 0)) * S, x * lame - 0.05, y); hint = add(add(fwd, right, s * (0.08 + zh(idx + i + 60) * 0.16)), up, 0.35);
    }
    else { const stride = (run ? 0.46 : 0.24) * standH * 1.05, idle = amp < 0.2 ? (zh(idx + 12) - 0.5) * 0.24 * s : 0; ank = at((K.wide || 0.1) * S, stp * stride * Math.min(1, amp) + idle - 0.03, lift + Math.max(0, -stp) * 0.07 * amp); toe = -Math.max(0, -stp) * 0.75 * amp + Math.max(0, stp) * 0.28 * amp; }
    if (LF !== STILL) { (e.toes ||= [null, null])[i] = [ank[0], floor, ank[2]]; if (steps) ank[1] += steps[i]; }
    const footR = body || prone ? mul(R[PEL], ypr(-s * 0.35, -0.55 * (prone ? 1 : lie))) : ypr(fy, toe);
    limb(LEG[i], hip, ['th' + sd, 'ca' + sd, 'ft' + sd], ank, hint, L('th' + sd, 'ca' + sd), L('ca' + sd, 'ft' + sd), [0, 0, -1], footR);
  }
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, sd = i ? 'R' : 'L', sh = add(T[CHE], app(R[CHE], sub(J['ua' + sd], J.chest)), S), l1 = L('ua' + sd, 'la' + sd), l2 = L('la' + sd, 'ha' + sd), A = l1 + l2, bob = Math.sin(ph + i * Math.PI);
    const want = (fw, y, out) => [sh[0] + fwd[0] * fw * A + right[0] * s * out * A, sh[1] + y * A, sh[2] + fwd[2] * fw * A + right[2] * s * out * A];
    const reach = zh(idx + 30), out = K.out || 0.12; let hand, hint = [right[0] * s * 0.7 - fwd[0] * 0.3, -1, right[2] * s * 0.7 - fwd[2] * 0.3];
    if (body) { const a = 0.35 + zh(idx + i + 40) * 1.5; hand = add(sh, app(R[CHE], [s * Math.sin(a), -Math.cos(a), 0]), A * 0.9); hand[1] = mix(hand[1], floor + 0.05, lie); hint = app(R[CHE], [s, 0, 0.2]); }
    else if (sit) { const h = T[HEA]; hand = [h[0] + fwd[0] * 0.13 * S + right[0] * s * 0.05, h[1] + 0.035 * S, h[2] + fwd[2] * 0.13 * S + right[2] * s * 0.05]; hint = [right[0] * s * 0.6 + fwd[0] * 0.4, -1, right[2] * s * 0.6 + fwd[2] * 0.4]; }   // face buried in her hands
    else if (prone) { const grab = pin ? 0.12 + Math.sin(t * 11 + i) * 0.03 : 0, rch = 0.62 + Math.sin(ph + i * Math.PI) * 0.34 * amp; hand = pin ? want(0.78 + grab * 0.2, 0.05 + grab, -0.08) : want(rch + swing * 0.2, 0, 0.2); if (!pin) hand[1] = floor + 0.06 + Math.max(0, bob) * 0.12 * amp + swing * 0.25; hint = add(right.map(v => v * s), [0, 0.6, 0]); }
    else if (charge) hand = s > 0 ? want(0.42, -0.35, 0.2) : want(pinned(e) ? 0.55 : -0.25 + bob * 0.3, -0.55, 0.3);
    else if (brace) hand = want(s > 0 ? 0.5 : 0.15, -0.8, 0.2);
    else if (pin && e.k === 'rammer') { const up = fists(Math.max(0, (e.pound ?? t % 2) - i * 0.04)); const k = (up + 1) / 2; if (s > 0) { hand = [e.rx + fwd[0] * mix(0.98, 0.80, k), floor + mix(0.30, 1.32, k), e.rz + fwd[2] * mix(0.98, 0.80, k)]; hint = [right[0] - fwd[0] * 0.4, -0.3, right[2] - fwd[2] * 0.4]; } else { hand = want(mix(0.30, -0.10, k), mix(-0.80, -0.45, k), mix(0.25, 0.55, k)); hint = add(right.map(v => v * s), [0, -0.5, 0]); } }
    else if (wind) { hand = want(0.12, 0.82, -0.08); hint = add(fwd, right, s * 1.2); }
    else if (air) hand = want(0.86, 0.12, 0.05);
    else if (pin && K.prowl) { const u = (t * RIP + i * 0.5) % 1, up = u < 0.35 ? ease(u / 0.35) : 1 - ease((u - 0.35) / 0.16), back = ease((u - 0.5) / 0.3) * (1 - ease((u - 0.85) / 0.15)); hand = want(0.50 + up * 0.10 - back * 0.45, -0.72 + up * 1.10 + back * 0.12, 0.02 + up * 0.25 + back * 0.38); hint = [right[0] * s * 1.1 - fwd[0] * 0.4, 0.1, right[2] * s * 1.1 - fwd[2] * 0.4]; }      // one claw up, down into them, and out to the side with what it caught; then the other
    else if (rake) { const u = (t * RAKE + i * 0.5) % 1, up = u < 0.35 ? ease(u / 0.35) : 1 - ease((u - 0.35) / 0.16), back = ease((u - 0.5) / 0.3) * (1 - ease((u - 0.85) / 0.15)); hand = want(0.97 - up * 0.17 - back * 0.45, -0.20 + up * 0.66 - back * 0.08, -0.12 + up * 0.72 + back * 0.66); hint = [right[0] * s * 1.1 - fwd[0] * 0.3, -0.2, right[2] * s * 1.1 - fwd[2] * 0.3]; }      // an arm goes up and out wide, comes round and rakes across the chest, tears out again
    else if (hop) { const q = i ? JP.R : JP.L, n = Math.max(1, Math.hypot(...q) * 1.03); hand = want(q[0] / n, q[1] / n, q[2] / n); hint = K.guard ? [fwd[0] * 0.5 + right[0] * s, -0.6, fwd[2] * 0.5 + right[2] * s] : add(app(R[CHE], [0, -0.35, 0.6]), right, s * 0.9); }
    else if (stun) { const w = t * 8.5 + i * 2.4 + idx; hand = shot ? want(0.26 + Math.sin(w) * 0.20, -0.46 + Math.cos(w * 0.8) * 0.20, 0.44) : want(0.30 + Math.sin(w) * 0.12, -0.05 + Math.cos(w) * 0.14, 0.52); hint = [right[0] * s * 0.6 - fwd[0] * 0.5, -0.8, right[2] * s * 0.6 - fwd[2] * 0.5]; }      // arms out, feeling for balance
    else if (K.guard) { hand = want(0.60 + swing * 0.3, 0.12 + bob * 0.02 * amp - swing * 0.08, 0.02); hint = [fwd[0] + right[0] * s * 0.12, -1.05, fwd[2] + right[2] * s * 0.12]; }      // forearms up in front of him, edge to edge: two shields
    else if (lurk) hand = amp < 0.15 ? want(0.42, -0.78, 0.14) : want(0.45 - Math.sin(ph + (i ? Math.PI : 0)) * 0.42 * amp, -0.72 + Math.max(0, bob) * 0.16, 0.16);
    else if (clb) { hand = want(0.34, 0.42 + bob * 0.42, 0.02); hint = add(right.map(v => v * s), [0, -0.6, 0]); }
    else if (jog && (style < 0.38 || (style > 0.66 && (i === (idx & 1))))) {                                                  // sprinters pump bent arms against the legs
      const a = Math.cos(ph + i * Math.PI + 0.35), go = Math.min(1, amp); hand = want(0.24 + a * 0.52 * go + swing * 0.4, -0.52 + Math.max(0, a) * 0.42 * go + swing * 0.4, 0.16 - Math.max(0, a) * 0.16); hint = [right[0] * s * 0.45 - fwd[0] * 1.1, -0.35, right[2] * s * 0.45 - fwd[2] * 1.1]; }
    else if (jog && style > 0.66) { const a = Math.cos(ph + i * Math.PI - 0.7); hand = want(-0.18 + a * 0.3, -0.86 + Math.abs(a) * 0.1, 0.3 + Math.sin(ph * 2 + idx) * 0.08); hint = [right[0] * s - fwd[0] * 0.6, -0.4, right[2] * s - fwd[2] * 0.6]; if (swing > 0.05) hand = want(0.6 + swing * 0.3, -0.2 + swing * 0.3, 0.1); }       // a dead arm thrown about by the run
    else if (jog) { const a = Math.cos(ph + i * Math.PI + 0.3); hand = want(0.60 + reach * 0.2 + a * 0.24 + swing * 0.15, -0.16 - reach * 0.22 + a * 0.16 + swing * 0.3 * (s > 0 ? 1 : 0.5), out * 0.8 + Math.sin(ph + i) * 0.07 - swing * 0.2); }          // the rest reach for you, hands heaving with every stride
    else if (run) hand = want(0.72 + reach * 0.14 + swing * 0.12, -0.12 - reach * 0.26 + bob * 0.09 * amp + swing * 0.3 * (s > 0 ? 1 : 0.5), out * 0.7 - swing * 0.2);          // sprinting: arms out, grabbing
    else hand = want(0.22 + reach * 0.3 * (s > 0 ? 1 : 0.5) + swing * 0.55 + bob * 0.18 * amp, -0.86 + reach * 0.25 + swing * 0.7, out + 0.05 - swing * 0.25);
    if (HT && !body) { const k = HT.k * A * (HT.s * s > 0.15 ? 1.35 : 0.55), g = HT.belly * Math.max(0, HT.k); hand = [hand[0] + (fwd[0] * HT.fb * 0.62 + right[0] * HT.lr * 0.4) * k, hand[1] + 0.22 * Math.abs(k), hand[2] + (fwd[2] * HT.fb * 0.62 + right[2] * HT.lr * 0.4) * k]; if (g > 0.05) { const c = add(T[SPI], fwd, 0.26 * S); hand = hand.map((v, j) => mix(v, c[j] + right[j] * s * 0.08, Math.min(0.85, g))); } }      // the arm on that side is flung; a hit in the belly, both go to it
    if (MN) { const q = i ? MN.R : MN.L, n = Math.max(1, Math.hypot(...q) * 1.03), h = want(q[0] / n, q[1] / n, q[2] / n); hand = hand.map((v, j) => mix(v, h[j], MN.w)); hint = [right[0] * s * 0.6 - fwd[0] * 0.45, -0.7, right[2] * s * 0.6 - fwd[2] * 0.45]; }
    if (AP) { const q = i ? AP.R : AP.L, n = Math.max(1, Math.hypot(...q) * 1.03), h = want(q[0] / n, q[1] / n, q[2] / n); hand = hand.map((v, j) => mix(v, h[j], AP.w)); }
    const q = ik(sh, hand, l1, l2, hint), fr = frame(sub(q.end, q.mid), q.bend), rest = frame(sub(J['ha' + sd], J['la' + sd]), [0, 0, 1]);
    const droop = body || lurk ? 0.1 : sit ? -0.3 : 0.35 - swing * 0.9, cR = Math.cos(droop), sR = Math.sin(droop);
    limb(ARM[i], sh, ['ua' + sd, 'la' + sd, 'ha' + sd], hand, hint, l1, l2, [0, 0, 1], mulT(mul(fr, [1, 0, 0, 0, cR, -sR, 0, sR, cR]), rest));
  }
  // ---- skinning matrices: x' = R*(x - rest)*S + T, packed as three vec4 rows per bone
  const B = pack(J, R, T, S, body && body.hs, LF !== STILL ? { [CHE]: [[0, 0, 1], LF.chest * 1.4] } : null);
  const eye = add(T[HEA], app(R[HEA], sub(J.headTop, J.head)), S * 0.5);
  const look = app(R[HEA], [0, 0, -1]), gaze = (s) => add(T[HEA], app(R[HEA], [s * 0.032 + J.headTop[0] - J.head[0], (J.headTop[1] - J.head[1]) * 0.20, -0.088]), S);
  return { B, T, R, head: eye, look, eyes: [gaze(-1), gaze(1)], hands: [T[7], T[10]], S };
}

/** Shortest distance between the lines a-b and c-d. */
function gap(a, b, c, d) {
  const u = sub(b, a), v = sub(d, c), w = sub(a, c), A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), n = A * C - B * B; let s = n > 1e-9 ? Math.max(0, Math.min(1, (B * E - C * D) / n)) : 0, t = C > 1e-9 ? (B * s + E) / C : 0;
  if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -D / (A || 1))); } else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (B - D) / (A || 1))); } return len(sub(add(w, u, s), v.map(q => q * t)));
}
/** What it costs to have an arm (shoulder, elbow, wrist) inside the gun. gun: { lines: [[a, b], ...] in the world, r: how far off the middle of the sleeve has to stay }. */
const inTheWay = (gun, sh, e, w) => { const near = add(e, sub(w, e), 0.72); let m = 0; for (const [a, b] of gun.lines) m = Math.max(m, gun.r - gap(e, near, a, b), gun.r - gap(sh, e, a, b)); return m * 1500; };

/**
 * Where the elbow goes, so that the wrist stays straight: of all the places it can be (a circle round the line from shoulder to wrist) the one where the forearm runs
 * most nearly the way the hand points (a), without lifting the elbow over the shoulder or pushing it into the ribs. s: 1 right, -1 left. test/wrists.js measures the result.
 */
export function elbowFor(sh, w, a, l1, l2, right, s, gun) {
  let u = sub(w, sh); const d0 = len(u) || 1e-4, k = Math.max(1, Math.min(1.42, d0 / ((l1 + l2) * 0.995))); u = u.map(v => v / d0); l1 *= k; l2 *= k;
  const d = Math.min(d0, (l1 + l2) * 0.999), al = (d * d + l1 * l1 - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - al * al)), n = Math.hypot(u[0], u[1], u[2]) || 1, e1 = unit(Math.abs(u[1]) > 0.98 ? [1, 0, 0] : [-u[2] / n, 0, u[0] / n]), e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]], an = len(a) || 1;
  let best = null, bc = 1e9, bt = 0; const cost = (t) => {
    const r = e1.map((v, j) => v * Math.cos(t) + e2[j] * Math.sin(t)), p = add(add(sh, u, al), r, h), f = sub(p, w), out = dot(sub(p, sh), right) * s + 0.17, c = Math.acos(Math.max(-1, Math.min(1, dot(f, a) / (len(f) || 1) / an))) * 57.3 + 260 * Math.max(0, p[1] - sh[1] + 0.08) + 220 * Math.max(0, 0.17 - out) + (gun ? inTheWay(gun, sh, p, w) : 0);
    if (c < bc) { bc = c; best = r; bt = t; }
  };
  for (let i = 0; i < 24; i++) cost(i / 24 * Math.PI * 2); for (const d2 of [0.13, 0.065, 0.033]) { const t = bt; cost(t - d2); cost(t + d2); }
  return best;
}

/**
 * Bones for a survivor. q: { hip:[x,y,z], yaw, pit (torso pitch, any angle), roll, headPitch, headYaw, ankles:[L,R], toes:[pitch L,R], footYaw, kneeHint, wrists:[L,R], elbowHint(side), twist, arms:[L,R] (which way each hand points back along its arm; the elbow then follows the hand) }.
 * Arms stretch by up to a few percent when a gun is held far out, so the sleeve always meets the hand.
 */
export function poseSoldier(J, q) {
  const S = q.S || 1, R = new Array(BONES), T = new Array(BONES), st = new Array(BONES).fill(null), tw = q.twist || 0, L = (n, m) => len(sub(J[n], J[m])) * S;
  const child = (b, p, jb, jp) => { T[b] = add(T[p], app(R[p], sub(J[jb], J[jp])), S); };
  const LF = q.lf || STILL; R[PEL] = ypr(q.yaw, q.pit * (q.lying ? 1 : 0.6), q.roll); T[PEL] = q.hip;
  const aim = aimPitch(q.aim || 0), low = share(2)[0];                                     // aiming up or down bends the back joint by joint: three tenths in the waist, the rest in the chest. The shoulders, and so the gun and both arms, go with it
  R[SPI] = ypr(q.yaw + tw * 0.4, q.pit + aim * low, q.roll); child(SPI, PEL, 'spine', 'pelvis');
  R[CHE] = ypr(q.yaw + tw, q.pit * (q.lying ? 1 : 1.25) - (q.lying ? 0 : 0.05) + aim, q.roll); child(CHE, SPI, 'chest', 'spine');
  R[NEC] = ypr(q.yaw + tw * 0.4 + (q.headYaw || 0) * 0.4, (q.pit + aim + q.headPitch) / 2, q.roll); child(NEC, CHE, 'neck', 'chest');
  if (LF.chest) st[CHE] = [[0, 0, 1], LF.chest];
  R[HEA] = ypr(q.yaw + (q.headYaw || 0), q.headPitch, q.headRoll || 0); child(HEA, NEC, 'head', 'neck');
  const limb = (ids, root, [ja, jb, jc], target, hint, restHint, endR, maxStretch) => {
    let l1 = L(ja, jb), l2 = L(jb, jc); const need = len(sub(target, root)) / ((l1 + l2) * 0.995), k = Math.max(1, Math.min(maxStretch, need)); l1 *= k; l2 *= k;
    const g = ik(root, target, l1, l2, hint), d1 = sub(J[jb], J[ja]), d2 = sub(J[jc], J[jb]);
    T[ids[0]] = root; T[ids[1]] = g.mid; T[ids[2]] = g.end; R[ids[0]] = mulT(frame(sub(g.mid, root), g.bend), frame(d1, restHint)); R[ids[1]] = mulT(frame(sub(g.end, g.mid), g.bend), frame(d2, restHint)); R[ids[2]] = endR || R[ids[1]];
    if (k > 1) { st[ids[0]] = [unit(d1), k - 1]; st[ids[1]] = [unit(d2), k - 1]; }
  };
  const right = [Math.cos(q.yaw), 0, -Math.sin(q.yaw)];
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, sd = i ? 'R' : 'L', hip = add(T[PEL], app(R[PEL], sub(J['th' + sd], J.pelvis)), S);
    limb(LEG[i], hip, ['th' + sd, 'ca' + sd, 'ft' + sd], q.ankles[i], add(q.kneeHint, right, s * 0.12), [0, 0, -1], q.footR ? q.footR[i] : ypr(q.yaw - s * 0.14, q.toes ? q.toes[i] : 0), 1);
    const sh = add(T[CHE], app(R[CHE], sub(J['ua' + sd], J.chest)), S); sh[1] += LF.lift + LF.hunch * 0.022; const a = q.arms && q.arms[i]; limb(ARM[i], sh, ['ua' + sd, 'la' + sd, 'ha' + sd], q.wrists[i], a ? elbowFor(sh, q.wrists[i], a, L('ua' + sd, 'la' + sd), L('la' + sd, 'ha' + sd), right, s, q.gun && q.gun[i]) : q.elbowHint(s), [0, 0, 1], null, 1.42);
  }
  const NAMES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uaL', 'laL', 'haL', 'uaR', 'laR', 'haR', 'thL', 'caL', 'ftL', 'thR', 'caR', 'ftR'], B = new Float32Array(BONES * 12);
  for (let b = 0; b < BONES; b++) {
    let M = R[b]; if (st[b]) { const [u, e] = st[b], K = new Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) K[c * 3 + r] = (c === r ? 1 : 0) + e * u[c] * u[r]; M = mul(M, K); }
    const off = sub(T[b], app(M, J[NAMES[b]]).map(v => v * S));
    for (let r = 0; r < 3; r++) { B[b * 12 + r * 4] = M[r] * S; B[b * 12 + r * 4 + 1] = M[3 + r] * S; B[b * 12 + r * 4 + 2] = M[6 + r] * S; B[b * 12 + r * 4 + 3] = off[r]; }
  }
  return { B, T, R, head: add(T[HEA], app(R[HEA], sub(J.headTop, J.head)), S * 0.5) };
}

// ---------------------------------------------------------------- shaders: the world's fragment shader with baked maps swapped in
const VS = `
attribute vec4 aP; attribute vec2 aT; attribute vec4 aJ; attribute vec4 aW; attribute vec4 aF0; attribute vec4 aF1; attribute vec4 aF2; attribute vec4 aF3;
uniform mat4 uVP; uniform mat4 uLightVP; uniform vec4 uB[${BONES * 3}]; uniform vec4 uQ; uniform vec3 uTints[5];
uniform vec4 uLife[4]; uniform vec3 uPivot[${BONES}]; uniform vec4 uEyeL; uniform vec4 uEyeR; uniform float uFace;
uniform vec4 uAlight; varying vec4 vAlight; varying vec3 vRest; varying vec4 vLife; varying vec3 vEye;
varying vec3 vWorld; varying vec2 vUV; varying vec4 vLP; varying vec3 vCol; varying vec3 vR0; varying vec3 vR1; varying vec3 vR2;
void main(){
  vec4 face = uLife[0], gaze = uLife[1], hair = uLife[2], coat = uLife[3]; float reg = floor(aP.w * 65535.0 + 0.5), ti = reg < 4.5 ? reg : reg < 5.5 ? 4.0 : 3.0;
  vec4 p = vec4(aP.xyz * uQ.w + uQ.xyz, 1.0), r0 = vec4(0.0), r1 = vec4(0.0), r2 = vec4(0.0); vec3 rest = p.xyz, full = vec3(0.0); vEye = vec3(clamp((1.0 - max(max(aW.x, aW.y), max(aW.z, aW.w))) * 2.0, 0.0, 1.0), 0.0, 0.0);      // for an eye: where on the ball; for cloth: how close to a joint
  p.xyz += (aF0.xyz * 0.020 * face.x + aF1.xyz * 0.012 * face.y + aF2.xyz * 0.050 * face.z + aF3.xyz * 0.010 * face.w) * uFace;
  if (reg > 4.5 && reg < 5.5) {                                                       // the eyeball turns in its socket
    vec3 c = p.x < 0.5 * (uEyeL.x + uEyeR.x) ? uEyeL.xyz : uEyeR.xyz, d = p.xyz - c; float cy = cos(gaze.x), sy = sin(gaze.x), cp = cos(gaze.y), sp = sin(gaze.y);
    d = vec3(d.x, cp * d.y - sp * d.z, sp * d.y + cp * d.z); d = vec3(cy * d.x + sy * d.z, d.y, -sy * d.x + cy * d.z); p.xyz = c + d; vEye = d;
  }
  for (int k = 0; k < 4; k++) { float w = k == 0 ? aW.x : k == 1 ? aW.y : k == 2 ? aW.z : aW.w; int b = int((k == 0 ? aJ.x : k == 1 ? aJ.y : k == 2 ? aJ.z : aJ.w) + 0.5) * 3; vec4 q0 = uB[b], q1 = uB[b + 1], q2 = uB[b + 2]; r0 += q0 * w; r1 += q1 * w; r2 += q2 * w; full += sqrt(q0.xyz * q0.xyz + q1.xyz * q1.xyz + q2.xyz * q2.xyz) * w; }
  // averaging two turned bones makes everything between them thinner, like a bent straw: so the flesh is measured from the joint it bends round and given its full length back
  vec3 j = uPivot[int(max(aJ.x, aW.y > 0.02 ? aJ.y : aJ.x) + 0.5)], f = mix(vec3(1.0), clamp(full / max(sqrt(r0.xyz * r0.xyz + r1.xyz * r1.xyz + r2.xyz * r2.xyz), vec3(0.0001)), 1.0, 1.7), 0.9), q = (p.xyz - j) * f + j;
  vec4 w = vec4(dot(r0.xyz, q) + r0.w, dot(r1.xyz, q) + r1.w, dot(r2.xyz, q) + r2.w, 1.0);
  float loose = aF1.w * aF1.w, hang = aF2.w * aF2.w; w.xyz += hair.xyz * loose + coat.xyz * hang; w.y += dot(coat.xz, coat.xz) * hang * 1.4;
  vWorld = w.xyz; vUV = aT; vLP = uLightVP * w; vCol = uTints[int(ti)]; vR0 = r0.xyz * f; vR1 = r1.xyz * f; vR2 = r2.xyz * f; vAlight = uAlight; vRest = rest; vLife = vec4(reg, aF0.w, gaze.z, gaze.w);
  gl_Position = uVP * w;
}`;
/** The crowd version: everything a figure needs sits in one row of a float texture, so one draw call covers every figure that shares a mesh. Texels 0-50 bones, 51-55 tints, 56 (burn, glow), 57 on fire (client/blaze.js), 58-61 face, eyes, hair and coat (client/life.js). */
const ROW = 64, MAXN = 320, VSI = VS.replace(`uniform vec4 uB[${BONES * 3}]; uniform vec4 uQ; uniform vec3 uTints[5];`, `attribute float aI; uniform sampler2D uCrowd; uniform vec4 uQ; varying vec3 vBurn;
vec4 tx(float c) { return texture2DLod(uCrowd, vec2((c + 0.5) / ${ROW}.0, (aI + 0.5) / ${MAXN}.0), 0.0); }`)
  .replace('int b = int(', 'float b = floor(').replace('+ 0.5) * 3;', '+ 0.5) * 3.0;').replace('q0 = uB[b]', 'q0 = tx(b)').replace('q1 = uB[b + 1]', 'q1 = tx(b + 1.0)').replace('q2 = uB[b + 2]', 'q2 = tx(b + 2.0)').replace('uniform vec4 uLife[4];', '').replace(/uLife\[(\d)\]/g, (_, k) => `tx(${58 + +k}.0)`).replace('vCol = uTints[int(ti)];', 'vCol = tx(51.0 + ti).xyz; vBurn = tx(56.0).xyz;').replace('vAlight = uAlight;', 'vAlight = tx(57.0);');
const crowdFS = (fs) => fs.replace('uniform vec3 uBurn;', 'varying vec3 vBurn;').replace(/uBurn/g, 'vBurn');
/** Fire on the skin itself. vAlight: how strongly it burns, how charred it is, how high the fire has climbed (metres up the body at rest), a seed.
 *  The skin blackens in patches, glows in the cracks, and thin fire runs up over it, thickest along the outline. All of it is fixed to the body, so it moves with every limb. */
const ALIGHT_FS = `
  vec3 fireGlow = vec3(0.0);
  if (vAlight.x + vAlight.y > 0.01) {
    vec3 rp = vRest; float c1 = vnoise3(rp * 6.5 + vAlight.w * 31.0).x, c2 = vnoise3(rp * 24.0 + 5.0).x, reach = smoothstep(0.0, 0.30, vAlight.z - rp.y + (c1 - 0.5) * 0.7);
    float ch = smoothstep(0.0, 0.30, vAlight.y * reach * 1.25 - c1 * 0.62 - c2 * 0.22), fr = 1.0 - abs(dot(n, normalize(uCam - vWorld)));
    base = mix(base, vec3(0.030, 0.024, 0.021) * (0.45 + 1.1 * c2), ch * 0.94); uSpecM *= 1.0 - 0.5 * ch;
    float cr = 1.0 - abs(2.0 * vnoise3(rp * 41.0 + vAlight.w * 7.0).x - 1.0); cr *= cr; cr *= cr; fireGlow += vec3(1.30, 0.20, 0.022) * cr * cr * ch * smoothstep(0.42, 0.72, c1 * 0.5 + vnoise3(rp * 11.0 + 2.0).x * 0.5) * (0.10 + 0.90 * vAlight.x) * (0.55 + 0.9 * vnoise3(vec3(rp.xz * 5.0, uTime2 * 1.7)).x) * 1.3;
    float f = vnoise3(vec3(rp.x * 15.0, rp.y * 5.0 - uTime2 * 4.2, rp.z * 15.0) + vAlight.w * 19.0).x * 0.52 + vnoise3(vec3(rp.x * 37.0, rp.y * 13.0 - uTime2 * 9.0, rp.z * 37.0)).x * 0.30 + vnoise3(vec3(rp.x * 5.0, rp.y * 3.0 - uTime2 * 2.0, rp.z * 5.0) + 3.0).x * 0.18;
    f = smoothstep(0.53 - 0.13 * fr, 0.80 - 0.10 * fr, f) * vAlight.x * reach; fireGlow += mix(vec3(1.05, 0.15, 0.012), vec3(2.30, 1.10, 0.27), f) * f * f * 1.15;
  }`;
/** Hair (region 6) is strips with the strands cut out of them; the eyes of the living (region 5) are painted here: white, iris, a pupil that widens, all under a wet cornea. skinT: how much light comes through; ao: how hidden from the sky. */
const HAIR_EYE_FS = `vec4 mk4 = texture2D(uMsk, vUV); vec3 tn = texture2D(uNrm, vUV).xyz * 2.0 - 1.0, mk = mk4.rgb, partC = vec3(0.0); float ao = mk4.a, skinT = clamp(vLife.y, 0.0, 1.0), part = floor(vLife.x + 0.5); bool isHair = part > 5.5, isEye = part > 4.5 && part < 5.5;
  if (isHair) {
    float kk = floor(vUV.x * 16.0), ac = fract(vUV.x * 16.0), al = vUV.y, far = smoothstep(2.0, 9.0, length(uCam - vWorld)), bend = ac + 0.10 * sin(al * 3.0 + kk);
    float s1 = vnoise3(vec3(bend * 9.0 + kk * 17.0, al * 1.1, kk * 3.1)).x, s2 = vnoise3(vec3(bend * 38.0 + kk * 7.0, al * 1.7, kk * 5.3)).x, edge = 4.0 * ac * (1.0 - ac);
    if (s1 * 0.50 + s2 * 0.50 + 0.55 * sqrt(edge) - al * al * (0.42 + 0.25 * s1) - (1.0 - smoothstep(0.0, 0.22, al)) * (0.15 + 0.55 * s2) * (1.0 - far) < mix(0.57, 0.34, far)) discard;
    partC = vCol * uHairC * 0.85 * (0.55 + 0.90 * mix(s2, 0.5, far)) * mix(0.50, 1.12, smoothstep(0.0, 0.55, al)); mk = vec3(0.0, 0.20 + 0.25 * s2, 0.0); ao = mix(0.35, 0.95, al); skinT = 0.0;
    tn = normalize(normalize(vRest - uHead) + vec3(s2 - 0.5, 0.0, s1 - 0.5) * 0.55);
  } else if (isEye) {
    vec3 q = vRest - (vRest.x < 0.5 * (uEyeL.x + uEyeR.x) ? uEyeL.xyz : uEyeR.xyz); float hs = uEyeL.w, f = length(q.xy) / hs, a = atan(q.y, q.x), lid = smoothstep(0.0125, 0.0045, abs(vEye.y) / hs); tn = normalize(vEye);
    float ir = 1.0 - smoothstep(0.0057, 0.0062, f), pr = mix(0.0014, 0.0034, vLife.z), fib = vnoise3(vec3(a * 9.0, f * 260.0, 3.0)).x, ring = smoothstep(0.0042, 0.0060, f);
    vec3 white = vec3(0.66, 0.62, 0.58) * (1.0 - 0.35 * smoothstep(0.006, 0.013, f)); white = mix(white, vec3(0.50, 0.14, 0.11), 0.45 * smoothstep(0.0068, 0.0125, f) * smoothstep(0.52, 0.66, vnoise3(vec3(a * 6.0, f * 420.0, 9.0)).x));
    vec3 col1 = uIris.rgb * (0.55 + 0.95 * fib) * (1.0 - 0.70 * ring); col1 = mix(col1, uIris.rgb * vec3(1.5, 1.2, 0.8), (1.0 - smoothstep(pr, pr + 0.0016, f)) * 0.4); col1 = mix(col1, vec3(0.004), 1.0 - smoothstep(pr - 0.0003, pr + 0.0003, f));
    partC = mix(white, col1, ir) * mix(0.45, 1.0, lid); mk.g = 1.0; ao = mix(0.5, 1.0, lid); skinT = 0.0; if (q.z < 0.0) tn = normalize(tn + vec3(q.xy / hs, 0.0) * 30.0 * ir);
  } else if (skinT > 0.01 && length(uCam - vWorld) < 3.5) { vec4 po = vnoise3(vRest * 820.0), pq = vnoise3(vRest * 310.0); tn = normalize(tn + (po.yzw + pq.yzw) * 0.075); mk.g *= 0.75 + 0.5 * po.x; }
  float cloth = part > 0.5 && part < 4.5 && abs(part - 3.0) > 0.5 ? 1.0 - smoothstep(0.25, 0.45, mk.g) : 0.0, hide = 0.0, offK = 0.0, grainK = 1.0; vec3 strand = vec3(0.0, -1.0, 0.0);
  if (isHair) { vec3 rn = normalize(vRest - uHead), dr = vec3(rn.x, -0.55, rn.z - 0.15); dr = normalize(dr - rn * dot(dr, rn)); strand = normalize(vec3(dot(vR0, dr), dot(vR1, dr), dot(vR2, dr))); offK = (vnoise3(vec3(vUV.x * 620.0, 1.0, 3.0)).x - 0.5) * 0.24; }
  else if (cloth > 0.0) {                                                                // folds from afar, stitches and the grain of leather up close. All of it fixed to the body at rest
    float cd = length(uCam - vWorld), near = 1.0 - smoothstep(1.8, 4.2, cd), fd = 1.0 - smoothstep(9.0, 18.0, cd); vec3 tc = texture2D(uTex, vUV).rgb; hide = step(3.5, part) * smoothstep(1.7, 2.6, tc.r / max(tc.b, 0.01)); mk.g *= mix(0.35, 1.0, hide);
    if (fd > 0.0) { vec4 fo = foldSlope(vRest, vEye.x); tn = normalize(tn - (fo.xyz - tn * dot(fo.xyz, tn)) * fd * mix(1.0, 0.35, hide)); grainK = 1.0 - 0.22 * smoothstep(0.15, 0.9, 1.0 - fo.w) * fd * (1.0 - hide); }
    if (near > 0.0) { vec4 g1 = vnoise3(vRest * 430.0), g2 = vnoise3(vRest * 190.0), wa = vnoise3(vRest * vec3(620.0, 70.0, 620.0)), we = vnoise3(vRest * vec3(70.0, 620.0, 70.0)); tn = normalize(tn + mix((wa.yzw + we.yzw) * 0.17, g1.yzw * 0.15 + g2.yzw * 0.09, hide) * near * cloth); grainK *= 1.0 + (mix((wa.x + we.x) * 0.5, g1.x * 0.5 + g2.x * 0.5, hide) - 0.5) * mix(0.66, 0.22, hide) * near * cloth; mk.g += 0.22 * hide * near * cloth * (0.6 + 0.8 * g2.x); }
  }                                   // pores
  `;
/** What hair and cloth add to each lamp (the same ideas as client/pbr.js, in the game's own units): the two bands of light round a head of hair (Kajiya and Kay), the fuzz at the edge of a fold, and no lamp light in the crease under a collar or a strap. */
const STRAND_GLSL = `
vec3 hairShine(vec3 t, vec3 n, vec3 v, vec3 l, vec3 c, float off){ vec3 h = normalize(l + v); float a = dot(normalize(t + n * (off - 0.10)), h), b = dot(normalize(t + n * (off + 0.12)), h); return (vec3(0.085) * pow(max(1.0 - a * a, 0.0), 60.0) + c * 0.75 * pow(max(1.0 - b * b, 0.0), 11.0)) * smoothstep(-0.25, 0.55, dot(n, l)); }
/** computeFabricSheen of client/pbr.js */
vec3 fuzzShine(vec3 n, vec3 v, vec3 l, vec3 c){ float rim = pow(1.0 - max(dot(n, v), 0.0), 3.2), wrap = clamp((dot(n, l) + 0.45) / 1.45, 0.0, 1.0); return mix(c, vec3(1.0), 0.02 + 0.30 * smoothstep(0.0, 0.30, dot(c, vec3(0.333)))) * rim * wrap * 0.42; }
/** Slope of the folds and creases in the cloth at a spot of the body at rest (perturbClothNormal of client/pbr.js, worked out instead of measured: this shader has no dFdx). xyz: slope, w: how deep in a crease. */
vec4 foldSlope(vec3 p, float bent){
  float fx = p.x * 0.9 + p.z * 0.7, a = fx * 14.0 + p.y * 22.0 + sin(fx * 8.0) * 1.5, b = fx * 26.0 - p.y * 18.0 + p.z * 12.0; vec3 gx = vec3(0.9, 0.0, 0.7), g = cos(a) * (gx * (14.0 + 12.0 * cos(fx * 8.0)) + vec3(0.0, 22.0, 0.0)) * 0.29 - sin(b) * (gx * 26.0 + vec3(0.0, -18.0, 12.0)) * 0.16;
  vec4 m = vnoise3(p * vec3(9.0, 17.0, 9.0) + vec3(0.0, fx * 5.0, 0.0)), s = vnoise3(p * vec3(19.0, 37.0, 19.0) + 4.0); float u = 2.0 * m.x - 1.0, w = 2.0 * s.x - 1.0, r1 = 1.0 - abs(u), r2 = 1.0 - abs(w), k = 0.55 + 1.3 * bent;
  g += (-4.0 * r1 * sign(u) * m.yzw * vec3(9.0, 17.0, 9.0) * 0.7 - 4.0 * r2 * sign(w) * s.yzw * vec3(19.0, 37.0, 19.0) * 0.3) * k; return vec4(g * 0.012, (r1 * r1 * 0.7 + r2 * r2 * 0.3) * k);
}
float contactK(float nl, float a){ return clamp(abs(nl) + 2.0 * a * a - 1.0, 0.0, 1.0); }
`;
/** Turn the world fragment shader into the character one (same lights, fog and tone-mapping). */
export function skinFS(fs) {
  const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('models.js: shader changed, missing ' + a); return s.replace(a, b); };
  fs = swap(fs, 'varying vec3 vNor;', 'varying vec3 vR0; varying vec3 vR1; varying vec3 vR2; varying vec4 vAlight; varying vec3 vRest; varying vec4 vLife; varying vec3 vEye; uniform vec4 uEyeL; uniform vec4 uEyeR; uniform vec3 uHead; uniform vec3 uHairC; uniform vec4 uIris; uniform sampler2D uNrm; uniform sampler2D uMsk; uniform vec3 uBurn;');
  fs = swap(fs, 'vec3 n = normalize(vNor);', HAIR_EYE_FS + 'vec3 n = normalize(vec3(dot(vR0, tn), dot(vR1, tn), dot(vR2, tn))); float uSpecM = mk.g * 0.85; float uEmitM = max(max(uEmit, uBurn.z), mk.b * min(1.0, uBurn.y - 2.0 * step(1.9, uBurn.y)));');
  fs = fs.split('col += vec3(uFlash);').join('col += fireGlow * EYEK * 0.42 + vec3(uFlash) + vec3(1.0, 0.62, 0.04) * (isEye ? 1.0 : 0.0) * smoothstep(0.42, 0.7, mk.b) * step(1.9, uBurn.y) * (uBurn.y - 2.0) * EYEK;'); fs = fs.replace(/uniform vec3 uBurn;/, 'uniform vec3 uBurn;\n#ifdef HDR\n#define EYEK 2.4\n#else\n#define EYEK 0.6\n#endif\n');                    // the eyes of the infected glow yellow (their glow is passed as 2 + g)
  // the skin of the infected is marked by 4 added to its red (deadSkin): grey most of the colour out of it, darken it, take the wet shine off. Wounds (mask) stay as they are
  fs = swap(fs, 'texture2D(uTex, vUV).rgb * mix(vCol, uTint, uUseTint);', 'texture2D(uTex, vUV).rgb; { float dead = step(3.0, vCol.r) * mk.r; vec3 tc = vCol - vec3(4.0 * step(3.0, vCol.r), 0.0, 0.0); base *= mix(vec3(1.0), tc, mk.r) * uBurn.x; base = mix(base, mix(vec3(dot(base, vec3(0.30, 0.59, 0.11))), base, DEADC) * DEADL, dead); uSpecM *= 1.0 - 0.45 * dead; } if (isHair || (isEye && uIris.w > 0.5)) base = partC; base *= grainK;' + ALIGHT_FS);
  // each lamp: bands on hair, fuzz on cloth, nothing in the creases
  fs = swap(fs, 'vec3 E = lc * att * cone * 1.32; col += brdf(n, V, l, alb, f0, rough, bleed) * E + alb * E * 0.085;', 'vec3 E = lc * att * cone * 1.32; if (part > 0.5 && !isEye && !isHair) E *= mix(1.0, contactK(dot(n, l), ao), 0.75); col += brdf(n, V, l, alb, f0, rough, bleed) * E * (isHair ? 0.80 : 1.0) + alb * E * 0.085; if (isHair) col += hairShine(strand, n, V, l, alb, offK) * E; else if (cloth > 0.0) col += fuzzShine(n, V, l, alb) * mix(1.0, 0.35, hide) * cloth * ao * E;');
  fs = swap(fs, 'if (uRim > 0.0) col +=', 'if (cloth > 0.0) col += (alb * 0.6 + 0.030) * (amb * 1.4 + env * 0.5) * pow(1.0 - nv, 3.0) * mix(1.0, 0.3, hide) * cloth * ao; if (isHair) col += hairShine(strand, n, V, Ls, alb, offK) * uSunCol * uLight * sh; if (uRim > 0.0) col +=');
  fs = fs.replace('uniform vec3 uBurn;', 'uniform vec3 uBurn; uniform vec2 uDead;\n#define DEADL uDead.x\n#define DEADC uDead.y\n');
  const i = fs.indexOf('void main(){\n  if (uOutlineOn'); if (i < 0) throw new Error('models.js: shader main moved');
  return '#define SKIN\n' + fs.slice(0, i) + STRAND_GLSL + fs.slice(i).replace(/uSpec\b/g, 'uSpecM').replace(/uEmit\)/g, 'uEmitM)').replace('max(uEmitM,', 'max(uEmit,');
}

const Z = {
  skin: [[1, 1, 1], [0.9, 0.95, 0.88], [1.08, 1, 0.92], [0.8, 0.84, 0.78], [1.05, 0.9, 0.86]],
  shirt: [[0.42, 0.12, 0.1], [0.16, 0.22, 0.34], [0.52, 0.5, 0.44], [0.22, 0.28, 0.18], [0.12, 0.12, 0.13], [0.55, 0.42, 0.2], [0.27, 0.15, 0.26], [0.66, 0.66, 0.64], [0.2, 0.3, 0.42], [0.45, 0.35, 0.3]],
  pants: [[0.15, 0.17, 0.22], [0.25, 0.22, 0.18], [0.12, 0.12, 0.12], [0.3, 0.28, 0.22], [0.2, 0.25, 0.32], [0.35, 0.32, 0.26]],
  hair: [[0.12, 0.1, 0.08], [0.3, 0.2, 0.11], [0.42, 0.39, 0.36], [0.07, 0.06, 0.06], [0.5, 0.38, 0.2]],
};
const DRESS = { lurker: { shirt: [0.058, 0.054, 0.066], pants: [0.075, 0.075, 0.095], hair: [0.035, 0.030, 0.042] }, tether: { shirt: [0.150, 0.112, 0.068], pants: [0.13, 0.13, 0.14] }, spider: { pants: [0.13, 0.12, 0.11] }, bloater: { shirt: [0.72, 0.68, 0.56], pants: [0.2, 0.23, 0.3] }, spitter: { hair: [0.09, 0.09, 0.07], shirt: [0.27, 0.24, 0.3], pants: [0.14, 0.14, 0.13] }, brute: { pants: [0.2, 0.19, 0.18] }, clown: { shirt: [0.86, 0.72, 0.2], pants: [0.3, 0.12, 0.42] }, cop: { shirt: [0.16, 0.24, 0.42], pants: [0.06, 0.075, 0.13], hair: [0.1, 0.08, 0.06] }, coach: { shirt: [0.62, 0.1, 0.08], pants: [0.42, 0.4, 0.36], hair: [0.42, 0.39, 0.36] }, vanguard: { pants: [0.21, 0.2, 0.17] }, rammer: { shirt: [0.6, 0.27, 0.07], pants: [0.17, 0.18, 0.2] }, weeper: { shirt: [0.8, 0.78, 0.74], hair: [0.86, 0.85, 0.8] } };

// the specials' skin: the paint (art/specs.py, shade) and this together make it 30% darker and greener than it was. Wounds are masked out, so they stay red
for (const k of ['lurker', 'tether', 'bloater', 'spitter', 'rammer', 'crawler', 'vanguard', 'brute']) (DRESS[k] ||= {}).skin = [0.60, 0.61, 0.50]; DRESS.spider.skin = [0.78, 0.78, 0.68];

const deadSkin = (c) => [c[0] + 4, c[1], c[2]];
const ONE = [1, 1, 1];

/** r: { gl, program, FS, state, uniforms... } supplied by gl.js. */
export function createModels(r) {
  const { gl } = r, set = {}; let prog = null, dead = false, index = null, tint = new Float32Array(15);
  const fail = (e) => { if (!dead) console.warn('character models off, using the simple bodies: ' + (e && e.message || e)); dead = true; };
  try { if (gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) < 110) throw new Error('too few shader uniforms'); prog = r.program(VS, skinFS(r.FS), ['aP', 'aT', 'aJ', 'aW', 'aI', 'aF0', 'aF1', 'aF2', 'aF3']); } catch (e) { fail(e); }
  // the crowd: one float texture, one instance attribute. Without WebGL2 (or float textures) every figure is drawn on its own, as before.
  let crowd = null; const data = new Float32Array(ROW * 4 * MAXN), queue = new Map(); let rows = 0;
  if (prog && gl.texStorage2D && gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 5) try {
    const p = r.program(VSI, crowdFS(skinFS(r.FS)), ['aP', 'aT', 'aJ', 'aW', 'aI', 'aF0', 'aF1', 'aF2', 'aF3']), t = gl.createTexture(), ib = gl.createBuffer();
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ROW, MAXN); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.activeTexture(gl.TEXTURE0);
    gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, MAXN * 4, gl.DYNAMIC_DRAW); if (gl.getError()) throw new Error('float texture refused'); crowd = { p, t, ib };
  } catch (e) { console.warn('drawing the horde one by one: ' + (e && e.message || e)); }
  const tex = (url, unit, form = gl.RGB) => new Promise((ok, no) => {
    const im = new Image(); im.onerror = () => no(new Error('missing ' + url));
    im.onload = () => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, form, form, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.activeTexture(gl.TEXTURE0); r.dirty(); ok(t); };
    im.src = url;
  });
  async function load(name) {
    if (set[name] || dead) return; const m = set[name] = { ready: false }, info = index[name];
    try {
      const get = fetch(`/models/${name}.bin`).then(q => { if (!q.ok) throw new Error('missing ' + name); return q.arrayBuffer(); });
      const [buf, c, n, k] = await Promise.all([get, tex(`/models/${name}.c.webp`, 0), tex(`/models/${name}.n.webp`, 2), tex(`/models/${name}.m.webp`, 3, gl.RGBA)]);
      m.lods = info.lods.map(l => { const vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, l.v, l.nv * 36), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(buf, l.i, l.ni), gl.STATIC_DRAW); return { vb, ib, n: l.ni }; });
      r.dirty(); Object.assign(m, { c, n, k, crowd: /^(common|clown|cop|coach)/.test(name), J: info.j, q: [...info.min, info.ext], piv: new Float32Array(NAMES.flatMap(k => info.j[k])), eyeL: [...info.j.eyeL, info.hs], eyeR: [...info.j.eyeR, info.hs], hc: [(info.j.eyeL[0] + info.j.eyeR[0]) / 2, info.j.eyeL[1] + 0.02 * info.hs, info.j.eyeL[2] + 0.085 * info.hs], hair: info.hair, iris: info.iris ? [...info.iris, 1] : [0, 0, 0, 0], f: info.f, ready: true });
    } catch (e) { m.failed = true; console.warn('model ' + name + ': ' + e.message); }
  }
  /** Start downloading everything (call once, e.g. when the lobby opens). */
  async function preload() {
    if (index) return; index = {};
    const bin = (n) => fetch(n).then(q => { if (!q.ok) throw new Error('missing ' + n); return n.endsWith('.json') ? q.json() : q.arrayBuffer(); });
    Promise.all([Promise.all(['car', 'car_hatch', 'car_suv'].map(n => bin(`/models/${n}.bin`))), bin('/models/props.bin'), bin('/models/props.json'), bin('/models/big.bin'), bin('/models/big.json'), bin('/models/scene.bin'), bin('/models/scene.json'), bin('/models/story.bin'), bin('/models/story.json'), bin('/models/heli.bin'), bin('/models/heli.json'), bin('/models/fair.bin'), bin('/models/fair.json')]).then(a => r.setScenery(...a)).catch(e => console.warn('street models: ' + e.message));       // maps keep the simple shapes then
    if (dead) return;
    try { const q = await fetch('/models/models.json'); if (!q.ok) throw new Error('no models.json'); index = await q.json(); } catch (e) { return fail(e); } 
    for (const op of [true, false]) { const todo = Object.keys(index).filter(n => n.startsWith('op_') === op); await Promise.all([0, 1, 2].map(async () => { while (todo.length) await load(todo.shift()); })); if (op && r.ready) r.ready(); }       // survivors first (the menu shows them), then the infected
  }

  // from one thing to the next in a sixth of a second: the bones of the last frame, carried along with the body, melt into the new ones
  const fades = new Map();
  function fade(e, p, t) {
    const key = e.st * 100 + (e.did ? e.did.k.length + 20 : 0) + (e.near ? 7 : 0) + (e.st < 3 && (e.atk ?? 9) < 0.5 ? 50 : 0); let c = fades.get(e.id); if (!c || t - c.t > 0.4 || t < c.t) { if (fades.size > 200) fades.clear(); fades.set(e.id, c = { key, at: -9, B: null, last: null }); }
    const shift = (B, k, out) => { for (let b = 0; b < BONES; b++) for (let r = 0; r < 4; r++) for (let q = 0; q < 3; q++) out[b * 12 + q * 4 + r] = B[b * 12 + q * 4 + r] + (r === 3 ? k * [e.rx, e.ry, e.rz][q] : 0); return out; };
    if (c.key !== key) { c.key = key; c.at = t; c.B = c.last; } const u = (t - c.at) / 0.16;
    if (c.B && u < 1 && !(e.pc && e.pc.n > 0 && e.pc.p === p)) { const k = u * u * (3 - 2 * u), old = shift(c.B, 1, new Float32Array(BONES * 12)); for (let i = 0; i < BONES * 12; i++) p.B[i] = old[i] + (p.B[i] - old[i]) * k; if (e.pc) e.pc.n = 0; }
    c.t = t; c.last = shift(p.B, -1, c.last && c.last !== c.B ? c.last : new Float32Array(BONES * 12));
  }
  const COLD = [0, 0, 0, 0];
  function draw(e, t, o = {}) {
    if (dead || !index) return null;
    const idx = Math.floor((e.seed || 0.5) * 9973), list = KINDS[e.k] || KINDS.common, m = set[list[(idx >> 2) % list.length]];
    if (!m || !m.ready) return null; const limbs = e.k === 'spider' ? set.spiderarm : null; if (e.k === 'spider') { if (!limbs || !limbs.ready) return null; m.J2 = limbs.J; }
    // a figure far away is posed less often and carried along in between; a corpse that has settled is never posed again
    const pc = e.pc, cam = r.state.cam; let p;
    if (!o.corpse && e.id != null && e.st !== 10 && Math.hypot(e.rx - cam[0], e.rz - cam[2]) < 20) {
      const hunting = e.st === 1 || e.st === 2 || e.st === 7 || e.st === 9, hitting = (e.atk ?? 9) < 0.6 || e.st === 5 || e.st === 8 || e.st === 11;
      e.lf = live(e.id, t, { x: e.rx, y: e.ry, z: e.rz, yaw: e.ra, size: m.f, sp: e.speed || 0, look: hunting ? e.look : null, mad: true, shout: hitting ? 1 : hunting ? 0.35 : 0, pain: e.hit && t - e.hit.t0 < 0.4 ? 1 : 0, rain: r.wet ? r.wet(e.rx, e.ry + 1.5, e.rz) : 0, busy: true });
      const at = [e.rx, e.ry, e.rz], foot = (i) => e.toes && e.toes[i] && Math.hypot(e.toes[i][0] - e.rx, e.toes[i][2] - e.rz) < 1.5 ? [e.toes[i][0], 0, e.toes[i][2]] : [at[0], 0, at[2]], F = [foot(0), foot(1)];
      plant(e.id, t, r.ground ? r.ground() : null, F, e.ry, e.st === 4 || e.st === 13 || e.st === 14 ? 1 : 0); e.steps = [F[0][1], F[1][1]];
    } else e.lf = e.steps = null;
    if (pc && pc.p && pc.st === e.st && pc.m === m && --pc.n > 0) { p = pc.p; const d = [e.rx - pc.x, e.ry - pc.y, e.rz - pc.z]; if (d[0] || d[1] || d[2]) { for (const Q of [p.B, ...(p.arms || [])]) for (let b = 0; b < BONES; b++) for (let k = 0; k < 3; k++) Q[b * 12 + k * 4 + 3] += d[k]; for (const v of [p.head, ...p.eyes, ...(p.T || p.hands)]) for (let k = 0; k < 3; k++) v[k] += d[k]; } }
    else { p = m.J2 ? poseSpider(m.J, m.J2, e, t, o) : o.corpse && o.corpse.rag ? ragPose(m.J, o.corpse.rag, e, t, () => o.corpse.rag.pose && o.corpse.rag.pose.T ? o.corpse.rag.pose : e.k === 'brute' ? poseApe(m.J, { ...e, st: 0, rear: 0.3 }, t) : pose(m.J, e, t, {}), o.corpse) : e.k === 'brute' && !o.corpse && e.st !== 13 ? poseApe(m.J, e, t) : pose(m.J, e, t, o); if (pc) { const d = Math.hypot(e.rx - cam[0], e.rz - cam[2]); pc.p = p; pc.st = e.st; pc.m = m; pc.n = o.corpse ? ((o.corpse.rag ? o.corpse.rag.done : t - o.corpse.t0 > 0.8) ? 1e9 : 1) : d > 34 ? 4 : d > 24 ? 3 : d > 15 ? 2 : 1; } }
    if (e.id != null && !o.corpse && !p.arms) fade(e, p, t);
    if (pc) { pc.x = e.rx; pc.y = e.ry; pc.z = e.rz; }
    const D = DRESS[e.k] || {}, pick = (a, k) => a[k % a.length], T = [deadSkin(D.skin || (e.k === 'common' ? pick(Z.skin, idx).map(v => v * 0.88) : ONE)), D.shirt || pick(Z.shirt, idx >> 3), D.pants || pick(Z.pants, idx >> 5), D.hair || pick(Z.hair, idx >> 4), [1, 1, 1]];
    const hot = (o.corpse ? o.corpse.fz : e.fz) || COLD;
    submit(m, p.B, [e.rx, e.ry, e.rz], T, o.heat ? 1.6 : o.corpse && o.corpse.fire && !o.corpse.fz ? 0.2 : 0.8, o.corpse ? 2 : e.k === 'weeper' && e.st === 6 ? 2.35 : 3, o.ghost ? 0.35 : 1, !!o.batch, o.heat ? 0.75 : 0, hot, e.lf ? e.lf.B : o.corpse ? GONE : STILL.B);
    if (p.arms) for (const Q of p.arms) submit(limbs, Q, [e.rx, e.ry, e.rz], T, o.heat ? 1.6 : o.corpse && o.corpse.fire && !o.corpse.fz ? 0.2 : 0.8, o.corpse ? 2 : 3, o.ghost ? 0.35 : 1, !!o.batch, o.heat ? 0.75 : 0, hot);
    return p;
  }
  const GONE = new Float32Array(16); GONE[0] = 0.35; GONE[2] = 0.45; GONE[6] = 1;                  // the dead: lids half down, mouth open
  const lodOf = (m, at) => { const cam = r.state.cam, dist = Math.hypot(at[0] - cam[0], at[1] - cam[1], at[2] - cam[2]), zoom = r.state.fov < 0.7 ? 2 : 1, k = (rows > 40 ? 0.7 : 1) * (m.crowd ? 0.75 : 1); return m.lods[Math.min(m.lods.length - 1, dist > 24 * zoom * k ? 2 : dist > 11 * zoom * k ? 1 : 0)]; };
  /** What belongs to the model rather than to the figure: its joints (bends are measured from them), eyes, hair. */
  function own(U, m) { gl.uniform4fv(U.uQ, m.q); gl.uniform3fv(U['uPivot[0]'], m.piv); gl.uniform4fv(U.uEyeL, m.eyeL); gl.uniform4fv(U.uEyeR, m.eyeR); gl.uniform1f(U.uFace, m.f); if (U.uHairC) { gl.uniform3fv(U.uHairC, m.hair); gl.uniform4fv(U.uIris, m.iris); gl.uniform3fv(U.uHead, m.hc); } }
  /** Draw everything queued with `batch`: one call per mesh and level of detail. */
  function flush() {
    last = null; if (!rows) return 0; const n = rows; rows = 0; const { p, t, ib } = crowd, U = p.u; let calls = 0;
    gl.useProgram(p.p); r.common(U); gl.uniform2f(U.uDead, LIVE.skinLight, LIVE.skinColour); gl.uniform1i(U.uNrm, 2); gl.uniform1i(U.uMsk, 3); gl.uniform1i(U.uCrowd, 5); gl.uniform1f(U.uAlpha, 1);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW, n, gl.RGBA, gl.FLOAT, data);
    const ids = new Float32Array(n); let at = 0; for (const q of queue.values()) { q.at = at; for (const i of q.rows) ids[at++] = i; } gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ids);
    gl.enableVertexAttribArray(4); gl.vertexAttribDivisor(4, 1);
    last = [...queue.values()];
    for (const q of queue.values()) {
      own(U, q.m); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, q.m.n); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, q.m.k); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, q.m.c);
      attribs(q.l); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 4, q.at * 4);
      gl.drawElementsInstanced(gl.TRIANGLES, q.l.n, gl.UNSIGNED_SHORT, 0, q.rows.length); r.state.tris += q.l.n / 3 * q.rows.length; calls++;
    }
    gl.vertexAttribDivisor(4, 0); gl.disableVertexAttribArray(4); unface(); queue.clear(); r.dirty(); return calls;
  }
  /** Depth of everything drawn this frame, seen from the light (the moving shadows). */
  let last = null, solo = [], tag = null, dp = null, dpi = null; const tagged = new Map();
  function depth(vp) {
    dp ||= r.program(VS, r.SH_FS, ['aP', 'aT', 'aJ', 'aW', 'aI', 'aF0', 'aF1', 'aF2', 'aF3']); gl.useProgram(dp.p); gl.uniformMatrix4fv(dp.u.uVP, false, vp);
    for (const s of solo) { gl.uniform4fv(dp.u['uB[0]'], s.B); gl.uniform4fv(dp.u['uLife[0]'], s.life); own(dp.u, s.m); const l = s.m.lods[Math.min(1, s.m.lods.length - 1)]; attribs(l); gl.drawElements(gl.TRIANGLES, l.n, gl.UNSIGNED_SHORT, 0); }
    solo = [];
    if (last && crowd) {
      dpi ||= r.program(VSI, r.SH_FS, ['aP', 'aT', 'aJ', 'aW', 'aI', 'aF0', 'aF1', 'aF2', 'aF3']); gl.useProgram(dpi.p); gl.uniformMatrix4fv(dpi.u.uVP, false, vp); gl.uniform1i(dpi.u.uCrowd, 5); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, crowd.t); gl.activeTexture(gl.TEXTURE0); gl.enableVertexAttribArray(4); gl.vertexAttribDivisor(4, 1);
      for (const q of last) { const l = q.m.lods[q.m.lods.length - 1]; own(dpi.u, q.m); attribs(l); gl.bindBuffer(gl.ARRAY_BUFFER, crowd.ib); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 4, q.at * 4); gl.drawElementsInstanced(gl.TRIANGLES, l.n, gl.UNSIGNED_SHORT, 0, q.rows.length); }
      gl.vertexAttribDivisor(4, 0); gl.disableVertexAttribArray(4);
    }
    unface(); r.dirty();
  }
  /** Flat shapes of the figures drawn under a tag since the last call: [{ tag, col, a }]. */
  let fp = null;
  function flat(list, vp) {
    fp ||= r.program(VS, 'precision mediump float; uniform vec4 uC; void main(){ gl_FragColor = uC; }', ['aP', 'aT', 'aJ', 'aW', 'aI', 'aF0', 'aF1', 'aF2', 'aF3']); gl.useProgram(fp.p); gl.uniformMatrix4fv(fp.u.uVP, false, vp);
    for (const q of list) { const s = tagged.get(q.tag); if (!s) continue; gl.uniform4f(fp.u.uC, q.col[0] * q.a, q.col[1] * q.a, q.col[2] * q.a, q.a); gl.uniform4fv(fp.u['uB[0]'], s.B); gl.uniform4fv(fp.u['uLife[0]'], s.life); own(fp.u, s.m); const l = s.m.lods[Math.min(1, s.m.lods.length - 1)]; attribs(l); gl.drawElements(gl.TRIANGLES, l.n, gl.UNSIGNED_SHORT, 0); }
    tagged.clear(); unface(); r.dirty();
  }
  function attribs(l) {
    gl.bindBuffer(gl.ARRAY_BUFFER, l.vb); for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 4, gl.UNSIGNED_SHORT, true, 36, 0); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 36, 8); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, 36, 12); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 36, 16);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(5 + i); gl.vertexAttribPointer(5 + i, 4, gl.BYTE, true, 36, 20 + i * 4); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, l.ib);
  }
  function unface() { for (let i = 5; i < 9; i++) gl.disableVertexAttribArray(i); }
  /** Rest joints of a survivor model, or null while it is loading. */
  const survivor = (name) => { const m = !dead && index && set['op_' + name.toLowerCase()]; return m && m.ready ? m.J : null; };
  function soldier(name, q, tc) { const m = set['op_' + name.toLowerCase()], p = poseSoldier(m.J, q); submit(m, p.B, q.hip, [ONE, ONE, ONE, ONE, tc], 0.95, 1, 1, false, 0, COLD, q.lf ? q.lf.B : STILL.B); return p; }
  function submit(m, B, at, T, burn, glow, alpha, batch, heat = 0, hot = COLD, life = STILL.B) {
    const l = lodOf(m, at), U = prog.u;
    if (batch && crowd && alpha === 1 && rows < MAXN) {
      const o = rows * ROW * 4; data.set(B, o); T.forEach((c, i) => data.set(c, o + (51 + i) * 4)); data[o + 224] = burn; data[o + 225] = glow; data[o + 226] = heat; data.set(hot, o + 228); data.set(life, o + 232);
      let q = queue.get(l); if (!q) queue.set(l, q = { m, l, rows: [] }); q.rows.push(rows++); return;
    }
    if (alpha === 1) { const s = { m, B: Float32Array.from(B), life: Float32Array.from(life) }; if (gl.texStorage2D) { solo.push(s); if (solo.length > 24) solo.shift(); } if (tag != null) tagged.set(tag, s); }
    T.forEach((c, i) => tint.set(c, i * 3));
    gl.useProgram(prog.p); r.common(U); gl.uniform2f(U.uDead, LIVE.skinLight, LIVE.skinColour);                                                       // camera, sun, fog and dynamic lights, same as the world
    gl.uniform4fv(U['uB[0]'], B); gl.uniform4fv(U['uLife[0]'], life); own(U, m); gl.uniform3fv(U['uTints[0]'], tint); gl.uniform1i(U.uNrm, 2); gl.uniform1i(U.uMsk, 3); gl.uniform3f(U.uBurn, burn, glow, heat); gl.uniform4fv(U.uAlight, hot); gl.uniform1f(U.uAlpha, alpha);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, m.n); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, m.k); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, m.c);
    attribs(l); gl.drawElements(gl.TRIANGLES, l.n, gl.UNSIGNED_SHORT, 0); r.state.tris += l.n / 3; unface(); r.dirty();
  }
  return { draw, flush, depth, flat, set tag(v) { tag = v; }, survivor, soldier, preload, get info() { return { off: dead, crowd: !!crowd, ready: Object.keys(set).filter(n => set[n].ready), failed: Object.keys(set).filter(n => set[n].failed) }; } };
}
