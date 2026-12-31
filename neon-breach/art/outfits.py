"""What the six survivors wear: ordinary people in the clothes they had on that day. kit() adds the modelled things, paint() colours the cloth.
Used by gear.build_kit when a spec has kit=dict(outfit='lawyer' | 'teacher' | 'bouncer' | 'fireman' | 'lumberjack' | 'drifter')."""
import math
import numpy as np
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

A = lambda *a: np.array(a, float)
LEATHER, BLACK, BRASS, STEEL = (.17, .085, .040), (.045, .045, .050), (.55, .42, .18), (.42, .42, .44)

def kit(S, parts, GEAR, v, W, J, eye, hs, fn, shell, solid, box, near):
    mesh_obj, mod, co, nor, setco, boundary, noise, faces, OTHER = (fn[k] for k in ('mesh_obj', 'mod', 'co', 'nor', 'setco', 'boundary', 'noise', 'faces', 'OTHER'))
    K = S['kit']; o_ = K['outfit']; x, y, z = v.T; arm = W[:, 5:11].sum(1); pel, ch, nk = J['pelvis'][1], J['chest'], J['neck'][1]; one = lambda b: np.eye(W.shape[1])[b]; HEAD = one(4); RX, RZ = (lambda a: Matrix.Rotation(a, 4, 'X')), (lambda a: Matrix.Rotation(a, 4, 'Z'))
    cloth = [co(parts[k]) for k in ('shirt', 'dress') if k in parts]; aw = [fn['wts'](parts[k])[:, 5:11].sum(1) for k in ('shirt', 'dress') if k in parts]; body = np.concatenate([p[w < .35] for p, w in zip(cloth, aw)] + [v[np.unique(np.concatenate([np.array(f) for f in fn['G']['helper-tights']]))][lambda_arm(fn, W)]])
    def surf(px, py, d):
        """Where the clothes are at (px, py), seen from the front (d = -1) or the back (1)."""
        m = body[(np.abs(body[:, 0] - px) < .035) & (np.abs(body[:, 1] - py) < .035)]; return (m[:, 2].min() if d < 0 else m[:, 2].max()) if len(m) else ch[2] + d * .13
    def loop(c, nrm, width, off, col, key, ymin=None, thick=.004, seg=80, tris=260, **g):
        """A strap that goes round the body in a plane: belt, shoulder strap, braces."""
        c, nrm = A(*c), A(*nrm) / np.linalg.norm(nrm); e1 = np.cross(nrm, A(0, 0, 1)); e1 /= np.linalg.norm(e1); e2 = np.cross(nrm, e1); q = body - c; m = np.abs(q @ nrm) < .022; q = q[m]; a, r = np.arctan2(q @ e2, q @ e1), np.hypot(q @ e2, q @ e1); R = np.full(seg, np.nan); th = np.arange(seg) / seg * math.tau
        for k in range(seg): w = np.abs((a - th[k] + math.pi) % math.tau - math.pi) < .09; R[k] = r[w].max() if w.any() else np.nan
        ok = ~np.isnan(R); R = np.interp(th, th[ok], R[ok], period=math.tau)
        for _ in range(3): R = np.maximum(R, (np.roll(R, 1) + np.roll(R, -1)) / 2)
        for _ in range(3): R = (R * 2 + np.roll(R, 1) + np.roll(R, -1)) / 4
        P = c + ((np.cos(th) * (R + off))[:, None] * e1 + (np.sin(th) * (R + off))[:, None] * e2); bm = bmesh.new(); on = P[:, 1] > (ymin if ymin is not None else -9); rows = [[bm.verts.new(p + nrm * s * width) for s in (-.5, 0, .5)] for p in P]
        for k in range(seg):
            if on[k] and on[(k + 1) % seg]: [bm.faces.new((rows[k][i], rows[k][i + 1], rows[(k + 1) % seg][i + 1], rows[(k + 1) % seg][i])) for i in (0, 1)]
        bmesh.ops.delete(bm, geom=[q for q in bm.verts if not q.link_faces], context='VERTS'); o = solid(bm, col, None, key=key, tris=tris, **g); mod(o, 'SOLIDIFY', thickness=thick, offset=0); return P
    def tube(pts, r, col, w, key=None, tris=200, closed=False, **g):
        pts = [A(*p) for p in pts]; bm = bmesh.new()
        for a, b in zip(pts, pts[1:] + (pts[:1] if closed else [])):
            m = Vector(b - a)
            if m.length > 1e-5: bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=r, radius2=r, depth=m.length + r * .8, matrix=Matrix.Translation(Vector((a + b) / 2)) @ m.to_track_quat('Z', 'Y').to_matrix().to_4x4())
        return solid(bm, col, w, key=key, tris=tris, **g)
    def cyl(r, h, at, col, w, rot=None, r2=None, bevel=.004, seg=24, tris=140, **g): bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h); return solid(bm, col, w, bevel=bevel, rot=Matrix.Translation(at) @ (rot or Matrix()), tris=tris, **g)
    def belt(col, buckle, dy=.030, width=.040, key='belt'):
        P = loop((0, pel + dy, J['pelvis'][2]), (0, 1, 0), width, .009, col, key, spec=.35); f = P[np.argmin(P[:, 2])]
        if buckle: box((.052, .040, .010), (0, pel + dy, f[2] - .004), buckle, one(0), r=.003, spec=.9); box((.030, .022, .012), (0, pel + dy, f[2] - .005), col, one(0), r=.002, spec=.3)
    # the neck, measured, for collars that fit it
    q = v[(np.abs(y - nk - .030) < .014) & (arm < .1) & (np.abs(x) < .1)]; nx, nz, cz = np.abs(q[:, 0]).max(), (q[:, 2].max() - q[:, 2].min()) / 2, (q[:, 2].max() + q[:, 2].min()) / 2
    def collar(col, rows, gap=.55, base=-.012, key='collar', **g):
        """rows: (how far out from the neck, how high) from the inside of the collar over its fold to the outer edge."""
        bm = bmesh.new(); th = np.linspace(gap, math.tau - gap, 56); R_ = [[bm.verts.new((math.sin(t) * (nx + e), nk + base + h + .016 * (.5 - .5 * math.cos(t)) - (.010 if i == len(rows) - 1 else 0) * math.exp(-((min(t - gap, math.tau - gap - t)) / .25) ** 2), cz - math.cos(t) * (nz + e))) for t in th] for i, (e, h) in enumerate(rows)]
        [bm.faces.new((R_[i][k], R_[i][k + 1], R_[i + 1][k + 1], R_[i + 1][k])) for i in range(len(rows) - 1) for k in range(55)]; o = solid(bm, col, one(2) * .7 + one(3) * .3, key=key, cloth=True, tris=420, **g); mod(o, 'SUBSURF', levels=1, render_levels=1); mod(o, 'SOLIDIFY', thickness=.004, offset=0)
    FOLD = [(.0, 0), (.0, .030), (.005, .035), (.012, .026), (.022, .002)]
    def glasses(col):
        for d in (-1, 1):
            c = A(d * .0315 * hs, eye[1] - .003 * hs, eye[2] - .027 * hs); r = Matrix.Rotation(-d * .16, 4, 'Y'); tube([c + np.array(r @ Vector((math.copysign(abs(math.cos(t)) ** .75, math.cos(t)) * .0245 * hs, math.copysign(abs(math.sin(t)) ** .8, math.sin(t)) * .0195 * hs, 0))) for t in np.linspace(0, math.tau, 25)[:-1]], .0019, col, HEAD, closed=True, tris=300, spec=.7)
            tube([(d * .055 * hs, eye[1] + .004 * hs, eye[2] - .023 * hs), (d * .069 * hs, eye[1] + .006 * hs, eye[2] - .008 * hs), (d * .076 * hs, eye[1] + .006 * hs, eye[2] + .065 * hs), (d * .077 * hs, eye[1] - .012 * hs, eye[2] + .085 * hs)], .0018, col, HEAD, tris=70, spec=.6)
        tube([(-.0085 * hs, eye[1] + .002 * hs, eye[2] - .031 * hs), (0, eye[1] + .005 * hs, eye[2] - .034 * hs), (.0085 * hs, eye[1] + .002 * hs, eye[2] - .031 * hs)], .0018, col, HEAD, tris=40, spec=.6)
    if K.get('beard'):                                                                         # grown from the skin of the jaw itself, longest at the chin
        B = K['beard']; from human import groups; m = np.array(S['mouth_']); d = (v - m) / hs; ax = np.abs(d[:, 0]); dy = d[:, 1]; kind = B.get('kind', 'full'); hd = W[:, 4] + W[:, 3] > .6; fr = z < eye[2] + (.078 if kind == 'full' else .05) * hs
        lip = (ax / .031) ** 2 + ((dy + .001) / .0135) ** 2 < 1; st = (ax < .036) & (dy > .008) & (dy < .027 - .25 * ax); jaw = (dy < -.010 + np.clip(ax - .034, 0, 1) * 2.2) & (dy < .062) & (dy > -.088); inner = (ax < .03) & (np.abs(dy) < .02) & (d[:, 2] > -.004)
        
        face = lambda px, py: v[hd & (np.abs(x - px) < .007 * hs) & (np.abs(y - py) < .006 * hs), 2].min(); bm = bmesh.new(); rows = []; w_ = {'full': .046, 'goatee': .036, 'stache': .042}[kind]          # the moustache: a roll of hair that follows the upper lip and turns down at its ends
        for t in np.linspace(-1, 1, 33):
            px, py = m[0] + t * w_ * hs, m[1] + (.0165 - .024 * abs(t) ** 2.2) * hs; k = (1 - abs(t) ** 3) ** .5 if abs(t) < 1 else 0; a, b = (.0080 * k + .0016) * hs, (.0065 * k + .0014) * hs; pz = face(px, py) - .001; rows.append([bm.verts.new((px, py + a * math.sin(q) * (1 + .10 * math.sin(t * 40 + q)), pz - b * math.cos(q))) for q in np.linspace(0, math.tau, 13)[:-1]])
        [bm.faces.new((rows[i][j], rows[i][(j + 1) % 12], rows[i + 1][(j + 1) % 12], rows[i + 1][j])) for i in range(32) for j in range(12)]; bm.faces.new(rows[0]); bm.faces.new(rows[-1]); solid(bm, B['col'], HEAD, key='stache', strands=True, spec=.12, tris=380)
    if K.get('beard') and K['beard'].get('kind') != 'stache':
        keep = hd & fr & ~lip & ~inner & ~(dy > .004) & (jaw if kind == 'full' else jaw & (ax < .030)) | (hd & fr & jaw & (kind == 'full') & (ax > .040)); o = mesh_obj('beard', v, faces('body', keep), W, OTHER); mod(o, 'SUBSURF', levels=2, render_levels=2); p = co(o); n = nor(o); e = np.clip(boundary(o) / 5, 0, 1) ** .6; q = (p - m) / hs
        chin = np.exp(-(q[:, 0] / .040) ** 2) * np.clip((-q[:, 1] - .012) / .040, 0, 1); clump = noise(p * A(1, .25, 1), 130, 71); L = B.get('len', .02); p = p + n * (.002 + e * (.0045 + .20 * L + .0045 * clump))[:, None]; p[:, 1] -= e * chin * L * (.75 + .5 * clump); p[:, 2] -= e * chin * L * .25; setco(o, p); parts['beard'] = o; GEAR['beard'] = dict(col=B['col'], strands=True, spec=.12, tris=900)
    if K.get('bun'):
        hv = v[(W[:, 4] > .6) & (y > eye[1])]; c = (0, eye[1] + .035 * hs, hv[:, 2].max() + .012); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=24, radius=.040 * hs)
        for q in bm.verts: a = math.atan2(q.co.y, q.co.x); q.co *= 1 + .07 * math.sin(a * 3 + q.co.z * 90); q.co.z *= .72
        solid(bm, S['haircol'], HEAD, rot=Matrix.Translation(c), key='bun', strands=True, spec=.2, tris=420); cyl(.026 * hs, .010, (c[0], c[1], c[2] - .018), BLACK, HEAD, tris=80)
    back = lambda py, out, px=0: (px, py, surf(px, py, 1) + out)

    if o_ == 'lawyer':                                                                         # pinstripe suit, white blouse, a briefcase strapped across her back
        shell('under', (y > pel + .02) & (y < nk + .030) & (np.abs(x) < .105) & (z < ch[2] - .02) & (arm < .1), .001, .002, 3, col=(.70, .69, .66), cloth=True); GEAR['under']['tris'] = 420; collar((.70, .69, .66), FOLD, .42)
        tube([(math.sin(t) * (nx + .010), nk + .004 + .018 * (.5 - .5 * math.cos(t)), cz - math.cos(t) * (nz + .010)) for t in np.linspace(0, math.tau, 40)[:-1]], .0042, (.78, .74, .66), one(3), closed=True, tris=420, spec=.8)
        q = back(ch[1] - .10, .052); w = one(2) * .7 + one(1) * .3; R = RZ(.10); box((.37, .265, .085), q, LEATHER, w, r=.014, rot=R, spec=.45); box((.374, .11, .092), (q[0], q[1] + .080, q[2]), tuple(c * .8 for c in LEATHER), w, r=.012, rot=R, spec=.45)
        for d in (-1, 1): a = np.array(R @ Vector((d * .105, .020, .048))); box((.030, .044, .010), A(*q) + a, BRASS, w, r=.003, rot=R, spec=1.); a = np.array(R @ Vector((d * .105, .085, .047))); box((.022, .10, .006), A(*q) + a, tuple(c * .55 for c in LEATHER), w, r=.002, rot=R, spec=.4)
        h = A(*q) + np.array(R @ Vector((0, .132, 0))); tube([h + A(-.05, 0, 0), h + A(-.045, .024, 0), h + A(.045, .024, 0), h + A(.05, 0, 0)], .007, tuple(c * .6 for c in LEATHER), w, tris=120, spec=.4)
        for d in (-1, 1): loop((d * .095, ch[1] - .06, ch[2]), (1, d * -.12, 0), .026, .012, tuple(c * .7 for c in LEATHER), f'strap{d}', ymin=ch[1] - .17, spec=.35, tris=200)
        box((.030, .010, .004), (-.085, ch[1] + .045, surf(-.085, ch[1] + .045, -1) - .004), BRASS, one(2), r=.002, spec=1.)
    elif o_ == 'teacher':                                                                      # cardigan with elbow patches, glasses, a pencil behind the ear, a satchel of books
        shell('under', (y > pel + .0) & (y < nk + .030) & (np.abs(x) < .110) & (z < ch[2] - .02) & (arm < .1), .001, .002, 3, col=(.46, .55, .62), cloth=True); GEAR['under']['tris'] = 420; collar((.46, .55, .62), FOLD, .40); glasses((.09, .045, .025)); belt(LEATHER, BRASS)
        tube([(.070 * hs, eye[1] + .018 * hs, eye[2] - .025 * hs), (.083 * hs, eye[1] + .014 * hs, eye[2] + .105 * hs)], .0036, (.72, .50, .06), HEAD, tris=60, spec=.4)
        yb = ch[1] - .13; zf = min(surf(0, yb, -1), surf(0, yb + .05, -1)) - .010
        for d in (-1, 1): tube([(d * .050, nk + .010, cz + .01), (d * .066, nk - .035, surf(d * .066, nk - .045, -1) - .008)] + [(d * .066 * (1 - t), nk - .035 + (yb + .045 - nk + .035) * t, surf(d * .066 * (1 - t), nk - .035 + (yb + .045 - nk + .035) * t, -1) - .008) for t in np.linspace(.2, 1, 6)], .0032, (.10, .16, .34), one(2), tris=150)
        box((.060, .084, .004), (0, yb, zf), (.72, .71, .67), one(2), r=.001, spec=.6); box((.024, .030, .006), (-.012, yb + .012, zf - .001), (.40, .27, .20), one(2), r=.001); box((.050, .012, .006), (0, yb + .034, zf - .001), (.10, .16, .34), one(2), r=.001); box((.040, .005, .006), (0, yb - .020, zf - .001), (.2, .2, .2), one(2), r=.001)
        P = loop((0, ch[1] - .06, ch[2]), (.62, .78, 0), .036, .012, tuple(c * .8 for c in LEATHER), 'strapx', spec=.3, tris=320); s = P[np.argmin(P[:, 0] * 0 + P[:, 1])]; sd = np.sign(s[0]); hx = np.abs(body[np.abs(body[:, 1] - pel) < .05, 0]).max(); w = one(0); q = A(sd * (hx + .050), pel - .035, J['pelvis'][2] + .015)
        box((.090, .235, .300), q, (.26, .20, .115), w, r=.018, cloth=True); box((.100, .125, .306), q + A(sd * .006, .062, 0), (.20, .145, .080), w, r=.016, cloth=True)
        for d in (-1, 1): box((.010, .115, .026), q + A(sd * .058, .010, d * .085), LEATHER, w, r=.003, spec=.4); box((.012, .024, .032), q + A(sd * .060, -.022, d * .085), BRASS, w, r=.002, spec=1.)
        for k, c in enumerate(((.34, .06, .05), (.08, .20, .30), (.42, .36, .16))): box((.020, .10, .22 - .02 * k), q + A((k - 1) * .024, .110 + .012 * k, .01 * k), c, w, r=.003)
    elif o_ == 'bouncer':                                                                      # tight black T-shirt, an earpiece on a coil, a radio on his belt
        belt((.040, .036, .034), STEEL); e = v[(W[:, 4] > .6) & (np.abs(y - eye[1]) < .02 * hs) & (x > 0)]; ex = e[:, 0].max(); ez = eye[2] + .088 * hs; bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=.009, matrix=Matrix.Translation((ex - .006, eye[1] - .012 * hs, ez - .012))); solid(bm, BLACK, HEAD, tris=90, spec=.5)
        a = [A(ex - .004, eye[1] - .012 * hs, ez), A(ex - .002, eye[1] + .018 * hs, ez + .018), A(ex - .012, eye[1] - .030 * hs, ez + .034), A(nx + .008, nk + .035, cz + .035), A(nx + .020, nk - .022, cz + .060)]; pts = [a[i] + (a[i + 1] - a[i]) * t for i in range(4) for t in np.linspace(0, 1, 14)[:-1]]; tube([p + A(.0035 * math.sin(i * 1.9), 0, .0035 * math.cos(i * 1.9)) for i, p in enumerate(pts)], .0019, (.55, .54, .50), one(3) * .6 + one(4) * .4, tris=420, spec=.4)
        hx = np.abs(body[np.abs(body[:, 1] - pel - .02) < .04, 0]).max(); box((.034, .115, .058), (hx + .024, pel - .005, J['pelvis'][2] + .015), BLACK, one(0), r=.008, spec=.35); cyl(.0055, .10, (hx + .024, pel + .10, J['pelvis'][2] + .032), BLACK, one(0), rot=RX(math.pi / 2), tris=40, bevel=0); box((.040, .012, .040), (hx + .024, pel + .028, J['pelvis'][2] + .013), (.16, .16, .17), one(0), r=.003)
        cyl(.024, .085, (-hx - .026, pel - .010, J['pelvis'][2] - .01), (.035, .035, .038), one(0), rot=RX(math.pi / 2), tris=120, spec=.6)
    elif o_ == 'fireman':                                                                      # turnout coat, helmet, a radio and an angled torch on his chest
        collar((.36, .27, .14), [(.010, -.02), (.018, .030), (.026, .062), (.032, .064), (.030, .020)], .50, key='collar'); yb = ch[1] - .02
        belt((.05, .05, .052), None, dy=.055, width=.050); box((.060, .055, .016), (0, pel + .055, surf(0, pel + .055, -1) - .016), STEEL, one(0), r=.004, spec=1.)
        for i, y0 in enumerate((ch[1] + .045, ch[1] - .05, pel + .135)): box((.060, .022, .012), (.004, y0, surf(0, y0, -1) - .007), STEEL, one(2) if i < 2 else one(1), r=.003, spec=1.); box((.022, .032, .016), (-.012, y0, surf(0, y0, -1) - .009), (.30, .30, .31), one(2) if i < 2 else one(1), r=.003, spec=1.)
        q = (-.105, yb + .035, surf(-.105, yb + .035, -1) - .020); box((.052, .115, .036), q, BLACK, one(2), r=.008, spec=.35); cyl(.0055, .13, (q[0] - .014, q[1] + .115, q[2] + .004), BLACK, one(2), rot=RX(math.pi / 2), tris=40, bevel=0); box((.036, .030, .006), (q[0], q[1] + .02, q[2] - .019), (.20, .20, .21), one(2), r=.002)
        q = A(.105, yb + .040, surf(.105, yb + .040, -1) - .022); cyl(.017, .13, q, (.60, .42, .03), one(2), rot=RX(math.pi / 2), tris=150, spec=.4); cyl(.022, .040, q + A(0, .068, -.014), (.60, .42, .03), one(2), tris=150, spec=.4); cyl(.018, .006, q + A(0, .068, -.036), (.75, .78, .78), one(2), tris=60, spec=1.)
    elif o_ == 'lumberjack':                                                                   # checked shirt, braces, jeans, a felling axe down his back
        collar((.30, .030, .026), FOLD, .42); belt((.13, .065, .030), BRASS)
        for d in (-1, 1): loop((d * .088, ch[1] - .06, ch[2]), (1, d * -.05, 0), .034, .010, (.12, .070, .036), f'brace{d}', ymin=pel + .035, spec=.25, tris=300); box((.030, .040, .008), (d * .088, pel + .075, surf(d * .088, pel + .075, -1) - .012), BRASS, one(0) * .5 + one(1) * .5, r=.003, spec=1.)
        w = one(2) * .75 + one(1) * .25; zb = max(surf(0, ch[1], 1), surf(.1, ch[1] + .05, 1), surf(-.1, ch[1] - .15, 1)) + .036; M = Matrix.Translation((.0, ch[1] - .10, zb)) @ RZ(-.50)
        bm = bmesh.new(); rows = []
        for i in range(29):
            t = i / 28; yy = -.40 + .80 * t; bend = .014 * math.sin(t * math.tau * .9); a, b = (.017 + .012 * max(0, 1 - t / .10), .011 + .004 * max(0, 1 - t / .12)); rows.append([bm.verts.new((bend + math.cos(q) * a, yy, math.sin(q) * b)) for q in np.linspace(0, math.tau, 13)[:-1]])
        [bm.faces.new((rows[i][k], rows[i][(k + 1) % 12], rows[i + 1][(k + 1) % 12], rows[i + 1][k])) for i in range(28) for k in range(12)]; bm.faces.new(rows[0]); bm.faces.new(rows[-1]); solid(bm, (.46, .29, .13), w, rot=M, key='haft', strands=True, spec=.3, tris=420)
        out = [(-.050, .030), (-.050, -.030), (.020, -.026), (.080, -.044), (.150, -.078), (.166, 0), (.150, .070), (.080, .040), (.020, .030)]; th = [.017, .017, .017, .010, .0014, .0014, .0014, .010, .017]; bm = bmesh.new(); f = [[bm.verts.new((a, .345 + b, s * t)) for (a, b), t in zip(out, th)] for s in (-1, 1)]; c = [bm.verts.new((.02, .345, s * .019)) for s in (-1, 1)]; N = len(out)
        for i in range(N): [bm.faces.new((c[s], f[s][i], f[s][(i + 1) % N])) for s in (0, 1)]; bm.faces.new((f[0][i], f[1][i], f[1][(i + 1) % N], f[0][(i + 1) % N]))
        solid(bm, (.30, .31, .32), w, rot=M, key='axe', spec=1., tris=180); h = np.array(M @ Vector((0, .02, 0))); box((.060, .034, .046), h, LEATHER, w, r=.008, rot=RZ(-.50), spec=.3); h = np.array(M @ Vector((0, -.20, 0))); box((.060, .034, .046), h, LEATHER, w, r=.008, rot=RZ(-.50), spec=.3)
    elif o_ == 'drifter':                                                                      # everything he owns: two layers under an old overcoat, a rope for a belt, a pack with a bedroll and a tin mug
        shell('under', (y > pel - .02) & (y < nk + .030) & (np.abs(x) < .17) & (z < ch[2] + .03) & (arm < .3), .004, .002, 3, col=(.21, .22, .235), knitv=True); GEAR['under']['tris'] = 420; P = loop((0, pel + .070, J['pelvis'][2]), (0, 1, 0), .016, .012, (.36, .28, .16), 'rope', thick=.014, spec=.05, strands=True); f = P[np.argmin(P[:, 2])]
        for d in (-1, 1): tube([(d * .008, pel + .070, f[2] - .010), (d * .020, pel + .010, f[2] - .014), (d * .026, pel - .070, f[2] - .010)], .0065, (.36, .28, .16), one(0), tris=90)
        q = back(ch[1] - .10, .080); w = one(2) * .7 + one(1) * .3; c1, c2 = (.125, .135, .090), (.095, .100, .068); box((.300, .40, .150), q, c1, w, r=.045, cloth=True); box((.220, .17, .060), (q[0], q[1] - .075, q[2] + .090), c2, w, r=.022, cloth=True); box((.280, .085, .165), (q[0], q[1] + .185, q[2] + .004), c2, w, r=.035, cloth=True); box((.075, .070, .008), (.055, q[1] + .070, q[2] + .078), (.24, .12, .075), w, r=.002, rot=RZ(.12), cloth=True)
        for d in (-1, 1): box((.022, .40, .010), (d * .085, q[1], q[2] + .078), LEATHER, w, r=.002); loop((d * .098, ch[1] - .06, ch[2]), (1, d * -.10, 0), .044, .016, c2, f'strap{d}', ymin=ch[1] - .18, cloth=True, tris=220)
        cyl(.070, .40, (0, q[1] + .285, q[2] + .005), (.24, .105, .075), w, rot=Matrix.Rotation(math.pi / 2, 4, 'Y'), bevel=.018, seg=32, tris=300, cloth=True); [cyl(.074, .018, (d * .11, q[1] + .285, q[2] + .005), LEATHER, w, rot=Matrix.Rotation(math.pi / 2, 4, 'Y'), seg=28, tris=110) for d in (-1, 1)]
        m = A(-.185, q[1] - .10, q[2] + .02); cyl(.036, .075, m, (.40, .41, .42), w, rot=RX(math.pi / 2), r2=.036, tris=200, spec=1.); tube([m + A(-.036, .022, 0), m + A(-.062, .016, 0), m + A(-.062, -.016, 0), m + A(-.036, -.022, 0)], .0042, (.40, .41, .42), w, tris=90, spec=1.)

def lambda_arm(fn, W): t = np.unique(np.concatenate([np.array(f) for f in fn['G']['helper-tights']])); return W[t, 5:11].sum(1) < .35

_txt = {}
def text(s, u, w, h):
    """1 where the word is printed. u, h: metres from its middle to the right and up; w: how wide the word is."""
    if s not in _txt:
        from PIL import Image, ImageDraw, ImageFont
        f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 160); b = f.getbbox(s); im = Image.new('L', (b[2] - b[0], b[3] - b[1])); ImageDraw.Draw(im).text((-b[0], -b[1]), s, font=f, fill=255); _txt[s] = np.array(im) / 255
    T = _txt[s]; k = T.shape[1] / w; i, j = np.round(T.shape[0] / 2 - h * k).astype(int), np.round(T.shape[1] / 2 + u * k).astype(int); ok = (i >= 0) & (i < T.shape[0]) & (j >= 0) & (j < T.shape[1]); o = np.zeros(len(u)); o[ok] = T[i[ok], j[ok]]; return o

def paint(S, key, p, c, spec, disp, J, crotch, along, noise, fbm, sst, lerp):
    """Cloth: c comes in as light and shade only and leaves in colour."""
    o_ = S['kit']['outfit']; N = len(p); g = c.mean(1)[:, None]; ch, pel, nk = J['chest'], J['pelvis'][1], J['neck'][1]; x, y, z = p.T; front = z < ch[2]; col = lambda *a: g * A(*a); put = lambda c, k, a: lerp(c, col(*a), np.asarray(k, float))
    sl = (np.abs(x) > abs(J['uaL'][0]) + .015) & (key == 'shirt'); aT = np.where(x > 0, along(p, 'uaR', 'haR'), along(p, 'uaL', 'haL')); L = np.linalg.norm(J['haL'] - J['uaL']); hip = np.where(x > 0, J['thR'][0], J['thL'][0])
    u = np.where(sl, z - J['uaL'][2], np.arctan2(x, -(z - ch[2])) * .17) if key != 'pants' else np.arctan2(x - hip, -(z - J['thL'][2])) * .075; h = np.where(sl, aT * L, y); pants = key == 'pants'
    denim = lambda a: a * (.92 + .16 * noise(p * A(1, .12, 1), 520, 61))[:, None] * (1 + .55 * sst(.5, .75, fbm(p, 6, 2, 83)) * (y > J['caL'][1] - .1))[:, None]
    if o_ == 'lawyer':
        c = col(.082, .088, .118); line = np.abs(u % .020 - .010) < .0008; c = put(c, line * .75, (.36, .37, .40)); y0 = pel + .10
        if key == 'shirt':
            t = np.clip((y - y0) / (nk - y0), 0, 1); a = np.abs(x); e = .010 + .062 * sst(y0, nk, y); lw = .046 * np.sin(np.clip(t, .04, 1) * 2.5); lap = front & (y > y0) & (a < e + lw) & ~sl; notch = lap & (np.abs(y - nk + .085 - .35 * (a - .06)) < .003); edge = front & (y > y0) & ~sl & (np.abs(a - e - lw) < .0022); c = np.where(lap[:, None], c * 1.22, c); c = np.where((edge | notch)[:, None], c * .4, c); disp += .0045 * lap
        b = front & (np.hypot(x - .012, y - y0 + .010) < .010); c = np.where(b[:, None], .035, c); disp += .004 * b; spec += .5 * b
        if key == 'dress': pk = (np.abs(np.abs(x) - .115) < .062) & front & (np.abs(y - pel - .005 - .1 * np.abs(x)) < .011); c = np.where(pk[:, None], c * .72, c); disp += .003 * pk
        if pants: cr = np.abs(x - hip) < .0025; c = np.where((cr & front)[:, None], c * 1.5, c)
    elif o_ == 'teacher':
        if pants: c = col(.34, .27, .185); cr = (np.abs(x - hip) < .002) & front; c = np.where(cr[:, None], c * 1.25, c)
        else:
            c = col(.42, .255, .050) * (.9 + .16 * np.sin(u * 900) * (np.sin(h * 700) * .4 + .6))[:, None]; disp += .0007 * np.sin(u * 900); rib = (sl & (aT > .82)) | ((y < crotch + .115) & ~sl); c = np.where(rib[:, None], c * (.72 + .2 * (np.sin(u * 700) > 0))[:, None], c); e = .012 + .060 * sst(pel + .06, nk, y); band = front & ~sl & (np.abs(np.abs(x) - e - .012) < .013); c = np.where(band[:, None], c * .78, c); disp += .002 * band
            b = front & (np.hypot(x - e - .012, (y - pel) % .085 - .042) < .0075) & (y < ch[1]) & ~sl; c = np.where(b[:, None], A(.16, .085, .04), c); disp += .003 * b; el = np.minimum(np.linalg.norm((p - J['laL'] - A(0, 0, .04)) * A(1, .75, 1), axis=1), np.linalg.norm((p - J['laR'] - A(0, 0, .04)) * A(1, .75, 1), axis=1)); k = sl & (el < .066) & (z > J['laL'][2]); c = np.where(k[:, None], col(.17, .085, .045), c); c = np.where((sl & (np.abs(el - .061) < .002) & (z > J['laL'][2]))[:, None], c * 1.8, c); disp += .002 * k
            pk = front & (np.abs(np.abs(x) - .105) < .050) & (np.abs(y - pel - .055) < .009); c = np.where(pk[:, None], c * .7, c); disp += .002 * pk
    elif o_ == 'bouncer':
        if pants: c = denim(col(.060, .064, .078))
        else:
            c = col(.036, .036, .040); hem = (sl & (aT > .355)) | (~sl & (y < crotch + .075)); c = np.where(hem[:, None], c * .8, c); k = ~front & ~sl; big = text('SECURITY', x, .30, y - ch[1] - .035) * k; sm = text('SECURITY', -(x + .078), .105, y - ch[1] - .030) * (front & ~sl); w = np.maximum(big, sm) * sst(.22, .36, fbm(p, 55, 3, 93)); c = lerp(c, A(.66, .65, .61) * np.clip(g, .6, 1.2), w); disp += .0006 * w
    elif o_ == 'fireman':
        c = col(.385, .285, .150); st = np.zeros(N)
        def tape(at, w=.026): nonlocal c, spec, disp; q = np.abs(at) / w; k = q < 1; s = q < .42; c = np.where(k[:, None], g * A(.62, .62, .05), c); c = np.where(s[:, None], g * A(.66, .67, .66), c); spec = np.where(s, spec + .75, spec); disp += .0016 * k
        if pants: tape(y - J['ftL'][1] - .20); kn = np.minimum(np.linalg.norm(p - J['caL'], axis=1), np.linalg.norm(p - J['caR'], axis=1)); k = (kn < .092) & (z < J['caL'][2]); c = np.where(k[:, None], g * A(.055, .052, .050), c); disp += .004 * k
        else:
            tape(np.where(sl, 9, y - ch[1] + .005)); tape(np.where(sl, (aT - .80) * L, 9)); tape(np.where(sl, (aT - .42) * L, 9)); tape(np.where(sl, 9, y - crotch + S['jacket']['len'] - .055)); k = ~front & ~sl; w = text('RESCUE', x, .27, y - ch[1] - .085) * k; c = lerp(c, g * A(.66, .66, .08), w); spec += .5 * w
            pl = front & ~sl & (np.abs(x - .004) < .034); c = np.where(pl[:, None], c * .88, c); c = np.where((front & ~sl & (np.abs(np.abs(x - .004) - .034) < .002))[:, None], c * .5, c); pk = front & (np.abs(np.abs(x) - .125) < .068) & (np.abs(y - pel + .055) < .070) & (key == 'dress'); c = np.where(pk[:, None], c * .9, c); disp += .008 * pk; fl = pk & (y > pel - .025); c = np.where(fl[:, None], c * .82, c)
        soot = sst(.48, .72, fbm(p, 5, 4, 88)); c = c * (1 - .55 * soot)[:, None]
    elif o_ == 'lumberjack':
        if pants: c = denim(col(.105, .150, .235)); kn = np.minimum(np.linalg.norm(p - J['caL'], axis=1), np.linalg.norm(p - J['caR'], axis=1)); c = lerp(c, c * 1.7, .7 * (1 - sst(.03, .11, kn)) * (z < J['caL'][2])); cu = y < J['ftL'][1] + S['pants'].get('hem', .03) + .055; c = np.where(cu[:, None], c * 1.55, c); disp += .004 * cu
        else:
            q = .044; a, b = (u / q) % 2 < 1, (h / q) % 2 < 1; tw = .85 + .3 * (((u + h) / .0022) % 1 < .5); c = np.where((a & b)[:, None], col(.022, .018, .020), np.where((a | b)[:, None], col(.185, .020, .020) * tw[:, None], col(.44, .042, .036))); pl = front & ~sl & (np.abs(x) < .017); e = front & ~sl & (np.abs(np.abs(x) - .017) < .0016); c = np.where(e[:, None], c * .4, c); disp += .002 * pl; bt = pl & (np.hypot(x, (y % .080) - .040) < .0058); c = np.where(bt[:, None], .55, c); disp += .002 * bt
            pk = front & (np.abs(np.abs(x) - .092) < .048) & (np.abs(y - ch[1] - .005) < .055) & ~sl; e = pk & ((np.abs(np.abs(np.abs(x) - .092) - .045) < .0018) | (np.abs(y - ch[1] - .028) < .0018) | (y < ch[1] - .047)); c = np.where(e[:, None], c * .4, c); disp += .0022 * pk; cu = sl & (aT > .86); c = np.where((sl & (np.abs(aT - .86) < .005))[:, None], c * .4, c); disp += .002 * cu
    elif o_ == 'drifter':
        if pants: c = col(.150, .130, .100)
        else:
            c = col(.150, .118, .085) * (.86 + .28 * (((u + h * .6) / .006) % 1 < .5) * noise(p, 90, 62))[:, None]; y0 = pel + .09; e = .020 + .085 * sst(y0, nk, y); lap = front & (y > y0) & ~sl & (np.abs(x) < e + .050) & (key == 'shirt'); c = np.where(lap[:, None], c * .82, c); c = np.where((front & (y > y0) & ~sl & (np.abs(np.abs(x) - e - .050) < .003))[:, None], c * .45, c); disp += .004 * lap
        for q, r, a in (((.10, J['caL'][1] + .10, -1), .062, (.20, .06, .045)), ((-.13, J['caL'][1] - .02, -1), .052, (.10, .13, .18)), ((-.30, ch[1] - .06, 0), .060, (.22, .17, .08)), ((.12, pel - .02, 1), .070, (.11, .14, .09))):      # patches sewn on with thick thread
            f = np.ones(N, bool) if q[2] == 0 else front if q[2] < 0 else ~front; d = np.maximum(np.abs(x - q[0] + .2 * (y - q[1])), np.abs(y - q[1] - .2 * (x - q[0]))) / r; k = f & (d < 1); s = f & (np.abs(d - .90) < .035) & (((x + y) / .012) % 1 < .55); c = np.where(k[:, None], col(*a) * 1.1, c); c = np.where(s[:, None], A(.42, .38, .28), c); disp += .0022 * k
        gr = sst(.40, .70, fbm(p, 6, 4, 89)); c = lerp(c, c * A(.42, .37, .32), .85 * gr)
    return c, spec, disp
