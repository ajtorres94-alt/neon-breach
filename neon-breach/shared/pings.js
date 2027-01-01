// What a player can point out to the others. One key, and the game works out what is meant from what is under the crosshair (client/pings.js);
// the server checks that it is really there (server/pings.js) and the AI teammates act on it.
/** label: what it says ({n}: the name of what was pinged). c: colour. g: the sign on the marker. life: seconds. aim: how it is meant on the wheel. me: about the one who says it. */
export const PINGS = {
  go:      { label: 'GO HERE',          c: '#8ad8ff', g: 'down',   life: 10 },
  danger:  { label: 'DANGER',           c: '#ff6a4a', g: 'bang',   life: 12 },
  hold:    { label: 'HOLD HERE',        c: '#6aa8ff', g: 'shield', life: 20 },
  regroup: { label: 'ON ME',            c: '#ffd23f', g: 'dots',   life: 10, me: true },
  help:    { label: 'HELP ME',          c: '#ff4a4a', g: 'plus',   life: 10, me: true },
  thanks:  { label: 'THANKS',           c: '#7dff9b', g: '',       life: 0,  me: true },
  foe:     { label: '{n}',              c: '#ff4a4a', g: 'bang',   life: 9 },
  horde:   { label: '{n}',              c: '#ff8a4a', g: 'bang',   life: 6 },
  item:    { label: '{n}',              c: '#9fe870', g: 'box',    life: 25 },
  revive:  { label: 'GET {n} UP',       c: '#ff4a4a', g: 'plus',   life: 10 },
  free:    { label: 'GET IT OFF {n}',   c: '#ff4a4a', g: 'bang',   life: 8 },
  mate:    { label: 'STAY WITH {n}',    c: '#8ad8ff', g: 'dots',   life: 8 },
  prey:    { label: 'GET {n}',          c: '#ff6a4a', g: 'bang',   life: 8 },
  drum:    { label: 'SHOOT THE DRUM',   c: '#ffa53f', g: 'bang',   life: 12 },
  ext:     { label: 'FIRE EXTINGUISHER', c: '#ffa53f', g: 'box',   life: 12 },
  panel:   { label: 'USE THIS',   c: '#ffd23f', g: 'gear',   life: 15 },
  closet:  { label: 'SOMEBODY IN HERE', c: '#7dff9b', g: 'plus',   life: 20 },
  door:    { label: 'SAFE ROOM',        c: '#7dff9b', g: 'shield', life: 15 },
};
/** The wheel, clockwise from the top. */
export const WHEEL = ['go', 'danger', 'hold', 'regroup', 'help', 'thanks'];
export const TOKENS = 3, REFILL = 1.4;      // three in a row, then one every 1.4 seconds
