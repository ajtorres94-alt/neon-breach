// Client side of Outbreak: survivor states, the horde and specials (smoothed between snapshots), corpses, thrown
// items, acid and fire, dynamic map pieces, the survivor / infected HUD, controls for both sides and the audio cues.
import { roomOf } from '/shared/maps.js';
import { bodiesOf } from './gorescape.js';
import { drawHeli, heliAt, heliBeam } from './heli.js';
import { drawUsables, drawBeacons, beaconLights, flips, resetUsables } from './usables.js';
import { LIMB, HELI, INF, ITEMS, SURV, ST, KIND_IDS, SPECIALS, isCommon, unpackEnts, HUD_CUT, THROW } from '/shared/outbreak.js';
import { WEAPONS, MODES } from '/shared/weapons.js';
import { P, raycast, dirFromAngles } from '/shared/physics.js';
import { drawInfected, drawCorpse, drawBody, drawObItem, drawDyn, drawPanel, drawClaws } from './infected.js';
import { actionDown, actionPressed, input } from './input.js';
import { settings, OPERATORS } from './settings.js';
import * as audio from './audio.js';
import { noteAt } from './notes.js';
import { initBlaze, clearBlaze, addBlaze, fireLight, drawBlaze, drawAlight, tendAlight, alightLights, drawSmoke, smokeAt } from './blaze.js';
import { drawThrowable, tumble } from './throwables.js';
import { apeTurns } from './models.js';
import { newRag } from './ragdoll.js';
import { trackHop } from './jumps.js';
import { RIP, RAKE } from './rip.js';
import { own } from './attacks.js';
import { MOUTHS, drawTongue, drawSlime } from './tongue.js';
import { screamTick, pinAlerts } from './distress.js';
import { track } from './survive.js';
import { syncCars, drawCars, resetCars, syncAlarms, alarmCars, carLights } from './cars.js';
import { drawGunModel, handMeta } from './gunmodels.js';
import { drawGunHands } from './hands.js';
import { GUNS } from './guns.js';
import { mat } from './glb.js';
import { obWeapon, cleanKit, EMPTY, partOf, describe, slotOk, SLOT_COLORS, slotCss } from '/shared/gunsmith.js';
import { loadKits, drawKitPart, loadMelee, drawMeleeModel, loadThrow } from './gunmodels.js';
import { isSide, MELEE } from '/shared/weapons.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** A teammate's name for a message; Expert never says who. */
const who1 = (p, other = 'A TEAMMATE') => p && p.name && hudCut() < 3 ? p.name.toUpperCase() : other;
const KNAME = (k) => (INF[k] || {}).name || k;

let C = null;                                   // context from game.js (renderer, state, helpers)
export const OB = {
  heli: null, falls: new Map(), light: true, beam: true,
  ents: new Map(), corpses: [], oj: new Map(), ar: [], st: null, dynKey: '',
  splats: [], me: null, msgUntil: 0, chapterMsg: null, groanAt: 0, cueAt: {}, tension: 0, hordeAt: -99, bruteOn: false, weeperNear: 0,
  ghost: false, cls: null, nospawn: '', leap: null, useHeld: false, healHeld: false, lastAtk: new Map(), blows: new Map(), plain: new Set(), swat: new Map(), ripAt: new Map(), tongues: new Map(), licks: new Map(), pounds: new Map(), did: new Map(), winds: new Map(), threw: new Map(), upAt: new Map(), uses: new Map(), pinned: new Map(), cries: new Map(), vomits: [], bileT: 0, stam: SURV.stamina, stamAt: 0, winded: false, sprinting: false, doorK: new Map(), bars: new Map(), dealt: [],
};

export function init(ctx) { C = ctx; buildDom(); window.__ob = OB; }
export function active() { return !!(C && C.game.mode && MODES[C.game.mode] && MODES[C.game.mode].outbreak && C.game.view === 'match'); }
const S = () => C.S;
const me = () => S().players.get(C.game.myId);
const myO = () => (me() && me().o) || {};
export const isInfected = () => active() && S().team === 1;

// ------------------------------------------------------------------ gunsmith
/** The build the player would like (saved with the settings), and what is really on the gun: in a match only parts found since they last died. */
export const planOf = (id) => cleanKit(id, settings.guns[id]);
export const inRun = () => active() && C.game.view === 'match' && S().team === 0;
export const kitOf = (id) => active() ? (OB.kits || {})[id] || EMPTY : planOf(id);
export const hasPart = (kind) => { const q = partOf(kind); return !!q && !!OB.found && OB.found.has(q.id); };
const wanted = (q) => Object.keys(settings.guns).some(g => slotOk(g, q.key) && +planOf(g)[q.slot] === q.n);
export const weapon = (id) => obWeapon(id, kitOf(id));
export function sendKit(f) { const k = {}; for (const id of Object.keys(settings.guns)) { const c = planOf(id); if (c !== EMPTY) k[id] = c; } if (C) C.send({ t: 'kit', k, f }); }
/** After a change in the middle of a match: rounds that no longer fit go back to the spare ammo. */
export function kitChanged(f) { sendKit(f); fitRounds(); }
function fitRounds() { const inv = C && C.S.inv; if (!inv || !active()) return; for (const [id, a] of Object.entries(inv)) { const w = weapon(id); if (a.mag > w.mag) { if (a.reserve !== Infinity) a.reserve += a.mag - w.mag; a.mag = w.mag; } if (a.reserve !== Infinity) a.reserve = Math.min(a.reserve, w.reserve); } }
/** What the player's own body collides with: survivors are also kept off the balconies. */
export function bodyBoxes() { const m = C.game.map; if (S().team !== 0 || !m.clips || !m.clips.length) return m.boxes; if (OB.bbKey !== OB.dynKey || OB.bbMap !== m) { OB.bbKey = OB.dynKey; OB.bbMap = m; OB.bb = m.boxes.concat(m.clips); } return OB.bb; }

// ------------------------------------------------------------------ map copy (closed dynamic boxes are added to the client's collision)
export function mapCopy(base) { const m = Object.create(base); m.boxes = base.boxes.slice(); m.pickups = base.pickups.map(p => ({ ...p })); return m; }
/** Something from the helicopter: its place on the list is reserved, where it lies is only known now. */
function setAir(id, x, y, z, k) { const p = C.game.map.pickups[id]; if (p) Object.assign(p, { x, y, z, gy: y }); S().pkKinds[id] = k; }
function syncDyn(key) {
  if (key === OB.dynKey) return; OB.dynKey = key;
  const m = C.game.map; if (!m || !m.dyn) return;
  const set = new Set(key ? key.split(',') : []);
  for (const d of m.dyn) {
    const has = m.boxes.includes(d.box), want = set.has(d.id);
    if (want && !has) m.boxes.push(d.box);
    if (!want && has) m.boxes.splice(m.boxes.indexOf(d.box), 1);
  }
}

export function onMatch(m) {
  OB.ents.clear(); OB.corpses = []; OB.oj.clear(); OB.heli = null; OB.falls.clear(); resetUsables(); resetCars(); OB.blows.clear(); OB.plain.clear(); OB.swat.clear(); OB.ripAt.clear(); OB.tongues.clear(); OB.licks.clear(); OB.pinned.clear(); OB.pounds.clear(); OB.did.clear(); OB.winds.clear(); OB.threw.clear(); OB.upAt.clear(); OB.cries.clear(); OB.ar = []; clearBlaze(); initBlaze(() => C.game.map.boxes, C.gore); OB.dynKey = '__'; OB.chapterMsg = null; OB.ghost = false; OB.cls = null; OB.tension = 0; OB.bruteOn = false;
  loadThrow(); OB.stam = SURV.stamina; OB.winded = OB.sprinting = false; OB.doorK.clear(); OB.bars.clear(); OB.dealt = []; OB.found = new Set(); OB.kits = {}; if (MODES[m.mode] && MODES[m.mode].outbreak) { loadKits(); loadMelee(); } sendKit();
  OB.info = m.ob || {}; document.body.classList.toggle('outbreak', !!(MODES[m.mode] && MODES[m.mode].outbreak));
  if (MODES[m.mode] && MODES[m.mode].outbreak) { audio.setMusic('dread'); C.banner(`CHAPTER ${OB.info.chapter || ''} · ${(OB.info.name || '').toUpperCase()}`, '#e8e2d0', 3200); }
}
export function onSpawn(m) {
  const s = S(); OB.ghost = false; OB.stam = SURV.stamina;
  if (m.ob && m.ob.side && isSide(m.ob.side) && m.ob.side !== 'pistol') { const w = weapon(m.ob.side); delete s.inv.pistol; s.inv[m.ob.side] = { mag: w.mag, reserve: w.reserve }; s.cur = m.ob.side; }
  if (m.ob && m.ob.melee && MELEE[m.ob.melee]) s.inv[m.ob.melee] = { mag: 1, reserve: Infinity };
  if (m.ob && m.ob.primary && WEAPONS[m.ob.primary]) { const w = weapon(m.ob.primary); s.inv[m.ob.primary] = { mag: w.mag, reserve: w.reserve }; s.cur = m.ob.primary; }
  if (m.ob && m.ob.closet) C.toast('YOU ARE IN A RESCUE CLOSET - WAIT FOR YOUR TEAM', '#ffd23f');
  if (m.ob && m.ob.takeover) C.toast('YOU TOOK OVER A SURVIVOR', '#8ef');
}
/** Server messages specific to Outbreak. Returns true if handled. */
export function onMessage(m) {
  const s = S(), b = s.body;
  if (m.t === 'bench') { C.game.emit('bench', m.i); return true; }
  if (m.t === 'parts') {
    OB.found = new Set(m.f); OB.kits = m.k || {}; fitRounds(); C.game.emit('parts');
    if (m.got) { const q = partOf(m.got), on = +kitOf(s.cur)[q.slot] === q.n; C.toast(`${q.p.name.toUpperCase()} · ${on ? 'FITTED' : 'FIT IT AT A GUNSMITH\'S BENCH'}`, '#ffb35c'); audio.play('weapon'); }
    if (m.lost) C.toast(`YOU LOST YOUR ${m.lost === 1 ? 'GUN PART' : m.lost + ' GUN PARTS'}`, '#ff8a7a'); return true;
  }
  switch (m.t) {
    case 'kb': b.vx += m.vx; b.vy = Math.max(b.vy, m.vy); b.vz += m.vz; b.grounded = false; s.shake = 1; return true;
    case 'leap': b.vx = m.vx; b.vy = m.vy; b.vz = m.vz; b.grounded = false; OB.leap = { until: performance.now() / 1000 + 1.4 }; audio.play('lurker_atk'); return true;
    case 'ghostwait': OB.ghost = false; s.alive = false; return true;
    case 'ghost': OB.ghost = true; OB.cls = m.cls; b.x = m.x; b.y = m.y; b.z = m.z; b.vx = b.vy = b.vz = 0; if (m.a != null) { s.yaw = m.a; s.pitch = -0.2; } s.alive = true; s.hp = 0; $('h-dead').classList.add('hidden'); C.toast(m.hop ? `NEAR ${m.hop.toUpperCase()}` : `YOU ARE A ${KNAME(m.cls).toUpperCase()} · FLY TO A SPOT AND FIRE TO SPAWN`, '#ff9a7a'); return true;
    case 'materialized': OB.ghost = false; OB.cls = m.cls; s.alive = true; s.hp = m.hp; if (m.x != null) { b.x = m.x; b.y = m.y; b.z = m.z; b.vx = b.vy = b.vz = 0; } if (m.a != null) s.yaw = m.a; $('h-dead').classList.add('hidden'); audio.play(m.cls === 'common' ? 'snarl' : m.cls); if (m.body) C.toast('YOU ARE ONE OF THE HORDE UNTIL YOUR SPECIAL IS READY', '#d8c9a0'); if (m.forced) C.banner('YOU ARE THE BRUTE', '#ff7a5a', 2000); return true;
    case 'nospawn': OB.nospawn = m.why; OB.nospawnAt = performance.now() / 1000; return true;
  }
  return false;
}

// ------------------------------------------------------------------ snapshots
export function onSnapshot(s) {
  const t = performance.now() / 1000;
  if (s.ob) { for (const [id, x, y, z, k] of s.ob.ai || []) if (!OB.falls.has(id)) setAir(id, x, y, z, k); OB.st = s.ob; syncDyn(s.ob.dyn || ''); syncCars(C.game.map, s.ob.cr); syncAlarms(s.ob.ca); }
  if (s.z != null) {                                                                                     // an empty list means nobody is left, not no news
    const seen = new Set();
    for (const z of unpackEnts(s.z)) {
      const [id, ki, x, y, zz, a, st, hp, pin, rage] = z; seen.add(id);
      let e = OB.ents.get(id);
      if (!e) { e = { id, k: KIND_IDS[ki], rx: x, ry: y, rz: zz, ra: a, walk: Math.random() * 6, speed: 0, seed: (id * 0.6180339) % 1, born: t, pc: {}, vis: true, visAt: 0 }; OB.ents.set(id, e); }
      if (Math.hypot(x - e.rx, zz - e.rz) > 8) { e.rx = x; e.ry = y; e.rz = zz; }
      e.tx = x; e.ty = y; e.tz = zz; e.ta = a; e.st = st; e.hp = hp; e.pin = pin; e.hot = e.k === 'weeper' && rage > 9; e.rage = e.hot ? (rage - 10) * 1.8 : rage; e.seenAt = t;
    }
    for (const id of [...OB.ents.keys()]) if (!seen.has(id)) OB.ents.delete(id);
  }
  const live = new Set();
  for (const q of s.oj || []) { live.add(q[0]); let o = OB.oj.get(q[0]); if (!o) { o = { id: q[0], k: q[1], rx: q[2], ry: q[3], rz: q[4] }; OB.oj.set(q[0], o); } o.tx = q[2]; o.ty = q[3]; o.tz = q[4]; }
  for (const id of [...OB.oj.keys()]) if (!live.has(id)) OB.oj.delete(id);
  OB.ar = s.ar || [];
  const mine = s.p.find(e => e.i === C.game.myId);
  if (mine && mine.o) {
    const o = mine.o, prev = OB.me;
    OB.me = o;
    if (S().team === 1) { OB.cls = o.cl >= 0 ? KIND_IDS[o.cl] : OB.cls; if (o.st === ST.GHOST) OB.ghost = true; else if (mine.al) OB.ghost = false; }
    if (prev && prev.st !== o.st && o.st === ST.DOWN) C.banner('INCAPACITATED', '#ff5050', 1600);
  }
}

/** A Brute coming down on its fists, then its feet: you hear it, and the picture gives a little each time, less the further off it is. */
function tread(o, x, y, z, turns, speed) {
  const n = Math.floor(turns * 2); if (o.trod == null || Math.abs(n - o.trod) > 3) { o.trod = n; return; } if (n === o.trod) return; o.trod = n;
  const s = S(), d = Math.hypot(x - s.body.x, z - s.body.z, (y - s.body.y) * 2), k = clamp(1 - d / 24, 0, 1) * Math.min(1, speed / 5) * (n % 2 ? 0.75 : 1); if (k <= 0) return;
  audio.play('thud', C.spatial(x, y, z, 0.5 + k * 0.7)); if (d < 20) C.spark([x, y + 0.05, z], 3, [0.34, 0.31, 0.27], 1.6);
  if (!settings.access.reduceShake && s.alive) { s.shake = Math.max(s.shake, 0.12 + 0.42 * k * k); s.landDip = Math.max(s.landDip, 0.034 * k * k); }
}

export function update(dt, t) {
  const k = 1 - Math.exp(-dt * 12);
  for (const e of OB.ents.values()) {
    const ox = e.rx, oz = e.rz;
    e.rx = lerp(e.rx, e.tx, k); e.ry = lerp(e.ry, e.ty, k); e.rz = lerp(e.rz, e.tz, k); e.ra += angDiff(e.ra, e.ta) * k;
    const sp = Math.hypot(e.rx - ox, e.rz - oz) / Math.max(dt, 1e-3);
    e.pvx = lerp(e.pvx || 0, (e.rx - ox) / Math.max(dt, 1e-3), 0.3); e.pvz = lerp(e.pvz || 0, (e.rz - oz) / Math.max(dt, 1e-3), 0.3); if (e.k === 'brute') { if (e.hopped && e.st !== 14) { e.trod = null; tread(e, e.rx, e.ry, e.rz, 0, 6); tread(e, e.rx, e.ry, e.rz, 0.5, 9); } e.hopped = e.st === 14; }
    if (e.k !== 'common') trackHop(e, e.ry, t, dt, e.st === 14);
    e.speed = lerp(e.speed, sp, 1 - Math.exp(-dt * 6)); e.walk += e.speed * dt * 1.3;
    if (e.k === 'brute') { const up = e.st === 2 || e.st === 3 || e.st === 8 && t - (OB.winds.get(e.id) ?? -9) > 0.38 ? 1 : 0; e.rear = (e.rear ?? up) + clamp(up - (e.rear ?? up), -dt * 2.6, dt * 4); if (e.st < 2 && e.speed > 1) tread(e, e.rx, e.ry, e.rz, apeTurns(e), e.speed); }
  }
  for (const p of S().players.values()) if (p.team === 1 && p.o) { if (p.al && !p.o.gh) { const was = p.hopping; trackHop(p, p.ry, t, dt); if (was && !p.hopping && KIND_IDS[p.o.cl] === 'brute') { p.trod = null; tread(p, p.rx, p.ry, p.rz, 0, 6); tread(p, p.rx, p.ry, p.rz, 0.5, 9); } } else p.hopping = false; }      // the specials people play jump the same way
  for (const p of S().players.values()) if (p.team === 1 && p.al && p.o && KIND_IDS[p.o.cl] === 'brute' && p.speed > 1) tread(p, p.rx, p.ry, p.rz, apeTurns({ walk: p.walk, seed: (p.id * 0.37) % 1 }), p.speed);
  for (const e of OB.ents.values()) { if (e.k === 'brute') e.swat = t - (OB.swat.get(e.id) ?? -9); if ((e.k === 'lurker' || e.k === 'tether') && e.st === 5 && e.pin) tearing(e, e.k, e.pin, t); }
  screamTick(heldNow(), OB.cries, t, audio.play, C.spatial);
  for (const p of S().players.values()) if (p.team === 1 && p.o && p.o.pv) tearing(p, KIND_IDS[p.o.cl], p.o.pv, t);
  if (OB.heli && (t - OB.heli.t0) * HELI.speed > HELI.reach * 2 + 25) OB.heli = null;
  for (const [id, f] of OB.falls) {                                                                      // under a small parachute, then a red flare beside it for half a minute
    const p = C.game.map.pickups[id], k = (t - f.t0) / HELI.fall; if (!p || k > 16 || k > 1.2 && S().pk[id] !== '1') { OB.falls.delete(id); if (p) p.y = f.y; continue; } p.y = f.y + (HELI.height - 1.5) * Math.max(0, 1 - k);
    if (k >= 1 && !f.hit) { f.hit = true; audio.play('thud', C.spatial(f.x, f.y, f.z, 0.7)); C.spark([f.x, f.y + 0.1, f.z], 10, [0.5, 0.46, 0.4], 3); } if (t > (f.puff || 0)) { f.puff = t + 0.12; C.gore.smoke(f.x + 0.35, p.y + 0.15, f.z, t, [0.34, 0.045, 0.035]); }
  }
  for (const o of OB.oj.values()) { o.rx = lerp(o.rx, o.tx, k * 1.5); o.ry = lerp(o.ry, o.ty, k * 1.5); o.rz = lerp(o.rz, o.tz, k * 1.5); }
  for (let i = OB.corpses.length - 1; i >= 0; i--) if (t - OB.corpses[i].t0 > 13.5) OB.corpses.splice(i, 1);
  const set = C.game.map && C.game.map.safe, shut = new Set((OB.dynKey || '').split(','));
  if (set) for (const d of set) { const v = OB.doorK.get(d.id) ?? (shut.has(d.id) ? 0 : 1); OB.doorK.set(d.id, clamp(v + (shut.has(d.id) ? -1 : 1) * dt * 3.2, 0, 1)); }
  for (const c of (C.game.map && C.game.map.closets) || []) {                                                        // the bars of the rescue rooms
    const shutNow = shut.has(c.door), by = [...S().players.values()].find(p => p.o && p.o.ud === c.door); let q = OB.bars.get(c.door); if (!q) OB.bars.set(c.door, q = { k: shutNow ? 0 : 1, open: shutNow ? 0 : 1 });
    const was = q.k; q.k = !shutNow ? Math.min(1, q.k + dt * 2.5) : by ? Math.min(0.995, Math.max(q.k, q.k + (by.o.u / 100 - q.k) * Math.min(1, dt * 16))) : Math.max(0, q.k - dt * 4); if (shutNow) q.open = 0; else if (q.k > 0.86) q.open = Math.min(1, q.open + dt * 1.9);
    for (const [at, n, v] of [[0.14, 'barslide', 0.8], [0.46, 'barslide', 1], [0.97, 'bardrop', 1]]) if (was < at && q.k >= at) audio.play(n, C.spatial(c.out.x, (c.y || 0) + 1, c.out.z, v));
  }
  ambientAudio(t);
}

// ------------------------------------------------------------------ events
export function onEvent(ev) {
  const t = performance.now() / 1000, s = S(), sp = (x, y, z, v = 1) => C.spatial(x, y, z, v), myId = C.game.myId;
  const ent = (id) => OB.ents.get(id) || (() => { const p = s.players.get(id); return p ? { rx: p.rx, ry: p.ry, rz: p.rz, k: p.o && p.o.cl >= 0 ? KIND_IDS[p.o.cl] : 'common' } : null; })();
  switch (ev.e) {
    case 'zd': {
      const e = OB.ents.get(ev.i), p = s.players.get(ev.i);
      const yaw = e ? e.ra : p ? p.ra : 0;
      OB.corpses.push({ k: KIND_IDS[ev.k] || 'common', x: ev.x, y: ev.y, z: ev.z, yaw, seed: e ? e.seed : 0.5, t0: t, hs: ev.hs, fire: ev.w === 1, bid: ev.w === 1 || e && e.lit ? ev.i : undefined, fz: e && e.fz || null, out: t + 3.5 + Math.random() * 4, rag: ev.k !== KIND_IDS.indexOf('spider') ? newRag({ pose: e && e.pc && e.pc.p && t - (e.visT || 0) < 0.5 ? e.pc.p : null, v: e ? [e.pvx || 0, 0, e.pvz || 0] : [0, 0, 0], h: ev.h, hs: ev.hs, fire: ev.w === 1, k: KIND_IDS[ev.k] || 'common', boxes: C.game.map.boxes, x: ev.x, y: ev.y, z: ev.z, t }) : null });
      if (OB.corpses.length > 70) OB.corpses.shift();
      OB.ents.delete(ev.i);
      C.spark([ev.x, ev.y + (ev.hs ? 1.55 : 1.1), ev.z], ev.hs ? 14 : 7, [0.5, 0.04, 0.04], ev.hs ? 4 : 3);
      if (!isCommon(KIND_IDS[ev.k])) audio.play('sdie', sp(ev.x, ev.y, ev.z, 1));
      else if (Math.random() < 0.35) audio.play('zdie', sp(ev.x, ev.y, ev.z, 0.7));
      return true;
    }
    case 'horde': OB.hordeAt = t; audio.play(ev.big ? 'hordebig' : 'horde', { ...sp(ev.x, 1, ev.z, 1.5), occ: 0.25 }); if (ev.big) audio.play('stinghorde', { vol: 0.8 }); if (s.team === 0) C.toast(ev.big ? 'THE HORDE IS COMING!' : 'INFECTED INCOMING', '#ff8a5a'); return true;
    case 'brute': { const k = ev.k || 'brute'; OB.bruteOn = true; audio.play(k + '_atk'); audio.play('sting', { delay: 0.2 }); C.banner(k === 'spider' ? 'SPIDER!' : 'BRUTE!', INF[k].color, 1800); return true; }
    case 'web': { const e = ent(ev.i); voice(ev.i, 'spider', e, 1.4); return true; }
    case 'webhit': C.spark([ev.x, ev.y, ev.z], 14, [0.8, 0.82, 0.78], 3); audio.play('bile', sp(ev.x, ev.y, ev.z, 0.7)); OB.splats.push({ x: ev.x, y: ev.y, z: ev.z, t, v: ev.v }); if (OB.splats.length > 12) OB.splats.shift(); return true;
    case 'rage': { const e = ent(ev.i); audio.play('weeperrage', e ? sp(e.rx, e.ry, e.rz, 1.5) : {}); audio.play('sting', { vol: 0.9 }); C.toast('YOU STARTLED THE WEEPER', '#ffb3c7'); return true; }
    case 'spawnz': { const k = KIND_IDS[ev.k]; if (k && !isCommon(k) && k !== 'weeper' && k !== 'brute' && k !== 'spider' && k !== 'crawler') OB.cueAt[k] = t + 2 + Math.random() * 3; return true; }
    case 'pin': {
      const v = s.players.get(ev.v), who = ev.v === myId ? 'YOU ARE' : who1(v, 'SOMEONE') + ' IS';
      voice(ev.a, { tongue: 'tether', carry: 'rammer', grab: 'crawler', web: 'spider' }[ev.k] || 'lurker', v, 1.3);
      if (ev.v === myId || s.team === 1 && ev.a === myId) C.toast(`${who} ${{ tongue: 'TETHERED', carry: 'BEING CARRIED OFF', grab: 'GRABBED BY A CRAWLER', web: 'STUCK IN A WEB' }[ev.k] || 'PINNED'}! ${ev.v === myId ? 'WAIT FOR HELP' : ev.k === 'carry' ? 'SHOOT IT, SHOVING WON\'T WORK' : ev.k === 'web' ? 'SHOVE THEM FREE OR SHOOT THE SPIDER' : 'SHOVE OR SHOOT IT OFF'}`, '#ff6a6a');
      if (ev.k === 'tongue') { OB.tongues.set(ev.a, ev.v); OB.did.set(ev.a, { k: 'tongue', t0: t }); }
      return true;
    }
    case 'unpin': OB.tongues.delete(ev.a); OB.licks.delete(ev.a); if (ev.v === myId) C.toast('FREED', '#8f8'); return true;
    case 'tongue': OB.did.set(ev.i, { k: 'tongue', t0: t }); if (ev.hit) OB.tongues.set(ev.i, ev.hit); else OB.whip = { a: ev.i, end: ev.end, t }; voice(ev.i, 'tether', ent(ev.i), 1.2); return true;
    case 'down': { const v = s.players.get(ev.id); audio.play('downed', v ? sp(v.rx, v.ry, v.rz, 1.2) : {}); if (ev.id !== myId && s.team === 0) C.toast(`${who1(v)} IS DOWN!`, '#ff5050'); return true; }
    case 'revived': if (ev.id === myId) { C.toast(ev.bw ? 'REVIVED · ONE MORE AND YOU ARE DEAD' : 'REVIVED', ev.bw ? '#ddd' : '#8f8'); } audio.play('pickup'); return true;
    case 'healed': if (ev.id === myId) C.toast('HEALED', '#8f8'); audio.play('heal', ev.id === myId ? {} : { vol: 0.4 }); return true;
    case 'pills': if (ev.id === myId) C.toast('+50 TEMPORARY HEALTH', '#7dffb0'); audio.play('pills', ev.id === myId ? {} : { vol: 0.4 }); return true;
    case 'usestart': if (ev.v === myId && ev.id !== myId) C.toast(`${who1(s.players.get(ev.id))} IS REVIVING YOU`, '#8ef'); return true;
    case 'usecancel': return true;
    case 'limb': { const me = ev.id === myId, n = ev.k === LIMB.arm ? 'ARM' : 'LEG', p = s.players.get(ev.id); audio.play('bonebreak', me ? {} : p ? sp(p.rx, p.ry + 1, p.rz, 1) : {}); if (me) { C.toast(`YOUR ${n} IS BROKEN · A MEDKIT MENDS IT`, '#ff6a5a'); s.shake = 1; } else if (s.team === 0) C.toast(`${who1(p)} HAS A BROKEN ${n}`, '#ff9a7a'); return true; }
    case 'biled': if (ev.id === myId) { OB.bileT = t; audio.play('bile'); } return true;
    case 'vomit': { OB.did.set(ev.i, { k: 'vomit', t0: t }); const e = ent(ev.i); OB.vomits.push({ x: ev.x, y: ev.y, z: ev.z, a: ev.a, t }); voice(ev.i, 'bloater', e, 1.2); return true; }
    case 'pop': {                                                          // nothing is left of him but what flies
      C.gore.burst(ev.x, ev.y + 0.1, ev.z, t); audio.play('pop', sp(ev.x, ev.y, ev.z, 1.5)); for (let i = OB.corpses.length - 1; i >= 0; i--) { const c = OB.corpses[i]; if (c.k === 'bloater' && Math.hypot(c.x - ev.x, c.z - ev.z) < 1.5) OB.corpses.splice(i, 1); }
      const d = Math.hypot(ev.x - s.body.x, ev.z - s.body.z); if (d < 11) s.shake = Math.min(1, s.shake + 0.75 * (1 - d / 11)); return true;
    }
    case 'spit': { OB.did.set(ev.i, { k: 'spit', t0: t }); const e = ent(ev.i); voice(ev.i, 'spitter', e, 1.2); return true; }
    case 'zi': for (const [id, a, y, sd, f] of ev.l) { const e = OB.ents.get(id); if (!e) continue; const o = e.hit, left = o ? o.f * Math.exp(-(t - o.t0) * 5) * 0.5 : 0; e.hit = { t0: t, a: a / 100, y: y / 100, s: sd / 100, f: Math.min(6, f / 10 + left) }; if (e.pc) e.pc.n = 0; } return true;                    // the body gives where it was hit
    case 'blaze': addBlaze(ev.i, ev.c, t - (ev.age || 0), ev.d, ev.o); return true;
    case 'smoke': audio.play('exthiss', sp(ev.x, ev.y + 1, ev.z, 1.3)); return true;
    case 'gobhit': if (!ev.s) C.gore.puddle(ev.x, ev.y, ev.z, t); audio.play('bile', sp(ev.x, ev.y, ev.z, 0.45)); return true;
    case 'throwup': { const p = s.players.get(ev.id); if (ev.id === myId) { if (t - (s.throwAt ?? -9) > THROW.total) s.throwAt = t; s.throwK = ev.k; } else if (p) { p.throwAt = t; p.throwK = ev.k; } return true; }
    case 'acid': audio.play('acid', sp(ev.x, ev.y, ev.z, 1)); return true;
    case 'windup': case 'rock': { (ev.e === 'windup' ? OB.winds : OB.threw).set(ev.i, t); const e = ent(ev.i); if (ev.e === 'windup' && e && e.k !== 'spider') voice(ev.i, 'brute', e, 1.4); if (ev.e === 'rock') audio.play('throw', e ? sp(e.rx, e.ry, e.rz, 1.5) : {}); return true; }
    case 'rockhit': C.spark([ev.x, ev.y, ev.z], 24, [0.55, 0.52, 0.48], 7); audio.play('boom', sp(ev.x, ev.y, ev.z, 0.8)); s.shake = Math.min(1, s.shake + 0.5); return true;
    case 'punch': { const plain = struck(ev.i, t, 'brute'); if (plain) { OB.swat.set(ev.i, t); audio.play('swipe', { ...sp(ev.x, ev.y, ev.z, 1.5), rate: 0.6 }); } } voice(ev.i, 'brute', ent(ev.i), 1.2); audio.play('hit_brute', sp(ev.x, ev.y, ev.z, 1.4)); flesh(ev.v, 1); C.spark([ev.x, ev.y, ev.z], 10, [0.8, 0.75, 0.7], 5); OB.lastAtk.set(ev.i, t); return true;
    case 'claw': { const e = ent(ev.i), k = e && (e.k || e.o && KIND_IDS[e.o.cl]), plain = struck(ev.i, t, k); if (e && voiced(k)) voice(ev.i, k, e, 0.75); if (e && plain && k !== 'brute') audio.play('swipe', { ...sp(e.rx, e.ry + 1, e.rz, 1.2), rate: SWING[k] || 1 }); else if (e && (voiced(k) || k === 'weeper') && k !== 'brute') audio.play('hit_' + k, sp(e.rx, e.ry + 1, e.rz, 1.1)); else if (e && Math.random() < 0.6) audio.play('claw', sp(e.rx, e.ry, e.rz, 0.6)); if (ev.v) flesh(ev.v, k && k !== 'common' ? 1 : 0.7); } return true;
    case 'flesh': flesh(ev.v, 1); if (ev.w) { const v = s.players.get(ev.v); if (v) audio.play('thud', sp(ev.v === myId ? s.body.x : v.rx, v.ry + 1, ev.v === myId ? s.body.z : v.rz, 1)); } return true;
    case 'pound': { OB.pounds.set(ev.i, t); const e = ent(ev.i); if (e) audio.play('hit_rammer', sp(e.rx, e.ry + 0.4, e.rz, 1.5)); flesh(ev.v, 1); if (ev.v === myId) s.shake = Math.min(1, s.shake + 0.55); return true; }
    case 'ram': struck(ev.i, t, 'rammer', true); audio.play('ram', sp(ev.x, ev.y, ev.z, 1.5)); flesh(ev.v, 1); C.spark([ev.x, ev.y, ev.z], 14, [0.7, 0.68, 0.62], 6); return true;
    case 'flung': if (ev.v === myId) { s.shake = Math.min(1, s.shake + 0.8); if (ev.k !== 'car') C.toast(ev.k === 'vanguard' ? 'LAUNCHED' : 'KNOCKED DOWN', '#ff8a6a'); } return true;
    case 'carhit': { OB.swat.set(ev.i, t); voice(ev.i, 'brute', ent(ev.i), 1.3); audio.play('carhit', sp(ev.x, ev.y, ev.z, 1.6)); C.spark([ev.x, ev.y, ev.z], 34, [1, 0.72, 0.35], 9); const d = Math.hypot(ev.x - s.body.x, ev.z - s.body.z); if (d < 26) s.shake = Math.min(1, s.shake + 0.7 * (1 - d / 26)); return true; }
    case 'caralarm': { const p = s.players.get(ev.by); C.banner('CAR ALARM! THEY HEARD THAT', '#ffb45a', 2600); if (p) C.toast(ev.by === myId ? 'You set off a car alarm' : `${p.name} set off a car alarm`, '#ffb45a'); return true; }
    case 'carwall': audio.play('carwall', sp(ev.x, ev.y, ev.z, 1.3)); C.spark([ev.x, ev.y, ev.z], 16, [1, 0.7, 0.35], 6); return true;
    case 'cargone': audio.play('carhit', sp(ev.x, ev.y, ev.z, 1)); C.spark([ev.x, ev.y, ev.z], 60, [0.35, 0.33, 0.3], 9); return true;
    case 'pounce': { const e = ent(ev.i); voice(ev.i, 'lurker', e, 1.4); return true; }
    case 'block': C.spark([ev.x, ev.y, ev.z], 4, [0.78, 0.7, 0.5], 3.5); audio.play('block', sp(ev.x, ev.y, ev.z, 0.9)); return true;
    case 'bash': { struck(ev.i, t, 'vanguard', true); voice(ev.i, 'vanguard', ent(ev.i), 1.2); audio.play('bash', sp(ev.x, ev.y, ev.z, 1.4)); audio.play('hit_vanguard', sp(ev.x, ev.y, ev.z, 1.2)); return true; }
    case 'heli': OB.heli = { ...ev, t0: t }; return true;
    case 'airdrop': OB.falls.set(ev.id, { ...ev, t0: t }); setAir(ev.id, ev.x, ev.y, ev.z, ev.k); if (s.team === 0) C.toast('THE HELICOPTER DROPPED SOMETHING · LOOK FOR RED SMOKE', '#ff9a7a'); return true;
    case 'charge': { const e = ent(ev.i); voice(ev.i, 'rammer', e, 1.6); return true; }
    case 'slam': C.spark([ev.x, ev.y, ev.z], 18, [0.6, 0.56, 0.5], 6); audio.play('punch', sp(ev.x, ev.y, ev.z, 1.6)); { const d = Math.hypot(ev.x - s.body.x, ev.z - s.body.z); if (d < 9) s.shake = Math.min(1, s.shake + 0.7 * (1 - d / 9)); } return true;
    case 'swing': { const p = s.players.get(ev.id); if (p) { p.swingAt = t; p.swingN = (p.swingN || 0) + 1; } if (ev.id !== myId && p) audio.play('melee', sp(p.rx, p.ry, p.rz, 0.6)); return true; }
    case 'smack': {
      const W = MELEE[ev.w], mine = ev.id === myId; ev.p.forEach((q, i) => { if (q[3] === 1) { C.spark(q, 5, [0.32, 0.02, 0.02], 3); if (i < 3) C.flesh(q, t); } else C.spark(q, 7, q[3] === 2 ? [0.8, 0.75, 0.6] : [1, 0.8, 0.45], 3.5); });
      if (!ev.p.length) return true; const q = ev.p[0], bone = q[3] !== 1; audio.play(bone ? 'tink' : 'meleehit', mine ? { vol: 1 } : sp(q[0], q[1], q[2], 0.8)); if (mine) { s.shake = Math.min(1, s.shake + (W && W.rate < 1 ? 0.35 : 0.12)); } return true;
    }
    case 'reload': { const p = s.players.get(ev.id); if (p && ev.id !== myId) { p.rlAt = t; p.rlDur = ev.d; } return true; }
    case 'shove': { const p = s.players.get(ev.id); if (p) p.meleeAt = t; if (ev.id === myId) s.meleeAt = t; audio.play(ev.hit ? 'meleehit' : 'melee', ev.id === myId ? { vol: 0.8 } : (p ? sp(p.rx, p.ry, p.rz, 0.6) : {})); return true; }
    case 'alarm': audio.play('alarm'); return true;
    case 'radio': audio.play('radio'); C.banner(`YOU CALLED ${finaleOf(ev.n).leaves || 'THE BOAT'} · HOLD OUT`, '#9fd', 2600); return true;
    case 'switch': audio.play('radio'); return true;
    case 'rescue': audio.play('rescue'); return true;
    case 'banner': C.banner(ev.msg, '#ffd9a0', 2600); return true;
    case 'door': audio.play('door'); return true;
    case 'closet': return true;
    case 'sdoor': { const d = (C.game.map.safe || []).find(q => q.id === ev.id); audio.play('door', d ? sp(d.x, 1.2, d.z, 1.2) : {}); if (!ev.by && ev.open && s.team === 0) C.toast('THEY BROKE THE DOOR OPEN', '#ff6a5a'); return true; }
    case 'slock': { const d = (C.game.map.safe || []).find(q => q.id === ev.id); audio.play('lock', d ? sp(d.x, 1.2, d.z, 1) : {}); if (ev.by === myId) C.toast(ev.on ? 'DOOR LOCKED' : 'DOOR UNLOCKED', ev.on ? '#ff9a7a' : '#8f8'); return true; }
    case 'bang': { const d = (C.game.map.safe || []).find(q => q.id === ev.id); audio.play('thud', d ? sp(d.x, 1.2, d.z, 1.3) : {}); return true; }
    case 'doorno': C.toast(ev.why, '#ffb36a'); return true;
    case 'rescued': if (ev.id === myId) C.toast('RESCUED!', '#8f8'); else C.toast(`${who1(s.players.get(ev.id))} WAS RESCUED`, '#8f8'); return true;
    case 'oil': audio.play('molotov', sp(ev.x, ev.y, ev.z, 1.2)); C.spark([ev.x, ev.y, ev.z], 26, [1, 0.5, 0.15], 9); return true;
    case 'extb': {
      audio.play('exthiss', sp(ev.x, ev.y, ev.z, 1.5)); C.spark([ev.x, ev.y, ev.z], 10, [0.8, 0.1, 0.08], 6);
      for (let i = 0; i < 34; i++) { const a = Math.random() * 6.283, v = 2 + Math.random() * 13; C.gore.mist(ev.cx + Math.cos(a) * 0.3, 0.7 + Math.random() * 0.8, ev.cz + Math.sin(a) * 0.3, t, [Math.cos(a) * v, Math.random() * 2.2, Math.sin(a) * v]); }
      return true;
    }
    case 'tflip': { flips.set(ev.id, { t, up: ev.up }); const p = C.game.map.props.find(q => q.id === ev.id); audio.play('tableflip', p ? sp(p.door.x, 0.6, p.door.z, 1.1) : {}); if (p) C.spark([p.door.x, 0.2, p.door.z], 8, [0.5, 0.44, 0.36], 3); return true; }
    case 'thit': { const p = C.game.map.props.find(q => q.id === ev.id); audio.play('tablehit', p ? sp(p.door.x, 0.6, p.door.z, 1) : {}); if (p) C.spark([p.door.x, 0.8, p.door.z], 3, [0.5, 0.36, 0.2], 3); return true; }
    case 'tbreak': { const p = C.game.map.props.find(q => q.id === ev.id); audio.play('tablebreak', p ? sp(p.door.x, 0.6, p.door.z, 1.3) : {}); if (p) { C.spark([p.door.x, 0.7, p.door.z], 34, [0.5, 0.36, 0.2], 6); if (s.team === 0 && Math.hypot(p.door.x - s.body.x, p.door.z - s.body.z) < 25) C.toast('THEY SMASHED THROUGH THE TABLE', '#ff9a6a'); } return true; }
    case 'fire': audio.play('molotov', sp(ev.x, ev.y, ev.z, 1)); return true;
    case 'splash': audio.play('bile', sp(ev.x, ev.y, ev.z, 0.8)); return true;
    case 'throwi': { if (ev.id !== myId) { const p = s.players.get(ev.id); if (p) audio.play('throw', sp(p.rx, p.ry, p.rz, 0.6)); } else audio.play('throw', { vol: 0.8 }); return true; }
    case 'pkk': s.pkKinds[ev.id] = ev.k; return true;
    case 'alert': if (Math.random() < 0.3) { const e = OB.ents.get(ev.i); if (e) audio.play('groan', sp(e.rx, e.ry, e.rz, 0.8)); } return true;
    case 'chapter': {
      const vs = C.game.mode === 'versus';
      OB.chapterMsg = { ok: !!ev.ok, final: !!ev.final, t, score: ev.score, made: ev.made || [] };
      audio.play(ev.ok ? 'win' : 'lost');
      return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------ local control
/** Movement options for this frame (speed, locked while pinned/down/busy, ballistic Lurker leap). */
export function moveOpts(t, want, dt) {
  const o = myO(), s = S();
  if (s.team === 1) {
    const I = INF[OB.cls] || INF.common, ghost = OB.ghost;
    return { fly: ghost, speed: ghost ? 9 : I.speed, lock: !ghost && !!o.lk, air: !!(OB.leap && t < OB.leap.until), wall: !ghost && !o.lk, jumpV: ghost ? 9 : OB.cls === 'lurker' ? 9.5 : P.jump, crouchSpeed: OB.cls === 'lurker' ? 4.5 : 3 };
  }
  const hp = s.hp + (o.tp || 0);
  // sprint: five seconds' worth of stamina, back after a breather; run it dry and it takes a second's worth to go again
  if (OB.stam <= 0) OB.winded = true; else if (OB.stam >= SURV.staminaMin) OB.winded = false;
  const lame = o.lb & LIMB.leg, go = !!want && !lame && !o.lk && !OB.winded && OB.stam > 0 && o.st === ST.OK; OB.sprinting = go;
  if (go) { OB.stam = Math.max(0, OB.stam - dt); OB.stamAt = t; } else if (t - OB.stamAt > SURV.staminaWait) OB.stam = Math.min(SURV.stamina, OB.stam + dt * SURV.stamina / SURV.staminaBack);
  return { speed: (hp < SURV.limpBelow ? SURV.limp : SURV.run) * (lame ? LIMB.leg_speed : 1) * weapon(s.cur).move * (go ? SURV.sprint : 1), sprinting: go, lock: !!o.lk, crouchSpeed: SURV.walkCrouch };
}
/** Follow the server position while locked (pinned, downed, being dragged, reviving). */
export function followServer(dt) {
  const p = me(), b = S().body; if (!p) return;
  const k = 1 - Math.exp(-dt * 10);
  b.x = lerp(b.x, p.tx, k); b.y = lerp(b.y, p.ty, k); b.z = lerp(b.z, p.tz, k); b.vx = b.vy = b.vz = 0;
}
export function canFire() {
  const o = myO(), s = S();
  if (s.team === 1) return false;
  if (o.st === ST.PINNED || o.st === ST.DEAD || o.fl) return false;
  if (performance.now() / 1000 - (s.throwAt ?? -9) < THROW.total * 0.92) return false;                          // one hand is busy
  if (o.u != null) return false;
  return true;
}
export function forcedWeapon() { const o = myO(); return o.st === ST.DOWN ? Object.keys(S().inv).find(isSide) || 'pistol' : null; }
export const isDown = () => myO().st === ST.DOWN;
export const isGhost = () => active() && S().team === 1 && OB.ghost;
export const eyeHeight = () => { if (S().team === 1) { const c = OB.cls; return c === 'brute' ? 1.95 : c === 'lurker' ? 0.95 : c === 'bloater' ? 1.55 : c === 'tether' ? 1.85 : c === 'rammer' ? 1.75 : c === 'vanguard' ? 1.88 : c === 'crawler' ? 0.42 : 1.6; } return isDown() ? 0.55 : null; };

/** Outbreak keys: use, heal, pills, throw (survivors); claw, ability, spawn (infected). */
export function actions(t, ctl, eye) {
  const s = S(), o = myO(), b = s.body;
  if (!ctl) { if (OB.useHeld) { C.send({ t: 'use', h: 0 }); OB.useHeld = false; } if (OB.healHeld) { C.send({ t: 'heal', h: 0 }); OB.healHeld = false; } return; }
  if (s.team === 1) {
    if (OB.ghost) { if (actionPressed('fire')) C.send({ t: 'spawnme' }); if (actionPressed('use')) { C.send({ t: 'use', h: 1 }); C.send({ t: 'use', h: 0 }); } return; }
    if (!s.alive) return;
    if (actionDown('fire') && t >= (OB.clawCd || 0)) { OB.clawCd = t + (INF[OB.cls] || INF.common).hitEvery; C.send({ t: 'melee' }); OB.swingAt = t; OB.swingN = (OB.swingN || 0) + 1; }
    if (o.bd) { if (actionPressed('use')) { C.send({ t: 'use', h: 1 }); C.send({ t: 'use', h: 0 }); } return; }      // steering a common: no ability, use = take the special once it is ready
    if (actionPressed('ads') || actionPressed('use')) C.send({ t: 'ab', d: dirFromAngles(s.yaw, s.pitch) });
    return;
  }
  if (!s.alive) return;
  const useD = actionDown('use'); if (useD !== OB.useHeld) { OB.useHeld = useD; C.send({ t: 'use', h: useD ? 1 : 0 }); }
  const healD = actionDown('heal'); if (healD !== OB.healHeld) { OB.healHeld = healD; C.send({ t: 'heal', h: healD ? 1 : 0 }); }
  if (actionPressed('light')) { OB.light = !OB.light; audio.play('empty', { gain: 0.5 }); if (OB.light) C.toast('FLASHLIGHT ON', '#ffe9b0'); else C.toast(`FLASHLIGHT OFF${keyHint('light') ? ` · ${keyHint('light')} TO TURN ON` : ''}`, '#8a8f98'); }
  if (actionPressed('beam')) { if (!weapon(s.cur).laser) C.toast('NO LASER ON THIS GUN · FIND ONE AND FIT IT AT A BENCH', '#8a8f98'); else { OB.beam = !OB.beam; audio.play('empty', { gain: 0.4 }); C.toast(OB.beam ? 'LASER ON' : 'LASER OFF', OB.beam ? '#ff9a8a' : '#8a8f98'); } }
  if (actionPressed('pills')) C.send({ t: 'pills' });
  if (actionPressed('throwi') && (o.it || '').match(/[pmb]$/) && o.st === ST.OK && t - (s.throwAt ?? -9) > THROW.total) { C.send({ t: 'throwi', o: eye, d: dirFromAngles(s.yaw, s.pitch) }); s.throwAt = t; s.throwK = { p: 'pipe', m: 'molotov', b: 'bile' }[o.it.slice(-1)]; }
}

// ------------------------------------------------------------------ lights
const LAMP = 1.1;                      // lamps and flashlights: 10% brighter than before, against darker surroundings
/** Who is on fire, the living and the bodies: a corpse goes on burning for some seconds and stays charred. */
function tendFires(t) {
  let n = 0; for (const e of OB.ents.values()) { e.lit = e.k === 'weeper' ? !!e.hot : !!(e.rage & 4); if (e.lit) n++; if (e.lit || e.fz) tendAlight(e.id, e, e.lit, t); }
  for (const c of OB.corpses) if (c.bid !== undefined) { const on = t < c.out; if (on) n++; tendAlight(c.bid, c, on, t); } OB.hotN = n;
}
export function extraLights(cam, t) {
  const out = [], s = S(); if (third()) { const b = S().body, a = S().yaw + (S().outA || 0); out.push({ x: b.x + Math.sin(a) * 1.3, y: b.y + 2.3, z: b.z + Math.cos(a) * 1.3, r: 7.5, c: [0.95, 0.84, 0.68] }); }               // so that you can see what is being done to you
  if (OB.heli) { const q = heliBeam(OB.heli, t, s.body); if (Math.hypot(q.at[0] - cam.x, q.at[2] - cam.z) < 34) out.push({ x: q.o[0], y: q.o[1], z: q.o[2], r: 44, c: [3.0, 3.15, 3.5], dir: q.dir, cone: 0.965 }); }
  for (const f of OB.falls.values()) if (Math.hypot(f.x - cam.x, f.z - cam.z) < 26 && out.length < 2) { const k = 0.8 + 0.2 * Math.sin(t * 17 + f.x); out.push({ x: f.x + 0.35, y: C.game.map.pickups[f.id].y + 0.35, z: f.z, r: 8, c: [1.25 * k, 0.16 * k, 0.09 * k] }); }
  if (s.team === 0 && s.alive && OB.light) { const f = dirFromAngles(s.yaw, s.pitch), L = (weapon(s.cur).light || 1) * LAMP; out.push({ x: cam.x + Math.cos(s.yaw) * 0.25, y: cam.y - 0.12, z: cam.z - Math.sin(s.yaw) * 0.25, r: 28 * (L > LAMP ? 1.35 : 1), c: [1.35 * L, 1.28 * L, 1.1 * L], dir: f, cone: L > LAMP ? 0.8 : 0.87 }); }
  if (isGhost()) out.push({ x: cam.x, y: cam.y + 0.6, z: cam.z, r: 26, c: [0.62, 0.5, 0.46] });                                        // a ghost sees in the dark, so it can pick its spot; nobody else sees this light
  const mates = [...s.players.values()].filter(p => p.id !== C.game.myId && p.al && p.team === 0).sort((a, b) => Math.hypot(a.rx - cam.x, a.rz - cam.z) - Math.hypot(b.rx - cam.x, b.rz - cam.z)).slice(0, 2);
  for (const p of mates) { if (p.o && p.o.nl) continue; const f = dirFromAngles(p.ra, p.rp || 0); out.push({ x: p.rx + f[0] * 0.4, y: p.ry + 1.45, z: p.rz + f[2] * 0.4, r: 24, c: [1.3 * LAMP, 1.25 * LAMP, 1.1 * LAMP], dir: f, cone: 0.86 }); }
  if (out.length < 5) out.push(...carLights(C.game.map, cam, t, Math.min(2, 5 - out.length)));
  if (out.length < 5) out.push(...beaconLights(C.game.map, cam, t, 5 - out.length > 1 ? 2 : 1));
  for (const a of OB.ar) if (a[1] === 'acid' && out.length < 5 && Math.hypot(a[2] - cam.x, a[4] - cam.z) < 26) { const k = Math.min(1, a[6]) * (0.85 + 0.15 * Math.sin(t * 6 + a[0])); out.push({ x: a[2], y: a[3] + 0.5, z: a[4], r: 6, c: [0.30 * k, 0.52 * k, 0.05 * k] }); }
  for (const a of OB.ar) if (a[1] === 'fire' && out.length < 5) { const l = fireLight(a, t); if (l) out.push(l); }
  tendFires(t); if (out.length < 5) out.push(...alightLights([...[...OB.ents.values()].map(e => [e.id, (e.fx = e.rx, e.fy = e.ry, e.fz0 = e.rz, e)]), ...OB.corpses.filter(c => c.bid !== undefined).map(c => [c.bid, (c.fx = c.x, c.fy = c.y - 0.6, c.fz0 = c.z, c)])], cam, t, out, 5 - out.length));
  for (const q of OB.oj.values()) if (q.k === 'molotov' && out.length < 5) out.push({ x: q.rx, y: q.ry, z: q.rz, r: 5, c: [1.1, 0.5, 0.14] });
  return out;
}

// ------------------------------------------------------------------ rendering
/** What its special attack has it doing: { k, age } for a couple of seconds after the event (client/manners.js). */
function doing(id, t) { const d = OB.did.get(id); if (!d) return null; const age = t - d.t0; if (age > 2 && d.k !== 'tongue') { OB.did.delete(id); return null; } return { k: d.k, age }; }
/** Is the one on the end of this Tether's tongue within reach of its claws? */
function nearVictim(a, id) { const v = id && S().players.get(id); if (!v) return false; const me = id === C.game.myId, d = Math.hypot((me ? S().body.x : v.rx) - a.rx, (me ? S().body.z : v.rz) - a.rz); return d < 1.7; }
function entFromPlayer(p, t) {
  const low = p.o.pv && S().players.get(p.o.pv), ly = low && low.o && low.o.ly;
  return { id: p.id, k: KIND_IDS[p.o.cl] || 'lurker', rx: p.rx, ry: p.ry, rz: p.rz, ra: ly ?? p.ra, st: p.o.ch ? (p.o.ch === 1 ? 12 : 11) : p.o.pv ? 5 : p.o.li ? 10 : p.hopping ? 14 : (p.speed > 1 ? 1 : 0), hop: p.hop, landAt: p.landAt, walk: p.walk, speed: p.speed, seed: (p.id * 0.37) % 1, atk: OB.lastAtk.get(p.id) || -9, atkN: OB.blows.get(p.id) || 0, plain: OB.plain.has(p.id), did: doing(p.id, t), wind: t - (OB.winds.get(p.id) ?? -9), threw: t - (OB.threw.get(p.id) ?? -9), near: !!p.o.pv && nearVictim(p, p.o.pv), pound: p.o.pv && !p.o.ch ? poundAge(p.id, t) : null, pin: p.o.pv || 0 };
}
/** A faint yellow glow in front of each pair of eyes that is turned towards you. */
function eyes(R, p, e, cam, d) {
  if (!p || !p.head || d > 34 || !p.look) return; const f = p.look, h = p.head, v = [cam.x - h[0], cam.y - h[1], cam.z - h[2]], l = Math.hypot(...v) || 1, k = (v[0] * f[0] + v[1] * f[1] + v[2] * f[2]) / l; if (k < 0.15) return;
  const r = 0.028 + d * 0.0026, a = Math.min(1, (k - 0.15) * 1.8) * (e.k === 'weeper' && e.st === 6 ? 0.14 : 0.42) * Math.min(1, 0.35 + d / 10); for (const c of p.eyes) R.haze(c[0] + v[0] / l * 0.05, c[1] + v[1] / l * 0.05, c[2] + v[2] / l * 0.05, r, [1.0, 0.56, 0.03], a);
}
/** Every tongue that is out: wound round somebody, or shot past them. */
function drawTongues(R, t) {
  const s = S(), from = (id) => { const m = MOUTHS.get(id), a = OB.ents.get(id) || s.players.get(id); if (!a) return null; const f = [-Math.sin(a.ra), 0, -Math.cos(a.ra)]; return m && Math.hypot(m[0] - a.rx, m[2] - a.rz) < 1.2 ? m : [a.rx + f[0] * 0.2, a.ry + 1.75, a.rz + f[2] * 0.2, ...f]; };
  for (const [aid, vid] of OB.tongues) {
    const m = from(aid), v = s.players.get(vid); if (!m || !v) continue; if (!OB.licks.has(aid)) OB.licks.set(aid, t); const me = vid === C.game.myId, held = OB.pinned.has(vid) && (!me || third());
    drawTongue(R, aid, m.slice(0, 3), m.slice(3), held ? vid : null, [me ? s.body.x : v.rx, (me ? s.body.y : v.ry) + 1.2, me ? s.body.z : v.rz], t - OB.licks.get(aid), t);
  }
  const w = OB.whip, m = w && t - w.t < 0.35 && from(w.a); if (m) drawTongue(R, 'w' + w.a, m.slice(0, 3), m.slice(3), null, w.end, t - w.t < 0.17 ? t - w.t : Math.max(0.003, (0.35 - (t - w.t)) * 0.83), t);
}
export function drawWorld(R, t, cam) {
  drawBenches(R, cam);
  const s = S(), map = C.game.map, fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), heat = s.team === 0 && s.alive && s.adsT > 0.6 && !!weapon(s.cur).thermal; let shown = 0;
  R.style({ outline: 0.004, rim: 0.3 });
  const heads = []; for (const p of s.players.values()) { const me = p.id === C.game.myId; if (p.team === 0 && (me ? s.alive : p.al) && !(p.o && p.o.st === ST.CLOSET)) heads.push(me ? [s.body.x, s.body.y + 1.6, s.body.z] : [p.rx, p.ry + (p.crouch ? 1.1 : 1.6), p.rz]); }
  for (const e of OB.ents.values()) {
    const dx = e.rx - cam.x, dz = e.rz - cam.z, d = Math.hypot(dx, dz);
    if (d > 3 && (dx * fx + dz * fz) / d < 0.15) continue;
    if (d > 62) continue;
    if (t > e.visAt) { e.visAt = t + 0.12 + e.seed * 0.1; e.vis = d < 7 || seen(cam, e, d); if (e.vis) e.visT = t; }                                              // the ones behind walls cost nothing
    if (!e.vis && t - (e.visT || 0) > 0.35) continue;
    if (d < 20) { e.look = null; let b = 196; for (const h of heads) { const q = (h[0] - e.rx) ** 2 + (h[2] - e.rz) ** 2; if (q < b) { b = q; e.look = h; } } }                 // their eyes are on the nearest of you (client/life.js)
    e.atk = OB.lastAtk.get(e.id) || -9; e.atkN = OB.blows.get(e.id) || 0; e.plain = OB.plain.has(e.id); if (e.k === 'tether') e.near = nearVictim(e, e.pin); e.did = doing(e.id, t); if (e.k === 'brute') { e.wind = t - (OB.winds.get(e.id) ?? -9); e.threw = t - (OB.threw.get(e.id) ?? -9); } if (e.k === 'rammer') e.pound = e.st === 5 && e.pin ? poundAge(e.id, t) : null;
    eyes(R, drawInfected(R, e, t, { batch: true, heat }), e, cam, d); shown++;
  }
  for (const p of s.players.values()) {
    if (p.team !== 1 || !p.o || p.id === C.game.myId) continue;
    const ghost = p.o.st === ST.GHOST;
    if (!p.al && !ghost) continue;
    if (ghost && s.team !== 1) continue;
    drawInfected(R, entFromPlayer(p, t), t, { ghost });
  }
  if (window.__obShow) window.__T = t; if (window.__obShow) for (const e of window.__obShow) { if (e.corpse) drawCorpse(R, { ...e, t0: t - (e.age || 3) }, t); else e.hd = drawInfected(R, { walk: t * 1.5, speed: e.st === 1 ? 5 : 0, ...e, atk: e.atk != null ? t - e.atk : -9 }, t, { ghost: e.ghost, batch: true, heat }); if (!e.corpse) eyes(R, e.hd, e, cam, Math.hypot(e.rx - cam.x, e.rz - cam.z)); }   // test hook: a lineup
  R.style({ outline: 0, rim: 0.2 });
  if (settings.gfx.quality !== 'low' || shown < 40) for (const b of bodiesOf(C.game.map)) {                                          // the dead who were here before you
    const dx = b.rx - cam.x, dz = b.rz - cam.z, d = Math.hypot(dx, dz); if (d > 44 || shown > 235 || d > 3 && (dx * fx + dz * fz) / d < 0.15) continue;
    if (t > b.visAt) { b.visAt = t + 0.25 + b.seed * 0.2; b.vis = d < 8 || seen(cam, b, d); } if (b.vis) { drawBody(R, b, t); shown++; }
  }
  if (OB.heli) drawHeli(R, OB.heli, t);
  for (const f of OB.falls.values()) { const p = C.game.map.pickups[f.id], up = t - f.t0 < HELI.fall; if (up) { R.sphere(f.x, p.y + 1.5, f.z, 0.62, 0.3, 0.62, [0.5, 0.47, 0.4], 0.05); for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) R.tube(f.x + a * 0.4, p.y + 1.45, f.z + b * 0.4, f.x, p.y + 0.35, f.z, 0.006, 0.006, [0.3, 0.3, 0.28], 0); } R.rbox(f.x + 0.35, p.y + 0.05, f.z, 0.05, 0.05, 0.16, 0.6, 0, [0.8, 0.1, 0.06], 0.02, 1); }
  for (const c of OB.corpses) if (Math.hypot(c.x - cam.x, c.z - cam.z) < 50 && ((c.x - cam.x) * fx + (c.z - cam.z) * fz) > -3) drawCorpse(R, c, t);
  OB.shown = shown; OB.calls = R.flushCrowd(); drawTongues(R, t);
  // thrown things in flight
  for (const o of OB.oj.values()) {
    if (o.k === 'rock') R.rbox(o.rx, o.ry, o.rz, 0.7, 0.55, 0.6, t * 5, t * 3, [0.5, 0.48, 0.45], 0.12);
    else if (o.k === 'web') { const v = [o.rx - (o.px ?? o.rx), o.ry - (o.py ?? o.ry), o.rz - (o.pz ?? o.rz)], l = Math.hypot(...v) || 1; R.sphere(o.rx, o.ry, o.rz, 0.15, 0.13, 0.15, [0.78, 0.80, 0.74], 0.12, 1, 0.5); for (let i = 0; i < 5; i++) { const a = i * 1.26 + t * 9; R.tube(o.rx, o.ry, o.rz, o.rx - v[0] / l * 0.8 + Math.cos(a) * 0.22, o.ry - v[1] / l * 0.8 + Math.sin(a) * 0.22, o.rz - v[2] / l * 0.8 + Math.sin(a * 1.7) * 0.2, 0.012, 0.004, [0.8, 0.82, 0.76], 0.1); } o.px = o.rx; o.py = o.ry; o.pz = o.rz; }
    else if (o.k === 'gob') { const l = 0.1; R.sphere(o.rx, o.ry, o.rz, 0.12, l, 0.12, [0.25, 0.27, 0.05], 0, 1, 0.9); if (t > (o.drip || 0)) { o.drip = t + 0.035; C.gore.drip(o.rx, o.ry, o.rz, t); } }
    else if (o.k === 'glob') R.sphere(o.rx, o.ry, o.rz, 0.16, 0.16, 0.16, [0.55, 1, 0.2], 0.9);
    else { o.t0 ??= t; const vx = o.tx - (o.sx ??= o.tx), vz = o.tz - (o.sz ??= o.tz); drawThrowable(R, o.k, [o.rx, o.ry, o.rz], o.M = tumble(R, vx || 0.01, vz || 0.01, t - o.t0, o.id), t); }
  }
  for (const a of OB.ar) if (a[1] === 'pipe') drawObItem(R, 'pipe', a[2], a[3] + 0.05, a[4], 0, t);
  // closed dynamic pieces, the alarm panel, the radio
  if (map && map.props) drawUsables(R, map, OB.st, cam, t);
  if (window.__gunAt) { const q = window.__gunAt; drawGunModel(R, q.id, q.at, Array.from(R.rotate(q.yaw || 0, q.pitch || 0, q.roll || 0)), { kit: q.kit || null, kick: q.kick || 0, lod: q.lod || 0 }); }                                 // test hook: a gun in the air
  if (window.__glb) for (const q of window.__glb) if (q.g && q.rifle && GUNS[q.rifle].meta) {                                              // test hook: a .glb character that holds one of our guns and aims
    const gun = GUNS[q.rifle], m = gun.meta, H = handMeta('grip'), C = handMeta('cup'), y = q.yaw / 2, M = mat.trs(q.at, [0, Math.sin(y), 0, Math.cos(y)], [1, 1, 1]), I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), got = drawGunHands(null, gun, { dry: true, body: true, M: [1, 0, 0, 0, 1, 0, 0, 0, 1], P: (a, b, c) => [a, b, c] });
    const p = R.glb.rifleman(q.g, { ...q, t, grip: got.w1, guard: got.w2 }); if (!p) continue; R.glb.draw(q.g, { ...q, world: p.world }); const G = mat.mul(M, p.gun), rot = [0, 1, 2, 4, 5, 6, 8, 9, 10].map(i => G[i]), o = [G[12], G[13], G[14]], P = (a, b, c) => [0, 1, 2].map(r => o[r] + rot[r] * a + rot[3 + r] * b + rot[6 + r] * c);
    drawGunModel(R, q.rifle, o, rot, {}); drawGunHands(R, gun, { body: true, M: rot, P, skin: [0.73, 0.56, 0.45], glove: [0.15, 0.145, 0.13] });
  } else if (q.g) R.glb.draw(q.g, { ...q, t });                                            // test hook: any .glb, anywhere
  drawCars(R, map, cam, Math.min(0.1, Math.max(0, t - (OB.carT || t))), t); for (const q of alarmCars(map, cam, t)) { if (!q.on || q.d > 90) continue; const n = Math.floor(t * 1.9 + q.L.i * 0.3); if (q.L.beat !== n) { q.L.beat = n; audio.play(n & 1 ? 'hornlo' : 'hornhi', C.spatial(q.p.x, q.p.y + 0.8, q.p.z, 2.2)); } } OB.carT = t;
  if (map && map.dyn) for (const d of map.dyn) { if (d.kind === 'oil' || d.kind === 'table' || d.kind === 'tableup') continue; if (d.kind === 'safedoor') { const q = map.safe.find(x => x.id === d.id), z = roomOf(map, q), b = d.box, ax = b.x1 - b.x0 > b.z1 - b.z0; drawDyn(R, { ...d, open: OB.doorK.get(d.id) ?? 0, locked: ((OB.st || {}).lk || '').split(',').includes(d.id), into: Math.sign(ax ? (z.z0 + z.z1) / 2 - q.z : (z.x0 + z.x1) / 2 - q.x) || 1 }, t); } else if (d.kind === 'closet') { if (Math.hypot(d.box.x0 - cam.x, d.box.z0 - cam.z) < 60) { const q = OB.bars.get(d.id) || { k: 0, open: 0 }, c = map.closets.find(c => c.door === d.id), b = d.box; drawDyn(R, { ...d, bar: q.k, open: q.open, out: c ? Math.sign(b.x1 - b.x0 > b.z1 - b.z0 ? c.out.z - (b.z0 + b.z1) / 2 : c.out.x - (b.x0 + b.x1) / 2) || 1 : 1 }, t); } } else if (map.boxes.includes(d.box)) drawDyn(R, d, t); }
  const st = OB.st || {};
  if (map && map.crescendos) map.crescendos.forEach((c, i) => {
    const a = (st.al || [])[i] || [0, 0, '', 0], near = (q) => Math.hypot(q.x - cam.x, q.z - cam.z) < 50, on = (k) => a[0] === 2 || a[2].includes(k);
    if (near(c)) drawPanel(R, c, 'panel', a[0] === 1 && !on(0) ? 0 : a[0], t); (c.sw || []).forEach((w, k) => { if (near(w)) drawPanel(R, w, 'panel', on(k + 1) ? 2 : 0, t); }); if (c.off && near(c.off)) drawPanel(R, c.off, 'panel', a[3] ? 1 : 2, t);
  });
  if (map && map.finale) (map.finales || [map.finale]).forEach((f, i) => { if (Math.hypot(f.radio.x - cam.x, f.radio.z - cam.z) < 50) drawPanel(R, f.radio, 'radio', st.fn > 0 && (!map.finales || i === st.fw) ? 1 : 0, t); });
  if (map && map.finales && st.fn === 3 && map.finales[st.fw].kind === 'heli') { const z = map.finales[st.fw].box, e = OB.lift ||= { land: true, x: (z.x0 + z.x1) / 2, z: (z.z0 + z.z1) / 2 + 1, y: (z.y || 0) + (z.pad ?? 1.2), a: 0, t0: t }; drawHeli(R, e, t); } else OB.lift = null;
  R.style();
}
/** Can any part of it be seen from the camera? Head, chest and either side. */
function seen(cam, e, d) {
  const h = e.k === 'brute' ? 2.9 : e.k === 'crawler' ? 0.5 : e.k === 'spider' ? 1.0 : 1.7, px = -(e.rz - cam.z) / d * 0.45, pz = (e.rx - cam.x) / d * 0.45;
  for (const [x, y, z] of [[0, h, 0], [px, h * 0.7, pz], [-px, h * 0.7, -pz], [0, 0.3, 0]]) { const v = [e.rx + x - cam.x, e.ry + y - cam.y, e.rz + z - cam.z], l = Math.hypot(...v); if (!raycast(C.game.map.boxes, [cam.x, cam.y, cam.z], [v[0] / l, v[1] / l, v[2] / l], l)) return true; }
  return false;
}
/** Outlines that follow the body: your team (blue, red when they need help, white when the next fall kills them) or, for the infected, the survivors. Faint in the open, clear through walls. */
export function outlines(t) {
  const s = S(), out = []; if (s.team !== 0 && s.team !== 1) return out;
  for (const p of s.players.values()) {
    if (p.id === C.game.myId || !p.o || p.team !== 0 || !(p.al || p.o.st === ST.DOWN) || p.o.st === ST.DEAD) continue;
    const need = p.o.st === ST.DOWN || p.o.st === ST.PINNED, col = s.team === 1 ? (p.o.st === ST.DOWN ? [1, 0.8, 0.2] : [1, 0.25, 0.18]) : need ? [1, 0.28, 0.24] : p.o.bw ? [0.92, 0.92, 0.92] : [0.42, 0.85, 1];
    const far = Math.hypot(p.rx - s.body.x, p.rz - s.body.z), fade = clamp(((s.team === 1 || need ? 70 : 28) - far) / 10, 0, 1); if (!fade) continue;                      // the line has a fixed width: far away a whole person would shrink to a glowing ring in mid air
    if (t > (p.losAt || 0)) { p.losAt = t + 0.15; p.los = C.los(p.rx, p.ry + 1.2, p.rz); }
    out.push({ tag: p.id, col, a: fade * (need ? 0.75 + 0.25 * Math.sin(t * 7) : s.team === 1 ? 0.9 : p.los ? clamp(far / 22, 0.1, 0.4) : 0.95) });
  }
  return out;
}
/** A Spitter's pool: it spreads, seethes and spits, smokes, and dries to a scorched stain. Its first and last second are the only times it is safe-looking, so the edge you see is the edge that burns. */
const POOL_AT = new Map();
function acidPool(R, a, t, cam) {
  const [id, , x, y, z, r, left] = a; let p = POOL_AT.get(id); if (!p) { if (POOL_AT.size > 24) POOL_AT.clear(); POOL_AT.set(id, p = { t, s: (id * 0.6180339) % 1, next: t, spit: t + 0.2 }); }
  const age = t - p.t, grow = 1 - Math.exp(-age * 5.5), dry = clamp(1 - left / 1.3, 0, 1), W = r * 1.24; R.card(9, [x, y + 0.022, z], [W, 0, 0], [0, 0, W], [grow, dry, 0, dry > 0.8 ? (1 - dry) * 5 : 1], p.s);
  if (Math.hypot(x - cam.x, z - cam.z) > 34) return;
  for (let i = 0; i < 11; i++) {                                                                                              // blisters that swell, shine and burst
    const c = (t * (0.5 + 0.09 * i % 0.4) + i * 0.37 + p.s) , n = Math.floor(c), f = c - n, q = Math.sin(n * 91.7 + i * 47.3 + p.s * 13) * 43758.5, q2 = Math.sin(n * 37.1 + i * 71.9) * 24634.6, an = (q - Math.floor(q)) * 6.283, rr = Math.sqrt(q2 - Math.floor(q2)) * r * 0.72 * grow, s = (0.035 + 0.075 * ((i * 7) % 5) / 5) * Math.sqrt(f) * (1 - dry); if (s < 0.01) continue;
    R.sphere(x + Math.cos(an) * rr, y + 0.02 + s * 0.25, z + Math.sin(an) * rr, s, s * 0.8, s, [0.20, 0.30, 0.04], 0.12, 0.8, 1.4); R.sphere(x + Math.cos(an) * rr - s * 0.3, y + 0.02 + s * 0.85, z + Math.sin(an) * rr - s * 0.25, s * 0.16, s * 0.1, s * 0.16, [0.85, 0.95, 0.6], 0.9, 0.7);
  }
  if (t > p.next && dry < 0.7) { p.next = t + 0.13; const an = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * r * 0.75 * grow; C.gore.fume(x + Math.cos(an) * rr, y + 0.06, z + Math.sin(an) * rr, t); if (Math.random() < 0.45) C.gore.spit(x + Math.cos(an) * rr, y + 0.05, z + Math.sin(an) * rr, t); }
}
export function drawTransparent(R, t, cam) {
  const s = S();
  // laser sight: a dot where the gun points
  if (s.team === 0 && s.alive && OB.beam && weapon(s.cur).laser && !(s.sprintT > 0.4)) {
    const f = dirFromAngles(s.yaw, s.pitch), o = [cam.x, cam.y, cam.z], h = raycast(C.game.map.boxes, o, f, 45); let T = h ? h.t : 45;
    for (const e of OB.ents.values()) { const dx = e.rx - o[0], dz = e.rz - o[2], k = dx * f[0] + dz * f[2]; if (k > 0.5 && k < T && Math.hypot(dx - f[0] * k, dz - f[2] * k) < 0.32) { const y = o[1] + f[1] * k; if (y > e.ry && y < e.ry + 1.8) T = k - 0.25; } }
    if (T < 44.9) { const r = 0.006 + T * 0.0016, c = weapon(s.cur).laser, q = [o[0] + f[0] * (T - 0.02), o[1] + f[1] * (T - 0.02), o[2] + f[2] * (T - 0.02)]; R.sphere(...q, r, r, r, c, 1, 1); R.sphere(...q, r * 2.6, r * 2.6, r * 2.6, c, 1, 0.22); }
  }
  if (OB.heli) { const q = heliBeam(OB.heli, t, s.body); for (let i = 1; i <= 14; i++) { const k = i / 14; R.tube(q.o[0], q.o[1], q.o[2], q.at[0], q.at[1], q.at[2], 0.16 * k, q.r * k, [0.72, 0.80, 0.95], 0, 1, 0.021 * (1.25 - 0.8 * k)); } R.haze(...q.o, 2.6, [0.8, 0.88, 1.0], 0.6); }
  drawBeacons(R, C.game.map, cam, t, C.gore.smoke);
  for (const f of OB.falls.values()) R.haze(f.x + 0.35, C.game.map.pickups[f.id].y + 0.2, f.z, 1.7, [1.0, 0.12, 0.06], 0.4);
  // soft contact shadows, so the horde stands on the ground instead of floating over it
  const BR = { common: 0.5, lurker: 0.62, tether: 0.5, bloater: 0.85, spitter: 0.48, brute: 1.38, spider: 1.5, weeper: 0.55, rammer: 0.75, vanguard: 0.95, crawler: 0 };
  for (const e of window.__obShow ? [...OB.ents.values(), ...window.__obShow.filter(x => !x.corpse)] : OB.ents.values()) if (e.st !== 4 && Math.hypot(e.rx - cam.x, e.rz - cam.z) < 32 && e.vis !== false && e.st !== 13) { const d = Math.hypot(e.rx - cam.x, e.rz - cam.z), n = d < 8 ? 6 : d < 16 ? 3 : 1; for (let i = 0; i < n; i++) R.blob(e.rx, e.ry + i * 0.002, e.rz, (BR[e.k] || 0.5) * (1.15 - i * 1.02 / n - (n < 6 ? 0.2 : 0)), 0.6 / n * (n < 6 ? 0.8 : 1)); }
  for (const a of OB.ar) {
    const [, k, x, y, z, r, left] = a;
    if (k === 'acid') acidPool(R, a, t, cam);
    if (k === 'mist') { const q = OB.mistAt ||= new Map(); if (t > (q.get(a[0]) || 0)) { q.set(a[0], t + 0.1); if (left > 1) for (let i = 0; i < 3; i++) { const an = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * r * 0.85; C.gore.mist(x + Math.cos(an) * rr, 0.3 + Math.random() * 0.7, z + Math.sin(an) * rr, t); } } }
    if (k === 'bile') R.sphere(x, y + 0.04, z, 1.6, 0.04, 1.6, [0.55, 0.62, 0.15], 0.3, 0.5);
    if (k === 'pipe') R.sphere(x, y + 0.12, z, 0.25 + Math.sin(t * (6 + (6 - left) * 3)) * 0.05, 0.25, 0.25, [1, 0.2, 0.1], 1, Math.sin(t * (6 + (6 - left) * 3)) > 0 ? 0.5 : 0.1);
  }
  drawBlaze(R, OB.ar, t, cam); OB.blind = drawSmoke(R, OB.ar, t, cam);
  { const N = OB.hotN || 1; for (const e of OB.ents.values()) if (e.fz && e.vis !== false) drawAlight(R, e.id, e, t, cam, (INF[e.k] || INF.common).r / INF.common.r, N); for (const c of OB.corpses) if (c.fz && c.bid !== undefined) drawAlight(R, c.bid, c, t, cam, (INF[c.k] || INF.common).r / INF.common.r, N); }
  for (const o of OB.oj.values()) if (o.k === 'molotov' && o.M) { const q = [o.rx + o.M[3] * 0.19, o.ry + o.M[4] * 0.19, o.rz + o.M[5] * 0.19]; R.flame(q[0], q[1] - 0.05, q[2], 0.2, 0.34, 0.3, 1); R.haze(...q, 0.45, [1, 0.45, 0.1], 0.35); }
  // webs: whoever is stuck stands in a tangle of strands tied to the ground and the nearest walls, with a sheet of it round the legs
  for (const e of OB.ents.values()) { if (e.k !== 'spider' || !e.pin) continue; const v = s.players.get(e.pin); if (!v) continue; const me = e.pin === C.game.myId; web(R, me ? s.body.x : v.rx, me ? s.body.y : v.ry, me ? s.body.z : v.rz, e.pin, t, me); }
  for (let i = OB.splats.length - 1; i >= 0; i--) { const q = OB.splats[i], age = t - q.t; if (age > 8) { OB.splats.splice(i, 1); continue; } if (q.v) continue; for (let k = 0; k < 9; k++) { const a = k * 0.7 + q.x, l = (0.25 + ((k * 7) % 5) * 0.09) * Math.min(1, age * 9); R.tube(q.x, q.y, q.z, q.x + Math.cos(a) * l, q.y + Math.sin(a * 1.3) * l * 0.7, q.z + Math.sin(a) * l, 0.018, 0.004, [0.74, 0.76, 0.70], 0.1, 0, Math.min(1, (8 - age) / 2) * 0.8); } }
  for (const aid of OB.tongues.keys()) { const v = s.players.get(OB.tongues.get(aid)); drawSlime(R, aid, v ? v.ry : 0, t); } if (OB.whip && t - OB.whip.t < 0.35) drawSlime(R, 'w' + OB.whip.a, OB.whip.end[1] - 2, t);
  for (let i = OB.vomits.length - 1; i >= 0; i--) {
    const v = OB.vomits[i], age = t - v.t; if (age > 1.2) { OB.vomits.splice(i, 1); continue; }
    const fx = -Math.sin(v.a), fz = -Math.cos(v.a);
    if (age < 0.55 && t > (v.next || 0)) { v.next = t + 0.03; C.gore.stream(v.x, v.y + 1.45, v.z, v.a, t); }
  }
  // Weeper rage glow
  for (const e of OB.ents.values()) if (e.k === 'weeper' && e.st === 6 && e.rage > 1) R.sphere(e.rx, e.ry + 0.7, e.rz, 0.9, 0.8, 0.9, [1, 0.25, 0.3], 1, e.rage / 9 * 0.25);
}

const strands = new Map();
function web(R, x, y, z, id, t, me) {
  let q = strands.get(id); if (!q || Math.hypot(q.x - x, q.z - z) > 0.5) { q = { x, z, t, a: [] }; if (strands.size > 8) strands.clear(); strands.set(id, q);
    for (let i = 0; i < 22; i++) { const an = i * 2.4 + id, up = i % 3 === 0 ? 0.25 : -0.55 - (i % 5) * 0.12, d = [Math.cos(an), up, Math.sin(an)], l = Math.hypot(...d), u = d.map(v => v / l), h = raycast(C.game.map.boxes, [x, y + 0.9, z], u, 3.2); if (h || up < 0) { const T = h ? h.t : Math.min(3, 0.9 / -u[1]); q.a.push([x + u[0] * T, Math.max(y + 0.01, y + 0.9 + u[1] * T), z + u[2] * T, 0.35 + (i % 7) * 0.17]); } } }
  const g = Math.min(1, (t - q.t) * 6), pull = Math.sin(t * 7 + id) * 0.03, W = [0.74, 0.76, 0.70];
  for (const [ax, ay, az, h] of q.a) { const cx = x + (ax - x) * 0.09 + pull, cz = z + (az - z) * 0.09, ex = cx + (ax - cx) * g, ey = y + h + (ay - y - h) * g, ez = cz + (az - cz) * g, mx = (cx + ex) / 2, mz = (cz + ez) / 2, my = (y + h + ey) / 2 - 0.05; R.tube(cx, y + h, cz, mx, my, mz, 0.014, 0.006, W, 0.1, 0, 0.85); R.tube(mx, my, mz, ex, ey, ez, 0.006, 0.016, W, 0.1, 0, 0.85); }
  for (let i = 0; i < 7; i++) { const h0 = 0.08 + i * 0.13, r = 0.30 - i * 0.012; for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283 + i * 0.4, b = (k + 1) / 9 * 6.283 + i * 0.4; R.tube(x + Math.cos(a) * r, y + h0 + Math.sin(a * 2 + i) * 0.05, z + Math.sin(a) * r, x + Math.cos(b) * r, y + h0 + Math.sin(b * 2 + i) * 0.05, z + Math.sin(b) * r, 0.013, 0.013, W, 0.1, 0, me ? 0.6 : 0.8 * g); } }
}
/** A Lurker's claw coming out of somebody. */
/** Claws going into somebody held: in time with the arms (client/rip.js). */
function tearing(a, k, id, t) { const at = k === 'lurker' ? RIP : k === 'tether' && nearVictim(a, id) ? RAKE : 0; if (!at) return; const n = Math.floor(t * at * 2 - 0.9); if (OB.ripAt.get(a.id) !== n) { OB.ripAt.set(a.id, n); ripped(id, t, k === 'tether' ? 1.15 : 0.35); } }
function ripped(id, t, up = 0.35) { const s = S(), mine = id === C.game.myId, v = s.players.get(id); if (!v) return; const x = mine ? s.body.x : v.rx, y = (mine ? s.body.y : v.ry) + up, z = mine ? s.body.z : v.rz; audio.play('rip', mine ? { vol: 1 } : C.spatial(x, y, z, 1)); C.spark([x, y, z], 9, [0.45, 0.02, 0.02], 4); if (mine) s.shake = Math.min(1, s.shake + 0.22); }
/** One of them has just struck: when, and how many times by now (the next blow comes from the other side). */
/** How deep a swipe of theirs sounds: the heavier, the lower. */
const SWING = { bloater: 0.72, spitter: 1.22, rammer: 0.66, crawler: 1.08, vanguard: 0.74, spider: 1.3 };
/** One of them has hit out. sure: this is its special attack, which always looks like itself. Returns whether it was a plain swipe (client/attacks.js own). */
function struck(id, t, k, sure) { const n = (OB.blows.get(id) || 0) + 1, plain = !sure && !!k && !isCommon(k) && !own(k, n); OB.lastAtk.set(id, t); OB.blows.set(id, n); if (plain) OB.plain.add(id); else OB.plain.delete(id); return plain; }
/** Claws in somebody: everyone near hears it, you hear it in your head; a little blood with it. */
function flesh(id, k) {
  const s = S(), mine = id === C.game.myId, v = s.players.get(id); if (!v) return; const x = mine ? s.body.x : v.rx, y = (mine ? s.body.y : v.ry) + 1.15, z = mine ? s.body.z : v.rz; audio.play('flesh', mine ? { vol: 0.9 * k } : C.spatial(x, y, z, 0.9 * k));
  if (!mine || third()) C.spark([x, y, z], Math.round(7 * k), [0.42, 0.02, 0.02], 3);
}
/** Your own body is seen from behind: pinned by a Lurker, a Tether or a Rammer. */
const OUTSIDE = new Set(['lurker', 'tether', 'rammer']);
export const third = () => { const s = S(), o = OB.me; if (!active() || s.team !== 0 || !s.alive || !o) return false; if (o.uk === 'b') return true; if (o.st !== ST.PINNED) return false; const q = o.pb && (OB.ents.get(o.pb) || s.players.get(o.pb)), k = q && (q.k || q.o && KIND_IDS[q.o.cl]); return OUTSIDE.has(k); };
/** Flat on your back with your own eyes (the Brute, the Vanguard, a car): 0 standing, 1 down. */
export const floored = () => { const o = OB.me; return o && o.fl && !third() ? 1 : 0; };
/** Which infected have a voice of their own: <kind>_idle and <kind>_atk (art/sounds.py). */
const voiced = (k) => k === 'brute' || k === 'spider' || SPECIALS.includes(k), saidAt = new Map();
/** The cry one of them gives as it strikes. Never on top of its own last one. */
function voice(id, k, e, vol) { const t = performance.now() / 1000; if (t < (saidAt.get(id) || 0)) return; saidAt.set(id, t + 1.1); if (saidAt.size > 60) saidAt.clear(); OB.cueAt[id] = t + 3 + Math.random() * 3; audio.play(k + '_atk', e ? C.spatial(e.rx, e.ry + 1.2, e.rz, vol) : {}); }
const kindOf = (q) => q.k || q.o && KIND_IDS[q.o.cl];
/** Who or what has hold of this survivor. */
export const holder = (id) => { for (const e of OB.ents.values()) if (e.pin === id) return e; for (const q of S().players.values()) if (q.o && q.o.pv === id) return q; return null; };
/** Seconds since this Rammer's fists last came down; before the first time, they are on their way up. */
function poundAge(id, t) { if (!OB.pounds.has(id) || t - OB.pounds.get(id) > 3) OB.pounds.set(id, t - INF.rammer.every / 2); return t - OB.pounds.get(id); }
/** Every survivor who is held right now. */
function heldNow() {
  const s = S(), L = []; for (const p of s.players.values()) { if (p.team !== 0 || !p.o || p.o.st !== ST.PINNED) continue; const by = holder(p.id); if (!by) continue; const me = p.id === C.game.myId, x = me ? s.body.x : p.rx, z = me ? s.body.z : p.rz, kind = kindOf(by); L.push({ id: p.id, name: p.name || '', op: OPERATORS[(p.op || 0) % OPERATORS.length].name, x, y: me ? s.body.y : p.ry, z, kind, me, hp: me ? s.hp : p.hp || 0, choked: kind === 'tether' && Math.hypot(by.rx - x, by.rz - z) < 1.9 }); }
  return L;
}
/** What a survivor is looking at besides the way ahead: the nearest thing that means them harm, now and then a friend who is close. */
function noticed(pl, t) {
  let b = 15 * 15, at = null; for (const e of OB.ents.values()) { const q = (e.rx - pl.rx) ** 2 + (e.rz - pl.rz) ** 2; if (q < b && e.vis && Math.abs(e.ry - pl.ry) < 4) { b = q; at = [e.rx, e.ry + 1.5, e.rz]; } } if (at) return at;
  if (Math.sin(t * 0.37 + pl.id * 1.9) < 0.45) return null; const s = S(); b = 25; for (const p of s.players.values()) { if (p.id === pl.id || p.team !== 0) continue; const me = p.id === C.game.myId, x = me ? s.body.x : p.rx, y = me ? s.body.y : p.ry, z = me ? s.body.z : p.rz, q = (x - pl.rx) ** 2 + (z - pl.rz) ** 2; if (q > 0.5 && q < b) { b = q; at = [x, y + 1.6, z]; } } return at;
}
/** Should a survivor be drawn lying on the ground? Returns a pose patch for drawSoldier. */
export function survivorPose(pl, t) {
  if (!pl.o) return null;
  const lowNow = pl.o.st === ST.DOWN || pl.o.st === ST.PINNED || !!pl.o.fl, was0 = OB.upAt.get(pl.id); if (lowNow) OB.upAt.set(pl.id, t); const rise = lowNow || was0 == null ? 0 : Math.max(0, 1 - (t - was0) / 0.55); if (!lowNow && was0 != null && !rise) OB.upAt.delete(pl.id);
  const life = pl.al && pl.o.st === ST.OK ? (pl.hp || 0) + (pl.o.tp || 0) : 100, step = pl.step || track(pl, t, life < 40 || !!(pl.o.lb & LIMB.leg));
  if (pl.o.st === ST.DOWN) { const by = [...S().players.values()].find(q => q.o && q.o.ut === pl.id && q.o.u != null && q.id !== pl.id); return { al: false, deadAt: t - 3, death: { type: 'back', push: [Math.sin(pl.ra), Math.cos(pl.ra)], t0: t - 3, hs: false }, pin: { how: by ? 'helped' : 'down', u: 1, yaw: pl.ra, p: by ? by.o.u / 100 : 0 } }; }
  if (pl.al && pl.o.st === ST.OK && pl.o.u != null && (pl.o.uk === 'r' || pl.o.uk === 'h')) { const q = pl.o.ut !== pl.id && S().players.get(pl.o.ut), d = q ? [q.rx - pl.rx, q.rz - pl.rz] : null, use = OB.uses.get(pl.id) || t; if (!OB.uses.has(pl.id)) OB.uses.set(pl.id, t); return { speed: 0, step, pin: { how: pl.o.uk === 'r' ? 'help' : 'heal', u: t - use, yaw: d && Math.hypot(...d) > 0.1 ? Math.atan2(-d[0], -d[1]) : pl.ra } }; } OB.uses.delete(pl.id);
  if (pl.al && pl.o.st === ST.OK && pl.o.uk === 'b' && OB.bars.has(pl.o.ud)) { const m = C.game.map, c = m.closets.find(c => c.door === pl.o.ud), b = m.dyn.find(d => d.id === c.door).box; return { speed: 0, step, pin: { how: 'bar', u: 1, p: OB.bars.get(c.door).k, yaw: Math.atan2(c.out.x - (b.x0 + b.x1) / 2, c.out.z - (b.z0 + b.z1) / 2) } }; }
  if (pl.o.fl) return { al: false, deadAt: t - 3, death: { type: 'back', push: [Math.sin(pl.id), Math.cos(pl.id)], t0: t - (pl.o.fl === 1 ? 0.45 : 3) } };
  if (pl.o.st !== ST.PINNED) { if (OB.pinned.has(pl.id)) OB.pinned.delete(pl.id); return { step, rise, look: noticed(pl, t) }; }
  const by = holder(pl.id), kind = by && kindOf(by), me = pl.id === C.game.myId, x = me ? S().body.x : pl.rx, z = me ? S().body.z : pl.rz;
  if (kind === 'crawler') return { speed: 0, rp: -0.75, lean: Math.sin(t * 9 + pl.id) * 0.45, crouch: Math.sin(t * 2.3 + pl.id) > 0.75 };
  const rushing = by && (by.st === 11 || by.o && by.o.ch), d = by ? Math.hypot(by.rx - x, by.rz - z) : 0, was = OB.pinned.get(pl.id), how = kind === 'lurker' ? 'rip' : kind === 'rammer' ? (rushing ? 'carry' : 'pummel') : kind === 'tether' ? (d > (was && was.how === 'choke' ? 2.1 : 1.6) ? 'drag' : 'choke') : null;
  if (!how) return null;
  let q = was; if (!q || q.how !== how) OB.pinned.set(pl.id, q = { how, t0: t, yaw: q ? q.yaw : how === 'drag' || how === 'choke' ? Math.atan2(by.rx - x, by.rz - z) : (pl.o.ly ?? by.ra) + Math.PI });
  const want = how === 'drag' || how === 'choke' ? (d > 0.3 ? Math.atan2(by.rx - x, by.rz - z) : q.yaw) : (pl.o.ly ?? by.ra) + Math.PI; q.yaw += angDiff(q.yaw, want) * Math.min(1, Math.max(0, t - (q.at || t)) * 7); q.at = t;       // facing what is on top of you; the tongue has you from behind
  const flat = how === 'rip' || how === 'pummel', old = flat ? { al: false, deadAt: t - 3, death: { type: 'back', push: [Math.sin(pl.id), Math.cos(pl.id)], t0: t - 3 } } : { speed: 0, rp: 0.4, lean: Math.sin(t * 20) * 0.5 };                                     // old: for the plain stand-in figure, until the models are in
  return { ...old, pin: { how, u: t - q.t0, yaw: q.yaw, blow: how === 'pummel' ? poundAge(by.id, t) : null } };
}

export function drawViewmodel(R, t, cam) {
  if (S().team !== 1 || OB.ghost || !S().alive) return false;
  R.beginViewmodel(Math.max(0.6, cam.fov * 0.62 + 0.1));                                          // the claws keep their own, wider lens
  const sw = clamp(1 - (t - (OB.swingAt || -9)) / 0.35, 0, 1), b = S().body;
  drawClaws(R, OB.cls || 'common', t, Math.sin(sw * Math.PI), Math.min(1, Math.hypot(b.vx, b.vz) / 6), OB.swingN % 2 ? -1 : 1);
  R.endViewmodel();
  return true;
}

/** Outline colour of a pickup in reach: what sort of thing it is. Gun parts have one colour for each of the six slots; one you picked at the bench blinks white. */
export const itemColor = (k) => k.startsWith('part') ? (wanted(partOf(k)) && (performance.now() / 1000) % 0.9 < 0.22 ? [1, 1, 1] : SLOT_COLORS[partOf(k).key]) : k === 'medkit' || k === 'pills' ? [0.45, 1, 0.55] : k === 'ammo' ? [1, 0.82, 0.3] : ['pipe', 'molotov', 'bile'].includes(k) ? [1, 0.55, 0.25] : [0.85, 0.93, 1];
/** What you carry, as small pictures (no words): only shown while you have it. */
const svg = (c, d) => `<svg viewBox="0 0 24 24" width="17" height="17" fill="${c}" aria-hidden="true">${d}</svg>`;
const BROKEN = { 1: 'BROKEN ARM', 2: 'BROKEN LEG', 3: 'BROKEN ARM + LEG' };
/** Is this player's own arm broken? */
export const armBroken = () => active() && !!((OB.me || {}).lb & LIMB.arm);
const ICON = {
  kit: svg('#ff5d73', '<path d="M8 6V4h8v2h5v14H3V6zm2 0h4V5.6h-4zM10.7 9v2.7H8v2.6h2.7V17h2.6v-2.7H16v-2.6h-2.7V9z" fill-rule="evenodd"/>'),
  pills: svg('#7dffb0', '<path d="M7 3h10v4H7zM6 8h12v13H6zm2.5 4v5h7v-5z" fill-rule="evenodd"/>'),
  p: svg('#ffb35c', '<path d="M3 9h3v6H3zM18 9h3v6h-3zM7 10h10v4H7zM11 9V5l4-2 .8 1.6L12.8 6v3z"/>'),
  m: svg('#ff7a3b', '<path d="M12 1c1 2 3 3 1.8 5.4H10.4C9.4 4 11.600 3.200 12 1zM10.500 7.500h3V11l2.500 3v9H8v-9l2.500-3z"/>'),
  b: svg('#c8d44a', '<path d="M8 3h8v3H8zM9 7h6v2c3 1 4.500 3 4.500 6.500S17 22 12 22s-7.500-3-7.500-6.500S6 10 9 9z"/>'),
};
/** Which gunsmith's bench you stand at (its number), or -1. */
export const benchNear = (r = 2.1) => { const b = S().body; return (C.game.map.benches || []).findIndex(q => Math.hypot(q.x + q.fx * 0.5 - b.x, q.z + q.fz * 0.5 - b.z) < r && Math.abs(q.y - b.y) < 1); };
export const benchStock = (i) => ((OB.info || {}).stock || [])[i] || [];
/** What lies on a bench: the five melee weapons on the board, a rifle in pieces and this bench's three parts on the mat. */
function drawBenches(R, cam) {
  (C.game.map.benches || []).forEach((q, i) => {
    const d = Math.hypot(q.x - cam.x, q.z - cam.z); if (d > 22 || Math.abs(q.y - cam.y) > 6) return; const f = [q.fx, 0, q.fz], a = [q.fz, 0, -q.fx], at = (u, y, v) => [q.x + a[0] * u + f[0] * v, q.y + y, q.z + a[2] * u + f[2] * v], low = d > 6;      // a: along the bench, to the right as you look at it
    const hang = [-f[0], 0, -f[2], 0, 1, 0, a[0], 0, a[2]];                                          // tip to the left, the landing side down
    const have = Object.keys(S().inv).find(w => MELEE[w]); for (const [id, u, y] of [['sword', 0.34, 1.665], ['bat', 0.24, 1.535], ['sledgehammer', 0.12, 1.375], ['steelpipe', 0.06, 1.185], ['knife', 0.45, 1.185]]) if (id !== have) { const p = at(u, y, -0.285); drawMeleeModel(R, id, p, hang, { low }); }
    if (low) return;
    benchStock(i).forEach((k, n) => { if (hasPart(k)) return; const p = partOf(k), P = at(-0.45 + n * 0.32, 0.945 + ({ scope: 0.004, grip: 0.1, mag: 0.07 }[p.key] ?? 0.02), 0.12), yaw = Math.atan2(f[0], f[2]) + 0.5 - n * 0.4; drawKitPart(R, p.key + '_' + p.p.id, P, Array.from(R.rotate(yaw, 0, 0)), { scale: 1.2 }); });
  });
}
/** A gun part in an open case, so it can be seen from across a room. */
function drawPart(R, kind, x, y, z, spin, d) {
  const q = partOf(kind), rot = Array.from(R.rotate(spin, 0, 0)), at = (a, b, c) => [x + rot[0] * a + rot[3] * b + rot[6] * c, y + rot[1] * a + rot[4] * b + rot[7] * c, z + rot[2] * a + rot[5] * b + rot[8] * c], o = at(0, -0.1, 0);
  R.rbox(o[0], o[1], o[2], 0.24, 0.05, 0.42, spin, 0, [0.055, 0.06, 0.066], 0.012, 0.35); const r = at(0, -0.072, 0); R.rbox(r[0], r[1], r[2], 0.2, 0.02, 0.38, spin, 0, [0.5, 0.46, 0.38], 0.004, 0.1);
  const lid = at(-0.25, -0.112, 0), l2 = at(-0.25, -0.092, 0); R.rbox(lid[0], lid[1], lid[2], 0.24, 0.03, 0.42, spin, 0, [0.055, 0.06, 0.066], 0.012, 0.35); R.rbox(l2[0], l2[1], l2[2], 0.2, 0.012, 0.38, spin, 0, [0.5, 0.46, 0.38], 0.004, 0.1);      // the lid lies open beside it
  drawKitPart(R, q.key + '_' + q.p.id, at(0.01, PARTY[q.key] ?? 0, PARTZ[q.key] ?? 0), rot, { scale: 1.35, low: d > 7 });
}
const PARTY = { scope: -0.05, barrel: -0.025, mag: 0.03, grip: 0.08, stock: 0.01, extra: -0.025 }, PARTZ = { barrel: 0.1, stock: -0.12 };
export function drawPickup(R, kind, x, y, z, spin, t, d = 0) {
  if (kind.startsWith('part')) { drawPart(R, kind, x, y, z, spin, d); return true; }
  return drawObItem(R, kind, x, y + 0.02, z, spin, t); }

// ------------------------------------------------------------------ HUD (canvas)
export function drawHud(h, W, H, t) {
  const s = S(), o = myO(), cx = W / 2, cy = H / 2;
  // bile: a green smear on the screen
  if (o.bl || t - OB.bileT < 1) {
    const a = o.bl ? 0.42 : 0.42 * (1 - (t - OB.bileT));
    const g = h.createRadialGradient(cx, cy, H * 0.1, cx, cy, H * 0.75); g.addColorStop(0, `rgba(120,140,20,${a * 0.5})`); g.addColorStop(1, `rgba(90,110,10,${a})`); h.fillStyle = g; h.fillRect(0, 0, W, H);
    h.fillStyle = `rgba(110,130,25,${a * 0.9})`;
    for (let i = 0; i < 9; i++) { const bx = ((i * 197) % 100) / 100 * W, by = ((i * 389) % 100) / 100 * H, r = 40 + (i * 53) % 90; h.beginPath(); h.ellipse(bx, by + Math.sin(t + i) * 6, r, r * 0.7, i, 0, 7); h.fill(); }
  }
  if (o.st === ST.DOWN) { const g = h.createRadialGradient(cx, cy, H * 0.2, cx, cy, H * 0.8); g.addColorStop(0, 'rgba(120,0,0,0.1)'); g.addColorStop(1, 'rgba(120,0,0,0.55)'); h.fillStyle = g; h.fillRect(0, 0, W, H); }
  if (s.team === 0 && o.bw && o.st === ST.OK) { h.fillStyle = 'rgba(0,0,0,0.16)'; h.fillRect(0, 0, W, H); }   // black and white
  // revive / heal progress ring
  if (o.u != null) {
    h.lineWidth = 7; h.strokeStyle = 'rgba(0,0,0,0.5)'; h.beginPath(); h.arc(cx, cy + 70, 30, 0, 7); h.stroke();
    h.strokeStyle = o.uk === 'h' ? '#ff6b80' : '#7fe0ff'; h.beginPath(); h.arc(cx, cy + 70, 30, -Math.PI / 2, -Math.PI / 2 + o.u / 100 * Math.PI * 2); h.stroke();
    h.font = '700 13px system-ui'; h.textAlign = 'center'; h.fillStyle = '#fff'; h.fillText(o.uk === 'h' ? 'HEALING' : o.uk === 'b' ? 'TAKING THE BAR OFF' : (o.ut === C.game.myId ? 'BEING REVIVED' : 'REVIVING'), cx, cy + 122);
  }
  // being revived by someone else
  const rev = [...s.players.values()].find(p => p.o && p.o.ut === C.game.myId && p.o.u != null && p.id !== C.game.myId);
  if (rev) { h.lineWidth = 7; h.strokeStyle = '#7fe0ff'; h.beginPath(); h.arc(cx, cy + 70, 30, -Math.PI / 2, -Math.PI / 2 + rev.o.u / 100 * Math.PI * 2); h.stroke(); h.font = '700 13px system-ui'; h.textAlign = 'center'; h.fillStyle = '#fff'; h.fillText(`${rev.name.toUpperCase()} IS REVIVING YOU`, cx, cy + 122); }
  // teammate outlines through walls (survivors), survivors for the infected
  for (const p of s.players.values()) {
    if (p.id === C.game.myId || !p.o) continue;
    if (s.team === 0 && p.team === 0 && (p.al || p.o.st === ST.DOWN)) {
      const need = p.o.st === ST.DOWN || p.o.st === ST.PINNED; if (!need) continue;
      const pp = C.project(p.rx, p.ry + 1.0, p.rz); if (!pp) continue; const col = '#ff5050'; h.globalAlpha = 0.95;
      if (need) { const big = p.o.st === ST.PINNED; h.font = `800 ${big ? 15 : 11}px system-ui`; h.textAlign = 'center'; h.fillStyle = col; if (big) { const y = pp.y - 24 + Math.sin(t * 7) * 3; h.beginPath(); h.moveTo(pp.x - 9, y - 9); h.lineTo(pp.x + 9, y - 9); h.lineTo(pp.x, y + 3); h.fill(); } h.fillText(big ? 'PINNED!' : 'HELP!', pp.x, pp.y - (big ? 42 : 30)); }
      h.globalAlpha = 1;
    }
    if (s.team === 1 && p.team === 0 && p.al) {
      const pp = C.project(p.rx, p.ry + 1.0, p.rz); if (!pp) continue;
      h.globalAlpha = 0.85;
      const dn = p.o.st === ST.DOWN, v = clamp(dn ? p.o.dh / SURV.downHp : (p.hp + (p.o.tp || 0)) / 100, 0, 1), hot = S().hitOn === p.id && t - (S().hitMark || -9) < 0.25;                        // their health, so you can see what your hits do
      h.fillStyle = 'rgba(0,0,0,0.65)'; h.fillRect(pp.x - 23, pp.y - 38, 46, 7); h.fillStyle = hot ? '#fff' : dn ? '#ff4040' : v > 0.39 ? '#4cd964' : v > 0.24 ? '#ffb020' : '#ff4040'; h.fillRect(pp.x - 22, pp.y - 37, 44 * v, 5);
      h.globalAlpha = 1;
    }
  }
  // threat sensor: special infected nearby, through walls
  if (s.team === 0 && s.alive && weapon(s.cur).sense) {
    const R0 = weapon(s.cur).sense, mark = (x, y, z, k) => { const d = Math.hypot(x - s.body.x, z - s.body.z), pp = d < R0 && C.project(x, y + 1, z); if (!pp) return; h.strokeStyle = '#ffcf4a'; h.lineWidth = 2; h.beginPath(); h.moveTo(pp.x, pp.y - 11); h.lineTo(pp.x + 9, pp.y); h.lineTo(pp.x, pp.y + 11); h.lineTo(pp.x - 9, pp.y); h.closePath(); h.stroke(); h.font = '700 11px system-ui'; h.textAlign = 'center'; h.fillStyle = '#ffcf4a'; h.fillText(`${KNAME(k).toUpperCase()} ${Math.round(d)}m`, pp.x, pp.y - 17); };
    for (const e of OB.ents.values()) if (!isCommon(e.k) && e.st !== 10) mark(e.rx, e.ry, e.rz, e.k);
    for (const p of s.players.values()) if (p.team === 1 && p.al && p.o && p.o.st !== ST.GHOST && !p.o.bd && p.o.cl >= 0) mark(p.rx, p.ry, p.rz, KIND_IDS[p.o.cl]);
  }
  // locking or unlocking a door
  if (o.dq != null) { h.lineWidth = 7; h.strokeStyle = 'rgba(0,0,0,0.5)'; h.beginPath(); h.arc(cx, cy + 70, 30, 0, 7); h.stroke(); h.strokeStyle = '#ffcf4a'; h.beginPath(); h.arc(cx, cy + 70, 30, -Math.PI / 2, -Math.PI / 2 + o.dq / 100 * Math.PI * 2); h.stroke(); }
  // stamina: under the reticle, only while it matters
  if (s.team === 0 && s.alive && OB.stam < SURV.stamina - 0.02) { const k = OB.stam / SURV.stamina, bw = 120; h.fillStyle = 'rgba(0,0,0,0.5)'; h.fillRect(cx - bw / 2 - 1, H * 0.8 - 1, bw + 2, 7); h.fillStyle = OB.winded ? '#ff5a4a' : k < 0.3 ? '#ffb020' : '#e8f4ff'; h.fillRect(cx - bw / 2, H * 0.8, bw * k, 5); }
  // use prompt
  OB.promptCol = null; const pr = usePrompt();
  if (pr) { h.font = '700 14px system-ui'; h.textAlign = 'center'; h.lineWidth = 4; h.strokeStyle = 'rgba(0,0,0,0.7)'; h.strokeText(pr, cx, cy + 60); h.fillStyle = OB.promptCol || '#fff'; h.fillText(pr, cx, cy + 60); }
  // chapter result
  const cm = OB.chapterMsg;
  if (cm && t - cm.t < 8) {
    const a = Math.min(1, (t - cm.t) * 2);
    h.fillStyle = `rgba(0,0,0,${0.55 * a})`; h.fillRect(0, H * 0.32, W, H * 0.22);
    h.textAlign = 'center'; h.font = '900 44px system-ui'; h.fillStyle = cm.ok ? `rgba(160,255,170,${a})` : `rgba(255,90,90,${a})`;
    const vs = C.game.mode === 'versus';
    h.fillText(cm.ok ? (cm.final ? 'RESCUED' : 'SAFE ROOM REACHED') : (vs ? 'THE SURVIVORS FELL' : 'EVERYONE IS DOWN'), cx, H * 0.43);
    h.font = '600 16px system-ui'; h.fillStyle = `rgba(255,255,255,${a})`;
    h.fillText(vs ? `Survivor score this half: ${cm.score}` : cm.ok ? (cm.final ? 'The campaign is complete.' : 'Next chapter loading…') : 'Restarting the chapter…', cx, H * 0.49);
  }
  if (s.team === 1) drawInfectedHud(h, W, H, t);
}

/** The infected's own reticle: white, red for a moment when a survivor goes down, with the damage of the last hits beside it. */
export function drawClawReticle(h, cx, cy, t, s) {
  if (OB.ghost) return; const kill = t - (s.killAt || -9) < 0.35; h.strokeStyle = h.fillStyle = kill ? '#ff3b3b' : '#fff'; h.globalAlpha = 0.9; h.shadowColor = 'rgba(0,0,0,0.75)'; h.shadowBlur = 3; h.lineWidth = 2.2;
  h.beginPath(); h.arc(cx, cy, 1.8, 0, 7); h.fill(); for (const a of [-0.6, Math.PI - 0.6 + 1.2]) { h.beginPath(); h.arc(cx, cy, 13, a, a + 1.2); h.stroke(); }
  const age = t - (s.hitSumAt || -9); if (age < 1.6 && s.hitSum) { h.globalAlpha = Math.min(1, (1.6 - age) * 2); h.textAlign = 'left'; h.font = `800 ${age < 0.12 ? 25 : 21}px system-ui`; h.fillStyle = kill || s.hitKind === 'kill' ? '#ff5a4a' : '#ffd9a0'; h.fillText(s.hitKind === 'kill' ? `${Math.round(s.hitSum)} · DOWN!` : `${Math.round(s.hitSum)}`, cx + 26, cy - 12); }
  h.shadowBlur = 0; h.globalAlpha = 1;
}
function drawInfectedHud(h, W, H, t) {
  const o = myO(), cx = W / 2;
  h.textAlign = 'center';
  if (OB.ghost) {
    h.font = '800 18px system-ui'; h.fillStyle = '#ff9a7a'; h.fillText(`GHOST · ${KNAME(OB.cls).toUpperCase()}`, cx, H - 150);
    const kl = (a) => (settings.keys[a] || '?').replace(/^Key|^Digit/, '').replace(/(Left|Right)$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase(), why = o.gw || '';
    h.font = '600 13px system-ui'; h.fillStyle = '#fff'; h.fillText(`${kl('jump')} up · ${kl('crouch')} down · ${kl('sprint')} faster · ${kl('use')} jump to the next survivor · FIRE to spawn`, cx, H - 128);
    h.font = '800 17px system-ui'; h.fillStyle = why ? '#ff6a6a' : '#7dff9b'; h.fillText((why || 'You can spawn here').toUpperCase(), cx, H - 176);
    if (OB.nospawn && performance.now() / 1000 - OB.nospawnAt < 1.5) { h.fillStyle = '#ff6a6a'; h.fillText(OB.nospawn.toUpperCase(), cx, H - 108); }
    return;
  }
  if (!S().alive) { h.font = '800 18px system-ui'; h.fillStyle = '#ff9a7a'; h.fillText(o.rs ? `RESPAWN IN ${o.rs}` : 'WAITING FOR THE SURVIVORS TO LEAVE THE SAFE ROOM', cx, H - 150); return; }
  const I = INF[OB.cls]; if (!I) return;
  h.font = '800 16px system-ui'; h.fillStyle = I.color || '#fff'; h.fillText(I.name.toUpperCase(), cx, H - 160);
  h.font = '600 12px system-ui'; h.fillStyle = '#ddd'; h.fillText(I.desc, cx, H - 142);
  const abl = { pounce: 'POUNCE', tongue: 'TONGUE', bile: 'VOMIT', spit: 'SPIT', rock: 'THROW ROCK', charge: 'CHARGE', grab: 'GRAB' }[I.ability] || '';
  if (abl) { h.font = '800 14px system-ui'; h.fillStyle = o.ab > 0 ? '#999' : '#7dff9b'; h.fillText(o.ab > 0 ? `${abl} READY IN ${o.ab}s` : `RIGHT-CLICK · ${abl}`, cx, H - 120); }
}

/** The way out the team took (maps with several), or the map's only one. */
export const finaleOf = (i) => { const m = C.game.map || {}; return m.finales ? m.finales[i || 0] : m.finale || {}; };

/** What a place to start is called. */
const placeOf = (way) => ((C.game.map.starts || []).find(q => q.way === way) || {}).name || '';
/** How much of the HUD this match hides (see HUD_CUT). Versus always shows all of it. */
export const hudCut = () => active() && C.game.mode === 'campaign' ? HUD_CUT[(C.game.match && C.game.match.difficulty) || 'normal'] ?? 1 : 0;
/** The bound key for an action as shown on the HUD, or '' where the difficulty hides key reminders. */
export const keyHint = (a) => hudCut() >= 1 ? '' : (settings.keys[a] || '?').replace(/^Key/, '').replace(/^Digit/, '');
/** "[E] PICK UP ..." for whatever the player is looking at in reach. */
function usePrompt() {
  const s = S(), o = myO(), b = s.body, map = C.game.map;
  if (s.team !== 0 || !s.alive || o.st !== ST.OK || o.u != null) return '';
  const key = (a) => { const k = keyHint(a); return k ? `[${k}] ` : ''; };
  for (const p of s.players.values()) if (p.id !== C.game.myId && p.o && p.o.st === ST.DOWN && Math.hypot(p.rx - b.x, p.rz - b.z) < SURV.useRange) return `${key('use')}HOLD TO REVIVE${hudCut() >= 3 ? '' : ' ' + p.name.toUpperCase()}`;
  { const A = (OB.st || {}).al || [], by = (q) => Math.hypot(q.x - b.x, q.z - b.z) < 2.4 && Math.abs(q.y - 1.3 - b.y) < 2.5, next = (map.crescendos || []).findIndex((c, i) => c.way < 0 && (A[i] || [0])[0] < 2);
    for (const [i, c] of (map.crescendos || []).entries()) {                                             // the alarms: the one of any way in, and the next of those everybody shares
      const a = A[i] || [0, 0, '', 0]; if (a[3] && c.off && by(c.off)) return `${key('use')}${c.off.label}`; if (a[0] === 2 || c.way < 0 && i !== next) continue;
      const k = [c, ...(c.sw || [])].findIndex((q, n) => !a[2].includes(n) && by(q)); if (k >= 0 && !(a[0] && !(c.sw || []).length)) return `${key('use')}${a[2] ? c.label.replace('1 OF', '2 OF') : c.label + ' (THIS WILL BE LOUD)'}`;
    } }
  if (map.finale && (OB.st || {}).fn === 0) for (const f of map.finales || [map.finale]) if (Math.hypot(f.radio.x - b.x, f.radio.z - b.z) < 2.4) return `${key('use')}${f.label}`;
  { const fx0 = -Math.sin(s.yaw), fz0 = -Math.cos(s.yaw);
    for (const d of map.safe || []) {
      const b0 = map.dyn.find(x => x.id === d.id).box, x = clamp(b.x, b0.x0, b0.x1), z = clamp(b.z, b0.z0, b0.z1), l = Math.hypot(x - b.x, z - b.z); if (l > 2.3 || l > 0.7 && ((x - b.x) * fx0 + (z - b.z) * fz0) / l < 0.2) continue;
      const Z = roomOf(map, d), inside = b.x > Z.x0 && b.x < Z.x1 && b.z > Z.z0 && b.z < Z.z1, shut = map.boxes.includes(b0), lk = ((OB.st || {}).lk || '').split(',').includes(d.id);
      return lk ? `HOLD ${key('use')}TO UNLOCK${inside ? '' : ' (3 SECONDS FROM OUTSIDE)'}` : `${key('use')}${shut ? 'OPEN' : 'CLOSE'}${inside ? ' · HOLD TO LOCK' : ''}`;
    } }
  for (const c of map.closets || []) if (map.boxes.includes((map.dyn.find(d => d.id === c.door) || {}).box) && Math.hypot(c.out.x - b.x, c.out.z - b.z) < 2.6) return `${key('use')}HOLD: TAKE THE BAR OFF`;
  const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw); let table = '';
  for (const p of map.props || []) if (p.kind === 'table') {
    const h = map.dyn.find(d => d.id === p.id).box, w = map.dyn.find(d => d.id === p.id + 'b').box, up = map.boxes.includes(w), q = up ? w : h; if (!up && !map.boxes.includes(h)) continue;
    const d = Math.hypot(clamp(b.x, q.x0, q.x1) - b.x, clamp(b.z, q.z0, q.z1) - b.z); if (d < 1.7 && (d < 0.6 || ((q.x0 + q.x1) / 2 - b.x) * fx + ((q.z0 + q.z1) / 2 - b.z) * fz > 0)) table = `${key('use')}${up ? 'DRAG THE TABLE BACK' : 'BLOCK THE DOORWAY WITH THE TABLE'}`;
  }
  let best = null, bs = Infinity;
  map.pickups.forEach((pk, i) => {
    if (s.pk[i] !== '1' || hasPart(s.pkKinds[i])) return;
    const dx = pk.x - b.x, dz = pk.z - b.z, d = Math.hypot(dx, dz); if (d > 1.9 || Math.abs(pk.y - b.y) > 1.6) return;
    const sc = d - (d > 0.1 ? (dx * fx + dz * fz) / d : 1) * 0.8; if (sc < bs) { bs = sc; best = s.pkKinds[i]; }
  });
  if (table && !(best && bs < 0.6)) return table;
  const pt = best && (bs < 0.6 || benchNear() < 0) && partOf(best); OB.promptCol = pt ? slotCss(pt.key) : null; if (pt) return `${key('use')}TAKE ${pt.p.name.toUpperCase()} · ${pt.label.toUpperCase()}`;
  if (!(best && bs < 0.6) && benchNear() >= 0) return `${key('use')}GUNSMITH'S BENCH`;
  if (best) { const n = WEAPONS[best] || MELEE[best] ? (WEAPONS[best] || MELEE[best]).name : (ITEMS[best] || {}).name || best.toUpperCase(); return `${key('use')}${best === 'ammo' ? 'REFILL AMMO' : 'PICK UP ' + n}`; }
  if (o.it && o.it.includes('k') && (s.hp < 99 || o.lb)) return '';
  return '';
}

// ------------------------------------------------------------------ HUD (DOM)
let dom = null;
function buildDom() {
  if (dom) return;
  const root = $('hud-root'); if (!root) return;
  dom = document.createElement('div'); dom.id = 'ob-hud';
  dom.innerHTML = `<div id="ob-team"></div><div id="ob-alert"></div><div id="ob-state"></div><div id="ob-read"></div>`;
  root.appendChild(dom);
  const it = document.createElement('div'); it.id = 'ob-items'; $('h-vitals').insertBefore(it, $('h-ping'));                  // what you carry, right under your health
}
/** The alarms on the ways this player can hear: [crescendo, state]. */
function alarms() { const o = myO(), st = OB.st || {}; if (o.wy != null) OB.fromWay = o.wy; return (C.game.map.crescendos || []).map((c, i) => [c, (st.al || [])[i] || [0, 0, '', 0]]).filter(([c]) => c.way < 0 || c.way === (o.wy ?? -1) || c.way === OB.fromWay); }
const ringingAlarm = () => alarms().find(([, a]) => a[0] === 1);
/** What the team has to do right now, in one line. */
function objective() {
  const s = S(), st = OB.st || {}, o = myO(), map = C.game.map;
  let note = '';
  const mine = alarms(), ringing = ringingAlarm(), away = [...s.players.values()].filter(p => p.team === 0 && p.o && p.o.wy != null && p.o.st !== ST.DEAD);
  if (ringing) note = ringing[1][1] < 0 ? 'ALARM · THROW THE OTHER SWITCH' : `ALARM · GATE OPENS IN ${ringing[1][1]}s`;
  else if (mine.some(([, a]) => a[3])) note = 'SIREN · FIND THE SWITCH AND SHUT IT OFF';
  else if (st.fn === 1) note = 'FINALE · HOLD OUT';
  else if (st.fn === 3) note = `${finaleOf(st.fw).leaves || 'THE BOAT'} LEAVES IN ${st.fl}s · GET TO ${finaleOf(st.fw).to || 'THE PIER'}`;
  else if (st.cu && s.team === 0) note = 'EVERYONE IS IN · SHUT THE DOOR';
  else if (s.team === 0 && o.wy != null && map.starts.length > 1) note = `${placeOf(o.wy)} · FIND THE OTHERS AT ${map.meetName}`;
  else if (!st.st) note = s.team === 0 ? 'LEAVE THE SAFE ROOM WHEN READY' : 'WAITING FOR THE SURVIVORS';
  else if (s.team === 0 && away.length) note = `WAIT AT ${map.meetName} · ${away.length} STILL ON THE WAY`;
  else if (OB.bruteOn && [...OB.ents.values()].some(e => e.k === 'spider')) note = 'SPIDER! KEEP MOVING';
  else if (OB.bruteOn && [...OB.ents.values()].some(e => e.k === 'brute')) note = 'BRUTE! SHOOT IT TOGETHER';
  return note || (s.team === 0 ? `REACH ${map.finale || map.last ? 'THE WAY OUT' : 'THE NEXT SAFE ROOM'}` : 'STOP THE SURVIVORS');
}
const HEALTH = { [ST.DOWN]: 'DOWN', [ST.PINNED]: 'PINNED', [ST.DEAD]: 'DEAD', [ST.CLOSET]: 'IN A CLOSET' };
/** Everything the scoreboard (Tab) says about a campaign or Versus match besides the kill counts. */
export function boardInfo() {
  const s = S(), st = OB.st || {}, map = C.game.map, vs = C.game.mode === 'versus', cut = hudCut(), life = {};
  for (const p of s.players.values()) { if (!p.o) continue; const o = p.o, hp = o.st === ST.DOWN ? o.dh : Math.round((p.id === C.game.myId ? s.hp : p.hp || 0) + (o.tp || 0)); life[p.id] = { text: p.team === 0 ? HEALTH[o.st] || (cut >= 3 && p.id !== C.game.myId ? 'ALIVE' : String(Math.max(0, hp))) : o.st === ST.GHOST ? 'CHOOSING A SPOT' : p.al ? 'HUNTING' : 'WAITING', bad: p.team === 0 && !!HEALTH[o.st], where: p.team === 0 && o.wy != null && map.starts && map.starts.length > 1 ? placeOf(o.wy) : '', it: p.team === 0 ? o.it || '' : '', role: p.team === 1 && p.o.cls ? p.o.cls : '' }; }
  return { map: map.name || '', difficulty: vs ? '' : (C.game.match && C.game.match.difficulty) || 'normal', progress: clamp(st.pr || 0, 0, 100), objective: objective(), half: st.half || 1, surviving: st.sq || 0, score: st.vs || [0, 0], life, icons: ICON };
}
const prev = {};
const setH = (id, html) => { if (prev[id] !== html) { prev[id] = html; $(id).innerHTML = html; } };
export function updateHUD(t) {
  buildDom(); if (!dom) return;
  const on = active(); dom.classList.toggle('hidden', !on); $('ob-items').classList.toggle('hidden', !on); if (!on) return;
  const s = S(), st = OB.st || {}, o = myO(), map = C.game.map, vs = C.game.mode === 'versus', cut = hudCut();
  const ringing = ringingAlarm();
  // team panel: the others (your own health is in the corner). Expert has none at all
  const rows = cut >= 3 ? '' : [...s.players.values()].filter(p => p.team === 0 && p.o && p.id !== C.game.myId).sort((a, b) => a.id - b.id).map(p => {
    const o2 = p.o, hp = Math.max(0, p.hp), tmp = o2.tp || 0, down = o2.st === ST.DOWN, dead = o2.st === ST.DEAD, closet = o2.st === ST.CLOSET;
    const bw = o2.bw && !down;
    const hv = down ? o2.dh / SURV.downHp * 100 : hp, col = down ? '#ff4040' : hv > 39 ? '#4cd964' : hv > 24 ? '#ffb020' : '#ff4040';
    const far = !dead && !closet && map.starts.length > 1 && (o2.wy ?? -1) !== (o.wy ?? -1) ? `<em class="far">${o2.wy != null ? placeOf(o2.wy) : map.meetName}</em>` : '';                 // on another way in: where
    const badge = dead ? 'DEAD' : closet ? 'CLOSET' : down ? 'DOWN' : o2.st === ST.PINNED ? 'PINNED' : bw ? 'B&W' : o2.lb ? BROKEN[o2.lb] : '';
    const items = `${o2.it && o2.it.includes('k') ? '<i class="it kit"></i>' : ''}${o2.it && o2.it.includes('p') ? '<i class="it pil"></i>' : ''}${o2.it && /[pmb]$/.test(o2.it) ? '<i class="it thr"></i>' : ''}`;
    return `<div class="mate ${dead ? 'dead' : o2.st === ST.PINNED ? 'held' : ''}"><div class="nm">${esc(p.name)}${p.bot ? ' <em>BOT</em>' : ''}${badge ? ` <b class="bd">${badge}</b>` : ''}${far}<span class="its">${items}<span>${dead ? '' : Math.round(down ? o2.dh : hp + tmp)}</span></span></div><div class="bar"><i style="width:${dead ? 0 : clamp(hv, 0, 100)}%;background:${col}"></i>${!down && tmp ? `<s style="left:${clamp(hp, 0, 100)}%;width:${clamp(tmp, 0, 100 - hp)}%"></s>` : ''}</div></div>`;
  }).join('');
  setH('ob-team', s.team === 0 || vs ? rows : '');
  // my items
  if (s.team === 0) {
    const it = o.it || '', th = (it.match(/[pmb]$/) || [''])[0], thN = { p: 'PIPE BOMB', m: 'MOLOTOV', b: 'BILE JAR' }[th] || '';
    const k = (a) => { const n = keyHint(a); return n ? `<kbd>${esc(n)}</kbd>` : ''; };
    setH('ob-items', `${o.lb ? `<span class="broken">${BROKEN[o.lb]}</span>` : ''}${it.includes('k') ? `<span class="on" title="Medkit">${k('heal')}${ICON.kit}</span>` : ''}${it.includes('p') ? `<span class="on" title="Pills">${k('pills')}${ICON.pills}</span>` : ''}${th ? `<span class="on" title="${thN}">${k('throwi')}${ICON[th]}</span>` : ''}${cut >= 1 ? '' : `<span class="on">${k('melee')}SHOVE</span><span class="${OB.light ? 'on' : ''}">${k('light')}LIGHT</span>${weapon(s.cur).laser ? `<span class="${OB.beam ? 'on' : ''}">${k('beam')}LASER</span>` : ''}`}`);
  } else setH('ob-items', '');
  // the note you are standing in front of, in plain type
  { const q = s.alive && !OB.ghost && map.notes ? noteAt(map, s.body.x, s.body.y + 1.5, s.body.z, s.yaw) : null, near = q && t - (s.killAt || -9) > 1 && (!ringing || q.kind === 'note'); setH('ob-read', near ? `<p class="${q.kind}">${esc(q.text)}</p>` : ''); }
  // teammates in something's grip
  { const cam = [s.body.x, s.body.y, s.body.z], list = s.team === 0 && s.alive && o.st !== ST.PINNED ? heldNow().filter(h => !h.me).map(h => { const dx = h.x - cam[0], dz = h.z - cam[2]; return { id: h.id, name: h.name, kind: h.kind, hp: h.hp, dist: Math.hypot(dx, dz, h.y - cam[1]), turn: Math.atan2(dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw), -dx * Math.sin(s.yaw) - dz * Math.cos(s.yaw)) }; }) : [];
    if (pinAlerts($('ob-alert'), list, cut >= 3)) audio.play('pinalert'); }
  // big state text
  let stx = '';
  if (s.team === 0) {
    if (o.st === ST.DOWN) stx = `INCAPACITATED · ${o.dh}<small>Teammates can revive you. You can still shoot your pistol.</small>`;
    else if (o.st === ST.PINNED) stx = 'PINNED<small>You can\'t move or shoot. A teammate has to shove or shoot it off.</small>';
    else if (o.st === ST.DEAD) stx = 'YOU DIED<small>You will come back in a rescue closet further on. Your team has to open its door.</small>';
    else if (o.st === ST.CLOSET) stx = 'RESCUE CLOSET<small>Wait for your team to open the door.</small>';
  }
  if (s.team === 1 && s.alive && o.bd && !(OB.chapterMsg && t - OB.chapterMsg.t < 8)) {
    const uk = esc((settings.keys.use || '').replace(/^Key/, ''));
    stx = o.rs > 0 ? `<small>Playing as one of the horde · your special is ready in ${o.rs}s</small>` : `YOUR SPECIAL IS READY<small>Press ${uk} to take it, or fight on as you are.</small>`;
  } else if (s.team === 1 && s.alive && !OB.ghost && OB.cls === 'crawler') stx = o.li ? '<small>You look dead. Let a survivor walk past, then use your ability to grab.</small>' : '<small>Keep still to play dead.</small>';
  { const el = document.getElementById('ob-state'); if (el) el.classList.toggle('high', third()); }
  setH('ob-state', stx);
  { const w = $('h-weapon'); const showW = s.team === 0 && s.alive && o.st !== ST.DEAD; if (prev.wv !== showW) { prev.wv = showW; w.style.visibility = showW ? '' : 'hidden'; } }
  // the arena HP bar shows survivor health + temporary health
  const hpEl = $('h-hp'); if (hpEl && s.team === 0) { const v = o.st === ST.DOWN ? o.dh : Math.round(s.hp + (o.tp || 0)); if (prev.hp !== v) { prev.hp = v; hpEl.textContent = String(v); } }
}

// ------------------------------------------------------------------ audio cues (each special has a tell, the horde groans, the Weeper sobs)
/** Is there a roof over the listener? (Checked now and then; it decides the echo, the footsteps and what is heard far off.) */
export const indoors = () => !!OB.roof;
function ambientAudio(t) {
  if (!active()) return;
  const s = S(), b = s.body, map = C.game.map;
  if (t > (OB.roofAt || 0)) {
    OB.roofAt = t + 0.3; const up = raycast(map.boxes, [b.x, b.y + 1.5, b.z], [0, 1, 0], 14); OB.roof = !!up;
    let open = 0; for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const h = raycast(map.boxes, [b.x, b.y + 1.5, b.z], [x, 0, z], 16); open += h ? h.t : 16; }
    audio.setSpace(!up ? 'street' : (OB.deep = (map.deep || []).some(q => b.x > q.x0 && b.x < q.x1 && b.z > q.z0 && b.z < q.z1)) || open > 26 ? 'tunnel' : 'room'); if (!up) OB.deep = false; audio.setAmbience(OB.deep ? 'underpass' : map.id === 'underpass' ? 'blackout' : map.id);
  }
  // voices out of the crowd
  const near = []; let hx = 0, hz = 0, run = 0; for (const e of OB.ents.values()) { const d = Math.hypot(e.rx - b.x, e.rz - b.z); if (d < 34 && isCommon(e.k)) { near.push([d, e]); if (e.st === 1 || e.st === 2) { const k = 1 / (1 + d * 0.12); run += k; hx += (e.rx - b.x) / (d + 0.5) * k; hz += (e.rz - b.z) / (d + 0.5) * k; } } }
  // the horde on its way: one great roar, heard streets off, that swells and sharpens as they come. It takes a crowd that is running, not a few stragglers.
  let mass = 0, close = 0, rx = 0, rz = 0; for (const e of OB.ents.values()) { if (!isCommon(e.k) || e.st !== 1 && e.st !== 2 && e.st !== 13) continue; const dx = e.rx - b.x, dz = e.rz - b.z, d = Math.hypot(dx, dz), k = clamp(1.1 - d / 80, 0, 1); if (k <= 0) continue; mass += k; close += k * clamp(1 - (d - 7) / 38, 0, 1); rx += dx / (d + 0.5) * k; rz += dz / (d + 0.5) * k; }
  const roar = Math.pow(clamp((mass - 5) / 38, 0, 1), 0.7), roarNear = mass ? clamp(close / mass * 1.25, 0, 1) : 0; OB.roar = roar;
  if (roar > 0.3 && roarNear > 0.45 && t > (OB.breakAt || 0)) { OB.breakAt = t + 24; audio.play('hordebig', { ...C.spatial(b.x + rx / mass * 14, b.y + 1.5, b.z + rz / mass * 14, 1.5), rate: 0.86 }); }      // the moment they break into the open
  if (t > OB.groanAt && near.length) {
    OB.groanAt = t + (run > 4 ? 0.28 + Math.random() * 0.5 : 1.3 + Math.random() * 2.6); near.sort((p, q) => p[0] - q[0]); const [, e] = near[Math.floor(Math.random() * Math.random() * Math.min(near.length, 12))];
    audio.play(e.st === 1 || e.st === 2 ? 'snarl' : 'groan', { ...C.spatial(e.rx, e.ry + 1.5, e.rz, e.st === 1 ? 0.95 : 0.7), rate: 0.88 + e.seed * 0.26 });
  }
  for (const e of OB.ents.values()) {
    if (e.k === 'common' || e.k === 'cop') continue;
    const d = Math.hypot(e.rx - b.x, e.rz - b.z);
    const next = OB.cueAt[e.id] || 0;
    if (t < next || d > (e.st === 10 ? 6 : e.k === 'brute' || e.k === 'spider' ? 45 : 34)) continue;                                      // a Crawler playing dead only gives itself away up close
    OB.cueAt[e.id] = t + (e.k === 'weeper' ? 3.6 : e.k === 'brute' ? 4 + Math.random() * 3 : 2.6 + Math.random() * 3.4);
    if (e.st === 10) { OB.cueAt[e.id] = t + 4 + Math.random() * 4; audio.play('rasp', C.spatial(e.rx, e.ry + 0.3, e.rz, 0.5)); continue; }
    if (voiced(e.k)) { audio.play(e.k + '_idle', C.spatial(e.rx, e.ry + (e.k === 'crawler' || e.k === 'spider' ? 0.4 : 1.5), e.rz, e.k === 'brute' || e.k === 'spider' ? 1.2 : 1)); continue; }
    audio.play(e.k === 'clown' ? 'squeak' : e.k === 'coach' ? 'whistle' : e.k === 'weeper' ? (e.st === 7 ? 'weeperrage' : 'sob') : e.k, C.spatial(e.rx, e.ry + 1.5, e.rz, e.k === 'weeper' ? 1.4 : 1));
  }
  // the others' boots
  for (const p of s.players.values()) { if (p.id === C.game.myId || !p.al || !(p.speed > 2)) continue; const n = Math.floor(p.walk / 0.72); if (n !== p.stepN) { p.stepN = n; const d = Math.hypot(p.rx - b.x, p.rz - b.z); if (d < 15) audio.play(OB.roof ? 'stepin' : 'step', C.spatial(p.rx, p.ry, p.rz, 0.8)); } }
  // beds: the crowd and its feet, the nearest fire, your own heart
  const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), pan = mass > run ? (rx * cy - rz * sy) / mass : run ? (hx * cy - hz * sy) / run : 0; let fire = 0, fp = 0;
  for (const l of map.lights) if (l.kind === 'fire') { const dx = l.x - b.x, dz = l.z - b.z, d = Math.hypot(dx, dz), k = clamp(1 - d / 13, 0, 1); if (k > fire) { fire = k; fp = (dx * cy - dz * sy) / (d + 0.5); } }
  for (const a of OB.ar) if (a[1] === 'fire') { const dx = a[2] - b.x, dz = a[4] - b.z, d = Math.hypot(dx, dz), k = 1.6 * clamp(1 - d / 18, 0, 1); if (k > fire) { fire = k; fp = (dx * cy - dz * sy) / (d + 0.5); } }
  const o = myO(), hp = s.hp + (o.tp || 0), hurt = s.team === 0 && s.alive && (o.st === ST.DOWN || hp < 30);
  let heli = 0, hp2 = 0; if (OB.heli) { const q = heliAt(OB.heli, t), dx = q[0] - b.x, dz = q[2] - b.z, d = Math.hypot(dx, dz); heli = Math.pow(clamp(1 - d / 112, 0, 1), 1.6) * (OB.roof ? 0.45 : 1); hp2 = (dx * cy - dz * sy) / (d + 12); }
  // sirens a few streets away, coming and going
  const wind = 0.5 + 0.5 * Math.sin(t * 0.11 + 1) * Math.sin(t * 0.047), siren = ({ blackout: 0.34, harbor: 0.22, underpass: 0.12, harrow: 0.08 }[map.id] || 0) * (0.35 + 0.65 * wind) * (OB.deep ? 0.25 : OB.roof ? 0.5 : 1) * (1 - 0.45 * OB.tension);
  audio.setBeds({ roar: roar * (OB.deep ? 1.1 : OB.roof ? 0.8 : 1), roarNear: roarNear * (OB.roof && !OB.deep ? 0.75 : 1), heli, heliPan: hp2, siren, sirenPan: Math.sin(t * 0.05) * 0.7, horde: clamp((run - 1.5) / 13, 0, 1), hordePan: pan, feet: clamp((run - 1) / 11, 0, 1), fire: fire * fire, firePan: fp, heart: hurt ? 0.55 + 0.45 * (1 - clamp(hp / 30, 0, 1)) : 0 });
  // now and then something a long way off
  if (t > (OB.farAt || 0)) { if (OB.farAt && OB.tension < 0.3) audio.play(OB.roof ? 'farin' : 'far', { vol: 0.22 + Math.random() * 0.2, pan: Math.random() * 1.6 - 0.8 }); OB.farAt = t + 11 + Math.random() * 22; }
  if (OB.deep && t > (OB.dripAt || 0)) { OB.dripAt = t + 1.5 + Math.random() * 6; audio.play('drip', { vol: 0.12 + Math.random() * 0.2, pan: Math.random() * 1.8 - 0.9 }); }
  // music intensity: horde nearby, the Brute, the finale
  const chasing = [...OB.ents.values()].filter(e => e.st === 1 || e.st === 2).length, brute = [...OB.ents.values()].some(e => e.k === 'brute' || e.k === 'spider') || [...s.players.values()].some(p => p.o && KIND_IDS[p.o.cl] === 'brute' && p.al);
  const want = brute ? 1 : clamp(clamp(chasing / 45, 0, 0.85) + (t - OB.hordeAt < 12 ? 0.25 : 0), 0, 1);
  OB.tension = lerp(OB.tension, want, want > OB.tension ? 0.025 : 0.008);
  audio.setTension(OB.tension, brute);
}
