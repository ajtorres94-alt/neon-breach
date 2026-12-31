// What drifts through the air: embers off every fire, ash falling over a burning city, dust that only shows where a light catches it.
// Nothing is stored between frames: each speck's place follows from the clock and its number, so it costs a few hundred multiplications and no memory.
const fr = (v) => v - Math.floor(v), hash = (n) => fr(Math.sin(n * 127.1 + 3.7) * 43758.5453);
const S = 1 / 0.75;

/** Light arriving at a point from the lamps the renderer is using this frame (its own arrays: place + reach, colour, direction + cone). */
function lightAt(L, x, y, z, out) {
  out[0] = out[1] = out[2] = 0;
  for (let i = 0; i < 8; i++) {
    const c = i * 3, q = i * 4; if (L.LC[c] + L.LC[c + 1] + L.LC[c + 2] <= 0) continue;
    const dx = x - L.LP[q], dy = y - L.LP[q + 1], dz = z - L.LP[q + 2], r = L.LP[q + 3], d = Math.hypot(dx, dy, dz); if (d > r) continue;
    let k = (1 - d / r) / (1 + 0.12 * d * d);
    if (L.LD[q + 3] > -1) { const w = L.LD[q + 3], a = ((dx * L.LD[q] + dy * L.LD[q + 1] + dz * L.LD[q + 2]) / (d || 1) - w) / (1 - w); if (a <= 0) continue; k = Math.min(1, a * 1.6) * (1 - d / r) / (1 + 0.03 * d * d); }
    out[0] += L.LC[c] * k; out[1] += L.LC[c + 1] * k; out[2] += L.LC[c + 2] * k;
  }
  return out;
}

/** Call inside the blended pass. o: { t, cam, lights: fixtures near the camera, burning: a city on fire around you, roofed } */
export function drawAir(R, o) {
  const { t, cam, lights, burning, roofed } = o, B = R.viewBasis(), lit = [0, 0, 0];
  const speck = (kind, x, y, z, w, h, c, s, an = 0) => { const co = Math.cos(an), si = Math.sin(an); R.card(kind, [x, y, z], B.r.map((v, i) => (v * co + B.u[i] * si) * w), B.u.map((v, i) => (v * co - B.r[i] * si) * h), c, s); };
  // embers: torn off the flames, carried up in a wandering line, dying from yellow to dull red
  if (lights) for (const l of lights) {
    if (l.kind !== 'fire') continue; const d = Math.hypot(l.x - cam.x, l.y - cam.y, l.z - cam.z); if (d > 32) continue;
    const n = d < 14 ? 16 : 8;
    for (let i = 0; i < n; i++) {
      const s = hash(i + l.ph * 7), T = 2.2 + s * 2.6, q = t / T + hash(i * 3.1 + l.ph), a = fr(q), k = hash(Math.floor(q) + i * 17.3 + l.ph), y = l.y - 0.2 + a * (2.2 + k * 2.6), sw = 0.10 + a * 0.55;
      const x = l.x + (k - 0.5) * 0.4 + Math.sin(t * (1.6 + s) + k * 40) * sw * 0.6 + a * a * 0.9, z = l.z + (hash(k * 91) - 0.5) * 0.4 + Math.cos(t * (1.3 + k) + s * 50) * sw * 0.6;
      const f = Math.min(1, a * 9) * (1 - a) * (0.65 + 0.35 * Math.sin(t * 23 + i * 9)), r = 0.016 + 0.014 * k;
      speck(4, x, y, z, r, r * 1.5, [3.2, 1.5 * (1 - a) + 0.35, 0.22 * (1 - a), Math.min(1, f * 1.5)], s);
    }
  }
  // ash: big slow flakes that turn as they come down, wrapped round the camera
  if (burning && !roofed) for (let i = 0; i < 110; i++) {
    const a = hash(i), b = hash(i + 311), c = hash(i + 727), W = 15, H = 8, sp = 0.45 + c * 0.5;
    const x = cam.x + (fr(a + (t * 0.35 - cam.x + Math.sin(t * 0.7 + c * 30) * 0.5) / W) - 0.5) * W, z = cam.z + (fr(b + (t * 0.12 - cam.z + Math.cos(t * 0.6 + a * 30) * 0.5) / W) - 0.5) * W, y = cam.y + (fr(c + (-t * sp - cam.y) / H) - 0.5) * H;
    lightAt(R.lit, x, y, z, lit); const e = Math.max(0, 1 - Math.hypot(x - cam.x, z - cam.z) / (W * 0.5)), r = 0.008 + 0.013 * b, turn = 0.35 + 0.65 * Math.abs(Math.sin(t * (1.1 + a * 2) + b * 20));
    const g = (v, m) => Math.min(0.75, m + v * 0.35); speck(0, x, y, z, r * 1.6, r * 1.6 * turn, [g(lit[0], 0.050), g(lit[1], 0.036), g(lit[2], 0.030), 0.9 * Math.min(1, e * 3)], a, a * 6 + t * (b - 0.5) * 2);
  }
  // dust: invisible until a torch or a lamp picks it out
  for (let i = 0; i < 90; i++) {
    const a = hash(i + 51), b = hash(i + 907), c = hash(i + 1409), W = 7, H = 4;
    const x = cam.x + (fr(a + (t * 0.05 - cam.x + Math.sin(t * 0.31 + c * 30) * 0.3) / W) - 0.5) * W, z = cam.z + (fr(b + (-t * 0.04 - cam.z + Math.cos(t * 0.27 + a * 30) * 0.3) / W) - 0.5) * W, y = cam.y + (fr(c + (t * 0.03 - cam.y + Math.sin(t * 0.4 + b * 30) * 0.12) / H) - 0.5) * H;
    lightAt(R.lit, x, y, z, lit); const m = Math.max(lit[0], lit[1], lit[2]); if (m < 0.08) continue;
    const r = 0.0035 + 0.0045 * b, k = 0.5 + 0.5 * Math.sin(t * (0.8 + a) + b * 20), v = Math.min(1, m) / m; speck(4, x, y, z, r * S, r * S, [lit[0] * v, lit[1] * v, lit[2] * v, 0.55 * k], c);
  }
}
