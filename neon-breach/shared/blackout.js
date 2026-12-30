// Blackout: a city block by block after the power failed. Semi-linear: three places to start, one way through the middle with most of it upstairs, and two safe rooms to
// choose from at the end.
//
//   SAL'S DINER ────┐                                                                                    ┌─ METRO STAIRS (over the terraces, under the flyover)
//   MERIDIAN HOTEL ─┼─ MERCER SQUARE ─ flats ─ market ─ arcade ─ clinic ─ evacuation point ─ car park ─ roofs ─ FIFTH & MERCER ┤
//   5TH PRECINCT ───┘                                                                                    └─ LOADING DOCK (through the garage and the depot)
//
// A 17 x 8 grid (shared/town.js). Every street is a straight run of four cells, 56 m, so the set places of the other chapters fit. A version is 'blackout~k': k = where the team starts.
import { closet, furnish, darker, write, PLACES } from './campaign.js';
import { put, porch, post } from './places.js';
import { Town } from './town.js';
import { floorAt } from './physics.js';

const LW = 6.5, street = [1, 0.74, 0.44], cold = [0.85, 0.95, 1], warm = [1, 0.8, 0.5];
const O = {
  open: true, style: 'apt', guns: 'police', meds: 'ambulance', wall: 'brick', inner: 'concrete', roof: 'concrete', cold, warm, gate: 'OPEN THE YARD GATE', lamp: (L, l, u, v) => L.lamp(l, u, v, 5, [1, 0.72, 0.42], 12),
  big: [[3, 9, 3, 'red', null, 'bus'], [2.8, 5.4, 3, 'concrete', [0.5, 0.18, 0.15], 'truck'], [1.6, 3, 1.5, 'rust', null, 'generator']],
  wreck: (L, l, u, v, along) => L.car(l, u, v, along, ['blue', 'rust', 'olive', 'red'][(l + v) % 4 | 0]), stack: (L, l, u, v, w, d, h) => L.box(l, u, v, w, d, 0, h, 'brick'),
};

function blackout(k = 0) {
  const from = k % 3, L = new Town(17, 8, { brick: { h: [9.7, 12.8, 12.8], style: 'apt' }, concrete: { h: [12.8, 15.9], style: 'office' } });
  const up = (c) => [3, 2, 1, 0].map(r => [c, r]), dn = (c) => [0, 1, 2, 3].map(r => [c, r]), up2 = (c) => [7, 6, 5, 4].map(r => [c, r]), dn2 = (c) => [4, 5, 6, 7].map(r => [c, r]);
  const A = [...dn(0), ...up(1), ...dn(2)], B = [...up2(0), ...dn2(1), ...up2(2)], C = [...dn(5), ...up(4), ...dn(3)], M = [[4, 6], [4, 7], ...up2(5), ...dn2(6), ...up2(7), ...up(7), ...dn(8), ...dn2(8), ...up2(9), ...up(9), ...dn(10)], N = [...up(13), ...dn(14), ...up(15)], S = [...dn2(13), ...up2(14), ...dn2(15)];
  L.cell(A, 'asphalt', 'brick', 9); L.cell(B, 'asphalt', 'concrete', 9); L.cell(C, 'asphalt', 'brick', 9); L.cell(M, 'asphalt', 'brick', 9); L.cell(N, 'asphalt', 'brick', 9); L.cell(S, 'asphalt', 'concrete', 9);
  const sq = (c, r) => { L.cell([[c, r], [c + 1, r], [c, r + 1], [c + 1, r + 1]], 'concrete', 'brick', 9); L.link([c, r], [c + 1, r]); L.link([c, r], [c, r + 1]); L.link([c + 1, r], [c + 1, r + 1]); L.link([c, r + 1], [c + 1, r + 1]); }; sq(3, 4); sq(11, 3);
  for (const w of [A, B, C, M, N, S]) L.chain(...w);
  L.link([2, 3], [2, 4], [-4, 4]); L.link([2, 4], [3, 4], [-5, 5]); L.link([3, 3], [3, 4], [-4, 4]); L.link([4, 5], [4, 6], [-2, 2]); L.link([10, 3], [11, 3], [1.6, 6.4]); L.link([12, 3], [13, 3], [1.6, 6.4]); L.link([12, 4], [13, 4], [-6.4, -1.6]);
  L.masonry();
  const T = (c, dir) => L.street(L.cx(c), dir === 's' ? -56 : 0, dir), D = (c, dir) => L.street(L.cx(c), dir === 's' ? 0 : 56, dir); L.tags = []; { const oil = L.oil; L.oil = (l, u, v) => { if ((v > 49.8 || v < 6.2) && Math.abs(u) > 5 && L.frames[l].dir !== 'e') return; oil.call(L, l, u, v); }; }          // never a drum in the gap to the next street
  const way = (l, tag, live = true) => { L.tags[l] = live ? tag : ''; return l; }, place = (name, l, f, tag, live = true, o = {}) => { way(l, tag, live); const n = L.closets.length, r = L.routes.length; PLACES[name](L, l, f, { ...O, ...o }); if (!live) { L.closets.length = n; L.routes.length = r; } return l; };
  /** A street with this start's alarm across it; the other two starts have the wall without the gate. */
  const alarm = (l, v, wall, live, id, u, o) => { if (live) L.alarm(l, v, wall, 4.6, id, [l, u, v - 0.8], o); else L.across(l, v, 4.6, wall, [[-2, 2]], 0.8); };

  // ================================================================ three ways into Mercer Square
  // ---- Sal's diner: the street outside, the diner, then the alley or the hardware store
  const A1 = way(T(0, 's'), 'sal', from === 0); L.shelter(A1, from === 0, 'concrete', ['smg', 'mossberg', 'mp5', 'shotgun']);
  L.car(A1, -3.5, 14, true, 'blue'); L.police(A1, 1, 19.5, [1]); L.car(A1, -4.2, 26.5, true, 'olive'); L.lamp(A1, 5.6, 13); L.lamp(A1, -5.6, 24, 5, [1, 0.6, 0.35], 11); L.fire(A1, 2.2, 27); L.item(A1, 5.5, 22, ['pills', 'pipe', 'molotov']); L.item(A1, -6, 18, ['pills', 'medkit']);
  L.across(A1, 31, 3.2, 'brick', [[1.6, 5]]);                   // fence line: one gap
  L.box(A1, -2, 33.5, 4, 1, 0, 1.2, 'concrete');
  L.across(A1, 38, 3.4, 'brick', [[-5.2, -1.8]]);               // diner: in through the north door...
  L.across(A1, 46, 3.4, 'brick', [[1.8, 5.2]]);                 // ...out through the south door
  L.roof(A1, -LW, LW, 38, 46, 3.4, 'concrete');
  L.box(A1, 2.5, 41, 7, 1.2, 0, 1.1, 'wood');                   // counter
  L.box(A1, -4.5, 43.5, 2, 2, 0, 0.8, 'wood');
  L.bulb(A1, 0, 42, 3, [1, 0.85, 0.6], 8, 1);
  L.item(A1, 5.6, 39.5, ['pills', 'molotov', 'medkit']); L.item(A1, -5.6, 44.5, ['pipe', 'bile', 'pills']);
  L.car(A1, -3.5, 50.5, false, 'red'); L.table(A1, -5.2, -1.8, 38, 0.7, 39.2); L.ext(A1, 5, 43.5, 1); L.oil(A1, -5.9, 29.6); L.oil(A1, 5.9, 27.5);
  L.lamp(A1, -5.6, 53);
  L.balcony(A1, -1, 33.6); L.perch(A1, 0.5, 45.2, 3.75, [[0.5, 46.9]]); L.perch(A1, -3.5, 38.8, 3.75, [[0.5, 37.1]]); L.tale(A1, 4, 24, 1, 0); L.tale(A1, 3, 44, 1, 0); L.tale(A1, -4, 21, -1, 0, 'paint');
  const A2 = way(T(1, 'n'), 'store', from === 0), nc = L.closets.length;
  L.car(A2, 3, 4, false, 'olive');
  L.along(A2, 0, 8, 30, 3.4, 'brick');                          // splits the lane in two
  L.across(A2, 8, 3.4, 'brick', [[2, 5.2]], 0.6, 0.3, LW);      // store front (east half) with a door
  L.across(A2, 30, 3.4, 'brick', [[2, 5.2]], 0.6, 0.3, LW);
  L.roof(A2, 0.3, LW, 8, 30, 3.4);
  L.box(A2, 3.5, 14, 1, 4, 0, 1.6, 'wood'); L.box(A2, 5.6, 21, 1.4, 5, 0, 2.2, 'wood'); L.box(A2, 2.6, 25, 1, 3, 0, 1.6, 'wood');   // shelves
  L.bulb(A2, 3.5, 18, 3, [0.85, 0.95, 1], 9, 1);
  L.dynBox('barAlley', 'barricade', A2, -3.4, 19, 6.2, 0.9, 3.4, 'wood');
  L.dynBox('barStore', 'barricade', A2, 3.4, 19.6, 6.2, 0.9, 3.4, 'wood');
  L.block(A2, -5, 12, 2.2, 5, 1.6, 'olive', null, 'dumpster');                     // dumpster in the alley
  L.fire(A2, -3, 26); L.table(A2, 2, 5.2, 8, 1.3, 10.6, true); L.bench(A2, 1, 26.4); L.ext(A2, 5, 17, 1); L.oil(A2, -5.9, 17); L.oil(A2, 5.9, 32.4);
  L.item(A2, 5.5, 11, ['pills', 'pipe', 'medkit']); L.item(A2, -5.8, 23, ['molotov', 'pills', 'bile']);
  // rescue closet off the street, with a door the team opens
  L.along(A2, 3.8, 34, 37.6, 3, 'concrete', [[34.5, 37.1]]); L.across(A2, 34, 3, 'concrete', [], 0.5, 3.8, LW); L.across(A2, 37.6, 3, 'concrete', [], 0.5, 3.8, LW);
  L.roof(A2, 3.8, LW, 34, 37.6, 3);
  L.dynBox('closet1', 'closet', A2, 3.8, 35.8, 0.5, 2.6, 2.6, 'wood');
  { const [x, z] = L.pt(A2, 5.2, 35.8), [dx, dz] = L.pt(A2, 3.1, 35.8); L.closets.push({ x, z, door: 'closet1', out: { x: dx, z: dz } }); }
  for (let i = 0; i < 3; i++) L.box(A2, 0, 41.2 + i * 0.5, 2 * LW, 0.5, 0, 0.35 * (i + 1), 'concrete');   // steps up to the loading dock
  L.box(A2, 0, 46, 2 * LW, 8.5, 0, 1.05, 'concrete');
  for (let i = 0; i < 2; i++) L.box(A2, -3.2, 50.5 + i * 0.5, 6.6, 0.5, 0, 1.05 - 0.35 * (i + 1), 'concrete');   // steps down (west side only)
  L.block(A2, 4, 45.5, 2.4, 6, 2.6, 'blue');                      // shipping crate on the dock
  L.lamp(A2, -5.6, 44, 5, [1, 0.6, 0.35], 11);
  L.item(A2, -5, 47, ['ammo']);
  if (from) L.closets.length = nc; L.perch(A2, 3.4, 9, 3.75, [[3.4, 7.1]]); L.perch(A2, 1.1, 24.5, 3.75, [[-1, 24.5]]); L.balcony(A2, -1, 38); L.tale(A2, 4, 22.6, 1, 0); L.tale(A2, -4, 15, -1, 0, 'flyer');
  const A3 = way(T(2, 's'), 'sal2', from === 0); alarm(A3, 32, 'brick', from === 0, 'gateA', 4.4, { mob: 0.4, open: 20, panic: 38, label: 'START THE DELIVERY SHUTTER', note: 'THE SHUTTER IS LIFTING. HOLD THE STREET' });
  L.block(A3, -3.6, 10, 2.8, 5.4, 3, 'concrete', [0.5, 0.18, 0.15], 'truck'); L.car(A3, 3.8, 17, true, 'red'); L.box(A3, -3.4, 21, 4, 0.8, 0, 1.1, 'sand'); L.box(A3, 3.6, 26, 3.6, 0.8, 0, 1.1, 'sand'); L.locker(A3, -1, 27, [1, 2]); L.fire(A3, 0.4, 23.4); L.item(A3, 5.7, 12, ['pills', 'medkit']); L.item(A3, 5.7, 22, ['molotov', 'pipe']);
  L.car(A3, -3.8, 39, true, 'blue'); L.car(A3, 3.6, 46, false, 'rust'); L.item(A3, -5.7, 44, ['pills', 'bile']); L.lamp(A3, 5.8, 14, 5, street, 12); L.lamp(A3, -5.8, 35, 5, street, 12); L.lamp(A3, 5.8, 50, 5, street, 12); L.balcony(A3, 1, 38); L.balcony(A3, -1, 16); L.oil(A3, 5.9, 29.4); L.oil(A3, -5.9, 24); L.oil(A3, 1.6, 41); put(L, 'stroller', A3, 0.8, 36, 0.3, 1); put(L, 'suitcases', A3, 5, 35, -1, 0); L.tale(A3, 4, 42, 1, 0, 'flyer'); L.perch(A3, -3.6, 10, 3, [[-1.2, 10]]);
  // ---- the Meridian hotel: its drive, a row of houses, then the taxi rank
  const B1 = way(D(0, 'n'), 'hotel', from === 1); L.shelter(B1, from === 1, 'concrete', ['mp5', 'shotgun', 'smg', 'mossberg']);
  L.roof(B1, -4.6, 4.6, 8.8, 14, 3.4, 'wood'); for (const u of [-4.4, 4.4]) L.box(B1, u, 13.6, 0.5, 0.5, 0, 3.4, 'marble'); put(L, 'suitcases', B1, -2.4, 10.4, 1, 0); put(L, 'suitcases', B1, 2.6, 12, -1, 0); put(L, 'cart', B1, 3.4, 10, -1, 0.3); L.bulb(B1, 0, 11, 3, warm, 9, 1);
  L.car(B1, 2.8, 18.4, false, 'olive'); L.ambulance(B1, -1, 26); L.box(B1, 3.6, 31, 4, 0.8, 0, 1.1, 'sand'); L.box(B1, -3.2, 36, 4, 0.8, 0, 1.1, 'sand'); L.block(B1, 2, 42, 9, 2.94, 3, 'red', null, 'bus'); L.fire(B1, 0.6, 34); L.car(B1, -4, 47, true, 'rust'); L.item(B1, 5.7, 24, ['pipe', 'molotov']); L.item(B1, -5.7, 39.6, ['pills', 'bile']); L.item(B1, 5.7, 34, ['ammo']);
  L.lamp(B1, 5.8, 21, 5, street, 12); L.lamp(B1, -5.8, 33, 5, street, 12); L.lamp(B1, 5.8, 48, 5, street, 12); L.oil(B1, -5.9, 21); L.oil(B1, 5.9, 37); L.oil(B1, -1.6, 38.4); L.balcony(B1, 1, 28); L.balcony(B1, -1, 44); put(L, 'news', B1, 6, 15.6, -1, 0); put(L, 'evac', B1, -1, 20, 0, -1); L.tale(B1, 4, 19.6, 1, 0); L.tale(B1, 4, 38, 1, 0, 'paint'); L.perch(B1, 2, 42, 3, [[2, 44.4], [2, 39.6]]);
  place('houses', D(1, 's'), 1, 'hotel2', from === 1);
  const B3 = way(D(2, 'n'), '', from === 1); alarm(B3, 30, 'concrete', from === 1, 'gateB', -4.4, { mob: 0.4, open: 12, panic: 40, label: 'THROW THE BREAKER (1 OF 2)', sw: [[B3, 5.9, 13.6]], note: 'BOTH BREAKERS HAVE TO BE ON! ONE BY THE GATE, ONE BACK AT THE TAXI RANK' });
  for (const [u, v, a, c] of [[-4.2, 8, true, 'olive'], [3.6, 9.4, false, 'olive'], [-3.8, 18.6, false, 'olive'], [4, 24.6, true, 'olive'], [3.8, 38, true, 'rust'], [-3.6, 45, false, 'blue']]) L.car(B3, u, v, a, c); L.box(B3, 3.2, 19.6, 4, 0.8, 0, 1.1, 'sand'); L.locker(B3, -1, 25, [1, 2]); L.fire(B3, 0, 15); L.item(B3, 5.7, 17, ['pills', 'medkit']); L.item(B3, -5.7, 13, ['molotov', 'pipe']); L.item(B3, 5.7, 42, ['pills', 'bile']);
  L.lamp(B3, 5.8, 11, 5, street, 12); L.lamp(B3, -5.8, 21, 5, street, 12); L.lamp(B3, -5.8, 40, 5, street, 12); L.oil(B3, -5.9, 28); L.oil(B3, 1.4, 22.4); L.oil(B3, 5.9, 34); L.balcony(B3, 1, 35.6); L.balcony(B3, -1, 34); put(L, 'bodybag', B3, 0.6, 27, 0.2, 1); put(L, 'news', B3, -6, 15.6, 1, 0); L.tale(B3, 4, 27.6, 1, 0, 'flyer');
  // ---- the fifth precinct: the motor pool, the lock-up lanes behind it, the roadblock
  const C1 = way(T(5, 's'), 'police', from === 2); L.shelter(C1, from === 2, 'concrete', ['shotgun', 'smg', 'mossberg', 'mp5']);
  L.police(C1, 1, 14, [1, 1]); L.police(C1, -1, 22, [1], false); L.box(C1, 3, 26, 4, 0.8, 0, 1.1, 'sand'); L.along(C1, -1, 30, 44, 3, 'concrete', [[36.6, 39.4]]); L.roof(C1, -LW, -0.7, 30, 44, 3); L.across(C1, 30, 3, 'concrete', [[-5.2, -2.4]], 0.5, -LW, -1); L.across(C1, 44, 3, 'concrete', [], 0.5, -LW, -1); put(L, 'desk', C1, -5.6, 33, 1, 0); put(L, 'chairdown', C1, -3, 35, 1, 0); put(L, 'cot', C1, -5.6, 41, 0, 1); put(L, 'bodybag', C1, -3.2, 41.6, 0.2, 1); L.bulb(C1, -4, 37, 2.7, cold, 8, 1);        // the holding cells
  L.car(C1, 3.6, 34, true, 'blue'); L.car(C1, 3.2, 48, false, 'rust'); L.fire(C1, 1.6, 41); L.item(C1, -5.6, 36.6, ['medkit', 'pills']); L.item(C1, 5.7, 30, ['pipe', 'molotov']); L.item(C1, 5.7, 44, ['ammo']); L.item(C1, -5.7, 18, ['pills', 'bile']); L.lamp(C1, -5.8, 12, 5, street, 12); L.lamp(C1, 5.8, 28, 5, street, 12); L.lamp(C1, -5.8, 47, 5, street, 12); L.oil(C1, 5.9, 20); L.oil(C1, 5.9, 38.6); L.oil(C1, -2, 27.6); L.balcony(C1, 1, 24); L.tale(C1, -4, 39, -1, 0); L.tale(C1, 4, 45.6, 1, 0, 'paint'); L.perch(C1, -4, 31, 3.35, [[-4, 28.6]]);
  place('canyon', T(4, 'n'), 1, 'police2', from === 2);
  const C3 = way(T(3, 's'), '', from === 2); alarm(C3, 32, 'brick', from === 2, 'gateC', 4.4, { mob: 0.35, open: 3, panic: 50, label: 'FORCE THE ROADBLOCK', off: [C3, -5.6, 45], offLabel: 'CUT THE SIREN', note: 'THE ROADBLOCK SIREN IS ON! FIND THE BATTERY AND CUT IT' });
  L.car(C3, -3.8, 9, true, 'blue'); L.box(C3, 3.4, 14, 4, 0.8, 0, 1.1, 'sand'); L.police(C3, 1, 20.6, [2]); L.box(C3, -3.6, 26, 4, 0.8, 0, 1.1, 'concrete'); put(L, 'barrier', C3, 3.6, 28.6, 0, -1); L.fire(C3, 0.4, 24); L.car(C3, 3.6, 40, true, 'olive'); L.box(C3, -5.8, 46.4, 1, 1, 0, 1.2, 'metal'); L.item(C3, -5.7, 17, ['pills', 'medkit']); L.item(C3, -5.7, 29.6, ['molotov', 'pipe']); L.item(C3, 5.7, 47, ['pills', 'bile']);
  L.lamp(C3, 5.8, 11, 5, street, 12); L.lamp(C3, -5.8, 22, 5, street, 12); L.lamp(C3, -5.8, 38, 5, street, 12); L.oil(C3, 5.9, 30); L.oil(C3, -5.9, 12); L.oil(C3, 1.4, 36.4); L.balcony(C3, -1, 35); L.balcony(C3, 1, 50); L.tale(C3, 4, 35, 1, 0, 'flyer');

  // ================================================================ Mercer Square: the three ways meet
  const Q = way(L.street(L.E(4), 0, 's'), 'square');
  L.box(Q, 0, 13, 5, 5, 0, 0.45, 'stone'); L.box(Q, 0, 13, 1.8, 1.8, 0.45, 3.2, 'marble'); L.shape(Q, 0, 13, 0.7, 0.7, 3.2, 5.6, [0.26, 0.3, 0.27], 0.2, 'metal');                                                  // the statue
  L.block(Q, 7.4, 8, 2.94, 9, 3, 'red', null, 'bus'); L.car(Q, -6, 6, false, 'blue'); L.car(Q, -6.4, 20, true, 'olive'); L.box(Q, 5, 19, 4, 0.8, 0, 1.1, 'sand'); L.box(Q, -2.6, 22.6, 4, 0.8, 0, 1.1, 'sand'); L.fire(Q, 4, 14); L.fire(Q, -9.8, 15); for (const [u, v] of [[-12.6, 9.6], [12.6, 5], [-12.6, 24], [12.6, 23]]) L.lamp(Q, u, v, 5.4, street, 14);
  { const [x, z] = L.pt(Q, 12, 12.6); L.scene('stretcher', Q, 12, 12.6, 0, 1); L.box(Q, 12, 12.6, 0.7, 1.9, 0, 0.8, 'plain', { vis: false }); L.item(Q, 10.8, 12, ['medkit'], true); L.item(Q, 10.8, 13.6, ['pills', 'medkit'], true); }
  L.item(Q, -11.6, 18, ['molotov', 'pipe']); L.item(Q, 1, 25.6, ['ammo']); L.item(Q, 11.8, 20, ['pipe', 'bile']); L.item(Q, -11.8, 25.6, ['pills', 'bile']); L.oil(Q, -8.8, 9.4); L.oil(Q, 11.4, 25); L.oil(Q, 2.8, 20.6); L.perch(Q, 7.4, 8, 3, [[4.8, 8]]);
  put(L, 'memorial', Q, 0, 16, 0, 1); put(L, 'evac', Q, -2.6, 9.4, 0, -1); put(L, 'suitcases', Q, 9.4, 16.6, -1, 0); put(L, 'bodybag', Q, -9, 23, 0.2, 1); put(L, 'bodybag', Q, -7.8, 23.6, -0.1, 1); put(L, 'barrier', Q, 3, 3, 0, -1); L.tale(Q, 11, 17, 1, 0); L.tale(Q, -11, 20.6, -1, 0, 'paint'); L.tale(Q, 11, 21.6, 1, 0, 'flyer');
  const P = way(L.street(L.cx(4), 28, 's'), ''); L.alarm(P, 0, null, 5, 'gateQ', [Q, 10.4, 27.2], { mob: 0.6, open: 26, panic: 44, label: 'OPEN THE TRAM GATE', note: 'THE TRAM BELL OPENS THE GATE, AND EVERYTHING IN EARSHOT KNOWS IT' });
  L.car(P, 3.6, 7, true, 'rust'); L.box(P, -3.6, 12, 4, 0.8, 0, 1.1, 'sand'); L.lamp(P, -5.8, 8, 5, street, 12); L.item(P, -5.7, 5, ['pills', 'medkit']); L.item(P, -5.7, 18, ['ammo']); L.oil(P, 5.9, 12.6); L.balcony(P, -1, 22); L.fire(P, -2, 20);
  // ================================================================ the middle: up through the flats, over the shops, across the car park and the roofs
  place('flats', D(5, 'n'), 1, 'flats'); place('market', D(6, 's'), -1, 'market'); place('arcade', D(7, 'n'), 1, 'arcade'); place('ward', T(7, 'n'), 1, 'ward'); place('square', T(8, 's'), 1, ''); place('checkpoint', D(8, 's'), 1, 'evac'); place('parkade', D(9, 'n'), 1, 'park'); place('avenue', T(9, 'n'), -1, 'avenue'); const T10 = place('rooftops', T(10, 's'), 1, 'roofs'); L.item(T10, -5.6, 53.6, ['pipe', 'molotov']);
  // ================================================================ Fifth & Mercer: hold the crossing, then choose
  const H = way(L.street(L.E(12), -14, 's'), 'hub'); L.block(H, -4, 8, 2.94, 9, 3, 'olive', null, 'bus'); L.block(H, 6.4, 9.4, 5.4, 2.7, 2.98, 'concrete', [0.5, 0.48, 0.42], 'truck'); L.car(H, 5.4, 18, false, 'rust'); L.car(H, -8, 19.6, true, 'blue'); L.box(H, 0.4, 15, 4, 0.8, 0, 1.1, 'sand'); L.box(H, 8.8, 14, 0.8, 4, 0, 1.1, 'sand'); L.box(H, -4, 21.4, 4, 0.8, 0, 1.1, 'sand');
  for (const [u, v] of [[-12.6, 18], [12.6, 14], [0, 2], [0, 26]]) L.lamp(H, u, v, 5.4, street, 14); L.fire(H, 2.6, 12.6); L.fire(H, -1, 18.6); L.police(H, 1, 24.6, [2, 2]); L.item(H, -11.8, 22, ['medkit', 'pills']); L.item(H, -11.8, 14.6, ['pipe', 'molotov']); L.item(H, 11.8, 18.4, ['medkit', 'pills']); L.item(H, 1.4, 4.4, ['bile', 'molotov']); L.oil(H, 10.4, 6.4); L.oil(H, -8.8, 15); L.oil(H, 3, 21.4); L.oil(H, -11.4, 25.6);
  L.perch(H, -4, 8, 3, [[-6.6, 8]]); L.perch(H, 6.4, 9.4, 3, [[6.4, 7]]); put(L, 'evac', H, 10.6, 7.6, -1, 0); put(L, 'evac', H, 10.6, 20, -1, 0); put(L, 'memorial', H, -9.6, 25.8, 0, -1); put(L, 'suitcases', H, 8.8, 20.4, -1, 0); L.tale(H, 11, 14, 1, 0); L.tale(H, -11, 9, -1, 0); L.tale(H, 11.4, 5, 1, 0, 'paint', 0.5, 7); L.tale(H, 11.4, 21.6, 1, 0, 'paint', 0.5, 8); L.tale(H, -8, 3, 0, -1, 'flyer');
  const HN = way(L.street(L.E(13), L.cz(3), 'e'), ''), HS = way(L.street(L.E(13), L.cz(4), 'e'), ''); L.dynBox('gateN', 'gate', HN, 4, 0, 4.8, 0.5, 5, 'metal'); L.dynBox('gateS', 'gate', HS, -4, 0, 4.8, 0.5, 5, 'metal'); L.bulb(HN, 4, -1.6, 5, [0.3, 1, 0.5], 10); L.bulb(HS, -4, -1.6, 5, [1, 0.7, 0.2], 10); L.bulb(H, 11.6, 5, 3.4, warm, 7); L.bulb(H, 11.6, 21.6, 3.4, warm, 7);
  { const [x, z] = L.pt(H, 12.6, 14); L.box(H, 13.2, 14, 0.5, 1, 0, 2, 'metal'); L.crescendos.push({ l: H, x, y: 1.3, z, gate: 'gateN', also: ['gateS'], open: 28, panic: 48, mob: 0.65, label: 'RAISE BOTH BARRIERS', sw: [], off: null, note: 'BOTH BARRIERS ARE COMING UP. HOLD THE CROSSING, THEN PICK A WAY: METRO STAIRS OR LOADING DOCK' }); }

  // ================================================================ out by the metro stairs: the terraces, the alleys, under the flyover
  place('houses', T(13, 'n'), -1, 'north'); place('canyon', T(14, 's'), -1, 'north'); const N3 = way(T(15, 'n'), 'door');
  L.box(N3, -4.2, 18, 4.6, 14, 0, 3.6, 'concrete'); L.box(N3, 4.2, 18, 4.6, 14, 0, 3.6, 'concrete');   // overpass walls
  L.roof(N3, -1.9, 1.9, 13, 23, 3.6);
  L.bulb(N3, 0, 18, 3.2, [1, 0.3, 0.2], 7, 1);
  L.car(N3, 2.5, 30, false, 'red'); L.car(N3, -3.6, 37, true, 'rust');
  L.fire(N3, 3.5, 40); L.oil(N3, -5.9, 28); L.oil(N3, 5.9, 38.6); L.oil(N3, 5.9, 44.5);
  L.item(N3, -5.8, 31, ['medkit', 'pills']); L.item(N3, 5.8, 35, ['pipe', 'molotov']);
  L.across(N3, 47.5, 3.2, 'concrete', [[-1.7, 1.7]]);
  L.safeDoor('doorE', N3, 47.5, 'end');
  L.roof(N3, -LW, LW, 47.5, 56, 3.2);
  L.bulb(N3, 0, 52, 2.8, [0.95, 1, 0.9], 9);
  for (const u of [-5, -3.4, 3.4, 5]) L.item(N3, u, 54.5, ['medkit']);
  L.item(N3, 0, 54.8, ['ammo']);
  L.weapon(N3, -5, 50.2, 1, 'smg'); L.weapon(N3, 5, 50.2, 2);
  L.perch(N3, -2.9, 24.2, 3.6, [[-2.9, 26]]); L.perch(N3, 2.9, 12, 3.6, [[2.9, 10]]); L.perch(N3, 3.5, 48.4, 3.55, [[3.5, 46.4]]); L.balcony(N3, -1, 42.6); L.lamp(N3, 5.8, 7, 5, street, 12); L.tale(N3, 4, 42, 1, 0); L.tale(N3, -4, 33, -1, 0, 'paint'); L.box(N3, -3, 6, 4, 0.8, 0, 1.1, 'sand'); L.item(N3, 5.7, 9.4, ['pills', 'bile']);
  // ================================================================ or by the loading dock: a garage, the depot, the truck lot
  place('parkade', D(13, 's'), -1, 'south'); place('depot', D(14, 'n'), 1, 'south'); const S3 = way(D(15, 's'), 'door');
  L.block(S3, 3.4, 12, 3, 9, 3, 'red', null, 'bus'); L.car(S3, -3.8, 9, true, 'rust'); L.box(S3, -3.6, 18, 4, 0.8, 0, 1.1, 'concrete'); L.fire(S3, 0, 21); L.ambulance(S3, -1, 27); L.block(S3, 4, 32, 5, 2.6, 3, 'concrete', [0.5, 0.18, 0.15], 'truck'); L.car(S3, -3.8, 38, false, 'olive'); L.lamp(S3, 5.6, 5); L.lamp(S3, -5.6, 14, 5, street, 13); L.lamp(S3, 5.6, 25); L.lamp(S3, -5.6, 42, 5, [1, 0.6, 0.35], 11);
  L.item(S3, 5.7, 21, ['pipe', 'molotov']); L.item(S3, 5.7, 37, ['pills', 'bile']); L.oil(S3, 1.4, 17.6); L.oil(S3, 5.9, 28); L.oil(S3, 5.9, 43); L.balcony(S3, 1, 40); L.perch(S3, -3.6, 27, 2.8, [[-3.6, 29.6]]); L.perch(S3, 3.4, 12, 3, [[0.8, 12]]); L.tale(S3, -4, 34, -1, 0); L.tale(S3, 4, 23.4, 1, 0, 'paint');
  L.across(S3, 47.5, 3.2, 'concrete', [[-1.7, 1.7]]); L.safeDoor('doorF', S3, 47.5, 'end'); L.roof(S3, -LW, LW, 47.5, 56, 3.2); L.bulb(S3, 0, 52, 2.8, [0.95, 1, 0.9], 9); for (const u of [-5, -3.4, 3.4, 5]) L.item(S3, u, 54.5, ['medkit']); L.item(S3, 0, 54.8, ['ammo']); L.weapon(S3, -5, 50.2, 1, 'mp5'); L.weapon(S3, 5, 50.2, 2); L.perch(S3, 3.5, 48.4, 3.55, [[3.5, 46.4]]);

  // ================================================================ assembly
  const mb = L.mb, boxes = mb.boxes, fy = (x, z) => Math.max(0, floorAt(boxes.filter(b => !b.dyn && !b.clip), x, z, 2.2)), zone = (r) => ({ x0: r[0], x1: r[1], z0: r[2], z1: r[3] }), s = L.startAt;
  const spawns = [[-3, 3.6], [3, 3.6], [-1.2, 5.4], [1.2, 5.4]].map(([u, v]) => { const [x, z] = L.pt(s, u, v), [fx, fz] = L.pt(s, u, v + 3); return { x, z, y: 0, yaw: Math.atan2(-(fx - x), -(fz - z)) }; });
  const start = L.lrect(s, -LW, LW, 0, 8.5), ends = [N3, S3].map(l => L.lrect(l, -LW, LW, 47.8, 56)); furnish(L, boxes, fy, { start, ends });
  const pickups = []; for (const w of L.weapons) pickups.push({ x: w.x, z: w.z, y: fy(w.x, w.z), kind: w.tier === 2 ? 'rifle' : 'smg', tier: w.tier, fixed: w.fixed, spot: 'weapon' });
  for (const it of L.items) pickups.push({ x: it.x, z: it.z, y: it.y ?? fy(it.x, it.z), kind: it.kinds[0], kinds: it.kinds, spot: 'item' });
  for (let i = 0; i < 5; i++) pickups.push({ x: spawns[0].x, z: spawns[0].z, y: 0, kind: 'pills', kinds: ['pills'], spot: 'air' }); pickups.forEach((p, i) => { p.id = i; });
  const [hx, hz] = L.pt(H, 0, 14);
  return {
    notes: write(L, boxes, 'blackout'), id: 'blackout', key: 'blackout~' + k, starts: 3, name: 'Blackout', campaign: true, chapter: 1, next: 'underpass', open: true,
    desc: "Chapter 1 · The city after the power failed. Start at Sal's diner, the Meridian hotel or the fifth precinct, go up through the flats, over the shops and across the roofs, then choose: the metro stairs or the loading dock.",
    from: ["SAL'S DINER", 'THE MERIDIAN HOTEL', 'THE FIFTH PRECINCT'][from],
    perches: L.perches, clips: L.clips, safe: L.safe, props: L.props, beacons: L.beacons, boxes, decor: mb.decor, pickups, lights: L.lights, dyn: L.dyn,
    theme: darker({ city: true, sky: [0.035, 0.04, 0.055], fog: [0.046, 0.033, 0.030], fogNear: 6, fogFar: 46, sun: [0.35, 0.8, 0.45], light: 0.6 }),
    start: zone(start), end: zone(ends[0]), exits: [{ id: 'metro', sign: 'METRO STAIRS', door: 'doorE', box: zone(ends[0]) }, { id: 'dock', sign: 'LOADING DOCK', door: 'doorF', box: zone(ends[1]) }], fork: { x: hx, z: hz },
    closets: L.closets, crescendos: L.crescendos, hx: L.hx, hz: L.hz, lane: null, cells: true, finale: null, routes: L.routes, roofY: 9,
    spawns: { t0: spawns, t1: spawns, ffa: spawns }, base: { x: 0, z: 0 }, spawnX: [], ffa: [], golden: { x: 0, z: 0, y: 0 }, hill: { x: 0, z: 0, r: 1, y: 0 }, flags: [],
  };
}
export const BLACKOUT = { blackout };
