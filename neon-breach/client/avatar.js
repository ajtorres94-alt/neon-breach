// Realistic soldier avatar: lofted torso/head/limb meshes, 2-bone IK for legs and arms, camo uniform, plate carrier,
// helmet / headgear, gloves, boots, face details. Drawn at human proportions (~1.78 m). Hitboxes live in shared/ and are unchanged.
import { twoBone } from './kinematics.js';
import { live, plant, STILL } from './life.js';
import { flashStar } from './flash.js';
import { bodyPose, swingU, cock } from './melee.js';
import * as G from './geom.js';
import { drawGun } from './guns.js';
import { drawGunHands, drawLooseHand, bendWrist, HOLD } from './hands.js';
import { pinPose, HELD } from './pinned.js';
import { foot, reloadHand, carePose } from './survive.js';
import { MOUTHS } from './tongue.js';
import { poseSoldier } from './models.js';
import { throwU, bodyThrow, drawThrowHand } from './throwables.js';

const S = (y, rx, rz, cx = 0, cz = 0) => ({ y, rx, rz, cx, cz });
/** Catmull-Rom subdivision of loft stations (n extra sections between each pair) so silhouettes are curved instead of faceted. */
function smoothSt(st, n = 3) {
  const out = [], P = (i) => st[Math.max(0, Math.min(st.length - 1, i))], cr = (a, b, c, d, t) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < n; k++) {
    const t = k / n, f = (key) => cr(P(i - 1)[key] || 0, P(i)[key] || 0, P(i + 1)[key] || 0, P(i + 2)[key] || 0, t);
    out.push({ y: f('y'), rx: Math.max(0, f('rx')), rz: Math.max(0, f('rz')), cx: f('cx'), cz: f('cz') });
  }
  out.push(st[st.length - 1]); return out;
}
const SM = (st, seg) => G.genLoft(smoothSt(st), seg);
const MESH = {
  torso: () => SM([S(0, 0.165, 0.105), S(0.1, 0.155, 0.1), S(0.2, 0.17, 0.105), S(0.34, 0.205, 0.12), S(0.46, 0.215, 0.125), S(0.53, 0.17, 0.1), S(0.57, 0.08, 0.06), S(0.58, 0.0, 0.0)], 32),
  vest: () => SM([S(0.16, 0.185, 0.122), S(0.3, 0.222, 0.138), S(0.45, 0.232, 0.142), S(0.5, 0.2, 0.125), S(0.51, 0.0, 0.0)], 32),
  head: () => SM([S(-0.12, 0.0, 0.0), S(-0.115, 0.03, 0.04, 0, -0.01), S(-0.09, 0.062, 0.078, 0, -0.012), S(-0.04, 0.08, 0.095), S(0.02, 0.088, 0.103), S(0.07, 0.086, 0.1), S(0.115, 0.066, 0.08), S(0.14, 0.03, 0.04), S(0.148, 0.0, 0.0)], 36),
  helmet: () => SM([S(0, 0.108, 0.125, 0, 0.005), S(0.04, 0.112, 0.13, 0, 0.005), S(0.09, 0.1, 0.118), S(0.125, 0.07, 0.085), S(0.14, 0.03, 0.04), S(0.145, 0, 0)], 36),
  limb: () => SM([S(-0.5, 0.78, 0.78), S(-0.3, 0.94, 0.94), S(0, 1.0, 1.0), S(0.3, 0.9, 0.9), S(0.5, 0.74, 0.74)], 24),
  hair: () => SM([S(0.0, 0.092, 0.108, 0, 0.004), S(0.05, 0.094, 0.108), S(0.1, 0.076, 0.09), S(0.14, 0.03, 0.045), S(0.15, 0, 0)], 28),
};
MESH.traps = () => SM([S(0.0, 0.2, 0.1), S(0.05, 0.17, 0.095), S(0.1, 0.1, 0.075), S(0.15, 0.06, 0.058), S(0.19, 0.052, 0.052)], 16);          // trapezius slope from the shoulders into the neck
MESH.plate = () => SM([S(-0.17, 0.095, 0.014), S(-0.13, 0.125, 0.02), S(0.0, 0.14, 0.022), S(0.12, 0.14, 0.022), S(0.15, 0.1, 0.017), S(0.17, 0.05, 0.01)], 14);   // ballistic plate (squashed, used front and back)
MESH.pack = () => SM([S(-0.19, 0.11, 0.05), S(-0.16, 0.15, 0.062), S(-0.04, 0.165, 0.07), S(0.1, 0.16, 0.068), S(0.17, 0.12, 0.055), S(0.2, 0.05, 0.035)], 18);   // rounded assault pack
MESH.pouch = () => SM([S(-0.07, 0.03, 0.022), S(-0.05, 0.036, 0.026), S(0.04, 0.036, 0.026), S(0.07, 0.03, 0.022)], 10);                                          // magazine pouch
const mesh = (R, k) => R.loftMesh('av' + k, MESH[k]);
const BOOTST = [[0.15, 0.0, 0.034, 0.05], [0.12, 0.005, 0.052, 0.066], [0.04, 0.0, 0.056, 0.064], [-0.06, -0.012, 0.054, 0.052], [-0.16, -0.03, 0.05, 0.038], [-0.24, -0.045, 0.04, 0.028], [-0.275, -0.05, 0.018, 0.016]];
const bootMesh = (R) => R.loftMesh('avboot', () => G.genPath(BOOTST.map(([z, y, a, b]) => ({ p: [0, y, z], a, b, n: 2.8 })), 18));

const skinTone = (op) => op.skin;
const CAMO_DEFAULT = ['camoUrban', 'camoDesert', 'camoWood', 'camoDesert', 'camoMulti', 'camoUrban'];

/** Where the elbow or knee of a limb from a to b goes. */
const ik = (a, b, l1, l2, hint) => twoBone(a, b, l1, l2, hint).mid;

const BOOT = [0.1, 0.085, 0.07], SOLE = [0.04, 0.04, 0.04], GLOVE = [0.09, 0.09, 0.1], WEBBING = [0.17, 0.17, 0.15], TAN = [0.42, 0.36, 0.26];

/** Spy outfit on the torso: white shirt front, team-coloured tie, lapels, jacket buttons, shoulder holster, belt. */
function agentKit(rb, TP, R, pl, tc, op, pit) {
  const suit = op.suit, dk = suit.map(c => c * 0.7);
  rb(0, 0.04, 0, 0.35, 0.07, 0.23, [0.05, 0.04, 0.04], 0.025); rb(0, 0.04, -0.12, 0.05, 0.04, 0.02, [0.7, 0.62, 0.4], 0.008, 0, 0.9);   // belt + buckle
  rb(0, 0.38, -0.132, 0.1, 0.24, 0.018, [0.93, 0.93, 0.95], 0.008, 0, 0.1);                   // shirt front
  rb(0, 0.46, -0.145, 0.034, 0.1, 0.014, tc, 0.006, 0.45);                                      // tie (team colour)
  rb(0, 0.37, -0.147, 0.03, 0.22, 0.012, tc.map(c => c * 0.85), 0.006, 0.35);
  for (const e of [-1, 1]) { rb(e * 0.07, 0.4, -0.146, 0.05, 0.26, 0.02, dk, 0.01, 0, 0.1); rb(e * 0.095, 0.5, -0.14, 0.05, 0.03, 0.03, dk, 0.01); }   // lapels
  rb(0, 0.23, -0.148, 0.014, 0.014, 0.012, [0.05, 0.05, 0.05], 0.004, 0, 0.8);                  // button
  rb(0.15, 0.4, -0.138, 0.05, 0.012, 0.012, [0.95, 0.95, 0.95], 0.004);                         // pocket square
  for (const e of [-1, 1]) rb(e * 0.11, 0.5, -0.01, 0.06, 0.02, 0.22, dk, 0.01);                // shoulder seams
  rb(-0.19, 0.28, -0.03, 0.07, 0.22, 0.1, [0.06, 0.05, 0.05], 0.025, 0, 0.35);                  // shoulder holster, left ribs
  rb(0, 0.3, 0.115, 0.34, 0.5, 0.01, dk.map(c => c * 0.9), 0.01);                               // jacket back vent line
}

/**
 * o: { op, tc (team colour rgb), tm (team mode), gun, accent, gold, flash, wpn }
 */
/** Soften every box on a character: corner radii are roughly doubled (clamped to half the smallest side). */
export function drawSoldier(R, pl, t, o) {
  const rbox0 = R.rbox;
  R.rbox = (x, y, z, sx, sy, sz, yaw, pitch, col, r = 0.02, em, al, sp, roll) => rbox0(x, y, z, sx, sy, sz, yaw, pitch, col, Math.min(Math.max(r * 2.4, 0.01), Math.min(sx, sy, sz) * 0.48), em, al, sp, roll);
  try { drawSoldierRaw(R, pl, t, o); } finally { R.rbox = rbox0; }
}
function drawSoldierRaw(R, pl, t, o) {
  const { op, tc, gun } = o, agent = op.hat === 'agent', camo = agent ? 'fabric' : (op.camo || CAMO_DEFAULT[0]);
  const cy = Math.cos(pl.ra), sy = Math.sin(pl.ra);
  const wp = (lx, ly, lz) => [pl.rx + cy * lx + sy * lz, pl.ry + ly, pl.rz - sy * lx + cy * lz];
  const lod = o.lod || 0, skin = skinTone(op), white = agent ? op.suit.map(c => c * 0.55) : [1, 1, 1];
  if (!pl.al && !(pl.pin && R.survivorModel && R.survivorModel(op.name))) { drawDead(R, pl, t, o, wp, skin, camo); return; }
  const J = R.survivorModel && R.survivorModel(op.name);
  if (J && pl.pin) { drawPinned(R, pl, t, o, skin, J); return; }
  if (J) { drawModelled(R, pl, t, o, wp, skin, J); return; }                                  // the Blender model, once it has loaded
  const ch = pl.crouch ? 0.72 : 1, lean = (pl.lean || 0) * 0.3 * (pl.crouch ? 0.8 : 1);
  const amp = Math.min(1, pl.speed / 4), ph = pl.walk * 3;
  // ---- legs (2-bone IK with a walk cycle)
  const hipY = 0.93 * ch - (pl.crouch ? 0.04 : 0), fwd = [-sy, 0, -cy], L1 = 0.44, L2 = 0.45;
  const pit = pl.crouch ? -0.35 : -0.05 - amp * 0.06 - Math.max(0, Math.min(1, (pl.speed - 8.3) / 2)) * 0.14;                       // torso pitch (forward lean)
  const cp = Math.cos(pit), sp = Math.sin(pit);
  const TP = (lx, ly, lz) => wp(lean + lx, hipY + (cp * ly - sp * lz), sp * ly + cp * lz);   // torso-space -> world
  const TPo = (lx, ly, lz) => TP(lx, ly - 0.04, lz);
  R.texture(camo, 2);
  const limb = mesh(R, 'limb');
  const feet = [];
  for (let i = 0; i < 2; i++) {
    const side = i ? 0.1 : -0.1, f = ph + i * Math.PI, st = Math.sin(f), lift = Math.max(0, Math.cos(f)) * 0.17 * amp;
    const hip = wp(side + lean * 0.4, hipY, 0), stride = pl.crouch ? 0.16 : 0.38;
    const ankle = wp(side, 0.1 + lift, -st * stride * amp - (pl.crouch ? 0.14 : 0));
    const knee = ik(hip, ankle, L1, L2, fwd);
    R.span(limb, hip[0], hip[1], hip[2], knee[0], knee[1], knee[2], 0.088, white, 0.05);
    R.span(limb, knee[0], knee[1], knee[2], ankle[0], ankle[1] + 0.02, ankle[2], 0.066, white, 0.05);
    feet.push({ ankle, knee, lift, side, hip });
  }
  R.texture('plain');
  for (const { ankle, knee, lift, side, hip } of feet) {
    const bx = ankle[0] - sy * 0.07, bz = ankle[2] - cy * 0.07, tilt = lift > 0.04 ? 0.35 : 0;
    R.drawMesh(bootMesh(R), bx, ankle[1] - 0.03, bz, R.rotate(pl.ra, tilt), agent ? 0.95 : 1.0, agent ? 0.8 : 1, 1, agent ? [0.03, 0.03, 0.035] : BOOT, 0, 1, agent ? 0.8 : 0.25);
    R.rbox(bx, ankle[1] - 0.085, bz, 0.12, 0.035, 0.32, pl.ra, tilt, SOLE, 0.012);
    if (!agent) R.span(R.meshes.cyl, ankle[0], ankle[1] + 0.02, ankle[2], ankle[0] + (knee[0] - ankle[0]) * 0.2, ankle[1] + 0.2, ankle[2] + (knee[2] - ankle[2]) * 0.2, 0.062, BOOT, 0.2);   // boot shaft
    if (!agent && lod < 1) { // boot detail: toe cap, heel counter, laces + eyelets, tread blocks, blousing band
      const af = (d, y) => [ankle[0] + fwd[0] * d, ankle[1] + y, ankle[2] + fwd[2] * d], dk = [0.055, 0.05, 0.045];
      const tc2 = af(0.2, -0.045); R.rbox(tc2[0], tc2[1], tc2[2], 0.108, 0.07, 0.1, pl.ra, tilt, dk, 0.03, 0, 1, 0.35);
      const hl = af(-0.065, -0.02); R.rbox(hl[0], hl[1], hl[2], 0.1, 0.1, 0.06, pl.ra, tilt, dk, 0.025, 0, 1, 0.3);
      for (let k = 0; k < 6; k++) { const q = af(0.0 + k * 0.032, 0.058 - k * 0.006 + tilt * k * 0.01); R.rbox(q[0], q[1], q[2], 0.07, 0.01, 0.012, pl.ra, tilt, [0.55, 0.5, 0.4], 0.004); const e1 = af(k * 0.032, 0.056 - k * 0.006); for (const sd of [-0.036, 0.036]) R.sphere(e1[0] + Math.cos(pl.ra) * sd, e1[1], e1[2] - Math.sin(pl.ra) * sd, 0.008, 0.008, 0.008, [0.6, 0.6, 0.62], 0, 1, 0.9); }
      for (let k = 0; k < 5; k++) { const q = af(-0.06 + k * 0.07, -0.108); R.rbox(q[0], q[1], q[2], 0.1, 0.018, 0.034, pl.ra, tilt, [0.02, 0.02, 0.02], 0.006); }
      const bl = af(0.0, 0.2); R.tube(bl[0], bl[1] - 0.03, bl[2], bl[0], bl[1] + 0.04, bl[2], 0.074, 0.082, [0.3, 0.3, 0.22], 0.1);
      const tg = af(-0.05, 0.14); R.rbox(tg[0], tg[1], tg[2], 0.05, 0.05, 0.02, pl.ra, 0, [0.07, 0.07, 0.07], 0.008);     // pull tab
    }
    if (!agent && lod < 1) { // cargo pocket on the outer thigh with flap and button, plus a seam stripe
      const out = Math.sign(side) * 0.095, c = Math.cos(pl.ra), s2 = -Math.sin(pl.ra), m = [hip[0] + (knee[0] - hip[0]) * 0.5 + c * out * 0.9, hip[1] + (knee[1] - hip[1]) * 0.5, hip[2] + (knee[2] - hip[2]) * 0.5 + s2 * out * 0.9];
      R.rbox(m[0], m[1], m[2], 0.045, 0.14, 0.12, pl.ra, 0, [0.3, 0.3, 0.23], 0.015, 0, 1, 0.05);
      R.rbox(m[0] + c * Math.sign(out) * 0.024, m[1] + 0.05, m[2] + s2 * Math.sign(out) * 0.024, 0.016, 0.05, 0.12, pl.ra, 0, [0.26, 0.26, 0.2], 0.008);
      R.sphere(m[0] + c * Math.sign(out) * 0.034, m[1] + 0.03, m[2] + s2 * Math.sign(out) * 0.034, 0.011, 0.011, 0.011, [0.12, 0.12, 0.12], 0, 1, 0.8);
      const hk = [(hip[0] * 0.5 + knee[0] * 0.5), (hip[1] * 0.5 + knee[1] * 0.5), (hip[2] * 0.5 + knee[2] * 0.5)];
      R.rbox(hk[0] - fwd[0] * 0.08, hk[1] - 0.06, hk[2] - fwd[2] * 0.08, 0.02, 0.2, 0.012, pl.ra, 0, [0.22, 0.22, 0.17], 0.004);
    }
    const kp = [knee[0] + fwd[0] * 0.06, knee[1], knee[2] + fwd[2] * 0.06]; if (!agent) R.rbox(kp[0], kp[1], kp[2], 0.11, 0.14, 0.05, pl.ra, 0, [0.07, 0.07, 0.08], 0.02, 0, 1, 0.3);
  }
  // ---- torso, belt, vest
  const hipC = wp(lean, hipY - 0.04, 0);
  R.texture(camo, 2);
  R.drawMesh(mesh(R, 'torso'), hipC[0], hipC[1], hipC[2], R.rotate(pl.ra, pit), 1, 1, 1, white, 0, 1, 0.05);
  R.texture('fabric', 2);
  if (!agent) R.drawMesh(mesh(R, 'vest'), hipC[0], hipC[1], hipC[2], R.rotate(pl.ra, pit), 1, 1, 1, o.tm ? tc.map(c => c * 0.28 + 0.1) : WEBBING, 0, 1, 0.1);
  R.texture(camo, 2); R.drawMesh(mesh(R, 'traps'), hipC[0], hipC[1], hipC[2], R.rotate(pl.ra, pit), 1, 1, 1, white, 0, 1, 0.05);   // trapezius slope up to the neck
  R.texture('plain');
  const lf = (k, lx, ly, lz, col, spc = 0.2) => { const q = TPo(lx, ly, lz); R.drawMesh(mesh(R, k), q[0], q[1], q[2], R.rotate(pl.ra, pit), 1, 1, 1, col, 0, 1, spc); };
  const rb = (lx, ly, lz, sx, sy_, sz, col, r, em = 0, spc = 0.2) => { const q = TP(lx, ly - 0.04, lz); R.rbox(q[0], q[1], q[2], sx, sy_, sz, pl.ra, pit, col, r, em, 1, spc); };
  if (agent) agentKit(rb, TP, R, pl, tc, op, pit);
  else {
  rb(0, 0.04, 0, 0.35, 0.07, 0.23, [0.07, 0.07, 0.08], 0.025);                               // belt
  rb(0, 0.04, -0.12, 0.06, 0.05, 0.02, [0.55, 0.55, 0.5], 0.008, 0, 0.8);                    // buckle
  rb(0.2, -0.04, -0.06, 0.07, 0.2, 0.12, [0.1, 0.1, 0.11], 0.025);                           // thigh holster
  rb(0.17, 0.04, -0.01, 0.06, 0.1, 0.11, WEBBING, 0.02);
  for (const sx of [-0.105, -0.035, 0.035, 0.105]) lf('pouch', sx, 0.31, -0.168, TAN.map(c => c * 0.8), 0.1);   // magazine pouches
  rb(-0.1, 0.17, -0.14, 0.12, 0.09, 0.06, WEBBING, 0.02); rb(0.1, 0.17, -0.14, 0.12, 0.09, 0.06, WEBBING, 0.02);
  rb(0, 0.44, -0.145, 0.15, 0.06, 0.03, [0.1, 0.1, 0.11], 0.012);                            // admin panel
  rb(-0.15, 0.45, -0.1, 0.035, 0.035, 0.03, [0.08, 0.08, 0.08], 0.012);                      // radio mic
  lf('pack', 0, 0.3, 0.17, TAN.map(c => c * 0.75), 0.1);                                        // assault pack (lofted)
  lf('plate', 0, 0.33, -0.152, [0.16, 0.16, 0.15], 0.3);                                       // front plate
  rb(0, 0.28, 0.24, 0.22, 0.22, 0.04, TAN.map(c => c * 0.65), 0.03);
  if (lod < 1) { // plate-carrier detail: pouch flaps + snaps, MOLLE webbing, shoulder straps, cummerbund, pack straps, radio + antenna, hydration tube, patches
  for (const sx of [-0.105, -0.035, 0.035, 0.105]) { rb(sx, 0.39, -0.17, 0.06, 0.03, 0.025, TAN.map(c => c * 0.7), 0.01); rb(sx, 0.375, -0.188, 0.012, 0.012, 0.01, [0.6, 0.6, 0.6], 0.004, 0, 0.9); for (let k = 0; k < 3; k++) rb(sx - 0.02 + k * 0.02, 0.27 + 0.0, -0.18, 0.004, 0.09, 0.006, [0.1, 0.1, 0.1], 0.002); }
  for (const sd of [-1, 1]) for (let k = 0; k < 6; k++) rb(sd * 0.2, 0.18 + k * 0.045, -0.02, 0.012, 0.014, 0.12, [0.1, 0.1, 0.09], 0.003);
  for (let r = 0; r < 3; r++) for (let c2 = 0; c2 < 7; c2++) rb(-0.12 + c2 * 0.04, 0.2 + r * 0.0 + r * 0.0 - 0.07 + r * 0.04, -0.138, 0.032, 0.008, 0.01, [0.09, 0.09, 0.08], 0.002);
  for (const sd of [-1, 1]) { rb(sd * 0.12, 0.52, -0.01, 0.07, 0.026, 0.22, WEBBING.map(c => c * 0.8), 0.012); rb(sd * 0.12, 0.505, -0.12, 0.05, 0.03, 0.03, [0.1, 0.1, 0.1], 0.01); rb(sd * 0.14, 0.12, -0.15, 0.1, 0.1, 0.05, [0.1, 0.1, 0.11], 0.02); }   // shoulder straps, buckles, utility pouches
  rb(0, 0.11, -0.145, 0.34, 0.06, 0.03, [0.1, 0.1, 0.09], 0.012);                              // cummerbund band
  rb(0, 0.46, -0.158, 0.05, 0.018, 0.012, [0.8, 0.8, 0.75], 0.004);                           // name tape
  rb(0.18, 0.47, -0.04, 0.012, 0.07, 0.1, [0.65, 0.12, 0.12], 0.004);                         // shoulder flag patch
  rb(0.0, 0.54, 0.0, 0.05, 0.03, 0.02, [0.1, 0.1, 0.1], 0.008); rb(0.0, 0.52, -0.1, 0.12, 0.012, 0.01, [0.1, 0.1, 0.09], 0.003);   // drag handle + collar
  rb(0.1, 0.46, 0.235, 0.05, 0.12, 0.05, [0.12, 0.13, 0.12], 0.015); { const a0 = TP(0.1, 0.52, 0.235), a1 = TP(0.12, 0.92, 0.235); R.tube(a0[0], a0[1], a0[2], a1[0], a1[1], a1[2], 0.007, 0.004, [0.08, 0.08, 0.08], 0.5); }   // radio + whip antenna
  for (let k = 0; k < 7; k++) rb(-0.1 + k * 0.033, 0.3, 0.234, 0.026, 0.3, 0.008, TAN.map(c => c * 0.55), 0.003);        // pack compression straps
  { const h0 = TP(-0.08, 0.5, 0.2), h1 = TP(-0.05, 0.6, 0.0); R.tube(h0[0], h0[1], h0[2], h1[0], h1[1], h1[2], 0.01, 0.01, [0.1, 0.1, 0.1], 0.3); }    // hydration tube
  }
  // team identification: emissive chest strip + shoulder patches
  rb(0, 0.38, -0.16, 0.2, 0.026, 0.012, tc, 0.006, 0.9);
  }
  // ---- neck + head
  const head0 = TP(0, 0.64, -0.01), hpit = pl.rp;
  R.texture('skin', 1);
  const nk = TP(0, 0.55, -0.01); R.span(R.meshes.cyl, nk[0], nk[1], nk[2], head0[0], head0[1] - 0.02, head0[2], 0.052, skin, 0.05);
  if (agent) { const c0 = TP(0, 0.52, -0.01), c1 = TP(0, 0.6, -0.01); R.tube(c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], 0.066, 0.06, [0.92, 0.92, 0.94], 0.1); R.tube(c0[0], c0[1] - 0.02, c0[2], c1[0], c1[1] - 0.04, c1[2], 0.085, 0.07, op.suit.map(c => c * 0.8), 0.1); }
  const hp = [head0[0], head0[1] + 0.07, head0[2]];
  const HP = (dx, dy, dz) => { const c = Math.cos(hpit), s = Math.sin(hpit); const y = dy * c - dz * s, z = dy * s + dz * c; return [hp[0] + cy * dx + sy * z, hp[1] + y, hp[2] - sy * dx + cy * z]; };
  R.drawMesh(mesh(R, 'head'), hp[0], hp[1], hp[2], R.rotate(pl.ra, hpit), 1, 1, 1, skin, 0, 1, 0.05);
  R.texture('plain');
  const face = (dx, dy, dz, rx, ry, rz, col, em = 0, spc = 0) => { const q = HP(dx, dy, dz); R.sphere(q[0], q[1], q[2], rx, ry, rz, col, em, 1, spc, pl.ra, hpit); };
  const mask = op.hat === 'balaclava';
  if (!mask && lod < 1) {
    face(0, -0.02, -0.098, 0.016, 0.02, 0.02, skin.map(c => c * 0.94));                       // nose
    face(0, -0.065, -0.085, 0.03, 0.008, 0.02, skin.map(c => c * 0.7 + 0.1));                  // lips
    for (const e of [-1, 1]) { face(e * 0.088, -0.01, 0.0, 0.012, 0.03, 0.02, skin.map(c => c * 0.96)); face(e * 0.038, 0.02, -0.093, 0.049 * 0.45, 0.012, 0.012, skin.map(c => c * 0.4)); }
  }
  for (const e of [-1, 1]) { face(e * 0.037, 0.0, -0.088, 0.017, 0.011, 0.012, [0.95, 0.95, 0.93], 0, 0.3); face(e * 0.037, 0.0, -0.096, 0.007, 0.008, 0.006, op.eye || [0.16, 0.12, 0.1], 0, 0.8); }
  // hair / headgear
  const hairC = op.hair || [0.1, 0.07, 0.05], hatC = op.hatCol || [0.2, 0.2, 0.2];
  const hat = (k, col, sc = 1, up = 0, tex = 'plain') => { R.texture(tex, 2); R.drawMesh(mesh(R, k), hp[0], hp[1] - 0.0 + up, hp[2], R.rotate(pl.ra, hpit), sc, sc, sc, col, 0, 1, 0.1); R.texture('plain'); };
  const rbH = (dx, dy, dz, sx, sy_, sz, col, r, spc = 0.2, em = 0) => { const q = HP(dx, dy, dz); R.rbox(q[0], q[1], q[2], sx, sy_, sz, pl.ra, hpit, col, r, em, 1, spc); };
  const shades = (col = [0.02, 0.02, 0.03]) => {
    for (const e of [-1, 1]) { rbH(e * 0.04, 0.005, -0.104, 0.062, 0.036, 0.016, col, 0.012, 0.95); rbH(e * 0.093, 0.01, -0.05, 0.01, 0.014, 0.1, col, 0.004, 0.3); }
    rbH(0, 0.012, -0.108, 0.02, 0.008, 0.01, col, 0.003, 0.5);
  };
  if (agent) {                                                                                 // spy: slicked side-parted hair, dark glasses, coiled earpiece lead
    hat('hair', hairC, 1.03); rbH(-0.03, 0.14, -0.04, 0.09, 0.02, 0.09, hairC.map(c => c * 1.3), 0.01, 0.3);
    shades(); rbH(0.095, -0.012, 0.0, 0.012, 0.022, 0.02, [0.8, 0.65, 0.55], 0.005);
    const e0 = HP(0.095, -0.015, 0.0), e1 = HP(0.1, -0.12, 0.02), e2 = TP(0.1, 0.56, -0.01);
    R.tube(e0[0], e0[1], e0[2], e1[0], e1[1], e1[2], 0.0035, 0.0035, [0.75, 0.6, 0.45], 0.4); R.tube(e1[0], e1[1], e1[2], e2[0], e2[1], e2[2], 0.0035, 0.0035, [0.08, 0.08, 0.08], 0.4);
  }
  else if (op.hat === 'boonie') { hat('hair', hairC, 1.02); hat('helmet', hatC, 1.03, 0.0, 'camoWood'); const b0 = HP(0, 0.07, -0.01), b1 = HP(0, 0.058, -0.01); R.texture('fabric', 2); R.tube(b0[0], b0[1], b0[2], b1[0], b1[1], b1[2], 0.185, 0.2, hatC, 0.05); R.texture('plain'); rbH(0, 0.095, 0.0, 0.2, 0.012, 0.22, hatC.map(c => c * 0.7), 0.006); shades([0.04, 0.04, 0.03]); }
  else if (mask) { hat('head', hatC, 1.04); face(0, 0.015, -0.085, 0.07, 0.022, 0.03, skin); for (const e of [-1, 1]) face(e * 0.037, 0.015, -0.1, 0.017, 0.011, 0.01, [0.95, 0.95, 0.93]); hat('hair', hatC, 1.06, 0.005); }
  else if (op.hat === 'helmet' || op.hat === 'hardhat') {
    const hc = op.hat === 'helmet' ? hatC : TAN;
    hat('helmet', hc, 1.04, 0.0, 'fabric'); rbH(0, 0.115, -0.115, 0.07, 0.04, 0.04, [0.08, 0.08, 0.09], 0.01, 0.4); rbH(0, 0.08, 0.1, 0.12, 0.06, 0.05, hc.map(c => c * 0.8), 0.02);
    rbH(0, 0.05, -0.108, 0.17, 0.02, 0.08, tc, 0.006, 0.2, 0.7);                              // team helmet band
    face(0, 0.12, -0.14, 0.05, 0.012, 0.035, [0.1, 0.1, 0.11], 0, 0.4);
    if (op.hat === 'helmet') { rbH(0, 0.135, -0.15, 0.1, 0.045, 0.045, [0.07, 0.07, 0.08], 0.012, 0.5); for (const e of [-1, 1]) R.tube(...HP(e * 0.028, 0.14, -0.17), ...HP(e * 0.028, 0.14, -0.215), 0.017, 0.015, [0.05, 0.05, 0.06], 0.6); for (const e of [-1, 1]) rbH(e * 0.108, 0.07, -0.02, 0.012, 0.03, 0.12, [0.1, 0.1, 0.1], 0.004); }
    if (op.hat === 'hardhat') for (const e of [-1, 1]) { rbH(e * 0.115, -0.02, 0.02, 0.025, 0.07, 0.09, [0.08, 0.08, 0.09], 0.01, 0.3); }
    else { for (const e of [-1, 1]) face(e * 0.04, 0.085, -0.155, 0.032, 0.022, 0.016, [0.1, 0.16, 0.2], 0.15, 1); }   // goggles on the brow
  }
  else if (op.hat === 'cap') { hat('hair', hairC, 1.02); hat('helmet', hatC, 1.0, 0.012); rbH(0, 0.082, -0.125, 0.17, 0.014, 0.12, hatC.map(c => c * 0.9), 0.006); rbH(0, 0.11, -0.108, 0.06, 0.03, 0.01, tc, 0.004, 0.2, 0.7); shades([0.05, 0.06, 0.07]); }
  else if (op.hat === 'beanie') { hat('helmet', hatC, 1.02, -0.01, 'fabric'); rbH(0, 0.06, 0, 0.2, 0.05, 0.22, hatC.map(c => c * 0.85), 0.02); hat('hair', hairC, 0.98, -0.05); }
  else { hat('hair', hairC, 1.03); rbH(0, 0.0, 0.0, 0.0, 0.0, 0.0, hairC, 0); for (const e of [-1, 1]) rbH(e * 0.1, 0.0, 0.02, 0.03, 0.09, 0.08, hatC, 0.014, 0.5); const a = HP(-0.1, 0.02, 0.02), b = HP(0.1, 0.02, 0.02), c = HP(0, 0.12, 0.02); R.tube(a[0], a[1], a[2], c[0], c[1], c[2], 0.008, 0.008, hatC, 0.5); R.tube(c[0], c[1], c[2], b[0], b[1], b[2], 0.008, 0.008, hatC, 0.5); const m0 = HP(0.1, -0.01, -0.04), m1 = HP(0.04, -0.06, -0.1); R.tube(m0[0], m0[1], m0[2], m1[0], m1[1], m1[2], 0.005, 0.005, hatC); }
  if (pl.helm) {                                                                              // killstreak metal helmet: steel dome, brim, neck guard
    const st = [0.55, 0.58, 0.62];
    rbH(0, 0.075, 0.0, 0.25, 0.15, 0.27, st, 0.06, 0.9); rbH(0, 0.03, -0.01, 0.275, 0.026, 0.295, [0.4, 0.42, 0.46], 0.012, 0.8);
    rbH(0, 0.14, 0.0, 0.05, 0.02, 0.2, [0.4, 0.42, 0.46], 0.008, 0.8); rbH(0, -0.01, 0.13, 0.2, 0.09, 0.03, st, 0.01, 0.8);
    for (const e of [-1, 1]) rbH(e * 0.126, 0.04, 0.0, 0.02, 0.07, 0.1, [0.4, 0.42, 0.46], 0.008, 0.8);
  }
  if (lod < 1) { // face + headgear detail: brows, chin, cheekbones, ear detail, headset boom mic, chin strap, mount
    const hair2 = (op.hair || [0.1, 0.07, 0.05]).map(c => c * 0.9);
    if (!mask) {
      for (const e of [-1, 1]) { face(e * 0.037, 0.034, -0.094, 0.022, 0.006, 0.012, hair2); face(e * 0.037, 0.011, -0.092, 0.02, 0.004, 0.01, skin.map(c => c * 0.84)); face(e * 0.07, -0.04, -0.062, 0.022, 0.022, 0.02, skin.map(c => c * 1.02)); face(e * 0.012, -0.036, -0.094, 0.007, 0.007, 0.007, skin.map(c => c * 0.55)); face(e * 0.092, -0.002, 0.0, 0.007, 0.018, 0.012, skin.map(c => c * 0.8)); }
      face(0, -0.098, -0.07, 0.034, 0.022, 0.03, skin.map(c => c * 0.97)); face(0, -0.052, -0.09, 0.022, 0.005, 0.01, skin.map(c => c * 0.6));
    }
    if (!agent) for (const e of [-1, 1]) rbH(e * 0.1, -0.005, 0.0, 0.022, 0.06, 0.055, [0.06, 0.06, 0.07], 0.01, 0.3);
    if (!agent) { const m0 = HP(0.1, -0.03, 0.0), m1 = HP(0.07, -0.07, -0.07), m2 = HP(0.035, -0.07, -0.1); R.tube(m0[0], m0[1], m0[2], m1[0], m1[1], m1[2], 0.004, 0.004, [0.06, 0.06, 0.06], 0.3); R.tube(m1[0], m1[1], m1[2], m2[0], m2[1], m2[2], 0.004, 0.004, [0.06, 0.06, 0.06], 0.3); R.sphere(m2[0], m2[1], m2[2], 0.011, 0.01, 0.01, [0.08, 0.08, 0.08], 0, 1, 0.5); }
    if (op.hat === 'helmet' || op.hat === 'hardhat') {
      for (const e of [-1, 1]) { const s0 = HP(e * 0.1, 0.02, -0.02), s1 = HP(e * 0.07, -0.1, -0.05), s2 = HP(0, -0.115, -0.07); R.tube(s0[0], s0[1], s0[2], s1[0], s1[1], s1[2], 0.004, 0.004, [0.1, 0.1, 0.1]); R.tube(s1[0], s1[1], s1[2], s2[0], s2[1], s2[2], 0.004, 0.004, [0.1, 0.1, 0.1]); }
      rbH(0, 0.105, -0.12, 0.05, 0.03, 0.03, [0.08, 0.08, 0.09], 0.008, 0.5); rbH(0, 0.1, -0.135, 0.03, 0.02, 0.014, [0.15, 0.2, 0.22], 0.004, 0.2);
      for (let k = -2; k <= 2; k++) rbH(k * 0.022, 0.13, -0.02, 0.012, 0.006, 0.17, [0.09, 0.09, 0.08], 0.003);     // elastic band
    }
  }
  // ---- arms + weapon
  const shY = 0.5, cpp = Math.cos(pl.rp), spp = Math.sin(pl.rp);
  const shR = TP(0.215, shY, 0), shL = TP(-0.215, shY, 0);
  const A = (lx, ly, lz) => { const dy = ly - (hipY + 0.5), dz = lz; return wp(lean + lx, hipY + 0.5 + dy * cpp - dz * spp, dy * spp + dz * cpp); };
  const ox = 0.2, oy = hipY + 0.42 - 0.0, oz = -0.34, mk = 0;
  const g0 = R.state.tris;
  drawGun(R, gun, { origin: A(ox, oy, oz), yaw: pl.ra + mk * 0.95, pitch: pl.rp + mk * 0.15, accent: o.accent, gold: o.gold, far: !!o.far, mid: !o.hi, kit: pl.o && pl.o.kt });
  R.state.gunTris = R.state.tris - g0;
  const Mg = Array.from(R.rotate(pl.ra, pl.rp)), og = A(ox, oy, oz);                              // gun frame (same rotation drawGun uses)
  const Pg = (lx, ly, lz) => [og[0] + lx * Mg[0] + ly * Mg[3] + lz * Mg[6], og[1] + lx * Mg[1] + ly * Mg[4] + lz * Mg[7], og[2] + lx * Mg[2] + ly * Mg[5] + lz * Mg[8]];
  pl.mz = Pg(0, 0.02, gun.muzzle - 0.01);                                                            // where this soldier's shots leave the gun (used for tracers)
  const { w1: handR, w2: handL_ } = drawGunHands(R, gun, { M: Mg, P: Pg, skin, glove: op.glove || [0.15, 0.145, 0.13], lod: o.far ? 1 : 0 }); const handL = handL_ || handR;   // sculpted hands; returns the wrists
  const l1 = 0.3, l2 = 0.29;
  const elR = ik(shR, handR, l1, l2, [0.5 * cy, -1, -0.5 * sy]), elL = ik(shL, handL, l1, l2, [-0.5 * cy, -1, 0.5 * sy]);
  R.texture(camo, 2);
  for (const [sh, el, hd] of [[shR, elR, handR], [shL, elL, handL]]) {
    R.span(limb, sh[0], sh[1], sh[2], el[0], el[1], el[2], 0.058, white, 0.05);
    R.span(limb, el[0], el[1], el[2], hd[0], hd[1], hd[2], 0.047, white, 0.05);
  }
  R.texture('plain');
  R.texture(camo, 2); for (const sh of [shR, shL]) R.sphere(sh[0], sh[1], sh[2], 0.072, 0.068, 0.072, white, 0, 1, 0.05); R.texture('plain');

  const ab = A(0.4 * -1 - 0.0, hipY + 0.5, -0.02);                                           // armband (emissive team colour) on the left upper arm
  const mid = [(shL[0] * 0.55 + elL[0] * 0.45), (shL[1] * 0.55 + elL[1] * 0.45), (shL[2] * 0.55 + elL[2] * 0.45)];
  R.tube(mid[0], mid[1] - 0.04, mid[2], mid[0], mid[1] + 0.04, mid[2], 0.066, 0.066, tc, 0.2, 0.85);
  void ab;
  { // arms: elbow pads, rolled cuffs, wristwatch, fingers / thumbs / knuckles wrapped on the gun
    const fv = [-sy * cpp, spp, -cy * cpp], sv = [cy, 0, -sy];
    if (!agent) for (const [el, sh] of [[elR, shR], [elL, shL]]) { R.rbox(el[0], el[1] - 0.005, el[2], 0.085, 0.07, 0.07, pl.ra, 0, [0.09, 0.09, 0.1], 0.025, 0, 1, 0.3); const c0 = [el[0] + (sh[0] - el[0]) * 0.28, el[1] + (sh[1] - el[1]) * 0.28, el[2] + (sh[2] - el[2]) * 0.28]; R.tube(c0[0], c0[1], c0[2], el[0] + (sh[0] - el[0]) * 0.18, el[1] + (sh[1] - el[1]) * 0.18, el[2] + (sh[2] - el[2]) * 0.18, 0.062, 0.058, [0.32, 0.32, 0.24]); }
    for (const [hd, el, left] of [[handR, elR, false], [handL, elL, true]]) {
      const gl = [0.09, 0.09, 0.1], gl2 = [0.06, 0.06, 0.07];
      R.tube(hd[0] + (el[0] - hd[0]) * 0.18, hd[1] + (el[1] - hd[1]) * 0.18, hd[2] + (el[2] - hd[2]) * 0.18, hd[0] + (el[0] - hd[0]) * 0.34, hd[1] + (el[1] - hd[1]) * 0.34, hd[2] + (el[2] - hd[2]) * 0.34, 0.042, 0.042, agent ? [0.92, 0.92, 0.94] : gl2, 0.2);   // glove cuff / shirt cuff


      if (left) { const w = [hd[0] + (el[0] - hd[0]) * 0.3, hd[1] + (el[1] - hd[1]) * 0.3 + 0.03, hd[2] + (el[2] - hd[2]) * 0.3]; R.rbox(w[0], w[1], w[2], 0.036, 0.016, 0.036, pl.ra, 0, [0.05, 0.05, 0.05], 0.006, 0, 1, 0.5); R.sphere(w[0], w[1] + 0.01, w[2], 0.011, 0.004, 0.011, [0.3, 1, 0.5], 0.9); }

    }
  }
  if (o.flash) flashStar(R, (x, y, z) => A(ox + x, y, z), oy + 0.03, oz + gun.muzzle - 0.02, 1.5);
  if (t - (pl.meleeAt || -9) < 0.3) { const k = (t - pl.meleeAt) / 0.3, a0 = A(0.45 - k * 0.6, oy, -0.4 - Math.sin(k * Math.PI) * 0.2), a1 = A(0.45 - k * 0.6, oy, -0.72 - Math.sin(k * Math.PI) * 0.2); R.tube(a0[0], a0[1], a0[2], a1[0], a1[1], a1[2], 0.022, 0.006, [0.88, 0.92, 0.96], 1.1, 0.3); }
}

// ---- death animations. Each kill picks a style (see pickDeath in game.js): 'fwd' crumple forward, 'back' knocked backwards, 'knee' drop to the knees
// then slump, 'blast' thrown through the air in a backflip. The body is posed from a handful of curves (pelvis height, torso tilt, travel), with the
// legs and arms solved by IK, then rests on the floor and sinks away after ~5 s. The weapon is dropped and clatters to the ground.
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };
const easeOut = (v) => 1 - Math.pow(1 - clamp01(v), 3);
const easeIn = (v) => clamp01(v) * clamp01(v);
const lerp1 = (a, b, k) => a + (b - a) * k;
const fired = new Map(), GONE = { ...STILL, B: Float32Array.of(0.82, 0.1, 0.34, 0, 0.1, -0.1, 0.95, 0, 0, 0, 0, 0, 0, 0, 0, 0) };
/** What client/life.js needs to know about a survivor. Nobody far off, and not the portraits in the menu. */
function alive(R, pl, t, o, mood) {
  const c = R.state && R.state.cam; if (!(pl.id >= 0) || !c || Math.hypot(pl.rx - c[0], pl.rz - c[2]) > 22) return STILL; if (o.flash || t - (pl.meleeAt || -9) < 0.5) fired.set(pl.id, t); const ago = t - (fired.get(pl.id) ?? -99), stp = pl.step;
  return live(pl.id, t, { x: pl.rx, y: pl.ry, z: pl.rz, yaw: pl.ra, sp: stp ? stp.sp : pl.speed || 0, crouch: !!pl.crouch, aim: ago < 1.4 && ago >= 0 ? 1 : ago < 2.4 && ago >= 0 ? 2.4 - ago : 0, look: pl.look || null, pain: stp ? stp.hurt * 0.5 : 0, flash: !!o.flash, rain: R.wetAt ? R.wetAt(pl.rx, pl.ry + 1.6, pl.rz) : 0, busy: ago < 2 || !!pl.rise || (pl.rlAt != null && t - pl.rlAt < (pl.rlDur || 2)) || (stp && stp.spr > 0.2), ...mood });
}
/** How far the back follows the aim. All of it would fold somebody who looks at their feet in half. */
const AIMBEND = 0.55;
/**
 * Where a survivor has the gun: 0 up at the shoulder, 1 carried low, tucked in between the right hip and the arm. It comes up when they aim, and for a second after every shot; it goes down again more slowly.
 * window.__carry holds it still for pictures.
 */
function carried(pl, t, o) { if (typeof window !== 'undefined' && window.__carry != null) return window.__carry; if (o.flash) fired.set(pl.id, t); const up = pl.ads || t - (fired.get(pl.id) ?? -99) < 1.0 ? 0 : 1, dt = Math.min(0.1, Math.max(0, t - (pl.carryAt ?? t))); pl.carryAt = t; pl.carry = pl.carry == null ? up : pl.carry + (up - pl.carry) * (1 - Math.exp(-dt * (up ? 5 : 16))); return ease(pl.carry); }
/** The trigger hand when the gun is carried: right of the belt, a hand's breadth above it, in front of the hip. Metres from the middle of the body: right, up from the hips, back. Then how far the muzzle hangs and how far it points across the body, so that the other hand reaches.
 * upright: guns with a grip standing up under the barrel, held further forward; short: a pistol, in both hands in front of the belt. test/wrists.js tries them all. */
export const CARRY = { long: { at: [0.215, 0.155, -0.055], drop: 0.13, across: 0.30 }, upright: { at: [0.17, 0.20, -0.26], drop: 0.35, across: 0.25 }, short: { at: [0.10, 0.18, -0.36], drop: 0.55, across: 0.30 } }, carryOf = (gun) => CARRY[HOLD.isShort(gun) ? 'short' : gun.meta && gun.meta.foreV ? 'upright' : 'long'];
/** A living survivor with its Blender model: the walk cycle and aim of drawSoldierRaw, posed on the model's own skeleton. */
function drawModelled(R, pl, t, o, wp, skin, J) {
  const lf = alive(R, pl, t, o), cr = lf.B === STILL.B ? (pl.crouch ? 1 : 0) : lf.cr;                    // client/life.js: glances, breath, lean, hair and coat; cr: how far down into the crouch
  const { op, tc, gun } = o, agent = op.hat === 'agent', ch = mix1(1, 0.72, cr), lean = (pl.lean || 0) * 0.3 * (1 - 0.2 * cr), cy = Math.cos(pl.ra), sy = Math.sin(pl.ra), fwd = [-sy, 0, -cy];
  const stp = pl.step || { ph: pl.walk * 0.4, f: 1, s: 0, sp: pl.speed, run: clamp01((pl.speed - 2) / 2.6), spr: clamp01((pl.speed - 7) / 1.5), air: 0, hurt: 0 }, amp = Math.min(1, stp.sp / 4), ph = stp.ph * Math.PI * 2, hipY = 0.93 * ch - 0.04 * cr;
  const rise = pl.rise ? ease(pl.rise) : 0, hurt = stp.hurt, badStep = hurt * Math.max(0, Math.sin(ph + Math.PI + 0.6)) * amp, drop = 0.045 * stp.run + 0.05 * hurt + 0.07 * badStep + 0.46 * rise * ch + 0.05 * stp.spr;
  const pit = mix1(-0.05 - 0.05 * hurt, -0.3, cr) + lf.breath * 0.009 - lf.hunch * 0.07 - (0.05 * amp + 0.13 * stp.run + 0.16 * stp.spr) * stp.f - 0.12 * hurt - 0.62 * rise, ank = J.ftL[1], ankles = [], toes = [];       // leaning the way they go; bent over a wound; getting up off the floor
  for (let i = 0; i < 2; i++) {
    const q = foot(stp, i, pl.crouch), stance = (1 - amp) * (i ? 0.1 : -0.12), sd = i ? 1 : -1, tuck = stp.air * (1 - rise);                                           // at rest: a shooter's stance, left foot forward
    const a = wp(sd * (0.11 - 0.02 * stp.run) + stp.s * q.a, ank + q.y + (i ? 0.20 : 0.10) * tuck, -stp.f * q.a + stance - 0.1 * cr + (i ? 0.3 * cr * (1 - amp * 0.6) : 0) + tuck * (i ? 0.26 : -0.10) + rise * (i ? 0.30 : -0.16)); if (i) a[1] += 0.05 * cr * (1 - amp); ankles.push(a);
    toes.push(q.toe * (stp.f > -0.3 ? 1 : -0.5) - (i ? 0.7 * cr * (1 - amp) : 0) - tuck * 0.5 - (i ? rise * 0.9 : 0));
  }
  const sink = lf.B === STILL.B ? 0 : plant(pl.id, t, R.ground && R.ground(), ankles, pl.ry, Math.max(stp.air, rise)) * 0.92;                                                       // each foot on its own step, the hips down to the lower one
  // weapon and the hands gripping it come first; the arms then reach for those wrists
  const rl = pl.rlAt != null && !gun.melee ? (t - pl.rlAt) / (pl.rlDur || 2) : -1, rlOn = rl >= 0 && rl < 1, rlTilt = rlOn ? Math.sin(clamp01(rl * 1.08) * Math.PI) : 0;
  const cpp = Math.cos(pl.rp), spp = Math.sin(pl.rp), A = (lx, ly, lz) => { const dy = ly - (hipY + 0.5); return wp(lean + lx, hipY + 0.5 + dy * cpp - lz * spp, dy * spp + lz * cpp); }, mk = pl.o && pl.meleeAt ? Math.sin(clamp01((t - pl.meleeAt) / 0.42) * Math.PI) : 0, mb = gun.melee ? bodyPose(gun.id, swingU(gun.id, pl.swingAt, t), pl.swingN || 0) : null, g0 = R.state.tris, short = HOLD.isShort(gun), bob = -Math.cos(ph * 2 - 0.9) * mix1(0.014, 0.034, stp.run) * amp, breath = Math.sin(t * (1.6 + 1.4 * hurt) + (pl.id || 0)) * (0.004 + 0.006 * hurt), low = Math.max(stp.spr, rise * 0.8) * (mb ? 0 : 1), hc = mb ? 0 : carried(pl, t, o) * (1 - low) * (1 - mk);                            // low: sprinting, the gun is carried across the body
  const low0 = mb ? CARRY.long : carryOf(gun), turn = mb ? [pl.ra + mb[3], mb[4] + pl.rp * 0.6, mb[5]] : [pl.ra + mk * 0.95 + low * 0.95 + hc * low0.across, (pl.rp * (1 - 0.7 * hc) + mk * 0.15) * (1 - low) - low * 0.55 - hc * low0.drop, rlTilt * 0.5], M = Array.from(R.rotate(...turn)), at = (v) => [v[0] * M[0] + v[1] * M[3] + v[2] * M[6], v[0] * M[1] + v[1] * M[4] + v[2] * M[7], v[0] * M[2] + v[1] * M[5] + v[2] * M[8]];
  const cheek = mb || short ? 0 : (1 - hc) * (1 - low) * (1 - rlTilt) * (1 - mk);                         // the cheek goes down on the stock
  const q = {
    hip: wp(lean * 0.7, (J.pelvis[1] - 0.02) * ch - 0.05 * cr + bob + breath + lf.lift * 0.5 + sink - drop, 0), yaw: pl.ra, pit, aim: pl.rp * AIMBEND * (1 - low) * (1 - 0.7 * hc), roll: lf.bank - (pl.lean || 0) * 0.22 + Math.sin(ph) * 0.03 * amp - stp.s * 0.05 * amp - badStep * 0.16, twist: (lf.chestYaw || 0) * 0.3 + (gun.melee ? -0.5 : HOLD.twist[short ? 1 : 0]) * (1 - 0.6 * low) + Math.sin(ph) * (0.05 * stp.run + 0.09 * stp.spr),
    lf, headPitch: pl.rp * 0.85 - 0.12 * cheek - 0.25 * rise - 0.06 * hurt + lf.head[1] - 0.20 * lf.hunch, headYaw: lf.head[0], headRoll: (pl.lean || 0) * -0.1 - 0.20 * cheek, ankles, toes, kneeHint: fwd, elbowHint: (s) => [cy * (s > 0 ? 0.55 : -0.5), -1, -sy * (s > 0 ? 0.55 : -0.5)],
  };
  const tu = throwU(pl.throwAt, t), rh = rlOn ? reloadHand(rl) : null, th = tu >= 0 ? bodyThrow(tu) : null; if (th) { q.twist += th.turn * 0.45; q.pit -= (1 - th.turn) * 0.10; }                                        // throwing something with the left arm
  // the gun is held where the arms can reach it with straight wrists: measured from the right shoulder, wherever that is in this pose
  let og, brow = null; if (mb) og = A(mb[0], hipY + 0.62 + mb[1], mb[2]); else { const p0 = poseSoldier(J, { ...q, wrists: [q.hip, q.hip] }), sh = p0.T[8], h = (gun.meta && gun.meta.hand) || [-0.062, gun.grip + 0.012], v = short ? HOLD.short : HOLD.long, k = at([v[0] - mk * 0.06, v[1] - h[0] + mk * 0.08 - low * 0.16, v[2] - h[1] - mk * 0.2]); og = sh.map((c, i) => c + k[i] + lf.B[12 + i] * 0.16); if (hc > 0.001) { const c = low0.at, hp = wp(c[0], q.hip[1] - pl.ry + c[1], c[2]), g = at([0, -h[0], -h[1]]); og = og.map((v, i) => mix1(v, hp[i] + g[i], hc)); } if (lf.shield > 0.01) { const H = p0.R[4], v = [-0.075, 0.130, -0.150]; brow = p0.T[4].map((c, i) => c + H[i] * v[0] + H[3 + i] * v[1] + H[6 + i] * v[2]); } }
  drawGun(R, gun, { origin: og, yaw: turn[0], pitch: turn[1], roll: turn[2], accent: o.accent, gold: o.gold, far: !!o.far, mid: !o.hi, kit: pl.o && pl.o.kt });
  R.state.gunTris = R.state.tris - g0;
  const P = (lx, ly, lz) => [og[0] + lx * M[0] + ly * M[3] + lz * M[6], og[1] + lx * M[1] + ly * M[4] + lz * M[7], og[2] + lx * M[2] + ly * M[5] + lz * M[8]];
  pl.mz = P(0, 0.02, gun.muzzle - 0.01);
  const glove = op.glove || [0.15, 0.145, 0.13], { w1, w2: w2_, a1, a2 } = drawGunHands(R, gun, { M, P, skin, glove, body: true, one: !!(th || rh || brow), lod: o.far ? 1 : 0, cock: mb ? cock(mb[4]) : 0 }), w2 = rh && !th ? reach(rh, [w2_ || P(0, -0.05, -0.2), wp(-0.20, hipY - 0.02 - drop, -0.13), P(-0.01, -0.13, (gun.meta && gun.meta.mag ? gun.meta.mag[2] : -0.05)), P(0.045, 0.055, -0.07)]) : th ? wp(th.hand[0], th.hand[1] - 0.32 * cr, th.hand[2]) : brow ? (w2_ || brow).map((c, i) => mix1(c, brow[i], lf.shield) + (i === 1 ? 0 : 0)) : w2_ || wp(-0.30, hipY - 0.02, -0.16);
  q.wrists = [w2, w1]; q.arms = [w2_ && !th && !rh && !brow ? a2 : null, a1]; const p = R.survivor(op.name, q, tc);
  if (th) { const e = p.T[6], d = [w2[0] - e[0], w2[1] - e[1], w2[2] - e[2]], l = Math.hypot(...d) || 1; drawThrowHand(R, pl.throwK, skin, glove, w2, d.map(v => v / l), th.item, t, { lod: o.far ? 1 : 0, world: true }); }
  else if (rh || brow) { const e = p.T[6], d = [w2[0] - e[0], w2[1] - e[1], w2[2] - e[2]], l = Math.hypot(...d) || 1; drawLooseHand(R, -1, skin, glove, w2, d.map(v => v / l), o.far ? 1 : 0); }
  R.texture('plain');
  if (!o.far) for (const [w, u, el] of [[w1, a1, p.T[9]], [w2, th || rh || brow ? null : a2, p.T[6]]]) if (u) bendWrist(R, w, u, el, glove, 0.029, 0.037, 0.095, o.hi ? 6 : 4);                  // the gloved wrist bends from the hand into the sleeve
  if (pl.helm) { const h = p.head, st = [0.55, 0.58, 0.62]; R.rbox(h[0], h[1] + 0.05, h[2], 0.26, 0.16, 0.29, pl.ra, pl.rp, st, 0.07, 0, 1, 0.9); R.rbox(h[0], h[1] - 0.02, h[2], 0.29, 0.026, 0.32, pl.ra, pl.rp, [0.4, 0.42, 0.46], 0.012, 0, 1, 0.8); }
}

const mix1 = (a, b, k) => a + (b - a) * k, reach = ([a, b, k], at) => at[a].map((v, i) => v + (at[b][i] - v) * k);
/** How much more there is of some of them round the middle, clothes included (metres): the tongue has to go round all of it. */
const GIRTH = { Bouncer: 0.060, Fireman: 0.055, Lumberjack: 0.030, Drifter: 0.045, Lawyer: 0.005, Teacher: 0.005 };
/** Held by a Lurker, a Rammer or a Tether (client/pinned.js says how). pl.pin = { how, u: seconds since it began, yaw: which way the body faces }. */
function drawPinned(R, pl, t, o, skin, J) {
  const { how, u, yaw } = pl.pin, { op, tc, gun } = o, care = ['down', 'helped', 'help', 'heal', 'bar'].includes(how), q = care ? carePose(how, t, u, pl.id || 0, pl.pin.p || 0) : pinPose(how, t, u, pl.id || 0, pl.pin.blow), fx = -Math.sin(yaw), fz = -Math.cos(yaw), hip = [pl.rx - fx * q.off, pl.ry + q.hip, pl.rz - fz * q.off];
  const M = Array.from(R.rotate(yaw, q.pit, q.roll)), TP = (x, y, z) => [hip[0] + x * M[0] + y * M[3] + z * M[6], hip[1] + x * M[1] + y * M[4] + z * M[7], hip[2] + x * M[2] + y * M[5] + z * M[8]], dir = (v) => { const a = TP(...v); return [a[0] - hip[0], a[1] - hip[1], a[2] - hip[2]]; };
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ankles = q.feet.map(f => { const a = q.floor ? [hip[0] + cy * f[0] + sy * f[2], pl.ry + f[1], hip[2] - sy * f[0] + cy * f[2]] : TP(...f); a[1] = Math.max(a[1], pl.ry + 0.085); return a; }), wrists = q.hands.map(f => { const a = TP(...f); a[1] = Math.max(a[1], pl.ry + 0.05); return a; });
  let shot = null; if (q.aim && gun) {                                                                                 // one hand, arm out, looking where they aim
    const Mg = Array.from(R.rotate(pl.ra, pl.rp)), sh = TP(0.19, 0.50, 0), g = (v) => [v[0] * Mg[0] + v[1] * Mg[3] + v[2] * Mg[6], v[0] * Mg[1] + v[1] * Mg[4] + v[2] * Mg[7], v[0] * Mg[2] + v[1] * Mg[5] + v[2] * Mg[8]], k = g([-0.02 + Math.sin(t * 2.3) * 0.006, 0.02 + Math.sin(t * 1.7) * 0.008, -0.50]), og = sh.map((c, i) => c + k[i]), P = (x, y, z) => { const a = g([x, y, z]); return [og[0] + a[0], og[1] + a[1], og[2] + a[2]]; };
    drawGun(R, gun, { origin: og, yaw: pl.ra, pitch: pl.rp, roll: 0, accent: o.accent, gold: o.gold, far: !!o.far, mid: !o.hi, kit: pl.o && pl.o.kt }); pl.mz = P(0, 0.02, gun.muzzle - 0.01); shot = drawGunHands(R, gun, { M: Mg, P, skin, glove: op.glove || [0.15, 0.145, 0.13], body: true, one: true, lod: o.far ? 1 : 0, cock: 0 }); wrists[1] = shot.w1;
  }
  const flat = q.lie && !q.floor && how !== 'choke', foot = (i) => Array.from(R.rotate(yaw + (i ? -0.22 : 0.22), flat ? q.pit - 0.95 + Math.sin(t * 7 + i * 2) * 0.2 : care ? [[0.35, 0.05], [0, -1.15], [0, 0]][how === 'help' ? 1 : how === 'heal' || how === 'bar' ? 2 : 0][i] : q.floor ? 0.62 : -0.55 + Math.sin(t * 8 + i * 2) * 0.25)), feet = [foot(0), foot(1)];
  const lf = alive(R, pl, t, o, care ? { pain: how === 'down' || how === 'helped' ? 0.8 : 0.15, shout: 0, aim: 0, busy: true, look: null } : { pain: 1, shout: 0.7 + 0.3 * Math.sin(t * 2.1 + pl.id), aim: 0, busy: true, look: null });
  const p = R.survivor(op.name, { lying: true, lf, hip, yaw, pit: q.pit, roll: q.roll, twist: q.twist, arms: shot ? [null, shot.a1] : null, headPitch: q.head, headYaw: q.side, headRoll: q.side * 0.4, ankles, footR: feet, kneeHint: q.floor || flat ? [fx * -q.knee[2], q.knee[1], fz * -q.knee[2]] : dir(q.knee), wrists, elbowHint: (s) => dir([s, -0.45, flat ? 0.1 : 0.25]) }, tc);
  [[1, 9, 10], [-1, 6, 7]].forEach(([side, el, ha]) => { if (shot && side > 0) { bendWrist(R, shot.w1, shot.a1, p.T[9], op.glove || [0.15, 0.145, 0.13], 0.029, 0.037, 0.095, 4); return; } const a = p.T[el], b = p.T[ha], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; drawLooseHand(R, side, skin, op.glove || [0.15, 0.145, 0.13], b, d.map(v => v / l), o.far ? 1 : 0); });
  R.texture('plain'); HELD.set(pl.id, { at: TP, neck: p.T[3], head: p.head, w: Math.abs(J.uaL[0]), fat: GIRTH[op.name] || 0 }); if (HELD.size > 24) HELD.delete(HELD.keys().next().value);
  if (q.sling && gun) { const g = TP(0.05, 0.36, 0.20); drawGun(R, gun, { origin: g, yaw: yaw + Math.PI / 2, pitch: 0.9, roll: q.pit, accent: o.accent, gold: o.gold, far: true }); return; }
  if (!gun || q.aim || how === 'helped') return; const lost = how === 'rip' || how === 'pummel' || u > 99, k = Math.min(1, u / 0.45);                                    // the gun: knocked out of the hands and lying beside you, or swinging from its strap
  if (lost) drawGun(R, gun, { origin: [pl.rx + cy * (0.25 + 0.6 * k) + fx * 0.2, pl.ry + 0.05 + Math.sin(k * Math.PI) * 0.5, pl.rz - sy * (0.25 + 0.6 * k) + fz * 0.2], yaw: yaw + 0.9 + (1 - k) * 3, pitch: 0, roll: 1.35 * k, accent: o.accent, gold: o.gold, far: true });
  else { const g = TP(0.27, 0.06, 0.05); drawGun(R, gun, { origin: g, yaw: yaw + 0.25 + Math.sin(t * 5) * 0.2, pitch: -1.15 + Math.sin(t * 6.3) * 0.16, roll: 0.25, accent: o.accent, gold: o.gold, far: true }); }
}

const DEATH_LIFE = 5;
function drawDead(R, pl, t, o, wp, skin, camo) {
  const d = pl.death || { type: 'fwd', push: null, t0: pl.deadAt, hs: false };
  const u = t - (d.t0 == null ? pl.deadAt : d.t0);
  if (u >= DEATH_LIFE) return;
  const sink = u > DEATH_LIFE - 0.7 ? (u - (DEATH_LIFE - 0.7)) / 0.7 * 0.35 : 0;
  const { op, tc, gun } = o, agent = op.hat === 'agent', white = agent ? op.suit.map(c => c * 0.55) : [1, 1, 1], limb = mesh(R, 'limb');
  const fx = -Math.sin(pl.ra), fz = -Math.cos(pl.ra);                                          // original facing
  let px = d.push ? d.push[0] : fx, pz = d.push ? d.push[1] : fz;                              // direction the victim is pushed
  { const l = Math.hypot(px, pz) || 1; px /= l; pz /= l; }
  const type = d.type, fwd = type === 'fwd' || type === 'knee', s = fwd ? 1 : -1;               // fall direction relative to the body (forward / backward)
  // body faces the push direction when falling forwards, towards the shooter when falling backwards; twist into it during the first moments
  const faceX = fwd ? px : -px, faceZ = fwd ? pz : -pz, yawT = Math.atan2(-faceX, -faceZ);
  let dyaw = yawT - pl.ra; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
  const yaw = pl.ra + dyaw * ease(u / 0.35);
  const fX = -Math.sin(yaw), fZ = -Math.cos(yaw);
  // ---- curves
  let th, hipH, disp, flail, kick = 0, snap = 0, land = 1;
  const rest = Math.PI / 2, restH = fwd ? 0.14 : 0.26;
  if (type === 'fwd') { th = rest * easeIn((u - 0.2) / 0.75) * 0.92 + rest * 0.08 * ease((u - 0.9) / 0.3); hipH = lerp1(0.93, restH, easeOut(u / 0.9)); disp = 0.55 * ease(u / 0.95); flail = Math.sin(clamp01(u / 0.6) * Math.PI); }
  else if (type === 'back') { th = rest * ease(u / 0.65); hipH = lerp1(0.93, restH, easeIn(u / 0.7)); disp = (d.big ? 1.1 : 0.7) * easeOut(u / 0.7); flail = Math.sin(clamp01(u / 0.7) * Math.PI) * 1.2; kick = Math.sin(clamp01(u / 0.65) * Math.PI); snap = d.hs ? Math.sin(clamp01(u / 0.3) * Math.PI / 2) * 0.6 : 0; }
  else if (type === 'knee') { th = rest * easeIn((u - 0.45) / 0.75); hipH = u < 0.45 ? lerp1(0.93, 0.5, ease(u / 0.4)) : lerp1(0.5, restH, easeIn((u - 0.45) / 0.75)); disp = 0.4 * ease(u / 1.1); flail = Math.sin(clamp01(u / 0.8) * Math.PI) * 0.5; }
  else { // blast: launched, tumbling backwards
    const T = 0.95, uu = Math.min(u, T);
    th = (rest + Math.PI * 2) * easeOut(u / T);
    hipH = Math.max(restH, 0.93 + 4.4 * uu - 4.9 * uu * uu); if (u > 0.82) hipH = lerp1(hipH, restH, ease((u - 0.82) / 0.13));
    disp = 2.6 * easeOut(u / T); flail = 1.4 * (1 - ease(u / 0.9)) + 0.2; kick = 1 - ease(u / 0.9); land = ease((u - 0.7) / 0.25);
  }
  const hp0 = [pl.rx + px * disp, pl.ry + hipH - sink, pl.rz + pz * disp];
  // ---- torso frame: columns of R.rotate(yaw, pitch) are the torso-space x, y, z axes
  const pitch = -s * th;
  const M = Array.from(R.rotate(yaw, pitch));
  const TP = (lx, ly, lz) => [hp0[0] + lx * M[0] + ly * M[3] + lz * M[6], hp0[1] + lx * M[1] + ly * M[4] + lz * M[7], hp0[2] + lx * M[2] + ly * M[5] + lz * M[8]];
  const floorY = pl.ry - sink;
  const J = R.survivorModel && R.survivorModel(op.name), hands = [];
  if (J) deadModel(); else deadSimple();
  function deadSimple() {
  const hipC = TP(0, -0.04, 0);
  R.texture(camo, 2);
  R.drawMesh(mesh(R, 'torso'), hipC[0], hipC[1], hipC[2], R.rotate(yaw, pitch), 1, 1, 1, white, 0, 1, 0.05);
  R.texture('fabric', 2);
  if (!agent) R.drawMesh(mesh(R, 'vest'), hipC[0], hipC[1], hipC[2], R.rotate(yaw, pitch), 1, 1, 1, o.tm ? tc.map(c => c * 0.28 + 0.1) : WEBBING, 0, 1, 0.1);
  R.texture('plain');
  const rb = (lx, ly, lz, sx, sy_, sz, col, r, em = 0, spc = 0.2) => { const q = TP(lx, ly - 0.04, lz); R.rbox(q[0], q[1], q[2], sx, sy_, sz, yaw, pitch, col, r, em, 1, spc); };
  if (agent) { rb(0, 0.04, 0, 0.35, 0.07, 0.23, [0.07, 0.07, 0.08], 0.025); rb(0, 0.3, -0.15, 0.04, 0.3, 0.02, tc, 0.01, 0.6); } else {
  rb(0, 0.04, 0, 0.35, 0.07, 0.23, [0.07, 0.07, 0.08], 0.025); rb(0, 0.04, -0.12, 0.06, 0.05, 0.02, [0.55, 0.55, 0.5], 0.008, 0, 0.8); rb(0.2, -0.04, -0.06, 0.07, 0.2, 0.12, [0.1, 0.1, 0.11], 0.025);
  for (const sx of [-0.105, -0.035, 0.035, 0.105]) rb(sx, 0.31, -0.15, 0.065, 0.14, 0.05, TAN.map(c => c * 0.8), 0.02);
  rb(-0.1, 0.17, -0.14, 0.12, 0.09, 0.06, WEBBING, 0.02); rb(0.1, 0.17, -0.14, 0.12, 0.09, 0.06, WEBBING, 0.02); rb(0, 0.44, -0.145, 0.15, 0.06, 0.03, [0.1, 0.1, 0.11], 0.012);
  rb(0, 0.3, 0.17, 0.3, 0.38, 0.12, TAN.map(c => c * 0.75), 0.05, 0, 0.1); rb(0, 0.28, 0.24, 0.22, 0.22, 0.04, TAN.map(c => c * 0.65), 0.03);
  rb(0, 0.11, -0.145, 0.34, 0.06, 0.03, [0.1, 0.1, 0.09], 0.012); rb(0, 0.38, -0.16, 0.2, 0.026, 0.012, tc, 0.006, 0.9);
  }
  // ---- legs: pelvis frame; ankles blend from standing on the floor to trailing straight behind the torso as it falls
  const w = ease(th / rest), fwdW = [fX, 0, fZ];
  R.texture(camo, 2);
  const feet = [];
  for (let i = 0; i < 2; i++) {
    const sd = i ? 0.1 : -0.1, hip = TP(sd, -0.02, 0);
    const stand = [pl.rx + (-fZ) * 0 + Math.cos(yaw) * sd, floorY + 0.1, pl.rz - Math.sin(yaw) * sd];
    const kneeling = type === 'knee' ? [stand[0] - fX * 0.28 * ease(u / 0.4), floorY + 0.1, stand[2] - fZ * 0.28 * ease(u / 0.4)] : stand;
    const trail = TP(sd * 1.2, -0.88, (i ? 1 : -1) * 0.05 * kick);
    const k = type === 'blast' ? 1 : w;
    let ank = [lerp1(kneeling[0], trail[0], k), lerp1(kneeling[1], trail[1], k), lerp1(kneeling[2], trail[2], k)];
    ank[1] += kick * 0.3 * (i ? 1 : 0.6) * (type === 'blast' ? 0 : 1);
    ank[1] = Math.max(ank[1], floorY + 0.09);
    const knee = ik(hip, ank, 0.44, 0.45, [fwdW[0], 0.4, fwdW[2]]);
    R.span(limb, hip[0], hip[1], hip[2], knee[0], knee[1], knee[2], 0.088, white, 0.05); R.span(limb, knee[0], knee[1], knee[2], ank[0], ank[1] + 0.02, ank[2], 0.066, white, 0.05);
    feet.push(ank);
  }
  R.texture('plain');
  for (const a of feet) { R.rbox(a[0] + fX * 0.07, a[1] - 0.03, a[2] + fZ * 0.07, 0.115, 0.13, 0.31, yaw, -s * th * 0.6 * 0 + 0.1, BOOT, 0.04, 0, 1, 0.25); R.rbox(a[0] + fX * 0.07, a[1] - 0.085, a[2] + fZ * 0.07, 0.12, 0.035, 0.32, yaw, 0.1, SOLE, 0.012); }
  // ---- arms flail out and up, then flop
  const shR = TP(0.215, 0.5, 0), shL = TP(-0.215, 0.5, 0), els = [];
  R.texture(camo, 2);
  for (const [sh, sg] of [[shR, 1], [shL, -1]]) {
    const hand = TP(sg * (0.36 + 0.12 * flail), lerp1(0.28, 0.82, flail * 0.8), (type === 'back' ? -0.2 : -0.28) * (1 - 0.5 * ease(u / 1)) - 0.1 * flail * sg);
    const el = ik(sh, hand, 0.3, 0.29, [sg * 0.6, -0.4, 0.2]);
    R.span(limb, sh[0], sh[1], sh[2], el[0], el[1], el[2], 0.058, white, 0.05); R.span(limb, el[0], el[1], el[2], hand[0], hand[1], hand[2], 0.047, white, 0.05);
    R.sphere(sh[0], sh[1], sh[2], 0.072, 0.068, 0.072, white, 0, 1, 0.05); hands.push(hand); els.push(el);
  }
  R.texture('plain');
  hands.forEach((hd, i) => { const el = els[i], dx = hd[0] - el[0], dy = hd[1] - el[1], dz = hd[2] - el[2], l = Math.hypot(dx, dy, dz) || 1; drawLooseHand(R, i ? -1 : 1, skin, [0.15, 0.145, 0.13], hd, [dx / l, dy / l, dz / l], 0); });
  // ---- neck + head (snaps back on a headshot, droops forward otherwise)
  const hpit = pitch + (s > 0 ? -0.35 * ease(u / 0.8) : 0.3 + snap);
  const head0 = TP(0, 0.64, -0.01), hpp = [head0[0], head0[1] + 0.07 * Math.cos(pitch) , head0[2]];
  const nk = TP(0, 0.55, -0.01);
  R.texture('skin', 1);
  R.span(R.meshes.cyl, nk[0], nk[1], nk[2], head0[0], head0[1] - 0.02, head0[2], 0.052, skin, 0.05);
  const hp = TP(0, 0.71, -0.01);
  R.drawMesh(mesh(R, 'head'), hp[0], hp[1], hp[2], R.rotate(yaw, hpit), 1, 1, 1, skin, 0, 1, 0.05);
  R.texture('plain');
  const hatC = op.hatCol || [0.2, 0.2, 0.2], hairC = op.hair || [0.1, 0.07, 0.05];
  const HRot = R.rotate(yaw, hpit);
  const hatMesh = (k, col, sc, tex = 'plain') => { R.texture(tex, 2); R.drawMesh(mesh(R, k), hp[0], hp[1], hp[2], HRot, sc, sc, sc, col, 0, 1, 0.1); R.texture('plain'); };
  if (op.hat === 'balaclava') hatMesh('head', hatC, 1.04);
  else if (op.hat === 'helmet' || op.hat === 'hardhat') hatMesh('helmet', op.hat === 'helmet' ? hatC : TAN, 1.04, 'fabric');
  else if (op.hat === 'boonie') { hatMesh('hair', hairC, 1.02); hatMesh('helmet', hatC, 1.03); const b = TP(0, 0.78, -0.01); R.tube(b[0], b[1], b[2], b[0], b[1] - 0.012, b[2], 0.19, 0.2, hatC, 0.05); }
  else if (op.hat === 'cap' || op.hat === 'beanie') { hatMesh('hair', hairC, 1.02); hatMesh('helmet', hatC, 1.0); }
  else hatMesh('hair', hairC, 1.03);
  if (pl.helm) { const q = hp; R.sphere(q[0], q[1] + 0.07 * Math.cos(hpit), q[2], 0.125, 0.085, 0.135, [0.55, 0.58, 0.62], 0, 1, 0.9, yaw, hpit); }
  }
  function deadModel() {
    const w = ease(th / rest), blast = type === 'blast', ankles = [], wrists = [], fallK = blast ? 1 : w;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 0.11 : -0.11, kn = type === 'knee' ? 0.28 * ease(u / 0.4) : 0, stand = [pl.rx + Math.cos(yaw) * sd - fX * kn, floorY + 0.1, pl.rz - Math.sin(yaw) * sd - fZ * kn], trail = TP(sd * 1.5, -0.86 + (i ? 0.1 : 0) * w, (i ? 1 : -1) * 0.05 * kick);
      const a = [0, 1, 2].map(k => lerp1(stand[k], trail[k], fallK)); a[1] = Math.max(a[1] + (blast ? 0 : kick * 0.3 * (i ? 1 : 0.6)), floorY + 0.09); ankles.push(a);
    }
    for (const sg of [-1, 1]) { const h = TP(sg * (0.42 + 0.12 * flail), lerp1(0.2, 0.82, flail * 0.8) + (sg > 0 ? 0.12 : 0), (fwd ? -0.12 : 0.05) * w - 0.2 * (1 - w) - 0.1 * flail * sg); h[1] = Math.max(h[1], floorY + 0.05); wrists.push(h); }
    const foot = R.rotate(yaw, pitch * fallK - 0.45 * fallK), footM = Array.from(foot);
    const p = R.survivor(op.name, { lying: true, lf: GONE, hip: hp0, yaw, pit: pitch, roll: 0, twist: 0, headPitch: pitch + (s > 0 ? -0.3 * ease(u / 0.8) : 0.12 + snap), headYaw: 0.35 * w, ankles, footR: [footM, footM], kneeHint: [fX, 0.5, fZ], wrists, elbowHint: (q) => { const e = TP(q, 0.1, 0.3), z = TP(0, 0, 0); return [e[0] - z[0], e[1] - z[1], e[2] - z[2]]; } }, tc);
    [[1, 9, 10], [-1, 6, 7]].forEach(([side, el, ha]) => { const a = p.T[el], b = p.T[ha], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; drawLooseHand(R, side, skin, [0.15, 0.145, 0.13], b, d.map(v => v / l), 0); hands.push(b); });
  }
  // ---- dropped weapon: tossed from the hands at the start of the fall, bounces and settles on its side
  if (gun) {
    const g0 = hands[0], tg = Math.max(0, u - 0.12), gy = Math.max(floorY + 0.045, g0[1] + 1.6 * tg - 4.9 * tg * tg * 0.9), gk = easeOut(tg / 0.7);
    const gx = lerp1(g0[0], g0[0] + px * 0.9 + fX * 0.2, gk), gz = lerp1(g0[2], g0[2] + pz * 0.9 + fZ * 0.2, gk);
    const spin = (1 - ease(tg / 0.6)) * 4.0, roll = lerp1(0, 1.35, ease(tg / 0.5));
    drawGun(R, gun, { origin: [gx, gy, gz], yaw: yaw + 0.7 + spin * 0.4, pitch: 0, roll, accent: o.accent, gold: o.gold, far: true });
  }
  // ---- blood pool spreads under the body once it has landed
  const bl = ease((u - (type === 'blast' ? 0.9 : 0.6)) / 1.6);
  if (bl > 0.01 && !(o.noBlood)) { R.transparent(true); R.tube(hp0[0], floorY + 0.012, hp0[2], hp0[0], floorY + 0.02, hp0[2], 0.2 + 0.4 * bl, 0.2 + 0.4 * bl, [0.32, 0.02, 0.03], 0.2, 0, 0.8 * (1 - sink * 2)); R.transparent(false); }
}

// ======================================================================== Outbreak: the infected
// Same sculpted body meshes as the soldiers (lofted torso, head, limbs; 2-bone IK), re-proportioned and dressed per class:
// shambling commons in torn street clothes, the hooded Lurker, the stretched Tether, the bloated Bloater, the Spitter with
// her burning jaw, the hulking Brute and the pale Weeper. Pose comes from the server state (run, claw, stagger, pounce,
// pin, sit, wind-up) and a per-infected seed picks skin, clothes and gait.
const ZSKIN = [[0.56, 0.6, 0.52], [0.5, 0.53, 0.47], [0.62, 0.57, 0.52], [0.44, 0.47, 0.42], [0.5, 0.42, 0.38], [0.38, 0.33, 0.3]];
const ZSHIRT = [[0.42, 0.12, 0.1], [0.16, 0.22, 0.34], [0.52, 0.5, 0.44], [0.22, 0.28, 0.18], [0.12, 0.12, 0.13], [0.55, 0.42, 0.2], [0.3, 0.16, 0.3], [0.66, 0.66, 0.64], [0.2, 0.3, 0.42], [0.45, 0.35, 0.3]];
const ZPANTS = [[0.15, 0.17, 0.22], [0.25, 0.22, 0.18], [0.12, 0.12, 0.12], [0.3, 0.28, 0.22], [0.2, 0.25, 0.32], [0.35, 0.32, 0.26]];
const ZBLOOD = [0.09, 0.008, 0.008];
const ZK = {
  common:  { sc: 1.0, tw: 1.0, td: 1.0, th: 1.0, hunch: 0.32, head: 1.0, arm: 1.0, armR: 1.0, legR: 1.0 },
  lurker:  { sc: 1.0, tw: 0.95, td: 0.95, th: 1.0, hunch: 0.5, head: 0.98, arm: 1.05, armR: 0.95, legR: 0.95, shirt: [0.12, 0.17, 0.3], pants: [0.13, 0.13, 0.15], skin: [0.62, 0.62, 0.64], hood: true },
  tether:  { sc: 1.16, tw: 0.82, td: 0.8, th: 1.12, hunch: 0.18, head: 0.95, arm: 1.18, armR: 0.8, legR: 0.85, shirt: [0.3, 0.33, 0.29], pants: [0.2, 0.22, 0.2], skin: [0.5, 0.56, 0.42], neck: 0.16, growth: [0.58, 0.64, 0.32] },
  bloater: { sc: 1.04, tw: 2.15, td: 2.35, th: 1.08, hunch: 0.05, head: 1.12, arm: 0.92, armR: 1.6, legR: 1.7, shirt: [0.62, 0.58, 0.44], pants: [0.2, 0.22, 0.26], skin: [0.66, 0.6, 0.38], fat: true },
  spitter: { sc: 1.05, tw: 0.82, td: 0.85, th: 1.06, hunch: 0.36, head: 0.95, arm: 1.08, armR: 0.8, legR: 0.85, shirt: [0.17, 0.19, 0.14], pants: [0.14, 0.14, 0.12], skin: [0.52, 0.58, 0.44], glow: [0.55, 1, 0.22] },
  spider:  { sc: 0.95, tw: 0.9, td: 1.0, th: 1.0, hunch: 1.1, head: 0.98, arm: 1.5, armR: 0.8, legR: 0.75, shirt: null, pants: [0.13, 0.12, 0.11], skin: [0.22, 0.28, 0.16] },
  brute:   { sc: 1.61, tw: 2.5, td: 1.9, th: 1.25, hunch: 0.42, head: 0.95, arm: 1.32, armR: 3.0, legR: 2.1, shirt: null, pants: [0.18, 0.16, 0.14], skin: [0.62, 0.52, 0.46], brute: true },
  weeper:  { sc: 0.93, tw: 0.8, td: 0.85, th: 1.0, hunch: 0.22, head: 0.98, arm: 1.12, armR: 0.75, legR: 0.8, shirt: [0.8, 0.78, 0.74], pants: [0.8, 0.78, 0.74], skin: [0.86, 0.85, 0.88], dress: true, hairCol: [0.88, 0.88, 0.85] },
};
const zh = (n) => { let h = Math.imul((n | 0) + 0x9e3779b9, 2654435761); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };

/** e: { k, rx, ry, rz, ra, st, walk, speed, seed, atk (seconds since the last swing, or large) }; o: { ghost, corpse: { t0, hs, fire } } */
export function drawInfectedBody(R, e, t, o = {}) {
  const m = R.character && R.character(e, t, o);                                 // the Blender model, once it has loaded
  if (m) {
    if (e.k === 'tether' && !o.corpse && e.id != null) MOUTHS.set(e.id, [m.head[0] + m.look[0] * 0.10, m.head[1] - 0.045, m.head[2] + m.look[2] * 0.10, ...m.look]);
    R.texture('plain');
    if (e.st === 10 && !o.corpse) R.sphere(e.rx, e.ry + 0.012, e.rz, 0.62, 0.006, 0.55, ZBLOOD, 0, 0.75);                   // a Crawler playing dead lies in its own pool, like any corpse
    if (e.st === 8 && !o.corpse && e.k === 'brute' && (e.wind ?? 1) > 0.24) { const [a, b] = m.hands, up = Math.min(1, Math.max(0, ((e.wind ?? 1) - 0.3) / 0.4)); R.rbox((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.10 + 0.38 * up, (a[2] + b[2]) / 2, 0.8, 0.62, 0.7, e.ra + 0.4, 0.3, [0.17, 0.165, 0.155], 0.12); }
    if (o.corpse && !o.corpse.fire && !o.corpse.still) { const g = o.corpse.rag, a = t - o.corpse.t0 - (g ? 0.7 : 0), at = g && g.at ? g.at : [e.rx, e.ry, e.rz]; if (a > 0 && a < 14) R.sphere(at[0], at[1] + 0.012, at[2], 0.12 + Math.min(0.62, a * 0.13), 0.006, 0.10 + Math.min(0.58, a * 0.11), ZBLOOD, 0, 0.75); }                 // it spreads from where the chest came to rest
    return m;
  }
  const K = ZK[e.k] || ZK.common, idx = Math.floor((e.seed || 0.5) * 9973);
  const sc = K.sc * (0.95 + zh(idx) * 0.1), skin = K.skin || ZSKIN[idx % ZSKIN.length];
  const shirt = K.shirt === undefined ? ZSHIRT[(idx >> 3) % ZSHIRT.length] : K.shirt, pants = K.pants || ZPANTS[(idx >> 5) % ZPANTS.length];
  const alpha = o.ghost ? 0.35 : 1, burnt = o.corpse && o.corpse.fire ? 0.3 : 1, tone = (c) => c.map(v => v * burnt);
  const st = e.st, yaw = e.ra, cy = Math.cos(yaw), sy = Math.sin(yaw), fwd = [-sy, 0, -cy], right = [cy, 0, -sy];
  const run = st === 1 || st === 7 || st === 9, amp = Math.min(1.15, (e.speed || 0) / 5.5), ph = (e.walk || 0) * (2.4 + zh(idx + 7) * 0.7);
  const atk = e.atk == null ? 9 : e.atk, swing = st === 2 ? 0.55 + 0.45 * Math.sin(t * 8 + idx) : atk < 0.45 ? Math.sin(atk / 0.45 * Math.PI) : 0;
  const lurk = e.k === 'lurker' && (st === 0 || st === 1 || st === 2), sit = st === 6, air = st === 4, pin = st === 5, stun = st === 3, wind = st === 8;
  // ---- frame: hips and torso pitch (negative = leaning forward)
  let hipH = 0.93 * sc, pit = -(K.hunch + amp * 0.18), side = Math.sin(ph * 0.5) * 0.05 * amp;
  if (lurk) { hipH = 0.52 * sc; pit = -1.05; }
  if (pin && e.k === 'lurker') { hipH = 0.55 * sc; pit = -1.15; }
  if (sit) { hipH = 0.24 * sc; pit = -0.95; }
  if (air) { hipH = 0.9 * sc; pit = -1.2; }
  if (stun) pit = 0.25;
  if (wind) pit = 0.1;
  let roll = 0, sink = 0;
  if (o.corpse) {                                                       // lying on the back or front, slowly sinking away
    const age = t - o.corpse.t0, f = Math.min(1, age / 0.5), face = zh(idx + 3) < 0.5 ? 1 : -1;
    hipH = 0.93 * sc * (1 - f) + 0.13 * f; pit = face * (Math.PI / 2 - 0.08) * f; sink = age > 9 ? (age - 9) * 0.22 : 0;
  }
  const hp0 = [e.rx + right[0] * side * 0.3, e.ry + hipH - sink, e.rz + right[2] * side * 0.3];
  const M = Array.from(R.rotate(yaw, pit, roll));
  const TP = (lx, ly, lz) => [hp0[0] + lx * M[0] + ly * M[3] + lz * M[6], hp0[1] + lx * M[1] + ly * M[4] + lz * M[7], hp0[2] + lx * M[2] + ly * M[5] + lz * M[8]];
  const floorY = e.ry - sink, limb = mesh(R, 'limb');
  const L1 = 0.44 * sc, L2 = 0.45 * sc;
  // ---- legs (IK)
  R.texture('fabric', 2);
  const feet = [];
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, f = ph + i * Math.PI, stp = Math.sin(f), lift = Math.max(0, Math.cos(f)) * (run ? 0.2 : 0.09) * amp;
    const hip = TP(s * 0.1 * Math.min(1.6, K.tw * 0.75), -0.02, 0);
    let ank;
    if (o.corpse) { const sp = (0.18 + zh(idx + i) * 0.15) * s; ank = TP(sp, -0.88 * sc, 0.05); ank[1] = Math.max(ank[1], floorY + 0.08); }
    else if (sit) ank = [e.rx + fwd[0] * 0.35 * sc + right[0] * s * 0.18, floorY + 0.08, e.rz + fwd[2] * 0.35 * sc + right[2] * s * 0.18];
    else if (air) ank = TP(s * 0.14, -0.55 * sc, 0.4 * sc);
    else if (lurk || (pin && e.k === 'lurker')) ank = [e.rx + right[0] * s * 0.24 * sc - fwd[0] * (0.1 - stp * 0.25 * amp) * sc, floorY + 0.08 + lift, e.rz + right[2] * s * 0.24 * sc - fwd[2] * (0.1 - stp * 0.25 * amp) * sc];
    else { const stride = (run ? 0.42 : 0.2) * sc, splay = (K.fat || K.brute ? 0.2 : 0.11) * sc; ank = [e.rx + right[0] * s * splay - fwd[0] * stp * stride * amp, floorY + 0.09 + lift, e.rz + right[2] * s * splay - fwd[2] * stp * stride * amp]; if (!run && amp < 0.2 && zh(idx + i * 3) < 0.5) ank = [ank[0] - fwd[0] * 0.08 * s, ank[1], ank[2] - fwd[2] * 0.08 * s]; }
    const hint = o.corpse ? [M[3], M[4], M[5]] : (sit || lurk) ? [fwd[0] + right[0] * s * 0.6, 0.6, fwd[2] + right[2] * s * 0.6] : fwd;
    const knee = ik(hip, ank, L1, L2, hint);
    R.span(limb, hip[0], hip[1], hip[2], knee[0], knee[1], knee[2], 0.088 * K.legR * sc, tone(K.dress ? skin : pants), 0.05);
    R.span(limb, knee[0], knee[1], knee[2], ank[0], ank[1] + 0.02, ank[2], 0.066 * K.legR * sc, tone(K.dress ? skin : pants), 0.05);
    feet.push(ank);
  }
  R.texture('plain');
  for (const a of feet) { const bare = K.dress || K.brute || zh(idx + 11) < 0.25; R.drawMesh(bootMesh(R), a[0] - fwd[0] * 0.07, a[1] - 0.03, a[2] - fwd[2] * 0.07, R.rotate(yaw, o.corpse ? 0.3 : 0), (K.brute ? 1.6 : K.fat ? 1.25 : 1) * sc, 0.85, sc, bare ? tone(skin.map(c => c * 0.8)) : [0.09, 0.08, 0.07], 0, alpha, 0.2); }
  // ---- torso
  const hipC = TP(0, -0.04, 0), RM = R.rotate(yaw, pit, roll);
  R.texture(K.brute ? 'skin' : 'fabric', 2);
  R.drawMesh(mesh(R, 'torso'), hipC[0], hipC[1], hipC[2], RM, K.tw * sc, K.th * sc, K.td * sc, tone(shirt || skin), 0, alpha, 0.05);
  R.drawMesh(mesh(R, 'traps'), hipC[0], hipC[1] + (K.th - 1) * 0.5 * sc, hipC[2], RM, Math.min(2.2, K.tw) * sc, sc, Math.min(1.8, K.td) * sc, tone(shirt || skin), 0, alpha, 0.05);
  R.texture('plain');
  const rb = (lx, ly, lz, sx, sy_, sz, col, r, em = 0) => { const q = TP(lx, ly, lz); R.rbox(q[0], q[1], q[2], sx, sy_, sz, yaw, pit, col, r, em, alpha, 0.1, roll); };
  const sph = (lx, ly, lz, r1, r2, r3, col, em = 0) => { const q = TP(lx, ly, lz); R.sphere(q[0], q[1], q[2], r1, r2, r3, col, em, alpha, 0.1, yaw, pit); };
  if (K.dress) { const a = TP(0, 0.02, 0), b = TP(0, -0.62 * sc, 0.02); R.texture('fabric', 2); R.tube(b[0], b[1], b[2], a[0], a[1], a[2], 0.3 * sc, 0.17 * sc, shirt, 0.05, 0, alpha); R.texture('plain'); }
  if (K.fat) for (let i = 0; i < 9; i++) { const a = idx * 0.1 + i * 0.7 + 0.6; sph(Math.cos(a) * 0.36 * sc, (0.12 + (i % 3) * 0.13) * sc, Math.abs(Math.sin(a)) * 0.3 * sc + 0.05, 0.065 * sc, 0.055 * sc, 0.065 * sc, [0.72, 0.62, 0.3], 0.06); }   // boils on the flanks and back
  if (K.growth) for (let i = 0; i < 8; i++) { const a = (i % 2 ? 1 : -1) * (0.15 + (i >> 1) * 0.045); sph(a * sc, (0.52 - (i >> 1) * 0.06) * sc, (0.08 + (i % 3) * 0.02) * sc, (0.045 + (i % 2) * 0.025) * sc, 0.05 * sc, 0.045 * sc, K.growth, 0.1); }   // tumours over the shoulders and back
  if (!K.brute && shirt) {                                                                   // torn clothes, blood
    if (zh(idx + 1) < 0.75 && !K.fat) rb(0.04, (0.28 + zh(idx + 2) * 0.15) * sc, -0.12 * K.td * sc, 0.12 * sc, 0.16 * sc, 0.02, [0.22, 0.03, 0.03], 0.02);
    if (zh(idx + 4) < 0.5) rb(-0.1 * K.tw, 0.15 * sc, -0.11 * K.td * sc, 0.09, 0.07, 0.015, skin.map(c => c * 0.85), 0.02);
    rb(0, 0.04 * sc, 0, 0.34 * K.tw * sc, 0.06, 0.22 * K.td * sc, tone(pants.map(c => c * 0.7)), 0.02);
  }
  if (K.brute) for (let i = 0; i < 6; i++) sph((i % 2 ? 1 : -1) * (0.15 + (i >> 1) * 0.08) * sc, (0.35 + (i >> 1) * 0.06) * sc, -0.18 * sc, 0.09 * sc, 0.06 * sc, 0.05 * sc, skin.map(c => c * 0.88));
  // ---- neck + head
  const neckL = (K.neck || 0) * sc, nk = TP(0, 0.55 * K.th * sc, -0.01), head0 = TP(0, (0.64 * K.th + (K.brute ? -0.1 : 0)) * sc + neckL, K.brute ? -0.12 * sc : -0.02 - neckL * 0.4);
  R.texture('skin', 1);
  R.span(R.meshes.cyl, nk[0], nk[1], nk[2], head0[0], head0[1] - 0.02, head0[2], 0.052 * sc * (K.brute ? 1.8 : 1), tone(skin), 0.05);
  const hpit = o.corpse ? pit : (pit * 0.35 + (sit ? -0.6 : 0) + (lurk ? 0.75 : 0) + (stun ? 0.4 : 0));
  const hp = [head0[0], head0[1] + 0.07 * sc, head0[2]], hsc = K.head * sc;
  const HP = (dx, dy, dz) => { const c = Math.cos(hpit), s = Math.sin(hpit); const y = dy * c - dz * s, z = dy * s + dz * c; return [hp[0] + cy * dx * hsc + sy * z * hsc, hp[1] + y * hsc, hp[2] - sy * dx * hsc + cy * z * hsc]; };
  if (!(o.corpse && o.corpse.hs)) {
    R.drawMesh(mesh(R, 'head'), hp[0], hp[1], hp[2], R.rotate(yaw, hpit), hsc, hsc, hsc, tone(skin), 0, alpha, 0.05);
    R.texture('plain');
    const face = (dx, dy, dz, rx, ry, rz, col, em = 0) => { const q = HP(dx, dy, dz); R.sphere(q[0], q[1], q[2], rx * hsc, ry * hsc, rz * hsc, col, em, alpha, 0, yaw, hpit); };
    const eyeC = e.k === 'common' ? [0.7, 0.66, 0.5] : e.k === 'spitter' ? K.glow : (e.k === 'brute' || st === 7) ? [1, 0.15, 0.1] : e.k === 'weeper' ? [1, 0.55, 0.4] : [0.95, 0.85, 0.3];
    for (const s of [-1, 1]) { face(s * 0.037, 0.0, -0.09, 0.018, 0.012, 0.012, eyeC, e.k === 'common' ? 0.15 : 0.95); face(s * 0.037, -0.02, -0.088, 0.022, 0.012, 0.01, skin.map(c => c * 0.45)); face(s * 0.065, -0.045, -0.06, 0.02, 0.025, 0.02, skin.map(c => c * 0.75)); }
    face(0, -0.075, -0.085, 0.032, e.k === 'brute' ? 0.03 : 0.022, 0.02, [0.12, 0.03, 0.03]);           // open mouth
    if (e.k === 'spitter') face(0, -0.11, -0.07, 0.05, 0.07, 0.05, K.glow, 0.85);
    if (e.k === 'bloater') face(0, -0.12, -0.03, 0.12, 0.07, 0.1, skin.map(c => c * 0.95));            // jowls
    const hat = (k, col, s = 1, tex = 'plain') => { R.texture(tex, 2); R.drawMesh(mesh(R, k), hp[0], hp[1], hp[2], R.rotate(yaw, hpit), hsc * s, hsc * s, hsc * s, col, 0, alpha, 0.1); R.texture('plain'); };
    if (K.hood) { hat('helmet', K.shirt, 1.3, 'fabric'); }
    else if (K.hairCol) { hat('hair', K.hairCol, 1.06); for (const s of [-1, 1]) { const a = HP(s * 0.07, 0.04, 0.02), b = TP(s * 0.12, 0.42 * sc, -0.05); R.tube(a[0], a[1], a[2], b[0], b[1], b[2], 0.04 * hsc, 0.025 * hsc, K.hairCol, 0.1, 0, alpha); } }
    else if (!K.brute && zh(idx + 9) < 0.8) hat('hair', [[0.12, 0.1, 0.08], [0.3, 0.22, 0.12], [0.5, 0.45, 0.4], [0.08, 0.07, 0.06]][idx % 4], 1.02);
  } else R.texture('plain');
  // ---- arms
  const shY = 0.5 * K.th * sc, shX = 0.215 * (K.brute ? 1.7 : K.fat ? 1.5 : Math.max(0.85, K.tw)) * sc, l1 = 0.3 * K.arm * sc, l2 = 0.29 * K.arm * sc;
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, sh = TP(s * shX, shY, 0), reachF = (run ? 0.85 : 0.35) + swing * (s > 0 ? 0.55 : 0.3), bob = Math.sin(ph + i * Math.PI) * 0.07 * amp;
    let hand;
    if (o.corpse) hand = [sh[0] + right[0] * s * 0.45 * sc + M[3] * 0.1, floorY + 0.06, sh[2] + right[2] * s * 0.45 * sc + M[5] * 0.1];
    else if (sit) hand = TP(s * 0.05, (0.62 * K.th + 0.05) * sc, -0.2 * sc);                         // face buried in her hands
    else if (wind) hand = TP(s * 0.25 * sc, (shY + 0.55 * sc), 0.15 * sc);
    else if (air) hand = [sh[0] + fwd[0] * 0.55 * sc, sh[1] + 0.1, sh[2] + fwd[2] * 0.55 * sc];
    else if (pin && e.k === 'lurker') { const sl = Math.sin(t * 15 + i * 2); hand = [sh[0] + fwd[0] * (0.35 + sl * 0.15) * sc + right[0] * s * 0.1, sh[1] - 0.35 * sc, sh[2] + fwd[2] * (0.35 + sl * 0.15) * sc + right[2] * s * 0.1]; }
    else if (stun) hand = [sh[0] + right[0] * s * 0.3 * sc, sh[1] + 0.35 * sc, sh[2] + right[2] * s * 0.3 * sc];
    else { const out = (K.brute ? 0.35 : 0.1) * sc; hand = [sh[0] + fwd[0] * reachF * (l1 + l2) * 0.9 + right[0] * s * out, sh[1] - (1 - reachF * 0.75) * (l1 + l2) * 0.95 + swing * 0.25 * sc + bob, sh[2] + fwd[2] * reachF * (l1 + l2) * 0.9 + right[2] * s * out]; }
    const el = ik(sh, hand, l1, l2, [right[0] * s * 0.5, -1, right[2] * s * 0.5]);
    const sleeve = shirt && !K.brute && zh(idx + i + 20) < 0.65;
    R.texture(sleeve ? 'fabric' : 'skin', sleeve ? 2 : 1);
    R.span(limb, sh[0], sh[1], sh[2], el[0], el[1], el[2], 0.058 * K.armR * sc, tone(sleeve ? shirt : skin), 0.05);
    R.texture('skin', 1);
    R.span(limb, el[0], el[1], el[2], hand[0], hand[1], hand[2], 0.047 * K.armR * sc * (K.brute ? 1.15 : 1), tone(skin), 0.05);
    R.texture('plain');
    const dir = [hand[0] - el[0], hand[1] - el[1], hand[2] - el[2]], dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    if (K.brute) R.sphere(hand[0] + dir[0] / dl * 0.08, hand[1] + dir[1] / dl * 0.08, hand[2] + dir[2] / dl * 0.08, 0.15 * sc, 0.13 * sc, 0.16 * sc, tone(skin), 0, alpha, 0.05, yaw);
    else drawLooseHand(R, s, tone(skin), tone(skin.map(c => c * 0.85)), hand, [dir[0] / dl, dir[1] / dl, dir[2] / dl], 1);
    if (e.k === 'weeper') for (let f = -1; f <= 1; f++) { const c = [hand[0] + dir[0] / dl * 0.16 + right[0] * f * 0.02, hand[1] + dir[1] / dl * 0.16, hand[2] + dir[2] / dl * 0.16 + right[2] * f * 0.02]; R.tube(hand[0] + dir[0] / dl * 0.07, hand[1] + dir[1] / dl * 0.07, hand[2] + dir[2] / dl * 0.07, c[0], c[1], c[2], 0.007, 0.002, [0.92, 0.92, 0.88], 0.5); }
    if (wind && s > 0) { const r0 = TP(0, shY + 0.8 * sc, 0.15 * sc); R.rbox(r0[0], r0[1], r0[2], 0.8, 0.62, 0.7, yaw + 0.4, 0.3, [0.5, 0.48, 0.45], 0.12, 0, alpha); }
  }
  if (o.corpse && !o.corpse.fire && !o.corpse.still && t - o.corpse.t0 < 11) R.sphere(e.rx, floorY + 0.012, e.rz, 0.3 + Math.min(0.45, (t - o.corpse.t0) * 0.12), 0.006, 0.28 + Math.min(0.4, (t - o.corpse.t0) * 0.1), ZBLOOD, 0, 0.75);
  return hp;
}
