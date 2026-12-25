// Map builder: every map is a list of axis-aligned boxes plus visual-only decor.

export const W = 28;

export class MB {
  constructor() { this.boxes = []; this.decor = []; }
  /** centre x,z; size w,d; from y0 to y1. vis=false keeps the collision box but hides it (a decor object replaces it visually). */
  b(x, z, w, d, y0, y1, mat = 'wall', vis = true) {
    const box = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0, y1, mat };
    if (vis === false) box.vis = false;
    this.boxes.push(box);
    return this;
  }
  /** visual-only scenery (no collision). See client/mapmesh.js for the kinds. */
  deco(d) { this.decor.push(d); return this; }
  /** round column: square collision box, cylindrical visual with base and capital */
  col(x, z, r, y0, y1, mat = 'stone') {
    this.b(x, z, 2 * r, 2 * r, y0, y1, mat, false);
    this.deco({ k: 'cyl', x, z, y: y0, r: r * 0.92, h: y1 - y0, mat, uv: 1.5 });
    this.deco({ k: 'cyl', x, z, y: y0, r, h: 0.3, mat });
    this.deco({ k: 'cyl', x, z, y: y1 - 0.25, r, h: 0.25, mat });
    return this;
  }
  barrel(x, z, mat = 'red', y = 0) {
    this.b(x, z, 0.68, 0.68, y, y + 0.95, 'crate', false);
    return this.deco({ k: 'barrel', x, z, y, mat });
  }
  pump(x, z) {
    this.b(x, z, 0.8, 1.6, 0, 1.5, 'red', false);
    this.deco({ k: 'rbox', x0: x - 0.4, x1: x + 0.4, y0: 0, y1: 1.5, z0: z - 0.8, z1: z + 0.8, mat: 'plain', tint: [0.7, 0.14, 0.12], r: 0.14 });
    return this.deco({ k: 'rbox', x0: x - 0.43, x1: x + 0.43, y0: 0.95, y1: 1.3, z0: z - 0.55, z1: z + 0.55, mat: 'plain', tint: [0.08, 0.1, 0.12], r: 0.05 });
  }
  /** stepped stairs starting at (x,z) (lowest edge) heading (dx,dz); width across, len along, rising `rise` in n steps */
  stairs(x, z, dx, dz, width, len, rise, n, mat = 'metal') {
    const run = len / n;
    for (let i = 0; i < n; i++) {
      const along = (i + 0.5) * run;
      this.b(x + dx * along, z + dz * along, dx !== 0 ? run : width, dz !== 0 ? run : width, 0, rise * (i + 1) / n, mat);
      this.boxes[this.boxes.length - 1].st = true;
    }
    return this;
  }
  /** wall running along x (xa..xb) at z. gaps: [a, b, sill=0, top=h] in world x. */
  wx(xa, xb, z, t, h, mat, gaps = []) {
    return this._wall(xa, xb, h, gaps, (a, c, y0, y1) => this.b((a + c) / 2, z, c - a, t, y0, y1, mat));
  }
  /** wall running along z (za..zb) at x. gaps in world z. */
  wz(x, za, zb, t, h, mat, gaps = []) {
    return this._wall(za, zb, h, gaps, (a, c, y0, y1) => this.b(x, (a + c) / 2, t, c - a, y0, y1, mat));
  }
  _wall(a0, a1, h, gaps, put) {
    let cur = a0;
    for (const [a, c, sill = 0, top = h] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (a > cur) put(cur, a, 0, h);
      if (sill > 0) put(a, c, 0, sill);
      if (top < h) put(a, c, top, h);
      cur = c;
    }
    if (cur < a1) put(cur, a1, 0, h);
    return this;
  }
  car(x, z, alongZ = true, mat = 'rust') {
    const w = alongZ ? 1.9 : 4.2, d = alongZ ? 4.2 : 1.9;
    this.b(x, z, w, d, 0.15, 1.05, mat, false);
    this.b(x, z, alongZ ? 1.7 : 2.2, alongZ ? 2.2 : 1.7, 1.05, 1.65, 'dark', false);
    return this.deco({ k: 'car', x, z, alongZ, paint: mat });
  }
  tree(x, z, h = 5, type = 'oak') {
    this.b(x, z, 0.7, 0.7, 0, h, 'wood', false);
    this.b(x, z, 4, 4, h - 0.8, h + 1.2, 'leaf', false);
    return this.deco({ k: 'tree', x, z, h, type });
  }
  shell(floorMat, wallMat = 'wall', wallH = 9) {
    this.b(0, 0, 2 * W + 2, 2 * W + 2, -1, 0, floorMat);
    this.b(0, -(W + 0.5), 2 * W + 2, 1, 0, wallH, wallMat);
    this.b(0, W + 0.5, 2 * W + 2, 1, 0, wallH, wallMat);
    this.b(-(W + 0.5), 0, 1, 2 * W, 0, wallH, wallMat);
    this.b(W + 0.5, 0, 1, 2 * W, 0, wallH, wallMat);
    return this;
  }
}
