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
  constructor(tf) { this.mb = new MB(); this.tf = TF[tf]; this.swap = tf === 'rot'; this.lights = []; this.dyn = []; this.items = []; this.weapons = []; this.closets = []; this.perches = []; this.clips = []; this.safe = []; this.crescendos = []; this.routes = []; this.props = []; this.beacons = []; this.exts = []; this.tales = []; this.nOil = 0; this.nTable = 0; }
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
  car(l, u, v, along = true, paint = 'rust', y = 0) {
    const alongZ = along !== this.swap;
    const [x, z] = this.pt(l, u, v), w = alongZ ? 1.9 : 4.2, d = alongZ ? 4.2 : 1.9;
    this.raw([x - w / 2, x + w / 2, z - d / 2, z + d / 2], y + 0.15, y + 1.05, paint, { vis: false });
    this.raw([x - (alongZ ? 0.85 : 1.1), x + (alongZ ? 0.85 : 1.1), z - (alongZ ? 1.1 : 0.85), z + (alongZ ? 1.1 : 0.85)], y + 1.05, y + 1.65, 'dark', { vis: false });
    this.mb.deco({ k: 'car', x, z, y, alongZ, paint });
  }
  /** big vehicle / container: a plain solid with a rounded skin */
  block(l, u, v, wu, dv, h, mat, tint, model = 'container', face = 0) {
    const r = this.lrect(l, u - wu / 2, u + wu / 2, v - dv / 2, v + dv / 2);
    this.raw(r, 0, h, mat, { vis: false });
    this.mb.deco({ k: 'rbox', x0: r[0], x1: r[1], y0: 0, y1: h, z0: r[2], z1: r[3], mat: tint ? 'plain' : mat, tint, r: 0.12, uv: 0.5, model, size: SET_PIECES[model], face });
  }
  deco(l, u, v, d) { const [x, z] = this.pt(l, u, v); this.mb.deco({ ...d, x, z }); }
  /** A street lamp. Its head reaches out over the street, 0.9 m from the pole, and that is where the light comes from. */
  lamp(l, u, v, h = 5, c = [1, 0.78, 0.45], r = 12, y = 0) { const [x, z] = this.pt(l, u, v), [a, b] = this.pt(l, u - (u < 0 ? -1 : 1), v), dx = Math.round(a - x), dz = Math.round(b - z); this.mb.deco({ k: 'lamp', h, y, x, z, dx, dz }); this.lights.push({ kind: 'bulb', on: 'post', x: x + dx * 0.9, y: y + h * 0.985 - 0.08, z: z + dz * 0.9, r, c }); }
  fire(l, u, v, y = 0) { const [x, z] = this.pt(l, u, v); this.raw([x - 0.34, x + 0.34, z - 0.34, z + 0.34], y, y + 0.95, 'crate', { vis: false }); this.mb.deco({ k: 'barrel', x, z, y, mat: 'rust' }); this.lights.push({ kind: 'fire', x, y: y + 1.4, z, r: 9, c: [1.3, 0.6, 0.2] }); }
  bulb(l, u, v, y, c = [0.9, 0.95, 1], r = 10, flick = 0, on) { const [x, z] = this.pt(l, u, v); this.lights.push({ kind: 'bulb', on, x, y, z, r, c, flick }); }                 // on: 'inside' = the lamp is part of a model. Otherwise client/lights.js hangs it from the nearest ceiling or wall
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
      const u = s * 5.05; this.scene('ambulance', l, u, v, 0, 1); this.box(l, u, v, 2.4, 5.9, 0, 2.8, 'plain', { vis: false }); this.bulb(l, u, v - 3.2, 2.3, [0.85, 0.95, 0.9], 7, 1, 'inside');
      this.scene('stretcher', l, s * 2.9, v - 3.9, 1, 0.4, 0.3); this.item(l, u - 0.5, v - 3.5, ['medkit', 'pills'], true); this.item(l, u + 0.6, v - 3.6, ['pills', 'medkit'], true); return;
    }
    this.scene('ambulance', l, s * 3.52, v, s, 0); this.box(l, s * 3.52, v, 5.9, 2.4, 0, 2.8, 'plain', { vis: false }); this.bulb(l, s * 0.3, v, 2.3, [0.85, 0.95, 0.9], 7, 1, 'inside');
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
  tale(l, u, v, du, dv, kind = 'note', y = 0, say) { const a = this.pt(l, u, v), b = this.pt(l, u + du, v + dv); this.tales.push({ x: a[0], z: a[1], dx: b[0] - a[0], dz: b[1] - a[1], y, kind, say, at: l * 100 + v }); }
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
  /** The gunsmith's bench: stands at (u, v) with its back to a wall and its front towards (du, dv). */
  gunbench(l, u, v, du, dv) {
    const [x, z] = this.pt(l, u, v), [a, b] = this.pt(l, u + du, v + dv), fx = a - x, fz = b - z, along = du !== 0; this.mb.deco({ k: 'scene', model: 'gunbench', x, z, y: 0, yaw: Math.atan2(fx, fz) });
    this.box(l, u, v, along ? 0.74 : 2.14, along ? 2.14 : 0.74, 0, 0.94, 'wood', { vis: false }); this.box(l, u - du * 0.33, v - dv * 0.33, along ? 0.08 : 2.14, along ? 2.14 : 0.08, 0.94, 2, 'wood', { vis: false }); (this.benches ||= []).push({ x, z, y: 0, fx, fz }); this.lights.push({ kind: 'desk', x: x + fz * 0.45 + fx * 0.25, y: 1.5, z: z - fx * 0.45 + fz * 0.25, r: 4.2, c: [1.15, 0.9, 0.6], flick: 0 });      // its lamp is part of the model
  }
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
  /** Safe-room door: a pair of steel leaves in a 3.4 m opening, with a lintel above. zone 'start' | 'end': which safe room is behind it. */
  safeDoor(id, l, v, zone, wallH = 3.2) { this.box(l, 0, v, 3.4, 0.6, 2.5, wallH, 'concrete'); this.dynBox(id, 'safedoor', l, 0, v, 3.4, 0.24, 2.5, 'metal'); const [x, z] = this.pt(l, 0, v); this.safe.push({ id, zone, x, z }); }

  // ---- high ground: only the infected can get up here. A perch is a standing spot; `at` lists the places on the ground (u, v) where they climb up or drop down.
  perch(l, u, v, y, at, extra) { const [x, z] = this.pt(l, u, v); this.perches.push({ x, y, z, at: at.map(([a, b, c]) => { const q = this.pt(c ?? l, a, b); return { x: q[0], z: q[1] }; }), ...extra }); }
}

// ---------------------------------------------------------------- the stretch in the middle: six kinds of place, dressed by each chapter. f = 1 or -1 mirrors one across its lane.
/** Rescue closet at the side of a lane, 3.6 m long from v: a survivor who has died waits here for the team to open the door. */
export function closet(L, id, l, f, v, wall, door) {
  const a = Math.min(3.8 * f, LW * f), b = Math.max(3.8 * f, LW * f);
  L.along(l, 3.8 * f, v, v + 3.6, 3, wall, [[v + 0.5, v + 3.1]]); L.across(l, v, 3, wall, [], 0.5, a, b); L.across(l, v + 3.6, 3, wall, [], 0.5, a, b); L.roof(l, a, b, v, v + 3.6, 3);
  L.dynBox(id, 'closet', l, 3.8 * f, v + 1.8, 0.5, 2.6, 2.6, door);
  const [x, z] = L.pt(l, 5.2 * f, v + 1.8), [dx, dz] = L.pt(l, 3.1 * f, v + 1.8); L.closets.push({ x, z, door: id, out: { x: dx, z: dz } });
}
export const PLACES = {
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
    o.wreck(L, l, 3.6 * f, 41, true); closet(L, 'closet' + l, l, -f, 42, o.wall, 'metal'); o.lamp(L, l, 5.8 * f, 46); L.item(l, 5.6 * f, 49, ['pills', 'molotov']);
    L.perch(l, -4.5, 34, 4.4, [[-4.5, 31.8], [-4.5, 36.2]]); L.perch(l, 4.5, 34, 4.4, [[3.2, 31.8], [4.5, 36.2]]);
  },
  /** Tall blocks close in from alternate sides: a crooked passage about four metres wide. */
  canyon(L, l, f, o) {
    const h = o.tall || 4.4; for (const [u, v, d] of [[-4.3 * f, 14, 15], [4.3 * f, 25, 13], [-4.3 * f, 39, 10]]) o.stack(L, l, u, v, 4.4, d, h);
    L.box(l, 0.9 * f, 9.5, 2.2, 1, 0, 1.2, 'wood'); L.oil(l, 5.9 * f, 11.2); L.oil(l, -5.9 * f, 24.4); L.oil(l, 5.9 * f, 34); L.box(l, -0.8 * f, 30, 2, 1, 0, 1.2, 'wood');
    L.fire(l, -5.2 * f, 27); o.lamp(L, l, 5.8 * f, 12); o.lamp(L, l, 5.8 * f, 36); L.bulb(l, 0, 22, 3.6, [1, 0.35, 0.2], 7, 1);
    L.item(l, 5.7 * f, 16, ['pills', 'pipe', 'molotov']); L.item(l, -5.7 * f, 31, ['medkit', 'pills', 'bile']); L.item(l, -3 * f, 47, ['ammo']);
    closet(L, 'closet' + l, l, f, 44, o.wall, 'metal');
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
Object.assign(PLACES, MORE);

/** Each kind of supply lies by something that explains it. A spot that could hold several kinds gets one of them: whichever is owed most, so the mix over a chapter stays what the lists say. */
const HOSTS = { med: ['medbag', 0.3], ammo: null, molotov: ['jerry', 0.42], pipe: ['tools', 0.42], bile: ['biocase', 0.38] };
const groupOf = (k) => k === 'medkit' || k === 'pills' ? 'med' : k;
export function furnish(L, boxes, fy, o) {
  const solid = boxes.filter(b => !b.roof && !b.clip), owed = { med: 0, molotov: 0, pipe: 0, bile: 0 }, ray = (x, z, dx, dz, max, y = 0) => raycast(solid, [x, y + 1.45, z], [dx, 0, dz], max), ground = (x, z, y) => y > 0.5 ? floorAt(solid, x, z, y + 0.4) : fy(x, z);
  for (const it of L.items) {
    const g = [...new Set(it.kinds.map(groupOf))]; if (g.length > 1) { for (const k of it.kinds) owed[groupOf(k)] += 1 / it.kinds.length; const w = g.sort((a, b) => owed[b] - owed[a])[0]; owed[w]--; it.kinds = it.kinds.filter(k => groupOf(k) === w); }
    const y = it.y ?? fy(it.x, it.z, it.h0); if (it.set || !it.y && y > (it.h0 || 0) + 0.5) continue; const zone = [o.start, o.end, ...(o.ends || [])].some(z => z && it.x > z[0] && it.x < z[1] && it.z > z[2] && it.z < z[3]), kind = groupOf(it.kinds[0]); if (zone && kind === 'med') continue;      // the kits laid out in a safe room speak for themselves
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
  let n = 0; for (const e of L.exts) { const h = raycast(solid, [e.x, (e.y || 0) + 1.2, e.z], [e.dx, 0, e.dz], 7); if (!h) throw new Error('no wall for an extinguisher'); L.props.push({ id: 'e' + n++, kind: 'ext', x: e.x + e.dx * h.t, y: 1.15, z: e.z + e.dz * h.t, yaw: Math.atan2(-e.dx, -e.dz) }); L.props[L.props.length - 1].y = (e.y || 0) + 1.15; }
}

/** What no lamp reaches is this much of what a chapter's theme says. 0.67 measures as 30% darker on screen; the lamps themselves are set in client/lights.js. */
const DARK = 0.67; export const darker = (t) => ({ ...t, light: t.light * DARK, sky: t.sky.map(v => v * DARK), fog: t.fog.map(v => v * DARK) });
/** Find the wall for everything written, in the order the team comes to it, and hand out the chapter's words. */
export function write(L, boxes, id) {
  const S = STORY[id], solid = boxes.filter(b => !b.dyn && !b.clip && b.vis !== false && !b.roof), notes = [], n = { note: 0, paint: 0, flyer: 0 }, T = [...L.tales].sort((a, b) => a.at - b.at); if (!S) return notes;
  const spots = T.map(t => { const y = t.y + 1.5, h = raycast(solid, [t.x, y, t.z], [t.dx, 0, t.dz], 9); if (!h || Math.abs(h.n[1]) > 0.1) return null; const R = [h.n[2], -h.n[0]], half = t.kind === 'note' ? 0.35 : t.kind === 'paint' ? 1.3 : 0.75, x = t.x + t.dx * h.t, z = t.z + t.dz * h.t;
    for (const sh of [0, 0.7, -0.7, 1.5, -1.5, 2.3, -2.3]) if ([-1, -0.5, 0, 0.5, 1].every(k => [-0.42, 0.42].every(e => { const a = raycast(solid, [x + h.n[0] * 0.5 + R[0] * (sh + k * half), y + e, z + h.n[2] * 0.5 + R[1] * (sh + k * half)], [-h.n[0], 0, -h.n[2]], 0.62); return a && Math.abs(a.t - 0.5) < 0.02; }))) return { kind: t.kind, say: t.say, lane: Math.floor(t.at / 100), x: x + R[0] * sh, y, z: z + R[1] * sh, nx: h.n[0], nz: h.n[2], rx: R[0], rz: R[1] }; return null; }).filter(Boolean);
  const many = spots.filter(q => q.kind === 'note').length, used = new Set(); let k = 0;
  for (const q of spots) {
    if (q.kind === 'note' && L.tags) { const i = S.notes.findIndex(([, tag], j) => tag.split(' ').includes(L.tags[q.lane]) && !used.has(j)); if (i >= 0) { used.add(i); notes.push({ ...q, i, text: S.notes[i][0] }); continue; } q.kind = 'flyer'; }                                    // written for one place
    if (q.kind === 'note') { const i = many >= S.notes.length ? Math.floor(k * S.notes.length / many) : k; if (many > S.notes.length && k && Math.floor((k - 1) * S.notes.length / many) === i) { q.kind = 'flyer'; } k++; if (q.kind === 'note') { if (S.notes[i]) notes.push({ ...q, i, text: S.notes[i][0] }); continue; } }
    if (q.kind === 'paint') { const i = q.say ?? n.paint++ % (S.loose || S.paint.length); notes.push({ ...q, i, text: S.paint[i] }); continue; }
    for (let j = 0; j < 3; j++) { const i = n.flyer++ % S.flyers.length, u = (j - 1) * 0.52; notes.push({ kind: 'flyer', i, x: q.x + q.rx * u, z: q.z + q.rz * u, y: q.y + ((i * 7) % 5 - 2) * 0.06, nx: q.nx, nz: q.nz, rx: q.rx, rz: q.rz, text: S.flyers[i].join('. ') }); }
  }
  return notes;
}
