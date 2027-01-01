// More of what the streets run through: places people lived, shopped, were nursed and were turned away. Lane coordinates as in campaign.js, one 56 m lane each;
// f = 1 or -1 mirrors one. Floors upstairs are at FL. o: the chapter's materials (see middle()).
export const FL = 2.9, TOP = 5.85, PORCH = 3.1;
/** A thin post: scenery only, so nothing gets caught on it. */
export function post(L, l, u, v, h, r = 0.06, mat = 'metal') { const [x, z] = L.pt(l, u, v); L.mb.deco({ k: 'pipe', x0: x, y0: 0, z0: z, x1: x, y1: h, z1: z, r, mat }); }
/** A porch: posts and a roof under the bedroom windows. Survivors can't get up on it. */
export function porch(L, l, u, v, w, d, posts) { L.box(l, u, v, w, d, PORCH - 0.2, PORCH, 'wood'); for (const [a, b] of posts) post(L, l, a, b, PORCH - 0.2, 0.09, 'wood'); const r = L.lrect(l, u - w / 2, u + w / 2, v - d / 2, v + d / 2); L.clips.push({ x0: r[0] - 0.35, x1: r[1] + 0.35, z0: r[2] - 0.35, z1: r[3] + 0.35, y0: PORCH - 0.2, y1: PORCH + 5 }); }
const LW = 6.5;
/** What a story prop fills, if it is in the way: [across its front, deep, high]. */
const SOLID = { dinner: [1.5, 0.8, 0.76], sofa: [2, 0.85, 0.5], tv: [1.15, 0.4, 0.42], fridge: [0.7, 0.62, 1.74], shelves: [1.22, 0.4, 1.9], desk: [1.45, 0.7, 0.76], cot: [0.7, 1.9, 0.45], news: [0.48, 0.42, 1.13], radio: [0.62, 0.42, 0.64], barrier: [1.8, 0.3, 1.05],
  stall: [3.4, 2.1, 2.9], booth: [1.6, 1.6, 2.9], bumper: [1.3, 1.85, 0.9], boatride: [1.25, 3.3, 0.95], striker: [1.1, 0.95, 2.4], popcorn: [0.95, 0.7, 1.9], speakers: [1.05, 0.85, 3.4], drums: [1.7, 1.3, 0.9], hay: [2.5, 1.1, 1.38], vending: [0.95, 0.8, 1.85], coastercar: [1.2, 2.3, 1.1],
  acunit: [2.4, 1.4, 1.36], tank: [2.1, 2.1, 2.2], skylight: [2.4, 1.6, 0.8], hbed: [1, 2.1, 0.72], scaffold: [3.1, 1.3, 4.4] };
/** A story prop (art/story.py) at (u, v) with its front towards (du, dv), standing at height y. Squarely placed ones that fill space are solid. */
export function put(L, name, l, u, v, du = 0, dv = -1, y = 0, tilt = 0) {
  const [x, z] = L.pt(l, u, v), [a, b] = L.pt(l, u + du, v + dv); L.mb.deco({ k: 'scene', model: name, x, z, y, yaw: Math.atan2(a - x, b - z) + tilt }); const s = SOLID[name]; if (!s) return;
  const across = Math.abs(dv) > Math.abs(du); L.box(l, u, v, across ? s[0] : s[1], across ? s[1] : s[0], y, y + s[2], 'wood', { vis: false });
}
export const G = (f, a, b) => f > 0 ? [a, b] : [-b, -a];
/** A wall from floor y0 to y1, along or across, with gaps that are doorways 2.3 m high. */
export function wallAt(L, l, along, at, a, b, y0, y1, mat, gaps = [], t = 0.35) {
  const put1 = (p, q, lo, hi) => { if (q - p < 0.02 || hi - lo < 0.02) return; if (along) L.box(l, at, (p + q) / 2, t, q - p, lo, hi, mat); else L.box(l, (p + q) / 2, at, q - p, t, lo, hi, mat); };
  let cur = a; for (const [p, q] of [...gaps].sort((m, n) => m[0] - n[0])) { put1(cur, p, y0, y1); put1(p, q, y0 + 2.3, y1); cur = q; } put1(cur, b, y0, y1);
}
/** A flight of steps between two heights, solid underneath. It climbs from v0 to v1 (either way round). */
export function stairs(L, l, u, w, v0, v1, y0, y1, mat = 'wood', base = 0) { const n = Math.round((y1 - y0) / 0.29), d = (v1 - v0) / n; for (let i = 0; i < n; i++) L.box(l, u, v0 + d * (i + 0.5), w, Math.abs(d), base, y0 + (y1 - y0) * (i + 1) / n, mat, { st: true }); }
/** A handrail on an upper floor: it can be shot over and through, and jumped, but nobody walks off by accident. */
export function rail(L, l, along, at, a, b, y, mat = 'metal') {
  const bx = (p, q, t, y0, y1, m, x) => along ? L.box(l, at, (p + q) / 2, t, q - p, y0, y1, m, x) : L.box(l, (p + q) / 2, at, q - p, t, y0, y1, m, x); if (b < a) [a, b] = [b, a];
  bx(a, b, 0.07, y + 0.95, y + 1.02, mat); bx(a, b, 0.05, y + 0.5, y + 0.54, mat); bx(a, b, 0.1, y, y + 1.0, mat, { vis: false, clip: true }); const n = Math.max(1, Math.round((b - a) / 1.6)); for (let i = 0; i <= n; i++) { const q = a + (b - a) * i / n; bx(q - 0.03, q + 0.03, 0.06, y, y + 0.96, mat); }
}
const S2 = (L, l, u, v, w, d, y, mat = 'concrete') => L.box(l, u, v, w, d, y - 0.25, y, mat);                                            // an upper floor
export const MORE = {
  /** Two storeys of shops round an open hall. The ceiling has come down across the ground floor, so the way on is up one of two flights and along a gallery; one flight is barricaded each run. */
  arcade(L, l, f, o) {
    const U = (u) => u * f, GV = [19, 37.2], id = 'bar' + l, W = o.open ? 'wall' : o.inner;
    for (const v of [8, 48]) { wallAt(L, l, false, v, -LW, LW, 0, TOP + 0.35, o.wall, [[-2, 2]], 0.6); L.front(l, 'v', v, v === 8 ? -1 : 1, -LW, LW, 0, o.open ? 9.7 : TOP, o.open ? 'shop' : o.style, { solid: o.open ? TOP + 0.35 : 0, mat: o.wall }); } L.roof(l, -LW, LW, 8, 48, TOP, o.roof);
    for (const s of [-1, 1]) {
      S2(L, l, s * 4.9, (GV[0] + GV[1]) / 2, 3.2, GV[1] - GV[0], FL); stairs(L, l, s * 4.9, 3.2, 13.8, 19, 0, FL, 'marble'); stairs(L, l, s * 4.9, 3.2, 42.4, 37.2, 0, FL, 'marble');
      wallAt(L, l, true, s * 3.24, 14.4, 19, 0, FL + 1, W, [], 0.14); wallAt(L, l, true, s * 3.24, 37.2, 41.8, 0, FL + 1, W, [], 0.14); rail(L, l, true, s * 3.35, 19, 32, FL); rail(L, l, true, s * 3.35, 34, 37.2, FL);
      for (const v of [22, 30.6]) L.box(l, s * 3.34, v, 0.3, 0.3, 0, TOP, 'marble');
      L.dynBox(id + (s < 0 ? 'a' : 'b'), 'barricade', l, s * 4.9, 13.2, 3.3, 0.9, 3, 'wood');
    } L.routes.push([id + 'a', id + 'b']);
    S2(L, l, 0, 33, 6.9, 2, FL); for (const v of [32.05, 33.95]) rail(L, l, false, v, -3.3, 3.3, FL);                                             // the bridge between the galleries
    L.box(l, 0, 28, 13, 2.6, 0, FL - 0.25, o.inner); for (const [u, v, w, d, h] of [[-1.6, 26.2, 2.6, 1.4, 1.5], [1.9, 26, 2, 1.2, 1.1], [1.2, 30, 2.8, 1.6, 1.4], [-2, 29.9, 1.8, 1.4, 1], [0.6, 28, 3, 2, FL + 0.15]]) L.box(l, U(u), v, w, d, 0, h, o.inner);      // what came down
    L.perch(l, U(-1.6), 28, FL - 0.25, [[U(-1.6), 24.6], [U(-1.6), 31.4]]); L.perch(l, U(-4), 9, TOP + 0.35, [[U(-4), 6.6]]); L.perch(l, U(4), 47, TOP + 0.35, [[U(4), 49.4]]);
    for (const [u, v, y] of [[-5.9, 21.4, FL], [-5.9, 24, FL], [5.9, 23, FL], [5.9, 35.4, FL], [-5.9, 23, 0], [5.9, 21, 0], [5.9, 33.4, 0]]) put(L, 'shelves', l, U(u), v, u > 0 ? -f : f, 0, y);
    put(L, 'spilled', l, U(1), 22, 0, -1); put(L, 'cart', l, U(-1.4), 12, 0.4, 1); put(L, 'cart', l, U(1.6), 36, 1, 0.3); put(L, 'suitcases', l, U(-5.4), 30.4, f, 0, FL); put(L, 'camp', l, U(5.2), 28.6, -f, 0, FL); put(L, 'bodybag', l, U(4.8), 25.6, 0.1, 1, FL); put(L, 'stroller', l, U(-4.4), 26.6, 0.3, 1, FL); put(L, 'chairdown', l, U(1.8), 43.6, 1, 0); put(L, 'news', l, U(-2.6), 45.6, 0, -1); put(L, 'memorial', l, U(0), 39.6, 0, -1);
    L.bulb(l, 0, 11, 5.2, o.cold, 10, 1); L.bulb(l, 0, 21, 5.3, o.cold, 11); L.bulb(l, U(-4.9), 28, 5.3, o.warm, 7, 1); L.bulb(l, U(4.9), 24, 5.3, o.warm, 7); L.bulb(l, 0, 34, 5.3, [1, 0.4, 0.25], 9, 1); L.bulb(l, 0, 44, 5.2, o.cold, 10); L.bulb(l, U(5), 35, 2.3, o.warm, 5, 1);
    L.item(l, U(-5.4), 33, ['medkit', 'pills'], false, FL); L.item(l, U(5.4), 31.4, ['pipe', 'molotov', 'bile'], false, FL); L.item(l, U(-5.4), 25.4, ['pills', 'bile'], false, FL); L.item(l, U(2.4), 23.6, ['molotov', 'pipe']); L.item(l, U(-5.4), 35, ['pills', 'medkit']); L.item(l, U(5), 45, ['ammo']); L.item(l, U(-5.7), 45, ['medkit', 'pills']);
    L.ext(l, U(3), 10.6, f); L.ext(l, U(-3), 46, -f); L.oil(l, U(5.9), 11); L.oil(l, U(-2.7), 21); L.oil(l, U(-5.9), 6); L.oil(l, U(2.5), 46.4);
    L.tale(l, U(-4), 28.6, -f, 0, 'note', FL); L.tale(l, U(4), 26.8, f, 0, 'note', FL); L.tale(l, U(2), 24.4, 0, 1, 'paint'); L.tale(l, U(4), 46, f, 0, 'flyer');
    if (o.open) { L.balconyAt(l, U(-4.3), 8, -1, FL + 0.6); o.lamp(L, l, U(5.8), 4); }
  },
  /** A parking deck: the ground level is walled off half way, so it is up the ramp, over the open top floor and down the far side. */
  parkade(L, l, f, o) {
    const U = (u) => u * f, D = 3.19, G2 = (a, b) => G(f, a, b), wreck = ['blue', 'rust', 'olive', 'red'];
    stairs(L, l, U(4.4), 4.1, 6.4, 13.6, 0, D, 'concrete'); stairs(L, l, U(-4.4), 4.1, 47.2, 40, 0, D, 'concrete'); S2(L, l, 0, 26.8, 13, 26.4, D);
    wallAt(L, l, false, 30, -LW, LW, 0, D - 0.25, 'concrete', [], 0.5); for (const v of [17, 23, 35.4]) for (const u of [-3.1, 1.1]) L.box(l, U(u), v, 0.6, 0.6, 0, D - 0.25, 'concrete');
    for (const [v, s] of [[13.7, 1], [39.9, -1]]) { const [a, b] = s > 0 ? G2(-LW, 2.35) : G2(-2.35, LW); L.box(l, (a + b) / 2, v, b - a, 0.25, D, D + 0.95, 'concrete'); }
    for (const [s, a, b] of [[1, 9.8, 13.6], [-1, 40, 43.8]]) L.box(l, U(s * 2.28), (a + b) / 2, 0.16, b - a, 0, D + 0.4, 'concrete');
    const car = (u, v, along, k, y) => o.open ? L.car(l, U(u), v, along, wreck[k], y) : (y ? L.box(l, U(u), v, 2.2, 1.6, y, y + 1.3, 'crate') : L.block(l, U(u), v, 2.5, 3, 1.95, 'rust', null, 'generator'));
    car(-4.3, 17.4, false, 0, D); car(4.3, 22, false, 1, D); car(-4.3, 27.4, false, 2, D); car(4.2, 33.4, false, 3, D); car(0.4, 30.6, true, 1, D); car(-4.2, 19.6, true, 3, 0); car(4.3, 26, false, 0, 0); car(4.2, 37, false, 2, 0);
    if (o.open) { L.lamp(l, U(5.9), 27.4, 4.2, [1, 0.74, 0.44], 14, D); L.lamp(l, U(-5.9), 36.4, 4.2, [1, 0.74, 0.44], 13, D); L.lamp(l, U(-5.8), 15.4, 4.2, [1, 0.6, 0.35], 11, D); } else for (const v of [18, 28, 37]) L.bulb(l, U(v === 28 ? 3 : -3), v, 6, o.cold, 12, v === 28 ? 1 : 0);
    L.fire(l, U(1.6), 25.4, D); L.bulb(l, U(-2), 12, 2.6, o.cold, 8, 1); L.bulb(l, U(3), 21, 2.6, [1, 0.35, 0.2], 7, 1); L.bulb(l, U(2), 34, 2.6, o.cold, 7, 1); L.bulb(l, U(3), 44, 4, o.warm, 10);
    put(L, 'camp', l, U(-4.8), 33, f, 0, D); put(L, 'suitcases', l, U(-5.4), 31, f, 0, D); put(L, 'bodybag', l, U(2.4), 17.4, 0.3, 1, D); put(L, 'radio', l, U(5.8), 30, -f, 0, D); put(L, 'barrier', l, U(-1.6), 36.8, 0, -1, D); put(L, 'cart', l, U(-1.4), 7, 0.4, 1); put(L, 'evac', l, U(0.6), 4.4, 0, -1); put(L, 'spilled', l, U(-1.6), 26, 0, -1, D);
    L.item(l, U(-5.6), 24.2, ['medkit', 'pills'], false, D); L.item(l, U(5.6), 36.6, ['pipe', 'molotov', 'bile'], false, D); L.item(l, U(5.6), 18.6, ['pills', 'bile'], false, D); L.item(l, U(5.6), 28.6, ['molotov', 'pipe']); L.item(l, U(-5.6), 27.4, ['pills', 'medkit']); L.item(l, U(-5.6), 34, ['medkit']); L.item(l, U(5.4), 45, ['ammo']);
    L.oil(l, U(-5.9), 11.4); L.oil(l, U(0.6), 20); L.oil(l, U(5.9), 48.6); L.ext(l, U(-4), 14.6, -f); L.ext(l, U(4), 41.6, f);
    L.tale(l, U(-3), 22.4, -f, 0, 'note', D); L.tale(l, U(3), 25, f, 0, 'paint', D); L.tale(l, U(-2), 28, 0, 1, 'note'); L.tale(l, U(3), 47.4, f, 0, 'flyer');
    L.perch(l, U(-4), 13.7, D + 0.95, [[U(-4), 11.6]]); L.perch(l, U(4), 39.9, D + 0.95, [[U(4), 42.2]]);
  },
  /** Over the roofs: up through a burnt-out house, across planks over an alley, and down through the shell of the next. Whoever falls has to find the way out through the cellar passage. */
  rooftops(L, l, f, o) {
    const U = (u) => u * f, R = o.open ? 5.8 : 4.36, TW = o.open ? 7.2 : 6.4, M = o.wall, two = (s) => U(4.4 * s), fill = (a, b, v0, v1, y0, y1, m = M) => { const [p, q] = G(f, a, b); L.box(l, (p + q) / 2, (v0 + v1) / 2, q - p, v1 - v0, y0, y1, m); };
    wallAt(L, l, false, 8, -LW, LW, 0, TW, M, [[-1.7, 1.7]], 0.6); L.front(l, 'v', 8, -1, -LW, LW, 0, TW, o.style, { mat: M }); L.front(l, 'v', 28.02, 1, -LW, LW, 0, R, o.style); L.front(l, 'v', 32.98, -1, -LW, LW, 0, R, o.style, { holes: undefined });
    stairs(L, l, two(1), 4.1, 9.6, 14.6, 0, FL); fill(-LW, LW, 14.6, 28, 0, FL); stairs(L, l, two(-1), 4.1, 19.4, 24.4, FL, R, 'wood', FL); fill(-2.35, LW, 19.4, 24.4, FL, R); fill(-LW, LW, 24.4, 28, FL, R);                     // the first house
    L.box(l, 0, 30.5, 2, 5.9, R - 0.12, R, 'wood'); for (const s of [-1, 1]) L.box(l, s * 0.8, 30.5, 0.16, 5.9, R - 0.3, R - 0.12, 'wood');                                                                                       // the planks
    for (const s of [-1, 1]) { const a = s > 0 ? 1.2 : -LW, b = s > 0 ? LW : -1.2; fill(a, b, 33, 37, 0, R); } fill(-1.2, 1.2, 33, 37, 2.35, R);                                                                                  // the second
    stairs(L, l, two(-1), 4.1, 42, 37, FL, R, 'wood', 0); fill(1.2, LW, 37, 42, 0, R); fill(-2.35, -1.2, 37, 42, 0, R); fill(-1.2, 1.2, 37, 42, 2.35, R); fill(-LW, -1.2, 42, 44.4, 0, FL); fill(1.2, LW, 42, 44.4, 0, FL); fill(-1.2, 1.2, 42, 44.4, 2.35, FL); stairs(L, l, two(1), 4.1, 49.4, 44.4, 0, FL);
    rail(L, l, false, 44.35, U(-LW), U(2.3), FL); rail(L, l, false, 27.95, ...G(f, 1.05, LW), R); rail(L, l, false, 27.95, ...G(f, -LW, -1.05), R); rail(L, l, false, 33.05, ...G(f, 1.05, LW), R); rail(L, l, false, 33.05, ...G(f, -LW, -1.05), R); rail(L, l, true, U(-2.3), 19.4, 24.2, R); rail(L, l, true, U(-2.3), 37.2, 42, R); rail(L, l, false, 41.95, U(-2.3), U(LW), R);
    put(L, 'bed', l, U(4.8), 17.6, f, 0, FL); put(L, 'chairdown', l, U(1.4), 16.4, 1, 0, FL); put(L, 'sofa', l, U(-5.8), 11.6, f, 0); put(L, 'spilled', l, U(-3.4), 12.6, 0, -1); put(L, 'camp', l, U(4.6), 25.8, 0, -1, R); put(L, 'evac', l, U(-3.6), 26.6, 0, -1, R); put(L, 'suitcases', l, U(4.6), 35.2, -f, 0, R); put(L, 'radio', l, U(5.8), 39, -f, 0, R); put(L, 'memorial', l, U(3.2), 40.2, 0, -1, R); put(L, 'bodybag', l, U(-4.6), 30.4, 1, 0.2); put(L, 'bodybag', l, U(3.8), 31, 1, -0.2); put(L, 'backpack', l, U(-2.8), 29.4, 0, 1); put(L, 'bike', l, U(-4.8), 47.6, 0, 1);
    L.fire(l, U(2.6), 26.6, R); L.bulb(l, U(-3), 11, 2.6, o.warm, 8, 1); L.bulb(l, U(2.6), 17, 5, [1, 0.5, 0.25], 8, 1); L.bulb(l, U(4), 30.5, 2.4, [1, 0.35, 0.2], 8, 1); L.bulb(l, U(4), 36.4, R + 2, o.cold, 12); L.bulb(l, 0, 39, 2, o.cold, 5, 1); L.bulb(l, U(-3), 46.8, 4.4, o.warm, 10); if (o.open) o.lamp(L, l, U(-5.8), 5); else L.bulb(l, U(-3), 23, R + 1.9, o.cold, 11, 1);
    L.item(l, U(-5.6), 13.8, ['pills', 'medkit']); L.item(l, U(-5.4), 16.4, ['pipe', 'molotov', 'bile'], false, FL); L.item(l, U(5.4), 21.4, ['medkit', 'pills'], false, R); L.item(l, U(-5.4), 35, ['molotov', 'pipe'], false, R); L.item(l, U(5.6), 29.4, ['bile', 'pills']); L.item(l, U(-5.6), 32, ['medkit', 'pills']); L.item(l, U(-5.4), 46.4, ['ammo']); L.item(l, U(0.4), 40, ['pills', 'pipe'], false, R);
    L.oil(l, U(-5.9), 9.4); L.oil(l, U(5.9), 32.4); L.oil(l, U(5.9), 6.4); L.ext(l, U(-3), 10.4, -f); L.ext(l, U(-3), 46, 0, -1);
    L.tale(l, U(-4), 12.6, -f, 0); L.tale(l, U(4), 16.6, f, 0, 'note', FL); L.tale(l, U(4), 23, f, 0, 'paint', R); L.tale(l, U(4), 37.6, f, 0, 'note', R); L.tale(l, U(3.6), 31, 0, 1, 'paint'); L.tale(l, U(4.6), 50.6, f, 0, 'flyer');
    L.perch(l, U(-4.6), 27, R, [[U(-4.6), 29.4]]); L.perch(l, U(4.6), 34, R, [[U(4.6), 31.6]]); if (o.open) L.perch(l, U(-4), 8, 7.2, [[U(-4), 5.8]]);
  },
  /** Containers for a bridge: the yard is stacked shut, so it is up the crates, along the tops, over a gangway and down the other side. */
  stacks(L, l, f, o) {
    const U = (u) => u * f, H = 2.6, box = ['blue', 'rust', 'red', 'olive'], K = (u, v, k, y = 0) => { L.block(l, U(u), v, 5.4, 2.5, H + y, box[k % 4]); };
    const steps = (u, v0, v1) => { for (let i = 0; i < 5; i++) L.box(l, U(u), v0 + (v1 - v0) / 5 * (i + 0.5), 3.6, Math.abs(v1 - v0) / 5, 0, 0.52 * (i + 1), 'crate', { st: true }); };
    steps(4.2, 7.9, 12.4); for (let i = 0; i < 4; i++) K(3.6, 13.65 + i * 2.5, i); for (let i = 0; i < 6; i++) K(-3.6, 21.65 + i * 2.5, i + 1); steps(-4.2, 39.9, 35.4);
    L.box(l, 0, 21.4, 2.2, 2, H - 0.12, H, 'metal'); for (const v of [20.42, 22.38]) rail(L, l, false, v, -1, 1, H);                                                                                                                     // the gangway
    K(3.6, 23.85, 1, 2.6); L.box(l, U(-0.05), 23.85, 1.9, 2.4, 0, 4.4, 'crate'); L.box(l, U(-1.2), 25.8, 0.1, 1.4, H, H + 1, 'wood');
    L.car(l, U(-4), 11, true, 'rust'); L.block(l, U(4.2), 31, 2.1, 3, 1.4, 'olive', null, 'dumpster'); L.box(l, U(3.4), 37.4, 3.4, 0.8, 0, 1.1, 'sand'); L.box(l, U(-3.4), 45, 3.4, 0.8, 0, 1.1, 'sand'); L.box(l, U(-4.4), 29, 1.2, 1.2, H, H + 1.1, 'crate'); L.box(l, U(4.6), 17, 1.2, 1.4, H, H + 1.1, 'crate');
    o.lamp(L, l, U(-5.9), 7); o.lamp(L, l, U(5.9), 27); o.lamp(L, l, U(5.8), 43); o.lamp(L, l, U(-5.9), 41.4); L.fire(l, U(1.4), 40.4); L.bulb(l, 0, 17, 2.2, [1, 0.35, 0.2], 7, 1); L.bulb(l, U(-3.6), 27, 6, o.cold, 10, 1);
    put(L, 'camp', l, U(3), 19.6, 0, -1, H); put(L, 'backpack', l, U(1.8), 14, 0, 1, H); put(L, 'radio', l, U(-5.8), 32, f, 0, H); put(L, 'bodybag', l, U(-3), 25.4, 0.2, 1, H); put(L, 'suitcases', l, U(4.4), 35, -f, 0); put(L, 'spilled', l, U(2), 29, 0, -1); put(L, 'evac', l, U(-0.6), 5.6, 0, -1); put(L, 'news', l, U(6), 47, -f, 0);
    L.item(l, U(-5.6), 16.4, ['medkit', 'pills']); L.item(l, U(5.6), 14.6, ['pipe', 'molotov', 'bile'], false, H); L.item(l, U(-5.6), 34, ['medkit', 'pills'], false, H); L.item(l, U(5.6), 27.4, ['pills', 'bile']); L.item(l, U(5.7), 34, ['molotov', 'pipe']); L.item(l, U(-5.6), 48, ['ammo']); L.item(l, U(-3), 17.6, ['pills', 'pipe']);
    L.oil(l, U(-5.9), 14); L.oil(l, U(0.2), 27.6); L.oil(l, U(5.9), 39.4); L.oil(l, U(1.6), 33.6); L.closetAt('closet' + l, l, f, 46.4, o.wall, 'metal');
    L.tale(l, U(-4), 18, -f, 0); L.tale(l, U(4), 16, f, 0, 'paint', H); L.tale(l, U(-4), 30.6, -f, 0, 'note', H); L.tale(l, U(4), 41, f, 0, 'flyer');
    L.perch(l, U(3.6), 23.8, 5.2, [[U(3.6), 26.4]]); L.perch(l, U(-3.6), 21, H, [[U(-3.6), 18.8]]);
  },
  /** An apartment house: up the stairs, through two flats because the landing is blocked, and down the back. */
  flats(L, l, f, o) {
    const w = o.open ? 'wall' : o.inner, U = (u) => u * f, steps = 10, run = 0.62;
    for (const v of [8, 48]) { wallAt(L, l, false, v, -LW, LW, 0, TOP + 0.35, o.wall, [[-1.7, 1.7]], 0.6); L.front(l, 'v', v, v === 8 ? -1 : 1, -LW, LW, 0, o.open ? 9.7 : TOP, o.style, { solid: o.open ? TOP + 0.35 : 0, mat: o.wall }); }
    L.roof(l, -LW, LW, 8, 48, TOP, o.roof); L.box(l, 0, 27.5, 13, 18.6, 0, FL, w);
    for (let i = 0; i < steps; i++) { L.box(l, U(3.3), 18.2 - run * (steps - i - 0.5), 3.4, run, 0, FL * (i + 1) / steps, 'wood', { st: true }); L.box(l, U(-3.3), 36.8 + run * (steps - i - 0.5), 3.4, run, 0, FL * (i + 1) / steps, 'wood', { st: true }); }
    wallAt(L, l, false, 21, -LW, LW, FL, TOP, w, [[-1.3, 1.3]]); wallAt(L, l, false, 34, -LW, LW, FL, TOP, w, [[-1.3, 1.3]]);
    wallAt(L, l, true, U(-1.55), 21, 34, FL, TOP, w, [[21.9, 24.2], [29.9, 32.2]]); wallAt(L, l, true, U(1.55), 21, 34, FL, TOP, w, [[29.9, 32.2]]); wallAt(L, l, false, 27.5, ...G(f, -LW, -1.55), FL, TOP, w, [G(f, -5.4, -3)]);
    L.box(l, 0, 27.4, 2.7, 1.2, FL, FL + 2.1, 'wood');                                                                     // the landing: every wardrobe in the house
    put(L, 'sofa', l, U(-5.4), 24.2, f, 0, FL); put(L, 'tv', l, U(-2.2), 26, -f, 0, FL); put(L, 'chairdown', l, U(-4), 22, 0, 1, FL);
    put(L, 'bed', l, U(-5.6), 29.6, 0, 1, FL); put(L, 'spilled', l, U(-3.2), 32.6, f, 0, FL); put(L, 'backpack', l, U(-6), 32.6, f, 0, FL);
    put(L, 'dinner', l, U(4.1), 25, -f, 0, FL); put(L, 'fridge', l, U(6), 32.6, -f, 0, FL); put(L, 'chairdown', l, U(2.6), 27.4, 1, 0, FL);
    put(L, 'memorial', l, U(-4.4), 19, 0, -1, FL); put(L, 'suitcases', l, U(5.4), 10, -f, 0); put(L, 'stroller', l, U(-5.2), 13, f, 0.3); put(L, 'bike', l, U(-4.8), 46, 0, 1);
    L.bulb(l, U(-3), 12, 5, o.warm, 11, 1); L.bulb(l, U(-4), 24.4, 5.4, o.warm, 7); L.bulb(l, U(-4), 31, 5.4, [1, 0.35, 0.25], 6, 1); L.bulb(l, U(4), 27, 5.4, o.warm, 8, 1); L.bulb(l, 0, 35.4, 5.4, o.cold, 7, 1); L.bulb(l, U(3), 43, 5, o.cold, 11);
    L.item(l, U(4.4), 31, ['medkit', 'pills'], false, FL); L.item(l, U(-5.6), 26.4, ['pipe', 'molotov', 'bile'], false, FL); L.item(l, U(5.6), 14, ['pills', 'molotov']); L.item(l, U(4.8), 45, ['ammo']); L.item(l, U(-5.8), 33.3, ['pills', 'medkit'], false, FL);
    const nt = o.quiet ? 'flyer' : 'note';
    L.tale(l, U(-3), 10.4, -f, 0, nt); if (!o.quiet) { L.tale(l, U(-3.4), 19.4, 0, 1, 'note', FL); L.tale(l, U(3.2), 22.4, 0, -1, 'note', FL); } L.tale(l, U(-3.2), 30, -f, 0, nt, FL); L.tale(l, U(-0.6), 24, -f, 0, 'paint', FL); L.tale(l, U(3), 41, f, 0, 'flyer');
    L.oil(l, U(5.9), 50.6); L.oil(l, U(-5.9), 4.6); L.ext(l, U(4.6), 41, f);
    L.balconyAt(l, U(-4.1), 8, -1, FL + 0.6); L.balconyAt(l, U(4.1), 48, 1, FL + 0.6);
  },
  /** A street of two-storey houses: past one, then in at the front door and out at the back of the next. */
  houses(L, l, f, o) {
    const U = (u) => u * f, sid = o.siding || 'wood', H = 6.1;
    L.box(l, U(-4.75), 14.5, 3.5, 13, 0, H, sid); L.front(l, 'u', U(-3), f, 8, 21, 0, H, 'house'); L.front(l, 'v', 8, -1, ...G(f, -LW, -3), 0, H, 'house');
    L.gable(l, U(-4.75), 14.5, 3.5, 13, H); porch(L, l, U(-1.9), 14.5, 2.2, 10, [9.8, 14.5, 19.2].map(v => [U(-1), v]));           // a porch, and its roof under the bedroom windows
    for (const v of [11.5, 17.5]) L.perch(l, U(-2), v, PORCH, [[U(0.4), v], [U(0.4), v + 1.6]], { window: true });
    L.car(l, U(4.2), 9, true, 'blue'); L.box(l, U(5.2), 17, 2.6, 0.12, 0, 1, 'wood'); L.box(l, U(3.6), 21.5, 0.12, 3, 0, 1, 'wood'); put(L, 'bike', l, U(4.4), 14.4, 0, 1); put(L, 'suitcases', l, U(1.8), 6.4, 0, -1); L.lamp(l, U(6), 13, 5, o.street || [1, 0.74, 0.44], 12);
    // the second house: the kitchen door is nailed up, so it is up the front stairs, through the bedrooms and down the back
    const S = (a2, b2, v0, v1) => { const [p, q] = G(f, a2, b2); L.box(l, (p + q) / 2, (v0 + v1) / 2, q - p, v1 - v0, FL - 0.25, FL, 'wood'); };
    for (const v of [28, 42]) { wallAt(L, l, false, v, -LW, LW, 0, FL, sid, [G(f, ...(v === 28 ? [1.4, 3.8] : [-3.8, -1.4]))], 0.4); wallAt(L, l, false, v, -LW, LW, FL, H - 0.4, sid, [], 0.4); }
    L.box(l, 0, 35, 13, 14.4, H - 0.4, H, sid); L.gable(l, 0, 35, 13, 14.4, H); L.front(l, 'v', 27.8, -1, -LW, LW, 0, H, 'house'); L.front(l, 'v', 42.2, 1, -LW, LW, 0, H, 'house');
    S(-LW, 3.5, 28, 35.4); S(3.5, LW, 28, 30.2); S(-3.5, LW, 35.4, 42); S(3.5, LW, 35.2, 35.4); S(-LW, -3.5, 40.4, 42); stairs(L, l, U(5), 3, 30.2, 35.2, 0, FL); stairs(L, l, U(-5), 3, 40.4, 35.4, 0, FL);
    wallAt(L, l, false, 35.3, -LW, LW, 0, FL - 0.25, 'wood', [], 0.2); wallAt(L, l, false, 35.3, ...G(f, -3.5, 3.5), FL, H - 0.4, 'wall', [G(f, -1.4, 1.3)], 0.2);
    rail(L, l, true, U(3.46), 30.2, 35.2, FL, 'wood'); rail(L, l, false, 30.16, ...G(f, 3.5, LW), FL, 'wood'); rail(L, l, true, U(-3.46), 35.4, 40.4, FL, 'wood'); rail(L, l, false, 40.44, ...G(f, -LW, -3.5), FL, 'wood');
    porch(L, l, U(2.6), 26.6, 6, 2.2, [-0.2, 5.4].map(u => [U(u), 25.7])); L.perch(l, U(2.6), 26.8, PORCH, [[U(2.6), 24.6], [U(4.4), 24.6]], { window: true });
    put(L, 'sofa', l, U(-5.8), 31.6, f, 0); put(L, 'tv', l, U(-2.4), 28.6, 0, 1); put(L, 'chairdown', l, U(0.6), 31, 1, 0); put(L, 'spilled', l, U(-1.4), 33.6, 0, -1); put(L, 'dinner', l, U(3.8), 38.2, 0, -1); put(L, 'fridge', l, U(6), 41.3, -f, 0); put(L, 'memorial', l, U(0.6), 41.2, 0, -1);
    put(L, 'bed', l, U(-5.4), 30, 0, 1, FL); put(L, 'bed', l, U(5.4), 40.6, 0, -1, FL); put(L, 'chairdown', l, U(-3.2), 32.8, 1, 0, FL); put(L, 'backpack', l, U(1.4), 29.4, 0, 1, FL); put(L, 'suitcases', l, U(1), 40.8, 0, -1, FL); put(L, 'stroller', l, U(3), 37, 0.4, 1, FL);
    L.bulb(l, U(-2), 31.6, 2.4, o.warm, 8, 1); L.bulb(l, U(2.6), 39, 2.4, o.warm, 7); L.bulb(l, U(-1.6), 31.4, 5.2, o.warm, 7); L.bulb(l, U(2.6), 38.6, 5.2, [1, 0.45, 0.25], 7, 1);
    L.item(l, U(-5.6), 34, ['medkit', 'pills'], false, FL); L.item(l, U(5.6), 38, ['molotov', 'pipe', 'bile'], false, FL); L.item(l, U(-5.6), 34, ['pipe', 'bile']); L.item(l, U(5.8), 24, ['pills', 'pipe']); L.item(l, U(-5.6), 25, ['ammo']); L.item(l, U(5.6), 47, ['pills', 'medkit']);
    L.tale(l, U(1.6), 24.6, 0, 1); L.tale(l, U(-1), 33.8, 0, 1); L.tale(l, U(-3), 31, -f, 0, 'note', FL); L.tale(l, U(3), 39, f, 0, 'paint', FL); L.tale(l, U(-1), 15.6, -f, 0, 'paint'); L.tale(l, U(0), 44, 0, -1, 'flyer');
    L.car(l, U(-4.4), 49.6, true, 'rust'); L.fire(l, U(1.6), 46.4); L.oil(l, U(5.9), 6); L.oil(l, U(5.9), 27); L.oil(l, U(-5.9), 44.2); L.ext(l, U(-3), 33.4, -f); L.lamp(l, U(5.8), 50.4, 5, o.street || [1, 0.74, 0.44], 12); put(L, 'cart', l, U(3.6), 51, 1, 0.4);
  },
  /** A food store: tills, two blocks of shelves, the stock room behind. */
  market(L, l, f, o) {
    const U = (u) => u * f, h = 3.9;
    wallAt(L, l, false, 8, -LW, LW, 0, h, o.wall, [[-2.6, 2.6]], 0.6); L.roof(l, -LW, LW, 8, 50, h, o.roof); L.front(l, 'v', 8, -1, -LW, LW, 0, o.open ? 6.6 : h, 'shop', { solid: o.open ? h + 0.35 : 0, mat: o.wall }); if (o.open) L.front(l, 'v', 50, 1, -LW, LW, 0, 6.6, 'shop', { solid: h + 0.35, mat: o.wall });
    for (const u of [-4.9, -1.7, 1.7]) { L.box(l, U(u), 12.4, 0.8, 2.4, 0, 0.95, 'wood'); }
    for (const [v0, v1] of [[16.5, 26], [29, 38.5]]) for (const u of [-3.9, 0, 3.9]) { const uu = U(u); for (let v = v0 + 0.62; v < v1; v += 1.24) for (const s of [-1, 1]) if ((v * 3 + s + u) % 5 > 0.6) { const [x, z] = L.pt(l, uu + s * 0.24, v), [a, b] = L.pt(l, uu + s * 2, v); L.mb.deco({ k: 'scene', model: 'shelves', x, z, y: 0, yaw: Math.atan2(a - x, b - z) }); } L.box(l, uu, (v0 + v1) / 2, 0.9, v1 - v0, 0, 1.92, 'metal', { vis: false }); }
    L.box(l, U(-1.95), 30, 3, 1, 0, 2, 'wood'); L.box(l, U(5.4), 24, 2.2, 1, 0, 2, 'wood');                                        // two aisles blocked
    wallAt(L, l, false, 42, -LW, LW, 0, h, o.inner, [G(f, 3, 5.4)], 0.4); wallAt(L, l, false, 50, -LW, LW, 0, h, o.wall, [G(f, -5.2, -1.8)], 0.6);
    put(L, 'cart', l, U(4), 10.6, 1, 0.5); put(L, 'cart', l, U(-3.2), 14.6, -1, 0.3); put(L, 'cart', l, U(1.9), 27.4, 0.2, 1); put(L, 'spilled', l, U(-5.4), 28, f, 0); put(L, 'camp', l, U(-4.6), 45, 0, -1); put(L, 'bed', l, U(-5.7), 47.6, 0, 1); put(L, 'backpack', l, U(-2.4), 43, 0, 1); put(L, 'fridge', l, U(6), 40.4, -f, 0); put(L, 'news', l, U(5.6), 6.8, 0, -1);
    L.bulb(l, 0, 12, 3.4, o.cold, 9, 1); L.bulb(l, U(2), 21, 3.4, o.cold, 8, 1); L.bulb(l, U(-2), 34, 3.4, o.cold, 8); L.bulb(l, U(-3), 46, 3.4, o.warm, 8, 1); L.bulb(l, U(5), 33, 3.4, [1, 0.4, 0.25], 7, 1);
    L.item(l, U(-5.7), 21, ['pills', 'medkit']); L.item(l, U(5.7), 28, ['molotov', 'pipe']); L.item(l, U(5.7), 36, ['medkit', 'pills']); L.item(l, U(1.8), 47.6, ['ammo']); L.item(l, U(5.6), 47, ['pipe', 'bile']); L.item(l, U(-5.7), 40.6, ['pills', 'bile']);
    L.locker(l, f, 44.6, [2], false); L.table(l, -2.6, 2.6, 8, U(4.6), 9.6); L.ext(l, U(-5), 15, -f); L.ext(l, U(2), 43.6, 0, -1); L.oil(l, U(-5.9), 10); L.oil(l, U(5.9), 12.4); L.oil(l, U(-5.9), 53);
    L.tale(l, U(4.6), 6.4, 0, 1); L.tale(l, U(-5), 24, -f, 0); L.tale(l, U(0), 43.6, 0, -1); L.tale(l, U(5.2), 20, f, 0, 'flyer'); L.tale(l, U(0), 40.4, 0, 1, 'paint');
    L.perch(l, U(-3), 9, h + 0.35, [[U(-3), 6.6]]); L.perch(l, U(3), 49, h + 0.35, [[U(3), 51.6]]);
  },
  /** The evacuation point: tags checked, luggage left, the ones who failed in a row under a tent. An alarm gate with two switches. */
  checkpoint(L, l, f, o) {
    const U = (u) => u * f, tent = (u, v, w, d) => { L.roof(l, U(u) - w / 2, U(u) + w / 2, v - d / 2, v + d / 2, 2.7, 'sand'); for (const a of [-1, 1]) for (const b of [-1, 1]) post(L, l, U(u) + a * (w / 2 - 0.1), v + b * (d / 2 - 0.1), 2.7); };
    put(L, 'evac', l, U(2.4), 6, 0, -1); put(L, 'barrier', l, U(-4.6), 9, 0, -1); put(L, 'barrier', l, U(4.9), 9, 0, -1); L.box(l, U(-2.6), 12.4, 1.8, 0.8, 0, 1.1, 'sand'); L.box(l, U(3.2), 12.4, 3, 0.8, 0, 1.1, 'sand');
    tent(-4.4, 18, 3.8, 8); for (let i = 0; i < 6; i++) put(L, 'bodybag', l, U(-5.4 + (i % 2) * 1.7), 15.4 + Math.floor(i / 2) * 2.4, 0, i % 3 ? 1 : -1, 0, (i % 3 - 1) * 0.12);
    tent(4.4, 26, 3.8, 9); put(L, 'cot', l, U(5.6), 23.4, 0, 1); put(L, 'cot', l, U(5.6), 28.6, 0, 1); put(L, 'desk', l, U(3.4), 30.2, 0, -1); put(L, 'radio', l, U(3), 22.4, -f, 0);
    put(L, 'suitcases', l, U(5.2), 15, -f, 0); put(L, 'spilled', l, U(3.4), 17, 0, -1); put(L, 'suitcases', l, U(4.6), 19.4, 0, -1); put(L, 'stroller', l, U(1.6), 14.8, 0.4, -1); put(L, 'backpack', l, U(-1.2), 21.2, 0.3, -1); put(L, 'suitcases', l, U(-4.4), 27.8, f, 0); put(L, 'barrier', l, U(-3.8), 31.4, 0, -1);
    L.across(l, 40, 4.4, o.wall, [[-2, 2]], 0.8); L.dynBox('gate' + l, 'gate', l, 0, 40, 4, 0.5, 4.4, 'metal'); { const at = (u, v) => { const [x, z] = L.pt(l, u, v); return { x, y: 1.3, z }; }; L.box(l, U(-5.9), 24.6, 0.5, 0.5, 0, 3.2, 'metal'); L.crescendos.push({ l, ...at(U(4.6), 39.2), gate: 'gate' + l, open: 14, panic: 44, mob: 0.7, label: 'FLOODLIGHT SWITCH (1 OF 2)', sw: [at(U(-5.5), 24.6)], note: 'THE GATE NEEDS BOTH FLOODLIGHT SWITCHES! ONE BY THE GATE, ONE ACROSS FROM THE BEDS' }); }
    L.bulb(l, 0, 38.4, 4.6, [1, 0.25, 0.15], 10); L.bulb(l, U(-4.4), 18, 2.5, o.cold, 8, 1); L.bulb(l, U(4.4), 26, 2.5, o.cold, 9); L.bulb(l, 0, 8, 5, [1, 0.6, 0.25], 10, 1); L.fire(l, U(-0.6), 34.4);
    L.item(l, U(4), 25.4, ['medkit', 'pills']); L.item(l, U(-5.8), 34, ['pipe', 'molotov', 'bile']); L.item(l, U(5.8), 34.6, ['medkit']); L.item(l, U(-1.6), 26, ['ammo']); L.item(l, U(5.7), 43.4, ['pills', 'pipe']); L[o.guns](l, -f, 46.4, [1, 2]);
    L.oil(l, U(-0.4), 17.6); L.oil(l, U(5.9), 37); L.oil(l, U(-5.9), 36.6); L.oil(l, U(-2), 9.4); L.ext(l, U(3), 38, 0, 1); o.lamp(L, l, U(5.8), 11); o.lamp(L, l, U(-5.8), 50); o.wreck(L, l, U(3.6), 50, true);
    L.tale(l, U(4.8), 7, f, 0); L.tale(l, U(-3), 21.6, -f, 0); L.tale(l, U(-3.6), 38, 0, 1, 'paint'); L.tale(l, U(5), 33, f, 0, 'flyer'); L.tale(l, U(3.4), 42, 0, -1);
    L.closetAt('closet' + l, l, f, 44.4, o.wall, 'metal'); L.perch(l, -4.5, 40, 4.4, [[-4.5, 37.8], [-4.5, 42.2]]); L.perch(l, 4.5, 40, 4.4, [[4.5, 37.8]]);
  },
  /** A clinic that ran out of beds: reception, the ward, the side rooms. */
  ward(L, l, f, o) {
    const U = (u) => u * f, h = 3.4, w = 'wall';
    wallAt(L, l, false, 8, -LW, LW, 0, h, o.wall, [G(f, -4.4, -1.8)], 0.6); wallAt(L, l, false, 47, -LW, LW, 0, h, o.wall, [G(f, 1.8, 4.4)], 0.6); L.roof(l, -LW, LW, 8, 47, h, o.roof); if (o.open) for (const [v, n] of [[8, -1], [47, 1]]) L.front(l, 'v', v, n, -LW, LW, 0, 9.7, 'office', { solid: h + 0.35, mat: o.wall });
    put(L, 'desk', l, U(3.4), 12, 0, -1); put(L, 'chair', l, U(5.8), 10, -f, 0); put(L, 'chairdown', l, U(0.6), 10.4, 1, 1); put(L, 'chair', l, U(5.8), 14.4, -f, 0);
    wallAt(L, l, false, 16, -LW, LW, 0, h, w, [G(f, 0.8, 3.2)]); wallAt(L, l, false, 34, -LW, LW, 0, h, w, [G(f, -3.2, -0.8)]);
    for (const v of [20.4, 25, 29.6]) for (const s of [-1, 1]) L.box(l, s * 4.7, v, 3.6, 0.1, 0.25, 2.1, 'marble');                                  // curtains between the beds
    [[-5.4, 18.2], [5.6, 18.6], [-5.2, 22.8], [5.4, 22.6], [-5.5, 27.4], [5.2, 27.4], [-5.3, 31.8], [5.6, 31.6]].forEach(([u, v], i) => { if (i % 4 === 3) put(L, 'bodybag', l, U(u), v, 0, 1, 0, 0.2); else put(L, 'cot', l, U(u), v, 0, i % 3 ? 1 : -1); }); put(L, 'bodybag', l, U(0.2), 21, 1, 0.3); put(L, 'memorial', l, U(-1.6), 33.2, 0, -1);
    wallAt(L, l, true, U(0.4), 34, 47, 0, h, w, [[41.6, 44]]); L.box(l, U(-3), 38.6, 3, 1, 0, 1.9, 'wood'); put(L, 'shelves', l, U(-6), 42.6, f, 0); put(L, 'desk', l, U(4.4), 37, 0, 1); put(L, 'bed', l, U(5.6), 41.4, 0, 1); put(L, 'radio', l, U(2), 35.4, 0, 1);
    L.bulb(l, 0, 12, 3, o.cold, 8, 1); L.bulb(l, 0, 20, 3, o.cold, 8); L.bulb(l, 0, 28, 3, [0.7, 1, 0.8], 8, 1); L.bulb(l, U(-3), 41, 3, [1, 0.35, 0.25], 7, 1); L.bulb(l, U(3.6), 42, 3, o.warm, 7);
    L.item(l, U(-4), 20, ['medkit']); L.item(l, U(4), 24.6, ['medkit', 'pills']); L.item(l, U(-3.8), 30, ['pills']); L.item(l, U(3), 40, ['bile', 'molotov']); L.item(l, U(-5.6), 45.4, ['ammo']); L.item(l, U(5.6), 45, ['pipe', 'molotov']); L.triage(l, -f, 12.6);
    L.table(l, ...G(f, -4.4, -1.8), 8, U(0.6), 9.2); L.ext(l, U(3), 14, f); L.ext(l, U(-3), 36, -f); L.oil(l, U(5.9), 6); L.oil(l, U(-5.9), 50); L.oil(l, U(5.9), 51.6);
    L.tale(l, U(4), 14.6, 0, 1); L.tale(l, U(0.6), 32.8, 0, 1); L.tale(l, U(3.6), 35.4, 0, -1); L.tale(l, U(-2), 14.4, 0, 1, 'flyer'); L.tale(l, U(-3), 45, 0, 1, 'paint');
    o.lamp(L, l, U(5.8), 4); o.lamp(L, l, U(5.8), 51); L.perch(l, U(3), 9, h + 0.35, [[U(3), 6.6]]); L.perch(l, U(-3), 46, h + 0.35, [[U(-3), 48.6]]);
  },
  /** Between tall buildings: a bus across the road, a last stand, flowers on the pavement. */
  avenue(L, l, f, o) {
    const U = (u) => u * f; L.block(l, U(-2), 16.6, 9, 3, 3, 'red', null, 'bus'); L.car(l, U(-4.4), 8, true, 'olive'); L.car(l, U(4.2), 24.4, true, 'rust'); L.car(l, U(-3.6), 33, false, 'blue');
    L.box(l, U(-3.4), 26, 3.6, 0.8, 0, 1.1, 'sand'); L.box(l, U(-1.2), 27.6, 0.8, 2.6, 0, 1.1, 'sand'); L.police(l, f, 38.4, [1, 1]); L.box(l, U(-4.6), 44, 3.4, 0.8, 0, 1.1, 'concrete'); L.box(l, U(3.8), 47.6, 3.4, 0.8, 0, 1.1, 'concrete');
    put(L, 'memorial', l, U(-5.8), 21.6, f, 0); put(L, 'news', l, U(6), 13, -f, 0); put(L, 'news', l, U(-6), 40, f, 0); put(L, 'spilled', l, U(3), 11.6, 0, -1); put(L, 'suitcases', l, U(5.4), 18.4, -f, 0); put(L, 'bodybag', l, U(-4.4), 28.6, 1, 0.1); put(L, 'bodybag', l, U(-3.4), 30, 1, -0.1); put(L, 'evac', l, U(1), 42.4, 0, -1); put(L, 'stroller', l, U(0.4), 21, 0.3, 1); put(L, 'camp', l, U(-5), 36.4, f, 0);
    L.fire(l, U(-5.4), 24.4); L.fire(l, U(1.2), 34); o.lamp(L, l, U(5.8), 9); o.lamp(L, l, U(-5.8), 30); o.lamp(L, l, U(5.8), 44); L.oil(l, U(5.9), 21); L.oil(l, U(-5.9), 42.4); L.oil(l, U(0.6), 24.6); L.oil(l, U(5.9), 33);
    L.item(l, U(-5.8), 13, ['pills', 'medkit']); L.item(l, U(-2.6), 24.6, ['ammo']); L.item(l, U(5.8), 29, ['pipe', 'molotov', 'bile']); L.item(l, U(-5.8), 51.4, ['medkit', 'pills']); L.item(l, U(5.8), 51, ['molotov', 'pipe']); L.closetAt('closet' + l, l, -f, 46, o.wall, 'metal');
    L.tale(l, U(4.6), 14.4, f, 0); L.tale(l, U(-4.4), 23, -f, 0, 'flyer'); L.tale(l, U(-4.6), 37.6, -f, 0); L.tale(l, U(4.6), 30.6, f, 0, 'paint'); L.perch(l, U(-2), 16.6, 3, [[U(-2), 19.2], [U(-2), 14]]);
  },
};
