// Fine surface patterns that repeat: leather grain and woven cloth, worked out here instead of downloaded. Each is a square picture whose edges meet: red and green hold the slope (a normal map), blue how high the spot lies.
// client/pbr.js lays them over clothing many times (uDetailScale, 30 by default), so a jacket has grain up close without a 4K picture of its own.
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (v, n) => ((v % n) + n) % n, smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
/** Value noise that repeats after `n` cells. */
function noise(u, v, n, s) { const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), a = smooth(0, 1, x - i), b = smooth(0, 1, y - j), q = (c, d) => hash(wrap(i + c, n), wrap(j + d, n), s); return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b; }

/** Pebbled hide: cells of uneven size with a crease between them, some creases deeper, pores here and there. */
export function leather(u, v) {
  const n = 44, x = (u + (noise(u, v, 9, 5) - 0.5) * 0.030) * n, y = (v + (noise(u, v, 9, 6) - 0.5) * 0.030) * n, i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9, id = 0;
  for (let c = -1; c <= 1; c++) for (let d = -1; d <= 1; d++) { const I = wrap(i + c, n), J = wrap(j + d, n), dx = i + c + 0.5 + (hash(I, J, 1) - 0.5) * 0.85 - x, dy = j + d + 0.5 + (hash(I, J, 2) - 0.5) * 0.85 - y, r = Math.hypot(dx, dy); if (r < a) { b = a; a = r; id = hash(I, J, 3); } else if (r < b) b = r; }
  const crease = smooth(0.0, 0.34, b - a), deep = smooth(0.45, 0.75, noise(u, v, 7, 9)); return crease * (0.62 + 0.20 * id) + (1 - crease) * (0.22 - 0.16 * deep) + 0.10 * noise(u, v, 90, 4) + 0.10 * noise(u, v, 6, 7);
}
/** Plain weave: each thread passes over one and under the next, is round across and has its own thickness and fibres. */
export function weave(u, v) {
  const n = 64, x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = x - i - 0.5, fy = y - j - 0.5, over = (i + j) & 1, warp = 0.82 + 0.30 * hash(i, 0, 11), weft = 0.82 + 0.30 * hash(0, j, 12);
  const round = (d, w) => Math.sqrt(Math.max(0, 1 - (d / (0.50 * w)) ** 2)), up = round(fx, warp) * (0.52 + (over ? 0.48 : -0.30) * Math.cos(fy * Math.PI)), across = round(fy, weft) * (0.52 + (over ? -0.30 : 0.48) * Math.cos(fx * Math.PI)), top = up > across;
  const fibre = top ? noise(u * 1, v, 144, 21) * 0.5 + noise(u, v + 0.5 * fx / n, 128, 22) * 0.5 : noise(v, u, 144, 23) * 0.5 + noise(v, u + 0.5 * fy / n, 128, 24) * 0.5; return Math.max(up, across) * (0.86 + 0.14 * (top ? hash(i, 0, 13) : hash(0, j, 14))) * 0.86 + fibre * 0.14;
}
/** One pattern as RGBA bytes, n x n. depth: how steep. */
export function detailTile(height, n = 512, depth = 1) {
  const h = new Float32Array(n * n), o = new Uint8Array(n * n * 4); let lo = Infinity, hi = -Infinity; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = height((x + 0.5) / n, (y + 0.5) / n); h[y * n + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const at = (x, y) => h[wrap(y, n) * n + wrap(x, n)], k = depth * n / 128;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y - 1) - at(x, y + 1)) * k, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4; o[i] = Math.round((dx / l * 0.5 + 0.5) * 255); o[i + 1] = Math.round((dy / l * 0.5 + 0.5) * 255); o[i + 2] = Math.round((h[y * n + x] - lo) / (hi - lo) * 255); o[i + 3] = 255; }
  return o;
}
/** What each kind of clothing is made of: pattern, steepness, how strongly it bends the light, and the sheen of its fibres (strength, softness). */
export const CLOTH = { leather: { of: leather, depth: 0.8, bend: 0.85, sheen: [0.10, 0.45], rough: [0.50, 0.80] }, weave: { of: weave, depth: 0.34, bend: 0.85, sheen: [0.55, 0.38], rough: [0.78, 1.0] } };
export const kindOf = (name) => /skin|face|flesh/i.test(name) ? 'skin' : /hair|beard|brow|lash/i.test(name) ? 'hair' : /leather|jacket|belt|boot|strap|satchel/i.test(name) ? 'leather' : /cloth|fabric|shirt|trouser|pants|wool|cotton|denim|collar/i.test(name) ? 'weave' : '';
