// The gunsmith's parts on the guns (models: art/attach.py). Where each part goes on each gun, what it replaces, and drawing them.
import { SLOTS, PARTS, EMPTY } from '../shared/gunsmith.js';

// Metres in weapon space (y up, -z towards the muzzle). rail: top of the receiver; muz: middle of the muzzle; grip: underside of the forend; stock: back of the receiver; side: right side of the forend; mag: floor plate of the magazine.
// cutS / cutF: parts of the gun a stock, or a scope, replaces: [z from, z to, y from, y to]. fg: a built-in foregrip that another grip replaces. pad: bullpups keep their stock and get a recoil pad.
const B = 9;
export const FIT = {
  pistol:   { rail: [0.0450, -0.060], muz: [0.0295, -0.2200], grip: [-0.006, -0.160], side: [0.0140, 0.002, -0.150], mag: [-0.124, 0.036] },
  revolver: { rail: [0.0665, -0.140], muz: [0.0440, -0.3020], grip: [0.011, -0.240], side: [0.0165, 0.030, -0.240] },
  deagle:   { rail: [0.0620, -0.230], muz: [0.0400, -0.3250], grip: [-0.006, -0.240], side: [0.0185, 0.006, -0.230], mag: [-0.131, 0.038] },
  smg:      { rail: [0.0520, -0.110], muz: [0.0305, -0.3700], grip: [-0.016, -0.225], side: [0.0220, 0.020, -0.225], stock: [0.026, 0.018], mag: [-0.160, 0.038], cutS: [[0.019, B, -B, B]], cutF: [[-0.30, -0.24, 0.0525, B], [-0.024, 0.01, 0.0525, B], [-0.14, -0.11, 0.0525, B]] },
  mp5:      { rail: [0.0560, -0.045], muz: [0.0245, -0.4850], grip: [-0.016, -0.310], side: [0.0260, 0.010, -0.310], stock: [0.020, 0.052], mag: [-0.203, -0.138], cutS: [[0.0515, B, -B, B]], cutF: [[-0.06, 0.03, 0.0560, B], [-0.46, -0.40, 0.0630, B]] },
  p90:      { rail: [0.0950, -0.145], muz: [0.0210, -0.3560], grip: [-0.066, -0.200], side: [0.0230, 0.020, -0.240], stock: [-0.005, 0.160], pad: true, cutF: [[-B, B, 0.0955, B]] },
  rifle:    { rail: [0.0590, -0.040], muz: [0.0290, -0.7440], grip: [-0.019, -0.340], side: [0.0230, 0.010, -0.300], stock: [0.002, 0.078], mag: [-0.236, -0.172], cutS: [[0.0765, B, -B, B]], cutF: [[-0.25, -0.14, 0.0660, B], [-0.67, -0.60, 0.0660, B]] },
  m4:       { rail: [0.0650, -0.080], muz: [0.0320, -0.6700], grip: [0.004, -0.320], side: [0.0290, 0.031, -0.330], stock: [0.031, 0.076], mag: [-0.180, -0.127], cutS: [[0.0745, B, 0.012, B], [0.095, B, -0.06, B]], cutF: [[-0.15, -0.02, 0.0665, B], [-0.48, -0.43, 0.0600, B]] },
  aug:      { rail: [0.0680, -0.060], muz: [0.0265, -0.4790], grip: [0.000, -0.215], side: [0.0240, 0.030, -0.215], stock: [-0.002, 0.260], pad: true, mag: [-0.177, 0.102], cutF: [[-B, B, 0.0685, B]], fg: [[-0.26, -0.19, -B, -0.0005]] },
  shotgun:  { rail: [0.0600, -0.080], muz: [0.0360, -0.6900], grip: [-0.018, -0.310], side: [0.0240, 0.000, -0.310], stock: [0.026, 0.067], cutS: [[0.0660, B, -0.02, B], [0.10, B, -B, B]], cutF: [[-0.70, -0.65, 0.0490, B], [-0.01, 0.05, 0.0600, B]] },
  mossberg: { rail: [0.0530, -0.050], muz: [0.0380, -0.7750], grip: [-0.018, -0.400], side: [0.0200, 0.000, -0.400], stock: [0.012, 0.092], pump: true, cutS: [[0.0900, B, -B, B]], cutF: [[0.03, 0.09, 0.0535, B]] },
  spas:     { rail: [0.0590, -0.080], muz: [0.0405, -0.7250], grip: [-0.022, -0.400], side: [0.0240, 0.000, -0.400], stock: [0.030, 0.104], cutS: [[0.1030, B, -B, B]], cutF: [[-0.73, -0.68, 0.0540, B], [-0.01, 0.05, 0.0600, B], [-0.49, -0.17, 0.0610, B]] },
  sniper:   { rail: [0.0600, -0.040], muz: [0.0330, -1.0200], grip: [-0.026, -0.300], side: [0.0270, 0.000, -0.300], stock: [0.002, 0.130], mag: [-0.097, -0.080], cutS: [[0.1260, B, -B, B]], cutF: [[-B, B, 0.0640, B]] },
};
const id = (slot, code) => { const n = +code[SLOTS.findIndex(s => s[0] === slot)]; return n ? PARTS[slot][n - 1].id : null; };
/** Boxes to leave out of the gun's own mesh, and a key for caching the result. */
export function cutsFor(gun, code) {
  const f = FIT[gun]; if (!f || !code || code === EMPTY) return null; const out = []; let key = '';
  if (id('stock', code) && f.cutS) { out.push(...f.cutS); key += 's'; } if (id('scope', code) && f.cutF) { out.push(...f.cutF); key += 'f'; } if (id('grip', code) && f.fg) { out.push(...f.fg); key += 'g'; }
  return out.length ? { key, out } : null;
}
/** [part name, position, moves with, scale] for everything fitted. Sidearms take smaller grips and lights. */
export function placed(gun, code) {
  const f = FIT[gun], out = []; if (!f || !code || code === EMPTY) return out; let q; const small = f.stock ? 1 : 0.68;
  if ((q = id('scope', code))) out.push(['scope_' + q, [0, f.rail[0], f.rail[1]]]);
  if ((q = id('barrel', code))) out.push(['barrel_' + q, [0, f.muz[0], f.muz[1]]]);
  if ((q = id('mag', code))) out.push(f.mag ? ['mag_' + q, [0, f.mag[0], f.mag[1]], 'mag'] : ['mag_saddle', [-(f.side[0]), f.rail[0] - 0.036, gun === 'p90' ? -0.02 : gun === 'revolver' ? -0.21 : -0.055]]);
  if ((q = id('grip', code))) out.push(['grip_' + q, [0, f.grip[0], f.grip[1]], f.pump ? 'pump' : null, small]);
  if ((q = id('stock', code)) && f.stock) out.push(['stock_' + (f.pad ? 'pad' : q), [0, f.stock[0], f.stock[1]]]);
  if ((q = id('extra', code))) out.push(['extra_' + q, q === 'bayonet' ? [0, f.muz[0] - 0.012, f.muz[1] + 0.012] : q === 'pouch' && f.stock && !f.pad ? [0.017, f.stock[0] - 0.01, f.stock[1] + 0.12] : [f.side[0], f.side[1], f.side[2]], f.pump && q !== 'bayonet' && q !== 'pouch' ? 'pump' : null, q === 'bayonet' ? 1 : small]);
  return out;
}
/** Sight line for a fitted scope: { y, z } like a gun's own `ads`, or null for the gun's own sights. */
export function scopeLine(gun, code, heights) { const q = code && id('scope', code), f = FIT[gun]; return q && f && heights ? { y: f.rail[0] + (heights['scope_' + q] || 0.038), z: f.rail[1] + 0.03 } : null; }
/** How far a fitted barrel moves the muzzle flash forward. */
export const muzzleAdd = (code) => ({ suppressor: 0.153, comp: 0.055, brake: 0.066, hider: 0.062, long: 0.162, short: 0.026, heavy: 0.021, match: 0.022 }[code ? id('barrel', code) : ''] || 0);
