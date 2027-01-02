// Soldier hands: sculpted from lofted tubes instead of boxes and balls. A half-finger tactical glove covers the palm, the back of the hand,
// the thumb base and the first finger segment; the fingertips and thumb tip are bare skin with a nail. Each finger has three tapering segments with a
// raised knuckle, curled round whatever it holds.
//
// Two poses are baked in a canonical frame and drawn with any orientation:
//   'grip' : wrapped round a pistol grip (grip axis = -y, forward = -z, origin = grip centre). Right hand: palm on the right face, fingers wrap round
//            the front strap, index finger laid along the frame, thumb along the left side.   side = -1 mirrors it into a left hand.
//   'cup'  : under a handguard / foregrip (axis = z, origin = hand centre, handguard centre at the origin): palm underneath, fingers curl up the right
//            side, thumb up the left side.  Used for the supporting (left) hand of long guns.
// Meshes are cached per (pose, side, skin, glove, lod).

import * as G from './geom.js';
import { handsReady, handMeta, drawHandModel } from './gunmodels.js';

const D2R = Math.PI / 180;
const WRIST = { grip: [0.02, -0.011, 0.074], cup: [-0.056, -0.034, 0.012] };      // canonical wrist centre (where the forearm joins)
export const handWrist = (pose) => WRIST[pose];

/** Join a list of tube pieces { st: [[x,y,z,r]...], col } into one vertex-coloured mesh. */
function build(pieces, seg) {
  const out = [];
  const sph = G.genSphere(10, 6);
  for (const pc of pieces) {
    if (pc.sph) { G.appendMesh(out, sph, pc.sph, null, pc.rad, pc.col); continue; }
    const m = G.genPath(pc.st.map(s => ({ p: [s[0], s[1], s[2]], a: s[3], b: s[4] ?? s[3], n: s[5] ?? 2 })), pc.seg || seg, { uvScale: 6 });
    G.appendMesh(out, m, [0, 0, 0], null, [1, 1, 1], pc.col);
  }
  return new Float32Array(out);
}

/** Ellipse round a pistol grip. A, B are the semi-axes (x, z); phi 0 = back strap, 90 = right face, 180 = front strap, 270 = left face. */
const GA = 0.0275, GB = 0.0285;
const ap = (phi, y, e = 0, mir = 1) => [mir * (GA + e) * Math.sin(phi * D2R), y, (GB + e) * Math.cos(phi * D2R)];

function gripPieces(side, skin, glove, gloveDk) {
  const mir = side, P = [];
  const FY = [0.0215, 0, -0.0215];                                        // middle, ring, pinky from the top of the grip down (index is separate)
  const R1 = [0.0105, 0.0099, 0.0096, 0.0094], R2 = [0.0094, 0.0089, 0.0085], R3 = [0.0085, 0.0079, 0.007, 0.0002];
  // dorsal plate + palm: one curved slab laid on the right face of the grip, running back past the back strap into the heel of the hand
  { const pts = [98, 82, 64, 46, 28, 14].map(ph => ap(ph, 0.0107, 0.0, mir)), n = pts.length;
    const rear = [[0.0125, 0.0425], [0.0185, 0.0585], [0.0215, 0.0705]];
    const st = pts.map((p, i) => [p[0], p[1], p[2], 0.0074 + Math.sin(i / (n - 1) * Math.PI) * 0.0012, 0.0425, 2.8]);
    rear.forEach((q, i) => st.push([mir * q[0], 0.0107, q[1], 0.0086 - i * 0.0006, 0.0425 - i * 0.0042, 2.8]));
    P.push({ col: glove, seg: 14, st });
  }
  for (const y of [0.043, 0.0215, 0, -0.0215]) P.push({ col: gloveDk.map(c => c * 1.25), sph: ap(103, y, 0.0042, mir), rad: [0.0106, 0.0098, 0.0106] });   // knuckle bumps
  { const a = [mir * 0.0182, 0.0107, 0.0572], b = [mir * 0.0196, 0.0107, 0.0614]; P.push({ col: gloveDk, seg: 14, st: [[a[0], a[1], a[2], 0.0098, 0.0434, 2.8], [b[0], b[1], b[2], 0.0098, 0.0434, 2.8]] }); }   // velcro wrist strap
  // middle / ring / pinky: wrap round the front strap
  FY.forEach((y, k) => {
    const sc = 1 - (k === 2 ? 0.1 : 0) + (k === 0 ? 0.04 : 0);               // pinky shorter, middle longer
    const ph = (a) => 100 + (a - 100) * sc;
    const glv = [100, 124, 150, 178].map((a, i) => { const p = ap(ph(a), y, 0, mir); return [p[0], p[1], p[2], R1[i] * (k === 2 ? 0.93 : 1)]; });
    const sk1 = [178, 205, 232].map((a, i) => { const p = ap(ph(a), y, -0.0004 * i, mir); return [p[0], p[1], p[2], R2[i] * (k === 2 ? 0.93 : 1)]; });
    const sk2 = [232, 253, 272, 284].map((a, i) => { const p = ap(ph(a), y, -0.001 * i, mir); return [p[0], p[1], p[2], R3[i] * (k === 2 ? 0.93 : 1)]; });
    P.push({ col: glove, st: glv });
    P.push({ col: skin, st: sk1.concat(sk2.slice(1)) });
  });
  // index finger laid along the frame towards the trigger
  { const y = 0.0430, X = (v) => mir * v;
    P.push({ col: glove, st: [[X(0.0272), y, -0.005, 0.0105], [X(0.0264), y, -0.022, 0.0099], [X(0.0252), y + 0.0005, -0.040, 0.0095]] });
    P.push({ col: skin, st: [[X(0.0252), y + 0.0005, -0.040, 0.0094], [X(0.0236), y + 0.001, -0.054, 0.0088], [X(0.0205), y - 0.0005, -0.064, 0.0082], [X(0.0148), y - 0.002, -0.0705, 0.0072], [X(0.0138), y - 0.0025, -0.0725, 0.0002]] }); }
  // thumb: over the top of the back strap and forward along the left face
  { const y = 0.054, X = (v) => mir * v;
    P.push({ col: glove, st: [[X(0.016), y + 0.002, 0.034, 0.0128], [X(-0.004), y, 0.04, 0.0128], [X(-0.022), y - 0.001, 0.03, 0.0124], [X(-0.0315), y - 0.001, 0.008, 0.0118], [X(-0.0335), y - 0.0005, -0.014, 0.0112]] });
    P.push({ col: skin, st: [[X(-0.0335), y - 0.0005, -0.014, 0.0111], [X(-0.0338), y, -0.032, 0.0102], [X(-0.0335), y + 0.001, -0.05, 0.0094], [X(-0.0328), y + 0.002, -0.0655, 0.0078], [X(-0.0326), y + 0.0025, -0.0675, 0.0002]] }); }
  return P;
}

/** Cup pose: handguard of radius ~0.031 along z; angle phi measured from the bottom (-y) round towards +x. */
const CR = 0.0405;
const cp = (phi, z, e = 0) => [(CR + e) * Math.sin(phi * D2R), -(CR + e) * Math.cos(phi * D2R), z];

function cupPieces(skin, glove, gloveDk) {
  const P = [];
  const FZ = [-0.0325, -0.0108, 0.0108, 0.0325];                           // index (forward), middle, ring, pinky
  const R1 = [0.0105, 0.0099, 0.0096, 0.0094], R2 = [0.0094, 0.0089, 0.0085], R3 = [0.0085, 0.0079, 0.007, 0.0002];
  // palm + back of the hand underneath and to the left of the handguard
  const pal = [-100, -80, -58, -36, -14, 8, 26];
  P.push({ col: glove, seg: 14, st: pal.map((ph, i) => { const k = i / (pal.length - 1), p = cp(ph, 0.0, 0.0); return [p[0], p[1], p[2], 0.0078 + Math.sin(k * Math.PI) * 0.0014 - k * 0.0008, 0.0455 - (i === 0 ? 0.006 : 0), 2.8]; }) });
  { const p = cp(28, 0, 0.0068); P.push({ col: gloveDk, seg: 10, st: [[p[0], p[1], p[2] - 0.044, 0.0042], [p[0], p[1], p[2] - 0.014, 0.0048], [p[0], p[1], p[2] + 0.014, 0.0048], [p[0], p[1], p[2] + 0.044, 0.0042]].map(s => [s[0], s[1], s[2], s[3], s[3], 2]) }); }
  for (const z of [-0.0325, -0.0108, 0.0108, 0.0325]) P.push({ col: gloveDk.map(c => c * 1.25), sph: cp(33, z, 0.0042), rad: [0.0098, 0.0106, 0.0106] });   // knuckle bumps
  FZ.forEach((z, k) => {
    const sc = k === 3 ? 0.9 : k === 1 ? 1.04 : 1, ph = (a) => 28 + (a - 28) * sc, zz = z - (k === 0 ? 0.0 : 0), rs = k === 3 ? 0.93 : 1;
    const glv = [28, 52, 78, 104].map((a, i) => { const p = cp(ph(a), zz, 0); return [p[0], p[1], p[2], R1[i] * rs]; });
    const sk1 = [104, 130, 156].map((a, i) => { const p = cp(ph(a), zz, -0.0004 * i); return [p[0], p[1], p[2], R2[i] * rs]; });
    const sk2 = [156, 178, 196, 208].map((a, i) => { const p = cp(ph(a), zz, -0.001 * i); return [p[0], p[1], p[2], R3[i] * rs]; });
    P.push({ col: glove, st: glv });
    P.push({ col: skin, st: sk1.concat(sk2.slice(1)) });
  });
  // thumb up the left side, pointing at the muzzle
  P.push({ col: glove, st: [[-0.012, -0.043, 0.026, 0.0128], [-0.032, -0.03, 0.012, 0.0126], [-0.045, -0.006, -0.012, 0.0122], [-0.047, 0.014, -0.034, 0.0116]] });
  P.push({ col: skin, st: [[-0.047, 0.014, -0.034, 0.0115], [-0.0455, 0.028, -0.05, 0.0104], [-0.0415, 0.04, -0.064, 0.0092], [-0.0365, 0.0455, -0.0715, 0.0076], [-0.0345, 0.0475, -0.0735, 0.0002]] });
  return P;
}

function nails(skin, pieces, pose) {
  // small fingernail plates on the dorsal side of every bare fingertip (last stations of each skin piece)
  const nail = skin.map(c => Math.min(1, c * 1.12 + 0.05)), out = [];
  for (const pc of pieces) {
    if (pc.col !== skin) continue;
    const n = pc.st.length; if (n < 4) continue;
    const a = pc.st[n - 3], b = pc.st[n - 1];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1, d = [dx / l, dy / l, dz / l];
    const at = [a[0] + dx * 0.78, a[1] + dy * 0.78, a[2] + dz * 0.78];
    let o = pose === 'grip' ? [at[0], 0, at[2]] : [at[0], at[1], 0];                    // away from the held object
    const dd = o[0] * d[0] + o[1] * d[1] + o[2] * d[2]; o = [o[0] - d[0] * dd, o[1] - d[1] * dd, o[2] - d[2] * dd];
    const ol = Math.hypot(o[0], o[1], o[2]) || 1; o = [o[0] / ol, o[1] / ol, o[2] / ol];
    out.push({ at: [at[0] + o[0] * 0.0056, at[1] + o[1] * 0.0056, at[2] + o[2] * 0.0056], dir: d, up: o, nail });
  }
  return out;
}

const cache = new Map();
/** Returns the baked hand mesh. pose 'grip' | 'cup'; side +1 right hand / -1 left; skin, glove: rgb. lod 0 = full, 1 = simplified (far soldiers). */
export function handMesh(R, pose, side, skin, glove, lod = 0) {
  const key = `hand:${pose}:${side}:${skin.map(v => Math.round(v * 30)).join('.')}:${glove.map(v => Math.round(v * 30)).join('.')}:${lod}`;
  return R.loftMesh(key, () => {
    const gloveDk = glove.map(c => c * 0.55);
    const pieces = pose === 'grip' ? gripPieces(side, skin, glove, gloveDk) : cupPieces(skin, glove, gloveDk);
    const seg = lod ? 6 : 11, out = Array.from(build(pieces, seg));
    if (!lod) {
      const sph = cache.get('sph') || (cache.set('sph', G.genSphere(10, 6)), cache.get('sph'));
      for (const n of nails(skin, pieces, pose)) {
        const d = n.dir, Y = n.up, X = [d[1] * Y[2] - d[2] * Y[1], d[2] * Y[0] - d[0] * Y[2], d[0] * Y[1] - d[1] * Y[0]];
        G.appendMesh(out, sph, n.at, [X[0], X[1], X[2], Y[0], Y[1], Y[2], d[0], d[1], d[2]], [0.0062, 0.0024, 0.0085], n.nail);
      }
    }
    return new Float32Array(out);
  });
}

/** Rotation about X by `a`, post-multiplied onto the 3x3 column-major matrix M (so the hand's canonical frame sits in M's frame, then tilts). */
export function rotXAfter(M, a) {
  const c = Math.cos(a), s = Math.sin(a);
  // columns of RotX(a): (1,0,0), (0,c,s), (0,-s,c)
  const c0 = [M[0], M[1], M[2]], c1 = [M[3] * c + M[6] * s, M[4] * c + M[7] * s, M[5] * c + M[8] * s], c2 = [-M[3] * s + M[6] * c, -M[4] * s + M[7] * c, -M[5] * s + M[8] * c];
  return [c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], c2[0], c2[1], c2[2]];
}
/** Transform a canonical point by (M, pos). */
export const xf = (M, pos, p) => [pos[0] + M[0] * p[0] + M[3] * p[1] + M[6] * p[2], pos[1] + M[1] * p[0] + M[4] * p[1] + M[7] * p[2], pos[2] + M[2] * p[0] + M[5] * p[1] + M[8] * p[2]];

/** Draw one hand. M: 3x3 column-major (canonical -> output space), pos: output-space position of the canonical origin. */
export function drawHand(R, pose, side, skin, glove, M, pos, lod = 0) {
  if (handsReady()) return drawHandModel(R, pose, side < 0, skin, glove, M, pos, lod);                          // anatomical hands from Blender (art/hands.py)
  const m = handMesh(R, pose, side, skin, glove, lod);
  R.texture('plain');
  R.drawBaked(m, pos[0], pos[1], pos[2], M, 0.12, 0, 1);
}

/** Lowest point of the base model under the supporting hand (cached on the gun): the palm rests against it. */
export function foreBottom(gun) {
  if (gun._fb != null) return gun._fb;
  let lo = 9; const z0 = gun.fore - 0.025, z1 = gun.fore + 0.025;
  for (let i = 0; i < gun.nBase; i++) {
    const p = gun.parts[i]; let zs, ys, xs;
    if (p.k === 'b') { zs = [p.z - p.sz / 2, p.z + p.sz / 2]; ys = [p.y - p.sy / 2]; xs = [p.x - p.sx / 2, p.x + p.sx / 2]; }
    else if (p.k === 'l') { const s = p.st; zs = [Math.min(...s.map(a => a.p[2])), Math.max(...s.map(a => a.p[2]))]; ys = [Math.min(...s.map(a => a.p[1] - a.b))]; xs = [Math.min(...s.map(a => a.p[0] - a.a)), Math.max(...s.map(a => a.p[0] + a.a))]; }
    else if (p.k === 't') { zs = [Math.min(p.z0, p.z1), Math.max(p.z0, p.z1)]; ys = [Math.min(p.y0, p.y1) - p.r]; xs = [Math.min(p.x0, p.x1) - p.r, Math.max(p.x0, p.x1) + p.r]; }
    else continue;
    if (zs[0] > z0 || zs[1] < z1 || Math.abs(xs[0] + xs[1]) / 2 > 0.04 || xs[1] - xs[0] > 0.12) continue;
    lo = Math.min(lo, ys[0]);
  }
  return (gun._fb = lo > 5 ? -0.02 : Math.max(-0.045, Math.min(0.0, lo)));
}

const m3 = (A, B) => { const o = new Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = A[r] * B[c * 3] + A[3 + r] * B[c * 3 + 1] + A[6 + r] * B[c * 3 + 2]; return o; };
/** The off hand under a handguard, turned (10 degrees further to the right since the fingertips came out through the top) so that the palm sits low on the near side and the forearm drops away towards the elbow instead of sticking out sideways. */
const cupTurn = (a, b) => { const c = Math.cos(a), s = Math.sin(a), d = Math.cos(b), e = Math.sin(b); return m3([d, 0, -e, 0, 1, 0, e, 0, d], [c, s, 0, -s, c, 0, 0, 0, 1]); }, CUP = cupTurn(0.36, 0.17), CUP3 = cupTurn(0.1, 0.686);
/** How far a character's hands turn on a gun to meet the forearms (radians), and where the gun hand is from the shoulder (right, up, back). From a search over every gun, looking up, level and down, standing and crouched; test/wrists.js holds the result. */
export const HOLD = { turn: 0.45, stock: 0.34, foreV: -0.2, long: [-0.09, -0.03, -0.30], short: [-0.092, -0.05, -0.5], twist: [-0.462, -0.399], isShort: (gun) => gun.grip - gun.fore < 0.1 };
/**
 * How each long gun is held so that it goes through neither arm, nor the chest, nor the face. Found by a search over all six survivors (tools/gunclip.js measures, test/wrists.js guards).
 * Carried low: at (the trigger hand from the middle of the hips: right, up, back), drop and across (where the muzzle points), cant (rolled over), blade (the chest turned). Up at the shoulder: hold (the trigger hand from the shoulder joint), roll, twist (the chest), yaw, head (tilted to the stock).
 * arc: how far it swings forward on the way between the two. arms: lines [height, from, to] along the gun for the left and the right elbow to stay clear of.
 */
export const STANCE = {
  rifle: { at: [0.225, 0.166, -0.135], drop: -0.125, across: 0.187, cant: 0.244, blade: -0.735, hold: [-0.016, -0.039, -0.329], roll: -0.085, twist: -0.878, yaw: 0.017, head: 0.056, arc: 0.061, arms: [[[-0.01,-0.31,-0.218],[0.058,-0.31,-0.218],[-0.207,-0.218,-0.125],[0.078,-0.218,-0.125],[-0.156,-0.125,-0.033],[0.048,-0.125,-0.033],[-0.097,-0.033,0.059],[0.048,-0.033,0.059],[-0.104,0.059,0.151],[0.047,0.059,0.151],[-0.046,0.151,0.244],[0.016,0.151,0.244],[-0.069,0.244,0.336],[0.019,0.244,0.336]],[[-0.024,0.092,0.173],[0.018,0.092,0.173],[-0.047,0.173,0.255],[0.016,0.173,0.255],[-0.069,0.255,0.336],[0.019,0.255,0.336]]] },
  m4: { at: [0.198, 0.16, -0.152], drop: 0.08, across: 0.312, cant: 0.208, blade: -0.5, hold: [-0.017, -0.017, -0.346], roll: -0.08, twist: -0.786, yaw: 0.061, head: -0.116, arc: 0.047, arms: [[[0.009,-0.25,-0.156],[0.054,-0.25,-0.156],[-0.166,-0.156,-0.063],[0.113,-0.156,-0.063],[-0.049,-0.063,0.031],[0.105,-0.063,0.031],[-0.103,0.031,0.125],[0.05,0.031,0.125],[-0.015,0.125,0.218],[0.034,0.125,0.218],[-0.043,0.218,0.312],[0.042,0.218,0.312]],[[-0.015,0.102,0.207],[0.034,0.102,0.207],[-0.043,0.207,0.312],[0.042,0.207,0.312]]] },
  sniper: { at: [0.218, 0.17, -0.118], drop: -0.144, across: 0.216, cant: 0.197, blade: -0.729, hold: [-0.019, -0.023, -0.301], roll: 0.082, twist: -0.923, yaw: 0.01, head: -0.011, arc: 0.022, arms: [[[-0.018,-0.36,-0.27],[0.033,-0.36,-0.27],[-0.02,-0.27,-0.181],[0.117,-0.27,-0.181],[-0.088,-0.181,-0.091],[0.115,-0.181,-0.091],[-0.089,-0.091,-0.001],[0.119,-0.091,-0.001],[-0.101,-0.001,0.088],[0.112,-0.001,0.088],[-0.104,0.088,0.178],[0.112,0.088,0.178],[-0.068,0.178,0.268],[0.041,0.178,0.268],[-0.084,0.268,0.357],[0.042,0.268,0.357]],[[-0.041,0.122,0.2],[0.038,0.122,0.2],[-0.072,0.2,0.279],[0.041,0.2,0.279],[-0.084,0.279,0.357],[0.042,0.279,0.357]]] },
  shotgun: { at: [0.201, 0.193, -0.196], drop: -0.183, across: 0.272, cant: 0.253, blade: -0.501, hold: [-0.05, -0.03, -0.269], roll: -0.071, twist: -0.542, yaw: -0.01, head: -0.113, arc: 0.004, arms: [[[-0.01,-0.27,-0.173],[0.036,-0.27,-0.173],[-0.006,-0.173,-0.076],[0.048,-0.173,-0.076],[-0.036,-0.076,0.021],[0.066,-0.076,0.021],[-0.103,0.021,0.118],[0.065,0.021,0.118],[-0.01,0.118,0.215],[0.038,0.118,0.215],[-0.042,0.215,0.312],[0.042,0.215,0.312]],[[-0.01,0.102,0.207],[0.038,0.102,0.207],[-0.042,0.207,0.312],[0.042,0.207,0.312]]] },
  mossberg: { at: [0.188, 0.225, -0.141], drop: -0.201, across: 0.235, cant: 0.219, blade: -0.718, hold: [-0.003, -0.039, -0.326], roll: 0.084, twist: -0.98, yaw: 0.045, head: 0.03, arc: -0.002, arms: [[[0.002,-0.31,-0.214],[0.034,-0.31,-0.214],[-0.006,-0.214,-0.118],[0.04,-0.214,-0.118],[-0.036,-0.118,-0.022],[0.04,-0.118,-0.022],[-0.035,-0.022,0.073],[0.04,-0.022,0.073],[-0.037,0.073,0.169],[0.03,0.073,0.169],[-0.064,0.169,0.265],[0,0.169,0.265],[-0.082,0.265,0.361],[0.01,0.265,0.361]],[[-0.063,0.156,0.259],[0,0.156,0.259],[-0.082,0.259,0.361],[0.01,0.259,0.361]]] },
  spas: { at: [0.218, 0.158, -0.137], drop: -0.052, across: 0.287, cant: 0.254, blade: -0.75, hold: [-0.011, -0.008, -0.328], roll: -0.081, twist: -0.963, yaw: -0.039, head: 0.047, arc: -0.014, arms: [[[-0.013,-0.31,-0.223],[0.06,-0.31,-0.223],[-0.006,-0.223,-0.136],[0.062,-0.223,-0.136],[-0.036,-0.136,-0.05],[0.048,-0.136,-0.05],[-0.079,-0.05,0.037],[0.073,-0.05,0.037],[-0.104,0.037,0.124],[0.048,0.037,0.124],[0.042,0.124,0.211],[-0.047,0.211,0.298],[0.032,0.211,0.298]],[[-0.006,0.092,0.195],[0.041,0.092,0.195],[-0.047,0.195,0.298],[0.035,0.195,0.298]]] },
  smg: { at: [0.206, 0.202, -0.254], drop: 0.049, across: 0.297, cant: 0.245, blade: -0.378, hold: [-0.019, -0.032, -0.31], roll: -0.036, twist: -0.359, yaw: 0.037, head: 0.068, arc: 0.08, arms: [[[-0.025,-0.13,-0.042],[0.06,-0.13,-0.042],[-0.145,-0.042,0.046],[0.066,-0.042,0.046],[-0.152,0.046,0.134],[0.034,0.046,0.134],[-0.039,0.134,0.222],[0.034,0.134,0.222]],[[-0.152,0.052,0.137],[0.034,0.052,0.137],[-0.039,0.137,0.222],[0.034,0.137,0.222]]] },
  mp5: { at: [0.205, 0.185, -0.183], drop: -0.027, across: 0.337, cant: 0.25, blade: -0.46, hold: [-0.02, -0.016, -0.334], roll: -0.08, twist: -0.628, yaw: 0.058, head: -0.025, arc: 0.065, arms: [[[-0.195,-0.21,-0.123],[0.042,-0.21,-0.123],[-0.195,-0.123,-0.036],[0.046,-0.123,-0.036],[-0.101,-0.036,0.051],[0.074,-0.036,0.051],[-0.104,0.051,0.139],[0.041,0.051,0.139],[-0.014,0.139,0.226],[0.036,0.139,0.226],[-0.035,0.226,0.313],[0.039,0.226,0.313]],[[-0.008,0.092,0.202],[0.036,0.092,0.202],[-0.035,0.202,0.313],[0.039,0.202,0.313]]] },
  aug: { at: [0.213, 0.287, -0.329], drop: 0.477, across: 0.29, cant: -0.25, blade: -0.238, hold: [-0.014, -0.043, -0.367], roll: -0.047, twist: -0.166, yaw: -0.038, head: -0.118, arc: 0.018, arms: [[[-0.104,-0.13,-0.033],[0.1,-0.13,-0.033],[-0.101,-0.033,0.063],[0.101,-0.033,0.063],[-0.168,0.063,0.16],[0.1,0.063,0.16],[-0.049,0.16,0.256],[0.044,0.16,0.256]],[[-0.168,0.002,0.087],[0.101,0.002,0.087],[-0.162,0.087,0.172],[0.046,0.087,0.172],[-0.049,0.172,0.256],[0.043,0.172,0.256]]] },
  p90: { at: [0.112, 0.124, -0.405], drop: 0.406, across: -0.364, cant: 0.241, blade: -0.507, hold: [-0.01, -0.005, -0.272], roll: -0.038, twist: -0.909, yaw: -0.061, head: -0.135, arc: 0.189, arms: [[[-0.079,-0.11,-0.02],[0.128,-0.11,-0.02],[-0.007,-0.02,0.07],[0.066,-0.02,0.07],[-0.043,0.07,0.16],[0.033,0.07,0.16]],[[-0.005,-0.028,0.066],[0.066,-0.028,0.066],[-0.043,0.066,0.16],[0.033,0.066,0.16]]] },
  launcher: { at: [0.099, 0.12, -0.352], drop: 0.458, across: 0.501, cant: 0.251, blade: -0.752, hold: [-0.018, -0.009, -0.437], roll: -0.08, twist: -0.72, yaw: -0.017, head: 0.119, arc: 0.087, arms: [[[0.002,-0.19,-0.103],[0.076,-0.19,-0.103],[-0.03,-0.103,-0.016],[0.09,-0.103,-0.016],[-0.102,-0.016,0.071],[0.044,-0.016,0.071],[0.016,0.071,0.159],[0.048,0.071,0.159],[0.016,0.159,0.246],[0.011,0.246,0.333],[0.049,0.246,0.333],[-0.014,0.333,0.42],[0.071,0.333,0.42]],[[0.016,0.062,0.151],[0.048,0.062,0.151],[0.016,0.151,0.241],[0.011,0.241,0.33],[0.049,0.241,0.33],[-0.014,0.33,0.42],[0.071,0.33,0.42]]] },
};
const PISTOL = { at: [0.10, 0.18, -0.36], drop: 0.55, across: 0.30, cant: 0, blade: HOLD.twist[1], hold: HOLD.short, roll: 0, twist: HOLD.twist[1], yaw: 0, head: 0, arc: 0, arms: null };
export const stanceOf = (gun) => STANCE[gun.id] || (HOLD.isShort(gun) ? PISTOL : STANCE.rifle);
/** The way the forearm d may run from a hand that points back along a: never more than `max` radians off. */
export function straighten(a, d, max = 0.6) {
  const la = Math.hypot(...a) || 1, ld = Math.hypot(...d) || 1, u = a.map(v => v / la), v = d.map(q => q / ld), c = Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])), an = Math.acos(c); if (an <= max) return d;
  let p = v.map((q, i) => q - u[i] * c); const n = Math.hypot(...p) || 1; p = p.map(q => q / n); return u.map((q, i) => (q * Math.cos(max) + p[i] * Math.sin(max)) * ld);
}
/**
 * A wrist: a short glove cuff that leaves the hand the way the hand points and bends smoothly into the forearm, so there is no kink where they meet.
 * w: wrist centre, a: the way the hand's own arm runs (unit), e: elbow. Returns { p, d }: where the sleeve starts and which way it goes.
 */
export function bendWrist(R, w, a, e, col, r0 = 0.0285, r1 = 0.0345, L = 0.085, n = 6) {
  const D = [e[0] - w[0], e[1] - w[1], e[2] - w[2]], dl = Math.hypot(...D) || 1, u = D.map(v => v / dl), P1 = w.map((v, i) => v + a[i] * L * 0.5), P2 = P1.map((v, i) => v + u[i] * L * 0.62), P0 = w.map((v, i) => v - a[i] * 0.012); let q = P0;
  for (let i = 1; i <= n; i++) { const t = i / n, s = 1 - t, p = P0.map((v, k) => v * s * s + P1[k] * 2 * s * t + P2[k] * t * t), ra = r0 + (r1 - r0) * (i - 1) / n, rb = r0 + (r1 - r0) * t, x = p.map((v, k) => v + (v - q[k]) * 0.12); R.tube(q[0], q[1], q[2], x[0], x[1], x[2], ra, rb, col, 0.08); R.sphere(p[0], p[1], p[2], rb * 0.985, rb * 0.985, rb * 0.985, col, 0, 1, 0.08); q = p; }
  const d = [e[0] - q[0], e[1] - q[1], e[2] - q[2]], l = Math.hypot(...d) || 1; return { p: q, d: d.map(v => v / l) };
}

/**
 * Draw both hands of a gun and return where the wrists are.
 * o: { M (weapon -> output 3x3), P(lx, ly, lz) (weapon -> output position), skin, glove, lod, body (held by a whole character, not in first person), d1, d2 (weapon-space hand offsets from the reload animation) }
 * Returns { w1, w2 } (output-space wrist centres) so the forearms can be attached.
 */
export function drawGunHands(R, gun, o) {
  const put = o.dry ? () => {} : drawHandModel;                       // dry: only work out where the wrists are
  const { M, P, skin, glove, lod = 0, d1 = [0, 0, 0], d2 = [0, 0, 0] } = o, rake = gun.rake ?? 0.38;
  if (gun.melee) {                                                                                       // closed round a handle that runs along z: the thumb towards the tip, the knuckles on the side that lands
    if (!handsReady()) return { w1: P(0, 0, 0), w2: null, c1: P(0, 0, 0), c2: null, a1: null, a2: null };
    const Mh = rotXAfter(M, -Math.PI / 2 + (o.cock || 0)), g = P(0, 0, 0), H = handMeta('fist'), fl = (v) => [-v[0], v[1], v[2]], at = gun.left && !o.one ? P(0, 0, gun.left) : null;
    put(R, 'fist', false, skin, glove, Mh, g, lod); if (at) put(R, 'fist', true, skin, glove, Mh, at, lod);
    return { w1: xf(Mh, g, H.wrist), w2: at && xf(Mh, at, fl(H.wrist)), c1: g, c2: at, a1: xf(Mh, [0, 0, 0], H.arm), a2: at && xf(Mh, [0, 0, 0], fl(H.arm)) };
  }
  if (handsReady()) {
    const m = gun.meta || {}, h = m.hand || [-0.062, gun.grip + 0.012, rake], Mg = rotXAfter(M, -h[2] + (o.body ? HOLD.turn + (h[2] > 0.5 ? HOLD.stock : 0) : 0)), g = P(d1[0], h[0] + d1[1], h[1] + d1[2]), W = (p) => handMeta(p);
    put(R, 'grip', false, skin, glove, Mg, g, lod);
    let pose = 'cup', Mo = M, at, mir = false;
    if (gun.grip - gun.fore < 0.1) { pose = 'support'; Mo = Mg; at = P(d2[0], h[0] + d2[1], h[1] + d2[2]); }                                 // pistols: over the first hand's fingers
    else if (gun.foreV) { pose = 'grip'; mir = true; Mo = rotXAfter(M, 0.08 + (o.body ? HOLD.foreV : 0)); at = P(d2[0], gun.foreY + d2[1], gun.fore + d2[2]); }          // vertical foregrip
    else { Mo = m3(M, o.body ? CUP3 : CUP); at = P(d2[0], (gun.foreY ?? foreBottom(gun) + 0.0315) - (o.body ? 0 : gun.id === 'sniper' ? 0.022 : 0.008) + d2[1], gun.fore + d2[2]); }
    if (!o.one) put(R, pose, mir, skin, glove, Mo, at, lod);                                       // o.one: the other hand is busy with something else
    const flip = (v) => (mir ? [-v[0], v[1], v[2]] : v);
    return { w1: xf(Mg, g, W('grip').wrist), w2: xf(Mo, at, flip(W(pose).wrist)), c1: g, c2: at, a1: xf(Mg, [0, 0, 0], W('grip').arm), a2: xf(Mo, [0, 0, 0], flip(W(pose).arm)) };
  }
  const Ms = rotXAfter(M, -rake), c1 = P(d1[0], -0.062 + d1[1], gun.grip + 0.012 + d1[2]);
  drawHand(R, 'grip', 1, skin, glove, Ms, c1, lod);
  const w1 = xf(Ms, c1, WRIST.grip);
  let w2, cw;                                                                                                 // cw: palm centre of the off hand
  if (gun.grip - gun.fore < 0.1) {                                                                           // pistols: the off hand wraps the grip from the left
    const c2 = P(d2[0], -0.05 + d2[1], gun.grip + 0.012 + d2[2]), k = 1.12, m = handMesh(R, 'grip', -1, skin, glove, lod);
    R.texture('plain'); R.drawBaked(m, c2[0], c2[1], c2[2], Ms, 0.12, 0, k);
    cw = c2; w2 = xf(Ms, c2, [-WRIST.grip[0] * k, WRIST.grip[1] * k, WRIST.grip[2] * k]);
  } else {                                                                                                  // long guns: cupped under the handguard
    const c2 = P(d2[0], foreBottom(gun) + 0.0315 + d2[1], gun.fore + d2[2]);
    drawHand(R, 'cup', 1, skin, glove, M, c2, lod);
    cw = c2; w2 = xf(M, c2, WRIST.cup);
  }
  return { w1, w2, c1, c2: cw };
}

/** A relaxed, half-curled hand at `wrist` pointing along `dir` (unit vector from elbow to wrist): used for ragdoll arms. side +1 right / -1 left. */
export function drawLooseHand(R, side, skin, glove, wrist, dir, lod = 0) {
  const z = [-dir[0], -dir[1], -dir[2]];
  let y = [0 - z[0] * z[1], 1 - z[1] * z[1], 0 - z[2] * z[1]]; const yl = Math.hypot(y[0], y[1], y[2]);
  if (yl < 0.2) y = [1, 0, 0]; else y = [y[0] / yl, y[1] / yl, y[2] / yl];
  const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  const M = [x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]], w = handsReady() ? handMeta('grip').wrist : WRIST.grip, W = [w[0] * side, w[1], w[2]];
  const pos = [wrist[0] - (M[0] * W[0] + M[3] * W[1] + M[6] * W[2]), wrist[1] - (M[1] * W[0] + M[4] * W[1] + M[7] * W[2]), wrist[2] - (M[2] * W[0] + M[5] * W[1] + M[8] * W[2])];
  drawHand(R, 'grip', side, skin, glove, M, pos, lod); return { M, pos };
}
