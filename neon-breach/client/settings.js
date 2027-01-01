// Player settings, key bindings, operator skins and accessibility palettes. Saved in localStorage.

export const ACTIONS = [
  ['forward', 'Move forward'], ['back', 'Move back'], ['left', 'Strafe left'], ['right', 'Strafe right'],
  ['jump', 'Jump'], ['crouch', 'Crouch (hold)'], ['sprint', 'Sprint (hold)'], ['fire', 'Fire'], ['ads', 'Aim down sights'],
  ['reload', 'Reload'], ['use', 'Use · pick up · revive (hold)'], ['heal', 'Use medkit (hold)'], ['pills', 'Take pills'], ['throwi', 'Throw pipe bomb / molotov / bile'], ['melee', 'Shove (infected: claw is Fire)'],
  ['light', 'Flashlight on / off'], ['beam', 'Laser sight on / off (laser part fitted)'], ['next', 'Next weapon'], ['prev', 'Previous weapon'], ['call', 'Ping (tap) / callout wheel (hold)'], ['score', 'Scoreboard (hold)'],
];

export const DEFAULTS = {
  name: '',
  op: 0,
  gfx: { quality: 'high', brightness: 1, fov: 90, fogScale: 1, particles: true, dynRes: true, ao: true, bloom: true, sharpen: 0.4, film: 0.6, mist: true, reflect: true },
  audio: { master: 0.8, sfx: 1, ui: 0.8, music: 0.5 },
  mouse: { sens: 1.0, adsMult: 0.7, invert: false },
  pad: { sens: 1.0, deadzone: 0.15, invert: false },
  sight: { shape: 'cross', color: 'white', size: 1 },
  guns: {},                                // gunsmith set-ups: weapon id -> six-digit code (shared/gunsmith.js)
  v: 2,
  hud: { minimap: true, mapSize: 1, mapRotate: true },
  access: { colorVision: 'none', shapeCues: false, reduceShake: false },
  keys: {
    forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', crouch: 'KeyC', sprint: 'ShiftLeft',
    fire: 'Mouse0', ads: 'Mouse2', reload: 'KeyR', use: 'KeyE', heal: 'KeyV', pills: 'KeyQ', throwi: 'KeyG', melee: 'KeyF', light: 'KeyT', beam: 'KeyX',
    mine: '', laser: '', knife: '', leanL: '', leanR: '',
    next: 'Wheel+', prev: 'Wheel-', call: 'KeyZ', score: 'Tab',
  },
};

const KEY = 'neonbreach.settings.v1';                                     // the game's old name: changing it would lose everybody's settings
function merge(base, over) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  if (!over || typeof over !== 'object') return out;
  for (const k of Object.keys(base)) {
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) out[k] = merge(base[k], over[k]);
    else if (k in over && typeof over[k] === typeof base[k]) out[k] = over[k];
  }
  return out;
}

export const settings = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && saved.keys && !saved.keys.use) delete saved.keys;          // bindings from the arena version: start from the Outbreak layout
    if (saved && !(saved.v >= 2) && saved.sight) { delete saved.sight.color; }        // the reticle used to be red by default
    if (saved && !(saved.v >= 3) && saved.audio && saved.audio.music === 0.35) saved.audio.music = 0.5;            // the old default, for the old score
    if (saved && !(saved.v >= 3) && saved.keys) { if (saved.keys.heal === 'KeyF' && saved.keys.melee === 'KeyV') { saved.keys.heal = 'KeyV'; saved.keys.melee = 'KeyF'; } }        // shove moved to F, medkit to V
    const out = merge(DEFAULTS, saved); out.v = 3;
    if (saved && saved.guns && typeof saved.guns === 'object') for (const [k, c] of Object.entries(saved.guns)) if (/^\w{2,12}$/.test(k) && /^[0-8]{6}$/.test(c)) out.guns[k] = c;
    return out;
  } catch { return merge(DEFAULTS, null); }
})();

const listeners = new Set();
export function onSettings(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* storage unavailable */ }
  for (const fn of listeners) fn(settings);
}
export function resetSection(section) {
  if (section === 'name') return;
  settings[section] = merge(DEFAULTS[section], null);
  saveSettings();
}

/** Human-readable label for a binding code. */
export function bindLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Mouse')) return ['Left click', 'Middle click', 'Right click', 'Mouse 4', 'Mouse 5'][+code.slice(5)] || code;
  if (code === 'Wheel+') return 'Wheel up'; if (code === 'Wheel-') return 'Wheel down';
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace('Left', ' L').replace('Right', ' R').replace('Space', 'Space').replace('Arrow', '');
}

// ------------------------------------------------------------------ operators (cosmetic skins)
export const OPERATORS = [                                    // ordinary people. The models are op_<name> (art/specs.py, art/outfits.py); suit is the sleeve you see on your own arms, hat and hatCol are for the plain stand-in figure
  { name: 'Lawyer',     camo: 'fabric', hair: [0.05, 0.04, 0.035], suit: [0.10, 0.107, 0.14], trim: [0.75, 0.68, 0.45], skin: [0.44, 0.30, 0.22], glove: [0.06, 0.05, 0.05],    visor: [1, 1, 1], hat: 'agent',   hatCol: [0.1, 0.1, 0.12] },     // pinstripe suit, briefcase on her back
  { name: 'Teacher',    camo: 'fabric', hair: [0.30, 0.12, 0.055], suit: [0.46, 0.28, 0.06],  trim: [0.90, 0.62, 0.16], skin: [0.80, 0.61, 0.50], glove: [0.19, 0.10, 0.055],   visor: [1, 1, 1], hat: 'agent',   hatCol: [0.3, 0.2, 0.1] },      // mustard cardigan, glasses, a satchel of books
  { name: 'Bouncer',    camo: 'fabric', hair: [0.04, 0.035, 0.03], suit: [0.36, 0.24, 0.175], trim: [0.72, 0.72, 0.78], skin: [0.36, 0.24, 0.175], glove: [0.045, 0.045, 0.05], visor: [1, 1, 1], hat: 'agent',   hatCol: [0.05, 0.05, 0.05] },   // black T-shirt, bare arms, an earpiece
  { name: 'Fireman',    camo: 'fabric', hair: [0.17, 0.09, 0.045], suit: [0.39, 0.29, 0.155], trim: [0.85, 0.85, 0.20], skin: [0.74, 0.54, 0.43], glove: [0.20, 0.15, 0.08],    visor: [1, 1, 1], hat: 'hardhat', hatCol: [0.6, 0.43, 0.05] },    // turnout coat, helmet
  { name: 'Lumberjack', camo: 'fabric', hair: [0.27, 0.115, 0.045], suit: [0.30, 0.035, 0.03], trim: [0.90, 0.25, 0.18], skin: [0.76, 0.55, 0.44], glove: [0.30, 0.18, 0.08],   visor: [1, 1, 1], hat: 'beanie',  hatCol: [0.085, 0.10, 0.075] }, // checked shirt, braces, an axe on his back
  { name: 'Drifter',    camo: 'fabric', hair: [0.40, 0.38, 0.35],  suit: [0.16, 0.13, 0.095], trim: [0.55, 0.62, 0.42], skin: [0.66, 0.47, 0.375], glove: [0.20, 0.20, 0.21],   visor: [1, 1, 1], hat: 'beanie',  hatCol: [0.20, 0.075, 0.055] }, // old overcoat, everything he owns in a pack
];

// ------------------------------------------------------------------ team palettes (CSS colour + RGB 0..1)
const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const PALETTES = {
  none:   [{ name: 'CIPHER', css: '#33c9ff', shape: '■' }, { name: 'EMBER', css: '#ff7a29', shape: '▲' }],
  deuter: [{ name: 'CIPHER', css: '#4c8dff', shape: '■' }, { name: 'EMBER', css: '#ffd23f', shape: '▲' }],
  protan: [{ name: 'CIPHER', css: '#4c8dff', shape: '■' }, { name: 'EMBER', css: '#ffd23f', shape: '▲' }],
  tritan: [{ name: 'CIPHER', css: '#16c7a8', shape: '■' }, { name: 'EMBER', css: '#ff4f93', shape: '▲' }],
};
let customTeamNames = ['', ''];
/** Team names chosen by the host in the lobby ('' = default). Called whenever room or match settings arrive. */
export function setTeamNames(a) { customTeamNames = [0, 1].map(i => String((a && a[i]) || '').trim()); }
export function teamInfo(t) {
  const p = PALETTES[settings.access.colorVision] || PALETTES.none;
  const e = p[t] || p[0], custom = customTeamNames[t === 1 ? 1 : 0];
  return { name: custom ? custom.toUpperCase() : e.name, css: e.css, rgb: hex(e.css), shape: e.shape };
}
