// Runs the tests several at a time.   node tools/tests.js            all of them (npm test)
//                                     node tools/tests.js --quick    only what the files you changed can break, in about a minute (npm run quick)
//                                     node tools/tests.js --shard 2/6   one sixth of them (what each machine on GitHub does)
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), arg = process.argv.slice(2), cores = Math.max(1, Math.min(8, +process.env.JOBS || os.cpus().length));
// test [arguments]: seconds it took, two at a time, on a two-core machine. A new test goes in here, or nobody runs it (checked below).
const MAPS = ['blackout', 'underpass', 'harbor', 'harrow'], LIST = { ...Object.fromEntries(MAPS.map(m => [`sim-outbreak ${m} 15 normal`, 50])), 'versus 4': 128, 'versus 1': 112, 'versus 2': 111, 'versus 3': 111, 'versus 5': 107, 'standing-on-props': 77, 'validate-campaign': 36, paths: 31, split: 22, vanguard: 22, horde: 21, models: 18, windows: 15, melee: 8, parts: 8, usables: 7, boot: 6, deaths: 5, ragdoll: 5, hits: 10, pinned: 1, 'room-to-lie': 18, valve: 6, manners: 1, fire: 6, tuning: 4, harrow: 5, spider: 5, ghost: 4, 'sim-bots': 3, specials: 3, impacts: 3, lights: 3, 'vote-call': 2, ping: 4, limbs: 5, life: 2, glb: 4, kinematics: 2, caralarm: 4, streaks: 1, 'physics-walk': 1, wrists: 1, cameras: 1, 'validate-maps': 1, visuals: 1, combat: 1 };
const file = (t) => path.join(ROOT, 'test', t.split(' ')[0] + '.js'), all = Object.keys(LIST), known = new Set(all.map(t => t.split(' ')[0] + '.js')), stray = fs.readdirSync(path.join(ROOT, 'test')).filter(f => f.endsWith('.js') && !known.has(f) && f !== 'mapview.js');
if (stray.length) { console.error('Not in the list of tools/tests.js, so never run: ' + stray.join(', ')); process.exit(1); }
const cost = (l) => l.reduce((a, t) => a + LIST[t], 0);

/** Every file of ours a file pulls in, and how many steps away. */
function reach(start) {
  const d = new Map([[start, 0]]), q = [start];
  while (q.length) { const f = q.shift(); if (!/\.m?js$/.test(f) || !fs.existsSync(f)) continue; for (const m of fs.readFileSync(f, 'utf8').matchAll(/['"`]((?:\.{1,2}|\/shared)\/[\w./-]+\.(?:js|json|bin))['"`]/g)) { const g = m[1].startsWith('/shared') ? path.join(ROOT, m[1]) : path.resolve(path.dirname(f), m[1]); if (!d.has(g)) { d.set(g, d.get(f) + 1); q.push(g); } } }
  return d;
}
function quick() {
  const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean); } catch { return []; } }, top = git('rev-parse', '--show-toplevel')[0] || ROOT, i = arg.indexOf('--since');
  const since = i >= 0 ? arg[i + 1] : 'origin/main', changed = [...new Set([...git('diff', '--name-only', since), ...git('ls-files', '-o', '--exclude-standard', '--full-name')])].map(f => path.join(top, f));
  const code = changed.filter(f => /[\\/](client|server|shared|test)[\\/]/.test(f)); console.log(`${changed.length} changed file${changed.length === 1 ? '' : 's'}: ${changed.map(f => path.relative(ROOT, f)).slice(0, 12).join(', ')}${changed.length > 12 ? ' ...' : ''}`); if (!code.length) return ['boot'];
  const near = all.map(t => { const d = reach(file(t)); return [t, Math.min(...code.map(f => f.includes(path.join('client', 'models')) && t === 'models' ? 1 : d.get(f) ?? 99))]; }).filter(q => q[1] < 99).sort((a, b) => a[1] - b[1] || LIST[a[0]] - LIST[b[0]]);
  const pick = ['boot'], room = 45 * Math.min(cores, 4); let skipped = []; for (const [t] of near) if (t !== 'boot') { if (LIST[t] <= 25 && cost(pick) + LIST[t] <= room) pick.push(t); else skipped.push(t); }
  if (skipped.length) console.log(`Left to GitHub: ${skipped.join(', ')}`); return pick;
}
function shard(s) { const [i, n] = s.split('/').map(Number), b = Array.from({ length: n }, () => []); for (const t of [...all].sort((a, b) => LIST[b] - LIST[a])) b.sort((x, y) => cost(x) - cost(y))[0].push(t); return b.sort((x, y) => x[0] < y[0] ? -1 : 1)[i - 1]; }
const run = arg.includes('--quick') ? quick() : arg.includes('--shard') ? shard(arg[arg.indexOf('--shard') + 1]) : all;
const t0 = Date.now(), queue = [...run].sort((a, b) => LIST[b] - LIST[a]), failed = []; console.log(`${queue.length} tests, ${cores} at a time`);
await Promise.all(Array.from({ length: cores }, async () => {
  while (queue.length) { const t = queue.shift(), s = Date.now(), [, ...a] = t.split(' '); let out = ''; const code = await new Promise(r => { const p = spawn('node', [file(t), ...a], { cwd: ROOT }); p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); const k = setTimeout(() => { out += '\ntook too long\n'; p.kill('SIGKILL'); }, 12 * 60000); p.on('close', c => { clearTimeout(k); r(c); }); }); console.log(`${code === 0 ? '✓' : '✗'} ${t}  ${((Date.now() - s) / 1000).toFixed(0)} s`); if (code !== 0) { failed.push(t); console.log(out.split('\n').slice(-60).join('\n')); } }
}));
console.log(`\n${failed.length ? 'FAILED: ' + failed.join(', ') : 'All passed'} in ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(failed.length ? 1 : 0);
