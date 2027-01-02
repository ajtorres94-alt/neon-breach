// Builds the static, textured, ambient-occluded mesh of a map: subdivided box faces with world-space UVs and
// baked vertex AO, rounded boxes for soft materials, and the visual-only decor (trees, cars, barrels, pipes...).
// Pure JS (no GL), so it can be timed and tested in node. Output: { matName: number[] } in geom.js vertex format.

import { LIVE as TUNED } from '../shared/tuning.js';
import { TEX_SCALE } from './textures.js';
import * as G from './geom.js';
import { scatterClutter } from './clutter.js';
import { sculpt, buildTree } from './organic.js';

const CELL = 1.6;                                   // max face-grid cell (metres): AO and texture detail resolution
const AO_R = 1.9, AO_STRENGTH = 0.62;
const ROUNDED = { hedge: 0.22, sand: 0.1, rock: 0.3, leaf: 0.25, crate: 0.022, hay: 0.1,
  // only a hair of edge bevel on architecture and props, enough to catch a highlight but still read as hard-edged
  wall: 0.02, concrete: 0.025, metal: 0.018, stone: 0.025, marble: 0.02, brick: 0.02, wood: 0.018, rust: 0.025, olive: 0.025, blue: 0.025, red: 0.025, dark: 0.018, accent: 0.015, dirt: 0.06 };

// ---------------------------------------------------------------- shared unit meshes
let UNIT = null;
function unit() {
  if (!UNIT) UNIT = { sphere: G.genSphere(16, 10), cyl: G.genCylinder(18), cone: G.genCone(16), cube: G.genCube(), tcache: new Map() };
  return UNIT;
}
const cached = (key, make) => { const c = unit().tcache; if (!c.has(key)) c.set(key, make()); return c.get(key); };
const rbox = (hx, hy, hz, r, cell = 1e9) => cached(`rb${hx.toFixed(3)},${hy.toFixed(3)},${hz.toFixed(3)},${r.toFixed(3)},${cell}`, () => G.genRBox(hx, hy, hz, r, cell));
const frustum = (rt, rb, seg = 14) => cached(`fr${rt.toFixed(3)},${rb.toFixed(3)},${seg}`, () => G.genFrustum(rt, rb, seg, true));

const isSandWall = (b) => b.mat === 'sand' && !b.roof && b.y1 - b.y0 > 0.5 && Math.min(b.x1 - b.x0, b.z1 - b.z0) > 0.5 && (b.x1 - b.x0) * (b.z1 - b.z0) <= 40;
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Growable Float32Array with Array-style push(): building 1M+ vertices as plain number arrays cost ~8 bytes per float and a lot of GC. */
class FBuf {
  constructor() { this.a = new Float32Array(1 << 15); this.length = 0; }
  push() {
    const n = arguments.length; if (this.length + n > this.a.length) { const b = new Float32Array(Math.max(this.a.length * 2, this.length + n)); b.set(this.a); this.a = b; }
    for (let i = 0; i < n; i++) this.a[this.length + i] = arguments[i];
    this.length += n; return this.length;
  }
  done() { return this.a.slice(0, this.length); }
}

// ---- the Blender car (art/car.py -> models/car.bin). setCar() is called once it has downloaded; maps built before that use the simple one below.
let CARS = null;                                                                                          // a sedan, a hatchback, an estate on tall wheels
const which = (d) => CARS[Math.floor(hash(d.x * 1.7 + 3, d.z * 2.3) * CARS.length) % CARS.length];
/** What a parked car was painted at the factory, long ago. The map says roughly which colour; half of them are the greys and blacks real streets are full of. */
const FACTORY = { rust: [0.135, 0.030, 0.026], olive: [0.062, 0.078, 0.058], blue: [0.028, 0.050, 0.110], red: [0.205, 0.016, 0.016], white: [0.44, 0.44, 0.42], yellow: [0.27, 0.235, 0.165], gray: [0.115, 0.122, 0.130] }, GREYS = [[0.30, 0.31, 0.32], [0.018, 0.019, 0.022], [0.115, 0.122, 0.130], [0.44, 0.44, 0.42]];
/** How often each of the ten ways of boarding something up was used on the map built last. */
/** The canopies over the shops: 30 degrees down, this deep along the slope; at: where they ended up, off: how many had no room (test/windows.js). */
export const AWNING = { angle: Math.PI / 6, deep: 1.15, at: [], off: 0, moved: 0 };
export const NAILED = { n: 0, k: new Array(10).fill(0), at: [] };      // at: [way, x, y, z, nx, nz] of each
export function setCar(bufs) {
  CARS = [].concat(bufs).map(readCar); unit().tcache.forEach((v, k, m) => { if (k.startsWith('car')) m.delete(k); });
}
function readCar(buf) {
  const n = buf.byteLength / 20, d = new DataView(buf), cls = [[], [], [], []];
  for (let i = 0, o = 0; i < n; i++, o += 20) cls[d.getUint8(o + 15)].push([d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true), d.getInt8(o + 12) / 127, d.getInt8(o + 13) / 127, d.getInt8(o + 14) / 127, d.getUint8(o + 16) / 255, d.getUint8(o + 17) / 255, d.getUint8(o + 18) / 255, d.getUint8(o + 19) / 255]);
  return cls;
}
/** A random point on a parked car's paint or glass, with the surface's normal: 'side' (doors, wings, windows) or 'top' (bonnet, boot, roof). Null until the model is here. */
export function carSpot(d, r, where) {
  if (!CARS) return null; const CAR = which(d), yaw = (d.alongZ === false ? Math.PI / 2 : 0) + (hash(d.x, d.z) < 0.5 ? Math.PI : 0), c = Math.cos(yaw), s = Math.sin(yaw);
  for (let g = 0; g < 160; g++) {
    const V = CAR[r() < 0.8 ? 0 : 2]; if (!V.length) continue; const i = Math.floor(r() * V.length / 3) * 3, [A, B, C] = [V[i], V[i + 1], V[i + 2]], u = r(), v = r() * (1 - u), e1 = [0, 1, 2].map(k => B[k] - A[k]), e2 = [0, 1, 2].map(k => C[k] - A[k]);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n); if (l < 0.0016) continue; const m = n.map(q => q / l), p = [0, 1, 2].map(k => A[k] + e1[k] * u + e2[k] * v); if (m[0] * A[3] + m[1] * A[4] + m[2] * A[5] < 0) for (let k = 0; k < 3; k++) m[k] = -m[k];
    if (where === 'side' ? Math.abs(m[0]) < 0.72 || p[1] < 0.5 || p[1] > 1.3 : m[1] < 0.88 || p[1] < 0.7) continue;
    return { p: [d.x + p[0] * c + p[2] * s, p[1], d.z - p[0] * s + p[2] * c], n: [m[0] * c + m[2] * s, m[1], -m[0] * s + m[2] * c] };
  }
  return null;
}
/** One material of the car as a plain mesh; paint shows wherever the bake left it (alpha), rust and dirt elsewhere. */
const carMesh = (CAR, c, paint) => cached('car' + CARS.indexOf(CAR) + c + (c ? '' : paint), () => { const out = new Float32Array(CAR[c].length * G.STRIDE); CAR[c].forEach((v, i) => { const k = i * G.STRIDE; for (let j = 0; j < 6; j++) out[k + j] = v[j]; for (let j = 0; j < 3; j++) out[k + 6 + j] = c ? v[6 + j] : v[6 + j] * (1 - v[9] + v[9] * paint[j]); }); return out; });

// ---- Blender street props (art/props.py -> models/props.bin + props.json). Class 0 is tinted per prop, 1 keeps its colour, 3 glows.
let PROPS = null;
export function setProps(buf, index) {
  const d = new DataView(buf); PROPS ||= {};
  for (const [name, [first, count]] of Object.entries(index)) {
    const cls = [[], [], [], [], []];
    for (let i = 0, o = first * 20; i < count; i++, o += 20) cls[d.getUint8(o + 15)].push(d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true), d.getInt8(o + 12) / 127, d.getInt8(o + 13) / 127, d.getInt8(o + 14) / 127, d.getUint8(o + 16) / 255, d.getUint8(o + 17) / 255, d.getUint8(o + 18) / 255, d.getUint8(o + 19) / 255);
    PROPS[name] = cls;
  }
  unit().tcache.forEach((v, k, m) => { if (k.startsWith('prop')) m.delete(k); });
}
/** Steel drums have stood outside for years: the paint has gone dark and chalky, with only a little sheen left. [how much light it keeps, how much colour, sheen when drawn live] */
const DRUM = { get barrel() { return [TUNED.drumLight * 1.05, TUNED.drumColour * 0.9]; }, get oil() { return [TUNED.drumLight, TUNED.drumColour, TUNED.drumShine]; }, medbag: [0.36, 0.62, 0.2] }, tag = (name) => DRUM[name] ? '~' + TUNED.drumLight + ',' + TUNED.drumColour : '';      // shared/tuning.js
const worn = (name, c) => { const D = DRUM[name]; if (!D) return c; const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; return c.map(v => (l + (v - l) * D[1]) * D[0]); };
const SHINY = new Set(['barrel', 'lamp', 'trashbag', 'toolbox', 'bucket']);
const propMesh = (name, c, tint) => cached('prop' + name + tag(name) + c + (c ? '' : tint.map(v => v.toFixed(2))), () => { const v = PROPS[name][c], n = v.length / 10, out = new Float32Array(n * G.STRIDE); for (let i = 0; i < n; i++) { const a = i * 10, k = i * G.STRIDE; for (let j = 0; j < 6; j++) out[k + j] = v[a + j]; for (let j = 0; j < 3; j++) out[k + 6 + j] = c ? v[a + 6 + j] : v[a + 6 + j] * (1 - v[a + 9] + v[a + 9] * tint[j]); if (DRUM[name] && c !== 3) worn(name, [out[k + 6], out[k + 7], out[k + 8]]).forEach((q, j) => { out[k + 6 + j] = q; }); } return out; });

/** Draw one of the props as a moving object. mats: [renderer texture, shine] per class. */
const LIVE = [['plain', 0.6], ['plain', 0.25], ['plain', 0.8], ['plain', 0]];
export function drawProp(R, name, pos, yaw, pitch = 0, shine = 0) {
  if (!PROPS || !PROPS[name]) return false; const M = Float32Array.from(R.rotate(yaw, pitch, 0));
  LIVE.forEach(([tex, spec], c) => { if (!PROPS[name][c].length) return; const m = R.loftMesh('live:' + name + tag(name) + c, () => propMesh(name, c, [1, 1, 1])); if (m && m.count) { R.texture(tex, 1); R.drawBaked(m, pos[0], pos[1], pos[2], M, shine ? 0.08 : c !== 3 && DRUM[name] ? DRUM[name][2] : spec, c === 3 ? 1 : 0); } });
  R.texture('plain'); return true;
}

/** One car on its own, where it is now: same mesh, paint and weathering as the baked ones. */
/** Which way the nose of a parked car points (front is +z at 0). */
export const carYaw = (d, turn = 0) => (d.alongZ === false ? Math.PI / 2 : 0) + (hash(d.x, d.z) < 0.5 ? Math.PI : 0) + turn;
export function drawLooseCar(R, d, pos, turn, tip = 0) {
  if (!CARS) return false; const h2 = hash(d.z * 3.1, d.x * 1.9), fac = h2 < 0.5 ? GREYS[Math.floor(h2 * 8) % 4] : FACTORY[d.paint || d.mat] || FACTORY.gray, yaw = carYaw(d, turn), M = Float32Array.from(R.rotate(yaw, 0, tip)), C = which(d);
  R.texture('plain'); [['carpaint', 1], ['plain', 0], ['carglass', 2]].forEach(([mat, k], c) => { const m = R.loftMesh('loose' + CARS.indexOf(C) + c + (c ? '' : fac), () => carMesh(C, c, fac)); if (m && m.count) R.drawStreet(m, pos, M, mat, k); }); return true;
}

export function buildMapMesh(map, probe = null) {
  NAILED.n = (map.id || '').length; NAILED.k.fill(0); NAILED.at.length = 0; AWNING.at.length = AWNING.off = AWNING.moved = 0;
  const groups = {};
  const out = (mat) => (groups[mat] ||= new FBuf());
  const boxes = map.boxes;

  // ---- spatial hash for ambient occlusion queries
  const GS = 4, grid = new Map(), key = (i, j) => i * 4096 + j;
  boxes.forEach((b, bi) => {
    const i0 = Math.floor((b.x0 - AO_R) / GS), i1 = Math.floor((b.x1 + AO_R) / GS), j0 = Math.floor((b.z0 - AO_R) / GS), j1 = Math.floor((b.z1 + AO_R) / GS);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = key(i, j); (grid.get(k) || grid.set(k, []).get(k)).push(bi); }
  });
  /** Is something written on this bit of wall? (centre, facing, half width along the wall, from y0 to y1) Trim keeps clear of it. */
  const written = (x, z, nx, nz, half, y0, y1) => (map.notes || []).some(q => q.nx * nx + q.nz * nz > 0.9 && Math.abs((q.x - x) * nx + (q.z - z) * nz) < 0.5 && Math.abs((q.x - x) * nz - (q.z - z) * nx) < half + (q.kind === 'paint' ? 1.2 : 0.3) && q.y + 0.65 > y0 && q.y - 0.35 < y1);
  const near = (x, z) => grid.get(key(Math.floor(x / GS), Math.floor(z / GS))) || [];

  function rayBox(ox, oy, oz, dx, dy, dz, b) {
    let t0 = 0, t1 = AO_R;
    const O = [ox, oy, oz], D = [dx, dy, dz], lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
    for (let a = 0; a < 3; a++) {
      if (Math.abs(D[a]) < 1e-9) { if (O[a] < lo[a] || O[a] > hi[a]) return -1; continue; }
      let ta = (lo[a] - O[a]) / D[a], tb = (hi[a] - O[a]) / D[a]; if (ta > tb) { const t = ta; ta = tb; tb = t; }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return -1;
    }
    return t0;
  }
  /** Ambient occlusion (1 = open sky, lower = enclosed) at point p with surface normal n. */
  function ao(p, n, skip) {
    const all = near(p[0], p[2]);
    if (!all.length) return 1;
    const cand = [];                                                          // only boxes within ray range of this point can occlude it
    for (const bi of all) { if (bi === skip) continue; const q = boxes[bi]; if (p[0] > q.x0 - AO_R && p[0] < q.x1 + AO_R && p[1] > q.y0 - AO_R && p[1] < q.y1 + AO_R && p[2] > q.z0 - AO_R && p[2] < q.z1 + AO_R) cand.push(bi); }
    if (!cand.length) return 1;
    const t1 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let ax = n[1] * t1[2] - n[2] * t1[1], ay = n[2] * t1[0] - n[0] * t1[2], az = n[0] * t1[1] - n[1] * t1[0];
    const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
    const bx = n[1] * az - n[2] * ay, by = n[2] * ax - n[0] * az, bz = n[0] * ay - n[1] * ax;
    const ox = p[0] + n[0] * 0.03, oy = p[1] + n[1] * 0.03, oz = p[2] + n[2] * 0.03;
    let occ = 0, cnt = 0;
    for (let k = 0; k < 9; k++) {
      let dx, dy, dz;
      if (k === 8) { dx = n[0]; dy = n[1]; dz = n[2]; } else {
        const a = k * Math.PI / 4 + 0.3, c = Math.cos(a) * 0.86, s = Math.sin(a) * 0.86;
        dx = n[0] * 0.5 + ax * c + bx * s; dy = n[1] * 0.5 + ay * c + by * s; dz = n[2] * 0.5 + az * c + bz * s;
        const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      }
      let best = AO_R;
      for (const bi of cand) { const t = rayBox(ox, oy, oz, dx, dy, dz, boxes[bi]); if (t >= 0 && t < best) best = t; }
      occ += 1 - best / AO_R; cnt++;
    }
    return 1 - AO_STRENGTH * (occ / cnt) * 1.35;
  }

  // ---- weathering: mottled tone, dirt splash near the floor, moss on outdoor stone. Returns an rgb multiplier.
  const OUTDOOR = map.id === 'courtyard' || map.id === 'wildwood', MOSSY = new Set(['stone', 'brick', 'concrete', 'wall', 'marble']);
  const SKIP = new Set(['glow', 'dark', 'accent', 'grass', 'asphalt', 'floor']);
  function patina(p, n, mat) {
    if (SKIP.has(mat)) return [1, 1, 1];
    const m = G.fbm3(p[0] * 0.7, p[1] * 0.8, p[2] * 0.7, 3), k = 0.9 + 0.2 * m, low = Math.max(0, 1 - p[1] / 1.1), side = 1 - Math.abs(n[1]);
    const dirt = low * low * 0.3 * side * (0.55 + 0.9 * G.fbm3(p[0] * 2.2, p[1] * 2.2, p[2] * 2.2, 5));
    let r = k - dirt, g2 = k - dirt * 1.05, b = k - dirt * 1.25;
    if (OUTDOOR && MOSSY.has(mat)) { const t2 = Math.max(0, low * side * G.fbm3(p[0] * 1.6, p[1] * 1.2, p[2] * 1.6, 9) * 1.6 - 0.28); r *= 1 - 0.4 * t2; b *= 1 - 0.55 * t2; }
    return [r, g2, b];
  }
  const ORGANIC = {                                                   // dense sculpted solids; `cell` = target lattice spacing in metres
    rock: { e: 0.6, kind: 'rock', cell: 0.12, ridge: { f: 0.8, a: 0.42, oct: 5 }, grain: { f: 8, a: 0.03 }, planes: 5, warp: 0.6, taper: 0.22, moss: 0.9 },
    hedge: { e: 0.42, kind: 'hedge', cell: 0.21, lumps: { f: 5, a: 0.3 }, grain: { f: 14, a: 0.09 }, ridge: { f: 1.2, a: 0.12, oct: 2 }, taper: 0.06 },
    leaf: { e: 0.82, kind: 'leaf', cell: 0.2, lumps: { f: 4.5, a: 0.34 }, grain: { f: 12, a: 0.1 }, ridge: { f: 1.0, a: 0.15, oct: 2 }, taper: 0.08 },
    sand: { e: 0.95, kind: 'dune', cell: 0.18, ridge: { f: 0.9, a: 0.08, oct: 3 }, grain: { f: 10, a: 0.02 }, taper: 0.4 },
    dirt: { e: 0.8, kind: 'dirt', cell: 0.24, ridge: { f: 0.9, a: 0.1, oct: 3 }, grain: { f: 9, a: 0.03 }, taper: 0.3 } };

  const uvFor = (mat, axis, x, y, z) => {
    const s = TEX_SCALE[mat] || 2;
    return axis === 0 ? [z / s, y / s] : axis === 1 ? [x / s, z / s] : [x / s, y / s];
  };

  // ---- plain boxes: subdivided faces
  const aoMemo = new Map();
  boxes.forEach((b, bi) => {
    if (b.vis === false || b.y1 - b.y0 < 0.001) return;
    const mat = b.roof ? 'ceil' : b.mat in TEX_SCALE ? b.mat : 'wall', arr = out(mat);
    const slab = b.y1 <= 0.001 && b.y1 > -0.01 && b.y0 < -0.5, vari = slab ? 1 : 0.95 + hash(bi, 7) * 0.1;                 // ground laid in pieces: flat, and no seams between them
    const rr = slab ? 0 : ROUNDED[mat], org = slab ? null : ORGANIC[mat];
    if (isSandWall(b)) return;                                       // drawn as stacked sandbags in the detail pass below
    if (org && Math.min(b.x1 - b.x0, b.z1 - b.z0) > 0.8 && b.y1 - b.y0 > 0.5 && !b.roof) {      // soft materials become lumpy solids that stay inside their collision box
      const hx = (b.x1 - b.x0) / 2, hy = (b.y1 - b.y0) / 2, hz = (b.z1 - b.z0) / 2, c = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2];
      const seg = Math.round(Math.PI * (hx + hz) / org.cell), rings = Math.round((hy * 2 + (hx + hz) * 0.5) / org.cell);
      const m = sculpt(hx, hy, hz, { ...org, seg, rings, seed: bi % 23 + 1 });
      for (let i = 0; i < m.length; i += G.STRIDE) {
        const p = [m[i] + c[0], m[i + 1] + c[1], m[i + 2] + c[2]], n = [m[i + 3], m[i + 4], m[i + 5]];
        const ax = Math.abs(n[0]) > Math.abs(n[1]) && Math.abs(n[0]) > Math.abs(n[2]) ? 0 : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2;
        const uv = uvFor(mat, ax, p[0], p[1], p[2]), ak = Math.round(p[0] / 0.3) * 73856093 ^ Math.round(p[1] / 0.3) * 19349663 ^ Math.round(p[2] / 0.3) * 83492791 ^ (ax * 2 + (n[ax] > 0 ? 1 : 0)) * 1013, a = (aoMemo.get(ak) ?? (aoMemo.set(ak, ao(p, n, bi)), aoMemo.get(ak))) * vari, pt = patina(p, n, mat);
        arr.push(p[0], p[1], p[2], n[0], n[1], n[2], a * pt[0] * m[i + 6], a * pt[1] * m[i + 7], a * pt[2] * m[i + 8], uv[0], uv[1]);
      }
      return;
    }
    if (rr && Math.min(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0) > rr * 1.2) {
      const hx = (b.x1 - b.x0) / 2, hy = (b.y1 - b.y0) / 2, hz = (b.z1 - b.z0) / 2, c = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2];
      const m = G.genRBox(hx, hy, hz, rr, CELL, rr <= 0.12);
      for (let i = 0; i < m.length; i += G.STRIDE) {
        const p = [m[i] + c[0], m[i + 1] + c[1], m[i + 2] + c[2]], n = [m[i + 3], m[i + 4], m[i + 5]];
        const ax = Math.abs(n[0]) > Math.abs(n[1]) && Math.abs(n[0]) > Math.abs(n[2]) ? 0 : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2;
        const uv = uvFor(mat, ax, p[0], p[1], p[2]), ak = (Math.round(p[0] / 0.12) * 73856093 ^ Math.round(p[1] / 0.12) * 19349663 ^ Math.round(p[2] / 0.12) * 83492791 ^ (ax * 2 + (n[ax] > 0 ? 1 : 0)) * 1013) + bi * 7919, a = (aoMemo.get(ak) ?? (aoMemo.set(ak, ao(p, n, bi)), aoMemo.get(ak))) * vari, pt = patina(p, n, mat);
        arr.push(p[0], p[1], p[2], n[0], n[1], n[2], a * pt[0], a * pt[1], a * pt[2], uv[0], uv[1]);
      }
      return;
    }
    const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
    for (let axis = 0; axis < 3; axis++) for (const sg of [1, -1]) {
      if (axis === 1 && sg < 0 && b.y0 <= 0.001) continue;             // underside resting on the ground
      if (axis !== 1 && b.y1 <= 0.001) continue;                       // sides of the sunken floor slab
      const bx = (axis + 1) % 3, cx = (axis + 2) % 3;
      const nb = Math.max(1, Math.min(48, Math.ceil((hi[bx] - lo[bx]) / CELL))), nc = Math.max(1, Math.min(48, Math.ceil((hi[cx] - lo[cx]) / CELL)));
      const n = [0, 0, 0]; n[axis] = sg;
      const at = (i, j) => { const p = [0, 0, 0]; p[axis] = sg > 0 ? hi[axis] : lo[axis]; p[bx] = lo[bx] + (hi[bx] - lo[bx]) * i / nb; p[cx] = lo[cx] + (hi[cx] - lo[cx]) * j / nc; return p; };
      const verts = [];
      for (let j = 0; j <= nc; j++) { const row = []; for (let i = 0; i <= nb; i++) { const p = at(i, j), a = ao(p, n, bi) * vari, uv = uvFor(mat, axis, p[0], p[1], p[2]), pt = patina(p, n, mat); row.push([p, a, uv, pt]); } verts.push(row); }
      const emit = (v) => arr.push(v[0][0], v[0][1], v[0][2], n[0], n[1], n[2], v[1] * v[3][0], v[1] * v[3][1], v[1] * v[3][2], v[2][0], v[2][1]);
      for (let j = 0; j < nc; j++) for (let i = 0; i < nb; i++) {
        const q = [verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]];
        const order = sg > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        // (b, c, axis) is a cyclic triple so e_b x e_c = +e_axis: this order is CCW seen from +axis
        for (const k of order) emit(q[k]);
      }
    }
  });

  // ---- decor
  // Windows, doors and shop fronts are planned before anything else is drawn. Every straight piece of trim (belts, cornices, pilasters, joints, downpipes) then cuts itself round them,
  // so nothing ever runs across a window. Opening: { ax: the wall faces along x, p: where the wall stands on that axis, s: which way it faces, a0, a1: along the wall, y0, y1 }
  const openings = [], byWall = new Map(), wallKey = (ax, p) => (ax ? 1e6 : 0) + Math.round(p); let plan = false, own = false, kind = 'trim';
  const overlap = (o, q, m = 0) => o.ax === q.ax && o.s === q.s && Math.abs(o.p - q.p) < 0.6 && o.a0 < q.a1 + m && o.a1 > q.a0 - m && o.y0 < q.y1 + m && o.y1 > q.y0 - m;
  const addOpening = (o) => { openings.push(o); const k = wallKey(o.ax, o.p); (byWall.get(k) || byWall.set(k, []).get(k)).push(o); };
  // what is allowed to rule a window out: solid map boxes, the arms of wall lamps, a neighbour's pitched roof
  const solids = [...(map.decor || []).flatMap(d => d.k === 'lamp' ? [{ x0: d.x + Math.min(0, d.dx ?? 1) * 1.05 - 0.15, x1: d.x + Math.max(0, d.dx ?? 1) * 1.05 + 0.15, z0: d.z + Math.min(0, d.dz || 0) * 1.05 - 0.15, z1: d.z + Math.max(0, d.dz || 0) * 1.05 + 0.15, y0: d.y || 0, y1: (d.y || 0) + (d.h || 5) + 0.1 }] : d.k === 'gable' ? [{ x0: d.x0 - 0.5, x1: d.x1 + 0.5, z0: d.z0 - 0.5, z1: d.z1 + 0.5, y0: d.y - 0.1, y1: d.y + 3.1 }] : d.k === 'rbox' && d.y1 - d.y0 > 1 && !d.yaw ? [d] : [])];
  const blocks = (b, o) => { const [n0, n1, a0, a1] = o.ax ? [b.x0, b.x1, b.z0, b.z1] : [b.z0, b.z1, b.x0, b.x1], f = o.s > 0 ? [n0 - o.p, n1 - o.p] : [o.p - n1, o.p - n0]; return f[1] > 0.02 && f[0] < 0.35 && a0 < o.a1 - 0.1 && a1 > o.a0 + 0.1 && b.y0 < o.y1 - 0.1 && b.y1 > o.y0 + 0.15; };
  const shutOff = (o) => { if (solids.some(b => blocks(b, o))) return true; const at = (a) => o.ax ? near(o.p, a) : near(a, o.p); for (let a = o.a0; a < o.a1 + 1; a += 1) for (const bi of at(Math.min(a, o.a1))) { const b = boxes[bi]; if (b.vis !== false && !b.dyn && blocks(b, o)) return true; } return false; };
  // what a canopy must not run into: lamp posts, and whatever else stands or hangs there
  const lampPosts = (map.decor || []).filter(d => d.k === 'lamp'), obstacles = () => [...lampPosts.map(d => ({ x0: d.x - 0.12, x1: d.x + 0.12, z0: d.z - 0.12, z1: d.z + 0.12, y0: d.y || 0, y1: (d.y || 0) + (d.h || 5) })), ...(map.decor || []).filter(d => d.k === 'rbox' && !d.yaw), ...boxes.filter(b => b.vis !== false && !b.dyn)];
  let inTheWay = [];
  /** A street lamp never stands in front of a shop: it is moved along the wall, with its light, to the nearest clear bit of pavement. */
  const clearShops = () => {
    const shops = openings.filter(o => Math.abs(o.y1 - o.y0 - 3.02) < 0.01), stuff = [...(map.decor || []).filter(d => d.x !== undefined && d.k !== 'lamp' && d.k !== 'front'), ...(map.pickups || []), ...(map.props || [])];
    const before = (x, z, y, all, m) => all.find(o => { const f = ((o.ax ? x : z) - o.p) * o.s, a = o.ax ? z : x; return f > -0.1 && f < 1.5 && a > o.a0 - m && a < o.a1 + m && o.y0 < y + 3.2 && o.y1 > y + 0.2; });
    for (const d of lampPosts) {
      const y = d.y || 0, o = before(d.x, d.z, y, shops, 0.05); if (!o) continue; const wall = boxes.filter(b => !b.dyn && Math.abs((o.ax ? (o.s > 0 ? b.x1 : b.x0) : (o.s > 0 ? b.z1 : b.z0)) - o.p) < 0.3 && b.y1 > 3);
      for (let k = 1; k < 24; k++) { let done = false; for (const e of [1, -1]) {
        const x = d.x + (o.ax ? 0 : e * k * 0.25), z = d.z + (o.ax ? e * k * 0.25 : 0), hx = x + (d.dx ?? 1) * 0.9, hz = z + (d.dz || 0) * 0.9, a = o.ax ? z : x;
        if (before(x, z, y, openings, 0.25) || !wall.some(b => a > (o.ax ? b.z0 : b.x0) + 0.3 && a < (o.ax ? b.z1 : b.x1) - 0.3) || boxes.some(b => x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3 && b.y1 > y + 0.1 && b.y0 < y + 5.2) || boxes.some(b => hx > b.x0 - 0.2 && hx < b.x1 + 0.2 && hz > b.z0 - 0.2 && hz < b.z1 + 0.2 && b.y1 > y + 4 && b.y0 < y + 5.4) || stuff.some(q => Math.hypot(q.x - x, q.z - z) < (q.k === 'car' ? 1.6 : 0.6)) || lampPosts.some(q => q !== d && Math.hypot(q.x - x, q.z - z) < 4)) continue;
        for (const l of map.lights || []) if (l.on === 'post' && Math.hypot(l.x - d.x, l.z - d.z) < 1.2) { l.x += x - d.x; l.z += z - d.z; } d.x = x; d.z = z; done = true; AWNING.moved++; break; } if (done) break; }
    }
    inTheWay = obstacles();
  };
  /** Is there a window, door or shop front on this bit of wall? */
  const openAt = (x, z, nx, nz, half, y0, y1) => openings.some(o => o.ax === (nx !== 0) && o.s === (nx || nz) && Math.abs(o.p - (nx ? x : z)) < 0.6 && o.a0 < (nx ? z : x) + half && o.a1 > (nx ? z : x) - half && o.y0 < y1 && o.y1 > y0);
  /** The pieces of a box (centre, size) that are left once every opening it would cover is cut out of it. */
  function cutRound(c, s) {
    let P = [[c, s]];
    for (const ax of [true, false]) { const i = ax ? 0 : 2, j = 2 - i, near = []; for (let k = Math.floor(c[i] - s[i] / 2 - 1); k <= Math.ceil(c[i] + s[i] / 2 + 1); k++) for (const o of byWall.get(wallKey(ax, k)) || []) near.push(o);
      for (const o of new Set(near)) { const lo = o.s > 0 ? o.p - 0.05 : o.p - 0.45, hi = o.s > 0 ? o.p + 0.45 : o.p + 0.05, next = [];
        for (const [q, z] of P) {
          if (q[i] - z[i] / 2 >= hi || q[i] + z[i] / 2 <= lo || q[j] - z[j] / 2 >= o.a1 || q[j] + z[j] / 2 <= o.a0 || q[1] - z[1] / 2 >= o.y1 || q[1] + z[1] / 2 <= o.y0) { next.push([q, z]); continue; }
          const m = z[j] >= z[1] ? j : 1, [a, b] = m === 1 ? [o.y0, o.y1] : [o.a0, o.a1], l = q[m] - z[m] / 2, h = q[m] + z[m] / 2;
          for (const [e, f] of [[l, a], [b, h]]) if (f - e > 0.04) { const q2 = [...q], z2 = [...z]; q2[m] = (e + f) / 2; z2[m] = f - e; next.push([q2, z2]); }
        } P = next; } }
    return P;
  }
  const seen = probe ? [] : null;                                                                       // for test/windows.js: everything drawn that is not part of a window
  const put = (mat, mesh, pos, R, scale, tint = [1, 1, 1], uvMul = 1) => {
    if (plan) return;
    if (!R && !own && openings.length && (mesh === U.cube || mesh === U.cyl)) { const k = mesh === U.cyl ? 2 : 1; for (const [q, z] of cutRound(pos, [scale[0] * k, scale[1], scale[2] * k])) { if (seen) seen.push([q, z, null, mat]); G.appendMesh(out(mat), mesh, q, null, [z[0] / k, z[1], z[2] / k], tint, uvMul); } return; }
    if (seen && !own) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], t = []; G.appendMesh(t, mesh, pos, R, scale, tint, uvMul); for (let i = 0; i < t.length; i += G.STRIDE) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], t[i + j]); hi[j] = Math.max(hi[j], t[i + j]); } seen.push([lo.map((v, j) => (v + hi[j]) / 2), lo.map((v, j) => hi[j] - v), kind, mat]); }
    G.appendMesh(out(mat), mesh, pos, R, scale, tint, uvMul);
  };
  const Rm = new Float32Array(9);
  const yawR = (yaw) => G.rotYXZ(new Float32Array(9), yaw, 0, 0);
  const PAINT = { rust: [0.50, 0.30, 0.18], olive: [0.30, 0.36, 0.22], blue: [0.18, 0.32, 0.55], red: [0.60, 0.18, 0.15], white: [0.75, 0.75, 0.72], yellow: [0.78, 0.62, 0.16], gray: [0.4, 0.42, 0.45] };
  const U = unit();

  // ---------------------------------------------------------------- hand-built detail on top of the plain boxes
  const strip = (mat, cx, cy, cz, sx, sy, sz, tint = [1, 1, 1], R = null, uv = 0.3) => put(mat, U.cube, [cx, cy, cz], R, [sx, sy, sz], tint, uv);
  const rotZ = (ang) => G.rotYXZ(new Float32Array(9), 0, 0, ang), rotY = (ang) => G.rotYXZ(new Float32Array(9), ang, 0, 0);
  let bagMesh = null;
  /** One filled bag, 1 long (x), 1 high, 1 deep: flat where it is lain on, pinched at both ends where it is sewn and tied. */
  function bagShape() {
    const V = G.genSphere(8, 10), S = G.STRIDE, sum = new Map(), key = (i) => V[i].toFixed(3) + V[i + 1].toFixed(3) + V[i + 2].toFixed(3);
    for (let i = 0; i < V.length; i += S) {
      const u = V[i + 1], r = Math.hypot(V[i], V[i + 2]) || 1, a = Math.atan2(V[i] / r, V[i + 2] / r), end = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 5)), 0.42), c = Math.cos(a), s = Math.sin(a), sq = Math.pow(Math.abs(c) ** 3 + Math.abs(s) ** 3, -1 / 3), fold = 1 + 0.04 * Math.sin(u * 9 + c * 3);
      V[i] = u * 0.5; V[i + 1] = c * sq * 0.5 * end * fold - (1 - end) * 0.08; V[i + 2] = s * sq * 0.5 * (0.25 + 0.75 * end) * (r > 1e-3 && end > 0 ? 1 : 0) * fold; V[i + 9] *= 0.8; V[i + 10] *= 0.5;
    }
    for (let i = 0; i < V.length; i += S * 3) { const p = [0, 1, 2].map(k => [V[i + k * S], V[i + k * S + 1], V[i + k * S + 2]]), e = [0, 1, 2].map(k => p[1][k] - p[0][k]), f = [0, 1, 2].map(k => p[2][k] - p[0][k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; for (let k = 0; k < 3; k++) { const q = key(i + k * S), o = sum.get(q) || [0, 0, 0]; sum.set(q, o.map((v, j) => v + n[j])); } }
    for (let i = 0; i < V.length; i += S) { const n = sum.get(key(i)), l = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) V[i + 3 + k] = n[k] / l; } return V;
  }
  /** The three bags from art/props.py (natural size 0.60 x 0.20 x 0.36), made 1 x 1 x 1, with the burlap wrapped round them: threads run along the bag and round it. */
  function sewnBags() {
    if (!PROPS || !PROPS.sandbag_a) return null;
    return ['sandbag_a', 'sandbag_b', 'sandbag_c'].map(k => { const V = Float32Array.from(propMesh(k, 1, [1, 1, 1])), S = G.STRIDE;
      for (let i = 0; i < V.length; i += S * 3) { let a0 = null; for (let q = 0; q < 3; q++) { const o = i + q * S, x = V[o], y = V[o + 1] - 0.1, z = V[o + 2]; let a = Math.atan2(y * 1.8, z) / (Math.PI * 2); if (a0 === null) a0 = a; else if (a - a0 > 0.5) a -= 1; else if (a - a0 < -0.5) a += 1; V[o] = x / 0.60; V[o + 1] = y / 0.20; V[o + 2] = z / 0.36; V[o + 3] *= 0.60; V[o + 4] *= 0.20; V[o + 5] *= 0.36; V[o + 9] = x / 1.2; V[o + 10] = a * 0.8; } }
      return V; });
  }
  const FOOT = 0.2;                                                                    // how high one laid bag is
  /**
   * A sandbag wall, one of four that people really build: 0 a neat one that has sagged, its ends stepped and a few bags gone; 1 laid crosswise and lengthwise in turn, the bag ends sticking out;
   * 2 half fallen: it slopes down to one end and what slid off lies at its foot; 3 thrown together in a hurry: thick below, loose above with gaps to shoot through.
   * No two bags lie the same way. What you see never stands more than a bag or two lower than what stops you.
   */
  function sandbags(b, bi) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0, h = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, alongX = w >= d, L = alongX ? w : d, T = alongX ? d : w, id = Math.round(cx * 7 + cz * 13), rnd = (a, c) => hash(id + a * 17, c * 31 + 5), kind = Math.floor(rnd(1, 2) * 4) & 3, flip = rnd(3, 4) < 0.5 ? -1 : 1;
    const rows = Math.max(1, Math.round(h / FOOT)), pitch = h / rows, yaw0 = alongX ? 0 : Math.PI / 2, at = (u, v) => alongX ? [cx + u, cz + v] : [cx + v, cz + u];
    bagMesh ||= sewnBags() || [bagShape()];
    let n = 0; const bag = (u, y, v, len, thick, deep, turn = 0, tip = 0, lean = 0) => { const j = rnd(n, 7), g = rnd(n, 11), k = rnd(n++, 13), tone = 0.74 + j * 0.30, wet = 1 - 0.22 * Math.max(0, 1 - (y - b.y0) / 0.35), [x, z] = at(u + (j - 0.5) * 0.05, v + (g - 0.5) * 0.045); put('sand', bagMesh[Math.floor(rnd(n, 17) * bagMesh.length) % bagMesh.length], [x, y, z], G.rotYXZ(new Float32Array(9), yaw0 + turn + (g - 0.5) * 0.26 + (rnd(n, 19) < 0.5 ? Math.PI : 0), lean + (k - 0.5) * 0.10, tip + (j - 0.5) * 0.11), [len * (0.98 + 0.12 * k), thick * (1.10 + 0.16 * j), deep * (0.96 + 0.10 * g)], [tone * wet, tone * wet * (0.96 + 0.04 * k), tone * wet * (0.90 + 0.10 * g)], 1); };
    // how many courses stand at u, for each way of building it
    const top = (u) => { const e = L / 2 - Math.abs(u); if (kind === 0) return rows - (e < 0.30 && rows > 2 ? 1 : 0); if (kind === 2) { const s = (u * flip + L / 2) / L; return Math.max(rows - 2, 1, Math.ceil(rows - Math.max(0, s - 0.45) * 4.2)); } return rows; };
    const core = Math.max(0.1, pitch * (rows - (kind === 2 ? 2.4 : kind === 3 ? 1.8 : 1.3))); if (T > 0.62) put('sand', rbox(Math.max(0.05, (w - 0.42) / 2), core / 2, Math.max(0.05, (d - 0.42) / 2), 0.05, 1e9), [cx, b.y0 + core / 2, cz], null, [1, 1, 1], [0.40, 0.35, 0.27], 1);
    for (let r = 0; r < rows; r++) {
      const y = b.y0 + pitch * (r + 0.47), cross = kind === 1 ? r % 2 === 1 : kind === 3 && r === rows - 2, len = cross ? 0.36 : 0.60, cnt = Math.max(1, Math.round((L - (kind === 0 ? 0.05 * r : 0)) / len)), seg = L / cnt, bond = cross ? 0 : (r % 2 ? 0.25 : -0.25) * seg, last = r === rows - 1, loose = kind === 3 && r >= rows - 2;
      for (let i = 0; i < cnt; i++) {
        const u0 = -L / 2 + seg * (i + 0.5), u = u0 + (i === 0 || i === cnt - 1 ? 0 : bond), miss = rnd(r * 9 + 40, i + 3); if (r >= top(u)) continue;
        if (last && (kind === 0 && miss < 0.16 || kind === 1 && miss < 0.12 || loose && i % 3 === 1)) continue;
        const slope = kind === 2 && r >= top(u + flip * seg) - 0.01 ? -flip * 0.16 : 0;
        if (cross) { const deep = Math.min(0.62, T * 0.56); for (const s of T > 0.95 ? [-1, 1] : [-1, 1]) bag(u, y, s * (T / 2 - deep / 2 + 0.05), deep, pitch, seg * 0.98, Math.PI / 2, 0, 0); }
        else if (loose && last) bag(u, y - 0.01, (miss - 0.5) * T * 0.3, seg, pitch, Math.min(0.40, T * 0.62), (miss - 0.5) * 0.9, (miss - 0.4) * 0.22);
        else for (const s of [-1, 1]) bag(u + (s > 0 ? seg * 0.08 : 0), y, s * (T / 2 - 0.17), seg * 1.02, pitch, 0.37, 0, slope, s * 0.05);
      }
      if (T > 0.9 && !cross) for (const e of [-1, 1]) { const m = Math.max(1, Math.round((T - 0.62) / 0.4)); if (r < top(e * (L / 2 - 0.1))) for (let i = 0; i < m; i++) bag(e * (L / 2 - 0.17), y, -(T - 0.62) / 2 + (T - 0.62) / m * (i + 0.5), (T - 0.60) / m + 0.06, pitch, 0.36, Math.PI / 2); }
      if (T > 1.1 && (last || r >= rows - 2)) for (let i = 0; i < cnt; i++) { const u = -L / 2 + seg * (i + 0.5); if (r < top(u) && !(loose && last)) for (let q = 0, m = Math.round((T - 0.7) / 0.36); q < m; q++) bag(u, y, -(T - 0.7) / 2 + (T - 0.7) / m * (q + 0.5), seg, pitch, 0.38); }      // a thick one is closed on top
    }
    // what fell off: at the foot, half on its side
    const fallen = kind === 2 ? 4 : kind === 3 ? 2 : kind === 0 ? 1 : 0; for (let i = 0; i < fallen; i++) { const s = rnd(i, 71) < 0.5 ? -1 : 1, u = kind === 2 ? flip * L * (0.10 + 0.36 * rnd(i, 73)) : L * (rnd(i, 73) - 0.5) * 0.8; bag(u, b.y0 + 0.085, s * (T / 2 + 0.22 + 0.16 * rnd(i, 79)), 0.58, 0.19, 0.36, (rnd(i, 83) - 0.5) * 2.4, 0, i % 2 ? 0 : s * 0.25); }
  }
  const WALLISH = new Set(['wall', 'concrete', 'brick', 'stone', 'marble']), CORR = new Set(['metal', 'rust', 'olive', 'blue', 'red']);
  const trimBoxes = () => boxes.forEach((b, bi) => {
    if (b.vis === false || b.roof || b.st || b.y1 - b.y0 < 0.6) return;
    const mat = b.mat in TEX_SCALE ? b.mat : 'wall', w = b.x1 - b.x0, d = b.z1 - b.z0, h = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, tone = 0.82 + hash(bi, 3) * 0.1;
    if (isSandWall(b)) { sandbags(b, bi); return; }
    if (mat === 'crate' && Math.min(w, d) >= 0.9 && h <= 3.2) {
      // timber crate: corner posts, top/bottom rails, diagonal braces and steel corner brackets on every face
      const px = 0.12, out = 0.03, tw = [tone * 0.8, tone * 0.72, tone * 0.62];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) strip('crate', cx + sx * (w / 2 - px / 2 + out), b.y0 + h / 2, cz + sz * (d / 2 - px / 2 + out), px, h + 0.02, px, tw, null, 0.4);
      for (const [fx, fz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const alongX = fz !== 0, fw = alongX ? w : d, px0 = cx + fx * (w / 2 + out * 0.6), pz0 = cz + fz * (d / 2 + out * 0.6), len = fw - px * 1.2;
        for (const yy of [b.y0 + 0.07, b.y1 - 0.07]) strip('crate', px0, yy, pz0, alongX ? len : 0.07 + out, 0.12, alongX ? 0.07 + out : len, tw, null, 0.4);
        const bl = Math.hypot(len, h - 0.3), ang = Math.atan2(h - 0.3, len);
        strip('crate', px0, b.y0 + h / 2, pz0, alongX ? bl : 0.05 + out, 0.1, alongX ? 0.05 + out : bl, tw.map(c => c * 0.97), alongX ? rotZ(ang * (fz > 0 ? 1 : -1)) : G.rotYXZ(new Float32Array(9), Math.PI / 2, 0, ang * (fx > 0 ? -1 : 1)), 0.4);
        for (const yy of [b.y0 + 0.14, b.y1 - 0.14]) for (const sg of [-1, 1]) strip('plain', alongX ? px0 + sg * (w / 2 - 0.13) : px0, yy, alongX ? pz0 : pz0 + sg * (d / 2 - 0.13), alongX ? 0.16 : 0.05, 0.16, alongX ? 0.05 : 0.16, [0.3, 0.3, 0.32], null, 0.2);
      }
    } else if (CORR.has(mat) && Math.max(w, d) >= 2.4 && Math.max(w, d) <= 22 && h >= 1.4 && Math.min(w, d) <= 6) {
      // corrugated sheet metal: vertical ribs every 0.24 m on the long faces, frame rails and corner castings
      const alongX = w >= d, L = alongX ? w : d, T = alongX ? d : w, n = Math.floor((L - 0.3) / 0.24);
      for (let sg = -1; sg <= 1; sg += 2) for (let i = 0; i < n; i++) {
        const u = -L / 2 + 0.15 + (L - 0.3) * (i + 0.5) / n, t = sg * (T / 2 + 0.012);
        strip(mat, alongX ? cx + u : cx + t, b.y0 + h / 2, alongX ? cz + t : cz + u, alongX ? 0.1 : 0.03, h - 0.28, alongX ? 0.03 : 0.1, [tone, tone, tone], null, 0.5);
      }
      for (let sg = -1; sg <= 1; sg += 2) for (const yy of [b.y0 + 0.07, b.y1 - 0.07]) strip('plain', alongX ? cx : cx + sg * (T / 2 + 0.02), yy, alongX ? cz + sg * (T / 2 + 0.02) : cz, alongX ? L + 0.02 : 0.05, 0.14, alongX ? 0.05 : L + 0.02, [0.2, 0.2, 0.21], null, 0.1);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const yy of [b.y0 + 0.08, b.y1 - 0.08]) strip('plain', cx + sx * (w / 2 - 0.08), yy, cz + sz * (d / 2 - 0.08), 0.2, 0.17, 0.2, [0.12, 0.12, 0.13], null, 0.1);
    } else if (WALLISH.has(mat) && Math.max(w, d) >= 1 && h >= 1.8) {
      // masonry trim: skirting, cornice cap, and vertical panel joints on long faces
      const cap = Math.min(b.y1, 12) - 0.06;
      for (const [fx, fz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const alongX = fz !== 0, L = alongX ? w : d, p0x = cx + fx * w / 2, p0z = cz + fz * d / 2, o = 0.035, sx = alongX ? L : o * 2, sz = alongX ? o * 2 : L;
        if (b.y0 < 0.3) strip(mat, p0x, b.y0 + 0.09, p0z, sx + (alongX ? 0.06 : 0), 0.18, sz + (alongX ? 0 : 0.06), [tone * 0.86, tone * 0.86, tone * 0.88], null, 0.8);
        strip(mat, p0x, cap, p0z, sx + (alongX ? 0.1 : 0), 0.12, sz + (alongX ? 0 : 0.1), [tone * 1.04, tone * 1.04, tone * 1.04], null, 0.8);
        strip(mat, p0x, cap - 0.1, p0z, sx, 0.05, sz, [tone * 0.8, tone * 0.8, tone * 0.82], null, 0.5);
        const nj = Math.floor(L / 2.4);
        if (L > 3.6 && h > 2.4) for (let k = 1; k < nj; k++) {
          const u = -L / 2 + k * (L / nj); if (written(alongX ? cx + u : p0x, alongX ? p0z : cz + u, fx, fz, 0.05, b.y0, b.y0 + 3)) continue;
          strip('plain', alongX ? cx + u : p0x, b.y0 + h / 2, alongX ? p0z : cz + u, alongX ? 0.035 : 0.03, h - 0.4, alongX ? 0.03 : 0.035, [0.28, 0.28, 0.29], null, 0.1);
        }
      }
    } else if (mat === 'wood' && Math.max(w, d) >= 1.2 && h >= 0.8) {
      // plank gaps and fence posts
      const alongX = w >= d, L = alongX ? w : d, T = alongX ? d : w, n = Math.floor(L / 0.2);
      for (let sg = -1; sg <= 1; sg += 2) for (let i = 1; i < n; i++) {
        const u = -L / 2 + L * i / n, t = sg * (T / 2 + 0.004);
        strip('plain', alongX ? cx + u : cx + t, b.y0 + h / 2, alongX ? cz + t : cz + u, alongX ? 0.012 : 0.01, h - 0.04, alongX ? 0.01 : 0.012, [0.12, 0.09, 0.06], null, 0.1);
      }
      for (const e of [-1, 1]) strip('wood', alongX ? cx + e * (L / 2 - 0.05) : cx, b.y0 + h / 2 + 0.05, alongX ? cz : cz + e * (L / 2 - 0.05), alongX ? 0.14 : T + 0.06, h + 0.1, alongX ? T + 0.06 : 0.14, [tone * 0.85, tone * 0.78, tone * 0.7], null, 0.5);
    }
  });

  /** Place a Blender prop; false when it hasn't downloaded, so the caller draws its simple version. */
  const prop = (name, pos, R, tint = [0.5, 0.5, 0.5], scale = [1, 1, 1]) => { const P = PROPS && PROPS[name]; if (!P) return false; for (const c of [0, 1, 3]) if (P[c].length) put(c === 3 ? 'glow' : SHINY.has(name) ? 'carpaint' : 'plain', propMesh(name, c, tint), pos, R, scale); return true; };
  /** Large set pieces (art/bigprops.py): scaled onto the collision box, repeated along it and stacked when it's longer or taller than one. */
  const SHINY_MAT = { boat: 'carpaint' }, WARM = new Set(['memorial', 'dinner', 'barrier', 'radio', 'stall', 'booth', 'arch', 'carousel', 'ferris', 'bumper', 'boatride', 'striker', 'motelsign', 'truss']);              // the glow material is teal by itself: candles and lamps are not
  function setPiece(d) {
    const P = PROPS && PROPS[d.model]; if (!P) return false;
    const [mw, mh, ml] = d.size, w = d.x1 - d.x0, l = d.z1 - d.z0, h = d.y1 - d.y0, alongX = w > l, L = alongX ? w : l, T = alongX ? l : w, n = Math.max(1, Math.round(L / ml)), st = Math.max(1, Math.round(h / mh)), cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2;
    for (let i = 0; i < n; i++) for (let j = 0; j < st; j++) {
      const u = (i + 0.5) * L / n - L / 2, flip = d.face ? d.face < 0 : hash(cx + i * 3.1, cz + j * 7.7) < 0.5, R = yawR((alongX ? Math.PI / 2 : 0) + (flip ? Math.PI : 0)), pos = [cx + (alongX ? u : 0), d.y0 + j * h / st, cz + (alongX ? 0 : u)], sc = [T / mw, h / st / mh, L / n / ml];
      const mat = d.model === 'container' && n * st > 1 ? ['blue', 'rust', 'red', 'olive', 'rust'][(i * 2 + j * 3 + (hash(cx, cz) * 5 | 0)) % 5] : d.mat === 'plain' ? SHINY_MAT[d.model] || 'metal' : d.mat, tint = d.tint ? d.tint.map(c => Math.min(2.6, c * (d.model === 'boat' ? 1 : 3.4))) : [1, 1, 1];
      [mat, 'plain', 'carglass', 'glow', 'rust'].forEach((m, c) => { if (P[c].length) put(m, propMesh(d.model, c, [1, 1, 1]), pos, R, sc, c ? [1, 1, 1] : tint, 1); });     // class 4: burnt back to bare rusty steel
    }
    return true;
  }
  const treeCache = new Map();
  const DECOR = {
    /** A balcony (the slab itself is a map box): railings, brackets, and the frame of the opening behind it. up: it is one landing of a fire escape that runs on to the roof, or, below ground, part of a gallery. */
    balcony(d) {
      const steel = [0.34, 0.33, 0.32], rusty = [0.42, 0.3, 0.22], ax = Math.abs(d.hx - d.cx) > Math.abs(d.hz - d.cz), n = ax ? [Math.sign(d.cx - d.hx), 0] : [0, Math.sign(d.cz - d.hz)], t = ax ? [0, 1] : [1, 0];           // n: out from the wall, t: along it
      const S = (mat, a, o, y, la, lo, ly, tint, R = null) => strip(mat, d.cx + t[0] * a + n[0] * o, y, d.cz + t[1] * a + n[1] * o, ax ? lo : la, ly, ax ? la : lo, tint, R), L = d.len, D = d.dep;
      const landing = (y, slab) => {
        if (slab) { S('metal', 0, 0, y - 0.06, L, D, 0.05, steel); const m = Math.round(L / 0.22); for (let i = 0; i <= m; i++) S('metal', -L / 2 + L * i / m, 0, y - 0.02, 0.03, D, 0.05, rusty); }
        for (const h of [0.5, 0.98]) { S('metal', 0, D / 2, y + h, L, 0.045, 0.045, rusty); for (const e of [-1, 1]) S('metal', e * L / 2, 0, y + h, 0.045, D, 0.045, rusty); }
        const m = Math.round(L / 0.16); for (let i = 0; i <= m; i++) S('metal', -L / 2 + L * i / m, D / 2, y + 0.49, 0.022, 0.022, 0.98, steel); for (const e of [-1, 1]) for (let i = 1; i < 9; i++) S('metal', e * L / 2, -D / 2 + D * i / 9, y + 0.49, 0.022, 0.022, 0.98, steel);
        for (const a of [-L / 2 + 0.35, 0, L / 2 - 0.35]) { S('metal', a, 0, y - 0.22, 0.07, D, 0.09, steel); S('metal', a, -D * 0.28, y - 0.45, 0.06, D * 0.42, 0.06, steel); } S('metal', 0, D / 2, y - 0.1, L + 0.06, 0.08, 0.2, rusty);
      };
      landing(d.y, false);
      const face = (f, y) => { const o = -Math.hypot(d.hx - d.cx, d.hz - d.cz) + f * d.off, a0 = (d.hx - d.cx) * t[0] + (d.hz - d.cz) * t[1], w = d.w, h = d.h; for (const e of [-1, 1]) S('wood', a0 + e * (w / 2 + 0.06), o, y + h / 2, 0.14, 0.09, h + 0.24, [0.5, 0.44, 0.36]); S('wood', a0, o, y + h + 0.07, w + 0.4, 0.12, 0.16, [0.5, 0.44, 0.36]); S('concrete', a0, o, y - 0.03, w + 0.4, 0.2, 0.1, [0.8, 0.78, 0.74]); return [a0, o]; };
      face(1, d.y); if (d.both) face(-1, d.y); else { const [a0, o] = face(1, d.y); S('plain', a0, o - 0.02, d.y + d.h / 2, d.w, 0.04, d.h, [0.012, 0.012, 0.014]); for (const e of [-1, 1]) S('plain', a0 + e * d.w * 0.36, o + 0.03, d.y + d.h * 0.55, d.w * 0.2, 0.03, d.h * 0.86, [0.20, 0.16, 0.13]); }        // torn curtains
      for (let i = 0; i < 7; i++) { const u = hash(i, 5); S('metal', (i / 6 - 0.5) * d.w * 0.94 + (d.hx - d.cx) * t[0] + (d.hz - d.cz) * t[1], -Math.hypot(d.hx - d.cx, d.hz - d.cz) + (d.both ? 0 : d.off), d.y + d.h - 0.12 - u * 0.12, 0.12, 0.015, 0.16 + u * 0.3, [0.55, 0.62, 0.66]); }
      if (!d.up) return;
      if (d.style === 'escape') {                                                                      // the rest of the fire escape: landings, flights and a ladder that no longer reaches the street
        let k = 0; for (let y = d.y + 3.1; y < d.top - 1.2; y += 3.1, k++) {
          landing(y, true); const s = k % 2 ? 1 : -1; for (let q = 0; q < 11; q++) S('metal', s * (-L / 2 + 0.5 + q * (L - 1.2) / 11), D * 0.12, y - 3.1 + 0.28 + q * 0.256, (L - 1.2) / 11 + 0.02, 0.62, 0.035, steel);
          for (const e of [-0.32, 0.32]) for (let q = 0; q < 11; q++) S('metal', s * (-L / 2 + 0.5 + q * (L - 1.2) / 11), D * 0.12 + e, y - 3.1 + 0.2 + q * 0.256, (L - 1.2) / 11 + 0.03, 0.03, 0.16, rusty);
        }
        for (const e of [-0.2, 0.2]) S('metal', L / 2 - 0.5 + e, D / 2 + 0.05, d.y - 0.45, 0.035, 0.035, 1.3, rusty); for (let q = 0; q < 5; q++) S('metal', L / 2 - 0.5, D / 2 + 0.05, d.y - 0.95 + q * 0.27, 0.4, 0.03, 0.03, steel);
      } else {                                                                                         // a walkway for the signal cabins: pipes, a hoist, warning stripes on its edge
        for (let q = 0; q < 14; q++) S('plain', -L / 2 + (q + 0.5) * L / 14, D / 2 + 0.05, d.y - 0.1, L / 14 * 0.52, 0.02, 0.17, q % 2 ? [0.62, 0.46, 0.05] : [0.03, 0.03, 0.03]);
        for (const e of [-1, 1]) S('metal', e * (L / 2 + 0.4), -D / 2 + 0.16, d.y - 1.2, 0.14, 0.14, d.y * 1.0, [0.3, 0.33, 0.33]); for (const e of [-0.2, 0.2]) S('metal', L / 2 - 0.5 + e, D / 2 + 0.05, d.y - 1.5, 0.035, 0.035, 3, rusty); for (let q = 0; q < 10; q++) S('metal', L / 2 - 0.5, D / 2 + 0.05, d.y - 2.9 + q * 0.29, 0.4, 0.03, 0.03, steel);
      }
    },
    /** A pitched roof: two slopes, boarded gable ends, a chimney. */
    gable(d) {
      const w = d.x1 - d.x0, l = d.z1 - d.z0, along = l >= w, S = along ? w : l, L = along ? l : w, cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2, h = Math.min(3, S * 0.34), sl = Math.hypot(S / 2 + 0.45, h), a = Math.atan2(h, S / 2 + 0.45);
      for (const s of [-1, 1]) { const R = along ? rotZ(-s * a) : G.rotYXZ(new Float32Array(9), 0, s * a, 0), o = s * (S / 4 + 0.22); strip('wood', cx + (along ? o : 0), d.y + h / 2, cz + (along ? 0 : o), along ? sl : L + 0.8, 0.12, along ? L + 0.8 : sl, [0.30, 0.27, 0.26], R); const n = Math.floor(sl / 0.34); for (let i = 0; i < n; i++) { const q = (i + 0.5) / n, p = s * (S / 2 + 0.45) * (1 - q); strip('plain', cx + (along ? p : 0), d.y + h * q + 0.075, cz + (along ? 0 : p), along ? 0.05 : L + 0.8, 0.03, along ? L + 0.8 : 0.05, [0.055, 0.05, 0.05], R); } }
      const n = 9; for (const e of [-1, 1]) for (let i = 0; i < n; i++) { const q = (i + 0.5) / n, ww = S * (1 - q); strip('wood', cx + (along ? 0 : e * (L / 2 - 0.1)), d.y + h * q, cz + (along ? e * (L / 2 - 0.1) : 0), along ? ww : 0.14, h / n + 0.01, along ? 0.14 : ww, [0.62, 0.60, 0.56]); }
      strip('brick', cx + S * 0.12, d.y + h, cz + (along ? L * 0.24 : 0), 0.7, 2.0, 0.7);
    },
    /** The face of a building: storeys of windows (dark, broken, boarded, a few still lit), doors, shop fronts, gutters. Anything that would end up inside a room or behind something solid is left out. */
    front(d) {
      const ax = d.nx !== 0, len = Math.hypot(d.x1 - d.x0, d.z1 - d.z0), sg = ax ? Math.sign(d.z1 - d.z0) : Math.sign(d.x1 - d.x0), n = [d.nx, d.nz], H = d.y1 - d.y0, sd = hash(d.x0 + d.nx * 3.7, d.z0 + d.nz * 5.1), h1 = (i, k) => hash(i * 3.1 + sd * 91, k * 7.7 + sd * 37);
      const F = (mat, u, o, y, su, so, sy, tint, uv) => strip(mat, ax ? d.x0 + n[0] * o : d.x0 + sg * u, y, ax ? d.z0 + sg * u : d.z0 + n[1] * o, ax ? so : su, sy, ax ? su : so, tint, null, uv), at = (u, o) => ax ? [d.x0 + n[0] * o, d.z0 + sg * u] : [d.x0 + sg * u, d.z0 + n[1] * o];
      const rect = (u, w, y, h) => { const c = ax ? d.z0 + sg * u : d.x0 + sg * u; return { ax, p: ax ? d.x0 : d.z0, s: ax ? d.nx : d.nz, a0: c - w / 2, a1: c + w / 2, y0: y, y1: y + h }; };
      const free = (u, w, y, h) => {
        const k = ax ? d.z0 + sg * u : d.x0 + sg * u; for (const q of d.holes || []) if (k + w / 2 > q[0] - 0.5 && k - w / 2 < q[1] + 0.5 && y + h > q[2] - 0.4 && y < q[3] + 0.5) return false;
        for (const e of [-w / 2, 0, w / 2]) for (const [o, solid] of [[0.35, true], [0.9, false]]) { const [x, z] = at(u + e, o); for (const bi of near(x, z)) { const b = boxes[bi]; if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && !b.dyn && !(b.roof && d.style === 'station') && (b.y1 > y + 0.15 && b.y0 < y + h - 0.1 && solid || b.y0 >= y + h - 0.3 && b.y0 < y + 6)) return false; } }
        { const [x, z] = at(u, 0); if (written(x, z, n[0], n[1], w / 2, y, y + h)) return false; if (escapes.some(q => overlap(rect(u, w, y, h), q))) return false; }
        const [bx, bz] = at(u, -0.3); return near(bx, bz).some(bi => { const b = boxes[bi]; return bx > b.x0 - 0.05 && bx < b.x1 + 0.05 && bz > b.z0 - 0.05 && bz < b.z1 + 0.05 && b.y0 < y + 0.3 && b.y1 > y + h - 0.2; });      // and there has to be a wall behind it
      };
      /** One plank nailed on: its middle (u, y), length, width, and how far it hangs off level. */
      const plank = (u, y, o, len, wd, a, q) => { const M = ax ? G.rotYXZ(new Float32Array(9), 0, -a * sg, 0) : rotZ(a * sg), t = [0.56 + q * 0.26, 0.45 + q * 0.21, 0.32 + q * 0.16], g = q > 0.72 ? 0.78 : 1, c = Math.cos(a), v = Math.sin(a), B = (mat, k, off, l, h, th, col) => strip(mat, ax ? d.x0 + n[0] * off : d.x0 + sg * (u + c * k), y + v * k, ax ? d.z0 + sg * (u + c * k) : d.z0 + n[1] * off, ax ? th : l, h, ax ? l : th, col, M);
        B('wood', 0, o, len, wd, 0.03, q > 0.72 ? [0.42 * g, 0.41 * g, 0.39 * g] : t); for (const e of [-1, 1]) B('metal', e * (len / 2 - 0.07), o + 0.017, 0.022, 0.022, 0.012, [0.16, 0.14, 0.13]); };
      /** Board up an opening w wide and h high whose foot is at y. Ten ways of doing it, from one plank to eight; the next opening along always gets another one (client/mapmesh.js counts them in NAILED). */
      const nail = (u, y, w, h, o) => {
        const k = (NAILED.n = (NAILED.n + 7) % 10), R = (i) => hash(u * 2.3 + i * 5.7 + sd * 61, y * 1.9 + i * 3.1 + k), j = (i, a) => (R(i) - 0.5) * 2 * a, L = w + 0.20, T = 0.028, cross = k === 0 || k === 3 || k === 5 || k === 8, cy = y + h / 2; let i = 0;
        const P = (x, v, len, a = 0, wd = 0.15 + 0.09 * R(40 + i)) => { plank(u + x, y + h * v, o + T * (cross ? i : i % 2), len, wd, a, R(60 + i)); i++; }, tilt = (b) => j(20 + i, b), lim = Math.min(0.16, 0.34 / w), flat = (v, b = lim) => P(j(i, 0.07), v, L + j(10 + i, 0.09), tilt(b));
        const diag = (s, v0 = 0.10, v1 = 0.90, f = 1) => { const a = Math.atan2(h * (v1 - v0), w * 0.94); P(0, (v0 + v1) / 2 + j(30 + i, 0.03), Math.hypot(h * (v1 - v0), w) * f, s * a); };
        if (k === 0) { diag(1); diag(-1); }                                                                    // a cross
        else if (k === 1) { flat(0.20); flat(0.47); flat(0.83); }                                               // three, none of them level
        else if (k === 2) { flat(0.10); flat(0.26); flat(0.41); flat(0.72); flat(0.90); }                       // five, with a gap to look out of
        else if (k === 3) { flat(0.78); P(-w * 0.36, 0.40, Math.min(1.25, h * 0.72), -1.36 + j(3, 0.1)); flat(0.13); }      // one has come loose and hangs from its last nail
        else if (k === 4) { const m = w > 2 ? 7 : 4; for (let q = 0; q < m; q++) P((q + 0.5) * w / m - w / 2 + j(i, 0.05), 0.5 + j(50 + q, 0.05), h * (0.94 + 0.16 * R(q + 7)), Math.PI / 2 + tilt(0.07), 0.17 + 0.08 * R(q + 3)); }      // upright
        else if (k === 5) { flat(0.14, lim * 0.5); flat(0.86, lim * 0.5); diag(R(9) < 0.5 ? 1 : -1, 0.16, 0.84); }      // a Z
        else if (k === 6) { const s = R(9) < 0.5 ? 1 : -1, a = s * Math.min(0.55, h * 0.3 / w); for (const v of [0.24, 0.50, 0.76]) P(j(i, 0.05), v, L / Math.cos(a) * 0.98, a + tilt(0.07)); }      // three, all on the slant
        else if (k === 7) { for (let q = 0; q < 8; q++) flat(0.06 + q * 0.125 + j(q, 0.015), lim * 0.45); }      // somebody meant it: eight, edge to edge
        else if (k === 8) { const a = j(1, 0.05); plank(u + j(2, 0.05), y + h * 0.42, o, w * 0.92, Math.min(h * 0.72, 1.25), a, 0.35 + R(4) * 0.3); i = 1.2; flat(0.55, lim * 1.2); }      // a sheet of plywood with a plank across it
        else { const s = R(9) < 0.5 ? 1 : -1; P(-s * w * 0.27, 0.66, w * 0.56, s * 0.16); P(s * w * 0.34, 0.60, w * 0.40, -s * 0.24); flat(0.28); flat(0.10); }      // the upper one has been smashed through, two stubs are left
        NAILED.k[k]++; { const [px, pz] = at(u, 0); NAILED.at.push([k, px, y + h / 2, pz, n[0], n[1]]); }
      };
      const TR = { apt: [0.62, 0.58, 0.52], office: [0.42, 0.43, 0.44], house: [0.72, 0.70, 0.65], dock: [0.30, 0.32, 0.33], station: [0.36, 0.38, 0.38], shop: [0.45, 0.43, 0.40] }[d.style] || [0.6, 0.57, 0.52], DK = [0.012, 0.014, 0.018];
      const opening = (u, w, y0, y1, draw) => {                                                          // planned first; drawn later only if it was let in (two faces of one wall can overlap)
        const o = { ...rect(u, w, y0, y1 - y0), id: d.x0 + '|' + d.z0 + '|' + d.nx + '|' + d.nz + '|' + u.toFixed(2) + '|' + y0.toFixed(2) };
        if (plan) { if (!openings.some(q => overlap(o, q)) && !shutOff(o)) addOpening(o); return; }
        if (!openings.some(q => q.id === o.id)) return; own = true; draw(); own = false;
      };
      const window_ = (u, y, w, h, r, o = {}) => opening(u, w + (d.style === 'house' ? 0.96 : 0.3), y - 0.12, y + h + 0.12, () => {
        const lit = r < (o.lit ?? 0.07), broken = r > 0.80, boards = r > 0.62 && r <= 0.80;
        if (lit) { F('glow', u, 0.012, y + h / 2, w, 0.02, h, r < 0.03 ? [2.3, 0.42, 0.18] : [1.5, 0.32, 0.18]); F('plain', u - w * 0.3, 0.03, y + h / 2, w * 0.26, 0.012, h, [0.22, 0.13, 0.08]); } else F('carglass', u, 0.012, y + h / 2, w, 0.02, h, broken ? DK : [0.030, 0.036, 0.044]);
        for (const e of [-1, 1]) F('wood', u + e * (w / 2 + 0.045), 0.05, y + h / 2, 0.09, 0.10, h + 0.18, TR); F('wood', u, 0.05, y + h + 0.045, w + 0.18, 0.10, 0.09, TR); F('concrete', u, 0.09, y - 0.05, w + 0.3, 0.2, 0.1, [0.72, 0.70, 0.66]);
        if (!boards && w < 2) { F('wood', u, 0.035, y + h / 2, w, 0.03, 0.045, TR); if (d.style !== 'house' || w > 1) F('wood', u, 0.032, y + h / 2, 0.04, 0.025, h, TR); } else if (!boards) for (let k = 1; k < Math.round(w / 0.9); k++) F('metal', u - w / 2 + k * w / Math.round(w / 0.9), 0.035, y + h / 2, 0.05, 0.03, h, [0.2, 0.21, 0.22]);
        if (boards) nail(u, y, w, h, 0.085);
        if (broken) for (let k = 0; k < 5; k++) F('carglass', u - w / 2 + (k + 0.5) * w / 5, 0.03, y + (k % 2 ? h - 0.14 : 0.12), w / 5 * 0.7, 0.012, 0.18 + 0.16 * h1(k, 4), [0.12, 0.15, 0.17]);
        if (d.style === 'apt' && r > 0.36 && r < 0.44) { F('plain', u, 0.22, y + 0.24, 0.62, 0.44, 0.42, [0.40, 0.40, 0.38]); for (let k = 0; k < 5; k++) F('plain', u, 0.445, y + 0.1 + k * 0.07, 0.5, 0.01, 0.03, [0.10, 0.10, 0.10]); }          // air conditioner
        if (d.style === 'house') for (const e of [-1, 1]) F('wood', u + e * (w / 2 + 0.29), 0.04, y + h / 2, 0.36, 0.05, h + 0.06, sd < 0.5 ? [0.16, 0.22, 0.20] : [0.30, 0.14, 0.11]);
        if (d.style === 'apt' && r > 0.5 && r < 0.56) F('plain', u, 0.13, y - 0.55, w * 0.62, 0.02, 1.0, [0.62, 0.60, 0.55]);                          // a bed sheet hung out for the helicopter
      });
      const door = (u, y, r) => opening(u, 1.36, y, y + 2.4, () => { const c = [[0.20, 0.08, 0.06], [0.07, 0.13, 0.10], [0.10, 0.12, 0.17], [0.16, 0.12, 0.08]][Math.floor(r * 4) % 4]; F('wood', u, 0.03, y + 1.08, 1.02, 0.05, 2.14, c); for (const [a, b] of [[-0.24, 1.55], [0.24, 1.55], [-0.24, 0.6], [0.24, 0.6]]) F('wood', u + a, 0.065, y + b, 0.34, 0.02, 0.7, c.map(v => v * 1.5)); for (const e of [-1, 1]) F('wood', u + e * 0.58, 0.06, y + 1.15, 0.13, 0.12, 2.3, TR); F('wood', u, 0.06, y + 2.3, 1.32, 0.12, 0.16, TR); F('metal', u + 0.4, 0.1, y + 1.05, 0.05, 0.06, 0.14, [0.6, 0.55, 0.4]); F('concrete', u, 0.28, y + 0.07, 1.5, 0.55, 0.14, [0.7, 0.68, 0.64]); if (r > 0.45) nail(u, y + 0.22, 1.16, 1.95, 0.135); });
      /** A striped canopy over a shop front: fixed to the wall at yt, falling 30 degrees to the street. Where a lamp post, a pillar or the like stands in its way it is made narrower, and left off if too little remains. */
      const awning = (u, yt, w, c) => {
        const D = AWNING.deep, A = AWNING.angle, out = D * Math.cos(A), dy = D * Math.sin(A), M = ax ? rotZ(-n[0] * A) : G.rotYXZ(new Float32Array(9), 0, n[1] * A, 0), gap = 0.18; let parts = [[u - w / 2, u + w / 2]];
        for (const q of inTheWay) {
          const o = ax ? [(q.x0 - d.x0) * n[0], (q.x1 - d.x0) * n[0]] : [(q.z0 - d.z0) * n[1], (q.z1 - d.z0) * n[1]], k = ax ? [(q.z0 - d.z0) * sg, (q.z1 - d.z0) * sg] : [(q.x0 - d.x0) * sg, (q.x1 - d.x0) * sg]; o.sort((a, b) => a - b); k.sort((a, b) => a - b);
          if (o[1] < 0.06 || o[0] > out + 0.25 || q.y1 < yt - dy - 0.25 || q.y0 > yt + 0.1) continue; parts = parts.flatMap(([a, b]) => k[1] + gap <= a || k[0] - gap >= b ? [[a, b]] : [[a, k[0] - gap], [k[1] + gap, b]].filter(([e, f]) => f > e));
        }
        const [a, b] = parts.sort((p, q) => q[1] - q[0] - p[1] + p[0])[0] || [0, 0]; if (b - a < Math.min(w, 1.5) - 0.01) { AWNING.off++; return; }
        const W = b - a, m = Math.max(3, Math.round(W / 0.36) | 1), P = (mat, k, o, y, su, so, sy, tint, R) => { const [x, z] = at(k, o); strip(mat, x, y, z, ax ? so : su, sy, ax ? su : so, tint, R); }, oc = 0.03 + out / 2, yc = yt - dy / 2, pale = [0.20, 0.185, 0.155], old = c.map(v => v * 0.55 + 0.012);
        for (let k = 0; k < m; k++) { const g = 0.82 + 0.3 * hash(k * 1.7 + u, sd * 13), t = (k % 2 ? pale : old).map(v => v * g), x = a + (k + 0.5) * W / m; P('plain', x, oc, yc, W / m, D, 0.025, t, M); P('plain', x, 0.03 + out, yt - dy - 0.085 - 0.02 * (k % 2), W / m, 0.02, 0.17, t); }      // the cloth, and its hem hanging straight down
        for (const e of [a + 0.03, b - 0.03]) { P('metal', e, oc, yc - 0.03, 0.03, D, 0.03, [0.2, 0.2, 0.21], M); P('metal', e, 0.03 + out / 2, yt - dy - 0.01, 0.025, out, 0.025, [0.2, 0.2, 0.21]); } P('metal', (a + b) / 2, 0.03 + out, yt - dy - 0.01, W, 0.03, 0.03, [0.2, 0.2, 0.21]);      // its frame
        const [x0, z0] = at(a, 0), [x1, z1] = at(b, 0.03 + out); AWNING.at.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0: yt - dy - 0.19, y1: yt + 0.03, ax, s: ax ? n[0] : n[1], p: ax ? d.x0 : d.z0, yt, cut: W < w - 0.05 }); inTheWay.push(AWNING.at[AWNING.at.length - 1]);          // the next one round the corner keeps clear of this one
      };
      const shop = (u, y, w, r) => opening(u, w + 0.3, y, y + 3.02, () => { const c = [[0.26, 0.06, 0.05], [0.06, 0.14, 0.20], [0.10, 0.18, 0.09], [0.28, 0.20, 0.05]][Math.floor(r * 4) % 4]; if (r > 0.5) { const m = Math.round(2.4 / 0.11); for (let k = 0; k < m; k++) F('metal', u, 0.03 + 0.012 * (k % 2), y + 0.1 + k * 0.11, w, 0.03, 0.10, [0.46, 0.47, 0.48]); } else { F('carglass', u, 0.012, y + 1.45, w, 0.02, 2.0, DK); F('wood', u, 0.05, y + 0.22, w, 0.1, 0.44, c); for (let k = 0; k <= 2; k++) F('wood', u - w / 2 + k * w / 2, 0.05, y + 1.45, 0.08, 0.09, 2.0, c); nail(u, y + 0.5, w - 0.16, 1.9, 0.115); }
        F('wood', u, 0.09, y + 2.78, w + 0.3, 0.16, 0.44, c); awning(u, y + 2.98, w, c); });
      if (d.style === 'house') { const k = Math.max(1, Math.round(len / 3)); for (let f = 0; f < 2; f++) for (let i = 0; i < k; i++) { const u = (i + 0.5) * len / k, r = h1(i, f), y = d.y0 + (f ? 3.75 : 0.95); if (free(u, 1.1, y, 1.35)) window_(u, y, 1.05, 1.35, r, { lit: 0.12 }); } F('wood', len / 2, 0.08, d.y1 - 0.1, len, 0.16, 0.2, TR); for (const e of [0.08, len - 0.08]) if (free(e, 0.1, d.y0 + 3.4, 1.5)) F('wood', e, 0.04, d.y0 + H / 2, 0.16, 0.08, H, TR); return; }
      if (d.style === 'station') {                                                                      // tiled wall, a sign band, enamel strips, lit cabin windows high up
        const k = Math.max(1, Math.round(len / 2.6)); for (const y of [1.15, 2.95]) for (let i = 0; i < k; i++) { const u = (i + 0.5) * len / k; if (free(u, 1.2, y - 0.1, 0.2)) F('plain', u, 0.02, y, len / k, 0.03, 0.12, sd < 0.5 ? [0.10, 0.17, 0.14] : [0.22, 0.09, 0.06]); }
        for (let i = 0; i < k; i++) { const u = (i + 0.5) * len / k, r = h1(i, 2); if (free(u, 1.9, 3.75, 1.5) && r > 0.35) window_(u, 3.75, 1.9, 1.35, r > 0.86 ? 0.02 : 0.3, {}); else if (r < 0.18 && free(u, 1.4, 0, 2.4)) door(u, 0, r * 5); }
        for (const [y, r2] of [[5.7, 0.09], [5.95, 0.06]]) if (free(len / 2, 0.2, y - 0.1, 0.2)) { const [a, b] = at(0, 0.16), [p, q] = at(len, 0.16); put('metal', U.cyl, [(a + p) / 2, y, (b + q) / 2], G.alignY(new Float32Array(9), p - a, 0, q - b), [r2, len, r2], [0.42, 0.36, 0.30]); } return;
      }
      if (d.style === 'dock') {
        const k = Math.max(1, Math.round(len / 5)); for (let i = 0; i < k; i++) { const u = (i + 0.5) * len / k, r = h1(i, 1); if (free(u, 3.2, 0, 3)) { const m = 26; for (let q = 0; q < m; q++) F('metal', u, 0.04 + 0.014 * (q % 2), 0.08 + q * 0.115, 3.2, 0.03, 0.105, r < 0.5 ? [0.36, 0.42, 0.44] : [0.50, 0.34, 0.22]); for (const e of [-1, 1]) F('plain', u + e * 1.68, 0.09, 1.55, 0.14, 0.18, 3.1, [0.50, 0.40, 0.06]); F('metal', u, 0.1, 3.16, 3.6, 0.22, 0.2, [0.3, 0.3, 0.3]); } else if (r > 0.6 && free(u, 1.3, 0, 2.4)) door(u, 0, r); }
        const m = Math.max(1, Math.round(len / 3.2)); for (let f = 0; f < Math.floor((H - 4.4) / 2.6); f++) for (let i = 0; i < m; i++) { const u = (i + 0.5) * len / m, y = 4.6 + f * 2.6, r = h1(i, 5 + f); if (free(u, 1.7, y, 1.1)) window_(u, y, 1.7, 1.0, r, { lit: 0.05 }); }
      } else {
        const off = d.style === 'office', gap = off ? 3.4 : 2.7, k = Math.max(1, Math.floor(len / gap)), w = off ? 2.7 : 1.15, wh = off ? 1.7 : 1.6;
        if (d.y0 < 0.5) { const g = Math.max(1, Math.round(len / 4.4)); for (let i = 0; i < g; i++) { const u = (i + 0.5) * len / g, r = h1(i, 0), wide = Math.min(3, len / g - 0.6); if (r > 0.42 && wide > 2 && free(u, wide, 0.05, 2.9)) shop(u, 0, wide, (r - 0.42) / 0.58); else if (r > 0.2 && free(u, 1.4, 0.05, 2.3)) door(u, 0, (r * 7) % 1); else if (free(u, 1.2, 1, 1.5)) window_(u, 1.0, 1.15, 1.5, 0.5 + r); } }
        for (let f = 0; f < Math.floor((H - 3.5) / 3.1 + 0.05); f++) for (let i = 0; i < k; i++) { const u = (i + 0.5) * len / k, y = d.y0 + 3.5 + f * 3.1 + 0.75; if (y + wh > d.y1 - 0.3) continue; if (free(u, w, y, wh)) window_(u, y, w, wh, h1(i, f + 1)); }
      }
      for (const [o, y, q] of [[0.10, d.y1 - 0.16, 0.3], [0.20, d.y1 - 0.02, 0.14]]) F('stone', len / 2, o, y, len, o * 2, q, TR); if (H > 6) for (const e of [0.12]) if (free(e, 0.12, d.y0 + 4, 1.5)) { const [x, z] = at(e, 0.1); put('metal', U.cyl, [x, d.y0 + H / 2, z], null, [0.055, H, 0.055], [0.36, 0.33, 0.30]); }
    },
    tree(d) {
      const h = d.h || 5.2, s = d.s || 1, x = d.x, z = d.z, r = hash(x, z), pine = d.type === 'pine';
      const variant = Math.floor(r * 4), key = (pine ? 'pine' : 'oak') + variant;
      let parts = treeCache.get(key);
      if (!parts) { parts = buildTree(variant * 0.137 + 0.05, pine ? 6 : 5.2, 1, pine); treeCache.set(key, parts); }      // 4 sculpted variants per kind, shared by every tree
      const k = s * h / (pine ? 6 : 5.2), yaw = r * 6.283, Ry = G.rotYXZ(new Float32Array(9), yaw, 0, 0), c = Math.cos(yaw), sn = Math.sin(yaw);
      for (const p of parts) {
        const px = (p.pos[0] * c + p.pos[2] * sn) * k, pz = (-p.pos[0] * sn + p.pos[2] * c) * k;
        const R = p.yaw != null ? G.rotYXZ(new Float32Array(9), yaw + p.yaw, 0, 0) : Ry;
        put(p.mat, p.mesh, [x + px, p.pos[1] * k, z + pz], R, [p.scale[0] * k, p.scale[1] * k, p.scale[2] * k], p.tint, 1);
      }
    },
    scene(d) {                                                                                         // police cars, ambulances, cabinets, bags and cans (art/scenes.py)
      const P = PROPS && PROPS[d.model]; if (!P) return; const R = yawR(d.yaw);
      ['carpaint', 'plain', 'carglass', 'glow'].forEach((m, c) => { if (P[c].length) put(m, propMesh(d.model, c, [1, 1, 1]), [d.x, d.y || 0, d.z], R, [1, 1, 1], m === 'glow' && WARM.has(d.model) ? [3.1, 1.0, 1.1] : [1, 1, 1], 1); });
    },
    car(d) {
      if (d.loose && CARS) return;                                                       // client/cars.js draws these
      const col = PAINT[d.paint || d.mat] || PAINT.rust, yaw = d.alongZ === false ? Math.PI / 2 : 0, R = yawR(yaw);
      if (CARS) {
        const h2 = hash(d.z * 3.1, d.x * 1.9), fac = h2 < 0.5 ? GREYS[Math.floor(h2 * 8) % 4] : FACTORY[d.paint || d.mat] || FACTORY.gray, flip = hash(d.x, d.z) < 0.5 ? yawR(yaw + Math.PI) : R;                                  // half of them face the other way
        ['carpaint', 'plain', 'carglass'].forEach((mat, c) => put(mat, carMesh(which(d), c, fac), [d.x, d.y || 0, d.z], flip, [1, 1, 1], [1, 1, 1])); return;
      }
      const L = (lx, ly, lz) => [d.x + R[0] * lx + R[6] * lz, ly + (d.y || 0), d.z + R[2] * lx + R[8] * lz];
      put('plain', rbox(0.95, 0.42, 2.1, 0.22), L(0, 0.57, 0), R, [1, 1, 1], col);
      put('plain', rbox(0.84, 0.3, 1.05, 0.2), L(0, 1.25, -0.15), R, [1, 1, 1], [0.1, 0.14, 0.18]);          // glass band
      put('plain', rbox(0.8, 0.05, 0.95, 0.04), L(0, 1.58, -0.15), R, [1, 1, 1], col.map(c => c * 0.9));      // roof
      put('plain', rbox(0.9, 0.06, 0.1, 0.05), L(0, 0.35, 2.05), R, [1, 1, 1], [0.12, 0.12, 0.13]);           // bumpers
      put('plain', rbox(0.9, 0.06, 0.1, 0.05), L(0, 0.35, -2.05), R, [1, 1, 1], [0.12, 0.12, 0.13]);
      for (const sx of [1, -1]) for (const sz of [1, -1]) {
        const wp = L(sx * 0.93, 0.36, sz * 1.3), WR = G.alignY(new Float32Array(9), R[0], 0, R[2]);      // axle along the car's X
        put('plain', U.cyl, wp, WR, [0.37, 0.28, 0.37], [0.05, 0.05, 0.06]);
        put('plain', U.cyl, L(sx * 1.04, 0.36, sz * 1.3), WR, [0.2, 0.05, 0.2], [0.5, 0.5, 0.52]);
      }
      for (const sx of [1, -1]) put('plain', U.sphere, L(sx * 0.6, 0.72, 2.12), R, [0.14, 0.1, 0.06], [1, 0.95, 0.7]);
      // detail: pillars, door seams + handles, mirrors, grille, lamps, plate, wheel arches, tyres with rims and lug nuts
      const dk = [0.05, 0.05, 0.06], strip = (c, sx, sy, sz, tint, rr = null) => put('plain', U.cube, c, R, [sx, sy, sz], tint);
      for (const sx of [1, -1]) for (const sz of [-1, 1]) strip(L(sx * 0.8, 1.42, -0.15 + sz * 0.98), 0.07, 0.34, 0.08, col.map(c => c * 0.8));
      for (const sx of [1, -1]) {
        for (const z of [0.55, -0.55, -1.3]) strip(L(sx * 0.955, 0.8, z), 0.015, 0.5, 0.025, dk);
        for (const z of [0.4, -0.7]) strip(L(sx * 0.97, 0.9, z), 0.025, 0.03, 0.18, [0.6, 0.6, 0.62]);
        put('plain', rbox(0.05, 0.07, 0.11, 0.03), L(sx * 1.05, 1.0, 0.62), R, [1, 1, 1], col);                       // mirror
        strip(L(sx * 0.62, 0.74, 2.14), 0.3, 0.1, 0.04, [0.85, 0.8, 0.6]);                                              // lamp lens
        put('glow', U.cube, L(sx * 0.62, 0.74, -2.14), R, [0.3, 0.09, 0.03], [0.9, 0.1, 0.08], 0.2);                  // tail lamp
        for (const sz of [1, -1]) {
          const wp = L(sx * 0.9, 0.36, sz * 1.3), WR = G.alignY(new Float32Array(9), R[0], 0, R[2]);
          put('plain', U.cyl, wp, WR, [0.46, 0.03, 0.46], [0.02, 0.02, 0.025]);                                          // arch shadow
          for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283, q = L(sx * 1.07, 0.36 + Math.sin(a) * 0.13, sz * 1.3 + Math.cos(a) * 0.13); put('plain', U.sphere, q, R, [0.025, 0.025, 0.025], [0.75, 0.75, 0.78]); }
        }
      }
      strip(L(0, 0.55, 2.18), 0.8, 0.14, 0.04, dk);                                                                       // grille
      strip(L(0, 0.55, 2.2), 0.7, 0.012, 0.03, [0.5, 0.5, 0.52]); strip(L(0, 0.6, 2.2), 0.7, 0.012, 0.03, [0.5, 0.5, 0.52]);
      strip(L(0, 0.5, -2.18), 0.34, 0.11, 0.025, [0.85, 0.85, 0.8]);                                                      // plate
      put('plain', rbox(0.9, 0.05, 0.6, 0.04), L(0, 0.92, 1.45), R, [1, 1, 1], col.map(c => c * 0.92));                  // hood crease
    },
    barrel(d) {
      const y = d.y || 0, h = d.h || 0.95, rad = 0.33, mat = d.mat || 'red';
      if (prop('barrel', [d.x, y, d.z], yawR(hash(d.x, d.z) * 6.28), PAINT[mat] || PAINT.gray, [1, h / 0.95, 1])) return;
      put(mat, U.cyl, [d.x, y + h / 2, d.z], null, [rad, h, rad], [1, 1, 1], 1);
      for (const f of [0.22, 0.78]) put('plain', U.cyl, [d.x, y + h * f, d.z], null, [rad + 0.012, 0.045, rad + 0.012], [0.15, 0.15, 0.16]);
      for (const f of [0.5, 0.36, 0.64]) put('plain', U.cyl, [d.x, y + h * f, d.z], null, [rad + 0.008, 0.02, rad + 0.008], [0.22, 0.22, 0.24]);
      put('plain', U.cyl, [d.x, y + h + 0.01, d.z], null, [rad * 0.96, 0.03, rad * 0.96], [0.2, 0.2, 0.22]);
      put('plain', U.cyl, [d.x + 0.13, y + h + 0.03, d.z], null, [0.045, 0.03, 0.045], [0.5, 0.5, 0.52]);
    },
    lamp(d) {
      const h = d.h || 5;
      if (prop('lamp', [d.x, d.y || 0, d.z], d.dx === undefined ? null : yawR(Math.atan2(-d.dz, d.dx)), undefined, [1, h / 5, 1])) return;
      put('plain', U.cyl, [d.x, h / 2, d.z], null, [0.07, h, 0.07], [0.12, 0.13, 0.14]);
      const X = d.dx ?? 1, Z = d.dz || 0; put('plain', rbox(X ? 0.5 : 0.1, 0.045, X ? 0.1 : 0.5, 0.03), [d.x + 0.45 * X, h, d.z + 0.45 * Z], null, [1, 1, 1], [0.12, 0.13, 0.14]);
      put('glow', rbox(X ? 0.18 : 0.12, 0.05, X ? 0.12 : 0.18, 0.04), [d.x + 0.85 * X, h - 0.07, d.z + 0.85 * Z], null, [1, 1, 1], [1, 0.95, 0.8]);
    },
    pipe(d) {
      const dx = d.x1 - d.x0, dy = (d.y1 ?? d.y0) - d.y0, dz = d.z1 - d.z0, len = Math.hypot(dx, dy, dz), r = d.r || 0.12;
      put(d.mat || 'metal', U.cyl, [(d.x0 + d.x1) / 2, d.y0 + dy / 2, (d.z0 + d.z1) / 2], G.alignY(new Float32Array(9), dx, dy, dz), [r, len, r], d.tint || [0.9, 0.9, 0.95], 1);
      if (d.mat !== 'wood') for (const e of [[d.x0, d.y0, d.z0], [d.x1, d.y1 ?? d.y0, d.z1]]) put('plain', U.sphere, e, null, [r * 1.15, r * 1.15, r * 1.15], [0.2, 0.2, 0.22]);
    },
    cyl(d) {
      const mat = d.mat || 'concrete', col = ['marble', 'stone', 'concrete', 'brick'].includes(mat) && !d.cone && d.h > 2.4 && d.r < 1.4 && d.r > 0.2;
      if (col) {                                                                         // classical column: tapered shaft, plinth, torus rings, flared capital with abacus
        const y0 = d.y, r = d.r, h = d.h, tp = d.tint || [1, 1, 1];
        put(mat, frustum(0.93, 1, 20), [d.x, y0 + h / 2, d.z], null, [r, h, r], tp, d.uv || 2);
        put(mat, rbox(r * 1.32, 0.17, r * 1.32, 0.05), [d.x, y0 + 0.17, d.z], null, [1, 1, 1], tp, 1);
        put(mat, frustum(1.0, 1.25, 20), [d.x, y0 + 0.5, d.z], null, [r, 0.26, r], tp, 1);
        for (const yy of [y0 + 0.4, y0 + h - 0.38]) put(mat, U.cyl, [d.x, yy, d.z], null, [r * 1.12, 0.07, r * 1.12], tp, 1);
        put(mat, frustum(1.55, 0.95, 20), [d.x, y0 + h - 0.16, d.z], null, [r, 0.3, r], tp, 1);
        put(mat, rbox(r * 1.5, 0.06, r * 1.5, 0.03), [d.x, y0 + h - 0.0, d.z], null, [1, 1, 1], tp, 1);
        return;
      }
      put(mat, d.cone ? U.cone : U.cyl, [d.x, d.y + d.h / 2, d.z], null, [d.r, d.h, d.r], d.tint || [1, 1, 1], d.uv || 2);
    },
    sphere(d) { put(d.mat || 'plain', U.sphere, [d.x, d.y, d.z], null, [d.r, d.r * (d.sy || 1), d.r], d.tint || [1, 1, 1], d.uv || 1); },
    rbox(d) {
      if (d.model && setPiece(d)) return;
      const hx = (d.x1 - d.x0) / 2, hy = (d.y1 - d.y0) / 2, hz = (d.z1 - d.z0) / 2;
      put(d.mat || 'plain', rbox(hx, hy, hz, d.r ?? 0.2, CELL), [(d.x0 + d.x1) / 2, (d.y0 + d.y1) / 2, (d.z0 + d.z1) / 2], d.yaw ? yawR(d.yaw) : null, [1, 1, 1], d.tint || [1, 1, 1], d.uv || 0.5);
    },
    hay(d) {
      put('hay', U.cyl, [d.x, 0.7, d.z], G.alignY(new Float32Array(9), d.alongX === false ? 0 : 1, 0, d.alongX === false ? 1 : 0), [0.7, 1.5, 0.7], [1, 1, 1], 1);
    },
    tractor(d) {
      const s = d.dir || 1, x = d.x, z = d.z, green = [0.18, 0.42, 0.2], dark = [0.06, 0.06, 0.07];
      put('plain', rbox(2.25, 0.62, 1.1, 0.35), [x, 0.95, z], null, [1, 1, 1], green);                           // hood + engine
      put('plain', rbox(0.9, 0.55, 0.95, 0.15), [x + s * 0.8, 1.95, z], null, [1, 1, 1], [0.1, 0.14, 0.17]);     // cab glass
      put('plain', rbox(0.95, 0.06, 1.0, 0.04), [x + s * 0.8, 2.52, z], null, [1, 1, 1], green);                  // cab roof
      for (const sz of [1, -1]) {
        put('plain', U.cyl, [x + s * 1.3, 0.85, z + sz * 1.25], G.alignY(new Float32Array(9), 0, 0, 1), [0.85, 0.5, 0.85], dark);
        put('plain', U.cyl, [x + s * 1.3, 0.85, z + sz * 1.55], G.alignY(new Float32Array(9), 0, 0, 1), [0.4, 0.08, 0.4], [0.7, 0.55, 0.15]);
        put('plain', U.cyl, [x - s * 1.6, 0.5, z + sz * 1.0], G.alignY(new Float32Array(9), 0, 0, 1), [0.5, 0.34, 0.5], dark);
      }
      put('plain', U.cyl, [x - s * 1.7, 1.55, z], null, [0.07, 0.8, 0.07], [0.1, 0.1, 0.1]);                      // exhaust
      // detail: grille bars, headlamps, cab pillars, seat, steering wheel, rear-wheel lugs, hubs, wing guards
      for (let k = 0; k < 6; k++) put('plain', U.cube, [x + s * 2.27, 0.78 + k * 0.1, z], null, [0.03, 0.05, 1.5], [0.08, 0.1, 0.08]);
      for (const sz of [1, -1]) {
        put('glow', U.sphere, [x + s * 2.3, 1.1, z + sz * 0.7], null, [0.09, 0.09, 0.09], [1, 0.95, 0.7], 0.2);
        for (const sx of [-1, 1]) put('plain', U.cube, [x + s * (0.8 + sx * 0.42), 2.05, z + sz * 0.85], null, [0.06, 0.6, 0.06], green.map(c => c * 0.8));
        put('plain', rbox(0.5, 0.05, 0.28, 0.03), [x - s * 1.6, 0.98, z + sz * 1.0], null, [1, 1, 1], green.map(c => c * 0.9));      // rear wing guard
        for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283; put('plain', U.cube, [x - s * 1.6 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5, z + sz * 1.0], G.rotYXZ(new Float32Array(9), 0, 0, a), [0.08, 0.06, 0.32], dark); }
        for (const [px, py, r2] of [[x + s * 1.3, 0.85, 0.2], [x - s * 1.6, 0.5, 0.15]]) put('plain', U.cyl, [px, py, z + sz * (r2 > 0.18 ? 1.62 : 1.2)], G.alignY(new Float32Array(9), 0, 0, 1), [r2, 0.04, r2], [0.3, 0.3, 0.32]);
      }
      put('plain', rbox(0.2, 0.05, 0.2, 0.03), [x + s * 0.5, 1.45, z], null, [1, 1, 1], [0.08, 0.08, 0.09]);                // seat
      put('plain', U.cyl, [x + s * 1.15, 1.45, z], G.rotYXZ(new Float32Array(9), 0, 0.4, 0), [0.17, 0.02, 0.17], [0.1, 0.1, 0.11]);   // steering wheel
    },
    heli(d) {                                                           // downed helicopter around the collision boxes at the crater
      const x = d.x, z = d.z, olive = [0.30, 0.34, 0.22], dark = [0.09, 0.09, 0.1];
      put('plain', rbox(4.05, 1.25, 1.5, 0.9), [x - 2, 1.35, z], null, [1, 1, 1], olive);                        // fuselage
      put('plain', rbox(1.6, 0.32, 0.95, 0.3), [x - 1.2, 2.72, z], null, [1, 1, 1], olive.map(c => c * 0.8));    // engine cowling
      put('plain', rbox(0.85, 0.85, 1.1, 0.55), [x - 6.85, 1.0, z], null, [1, 1, 1], [0.1, 0.15, 0.19]);         // cockpit glass
      put('plain', rbox(1.2, 0.05, 1.52, 0.04), [x - 3.2, 1.6, z], null, [1, 1, 1], dark);                        // door seam band
      put('plain', frustum(0.2, 0.5), [x + 6.5, 2.5, z], G.alignY(new Float32Array(9), 1, 0, 0), [1, 9, 1], olive);                       // tail boom
      put('plain', rbox(0.1, 1.2, 0.45, 0.08), [x + 10.8, 3.7, z], G.rotYXZ(new Float32Array(9), 0, 0, 0.35), [1, 1, 1], olive);          // fin
      put('plain', U.cyl, [x - 2, 3.0, z], null, [0.22, 0.5, 0.22], dark);                                                                 // rotor hub
      [[0.35, 0], [2.45, 1], [4.55, 2]].forEach(([ang, i]) => {
        const len = 6.0, R = G.rotYXZ(new Float32Array(9), ang, 0, 0.12 * (i - 1));
        put('plain', rbox(0.2, 0.035, len / 2, 0.03), [x - 2 + Math.sin(ang) * len / 2, 3.1 - 0.1 * i, z + Math.cos(ang) * len / 2], R, [1, 1, 1], dark);
      });
      for (const sz of [1, -1]) {
        put('plain', U.cyl, [x - 2.2, 0.22, z + sz * 1.15], G.alignY(new Float32Array(9), 1, 0, 0), [0.09, 4.4, 0.09], dark);                // skids
        for (const px of [-3.6, -0.8]) put('plain', U.cyl, [x + px, 0.62, z + sz * 1.15], null, [0.06, 0.8, 0.06], dark);
      }
    },
  };
  // a fire escape has its strip of wall to itself, from its lowest landing to the roof
  const escapes = (map.decor || []).filter(d => d.k === 'balcony').map(d => { const ax = Math.abs(d.hx - d.cx) > Math.abs(d.hz - d.cz), c = ax ? d.cz : d.cx, s = Math.sign(ax ? d.cx - d.hx : d.cz - d.hz); return { ax, p: ax ? d.hx : d.hz, s, a0: c - d.len / 2 - 0.1, a1: c + d.len / 2 + 0.1, y0: d.y - 0.7, y1: d.up ? d.top : d.y + d.h + 0.3 }; });
  plan = true; for (const d of map.decor || []) if (d.k === 'front') DECOR.front(d); plan = false; clearShops();
  for (const q of map.notes || []) if (q.kind === 'paint') { const ax = Math.abs(q.nx) > 0.5, c = ax ? q.z : q.x, o = { ax, p: ax ? q.x : q.z, s: Math.sign(ax ? q.nx : q.nz), a0: c - 1.35, a1: c + 1.35, y0: q.y - 0.25, y1: q.y + 0.95 }, k = wallKey(o.ax, o.p); (byWall.get(k) || byWall.set(k, []).get(k)).push(o); }      // trim keeps clear of what survivors painted on the walls, too
  trimBoxes();
  for (const d of map.decor || []) { own = d.k === 'balcony'; kind = d.k; DECOR[d.k]?.(d); own = false; } kind = 'clutter';
  scatterClutter(map, { put, prop, written, openAt, rbox: (hx, hy, hz, r) => cached(`cb${hx.toFixed(3)},${hy.toFixed(3)},${hz.toFixed(3)},${r.toFixed(3)}`, () => G.genRBox(hx, hy, hz, r, 1e9, true)), frustum, U, boxes, near });

  if (probe) probe(openings, seen);
  for (const k of Object.keys(groups)) groups[k] = groups[k].done();
  return groups;
}
