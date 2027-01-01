// How each special strikes: its own way of hitting you, in four pictures (the blow landing, carried through, let go, ready again). The blow lands on the first one, because that is when the server says it hurt.
// Same picture format as client/jumps.js without the feet: pit = lean (- is forwards), tw = twist, ro = tilt, hd = head (+ looks up), go = how far the body is thrown at you (metres),
// L, R = hands from the shoulder [ahead, up, outwards] in arm lengths. Odd blows are mirrored, so two in a row never look the same.
const P = (pit, tw, ro, hd, go, L, R) => ({ pit, tw, ro, hd, go, L, R });
export const ATTACK = {
  // two crossing cuts from a crouch, fast
  lurker:   { t: 0.42, two: true, q: [P(-.85, .50, .15, .2, .30, [.70, .30, -.10], [.35, -.55, .45]), P(-1.05, -.55, -.15, .2, .36, [.30, -.70, .40], [.78, .28, -.15]), P(-1.10, -.20, 0, .2, .20, [.35, -.75, .30], [.40, -.60, .10]), P(-1.0, 0, 0, .2, 0, [.42, -.70, .18], [.42, -.70, .18])] },
  // one arm comes round like a rope with a stone in it, the neck goes with it
  tether:   { t: 0.72, two: true, q: [P(-.62, -.70, .22, .25, .34, [-.45, -.30, .55], [.98, .05, -.25]), P(-.75, -1.05, .30, .1, .30, [-.60, -.15, .60], [.70, -.35, -.62]), P(-.45, -.45, .12, 0, .10, [-.20, -.55, .40], [.35, -.70, -.20]), P(-.30, 0, 0, 0, 0, [.10, -.80, .15], [.10, -.80, .15])] },
  // no claws to speak of: he swings the belly into you, arms thrown back out of the way
  bloater:  { t: 0.80, two: false, q: [P(.34, 0, 0, .35, .55, [-.60, -.25, .70], [-.60, -.25, .70]), P(.42, .06, .06, .45, .48, [-.70, .05, .70], [-.66, .10, .74]), P(-.25, -.05, -.05, 0, .12, [.10, -.50, .60], [.15, -.45, .60]), P(-.15, 0, 0, 0, 0, [.20, -.65, .45], [.20, -.65, .45])] },
  // takes hold of you with both hands and bites
  spitter:  { t: 0.60, two: false, q: [P(-.95, .10, .10, -.25, .42, [.72, -.12, -.05], [.72, -.18, -.05]), P(-1.05, -.18, -.16, -.45, .46, [.50, -.25, .02], [.48, -.30, .02]), P(-.55, .12, .10, .35, .10, [.42, -.35, .18], [.42, -.40, .18]), P(-.45, 0, 0, .1, 0, [.35, -.55, .20], [.35, -.55, .20])] },
  // the big arm, from the hip, up through you
  rammer:   { t: 0.70, two: false, q: [P(-.55, -.75, .18, .3, .40, [-.25, -.60, .30], [.78, .05, -.20]), P(-.20, -1.05, .28, .5, .34, [-.35, -.50, .35], [.45, .72, -.35]), P(-.45, -.40, .10, .2, .10, [-.10, -.60, .30], [.40, -.10, .25]), P(-.60, .15, 0, .2, 0, [.05, -.65, .25], [.15, -.70, .30])] },
  // drags itself up your leg and gnaws
  crawler:  { t: 0.62, two: false, q: [P(-1.05, .15, .15, .75, .40, [.88, .22, .05], [.80, .05, .10]), P(-1.20, -.22, -.22, .45, .46, [.62, .05, .02], [.66, -.05, .02]), P(-1.15, .22, .22, .85, .40, [.60, -.05, .05], [.62, .05, .05]), P(-1.38, 0, 0, .5, 0, [.70, -.30, .20], [.70, -.30, .20])] },
  // opens both shields and claps them shut on you
  vanguard: { t: 0.85, two: false, q: [P(-.55, 0, 0, .1, .42, [.86, .05, -.22], [.86, .05, -.22]), P(-.62, 0, 0, 0, .36, [.90, -.05, -.20], [.90, -.05, -.20]), P(-.15, 0, 0, .1, 0, [.42, .15, .75], [.42, .15, .75]), P(-.25, 0, 0, 0, 0, [.60, .12, .02], [.60, .12, .02])] },
  // nails, both hands, over and over (shaken on top of this in strike())
  weeper:   { t: 0.75, two: false, rake: 1, q: [P(-.55, .20, .05, .1, .30, [.80, .35, .02], [.70, -.25, .05]), P(-.70, -.25, -.05, 0, .34, [.72, -.25, .02], [.82, .35, .05]), P(-.60, .20, .05, .1, .24, [.80, .30, .05], [.70, -.20, .05]), P(-.40, 0, 0, .1, 0, [.70, .0, .12], [.70, .0, .12])] },
};
/** The plain blow every one of them falls back on while its special attack is not ready: claws, swung. Each swings them its own way; every third blow is the one above. The Lurker, the Tether and the Weeper have none here: theirs already are swipes. */
export const SWIPE = {
  // a fat open hand, slow, his weight behind it
  bloater:  { t: 0.72, two: true, q: [P(-.28, -.55, .12, .15, .30, [-.20, -.55, .55], [.90, .10, -.10]), P(-.36, -.95, .18, .10, .32, [-.30, -.40, .60], [.62, -.42, -.55]), P(-.15, -.35, .06, .05, .08, [.05, -.55, .55], [.35, -.65, -.10]), P(-.10, 0, 0, 0, 0, [.20, -.65, .45], [.20, -.65, .45])] },
  // thin arms, fast, nails first
  spitter:  { t: 0.48, two: true, q: [P(-.60, -.50, .14, .2, .30, [.10, -.50, .35], [.95, .22, -.05]), P(-.72, -.90, .20, .1, .30, [-.10, -.40, .45], [.60, -.55, -.50]), P(-.55, -.30, .06, .2, .08, [.30, -.50, .25], [.40, -.60, -.05]), P(-.45, 0, 0, .1, 0, [.35, -.55, .20], [.35, -.55, .20])] },
  // the big arm round the side, like a door coming off
  rammer:   { t: 0.66, two: false, q: [P(-.55, -.45, .15, .25, .40, [-.15, -.60, .35], [.92, .12, .05]), P(-.62, -1.10, .26, .15, .36, [-.40, -.50, .45], [.55, -.18, -.72]), P(-.50, -.50, .12, .2, .10, [-.15, -.60, .30], [.30, -.50, -.25]), P(-.60, .15, 0, .2, 0, [.05, -.65, .25], [.15, -.70, .30])] },
  // up on one palm, the other rakes at your shins
  crawler:  { t: 0.50, two: true, q: [P(-1.10, -.30, .18, .70, .30, [.55, -.45, .30], [.95, .12, .18]), P(-1.18, -.60, .26, .60, .32, [.55, -.45, .32], [.72, -.15, -.50]), P(-1.22, -.20, .08, .65, .12, [.65, -.35, .22], [.60, -.30, -.05]), P(-1.38, 0, 0, .5, 0, [.70, -.30, .20], [.70, -.30, .20])] },
  // one shield comes round edge first, the other stays up
  vanguard: { t: 0.78, two: true, q: [P(-.35, -.55, .10, .1, .30, [.50, .15, .10], [.92, .10, .05]), P(-.42, -1.00, .14, .05, .28, [.42, .15, .20], [.62, -.05, -.62]), P(-.30, -.35, .05, .1, .05, [.55, .13, .06], [.50, .05, -.20]), P(-.25, 0, 0, 0, 0, [.60, .12, .02], [.60, .12, .02])] },
};
/** Is blow number n its own kind of blow (ATTACK), or a plain swipe? The one thrown by the special attack itself always is. */
export const own = (k, n) => n % 3 === 0 || ['lurker', 'tether', 'weeper'].includes(k);
const mix = (a, b, k) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k;
/** The blow of kind k, `age` seconds after it landed: a picture with w = how much of it there is (1 while it lasts, easing in and out), or null. n: which blow this is, t: the clock, plain: a swipe rather than its own kind of blow. */
export function strike(k, age, n, t, plain = false) {
  const A = plain && SWIPE[k] || ATTACK[k]; if (!A || age < 0 || age > A.t) return null; const x = Math.min(2.9999, age / A.t * 3), i = Math.floor(x), u = x - i, s = u * u * (3 - 2 * u), o = {}; for (const m in A.q[i]) o[m] = mix(A.q[i][m], A.q[i + 1][m], s);
  if (A.rake) { const r = Math.sin(t * 34); o.L = [o.L[0], o.L[1] + r * 0.30, o.L[2]]; o.R = [o.R[0], o.R[1] - r * 0.30, o.R[2]]; o.tw += r * 0.16; }
  if (A.two && n & 1) { [o.L, o.R] = [o.R, o.L]; o.tw = -o.tw; o.ro = -o.ro; }
  o.w = Math.min(1, age / 0.05) * Math.min(1, (A.t - age) / 0.14); return o;
}
