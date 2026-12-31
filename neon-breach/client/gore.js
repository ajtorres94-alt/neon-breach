// Things that burst: a Bloater going up (a wet cloud, gobs of bile that fly, fall and stick, lumps of it tumbling about), its vomit, and explosions.
// Purely cosmetic: the server decides who is hit.
const rnd = (a, b) => a + Math.random() * (b - a), pick = (a) => a[Math.random() * a.length | 0];
const BILE = [[0.27, 0.29, 0.06], [0.33, 0.32, 0.09], [0.20, 0.23, 0.05], [0.30, 0.24, 0.07]], MEAT = [[0.17, 0.018, 0.016], [0.11, 0.010, 0.010], [0.24, 0.055, 0.045]], CLOTH = [[0.30, 0.28, 0.21], [0.24, 0.23, 0.17], [0.27, 0.22, 0.15]];

export function createGore(getBoxes) {
  const gobs = [], splats = [], clouds = [], lumps = [], fires = []; let last = 0;
  const trim = (a, n) => { if (a.length > n) a.splice(0, a.length - n); };
  const dir = (up = 0) => { const a = rnd(0, 6.283), y = rnd(-0.35 + up, 1), h = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(a) * h, y, Math.sin(a) * h]; };
  const cloud = (p, v, col, r0, r1, life, a, t) => { clouds.push({ p: [...p], v, col, r0, r1, life, a, t, s: Math.random(), w: rnd(-1, 1) }); trim(clouds, 90); };
  const gob = (p, v, col, r, t) => { gobs.push({ p: [...p], v, col, r, t, s: Math.random() }); trim(gobs, 260); };
  /** Sticks to whatever it lands on. */
  function splat(p, n, r, col, t) {
    const u0 = Math.abs(n[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0], r1 = [n[1] * u0[2] - n[2] * u0[1], n[2] * u0[0] - n[0] * u0[2], n[0] * u0[1] - n[1] * u0[0]], l = Math.hypot(...r1) || 1, R = r1.map(v => v / l), U = [n[1] * R[2] - n[2] * R[1], n[2] * R[0] - n[0] * R[2], n[0] * R[1] - n[1] * R[0]];
    const a = rnd(0, 6.283), c = Math.cos(a) * r, s = Math.sin(a) * r, k = 0.012 + splats.length % 20 * 0.0006; splats.push({ p: p.map((v, i) => v + n[i] * k), r: R.map((v, i) => v * c + U[i] * s), u: R.map((v, i) => -v * s + U[i] * c), col, t, s: Math.random() }); trim(splats, 130);
  }
  /** What is a point inside of, and which face did it come through? */
  function touch(q, prev) {
    if (q[1] < 0.02) return [0, 1, 0];
    for (const b of getBoxes()) if (q[0] > b.x0 && q[0] < b.x1 && q[2] > b.z0 && q[2] < b.z1 && q[1] > b.y0 && q[1] < b.y1) { if (prev[1] >= b.y1 - 0.02) return [0, 1, 0]; if (prev[1] <= b.y0) return [0, -1, 0]; if (prev[0] <= b.x0) return [-1, 0, 0]; if (prev[0] >= b.x1) return [1, 0, 0]; if (prev[2] <= b.z0) return [0, 0, -1]; if (prev[2] >= b.z1) return [0, 0, 1]; return [0, 1, 0]; }
    return null;
  }
  return {
    clear() { gobs.length = splats.length = clouds.length = lumps.length = fires.length = 0; },
    counts: () => [gobs.length, splats.length, clouds.length, lumps.length, fires.length],
    /** A Bloater bursts. y = the middle of its belly. */
    burst(x, y, z, t) {
      const p = [x, y, z];
      for (let i = 0; i < 9; i++) { const d = dir(0.1); cloud([x + d[0] * 0.25, y + d[1] * 0.25, z + d[2] * 0.25], d.map(v => v * rnd(5, 11)), pick(BILE), 0.25, rnd(0.9, 1.5), rnd(0.45, 0.8), 0.85, t); }              // the first wet blast, thrown out fast
      for (let i = 0; i < 5; i++) { const d = dir(0.2); cloud(p, d.map(v => v * rnd(2, 5)), pick(MEAT), 0.18, rnd(0.5, 0.95), rnd(0.35, 0.6), 0.8, t); }
      for (let i = 0; i < 6; i++) { const d = dir(); cloud([x + d[0] * 0.5, y + d[1] * 0.3, z + d[2] * 0.5], [d[0] * 1.2, 0.25, d[2] * 1.2], [0.36, 0.38, 0.12], 0.5, rnd(1.3, 2.0), rnd(1.6, 2.6), 0.34, t); }              // what hangs in the air afterwards
      for (let i = 0; i < 95; i++) { const d = dir(0.15), s = rnd(3, 11) * (Math.random() < 0.3 ? 1.35 : 1); gob([x + d[0] * 0.35, y + d[1] * 0.35, z + d[2] * 0.35], [d[0] * s, d[1] * s * 0.8 + 1.4, d[2] * s], Math.random() < 0.72 ? pick(BILE) : pick(MEAT), rnd(0.03, 0.10), t); }
      for (let i = 0; i < 17; i++) { const d = dir(0.25), s = rnd(2.5, 7.5); lumps.push({ p: [x + d[0] * 0.3, y + d[1] * 0.3, z + d[2] * 0.3], v: [d[0] * s, d[1] * s + 2, d[2] * s], r: [rnd(0.04, 0.13), rnd(0.03, 0.08), rnd(0.05, 0.12)], col: i % 3 ? pick(MEAT) : pick(CLOTH), a: rnd(0, 6), w: rnd(-12, 12), t, life: rnd(7, 11), drip: 0 }); }
      trim(lumps, 60); splat([x, 0.0, z], [0, 1, 0], 1.7, [0.20, 0.20, 0.05], t); splat([x + rnd(-0.4, 0.4), 0.0, z + rnd(-0.4, 0.4)], [0, 1, 0], 1.0, MEAT[1], t);
    },
    /** One moment of a stream of vomit from a mouth. */
    stream(x, y, z, yaw, t, n = 5) { const f = [-Math.sin(yaw), 0, -Math.cos(yaw)]; for (let i = 0; i < n; i++) { const s = rnd(6.5, 9.5), a = rnd(-0.16, 0.16), c = Math.cos(a), q = Math.sin(a); gob([x + f[0] * 0.25, y, z + f[2] * 0.25], [(f[0] * c - f[2] * q) * s, rnd(0.2, 1.5), (f[2] * c + f[0] * q) * s], pick(BILE), rnd(0.035, 0.085), t); } cloud([x + f[0] * 0.4, y, z + f[2] * 0.4], [f[0] * 6, 0.1, f[2] * 6], pick(BILE), 0.08, 0.42, 0.45, 0.5, t); },
    /** One gob thrown clear of a Bloater: what trails off it in the air, and what it leaves where it lands. */
    drip(x, y, z, t) { gob([x, y, z], [rnd(-0.5, 0.5), rnd(-0.4, 0.6), rnd(-0.5, 0.5)], pick(BILE), rnd(0.018, 0.04), t); },
    puddle(x, y, z, t) { splat([x, y, z], [0, 1, 0], rnd(0.55, 0.85), [0.21, 0.22, 0.05], t); for (let i = 0; i < 9; i++) { const d = dir(0.4), s = rnd(1.2, 3.4); gob([x, y + 0.1, z], [d[0] * s, 1 + d[1] * s, d[2] * s], pick(BILE), rnd(0.02, 0.05), t); } cloud([x, y + 0.15, z], [0, 0.6, 0], pick(BILE), 0.15, 0.6, 0.5, 0.5, t); },
    /** Acid: a wisp of fumes, and a drop thrown up by a bursting blister. */
    fume(x, y, z, t) { cloud([x, y, z], [rnd(-0.1, 0.1), rnd(0.5, 0.95), rnd(-0.1, 0.1)], pick([[0.17, 0.20, 0.10], [0.20, 0.22, 0.13], [0.14, 0.18, 0.06]]), rnd(0.10, 0.2), rnd(0.55, 1.0), rnd(1.3, 2.3), 0.20, t); },
    spit(x, y, z, t) { for (let i = 0; i < 3; i++) gob([x, y, z], [rnd(-1, 1), rnd(1.4, 2.8), rnd(-1, 1)], [0.26, 0.38, 0.05], rnd(0.012, 0.028), t); },
    /** Marker smoke, a puff at a time. */
    smoke(x, y, z, t, col) { cloud([x, y, z], [rnd(-0.2, 0.2), rnd(0.9, 1.6), rnd(-0.2, 0.2)], col, 0.12, rnd(0.7, 1.3), rnd(2.0, 3.4), 0.62, t); },
    /** Extinguisher powder: thick, white, and it hangs about. */
    mist(x, y, z, t, v) { const g = rnd(0.50, 0.66); cloud([x, y, z], v || [rnd(-0.4, 0.4), rnd(0.05, 0.3), rnd(-0.4, 0.4)], [g, g * 1.01, g * 1.03], 0.6, rnd(1.5, 2.5), rnd(1.8, 3.2), 0.72, t); },
    /** Fire, smoke and dirt. sc = size. */
    explosion(x, y, z, sc, t) {
      for (let i = 0; i < 9; i++) { const d = dir(0.25); fires.push({ p: [x + d[0] * 0.3 * sc, y + d[1] * 0.2, z + d[2] * 0.3 * sc], v: d.map(v => v * rnd(3, 8) * sc), r: rnd(0.8, 1.7) * sc, t: t + rnd(0, 0.05), life: rnd(0.28, 0.6), s: Math.random() }); }
      for (let i = 0; i < 15; i++) { const d = dir(0.3), g = rnd(0.05, 0.13); cloud([x + d[0] * 0.5 * sc, y + 0.2, z + d[2] * 0.5 * sc], [d[0] * rnd(2, 6) * sc, rnd(1, 4.5), d[2] * rnd(2, 6) * sc], [g, g * 0.95, g * 0.9], 0.5 * sc, rnd(1.6, 3) * sc, rnd(1.4, 3), 0.75, t + rnd(0.02, 0.14)); }
      for (let i = 0; i < 26; i++) { const d = dir(0.3), s = rnd(4, 13); lumps.push({ p: [x, y + 0.1, z], v: [d[0] * s, d[1] * s + 2, d[2] * s], r: [rnd(0.015, 0.06), rnd(0.012, 0.04), rnd(0.02, 0.06)], col: [0.16, 0.145, 0.13], a: rnd(0, 6), w: rnd(-20, 20), t, life: rnd(1.6, 3), drip: 9 }); } trim(lumps, 60); trim(fires, 40);
      splat([x, 0.0, z], [0, 1, 0], 1.5 * sc, [0.02, 0.018, 0.016], t);
    },
    draw(R, t, light = 0.6) {
      const dt = Math.min(0.05, Math.max(0, t - last)); last = t; const lit = 0.5 + 0.6 * light, B = R.viewBasis(), k = (c, m = 1) => [c[0] * lit * m, c[1] * lit * m, c[2] * lit * m];
      for (let i = splats.length - 1; i >= 0; i--) { const s = splats[i], a = (t - s.t) / 26; if (a >= 1) { splats.splice(i, 1); continue; } const g = Math.min(1, (t - s.t) * 9 + 0.25); R.card(6, s.p, s.r.map(v => v * g), s.u.map(v => v * g), [...k(s.col), a > 0.8 ? (1 - a) * 5 : 1], s.s); }
      for (let i = gobs.length - 1; i >= 0; i--) {
        const g = gobs[i]; if (t - g.t > 2.6) { gobs.splice(i, 1); continue; } const prev = [...g.p]; g.v[1] -= 13 * dt; for (let q = 0; q < 3; q++) g.p[q] += g.v[q] * dt;
        const n = touch(g.p, prev); if (n) { if (n[1] >= 0) splat(n[1] ? [prev[0], Math.max(0, g.p[1] < 0.02 ? 0 : prev[1]), prev[2]] : prev, n, g.r * rnd(2.6, 5), g.col, t); gobs.splice(i, 1); continue; }
        const s = Math.hypot(...g.v) || 1, l = g.r * Math.min(3.4, 1 + s * 0.22), u = g.v.map(v => v / s * l), c = [B.f[1] * u[2] - B.f[2] * u[1], B.f[2] * u[0] - B.f[0] * u[2], B.f[0] * u[1] - B.f[1] * u[0]], cl = Math.hypot(...c) || 1; R.card(7, g.p, c.map(v => v / cl * g.r), u, [...k(g.col, 1.15), 1], g.s);
      }
      for (let i = clouds.length - 1; i >= 0; i--) {
        const c = clouds[i], a = (t - c.t) / c.life; if (a >= 1) { clouds.splice(i, 1); continue; } if (a < 0) continue; const drag = Math.exp(-5.5 * dt); for (let q = 0; q < 3; q++) { c.p[q] += c.v[q] * dt; c.v[q] *= drag; } if (c.life < 1) c.p[1] -= a * 1.1 * dt;
        const r = c.r0 + (c.r1 - c.r0) * (1 - (1 - a) * (1 - a)), an = c.s * 6.28 + c.w * a, co = Math.cos(an) * r, si = Math.sin(an) * r; R.card(8, c.p, B.r.map((v, q) => v * co + B.u[q] * si), B.u.map((v, q) => v * co - B.r[q] * si), [...k(c.col, 1.2), c.a * (1 - a) * Math.min(1, a * 14 + 0.5)], c.s);
      }
      for (let i = fires.length - 1; i >= 0; i--) { const f = fires[i], a = (t - f.t) / f.life; if (a >= 1) { fires.splice(i, 1); continue; } if (a < 0) continue; const d = Math.exp(-6 * dt); for (let q = 0; q < 3; q++) { f.p[q] += f.v[q] * dt; f.v[q] *= d; } const r = f.r * (0.45 + 0.75 * Math.sqrt(a)); R.flame(f.p[0], f.p[1] - r * 0.55, f.p[2], r * 1.7, r * 1.7, f.s, (1 - a * a) * 0.72); R.haze(f.p[0], f.p[1], f.p[2], r * 1.5, [1.3, 0.5, 0.12], 0.22 * (1 - a)); }
      for (let i = lumps.length - 1; i >= 0; i--) {
        const l = lumps[i], a = (t - l.t) / l.life; if (a >= 1) { lumps.splice(i, 1); continue; } const still = Math.hypot(...l.v) < 0.25 && l.rest;
        if (!still) { const prev = [...l.p]; l.v[1] -= 13 * dt; for (let q = 0; q < 3; q++) l.p[q] += l.v[q] * dt; l.a += l.w * dt; const n = touch([l.p[0], l.p[1] - l.r[1], l.p[2]], [prev[0], prev[1] - l.r[1], prev[2]]); if (n) { l.p = prev; const d = l.v[0] * n[0] + l.v[1] * n[1] + l.v[2] * n[2]; for (let q = 0; q < 3; q++) l.v[q] = (l.v[q] - n[q] * d * 1.3) * 0.5; l.w *= 0.45; if (n[1] > 0) l.rest = Math.abs(d) < 1.6; if (l.drip < 3 && n[1] > 0) { l.drip++; splat([l.p[0], Math.max(0, l.p[1] - l.r[1]), l.p[2]], [0, 1, 0], l.r[0] * 3.2, MEAT[1], t); } } }
        const y = l.p[1] - (a > 0.85 ? (a - 0.85) * 1.2 : 0); if (l.drip === 9) R.rbox(l.p[0], y, l.p[2], l.r[0] * 2, l.r[1] * 2, l.r[2] * 2, l.a, l.a * 0.7, l.col, Math.min(...l.r) * 0.5, 0, 1, 0.1); else { R.sphere(l.p[0], y, l.p[2], ...l.r, l.col, 0, 1, 0.6, l.a, l.a * 0.7); const c = Math.cos(l.a) * l.r[0] * 0.7, s = Math.sin(l.a) * l.r[2] * 0.7; R.sphere(l.p[0] + c, y + l.r[1] * 0.35, l.p[2] + s, l.r[0] * 0.65, l.r[1] * 0.8, l.r[2] * 0.6, l.col.map(v => v * 1.3), 0, 1, 0.6, -l.a); }
      }
    },
  };
}
