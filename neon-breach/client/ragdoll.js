// How the dead fall. A body is its own skeleton turned into weights on strings: it starts in the very pose it was killed in, with the speed it had, takes the blow where it landed,
// and falls the way that works out: a runner shot in the head goes down over its own feet, one that catches a shotgun in the chest is thrown on its back, one hit in the leg folds over it.
// For the first moments the muscles still hold on, and let go one after the other: legs, back, arms. Cosmetic only; the server has already taken the infected away.
import { kit } from './models.js';

const PEL = 0, SPI = 1, CHE = 2, NEC = 3, HEA = 4, TOP = 17, N = 18, L = { ua: 5, la: 6, ha: 7, th: 11, ca: 12, ft: 13 }, G = 12.5, H = 1 / 90;
// strings: [a, b, stiffness]; the crossed ones keep the trunk from folding flat or twisting like a rag
const LINKS = [[0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 4, 1], [4, 17, 1], [0, 11, 1], [0, 14, 1], [11, 14, 1], [1, 11, 0.8], [1, 14, 0.8], [2, 5, 1], [2, 8, 1], [5, 8, 1], [3, 5, 1], [3, 8, 1], [1, 5, 0.7], [1, 8, 0.7], [11, 5, 0.30], [14, 8, 0.30], [11, 8, 0.22], [14, 5, 0.22], [0, 2, 0.45], [0, 3, 0.12], [2, 4, 0.35], [2, 17, 0.12],
  [5, 6, 1], [6, 7, 1], [8, 9, 1], [9, 10, 1], [11, 12, 1], [12, 13, 1], [14, 15, 1], [15, 16, 1]];
// never closer than this share of their distance at rest (or metres, when negative): chins off chests, knees apart, no limb folded through itself
const APART = [[17, 2, 0.80], [4, 5, 0.75], [4, 8, 0.75], [0, 3, 0.74], [11, 13, 0.34], [14, 16, 0.34], [5, 7, 0.34], [8, 10, 0.34], [12, 15, -0.15], [13, 16, -0.13], [7, 0, -0.16], [10, 0, -0.16], [12, 2, 0.5], [15, 2, 0.5], [13, 3, 0.60], [16, 3, 0.60]];
const MASS = [3, 3, 3.5, 1.6, 1.8, 1.4, 0.8, 0.6, 1.4, 0.8, 0.6, 2.2, 1.4, 0.9, 2.2, 1.4, 0.9, 1.2], THICK = [0.11, 0.11, 0.12, 0.08, 0.09, 0.08, 0.05, 0.04, 0.08, 0.05, 0.04, 0.09, 0.065, 0.06, 0.09, 0.065, 0.06, 0.08];

export const newRag = (o) => ({ ...o, done: false, P: null });
const rnd = (a, b) => a + Math.random() * (b - a);

function begin(g, J, first) {
  const { add, app, sub, len } = kit(), p = first(), S = p.S, P = new Float64Array(N * 3), V = new Float64Array(N * 3), pos = (i) => i === TOP ? add(p.T[HEA], app(p.R[HEA], sub(J.headTop, J.head)), S) : p.T[i];
  const names = [...kit().NAMES, 'headTop'], rest = (a, b) => len(sub(J[names[a]], J[names[b]])) * S; g.S = S; g.big = Math.max(1, rest(0, 3) / 0.55); g.R0 = p.R;
  for (let i = 0; i < N; i++) { const q = pos(i); for (let k = 0; k < 3; k++) P[i * 3 + k] = q[k]; }
  g.links = LINKS.map(([a, b, k]) => [a, b, rest(a, b), k]); g.apart = APART.map(([a, b, k]) => [a, b, k < 0 ? -k * g.big : rest(a, b) * k]); g.r = THICK.map((v, i) => v * g.big * (g.k === 'bloater' && i < 3 ? 1.9 : g.k === 'brute' && i < 11 ? 1.25 : 1));
  // the way it was going, then the blow: direction, height, side, force, lift (server/outbreak.js, hitOf)
  const h = g.h ? { a: g.h[0] / 100, y: g.h[1] / 100, s: g.h[2] / 100, f: g.h[3] / 10, up: g.h[4] / 10 } : { a: rnd(0, 6.28), y: 0.6, s: 0, f: 0.3, up: 0 }, heavy = g.k === 'brute' ? 0.22 : ['rammer', 'vanguard', 'bloater'].includes(g.k) ? 0.5 : 1, dx = Math.sin(h.a), dz = Math.cos(h.a), f = Math.min(8, 0.5 + h.f * 1.15) * heavy;
  const lo = Math.min(P[13 * 3 + 1], P[16 * 3 + 1]), hi = P[TOP * 3 + 1], right = app(p.R[PEL], [1, 0, 0]), keep = 0.92 * (1 - Math.min(0.75, h.f * 0.13) * Math.max(0, -(g.v[0] * dx + g.v[2] * dz) / (Math.hypot(g.v[0], g.v[2]) || 1)));      // a heavy blow from in front stops it in its tracks
  for (let i = 0; i < N; i++) {
    const y = (P[i * 3 + 1] - lo) / Math.max(0.4, hi - lo), side = (P[i * 3] - P[0]) * right[0] + (P[i * 3 + 2] - P[2]) * right[2], near = Math.exp(-(((y - h.y) / 0.20) ** 2)) * (1 + 1.1 * h.s * Math.max(-1, Math.min(1, side / (0.22 * g.big)))), all = h.up ? 0.9 : 0.36, k = f * (all * (0.25 + 1.5 * y) + near * 1.25) * (i === 13 || i === 16 ? 0.35 : 1);
    V[i * 3] = g.v[0] * keep + dx * k + rnd(-0.12, 0.12); V[i * 3 + 1] = (h.up + (h.f > 2.4 ? 0.5 : 0)) * heavy * (0.7 + 0.5 * y) + rnd(-0.1, 0.1); V[i * 3 + 2] = g.v[2] * keep + dz * k + rnd(-0.12, 0.12);
  }
  g.P = P; g.V = V; g.pin = P.slice(); g.age = 0; g.last = g.t; g.still = 0; g.floor = g.y < -0.05 ? g.y - 2 : 0;
  // how long each part of it holds on: shot through the head, hardly at all; burning, it fights for a while
  const lights = g.hs ? rnd(0.02, 0.10) : g.fire ? rnd(0.5, 1.0) : h.up ? 0.02 : h.f > 3 ? rnd(0.05, 0.16) : rnd(0.14, 0.52); g.hold = { legs: lights * (h.y < 0.42 ? 0.25 : rnd(0.55, 0.9)), back: lights * rnd(0.9, 1.5), arms: lights * rnd(1.1, 2.0) + (g.fire ? 0.5 : 0) }; g.limp = Math.random() < 0.5 ? 12 : 15; g.twitch = Math.random() < 0.22 && !g.hs ? rnd(1.1, 2.0) : 0;
  const R = 4.5 * Math.max(1, g.big * 0.8); g.near = g.boxes.filter(b => b.x1 > g.x - R && b.x0 < g.x + R && b.z1 > g.z - R && b.z0 < g.z + R && b.y1 > g.y - 1.5 && b.y0 < g.y + 3.5);
}

function step(g, J) {
  const P = g.P, V = g.V, a = g.age, on = (h) => Math.max(0, 1 - a / Math.max(0.01, h)), legs = on(g.hold.legs), back = on(g.hold.back), arms = on(g.hold.arms), old = P.slice();
  for (let i = 0; i < N; i++) { const lift = i >= 11 && i < 17 ? 0 : legs * 0.92; V[i * 3 + 1] -= G * (1 - lift) * H; const d = 1 - 0.55 * H; for (let k = 0; k < 3; k++) { V[i * 3 + k] *= d; P[i * 3 + k] += V[i * 3 + k] * H; } }
  if (legs > 0) { const i = g.limp; P[i * 3 + 1] -= (1 - legs) * 0.9 * H; }                                                              // one knee goes before the other
  if (back > 0 || arms > 0) for (let i = 1; i < 11; i++) { const k = (i < 5 ? back : arms) * 0.10; if (k <= 0) continue; for (let q = 0; q < 3; q++) { const w = P[q] + g.pin[i * 3 + q] - g.pin[q]; P[i * 3 + q] += (w - P[i * 3 + q]) * k; } }                          // the shape it died in, still held for a moment
  if (g.fire && a < 1.6) for (const i of [7, 10, 6, 9]) { P[i * 3] += Math.sin(a * 23 + i) * 0.012; P[i * 3 + 1] += Math.sin(a * 19 + i * 2) * 0.012; }
  if (g.twitch && a > g.twitch && a < g.twitch + 0.09) { P[13 * 3 + 1] += 0.012 * g.big; P[7 * 3 + 1] += 0.010 * g.big; }
  // nobody dead sits up by himself: with nothing at its back, a trunk that has come to rest upright keels over the way it already leans
  const top = P[10] - P[1], tall = top > 0.24 * g.big; if (a > 0.35 && tall) { const f = kit().app(g.R0[PEL], [0, 0, 1]); let x = P[9] - P[0], z = P[11] - P[2], l = Math.hypot(x, z); if (l < 0.08) { x += f[0] * 0.1; z += f[2] * 0.1; l = Math.hypot(x, z) || 1; } const q = Math.min(1, (a - 0.35) * 2) * 5.5 * H; for (const i of [2, 3, 4, TOP, 5, 8]) { V[i * 3] += x / l * q; V[i * 3 + 2] += z / l * q; } }
  const push = (i, j, d, k) => { const x = P[j * 3] - P[i * 3], y = P[j * 3 + 1] - P[i * 3 + 1], z = P[j * 3 + 2] - P[i * 3 + 2], l = Math.hypot(x, y, z) || 1e-6, wi = 1 / MASS[i], wj = 1 / MASS[j], c = (l - d) / l * k / (wi + wj); P[i * 3] += x * c * wi; P[i * 3 + 1] += y * c * wi; P[i * 3 + 2] += z * c * wi; P[j * 3] -= x * c * wj; P[j * 3 + 1] -= y * c * wj; P[j * 3 + 2] -= z * c * wj; };
  const hit = new Uint8Array(N);
  for (let it = 0; it < 7; it++) {
    for (const [i, j, d, k] of g.links) push(i, j, d, k);
    for (const [i, j, d] of g.apart) if (Math.hypot(P[j * 3] - P[i * 3], P[j * 3 + 1] - P[i * 3 + 1], P[j * 3 + 2] - P[i * 3 + 2]) < d) push(i, j, d, 0.7);
    // knees only bend one way, elbows only the other
    const rx = P[14 * 3] - P[11 * 3], ry = P[14 * 3 + 1] - P[11 * 3 + 1], rz = P[14 * 3 + 2] - P[11 * 3 + 2], ux = P[3] - P[0], uy = P[4] - P[1], uz = P[5] - P[2], fx = uy * rz - uz * ry, fy = uz * rx - ux * rz, fz = ux * ry - uy * rx, fl = Math.hypot(fx, fy, fz) || 1;       // up x right = the way it faces
    for (const [p, m, e, s] of [[11, 12, 13, 1], [14, 15, 16, 1], [5, 6, 7, -1], [8, 9, 10, -1]]) {
      const q = ((P[m * 3] - (P[p * 3] + P[e * 3]) / 2) * fx + (P[m * 3 + 1] - (P[p * 3 + 1] + P[e * 3 + 1]) / 2) * fy + (P[m * 3 + 2] - (P[p * 3 + 2] + P[e * 3 + 2]) / 2) * fz) / fl * s, need = 0.015 * g.big; if (q >= need) continue; const c = (need - q) * (s > 0 ? 0.45 : 0.25) * s / fl;
      P[m * 3] += fx * c; P[m * 3 + 1] += fy * c; P[m * 3 + 2] += fz * c; P[p * 3] -= fx * c * 0.3; P[p * 3 + 1] -= fy * c * 0.3; P[p * 3 + 2] -= fz * c * 0.3; P[e * 3] -= fx * c * 0.5; P[e * 3 + 1] -= fy * c * 0.5; P[e * 3 + 2] -= fz * c * 0.5;
    }
    for (let i = 0; i < N; i++) {                                                                                                      // the ground, and whatever stands on it
      const r = g.r[i]; let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (y < g.floor + r) { P[i * 3 + 1] = y = g.floor + r; hit[i] = 1; }
      for (const b of g.near) {
        if (x <= b.x0 - r || x >= b.x1 + r || z <= b.z0 - r || z >= b.z1 + r || y >= b.y1 + r || y <= b.y0 - r) continue; const d = [x - (b.x0 - r), b.x1 + r - x, z - (b.z0 - r), b.z1 + r - z, b.y1 + r - y], oy = old[i * 3 + 1]; if (oy >= b.y1 + r - 0.03) d[4] = -1; let m = 0; for (let q = 1; q < 5; q++) if (d[q] < d[m]) m = q;
        if (m === 0) x = b.x0 - r; else if (m === 1) x = b.x1 + r; else if (m === 2) z = b.z0 - r; else if (m === 3) z = b.z1 + r; else { y = b.y1 + r; hit[i] = 1; } P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
      }
    }
  }
  const far = 11 * H * Math.max(1, g.big * 0.8); let e = 0; for (let i = 0; i < N; i++) { const x = P[i * 3] - old[i * 3], y = P[i * 3 + 1] - old[i * 3 + 1], z = P[i * 3 + 2] - old[i * 3 + 2], m = Math.hypot(x, y, z); if (m > far) { P[i * 3] = old[i * 3] + x / m * far; P[i * 3 + 1] = old[i * 3 + 1] + y / m * far; P[i * 3 + 2] = old[i * 3 + 2] + z / m * far; }            // no limb cracks like a whip
    for (let k = 0; k < 3; k++) V[i * 3 + k] = Math.max(-14, Math.min(14, (P[i * 3 + k] - old[i * 3 + k]) / H)); if (hit[i]) { const f = i === 13 || i === 16 ? (legs > 0 ? 0.55 : 0.80) : 0.86; V[i * 3] *= f; V[i * 3 + 2] *= f; if (V[i * 3 + 1] > 0) V[i * 3 + 1] *= 0.2; } e = Math.max(e, Math.hypot(V[i * 3], V[i * 3 + 1], V[i * 3 + 2])); }
  if (a > 0.7) { const d = Math.max(0.93, 1 - (a - 0.7) * 0.035); for (let i = 0; i < N * 3; i++) V[i] *= d; }                                                          // coming to rest
  g.age += H; g.still = e < 0.16 ? g.still + H : 0; if (g.age > 0.9 && g.still > (tall ? 0.9 : 0.22) && !(g.twitch && g.age < g.twitch + 0.3) || g.age > 4) g.done = true;
}

/** Bones for a body on its way down. first() gives the pose it died in, for the first frame. */
export function ragPose(J, g, e, t, first) {
  const K = kit(), { sub, add, app, mul, mulT, frame, len, ypr } = K; if (!g.P) begin(g, J, first);
  if (!g.done) { let n = Math.min(9, Math.floor((t - g.last) / H)); if (t - g.last > 0.4) g.last = t - n * H; g.last += n * H; while (n-- > 0 && !g.done) step(g, J); }
  const P = g.P, at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], S = g.S, R = new Array(17), T = new Array(17); for (let i = 0; i < 17; i++) T[i] = at(i);
  // a frame from "up" and "to the right", the same way at rest and now
  const base = (up, rt) => { const y = K.unit(up), z = K.unit(K.cross(rt, y)), x = K.cross(y, z); return [...x, ...y, ...z]; }, j = (n) => J[n], hipR = sub(at(14), at(11)), shR = sub(at(8), at(5)), midR = K.unit(add(K.unit(hipR), K.unit(shR), 1));
  const turn = (up, rt, up0, rt0) => mulT(base(up, rt), base(up0, rt0)), rH = sub(j('thR'), j('thL')), rS = sub(j('uaR'), j('uaL'));
  R[PEL] = turn(sub(at(1), at(0)), hipR, sub(j('spine'), j('pelvis')), rH); R[SPI] = turn(sub(at(2), at(1)), midR, sub(j('chest'), j('spine')), rS); R[CHE] = turn(sub(at(3), at(2)), shR, sub(j('neck'), j('chest')), rS); R[NEC] = turn(sub(at(4), at(3)), shR, sub(j('head'), j('neck')), rS); R[HEA] = turn(sub(at(17), at(4)), shR, sub(j('headTop'), j('head')), rS);
  const front = app(R[PEL], [0, 0, -1]), backw = app(R[CHE], [0, 0, 1]);
  for (const [o, ns, hint, r0, foot] of [[5, ['uaL', 'laL', 'haL'], backw, [0, 0, 1], 0], [8, ['uaR', 'laR', 'haR'], backw, [0, 0, 1], 0], [11, ['thL', 'caL', 'ftL'], front, [0, 0, -1], 1], [14, ['thR', 'caR', 'ftR'], front, [0, 0, -1], 1]]) {
    const a = at(o), b = at(o + 1), c = at(o + 2), mid = sub(b, a.map((v, i) => (v + c[i]) / 2)), ax = K.unit(sub(c, a)); let bend = add(mid, ax, -K.dot(mid, ax)); const l = len(bend), w = Math.min(1, l / (0.09 * g.big)), hp = add(hint, ax, -K.dot(hint, ax)); bend = add(K.unit(hp).map(v => v * (1 - w)), l > 1e-5 ? bend.map(v => v / l) : [0, 0, 0], w); if (len(bend) < 1e-3) bend = [0, 1, 0];
    const d1 = sub(j(ns[1]), j(ns[0])), d2 = sub(j(ns[2]), j(ns[1])); R[o] = mulT(frame(sub(b, a), bend), frame(d1, r0)); R[o + 1] = mulT(frame(sub(c, b), bend), frame(d2, r0)); R[o + 2] = foot ? mul(R[o + 1], ypr(0, -0.55 * Math.min(1, g.age / 0.6))) : mul(R[o + 1], ypr(0, 0.25));
  }
  const B = K.pack(J, R, T, S, g.hs), eye = add(T[HEA], app(R[HEA], sub(J.headTop, J.head)), S * 0.5), gaze = (s) => add(T[HEA], app(R[HEA], [s * 0.032 + J.headTop[0] - J.head[0], (J.headTop[1] - J.head[1]) * 0.20, -0.088]), S);
  let fl = 0; for (const b of g.near) if (T[2][0] > b.x0 && T[2][0] < b.x1 && T[2][2] > b.z0 && T[2][2] < b.z1 && b.y1 <= T[2][1] + 0.05) fl = Math.max(fl, b.y1); g.at = [T[2][0], fl, T[2][2]];
  return { B, T, R, head: eye, look: app(R[HEA], [0, 0, -1]), eyes: [gaze(-1), gaze(1)], hands: [T[7], T[10]], S };
}
