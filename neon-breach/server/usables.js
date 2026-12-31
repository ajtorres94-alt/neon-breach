// The things on a map a team can use against the horde: oil drums that blow up, fire extinguishers that burst into a freezing cloud,
// and shop tables that can be thrown over into a doorway. Where they stand is authored in shared/campaign.js (map.props); numbers are USABLES in shared/outbreak.js.
import { USABLES as U } from '../shared/outbreak.js';
import { rayAABB, raycast } from '../shared/physics.js';
const r2 = (v) => Math.round(v * 100) / 100;

export class Usables {
  constructor(ob) {
    this.ob = ob; this.fuses = [];
    this.list = (ob.base.props || []).map(p => ({ ...p, hp: U[p.kind].hp, used: false, up: false, ent: true, dead: false, heat: 0 }));
    this.oil = this.list.filter(p => p.kind === 'oil'); this.ext = this.list.filter(p => p.kind === 'ext'); this.tables = this.list.filter(p => p.kind === 'table');
    for (const t of this.tables) { t.home = ob.base.dyn.find(d => d.id === t.id).box; t.wall = ob.base.dyn.find(d => d.id === t.id + 'b').box; }
  }
  /** The drum or extinguisher a bullet runs into within maxT. */
  hit(o, d, maxT) {
    let best = null;
    for (const p of this.list) {
      if (p.used || p.kind === 'table') continue; const dx = p.x - o[0], dz = p.z - o[2]; if (dx * d[0] + dz * d[2] < -1 || Math.abs(dx * d[2] - dz * d[0]) > 0.9) continue;
      const e = p.kind === 'ext', r = e ? 0.2 : 0.35, t = rayAABB(o[0], o[1], o[2], d[0], d[1], d[2], p.x - r, e ? p.y - 0.34 : 0, p.z - r, p.x + r, e ? p.y + 0.36 : 0.98, p.z + r); if (t >= 0 && t <= maxT + 0.06 && (!best || t < best.t)) best = { t, p };
    }
    return best;
  }
  damage(p, amt, by) { if (p.used) return; p.hp -= amt; if (p.hp <= 0) this.go(p, by ? by.id : 0); }
  go(p, owner) { if (p.used) return; p.used = p.dead = true; if (p.kind === 'oil') this.explode(p, owner); else this.burst(p, owner); }

  /** An oil drum: a blast, then burning oil on the ground. It doesn't care whose side you are on. */
  explode(p, owner) {
    const ob = this.ob, O = U.oil, t = ob.now; ob.setDyn(p.id, false); ob.room.emit({ e: 'oil', x: r2(p.x), y: p.y + 0.5, z: r2(p.z) });
    ob.blast({ x: p.x, y: p.y + 0.4, z: p.z }, O.radius, O.dmg, owner);
    ob.areas.push({ id: ob.nextEnt++, kind: 'fire', x: p.x, y: p.y, z: p.z, r: O.fireR, born: t, until: t + O.burn, owner });
    for (const s of ob.survivorsUp()) { const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz) || 1; if (d > O.radius || !ob.los(s, 1, { x: p.x, y: p.y, z: p.z }, 1.2)) continue; ob.damagePlayer(s, O.hurt * (1 - d / O.radius * 0.7), null, 'boom'); if (!s.down && !s.dead && !s.pinBy) ob.room.send(s, { t: 'kb', vx: r2(dx / d * 7), vy: 4, vz: r2(dz / d * 7) }); }
  }
  /** Any blast sets off the drums and extinguishers it reaches, one after the other. */
  caught(a, radius, owner) { for (const p of this.list) if (!p.used && p.kind !== 'table' && !this.fuses.some(f => f.p === p) && Math.hypot(p.x - a.x, p.z - a.z) < radius * 0.8) this.fuses.push({ p, owner, at: this.ob.now + U.oil.chain[0] + Math.random() * (U.oil.chain[1] - U.oil.chain[0]) });
    for (const t of this.tables) if (t.up && Math.hypot(t.door.x - a.x, t.door.z - a.z) < radius * 0.8) this.smash(t); }

  /** A fire extinguisher: everything near it reels, lets go of whoever it holds, and stays slow inside the cloud; fires go out. */
  burst(p, owner) {
    const ob = this.ob, E = U.ext, t = ob.now, x = p.x + Math.sin(p.yaw) * 1.4, z = p.z + Math.cos(p.yaw) * 1.4, near = (q) => Math.hypot(q.x - x, q.z - z) < E.radius && Math.abs(q.y) < 2 && !raycast(ob.map.boxes, [x, 1.3, z], this.dir(x, z, q), Math.max(0.1, Math.hypot(q.x - x, q.z - z) - 0.4));
    ob.areas = ob.areas.filter(a => !(a.kind === 'fire' && Math.hypot(a.x - x, a.z - z) < E.radius + a.r * 0.3));
    ob.areas.push({ id: ob.nextEnt++, kind: 'mist', x, y: p.y - 1.15, z, r: E.radius, born: t, until: t + E.time, owner }); ob.room.emit({ e: 'extb', x: r2(p.x), y: r2(p.y), z: r2(p.z), cx: r2(x), cz: r2(z) });
    for (const e of ob.ents) {
      if (e.dead || e.delay > t || !near(e)) continue; e.burnUntil = 0; if (e.pinV) ob.release(e.pinV, 'shove'); if (e.k === 'brute' || e.k === 'spider' || e.k === 'weeper' || e.trav || e.st === 'air' || e.st === 'lie') continue;
      const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz) || 1; if (e.st === 'idle') e.st = 'chase'; e.st = 'stun'; e.stunUntil = t + E.stun * (e.k === 'common' ? 1 : 0.7); e.vx = dx / d * 4; e.vz = dz / d * 4;
    }
    for (const q of ob.infectedPlayers()) if (q.alive && !q.ghost && near(q)) { if (q.pinV) ob.release(q.pinV, 'shove'); if (q.cls !== 'brute') q.stunUntil = t + 1; }
  }
  dir(x, z, q) { const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) || 1; return [dx / d, 0, dz / d]; }

  // ---- shop tables
  gap(b, p) { return Math.hypot(Math.max(b.x0, Math.min(b.x1, p.x)) - p.x, Math.max(b.z0, Math.min(b.z1, p.z)) - p.z); }
  tableNear(p) { let best = null, bd = 1.7; const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); for (const t of this.tables) { if (t.used) continue; const b = t.up ? t.wall : t.home, d = this.gap(b, p), cx = (b.x0 + b.x1) / 2 - p.x, cz = (b.z0 + b.z1) / 2 - p.z; if (d < bd && Math.abs(p.y - t.home.y0) < 1.6 && (d < 0.6 || (cx * fx + cz * fz) > 0)) { bd = d; best = t; } } return best; }
  /** Throw it into the doorway, or drag it back out. */
  turn(t, by) {
    const ob = this.ob, to = t.up ? t.home : t.wall, inside = (q, m) => q.x > to.x0 - m && q.x < to.x1 + m && q.z > to.z0 - m && q.z < to.z1 + m && Math.abs(q.y - to.y0) < 1.2;
    for (const p of ob.survivors()) if (p.alive && !p.dead && !p.closet && inside(p, 0.38)) { if (p.bot || p !== by) { if (!p.bot) { ob.room.emit({ e: 'doorno', why: 'SOMEONE IS IN THE WAY' }, by.id); return false; } } const alongX = to.x1 - to.x0 > to.z1 - to.z0, c = alongX ? (to.z0 + to.z1) / 2 : (to.x0 + to.x1) / 2, h = (alongX ? to.z1 - to.z0 : to.x1 - to.x0) / 2 + 0.45, s = Math.sign(alongX ? by.z - c : by.x - c) || 1; if (alongX) p.z = c + s * h; else p.x = c + s * h; if (!p.bot) ob.room.send(p, { t: 'tp', x: p.x, y: p.y, z: p.z }); }
    for (const e of [...ob.ents, ...ob.infectedPlayers()]) if (inside(e, 0.45)) { const alongX = to.x1 - to.x0 > to.z1 - to.z0, c = alongX ? (to.z0 + to.z1) / 2 : (to.x0 + to.x1) / 2, h = (alongX ? to.z1 - to.z0 : to.x1 - to.x0) / 2 + 0.6, s = -(Math.sign(alongX ? by.z - c : by.x - c) || 1); if (alongX) e.z = c + s * h; else e.x = c + s * h; if (!e.ent) ob.room.send(e, { t: 'tp', x: e.x, y: e.y, z: e.z }); }      // whoever is coming through is knocked back out
    ob.setDyn(t.up ? t.id + 'b' : t.id, false); t.up = !t.up; ob.setDyn(t.up ? t.id + 'b' : t.id, true); ob.room.emit({ e: 'tflip', id: t.id, up: t.up ? 1 : 0, by: by.id }); return true;
  }
  smash(t) { if (t.used) return; t.used = t.dead = true; this.ob.setDyn(t.id + 'b', false); this.ob.setDyn(t.id, false); this.ob.room.emit({ e: 'tbreak', id: t.id }); t.up = false; }
  pound(t, amt) { if (this.ob.now > (t.soundAt || 0)) { t.soundAt = this.ob.now + 0.4; this.ob.room.emit({ e: 'thit', id: t.id }); } t.hp -= amt; if (t.hp <= 0) this.smash(t); }
  /** The table in this one's way, if it is held up by one. */
  blocking(e) { for (const t of this.tables) if (t.up && Math.abs(e.y - t.home.y0) < 1.05 && this.gap(t.wall, e) < 1.0) return t; return null; }

  /** For a survivor bot: a drum with a crowd round it and nobody of ours near. */
  keg(p) {
    const ob = this.ob;
    for (const o of this.oil) {
      if (o.used) continue; const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < U.oil.radius + 1.5 || d > 24) continue; if (ob.ents.filter(e => !e.dead && e.st !== 'idle' && Math.hypot(e.x - o.x, e.z - o.z) < 3.4).length < 5) continue;
      if (ob.survivorsUp().some(s => Math.hypot(s.x - o.x, s.z - o.z) < U.oil.radius + 0.8)) continue; const a = [p.x, p.y + 1.62, p.z], v = [o.x - a[0], 0.6 - a[1], o.z - a[2]], l = Math.hypot(...v); if (!raycast(ob.map.boxes, a, v.map(q => q / l), l - 0.6)) return { a: o, k: 'oil', d, hy: 0.6, sh: false };
    }
    return null;
  }
  tick(dt, t) {
    const ob = this.ob;
    for (let i = this.fuses.length - 1; i >= 0; i--) { const f = this.fuses[i]; if (f && t >= f.at) { this.fuses.splice(i, 1); this.go(f.p, f.owner); } }
    const fires = ob.areas.filter(a => a.kind === 'fire'), mist = ob.areas.filter(a => a.kind === 'mist');
    if (fires.length) for (const p of this.oil) if (!p.used) { const f = fires.find(a => Math.hypot(a.x - p.x, a.z - p.z) < a.r + 0.2); if (f) { p.heat += dt; if (p.heat > U.oil.heat) this.go(p, f.owner); } }
    if (mist.length) for (const e of ob.ents) if (mist.some(a => Math.hypot(e.x - a.x, e.z - a.z) < a.r && e.y < a.y + 2.2 && e.y > a.y - 1)) e.mistUntil = t + 0.2;
    if (this.tables.some(q => q.up)) for (const e of ob.ents) if (e.st === 'charge') { const q = this.blocking(e); if (q) this.smash(q); }
  }
}
