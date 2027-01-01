// Waypoint navigation grid generated from a map's boxes. Used for bot pathfinding.
// A node is a standable spot on a 2m lattice; edges connect walkable neighbours
// (step-ups <= P.step, drops <= 1m, clear of obstacles).

import { P, hitBox, floorAt } from './physics.js';

const CELL = 2;
const OFF = 0.037; // keeps the lattice off exact box edges (which sit on round numbers)

export function buildNav(map) {
  const dyn = (map.dyn || []).map(d => d.box);              // barricades / gates / closet doors: links through them are tagged, not removed
  const nodes = [], grid = new Map();
  const hx = map.hx || 28, hz = map.hz || 28, nx = hx * 2 / CELL, nz = hz * 2 / CELL, bins = new Map();
  // boxes by 8 m block, so each point only looks at what is near it
  for (const b of map.boxes) for (let i = Math.floor((b.x0 - 1) / 8); i <= Math.floor((b.x1 + 1) / 8); i++) for (let j = Math.floor((b.z0 - 1) / 8); j <= Math.floor((b.z1 + 1) / 8); j++) { const k = i * 1000 + j; if (!bins.has(k)) bins.set(k, []); bins.get(k).push(b); }
  const at = (x, z) => bins.get(Math.floor(x / 8) * 1000 + Math.floor(z / 8)) || [];
  for (let ix = 0; ix < nx; ix++) {
    for (let iz = 0; iz < nz; iz++) {
      const x = -hx + CELL / 2 + OFF + ix * CELL, z = -hz + CELL / 2 + OFF + iz * CELL, boxes = at(x, z);
      const tops = new Set();
      for (const b of boxes) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y1 > -0.01 && b.y1 < (map.navTop || 8) && !b.roof) tops.add(b.y1);
      for (const y of tops) {
        // the node height must be the real surface under this exact point (not a floor buried inside a low pad)
        if (floorAt(boxes, x, z, y + P.step) > y + 1e-3) continue;
        // same rule as walkable(): anything lower than a step is climbed by the physics
        if (hitBox(boxes, x, y + P.step + 0.02, z, 0.355, P.h - P.step - 0.05)) continue;
        const node = { i: nodes.length, x, y, z, links: [] };
        nodes.push(node);
        const k = ix + ',' + iz;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(node);
      }
    }
  }

  function walkable(a, b) {
    let prev = a.y;
    const steps = 8;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      const boxes = at(x, z), fy = floorAt(boxes, x, z, prev + P.step + 1e-3);
      if (fy === -Infinity || prev - fy > 1.3) return false;
      // obstacles lower than a step are climbed by the physics, so only test the volume above step height
      if (hitBox(boxes, x, fy + P.step + 0.02, z, 0.3, P.h - P.step - 0.05)) return false;
      prev = fy;
    }
    return Math.abs(prev - b.y) < 0.1;
  }

  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const a of nodes) {
    const ix = Math.round((a.x + hx - CELL / 2 - OFF) / CELL), iz = Math.round((a.z + hz - CELL / 2 - OFF) / CELL);
    for (const [dx, dz] of dirs) {
      const list = grid.get((ix + dx) + ',' + (iz + dz));
      if (!list) continue;
      for (const b of list) {
        if (Math.abs(b.y - a.y) > 1.6) continue;
        if (walkable(a, b)) a.links.push(b.i);
      }
    }
  }
  // tag every link (and node) that a dynamic box would block while it is closed
  if (dyn.length) {
    const R = 0.34;
    const inBox = (d, x, y, z) => x > d.x0 - R && x < d.x1 + R && z > d.z0 - R && z < d.z1 + R && y + P.h > d.y0 && y < d.y1;
    for (const a of nodes) {
      for (const d of dyn) if (inBox(d, a.x, a.y, a.z)) a.dyn = d.dyn;
      for (const bi of a.links) {
        const b = nodes[bi];
        for (const d of dyn) {
          let hit = false;
          for (let k = 0; k <= 10 && !hit; k++) { const t = k / 10; hit = inBox(d, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); }
          if (hit) { (a.lb ||= {})[bi] = d.dyn; break; }
        }
      }
    }
  }
  return { nodes, grid, cell: CELL, hx, hz };
}

/** High ground for the infected: extra nodes nobody can walk to, joined to the ground (and to each other) by climbs. A climb is { j: node, pts: [[x, y, z]...], cost }.
 *  Survivors never see them: `links` stays empty, so paths and the route's flow ignore these nodes. */
export function addPerches(m) {
  const nav = m.nav, by = new Map(), join = (a, b, mid, up) => {
    const A = [a.x, a.y, a.z], B = [b.x, b.y, b.z], len = (p) => { let d = 0; for (let i = 1; i < p.length; i++) d += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]) + Math.abs(p[i][1] - p[i - 1][1]) * (p[i][1] > p[i - 1][1] ? 1.6 : 0.6); return d; };
    const go = [A, ...mid, B], back = [...go].reverse(); (a.cl ||= []).push({ j: b.i, pts: go, cost: len(go) + (up ? 2 : 0) }); (b.cl ||= []).push({ j: a.i, pts: back, cost: len(back) + 0.5 });
  };
  for (const p of m.perches || []) {
    const h0 = p.h0 || 0;                                                                                // the level of the street it belongs to
    const n = { i: nav.nodes.length, x: p.x, y: p.y, z: p.z, links: [], perch: true, window: !!p.window, base: -1 }; nav.nodes.push(n); if (p.id) by.set(p.id, n);
    const k = Math.floor((p.x + nav.hx) / nav.cell) + ',' + Math.floor((p.z + nav.hz) / nav.cell); if (!nav.grid.has(k)) nav.grid.set(k, []); nav.grid.get(k).push(n);
    for (const q of p.at) {
      let g = null, bd = 4; for (const c of nav.nodes) { if (c.perch || c.y > h0 + 1.3 || c.y < h0 - 0.2 || !(m.flow[c.i] < Infinity)) continue; const d = Math.hypot(c.x - q.x, c.z - q.z); if (d < bd && !hitBox(m.boxes, (c.x + q.x) / 2, c.y + 0.6, (c.z + q.z) / 2, 0.2, 1)) { bd = d; g = c; } }
      if (!g) continue; if (n.base < 0) n.base = g.i;
      const fy = Math.max(h0, floorAt(m.boxes, q.x, q.z, g.y + 0.6)); join(g, n, [[q.x, fy, q.z], [q.x, p.y + 0.05, q.z]], true);
    }
    if (p.to && by.has(p.to)) { const o = by.get(p.to); (n.cl ||= []).push({ j: o.i, pts: [[n.x, n.y, n.z], [o.x, o.y, o.z]], cost: 2 }); (o.cl ||= []).push({ j: n.i, pts: [[o.x, o.y, o.z], [n.x, n.y, n.z]], cost: 2 }); }
  }
}

/** true when the link a -> b is passable given the set of closed dynamic boxes */
export function linkOpen(a, bi, closed) {
  if (closed && closed.cut && closed.cut.has(bi)) return false;                                              // a car has come to rest there
  if (!closed || !closed.size) return true;
  const id = a.lb && a.lb[bi];
  return !id || !closed.has(id);
}

/** Closest node to a world position (height-aware: a node on a crate is not "near" a pickup on the floor). */
export function nearestNode(nav, x, y, z) {
  const ix = Math.floor((x + nav.hx) / nav.cell), iz = Math.floor((z + nav.hz) / nav.cell);
  let best = null, bd = Infinity;
  for (let r = 1; r <= 4; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const list = nav.grid.get((ix + dx) + ',' + (iz + dz));
        if (!list) continue;
        for (const nd of list) {
          const d = (nd.x - x) ** 2 + (nd.z - z) ** 2 + 12 * (nd.y - y) ** 2;
          if (d < bd) { bd = d; best = nd; }
        }
      }
    }
    if (best) break;
  }
  return best;
}

// --- A* with a binary heap
export class Heap {
  constructor() { this.a = []; }
  push(item, pri) {
    const a = this.a; a.push([pri, item]); let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a; if (!a.length) return null;
    const top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top[1];
  }
  get size() { return this.a.length; }
}

/** A* over nav nodes. Returns array of node indices from start to goal (inclusive) or null. way: a cost (>= 1) per node, for bots that should each find their own way there. */
export function findPath(nav, startIdx, goalIdx, closed, way = null) {
  if (startIdx === goalIdx) return [startIdx];
  const nodes = nav.nodes, goal = nodes[goalIdx];
  const closedDyn = closed; closed = new Set();
  const g = new Map([[startIdx, 0]]), from = new Map();
  const open = new Heap();
  open.push(startIdx, 0);
  while (open.size) {
    const cur = open.pop();
    if (cur === goalIdx) {
      const path = [cur];
      let c = cur;
      while (from.has(c)) { c = from.get(c); path.push(c); }
      return path.reverse();
    }
    if (closed.has(cur)) continue;
    closed.add(cur);
    const cn = nodes[cur];
    for (const nb of cn.links) {
      if (closed.has(nb) || !linkOpen(cn, nb, closedDyn)) continue;
      const nn = nodes[nb];
      const cost = g.get(cur) + Math.hypot(nn.x - cn.x, nn.z - cn.z) * (way ? (way[cur] + way[nb]) / 2 : 1) + Math.abs(nn.y - cn.y) * 1.5;
      if (cost < (g.has(nb) ? g.get(nb) : Infinity)) {
        g.set(nb, cost); from.set(nb, cur);
        open.push(nb, cost + Math.hypot(nn.x - goal.x, nn.z - goal.z) + Math.abs(nn.y - goal.y));
      }
    }
  }
  return null;
}
