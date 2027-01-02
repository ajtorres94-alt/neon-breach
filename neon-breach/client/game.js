// Client game core: networking, local player simulation, combat, effects, rendering and HUD.
import { createRenderer, MATERIALS } from './gl.js';
import { getMap } from '/shared/maps.js';
import { GUNS, drawGun } from './guns.js';
import * as G from './geom.js';
import { createGore } from './gore.js';
import { createImpacts } from './impacts.js';
import { drawAir } from './air.js';
import { drawGunHands, bendWrist, straighten } from './hands.js';
import { preloadGuns, sleeveMesh, SLEEVE } from './gunmodels.js';
import { drawSoldier } from './avatar.js';
import { drawItem } from './items.js';
import { buildLights, updateLights, drawFixtures, drawBeams } from './lights.js';
import { P, stepBody, newBody, raycast, dirFromAngles } from '/shared/physics.js';
import { WEAPONS, WEAPON_ORDER, CATEGORIES, GADGETS, MODES, PICKUP_COLORS, STREAK_INFO, STREAK_TIERS, MELEE, MELEE_IDS, slotOf } from '/shared/weapons.js';
import { MELEE_GUNS, viewPose, swingU, cock } from './melee.js';
import { reloadPose, drawProps } from './reload.js';
import { LIVE, DEFAULT, cleanTune } from '/shared/tuning.js';
import { drawProp } from './mapmesh.js';
import { drawCameras, drawCameraCones, miniCamera } from './cameras.js';
import { drawDog, drawSentry, drawRats, drawBarrier, hpBar } from './units.js';
import { settings, onSettings, OPERATORS, teamInfo, setTeamNames } from './settings.js';
import { input, bindCanvas, beginFrame, endFrame, actionDown, actionPressed, padPressed, mouseDelta, digitPressed, requestLock, releaseLock } from './input.js';
import * as audio from './audio.js';
import { boardHTML, esc } from './board.js';
import * as OB from './outbreak.js';
import { WIND } from '/shared/fire.js';
import * as PING from './pings.js';
import { PINGS, WHEEL } from '/shared/pings.js';
import { scopeLine, muzzleAdd } from './kits.js';
import { flashStar } from './flash.js';
import { throwU, viewThrow, drawThrowHand } from './throwables.js';
import { scopeHeights, loadKits, gunReady, meleeReady } from './gunmodels.js';
import { LIMB, INF, ST } from '/shared/outbreak.js';

const $ = (id) => document.getElementById(id);
const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const now = () => performance.now() / 1000;

const CALL_LIFE = 7;

// ------------------------------------------------------------------ module state
const canvas = $('gl'), hudCanvas = $('hud'), hctx = hudCanvas.getContext('2d');
const miniCanvas = $('minimap'), mctx = miniCanvas.getContext('2d');
let R = null;                                 // renderer
const listeners = {};
let ws = null, wsReady = null, joinWaiter = null, pingMs = 0, fps = 0;

export const game = {
  view: 'menu',                                // menu | lobby | match
  myId: 0, code: '', room: null, roster: new Map(),
  map: null, mapId: '', mode: 'dm', match: null,
  paused: false,
  on(evt, fn) { (listeners[evt] ||= []).push(fn); },
  emit(evt, ...a) { (listeners[evt] || []).forEach(fn => fn(...a)); },
};

const S = {
  players: new Map(),
  body: newBody(), yaw: 0, pitch: 0, lean: 0, leanVis: 0, alive: false, hp: 100, armor: 0, eyeH: P.eye,
  inv: {}, cur: 'pistol', reloadEnd: 0, switchEnd: 0, lastShot: 0, rcAcc: 0, vmKick: 0, flash: 0, adsT: 0,
  mines: 0, lasers: 0, knives: 0, pj: [], pjT: 0, lz: [], mineCd: 0, knifeCd: 0, meleeCd: 0, meleeAt: -9, golden: false, carrying: -1, protectedUntil: 0,
  killer: 0, deadAt: 0, deadMsg: '',
  phase: 'lobby', timeLeft: 0, countdown: 0, teamScore: [0, 0],
  pk: '', pkKinds: [], minesWorld: [], flags: null, tokens: [], goldenW: null, hill: -2,
  tracers: [], sparks: [], booms: [], hitMark: 0, hitKind: '', dmgInd: [], shake: 0, landDip: 0,
  bob: 0, stepDist: 0, wasGrounded: true, vyPrev: 0,
  weather: 'clear', lastSend: 0, wantShot: false, time: 0, spotted: new Map(),
  uiPrev: {}, boardAt: 0, endAt: 0, lastTick: 0, lastPhase: '',
  calls: [], wheel: { open: false, x: 0, y: 0, sel: -1, shown: -2 },
};
Object.assign(S, { units: [], uSm: new Map(), uFlash: new Map(), fx: { uav: 0, radar: 0, wall: false, helmet: false }, offer: null, streak: 0, barBoxes: new Map(), uLast: 0 });
game.S = S;
Object.defineProperty(game, 'R', { get: () => R });                 // test hook: the renderer
game.testFire = () => tryFire(now(), true, true);                  // test hook: fire the current weapon once
game.getPortraits = () => getPortraits();

// ------------------------------------------------------------------ renderer / canvas sizing
/** Dynamic resolution: if the frame rate stays low the 3D canvas renders at a smaller size (down to 55%), and creeps back up when there is headroom. */
let dynScale = 1, slowN = 0, fastN = 0, lean = 0;        // lean: 1 = no light in the air, 2 = no reflections either, for graphics chips that stay slow even at the smallest size
function tuneResolution(f) {
  if (settings.gfx.dynRes === false || f < 8 || document.hidden) return;                      // f < 8: paused / software renderer, don't chase it
  if (f < 36 && dynScale <= 0.75 && lean < 2) { if (++slowN >= 3) { lean++; slowN = 0; } return; }
  if (f < 42) { fastN = 0; if (++slowN >= 2 && dynScale > 0.55) { dynScale = Math.max(0.55, dynScale - 0.1); slowN = 0; resizeAll(); } }
  else if (f > 57) { slowN = 0; if (++fastN >= 8 && dynScale < 1) { dynScale = Math.min(1, dynScale + 0.05); fastN = 0; resizeAll(); } }
  else { slowN = 0; fastN = 0; }
}
function resizeAll() {
  const q = { high: 1, medium: 0.75, low: 0.5 }[settings.gfx.quality] || 1;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const w = window.innerWidth, h = window.innerHeight;
  if (R) R.resize(Math.max(160, Math.floor(w * dpr)), Math.max(120, Math.floor(h * dpr)), q * dynScale);
  const hd = Math.min(window.devicePixelRatio || 1, 2);
  hudCanvas.width = Math.floor(w * hd); hudCanvas.height = Math.floor(h * hd);
  hudCanvas.style.width = w + 'px'; hudCanvas.style.height = h + 'px';
  S.hd = hd; S.W = w; S.H = h;
  const ms = Math.round(176 * settings.hud.mapSize);
  miniCanvas.width = ms; miniCanvas.height = ms;
  miniCanvas.style.width = ms + 'px'; miniCanvas.style.height = ms + 'px';
  miniCanvas.style.display = settings.hud.minimap && OB.hudCut() < 2 ? '' : 'none';
}

export function initGame() {
  try { R = createRenderer(canvas); } catch (e) { game.emit('fatal', e.message); return false; }
  R.onModels(() => { portraitCache = null; game.emit('portraits'); });
  preloadGuns(); R.models.preload();                                                         // Blender characters stream in while the menu is up
  bindCanvas(canvas); buildWheel(); S.models = () => R.models.info; S.rinfo = () => R.post;
  const obCtx = { R, S, game, send, flesh: (p, t) => IMPACT.flesh(p, t), get gore() { return GORE; }, spark: (...a) => spark(...a), toast: (...a) => toast(...a), banner: (...a) => banner(...a), spatial: (...a) => spatial(...a),
    project: (x, y, z) => { const p = R.project(x, y, z); return p ? { x: p.x * S.W / canvas.width, y: p.y * S.H / canvas.height } : null; },
    los: (x, y, z) => { const e = eyePos(), d = [x - e[0], y - e[1], z - e[2]], L = Math.hypot(d[0], d[1], d[2]); return !raycast(game.map.boxes, e, [d[0] / L, d[1] / L, d[2] / L], L - 0.3); } };
  OB.init(obCtx); PING.initPings(Object.assign(obCtx, { eye: eyePos, nameOf }));
  window.addEventListener('resize', resizeAll);
  onSettings(() => { resizeAll(); audio.setVolumes(settings.audio); buildMini(); });
  resizeAll();
  setMapById('blackout');
  requestAnimationFrame(frame);
  return true;
}

function setMapById(id) {
  if (game.mapId === id && game.map) return;
  game.mapId = id; const base = getMap(id); game.map = base.campaign ? OB.mapCopy(base) : base;
  R.setMap(game.map); S.lights = buildLights(game.map); S.mz = []; buildMini();
}

// ------------------------------------------------------------------ networking
function connect() {
  if (wsReady) return wsReady;
  wsReady = new Promise((resolve, reject) => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onopen = () => resolve();
    ws.onerror = () => { wsReady = null; reject(new Error('Could not reach the game server.')); };
    ws.onclose = () => {
      const wasIn = game.view !== 'menu';
      ws = null; wsReady = null;
      if (wasIn) game.emit('disconnect');
    };
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } onMessage(m); };
  });
  return wsReady;
}
export function send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }

/** opts: {create}|{quick}|{room}. Resolves when the server welcomes us. */
export async function join(opts) {
  await connect();
  return new Promise((resolve, reject) => {
    joinWaiter = { resolve, reject };
    send({ t: 'join', name: settings.name, op: settings.op, ...opts });
    setTimeout(() => { if (joinWaiter) { joinWaiter.reject(new Error('The server did not answer.')); joinWaiter = null; } }, 8000);
  });
}
export function leave() {
  send({ t: 'leave' });
  if (ws) { try { ws.close(); } catch { /* ignore */ } }
  ws = null; wsReady = null;
  resetSession();
  game.view = 'menu'; game.emit('view', 'menu');
}
function clearBarriers() { for (const [, e] of S.barBoxes) { const i = e.map.boxes.indexOf(e.box); if (i >= 0) e.map.boxes.splice(i, 1); } S.barBoxes.clear(); }
function syncBarriers() {
  const live = new Set();
  for (const u of S.units) {
    if (u.ty !== 'barrier') continue;
    live.add(u.i);
    if (!S.barBoxes.has(u.i) && game.map) { const [x0, x1, z0, z1, y0, y1] = u.bx, box = { x0, x1, z0, z1, y0, y1, mat: 'barrier', dyn: true }; game.map.boxes.push(box); S.barBoxes.set(u.i, { box, map: game.map }); }
  }
  for (const [id, e] of [...S.barBoxes]) if (!live.has(id)) { const i = e.map.boxes.indexOf(e.box); if (i >= 0) e.map.boxes.splice(i, 1); S.barBoxes.delete(id); }
}
function resetStreaks() { clearBarriers(); S.units = []; S.uSm.clear(); S.fx = { uav: 0, radar: 0, wall: false, helmet: false }; S.offer = null; S.streak = 0; }
function resetSession() {
  resetStreaks();
  S.players.clear(); game.roster.clear(); game.room = null; game.code = ''; game.myId = 0;
  S.alive = false; S.phase = 'lobby'; S.flags = null; S.tokens = []; S.minesWorld = []; S.pj = []; S.lz = []; S.tracers = []; IMPACT.clear(); GORE.clear(); S.sparks = []; S.booms = [];
  $('h-feed').innerHTML = ''; audio.setRain(false); releaseLock();
}

/** The room's numbers (shared/tuning.js) become this browser's. Barrels are part of the baked map, so a change to them bakes it again, once the slider rests. */
let rebake = 0;
function applyTune(v) {
  const was = LIVE.drumLight + '|' + LIVE.drumColour; Object.assign(LIVE, DEFAULT, cleanTune(v)); document.documentElement.style.setProperty('--hud-k', LIVE.hud);
  if (was !== LIVE.drumLight + '|' + LIVE.drumColour && game.map) { clearTimeout(rebake); rebake = setTimeout(() => { if (game.map) R.setMap(game.map, true); }, 350); } game.emit('tune');
}
function onMessage(m) {
  if (OB.onMessage(m)) return;
  switch (m.t) {
    case 'welcome':
      game.myId = m.id; game.code = m.room;
      if (joinWaiter) { joinWaiter.resolve(m); joinWaiter = null; }
      break;
    case 'err':
      if (joinWaiter) { joinWaiter.reject(new Error(m.msg)); joinWaiter = null; } else game.emit('err', m.msg);
      break;
    case 'room': applyTune(m.tune); onRoom(m); break;
    case 'tune': applyTune(m.v); break;
    case 'match': onMatch(m); break;
    case 'spawn': onSpawn(m); break;
    case 'tp': S.body.x = m.x; S.body.y = m.y; S.body.z = m.z; S.body.vx = S.body.vy = S.body.vz = 0; break;
    case 's': onSnapshot(m); break;
    case 'end': onEnd(m); break;
    case 'pong': pingMs = Math.round(performance.now() - m.ts); break;
    case 'votes': game.emit('votes', m.c); break;
  }
}

function onRoom(m) {
  game.room = m; game.roster.clear();
  for (const p of m.players) game.roster.set(p.id, p);
  const me = game.roster.get(game.myId);
  if (me) { S.team = me.team; }
  if (m.settings && m.settings.map && m.phase === 'lobby') setMapById(m.settings.map);                 // in a match the server says which version of the map it is
  if (m.phase === 'lobby' && game.view !== 'lobby') {
    game.view = 'lobby'; S.alive = false; releaseLock(); game.emit('view', 'lobby');
    audio.setMusic('menu'); audio.setRain(false);
  } else if (game.view === 'menu') { game.view = 'lobby'; game.emit('view', 'lobby'); }
  game.emit('room', m);
}

function onMatch(m) {
  setMapById(m.map);
  setTeamNames(m.settings.teamNames);
  game.mode = m.mode; game.match = m.settings; S.weather = game.map && game.map.rain ? 'rain' : m.settings.weather || 'clear';
  S.pkKinds = m.pk || []; S.tracers = []; S.sparks = []; S.booms = []; S.dmgInd = [];
  S.calls = []; PING.clearPings(); closeWheel(false); resetStreaks();
  S.flags = null; S.tokens = []; S.teamScore = [0, 0]; S.inv = { pistol: { mag: WEAPONS.pistol.mag, reserve: Infinity } };
  S.cur = 'pistol'; S.spotted.clear();
  S.cams = m.cams || []; S.camOff = 0; S.camInit = false; S.camAlert = []; S.exposed = false;
  $('h-feed').innerHTML = '';
  game.view = 'match'; game.paused = false; game.emit('view', 'match');
  audio.setMusic('match'); audio.setRain(S.weather === 'rain');
  OB.onMatch(m);
  game.emit('match', m);
}

function onSpawn(m) {
  const b = S.body;
  b.x = m.x; b.y = m.y; b.z = m.z; b.vx = b.vy = b.vz = 0; b.grounded = true; b.crouch = false;
  S.yaw = m.yaw; S.pitch = 0; S.alive = true; S.hp = 100; S.armor = 0; S.mines = m.mines; S.lasers = GADGETS.laser.start; S.knives = GADGETS.knife.start; S.lean = 0; S.leanVis = 0;
  S.inv = { pistol: { mag: WEAPONS.pistol.mag, reserve: Infinity } }; S.cur = 'pistol'; S.reloadEnd = 0; S.switchEnd = now() + 0.35;
  S.rcAcc = 0; S.golden = false; S.carrying = -1; S.eyeH = P.eye; S.killer = 0;
  $('h-dead').classList.add('hidden');
  audio.play('click');
  OB.onSpawn(m);
}

function onEnd(m) {
  S.phase = 'ended'; S.endAt = now();
  releaseLock();
  game.emit('end', m);
  const mine = game.roster.get(game.myId);
  let won = false;
  if (m.winner.type === 'team') won = mine && mine.team === m.winner.id;
  else if (m.winner.type === 'player') won = m.winner.id === game.myId;
  audio.play(won ? 'win' : 'lost');
}

// ------------------------------------------------------------------ snapshots + events
function onSnapshot(s) {
  if (s.ph !== S.phase) {
    if (s.ph === 'play' && S.phase === 'countdown') { audio.play('start'); banner('GO', '#fff', 900); }
    S.phase = s.ph;
  }
  if (s.ct != null) { const o = s.ct - now(); S.camOff = S.camInit ? S.camOff * 0.9 + o * 0.1 : o; S.camInit = true; }   // sync the swivel clock with the server
  S.timeLeft = s.tl; S.countdown = s.cd; S.teamScore = s.ts; S.pk = s.pk;
  S.pj = s.pj || []; S.pjT = now(); S.lz = s.lz || [];
  S.units = s.u || []; syncBarriers();
  S.minesWorld = s.m; S.flags = s.f || null; S.hill = s.h == null ? -2 : s.h; S.tokens = s.tk || []; S.goldenW = s.g || null;
  const seen = new Set(), t = now();
  for (const e of s.p) {
    seen.add(e.i);
    let pl = S.players.get(e.i);
    const ro = game.roster.get(e.i) || {};
    if (!pl) { pl = { id: e.i, rx: e.x, ry: e.y, rz: e.z, ra: e.a, rp: e.p, walk: 0, speed: 0, deadAt: 0 }; S.players.set(e.i, pl); }
    const respawned = e.al && !pl.al;
    if (respawned) pl.death = null;
    if (!e.al && pl.al) pl.deadAt = t;
    if (respawned || Math.hypot(e.x - pl.tx, e.z - pl.tz) > 6) { pl.rx = e.x; pl.ry = e.y; pl.rz = e.z; pl.ra = e.a; }
    pl.name = ro.name || pl.name || 'Operator'; pl.bot = !!ro.bot; pl.op = ro.op || 0; pl.team = e.tm;
    pl.tx = e.x; pl.ty = e.y; pl.tz = e.z; pl.ta = e.a; pl.tp = e.p; pl.crouch = !!e.c; pl.lean = e.l;
    pl.hp = e.h; pl.armor = e.r; pl.wpn = e.w; pl.al = !!e.al; pl.ads = !!e.ad; pl.prot = !!e.pr;
    pl.ex = !!e.ex; pl.helm = !!e.hm; pl.k = e.k; pl.d = e.d; pl.a = e.as; pl.cp = e.cp; pl.rt = e.rt; pl.sc = e.sc; pl.carry = e.cr; pl.gd = !!e.gd;
    pl.o = e.o || null; if (e.o) { pl.ck = e.o.ck; pl.sk = e.o.sk; } pl.sq = ro.sq;
    if (e.i === game.myId) {
      S.hp = e.h; S.armor = e.r; S.mines = e.mi; S.lasers = e.lm || 0; S.knives = e.kn || 0; S.carrying = e.cr; S.team = e.tm;
      S.exposed = !!e.ex; S.protectedUntil = e.pr ? t + 0.2 : 0; S.streak = e.st || 0; S.fx.helmet = !!e.hm; S.fx.wall = !!e.ww;
      if (!e.al) S.offer = null;
      if (S.golden && !e.gd) { S.golden = false; delete S.inv.golden; if (S.cur === 'golden') selectBest(); }
      if (S.alive && !e.al && S.phase === 'play') { /* death is signalled by the kill event; nothing to do */ }
    }
  }
  for (const id of [...S.players.keys()]) if (!seen.has(id)) S.players.delete(id);
  OB.onSnapshot(s);
  if (s.ev) for (const ev of s.ev) onEvent(ev);
}

function nameOf(id) { const p = S.players.get(id) || game.roster.get(id); return !p ? 'Unknown' : id !== game.myId && OB.hudCut() >= 3 ? 'Teammate' : p.name; }
function teamOf(id) { const p = S.players.get(id) || game.roster.get(id); return p ? (p.team != null ? p.team : p.tm) : 0; }
function teamMode() { return !!(game.match && MODES[game.mode] && MODES[game.mode].team); }

function listenerPos() { const b = S.body; return [b.x, b.y + S.eyeH, b.z]; }
function spatial(x, y, z, base = 1) {
  const L = listenerPos(), dx = x - L[0], dz = z - L[2], d = Math.hypot(dx, L[1] - y, dz);
  const pan = clamp((dx * Math.cos(S.yaw) - dz * Math.sin(S.yaw)) / (d + 0.1), -1, 1) * 0.8;
  let occ = 0; if (d > 2.5 && d < 60 && game.map && OB.active()) { const e = [L[0], L[1], L[2]], v = [dx / d, (y - L[1]) / d, dz / d]; if (raycast(game.map.boxes, e, v, d - 0.6)) { occ = 0.72; if (raycast(game.map.boxes, [e[0], e[1] + 2.6, e[2]], v, d - 0.6)) occ = 1; } }                      // a wall in between muffles it; less so if the way over the top is clear
  return { vol: clamp(base / (1 + d * 0.085 + d * d * 0.0016), 0.015, 1) * (1 - 0.45 * occ), pan, occ, d };
}

function onEvent(ev) {
  const t = now();
  if (OB.onEvent(ev)) return;
  switch (ev.e) {
    case 'shot': {
      const o = ev.o; const mine = ev.id === game.myId;
      const shooter = S.players.get(ev.id);
      let muzzle = o;
      if (mine) {
        const b = S.body, r = [Math.cos(S.yaw), 0, -Math.sin(S.yaw)], f = dirFromAngles(S.yaw, S.pitch), vm = S.vmMz;
        muzzle = [o[0] + r[0] * 0.22 + f[0] * 0.7, o[1] - 0.18 + f[1] * 0.7, o[2] + r[2] * 0.22 + f[2] * 0.7];
        if (vm && t - vm.t < 0.5) {                                  // start the trail where the muzzle is drawn on screen: unproject its viewmodel position onto the world camera's ray
          const up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], d = 1.0, tx = Math.tan(vm.fov / 2), px = vm.nx * tx * vm.asp * d, py = vm.ny * tx * d;
          muzzle = [vm.x + f[0] * d + r[0] * px + up[0] * py, vm.y + f[1] * d + r[1] * px + up[1] * py, vm.z + f[2] * d + r[2] * px + up[2] * py];
        }
      } else {
        const sp = spatial(o[0], o[1], o[2], 0.9);
        audio.play('gun:' + (ev.w === 'sentry' ? 'm4' : ev.w), sp);
        S.uFlash.set(ev.id, t + 0.07);
        if (shooter && shooter.mz && Math.hypot(shooter.mz[0] - o[0], shooter.mz[1] - o[1], shooter.mz[2] - o[2]) < 3) muzzle = shooter.mz;   // the soldier's drawn gun muzzle, not their eye
        if (shooter && !shooter.al) break;
        S.spotted.set(ev.id, t + 2);
      }
      if (S.mz && !(mine && OB.active())) S.mz.push({ x: muzzle[0], y: muzzle[1], z: muzzle[2], t });
      if (OB.active()) { let n = 0; for (const end of ev.ends) if (end[3] === 1) { spark(end, 3, [0.32, 0.02, 0.02], 2.5); if (n++ < 3) IMPACT.flesh(end, t); } }
      if (mine && !settings.access.reduceShake) S.fovKick = Math.min(1, (S.fovKick || 0) + 0.25 + (WEAPONS[ev.w] ? WEAPONS[ev.w].recoil * 7 : 0));
      if (mine && settings.gfx.particles) { const f = dirFromAngles(S.yaw, S.pitch), r = [Math.cos(S.yaw), 0, -Math.sin(S.yaw)], k = lerp(0.2, 0.05, S.adsT); IMPACT.muzzle(muzzle, [o[0] + f[0] * 0.42 + r[0] * k, o[1] + f[1] * 0.42 - lerp(0.12, 0.05, S.adsT), o[2] + f[2] * 0.42 + r[2] * k], f, r, t, ev.w !== 'launcher' && ev.w !== 'revolver'); }
      let pellet = 0;
      const col = WEAPONS[ev.w] ? hex(WEAPONS[ev.w].color) : [1, 1, 1];
      for (const end of ev.ends) {
        const len = Math.hypot(end[0] - muzzle[0], end[1] - muzzle[1], end[2] - muzzle[2]);
        if (len < 0.5) continue;
        S.tracers.push({ a: muzzle, b: end, t, life: window.__tracerLife || 0.1, col: ev.w === 'sniper' || ev.w === 'golden' ? col : [1, 0.95, 0.7], w: ev.w === 'sniper' ? 0.035 : 0.018 });
        if (len < (WEAPONS[ev.w] ? WEAPONS[ev.w].range - 1 : 100) && !end[3]) IMPACT.world(game.map.boxes, o, end, t, settings.gfx.particles ? 1 : 0.35, pellet++);
      }
      if (!mine) S.flashRemote = (S.flashRemote || new Map()).set(ev.id, t + 0.06);
      break;
    }
    case 'hit':
      if (ev.kill) S.killAt = t;
      if (ev.d) { if (t - (S.hitSumAt || 0) > 1.6) S.hitSum = 0; S.hitSum = (S.hitSum || 0) + ev.d; S.hitSumAt = t; S.hitOn = ev.v; }
      S.hitMark = t; S.hitKind = ev.kill ? 'kill' : ev.hs ? 'head' : 'hit';
      audio.play(ev.kill ? (ev.hs ? 'killhead' : 'kill') : ev.hs ? 'headshot' : 'hit');
      break;
    case 'dmg': {
      const fwd = ev.x * -Math.sin(S.yaw) + ev.z * -Math.cos(S.yaw), rgt = ev.x * Math.cos(S.yaw) + ev.z * -Math.sin(S.yaw);
      S.dmgInd.push({ ang: Math.atan2(rgt, fwd), t }); { const k = clamp(0.28 + (ev.a || 6) / 34, 0.28, 1); S.red = Math.min(1, Math.max(S.red || 0, 0) * 0.6 + k); S.redX = Math.sin(Math.atan2(rgt, fwd)); S.redY = -Math.cos(Math.atan2(rgt, fwd)); }
      S.shake = Math.min(1, S.shake + 0.5); audio.play('hurt');
      break;
    }
    case 'kill': {
      feed(ev);
      if (ev.v === game.myId) {
        S.alive = false; S.deadAt = t; S.killer = ev.a || 0; releaseDeath(ev);
        audio.play('die');
      }
      const v = S.players.get(ev.v);
      if (v) { spark([v.tx, v.ty + 1, v.tz], 14, [0.9, 0.1, 0.15], 4); v.death = pickDeath(v, ev, t); if (ev.v !== game.myId) { const sp = spatial(v.tx, v.ty + 1, v.tz, 1), land = v.death.type === 'blast' ? 900 : v.death.type === 'knee' ? 1000 : 650; audio.play('dieo', sp); setTimeout(() => audio.play('thud', sp), land); } }
      break;
    }
    case 'boom': {
      const sc = (ev.r || 4.5) / 4.5;
      S.booms.push({ x: ev.x, y: ev.y, z: ev.z, t, life: 0.65, sc });
      GORE.explosion(ev.x, ev.y, ev.z, sc, t); spark([ev.x, ev.y, ev.z], Math.round(26 * sc), [1, 0.6, 0.2], 9 * sc);
      const sp = spatial(ev.x, ev.y, ev.z, 1); audio.play('boom', sp);
      if (Math.hypot(ev.x - S.body.x, ev.z - S.body.z) < 12) S.shake = Math.min(1, S.shake + 0.8);
      break;
    }
    case 'melee': {
      const p = S.players.get(ev.id);
      if (ev.id !== game.myId) { if (p) { p.meleeAt = t; audio.play(ev.hit ? 'meleehit' : 'melee', spatial(p.tx, p.ty, p.tz, 0.7)); } }
      else if (ev.hit) audio.play('meleehit', { vol: 0.8 });
      break;
    }
    case 'throw': if (ev.id !== game.myId) audio.play('throw', spatial(ev.o[0], ev.o[1], ev.o[2], 0.6)); break;
    case 'tink': audio.play('tink', spatial(ev.x, ev.y, ev.z, 0.6)); spark([ev.x, ev.y, ev.z], 4, [1, 0.9, 0.6], 3); break;
    case 'mine': if (ev.id !== game.myId) { const p = S.players.get(ev.id); if (p) audio.play('mine', spatial(p.tx, p.ty, p.tz, 0.6)); } break;
    case 'pu': { const pk = game.map.pickups[ev.id]; if (pk && ev.by !== game.myId) audio.play('pickup', spatial(pk.x, pk.y, pk.z, 0.5)); break; }
    case 'pick': onPick(ev); break;
    case 'flag': onFlagEvent(ev); break;
    case 'intel':
      if (ev.by === game.myId) { toast(ev.kind === 'collect' ? 'INTEL SECURED +1' : 'INTEL DENIED', ev.kind === 'collect' ? '#8ef' : '#fc6'); audio.play('flag'); }
      break;
    case 'callack': PING.onAck(ev); break;
    case 'call': {
      if (ev.n) { PING.onCall(ev); break; }
      const c = CALLS.find(x => x.k === ev.k); if (!c) break;
      S.calls = S.calls.filter(x => x.id !== ev.id);
      S.calls.push({ id: ev.id, k: ev.k, p: ev.p, t });
      toast(`${ev.id === game.myId ? 'YOU' : nameOf(ev.id).toUpperCase()}: ${c.label.toUpperCase()}`, c.css);
      audio.play('callout');
      break;
    }
    case 'ksoffer': S.offer = { tier: ev.tier, opts: ev.opts, until: t + ev.ttl }; audio.play('callout'); break;
    case 'ksfail': toast('NO ROOM TO DEPLOY HERE', '#fc6'); break;
    case 'ksann': {
      const info = STREAK_INFO[ev.k], mine = ev.id === game.myId;
      if (mine) { S.offer = null; audio.play('flag'); banner(info.name.toUpperCase() + ' ONLINE', '#8ef', 1400); }
      else if (!teamMode() || teamOf(ev.id) === S.team) toast(`${nameOf(ev.id).toUpperCase()} CALLED IN ${info.name.toUpperCase()}`, '#8ef');
      else toast(`ENEMY ${info.name.toUpperCase()}`, '#f96');
      break;
    }
    case 'fx': if (ev.k === 'uav') S.fx.uav = t + ev.dur; else if (ev.k === 'radar') S.fx.radar = t + ev.dur; break;
    case 'camspot': {
      S.camAlert[ev.c] = t + 1.6; audio.play('camalert', spatial(ev.x, ev.y + 1.5, ev.z, 0.6));
      if (ev.id === game.myId) toast('SPOTTED BY A SECURITY CAMERA - EXPOSED FOR 5s', '#ff5a4a');
      else toast(`${nameOf(ev.id).toUpperCase()} TRIPPED A SECURITY CAMERA`, '#ff8a70');
      break;
    }
    case 'helmet': audio.play('tink', spatial(ev.x, ev.y, ev.z, 1)); spark([ev.x, ev.y, ev.z], 10, [0.9, 0.9, 1], 4); if (ev.id === game.myId) toast('HELMET ABSORBED A HEADSHOT', '#8ef'); break;
    case 'bite': audio.play('meleehit', spatial(ev.x, ev.y, ev.z, 0.7)); S.uFlash.set(ev.id, t + 0.25); break;
    case 'ukill': {
      spark([ev.x, ev.y, ev.z], 14, [1, 0.6, 0.2], 4); audio.play('tink', spatial(ev.x, ev.y, ev.z, 0.8));
      if (ev.a === game.myId) toast(`${STREAK_INFO[ev.k].name.toUpperCase()} DESTROYED`, '#ffd23f');
      break;
    }
    case 'golden':
      banner(ev.by === game.myId ? 'YOU HAVE THE GOLDEN GUN' : nameOf(ev.by).toUpperCase() + ' HAS THE GOLDEN GUN', '#ffd23f', 1800);
      audio.play('flag');
      break;
  }
}

function releaseDeath(ev) {
  const killer = ev.a ? nameOf(ev.a) : null;
  S.deadMsg = killer ? `ELIMINATED BY ${killer.toUpperCase()}` : 'YOU DIED';
  $('h-dead-msg').textContent = S.deadMsg;
  $('h-dead').classList.remove('hidden');
}

function onPick(ev) {
  const T = ev.kind;
  if (T === 'health') toast('+50 HEALTH', '#ff7b8b');
  else if (T === 'armor') toast('+50 ARMOR', '#7fb2ff');
  else if (T === 'mines') toast('PROXIMITY MINES', '#ffa060');
  else if (T === 'laser') toast('LASER MINES +2', '#ff6a8a');
  else if (T === 'knives') toast('THROWING KNIVES +3', '#dfe8f0');
  else if (T === 'item') {
    const k = OB.keyHint, tip = (a, t) => k(a) ? ` · ${t.replace('#', k(a))}` : '';
    const it = { medkit: ['MEDKIT' + tip('heal', 'HOLD # TO HEAL'), '#ff7b8b'], pills: ['PILLS' + tip('pills', '# FOR +50 TEMP HEALTH'), '#7dffb0'], pipe: ['PIPE BOMB' + tip('throwi', '# TO THROW'), '#ffb35c'], molotov: ['MOLOTOV' + tip('throwi', '# TO THROW'), '#ff8a4a'], bile: ['BILE JAR' + tip('throwi', '# TO THROW'), '#d8e05a'] }[ev.k];
    if (it) toast(it[0], it[1]);
  }
  else if (T === 'ammo') { for (const k of Object.keys(S.inv)) { const w = wdef(k); if (w.reserve !== Infinity && !w.noRefill) S.inv[k].reserve = w.reserve; } toast('AMMO', '#ffe66d'); }
  else if (T === 'weapon' || T === 'golden') {
    const id = ev.w, w = wdef(id);
    if (ev.drop) { delete S.inv[ev.drop]; if (S.cur === ev.drop) S.cur = id; }
    if (S.inv[id]) S.inv[id].reserve = w.reserve; else S.inv[id] = { mag: w.mag, reserve: w.reserve };
    if (id === 'golden') S.golden = true;
    toast(w.name, w.color);
    if (id === 'golden' || slotOf(S.cur) === 'side' && slotOf(id) !== 'melee' || w.cat === 'heavy' || S.cur === id) selectWeapon(id, true);
    game.emit('parts'); audio.play('weapon'); return;
  }
  audio.play('pickup');
}

function onFlagEvent(ev) {
  const mine = S.team, ownFlag = ev.team === mine, who = ev.by ? nameOf(ev.by) : '';
  const youDid = ev.by === game.myId;
  const lines = {
    taken: ownFlag ? [`YOUR FLAG WAS TAKEN BY ${who}`, '#ff6a6a', 'lost'] : [youDid ? 'YOU TOOK THE ENEMY FLAG' : `${who} TOOK THE ENEMY FLAG`, '#7fe0ff', 'flag'],
    dropped: [ownFlag ? 'YOUR FLAG IS DROPPED' : 'ENEMY FLAG DROPPED', '#ffd23f', 'flag'],
    returned: [ownFlag ? 'YOUR FLAG WAS RETURNED' : 'ENEMY FLAG RETURNED', '#9f9', 'flag'],
    captured: [ownFlag ? 'ENEMY CAPTURED YOUR FLAG' : (youDid ? 'YOU CAPTURED THE FLAG' : `${who} CAPTURED THE FLAG`), ownFlag ? '#ff6a6a' : '#7fe0ff', ownFlag ? 'lost' : 'capture'],
  };
  const l = lines[ev.kind]; if (!l) return;
  banner(l[0], l[1], 1800); audio.play(l[2]);
}

// ------------------------------------------------------------------ effects
const IMPACT = createImpacts(); window.__impacts = IMPACT;
const GORE = createGore(() => (game.map ? game.map.boxes : [])); window.__gore = GORE;
function spark(p, n, col, speed) {
  if (!settings.gfx.particles) n = Math.ceil(n / 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, b = Math.random() * 0.9 + 0.1, s = speed * (0.4 + Math.random());
    S.sparks.push({ x: p[0], y: p[1], z: p[2], vx: Math.cos(a) * b * s, vy: Math.random() * s * 0.8 + 0.5, vz: Math.sin(a) * b * s, t: now(), life: 0.35 + Math.random() * 0.4, col });
  }
  if (S.sparks.length > 500) S.sparks.splice(0, S.sparks.length - 500);
}

/** Choose how a killed player falls: thrown by blasts, dropped to the knees by blades, knocked back by headshots and heavy guns, crumpled otherwise. */
function pickDeath(v, ev, t) {
  const atk = ev.a && S.players.get(ev.a);
  let px = 0, pz = 0;
  if (atk) { px = v.tx - atk.tx; pz = v.tz - atk.tz; }
  if (Math.hypot(px, pz) < 0.05) { px = -Math.sin(v.ta || 0); pz = -Math.cos(v.ta || 0); }   // no known source: fall the way the victim faces
  const l = Math.hypot(px, pz) || 1; px /= l; pz /= l;
  const facing = [-Math.sin(v.ta || 0), -Math.cos(v.ta || 0)], towards = px * facing[0] + pz * facing[1];     // > 0: pushed the way the victim faces (shot from behind)
  const w = ev.w;
  let type = towards > 0 ? 'fwd' : 'back', big = false;
  if (w === 'mine' || w === 'laser' || w === 'launcher') type = 'blast';
  else if (w === 'melee' || w === 'knife') type = 'knee';
  else if (ev.hs) type = towards > 0 ? 'fwd' : 'back';
  else if (w === 'shotgun' || w === 'mossberg' || w === 'spas') { type = 'back'; big = true; }
  else if (w === 'fall') type = 'fwd';
  return { type, push: [px, pz], t0: t, hs: !!ev.hs, big };
}

function feed(ev) {
  const el = $('h-feed');
  const row = document.createElement('div'); row.className = 'feedrow';
  const tm = teamMode();
  const colorFor = (id) => tm ? teamInfo(teamOf(id)).css : (id === game.myId ? '#ffd23f' : '#e9edf3');
  if (ev.v === 0 && !ev.cls) return;
  const wn = INF[ev.w] ? INF[ev.w].name.toUpperCase() : ev.w === 'bleed' ? 'BLED OUT' : ev.w === 'acid' ? 'ACID' : ev.w === 'rock' ? 'ROCK' : ev.w === 'fire' ? 'FIRE' : ev.w === 'shove' ? 'SHOVE' : ev.w === 'mine' ? 'MINE' : ev.w === 'laser' ? 'LASER MINE' : ev.w === 'melee' ? 'MELEE' : OB.active() && MELEE[ev.w] ? MELEE[ev.w].name : ev.w === 'knife' ? 'KNIFE' : ev.w === 'fall' ? 'FELL' : ev.w === 'dog' ? 'ATTACK DOG' : ev.w === 'sentry' ? 'SENTRY GUN' : ev.w === 'rats' ? 'RAT SWARM' : ev.w === 'clone' ? 'CLONE' : (WEAPONS[ev.w] ? WEAPONS[ev.w].name : ev.w);
  const a = ev.a ? `<b style="color:${colorFor(ev.a)}">${esc(nameOf(ev.a))}</b>` : '';
  const vn = ev.v === 0 ? (INF[ev.cls] ? INF[ev.cls].name : 'Infected') : nameOf(ev.v) + (ev.cls && INF[ev.cls] ? ' (' + INF[ev.cls].name + ')' : '');
  row.innerHTML = `${a}<span class="fw">${esc(wn)}${ev.hs ? ' ✦' : ''}</span><b style="color:${ev.v === 0 ? '#ff8a6a' : colorFor(ev.v)}">${esc(vn)}</b>`;
  if (ev.a === game.myId || ev.v === game.myId) row.classList.add('mine');
  el.prepend(row);
  setTimeout(() => row.remove(), 6000);
  while (el.children.length > 6) el.lastChild.remove();
}

let bannerTimer = 0, toastTimer = 0;
export function banner(text, color = '#fff', ms = 1500) {
  const b = $('h-banner'); b.textContent = text; b.style.color = color; b.classList.add('show');
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => b.classList.remove('show'), ms);
}
function toast(text, color = '#fff') {
  const b = $('h-toast'); b.textContent = text; b.style.color = color; b.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => b.classList.remove('show'), 1400);
}

// ------------------------------------------------------------------ callout wheel
// Hold the callout key, flick the mouse (or right stick) towards an option, release to send it where the crosshair points.
const CALLS = [
  { k: 'attack', label: 'Attack', css: '#ff8a3d' }, { k: 'enemy', label: 'Enemy spotted', css: '#ff4a4a' },
  { k: 'help', label: 'Need help', css: '#ffd23f' }, { k: 'move', label: 'Going here', css: '#7dff9b' },
  { k: 'defend', label: 'Defend', css: '#5db0ff' }, { k: 'ping', label: 'Ping', css: '#ffffff' },
];
const WHEEL_R = 90, NAMES = { go: 'Go here', danger: 'Danger', hold: 'Hold here', regroup: 'On me', help: 'Help me', thanks: 'Thanks' };
/** Outbreak's own wheel, or the arena's. */
const wheelAt = (i) => OB.active() ? { k: WHEEL[i], label: NAMES[WHEEL[i]], css: PINGS[WHEEL[i]].c } : CALLS[i];
function buildWheel() {
  const el = $('callwheel'); if (!el || el.dataset.built) return; el.dataset.built = '1';
  CALLS.forEach((c, i) => {
    const a = i * Math.PI / 3, b = document.createElement('div');
    b.className = 'sector'; b.dataset.i = i; b.textContent = c.label; b.style.setProperty('--c', c.css);
    b.style.left = `calc(50% + ${Math.sin(a) * 118}px)`; b.style.top = `calc(50% - ${Math.cos(a) * 118}px)`;
    el.appendChild(b);
  });
}
function openWheel() {
  if (!teamMode()) { toast('CALLOUTS ARE FOR TEAM MODES', '#aaa'); return; }
  const w = S.wheel; $('callwheel').querySelectorAll('.sector').forEach((el, i) => { const c = wheelAt(i); el.textContent = c.label; el.style.setProperty('--c', c.css); });
  w.open = true; w.x = w.y = 0; w.sel = -1; w.shown = -2;
  $('callwheel').classList.remove('hidden');
}
function closeWheel(sendIt) {
  const w = S.wheel; if (!w.open) return;
  w.open = false; $('callwheel').classList.add('hidden');
  if (!sendIt) return; if (OB.active()) { if (w.sel >= 0) PING.pick(WHEEL[w.sel]); return; }
  sendCall(w.sel >= 0 ? CALLS[w.sel].k : 'ping');
}
function sendCall(k) {
  const o = eyePos(), d = dirFromAngles(S.yaw, S.pitch), h = raycast(game.map.boxes, o, d, 150);
  if (!h) { toast('NO TARGET IN RANGE', '#aaa'); return; }
  const t = h.t - 0.05;
  send({ t: 'call', k, p: [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t] });
}
function updateWheel() {
  const w = S.wheel; if (!w.open) return;
  const [dx, dy] = mouseDelta();
  if (input.usingPad && (input.pad.rx || input.pad.ry)) { w.x = input.pad.rx * WHEEL_R; w.y = input.pad.ry * WHEEL_R; }
  else { w.x += dx * 0.9; w.y += dy * 0.9; const m = Math.hypot(w.x, w.y); if (m > WHEEL_R) { w.x *= WHEEL_R / m; w.y *= WHEEL_R / m; } }
  const mag = Math.hypot(w.x, w.y);
  w.sel = mag < 32 ? -1 : (Math.round(Math.atan2(w.x, -w.y) / (Math.PI / 3)) + 6) % 6;
  if (w.shown !== w.sel) {
    w.shown = w.sel;
    $('callwheel').querySelectorAll('.sector').forEach(el => el.classList.toggle('sel', +el.dataset.i === w.sel));
    $('cw-label').textContent = w.sel >= 0 ? wheelAt(w.sel).label : OB.active() ? '' : 'Ping';
  }
  $('cw-knob').style.transform = `translate(${w.x * 0.5}px, ${w.y * 0.5}px)`;
}

// ------------------------------------------------------------------ weapons
function owned() { return [...WEAPON_ORDER, ...MELEE_IDS].filter(w => S.inv[w]); }
/** A weapon's numbers: in Outbreak with the campaign's values and the player's gunsmith parts. */
const wdef = (id) => (OB.active() ? OB.weapon(id) : WEAPONS[id]);
function selectWeapon(id, silent) {
  if (!S.inv[id] || id === S.cur && !silent) return;
  S.cur = id; S.reloadEnd = 0; S.switchEnd = now() + 0.3 * ((wdef(id) || {}).swap || 1); S.vmKick = 0.5;
  if (!silent) audio.play('click');
}
function digitSwitch(dig) {
  const cat = CATEGORIES[dig - 1]; if (!cat) return;
  const list = WEAPON_ORDER.filter(w => S.inv[w] && WEAPONS[w].cat === cat);
  if (!list.length) return;
  selectWeapon(list[(list.indexOf(S.cur) + 1) % list.length]);
}
function selectBest() { const o = owned(); selectWeapon(o[o.length - 1] || 'pistol', true); }
function cycleWeapon(dir) {
  const o = owned(); if (o.length < 2) return;
  const i = o.indexOf(S.cur); selectWeapon(o[(i + dir + o.length) % o.length]);
}
/** Seconds to reload, with the arms as they are. */
const reloadFor = (w) => w.reload * (OB.armBroken() ? LIMB.hands : 1);
function startReload() {
  const w = wdef(S.cur), inv = S.inv[S.cur];
  if (!inv || S.reloadEnd || inv.mag >= w.mag || inv.reserve <= 0) return;
  if (OB.active()) send({ t: 'rl' }); S.reloadEnd = now() + reloadFor(w); S.rlCues = new Set(); if (audio.hasSample('reload')) audio.play('reload');
}
function finishReload() {
  const w = wdef(S.cur), inv = S.inv[S.cur];
  if (inv) { const take = Math.min(w.mag - inv.mag, inv.reserve); inv.mag += take; if (inv.reserve !== Infinity) inv.reserve -= take; }
  S.reloadEnd = 0;
}

function eyePos() {
  const b = S.body;
  let ox = 0, oz = 0;
  if (Math.abs(S.leanVis) > 0.01) {
    const rx = Math.cos(S.yaw), rz = -Math.sin(S.yaw), want = S.leanVis * 0.42;
    const eye = [b.x, b.y + S.eyeH, b.z];
    const h = raycast(game.map.boxes, eye, [Math.sign(want) * rx, 0, Math.sign(want) * rz], Math.abs(want) + 0.25);
    const use = h ? Math.max(0, h.t - 0.25) * Math.sign(want) : want;
    ox = rx * use; oz = rz * use;
  }
  return [b.x + ox, b.y + S.eyeH, b.z + oz];
}

function tryFire(t, pressed, held) {
  const w = wdef(S.cur), inv = S.inv[S.cur];
  if (!inv || S.phase !== 'play' || t < S.switchEnd) return;
  const want = w.auto ? held : pressed;
  if (!want) return;
  if (w.kind === 'melee') {
    if (t - S.lastShot < 1 / w.rate * (OB.armBroken() ? LIMB.swing : 1)) return; S.lastShot = t; S.swingAt = t; S.swingN = (S.swingN || 0) + 1;
    send({ t: 'swing', w: S.cur }); audio.play('melee', { vol: w.rate < 1 ? 1 : 0.75 }); return;
  }
  if (S.reloadEnd) return;
  if (inv.mag <= 0) { if (pressed) audio.play('empty'); startReload(); return; }
  if (t - S.lastShot < 1 / w.rate) return;
  S.lastShot = t; inv.mag--;
  const ads = actionDown('ads') && !(S.sprintT > 0.5);
  const o = eyePos(), d = dirFromAngles(S.yaw, S.pitch);
  send({ t: 'fire', w: S.cur, o, d, ad: ads });
  audio.play('gun:' + S.cur, { vol: 0.8 * (OB.active() && w.noise < 1 ? 0.5 : 1) }); if (!['revolver', 'launcher'].includes(S.cur)) audio.play('brass', { vol: 0.6, pan: 0.4, delay: 0.34 + Math.random() * 0.2 });
  const kick = w.recoil * (OB.armBroken() ? LIMB.kick : 1) * (ads ? 0.6 : 1) * (w.bipod && S.body.crouch ? w.bipod : 1) * (0.85 + Math.random() * 0.3);
  S.pitch = Math.min(1.5, S.pitch + kick); S.rcAcc += kick; S.yaw += (Math.random() - 0.5) * kick * 0.6;
  kickGun(w, ads); S.vmKick = Math.min(1, S.vmKick + 0.5 + w.recoil * 10); S.flash = w.noFlash ? 0 : t + 0.05;
  if (!settings.access.reduceShake) S.shake = Math.min(1, S.shake + w.recoil * 6);
  if (inv.mag <= 0 && inv.reserve > 0) setTimeout(() => { if (S.alive) startReload(); }, 150);
}

function placeMine(t) {
  if (!S.alive || S.phase !== 'play' || S.mines <= 0 || t < S.mineCd) return;
  const o = eyePos(), d = dirFromAngles(S.yaw, S.pitch);
  const h = raycast(game.map.boxes, o, d, 4.5);
  if (!h) { toast('NO SURFACE IN RANGE', '#aaa'); S.mineCd = t + 0.4; return; }
  const tt = Math.max(0.1, h.t - 0.03);
  send({ t: 'mine', p: [o[0] + d[0] * tt, o[1] + d[1] * tt, o[2] + d[2] * tt], n: h.n });
  S.mineCd = t + 0.6; audio.play('mine');
}

function placeLaser(t) {
  if (!S.alive || S.phase !== 'play' || t < S.mineCd) return;
  if (S.lasers <= 0) { toast('NO LASER MINES', '#aaa'); S.mineCd = t + 0.4; return; }
  const o = eyePos(), d = dirFromAngles(S.yaw, S.pitch);
  const h = raycast(game.map.boxes, o, d, 4.5);
  if (!h) { toast('NO SURFACE IN RANGE', '#aaa'); S.mineCd = t + 0.4; return; }
  const tt = Math.max(0.1, h.t - 0.03);
  send({ t: 'laser', p: [o[0] + d[0] * tt, o[1] + d[1] * tt, o[2] + d[2] * tt], n: h.n });
  S.mineCd = t + 0.6; audio.play('laser');
}
function throwKnife(t) {
  if (!S.alive || S.phase !== 'play' || S.knives <= 0 || t < S.knifeCd) return;
  S.knifeCd = t + GADGETS.knife.cooldown + 0.05;
  send({ t: 'throw', o: eyePos(), d: dirFromAngles(S.yaw, S.pitch) });
  S.meleeAt = t - 0.1; audio.play('throw', { vol: 0.8 });
}
function doMelee(t) {
  if (!S.alive || S.phase !== 'play' || t < S.meleeCd) return;
  S.meleeCd = t + GADGETS.melee.cooldown; S.meleeAt = t;
  send({ t: 'melee' }); audio.play('melee');
}

// ------------------------------------------------------------------ per-frame local update
function controlling() { return game.view === 'match' && (input.locked || (input.usingPad && input.pad.connected && !game.paused)); }

function updateLocal(dt, t) {
  const b = S.body;
  const wDef = wdef(S.cur) || WEAPONS.pistol;
  const ctl = controlling();

  // mouse / stick look, scaled by zoom so ADS aiming feels consistent
  const ads = (ctl && actionDown('ads') || window.__ads) && S.alive && !S.reloadEnd && !OB.isInfected() && wDef.kind !== 'melee';
  S.adsT = lerp(S.adsT, ads ? 1 : 0, 1 - Math.exp(-dt * 14 / (wDef.aim || 1)));
  const zoom = lerp(1, wDef.zoom, S.adsT);
  if (OB.active()) {                                                                                           // a tap points out what is under the crosshair, holding opens the wheel
    const can = ctl && PING.canPing(), w = S.wheel, dn = can && actionDown('call'); if (can && actionPressed('call')) w.at = t;
    if (dn && w.at && !w.open && t - w.at > 0.22) { w.at = 0; openWheel(); } if (!dn && w.at) { w.at = 0; if (can) PING.tap(); } if (w.open && !dn) closeWheel(can);
  } else {
    if (ctl && S.alive && actionPressed('call')) openWheel();
    if (S.wheel.open && !(ctl && S.alive && actionDown('call'))) closeWheel(S.alive && ctl);
  }
  updateWheel();
  if (ctl && S.alive && !S.wheel.open) {
    const [dx, dy] = mouseDelta();
    const sens = 0.0022 * settings.mouse.sens * (ads ? settings.mouse.adsMult : 1) / zoom;
    S.yaw -= dx * sens; S.pitch -= dy * sens * (settings.mouse.invert ? -1 : 1);
    const ps = 2.9 * settings.pad.sens * dt / zoom;
    S.yaw -= input.pad.rx * Math.abs(input.pad.rx) * ps * (1.2);
    S.pitch -= input.pad.ry * Math.abs(input.pad.ry) * ps * 0.8 * (settings.pad.invert ? -1 : 1);
    S.pitch = clamp(S.pitch, -1.5, 1.5);
    // recoil recovery
    const rec = Math.min(S.rcAcc, S.rcAcc * dt * 5 + dt * 0.02); S.pitch -= rec; S.rcAcc -= rec;
  }
  if (OB.armBroken() && S.alive && S.phase === 'play') {                                                      // a broken arm cannot hold the sights still
    const k = actionDown('ads') ? 1 : 0.6, w = [(Math.sin(t * 1.9) + 0.55 * Math.sin(t * 4.3 + 1)) * 0.011 * k, (Math.sin(t * 2.6 + 2) + 0.5 * Math.sin(t * 5.1)) * 0.008 * k], p = S.hurtSway || w; S.yaw += w[0] - p[0]; S.pitch = clamp(S.pitch + w[1] - p[1], -1.5, 1.5); S.hurtSway = w;
  } else S.hurtSway = null;
  if (S.yaw > Math.PI) S.yaw -= Math.PI * 2; else if (S.yaw < -Math.PI) S.yaw += Math.PI * 2;

  // movement
  if (S.alive && S.phase !== 'ended') {
    let f = 0, r = 0, jump = false, crouch = false, sprint = false;
    if (ctl) {
      f = (actionDown('forward') ? 1 : 0) - (actionDown('back') ? 1 : 0) - input.pad.ly;
      r = (actionDown('right') ? 1 : 0) - (actionDown('left') ? 1 : 0) + input.pad.lx;
      jump = actionDown('jump'); crouch = actionDown('crouch');
      sprint = actionDown('sprint') && f > 0.3 && !ads && !crouch && !(OB.active() && actionDown('fire'));
    }
    const mo = OB.active() ? OB.moveOpts(t, sprint, dt) : null;
    if (mo) { sprint = false; if (mo.lock) { f = r = 0; jump = false; crouch = OB.isDown(); } }
    const wasG = b.grounded, vy0 = b.vy;
    if (mo && mo.fly) {                                                                    // a ghost: straight where you look, through walls and doors
      const k = 1 - Math.exp(-dt * 9), v = ctl && actionDown('sprint') ? 24 : 11, cp = Math.cos(S.pitch), sy = Math.sin(S.yaw), cy = Math.cos(S.yaw), ff = clamp(f, -1, 1), rr = clamp(r, -1, 1), up = (jump ? 1 : 0) - (crouch ? 1 : 0), hx = game.map.hx - 0.6, hz = game.map.hz - 0.6;
      b.vx += ((-sy * cp * ff + cy * rr) * v - b.vx) * k; b.vy += ((Math.sin(S.pitch) * ff + up * 0.7) * v - b.vy) * k; b.vz += ((-cy * cp * ff - sy * rr) * v - b.vz) * k;
      b.x = clamp(b.x + b.vx * dt, -hx, hx); b.y = clamp(b.y + b.vy * dt, 0, game.map.open ? 16 : Math.max(2, (game.map.roofY || 8) - 2)); b.z = clamp(b.z + b.vz * dt, -hz, hz); b.grounded = false; b.crouch = false;
    } else stepBody(OB.active() ? OB.bodyBoxes() : game.map.boxes, b, { f: clamp(f, -1, 1), r: clamp(r, -1, 1), yaw: S.yaw, jump, crouch, ads, sprint, wall: S.fx.wall || !!(mo && mo.wall), speed: mo && mo.speed, jumpV: mo && mo.jumpV, air: mo && mo.air, crouchSpeed: mo && mo.crouchSpeed }, dt);
    if (mo && mo.lock) OB.followServer(dt);
    S.sprintT = lerp(S.sprintT || 0, (sprint || mo && mo.sprinting) && Math.hypot(b.vx, b.vz) > 5 ? 1 : 0, 1 - Math.exp(-dt * 9));
    if (!wasG && b.grounded && vy0 < -5) { audio.play('land', { vol: clamp(-vy0 / 14, 0.2, 1) }); S.landDip = clamp(-vy0 / 40, 0.05, 0.25); }
    if (wasG && !b.grounded && b.vy > 3) audio.play('jump');
    const sp = Math.hypot(b.vx, b.vz);
    if (b.grounded && sp > 1) { S.stepDist += sp * dt; if (S.stepDist > (b.crouch ? 2.8 : S.sprintT > 0.5 ? 2.6 : 2.2)) { S.stepDist = 0; audio.play(S.weather === 'rain' && R.roofAt(b.x, b.z) < b.y + 0.3 ? 'stepwet' : OB.active() && OB.indoors() ? 'stepin' : 'step', { vol: b.crouch ? 0.3 : 1 }); } S.bob += sp * dt * 1.7; }
    const leanT = ctl ? (actionDown('leanR') ? 1 : 0) - (actionDown('leanL') ? 1 : 0) : 0;
    S.lean = leanT; S.leanVis = lerp(S.leanVis, S.lean, 1 - Math.exp(-dt * 14));
    const obEye = OB.active() ? OB.eyeHeight() : null;
    S.eyeH = lerp(S.eyeH, obEye != null ? obEye : b.crouch ? P.eyec : P.eye, 1 - Math.exp(-dt * 16));

    // weapons
    if (OB.active()) {
      const fw = OB.forcedWeapon(); if (fw && S.cur !== fw && S.inv[fw]) selectWeapon(fw, true);
      OB.actions(t, ctl, eyePos());
      if (ctl && !OB.isInfected()) {
        const dig = digitPressed(), prim = owned().find(w => slotOf(w) === 'main'), side = owned().find(w => slotOf(w) === 'side') || 'pistol', arm = owned().find(w => slotOf(w) === 'melee');
        if (!fw) { if (dig === 1 && prim) selectWeapon(prim); if (dig === 2) selectWeapon(side); if (dig === 3 && arm) selectWeapon(arm); if (actionPressed('next') || actionPressed('prev')) cycleWeapon(1); }
        if (actionPressed('reload')) startReload();
        if (actionPressed('melee')) doMelee(t);
        if (OB.canFire()) tryFire(t, actionPressed('fire'), actionDown('fire'));
      }
    } else if (ctl) {
      const dig = digitPressed();
      if (dig && S.offer && t < S.offer.until && S.offer.opts[dig - 1]) send({ t: 'ks', k: S.offer.opts[dig - 1] });
      else if (dig) digitSwitch(dig);
      if (actionPressed('next')) cycleWeapon(1);
      if (actionPressed('prev')) cycleWeapon(-1);
      if (actionPressed('reload')) startReload();
      if (actionPressed('mine')) placeMine(t);
      if (actionPressed('laser')) placeLaser(t);
      if (actionPressed('knife')) throwKnife(t);
      if (actionPressed('melee')) doMelee(t);
      if (!S.wheel.open) tryFire(t, actionPressed('fire'), actionDown('fire'));
    }
    if (S.reloadEnd && t >= S.reloadEnd) finishReload();
    if (S.cur === 'golden' && !S.golden) selectBest();
  }
  settleGun(dt); S.vmKick = Math.max(0, S.vmKick - dt * 7); S.fovKick = Math.max(0, (S.fovKick || 0) - dt * 6);
  { let dy = S.yaw - (S.swayYaw ?? S.yaw); if (dy > Math.PI) dy -= Math.PI * 2; else if (dy < -Math.PI) dy += Math.PI * 2; const k = 1 - Math.exp(-dt * 12), cap = (v) => clamp(v / Math.max(dt, 0.004), -6, 6);      // the gun trails behind quick turns
    S.swX = lerp(S.swX || 0, cap(dy), k); S.swY = lerp(S.swY || 0, cap(S.pitch - (S.swayPitch ?? S.pitch)), k); S.swayYaw = S.yaw; S.swayPitch = S.pitch; }
  S.shake = Math.max(0, S.shake - dt * 2.5);
  S.landDip = Math.max(0, S.landDip - dt * 0.6);

  // send state to the server at 30 Hz
  if (S.alive && game.view === 'match' && t - S.lastSend > 1 / 30) {
    S.lastSend = t;
    send({ t: 'in', x: round2(b.x), y: round2(b.y), z: round2(b.z), a: round2(S.yaw), p: round2(S.pitch), c: b.crouch ? 1 : 0, l: round2(S.leanVis), ad: ads ? 1 : 0, w: S.cur, ...(OB.active() && OB.OB.sprinting ? { sp: 1 } : null), vx: round2(b.vx), vz: round2(b.vz), fl: OB.OB.light ? 1 : 0 });
  }
}
const round2 = (v) => Math.round(v * 100) / 100;

function updateRemotes(dt, t) {
  const k = 1 - Math.exp(-dt * 18);
  for (const p of S.players.values()) {
    if (p.id === game.myId) continue;
    const ox = p.rx, oz = p.rz;
    p.rx = lerp(p.rx, p.tx, k); p.ry = lerp(p.ry, p.ty, k); p.rz = lerp(p.rz, p.tz, k);
    p.ra += angDiff(p.ra, p.ta) * k; p.rp = lerp(p.rp, p.tp, k);
    const sp = Math.hypot(p.rx - ox, p.rz - oz) / Math.max(dt, 0.001);
    p.speed = lerp(p.speed, sp, 1 - Math.exp(-dt * 8)); p.walk += p.speed * dt * 1.6;
  }
}

// ------------------------------------------------------------------ camera
function computeCamera(dt, t) {
  const aspect = canvas.width / canvas.height;
  const baseH = settings.gfx.fov * Math.PI / 180;
  const baseV = 2 * Math.atan(Math.tan(baseH / 2) / aspect);
  const wDef = wdef(S.cur) || WEAPONS.pistol;
  const zoom = lerp(1, wDef.zoom, S.adsT);
  let fov = 2 * Math.atan(Math.tan(baseV / 2) / zoom) * (1 + 0.05 * (S.sprintT || 0) + 0.018 * (S.fovKick || 0));
  const b = S.body;
  if (game.view !== 'match') {
    // slow orbit around the map for the menu / lobby backdrop
    const a = t * 0.08, r = 40;
    return { x: Math.sin(a) * r, y: 22, z: Math.cos(a) * r, yaw: a, pitch: -0.42, roll: 0, fov: baseV, orbit: true };
  }
  if (!S.alive && OB.active()) {
    const mate = [...S.players.values()].filter(p => p.id !== game.myId && p.al && p.team === S.team && p.o && p.o.st !== ST.GHOST).sort((a, b) => a.id - b.id)[0];
    if (mate && t - S.deadAt > 1.5) { const back = 2.6, ax = mate.rx + Math.sin(mate.ra) * back, az = mate.rz + Math.cos(mate.ra) * back; return { x: ax, y: mate.ry + 2.1, z: az, yaw: mate.ra, pitch: -0.25, roll: 0, fov, spectate: mate.id }; }
    const fall = Math.min(1, (t - S.deadAt) * 3);
    return { x: b.x, y: b.y + lerp(S.eyeH, 0.35, fall), z: b.z, yaw: S.yaw, pitch: lerp(S.pitch, -0.2, fall), roll: 0.5 * fall, fov };
  }
  if (!S.alive) {
    const kp = S.killer && S.players.get(S.killer);
    if (kp && kp.al && t - S.deadAt > 0.5) {
      return { x: kp.rx, y: kp.ry + (kp.crouch ? P.eyec : P.eye), z: kp.rz, yaw: kp.ra, pitch: kp.rp, roll: 0, fov, killcam: kp.id };
    }
    const fall = Math.min(1, (t - S.deadAt) * 3);
    return { x: b.x, y: b.y + lerp(S.eyeH, 0.35, fall), z: b.z, yaw: S.yaw, pitch: lerp(S.pitch, -0.2, fall), roll: 0.5 * fall, fov };
  }
  if (OB.active() && OB.third()) {                                                        // behind yourself: you can look round, and nothing else
    const p = clamp(S.pitch, -0.9, 0.35) - 0.16, o = [b.x, b.y + 1.15, b.z], ray = (a) => { const d = [Math.sin(a) * Math.cos(p), -Math.sin(p), Math.cos(a) * Math.cos(p)], w = raycast(game.map.boxes, o, d, 3.7); return [d, w ? Math.max(0.5, w.t - 0.25) : 3.4]; };
    if (!S.outT) S.outA = 0; if (t > (S.outLook || 0)) { S.outLook = t + 0.25; let best = 0, room = 0; for (const q of [S.outWant || 0, 0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5]) { const r = ray(S.yaw + q)[1]; if (r > room + 0.4) { room = r; best = q; } if (r > 2.5) break; } S.outWant = best; if (!S.outT) S.outA = best; }       // a wall at your back: look from the side instead
    S.outT = Math.min(1, (S.outT || 0) + dt * 5); S.outA += ((S.outWant || 0) - S.outA) * (1 - Math.exp(-dt * 6)); const a = S.yaw + S.outA, [d, room] = ray(a), far = Math.min(room, 3.4 * (S.outT * (2 - S.outT)) + 0.3);
    return { x: o[0] + d[0] * far, y: Math.max(b.y + 0.3, o[1] + d[1] * far), z: o[2] + d[2] * far, yaw: a, pitch: p, roll: 0, fov: 2 * Math.atan(Math.tan(baseV / 2)), outside: true };
  }
  S.outT = 0; S.flatT = lerp(S.flatT || 0, OB.active() ? OB.floored() : 0, 1 - Math.exp(-dt * 11));
  const e = eyePos(); if (S.flatT > 0.01) e[1] = lerp(e[1], b.y + 0.28, S.flatT);
  let bobY = 0, bobX = 0;
  if (!settings.access.reduceShake && b.grounded) { const sp = Math.min(1, Math.hypot(b.vx, b.vz) / 8); bobY = Math.sin(S.bob * 2) * 0.025 * sp; bobX = Math.cos(S.bob) * 0.012 * sp; }
  const sh = settings.access.reduceShake ? 0 : S.shake * LIVE.shake;
  const jx = (Math.random() - 0.5) * 0.02 * sh, jy = (Math.random() - 0.5) * 0.02 * sh;
  return { x: e[0] + Math.cos(S.yaw) * bobX, y: e[1] + bobY - S.landDip, z: e[2] - Math.sin(S.yaw) * bobX, yaw: S.yaw + jx, pitch: S.pitch + jy + (S.flatT || 0) * 0.38, roll: -S.leanVis * 0.13 + (S.flatT || 0) * 0.32, fov };
}

// ------------------------------------------------------------------ rendering
/** The gun has a lens of its own, longer than the eye's: seen through the wide one, whatever is close stretches towards the corner. */
const vmFov = (cam) => Math.max(0.5, cam.fov * 0.50 + 0.08), NOKICK = { z: 0, p: 0, y: 0, r: 0 };
/** Recoil is a blow and three springs: back into the shoulder, up, and a little to one side; each overshoots once and settles. */
function kickGun(w, ads) { const K = S.rk ||= { z: 0, p: 0, y: 0, r: 0, vz: 0, vp: 0, vy: 0, vr: 0 }, f = (0.55 + Math.min(1.3, w.recoil * 16)) * (ads ? 0.55 : 1), s = Math.random() < 0.5 ? -1 : 1, q = 0.7 + Math.random() * 0.6; K.vz += 1.75 * f; K.vp += 2.3 * f; K.vy += s * 0.55 * f * q; K.vr -= s * 1.5 * f * q; }
function settleGun(dt) { const K = S.rk; if (!K) return; for (let i = 0, n = Math.max(1, Math.ceil(dt / 0.004)), h = Math.min(0.1, dt) / n; i < n; i++) for (const [k, st, da] of [['z', 520, 27], ['p', 360, 21], ['y', 300, 19], ['r', 330, 17]]) { K['v' + k] += (-st * K[k] - da * K['v' + k]) * h; K[k] += K['v' + k] * h; } K.z = clamp(K.z, -0.02, 0.085); K.p = clamp(K.p, -0.05, 0.26); }
function drawViewmodel(t, cam) { if (window.__noVm || cam.outside) return;                 // test hook: pictures without the gun
  if (!S.alive || game.view !== 'match' || window.__showcase) return;
  if (OB.active() && (OB.isInfected() || (S.players.get(game.myId) || {}).o && (S.players.get(game.myId).o.st === ST.PINNED || S.players.get(game.myId).o.fl))) { OB.drawViewmodel(R, t, cam); return; }
  const id = S.cur, w = wdef(id), gun = GUNS[id] || MELEE_GUNS[id], kit = OB.active() && !MELEE[id] ? OB.kitOf(id) : null; if (!gun) return;
  if ((w.scoped ?? id === 'sniper') && S.adsT > 0.7) return;                     // scope overlay replaces the model
  const b = S.body, sp = Math.min(1, Math.hypot(b.vx, b.vz) / 8) * (b.grounded ? 1 : 0.3);
  const bob = settings.access.reduceShake ? 0 : 1;
  const a = S.adsT;
  const line = kit && scopeLine(id, kit, scopeHeights()), ad = line || gun.ads || { y: 0.105, z: -0.03 };
  const pst = gun.meta && gun.grip - gun.fore < 0.1;                  // pistols are held further out, so both hands show
  let x = lerp(pst ? 0.15 : 0.18, 0, a), y = lerp(pst ? -0.165 : gun.meta ? -0.185 : -0.2, -ad.y, a), z = lerp(pst ? -0.62 : gun.meta ? -0.56 : -0.42, gun.meta && gun.meta.hand ? -0.50 : clamp(-0.3 - ad.z, -0.5, -0.22), a);                     // a straight stock has the wrist up by the cheek: held further out, or the sleeve fills the eye
  const still = 1 - 0.85 * a; x += Math.cos(S.bob) * 0.015 * sp * bob * still; y += (Math.abs(Math.sin(S.bob)) * 0.017 - 0.006) * sp * bob * still;                       // a lying figure of eight, the gun rolling a little with every step
  // everything that shoves or swings the gun turns it about the shoulder (a pistol: about the wrist), so the butt stays put and only the muzzle wanders
  const K = S.rk || NOKICK, ez = bob ? 1 : 0.4, sw = { t: K.p * ez, y: (K.y - clamp(S.swX || 0, -4, 4) * 0.011 * (1 - 0.8 * a)) * ez, r: K.r * ez }; z += K.z * ez;
  let tilt = 0;
  if (bob) {                                                        // breathing (slower and smaller when aiming or crouched) and the drag of a quick turn
    const br = now() * (a > 0.5 ? 1.1 : 1.5), amp = lerp(1, 0.16, a) * (b.crouch ? 0.6 : 1), lag = lerp(1, 0.25, a);
    x += (Math.sin(br * 0.7) * 0.0022 * amp) + (S.swX || 0) * 0.0045 * lag; y += Math.sin(br) * 0.0034 * amp - (S.swY || 0) * 0.0035 * lag; tilt += Math.sin(br + 0.6) * 0.004 * amp;
  }
  const tt = now();
  let rl = null, yawG = 0, rollG = 0, rack = 0; sw.y += Math.sin(S.bob) * 0.012 * sp * bob * still; sw.r += Math.cos(S.bob) * 0.022 * sp * bob * still; sw.t += tilt; tilt = 0;
  const e3 = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  if (bob && !gun.melee) {                                          // brought up from the hip with the muzzle low and the far side showing, past the line and back onto it, and the action worked
    const d = window.__drawP ?? (tt - (S.switchEnd - 0.3 * (w.swap || 1))) / 0.72; if (d >= 0 && d < 1) { const k = 1 - e3(d / 0.50), over = Math.sin(clamp((d - 0.42) / 0.5, 0, 1) * Math.PI) * 0.055; y -= k * 0.20 - over * 0.16; x += k * 0.05; z += k * 0.05; tilt += over * 0.9 - k * 0.55; rollG += k * 0.75 - over * 0.8; yawG += k * 0.30; rack = d > 0.5 && d < 0.84 ? Math.sin((d - 0.5) / 0.34 * Math.PI) : 0; }
    // left alone for a while you look it over: turned to one side, then the other
    if (sp > 0.05 || a > 0.05 || S.vmKick > 0.02 || S.reloadEnd || tt - S.meleeAt < 1) S.idleAt = tt; const u = window.__idleP ?? ((tt - (S.idleAt || tt) - 7) % 16) / 3.2; if (u > 0 && u < 1 && (window.__idleP != null || tt - (S.idleAt || tt) > 7)) { const q = e3(u / 0.2) * (1 - e3((u - 0.82) / 0.18)), side = 1 - 2 * e3((u - 0.44) / 0.14); rollG += q * side * 0.42; yawG += q * (0.20 + side * 0.16); tilt += q * 0.13; x -= q * 0.045; y += q * 0.02; }
  }
  if (S.reloadEnd || window.__reloadP != null) {                    // per-gun reload animation (client/reload.js)
    const prog = clamp(window.__reloadP != null ? window.__reloadP : 1 - (S.reloadEnd - tt) / reloadFor(w), 0, 1);
    rl = reloadPose(id, gun, w, prog);
    if (rl) {
      x += rl.g[0]; y += rl.g[1]; z += rl.g[2]; if (gun.meta) { const up = Math.min(1, 2.5 * Math.sin(prog * Math.PI)); y += 0.075 * up; x -= 0.05 * up; } tilt += rl.g[3]; yawG += rl.g[4]; rollG += rl.g[5];
      if (window.__reloadP == null && S.reloadEnd) { S.rlCues = S.rlCues || new Set(); for (const [ct, cn] of rl.cue) { const key = cn + ct; if (prog >= ct && !S.rlCues.has(key)) { S.rlCues.add(key); if (!audio.hasSample('reload')) audio.play(cn); } } }
    } else { const dip = Math.sin(prog * Math.PI); y -= dip * 0.14; tilt -= dip * 0.5; x += dip * 0.04; }
  }
  if (gun.melee) {                                                  // held up and to the side, and swung by hand-made key poses (client/melee.js)
    const q = viewPose(id, window.__swingP != null ? window.__swingP : swingU(id, S.swingAt, tt), window.__swingN ?? (S.swingN || 0)); const bx = x - 0.18, by = y + 0.2 - (gun.meta ? 0 : 0); x = q[0] + bx * 0.6; y = q[1] + (by - ad.y * 0) * 0.6; z = q[2]; yawG = q[3]; tilt = q[4]; rollG = q[5];
  }
  if (tt < S.switchEnd && (gun.melee || !bob)) { const p = (S.switchEnd - tt) / 0.3; y -= p * 0.18; tilt -= p * 0.4; }
  { const sr = S.sprintT || 0; x += sr * 0.1; y -= sr * 0.06; z += sr * 0.03; tilt -= sr * 0.5; }                // gun lowered and angled while sprinting
  if (OB.active()) {                                                // the shove: the whole gun, both hands and both arms go together: drawn back, turned side-on and driven forward (or straight in with a bayonet)
    const sp3 = window.__shoveP != null ? window.__shoveP : (tt - S.meleeAt) / 0.46;
    if (sp3 >= 0 && sp3 < 1) {
      const e01 = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }, wind = e01(sp3 / 0.22) * (1 - e01((sp3 - 0.22) / 0.16)), hit = e01((sp3 - 0.2) / 0.18) * (1 - e01((sp3 - 0.55) / 0.45)), stab = w.shove ? 1 : 0;
      z += wind * 0.09 - hit * (stab ? 0.17 : 0.2); y += wind * 0.02 + hit * (stab ? 0.03 : 0.075); x += wind * 0.05 - hit * (stab ? 0.02 : pst ? 0.1 : 0.05);
      tilt += wind * 0.15 + hit * (stab ? 0.06 : pst ? 0.75 : 0.2); yawG += (stab ? hit * 0.3 : -wind * 0.25 + hit * (pst ? 0.5 : 1.0)); rollG += stab ? hit * 0.45 : hit * (pst ? 0.2 : 0.55);
    }
    const u = window.__throwP ?? throwU(S.throwAt, tt); if (u >= 0 && u < 1) { const e = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }, q = e(u / 0.22) * (1 - e((u - 0.72) / 0.28)), fl = e((u - 0.36) / 0.12) * (1 - e((u - 0.5) / 0.25)); y -= q * 0.075 + fl * 0.02; x += q * 0.055; tilt += q * 0.16 - fl * 0.08; rollG -= q * 0.42; yawG += q * 0.12; }      // a throw: one hand keeps the gun, low and turned out of the way
  }
  if (window.__vmOff) { x += window.__vmOff[0]; y += window.__vmOff[1]; z += window.__vmOff[2]; }
  if (!gun.melee) { const pv = pst ? [0, -0.05, 0.05] : [0, -0.03, 0.30], g = R.rotate(sw.y, sw.t, sw.r), to = [0, 1, 2].map(i => pv[i] - (pv[0] * g[i] + pv[1] * g[3 + i] + pv[2] * g[6 + i])); x += to[0]; y += to[1]; z += to[2]; }
  tilt += sw.t; yawG += sw.y; rollG += sw.r;
  R.beginViewmodel(vmFov(cam));
  const gm = Array.from(R.rotate(yawG, tilt, rollG));              // gun orientation (columns = weapon-space x, y, z axes)
  const accent = hex(w.color), op = OPERATORS[settings.op % OPERATORS.length], skin = op.skin;
  const gold = id === 'golden';
  // local (weapon-space) point -> view space, rotated about X by `tilt`
  const P = (lx, ly, lz) => [x + lx * gm[0] + ly * gm[3] + lz * gm[6], y + lx * gm[1] + ly * gm[4] + lz * gm[7], z + lx * gm[2] + ly * gm[5] + lz * gm[8]];
  drawGun(R, gun, { origin: P(0, 0, 0), yaw: yawG, pitch: tilt, roll: rollG, accent, gold, smooth: true, kick: Math.min(1, Math.max(S.vmKick * 1.3, rack)), pump: rl ? rl.pump || 0 : 0, noMag: !!(rl && rl.noMag), kit });
  if (kit && a > 0.5 && line && !w.scoped) { const q = P(0, ad.y, ad.z - 0.06); R.sphere(q[0], q[1], q[2], 0.0011, 0.0011, 0.0011, t - (S.killAt || -9) < 0.35 ? [1, 0.1, 0.05] : [1, 0.25, 0.15], 1); }
  const mzAdd = kit ? muzzleAdd(kit) : 0;
  { const mv = P(0, 0.02, gun.muzzle - 0.03 - mzAdd), vf = vmFov(cam), asp = R.gl.canvas.width / R.gl.canvas.height, th = Math.tan(vf / 2);
    S.vmMz = { nx: mv[0] / -mv[2] / (th * asp), ny: mv[1] / -mv[2] / th, fov: cam.fov, asp, x: cam.x, y: cam.y, z: cam.z, t }; }
  if (rl && rl.props.length) drawProps(R, rl.props, P, tilt, gun, gm);
  const mp = (tt - S.meleeAt) / 0.35;
  if (!OB.active() && mp >= 0 && mp < 1) {                                          // knife slash (also used for the throw)
    const sw = Math.sin(mp * Math.PI), kx = lerp(0.34, -0.2, mp), ky = -0.12 + sw * 0.1, kz = -0.42 - sw * 0.1, yw = lerp(-0.9, 0.9, mp);
    R.rbox(kx, ky, kz, 0.022, 0.05, 0.34, yw, -0.2, [0.85, 0.9, 0.95], 0.008, 0.2, 1, 1.2);
    R.rbox(kx + 0.03, ky - 0.01, kz + 0.19, 0.045, 0.05, 0.13, yw, -0.2, [0.1, 0.1, 0.12], 0.02, 0, 1, 0.5);
  }
  // sculpted gloved hands (client/hands.js) + sleeves
  const glove = op.glove || [0.2, 0.18, 0.15], gloveDk = glove.map(c => c * 0.55);
  const d1 = rl ? rl.h1 : [0, 0, 0], d2 = rl ? rl.h2 : [0, 0, 0];
  const thu = OB.active() ? window.__throwP ?? throwU(S.throwAt, tt) : -1, thr = thu >= 0 && thu < 1 ? viewThrow(thu) : null;
  const { w1, w2, a1, a2 } = drawGunHands(R, gun.meta && gun.meta.hand ? { ...gun, meta: { ...gun.meta, hand: [lerp(gun.meta.hand[0], gun.meta.hand[0] - 0.016, a), gun.meta.hand[1], lerp(gun.meta.hand[2], -0.05, a)] } } : gun, { M: gm, P, skin, glove, d1, d2, one: !!thr, cock: gun.melee ? cock(tilt) : 0 });
  const sleeve = (w, u, dx) => { const right = dx[0] > 0; dx = straighten(u, dx); if (dx[1] > -0.16) dx = [dx[0], -0.16, dx[2]]; if (right && gun.meta && gun.meta.hand && a > 0) dx = [lerp(dx[0], 0.24, a), lerp(dx[1], -0.40, a), lerp(dx[2], 0.40, a)]; if (u[1] > 0.05) { const l = Math.hypot(u[0], 0.05, u[2]) || 1; u = [u[0] / l, 0.05 / l, u[2] / l]; }                                    // a creased sleeve from just behind the wrist towards the elbow; it leaves the wrist the way the forearm does
    R.texture('gloveS'); const { p: s, d } = bendWrist(R, w, u, [w[0] + dx[0], w[1] + dx[1], w[2] + dx[2]], glove.map(c => c * 0.8)), k = SLEEVE / 2 - 0.022;
    const cr = Array.from(G.alignY(new Float32Array(9), d[0], d[1], d[2])); R.texture('fabric', 1); R.drawBaked(sleeveMesh(R, op.suit), s[0] + d[0] * k, s[1] + d[1] * k, s[2] + d[2] * k, cr, 0.04, 0, 1); R.texture('plain');
  };
  const arm = (w, dx, dz) => {                                         // forearm: dark glove cuff, then the sleeve running back towards the elbow
    const l = Math.hypot(dx, -0.3, dz), ux = dx / l, uy = -0.3 / l, uz = dz / l, c = [w[0] + ux * 0.045, w[1] + uy * 0.045, w[2] + uz * 0.045];
    R.texture('plain'); R.tube(w[0], w[1], w[2], c[0], c[1], c[2], 0.03, 0.034, gloveDk, 0.1);
    R.texture('fabric', 2); R.tube(c[0] - ux * 0.005, c[1] - uy * 0.005, c[2] - uz * 0.005, w[0] + dx, w[1] - 0.3, w[2] + dz, 0.036, 0.05, op.suit, 0.05); R.texture('plain');
  };
  if (thr) { if (a1) sleeve(w1, a1, gun.melee ? [0.10, -0.26, 0.42] : [0.09, -0.24, 0.5]); const h = thr.hand; drawThrowHand(R, S.throwK, skin, glove, h, thr.dir, thr.item, t, { scale: 0.84 }); sleeve(h, thr.dir.map(v => -v), thr.elbow.map((v, i) => (v - h[i]) * 1.5)); }
  else if (gun.melee) { if (a1) { sleeve(w1, a1, [0.10, -0.26, 0.42]); if (a2) sleeve(w2, a2, [-0.14, -0.28, 0.40]); } }
  else if (a1) { sleeve(w1, a1, [0.09, -0.24, 0.5]); sleeve(w2, a2, pst ? [-0.15, -0.24, 0.48] : [-0.17, -0.34, 0.42]); }
  else { arm(w1, 0.1, 0.5); arm(w2, w2[0] < w1[0] - 0.06 ? -0.2 : 0.12, 0.45); }
  if (t < S.flash && !gun.melee) {
    R.transparent(true);
    flashStar(R, P, 0.02, gun.muzzle - 0.01 - mzAdd, 1);
    R.transparent(false);
  }
  R.endViewmodel();
}

function playerPalette(pl) {
  const op = OPERATORS[(pl.op || 0) % OPERATORS.length];
  return op;
}


const triMeasure = (key, fn) => { const a = R.state.tris; R.state.gunTris = 0; fn(); if (window.__triLog) window.__triLog[key] = Math.round(R.state.tris - a - R.state.gunTris); };
function drawPlayer(pl, t, cam) {
  if (OB.active() && pl.o) { if (pl.team === 1 || pl.o.st === ST.GHOST || pl.o.st === ST.CLOSET && false) return; const pose = OB.survivorPose(pl, t); if (pose) pl = Object.assign(Object.create(pl), pose); }
  triMeasure(pl.id > 1e6 ? 'x' : (pl.isClone ? 'clone' : 'soldier'), () => drawPlayerInner(pl, t, cam));
}
function drawPlayerInner(pl, t, cam) {
  const dd = Math.hypot(pl.rx - cam.x, pl.rz - cam.z);
  if (dd > 3 && !window.__showUnit) { const fx = -Math.sin(cam.yaw) * Math.cos(cam.pitch || 0), fz = -Math.cos(cam.yaw) * Math.cos(cam.pitch || 0); if ((fx * (pl.rx - cam.x) + fz * (pl.rz - cam.z)) / dd < 0.08) return; }    // behind the camera: skip (a few hundred draws per soldier)
  const op = playerPalette(pl), tm = teamMode(), ti = teamInfo(pl.team);
  const tc = tm ? ti.rgb : op.trim;
  const flash = (S.flashRemote && S.flashRemote.get(pl.id)) > t;
  const w = WEAPONS[pl.wpn] || MELEE[pl.wpn] || WEAPONS.pistol;
  drawSoldier(R, pl, t, { op, tc, tm, gun: GUNS[pl.wpn] || MELEE_GUNS[pl.wpn] || GUNS.pistol, accent: hex(w.color), gold: pl.wpn === 'golden', flash, far: dd > 14, lod: dd > 11 ? 1 : 0 });
  if (!pl.al) return;
  const ch = pl.crouch ? 0.72 : 1, cy = Math.cos(pl.ra), sy = Math.sin(pl.ra);
  const wp = (lx, ly, lz) => [pl.rx + cy * lx + sy * lz, pl.ry + ly, pl.rz - sy * lx + cy * lz];
  if (pl.carry >= 0) { const f = teamInfo(pl.carry).rgb, p0 = wp(0.05, 1.0 * ch, 0.28), p1 = wp(0.05, 2.1 * ch, 0.28), cl = wp(0.05, 1.85 * ch, 0.28); R.tube(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.02, 0.02, [0.8, 0.8, 0.82], 0.8); R.rbox(cl[0], cl[1], cl[2], 0.03, 0.34, 0.5, pl.ra, 0, f, 0.012, 0.9); }
  if (pl.gd) R.sphere(pl.rx, pl.ry + 2.15, pl.rz, 0.11, 0.11, 0.11, [1, 0.8, 0.2], 1, 1, 0.9);
}

function beam(x, y, z, h, col, a = 0.22, wd = 0.35) { R.tube(x, y, z, x, y + h, z, wd / 2, wd / 2, col, 0, 1, a); }

function unitTint(u) {
  if (teamMode()) return teamInfo(u.tm).rgb;
  return u.o === game.myId ? [0.3, 1, 0.45] : [1, 0.3, 0.25];
}
const lerpAng = (a, b, k) => a + angDiff(a, b) * k;
function drawUnits(t, cam) {
  if (!S.units.length) { S.uLast = t; return; }
  const dt = Math.min(0.1, Math.max(0.001, t - (S.uLast || t))); S.uLast = t;
  const k = 1 - Math.exp(-dt * 16), alive = new Set();
  for (const u of S.units) {
    alive.add(u.i);
    let sm = S.uSm.get(u.i);
    if (!sm) { sm = { rx: u.x, ry: u.y, rz: u.z, ra: u.a, rp: u.p || 0, speed: 0, phase: 0, walk: 0 }; S.uSm.set(u.i, sm); }
    const ox = sm.rx, oz = sm.rz;
    if (Math.hypot(u.x - sm.rx, u.z - sm.rz) > 6) { sm.rx = u.x; sm.ry = u.y; sm.rz = u.z; } else { sm.rx = lerp(sm.rx, u.x, k); sm.ry = lerp(sm.ry, u.y, k); sm.rz = lerp(sm.rz, u.z, k); }
    sm.ra = lerpAng(sm.ra, u.a, k); sm.rp = lerp(sm.rp, u.p || 0, k);
    sm.speed = lerp(sm.speed, Math.hypot(sm.rx - ox, sm.rz - oz) / dt, 1 - Math.exp(-dt * 8)); sm.phase += sm.speed * dt * 1.6; sm.walk += sm.speed * dt * 1.6;
    Object.assign(sm, { h: u.h, m: u.m, am: u.am, bx: u.bx, tm: u.tm, o: u.o });
    if (Math.hypot(sm.rx - cam.x, sm.rz - cam.z) > 70 && u.ty !== 'barrier') continue;
    const tint = unitTint(u), flash = (S.uFlash.get(u.i) || 0) > t, frac = u.h / u.m; sm.biting = flash;
    const barCol = frac > 0.5 ? [0.3, 0.9, 0.4] : frac > 0.25 ? [1, 0.75, 0.2] : [1, 0.25, 0.2];
    const t0 = R.state.tris;
    if (u.ty === 'dog') { drawDog(R, sm, t, tint); hpBar(R, sm.rx, sm.ry + 1.35, sm.rz, frac, cam.yaw, barCol); }
    else if (u.ty === 'sentry') { drawSentry(R, sm, t, tint, flash); hpBar(R, sm.rx, sm.ry + 1.55, sm.rz, frac, cam.yaw, barCol); }
    else if (u.ty === 'rats') { drawRats(R, sm, t, tint); hpBar(R, sm.rx, sm.ry + 0.75, sm.rz, frac, cam.yaw, barCol); }
    else if (u.ty === 'barrier') drawBarrier(R, sm, t, tint, cam.yaw);
    else if (u.ty === 'clone') {
      const pl = { isClone: 1, id: u.i, rx: sm.rx, ry: sm.ry, rz: sm.rz, ra: sm.ra, rp: sm.rp, walk: sm.walk, speed: sm.speed, crouch: !!u.c, lean: 0, al: true, wpn: u.w, op: u.op, team: u.tm, carry: -1, gd: false, meleeAt: 0 };
      R.style({ outline: 0, rim: 0.7 });
      drawPlayer(pl, t, cam);
      R.style({ outline: 0, rim: 0.25 });
      hpBar(R, sm.rx, sm.ry + 2.15, sm.rz, frac, cam.yaw, barCol);
    }
    if (window.__triLog) window.__triLog[u.ty] = Math.round(R.state.tris - t0);
  }
  for (const id of [...S.uSm.keys()]) if (!alive.has(id)) S.uSm.delete(id);
}

function drawWorldObjects(t, cam) {
  const mp = game.map; if (!mp || game.view !== 'match') return;
  if (window.__showcase) {                                          // test hook: draw one gun (and optionally its hands) in front of the camera; __showRot turns it about its middle
    const g = GUNS[window.__showcase], f = [-Math.sin(cam.yaw), -Math.cos(cam.yaw)], mid = (g.muzzle + 0.25) / 2, D = (0.75 + Math.abs(g.muzzle) * 0.55) * (window.__showZoom || 1);
    const gy = cam.yaw - Math.PI / 2 + (window.__showRot || 0), Mh = Array.from(R.rotate(gy, window.__showPitch || 0, 0));
    const og = [cam.x + f[0] * D - Mh[6] * mid, cam.y - Mh[7] * mid, cam.z + f[1] * D - Mh[8] * mid];
    drawGun(R, g, { origin: og, yaw: gy, pitch: window.__showPitch || 0, accent: [0.8, 0.5, 0.2], gold: !!g.gold, smooth: !!window.__showHands });
    if (window.__showHands) {                                       // test hook: the sculpted hands on the showcase gun
      const Ph = (lx, ly, lz) => [og[0] + lx * Mh[0] + ly * Mh[3] + lz * Mh[6], og[1] + lx * Mh[1] + ly * Mh[4] + lz * Mh[7], og[2] + lx * Mh[2] + ly * Mh[5] + lz * Mh[8]];
      drawGunHands(R, g, { M: Mh, P: Ph, skin: OPERATORS[settings.op % OPERATORS.length].skin, glove: OPERATORS[settings.op % OPERATORS.length].glove });
    }
  }
  if (S.lights) drawFixtures(R, S.lights, cam, t);
  if (S.cams && S.cams.length) drawCameras(R, S.cams, t + S.camOff, t, S.camAlert);
  if (window.__units) for (const u of window.__units) drawPlayer({ ...u, death: u.death && { ...u.death, t0: t - (u.age || 0) }, deadAt: t - (u.age || 0) }, t, cam);      // test hook: any survivors in any pose
  if (window.__showUnit) {                                          // test hook: one unit / soldier posed in front of the camera
    const k = window.__showUnit, D = window.__showDist || 2.4, f = [-Math.sin(cam.yaw), -Math.cos(cam.yaw)], x = cam.x + f[0] * D, z = cam.z + f[1] * D, y = cam.y - 1.62, a = cam.yaw + Math.PI + (window.__showTurn || 0);
    const sm = { rx: x, ry: y, rz: z, ra: a, rp: 0, speed: 4, phase: t * 8, walk: t * 5, h: 80, m: 100, am: 70, tm: 0, o: 1, bx: [x - 2, x + 2, z - 0.25, z + 0.25, y, y + 3.2] };
    const tint = [0.3, 1, 0.45];
    if (k === 'dog') drawDog(R, sm, t, tint); else if (k === 'sentry') drawSentry(R, sm, t, tint, Math.sin(t * 9) > 0.7); else if (k === 'rats') drawRats(R, sm, t, tint);
    else if (k === 'barrier') drawBarrier(R, { ...sm, h: window.__showHp || 300, m: 300, ra: 0 }, t, tint, cam.yaw);
    else { R.style({ outline: 0.0045, rim: 0.35 }); drawPlayer({ id: 77, rx: x, ry: y, rz: z, ra: a, rp: 0, walk: t * 5, speed: 4, crouch: false, lean: 0, al: !window.__dead, deadAt: t - ((window.__dead || {}).u || 0), death: window.__dead ? { type: window.__dead.type, push: [Math.sin(cam.yaw) * 0.6 + Math.cos(cam.yaw) * 0.8, Math.cos(cam.yaw) * 0.6 - Math.sin(cam.yaw) * 0.8], t0: t - window.__dead.u, hs: !!window.__dead.hs } : null, wpn: window.__showWpn || 'm4', op: +k || 0, team: 0, carry: -1, meleeAt: 0 }, t, cam); }
  }
  drawUnits(t, cam);
  if (OB.active()) OB.drawWorld(R, t, cam);
  if (window.__showItem) { const f = [-Math.sin(cam.yaw), -Math.cos(cam.yaw)]; drawItem(R, window.__showItem, GUNS, cam.x + f[0] * 1.1, cam.y - 0.05, cam.z + f[1] * 1.1, window.__spin ?? t * 1.6, [0.9, 0.7, 0.2], 1); }
  const spin = t * 1.6;
  // pickups
  mp.pickups.forEach((p, i) => {
    if (S.pk[i] !== '1' || OB.active() && OB.hasPart(S.pkKinds[i])) return;
    const kind = S.pkKinds[i], col = hex(PICKUP_COLORS[kind] || '#fff'), y = p.y + 0.85 + Math.sin(t * 2 + i) * 0.09;
    if (OB.active()) {
      const far = Math.hypot(p.x - cam.x, p.z - cam.z), y0 = Math.abs(p.y + 0.9 - cam.y); if (S.team === 0 && far < 3 && y0 < 2.4) R.mark(OB.itemColor(kind), Math.min(1, (3 - far) * 2.5) * 0.95);                             // within three metres it lights up round the edge
      if (kind === 'ammo' ? !drawProp(R, 'ammopile', [p.x, p.y, p.z], i * 2.1) : !OB.drawPickup(R, kind, p.x, p.y + 0.12, p.z, i * 1.3, t, far)) drawItem(R, kind, GUNS, p.x, p.y + 0.22, p.z, i * 1.3 + Math.PI / 2, col, far);
      R.mark(null); return;
    }
    const sc = Math.cos(spin), ss = Math.sin(spin);                                // spin direction (local +x -> world)
    drawItem(R, kind, GUNS, p.x, y, p.z, spin, col, Math.hypot(p.x - cam.x, p.z - cam.z));
    R.style({ outline: 0.0045, rim: 0.35 });
    R.tube(p.x, p.y + 0.02, p.z, p.x, p.y + 0.05, p.z, 0.46, 0.46, col, 0, 1);
  });
  // proximity mines
  for (const m of S.minesWorld) {
    const own = teamMode() ? m[7] === S.team : m[8] === game.myId;
    const armed = m[9] === 1, blink = armed ? (Math.sin(t * 9) > 0 ? 1 : 0.25) : 0.15;
    const col = own || !teamMode() && m[8] === game.myId ? [0.2, 1, 0.5] : [1, 0.25, 0.2];
    const nx = m[4], ny = m[5], nz = m[6];
    const px = m[1] + nx * 0.05, py = m[2] + ny * 0.05, pz = m[3] + nz * 0.05;
    R.tube(px, py, pz, px + nx * 0.09, py + ny * 0.09, pz + nz * 0.09, 0.16, 0.14, [0.2, 0.21, 0.24], 0.6);
    R.sphere(px + nx * 0.1, py + ny * 0.1, pz + nz * 0.1, 0.045, 0.045, 0.045, col, blink);
  }
  // rockets + thrown knives (extrapolated between snapshots)
  const dtp = Math.min(0.12, t - S.pjT);
  for (const q of S.pj) {
    const knife = q[1] === 1, vx = q[5], vy = q[6], vz = q[7], sp = Math.hypot(vx, vy, vz) || 1;
    const px = q[2] + vx * dtp, py = q[3] + vy * dtp - (knife ? 0.5 * GADGETS.knife.gravity * dtp * dtp : 0), pz = q[4] + vz * dtp;
    const yaw = Math.atan2(-vx, -vz), pitch = Math.asin(clamp(vy / sp, -1, 1)), dx = vx / sp, dy = vy / sp, dz = vz / sp;
    if (knife) { R.tube(px + dx * 0.18, py + dy * 0.18, pz + dz * 0.18, px - dx * 0.1, py - dy * 0.1, pz - dz * 0.1, 0.022, 0.022, [0.88, 0.92, 0.96], 1.1, 0.3); R.tube(px + dx * 0.4, py + dy * 0.4, pz + dz * 0.4, px + dx * 0.18, py + dy * 0.18, pz + dz * 0.18, 0.004, 0.022, [0.88, 0.92, 0.96], 1.1, 0.3); R.tube(px - dx * 0.1, py - dy * 0.1, pz - dz * 0.1, px - dx * 0.3, py - dy * 0.3, pz - dz * 0.3, 0.025, 0.025, [0.1, 0.1, 0.12], 0.4); }
    else {
      R.tube(px - dx * 0.35, py - dy * 0.35, pz - dz * 0.35, px + dx * 0.25, py + dy * 0.25, pz + dz * 0.25, 0.075, 0.075, [0.36, 0.4, 0.3], 0.5, 0.1);
      R.tube(px + dx * 0.25, py + dy * 0.25, pz + dz * 0.25, px + dx * 0.5, py + dy * 0.5, pz + dz * 0.5, 0.075, 0.012, [1, 0.35, 0.2], 0.5, 0.5);
      R.tube(px - dx * 0.35, py - dy * 0.35, pz - dz * 0.35, px - dx * 0.5, py - dy * 0.5, pz - dz * 0.5, 0.05, 0.085, [0.15, 0.15, 0.16], 0.4);
      R.sphere(px - dx * 0.6, py - dy * 0.6, pz - dz * 0.6, 0.12, 0.12, 0.12, [1, 0.8, 0.3], 1);
      if (Math.random() < 0.8) spark([px - dx * 0.6, py - dy * 0.6, pz - dz * 0.6], 1, [1, 0.6, 0.25], 1.5);
    }
  }
  // laser mine emitters
  for (const L of S.lz) {
    const own = teamMode() ? L[8] === S.team : L[9] === game.myId, armed = L[10] === 1;
    const nx = L[4], ny = L[5], nz = L[6];
    R.tube(L[1] - nx * 0.01, L[2] - ny * 0.01, L[3] - nz * 0.01, L[1] + nx * 0.07, L[2] + ny * 0.07, L[3] + nz * 0.07, 0.13, 0.11, [0.2, 0.21, 0.24], 0.6);
    R.sphere(L[1] + nx * 0.08, L[2] + ny * 0.08, L[3] + nz * 0.08, 0.04, 0.04, 0.04, own ? [0.2, 1, 0.5] : [1, 0.2, 0.2], armed ? 1 : (Math.sin(t * 10) > 0 ? 1 : 0.2));
  }
  // CTF flags
  if (S.flags) S.flags.forEach((f, i) => {
    const col = teamInfo(i).rgb, [st, carrier, x, y, z] = f;
    if (st !== 1) { R.tube(x, y, z, x, y + 1.9, z, 0.03, 0.03, [0.85, 0.85, 0.88], 0.8); R.sphere(x, y + 1.92, z, 0.05, 0.05, 0.05, [0.9, 0.8, 0.3], 0, 1, 1); for (let k = 0; k < 4; k++) R.rbox(x, y + 1.7 - k * 0.0 + Math.sin(t * 4 + i + k) * 0.015, z - 0.14 - k * 0.2, 0.03, 0.5 - k * 0.04, 0.22, 0, 0, col, 0.01, 0.85); }
    if (st === 0) { const hm = mp.flags[i]; R.tube(hm.x, hm.y + 0.02, hm.z, hm.x, hm.y + 0.07, hm.z, 1.25, 1.25, col, 0, 1); }
  });
  // hill ring
  if (game.mode === 'koth') {
    const h = mp.hill, col = S.hill === -2 ? [0.9, 0.9, 0.95] : S.hill === -1 ? [1, 0.85, 0.2] : teamInfo(S.hill).rgb;
    const n = 28;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; R.box(h.x + Math.cos(a) * h.r, h.y + 0.05, h.z + Math.sin(a) * h.r, 2 * Math.PI * h.r / n * 1.05, 0.08, 0.3, -a, 0, col, 1, 1); }
  }
  // golden gun
  if (game.mode === 'gg' && S.goldenW && S.goldenW[0] == null) {
    const g = S.goldenW; R.rbox(g[1], g[3] + 0.9 + Math.sin(t * 2) * 0.1, g[2], 0.12, 0.2, 0.7, spin, 0, [1, 0.8, 0.2], 0.05, 0.8, 1, 1);
  }
  // intel tokens
  for (const k of S.tokens) { const col = teamInfo(k[4]).rgb; R.rbox(k[1], k[2] + 0.6 + Math.sin(t * 3) * 0.08, k[3], 0.3, 0.2, 0.4, spin * 2, 0.3, col, 0.07, 0.9, 1, 0.8); }
}

function drawTransparent(t, cam) {
  const mp = game.map; if (!mp || game.view !== 'match') return;
  R.transparent(true);
  if (S.cams && S.cams.length) drawCameraCones(R, S.cams, t + S.camOff, t, S.camAlert, mp.boxes);
  if (S.flags) S.flags.forEach((f, i) => { if (f[0] !== 1) beam(f[2], f[3], f[4], 14, teamInfo(i).rgb, 0.18, 0.5); });
  if (game.mode === 'koth') { const h = mp.hill; beam(h.x, h.y, h.z, 12, S.hill === -2 ? [0.9, 0.9, 1] : S.hill === -1 ? [1, 0.85, 0.2] : teamInfo(S.hill).rgb, 0.14, h.r * 1.9); }
  if (game.mode === 'gg' && S.goldenW && S.goldenW[0] == null) beam(S.goldenW[1], S.goldenW[3], S.goldenW[2], 14, [1, 0.8, 0.2], 0.25, 0.4);
  if (!OB.active()) mp.pickups.forEach((p, i) => { if (S.pk[i] === '1') { const kind = S.pkKinds[i]; if (WEAPONS[kind]) beam(p.x, p.y, p.z, 3, hex(PICKUP_COLORS[kind]), 0.15, 0.3); } });
  if (OB.active()) OB.drawTransparent(R, t, cam);
  for (const q of PING.pingsLive()) { const k = Math.min(1, (q.life - (performance.now() / 1000 - q.t)) / 1.5); if (q.k === 'go' || q.k === 'hold' || q.k === 'danger') beam(q.p[0], q.p[1], q.p[2], 2.2, hex(q.c), 0.14 * k, 0.045); }
  for (const c of S.calls) { const css = CALLS.find(x => x.k === c.k).css; beam(c.p[0], c.p[1], c.p[2], 5, hex(css), 0.22 * Math.min(1, (CALL_LIFE - (t - c.t)) / 1.5), 0.18); }
  for (const pl of S.players.values()) if (pl.al && pl.id !== game.myId) R.blob(pl.rx, pl.ry, pl.rz, pl.crouch ? 0.55 : 0.5, 0.42);
  // protection shimmer on spawn-protected players
  for (const pl of S.players.values()) {
    if (pl.id === game.myId || !pl.al || !pl.prot) continue;
    const p = 0.28 + Math.sin(t * 12) * 0.08;
    R.sphere(pl.rx, pl.ry + 0.95, pl.rz, 0.62, 1.05, 0.62, [0.5, 0.9, 1], 1, p);
  }
  // laser mine beams
  for (const L of S.lz) {
    const own = teamMode() ? L[8] === S.team : L[9] === game.myId, armed = L[10] === 1;
    const nx = L[4], ny = L[5], nz = L[6], len = L[7];
    const a = armed ? 0.6 + Math.sin(t * 22) * 0.12 : 0.1;
    R.tube(L[1], L[2], L[3], L[1] + nx * len, L[2] + ny * len, L[3] + nz * len, armed ? 0.016 : 0.008, armed ? 0.016 : 0.008, own ? [0.3, 1, 0.55] : [1, 0.15, 0.15], 0, 1, a);
  }
  // tracers
  for (let i = S.tracers.length - 1; i >= 0; i--) {
    const tr = S.tracers[i], age = t - tr.t;
    if (age > tr.life) { S.tracers.splice(i, 1); continue; }
    const dx = tr.b[0] - tr.a[0], dy = tr.b[1] - tr.a[1], dz = tr.b[2] - tr.a[2], len = Math.hypot(dx, dy, dz);
    const yaw = Math.atan2(-dx, -dz), pitch = Math.asin(dy / len);
    // a short streak racing along the bullet's path, and thinner the closer that path comes to your eyes: a friend firing past your ear is a flick of light, not a white beam across the screen
    const ux = dx / len, uy = dy / len, uz = dz / len, k = age / tr.life, head = Math.min(len, 1.5 + k * 1.25 * len), tail = Math.max(0, Math.min(head - 0.4, k * 1.25 * len - Math.min(9, len * 0.45)));
    if (tail >= len) continue;
    const q = clamp((cam.x - tr.a[0]) * ux + (cam.y - tr.a[1]) * uy + (cam.z - tr.a[2]) * uz, tail, head), near = Math.hypot(tr.a[0] + ux * q - cam.x, tr.a[1] + uy * q - cam.y, tr.a[2] + uz * q - cam.z), w = tr.w / 2 * clamp(near / 4, 0.12, 1);
    R.tube(tr.a[0] + ux * tail, tr.a[1] + uy * tail, tr.a[2] + uz * tail, tr.a[0] + ux * head, tr.a[1] + uy * head, tr.a[2] + uz * head, w * 0.35, w, tr.col, 0, 1, (1 - k * k) * 0.8);
  }
  // explosions
  for (let i = S.booms.length - 1; i >= 0; i--) {
    const b = S.booms[i], k = (t - b.t) / b.life;
    if (k > 1) { S.booms.splice(i, 1); continue; }
    // the fireball itself is client/gore.js; this entry lights the street
  }
  GORE.draw(R, window.__gt || t, (game.map.theme && game.map.theme.light) || 0.6);
  IMPACT.draw(R, t, (game.map.theme && game.map.theme.light) || 0.8, S.body.grounded ? S.body.y : 0);
  if (settings.gfx.mist && S.lights) drawBeams(R, S.lights, cam, t, R.hdr && postFx().air ? 0.55 : 1);
  S.wetK = lerp(S.wetK ?? 1, OB.active() && OB.indoors() ? 0.25 : 1, 0.06); R.wetK = S.wetK;      // hardly any puddles under a roof
  if (settings.gfx.particles && settings.gfx.mist && settings.gfx.quality !== 'low') drawAir(R, { t, cam, lights: S.lights && S.lights.list, burning: !!(game.map.theme && game.map.theme.city), roofed: OB.active() && OB.indoors() });
  // sparks
  const dts = Math.min(0.05, Math.max(0.001, t - (S.sparkT ?? t))); S.sparkT = t;      // real time, so they fall at the same speed at any frame rate
  for (let i = S.sparks.length - 1; i >= 0; i--) {
    const s = S.sparks[i], age = t - s.t;
    if (age > s.life) { S.sparks.splice(i, 1); continue; }
    s.vy -= 14 * dts; s.x += s.vx * dts; s.y += s.vy * dts; s.z += s.vz * dts;
    // drops and embers are drawn as short streaks along their flight, and not at all right against your eyes
    const near = Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z); if (near < 0.7) continue;
    const wet = s.col[0] > 0.25 && s.col[1] < 0.2 && s.col[2] < 0.25, r = (s.r ||= 0.005 + Math.random() * 0.011) * clamp(near / 2.5, 0.4, 1.3), l = wet ? 0.022 : 0.03;
    R.tube(s.x - s.vx * l, s.y - s.vy * l, s.z - s.vz * l, s.x, s.y, s.z, r * 0.3, r, wet ? [0.2, 0.008, 0.01] : s.col, wet ? 0 : 1, 1, 1 - age / s.life);
  }
  // rain (client/rain.js). Beads gather on the lens when you look up into it or step out from under a roof
  if (S.weather === 'rain') {
    const dtr = Math.min(0.1, Math.max(0, t - (S.rainAt ?? t))); S.rainAt = t; const open = R.roofAt(cam.x, cam.z) < cam.y + 0.2, gust = WIND.k * (1 + 0.35 * Math.sin(t * 0.37) + 0.2 * Math.sin(t * 1.1 + 2)), g = settings.gfx;
    R.rain(t, dtr, [WIND.x * gust * 2.6, WIND.z * gust * 2.6], !g.particles ? 0.35 : g.quality === 'high' ? 1 : g.quality === 'medium' ? 0.75 : 0.45);
    if (open && !S.rainOpen) S.rainOut = t; S.rainOpen = open; const up = clamp((cam.pitch + 0.05) / 0.7, 0, 1), want = open ? Math.min(1, 0.05 + 0.80 * up + 0.5 * Math.exp(-(t - (S.rainOut ?? -99)) / 2.5)) : 0; S.lensW = lerp(S.lensW || 0, want, 1 - Math.exp(-dtr * (want > (S.lensW || 0) ? 2.2 : 0.35))); R.lens = g.film > 0 && g.quality !== 'low' && !cam.outside ? S.lensW : 0;
    S.underK = lerp(S.underK ?? 1, open ? 0 : 1, 1 - Math.exp(-dtr * 4)); audio.mixRain(S.underK, t);
  } else R.lens = 0;
  R.transparent(false);
}

/** Post-processing strengths from the graphics settings (client/post.js). */
function postFx() {
  const g = settings.gfx, low = g.quality === 'low';
  return { film: low ? 0 : g.film ?? 0.6, ao: g.ao && !low ? 1 : 0, bloom: g.bloom ? 0.85 : 0, sharp: g.sharpen, samples: g.quality === 'high' ? 4 : 2, ssr: g.reflect && !low && lean < 2 ? 1 : 0, air: g.mist && !low && lean < 1 ? 1 : 0 };
}
function render(t, dt) {
  const cam = computeCamera(dt, t);
  S.cam = cam;
  if (window.__cam) Object.assign(cam, window.__cam);                                                                                     // test hook: free camera
  if (window.__tp) { cam.x += Math.sin(cam.yaw) * window.__tp; cam.z += Math.cos(cam.yaw) * window.__tp; cam.y += 0.7; }     // test hook: pull the camera back
  R.begin(cam, { brightness: settings.gfx.brightness * LIVE.light, weather: S.weather, fogScale: settings.gfx.fogScale * LIVE.fog, time: t, shadowQuality: settings.gfx.quality === 'low' ? 0 : 1, mist: settings.gfx.mist && settings.gfx.quality !== 'low' && OB.active() ? (game.map.theme.mist ?? 0.75) : 0, fx: postFx(), keyLights: game.view === 'match' && S.lights ? S.lights.list : null });
  if (game.view === 'match' && S.lights) {
    const ex = [];
    if (t < S.flash) { const f = dirFromAngles(S.yaw, S.pitch); ex.push({ x: cam.x + f[0] * 0.9, y: cam.y + f[1] * 0.9 - 0.1, z: cam.z + f[2] * 0.9, r: 8, c: OB.active() ? [0.62, 0.43, 0.2] : [1.5, 1.1, 0.6] }); }
    for (let i = S.mz.length - 1; i >= 0; i--) { const m = S.mz[i], a = 1 - (t - m.t) / 0.07; if (a <= 0) { S.mz.splice(i, 1); continue; } if (ex.length < 3) ex.push({ x: m.x, y: m.y, z: m.z, r: 8, c: OB.active() ? [0.8 * a, 0.56 * a, 0.27 * a] : [1.3 * a, 0.95 * a, 0.5 * a] }); }
    for (const b of S.booms) { const k = (t - b.t) / b.life; if (k < 1 && ex.length < 5) ex.push({ x: b.x, y: b.y + 0.5, z: b.z, r: 16 * (b.sc || 1), c: [2.2 * (1 - k), 1.2 * (1 - k), 0.4 * (1 - k)] }); }
    if (OB.active()) for (const l of OB.extraLights(cam, t)) if (ex.length < 7) ex.push(l);
    updateLights(R, S.lights, cam, t, ex);
  }
  if (game.view === 'match') {
    R.style({ outline: 0, rim: 0.25 });                            // cartoon outline + rim light on characters
    for (const pl of S.players.values()) {
      if (pl.id === game.myId) { if (cam.outside) { pl.rx = S.body.x; pl.ry = S.body.y; pl.rz = S.body.z; pl.ra = S.ownYaw ?? S.yaw; pl.rp = 0; pl.speed = 0; R.models.tag = pl.id; drawPlayer(pl, t, cam); } else S.ownYaw = S.yaw; continue; }
      if (cam.killcam === pl.id) continue;
      R.models.tag = pl.id; drawPlayer(pl, t, cam);
    }
    R.models.tag = null;
    R.style({ outline: 0.0045, rim: 0.35 });
    drawWorldObjects(t, cam);
    R.style();
  }
  R.occlude();
  drawTransparent(t, cam);
  drawViewmodel(t, cam);
  R.end(game.view === 'match' && OB.active() ? OB.outlines(t) : []);
  if (S.wantShot) { S.wantShot = false; try { game.shotURL = canvas.toDataURL('image/png'); game.emit('shot'); } catch { /* ignore */ } }
}

/** Render each operator once (in the sky above the map) and return PNG data URLs for the menu / lobby pickers. */
let portraitCache = null;
export function getPortraits() {
  if (portraitCache) return portraitCache;
  if (!R || !game.map) return null;
  const urls = [], W = 260, H = 360;
  try {
    R.resize(W, H);
    OPERATORS.forEach((op, i) => {
      const pl = { id: -1, rx: 0, ry: 100, rz: 0, ra: 0.5, rp: 0, al: true, crouch: false, lean: 0, speed: 0, walk: 0.3, wpn: 'm4', op: i, team: 0, carry: -1, gd: false, deadAt: 0, meleeAt: -9 };
      const cam = { x: -0.45, y: 100.9, z: -3.05, yaw: Math.PI + 0.12, pitch: 0.02, roll: 0, fov: 0.62 };
      R.begin(cam, { brightness: 3.4, weather: 'clear', fogScale: 1, time: 0, shadowQuality: 1 });
      R.style({ outline: 0, rim: 0.3 });
      drawSoldier(R, pl, 0, { op, tc: op.trim, tm: false, gun: GUNS.m4, accent: [0.5, 0.5, 0.5], gold: false, flash: false });
      R.style(); R.end();
      urls.push(canvas.toDataURL('image/png'));
    });
  } catch (e) { console.error(e); urls.length = 0; }
  resizeAll();
  portraitCache = urls.length ? urls : null;
  return portraitCache;
}

/** A picture of a gun with its parts fitted, for the gunsmith screen (drawn in the sky above the map). Null until the models are in. */
export function gunPicture(id, kit, turn = 0, tilt = 0, W0 = 760, H0 = 330) {
  const g = GUNS[id] || MELEE_GUNS[id]; if (!R || !game.map || !g) return null; loadKits(); if (g.melee ? !meleeReady() : !gunReady(id) || !scopeHeights()) return null;
  let url = null;
  try {
    R.resize(W0, H0); const rear = g.melee ? ({ knife: 0.0, sledgehammer: 0.26 }[id] ?? 0.12) : WEAPONS[id].cat === 'side' ? 0.07 : 0.33, len = Math.abs(g.muzzle) + 0.14 + rear, mid = (rear - Math.abs(g.muzzle) - 0.14) / 2, d = Math.max(0.5, len * 0.98);
    const yw = Math.PI / 2 + 0.31 + turn, pt = -0.2 - tilt, far = d * 1.05, cp = Math.cos(pt);                                   // the camera circles the middle of the gun
    R.begin({ x: Math.sin(yw) * cp * far, y: 99.985 - Math.sin(pt) * far, z: mid + Math.cos(yw) * cp * far, yaw: yw, pitch: pt, roll: 0, fov: 0.55 }, { plain: true, brightness: 3.0, weather: 'clear', fogScale: 1, time: 0, shadowQuality: 1 });
    R.style({ outline: 0, rim: 0.35 }); drawGun(R, g, { origin: [0, 100, 0], yaw: 0, pitch: 0, accent: [0.5, 0.5, 0.5], kit }); R.style(); R.end(); url = canvas.toDataURL('image/png');
  } catch (e) { console.error(e); }
  resizeAll(); return url;
}

// ------------------------------------------------------------------ HUD canvas (reticle, markers, tags, indicators)
const RETICLE = { white: '#ffffff', red: '#ff3b3b', green: '#46ff7a' };
function drawHud(t) {
  const W = S.W, H = S.H, hd = S.hd;
  hctx.setTransform(hd, 0, 0, hd, 0, 0); hctx.clearRect(0, 0, W, H);
  if (game.view !== 'match') return;
  const cx = W / 2, cy = H / 2;

  // spawn protection / low-health vignette
  if (S.alive && S.hp < 35 && !OB.isGhost()) { const a = Math.min(OB.active() && OB.isDown() ? 0.24 : 0.45, (1 - S.hp / 35) * 0.45) + Math.sin(t * 6) * 0.04; const g = hctx.createRadialGradient(cx, cy, H * 0.3, cx, cy, H * 0.8); g.addColorStop(0, 'rgba(180,0,0,0)'); g.addColorStop(1, `rgba(180,0,0,${a})`); hctx.fillStyle = g; hctx.fillRect(0, 0, W, H); }
  if (S.alive && t < S.protectedUntil) { const g = hctx.createRadialGradient(cx, cy, H * 0.35, cx, cy, H * 0.85); g.addColorStop(0, 'rgba(90,200,255,0)'); g.addColorStop(1, 'rgba(90,200,255,0.28)'); hctx.fillStyle = g; hctx.fillRect(0, 0, W, H); }

  if (S.alive && !(OB.active() && (OB.third() || OB.floored()))) {
    const ads = S.adsT;
    if (OB.isInfected()) OB.drawClawReticle(hctx, cx, cy, t, S);
    else if ((wdef(S.cur).scoped ?? S.cur === 'sniper') && ads > 0.6) drawScope(cx, cy, W, H);
    else drawReticle(cx, cy, ads, t);
  }
  if (OB.active()) { OB.drawHud(hctx, W, H, t); if (S.phase !== 'ended') PING.drawPings(hctx, W, H); } else drawMarkers(t, cx, cy, W, H);
  drawNametags(t);

  // hurt: the whole picture goes red, deepest on the side it came from (ahead = top, behind = bottom), and clears in about a second
  if (S.red > 0.004) {
    const k = S.red * (settings.access.reduceShake ? 0.7 : 1), x = S.redX || 0, y = S.redY || 0, far = Math.hypot(W, H) * 0.5; hctx.fillStyle = `rgba(150,0,0,${0.17 * k})`; hctx.fillRect(0, 0, W, H);
    const g = hctx.createLinearGradient(cx + x * W * 0.5, cy + y * H * 0.5, cx - x * W * 0.18, cy - y * H * 0.18); g.addColorStop(0, `rgba(165,0,0,${0.68 * k})`); g.addColorStop(0.35, `rgba(150,0,0,${0.34 * k})`); g.addColorStop(1, 'rgba(140,0,0,0)'); hctx.fillStyle = g; hctx.fillRect(0, 0, W, H);
    const v = hctx.createRadialGradient(cx, cy, far * 0.45, cx, cy, far); v.addColorStop(0, 'rgba(120,0,0,0)'); v.addColorStop(1, `rgba(120,0,0,${0.34 * k})`); hctx.fillStyle = v; hctx.fillRect(0, 0, W, H);
    S.red *= Math.exp(-Math.min(0.1, Math.max(0, t - (S.redT || t))) * 4.0);
  } S.redT = t;
  // damage direction
  for (let i = S.dmgInd.length - 1; i >= 0; i--) {
    const d = S.dmgInd[i], age = t - d.t; if (age > 1.4) { S.dmgInd.splice(i, 1); continue; }
    hctx.strokeStyle = `rgba(255,60,60,${0.85 * (1 - age / 1.4)})`; hctx.lineWidth = 9; hctx.lineCap = 'round';
    const r = Math.min(W, H) * 0.2, a0 = d.ang - Math.PI / 2;
    hctx.beginPath(); hctx.arc(cx, cy, r, a0 - 0.28, a0 + 0.28); hctx.stroke();
  }
  // hit marker
  const hm = t - S.hitMark;
  if (hm < 0.28) {
    const col = S.hitKind === 'kill' ? '255,70,70' : S.hitKind === 'head' ? '255,210,60' : '255,255,255';
    const g = 8 + hm * 20, l = S.hitKind === 'kill' ? 12 : 8;
    hctx.strokeStyle = `rgba(${col},${1 - hm / 0.28})`; hctx.lineWidth = S.hitKind === 'kill' ? 3 : 2;
    hctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { hctx.moveTo(cx + sx * g, cy + sy * g); hctx.lineTo(cx + sx * (g + l), cy + sy * (g + l)); }
    hctx.stroke();
  }
}

function drawReticle(cx, cy, ads, t) {
  const s = settings.sight, col = t - (S.killAt || -9) < 0.35 ? RETICLE.red : RETICLE[s.color] || RETICLE.white, sz = s.size, w = wdef(S.cur), b = S.body;
  const shape = s.shape === 'dot' ? 'cross' : s.shape;
  // dynamic gap (pixels): weapon spread + movement + jumping + recoil, tightened by crouching and aiming
  const speed = Math.min(1.3, Math.hypot(b.vx, b.vz) / 8);
  let target = lerp(w.spread, w.adsSpread, ads) * (OB.armBroken() ? LIMB.aim : 1) * 700 + 4 + speed * 16 + (b.grounded ? 0 : 14) + S.vmKick * 12 + (S.sprintT || 0) * 8;
  target *= b.crouch ? 0.55 : 1;
  target *= lerp(1, 0.6, ads);
  S.retGap = lerp(S.retGap == null ? target : S.retGap, target, 0.22);
  const gap = S.retGap * sz;
  hctx.fillStyle = col; hctx.strokeStyle = col; hctx.lineWidth = 2.2 * sz; hctx.lineCap = 'butt'; hctx.globalAlpha = 0.95;
  hctx.shadowColor = 'rgba(0,0,0,0.75)'; hctx.shadowBlur = 3;
  if (shape === 'cross') {
    const l = 9 * sz;
    hctx.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { hctx.moveTo(cx + dx * gap, cy + dy * gap); hctx.lineTo(cx + dx * (gap + l), cy + dy * (gap + l)); } hctx.stroke();
    hctx.beginPath(); hctx.arc(cx, cy, 1.2 * sz, 0, 7); hctx.fill();
  }
  else if (shape === 'circle') { hctx.beginPath(); hctx.arc(cx, cy, 8 * sz + gap, 0, 7); hctx.stroke(); hctx.beginPath(); hctx.arc(cx, cy, 1.8 * sz, 0, 7); hctx.fill(); }
  else if (shape === 'chevron') { hctx.beginPath(); hctx.moveTo(cx - 9 * sz - gap * 0.4, cy + 8 * sz + gap * 0.4); hctx.lineTo(cx, cy); hctx.lineTo(cx + 9 * sz + gap * 0.4, cy + 8 * sz + gap * 0.4); hctx.stroke(); }
  hctx.shadowBlur = 0; hctx.globalAlpha = 1;
}

function drawScope(cx, cy, W, H) {
  const r = Math.min(W, H) * 0.42;
  hctx.fillStyle = '#000'; hctx.beginPath(); hctx.rect(0, 0, W, H); hctx.arc(cx, cy, r, 0, Math.PI * 2, true); hctx.fill('evenodd');
  hctx.strokeStyle = 'rgba(0,0,0,0.9)'; hctx.lineWidth = 2; hctx.beginPath(); hctx.moveTo(cx - r, cy); hctx.lineTo(cx + r, cy); hctx.moveTo(cx, cy - r); hctx.lineTo(cx, cy + r); hctx.stroke();
  hctx.fillStyle = performance.now() / 1000 - (S.killAt || -9) < 0.35 ? RETICLE.red : RETICLE[settings.sight.color] || RETICLE.white; hctx.beginPath(); hctx.arc(cx, cy, 2, 0, 7); hctx.fill();
}

function clampToScreen(p, W, H, m = 40) {
  return { x: clamp(p.x, m, W - m), y: clamp(p.y, m, H - m), off: p.x < m || p.x > W - m || p.y < m || p.y > H - m };
}

function worldMarker(x, y, z, label, css, W, H) {
  const sc = W / canvas.width;
  let p = R.project(x, y, z);
  let sx, sy, off = false;
  if (!p) { // behind the camera: pin to bottom edge
    const dx = x - S.cam.x, dz = z - S.cam.z, rgt = dx * Math.cos(S.cam.yaw) - dz * Math.sin(S.cam.yaw);
    sx = rgt > 0 ? W - 40 : 40; sy = H - 70; off = true;
  } else { const c = clampToScreen({ x: p.x * sc, y: p.y * (H / canvas.height) }, W, H, 44); sx = c.x; sy = c.y; off = c.off; }
  const d = Math.hypot(x - S.cam.x, y - S.cam.y, z - S.cam.z);
  hctx.fillStyle = css; hctx.strokeStyle = 'rgba(0,0,0,0.6)'; hctx.lineWidth = 3;
  hctx.beginPath(); hctx.moveTo(sx, sy - 9); hctx.lineTo(sx + 8, sy); hctx.lineTo(sx, sy + 9); hctx.lineTo(sx - 8, sy); hctx.closePath(); hctx.stroke(); hctx.fill();
  hctx.font = '700 11px system-ui, sans-serif'; hctx.textAlign = 'center'; hctx.fillStyle = '#fff'; hctx.strokeText(`${label} ${Math.round(d)}m`, sx, sy + 24); hctx.fillText(`${label} ${Math.round(d)}m`, sx, sy + 24);
  return off;
}

function drawMarkers(t, cx, cy, W, H) {
  if (!S.alive || S.phase === 'ended') return;
  const mp = game.map; hctx.lineJoin = 'round';
  if (S.flags) S.flags.forEach((f, i) => {
    const ti = teamInfo(i), own = i === S.team;
    let label = own ? 'DEFEND' : 'ATTACK', st = f[0];
    if (st === 1) label = own ? 'KILL CARRIER' : (f[1] === game.myId ? 'RETURN TO BASE' : 'ESCORT');
    if (st === 2) label = own ? 'RETURN' : 'TAKE';
    if (st === 0 && !own && S.carrying >= 0) return;
    if (st === 0 && own && S.carrying < 0) label = 'FLAG';
    worldMarker(f[2], f[3] + 2.4, f[4], label, ti.css, W, H);
  });
  if (S.carrying >= 0 && S.flags) { const hm = mp.flags[S.team]; worldMarker(hm.x, hm.y + 2.4, hm.z, S.flags[S.team][0] === 0 ? 'CAPTURE' : 'FLAG MISSING', '#fff', W, H); }
  if (game.mode === 'koth') { const h = mp.hill; worldMarker(h.x, h.y + 3.2, h.z, 'HILL', S.hill === -2 ? '#e8e8ee' : S.hill === -1 ? '#ffd23f' : teamInfo(S.hill).css, W, H); }
  if (game.mode === 'gg' && S.goldenW && S.goldenW[0] == null) worldMarker(S.goldenW[1], S.goldenW[3] + 2, S.goldenW[2], 'GOLDEN GUN', '#ffd23f', W, H);
  if (game.mode === 'gg' && S.goldenW && S.goldenW[0] != null && S.goldenW[0] !== game.myId) { const h = S.players.get(S.goldenW[0]); if (h && h.al) worldMarker(h.rx, h.ry + 2.6, h.rz, 'GOLD', '#ffd23f', W, H); }
  for (const k of S.tokens) worldMarker(k[1], k[2] + 1.2, k[3], k[4] === S.team ? 'DENY' : 'INTEL', teamInfo(k[4]).css, W, H);
  for (const pl of S.players.values()) if (pl.ex && pl.al && pl.id !== game.myId) worldMarker(pl.rx, pl.ry + 2.35, pl.rz, 'EXPOSED', '#ff3b30', W, H);
  S.calls = S.calls.filter(c => t - c.t < CALL_LIFE);
  for (const c of S.calls) { const d = CALLS.find(x => x.k === c.k); worldMarker(c.p[0], c.p[1] + 0.9, c.p[2], `${c.id === game.myId ? 'YOU' : nameOf(c.id)}: ${d.label.toUpperCase()}`, d.css, W, H); }
}

function drawNametags(t) {
  const tm = teamMode(), sc = S.W / canvas.width, scy = S.H / canvas.height;
  for (const pl of S.players.values()) {
    if (pl.id === game.myId || !pl.al) continue;
    const ally = tm && pl.team === S.team; if (ally && OB.hudCut() >= 3) continue;      // Expert: no names
    if (!ally && !settings.access.shapeCues) continue;
    const p = R.project(pl.rx, pl.ry + (pl.crouch ? 1.35 : 1.95), pl.rz); if (!p) continue;
    const eye = eyePos(), head = [pl.rx, pl.ry + 1.5, pl.rz];
    const dir = [head[0] - eye[0], head[1] - eye[1], head[2] - eye[2]], dist = Math.hypot(dir[0], dir[1], dir[2]);
    const los = !raycast(game.map.boxes, eye, [dir[0] / dist, dir[1] / dist, dir[2] / dist], dist - 0.3);
    if (!ally && !los) continue;
    const x = p.x * sc, y = p.y * scy, ti = teamInfo(pl.team), a = los ? 1 : 0.4;
    hctx.globalAlpha = a; hctx.textAlign = 'center'; hctx.font = '700 12px system-ui, sans-serif';
    hctx.lineWidth = 3; hctx.strokeStyle = 'rgba(0,0,0,0.65)';
    const label = (settings.access.shapeCues && tm ? ti.shape + ' ' : '') + pl.name;
    hctx.strokeText(label, x, y - 10); hctx.fillStyle = tm ? ti.css : '#fff'; hctx.fillText(label, x, y - 10);
    if (ally) { hctx.fillStyle = 'rgba(0,0,0,0.55)'; hctx.fillRect(x - 20, y - 6, 40, 4); hctx.fillStyle = pl.hp > 40 ? '#6f6' : '#f66'; hctx.fillRect(x - 20, y - 6, 40 * clamp(pl.hp / 100, 0, 1), 4); }
    if (!ally && settings.access.shapeCues) { hctx.fillStyle = '#ff5050'; hctx.fillText('▼', x, y + 4); }
    hctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ minimap
let miniStatic = null;
function buildMini() {
  if (!game.map) return;
  const scale = 5, ox = (game.map.hx || 28) + 2, oz = (game.map.hz || 28) + 2;
  const c = document.createElement('canvas'); c.width = ox * 2 * scale; c.height = oz * 2 * scale; const g = c.getContext('2d');
  g.fillStyle = '#10151c'; g.fillRect(0, 0, c.width, c.height);
  const boxes = game.map.boxes.filter(b => !b.roof && b.y0 < 7).sort((a, b) => a.y1 - b.y1);
  for (const b of boxes) {
    const h = b.y1; if (h <= 0.01 && b.y0 < 0) { continue; }
    const v = Math.round(clamp(40 + h * 22, 40, 150));
    g.fillStyle = h < 0.7 ? `rgb(${v + 10},${v + 14},${v + 20})` : `rgb(${v},${v + 8},${v + 22})`;
    g.fillRect((b.x0 + ox) * scale, (b.z0 + oz) * scale, (b.x1 - b.x0) * scale, (b.z1 - b.z0) * scale);
    if (h > 1.4) { g.strokeStyle = 'rgba(160,190,230,0.55)'; g.lineWidth = 1; g.strokeRect((b.x0 + ox) * scale + 0.5, (b.z0 + oz) * scale + 0.5, (b.x1 - b.x0) * scale - 1, (b.z1 - b.z0) * scale - 1); }
  }
  miniStatic = { c, scale, ox, oz };
}

function drawMini(t) {
  const show = settings.hud.minimap && OB.hudCut() < 2;   // Hard and Expert take the map away
  if (S.uiPrev.mini !== show) { S.uiPrev.mini = show; miniCanvas.style.display = show ? '' : 'none'; }
  if (!show || !miniStatic || game.view !== 'match') return;
  const w = miniCanvas.width, ppu = w / 46;                         // ~46 world units across
  const b = S.body, sc = miniStatic.scale;
  mctx.clearRect(0, 0, w, w);
  mctx.save(); mctx.beginPath(); mctx.roundRect ? mctx.roundRect(0, 0, w, w, 10) : mctx.rect(0, 0, w, w); mctx.clip();
  mctx.fillStyle = '#0b0f14'; mctx.fillRect(0, 0, w, w);
  mctx.translate(w / 2, w / 2);
  const rotate = settings.hud.mapRotate;
  if (rotate) mctx.rotate(S.yaw);
  mctx.translate(-b.x * ppu, -b.z * ppu);
  const k = ppu / sc;
  mctx.drawImage(miniStatic.c, -miniStatic.ox * ppu, -miniStatic.oz * ppu, miniStatic.c.width * k, miniStatic.c.height * k);
  const dot = (x, z, r, col) => { mctx.fillStyle = col; mctx.beginPath(); mctx.arc(x * ppu, z * ppu, r, 0, 7); mctx.fill(); };
  // objectives
  const mp = game.map;
  if (game.mode === 'koth') { const h = mp.hill; mctx.strokeStyle = S.hill === -2 ? '#ddd' : S.hill === -1 ? '#fc3' : teamInfo(S.hill).css; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(h.x * ppu, h.z * ppu, h.r * ppu, 0, 7); mctx.stroke(); }
  if (S.flags) S.flags.forEach((f, i) => { mctx.fillStyle = teamInfo(i).css; mctx.fillRect(f[2] * ppu - 4, f[4] * ppu - 4, 8, 8); });
  if (game.mode === 'gg' && S.goldenW && S.goldenW[0] == null) dot(S.goldenW[1], S.goldenW[2], 4, '#ffd23f');
  for (const k2 of S.tokens) dot(k2[1], k2[3], 3, teamInfo(k2[4]).css);
  mp.pickups.forEach((p, i) => { if (S.pk[i] === '1' && !OB.hasPart(S.pkKinds[i])) dot(p.x, p.z, 1.8, PICKUP_COLORS[S.pkKinds[i]] || '#fff'); });
  for (const m of S.minesWorld) { if (teamMode() ? m[7] === S.team : m[8] === game.myId) dot(m[1], m[3], 2, '#6f6'); }
  for (const L of S.lz) { if (teamMode() ? L[8] === S.team : L[9] === game.myId) dot(L[1], L[3], 2, '#f66'); }
  for (const q of PING.pingsLive()) dot(q.p[0], q.p[2], 4, q.c);
  for (const c of S.calls) { const col = CALLS.find(x => x.k === c.k).css, age = t - c.t; dot(c.p[0], c.p[2], 4, col); mctx.strokeStyle = col; mctx.lineWidth = 2; mctx.globalAlpha = Math.max(0, 1 - (age % 1)); mctx.beginPath(); mctx.arc(c.p[0] * ppu, c.p[2] * ppu, 4 + (age % 1) * 14, 0, 7); mctx.stroke(); mctx.globalAlpha = 1; }
  for (const u of S.units) {                                                          // friendly units
    const mine = teamMode() ? u.tm === S.team : u.o === game.myId; if (!mine) continue;
    mctx.fillStyle = '#6f6'; mctx.fillRect(u.x * ppu - 3, u.z * ppu - 3, 6, 6);
    if (u.ty === 'barrier') { mctx.strokeStyle = '#6f6'; mctx.lineWidth = 3; mctx.beginPath(); mctx.moveTo(u.bx[0] * ppu, u.bx[2] * ppu); mctx.lineTo(u.bx[1] * ppu, u.bx[3] * ppu); mctx.stroke(); }
  }
  if (S.fx.uav > t || S.fx.radar > t) { const ph = (t * 0.7) % 1; mctx.strokeStyle = `rgba(120,255,200,${0.45 * (1 - ph)})`; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(b.x * ppu, b.z * ppu, ph * 24 * ppu, 0, 7); mctx.stroke(); }
  if (S.cams) for (let i = 0; i < S.cams.length; i++) miniCamera(mctx, S.cams[i], t + S.camOff, ppu, (S.camAlert[i] || 0) > t);
  // players
  const tm = teamMode();
  for (const pl of S.players.values()) {
    if (pl.id === game.myId || !pl.al) continue;
    const ally = tm && pl.team === S.team, sp = (S.spotted.get(pl.id) || 0) > t || !!pl.ex, uav = S.fx.uav > t, radar = S.fx.radar > t;
    if (!ally && !sp && !uav && !radar) continue;
    const ti = teamInfo(pl.team);
    mctx.save(); mctx.translate(pl.rx * ppu, pl.rz * ppu); mctx.rotate(-pl.ra);
    if (radar) {                                                                      // radar: the way everyone is facing
      mctx.fillStyle = ally ? 'rgba(120,220,255,0.22)' : 'rgba(255,90,70,0.28)';
      mctx.beginPath(); mctx.moveTo(0, 0); mctx.arc(0, 0, 9 * ppu, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); mctx.closePath(); mctx.fill();
    }
    mctx.fillStyle = ally ? ti.css : '#ff4a4a';
    if (ally || !settings.access.shapeCues) { mctx.beginPath(); mctx.moveTo(0, -6); mctx.lineTo(4.5, 4); mctx.lineTo(-4.5, 4); mctx.closePath(); mctx.fill(); }
    else { mctx.fillRect(-4, -4, 8, 8); }
    mctx.restore();
  }
  mctx.restore();
  // self
  mctx.save(); mctx.translate(w / 2, w / 2); if (!rotate) mctx.rotate(-S.yaw);
  mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1.5;
  mctx.beginPath(); mctx.moveTo(0, -8); mctx.lineTo(6, 6); mctx.lineTo(0, 3); mctx.lineTo(-6, 6); mctx.closePath(); mctx.stroke(); mctx.fill();
  mctx.restore();
  mctx.strokeStyle = 'rgba(255,255,255,0.25)'; mctx.lineWidth = 2; mctx.strokeRect(1, 1, w - 2, w - 2);
}

// ------------------------------------------------------------------ killstreak HUD
let ksEl = null;
function ensureStreakUI() {
  if (ksEl) return;
  ksEl = document.createElement('div'); ksEl.id = 'h-ks';
  ksEl.innerHTML = '<div id="ks-offer" class="hidden"></div><div id="ks-fx"></div><div id="ks-track"></div>';
  $('hud-root').appendChild(ksEl);
}
function updateStreakUI(t) {
  ensureStreakUI();
  const alive = S.alive && S.phase !== 'ended';
  // progress towards the next reward
  const next = STREAK_TIERS.find(x => x > S.streak), pips = STREAK_TIERS.map(x => `<i class="${S.streak >= x ? 'on' : ''}">${x}</i>`).join('');
  const trk = alive ? `<span class="lbl">STREAK</span><b>${S.streak}</b>${pips}${next ? `<em>${next - S.streak} to go</em>` : '<em>max</em>'}` : '';
  if (S.uiPrev.ksTrack !== trk) { S.uiPrev.ksTrack = trk; $('ks-track').innerHTML = trk; }
  // active effects
  const fx = [];
  if (S.fx.uav > t) fx.push(`UAV <b>${Math.ceil(S.fx.uav - t)}s</b>`);
  if (S.fx.radar > t) fx.push(`RADAR <b>${Math.ceil(S.fx.radar - t)}s</b>`);
  if (S.exposed) fx.push('EXPOSED');
  if (S.fx.helmet) fx.push('HELMET');
  if (S.fx.wall) fx.push('WALL BOOTS');
  const mine = S.units.filter(u => (teamMode() ? u.tm === S.team : u.o === game.myId) && u.ty !== 'barrier').length;
  const fxh = fx.map(x => `<span>${x}</span>`).join('');
  if (S.uiPrev.ksFx !== fxh) { S.uiPrev.ksFx = fxh; $('ks-fx').innerHTML = fxh; }
  // pick-one menu
  const o = alive && S.offer && t < S.offer.until ? S.offer : null, el = $('ks-offer');
  const key = o ? o.tier + o.opts.join() + Math.ceil(o.until - t) : '';
  if (S.uiPrev.ksOffer !== key) {
    S.uiPrev.ksOffer = key; el.classList.toggle('hidden', !o);
    if (o) el.innerHTML = `<div class="ttl">${o.tier} KILL STREAK <span>choose · ${Math.ceil(o.until - t)}s</span></div><div class="cards">` + o.opts.map((id, i) => `<div class="card"><kbd>${i + 1}</kbd><b>${STREAK_INFO[id].name}</b><small>${STREAK_INFO[id].desc}</small></div>`).join('') + '</div>';
  }
}

// ------------------------------------------------------------------ DOM HUD
function setText(id, v) { if (S.uiPrev[id] !== v) { S.uiPrev[id] = v; $(id).textContent = v; } }
function setStyle(id, prop, v) { const k = id + prop; if (S.uiPrev[k] !== v) { S.uiPrev[k] = v; $(id).style[prop] = v; } }
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function updateHUD(t) {
  const root = $('hud-root');
  const show = game.view === 'match';
  root.classList.toggle('hidden', !show);
  if (!show) return;
  const m = MODES[game.mode] || MODES.dm, tm = m.team, lim = game.match ? game.match.limit : 0;
  // score bar
  if (tm) {
    const a = teamInfo(0), b = teamInfo(1);
    setText('h-nameA', a.shape + ' ' + a.name); setText('h-nameB', b.name + ' ' + b.shape);
    setStyle('h-nameA', 'color', a.css); setStyle('h-nameB', 'color', b.css);
    setText('h-scoreA', String(S.teamScore[0])); setText('h-scoreB', String(S.teamScore[1]));
  } else {
    const me = S.players.get(game.myId), list = [...S.players.values()].sort((x, y) => y.sc - x.sc);
    const lead = list[0];
    setText('h-nameA', 'YOU'); setStyle('h-nameA', 'color', '#ffd23f'); setText('h-scoreA', String(me ? me.sc : 0));
    setText('h-nameB', lead && lead.id !== game.myId ? lead.name.toUpperCase() : (list[1] ? list[1].name.toUpperCase() : '—')); setStyle('h-nameB', 'color', '#e9edf3');
    setText('h-scoreB', String(lead && lead.id !== game.myId ? lead.sc : (list[1] ? list[1].sc : 0)));
  }
  setText('h-timer', S.phase === 'countdown' ? 'GET READY' : fmtTime(S.timeLeft));
  setText('h-limit', `${m.limitLabel.toUpperCase()}: ${lim}`);
  // objective strip
  let obj = m.name.toUpperCase();
  if (game.mode === 'ctf' && S.carrying >= 0) obj = 'CARRYING THE ENEMY FLAG · RETURN TO BASE';
  else if (game.mode === 'ctf' && S.flags) obj = `CAPTURE THE FLAG · ${S.flags.map((f, i) => `${teamInfo(i).name} ${['HOME', 'TAKEN', 'DROPPED'][f[0]]}`).join(' · ')}`;
  else if (game.mode === 'koth') obj = S.hill === -1 ? 'HILL CONTESTED' : S.hill === -2 ? 'HILL NEUTRAL · CAPTURE IT' : `${teamInfo(S.hill).name} HOLD THE HILL`;
  else if (game.mode === 'gg') obj = S.goldenW && S.goldenW[0] != null ? `${nameOf(S.goldenW[0]).toUpperCase()} HOLDS THE GOLDEN GUN` : 'GOLDEN GUN IS UP FOR GRABS';
  setText('h-objective', obj);
  // vitals + ammo
  setStyle('h-hpbar', 'visibility', OB.isGhost() ? 'hidden' : 'visible'); setText('h-hp', OB.isGhost() ? '' : String(Math.max(0, Math.round(S.hp)))); setStyle('h-hpbar', 'width', clamp(S.hp, 0, 100) + '%');
  setStyle('h-hpbar', 'background', S.hp > 50 ? '#4cd964' : S.hp > 25 ? '#ffb020' : '#ff4040');
  setText('h-armor', String(Math.round(S.armor))); setStyle('h-armorbar', 'width', clamp(S.armor, 0, 100) + '%');
  const w = wdef(S.cur), inv = S.inv[S.cur];
  setText('h-wpn', w ? w.name : '');
  if (inv) {
    const arm = !!MELEE[S.cur]; $('h-mag').parentElement.classList.toggle('hidden', arm); if (!arm) { setText('h-mag', S.reloadEnd ? 'RELOADING' : String(inv.mag)); setText('h-reserve', inv.reserve === Infinity ? '∞' : String(inv.reserve)); }
  }
  if (!OB.active()) updateStreakUI(t); else if (ksEl) ksEl.classList.add('hidden');
  OB.updateHUD(t);
  setText('h-mines', `MINE ${S.mines} · LASER ${S.lasers} · KNIFE ${S.knives}`);
  const prot = S.alive && t < S.protectedUntil; $('h-prot').classList.toggle('hidden', !prot);
  // weapon slots
  const slots = $('h-slots');
  const noNum = OB.hudCut() >= 1, key = noNum ? 'none' : owned().join(',') + S.cur;
  if (S.uiPrev.slots !== key) {
    S.uiPrev.slots = key;
    const NO = { main: 1, side: 2, melee: 3 }, num = (x) => OB.active() ? NO[slotOf(x)] : CATEGORIES.indexOf(WEAPONS[x].cat) + 1; slots.innerHTML = noNum ? '' : owned().sort((p, q) => num(p) - num(q)).map(x => `<span class="${x === S.cur ? 'on' : ''}" style="--wc:${(WEAPONS[x] || MELEE[x]).color}">${num(x)}</span>`).join('');
  }
  // countdown / dead text
  const cd = $('h-countdown');
  if (S.phase === 'countdown') { cd.classList.remove('hidden'); setText('h-countdown', String(Math.max(1, S.countdown))); } else cd.classList.add('hidden');
  if (!S.alive && S.phase === 'play') $('h-dead').classList.remove('hidden');
  // ping / fps
  setText('h-ping', `${pingMs} ms · ${fps} fps`);
  // scoreboard (hold)
  const showBoard = actionDown('score');
  $('scoreboard').classList.toggle('hidden', !showBoard); document.body.classList.toggle('board-open', showBoard);
  if (showBoard && t - S.boardAt > 0.25) {
    S.boardAt = t;
    const players = [...S.players.values()].map(p => ({ id: p.id, name: p.name || 'Operator', team: p.team || 0, bot: p.bot, op: p.op || 0, k: p.k || 0, d: p.d || 0, a: p.a || 0, cp: p.cp || 0, rt: p.rt || 0, sc: p.sc || 0, alive: p.al, ck: p.ck || 0, sk: p.sk || 0, sq: p.sq }));
    $('scoreboard-body').innerHTML = boardHTML({ players, teamMode: tm, mode: game.mode, myId: game.myId, teamScore: S.teamScore, info: OB.active() ? OB.boardInfo() : null });
    $('sb-title').textContent = OB.active() ? m.name : `${m.name} · ${(game.map && game.map.name || game.mapId).toUpperCase()}`;
  }
}

// ------------------------------------------------------------------ main loop
let last = now(), fpsAcc = 0, fpsN = 0, pingAt = 0;
function frame() {
  requestAnimationFrame(frame);
  const t = now(); let dt = t - last; last = t; dt = Math.min(dt, 0.05);
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; if (game.view === 'match') tuneResolution(fps); }
  try {
    beginFrame();
    if (game.view === 'match') {
      if (padPressed('pause')) game.emit('pause-toggle');
      updateLocal(dt, t); updateRemotes(dt, t); OB.update(dt, t);
      if (t - pingAt > 2) { pingAt = t; send({ t: 'ping', ts: performance.now() }); }
    }
    render(t, dt); drawHud(t); drawMini(t); updateHUD(t);
    endFrame();
  } catch (e) { console.error(e); }
}

export function takeScreenshot() { S.wantShot = true; }
export { requestLock, releaseLock };
export function setTeam(team) { send({ t: 'team', team }); }
export function sendCfg(cfg) { send({ t: 'cfg', ...cfg }); }
export function startMatch() { send({ t: 'start' }); }
export function sendVote(map) { send({ t: 'vote', map }); }
export function backToLobby() { send({ t: 'lobby' }); }
export function setOperator(op) { send({ t: 'op', op }); }
export function isHost() { return game.room && game.room.host === game.myId; }
