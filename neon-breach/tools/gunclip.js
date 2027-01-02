// How deep a gun sinks into the arms, the body and the head of the survivor who holds it. Every point of the gun is taken into the rest space of each bone and compared with the real skin there.
import fs from 'node:fs';
const at = (f) => new URL('../client/models/' + f, import.meta.url), json = (f) => JSON.parse(fs.readFileSync(at(f)));
export const G = json('guns.json'), M = json('models.json');
const NB = 12, NA = 16, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
/** bone -> [start, end] in rest space, and the name of the part for the report. */
const PARTS = { 0: ['pelvis', 'spine', 'body'], 1: ['spine', 'chest', 'body'], 2: ['chest', 'neck', 'body'], 4: ['head', 'headTop', 'head'], 5: ['uaL', 'laL', 'left arm'], 6: ['laL', 'haL', 'left arm'], 8: ['uaR', 'laR', 'right arm'], 9: ['laR', 'haR', 'right arm'] };
/** The skin round each bone: how far out it is, by place along the bone and direction round it. */
export function skinOf(op) {
  const m = M[op], b = fs.readFileSync(at(op + '.bin')), l = m.lods[0], J = m.j, out = {};
  for (const [k, [a, z, part]] of Object.entries(PARTS)) { let u = sub(J[z], J[a]), A = J[a]; if (+k === 0) { A = [A[0], A[1] - 0.05, A[2]]; u = sub(J[z], A); } if (+k === 4) { A = [A[0], A[1] - 0.06, A[2]]; u = sub(J[z], A).map(v => v * 1.25); } const len = Math.hypot(...u); u = unit(u); const e = unit(cross(u, [0, 0, 1])), f = cross(u, e); out[k] = { A, u, e, f, len, part, r: new Float32Array(NB * NA), n: new Uint16Array(NB * NA) }; }
  for (let i = 0; i < l.nv; i++) {
    const o = l.v + i * m.stride; let bw = 0, bi = 0; for (let j = 0; j < 4; j++) if (b[o + 16 + j] > bw) { bw = b[o + 16 + j]; bi = b[o + 12 + j]; }
    const c = out[bi]; if (!c) continue; const p = sub([0, 1, 2].map(q => b.readUInt16LE(o + q * 2) / 65535 * (Array.isArray(m.ext) ? m.ext[q] : m.ext) + m.min[q]), c.A), t = dot(p, c.u) / c.len; if (t < 0 || t >= 1) continue;
    const x = dot(p, c.e), y = dot(p, c.f), q = (t * NB | 0) * NA + ((Math.atan2(y, x) / 6.28319 + 1) * NA % NA | 0); c.r[q] += Math.hypot(x, y); c.n[q]++;
  }
  for (const c of Object.values(out)) for (let i = 0; i < c.r.length; i++) c.r[i] = c.n[i] ? c.r[i] / c.n[i] : 0;
  return out;
}
/** Points all over a gun (its simplest model), one per 12 mm. */
export function gunPoints(id, step = 0.012) {
  const g = G[id], f = fs.readFileSync(at(`guns/${id}.bin`)), [v0, n] = g.parts.lod1 || g.parts.body, st = f.length, seen = new Map(), P = gunVerts(id, f, g); void st;
  for (const p of P) { const k = p.map(v => Math.round(v / step)).join(); if (!seen.has(k)) seen.set(k, p); } void v0; void n; return [...seen.values()];
}
import { gunOf } from './gun-glb.mjs';
function gunVerts(id) { const P = []; for (const m of gunOf(id).meshes) for (const p of m.prims) { const a = p.attrs.POSITION.data, ix = p.index; for (let i = 0; i < ix.length; i += 3) { const t = [0, 1, 2].map(k => [0, 1, 2].map(c => a[ix[i + k] * 3 + c])); P.push(...t, [0, 1, 2].map(c => (t[0][c] + t[1][c] + t[2][c]) / 3)); const long = Math.max(...[0, 1, 2].map(k => Math.hypot(...sub(t[k], t[(k + 1) % 3])))); if (long > 0.03) for (let u = 0; u <= 1; u += 0.1) for (let v = 0; v <= 1 - u; v += 0.1) P.push([0, 1, 2].map(c => t[0][c] * (1 - u - v) + t[1][c] * u + t[2][c] * v)); } } return P; }
/** pose: what poseSoldier gives back; pts: the gun's points in the world. -> { 'right arm': deepest metres, ... } */
export function clip(skin, pose, pts) {
  const out = { body: 0, head: 0, 'left arm': 0, 'right arm': 0 }, n = { ...out };
  for (const [k, c] of Object.entries(skin)) { const R = pose.R[k], T = pose.T[k], J0 = c.J0 || c.A; for (const w of pts) {
    const d = sub(w, T), p = [0, 1, 2].map(i => R[i * 3] * d[0] + R[i * 3 + 1] * d[1] + R[i * 3 + 2] * d[2] + c.j[i] - c.A[i]), t = dot(p, c.u) / c.len; if (t < 0 || t >= 1) continue; void J0;
    const x = dot(p, c.e), y = dot(p, c.f), r = c.r[(t * NB | 0) * NA + ((Math.atan2(y, x) / 6.28319 + 1) * NA % NA | 0)], in_ = r - Math.hypot(x, y); if (in_ > 0.004) { n[c.part]++; if (in_ > out[c.part]) out[c.part] = in_; }
  } }
  return { deep: out, n };
}
export function prepare(op) { const s = skinOf(op), J = M[op].j, N = { 0: 'pelvis', 1: 'spine', 2: 'chest', 4: 'head', 5: 'uaL', 6: 'laL', 8: 'uaR', 9: 'laR' }; for (const k in s) s[k].j = J[N[k]]; return s; }
