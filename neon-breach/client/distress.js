// A survivor in something's grip: how they scream, and how the rest of the team is told. Sounds: scream_, cry_ and choke_ in a man's and a woman's voice (art/sounds.py screams).
/** Each of the operators has a voice of their own: whose, and how high. */
export const VOICE = { Lawyer: ['f', 0.95], Teacher: ['f', 1.05], Bouncer: ['m', 0.88], Fireman: ['m', 0.98], Lumberjack: ['m', 0.93], Drifter: ['m', 1.07] };
/** What each of them does to you, and how your friends get it off. */
export const GRIP = {
  lurker: ['PINNED', 'Shove or shoot the Lurker'], rammer: ['PINNED', 'Shoot the Rammer, shoving won\'t work'], tether: ['CAUGHT BY A TONGUE', 'Shove them free or shoot the Tether'],
  crawler: ['HELD', 'Shove or shoot the Crawler'], spider: ['STUCK IN A WEB', 'Shove them free or shoot the Spider'],
};
const LAST = { scream: 1.55, cry: 1.0, choke: 1.05 };
/** What comes out of them next, and how long until the one after. n: how many they have got out so far. Pure, so that test/pinned.js can listen. */
export function nextCry(kind, choked, n, rnd = Math.random) {
  const k = !n ? 'scream' : choked ? (rnd() < 0.8 ? 'choke' : 'cry') : kind === 'crawler' || kind === 'spider' ? (rnd() < 0.85 ? 'cry' : 'scream') : rnd() < 0.68 ? 'cry' : 'scream';
  return { k, wait: LAST[k] + (choked ? 0.25 : 0.3) + rnd() * Math.min(1.5, 0.5 + n * 0.12) };
}
/** held: [{ id, op (name), x, y, z, kind, choked, me }] everybody who is held right now; cries: Map kept by the caller; play(name, opts), spatial(x, y, z, loud). */
export function screamTick(held, cries, t, play, spatial) {
  for (const h of held) {
    let c = cries.get(h.id); if (!c || t - c.at > 0.6) cries.set(h.id, c = { n: 0, next: t + 0.06, at: t }); c.at = t; if (t < c.next) continue;
    const [sex, rate] = VOICE[h.op] || ['m', 1], q = nextCry(h.kind, h.choked, c.n); c.n++; c.next = t + q.wait / rate;
    play(`${q.k}_${sex}`, h.me ? { vol: q.k === 'choke' ? 0.75 : 0.85, rate } : { ...spatial(h.x, h.y + (h.choked ? 1.5 : 0.8), h.z, q.k === 'scream' ? 2.1 : 1.6), rate });
  }
  if (cries.size > 12) for (const [id, c] of cries) if (t - c.at > 5) cries.delete(id);
}
const cards = new Map();
/**
 * The cards at the top of the screen, one for each teammate who is held: who, by what, how far, an arrow towards them, and what to do about it.
 * list: [{ id, name, kind, dist, turn (radians to the right of where you look), hp }]; plain: on the hardest difficulty there is no name, no arrow and no distance. Returns how many are new.
 */
export function pinAlerts(box, list, plain) {
  let fresh = 0; const now = new Set(list.map(q => q.id)); for (const [id, c] of cards) if (!now.has(id) || !c.el.isConnected) { c.el.remove(); cards.delete(id); }
  const put = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  for (const q of list) {
    const [what, how] = GRIP[q.kind] || GRIP.lurker; let c = cards.get(q.id);
    if (!c) { const el = document.createElement('div'); el.className = 'pinned-card'; el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2 20 21 12 16.5 4 21Z"/></svg><div><b></b><small></small><i><u></u></i></div>'; box.append(el); cards.set(q.id, c = { el, arrow: el.firstChild, b: el.querySelector('b'), s: el.querySelector('small'), u: el.querySelector('u') }); fresh++; }
    put(c.b, `${plain ? 'A TEAMMATE' : q.name.toUpperCase()} IS ${what}`); put(c.s, plain ? how : `${Math.round(q.dist)} m · ${how}`); c.arrow.style.display = plain ? 'none' : ''; c.arrow.style.transform = `rotate(${Math.round(q.turn * 57.3)}deg)`; c.u.parentNode.style.display = plain ? 'none' : ''; c.u.style.width = `${Math.max(0, Math.min(100, q.hp))}%`;
  }
  return fresh;
}
