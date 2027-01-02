// WebGL1 renderer (no libraries). Textured, shadowed, rounded-mesh renderer:
//  - procedural textures with mipmaps + anisotropic filtering (textures.js)
//  - static map mesh with world-space UVs and baked vertex AO (mapmesh.js)
//  - one baked sun shadow map for the static world, soft 3x3 PCF
//  - smooth primitives (sphere/cylinder/capsule/rounded box) for characters, weapons and props (geom.js)

import { CITY_FS } from './citysky.js';
import { stainsOf } from './gorescape.js';
import { buildTextures } from './textures.js';
import { createPost, TONE } from './post.js';
import { createPBR } from './pbr.js';
import { loadGLB, readGLB, uploadGLB, freeGLB, mat } from './glb.js';
import { createModels } from './models.js';
import * as G from './geom.js';
import { buildMapMesh, setCar, setProps, AWNING } from './mapmesh.js';
import { createRain, ROOF_GLSL } from './rain.js';
import { noteAtlas, noteMesh } from './notes.js';

// ------------------------------------------------------------------ tiny matrix helpers (column-major)
export const M4 = {
  ident() { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
  perspective(out, fovY, aspect, near, far) {
    const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect; out[5] = f; out[10] = (far + near) * nf; out[11] = -1; out[14] = 2 * far * near * nf;
    return out;
  },
  mul(out, a, b) {
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
    return out;
  },
  /** View matrix for a camera at (x,y,z) looking along yaw/pitch with optional roll (lean). */
  view(out, x, y, z, yaw, pitch, roll = 0) {
    // world->camera = Rz(-roll) * Rx(-pitch) * Ry(-yaw) * T(-pos)
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    // right, up, forward(-z) basis of the camera in world space
    const rx = cy, ry = 0, rz = -sy;                                  // yaw only right
    const fx = -sy * cp, fy = sp, fz = -cy * cp;                       // forward
    const ux0 = sy * sp, uy0 = cp, uz0 = cy * sp;                      // up (before roll)
    // apply roll around forward
    const Rx = rx * cr + ux0 * sr, Ry = ry * cr + uy0 * sr, Rz = rz * cr + uz0 * sr;
    const Ux = -rx * sr + ux0 * cr, Uy = -ry * sr + uy0 * cr, Uz = -rz * sr + uz0 * cr;
    out[0] = Rx; out[4] = Ry; out[8] = Rz;  out[12] = -(Rx * x + Ry * y + Rz * z);
    out[1] = Ux; out[5] = Uy; out[9] = Uz;  out[13] = -(Ux * x + Uy * y + Uz * z);
    out[2] = -fx; out[6] = -fy; out[10] = -fz; out[14] = (fx * x + fy * y + fz * z);
    out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
    return out;
  },
};

const GRAINY = new Set(['asphalt', 'concrete', 'sand', 'dirt', 'grass', 'rust']);                 // no pattern of their own (uLaid)
export const MATERIALS = {
  floor: [0.30, 0.32, 0.36], wall: [0.46, 0.49, 0.55], metal: [0.38, 0.42, 0.50], crate: [0.62, 0.45, 0.24],
  accent: [0.15, 0.55, 0.75], marble: [0.80, 0.78, 0.74], stone: [0.58, 0.55, 0.50], grass: [0.27, 0.46, 0.22],
  hedge: [0.14, 0.38, 0.17], dark: [0.16, 0.17, 0.20], glow: [0.30, 0.95, 0.85],
  asphalt: [0.20, 0.21, 0.22], sand: [0.72, 0.64, 0.45], brick: [0.55, 0.30, 0.24], wood: [0.45, 0.31, 0.18], rust: [0.52, 0.31, 0.18],
  concrete: [0.55, 0.55, 0.53], olive: [0.30, 0.36, 0.22], blue: [0.18, 0.31, 0.50], red: [0.58, 0.19, 0.16], dirt: [0.40, 0.31, 0.21], leaf: [0.17, 0.36, 0.13],
};

// strength of the shader micro-relief per map material
// glossiness per map material (uSpec): sun glint, fresnel reflection of the sky, dynamic-light highlights
const SPEC = { carpaint: 0.5, carglass: 1.3, metal: 0.55, rust: 0.18, marble: 0.5, floor: 0.3, dark: 0.35, accent: 0.4, asphalt: 0.12, stone: 0.12, concrete: 0.08, blue: 0.4, red: 0.4, olive: 0.3, leaf: 0.1, hedge: 0.06, wood: 0.1, brick: 0.06 };
// how much of a ground material can stand under water, for the puddles and their reflections (HDR path)
const WET = { asphalt: 1, concrete: 0.55, stone: 0.7, floor: 0.35, dirt: 0.45, sand: 0.2, metal: 0.4, brick: 0.4 };
const MICRO = { carpaint: 0, carglass: 0, rock: 0.7, hedge: 0.6, leaf: 0.6, wood: 0.55, grass: 0.4, dirt: 0.55, sand: 0.45, stone: 0.4, brick: 0.35, concrete: 0.4, marble: 0.2, wall: 0.3, metal: 0.25, rust: 0.4, crate: 0.3, floor: 0.2, asphalt: 0.5, plain: 0.3, hay: 0.5 };

const VS = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol; attribute vec2 aUV; uniform float uColK;
uniform mat4 uVP; uniform mat4 uModel; uniform mat3 uRot; uniform vec3 uInvS; uniform mat4 uLightVP; uniform float uUVMul; uniform float uOutline; uniform vec3 uCam;
varying vec3 vWorld; varying vec3 vNor; varying vec3 vCol; varying vec2 vUV; varying vec4 vLP; varying vec3 vObj;
void main(){
  vObj = aPos; vec4 w = uModel * vec4(aPos,1.0);
  vWorld = w.xyz; vNor = uRot * (aNor * uInvS); vCol = aCol * uColK; vUV = aUV * uUVMul; vLP = uLightVP * w;
  if (uOutline > 0.0) { float dd = length(w.xyz - uCam); w.xyz += normalize(vNor) * uOutline * (1.0 + dd * 0.045); }
  gl_Position = uVP * w;
}`;

const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
//TONE
varying vec3 vWorld; varying vec3 vNor; varying vec3 vCol; varying vec2 vUV; varying vec4 vLP;
uniform sampler2D uTex; uniform float uCut; uniform sampler2D uShadow;
uniform vec3 uTint; uniform float uUseTint; uniform float uEmit; uniform float uAlpha; uniform float uSpec;
uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uSky; uniform vec3 uGnd;
uniform vec3 uFog; uniform vec2 uFogRange; uniform vec3 uCam; uniform float uFogOn; uniform float uMist; uniform float uTime2;
uniform float uBright; uniform float uLight; uniform float uFlash; uniform float uDark;
#define NL 8
#ifdef GUNFX
varying vec3 vObj; uniform float uFinish;
#endif
uniform vec4 uLP[NL]; uniform vec3 uLC[NL]; uniform vec4 uLD[NL];   // dynamic lights: pos+radius, colour*intensity, spot dir+cone (cone<-1 = point)
uniform float uMicro; uniform sampler2D uDet; uniform float uDetOn;
uniform float uShadowOn; uniform float uShadowTexel; uniform float uShadowQ; uniform float uRim; uniform float uOutlineOn;
#ifdef HDR
uniform float uWorld; uniform float uWet; uniform float uCar; uniform float uLaid;
${ROOF_GLSL}vec2 ring(vec2 p, float s, float t){ vec2 i = floor(p), f = fract(p) - 0.5; float h = fract(sin(dot(i, vec2(127.1, 311.7)) + s) * 43758.5453), k = t * (1.1 + 0.6 * h) + h * 9.0, c = floor(k), u = k - c; vec2 d = f - (vec2(fract(h * 17.0 + c * 0.37), fract(h * 31.0 + c * 0.71)) - 0.5) * 0.5; float r = length(d), w = sin((r - u * 0.42) * 62.0) * smoothstep(0.07, 0.0, abs(r - u * 0.42)) * (1.0 - u); return d / max(r, 0.01) * w; }      // where a drop has just hit the water                                                 // uWorld: 1 = the map itself; uWet: how much of this material can stand under water
/** One light on one surface: Lambert plus GGX highlight (Smith visibility, Schlick fresnel), in the game's light units. */
vec3 brdf(vec3 n, vec3 v, vec3 l, vec3 alb, vec3 f0, float rough, vec3 bleed){
  float nl = dot(n, l), nv = max(dot(n, v), 0.02); vec3 h = normalize(l + v); float nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0), a = rough * rough, a2 = a * a;
  float d = nh * nh * (a2 - 1.0) + 1.0, D = a2 / max(d * d, 1e-6), k = a * 0.5, L = max(nl, 0.0), G = 0.25 / ((L * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0), wrap = clamp((vec3(nl) + bleed) / (1.0 + bleed), 0.0, 1.0);      // bleed: light that enters skin and comes out past the edge of the shadow, red furthest
  return alb * wrap * (1.0 - F) + min(D * G * L, 24.0) * F;
}
/** Split-sum environment term (Karis' fit). */
vec3 envBrdf(vec3 f0, float rough, float nv){ vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04); float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; vec2 ab = vec2(-1.04, 1.04) * a + r.zw; return f0 * ab.x + ab.y; }
#endif
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
// value noise with analytic gradient: x = noise, yzw = d/dp
vec4 vnoise3(vec3 x){
  vec3 i = floor(x), f = fract(x), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = h3(i), b = h3(i + vec3(1.0,0.0,0.0)), c = h3(i + vec3(0.0,1.0,0.0)), d = h3(i + vec3(1.0,1.0,0.0));
  float e = h3(i + vec3(0.0,0.0,1.0)), f2 = h3(i + vec3(1.0,0.0,1.0)), g = h3(i + vec3(0.0,1.0,1.0)), h = h3(i + vec3(1.0,1.0,1.0));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f2, k7 = -a + b + c - d + e - f2 - g + h;
  return vec4(a + k1*u.x + k2*u.y + k3*u.z + k4*u.x*u.y + k5*u.y*u.z + k6*u.z*u.x + k7*u.x*u.y*u.z,
              du * vec3(k1 + k4*u.y + k6*u.z + k7*u.y*u.z, k2 + k5*u.z + k4*u.x + k7*u.z*u.x, k3 + k6*u.x + k5*u.y + k7*u.x*u.y));
}
uniform sampler2D uDyn; uniform mat4 uDynVP; uniform float uDynOn;
uniform sampler2D uFsh; uniform vec4 uFshP; uniform vec3 uFshL;   // the shadows one fire throws: where from + how far; which light it is, and how its flicker shifts them
float unpackD(vec4 c){ return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }
/** Four square views round the fire (x-, x+ over z-, z+), side by side in one picture. */
#ifdef SKIN
#define OWN 0.12
#else
#define OWN 0.05
#endif
float fireSh(vec3 w, vec3 n){ vec3 d = w + n * 0.07 - uFshP.xyz; float x = step(abs(d.z), abs(d.x)), m = mix(abs(d.z), abs(d.x), x); vec2 p = vec2(mix(d.x, d.z, x), d.y) / max(m, 0.01) + uFshL.yz; if (m < 0.35 || abs(p.y) > 0.99 || m > uFshP.w * 0.98) return 1.0;
  vec2 c = vec2(1.0 - x, step(0.0, mix(d.z, d.x, x))); const float N0 = 0.3; float f = uFshP.w, g = m - OWN - 0.012 * m, z = ((f + N0) / (f - N0) - 2.0 * f * N0 / ((f - N0) * g)) * 0.5 + 0.5, s = 0.0, k = 0.0022 + 0.0007 * m;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += z > unpackD(texture2D(uFsh, (clamp(p * 0.5 + 0.5 + vec2(float(i), float(j)) * k, 0.003, 0.997) + c) * 0.5)) ? 0.0 : 1.0; return s / 9.0; }
float shadowAt(float ndl){
  vec3 p = vLP.xyz / vLP.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float bias = 0.0012 + 0.0035 * (1.0 - ndl);
  if (uShadowQ < 0.5) return (p.z - bias > unpackD(texture2D(uShadow, p.xy))) ? 0.0 : 1.0;
  float s = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    float d = unpackD(texture2D(uShadow, p.xy + vec2(float(i), float(j)) * uShadowTexel * 1.3));
    s += (p.z - bias > d) ? 0.0 : 1.0;
  }
  return s / 9.0;
}
// shadows of everything that moves (redrawn every frame around the camera): 1 = open, 0 = covered
float dynAt(vec3 w, vec3 n){
#ifdef SKIN
  w += n * 0.04 - normalize(vec3(uDynVP[0].z, uDynVP[1].z, uDynVP[2].z)) * 0.20;                       // a body does not draw the steps of its own shadow on itself
#endif
  vec4 q = uDynVP * vec4(w + n * 0.035, 1.0); vec3 p = q.xyz * 0.5 + 0.5; vec2 e = min(p.xy, 1.0 - p.xy); if (min(e.x, e.y) <= 0.002 || p.z > 1.0) return 1.0;
  float s = 0.0; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += p.z - 0.0016 > unpackD(texture2D(uDyn, p.xy + vec2(float(i), float(j)) * 0.0011)) ? 0.0 : 1.0;
  return mix(1.0, s / 9.0, smoothstep(0.0, 0.08, min(e.x, e.y)));
}
void main(){
  if (uOutlineOn > 0.5) {
    vec3 oc = vec3(0.055, 0.045, 0.05) * uBright;
    if (uFogOn > 0.5) { float d0 = length(vWorld - uCam); oc = mix(oc, uFog, clamp((d0 - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0)); }
    gl_FragColor = vec4(SCR(oc), 1.0); return;
  }
  vec3 n = normalize(vNor);
  if (uCut > 0.5 && texture2D(uTex, vUV).a < 0.45) discard;                           // paper and paint on the walls
  vec3 base = texture2D(uTex, vUV).rgb * mix(vCol, uTint, uUseTint);
  float glossy = uSpec;
#ifdef HDR
  vec3 gn = n; float wet = 0.0, damp = 0.0;
#ifndef SKIN
  if (uWorld > 0.5) {                                   // break up the tiling: the same surface again at another scale and angle, large pale and dark patches, dirt that gathers low on walls and runs down them
    // uLaid: brick, blocks, planks and tiles only get the blurred tone of that second copy, or its joints would cross the wall as giant slanting bricks
    vec4 big = vnoise3(vWorld * 0.31), mid = vnoise3(vWorld * vec3(1.35, 0.55, 1.35) + 4.0); float side = 1.0 - smoothstep(0.3, 0.7, abs(gn.y));
    vec3 t2 = texture2D(uTex, mat2(0.83, -0.56, 0.56, 0.83) * vUV * 0.37 + 0.31, uLaid).rgb; float l2 = dot(t2, vec3(0.333)), l1 = dot(texture2D(uTex, vUV, 5.0).rgb, vec3(0.333));
    base *= mix(1.0, clamp(l2 / max(l1, 0.02), 0.55, 1.5), 0.45 * smoothstep(0.25, 0.75, mid.x)) * (0.80 + 0.40 * big.x);
    base = mix(base, base * vec3(0.90, 0.97, 1.04), smoothstep(0.55, 0.8, big.x) * 0.6);
    float run = vnoise3(vec3(vWorld.x * 2.6, vWorld.y * 0.16, vWorld.z * 2.6)).x; base *= 1.0 - side * 0.42 * smoothstep(0.58, 0.82, run) * smoothstep(0.35, 0.65, big.x);
    float foot = vWorld.y < -0.2 ? 9.0 : vWorld.y; base *= mix(vec3(1.0), vec3(0.50, 0.46, 0.42), side * smoothstep(0.75, 0.0, foot + (mid.x - 0.5) * 0.7) * 0.75);
    if (uCar > 0.5) {                                   // a car that has stood in the street for weeks: dust settled on top and streaked by rain, road dirt along the sills, rust where the paint gave way. 1 = paint, 2 = glass
      float upw = smoothstep(0.45, 0.95, gn.y), cs = 1.0 - smoothstep(0.35, 0.8, abs(gn.y)), hh = vWorld.y < -0.2 ? 1.0 : vWorld.y, lowd = 1.0 - smoothstep(0.18, 0.72, hh); vec4 a = vnoise3(vWorld * 2.1 + 9.0), b = vnoise3(vWorld * 8.3); float fine = vnoise3(vWorld * 88.0).x, grit = vnoise3(vWorld * 31.0).x, runs = vnoise3(vec3(vWorld.x * 19.0, vWorld.y * 0.8, vWorld.z * 19.0)).x;
      base = texture2D(uTex, vUV).rgb * vCol * (uCar < 1.5 ? 0.93 + 0.14 * fine : 1.0); glossy = 1.28;
      float dust = clamp(upw * (0.22 + 0.62 * a.x) * (0.55 + 0.7 * b.x) + cs * 0.55 * smoothstep(0.52, 0.86, runs) * (0.4 + a.x) + lowd * (0.30 + 0.75 * b.x) * (0.6 + 0.6 * grit), 0.0, 0.88);
      base = mix(base, vec3(0.098, 0.086, 0.070) * (0.65 + 0.5 * b.x + 0.3 * fine), dust * (uCar < 1.5 ? 0.80 : 0.62)); glossy *= 1.0 - 0.9 * dust;
      if (uCar < 1.5) { float ru = smoothstep(0.640, 0.690, a.x * 0.50 + b.x * 0.32 + grit * 0.18 + 0.07 * lowd), hal = smoothstep(0.590, 0.650, a.x * 0.50 + b.x * 0.32 + grit * 0.18 + 0.07 * lowd); base = mix(base, base * vec3(0.75, 0.55, 0.42), hal * 0.7); base = mix(base, mix(vec3(0.060, 0.022, 0.010), vec3(0.165, 0.062, 0.022), fine * 0.7 + grit * 0.4), ru); glossy *= 1.0 - ru; }
    }
    if (uWet > 0.0 && gn.y > 0.85) { float q = big.x * 0.62 + vnoise3(vec3(vWorld.x * 0.95, 7.0, vWorld.z * 0.95)).x * 0.28 + mid.x * 0.10; damp = smoothstep(0.30, 0.58, q) * uWet; wet = smoothstep(0.535, 0.60, q) * uWet; }
  }
#endif
#endif
  if (uDetOn > 0.0) {                                   // baked relief (client/textures/*.d.webp): slope along the texture axes, and how wet or polished the spot is
    vec3 dt = texture2D(uDet, vUV).xyz, an = abs(n); vec2 g = (dt.xy - 0.5) * 2.0;
    vec3 tu = an.x > 0.7 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), tv = an.y > 0.7 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    n = normalize(n + (tu * g.x + tv * g.y) * uDetOn); glossy = dt.z * 1.5;
  }
#ifdef HDR
  float soaked = 0.0; vec3 runs = vec3(0.0); vec2 rip = vec2(0.0);
  if (uRain > 0.0 && uEmit < 0.5) {                     // out in the rain: darker, smoother, water standing in the hollows with rings in it, and water running down whatever is upright. Nothing of it under a roof
    soaked = uRain * (1.0 - smoothstep(0.08, 0.26, roofAt(vWorld.xz + gn.xz * 0.38) - vWorld.y));
    if (soaked > 0.01) {
      float flatK = smoothstep(0.75, 0.95, gn.y), sideK = 1.0 - smoothstep(0.3, 0.7, abs(gn.y)), por = uWet > 0.0 ? 1.0 : 0.0; base *= 1.0 - soaked * mix(0.10, 0.20, por);
      if (flatK > 0.0 && por > 0.5) { float q = vnoise3(vWorld * 0.31).x * 0.58 + vnoise3(vec3(vWorld.x * 0.95, 7.0, vWorld.z * 0.95)).x * 0.30 + vnoise3(vWorld * 2.3).x * 0.12 + (0.36 - dot(texture2D(uTex, vUV).rgb, vec3(0.333))) * 0.28; wet = max(wet, smoothstep(0.455, 0.52, q) * flatK * soaked); damp = max(damp, soaked * flatK * 0.9);
        float dr = length(uCam - vWorld); if (wet > 0.05 && dr < 16.0) rip = (ring(vWorld.xz * 3.4, 0.0, uTime2) + ring(vWorld.xz * 2.5 + 3.7, 5.0, uTime2) + ring(vWorld.xz * 5.1 + 1.3, 9.0, uTime2) * 0.7) * smoothstep(16.0, 7.0, dr) * wet; }
#ifdef SKIN
      if (sideK > 0.0 && length(uCam - vWorld) < 14.0) { float yy = vRest.y, c1 = vnoise3(vec3(vRest.x * 46.0, yy * 2.2, vRest.z * 46.0)).x, h1 = vnoise3(vec3(vRest.x * 30.0, yy * 4.5 + uTime2 * 1.1, vRest.z * 30.0)).x; vec4 a = vnoise3(vec3(vRest.x * 95.0 + h1 * 1.5, yy * 7.0 + uTime2 * 1.6, vRest.z * 95.0)); runs = (a.yzw - gn * dot(gn, a.yzw)) * vec3(1.0, 0.3, 1.0) * 0.15 * smoothstep(0.46, 0.66, c1) * smoothstep(0.34, 0.62, h1) * sideK * soaked; }      // threads of water running down cheeks and coats, fixed to the body
#else
      if (sideK > 0.0 && length(uCam - vWorld) < 18.0) { vec4 a = vnoise3(vec3(vWorld.x * 21.0, vWorld.y * 1.3 + uTime2 * 1.9, vWorld.z * 21.0)), b = vnoise3(vec3(vWorld.x * 4.0, vWorld.y * 0.35 + uTime2 * 0.12, vWorld.z * 4.0)); runs = (a.yzw - gn * dot(gn, a.yzw)) * vec3(1.0, 0.25, 1.0) * 0.09 * smoothstep(0.48, 0.70, b.x) * smoothstep(0.35, 0.75, a.x) * sideK * soaked; }
#endif
    }
  }
#endif
  float flesh = 0.0;
#ifdef HDR
  if (uSpec > 1.9) {                                    // wet meat (the Tether's tongue): buds and veins that move with it, and spit standing in the hollows. vUV.x runs round it, vUV.y along it
    float q = vUV.x * 6.28318; vec3 m = vec3(cos(q), sin(q), vUV.y * 8.3); vec4 a = vnoise3(m * 1.3), b = vnoise3(m * 4.6 + 3.7), c = vnoise3(m * 11.0 + 9.1); float pool = smoothstep(0.50, 0.72, a.x);
    vec3 g = b.yzw * 0.85 + c.yzw * 0.55; n = normalize(n - (g - n * dot(g, n)) * 0.42 * (1.0 - 0.75 * pool)); flesh = mix(0.30, 0.11, pool);
    base *= (0.45 + 0.75 * b.x + 0.35 * c.x) * mix(1.0, 0.6, pool); base = mix(base, base * vec3(0.55, 0.5, 0.8), smoothstep(0.60, 0.68, abs(a.x - 0.42) + 0.5)); glossy = 1.3;
  }
#endif
  if (uMicro > 0.0) {                                   // procedural micro-relief in world space: three octaves of gradient noise bend the normal and mottle the albedo
    float dM = length(uCam - vWorld), fadeM = 1.0 - smoothstep(10.0, 28.0, dM);
    if (fadeM > 0.0) {
      vec4 m1 = vnoise3(vWorld * 7.0), m2 = vnoise3(vWorld * 23.0 + 3.1);
      vec3 gr = m1.yzw * 0.62 + m2.yzw * 0.38; float hv = m1.x * 0.62 + m2.x * 0.38;
      if (dM < 12.0) { vec4 m3 = vnoise3(vWorld * 61.0 + 7.7); gr = m1.yzw * 0.5 + m2.yzw * 0.3 + m3.yzw * 0.2; hv = m1.x * 0.5 + m2.x * 0.3 + m3.x * 0.2; }   // finest octave only up close
      n = normalize(n - (gr - n * dot(gr, n)) * 0.5 * uMicro * fadeM);
      base *= 1.0 + (hv - 0.5) * 0.5 * uMicro * fadeM;
    }
  }
#ifdef GUNFX
  float metal = 0.0, gunRough = 0.0, lumG = dot(base, vec3(0.333));
  if (uFinish > 0.5) {                                  // the gun in your hands: 1 = steel, 2 = moulded polymer, 3 = oiled wood, 6 = brass, 7 = coated glass. Grain, wear and scratches sit in the gun's own space; vUV.x is how sharply the surface bends there (client/gunmodels.js)
    vec4 a1 = vnoise3(vObj * 55.0), a2 = vnoise3(vObj * vec3(420.0, 420.0, 60.0)), a3 = vnoise3(vObj * 1300.0), a5 = vnoise3(vObj * 17.0 + 2.7); float lumC = dot(base, vec3(0.333)), bend = vUV.x;
    float edge = smoothstep(1.5, 3.4, bend), patchy = a5.x * 0.55 + a1.x * 0.45;
    if (uFinish < 1.5) {
      float white = smoothstep(0.42, 0.66, lumC), dark = 1.0 - white, hair = vnoise3(vObj * vec3(950.0, 950.0, 38.0) + a5.x * 3.0).x, hair2 = vnoise3(vObj * vec3(60.0, 820.0, 820.0) + 5.0).x;
      float line = smoothstep(0.84, 0.90, hair) * smoothstep(0.52, 0.72, a1.x) + smoothstep(0.87, 0.92, hair2) * smoothstep(0.60, 0.75, a5.x) * 0.7;                                  // scratches: along the barrel, and a few across
      float wear = clamp(edge * smoothstep(0.30, 0.52, patchy + (a3.x - 0.5) * 0.24), 0.0, 1.0) * mix(1.0, 0.25, white), halo = smoothstep(0.6, 2.4, bend) * 0.30 + wear;
      float grime = smoothstep(0.54, 0.74, a5.x * 0.6 + a1.x * 0.4) * dark;
      vec3 blued = vec3(lumC) * mix(vec3(1.0, 1.0, 1.0), vec3(1.08, 1.0, 0.90), a5.x) * 0.115, nickel = base * vec3(0.66, 0.655, 0.64);
      base = mix(blued, nickel, white) * (0.88 + 0.22 * a1.x) * (0.96 + 0.08 * mix(a3.x, a2.x, white)); base *= 1.0 - 0.30 * grime;
      base = mix(base, vec3(0.56, 0.545, 0.52), clamp(wear * 0.90 + line * 0.16 * dark, 0.0, 1.0)); base = mix(base, vec3(0.13, 0.060, 0.026), smoothstep(0.66, 0.78, a1.x) * edge * dark * 0.45);      // bright where it has rubbed through, a little rust beside it
      n = normalize(n + (a3.yzw * 0.014 * (1.0 - wear) + a1.yzw * 0.007 + vec3(0.0, 1.0, 0.0) * line * 0.06)); metal = mix(1.30, 1.48, max(wear, white)) - grime * 0.25;
      gunRough = clamp(mix(0.35, 0.26, white) + (a5.x - 0.5) * 0.20 + grime * 0.20 - halo * 0.10 - line * 0.06, 0.16, 0.70);                                                                          // fingers and oil: some of it shines, some does not
    } else if (uFinish < 2.5) {
      float wear = edge * smoothstep(0.40, 0.66, patchy); base *= 0.50 * (0.94 + 0.12 * a3.x) * (0.91 + 0.18 * a1.x); base = mix(base, base * 1.9 + 0.020, wear * 0.75); base *= 1.0 - 0.25 * smoothstep(0.55, 0.75, a5.x);
      n = normalize(n + a3.yzw * 0.060 * (1.0 - wear)); metal = 0.0; gunRough = clamp(0.70 + (a5.x - 0.5) * 0.16 - wear * 0.20, 0.45, 0.85);
    } else if (uFinish < 3.5) {
      // straight-grained walnut: long fibres, a slow flame across them where the plank was cut through its rings, fine dark pores. Everything runs the length of the gun
      vec3 w = vObj; float bow = vnoise3(vec3(w.x * 14.0, w.y * 14.0, w.z * 5.0) + 3.0).x, flame = 0.5 + 0.5 * sin((w.y * 210.0 + w.x * 90.0) + bow * 9.0 + w.z * 7.0), fibre = vnoise3(vec3(w.x * 420.0, w.y * 420.0, w.z * 9.0)).x * 0.6 + vnoise3(vec3(w.x * 1100.0, w.y * 1100.0, w.z * 24.0)).x * 0.4; vec4 pv = vnoise3(vec3(w.x * 900.0, w.y * 900.0, w.z * 42.0) + 11.0); float pore = smoothstep(0.66, 0.80, pv.x), wear = edge * smoothstep(0.42, 0.64, patchy);
      base *= mix(vec3(0.50, 0.42, 0.36), vec3(1.06, 1.0, 0.94), smoothstep(0.10, 0.90, flame * 0.45 + fibre * 0.62)); base *= 1.0 - 0.42 * pore; base = mix(base, base * vec3(1.6, 1.5, 1.35) + 0.012, wear * 0.8); base = mix(base, base * vec3(0.52, 0.46, 0.42), smoothstep(0.62, 0.78, a5.x) * 0.45);
      n = normalize(n + vec3(pv.y, pv.z, 0.0) * 0.06 + vec3(fibre - 0.5) * vec3(0.10, 0.10, 0.0) - vec3(0.0, 1.0, 0.0) * pore * 0.06); metal = 0.0; gunRough = clamp(0.58 + pore * 0.20 + wear * 0.15 + (a5.x - 0.5) * 0.14, 0.42, 0.82);
    }
    else if (uFinish > 6.5) { float f = pow(1.0 - clamp(dot(n, normalize(uCam - vWorld)), 0.0, 1.0), 1.4); base = mix(vec3(0.010, 0.016, 0.030), vec3(0.10, 0.035, 0.13), f); metal = 1.5; gunRough = 0.10; }
    else if (uFinish > 5.5) { base = base * vec3(1.15, 0.98, 0.72) * (0.72 + 0.5 * a1.x); metal = 1.5; gunRough = 0.28 + 0.3 * a5.x; n = normalize(n + a2.yzw * 0.03); }
    else if (uFinish < 4.5) { vec3 wv = sin(vObj * 3600.0); base *= (0.86 + 0.28 * a3.x) * (0.90 + 0.20 * a1.x) * (0.94 + 0.06 * wv.x * wv.y * wv.z); n = normalize(n + a3.yzw * 0.11); }      // glove cloth
    else { vec4 a4 = vnoise3(vObj * 2400.0); base *= mix(vec3(0.90, 0.84, 0.82), vec3(1.06, 1.05, 1.04), a1.x) * (0.94 + 0.12 * a4.x); n = normalize(n + a4.yzw * 0.05 + a3.yzw * 0.03); }                       // skin: pores and uneven flush
  }
#endif
#ifdef HDR
  {
    vec3 V = normalize(uCam - vWorld), Ls = normalize(uSun); float ndl = max(dot(n, Ls), 0.0), sh = uShadowOn > 0.5 ? shadowAt(ndl) : 1.0, ds = uDynOn > 0.5 ? dynAt(vWorld, n) : 1.0; sh *= mix(0.25, 1.0, ds);
    base *= 1.0 - 0.45 * max(damp * 0.7, wet); n = normalize(mix(n, gn, wet * 0.94)); if (soaked > 0.0) n = normalize(n + runs + vec3(rip.x, 0.0, rip.y) * 0.24); float rough = clamp(0.93 - 0.52 * glossy, 0.24, 0.95), metalK = 0.0, dist = length(uCam - vWorld);
    rough = mix(mix(rough, min(rough, 0.42), damp), 0.10 + min(dist * 0.004, 0.12), wet); rough = mix(rough, min(rough, 0.30), soaked * 0.85); if (flesh > 0.0) rough = flesh; vec3 bleed = vec3(0.0);
#ifdef SKIN
    if (isEye) rough = 0.07; else if (isHair) rough = mix(0.62, 0.34, soaked); else if (soaked > 0.01) rough = mix(rough, (part > 0.5 && part < 2.5 ? 0.52 : 0.15) + 0.10 * vnoise3(vRest * 23.0).x, soaked * 0.92);                                          // wet through: skin and leather as smooth as the water on them
#endif
#ifdef GUNFX
    metalK = clamp(metal * 0.62, 0.0, 0.92); if (gunRough > 0.0) rough = gunRough;
#endif
#ifdef SKIN
    { float warm = clamp((base.r - base.b) * 2.6, 0.0, 1.0); bleed = vec3(0.42, 0.13, 0.08) * (0.35 + 0.65 * warm) + vec3(0.30, 0.06, 0.03) * skinT; if (isEye || isHair) bleed = vec3(0.0); }
#endif
    vec3 f0 = mix(vec3(0.04), max(base, vec3(0.12)), metalK), alb = base * (1.0 - metalK * 0.8), amb = mix(uGnd, uSky, 0.5 + 0.5 * n.y) * vec3(0.92, 0.97, 1.08) * 0.62 * uLight; float nv = max(dot(n, V), 0.02), shade = 1.0;
#ifdef SKIN
    ao = pow(ao, 0.8); amb *= ao; shade = mix(0.25, 1.0, ao) * (isEye ? 2.2 : 1.0);
#endif
    vec3 col = alb * amb * mix(0.45, 1.0, ds) + alb * uSunCol * uLight * 0.10 * smoothstep(0.12, 0.82, dot(n, Ls) * 0.55 + 0.45);
    vec3 Rv = reflect(-V, n), env = mix(uGnd * 0.75, uSky * 1.3, smoothstep(-0.2, 0.5, Rv.y)) * 0.62 * uLight + uFog * 2.0 * (1.0 - abs(Rv.y)); col += env * envBrdf(f0, rough, nv) * (0.35 + 0.65 * ds) * mix(1.0, 0.45, wet) * shade;
    col += brdf(n, V, Ls, alb, f0, rough, bleed) * uSunCol * vec3(1.06, 1.0, 0.9) * uLight * 1.12 * sh;
    for (int i = 0; i < NL; i++) {
      vec3 lc = uLC[i]; if (lc.x + lc.y + lc.z <= 0.0) continue;
      vec3 d = uLP[i].xyz - vWorld; float r = length(d), rad = uLP[i].w; if (r >= rad) continue; vec3 l = d / max(r, 0.001);
      float w = 1.0 - pow(r / rad, 4.0), att, cone = 1.0; w *= w;                         // falls off with the square of the distance, faded out at the lamp's reach
      if (uLD[i].w > -1.0) { float a = dot(-l, uLD[i].xyz), t = clamp((a - uLD[i].w) / (1.0 - uLD[i].w), 0.0, 1.0); cone = smoothstep(0.0, 0.22, t) * 0.26 + pow(t, 1.6) * (1.0 + 0.07 * sin(t * 26.0)); att = 1.18 * w / (1.0 + 0.016 * r * r); }      // a torch: hot middle, faint rings, soft spill
      else { att = 1.5 * w / (1.0 + 0.13 * r * r); cone = abs(float(i) - uFshL.x) < 0.5 ? mix(0.16, 1.0, fireSh(vWorld, n)) : mix(0.3, 1.0, ds); }
      vec3 E = lc * att * cone * 1.32; col += brdf(n, V, l, alb, f0, rough, bleed) * E + alb * E * 0.085;
#ifdef SKIN
      if (!isEye) col += base * vec3(0.9, 0.22, 0.10) * E * (pow(clamp(dot(V, -l), 0.0, 1.0), 4.0) * 0.30 * pow(1.0 - nv, 2.0) + skinT * (0.10 + 0.90 * pow(clamp(dot(V, -l) * 0.5 + 0.5, 0.0, 1.0), 3.0)) * clamp(0.45 - 0.55 * dot(n, l), 0.0, 1.0) * 1.1);       // thin places - ears, nose, fingers - glow with a lamp behind them
#endif
    }
    if (uRim > 0.0) col += (uSky * 0.5 + uSunCol * 0.25) * pow(1.0 - nv, 4.0) * uRim * uLight;
#ifdef GUNFX
    if (uFinish > 0.5) {                                 // what the gun in your hands reflects: a pale strip of sky overhead, something warm low on the left, the dark street, all of it softer on a rougher spot
      vec3 rr = Rv; float sf = mix(0.10, 0.75, rough), strip = smoothstep(sf, 0.0, abs(rr.y - 0.62 - rr.x * 0.25)) * smoothstep(-0.9, 0.3, rr.x * 0.4 - rr.z), warm = smoothstep(sf + 0.35, 0.0, length(rr - normalize(vec3(-0.80, 0.10, 0.45)))), cool = smoothstep(sf + 0.35, 0.0, length(rr - normalize(vec3(0.85, 0.25, 0.25))));
      vec3 studio = vec3(0.045, 0.046, 0.050) + vec3(1.25, 1.22, 1.16) * strip + vec3(1.20, 0.72, 0.34) * warm * 0.60 + vec3(0.20, 0.27, 0.40) * cool * 0.5; studio *= smoothstep(-0.65, 0.10, rr.y) * 0.85 + 0.15;
      studio *= uFinish < 1.5 ? mix(0.30, 1.55, smoothstep(-0.055, 0.075, vObj.y + 0.10 * (vnoise3(vObj * 9.0).x - 0.5) * (1.0 - rough))) * mix(0.75, 1.20, smoothstep(0.20, -0.55, vObj.z)) : 1.0;                     // a flat side is never one tone: it mirrors a room that is bright above and dark below
      col += alb * amb * 0.9 + studio * uLight * envBrdf(f0, rough, nv) * 1.25 * (uFinish > 3.5 && uFinish < 5.5 ? 0.35 : 1.0);
      if (uFinish < 3.5 || uFinish > 5.5) { float lc = dot(col, vec3(0.3, 0.59, 0.11)); col = mix(vec3(lc) * vec3(1.05, 1.0, 0.92), col, uFinish < 1.5 ? 0.45 : 0.85) * mix(1.15, 1.45, smoothstep(0.10, 0.45, lumG)); }                                             // steel takes its colour from the light, and this one is yours
    }
#endif
    col *= uBright * uDark / 0.8;
    float lum = dot(col, vec3(0.299, 0.587, 0.114)); col = max(mix(vec3(lum), col, 1.06), 0.0);
    col = mix(col, untone(base * uBright), uEmit);
    col += vec3(uFlash);
    if (uFogOn > 0.5) {
      float f = clamp((dist - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0), sunAmt = pow(max(dot(-V, Ls), 0.0), 6.0); col = mix(col, untone(uFog + uSunCol * sunAmt * 0.10), f * f * (3.0 - 2.0 * f));
      if (uMist > 0.0) { float low = exp(-max(vWorld.y, 0.0) * 0.85) * (1.0 - exp(-max(dist - 2.5, 0.0) * 0.085)); if (low > 0.01) { float q = vnoise3(vec3(vWorld.x * 0.22 + uTime2 * 0.10, vWorld.y * 0.6, vWorld.z * 0.22 + uTime2 * 0.06)).x; col = mix(col, untone(uFog * 1.5 + vec3(0.018, 0.022, 0.026)), low * uMist * 0.8 * smoothstep(0.15, 0.85, q)); } }
    }
    gl_FragColor = vec4(min(col, 60.0), uWorld > 0.5 ? 1.0 - 0.75 * max(wet, damp * 0.32) : uAlpha); return;                                                          // the map tells the reflections (client/post.js) how wet it is through alpha
  }
#endif
  vec3 L = normalize(uSun);
  float ndl = max(dot(n, L), 0.0);
  float sh = uShadowOn > 0.5 ? shadowAt(ndl) : 1.0, ds = uDynOn > 0.5 ? dynAt(vWorld, n) : 1.0; sh *= mix(0.25, 1.0, ds);
  // painterly ramp: soft half-lambert with a cool, saturated shadow side and a warm sunlit side
  float wrap = smoothstep(0.12, 0.82, dot(n, L) * 0.55 + 0.45);
  vec3 amb = mix(uGnd, uSky, 0.5 + 0.5 * n.y);
  vec3 shade = amb * vec3(0.92, 0.97, 1.08);
  vec3 sunl = uSunCol * vec3(1.06, 1.0, 0.9) * wrap * mix(0.06, 1.0, sh);           // deeper cast shadows
  vec3 lit = (shade * 0.62 * mix(0.45, 1.0, ds) + sunl * (0.12 + 0.88 * sh) * 1.04) * uLight;
  vec3 col = base * lit * uBright;
  vec3 V = normalize(uCam - vWorld);
  vec3 dyn = vec3(0.0);
  for (int i = 0; i < NL; i++) {
    vec3 lc = uLC[i]; if (lc.x + lc.y + lc.z <= 0.0) continue;
    vec3 d = uLP[i].xyz - vWorld; float dist = length(d); float rad = uLP[i].w; if (dist >= rad) continue;
    vec3 ld = d / max(dist, 0.001);
    float att = 1.0 - dist / rad; att *= att;
    float cone = 1.0;
    if (uLD[i].w > -1.0) cone = smoothstep(uLD[i].w, uLD[i].w + 0.18, dot(-ld, uLD[i].xyz));
    float df = max(dot(n, ld), 0.0) * 0.8 + 0.2;
    vec3 c = lc * att * cone * df; if (uLD[i].w < -1.0) c *= abs(float(i) - uFshL.x) < 0.5 ? mix(0.16, 1.0, fireSh(vWorld, n)) : mix(0.3, 1.0, ds);
    if (glossy > 0.0) c += lc * att * cone * pow(max(dot(n, normalize(ld + V)), 0.0), 28.0) * glossy * 0.9;
    dyn += c;
  }
  dyn = min(dyn * 1.45, vec3(1.21));                                                   // stronger dynamic light against the darker ambient
  col += base * dyn * 1.0 * uBright + dyn * 0.03 * uBright;
  if (glossy > 0.0) {
    vec3 H = normalize(L + V);
    col += uSunCol * pow(max(dot(n, H), 0.0), 36.0) * glossy * (0.25 + 0.75 * sh) * uBright;
    float ndv = max(dot(n, V), 0.0);
    vec3 Rv = reflect(-V, n);                                                         // image-based-lighting stand-in: reflect the view into a sky/ground gradient with a sun glint
    vec3 env = mix(uGnd * 0.8, uSky * 1.35, smoothstep(-0.15, 0.45, Rv.y)) + uSunCol * pow(max(dot(Rv, L), 0.0), 48.0) * 2.0;
    float fres = 0.04 + 0.7 * pow(1.0 - ndv, 5.0);                                     // Schlick fresnel
    col += env * fres * glossy * 0.55 * (0.35 + 0.65 * sh) * uBright;
  }
#ifdef GUNFX
  if (metal > 0.0) {                                    // steel mirrors its surroundings: dark ground, a soft bright band of sky, and whichever lamps are near
    vec3 Rm = reflect(-V, n); float band = smoothstep(0.05, 0.55, Rm.y) * (1.0 - 0.6 * smoothstep(0.6, 0.95, Rm.y));
    col += (vec3(0.012, 0.012, 0.014) + (uSky * 0.36 + uSunCol * 0.10) * band + dyn * 0.10) * metal * uBright;
  }
#endif
  if (uRim > 0.0) {                                                                   // TF2-style rim light
    float rim = pow(1.0 - max(dot(n, V), 0.0), 2.6) * smoothstep(-0.2, 0.6, dot(n, L) + 0.35);
    col += (uSky * 0.7 + uSunCol * 0.45) * rim * uRim * uBright;
  }
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, 1.14);                                                    // colour grade: richer saturation
  { vec3 x = col * 1.12;                                                              // filmic tone-map (ACES fit): rolls off highlights, deepens shadows
    col = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
  col *= uDark;                                                                       // every map about 20% darker after tone-mapping (so bright, saturated maps darken too); lamps and glow are exempt
  col = mix(col, base * uBright, uEmit);
  col += vec3(uFlash);
  if (uFogOn > 0.5) {
    float d = length(vWorld - uCam);
    float f = clamp((d - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0);
    float sunAmt = pow(max(dot(normalize(vWorld - uCam), normalize(uSun)), 0.0), 6.0);   // forward scattering: haze warms and brightens toward the sun
    vec3 fogC = uFog + uSunCol * sunAmt * 0.22;
    col = mix(col, fogC, f * f * (3.0 - 2.0 * f));
    if (uMist > 0.0) {                                                                // damp air lying in the street: thickest at the ankles, drifting, only seen over distance
      float low = exp(-max(vWorld.y, 0.0) * 0.85) * (1.0 - exp(-max(d - 2.5, 0.0) * 0.085));
      if (low > 0.01) { float w = vnoise3(vec3(vWorld.x * 0.22 + uTime2 * 0.10, vWorld.y * 0.6, vWorld.z * 0.22 + uTime2 * 0.06)).x; col = mix(col, uFog * 1.7 + vec3(0.026, 0.031, 0.036), low * uMist * smoothstep(0.15, 0.85, w)); }
    }
  }
  gl_FragColor = vec4(col, uAlpha);
}`;

const SH_VS = `
attribute vec3 aPos; uniform mat4 uLightVP;
void main(){ gl_Position = uLightVP * vec4(aPos, 1.0); }`;
const SH_FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
vec4 packD(float d){
  vec4 enc = vec4(1.0, 255.0, 65025.0, 16581375.0) * clamp(d, 0.0, 0.99999);
  enc = fract(enc);
  enc -= enc.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);
  return enc;
}
void main(){ gl_FragColor = packD(gl_FragCoord.z); }`;

const SKY_VS = `attribute vec2 aP; varying vec2 vP; void main(){ vP = aP; gl_Position = vec4(aP, 1.0, 1.0); }`;
const SKY_FS = `
precision highp float;
//TONE
varying vec2 vP;
uniform mat3 uCamRot; uniform float uTan; uniform float uAspect; uniform float uTime;
uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunDir; uniform float uBright; uniform float uCloud;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i = 0; i < 5; i++) { a += vn(p) * w; p = p * 2.03 + 11.7; w *= 0.5; } return a; }
void main(){
  vec3 d = normalize(uCamRot * vec3(vP.x * uAspect * uTan, vP.y * uTan, -1.0));
  float t = clamp(d.y, -0.3, 1.0);
  vec3 col = mix(uHor, uTop, pow(smoothstep(0.0, 0.8, t), 0.8));
  col = mix(col, uHor * 0.85, smoothstep(0.0, -0.3, d.y));
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  if (d.y > 0.0) {
    vec2 cp = d.xz / (d.y + 0.22) * 0.9 + vec2(uTime * 0.012, 0.0);
    float c = smoothstep(0.46, 0.8, fbm(cp * 1.4)) * uCloud;
    vec3 cc = mix(vec3(0.82, 0.85, 0.9), vec3(1.0, 0.97, 0.9), pow(s, 3.0));
    col = mix(col, cc * (0.8 + 0.25 * fbm(cp * 3.0)), c * smoothstep(0.0, 0.22, d.y) * 0.85);
  }
  col += vec3(1.0, 0.92, 0.75) * (pow(s, 700.0) * 1.6 + pow(s, 8.0) * 0.14);
  gl_FragColor = vec4(SCR(col * uBright), 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
  return s;
}
function program(gl, vs, fs, attribs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  (attribs || []).forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}

// Flames: camera-facing cards shaped by scrolling noise, so fire licks and tears instead of being a row of glowing balls.
// Each card is one tongue with a life of its own (vAge 0-1): it is born white-hot at the fuel, climbs, cools through orange and deep red, and comes apart into a wisp of soot.
// It fades where it touches the ground or a wall instead of being cut off there (SOFT: needs the scene's depth).
const SOFT = `uniform sampler2D uDepth; uniform vec4 uSoft;
float soft(float w, float d){ if (uSoft.x <= 0.0) return 1.0; float z = texture2D(uDepth, gl_FragCoord.xy * uSoft.zw).r * 2.0 - 1.0; return clamp((2.0 * uSoft.x * uSoft.y / (uSoft.y + uSoft.x - z * (uSoft.y - uSoft.x)) - w) / d, 0.0, 1.0); }
`;
const FLAME_VS = `attribute vec3 aPos; attribute vec4 aUV; attribute float aAge; uniform mat4 uVP; varying vec4 vUV; varying float vAge; varying float vD; void main(){ vUV = aUV; vAge = aAge; gl_Position = uVP * vec4(aPos, 1.0); vD = gl_Position.w; }`;
const FLAME_FS0 = `precision highp float;
//TONE
varying vec4 vUV; varying float vAge; varying float vD; uniform float uT; uniform sampler2D uNoise;
` + SOFT + `void main(){ vec2 u = vUV.xy; float s = vUV.z, y = u.y, g = vAge;
  float q = texture2D(uNoise, vec2(u.x * 0.16 + s * 3.1, y * 0.20 - uT * 0.34 + s * 1.7)).r; vec2 w = vec2(q - 0.5, texture2D(uNoise, vec2(u.x * 0.13 - s * 2.3, y * 0.17 - uT * 0.27 + s)).g - 0.5);
  float n = texture2D(uNoise, vec2(u.x * 0.30 - s * 5.3, y * 0.34 - uT * 0.62 + s * 2.9) + w * 0.22).g, x = u.x + w.x * 2.1 * y + w.y * 0.5;
  float prof = mix(0.86, 0.10, pow(y, 0.75)) * smoothstep(-0.10, 0.14, y), f = 0.62 - abs(x) / max(prof, 0.02) * 0.62 + (n - 0.5) * 2.1 - y * 0.30 - smoothstep(0.35, 1.0, g) * 0.75;
  float a = smoothstep(0.0, 0.42, f) * smoothstep(0.0, 0.10, y) * smoothstep(1.0, 0.72, y) * smoothstep(1.0, 0.70, abs(u.x)) * soft(vD, 0.24);
  float T = clamp(f * 0.95 + (1.0 - y) * 0.34 - g * 0.50 - 0.05, 0.0, 1.0);                                                     // temperature: fuel, height and age
  vec3 c = mix(vec3(0.045, 0.036, 0.032), vec3(0.42, 0.035, 0.006), smoothstep(0.02, 0.20, T)); c = mix(c, vec3(1.05, 0.27, 0.03), smoothstep(0.16, 0.44, T)); c = mix(c, vec3(1.22, 0.58, 0.10), smoothstep(0.42, 0.74, T)); c = mix(c, vec3(1.42, 1.02, 0.46), smoothstep(0.74, 1.0, T));
  gl_FragColor = vec4(SCR(c * 0.86) * a, a * mix(0.74, 0.58, T)) * vUV.w; }`;
/** What hot things glow like, from Planck's law at three wavelengths (red held at 1): cherry at 1000 K, orange at 1900, yellow-white past 3000. Green and blue are held back the way a camera set for daylight sees it. */
const BODY = `vec3 body(float K){ float t = max(K, 600.0) * 0.001; return vec3(1.0, 1.678 * exp(-2.573 / t) * 0.60, 3.88 * exp(-7.353 / t) * 0.42); }
`;
/** Play an 8 x 8 sheet between its frames: each pixel is carried along by the simulation's own motion, forwards from the frame before and backwards from the one after, so it never steps. */
const PLAY = `vec2 cell(float i, vec2 p){ return (vec2(mod(i, 8.0), floor(i / 8.0)) + clamp(vec2(p.x, 1.0 - p.y), 0.008, 0.992)) / 8.0; }
`;
// The same tongues, filmed from a fluid simulation (art/fluid.py): R temperature, G how solid, B soot.
const FLAME_FS = `precision highp float;
//TONE
varying vec4 vUV; varying float vAge; varying float vD; uniform float uT; uniform sampler2D uFl; uniform sampler2D uFlV;
` + SOFT + BODY + PLAY + `void main(){ float up = step(50.0, vUV.z), s = vUV.z - 100.0 * up, g = vAge, m = fract(s * 17.31) > 0.5 ? 1.0 : -1.0; vec2 p = vec2(vUV.x * 0.5 * m + 0.5, vUV.y);
  float f = mod(uT * 30.0 * (0.85 + 0.3 * fract(s * 5.7)) + s * 64.0 * 7.13, 64.0), i = floor(f), k = f - i, j = mod(i + 1.0, 64.0);
  vec2 va = (texture2D(uFlV, cell(i, p)).rg - 0.5) * 0.14000, vb = (texture2D(uFlV, cell(j, p)).rg - 0.5) * 0.14000; vec3 q = mix(texture2D(uFl, cell(i, p - va * k)).rgb, texture2D(uFl, cell(j, p + vb * (1.0 - k))).rgb, k);
  float er = smoothstep(0.30, 1.0, g), a = q.g * smoothstep(er * 0.95 - 0.06, er * 0.95 + 0.22, q.g * 0.55 + q.r * 0.6) * soft(vD, 0.26) * smoothstep(0.0, mix(0.07, 0.30, up), vUV.y - (0.05 + 0.12 * up) * vUV.x * vUV.x + (q.r - 0.5) * 0.06), T = clamp(q.r * 1.12 - er * 0.30, 0.0, 1.0);
  float K = 950.0 + 2350.0 * T; vec3 c = body(K) * (0.10 + 11.5 * T * T * T) + vec3(0.05, 0.10, 0.62) * smoothstep(0.13, 0.0, vUV.y) * (1.0 - 0.6 * T) * 0.55 * (1.0 - up);                                       // blue at the very foot, where there is air enough; not on fire that clings to a wall (seed + 100)
  float sm = q.b * (1.0 - a) * 0.35; gl_FragColor = vec4(LIT(c) * a * 0.80, a * mix(0.80, 0.62, T) + sm) * vUV.w; }`;
// Cards: bullet holes, dust, haze and sparks, all in one batch. Kind: 0 dust, 1 chipped hole, 2 punched steel, 3 splintered wood, 4 glow in the haze, 5 spark streak.
const CARD_VS = `attribute vec3 aPos; attribute vec4 aUV; attribute vec4 aCol; uniform mat4 uVP; varying vec4 vUV; varying vec4 vC; varying float vD; varying vec3 vW; void main(){ vUV = aUV; vC = aCol; vW = aPos; gl_Position = uVP * vec4(aPos, 1.0); vD = gl_Position.w; }`;
const CARD_FS = `precision highp float;
//TONE
varying vec4 vUV; varying vec4 vC; varying float vD; varying vec3 vW; uniform float uT; uniform sampler2D uSm, uSmB, uSmV; uniform vec3 uCam, uAmb; uniform vec4 uLP[8]; uniform vec3 uLC[8]; uniform vec4 uLD[8];
` + SOFT + BODY + PLAY + `float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main(){ vec2 u = vUV.xy; float k = vUV.z, s = vUV.w * 37.0, r = length(u), a = 0.0; vec3 c = vC.rgb; float add = 0.0;
  if (k > 11.5) {                                                                     // a flake of ash: dark, ragged, tumbling. vC.g = how strongly the fire lights it
    float q = n(u * 2.2 + s) * 0.6 + n(u * 5.0 - s) * 0.4; a = smoothstep(0.02, 0.10, 0.80 - r + (q - 0.5) * 0.9) * vC.a; gl_FragColor = vec4(LIT(vec3(vC.r) * (0.5 + q) + vec3(0.34, 0.11, 0.025) * vC.g * (0.4 + q)) * a, a); return; }
  if (k > 10.5) {                                                                     // smoke, and the fireball while it is still burning, filmed from the same simulation with light from each side in a channel of its own.
    // vC.r = grey, vC.g = how strongly the flames light it (1 more for every step it is itself on fire), vC.b = which side they are on. Seed = a whole number + how far through its life it is
    float id = floor(vUV.w), g = vUV.w - id, mi = fract(id * 0.37) > 0.5 ? 1.0 : -1.0, f = min(g, 0.999) * 62.0, i = floor(f), t = f - i; vec2 p = vec2(u.x * 0.5 * mi + 0.5, u.y * 0.5 + 0.5), va = (texture2D(uSmV, cell(i, p)).rg - 0.5) * 0.05460, vb = (texture2D(uSmV, cell(i + 1.0, p)).rg - 0.5) * 0.05460, ca = cell(i, p - va * t), cb = cell(i + 1.0, p + vb * (1.0 - t));
    vec3 A = mix(texture2D(uSm, ca).rgb, texture2D(uSm, cb).rgb, t), B = mix(texture2D(uSmB, ca).rgb, texture2D(uSmB, cb).rgb, t); if (mi < 0.0) A.rg = A.gr;            // A: right, left, above. B: below, front, how solid
    a = smoothstep(0.03, 0.75, B.b) * soft(vD, 0.55) * smoothstep(0.25, 1.1, vD) * vC.a; float glow = min(vC.g, 1.0), hot = max(vC.g - 1.0, 0.0), side = vC.b * 2.0 - 1.0;
    vec3 lit = uAmb * (A.b * 1.5 + B.g * 0.5 + 0.15) * vC.r * 3.2 + vec3(1.0, 0.36, 0.085) * glow * (B.r * 1.25 + max(side, 0.0) * A.r + max(-side, 0.0) * A.g + 0.10) * (0.10 + vC.r) * 2.6;                                       // cool sky on top, the fire underneath
    float T = clamp(hot * (0.55 + 0.75 * (1.0 - B.g * 0.6) + 0.35 * B.r) - 0.25, 0.0, 1.0); lit += body(950.0 + 2500.0 * T) * 8.5 * T * T * T; gl_FragColor = vec4(LIT(lit) * a, a * mix(1.0, 0.7, min(hot, 1.0))); return; }
  if (k > 9.5) {                                                                      // burnt ground in two layers: char in the middle, rough as coal, and a wider ring of petrol that darkens and shines and burns away inwards.
    // vC.r = heat, vC.g = soot, vC.b = how much petrol is left. k - 10 = which way it faces. The noise is fixed to the world, so patches grow into one another
    vec2 p = vec2(vW.x + vW.y * 0.37, vW.z + vW.y * 0.93); float q = n(p * 2.1) * 0.46 + n(p * 5.3 + 7.0) * 0.32 + n(p * 12.7 + 3.0) * 0.22, o = floor((k - 10.0) * 10.0 + 0.5); vec3 N = o < 0.5 ? vec3(0.0, 1.0, 0.0) : o < 1.5 ? vec3(1.0, 0.0, 0.0) : o < 2.5 ? vec3(-1.0, 0.0, 0.0) : o < 3.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 0.0, -1.0), X = o < 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(N.z, 0.0, -N.x), Y = cross(N, X);
    float m = smoothstep(0.0, 0.26, 0.80 - r - (1.0 - q) * 0.56) * vC.g, wr = vC.b * 1.25, wet = smoothstep(0.0, 0.10, wr - 0.25 - (1.0 - q) * 0.55 - r * (0.10 + 0.42 * (1.0 - vC.b))) * smoothstep(1.0, 0.84, r) * (1.0 - 0.85 * m);
    float c1 = n(p * 6.1 + n(p * 3.1) * 1.3 + 11.0), ridge = 1.0 - abs(2.0 * c1 - 1.0), c2 = n(p * 14.0 + 5.0), fine = 1.0 - abs(2.0 * c2 - 1.0), crack = ridge * ridge * ridge * 0.75 + fine * fine * fine * 0.35;
    float e = 0.035, h0 = c1 * 0.6 + n(p * 23.0) * 0.4, hx = n(vec2(p.x + e, p.y) * 6.1 + n(vec2(p.x + e, p.y) * 3.1) * 1.3 + 11.0) * 0.6 + n(vec2(p.x + e, p.y) * 23.0) * 0.4, hy = n(vec2(p.x, p.y + e) * 6.1 + n(vec2(p.x, p.y + e) * 3.1) * 1.3 + 11.0) * 0.6 + n(vec2(p.x, p.y + e) * 23.0) * 0.4;
    vec3 Nc = normalize(N + (X * (h0 - hx) + Y * (h0 - hy)) * 2.6), Nw = normalize(N + X * (n(p * 4.0 + uT * 0.45) - 0.5) * 0.16 + Y * (n(p * 4.0 + 9.0 - uT * 0.4) - 0.5) * 0.16), V = normalize(uCam - vW), L1 = vec3(0.0), L2 = vec3(0.0);
    for (int i = 0; i < 8; i++) { vec3 lc = uLC[i]; if (lc.x + lc.y + lc.z <= 0.0) continue; vec3 d = uLP[i].xyz - vW; float l = length(d), rad = uLP[i].w; if (l >= rad) continue; d /= max(l, 0.001); float w = 1.0 - pow(l / rad, 4.0), at; w *= w;
      if (uLD[i].w > -1.0) { float t = clamp((dot(-d, uLD[i].xyz) - uLD[i].w) / (1.0 - uLD[i].w), 0.0, 1.0); at = 1.18 * w / (1.0 + 0.016 * l * l) * (smoothstep(0.0, 0.22, t) * 0.26 + pow(t, 1.6)); } else at = 1.2 * w / (1.0 + 0.13 * l * l);
      float nl = max(dot(Nc, d), 0.0), fl = max(dot(N, d), 0.05); L1 += lc * at * nl * mix(1.0, nl / fl, 0.65); L2 += lc * at * (pow(max(dot(Nw, normalize(d + V)), 0.0), 130.0) * 2.4 + 0.02); }
    float ash = smoothstep(0.55, 0.74, h0 + (q - 0.5) * 0.35); vec3 ch = mix(vec3(0.016, 0.0145, 0.0135), vec3(0.105, 0.098, 0.092), ash * 0.8); float Ke = 1000.0 + 2300.0 * clamp(vC.r * (0.35 + crack * 0.85), 0.0, 1.0), I = vC.r * (crack * 1.15 + 0.16 * vC.r) * (0.75 + 0.25 * sin(uT * 2.1 + n(p * 1.3) * 12.0));
    vec3 em = body(Ke) * I * I * 2.5 * m; a = max(m * (0.66 + 0.30 * q), wet * 0.52); c = ch * (L1 * 1.5 + uAmb * 1.2) * m + L2 * wet; gl_FragColor = vec4(LIT(c + em), a) * vC.a; return; }
  if (k < 0.5) { float q = n(u * 1.7 + s) * 0.6 + n(u * 4.1 + s * 2.0) * 0.4; a = smoothstep(1.0, 0.15, r + (q - 0.5) * 0.9) * smoothstep(1.0, 0.8, r) * smoothstep(0.15, 0.6, vD); c *= 0.75 + 0.5 * q; }
  else if (k < 1.5) { float w = n(vec2(atan(u.y, u.x) * 2.2 + s, s)) * 0.35 + n(u * 6.0 + s) * 0.25, e = r + w - 0.25, core = smoothstep(0.24, 0.13, e), chip = smoothstep(0.72, 0.55, e); a = max(core * 0.96, chip * 0.72); float lit = 0.75 + 0.7 * dot(u, vec2(-0.5, -0.7)) + 0.35 * n(u * 9.0 + s); c = mix(c * lit, vec3(0.012), core); }
  else if (k < 2.5) { float core = smoothstep(0.34, 0.28, r), rim = smoothstep(0.52, 0.42, r) * (1.0 - core), burn = smoothstep(1.0, 0.4, r + n(u * 3.0 + s) * 0.3); a = max(max(core, rim * 0.9), burn * 0.45); c = mix(vec3(0.03), c * (0.7 + 0.9 * smoothstep(-0.3, 0.5, dot(u, vec2(-0.6, -0.8)))) * 1.3, rim); c = mix(c, vec3(0.008), core); }
  else if (k < 3.5) { float g = n(vec2(u.x * 9.0 + s, u.y * 1.1)), e = length(vec2(u.x * (1.15 + g), u.y * (0.55 + 0.5 * g))), core = smoothstep(0.28, 0.16, length(u * vec2(1.0, 0.75))), tear = smoothstep(0.62, 0.48, e); a = max(core * 0.96, tear * 0.8); c = mix(c * (0.75 + 0.7 * g), vec3(0.015, 0.01, 0.006), core); }
  else if (k > 8.5) {                                                                // a pool of acid eating into the ground. vC.r = how far it has spread, vC.g = how dry it is
    float R = vC.r, dry = vC.g, an = atan(u.y, u.x), e0 = n(vec2(cos(an), sin(an)) * 1.5 + s) * 0.34 + n(vec2(cos(an), sin(an)) * 4.2 - s) * 0.17 + n(u * 9.0 + s) * 0.05, rad = R * (0.62 + e0 * 0.72), d = rad - r;
    vec2 q = u * 4.2 + s, w = vec2(n(q * 0.8 + uT * 0.16), n(q * 0.8 + 7.3 - uT * 0.13)); float flow = n(q + w * 1.9 + vec2(uT * 0.10, -uT * 0.07)), fine = n(q * 3.1 - w * 2.4 + uT * 0.2);
    float ht = 0.0; vec2 g = vec2(0.0); for (int i = 0; i < 3; i++) { float fi = float(i), sc = 6.5 + fi * 5.0; vec2 c0 = floor(u * sc + s + fi * 3.7), f = fract(u * sc + s + fi * 3.7) - 0.5, o = (vec2(h(c0 + fi), h(c0 + 5.1 + fi)) - 0.5) * 0.42; float ph = fract(uT * (0.35 + 0.5 * h(c0 + 9.2)) + h(c0 + 2.7)), rr = 0.05 + 0.24 * ph, l = length(f - o), on = step(0.42, h(c0 + 4.4)) * (1.0 - smoothstep(0.90, 1.0, ph)); float bb = on * smoothstep(rr, rr * 0.82, l); ht = max(ht, bb * (0.55 + 0.45 * smoothstep(0.0, rr, l))); g += on * smoothstep(rr * 1.02, rr * 0.7, l) * (f - o) / rr; }
    float wet = smoothstep(0.0, 0.035, d), rim = smoothstep(0.10, 0.02, d) * wet, burnt = smoothstep(-0.20, 0.02, d + (n(u * 7.0 + s) - 0.5) * 0.16) * (1.0 - wet), drop = smoothstep(0.80, 0.84, n(u * 8.0 + s * 2.0)) * smoothstep(rad + 0.30, rad + 0.05, r) * (1.0 - wet);
    vec3 deep = mix(vec3(0.030, 0.060, 0.008), vec3(0.17, 0.27, 0.025), smoothstep(0.28, 0.72, flow)); deep = mix(deep, vec3(0.42, 0.62, 0.08), smoothstep(0.62, 0.80, flow * 0.6 + fine * 0.42) * 0.75);
    vec2 sl = g * 0.9 + vec2(n(q * 2.0 + w + 0.15) - n(q * 2.0 + w), n(q * 2.0 + w + vec2(0.0, 0.15)) - n(q * 2.0 + w)) * 2.2; float sp = pow(max(0.0, 1.0 - length(sl - vec2(-0.42, -0.34)) * 1.25), 5.0);
    vec3 liq = deep + vec3(0.30, 0.45, 0.07) * ht * 0.55 + vec3(0.62, 0.72, 0.42) * sp * 0.55 + vec3(0.46, 0.50, 0.24) * rim * (0.35 + 0.65 * smoothstep(0.45, 0.7, n(u * 26.0 + s + w)));            // froth along the edge
    c = mix(vec3(0.016, 0.013, 0.009), liq, wet); c = mix(c, liq * 0.8, drop); a = max(max(wet * 0.95, burnt * 0.80), drop * 0.9); float dk = smoothstep(dry - 0.12, dry + 0.12, 1.0 - 0.6 * n(u * 5.0 + s) - 0.35 * r); c = mix(vec3(0.020, 0.019, 0.010), c, mix(1.0, dk, step(0.001, dry))); a *= mix(1.0, 0.45 + 0.55 * dk, step(0.001, dry)); a *= smoothstep(1.0, 0.94, r); }
  else if (k > 7.5) { float q = n(u * 2.3 + s) * 0.5 + n(u * 5.1 - s) * 0.3 + n(u * 11.0 + s) * 0.2; a = smoothstep(0.02, 0.32, 1.0 - r * 1.05 - (1.0 - q) * vC.a * 0.0 + (q - 0.62)); float l = 0.7 + 0.9 * smoothstep(0.35, 0.75, q + u.y * 0.15); c *= l; }                 // thick wet cloud
  else if (k > 6.5) { float g = n(vec2(u.y * 3.0 + s, s)), wx = 0.22 + 0.5 * smoothstep(-1.0, 0.6, u.y) * (0.7 + 0.6 * g); a = smoothstep(wx, wx * 0.7, abs(u.x)) * smoothstep(1.0, 0.86, length(vec2(u.x, max(u.y, 0.0) * 1.05))) * smoothstep(-1.0, -0.8, u.y); c *= 0.75 + 0.9 * smoothstep(0.25, 0.0, length(u - vec2(-0.18, 0.35))); }      // a gob of it in flight
  else if (k > 5.5) { float an = atan(u.y, u.x), ry = n(vec2(an * 3.1 + s, s)) * 0.55 + n(vec2(an * 9.0 - s, s * 2.0)) * 0.3, e = r - 0.34 - ry * 0.55, dr = n(u * 7.0 + s * 3.0); a = max(smoothstep(0.05, -0.03, e), smoothstep(0.78, 0.84, dr) * smoothstep(1.0, 0.6, r)); c *= 0.7 + 0.5 * n(u * 4.0 + s) + 0.5 * smoothstep(0.06, 0.0, abs(e + 0.05)) ; a *= smoothstep(1.0, 0.92, r); }      // splat on a surface
  else if (k < 4.5) { float g = max(0.0, 1.0 - r); a = g * g * (0.86 + 0.14 * n(u * 2.0 + vec2(uT * 0.12, s))) * smoothstep(0.25, 1.2, vD); add = 1.0; }
  else { a = smoothstep(1.0, 0.0, abs(u.x)) * smoothstep(-1.0, 0.7, u.y) * smoothstep(1.0, 0.85, u.y); add = 1.0; }
  a *= vC.a; gl_FragColor = vec4(add > 0.5 ? SCR(c * a) : SCR(c) * a, a * (1.0 - add)); }`;
// Blood on the map: it multiplies whatever is underneath, so it takes the light of the place. Kinds as in client/gorescape.js.
const STAIN_FS = `precision highp float; varying vec4 vUV; varying vec4 vC; varying float vD;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float cap(vec2 p, vec2 a, vec2 b, float r0, float r1){ vec2 q = b - a; float t = clamp(dot(p - a, q) / dot(q, q), 0.0, 1.0); return length(p - a - q * t) - mix(r0, r1, t); }
void main(){ vec2 u = vUV.xy; float k = vUV.z, s = vUV.w * 53.0, r = length(u), a = 0.0, thick = 0.5, fw = max(0.012, vD * 0.0016);
  if (k < 0.5) { float an = atan(u.y, u.x), e = 0.56 + 0.30 * n(vec2(cos(an), sin(an)) * 1.5 + s) + 0.12 * n(vec2(cos(an), sin(an)) * 4.5 - s) - r; a = smoothstep(-fw, fw * 1.5 + 0.015, e); thick = 0.62 + 0.38 * smoothstep(0.0, 0.22, e) + 0.30 * smoothstep(0.05, 0.0, abs(e - 0.02)); a = max(a, 0.85 * smoothstep(0.80, 0.84, n(u * 9.0 + s)) * smoothstep(-0.28, -0.02, e)); }
  else if (k < 1.5) { float y = u.y * 0.5 + 0.5, wob = (n(vec2(y * 2.6 + s, s)) - 0.5) * 0.5, x = u.x + wob * y, br = n(vec2(x * 11.0 + s, y * 1.7 + s)) * 0.62 + n(vec2(x * 27.0 - s, y * 3.4)) * 0.38, side = smoothstep(0.98, 0.70, abs(x) + 0.22 * n(vec2(y * 9.0, s))); a = side * smoothstep(0.10 + 0.62 * y, 0.34 + 0.70 * y, br + 0.34 - 0.10 * y) * smoothstep(0.0, 0.03, y) * smoothstep(1.0, 0.86, y + 0.12 * br); thick = 0.85 - 0.5 * y + 0.25 * br; }
  else if (k < 2.5) { vec2 p = u + (vec2(n(u * 5.0 + s), n(u * 5.0 - s)) - 0.5) * 0.045; float d = cap(p, vec2(-0.09, -0.46), vec2(0.10, -0.12), 0.27, 0.32); float fg = 1.0;
    fg = min(fg, cap(p, vec2(-0.27, 0.06), vec2(-0.43, 0.50), 0.078, 0.066)); fg = min(fg, cap(p, vec2(-0.08, 0.14), vec2(-0.13, 0.74), 0.084, 0.070)); fg = min(fg, cap(p, vec2(0.12, 0.14), vec2(0.16, 0.76), 0.084, 0.070)); fg = min(fg, cap(p, vec2(0.30, 0.06), vec2(0.44, 0.56), 0.078, 0.064)); fg = min(fg, cap(p, vec2(-0.26, -0.40), vec2(-0.70, -0.02), 0.094, 0.076));
    float e = min(d, fg), press = n(u * 6.0 + s) * 0.55 + n(u * 17.0 - s) * 0.45, knuckle = smoothstep(0.05, 0.0, abs(p.y - 0.12 - 0.10 * abs(p.x))) * step(d, 0.03); a = smoothstep(fw * 1.6, -fw * 1.2, e) * smoothstep(0.16, 0.42, press + 0.25 * smoothstep(-0.02, -0.12, e)) * (1.0 - 0.75 * knuckle); thick = 0.45 + 0.5 * press; if (p.y < -0.42 && abs(p.x + 0.08) < 0.2) a *= smoothstep(-0.80, -0.50, p.y); }
  else { float an = atan(u.y, u.x), ry = n(vec2(an * 3.1 + s, s)) * 0.55 + n(vec2(an * 9.0 - s, s * 2.0)) * 0.35, e = 0.24 + ry * 0.62 - r; a = max(smoothstep(-0.02, 0.05, e), smoothstep(0.77, 0.81, n(u * 7.5 + s * 3.0)) * smoothstep(1.0, 0.45, r)); thick = 0.6 + 0.4 * n(u * 4.0 + s); a *= smoothstep(1.0, 0.92, r); }
  a *= vC.a * smoothstep(46.0, 26.0, vD); vec3 tint = mix(vec3(0.72, 0.105, 0.075), vec3(0.265, 0.022, 0.018), clamp(thick, 0.0, 1.0)); gl_FragColor = vec4(mix(vec3(1.0), tint, a), 1.0); }`;
const STRIDE_B = G.STRIDE * 4;
const SHADOW_SIZE = 2048;
const shade = (c, k) => c.map(v => Math.max(0, Math.min(1.4, v * k)));

export function createRenderer(canvas, opts = {}) {
  const gl2 = window.__noPost ? null : canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  const gl = gl2 || canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL is not available in this browser.');
  let post = createPost(gl); const hdr = !!(post && post.hdr), tn = (fs) => fs.replace('//TONE', hdr ? '#define HDR\n' + TONE + '#define SCR(c) untone(c)\n#define LIT(c) (c)\n' : '#define SCR(c) (c)\n#define LIT(c) (1.0 - exp(-(c) * 0.9))\n');      // hdr: the world is drawn in real light units and goes through the film curve at the end
  const main = program(gl, VS, '#define GUNFX\n' + tn(FS), ['aPos', 'aNor', 'aCol', 'aUV']);
  const sky = program(gl, SKY_VS, tn(SKY_FS), ['aP']);
  const shp = program(gl, SH_VS, SH_FS, ['aPos']);
  const U = main.u;
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');

  // ---- textures
  const tex = {};
  function uploadTextures(quality) {
    const cvs = buildTextures(quality);
    for (const [name, cv] of Object.entries(cvs)) {
      if (tex[name]) gl.deleteTexture(tex[name]);
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      tex[name] = t;
    }
  }
  // ---- photographic-detail materials (art/materials.py): 2048 px colour + relief, fetched when a map first uses them. Low quality keeps the small ones.
  const HI = new Set(['sand', 'brick', 'asphalt', 'concrete', 'floor', 'stone', 'wood', 'crate', 'metal', 'rust', 'olive', 'blue', 'red', 'wall']), hi = {}; let texQ = opts.quality || 'high';
  function wantHi(name) {
    if (!HI.has(name) || hi[name] || texQ === 'low') return; const h = hi[name] = {};
    const get = (ext) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('missing ' + name + ext)); im.src = `/textures/${name}.${ext}.webp`; });
    Promise.all([get('c'), get('d')]).then(ims => {
      const [c, d] = ims.map(im => {
        let src = im; if (texQ === 'medium' && im.width > 1024) { src = document.createElement('canvas'); src.width = src.height = 1024; src.getContext('2d').drawImage(im, 0, 0, 1024, 1024); }
        const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); return t;
      });
      state.curTex = ''; Object.assign(h, { c, d });
    }).catch(e => console.warn('material: ' + e.message));                                 // the generated texture stays in use
  }
  uploadTextures(texQ);

  // ---- shadow map (depth packed into RGBA8 so no extensions are needed)
  const shTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SHADOW_SIZE, SHADOW_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const shFbo = gl.createFramebuffer(), shDepth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, shDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SHADOW_SIZE, SHADOW_SIZE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shTex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, shDepth);
  const shadowOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);

  // ---- moving shadows: characters seen from the strongest light near the camera, 34 m across (WebGL 2 only; without it they keep the soft spots under their feet)
  const DYN = 1024; let dynTex = null, dynFb = null; const dyn = { vp: M4.ident(), dir: [0.3, 0.9, 0.3], ready: false };
  const blank = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
  if (gl.texStorage2D) {
    dynTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dynTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, DYN, DYN, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    dynFb = gl.createFramebuffer(); const d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, DYN, DYN); gl.bindFramebuffer(gl.FRAMEBUFFER, dynFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dynTex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) dynFb = null; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  gl.activeTexture(gl.TEXTURE0);
  const bindDyn = () => { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, dynTex || blank); gl.activeTexture(gl.TEXTURE0); };
  // ---- the shadows of one fire: everything round it seen in four directions. The map is drawn once per fire (and again twice a second, for doors), the characters over it every frame
  const FSH = 1024; let fsh = null; const fshV = { at: null, i: -1, r: 12, drawn: null, t: 0 };
  function fireMaps() {
    const mk = () => { const fb = gl.createFramebuffer(), tx = gl.createTexture(), d = gl.createRenderbuffer(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, FSH, FSH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
      gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, FSH, FSH); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); return { fb, tx, ok: gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE }; };
    fsh = { still: mk(), live: mk() }; fsh.ok = fsh.still.ok && fsh.live.ok; gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, fsh.live.tx); gl.activeTexture(gl.TEXTURE0);
  }
  const fireFace = (q, [x, y, z], f) => { const n = 0.3, A = (f + n) / (f - n), B = -2 * f * n / (f - n), sg = q & 2 ? 1 : -1, onX = !(q & 1); return Float32Array.from(onX ? [0, 0, A * sg, sg, 0, 1, 0, 0, 1, 0, 0, 0, -z, -y, B - A * sg * x, -sg * x] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, A * sg, sg, -x, -y, B - A * sg * z, -sg * z]); };
  function renderFire() {
    fshV.ready = false; if (!gl.blitFramebuffer || !fshV.at || state.shadowQ < 1 || !state.groups) return; if (!fsh) fireMaps(); if (!fsh.ok) return; const p = fshV.at, now = performance.now() / 1000, R = fshV.r, D = fshV.drawn;
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.clearColor(1, 1, 1, 1); const faces = [0, 1, 2, 3].map(q => fireFace(q, p, R)), port = (q) => gl.viewport((q & 1) * FSH / 2, (q >> 1) * FSH / 2, FSH / 2, FSH / 2);
    if (!D || Math.hypot(D[0] - p[0], D[1] - p[1], D[2] - p[2]) > 0.02 || now - fshV.t > 0.5 || D[3] !== state.mapRef) {
      fshV.drawn = [...p, state.mapRef]; fshV.t = now; gl.bindFramebuffer(gl.FRAMEBUFFER, fsh.still.fb); gl.viewport(0, 0, FSH, FSH); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(shp.p); for (let i = 1; i < 4; i++) gl.disableVertexAttribArray(i); gl.enableVertexAttribArray(0);
      for (const g of state.groups) { if (g.noShadow) continue; gl.bindBuffer(gl.ARRAY_BUFFER, g.buf); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, g.pk ? PACK : STRIDE_B, 0); for (let q = 0; q < 4; q++) { const onX = !(q & 1), up = q & 2; port(q); gl.uniformMatrix4fv(shp.u.uLightVP, false, faces[q]); drawParts(g, (c) => c.x1 > p[0] - R && c.x0 < p[0] + R && c.z1 > p[2] - R && c.z0 < p[2] + R && (onX ? up ? c.x1 > p[0] : c.x0 < p[0] : up ? c.z1 > p[2] : c.z0 < p[2])); } }
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fsh.still.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fsh.live.fb); gl.blitFramebuffer(0, 0, FSH, FSH, 0, 0, FSH, FSH, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, fsh.live.fb); for (let q = 0; q < 4; q++) { port(q); models.depth(faces[q]); }
    gl.enable(gl.CULL_FACE); if (post) post.rebind(); else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); } gl.useProgram(main.p); boundMesh = null; state.curTex = ''; fshV.ready = true;
  }
  const fireU = (U, off) => { const on = !off && fshV.ready && fshV.i >= 0; gl.uniform1i(U.uFsh, 15); gl.uniform4f(U.uFshP, ...(fshV.at || [0, 0, 0]), fshV.r); gl.uniform3f(U.uFshL, on ? fshV.i : -9, ...(fshV.sway || [0, 0])); };
  /** Redraw the moving shadows from what was just drawn; the next frame reads them. */
  function renderDyn() {
    if (!dynFb || state.shadowQ < 1) { dyn.ready = false; return; }
    const c = state.cam, cy = Math.cos(state.look.yaw), sy = Math.sin(state.look.yaw), x = c[0] - sy * 9, z = c[2] - cy * 9, k = 34 / DYN * 8, qx = Math.round(x / k) * k, qz = Math.round(z / k) * k;
    dyn.vp = lightMatrix(dyn.dir, { x0: qx - 15, x1: qx + 15, y0: -0.5, y1: 5, z0: qz - 15, z1: qz + 15 });
    gl.bindFramebuffer(gl.FRAMEBUFFER, dynFb); gl.viewport(0, 0, DYN, DYN); gl.clearColor(1, 1, 1, 1); gl.disable(gl.BLEND); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE);
    models.depth(dyn.vp); gl.enable(gl.CULL_FACE); if (post) post.rebind(); else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); }
    dyn.ready = true; bindDyn(); gl.useProgram(main.p); gl.uniformMatrix4fv(U.uDynVP, false, dyn.vp); gl.uniform1f(U.uDynOn, 1); boundMesh = null; state.curTex = '';
  }

  // ---- shared meshes
  const mkMesh = (data) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return { buf, count: data.length / G.STRIDE }; };
  const meshes = { cube: mkMesh(G.genCube()), sphere: mkMesh(G.genSphere(20, 12)), cyl: mkMesh(G.genCylinder(20)), cone: mkMesh(G.genCone(18)), disc: mkMesh(G.genDisc(24)), sphereLo: mkMesh(G.genSphere(8, 5)), sphereMid: mkMesh(G.genSphere(12, 8)) };
  const cacheMesh = new Map();
  function cached(key, make) {
    let m = cacheMesh.get(key);
    if (!m) { if (cacheMesh.size > 500) { for (const [k, v] of cacheMesh) { gl.deleteBuffer(v.buf); cacheMesh.delete(k); break; } } m = mkMesh(make()); cacheMesh.set(key, m); }
    return m;
  }
  const scaledCube = (hx, hy, hz) => cached(`sc${hx.toFixed(3)},${hy.toFixed(3)},${hz.toFixed(3)}`, () => { const m = Float32Array.from(G.genCube()); for (let i = 0; i < m.length; i += G.STRIDE) { m[i] *= 2 * hx; m[i + 1] *= 2 * hy; m[i + 2] *= 2 * hz; } return m; });
  const rboxMesh = (hx, hy, hz, r) => (r < 0.012 || Math.max(hx, hy, hz) < 0.035) ? scaledCube(hx, hy, hz) : cached(`rb${hx.toFixed(3)},${hy.toFixed(3)},${hz.toFixed(3)},${r.toFixed(3)}`, () => G.genRBox(hx, hy, hz, r, Infinity, Math.min(hx, hy, hz) < 0.05));
  const capsuleMesh = (r, len) => cached(`cp${r.toFixed(3)},${len.toFixed(3)}`, () => G.genCapsule(r, len));
  const loftMesh = (key, make) => cached('lf' + key, make);
  const frustumMesh = (rt, rb) => cached(`fr${rt.toFixed(3)},${rb.toFixed(3)}`, () => G.genFrustum(rt, rb, 16, true));

  const skyBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const lineBuf = gl.createBuffer();
  const aP = gl.getAttribLocation(sky.p, 'aP');

  const state = { tris: 0, groups: [], theme: null, vp: M4.ident(), cam: [0, 0, 0], bright: 1, fogOn: 1, lightVP: M4.ident(), time: 0, shadowQ: 1, fogScale: 1, curTex: '' };
  const model = M4.ident(), rot = new Float32Array(9), tmpR = new Float32Array(9);
  const IDENT = M4.ident(), IDENT3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  /** The map's own vertices are packed into 32 bytes instead of 44: normals as bytes, colours as 16-bit numbers up to COLK. */
  const PACK = 32, COLK = 4; let colK = -1; const setColK = (v) => { if (v !== colK) { gl.uniform1f(U.uColK, v); colK = v; } };
  function pack(f) {
    const n = f.length / G.STRIDE, out = new ArrayBuffer(n * PACK), F = new Float32Array(out), B = new Int8Array(out), H = new Uint16Array(out), c = (v) => Math.max(0, Math.min(65535, Math.round(v / COLK * 65535)));
    for (let i = 0; i < n; i++) { const a = i * G.STRIDE, w = i * 8, b = i * PACK; F[w] = f[a]; F[w + 1] = f[a + 1]; F[w + 2] = f[a + 2]; for (let k = 0; k < 3; k++) { B[b + 12 + k] = Math.round(f[a + 3 + k] * 127); H[b / 2 + 8 + k] = c(f[a + 6 + k]); } F[w + 6] = f[a + 9]; F[w + 7] = f[a + 10]; }
    return out;
  }
  function bindMesh(m) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    if (m.pk) { setColK(COLK); [[3, gl.FLOAT, false, 0], [3, gl.BYTE, true, 12], [3, gl.UNSIGNED_SHORT, true, 16], [2, gl.FLOAT, false, 24]].forEach(([n, ty, nm, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, ty, nm, PACK, at); }); return; }
    setColK(1);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE_B, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, STRIDE_B, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, STRIDE_B, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, STRIDE_B, 36);
  }
  const FINISH = { gunmetalS: 1, polymerS: 2, gunwoodS: 3, gloveS: 4, skinS: 5, brassS: 6, lensS: 7 };
  function setTex(name) {
    if (state.curTex === name) return;
    if (state.curTex in FINISH || name in FINISH) gl.uniform1f(U.uFinish, FINISH[name] || 0);
    state.curTex = name; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[name] || tex.plain);
  }

  // ---- map
  function lightMatrix(sun, ext) {
    const L = norm3(sun); let up = [0, 1, 0]; if (Math.abs(L[1]) > 0.97) up = [1, 0, 0];
    const Rt = norm3(cross3(up, L)), Up = cross3(L, Rt);
    let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9, mnz = 1e9, mxz = -1e9;
    for (const x of [ext.x0, ext.x1]) for (const y of [ext.y0, ext.y1]) for (const z of [ext.z0, ext.z1]) {
      const lx = Rt[0] * x + Rt[1] * y + Rt[2] * z, ly = Up[0] * x + Up[1] * y + Up[2] * z, lz = L[0] * x + L[1] * y + L[2] * z;
      mnx = Math.min(mnx, lx); mxx = Math.max(mxx, lx); mny = Math.min(mny, ly); mxy = Math.max(mxy, ly); mnz = Math.min(mnz, lz); mxz = Math.max(mxz, lz);
    }
    const sx = 2 / (mxx - mnx), sy = 2 / (mxy - mny), sz = 2 / (mxz - mnz), m = new Float32Array(16);
    m[0] = Rt[0] * sx; m[4] = Rt[1] * sx; m[8] = Rt[2] * sx; m[12] = -mnx * sx - 1;
    m[1] = Up[0] * sy; m[5] = Up[1] * sy; m[9] = Up[2] * sy; m[13] = -mny * sy - 1;
    m[2] = -L[0] * sz; m[6] = -L[1] * sz; m[10] = -L[2] * sz; m[14] = mxz * sz - 1;
    m[15] = 1;
    return m;
  }

  function setMap(map, again = false) {
    if (state.mapRef === map && state.groups.length && !again) return;                    // same arena as last match: the baked mesh and shadow map are still valid
    state.mapRef = map; state.solid = map.boxes;
    for (const g of state.groups) gl.deleteBuffer(g.buf);
    state.groups = [];
    const groups = buildMapMesh(map);
    let maxY = 6;
    for (const b of map.boxes) maxY = Math.max(maxY, b.y1);
    for (const [mat, arr] of Object.entries(groups)) {
      if (!arr.length) continue;
      const { data, parts } = chunk(arr, map);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, pack(data), gl.STATIC_DRAW);
      wantHi(mat === 'ceil' ? 'concrete' : mat); state.groups.push({ mat, tex: mat === 'ceil' ? 'concrete' : mat, noShadow: mat === 'ceil', buf, pk: true, parts, count: arr.length / G.STRIDE, emit: mat === 'glow' ? 1 : 0 });
    }
    setStains(map); setNotes(map);
    state.theme = map.theme;
    state.maxY = Math.max(maxY, 9) + 3; state.shAt = null; if (shadowOk) moveShadow(0, 0);
  }

  // The map is cut into blocks one lane wide and 14 m long, so only what is near and in front of the camera is drawn.
  function chunk(arr, map) {
    const T = G.STRIDE * 3, n = arr.length / T, cells = new Map(), hx = map.hx || 28, hz = map.hz || 28; if (!map.lane && !map.cells) return { data: arr, parts: null };
    const id = new Int32Array(n); for (let i = 0; i < n; i++) { const o = i * T, x = (arr[o] + arr[o + 11] + arr[o + 22]) / 3, z = (arr[o + 2] + arr[o + 13] + arr[o + 24]) / 3, k = Math.max(0, Math.min(63, Math.floor((x + hx) / 14))) * 64 + Math.max(0, Math.min(63, Math.floor((z + hz) / 14))); id[i] = k; const c = cells.get(k); if (c) c.n++; else cells.set(k, { n: 1, k }); }
    let at = 0; const parts = [...cells.values()].sort((a, b) => a.k - b.k); for (const c of parts) { c.at = c.w = at; at += c.n; Object.assign(c, { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9, lane: !map.lane ? 0 : map.lane.swap ? c.k & 63 : c.k >> 6 }); }
    const data = new Float32Array(arr.length); for (let i = 0; i < n; i++) { const c = cells.get(id[i]), o = i * T; data.set(arr.subarray(o, o + T), c.w++ * T); for (let v = 0; v < 3; v++) { const q = o + v * G.STRIDE; c.x0 = Math.min(c.x0, arr[q]); c.x1 = Math.max(c.x1, arr[q]); c.y0 = Math.min(c.y0, arr[q + 1]); c.y1 = Math.max(c.y1, arr[q + 1]); c.z0 = Math.min(c.z0, arr[q + 2]); c.z1 = Math.max(c.z1, arr[q + 2]); } }
    return { data, parts };
  }
  /** What is written on the walls (client/notes.js). */
  let notes = null;
  function setNotes(map) {
    if (notes) { gl.deleteBuffer(notes.buf); notes = null; } if (!(map.notes && map.notes.length)) return; const f = noteMesh(map), cv = noteAtlas(map.id); if (!cv) return;
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW); if (tex.notes) gl.deleteTexture(tex.notes); const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
    for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    tex.notes = t; state.curTex = ''; notes = { buf, count: f.length / G.STRIDE };
  }
  function drawNotes() { if (!notes) return; setTex('notes'); gl.uniform1f(U.uCut, 1); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); bindMesh(notes); gl.drawArrays(gl.TRIANGLES, 0, notes.count); state.tris += notes.count / 3; gl.disable(gl.POLYGON_OFFSET_FILL); gl.uniform1f(U.uCut, 0); boundMesh = null; }
  /** The blood on the map: one buffer, cut into the same blocks as everything else. */
  let stains = null, stainP = null;
  function setStains(map) {
    if (stains) gl.deleteBuffer(stains.buf); stains = null; const L = stainsOf(map); if (!L.length) return; const hx = map.hx, hz = map.hz, cells = new Map();
    for (const q of L) { const i = Math.floor((q[1][0] + hx) / 14), j = Math.floor((q[1][2] + hz) / 14), k = i * 64 + j; let c = cells.get(k); if (!c) cells.set(k, c = { q: [], lane: !map.lane ? 0 : map.lane.swap ? j : i, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 }); c.q.push(q); }
    const d = new Float32Array(L.length * 66), parts = [...cells.values()]; let o = 0; for (const c of parts) { c.at = o / 33; c.n = c.q.length * 2; for (const [k, p, r, u, a, s] of c.q) for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const v = [0, 1, 2].map(i => p[i] + r[i] * x + u[i] * y); c.x0 = Math.min(c.x0, v[0]); c.x1 = Math.max(c.x1, v[0]); c.y0 = Math.min(c.y0, v[1]); c.y1 = Math.max(c.y1, v[1]); c.z0 = Math.min(c.z0, v[2]); c.z1 = Math.max(c.z1, v[2]); d.set([...v, x, y, k, s, 1, 1, 1, a], o); o += 11; } delete c.q; }
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); stains = { buf, parts, count: L.length * 6 };
  }
  function drawStains(see) {
    if (!stains) return; stainP ||= program(gl, CARD_VS, STAIN_FS, ['aPos', 'aUV', 'aCol']); gl.useProgram(stainP.p); gl.uniformMatrix4fv(stainP.u.uVP, false, state.vp); gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1.5, -3);
    gl.bindBuffer(gl.ARRAY_BUFFER, stains.buf); gl.disableVertexAttribArray(3); [[0, 3, 0], [1, 4, 12], [2, 4, 28]].forEach(([i, n, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 44, at); }); drawParts(stains, see || (() => true));
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(main.p); boundMesh = null;
  }
  /** Draw the blocks of a group that pass `see`; neighbours in the buffer go out in one call. */
  function drawParts(g, see) {
    if (!g.parts) { gl.drawArrays(gl.TRIANGLES, 0, g.count); state.tris += g.count / 3; return; }
    let a = -1, b = 0; const go = () => { if (a >= 0) { gl.drawArrays(gl.TRIANGLES, a * 3, (b - a) * 3); state.tris += b - a; } a = -1; };
    for (const c of g.parts) { if (!see(c)) { go(); continue; } if (a < 0) a = c.at; b = c.at + c.n; }
    go();
  }
  /** Which blocks the camera can see: near enough, not behind it, and not past the lane walls (they are taller than a player, so two lanes over is out of sight). */
  function viewTest(cam, far) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), f = [-sy * cp, sp, -cy * cp], m = state.mapRef, L = m.lane, hx = m.hx, hz = m.hz, ta = Math.tan(cam.fov / 2) * canvas.width / canvas.height, r = [cy, 0, -sy];
    const lane = L && cam.y < 6.5 && !cam.orbit ? Math.floor(((L.swap ? cam.z + hz : cam.x + hx)) / 14) : -1, pl = Math.abs(cam.pitch) < 0.6 ? [f, [f[0] * ta + r[0], f[1] * ta, f[2] * ta + r[2]], [f[0] * ta - r[0], f[1] * ta, f[2] * ta - r[2]]] : [f];
    return (c) => {
      if (lane >= 0 && Math.abs(c.lane - lane) > 1) return false;
      const dx = Math.max(c.x0 - cam.x, 0, cam.x - c.x1), dz = Math.max(c.z0 - cam.z, 0, cam.z - c.z1); if (dx * dx + dz * dz > far * far) return false;
      for (const p of pl) if ((p[0] > 0 ? c.x1 - cam.x : c.x0 - cam.x) * p[0] + (p[1] > 0 ? c.y1 - cam.y : c.y0 - cam.y) * p[1] + (p[2] > 0 ? c.z1 - cam.z : c.z0 - cam.z) * p[2] < -0.1) return false;
      return true;
    };
  }
  /** The fixed shadow map covers 76 m around the camera and is redrawn when the camera has moved on 8 m. */
  function moveShadow(x, z) {
    const q = [Math.round(x / 8) * 8, Math.round(z / 8) * 8]; if (state.shAt && state.shAt[0] === q[0] && state.shAt[1] === q[1]) return false; state.shAt = q;
    state.shBox = { x0: q[0] - 38, x1: q[0] + 38, y0: -1.5, y1: state.maxY, z0: q[1] - 38, z1: q[1] + 38 }; state.lightVP = lightMatrix(state.theme.sun, state.shBox); renderShadow(); return true;
  }
  function renderShadow() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo); gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
    gl.useProgram(shp.p); gl.uniformMatrix4fv(shp.u.uLightVP, false, state.lightVP);
    for (const g of state.groups) {
      if (g.noShadow) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, g.buf);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, g.pk ? PACK : STRIDE_B, 0);
      gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3);
      const b = state.shBox; drawParts(g, (c) => c.x1 > b.x0 - 14 && c.x0 < b.x1 + 14 && c.z1 > b.z0 - 14 && c.z0 < b.z1 + 14);
    }
    gl.cullFace(gl.BACK); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
  }

  const NLIGHT = 8, LP = new Float32Array(NLIGHT * 4), LC = new Float32Array(NLIGHT * 3), LD = new Float32Array(NLIGHT * 4);
  /** Light for a physically based gun in your hands: the lamps of the street as they are, but not your own torch, which sits beside your eye and would burn it white; and a soft light over your shoulder that goes where you look, so that it can be read in the dark. */
  function holdLight(PU) {
    const C = Float32Array.from(LC), c = state.cam, v = state.view, k = [0.30, 0.85, 0.45], w = [0, 1, 2].map(i => v[i * 4] * k[0] + v[i * 4 + 1] * k[1] + v[i * 4 + 2] * k[2]); 
    let sum = 0; for (let i = 0; i < NLIGHT; i++) {                       // polished steel an arm's length from your eye: all the lamps together may light it no more than one street lamp a few metres away would
      const d = Math.hypot(LP[i * 4] - c[0], LP[i * 4 + 1] - c[1], LP[i * 4 + 2] - c[2]), rad = LP[i * 4 + 3] || 1, top = Math.max(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]), w2 = Math.max(0, 1 - (d / rad) ** 4) ** 2; if (d < 0.9) C.fill(0, i * 3, i * 3 + 3); else sum += top * 1.5 * w2 / (1 + (LD[i * 4 + 3] > -1 ? 0.016 : 0.13) * d * d);
    }
    for (let i = 0, k = 0.7 * Math.min(1, 0.36 / Math.max(sum, 1e-4)); i < C.length; i++) C[i] *= k;
    gl.uniform3fv(PU['uLC[0]'], C); gl.uniform1f(PU.uDynOn, 0); gl.uniform1f(PU.uShadowOn, 0); gl.uniform1f(PU.uFogOn, 0); gl.uniform3fv(PU.uSun, w); gl.uniform1f(PU.uLight, Math.max(0.74, state.theme.light) * (state.dim < 1 ? 0.85 : 1)); gl.uniform1f(PU.uDark, 0.95);
  }
  function uploadLights(off) {
    gl.uniform4fv(U['uLP[0]'], LP); gl.uniform3fv(U['uLC[0]'], off ? new Float32Array(NLIGHT * 3) : LC); gl.uniform4fv(U['uLD[0]'], LD);
  }
  /** Set up to 8 dynamic lights: { x,y,z, r (radius), c:[r,g,b] (already scaled by intensity), dir:[x,y,z]|null, cone (cos half-angle) }. */
  function setLights(list) {
    fshV.seen = false; fshV.i = -1; LP.fill(0); LC.fill(0); LD.fill(0); for (let i = 0; i < NLIGHT; i++) LD[i * 4 + 3] = -2;
    for (let i = 0; i < Math.min(NLIGHT, list.length); i++) {
      const l = list[i]; LP.set([l.x, l.y, l.z, l.r], i * 4); LC.set(l.c, i * 3);
      if (l.shadow && !fshV.seen) { fshV.seen = true; const d = fshV.at; if (!d || Math.hypot(d[0] - l.shadow[0], d[1] - l.shadow[1], d[2] - l.shadow[2]) > 0.35) { if (d) fshV.ready = false; fshV.at = l.shadow.slice(0, 3); } fshV.i = i; fshV.r = Math.min(13, l.r); fshV.sway = l.shadow.slice(3, 5); }
      if (l.dir) LD.set([l.dir[0], l.dir[1], l.dir[2], l.cone ?? 0.8], i * 4);
    }
    if (!fshV.seen) fshV.at = null; gl.useProgram(main.p); uploadLights(false); commonRev++;
  }
  /** Sun, sky, fog and camera uniforms for a program (the world's, or the character one). */
  function common(U, dim) {
    const t = state.theme;
    gl.uniform3fv(U.uSun, t.sun);
    gl.uniform3fv(U.uSunCol, [0.82 * (dim < 1 ? 0.55 : 1), 0.76 * (dim < 1 ? 0.6 : 1), 0.62 * (dim < 1 ? 0.7 : 1)]);
    gl.uniform3fv(U.uSky, t.sky.map(c => 0.34 + c * 0.55));
    gl.uniform3fv(U.uGnd, t.fog.map(c => 0.2 + c * 0.32));
    gl.uniform3fv(U.uFog, t.fog.map(c => c * dim * 0.88));
    gl.uniform2f(U.uFogRange, t.fogNear * (dim < 1 ? 0.7 : 1) * state.fogScale, t.fogFar * (dim < 1 ? 0.7 : 1) * state.fogScale);
    gl.uniform1f(U.uLight, t.light * dim); gl.uniform1f(U.uBright, state.bright); gl.uniform1f(U.uDark, 0.8);
    gl.uniform3fv(U.uCam, state.cam); gl.uniform1f(U.uFlash, 0);
    gl.uniform1i(U.uDyn, 7); gl.uniformMatrix4fv(U.uDynVP, false, dyn.vp); gl.uniform1f(U.uDynOn, dyn.ready ? 1 : 0); fireU(U);
    if (hdr) rain.uniforms(U, ROOFU, state.inVM ? 0 : state.rain); gl.uniform1f(U.uMist, state.mist || 0); gl.uniform1f(U.uTime2, (state.time || 0) % 600);
    gl.uniform1f(U.uFogOn, 1); gl.uniform1f(U.uShadowOn, shadowOk ? 1 : 0); gl.uniform1f(U.uShadowTexel, 1 / SHADOW_SIZE); gl.uniform1f(U.uShadowQ, state.shadowQ);
    gl.uniform1i(U.uTex, 0); gl.uniform1i(U.uShadow, 1); gl.uniformMatrix4fv(U.uVP, false, state.vp); gl.uniformMatrix4fv(U.uLightVP, false, state.lightVP);
  }
  function setCommon(dim) {
    common(U, dim); gl.uniform1f(U.uSpec, 0); gl.uniform1f(U.uUVMul, 1); gl.uniform3f(U.uInvS, 1, 1, 1);
    gl.uniform1f(U.uRim, 0.12); gl.uniform1f(U.uOutlineOn, 0); gl.uniform1f(U.uOutline, 0); state.outlineW = 0; state.inVM = false; resetUC();
  }

  // ---- rain (client/rain.js): the map of the roofs stays on unit 14, which the flames only need until their film has arrived
  const rain = createRain(gl, program, tn), ROOFU = 14; let rainFor = null;
  /** The falling part of it, inside the blended pass. wind: [x, z] m/s; lots: 0-1 how many drops */
  function drawRain(t, dt, wind, lots) { if (!hdr || !state.raining) return 0; const n = rain.draw({ vp: state.vp, cam: state.cam, t, dt, LP, LC, LD, unit: ROOFU, k: 1, wind, lots, amb: state.theme.fog.map(c => 0.010 + c * 0.16) }); gl.useProgram(main.p); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE); boundMesh = null; return n; }
  // ---- Blender characters: same lighting, their own skinned program (client/models.js)
  let commonRev = 0; const modelRev = new Map();
  const models = createModels({ gl, ground: () => state.solid || null, wet: (x, y, z) => state.raining && rain.roof && rain.roof.at(x, z) < y + 0.3 ? 1 : 0, ready() { state.onModels && state.onModels(); }, setScenery(car, props, index, big, bigIndex, scene, sceneIndex, ...more) { setCar(car); for (let i = 0; i < more.length; i += 2) setProps(more[i], more[i + 1]); setProps(props, index); setProps(big, bigIndex); setProps(scene, sceneIndex); const m = state.mapRef; if (m) { state.mapRef = null; setMap(m); boundMesh = null; state.curTex = ''; } }, program: (...a) => program(gl, ...a), FS: tn(FS), SH_FS, state, dirty() { boundMesh = null; state.curTex = ''; },
    common(MU) {
      if (modelRev.get(MU) === commonRev) return; modelRev.set(MU, commonRev); common(MU, state.dim); gl.uniform1f(MU.uMicro, 0); gl.uniform1f(MU.uOutlineOn, 0); gl.uniform1f(MU.uEmit, 0); gl.uniform1f(MU.uRim, 0.22);
      gl.uniform4fv(MU['uLP[0]'], LP); gl.uniform3fv(MU['uLC[0]'], LC); gl.uniform4fv(MU['uLD[0]'], LD);
    } });
  // ---- .glb models with physically based materials (client/glb.js, client/pbr.js). They need WebGL 2 and the HDR path; without those load() says so and callers keep what they have
  const pbr = hdr ? createPBR({ gl, program: (...a) => program(gl, ...a), FS: tn(FS), state, dirty() { boundMesh = null; state.curTex = ''; }, sky: (rot) => drawSky({ yaw: 0, pitch: 0, fov: Math.PI / 2 }, 1, state.dim || 1, rot), lights: () => ({ LP, LC }),
    common(PU) { common(PU, state.dim); gl.uniform4fv(PU['uLP[0]'], LP); gl.uniform3fv(PU['uLC[0]'], LC); gl.uniform4fv(PU['uLD[0]'], LD); gl.uniformMatrix4fv(PU.uView, false, state.view); gl.uniformMatrix4fv(PU.uProjection, false, state.inVM ? state.vmP : state.proj); if (state.inVM) holdLight(PU); } }) : null;
  const glb = {
    ok: !!pbr, async load(url) { if (!pbr) throw new Error('.glb models need WebGL 2 with HDR'); const g = await loadGLB(gl, url); boundMesh = null; state.curTex = ''; return g; }, free: (g) => freeGLB(gl, g), /** A file without putting it on the graphics card yet; and doing that. */ read: readGLB, async upload(g) { const q = await uploadGLB(gl, g); boundMesh = null; state.curTex = ''; return q; },
    /** See draw in client/pbr.js. Between beginViewmodel and endViewmodel the place is given in front of the eye, and the model is still lit and mirrored by the world it is in. */
    draw(g, o = {}) { if (!pbr) return false; if (state.inVM) { const s = o.size || 1, y = (o.yaw || 0) / 2, M = o.matrix || mat.trs(o.at || [0, 0, 0], [0, Math.sin(y), 0, Math.cos(y)], [s, s, s]); o = { ...o, matrix: mat.mul(mat.inv(state.view), M) }; } const k = pbr.draw(g, o); gl.useProgram(main.p); return k; },
    /** A character with a rifle, bent to its aim: rifleman in client/pbr.js. */ rifleman: (g, o) => pbr ? pbr.rifleman(g, o) : null,
    /** Six pictures (+x -x +y -y +z -z) to mirror instead of the street round you; null goes back. */
    environment: (urls) => pbr ? pbr.environment(urls) : null,
  };
  /** Draw an infected with its Blender model; null while the model is still loading (use the simple body then). */
  /** Same for the survivors: rest joints of an operator's model (null while loading), and drawing it in a given pose. */
  const survivorModel = (name) => models.survivor(name);
  function survivor(name, q, tc) { const p = models.soldier(name, q, tc); gl.useProgram(main.p); return p; }
  /** Draw the queued horde (figures drawn with `batch`). */
  function flushCrowd() { const n = models.flush(); renderDyn(); renderFire(); gl.useProgram(main.p); return n; }
  function character(e, t, o) { const p = models.draw(e, t, o); if (p) gl.useProgram(main.p); return p; }

  // Canvas size and render size are separate: the world renders at `scale` of the canvas and client/post.js upscales it.
  let rw = canvas.width, rh = canvas.height; const NEAR = 0.06, FAR = 400;
  function resize(w, h, scale = 1) {
    if (!post) { w = Math.max(160, Math.floor(w * scale)); h = Math.max(120, Math.floor(h * scale)); scale = 1; }
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    rw = Math.max(160, Math.round(w * scale)); rh = Math.max(120, Math.round(h * scale));
  }
  /** Call once everything opaque in the world is drawn: ambient shadowing goes on before glass, particles and the gun. */
  function occlude() {
    if (!post) return; const v = { near: NEAR, far: FAR, tan: Math.tan(state.fov / 2), aspect: canvas.width / canvas.height }, b = viewBasis(), any = state.fx.ao > 0 || hdr && (state.fx.ssr > 0 || state.fx.air > 0);
    if (!any) return; if (state.fx.ao > 0) post.occlude(v, state.fx.ao);
    if (hdr) { Object.assign(v, { r: b.r, u: b.u, f: b.f, cam: state.cam, time: (state.time || 0) % 600, LP, LC, LD, rain: state.rain * (state.wetK ?? 1) }); if (state.fx.ssr > 0) post.reflect(v, state.fx.ssr); if (state.fx.air > 0) post.air(v, state.fx.air, state.theme.fog); }
    gl.useProgram(main.p); bindDyn();
  }
  /** Finish the frame: bloom, edge smoothing, upscale and sharpen onto the canvas, then the outlines of teammates on top. lines: [{ tag, col: [r,g,b], a }] */
  let flatP = null, maskT = null, maskF = null, maskW = 0, maskH = 0, edgeP = null;
  function end(lines = []) {
    if (post) { post.end(canvas.width, canvas.height, state.fx, state.theme && state.theme.grade, { list: state.heat || [], near: NEAR, far: FAR, t: performance.now() / 1000 % 600, lens: state.lens || 0 }); state.heat = null; gl.useProgram(main.p); }
    if (lines.length || markList.length) outlines(lines); markList.length = 0; marks = null;
  }
  /** Each teammate's own shape is drawn flat into a small picture; whatever lies just outside it is the outline. */
  function outlines(lines) {
    const w = Math.max(2, canvas.width >> 1), h = Math.max(2, canvas.height >> 1);
    if (!maskT) { maskT = gl.createTexture(); maskF = gl.createFramebuffer(); edgeP = program(gl, 'attribute vec2 aP; varying vec2 v; void main(){ v = aP * 0.5 + 0.5; gl_Position = vec4(aP, 0.0, 1.0); }', `precision highp float; varying vec2 v; uniform sampler2D uM; uniform vec2 uPx;
void main(){ vec4 c = texture2D(uM, v), m = vec4(0.0); for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; vec4 q = texture2D(uM, v + vec2(cos(a), sin(a)) * uPx * 1.6); if (q.a > m.a) m = q; q = texture2D(uM, v + vec2(cos(a), sin(a)) * uPx * 3.4) * 0.35; if (q.a > m.a) m = q; }
  float e = max(m.a - c.a * 1.2, 0.0), f = c.a * 0.07; gl_FragColor = vec4(m.a > 0.0 ? m.rgb / m.a : vec3(0.0), 1.0) * vec4(e + f, e + f, e + f, e + f); }`, ['aP']); }
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, maskT);
    if (maskW !== w || maskH !== h) { maskW = w; maskH = h; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.bindFramebuffer(gl.FRAMEBUFFER, maskF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, maskT, 0); }
    gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, maskF); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    models.flat(lines, state.vp);
    if (markList.length) {
      flatP ||= program(gl, 'attribute vec3 aPos; uniform mat4 uVP, uM; void main(){ gl_Position = uVP * uM * vec4(aPos, 1.0); }', 'precision mediump float; uniform vec4 uC; void main(){ gl_FragColor = uC; }', ['aPos']); gl.useProgram(flatP.p); gl.uniformMatrix4fv(flatP.u.uVP, false, state.vp); for (let i = 1; i < 4; i++) gl.disableVertexAttribArray(i); gl.enableVertexAttribArray(0);
      for (const [m, M, [c, a]] of markList) { gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE_B, 0); gl.uniformMatrix4fv(flatP.u.uM, false, M); gl.uniform4f(flatP.u.uC, c[0] * a, c[1] * a, c[2] * a, a); gl.drawArrays(gl.TRIANGLES, 0, m.count); }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(edgeP.p); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, maskT); gl.uniform1i(edgeP.u.uM, 4); gl.uniform2f(edgeP.u.uPx, 1 / w, 1 / h);
    for (let i = 1; i < 4; i++) gl.disableVertexAttribArray(i); gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.activeTexture(gl.TEXTURE0); gl.useProgram(main.p); boundMesh = null; state.curTex = '';
  }

  /** The sky, drawn after the map so it only costs the pixels that show it. A chapter with `theme.city` has the burning city (client/citysky.js). */
  let cityP = null;
  function drawSky(cam, aspect, dim, rot = null) {
    const t = state.theme; if (t.city && cityP == null) { try { cityP = program(gl, SKY_VS, tn(CITY_FS), ['aP']); } catch (e) { console.warn(e.message + '; plain sky'); cityP = false; } }
    const P = t.city && !state.plain && cityP || sky, u = P.u; gl.useProgram(P.p); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    gl.uniformMatrix3fv(u.uCamRot, false, rot || new Float32Array([cy, 0, -sy, sy * sp, cp, cy * sp, sy * cp, -sp, cy * cp]));                 // rot: one side of the reflection cube (client/pbr.js)
    gl.uniform1f(u.uTan, Math.tan(cam.fov / 2)); gl.uniform1f(u.uAspect, aspect); gl.uniform1f(u.uTime, state.time % 7200); gl.uniform1f(u.uBright, state.bright);
    if (P === sky) { gl.uniform3fv(u.uTop, t.sky.map(c => c * 0.8 * dim)); gl.uniform3fv(u.uHor, t.fog.map(c => c * dim)); gl.uniform3fv(u.uSunDir, t.sun); gl.uniform1f(u.uCloud, t.light > 0.9 ? (dim < 1 ? 1.2 : 0.8) : 0.0); } else {
      gl.uniform1f(u.uDetail, texQ === 'low' ? 0 : 1); const m = state.mapRef && state.mapRef.landmark, dx = m ? m.x - cam.x : 0, dz = m ? m.z - cam.z : 0, d = Math.hypot(dx, dz);              // the building the chapter leads to stands in the sky until you are close: bearing, half width, height (radians)
      gl.uniform4f(u.uMark, Math.atan2(dx, -dz) / (Math.PI * 2) + 0.5, m ? Math.max(0.085, Math.atan(m.r / d)) : 0, m ? Math.min(0.72, Math.max(0.36, Math.atan((m.top - cam.y) / d))) : 0, m && d > 34 ? 1 : 0);
    }
    for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(aP);
    gl.depthFunc(gl.LESS); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.useProgram(main.p); boundMesh = null;
  }

  /** Start a frame: clear, draw sky and the static map. cam = {x,y,z,yaw,pitch,roll,fov}. */
  function begin(cam, o = {}) {
    const w = canvas.width, h = canvas.height, aspect = w / h;
    state.cam = [cam.x, cam.y, cam.z]; state.look = { yaw: cam.yaw, pitch: cam.pitch }; state.mist = o.mist || 0; state.plain = !!o.plain; state.bright = o.brightness || 1; state.fogScale = o.fogScale || 1; state.time = o.time || 0;
    state.shadowQ = o.shadowQuality === 0 ? 0 : 1; state.fov = cam.fov; state.fx = o.fx || { ao: 0, bloom: 0, sharp: 0, samples: 4 };
    if (state.mapRef && state.theme && shadowOk) moveShadow(cam.x, cam.z);
    { let best = null, bs = 0; for (const l of o.keyLights || []) { const d = Math.hypot(l.x - cam.x, l.z - cam.z), s = (1 - d / 16) * (l.c[0] + l.c[1]); if (d < 16 && s > bs) { bs = s; best = l; } }       // the light that throws the shadows: the nearest lamp, else the moon
      const w = best ? norm3([(best.x - cam.x + Math.sin(cam.yaw) * 5) * 0.55, Math.max(2.4, best.y), (best.z - cam.z + Math.cos(cam.yaw) * 5) * 0.55]) : state.theme.sun, k = 0.06; dyn.dir = norm3(dyn.dir.map((v, i) => v + (w[i] - v) * k)); }
    bindDyn(); if (pbr && state.theme) { state.dim = o.weather === 'rain' ? 0.72 : 1; pbr.tick(); gl.useProgram(main.p); }
    // (if the HDR targets can't be made after all, the shaders built for them are no use: start over without them)
    if (post) { try { post.begin(rw, rh, state.fx.samples || 1); } catch (e) { console.warn(e.message + '; post-processing off'); post = null; if (hdr) { let again = false; try { again = !sessionStorage.getItem('nb.nohdr'); sessionStorage.setItem('nb.nohdr', '1'); } catch { /* private window */ } if (again) location.reload(); } } }
    if (!post) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); }
    const dim = o.weather === 'rain' ? 0.72 : 1; state.raining = o.weather === 'rain'; state.rain = state.raining && hdr && texQ !== 'low' ? 1 : 0; if (hdr && o.weather === 'rain') { if (rainFor !== state.mapRef && state.mapRef) { rainFor = state.mapRef; rain.setMap(state.mapRef, AWNING.at, ROOFU); } rain.bind(ROOFU); }
    const proj = M4.perspective(M4.ident(), cam.fov, aspect, NEAR, FAR);
    state.hideCeil = !!cam.orbit || cam.y > 17;
    const view = M4.view(M4.ident(), cam.x, cam.y, cam.z, cam.yaw, cam.pitch, cam.roll || 0);
    M4.mul(state.vp, proj, view); state.view = Float32Array.from(view); state.proj = Float32Array.from(proj);
    state.dim = dim; state.curTex = ''; commonRev++;
    gl.disable(gl.BLEND); gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // map
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.useProgram(main.p);
    gl.uniformMatrix4fv(U.uVP, false, state.vp); gl.uniformMatrix4fv(U.uLightVP, false, state.lightVP);
    gl.uniformMatrix4fv(U.uModel, false, IDENT); gl.uniformMatrix3fv(U.uRot, false, IDENT3);
    gl.uniform1i(U.uTex, 0); gl.uniform1i(U.uShadow, 1); gl.uniform1i(U.uDet, 2);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(U.uFogOn, 1); gl.uniform1f(U.uEmit, 0); gl.uniform1f(U.uAlpha, 1); gl.uniform1f(U.uUseTint, 0);
    gl.uniform1f(U.uShadowOn, shadowOk ? 1 : 0); gl.uniform1f(U.uShadowTexel, 1 / SHADOW_SIZE); gl.uniform1f(U.uShadowQ, state.shadowQ);
    setCommon(dim);
    if (hdr) gl.uniform1f(U.uWorld, texQ === 'low' ? 0 : 1);
    const see = state.mapRef && (state.mapRef.lane || state.mapRef.cells) ? viewTest(cam, state.theme.fogFar * state.fogScale + 3) : null;
    for (const g of state.groups) {
      if (g.noShadow && state.hideCeil) continue;
      const h = texQ !== 'low' && hi[g.tex || g.mat], det = h && h.d ? 1 : 0;
      if (det) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, h.d); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, h.c); state.curTex = ''; } else setTex(g.tex || g.mat);
      gl.uniform1f(U.uDetOn, det); if (hdr) gl.uniform1f(U.uLaid, GRAINY.has(g.mat) ? 0 : 5), gl.uniform1f(U.uCar, g.mat === 'carpaint' ? 1 : g.mat === 'carglass' ? 2 : 0), gl.uniform1f(U.uWet, g.emit ? 0 : (WET[g.mat] ?? 0) * (state.wetK ?? 1)); gl.uniform1f(U.uEmit, g.emit); gl.uniform1f(U.uMicro, g.emit ? 0 : det ? 0.06 : (MICRO[g.mat] ?? 0.2)); gl.uniform1f(U.uSpec, g.emit ? 0 : det ? 0.5 : (SPEC[g.mat] ?? 0));
      bindMesh(g); drawParts(g, see);
    }
    gl.uniform1f(U.uDetOn, 0); gl.uniform1f(U.uMicro, 0); gl.uniform1f(U.uSpec, 0); gl.uniform1f(U.uEmit, 0); if (hdr) { gl.uniform1f(U.uWorld, 0); gl.uniform1f(U.uWet, 0); gl.uniform1f(U.uCar, 0); } drawNotes(); resetUC();
    setTex('plain'); boundMesh = null;
    drawStains(see); drawSky(cam, aspect, dim);
  }

  // ---- dynamic drawing
  function setModel(x, y, z, R, sx, sy, sz) {
    model[0] = R[0] * sx; model[1] = R[1] * sx; model[2] = R[2] * sx; model[3] = 0;
    model[4] = R[3] * sy; model[5] = R[4] * sy; model[6] = R[5] * sy; model[7] = 0;
    model[8] = R[6] * sz; model[9] = R[7] * sz; model[10] = R[8] * sz; model[11] = 0;
    model[12] = x; model[13] = y; model[14] = z; model[15] = 1;
    gl.uniformMatrix4fv(U.uModel, false, model); gl.uniformMatrix3fv(U.uRot, false, R);
    gl.uniform3f(U.uInvS, 1 / sx, 1 / sy, 1 / sz);
  }
  let boundMesh = null, marks = null; const markList = [];
  /** Everything drawn until mark(null) also gets an outline in this colour (see outlines). */
  function mark(col, a = 1) { marks = col ? [col, a] : null; }
  const noteMark = (m) => { if (markList.length < 420) markList.push([m, Float32Array.from(model), marks]); };
  // per-draw uniform state is cached so unchanged values cost no GL calls (a soldier is ~150 draws)
  const uc = { tint: false, emit: -1, alpha: -1, flash: -1, spec: -1, r: -1, g: -1, b: -1, sx: 0, sy: 0, sz: 0, outW: -1 };
  const resetUC = () => { uc.tint = false; uc.emit = uc.alpha = uc.flash = uc.spec = uc.r = uc.g = uc.b = uc.sx = uc.sy = uc.sz = uc.outW = -1; };
  function drawMesh(m, x, y, z, R, sx, sy, sz, col, emit = 0, alpha = 1, spec = 0, flash = 0) {
    if (boundMesh !== m) { bindMesh(m); boundMesh = m; }
    setModel(x, y, z, R || IDENT3, sx, sy, sz);
    if (!uc.tint) { gl.uniform1f(U.uUseTint, 1); uc.tint = true; }
    if (col[0] !== uc.r || col[1] !== uc.g || col[2] !== uc.b) { gl.uniform3fv(U.uTint, col); uc.r = col[0]; uc.g = col[1]; uc.b = col[2]; }
    if (emit !== uc.emit) { gl.uniform1f(U.uEmit, emit); uc.emit = emit; }
    if (alpha !== uc.alpha) { gl.uniform1f(U.uAlpha, alpha); uc.alpha = alpha; }
    if (flash !== uc.flash) { gl.uniform1f(U.uFlash, flash); uc.flash = flash; }
    if (spec !== uc.spec) { gl.uniform1f(U.uSpec, spec); uc.spec = spec; }
    gl.drawArrays(gl.TRIANGLES, 0, m.count); state.tris += m.count / 3; if (marks) noteMark(m);
    if (state.outlineW > 0 && alpha > 0.99 && emit < 0.6 && !state.inVM) {          // inverted-hull outline
      gl.cullFace(gl.FRONT); gl.uniform1f(U.uOutlineOn, 1); gl.uniform1f(U.uOutline, state.outlineW);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
      gl.uniform1f(U.uOutlineOn, 0); gl.uniform1f(U.uOutline, 0); gl.cullFace(gl.BACK);
    }
  }
  /** Something that belongs to the street but can move (a car): shaded like the map itself, dust and rust included. kind: 1 paint, 2 glass. */
  function drawStreet(m, pos, Rm, mat, kind) {
    if (hdr) { gl.uniform1f(U.uWorld, texQ === 'low' ? 0 : 1); gl.uniform1f(U.uCar, kind); } drawBaked(m, pos[0], pos[1], pos[2], Rm, SPEC[mat] ?? 0.1); if (hdr) { gl.uniform1f(U.uWorld, 0); gl.uniform1f(U.uCar, 0); }
  }
  /** A mesh made afresh every frame (the Tether's tongue): same key, same buffer. */
  const lives = new Map();
  function live(key, data) { let m = lives.get(key); if (!m) { if (lives.size > 24) { for (const q of lives.values()) gl.deleteBuffer(q.buf); lives.clear(); } lives.set(key, m = { buf: gl.createBuffer(), count: 0 }); } gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); m.count = data.length / G.STRIDE; boundMesh = null; return m; }
  /** Draw a pre-baked mesh whose colours live in its vertices (no tint). */
  function drawBaked(m, x, y, z, Rm, spec = 0, emit = 0, sc = 1, alpha = 1) {
    if (boundMesh !== m) { bindMesh(m); boundMesh = m; }
    setModel(x, y, z, Rm || IDENT3, sc, sc, sc);
    gl.uniform1f(U.uUseTint, 0); gl.uniform1f(U.uEmit, emit); gl.uniform1f(U.uAlpha, alpha); gl.uniform1f(U.uFlash, 0); gl.uniform1f(U.uSpec, spec); if (alpha < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
    gl.drawArrays(gl.TRIANGLES, 0, m.count); if (alpha < 1) { gl.disable(gl.BLEND); gl.uniform1f(U.uAlpha, 1); } state.tris += m.count / 3; if (marks) noteMark(m);
    gl.uniform1f(U.uUseTint, 1); uc.tint = true; uc.emit = emit; uc.alpha = 1; uc.flash = 0; uc.spec = spec;
  }
  /** Set the dynamic-object look: outline width (metres, 0 = off) and rim-light strength. */
  function style(o = {}) { state.outlineW = o.outline || 0; gl.uniform1f(U.uRim, o.rim || 0); }
  const rotate = (yaw, pitch, roll = 0) => G.rotYXZ(rot, yaw, pitch, roll);

  /** Sharp box: centre, size, yaw (+pitch about its centre), colour, emissive 0..1, alpha. */
  function box(x, y, z, sx, sy, sz, yaw, pitch, col, emit = 0, alpha = 1, flash = 0) {
    drawMesh(meshes.cube, x, y, z, rotate(yaw, pitch), sx, sy, sz, col, emit, alpha, 0, flash);
  }
  /** Box with a rounded bevel (radius in metres). */
  function rbox(x, y, z, sx, sy, sz, yaw, pitch, col, r = 0.02, emit = 0, alpha = 1, spec = 0, roll = 0) {
    drawMesh(rboxMesh(sx / 2, sy / 2, sz / 2, r), x, y, z, rotate(yaw, pitch, roll), 1, 1, 1, col, emit, alpha, spec);
  }
  /** Box whose local frame is a full 3x3 rotation (attached parts / view-model). */
  function boxRot(x, y, z, sx, sy, sz, R, col, emit = 0, alpha = 1) { drawMesh(meshes.cube, x, y, z, R, sx, sy, sz, col, emit, alpha); }
  /** Capsule limb between two points. */
  function limb(ax, ay, az, bx, by, bz, r, col, spec = 0) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    drawMesh(capsuleMesh(r, Math.max(0.001, len - 2 * r)), (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, G.alignY(tmpR, dx, dy, dz), 1, 1, 1, col, 0, 1, spec);
  }
  /** Cylinder (or cone) between two points. */
  function tube(ax, ay, az, bx, by, bz, r0, r1, col, spec = 0, emit = 0, alpha = 1) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const m = Math.abs(r0 - r1) < 1e-4 ? meshes.cyl : frustumMesh(r1 / Math.max(r0, 1e-4), 1);
    // frustum mesh: unit height, bottom radius 1 (scaled to r0), top radius r1/r0; +Y points from a towards b
    drawMesh(m, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, G.alignY(tmpR, dx, dy, dz), r0, len, r0, col, emit, alpha, spec);
  }
  /** Draw a unit-length (y in [-0.5,0.5]) mesh stretched between two points; sr scales its radius. */
  function span(m, ax, ay, az, bx, by, bz, sr, col, spec = 0, emit = 0) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    drawMesh(m, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, G.alignY(tmpR, dx, dy, dz), sr, len, sr, col, emit, 1, spec);
  }
  function sphere(x, y, z, rx, ry, rz, col, emit = 0, alpha = 1, spec = 0, yaw = 0, pitch = 0) { const mr = Math.max(rx, ry, rz); drawMesh(mr < 0.03 ? meshes.sphereLo : mr < 0.09 ? meshes.sphereMid : meshes.sphere, x, y, z, rotate(yaw, pitch), rx, ry, rz, col, emit, alpha, spec); }
  function blob(x, y, z, r, alpha) { drawMesh(meshes.disc, x, y + 0.02, z, IDENT3, r, 1, r, [0, 0, 0], 0, alpha); }
  function texture(name, uvMul = 1) { setTex(name || 'plain'); gl.uniform1f(U.uUVMul, uvMul); }

  /** Queue one flame card standing at x,y,z; the whole batch is drawn at the end of the blended pass. */
  const flameQ = []; let flameP = null, flame0 = null, flameB = null;
  /** lx, lz: how far the tip leans, in metres (the wind, or a wall it licks up); age: 0-1, how far through its life this tongue is (left out: one that just keeps burning) */
  function flame(x, y, z, w, h, seed = 0, k = 1, lx = 0, lz = 0, age = 0.22) { if (flameQ.length < 620) flameQ.push([x, y, z, w, h, seed, k, lx, lz, age]); }
  /** Hot air over a fire, which makes what is behind it swim: x, y, z the middle of it, r metres across, k 0-1. Drawn when the picture is finished. */
  function heat(x, y, z, r, k) { const H = state.heat ||= []; if (H.length >= 3 || k < 0.02) return; const v = state.vp, w = v[3] * x + v[7] * y + v[11] * z + v[15]; if (w < 0.6) return; H.push([(v[0] * x + v[4] * y + v[8] * z + v[12]) / w * 0.5 + 0.5, (v[1] * x + v[5] * y + v[9] * z + v[13]) / w * 0.5 + 0.5, Math.min(0.9, r / (w * Math.tan(state.fov / 2)) * 0.5), k, w]); }
  // a small tile of two kinds of cloud noise for the flames: one look-up instead of a dozen sums for every pixel of fire
  let noiseT = null; const NU = 14, DU = 13;      // units 8-15 belong to fire: the sheets 8-12, the scene's depth 13, noise 14, the shadows a fire throws 15
  function noiseTex() {
    if (noiseT) return noiseT; const N = 128, d = new Uint8Array(N * N * 4), lat = (o, n) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) { const q = Math.sin((i + 1) * 12.9898 + o * 78.233) * 43758.5453; a[i] = q - Math.floor(q); } return a; };
    const oct = [0, 1].map(c => [8, 16, 32, 64].map((n, k) => [n, lat(c * 9 + k + 1, n), [0.5, 0.27, 0.15, 0.08][k]])), sm = (v) => v * v * (3 - 2 * v);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) { let v = 0; for (const [n, a, w] of oct[c]) { const X = x / N * n, Y = y / N * n, i = Math.floor(X), j = Math.floor(Y), u = sm(X - i), t = sm(Y - j), g = (p, q) => a[(q % n) * n + p % n]; v += w * ((g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - t) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * t); } d[(y * N + x) * 4 + c] = Math.max(0, Math.min(255, (v - 0.5) * 1.45 * 255 + 127.5)); }
    noiseT = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + NU); gl.bindTexture(gl.TEXTURE_2D, noiseT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT); return noiseT;
  }
  // the sheets filmed from the simulation (client/fx, made by art/fluid.py); until they are here flames are drawn from noise and there is no smoke
  const SHEETS = ['flame', 'flame.v', 'smoke', 'smoke.b', 'smoke.v']; let sheetsIn = 0;
  SHEETS.forEach((name, i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE8 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); gl.activeTexture(gl.TEXTURE0); if (typeof Image === 'undefined') return;
    const im = new Image(); im.onload = () => { gl.activeTexture(gl.TEXTURE8 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0); sheetsIn++; }; im.src = `/fx/${name}.webp`; });
  /** Hand a program the depth of everything solid, so that smoke and fire can fade into it. */
  function giveDepth(P, off) { const q = !off && post && post.depth(); gl.uniform1i(P.u.uDepth, DU); if (q) { gl.activeTexture(gl.TEXTURE0 + DU); gl.bindTexture(gl.TEXTURE_2D, q.tex); gl.activeTexture(gl.TEXTURE0); gl.uniform4f(P.u.uSoft, NEAR, FAR, 1 / q.w, 1 / q.h); } else gl.uniform4f(P.u.uSoft, 0, 0, 0, 0); }
  // Cards: each entry is kind, centre, half-right, half-up, colour + alpha, seed. Holes go first (they lie on walls), then everything else from far to near.
  const cardQ = []; let cardP = null, cardB = null;
  function card(kind, p, r, u, c, seed = 0) { if (cardQ.length < 1200) cardQ.push([kind, p, r, u, c, seed, 0]); }
  function viewBasis() { const { yaw, pitch } = state.look, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch); return { f: [-sy * cp, sp, -cy * cp], r: [cy, 0, -sy], u: [sy * sp, cp, cy * sp] }; }
  /** Lamp seen through damp air: a soft additive glow that faces the camera. */
  function haze(x, y, z, size, col, a) { const b = viewBasis(); card(4, [x, y, z], b.r.map(v => v * size), b.u.map(v => v * size), [...col, a], (x * 0.13 + z * 0.29) % 1); }
  function flushCards() {
    if (!cardQ.length) return;
    cardP ||= program(gl, CARD_VS, tn(CARD_FS), ['aPos', 'aUV', 'aCol']); cardB ||= gl.createBuffer(); const cam = state.cam, d = new Float32Array(cardQ.length * 66); let o = 0;
    for (const c of cardQ) c[6] = c[0] >= 1 && c[0] <= 3 || c[0] === 6 || c[0] >= 9 && c[0] < 10.5 ? 1e6 : Math.hypot(c[1][0] - cam[0], c[1][1] - cam[1], c[1][2] - cam[2]);
    cardQ.sort((a, b) => b[6] - a[6]);
    for (const [k, p, r, u, c, s] of cardQ) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { d.set([p[0] + r[0] * a + u[0] * b, p[1] + r[1] * a + u[1] * b, p[2] + r[2] * a + u[2] * b, a, b, k, s, c[0], c[1], c[2], c[3]], o); o += 11; }
    cardQ.length = 0;
    gl.useProgram(cardP.p); gl.uniformMatrix4fv(cardP.u.uVP, false, state.vp); gl.uniform1f(cardP.u.uT, performance.now() / 1000 % 600); giveDepth(cardP); gl.uniform1i(cardP.u.uSm, 10); gl.uniform1i(cardP.u.uSmB, 11); gl.uniform1i(cardP.u.uSmV, 12); gl.uniform3fv(cardP.u.uCam, state.cam); { const th = state.theme, k = th ? th.light * (state.dim ?? 1) * 0.5 : 0.1; gl.uniform3fv(cardP.u.uAmb, (th ? th.sky : [0.3, 0.35, 0.45]).map((c, i) => (0.34 + c * 0.55) * [0.86, 0.97, 1.16][i] * k)); } gl.uniform4fv(cardP.u['uLP[0]'], LP); gl.uniform3fv(cardP.u['uLC[0]'], LC); gl.uniform4fv(cardP.u['uLD[0]'], LD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
    gl.bindBuffer(gl.ARRAY_BUFFER, cardB); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.disableVertexAttribArray(3);
    [[0, 3, 0], [1, 4, 12], [2, 4, 28]].forEach(([i, n, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 44, at); });
    gl.drawArrays(gl.TRIANGLES, 0, d.length / 11); gl.disable(gl.POLYGON_OFFSET_FILL); gl.useProgram(main.p); boundMesh = null;
  }
  /** Real flames on something held in first person: x, y, z in the viewmodel's own space. Draws at once. */
  function vmFlame(list) {
    const keep = [state.vp, state.cam, state.veils, flameQ.splice(0)]; state.vp = state.vmP; state.cam = [0, 0, 0]; state.veils = null; for (const f of list) flameQ.push(f);
    gl.enable(gl.BLEND); gl.depthMask(false); gl.disable(gl.CULL_FACE); flushFlames(); gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE); [state.vp, state.cam, state.veils] = keep; flameQ.push(...keep[3]);
  }
  function flushFlames() {
    if (!flameQ.length) return;
    const filmed = sheetsIn === SHEETS.length, P = filmed ? flameP ||= program(gl, FLAME_VS, tn(FLAME_FS), ['aPos', 'aUV', 'aAge']) : flame0 ||= program(gl, FLAME_VS, tn(FLAME_FS0), ['aPos', 'aUV', 'aAge']); flameB ||= gl.createBuffer();
    const cam = state.cam, d = new Float32Array(flameQ.length * 48); let o = 0;
    flameQ.sort((a, b) => Math.hypot(b[0] - cam[0], b[2] - cam[2]) - Math.hypot(a[0] - cam[0], a[2] - cam[2]));
    for (const [x, y, z, w, h, s, k0, lx = 0, lz = 0, age = 0.22] of flameQ) { let k = k0; for (const q of state.veils || []) { const dx = x - cam[0], dz = z - cam[2], u = Math.max(0, Math.min(1, ((q.x - cam[0]) * dx + (q.z - cam[2]) * dz) / (dx * dx + dz * dz || 1))), m = Math.hypot(cam[0] + dx * u - q.x, cam[2] + dz * u - q.z) / q.r, v = (cam[1] + (y + h / 2 - cam[1]) * u - q.y) / 3.6; if (v < 1.05) k *= 1 - q.k * Math.max(0, Math.min(1, (1 - m) * 2.6)); } if (k < 0.02) continue;      // thick smoke hides the flames behind it
      const l = Math.hypot(x - cam[0], z - cam[2]) || 1, rx = (z - cam[2]) / l * w / 2, rz = -(x - cam[0]) / l * w / 2; for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { d.set([x + rx * u + lx * v, y + h * v, z + rz * u + lz * v, u, v, s, k, age], o); o += 8; } }
    flameQ.length = 0;
    gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, state.vp); gl.uniform1f(P.u.uT, performance.now() / 1000 % 600); if (filmed) { gl.uniform1i(P.u.uFl, 8); gl.uniform1i(P.u.uFlV, 9); } else { noiseTex(); gl.activeTexture(gl.TEXTURE0 + NU); gl.bindTexture(gl.TEXTURE_2D, noiseT); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(P.u.uNoise, NU); } giveDepth(P, state.vp === state.vmP); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, flameB); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    gl.disableVertexAttribArray(3); [[0, 3, 0], [1, 4, 12], [2, 1, 28]].forEach(([i, n, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, at); });
    gl.drawArrays(gl.TRIANGLES, 0, o / 8); gl.useProgram(main.p); boundMesh = null;
  }

  /** Switch to blended, non-depth-writing mode for particles / beams. */
  function transparent(on) {
    if (on) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE); }
    else { if (!state.inVM) { flushCards(); flushFlames(); } gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.CULL_FACE); }
  }

  /** World-space line list [x,y,z,x,y,z,...] in one colour. */
  function lines(data, count, col, alpha) {
    gl.uniformMatrix4fv(U.uModel, false, IDENT); gl.uniformMatrix3fv(U.uRot, false, IDENT3); gl.uniform3f(U.uInvS, 1, 1, 1);
    setTex('plain');
    gl.uniform1f(U.uUseTint, 1); gl.uniform3fv(U.uTint, col); gl.uniform1f(U.uEmit, 1); gl.uniform1f(U.uAlpha, alpha); resetUC();
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    for (let i = 1; i < 4; i++) gl.disableVertexAttribArray(i);
    gl.vertexAttrib3f(1, 0, 1, 0); gl.vertexAttrib3f(2, 1, 1, 1); gl.vertexAttrib2f(3, 0, 0);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.drawArrays(gl.LINES, 0, count * 2);
    boundMesh = null;
  }

  /** Draw in camera space after clearing depth (first-person weapon). */
  function beginViewmodel(fov) {
    state.inVM = true; gl.uniform1f(U.uRim, 0.35); uploadLights(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const proj = M4.perspective(M4.ident(), fov, canvas.width / canvas.height, 0.02, 20);
    state.vmP = Float32Array.from(proj); gl.uniformMatrix4fv(U.uVP, false, proj);
    gl.uniform1f(U.uFogOn, 0); if (hdr) gl.uniform1f(U.uRain, 0); gl.uniform1f(U.uShadowOn, 0); gl.uniform1f(U.uDynOn, 0); fireU(U, true);
    gl.uniform3fv(U.uCam, [0, 0, 0]);
    gl.uniform3fv(U.uSun, [0.35, 0.8, 0.55]);
    gl.uniform1f(U.uLight, Math.max(0.74, state.theme.light) * (state.dim < 1 ? 0.85 : 1)); gl.uniform1f(U.uDark, 0.95);   // the gun in your hands stays close to its old brightness so it reads against the darker world
  }
  function endViewmodel() {
    state.inVM = false; gl.uniform1f(U.uRim, 0.12); uploadLights(false);
    gl.uniformMatrix4fv(U.uVP, false, state.vp); gl.uniform1f(U.uFogOn, 1); if (hdr) gl.uniform1f(U.uRain, state.rain); gl.uniform1f(U.uShadowOn, shadowOk ? 1 : 0);
    gl.uniform1f(U.uDynOn, dyn.ready ? 1 : 0); fireU(U); gl.uniform3fv(U.uCam, state.cam); gl.uniform3fv(U.uSun, state.theme.sun); gl.uniform1f(U.uSpec, 0); setCommonLight(); resetUC();
  }
  function setCommonLight() { gl.uniform1f(U.uLight, state.theme.light * state.dim); gl.uniform1f(U.uDark, 0.8); }

  /** Project a world point to screen pixels (CSS-independent canvas coords). Returns null if behind the camera. */
  function project(x, y, z) {
    const m = state.vp;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.05) return null;
    return { x: (cx / cw * 0.5 + 0.5) * canvas.width, y: (1 - (cy / cw * 0.5 + 0.5)) * canvas.height, w: cw };
  }

  return { gl, glb, rain: drawRain, ground: () => state.solid || null, wetAt: (x, y, z) => state.raining && rain.roof && rain.roof.at(x, z) < y + 0.3 ? 1 : 0, roofAt: (x, z) => rain.roof ? rain.roof.at(x, z) : 0, set lens(v) { state.lens = v; }, setMap, resize, begin, occlude, end, flushCrowd, hdr, viewBasis, set wetK(v) { state.wetK = v; }, lit: { LP, LC, LD }, get post() { return post && post.info; }, character, survivorModel, survivor, models, onModels(f) { state.onModels = f; }, box, rbox, boxRot, limb, tube, sphere, blob, flame, heat, vmFlame, card, haze, viewBasis, texture, rotate, drawMesh, meshes, rboxMesh, capsuleMesh,
    transparent, lines, style, mark, loftMesh, live, drawBaked, drawStreet, setLights, span, beginViewmodel, endViewmodel, project, state, shadowOk, uploadTextures };
}

const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
