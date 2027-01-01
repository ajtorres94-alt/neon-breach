// Pings on the player's side: what the crosshair is on, the key (tap, double tap, hold for the wheel), and the markers.
// What there is to point out: shared/pings.js. The server has the last word on all of it: server/pings.js.
import { PINGS } from '/shared/pings.js';
import { ST, isCommon } from '/shared/outbreak.js';
import { raycast, dirFromAngles } from '/shared/physics.js';
import { OB, isInfected, hasPart, hudCut } from './outbreak.js';
import { gone } from './usables.js';
import * as audio from './audio.js';
let C = null, live = [];
export function initPings(ctx) { C = ctx; }
export function clearPings() { live = []; }
export const pingsLive = () => live;
const S = () => C.S, mine = () => (S().players.get(C.game.myId) || {}).o || {}, now = () => performance.now() / 1000;
/** Down or held, you can still call out. A ghost can too. */
export const canPing = () => { const o = mine(); return S().alive || o.st === ST.DOWN || o.st === ST.PINNED || isInfected() && o.st === ST.GHOST; };
const MID = { brute: 1.5, spider: 0.8, crawler: 0.3 }, mid = (k) => MID[k] || 1.05;

/** What is being pointed at: { k, i, p } to send, or { k: 'ack', i } for somebody else's ping. force: 'danger' and the like always mean the spot. */
export function aim(force) {
  const s = S(), o = mine(), map = C.game.map, e = C.eye(), d = dirFromAngles(s.yaw, s.pitch), inf = isInfected();
  if (!force && !inf && (o.st === ST.DOWN || o.st === ST.PINNED)) return { k: 'help' };
  let best = null; const look = (x, y, z, r, w, far, give) => {
    const v = [x - e[0], y - e[1], z - e[2]], L = Math.hypot(...v); if (L > far || L < 0.2) return; const c = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / L; if (c < 0.9 && L > 1.6) return;
    const a = Math.acos(Math.min(1, c)) / (Math.atan(r / L) + 0.018) * w; if (a >= w || best && a >= best.a || !C.los(x, y, z)) return; best = { a, give };
  };
  if (!force) {
    for (const q of live) if (q.id !== C.game.myId && !q.acks.includes(C.game.myId)) { const v = [q.p[0] - e[0], q.p[1] + 1 - e[1], q.p[2] - e[2]], L = Math.hypot(...v); if (L > 1.5 && (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / L > Math.cos(0.05)) return { k: 'ack', i: q.n }; }
    for (const p of s.players.values()) { if (p.id === C.game.myId || !p.o) continue;
      if (p.team === 0 && (p.al || p.o.st === ST.DOWN)) { const dn = p.o.st === ST.DOWN, pn = p.o.st === ST.PINNED; look(p.rx, p.ry + (dn ? 0.4 : 1), p.rz, inf || dn || pn ? 0.7 : 0.28, inf ? 0.6 : dn || pn ? 0.45 : 1.25, 90, { k: inf ? 'prey' : dn ? 'revive' : pn ? 'free' : 'mate', i: p.id }); }
      else if (!inf && p.team === 1 && p.al && p.o.st !== ST.GHOST && !p.o.bd) look(p.rx, p.ry + 1, p.rz, 0.8, 0.5, 90, { k: 'foe', i: -p.id }); }
    if (!inf) {
      for (const z of OB.ents.values()) if (z.st !== 10 && z.vis !== false) look(z.rx, z.ry + mid(z.k), z.rz, z.k === 'brute' ? 1.1 : 0.7, isCommon(z.k) ? 1.05 : 0.5, 90, { k: z.k === 'common' ? 'horde' : 'foe', i: z.id });
      map.pickups.forEach((k, i) => { if (s.pk[i] === '1' && !hasPart(s.pkKinds[i])) look(k.x, k.y + 0.1, k.z, 0.4, 0.85, 45, { k: 'item', i }); });
      const used = gone(OB.st), st = OB.st || {}, here = (b) => map.boxes.includes(b), dyn = (id) => (map.dyn.find(q => q.id === id) || {}).box;
      for (const p of map.props || []) if (p.kind === 'oil' ? here(dyn(p.id)) : p.kind === 'ext' && !used.has(p.id)) look(p.x, p.y + (p.kind === 'oil' ? 0.5 : 0), p.z, 0.45, 0.9, 50, { k: p.kind === 'oil' ? 'drum' : 'ext', p: [p.x, p.y, p.z] });
      (map.crescendos || []).forEach((c, i) => { const a = (st.al || [])[i] || [0, 0, '', 0]; if (a[0] < 2 || a[3]) for (const q of a[3] && c.off ? [c.off] : [c, ...(c.sw || [])]) look(q.x, q.y, q.z, 0.5, 0.8, 45, { k: 'panel', p: [q.x, q.y - 0.9, q.z] }); });
      if (st.fn === 0) for (const f of map.finales || (map.finale ? [map.finale] : [])) look(f.radio.x, (f.radio.y || 0) + 1, f.radio.z, 0.6, 0.8, 45, { k: 'panel', p: [f.radio.x, f.radio.y || 0, f.radio.z] });
      const mb = (b) => b && [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2];
      for (const c of map.closets || []) { const b = dyn(c.door); if (here(b)) { const m = mb(b); near(m, c.out); look(...m, 0.8, 0.9, 45, { k: 'closet', p: [c.out.x, c.out.y || b.y0, c.out.z] }); } }
      for (const D of map.safe || []) { const b = dyn(D.id), m = mb(b); if (m) look(...m, 0.9, 0.95, 60, { k: 'door', p: [m[0], b.y0, m[2]] }); }
    }
    if (best) return best.give;
  }
  const h = raycast(map.boxes, e, d, 105); if (!h) return null; const t = Math.max(0, h.t - 0.35), q = [e[0] + d[0] * t, e[1] + d[1] * t, e[2] + d[2] * t], f = raycast(map.boxes, q, [0, -1, 0], 5);   // down to what somebody would stand on
  if (f) q[1] -= f.t; return { k: force || 'go', p: q };
}
/** The middle of a door is inside its own box: look for it on the side you would stand. */
function near(m, o) { const l = Math.hypot(o.x - m[0], o.z - m[2]) || 1; m[0] += (o.x - m[0]) / l * 0.5; m[2] += (o.z - m[2]) / l * 0.5; }

let tapAt = -9, tapK = '';
/** A tap: whatever is under the crosshair. Twice on a bare spot: danger there. */
export function tap() {
  const t = now(); let m = aim(); if (!m) { C.toast('TOO FAR TO POINT OUT', '#aaa'); return; }
  const k = m.k; if (k === 'go' && tapK === 'go' && t - tapAt < 0.45) m = { ...m, k: 'danger' }; tapAt = t; tapK = m.k; C.send({ t: 'call', ...m });
}
/** From the wheel. */
export function pick(k) { const m = PINGS[k].me ? { k } : aim(k); if (!m) { C.toast('TOO FAR TO POINT OUT', '#aaa'); return; } C.send({ t: 'call', ...m }); }

const BAD = new Set(['danger', 'foe', 'horde', 'revive', 'free', 'help', 'prey', 'drum']), who = (id) => id === C.game.myId ? 'YOU' : C.nameOf(id).toUpperCase();
const text = (k, w) => PINGS[k].label.replace('{n}', hudCut() >= 3 && (k === 'revive' || k === 'free' || k === 'mate') ? 'THEM' : w || '');
export function onCall(ev) {
  const Q = PINGS[ev.k]; if (!Q) return; const t = now(), me = ev.id === C.game.myId, s = text(ev.k, ev.w);
  if (ev.x) live = live.filter(q => q.n !== ev.x);
  if (Q.life) { const m = live.filter(q => q.id === ev.id); if (m.length > 2) live.splice(live.indexOf(m[0]), 1); live.push({ n: ev.n, id: ev.id, k: ev.k, i: ev.i, p: ev.p, s, c: Q.c, g: Q.g, t, life: Q.life, acks: [] }); }
  if (!me) C.toast(`${who(ev.id)}: ${s}`, Q.c); audio.play(BAD.has(ev.k) ? 'pingbad' : 'pinggo', { vol: me ? 0.7 : 1 });
}
export function onAck(ev) { const q = live.find(q => q.n === ev.n); if (!q) return; q.acks.push(ev.id); q.t = Math.max(q.t, now() - q.life + 4); audio.play('pingack', { vol: 0.8 }); if (q.id === C.game.myId || ev.id === C.game.myId) C.toast(`${who(ev.id)}: ON IT`, '#7dff9b'); }

/** Is it still there? Follows whatever moves, as long as you can see it. */
function follow(q) {
  const s = S();
  if (q.k === 'foe' || q.k === 'horde') { if (q.i < 0) { const p = s.players.get(-q.i); if (!p || !p.al) return false; if (C.los(p.rx, p.ry + 1, p.rz)) q.p = [p.rx, p.ry, p.rz]; return true; } const e = OB.ents.get(q.i); if (e) { q.seen = true; q.h = mid(e.k) * 2; if (C.los(e.rx, e.ry + mid(e.k), e.rz)) q.p = [e.rx, e.ry, e.rz]; } else if (q.seen) return false; return true; }
  if (q.k === 'item') return s.pk[q.i] !== '0';
  if (q.k === 'drum') { const p = (C.game.map.props || []).find(p => p.kind === 'oil' && Math.hypot(p.x - q.p[0], p.z - q.p[2]) < 0.5), b = p && C.game.map.dyn.find(d => d.id === p.id); return !b || C.game.map.boxes.includes(b.box); }
  if (q.k === 'revive' || q.k === 'free' || q.k === 'mate' || q.k === 'prey' || PINGS[q.k].me) { const id = PINGS[q.k].me ? q.id : q.i, p = s.players.get(id); if (id === C.game.myId) { q.p = [s.body.x, s.body.y, s.body.z]; return true; } if (!p || !p.o) return false; q.p = [p.rx, p.ry, p.rz]; return q.k === 'revive' ? p.o.st === ST.DOWN : q.k === 'free' ? p.o.st === ST.PINNED : true; }
  return true;
}
const SIGN = {
  down: (h) => { h.moveTo(0, 5); h.lineTo(-5, -1); h.moveTo(0, 5); h.lineTo(5, -1); h.moveTo(0, 5); h.lineTo(0, -6); },
  bang: (h) => { h.moveTo(0, -6); h.lineTo(0, 1.5); h.moveTo(0, 5.4); h.lineTo(0, 5.6); },
  shield: (h) => { h.moveTo(0, -6); h.lineTo(5, -4); h.lineTo(4, 2); h.lineTo(0, 6); h.lineTo(-4, 2); h.lineTo(-5, -4); h.closePath(); },
  dots: (h) => { for (const [x, y] of [[0, -4], [-4.5, 3], [4.5, 3]]) { h.moveTo(x + 1.3, y); h.arc(x, y, 1.3, 0, 7); } },
  plus: (h) => { h.moveTo(0, -5); h.lineTo(0, 5); h.moveTo(-5, 0); h.lineTo(5, 0); },
  box: (h) => { h.rect(-5, -3, 10, 8); h.moveTo(-5, 0); h.lineTo(5, 0); h.moveTo(-2, -3); h.lineTo(-2, -5.5); h.lineTo(2, -5.5); h.lineTo(2, -3); },
  gear: (h) => { h.moveTo(1, -7); h.lineTo(-4, 1); h.lineTo(0, 1); h.lineTo(-1, 7); h.lineTo(4, -1); h.lineTo(0, -1); h.closePath(); },
};
/** The markers. Off the screen they wait at its edge with an arrow. Close to the crosshair they fade, so they never cover what you shoot at. */
export function drawPings(h, W, H) {
  const t = now(), s = S(), cam = s.cam, cx = W / 2, cy = H / 2; live = live.filter(q => t - q.t < q.life && follow(q)); h.save(); h.lineJoin = h.lineCap = 'round'; h.textAlign = 'center';
  for (const q of live) {
    if (q.id === C.game.myId && PINGS[q.k].me) continue;
    const age = t - q.t, y = q.p[1] + (q.k === 'item' || q.k === 'ext' ? 0.55 : q.h || (q.k === 'drum' ? 1.4 : 1.15)) + 0.15, v = [q.p[0] - cam.x, y - cam.y, q.p[2] - cam.z], dist = Math.hypot(...v), pp = C.project(q.p[0], y, q.p[2]);
    let x = pp ? pp.x : 0, z = pp ? pp.y : 0, ang = null; const m = 54, low = H - 150;
    if (!pp || x < m || x > W - m || z < m || z > low) { const r = v[0] * Math.cos(cam.yaw) - v[2] * Math.sin(cam.yaw), u = pp ? cy - z : -1e-3 - Math.abs(r) * 0.25, rx = pp ? x - cx : r; ang = Math.atan2(-u, rx || 1e-3); const k = Math.min((W / 2 - m) / Math.max(1e-3, Math.abs(Math.cos(ang))), ((Math.sin(ang) > 0 ? low - cy : cy - m)) / Math.max(1e-3, Math.abs(Math.sin(ang)))); x = cx + Math.cos(ang) * k; z = cy + Math.sin(ang) * k; }
    const off = Math.hypot(x - cx, z - cy), pop = 1 + 0.5 * Math.max(0, 1 - age / 0.18), end = Math.min(1, (q.life - age) / 0.8), a = end * (off < 46 ? 0.4 : 0.95), R = 12 * pop;
    h.globalAlpha = a; h.translate(x, z);
    if (age < 0.7) { h.globalAlpha = a * (1 - age / 0.7); h.strokeStyle = q.c; h.lineWidth = 2; h.beginPath(); h.arc(0, 0, R + age * 42, 0, 7); h.stroke(); h.globalAlpha = a; }
    if (ang != null) { h.fillStyle = q.c; h.save(); h.rotate(ang); h.beginPath(); h.moveTo(R + 11, 0); h.lineTo(R + 4, -6); h.lineTo(R + 4, 6); h.closePath(); h.fill(); h.restore(); } else { h.fillStyle = q.c; h.beginPath(); h.moveTo(0, R + 7); h.lineTo(-4.5, R); h.lineTo(4.5, R); h.closePath(); h.fill(); }
    h.fillStyle = 'rgba(10,12,15,0.82)'; h.strokeStyle = q.c; h.lineWidth = 2; h.beginPath(); h.arc(0, 0, R, 0, 7); h.fill(); h.stroke();
    h.save(); h.scale(pop, pop); h.strokeStyle = q.c; h.lineWidth = 2; h.beginPath(); (SIGN[q.g] || SIGN.bang)(h); h.stroke(); h.restore();
    const say = (txt, yy, px, col, w = 700) => { h.font = `${w} ${px}px system-ui, sans-serif`; h.lineWidth = 3; h.strokeStyle = 'rgba(0,0,0,0.75)'; h.strokeText(txt, 0, yy); h.fillStyle = col; h.fillText(txt, 0, yy); };
    if (ang == null) { say(`${q.s}  ${Math.round(dist)} m`, -R - 8, 12, '#fff', 800); if (age < 3 || q.acks.length) say(q.acks.length ? '✓ ' + q.acks.map(who).join(', ') : who(q.id), -R - 23, 10, q.acks.length ? '#7dff9b' : '#cfd6dd', 600); }          // all of it above, so it never covers the thing itself
    else say(`${Math.round(dist)} m`, R + 20, 11, q.c);
    h.translate(-x, -z);
  }
  h.restore();
}
