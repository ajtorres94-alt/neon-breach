// Arena definitions. Every map is built from axis-aligned boxes (stairs are stepped boxes),
// so the same data drives rendering, player physics, bullets and bot navigation.
// Team 0 (CIPHER) defends z=+22, team 1 (EMBER) defends z=-22. Maps are 56x56 (x,z in [-28,28]).

import { looseCars } from './loose.js';
import { floorAt } from './physics.js';
import { buildNav, Heap, nearestNode, addPerches, findPath } from './nav.js';

import { MB, W } from './mb.js';
import { BLACKOUT } from './blackout.js';
import { UNDERPASS } from './underpass.js';
import { HARBOR } from './harbor.js';
import { HARROW } from './harrow.js';

// ---------------------------------------------------------------- FOUNDRY
function foundry() {
  const mb = new MB().shell('floor', 'wall');
  const pickups = [], ffa = [];
  const both = (x, z, kind, y) => { pickups.push({ x, z, kind, y }); pickups.push({ x, z: -z, kind, y }); };
  for (const s of [1, -1]) {
    mb.b(0, 22 * s, 12, 7, 0, 0.4, 'accent');                       // base pad
    mb.b(0, 26.6 * s, 18, 0.8, 0, 4.5, 'metal');                    // back wall
    mb.b(-9.5, 24 * s, 0.8, 6, 0, 3, 'wall'); mb.b(9.5, 24 * s, 0.8, 6, 0, 3, 'wall');
    mb.b(-5, 16 * s, 3, 2, 0, 1.4, 'crate'); mb.b(5, 16 * s, 3, 2, 0, 1.4, 'crate'); mb.b(0, 17 * s, 2, 2, 0, 1.0, 'crate');
    mb.b(-15, 11 * s, 1, 10, 0, 4, 'wall'); mb.b(15, 11 * s, 1, 10, 0, 4, 'wall');   // lane walls
    mb.b(-22, 19 * s, 4, 3, 0, 1.8, 'metal'); mb.b(22, 19 * s, 4, 3, 0, 1.8, 'metal');
    mb.b(-22, 9 * s, 3, 5, 0, 2.2, 'crate'); mb.b(22, 9 * s, 3, 5, 0, 2.2, 'crate');
    mb.b(-11, 8 * s, 4, 2, 0, 1.2, 'crate'); mb.b(11, 8 * s, 4, 2, 0, 1.2, 'crate');
    mb.stairs(0, 13.4 * s, 0, -s, 4, 7.4, 3, 8, 'metal');           // up to the catwalk
    for (const sx of [1, -1]) mb.b(sx * 5.6, s * 5.85, 6.8, 0.3, 3, 4.1, 'metal'); // catwalk rails (z edges)
    ffa.push([-20, 22], [20, 22], [-24, 12], [24, 12], [-8, 14], [8, 14]);
  }
  mb.b(0, 0, 18, 12, 2.5, 3, 'metal');                              // central catwalk
  for (const [y, r] of [[3.3, 0.18], [4.1, 0.12]]) {                // pipes run along every wall
    mb.deco({ k: 'pipe', x0: -27.4, y0: y, z0: 27.5, x1: 27.4, y1: y, z1: 27.5, r, mat: 'rust' });
    mb.deco({ k: 'pipe', x0: -27.4, y0: y, z0: -27.5, x1: 27.4, y1: y, z1: -27.5, r, mat: 'rust' });
    mb.deco({ k: 'pipe', x0: 27.5, y0: y, z0: -27.4, x1: 27.5, y1: y, z1: 27.4, r, mat: 'rust' });
    mb.deco({ k: 'pipe', x0: -27.5, y0: y, z0: -27.4, x1: -27.5, y1: y, z1: 27.4, r, mat: 'rust' });
  }
  for (const s of [1, -1]) { mb.barrel(-18.2, 13.4 * s, 'red'); mb.barrel(-18.9, 12.6 * s, 'olive'); mb.barrel(12.3, 25.8 * s, 'blue'); mb.barrel(13.1, 25.2 * s, 'red'); }
  for (const sx of [1, -1]) {
    mb.b(sx * 8.85, 0, 0.3, 12, 3, 4.1, 'metal');
    for (const sz of [1, -1]) mb.b(sx * 8, sz * 5, 1, 1, 0, 2.5, 'metal');
    mb.b(sx * 12.5, 0, 3, 3, 0, 1.5, 'crate');
  }
  ffa.push([-18, 0], [18, 0]);
  [[-20, 15, 'rifle'], [20, 15, 'shotgun'], [-12, 4, 'ammo'], [12, 4, 'health'], [0, 24.5, 'armor'], [-25, 5, 'mines'], [25, 5, 'smg']]
    .forEach(([x, z, k]) => both(x, z, k));
  pickups.push({ x: 0, z: 0, kind: 'sniper', y: 3 }, { x: -19, z: 0, kind: 'health' }, { x: 19, z: 0, kind: 'armor' });
  return { id: 'foundry', decor: mb.decor, name: 'Foundry', desc: 'Steel works with a central catwalk and tight flank lanes.',
    theme: { sky: [0.10, 0.12, 0.16], fog: [0.10, 0.12, 0.16], fogNear: 25, fogFar: 90, sun: [0.5, 0.8, 0.3], light: 1.0 },
    boxes: mb.boxes, ffa, pickups, golden: { x: 0, z: 0, y: 3 }, hill: { x: 0, z: 0, r: 5, y: 3 },
    base: { x: 0, z: 22 }, spawnX: [-6, -3, 0, 3, 6] };
}

// ---------------------------------------------------------------- ATRIUM
function atrium() {
  const mb = new MB().shell('marble', 'stone');
  const pickups = [], ffa = [];
  const both = (x, z, kind, y) => { pickups.push({ x, z, kind, y }); pickups.push({ x, z: -z, kind, y }); };
  for (const sx of [1, -1]) {
    mb.b(sx * 23, 0, 6, 40, 3.6, 4, 'marble');                      // balcony
    for (const z of [-18, -6, 6, 18]) mb.col(sx * 20.5, z, 0.5, 0, 3.6, 'marble');
    mb.b(sx * 20.15, 0, 0.3, 32, 4, 5.1, 'metal');
    mb.b(sx * 24.5, 8, 2, 2, 4, 5.2, 'crate'); mb.b(sx * 24.5, -8, 2, 2, 4, 5.2, 'crate');
    mb.b(sx * 24, 0, 2, 3, 0, 1.2, 'crate');
    for (const s of [1, -1]) mb.stairs(sx * 12.8, 18 * s, sx, 0, 4, 7.2, 4, 9, 'marble');
  }
  for (const s of [1, -1]) {
    mb.b(0, 22 * s, 14, 6, 0, 0.4, 'accent');
    mb.b(0, 26.6 * s, 20, 0.8, 0, 6, 'stone');
    mb.b(-7.5, 24.5 * s, 0.8, 5, 0, 3.2, 'stone'); mb.b(7.5, 24.5 * s, 0.8, 5, 0, 3.2, 'stone');
    for (const sx of [1, -1]) {
      mb.col(sx * 9, 10 * s, 0.8, 0, 8, 'marble');
      mb.b(sx * 6, 14 * s, 6, 0.8, 0, 1.2, 'marble');
    }
    ffa.push([-16, 22], [16, 22], [-10, 8], [10, 8]);
  }
  mb.b(0, 0, 8, 8, 0, 0.5, 'marble'); mb.b(0, 0, 2, 2, 0.5, 2.4, 'stone');
  [[-14, 14, 'rifle'], [14, 14, 'shotgun'], [-12, 5, 'health'], [12, 5, 'armor'], [0, 25, 'ammo'], [-4, 11, 'mines']]
    .forEach(([x, z, k]) => both(x, z, k));
  pickups.push({ x: 23, z: 0, kind: 'sniper', y: 4 }, { x: -23, z: 0, kind: 'smg', y: 4 }, { x: 4, z: 3, kind: 'armor', y: 0.5 },
    { x: -22, z: 0, kind: 'health' }, { x: 22, z: -12, kind: 'ammo', y: 4 });
  return { id: 'atrium', decor: mb.decor, name: 'Atrium', desc: 'Marble hall ringed by two balconies. Fight high, fight low.',
    theme: { sky: [0.62, 0.70, 0.80], fog: [0.62, 0.70, 0.80], fogNear: 35, fogFar: 110, sun: [0.3, 0.9, 0.2], light: 1.15 },
    boxes: mb.boxes, ffa, pickups, golden: { x: 0, z: -3, y: 0.5 }, hill: { x: 0, z: 0, r: 5, y: 0.5 },
    base: { x: 0, z: 22 }, spawnX: [-6, -3, 0, 3, 6] };
}

// ---------------------------------------------------------------- COURTYARD
function courtyard() {
  const mb = new MB().shell('grass', 'stone', 7);
  const pickups = [], ffa = [];
  const both = (x, z, kind, y) => { pickups.push({ x, z, kind, y }); pickups.push({ x, z: -z, kind, y }); };
  for (const s of [1, -1]) {
    mb.b(0, 22 * s, 10, 6, 0, 0.3, 'stone');                        // chapel floor
    mb.b(-7, 24 * s, 0.8, 8, 0, 3.5, 'stone'); mb.b(7, 24 * s, 0.8, 8, 0, 3.5, 'stone');
    mb.b(0, 26.6 * s, 14.8, 0.8, 0, 3.5, 'stone');
    mb.b(-4.5, 18 * s, 4, 0.8, 0, 2.5, 'stone'); mb.b(4.5, 18 * s, 4, 0.8, 0, 2.5, 'stone');
    for (const sx of [1, -1]) {
      // watch towers
      mb.b(sx * 22, 13.8 * s, 6, 6, 4.5, 5, 'stone');
      for (const a of [-2.5, 2.5]) for (const c of [-2.5, 2.5]) mb.col(sx * 22 + a, 13.8 * s + c, 0.5, 0, 4.5, 'stone');
      mb.stairs(sx * 22, 1.8 * s, 0, s, 3, 9, 5, 11, 'stone');
      mb.b(sx * 22, 16.3 * s, 3, 0.5, 5, 6.1, 'stone');
      mb.b(sx * 11, 10 * s, 0.8, 8, 0, 2.2, 'stone');
      mb.b(sx * 12, 16 * s, 8, 1.2, 0, 1.6, 'hedge');
      mb.b(sx * 17, 4 * s, 1.2, 6, 0, 1.6, 'hedge');
    }
    ffa.push([-14, 20], [14, 20], [-8, 12], [8, 12]);
  }
  mb.b(0, 0, 11, 11, 0, 0.45, 'stone'); mb.b(0, 0, 9, 9, 0.45, 0.9, 'stone'); mb.b(0, 0, 3, 3, 0.9, 2.2, 'stone', false);
  mb.deco({ k: 'cyl', x: 0, z: 0, y: 0.9, r: 1.3, h: 1.1, mat: 'marble' }).deco({ k: 'cyl', x: 0, z: 0, y: 1.9, r: 1.45, h: 0.3, mat: 'marble' }).deco({ k: 'sphere', x: 0, y: 2.55, z: 0, r: 0.7, mat: 'marble' });
  mb.b(-10, 0, 1.2, 7, 0, 1.6, 'hedge'); mb.b(10, 0, 1.2, 7, 0, 1.6, 'hedge');
  [[-14, 12, 'shotgun'], [14, 12, 'smg'], [-8, 5, 'health'], [8, 5, 'armor'], [0, 25, 'ammo'], [-24, 20, 'mines']]
    .forEach(([x, z, k]) => both(x, z, k));
  for (const sx of [1, -1]) for (const s of [1, -1]) pickups.push({ x: sx * 22, z: 13.8 * s, kind: 'rifle', y: 5 });
  pickups.push({ x: 3.5, z: 3.5, kind: 'sniper', y: 0.9 }, { x: -3.5, z: -3.5, kind: 'health', y: 0.9 });
  return { id: 'courtyard', decor: mb.decor, name: 'Courtyard', desc: 'Overgrown ruins with four watch towers and a central fountain.',
    theme: { sky: [0.45, 0.66, 0.88], fog: [0.62, 0.78, 0.92], fogNear: 40, fogFar: 130, sun: [0.4, 0.85, 0.35], light: 1.25 },
    boxes: mb.boxes, ffa, pickups, golden: { x: 0, z: -4.5, y: 0.9 }, hill: { x: 0, z: 0, r: 5.5, y: 0.9 },
    base: { x: 0, z: 22 }, spawnX: [-3, -1, 1, 3] };
}

// ---------------------------------------------------------------- REACTOR
function reactor() {
  const mb = new MB().shell('dark', 'metal', 7);
  const pickups = [], ffa = [];
  const both = (x, z, kind, y) => { pickups.push({ x, z, kind, y }); pickups.push({ x, z: -z, kind, y }); };
  mb.b(0, 0, 10, 10, 0, 5, 'metal', false); mb.b(0, 0, 6, 6, 5, 7, 'glow', false);   // reactor core
  mb.deco({ k: 'cyl', x: 0, z: 0, y: 0, r: 4.95, h: 5, mat: 'metal', uv: 4 }).deco({ k: 'cyl', x: 0, z: 0, y: 1.2, r: 5.12, h: 0.35, mat: 'dark' }).deco({ k: 'cyl', x: 0, z: 0, y: 3.6, r: 5.12, h: 0.35, mat: 'dark' })
    .deco({ k: 'cyl', x: 0, z: 0, y: 5, r: 2.95, h: 2, mat: 'glow' }).deco({ k: 'cyl', x: 0, z: 0, y: 4.85, r: 3.4, h: 0.3, mat: 'dark' });
  for (const a of [0.4, 1.97, 3.54, 5.11]) mb.deco({ k: 'pipe', x0: Math.cos(a) * 5, y0: 2.5, z0: Math.sin(a) * 5, x1: Math.cos(a) * 7.8, y1: 0.5, z1: Math.sin(a) * 7.8, r: 0.22, mat: 'rust' });
  for (const s of [1, -1]) {
    mb.b(-6, 10 * s, 8, 1, 0, 4, 'wall'); mb.b(6, 10 * s, 8, 1, 0, 4, 'wall');       // ring walls (door at x=0)
    mb.b(-6, 19 * s, 8, 1, 0, 4, 'wall'); mb.b(6, 19 * s, 8, 1, 0, 4, 'wall');       // base room walls
    mb.b(-10, 23.5 * s, 1, 9, 0, 4, 'wall'); mb.b(10, 23.5 * s, 1, 9, 0, 4, 'wall');
    mb.b(0, 24 * s, 6, 4, 0, 0.4, 'accent');
    mb.b(-6, 14 * s, 3, 3, 0, 1.5, 'crate'); mb.b(6, 14 * s, 3, 3, 0, 1.5, 'crate'); mb.b(0, 14.5 * s, 2, 2, 0, 1, 'crate');
    for (const sx of [1, -1]) {
      mb.b(sx * 17, 14 * s, 1, 10, 0, 4, 'wall');
      mb.b(sx * 22, 6 * s, 3, 2, 0, 1.4, 'crate');
      mb.b(sx * 22, 20 * s, 3, 3, 0, 2, 'metal');
      mb.b(sx * 13, 23 * s, 3, 3, 0, 1.4, 'crate');
    }
    ffa.push([-14, 20], [14, 20], [-24, 12], [24, 12]);
  }
  for (const sx of [1, -1]) {
    mb.b(sx * 10, -6, 1, 8, 0, 4, 'wall'); mb.b(sx * 10, 6, 1, 8, 0, 4, 'wall');     // ring side walls (door at z=0)
    mb.b(sx * 17, 0, 1, 14, 0, 4, 'wall');
    mb.b(sx * 22, 0, 3, 3, 0, 1.4, 'crate');
  }
  [[-14, 15, 'rifle'], [14, 15, 'smg'], [-22, 10, 'health'], [22, 10, 'armor'], [0, 24, 'ammo'], [-24, 22, 'mines']]
    .forEach(([x, z, k]) => both(x, z, k));
  pickups.push({ x: 7.5, z: 0, kind: 'shotgun' }, { x: -7.5, z: 0, kind: 'sniper' }, { x: 23, z: 4, kind: 'health' }, { x: -23, z: -4, kind: 'armor' });
  return { id: 'reactor', decor: mb.decor, name: 'Reactor', desc: 'Close-quarters corridors around a humming reactor core.',
    theme: { sky: [0.05, 0.07, 0.09], fog: [0.05, 0.07, 0.09], fogNear: 18, fogFar: 70, sun: [0.2, 0.9, 0.4], light: 0.8 },
    boxes: mb.boxes, ffa, pickups, golden: { x: 7.5, z: 4, y: 0 }, hill: { x: 7.5, z: 0, r: 3.2, y: 0 },
    base: { x: 0, z: 22 }, spawnX: [-3, -1, 1, 3] };
}


// ---------------------------------------------------------------- CROSSWIRE  (war-torn street, shops with windows, a central plaza)
function crosswire() {
  const mb = new MB().shell('asphalt', 'brick', 8);
  const pickups = [], ffa = [];
  const both = (x, z, kind, y) => { pickups.push({ x, z, kind, y }); pickups.push({ x, z: -z, kind, y }); };
  mb.b(0, 0, 9, 9, 0, 0.45, 'concrete'); mb.b(0, 0, 2.4, 2.4, 0.45, 1.7, 'stone');   // central plaza + monument
  mb.b(0, 5.2, 7, 0.7, 0, 1.0, 'concrete'); mb.b(0, -5.2, 7, 0.7, 0, 1.0, 'concrete'); // jersey barriers
  for (const s of [1, -1]) {
    const Z = (a, c, sill, top) => (s > 0 ? [a, c, sill, top] : [-c, -a, sill, top]);
    mb.b(0, 22 * s, 12, 6, 0, 0.2, 'accent');
    mb.b(0, 26.6 * s, 18, 0.8, 0, 3.5, 'concrete');
    mb.b(-9.5, 24.5 * s, 0.8, 5, 0, 2.4, 'concrete'); mb.b(9.5, 24.5 * s, 0.8, 5, 0, 2.4, 'concrete');
    mb.b(-4, 18 * s, 5, 1, 0, 1.0, 'sand'); mb.b(4, 18 * s, 5, 1, 0, 1.0, 'sand');
    mb.car(-5, 11 * s, true, 'rust'); mb.car(5.5, 15.5 * s, true, 'blue'); mb.car(-6.5, 5.5 * s, false, 'olive');
    mb.b(3, 9 * s, 4, 1, 0, 1.1, 'sand'); mb.b(-3, 15.5 * s, 3, 0.8, 0, 1.0, 'concrete');
    for (const sx of [1, -1]) {
      const X = (a, c, sill, top) => (sx > 0 ? [a, c, sill, top] : [-c, -a, sill, top]);
      const lo = Math.min(sx * 10, sx * 24), hi = Math.max(sx * 10, sx * 24);
      // shop: street wall (door + 2 windows), alley wall (door), cross-street wall (door + window), base-side wall (door + 2 windows)
      mb.wz(sx * 10, 7 * s > 0 ? 7 : -19, s > 0 ? 19 : -7, 0.5, 4, 'brick', [Z(11.8, 14.2, 0, 3.1), Z(8, 9.6, 1.0, 2.4), Z(16.4, 18, 1.0, 2.4)]);
      mb.wz(sx * 24, s > 0 ? 7 : -19, s > 0 ? 19 : -7, 0.5, 4, 'brick', [Z(9, 11.2, 0, 3.1)]);
      mb.wx(lo, hi, 7 * s, 0.5, 4, 'brick', [X(15.8, 18.2, 0, 3.1), X(11, 12.6, 1.0, 2.4)]);
      mb.wx(lo, hi, 19 * s, 0.5, 4, 'brick', [X(13, 15, 1.0, 2.4), X(19, 21, 1.0, 2.4), X(16, 18, 0, 3.1)]);
      mb.b(sx * 16, 10 * s, 4, 0.8, 0, 1.0, 'wood'); mb.b(sx * 13, 16 * s, 2, 2, 0, 0.9, 'crate');
      mb.b(sx * 22, 16.2 * s, 4, 5.2, 2.5, 2.8, 'wood');                        // loft
      mb.stairs(sx * 22, 7.6 * s, 0, s, 3, 6, 2.8, 7, 'wood');
      mb.b(sx * 18, 23.5 * s, 9, 2.6, 0, 2.6, 'rust', false);                    // burnt-out bus
      mb.deco({ k: 'rbox', x0: sx * 18 - 4.5, x1: sx * 18 + 4.5, y0: 0.35, y1: 2.6, z0: 23.5 * s - 1.3, z1: 23.5 * s + 1.3, mat: 'rust', r: 0.4, uv: 0.4 });
      mb.deco({ k: 'rbox', x0: sx * 18 - 4.1, x1: sx * 18 + 4.1, y0: 1.4, y1: 2.2, z0: 23.5 * s - 1.33, z1: 23.5 * s + 1.33, mat: 'plain', tint: [0.1, 0.13, 0.17], r: 0.12 });
      for (const wx of [-3, 3]) for (const wz of [-1.25, 1.25]) mb.deco({ k: 'cyl', x: sx * 18 + wx, y: 0.05, z: 23.5 * s + wz, r: 0.45, h: 0.3, mat: 'plain', tint: [0.05, 0.05, 0.06] });
      mb.deco({ k: 'lamp', x: sx * 9.2, z: 20.5 * s, h: 5 }); mb.deco({ k: 'lamp', x: sx * 9.2, z: 5 * s, h: 5 });
      mb.barrel(sx * 25.4, 9.5 * s, 'olive'); mb.barrel(sx * 26.3, 10.2 * s, 'red');
      mb.b(sx * 26.9, 15 * s, 1.4, 2.2, 0, 1.3, 'olive');                        // alley dumpster
      mb.b(sx * 14, 3.5 * s, 2, 2, 0, 1.0, 'crate'); mb.b(sx * 24.5, 3 * s, 1, 4, 0, 1.2, 'concrete');
      mb.b(sx * 18, 0, 6, 2.4, 0, 2.6, sx > 0 ? 'blue' : 'red');                 // container in the yard
    }
    ffa.push([-6, 20], [6, 20], [-21, 5 * s + 0.5], [21, 5 * s - 0.5], [-8, 9 * s], [8, 12 * s]);
  }
  both(-14, 11, 'smg'); both(14, 11, 'shotgun'); both(3, 13, 'rifle'); both(-22, 16.2, 'armor'); both(22, 16.2, 'sniper');
  both(0, 24.5, 'ammo'); both(8, 8, 'health'); both(-8, 8, 'mines'); both(26, 12, 'mines'); both(-26, 12, 'health');
  pickups.push({ x: 3.4, z: 3.4, kind: 'armor' }, { x: -3.4, z: -3.4, kind: 'health' });
  return { id: 'crosswire', decor: mb.decor, name: 'Crosswire', desc: 'Ruined city street: shops with windows, side alleys and a contested central plaza.',
    theme: { sky: [0.58, 0.55, 0.50], fog: [0.62, 0.58, 0.52], fogNear: 30, fogFar: 100, sun: [0.35, 0.8, 0.45], light: 1.1 },
    boxes: mb.boxes, ffa, pickups, golden: { x: 0, z: 3.2, y: 0.45 }, hill: { x: 0, z: 0, r: 4.2, y: 0.45 },
    base: { x: 0, z: 22 }, spawnX: [-6, -3, 0, 3, 6] };
}

// ---------------------------------------------------------------- WILDWOOD  (overgrown farmland: hedgerows, barns with lofts, a ruined hill)
function wildwood() {
  const mb = new MB().shell('grass', 'hedge', 6);
  const pickups = [], ffa = [];
  const both = (x, z, kind, y) => { pickups.push({ x, z, kind, y }); pickups.push({ x, z: -z, kind, y }); };
  mb.b(0, 0, 14, 14, 0, 0.5, 'dirt'); mb.b(0, 0, 10, 10, 0.5, 1.0, 'dirt'); mb.b(0, 0, 6, 6, 1.0, 1.5, 'dirt');
  mb.b(0, 0, 1.6, 1.6, 1.5, 2.7, 'stone');                                       // old well / chimney
  for (const s of [1, -1]) {
    const Z = (a, c, sill, top) => (s > 0 ? [a, c, sill, top] : [-c, -a, sill, top]);
    mb.b(0, 22 * s, 12, 6, 0, 0.15, 'dirt');
    mb.b(0, 26.6 * s, 18, 0.8, 0, 3.4, 'brick');
    for (const sx of [1, -1]) mb.wz(sx * 9.5, s > 0 ? 21 : -27, s > 0 ? 27 : -21, 0.8, 3, 'brick', [Z(23, 24.6, 1.0, 2.2)]);
    mb.tree(-12, 23 * s, 6, 'pine'); mb.tree(12, 23 * s, 6, 'pine');
    for (const sx of [1, -1]) {
      const X = (a, c, sill, top) => (sx > 0 ? [a, c, sill, top] : [-c, -a, sill, top]);
      const lo = Math.min(sx * 13, sx * 23), hi = Math.max(sx * 13, sx * 23);
      mb.b(sx * 10.5, 16 * s, 5, 1.2, 0, 1.7, 'hedge'); mb.b(sx * 18, 16 * s, 6, 1.2, 0, 1.7, 'hedge');   // hedgerow with a gap
      // barn
      mb.wx(lo, hi, 4 * s, 0.5, 4.5, 'wood', [X(19.5, 22, 0, 3.4)]);
      mb.wx(lo, hi, 12 * s, 0.5, 4.5, 'wood', [X(15, 17.5, 0, 3.4), X(20, 21.6, 1.1, 2.4)]);
      mb.wz(sx * 13, s > 0 ? 4 : -12, s > 0 ? 12 : -4, 0.5, 4.5, 'wood', [Z(5.5, 7, 1.1, 2.4), Z(9, 11, 0, 3.4)]);
      mb.wz(sx * 23, s > 0 ? 4 : -12, s > 0 ? 12 : -4, 0.5, 4.5, 'wood', [Z(7.4, 8.8, 1.1, 2.4)]);
      mb.b(sx * 20.5, 8 * s, 5, 7.4, 2.5, 2.8, 'wood');                           // hayloft
      mb.stairs(sx * 13.6, 5.5 * s, sx, 0, 2.4, 4.4, 2.8, 7, 'wood');
      mb.b(sx * 15.5, 10 * s, 2, 1.2, 0, 1.0, 'sand');
      mb.b(sx * 14, 0, 4.5, 2.2, 0, 1.4, 'rust', false); mb.b(sx * 13.2, 0, 1.8, 2, 1.4, 2.4, 'rust', false); mb.deco({ k: 'tractor', x: sx * 14, z: 0, dir: -sx });   // abandoned tractor
      mb.b(sx * 21, 0, 3, 3, 0, 2, 'sand', false);                               // haystack
      mb.deco({ k: 'cyl', x: sx * 21, z: 0, y: 0, r: 1.5, h: 1.6, mat: 'hay', uv: 1.5 }).deco({ k: 'sphere', x: sx * 21, y: 1.6, z: 0, r: 1.5, sy: 0.55, mat: 'hay', uv: 1.5 });
      mb.tree(sx * 6.5, 10.5 * s, 5.4); mb.tree(sx * 26, 20 * s, 6.2, 'pine'); mb.tree(sx * 25, 1.5 * s, 5.6);
      mb.b(sx * 5, 19 * s, 2, 1.6, 0, 1.2, 'rock'); mb.b(sx * 26, 8 * s - 4 * s, 1.4, 1.4, 0, 1.0, 'rock');
      mb.b(sx * 8.5, 3.5 * s, 0.6, 5, 0, 2.4, 'stone'); mb.b(sx * 5.5, 8.2 * s, 5, 0.6, 0, 2.4, 'stone');   // broken farmhouse walls
    }
    ffa.push([-14, 20 * s], [14, 20 * s], [-9, 13 * s], [9, 13 * s], [-24.5, 10 * s], [24.5, 10 * s]);
  }
  both(-15, 7.6, 'smg'); both(15, 7.6, 'shotgun'); both(21, 8, 'sniper'); both(-21, 8, 'rifle');
  both(0, 24.5, 'ammo'); both(-9, 12, 'health'); both(9, 12, 'armor'); both(-24, 18, 'mines'); both(24, 18, 'ammo');
  pickups.push({ x: 0, z: -2.2, kind: 'rifle', y: 1.5 }, { x: 0, z: -4.4, kind: 'health', y: 1.0 });
  return { id: 'wildwood', decor: mb.decor, name: 'Wildwood', desc: 'Overgrown farmland: hedgerows, barns with hay lofts and a ruined hill in the middle.',
    theme: { sky: [0.55, 0.70, 0.55], fog: [0.50, 0.64, 0.50], fogNear: 22, fogFar: 85, sun: [0.3, 0.85, 0.4], light: 1.15 },
    boxes: mb.boxes, ffa, pickups, golden: { x: 0, z: 2.2, y: 1.5 }, hill: { x: 0, z: 0, r: 4, y: 1.5 },
    base: { x: 0, z: 22 }, spawnX: [-6, -3, 0, 3, 6] };
}

// ---------------------------------------------------------------- WRECKAGE  (crashed helicopter, gas station, container yard, overhead walkway)
function wreckage() {
  const mb = new MB().shell('asphalt', 'concrete', 8);
  const pickups = [], ffa = [];
  const both = (x, z, kind, y) => { pickups.push({ x, z, kind, y }); pickups.push({ x, z: -z, kind, y }); };
  mb.b(0, 0, 20, 14, 0, 0.1, 'dirt');                                            // scorched crater
  mb.b(-2, 0, 8, 3, 0.1, 2.6, 'olive', false); mb.b(-7, 0, 1.4, 2, 0.1, 1.5, 'olive', false);   // fuselage + nose
  mb.b(6.5, 0, 9, 1.0, 2.0, 3.0, 'olive', false); mb.b(10.8, 0, 0.6, 0.5, 3.0, 5.2, 'olive', false);   // raised tail boom + fin
  mb.b(-2, 0, 14, 0.8, 2.9, 3.1, 'dark', false); mb.b(-2, 0, 0.8, 14, 2.9, 3.1, 'dark', false); // bent rotor
  mb.deco({ k: 'heli', x: 0, z: 0 });
  mb.barrel(-10.2, -3.2, 'red'); mb.barrel(-10.9, -2.5, 'olive'); mb.barrel(9.5, 4.6, 'blue');
  mb.b(-9, 3.5, 2, 1.2, 0, 1.0, 'rust'); mb.b(7, -4, 1.6, 2.4, 0, 0.9, 'rust'); mb.b(4, 4.2, 1.2, 1.2, 0, 0.8, 'rust');
  for (const s of [1, -1]) {
    mb.b(0, 22 * s, 12, 6, 0, 0.2, 'accent');
    mb.b(0, 26.6 * s, 18, 0.8, 0, 3.5, 'concrete');
    mb.b(-9.5, 24.5 * s, 0.8, 5, 0, 2.4, 'concrete'); mb.b(9.5, 24.5 * s, 0.8, 5, 0, 2.4, 'concrete');
    mb.b(-3.5, 17.5 * s, 4, 0.8, 0, 1.0, 'concrete'); mb.b(3.5, 17.5 * s, 4, 0.8, 0, 1.0, 'concrete');
    mb.car(-4, 12 * s, true, 'rust'); mb.car(2, 13.5 * s, true, 'olive');
    // overhead walkway across the road
    mb.b(0, 8 * s, 22, 3, 3.0, 3.3, 'metal');
    mb.b(0, 9.45 * s, 22, 0.15, 3.3, 4.2, 'metal'); mb.b(0, 6.55 * s, 22, 0.15, 3.3, 4.2, 'metal');
    for (const px of [-7, 7]) mb.b(px, 8 * s, 1, 1, 0, 3.0, 'concrete');
    for (const sx of [1, -1]) {
      const Z = (a, c, sill, top) => (s > 0 ? [a, c, sill, top] : [-c, -a, sill, top]);
      const X = (a, c, sill, top) => (sx > 0 ? [a, c, sill, top] : [-c, -a, sill, top]);
      mb.stairs(sx * 17.7, 8 * s, -sx, 0, 2.6, 6.5, 3.3, 8, 'metal');
      // gas station canopy
      for (const px of [11, 23]) for (const pz of [10.5, 17.5]) mb.b(sx * px, pz * s, 0.6, 0.6, 0, 4.2, 'concrete');
      mb.b(sx * 17, 14 * s, 12.6, 7.6, 4.2, 4.6, 'metal');
      mb.pump(sx * 14, 13 * s); mb.pump(sx * 14, 15 * s); mb.pump(sx * 20, 13 * s); mb.pump(sx * 20, 15 * s);
      mb.deco({ k: 'lamp', x: sx * 10.2, z: 21.5 * s, h: 5.5 }); mb.deco({ k: 'lamp', x: sx * 9.8, z: 3.5 * s, h: 5.5 });
      // shop
      const lo = Math.min(sx * 12, sx * 22), hi = Math.max(sx * 12, sx * 22);
      mb.wx(lo, hi, 19.5 * s, 0.5, 3.4, 'brick', [X(15.5, 18, 0, 2.8), X(12.8, 14.4, 1.0, 2.3), X(19.4, 21, 1.0, 2.3)]);
      mb.wx(lo, hi, 25.5 * s, 0.5, 3.4, 'brick', []);
      mb.wz(sx * 12, s > 0 ? 19.5 : -25.5, s > 0 ? 25.5 : -19.5, 0.5, 3.4, 'brick', [Z(21.5, 23, 1.0, 2.3)]);
      mb.wz(sx * 22, s > 0 ? 19.5 : -25.5, s > 0 ? 25.5 : -19.5, 0.5, 3.4, 'brick', [Z(22, 24, 0, 2.8)]);
      mb.b(sx * 17, 23.5 * s, 4, 0.8, 0, 1.0, 'wood');
      // containers + stairs of crates
      mb.b(sx * 8.5, 19 * s, 6, 2.4, 0, 2.6, 'blue'); mb.b(sx * 25.5, 5 * s, 2.4, 6, 0, 2.6, sx > 0 ? 'red' : 'blue');
      mb.b(sx * 14, 3 * s, 2, 2, 0, 1.0, 'crate'); mb.b(sx * 21, 2 * s, 3, 1.5, 0, 1.2, 'concrete');
    }
    ffa.push([-3, 21 * s], [3, 21 * s], [-21, 4 * s], [21, 4 * s], [-8, 14 * s], [8, 14 * s]);
  }
  both(-17, 14, 'smg'); both(17, 14, 'shotgun'); both(8, 8, 'rifle', 3.3); both(-8, 8, 'sniper', 3.3);
  both(-17, 22, 'armor'); both(17, 22, 'ammo'); both(0, 24.5, 'ammo'); both(-5, 9.5, 'health'); both(5, 9.5, 'mines'); both(-22, 5, 'mines'); both(24, 9, 'health');
  pickups.push({ x: 0, z: 3.4, kind: 'armor' }, { x: 0, z: -3.4, kind: 'health' });
  return { id: 'wreckage', decor: mb.decor, name: 'Wreckage', desc: 'Crash site at a ruined crossroads: downed helicopter, gas station, containers and an overhead walkway.',
    theme: { sky: [0.30, 0.32, 0.36], fog: [0.34, 0.34, 0.36], fogNear: 20, fogFar: 80, sun: [0.3, 0.7, 0.5], light: 0.95 },
    boxes: mb.boxes, ffa, pickups, golden: { x: 0, z: 4.6, y: 0.1 }, hill: { x: 0, z: 0, r: 5, y: 0.1 },
    base: { x: 0, z: 22 }, spawnX: [-6, -3, 0, 3, 6] };
}

// ---------------------------------------------------------------- assembly
const ARENAS = { foundry, atrium, courtyard, reactor, crosswire, wildwood, wreckage };
const BUILDERS = { ...BLACKOUT, ...UNDERPASS, ...HARBOR, ...HARROW, ...ARENAS };
/** Selectable maps: the campaign chapters (the old arenas are kept in the code but no longer offered). */
export const MAP_IDS = ['blackout', 'underpass', 'harbor', 'harrow'];
export const ARENA_IDS = Object.keys(ARENAS);
const cache = {};
/** Maps that come in several versions (another start, another crossing): 'name~k'. */
const MULTI = { blackout: 3, underpass: 2, harbor: 2, harrow: 6 }, LINKED = new Set(['underpass', 'harbor']);
/** One version of a map: the start the last chapter's way out leads to (from = which one), or one drawn at random. */
export const drawMap = (id, from = null) => from !== null && from !== undefined && LINKED.has(id) ? id + '~' + from % MULTI[id] : MULTI[id] ? id + '~' + ((Math.random() * MULTI[id]) | 0) : id;

/** Places to start on each map. A team of n is dealt out over several of them in one run, never fewer than two people to a place. */
export const STARTS = { blackout: 3, underpass: 2, harbor: 2, harrow: 3 };
export const drawSplit = (id, n) => {
  const S = STARTS[id]; if (!S) return drawMap(id); const all = Array.from({ length: S }, (_, i) => i).sort(() => Math.random() - 0.5), use = all.slice(0, Math.max(1, Math.min(S, n >> 1)));
  return id + '~m' + use.reduce((a, i) => a | 1 << i, 0) + (MULTI[id] > S ? '.' + ((Math.random() * MULTI[id] / S) | 0) : '');       // 'name~m<bits of the starts in use>.<other choices>'
};

function spawnAt(boxes, x, z, yawFrom) {
  const y = Math.max(0, floorAt(boxes, x, z, 0.7));
  return { x, y, z, yaw: Math.atan2(x - yawFrom[0], z - yawFrom[1]) };
}

/**
 * Turn an open arena into an enclosed hall: nearly all waist-high cover becomes full-height partitions, the perimeter walls rise to a
 * ceiling, and the ceiling gets light strips. Deterministic. Stairs, pads, rails, props with decor and boxes near objectives are kept.
 */
const WALLISH = new Set(['wall', 'brick', 'stone', 'concrete', 'metal']);
/** Open-air maps have no roof: the sky shows overhead (the other maps are covered halls). */
export const OPEN_AIR = new Set(['courtyard', 'crosswire', 'wildwood', 'wreckage']);

function enclose(m) {
  const bx = m.boxes, keepPts = [];
  for (const p of m.pickups) keepPts.push([p.x, p.z, 1.0]);
  for (const s of m.spawnX) { keepPts.push([s, 24, 1.4]); keepPts.push([s, -24, 1.4]); }
  for (const [x, z] of m.ffa) keepPts.push([x, z, 1.4]);
  keepPts.push([m.base.x, m.base.z, 2.4], [m.base.x, -m.base.z, 2.4], [m.golden.x, m.golden.z, 1.4], [m.hill.x, m.hill.z, 1.2]);
  const hsh = (i) => { let h = Math.imul(i + 1, 2654435761) ^ Math.imul(m.id.length * 97 + 13, 40503); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) % 1000 / 1000; };
  bx.forEach((b, i) => {
    if (i < 5 || b.vis === false || b.st || b.y0 > 0.05 || b.y1 < 0.75 || b.y1 > 1.65 || b.mat === 'accent' || b.mat === 'glow') return;
    // only real partition walls get lifted to ceiling-ish height; crates, sandbags, hedges, jersey barriers, rocks and other cover stay waist-high
    // (previously every low block became a 3 m pillar, which read as random blocks stuck in the floor plan)
    const lx = b.x1 - b.x0, lz = b.z1 - b.z0, len = Math.max(lx, lz), thick = Math.min(lx, lz);
    if (!WALLISH.has(b.mat) || len < 4 || thick > 1.4 || len / thick < 3) return;
    if (keepPts.some(([x, z, r]) => x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r)) return;
    if (hsh(i) < 0.12) return;                                         // a few low pieces survive
    b.y1 = 2.7 + hsh(i + 500) * 0.7;
  });
  let top = 0; for (let i = 5; i < bx.length; i++) if (bx[i].y1 < 20) top = Math.max(top, bx[i].y1);
  const roofY = Math.max(9, Math.ceil(top + 1));
  for (let i = 1; i <= 4; i++) bx[i].y1 = roofY;
  m.open = OPEN_AIR.has(m.id);
  if (!m.open) bx.push({ x0: -W - 1, x1: W + 1, z0: -W - 1, z1: W + 1, y0: roofY, y1: roofY + 0.6, mat: 'dark', roof: true });
  if (!m.open) for (const x of [-18, -6, 6, 18]) for (const z of [-21, -7, 7, 21]) bx.push({ x0: x - 0.6, x1: x + 0.6, z0: z - 3, z1: z + 3, y0: roofY - 0.1, y1: roofY, mat: 'metal' });   // fixture housings; client/lights.js draws the fluorescent tubes + lights
  m.roofY = roofY;
}

/** No waist-high cover: low solid props are raised to head height (COVER_H); barrels are removed. Props that carry something on top (cars, tractors)
 *  and invisible collision for model-based props are left alone. */
export const COVER_H = 2.0;
function raiseCover(m) {
  const bx = m.boxes, over = (a, c) => a.x0 < c.x1 && a.x1 > c.x0 && a.z0 < c.z1 && a.z1 > c.z0;
  const drop = new Set();
  for (const b of bx) {
    if (b.st || b.y0 > 0.35 || b.y1 <= 0.55 || b.y1 >= 1.6 || b.x1 - b.x0 > 12 || b.z1 - b.z0 > 12) continue;
    if (bx.some(c => c !== b && Math.abs(c.y0 - b.y1) < 0.06 && over(b, c))) continue;                        // something stands on it: a vehicle body
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, near = (d) => { const dx = d.x !== undefined ? d.x : (d.x0 + d.x1) / 2, dz = d.z !== undefined ? d.z : (d.z0 + d.z1) / 2; return Math.abs(dx - cx) < 0.6 && Math.abs(dz - cz) < 0.9; };
    if (b.vis === false) {
      const bar = m.decor.findIndex(d => d.k === 'barrel' && near(d));
      if (bar >= 0) { m.decor.splice(bar, 1); drop.add(b); continue; }                                       // oil drums: gone
      const rb = m.decor.filter(d => d.k === 'rbox' && near(d) && d.y1 >= b.y1 - 0.01);                        // fuel pumps: taller
      if (rb.length) { for (const d of rb) if (d.y0 === 0) d.y1 = COVER_H + 0.2; b.y1 = COVER_H + 0.2; }
      continue;
    }
    b.y1 = COVER_H;
  }
  if (drop.size) m.boxes = bx.filter(b => !drop.has(b));
}

/** Flow distance (Valve's term): travel distance from the start safe room to every nav node, following the route. */
function computeFlow(m, start = m.start) {
  const nav = m.nav, n = nav.nodes.length, flow = new Float64Array(n).fill(Infinity);
  const sx = (start.x0 + start.x1) / 2, sz = (start.z0 + start.z1) / 2;
  const s = nearestNode(nav, sx, start.y || 0, sz); if (!s) return flow;
  const open = new Heap(), done = new Uint8Array(n); open.push(s.i, 0); flow[s.i] = 0;
  while (open.size) {
    const i = open.pop(), d = flow[i]; if (done[i]) continue; done[i] = 1;
    const a = nav.nodes[i];
    for (const j of a.links) { const b = nav.nodes[j], nd = d + Math.hypot(b.x - a.x, b.z - a.z); if (nd < flow[j]) { flow[j] = nd; open.push(j, nd); } }
  }
  return flow;
}

/** Several ways out: progress is measured back from them, so that it grows all the way whichever one the team takes, and starts at 0 in the shelter.
 *  From the fork on, a shorter way counts for as much as a longer one. */
function goalFlow(m) {
  const nav = m.nav, rev = nav.nodes.map(() => []); for (const a of nav.nodes) for (const j of a.links) rev[j].push(a.i);
  const from = (i) => { const d = new Float64Array(nav.nodes.length).fill(Infinity), open = new Heap(), done = new Uint8Array(d.length); d[i] = 0; open.push(i, 0); while (open.size) { const k = open.pop(); if (done[k]) continue; done[k] = 1; const a = nav.nodes[k]; for (const j of rev[k]) { const b = nav.nodes[j], q = d[k] + Math.hypot(a.x - b.x, a.z - b.z); if (q < d[j]) { d[j] = q; open.push(j, q); } } } return d; };
  const reaches = m.starts.map(s => computeFlow(m, s.zone)), reach = reaches[0].map((_, i) => Math.min(...reaches.map(r => r[i]))), near = (x, z, y = 0) => nearestNode(nav, x, y, z), D = (m.finales || m.exits).map(f => from(near((f.box.x0 + f.box.x1) / 2, (f.box.z0 + f.box.z1) / 2, (f.box.y || 0) + 0.5).i)), fork = near(m.fork.x, m.fork.z, m.fork.y || 0).i, far = Math.max(...D.map(d => d[fork])), at = m.starts.map(({ zone: z }) => near((z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2, z.y || 0).i);
  m.goalDist = D; m.forkI = fork; const best = (i) => Math.min(...D.map(d => d[i] < d[fork] ? d[i] * far / d[fork] : d[i] - d[fork] + far)), So = at.map(best), S = Math.max(...So);
  // whose street it is: k = only the way in from place k, -1 = everybody's, -2 = leads nowhere this run (the way in from a shelter that is not in use)
  m.way = Int8Array.from(reach, (v, i) => { if (!(v < Infinity) || best(i) <= best(fork)) return -1; const on = m.starts.filter((_, k) => reaches[k][i] - (So[k] - best(i)) <= 26); return !on.length ? -2 : on.length === 1 && m.starts.length > 1 ? on[0].way : -1; });
  m.side = Uint8Array.from(m.way, v => v === -2 ? 1 : 0);
  if (m.starts.length > 1 && !m.meet) { const p = findPath(nav, at[0], fork), k = p.findIndex(i => m.way[i] === -1), n = nav.nodes[p.slice(k + 5, k + 13).reverse().find(i => nav.nodes[i].links.length > 6 && Math.abs(nav.nodes[i].y) < 0.6) ?? p[k + 7]]; m.meet = { x: n.x, y: n.y, z: n.z }; }                                   // where the groups find each other
  return reach.map((v, i) => v < Infinity ? S - best(i) : Infinity);
}

/** Is (x, z) in one of the safe rooms a map can end in? */
export const inEnd = (m, x, z, pad = 0) => (m.exits ? m.exits.map(e => e.box) : m.end ? [m.end] : []).some(b => x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad);
/** The room a safe-room door belongs to. */
export const roomOf = (m, d) => { const e = (m.exits || []).find(q => q.door === d.id); return e ? e.box : ((m.starts || []).find(q => q.door === d.id) || {}).zone || m[d.zone]; };

function finishCampaign(m) {
  m.nav = buildNav(m);
  m.flow = m.finales || m.exits ? goalFlow(m) : computeFlow(m);
  { const way = (q, y) => m.way ? m.way[nearestNode(m.nav, q.x, y, q.z).i] : -1; for (const c of m.crescendos) c.way = Math.max(-1, way(c, c.y - 1.3)); for (const c of m.closets) c.way = way(c.out, c.y || 0); }
  addPerches(m); { const f = new Float64Array(m.nav.nodes.length).fill(Infinity); f.set(m.flow); m.flow = f; }
  // a gun part only lies where this run can go
  m.pickups = m.pickups.filter(p => p.spot !== 'part' && p.spot !== 'melee' || m.nav.nodes.some(n => m.flow[n.i] < Infinity && !n.perch && !(m.way && m.way[n.i] === -2) && Math.hypot(n.x - p.x, n.z - p.z) < 1.6 && Math.abs(n.y - p.y) < 1.3)); m.pickups.forEach((p, i) => { p.id = i; });
  const goal = m.end || (m.finale && { x0: m.finale.zone[0], x1: m.finale.zone[1], z0: m.finale.zone[2], z1: m.finale.zone[3], y: m.finale.y || 0 });
  m.goal = goal;
  const gn = nearestNode(m.nav, (goal.x0 + goal.x1) / 2, goal.y || 0, (goal.z0 + goal.z1) / 2);
  m.routeLen = gn ? m.flow[gn.i] : 200; m.loose = looseCars(m);
  return m;
}

export function getMap(id) {
  let [name, k] = String(id).split('~'); if (!Object.hasOwn(BUILDERS, name)) name = MAP_IDS[0], k = undefined;
  const S = STARTS[name], q = S && /^m(\d+)(?:\.(\d+))?$/.exec(k || ''), mask = q ? q[1] & (1 << S) - 1 : 0, o = q ? (q[2] | 0) % (MULTI[name] / S) : 0; if (q) k = 0;
  id = mask ? `${name}~m${mask}` + (MULTI[name] > S ? '.' + o : '') : MULTI[name] ? name + '~' + (Math.abs(k | 0) % MULTI[name]) : name; if (cache[id]) return cache[id];
  const m = BUILDERS[name](mask ? o * S : Math.abs(k | 0) % (MULTI[name] || 1), mask);
  if (m.campaign) { m.key = id; m.versions = MULTI[name]; cache[id] = finishCampaign(m); return m; }
  enclose(m);
  raiseCover(m);
  m.desc = (m.open ? 'Open-air. ' : 'Indoor hall. ') + m.desc;
  const bx = m.boxes;
  const t0 = m.spawnX.map((x, i) => spawnAt(bx, x, 24 + (i % 2) * 0.01, [0, 0]));
  const t1 = m.spawnX.map((x) => spawnAt(bx, x, -24, [0, 0]));
  t0.forEach(s => { s.z = 24; s.yaw = 0; }); t1.forEach(s => { s.z = -24; s.yaw = Math.PI; });
  const ffaPts = [];
  for (const [x, z] of m.ffa) { ffaPts.push(spawnAt(bx, x, z, [0, 0])); }
  m.spawns = { t0, t1, ffa: ffaPts.concat(t0.slice(1, 4), t1.slice(1, 4)) };
  m.flags = [
    { x: m.base.x, z: m.base.z, y: Math.max(0, floorAt(bx, m.base.x, m.base.z, 0.7)) },
    { x: m.base.x, z: -m.base.z, y: Math.max(0, floorAt(bx, m.base.x, -m.base.z, 0.7)) },
  ];
  m.pickups = m.pickups.map((p, i) => ({
    id: i, x: p.x, z: p.z, kind: p.kind,
    y: p.y !== undefined ? p.y : Math.max(0, floorAt(bx, p.x, p.z, 0.7)),
  }));
  m.golden = { x: m.golden.x, z: m.golden.z, y: m.golden.y };
  m.nav = buildNav(m);
  cache[id] = m;
  return m;
}

export function mapList() {
  return MAP_IDS.map(id => { const m = getMap(id); return { id, name: m.name, desc: m.desc }; });
}
