// Flow fields over the nav graph: one multi-source Dijkstra gives every node its walking distance to the nearest
// source (survivors, a pipe bomb, a bile victim). Every common infected just walks downhill on the field, so a horde
// of 40 costs one search instead of 40.
import { linkOpen } from '../shared/nav.js';

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v; k.push(key); v.push(val); let i = k.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= k[i]) break; [k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]]; i = p; }
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], key = k[0], lk = k.pop(), lv = v.pop();
    if (k.length) {
      k[0] = lk; v[0] = lv; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < k.length && k[l] < k[m]) m = l; if (r < k.length && k[r] < k[m]) m = r; if (m === i) break; [k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]]; i = m; }
    }
    this.lastKey = key; return top;
  }
}

/** The "ways" a crowd spreads over: for each way, what a step onto a node costs compared with its length (1 = the way likes it there).
 *  Five keep to a different strip of the street (far left ... far right), so a split takes them down both sides; the rest wander by smooth noise. */
export function wayCosts(map) {
  const nav = map.nav; if (nav.ways) return nav.ways;
  const rnd = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); }, ease = (v) => v * v * (3 - 2 * v);
  const noise = (x, z, k) => { const ix = Math.floor(x), iz = Math.floor(z), u = ease(x - ix), v = ease(z - iz); return (rnd(ix, iz, k) * (1 - u) + rnd(ix + 1, iz, k) * u) * (1 - v) + (rnd(ix, iz + 1, k) * (1 - u) + rnd(ix + 1, iz + 1, k) * u) * v; };
  const L = map.lane, across = (n) => { const x = L.swap ? n.z : n.x; let u = 99; for (const c of L.c) if (Math.abs(x - c) < Math.abs(u)) u = x - c; return u; };
  return nav.ways = [-5.5, -2.8, 0, 2.8, 5.5, null, null].map((want, k) => Float32Array.from(nav.nodes, (n) => want == null || !L ? 1 + 1.6 * noise(n.x / 5 + 40, n.z / 5 + 40, k) : 1 + 0.17 * Math.abs(across(n) - want)));
}

/** sources: [[nodeIndex, startCost], ...]; closed: Set of closed dynamic-box ids. Returns Float64Array of distances. */
export function buildField(nav, sources, closed, maxDist = 130, cost = null, climbs = true) {
  const n = nav.nodes.length, d = new Float64Array(n).fill(Infinity), h = new Heap();
  // walk the links backwards: d[i] is the distance FROM node i TO the nearest source (links are one-way where there is a drop)
  if (!nav.rev) { nav.rev = nav.nodes.map(() => []); for (const a of nav.nodes) for (const j of a.links) nav.rev[j].push(a.i); nav.revC = nav.nodes.map(() => []); for (const a of nav.nodes) for (const c of a.cl || []) nav.revC[c.j].push([a.i, c.cost]); }
  for (const [i, c] of sources) if (i != null && c < d[i]) { d[i] = c; h.push(c, i); }
  while (h.size) {
    const i = h.pop(), di = h.lastKey;
    if (di > d[i] || di > maxDist) continue;
    const a = nav.nodes[i];
    if (a.dyn && closed.has(a.dyn)) continue;                       // standing inside a closed gate: no way through
    for (const j of nav.rev[i]) {
      const b = nav.nodes[j];
      if (!linkOpen(b, i, closed) || (b.dyn && closed.has(b.dyn))) continue;
      const nd = di + (Math.hypot(b.x - a.x, b.z - a.z) + Math.abs(b.y - a.y)) * (cost ? (cost[i] + cost[j]) / 2 : 1);
      if (nd < d[j]) { d[j] = nd; h.push(nd, j); }
    }
    if (climbs) for (const [j, c] of nav.revC[i]) if (di + c < d[j]) { d[j] = di + c; h.push(di + c, j); }                       // up a wall, off a roof, through a window
  }
  return d;
}

/** Best neighbour of node i on a field (the downhill step), or -1. */
export function downhill(nav, field, i, closed) {
  const a = nav.nodes[i]; let best = -1, bv = field[i];
  for (const j of a.links) {
    if (!linkOpen(a, j, closed)) continue;
    const b = nav.nodes[j]; if (b.dyn && closed.has(b.dyn)) continue;
    if (field[j] < bv - 1e-6) { bv = field[j]; best = j; }
  }
  return best;
}

/** The climb that starts at node i, when that is the shortest way on; otherwise null. */
export function climbFrom(nav, field, i) {
  const a = nav.nodes[i]; if (!a.cl) return null;
  for (const c of a.cl) if (field[c.j] + c.cost <= field[i] + 1e-6) return c;
  return null;
}
