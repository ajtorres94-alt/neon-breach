// Fine surface patterns that repeat: leather grain and woven cloth, worked out here instead of downloaded. Each is a square picture whose edges meet: red and green hold the slope (a normal map), blue how high the spot lies, alpha its tone (how light: for wood and steel; for cloth the same as the height).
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
/** Wool: the loose fibres of the yarn, lying every way (the stitches themselves are drawn by the shader, perturbClothNormal in client/pbr.js). */
export function wool(u, v) { const a = noise(u, v, 8, 31) * 3; return Math.abs(noise(u + 0.03 * Math.sin(a), v, 52, 32) * 2 - 1) * 0.45 + Math.abs(noise(v, u + 0.02 * Math.cos(a), 88, 33) * 2 - 1) * 0.35 + noise(u, v, 170, 34) * 0.20; }
/** Steel as it leaves the grinding belt and a few years of use: fine lines along the barrel (u), pits, a scratch here and there. -> [height, tone] */
export function steel(u, v) {
  const line = noise(u * 1, v, 128, 41) * 0.0 + hashLine(u, v, 256, 42) * 0.6 + hashLine(u, v, 128, 43) * 0.4, pit = smooth(0.80, 0.95, noise(u, v, 70, 44)), cloud = noise(u, v, 5, 45) * 0.6 + noise(u, v, 11, 46) * 0.4; let cut = 0;
  for (let k = 0; k < 9; k++) { const a = hash(k, 1, 47), b = hash(k, 2, 47), dir = (hash(k, 3, 47) - 0.5) * 0.7, len = 0.05 + 0.20 * hash(k, 4, 47); let du = u - a; du -= Math.round(du); let dv = v - b - du * dir; dv -= Math.round(dv); if (Math.abs(du) < len) cut = Math.max(cut, (1 - Math.abs(du) / len) * smooth(0.0022, 0.0006, Math.abs(dv))); }
  return [0.5 + line * 0.10 - pit * 0.30 - cut * 0.5, 0.25 + cloud * 0.55 + line * 0.15 + cut * 0.35 - pit * 0.25];
}
/** Lines along u: each row its own height, changing slowly on the way. */
function hashLine(u, v, rows, s) { const y = v * rows, j = Math.floor(y), b = smooth(0, 1, y - j), q = (d) => { const x = u * 4 + hash(wrap(j + d, rows), 0, s) * 4, i = Math.floor(x), a = smooth(0, 1, x - i); return hash(wrap(i, 4), wrap(j + d, rows), s + 1) * (1 - a) + hash(wrap(i + 1, 4), wrap(j + d, rows), s + 1) * a; }; return q(0) * (1 - b) + q(1) * b; }
/** Laminated birch, stained red-brown: thin plies glued on one another, so that the cut surface shows bands; long fibres and dark pores in each. The grain runs along u. -> [height, tone] */
export function laminate(u, v) {
  const plies = 14, bow = (noise(u, v, 3, 51) - 0.5) * 0.9 + (noise(u, v, 9, 52) - 0.5) * 0.25, y = v * plies + bow, j = Math.floor(y), f = y - j, ply = hash(wrap(j, plies), 0, 53), glue = smooth(0.10, 0.0, Math.min(f, 1 - f));
  const fibre = hashLine(u, v + bow * 0.01, 256, 54) * 0.55 + hashLine(u, v, 110, 55) * 0.45, pore = smooth(0.70, 0.86, hashLine(u * 2, v, 200, 56)); return [0.5 + (fibre - 0.5) * 0.55 - pore * 0.42 - glue * 0.16, Math.min(1, Math.max(0, 0.18 + ply * 0.42 + (fibre - 0.5) * 0.62 + 0.14 - pore * 0.40 - glue * 0.30))];
}
/** Moulded plastic: a fine spark-eroded texture. */
export function polymer(u, v) { return noise(u, v, 90, 61) * 0.5 + noise(u, v, 170, 62) * 0.5; }
/** One pattern as RGBA bytes, n x n. depth: how steep. */
export function detailTile(height, n = 512, depth = 1) {
  const h = new Float32Array(n * n), tone = new Float32Array(n * n), o = new Uint8Array(n * n * 4); let lo = Infinity, hi = -Infinity; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const q = height((x + 0.5) / n, (y + 0.5) / n), v = q.length ? q[0] : q; h[y * n + x] = v; tone[y * n + x] = q.length ? q[1] : NaN; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const at = (x, y) => h[wrap(y, n) * n + wrap(x, n)], k = depth * n / 128;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y - 1) - at(x, y + 1)) * k, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4; o[i] = Math.round((dx / l * 0.5 + 0.5) * 255); o[i + 1] = Math.round((dy / l * 0.5 + 0.5) * 255); o[i + 2] = Math.round((h[y * n + x] - lo) / (hi - lo) * 255); o[i + 3] = Number.isNaN(tone[y * n + x]) ? o[i + 2] : Math.round(Math.min(1, Math.max(0, tone[y * n + x])) * 255); }
  return o;
}
/** What each kind of clothing is made of: pattern, steepness, how strongly it bends the light, and the sheen of its fibres (strength, softness). */
export const CLOTH = { leather: { of: leather, depth: 0.8, bend: 0.85, sheen: [0.10, 0.45], rough: [0.50, 0.80] }, weave: { of: weave, depth: 0.34, bend: 0.85, sheen: [1.0, 0.38], rough: [0.88, 0.96], knit: 240, folds: 0.012 }, wool: { of: wool, depth: 0.45, bend: 0.55, sheen: [1.15, 0.38], rough: [0.88, 0.96], knit: 180, folds: 0.012 } };
/** What guns are made of. scale: how often the pattern repeats in a metre; tone: how dark and how light it gets; vary: how much the roughness follows it; wear: how bare the steel is at a worn edge. */
export const GUNMAT = { steel: { of: steel, depth: 0.10, bend: 0.55, scale: 9, tone: [0.70, 1.30], vary: 0.26, wear: 1 }, wood: { of: laminate, depth: 0.42, bend: 0.90, scale: 9, tone: [0.30, 1.45], vary: 0.10, wear: 0 }, polymer: { of: polymer, depth: 0.28, bend: 0.60, scale: 16, tone: [0.92, 1.08], vary: 0.10, wear: 0 } };
/** The same numbers as in the shader: uMaterialType. */
export const TYPE = { '': 0, wool: 1, weave: 1, leather: 2, skin: 3, hair: 4, steel: 5, wood: 5, polymer: 5 };
const NAMES = [['skin', /skin|face|flesh/i], ['hair', /hair|beard|brow|lash/i], ['leather', /leather|belt|boot|strap|satchel|holster/i], ['wool', /jacket|cardigan|coat|wool|sweater|jumper|knit/i], ['weave', /cloth|fabric|shirt|collar|trouser|pants|cotton|denim|sleeve/i],
  ['wood', /wood|stock|hand_?guard|furniture|laminate|birch|walnut/i], ['polymer', /polymer|plastic|bakelite|rubber|mag(azine)?(?![a-z])/i], ['steel', /steel|gunmetal|metal|receiver|barrel|bolt|blued|sight|gas_?block/i]];
/** What a material is, going by its name, when the file does not say: so a shirt or a stock from somebody else's .glb gets the right shader by itself. */
export const kindOf = (name) => (NAMES.find(([, re]) => re.test(name)) || [''])[0];
