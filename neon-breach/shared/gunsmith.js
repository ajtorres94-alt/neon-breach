// Gunsmith: eight parts for each of six slots. A gun's set-up is a six-digit code (one digit per slot, 0 = factory part), e.g. '100200'.
// Everything that changes a number lives here so the browser and the server always agree; art/attach.py models the parts.
import { WEAPONS, MELEE } from './weapons.js';

export const SLOTS = [['scope', 'Scope'], ['barrel', 'Barrel'], ['mag', 'Magazine'], ['grip', 'Grip'], ['stock', 'Stock'], ['extra', 'Attachment']];
/** What colour each sort of part glows when you find one (0-1 RGB), the same everywhere it is shown. None of them is used for guns, ammo, healing or things to throw. */
export const SLOT_COLORS = { scope: [0.10, 0.42, 1], barrel: [1, 0.20, 0.14], mag: [0.72, 1, 0.12], grip: [0.10, 0.95, 0.85], stock: [1, 0.36, 0.72], extra: [0.62, 0.36, 1] };
export const slotCss = (key) => `rgb(${SLOT_COLORS[key].map(v => Math.round(v * 255)).join(',')})`;
/** m: multipliers on the gun's numbers (dmg rate mag reserve reload spread ads recoil range move swap aim noise); anything else is a special property.
 *  zoom replaces the gun's own zoom. pen adds enemies a bullet can pass through. */
export const PARTS = {
  scope: [
    { id: 'reddot',   name: 'Red dot',          m: { ads: 0.8, aim: 0.95 }, zoom: 1.45 },
    { id: 'holo',     name: 'Holographic',      m: { ads: 0.72 }, zoom: 1.6 },
    { id: 'reflex',   name: 'Mini reflex',      m: { ads: 0.88, aim: 0.75, move: 1.01 }, zoom: 1.35 },
    { id: 'prism',    name: '2x prism',         m: { ads: 0.65, aim: 1.08 }, zoom: 2 },
    { id: 'combat',   name: '3x combat scope',  m: { ads: 0.5, aim: 1.15, recoil: 0.95 }, zoom: 3 },
    { id: 'marksman', name: '4x marksman scope', m: { ads: 0.4, aim: 1.25, recoil: 0.92 }, zoom: 4, scope: true },
    { id: 'longrange', name: '6x long-range scope', m: { ads: 0.25, aim: 1.4, range: 1.15, move: 0.98 }, zoom: 6, scope: true },
    { id: 'thermal',  name: 'Thermal sight',    m: { ads: 0.6, aim: 1.2, move: 0.98 }, zoom: 2.2, thermal: true, note: 'infected glow while you aim' },
  ],
  barrel: [
    { id: 'suppressor', name: 'Suppressor',     m: { noise: 0.3, dmg: 0.94, recoil: 0.92 }, noFlash: true, note: 'wakes far fewer infected' },
    { id: 'comp',     name: 'Compensator',      m: { recoil: 0.74, spread: 1.05 } },
    { id: 'brake',    name: 'Muzzle brake',     m: { recoil: 0.62, noise: 1.4 } },
    { id: 'hider',    name: 'Flash hider',      m: { spread: 0.88, recoil: 0.95 }, noFlash: true, note: 'no muzzle flash' },
    { id: 'long',     name: 'Long barrel',      m: { range: 1.35, dmg: 1.08, aim: 1.15 } },
    { id: 'short',    name: 'Short barrel',     m: { range: 0.72, aim: 0.78, move: 1.04, swap: 0.8, spread: 1.08 } },
    { id: 'heavy',    name: 'Heavy barrel',     m: { dmg: 1.15, rate: 0.93, recoil: 0.9, move: 0.97 } },
    { id: 'match',    name: 'Match barrel',     m: { spread: 0.65, ads: 0.6, recoil: 1.08 } },
  ],
  mag: [
    { id: 'extended', name: 'Extended mag',     m: { mag: 1.5, reload: 1.1 } },
    { id: 'drum',     name: 'Drum mag',         m: { mag: 2.2, reload: 1.4, move: 0.95 } },
    { id: 'fast',     name: 'Quick-pull mag',   m: { reload: 0.72 } },
    { id: 'taped',    name: 'Taped mags',       m: { reload: 0.62, reserve: 0.85, move: 0.98 } },
    { id: 'hollow',   name: 'Hollow points',    m: { dmg: 1.22, range: 0.85 }, pen: -9, note: 'bullets stop in the first target' },
    { id: 'ap',       name: 'Armour piercing',  m: { dmg: 0.95 }, pen: 2, note: 'goes through two more infected' },
    { id: 'light',    name: 'Light mag',        m: { mag: 0.75, reload: 0.68, move: 1.04 } },
    { id: 'fire',     name: 'Incendiary rounds', m: { dmg: 0.9, reserve: 0.85 }, burn: true, note: 'sets infected on fire' },
  ],
  grip: [
    { id: 'vertical', name: 'Vertical grip',    m: { recoil: 0.78 } },
    { id: 'angled',   name: 'Angled grip',      m: { aim: 0.78, recoil: 0.93 } },
    { id: 'stubby',   name: 'Stubby grip',      m: { spread: 0.84, move: 1.02 } },
    { id: 'bipod',    name: 'Bipod',            m: { move: 0.96 }, bipod: 0.35, note: 'very little recoil while crouched' },
    { id: 'stop',     name: 'Hand stop',        m: { swap: 0.6, aim: 0.9 } },
    { id: 'skeleton', name: 'Skeleton grip',    m: { move: 1.05, recoil: 1.05 } },
    { id: 'broom',    name: 'Broom grip',       m: { spread: 0.78, recoil: 0.95, aim: 1.08 } },
    { id: 'damped',   name: 'Damped grip',      m: { recoil: 0.66, move: 0.96, swap: 1.15 } },
  ],
  stock: [
    { id: 'light',    name: 'Light stock',      m: { move: 1.06, aim: 0.9, recoil: 1.12 } },
    { id: 'heavy',    name: 'Heavy stock',      m: { recoil: 0.72, move: 0.95 } },
    { id: 'folding',  name: 'Folding stock',    m: { swap: 0.6, aim: 0.85, recoil: 1.1 } },
    { id: 'padded',   name: 'Padded stock',     m: { recoil: 0.82 } },
    { id: 'precision', name: 'Precision stock', m: { ads: 0.5, recoil: 0.9, aim: 1.15 } },
    { id: 'none',     name: 'No stock',         m: { aim: 0.68, move: 1.07, swap: 0.8, recoil: 1.25, spread: 1.15 } },
    { id: 'tactical', name: 'Tactical stock',   m: { recoil: 0.9, spread: 0.9, aim: 0.95 } },
    { id: 'wire',     name: 'Wire stock',       m: { move: 1.03, swap: 0.8, recoil: 0.98 } },
  ],
  extra: [
    { id: 'laserR',   name: 'Red laser',        m: { spread: 0.72 }, laser: [1, 0.12, 0.1] },
    { id: 'laserG',   name: 'Green laser',      m: { spread: 0.65, aim: 1.05 }, laser: [0.15, 1, 0.25] },
    { id: 'torch',    name: 'High-power light', m: {}, light: 1.7, note: 'brighter, wider flashlight' },
    { id: 'strobe',   name: 'Strobe light',     m: {}, stun: 1.7, note: 'shoved infected stay stunned 70% longer' },
    { id: 'bayonet',  name: 'Bayonet',          m: { aim: 1.05 }, shove: 60, note: 'a shove kills the common infected it hits' },
    { id: 'pouch',    name: 'Ammo pouch',       m: { reserve: 1.4, move: 0.98 } },
    { id: 'loader',   name: 'Speed loader',     m: { reload: 0.82 } },
    { id: 'sensor',   name: 'Threat sensor',    m: {}, sense: 22, note: 'marks special infected within 22 m' },
  ],
};
/** Which slots a gun has. Sidearms have no stock; the launcher and the golden gun take nothing. */
export const slotOk = (id, slot) => { const w = WEAPONS[id]; if (!w || id === 'launcher' || id === 'golden') return false; return !(slot === 'stock' && w.cat === 'side'); };
export const EMPTY = '000000';
/** Parts lie about the maps as pickups: 'part' + slot number + part number, e.g. 'part03' is the third scope. */
export const PART_KINDS = SLOTS.flatMap(([s], i) => PARTS[s].map((_, n) => `part${i}${n + 1}`));
export function partOf(kind) { const q = /^part([0-5])([1-8])$/.exec(kind || ''); if (!q) return null; const slot = +q[1], n = +q[2], [key, label] = SLOTS[slot], p = PARTS[key][n - 1]; return { slot, n, key, label, p, id: q[1] + q[2] }; }
/** The same set-up with one slot changed. */
export const withPart = (gun, code, slot, n) => { const c = [...(code || EMPTY)]; c[slot] = n; return cleanKit(gun, c.join('')); };
/** Anything a browser sends becomes a valid code. */
export function cleanKit(id, code) {
  code = String(code || ''); if (!/^[0-8]{6}$/.test(code)) return EMPTY;
  return SLOTS.map(([s], i) => (slotOk(id, s) ? code[i] : '0')).join('');
}
export const partsOf = (code) => SLOTS.map(([s], i) => (code && +code[i] ? PARTS[s][+code[i] - 1] : null));

/** The campaign's own numbers: headshots always kill faster (hs = head damage x), reserves big enough for hordes, and how many infected a bullet passes through. */
const OB = {
  pistol: { hs: 2.6, pen: 0 }, revolver: { hs: 2.6, pen: 1, reserve: Infinity }, deagle: { hs: 2.4, pen: 2, reserve: Infinity },
  smg: { hs: 2.4, pen: 0, reserve: 480 }, mp5: { hs: 2.5, pen: 0, reserve: 450 }, p90: { hs: 2.4, pen: 0, reserve: 500 },
  rifle: { hs: 2.8, pen: 1, reserve: 360 }, aug: { hs: 2.9, pen: 1, reserve: 360 }, m4: { hs: 2.7, pen: 1, reserve: 360 },
  shotgun: { hs: 1.9, pen: 1, reserve: 78 }, mossberg: { hs: 1.9, pen: 1, reserve: 80 }, spas: { hs: 1.9, pen: 1, reserve: 88 },
  sniper: { hs: 3, pen: 4, reserve: 60 }, launcher: { pen: 0, dmg: 600, radius: 6, reserve: 5, noRefill: true }, golden: { pen: 0 },
};
const cache = new Map();
/** A weapon as the campaign uses it, with its parts fitted. Same shape as an entry of WEAPONS, plus: pen, move, swap, aim, noise and the special properties. */
export function obWeapon(id, code = EMPTY) {
  const key = id + code; let w = cache.get(key); if (w) return w;
  if (MELEE[id]) return MELEE[id]; const b = WEAPONS[id]; if (!b) return null;
  w = { move: 1, swap: 1, aim: 1, noise: 1, ...b, ...(OB[id] || {}) };
  for (const p of partsOf(code)) {
    if (!p) continue;
    for (const [k, v] of Object.entries(p.m)) w[k === 'ads' ? 'adsSpread' : k] *= v;
    if (p.zoom) { w.zoom = p.zoom; w.fitted = true; w.scoped = !!p.scope; }
    if (p.pen) w.pen = Math.max(0, w.pen + p.pen);
    for (const k of ['noFlash', 'thermal', 'burn', 'bipod', 'laser', 'light', 'stun', 'shove', 'sense']) if (p[k]) w[k] = p[k];
  }
  if (w.scoped === undefined) w.scoped = id === 'sniper';
  w.mag = Math.max(1, Math.round(w.mag)); if (w.reserve !== Infinity) w.reserve = Math.round(w.reserve);
  cache.set(key, w); return w;
}

const LABEL = { dmg: ['damage', 1], rate: ['fire rate', 1], mag: ['magazine', 1], reserve: ['spare ammo', 1], reload: ['reload time', -1], spread: ['hip spread', -1], ads: ['aimed spread', -1], recoil: ['recoil', -1], range: ['range', 1], move: ['move speed', 1], swap: ['swap time', -1], aim: ['aim time', -1], noise: ['noise', -1] };
/** Plain-language effects of a part: [{ text, good }]. */
export function describe(p) {
  const out = [];
  if (p.zoom) out.push({ text: `${p.zoom}x zoom`, good: true });
  for (const [k, v] of Object.entries(p.m)) { const d = Math.round((v - 1) * 100); if (d) out.push({ text: `${d > 0 ? '+' : '−'}${Math.abs(d)}% ${LABEL[k][0]}`, good: Math.sign(d) === LABEL[k][1] }); }
  if (p.note) out.push({ text: p.note, good: p.id !== 'hollow' });
  return out;
}
/** Shots and seconds to kill `hp` with body or head hits (point blank, every pellet on target). */
export function ttk(w, hp, head) { const n = Math.ceil(hp / (w.dmg * w.pellets * (head ? w.hs : 1)) - 1e-9); return { shots: n, time: (n - 1) / w.rate }; }
