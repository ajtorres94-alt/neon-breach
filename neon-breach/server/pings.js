// Pings: checks what a player points out, tells the team, and has the AI teammates answer and act on it. What there is to point out: shared/pings.js.
import { PINGS, TOKENS, REFILL } from '../shared/pings.js';
import { INF, ITEMS } from '../shared/outbreak.js';
import { WEAPONS, MELEE } from '../shared/weapons.js';
import { wants } from './survivorbots.js';
const r2 = (v) => Math.round(v * 100) / 100, INFECTED_MAY = new Set(['go', 'danger', 'prey', 'thanks', 'regroup']);

export class Pings {
  constructor(ob) { this.ob = ob; this.n = 0; this.live = new Map(); this.say = []; }
  /** m: { k, i: id of what was pinged, p: [x, y, z] } from client p. */
  call(p, m) {
    const ob = this.ob, room = ob.room, t = ob.now, K = m.k === 'ack' || Object.hasOwn(PINGS, m.k) ? m.k : null; if (!K || room.phase !== 'play' || p.dead || p.closet) return;
    const surv = p.team === 0; if (surv ? !p.alive && !p.down : !p.alive && !p.ghost || !INFECTED_MAY.has(K)) return;
    const b = p.pingTok ||= { n: TOKENS, at: t }; b.n = Math.min(TOKENS, b.n + (t - b.at) / REFILL); b.at = t; if (b.n < 1) return;
    if (K === 'ack') { const q = this.live.get(m.i | 0); if (q && q.by !== p.id && q.team === p.team && t < q.until && !q.ack.has(p.id)) { b.n--; this.ack(q, p); } return; }
    const P = PINGS[K], at = P.me ? [p.x, p.y, p.z] : this.place(p, K, m); if (!at) return; b.n--;
    const q = { n: ++this.n, by: p.id, team: p.team, k: K, i: m.i | 0, p: at.slice(0, 3), a: at[4] || null, until: t + P.life, ack: new Set() };
    if (P.life) { const mine = [...this.live.values()].filter(x => x.by === p.id); if (mine.length > 2) this.live.delete(mine[0].n); this.live.set(q.n, q); }
    const old = K === 'danger' && [...this.live.values()].find(x => x.by === p.id && x.k === 'go' && t - (x.until - PINGS.go.life) < 1); if (old) this.live.delete(old.n);          // a second tap turned it into a warning
    this.tell(p.team, { e: 'call', ...(old ? { x: old.n } : {}), n: q.n, id: p.id, k: K, i: q.i, p: q.p.map(r2), ...(at[3] ? { w: at[3] } : {}) }); if (surv) this.react(p, q);
  }
  /** Is it there? Returns [x, y, z, name, the thing itself] or null. */
  place(p, K, m) {
    const ob = this.ob, room = ob.room, i = m.i | 0, near = (x, z, d) => Math.hypot(x - p.x, z - p.z) < d;
    if (K === 'foe' || K === 'horde') { const e = i < 0 ? room.players.get(-i) : ob.ents.find(e => e.id === i && !e.dead && e.st !== 'lie'); if (!e || e.team === 0 || e.team === 1 && (!e.alive || e.ghost) || !near(e.x, e.z, 95)) return null; const k = e.v || e.k || e.cls; if (K === 'horde') { const n = ob.ents.filter(q => q.k === 'common' && !q.dead && Math.hypot(q.x - e.x, q.z - e.z) < 7).length; return [e.x, e.y, e.z, n > 7 ? 'HORDE' : n > 2 ? 'INFECTED, ' + n : 'INFECTED', e]; } return [e.x, e.y, e.z, INF[k] ? INF[k].name.toUpperCase() : 'INFECTED', e]; }
    if (K === 'item') { const s = room.pickups[i]; if (!s || !s.active || !near(s.x, s.z, 60)) return null; const d = WEAPONS[s.kind] || MELEE[s.kind] || ITEMS[s.kind]; return [s.x, s.y, s.z, s.kind === 'ammo' ? 'AMMO' : s.kind.startsWith('part') ? 'GUN PART' : d && d.name ? d.name.toUpperCase() : s.kind.toUpperCase(), s]; }
    if (K === 'revive' || K === 'free' || K === 'mate' || K === 'prey') { const q = room.players.get(i); if (!q || q === p || q.team !== 0 || q.dead || K === 'revive' && !q.down || K === 'free' && !q.pinBy || (K === 'prey') !== (p.team === 1)) return null; return [q.x, q.y, q.z, q.name.toUpperCase(), q]; }
    const list = K === 'drum' ? ob.use.oil : K === 'ext' ? ob.use.ext : null; if (list) { const o = list.find(o => !o.used && Math.hypot(o.x - (m.p || [])[0], o.z - (m.p || [])[2]) < 1.5); return o && near(o.x, o.z, 60) ? [o.x, o.y, o.z, null, o] : null; }
    const q = m.p, M = ob.map; return Array.isArray(q) && q.length === 3 && q.every(Number.isFinite) && Math.abs(q[0]) < M.hx + 5 && Math.abs(q[2]) < M.hz + 5 && q[1] > -8 && q[1] < 30 && near(q[0], q[2], 110) ? [q[0], q[1], q[2]] : null;
  }
  tell(team, ev) { for (const q of this.ob.room.humans) if (q.team === team) this.ob.room.emit(ev, q.id); }
  ack(q, who) { q.ack.add(who.id); this.tell(q.team, { e: 'callack', n: q.n, id: who.id }); }
  /** What the AI teammates make of it. Each gets an order of its own (read in server/survivorbots.js); the nearest of them answers. */
  react(p, q) {
    const ob = this.ob, t = ob.now, d = (b) => Math.hypot(b.x - q.p[0], b.z - q.p[2]), A = ob.survivorsUp().filter(b => b.bot && !b.pinBy && b.grp === p.grp).sort((a, c) => d(a) - d(c)); if (!A.length) return; let who = [];
    const give = (L, o) => { for (const b of L) b.order = { k: q.k, n: q.n, a: q.a, p: q.p, by: p, ...o }; who = L; };
    if (q.k === 'item') { const b = A.find(b => d(b) < 32 && wants(b, q.a.kind)); if (b) give([b], { until: t + 14 }); }
    else if (q.k === 'foe' || q.k === 'free') give(A.filter(b => d(b) < 34), { until: t + 8, a: q.k === 'free' ? ob.ents.find(e => e.id === q.a.pinBy) || q.a : q.a });
    else if (q.k === 'drum') { const b = A.find(b => d(b) < 26); if (b) give([b], { until: t + 7 }); }
    else if (q.k === 'go' || q.k === 'hold' || q.k === 'regroup' || q.k === 'mate') give(A.filter(b => d(b) < 50 && b !== q.a), { until: t + ({ go: 9, hold: 20, regroup: 9, mate: 10 })[q.k] });
    else if (q.k === 'revive' || q.k === 'help') who = A.filter(b => d(b) < 30);
    if (who.length) this.say.push({ at: t + 0.45 + Math.random() * 0.5, q, b: who[0] });
  }
  tick(t) {
    for (let i = this.say.length - 1; i >= 0; i--) { const s = this.say[i]; if (t < s.at) continue; this.say.splice(i, 1); if (!s.b.dead && s.b.alive !== false && !s.b.pinBy) this.ack(s.q, s.b); }
    for (const [n, q] of this.live) if (t > q.until) this.live.delete(n);
  }
}
