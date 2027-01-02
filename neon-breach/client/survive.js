// The survivors' bodies outside of shooting: feet that go the way they move, a limp, a sprint with the gun down, down on one elbow with a pistol, on one knee over a friend, bandaging, getting up, and the hand that reloads.
const S = Math.sin, C = Math.cos, TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k, ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const seen = new Map();
/** Follows somebody from frame to frame. Returns { ph: the stride (0-1, left foot down at 0), f, s: which way they go seen from their own shoulders (ahead, right), sp: how fast, run: 0 walk - 1 run, spr: 0-1 sprinting, air: 0-1 off the ground, hurt: 0-1 limping }. */
export function track(pl, t, hurt = false) {
  let q = seen.get(pl.id); if (!q || t - q.t > 0.5 || t < q.t) { seen.set(pl.id, q = { t, x: pl.rx, y: pl.ry, z: pl.rz, vx: 0, vy: 0, vz: 0, ph: 0, air: 0, spr: 0, hurt: 0 }); if (seen.size > 40) seen.clear(); }
  const dt = t - q.t; if (dt > 0.001) {
    const k = 1 - Math.exp(-dt * 10), v = (a, b) => clamp((a - b) / dt, -14, 14); q.vx += (v(pl.rx, q.x) - q.vx) * k; q.vz += (v(pl.rz, q.z) - q.vz) * k; q.vy += (v(pl.ry, q.y) - q.vy) * k; q.x = pl.rx; q.y = pl.ry; q.z = pl.rz; q.t = t; const sp = Math.hypot(q.vx, q.vz);
    q.ph = (q.ph + sp * dt / strideOf(sp, pl.crouch) + 1) % 1; q.air += ((Math.abs(q.vy) > 2.2 && sp < 12 ? 1 : 0) - q.air) * (1 - Math.exp(-dt * 9)); q.spr += ((sp > 7.1 ? 1 : 0) - q.spr) * (1 - Math.exp(-dt * 7)); q.hurt += ((hurt ? 1 : 0) - q.hurt) * (1 - Math.exp(-dt * 3));
  }
  const sp = Math.hypot(q.vx, q.vz), l = Math.max(0.6, sp), c = C(pl.ra), n = S(pl.ra); return { ph: q.ph, f: (-q.vx * n - q.vz * c) / l, s: (q.vx * c - q.vz * n) / l, sp, run: ease((sp - 2.0) / 2.6), spr: q.spr, air: q.air, hurt: q.hurt };
}
/** Metres covered by a left and a right step. */
export const strideOf = (sp, crouch) => (crouch ? 0.95 : 1) * mix(1.15, 2.45, ease((sp - 1) / 4.5)) + Math.max(0, sp - 6) * 0.16;
/** One foot: i 0 left, 1 right. Returns { a: how far along the way they go (metres), y: off the ground, toe: pitch of the foot }. On the ground it goes back exactly as fast as the ground does. */
export function foot(st, i, crouch) {
  const moving = ease(st.sp / 0.9), u = (st.ph + i * 0.5) % 1, sf = mix(0.60, 0.36, st.run), bad = i === 1 ? st.hurt : 0, half = sf * strideOf(st.sp, crouch) * 0.5 * (1 - 0.35 * bad); let a, y, toe;
  if (u < sf) { const q = u / sf; a = half * (1 - 2 * q); y = Math.max(0, q - 0.66) * mix(0.10, 0.22, st.run); toe = q < 0.18 ? (0.18 - q) * 1.6 : -Math.max(0, q - 0.60) * mix(0.9, 1.9, st.run); }
  else { const q = (u - sf) / (1 - sf), kick = S(Math.PI * Math.pow(q, 0.74)); a = mix(-half, half, ease(q)) + S(Math.PI * q) * 0.10 * st.run * (q > 0.45 ? 1 : 0.2); y = (kick * mix(0.10, 0.36, st.run) + 0.07 * (1 - q) * st.run) * (1 - 0.65 * bad); toe = q < 0.5 ? -0.55 - kick * 0.4 * st.run : mix(-0.9, 0.25, (q - 0.5) / 0.5); }
  return { a: a * moving, y: y * moving, toe: toe * moving };
}
/** The hand that reloads, u 0-1: [which: 0 on the gun, 1 at the belt, 2 at the magazine, 3 at the bolt, how far towards the next]. */
export const reloadHand = (u) => { const K = [[0, 0], [0.10, 2], [0.22, 2], [0.38, 1], [0.48, 1], [0.64, 2], [0.72, 2], [0.82, 3], [0.90, 3], [1, 0]]; let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++; return [K[i][1], K[i + 1][1], ease((u - K[i][0]) / (K[i + 1][0] - K[i][0]))]; };
/** The bar across a rescue room, k 0-1 through being taken off. x: how far it has slid to the right of whoever draws it, y: from where it sat, v: from the door towards them (metres), tip: how it tilts, L and R: their hands. */
export const BAR = { len: 0.86, y: 1.14, v: 0.112, stand: [0.24, 0.66], hip: 0.90 };
export function barAt(k) {
  const at = (a, b) => ease((k - a) / (b - a)), pull = 0.30 * at(0.14, 0.36) + 0.33 * at(0.46, 0.68), lift = at(0.69, 0.80), fall = clamp((k - 0.84) / 0.16, 0, 1), grab = at(0, 0.13), back = at(0.37, 0.45), both = at(0.62, 0.74), go = at(0.88, 1);
  const x = pull + 0.10 * lift + 0.42 * fall, y = 0.05 * lift - (BAR.y + 0.01) * fall * fall, v = BAR.v + 0.30 * lift + 0.12 * fall, tip = S(k * 60) * 0.02 * (pull > 0.01 && lift < 0.5 ? 1 : 0) - 0.5 * fall * (1 - fall) * 2;
  const held = (o) => [x + o, BAR.y + y, v + 0.03], hang = (o) => [BAR.stand[0] + o, 0.86, BAR.stand[1] - 0.12], right = mix(held(0.31), [0.33 + 0.30, BAR.y, BAR.v + 0.03], 0).map((q, i) => mix(q, [pull + 0.31 - 0.24 * back, BAR.y + y, v + 0.03][i], 1 - lift));
  return { x, y, v, tip, L: mix(mix(hang(-0.24), mix([-0.17, BAR.y - 0.03, 0.17], held(-0.26), both), grab), hang(-0.24), go), R: mix(mix(hang(0.24), right, grab), hang(0.24), go), lean: grab * (1 - go), heave: S(Math.PI * clamp((k - 0.14) / 0.22, 0, 1)) + S(Math.PI * clamp((k - 0.46) / 0.22, 0, 1)) };
}
/**
 * The same kind of picture as client/pinned.js pinPose (hips, lean, hands and feet in body space). how: 'down' on the ground with a pistol, 'helped' a friend has hold of you (p: 0-1 how far along), 'help' on one knee over somebody, 'heal' standing bent over your own bandage.
 * aim: the right hand holds the pistol where they look; sling: the gun hangs on the back.
 */
export function carePose(how, t, u, n = 0, p = 0) {
  const s = (f, o = 0) => S(t * f + n * 1.7 + o), o = { pit: 0, roll: 0, twist: 0, hip: 0.93, off: 0, head: 0, side: 0, lie: true, floor: true, hands: [], feet: [], knee: [0, 1, -0.5], aim: false, sling: false };
  if (how === 'down' || how === 'helped') {
    const k = how === 'helped' ? ease(p) : 0, pain = Math.max(0, s(1.3)) ** 3; o.pit = mix(1.02 + s(1.9) * 0.03 + pain * 0.05, 0.50, k); o.hip = mix(0.135, 0.24, k); o.roll = 0.16 * (1 - k) + s(1.1) * 0.02; o.twist = -0.16; o.head = mix(0.10 + pain * 0.18, 0.05, k); o.side = s(0.9) * 0.10; o.aim = how === 'down';
    o.hands = [[-0.40, 0.10, 0.34], how === 'down' ? [0.2, 0.5, -0.5] : [0.16, mix(0.42, 0.52, k), -0.52 + s(3) * 0.02]];                                    // the left arm props you up; the right has the pistol, or a friend's shoulder
    o.feet = [[-0.17, 0.085, -0.80 + pain * 0.06], [0.15 + s(1.5) * 0.02, 0.085, mix(-0.46 - pain * 0.10, -0.38, k)]];
  } else if (how === 'help') {
    const w = s(5.2), w2 = s(4.1, 1); o.hip = 0.50; o.pit = -0.62 + w * 0.03; o.twist = w2 * 0.06; o.head = -0.72 + s(1.1) * 0.08; o.side = s(0.8) * 0.16; o.sling = true;
    o.hands = [[-0.16 + w * 0.05, 0.16 + w2 * 0.05, -0.56 + w * 0.04], [0.16 + w2 * 0.05, 0.18 - w * 0.05, -0.56 - w2 * 0.04]]; o.feet = [[-0.15, 0.085, -0.34], [0.14, 0.11, 0.42]]; o.knee = [0, 0.15, -1];
  } else if (how === 'bar') {                                                                       // at the doors of a rescue room, drawing the bar out of the handles; p: how far along
    const b = barAt(p), h = (q) => [q[0] - BAR.stand[0], q[1] - BAR.hip, q[2] - BAR.stand[1]]; o.hip = BAR.hip - 0.05 * b.heave; o.pit = -0.14 * b.lean - 0.06 * b.heave; o.twist = -0.10 * b.lean - 0.22 * b.heave; o.head = -0.25 * b.lean; o.side = -0.12 * b.lean; o.sling = true;
    o.hands = [h(b.L), h(b.R)]; o.feet = [[-0.19, 0.085, -0.16], [0.20, 0.085, 0.20]]; o.knee = [0, 0.1, -1];
  } else {
    const a = t * 6.3, lean = ease(u / 0.3); o.hip = mix(0.93, 0.80, lean); o.pit = -0.34 * lean + s(1.4) * 0.02; o.head = -0.60 * lean; o.side = s(0.7) * 0.10; o.sling = true;
    o.hands = [[-0.10, 0.20, -0.27], [0.06 + C(a) * 0.13, 0.20 + S(a) * 0.09, -0.27 - Math.max(0, C(a)) * 0.05]]; o.feet = [[-0.15, 0.085, -0.14], [0.15, 0.085, 0.14]]; o.knee = [0, 0.1, -1];                 // round and round with the bandage
  }
  return o;
}
