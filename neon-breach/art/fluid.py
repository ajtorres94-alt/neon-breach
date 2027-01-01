"""The fire and smoke the game plays are filmed from a real fluid simulation: a small 3D solver of our own (hot gas that rises, swirls, burns its fuel and cools).
   python3 fluid.py flame|smoke  ->  client/fx/<name>*.webp   (needs numpy, scipy, pillow; a few minutes each)
   Incompressible flow on a grid: semi-Lagrangian advection with MacCormack correction, vorticity confinement, buoyancy, and an exact projection by Fourier transform
   (the grid is mirrored in the floor, so nothing flows through it). Each frame is then looked through from the front:
     flame.webp   R temperature, G how solid, B soot            flame.v.webp   RG how the picture moves in one frame (for blending between frames)
     smoke.webp   light from the right, the left, above         smoke.b.webp   light from below, from the front, and how solid          smoke.v.webp   RG motion
   8 x 8 frames each. The flame loops; the smoke is one puff from birth to nothing, kept centred and the same size."""
import sys, os, time
import numpy as np
from scipy import fft
from scipy.ndimage import map_coordinates, gaussian_filter, zoom
from PIL import Image
NAME = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__)); OUT = HERE + '/../client/fx'; os.makedirs(OUT, exist_ok=True)
FL = NAME == 'flame'; NX, NZ = (64, 108) if FL else (76, 92); H = (1.25 if FL else 2.1) / NX; DT = 1 / 30; SUB = 2; N = 64; LAP = 14 if FL else 0; WARM = 46 if FL else 0
rng = np.random.default_rng(11); f32 = np.float32
Z, Y, X = np.meshgrid(np.arange(NZ), np.arange(NX), np.arange(NX), indexing='ij'); IDX = np.stack([Z, Y, X]).astype(f32); z = (Z + 0.5) * H; y = (Y + 0.5 - NX / 2) * H; x = (X + 0.5 - NX / 2) * H
kz = 2 * np.pi * fft.fftfreq(2 * NZ, H)[:, None, None]; ky = 2 * np.pi * fft.fftfreq(NX, H)[None, :, None]; kx = 2 * np.pi * fft.rfftfreq(NX, H)[None, None, :]; K2 = kx * kx + ky * ky + kz * kz; K2[0, 0, 0] = 1
edge = np.clip(np.minimum(np.minimum(X, NX - 1 - X), np.minimum(Y, NX - 1 - Y)) / 7, 0, 1).astype(f32) * np.clip((NZ - 1 - Z) / 12, 0, 1).astype(f32); edge = edge * edge * (3 - 2 * edge)      # the far air soaks everything up
def project(u, v, w, div=None):
    U, V, W = (fft.rfftn(np.concatenate([a, s * a[::-1]]), workers=2) for a, s in ((u, 1), (v, 1), (w, -1))); P = (kx * U + ky * V + kz * W)
    if div is not None: P = P + 1j * fft.rfftn(np.concatenate([div, div[::-1]]), workers=2)
    P /= K2; return [fft.irfftn(a, s=(2 * NZ, NX, NX), workers=2)[:NZ].astype(f32) for a in (U - kx * P, V - ky * P, W - kz * P)]
def back(a, p): return map_coordinates(a, p, order=1, mode='nearest')
def advect(q, vel, dt, exact=True):
    d = np.stack([vel[2], vel[1], vel[0]]) * (dt / H); p = IDX - d; a = back(q, p)
    if not exact: return a
    b = back(a, IDX + d); c = a + 0.5 * (q - b); i = np.clip(np.rint(p).astype(np.int32), 1, np.array([NZ - 2, NX - 2, NX - 2])[:, None, None, None]); lo = hi = q[i[0], i[1], i[2]]
    for o in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)): n = q[i[0] + o[0], i[1] + o[1], i[2] + o[2]]; lo = np.minimum(lo, n); hi = np.maximum(hi, n)
    return np.clip(c, np.minimum(lo, a), np.maximum(hi, a))
def swirl(u, v, w, e):
    g = lambda a, k: np.gradient(a, H, axis=k); c = [g(w, 1) - g(v, 0), g(u, 0) - g(w, 2), g(v, 2) - g(u, 1)]; m = np.sqrt(sum(q * q for q in c)); n = [g(m, 2), g(m, 1), g(m, 0)]; l = np.sqrt(sum(q * q for q in n)) + 1e-3; n = [q / l for q in n]
    return [e * H * (n[1] * c[2] - n[2] * c[1]), e * H * (n[2] * c[0] - n[0] * c[2]), e * H * (n[0] * c[1] - n[1] * c[0])]
vel = [np.zeros((NZ, NX, NX), f32) for _ in range(3)]; T = np.zeros_like(vel[0]); S = np.zeros_like(T); F = np.zeros_like(T); frames = []; t0 = time.time()
noise = lambda s: gaussian_filter(rng.normal(size=(NZ, NX, NX)).astype(f32), s, mode='wrap')
if not FL:
    b = np.zeros_like(T); q = noise(5); q /= q.std()
    for i in range(6): a = i * 1.9; r = 0.20 * (i > 0); b += np.exp(-(((x - np.cos(a) * r) ** 2 + (y - np.sin(a) * r) ** 2 + (z - 0.42 - 0.06 * (i % 3)) ** 2) / (0.17 - 0.012 * i) ** 2))
    S = np.clip(b * (1 + 0.55 * q), 0, 1.6).astype(f32); S[S < 0.05] = 0; T = S * (0.9 + 0.35 * noise(4) / noise(4).std() * 0.5); T = np.clip(T, 0, 2).astype(f32); vel[2] = (S * 0.5).astype(f32)
def step(t, dt):
    global vel, T, S, F
    fx = swirl(*vel, 4.6 if FL else 3.4); gust = rng.normal(size=3) * 0.0
    vel[2] = vel[2] + dt * ((8.6 * T - 0.5 * S) if FL else (2.3 * T - 0.25 * S)); vel = [a + dt * b for a, b in zip(vel, fx)]
    div = None
    if FL:
        src = np.zeros_like(T)
        for i in range(7):                                                             # seven puddles whose fuel comes and goes
            a = i * 2.4; r = (0.0 if i == 0 else 0.17 if i < 4 else 0.29); k = np.clip(0.62 + 0.5 * np.sin(t * (5.1 + 1.3 * i) + i * 1.9) + 0.35 * np.sin(t * (11.7 - i) + i), 0, 1.4); src += k * np.exp(-(((x - np.cos(a) * r) ** 2 + (y - np.sin(a) * r) ** 2) / 0.085 ** 2 + (z / 0.06) ** 2))
        F = np.maximum(F, np.clip(src, 0, 1)); burn = np.minimum(F, dt * 3.1 * (0.35 + T)); F = F - burn; T = T + burn * 2.15; S = S + burn * 0.55 * (T < 0.95); div = burn / dt * 0.55
        T = np.maximum(0, T - dt * (1.15 * T ** 3 + 0.62 * T + 0.10)); S = S * np.exp(-dt * 1.1)
    else: T = T * np.exp(-dt * 0.75); S = S * np.exp(-dt * 0.10)
    vel = project(*vel, div); vel = [a * edge for a in vel]; old = vel; vel = [advect(a, old, dt, True) for a in old]; T, S = advect(T, old, dt) * edge, advect(S, old, dt) * edge
    if FL: F = advect(F, old, dt) * edge
for f in range(WARM + N + LAP):
    for s in range(SUB): step((f + s / SUB) * DT, DT / SUB)
    if f >= WARM: frames.append((T.copy(), S.copy(), [a.copy() for a in vel]))
    if f % 20 == 0: print(f, 'T %.2f soot %.2f speed %.2f' % (T.max(), S.max(), max(np.abs(a).max() for a in vel)), '%.0f s' % (time.time() - t0), flush=True)

# ---------------------------------------------------------------- looking through it
save = lambda a, n: (Image.fromarray(np.clip(np.rint(a * 255), 0, 255).astype(np.uint8)).save(f'{OUT}/{n}.webp', lossless=True, quality=100, method=6), print(n, a.shape, os.path.getsize(f'{OUT}/{n}.webp') // 1024, 'kB'))
def sheet(cells): return np.concatenate([np.concatenate(cells[r * 8:r * 8 + 8], 1) for r in range(8)], 0)
def fit(a, h, w): return zoom(a, (h / a.shape[0], w / a.shape[1]) + (1,) * (a.ndim - 2), order=1, grid_mode=True, mode='nearest')
if FL:
    A, M = [], []; CH, CW = 160, 96
    for T, S, V in frames:
        T = gaussian_filter(T, 0.55); em = np.clip(T - 0.16, 0, None) ** 1.5 * 9; so = S * np.clip(1 - T * 1.2, 0, 1) * 2.2; dens = (em + so) * H * 7; tr = np.exp(-np.cumsum(dens, 1) + dens / 2); we = em * tr; a = 1 - np.exp(-(em * H * 7).sum(1)); tm = (we * T).sum(1) / np.maximum(we.sum(1), 1e-4); st = 1 - np.exp(-(so * H * 7).sum(1))
        wt = np.maximum(we + 0.02 * S, 1e-5); u = (V[0] * wt).sum(1) / wt.sum(1); w = (V[2] * wt).sum(1) / wt.sum(1); k = np.clip(a * 5, 0, 1)
        A.append(np.clip(fit(np.stack([tm / 1.35 * np.clip(a * 6, 0, 1), a, st], -1)[::-1], CH, CW), 0, 1)); M.append(fit(np.stack([u * k * DT / (NX * H), w * k * DT / (NZ * H)], -1)[::-1], CH // 2, CW // 2))
    for i in range(LAP): k = (i + 0.5) / LAP; k = k * k * (3 - 2 * k); A[i] = A[i] * k + A[N + i] * (1 - k); M[i] = M[i] * k + M[N + i] * (1 - k)
    A, M = A[:N], M[:N]; fade = np.minimum(1, np.minimum(np.arange(CW), np.arange(CW)[::-1]) / 7)[None, :, None] * np.minimum(1, np.arange(CH) / 8)[:, None, None]; fade = fade * np.clip((CH - 1 - np.arange(CH)[::-1]) / 22, 0, 1)[:, None, None] if False else fade * np.clip(np.arange(CH) / 24, 0, 1)[:, None, None]; A = [a * np.concatenate([np.ones_like(fade), fade, fade], 2) for a in A]; mx = float(np.abs(np.stack(M)).max())
    save(sheet(A), 'flame'); V2 = sheet(M) / mx * 0.5 + 0.5; save(np.concatenate([V2, V2[..., :1] * 0], -1), 'flame.v'); print('motion scale', round(mx, 4))
else:
    A, B, M = [], [], []; C = 128; cen = []; rad = []
    for T, S, V in frames: m = S.sum() + 1e-6; c = (S * z).sum() / m; cen.append(c); rad.append(np.sqrt((S * ((z - c) ** 2 + x * x)).sum() / m))
    g = lambda a: gaussian_filter(np.array(a), 5, mode='nearest'); cen = g(cen); rad = g(rad) * 2.05; rad = np.maximum.accumulate(rad); dc = np.gradient(cen); dr = np.gradient(rad); mass0 = None
    for i, (T, S, V) in enumerate(frames):
        d = S * H * 9.0; cum = lambda ax, rev: np.exp(-(np.flip(np.cumsum(np.flip(d, ax), ax), ax) if rev else np.cumsum(d, ax)) + d / 2)
        R, L, U, D, Fr = cum(2, True), cum(2, False), cum(0, True), cum(0, False), cum(1, False); vis = d * Fr; s = vis.sum(1) + 1e-5; a = 1 - np.exp(-d.sum(1)); ch = np.stack([(q * vis).sum(1) / s for q in (R, L, U, D, Fr)] + [a, (V[0] * vis).sum(1) / s * DT, (V[2] * vis).sum(1) / s * DT], -1)
        yy, xx = np.meshgrid((cen[i] + rad[i] * (1 - 2 * (np.arange(C) + 0.5) / C)) / H - 0.5, rad[i] * (2 * (np.arange(C) + 0.5) / C - 1) / H + NX / 2 - 0.5, indexing='ij'); ch = np.stack([map_coordinates(ch[..., k], [yy, xx], order=1, mode='constant' if k == 5 else 'nearest') for k in range(8)], -1)
        ux = 2 * (np.arange(C) + 0.5) / C - 1; rr = np.hypot(ux[None], ux[:, None]); ch[..., 5] *= np.clip((1 - rr) / 0.16, 0, 1); k = np.clip(ch[..., 5] * 6, 0, 1); mu = (ch[..., 6] - ux[None] * dr[i]) / (2 * rad[i]) * k; mv = (ch[..., 7] - dc[i] - ux[::-1][:, None] * dr[i]) / (2 * rad[i]) * k
        A.append(ch[..., :3]); B.append(ch[..., 3:6]); M.append(fit(np.stack([mu, mv], -1), C // 2, C // 2))
    mx = float(np.abs(np.stack(M)).max()); save(np.clip(sheet(A), 0, 1), 'smoke'); save(np.clip(sheet(B), 0, 1), 'smoke.b'); V2 = sheet(M) / mx * 0.5 + 0.5; save(np.concatenate([V2, V2[..., :1] * 0], -1), 'smoke.v'); print('motion scale', round(mx, 4))
