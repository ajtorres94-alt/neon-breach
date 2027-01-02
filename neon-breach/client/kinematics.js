// How bodies and guns move: two-bone arms and legs, the spine that bends when somebody aims up or down, and the gun in the player's own hands. Plain arithmetic on arrays, no page and no WebGL: test/kinematics.js runs it in Node.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), along = (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * Two bones of fixed length from `root` towards `target`, by the law of cosines. pole: the way the joint in the middle points (elbows down and out, knees forward).
 * Returns mid (elbow), end (wrist: the target, or as near as the arm reaches) and bend (the pole made square to the limb: which way it is folded).
 * Safe where the formula is not: a target closer than the bones can fold, one exactly at the root, a pole that points along the limb.
 */
export function twoBone(root, target, l1, l2, pole) {
  const d = sub(target, root), far = len(d), u = far > 1e-6 ? [d[0] / far, d[1] / far, d[2] / far] : [0, -1, 0], dist = clamp(far, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.999);
  const cos = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1), sin = Math.sqrt(1 - cos * cos); let p = along(pole, u, -dot(pole, u)); if (len(p) < 1e-4) p = Math.abs(u[2]) < 0.9 ? along([0, 0, 1], u, -u[2]) : along([0, 1, 0], u, -u[1]); p = unit(p);
  return { mid: along(along(root, u, l1 * cos), p, l1 * sin), end: along(root, u, dist), bend: p };
}
/** The same for a limb given by its joints, as it stands now: shoulder, elbow, wrist. */
export function solveTwoBoneIK(shoulderPos, elbowPos, wristPos, targetPos, poleVector) { const q = twoBone(shoulderPos, targetPos, len(sub(elbowPos, shoulderPos)), len(sub(wristPos, elbowPos)), poleVector); return { newElbowPos: q.mid, newWristPos: q.end, bend: q.bend }; }

// ---------------------------------------------------------------- the gun in the player's own hands
/**
 * Where it is held from the hip and along the sights, and the kick. It does not sway: standing, walking and turning leave it where it is, only a shot moves it, straight back and straight up.
 * hipPos and adsPos are per gun (client/game.js sets them: every gun has its sights at another height).
 */
export class WeaponKinematics {
  constructor() { this.hipPos = [0.18, -0.185, -0.56]; this.adsPos = [0, -0.095, -0.28]; this.adsAlpha = 0; this.recoilZ = 0; this.recoilVelZ = 0; this.recoilPitch = 0; this.recoilVelPitch = 0; this.fovNarrow = 0.22; }
  /** Once for every shot. strength: 1 for the AK, less for a submachine gun, more for a shotgun. */
  triggerRecoil(isADS, strength = 1) { const scale = (isADS ? 0.55 : 1) * strength; this.recoilVelZ += 0.65 * scale; this.recoilVelPitch += CLIMB * scale; }
  /** speed: how fast it comes up to the eye (a heavy scope slows it). */
  update(dt, isAiming, speed = 14) {
    this.adsAlpha += ((isAiming ? 1 : 0) - this.adsAlpha) * (1 - Math.exp(-speed * dt)); if (!isAiming && this.adsAlpha < 1e-4) this.adsAlpha = 0;
    // the spring in steps of 4 ms at most: in one step of a slow frame (a tenth of a second) it would blow up instead of settling
    const all = Math.min(dt, 0.25), n = Math.max(1, Math.ceil(all / 0.004)), h = all / n; for (let i = 0; i < n; i++) { this.recoilVelZ += (-STIFF * this.recoilZ - DAMP * this.recoilVelZ) * h; this.recoilZ += this.recoilVelZ * h; this.recoilVelPitch += (-STIFF * this.recoilPitch - DAMP * this.recoilVelPitch) * h; this.recoilPitch += this.recoilVelPitch * h; }
    this.recoilZ = clamp(this.recoilZ, -0.02, 0.085); this.recoilPitch = clamp(this.recoilPitch, -0.05, 0.26); const a = this.adsAlpha, at = (i) => this.hipPos[i] + (this.adsPos[i] - this.hipPos[i]) * a;
    return this.pose = { position: [at(0), at(1), at(2) + this.recoilZ], rotationEuler: [this.recoilPitch, 0, 0], fovMultiplier: 1 - this.fovNarrow * a };
  }
}
const STIFF = 180, DAMP = 22, CLIMB = 0.95;                          // CLIMB: 0.14 would raise the muzzle a fifth of a degree, which nobody sees; this is a degree and a half

// ---------------------------------------------------------------- the spine
/** How much of the aim each joint of the spine takes on, from the bottom up. With fewer joints the rest goes to the last one. */
export const AIM_WEIGHTS = [0.30, 0.35, 0.35], AIM_DOWN = -0.95, AIM_UP = 1.05;
export const aimPitch = (p) => clamp(p, AIM_DOWN, AIM_UP), share = (n) => AIM_WEIGHTS.slice(0, n).map((w, i) => i === n - 1 ? 1 - AIM_WEIGHTS.slice(0, n - 1).reduce((a, b) => a + b, 0) : w);
const qmul = ([a, b, c, d], [e, f, g, h]) => [d * e + a * h + b * g - c * f, d * f - a * g + b * h + c * e, d * g + a * f - b * e + c * h, d * h - a * e - b * f - c * g];
/**
 * Bend the spine of a skeleton to aim, on top of whatever the clip did to it. nodes: this frame's own copies ({ rotation }), never the model's: turned in place those would bend a little further with every frame.
 * axes: for each joint, the character's left-to-right axis as that joint sees it ([1, 0, 0] where the bones stand square to the body).
 */
export function applyUpperBodyAimPitch(nodes, spineChainIndices, aimPitchRadians, axes = []) {
  const pitch = aimPitch(aimPitchRadians), chain = spineChainIndices.filter(i => nodes[i]), W = share(Math.min(3, chain.length)); chain.slice(0, 3).forEach((i, k) => { const half = pitch * W[k] / 2, a = axes[k] || [1, 0, 0], s = Math.sin(half); nodes[i].rotation = qmul(nodes[i].rotation, [a[0] * s, a[1] * s, a[2] * s, Math.cos(half)]); });
}

// ---------------------------------------------------------------- a .glb character that holds a rifle
const BONE = (re) => (g) => g.nodes.findIndex(n => re.test(n.name.replace(/^.*[:|]/, '').replace(/[\s_.-]/g, '')));
const FIND = { neck: BONE(/^neck(0?1)?$/i), spine: [/^spine0*$|^spine1$|^spine01$/i, /^spine0?1$|^spine0?2$|^chest$/i, /^spine0?2$|^spine0?3$|^upperchest$|^chest$/i].map(BONE), uaR: BONE(/^(uaR|RightArm|upperarmr|rupperarm|RightUpperArm)$/i), laR: BONE(/^(laR|RightForeArm|lowerarmr|forearmr|RightLowerArm)$/i), haR: BONE(/^(haR|RightHand|handr)$/i), uaL: BONE(/^(uaL|LeftArm|upperarml|lupperarm|LeftUpperArm)$/i), laL: BONE(/^(laL|LeftForeArm|lowerarml|forearml|LeftLowerArm)$/i), haL: BONE(/^(haL|LeftHand|handl)$/i) };
/** The joints of a humanoid skeleton that matter here, whatever program it comes from (ours, Mixamo, Unreal). Null if an arm or the spine is missing. */
export function findRig(g) { const r = {}; for (const k of ['uaR', 'laR', 'haR', 'uaL', 'laL', 'haL']) { r[k] = FIND[k](g); if (r[k] < 0) return null; } r.spine = [...new Set(FIND.spine.map(f => f(g)).filter(i => i >= 0))]; r.neck = FIND.neck(g); return r.spine.length ? r : null; }
const col = (m, c) => [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]], pos = (m) => [m[12], m[13], m[14]], apply = (m, v) => [0, 1, 2].map(r => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r]);
/** Turn everything in `m` by the shortest way that takes direction a to direction b, and put its origin at p. */
function swing(m, a, b, p) {
  a = unit(a); b = unit(b); const v = cross(a, b), c = dot(a, b), o = new Float32Array(m); if (c > -0.99999) { const k = 1 / (1 + c); for (let i = 0; i < 3; i++) { const q = col(m, i), w = cross(v, q), x = cross(v, w); for (let r = 0; r < 3; r++) o[i * 4 + r] = q[r] + w[r] + x[r] * k; } } o[12] = p[0]; o[13] = p[1]; o[14] = p[2]; return o;
}
/**
 * One frame of a character with a rifle. In this order, because each step stands on the one before: the clip; the spine bends to the aim; the right hand, and with it the rifle, follows the chest; the left arm reaches for the handguard where that now is.
 * o: { local, world } functions of client/glb.js for this clip and time (see R.glb.draw), pitch, rig (findRig), and
 *   attach   the rifle's matrix in the right hand, for clips in which the hands already hold one; or
 *   hold     where the trigger hand is from the right shoulder, [right, up, back] in metres while aiming level: for a clip with empty hands. The right arm is then solved too
 *   blade    (with hold) how far the chest turns side-on, left shoulder forward, so that the left arm reaches the handguard and the stock sits in the right shoulder; the neck turns back by as much. Radians
 *   grip, guard   the two wrists in weapon space (origin at the trigger hand, muzzle at -z)
 * facing: 1 if the character looks along -z (ours), -1 if along +z (Mixamo). Returns { world, gun } (matrix of every node; of the rifle).
 */
export function poseRifleman(o) {
  const { rig, pitch = 0, facing = 1, grip = [0, -0.05, 0.05], guard = [0, -0.02, -0.34], blade = 0.46 } = o, L = o.local.map(l => ({ ...l })); let W = o.world(L);
  const yaw = (i, a) => { const up = unit([0, 1, 2].map(c => dot(unit(col(W[i], c)), [0, 1, 0]))), s = Math.sin(a / 2); L[i].rotation = qmul(L[i].rotation, [up[0] * s, up[1] * s, up[2] * s, Math.cos(a / 2)]); };
  if (!o.attach && blade) { const c = rig.spine[rig.spine.length - 1]; yaw(c, -blade); W = o.world(L); if (rig.neck >= 0) { yaw(rig.neck, blade); W = o.world(L); } }
  applyUpperBodyAimPitch(L, rig.spine, pitch, rig.spine.map(i => unit([0, 1, 2].map(c => dot(unit(col(W[i], c)), [facing, 0, 0]))))); W = o.world(L); const p = aimPitch(pitch), rest = pitch - p;
  const turn = (a) => { const c = Math.cos(a), s = Math.sin(a) * facing; return new Float32Array([facing, 0, 0, 0, 0, c, s, 0, 0, -Math.sin(a), c * facing, 0, 0, 0, 0, 1]); };      // columns: the rifle's right, up and back
  const arm = (a, b, c, target, pole) => { const q = solveTwoBoneIK(pos(W[a]), pos(W[b]), pos(W[c]), target, pole), ua = sub(pos(W[b]), pos(W[a])), la = sub(pos(W[c]), pos(W[b])), h = W[c]; W[a] = swing(W[a], ua, sub(q.newElbowPos, pos(W[a])), pos(W[a])); W[b] = swing(W[b], la, sub(q.newWristPos, q.newElbowPos), q.newElbowPos); W[c] = swing(h, la, sub(q.newWristPos, q.newElbowPos), q.newWristPos); return q; };
  let gun; if (o.attach) { const h = W[rig.haR], m = o.attach; gun = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) gun[c * 4 + r] = h[r] * m[c * 4] + h[4 + r] * m[c * 4 + 1] + h[8 + r] * m[c * 4 + 2] + h[12 + r] * m[c * 4 + 3]; }
  else { gun = turn(p + rest); const s = pos(W[rig.uaR]), h = o.hold || [-0.075, -0.075, -0.315], at = [0, 1, 2].map(r => s[r] + gun[r] * h[0] + gun[4 + r] * h[1] + gun[8 + r] * h[2]); gun[12] = at[0]; gun[13] = at[1]; gun[14] = at[2];
    const l = pos(W[rig.uaL]), e = pos(W[rig.laL]), far = sub(l, apply(gun, guard)), need = len(far) - (len(sub(e, l)) + len(sub(pos(W[rig.haL]), e))) * 0.995; if (need > 0) { const v = unit(far); gun[12] += v[0] * need; gun[13] += v[1] * need; gun[14] += v[2] * need; }      // a chest turned away from the gun, or short arms: the rifle comes in to the hand, not the hand off the rifle
    arm(rig.uaR, rig.laR, rig.haR, apply(gun, grip), [0.55 * facing, -1, 0]); }
  arm(rig.uaL, rig.laL, rig.haL, apply(gun, guard), [-0.5 * facing, -1, 0]); return { world: W, gun };
}
