// Cars a Brute can hit (shared/loose.js says which). One blow sends a car sliding and spinning down the street: whoever it runs into goes down, the horde in its way dies,
// and it stays where it stops, as solid as before. It never comes to rest where it would shut a street: then it is knocked aside, or to pieces.
import { CARHIT as C, CARALARM, FLING } from '../shared/outbreak.js';
import { carBoxes } from '../shared/loose.js';
import { hitBox, floorAt, raycast } from '../shared/physics.js';
const r2 = (v) => Math.round(v * 100) / 100, G = 20;

export class Cars {
  constructor(ob) { this.ob = ob; this.list = (ob.base.loose || []).map(c => ({ i: c.i, x: c.x, y: c.y, z: c.z, yaw: 0, alongZ: c.alongZ, boxes: c.boxes, fly: null, moved: false, gone: false, paint: c.deco.paint, armed: !!c.alarm, until: 0 })); this.cut = new Set(); }
  fresh() { const ob = this.ob; ob.cells = new Map(); ob.fieldAt = 0; ob.wayFields = []; ob.walls.cut = this.cut; }
  /** The nearest one this Brute could hit from here; towards (ux, uz) if given. */
  near(p, reach = C.reach, ux = 0, uz = 0) {
    let best = null, bd = reach; for (const c of this.list) { if (c.gone || c.fly || Math.abs(c.y - p.y) > 1.5) continue; const a = c.boxes[0], dx = c.x - p.x, dz = c.z - p.z, l = Math.hypot(dx, dz) || 1, d = Math.hypot(Math.max(a.x0, Math.min(a.x1, p.x)) - p.x, Math.max(a.z0, Math.min(a.z1, p.z)) - p.z); if (d < bd && (!ux && !uz || (dx * ux + dz * uz) / l > 0.35)) { bd = d; best = c; } } return best;
  }
  /** Something hit this car. If its alarm is still on, everything for streets around hears it, once. */
  alarm(c, by) {
    if (!c.armed || c.gone) return false; const ob = this.ob, d = ob.director; c.armed = false; c.until = ob.now + CARALARM.secs; const own = d.panics.find(q => q.way === -1);
    if (!own || own.until < c.until) d.startPanic(CARALARM.secs, 0.4, Math.max(CARALARM.mob, own ? own.mob || 0 : 0)); for (const e of ob.ents) if (e.k === 'common' && e.st === 'idle' && Math.hypot(e.x - c.x, e.z - c.z) < 45 && by && !by.ent) { e.st = 'chase'; e.tgt = by.id; }
    ob.room.emit({ e: 'caralarm', c: c.i, by: by && !by.ent ? by.id : 0, x: r2(c.x), y: r2(c.y + 0.9), z: r2(c.z) }); return true;
  }
  /** A shot or a blow stopped at o + d * T: was that a car? The AI survivors know better than to count. */
  struck(o, d, T, by) {
    if (by && by.bot) return; const x = o[0] + d[0] * T, y = o[1] + d[1] * T, z = o[2] + d[2] * T, e = 0.06; for (const c of this.list) if (c.armed && !c.fly && c.boxes.some(b => x > b.x0 - e && x < b.x1 + e && y > b.y0 - e && y < b.y1 + e && z > b.z0 - e && z < b.z1 + e)) return this.alarm(c, by);
  }
  blasted(a, r, by) { for (const c of this.list) if (c.armed && !c.gone && Math.abs(c.y - a.y) < 3 && Math.hypot(c.x - a.x, c.z - a.z) < r + 1.2) this.alarm(c, by); }
  ringing() { return this.list.filter(c => c.until).map(c => [c.i, !c.gone && c.until > this.ob.now ? 1 : 2]); }
  /** Nothing solid between a car and somebody: worth hitting at them. */
  clear(c, t) { const d = Math.hypot(t.x - c.x, t.z - c.z); if (d < 1 || d > C.sight) return false; return !raycast(this.ob.map.boxes.filter(b => !c.boxes.includes(b)), [c.x, c.y + 0.9, c.z], [(t.x - c.x) / d, 0, (t.z - c.z) / d], Math.max(0.1, d - 1)); }
  hit(c, ux, uz, by) {
    const ob = this.ob, l = Math.hypot(ux, uz) || 1; this.alarm(c, by); this.lift(c); c.moved = true;
    c.fly = { vx: ux / l * C.speed, vz: uz / l * C.speed, vy: C.lift, spin: (Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 3), by, hit: new Set(), t0: ob.now, bumps: 0 };
    ob.room.emit({ e: 'carhit', i: by ? by.id : 0, c: c.i, x: r2(c.x), y: r2(c.y + 0.8), z: r2(c.z) }); this.fresh();
  }
  lift(c) { const B = this.ob.map.boxes; for (const b of c.boxes) { const i = B.indexOf(b); if (i >= 0) B.splice(i, 1); } this.recut(); }
  recut() { this.cut.clear(); for (const c of this.list) if (c.moved && !c.fly && !c.gone) for (const i of this.under(c.boxes[0])) this.cut.add(i); }
  under(b) { const out = [], N = this.ob.map.nav, c = N.cell, g = N.grid; for (let x = Math.floor((b.x0 - 1 + N.hx) / c); x <= Math.floor((b.x1 + 1 + N.hx) / c); x++) for (let z = Math.floor((b.z0 - 1 + N.hz) / c); z <= Math.floor((b.z1 + 1 + N.hz) / c); z++) for (const n of g.get(x + ',' + z) || []) if (n.x > b.x0 - 0.35 && n.x < b.x1 + 0.35 && n.z > b.z0 - 0.35 && n.z < b.z1 + 0.35 && Math.abs(n.y - b.y0) < 1.2) out.push(n.i); return out; }
  tick(dt, t) {
    for (const c of this.list) {
      const f = c.fly; if (!f) continue; const ob = this.ob; let sp = Math.hypot(f.vx, f.vz);
      for (let k = 0; k < 4; k++) {
        const nx = c.x + f.vx * dt / 4, nz = c.z + f.vz * dt / 4, near = ob.around(nx, nz);
        if (hitBox(near, nx, c.y + 0.4, c.z, 0.95, 0.9)) { f.vx *= -0.25; f.bumps++; } else c.x = nx; if (hitBox(near, c.x, c.y + 0.4, nz, 0.95, 0.9)) { f.vz *= -0.25; f.bumps++; } else c.z = nz;
        if (f.bumps && !f.rang) { f.rang = true; ob.room.emit({ e: 'carwall', x: r2(c.x), y: r2(c.y + 0.8), z: r2(c.z) }); }
      }
      f.vy -= G * dt; const fy = floorAt(ob.around(c.x, c.z), c.x, c.z, c.y + 0.7); let down = false; if (c.y + f.vy * dt <= fy) { if (f.vy < -4 && !f.dull) { f.dull = true; ob.room.emit({ e: 'carwall', x: r2(c.x), y: r2(c.y + 0.3), z: r2(c.z) }); } c.y = fy; f.vy = f.vy < -3 ? -f.vy * 0.25 : 0; down = true; } else c.y += f.vy * dt;
      if (down && sp > 0.01) { const q = Math.max(0, 1 - C.drag * dt / sp); f.vx *= q; f.vz *= q; f.spin *= 1 - 1.6 * dt; } c.yaw += f.spin * dt; sp = Math.hypot(f.vx, f.vz);
      if (sp > 3.5) {
        for (const s of ob.survivorsUp()) if (!f.hit.has(s) && Math.hypot(s.x - c.x, s.z - c.z) < 1.9 && s.y < c.y + 1.7 && s.y > c.y - 1.6) {
          f.hit.add(s); const by = f.by && f.by.ent ? { ...f.by, x: c.x, z: c.z } : f.by; ob.damagePlayer(s, C.dmg * 2 / ob.diff.dmg, by || null, 'car', false); if (s.pinBy) ob.release(s, 'punch'); ob.fling(s, f.vx, f.vz, 'car'); ob.room.emit({ e: 'flesh', v: s.id });
        }
        for (const e of ob.ents) if (!e.dead && !f.hit.has(e) && e !== f.by && e.k !== 'brute' && Math.hypot(e.x - c.x, e.z - c.z) < 1.8 && Math.abs(e.y - c.y) < 1.6) { f.hit.add(e); ob.strike(e, [f.vx, 0, f.vz], 6, null, 2); ob.damageEnt(e, e.k === 'common' ? 999 : 120, null, 'car', false); }
      }
      if (down && sp < 0.6 || t - f.t0 > 5) this.settle(c);
    }
  }
  /** Where it stops it becomes solid again: square to the street, touching nothing, with a way left round it. */
  settle(c) {
    const ob = this.ob, turns = Math.round(c.yaw / (Math.PI / 2)), along = ob.base.loose[c.i].alongZ !== (Math.abs(turns) % 2 === 1); c.fly = null;
    const ok = (x, z, al) => { const B = carBoxes(x, c.y, z, al, c.paint), a = B[0], hit = ob.map.boxes.some(b => !b.clip && b.x1 > a.x0 + 0.02 && b.x0 < a.x1 - 0.02 && b.z1 > a.z0 + 0.02 && b.z0 < a.z1 - 0.02 && b.y1 > c.y + 0.3 && b.y0 < c.y + 1.5); return hit || !this.passable(B[0]) ? null : B; };
    let got = null; for (const r of [0, 0.5, 1, 1.5, 2.2, 3]) { for (let k = 0; k < (r ? 8 : 1) && !got; k++) for (const q of [0, 1]) { const x = c.x + Math.cos(k * 0.785) * r, z = c.z + Math.sin(k * 0.785) * r, al = q ? !along : along, B = ok(x, z, al); if (B) { got = { x, z, al, B, q }; break; } } if (got) break; }
    if (!got) { c.gone = true; ob.room.emit({ e: 'cargone', x: r2(c.x), y: r2(c.y + 0.6), z: r2(c.z) }); this.recut(); this.fresh(); return; }
    c.x = got.x; c.z = got.z; c.alongZ = got.al; c.yaw = (turns + got.q) * Math.PI / 2; c.boxes = got.B; ob.map.boxes.push(...got.B); this.recut();
    const a = got.B[0]; for (const e of [...ob.ents, ...ob.survivors(), ...ob.infectedPlayers()]) if (e.x > a.x0 - 0.4 && e.x < a.x1 + 0.4 && e.z > a.z0 - 0.4 && e.z < a.z1 + 0.4 && e.y < a.y1 && e.y > a.y0 - 1 && !e.ghost) {       // nobody is left standing inside it
      const o = [[a.x0 - 0.5, e.z], [a.x1 + 0.5, e.z], [e.x, a.z0 - 0.5], [e.x, a.z1 + 0.5]].filter(([x, z]) => !hitBox(ob.map.boxes, x, e.y + 0.6, z, 0.32, 1)).sort((p, q) => Math.hypot(p[0] - e.x, p[1] - e.z) - Math.hypot(q[0] - e.x, q[1] - e.z))[0]; if (o) { e.x = o[0]; e.z = o[1]; } else e.y = a.y1 + 0.65; if (!e.ent && !e.bot) ob.room.send(e, { t: 'tp', x: e.x, y: e.y, z: e.z }); } this.fresh();
  }
  /** With a car on these nodes, can everybody round it still get to everybody else? */
  passable(b) {
    const nav = this.ob.map.nav, cut = new Set([...this.cut, ...this.under(b)]), flow = this.ob.base.flow, rim = new Set(); for (const i of this.under(b)) for (const j of nav.nodes[i].links) if (!cut.has(j) && flow[j] < Infinity) rim.add(j); if (rim.size < 2) return true;
    const [first] = rim, seen = new Set([first]), q = [first], cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; while (q.length) for (const j of nav.nodes[q.shift()].links) { const n = nav.nodes[j]; if (!seen.has(j) && !cut.has(j) && Math.hypot(n.x - cx, n.z - cz) < 16) { seen.add(j); q.push(j); } } return [...rim].every(i => seen.has(i));
  }
  state() { return this.list.filter(c => c.moved).map(c => [c.i, r2(c.x), r2(c.y), r2(c.z), r2(c.yaw), c.gone ? 2 : c.fly ? 1 : 0, c.alongZ ? 1 : 0]); }
}
