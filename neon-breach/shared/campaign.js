// Campaign chapters. Each chapter is one linear route (about 1000 m) that snakes through a 238 x 56 m footprint in seventeen lanes:
// lane 0 runs away from the start safe room, the lanes link up at alternate ends through narrow gaps, and the last lane ends
// at the next safe room (or, in the last chapter, at the rescue point). Every lane has its own choke points.
//
// Content is authored in lane coordinates: u = metres across the lane (-6.5 .. 6.5, +u is +x before the chapter's
// transform), v = metres along the direction of travel (0 .. 56). The chapter transform then rotates or mirrors the
// whole route so the three chapters don't share a silhouette.

import { MB, W } from './mb.js';
import { floorAt, raycast, hitBox } from './physics.js';
import { MORE, FL } from './places.js';
import { STORY } from './story.js';

export const LANES = 17, HX = LANES * 7;            // half the width of the whole block (the lanes are 14 m apart)
const LANE_C = Array.from({ length: LANES }, (_, i) => -HX + 7 + i * 14);
const DIR = LANE_C.map((_, i) => i % 2 ? 1 : -1);  // lane 0 travels towards -z, lane 1 towards +z, ...
const LW = 6.5;                                   // half width of a lane

const TF = {
  id: (x, z) => [x, z],
  rot: (x, z) => [z, -x],
  mir: (x, z) => [-x, z],
};

/** Builder in lane coordinates with a world transform. */
/** Natural size (width, height, length) of each set piece modelled in art/bigprops.py; one collision box holds one or more of them. */
export const SET_PIECES = { container: [2.5, 2.6, 5.4], dumpster: [2.1, 1.4, 3], bus: [2.94, 3.06, 9], truck: [2.7, 2.98, 5.4], train: [3.44, 3.32, 15], generator: [2.5, 1.95, 2.9], boat: [1.66, 1, 6.1] };
export class Lanes {
  constructor(tf) { this.mb = new MB(); this.tf = TF[tf]; this.swap = tf === 'rot'; this.lights = []; this.dyn = []; this.items = []; this.weapons = []; this.closets = []; this.holes = []; this.perches = []; this.clips = []; this.safe = []; this.crescendos = []; this.routes = []; this.props = []; this.beacons = []; this.exts = []; this.tales = []; this.nOil = 0; this.nTable = 0; }
  base(l, u, v) { return [LANE_C[l] + u, DIR[l] > 0 ? -W + v : W - v]; }
  pt(l, u, v) { const [x, z] = this.base(l, u, v); return this.tf(x, z); }
  /** world box from base-space rectangle */
  rect(x0, x1, z0, z1) {
    const a = this.tf(x0, z0), b = this.tf(x1, z1);
    return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  }
  lrect(l, u0, u1, v0, v1) { const a = this.base(l, u0, v0), b = this.base(l, u1, v1); return this.rect(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])); }
  raw(r, y0, y1, mat, extra) { const [x0, x1, z0, z1] = r; const b = { x0, x1, z0, z1, y0, y1, mat, ...(extra || {}) }; this.mb.boxes.push(b); return b; }
  /** box centred at (u, v): wu across, dv along */
  box(l, u, v, wu, dv, y0, y1, mat, extra) { return this.raw(this.lrect(l, u - wu / 2, u + wu / 2, v - dv / 2, v + dv / 2), y0, y1, mat, extra); }
  /** wall across the lane at v, from u0 to u1, with door gaps [[a, b], ...] in u */
  across(l, v, h, mat, gaps = [], t = 0.6, u0 = -LW, u1 = LW) {
    let cur = u0;
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > cur) this.box(l, (cur + a) / 2, v, a - cur, t, 0, h, mat); cur = b; }
    if (cur < u1) this.box(l, (cur + u1) / 2, v, u1 - cur, t, 0, h, mat);
  }
  /** wall along the lane at u, from v0 to v1, with gaps in v */
  along(l, u, v0, v1, h, mat, gaps = [], t = 0.6) {
    let cur = v0;
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > cur) this.box(l, u, (cur + a) / 2, t, a - cur, 0, h, mat); cur = b; }
    if (cur < v1) this.box(l, u, (cur + v1) / 2, t, v1 - cur, 0, h, mat);
  }
  roof(l, u0, u1, v0, v1, y, mat = 'concrete') { return this.raw(this.lrect(l, u0, u1, v0, v1), y, y + 0.35, mat); }
  /** a parked car (solid body + roof, drawn by the 'car' decor). along = parallel to the lane. */
  car(l, u, v, along = true, paint = 'rust') {
    const alongZ = along !== this.swap;
    const [x, z] = this.pt(l, u, v), w = alongZ ? 1.9 : 4.2, d = alongZ ? 4.2 : 1.9;
    this.raw([x - w / 2, x + w / 2, z - d / 2, z + d / 2], 0.15, 1.05, paint, { vis: false });
    this.raw([x - (alongZ ? 0.85 : 1.1), x + (alongZ ? 0.85 : 1.1), z - (alongZ ? 1.1 : 0.85), z + (alongZ ? 1.1 : 0.85)], 1.05, 1.65, 'dark', { vis: false });
    this.mb.deco({ k: 'car', x, z, alongZ, paint });
  }
  /** big vehicle / container: a plain solid with a rounded skin */
  block(l, u, v, wu, dv, h, mat, tint, model = 'container', face = 0) {
    const r = this.lrect(l, u - wu / 2, u + wu / 2, v - dv / 2, v + dv / 2);
    this.raw(r, 0, h, mat, { vis: false });
    this.mb.deco({ k: 'rbox', x0: r[0], x1: r[1], y0: 0, y1: h, z0: r[2], z1: r[3], mat: tint ? 'plain' : mat, tint, r: 0.12, uv: 0.5, model, size: SET_PIECES[model], face });
  }
  deco(l, u, v, d) { const [x, z] = this.pt(l, u, v); this.mb.deco({ ...d, x, z }); }
  lamp(l, u, v, h = 5, c = [1, 0.78, 0.45], r = 12) { this.deco(l, u, v, { k: 'lamp', h }); const [x, z] = this.pt(l, u, v); this.lights.push({ kind: 'bulb', x, y: h - 0.3, z, r, c }); }
  fire(l, u, v) { const [x, z] = this.pt(l, u, v); this.raw([x - 0.34, x + 0.34, z - 0.34, z + 0.34], 0, 0.95, 'crate', { vis: false }); this.mb.deco({ k: 'barrel', x, z, y: 0, mat: 'rust' }); this.lights.push({ kind: 'fire', x, y: 1.4, z, r: 9, c: [1.3, 0.6, 0.2] }); }
  bulb(l, u, v, y, c = [0.9, 0.95, 1], r = 10, flick = 0) { const [x, z] = this.pt(l, u, v); this.lights.push({ kind: 'bulb', x, y, z, r, c, flick }); }
  item(l, u, v, kinds, set, y) { const [x, z] = this.pt(l, u, v); this.items.push({ x, z, kinds, set, y }); }                         // set: something already stands there that explains it
  weapon(l, u, v, tier, fixed, set) { const [x, z] = this.pt(l, u, v); this.weapons.push({ x, z, tier, fixed, set }); }

  // ---- the places supplies come from (models: art/scenes.py)
  /** A model from scenes.py at (u, v), its front turned towards (du, dv) in the lane. */
  scene(model, l, u, v, du, dv, tilt = 0) { const [x, z] = this.pt(l, u, v), [a, b] = this.pt(l, u + du, v + dv); this.mb.deco({ k: 'scene', model, x, z, y: 0, yaw: Math.atan2(a - x, b - z) + tilt }); return [x, z]; }
  /** A police car that ran nose first into the wall on side s (1 / -1). What the crew had is on the ground behind it: guns by tier, and their ammunition. */
  police(l, s, v, tiers, ammo = true) {
    const u = s * 4.5, [x, z] = this.scene('police', l, u, v, s, 0, 0.09 * s);
    this.box(l, u, v, 4, 2, 0.15, 1.05, 'dark', { vis: false }); this.box(l, u - s * 0.3, v, 1.9, 1.6, 1.05, 1.62, 'dark', { vis: false }); this.beacons.push({ x, y: 1.8, z, hood: this.pt(l, s * 5.9, v) });
    tiers.forEach((t, i) => this.weapon(l, s * 2.9, v + (i ? 1.55 : -1.55), t, undefined, true)); if (ammo) { this.item(l, s * 1.2, v - 0.1, ['ammo'], true); }
  }
  /** A gun cabinet against the wall on side s, forced open. */
  locker(l, s, v, tiers, ammo = true) {
    this.scene('locker', l, s * 6.22, v, -s, 0); this.box(l, s * 6.22, v, 0.55, 1.8, 0, 2, 'metal', { vis: false });
    tiers.forEach((t, i) => this.weapon(l, s * 5.2, v + (tiers.length > 1 ? (i ? -0.55 : 0.55) : 0), t, undefined, true)); if (ammo) { this.item(l, s * 5.4, v - 1.75, ['ammo'], true); }
  }
  /** An ambulance left with its back doors open: nose to the wall on side s, or parked along that wall with its back to whoever comes up the lane. */
  ambulance(l, s, v, along = false, stocked = false) {                                       // stocked: two medkits, always
    if (along) {
      const u = s * 5.05; this.scene('ambulance', l, u, v, 0, 1); this.box(l, u, v, 2.4, 5.9, 0, 2.8, 'plain', { vis: false }); this.bulb(l, u, v - 3.2, 2.3, [0.85, 0.95, 0.9], 7, 1);
      this.scene('stretcher', l, s * 2.9, v - 3.9, 1, 0.4, 0.3); this.item(l, u - 0.5, v - 3.5, ['medkit', 'pills'], true); this.item(l, u + 0.6, v - 3.6, ['pills', 'medkit'], true); return;
    }
    this.scene('ambulance', l, s * 3.52, v, s, 0); this.box(l, s * 3.52, v, 5.9, 2.4, 0, 2.8, 'plain', { vis: false }); this.bulb(l, s * 0.3, v, 2.3, [0.85, 0.95, 0.9], 7, 1);
    this.scene('stretcher', l, -s * 1.9, v + 1.9, 0.5, 1, 0.5); this.item(l, s * 0.1, v + 0.55, stocked ? ['medkit'] : ['medkit', 'pills'], true); this.item(l, s * 0.1, v - 0.6, stocked ? ['medkit'] : ['pills', 'medkit'], true);
  }
  /** Where there is no road: a stretcher and trauma bags along the wall on side s. */
  triage(l, s, v) {
    this.scene('stretcher', l, s * 6, v, 0, 1); this.box(l, s * 6, v, 0.7, 1.9, 0, 0.8, 'plain', { vis: false }); this.scene('medbag', l, s * 5.9, v + 1.5, -s, 0.2); this.scene('medcab', l, s * 6.49, v - 1.6, -s, 0);
    this.item(l, s * 4.9, v + 0.8, ['medkit', 'pills'], true); this.item(l, s * 4.9, v - 0.8, ['pills', 'medkit'], true);
  }
  /** A work bench on the wall on side s, with pipe and wire on it. */
  bench(l, s, v) { this.scene('bench', l, s * 6.1, v, -s, 0); this.box(l, s * 6.1, v, 0.75, 1.9, 0, 0.94, 'wood', { vis: false }); this.item(l, s * 5.1, v, ['pipe'], true); }

  // ---- buildings and what people wrote on them
  /** The face of a building (client/mapmesh.js draws storeys of windows, doors and shop fronts on it). axis 'v': a wall across the lane at v = at; 'u': along the lane at u = at. n: which way it faces on that axis.
   *  a..b: how far it runs. solid: height from which the wall itself still has to be built (above a roofed room). */
  front(l, axis, at, n, a, b, y0, y1, style = 'apt', { solid = 0, mat = 'brick', holes } = {}) {
    const P = (q, d) => axis === 'v' ? this.pt(l, q, at + d) : this.pt(l, at + d, q), p = P(a, 0), q = P(b, 0), m = P((a + b) / 2, 0), o = P((a + b) / 2, n);
    if (solid && y1 > solid + 0.3) { if (axis === 'v') this.box(l, (a + b) / 2, at, b - a, 0.6, solid, y1, mat); else this.box(l, at, (a + b) / 2, 0.6, b - a, solid, y1, mat); }
    const k = solid || axis === 'v' && !/house/.test(style) ? 0.3 : 0; this.mb.deco({ k: 'front', x0: p[0] + (o[0] - m[0]) * k, z0: p[1] + (o[1] - m[1]) * k, x1: q[0] + (o[0] - m[0]) * k, z1: q[1] + (o[1] - m[1]) * k, nx: Math.round(o[0] - m[0]), nz: Math.round(o[1] - m[1]), y0, y1, style, holes });
  }
  /** A pitched roof over a house w x d. */
  gable(l, u, v, w, d, y) { const r = this.lrect(l, u - w / 2, u + w / 2, v - d / 2, v + d / 2); this.mb.deco({ k: 'gable', x0: r[0], x1: r[1], z0: r[2], z1: r[3], y }); }
  /** Something written or stuck on the first wall in direction (du, dv) from (u, v): 'note', 'paint' or 'flyer' (a few of them). finish() finds the wall and gives it its words. */
  tale(l, u, v, du, dv, kind = 'note', y = 0) { const a = this.pt(l, u, v), b = this.pt(l, u + du, v + dv); this.tales.push({ x: a[0], z: a[1], dx: b[0] - a[0], dz: b[1] - a[1], y, kind, at: l * 100 + v }); }
  closetAt(id, l, f, v, wall, door) { closet(this, id, l, f, v, wall, door); }
  /** A balcony on the outside of a wall across the lane: a dark window the infected climb out of. side: which way it faces along v. */
  balconyAt(l, u, v, side, y = 3.5) {
    const at = v + side * 1.25; this.box(l, u, at, 3.4, 1.9, y - 0.18, y, 'metal'); const [cx, cz] = this.pt(l, u, at), [hx, hz] = this.pt(l, u, v); this.mb.deco({ k: 'balcony', cx, cz, len: 3.4, dep: 1.9, y, w: 1.9, h: 2.2, hx, hz, off: 0.33 });
    const r = this.lrect(l, u - 2, u + 2, at - 1.2, at + 1.2); this.clips.push({ x0: r[0], x1: r[1], z0: r[2], z1: r[3], y0: y - 0.18, y1: y + 6 }); this.perch(l, u, at, y, [[u, v + side * 3.4]], { window: true }); const [bx, bz] = this.pt(l, u, v + side * 0.7); this.lights.push({ kind: 'bulb', x: bx, y: y + 2, z: bz, r: 6, c: [1, 0.72, 0.4], flick: 1 });
  }

  // ---- things a team can use
  /** An oil drum: solid until it is shot, burnt or caught in a blast. */
  oil(l, u, v) { const id = 'o' + this.nOil++, b = this.dynBox(id, 'oil', l, u, v, 0.62, 0.62, 0.95, 'rust'); this.props.push({ id, kind: 'oil', x: (b.x0 + b.x1) / 2, y: 0, z: (b.z0 + b.z1) / 2 }); }
  /** A fire extinguisher on the first wall in direction (du, dv) from (u, v). finish() finds the wall. */
  ext(l, u, v, du, dv = 0) { const a = this.pt(l, u, v), b = this.pt(l, u + du, v + dv); this.exts.push({ x: a[0], z: a[1], dx: b[0] - a[0], dz: b[1] - a[1] }); }
  /** A shop table beside a doorway (u0..u1 at v): stands at (hu, hv), and can be thrown over to block the door. along: it stands along the lane. */
  table(l, u0, u1, v, hu, hv, along = false) {
    const id = 't' + this.nTable++; this.dynBox(id, 'table', l, hu, hv, along ? 0.9 : 3.2, along ? 3.2 : 0.9, 0.9, 'wood'); this.dynBox(id + 'b', 'tableup', l, (u0 + u1) / 2, v, u1 - u0, 0.45, 1.1, 'wood');
    const [x, z] = this.pt(l, hu, hv), [dx, dz] = this.pt(l, (u0 + u1) / 2, v); this.props.push({ id, kind: 'table', x, y: 0, z, door: { x: dx, z: dz } });
  }
  /** dynamic geometry: a barricade, gate or closet door that the server opens/closes */
  dynBox(id, kind, l, u, v, wu, dv, h, mat) {
    const r = this.lrect(l, u - wu / 2, u + wu / 2, v - dv / 2, v + dv / 2);
    const b = { x0: r[0], x1: r[1], z0: r[2], z1: r[3], y0: 0, y1: h, mat, vis: false, dyn: id };
    this.dyn.push({ id, kind, box: b });
    return b;
  }
  /** the four lane dividers (with the three link gaps) and the outer shell */
  frame(floorMat, wallMat, h = 7, gapLen = 3.6) {
    const mb = this.mb;
    for (let l = 0; l < LANES; l++) { const e0 = l === 0 ? 1 : 0, e1 = l === LANES - 1 ? 1 : 0; this.raw(this.rect(LANE_C[l] - 7 - e0, LANE_C[l] + 7 + e1, -W - 1, W + 1), -1, 0, floorMat); }
    for (const [x, z, w, d] of [...LANE_C.flatMap(x => [[x, -(W + 0.5), 14, 1], [x, W + 0.5, 14, 1]]), [-(HX + 0.5), 0, 1, 2 * W + 2], [HX + 0.5, 0, 1, 2 * W + 2]]) {
      const r = this.rect(x - w / 2, x + w / 2, z - d / 2, z + d / 2); this.raw(r, 0, h + 1, wallMat, { shell: true });
    }
    // dividers between the lanes, open at alternate ends
    for (let l = 0; l < LANES - 1; l++) {
      const x = LANE_C[l] + 7, open = DIR[l];
      const a = open < 0 ? -W + gapLen : -W, b = open < 0 ? W : W - gapLen;
      this.raw(this.rect(x - 0.5, x + 0.5, a, b), 0, h, wallMat, { divider: true });
    }
  }
  /** Safe-room door: a pair of steel leaves in a 3.4 m opening, with a lintel above. zone 'start' | 'end': which safe room is behind it. */
  safeDoor(id, l, v, zone, wallH = 3.2) { this.box(l, 0, v, 3.4, 0.6, 2.5, wallH, 'concrete'); this.dynBox(id, 'safedoor', l, 0, v, 3.4, 0.24, 2.5, 'metal'); const [x, z] = this.pt(l, 0, v); this.safe.push({ id, zone, x, z }); }

  // ---- high ground: only the infected can get up here. A perch is a standing spot; `at` lists the places on the ground (u, v) where they climb up or drop down.
  perch(l, u, v, y, at, extra) { const [x, z] = this.pt(l, u, v); this.perches.push({ x, y, z, at: at.map(([a, b, c]) => { const q = this.pt(c ?? l, a, b); return { x: q[0], z: q[1] }; }), ...extra }); }
  /** A window through the wall between lane l and the next one, `v` along lane l, with a balcony on lane l's side (or the far side: side = 1). Infected cross here from lane to lane. */
  window(l, v, { y = 3.5, w = 2.2, h = 2.3, side = 0, warm = [1, 0.72, 0.4] } = {}) {
    const m = l + 1, vm = 56 - v, a = side ? m : l, va = side ? vm : v, s = side ? -1 : 1;                                            // a: the lane with the balcony; s: which edge of it
    const x = LANE_C[l] + 7, z = this.base(l, 0, v)[1];
    this.holes.push({ r: this.rect(x - 0.6, x + 0.6, z - w / 2, z + w / 2), y0: y, y1: y + h });
    const r = this.lrect(a, s > 0 ? 4.7 : -LW, s > 0 ? LW : -4.7, va - 2.3, va + 2.3); this.raw(r, y - 0.18, y, 'metal');
    this.mb.deco({ k: 'balcony', cx: (r[0] + r[1]) / 2, cz: (r[2] + r[3]) / 2, len: 4.6, dep: 1.8, y, w, h, hx: this.tf(x, z)[0], hz: this.tf(x, z)[1], off: 0.53, both: true, up: true });
    this.clips.push({ x0: r[0] - 0.4, x1: r[1] + 0.4, z0: r[2] - 0.4, z1: r[3] + 0.4, y0: y - 0.18, y1: y + 6 });
    const id = 'w' + this.holes.length;
    this.perch(a, s * 5.3, va, y, [[s * 4.1, va], [s * 4.1, va + 1.6]], { id, window: true });                                        // out on the balcony
    this.perch(side ? l : m, side ? 7 : -7, side ? v : vm, y, [[side ? 5.7 : -5.7, side ? v : vm]], { id: id + 'b', to: id, window: true });   // standing in the opening itself
    const [bx, bz] = this.pt(a, s * 6.1, va); this.lights.push({ kind: 'bulb', x: bx, y: y + h - 0.2, z: bz, r: 7, c: warm, flick: 1 });
  }
}

// ---------------------------------------------------------------- the stretch in the middle: six kinds of place, dressed by each chapter. f = 1 or -1 mirrors one across its lane.
/** Rescue closet at the side of a lane, 3.6 m long from v: a survivor who has died waits here for the team to open the door. */
export function closet(L, id, l, f, v, wall, door) {
  const a = Math.min(3.8 * f, LW * f), b = Math.max(3.8 * f, LW * f);
  L.along(l, 3.8 * f, v, v + 3.6, 3, wall, [[v + 0.5, v + 3.1]]); L.across(l, v, 3, wall, [], 0.5, a, b); L.across(l, v + 3.6, 3, wall, [], 0.5, a, b); L.roof(l, a, b, v, v + 3.6, 3);
  L.dynBox(id, 'closet', l, 3.8 * f, v + 1.8, 0.5, 2.6, 2.6, door);
  const [x, z] = L.pt(l, 5.2 * f, v + 1.8), [dx, dz] = L.pt(l, 3.1 * f, v + 1.8); L.closets.push({ x, z, door: id, out: { x: dx, z: dz } });
}
const PLACES = {
  /** An open stretch split down the middle: two ways, one of them barricaded each run. */
  square(L, l, f, o) {
    L.block(l, 3.4 * f, 9.5, ...o.big[0]);
    L.along(l, 0, 17, 38, 3.2, o.wall);
    L.dynBox('bar' + l + 'a', 'barricade', l, -3.4, 27, 6.2, 0.9, 3.2, 'wood'); L.dynBox('bar' + l + 'b', 'barricade', l, 3.4, 29, 6.2, 0.9, 3.2, 'wood'); L.routes.push(['bar' + l + 'a', 'bar' + l + 'b']);
    o.wreck(L, l, -3.6 * f, 44, true); L[o.meds](l, f, 46.6, true); L.oil(l, 1.5 * f, 14.6); L.oil(l, -5.9 * f, 37.5); L.box(l, 4.6 * f, 21, 2, 1.2, 0, 1.2, 'wood'); L.box(l, -5 * f, 33, 1.6, 1.6, 0, 1.3, 'wood');
    o.lamp(L, l, -5.8 * f, 10); o.lamp(L, l, 5.8 * f, 39); L.fire(l, 1.4 * f, 41.5);
    L.item(l, 5.7 * f, 24, ['pills', 'pipe', 'medkit']); L.item(l, -5.7 * f, 21, ['molotov', 'pills', 'bile']); L.item(l, -5.6 * f, 48, ['ammo']);
    L.perch(l, 0, 18, 3.2, [[-1.4, 18]]); L.perch(l, 0, 37, 3.2, [[1.4, 37]]);
  },
  /** A building: one corridor, blocked half way, so the way on leads through the side rooms. */
  hall(L, l, f, o) {
    L.across(l, 8, 3.4, o.inner, [[-1.7, 1.7]]); L.across(l, 46, 3.4, o.inner, [[-1.7, 1.7]]); L.roof(l, -LW, LW, 8, 46, 3.4, o.roof);
    L.along(l, -2.9 * f, 8, 46, 3.4, o.inner, [[13.6, 16.4], [33.6, 36.4]], 0.4); L.along(l, 2.9 * f, 8, 46, 3.4, o.inner, [[17.6, 20.4], [39.6, 42.4]], 0.4);
    L.box(l, 0, 28, 5.4, 1.4, 0, 2.4, 'wood');                                                                   // furniture piled up in the corridor
    L.across(l, 30, 3.4, o.inner, [], 0.4, f > 0 ? 2.9 : -LW, f > 0 ? LW : -2.9); L.across(l, 24, 3.4, o.inner, [f > 0 ? [-5.2, -3] : [3, 5.2]], 0.4, f > 0 ? -LW : 2.9, f > 0 ? -2.9 : LW);
    L.box(l, -5.9 * f, 19, 1.1, 3, 0, 0.9, 'wood'); L.box(l, 5.9 * f, 25, 1.1, 3, 0, 1.6, 'wood'); L.box(l, 5.6 * f, 35, 1.7, 1.4, 0, 0.9, 'wood'); L.box(l, -5.9 * f, 41, 1.1, 3, 0, 1.9, 'wood');
    L.bulb(l, 0, 12, 3, o.cold, 8, 1); L.bulb(l, -4.4 * f, 20, 3, o.warm, 7); L.bulb(l, -4.4 * f, 32, 3, [1, 0.3, 0.2], 7, 1); L.bulb(l, 4.4 * f, 25, 3, o.cold, 7, 1); L.bulb(l, 0, 42, 3, o.warm, 8);
    L.item(l, 5.6 * f, 21, ['medkit', 'pills']); L.item(l, 5.6 * f, 38, ['pipe', 'molotov', 'bile']); L.item(l, -5.7 * f, 28, ['pills', 'medkit']); L.item(l, 0, 44, ['ammo']); L.locker(l, f, 43.4, [2], false); L.table(l, -1.7, 1.7, 8, 2.1 * f, 10.8, true); L.ext(l, 0, 23.5, f); L.ext(l, 0, 38.5, -f); L.oil(l, -5.9 * f, 25.2);
    L.perch(l, -4, 9, 3.75, [[-4, 6.8]]); L.perch(l, 4, 45, 3.75, [[4, 47.2]]);
  },
  /** A low, dark deck on pillars, with things parked in the bays. */
  deck(L, l, f, o) {
    L.across(l, 8, 4, o.wall, [f > 0 ? [-5.2, -1.6] : [1.6, 5.2]]); L.across(l, 48, 4, o.wall, [f > 0 ? [1.6, 5.2] : [-5.2, -1.6]]); L.roof(l, -LW, LW, 8, 48, 4, o.roof);
    for (const v of [14, 22, 30, 38]) for (const u of [-2.7, 2.7]) L.box(l, u, v, 0.8, 0.8, 0, 4, 'concrete');
    o.wreck(L, l, -4.4 * f, 18, false); o.wreck(L, l, 4.4 * f, 26, false); if (o.guns === 'police') L.police(l, -f, 34, [1], false); else { o.wreck(L, l, -4.4 * f, 34, false); L.locker(l, -f, 42.4, [1], false); } o.wreck(L, l, 4.4 * f, 42, false); L.oil(l, 1.8 * f, 13.6); L.oil(l, 5.9 * f, 36.4); L.ext(l, 5 * f, 22, f); L.ext(l, -5 * f, 39.6, -f);
    for (const [v, q] of [[22, f], [30, -f], [38, f]]) L.across(l, v, 1.15, 'concrete', [q > 0 ? [2.9, LW] : [-LW, -2.9]], 0.5);
    L.bulb(l, 0, 10, 3.6, o.cold, 9, 1); L.bulb(l, 3.8 * f, 24, 3.6, [1, 0.32, 0.2], 8); L.bulb(l, -4 * f, 36, 3.6, o.cold, 8, 1); L.bulb(l, 0, 46, 3.6, o.warm, 9);
    L.item(l, 5.8 * f, 12, ['molotov', 'pills', 'pipe']); L.item(l, -5.8 * f, 25, ['medkit', 'pills']); L.item(l, 5.8 * f, 33, ['pills', 'bile']); L.item(l, -5.8 * f, 45, ['ammo']);
    L.perch(l, 0, 47, 4.35, [[0, 49.4]]); L.perch(l, 0, 9, 4.35, [[0, 6.6]]);
  },
  /** The second alarm: hold the yard until the gate has opened. */
  yard(L, l, f, o) {
    L.block(l, -3.6 * f, 11, ...o.big[1]); L.box(l, 4 * f, 17, 3.6, 0.8, 0, 1.1, 'concrete'); L.box(l, -2.6 * f, 23, 3.6, 0.8, 0, 1.1, 'concrete');
    L.across(l, 34, 4.4, o.wall, [[-2, 2]], 0.8); L.dynBox('gate' + l, 'gate', l, 0, 34, 4, 0.5, 4.4, 'metal');
    { const [x, z] = L.pt(l, 4.6 * f, 33.2); L.crescendos.push({ l, x, y: 1.3, z, gate: 'gate' + l, open: 24, panic: 42, label: o.gate }); }
    L.bulb(l, 0, 32.4, 4.6, [1, 0.25, 0.15], 10); o.lamp(L, l, 5.8 * f, 12); o.lamp(L, l, -5.8 * f, 27); L.fire(l, 1.6 * f, 19.5);
    L[o.guns](l, -f, 28.3, [2, 2]); L.oil(l, 1.3 * f, 14.5); L.oil(l, 5.9 * f, 29.5); L.oil(l, -5.9 * f, 24.6); L.ext(l, 3.2 * f, 32, 0, 1); L.item(l, 5.8 * f, 22, ['medkit']); L.item(l, 5.8 * f, 26, ['pipe', 'molotov', 'bile']); L.item(l, -5.8 * f, 18, ['pills', 'medkit']);
    o.wreck(L, l, 3.6 * f, 41, true); closet(L, 'closet' + l, l, -f, 42, o.wall, 'wood'); o.lamp(L, l, 5.8 * f, 46); L.item(l, 5.6 * f, 49, ['pills', 'molotov']);
    L.perch(l, -4.5, 34, 4.4, [[-4.5, 31.8], [-4.5, 36.2]]); L.perch(l, 4.5, 34, 4.4, [[3.2, 31.8], [4.5, 36.2]]);
  },
  /** Tall blocks close in from alternate sides: a crooked passage about four metres wide. */
  canyon(L, l, f, o) {
    const h = o.tall || 4.4; for (const [u, v, d] of [[-4.3 * f, 14, 15], [4.3 * f, 25, 13], [-4.3 * f, 39, 10]]) o.stack(L, l, u, v, 4.4, d, h);
    L.box(l, 0.9 * f, 9.5, 2.2, 1, 0, 1.2, 'wood'); L.oil(l, 5.9 * f, 11.2); L.oil(l, -5.9 * f, 24.4); L.oil(l, 5.9 * f, 34); L.box(l, -0.8 * f, 30, 2, 1, 0, 1.2, 'wood');
    L.fire(l, -5.2 * f, 27); o.lamp(L, l, 5.8 * f, 12); o.lamp(L, l, 5.8 * f, 36); L.bulb(l, 0, 22, 3.6, [1, 0.35, 0.2], 7, 1);
    L.item(l, 5.7 * f, 16, ['pills', 'pipe', 'molotov']); L.item(l, -5.7 * f, 31, ['medkit', 'pills', 'bile']); L.item(l, -3 * f, 47, ['ammo']);
    closet(L, 'closet' + l, l, f, 44, o.wall, 'wood');
    L.perch(l, -4.3 * f, 8, h, [[-4.3 * f, 5.6]]); L.perch(l, 4.3 * f, 30, h, [[4.3 * f, 32.6]]); L.perch(l, -4.3 * f, 35.6, h, [[-4.3 * f, 33]]); L.perch(l, 2.8 * f, 25, h, [[1.2 * f, 25]]);
  },
  /** A canopy on posts, then a small building to push through. */
  depot(L, l, f, o) {
    L.roof(l, -5.2, 5.2, 9, 21, 4.4, o.roof); for (const v of [10, 20]) for (const u of [-4.4, 4.4]) L.box(l, u, v, 0.5, 0.5, 0, 4.4, 'metal');
    L.block(l, 0, 15, ...o.big[2]); L.bulb(l, -2.6, 15, 4.1, o.cold, 10, 1); L.bulb(l, 3, 11, 4.1, o.cold, 8);
    o.wreck(L, l, 4 * f, 25.5, false); L.fire(l, -4.8 * f, 24.5); L.oil(l, 2.2 * f, 12.6); L.oil(l, 1.7 * f, 11.9); L.oil(l, -2.3 * f, 18); L.oil(l, 5.9 * f, 28.6); L.ext(l, 5 * f, 33, f); L.table(l, f > 0 ? -5.2 : 1.8, f > 0 ? -1.8 : 5.2, 30, 0.4 * f, 31.3);
    L.across(l, 30, 3.4, o.inner, [f > 0 ? [-5.2, -1.8] : [1.8, 5.2]]); L.across(l, 44, 3.4, o.inner, [f > 0 ? [1.8, 5.2] : [-5.2, -1.8]]); L.roof(l, -LW, LW, 30, 44, 3.4, o.roof);
    L.box(l, 1.6 * f, 34, 6.6, 0.9, 0, 1.6, 'wood'); L.box(l, -1.6 * f, 38, 6.6, 0.9, 0, 1.6, 'wood'); L.box(l, 5.4 * f, 40.6, 1.8, 1, 0, 1, 'wood');
    L.bulb(l, -4 * f, 32, 3, o.warm, 7, 1); L.bulb(l, 4 * f, 39.6, 3, o.cold, 7);
    L.item(l, 5.8 * f, 36, ['medkit', 'pills']); L.item(l, -5.8 * f, 40.6, ['pipe', 'molotov', 'pills']); L.item(l, 5.8 * f, 18, ['pills', 'bile']); L.item(l, -5.8 * f, 47, ['medkit', 'pipe']); L.item(l, 0, 46.4, ['ammo']);
    o.lamp(L, l, -5.8 * f, 49);
    L.perch(l, 0, 10, 4.75, [[0, 7.6]]); L.perch(l, 4, 31, 3.75, [[4, 28.6]]); L.perch(l, -4, 43, 3.75, [[-4, 45.6]]);
  },
};
/** Fill the lanes between the first two and the last two. plan: [[place, mirror], ...] */
Object.assign(PLACES, MORE);
function middle(L, plan, o) { if (plan.length !== LANES - 4) throw new Error('a chapter needs ' + (LANES - 4) + ' places'); plan.forEach(([k, f], i) => PLACES[k](L, i + 2, f, o)); }
const street = (c = [1, 0.72, 0.42], r = 12) => (L, l, u, v) => L.lamp(l, u, v, 5, c, r), hung = (c, y = 5.4) => (L, l, u, v) => L.bulb(l, u * 0.75, v, y, c, 14, v % 3 === 0 ? 1 : 0);

/** Cut the window openings into the walls between the lanes. */
function cutHoles(L) {
  for (const h of L.holes) {
    const [x0, x1, z0, z1] = h.r, B = L.mb.boxes, i = B.findIndex(b => b.divider && x0 < b.x1 && x1 > b.x0 && z0 < b.z1 && z1 > b.z0); if (i < 0) throw new Error('window outside its wall');
    const b = B[i], alongX = b.x1 - b.x0 > b.z1 - b.z0, k0 = alongX ? 'x0' : 'z0', k1 = alongX ? 'x1' : 'z1', a = alongX ? x0 : z0, c = alongX ? x1 : z1;
    B.splice(i, 1, { ...b, [k1]: a }, { ...b, [k0]: c }, { ...b, [k0]: a, [k1]: c, y1: h.y0 }, { ...b, [k0]: a, [k1]: c, y0: h.y1 });
  }
}

/** Each kind of supply lies by something that explains it. A spot that could hold several kinds gets one of them: whichever is owed most, so the mix over a chapter stays what the lists say. */
const HOSTS = { med: ['medbag', 0.3], ammo: null, molotov: ['jerry', 0.42], pipe: ['tools', 0.42], bile: ['biocase', 0.38] };
const groupOf = (k) => k === 'medkit' || k === 'pills' ? 'med' : k;
export function furnish(L, boxes, fy, o) {
  const solid = boxes.filter(b => !b.roof), owed = { med: 0, molotov: 0, pipe: 0, bile: 0 }, ray = (x, z, dx, dz, max, y = 0) => raycast(solid, [x, y + 1.45, z], [dx, 0, dz], max), ground = (x, z, y) => y > 0.5 ? floorAt(solid, x, z, y + 0.4) : fy(x, z);
  for (const it of L.items) {
    const g = [...new Set(it.kinds.map(groupOf))]; if (g.length > 1) { for (const k of it.kinds) owed[groupOf(k)] += 1 / it.kinds.length; const w = g.sort((a, b) => owed[b] - owed[a])[0]; owed[w]--; it.kinds = it.kinds.filter(k => groupOf(k) === w); }
    const y = it.y ?? fy(it.x, it.z); if (it.set || !it.y && y > 0.5) continue; const zone = [o.start, o.end].some(z => z && it.x > z[0] && it.x < z[1] && it.z > z[2] && it.z < z[3]), kind = groupOf(it.kinds[0]); if (zone && kind === 'med') continue;      // the kits laid out in a safe room speak for themselves
    const D = [[1, 0], [-1, 0], [0, 1], [0, -1]]; let best = null;
    if (kind === 'med') for (const [dx, dz] of D) {                                                                                    // a first-aid cabinet, if there is a wall to hang it on
      const h = ray(it.x, it.z, dx, dz, 1.7, y), side = [-dz, dx]; if (!h || Math.abs(h.n[1]) > 0.1 || best && best.t <= h.t) continue;
      if ([-0.6, 0.75].every(q => { const a = ray(it.x + side[0] * q, it.z + side[1] * q, dx, dz, 1.75, y); return a && Math.abs(a.t - h.t) < 0.02; }) && raycast(solid, [it.x, y + 1.95, it.z], [dx, 0, dz], 1.75)) best = { t: h.t, dx, dz };
    }
    if (best) { L.mb.deco({ k: 'scene', model: 'medcab', x: it.x + best.dx * best.t, z: it.z + best.dz * best.t, y, yaw: Math.atan2(-best.dx, -best.dz) }); continue; }
    if (!HOSTS[kind]) continue; const [model, r] = HOSTS[kind];
    for (let i = 0; i < 8; i++) {                                                                                                      // on the floor next to it, as far out of the way as there is room for
      const a = i * Math.PI / 4, dx = Math.cos(a), dz = Math.sin(a), x = it.x + dx * 0.72, z = it.z + dz * 0.72; if (hitBox(solid, x, y + 0.05, z, r, 0.5) || L.dyn.some(d => hitBox([d.box], x, y + 0.05, z, r + 0.2, 0.5)) || Math.abs(ground(x, z, y) - y) > 0.05) continue;
      const wall = Math.min(...D.map(([p, q]) => { const h = ray(x, z, p, q, 6, y); return h ? h.t : 6; })); if (!best || wall < best.wall - 0.05) best = { x, z, wall, yaw: Math.atan2(-dx, -dz) };
    }
    if (best) L.mb.deco({ k: 'scene', model, x: best.x, z: best.z, y, yaw: best.yaw });
  }
  let n = 0; for (const e of L.exts) { const h = raycast(solid, [e.x, 1.2, e.z], [e.dx, 0, e.dz], 7); if (!h) throw new Error('no wall for an extinguisher'); L.props.push({ id: 'e' + n++, kind: 'ext', x: e.x + e.dx * h.t, y: 1.15, z: e.z + e.dz * h.t, yaw: Math.atan2(-e.dx, -e.dz) }); }
}

/** What no lamp reaches is this much of what a chapter's theme says. 0.67 measures as 30% darker on screen; the lamps themselves are set in client/lights.js. */
const DARK = 0.67; export const darker = (t) => ({ ...t, light: t.light * DARK, sky: t.sky.map(v => v * DARK), fog: t.fog.map(v => v * DARK) });
/** Turn the plain walls between the streets into rows of buildings: each stretch gets its own material and height, and a face on both sides. Windows the infected use fall inside one building. */
function buildings(L, o) {
  const B = L.mb.boxes, S = o.streets, out = []; let seed = 7; for (const c of o.id) seed = seed * 31 + c.charCodeAt(0) >>> 0; const rnd = () => { seed = seed * 1103515245 + 12345 >>> 0; return (seed >>> 8) / 16777216; };
  for (const b of B) {
    if (!b.divider && !b.shell) { out.push(b); continue; }
    const alongX = b.x1 - b.x0 > b.z1 - b.z0, k0 = alongX ? 'x0' : 'z0', k1 = alongX ? 'x1' : 'z1', n0 = alongX ? 'z0' : 'x0', n1 = alongX ? 'z1' : 'x1', H = L.holes.map(h => ({ x0: h.r[0], x1: h.r[1], z0: h.r[2], z1: h.r[3], y0: h.y0, y1: h.y1 })).filter(h => h.x0 < b.x1 && h.x1 > b.x0 && h.z0 < b.z1 && h.z1 > b.z0);
    let p = b[k0]; while (p < b[k1] - 0.01) {
      let q = p + 9 + rnd() * 9; if (b[k1] - q < 7) q = b[k1]; for (const h of H) if (q > h[k0] - 2.6 && q < h[k1] + 2.6) q = Math.min(b[k1], h[k1] + 2.8); q = Math.min(q, b[k1]); const T = S[Math.floor(rnd() * S.length)], y1 = Math.max(b.y1, T.h[Math.floor(rnd() * T.h.length)]), piece = { ...b, [k0]: p, [k1]: q, y1, mat: T.mat }; out.push(piece);
      const holes = H.filter(h => h[k0] >= p && h[k1] <= q).map(h => [h[k0], h[k1], h.y0, h.y1]);
      for (const s of [-1, 1]) { const f = s > 0 ? b[n1] : b[n0], lim = alongX ? (L.swap ? HX : W) : (L.swap ? W : HX); if (b.shell && Math.abs(f) > lim + 0.2) continue; L.mb.deco({ k: 'front', x0: alongX ? p : f, x1: alongX ? q : f, z0: alongX ? f : p, z1: alongX ? f : q, nx: alongX ? 0 : s, nz: alongX ? s : 0, y0: 0, y1, style: T.style, holes }); }
      p = q;
    }
  }
  L.mb.boxes = out; for (const d of L.mb.decor) if (d.k === 'balcony' && d.up) { const w = out.find(b => (b.divider || b.shell) && d.hx > b.x0 - 0.1 && d.hx < b.x1 + 0.1 && d.hz > b.z0 - 0.1 && d.hz < b.z1 + 0.1); d.top = w ? w.y1 : d.y + 3; d.style = o.open ? 'escape' : 'gallery'; }
}
/** Find the wall for everything written, in the order the team comes to it, and hand out the chapter's words. */
export function write(L, boxes, id) {
  const S = STORY[id], solid = boxes.filter(b => !b.dyn && !b.clip && b.vis !== false && !b.roof), notes = [], n = { note: 0, paint: 0, flyer: 0 }, T = [...L.tales].sort((a, b) => a.at - b.at); if (!S) return notes;
  const spots = T.map(t => { const y = t.y + 1.5, h = raycast(solid, [t.x, y, t.z], [t.dx, 0, t.dz], 9); if (!h || Math.abs(h.n[1]) > 0.1) return null; const R = [h.n[2], -h.n[0]], half = t.kind === 'note' ? 0.35 : t.kind === 'paint' ? 1.3 : 0.75, x = t.x + t.dx * h.t, z = t.z + t.dz * h.t;
    for (const sh of [0, 0.7, -0.7, 1.5, -1.5, 2.3, -2.3]) if ([-1, -0.5, 0, 0.5, 1].every(k => [-0.42, 0.42].every(e => { const a = raycast(solid, [x + h.n[0] * 0.5 + R[0] * (sh + k * half), y + e, z + h.n[2] * 0.5 + R[1] * (sh + k * half)], [-h.n[0], 0, -h.n[2]], 0.62); return a && Math.abs(a.t - 0.5) < 0.02; }))) return { kind: t.kind, x: x + R[0] * sh, y, z: z + R[1] * sh, nx: h.n[0], nz: h.n[2], rx: R[0], rz: R[1] }; return null; }).filter(Boolean);
  const many = spots.filter(q => q.kind === 'note').length; let k = 0;
  for (const q of spots) {
    if (q.kind === 'note') { const i = many >= S.notes.length ? Math.floor(k * S.notes.length / many) : k; if (many > S.notes.length && k && Math.floor((k - 1) * S.notes.length / many) === i) { q.kind = 'flyer'; } k++; if (q.kind === 'note') { if (S.notes[i]) notes.push({ ...q, i, text: S.notes[i][0] }); continue; } }
    if (q.kind === 'paint') { const i = n.paint++ % S.paint.length; notes.push({ ...q, i, text: S.paint[i] }); continue; }
    for (let j = 0; j < 3; j++) { const i = n.flyer++ % S.flyers.length, u = (j - 1) * 0.52; notes.push({ kind: 'flyer', i, x: q.x + q.rx * u, z: q.z + q.rz * u, y: q.y + ((i * 7) % 5 - 2) * 0.06, nx: q.nx, nz: q.nz, rx: q.rx, rz: q.rz, text: S.flyers[i].join('. ') }); }
  }
  return notes;
}
function finish(L, o) {
  if (o.streets) buildings(L, o); cutHoles(L);
  const mb = L.mb, boxes = mb.boxes;
  const fy = (x, z) => Math.max(0, floorAt(boxes.filter(b => !b.dyn), x, z, 2.2));
  const spawns = o.spawns.map(([l, u, v]) => { const [x, z] = L.pt(l, u, v), [fx, fz] = L.pt(l, u, v + 3); return { x, z, y: fy(x, z), yaw: Math.atan2(-(fx - x), -(fz - z)) }; });
  furnish(L, boxes, fy, o);
  const pickups = [];
  for (const w of L.weapons) pickups.push({ x: w.x, z: w.z, y: fy(w.x, w.z), kind: w.tier === 2 ? 'rifle' : 'smg', tier: w.tier, fixed: w.fixed, spot: 'weapon' });
  for (const it of L.items) pickups.push({ x: it.x, z: it.z, y: it.y ?? fy(it.x, it.z), kind: it.kinds[0], kinds: it.kinds, spot: 'item' });
  if (o.open) { const s = o.spawns[0], [x, z] = L.pt(...s); for (let i = 0; i < 5; i++) pickups.push({ x, z, y: fy(x, z), kind: 'pills', kinds: ['pills'], spot: 'air' }); }      // empty until the helicopter drops something (the server moves them)
  pickups.forEach((p, i) => { p.id = i; });
  const zone = (z) => z && { x0: z[0], x1: z[1], z0: z[2], z1: z[3] };
  const m = {
    notes: write(L, boxes, o.id), id: o.id, name: o.name, desc: o.desc, campaign: true, chapter: o.chapter, next: o.next || null, open: o.open,
    perches: L.perches, clips: L.clips, safe: L.safe, props: L.props, beacons: L.beacons, theme: darker(o.theme), boxes, decor: mb.decor, pickups, lights: L.lights, dyn: L.dyn,
    start: zone(o.start), end: zone(o.end), closets: L.closets, crescendos: L.crescendos.sort((a, b) => a.l - b.l), hx: L.swap ? W : HX, hz: L.swap ? HX : W, lane: { c: LANE_C, swap: L.swap, mir: L.tf === TF.mir }, finale: o.finale || null,
    routes: [...(o.routes || []), ...L.routes], roofY: o.roofY || 9,
    spawns: { t0: spawns, t1: spawns, ffa: spawns },
    // fields the arena code expects
    base: { x: 0, z: 0 }, spawnX: [], ffa: [], golden: { x: 0, z: 0, y: 0 }, hill: { x: 0, z: 0, r: 1, y: 0 }, flags: [],
  };
  if (!o.open) {
    for (let l = 0; l < LANES; l++) { const [x0, x1, z0, z1] = L.rect(LANE_C[l] - 7, LANE_C[l] + 7, -W - 1, W + 1); boxes.push({ x0, x1, z0, z1, y0: m.roofY, y1: m.roofY + 0.6, mat: 'dark', roof: true }); }
  }
  return m;
}

// =============================================================== CHAPTER 1: BLACKOUT (city streets at night)
function blackout() {
  const L = new Lanes('id');
  L.frame('asphalt', 'brick', 7);
  // ---- lane 0: start safe room, street, a fence choke, a gutted diner to pass through
  L.across(0, 8.5, 3.2, 'concrete', [[-1.7, 1.7]]);            // safe room front wall, door in the middle
  L.safeDoor('doorS', 0, 8.5, 'start');
  L.roof(0, -LW, LW, 0, 8.5, 3.2);
  L.bulb(0, 0, 4, 2.8, [0.95, 1, 0.9], 9);
  L.box(0, -4.5, 2.5, 3, 1, 0, 0.9, 'wood');                   // weapon table
  L.weapon(0, -5.2, 2.5, 1, 'smg'); L.weapon(0, -3.8, 2.5, 1, 'mossberg');
  L.weapon(0, 4.8, 2.4, 1, 'mp5'); L.weapon(0, 3.4, 2.4, 1, 'shotgun');
  L.box(0, 4.1, 2.4, 3, 1, 0, 0.9, 'wood');
  for (const u of [-5, -3.4, 3.4, 5]) L.item(0, u, 6.6, ['medkit']);
  L.item(0, 0, 1.4, ['ammo']);
  L.car(0, -3.5, 14, true, 'blue'); L.police(0, 1, 19.5, [1]); L.car(0, -4.2, 26.5, true, 'olive');
  L.lamp(0, 5.6, 13); L.lamp(0, -5.6, 24, 5, [1, 0.6, 0.35], 11);
  L.fire(0, 2.2, 27);
  L.item(0, 5.5, 22, ['pills', 'pipe', 'molotov']); L.item(0, -6, 18, ['pills', 'medkit']);
  L.across(0, 31, 3.2, 'brick', [[1.6, 5]]);                   // fence line: one gap
  L.box(0, -2, 33.5, 4, 1, 0, 1.2, 'concrete');
  L.across(0, 38, 3.4, 'brick', [[-5.2, -1.8]]);               // diner: in through the north door...
  L.across(0, 46, 3.4, 'brick', [[1.8, 5.2]]);                 // ...out through the south door
  L.roof(0, -LW, LW, 38, 46, 3.4, 'concrete');
  L.box(0, 2.5, 41, 7, 1.2, 0, 1.1, 'wood');                   // counter
  L.box(0, -4.5, 43.5, 2, 2, 0, 0.8, 'wood');
  L.bulb(0, 0, 42, 3, [1, 0.85, 0.6], 8, 1);
  L.item(0, 5.6, 39.5, ['pills', 'molotov', 'medkit']); L.item(0, -5.6, 44.5, ['pipe', 'bile', 'pills']);
  L.car(0, -3.5, 50.5, false, 'red'); L.table(0, -5.2, -1.8, 38, 0.7, 39.2); L.ext(0, 5, 43.5, 1); L.oil(0, -5.9, 29.6); L.oil(0, 5.9, 27.5);
  L.lamp(0, -5.6, 53);
  // ---- lane 1: two ways through the block (alley or hardware store) - the director bars one each run
  L.car(1, 3, 4, false, 'olive');
  L.along(1, 0, 8, 30, 3.4, 'brick');                          // splits the lane in two
  L.across(1, 8, 3.4, 'brick', [[2, 5.2]], 0.6, 0.3, LW);      // store front (east half) with a door
  L.across(1, 30, 3.4, 'brick', [[2, 5.2]], 0.6, 0.3, LW);
  L.roof(1, 0.3, LW, 8, 30, 3.4);
  L.box(1, 3.5, 14, 1, 4, 0, 1.6, 'wood'); L.box(1, 5.6, 21, 1.4, 5, 0, 2.2, 'wood'); L.box(1, 2.6, 25, 1, 3, 0, 1.6, 'wood');   // shelves
  L.bulb(1, 3.5, 18, 3, [0.85, 0.95, 1], 9, 1);
  L.dynBox('barAlley', 'barricade', 1, -3.4, 19, 6.2, 0.9, 3.4, 'wood');
  L.dynBox('barStore', 'barricade', 1, 3.4, 19.6, 6.2, 0.9, 3.4, 'wood');
  L.block(1, -5, 12, 2.2, 5, 1.6, 'olive', null, 'dumpster');                     // dumpster in the alley
  L.fire(1, -3, 26); L.table(1, 2, 5.2, 8, 1.3, 10.6, true); L.bench(1, 1, 26.4); L.ext(1, 5, 17, 1); L.oil(1, -5.9, 17); L.oil(1, 5.9, 32.4);
  L.item(1, 5.5, 11, ['pills', 'pipe', 'medkit']); L.item(1, -5.8, 23, ['molotov', 'pills', 'bile']);
  // rescue closet off the street, with a door the team opens
  L.along(1, 3.8, 34, 37.6, 3, 'concrete', [[34.5, 37.1]]); L.across(1, 34, 3, 'concrete', [], 0.5, 3.8, LW); L.across(1, 37.6, 3, 'concrete', [], 0.5, 3.8, LW);
  L.roof(1, 3.8, LW, 34, 37.6, 3);
  L.dynBox('closet1', 'closet', 1, 3.8, 35.8, 0.5, 2.6, 2.6, 'wood');
  { const [x, z] = L.pt(1, 5.2, 35.8), [dx, dz] = L.pt(1, 3.1, 35.8); L.closets.push({ x, z, door: 'closet1', out: { x: dx, z: dz } }); }
  for (let i = 0; i < 3; i++) L.box(1, 0, 41.2 + i * 0.5, 2 * LW, 0.5, 0, 0.35 * (i + 1), 'concrete');   // steps up to the loading dock
  L.box(1, 0, 46, 2 * LW, 8.5, 0, 1.05, 'concrete');
  for (let i = 0; i < 2; i++) L.box(1, -3.2, 50.5 + i * 0.5, 6.6, 0.5, 0, 1.05 - 0.35 * (i + 1), 'concrete');   // steps down (west side only)
  L.block(1, 4, 45.5, 2.4, 6, 2.6, 'blue');                      // shipping crate on the dock
  L.lamp(1, -5.6, 44, 5, [1, 0.6, 0.35], 11);
  L.item(1, -5, 47, ['ammo']);
  // ---- lanes 2-7: the square, a tenement, the parking deck, the police yard, back alleys, a filling station
  middle(L, [['square', 1], ['flats', 1], ['deck', -1], ['avenue', 1], ['market', -1], ['yard', 1], ['houses', 1], ['canyon', -1], ['ward', 1], ['hall', -1], ['checkpoint', 1], ['flats', -1], ['depot', 1]], {
    open: true, style: 'apt',
    guns: 'police', meds: 'ambulance', wall: 'brick', inner: 'concrete', roof: 'concrete', cold: [0.85, 0.95, 1], warm: [1, 0.8, 0.5], gate: 'OPEN THE YARD GATE', lamp: street(),
    big: [[3, 9, 3, 'red', null, 'bus'], [2.8, 5.4, 3, 'concrete', [0.5, 0.18, 0.15], 'truck'], [1.6, 3, 1.5, 'rust', null, 'generator']],
    wreck: (L, l, u, v, along) => L.car(l, u, v, along, ['blue', 'rust', 'olive', 'red'][(l + v) % 4 | 0]), stack: (L, l, u, v, w, d, h) => L.box(l, u, v, w, d, 0, h, 'brick'),
  });
  L.window(8, 50); L.window(12, 50.5);
  // ---- lane 2: courtyard holdout, then the alarm gate (crescendo), then the truck lot
  L.car(LANES - 2, -3.6, 7, true, 'rust'); L.block(LANES - 2, 3.4, 12, 3, 9, 3, 'red', null, 'bus');   // burnt-out bus
  L.box(LANES - 2, -4, 18, 3, 0.8, 0, 1.1, 'concrete');
  L.fire(LANES - 2, 0, 15);
  L.across(LANES - 2, 24, 4.2, 'metal', [[-2, 2]], 0.8);
  L.dynBox('gate', 'gate', LANES - 2, 0, 24, 4, 0.5, 4.2, 'metal');
  { const [x, z] = L.pt(LANES - 2, 4.6, 23.2); L.crescendos.push({ l: LANES - 2, x, y: 1.3, z, gate: 'gate', open: 22, panic: 45, label: 'OPEN THE GATE' }); }
  L.bulb(LANES - 2, 0, 22.5, 4.5, [1, 0.25, 0.15], 10);
  L.item(LANES - 2, -5.8, 21.5, ['pipe', 'molotov', 'medkit']); L.item(LANES - 2, 5.8, 3, ['ammo']);
  L.police(LANES - 2, 1, 28.5, [2, 2]); L.oil(LANES - 2, -5.9, 5); L.oil(LANES - 2, 1.6, 17.3); L.oil(LANES - 2, -5.9, 30);
  L.ambulance(LANES - 2, -1, 36);                                                        // an ambulance and a truck pinch the lot
  L.block(LANES - 2, 4, 40, 5, 2.6, 3, 'concrete', [0.5, 0.18, 0.15], 'truck');
  closet(L, 'closet8', LANES - 2, -1, 40.4, 'concrete', 'wood');
  L.car(LANES - 2, 3.6, 47, true, 'blue'); L.car(LANES - 2, -3.8, 50, false, 'olive');
  L.lamp(LANES - 2, 5.6, 7); L.lamp(LANES - 2, -5.6, 13, 5, [1.25, 0.9, 0.6], 15); L.lamp(LANES - 2, 5.6, 32); L.lamp(LANES - 2, -5.6, 46, 5, [1, 0.6, 0.35], 11);
  L.item(LANES - 2, 5.6, 51, ['pills', 'bile', 'pipe']);
  // ---- lane 3: the overpass (a long 3.4 m corridor), the lot, the end safe room
  L.box(LANES - 1, -4.2, 18, 4.6, 14, 0, 3.6, 'concrete'); L.box(LANES - 1, 4.2, 18, 4.6, 14, 0, 3.6, 'concrete');   // overpass walls
  L.roof(LANES - 1, -1.9, 1.9, 13, 23, 3.6);
  L.bulb(LANES - 1, 0, 18, 3.2, [1, 0.3, 0.2], 7, 1);
  L.car(LANES - 1, 2.5, 30, false, 'red'); L.car(LANES - 1, -3.6, 37, true, 'rust');
  L.fire(LANES - 1, 3.5, 40); L.oil(LANES - 1, -5.9, 28); L.oil(LANES - 1, 5.9, 38.6); L.oil(LANES - 1, 5.9, 44.5);
  L.item(LANES - 1, -5.8, 31, ['medkit', 'pills']); L.item(LANES - 1, 5.8, 35, ['pipe', 'molotov']);
  L.across(LANES - 1, 47.5, 3.2, 'concrete', [[-1.7, 1.7]]);
  L.safeDoor('doorE', LANES - 1, 47.5, 'end');
  L.roof(LANES - 1, -LW, LW, 47.5, 56, 3.2);
  L.bulb(LANES - 1, 0, 52, 2.8, [0.95, 1, 0.9], 9);
  for (const u of [-5, -3.4, 3.4, 5]) L.item(LANES - 1, u, 54.5, ['medkit']);
  L.item(LANES - 1, 0, 54.8, ['ammo']);
  L.weapon(LANES - 1, -5, 50.2, 1, 'smg'); L.weapon(LANES - 1, 5, 50.2, 2);
  // ---- windows, balconies and rooftops for the infected
  L.window(0, 22); L.window(1, 39.5); L.window(LANES - 2, 20);
  L.perch(0, 0.5, 45.2, 3.75, [[0.5, 46.9]]); L.perch(0, -3.5, 38.8, 3.75, [[0.5, 37.1]]);                       // diner roof
  L.perch(1, 3.4, 9, 3.75, [[3.4, 7.1]]); L.perch(1, 1.1, 15, 3.75, [[-1, 15]]); L.perch(1, 1.1, 24.5, 3.75, [[-1, 24.5]]); L.perch(1, 3.4, 29, 3.75, [[3.4, 31]]);   // hardware store roof
  L.perch(LANES - 1, -2.9, 24.2, 3.6, [[-2.9, 26]]); L.perch(LANES - 1, 2.9, 12, 3.6, [[2.9, 10]]);                              // overpass
  L.perch(LANES - 1, 3.5, 48.4, 3.55, [[3.5, 46.4]]); L.perch(LANES - 2, -3.6, 36, 2.8, [[-3.6, 38.4]]);                           // safe-room roof, truck
  return finish(L, {
    id: 'blackout', chapter: 1, next: 'underpass', open: true, streets: [{ mat: 'brick', h: [9.7, 12.8, 12.8], style: 'apt' }, { mat: 'concrete', h: [12.8, 15.9], style: 'office' }, { mat: 'stone', h: [9.7, 12.8], style: 'apt' }], name: 'Blackout',
    desc: 'Chapter 1 · City streets after the power failed: a diner, two apartment houses, a clinic that ran out of beds and the evacuation point that turned people away.',
    theme: { city: true, sky: [0.035, 0.04, 0.055], fog: [0.046, 0.033, 0.030], fogNear: 6, fogFar: 46, sun: [0.35, 0.8, 0.45], light: 0.6 },
    spawns: [[0, -3, 3.6], [0, 3, 3.6], [0, -1.2, 5.4], [0, 1.2, 5.4]],
    start: L.lrect(0, -LW, LW, 0, 8.5), end: L.lrect(LANES - 1, -LW, LW, 47.8, 56),
     routes: [['barAlley', 'barStore']],
  });
}

// =============================================================== CHAPTER 2: UNDERPASS (subway maintenance tunnels, indoors)
function underpass() {
  const L = new Lanes('rot');
  L.frame('floor', 'concrete', 6.5, 3.6);
  // ---- lane 0: maintenance office (safe room), station platform with pillars, turnstiles
  L.across(0, 8.5, 3.2, 'concrete', [[-1.7, 1.7]]);
  L.safeDoor('doorS', 0, 8.5, 'start');
  L.roof(0, -LW, LW, 0, 8.5, 3.2, 'metal');
  L.bulb(0, 0, 4, 2.8, [0.95, 1, 0.9], 9);
  L.box(0, -4.5, 2.5, 3, 1, 0, 0.9, 'metal'); L.weapon(0, -5.2, 2.5, 1, 'mp5'); L.weapon(0, -3.8, 2.5, 1, 'shotgun');
  L.box(0, 4.1, 2.4, 3, 1, 0, 0.9, 'metal'); L.weapon(0, 4.8, 2.4, 1, 'smg'); L.weapon(0, 3.4, 2.4, 1, 'mossberg');
  for (const u of [-5, -3.4, 3.4, 5]) L.item(0, u, 6.6, ['medkit']);
  L.item(0, 0, 1.4, ['ammo']);
  for (const v of [14, 22, 30, 38]) { L.box(0, -2.5, v, 0.9, 0.9, 0, 6.5, 'stone'); L.box(0, 2.5, v, 0.9, 0.9, 0, 6.5, 'stone'); }
  L.across(0, 26, 1.15, 'metal', [[-5.2, -1.9], [1.9, 5.2]], 0.5);   // turnstile line: two gaps
  L.box(0, 0, 26, 2.6, 1.4, 0, 1.15, 'metal');
  L.box(0, -5.8, 18, 1.2, 6, 0, 1.2, 'wood');                          // benches
  L.item(0, 5.8, 17, ['pills', 'pipe', 'molotov']); L.item(0, -5.8, 35, ['medkit', 'pills', 'bile']);
  L.across(0, 44, 3.6, 'concrete', [[-1.7, 1.7]]);                     // ticket hall doorway
  L.box(0, -4.5, 49, 3, 3, 0, 1.1, 'wood'); L.box(0, 4.4, 50, 3, 1.4, 0, 1.1, 'wood'); L.table(0, -1.7, 1.7, 44, 4.2, 45.3); L.ext(0, 5, 41, 1); L.ext(0, -5, 12, -1); L.oil(0, 5.9, 24); L.oil(0, -5.9, 30);
  for (const v of [12, 28, 46]) L.bulb(0, 0, v, 5.5, [1.0, 1.15, 1.2], 16, v === 28 ? 1 : 0);
  // ---- lane 1: the derailed train fills the middle of the tunnel; go down either side (the director blocks one)
  L.block(1, 1, 26, 3.6, 30, 3.3, 'metal', [0.38, 0.4, 0.44], 'train');
  L.dynBox('barWest', 'barricade', 1, -3.65, 22, 5.7, 0.9, 3.3, 'wood');
  L.dynBox('barEast', 'barricade', 1, 4.65, 28, 3.7, 0.9, 3.3, 'wood');
  L.box(1, -5.6, 14, 1.6, 2, 0, 1, 'metal'); L.box(1, 5.7, 36, 1.4, 2.4, 0, 1.2, 'metal');
  L.item(1, -5.8, 32, ['pills', 'pipe', 'medkit']); L.item(1, 5.9, 18, ['molotov', 'pills']);
  for (const v of [10, 26, 42]) L.bulb(1, v === 26 ? -4.5 : 4.5, v, 5.5, [1.35, 0.75, 0.45], 15, v === 26 ? 1 : 0);
  L.along(1, 3.8, 44, 47.6, 3, 'concrete', [[44.5, 47.1]]); L.across(1, 44, 3, 'concrete', [], 0.5, 3.8, LW); L.across(1, 47.6, 3, 'concrete', [], 0.5, 3.8, LW);
  L.roof(1, 3.8, LW, 44, 47.6, 3);
  L.dynBox('closet1', 'closet', 1, 3.8, 45.8, 0.5, 2.6, 2.6, 'metal');
  { const [x, z] = L.pt(1, 5.2, 45.8), [dx, dz] = L.pt(1, 3.1, 45.8); L.closets.push({ x, z, door: 'closet1', out: { x: dx, z: dz } }); }
  L.item(1, -5, 52, ['ammo']); L.oil(1, -5.9, 18); L.oil(1, 5.9, 42); L.ext(1, -5, 36, -1);
  // ---- lanes 2-7: the second platform, cable tunnels, the control offices, the lower gate, the cistern, the switch rooms
  middle(L, [['square', 1], ['canyon', 1], ['market', 1], ['hall', -1], ['checkpoint', -1], ['flats', 1], ['deck', 1], ['ward', -1], ['yard', 1], ['canyon', -1], ['hall', 1], ['square', -1], ['depot', -1]], {
    open: false, style: 'station',
    guns: 'locker', meds: 'triage', wall: 'concrete', inner: 'concrete', roof: 'metal', cold: [0.8, 1, 1.05], warm: [1.2, 0.75, 0.45], gate: 'OPEN THE LOWER GATE', lamp: hung([0.95, 1.1, 1.15]),
    big: [[3.2, 10, 3.3, 'metal', [0.38, 0.4, 0.44], 'train'], [2.6, 3, 2, 'rust', null, 'generator'], [2.4, 3, 2, 'metal', [0.3, 0.33, 0.3], 'generator']],
    wreck: (L, l, u, v, along) => L.block(l, u, v, along ? 2 : 3, along ? 3 : 2, 1.4, 'rust', null, 'dumpster'), stack: (L, l, u, v, w, d, h) => L.box(l, u, v, w, d, 0, h, 'concrete'),
  });
  // ---- lane 2: pump room holdout, the flood shutter (crescendo), weapon cache
  for (const [u, v] of [[-3.5, 8], [3.5, 8], [-3.5, 16], [3.5, 16]]) L.box(LANES - 2, u, v, 1.2, 1.2, 0, 6.5, 'concrete');
  L.block(LANES - 2, 0, 12, 2.6, 2.6, 2.2, 'rust', null, 'generator');                           // pump housing
  L.across(LANES - 2, 23, 6.5, 'concrete', [[-2, 2]], 0.8);
  L.dynBox('gate', 'gate', LANES - 2, 0, 23, 4, 0.5, 4.5, 'metal');
  { const [x, z] = L.pt(LANES - 2, -4.4, 22.2); L.crescendos.push({ l: LANES - 2, x, y: 1.3, z, gate: 'gate', open: 25, panic: 50, label: 'RAISE THE FLOOD SHUTTER' }); }
  L.bulb(LANES - 2, 0, 21.5, 5, [1, 0.25, 0.15], 10);
  L.item(LANES - 2, 5.8, 4, ['pipe', 'molotov', 'medkit']); L.item(LANES - 2, -5.8, 19, ['pills', 'bile']);
  L.locker(LANES - 2, 1, 27.8, [2, 2]); L.table(LANES - 2, -5.2, -1.8, 36, 0.4, 37.2); L.ext(LANES - 2, 5, 11, 1); L.oil(LANES - 2, -1.9, 11); L.oil(LANES - 2, 5.9, 20.5); L.oil(LANES - 2, -5.9, 33.5);
  L.across(LANES - 2, 36, 3.4, 'concrete', [[-5.2, -1.8]]);
  L.across(LANES - 2, 42, 3.4, 'concrete', [[1.8, 5.2]]);
  closet(L, 'closet8', LANES - 2, -1, 44, 'concrete', 'metal');
  L.block(LANES - 2, 3.5, 48, 3, 4, 1.8, 'metal', [0.3, 0.33, 0.3], 'generator');
  for (const v of [8, 32, 50]) L.bulb(LANES - 2, 0, v, 5.5, [1.0, 1.15, 1.2], 16, v === 32 ? 1 : 0);
  L.triage(LANES - 2, -1, 50.4);
  // ---- lane 3: stairwell to the street (a narrow climb), the end safe room
  L.box(LANES - 1, -4.2, 16, 4.6, 12, 0, 6.5, 'concrete'); L.box(LANES - 1, 4.2, 16, 4.6, 12, 0, 6.5, 'concrete');
  for (let i = 0; i < 6; i++) L.box(LANES - 1, 0, 11 + i * 0.6, 3.8, 0.6, 0, 0.3 * (i + 1), 'metal');            // up...
  L.box(LANES - 1, 0, 16.8, 3.8, 5, 0, 1.8, 'metal');                                                              // landing
  for (let i = 0; i < 5; i++) L.box(LANES - 1, 0, 19.6 + i * 0.6, 3.8, 0.6, 0, 1.8 - 0.3 * (i + 1), 'metal');      // ...and down
  L.bulb(LANES - 1, 0, 17, 4.5, [1, 0.3, 0.2], 7, 1);
  L.box(LANES - 1, -4, 32, 2.6, 4, 0, 1.4, 'wood'); L.box(LANES - 1, 3.8, 38, 3.2, 2, 0, 1.4, 'wood'); L.oil(LANES - 1, 5.9, 26); L.oil(LANES - 1, -5.9, 37); L.oil(LANES - 1, 5.9, 43); L.ext(LANES - 1, -5, 41, -1);
  L.item(LANES - 1, -5.8, 28, ['medkit', 'pills']); L.item(LANES - 1, 5.8, 33, ['pipe', 'molotov', 'bile']);
  L.across(LANES - 1, 47.5, 3.2, 'concrete', [[-1.7, 1.7]]);
  L.safeDoor('doorE', LANES - 1, 47.5, 'end');
  L.roof(LANES - 1, -LW, LW, 47.5, 56, 3.2, 'metal');
  L.bulb(LANES - 1, 0, 52, 2.8, [0.95, 1, 0.9], 9);
  for (const u of [-5, -3.4, 3.4, 5]) L.item(LANES - 1, u, 54.5, ['medkit']);
  L.item(LANES - 1, 0, 54.8, ['ammo']); L.weapon(LANES - 1, -5, 50.2, 2); L.weapon(LANES - 1, 5, 50.2, 1, 'smg');
  for (const v of [30, 42]) L.bulb(LANES - 1, 0, v, 5.5, [1.0, 1.15, 1.2], 16);
  // ---- service windows, galleries and high ledges for the infected
  L.window(0, 40, { warm: [0.7, 0.9, 1] }); L.window(1, 40, { warm: [0.7, 0.9, 1] }); L.window(LANES - 2, 30, { warm: [1, 0.5, 0.3] });
  L.perch(1, 1, 12, 3.3, [[1, 9.8]]); L.perch(1, -0.2, 32, 3.3, [[-2.1, 32]]); L.perch(1, 2.2, 22, 3.3, [[4.2, 22]]); L.perch(1, 1, 40, 3.3, [[1, 42.2]]);              // along the top of the train
  L.perch(0, 4, 8, 3.55, [[4, 9.8]]); L.perch(LANES - 1, 3.5, 48.4, 3.55, [[3.5, 46.4]]);
  return finish(L, {
    id: 'underpass', chapter: 2, next: 'harbor', open: false, streets: [{ mat: 'concrete', h: [6.5], style: 'station' }, { mat: 'stone', h: [6.5], style: 'station' }], roofY: 6.5, name: 'Underpass',
    desc: 'Chapter 2 · Under the city: a dead station, a derailed train, the shops and wards of the people who waited down here.',
    theme: { sky: [0.02, 0.025, 0.03], fog: [0.025, 0.03, 0.035], fogNear: 5, fogFar: 40, sun: [0.3, 0.9, 0.3], light: 0.5 },
    spawns: [[0, -3, 3.6], [0, 3, 3.6], [0, -1.2, 5.4], [0, 1.2, 5.4]],
    start: L.lrect(0, -LW, LW, 0, 8.5), end: L.lrect(LANES - 1, -LW, LW, 47.8, 56),
     routes: [['barWest', 'barEast']],
  });
}

// =============================================================== CHAPTER 3: HARBOR (the docks, and the finale)
function harbor() {
  const L = new Lanes('mir');
  L.frame('concrete', 'concrete', 7);
  // ---- lane 0: harbour master's office (safe room), container stacks
  L.across(0, 8.5, 3.2, 'concrete', [[-1.7, 1.7]]);
  L.safeDoor('doorS', 0, 8.5, 'start');
  L.roof(0, -LW, LW, 0, 8.5, 3.2);
  L.bulb(0, 0, 4, 2.8, [0.95, 1, 0.9], 9);
  L.box(0, -4.5, 2.5, 3, 1, 0, 0.9, 'wood'); L.weapon(0, -5.2, 2.5, 2); L.weapon(0, -3.8, 2.5, 1, 'shotgun');
  L.box(0, 4.1, 2.4, 3, 1, 0, 0.9, 'wood'); L.weapon(0, 4.8, 2.4, 1, 'mp5'); L.weapon(0, 3.4, 2.4, 2);
  for (const u of [-5, -3.4, 3.4, 5]) L.item(0, u, 6.6, ['medkit']);
  L.item(0, 0, 1.4, ['ammo']);
  L.block(0, -3.8, 16, 5.4, 2.5, 2.6, 'blue'); L.block(0, 3.8, 22, 5.4, 2.5, 2.6, 'red'); L.block(0, -3.8, 28, 5.4, 2.5, 2.6, 'olive');   // zig-zag containers
  L.block(0, 3.8, 34, 5.4, 2.5, 5.2, 'rust');
  L.fire(0, 3.5, 13); L.lamp(0, 5.6, 27, 6, [1, 0.75, 0.45], 13);
  L.item(0, 5.8, 17, ['pills', 'pipe', 'molotov']); L.item(0, -5.8, 33, ['medkit', 'bile', 'pills']);
  L.across(0, 42, 3.4, 'brick', [[-1.7, 1.7]]); L.across(0, 48, 3.4, 'brick', [[-5.2, -1.8]]); L.roof(0, -LW, LW, 42, 48, 3.4);   // gatehouse
  L.table(0, -1.7, 1.7, 42, 4.2, 43.3); L.oil(0, 5.9, 25); L.oil(0, -5.9, 31); L.oil(0, 5.9, 38); L.ext(0, -5, 45, -1);
  L.bulb(0, 0, 45, 3, [1, 0.85, 0.6], 8, 1);
  // ---- lane 1: container yard, two lanes between the stacks (the director closes one)
  L.block(1, 0, 22, 2.6, 26, 5.2, 'blue');
  L.dynBox('barWest', 'barricade', 1, -3.9, 20, 5.2, 0.9, 3, 'wood');
  L.dynBox('barEast', 'barricade', 1, 3.9, 25, 5.2, 0.9, 3, 'wood');
  L.block(1, -5.5, 12, 2, 3, 1.3, 'rust', null, 'dumpster'); L.block(1, 5.4, 31, 2.2, 3, 1.3, 'rust', null, 'dumpster');
  L.lamp(1, -5.6, 8, 6, [1, 0.75, 0.45], 13); L.lamp(1, 5.6, 40, 6, [1, 0.75, 0.45], 13);
  L.item(1, -5.8, 28, ['pills', 'pipe', 'medkit']); L.item(1, 5.8, 16, ['molotov', 'pills']);
  L.along(1, 3.8, 42, 45.6, 3, 'concrete', [[42.5, 45.1]]); L.across(1, 42, 3, 'concrete', [], 0.5, 3.8, LW); L.across(1, 45.6, 3, 'concrete', [], 0.5, 3.8, LW);
  L.roof(1, 3.8, LW, 42, 45.6, 3);
  L.dynBox('closet1', 'closet', 1, 3.8, 43.8, 0.5, 2.6, 2.6, 'wood');
  { const [x, z] = L.pt(1, 5.2, 43.8), [dx, dz] = L.pt(1, 3.1, 43.8); L.closets.push({ x, z, door: 'closet1', out: { x: dx, z: dz } }); }
  L.item(1, -5, 52, ['ammo']); L.oil(1, -5.9, 16); L.oil(1, 5.9, 34.6); L.oil(1, 0, 37);
  // ---- lanes 2-7: the truck park, cold store, container canyon, customs gate, fuel dock, the ferry terminal
  middle(L, [['square', 1], ['deck', 1], ['canyon', 1], ['houses', -1], ['market', 1], ['yard', -1], ['flats', 1], ['depot', 1], ['ward', -1], ['canyon', -1], ['checkpoint', 1], ['avenue', -1], ['hall', 1]], {
    open: true, style: 'dock', siding: 'wood',
    guns: 'police', meds: 'ambulance', wall: 'metal', inner: 'metal', roof: 'metal', cold: [0.85, 0.95, 1], warm: [1, 0.8, 0.5], gate: 'OPEN THE CUSTOMS GATE', lamp: street([1, 0.75, 0.45], 13), tall: 5.2,
    big: [[5.4, 2.7, 3, 'concrete', [0.55, 0.52, 0.45], 'truck'], [5.4, 2.5, 2.6, 'olive'], [1.6, 3, 1.5, 'rust', null, 'generator']],
    wreck: (L, l, u, v, along) => L.block(l, u, v, along ? 2.5 : 3.6, along ? 5.4 : 2.5, 2.6, ['blue', 'red', 'olive', 'rust'][(l + v) % 4 | 0]), stack: (L, l, u, v, w, d, h) => L.block(l, u, v, w, d, h, ['blue', 'rust', 'red'][v % 3 | 0]),
  });
  // ---- lane 2: fish warehouse (in one door, out another), weapon cache
  L.across(LANES - 2, 10, 4, 'metal', [[-5.2, -1.8]]); L.across(LANES - 2, 30, 4, 'metal', [[1.8, 5.2]]); L.roof(LANES - 2, -LW, LW, 10, 30, 4, 'metal');
  for (const v of [15, 20, 25]) L.box(LANES - 2, v === 20 ? 2.6 : -2.6, v, 7.6, 1.2, 0, 1.6, 'wood');   // racks across the floor
  L.bulb(LANES - 2, 0, 14, 3.6, [0.85, 0.95, 1], 9, 1); L.bulb(LANES - 2, 0, 26, 3.6, [0.85, 0.95, 1], 9);
  L.police(LANES - 2, -1, 33.8, [2, 2]); L.table(LANES - 2, -5.2, -1.8, 10, 0.4, 11.3); L.ext(LANES - 2, 5, 22.5, 1); L.ext(LANES - 2, -5, 12.5, -1); L.oil(LANES - 2, 5.9, 7); L.oil(LANES - 2, 5.9, 38); L.oil(LANES - 2, -5.9, 38);
  L.item(LANES - 2, 5.8, 18, ['pipe', 'molotov', 'medkit']); L.item(LANES - 2, -5.8, 27, ['pills', 'bile']);
  L.block(LANES - 2, 3.6, 42, 5.6, 2.5, 2.6, 'red'); L.block(LANES - 2, -3.6, 48, 5.6, 2.5, 2.6, 'olive');
  closet(L, 'closet8', LANES - 2, 1, 45, 'concrete', 'wood');
  L.fire(LANES - 2, 0, 45);
  L.item(LANES - 2, 5.8, 51, ['medkit', 'pills']);
  // ---- lane 3: the pier, the radio, the boat (finale)
  L.box(LANES - 1, -4.6, 12, 3.8, 3, 0, 1.4, 'concrete'); L.box(LANES - 1, 4.6, 18, 3.8, 3, 0, 1.4, 'concrete');
  L.block(LANES - 1, -3.8, 26, 5.4, 2.5, 2.6, 'blue');
  L.box(LANES - 1, 0, 34, 2, 1.2, 0, 1.1, 'wood'); L.box(LANES - 1, 4.6, 34, 3.6, 1.2, 0, 1.1, 'wood');   // sandbag line for the holdout
  L.box(LANES - 1, -4.6, 39, 3.6, 1.2, 0, 1.1, 'wood');
  { const [x, z] = L.pt(LANES - 1, -5.6, 30); L.box(LANES - 1, -5.6, 30, 1, 1, 0, 1, 'metal'); L.finale = { mob: 0.72, radio: { x, y: 1.3, z }, label: 'CALL THE BOAT', zone: L.lrect(LANES - 1, -LW, LW, 48, 56) }; }
  L.box(LANES - 1, 0, 52, 2 * LW, 8, -0.2, 0.25, 'wood');                     // jetty boards
  L.block(LANES - 1, 0, 55, 6, 1.6, 1.0, 'metal', [0.85, 0.85, 0.82], 'boat');       // the boat's bow at the end of the jetty
  for (const v of [31.6, 44]) L.lamp(LANES - 1, 5.6, v, 6, [1, 0.75, 0.45], 14);
  L.fire(LANES - 1, 3, 24);
  L.item(LANES - 1, 5.8, 40, ['pipe', 'molotov', 'medkit']); L.item(LANES - 1, -5.8, 44, ['pills', 'pipe', 'bile']); L.item(LANES - 1, 0, 31, ['ammo']); L.item(LANES - 1, 2, 43, ['medkit']);
  L.weapon(LANES - 1, -1.5, 31, 2);
  L.ambulance(LANES - 1, 1, 28.6, false, true); L.item(LANES - 1, 1.4, 30.6, ['medkit']); L.oil(LANES - 1, 5.9, 22.6); L.oil(LANES - 1, -5.9, 41.5); L.oil(LANES - 1, 5.9, 37.3); L.oil(LANES - 1, 1.9, 47); L.item(LANES - 1, 4.2, 31.6, ['molotov']); L.item(LANES - 1, 3, 31.4, ['pipe']); L.item(LANES - 1, -3.6, 31, ['molotov', 'pipe']);      // what the harbour crew left by the radio: patch up before calling
  // ---- windows, container tops and roofs for the infected
  L.window(0, 20); L.window(1, 15); L.window(LANES - 2, 36);
  L.perch(0, -3.8, 28, 2.6, [[-3.8, 30.2], [-3.8, 25.8]]); L.perch(0, 3.8, 34, 5.2, [[3.8, 31.8]]); L.perch(0, 2.5, 43, 3.75, [[2.5, 41]]); L.perch(0, -3, 47.2, 3.75, [[0.5, 49.2]]);   // containers, gatehouse
  L.perch(1, 0, 12, 5.2, [[-2.2, 12]]); L.perch(1, 0, 32, 5.2, [[2.2, 32]]);                                      // the long stack
  L.perch(LANES - 2, 0, 28.8, 4.35, [[0, 31]]); L.perch(LANES - 2, 0, 11.2, 4.35, [[0, 9]]);                                      // warehouse roof
  L.perch(LANES - 1, -3.8, 26, 2.6, [[-3.8, 28.2], [-3.8, 23.8]]);
  return finish(L, {
    id: 'harbor', chapter: 3, open: true, streets: [{ mat: 'metal', h: [8, 9.5], style: 'dock' }, { mat: 'brick', h: [9.7, 9.7], style: 'apt' }, { mat: 'concrete', h: [8, 9.5], style: 'dock' }], name: 'Harbor',
    desc: 'Chapter 3 · Finale. Fight through the container yard and dock workers\' row to the pier, radio the boat and hold out until it arrives.',
    theme: { sky: [0.05, 0.06, 0.075], fog: [0.05, 0.06, 0.07], fogNear: 7, fogFar: 50, sun: [-0.3, 0.8, 0.5], light: 0.5 },
    spawns: [[0, -3, 3.6], [0, 3, 3.6], [0, -1.2, 5.4], [0, 1.2, 5.4]],
    start: L.lrect(0, -LW, LW, 0, 8.5), end: null,
    finale: L.finale, routes: [['barWest', 'barEast']],
  });
}

export const CAMPAIGN = { blackout, underpass, harbor };
export const CAMPAIGN_IDS = Object.keys(CAMPAIGN);
