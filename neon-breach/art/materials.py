"""World materials with real relief: python3 art/materials.py [name ...] -> client/textures/<name>.{c,d}.webp
.c = colour with cavity shading; .d = surface slope (R, G) and wetness/gloss (B). Every map tiles; sizes in metres match TEX_SCALE in client/textures.js."""
import os, sys
import numpy as np, cv2
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'textures'); N = 2048
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
def rnd(s): return np.random.default_rng(s)
def spec(seed, lo, hi, slope=1.0, ax=1.0, ay=1.0):
    """Tileable noise from filtered white noise. lo..hi = cycles per tile; ax, ay stretch it. Normalised to mean 0, std 1."""
    fy, fx = np.meshgrid(np.fft.fftfreq(N) * N / ay, np.fft.rfftfreq(N) * N / ax, indexing='ij'); f = np.hypot(fx, fy); a = np.where((f >= lo) & (f <= hi), 1 / np.maximum(f, 1) ** slope, 0)
    r = np.fft.irfft2(np.fft.rfft2(rnd(seed).normal(size=(N, N)).astype(np.float32)) * a, s=(N, N)); r -= r.mean(); return (r / r.std()).astype(np.float32)
def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def blur(a, r): k = int(r * 3) | 1; p = k + 1; return cv2.GaussianBlur(cv2.copyMakeBorder(a, p, p, p, p, cv2.BORDER_WRAP), (k * 2 + 1,) * 2, r)[p:-p, p:-p]
def mix(a, b, t): return a + (np.asarray(b, np.float32) - a) * t[..., None]
def flat(c): return np.tile(np.asarray(c, np.float32), (N, N, 1))
def cracks(seed, count, wob=0.02, width=1.6, segs=26, step=0.022):
    """Branching cracks drawn with wrap-around; 1 inside."""
    r = rnd(seed); im = np.zeros((N, N), np.uint8)
    def walk(x, y, a, n, w):
        for i in range(n):
            a += r.normal() * 0.42; x2, y2 = x + np.cos(a) * step, y + np.sin(a) * step
            for ox in (-1, 0, 1):
                for oy in (-1, 0, 1): cv2.line(im, (int((x + ox) * N * 8), int((y + oy) * N * 8)), (int((x2 + ox) * N * 8), int((y2 + oy) * N * 8)), 255, max(1, int(round(w * (1 - i / n * 0.6)))), cv2.LINE_AA, 3)
            x, y = x2 % 1, y2 % 1
            if r.random() < 0.09 and n > 8: walk(x, y, a + r.choice([-1, 1]) * r.uniform(0.6, 1.2), n // 2, w * 0.7)
    for _ in range(count): walk(r.random(), r.random(), r.random() * 6.28, segs, width)
    return im.astype(np.float32) / 255
def cells(count_x, count_y, offset=0.5):
    """Running-bond grid: distances to the cell edges (in tiles), cell ids."""
    row = np.floor(yy * count_y); u = xx * count_x + (row % 2) * offset; col = np.floor(u) % count_x; fu, fv = u - np.floor(u), yy * count_y - row
    return np.minimum(fu, 1 - fu) / count_x, np.minimum(fv, 1 - fv) / count_y, (row * count_x + col).astype(int)
def save(name, col, h, gloss, tile, size=N, strength=1.0):
    """h = height in metres."""
    px = tile / N; gx = -(np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px) * strength; gy = -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px) * strength
    cav = np.clip(1 + (h - blur(h, 0.006 / px)) / 0.006 * 0.55, 0.45, 1.12) * np.clip(1 + (h - blur(h, 0.03 / px)) / 0.012 * 0.3, 0.6, 1.08); col = np.clip(col * cav[..., None], 0, 1)
    d = np.stack([np.clip(gx, -1, 1) * 0.5 + 0.5, np.clip(gy, -1, 1) * 0.5 + 0.5, np.clip(gloss, 0, 1)], 2)
    from PIL import Image
    a = (cv2.resize(col.astype(np.float32), (size, size), interpolation=cv2.INTER_AREA) * 255 + 0.5).astype(np.uint8); b = (cv2.resize(d.astype(np.float32), (size, size) if size < N else (N // 2,) * 2, interpolation=cv2.INTER_AREA) * 255 + 0.5).astype(np.uint8)
    os.makedirs(OUT, exist_ok=True); Image.fromarray(a).save(f'{OUT}/{name}.c.webp', quality=76, method=5); Image.fromarray(b).save(f'{OUT}/{name}.d.webp', quality=84, method=5)
    print(f'{name}: {size}px  ' + ' '.join(f'{os.path.getsize(f"{OUT}/{name}.{e}.webp") // 1024}K' for e in 'cd'), flush=True)

def brick():
    T = 2.0; ex, ey, i = cells(9, 26); wob = spec(1, 20, 120) * 0.0011; e = np.minimum(ex, ey) * T + wob * 1.3; r = rnd(2); n = 9 * 26
    body = sst(0.0045, 0.0095, e); tone, hue, depth, tilt = r.normal(size=n)[i], r.random(n)[i], r.normal(size=n)[i], r.normal(size=n)[i]
    grain, big, pit = spec(3, 60, 700, 0.6), spec(4, 1, 8), spec(5, 90, 380, 0.5)
    c = mix(mix(flat((.265, .14, .108)), (.195, .112, .092), sst(.45, .9, hue)), (.34, .205, .15), sst(.82, .97, hue)); c = c * (1 + .15 * tone + .10 * grain + .05 * spec(6, 8, 40))[..., None]; burnt = r.random(n)[i] > .93; c = np.where(burnt[..., None], c * .5, c)
    mort = flat((.29, .275, .25)) * (1 + .12 * grain)[..., None]; c = mix(mort, c, body); soot = sst(.2, 1.7, big + .5 * spec(7, 2, 14, 1, 1, .25)); c *= (1 - .28 * soot)[..., None]
    lime = sst(1.35, 2.3, spec(8, 3, 30, 1, 1, .3) + .3 * grain); c = mix(c, (.5, .48, .44), .4 * lime); chip = sst(1.5, 1.9, spec(9, 12, 90)) * (e < .02); body = body * (1 - .8 * chip)
    h = body * (.0065 + .0009 * depth) + body * tilt * (ey - .02) * .02 + .0007 * grain * body - .0016 * sst(1.4, 2.4, pit) * body + .0006 * grain * (1 - body); save('brick', c, h, .10 + .12 * soot + .04 * grain, T)
def asphalt():
    T = 4.0; g1, g2, big = spec(11, 180, 800, .2), spec(12, 90, 300, .4), spec(13, 1, 6); stone = sst(.7, 1.5, g1); c = flat((.115, .115, .12)) * (1 + .22 * g2 * .6 + .13 * big)[..., None]; c = mix(c, (.27, .265, .255), .55 * stone)
    cr = cracks(14, 7, width=3.2, segs=40); cs = blur(cr, 5); patch = (sst(.0, .004, np.minimum(np.minimum(xx - .58, .93 - xx), np.minimum(yy - .12, .39 - yy)) + .0015 * spec(15, 10, 80))); c = mix(c, c * .62 + .01, patch); seam = np.exp(-(((np.minimum(np.minimum(xx - .58, .93 - xx), np.minimum(yy - .12, .39 - yy)))) / .0018) ** 2); c = mix(c, (.03, .03, .032), .8 * seam)
    oil = sst(1.5, 2.3, spec(16, 2, 10)); c = mix(c, (.045, .042, .04), .6 * oil); c = mix(c, (.03, .03, .03), .9 * np.clip(cr + .45 * cs, 0, 1)); low = -big * .6 - .5 * spec(17, 2, 12); water = sst(.75, 1.15, low); c *= (1 - .52 * water)[..., None]
    h = (.0016 * stone + .0006 * g2) * (1 - water) + .002 * big * .2 - .008 * cr - .002 * cs + .0025 * patch; damp = sst(-.1, .9, low); save('asphalt', c, h, .10 + .22 * damp + .68 * water + .3 * oil, T, strength=.9)
def concrete():
    T = 3.2; g, mid, big = spec(21, 150, 800, .5), spec(22, 10, 80), spec(23, 1, 6); pits = sst(2.1, 2.7, spec(24, 70, 220, .4)); c = flat((.36, .355, .34)) * (1 + .05 * g + .06 * mid + .10 * big)[..., None]
    joint = np.minimum(np.abs(((xx * 2) % 1) - .5), np.abs(((yy * 2 + .5) % 1) - .5)) / 2 * T; j = np.exp(-(joint / .004) ** 2); lip = np.exp(-((joint - .012) / .008) ** 2); ties = np.hypot(((xx * 4) % 1 - .5), ((yy * 4) % 1 - .5)) / 4 * T; hole = 1 - sst(.010, .014, ties)
    run = sst(.4, 2., spec(25, 3, 60, .8, 1, .12)); c = c * (1 - .28 * run)[..., None]; rust = sst(1.7, 2.6, spec(26, 4, 50, .9, 1, .16)); c = mix(c, (.27, .15, .08), .45 * rust); cr = cracks(27, 5, width=2.2, segs=34); spall = sst(1.9, 2.15, spec(28, 3, 26)); c = mix(c, (.26, .245, .225), .75 * spall)
    c = mix(c, (.10, .098, .092), .8 * np.clip(j + hole + pits * .8 + cr, 0, 1)); h = .0004 * g + .0007 * mid - .004 * j + .0008 * lip - .007 * hole - .0022 * pits - .004 * cr - .006 * spall + spall * .0016 * spec(29, 40, 260); save('concrete', c, h, .10 + .20 * run + .05 * g, T)
def floor():
    T = 3.0; ex, ey, i = cells(10, 10, 0); e = np.minimum(ex, ey) * T; r = rnd(31); body = sst(.0022, .0062, e); tone, tx, ty = r.normal(size=100)[i], r.normal(size=100)[i], r.normal(size=100)[i]; g, big = spec(32, 100, 700, .5), spec(33, 1, 9)
    c = flat((.40, .41, .385)) * (1 + .06 * tone + .025 * g)[..., None]; alt = r.random(100)[i] > .86; c = np.where(alt[..., None], c * (.55, .62, .60), c); broken = r.random(100)[i] > .94; cr = cracks(34, 8, width=2, segs=16) * (broken | (r.random(100)[i] > .8)); grime = sst(-.4, 1.8, big + .3 * spec(35, 10, 60)) * .55 + .35 * np.exp(-(e / .03) ** 1.2)
    c = mix(c, (.11, .10, .085), np.clip(grime, 0, .85)); c = mix(flat((.10, .095, .085)), c, body); c = mix(c, (.04, .04, .04), cr); wet = sst(.9, 1.5, spec(36, 2, 10)); c *= (1 - .3 * wet)[..., None]
    h = body * (.0024 + .0004 * tone) + body * (tx * (xx * 10 % 1 - .5) + ty * (yy * 10 % 1 - .5)) * .0011 - .002 * cr + .00012 * g; save('floor', c, h, body * (.42 - .3 * np.clip(grime, 0, 1)) + .5 * wet + .05, T)
def stone():
    T = 2.2; ex, ey, i = cells(3, 6); w = spec(41, 6, 50) * .003; e = np.minimum(ex, ey) * T + w; r = rnd(42); body = sst(.006, .022, e); g, big, chis = spec(43, 80, 700, .6), spec(44, 1, 8), spec(45, 20, 160, .8); tone = r.normal(size=18)[i]
    c = flat((.34, .32, .285)) * (1 + .10 * tone + .08 * g + .035 * chis + .08 * big)[..., None]; c = mix(flat((.17, .16, .145)), c, body); moss = sst(.9, 2., big + .5 * spec(46, 10, 90)) ; c = mix(c, (.12, .14, .07), .5 * moss * (1 - .5 * body)); dark = sst(.3, 1.9, spec(47, 3, 50, .8, 1, .15)); c *= (1 - .35 * dark)[..., None]
    h = body * .009 + body * .0013 * chis + .0005 * g; save('stone', c, h, .1 + .25 * dark, T, 1024)
def planks(name, T, n, base, paint=None):
    v = yy * n; k = np.floor(v).astype(int); f = v - k; e = np.minimum(f, 1 - f) / n * T; r = rnd(51); off = r.random(n)[k]; tone = r.normal(size=n)[k]; X = (xx + off) % 1; ju = np.abs((X * 2 % 1) - .5); end = np.minimum(ju, 1) / 2 * T
    warp = spec(52, 1, 7) * .35; ring = np.sin((f * 7 + warp * 5 + tone * 3 + .8 * np.sin(X * 6.283 * 2 + tone * 9)) * 3.1); fib = spec(53, 60, 900, .4, .07, 1); knots = np.zeros((N, N), np.float32)
    for q in range(n * 2):
        cx, cy = r.random(), (r.integers(n) + r.uniform(.3, .7)) / n; dx = np.abs(xx - cx); dx = np.minimum(dx, 1 - dx); d = np.hypot(dx * T * .55, (yy - cy) * T); knots = np.maximum(knots, np.exp(-(d / .016) ** 2)); ring = np.where(d < .06, np.sin(d * 700), ring)
    c = flat(base) * (1 + .16 * tone + .10 * ring + .13 * fib)[..., None]; c = mix(c, np.array(base) * .32, knots * .8); body = sst(.0012, .0045, e) * sst(.0008, .003, end + .0003); c = mix(flat((.03, .025, .02)), c, body); grey = sst(-.3, 1.7, spec(54, 1, 12)); l = c.mean(2, keepdims=True); c = c + (l * (1.08, 1.02, .95) - c) * (.55 * grey)[..., None]
    nail = 1 - sst(.0028, .004, np.hypot(end - .03, (np.abs(f - .5) - .28) / n * T)); c = mix(c, (.09, .08, .075), nail); split = sst(2., 2.7, spec(55, 20, 300, .6, .05, 1)); c = mix(c, (.05, .04, .03), .8 * split)
    save(name, c, body * (.004 + .0008 * tone) + .00045 * fib + .0003 * ring - .0022 * split - .001 * nail + .0006 * knots, .10 + .10 * grey, T, 1024)
def wood(): planks('wood', 2.2, 14, (.27, .18, .115))
def crate(): planks('crate', 1.2, 6, (.36, .25, .145))
def metalish(name, T, base, rustk, panel, seed):
    g, big, brush = spec(seed, 100, 800, .5), spec(seed + 1, 1, 8), spec(seed + 2, 40, 900, .3, .05, 1); scr = sst(2.3, 2.9, spec(seed + 3, 30, 900, .2, .12, 1)); drip = spec(seed + 4, 4, 90, .7, 1, .1)
    r = sst(1.25 - rustk, 1.75 - rustk, big * .5 + .5 * spec(seed + 5, 6, 70) + .55 * drip); edge = np.clip(blur(r, 4) - r, 0, 1) * 2; c = flat(base) * (1 + .05 * brush + .06 * big + .03 * g)[..., None]; chip = sst(1.9, 2.2, spec(seed + 6, 20, 160)); r = np.maximum(r, chip * .9)
    rc = mix(flat((.20, .095, .045)), (.34, .17, .075), sst(-.5, 1.5, spec(seed + 7, 20, 260))); rc = mix(rc, (.09, .05, .035), sst(.6, 1.8, spec(seed + 8, 12, 120)) * .7); c = mix(c, np.array(base) * .6, np.clip(sst(.2, 2.2, drip) * .6, 0, 1)); c = mix(c, (.5, .49, .47), .35 * scr * (1 - r)); c = c + (rc - c) * r[..., None]; h = -.0007 * r + r * .0007 * spec(seed + 9, 60, 500, .5) + .00008 * brush + .0006 * big * .5; gl = .42 - .34 * r + .06 * brush
    if panel:
        ex, ey, i = cells(2, 2, 0); e = np.minimum(ex, ey) * T; j = np.exp(-(e / .0035) ** 2); h = h - .004 * j + .0015 * sst(.02, .0, np.abs(e - .03)); c = mix(c, (.03, .03, .03), .8 * j); u, v = (xx * 2 % 1) * T / 2, (yy * 2 % 1) * T / 2; q = T / 2
        for a in np.linspace(.06, q - .06, 6):
            for (px, py) in ((a, .035), (a, q - .035), (.035, a), (q - .035, a)): d = np.hypot(u - px, v - py); b = np.sqrt(np.clip(1 - (d / .011) ** 2, 0, 1)); h = h + .0045 * b; c = mix(c, c * .6, np.exp(-((d - .013) / .003) ** 2))
    save(name, c, h, gl, T, 1024)
def metal(): metalish('metal', 2.4, (.27, .28, .29), .15, True, 60)
def rust(): metalish('rust', 2.4, (.24, .15, .10), .95, False, 72)
def olive(): metalish('olive', 2.4, (.155, .175, .11), .2, False, 84)
def blue(): metalish('blue', 2.4, (.07, .15, .25), .22, False, 96)
def red(): metalish('red', 2.4, (.32, .065, .05), .22, False, 108)
def wall():
    T = 2.4; g, mid, big = spec(121, 120, 800, .5), spec(122, 10, 90), spec(123, 1, 7); peel = sst(1.0, 1.12, big * .7 + .5 * spec(124, 6, 60)); rim = np.clip(blur(peel, 5) - peel, 0, 1) * 2; c = flat((.44, .43, .385)) * (1 + .03 * g + .05 * mid + .05 * big)[..., None]; run = sst(.4, 2., spec(125, 3, 60, .8, 1, .12)); c *= (1 - .3 * run)[..., None]
    c = mix(c, (.30, .285, .26), peel); c = mix(c, (.56, .55, .5), .5 * rim); cr = cracks(126, 6, width=1.8, segs=30); c = mix(c, (.09, .085, .08), .8 * cr); save('wall', c, .0005 * mid + .0002 * g - .0025 * peel + peel * .0006 * spec(127, 40, 260) - .002 * cr, .1 + .15 * run, T, 1024)
def sand():
    """Burlap: coarse jute threads over and under each other, slubs, stains, damp. 1.2 m."""
    T = 1.2; n = 170; wx, wy = spec(141, 2, 14) * .0011, spec(142, 2, 14) * .0011; r = rnd(143); X, Y = (xx + wx) * n, (yy + wy) * n; ix, iy = np.floor(X).astype(int) % n, np.floor(Y).astype(int) % n; fx, fy = X - np.floor(X) - .5, Y - np.floor(Y) - .5
    tx, ty = r.normal(size=n)[ix], r.normal(size=n)[iy]; wA, wB = .40 + .07 * tx + .05 * spec(144, 20, 160, .6, .15, 1), .40 + .07 * ty + .05 * spec(145, 20, 160, .6, 1, .15); warp, weft = np.sqrt(np.clip(1 - (fx / wA) ** 2, 0, 1)), np.sqrt(np.clip(1 - (fy / wB) ** 2, 0, 1)); over = (ix + iy) % 2 == 0
    hA, hB = warp * (.72 + .28 * np.where(over, np.cos(fy * 3.1), -np.cos(fy * 3.1))), weft * (.72 + .28 * np.where(over, -np.cos(fx * 3.1), np.cos(fx * 3.1))); h = np.maximum(hA, hB); top = hA >= hB; tone = np.where(top, tx, ty); fib = spec(146, 200, 900, .2); big, mid = spec(147, 1, 5), spec(148, 6, 40)
    c = flat((.40, .315, .195)) * (1 + .11 * tone + .10 * fib + .06 * mid)[..., None]; c = mix(c, (.50, .43, .30), .35 * sst(.4, 1.8, spec(149, 2, 9))); c = c * (.42 + .62 * np.clip(h, 0, 1))[..., None]; dirt = sst(.3, 1.7, big + .35 * mid); c = mix(c, (.115, .088, .058), .55 * dirt); mould = sst(1.3, 2.2, spec(150, 2, 12) + .3 * mid); c = mix(c, (.13, .145, .085), .45 * mould); hole = np.clip(1 - h * 3, 0, 1); c = mix(c, (.05, .038, .026), .8 * hole)
    save('sand', c, h * .0014 + .0008 * mid, .05 + .10 * dirt, T, strength=.85)
ALL = dict(sand=sand, brick=brick, asphalt=asphalt, concrete=concrete, floor=floor, stone=stone, wood=wood, crate=crate, metal=metal, rust=rust, olive=olive, blue=blue, red=red, wall=wall)
if __name__ == '__main__':
    for n in (sys.argv[1:] or ALL): ALL[n]()
