// Outbreak rules for a room: survivors (downs, revives, items, safe rooms), the infected (horde + specials + bosses,
// AI or player-controlled), the Director, chapter flow for Campaign and the two halves of Versus.
import { Cars } from './cars.js';
import { DEFAULT, family } from '../shared/tuning.js';
import { P, raycast, rayAABB, hitBox, floorAt, norm3, dirFromAngles } from '../shared/physics.js';
import { nearestNode, findPath } from '../shared/nav.js';
import { getMap, drawMap, drawSplit, inEnd, roomOf } from '../shared/maps.js';
import { WEAPONS, WEAPON_IDS, MELEE, isSide, slotOf } from '../shared/weapons.js';
import { LIMB, UNBAR, FLING, CARHIT, USABLES, SURV, INF, ITEMS, SPECIALS, DIRECTOR, HELI, DIFFICULTY, ST, KIND_IDS, BODY, isCommon, THROW, HITS, VAULT, LAID, VALVE, ACID } from '../shared/outbreak.js';
import { burnPlan, burnMap } from '../shared/fire.js';
import { Usables } from './usables.js';
import { Director } from './director.js';
import { buildField, wayCosts, downhill, climbFrom } from './fields.js';
import { obWeapon, partOf, slotOk, withPart, EMPTY, PART_KINDS } from '../shared/gunsmith.js';
import { survivorBotThink } from './survivorbots.js';
import { Pings } from './pings.js';

const r2 = (v) => Math.round(v * 100) / 100;
const rnd = (a, b) => a + Math.random() * (b - a);
const pickHeli = () => { let r = Math.random() * HELI.drops.reduce((n, d) => n + d[1], 0); for (const [k, w] of HELI.drops) if ((r -= w) < 0) return k === 'part' ? PART_KINDS[(Math.random() * PART_KINDS.length) | 0] : k; return 'pills'; };
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const GRAV = 24;
const inZone = (z, x, zz) => z && x > z.x0 && x < z.x1 && zz > z.z0 && zz < z.z1;

/** Who pays no heed to fire, and how many of the commons are too far gone to (by seed). */
const BOLD = new Set(['brute', 'spider', 'vanguard', 'weeper']), RECKLESS = 0.3;
export class Outbreak {
  /** carry: per-player state kept between chapters (hp, weapons, items). layout: fixed choices to replay (Versus second half). */
  /** One of the numbers in shared/tuning.js, as this room has it. */
  tn(id) { const t = this.room.tune; return t && t[id] != null ? t[id] : DEFAULT[id]; }
  constructor(room, carry = new Map(), layout = null) {
    this.room = room;
    const base = getMap((layout && layout.key) || (room.settings.mode === 'campaign' ? drawSplit(room.settings.map, [...room.players.values()].filter(p => p.team === 0).length) : drawMap(room.settings.map, room.arrive)));
    this.base = base;
    this.map = Object.create(base);
    this.map.boxes = base.boxes.slice();
    room.map = this.map;
    this.versus = room.settings.mode === 'versus';
    this.carry = carry;
    this.now = Date.now() / 1000;
    this.pings = new Pings(this); this.ents = []; this.struck = new Set(); this.projs = []; this.areas = []; this.nextEnt = 100000;
    this.director = new Director(this);
    // dynamic geometry: one barricade per route pair, gates and closet doors start closed
    this.layout = layout || this.makeLayout();
    this.closed = new Set(); this.walls = new Set(); this.doors = new Map();      // closed: every shut piece; walls: the ones that block the way for good (a safe-room door can be opened, so paths go through it)
    for (const d of base.dyn) if (this.layout.closed.includes(d.id)) this.setDyn(d.id, true);
    this.use = new Usables(this); this.cars = new Cars(this);
    this.field = null; this.wayFields = []; this.wayN = 0; this.wayAt = 0; this.fieldAt = 0; this.lureField = null; this.teamFlow = null;
    this.state = 'play';                 // play | done | wipe
    this.endAt = 0; this.endTimer = 0;
    this.alarms = base.crescendos.map((c, i) => ({ i, c, started: false, opened: false, openAt: 0, on: [], siren: false }));            // the alarm gates: each way in has its own, the rest come one after the other. siren: it goes on until somebody shuts it off
    this.groups = new Map(); this.meetAt = 0; this.humanLeft = false; this.deal();
    this.fin = base.finale ? { started: false, rescue: false } : null;
    { const W = base.finales || base.exits; this.finN = W ? (Math.random() * W.length) | 0 : 0; }                            // which way out: until somebody makes the call, only the bots go by it
    this.closetUsed = new Set();
    this.half = room.vsHalf || 1;
    for (const d of base.safe) this.doors.set(d.id, { ...d, dyn: base.dyn.find(x => x.id === d.id), locked: false, pound: 0, soundAt: 0 });
  }

  makeLayout() {
    const base = this.base, closed = [];
    // where the street splits in two, at most one split per run has a side barricaded: the others are open both ways, for the team and for the horde
    if (base.routes.length && Math.random() < 0.6) { const pair = base.routes[(Math.random() * base.routes.length) | 0]; closed.push(pair[(Math.random() * pair.length) | 0]); }
    for (const d of base.dyn) if (d.kind === 'gate' || d.kind === 'closet' || d.kind === 'safedoor' || d.kind === 'oil' || d.kind === 'table') closed.push(d.id);
    const teamHp = this.carry.size ? [...this.carry.values()].reduce((a, c) => a + (c.hp || 100), 0) / this.carry.size : 100;
    const items = this.director.chooseItems(teamHp);
    return { closed, items, boss: null, key: base.key || base.id };
  }

  /** Deal the team out over the places to start: people first, so that friends are spread as evenly as the bots are. */
  deal() {
    const S = this.base.starts, mix = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }, T = [...this.room.players.values()].filter(p => p.team === 0), order = mix(S.map((_, i) => i));
    this.plan = new Map([...mix(T.filter(p => !p.bot)), ...T.filter(p => p.bot)].map((p, i) => [p.id, order[i % S.length]]));
  }
  // ---- several groups at once. A way in is numbered like the place it starts from; -1 is the part everybody shares.
  get split() { return this.base.starts.length > 1; }
  streetAt(x, y, z) { if (!this.split) return -1; const n = this.node(x, y, z); return n ? Math.max(-1, this.base.way[n.perch ? n.base : n.i]) : -1; }
  wayOpen(w) { return this.alarms.every(a => a.c.way !== w || a.opened); }
  /** Where everybody is: `way` = the street they are on, `grp` = the group they can walk to (a way in whose gate is open belongs to everybody). */
  sortGroups() {
    if (!this.split) return; const G = new Map();
    for (const p of this.survivorsUp()) { p.way = this.streetAt(p.x, p.y, p.z); p.grp = p.way >= 0 && !this.wayOpen(p.way) ? p.way : -1; const f = this.flowOf(p.x, p.y, p.z); if (!isFinite(f)) continue; const g = G.get(p.way); if (g) { g.n++; g.min = Math.min(g.min, f); g.max = Math.max(g.max, f); } else G.set(p.way, { n: 1, min: f, max: f }); }
    this.groups = G;
  }
  /** Standing survivors who have not come out of their way in yet. */
  away() { return this.split ? this.survivorsUp().filter(p => p.way >= 0) : []; }
  /** The alarm this one has to deal with next. */
  alarmOf(p) { const own = p && p.way >= 0 ? this.alarms.find(a => a.c.way === p.way && !a.opened) : null; return own || this.alarms.find(a => a.c.way < 0 && !a.opened) || null; }
  sirenOf(p) { return this.alarms.find(a => a.siren && (a.c.way < 0 || a.c.way === p.from)) || null; }
  get sirens() { return this.alarms.filter(a => a.siren); }
  /** An event only one group should get (way -1: everybody). */
  tell(way, ev) { if (way == null || way < 0 || !this.split) return this.room.emit(ev); for (const p of this.room.humans) if (p.team !== 0 || (p.way ?? p.from) === way || p.from === way) this.room.emit(ev, p.id); }
  get finale() { return this.base.finales ? this.base.finales[this.finN] : this.base.finale; }
  /** Where this run ends. */
  get goal() { return this.base.finales ? this.finale.box : this.base.exits ? this.base.exits[this.finN].box : this.base.goal; }
  /** Two safe rooms to choose from: the team is going to the one its people are walking towards. Bots alone keep to the one they drew. */
  pickExit() {
    const m = this.base, near = (p) => { const n = this.node(p.x, p.y, p.z); if (!n || n.perch) return -1; const f = m.goalDist.map((d, i) => d[n.i] - d[m.forkI]), i = f.length < 2 || f[0] < f[1] ? 0 : 1; return f[i] < -4 ? i : -1; };
    const up = this.survivorsUp().filter(p => !p.down), H = up.filter(p => !p.bot), v = H.sort((a, b) => (b.maxFlow || 0) - (a.maxFlow || 0)).map(near).filter(i => i >= 0); if (v.length) this.finN = v[0];
  }
  setDyn(id, close) {
    const d = this.base.dyn.find(x => x.id === id); if (!d) return;
    const has = this.map.boxes.includes(d.box);
    if (close && !has) { this.map.boxes.push(d.box); this.closed.add(id); }
    if (!close && has) { this.map.boxes.splice(this.map.boxes.indexOf(d.box), 1); this.closed.delete(id); }
    this.walls = new Set([...this.closed].filter(x => !this.doors.has(x) && !this.base.safe.some(q => q.id === x) && !/^t\d+b$/.test(x))); if (this.cars) this.walls.cut = this.cars.cut;              // a table in a doorway can be broken down or jumped, so paths go through it too
    this.fieldAt = 0; this.wayFields = []; this.cells = new Map();
  }
  /** The boxes around a point (4 m cells): moving 200 infected only looks at what is near each of them. */
  around(x, z) {
    const ix = Math.floor(x / 4), iz = Math.floor(z / 4), k = ix * 1000 + iz; let l = this.cells.get(k); if (l) return l;
    const x0 = ix * 4 - 1.6, x1 = x0 + 7.2, z0 = iz * 4 - 1.6, z1 = z0 + 7.2; l = this.map.boxes.filter(b => b.x1 > x0 && b.x0 < x1 && b.z1 > z0 && b.z0 < z1);
    this.cells.set(k, l); return l;
  }

  // ---------------------------------------------------------------- safe-room doors
  /** Shut doors can be opened by either side; a locked one only from inside, or by holding on for 3 s from outside so nobody is left out for good. Infected push an unlocked door open; a locked one holds. */
  doorNear(p, reach = 2.3) {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (const d of this.doors.values()) { const b = d.dyn.box, x = Math.max(b.x0, Math.min(b.x1, p.x)), z = Math.max(b.z0, Math.min(b.z1, p.z)), dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz); if (l < reach && p.y > b.y0 - 2 && p.y < b.y0 + 2 && (l < 0.7 || (dx * fx + dz * fz) / l > 0.2)) return d; }
    return null;
  }
  zoneOf(d) { return roomOf(this.base, d); }
  insideOf(d, p) { return inZone(this.zoneOf(d), p.x, p.z); }
  shut(d) { return this.closed.has(d.id); }
  openDoor(d, by) { if (!this.shut(d) || d.locked) return false; d.pound = 0; this.setDyn(d.id, false); this.room.emit({ e: 'sdoor', id: d.id, open: 1, by: by ? by.id : 0 }); return true; }
  closeDoor(d, by) {
    if (this.shut(d)) return true;
    const b = d.dyn.box; for (const p of this.survivors()) if (p.alive && !p.dead && p.x > b.x0 - 0.4 && p.x < b.x1 + 0.4 && p.z > b.z0 - 0.4 && p.z < b.z1 + 0.4 && p.y > b.y0 - 1.9 && p.y < b.y0 + 2.4) { if (by) this.room.emit({ e: 'doorno', why: 'SOMEONE IS IN THE DOORWAY' }, by.id); return false; }
    const alongX = b.x1 - b.x0 > b.z1 - b.z0, z = this.zoneOf(d), mid = alongX ? (z.z0 + z.z1) / 2 : (z.x0 + z.x1) / 2, line = alongX ? (b.z0 + b.z1) / 2 : (b.x0 + b.x1) / 2, out = Math.sign(line - mid) || 1;
    for (const e of [...this.ents, ...this.infectedPlayers()]) if (e.x > b.x0 - 0.5 && e.x < b.x1 + 0.5 && e.z > b.z0 - 0.5 && e.z < b.z1 + 0.5) { if (alongX) e.z = line + out * 0.75; else e.x = line + out * 0.75; if (!e.ent) this.room.send(e, { t: 'tp', x: e.x, y: e.y, z: e.z }); }     // whoever stands in the opening is shoved back out
    d.pound = 0; this.setDyn(d.id, true); this.room.emit({ e: 'sdoor', id: d.id, open: 0, by: by ? by.id : 0 }); return true;
  }
  lockDoor(d, on, by) { if (d.locked === on) return; if (on && !this.closeDoor(d, by)) return; d.locked = on; this.room.emit({ e: 'slock', id: d.id, on: on ? 1 : 0, by: by ? by.id : 0 }); }
  /** Infected at a shut door: enough pushing opens it, unless it is locked. */
  poundDoor(d, amt, e) {
    if (this.now > d.soundAt) { d.soundAt = this.now + 0.45; this.room.emit({ e: 'bang', id: d.id, lk: d.locked ? 1 : 0 }); }
    if (d.locked) return; d.pound += amt; if (d.pound > 7) this.openDoor(d, null);
  }
  tickDoors(dt, t) {
    for (const d of this.doors.values()) d.pound = Math.max(0, d.pound - 0.4 * dt);
    for (const p of this.survivors()) {
      const h = p.doorHold; if (!h) continue;
      if (!p.alive || p.down || p.pinBy || p.use || this.doorNear(p, 2.8) !== h.d) { p.doorHold = null; continue; }
      if (t - h.at >= h.dur) { p.doorHold = null; this.lockDoor(h.d, !h.d.locked, p); }
    }
    // bots: the last safe room is shut behind the team if nobody else does it
    const up = this.survivorsUp(), E = [...this.doors.values()].filter(x => x.zone === 'end'), d = E.find(x => up.length && this.insideOf(x, up[0])) || E[0];
    if (d && !this.shut(d) && up.length && up.every(p => this.insideOf(d, p)) && up.some(p => !p.down)) { d.wait = (d.wait || 0) + dt; const bot = up.find(p => p.bot && !p.down && !p.pinBy); if (bot && d.wait > (up.some(p => !p.bot) ? 5 : 0.8)) { this.closeDoor(d, bot); d.wait = 0; } } else if (d) d.wait = 0;
  }

  // ---------------------------------------------------------------- set-up
  begin() {
    const room = this.room;
    room.pickups = this.base.pickups.map((p, i) => ({ id: i, x: p.x, y: p.y, z: p.z, kind: this.layout.items.kinds[i], active: this.layout.items.active[i], at: 0, spot: p.spot, left: p.spot === 'weapon' ? 99 : 1 }));
    if (this.survivors().length > 4 * this.base.starts.length) for (const s of room.pickups) if (s.kind === 'medkit' && this.inStartRoom(s)) s.left = 2;                                   // four kits in a shelter, and more than four people in it
    this.layout.boss = this.director.setup(this.layout.boss ?? room.lastBoss);
    room.lastBoss = this.layout.boss;
    this.director.populateWanderers();
  }

  // ---------------------------------------------------------------- roster helpers
  survivors() { const out = []; for (const p of this.room.players.values()) if (p.team === 0 && !p.spec) out.push(p); return out; }
  /** standing (not dead, not in a closet): used for spawn rules and targeting */
  survivorsUp() { return this.survivors().filter(p => p.alive && !p.dead && !p.closet); }
  infectedPlayers() { const out = []; for (const p of this.room.players.values()) if (p.team === 1) out.push(p); return out; }
  infectedHumans() { return this.infectedPlayers().filter(p => !p.bot); }
  specialsAlive() { let n = 0; for (const e of this.ents) if (INF[e.k].kind === 'special' && e.st !== 'lie') n++; for (const p of this.infectedPlayers()) if (p.alive && p.cls && INF[p.cls].kind === 'special') n++; return n; }
  classTaken(c) { return this.ents.some(e => e.k === c) || this.infectedPlayers().some(p => p.alive && p.cls === c); }
  countCommons() { let n = 0; for (const e of this.ents) if (e.k === 'common') n++; return n; }
  /** commons within `far` metres (walking) of the team */
  commonsNear(far) { let n = 0; const f = this.field; if (!f) return this.countCommons(); for (const e of this.ents) if (e.k === 'common' && f[e.node] < far) n++; return n; }
  commonsChasing(way = -1) { let n = 0; for (const e of this.ents) if (e.k === 'common' && e.st !== 'idle' && (way < 0 || e.hw === way)) n++; return n; }
  bossAlive(k) { return this.ents.some(e => e.k === k) || this.infectedPlayers().some(p => p.alive && p.cls === k); }
  infectedEngaging() { let n = 0; for (const e of this.ents) if (e.st === 'attack' || e.st === 'pin') n++; return n; }
  inStartRoom(n) { return this.base.starts.some(s => inZone(s.zone, n.x, n.z)); }
  anyoneLeftStart() {
    for (const p of this.survivorsUp()) if (!this.inStartRoom(p)) return true;
    return false;
  }
  visibleToSurvivors(x, y, z) {
    for (const p of this.survivorsUp()) {
      const e = [p.x, p.y + 1.5, p.z];
      for (const hy of [1.6, 0.4]) {
        const d = [x - e[0], y + hy - e[1], z - e[2]], L = Math.hypot(d[0], d[1], d[2]);
        if (L < 0.5) return true;
        if (L > 60) continue;
        if (!raycast(this.map.boxes, e, [d[0] / L, d[1] / L, d[2] / L], L - 0.3)) return true;
      }
    }
    return false;
  }
  los(a, ay, b, by) {
    const o = [a.x, a.y + ay, a.z], d = [b.x - a.x, b.y + by - o[1], b.z - a.z], L = Math.hypot(d[0], d[1], d[2]);
    if (L < 0.3) return true;
    return !raycast(this.map.boxes, o, [d[0] / L, d[1] / L, d[2] / L], L - 0.25);
  }
  /** Nearest nav node that can actually be walked to in a straight line (not the one on the other side of a wall).
   *  Nodes off the route (table tops, car roofs: standable, but linked to nothing) are skipped, so anyone standing on one still maps to the ground beside it. */
  node(x, y, z) {
    const nav = this.map.nav, ix = Math.floor((x + nav.hx) / nav.cell), iz = Math.floor((z + nav.hz) / nav.cell), c = [];
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { const l = nav.grid.get((ix + dx) + ',' + (iz + dz)); if (l) for (const n of l) if (this.base.flow[n.i] < Infinity && !(n.dyn && this.walls.has(n.dyn))) c.push([(n.x - x) ** 2 + (n.z - z) ** 2 + 12 * (n.y - y) ** 2, n]); }
    c.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < c.length && k < 26; k++) {                                                     // far enough down the list to get past the upper floor next door
      const n = c[k][1], dx = n.x - x, dz = n.z - z, L = Math.hypot(dx, dz);
      if (L < 0.2 || !raycast(this.map.boxes, [x, Math.max(y, n.y) + 0.7, z], [dx / L, 0, dz / L], L)) return n;
    }
    return c.length ? c[0][1] : nearestNode(nav, x, y, z);
  }
  flowOf(x, y, z) { const n = this.node(x, y, z); return n ? this.base.flow[n.i] : 0; }
  get crowd() { return SURV.maxAttackers[this.versus ? 'normal' : this.room.settings.difficulty] || SURV.maxAttackers.normal; }
  /** Which column of VALVE this game is in. */
  get column() { return this.versus ? 4 : Math.max(0, ['easy', 'normal', 'hard', 'expert'].indexOf(DIFFICULTY[this.room.settings.difficulty] ? this.room.settings.difficulty : 'normal')); }
  /** What one of them does to you: its column of VALVE, handed over so that damagePlayer's difficulty factor cancels out; the rest have one number and that factor. */
  harm(k, what) { const row = VALVE[k] && VALVE[k][what]; return row ? row[this.column] / this.diff.dmg : INF[k][what]; }
  /** What one of them starts with. */
  healthOf(k) { const V = VALVE[k]; return (V ? V.hp[this.column] : INF[k].hp * (k === 'common' ? 1 : this.diff.hp) * (k === 'brute' && this.versus ? 1.5 : 1)) * this.tn(family(k) + 'Health'); }
  get diff() { return this.versus ? DIFFICULTY.normal : (DIFFICULTY[this.room.settings.difficulty] || DIFFICULTY.normal); }

  // ---------------------------------------------------------------- players
  /** Put a player into the chapter: survivors at the start safe room, infected as ghosts. */
  spawn(p) {
    const room = this.room, t = this.now;
    Object.assign(p, { fling: null, throwing: null, down: false, dead: false, limb: 0, closet: null, pinBy: null, pinV: null, use: null, lock: false, bileUntil: 0, int: 0, engagedAt: 0, ghost: false, cls: null, maxFlow: 0, stam: SURV.stamina, sprinting: false, sprintAt: 0, doorHold: null, lastShove: 0, pounceUntil: 0, tongueAt: 0, ab: 0, charge: null, body: false, bodyAt: t + BODY.after });
    if (p.team === 0) {
      const S = this.base.starts, count = (k) => this.survivors().filter(q => q !== p && q.alive && q.startK === k).length, K = this.plan.get(p.id) ?? S.map((_, k) => k).sort((a, b) => count(a) - count(b))[0];
      const used = new Set(this.survivors().filter(q => q !== p && q.alive && q.startK === K).map(q => q.spawnI)); p.startK = K; p.from = p.way = p.grp = S.length > 1 ? S[K].way : -1;
      const list = S[K].spawns; let i = 0; while (used.has(i) && i < list.length - 1) i++;
      const sp = list[i]; p.spawnI = i;
      p.x = sp.x + (Math.random() - 0.5) * 0.3; p.y = sp.y; p.z = sp.z; p.yaw = sp.yaw; p.pitch = 0; p.vx = p.vy = p.vz = 0; p.crouch = false; p.grounded = true;
      const c = this.carry.get(p.carryKey || p.id) || {};
      p.hp = c.hp ?? 100; p.tmp = 0; p.downs = 0; p.downHp = 0; p.alive = true; p.protectUntil = 0;
      const side = c.side || 'pistol'; p.owned = new Set([side]); if (c.primary) p.owned.add(c.primary); if (c.melee) p.owned.add(c.melee); p.swing = null; p.swungAt = 0; p.wpn = c.primary || side; p.found = new Set(c.found || []); p.kits = { ...c.kits };
      p.kit = !!c.kit; p.pills = !!c.pills; p.thr = c.thr || null;
      room.send(p, { t: 'spawn', x: p.x, y: p.y, z: p.z, yaw: p.yaw, mines: 0, ob: { primary: c.primary || null, side: c.side || null, melee: c.melee || null, ammo: c.ammo || null } }); this.tellParts(p);
      if (p.bot) p.bot.path = null;
    } else {
      p.alive = false; p.hp = 0; p.ghost = false; p.respawnAt = t + (this.versus ? 18 : 9999); p.owned = new Set(['claw']); p.wpn = 'claw';
      const sp = this.base.spawns.t0[0]; p.x = sp.x; p.y = sp.y + 3.2; p.z = sp.z;
      room.send(p, { t: 'ghostwait', at: 18 });
    }
  }

  /** A fifth or sixth joins while the chapter is running: beside somebody who is on their feet, or in the next rescue closet. */
  dropIn(p) {
    const mate = this.survivorsUp().filter(q => q !== p && !q.down && !q.pinBy).sort((a, b) => (a.bot ? 1 : 0) - (b.bot ? 1 : 0))[0]; this.spawn(p);
    if (!mate) { this.die(p, null, 'late'); p.deadAt = Date.now() / 1000 - 30; return; }
    Object.assign(p, { x: mate.x, y: mate.y, z: mate.z, yaw: mate.yaw, from: mate.from, way: mate.way, grp: mate.grp }); this.room.send(p, { t: 'spawn', x: p.x, y: p.y, z: p.z, yaw: p.yaw, mines: 0, ob: { primary: null, ammo: null } });
  }

  /** Movement from a client: locked states ignore the position, ghosts move freely. Returns true if the room should keep processing it. */
  acceptInput(p) {
    if (p.team === 0) return p.alive && !p.dead && !p.lock && !p.down && !p.pinBy && !p.fling;
    if (p.ghost) return true;
    return p.alive && !p.pinV && !p.charge;
  }
  speedCap(p) { if (p.team === 1) return p.ghost ? 30 : p.pounceUntil > this.now ? 22 : (INF[p.cls] ? INF[p.cls].speed * 1.6 : 12); return SURV.run * (p.stam > 0 ? SURV.sprint : 1) * 1.6; }
  /** Stamina is counted here too, from what the client says and how fast it really moves. */
  sprint(p, on, speed, dt) {
    if (p.team !== 0) return;
    p.sprinting = on && !(p.limb & LIMB.leg) && speed > SURV.limp * 1.05; if (p.sprinting || speed > SURV.run * 1.18) { p.stam = Math.max(0, p.stam - dt); p.sprintAt = this.now; }
  }

  // ---------------------------------------------------------------- damage
  /** Damage to a player (survivor or player-controlled infected). att may be a player or an infected entity. */
  get brittle() { return !this.versus && this.room.settings.difficulty === 'expert'; }
  /** A blow from a special infected may break something (Expert). */
  breakLimb(v, amt, wid) {
    if (!this.brittle || !wid || wid === 'common' || !INF[wid] || v.limb === 3) return; if (amt < 1.5 && this.now < (v.gripAt || 0)) return; if (amt < 1.5) v.gripAt = this.now + LIMB.grip;      // steady damage: a hold
    if (Math.random() >= LIMB.chance) return; const free = [LIMB.arm, LIMB.leg].filter(k => !(v.limb & k)), k = free[Math.floor(Math.random() * free.length)]; v.limb = (v.limb || 0) | k; this.room.emit({ e: 'limb', id: v.id, k });
  }
  /** How long something done with the hands takes this survivor. */
  hands(p, secs) { return p.limb & LIMB.arm ? secs * LIMB.hands : secs; }
  damagePlayer(v, amt, att, wid, head) {
    const room = this.room;
    if (room.phase !== 'play' || this.state !== 'play') return;
    const attInf = att && (att.ent || att.team === 1), attSurv = att && !att.ent && att.team === 0;
    if (v.team === 0) {
      if (!v.alive || v.dead || v.closet) return;
      if (attSurv && att !== v) { amt *= this.diff.ff; if (amt <= 0) return; }
      if (attInf) amt *= this.tn('zombieDamage'); if (attInf && !this.versus) amt *= this.diff.dmg;
      if (attInf) this.breakLimb(v, amt, wid);
      const wasDown = v.down;
      if (v.down) {
        v.downHp -= amt;
        if (v.downHp <= 0) { if (att && !att.ent) room.emit({ e: 'hit', kill: true, d: Math.max(1, Math.round(amt)), v: v.id }, att.id); return this.die(v, att, wid); }
      } else {
        const fromTmp = Math.min(v.tmp, amt); v.tmp -= fromTmp; v.hp -= amt - fromTmp;
        if (v.hp <= 0) { v.hp = 0; this.goDown(v, att, wid); }
      }
      this.director.onHurt(v, amt);
      if (att && !att.ent) {                                                   // the attacker's hit marker, with what it did; steady damage (a pin, acid) is added up and reported 4 times a second
        const w = this.room.players.get(att.id) || att, fell = v.down && !wasDown || v.dead; w.dealt = (w.dealt || 0) + amt;
        if (fell || amt >= 1 || this.now >= (w.hitAt || 0) && w.dealt >= 0.5) { w.hitAt = this.now + 0.25; room.emit({ e: 'hit', hs: !!head, kill: !!fell, d: Math.max(1, Math.round(w.dealt)), v: v.id }, att.id); w.dealt = 0; }
      }
      if (att) { v.hurtSum = (v.hurtSum || 0) + amt; if (amt >= 1 || this.now >= (v.hurtSent || 0)) { v.hurtSent = this.now + 0.2; room.emit({ e: 'dmg', x: r2(att.x - v.x), z: r2(att.z - v.z), a: Math.max(1, Math.round(v.hurtSum)) }, v.id); v.hurtSum = 0; } }
      return;
    }
    // player-controlled infected
    if (!v.alive || v.ghost) return;
    if (attInf) return;
    v.hp -= amt;
    if (att && !att.ent) room.emit({ e: 'hit', hs: !!head, kill: v.hp <= 0 }, att.id);
    if (att) room.emit({ e: 'dmg', x: r2(att.x - v.x), z: r2(att.z - v.z) }, v.id);
    if (v.hp <= 0) this.infectedPlayerDied(v, att, wid, head);
  }

  get maxDowns() { return SURV.downs[this.versus ? 'normal' : this.room.settings.difficulty] ?? 2; }
  goDown(p, att, wid) {
    if (p.downs >= this.maxDowns) return this.die(p, att, wid);
    p.down = true; p.downs++; p.downHp = SURV.downHp; p.hp = 0; p.tmp = 0; p.use = null;
    if (![...p.owned].some(isSide)) p.owned.add('pistol');
    this.director.onDown(p);
    this.room.emit({ e: 'down', id: p.id, by: att ? att.id : 0 });
    this.cancelUsesOn(p);
  }
  die(p, att, wid) {
    if (p.dead) return;
    const pin = p.pinBy; if (pin) this.release(p, 'died');
    p.dead = true; p.alive = false; p.down = false; p.hp = 0; p.tmp = 0; p.deadAt = this.now; p.use = null; p.deaths++;
    p.kit = false; p.pills = false; p.thr = null; p.ads = false; this.loseParts(p);
    this.cancelUsesOn(p);
    this.room.emit({ e: 'kill', a: att && !att.ent ? att.id : null, v: p.id, w: att && att.ent ? att.k : wid, hs: false });
  }
  cancelUsesOn(p) { for (const q of this.survivors()) if (q.use && q.use.tgt === p) q.use = null; }

  infectedPlayerDied(v, att, wid, head) {
    const room = this.room;
    if (v.pinV) this.release(v.pinV, 'killed');
    v.charge = null;
    if (v.body) {                                                              // it was only a borrowed common: the wait for the next special goes on
      v.body = false; v.alive = false; v.hp = 0; v.bodyAt = this.now + BODY.after;
      room.emit({ e: 'zd', i: v.id, k: 0, x: r2(v.x), y: r2(v.y), z: r2(v.z), hs: head ? 1 : 0, pl: 1 });
      if (att && !att.ent && att.team === 0) { att.kills++; att.ck = (att.ck || 0) + 1; }
      this.director.onInfectedDied(v.x, v.z); return;
    }
    v.bodyAt = this.now + BODY.after;
    this.lastBreath(v, v.cls);
    v.alive = false; v.hp = 0; v.deaths++; v.respawnAt = this.now + (v.cls === 'brute' ? 20 : 16); v.ghost = false;
    room.emit({ e: 'kill', a: att && !att.ent ? att.id : null, v: v.id, w: wid, hs: !!head, cls: v.cls });
    room.emit({ e: 'zd', i: v.id, k: KIND_IDS.indexOf(v.cls), x: r2(v.x), y: r2(v.y), z: r2(v.z), hs: head ? 1 : 0, pl: 1 });
    if (att && !att.ent && att.team === 0) { att.kills++; att.sk = (att.sk || 0) + 1; }
    this.director.onInfectedDied(v.x, v.z);
  }

  /** Damage to an infected entity (AI). */
  damageEnt(e, amt, att, wid, head) {
    if (e.dead) return;
    e.hp -= amt; e.hurtBy = att ? att.id : 0; e.hurtAt = this.now;
    if (e.k === 'weeper' && (e.st === 'sit' || e.st === 'wander')) this.enrage(e, att && !att.ent ? att : null);
    if (e.k === 'crawler' && e.st === 'lie') { e.st = 'chase'; e.wokeAt = this.now; }
    if (e.k === 'common' && e.st === 'idle') { e.st = 'chase'; e.tgt = att && !att.ent ? att.id : null; }
    if (e.k === 'brute' && att && !att.ent && Math.random() < 0.15) e.tgt = att.id;
    if (e.k === 'spider' && e.pinV && (e.webHurt = (e.webHurt || 0) + amt) > INF.spider.tear) this.release(e.pinV, 'hurt');
    if (att && !att.ent) this.room.emit({ e: 'hit', hs: !!head, kill: e.hp <= 0, z: 1 }, att.id);
    if (e.hp <= 0) this.killEnt(e, att, wid, head);
  }
  killEnt(e, att, wid, head) {
    if (e.dead) return;
    e.dead = true;
    if (e.pinV) this.release(e.pinV, 'killed');
    this.lastBreath(e, e.k);
    this.ents.splice(this.ents.indexOf(e), 1);
    this.room.emit({ e: 'zd', i: e.id, k: KIND_IDS.indexOf(e.v || e.k), x: r2(e.x), y: r2(e.y), z: r2(e.z), hs: head ? 1 : 0, w: wid === 'fire' ? 1 : wid === 'boom' ? 2 : 0, ...(e.hitBy && this.now - e.hitBy.at < 0.04 ? { h: this.hitOf(e) } : {}) });
    if (att && !att.ent && att.team === 0) { att.kills++; if (e.k !== 'common') { att.sk = (att.sk || 0) + 1; this.room.emit({ e: 'kill', a: att.id, v: 0, w: wid, hs: !!head, cls: e.k }); } else att.ck = (att.ck || 0) + 1; }
    this.director.onInfectedDied(e.x, e.z);
  }

  /** Hitscan against infected entities. Returns { t, e, head } of the nearest hit before maxT. */
  hitEnts(o, d, maxT, skip) {
    let best = null, bt = maxT;
    for (const e of this.ents) {
      if (e.dead || e.delay > this.now || (skip && skip.has(e))) continue;
      const z = this.tn(family(e.k) + 'Size'), I = INF[e.k].hit || INF[e.k], down = e.k === 'brute' && !['attack', 'throw', 'stun', 'climb'].includes(e.st), h = down ? INF.brute.low * z : e.st === 'sit' ? I.h * 0.6 * z : (e.st === 'stalk' ? I.h * 0.7 : I.h) * z, r = (I.r + (down ? 0.16 : 0.06)) * z;
      const tt = rayAABB(o[0], o[1], o[2], d[0], d[1], d[2], e.x - r, e.y, e.z - r, e.x + r, e.y + h, e.z + r);
      if (tt >= 0 && tt < bt) { bt = tt; const front = (o[0] + d[0] * tt - e.x) * -Math.sin(e.yaw) + (o[2] + d[2] * tt - e.z) * -Math.cos(e.yaw); best = { t: tt, e, head: (o[1] + d[1] * tt) > e.y + h - (down ? 0.85 : e.k === 'brute' ? 0.6 : 0.3) * z && (!down || front > 0.5 * z && o[1] + d[1] * tt < e.y + 1.95 * z && Math.abs((o[0] + d[0] * tt - e.x) * Math.cos(e.yaw) - (o[2] + d[2] * tt - e.z) * Math.sin(e.yaw)) < 0.34 * z) }; }                // on its knuckles the head hangs in front, and its back is only a back
    }
    return best;
  }
  /** Does this shot run into a Vanguard's shields before `maxT`? They cover whatever is behind them. Returns { t, v } of the nearest. */
  hitShield(o, d, maxT) {
    let best = null; const H = INF.vanguard.shield;
    const test = (v) => {
      const st = v.ent ? v.st : v.stunUntil > this.now ? 'stun' : ''; if (st === 'stun') return;                                // staggered: the arms are down
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), dn = d[0] * fx + d[2] * fz; if (dn > -0.12) return;                     // from behind or along the edge
      const t = ((v.x + fx * H.out - o[0]) * fx + (v.z + fz * H.out - o[2]) * fz) / dn; if (t < 0 || t >= (best ? best.t : maxT)) return;
      const x = o[0] + d[0] * t - v.x, z = o[2] + d[2] * t - v.z, u = x * -fz + z * fx, y = o[1] + d[1] * t - v.y - H.y; if ((u / H.w) ** 2 + (y / H.h) ** 2 < 1) best = { t, v };
    };
    for (const e of this.ents) if (e.k === 'vanguard' && !e.dead && e.delay <= this.now) test(e);
    for (const q of this.infectedPlayers()) if (q.cls === 'vanguard' && q.alive && !q.ghost) test(q);
    return best;
  }
  /** One bullet or pellet of a survivor's gun: it goes on through w.pen commons (losing a quarter of its damage each time) and stops in anything bigger, or in a wall. */
  shotThrough(p, w, wid, o, d, maxT, ends) {
    const sh = this.hitShield(o, d, maxT), past = maxT; if (sh) maxT = sh.t;
    const at = (t) => [r2(o[0] + d[0] * t), r2(o[1] + d[1] * t), r2(o[2] + d[2] * t)], skip = new Set(); let k = this.tn('gunDamage');
    for (let i = 0; i <= w.pen; i++) {
      const eh = this.hitEnts(o, d, maxT, skip); let T = eh ? eh.t : maxT, v = null, head = eh && eh.head;
      for (const q of this.infectedPlayers()) { if (!q.alive || q.ghost || skip.has(q)) continue; const [R, h] = this.hitDims(q) || [0.45, 1.8], t = rayAABB(o[0], o[1], o[2], d[0], d[1], d[2], q.x - R, q.y, q.z - R, q.x + R, q.y + h, q.z + R); if (t >= 0 && t < T) { T = t; v = q; head = o[1] + d[1] * t > q.y + h - 0.3; } }
      if (!eh && !v) break;
      let dmg = w.dmg * k * (head ? w.hs : 1); if (!w.nofall) dmg *= 1 - 0.5 * Math.pow(Math.min(1, T / w.range), 2);
      ends.push([...at(T), 1]);
      if (v) { skip.add(v); this.damagePlayer(v, dmg, p, wid, head); if (v.cls !== 'common') return; }
      else { skip.add(eh.e); if (w.burn) { eh.e.burnUntil = this.now + 3; eh.e.burnBy = p.id; } this.strike(eh.e, d, dmg * HITS.push, at(T)); if (w.pellets > 1) eh.e.hitBy.vol = dmg * HITS.push * w.pellets * 0.7; this.damageEnt(eh.e, dmg, p, wid, head); if (eh.e.k !== 'common') return; }
      k *= 0.75; if (i === w.pen) return;
    }
    if (sh) {                                                                                                                     // stopped by the bone
      const v = sh.v, dmg = w.dmg * k * INF.vanguard.shield.take; ends.push([...at(sh.t), 2]); if (v.ent) this.damageEnt(v, dmg, p, wid, false); else this.damagePlayer(v, dmg, p, wid, false);
      if (this.now > (v.clangAt || 0)) { v.clangAt = this.now + 0.09; this.room.emit({ e: 'block', i: v.id, x: at(sh.t)[0], y: at(sh.t)[1], z: at(sh.t)[2] }); } return;
    }
    const u = this.use.hit(o, d, past); if (u) { ends.push(at(u.t)); this.use.damage(u.p, w.dmg * k, p); return; }                 // an oil drum or a fire extinguisher
    if (past < w.range) this.cars.struck(o, d, past, p);
    ends.push(at(past));
  }
  hitDims(p) { if (p.team === 1 && p.cls && INF[p.cls]) { const I = INF[p.cls].hit || INF[p.cls], z = this.tn(family(p.cls) + 'Size'); return [(I.r + 0.08) * z, (p.cls === 'brute' ? INF.brute.low : I.h) * z]; } return null; }

  /** Gunfire wakes wandering infected nearby (and startles a Weeper who is very close). */
  noise(p, loud = 1) {
    if (this.base.rain) loud *= 0.8;                                    // the rain covers some of it
    if (this.now < (p.noiseAt || 0)) return; p.noiseAt = this.now + 0.12;
    for (const e of this.ents) {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (e.k === 'common' && e.st === 'idle' && d < 17 * loud && Math.random() < 0.8) { e.st = 'chase'; e.tgt = p.id; }
      if (e.k === 'weeper' && e.st === 'sit' && d < 6) e.rage = Math.min(1, (e.rage || 0) + 0.12);
    }
  }

  // ---------------------------------------------------------------- infected entities
  spawnInfected(k, node, o = {}) {
    const I = INF[k], j = o.jitter || 0;
    let x = node.x + (Math.random() - 0.5) * j, z = node.z + (Math.random() - 0.5) * j;
    if (node.perch || hitBox(this.map.boxes, x, node.y + 0.3, z, I.r, 1.2) || Math.abs(floorAt(this.map.boxes, x, z, node.y + 0.5) - node.y) > 0.6) { x = node.x + (Math.random() - 0.5) * 0.3; z = node.z + (Math.random() - 0.5) * 0.3; }
    const e = {
      id: this.nextEnt++, ent: true, k, x, y: node.y, z, vx: 0, vy: 0, vz: 0, yaw: Math.random() * 6.28,
      v: o.v || null, dm: 1, sm: 1, hp: o.v ? INF[o.v].hp * (k === 'common' ? 1 : this.diff.hp) * this.tn(family(k) + 'Health') : this.healthOf(k), bites: 0, st: o.lie ? 'lie' : o.sit ? 'sit' : o.idle ? 'idle' : 'chase', tgt: null,
      node: node.i, next: -1, losAt: 0, los: false, atkAt: 0, stunUntil: 0, abAt: this.now + rnd(1, 4), delay: this.now + (o.delay || 0),
      jx: (Math.random() - 0.5) * 1.2, jz: (Math.random() - 0.5) * 1.2, born: this.now, rush: !!o.rush, rage: 0, seed: Math.random(), way: (Math.random() * 7) | 0, flank: (Math.random() - 0.5) * 2,
    };
    e.maxHp = e.hp;
    this.ents.push(e);
    if (k !== 'common' && !o.lie) this.room.emit({ e: 'spawnz', k: KIND_IDS.indexOf(k), x: r2(e.x), z: r2(e.z) });
    return e;
  }
  nearestDist(e) { return Math.min(...this.survivorsUp().map(q => Math.hypot(q.x - e.x, q.z - e.z, q.y - e.y))); }
  /** Make room for a mob: the director recycles idle and far-behind commons. */
  cullCommons(n) {
    const tf = this.teamFlow; let k = 0;
    const list = this.ents.filter(e => e.k === 'common' && (e.st === 'idle' || (tf && this.base.flow[e.node] < tf.min - 30))).sort((a, b) => (this.field ? (this.field[b.node] - this.field[a.node]) : 0));
    for (const e of list) { if (k >= n) break; if (this.visibleToSurvivors(e.x, e.y, e.z)) continue; this.ents.splice(this.ents.indexOf(e), 1); k++; }
  }

  /** Pick a common's target: bile victims first, otherwise the nearest survivor. */
  pickTarget(e) {
    const t = this.now, ups = this.survivorsUp();
    let best = null, bd = Infinity;
    for (const p of ups) {
      let d = Math.hypot(p.x - e.x, p.z - e.z) + Math.abs(p.y - e.y) * 2;
      if (p.bileUntil > t) d *= 0.25;
      if (p.pinBy && e.k !== 'common') d *= 3;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /** Move an entity by (dx, dz) per second, sliding along walls and following the floor. */
  /** Something has hit this body: d = which way it was going, f = how hard (metres a second), q = where. Every pellet of one volley adds up; `tickStruck` acts on the sum. */
  strike(e, d, f, q = null, up = 0) {
    const l = Math.hypot(d[0], d[2]) || 1, I = INF[e.k].hit || INF[e.k], h = e.hitBy && e.hitBy.at === this.now ? e.hitBy : (e.hitBy = { at: this.now, x: 0, z: 0, f: 0, y: 0, s: 0, up: 0 });
    const y = q ? Math.max(0, Math.min(1, (q[1] - e.y) / I.h)) : 0.6, s = q ? Math.max(-1, Math.min(1, ((q[0] - e.x) * Math.cos(e.yaw) - (q[2] - e.z) * Math.sin(e.yaw)) / I.r)) : 0;
    h.x += d[0] / l * f; h.z += d[2] / l * f; h.y += y * f; h.s += s * f; h.f += f; h.up = Math.max(h.up, up); this.struck.add(e);
  }
  /** Direction, height, side and force of the last blow, small enough to send: [direction x100, height x100, side x100, force x10, lift x10]. */
  hitOf(e) { const h = e.hitBy; return h && h.f > 0 ? [Math.round(Math.atan2(h.x, h.z) * 100), Math.round(h.y / h.f * 100), Math.round(h.s / h.f * 100), Math.round(Math.min(HITS.most * 1.6, Math.max(h.f, e.dead && h.vol || 0)) * 10), Math.round(h.up * 10)] : null; }
  /** Everyone hit since the last tick: tell the clients (who bend the body), and break the stride of those hit hard enough. */
  tickStruck(t) {
    if (!this.struck.size) return; const out = [];
    for (const e of this.struck) {
      if (e.dead) continue; const h = e.hitBy, f = Math.min(HITS.most, h.f), common = e.k === 'common', y = h.y / (h.f || 1); out.push([e.id, ...this.hitOf(e)]);
      if (e.trav || e.vault || !(common ? ['idle', 'chase', 'attack', 'stun'] : ['chase', 'attack', 'flee']).includes(e.st) || !common && !HITS.light.includes(e.k)) continue;
      if (e.st === 'stun' && e.stunUntil > t + 0.3) continue;                                                                       // already thrown back by a shove, a bat or a blast: that is the stronger of the two, leave it alone
      const l = Math.hypot(h.x, h.z) || 1, trip = common ? f >= HITS.trip || Math.random() < f * 0.55 : f >= HITS.tripSpecial;
      if (trip && t >= (e.steadyAt || 0)) {                                                                                       // off balance: it goes back with the blow and has to find its feet; hit in the legs it takes longer
        e.st = 'stun'; e.stunUntil = t + 0.26 + Math.min(0.42, f * 0.11) + (y < 0.42 ? 0.35 : 0); e.steadyAt = e.stunUntil + (common ? HITS.steady : HITS.steadySpecial); const v = Math.min(3.4, f * (common ? 1.15 : 0.6)); e.vx = h.x / l * v; e.vz = h.z / l * v;
      } else e.slowUntil = t + HITS.slowFor;
    }
    this.struck.clear(); if (out.length) this.room.emit({ e: 'zi', l: out });
  }

  // ---- over things: sandbags, barriers, counters, a car's bonnet
  /** The highest thing underfoot within a body's width of (x, z): whatever is about to be cleared counts before the feet are over it. */
  topAt(b, x, z, y, ux, uz, w = 0.32) { let f = floorAt(b, x, z, y); for (const [i, j] of [[w, w], [w, -w], [-w, w], [-w, -w]]) f = Math.max(f, floorAt(b, x + ux * i - uz * j, z + uz * i + ux * j, y)); return f; }
  /** The straight line to the target, if nothing is in the way that can't be hopped over. True only when there is something to hop. */
  overWay(e, tgt, d) {
    if (this.now < (e.overAt || 0)) return e.overOk; e.overAt = this.now + 0.3; e.overOk = false; if (d > VAULT.sight || Math.abs(tgt.y - e.y) > 1.2) return false;
    const ux = (tgt.x - e.x) / d, uz = (tgt.z - e.z) / d; let run = 0, any = false;
    for (let s = 0.4; s < d - 0.5; s += 0.35) {
      const x = e.x + ux * s, z = e.z + uz * s, b = this.around(x, z), f = floorAt(b, x, z, e.y + VAULT.high + 0.05), up = f - e.y, t = this.topAt(b, x, z, e.y + VAULT.high + 0.05, ux, uz, 0.31); if (up < -1.3 || up > VAULT.high || hitBox(b, x, t + (t - e.y > 0.5 ? 0.15 : 0.6), z, 0.3, 1.1)) return false;
      if (up > 0.5) { any = true; run += 0.35; if (run > VAULT.deep) return false; } else run = 0;
    }
    return e.overOk = any;
  }
  /** Standing up against something low, going (ux, uz): find the far side of it, and go. */
  tryVault(e, ux, uz) {
    if (this.now < (e.vaultAt || 0) || this.use.blocking(e)) return false; e.vaultAt = this.now + 0.25; const I = INF[e.k], r = Math.min(0.6, I.r); let top = 0;
    for (let s = 0.15; s < VAULT.deep + 2 * r + 0.4; s += 0.15) {
      const x = e.x + ux * s, z = e.z + uz * s, b = this.around(x, z), f = floorAt(b, x, z, e.y + VAULT.high + 0.05), up = f - e.y; if (up < -1.3 || hitBox(b, x, Math.max(this.topAt(b, x, z, e.y + VAULT.high + 0.05, ux, uz), e.y + top) + 0.15, z, Math.min(0.3, r), 1.0)) return false;
      top = Math.max(top, up); if (top < 0.5 && s > r + 0.6) return false; if (top < 0.5 || up > 0.5 || hitBox(b, x, f + 0.56, z, r, Math.max(0.4, Math.min(1.4, I.h) - 0.6))) continue;
      e.vault = { x0: e.x, y0: e.y, z0: e.z, x1: x, y1: f, z1: z, h: top + 0.2 - Math.max(0, up) * 0.5, t0: this.now, dur: Math.max(0.42, Math.min(0.9, s / Math.max(3, I.speed * 0.85))) }; e.yaw = Math.atan2(-ux, -uz); e.st = 'vault'; return true;
    }
    return false;
  }
  tickVault(e) {
    const v = e.vault, k = Math.min(1, (this.now - v.t0) / v.dur); e.x = v.x0 + (v.x1 - v.x0) * k; e.z = v.z0 + (v.z1 - v.z0) * k; e.y = v.y0 + (v.y1 - v.y0) * k + v.h * 4 * k * (1 - k); e.vy = 0; e.stuckT = 0;
    if (k >= 1) { e.y = v.y1; e.vault = null; e.next = -1; const n = this.node(e.x, e.y, e.z); if (n) e.node = n.i; if (e.st === 'vault') e.st = 'chase'; e.overAt = 0; }
  }

  moveEnt(e, dx, dz, dt, r) {
    if (e.st !== 'stun') { const q = this.tn(family(e.k) + 'Speed'); dx *= q; dz *= q; }
    if (e.mistUntil > this.now) { dx *= USABLES.ext.slow; dz *= USABLES.ext.slow; } if (e.slowUntil > this.now && e.st !== 'stun') { dx *= HITS.slow; dz *= HITS.slow; }
    const b = this.around(e.x, e.z), y0 = e.y + 0.56, hh = Math.max(0.4, INF[e.k].h - 0.6);
    let nx = e.x + dx * dt;
    let shut = 0; if (!hitBox(b, nx, y0, e.z, r, hh)) e.x = nx; else shut += Math.abs(dx);
    let nz = e.z + dz * dt;
    if (!hitBox(b, e.x, y0, nz, r, hh)) e.z = nz; else shut += Math.abs(dz);
    if (shut && e.k !== 'common' && ['chase', 'rage', 'flee'].includes(e.st)) { const sp = Math.hypot(dx, dz) || 1; if (shut > sp * 0.6 && this.tryVault(e, dx / sp, dz / sp)) return; }
    const fy = floorAt(b, e.x, e.z, e.y + 0.6);
    if (fy > -50) { if (fy >= e.y - 0.05) { e.y = fy; e.vy = 0; } else { e.vy -= GRAV * dt; e.y = Math.max(fy, e.y + e.vy * dt); if (e.y <= fy) { e.y = fy; e.vy = 0; } } }
  }

  /** Direction toward a goal: straight when close with line of sight, otherwise downhill on the flow field. */
  /** Which way to go next, fires and all. */
  steer(e, tgt, field, dt) { const v = this.course(e, tgt, field, dt); return field && field === this.lureField ? v : this.dodge(e, v); }      // a lure makes them forget the flames
  course(e, tgt, field, dt) {
    const nav = this.map.nav, t = this.now; if (field && field === this.field) field = this.wayFields[e.way] || field;       // everyone after the survivors has a way of their own
    if (tgt) {
      const d = Math.hypot(tgt.x - e.x, tgt.z - e.z);
      if (t >= e.losAt) { e.losAt = t + 0.25 + Math.random() * 0.1; e.los = d < 40 && this.los(e, 1.0, tgt, 1.0); }
      if (e.k !== "common" && (e.stuckT || 0) > 0.9) e.roundAt = t + 2;                                                                            // caught on something low between them: walk round it
      if (e.los && d < 11 && Math.abs(tgt.y - e.y) < 1.6 && !(e.roundAt > t)) {                                                                   // in sight: come in from the side it is on, so the pack closes round instead of queueing
        if ((e.stuckT || 0) > 0.3) e.flank *= -0.4;
        const l = d || 1, a = e.flank * Math.max(0, Math.min(1, (d - 1.6) / 7)), c = Math.cos(a), s = Math.sin(a), ux = (tgt.x - e.x) / l, uz = (tgt.z - e.z) / l; return [ux * c - uz * s, ux * s + uz * c, d];
      }
    }
    if (tgt && e.k !== 'common' && field !== this.lureField && !(e.roundAt > t)) { const d = Math.hypot(tgt.x - e.x, tgt.z - e.z); if (d > 1 && this.overWay(e, tgt, d)) return [(tgt.x - e.x) / d, (tgt.z - e.z) / d, d]; }        // only sandbags between them: straight over
    if (!field) return [0, 0, Infinity];
    const cur = nav.nodes[e.node];
    if (!cur || Math.hypot(cur.x - e.x, cur.z - e.z) > 2.6 || Math.abs(cur.y - e.y) > 1.4) { const n = this.node(e.x, e.y, e.z); if (n) { e.node = n.i; e.next = -1; } }
    if (!(field[e.node] < Infinity) && nav.nodes[e.node].cl) { const c = nav.nodes[e.node].cl[0]; e.trav = { j: c.j, pts: c.pts, k: 0 }; return [0, 0, Infinity]; }      // stranded up high: come down
    if (nav.nodes[e.node].cl && e.k !== 'vanguard') {                                                                                     // the shortest way on is up a wall, off a roof or through a window
      const c = climbFrom(nav, field, e.node);
      if (c) { const n = nav.nodes[e.node], d = Math.hypot(n.x - e.x, n.z - e.z); if (d < 1.3) { e.trav = { j: c.j, pts: c.pts, k: 1 }; return [0, 0, field[e.node]]; } return [(n.x - e.x) / d, (n.z - e.z) / d, field[e.node]]; }
    }
    if (e.next < 0 || field[e.next] >= field[e.node]) e.next = downhill(nav, field, e.node, this.walls);
    if (e.next < 0) { if (tgt) { const d = Math.hypot(tgt.x - e.x, tgt.z - e.z) || 1; return [(tgt.x - e.x) / d, (tgt.z - e.z) / d, d]; } return [0, 0, field[e.node]]; }
    const n = nav.nodes[e.next], gx = n.x + e.jx * 0.5, gz = n.z + e.jz * 0.5, d = Math.hypot(gx - e.x, gz - e.z);
    if (d < 0.75) { e.node = e.next; e.next = downhill(nav, field, e.node, this.walls); }
    const l = d || 1;
    return [(gx - e.x) / l, (gz - e.z) / l, field[e.node]];
  }

  /** Up a wall, along a ledge, down off a roof: the climb's own path, so nothing snags on the way. */
  travel(e, dt) {
    const v = e.trav, p = v.pts[v.k], dx = p[0] - e.x, dy = p[1] - e.y, dz = p[2] - e.z, h = Math.hypot(dx, dz), d = Math.hypot(dx, dy, dz);
    const sp = (dy > 0.3 && dy > h ? 3.6 : dy < -0.3 && -dy > h ? 9 : INF[e.k].speed * 0.85) * (e.sm || 1), m = Math.min(1, sp * dt / (d || 1));
    e.x += dx * m; e.y += dy * m; e.z += dz * m; e.vy = 0; e.st = 'climb'; e.stuckT = 0; e.cl = null;
    const q = v.pts[Math.min(v.pts.length - 1, v.k + 1)], fx = h > 0.2 ? dx : q[0] - e.x, fz = h > 0.2 ? dz : q[2] - e.z; if (Math.hypot(fx, fz) > 0.1) e.yaw = Math.atan2(-fx, -fz);
    if (d <= sp * dt + 0.02 && ++v.k >= v.pts.length) { e.trav = null; e.node = v.j; e.next = -1; e.st = 'chase'; if (this.map.nav.nodes[v.j].perch) e.holdUntil = this.now + 12; }
  }
  /** Clowns, policemen and coaches lift the plain infected around them. */
  tickAuras(t) {
    if (t < (this.auraAt || 0)) return; this.auraAt = t + 0.3;
    this.tickColumns(t);
    const lead = this.ents.filter(e => e.v), C = this.ents.filter(e => e.k === 'common' && !e.v); for (const c of C) { c.dm = 1; c.sm = 1; }
    for (const p of this.infectedPlayers()) p.dm = 1;
    for (const v of lead) {
      const I = INF[v.v], R = I.aura * I.aura;
      for (const c of C) {
        if ((c.x - v.x) ** 2 + (c.z - v.z) ** 2 > R || Math.abs(c.y - v.y) > 5) continue;
        if (I.dmgBoost) c.dm = I.dmgBoost; if (I.speedBoost) c.sm = I.speedBoost;
        if (v.v === 'clown') { if (c.st === 'idle') { c.boss = v; if (v.st !== 'idle') c.st = 'chase'; } if (v.tgt && c.st === 'chase') { c.tgt = v.tgt; c.retarget = t + 1; } }
      }
      if (I.dmgBoost) for (const p of this.infectedPlayers()) if (p.body && (p.x - v.x) ** 2 + (p.z - v.z) ** 2 < R) p.dm = I.dmgBoost;
    }
  }

  /** Commons fall in behind a Vanguard: three abreast, close up. They leave the column once he is in reach of someone, when he falls, or when a survivor is right beside them. */
  tickColumns(t) {
    const I = INF.vanguard, all = [...this.ents.filter(e => e.k === 'vanguard' && !e.dead && e.delay <= t), ...this.infectedPlayers().filter(p => p.cls === 'vanguard' && p.alive && !p.ghost)], up = this.survivorsUp(), F = this.field, taken = new Set();
    for (const v of all) {
      v.pack ||= Math.round(rnd(I.pack[0], I.pack[1])); const vn = v.ent ? v.node : (this.node(v.x, v.y, v.z) || {}).i, vf = F && vn != null ? F[vn] : Infinity, near = Math.min(99, ...up.map(p => Math.hypot(p.x - v.x, p.z - v.z)));
      v.loose = near < 5.5 ? t + 3 : v.loose || 0; if (v.loose > t) continue;
      const C = []; for (const c of this.ents) {
        if (c.k !== 'common' || c.dead || c.delay > t || c.trav || taken.has(c) || c.st === 'stun' || (c.freeAt || 0) > t) continue; const d = Math.hypot(c.x - v.x, c.z - v.z); if (d > I.packR || Math.abs(c.y - v.y) > 2) continue;
        if (F && c.lead !== v.id && F[c.node] < vf - 5) continue;                                                                    // already nearer to them than he is
        if (up.some(p => Math.hypot(p.x - c.x, p.z - c.z) < 3)) { c.freeAt = t + 4; continue; } C.push([c.lead === v.id ? d - 8 : d, c]);
      }
      C.sort((a, b) => a[0] - b[0]); C.length = Math.min(C.length, v.pack);
      const S = C.map(q => q[1]).sort((a, b) => (a.slot ?? 99) - (b.slot ?? 99)); S.forEach((c, i) => { taken.add(c); c.slot = i; c.lead = v.id; if (c.st === 'idle') c.st = 'chase'; });
      v.follow = S.length;
    }
    for (const c of this.ents) if (c.lead && !taken.has(c)) { c.lead = 0; c.slot = null; }
  }
  /** Where a follower wants to be; false once it is on its own. */
  inColumn(e, dt) {
    const v = this.ents.find(q => q.id === e.lead) || this.room.players.get(e.lead); if (!v || v.dead || !v.alive && !v.ent) { e.lead = 0; return false; }
    const row = (e.slot / 3) | 0, col = e.slot % 3 - 1, bx = Math.sin(v.yaw), bz = Math.cos(v.yaw), back = 0.95 + row * 0.62, u = col * 0.62 + (row % 2 ? 0.14 : -0.14), I = INF.common; let x = v.x + bx * back + bz * u, z = v.z + bz * back - bx * u;
    const dv = Math.hypot(v.x - e.x, v.z - e.z), h = raycast(this.map.boxes, [v.x, v.y + 0.7, v.z], [bx, 0, bz], back + 0.4); if (h && h.t < back + 0.4) { const q = Math.max(0.7, h.t - 0.5); x = v.x + bx * q + bz * u; z = v.z + bz * q - bx * u; }      // a wall behind him: bunch up
    if (dv > 9 || !this.los(e, 0.9, v, 0.9)) { const tgt = this.room.players.get(e.tgt) || this.survivorsUp()[0]; if (!tgt) return false; const fe = this.field ? this.field[e.node] : 0, n = v.ent ? v.node : (this.node(v.x, v.y, v.z) || {}).i, fv = this.field && n != null ? this.field[n] : 0; if (fe < fv + 1.5) { e.yaw = Math.atan2(-(v.x - e.x), -(v.z - e.z)); return true; } const [ux, uz] = this.steer(e, tgt, this.field, dt); this.moveEnt(e, ux * I.speed * 0.85, uz * I.speed * 0.85, dt, I.r); if (ux || uz) e.yaw = Math.atan2(-ux, -uz); return true; }      // on the way to him along the route, or waiting for him to come up
    const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz), sp = Math.min(I.speed * 0.9, d * 5); if (d > 0.12) this.moveEnt(e, dx / d * sp, dz / d * sp, dt, I.r); e.stuckT = 0; e.next = -1;
    if (d > 1.2) e.yaw = Math.atan2(-dx, -dz); else e.yaw = v.yaw; return true;
  }
  tick_vanguard(e, dt, t) {
    const I = INF.vanguard, H = I.shield;
    if (e.st === 'stun') { if (t >= e.stunUntil) e.st = 'chase'; else { this.moveEnt(e, e.vx, e.vz, dt, I.r); e.vx *= 0.85; e.vz *= 0.85; return; } }
    if (!e.tgt || t >= (e.retarget || 0)) { e.retarget = t + 2.5; const p = this.pickTarget(e); e.tgt = p ? p.id : null; }
    const tgt = this.room.players.get(e.tgt); if (!tgt || !tgt.alive || tgt.dead || tgt.closet) { e.tgt = null; return; }
    const dx = tgt.x - e.x, dz = tgt.z - e.z, dist = Math.hypot(dx, dz), [ux, uz] = dist < 1.3 ? [0, 0] : this.steer(e, tgt, this.groundField, dt); e.st = 'chase';
    // he turns slowly: towards whoever he is after once he sees them, otherwise the way he is walking
    const want = e.los && dist < 26 ? Math.atan2(-dx, -dz) : ux || uz ? Math.atan2(-ux, -uz) : e.yaw; let a = want - e.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); e.yaw += Math.max(-H.turn * dt, Math.min(H.turn * dt, a));
    const go = Math.max(0.25, Math.cos(a)); if (ux || uz) this.moveEnt(e, ux * I.speed * go, uz * I.speed * go, dt, I.r);
    if (t >= e.abAt && dist < I.range * 0.85 && Math.abs(a) < 0.7) this.bash(e, -Math.sin(e.yaw), -Math.cos(e.yaw)); else if (dist < I.reach && Math.abs(a) < 0.9) this.clawAt(e, tgt, t);
  }
  /** Both shields forward: everyone in front of him is launched ten metres (FLING.vanguard). */
  bash(a, fx, fz) {
    const I = INF.vanguard; a.abAt = this.now + I.cd; this.room.emit({ e: 'bash', i: a.id, x: r2(a.x + fx), y: r2(a.y + 1.2), z: r2(a.z + fz) });
    for (const s of this.survivorsUp()) { const dx = s.x - a.x, dz = s.z - a.z, d = Math.hypot(dx, dz) || 1; if (d > I.range || (dx * fx + dz * fz) / d < 0.45 || Math.abs(s.y - a.y) > 1.6 || !this.los(a, 1, s, 1)) continue; this.damagePlayer(s, I.bash, a, 'vanguard', false); this.room.emit({ e: 'flesh', v: s.id }); this.fling(s, dx / d * 0.5 + fx, dz / d * 0.5 + fz, 'vanguard'); }
  }

  tickEnts(dt) {
    const t = this.now;
    this.tickAuras(t); for (const p of this.room.players.values()) p.claws = 0;
    for (const e of [...this.ents]) {
      if (e.dead || e.delay > t) continue;
      if (e.vault) { this.tickVault(e); if (e.y < -20) this.killEnt(e, null, 'fall'); continue; }
      if (e.trav && e.st !== 'stun') { this.travel(e, dt); continue; }
      if (e.trav) e.trav = null;                                                                   // knocked off the wall
      const fn = this['tick_' + e.k];
      if (e.st === 'chase' && e.next < 0 && this.field && !(this.field[e.node] < 1e9) && this.nearestDist(e) > 40) { e.lost = (e.lost || 0) + dt; if (e.lost > 5 && !this.visibleToSurvivors(e.x, e.y, e.z)) { this.ents.splice(this.ents.indexOf(e), 1); continue; } } else e.lost = 0;      // the team is so far off that there is no way to it any more: recycled, or a finale would wait for it for ever
      const ox = e.x, oz = e.z;
      if (fn) fn.call(this, e, dt, t);
      // stuck on a corner while chasing: squeeze through to the next nav node
      if (e.st === 'chase' || e.st === 'rage') {
        if (Math.hypot(e.x - ox, e.z - oz) < 0.25 * dt) { e.stuckT = (e.stuckT || 0) + dt; } else e.stuckT = 0;
        const door = this.doorAt(e); if (door) { e.stuckT = 0; this.poundDoor(door, dt, e); if (t > e.atkAt) { e.atkAt = t + 0.9; this.room.emit({ e: 'claw', i: e.id }); } }
        if (e.stuckT > 0.15) { const tb = this.use.blocking(e); if (tb) { e.stuckT = 0.16; this.use.pound(tb, dt * (e.k === 'brute' ? 20 : e.k === 'spider' ? 8 : e.k === 'vanguard' || e.k === 'rammer' ? 6 : e.k === 'common' ? 1 : 2)); if (t > e.atkAt) { e.atkAt = t + 0.9; this.room.emit({ e: 'claw', i: e.id }); } } }
        if (e.k !== 'common' && t > (e.progAt || 0)) {                                   // jittering in a door frame counts as stuck too: aim for the middle of the way, and if that does not help, step on to it
          const same = e.progAt && Math.hypot(e.x - e.px, e.z - e.pz) < 0.8 && this.survivorsUp().every(q => Math.hypot(q.x - e.x, q.z - e.z) > 3) && !this.doorAt(e) && !this.use.blocking(e); e.noProg = same ? (e.noProg || 0) + 1 : 0; e.px = e.x; e.pz = e.z; e.progAt = t + 2;
          if (e.noProg) { e.jx = e.jz = 0; e.roundAt = t + 4; if (e.noProg > 1 && e.next >= 0) { const n = this.map.nav.nodes[e.next]; if (Math.hypot(n.x - e.x, n.z - e.z) < 3) { e.x = n.x; e.y = n.y; e.z = n.z; e.node = e.next; e.next = -1; } } }
        }
        if (e.stuckT > 1.2 && e.next < 0) {                                                 // at the end of its path and wedged: on to whichever neighbour is nearer, or scramble up beside them
          const up = this.survivorsUp(), near = (x, z) => Math.min(...up.map(q => Math.hypot(q.x - x, q.z - z))), here = up.length ? near(e.x, e.z) : 0, c = this.map.nav.nodes[e.node];
          if (here > 1.1 && here < 6 && c) {
            const shut = i => c.lb && c.lb[i] && this.walls.has(c.lb[i]), own = c.links.length && c.links.every(i => shut(i) && String(c.lb[i])[0] === 'o');       // hemmed in by nothing but loose objects: step out between them
            const n = c.links.map(i => this.map.nav.nodes[i]).filter(q => !(q.dyn && this.walls.has(q.dyn)) && (own || !shut(q.i))).sort((p, q) => near(p.x, p.z) - near(q.x, q.z))[0];
            if (n && near(n.x, n.z) < here - 0.4) { e.x = n.x; e.y = n.y; e.z = n.z; e.node = n.i; e.stuckT = 0; }
            else { const v = up.find(q => Math.hypot(q.x - e.x, q.z - e.z) === here); if (v && here < 3.4 && Math.abs(v.y - e.y) < 1.8 && this.los(e, 1.2, v, 1.2)) { const k = 0.8 / here, x = v.x + (e.x - v.x) * k, z = v.z + (e.z - v.z) * k, y = floorAt(this.map.boxes, x, z, v.y + 0.4); if (y > e.y - 1 && !hitBox(this.map.boxes, x, y + 0.56, z, 0.25, 0.8)) { e.x = x; e.y = y; e.z = z; e.stuckT = 0; } } }
          }
        }
        if (e.stuckT > 1.2 && e.next >= 0) { const n = this.map.nav.nodes[e.next]; if (n && Math.hypot(n.x - e.x, n.z - e.z) < 3) { e.x = n.x; e.z = n.z; e.y = n.y; e.node = e.next; e.next = -1; } e.stuckT = 0; }
      }
      if (e.burnUntil > t && t >= (e.burnAt || 0)) { e.burnAt = t + 0.5; this.damageEnt(e, e.k === 'common' ? 9 : 14, this.room.players.get(e.burnBy) || null, 'fire'); if (e.dead) continue; }      // incendiary rounds
      if (e.y < -20) this.killEnt(e, null, 'fall');
      // fire / acid
      for (const a of this.areas) if (a.kind === 'fire' && this.burning(a, e.x, e.y, e.z)) { e.burnUntil = Math.max(e.burnUntil || 0, t + 2.5); e.burnBy = a.owner; this.damageEnt(e, (e.k === 'common' ? 120 : e.k === 'brute' || e.k === 'spider' ? 40 : 30) * dt, a.owner ? this.room.players.get(a.owner) : null, 'fire'); if (e.dead) break; }                        // and whoever has been in it burns on for a moment after getting out
    }
    this.separate(t);
  }
  /** The shut safe-room door this infected is pressed against, if whoever it is after is on the other side. */
  doorAt(e) {
    for (const d of this.doors.values()) {
      if (!this.shut(d)) continue; const b = d.dyn.box; if (e.y > b.y0 + 2 || e.y < b.y0 - 2 || e.x < b.x0 - 1.1 || e.x > b.x1 + 1.1 || e.z < b.z0 - 1.1 || e.z > b.z1 + 1.1) continue;
      const g = this.room.players.get(e.tgt); if (g && this.insideOf(d, g) !== this.insideOf(d, e)) return d;
    }
    return null;
  }
  /** The horde spreads out instead of stacking on one point (neighbours only, found on a 1.5 m grid). */
  separate(t) {
    const busy = (e) => e.delay > t || e.trav || e.vault || e.st === 'pin' || e.st === 'air' || e.st === 'lie' || e.st === 'charge', grid = new Map(), S = 1.5, out = this.ents.filter(e => !busy(e));
    out.forEach((e, i) => { e.si = i; const k = Math.floor(e.x / S) * 1000 + Math.floor(e.z / S), l = grid.get(k); if (l) l.push(e); else grid.set(k, [e]); });
    for (const a of out) {
      const ix = Math.floor(a.x / S), iz = Math.floor(a.z / S);
      for (let gx = ix - 1; gx <= ix + 1; gx++) for (let gz = iz - 1; gz <= iz + 1; gz++) { const l = grid.get(gx * 1000 + gz); if (l) for (const b of l) if (b.si > a.si) this.pushApart(a, b); }
    }
  }
  pushApart(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, dd = dx * dx + dz * dz, min = INF[a.k].r + INF[b.k].r;
    if (dd > min * min || dd < 1e-6 || Math.abs(a.y - b.y) > 1.2) return;
    const d = Math.sqrt(dd), push = (min - d) * 0.5, ux = dx / d, uz = dz / d, wa = a.k === 'brute' ? 0.05 : b.k === 'brute' ? 0.95 : 0.5, bx = this.around(a.x, a.z);
    if (!hitBox(bx, a.x - ux * push * 2 * wa, a.y + 0.56, a.z - uz * push * 2 * wa, INF[a.k].r, 1)) { a.x -= ux * push * 2 * wa; a.z -= uz * push * 2 * wa; }
    if (!hitBox(bx, b.x + ux * push * 2 * (1 - wa), b.y + 0.56, b.z + uz * push * 2 * (1 - wa), INF[b.k].r, 1)) { b.x += ux * push * 2 * (1 - wa); b.z += uz * push * 2 * (1 - wa); }
  }

  /** A survivor on a car, table or container: infected below haul themselves up instead of milling around. A climb, once
   *  started, is finished (up the face, then over the edge), so nobody slides back off the ledge. True while climbing. */
  climb(e, tgt, dt) {
    const I = INF[e.k], b = this.map.boxes, dx = tgt.x - e.x, dz = tgt.z - e.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    if (!e.cl) {
      if (tgt.y - e.y < 0.3 || d > 5) return false;
      const wall = hitBox(b, e.x + ux * 0.25, e.y + 0.56, e.z + uz * 0.25, I.r, Math.max(0.4, I.h - 0.6));
      if (!wall || wall.y1 > tgt.y + 0.3 || wall.y1 - e.y > 4) return false;                                       // open ground, or a real wall in between
      e.cl = { top: wall.y1, ux, uz, until: this.now + 3 };
    }
    const c = e.cl;
    if (this.now > c.until) { e.cl = null; return false; }
    const o = hitBox(b, e.x, e.y + 0.56, e.z, I.r * 0.6, Math.max(0.4, I.h - 0.6));
    if (o) { if (o.y1 > c.top + 0.01 && o.y1 <= tgt.y + 0.3) c.top = o.y1; else { e.cl = null; return false; } }        // a higher step (a car's roof): keep climbing; a ceiling: give up
    e.vy = 0; e.stuckT = 0; e.yaw = Math.atan2(-c.ux, -c.uz);
    if (e.y < c.top) { e.y = Math.min(c.top, e.y + 2.8 * dt); return true; }
    e.x += c.ux * 2.5 * dt; e.z += c.uz * 2.5 * dt;
    if (floorAt(b, e.x, e.z, e.y + 0.1) > c.top - 0.1) e.cl = null;
    return true;
  }
  clawAt(e, tgt, t) {
    const I = INF[e.k];
    if (t < e.atkAt) return;
    e.atkAt = t + I.hitEvery * (0.85 + Math.random() * 0.3);
    this.damagePlayer(tgt, this.harm(e.k, 'dmg') * (e.dm || 1), e, e.k, false);
    this.room.emit({ e: 'claw', i: e.id, v: tgt.id });
  }

  // ---- commons
  tick_common(e, dt, t) {
    const I = INF.common;
    if (e.st === 'stun') { if (t >= e.stunUntil) e.st = 'chase'; else { this.moveEnt(e, e.vx, e.vz, dt, I.r); e.vx *= 0.85; e.vz *= 0.85; } return; }
    if (e.st === 'idle') {
      if (t >= e.losAt) {
        e.losAt = t + 0.3 + Math.random() * 0.2;
        for (const p of this.survivorsUp()) { const d = Math.hypot(p.x - e.x, p.z - e.z); if (d < 3.5 || (d < 10 && this.los(e, 1.5, p, 1.5))) { e.st = 'chase'; e.tgt = p.id; this.room.emit({ e: 'alert', i: e.id }); break; } }
        if (this.director.panic && Math.random() < 0.3) e.st = 'chase';
      }
      if (e.st === 'idle' && e.boss && !e.boss.dead) {                                                 // trailing after the clown
        const dx = e.boss.x - e.x, dz = e.boss.z - e.z, d = Math.hypot(dx, dz); if (e.boss.st !== 'idle') e.st = 'chase'; else if (d > 2 + e.seed * 2.5) { this.moveEnt(e, dx / d * 2.4, dz / d * 2.4, dt, I.r); e.yaw = Math.atan2(-dx, -dz); return; }
      }
      if (e.st === 'idle' && t - e.born > 8 && this.field && this.field[e.node] > 75 && Math.random() < 0.01 && !this.visibleToSurvivors(e.x, e.y, e.z)) { this.ents.splice(this.ents.indexOf(e), 1); return; }      // left behind: recycled
      if (e.st === 'idle') { if (Math.sin(t * 0.3 + e.seed * 50) > 0.6) { const a = e.seed * 6.28 + t * 0.1; this.moveEnt(e, Math.cos(a) * I.walk, Math.sin(a) * I.walk, dt, I.r); e.yaw = Math.atan2(-Math.cos(a), -Math.sin(a)); } return; }
    }
    // lured: pipe bombs and bile jars beat everything
    let lure = null;
    for (const a of this.areas) if ((a.kind === 'lure') && Math.hypot(a.x - e.x, a.z - e.z) < a.lure) { lure = a; break; }
    if (lure) {
      const [ux, uz, d] = this.steer(e, lure, this.lureField, dt);
      if (Math.hypot(lure.x - e.x, lure.z - e.z) > 0.9) { this.moveEnt(e, ux * I.speed, uz * I.speed, dt, I.r); e.yaw = Math.atan2(-ux, -uz); }
      e.st = 'chase'; return;
    }
    if (!e.tgt || t >= (e.retarget || 0)) { e.retarget = t + 1 + Math.random(); const p = this.pickTarget(e); e.tgt = p ? p.id : null; }
    if (e.lead && this.inColumn(e, dt)) { e.st = 'chase'; return; }                              // behind a Vanguard
    const tgt = this.room.players.get(e.tgt);
    if (!tgt || !tgt.alive || tgt.dead || tgt.closet) { e.tgt = null; e.st = this.survivorsUp().length ? 'chase' : 'idle'; return; }
    const dx = tgt.x - e.x, dz = tgt.z - e.z, dist = Math.hypot(dx, dz);
    if (dist < I.reach && Math.abs(tgt.y - e.y) < 1.4) {
      e.yaw = Math.atan2(-dx, -dz);
      if ((tgt.claws = (tgt.claws || 0) + 1) > this.crowd) { e.st = 'chase'; e.stuckT = 0; return; }      // no room: press in behind the others
      e.st = 'attack'; this.clawAt(e, tgt, t);
      return;
    }
    e.st = 'chase';
    if (!e.trav && this.climb(e, tgt, dt)) return;
    const field = this.field;
    const [ux, uz] = this.steer(e, tgt, field, dt);
    const sp = I.speed * (e.rush ? 1.05 : 1) * (0.92 + e.seed * 0.16) * (e.v ? INF[e.v].speed / I.speed : e.sm || 1);
    this.moveEnt(e, ux * sp, uz * sp, dt, I.r);
    if (ux || uz) e.yaw = Math.atan2(-ux, -uz);
    // despawn when far behind the team and out of sight (the director recycles them)
    if (field && field[e.node] > 70 && t - e.born > 8 && Math.random() < 0.02 && !this.visibleToSurvivors(e.x, e.y, e.z)) this.ents.splice(this.ents.indexOf(e), 1);
  }

  // ---- specials (AI). Shared: chase, claw at melee range, use the ability when it fits.
  specialChase(e, dt, t, keep = 0) {
    const I = INF[e.k];
    if (e.st === 'stun') { if (t >= e.stunUntil) e.st = 'chase'; else { this.moveEnt(e, e.vx, e.vz, dt, I.r); e.vx *= 0.85; e.vz *= 0.85; return null; } }
    if (!e.tgt || t >= (e.retarget || 0)) { e.retarget = t + 2; const p = this.pickTarget(e); e.tgt = p ? p.id : null; }
    const tgt = this.room.players.get(e.tgt);
    if (!tgt || !tgt.alive || tgt.dead || tgt.closet) { e.tgt = null; return null; }
    const dx = tgt.x - e.x, dz = tgt.z - e.z, dist = Math.hypot(dx, dz);
    if (dist < I.reach && Math.abs(tgt.y - e.y) < 1.5) { e.yaw = Math.atan2(-dx, -dz); this.clawAt(e, tgt, t); e.st = 'attack'; return { tgt, dist }; }
    e.st = 'chase';
    if (this.climb(e, tgt, dt)) return { tgt, dist };
    const up = this.map.nav.nodes[e.node]; if (up && up.perch && e.y > up.y - 0.3 && I.range && t < (e.holdUntil || 0) && dist < I.range - 1) { const y = e.node; this.steer(e, tgt, null, dt); if (e.los && ['lurker', 'tether', 'spitter'].includes(e.k)) { e.node = y; e.yaw = Math.atan2(-dx, -dz); return { tgt, dist }; } }      // a clear view from a roof or a window: stay up there
    const [ux, uz] = this.steer(e, tgt, this.field, dt);
    if (keep && dist < keep && e.los) { e.yaw = Math.atan2(-dx, -dz); return { tgt, dist }; }
    this.moveEnt(e, ux * I.speed, uz * I.speed, dt, I.r);
    if (ux || uz) e.yaw = Math.atan2(-ux, -uz);
    return { tgt, dist };
  }
  tick_lurker(e, dt, t) {
    const I = INF.lurker;
    if (e.st === 'pin') { this.pinTick(e, dt, t); return; }
    if (e.st === 'air') { this.airTick(e, dt, t); return; }
    const r = this.specialChase(e, dt, t, t >= e.abAt ? 9 : 0);
    if (!r) return;
    e.stalk = r.dist < 20;
    if (t >= e.abAt && r.dist > 2.2 && r.dist < I.range && e.los && !r.tgt.pinBy && !r.tgt.down) this.pounce(e, r.tgt);
  }
  pounce(a, tgt) {
    const I = INF.lurker, dx = tgt.x - a.x, dz = tgt.z - a.z, d = Math.hypot(dx, dz) || 1, T = Math.max(0.25, d / I.leap);
    a.vx = dx / T; a.vz = dz / T; a.vy = Math.min(9, (tgt.y - a.y + 0.5 * GRAV * T * T) / T);
    a.st = 'air'; a.airUntil = this.now + 2; a.abAt = this.now + I.cd; a.yaw = Math.atan2(-dx, -dz);
    this.room.emit({ e: 'pounce', i: a.id });
  }
  airTick(e, dt, t) {
    const b = this.map.boxes, I = INF[e.k];
    const nx = e.x + e.vx * dt, nz = e.z + e.vz * dt, ny = e.y + e.vy * dt; e.vy -= GRAV * dt;
    if (hitBox(b, nx, Math.max(ny, e.y) + 0.3, nz, I.r, 0.8)) { e.vx = 0; e.vz = 0; } else { e.x = nx; e.z = nz; }
    const fy = floorAt(b, e.x, e.z, Math.max(e.y, ny) + 0.3);
    e.y = ny;
    if (e.y <= fy) { e.y = fy; e.st = 'chase'; e.vy = 0; }
    if (t > e.airUntil) e.st = 'chase';
    for (const p of this.survivorsUp()) {
      if (p.pinBy || p.down && Math.random() < 0.5) continue;
      if (Math.hypot(p.x - e.x, p.z - e.z) < 1.25 && Math.abs(p.y + 0.6 - e.y) < 1.4) { this.pin(p, e, 'pounce'); break; }
    }
  }
  tick_tether(e, dt, t) {
    const I = INF.tether;
    if (e.st === 'pin') { this.pinTick(e, dt, t); return; }
    const r = this.specialChase(e, dt, t, t >= e.abAt ? 15 : 0);
    if (!r) return;
    if (t >= e.abAt && r.dist > 3 && r.dist < I.range && e.los && !r.tgt.pinBy) this.tongue(e, r.tgt);
  }
  tongue(a, tgt) {
    a.st = 'pin'; a.abAt = this.now + INF.tether.cd; a.tongueLos = this.now;
    this.pin(tgt, a, 'tongue');
  }
  tick_bloater(e, dt, t) {
    const I = INF.bloater;
    const r = this.specialChase(e, dt, t, t >= e.abAt ? 3.5 : 0);
    if (!r) return;
    if (t >= e.abAt && r.dist < I.range - 0.5 && e.los) this.vomit(e, Math.atan2(-(r.tgt.x - e.x), -(r.tgt.z - e.z)));
  }
  vomit(a, yaw) {
    const I = INF.bloater, t = this.now; a.abAt = t + I.cd;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw); let hit = 0;
    for (const p of this.survivorsUp()) {
      const dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz);
      if (d > I.range || (d > 0.5 && (dx * fx + dz * fz) / d < 0.55)) continue;
      if (!this.los(a, 1.4, p, 1.3)) continue;
      this.bile(p, a); hit++;
    }
    this.room.emit({ e: 'vomit', i: a.id, x: r2(a.x), y: r2(a.y), z: r2(a.z), a: r2(yaw) });
    return hit;
  }
  bile(p, by) {
    const t = this.now, fresh = !(p.bileUntil > t);
    p.bileUntil = t + INF.bloater.blind;
    if (fresh) { this.director.mobAtVictim(p); this.room.emit({ e: 'biled', id: p.id }); this.director.bump(p, 0.25); }
  }
  burst(a) {
    this.room.emit({ e: 'pop', x: r2(a.x), y: r2(a.y + 1), z: r2(a.z) });
    for (const p of this.survivorsUp()) if (Math.hypot(p.x - a.x, p.z - a.z) < INF.bloater.splash && this.los(a, 1.0, p, 1.0)) this.bile(p, a);
    const n = INF.bloater.gobs, a0 = Math.random() * 6.283;                                                    // and gobs of it thrown out all round, well past the splash: whoever one lands on is covered too
    for (let i = 0; i < n; i++) { const an = a0 + (i + (Math.random() - 0.5) * 0.7) / n * 6.283, v = 4.2 + Math.random() * 4; this.projs.push({ id: this.nextEnt++, kind: 'gob', x: a.x, y: a.y + 1.2, z: a.z, vx: Math.cos(an) * v, vz: Math.sin(an) * v, vy: 4 + Math.random() * 3, g: 13, owner: a.id, born: this.now }); }
  }
  tick_spitter(e, dt, t) {
    const I = INF.spitter;
    if (e.st === 'flee') {
      if (t > e.fleeUntil) e.st = 'chase';
      else { const nav = this.map.nav, f = this.field, cur = this.node(e.x, e.y, e.z); if (cur && f) { let best = null, bv = f[cur.i]; for (const j of cur.links) if (f[j] > bv && isFinite(f[j])) { bv = f[j]; best = nav.nodes[j]; } if (best) { const dx = best.x - e.x, dz = best.z - e.z, d = Math.hypot(dx, dz) || 1; this.moveEnt(e, dx / d * I.speed, dz / d * I.speed, dt, I.r); } } return; }
    }
    const r = this.specialChase(e, dt, t, t >= e.abAt ? 18 : 0);
    if (!r) return;
    if (t >= e.abAt && r.dist > 4 && r.dist < I.range && e.los) { this.spit(e, r.tgt); e.st = 'flee'; e.fleeUntil = t + 4; }
  }
  spit(a, tgt) {
    const I = INF.spitter; a.abAt = this.now + I.cd;
    const o = [a.x, a.y + 1.6, a.z], dx = tgt.x + (tgt.vx || 0) * 0.4 - o[0], dz = tgt.z + (tgt.vz || 0) * 0.4 - o[2], d = Math.hypot(dx, dz) || 1, T = Math.max(0.5, d / 16);
    this.projs.push({ id: this.nextEnt++, kind: 'glob', x: o[0], y: o[1], z: o[2], vx: dx / T, vz: dz / T, vy: (tgt.y - o[1] + 0.5 * 9 * T * T) / T, g: 9, owner: a.id, born: this.now });
    this.room.emit({ e: 'spit', i: a.id });
  }
  spitDir(a, dir) {
    const I = INF.spitter; a.abAt = this.now + I.cd;
    const o = [a.x, a.y + 1.6, a.z], sp = 17;
    this.projs.push({ id: this.nextEnt++, kind: 'glob', x: o[0], y: o[1], z: o[2], vx: dir[0] * sp, vy: dir[1] * sp + 3, vz: dir[2] * sp, g: 9, owner: a.id, born: this.now });
    this.room.emit({ e: 'spit', i: a.id });
  }
  // ---- Rammer: brace, charge in a straight line, carry the first survivor hit, slam them into whatever stops it (AI or player)
  tick_rammer(e, dt, t) {
    const I = INF.rammer;
    if (e.charge) return this.chargeTick(e, dt, t);
    if (e.st === 'pin') return this.pinTick(e, dt, t);
    const r = this.specialChase(e, dt, t, t >= e.abAt ? 6 : 0);
    if (!r || t < e.abAt || r.dist < 3.5 || r.dist > I.range || !e.los || r.tgt.pinBy || r.tgt.down || Math.abs(r.tgt.y - e.y) > 0.8) return;
    if (this.los(e, 0.4, r.tgt, 0.4)) this.charge(e, r.tgt.x - e.x + (r.tgt.vx || 0) * 0.3, r.tgt.z - e.z + (r.tgt.vz || 0) * 0.3);
  }
  charge(a, dx, dz) {
    const I = INF.rammer, d = Math.hypot(dx, dz) || 1, t = this.now;
    a.charge = { ux: dx / d, uz: dz / d, at: t + I.brace, until: t + I.brace + I.run, hit: new Set() };
    a.abAt = t + I.cd; a.yaw = Math.atan2(-dx, -dz); if (a.ent) a.st = 'brace';
    this.room.emit({ e: 'charge', i: a.id });
  }
  chargeTick(a, dt, t) {
    const I = INF.rammer, c = a.charge, b = this.map.boxes;
    if (t < c.at) return;
    if (a.ent) a.st = 'charge'; const nose = a.pinV ? 0.66 : 0.40;                          // his head and shoulders are well ahead of his feet, and so is whoever he is carrying
    a.yaw = Math.atan2(-c.ux, -c.uz);
    if (a.pinV && (a.pinV.dead || !a.pinV.alive)) { this.release(a.pinV, 'dead'); return; }
    for (let k = 0; k < 3; k++) {                                              // small steps, so it can't pass through a thin wall
      const nx = a.x + c.ux * I.charge * dt / 3, nz = a.z + c.uz * I.charge * dt / 3, fy = floorAt(b, nx, nz, a.y + 0.6);
      if (fy < -50 || hitBox(b, nx, a.y + 0.6, nz, I.r, 1.2) || hitBox(b, nx + c.ux * nose, a.y + 0.6, nz + c.uz * nose, 0.32, 1.0)) return this.endCharge(a, true);
      a.x = nx; a.z = nz; a.y = fy >= a.y - 0.05 ? fy : Math.max(fy, a.y - 9 * dt / 3);
    }
    for (const s of this.survivorsUp()) {
      if (c.hit.has(s) || s === a.pinV || Math.hypot(s.x - a.x, s.z - a.z) > 1.15 || Math.abs(s.y - a.y) > 1.3) continue;
      c.hit.add(s);
      if (!a.pinV && !s.pinBy && !s.fling && !s.down && this.pin(s, a, 'carry')) { this.room.emit({ e: 'ram', i: a.id, v: s.id, x: r2(s.x), y: r2(s.y + 1), z: r2(s.z) }); continue; }
      if (s.pinBy || s.fling) continue;
      this.damagePlayer(s, this.harm('rammer', 'slam'), a, 'rammer', false); this.room.emit({ e: 'flesh', v: s.id });
      const side = ((s.x - a.x) * -c.uz + (s.z - a.z) * c.ux) > 0 ? 1 : -1;
      if (!s.down && !s.dead) this.room.send(s, { t: 'kb', vx: r2(-c.uz * side * 7 + c.ux * 3), vy: 4, vz: r2(c.ux * side * 7 + c.uz * 3) });
    }
    for (const e of this.ents) if (e.k === 'common' && Math.hypot(e.x - a.x, e.z - a.z) < 1.2) { e.st = 'stun'; e.stunUntil = t + 0.6; e.vx = (e.x - a.x) * 6; e.vz = (e.z - a.z) * 6; }
    const v = a.pinV; if (v) { const vx = a.x + c.ux * 0.6, vz = a.z + c.uz * 0.6, free = !hitBox(b, vx, a.y + 0.6, vz, 0.25, 1); v.x = free ? vx : a.x; v.z = free ? vz : a.z; v.y = a.y; }
    if (t > c.until) this.endCharge(a, false);
  }
  endCharge(a, wall) {
    const v = a.pinV; a.charge = null;
    if (v) { a.pinMode = 'pummel'; this.layOut(a, v, 'rammer'); if (a.ent) a.st = 'pin'; a.poundAt = this.now + INF.rammer.every / 2; this.damagePlayer(v, this.harm('rammer', 'slam'), a, 'rammer', false); }
    else { if (a.ent) a.st = wall ? 'stun' : 'chase'; if (wall) { a.stunUntil = this.now + 1.4; a.vx = a.vz = 0; } }
    if (!a.ent) this.room.send(a, { t: 'tp', x: a.x, y: a.y, z: a.z });
    if (wall) this.room.emit({ e: 'slam', i: a.id, x: r2(a.x), y: r2(a.y + 1), z: r2(a.z) });
  }
  // ---- Crawler: a corpse until someone walks past; then it drags itself after them, and plays dead again once nobody is looking
  tick_crawler(e, dt, t) {
    const I = INF.crawler;
    if (e.st === 'pin') return this.pinTick(e, dt, t);
    if (e.st === 'lie') {
      for (const p of this.survivorsUp()) if (!p.pinBy && !p.down && Math.hypot(p.x - e.x, p.z - e.z) < I.grab && Math.abs(p.y - e.y) < 0.9 && this.los(e, 0.35, p, 0.6)) { this.grab(e, p); return; }
      if (this.teamFlow && this.teamFlow.min > this.base.flow[e.node] + 14 && Math.random() < 0.02 && !this.visibleToSurvivors(e.x, e.y, e.z)) this.ents.splice(this.ents.indexOf(e), 1);      // the team is past it: recycled
      return;
    }
    const r = this.specialChase(e, dt, t);
    if (!r) return;
    if (t >= e.abAt && r.dist < I.grab && !r.tgt.pinBy && !r.tgt.down && Math.abs(r.tgt.y - e.y) < 0.9) return this.grab(e, r.tgt);
    if (t - (e.wokeAt || e.born) > 8 && r.dist > 6 && !this.visibleToSurvivors(e.x, e.y, e.z)) { e.st = 'lie'; e.vx = e.vz = 0; }
  }
  grab(a, v) { a.abAt = this.now + INF.crawler.cd; a.wokeAt = this.now; a.yaw = Math.atan2(-(v.x - a.x), -(v.z - a.z)); this.pin(v, a, 'grab'); }
  tick_brute(e, dt, t) {
    const I = INF.brute;
    if (e.st === 'throw') { if (t >= e.throwAt) { const tg = this.room.players.get(e.tgt); if (tg) this.rock(e, tg); e.st = 'chase'; } return; }
    if (!e.tgt || t >= (e.retarget || 0)) { e.retarget = t + 4; const p = this.pickTarget(e); e.tgt = p ? p.id : null; }
    const tgt = this.room.players.get(e.tgt);
    if (!tgt || !tgt.alive || tgt.dead) { e.tgt = null; e.retarget = 0; return; }
    const dx = tgt.x - e.x, dz = tgt.z - e.z, dist = Math.hypot(dx, dz);
    if (dist < I.reach && Math.abs(tgt.y - e.y) < 3) {
      e.yaw = Math.atan2(-dx, -dz); e.st = 'attack';
      if (t >= e.atkAt) { e.atkAt = t + I.hitEvery; this.punch(e, tgt); }
      return;
    }
    e.st = 'chase';
    if (this.climb(e, tgt, dt)) return;
    if (dist > 4.5 && dist < CARHIT.sight && t >= (e.carAt || 0) && !tgt.down) {                                                       // a car on the way to them: why walk
      if (t >= (e.carLook || 0)) { e.carLook = t + 0.3; const c = this.cars.near(e, CARHIT.seek, dx / dist, dz / dist); e.car = c && Math.hypot(tgt.x - c.x, tgt.z - c.z) > 3 && this.cars.clear(c, tgt) ? c : null; }
      const c = e.car; if (c && !c.fly && !c.gone) { const cx = c.x - e.x, cz = c.z - e.z, cd = Math.hypot(cx, cz) || 1; e.yaw = Math.atan2(-cx, -cz); if (this.cars.near(e, 1.5) === c) { e.carAt = t + CARHIT.every; e.car = null; e.atkAt = t + I.hitEvery * 0.8; e.st = 'attack'; const T = Math.min(1, Math.hypot(tgt.x - c.x, tgt.z - c.z) / CARHIT.speed) * 0.6; this.cars.hit(c, tgt.x + (tgt.vx || 0) * T - c.x, tgt.z + (tgt.vz || 0) * T - c.z, e); return; } const was = [e.x, e.z]; this.moveEnt(e, cx / cd * I.speed, cz / cd * I.speed, dt, I.r); if (Math.hypot(e.x - was[0], e.z - was[1]) < I.speed * dt * 0.3) { e.carAt = t + 2; e.car = null; } return; }
    }
    const [ux, uz] = this.steer(e, tgt, this.field, dt);
    if (t >= e.abAt && dist > 9 && dist < I.range && e.los && Math.random() < 0.02) { e.st = 'throw'; e.throwAt = t + 1.1; e.abAt = t + I.cd; e.yaw = Math.atan2(-dx, -dz); this.room.emit({ e: 'windup', i: e.id }); return; }
    this.moveEnt(e, ux * I.speed, uz * I.speed, dt, I.r);
    if (ux || uz) e.yaw = Math.atan2(-ux, -uz);
    // the Brute shoves commons out of its way
    for (const c of this.ents) if (c.k === 'common' && Math.hypot(c.x - e.x, c.z - e.z) < 1.3) { c.st = 'stun'; c.stunUntil = t + 0.5; c.vx = (c.x - e.x) * 5; c.vz = (c.z - e.z) * 5; }
  }
  punch(a, tgt) {
    const I = INF.brute, dx = tgt.x - a.x, dz = tgt.z - a.z, d = Math.hypot(dx, dz) || 1;
    this.damagePlayer(tgt, this.harm('brute', tgt.down ? 'low' : 'dmg'), a, 'brute', false);
    if (tgt.pinBy) this.release(tgt, 'punch'); this.fling(tgt, dx, dz, 'brute');
    this.room.emit({ e: 'punch', i: a.id, v: tgt.id, x: r2(tgt.x), y: r2(tgt.y + 1), z: r2(tgt.z) });
  }
  /** Thrown off their feet, along (dx, dz): through the air, then flat on the ground for a moment (FLING). The server moves them; nothing they press counts until they are up. */
  fling(v, dx, dz, kind) {
    if (v.dead || !v.alive || v.pinBy || v.closet || v.team !== 0) return; const F = FLING[kind], l = Math.hypot(dx, dz) || 1, t = this.now; if (v.use) this.endUse(v, false); v.swing = null;
    v.fling = { kind, ux: dx / l, uz: dz / l, sp: F.far / F.air, vy: GRAV * F.air / 2, left: F.far, until: 0, lie: F.lie, t0: t }; this.room.emit({ e: 'flung', v: v.id, k: kind });
  }
  tickFling(v, dt, t) {
    const f = v.fling; if (v.dead || !v.alive || v.pinBy) { v.fling = null; return; }
    if (f.until) { if (t >= f.until) { v.fling = null; if (!v.bot) this.room.send(v, { t: 'tp', x: v.x, y: v.y, z: v.z }); } return; }
    for (let k = 0; k < 4 && f.left > 0; k++) {
      const s = Math.min(f.left, f.sp * dt / 4), nx = v.x + f.ux * s, nz = v.z + f.uz * s, b = this.around(nx, nz); f.left -= s;
      if (hitBox(b, nx, v.y + 0.5, nz, P.r, 1.0)) { f.left = 0; this.room.emit({ e: 'flesh', v: v.id, w: 1 }); if (f.kind === 'vanguard') this.damagePlayer(v, INF.vanguard.slam, null, 'vanguard', false); } else { v.x = nx; v.z = nz; }
    }
    f.vy -= GRAV * dt; v.y += f.vy * dt; const fy = floorAt(this.around(v.x, v.z), v.x, v.z, v.y + 0.6 - Math.min(0, f.vy * dt)); if (f.vy <= 0 && v.y <= fy) { v.y = fy; f.until = t + f.lie; }
  }
  rock(a, tgt) {
    const o = [a.x, a.y + 3.0, a.z], dx = tgt.x - o[0], dz = tgt.z - o[2], d = Math.hypot(dx, dz) || 1, T = Math.max(0.4, d / 24);
    this.projs.push({ id: this.nextEnt++, kind: 'rock', x: o[0], y: o[1], z: o[2], vx: dx / T, vz: dz / T, vy: (tgt.y + 1 - o[1] + 0.5 * 6 * T * T) / T, g: 6, owner: a.id, born: this.now });
    this.room.emit({ e: 'rock', i: a.id });
  }
  rockDir(a, dir) {
    const o = [a.x, a.y + 3.0, a.z], sp = 25;
    this.projs.push({ id: this.nextEnt++, kind: 'rock', x: o[0], y: o[1], z: o[2], vx: dir[0] * sp, vy: dir[1] * sp + 2, vz: dir[2] * sp, g: 6, owner: a.id, born: this.now });
    this.room.emit({ e: 'rock', i: a.id });
  }
  /** The Spider: runs you down on eight limbs, spits a web from a distance, and feeds on whoever is stuck in it. She climbs over the horde and never stands still for long. */
  tick_spider(e, dt, t) {
    const I = INF.spider, v = e.pinV;
    if (e.st === 'throw') { if (t >= e.throwAt) { const tg = this.room.players.get(e.tgt); e.st = 'chase'; if (tg && tg.alive && !tg.pinBy) this.web(e, tg); } return; }
    if (v) {                                                                                      // someone is stuck: go and feed
      if (v.dead || !v.alive) return this.release(v, 'dead'); if (t >= e.webUntil) return this.release(v, 'dry');
      const dx = v.x - e.x, dz = v.z - e.z, d = Math.hypot(dx, dz) || 1; e.yaw = Math.atan2(-dx, -dz);
      if (d < 1.35 && Math.abs(v.y - e.y) < 1.5) { e.st = 'pin'; this.damagePlayer(v, I.pinDps * dt, e, 'spider', false); return; }
      e.st = 'chase'; if (this.climb(e, v, dt)) return; const [ux, uz] = this.steer(e, v, null, dt); this.moveEnt(e, ux * I.speed, uz * I.speed, dt, I.r); if (ux || uz) e.yaw = Math.atan2(-ux, -uz); return;
    }
    if (e.st === 'pin') e.st = 'chase';
    if (!e.tgt || t >= (e.retarget || 0)) { e.retarget = t + 5; const p = this.pickTarget(e); e.tgt = p ? p.id : null; }
    const tgt = this.room.players.get(e.tgt); if (!tgt || !tgt.alive || tgt.dead || tgt.closet) { e.tgt = null; e.retarget = 0; return; }
    const dx = tgt.x - e.x, dz = tgt.z - e.z, dist = Math.hypot(dx, dz);
    if (dist < I.reach && Math.abs(tgt.y - e.y) < 1.6) {
      e.yaw = Math.atan2(-dx, -dz); e.st = 'attack'; if (t >= e.atkAt) { e.atkAt = t + I.hitEvery; this.damagePlayer(tgt, I.dmg, e, 'spider'); this.room.emit({ e: 'claw', i: e.id, v: tgt.id }); if (++e.bites % 4 === 0) { e.awayUntil = t + 1.6; e.awayA = e.yaw + (Math.random() < 0.5 ? 1 : -1) * (0.5 + Math.random() * 0.6); } }
      if (t >= (e.awayUntil || 0)) return;
    }
    e.st = 'chase';
    if (t < (e.awayUntil || 0)) { this.moveEnt(e, Math.sin(e.awayA) * I.speed, Math.cos(e.awayA) * I.speed, dt, I.r); e.yaw = e.awayA + Math.PI; return; }     // four bites, then she darts back out of reach
    if (t >= e.abAt && dist > 4 && dist < I.range && e.los && !tgt.pinBy && !tgt.down && Math.random() < 0.15) { e.st = 'throw'; e.throwAt = t + 0.55; e.abAt = t + I.cd; e.yaw = Math.atan2(-dx, -dz); this.room.emit({ e: 'windup', i: e.id }); return; }
    if (this.climb(e, tgt, dt)) return;
    const [ux, uz] = this.steer(e, tgt, this.field, dt); this.moveEnt(e, ux * I.speed, uz * I.speed, dt, I.r); if (ux || uz) e.yaw = Math.atan2(-ux, -uz);
  }
  web(a, tgt) {
    const I = INF.spider, o = [a.x - Math.sin(a.yaw) * 0.9, a.y + 0.9, a.z - Math.cos(a.yaw) * 0.9], dx = tgt.x - o[0], dz = tgt.z - o[2], d = Math.hypot(dx, dz) || 1, T = Math.max(0.12, d / I.web);
    this.projs.push({ id: this.nextEnt++, kind: 'web', x: o[0], y: o[1], z: o[2], vx: dx / T, vz: dz / T, vy: (tgt.y + 1.0 - o[1] + 0.5 * 5 * T * T) / T, g: 5, owner: a.id, born: this.now }); this.room.emit({ e: 'web', i: a.id });
  }
  tick_weeper(e, dt, t) {
    const I = INF.weeper;
    if (e.st === 'sit') {
      for (const p of this.survivorsUp()) {
        const d = Math.hypot(p.x - e.x, p.z - e.z);
        if (d < 9 && Math.abs(p.y - e.y) < 3) { e.rage += (1 - d / 9) * 0.5 * dt * (p.flash ? 1.6 : 1); if (d < 1.6) e.rage = 1; e.near = p.id; }
      }
      e.rage = Math.max(0, e.rage - 0.04 * dt);
      if (e.rage >= 1) this.enrage(e, this.room.players.get(e.near));
      return;
    }
    if (e.st === 'flee') { if (t > e.fleeUntil) { this.ents.splice(this.ents.indexOf(e), 1); return; } const [ux, uz] = [Math.cos(e.seed * 9), Math.sin(e.seed * 9)]; this.moveEnt(e, ux * I.speed, uz * I.speed, dt, I.r); return; }
    // enraged: run down the survivor who startled her
    const tgt = this.room.players.get(e.tgt);
    if (!tgt || tgt.dead || !tgt.alive) { e.st = 'flee'; e.fleeUntil = t + 6; return; }
    const dx = tgt.x - e.x, dz = tgt.z - e.z, dist = Math.hypot(dx, dz);
    if (dist < I.reach && Math.abs(tgt.y - e.y) < 1.6) {
      e.yaw = Math.atan2(-dx, -dz);
      if (t >= e.atkAt) {
        e.atkAt = t + I.hitEvery;
        if (!tgt.down) { if (this.column === 3) this.die(tgt, e, 'weeper'); else this.goDown(tgt, e, 'weeper'); this.room.emit({ e: 'claw', i: e.id, v: tgt.id }); }
        else { this.damagePlayer(tgt, this.harm('weeper', 'low'), e, 'weeper'); this.room.emit({ e: 'claw', i: e.id, v: tgt.id }); e.swipes = (e.swipes || 0) + 1; if (e.swipes > 4) { e.st = 'flee'; e.fleeUntil = t + 7; } }
      }
      return;
    }
    if (t >= (e.pathAt || 0)) { e.pathAt = t + 0.5; const a = this.node(e.x, e.y, e.z), b = this.node(tgt.x, tgt.y, tgt.z); e.path = a && b ? findPath(this.map.nav, a.i, b.i, this.walls) : null; e.pi = 1; }
    if (this.climb(e, tgt, dt)) return;
    let ux = dx / (dist || 1), uz = dz / (dist || 1);
    if (e.path && e.path.length > 2 && !(dist < 8 && this.los(e, 1, tgt, 1))) {
      while (e.pi < e.path.length - 1 && Math.hypot(this.map.nav.nodes[e.path[e.pi]].x - e.x, this.map.nav.nodes[e.path[e.pi]].z - e.z) < 0.8) e.pi++;
      const n = this.map.nav.nodes[e.path[e.pi]], d = Math.hypot(n.x - e.x, n.z - e.z) || 1; ux = (n.x - e.x) / d; uz = (n.z - e.z) / d;
    }
    this.moveEnt(e, ux * I.speed, uz * I.speed, dt, I.r); e.yaw = Math.atan2(-ux, -uz);
  }
  enrage(e, who) {
    if (e.st !== 'sit' && e.st !== 'wander') return;
    e.st = 'rage'; e.tgt = (who || this.pickTarget(e) || {}).id;
    this.room.emit({ e: 'rage', i: e.id });
  }

  // ---------------------------------------------------------------- pins (Lurker pounce, Tether tongue; AI or players)
  pin(victim, actor, mode) {
    if (victim.pinBy || victim.dead || victim.fling) return false;
    victim.pinBy = actor; victim.use = null; actor.pinV = victim; actor.pinMode = mode; actor.pinAt = this.now; actor.laid = null; victim.layYaw = null; if (mode === 'pounce') { const y = actor.yaw; actor.x = victim.x; actor.z = victim.z; actor.y = victim.y; actor.yaw = y; this.layOut(actor, victim, 'lurker'); }
    if (actor.ent) actor.st = 'pin';
    this.cancelUsesOn(victim);
    this.director.onPinned(victim);
    this.room.emit({ e: 'pin', v: victim.id, a: actor.id, k: mode });
    return true;
  }
  release(victim, why) {
    const a = victim.pinBy; if (!a) return;
    victim.pinBy = null; victim.layYaw = null; a.pinV = null; a.charge = null; a.laid = null; const cd = (INF[a.ent ? a.k : a.cls] || {}).cd || 1; if (a.k === 'crawler') a.wokeAt = this.now;
    if (a.ent) { a.st = 'stun'; a.stunUntil = this.now + (why === 'shove' ? 1.6 : 0.6); a.vx = 0; a.vz = 0; a.abAt = this.now + cd; }
    else { a.abAt = this.now + cd; if (why === 'shove') a.stunUntil = this.now + 1.2; this.room.send(a, { t: 'tp', x: a.x, y: a.y, z: a.z }); }
    this.room.emit({ e: 'unpin', v: victim.id, a: a.id, why });
  }
  /**
   * Somebody is about to be held down on their back (LAID in shared/outbreak.js: how much room that takes, ahead of whoever is on top and behind). Against a wall the two of them would be half inside it:
   * this finds the nearest way for them to lie that is clear, by backing off and turning, and pinTick moves them there in a fifth of a second. Returns whether there was one.
   */
  layOut(a, v, kind) {
    const L = LAID[kind], yaw0 = a.ent || Math.hypot(v.x - a.x, v.z - a.z) < 0.2 ? a.yaw : Math.atan2(-(v.x - a.x), -(v.z - a.z)), x0 = a.x, z0 = a.z, y = a.y; let best = null;
    const open = (x, z, r, h, up) => !hitBox(this.around(x, z), x, y + up, z, r, h) && Math.abs(floorAt(this.around(x, z), x, z, y + 0.6) - y) < 0.3;
    for (let d = 0; d < 16; d++) {
      const way = d * Math.PI / 8; if (d && !open(x0 - Math.sin(way) * 0.3, z0 - Math.cos(way) * 0.3, 0.34, 1.1, 0.5)) continue;
      for (let back = 0; back <= (d ? 1.8 : 0.9); back += d ? 0.3 : 1) {
        const x = x0 - Math.sin(way) * back, z = z0 - Math.cos(way) * back; if (back && !open(x, z, 0.34, 1.1, 0.5)) break; if (!open(x, z, L.r, 1.2, 0.5) && back) continue;
        for (let k = 0; k < 16; k++) {
          const off = (k & 1 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8, cost = back + Math.abs(off) * 0.55; if (best && cost >= best.cost) continue; const yaw = yaw0 + off, fx = -Math.sin(yaw), fz = -Math.cos(yaw); let ok = true;
          for (let s = L.from; ok; s += 0.2) { const q = Math.min(s, L.to); ok = open(x + fx * q, z + fz * q, 0.30, 0.45, 0.18); if (s >= L.to) break; }
          if (ok) best = { cost, x, z, yaw };
        }
      }
    }
    let tight = null; if (!best && L.hips) for (let k = 0; k < 16 && !tight; k++) { const yaw = yaw0 + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8; if (!hitBox(this.around(x0, z0), x0 - Math.sin(yaw) * L.hips, y + 0.3, z0 - Math.cos(yaw) * L.hips, 0.22, 0.45)) tight = { x: x0, z: z0, yaw }; }      // no room to lie flat: at least in front of him, not inside him
    const to = best || tight || { x: x0, z: z0, yaw: yaw0 }, ahead = best || tight ? L.hips : 0; a.laid = { t0: this.now, x0, z0, vx: v.x, vz: v.z, x: to.x, z: to.z, hx: to.x - Math.sin(to.yaw) * ahead, hz: to.z - Math.cos(to.yaw) * ahead, yaw: to.yaw }; a.yaw = to.yaw; v.layYaw = to.yaw; return !!best;
  }
  /** Called per tick for whoever is pinning someone (entity or player). */
  pinTick(a, dt, t) {
    const v = a.pinV; if (!v) { if (a.ent) a.st = 'chase'; return; }
    if (v.dead || !v.alive) { this.release(v, 'dead'); return; }
    const kind = a.ent ? a.k : a.cls, I = INF[kind];
    if (a.laid) { const q = a.laid, k = Math.min(1, (t - q.t0) / 0.2), e = k * k * (3 - 2 * k); a.x = q.x0 + (q.x - q.x0) * e; a.z = q.z0 + (q.z - q.z0) * e; v.x = q.vx + (q.hx - q.vx) * e; v.z = q.vz + (q.hz - q.vz) * e; a.yaw = q.yaw; }
    if (a.pinMode === 'pounce') {
      a.y = v.y + 0.15; if (!a.ent) a.lockPos = true;
      if (t - a.pinAt > 1) this.damagePlayer(v, this.harm('lurker', 'pinDps') * dt, a, kind, false);                 // a second to get its claws out
    } else if (a.pinMode === 'carry' || a.pinMode === 'pummel') {   // slammed: pounded into the ground until the Rammer is dead
      a.pinMode = 'pummel'; if (t >= (a.poundAt || 0)) { a.poundAt = t + I.every; this.damagePlayer(v, this.harm('rammer', 'pound'), a, kind, false); this.room.emit({ e: 'pound', i: a.id, v: v.id }); }
    } else if (a.pinMode === 'grab') {       // held by the ankle, on the spot
      this.damagePlayer(v, I.pinDps * dt, a, kind, false);
    } else {   // tongue: drag the victim towards the Tether, then choke
      const dx = a.x - v.x, dz = a.z - v.z, d = Math.hypot(dx, dz); if (a.ent && d > 0.1) a.yaw = Math.atan2(dx, dz);
      if (!this.los(a, 1.6, v, 1.0)) { if (t - a.tongueLos > 0.6) return this.release(v, 'blocked'); } else a.tongueLos = t;
      if (d > 0.9 && !v.down) {
        const sp = I.pull, ux = dx / d, uz = dz / d, nx = v.x + ux * sp * dt, nz = v.z + uz * sp * dt, b = this.map.boxes;
        if (!hitBox(b, nx, v.y + 0.56, v.z, P.r, 1.1)) v.x = nx;
        if (!hitBox(b, v.x, v.y + 0.56, nz, P.r, 1.1)) v.z = nz;
        const fy = floorAt(b, v.x, v.z, v.y + 0.6); if (fy > -50) v.y = fy;
        this.damagePlayer(v, this.harm('tether', 'drag') * dt, a, kind, false);
      } else this.damagePlayer(v, this.harm('tether', 'pinDps') * dt, a, kind, false);
      if (d > I.range + 4) this.release(v, 'snapped');
    }
  }

  // ---------------------------------------------------------------- survivor actions
  /** Shove (melee key): knocks back commons, frees a pinned teammate, staggers specials. */
  shove(p) {
    const t = this.now;
    if (t - p.lastShove < SURV.shoveCd || p.down || p.pinBy || p.fling || p.dead) return;
    p.lastShove = t; const gun = obWeapon(p.wpn, p.kits && p.kits[p.wpn]) || {};
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), R = SURV.shoveRange; let hit = false;
    const inCone = (x, z, y) => { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); return d < R && Math.abs(y - p.y) < 1.5 && (d < 0.4 || (dx * fx + dz * fz) / d > 0.35); };
    for (const q of this.survivors()) if (q !== p && q.pinBy && !(INF[q.pinBy.ent ? q.pinBy.k : q.pinBy.cls] || {}).noShove && (inCone(q.x, q.z, q.y) || inCone(q.pinBy.x, q.pinBy.z, q.pinBy.y))) { this.release(q, 'shove'); hit = true; }
    for (const e of this.ents) {
      if (!inCone(e.x, e.z, e.y)) continue;
      if (e.k === 'brute' || e.k === 'spider' || e.k === 'vanguard' || e.k === 'weeper' && e.st !== 'sit') continue;
      if (e.k === 'weeper') { this.enrage(e, p); continue; }
      if (['pin', 'charge', 'brace'].includes(e.st)) continue;
      if (e.st === 'lie') e.wokeAt = t;
      e.st = 'stun'; e.stunUntil = t + SURV.shoveStun * (gun.stun || 1) * (e.k === 'common' ? 1 : 0.7);
      e.vx = fx * 4.5; e.vz = fz * 4.5; hit = true; this.strike(e, [fx, 0, fz], 2.4);
      if (e.k === 'common') this.damageEnt(e, gun.shove || 6, p, 'shove');
    }
    for (const q of this.infectedPlayers()) if (q.alive && !q.ghost && q.cls !== 'brute' && q.cls !== 'vanguard' && !q.charge && !(q.pinV && q.cls === 'rammer') && inCone(q.x, q.z, q.y)) { q.stunUntil = t + 1; this.room.send(q, { t: 'kb', vx: r2(fx * 6), vy: 2, vz: r2(fz * 6) }); hit = true; }
    this.room.emit({ e: 'shove', id: p.id, hit: hit ? 1 : 0 });
  }

  // ---------------------------------------------------------------- melee weapons (shared/weapons.js MELEE)
  /** A click: the blow itself lands a moment later. */
  onSwing(p, id) {
    const W = Object.hasOwn(MELEE, id) ? MELEE[id] : null, t = this.now; if (!W || !p.owned.has(id) || p.team !== 0 || !p.alive || p.down || p.pinBy || p.fling || p.use || this.state !== 'play' || t - (p.swungAt || 0) < 0.82 / W.rate * (p.limb & LIMB.arm ? LIMB.swing : 1)) return;
    p.swungAt = t; p.wpn = id; p.swing = { W, at: t + W.hit * (p.limb & LIMB.arm ? LIMB.swing : 1) }; this.room.emit({ e: 'swing', id: p.id, w: id });
  }
  blow(p) {
    const { W } = p.swing, t = this.now; p.swing = null; if (!p.alive || p.down || p.pinBy || p.fling) return;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), eye = p.y + 1.45, L = [], cos = Math.cos(W.arc);
    const near = (v, r) => { const dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz); if (d - r > W.reach || Math.abs(v.y - p.y) > 1.7 || d > 0.55 && (dx * fx + dz * fz) / d < cos) return; if (d > 0.6 && !this.los(p, 1.4, v, 0.9) && !this.los(p, 1.4, v, 0.4)) return; L.push([d - r, v]); };
    for (const e of this.ents) if (!e.dead && e.delay <= t) near(e, INF[e.k].r); for (const q of this.infectedPlayers()) if (q.alive && !q.ghost) near(q, 0.4);
    L.sort((a, b) => a[0] - b[0]); const at = [];
    for (const [, v] of L.slice(0, W.hits)) {
      const k = v.ent ? v.k : v.cls, dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz) || 1, sh = k === 'vanguard' ? this.hitShield([p.x, eye, p.z], [dx / d, 0, dz / d], d + 1) : null, bone = !!sh && sh.v === v, dmg = W.dmg * (p.limb & LIMB.arm ? LIMB.blow : 1) * (bone ? W.breaks || INF.vanguard.shield.take : 1);
      at.push([r2(v.x - dx / d * 0.25), r2(v.y + Math.min(1.3, (INF[k].h || 1.7) * 0.7)), r2(v.z - dz / d * 0.25), bone ? 2 : 1]);
      const heavy = k === 'brute' || k === 'spider' || k === 'weeper' || k === 'vanguard' && !(W.breaks && bone) || (v.ent ? ['pin', 'charge', 'brace'].includes(v.st) : !!v.charge || !!v.pinV);
      if (v.ent) { if (W.stun && !heavy) { v.st = 'stun'; v.stunUntil = t + SURV.shoveStun * W.stun * (k === 'common' ? 1 : 0.7); } if (!heavy) { v.vx = dx / d * W.knock; v.vz = dz / d * W.knock; } this.strike(v, [dx, 0, dz], heavy ? 1 : W.knock * 0.9, [v.x, v.y + (INF[k] || INF.common).h * (W.head ? 0.85 : 0.65), v.z]); this.damageEnt(v, dmg, p, W.id, !!W.head && k === 'common'); }
      else { if (W.stun && !heavy) { v.stunUntil = t + W.stun; this.room.send(v, { t: 'kb', vx: r2(dx / d * W.knock), vy: 2, vz: r2(dz / d * W.knock) }); } this.damagePlayer(v, dmg, p, W.id, false); }
    }
    let wall = 0; if (!at.length) { const d = dirFromAngles(p.yaw, p.pitch || 0), h = raycast(this.map.boxes, [p.x, eye, p.z], d, W.reach - 0.2); if (h) { wall = 1; this.cars.struck([p.x, eye, p.z], d, h.t, p); at.push([r2(p.x + d[0] * h.t), r2(eye + d[1] * h.t), r2(p.z + d[2] * h.t), 0]); } }
    this.room.emit({ e: 'smack', id: p.id, w: W.id, p: at, wall }); this.noise(p, W.noise);
  }

  /** Use key: revive, pick up, open a closet, start a crescendo / the finale. h = held (1) or released (0). */
  onUse(p, h) {
    if (p.team === 1) { if (h && p.ghost) { this.hopGhost(p); return; } if (h && p.body && p.alive && this.now >= p.respawnAt) this.leaveBody(p); return; }
    if (!h) { if (p.use && (p.use.kind === 'revive' || p.use.kind === 'unbar')) this.endUse(p, false); if (p.doorHold) { const d = p.doorHold.d; p.doorHold = null; if (d.locked) this.room.emit({ e: 'doorno', why: 'LOCKED' }, p.id); else if (this.shut(d)) this.openDoor(d, p); else this.closeDoor(d, p); } return; }
    if (!p.alive || p.down || p.pinBy || p.fling || p.team !== 0) return;
    const t = this.now;
    // revive the nearest downed teammate
    let best = null, bd = SURV.useRange;
    for (const q of this.survivors()) if (q !== p && q.down && !q.pinBy && !q.dead) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd && Math.abs(q.y - p.y) < 1.5) { bd = d; best = q; } }
    if (best && !this.survivors().some(o => o.use && o.use.tgt === best)) { p.use = { kind: 'revive', tgt: best, start: t, dur: this.hands(p, SURV.reviveTime) }; this.room.emit({ e: 'usestart', id: p.id, k: 'revive', v: best.id }); return; }
    // closet doors
    for (const c of this.base.closets) {
      if (!this.closed.has(c.door)) continue;
      if (Math.hypot(c.out.x - p.x, c.out.z - p.z) < 2.6 && Math.abs((c.y || 0) - p.y) < 1.8) { if (!p.use && !this.survivors().some(o => o.use && o.use.room === c)) this.unbar(p, c); return; }
    }
    // crescendo panel
    const by = (q) => Math.hypot(q.x - p.x, q.z - p.z) < 2.4 && Math.abs(q.y - 1.3 - p.y) < 2.5, next = this.alarms.find(a => a.c.way < 0 && !a.opened);
    for (const a of this.alarms) {
      if (a.opened || a.c.way < 0 && a !== next) continue; const i = [a.c, ...(a.c.sw || [])].findIndex((q, k) => !a.on.includes(k) && by(q)); if (i < 0 || a.started && !(a.c.sw || []).length) continue;
      if (a.c.way < 0 && !a.started && !this.gathered(p)) return; this.startCrescendo(p, a, i); return;
    }
    const sn = this.alarms.find(a => a.siren && by(a.c.off)); if (sn) { this.sirenOff(p, sn); return; }
    if (this.fin && !this.fin.started) for (const [i, fi] of (this.base.finales || [this.base.finale]).entries()) if (Math.hypot(fi.radio.x - p.x, fi.radio.z - p.z) < 2.4) { this.finN = i; this.startFinale(p); return; }
    // pickups: the nearest one in reach (prefer what the player is looking at)
    const room = this.room, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    let pk = null, ps = Infinity;
    for (const s of room.pickups) {
      if (!s.active || s.kind.startsWith('part') && p.found && p.found.has(s.kind.slice(4))) continue;
      const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz);
      if (d > 1.9 || Math.abs(s.y - p.y) > 1.6) continue;
      const sc = d - (d > 0.1 ? (dx * fx + dz * fz) / d : 1) * 0.8;
      if (sc < ps) { ps = sc; pk = s; }
    }
    if (pk && ps < 0.6) { this.takePickup(p, pk); return; }
    const bench = this.benchAt(p, 2.1); if (bench >= 0) { this.room.send(p, { t: 'bench', i: bench }); return; }
    // safe-room door: tap opens or closes, holding locks or unlocks
    const door = this.doorNear(p);
    if (door) { const inside = this.insideOf(door, p); if (!door.locked && !inside) { if (this.shut(door)) this.openDoor(door, p); else this.closeDoor(door, p); return; } p.doorHold = { d: door, at: t, dur: inside ? 0.6 : 3 }; return; }
    const tb = this.use.tableNear(p); if (tb) { this.use.turn(tb, p); return; }
    if (pk) this.takePickup(p, pk);
  }
  /** The bar through the handles of a rescue room: step up to it, draw it out, drop it, and the doors swing in. */
  unbar(p, c) {
    const b = this.base.dyn.find(d => d.id === c.door).box, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, l = Math.hypot(c.out.x - cx, c.out.z - cz) || 1, n = [(c.out.x - cx) / l, (c.out.z - cz) / l];                    // n: from the door to whoever stands in front of it
    p.use = { kind: 'unbar', room: c, tgt: p, start: this.now, dur: this.hands(p, UNBAR), from: [p.x, p.z], to: [cx + n[0] * 0.66 + n[1] * 0.24, cz + n[1] * 0.66 - n[0] * 0.24], yaw: Math.atan2(n[0], n[1]) };
    this.room.emit({ e: 'usestart', id: p.id, k: 'unbar', v: p.id });
  }
  takePickup(p, s) {
    const k = s.kind, room = this.room;
    if (k.startsWith('part')) { if (!this.givePart(p, k)) return false; if (s.spot === 'air') { s.active = false; room.emit({ e: 'pu', id: s.id, by: p.id }); } return true; }      // it stays there for the others
    if (WEAPONS[k] || MELEE[k]) {
      if (MELEE[k] && p.owned.has(k)) return false;
      if (p.owned.has(k)) { room.emit({ e: 'pick', kind: 'ammo' }, p.id); return true; }
      const drop = [...p.owned].find(w => slotOf(w) === slotOf(k));
      if (drop) p.owned.delete(drop);
      p.owned.add(k); if (!MELEE[k]) p.wpn = k;
      room.emit({ e: 'pick', kind: 'weapon', w: k, drop: drop || null }, p.id);
      return true;
    }
    if (k === 'ammo') { room.emit({ e: 'pick', kind: 'ammo' }, p.id); return true; }
    const slot = ITEMS[k] && ITEMS[k].slot;
    if (slot === 'kit') { if (p.kit) return false; p.kit = true; }
    else if (slot === 'pills') { if (p.pills) return false; p.pills = true; }
    else if (slot === 'throw') { if (p.thr === k) return false; if (p.thr) { s.kind = p.thr; p.thr = k; room.emit({ e: 'pick', kind: 'item', k }, p.id); room.emit({ e: 'pkk', id: s.id, k: s.kind }); return true; } p.thr = k; }
    else return false;
    s.left = (s.left || 1) - 1; s.active = s.left > 0; if (!s.active) room.emit({ e: 'pu', id: s.id, by: p.id });
    room.emit({ e: 'pick', kind: 'item', k }, p.id);
    return true;
  }
  // ---------------------------------------------------------------- gun parts: found on the way, kept until you die
  /** A part goes on every gun that has nothing in that slot yet, or was planned to have it. */
  givePart(p, kind) {
    const q = partOf(kind); if (!q || !p.found || p.found.has(q.id)) return false; p.found.add(q.id);
    for (const g of WEAPON_IDS) if (slotOk(g, q.key) && (!+(p.kits[g] || EMPTY)[q.slot] || +((p.plan || {})[g] || EMPTY)[q.slot] === q.n)) p.kits[g] = withPart(g, p.kits[g], q.slot, q.n);
    this.tellParts(p, { got: kind }); return true;
  }
  /** Which gunsmith's bench somebody stands at: its number, or -1. */
  benchAt(p, r = 3.2) { return p.alive && !p.down && !p.pinBy ? (this.base.benches || []).findIndex(b => Math.hypot(b.x + b.fx * 0.5 - p.x, b.z + b.fz * 0.5 - p.z) < r && Math.abs(b.y - p.y) < 1) : -1; }
  /** Any one melee weapon from the board above the bench. */
  takeFromBench(p, w) { if (MELEE[w] && Object.hasOwn(MELEE, w) && this.benchAt(p) >= 0) this.takePickup(p, { kind: w, spot: 'bench' }); }
  /** After a change at a bench: planned parts that have been found go on. f: [gun, slot, part] fitted or taken off by hand; a part may also be one that lies on this bench. */
  refit(p, f) {
    const at = this.benchAt(p); if (!p.found || at < 0) return; const stock = (this.layout.items.stock || [])[at] || [];
    for (const q of f) if (Array.isArray(q) && stock.includes(`part${q[1]}${q[2]}`)) p.found.add(`${q[1]}${q[2]}`);
    for (const [g, code] of Object.entries(p.plan || {})) [...code].forEach((n, s) => { if (+n && p.found.has(s + n)) p.kits[g] = withPart(g, p.kits[g], s, +n); });
    for (const q of f) { if (!Array.isArray(q)) continue; const [g, s, n] = q; if (WEAPON_IDS.includes(g) && Number.isInteger(s) && s >= 0 && s < 6 && (n === 0 || p.found.has(`${s}${n}`))) p.kits[g] = withPart(g, p.kits[g], s, n); }
    this.tellParts(p);
  }
  loseParts(p) { if (!p.found || !p.found.size) return; const lost = p.found.size; p.found = new Set(); p.kits = {}; this.tellParts(p, { lost }); }
  tellParts(p, more) { if (!p.bot) this.room.send(p, { t: 'parts', f: [...(p.found || [])], k: p.kits || {}, ...more }); }
  onHeal(p, h) {
    if (!h) { if (p.use && p.use.kind === 'heal') this.endUse(p, false); return; }
    if (!p.kit || p.down || p.pinBy || p.fling || !p.alive || p.use) return;
    if (p.hp >= 99 && p.downs === 0 && !p.limb) return;
    p.use = { kind: 'heal', tgt: p, start: this.now, dur: this.hands(p, SURV.healTime) };
    this.room.emit({ e: 'usestart', id: p.id, k: 'heal', v: p.id });
  }
  onPills(p) {
    if (!p.pills || p.down || p.pinBy || p.fling || !p.alive) return;
    if (p.hp + p.tmp >= 99) return;
    p.pills = false; p.tmp = Math.min(100 - p.hp, p.tmp + SURV.pillsTemp);
    this.room.emit({ e: 'pills', id: p.id });
  }
  onThrowItem(p, o, d) {
    if (!p.thr || p.throwing || p.down || p.pinBy || p.fling || !p.alive) return;
    p.throwing = { k: p.thr, at: this.now + this.hands(p, THROW.release), d, h: o[1] - p.y };
    this.room.emit({ e: 'throwup', id: p.id, k: p.thr });
  }
  /** The arm has come over: it leaves the hand now, the way the thrower is looking now. Whoever went down or was grabbed first still has it. */
  tickThrow(p) {
    const w = p.throwing; if (!w) return;
    if (p.thr !== w.k || p.down || p.pinBy || p.fling || !p.alive || p.dead) { p.throwing = null; return; }
    if (this.now < w.at) return;
    p.throwing = null; p.thr = null; const sp = 15, d = p.bot ? w.d : dirFromAngles(p.yaw, p.pitch), y = p.y + (p.bot ? w.h : this.room.eyeY(p) - p.y);
    this.projs.push({ id: this.nextEnt++, kind: w.k, x: p.x, y, z: p.z, vx: d[0] * sp, vy: d[1] * sp + 3, vz: d[2] * sp, g: 14, owner: p.id, born: this.now });
    this.room.emit({ e: 'throwi', id: p.id, k: w.k });
  }
  endUse(p, done) {
    const u = p.use; if (!u) return; p.use = null;
    if (!done) { this.room.emit({ e: 'usecancel', id: p.id }); return; }
    if (u.kind === 'unbar') {
      const c = u.room; if (!this.closed.has(c.door)) return; this.setDyn(c.door, false); const inside = this.survivors().find(q => q.closet === c);
      if (inside) { inside.closet = null; this.room.emit({ e: 'rescued', id: inside.id, by: p.id }); } this.room.emit({ e: 'door', id: c.door, open: 1 }); return;
    }
    if (u.kind === 'revive') {
      const q = u.tgt; if (!q.down || q.dead) return;
      q.down = false; q.hp = 1; q.tmp = SURV.reviveHp - 1; q.downHp = 0;
      this.room.emit({ e: 'revived', id: q.id, by: p.id, bw: q.downs >= this.maxDowns ? 1 : 0 });
    } else if (u.kind === 'heal') {
      if (!p.kit) return;
      p.kit = false; p.hp = Math.min(100, Math.round(p.hp + (100 - p.hp) * SURV.healFrac)); p.tmp = Math.min(p.tmp, 100 - p.hp); p.downs = 0; p.limb = 0;
      this.room.emit({ e: 'healed', id: p.id });
    }
  }
  tickUses(t) {
    for (const p of this.survivors()) {
      const u = p.use; if (!u) { p.lock = false; continue; }
      p.lock = true;
      if (!p.alive || p.down || p.pinBy || p.fling || p.dead) { this.endUse(p, false); continue; }
      if (u.kind === 'revive' && (Math.hypot(u.tgt.x - p.x, u.tgt.z - p.z) > SURV.useRange + 0.4 || !u.tgt.down || u.tgt.pinBy)) { this.endUse(p, false); continue; }
      if (u.kind === 'unbar') { if (!this.closed.has(u.room.door)) { this.endUse(p, false); continue; } const k = Math.min(1, (t - u.start) / 0.28), q = k * k * (3 - 2 * k); p.x = u.from[0] + (u.to[0] - u.from[0]) * q; p.z = u.from[1] + (u.to[1] - u.from[1]) * q; if (p.bot) p.yaw = u.yaw; }
      if (t - u.start >= u.dur) this.endUse(p, true);
    }
  }

  /** i: which of the alarm's switches was thrown (0 = the panel). The clock to the gate starts when all of them are on. */
  /** The first alarm on the common way waits for the other groups, but not for ever. */
  gathered(p) {
    const out = this.away(); if (!out.length) return true; this.meetAt ||= this.now; const left = Math.ceil(this.meetAt + 75 - this.now); if (left <= 0) return true;
    this.room.emit({ e: 'doorno', why: `WAIT FOR ${out.map(q => q.name.toUpperCase()).join(', ')} · ${left}s` }, p.id); return false;
  }
  startCrescendo(p, a, i = 0) {
    const cr = a.c, c = a, all = 1 + (cr.sw || []).length, first = !c.started; c.started = true; c.on.push(i); const ready = c.on.length >= all; c.openAt = ready ? this.now + cr.open : Infinity;
    if (first || ready) this.director.startPanic(ready ? Math.max(cr.panic, cr.open + 12) : 90, first ? 0.2 : 0.35, cr.mob || 1, cr.way);
    if (first) { this.tell(cr.way, { e: 'alarm', by: p.id, secs: cr.open }); this.tell(cr.way, { e: 'banner', msg: cr.note || 'ALARM! HOLD OUT UNTIL THE GATE OPENS' }); if (cr.off) a.siren = true; }
    else { this.tell(cr.way, { e: 'switch', by: p.id }); this.tell(cr.way, { e: 'banner', msg: ready ? 'THAT WAS THE LAST ONE! HOLD OUT' : 'ONE MORE TO GO' }); }
  }
  /** Somebody reached the switch: the noise stops, and with it the horde it was calling. */
  sirenOff(p, a) { a.siren = false; const w = a.c.way, D = this.director, P = D.panics.find(q => q.way === w), h = D.hordes.find(q => q.way === w); if (P) P.until = Math.min(P.until, this.now + 3); if (h) h.until = this.now; this.tell(w, { e: 'switch', by: p.id }); this.tell(w, { e: 'banner', msg: 'SILENCE. KEEP MOVING' }); }
  startFinale(p) {
    this.fin.started = true; this.director.startFinale();
    this.room.emit({ e: 'radio', by: p.id, n: this.finN });
  }
  onRescueArrived() { this.fin.rescue = true; this.fin.leaveAt = this.now + 50; this.room.emit({ e: 'rescue' }); }
  rescueLeaves() {
    if (this.state !== 'play') return;
    const zone = this.goal, inside = this.survivors().filter(p => p.alive && !p.dead && inZone(zone, p.x, p.z));
    if (inside.length) this.chapterDone(inside); else this.wipe();
  }

  // ---------------------------------------------------------------- infected players (Versus)
  /** Ghost players pick their class when they come back; materialise out of sight. */
  makeGhost(p) {
    const taken = new Set([...this.infectedPlayers().filter(q => q !== p && (q.alive || q.ghost)).map(q => q.cls), ...this.ents.filter(e => e.k !== 'common').map(e => e.k)]);
    const free = SPECIALS.filter(c => !taken.has(c));
    p.cls = free.length ? free[(Math.random() * free.length) | 0] : SPECIALS[(Math.random() * SPECIALS.length) | 0];
    p.ghost = true; p.alive = false; p.hp = 0;
    // start the ghost near the team, out of sight; from there it flies where it likes and picks its own spot
    const n = this.director.spawnAnywhere('any', { min: 18, max: 45 }) || this.farNode(); if (n) { p.x = n.x; p.y = n.y; p.z = n.z; } p.hop = 0; p.spotAt = 0;
    this.room.send(p, { t: 'ghost', cls: p.cls, x: p.x, y: p.y, z: p.z });
  }
  /** While a Versus player waits for their next special they steer one of the horde: the common closest to the action, or a new one out of sight. */
  possess(p) {
    const near = (e) => { let d = Infinity; for (const s of this.survivorsUp()) d = Math.min(d, Math.hypot(s.x - e.x, s.z - e.z)); return d; };
    let e = this.ents.filter(q => q.k === 'common' && !q.v && !q.trav && !q.dead && q.delay <= this.now && q.st !== 'stun').map(q => [near(q), q]).filter(q => q[0] > 5 && q[0] < 60).sort((a, b) => a[0] - b[0]).map(q => q[1])[0];
    if (!e) { const n = this.director.spawnAnywhere('any', { min: 14, max: 40 }); if (!n) return false; e = this.spawnInfected('common', n); }
    this.ents.splice(this.ents.indexOf(e), 1);
    Object.assign(p, { cls: 'common', body: true, ghost: false, alive: true, hp: e.hp, x: e.x, y: e.y, z: e.z, yaw: e.yaw, stunUntil: 0, clawAt: 0, pounceUntil: 0, charge: null });
    this.room.send(p, { t: 'materialized', cls: 'common', hp: p.hp, x: p.x, y: p.y, z: p.z, a: r2(p.yaw), body: 1 });
    return true;
  }
  /** Special ready: hand the common back to the horde and pick up a ghost. */
  leaveBody(p) {
    const n = this.node(p.x, p.y, p.z);
    if (n) { const e = this.spawnInfected('common', n); Object.assign(e, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, hp: p.hp }); }
    p.body = false; this.makeGhost(p);
  }
  /** Before the team has set off there is no field to go by: somewhere a little way up the route. */
  farNode() { const m = this.map, c = m.nav.nodes.filter(n => !n.dyn && !n.perch && m.flow[n.i] > 22 && m.flow[n.i] < 46); return c[(Math.random() * c.length) | 0] || null; }
  /** Ghosts skip from one survivor to the next: behind them, a few metres up, looking their way. */
  hopGhost(p) {
    if (!p.ghost) return; const up = this.survivors().filter(q => q.alive && !q.dead); if (!up.length) return; const v = up[(p.hop = (p.hop || 0) + 1) % up.length], dx = Math.sin(v.yaw || 0), dz = Math.cos(v.yaw || 0), hx = this.map.hx - 1, hz = this.map.hz - 1;
    p.x = Math.max(-hx, Math.min(hx, v.x + dx * 6)); p.z = Math.max(-hz, Math.min(hz, v.z + dz * 6)); p.y = v.y + 2.4; p.yaw = v.yaw || 0; p.spotAt = 0; this.room.send(p, { t: 'ghost', cls: p.cls, x: r2(p.x), y: r2(p.y), z: r2(p.z), a: r2(p.yaw), hop: v.name });
  }
  /** The spot a ghost would step out on: the floor under it, if someone can stand there and walk to the team. */
  groundFor(p) { const y = floorAt(this.map.boxes, p.x, p.z, p.y + 0.6), n = this.node(p.x, y, p.z); if (y < -0.5 || !n || Math.hypot(n.x - p.x, n.z - p.z) > 2 || Math.abs(n.y - y) > 1 || !isFinite(this.base.flow[n.perch ? n.base : n.i])) return null; if (!hitBox(this.map.boxes, p.x, y + 0.05, p.z, 0.36, 1.5)) return { x: p.x, y, z: p.z }; return Math.hypot(n.x - p.x, n.z - p.z) < 0.9 && !hitBox(this.map.boxes, p.x, y + 0.6, p.z, 0.05, 0.6) ? { x: n.x, y: n.y, z: n.z } : null; }
  /** Why a ghost can't spawn where it is; '' when it can. */
  whyNot(p) {
    if (!this.director.started) return 'The survivors have not left the safe room'; const g = this.groundFor(p); if (!g) return 'You can\'t stand here'; const ok = this.canMaterialize(g); p.spot = g; return ok ? '' : ok === false ? 'A survivor can see this spot' : 'Too close to a survivor or a safe room';
  }
  materialize(p) {
    if (!p.ghost || this.room.phase !== 'play') return;
    const why = this.whyNot(p); if (why) { this.room.send(p, { t: 'nospawn', why }); return; }
    p.x = p.spot.x; p.y = p.spot.y; p.z = p.spot.z;
    p.ghost = false; p.alive = true; p.hp = this.healthOf(p.cls); p.abAt = this.now + 1.5; p.stunUntil = 0;
    this.room.send(p, { t: 'materialized', cls: p.cls, hp: p.hp, x: p.x, y: p.y, z: p.z });
    this.room.emit({ e: 'spawnz', k: KIND_IDS.indexOf(p.cls), x: r2(p.x), z: r2(p.z), pl: p.id });
  }
  canMaterialize(p) {
    for (const s of this.survivorsUp()) if (Math.hypot(s.x - p.x, s.z - p.z) < 9) return 0;
    if (this.visibleToSurvivors(p.x, p.y, p.z)) return false;
    if (this.inStartRoom(p) || inEnd(this.base, p.x, p.z)) return 0;
    return true;
  }
  /** Primary attack of a player-controlled infected: claw (or the Brute's punch). */
  claw(p) {
    const t = this.now; if (!p.alive || p.ghost || p.pinV || t < (p.clawAt || 0) || t < (p.stunUntil || 0)) return;
    const I = INF[p.cls]; p.clawAt = t + I.hitEvery;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    let best = null, bd = I.reach + 0.5;
    for (const s of this.survivorsUp()) { const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz); if (d < bd && (d < 0.5 || (dx * fx + dz * fz) / d > 0.4) && Math.abs(s.y - p.y) < 1.8) { bd = d; best = s; } }
    if (p.cls === 'brute') { const c = this.cars.near(p, CARHIT.reach, fx, fz); if (c && (!best || Math.hypot(best.x - p.x, best.z - p.z) > 1.6)) { this.cars.hit(c, fx, fz, p); return; } }
    this.room.emit({ e: 'claw', i: p.id, ...(best ? { v: best.id } : {}) });
    if (!best) { const d = this.doorNear(p); if (d && this.shut(d)) this.poundDoor(d, p.cls === 'brute' ? 4 : 1.2, p); else { const tb = this.use.blocking(p); if (tb) this.use.pound(tb, p.cls === 'brute' ? 30 : 6); } return; }
    if (p.cls === 'brute') this.punch(p, best); else this.damagePlayer(best, p.body ? BODY.dmg * (p.dm || 1) : this.harm(p.cls, 'dmg'), p, p.cls, false);
  }
  /** Secondary: the class ability, aimed with dir. */
  ability(p, dir) {
    const t = this.now; if (!p.alive || p.ghost || p.pinV || t < (p.abAt || 0) || t < (p.stunUntil || 0)) return;
    const c = p.cls, I = INF[c]; if (!I) return;
    dir = norm3(dir);
    if (c === 'lurker') { p.pounceUntil = t + 1.3; p.abAt = t + I.cd; this.room.emit({ e: 'pounce', i: p.id }); this.room.send(p, { t: 'leap', vx: r2(dir[0] * I.leap), vy: r2(Math.max(3.5, dir[1] * I.leap + 4)), vz: r2(dir[2] * I.leap) }); }
    else if (c === 'tether') {
      const eye = [p.x, p.y + 1.6, p.z], wall = raycast(this.map.boxes, eye, dir, I.range), maxT = wall ? wall.t : I.range;
      let hit = null, ht = maxT;
      for (const s of this.survivorsUp()) { if (s.pinBy) continue; const tt = rayAABB(eye[0], eye[1], eye[2], dir[0], dir[1], dir[2], s.x - 0.5, s.y, s.z - 0.5, s.x + 0.5, s.y + 1.8, s.z + 0.5); if (tt >= 0 && tt < ht) { ht = tt; hit = s; } }
      p.abAt = t + (hit ? I.cd : I.miss);
      this.room.emit({ e: 'tongue', i: p.id, hit: hit ? hit.id : 0, end: [r2(eye[0] + dir[0] * ht), r2(eye[1] + dir[1] * ht), r2(eye[2] + dir[2] * ht)] });
      if (hit) { p.tongueLos = t; this.pin(hit, p, 'tongue'); }
    } else if (c === 'bloater') this.vomit(p, Math.atan2(-dir[0], -dir[2]));
    else if (c === 'spitter') this.spitDir(p, dir);
    else if (c === 'brute') { p.abAt = t + I.cd; this.rockDir(p, dir); }
    else if (c === 'rammer') { if (Math.hypot(dir[0], dir[2]) > 0.1) this.charge(p, dir[0], dir[2]); }
    else if (c === 'vanguard') { const l = Math.hypot(dir[0], dir[2]); if (l > 0.1) this.bash(p, dir[0] / l, dir[2] / l); }
    else if (c === 'crawler') {
      let v = null, bd = I.range; for (const s of this.survivorsUp()) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd && !s.pinBy && !s.down && Math.abs(s.y - p.y) < 1 && this.los(p, 0.35, s, 0.6)) { bd = d; v = s; } }
      if (v) this.grab(p, v); else p.abAt = t + 1;
    }
  }
  tickInfectedPlayers(dt, t) {
    for (const p of this.infectedPlayers()) {
      if (p.bot) continue;
      if (!p.alive && !p.ghost && !this.director.started && this.versus && t >= (p.scoutAt ||= t + 1.5)) { p.respawnAt = t; this.makeGhost(p); }       // look round while they get ready
      if (p.ghost && t >= (p.spotAt || 0)) { p.spotAt = t + 0.2; const w = this.whyNot(p); p.spotOk = !w; p.spotWhy = w; }
      if (!p.alive && !p.ghost && this.director.started && this.versus) {
        if (t >= p.respawnAt) this.makeGhost(p);
        else if (t >= p.bodyAt && p.respawnAt - t > BODY.minWait) { p.bodyAt = t + 1; this.possess(p); }
      }
      if (!p.alive) continue;
      if (Math.hypot(p.x - (p.lx0 ?? p.x), p.z - (p.lz0 ?? p.z)) > 0.02 || p.cls !== 'crawler' || p.pinV) p.movedAt = t;
      p.lx0 = p.x; p.lz0 = p.z; p.lying = p.cls === 'crawler' && t - (p.movedAt || 0) > 0.5;      // a Crawler that keeps still looks dead
      if (p.charge) this.chargeTick(p, dt, t);
      else if (p.pinV) this.pinTick(p, dt, t);
      // a pouncing Lurker pins whoever it lands on
      if (p.cls === 'lurker' && p.pounceUntil > t && !p.pinV) {
        for (const s of this.survivorsUp()) if (!s.pinBy && Math.hypot(s.x - p.x, s.z - p.z) < 1.3 && Math.abs(s.y + 0.6 - p.y) < 1.5) { this.pin(s, p, 'pounce'); p.pounceUntil = 0; break; }
      }
      for (const a of this.areas) if (a.kind === 'fire' && this.burning(a, p.x, p.y, p.z)) this.damagePlayer(p, 25 * dt, this.room.players.get(a.owner) || null, 'fire');
    }
  }
  /** Give a boss to a player in Versus (the director decides when). */
  offerBrute(node) {
    const cand = this.infectedHumans().filter(p => !p.alive || p.ghost || p.body);
    const p = cand[0] || this.infectedHumans().find(q => !q.pinV);
    if (!p) return false;
    p.cls = 'brute'; p.body = false; p.charge = null; p.ghost = false; p.alive = true; p.hp = this.healthOf('brute'); p.x = node.x; p.y = node.y; p.z = node.z; p.abAt = this.now + 3;
    this.room.send(p, { t: 'materialized', cls: 'brute', hp: p.hp, x: p.x, y: p.y, z: p.z, forced: 1 });
    this.room.emit({ e: 'brute' });
    return true;
  }

  // ---------------------------------------------------------------- projectiles + areas
  tickRockets(dt, t) {
    const L = this.room.projs;
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i]; q.born0 ??= t; if (t - q.born0 > 5) { L.splice(i, 1); continue; }
      const sp = Math.hypot(q.vx, q.vy, q.vz), len = sp * dt, d = [q.vx / sp, q.vy / sp, q.vz / sp], o = [q.x, q.y, q.z], wh = raycast(this.map.boxes, o, d, len), hit = this.hitEnts(o, d, wh ? wh.t : len);
      let T = hit ? hit.t : wh ? wh.t : null; for (const p of this.infectedPlayers()) if (p.alive && !p.ghost) { const k = rayAABB(o[0], o[1], o[2], d[0], d[1], d[2], p.x - 0.5, p.y, p.z - 0.5, p.x + 0.5, p.y + 1.9, p.z + 0.5); if (k >= 0 && k <= (T ?? len)) T = k; }
      if (T == null) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; continue; }
      L.splice(i, 1); const W = obWeapon('launcher'), at = { x: q.x + d[0] * (T - 0.3), z: q.z + d[2] * (T - 0.3) }, y = q.y + d[1] * T; this.blast({ ...at, y: y - 0.5 }, W.radius, W.dmg, q.owner);
    }
  }
  tickProjs(dt, t) {
    const b = this.map.boxes; for (const p of this.survivors()) if (p.throwing) this.tickThrow(p);
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const q = this.projs[i];
      if (t - q.born > 6) { this.projs.splice(i, 1); continue; }
      q.vy -= q.g * dt;
      const sp = Math.hypot(q.vx, q.vy, q.vz), len = sp * dt, d = [q.vx / sp, q.vy / sp, q.vz / sp], o = [q.x, q.y, q.z];
      const wh = raycast(b, o, d, len);
      let hitSurv = null;
      if (q.kind === 'rock' || q.kind === 'glob' || q.kind === 'web' || q.kind === 'gob') for (const s of this.survivorsUp()) { const tt = rayAABB(o[0], o[1], o[2], d[0], d[1], d[2], s.x - 0.55, s.y, s.z - 0.55, s.x + 0.55, s.y + 1.8, s.z + 0.55); if (tt >= 0 && tt <= (wh ? wh.t : len)) { hitSurv = s; break; } }
      let hitInf = false;
      if (['pipe', 'molotov', 'bile'].includes(q.kind) && t - q.born > 0.12) { const h = this.hitEnts(o, d, wh ? wh.t : len); if (h && q.kind !== 'pipe') hitInf = true; }
      if (!wh && !hitSurv && !hitInf) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; continue; }
      const T = wh ? wh.t : len; q.x += d[0] * T; q.y += d[1] * T; q.z += d[2] * T; if (wh && Math.abs(wh.n[1]) < 0.5) q.wall = [wh.n[0], wh.n[2]];
      if (q.kind === 'pipe' && wh && wh.n[1] < 0.5 && Math.hypot(q.vx, q.vz) > 2) { const n = wh.n; const dot = q.vx * n[0] + q.vy * n[1] + q.vz * n[2]; q.vx = (q.vx - 2 * dot * n[0]) * 0.4; q.vy = (q.vy - 2 * dot * n[1]) * 0.4; q.vz = (q.vz - 2 * dot * n[2]) * 0.4; q.x -= d[0] * 0.05; q.z -= d[2] * 0.05; continue; }
      this.projs.splice(i, 1);
      this.landProj(q, hitSurv);
    }
    for (let i = this.areas.length - 1; i >= 0; i--) {
      const a = this.areas[i];
      if (t >= a.until) {
        this.areas.splice(i, 1);
        if (a.kind === 'lure' && a.boom) this.blast(a, a.boom.radius, a.boom.dmg, a.owner);
        continue;
      }
      if (a.kind === 'acid') {
        const dps = ACID[Math.max(0, Math.min(4, Math.floor(t - a.born)))] * this.harm('spitter', 'acid');
        for (const s of this.survivorsUp()) if (Math.hypot(s.x - a.x, s.z - a.z) < a.r && Math.abs(s.y - a.y) < 1.2) this.damagePlayer(s, dps * dt, a.ownerEnt || null, 'acid');
      }
    }
  }
  landProj(q, hitSurv) {
    const t = this.now, owner = this.room.players.get(q.owner) || this.ents.find(e => e.id === q.owner) || null;
    const y = Math.max(0, floorAt(this.map.boxes, q.x, q.z, q.y + 0.5));
    if (q.kind === 'rock') {
      this.room.emit({ e: 'rockhit', x: r2(q.x), y: r2(q.y), z: r2(q.z) });
      for (const s of this.survivorsUp()) { const d = Math.hypot(s.x - q.x, s.y + 1 - q.y, s.z - q.z); if (s === hitSurv || d < 1.6) { this.damagePlayer(s, this.harm('brute', 'rockDmg'), owner ? { ...owner, ent: owner.ent, x: q.x, z: q.z } : null, 'rock'); if (!s.down && !s.pinBy) this.room.send(s, { t: 'kb', vx: r2(q.vx * 0.3), vy: 4, vz: r2(q.vz * 0.3) }); } }
    } else if (q.kind === 'web') {
      const by = owner && owner.ent && !owner.dead ? owner : null; this.room.emit({ e: 'webhit', x: r2(q.x), y: r2(q.y), z: r2(q.z), v: hitSurv ? hitSurv.id : 0 });
      if (hitSurv && by && !by.pinV && !hitSurv.pinBy && !hitSurv.down) { by.webUntil = t + INF.spider.hold; by.webHurt = 0; by.tgt = hitSurv.id; this.pin(hitSurv, by, 'web'); by.st = 'chase'; }
    } else if (q.kind === 'glob') {
      this.areas.push({ id: q.id, kind: 'acid', x: q.x, y, z: q.z, r: INF.spitter.poolR, born: t, until: t + INF.spitter.pool, ownerEnt: owner });
      this.room.emit({ e: 'acid', x: r2(q.x), y: r2(y), z: r2(q.z) });
    } else if (q.kind === 'gob') {
      for (const s of this.survivorsUp()) if (s === hitSurv || Math.hypot(s.x - q.x, s.z - q.z) < INF.bloater.gobR && Math.abs(s.y - y) < 1.2) this.bile(s, null);
      this.room.emit({ e: 'gobhit', x: r2(q.x), y: r2(hitSurv ? q.y : y), z: r2(q.z), s: hitSurv ? 1 : 0 });
    } else if (q.kind === 'pipe') {
      this.areas.push({ id: q.id, kind: 'lure', x: q.x, y, z: q.z, r: 0.5, lure: ITEMS.pipe.lure, born: t, until: t + ITEMS.pipe.fuse, owner: q.owner, boom: { radius: ITEMS.pipe.radius, dmg: ITEMS.pipe.dmg }, beep: 1 });
      this.lureField = null; this.fieldAt = 0;
    } else if (q.kind === 'molotov') {
      this.ignite({ id: q.id, x: q.x, y, z: q.z, r: ITEMS.molotov.radius, burn: ITEMS.molotov.burn, owner: q.owner, dir: [q.vx, q.vz], y1: q.y, n: q.wall });
      this.room.emit({ e: 'fire', x: r2(q.x), y: r2(y), z: r2(q.z) }); this.glass(q.x, y, q.z, q.owner);
    } else if (q.kind === 'bile') {
      this.areas.push({ id: q.id, kind: 'lure', x: q.x, y, z: q.z, r: 2.5, lure: ITEMS.bile.lure, born: t, until: t + ITEMS.bile.time, owner: q.owner });
      this.room.emit({ e: 'splash', x: r2(q.x), y: r2(y), z: r2(q.z) });
      this.lureField = null; this.fieldAt = 0;
    }
  }
  /** Set a patch of ground alight: a: { x, y, z, r, burn, owner, dir }. The way it spreads is worked out here, once (shared/fire.js). */
  ignite(a) {
    const x = a.x + (a.n ? a.n[0] * 0.25 : 0), z = a.z + (a.n ? a.n[1] * 0.25 : 0), id = a.id || this.nextEnt++, plan = burnPlan(this.map.boxes, x, a.y, z, { r: a.r, burn: a.burn, dir: a.dir, seed: id, y1: a.y1, n: a.n }), r = Math.max(...plan.map(c => Math.hypot(c[0] - x, c[2] - z))) + 0.4;
    const f = { id, kind: 'fire', x, y: a.y, z, r: r2(r), born: this.now, until: this.now + a.burn, owner: a.owner, at: burnMap(x, z, plan), plan };
    this.areas.push(f); this.fieldAt = 0; this.room.emit({ e: 'blaze', i: id, c: plan, d: plan.drops, o: [r2(x), r2(Math.max(a.y + 0.22, a.y1 || 0)), r2(z)] }); return f;
  }
  burning(a, x, y, z, pad = 0, soon = 0) { return Math.hypot(x - a.x, z - a.z) < a.r + pad + 0.6 && (!a.at || a.at(x, y, z, this.now - a.born, pad, soon)); }
  /** Is anything alight here, or about to be? */
  hot(x, y, z, pad = 0, soon = 0) { for (const a of this.areas) if (a.kind === 'fire' && this.burning(a, x, y, z, pad, soon)) return true; return false; }
  /** Somebody who has just joined: what is burning already. */
  tellFires(p) { for (const a of this.areas) if (a.kind === 'fire') this.room.emit({ e: 'blaze', i: a.id, c: a.plan, age: r2(this.now - a.born) }, p.id); }
  /** What a step onto each node costs, with the fires counted in: a burning street is a long way round. */
  fireCost(base = null) {
    const F = this.areas.filter(a => a.kind === 'fire'); if (!F.length) return base; const N = this.map.nav.nodes, c = base ? Float32Array.from(base) : new Float32Array(N.length).fill(1);
    for (const a of F) for (const n of N) if (Math.abs(n.x - a.x) < a.r + 1.5 && Math.abs(n.z - a.z) < a.r + 1.5 && this.burning(a, n.x, n.y, n.z, 0.35, 1)) c[n.i] *= 9;
    return c;
  }
  /** A bottle breaks and goes up: everything near hears the glass and turns to it, and those close by shy away from the flames before they think again. */
  glass(x, y, z, owner) {
    for (const e of this.ents) {
      const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz) || 1; if (d > 17 || Math.abs(e.y - y) > 5 || e.trav || e.pinV || BOLD.has(e.k)) continue;
      if (e.k === 'common' && e.st === 'idle') { e.st = 'chase'; if (owner) e.tgt = owner; }
      if (d < 6.5 && e.seed > RECKLESS) { e.shy = this.now + 0.35 + e.seed * 0.6; e.shyX = dx / d; e.shyZ = dz / d; }
    }
  }
  /** Fire ahead: round it if there is a way, and if there is none, wait a moment for a gap. The bold and the mindless run straight through. Takes and returns a steering direction. */
  dodge(e, v) {
    const [ux, uz, far] = v, t = this.now; if (!ux && !uz && !(e.shy > t) || BOLD.has(e.k) || !this.areas.some(a => a.kind === 'fire' && Math.hypot(a.x - e.x, a.z - e.z) < a.r + 4)) return v;
    if (this.hot(e.x, e.y, e.z)) { const o = this.wayOut(e, ux, uz); return o ? [o[0], o[1], far] : v; }                                   // already in it: out by the nearest side, whoever you are
    if (e.seed <= RECKLESS && e.k === 'common') return v;
    const clear = (x, z) => !this.hot(e.x + x * 0.8, e.y, e.z + z * 0.8, 0.2, 0.3) && !this.hot(e.x + x * 1.7, e.y, e.z + z * 1.7, 0.2, 0.3) && !hitBox(this.map.boxes, e.x + x * 0.9, e.y + 0.6, e.z + z * 0.9, 0.3, 0.8);
    if (e.shy > t && clear(e.shyX, e.shyZ)) return [e.shyX, e.shyZ, far];
    if (clear(ux, uz)) { if (!(e.heldT > 0)) return v; e.heldT = Math.max(0, e.heldT - 0.02); return v; }
    const side = e.roundF ||= e.seed * 7 % 1 < 0.5 ? 1 : -1;
    for (const s of [side, -side]) for (const a of [0.6, 1.1, 1.6, 2]) { const c = Math.cos(a * s), q = Math.sin(a * s), x = ux * c - uz * q, z = ux * q + uz * c; if (clear(x, z)) { e.roundF = s; return [x, z, far]; } }
    e.heldT = (e.heldT || 0) + 1 / 30; return e.heldT > (e.k === 'common' ? 1.2 + e.seed * 2 : 5) ? v : [0, 0, far];                                // ringed in: it frets, then comes through anyway
  }
  /** The shortest way out of a fire, leaning towards where you were going. */
  wayOut(e, ux = 0, uz = 0) {
    let best = null, bs = 1e9; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, x = Math.cos(a), z = Math.sin(a); for (let d = 0.6; d < 6; d += 0.6) { if (hitBox(this.map.boxes, e.x + x * d, e.y + 0.6, e.z + z * d, 0.3, 0.8)) break; if (!this.hot(e.x + x * d, e.y, e.z + z * d, 0.15)) { const s = d - 0.7 * (x * ux + z * uz); if (s < bs) { bs = s; best = [x, z]; } break; } } }
    return best;
  }
  /** Does this line of sight run through a dead Tether's smoke? */
  smoked(x0, y0, z0, x1, y1, z1) {
    for (const a of this.areas) {
      if (a.kind !== 'smoke' || this.now - a.born < 0.5 || a.until - this.now < 1) continue; const dx = x1 - x0, dz = z1 - z0, l = dx * dx + dz * dz || 1e-6, k = Math.max(0, Math.min(1, ((a.x - x0) * dx + (a.z - z0) * dz) / l)), y = y0 + (y1 - y0) * k;
      if (Math.hypot(x0 + dx * k - a.x, z0 + dz * k - a.z) < a.r * 0.8 && y > a.y - 0.5 && y < a.y + 3) return true;
    }
    return false;
  }
  /** What a special leaves behind when it dies, whoever was playing it: a Tether its smoke, a Spitter her acid, a Bloater everything that was in it. */
  lastBreath(a, k) {
    const t = this.now, y = Math.max(0, floorAt(this.map.boxes, a.x, a.z, a.y + 0.5));
    if (k === 'bloater') this.burst(a);
    else if (k === 'tether') { const I = INF.tether; this.areas.push({ id: this.nextEnt++, kind: 'smoke', x: a.x, y, z: a.z, r: I.smokeR, born: t, until: t + I.smoke }); this.room.emit({ e: 'smoke', x: r2(a.x), y: r2(y), z: r2(a.z) }); }
    else if (k === 'spitter') { const I = INF.spitter; this.areas.push({ id: this.nextEnt++, kind: 'acid', x: a.x, y, z: a.z, r: I.deathR, born: t, until: t + I.deathPool, ownerEnt: a }); this.room.emit({ e: 'acid', x: r2(a.x), y: r2(y), z: r2(a.z) }); }
  }
  blast(a, radius, dmg, ownerId) {
    const owner = this.room.players.get(ownerId) || null;
    this.room.emit({ e: 'boom', x: r2(a.x), y: r2(a.y + 0.3), z: r2(a.z), r: radius });
    for (const e of [...this.ents]) { const d = Math.hypot(e.x - a.x, e.z - a.z); if (d < radius && Math.abs(e.y - a.y) < radius) { const k = 1 - d / radius * 0.6; this.strike(e, [e.x - a.x, 0, e.z - a.z], 8 * k, null, 4.5 * k); this.damageEnt(e, dmg * k, owner, 'boom'); } }
    for (const p of this.infectedPlayers()) if (p.alive && !p.ghost && Math.hypot(p.x - a.x, p.z - a.z) < radius && Math.abs(p.y - a.y) < radius) this.damagePlayer(p, dmg * 0.6, owner, 'boom');
    this.use.caught(a, radius, ownerId); this.cars.blasted(a, radius, owner);
  }

  // ---------------------------------------------------------------- the police helicopter
  /** Now and then it crosses the streets with its searchlight on and lets something fall near the way ahead. Only where there is sky. */
  tickHeli(t) {
    const H = HELI; if (!this.base.open || !this.director.started) return; this.heliAt ||= t + rnd(...H.first);
    if (this.heli && !this.heli.dropped && t >= this.heli.dropAt) { this.heli.dropped = true; this.airdrop(this.heli); }
    if (t < this.heliAt) return; this.heliAt = t + rnd(...H.every);
    const tf = this.teamFlow, slot = this.room.pickups.find(p => p.spot === 'air' && !p.active); if (!tf) return;
    const spots = this.map.nav.nodes.filter(n => { const f = this.base.flow[n.i]; return f > tf.max + 4 && f < tf.max + 30 && !(this.base.side && this.base.side[n.i]) && !n.dyn && !n.perch && n.y < 9 && !inEnd(this.base, n.x, n.z) && !raycast(this.map.boxes, [n.x, n.y + 0.5, n.z], [0, 1, 0], 30); });
    const n = spots[(Math.random() * spots.length) | 0]; if (!n) { this.heliAt = t + 8; return; }                                    // under a roof just now: try again shortly
    const a = Math.random() * Math.PI * 2, kind = slot ? pickHeli() : null; this.heli = { x: n.x, y: n.y, z: n.z, a, slot, kind, dropAt: t + H.reach / H.speed, dropped: !slot };
    this.room.emit({ e: 'heli', x: r2(n.x), y: r2(n.y), z: r2(n.z), a: r2(a), k: kind });
  }
  airdrop(h) { Object.assign(h.slot, { x: h.x, y: h.y, z: h.z, kind: h.kind, active: true, left: 1 }); this.room.emit({ e: 'airdrop', id: h.slot.id, k: h.kind, x: r2(h.x), y: r2(h.y), z: r2(h.z) }); }

  // ---------------------------------------------------------------- per tick
  tick(dt, t) {
    this.now = t;
    const room = this.room;
    if (this.state !== 'play') { if (t >= this.endAt) room.outbreakNext(this); return; }
    // fields (re)built a few times a second
    if (t - this.fieldAt > 0.4) {
      this.fieldAt = t;
      const nav = this.map.nav, src = [];
      for (const p of this.survivorsUp()) { const n = this.node(p.x, p.y, p.z); if (n) src.push([n.i, 0]); }
      this.heat = this.fireCost(); this.field = buildField(nav, src, this.walls, 200, this.heat); this.fieldSrc = src; this.groundField = this.ents.some(e => e.k === 'vanguard') ? buildField(nav, src, this.walls, 260, this.heat, false) : null;      // a Vanguard can't climb with those arms
      const lures = this.areas.filter(a => a.kind === 'lure');
      if (lures.length) { this.lureField = buildField(nav, lures.map(a => { const n = this.node(a.x, a.y, a.z); return [n ? n.i : null, 0]; }), this.walls, 120); } else this.lureField = null;
      // team flow (how far along the route the team is)
      let mn = Infinity, mx = -Infinity, sum = 0, k = 0;
      for (const p of this.survivorsUp()) { const f = this.flowOf(p.x, p.y, p.z); if (isFinite(f)) { mn = Math.min(mn, f); mx = Math.max(mx, f); sum += f; k++; p.maxFlow = Math.max(p.maxFlow || 0, f); } }
      this.teamFlow = k ? { min: mn, max: mx, avg: sum / k } : this.teamFlow; this.sortGroups();
    }
    if (t >= this.wayAt && this.fieldSrc) { this.wayAt = t + 0.06; const W = wayCosts(this.map), k = this.wayN++ % W.length; this.wayFields[k] = buildField(this.map.nav, this.fieldSrc, this.walls, 380, this.heat ? this.fireCost(W[k]) : W[k]); }      // one of the seven ways at a time
    this.humanLeft ||= this.survivors().some(p => !p.bot && (p.dead || !this.inStartRoom(p)));
    this.director.tick(dt, t); this.tickHeli(t); this.pings.tick(t);
    this.tickStruck(t); this.tickEnts(dt);
    this.tickInfectedPlayers(dt, t);
    for (const p of this.survivors()) if (p.swing && t >= p.swing.at) this.blow(p);
    this.tickProjs(dt, t); this.tickRockets(dt, t); this.use.tick(dt, t);
    this.tickUses(t);
    this.tickDoors(dt, t);
    // survivors: bleeding out, temp health decay, bots, closets
    this.cars.tick(dt, t);
    for (const p of this.survivors()) {
      if (p.fling) { this.tickFling(p, dt, t); if (p.y < -12 && p.alive) this.die(p, null, 'fall'); } else if (p.bot && room.phase === 'play') survivorBotThink(this, p, dt, t);
      if (p.dead) {
        if (!this.versus && t - p.deadAt > SURV.closetWait) this.toCloset(p);
        continue;
      }
      if (!p.alive) continue;
      if (p.down && !p.pinBy) { p.downHp -= SURV.downBleed * dt; if (p.downHp <= 0) this.die(p, null, 'bleed'); }
      if (p.stam < SURV.stamina && t - (p.sprintAt || 0) > SURV.staminaWait) p.stam = Math.min(SURV.stamina, p.stam + dt * SURV.stamina / SURV.staminaBack);
      if (p.tmp > 0) p.tmp = Math.max(0, p.tmp - SURV.tempDecay * dt);
      if (p.y < -12) this.die(p, null, 'fall');
    }
    // crescendo gate
    for (const a of this.alarms) if (a.started && !a.opened && t >= a.openAt) { a.opened = true; for (const q of [a.c.gate, ...(a.c.also || [])]) { this.setDyn(q, false); room.emit({ e: 'door', id: q, open: 1 }); } if (!a.siren) this.tell(a.c.way, { e: 'banner', msg: 'THE GATE IS OPEN - MOVE!' }); this.sortGroups(); }
    for (const a of this.alarms) if (a.siren && !this.director.panics.some(q => q.way === a.c.way)) a.siren = false;
    this.checkEnd(t);
  }

  toCloset(p) {
    const team = this.teamFlow; if (!team) return;
    for (const c of this.base.closets) {
      const w = this.split ? c.way : -1, tf = w >= 0 ? this.groups.get(w) : team; if (!tf || w === -2) continue;                                    // on a way in: only for the group that is coming along it
      if (this.closetUsed.has(c.door) || !this.closed.has(c.door)) continue;
      const f = this.flowOf(c.out.x, c.y || 0, c.out.z);
      if (f < tf.max + 8) continue;
      if (this.base.goalDist) { const m = this.base, n = this.node(c.out.x, c.y || 0, c.out.z), D = m.goalDist.map(d => d[n.i] - d[m.forkI]); if (D[this.finN] > 1 && Math.min(...D) < -1) continue; }      // not down the way out nobody is taking
      this.closetUsed.add(c.door);
      p.dead = false; p.alive = true; p.closet = c; p.from = p.way = w; p.grp = w >= 0 && !this.wayOpen(w) ? w : -1; p.down = false; p.hp = 50; p.tmp = 0; p.downs = 0;
      p.x = c.x; p.z = c.z; p.y = Math.max(c.y || 0, floorAt(this.map.boxes, c.x, c.z, (c.y || 0) + 1)); p.owned = new Set(['pistol']); p.wpn = 'pistol';
      this.room.send(p, { t: 'spawn', x: p.x, y: p.y, z: p.z, yaw: p.yaw, mines: 0, ob: { closet: 1 } });
      this.room.emit({ e: 'closet', id: p.id });
      return;
    }
  }

  checkEnd(t) {
    const all = this.survivors(), live = all.filter(p => p.alive && !p.dead && !p.closet);
    if (!all.length) return;
    // wipe: nobody left standing (dead, incapacitated or pinned)
    const standing = live.filter(p => !p.down && !(p.pinBy && p.pinBy.pinMode !== 'web'));                 // a web dries out by itself, so it never ends the run
    if (!standing.length && this.director.started) return this.wipe();
    if (!live.length) return this.wipe();
    // reached the safe room: every surviving survivor inside (downed ones count)
    if (this.base.end) {
      if (this.base.exits && t >= (this.exitAt || 0)) { this.exitAt = t + 0.5; this.pickExit(); }
      const E = [...this.doors.values()].filter(d => d.zone === 'end'), door = E.find(d => this.insideOf(d, live[0])) || E[0], box = door ? this.zoneOf(door) : this.base.end;
      const inside = live.every(p => inZone(box, p.x, p.z));                                          // all in the same one
      this.closeUp = inside && door && !this.shut(door);                                          // everyone is in: the door still has to be shut
      if (inside && live.some(p => !p.down) && (!door || this.shut(door))) { this.endTimer += 1 / 30; if (this.endTimer > 1.2) this.chapterDone(live); }
      else this.endTimer = 0;
    } else if (this.fin && this.fin.rescue) {
      if (live.every(p => inZone(this.goal, p.x, p.z) && !p.down)) this.chapterDone(live);
    }
  }

  scoreHalf(made) {
    const L = this.base.routeLen || 200;
    let s = 0; for (const p of this.survivors()) s += Math.min(100, (p.maxFlow || 0) / L * 100);
    return Math.round(s + (made ? made.length * 25 : 0));
  }
  chapterDone(made) {
    if (this.state !== 'play') return;
    if (this.base.exits && made[0]) this.finN = Math.max(0, this.base.exits.findIndex(e => inZone(e.box, made[0].x, made[0].z)));      // the next chapter begins where this way out leads
    this.state = 'done'; this.endAt = this.now + 7;
    const final = !this.base.next;
    this.result = { ok: true, made: made.map(p => p.id), score: this.versus ? this.scoreHalf(made) : 0, final };
    this.room.emit({ e: 'chapter', ok: 1, final: final ? 1 : 0, made: this.result.made, score: this.result.score });
  }
  wipe() {
    if (this.state !== 'play') return; for (const p of this.survivors()) this.loseParts(p);
    this.state = 'wipe'; this.endAt = this.now + 6;
    this.result = { ok: false, made: [], score: this.versus ? this.scoreHalf(null) : 0 };
    this.room.emit({ e: 'chapter', ok: 0, score: this.result.score });
  }
  /** What each survivor takes into the next chapter. */
  collectCarry() {
    const out = new Map();
    for (const p of this.survivors()) {
      const prim = [...p.owned].find(w => slotOf(w) === 'main');
      const alive = p.alive && !p.dead && !p.closet;
      out.set(p.carryKey || p.id, { hp: alive ? Math.max(40, Math.round(p.hp + p.tmp * 0.5)) : 50, primary: alive ? prim || null : null, kit: alive && p.kit, pills: alive && p.pills, thr: alive ? p.thr : null, side: alive ? [...p.owned].find(isSide) || null : null, melee: alive ? [...p.owned].find(w => MELEE[w]) || null : null, found: alive ? [...(p.found || [])] : null, kits: alive ? p.kits : null });
    }
    return out;
  }

  // ---------------------------------------------------------------- snapshot
  playerExtra(p, t) {
    const st = p.dead ? ST.DEAD : p.closet ? ST.CLOSET : p.ghost ? ST.GHOST : p.pinBy ? ST.PINNED : p.down ? ST.DOWN : ST.OK;
    const o = { st, tp: Math.round(p.tmp || 0), dn: p.downs || 0, bw: p.team === 0 && this.maxDowns > 0 && (p.downs || 0) >= this.maxDowns ? 1 : 0, dh: Math.round(p.downHp || 0), lk: (p.lock || p.down || p.pinBy || p.fling || (p.team === 1 && (p.pinV || p.charge))) ? 1 : 0 };
    if (p.team === 0) { if (this.split && p.way >= 0) o.wy = p.way; if (!p.bot && p.lampOff) o.nl = 1; o.sm = Math.round((p.stam ?? SURV.stamina) / SURV.stamina * 100); if (p.doorHold) o.dq = Math.round(Math.min(1, (t - p.doorHold.at) / p.doorHold.dur) * 100); const kt = p.kits && p.kits[p.wpn]; if (kt && kt !== '000000') o.kt = kt; o.it = (p.kit ? 'k' : '') + (p.pills ? 'p' : '') + (p.thr ? p.thr[0] : ''); if (p.bileUntil > t) o.bl = 1; if (p.use) { o.u = Math.round(Math.min(1, (t - p.use.start) / p.use.dur) * 100); o.uk = p.use.kind === 'heal' ? 'h' : p.use.kind === 'unbar' ? 'b' : 'r'; o.ut = p.use.tgt.id; if (p.use.room) o.ud = p.use.room.door; } if (p.limb) o.lb = p.limb; if (p.pinBy) { o.pb = p.pinBy.id; if (p.layYaw != null) o.ly = r2(p.layYaw); } if (p.fling) { o.fl = p.fling.until ? 2 : 1; o.fk = p.fling.kind; } }
    else { o.cl = p.cls ? KIND_IDS.indexOf(p.cls) : -1; if (p.pinV) o.pv = p.pinV.id; o.ab = Math.max(0, Math.ceil((p.abAt || 0) - t)); if (p.ghost) o.gw = p.spotWhy || ''; if (p.body) o.bd = 1; if (p.lying) o.li = 1; if (p.charge) o.ch = t < p.charge.at ? 1 : 2; if (p.body || !p.alive && !p.ghost) o.rs = Math.max(0, Math.ceil(p.respawnAt - t)); }
    o.ck = p.ck || 0; o.sk = p.sk || 0;
    return o;
  }
  snapshot(t, full) {
    const s = {};
    if (full) for (const e of this.ents) e.burning = e.burnUntil > t;
    if (full) s.z = packEnts(this.ents.filter(e => e.delay <= t));
    s.oj = this.projs.map(q => [q.id, q.kind, r2(q.x), r2(q.y), r2(q.z)]);
    s.ar = this.areas.map(a => [a.id, a.kind === 'lure' ? (a.boom ? 'pipe' : 'bile') : a.kind, r2(a.x), r2(a.y), r2(a.z), a.r, Math.max(0, Math.round((a.until - t) * 10) / 10)]);
    const d = this.director, cr = this.cars.state(), ca = this.cars.ringing();
    s.ob = { ...(cr.length ? { cr } : {}), ...(ca.length ? { ca } : {}),
      dyn: [...this.closed].join(','), px: this.use.ext.filter(p => p.used).map(p => p.id).join(','), lk: [...this.doors.values()].filter(d => d.locked).map(d => d.id).join(','), cu: this.closeUp ? 1 : 0, ph: d.phase, st: d.started ? 1 : 0, al: this.alarms.map(a => [a.opened ? 2 : a.started ? 1 : 0, a.started && !a.opened ? (a.openAt === Infinity ? -1 : Math.ceil(a.openAt - t)) : 0, a.on.join(''), a.siren ? 1 : 0]), fw: this.finN,
      fn: this.fin ? (this.fin.rescue ? 3 : this.fin.started ? 1 : 0) : -1, fs: d.finale ? d.finale.stage : -1, fl: Math.max(0, Math.ceil((this.fin && this.fin.leaveAt ? this.fin.leaveAt : 0) - t)),
      pr: this.teamFlow ? Math.min(100, Math.round(this.teamFlow.max / (this.base.routeLen || 1) * 100)) : 0, half: this.half, vs: this.room.vsScore || [0, 0], sq: this.room.vsSurvSquad || 0,
      ai: this.room.pickups.filter(p => p.spot === 'air' && p.active).map(p => [p.id, r2(p.x), r2(p.y), r2(p.z), p.kind]),
      state: this.state, int: Math.round(d.teamIntensity() * 100),
    };
    return s;
  }
}

/** The horde, packed: 14 bytes each, base64. 200 infected cost under 4 KB instead of 10 KB of JSON. client/outbreak.js unpacks it.
 *  id u24, kind/state u8, x y z i16 (cm), yaw u8, health and rage (or boosts, for a common) u8, victim u16 + flag */
export function packEnts(list) {
  const b = Buffer.alloc(list.length * 14); let o = 0; const cm = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 100)));
  for (const e of list) {
    b.writeUIntLE(e.id & 0xffffff, o, 3); b[o + 3] = KIND_IDS.indexOf(e.v || e.k) << 4 | stCode(e); b.writeInt16LE(cm(e.x), o + 4); b.writeInt16LE(cm(e.y), o + 6); b.writeInt16LE(cm(e.z), o + 8);
    let a = e.yaw % (Math.PI * 2); if (a < 0) a += Math.PI * 2; b[o + 10] = Math.round(a / (Math.PI * 2) * 256) & 255;
    b[o + 11] = Math.max(0, Math.min(9, Math.round(e.hp / e.maxHp * 9))) << 4 | (e.k === 'weeper' ? (e.burning ? 10 + Math.round(e.rage * 5) : Math.round(e.rage * 9)) : (e.dm > 1 ? 1 : 0) | (e.sm > 1 ? 2 : 0) | (e.burning ? 4 : 0)); b.writeUInt16LE(e.pinV ? e.pinV.id : 0, o + 12); o += 14;
  }
  return b.toString('base64');
}

function stCode(e) {
  switch (e.st) {
    case 'idle': return 0; case 'chase': return 1; case 'attack': return 2; case 'stun': return 3; case 'air': return 4; case 'pin': return 5;
    case 'sit': return 6; case 'rage': return 7; case 'throw': return 8; case 'flee': return 9; case 'lie': return 10; case 'charge': return 11; case 'brace': return 12; case 'climb': return 13; case 'vault': return 14; default: return 1;
  }
}
