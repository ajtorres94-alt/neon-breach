// The small things that make a figure look alive (client/life.js): in the right order, at the right pace, and never out of hand.
import { live, plant, STILL } from '../client/life.js';
import { poseSoldier, pose } from '../client/models.js';
import fs from 'node:fs';
let bad = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) bad++; }, dt = 1 / 60, base = { x: 0, y: 0, z: 0, yaw: 0, sp: 0 };
{ // five minutes of standing about
  let blinks = [], shut = false, jumps = 0, last = 0, lo = 9, hi = -9, maxGaze = 0; for (let t = 0; t < 300; t += dt) { const r = live(1, t, base), b = r.B[0] > 0.9; if (b && !shut) blinks.push(t); shut = b; if (Math.abs(r.B[4] - last) > 0.012) jumps++; last = r.B[4]; lo = Math.min(lo, r.breath); hi = Math.max(hi, r.breath); maxGaze = Math.max(maxGaze, Math.abs(r.B[4])); }
  const gap = blinks.slice(1).map((v, i) => v - blinks[i]), mean = gap.reduce((a, b) => a + b, 0) / gap.length; ok(mean > 2.5 && mean < 5.5, `they blink every ${mean.toFixed(1)} s`); ok(Math.max(...gap) - Math.min(...gap) > 0.8, 'and never like a metronome'); ok(jumps > 100, 'the eyes keep darting about'); ok(maxGaze < 0.55, 'without leaving their sockets'); ok(hi - lo > 1, 'the chest rises and falls');
}
{ // something appears on the right
  let eye = 0, head = 0, back = 0; for (let t = 0; t < 4; t += dt) { const r = live(2, t, { ...base, look: t > 2 ? [9, 1.6, -9] : [0, 1.6, -9] }); if (t < 2.02) continue; const e = -r.B[4], h = -r.head[0], c = -(r.chestYaw || 0); if (!eye && e > 0.3) eye = t - 2; if (!head && h > 0.3) head = t - 2; if (!back && c > 0.09) back = t - 2; }
  ok(eye && head && back && eye < 0.09 && head > eye + 0.09 && back > head, `eyes first (${eye.toFixed(2)} s), then the head (${head.toFixed(2)} s), then the back (${back.toFixed(2)} s)`);
}
{ // running, turning, stopping
  let x = 0, z = 0, yaw = 0, hair = 0, coat = 0, bank = 0, trail = 0; for (let t = 0; t < 12; t += dt) { const sp = t < 9 ? 8 : 0; if (t > 5 && t < 6.5) yaw += 1.6 * dt; x -= Math.sin(yaw) * sp * dt; z -= Math.cos(yaw) * sp * dt; const r = live(3, t, { x, y: 0, z, yaw, sp }); hair = Math.max(hair, Math.hypot(r.B[8], r.B[9], r.B[10])); coat = Math.max(coat, Math.hypot(r.B[12], r.B[13], r.B[14])); if (t > 5.5 && t < 6.4) bank = r.bank; if (t > 4 && t < 5) trail = r.B[14]; if (t > 8.9 && t < 9) ok(r.tired > 0.7, 'nine seconds of sprinting leave them panting') || (t += 0.1); }
  ok(bank > 0.05 && bank < 0.25, `they lean into a turn to the left (${bank.toFixed(2)})`); ok(trail > 0.04, 'the coat trails behind'); ok(hair < 0.056 && coat < 0.171, 'nothing flies off');
}
{ // out into the rain
  let up = 0, t = 0; for (; t < 3; t += dt) live(4, t, base); for (; t < 4.5; t += dt) up = Math.max(up, live(4, t, { ...base, rain: 1 }).shield); ok(up > 0.9, 'a hand goes up over the eyes on the way out into the rain'); const r = live(4, t, { ...base, rain: 1 }); ok(r.hunch > 0.8 && r.B[3] > 0.4, 'shoulders up, eyes narrowed'); let busy = 0; for (t = 0; t < 3; t += dt) live(5, t, base); for (; t < 4.5; t += dt) busy = Math.max(busy, live(5, t, { ...base, rain: 1, busy: true }).shield); ok(busy < 0.01, 'but not with both hands on a gun that is firing');
}
{ // one foot on a step
  const boxes = [{ x0: -5, x1: 0, y0: -1, y1: 0, z0: -5, z1: 5 }, { x0: 0, x1: 5, y0: 0, y1: 0.18, z0: -5, z1: 5 }]; let low = 0, F; for (let t = 0; t < 1; t += dt) { live(6, t, { ...base, y: 0.18 }); F = [[-0.1, 0.28, 0], [0.1, 0.28, 0]]; low = plant(6, t, boxes, F, 0.18); }
  ok(Math.abs(F[0][1] - 0.10) < 0.005 && Math.abs(F[1][1] - 0.28) < 0.005, 'each foot stands on its own step'); ok(Math.abs(low + 0.18) < 0.005, 'and the hips come down for the lower one');
}
{ // nothing tears with all of it on
  const idx = JSON.parse(fs.readFileSync(new URL('../client/models/models.json', import.meta.url))); let nan = 0; const lf = { ...STILL, B: new Float32Array(16), head: [0.9, -0.4], chest: 0.05, bank: 0.24, breath: 1.5, lift: 0.01, hunch: 1, chestYaw: 0.3 };
  for (const n of ['common_a', 'lurker', 'vanguard']) for (let s = 0; s < 30; s++) if (pose(idx[n].j, { id: s, k: n.split('_')[0], rx: 0, ry: 0, rz: 0, ra: s, st: s % 3, walk: s, speed: s % 6, seed: (s + 0.5) / 30, atk: 9, lf, steps: [-0.2, 0.1] }, s * 0.3, {}).B.some(v => !Number.isFinite(v))) nan++;
  const J = idx.op_lawyer.j, q = { hip: [0, 0.9, 0], yaw: 0, pit: 0, roll: 0, twist: 0, headPitch: 0, headYaw: 0.9, ankles: [[-0.1, 0.1, 0], [0.1, 0.1, 0]], kneeHint: [0, 0, -1], wrists: [[-0.1, 1.2, -0.4], [0.1, 1.2, -0.3]], elbowHint: () => [0, -1, 0], lf }; if (poseSoldier(J, q).B.some(v => !Number.isFinite(v))) nan++; ok(!nan, 'every pose holds together');
}
console.log(bad ? `LIFE: ${bad} PROBLEMS` : 'Life OK'); process.exit(bad ? 1 : 0);
