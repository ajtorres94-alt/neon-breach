// What a survivor's body does while something has hold of them. Four pictures, all moving: on your back under the Lurker and under the Rammer's fists, carried off by the Rammer,
// and on the end of the Tether's tongue (dragged on your heels, then held up by the throat). pinPose() is plain numbers (test/pinned.js checks them); client/avatar.js drawPinned() draws them.
import { RIP, RAKE, fists } from './rip.js';
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
/** Where each of them has its teeth in you, last frame: id -> { at(x, y, z): body space (from the hips: right, up, back) -> world, neck, head, w: half the width of the shoulders }. client/tongue.js winds round it. */
export const HELD = new Map();
/** Seconds since the last blow landed on you: the Lurker's claws and the Rammer's fists keep time by the clock (client/models.js), so the body can answer each one. */
export const sinceBlow = (how, t) => how === 'rip' ? ((t * RIP * 2 - 0.9) % 1 + 1) % 1 / (RIP * 2) : how === 'choke' ? ((t * RAKE * 2 - 0.9) % 1 + 1) % 1 / (RAKE * 2) : how === 'pummel' ? (t % 2 + 2) % 2 : 9;
/**
 * how: 'rip' (Lurker), 'carry' and 'pummel' (Rammer), 'drag' and 'choke' (Tether). u: seconds since it began, t: the clock, n: a number of your own, so that two victims never move together.
 * hip: height of the hips, off: how far they are pushed along the way you lie; pit: lean (+ on your back); hands and feet in body space from the hips: [right, up the body, behind you]; feet may be given on the floor: [right, height, behind you] with floor: true.
 */
export function pinPose(how, t, u, n = 0, since = null) {
  const s = (f, o = 0) => Math.sin(t * f + n * 1.7 + o), k = ease(u / 0.26), blow = since ?? sinceBlow(how, t), jolt = Math.min(1, blow / 0.05) * Math.exp(-Math.max(0, blow - 0.05) * 9) * k, o = { pit: 0, roll: 0, twist: 0, hip: 0.93, off: 0, head: 0, side: 0, lie: false, floor: false, hands: [], feet: [], knee: [0, 0.3, -1] };
  if (how === 'rip' || how === 'pummel') {
    // on your back: heels scrabbling for a hold, hips bucking, one arm over the face and the other shoving at what is on top of you; they change over
    const buck = Math.max(0, s(5.3)) * 0.09, swap = ease(0.5 + s(2.1) * 2.2), guard = how === 'pummel';
    o.lie = true; o.pit = mix(0.15, Math.PI / 2 - 0.10 - buck * 0.8, k) - jolt * 0.16; o.hip = mix(0.86, 0.155 + buck, ease(u / 0.34)); o.off = mix(0, guard ? -0.05 : 0.16, k); o.roll = s(4.1) * 0.13 + jolt * 0.10 * (Math.floor(t * RIP * 2 - 0.9) & 1 ? 1 : -1); o.twist = s(6.7, 1) * 0.20;
    o.head = o.pit - 0.42 - jolt * 0.35 + s(7.9) * 0.10; o.side = s(5.9, 2) * 0.42;
    const face = (x) => [x * 0.05 + s(11, x) * 0.02, 0.63 + s(9, x) * 0.03, -0.24 - jolt * 0.03], push = (x) => [x * (0.17 + s(6.1, x) * 0.07), 0.44 + s(7.3, x) * 0.08, -0.60 + jolt * 0.20 + s(10, x) * 0.05];
    if (guard) {                                                                                                                                                       // it has you by the chest: up at arm's length, legs kicking, and down again with everything it has
      const q = (fists(blow) + 1) / 2, up = ease(q), lash = (x, f) => s(f, x) * 0.16 * up; o.hip = mix(o.hip, 0.94, up * k); o.pit = mix(o.pit, 0.86, up * k); o.off = mix(o.off, 0.04, up); o.roll *= 1 - 0.5 * up; o.head = mix(o.pit - 0.35, o.pit + 0.30, up) - jolt * 0.5;
      o.hands = [[mix(-0.20, -0.46, up) + lash(1, 9), mix(0.60, 0.56, up) + lash(2, 11), mix(-0.30, -0.12, up) + jolt * 0.1], [0.07, 0.42, -0.30]]; o.feet = [0, 1].map(i => { const w = Math.sin(t * 9 + i * 2.7 + n); return [(i ? 1 : -1) * 0.14, mix(i ? -0.62 : -0.80, -0.80 + Math.max(0, w) * 0.16, up), mix(-0.04, w * 0.20 - 0.05, up)]; }); o.knee = [0, 1, -0.4]; return o;
    }
    if (guard) o.hands = [-1, 1].map(x => [x * (0.06 + 0.10 * (1 - jolt)) + s(8, x) * 0.02, 0.62 + jolt * 0.05, -0.34 + jolt * 0.10]);                                                          // both arms up in front of the face, driven down by every fist
    else { const a = face(-1), b = push(-1), c = push(1), d = face(1); o.hands = [a.map((v, i) => mix(v, b[i], swap)), c.map((v, i) => mix(v, d[i], swap))]; }
    o.feet = [0, 1].map(i => { const q = (t * (1.55 + i * 0.22) + n * 0.37 + i * 0.5) % 1, out = q < 0.35 ? ease(q / 0.35) : 1 - ease((q - 0.35) / 0.65); return [(i ? 1 : -1) * (0.15 + 0.05 * (1 - out)), -0.46 - out * 0.38, -0.02 - Math.sin(q * Math.PI) * 0.10]; }); o.knee = [0, 1, -0.4];
  } else if (how === 'carry') {
    // folded over its arm, feet off the ground, legs thrown about by the run, fists on its back
    o.pit = mix(0, -0.62 + Math.sin(t * 20) * 0.06, k); o.hip = mix(0.93, 0.98 + Math.abs(Math.sin(t * 10)) * 0.06, k); o.off = mix(0, 0.10, k); o.roll = Math.sin(t * 10) * 0.10; o.twist = s(7) * 0.22; o.head = -0.25 + Math.sin(t * 20 + 1) * 0.16; o.side = s(6) * 0.25;
    o.hands = [-1, 1].map(x => { const b = Math.sin(t * 13 + (x > 0 ? Math.PI : 0)); return [x * 0.22, 0.42 + b * 0.24, -0.50 + Math.abs(b) * 0.10]; });
    o.feet = [0, 1].map(i => { const q = t * 11 + i * 2.6; return [(i ? 1 : -1) * 0.12 + Math.sin(q * 0.7) * 0.05, -0.68 + Math.max(0, Math.sin(q)) * 0.16, 0.16 + Math.cos(q) * 0.26]; }); o.knee = [0, 0.1, -1];
  } else if (how === 'drag') {
    // pulled over backwards: the heels dig in, slip, and dig in again; one hand at the throat, the other out for somebody to take
    const grab = ease(0.5 + s(1.7) * 2); o.lie = true; o.pit = mix(0, 0.74 + s(5) * 0.07, k); o.hip = mix(0.93, 0.60 + Math.abs(s(4.4)) * 0.05, k); o.roll = s(4.7) * 0.14; o.twist = s(6.1, 1) * 0.24; o.head = o.pit * 0.35 - 0.10 + s(7) * 0.10; o.side = s(5.2, 2) * 0.34;
    const neck = [0.07 + s(12) * 0.02, 0.57 + s(10, 1) * 0.02, -0.17]; o.hands = [[-0.235, 0.06 + s(8) * 0.02, -0.16], neck.map((v, i) => mix(v, [0.30, 0.52 + s(6) * 0.05, -0.62][i], grab))];
    o.floor = true; o.feet = [0, 1].map(i => { const q = (t * 1.9 + n * 0.3 + i * 0.5) % 1, kick = q < 0.4 ? Math.sin(q / 0.4 * Math.PI) : 0; return [(i ? 1 : -1) * (0.13 + kick * 0.03), 0.09 + kick * 0.26, mix(-0.10, -0.50 - (q > 0.4 ? (0.5 - (q - 0.4) / 0.6) * 0.24 : 0), k)]; }); o.knee = [0, 1, -0.6];
  } else {
    // held up by the throat: on the toes and off them, legs going, both hands trying to get under the tongue
    const lift = 0.10 + s(2.3) * 0.035, twitch = Math.max(0, s(3.1)) ** 6; o.lie = true; o.pit = 0.16 + s(3.4) * 0.07; o.hip = mix(0.60, 0.93 + lift, ease(u / 0.5)); const hitBy = Math.floor(t * RAKE * 2 - 0.9) & 1 ? 1 : -1; o.pit -= jolt * 0.20; o.roll = s(2.9) * 0.10 + jolt * 0.10 * hitBy; o.twist = s(4.3) * 0.18 + jolt * 0.34 * hitBy; o.head = 0.46 + jolt * 0.22 + twitch * 0.25 + s(8.5) * 0.06; o.side = s(3.7, 1) * 0.22;
    const out = ease((s(1.1) - 0.72) * 5); o.hands = [[-0.235 + twitch * -0.06, 0.05 + s(9) * 0.025, -0.15 - twitch * 0.1], [0.08 + s(13) * 0.02, 0.57 + s(11, 1) * 0.025, -0.16].map((v, i) => mix(v, [0.34, 0.50, -0.55][i], out))];
    o.feet = [0, 1].map(i => { const q = Math.sin(t * 8.2 + i * Math.PI + n); return [(i ? 1 : -1) * 0.10, -0.86 + Math.abs(q) * 0.10, q * 0.24 - 0.04]; }); o.knee = [0, 0.1, -1];
  }
  return o;
}
