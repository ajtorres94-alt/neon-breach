// The police helicopter that crosses Blackout and Harbor with its searchlight on (server/outbreak.js tickHeli says when and where).
// e: { x, y, z: the spot it passes over, a: its heading, t0: when it set off }.
import { HELI } from '/shared/outbreak.js';
import { drawProp } from './mapmesh.js';
const mix = (a, b, k) => a + (b - a) * k, ease = (v) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };

/** Where it is now: [x, y, z, yaw, seconds until it is overhead]. */
export function heliAt(e, t) {
  if (e.land) { const k = ease((t - e.t0) / 9), far = (1 - k) * 60; return [e.x - Math.sin(e.a) * -far + Math.sin(t * 0.8) * 0.12, e.y + 1.35 + (1 - k) * 15 + Math.sin(t * 1.3) * 0.06, e.z + Math.cos(e.a) * far, e.a, 9]; }          // the one that comes for you: in over the trees, and down
  const s = (t - e.t0) * HELI.speed - HELI.reach, w = Math.sin(t * 0.9) * 0.5;
  return [e.x - Math.sin(e.a) * s + Math.cos(e.a) * w, HELI.height + Math.sin(t * 0.7) * 0.35 + Math.abs(s) * 0.05, e.z - Math.cos(e.a) * s - Math.sin(e.a) * w, e.a, -s / HELI.speed];
}
/** Its searchlight: from o to the ground at `at`, r = how wide it is there. It rakes the street ahead, finds you if you are near, and rests on the drop. */
export function heliBeam(e, t, me) {
  const p = heliAt(e, t), f = [-Math.sin(e.a), -Math.cos(e.a)], o = [p[0] + f[0] * 1.5, p[1] - 0.95, p[2] + f[1] * 1.5], ahead = 9 + Math.sin(t * 0.8) * 5, side = Math.sin(t * 1.25) * 7; let x = o[0] + f[0] * ahead - f[1] * side, z = o[2] + f[1] * ahead + f[0] * side;
  const d = Math.hypot(me.x - o[0], me.z - o[2]), k = 0.8 * ease((26 - d) / 12); x = mix(x, me.x + Math.sin(t * 1.7) * 1.6, k); z = mix(z, me.z + Math.cos(t * 1.4) * 1.6, k);
  const q = ease(1 - Math.abs(p[4]) / 1.3); x = mix(x, e.x, q); z = mix(z, e.z, q); const at = [x, 0.02, z], dir = [at[0] - o[0], at[1] - o[1], at[2] - o[2]], l = Math.hypot(...dir) || 1; return { o, at, dir: dir.map(v => v / l), r: l * 0.21 };
}
/** Our Blender helicopter (art/heli.py; nose +z, skids on y = 0): body, main rotor, tail fan. The simple shapes below are only for the moment before it has downloaded. */
export function drawHeli(R, e, t) {
  const [px, py, pz, yaw] = heliAt(e, t), landed = e.land && t - e.t0 > 8, pitch = e.land ? 0.05 * (1 - ease((t - e.t0) / 9)) : 0.13, y = yaw + Math.PI, F = Array.from(R.rotate(y, pitch, 0)), P = (x, q, z) => [px + x * F[0] + (q - 1.45) * F[3] + z * F[6], py + x * F[1] + (q - 1.45) * F[4] + z * F[7], pz + x * F[2] + (q - 1.45) * F[5] + z * F[8]];
  if (drawProp(R, 'heli', P(0, 0, 0), y, pitch)) {
    const h = P(0, 2.98, 0), f = P(0, 2.10, -5.42); drawProp(R, 'rotor', h, t * (landed ? 27 : 33), 0); drawProp(R, 'fan', f, y, t * 70);
    const k = (t * 1.1) % 1; if (k < 0.16) R.haze(...P(0, 2.62, -0.72), 1.3, [1, 0.12, 0.06], 0.8); if (k > 0.5 && k < 0.58) R.haze(...P(0, 2.62, -5.95), 1.1, [1, 1, 1], 0.7); R.haze(...P(1.12, 1.9, -4.36), 0.5, [0.1, 1, 0.3], 0.5); R.haze(...P(-1.12, 1.9, -4.36), 0.5, [1, 0.1, 0.08], 0.5); return;
  }
  drawHeliSimple(R, e, t);
}
function drawHeliSimple(R, e, t) {
  const [px, py, pz, yaw] = heliAt(e, t), pitch = -0.13, roll = Math.sin(t * 0.9) * 0.05, M = Array.from(R.rotate(yaw, pitch, roll)), P = (x, y, z) => [px + x * M[0] + y * M[3] + z * M[6], py + x * M[1] + y * M[4] + z * M[7], pz + x * M[2] + y * M[5] + z * M[8]];
  const sph = (x, y, z, a, b, c, col, em = 0, sp = 0.4) => R.sphere(...P(x, y, z), a, b, c, col, em, 1, sp, yaw, pitch), tube = (a, b, r0, r1, col, sp = 0.3) => R.tube(...P(...a), ...P(...b), r0, r1, col, sp), box = (x, y, z, sx, sy, sz, col, r = 0.03, em = 0) => R.rbox(...P(x, y, z), sx, sy, sz, yaw, pitch, col, r, em, 1, 0.4, roll);
  const D = [0.09, 0.12, 0.21], W = [0.62, 0.64, 0.66], G = [0.05, 0.075, 0.095];
  sph(0, 0, 0.1, 0.86, 0.88, 1.75, D); sph(0, -0.02, -1.05, 0.76, 0.76, 0.98, G, 0.03, 1.4); box(0, -0.30, 0.1, 1.66, 0.22, 2.1, W, 0.1); sph(0, 0.52, 0.55, 0.52, 0.42, 1.15, D);                     // cabin, glass, white band, engine
  tube([0, 0.22, 1.4], [0, 0.42, 5.3], 0.36, 0.13, D); box(0, 0.85, 5.35, 0.07, 1.15, 0.6, D); box(0, 0.42, 4.75, 1.5, 0.06, 0.38, W); tube([0, 0.7, 0.35], [0, 1.18, 0.35], 0.09, 0.07, [0.12, 0.12, 0.13]);        // boom, fin, tailplane, mast
  for (const s of [-1, 1]) { tube([s * 0.92, -1.16, -1.5], [s * 0.92, -1.16, 1.35], 0.045, 0.045, [0.1, 0.1, 0.11]); tube([s * 0.92, -1.16, -1.5], [s * 0.86, -0.96, -1.85], 0.045, 0.03, [0.1, 0.1, 0.11]); for (const z of [-0.8, 0.8]) tube([s * 0.62, -0.6, z], [s * 0.92, -1.16, z], 0.04, 0.035, [0.1, 0.1, 0.11]); }        // skids
  const a = t * 41; for (let i = 0; i < 4; i++) { const q = a + i * Math.PI / 2, c = Math.cos(q), s = Math.sin(q); tube([c * 0.25, 1.17, 0.35 + s * 0.25], [c * 4.9, 1.24, 0.35 + s * 4.9], 0.055, 0.04, [0.05, 0.05, 0.055], 0.1); }
  for (let i = 0; i < 2; i++) { const q = t * 60 + i * Math.PI, c = Math.cos(q) * 0.72, s = Math.sin(q) * 0.72; tube([0.14, 0.92 - c, 5.4 - s], [0.14, 0.92 + c, 5.4 + s], 0.03, 0.03, [0.2, 0.2, 0.2], 0.1); }
  sph(0, -0.95, -1.5, 0.2, 0.2, 0.2, [0.95, 0.97, 1], 1); const k = (t * 1.1) % 1; if (k < 0.16) sph(0, -0.72, 1.0, 0.1, 0.09, 0.1, [1, 0.08, 0.05], 1); if (k > 0.5 && k < 0.6) sph(0, 1.45, 5.35, 0.08, 0.08, 0.08, [1, 1, 1], 1); sph(-0.98, -0.2, 0.2, 0.05, 0.05, 0.05, [1, 0.1, 0.08], 1); sph(0.98, -0.2, 0.2, 0.05, 0.05, 0.05, [0.1, 1, 0.25], 1);
}
