// node tools/tune.js "skinLight=0.4, bruteSpeed=1.1": makes the numbers copied from the tuning panel the game's own.
import fs from 'node:fs';
import { TUNING } from '../shared/tuning.js';
const file = new URL('../shared/tuning.js', import.meta.url), ask = process.argv.slice(2).join(' '); let s = fs.readFileSync(file, 'utf8'), n = 0;
for (const [, id, v] of ask.matchAll(/(\w+)\s*=\s*(-?[\d.]+)/g)) {
  const q = TUNING.find(t => t[0] === id), x = +v; if (!q) { console.error(`There is no number called ${id}`); process.exit(1); } if (!(x >= q[4] && x <= q[5])) { console.error(`${id} goes from ${q[4]} to ${q[5]}, not ${v}`); process.exit(1); }
  const re = new RegExp(`(\\['${id}',\\s*'[^']*',\\s*'[^']*',\\s*)[\\d.]+`); if (!re.test(s)) throw new Error('shared/tuning.js has changed shape'); s = s.replace(re, `$1${x}`); console.log(`${id}: ${q[3]} -> ${x}`); n++;
}
if (!n) { console.error('Nothing to change. Example: node tools/tune.js "skinLight=0.4"'); process.exit(1); } fs.writeFileSync(file, s);
