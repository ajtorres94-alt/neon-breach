// The three things a survivor can throw, and the arm that throws them. Drawn from any angle: in the hand, tumbling through the air.
import { drawLooseHand } from './hands.js';
import { THROW } from '/shared/outbreak.js';

const e01 = (v) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
/** kind at p; M = its axes as columns (y runs up the bottle, along the pipe). flame: draw the burning rag as solid tongues (for the hand; in the air the caller adds real fire). */
export function drawThrowable(R, kind, p, M, t, flame = false, K = 1) {
  const at = (a, b, c) => [p[0] + (M[0] * a + M[3] * b + M[6] * c) * K, p[1] + (M[1] * a + M[4] * b + M[7] * c) * K, p[2] + (M[2] * a + M[5] * b + M[8] * c) * K], tube = (a, b, r0, r1, col, spec = 0.2, emit = 0, al = 1) => { const u = at(...a), v = at(...b); R.tube(u[0], u[1], u[2], v[0], v[1], v[2], r0 * K, r1 * K, col, spec, emit, al); };
  if (kind === 'pipe') {
    const st = [0.30, 0.31, 0.33]; tube([0, -0.10, 0], [0, 0.10, 0], 0.021, 0.021, st, 0.7);
    for (const s of [-1, 1]) { tube([0, s * 0.075, 0], [0, s * 0.115, 0], 0.029, 0.029, [0.22, 0.22, 0.24], 0.7); tube([0, s * 0.115, 0], [0, s * 0.119, 0], 0.029, 0.024, [0.22, 0.22, 0.24], 0.7); }
    for (const y of [-0.045, 0.045]) tube([0, y - 0.012, 0], [0, y + 0.012, 0], 0.0228, 0.0228, [0.045, 0.045, 0.05], 0.3);
    tube([0.027, -0.03, 0], [0.027, 0.035, 0], 0.011, 0.011, [0.12, 0.11, 0.08], 0.3); tube([0.03, 0.035, 0.004], [0.004, 0.088, 0.024], 0.0022, 0.0022, [0.5, 0.05, 0.03]); tube([0.03, -0.03, 0.004], [0.006, -0.08, 0.023], 0.0022, 0.0022, [0.05, 0.06, 0.4]);
    const l = at(0.04, 0.01, 0), on = Math.sin(t * 14) > 0; R.sphere(l[0], l[1], l[2], 0.0065, 0.0065, 0.0065, on ? [1, 0.12, 0.06] : [0.25, 0.02, 0.01], on ? 1 : 0);
  } else if (kind === 'molotov') {
    const g = [0.10, 0.17, 0.075]; tube([0, -0.115, 0], [0, 0.045, 0], 0.036, 0.037, g, 0.9); tube([0, 0.045, 0], [0, 0.085, 0], 0.037, 0.0155, g, 0.9); tube([0, 0.085, 0], [0, 0.145, 0], 0.0155, 0.0135, g, 0.9); tube([0, 0.135, 0], [0, 0.148, 0], 0.0165, 0.0165, g, 0.9);
    tube([0, -0.075, 0], [0, 0.015, 0], 0.0374, 0.0380, [0.20, 0.165, 0.10], 0.05); tube([0, -0.050, 0], [0, -0.038, 0], 0.0378, 0.0381, [0.075, 0.03, 0.02], 0.05); tube([0, -0.022, 0], [0, -0.016, 0], 0.0379, 0.0381, [0.075, 0.03, 0.02], 0.05);      // a paper label
    tube([0, 0.13, 0], [0.012, 0.185, 0.006], 0.0125, 0.017, [0.42, 0.38, 0.30], 0); tube([0.012, 0.185, 0.006], [0.03, 0.205, 0.012], 0.016, 0.006, [0.09, 0.06, 0.04], 0);
    if (flame) { const q = at(0.014, 0.18, 0.006); for (let i = 0; i < 6; i++) { const a = i * 1.05 + t * 3, f = 0.055 + 0.05 * Math.abs(Math.sin(t * (17 + i * 3) + i * 2)), r = i ? 0.012 : 0; R.tube(q[0] + Math.cos(a) * r, q[1] - 0.01, q[2] + Math.sin(a) * r, q[0] + Math.cos(a) * r * 1.8 + Math.sin(t * 9 + i) * 0.008, q[1] + f * (i ? 0.8 : 1.35), q[2] + Math.sin(a) * r * 1.8, 0.013, 0.001, i % 2 ? [1, 0.42, 0.08] : [1, 0.68, 0.22], 0, 1, 1); } }
  } else {
    tube([0, -0.07, 0], [0, 0.04, 0], 0.045, 0.046, [0.23, 0.26, 0.05], 0.9); tube([0, -0.078, 0], [0, -0.07, 0], 0.040, 0.045, [0.23, 0.26, 0.05], 0.9); tube([0, 0.04, 0], [0, 0.058, 0], 0.046, 0.036, [0.33, 0.36, 0.22], 0.9); tube([0, 0.056, 0], [0, 0.083, 0], 0.040, 0.040, [0.26, 0.22, 0.16], 0.6); tube([0, 0.083, 0], [0, 0.086, 0], 0.040, 0.036, [0.26, 0.22, 0.16], 0.6);
    for (let i = 0; i < 4; i++) { const a = i * 1.7, q = at(Math.cos(a) * 0.043, -0.045 + i * 0.022, Math.sin(a) * 0.043); R.sphere(q[0], q[1], q[2], 0.009, 0.007, 0.009, [0.42, 0.44, 0.12], 0, 1, 0.9); }
  }
}
/** Tumbling end over end, for one in flight since `age` seconds. */
export function tumble(R, vx, vz, age, id) { return Array.from(R.rotate(Math.atan2(-vx, -vz), -age * 9.5 - 0.6, Math.sin(id * 1.7) * 0.35)); }

/** How far a throw has got: 0-1, or -1 when there is none. */
export const throwU = (at, t) => { const u = (t - (at ?? -9)) / THROW.total; return u >= 0 && u < 1 ? u : -1; };
export const RELEASE = THROW.release / THROW.total;
/** Position through key frames [u, x, y, z]. */
function keys(K, u) { let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], k = e01((u - a[0]) / (b[0] - a[0])); return [1, 2, 3].map(q => a[q] + (b[q] - a[q]) * k); }

// first person, x right, y up, -z ahead: the left hand leaves the gun, comes up with the thing from below, is drawn back beside the head, whips over and follows through
const VIEW = [[0, -0.06, -0.30, -0.46], [0.13, -0.24, -0.42, -0.46], [0.27, -0.235, -0.15, -0.60], [0.39, -0.25, -0.035, -0.55], [RELEASE, -0.11, 0.03, -0.72], [0.60, 0.02, -0.13, -0.70], [0.74, 0.04, -0.38, -0.54], [0.86, -0.05, -0.44, -0.44], [1, -0.05, -0.30, -0.46]];
const VELB = [[0, -0.20, -0.48, -0.16], [0.13, -0.32, -0.62, -0.18], [0.27, -0.36, -0.44, -0.34], [0.39, -0.40, -0.30, -0.36], [RELEASE, -0.29, -0.20, -0.44], [0.60, -0.16, -0.36, -0.42], [0.74, -0.14, -0.58, -0.24], [1, -0.20, -0.48, -0.16]];
/** The left arm in first person: { hand, dir, item }: where the wrist is, which way the forearm runs, whether it is still holding the thing. */
export function viewThrow(u) { const h = keys(VIEW, u), e = keys(VELB, u), d = h.map((v, i) => v - e[i]), l = Math.hypot(...d) || 1; return { hand: h, elbow: e, dir: d.map(v => v / l), item: u > 0.12 && u < RELEASE }; }
// a whole body, in metres from the feet: x right, y up, -z ahead
const BODY = [[0, -0.12, 1.18, -0.42], [0.15, -0.34, 1.00, -0.10], [0.39, -0.42, 1.72, 0.24], [RELEASE, -0.26, 1.86, -0.38], [0.62, 0.02, 1.32, -0.56], [0.76, 0.04, 1.10, -0.40], [1, -0.12, 1.18, -0.42]];
export const bodyThrow = (u) => ({ hand: keys(BODY, u), item: u > 0.12 && u < RELEASE, turn: u < 0.39 ? e01(u / 0.39) : 1 - 1.9 * e01((u - 0.39) / 0.2) + 0.9 * e01((u - 0.62) / 0.38) });

/** The hand and what it holds. */
export function drawThrowHand(R, kind, skin, glove, hand, dir, item, t, o = {}) {
  const h = drawLooseHand(R, -1, skin, glove, hand, dir, o.lod || 0); if (!item || !kind) return;
  const y = kind === 'pipe' ? 0 : 0.03, M = h.M, p = h.pos.map((v, i) => v + M[3 + i] * y); drawThrowable(R, kind, p, M, t, true, o.scale || 1);
}
