// How each special gets over something: its own jump, in five pictures (gathering, going up, over the top, coming down, landed), blended in between.
// Every picture: pit = lean (- is forwards), hip = height of the hips (share of their standing height), tw = twist, ro = tilt, hd = head (+ looks up),
// L, R = hands from the shoulder [ahead, up, outwards] in arm lengths, l, r = feet [outwards, ahead, up] from under the body.
const P = (pit, hip, tw, ro, hd, L, R, l, r) => ({ pit, hip, tw, ro, hd, L, R, l, r });
export const JUMP = {
  // a cat: springs off both feet, stretched flat through the air, hands down first, feet pulled through between them, lands on all fours
  lurker: [P(-1.15, .46, 0, 0, .3, [.20, -.85, .2], [.20, -.85, .2], [.20, .05, .0], [.20, -.05, .0]), P(-1.05, .95, 0, 0, .35, [.92, .25, .05], [.92, .18, .05], [.12, -.62, .22], [.12, -.74, .16]), P(-1.42, .92, .05, 0, .5, [.55, -.80, .08], [.60, -.76, .08], [.16, -.10, .62], [.20, -.02, .56]), P(-.95, .74, 0, 0, .3, [.15, -.80, .30], [.10, -.80, .32], [.20, .50, .34], [.22, .42, .28]), P(-1.25, .40, 0, 0, .35, [.34, -.88, .14], [.30, -.88, .16], [.26, .08, 0], [.28, -.06, 0])],
  // all leg: one shin goes over like a hurdler's, the other trails flat behind it, arms thrown out for balance, neck straining ahead
  tether: [P(-.45, .88, .1, 0, 0, [-.35, -.70, .30], [.45, -.45, .2], [.10, .25, .0], [.10, -.30, .0]), P(-.62, .98, .30, .06, .1, [.70, .10, .35], [-.50, -.10, .55], [.10, .80, .62], [.14, -.55, .10]), P(-.80, .96, .36, .14, .2, [.80, -.10, .30], [-.45, .25, .75], [.08, 1.02, .72], [.52, -.30, .66]), P(-.40, .97, .05, .08, .1, [.35, .15, .70], [.10, .35, .80], [.08, .55, .18], [.46, .15, .62]), P(-.62, .74, -.2, 0, 0, [-.20, -.45, .60], [.35, -.35, .50], [.14, .32, .0], [.14, -.30, .06])],
  // too heavy to jump: he throws his belly across and rolls over it, arms rowing, legs kicking at the air
  bloater: [P(-.35, .78, 0, 0, 0, [.35, -.10, .45], [.35, -.10, .45], [.28, .05, .0], [.28, -.10, .0]), P(-1.15, .82, .05, .10, .5, [.90, .0, .30], [.75, -.25, .45], [.30, -.55, .30], [.30, -.75, .42]), P(-1.62, .74, -.10, .24, .7, [.72, -.45, .55], [.40, .15, .85], [.34, -.72, .78], [.30, -.86, .52]), P(-1.05, .74, .12, .18, .4, [.55, -.70, .40], [.50, -.20, .70], [.38, -.34, .30], [.32, -.55, .60]), P(-.80, .62, .1, -.1, .1, [.40, -.72, .50], [.20, -.50, .70], [.38, .30, .0], [.36, -.15, .0])],
  // one hand on top, both legs swung through beside it, dress and throat trailing
  spitter: [P(-.55, .84, 0, 0, 0, [.40, -.55, .15], [.35, -.60, .15], [.08, .15, .0], [.08, -.20, .0]), P(-.60, .94, -.25, -.30, .2, [.45, -.85, .10], [.20, .25, .70], [-.20, -.15, .38], [.40, -.05, .46]), P(-.55, .95, -.45, -.55, .2, [.10, -.95, .15], [-.10, .45, .80], [-.48, .30, .74], [.78, .36, .78]), P(-.30, .94, -.20, -.28, .1, [-.35, -.75, .25], [.25, .20, .75], [-.20, .52, .36], [.46, .50, .40]), P(-.70, .66, 0, 0, .1, [.20, -.60, .45], [.35, -.35, .50], [.14, .22, .0], [.14, -.14, .0])],
  // he does not slow down for it: big shoulder first, one knee driven up through it, the other leg ripped after
  rammer: [P(-.75, .82, .30, .10, .2, [-.20, -.55, .30], [.35, -.35, .15], [.14, .30, .0], [.14, -.40, .0]), P(-.85, .96, .45, .16, .3, [-.35, -.50, .40], [.55, -.20, .10], [.14, .50, .66], [.16, -.60, .18]), P(-1.02, .95, .55, .22, .4, [-.45, -.35, .50], [.60, -.30, .05], [.16, .45, .80], [.24, -.50, .62]), P(-.70, .94, .20, .05, .2, [.25, -.20, .55], [-.10, -.45, .45], [.16, .62, .20], [.22, .05, .55]), P(-.95, .70, .25, .10, .2, [-.15, -.55, .45], [.42, -.45, .20], [.20, .42, .0], [.18, -.35, .0])],
  // off the hands like a frog, dead legs whipping after, down on the palms again
  crawler: [P(-1.25, .22, 0, 0, .5, [.30, -.50, .30], [.30, -.50, .30], [.22, -.45, .0], [.22, -.55, .0]), P(-.80, .55, .1, .1, .5, [.55, .45, .20], [.70, .30, .15], [.14, -.95, .05], [.20, -1.05, .12]), P(-1.45, .52, 0, .18, .6, [.95, -.05, .12], [.90, .10, .20], [.24, -1.0, .52], [.10, -1.10, .40]), P(-1.95, .50, -.1, .08, .9, [.60, -.78, .14], [.66, -.70, .14], [.28, -.90, .74], [.16, -1.0, .60]), P(-1.45, .20, 0, 0, .5, [.52, -.45, .30], [.48, -.48, .30], [.22, -.80, .06], [.20, -.95, .10])],
  // both shields slammed down like crutches, the whole body swung through between them
  vanguard: [P(-.45, .80, 0, 0, 0, [.62, .25, .05], [.62, .25, .05], [.22, .10, .0], [.22, -.15, .0]), P(-.95, .96, 0, 0, .3, [.50, -.80, .18], [.50, -.80, .18], [.18, -.40, .14], [.18, -.46, .18]), P(-.70, .98, 0, .04, .2, [.05, -.95, .30], [.05, -.95, .30], [.20, .32, .60], [.20, .24, .54]), P(-.15, .92, 0, 0, 0, [-.50, -.72, .35], [-.50, -.72, .35], [.20, .78, .42], [.20, .70, .36]), P(-.72, .64, 0, 0, .1, [.50, -.20, .10], [.50, -.20, .10], [.30, .25, .0], [.30, -.05, .0])],
  // she hardly moves: knees drawn up, nails out, carried over as if something had lifted her
  weeper: [P(-.30, .88, 0, 0, .1, [.50, -.30, .15], [.50, -.30, .15], [.06, .05, .0], [.06, -.12, .0]), P(-.12, .99, 0, 0, .1, [.85, .20, .10], [.80, .10, .10], [.07, -.18, .24], [.07, -.30, .18]), P(-.30, .98, .04, 0, .1, [.92, .05, .04], [.90, .12, .04], [.08, -.06, .46], [.08, -.18, .40]), P(-.45, .96, 0, 0, .1, [.90, -.15, .08], [.90, -.05, .08], [.08, .14, .22], [.08, .0, .18]), P(-.60, .76, 0, 0, .1, [.80, -.15, .15], [.85, -.05, .15], [.08, .22, .0], [.08, -.18, .0])],
};
const mix = (a, b, k) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k;
/** The body of kind k at point q (0 leaving the ground, 1 landed) of its jump. */
export function jumpPose(k, q) {
  const J = JUMP[k] || JUMP.lurker, x = Math.max(0, Math.min(0.9999, q)) * 4, i = Math.floor(x), u = x - i, s = u * u * (3 - 2 * u), o = {}; for (const n in J[i]) o[n] = mix(J[i][n], J[i + 1][n], s); return o;
}
/** Keeps e.hop (0-1, how far through its jump it is) from the way it rises and falls. `on`: the server says it is going over something; without it a fast rise is taken for a jump. */
export function trackHop(e, y, t, dt, on = null) {
  const vy = (y - (e.hy ?? y)) / Math.max(dt, 1e-3); e.hy = y; e.hv = (e.hv || 0) + (vy - (e.hv || 0)) * Math.min(1, dt * 22);
  const start = on == null ? e.hv > 3.4 : on; if (!e.hopping) { if (!start || t < (e.hopWait || 0)) return; e.hopping = true; e.hop = 0; e.hopTop = 2; e.hopAt = t; }
  e.hopTop = Math.max(e.hopTop, e.hv); const q = 0.5 - e.hv / (2 * e.hopTop); e.hop = Math.min(1, Math.max(e.hop, t - e.hopAt < 0.06 ? 0 : q));
  if (on == null ? t - e.hopAt > 0.18 && e.hop > 0.7 && Math.abs(e.hv) < 0.6 || t - e.hopAt > 2.2 : !on) { e.hopping = false; e.hop = 1; e.landAt = t; e.hopWait = t + 0.15; }
}
/** What is left of the landing: 1 as it hits the ground, gone a quarter of a second later. */
export const landing = (e, t) => { const a = t - (e.landAt ?? -9); return a < 0 || a > 0.28 ? 0 : Math.sin(Math.min(1, a / 0.07) * Math.PI / 2) * (1 - Math.max(0, a - 0.07) / 0.21); };
