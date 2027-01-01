"""Pushes a finished MakeHuman body further than its sliders go: necks drawn out, bellies and fists blown up, forearms grown into shields.
Everything works on positions (not vertex groups), so clothes, hair, eyes and the joint markers that travel with the body are carried along."""
import numpy as np

def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def unit(a): return a / np.linalg.norm(a)
V = lambda *a: np.array(a, float)

def _arm(v, J, S):
    """How far along the arm each point is (0 shoulder, 1 elbow, 2 wrist, more = hand), its foot on the axis, and how surely it belongs to this arm."""
    a, b, c = J['ua' + S], J['la' + S], J['ha' + S]; side = np.sign(a[0]); T = np.full(len(v), -1.0); F = v.copy(); D = np.full(len(v), 9.0)
    for k, (p, q) in enumerate(((a, b), (b, c))):
        d = q - p; t = ((v - p) @ d) / (d @ d); hi = 1 if k == 0 else 9; tc = np.clip(t, 0, hi); f = p + tc[:, None] * d; r = np.linalg.norm(v - f, axis=1); hit = r < D; T = np.where(hit, k + tc, T); F = np.where(hit[:, None], f, F); D = np.where(hit, r, D)
    m = (v[:, 0] * side > abs(a[0]) * 0.86) * (1 - sst(0.17, 0.26, D)) * sst(0.0, 0.22, T); return T, F, m
def arm(v, J, S, upper=1., fore=1., hand=1., reach=1.):
    """Thickness of the upper arm and forearm, size of the hand, and how much longer the fingers are."""
    T, F, m = _arm(v, J, S); k = np.interp(T, [0, .3, .9, 1.15, 1.8, 2.0], [1, upper, upper, fore, fore, (fore + hand) / 2]); o = np.where((T <= 2.0)[:, None], F + (v - F) * k[:, None], v)
    c = J['ha' + S]; ax = unit(J['ha' + S] - J['la' + S]); r = v - c; al = r @ ax; w = sst(1.92, 2.08, T); h = c + (r - al[:, None] * ax) * hand + (al * hand * reach)[:, None] * ax
    o = o * (1 - w)[:, None] + h * w[:, None]; return v + (o - v) * m[:, None]
def longer(v, J, S, upper=0., fore=0.):
    T, F, m = _arm(v, J, S); a, b, c = J['ua' + S], J['la' + S], J['ha' + S]; return v + m[:, None] * (np.clip(T, 0, 1)[:, None] * unit(b - a) * upper + np.clip(T - 1, 0, 1)[:, None] * unit(c - b) * fore)
def leg(v, J, S, k):
    a, b, c = J['th' + S], J['ca' + S], J['ft' + S]; o = v.copy(); side = np.sign(a[0])
    for p, q in ((a, b), (b, c)): d = q - p; t = ((v - p) @ d) / (d @ d); on = (t > 0) & (t <= 1) & (v[:, 0] * side > 0) & (np.linalg.norm(v - p - np.clip(t, 0, 1)[:, None] * d, axis=1) < .24); f = p + t[:, None] * d; w = sst(.10, .35, t) if p is a else 1 - sst(.80, 1.0, t); o = np.where(on[:, None], f + (v - f) * (1 + (k - 1) * w)[:, None], o)
    return o
def joint(v, J, S, a, b, k, up, half):
    """Thicken one joint only: k times as thick round b, on the limb that comes down from a; `up` = how far above the joint it is thickest, `half` = how far it reaches along the limb."""
    p, c = J[a + S], J[b + S]; d = unit(c - p); r = v - c; al = r @ d; ax = c + al[:, None] * d; rad = np.linalg.norm(v - ax, axis=1); near = (v[:, 0] * np.sign(c[0]) > 0) * (1 - sst(.13, .19, rad)); w = np.exp(-(np.abs(al + up) / half) ** 2.6) * near
    return ax + (v - ax) * (1 + (k - 1) * w)[:, None]
def limb(v, J, S, chain, prof, even=.4, grow=(0., 0.), end=1.):
    """Give a whole limb one thickness curve from root to tip instead of thickening it piece by piece.
    chain: its three joints and its three bones; prof: [(0 root .. 1 middle joint .. 2 end, radius in metres)...]; even: how much of the lumpiness between the muscles is ironed out (0-1);
    grow: metres added to each of the two lengths; end: size of the hand or foot, scaled about the last joint. Membership comes from the skeleton's own weights, so it is as sure of a thick limb as of a thin one."""
    from infected import bone_weights
    (ja, jb, jc), bones = chain; a, b, c = J[ja + S], J[jb + S], J[jc + S]; W = bone_weights(len(v)); side = np.sign(b[0]); T = np.zeros(len(v)); F = v.copy(); D = np.full(len(v), 1e9)
    for k, (p, q) in enumerate(((a, b), (b, c))):
        d = q - p; t = ((v - p) @ d) / (d @ d); tc = np.clip(t, -9 if k == 0 else 0, 1 if k == 0 else 9); f = p + tc[:, None] * d; r = np.linalg.norm(v - f, axis=1); hit = r < D; T = np.where(hit, k + tc, T); F = np.where(hit[:, None], f, F); D = np.where(hit, r, D)
    w = W[:, bones].sum(1) * (v[:, 0] * side > 0); known = W.sum(1) > .5; m = np.where(known, sst(.12, .80, w), (v[:, 0] * side > .02) * (D < .42) * sst(-.02, .10, T))
    u1, u2 = unit(b - a), unit(c - b); shift = np.clip(T, 0, 1)[:, None] * u1 * grow[0] + np.clip(T - 1, 0, 1)[:, None] * u2 * grow[1]
    bins = np.arange(-.2, 2.05, .05); on = known & (w > .9) & (T < 2.02); mean = np.array([np.nan if (q := on & (np.abs(T - x) < .07)).sum() < 6 else D[q].mean() for x in bins]); ok = ~np.isnan(mean); mean = np.interp(bins, bins[ok], mean[ok]); mean = np.convolve(np.pad(mean, 2, 'edge'), np.ones(5) / 5, 'valid')
    want = np.interp(T, *zip(*prof)); k = want / np.interp(T, bins, mean); rad = D * k; rad = rad + (want - rad) * even; body = F + shift + (v - F) * (rad / np.maximum(D, 1e-6))[:, None]
    tip = c + u1 * grow[0] + u2 * grow[1] + (v - c) * end; e = sst(1.90, 2.12, T)[:, None]; return v + (body * (1 - e) + tip * e - v) * m[:, None]
def trunk(v, J, front, wide, even=.6):
    """One clean line down the front of the trunk and one down its sides: front / wide = [(height, metres from the spine's plane)...], even = how much of the bulging between is ironed flat."""
    from infected import bone_weights
    W = bone_weights(len(v)); known = W.sum(1) > .5; lo, hi = front[0][0], front[-1][0]; y = v[:, 1]; z0 = J['spine'][2]
    t = np.where(known, sst(.25, .85, W[:, [0, 1, 2]].sum(1)), sst(.0, .1, .62 - np.abs(v[:, 0]))) * sst(lo - .10, lo + .06, y) * (1 - sst(hi - .06, hi + .10, y)); on = known & (W[:, [0, 1, 2]].sum(1) > .6)
    bins = np.arange(lo - .2, hi + .2, .05); cf = np.array([np.nan if (q := on & (np.abs(y - b) < .06)).sum() < 8 else np.percentile(z0 - v[q, 2], 97) for b in bins]); cw = np.array([np.nan if (q := on & (np.abs(y - b) < .06)).sum() < 8 else np.percentile(np.abs(v[q, 0]), 97) for b in bins])
    fill = lambda a: np.interp(bins, bins[~np.isnan(a)], a[~np.isnan(a)]); cf, cw = fill(cf), fill(cw); o = v.copy()
    kx = np.interp(y, *zip(*wide)) / np.interp(y, bins, cw); o[:, 0] = v[:, 0] * (1 + (kx - 1) * t)
    d = z0 - v[:, 2]; want = np.interp(y, *zip(*front)); d1 = d * want / np.interp(y, bins, cf); half = np.interp(y, *zip(*wide)); dome = want * np.sqrt(np.clip(1 - (o[:, 0] / (half * 1.06)) ** 2, 0, 1)) ** .55; d1 = np.where(d > 0, d1 + (np.maximum(dome, .0) - d1) * even * sst(.35, .75, d / np.maximum(np.interp(y, bins, cf), .01)), d)
    o[:, 2] = z0 - (d + (d1 - d) * t); return o
ARM_, LEG_ = {'L': (('ua', 'la', 'ha'), [5, 6, 7]), 'R': (('ua', 'la', 'ha'), [8, 9, 10])}, {'L': (('th', 'ca', 'ft'), [11, 12, 13]), 'R': (('th', 'ca', 'ft'), [14, 15, 16])}
def skull(v, J):
    """How surely each point belongs to the head: 1 the head with its jaw, eyes and teeth, in between on the neck, 0 the body."""
    from infected import bone_weights
    W = bone_weights(len(v)); known = W.sum(1) > .5; return np.where(known, np.clip(W[:, 4] + .45 * W[:, 3], 0, 1), sst(J['neck'][1] + .02, J['neck'][1] + .09, v[:, 1]) * (np.abs(v[:, 0]) < .26))
def squat(v, J, k):
    """Shorter legs under the same body."""
    y = J['pelvis'][1]; o = v.copy(); o[:, 1] = np.where(v[:, 1] < y, v[:, 1] * k, v[:, 1] - y * (1 - k)); return o
def neck(v, J, dy, fwd=0., thin=1.):
    m = sst(J['neck'][1] - .04, J['head'][1] + .01, v[:, 1]) * (1 - sst(.15, .24, np.abs(v[:, 0]))); o = v + m[:, None] * V(0, dy, -fwd)
    if thin != 1: k = 1 + (thin - 1) * np.exp(-((v[:, 1] - (J['neck'][1] * .45 + J['head'][1] * .55)) / .045) ** 2) * (1 - sst(.10, .16, np.abs(v[:, 0]))); c = (J['neck'] + J['head']) / 2; o[:, 0] *= k; o[:, 2] = o[:, 2] + (v[:, 2] - c[2]) * (k - 1)
    return o
def head(v, J, k): m = sst(J['neck'][1] + .01, J['head'][1] + .02, v[:, 1]) * (1 - sst(.16, .24, np.abs(v[:, 0]))); return v + (J['head'] + (v - J['head']) * k - v) * m[:, None]
def swell(v, J, c, r, amp, push=(1, 1, 1), arms=False):
    """Blow the skin outwards round a point."""
    d = (v - c) / np.array(r); g = np.exp(-(d ** 2).sum(1)); n = v - c; n = n / np.maximum(np.linalg.norm(n, axis=1), 1e-6)[:, None]
    if not arms: g = g * (1 - np.maximum(_arm(v, J, 'L')[2] * sst(.25, .5, _arm(v, J, 'L')[0]), _arm(v, J, 'R')[2] * sst(.25, .5, _arm(v, J, 'R')[0])))
    return v + (amp * g)[:, None] * n * np.array(push)

SHIELD = 0.47            # half the width of a Vanguard's forearm
def shield_uv(p, J, S):
    """Along the forearm (0 elbow, 1 wrist), across it, and out of its face (the back of the arm)."""
    a, b = J['la' + S], J['ha' + S]; L = np.linalg.norm(b - a); ax = (b - a) / L; n = V(0, 0, 1) - ax * ax[2]; n = unit(n); u = np.cross(ax, n); r = p - a; return (r @ ax) / L, r @ u, r @ n, (a, ax, u, n, L)
def shields(v, J):
    for S in 'LR':
        t, U, N, (a, ax, u, n, L) = shield_uv(v, J, S); T, F, m = _arm(v, J, S); m = m * sst(-.10, .10, t); rad = np.maximum(np.hypot(U, N), 1e-5)
        ends = 1 - sst(.985, 1.06, t); edge = SHIELD * np.sqrt(np.clip(1 - ((np.clip(t, -.1, 1.05) - .5) * 1.66 / .90) ** 2, .02, 1)); q = np.clip(np.abs(U) / .056, 0, 1.06); k = 1 + (edge / .056 - 1) * ends * m; U2 = U * np.maximum(k, 1)      # the rim is an oval two thirds longer than the arm
        N2 = N * (1 + .5 * m) + .105 * m * (1 - q ** 2) * ends; t2 = t + m * ends * (t - .5) * .66 * q ** 1.5
        w = np.clip(m * 1.0, 0, 1)[:, None]; new = a + (t2 * L)[:, None] * ax + U2[:, None] * u + N2[:, None] * n; v = v + (new - v) * w
    return v
