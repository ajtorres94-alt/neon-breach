// Survivor bots: stay with the team, shoot threats (pinners first, then specials, then the horde in reach),
// shove commons off, free pinned teammates, revive the downed, heal when it's quiet, grab what they need on the way.
import { wayCosts } from './fields.js';
import { P, hitBox, stepBody, raycast, dirFromAngles, norm3 } from '../shared/physics.js';
import { nearestNode, findPath } from '../shared/nav.js';
import { LIMB, SURV, INF, THROW } from '../shared/outbreak.js';
import { WEAPONS, isSide, slotOf } from '../shared/weapons.js';
import { obWeapon } from '../shared/gunsmith.js';

const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const RANK = { rifle: 5, m4: 5, aug: 5, spas: 4, sniper: 3, smg: 2, mp5: 2, mossberg: 2, shotgun: 2, p90: 2, pistol: 0 };

function state(p) {
  return p.sb ||= { scanAt: 0, threat: null, threats: [], path: null, pi: 1, pathAt: 0, goal: null, errAt: 0, ey: 0, ep: 0, stuckAt: 0, lx: 0, lz: 0, stuck: 0, jumpUntil: 0, reactAt: 0, lastTgt: null, wait: 0 };
}

/** Visible threats around the bot, nearest first. Entities and player-controlled infected alike. */
function scan(ob, p, t) {
  const eye = [p.x, p.y + (p.down ? 0.6 : P.eye), p.z], out = [], shields = ob.ents.some(e => e.k === 'vanguard' && !e.dead) || ob.infectedPlayers().some(q => q.cls === 'vanguard' && q.alive);
  const consider = (a, k, hy) => {
    const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz);
    if (d > (k === 'common' ? 16 : 32)) return;
    const ty = a.y + hy, dir = [a.x - eye[0], ty - eye[1], a.z - eye[2]], L = Math.hypot(dir[0], dir[1], dir[2]);
    if (raycast(ob.map.boxes, eye, [dir[0] / L, dir[1] / L, dir[2] / L], L - 0.3)) return;
    if (d > 2.6 && ob.smoked(eye[0], eye[1], eye[2], a.x, ty, a.z)) return;                                                          // somewhere behind a dead Tether's smoke
    const sh = shields && ob.hitShield(eye, [dir[0] / L, dir[1] / L, dir[2] / L], L + 0.9);                                  // a Vanguard's arms are in the way
    out.push({ a, k, d, hy, sh: !!sh });
  };
  let seen = 0; const near = ob.ents.length > 40 ? ob.ents.filter(e => Math.abs(e.x - p.x) < 32 && Math.abs(e.z - p.z) < 32).sort((a, c) => (a.x - p.x) ** 2 + (a.z - p.z) ** 2 - (c.x - p.x) ** 2 - (c.z - p.z) ** 2) : ob.ents;
  for (const e of near) { if (e.k === 'common' && seen >= 14) continue; if (e.k === 'common') seen++; if (e.delay > t || e.dead) continue; if (e.k === 'weeper' && e.st === 'sit') continue; if (e.st === 'lie' && !((e.seed * 97 + p.id * 0.37) % 1 < 0.35 && Math.hypot(e.x - p.x, e.z - p.z) < 5)) continue; if (e.k === 'common' && e.st === 'idle' && Math.hypot(e.x - p.x, e.z - p.z) > 7) continue; consider(e, e.k, e.k === 'brute' ? 1.5 : e.k === 'common' ? 1.35 : e.k === 'crawler' ? 0.28 : 1.1); }
  for (const q of ob.infectedPlayers()) if (q.alive && !q.ghost && !q.lying) consider(q, q.cls, q.cls === 'brute' ? 1.5 : q.cls === 'crawler' ? 0.28 : 1.0);
  out.sort((a, b) => a.d - b.d);
  return out;
}

const mainOf = (p) => [...p.owned].filter(w => slotOf(w) === 'main' && WEAPONS[w]).sort((a, c) => (RANK[c] || 1) - (RANK[a] || 1))[0];
/** Would this teammate be better off with one of these? */
export function wants(p, k, primary = mainOf(p)) { return k === 'launcher' || isSide(k) ? false : WEAPONS[k] ? (RANK[k] || 1) > (RANK[primary] || 0) + (primary ? 0.5 : -1) : k === 'medkit' ? !p.kit : k === 'pills' ? !p.pills : (k === 'pipe' || k === 'molotov' || k === 'bile') ? !p.thr : false; }
function pickTarget(ob, p, all) {
  const open = all.filter(x => !x.sh), threats = open.length ? open : all;                                                    // don't empty a magazine into a shield while there is something else to hit
  const pinners = threats.filter(x => x.a.pinV);
  if (pinners.length) return pinners[0];
  const o = p.order; if (o && ob.now < o.until && o.a) {                                                                       // somebody has pointed it out
    if (o.k === 'foe' || o.k === 'free') { const x = all.find(x => x.a === o.a); if (x) return x; if (o.a.dead) p.order = null; }
    if (o.k === 'drum') { if (o.a.used) p.order = null; else if (!ob.survivorsUp().some(s => Math.hypot(s.x - o.a.x, s.z - o.a.z) < 7)) { const q = [p.x, p.y + 1.62, p.z], v = [o.a.x - q[0], o.a.y + 0.6 - q[1], o.a.z - q[2]], l = Math.hypot(...v); if (!raycast(ob.map.boxes, q, v.map(c => c / l), l - 0.6)) return { a: o.a, k: 'oil', d: l, hy: 0.6, sh: false }; } }
  }
  const sp = threats.filter(x => x.k !== 'common' && x.k !== 'weeper' && x.k !== 'brute' && x.k !== 'spider');
  if (sp.length) return sp[0];
  const br = threats.find(x => x.k === 'brute' || x.k === 'spider' || x.k === 'weeper'); if (br && br.d < 26) return br;
  const cm = threats.find(x => x.k === 'common'); return cm || null;
}

/** This bot's place in the team (0-3) and the way it walks: left, right, centre, wandering (see wayCosts). */
const BOT_WAYS = [0, 4, 2, 5], place = (ob, p) => ob.survivors().filter(q => q.bot).indexOf(p);
/** A spot in a loose formation around the leader: left, right, behind. It only moves on once the leader has, and never puts a wall between them. */
function formation(ob, p, b, lead) {
  const sp = Math.hypot(lead.vx || 0, lead.vz || 0); if (sp > 1.5) { b.hx = lead.vx / sp; b.hz = lead.vz / sp; } else if (b.hx == null) { b.hx = -Math.sin(lead.yaw); b.hz = -Math.cos(lead.yaw); }
  if (!b.slot || b.slot.id !== lead.id || Math.hypot(lead.x - b.slot.lx, lead.z - b.slot.lz) > 1.8) {
    const [r, f] = [[-3.4, 0.4], [3.4, 0.4], [0.6, -3.2], [-1.6, -5]][Math.max(0, place(ob, p)) % 4], dx = b.hx * f - b.hz * r, dz = b.hz * f + b.hx * r, L = Math.hypot(dx, dz); let k = 1;
    const h = raycast(ob.map.boxes, [lead.x, lead.y + 0.8, lead.z], [dx / L, 0, dz / L], L + 0.5); if (h) k = Math.max(0.25, (h.t - 0.5) / L);
    b.slot = { id: lead.id, lx: lead.x, lz: lead.z, x: lead.x + dx * k, y: lead.y, z: lead.z + dz * k, key: 'lead' };
  }
  return b.slot;
}

function goTo(ob, p, b, goal, t) {
  const nav = ob.map.nav;
  if (!goal) return null;
  if (!b.path || t >= b.pathAt || b.goalKey !== goal.key) {
    b.pathAt = t + 0.7; b.goalKey = goal.key;
    const a = ob.node(p.x, p.y, p.z), g = ob.node(goal.x, goal.y || 0, goal.z);
    b.path = a && g ? findPath(nav, a.i, g.i, ob.walls, ob.fireCost(wayCosts(ob.map)[BOT_WAYS[place(ob, p) % 4]])) : null; b.pi = 1;      // each bot keeps to its own side of the street
  }
  if (!b.path) { const dg = Math.hypot(goal.x - p.x, goal.z - p.z); if (dg < 5) { const d = dg || 1; return [(goal.x - p.x) / d, (goal.z - p.z) / d, dg]; } return [0, 0, 0]; }
  while (b.pi < b.path.length) { const n = nav.nodes[b.path[b.pi]]; if (Math.hypot(n.x - p.x, n.z - p.z) < 0.9 && Math.abs(n.y - p.y) < 1.2) b.pi++; else break; }
  const dg = Math.hypot(goal.x - p.x, goal.z - p.z);
  if (b.pi >= b.path.length) { const dx = goal.x - p.x, dz = goal.z - p.z, d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d, dg]; }
  const n = nav.nodes[b.path[b.pi]], dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz) || 1;
  return [dx / d, dz / d, dg];
}

/** Where the team is heading: a node a little further along the route than the bot. */
function advanceGoal(ob, p) {
  const goal = ob.goal, gx = (goal.x0 + goal.x1) / 2, gz = (goal.z0 + goal.z1) / 2;
  // finale before the rescue arrives: hold near the radio
  if (ob.fin && ob.fin.started && !ob.fin.rescue) { const r = ob.finale.radio; return { x: r.x, y: r.y, z: r.z, key: 'radio' }; }
  const a = ob.alarmOf(p), humans = ob.survivorsUp().filter(q => !q.bot && q.grp === p.grp), sn = ob.sirenOf(p);
  if (sn && !(a && a.started) && !humans.length) return { x: sn.c.off.x, y: sn.c.off.y - 1.3, z: sn.c.off.z, key: 'siren', panel: true };
  if (a && a.c.way < 0 && !a.started && ob.away().some(q => q !== p)) {                   // the others are still on their way: wait where the ways in meet (a bot alone does not wait for ever either)
    ob.meetAt ||= ob.now; if (ob.now < ob.meetAt + 75) return { ...ob.base.meet, key: 'meet' };
  }
  if (a) {                           // the route is shut until the gate opens: head for the panel and hold there
    const cr = a.c, all = [cr, ...(cr.sw || [])], left = all.find((q, i) => !a.on.includes(i));
    if (cr.sw && cr.sw.length && left && a.started && !humans.length) return { x: left.x, y: left.y - 1.3, z: left.z, key: 'panel' + all.indexOf(left), panel: true };
    return { x: cr.x, y: cr.y - 1.3, z: cr.z, key: 'panel', panel: !a.started && !humans.length };
  }
  if (ob.fin && !ob.fin.started) {
    const r = ob.finale.radio, f = ob.flowOf(r.x, r.y - 1.3, r.z), myF = ob.flowOf(p.x, p.y, p.z);
    if (myF > f - 25) return { x: r.x, y: r.y - 1.3, z: r.z, key: 'radio', radio: !ob.survivorsUp().some(q => !q.bot) };
  }
  return { x: gx, y: ob.goal.y || 0, z: gz, key: 'goal' };
}

export function survivorBotThink(ob, p, dt, t) {
  const room = ob.room, b = state(p);
  if (!p.alive || p.dead || room.phase !== 'play') return;
  if (p.closet) return;
  const eyeY = p.y + (p.down ? 0.6 : P.eye), eye = [p.x, eyeY, p.z];
  // ---- threats
  if (t >= b.scanAt) {
    b.scanAt = t + 0.15 + Math.random() * 0.05;
    b.threats = scan(ob, p, t);
    let nt = pickTarget(ob, p, b.threats); if (!p.down && b.threats.length > 3 && !(nt && nt.a.pinV)) nt = ob.use.keg(p) || nt;                    // a drum in the middle of a crowd
    if (nt && (!b.threat || nt.a !== b.threat.a)) b.reactAt = t + 0.22 + Math.random() * 0.2;
    b.threat = nt;
  }
  const primary = mainOf(p);
  const side = [...p.owned].find(isSide) || 'pistol'; p.wpn = p.down ? side : (primary || side);
  const tgt = b.threat && !b.threat.a.dead && (b.threat.a.ent || b.threat.a.alive) ? b.threat : null;

  // ---- shooting (also from the ground while incapacitated; not while pinned or busy)
  let wantYaw = p.yaw, wantPitch = 0, aiming = false;
  if (tgt && !p.pinBy && !(p.use && p.use.kind === 'heal')) {
    const a = tgt.a, ty = a.y + tgt.hy;
    if (t >= b.errAt) { b.errAt = t + 0.3; const e = (tgt.k === 'common' ? 0.035 : 0.025) * (p.limb & LIMB.arm ? 1.8 : 1); b.ey = (Math.random() - 0.5) * e * 2; b.ep = (Math.random() - 0.5) * e * 2; }
    const dx = a.x - p.x, dz = a.z - p.z, hd = Math.hypot(dx, dz) || 1;
    wantYaw = Math.atan2(-dx, -dz) + b.ey; wantPitch = Math.atan2(ty - eyeY, hd) + b.ep; aiming = true;
  }
  const turn = 9 * dt;
  const dyaw = angDiff(p.yaw, wantYaw);
  if (aiming || !p.use) { p.yaw += clamp(dyaw, -turn, turn); p.pitch += clamp(wantPitch - p.pitch, -turn, turn); }
  if (aiming && t >= b.reactAt && Math.abs(dyaw) < 0.14 && !p.pinBy && !p.use) {
    const w = obWeapon(p.wpn, p.kits && p.kits[p.wpn]) || WEAPONS.pistol;
    if (t >= (b.nextShot || 0)) { room.fire(p, p.wpn, eye, dirFromAngles(p.yaw, p.pitch), false); b.nextShot = t + 1 / w.rate + (w.auto ? 0 : 0.08 + Math.random() * 0.12); }
  }
  if (p.down || p.pinBy) return;
  // ---- a crowd coming in: throw what we carry, at its thickest part and not at our own feet
  if (p.thr && !p.use && t > (b.throwAt || 0)) {
    b.throwAt = t + 0.6; const c = ob.ents.filter(e => e.k === 'common' && e.st !== 'idle' && !e.trav && Math.hypot(e.x - p.x, e.z - p.z) < 17 && Math.hypot(e.x - p.x, e.z - p.z) > 6 && Math.abs(e.y - p.y) < 2);
    if (c.length >= (b.threats.some(x => x.k === 'vanguard') ? 9 : 14)) {
      const q = c[(Math.random() * c.length) | 0], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (!ob.areas.some(a => a.owner === p.id && a.until > t + 2) && c.filter(e => Math.hypot(e.x - q.x, e.z - q.z) < 5).length >= 8 && ob.los(p, 1.5, q, 1.2)) { ob.onThrowItem(p, eye, norm3([dx, Math.min(0.5, d * 0.012) * d, dz])); b.throwAt = t + 9; b.nextShot = t + THROW.total; }
    }
  }
  const hazard = ob.areas.some(a => (a.kind === 'acid' || a.kind === 'fire') && Math.hypot(p.x - a.x, p.z - a.z) < a.r + 0.6);
  if (p.use && hazard) ob.endUse(p, false);
  if (p.use) { if (p.use.kind === 'revive' && t - p.use.start > 0.2) return; if (p.use.kind === 'heal' || p.use.kind === 'unbar') return; }

  // ---- shove commons hugging us, and specials pinning someone next to us
  const close = b.threats.find(x => x.d < 1.5 && (x.k === 'common' || (x.k !== 'brute' && x.k !== 'spider' && x.k !== 'weeper')));
  const pinnedMate = ob.survivors().find(q => q !== p && q.pinBy && !q.dead && Math.hypot(q.x - p.x, q.z - p.z) < 2);
  if ((close || pinnedMate) && t - p.lastShove > SURV.shoveCd + 0.1) { if (pinnedMate) p.yaw = Math.atan2(-(pinnedMate.x - p.x), -(pinnedMate.z - p.z)); ob.shove(p); }

  // ---- what to do next
  const mates = ob.survivors().filter(q => q !== p && q.alive && !q.dead && !q.closet && q.grp === p.grp), next = ob.alarmOf(p);
  let goal = null, stopAt = 1.6, act = null;
  const pinned = mates.filter(q => q.pinBy).sort((a, c) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(c.x - p.x, c.z - p.z))[0];
  const downed = mates.filter(q => q.down && !q.pinBy && !ob.survivors().some(o => o !== p && o.use && o.use.tgt === q)).sort((a, c) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(c.x - p.x, c.z - p.z))[0];
  const nearCommons = b.threats.filter(x => x.k === 'common' && x.d < 4.5).length;
  const calm = b.threats.filter(x => x.d < 12).length === 0;
  if (pinned && Math.hypot(pinned.x - p.x, pinned.z - p.z) < 32) { goal = { x: pinned.x, y: pinned.y, z: pinned.z, key: 'pin' + pinned.id }; stopAt = 1.2; }
  else if (downed && Math.hypot(downed.x - p.x, downed.z - p.z) < 30 && nearCommons < 3) { goal = { x: downed.x, y: downed.y, z: downed.z, key: 'rev' + downed.id }; stopAt = 1.4; act = 'revive'; }
  else if (p.kit && (p.hp + p.tmp < 40 || p.limb) && calm) { ob.onHeal(p, 1); return; }
  else {
    if (p.pills && p.hp + p.tmp < 55 && calm) ob.onPills(p);
    // closets with a survivor inside
    const shutAt = next ? ob.flowOf(next.c.x, next.c.y - 1.3, next.c.z) + 1.5 : Infinity;                             // not one behind a gate that has yet to be opened
    const cl = ob.base.closets.find(c => ob.closed.has(c.door) && ob.flowOf(c.out.x, c.y || 0, c.out.z) < shutAt && ob.survivors().some(q => q.closet === c) && Math.hypot(c.out.x - p.x, c.out.z - p.z) < 22);
    if (cl) { goal = { x: cl.out.x, y: cl.y || 0, z: cl.out.z, key: 'closet' }; stopAt = 1.2; act = 'use'; }
    // what somebody has asked for
    const o = p.order; if (o && t >= o.until) p.order = null;
    else if (o && !goal && o.k === 'item') { if (!o.a.active || !wants(p, o.a.kind, primary)) p.order = null; else if (nearCommons < 3) { goal = { x: o.a.x, y: o.a.y, z: o.a.z, key: 'pk' + o.a.id }; stopAt = 1.6; act = { pick: o.a }; } }
    else if (o && !goal && (o.k === 'go' || o.k === 'hold' || o.k === 'regroup' || o.k === 'mate')) {
      const w = o.k === 'mate' ? o.a : o.k === 'regroup' ? o.by : null, x = w ? w.x : o.p[0], y = w ? w.y : o.p[1], z = w ? w.z : o.p[2];
      if (w && (w.dead || !w.alive) || o.k === 'go' && Math.hypot(o.by.x - x, o.by.z - z) > 45) p.order = null; else { goal = { x, y, z, key: 'ord' + o.n + (w ? Math.round(x / 2) + ',' + Math.round(z / 2) : '') }; stopAt = 1.3 + 0.9 * Math.max(0, place(ob, p)); }
    }
    // pick up what is useful within a few metres
    if (!goal && calm || !goal && nearCommons === 0) {
      let best = null, bd = 7;
      for (const s of room.pickups) {
        if (!s.active) continue;
        const d = Math.hypot(s.x - p.x, s.z - p.z); if (d > bd || Math.abs(s.y - p.y) > 1.5) continue;
        const k = s.kind, useful = wants(p, k, primary);
        if (useful && !(b.skip && b.skip.has(s.id))) { bd = d; best = s; }
      }
      if (best) {
        if (b.pkId !== best.id) { b.pkId = best.id; b.pkSince = t; }
        if (t - b.pkSince > 5) (b.skip ||= new Set()).add(best.id);                      // can't get to it: forget it
        else if (b.goalKey === 'pk' + best.id && b.path && b.path.length > 9) (b.skip ||= new Set()).add(best.id);      // on the other side of a wall
        else { goal = { x: best.x, y: best.y, z: best.z, key: 'pk' + best.id }; stopAt = 1.6; act = { pick: best }; }
      }
    }
    if (!goal) {
      // follow the most advanced human, or lead the way (without running off from the team)
      const humans = mates.filter(q => !q.bot && !q.down);
      if (humans.length) {
        const lead = humans.sort((a, c) => (c.maxFlow || 0) - (a.maxFlow || 0))[0], dl = Math.hypot(lead.x - p.x, lead.z - p.z);
        goal = formation(ob, p, b, lead); stopAt = dl < 8 && b.settled === goal ? 2.6 : 1;
        if (Math.hypot(goal.x - p.x, goal.z - p.z) < 1.1 || b.stuck > 1 && dl < 8) b.settled = goal;
      } else {
        goal = advanceGoal(ob, p);
        if (goal.panel && Math.hypot(goal.x - p.x, goal.z - p.z) < 2) { ob.onUse(p, 1); }
        if (goal.radio && Math.hypot(goal.x - p.x, goal.z - p.z) < 2) { ob.onUse(p, 1); }
        // keep the group together: wait for the rearmost teammate
        const myF = ob.flowOf(p.x, p.y, p.z), minF = Math.min(myF, ...mates.map(q => ob.flowOf(q.x, q.y, q.z)));
        if (myF - minF > 9 && goal.key === 'goal') stopAt = 99; if (goal.key === 'meet') stopAt = 2 + (p.id % 3);
        if (goal.key.startsWith('panel') || goal.key === 'siren' || goal.key === 'radio') stopAt = (goal.panel || goal.radio) ? 1.3 : 3 + (p.id % 3);
        if (!ob.humanLeft && ob.survivors().some(q => !q.bot)) stopAt = 99;                               // a group of bots sets off when the first person does
      }
    }
  }
  // ---- a shut safe-room door between here and there: open it. A locked one is a human's business unless there are none, or the bot is the one left outside.
  if (goal) for (const d of ob.doors.values()) {
    if (!ob.shut(d) || ob.insideOf(d, p) === ob.insideOf(d, goal) || Math.hypot(d.x - p.x, d.z - p.z) > 3.2) { if (b.doorId === d.id) b.doorId = null; continue; }
    if (b.doorId !== d.id) { b.doorId = d.id; b.doorAt = t; }
    if (d.locked) { if (t - b.doorAt > (ob.insideOf(d, p) && mates.some(q => !q.bot) ? 1e9 : ob.insideOf(d, p) ? 0.5 : 3)) ob.lockDoor(d, false, p); } else if (t - b.doorAt > 0.4) ob.openDoor(d, p);
  }
  // ---- move
  let wx = 0, wz = 0, moving = false;
  if (goal) {
    const r = goTo(ob, p, b, goal, t);
    if (r && r[2] > stopAt) { wx = r[0]; wz = r[1]; moving = true; }
    else if (r && act === 'revive') { if (!p.use) ob.onUse(p, 1); }
    else if (r && act === 'use') ob.onUse(p, 1);
    else if (r && act && act.pick) { const ok = ob.takePickup(p, act.pick); if (!ok) (b.skip ||= new Set()).add(act.pick.id); }
  }
  // get out of acid and fire
  for (const a of ob.areas) {
    if (a.kind !== 'acid' || Math.hypot(p.x - a.x, p.z - a.z) > a.r + 0.6) continue;
    const dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz) || 1; wx = dx / d; wz = dz / d; moving = true; b.pathAt = 0;
    if (p.use && p.use.kind === 'revive') ob.endUse(p, false);
  }
  if (ob.hot(p.x, p.y, p.z, 0.45, 0.8)) { const o = ob.wayOut(p, wx, wz); if (o) { [wx, wz] = o; moving = true; b.pathAt = 0; if (p.use && p.use.kind === 'revive') ob.endUse(p, false); } }
  // back off a little from a crowd while shooting
  if (nearCommons >= 3 && tgt && !pinned) { const dx = tgt.a.x - p.x, dz = tgt.a.z - p.z, d = Math.hypot(dx, dz) || 1; wx = wx * 0.4 - dx / d * 0.8; wz = wz * 0.4 - dz / d * 0.8; moving = true; }
  if (moving && !ob.hot(p.x, p.y, p.z, 0.3)) for (const a of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 9]) { if (a === 9) { moving = false; break; } const l = Math.hypot(wx, wz) || 1, c = Math.cos(a), q = Math.sin(a), x = (wx * c - wz * q) / l, z = (wx * q + wz * c) / l; if (ob.hot(p.x + x * 0.9, p.y, p.z + z * 0.9, 0.35, 0.6) || ob.hot(p.x + x * 1.8, p.y, p.z + z * 1.8, 0.3, 0.6)) continue; if (a) { wx = x; wz = z; } break; }      // flames in the way: round them, or wait
  // stuck recovery
  if (t >= b.stuckAt) { b.stuckAt = t + 0.6; if (moving && Math.hypot(p.x - b.lx, p.z - b.lz) < 0.2) { b.stuck++; b.jumpUntil = t + 0.25; b.pathAt = 0; } else b.stuck = 0; b.lx = p.x; b.lz = p.z; }
  if (b.stuck > 4 && b.path && b.pi < b.path.length) { const n = ob.map.nav.nodes[b.path[b.pi]]; if (Math.hypot(n.x - p.x, n.z - p.z) < 3 && Math.abs(n.y - p.y) < 1.6 && !hitBox(ob.map.boxes, n.x, n.y + 0.02, n.z, P.r, P.h)) { p.x = n.x; p.y = n.y; p.z = n.z; p.vx = p.vy = p.vz = 0; } b.stuck = 0; }      // wedged on a corner: squeeze through
  if (!aiming && moving) { const wy = Math.atan2(-wx, -wz); p.yaw += clamp(angDiff(p.yaw, wy), -turn, turn); p.pitch *= 0.9; }
  let f = 0, r = 0;
  if (moving) { const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw); f = wx * -sy + wz * -cy; r = wx * cy + wz * -sy; }
  const speed = ((p.hp + p.tmp < SURV.limpBelow) ? SURV.limp : SURV.run) * (p.limb & LIMB.leg ? LIMB.leg_speed : 1), hurry = moving && !(p.limb & LIMB.leg) && !tgt && p.stam > (p.sprinting ? 0.1 : 2.5) && goal && Math.hypot(goal.x - p.x, goal.z - p.z) > 9 && (goal.key === 'lead' || String(goal.key).startsWith('rev') || String(goal.key).startsWith('pin'));
  ob.sprint(p, !!hurry, hurry ? 9 : 0, dt);
  stepBody(ob.map.boxes, p, { f, r, yaw: p.yaw, jump: t < b.jumpUntil, crouch: false, ads: false, speed: speed * (hurry ? SURV.sprint : 1) }, dt);
}
