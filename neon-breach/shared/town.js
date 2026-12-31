// Towns: streets on a grid of 14 m cells instead of one long snake. A cell is street, river or building; walls go up by themselves along every edge that is not
// opened with `link`. Streets are authored in the same (u, v) coordinates as the campaign's lanes: u across (-6.5 .. 6.5), v along.
import { Lanes, furnish, write, darker } from './campaign.js';
import { floorAt, hitBox, raycast } from './physics.js';
const LW = 6.5, HOUSE = 1.3;                 // half a street; how far a balcony's house stands out of a fence
export class Town extends Lanes {
  constructor(cols, rows, looks = {}) { super('id'); this.cols = cols; this.rows = rows; this.hx = cols * 7; this.hz = rows * 7; this.looks = looks; this.frames = []; this.cells = new Map(); this.links = new Map(); this.raised = []; this.starts = []; this.shelters = 0; }
  /** World x of the west edge of column c, its middle, and the middle of row r. */
  E(c) { return -this.hx + c * 14; } cx(c) { return -this.hx + 7 + c * 14; } cz(r) { return -this.hz + 7 + r * 14; }
  /** A street: starts at (x, z), heads 'e' 'w' 'n' or 's'. u points south for e/w and east for n/s. */
  street(x, z, dir) { this.frames.push({ x, z, dir }); return this.frames.length - 1; }
  base(l, u, v) { const f = this.frames[l]; return f.dir === 'e' ? [f.x + v, f.z + u] : f.dir === 'w' ? [f.x - v, f.z + u] : f.dir === 's' ? [f.x + u, f.z + v] : [f.x + u, f.z - v]; }
  isZ(l) { return this.frames[l].dir === 'n' || this.frames[l].dir === 's'; }
  car(l, u, v, along = true, paint = 'rust', y = 0) { const s = this.swap; this.swap = !this.isZ(l); super.car(l, u, v, along, paint, y); this.swap = s; }
  /** o.y: the ground here is this much higher (its walls then stand at least to h, measured from zero). o.edge: along its outside there is only a parapet, so you see out. o.look: a name in `looks` for its walls. o.roof: ceiling height. */
  cell(list, floor, wall, h, o = {}) { for (const [c, r] of list) this.cells.set(c + ',' + r, { floor, wall, h, y: 0, ...o }); }
  /** Author something on higher ground: everything `fn` puts down is lifted by H. */
  raise(H, fn) {
    const A = { boxes: this.mb.boxes, decor: this.mb.decor, lights: this.lights, items: this.items, weapons: this.weapons, perches: this.perches, clips: this.clips, closets: this.closets, crescendos: this.crescendos, exts: this.exts, props: this.props, tales: this.tales, dyn: this.dyn, beacons: this.beacons, benches: this.benches ||= [] }, n = Object.fromEntries(Object.entries(A).map(([k, a]) => [k, a.length])); const out = fn(), on = (k, f) => A[k].slice(n[k]).forEach(f), up = (...K) => (q) => { for (const k of K) if (q[k] !== undefined) q[k] += H; };
    on('boxes', up('y0', 'y1')); on('decor', (d) => { if (d.y === undefined && d.y0 === undefined) d.y = 0; up('y', 'y0', 'y1', 'top')(d); if (d.holes) d.holes = d.holes.map(([a, b, p, q]) => [a, b, p + H, q + H]); }); on('lights', up('y')); on('clips', up('y0', 'y1')); on('perches', (p) => { p.y += H; p.h0 = (p.h0 || 0) + H; });
    for (const k of ['items', 'weapons']) on(k, (q) => { q.h0 = (q.h0 || 0) + H; if (q.y !== undefined) q.y += H; }); on('closets', (c) => { c.y = (c.y || 0) + H; }); on('exts', (e) => { e.y = (e.y || 0) + H; }); for (const k of ['props', 'tales', 'beacons', 'benches']) on(k, up('y')); on('dyn', (d) => up('y0', 'y1')(d.box));
    on('crescendos', (c) => { c.y += H; for (const s of c.sw || []) s.y += H; if (c.off) c.off.y += H; }); return out;
  }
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
      if (q) { this.raw([x - 7, x + 7, z - 7, z + 7], -1, q.y, q.floor); if (q.y) this.raised.push({ x0: x - 7, x1: x + 7, z0: z - 7, z1: z + 7, y: q.y }); if (q.roof) this.raw([x - 7, x + 7, z - 7, z + 7], q.roof, q.roof + 0.5, q.ceil || 'concrete', { roof: true }); }
      else if (wet(c, r)) this.water(x, z);
      else { const k = (c * 7 + r * 13) % 5, h = 6.4 + k * 0.7, N = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => get(c + a, r + b)).filter(Boolean), near = N[0], cap = Math.min(...N.filter(e => e.edge).map(e => e.y - 0.8)); this.raw([x - 7, x + 7, z - 7, z + 7], -1, Math.min(h, cap), near ? near.wall : 'brick'); }
    }
    for (const [c, r] of shore) if (c >= COLS || r >= ROWS) this.water(cx(c), cz(r));
    const edge = (c, r, alongX) => {                                                                     // the edge south of (alongX) or east of a cell
      const a = get(c, r), n = alongX ? [c, r + 1] : [c + 1, r], b = get(...n); if (!a && !b) return; const l = this.links.get([[c, r].join(), n.join()].sort().join('|')); if (a && b && l === true) return;
      const q = a && b ? (b.y > a.y || b.y === a.y && b.h > a.h ? b : a) : a || b, w = wet(c, r) || wet(...n), low = q.edge && !(a && b), at = alongX ? cz(r) + 7 : cx(c) + 7, mid = alongX ? cx(c) : cz(r), key = [alongX, at, w ? 'rail' : low ? 'edge' : q.wall, w ? 1 : low ? q.y : q.h, q.look || '', q.wall].join(), put = (s, e) => { if (!runs.has(key)) runs.set(key, []); runs.get(key).push([s, e]); };
      if (Array.isArray(l)) { put(mid - 7, mid + l[0]); put(mid + l[1], mid + 7); } else put(mid - 7, mid + 7);
    };
    for (let c = -1; c < COLS; c++) for (let r = -1; r < ROWS; r++) { edge(c, r, true); edge(c, r, false); }
    for (const [key, list] of runs) {
      const [ax, at, mat, h, lk, wmat] = key.split(','), alongX = ax === 'true', p = +at; list.sort((a, b) => a[0] - b[0]); const out = [];
      for (const s of list) { const e = out[out.length - 1]; if (e && s[0] <= e[1] + 0.01) e[1] = Math.max(e[1], s[1]); else out.push([...s]); }
      for (const [s, e] of out) {
        const box = (t, y0, y1, m, x) => this.raw(alongX ? [s - (t > 0.6 ? 0.5 : 0), e + (t > 0.6 ? 0.5 : 0), p - t / 2, p + t / 2] : [p - t / 2, p + t / 2, s - (t > 0.6 ? 0.5 : 0), e + (t > 0.6 ? 0.5 : 0)], y0, y1, m, x);
        if (mat === 'edge') { box(1, 0, +h + 1.05, wmat); box(1.2, +h + 1.05, +h + 1.17, 'stone'); box(1, +h + 1.17, +h + 9, 'metal', { vis: false, clip: true }); continue; }                                        // a roof: a parapet with a coping, and nobody goes over it
        if (mat !== 'rail' && !lk && !(+h >= 6 && (mat === 'brick' || mat === 'concrete'))) { box(1, 0, +h, mat); continue; }
        if (mat !== 'rail') {                                                                                                     // in town: one building after another, each with its own height
          let a = s; const hash = (q) => { const v = Math.sin(q * 12.7 + p * 3.1) * 43758.5; return v - Math.floor(v); }; while (a < e - 0.01) { let b = a + 10 + hash(a) * 8; if (e - b < 7) b = e; const K = (lk ? this.looks[lk] : look(mat)).h, y1 = Math.max(lk ? +h : 0, K[Math.floor(hash(a + 1) * K.length)]), m2 = mat === 'brick' && hash(a + 2) > 0.6 ? 'stone' : mat, x0 = a === s ? a - 0.5 : a, x1 = b === e ? b + 0.5 : b;
            this.raw(alongX ? [x0, x1, p - 0.5, p + 0.5] : [p - 0.5, p + 0.5, x0, x1], 0, y1, m2); for (const q of [-1, 1]) this.mb.deco({ k: 'front', x0: alongX ? a : p + q * 0.5, x1: alongX ? b : p + q * 0.5, z0: alongX ? p + q * 0.5 : a, z1: alongX ? p + q * 0.5 : b, nx: alongX ? 0 : q, nz: alongX ? q : 0, y0: 0, y1, style: (lk ? this.looks[lk] : look(mat)).style }); (this.rows1 ||= []).push({ alongX, p, a: x0, b: x1, ends: [a === s, b === e], y1, mat: m2, style: (lk ? this.looks[lk] : look(mat)).style }); a = b; }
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
  /** A window with a balcony on the wall on side s, on a fire escape: the infected climb out of it. Where the wall is only a fence or a rock face, a whole house stands there: it comes forward out of the wall and has a depth, four faces and a roof. */
  balcony(l, s, v, y = 3.5, o = {}) {
    const [wx, wz] = this.pt(l, s * 7, v), wall = (q) => { const [x, z] = this.pt(l, s * 7, q); return this.mb.boxes.some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y1 > 3); }; if (![-2.4, -1.2, 0, 1.2, 2.4].every(q => wall(v + q))) return;
    const top = Math.max(0, ...this.mb.boxes.filter(b => wx > b.x0 && wx < b.x1 && wz > b.z0 && wz < b.z1).map(b => b.y1)), at = (x, z) => (d) => d.k === 'front' && Math.abs((d.x0 + d.x1) / 2 - x) <= Math.abs(d.x1 - d.x0) / 2 + 0.2 && Math.abs((d.z0 + d.z1) / 2 - z) <= Math.abs(d.z1 - d.z0) / 2 + 0.2;
    let t = top, off = 0, D = 0, h = (this.houses ||= []).find(q => wx > q.x0 && wx < q.x1 && wz > q.z0 && wz < q.z1);
    if (!h && !this.mb.decor.some(at(...this.pt(l, s * 6.5, v)))) h = this.house(l, s, v, wall, o);
    if (h) { t = h.t; off = 0.12; D = h.near.l === l && h.near.s === s ? h.near.D : h.far; }
    const U = (u) => s * (u - D), r = this.lrect(l, Math.min(U(4.7), U(LW)), Math.max(U(4.7), U(LW)), v - 2.3, v + 2.3), [hx, hz] = this.pt(l, U(6.5), v), [cx, cz] = this.pt(l, U(5.6), v); this.raw(r, y - 0.18, y, 'metal');
    const F = this.mb.decor.filter(d => d.k === 'front' && Math.abs(d.nx * (cx - hx) + d.nz * (cz - hz)) > 0.1 && Math.hypot(Math.max(0, Math.abs((d.x0 + d.x1) / 2 - hx) - Math.abs(d.x1 - d.x0) / 2), Math.max(0, Math.abs((d.z0 + d.z1) / 2 - hz) - Math.abs(d.z1 - d.z0) / 2)) < 0.3), k = Math.abs(hx - cx) > 0.1 ? hz : hx; for (const d of F) (d.holes ||= []).push([k - 1.1, k + 1.1, y, y + 2.3]);
    this.mb.deco({ k: 'balcony', cx, cz, len: 4.6, dep: 1.8, y, w: 1.9, h: 2.2, hx, hz, off: off + 0.02, up: true, top: t, style: 'escape' }); this.clips.push({ x0: r[0] - 0.4, x1: r[1] + 0.4, z0: r[2] - 0.4, z1: r[3] + 0.4, y0: y - 0.18, y1: y + 6 });
    this.perch(l, U(5.4), v, y, [[U(4.1), v], [U(4.1), v + 1.6]], { window: true }); const [bx, bz] = this.pt(l, U(6.1), v); this.lights.push({ kind: 'bulb', x: bx, y: y + 2.1, z: bz, r: 7, c: [1, 0.72, 0.4], flick: 1 });
  }
  /** The house behind such a balcony. Over open country it goes 7 m back; between two streets it stands out by the same amount on both sides of the wall, unless o says otherwise: near / far = how far on this side and the other, half = half its length. */
  house(l, s, v, wall, { near = HOUSE, far: back = HOUSE, half = 4.6 } = {}) {
    const cell = (u) => { const [x, z] = this.pt(l, u, v); return this.cells.get(Math.floor((x + this.hx) / 14) + ',' + Math.floor((z + this.hz) / 14)); }, here = cell(0), far = cell(s * 14), [mx, mz] = this.pt(l, s * 14, v), G = (here && here.y) || 0;
    let a = v - 2.4, b = v + 2.4; while (a > v - half && wall(a - 0.3)) a -= 0.3; while (b < v + half && wall(b + 0.3)) b += 0.3;
    const mass = far ? 0 : Math.max(0, ...this.mb.boxes.filter(q => mx > q.x0 && mx < q.x1 && mz > q.z0 && mz < q.z1 && q.y1 < 12).map(q => q.y1)) - G, t = Math.max(7, mass + 0.6), f0 = 6.38 - near, f1 = 7.62 + (far ? back : 6), u0 = Math.min(s * f0, s * f1), u1 = Math.max(s * f0, s * f1), pitched = !here || /wood|rock|stone/.test(here.wall);
    const B = this.box(l, (u0 + u1) / 2, (a + b) / 2, u1 - u0, b - a, 0, t, 'brick'); if (!far || far.y < G) B.y0 = -3; this.front(l, 'u', s * f0, -s, a, b, 0, t, 'apt'); if (far) this.front(l, 'u', s * f1, s, a, b, 0, t, 'apt'); this.front(l, 'v', a + 0.3, -1, u0, u1, 0, t, 'apt'); this.front(l, 'v', b - 0.3, 1, u0, u1, 0, t, 'apt');
    if (pitched) this.gable(l, (u0 + u1) / 2, (a + b) / 2, u1 - u0, b - a, t); else this.box(l, (u0 + u1) / 2, (a + b) / 2, u1 - u0 + 0.3, b - a + 0.3, t, t + 0.18, 'stone');
    const h = { x0: B.x0, x1: B.x1, z0: B.z0, z1: B.z1, t, near: { l, s, D: near }, far: back }; this.houses.push(h); return h;
  }
  /** A row of houses is a wall 1 m thick. Where it stops in the open you would see that edge, so its last house is built out into the street, where nothing is in the way and 2.4 m stay free all round it. Called when everything else has been put down. */
  corners() {
    // what had been put down where a house now stands is moved out in front of it
    for (const h of this.houses || []) {
      const out = (p) => { if (p.x < h.x0 - 0.35 || p.x > h.x1 + 0.35 || p.z < h.z0 - 0.35 || p.z > h.z1 + 0.35) return null; const c = [[h.x0 - 0.45 - p.x, 0], [h.x1 + 0.45 - p.x, 0], [0, h.z0 - 0.45 - p.z], [0, h.z1 + 0.45 - p.z]].filter(([a, b]) => this.cells.has(Math.floor((p.x + a + this.hx) / 14) + ',' + Math.floor((p.z + b + this.hz) / 14))); return c.sort((a, b) => Math.hypot(...a) - Math.hypot(...b))[0] || null; };
      const lamps = this.mb.decor.filter(d => d.k === 'lamp'); for (const d of lamps) { const m = out(d); if (m) { for (const b of this.lights) if (Math.hypot(b.x - d.x, b.z - d.z) < 1.2 && b.y > (d.y || 0) + 3) { b.x += m[0]; b.z += m[1]; } d.x += m[0]; d.z += m[1]; } }
      for (const p of [...this.items, ...this.weapons, ...this.mb.decor.filter(d => d.k === 'scene')]) { const m = out(p); if (m) { p.x += m[0]; p.z += m[1]; } }
      for (const p of this.props) { const m = out(p), d = m && this.dyn.find(q => q.id === p.id); if (!m) continue; p.x += m[0]; p.z += m[1]; if (d) { d.box.x0 += m[0]; d.box.x1 += m[0]; d.box.z0 += m[1]; d.box.z1 += m[1]; } }
    }
    const boxes = [...this.mb.boxes, ...this.clips.map(c => ({ ...c, clip: true })), ...this.dyn.map(d => d.box)], open = (x, z) => this.cells.has(Math.floor((x + this.hx) / 14) + ',' + Math.floor((z + this.hz) / 14)), pts = [...this.items, ...this.weapons, ...this.lights, ...this.props, ...this.exts, ...this.closets, ...this.beacons, ...(this.benches || []), ...this.crescendos.flatMap(c => [c, ...(c.sw || []), ...(c.off ? [c.off] : [])]), ...this.perches.flatMap(p => [p, ...(p.drops || p.to2 || [])]), ...this.mb.decor.filter(d => d.x !== undefined && d.k !== 'front')].filter(p => p.x !== undefined); let made = 0;
    const hit = (R, y, w) => boxes.some(b => !(w.alongX ? b.z1 <= w.p + 0.51 && b.z0 >= w.p - 0.51 : b.x1 <= w.p + 0.51 && b.x0 >= w.p - 0.51) && b.x1 > R[0] && b.x0 < R[1] && b.z1 > R[2] && b.z0 < R[3] && b.y1 > y + 0.12 && b.y0 < y + 7), near = (R, m) => pts.some(p => p.x > R[0] - m && p.x < R[1] + m && p.z > R[2] - m && p.z < R[3] + m) || this.mb.decor.some(d => d.k !== 'front' && d.x0 !== undefined && Math.max(d.x0, d.x1) > R[0] && Math.min(d.x0, d.x1) < R[1] && Math.max(d.z0, d.z1) > R[2] && Math.min(d.z0, d.z1) < R[3]) || this.mb.decor.some(d => d.k === 'balcony' && Math.abs(d.cx - (R[0] + R[1]) / 2) < (R[1] - R[0]) / 2 + 2.6 && Math.abs(d.cz - (R[2] + R[3]) / 2) < (R[3] - R[2]) / 2 + 2.6);
    const rect = (w, a0, a1, p0, p1) => { const [a, b, p, q] = [Math.min(a0, a1), Math.max(a0, a1), Math.min(p0, p1), Math.max(p0, p1)]; return w.alongX ? [a, b, p, q] : [p, q, a, b]; };
    for (const w of this.rows1 || []) for (const e of [0, 1]) {
      if (!w.ends[e]) continue; const E = e ? w.b : w.a, dir = e ? 1 : -1, tip = rect(w, E + dir * 0.05, E + dir * 0.6, w.p - 0.4, w.p + 0.4), [ex, ez] = [(tip[0] + tip[1]) / 2, (tip[2] + tip[3]) / 2]; if (!open(ex, ez)) continue;
      const cell = (x, z) => this.cells.get(Math.floor((x + this.hx) / 14) + ',' + Math.floor((z + this.hz) / 14)); if (boxes.some(b => !b.clip && b.y1 > 5 && b.y0 < 2 && b.x1 > tip[0] && b.x0 < tip[1] && b.z1 > tip[2] && b.z0 < tip[3])) continue;
      const side = [0, 0], len = [0, 0];
      for (const q of [0, 1]) { const n = q ? 1 : -1; let best = 0; for (const T of [2.4, 1.9, 1.5, 1.1]) for (const L of [8, 6.5, 5, 3.8]) { if (L > w.b - w.a || T * L <= best) continue; const R = rect(w, E - dir * 0.02, E - dir * L, w.p + n * 0.58, w.p + n * (0.5 + T)), c = cell((R[0] + R[1]) / 2, (R[2] + R[3]) / 2); if (!c || c.roof || hit(rect(w, E + dir * 2.4, E - dir * (L + 2.4), w.p + n * 0.58, w.p + n * (0.5 + T + 2.4)), c.y, w) || near(R, 0.75)) continue; best = T * L; side[q] = T; len[q] = L; } }
      if (!side[0] && !side[1]) continue; made++; const y0 = 0, tipAt = E + dir * 0.03;
      for (const q of [0, 1]) if (side[q]) { const n = q ? 1 : -1, F = w.p + n * (0.5 + side[q]), B = E - dir * len[q], R = rect(w, tipAt, B, w.p + n * 0.45, F); boxes.push(this.raw(R, -1, w.y1, w.mat)); const [a, b] = [Math.min(tipAt, B), Math.max(tipAt, B)]; this.mb.deco({ k: 'front', x0: w.alongX ? a : F, x1: w.alongX ? b : F, z0: w.alongX ? F : a, z1: w.alongX ? F : b, nx: w.alongX ? 0 : n, nz: w.alongX ? n : 0, y0, y1: w.y1, style: w.style }); }
      const p0 = w.p - 0.5 - side[0], p1 = w.p + 0.5 + side[1]; this.mb.deco({ k: 'front', x0: w.alongX ? tipAt : p0, x1: w.alongX ? tipAt : p1, z0: w.alongX ? p0 : tipAt, z1: w.alongX ? p1 : tipAt, nx: w.alongX ? dir : 0, nz: w.alongX ? 0 : dir, y0, y1: w.y1, style: w.style });
    }
    this.cornerHouses = made; return made;
  }
  /** Two balconies back to back on one wall: the infected climb in at one and out at the other. a, b: [lane, side, v]. */
  through(a, b) { const n = this.perches.length; this.balcony(...a); this.balcony(...b); if (this.perches.length !== n + 2) throw new Error('no wall for a way through'); const [p, q] = this.perches.slice(n); p.id = 'w' + n; q.id = p.id + 'b'; q.to = p.id; }
  /** An alarm: a wall across the street with a gate in it. o.open = seconds to hold; o.sw = more switches that must be thrown; o.off = where the noise can be stopped (then the gate opens at once and the horde keeps coming until somebody gets there). */
  alarm(l, v, wall, h, id, panel, o) {
    if (wall) this.across(l, v, h, wall, [[-2, 2]], 0.8); this.dynBox(id, 'gate', l, 0, v, 4, 0.5, h, 'metal'); this.box(l, 0, v, 4.5, 0.5, h, h + 0.55, 'metal'); this.bulb(l, 0, v - 0.6, h + 0.2, [1, 0.25, 0.15], 10);                 // the warning light sits on a beam that stays when the gate is gone
    const at = ([q, a, b]) => { const [x, z] = this.pt(q, a, b); return { x, y: 1.3, z }; }; this.crescendos.push({ l, ...at(panel), gate: id, open: o.open, panic: o.panic, label: o.label, sw: (o.sw || []).map(at), off: o.off ? { ...at(o.off), label: o.offLabel } : null, note: o.note || '', mob: o.mob || 1 });
  }
  /** One of the three places a run can begin. If it isn't this run's, its door is welded shut. */
  shelter(l, live, wall, guns) {
    const way = this.shelters++, id = 'doorS' + (this.starts.length || '');
    this.roof(l, -LW, LW, 0, 8.5, 3.2); if (!live) { this.across(l, 8.5, 3.2, wall); this.box(l, 0, 8.16, 3, 0.1, 0, 2.5, 'metal'); this.box(l, 0, 8.86, 3, 0.1, 0, 2.5, 'metal'); return; }
    this.across(l, 8.5, 3.2, wall, [[-1.7, 1.7]]); this.safeDoor(id, l, 8.5, 'start'); this.bulb(l, 0, 4, 2.8, [0.95, 1, 0.9], 9);
    this.box(l, -4.5, 2.5, 3, 1, 0, 0.9, 'wood'); this.box(l, 4.1, 2.4, 3, 1, 0, 0.9, 'wood'); [[-5.2, 2.5], [-3.8, 2.5], [4.8, 2.4], [3.4, 2.4]].forEach(([u, v], i) => this.weapon(l, u, v, 1, guns[i]));
    for (const u of [-5, -3.4, 3.4, 5]) this.item(l, u, 6.6, ['medkit']); this.item(l, 0, 1.4, ['ammo']); this.gunbench(l, -6.05, 4.75, 1, 0); this.starts.push({ l, way, door: id });
  }
  /** Everything a finished map needs. o.names: what each place to start is called; o.ys: how high its ground is; o.ends: lane rectangles of the safe rooms; the rest of o goes into the map as it is. */
  assemble(o) {
    this.corners(); const mb = this.mb, boxes = mb.boxes, ys = o.ys || [], plain = boxes.filter(b => !b.dyn && !b.clip && !b.roof), fy = (x, z, h = 0) => Math.max(h || 0, floorAt(plain, x, z, (h || 0) + 2.2)), zone = (r, y = 0) => ({ x0: r[0], x1: r[1], z0: r[2], z1: r[3], y });
    const rects = this.starts.map(q => this.lrect(q.l, -LW, LW, 0, 8.5)), starts = this.starts.map((q, i) => { const y = ys[q.way] || 0; return { way: q.way, door: q.door, name: o.names[q.way], zone: zone(rects[i], y), spawns: [[-3, 3.6], [3, 3.6], [-1.2, 5.4], [1.2, 5.4], [-1.2, 3.4], [1.2, 3.4]].map(([u, v]) => { const [x, z] = this.pt(q.l, u, v), [fx, fz] = this.pt(q.l, u, v + 3); return { x, z, y, yaw: Math.atan2(-(fx - x), -(fz - z)) }; }) }; });
    const spawns = starts[0].spawns, y0 = spawns[0].y; furnish(this, boxes, fy, { ends: [...rects, ...(o.ends || [])] });
    const pickups = []; for (const w of this.weapons) pickups.push({ x: w.x, z: w.z, y: fy(w.x, w.z, w.h0), kind: w.tier === 2 ? 'rifle' : 'smg', tier: w.tier, fixed: w.fixed, spot: 'weapon' });
    for (const it of this.items) pickups.push({ x: it.x, z: it.z, y: it.y ?? fy(it.x, it.z, it.h0), kind: it.kinds[0], kinds: it.kinds, spot: 'item' });
    // gun parts and better pistols lie beside supplies that are already there, on the same floor or table: a place for a part about every 11 m
    const all = [...boxes.filter(b => !b.clip), ...this.dyn.map(d => d.box)], taken = [], far = (p, q, d) => Math.abs(p.y - q.y) > 2.5 || Math.hypot(p.x - q.x, p.z - q.z) >= d;
    const beside = (p) => { for (const r of [0.75, 1, 0.55]) for (let k = 0; k < 12; k++) { const a = k * 2.618 + p.x, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (Math.abs(floorAt(plain, x, z, p.y + 0.3) - p.y) > 0.04 || hitBox(all, x, p.y + 0.03, z, 0.17, 0.4) || raycast(all, [p.x, p.y + 0.2, p.z], [Math.sin(a), 0, Math.cos(a)], r) || !pickups.every(q => far(p, q, 3) || Math.hypot(q.x - x, q.z - z) > 0.5)) continue; return { x, z, y: p.y }; } return null; };
    pickups.filter(p => p.tier === 2).forEach((p, i) => { if (i % 3) return; const q = beside(p); if (q) pickups.push({ ...q, kind: 'revolver', side: true, spot: 'weapon' }); });
    { const arms = []; for (const p of pickups.filter(p => p.spot === 'item')) { if (rects.some(r => p.x > r[0] && p.x < r[1] && p.z > r[2] && p.z < r[3]) || !arms.every(q => far(p, q, 26))) continue; const q = beside(p); if (q) { arms.push(q); pickups.push({ ...q, kind: 'bat', spot: 'melee' }); } } }      // something to hit them with about every 26 m, one in three of them there
    for (const p of pickups.filter(p => p.spot === 'item' && !(p.kinds.length === 1 && p.kinds[0] === 'medkit'))) { if (rects.some(r => p.x > r[0] && p.x < r[1] && p.z > r[2] && p.z < r[3]) || !taken.every(q => far(p, q, 11))) continue; const q = beside(p); if (q) { taken.push(q); pickups.push({ ...q, kind: 'part01', kinds: ['part'], spot: 'part' }); } }
    if (o.open) for (let i = 0; i < 5; i++) pickups.push({ x: spawns[0].x, z: spawns[0].z, y: y0, kind: 'pills', kinds: ['pills'], spot: 'air' }); pickups.forEach((p, i) => { p.id = i; });
    const { ends, ys: _, names, theme, ...rest } = o;
    return {
      notes: write(this, boxes, o.id), campaign: true, perches: this.perches, clips: this.clips, safe: this.safe, benches: this.benches || [], props: this.props, beacons: this.beacons, boxes, decor: mb.decor, pickups, lights: this.lights, dyn: this.dyn, raised: this.raised, deep: [...this.cells].filter(([, q]) => q.roof).map(([k]) => { const [c, r] = k.split(','), x = this.cx(+c), z = this.cz(+r); return { x0: x - 7, x1: x + 7, z0: z - 7, z1: z + 7 }; }), navTop: 10, theme: darker(theme),
      starts, from: starts.map(q => q.name).join(' + '), start: starts[0].zone, end: ends && ends[0] ? zone(ends[0]) : null, closets: this.closets, crescendos: this.crescendos, hx: this.hx, hz: this.hz, lane: null, cells: true, finale: null, routes: this.routes, roofY: 9,
      spawns: { t0: spawns, t1: spawns, ffa: spawns }, base: { x: 0, z: 0 }, spawnX: [], ffa: [], golden: { x: 0, z: 0, y: 0 }, hill: { x: 0, z: 0, r: 1, y: 0 }, flags: [], ...rest,
    };
  }
}
