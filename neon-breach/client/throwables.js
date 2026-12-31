// The three things a survivor can throw, and the arm that throws them. Drawn from any angle: in the hand, tumbling through the air.
import { drawLooseHand } from './hands.js';
import { drawThrowModel } from './gunmodels.js';
import { THROW } from '/shared/outbreak.js';

const e01 = (v) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
/** kind at p; M = its axes as columns (y runs up the bottle, along the pipe). flame: '' none, 'vm' in first person, 'world' anywhere else. */
export function drawThrowable(R, kind, p, M, t, flame = '', low = false) {
  drawThrowModel(R, kind, p, [M[0], M[1], M[2], -M[6], -M[7], -M[8], M[3], M[4], M[5]], { low });                                      // the model stands along z
  const at = (a, b, c) => [p[0] + M[0] * a + M[3] * b + M[6] * c, p[1] + M[1] * a + M[4] * b + M[7] * c, p[2] + M[2] * a + M[5] * b + M[8] * c];
  if (kind === 'pipe') { const l = at(-0.0262, 0.0165, 0), on = Math.sin(t * 14) > 0; R.sphere(l[0], l[1], l[2], 0.0032, 0.0032, 0.0032, on ? [1, 0.12, 0.06] : [0.3, 0.02, 0.01], on ? 1 : 0); }
  if (kind === 'molotov' && flame) {
    const q = at(0.002, 0.160, 0), F = []; for (let i = 0; i < 4; i++) { const s = 0.17 + i * 0.23, k = 0.85 + 0.15 * Math.sin(t * (11 + i * 4) + i * 2); F.push([q[0] + (i ? Math.cos(i * 2.1) * 0.008 : 0), q[1] - 0.022, q[2] + (i ? Math.sin(i * 2.1) * 0.008 : 0), (i ? 0.055 : 0.085), (i ? 0.085 : 0.15) * k, s, i ? 0.8 : 1]); }
    if (flame === 'vm') R.vmFlame(F); else for (const f of F) R.flame(...f);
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
  const y = kind === 'pipe' ? 0 : kind === 'bile' ? 0.012 : 0.03, U = [h.M[3], h.M[4], h.M[5]], p = h.pos.map((v, i) => v + U[i] * y);
  let M = h.M; if (!o.world) { const k = U[2], z = [-U[0] * k, -U[1] * k, 1 - U[2] * k], l = Math.hypot(...z) || 1; z.forEach((v, i) => { z[i] = v / l; }); M = [U[1] * z[2] - U[2] * z[1], U[2] * z[0] - U[0] * z[2], U[0] * z[1] - U[1] * z[0], ...U, ...z]; }      // in first person the printed side is turned towards you
  drawThrowable(R, kind, p, M, t, o.world ? 'world' : 'vm', !!o.lod);
}
