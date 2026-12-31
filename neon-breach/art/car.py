"""Abandoned sedan, modelled in Blender -> client/models/car.bin (static, vertex-coloured, one mesh baked into the map per parked car).
Vertex: position 3 x f32, normal 3 x i8, class u8, shade 4 x u8. Classes: 0 paint, 1 trim (own colour), 2 glass, 3 lit lamp. Front is +z; fits the old collision boxes."""
import math, os, sys, json
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from infected import clear, active, mod, co, nor, setco, noise, fbm, sst, lerp, C, OUT, TMP

PAINT, TRIM, GLASS, LAMP = range(4); parts = []
def obj(name, bm, cls, col=(1, 1, 1), smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); m = bpy.data.meshes.new(name); bm.to_mesh(m); bm.free(); o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o)
    if smooth: m.shade_smooth()
    o['cls'], o['col'] = cls, col; parts.append(o); return o
def grid_box(xs, ys, zs):
    """Closed box subdivided at the given coordinates."""
    bm = bmesh.new(); V = {}
    v = lambda i, j, k: V.get((i, j, k)) or V.setdefault((i, j, k), bm.verts.new((xs[i], ys[j], zs[k])))
    X, Y, Z = len(xs) - 1, len(ys) - 1, len(zs) - 1
    for j in range(Y):
        for k in range(Z):
            for i in (0, X): bm.faces.new((v(i, j, k), v(i, j + 1, k), v(i, j + 1, k + 1), v(i, j, k + 1)))
    for i in range(X):
        for k in range(Z):
            for j in (0, Y): bm.faces.new((v(i, j, k), v(i + 1, j, k), v(i + 1, j, k + 1), v(i, j, k + 1)))
        for j in range(Y):
            for k in (0, Z): bm.faces.new((v(i, j, k), v(i + 1, j, k), v(i + 1, j + 1, k), v(i, j + 1, k)))
    return bm
def cyl(r, h, at, axis='X', seg=40, r2=None):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h); R = {'X': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'Y': Matrix.Rotation(math.pi / 2, 4, 'X'), 'Z': Matrix()}[axis]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ R, verts=bm.verts); return bm
def box(s, at, rot=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); M = Matrix.Translation(at) @ (rot or Matrix()) @ Matrix.Diagonal((*s, 1)); bmesh.ops.transform(bm, matrix=M, verts=bm.verts); return bm
def rbox(name, s, at, cls, col, r=0.02, rot=None, seg=2): o = obj(name, box(s, at, rot), cls, col); mod(o, 'BEVEL', width=min(r, min(s) * 0.45), segments=seg); return o
def cut(o, bm):
    """Boolean difference; the cutter is thrown away."""
    n = len(parts); c = obj('cut', bm, 0); parts.pop(); mod(o, 'BOOLEAN', object=c, operation='DIFFERENCE', solver='EXACT'); bpy.data.objects.remove(c)
interp = lambda z, pts: np.interp(z, [p[0] for p in pts], [p[1] for p in pts])
def smooth_interp(z, pts):
    k = np.linspace(-0.12, 0.12, 9); return np.mean([interp(z + d, pts) for d in k], 0)

def smooth_curve(pts):
    """Monotone-ish smooth curve through (z, value) points, as a function of z."""
    P = sorted(pts); zz = np.linspace(P[0][0], P[-1][0], 900); v = np.interp(zz, [p[0] for p in P], [p[1] for p in P]); k = 45; q = np.pad(v, k, mode='edge')
    for _ in range(2): q = np.convolve(q, np.ones(41) / 41, mode='same')
    return lambda z: np.interp(z, zz, q[k:-k])
# ---- three cars nobody makes. top: the line over the middle of the car, back to front; roofw: half the width of the roof; dlo: the side glass as (z, y); ws/rw: windscreen and rear window as (y, half width) bottom and top
STYLES = {
    'sedan': dict(top=[(-1.95, 1.045), (-1.60, 1.075), (-1.40, 1.10), (-.92, 1.385), (-.62, 1.465), (-.10, 1.510), (.25, 1.475), (.42, 1.41), (1.02, 1.030), (1.25, .975), (1.70, .900), (1.90, .845)], belt=[(-1.95, .955), (-1.2, .975), (0, .935), (1.0, .905), (1.9, .775)], roofw=[(-1.95, .70), (-1.45, .70), (-.95, .60), (0, .575), (.40, .585), (1.05, .71), (1.9, .70)],
                  dlo=[(.80, .955), (.40, 1.270), (.18, 1.375), (-.25, 1.405), (-.66, 1.370), (-1.02, 1.180), (-1.16, 1.060), (-1.12, .995)], ws=(1.075, .70, 1.400, .555), rw=(1.135, .640, 1.375, .545), rwz=(-1.50, -.70), rear=(-1.92, .27, .63), rake=(-1.02, -.76), split=-.13, wheel=.325, boot=True),
    'hatch': dict(top=[(-1.95, 1.02), (-1.86, 1.12), (-1.70, 1.270), (-1.42, 1.420), (-1.05, 1.500), (-.30, 1.545), (.20, 1.505), (.40, 1.435), (1.04, 1.050), (1.25, .990), (1.70, .905), (1.90, .850)], belt=[(-1.95, .990), (-1.2, .985), (0, .945), (1.0, .915), (1.9, .785)], roofw=[(-1.95, .66), (-1.6, .60), (-.95, .585), (0, .585), (.40, .595), (1.05, .71), (1.9, .70)],
                  dlo=[(.82, .970), (.40, 1.300), (.18, 1.415), (-.30, 1.440), (-1.00, 1.395), (-1.30, 1.270), (-1.36, 1.130), (-1.22, 1.020)], ws=(1.095, .70, 1.425, .560), rw=(1.130, .600, 1.395, .530), rwz=(-2.1, -1.15), rear=(-1.90, .20, .66), rake=(-1.02, -.80), split=-.20, wheel=.320, boot=False),
    'suv': dict(top=[(-1.95, 1.12), (-1.90, 1.26), (-1.82, 1.44), (-1.62, 1.565), (-1.20, 1.615), (-.30, 1.640), (.22, 1.600), (.42, 1.530), (.98, 1.160), (1.20, 1.105), (1.70, 1.035), (1.90, .985)], belt=[(-1.95, 1.055), (-1.2, 1.050), (0, 1.030), (1.0, 1.010), (1.9, .905)], roofw=[(-1.95, .68), (-1.6, .625), (-.95, .610), (0, .610), (.40, .620), (1.05, .735), (1.9, .73)],
                dlo=[(.80, 1.060), (.42, 1.385), (.22, 1.500), (-.30, 1.530), (-1.20, 1.505), (-1.52, 1.440), (-1.60, 1.200), (-1.46, 1.100)], ws=(1.195, .72, 1.520, .585), rw=(1.215, .630, 1.500, .560), rwz=(-2.2, -1.35), rear=(-1.93, .20, .74), rake=(-1.00, -.80), split=-.18, wheel=.365, boot=False, tall=.05, rails=True),
}
def rounded(P, n=3):
    """Chaikin: a polygon with its corners taken off."""
    P = [np.array(p, float) for p in P]
    for k in range(n): P = [q for a, b in zip(P, P[1:] + P[:1]) for q in ((a * .86 + b * .14, a * .14 + b * .86) if k == 0 else (a * .75 + b * .25, a * .25 + b * .75))]
    return P
def grow(P, d):
    """The same outline pushed out by d."""
    P = [np.array(p, float) for p in P]; A = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1])); out = []
    for a, b, c in zip(P[-1:] + P[:-1], P, P[1:] + P[:1]): t = (c - a) / max(np.linalg.norm(c - a), 1e-9); out.append(b + np.array([t[1], -t[0]]) * d * np.sign(A))
    return out
def prism(P, lo, hi, axis):
    """An outline extruded along an axis. axis 'X': points are (z, y); 'Z': (x, y); 'Y': (x, z)."""
    at = {'X': lambda a, b, t: (t, b, a), 'Z': lambda a, b, t: (a, b, t), 'Y': lambda a, b, t: (a, t, b)}[axis]; bm = bmesh.new(); A = [bm.verts.new(at(a, b, lo)) for a, b in P]; B = [bm.verts.new(at(a, b, hi)) for a, b in P]; bm.faces.new(A); bm.faces.new(B)
    for i in range(len(P)): bm.faces.new((A[i], A[(i + 1) % len(P)], B[(i + 1) % len(P)], B[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm
def ribbon(P, w, lo, hi, axis):
    """A thin cutter that follows a line: panel gaps."""
    P = [np.array(p, float) for p in P]; T = [P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)] for i in range(len(P))]; N = [np.array([t[1], -t[0]]) / max(np.linalg.norm(t), 1e-9) * w / 2 for t in T]; return prism([p + n for p, n in zip(P, N)] + [p - n for p, n in zip(P[::-1], N[::-1])], lo, hi, axis)

def shape(style='sedan'):
    """The whole car as separate objects in `parts`, before dents, dirt and export (art/scenes.py makes a police car out of it)."""
    clear(); Q = STYLES[style]; tall = Q.get('tall', 0); top, belt, roofw = smooth_curve(Q['top']), smooth_curve(Q['belt']), smooth_curve(Q['roofw']); r0 = Q['wheel']; blk, chrome, dark = (.028, .028, .031), (.42, .42, .44), (.012, .012, .013)
    plan = smooth_curve([(-1.95, .855), (-1.3, .905), (0, .915), (1.1, .905), (1.9, .830)]); bot = smooth_curve([(-1.95, .30 + tall), (-1.5, .235 + tall), (1.4, .225 + tall), (1.9, .27 + tall)])
    def surface(off=0., nz=112, ns=14, ng=11, nr=11, z0=None, z1=None, ends=True):
        """Rows of points round the car, back to front: up one side, over the roof, down the other. off: pushed out of (+) or into (-) the body."""
        zr, dr, yr = Q['rear']; zf, df, yf = 1.88, .34, .53 + tall; rows = []; st = []
        if ends: st += [(zr, -dr * math.sin(f), math.cos(f), yr) for f in np.linspace(math.pi / 2 * .995, .12, 15)]
        st += [(z, 0, 1, 0) for z in np.linspace(z0 if z0 is not None else zr, z1 if z1 is not None else zf, nz)]
        if ends: st += [(zf, df * math.sin(f), math.cos(f), yf) for f in np.linspace(.12, math.pi / 2 * .995, 16)]
        for z, dz, c, yc in st:
            W, B, T, G, L = plan(z), belt(z), top(z), roofw(z), bot(z); e = c ** .30; ew = c ** .16; W, G = W * ew, G * ew; B, T, L = (yc + (v - yc) * e for v in (B, T, L)) if dz else (B, T, L)
            pts = []
            for q in np.linspace(0, 1, ns): wv = np.interp(q, [0, .10, .30, .60, .78, .84, 1], [.915, .965, .990, 1.0, .990, .978, .945]); pts.append((W * wv, L + (B - L) * q))
            hg = max(T - B, .004); cr = min(.055, hg * .45); ye = T - cr
            for q in np.linspace(0, 1, ng)[1:]: k = q ** 1.0; bow = .022 * math.sin(math.pi * q) * min(1, hg / .3); pts.append((W * .945 + (G - W * .945) * k + bow, B + (ye - B) * (q if hg > .2 else math.sin(q * math.pi / 2))))
            for q in np.linspace(1, 0, nr)[1:]: pts.append((G * q, ye + cr * (1 - q ** 2.3)))
            P = np.array(pts); d = np.gradient(P, axis=0); n = np.stack([d[:, 1], -d[:, 0]], 1); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); P = P + n * off
            full = np.concatenate([P, P[-2::-1] * [-1, 1]]); nose = 1 - .16 * (np.abs(full[:, 0]) / max(W, .1)) ** 2.6 * (1 if dz else 0); rows.append(np.column_stack([full, np.full(len(full), z + dz * nose + np.sign(dz) * off)]))
        return np.array(rows)
    def skin(name, R, cls, col, close=True):
        bm = bmesh.new(); V = [[bm.verts.new(p) for p in r] for r in R]; m = len(R[0])
        for a, b in zip(V, V[1:]):
            for k in range(m - 1): bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
            if close: bm.faces.new((a[m - 1], a[0], b[0], b[m - 1]))
        if close: bm.faces.new(V[0]); bm.faces.new(V[-1])
        return obj(name, bm, cls, col)
    def patch(name, outline, lo, hi, axis, off, cls, col, thick=.006, hole=None, z=None):
        """A piece of the car's own surface, cut out with an outline: glass, lamps, seals."""
        R1, R0 = surface(off, 90, 10, 9, 9), surface(off - thick, 90, 10, 9, 9); o = skin(name, R1, cls, col); n = skin('in', R0, cls, col); parts.pop(); mod(o, 'BOOLEAN', object=n, operation='DIFFERENCE', solver='EXACT'); bpy.data.objects.remove(n)
        c = obj('c', prism(outline, lo, hi, axis), 0); parts.pop(); mod(o, 'BOOLEAN', object=c, operation='INTERSECT', solver='EXACT'); bpy.data.objects.remove(c)
        if hole: cut(o, prism(hole, lo - .1, hi + .1, axis))
        return o
    body = skin('body', surface(), PAINT, (1, 1, 1))
    zw = (1.36, -1.34)
    # ---- the hollow cabin, then every opening
    inner = surface(-.030, 60, 8, 9, 9, z0=-1.72 if not Q['boot'] else -1.22, z1=.86, ends=False); inner[:, :, 1] = np.maximum(inner[:, :, 1], .52 + tall); n_ = skin('hollow', inner, 0, (1, 1, 1)); parts.pop(); mod(body, 'BOOLEAN', object=n_, operation='DIFFERENCE', solver='EXACT'); bpy.data.objects.remove(n_)
    for z in zw: 
        for s in (-1, 1): cut(body, cyl(r0 + .062, .50, (s * .82, r0 + .005, z), seg=60))
    dlo = rounded(Q['dlo']); (wy0, wx0, wy1, wx1), (ry0, rx0, ry1, rx1) = Q['ws'], Q['rw']; tr = lambda y0, x0, y1, x1: rounded([(-x0, y0), (x0, y0), (x1, y1), (0, y1 + .022), (-x1, y1)], 3); wsP, rwP = tr(wy0, wx0, wy1, wx1), tr(ry0, rx0, ry1, rx1)
    for s in (-1, 1): cut(body, prism(dlo, *sorted((s * .42, s * 1.2)), 'X'))
    cut(body, prism(wsP, .16, 1.5, 'Z')); cut(body, prism(rwP, *Q['rwz'], 'Z'))
    # panel gaps
    g = .008; sp = Q['split']; yb, yt = .345 + tall, .93 + tall * 1.8; rk = Q['rake']; roof = lambda z: float(top(z)) - .09
    for s in (-1, 1):
        X = sorted((s * .74, s * 1.2)); cut(body, ribbon([(.86, yb), (.875, .60), (.86, yt - .02)], g, *X, 'X')); cut(body, ribbon([(sp, yb), (sp, roof(sp))], g, *X, 'X')); cut(body, ribbon([(rk[1], yb), (rk[1] - .02, .55 + tall), (rk[0] + .03, .80 + tall), (rk[0], yt + .05)], g, *X, 'X')); cut(body, ribbon([(.87, yb), (rk[1], yb)], g, *X, 'X'))
        hx = .735; cut(body, prism(ribbon_pts := [(s * (hx - g / 2), .98), (s * (hx + g / 2), .98), (s * (hx - .03 + g / 2), 1.93), (s * (hx - .03 - g / 2), 1.93)], .70 + tall, 1.4, 'Y'))
        cut(body, cyl(.0, .1, (s * .9, .80, -1.55), seg=8)) if False else None
        if Q['boot']: cut(body, prism([(s * (.70 - g / 2), -1.48), (s * (.70 + g / 2), -1.48), (s * (.66 + g / 2), -2.4), (s * (.66 - g / 2), -2.4)], .84, 1.4, 'Y'))
        else: cut(body, ribbon([(s * .665, .70 + tall), (s * .675, .95 + tall), (s * .60, ry1 + .035)], g, -2.4, -1.5, 'Z'))
    cut(body, prism([(-.74, .965), (.74, .965), (.74, .965 + g), (-.74, .965 + g)], .70, 1.5, 'Y')); cut(body, ribbon([(-.70, .800 + tall * 2), (0, .815 + tall * 2), (.70, .800 + tall * 2)], g, 1.9, 2.5, 'Z')); cut(body, ribbon([(-.64, .77 + tall), (.64, .77 + tall)], g, -2.5, -1.95, 'Z'))
    if Q['boot']: cut(body, prism([(-.70, -1.475), (.70, -1.475), (.70, -1.475 - g), (-.70, -1.475 - g)], .95, 1.4, 'Y'))
    # front: lamp housings, grille, lower intake. Back: lamps, plate recess
    fy = tall * 1.9; lampF = lambda s: rounded([(s * .400, .655 + fy), (s * .500, .735 + fy), (s * .800, .775 + fy), (s * .845, .720 + fy), (s * .780, .640 + fy), (s * .560, .610 + fy)], 3); lampR = lambda s: rounded([(s * .470, .860 + fy), (s * .500, .955 + fy), (s * .860, .965 + fy), (s * .875, .845 + fy), (s * .700, .815 + fy)], 3) if Q['boot'] else rounded([(s * .640, .80 + tall), (s * .655, 1.06 + tall), (s * .86, 1.05 + tall), (s * .875, .80 + tall)], 3)
    grille = rounded([(-.36, .745 + fy), (.36, .745 + fy), (.30, .595 + fy), (-.30, .595 + fy)], 2); intake = rounded([(-.58, .435 + tall), (.58, .435 + tall), (.48, .315 + tall), (-.48, .315 + tall)], 2)
    for P in (lampF(-1), lampF(1), grille, intake): cut(body, prism(P, 1.98, 2.5, 'Z'))
    for s in (-1, 1):
        cut(body, prism(rounded([(s * .64, .43 + tall), (s * .79, .45 + tall), (s * .77, .36 + tall), (s * .66, .34 + tall)], 2), 1.92, 2.5, 'Z')); c = np.array([s * .655, .690 + fy, 1.99])
        for dx, r in ((-.09, .058), (.055, .064)):
            o = obj('bowl', cyl(r, .05, (c[0] + s * dx, c[1] + s * dx * s * .16, 2.035 - abs(dx) * .2 - (.05 if dx > 0 else 0)), 'Z', 28, r2=r * .45), TRIM, (.55, .55, .56)); b_ = bmesh.new(); bmesh.ops.create_uvsphere(b_, u_segments=18, v_segments=12, radius=r * .52, matrix=Matrix.Translation((c[0] + s * dx, c[1] + s * dx * s * .16, 2.040 - (.07 if dx > 0 else .02)))); obj('bulb', b_, GLASS, (.30, .32, .33))
        obj('lampb', prism(grow(lampF(s), .004), 1.975, 1.985, 'Z'), TRIM, (.045, .045, .05), False); patch('lampseal', grow(lampF(s), .002), 1.5, 2.5, 'Z', .001, TRIM, blk, .012, hole=grow(lampF(s), -.010))
        patch('tail', lampR(s), -2.5, -1.80, 'Z', .004, GLASS, (.20, .010, .010), .020); 
        if Q['boot']: patch('rev', rounded([(s * .52, .865 + fy), (s * .53, .895 + fy), (s * .66, .895 + fy), (s * .66, .860 + fy)], 2), -2.5, -1.7, 'Z', .008, GLASS, (.34, .34, .33), .012); patch('ind', rounded([(s * .70, .925 + fy), (s * .705, .950 + fy), (s * .85, .952 + fy), (s * .855, .928 + fy)], 2), -2.5, -1.82, 'Z', .008, GLASS, (.30, .12, .015), .012)
        else: patch('rev', rounded([(s * .665, .835 + tall), (s * .665, .885 + tall), (s * .80, .885 + tall), (s * .80, .835 + tall)], 2), -2.5, -1.7, 'Z', .008, GLASS, (.34, .34, .33), .012)
        o = obj('fog', cyl(.036, .03, (s * .715, .395 + tall, 2.03), 'Z', 20), GLASS, (.30, .31, .30))
    for k in range(5): y = .615 + fy + k * .027; rbox('bar', (.64 + .02 * k, .009, .02), (0, y, 2.165 - .004 * k), TRIM, (.10, .10, .105) if k else chrome, .003, seg=1)
    rbox('grback', (.70, .16, .02), (0, .67 + fy, 2.10), TRIM, dark, .004, seg=1); rbox('inback', (1.1, .12, .02), (0, .375 + tall, 2.08), TRIM, dark, .004, seg=1)
    for k in range(3): rbox('bar', (1.02, .008, .016), (0, .345 + tall + k * .030, 2.13), TRIM, blk, .003, seg=1)
    # ---- glass and the black seals round it
    seal = lambda P, lo, hi, ax, nm='seal': patch(nm, grow(P, .013), lo, hi, ax, .0025, TRIM, blk, .016, hole=grow(P, -.006))
    patch('ws', wsP, .16, 1.5, 'Z', -.007, GLASS, (.030, .038, .042)); seal(wsP, .16, 1.5, 'Z'); patch('rw', rwP, *Q['rwz'], 'Z', -.007, GLASS, (.030, .038, .042)); seal(rwP, *Q['rwz'], 'Z')
    for s in (-1, 1):
        lo, hi = sorted((s * .42, s * 1.2)); o = patch('glass', dlo, lo, hi, 'X', -.007, GLASS, (.030, .038, .042)); seal(dlo, lo, hi, 'X')
        if s > 0:                                                                       # one front window is smashed out: only jagged teeth remain round the frame
            mod(o, 'TRIANGULATE'); mod(o, 'SUBSURF', levels=2, render_levels=2, subdivision_type='SIMPLE'); q = co(o); m = (q[:, 2] > sp) ; c0 = np.array([.30, 1.14 + tall * 1.8]); d = np.hypot((q[:, 2] - c0[0]) / .42, (q[:, 1] - c0[1]) / .175); from infected import drop; drop(o, m & (d < .72 + .5 * noise(q, 20, 3)))
        P_ = [(sp + .035, .94 + tall * 1.8), (sp - .035, .94 + tall * 1.8), (sp - .030, roof(sp) + .0), (sp + .030, roof(sp) + .0)]; patch('pillar', P_, lo, hi, 'X', .000, TRIM, blk, .012)
        if style != 'sedan': z = rk[0] - .06; patch('pillar2', [(z + .03, 1.00 + tall), (z - .03, 1.00 + tall), (z - .035, roof(z)), (z + .025, roof(z))], lo, hi, 'X', .000, TRIM, blk, .012)
    # ---- inside
    fab, yy = (.045, .043, .042), tall * .9
    rbox('dash', (1.36, .14, .34), (0, .95 + yy, .74), TRIM, (.030, .030, .032), .05); rbox('binn', (.36, .09, .16), (.36, 1.035 + yy, .66), TRIM, (.026, .026, .028), .035)
    for x in (-.36, .36): rbox('seat', (.48, .58, .15), (x, .98 + yy, -.10), TRIM, fab, .06, Matrix.Rotation(-.24, 4, 'X')); rbox('head', (.25, .17, .09), (x, 1.335 + yy, -.19), TRIM, fab, .04); rbox('cush', (.48, .15, .48), (x, .66 + yy, .16), TRIM, fab, .05)
    rbox('bench', (1.24, .54, .15), (0, .97 + yy, -.98 if Q['boot'] else -1.05), TRIM, fab, .06, Matrix.Rotation(-.28, 4, 'X')); bpy.ops.mesh.primitive_torus_add(major_radius=.180, minor_radius=.014, major_segments=28, minor_segments=7, location=(.36, 1.04 + yy, .50), rotation=(-.42, 0, 0)); o = bpy.context.object; o.name = 'wheelst'; o.data.shade_smooth(); o['cls'], o['col'] = TRIM, dark; parts.append(o)
    # ---- wheels: a tyre with a real shoulder and tread, ten thin spokes in a deep rim, a brake disc behind them
    for i, (s, z) in enumerate(((1, zw[0]), (-1, zw[0]), (1, zw[1]), (-1, zw[1]))):
        flat = i == 2; R_ = r0; rr = r0 - .105; prof = [(rr, -.092), (rr + .012, -.104), (rr + .045, -.112), (R_ - .026, -.106), (R_ - .006, -.088), (R_, -.030), (R_ - .009, -.022), (R_, -.014), (R_, .014), (R_ - .009, .022), (R_, .030), (R_ - .006, .088), (R_ - .026, .106), (rr + .045, .112), (rr + .012, .104), (rr, .092)]; seg = 26; bm = bmesh.new(); ring = []
        for a in range(seg): t = a / seg * math.tau; tr_ = .005 if a % 2 else 0; ring.append([bm.verts.new((hx, R_ + (r - tr_ * (r > R_ - .02)) * math.sin(t), z + (r - tr_ * (r > R_ - .02)) * math.cos(t))) for r, hx in prof])
        for a in range(seg):
            for k in range(len(prof) - 1): bm.faces.new((ring[a][k], ring[(a + 1) % seg][k], ring[(a + 1) % seg][k + 1], ring[a][k + 1]))
        ty = obj('tyre', bm, TRIM, (.026, .025, .025)); q = co(ty)
        if flat: q[:, 1] = np.maximum(q[:, 1], .045); b = np.clip((.17 - q[:, 1]) / .17, 0, 1); q[:, 0] *= 1 + .28 * b
        X = s * (.795); q[:, 0] += X; setco(ty, q); alloy = (.34, .345, .35)
        bm = bmesh.new(); ring = []; pr = [(rr + .004, .100), (rr + .004, .090), (rr - .010, .084), (rr - .014, .020), (rr - .030, -.02)]
        for a in range(28): t = a / 28 * math.tau; ring.append([bm.verts.new((X + s * h, R_ + r * math.sin(t), z + r * math.cos(t))) for r, h in pr])
        for a in range(28):
            for k in range(len(pr) - 1): bm.faces.new((ring[a][k], ring[(a + 1) % 28][k], ring[(a + 1) % 28][k + 1], ring[a][k + 1]))
        obj('rim', bm, TRIM, alloy); obj('drum', cyl(rr - .012, .01, (X - s * .015, R_, z), seg=28), TRIM, dark); obj('disc', cyl(rr * .62, .012, (X + s * .005, R_, z), seg=28), TRIM, (.20, .15, .11))
        bm = bmesh.new()
        for k in range(10):
            a = (k // 2) / 5 * math.tau + (.17 if k % 2 else -.17) + i; u, w = np.array([0, math.sin(a), math.cos(a)]), np.array([0, math.cos(a), -math.sin(a)]); c = np.array([X, R_, z]); L_ = []
            for r, ww, h in ((.030, .013, .066), (rr * .55, .010, .074), (rr - .004, .013, .084)): L_.append([bm.verts.new(c + u * r + w * d * ww + np.array([s * (h - e * .022), 0, 0])) for d, e in ((-1, 1), (-1, 0), (1, 0), (1, 1))])
            for A_, B_ in zip(L_, L_[1:]): [bm.faces.new((A_[m], A_[(m + 1) % 4], B_[(m + 1) % 4], B_[m])) for m in range(4)]
        obj('spoke', bm, TRIM, alloy); obj('hub', cyl(.044, .03, (X + s * .066, R_, z), seg=20, r2=.044), TRIM, alloy); obj('cap', cyl(.022, .006, (X + s * .083, R_, z), seg=16), TRIM, (.06, .06, .065))
        obj('well', cyl(r0 + .058, .10, (s * .60, r0 + .005, z), seg=24), TRIM, (.010, .010, .010))
    # ---- trim
    lip = lambda nm, off, lo_, hi_, zz: patch(nm, [(-.95, lo_), (.95, lo_), (.95, hi_), (-.95, hi_)], *zz, 'Z', off, TRIM, blk, .02)
    lip('bumper', .008, .20 + tall, .300 + tall, (1.93, 2.6)); lip('bumper', .008, .20 + tall, .42 + tall, (-2.6, -1.90))
    for s in (-1, 1):
        lo, hi = sorted((s * .6, s * 1.2)); patch('sill', [(.90, .20 + tall), (-.88, .20 + tall), (-.88, .305 + tall), (.90, .305 + tall)], lo, hi, 'X', .008, TRIM, blk, .02)
        if Q.get('rails'):
            for z in (r0 and zw): arch = [(z + (r0 + .115) * math.cos(a), r0 + (r0 + .115) * math.sin(a)) for a in np.linspace(-.1, math.pi + .1, 26)] + [(z + (r0 + .060) * math.cos(a), r0 + (r0 + .060) * math.sin(a)) for a in np.linspace(math.pi + .1, -.1, 26)]; patch('sill', arch, lo, hi, 'X', .012, TRIM, blk, .02)
            rbox('rail', (.032, .028, 1.55), (s * .60, float(top(-.6)) - .045, -.60), TRIM, (.10, .10, .105), .012); [rbox('foot', (.032, .05, .07), (s * .60, float(top(-.6)) - .065, z), TRIM, blk, .01) for z in (.10, -1.30)]
        y_ = float(belt(.60)) + .085; o = obj('mirror', box((.19, .125, .115), (s * .985, y_, .60)), PAINT, (1, 1, 1)); mod(o, 'SUBSURF', levels=2, render_levels=2); q = co(o); q[:, 2] += .03 * np.clip((q[:, 0] * s - .985) / .1, -1, 1) * -1; setco(o, q); rbox('mglass', (.125, .075, .006), (s * .985, y_, .553), GLASS, (.20, .22, .24), .02, seg=2); rbox('stalk', (.10, .030, .05), (s * .885, y_ - .055, .62), TRIM, blk, .012)
        for z in (sp + .16, rk[0] + .22): x = float(plan(z)) * .985; y = float(belt(z)) - .075; rbox('handle', (.018, .024, .155), (s * (x + .008), y, z), PAINT, (1, 1, 1), .009, seg=3); rbox('cupd', (.012, .034, .10), (s * (x - .006), y - .002, z), TRIM, dark, .005)
    for x, a in ((-.40, .16), (.16, .16)): z = 1.03; obj('wiper', cyl(.006, .52, (x + .10, float(top(z)) + .012, z + .00), 'X', 8), TRIM, dark); rbox('arm', (.012, .010, .16), (x + .10, float(top(z)) + .004, z + .06), TRIM, dark, .003, seg=1)
    rbox('plate', (.34, .105, .010), (0, .70 + tall if Q['boot'] else .66 + tall, -Q['rear'][1] + Q['rear'][0] - .010), TRIM, (.46, .46, .42), .004, seg=1); rbox('platef', (.32, .09, .010), (0, .505 + tall, 2.222), TRIM, (.46, .46, .42), .004, seg=1); obj('pipe', cyl(.030, .22, (.52, .245 + tall, -2.06), 'Z', 18), TRIM, (.17, .16, .15)); o = obj('fin', cyl(.002, .055, (0, float(top(-.75)) + .020, -.78), 'Y', 12, r2=.03), TRIM, blk)
    rbox('floor', (1.40, .06, 3.9), (0, .27 + tall, 0), TRIM, dark, .01, seg=1)

def thin():
    """Shapes are final: bring every part down to its share of the triangles."""
    cnt = {}
    for o in parts:                                                                          # shapes are final: thin out whatever is flat
        k = next((r for n, r in (('body', 0.42), ('ws', 0.4), ('rw', 0.4), ('glass', 0.5), ('seal', 0.4), ('sill', 0.35), ('bumper', 0.3), ('lampseal', 0.5), ('lamp', 0.4), ('tail', 0.4), ('pillar', 0.4), ('mirror', 0.6)) if o.name.startswith(n)), 1)
        if 1: active(o); mod(o, 'DECIMATE', decimate_type='DISSOLVE', angle_limit=math.radians(0.6)); mod(o, 'TRIANGULATE'); n_ = len(o.data.polygons); mod(o, 'DECIMATE', ratio=min(1, {'body': 5200, 'mirror': 220, 'door': 500, 'roof': 500, 'tyre': 640, 'glass': 420, 'ws': 200, 'rw': 160, 'bulb': 130, 'wheelst': 200, 'bumper': 260, 'sill': 160, 'seal': 420, 'lampseal': 160, 'tail': 160, 'rev': 60, 'ind': 60, 'pillar': 60, 'pillar2': 60, 'handle': 60, 'seat': 130, 'head': 90, 'cush': 100, 'bench': 130, 'dash': 100, 'binn': 80, 'rail': 60, 'fog': 40, 'bowl': 60}.get(o.name.split('.')[0], 100000) / n_, 1)); cnt[o.name.split('.')[0]] = cnt.get(o.name.split('.')[0], 0) + len(o.data.polygons)
    return cnt

def build(style='sedan', fname='car'):
    parts.clear(); shape(style)
    # ---- dents, dirt, rust and shading per vertex
    out = []
    from mathutils.bvhtree import BVHTree
    dents = [((0.45, 0.93, 1.5), 0.42, 0.035), ((-0.9, 0.66, 0.35), 0.4, 0.045), ((0.86, 0.62, -1.75), 0.35, 0.05), ((-0.3, 1.6, -0.3), 0.4, 0.04)]
    for o in [o for o in parts if not len(o.data.polygons)]: print('empty:', o.name); parts.remove(o)
    cnt = thin()
    for o in parts:
        p = co(o)
        if o['cls'] == PAINT:
            for c, r, k in dents: d = np.linalg.norm(p - np.array(c), axis=1) / r; w = np.clip(1 - d ** 2, 0, 1) ** 2 * (0.6 + 0.8 * noise(p, 6, 9)); dirn = np.array([0, -1.0, 0]) if c[1] > 0.9 else np.array([-np.sign(c[0]), 0, 0]); p = p + dirn * (w * k)[:, None]
            setco(o, p)
        o.data.update()
    allv, allf, off = [], [], 0
    for o in parts:
        p = co(o); allv += p.tolist(); allf += [[i + off for i in f.vertices] for f in o.data.polygons]; off += len(p)
    allv += [(-9, 0, -9), (9, 0, -9), (9, 0, 9), (-9, 0, 9)]; allf.append([off, off + 1, off + 2, off + 3]); tree = BVHTree.FromPolygons(allv, allf)
    dirs = [Vector(d).normalized() for d in np.random.default_rng(1).normal(size=(40, 3))]
    rec = np.dtype([('p', '<f4', 3), ('n', 'i1', 3), ('c', 'u1'), ('s', 'u1', 4)]); blob = b''; tris = 0
    for o in parts:
        mod(o, 'TRIANGULATE'); me = o.data; big = o.name.startswith(('body', 'cabin', 'mirror')); 
        if big: active(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(32))
        elif o.name.startswith(('tyre',)): active(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50))
        else: active(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
        p = co(o); vi = np.array([l.vertex_index for l in me.loops]); ln = np.empty(len(vi) * 3, np.float32); me.corner_normals.foreach_get('vector', ln); ln = ln.reshape(-1, 3); vn = np.zeros_like(p); np.add.at(vn, vi, ln); vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-6)
        ao = np.empty(len(p))
        for i in range(len(p)):
            a, n = Vector(p[i]), Vector(vn[i]); h = t = 0
            for d in dirs:
                if d.dot(n) < 0.05: d = d - 2 * d.dot(n) * n
                w = d.dot(n); t += w; hit = tree.ray_cast(a + n * 0.006, d, 0.8); h += w * (0 if hit[0] is None else 1 - hit[3] / 0.8)
            ao[i] = 1 - 0.85 * h / max(t, 1e-3)
        N = len(p); c = np.tile(np.array(o['col'], float), (N, 1)); mixk = np.zeros(N)
        dirt = np.clip((1 - sst(0.25, 0.75, p[:, 1])) * 0.75 * sst(0.25, 0.7, fbm(p, 5, 4, 3)) + 0.45 * sst(0.5, 0.75, fbm(p * C(1, 0.4, 1), 4, 4, 4)), 0, 1)
        if o['cls'] == PAINT:
            rust = sst(0.6, 0.72, fbm(p, 6, 4, 11) + 0.16 * (1 - sst(0.3, 0.55, p[:, 1])) - 0.03); c *= (0.85 + 0.25 * fbm(p, 3, 3, 12))[:, None]; mixk = np.maximum(rust, 0.6 * dirt); rust *= 0; mixk = 0.35 * dirt; own = np.tile(C(0.2, 0.16, 0.12), (N, 1))      # the dust, streaks and rust you see are painted per pixel in the game (client/gl.js, uCar)
            shade = lerp(c, own, mixk)
        else: shade = lerp(c, C(0.17, 0.14, 0.11) * (0.5 if max(o['col']) < 0.06 else 1), (0.55 if o['cls'] != GLASS else 0.35) * dirt); 
        shade = np.clip(shade * (0.25 + 0.75 * ao)[:, None], 0, 1)
        r = np.zeros(len(vi), rec); r['p'] = p[vi]; r['n'] = np.clip(np.round(ln * 127), -127, 127); r['c'] = o['cls']; r['s'][:, :3] = np.round(shade[vi] * 255); r['s'][:, 3] = np.round((1 - mixk[vi]) * 255); lp = np.array([f.loop_indices[:] for f in me.polygons]); blob += r[lp.ravel()].tobytes(); tris += len(lp)
        a = me.attributes.new('col', 'FLOAT_COLOR', 'POINT'); pc = lerp(shade * C(0.25, 0.4, 0.6), shade, mixk) if o['cls'] == PAINT else shade; a.data.foreach_set('color', np.concatenate([pc ** 1.6, np.ones((N, 1))], 1).astype(np.float32).ravel())
    os.makedirs(OUT, exist_ok=True); open(f'{OUT}/{fname}.bin', 'wb').write(blob); print(sorted(cnt.items(), key=lambda q: -q[1])[:14]); print(fname, tris, 'tris', len(blob) // 1024, 'KB')
    # preview
    m = bpy.data.materials.new('m'); m.use_nodes = True; at = m.node_tree.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'col'; b = m.node_tree.nodes['Principled BSDF']; m.node_tree.links.new(at.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.35
    for o in parts: o.data.materials.clear(); o.data.materials.append(m)
    gp = obj('ground', box((30, 0.01, 30), (0, -0.005, 0)), TRIM); sc = bpy.context.scene; sc.cycles.samples = 24; sc.world.color = (0.25, 0.27, 0.32); sc.render.resolution_x = 900; sc.render.resolution_y = 520; sc.view_settings.view_transform = 'Standard'
    l = bpy.data.lights.new('s', 'SUN'); l.energy = 2.6; lo = bpy.data.objects.new('s', l); lo.rotation_euler = (-1.0, 0.5, 0); bpy.context.collection.objects.link(lo); c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o); sc.camera = o; c.lens = 45
    for tag, pos in (('a', (3.9, 1.7, 4.6)), ('b', (-4.3, 2.1, -4.0))):
        o.location = pos; z = (Vector(pos) - Vector((0, 0.68, 0))).normalized(); x = Vector((0, 1, 0)).cross(z).normalized(); y = z.cross(x); o.rotation_euler = Matrix((x, y, z)).transposed().to_euler(); sc.render.filepath = f'{TMP}/{fname}_{tag}.png'; bpy.ops.render.render(write_still=True)
if __name__ == '__main__':
    for st, out in (('sedan', 'car'), ('hatch', 'car_hatch'), ('suv', 'car_suv')):
        if len(sys.argv) < 2 or st in sys.argv[1:]: build(st, out)
