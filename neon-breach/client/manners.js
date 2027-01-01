// How each of the special infected carries itself: a run of its own, and the big gestures of its special attack. The blows are in client/attacks.js, the jumps in client/jumps.js.
// Everything here is a picture { pit: lean (- forwards), tw: twist, ro: tilt, hd: head (+ up), hip: height of the hips (1 standing), go, L, R: hands from the shoulder [ahead, up, outwards] in arm lengths, w: how much of it }.
const S = Math.sin, C = Math.cos, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, mix = (a, b, k) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k;
/** Feet: reach of the stride, how high the heel comes up, metres the feet are apart (added). client/models.js multiplies its own run by these. */
export const TREAD = { lurker: { stride: 1.0, lift: 0.8, apart: 0.05 }, tether: { stride: 1.12, lift: 0.62, apart: 0 }, bloater: { stride: 0.62, lift: 0.34, apart: 0.02 }, spitter: { stride: 0.80, lift: 0.60, apart: -0.02 }, rammer: { stride: 1.05, lift: 0.85, apart: 0.02, limp: 0.35 }, weeper: { stride: 1.05, lift: 0.9, apart: 0 } };
/** The run. ph: the phase of the stride (left foot), a: 0 standing, 1 flat out. */
const RUN = {
  // low and springy, hands ready to go down, head never leaves you
  lurker: (ph, t) => { const a = C(ph + .3), b = C(ph + Math.PI + .3); return { pit: -.92 + S(ph * 2) * .05, tw: S(ph) * .22, ro: S(ph) * .08, hd: .02, hip: .70 + S(ph * 2) * .025, L: [.42 + a * .42, -.58 + Math.max(0, a) * .18, .20], R: [.42 + b * .42, -.58 + Math.max(0, b) * .18, .20] }; },
  // tall, loose, everything a beat late: the arms hang and swing like ropes, the head lolls
  tether: (ph, t) => { const a = S(ph - .7), b = S(ph + Math.PI - .7); return { pit: -.20 + S(ph * 2 - .6) * .06, tw: S(ph - .5) * .20, ro: S(ph - .9) * .15, hd: -.02 + S(ph * 2 - 1.4) * .10, hip: .975 - C(ph * 2) * .02, L: [a * .50 - .05, -.90 + Math.abs(a) * .08, .14], R: [b * .50 - .05, -.90 + Math.abs(b) * .08, .14] }; },
  // he waddles: thrown from one foot to the other, belly first, arms held out to keep his balance
  bloater: (ph, t) => { const a = S(ph); return { pit: .10 + S(ph * 2) * .05, tw: a * .30, ro: a * .24, hd: .02, hip: .955 - Math.abs(C(ph)) * .035, L: [-.05 + a * .25, -.58 + a * .12, .74], R: [-.05 - a * .25, -.58 - a * .12, .74] }; },
  // neck out in front, elbows up, wrists hanging; quick short steps with a swing of the hips
  spitter: (ph, t) => { const a = S(ph * 2 + .5) * .05; return { pit: -.58 + S(ph * 2) * .04, tw: S(ph) * .34, ro: -S(ph) * .10, hd: .16 + S(ph * 2 - .8) * .07, hip: .90, L: [.46 + S(ph + .4) * .10, -.52 + a, .30], R: [.46 - S(ph + .4) * .10, -.52 - a, .30] }; },
  // one arm weighs as much as the rest of him: it swings and he goes after it; the other is tucked up and useless
  rammer: (ph, t) => { const a = S(ph - .4); return { pit: -.56 + S(ph * 2) * .06, tw: .22 + a * .34, ro: .20 + S(ph) * .10, hd: .10, hip: .90 - Math.max(0, S(ph + .6)) * .07, L: [.18 + a * .10, -.34 + a * .05, .30], R: [.16 - a * .62, -.80 + Math.max(0, -a) * .28, .30] }; },
  // both hands out for your face
  weeper: (ph, t) => { const q = S(t * 23) * .05; return { pit: -.44 + S(ph * 2) * .05, tw: S(ph) * .16, ro: S(ph) * .05, hd: .06 + S(t * 9) * .05, hip: .93, L: [.84 + S(ph) * .08, .10 + q + S(ph * 2) * .05, .12], R: [.84 - S(ph) * .08, .14 - q - S(ph * 2) * .05, .12] }; },
};
/** Standing about: something small every few seconds. n: a number of its own. */
const IDLE = {
  tether: (t, n) => { const u = (t * .17 + n) % 1, k = u < .22 ? Math.max(0, S(u / .22 * Math.PI * 3)) * (1 - u) : 0; return { pit: -.16 - k * .42 + S(t * .9) * .03, tw: S(t * .5) * .05, ro: S(t * .7) * .05, hd: -.05 - k * .30, hip: .97, L: [.06 + k * .40, -.90 + k * .45, .10 - k * .15], R: [.02, -.92, .12] }; },                 // a cough that doubles him up, one fist to the mouth
  bloater: (t, n) => { const u = (t * .15 + n) % 1, k = u > .8 ? S((u - .8) / .2 * Math.PI) : 0, r = S(t * 1.6) * .1; return { pit: .12 - k * .20, tw: 0, ro: S(t * 1.1) * .07, hd: .04 + k * .35, hip: .96 + S(t * 1.9) * .008, L: [.50, -.52 + r, -.02], R: [.48, -.56 - r, -.02] }; },                                       // both hands on the belly; now and then it comes up
  spitter: (t, n) => ({ pit: -.44 + S(t * 1.2) * .04, tw: S(t * .8) * .12, ro: S(t * 1.2) * .08, hd: .14 + S(t * 2.1) * .08, hip: .93, L: [.44, -.55 + S(t * 1.5) * .04, .22], R: [.44, -.52 - S(t * 1.5) * .04, .22] }),
  rammer: (t, n) => { const b = S(t * 2.4); return { pit: -.36 + b * .05, tw: .28, ro: .20 + b * .02, hd: .14, hip: .93 + b * .008, L: [.12, -.42, .28], R: [.24, -.84 + b * .03, .26] }; },
  lurker: (t, n) => ({ pit: -1.02 + S(t * 2.2) * .03, tw: S(t * .7) * .10, ro: 0, hd: .05 + S(t * 1.3) * .05, hip: .56 + S(t * 2.2) * .008, L: [.46, -.76, .16], R: [.42, -.78, .16] }),
};
/** A gesture that goes through pictures at given moments. */
const play = (age, keys) => { if (age < keys[0][0] || age > keys[keys.length - 1][0]) return null; let i = 0; while (i < keys.length - 2 && age > keys[i + 1][0]) i++; const [a, p] = keys[i], [b, q] = keys[i + 1], k = ease((age - a) / (b - a)), o = {}; for (const m in p) o[m] = mix(p[m], q[m], k); return o; };
const G = (pit, tw, ro, hd, hip, L, R, w = 1) => ({ pit, tw, ro, hd, hip, L, R, w });
export const ACT = {
  // swallowed back, then the whole belly goes into it: bent double, arms thrown behind him, shaking until it is empty
  vomit: (age, t) => { const o = play(age, [[0, G(.10, 0, 0, .2, .96, [.3, -.6, .5], [.3, -.6, .5], .6)], [.10, G(.36, 0, 0, .55, .98, [-.20, -.55, .65], [-.20, -.55, .65])], [.26, G(-.66, 0, 0, .28, .86, [-.55, -.30, .60], [-.55, -.30, .60])], [1.35, G(-.60, 0, 0, .24, .87, [-.48, -.36, .60], [-.48, -.36, .60])], [1.85, G(-.20, 0, 0, -.2, .94, [.40, -.60, .05], [.40, -.60, .05], 0)]]); if (o && age > .2 && age < 1.4) { o.pit += S(age * 31) * .035; o.hd += S(age * 27) * .06; } return o; },
  // the neck is drawn back like a bow and let go
  spit: (age) => play(age, [[0, G(.02, .16, 0, .62, .97, [-.10, -.40, .62], [-.10, -.40, .62], .7)], [.07, G(.20, .20, 0, .75, .98, [-.30, -.20, .70], [-.30, -.20, .70])], [.17, G(-.92, -.10, 0, .30, .82, [-.50, -.40, .50], [-.50, -.40, .50])], [.38, G(-.80, -.06, 0, .12, .84, [-.35, -.55, .45], [-.35, -.55, .45])], [.85, G(-.55, 0, 0, .15, .90, [.44, -.55, .25], [.44, -.55, .25], 0)]]),
  // thrown forward from the jaw, then leaning back against the weight on the other end of it
  tongue: (age, t) => { const o = play(Math.min(age, .8), [[0, G(.22, .10, 0, .50, .97, [-.25, -.35, .55], [-.25, -.35, .55])], [.10, G(-.52, 0, 0, .34, .92, [-.50, -.45, .45], [-.50, -.45, .45])], [.42, G(-.30, 0, 0, .30, .93, [-.25, -.60, .50], [-.25, -.60, .50])], [.81, G(.20, .05, 0, .12, .90, [.50, .18, -.06], [.66, .02, -.06])]]); if (o && age > .7) { const h = S(t * 4.2); o.pit += h * .05; o.L = [.50 + h * .14, .16, -.06]; o.R = [.62 - h * .14, .04, -.06]; o.hd += S(t * 9) * .04; } return o; },       // hand over hand
  // the shoulder goes back, the fist to the ground...
  brace: (age, t) => G(-.52, .80, .26, .12, .80 + S(t * 24) * .006, [.55, -.20, .15], [-.35, -.70, .40]),
  // ...and then the arm is out in front of him and nothing stops it
  charge: (ph) => G(-.72 + S(ph * 2) * .05, -.62 + S(ph) * .06, .16, .28, .88, [-.45 + S(ph) * .15, -.50, .45], [.94, -.02, -.02]),
  carry: (ph) => G(-.58 + S(ph * 2) * .05, -.40 + S(ph) * .06, .14, .22, .90, [-.45 + S(ph) * .15, -.50, .45], [.72, -.06, -.10]),
};
/**
 * What this one is doing with itself, or null for the plain run. e.did: { vomit | spit | tongue: seconds since } (client/outbreak.js), amp: 0 standing to 1 running, ph: phase of the stride.
 */
export function manner(e, t, ph, amp, n) {
  const k = e.k, st = e.st, did = e.did; if (st === 12 && k === 'rammer') return ACT.brace(0, t); if (st === 11 && k === 'rammer') return (e.pin ? ACT.carry : ACT.charge)(ph);
  if (st === 5) return k === 'tether' && !e.near ? ACT.tongue(did && did.k === 'tongue' ? did.age : 9, t) : null;
  if (did && st < 3 && ACT[did.k]) { const o = ACT[did.k](did.age, t); if (o && o.w > 0.01) return o; }
  if (![0, 1, 2, 7, 9].includes(st)) return null; const run = RUN[k], idle = IDLE[k]; if (!run) return null; const go = ease((amp - .18) / .35), a = run(ph, t); if (go >= .999 || !idle) { a.w = idle ? 1 : go; return a; } const b = idle(t, n), o = {}; for (const m in a) o[m] = mix(b[m], a[m], go); o.w = 1; return o;
}
