// Melee weapons: their models (art/melee.py), how they are held, and the swings. A weapon points along -z from the right hand's middle; the side that lands is -y.
import { MELEE } from '../shared/weapons.js';
import { drawMeleeModel } from './gunmodels.js';

/** Same shape as an entry of GUNS as far as the drawing code needs it. left: where the second hand holds, for two-handed ones. */
export const MELEE_GUNS = Object.fromEntries(Object.entries({ knife: [-0.23, 0], steelpipe: [-0.56, 0], bat: [-0.65, 0.088], sword: [-0.84, 0.112], sledgehammer: [-0.57, 0.205] }).map(([id, [muzzle, left]]) => [id, { id, melee: true, muzzle, left, grip: 0, fore: 0, rake: 0, parts: [], meta: null }]));
export const isMelee = (id) => !!MELEE[id];
export const drawMelee = (R, id, at, rot, o) => drawMeleeModel(R, id, at, rot, o);

const ease = (v) => v * v * (3 - 2 * v);
// Key poses: [time 0..1 of the whole swing, x, y, z, yaw, pitch, roll]. First person, metres in front of the eyes. The blow lands where MELEE.hit says.
const IDLE = { stab: [0.22, -0.17, -0.52, 0.35, 0.50, 0.15], swing: [0.25, -0.19, -0.60, 0.30, 0.98, 0.12], smash: [0.24, -0.21, -0.60, 0.42, 0.90, 0.15] };
const SW = {
  stab: [[[0, ...IDLE.stab], [0.12, 0.27, -0.16, -0.42, 0.15, 0.20, 0.3], [0.27, 0.13, -0.19, -0.74, 0.14, 0.05, 0.5], [0.42, 0.14, -0.195, -0.70, 0.15, 0.04, 0.5], [1, ...IDLE.stab]],
    [[0, ...IDLE.stab], [0.12, 0.32, -0.06, -0.48, -0.5, 0.5, -0.9], [0.27, 0.05, -0.13, -0.64, 0.7, 0.05, -1.3], [0.42, -0.20, -0.19, -0.55, 1.35, -0.05, -1.4], [1, ...IDLE.stab]]],
  swing: [[[0, ...IDLE.swing], [0.13, 0.38, -0.06, -0.50, -0.95, 0.75, -0.8], [0.26, 0.12, -0.12, -0.66, 0.25, 0.12, -1.35], [0.40, -0.18, -0.17, -0.60, 1.30, -0.10, -1.5], [0.55, -0.24, -0.22, -0.56, 1.50, -0.14, -1.4], [1, ...IDLE.swing]],
    [[0, ...IDLE.swing], [0.13, -0.22, -0.08, -0.52, 1.30, 0.65, 0.9], [0.26, 0.03, -0.13, -0.66, 0.10, 0.12, 1.35], [0.40, 0.30, -0.18, -0.58, -0.95, -0.10, 1.5], [0.55, 0.36, -0.23, -0.54, -1.10, -0.12, 1.3], [1, ...IDLE.swing]]],
  smash: [[[0, ...IDLE.smash], [0.16, 0.17, 0.09, -0.48, 0.15, 2.0, 0], [0.24, 0.13, 0.11, -0.50, 0.12, 1.95, 0], [0.34, 0.10, -0.17, -0.70, 0.10, 0.15, 0], [0.42, 0.10, -0.25, -0.70, 0.10, -0.30, 0], [0.58, 0.11, -0.26, -0.68, 0.12, -0.28, 0], [1, ...IDLE.smash]]],
};
/** Where the weapon is in the hands of the player looking out: u = 0..1 through swing number n, or null at rest. */
export function viewPose(id, u, n = 0) {
  const st = MELEE[id].style; if (u == null || u < 0 || u >= 1) return IDLE[st]; const K = SW[st][n % SW[st].length]; let i = 0; while (i < K.length - 2 && K[i + 1][0] <= u) i++;
  const a = K[i], b = K[i + 1], k = ease(Math.max(0, Math.min(1, (u - a[0]) / (b[0] - a[0])))); return [1, 2, 3, 4, 5, 6].map(j => a[j] + (b[j] - a[j]) * k);
}
/** Seen from outside: [x, y, z offset of the right hand from the shoulder line, yaw, pitch, roll added to the way the player faces]. */
export function bodyPose(id, u, n = 0) { const p = viewPose(id, u, n), st = MELEE[id].style; return [Math.min(0.26, p[0] + (st === 'smash' ? 0 : 0.02)), p[1] * 0.9 - 0.02, p[2] * 0.8, p[3], p[4], p[5]]; }
/** How far the wrist is cocked forward: with the weapon pointing ahead the forearm comes from behind it, not from above. */
export const cock = (pitch) => 1.05 * Math.max(0, Math.min(1, 1 - pitch / 0.9));
/** 0..1 through the swing begun at `at`, or null. */
export const swingU = (id, at, t) => { const u = (t - (at || -99)) * MELEE[id].rate; return u >= 0 && u < 1 ? u : null; };
