// What happened here before you came: 60-70 bodies lying about each chapter, the pools under them, streaks where they were dragged,
// bloody hands on walls and cars. Placed from the map itself with a fixed seed, so everyone in a room sees the same bodies in the
// same places (and a Crawler can hide among them). Bodies are drawn by client/outbreak.js, the stains by client/gl.js.
import { hitBox, floorAt, raycast } from '/shared/physics.js';
import { inEnd } from '/shared/maps.js';
import { carSpot } from './mapmesh.js';

export const BODIES = [60, 70];
const cache = new Map();
function rng(id, salt) { let s = 2166136261 ^ salt; for (const c of id) s = Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const inZ = (Z, x, z, p = 0) => Z && x > Z.x0 - p && x < Z.x1 + p && z > Z.z0 - p && z < Z.z1 + p;

/** The bodies of a chapter: [{ k, rx, ry, rz, yaw, seed, hs }]. */
export function bodiesOf(map) {
  if (!map.campaign && !map.lane) return []; const id = map.key || map.id; if (cache.has(id)) return cache.get(id);
  const r = rng(id, 77), want = BODIES[0] + Math.floor(r() * (BODIES[1] - BODIES[0] + 1)), out = [], B = map.boxes, N = map.nav.nodes.filter(n => !n.perch && !n.dyn && n.links.length > 3 && map.flow[n.i] < Infinity && !(map.starts || [{ zone: map.start }]).some(q => inZ(q.zone, n.x, n.z, 0.5)) && !inEnd(map, n.x, n.z, 0.5));
  const keep = [...map.pickups.filter(p => p.spot !== 'air').map(p => [p.x, p.z, 1.1]), ...map.dyn.map(d => [(d.box.x0 + d.box.x1) / 2, (d.box.z0 + d.box.z1) / 2, d.kind === 'oil' ? 1 : 2]), ...map.decor.filter(d => d.k === 'scene' && d.model !== 'medcab').map(d => [d.x, d.z, 0.9]), ...(map.crescendos || []).map(c => [c.x, c.z, 1.4]), ...(map.finale ? [[map.finale.radio.x, map.finale.radio.z, 1.5]] : [])];
  const fits = (x, y, z, yaw) => { for (const d of [-0.95, -0.5, 0, 0.5, 0.95]) { const px = x - Math.sin(yaw) * d, pz = z - Math.cos(yaw) * d; if (hitBox(B, px, y + 0.06, pz, 0.27, 0.5) || Math.abs(floorAt(B, px, pz, y + 0.4) - y) > 0.05) return false; } return true; };
  for (let g = 0; g < 9000 && out.length < want; g++) {
    let x, y, z; const by = out.length && r() < 0.42 ? out[Math.floor(r() * out.length)] : null;                                     // people died together
    if (by) { const a = r() * 6.283, d = 0.75 + r() * 1.5; x = by.rx + Math.cos(a) * d; z = by.rz + Math.sin(a) * d; y = by.ry; } else { const n = N[Math.floor(r() * N.length)]; x = n.x + (r() - 0.5) * 1.4; z = n.z + (r() - 0.5) * 1.4; y = floorAt(B, x, z, n.y + 0.4); if (Math.abs(y - n.y) > 0.3) continue; }
    if (keep.some(k => Math.hypot(k[0] - x, k[1] - z) < k[2]) || out.some(b => Math.hypot(b.rx - x, b.rz - z) < 0.7) || out.filter(b => Math.hypot(b.rx - x, b.rz - z) < 5).length > 5) continue;
    let yaw = 0, ok = false; for (let k = 0; k < 6 && !ok; k++) { yaw = r() * 6.283; ok = fits(x, y, z, yaw); } if (!ok) continue;
    const q = r(); out.push({ k: q < 0.74 ? 'common' : q < 0.88 ? 'crawler' : q < 0.94 ? 'cop' : q < 0.97 ? 'coach' : 'clown', rx: x, ry: y, rz: z, yaw, seed: r(), hs: r() < 0.08, pc: {}, visAt: 0, vis: false });
  }
  cache.set(id, out); return out;
}

/** The stains: [kind, centre, half-right, half-up, strength, seed]. Kinds: 0 pool, 1 streak (heaviest at -up), 2 hand, 3 spatter. */
export function stainsOf(map) {
  const out = []; if (!map.lane && !map.cells) return out; const r = rng(map.key || map.id, 131), B = map.boxes, bodies = bodiesOf(map), rr = (a, b) => a + (b - a) * r(); let n = 0;
  const lift = () => 0.006 + (n++ % 24) * 0.0006;
  const flat = (kind, x, y, z, hw, hl, a, s = 1) => { const c = Math.cos(a), q = Math.sin(a); out.push([kind, [x, y + lift(), z], [c * hw, 0, -q * hw], [-q * hl, 0, -c * hl], s, r()]); };                                    // a = the way "up" points on the floor
  const level = (x, z, y) => Math.abs(floorAt(B, x, z, y + 0.4) - y) < 0.03 && !hitBox(B, x, y + 0.05, z, 0.12, 0.3);
  /** On an upright (or tilted) surface: n is its normal, `turn` tips the mark. */
  const upright = (kind, p, nn, hw, hh, turn, s, flip = 1) => { let R = [nn[2], 0, -nn[0]], l = Math.hypot(...R); if (l < 0.05) { R = [1, 0, 0]; l = 1; } R = R.map(v => v / l); const U = [nn[1] * R[2] - nn[2] * R[1], nn[2] * R[0] - nn[0] * R[2], nn[0] * R[1] - nn[1] * R[0]], c = Math.cos(turn), q = Math.sin(turn), k = lift(); out.push([kind, p.map((v, i) => v + nn[i] * k), R.map((v, i) => (v * c + U[i] * q) * hw * flip), U.map((v, i) => (v * c - R[i] * q) * hh), s, r()]); };
  const drag = (x, y, z) => {                                                                                       // hauled off across the floor, sometimes round a bend
    let a = r() * 6.283, L = rr(1.7, 4.8), w = rr(0.2, 0.34), from = [x, z];
    for (let seg = 0; seg < (r() < 0.4 ? 2 : 1); seg++) {
      const dx = -Math.sin(a), dz = -Math.cos(a); let l = 0; while (l < L && level(from[0] + dx * (l + 0.35), from[1] + dz * (l + 0.35), y)) l += 0.2; if (l < 0.7) break;
      flat(1, from[0] + dx * l / 2, y, from[1] + dz * l / 2, w, l / 2, a, seg ? 0.7 : 1); from = [from[0] + dx * l * 0.92, from[1] + dz * l * 0.92]; a += rr(-0.7, 0.7); L *= 0.6; w *= 0.85;
    }
    if (r() < 0.6) for (let i = 0; i < 3; i++) { const hx = from[0] + rr(-0.45, 0.45), hz = from[1] + rr(-0.45, 0.45); if (level(hx, hz, y)) flat(2, hx, y, hz, 0.105 * (r() < 0.5 ? -1 : 1), 0.115, a + rr(-0.6, 0.6), rr(0.6, 1)); }
  };
  for (const b of bodies) {
    const s = rr(0.5, 0.95), hx = b.rx - Math.sin(b.yaw) * rr(-0.2, 0.55), hz = b.rz - Math.cos(b.yaw) * rr(-0.2, 0.55); if (level(hx, hz, b.ry)) flat(0, hx, b.ry, hz, s, s * rr(0.75, 1.1), r() * 6.283, rr(0.8, 1));
    if (r() < 0.5) drag(b.rx, b.ry, b.rz); if (r() < 0.45) { const a = r() * 6.283, d = rr(0.6, 1.5), x = b.rx + Math.cos(a) * d, z = b.rz + Math.sin(a) * d; if (level(x, z, b.ry)) flat(3, x, b.ry, z, rr(0.3, 0.7), rr(0.3, 0.7), r() * 6.283, rr(0.6, 1)); }
  }
  // streaks and spatter where nobody is left
  const N = map.nav.nodes.filter(q => !q.perch && q.links.length > 2 && map.flow[q.i] < Infinity); for (let i = 0; i < 55; i++) { const q = N[Math.floor(r() * N.length)], x = q.x + rr(-0.7, 0.7), z = q.z + rr(-0.7, 0.7); if (!level(x, z, q.y)) continue; if (r() < 0.5) drag(x, q.y, z); else flat(3, x, q.y, z, rr(0.35, 0.9), rr(0.35, 0.9), r() * 6.283, rr(0.55, 1)); }
  // hands along the walls: someone feeling their way, or sliding down
  const from = [...bodies.map(b => [b.rx, b.ry, b.rz]), ...Array.from({ length: 90 }, () => { const q = N[Math.floor(r() * N.length)]; return [q.x, q.y, q.z]; })];
  for (const [x, y, z] of from) {
    if (r() < 0.25) continue; const D = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r() * 4)], h = raycast(B, [x, y + 1.3, z], [D[0], 0, D[1]], 3.2); if (!h || !h.n || Math.abs(h.n[1]) > 0.2) continue;
    const side = [-D[1], D[0]], prints = 1 + Math.floor(r() * 4), run = r() < 0.4; let u = rr(-0.3, 0.3), v = rr(1.0, 1.6);
    for (let i = 0; i < prints; i++) {
      const o = [x + side[0] * u, y + v, z + side[1] * u], g = raycast(B, o, [D[0], 0, D[1]], 3.4), g2 = raycast(B, [o[0], o[1] - 0.2, o[2]], [D[0], 0, D[1]], 3.4), g3 = raycast(B, [o[0] + side[0] * 0.13, o[1] + 0.13, o[2] + side[1] * 0.13], [D[0], 0, D[1]], 3.4); if (g && g2 && g3 && Math.abs(g.t - h.t) < 0.05 && Math.abs(g2.t - h.t) < 0.05 && Math.abs(g3.t - h.t) < 0.05) {
        const p = [o[0] + D[0] * g.t, o[1], o[2] + D[1] * g.t], nn = [-D[0], 0, -D[1]], t = rr(-0.5, 0.5), s = rr(0.65, 1); upright(2, p, nn, 0.105, 0.115, t, s, r() < 0.5 ? -1 : 1);
        if (r() < 0.45) { const l = rr(0.14, 0.42), q = [p[0], p[1] - l * 0.9, p[2]]; if (q[1] - l > y + 0.05) upright(1, q, nn, rr(0.06, 0.09), l, Math.PI + rr(-0.12, 0.12), s * 0.9); }
      }
      u += run ? rr(0.35, 0.6) : rr(-0.3, 0.3); v += rr(-0.22, 0.16); v = Math.max(0.6, Math.min(1.75, v));
    }
    if (r() < 0.22) { const p = [x + D[0] * h.t, y + rr(0.7, 1.4), z + D[1] * h.t]; upright(3, p, [-D[0], 0, -D[1]], rr(0.25, 0.5), rr(0.25, 0.5), r() * 6, rr(0.7, 1)); }
  }
  // and all over the cars
  for (const d of map.decor || []) {
    if (d.k !== 'car') continue; const hands = 7 + Math.floor(r() * 6);
    for (let i = 0; i < hands; i++) { const q = carSpot(d, r, 'side'); if (!q) break; const t = rr(-0.7, 0.7); upright(2, q.p, q.n, 0.115, 0.125, t, 1, r() < 0.5 ? -1 : 1); if (r() < 0.5) { const l = rr(0.10, 0.2); upright(1, [q.p[0], q.p[1] - l, q.p[2]], q.n, 0.065, l, Math.PI, 0.9); } }
    for (let i = 0; i < 3; i++) { const q = carSpot(d, r, 'top'); if (!q) break; upright(r() < 0.5 ? 1 : 3, q.p, q.n, rr(0.12, 0.26), rr(0.25, 0.42), r() * 6.283, 1); }
  }
  return out;
}
