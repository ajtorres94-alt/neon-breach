// What a bullet does to the thing it hits: steel throws sparks, concrete and brick chip and smoke, wood splinters, bodies mist.
// Purely visual and local; the server has already decided what was hit. Tuning lives in SURFACES. See docs/art_bible.md.
import { raycast } from '../shared/physics.js';

const SURFACES = {
  steel: { hole: 2, size: 0.05, sparks: 7, chips: 0, dust: [0.42, 0.42, 0.44], dustA: 0.16, dustR: 0.16 },
  concrete: { hole: 1, size: 0.10, sparks: 1, chips: 6, chip: [0.66, 0.64, 0.60], dust: [0.62, 0.60, 0.56], dustA: 0.62, dustR: 0.36 },
  brick: { hole: 1, size: 0.10, sparks: 0, chips: 7, chip: [0.62, 0.36, 0.27], dust: [0.60, 0.42, 0.34], dustA: 0.62, dustR: 0.36 },
  wood: { hole: 3, size: 0.07, sparks: 0, chips: 7, chip: [0.42, 0.28, 0.15], dust: [0.40, 0.33, 0.24], dustA: 0.38, dustR: 0.26, long: 1 },
};
const KIND = { metal: 'steel', rust: 'steel', blue: 'steel', red: 'steel', olive: 'steel', wood: 'wood', crate: 'wood', brick: 'brick' };
export const surfaceOf = (mat) => KIND[mat] || 'concrete';

const MAX_HOLES = 140, MAX_PUFFS = 90, MAX_BITS = 220;
export function createImpacts() {
  const holes = [], puffs = [], bits = []; let last = 0;
  const rnd = (a, b) => a + Math.random() * (b - a), trim = (a, n) => { if (a.length > n) a.splice(0, a.length - n); };
  const basis = (n) => { const u = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], r = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]], l = Math.hypot(...r) || 1; return [r.map(v => v / l), u]; };
  function puff(p, v, col, a, r0, r1, life, t) { puffs.push({ p: [...p], v, col, a, r0, r1, life, t, s: Math.random() }); trim(puffs, MAX_PUFFS); }
  /** A bit thrown off the surface into the half-space in front of it. */
  function throwBit(p, n, speed, b) {
    const v = [rnd(-1, 1), rnd(-0.4, 1.2), rnd(-1, 1)], d = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; for (let i = 0; i < 3; i++) v[i] = (v[i] + n[i] * (0.9 - Math.min(0, d) * 2)) * speed * rnd(0.4, 1);
    bits.push({ p: [p[0] + n[0] * 0.02, p[1] + n[1] * 0.02, p[2] + n[2] * 0.02], v, ...b }); trim(bits, MAX_BITS);
  }
  return {
    clear() { holes.length = puffs.length = bits.length = 0; },
    counts: () => [holes.length, puffs.length, bits.length],
    /** Shot from o ending at `end` on the world. detail 0..1 thins the particles; i = which pellet of the shot. */
    world(boxes, o, end, t, detail = 1, i = 0) {
      const d = [end[0] - o[0], end[1] - o[1], end[2] - o[2]], L = Math.hypot(...d); if (L < 0.1) return null;
      const h = raycast(boxes, o, d.map(v => v / L), L + 0.4);
      if (!h || Math.abs(h.t - L) > 0.4) {                             // the hit point arrives rounded to a centimetre, so a round that only just clips an edge can miss here: dust, but no hole
        const e = 0.03, b = boxes.find(q => end[0] > q.x0 - e && end[0] < q.x1 + e && end[1] > q.y0 - e && end[1] < q.y1 + e && end[2] > q.z0 - e && end[2] < q.z1 + e); if (!b) return null;
        const k = surfaceOf(b.mat), Q = SURFACES[k]; if (i < 3) puff(end, d.map(v => -v / L * 0.5), Q.dust, Q.dustA, 0.05, Q.dustR, 0.7, t); return k;
      }
      const kind = surfaceOf(h.box.mat), S = SURFACES[kind], n = h.n, p = o.map((v, a) => v + d[a] / L * h.t), many = i < 3 ? 1 : 0.25;
      if (h.box.vis !== false) { const [r, u] = basis(n), a = S.long ? rnd(-0.15, 0.15) : rnd(0, 6.28), c = Math.cos(a), s = Math.sin(a), z = S.size * rnd(0.8, 1.25), up = r.map((v, k) => (v * -s + u[k] * c) * z * (S.long ? 1.7 : 1)), ri = r.map((v, k) => (v * c + u[k] * s) * z); holes.push({ p: p.map((v, k) => v + n[k] * 0.006), r: ri, u: up, k: S.hole, col: S.chip || [0.5, 0.5, 0.5], s: Math.random(), t }); trim(holes, MAX_HOLES); }
      const q = p.map((v, k) => v + n[k] * 0.05), f = detail * many;
      if (i < 3) { puff(q, n.map((v, k) => v * rnd(0.5, 1) + (k === 1 ? 0.15 : 0)), S.dust, S.dustA, 0.05, S.dustR * rnd(0.8, 1.3), rnd(0.5, 0.95), t); if (kind !== 'steel' && detail > 0.5) puff(q, n.map(v => v * 0.25), S.dust, S.dustA * 0.5, 0.08, S.dustR * 1.9, rnd(1.1, 1.7), t); }
      for (let k = 0; k < Math.ceil(S.sparks * f); k++) throwBit(p, n, 6, { t, life: rnd(0.14, 0.38), hot: 1 });
      for (let k = 0; k < Math.ceil(S.chips * f); k++) throwBit(p, n, 3, { t, life: rnd(0.5, 1), col: S.chip.map(v => v * rnd(0.6, 1.1)), w: rnd(0.008, 0.02), l: S.long ? rnd(0.03, 0.07) : rnd(0.01, 0.024), a: rnd(0, 6) });
      return kind;
    },
    /** Wet mist where a round goes through somebody. */
    flesh(p, t) { puff(p, [rnd(-0.3, 0.3), 0.1, rnd(-0.3, 0.3)], [0.22, 0.015, 0.012], 0.5, 0.05, 0.24, 0.42, t); },
    /** Gun smoke at the muzzle and the empty case thrown clear on the right. f, r: the shooter's forward and right. */
    muzzle(p, eject, f, r, t, casing = true) {
      puff(p, [f[0] * 1.2, f[1] * 1.2 + 0.25, f[2] * 1.2], [0.42, 0.42, 0.44], 0.10, 0.03, 0.2, 0.55, t);
      if (casing) { bits.push({ p: [...eject], v: [r[0] * rnd(1.6, 2.4) - f[0] * 0.3, rnd(1.3, 2.1), r[2] * rnd(1.6, 2.4) - f[2] * 0.3], t, life: 1.1, col: [0.55, 0.38, 0.13], w: 0.006, l: 0.02, a: rnd(0, 6), brass: 1 }); trim(bits, MAX_BITS); }
    },
    /** Queue everything for this frame. light = how bright the chapter is, so dust isn't lit from nowhere. */
    draw(R, t, light = 0.8, floorY = 0) {
      const dt = Math.min(0.05, Math.max(0, t - last)); last = t; const lit = 0.32 + 0.45 * light, fwd = R.viewBasis();
      for (const h of holes) R.card(h.k, h.p, h.r, h.u, [h.col[0] * lit, h.col[1] * lit, h.col[2] * lit, 1], h.s);
      for (let i = puffs.length - 1; i >= 0; i--) {
        const q = puffs[i], a = (t - q.t) / q.life; if (a >= 1 || a < 0) { puffs.splice(i, 1); continue; }
        const drag = Math.exp(-3.2 * dt); for (let k = 0; k < 3; k++) { q.p[k] += q.v[k] * dt; q.v[k] *= drag; }
        const r = q.r0 + (q.r1 - q.r0) * Math.sqrt(a), al = q.a * (1 - a) * (1 - a) * Math.min(1, a * 12 + 0.4);
        R.card(0, q.p, fwd.r.map(v => v * r), fwd.u.map(v => v * r), [q.col[0] * lit, q.col[1] * lit, q.col[2] * lit, al], q.s);
      }
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i], a = (t - b.t) / b.life; if (a >= 1 || a < 0) { bits.splice(i, 1); continue; }
        b.v[1] -= 12 * dt; for (let k = 0; k < 3; k++) b.p[k] += b.v[k] * dt;
        if (b.p[1] < floorY + 0.01 && b.v[1] < 0) { b.p[1] = floorY + 0.01; b.v[1] *= -0.38; b.v[0] *= 0.6; b.v[2] *= 0.6; }
        if (b.hot) {                                                  // a spark is a streak along its path, seen edge-on to the camera
          const s = Math.hypot(...b.v) || 1, l = Math.min(0.085, s * 0.013), u = b.v.map(v => v / s * l), c = [fwd.f[1] * u[2] - fwd.f[2] * u[1], fwd.f[2] * u[0] - fwd.f[0] * u[2], fwd.f[0] * u[1] - fwd.f[1] * u[0]], cl = Math.hypot(...c) || 1;
          R.card(5, b.p, c.map(v => v / cl * 0.0038), u, [1.3, 0.75 - 0.35 * a, 0.28 * (1 - a), 1 - a * a], 0);
        } else { const k = b.brass ? 1 : lit * 1.3; R.box(b.p[0], b.p[1], b.p[2], b.w, b.w, b.l, b.a + (Math.abs(b.v[1]) > 0.2 ? t * 14 : 0), b.a, b.col.map(v => v * k), 0.15, 1); }
      }
    },
  };
}
