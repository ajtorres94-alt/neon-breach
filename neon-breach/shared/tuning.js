// The numbers Andrew turns himself. Open a private game with ?tune in the address, press F8, move the sliders; "Copy" gives a line that tools/tune.js writes back into `value` here.
// Sliders only ever change the private game they are moved in. The server keeps its own copy per room (Room.tune) and checks everything a client sends.
export const TUNING = [
  // id, group, label, value, lowest, highest, step
  ['light',        'Picture',   'Overall brightness',          1,    0.5, 1.6, 0.05],
  ['fog',          'Picture',   'How far you see in the fog',  1,    0.5, 2,   0.05],
  ['shake',        'Picture',   'Camera shake',                1,    0,   2,   0.1],
  ['hud',          'Picture',   'Size of the bottom-left HUD', 1,    0.6, 1.5, 0.05],
  ['skinLight',    'Zombies',   'Skin brightness',             0.45, 0.15, 1,  0.05],
  ['skinColour',   'Zombies',   'Skin colour (0 = grey)',      0.62, 0,   1,   0.05],
  ['commonSize',   'Zombies',   'Size: normal zombies',        1,    0.8, 1.3, 0.02],
  ['specialSize',  'Zombies',   'Size: specials',              1,    0.8, 1.3, 0.02],
  ['bruteSize',    'Zombies',   'Size: Brute',                 1,    0.8, 1.3, 0.02],
  ['drumLight',    'Barrels',   'Brightness',                  0.44, 0.15, 1,  0.05],
  ['drumColour',   'Barrels',   'Colour (0 = grey)',           0.62, 0,   1,   0.05],
  ['drumShine',    'Barrels',   'Shine',                       0.85, 0,   1.4, 0.05],
  ['commonSpeed',  'Difficulty', 'Speed: normal zombies',      1,    0.5, 1.5, 0.05],
  ['specialSpeed', 'Difficulty', 'Speed: specials',            1,    0.5, 1.5, 0.05],
  ['bruteSpeed',   'Difficulty', 'Speed: Brute',               1,    0.5, 1.5, 0.05],
  ['commonHealth', 'Difficulty', 'Health: normal zombies',     1,    0.3, 3,   0.1],
  ['specialHealth', 'Difficulty', 'Health: specials',          1,    0.3, 3,   0.1],
  ['bruteHealth',  'Difficulty', 'Health: Brute',              1,    0.3, 3,   0.1],
  ['zombieDamage', 'Difficulty', 'Damage zombies do to you',   1,    0,   3,   0.1],
  ['gunDamage',    'Difficulty', 'Damage your guns do',        1,    0.3, 3,   0.1],
  ['hordeSize',    'Difficulty', 'Size of a horde',            1,    0.3, 1.5, 0.1],
];
export const DEFAULT = Object.fromEntries(TUNING.map(([id, , , v]) => [id, v]));
/** What this browser is drawing with. Only the client writes to it. */
export const LIVE = { ...DEFAULT };
/** Only known names, only numbers, only within their limits; what equals the default is left out. */
export function cleanTune(q) {
  const out = {}; if (!q || typeof q !== 'object') return out;
  for (const [id, , , v, lo, hi] of TUNING) { const x = Object.hasOwn(q, id) ? q[id] : null; if (typeof x === 'number' && Number.isFinite(x)) { const c = Math.round(Math.max(lo, Math.min(hi, x)) * 1000) / 1000; if (c !== v) out[id] = c; } }
  return out;
}
export const family = (k) => k === 'brute' ? 'brute' : k === 'common' || k === 'clown' || k === 'cop' || k === 'coach' || !k ? 'common' : 'special';
export const toText = (t) => Object.entries(cleanTune(t)).map(([k, v]) => `${k}=${v}`).join(', ');
