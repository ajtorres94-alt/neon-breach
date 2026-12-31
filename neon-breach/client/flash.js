// The flash at a gun's muzzle: a long tongue of burning gas straight ahead and a ragged star of short ones around it, different on every shot.
// P turns a point in weapon space (x right, y up, -z out of the barrel) into the space being drawn; k scales the whole thing.
export function flashStar(R, P, y, z, k = 1) {
  const jet = (dx, dy, dz, r, col, a) => { const p = P(0, y, z), q = P(dx * k, y + dy * k, z - dz * k); R.tube(p[0], p[1], p[2], q[0], q[1], q[2], r * k, 0, col, 0, 1, a); };
  const rnd = (a, b) => a + Math.random() * (b - a), turn = Math.random() * 6.283, n = 5;
  for (let i = 0; i < n; i++) {
    const a = turn + i / n * 6.283 + rnd(-0.35, 0.35), out = rnd(0.045, 0.105);
    jet(Math.cos(a) * out, Math.sin(a) * out, rnd(0.03, 0.09), rnd(0.008, 0.014), [1, 0.5, 0.14], 0.6);
  }
  jet(rnd(-0.012, 0.012), rnd(-0.012, 0.012), rnd(0.16, 0.27), 0.022, [1, 0.6, 0.2], 0.6);
  jet(0, 0, rnd(0.08, 0.14), 0.012, [1, 0.93, 0.72], 0.95);
}
