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

/** sources: [[nodeIndex, startCost], ...]; closed: Set of closed dynamic-box ids. Returns Float64Array of distances. */
export function buildField(nav, sources, closed, maxDist = 400) {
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
      const nd = di + Math.hypot(b.x - a.x, b.z - a.z) + Math.abs(b.y - a.y);
      if (nd < d[j]) { d[j] = nd; h.push(nd, j); }
    }
    for (const [j, c] of nav.revC[i]) if (di + c < d[j]) { d[j] = di + c; h.push(di + c, j); }                       // up a wall, off a roof, through a window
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
