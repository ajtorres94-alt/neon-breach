// Harrow Creek: a mill town on a river, in the rain. Semi-linear: three places to start, one town, two ways over the river (one of them open
// each run) and two ways out, of which the team picks one.
//
//   TRAILER COURT ─┐                                       ┌─ covered bridge ─┐            ┌─ SIGNAL HILL (helicopter)
//   RAIL SIDINGS  ─┼─ MILL SQUARE ─ Main St ─ the old town ┤                  ├─ SAWMILL ──┤
//   MOTEL         ─┘                                       └─ the weir ───────┘            └─ THE LANDING (boat)
//
// The town is a 19 x 8 grid of 14 m cells. A cell is street, river or building; walls go up by themselves along every edge that is not
// opened with `link`. Streets are authored in the same (u, v) coordinates as the campaign's lanes: u across (-6.5 .. 6.5), v along.
// A version of the map is 'harrow~k': k % 3 = where the team starts, k / 3 = which crossing is open. The server draws one per run.
import { Lanes, closet, furnish, darker, write } from './campaign.js';
import { put, porch, post, MORE } from './places.js';
import { floorAt } from './physics.js';

const C = 14, COLS = 19, ROWS = 8, HX = COLS * 7, HZ = ROWS * 7, LW = 6.5;
const E = (c) => -HX + c * C, cx = (c) => -HX + 7 + c * C, cz = (r) => -HZ + 7 + r * C;

class Town extends Lanes {
  constructor() { super('id'); this.frames = []; this.cells = new Map(); this.links = new Map(); }
  /** A street: starts at (x, z), heads 'e' 'w' 'n' or 's'. u points south for e/w and east for n/s. */
  street(x, z, dir) { this.frames.push({ x, z, dir }); return this.frames.length - 1; }
  base(l, u, v) { const f = this.frames[l]; return f.dir === 'e' ? [f.x + v, f.z + u] : f.dir === 'w' ? [f.x - v, f.z + u] : f.dir === 's' ? [f.x + u, f.z + v] : [f.x + u, f.z - v]; }
  isZ(l) { return this.frames[l].dir === 'n' || this.frames[l].dir === 's'; }
  car(l, u, v, along = true, paint = 'rust') { const s = this.swap; this.swap = !this.isZ(l); super.car(l, u, v, along, paint); this.swap = s; }
  cell(list, floor, wall, h) { for (const [c, r] of list) this.cells.set(c + ',' + r, { floor, wall, h }); }
  /** Open the edge between two neighbouring cells: all of it, or only gap [a, b] measured along the edge from its middle. */
  link(a, b, gap = null) { this.links.set([a.join(), b.join()].sort().join('|'), gap || true); }
  /** Join cells into a street. Where it doubles back on itself, the way through is at the far end only, so nobody cuts the corner. */
  chain(...cs) { for (let i = 1; i < cs.length; i++) { const a = cs[i - 1], b = cs[i], p = cs[i - 2], n = cs[i + 1]; let g = null; if (p && n) { const u = [a[0] - p[0], a[1] - p[1]], w = [n[0] - b[0], n[1] - b[1]]; if (u[0] === -w[0] && u[1] === -w[1] && u[0] * (b[0] - a[0]) + u[1] * (b[1] - a[1]) === 0) g = u[0] + u[1] > 0 ? [1.6, 6.4] : [-6.4, -1.6]; } this.link(a, b, g); } }
  /** Floors, water, building masses and every wall between them. */
  masonry(river, shore) {
    const get = (c, r) => this.cells.get(c + ',' + r), wet = (c, r) => river.some(([a, b]) => a === c && b === r) || shore.some(([a, b]) => a === c && b === r), runs = new Map();
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      const q = get(c, r), x = cx(c), z = cz(r);
      if (q) this.raw([x - 7, x + 7, z - 7, z + 7], -1, 0, q.floor);
      else if (wet(c, r)) this.water(x, z);
      else { const k = (c * 7 + r * 13) % 5, h = 6.4 + k * 0.7, near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => get(c + a, r + b)).find(Boolean); this.raw([x - 7, x + 7, z - 7, z + 7], -1, h, near ? near.wall : 'brick'); }
    }
    for (const [c, r] of shore) if (c >= COLS || r >= ROWS) this.water(cx(c), cz(r));
    const edge = (c, r, alongX) => {                                                                     // the edge south of (alongX) or east of a cell
      const a = get(c, r), n = alongX ? [c, r + 1] : [c + 1, r], b = get(...n); if (!a && !b) return; const l = this.links.get([[c, r].join(), n.join()].sort().join('|')); if (a && b && l === true) return;
      const q = a || b, w = wet(c, r) || wet(...n), at = alongX ? cz(r) + 7 : cx(c) + 7, mid = alongX ? cx(c) : cz(r), key = [alongX, at, w ? 'rail' : q.wall, w ? 1 : q.h].join(), put = (s, e) => { if (!runs.has(key)) runs.set(key, []); runs.get(key).push([s, e]); };
      if (Array.isArray(l)) { put(mid - 7, mid + l[0]); put(mid + l[1], mid + 7); } else put(mid - 7, mid + 7);
    };
    for (let c = -1; c < COLS; c++) for (let r = -1; r < ROWS; r++) { edge(c, r, true); edge(c, r, false); }
    for (const [key, list] of runs) {
      const [ax, at, mat, h] = key.split(','), alongX = ax === 'true', p = +at; list.sort((a, b) => a[0] - b[0]); const out = [];
      for (const s of list) { const e = out[out.length - 1]; if (e && s[0] <= e[1] + 0.01) e[1] = Math.max(e[1], s[1]); else out.push([...s]); }
      for (const [s, e] of out) {
        const box = (t, y0, y1, m, x) => this.raw(alongX ? [s - (t > 0.6 ? 0.5 : 0), e + (t > 0.6 ? 0.5 : 0), p - t / 2, p + t / 2] : [p - t / 2, p + t / 2, s - (t > 0.6 ? 0.5 : 0), e + (t > 0.6 ? 0.5 : 0)], y0, y1, m, x);
        if (mat !== 'rail' && !(+h >= 6 && (mat === 'brick' || mat === 'concrete'))) { box(1, 0, +h, mat); continue; }
        if (mat !== 'rail') {                                                                                                     // in town: one building after another, each with its own height
          let a = s; const hash = (q) => { const v = Math.sin(q * 12.7 + p * 3.1) * 43758.5; return v - Math.floor(v); }; while (a < e - 0.01) { let b = a + 10 + hash(a) * 8; if (e - b < 7) b = e; const y1 = mat === 'brick' ? [9.7, 9.7, 12.8][Math.floor(hash(a + 1) * 3)] : [8, 9.7][Math.floor(hash(a + 1) * 2)], m2 = mat === 'brick' && hash(a + 2) > 0.6 ? 'stone' : mat, x0 = a === s ? a - 0.5 : a, x1 = b === e ? b + 0.5 : b;
            this.raw(alongX ? [x0, x1, p - 0.5, p + 0.5] : [p - 0.5, p + 0.5, x0, x1], 0, y1, m2); for (const q of [-1, 1]) this.mb.deco({ k: 'front', x0: alongX ? a : p + q * 0.5, x1: alongX ? b : p + q * 0.5, z0: alongX ? p + q * 0.5 : a, z1: alongX ? p + q * 0.5 : b, nx: alongX ? 0 : q, nz: alongX ? q : 0, y0: 0, y1, style: mat === 'brick' ? 'apt' : 'dock' }); a = b; }
          continue;
        }
        box(0.5, -1, 0.35, 'concrete'); box(0.12, 0.92, 1.04, 'metal'); box(0.3, 0.35, 9, 'metal', { vis: false, clip: true });          // the quay: a kerb, a rail, and nobody falls in
        for (let k = s + 0.5; k < e; k += 2) this.raw(alongX ? [k - 0.05, k + 0.05, p - 0.05, p + 0.05] : [p - 0.05, p + 0.05, k - 0.05, k + 0.05], 0.35, 0.95, 'metal');
      }
    }
  }
  water(x, z) { this.raw([x - 7, x + 7, z - 7, z + 7], -2.4, -1.9, 'dark'); this.mb.deco({ k: 'rbox', x0: x - 7, x1: x + 7, y0: -1.6, y1: -1.35, z0: z - 7, z1: z + 7, mat: 'glass', tint: [0.16, 0.2, 0.22], r: 0.01 }); }
  // ---- pieces
  shape(l, u, v, wu, dv, y0, y1, tint, r = 0.08, mat = 'plain') { const q = this.lrect(l, u - wu / 2, u + wu / 2, v - dv / 2, v + dv / 2); this.mb.deco({ k: 'rbox', x0: q[0], x1: q[1], y0, y1, z0: q[2], z1: q[3], mat, tint, r }); }
  /** A mobile home on blocks; long = along the street. */
  trailer(l, u, v, long, tint) {
    const w = long ? 3 : 8.6, d = long ? 8.6 : 3; this.box(l, u, v, w, d, 0, 2.9, 'plain', { vis: false }); this.shape(l, u, v, w, d, 0.42, 2.8, tint); this.shape(l, u, v, w + 0.25, d + 0.25, 2.76, 2.92, [0.2, 0.19, 0.18], 0.04); this.shape(l, u, v, w - 0.5, d - 0.5, 0, 0.45, [0.12, 0.11, 0.1], 0.02);
    this.shape(l, u, v, w + 0.04, d + 0.04, 1.0, 1.16, tint.map(c => c * 0.5), 0.01);
    for (const k of [-2.9, -0.2, 2.6]) this.shape(l, long ? u : u + k, long ? v + k : v, long ? w + 0.06 : 1.2, long ? 1.2 : d + 0.06, 1.5, 2.2, [0.05, 0.06, 0.07], 0.02);
  }
  boxcar(l, u, v, dv, tint) { this.block(l, u, v, 3.2, dv, 3.3, 'metal', tint, 'train'); }
  logs(l, u, v, len) { for (let i = 0; i < 3; i++) for (let k = 0; k < 3 - i; k++) { const a = this.pt(l, u - len / 2, v - 0.9 + k * 0.9 + i * 0.45), b = this.pt(l, u + len / 2, v - 0.9 + k * 0.9 + i * 0.45); this.mb.deco({ k: 'pipe', x0: a[0], y0: 0.44 + i * 0.76, z0: a[1], x1: b[0], y1: 0.44 + i * 0.76, z1: b[1], r: 0.44, mat: 'wood' }); } this.box(l, u, v, len, 2.7, 0, 2.3, 'wood', { vis: false }); }
  /** A window with a balcony on the wall on side s, on a fire escape: the infected climb out of it. Where the wall is only a fence or a rock face, a building stands behind it. */
  balcony(l, s, v, y = 3.5) {
    const r = this.lrect(l, s > 0 ? 4.7 : -LW, s > 0 ? LW : -4.7, v - 2.3, v + 2.3), [hx, hz] = this.pt(l, s * 6.5, v), [cx, cz] = this.pt(l, s * 5.6, v), [wx, wz] = this.pt(l, s * 7, v), W = this.mb.boxes.filter(b => wx > b.x0 && wx < b.x1 && wz > b.z0 && wz < b.z1), top = Math.max(0, ...W.map(b => b.y1)), wall = (q) => { const [x, z] = this.pt(l, s * 7, q); return this.mb.boxes.some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y1 > 3); }; if (![-2.4, -1.2, 0, 1.2, 2.4].every(q => wall(v + q))) return; this.raw(r, y - 0.18, y, 'metal');
    let t = top, off = 0; if (!this.mb.decor.some(d => d.k === 'front' && Math.abs((d.x0 + d.x1) / 2 - hx) <= Math.abs(d.x1 - d.x0) / 2 + 0.2 && Math.abs((d.z0 + d.z1) / 2 - hz) <= Math.abs(d.z1 - d.z0) / 2 + 0.2)) { t = 7; off = 0.12; let a = v - 2.4, b = v + 2.4; while (a > v - 4.6 && wall(a - 0.3)) a -= 0.3; while (b < v + 4.6 && wall(b + 0.3)) b += 0.3; this.box(l, s * 7, (a + b) / 2, 1.24, b - a, 0, t, 'brick'); this.front(l, 'u', s * 6.38, -s, a, b, 0, t, 'apt'); }
    const F = this.mb.decor.filter(d => d.k === 'front' && Math.abs(d.nx * (cx - hx) + d.nz * (cz - hz)) > 0.1 && Math.hypot(Math.max(0, Math.abs((d.x0 + d.x1) / 2 - hx) - Math.abs(d.x1 - d.x0) / 2), Math.max(0, Math.abs((d.z0 + d.z1) / 2 - hz) - Math.abs(d.z1 - d.z0) / 2)) < 0.3), k = Math.abs(hx - cx) > 0.1 ? hz : hx; for (const d of F) (d.holes ||= []).push([k - 1.1, k + 1.1, y, y + 2.3]);
    this.mb.deco({ k: 'balcony', cx, cz, len: 4.6, dep: 1.8, y, w: 1.9, h: 2.2, hx, hz, off: off + 0.02, up: true, top: t, style: 'escape' }); this.clips.push({ x0: r[0] - 0.4, x1: r[1] + 0.4, z0: r[2] - 0.4, z1: r[3] + 0.4, y0: y - 0.18, y1: y + 6 });
    this.perch(l, s * 5.4, v, y, [[s * 4.1, v], [s * 4.1, v + 1.6]], { window: true }); const [bx, bz] = this.pt(l, s * 6.1, v); this.lights.push({ kind: 'bulb', x: bx, y: y + 2.1, z: bz, r: 7, c: [1, 0.72, 0.4], flick: 1 });
  }
  /** An alarm: a wall across the street with a gate in it. o.open = seconds to hold; o.sw = more switches that must be thrown; o.off = where the noise can be stopped (then the gate opens at once and the horde keeps coming until somebody gets there). */
  alarm(l, v, wall, h, id, panel, o) {
    if (wall) this.across(l, v, h, wall, [[-2, 2]], 0.8); this.dynBox(id, 'gate', l, 0, v, 4, 0.5, h, 'metal'); this.bulb(l, 0, v - 1.6, h + 0.2, [1, 0.25, 0.15], 10);
    const at = ([q, a, b]) => { const [x, z] = this.pt(q, a, b); return { x, y: 1.3, z }; }; this.crescendos.push({ l, ...at(panel), gate: id, open: o.open, panic: o.panic, label: o.label, sw: (o.sw || []).map(at), off: o.off ? { ...at(o.off), label: o.offLabel } : null, note: o.note || '', mob: o.mob || 1 });
  }
  /** One of the three places a run can begin. If it isn't this run's, its door is welded shut. */
  shelter(l, live, wall, guns) {
    this.roof(l, -LW, LW, 0, 8.5, 3.2); if (!live) { this.across(l, 8.5, 3.2, wall); this.box(l, 0, 8.16, 3, 0.1, 0, 2.5, 'metal'); this.box(l, 0, 8.86, 3, 0.1, 0, 2.5, 'metal'); return; }
    this.across(l, 8.5, 3.2, wall, [[-1.7, 1.7]]); this.safeDoor('doorS', l, 8.5, 'start'); this.bulb(l, 0, 4, 2.8, [0.95, 1, 0.9], 9);
    this.box(l, -4.5, 2.5, 3, 1, 0, 0.9, 'wood'); this.box(l, 4.1, 2.4, 3, 1, 0, 0.9, 'wood'); [[-5.2, 2.5], [-3.8, 2.5], [4.8, 2.4], [3.4, 2.4]].forEach(([u, v], i) => this.weapon(l, u, v, 1, guns[i]));
    for (const u of [-5, -3.4, 3.4, 5]) this.item(l, u, 6.6, ['medkit']); this.item(l, 0, 1.4, ['ammo']); this.startAt = l;
  }
}
const street = [1, 0.74, 0.44], cold = [0.85, 0.95, 1], warm = [1, 0.8, 0.5];

function harrow(k = 0) {
  const from = k % 3, weir = k >= 3, L = new Town();
  const A = [[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [0, 1], [0, 2], [1, 2], [2, 2]], R = [[5, 0], [4, 0], [3, 0], [3, 1], [4, 1], [5, 1], [5, 2], [4, 2], [3, 2]], M = [[0, 7], [1, 7], [2, 7], [2, 6], [1, 6], [0, 6], [0, 5], [1, 5], [2, 5]];
  L.cell(A, 'dirt', 'wood', 4.4); L.cell(R, 'dirt', 'metal', 5); L.cell(M, 'asphalt', 'brick', 6);
  L.cell([[2, 3], [3, 3], [2, 4], [3, 4]], 'concrete', 'brick', 7); L.cell([[3, 5], [3, 6], [3, 7], [4, 7], [5, 7]], 'asphalt', 'brick', 7); L.cell([[5, 6], [4, 6], [4, 5], [5, 5], [5, 4], [4, 4], [4, 3], [5, 3]], 'concrete', 'brick', 7);
  const T = [[6, 3], [6, 2], [6, 1], [6, 0], [7, 0], [8, 0], [8, 1], [7, 1], [7, 2], [8, 2], [8, 3], [7, 3], [7, 4], [8, 4], [8, 5], [8, 6], [8, 7], [9, 7], [10, 7], [10, 6], [9, 6], [9, 5], [10, 5], [10, 4]];
  L.cell(weir ? [[6, 6], [6, 5], [6, 4], ...T, [11, 4], [11, 5], [11, 6]] : [...T, [9, 4], [9, 3], [9, 2], [10, 2], [10, 3], [11, 3]], 'asphalt', 'brick', 7);
  L.cell([[12, 3]], 'wood', 'wood', 1); L.cell([[12, 6]], 'concrete', 'concrete', 1);
  L.cell([[13, 3], [13, 4], [13, 5], [14, 5], [14, 6], [14, 7], [13, 7], [13, 6]], 'dirt', 'wood', 5.4); L.cell([[14, 3], [15, 3], [14, 4], [15, 4]], 'concrete', 'metal', 7);
  L.cell([[16, 3], [17, 3], [18, 3], [18, 2], [17, 2], [16, 2], [15, 2], [14, 2], [14, 1], [15, 1], [16, 1], [16, 0], [15, 0]], 'dirt', 'stone', 5.4); L.cell([[16, 4], [17, 4], [18, 4], [18, 5], [17, 5], [16, 5], [15, 5], [15, 6], [16, 6], [16, 7], [15, 7]], 'asphalt', 'concrete', 6);
  L.chain(...A, [2, 3]); L.chain(...R, [3, 3]); L.chain(...M, [2, 4]);
  for (const [a, b] of [[[2, 3], [3, 3]], [[3, 3], [3, 4]], [[3, 4], [2, 4]], [[2, 4], [2, 3]], [[14, 3], [15, 3]], [[15, 3], [15, 4]], [[15, 4], [14, 4]], [[14, 4], [14, 3]]]) L.link(a, b);          // the square and the sawmill are open inside
  L.link([3, 4], [3, 5], [-2, 2]); L.chain([3, 5], [3, 6], [3, 7], [4, 7], [5, 7], [5, 6]);
  L.chain(...T); L.link([6, 0], [7, 0], [-6.4, -1]);
  if (weir) { L.link([5, 6], [6, 6], [-3, 3]); L.chain([6, 6], [6, 5], [6, 4], [6, 3]); L.chain([10, 4], [11, 4], [11, 5], [11, 6]); L.link([11, 6], [12, 6], [-2, 2]); L.link([12, 6], [13, 6], [-2.6, 2.6]); } else { L.chain([5, 6], [4, 6], [4, 5], [5, 5], [5, 4], [4, 4], [4, 3], [5, 3]); L.link([5, 3], [6, 3], [2, 6]); L.chain([10, 5], [10, 4], [9, 4], [9, 3], [9, 2], [10, 2], [10, 3], [11, 3]); L.link([11, 3], [12, 3], [-2, 2]); L.link([12, 3], [13, 3], [-5, 5]); }
  L.chain([13, 6], [13, 7], [14, 7], [14, 6], [14, 5], [13, 5], [13, 4]); L.link([13, 4], [14, 4], [-3, 3]); L.link([13, 3], [14, 3], [-3, 3]);
  L.link([15, 3], [16, 3], [-3, 3]); L.link([15, 4], [16, 4], [-3, 3]);
  L.chain([16, 3], [17, 3], [18, 3], [18, 2], [17, 2], [16, 2], [15, 2], [14, 2], [14, 1], [15, 1], [16, 1], [16, 0], [15, 0]); L.chain([16, 4], [17, 4], [18, 4], [18, 5], [17, 5], [16, 5], [15, 5], [15, 6], [16, 6], [16, 7], [15, 7]);
  const river = []; for (let r = 0; r < ROWS; r++) if (!(r === 3 || r === 6)) river.push([12, r]);
  L.masonry(river, [[15, 8], [16, 8], [14, 8]]);

  // ================================================================ three ways into town (f: the side each street turns off to)
  // ---- Pinewood trailer court
  const A1 = L.street(E(0), cz(0), 'e'), A2 = L.street(E(3), cz(1), 'w'), A3 = L.street(E(0), cz(2), 'e');
  L.shelter(A1, from === 0, 'wood', ['smg', 'mossberg', 'mp5', 'shotgun']);
  L.trailer(A1, -4.6, 16.5, true, [0.42, 0.46, 0.42]); L.trailer(A1, 4.5, 24, true, [0.5, 0.42, 0.34]); L.trailer(A1, -1.8, 34, false, [0.36, 0.42, 0.5]); L.car(A1, 3.8, 14, true, 'olive'); L.fire(A1, 0.4, 28.6); L.lamp(A1, 5.8, 17.6, 5, street, 12); L.lamp(A1, -5.8, 30, 5, street, 12);
  L.item(A1, -5.6, 23.4, ['pills', 'medkit']); L.item(A1, -5.8, 39.6, ['pipe', 'molotov']); L.oil(A1, 5.9, 30.6); L.oil(A1, -1.9, 21.9);
  L.trailer(A2, 3.4, 10.5, false, [0.46, 0.36, 0.33]); L.trailer(A2, -4.6, 21, true, [0.44, 0.45, 0.38]); L.box(A2, 3.4, 18, 2, 1.2, 0, 1.2, 'wood'); L.fire(A2, 1.2, 15.4); L.lamp(A2, 5.8, 21, 5, street, 12); L.item(A2, 5.7, 14.4, ['molotov', 'bile']); L.item(A2, -5.8, 14, ['ammo']); L.oil(A2, 5.9, 23.6);
  if (from === 0) L.alarm(A2, 26, 'wood', 4.4, 'gateA', [A2, 4.2, 25.2], { mob: 0.35, open: 3, panic: 55, label: 'OPEN THE PARK GATE', off: [A3, -3.2, 25.4], offLabel: 'SHUT OFF THE STORM SIREN', note: 'THE STORM SIREN IS ON! FIND THE SWITCH AND SHUT IT OFF' }); else L.across(A2, 26, 4.4, 'wood', [[-2, 2]], 0.8);
  L.car(A2, -3.8, 32, true, 'blue'); L.trailer(A2, -3.6, 38, false, [0.5, 0.48, 0.42]); L.lamp(A2, -5.8, 29, 5, street, 11); L.oil(A2, 1.6, 30.4); L.item(A2, 5.6, 29, ['pills', 'medkit']);
  L.trailer(A3, 4.6, 9.5, true, [0.38, 0.44, 0.46]); L.trailer(A3, -3.2, 18.4, false, [0.48, 0.4, 0.36]); L.box(A3, -3.2, 26.2, 0.6, 0.6, 0, 6.5, 'metal'); L.shape(A3, -3.2, 26.2, 1.5, 1.5, 6.4, 7.2, [0.6, 0.5, 0.1], 0.3);
  L.police(A3, -1, 34.4, [1, 1]); L.fire(A3, 2.4, 22.4); L.lamp(A3, 5.8, 20, 5, street, 12); L.lamp(A3, 5.8, 31, 5, street, 11); L.item(A3, 5.6, 16.6, ['pipe', 'pills']); L.oil(A3, 5.9, 26); L.balcony(A3, 1, 24);
  L.perch(A1, -4.6, 16.5, 2.92, [[-2.4, 16.5]]); L.perch(A1, 4.5, 24, 2.92, [[2.2, 24]]); L.perch(A1, -1.8, 34, 2.92, [[-1.8, 31.8]]); L.perch(A2, 3.4, 10.5, 2.92, [[3.4, 12.8]]); L.perch(A2, -4.6, 21, 2.92, [[-2.4, 21]]); L.perch(A3, 4.6, 9.5, 2.92, [[2.4, 9.5]]); L.perch(A3, -3.2, 18.4, 2.92, [[-3.2, 20.6]]);

  // ---- the rail sidings
  const R1 = L.street(E(6), cz(0), 'w'), R2 = L.street(E(3), cz(1), 'e'), R3 = L.street(E(6), cz(2), 'w');
  L.shelter(R1, from === 1, 'metal', ['mp5', 'shotgun', 'smg', 'mossberg']);
  for (const [l, u] of [[R1, 0], [R2, 0], [R3, 0]]) for (const s of [-0.75, 0.75]) L.shape(l, u + s, 25.5, 0.1, 33, 0, 0.09, [0.3, 0.27, 0.24], 0.01, 'metal');
  L.boxcar(R1, -4.4, 18, 11, [0.4, 0.2, 0.14]); L.boxcar(R1, 2.6, 28, 11, [0.24, 0.3, 0.26]); L.block(R1, 4.6, 14, 2.5, 3, 1.95, 'rust', null, 'generator'); L.lamp(R1, 5.8, 20, 6, cold, 14); L.lamp(R1, -5.8, 27.5, 6, cold, 14); L.item(R1, -5.7, 26, ['pills', 'medkit']); L.item(R1, 5.8, 17.6, ['pipe', 'molotov']); L.oil(R1, -2, 25.6); L.oil(R1, -1.4, 26.3); L.fire(R1, -3.4, 36);
  L.boxcar(R2, 4.3, 14, 11, [0.3, 0.28, 0.26]); L.boxcar(R2, -1, 19.4, 8, [0.42, 0.22, 0.13]); L.lamp(R2, -5.8, 12, 6, cold, 14); L.item(R2, -5.7, 17, ['ammo']); L.item(R2, 5.6, 21.6, ['bile', 'molotov']); L.oil(R2, -5.9, 22.4);
  if (from === 1) L.alarm(R2, 28, 'metal', 5, 'gateR', [R2, 4.4, 27.2], { mob: 0.4, open: 24, panic: 40, label: 'RELEASE THE YARD GATE' }); else L.across(R2, 28, 5, 'metal', [[-2, 2]], 0.8);
  L.block(R2, -3.6, 33.6, 5.4, 2.5, 2.6, 'rust'); L.lamp(R2, 5.8, 31.4, 6, cold, 12); L.item(R2, -5.7, 30.6, ['pills', 'medkit']); L.oil(R2, 5.9, 25);
  L.boxcar(R3, -4.3, 21, 13, [0.26, 0.3, 0.34]); L.boxcar(R3, 3.6, 12, 11, [0.4, 0.21, 0.14]); L.locker(R3, 1, 23.4, [1, 1]); L.lamp(R3, 5.8, 28, 6, cold, 14); L.fire(R3, 1.2, 30.6); L.item(R3, -5.8, 30, ['pipe', 'pills']); L.oil(R3, -5.9, 11); L.balcony(R3, -1, 35);
  L.perch(R1, -4.4, 18, 3.32, [[-2, 18]]); L.perch(R1, 2.6, 28, 3.32, [[0.2, 28]]); L.perch(R2, 4.3, 14, 3.32, [[1.9, 14]]); L.perch(R2, -1, 19.4, 3.32, [[-3.4, 19.4]]); L.perch(R3, -4.3, 21, 3.32, [[-1.9, 21]]); L.perch(R3, 3.6, 12, 3.32, [[1.2, 12]]);

  // ---- the Wayside motel
  const M1 = L.street(E(0), cz(7), 'e'), M2 = L.street(E(3), cz(6), 'w'), M3 = L.street(E(0), cz(5), 'e');
  L.shelter(M1, from === 2, 'brick', ['shotgun', 'smg', 'mossberg', 'mp5']);
  L.along(M1, 2.6, 12, 27, 3.2, 'concrete', [[13.4, 15.4], [18.4, 20.4], [23.6, 25.6]], 0.3); for (const v of [12, 17, 22, 27]) L.across(M1, v, 3.2, 'concrete', [], 0.3, 2.6, LW); L.roof(M1, 1.2, LW, 11.6, 27.4, 3.2, 'wood');       // a row of rooms, doors open
  for (const v of [14.4, 19.4, 24.6]) { L.box(M1, 5.3, v, 1.9, 1.6, 0, 0.55, 'plain', { vis: false }); L.shape(M1, 5.3, v, 1.9, 1.6, 0, 0.5, [0.34, 0.24, 0.24], 0.12); L.bulb(M1, 4.4, v, 2.8, warm, 5, 1); }
  L.car(M1, -3.6, 14, true, 'red'); L.car(M1, -4.2, 22, true, 'blue'); L.lamp(M1, -5.8, 18, 5, street, 13); L.box(M1, -2, 30.6, 0.5, 0.5, 0, 6, 'metal'); L.shape(M1, -2, 30.6, 3.4, 0.4, 4.6, 6.4, [0.5, 0.1, 0.09], 0.1); L.bulb(M1, -2, 29.9, 5, [1, 0.3, 0.25], 10, 1);
  L.item(M1, 5.8, 21, ['medkit', 'pills']); L.item(M1, 3.7, 16.2, ['pills', 'bile']); L.oil(M1, -5.9, 26.6); L.car(M1, 2.6, 33.4, false, 'olive'); L.item(M1, 5.8, 39.8, ['pipe', 'molotov']);
  L.along(M2, -1.6, 14, 22, 1.1, 'concrete'); L.car(M2, 3.8, 11, true, 'rust'); L.block(M2, -4.6, 18, 2.1, 3, 1.4, 'olive', null, 'dumpster'); L.lamp(M2, 5.8, 17, 5, street, 13); L.fire(M2, 1.4, 20.4); L.item(M2, 5.8, 21, ['ammo']); L.item(M2, -5.7, 21, ['molotov', 'bile']); L.oil(M2, 5.9, 23.6);
  if (from === 2) L.alarm(M2, 27, 'brick', 4.6, 'gateM', [M2, 4.4, 26.2], { mob: 0.4, open: 10, panic: 45, label: 'THROW THE BREAKER (1 OF 2)', sw: [[M2, -5.9, 15.4]], note: 'BOTH BREAKERS HAVE TO BE ON! ONE BY THE GATE, ONE BEHIND THE DUMPSTER' }); else L.across(M2, 27, 4.6, 'brick', [[-2, 2]], 0.8);
  L.car(M2, -3.8, 33.6, true, 'olive'); L.lamp(M2, -5.8, 30, 5, street, 12); L.item(M2, 5.6, 30.4, ['pills', 'medkit']); L.oil(M2, 1.8, 36);
  L.across(M3, 14, 3.4, 'brick', [[-5.2, -1.8]]); L.across(M3, 25, 3.4, 'brick', [[1.8, 5.2]]); L.roof(M3, -LW, LW, 14, 25, 3.4); L.box(M3, 1.6, 17.6, 7.6, 1, 0, 1.1, 'wood'); L.box(M3, -4.8, 21.6, 2.4, 1.4, 0, 0.9, 'wood'); L.bulb(M3, 0, 19.4, 3, warm, 9, 1);      // the diner
  L.table(M3, -5.2, -1.8, 14, 0.6, 15.3); L.ext(M3, 5, 20.6, 1); L.item(M3, 5.7, 20.8, ['pills', 'medkit']); L.item(M3, -5.8, 23.6, ['pipe', 'molotov']); L.police(M3, 1, 31.4, [1, 1]); L.lamp(M3, -5.8, 29, 5, street, 12); L.fire(M3, -3.6, 33); L.balcony(M3, -1, 36);
  L.perch(M1, 3.8, 14, 3.55, [[0.6, 14]]); L.perch(M1, 3.8, 25, 3.55, [[0.6, 25]]); L.perch(M3, 3, 15, 3.75, [[3, 12.6]]); L.perch(M3, -3, 24, 3.75, [[-3, 26.4]]);

  // ================================================================ Mill Square: the three ways meet
  const Q = L.street(E(3), -14, 's');
  L.box(Q, 0, 13, 4.4, 4.4, 0, 0.45, 'stone'); L.box(Q, 0, 13, 2.6, 2.6, 0.45, 6.6, 'brick'); L.box(Q, 0, 13, 3.4, 3.4, 6.6, 7, 'wood'); L.shape(Q, 0, 13, 0.5, 0.5, 7, 9.4, [0.3, 0.29, 0.27], 0.1, 'metal'); L.bulb(Q, 0, 10.8, 5.4, [1, 0.5, 0.3], 14);        // the mill's whistle tower
  L.car(Q, -7.6, 8, true, 'rust'); L.car(Q, 5.4, 7.4, false, 'blue'); L.car(Q, -4.8, 19.6, false, 'olive'); L.block(Q, 9.6, 16, 2.7, 5.4, 2.98, 'concrete', [0.5, 0.48, 0.42], 'truck'); L.box(Q, 6.2, 22.4, 4, 0.8, 0, 1.1, 'sand'); L.box(Q, -9.8, 14, 3, 0.8, 0, 1.1, 'sand');
  L.fire(Q, -3.4, 7); L.fire(Q, 5.2, 18.6); for (const [u, v] of [[-12.6, 4], [12.6, 6], [-12.6, 24], [12.6, 24]]) L.lamp(Q, u, v, 5.5, street, 14); L.oil(Q, -10.6, 9.6); L.oil(Q, 3.4, 23.6); L.oil(Q, 12.8, 12.4); L.oil(Q, 12.8, 13.2);
  { const [x, z] = L.pt(Q, -11.2, 19.4); L.scene('stretcher', Q, -11.2, 19.4, 0, 1); L.box(Q, -11.2, 19.4, 0.7, 1.9, 0, 0.8, 'plain', { vis: false }); L.item(Q, -10, 18.8, ['medkit'], true); L.item(Q, -10, 20.4, ['pills', 'medkit'], true); }
  L.item(Q, 11.6, 9, ['molotov', 'pipe']); L.item(Q, 1.2, 25.8, ['ammo']); L.item(Q, -6, 2.6, ['pills', 'bile']); L.item(Q, 12.4, 20.4, ['pipe', 'bile']); L.perch(Q, 9.6, 16, 3, [[7.4, 16]]);
  const P1 = L.street(cx(3), 14, 's'), P2 = L.street(E(4), cz(7), 'e');
  L.alarm(P1, 0, null, 5, 'gateQ', [Q, 10.6, 27.2], { mob: 0.6, open: 28, panic: 46, label: 'BLOW THE MILL WHISTLE', note: 'THE WHISTLE OPENS MAIN STREET, AND THE WHOLE TOWN HEARD IT' });
  // ---- Main Street: through the general store, round to the river
  L.locker(P1, -1, 5, [2, 2]); L.across(P1, 10, 3.6, 'brick', [[1.8, 5.2]]); L.across(P1, 23, 3.6, 'brick', [[-5.2, -1.8]]); L.roof(P1, -LW, LW, 10, 23, 3.6, 'wood'); L.box(P1, -1.8, 13.6, 1, 5, 0, 1.8, 'wood'); L.box(P1, 1.6, 18.8, 6, 0.9, 0, 1.7, 'wood'); L.box(P1, -5.6, 17.6, 1.2, 4, 0, 2, 'wood');
  L.bulb(P1, 3.6, 13, 3.1, warm, 8, 1); L.bulb(P1, -3.4, 20.6, 3.1, cold, 8); L.table(P1, 1.8, 5.2, 10, 0.6, 11.2); L.ext(P1, 5, 15.6, 1); L.bench(P1, 1, 21.3); L.item(P1, -4.4, 12, ['medkit', 'pills']); L.item(P1, 5.7, 17.2, ['pills', 'bile']);
  L.car(P1, 3.6, 27.4, true, 'red'); L.lamp(P1, -5.8, 27, 5, street, 13); L.oil(P1, -5.9, 31); L.balcony(P1, -1, 34); L.item(P1, -5.6, 38.6, ['ammo']); L.balcony(P1, 1, 5.6); closet(L, 'closetP', P1, 1, 28 - 3.9 + 0.1, 'brick', 'wood');
  L.perch(P1, -3, 11, 3.95, [[-3, 8.6]]); L.perch(P1, 3, 22, 3.95, [[3, 24.4]]);
  L.car(P2, 2.6, 5, false, 'olive'); L.box(P2, -3.4, 8.4, 5, 0.8, 0, 1.1, 'sand'); L.fire(P2, 3.4, 10.6); L.lamp(P2, 5.8, 13, 5, street, 13); L.box(P2, 3.8, 19, 3.8, 0.8, 0, 1.1, 'sand'); L.item(P2, 5.8, 8, ['pipe', 'molotov']); L.item(P2, 5.8, 24, ['medkit', 'pills']); L.oil(P2, -5.9, 11.6); L.balcony(P2, -1, 5);
  const P3 = L.street(E(6), cz(6), 'w'); L.lamp(P3, 5.8, 11.6, 5, street, 12);
  // ================================================================ the old town: climb through the tenement, past the church and the school, down to the river
  const O = { open: true, style: 'apt', inner: 'wall', wall: 'brick', roof: 'concrete', cold, warm, guns: 'locker', lamp: (q, l, u, v) => q.lamp(l, u, v, 5, street, 12), wreck: (q, l, u, v, al) => q.car(l, u, v, al, 'rust') };
  if (weir) {
    const V0 = L.street(cx(6), 42, 'n'); L.car(V0, 3.8, 12, true, 'olive'); L.box(V0, -3.4, 18, 4, 0.8, 0, 1.1, 'sand'); L.car(V0, -3.6, 26, false, 'blue'); L.fire(V0, 1.6, 21); L.lamp(V0, -5.8, 10, 5, street, 13); L.lamp(V0, 5.8, 29, 5, street, 13); L.item(V0, 5.6, 17, ['pills', 'medkit']); L.item(V0, -5.7, 31, ['pipe', 'molotov']); L.item(V0, 5.7, 36, ['ammo']); L.oil(V0, 5.9, 24); L.oil(V0, -5.9, 14.4); L.balcony(V0, 1, 33); L.balcony(V0, -1, 22);
    put(L, 'suitcases', V0, -5, 8, 1, 0); put(L, 'spilled', V0, 2.4, 30, 0, -1); put(L, 'bike', V0, 3, 7, 0, 1); put(L, 'news', V0, -6, 28.6, 1, 0); L.tale(V0, 5, 20, 1, 0, 'flyer'); L.tale(V0, -4, 36, -1, 0, 'paint');
  }
  const T1 = L.street(cx(6), 0, 'n'); MORE.flats(L, T1, 1, { ...O, quiet: true });
  // ---- Church Street: the green, then the church itself
  const T2 = L.street(E(7), cz(0), 'e'), T3 = L.street(E(9), cz(1), 'w');
  L.box(T2, -3.4, 8, 4, 0.12, 0, 0.9, 'wood'); L.car(T2, 3.4, 7, true, 'red'); put(L, 'memorial', T2, -4.6, 12, 0, 1); put(L, 'memorial', T2, -5.8, 15.6, 1, 0); put(L, 'evac', T2, 1, 13, -1, 0); put(L, 'suitcases', T2, 5, 13.6, -1, 0); L.lamp(T2, 5.8, 11, 5, street, 13); L.fire(T2, -1, 17); L.item(T2, 5.7, 17, ['pills', 'pipe']); L.item(T2, -5.7, 4.6, ['ammo']); L.oil(T2, 5.9, 20); L.balcony(T2, -1, 21); L.tale(T2, 4, 9.4, 1, 0, 'flyer');
  for (const v of [4, 24]) { L.across(T3, v, 5.4, 'stone', [v === 4 ? [-1.7, 1.7] : [-5.2, -1.8]], 0.7); L.box(T3, v === 4 ? 0 : -3.5, v, 3.4, 0.7, 2.8, 5.4, 'stone'); } L.roof(T3, -LW, LW, 4, 24, 5.4, 'wood'); L.box(T3, 0, 4, 4.4, 1, 5.75, 13, 'stone'); L.gable(T3, 0, 4, 4.4, 2, 13);
  for (const v of [8.6, 11.6, 14.6, 17.6]) for (const u of [-3.6, 3.6]) { L.box(T3, u, v, 4.2, 0.55, 0, 0.5, 'wood'); L.box(T3, u, v + 0.3, 4.2, 0.1, 0, 1.0, 'wood'); } L.box(T3, 2.6, 22, 6, 2.4, 0, 0.3, 'wood'); L.box(T3, 3, 22, 1.6, 0.8, 0.3, 1.3, 'marble');
  put(L, 'memorial', T3, 4.8, 20.2, 0, -1); put(L, 'cot', T3, -5.8, 20.6, 0, 1); put(L, 'bed', T3, 5.6, 6.2, 0, 1); put(L, 'backpack', T3, -4.4, 6.2, 0, -1); L.bulb(T3, 0, 8, 4.6, warm, 10, 1); L.bulb(T3, 3, 20, 4.4, [1, 0.6, 0.3], 9, 1); L.item(T3, -5.7, 17.6, ['medkit', 'pills']); L.item(T3, 5.8, 12.9, ['molotov', 'bile']); L.table(T3, -1.7, 1.7, 4, 4, 5.6); L.ext(T3, -5, 14, -1); L.tale(T3, 4.4, 21, 0, 1); L.tale(T3, -5, 10, -1, 0, 'paint');
  // ---- Garden Row: the yellow house, front room, kitchen and out by the tomatoes
  const T4 = L.street(E(7), cz(2), 'e'), T5 = L.street(E(9), cz(3), 'w');
  for (const [v, a, b] of [[7, 1.4, 3.8], [21, -3.8, -1.4]]) { L.across(T4, v, 2.9, 'wood', [[a, b]], 0.4); L.box(T4, (a + b) / 2, v, b - a, 0.4, 2.3, 2.9, 'wood'); } L.box(T4, 0, 14, 13, 14.4, 2.9, 6.1, 'wood'); L.gable(T4, 0, 14, 13, 14.4, 6.1); L.front(T4, 'v', 6.8, -1, -LW, LW, 0, 6.1, 'house'); L.front(T4, 'v', 21.2, 1, -LW, LW, 0, 6.1, 'house'); L.across(T4, 14, 2.9, 'wood', [[-2.4, 0]], 0.3);
  porch(L, T4, 2.6, 5.6, 6, 2.2, [[-0.2, 4.7], [5.4, 4.7]]); L.perch(T4, 2.6, 5.6, 3.1, [[2.6, 3.4]], { window: true });
  put(L, 'sofa', T4, -5.8, 10.4, 1, 0); put(L, 'tv', T4, -2.4, 7.7, 0, 1); put(L, 'chairdown', T4, 4.6, 10, 1, 0); put(L, 'dinner', T4, 3.4, 17.4, 0, -1); put(L, 'fridge', T4, -6, 16.4, 1, 0); L.bulb(T4, -2, 10.4, 2.6, warm, 8, 1); L.bulb(T4, 2, 17.4, 2.6, warm, 8); L.item(T4, 5.6, 12.6, ['medkit', 'pills']); L.item(T4, -5.6, 19.6, ['pipe', 'molotov']); L.ext(T4, 4, 12, 1); L.tale(T4, 4.6, 15.6, 1, 0); L.tale(T4, 0, 24, 0, -1, 'flyer');
  L.car(T5, 3.8, 9, true, 'blue'); for (const v of [13, 15, 17]) L.box(T5, -4, v, 3.6, 0.7, 0, 0.35, 'dirt'); put(L, 'stroller', T5, 1.6, 6.4, 0.3, 1); put(L, 'bike', T5, 2.6, 15, 0, 1); put(L, 'bodybag', T5, -2, 20.6, 1, 0.2); L.box(T5, 3.8, 19.6, 3.6, 0.8, 0, 1.1, 'sand'); L.lamp(T5, -5.8, 10, 5, street, 13); L.fire(T5, 0.6, 21.6); L.item(T5, 5.7, 14, ['ammo']); L.item(T5, -5.7, 7, ['pills', 'bile']); L.oil(T5, -5.9, 22.4); L.oil(T5, 5.9, 5.4); L.balcony(T5, 1, 22.5); L.balcony(T5, -1, 5);
  // ---- the school: a corridor of lockers and two classrooms, then its bell opens the lower streets
  const T6 = L.street(E(7), cz(4), 'e'), T7 = L.street(cx(8), 14, 's');
  L.across(T6, 6, 3.3, 'stone', [[-5.2, -1.8]], 0.6); L.across(T6, 21, 3.3, 'stone', [[1.4, 3.8]], 0.6); L.roof(T6, -LW, LW, 6, 21, 3.3); L.front(T6, 'v', 6, -1, -LW, LW, 0, 9.7, 'office', { solid: 3.65, mat: 'stone' }); L.along(T6, -1.2, 6, 21, 3.3, 'wall', [[15.8, 18.2]], 0.35); L.across(T6, 13.4, 3.3, 'wall', [[1.4, 3.8]], 0.35, -1, LW);
  for (const [u, v] of [[1, 8.4], [3.4, 8.4], [5.4, 10.8], [1, 11]]) { put(L, 'chair', T6, u, v, 0, 1); L.box(T6, u, v + 0.75, 0.9, 0.5, 0, 0.7, 'wood'); } put(L, 'desk', T6, 5, 19.6, 0, -1); put(L, 'chairdown', T6, 2.8, 16.4, 1, 0); put(L, 'bed', T6, 5.6, 15.4, 0, 1); put(L, 'bed', T6, -0.4, 19.4, 0, 1); put(L, 'backpack', T6, -5.6, 12.4, 1, 0); put(L, 'backpack', T6, -5.8, 14, 1, 0); put(L, 'backpack', T6, -2.2, 10, -1, 0);
  L.bulb(T6, -3.6, 10, 3, cold, 8, 1); L.bulb(T6, 3, 10, 3, cold, 8); L.bulb(T6, 3, 17, 3, [1, 0.4, 0.25], 7, 1); L.item(T6, 5.6, 7.6, ['pills', 'medkit']); L.item(T6, -5.7, 18.6, ['medkit']); L.item(T6, -5.7, 8, ['pipe', 'bile']); L.ext(T6, -4, 12, -1); L.tale(T6, -4, 9, -1, 0); L.tale(T6, 5, 18, 1, 0); L.tale(T6, -4, 16.6, -1, 0, 'paint');
  L.alarm(T7, 2, 'brick', 5, 'gateT', [T7, 4.4, 1.2], { mob: 0.5, open: 22, panic: 42, label: 'RING THE SCHOOL BELL', note: 'THE BELL IS WIRED TO THE GATE. IT WILL NOT STOP RINGING UNTIL IT IS OPEN' });
  L.block(T7, -2.4, 12, 8, 2.94, 3, 'olive', null, 'bus'); L.car(T7, 3.6, 21, true, 'red'); L.box(T7, -3.6, 25, 3.6, 0.8, 0, 1.1, 'sand'); L.locker(T7, 1, 30, [2, 2]); L.lamp(T7, 5.8, 15, 5, street, 13); L.lamp(T7, -5.8, 27, 5, street, 13); L.fire(T7, 0.4, 28); L.item(T7, -5.7, 18, ['pills', 'medkit']); L.item(T7, 5.7, 24.4, ['molotov', 'pipe']); L.item(T7, -5.7, 34, ['medkit', 'pills']); L.oil(T7, -5.9, 8); L.oil(T7, 5.9, 35); L.balcony(T7, -1, 21.6); L.balcony(T7, 1, 37); closet(L, 'closetS', T7, -1, 36.6, 'brick', 'wood'); L.perch(T7, -2.4, 12, 3, [[-2.4, 14.6]]);
  put(L, 'stroller', T7, 1.4, 17, 0.2, 1); put(L, 'suitcases', T7, -5, 14.8, 1, 0); put(L, 'bodybag', T7, 1.4, 33, 0.2, 1); put(L, 'evac', T7, -1.6, 5.4, 0, -1); L.tale(T7, -4, 30, -1, 0, 'flyer'); L.tale(T7, 4.6, 26, 1, 0);
  // ---- the quay streets: a chandler's shop, a clinic tent, down to whichever crossing still stands
  const T8 = L.street(E(9), cz(7), 'e'), T9 = L.street(E(11), cz(6), 'w'), T10 = L.street(E(9), cz(5), 'e');
  L.across(T8, 6, 3.6, 'brick', [[1.8, 5.2]]); L.across(T8, 22, 3.6, 'brick', [[-5.2, -1.8]]); L.roof(T8, -LW, LW, 6, 22, 3.6, 'wood'); L.front(T8, 'v', 6, -1, -LW, LW, 0, 6.6, 'shop', { solid: 3.95, mat: 'brick' }); for (const u of [-3.4, 1.2]) { L.box(T8, u, 13.6, 0.9, 7.4, 0, 1.92, 'metal', { vis: false }); for (let v = 10.6; v < 17; v += 1.24) for (const q of [-1, 1]) { const [x, z] = L.pt(T8, u + q * 0.24, v), [a, b] = L.pt(T8, u + q * 2, v); L.mb.deco({ k: 'scene', model: 'shelves', x, z, y: 0, yaw: Math.atan2(a - x, b - z) }); } }
  put(L, 'cart', T8, 3, 9.6, 0.4, 1); put(L, 'spilled', T8, -0.8, 19, 0, -1); put(L, 'fridge', T8, 6, 19, -1, 0); L.bulb(T8, 3, 10, 3.2, cold, 8, 1); L.bulb(T8, -3, 19, 3.2, warm, 8, 1); L.item(T8, 5.7, 14, ['medkit', 'pills']); L.item(T8, -5.8, 12, ['molotov', 'pipe', 'bile']); L.item(T8, 3.4, 20.4, ['ammo']); L.table(T8, 1.8, 5.2, 6, 0.2, 7.3); L.ext(T8, 5, 11, 1); L.perch(T8, 3, 21, 3.95, [[3, 23.6]]); L.tale(T8, 5, 16.4, 1, 0, 'flyer');
  L.roof(T9, 2.4, 6.2, 8, 16, 2.7, 'sand'); for (const u of [2.5, 6.1]) for (const v of [8.1, 15.9]) post(L, T9, u, v, 2.7); put(L, 'cot', T9, 5.4, 9.6, 0, 1); put(L, 'cot', T9, 5.4, 13.6, 0, 1); put(L, 'bodybag', T9, 3.2, 10, 0, 1); put(L, 'bodybag', T9, 3.2, 13, 0, 1); put(L, 'radio', T9, -5.6, 12, 1, 0); put(L, 'camp', T9, -4.6, 8.4, 0, -1); L.box(T9, -3.6, 17, 3.6, 0.8, 0, 1.1, 'sand'); L.bulb(T9, 4.4, 12, 2.5, cold, 8, 1); L.lamp(T9, -5.8, 14.6, 5, street, 13); L.item(T9, 3.8, 11.4, ['medkit']); L.item(T9, -5.7, 20, ['pipe', 'molotov']); L.oil(T9, 0.4, 7); L.oil(T9, 5.9, 19); L.balcony(T9, -1, 21.6); L.tale(T9, -4.6, 6, -1, 0);
  L.car(T10, -3.8, 8, true, 'rust'); L.car(T10, 3.2, 15, false, 'olive'); L.box(T10, -3.4, 19, 3.6, 0.8, 0, 1.1, 'sand'); L.lamp(T10, 5.8, 9, 5, street, 13); L.fire(T10, 1.2, 20); L.item(T10, -5.7, 14, ['pills', 'medkit']); L.item(T10, 5.7, 20, ['ammo']); L.oil(T10, -5.9, 22); L.balcony(T10, 1, 5.4); put(L, 'news', T10, 6, 12, -1, 0); put(L, 'spilled', T10, -2, 13, 0, -1); L.tale(T10, 4, 7.4, 1, 0, 'paint');
  let V2, V3;
  if (weir) {
    const T11 = L.street(E(10), cz(4), 'e'); L.car(T11, 3.6, 8, true, 'blue'); L.lamp(T11, -5.8, 9, 5, street, 12); L.oil(T11, 5.9, 14.4);
    V3 = L.street(cx(11), 0, 's'); L.box(V3, 3.8, 11.6, 4.8, 4.6, 0, 3.2, 'brick'); L.box(V3, -4.2, 20, 3, 0.8, 0, 1.1, 'concrete'); L.block(V3, 3.4, 26, 2.5, 3, 1.95, 'rust', null, 'generator'); L.car(V3, -3.6, 29, true, 'rust'); L.box(V3, 3.6, 33, 3.6, 0.8, 0, 1.1, 'sand'); L.box(V3, -3, 36.4, 3, 0.8, 0, 1.1, 'sand'); L.lamp(V3, -5.8, 16, 5, street, 13); L.lamp(V3, 5.8, 36, 5, street, 13); L.fire(V3, 0, 23); L.item(V3, -5.7, 24, ['medkit', 'pills']); L.item(V3, 5.7, 29.6, ['molotov', 'pipe', 'bile']); L.item(V3, 5.6, 40, ['ammo']); L.item(V3, -5.7, 34, ['pills', 'medkit']); L.oil(V3, -5.9, 11); L.oil(V3, 5.9, 21.4); L.balcony(V3, -1, 7); L.perch(V3, 3.8, 11.6, 3.2, [[0.8, 11.6]]); put(L, 'bodybag', V3, -1.4, 31.4, 0.3, 1); L.tale(V3, -4, 26.4, -1, 0); L.tale(V3, 4, 36, 1, 0, 'paint');
  } else {
    const T11 = L.street(E(11), cz(4), 'w'), V1 = L.street(cx(9), 0, 'n'); L.car(T11, 3.6, 9, true, 'blue'); L.box(T11, -3.4, 14, 4, 0.8, 0, 1.1, 'sand'); L.lamp(T11, -5.8, 9, 5, street, 12); L.oil(T11, 5.9, 16); L.item(T11, 5.7, 5.6, ['pills', 'medkit']); L.balcony(T11, 1, 21.6); put(L, 'suitcases', T11, -4.8, 18, 1, 0);
    L.block(V1, 3.6, 10, 2.7, 5.4, 2.98, 'concrete', [0.5, 0.48, 0.42], 'truck'); L.box(V1, -3.6, 15, 3.6, 0.8, 0, 1.1, 'sand'); L.lamp(V1, -5.8, 11, 5, street, 13); L.fire(V1, 0.6, 18); L.item(V1, -5.7, 8, ['pipe', 'molotov']); L.item(V1, 5.7, 16.6, ['medkit', 'pills']); L.oil(V1, 5.9, 20); L.balcony(V1, -1, 21.6); put(L, 'bodybag', V1, -1, 9, 0.2, 1); L.perch(V1, 3.6, 10, 3, [[1.2, 10]]); L.tale(V1, -4, 5, -1, 0, 'flyer');
    const V4 = L.street(cx(10), -28, 's'); V2 = L.street(E(11), cz(3), 'e'); L.box(V4, 3.4, 9, 4, 0.8, 0, 1.1, 'sand'); L.car(V4, -3.8, 12, true, 'olive'); L.item(V4, 5.7, 5.4, ['ammo']); L.item(V4, 5.7, 12, ['pills', 'bile']); L.oil(V4, -5.9, 17); L.lamp(V4, 5.8, 15, 5, street, 12); L.balcony(V4, 1, 20); put(L, 'evac', V4, 0, 4, 0, -1); L.tale(V4, 4, 10.4, 1, 0); L.lamp(V2, -5.8, 6, 5, street, 12); L.item(V2, -5.6, 10.6, ['medkit', 'pills']);
  }
  const D = L.street(cx(13), 28, 'n');
  if (weir) {
    // ---- the weir: two valves drop the sluice, then a narrow walk over the water
    const W1 = L.street(E(12), cz(6), 'e'); L.box(P3, -4.8, 9.6, 3, 1, 0, 1.2, 'concrete'); L.item(P3, -5.8, 12, ['pills', 'medkit']); L.oil(P3, 5.9, 5.6); L.item(P3, 5.6, 9.4, ['ammo']);
    L.alarm(W1, 0, null, 4, 'gateX', [V3, -4.6, 40.6], { mob: 0.55, open: 14, panic: 45, label: 'OPEN THE SLUICE (1 OF 2)', sw: [[V3, 5.7, 17.4]], note: 'TWO VALVES DROP THE SLUICE: ONE AT THE WEIR, ONE UP BY THE PUMP HOUSE' });
    for (const s of [-1, 1]) { L.box(W1, s * 4.75, 7, 4, 14, -0.1, 0.42, 'concrete'); L.box(W1, s * 2.8, 7, 0.1, 13, 0.95, 1.05, 'metal'); L.box(W1, s * 2.8, 7, 0.16, 13.6, 0.3, 5, 'metal', { vis: false, clip: true }); for (const v of [3.4, 10.6]) L.box(W1, s * 4.6, v, 2.4, 2, 0.4, 5.2, 'concrete'); }
    L.bulb(W1, 0, 7, 5, cold, 14); L.box(W1, 1.2, 8.6, 1.6, 1.2, 0, 1.0, 'crate'); L.perch(W1, 4.6, 3.4, 5.2, [[1.8, 3.4]]);
  } else {
    // ---- the back streets behind the tannery, and the covered bridge
    L.box(P3, -3.8, 8, 1.4, 5, 0, 2.6, 'brick'); L.item(P3, -5.8, 4, ['ammo']); L.block(P3, 3.2, 18.6, 2.1, 3, 1.4, 'olive', null, 'dumpster'); L.oil(P3, 5.9, 25); L.item(P3, 5.6, 22, ['pipe', 'bile']); L.bulb(P3, 0, 20, 5, cold, 12, 1);
    const P4 = L.street(E(4), cz(5), 'e'), P5 = L.street(E(6), cz(4), 'w'), P6 = L.street(E(4), cz(3), 'e');
    L.box(P4, 4.4, 9.6, 1, 5, 0, 2.4, 'wood'); for (const [u, v] of [[-3.4, 11.6], [0.6, 14.6]]) { const [x, z] = L.pt(P4, u, v); L.raw([x - 1.4, x + 1.4, z - 1.4, z + 1.4], 0, 2, 'wood', { vis: false }); L.mb.deco({ k: 'cyl', x, z, y: 0, r: 1.4, h: 2, mat: 'wood', uv: 1.5 }); L.mb.deco({ k: 'cyl', x, z, y: 0.5, r: 1.44, h: 0.12, mat: 'rust' }); L.mb.deco({ k: 'cyl', x, z, y: 1.5, r: 1.44, h: 0.12, mat: 'rust' }); }        // tanning vats
    L.bulb(P4, -2, 8, 5, warm, 12); L.fire(P4, 3.6, 20.4); L.item(P4, -5.7, 6, ['pills', 'medkit']); L.item(P4, 5.7, 24, ['molotov', 'pipe']); L.oil(P4, -5.9, 16); L.oil(P4, -5.3, 16.6); L.balcony(P4, 1, 17); L.ext(P4, -5, 11, -1);
    L.locker(P5, 1, 21.6, [2, 2]); L.box(P5, 1.4, 14.6, 5, 0.8, 0, 1.1, 'sand'); L.car(P5, -3.8, 9.4, true, 'red'); L.lamp(P5, 5.8, 9.6, 5, street, 12); closet(L, 'closetB', P5, -1, 14.4, 'brick', 'wood'); L.item(P5, -5.6, 24.6, ['pills', 'medkit']); L.oil(P5, 0.6, 25.6);
    L.car(P6, -3.4, 7, true, 'blue'); L.box(P6, 3.6, 16.6, 4, 0.8, 0, 1.1, 'sand'); L.box(P6, -3.6, 20.4, 4, 0.8, 0, 1.1, 'sand'); L.lamp(P6, -5.8, 13, 5, street, 13); L.fire(P6, 4.6, 20); L.item(P6, 5.7, 13.4, ['pipe', 'molotov', 'bile']); L.item(P6, -5.7, 17.4, ['medkit', 'pills']); L.item(P6, 0, 14, ['ammo']); L.oil(P6, 5.9, 8.8); L.oil(P6, -5.9, 24);
    const K = L.street(E(12), cz(3), 'e'); L.alarm(K, 0, null, 4, 'gateX', [V2, 4.4, 12.6], { mob: 0.55, open: 26, panic: 46, label: 'LOWER THE BRIDGE BARRIER' });
    for (const s of [-1, 1]) { L.box(K, s * 5.6, 7, 0.4, 14, 0, 1.1, 'wood'); L.box(K, s * 5.6, 7, 0.4, 14, 2.5, 4, 'wood'); for (const v of [0.4, 3.6, 7, 10.4, 13.6]) L.box(K, s * 5.6, v, 0.44, 0.5, 1.1, 2.5, 'wood'); L.box(K, s * 5.6, 7, 0.3, 14, 1.1, 2.5, 'wood', { vis: false, clip: true }); }
    L.roof(K, -5.9, 5.9, -0.4, 14.4, 4, 'wood'); for (const v of [3.6, 7, 10.4]) L.box(K, 0, v, 11.2, 0.3, 3.5, 3.8, 'wood'); L.bulb(K, 0, 5, 3.4, warm, 9, 1); L.car(K, -2.6, 7.4, true, 'rust'); L.oil(K, 4.9, 11.6); L.perch(K, 0, 13, 4.35, [[0, 16]]);
  }
  // ================================================================ the far bank
  const X1 = L.street(cx(13), 28, 's'), X2 = L.street(cx(14), 56, 'n');
  if (weir) {
    L.logs(X1, 2.6, 8, 5.4); L.logs(X1, -3.6, 15.6, 4.8); L.lamp(X1, 5.8, 13, 5, street, 13); L.item(X1, 5.6, 12, ['pills', 'medkit']); L.oil(X1, -5.9, 20.6); L.item(X1, -5.6, 24.6, ['molotov', 'pipe']); L.perch(X1, 2.6, 8, 2.3, [[2.6, 10.2]]);
    L.logs(X2, 3, 13.4, 5.6); L.trailer(X2, -3.4, 20.4, false, [0.42, 0.4, 0.33]); L.police(X2, 1, 26.2, [2, 2]); L.lamp(X2, -5.8, 16.6, 5, street, 12); L.fire(X2, 1.6, 17); closet(L, 'closetB', X2, 1, 34.4, 'wood', 'wood'); L.item(X2, 5.6, 17.4, ['bile', 'pipe']); L.item(X2, -5.8, 25, ['medkit', 'pills']); L.oil(X2, -5.9, 28); L.lamp(X2, 5.8, 31, 5, street, 12);
    L.logs(D, -3.2, 8.6, 5.4); L.logs(D, 3.4, 15.2, 5); L.lamp(D, -5.8, 13, 5, street, 13); L.item(D, -5.7, 17.4, ['pills', 'medkit']); L.item(D, 5.7, 10.6, ['ammo']); L.oil(D, -5.9, 24.4); L.perch(D, -3.2, 8.6, 2.3, [[-3.2, 10.8]]);
  } else { const D1 = L.street(E(13), cz(3), 'e'); L.logs(D1, -3.6, 7, 5); L.item(D1, 5.6, 5, ['pills', 'medkit']); L.lamp(D1, 5.8, 9, 5, street, 13); L.oil(D1, 5.9, 11.6); }

  // ================================================================ the sawmill: start the saw to raise the doors
  const H = L.street(E(14), 0, 'e');
  L.roof(H, -13.5, 13.5, 0, 28, 5.6, 'metal'); for (const v of [7, 14]) for (const u of [-6.8, 6.8]) L.box(H, u, v, 0.6, 0.6, 0, 5.6, 'metal');
  L.box(H, 0, 10.6, 1.6, 12, 0, 1.0, 'metal'); { const [x, z] = L.pt(H, 0, 10.6); L.mb.deco({ k: 'cyl', x, z, y: 1.0, r: 0.9, h: 0.06, mat: 'metal' }); }                                                       // the long saw table
  L.logs(H, -9.6, 14.4, 6); L.logs(H, 9.8, 12, 5.6); L.box(H, 10.6, 3.6, 3, 1, 0, 1.2, 'crate'); L.box(H, -5, 5, 2.4, 1, 0, 1.2, 'crate'); L.box(H, 4.6, 16.8, 3.6, 0.8, 0, 1.1, 'sand'); L.box(H, -4.8, 18.4, 3.6, 0.8, 0, 1.1, 'sand');
  for (const [u, v] of [[-8, 5], [8, 6], [0, 17], [-9, 18.6], [9.4, 18]]) L.bulb(H, u, v, 5, cold, 13, v === 6 ? 1 : 0);
  L.across(H, 21.4, 5.6, 'metal', [[-2, 2]], 0.8, -13.5, 13.5); L.alarm(H, 21.4, null, 5.6, 'gateH', [H, 5.4, 20.6], { mob: 0.65, open: 30, panic: 52, label: 'START THE SAW', note: 'THE SAW DRIVES THE DOORS. HOLD THE MILL UNTIL THEY ARE UP' });
  L.item(H, 2.4, 19.4, ['ammo'], true); L.scene('locker', H, -13.22, 9, 1, 0); L.box(H, -13.22, 9, 0.55, 1.8, 0, 2, 'metal', { vis: false }); L.weapon(H, -12.2, 9.5, 2, undefined, true); L.weapon(H, -12.2, 8.4, 2, undefined, true);
  L.scene('stretcher', H, 12.9, 17.4, 0, 1); L.box(H, 12.9, 17.4, 0.7, 1.9, 0, 0.8, 'plain', { vis: false }); L.item(H, 11.8, 17, ['medkit'], true); L.item(H, 11.8, 18.4, ['medkit', 'pills'], true); L.item(H, -12.4, 3.4, ['pipe', 'molotov']); L.item(H, 12.4, 8, ['bile', 'molotov']); L.item(H, -12.2, 19.6, ['pipe', 'bile']);
  L.oil(H, -12.8, 17.2); L.oil(H, 7.6, 2.6); L.oil(H, 12.8, 14.4); L.oil(H, -3, 2.2); L.ext(H, -11, 6, -1); L.ext(H, 11, 10, 1); L.ext(H, -7, 20, 0, 1); L.perch(H, -9.6, 14.4, 2.3, [[-9.6, 12.2]]); L.perch(H, 9.8, 12, 2.3, [[9.8, 9.8]]);
  L.fire(H, 0, 25.6); L.shape(H, -8.6, 27.4, 2.6, 0.1, 2.4, 3.2, [0.5, 0.42, 0.08], 0.03); L.shape(H, 8.6, 27.4, 2.6, 0.1, 2.4, 3.2, [0.1, 0.24, 0.42], 0.03);

  // ================================================================ out by the hill: the relay mast, and a helicopter
  const N0 = L.street(E(16), cz(3), 'e'), N1 = L.street(E(19), cz(2), 'w'), N2 = L.street(E(16), cz(2), 'w'), N3 = L.street(E(14), cz(1), 'e'), N4 = L.street(E(17), cz(0), 'w');
  L.box(N0, -4.4, 9, 3, 3, 0, 1.6, 'rock'); L.car(N0, 3.6, 13, true, 'rust'); L.logs(N0, -3.6, 20, 5); L.box(N0, 3.8, 26, 3.6, 2.6, 0, 1.4, 'rock'); L.lamp(N0, 5.8, 17, 5, street, 12); L.lamp(N0, -5.8, 30, 5, street, 12); L.item(N0, 5.7, 21, ['pills', 'medkit']); L.item(N0, -5.7, 25, ['ammo']); L.oil(N0, 5.9, 9); L.oil(N0, -5.9, 34); L.perch(N0, -3.6, 20, 2.3, [[-3.6, 17.8]]); put(L, 'camp', N0, 4.6, 31, 0, -1); put(L, 'backpack', N0, 5.4, 33, -1, 0); L.tale(N0, 4, 23, 1, 0, 'paint');
  L.logs(N1, 3.4, 9, 5); L.trailer(N1, -4.6, 19, true, [0.40, 0.42, 0.34]); L.perch(N1, -4.6, 19, 2.92, [[-2.2, 19]]); L.box(N1, 3, 24, 4, 0.8, 0, 1.1, 'sand'); L.lamp(N1, 5.8, 14, 5, street, 12); L.fire(N1, 0.8, 17); L.item(N1, 5.7, 30, ['pipe', 'molotov']); L.item(N1, -5.7, 28, ['medkit', 'pills']); L.oil(N1, 5.9, 36); put(L, 'bed', N1, -5.4, 11, 0, 1); put(L, 'radio', N1, -5.6, 14, 1, 0); L.tale(N1, 4, 27, 1, 0);
  L.logs(N2, -3.4, 10, 5.4); L.car(N2, 3.6, 5.4, true, 'olive'); L.box(N2, 2.6, 15.6, 5, 0.8, 0, 1.1, 'sand'); L.lamp(N2, 5.8, 12, 5, street, 12); closet(L, 'closetN', N2, 1, 17.6, 'stone', 'wood'); L.item(N2, -5.6, 14, ['molotov', 'pipe']); L.item(N2, 5.6, 9.4, ['ammo']); L.oil(N2, -5.9, 18.6);
  L.across(N3, 14, 3.4, 'stone', [[1.8, 5.2]]); L.across(N3, 25, 3.4, 'stone', [[-5.2, -1.8]]); L.roof(N3, -LW, LW, 14, 25, 3.4, 'wood'); L.box(N3, -1.6, 18, 7.6, 1, 0, 1.3, 'wood'); L.box(N3, 4.6, 22, 1.4, 3, 0, 1.8, 'wood'); L.bulb(N3, 0, 20, 3, warm, 9, 1); L.table(N3, 1.8, 5.2, 14, -0.6, 15.3); L.ext(N3, -5, 21.4, -1);           // the ranger's lodge
  L.item(N3, -5.7, 16.2, ['medkit', 'pills']); L.item(N3, 5.8, 24, ['pipe', 'bile']); L.box(N3, 4, 30, 3, 2.6, 0, 1.5, 'rock'); L.fire(N3, -4.8, 29); L.lamp(N3, 5.8, 34, 5, street, 12); L.oil(N3, 0.4, 28.4); L.perch(N3, 3, 24, 3.75, [[3, 26.4]]); L.perch(N3, -3, 15, 3.75, [[-3, 12.6]]);
  for (let i = 0; i < 4; i++) L.box(N4, 0, 13.4 + i * 0.6, 13, 0.6, 0, 0.3 * (i + 1), 'rock'); L.box(N4, 0, 21.8, 13, 12.4, 0, 1.2, 'dirt'); L.box(N4, -4.8, 26, 1.4, 1.4, 1.2, 8, 'metal', { vis: false });
  { const [x, z] = L.pt(N4, -4.8, 26); for (const [a, b] of [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]]) L.mb.deco({ k: 'pipe', x0: x + a, y0: 1.2, z0: z + b, x1: x + a * 0.15, y1: 17, z1: z + b * 0.15, r: 0.06, mat: 'rust' }); for (let i = 0; i < 9; i++) { const w = 0.6 - i * 0.052, y = 2.4 + i * 1.6; for (const [a, b, c, d] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) L.mb.deco({ k: 'pipe', x0: x + a * w, y0: y, z0: z + b * w, x1: x + c * w, y1: y + 0.7, z1: z + d * w, r: 0.035, mat: 'rust' }); } L.lights.push({ kind: 'bulb', x, y: 9, z, r: 16, c: [1, 0.2, 0.15], flick: 1 }); }
  L.box(N4, 3.6, 10.8, 5, 0.8, 0, 1.1, 'sand'); L.box(N4, -4, 10.8, 4, 0.8, 0, 1.1, 'sand'); L.lamp(N4, 5.8, 12, 5, street, 14); L.lamp(N4, -5.8, 3, 5, street, 12); L.oil(N4, -5.9, 8.6); L.oil(N4, -5.9, 1.2);
  L.box(N4, 5.8, 8.2, 1, 1, 0, 1, 'metal'); L.scene('stretcher', N4, 2.4, 1.2, 1, 0); L.item(N4, 1.8, 2.6, ['medkit'], true); L.item(N4, 3.2, 2.6, ['medkit'], true); L.item(N4, 0.2, 2.6, ['medkit']); L.item(N4, 4.6, 2.6, ['medkit']); L.item(N4, -3.2, 5, ['ammo']); L.item(N4, -5.8, 11.8, ['molotov']); L.item(N4, 5.7, 11.8, ['pipe']); L.balcony(N4, -1, 6.6);
  // ================================================================ or down to the landing: a boat
  const F0 = L.street(E(16), cz(4), 'e'), F1 = L.street(E(19), cz(5), 'w'), F2 = L.street(cx(15), 14, 's'), F3 = L.street(cx(16), 28, 's'), F4 = L.street(E(16), cz(7), 'w');
  L.car(F0, 3.6, 9, true, 'blue'); L.block(F0, -3.6, 16, 5.4, 2.5, 2.6, 'blue'); L.block(F0, 3.4, 23, 5.4, 2.5, 2.6, 'olive'); L.lamp(F0, 5.8, 14, 5, street, 13); L.lamp(F0, -5.8, 27, 5, street, 13); L.item(F0, 5.6, 18, ['pills', 'medkit']); L.item(F0, -5.7, 21, ['ammo']); L.oil(F0, 5.9, 27); L.oil(F0, -5.9, 10); L.perch(F0, -3.6, 16, 2.6, [[-3.6, 13.8]]); L.perch(F0, 3.4, 23, 2.6, [[3.4, 25.2]]); L.balcony(F0, 1, 32); put(L, 'suitcases', F0, -4.8, 31, 1, 0); put(L, 'stroller', F0, 0.6, 29, 0.3, 1); L.tale(F0, 4, 12, 1, 0, 'flyer');
  L.block(F1, -3.4, 9, 5.6, 2.5, 2.6, 'red'); L.block(F1, 4, 17, 1.66, 6, 1, 'metal', [0.8, 0.8, 0.77], 'boat'); L.box(F1, -3.4, 24, 4, 0.8, 0, 1.1, 'sand'); L.lamp(F1, 5.8, 13, 5, street, 13); L.fire(F1, 0, 20); L.item(F1, 5.7, 24, ['molotov', 'pipe']); L.item(F1, -5.7, 28, ['medkit', 'pills']); L.oil(F1, -5.9, 14); L.oil(F1, 5.9, 33); L.balcony(F1, -1, 20); L.perch(F1, -3.4, 9, 2.6, [[-3.4, 11.2]]); put(L, 'bodybag', F1, 1.4, 27, 0.2, 1); put(L, 'evac', F1, 0, 6, 0, -1); L.tale(F1, 4, 28, 1, 0);
  L.block(F2, 3.4, 13, 5.6, 2.5, 2.6, 'red'); L.block(F2, -3.4, 7.6, 1.66, 6, 1, 'metal', [0.8, 0.8, 0.77], 'boat'); L.lamp(F2, -5.8, 13, 5, street, 13); closet(L, 'closetF', F2, 1, 18.6, 'concrete', 'wood'); L.item(F2, -5.6, 3, ['molotov', 'pipe']); L.item(F2, 5.6, 16.4, ['ammo']); L.fire(F2, 2, 9.4); L.oil(F2, 5.9, 9.8); L.perch(F2, 3.4, 13, 2.6, [[3.4, 15.2]]); L.balcony(F2, -1, 24);
  L.box(F3, 5.8, 6, 1, 1, 0, 1, 'metal'); L.box(F3, -3.8, 12.8, 4, 0.8, 0, 1.1, 'sand'); L.box(F3, 3.2, 8.8, 2.6, 0.8, 0, 1.1, 'sand'); L.lamp(F3, 5.8, 10, 5, street, 14); L.lamp(F3, -5.8, 16, 5, street, 12); L.oil(F3, 5.9, 15); L.oil(F3, 1.2, 17.6); L.fire(F3, 0, 9.8);
  L.scene('stretcher', F3, 2.4, 1.2, 1, 0); L.item(F3, 1.8, 2.6, ['medkit'], true); L.item(F3, 3.2, 2.6, ['medkit'], true); L.item(F3, 0.2, 2.6, ['medkit']); L.item(F3, 4.6, 2.6, ['medkit']); L.item(F3, -5.7, 11.4, ['ammo']); L.item(F3, 5.7, 13.6, ['molotov']); L.item(F3, -5.8, 18.4, ['pipe']); L.balcony(F3, 1, 20);
  L.box(F4, 0, 7, 13, 13.6, -0.2, 0.22, 'wood'); L.block(F4, 5.2, 7, 1.66, 6.1, 1, 'metal', [0.85, 0.85, 0.82], 'boat'); L.lamp(F4, -5.8, 7, 5, street, 14); L.bulb(F4, 5, 7, 3, warm, 10);

  // ---- what people left in the first streets, the square and the mill
  put(L, 'suitcases', A1, 1.6, 12, 0, -1); put(L, 'bike', A1, 1.8, 20, 0, 1); put(L, 'camp', A2, -4.8, 12, 0, -1); put(L, 'chairdown', A2, 0.8, 20, 1, 0); put(L, 'memorial', A3, 5.4, 14.6, -1, 0); put(L, 'stroller', A3, 0.6, 28, 0.3, 1); L.tale(A1, 4, 11, 1, 0); L.tale(A2, 4, 24, 1, 0); L.tale(A3, -4, 12, -1, 0, 'paint'); L.tale(A1, -4, 36, -1, 0, 'flyer');
  put(L, 'suitcases', R1, 0.4, 12, 0, -1); put(L, 'bodybag', R1, 0, 30, 0.1, 1); put(L, 'bed', R2, 4.6, 24, 0, 1); put(L, 'backpack', R3, 0.8, 18, 0, 1); L.tale(R2, 4, 22, 1, 0); L.tale(R1, 4, 21, 1, 0, 'flyer'); L.tale(R3, -4, 33, -1, 0, 'paint');
  put(L, 'spilled', M1, 0.4, 19, 0, -1); put(L, 'suitcases', M1, 0, 26, 0, -1); put(L, 'tv', M1, 6, 13, -1, 0); put(L, 'cart', M2, 1.6, 12, 0.2, 1); L.tale(M1, 4, 16, 0, 1); L.tale(M2, 4, 14, 1, 0, 'flyer'); L.tale(M3, 4, 23, 1, 0, 'paint');
  put(L, 'memorial', Q, 0, 15.8, 0, 1); put(L, 'evac', Q, -3, 11, -1, 0); put(L, 'suitcases', Q, 8.6, 21, -1, 0); put(L, 'bodybag', Q, -9, 21.6, 0.2, 1); put(L, 'bodybag', Q, -7.8, 22.2, -0.1, 1); put(L, 'news', Q, 13, 3.6, -1, 0); put(L, 'barrier', Q, 2, 3, 0, -1); L.tale(Q, -12, 7, -1, 0); L.tale(Q, 12, 14.8, 1, 0); L.tale(Q, -12, 12, -1, 0, 'paint'); L.tale(Q, 12, 22.4, 1, 0, 'flyer');
  put(L, 'cart', P1, 4, 12, 0.3, 1); L.tale(P1, 4.6, 19.6, 1, 0); L.tale(P1, -4, 30, -1, 0, 'paint'); put(L, 'stroller', P2, 0.6, 14, 1, 0.2); put(L, 'suitcases', P2, -4.8, 15, 1, 0); L.tale(P2, 4, 16, 1, 0); L.tale(P2, 4, 6.4, 1, 0, 'flyer');
  put(L, 'desk', H, -12.6, 6.4, 1, 0); put(L, 'memorial', H, 6, 20.4, 0, -1); put(L, 'bodybag', H, -6, 8, 0.2, 1); put(L, 'bodybag', H, -5, 9, 0, 1); put(L, 'suitcases', H, 11.8, 5.6, -1, 0); put(L, 'bed', H, 12.4, 1.4, -1, 0); L.tale(H, -11, 4.4, -1, 0); L.tale(H, 5, 23, 0, -1); L.tale(H, 9, 19.6, 0, 1, 'paint'); L.tale(H, 11, 7, 1, 0, 'flyer');

  // ================================================================ assembly
  const mb = L.mb, boxes = mb.boxes, fy = (x, z) => Math.max(0, floorAt(boxes.filter(b => !b.dyn && !b.clip), x, z, 2.2)), zone = (r) => ({ x0: r[0], x1: r[1], z0: r[2], z1: r[3] }), s = L.startAt;
  const spawns = [[-3, 3.6], [3, 3.6], [-1.2, 5.4], [1.2, 5.4]].map(([u, v]) => { const [x, z] = L.pt(s, u, v), [fx, fz] = L.pt(s, u, v + 3); return { x, z, y: 0, yaw: Math.atan2(-(fx - x), -(fz - z)) }; });
  const start = L.lrect(s, -LW, LW, 0, 8.5); furnish(L, boxes, fy, { start, end: null });
  const pickups = []; for (const w of L.weapons) pickups.push({ x: w.x, z: w.z, y: fy(w.x, w.z), kind: w.tier === 2 ? 'rifle' : 'smg', tier: w.tier, fixed: w.fixed, spot: 'weapon' });
  for (const it of L.items) pickups.push({ x: it.x, z: it.z, y: it.y ?? fy(it.x, it.z), kind: it.kinds[0], kinds: it.kinds, spot: 'item' });
  for (let i = 0; i < 5; i++) pickups.push({ x: spawns[0].x, z: spawns[0].z, y: 0, kind: 'pills', kinds: ['pills'], spot: 'air' }); pickups.forEach((p, i) => { p.id = i; });
  const radio = (l, u, v) => { const [x, z] = L.pt(l, u, v); return { x, y: 1.3, z }; };
  const finales = [
    { id: 'hill', kind: 'heli', mob: 0.6, radio: radio(N4, 5.8, 8.2), label: 'CALL THE HELICOPTER', zone: L.lrect(N4, -LW, LW, 15.6, 28), sign: 'SIGNAL HILL', coming: 'HOLD OUT! THE HELICOPTER IS ON ITS WAY', here: 'THE HELICOPTER IS DOWN! GET TO THE MAST!', leaves: 'THE HELICOPTER', to: 'THE MAST' },
    { id: 'landing', kind: 'boat', mob: 0.6, radio: radio(F3, 5.8, 6), label: 'CALL THE BOAT', zone: L.lrect(F4, -LW, LW, 0, 14), sign: 'THE LANDING', coming: 'HOLD OUT! THE BOAT IS ON ITS WAY', here: 'THE BOAT IS HERE! GET TO THE LANDING!', leaves: 'THE BOAT', to: 'THE LANDING' },
  ];
  const [sx, sz] = L.pt(H, 0, 24.6);
  return {
    notes: write(L, boxes, 'harrow'), id: 'harrow', key: 'harrow~' + k, starts: 6, name: 'Harrow Creek', campaign: true, chapter: 4, next: null, open: true,
    desc: 'A mill town in the rain. Start at the trailer court, the rail sidings or the motel, fight across the river, then choose: the helicopter on Signal Hill or the boat at the landing.',
    from: ['PINEWOOD TRAILER COURT', 'THE RAIL SIDINGS', 'THE WAYSIDE MOTEL'][from], crossing: weir ? 'weir' : 'bridge',
    perches: L.perches, clips: L.clips, safe: L.safe, props: L.props, beacons: L.beacons, boxes, decor: mb.decor, pickups, lights: L.lights, dyn: L.dyn, rain: true,
    theme: darker({ sky: [0.075, 0.085, 0.10], fog: [0.075, 0.085, 0.095], fogNear: 6, fogFar: 46, sun: [0.35, 0.8, 0.3], light: 0.52 }),
    start: zone(start), end: null, closets: L.closets, crescendos: L.crescendos, hx: HX, hz: HZ, lane: null, cells: true, finale: { ...finales[0], zone: finales[0].zone }, finales: finales.map(f => ({ ...f, box: zone(f.zone) })), fork: { x: sx, z: sz }, routes: [], roofY: 9,
    spawns: { t0: spawns, t1: spawns, ffa: spawns }, base: { x: 0, z: 0 }, spawnX: [], ffa: [], golden: { x: 0, z: 0, y: 0 }, hill: { x: 0, z: 0, r: 1, y: 0 }, flags: [],
  };
}
export const HARROW = { harrow };
