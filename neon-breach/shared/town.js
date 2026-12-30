// Towns: streets on a grid of 14 m cells instead of one long snake. A cell is street, river or building; walls go up by themselves along every edge that is not
// opened with `link`. Streets are authored in the same (u, v) coordinates as the campaign's lanes: u across (-6.5 .. 6.5), v along.
import { Lanes } from './campaign.js';
const LW = 6.5;
export class Town extends Lanes {
  constructor(cols, rows, looks = {}) { super('id'); this.cols = cols; this.rows = rows; this.hx = cols * 7; this.hz = rows * 7; this.looks = looks; this.frames = []; this.cells = new Map(); this.links = new Map(); }
  /** World x of the west edge of column c, its middle, and the middle of row r. */
  E(c) { return -this.hx + c * 14; } cx(c) { return -this.hx + 7 + c * 14; } cz(r) { return -this.hz + 7 + r * 14; }
  /** A street: starts at (x, z), heads 'e' 'w' 'n' or 's'. u points south for e/w and east for n/s. */
  street(x, z, dir) { this.frames.push({ x, z, dir }); return this.frames.length - 1; }
  base(l, u, v) { const f = this.frames[l]; return f.dir === 'e' ? [f.x + v, f.z + u] : f.dir === 'w' ? [f.x - v, f.z + u] : f.dir === 's' ? [f.x + u, f.z + v] : [f.x + u, f.z - v]; }
  isZ(l) { return this.frames[l].dir === 'n' || this.frames[l].dir === 's'; }
  car(l, u, v, along = true, paint = 'rust', y = 0) { const s = this.swap; this.swap = !this.isZ(l); super.car(l, u, v, along, paint, y); this.swap = s; }
  cell(list, floor, wall, h) { for (const [c, r] of list) this.cells.set(c + ',' + r, { floor, wall, h }); }
  /** Open the edge between two neighbouring cells: all of it, or only gap [a, b] measured along the edge from its middle. */
  link(a, b, gap = null) { this.links.set([a.join(), b.join()].sort().join('|'), gap || true); }
  /** Join cells into a street. Where it doubles back on itself, the way through is at the far end only, so nobody cuts the corner. */
  chain(...cs) { for (let i = 1; i < cs.length; i++) { const a = cs[i - 1], b = cs[i], p = cs[i - 2], n = cs[i + 1]; let g = null; if (p && n) { const u = [a[0] - p[0], a[1] - p[1]], w = [n[0] - b[0], n[1] - b[1]]; if (u[0] === -w[0] && u[1] === -w[1] && u[0] * (b[0] - a[0]) + u[1] * (b[1] - a[1]) === 0) g = u[0] + u[1] > 0 ? [1.6, 6.4] : [-6.4, -1.6]; } this.link(a, b, g); } }
  /** Floors, water, building masses and every wall between them. */
  masonry(river = [], shore = []) {
    const COLS = this.cols, ROWS = this.rows, cx = (c) => this.cx(c), cz = (r) => this.cz(r), look = (mat) => this.looks[mat] || { h: mat === 'brick' ? [9.7, 9.7, 12.8] : [8, 9.7], style: mat === 'brick' ? 'apt' : 'dock' };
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
          let a = s; const hash = (q) => { const v = Math.sin(q * 12.7 + p * 3.1) * 43758.5; return v - Math.floor(v); }; while (a < e - 0.01) { let b = a + 10 + hash(a) * 8; if (e - b < 7) b = e; const K = look(mat).h, y1 = K[Math.floor(hash(a + 1) * K.length)], m2 = mat === 'brick' && hash(a + 2) > 0.6 ? 'stone' : mat, x0 = a === s ? a - 0.5 : a, x1 = b === e ? b + 0.5 : b;
            this.raw(alongX ? [x0, x1, p - 0.5, p + 0.5] : [p - 0.5, p + 0.5, x0, x1], 0, y1, m2); for (const q of [-1, 1]) this.mb.deco({ k: 'front', x0: alongX ? a : p + q * 0.5, x1: alongX ? b : p + q * 0.5, z0: alongX ? p + q * 0.5 : a, z1: alongX ? p + q * 0.5 : b, nx: alongX ? 0 : q, nz: alongX ? q : 0, y0: 0, y1, style: look(mat).style }); a = b; }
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
