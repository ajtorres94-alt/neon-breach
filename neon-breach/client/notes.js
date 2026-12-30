// What people wrote before you came (shared/story.js): one picture with every note, flyer and painted word of a map, and the quads that put them on the walls.
import { STORY } from '/shared/story.js';
import * as G from './geom.js';
const N = 2048, HAND = '"Segoe Print", "Bradley Hand", "Marker Felt", "Chalkboard SE", "Comic Sans MS", cursive', CELL = { note: [400, 312, 5, 0], flyer: [250, 350, 8, 1250], paint: [680, 148, 3, 1602] }, SIZE = { note: [0.52, 0.405], flyer: [0.37, 0.518], paint: [2.5, 0.544] };
const at = (kind, i) => { const [w, h, n, y0] = CELL[kind]; return [(i % n) * w, y0 + Math.floor(i / n) * h, w, h]; };
const rnd = (s) => () => { s = s * 1103515245 + 12345 >>> 0; return (s >>> 8) / 16777216; };
/** Break text into lines that fit, at the largest size (from `max` down) that still fits the box. */
function fit(g, text, w, h, max, font, lead) {
  for (let px = max; px > 9; px--) { g.font = font(px); const L = []; let cur = ''; for (const q of text.split(' ')) { const t = cur ? cur + ' ' + q : q; if (g.measureText(t).width > w && cur) { L.push(cur); cur = q; } else cur = t; } L.push(cur); if (L.length * px * lead <= h && L.every(q => g.measureText(q).width <= w)) return { L, px }; } return { L: [text], px: 9 };
}
export function noteAtlas(id) {
  const S = STORY[id]; if (!S || typeof document === 'undefined') return null; const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'); g.textBaseline = 'top';
  S.notes.forEach(([text], i) => { const [x, y, w, h] = at('note', i), r = rnd(i * 97 + 5), paper = ['#d9d2bd', '#cfc9b8', '#d8cf9c', '#c9d0cf'][i % 4]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x + w / 2, y + h / 2); g.rotate((r() - 0.5) * 0.07); g.fillStyle = 'rgba(0,0,0,1)'; g.fillStyle = paper; const W = w - 26, H = h - 26;
    g.beginPath(); g.moveTo(-W / 2, -H / 2); for (let k = 1; k <= 14; k++) g.lineTo(-W / 2 + W * k / 14, -H / 2 + r() * 3); g.lineTo(W / 2, H / 2 - r() * 14); for (let k = 13; k >= 0; k--) g.lineTo(-W / 2 + W * k / 14, H / 2 - r() * (i % 3 ? 3 : 12)); g.closePath(); g.fill();
    if (i % 2) { g.strokeStyle = 'rgba(60,90,130,0.28)'; g.lineWidth = 1; for (let k = 1; k < 10; k++) { g.beginPath(); g.moveTo(-W / 2, -H / 2 + k * H / 10); g.lineTo(W / 2, -H / 2 + k * H / 10); g.stroke(); } }
    for (let k = 0; k < 5; k++) { g.fillStyle = `rgba(${k > 3 ? '90,14,8' : '80,60,30'},${0.05 + r() * 0.12})`; g.beginPath(); g.ellipse((r() - 0.5) * W, (r() - 0.5) * H, 10 + r() * 46, 8 + r() * 30, r() * 3, 0, 7); g.fill(); }
    g.fillStyle = ['#1c2433', '#201a16', '#2a2320', '#5a1712'][(i * 5) % 4]; const { L, px } = fit(g, text, W - 34, H - 34, 34, (p) => `${p}px ${HAND}`, 1.16); L.forEach((q, k) => g.fillText(q, -W / 2 + 18 + (r() - 0.5) * 4, -H / 2 + 18 + (H - 36 - L.length * px * 1.16) / 2 + k * px * 1.16 + (r() - 0.5) * 2));
    g.fillStyle = 'rgba(214,208,180,0.75)'; for (const s of i % 3 ? [0] : [-0.36, 0.36]) { g.save(); g.translate(s * W, -H / 2 + 3); g.rotate((r() - 0.5) * 0.5); g.fillRect(-34, -9, 68, 19); g.restore(); } g.restore(); });
  S.flyers.forEach(([t, b], i) => { const [x, y, w, h] = at('flyer', i), r = rnd(i * 131 + 9), c = [['#cbc5b2', '#8f1f16'], ['#d2c25e', '#1b1a16'], ['#bfc8c9', '#17324d'], ['#c8b7a0', '#2c211a']][i % 4], face = /MISSING|LOST|HAVE YOU/.test(t); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x + 9, y + 9); const W = w - 18, H = h - 18; g.fillStyle = c[0]; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, H - r() * 60); g.lineTo(W - 20 - r() * 50, H); g.lineTo(0, H); g.fill();
    g.fillStyle = c[1]; g.fillRect(0, 0, W, 62); g.fillStyle = c[0]; g.textAlign = 'center'; const a = fit(g, t, W - 18, 50, 34, (p) => `900 ${p}px Impact, "Arial Narrow", sans-serif`, 1.02); a.L.forEach((q, k) => g.fillText(q, W / 2, 7 + (50 - a.L.length * a.px * 1.02) / 2 + k * a.px * 1.02)); let top = 74;
    if (face) { g.fillStyle = 'rgba(40,36,32,0.85)'; g.fillRect(W / 2 - 58, 72, 116, 112); g.fillStyle = 'rgba(176,164,148,0.9)'; g.beginPath(); g.ellipse(W / 2, 118, 25, 31, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(W / 2, 186, 48, 34, 0, Math.PI, 0); g.fill(); g.fillStyle = 'rgba(40,30,24,0.9)'; g.beginPath(); g.ellipse(W / 2, 100, 28, 18, 0, Math.PI, 0); g.fill(); top = 194; }
    g.fillStyle = c[1]; const q = fit(g, b, W - 28, H - top - 22, 27, (p) => `700 ${p}px "Arial", sans-serif`, 1.18); q.L.forEach((m, k) => g.fillText(m, W / 2, top + (H - top - 18 - q.L.length * q.px * 1.18) / 2 + k * q.px * 1.18)); for (let k = 0; k < 4; k++) { g.fillStyle = `rgba(50,40,26,${0.06 + r() * 0.13})`; g.fillRect(r() * W, 0, 4 + r() * 26, H); } g.restore(); });
  S.paint.forEach((t, i) => { const [x, y, w, h] = at('paint', i), r = rnd(i * 53 + 3), col = i >= (S.loose ?? 99) ? '#efe9d6' : ['#6d120c', '#c9c4b4', '#141414', '#7a130d'][i % 4]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x + 20, y + 20); g.textAlign = 'left'; g.fillStyle = g.strokeStyle = col; g.lineJoin = 'round'; let px = 96; const F = (p) => `900 ${p}px "Marker Felt", "Chalkduster", Impact, "Arial Black", sans-serif`; do g.font = F(px--); while (g.measureText(t).width > w - 60); let cx = (w - 40 - g.measureText(t).width) / 2;
    for (const ch of t) { g.save(); g.translate(cx, (h - 50 - px) / 2 + (r() - 0.5) * 9); g.rotate((r() - 0.5) * 0.09); g.lineWidth = 3; g.strokeText(ch, 0, 0); g.fillText(ch, 0, 0); g.restore(); const cw = g.measureText(ch).width; if (ch !== ' ' && r() < 0.42) { const l = 14 + r() * 44, dx = cx + cw * (0.25 + r() * 0.5); g.fillRect(dx, (h - 50) / 2, 3 + r() * 3, l + 12); } cx += cw; } g.restore(); });
  return cv;
}
/** The quads, in geom.js vertex format, uv into the picture. */
export function noteMesh(map) {
  const out = []; for (const q of map.notes || []) {
    const [px, py, pw, ph] = at(q.kind, q.i), [w, h] = SIZE[q.kind], y = q.y + (q.kind === 'paint' ? 0.32 : 0.05), a = q.kind === 'flyer' ? ((q.i * 37) % 11 - 5) * 0.016 : 0, c = Math.cos(a), s = Math.sin(a), P = (u, v) => [q.x + q.nx * 0.034 + q.rx * (u * c - v * s), y + u * s + v * c, q.z + q.nz * 0.034 + q.rz * (u * c - v * s)];
    const V = [[-w / 2, -h / 2, px, py + ph], [w / 2, -h / 2, px + pw, py + ph], [w / 2, h / 2, px + pw, py], [-w / 2, h / 2, px, py]]; for (const k of [0, 1, 2, 0, 2, 3]) out.push(...P(V[k][0], V[k][1]), q.nx, 0, q.nz, 1, 1, 1, V[k][2] / N, V[k][3] / N);
  }
  return new Float32Array(out);
}
/** The note in front of a reader at (x, y, z) looking along yaw, or null. */
export function noteAt(map, x, y, z, yaw) { let best = null, bd = 2.3; const fx = -Math.sin(yaw), fz = -Math.cos(yaw); for (const q of map.notes || []) { const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz); if (d < bd && Math.abs(q.y - y) < 1.2 && (dx * fx + dz * fz) / (d || 1) > 0.82 && q.nx * fx + q.nz * fz < -0.3) { bd = d; best = q; } } return best; }
