// Physically based materials for models that come as .glb files (client/glb.js): Cook-Torrance (GGX, Smith, Schlick), albedo / tangent-space normal / metallic / roughness / occlusion maps,
// reflections from a cube map, a variant for human skin, ACES film curve and sRGB.
//
// Light here is linear. The rest of the game lights its world in display colours and sends everything through one film curve at the very end (client/post.js, TONE). Two things keep the two worlds together:
//   - a light's strength arrives in the game's units and is turned into linear light (toLinear), so a lamp reaches just as far on a .glb model as on the wall beside it;
//   - ACES and sRGB are applied here, once, and the result is stored as the value that the final curve will turn back into exactly that colour (untone).
import { SLOT, poseGLB, localsOf, worldsOf, jointsOf, mat } from './glb.js';
import { findRig, poseRifleman } from './kinematics.js';
import { CLOTH, GUNMAT, TYPE, detailTile } from './detail.js';

export const PBR_GLSL = `
const float PI = 3.14159265359;
/** GGX: how many of the tiny facets face half way between eye and light. a: roughness squared. */
float D_GGX(float nh, float a){ float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / max(PI * d * d, 1e-7); }
/** Smith, height-correlated: how many of them hide one another. The 1 / (4 nl nv) of Cook-Torrance is already in it. */
float V_Smith(float nl, float nv, float a){ float a2 = a * a; return 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-5); }
/** Schlick: everything mirrors at a grazing angle. */
vec3 F_Schlick(vec3 f0, float vh){ return f0 + (1.0 - f0) * pow(clamp(1.0 - vh, 0.0, 1.0), 5.0); }
/** One light on one surface. Returns reflected light for a light of strength 1 (times pi, so that a white wall under it is 1). */
vec3 cookTorrance(vec3 n, vec3 v, vec3 l, vec3 alb, vec3 f0, float metal, float rough){
  float nl = dot(n, l); if (nl <= 0.0) return vec3(0.0); vec3 h = normalize(l + v); float nv = max(dot(n, v), 1e-3), nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0), a = max(rough * rough, 0.0025);
  vec3 F = F_Schlick(f0, vh); return ((1.0 - F) * (1.0 - metal) * alb / PI + D_GGX(nh, a) * V_Smith(nl, nv, a) * F) * nl * PI;
}
/** What a rough surface mirrors of its surroundings (Karis' fit of the split sum). */
vec3 envSpecular(vec3 f0, float rough, float nv){ vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04); float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; vec2 ab = vec2(-1.04, 1.04) * a + r.zw; return f0 * ab.x + ab.y; }
/**
 * The same light on skin. Light goes in, wanders about and comes out a little way off, red the furthest: so the lit side reaches round past the edge of the shadow (wrap) and the edge itself turns warm.
 * thin: 0 cheek .. 1 ear, where a lamp behind shines through. Two highlights: the oily one and a broader, softer one.
 */
vec3 skinLight(vec3 n, vec3 v, vec3 l, vec3 alb, float rough, float thin){
  float raw = dot(n, l), nl = max(raw, 0.0), nv = max(dot(n, v), 1e-3); vec3 h = normalize(l + v); float nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0); vec3 F = F_Schlick(vec3(0.028), vh);
  vec3 wrap = vec3(0.42, 0.20, 0.13), dif = clamp((raw + wrap) / ((1.0 + wrap) * (1.0 + wrap)), 0.0, 1.0);                      // divided twice: what reaches further is spread thinner, no light is made up
  float edge = smoothstep(-0.30, 0.05, raw) * (1.0 - smoothstep(0.05, 0.45, raw)); vec3 warm = vec3(1.0, 0.28, 0.14) * edge * 0.16;
  vec3 through = vec3(1.0, 0.24, 0.10) * pow(clamp(dot(v, -normalize(l + n * 0.35)), 0.0, 1.0), 3.0) * thin * 1.4;
  float a1 = max(rough * rough, 0.01), a2 = max(rough * rough * 2.1, 0.03), s = (D_GGX(nh, a1) * V_Smith(max(nl, 1e-4), nv, a1) * 0.7 + D_GGX(nh, min(a2, 1.0)) * V_Smith(max(nl, 1e-4), nv, min(a2, 1.0)) * 0.3) * nl * PI;
  return alb * (dif * (1.0 - F) + warm + through) + F * s;
}
/**
 * Hair (Kajiya and Kay, with Scheuermann's two highlights). A hair is a thread, so it shines not where its surface faces half way but all along the ring at right angles to it: that is the bright band round a head.
 * t: along the strand, root to tip. n: the shape of the whole head of hair, not of the strip. First highlight: off the outside of the hair, the colour of the light, nearer the tip. Second: has been through the hair, takes its colour, nearer the root and wider. off: differs from strand to strand, breaks the band up.
 */
vec3 hairLight(vec3 t, vec3 n, vec3 v, vec3 l, vec3 alb, float off){
  vec3 h = normalize(l + v); float nl = dot(n, l), a = dot(normalize(t + n * (off - 0.10)), h), b = dot(normalize(t + n * (off + 0.12)), h), lit = smoothstep(-0.25, 0.55, nl);
  float one = pow(max(1.0 - a * a, 0.0), 60.0) * smoothstep(-1.0, 0.0, a), two = pow(max(1.0 - b * b, 0.0), 11.0) * smoothstep(-1.0, 0.0, b), rim = pow(clamp(dot(v, -l), 0.0, 1.0), 6.0) * pow(1.0 - abs(dot(n, v)), 2.0);
  return (alb * clamp(mix(0.22, 1.0, nl), 0.0, 1.0) * 0.85 + vec3(0.075) * one + alb * 0.95 * two) * lit + alb * rim * 1.5;
}
/** The fuzz of wool and cotton: fibres that stand up catch the light along the edge of a sleeve or a shoulder, softly wrapped so that folds stay deep instead of black. */
vec3 computeFabricSheen(vec3 N, vec3 V, vec3 L, vec3 baseColor, float roughness){
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2), wrap = clamp((dot(N, L) + 0.45) / 1.45, 0.0, 1.0); vec3 sheenTint = mix(baseColor, vec3(1.0), 0.35 * smoothstep(0.0, 0.10, dot(baseColor, vec3(0.333))) + 0.02); return sheenTint * rim * wrap * (0.45 * roughness);      // black cloth keeps a dark edge
}
/** Where two things touch, a lamp does not get in either: the occlusion map read as an opening angle, and the light let through if it falls inside (Chan). */
float contact(float nl, float ao){ return clamp(abs(nl) + 2.0 * ao * ao - 1.0, 0.0, 1.0); }
#ifdef IS_FABRIC
float ridge(vec3 q){ float x = 1.0 - abs(2.0 * vnoise3(q).x - 1.0); return x * x; }
/**
 * Stitches and folds as relief. uv: in metres along the cloth; rest: the same spot on the body as it was modelled, so that folds stay where they are in the cloth instead of sliding through it when the wearer walks.
 * weaveScale: stitches per metre. wrinkleScale: depth of the folds in metres. bent: 0 in the middle of a limb .. 1 right at a joint, where cloth bunches up.
 */
vec3 perturbClothNormal(vec3 N, vec3 worldPos, vec2 uv, vec3 rest, float weaveScale, float wrinkleScale, float bent){
  // 1. threads that pass over and under. Where a stitch gets smaller than a few pixels it is faded out: it could only flicker
  vec2 wUV = uv * weaveScale, fw = fwidth(wUV); float fine = 1.0 - smoothstep(0.22, 0.55, max(fw.x, fw.y)), threadX = sin(wUV.x * 6.28318) * cos(wUV.y * 3.14159), threadY = sin(wUV.y * 6.28318) * cos(wUV.x * 3.14159);
  float weaveHeight = max(threadX, threadY) * 0.085 / weaveScale * fine;
  // 2. long diagonal folds, and sharper creases that gather at elbows, shoulders, waist and knees
  vec2 f = vec2(rest.x * 0.9 + rest.z * 0.7, rest.y); float foldWave1 = sin((f.x * 14.0 + f.y * 22.0) + sin(f.x * 8.0) * 1.5), foldWave2 = cos((f.x * 26.0 - f.y * 18.0) + rest.z * 12.0), crease = ridge(rest * vec3(9.0, 17.0, 9.0) + vec3(0.0, f.x * 5.0, 0.0)) * 0.7 + ridge(rest * vec3(19.0, 37.0, 19.0) + 4.0) * 0.3;
  float wrinkleHeight = ((foldWave1 * 0.65 + foldWave2 * 0.35) * 0.45 + crease * (0.55 + 1.3 * bent)) * wrinkleScale;
  // 3. height to normal, from how it changes between neighbouring pixels
  float h = weaveHeight + wrinkleHeight; vec3 dPosX = dFdx(worldPos), dPosY = dFdy(worldPos), r1 = cross(dPosY, N), r2 = cross(N, dPosX); float det = dot(dPosX, r1); if (abs(det) < 1e-12) return N;
  return normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}
#endif
/** ACES film curve (Stephen Hill's fit of the reference and sRGB output transforms). Linear sRGB in, linear sRGB 0..1 out. */
vec3 acesFilmic(vec3 c){
  c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
}
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
/** A strength in the game's display units as linear light. 1.4 and not 2.2, because the game's units go through a film curve of their own: with this and an exposure of 2.7 a grey card looks the same in both, from a dark corner to right under a lamp (test/glb.js). The curve is applied to the brightness and not to each channel, so a warm lamp keeps its colour instead of turning red. */
vec3 toLinear(vec3 c){ c = max(c, vec3(0.0)); return c * pow(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4), 0.4); }
`;

export const PBR_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;
layout(location = 3) in vec4 aTangent; // w = handedness (+1 or -1)
layout(location = 4) in uvec4 aJoints;  // bone indices (JOINTS_0)
layout(location = 5) in vec4 aWeights;  // how much each one pulls (WEIGHTS_0)
layout(location = 6) in vec4 aTint;

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProjection;
uniform mat3 uNormalMatrix;
uniform mat4 uLightVP;
uniform highp sampler2D uJoints;      // three texels a joint: the rows of its matrix
uniform float uSkinned;
uniform float uTinted;

out vec3 vWorld;
out vec2 vUV;
out mat3 vTBN;
out vec4 vTint;
out vec4 vLP;
out vec4 vLocal; // where this spot is on the model as it was made; w: how close to a joint

/** Matrix of one joint. From a texture and not from uniform mat4[128]: 128 matrices are 512 uniform vectors and WebGL 2 promises only 256, so phones may refuse them. This way a rig can have 682 bones. */
mat4 joint(uint j){ int i = int(j) * 3; vec4 a = texelFetch(uJoints, ivec2(i & 255, i >> 8), 0); i++; vec4 b = texelFetch(uJoints, ivec2(i & 255, i >> 8), 0); i++; vec4 c = texelFetch(uJoints, ivec2(i & 255, i >> 8), 0); return transpose(mat4(a, b, c, vec4(0.0, 0.0, 0.0, 1.0))); }

void main() {
  mat4 skinMatrix = mat4(1.0);
  if (uSkinned > 0.5) skinMatrix = aWeights.x * joint(aJoints.x) + aWeights.y * joint(aJoints.y) + aWeights.z * joint(aJoints.z) + aWeights.w * joint(aJoints.w);
  vec4 p = skinMatrix * vec4(aPosition, 1.0); vec3 n = mat3(skinMatrix) * aNormal, t = mat3(skinMatrix) * aTangent.xyz;
  vec4 worldPos = uModel * p;
  vWorld = worldPos.xyz; vUV = aTexCoord; vLP = uLightVP * worldPos; vLocal = vec4(aPosition, uSkinned > 0.5 ? clamp((1.0 - max(max(aWeights.x, aWeights.y), max(aWeights.z, aWeights.w))) * 2.0, 0.0, 1.0) : 0.0); vTint = uTinted > 0.5 ? aTint : vec4(1.0);

  // tangent, bitangent, normal: the axes of the normal map at this vertex
  vec3 N = normalize(uNormalMatrix * n);
  vec3 T = uNormalMatrix * t; T -= dot(T, N) * N; T /= max(length(T), 1e-6); // Gram-Schmidt; a model without tangents gets zeros here, never NaN
  vTBN = mat3(T, cross(N, T) * aTangent.w, N);

  gl_Position = uProjection * uView * worldPos;
}`;

/** The world shader is written in the older GLSL: these lines let the same text compile as 300 es, which the vertex shader above needs. */
const AS_300 = `#version 300 es
#define varying in
#define texture2D texture
#define textureCube texture
#define texture2DLod textureLod
#define gl_FragColor fragColor
precision highp float; precision highp int; out vec4 fragColor;
`;

/** The fragment shader: the world shader's own declarations (its lights, shadows, rain, fog) with a main of its own. fs: FS of client/gl.js, already through tn(). kind: '' | 'SKIN' | 'HAIR' | 'FABRIC' | 'LEATHER' | 'GUN': one program each, with uMaterialType a constant in it, so that the choice costs nothing per pixel. */
const TYPES = { '': 0, FABRIC: 1, LEATHER: 2, SKIN: 3, HAIR: 4, GUN: 5 };
export function pbrFS(fs, kind) {
  const i = fs.indexOf('void main(){\n  if (uOutlineOn'); if (i < 0) throw new Error('pbr.js: the world shader has moved'); if (!fs.includes('vec3 untone(')) throw new Error('pbr.js needs the HDR path');
  const head = fs.slice(0, i).replace('varying vec3 vNor; varying vec3 vCol;', 'varying mat3 vTBN; varying vec4 vTint; varying vec4 vLocal;');
  return AS_300 + `#define uMaterialType ${TYPES[kind]}\n` + (kind ? `#define IS_${kind}\n` : '') + (/FABRIC|LEATHER/.test(kind) ? '#define IS_WORN\n' : '') + (/FABRIC|LEATHER|GUN/.test(kind) ? '#define HAS_DETAIL\n' : '') + head + PBR_GLSL + `
uniform samplerCube uEnv; uniform sampler2D uMR; uniform sampler2D uAO; uniform sampler2D uEmi; uniform vec4 uBase; uniform vec3 uMat; uniform vec3 uEmi3; uniform vec4 uHas; uniform vec2 uHas2; uniform float uCutoff; uniform float uExposure; uniform float uThin; uniform float uEnvTop;
uniform sampler2D uDetailNormalMap; uniform float uDetailScale; uniform float uDetailBend; uniform vec2 uSheen; uniform vec2 uRoughIn; uniform vec2 uTexSize; uniform float uMetres; uniform vec2 uCloth; uniform vec2 uTone; uniform vec2 uWear;
void main(){
  vec4 bt = uHas.x > 0.5 ? texture2D(uTex, vUV) : vec4(1.0); vec4 b4 = bt * uBase * vTint;
#ifdef IS_HAIR
  // the smaller copies of a picture of strands average strand and gap to grey: without this, hair would thin out as you step back
  vec2 px = vUV * uTexSize, dx = dFdx(px), dy = dFdy(px); b4.a *= 1.0 + 0.28 * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
#endif
  if (b4.a < uCutoff) discard; b4.a = uCutoff > 0.0 ? 1.0 : b4.a; vec3 alb = b4.rgb;                                    // the map is stored as sRGB and arrives here in linear light
  
#ifdef IS_HAIR
  vec3 N = normalize(vTBN[2]), n = N;                                                  // strips of hair carry the normal of the head they lie on: both sides are lit alike
#else
  vec3 N = normalize(vTBN[2]) * (gl_FrontFacing ? 1.0 : -1.0), n = N;
#endif
  vec3 tn = uHas.y > 0.5 ? texture2D(uDet, vUV).xyz * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0); tn.xy *= uMat.z; float high = 0.5;
#ifdef HAS_DETAIL
  vec4 dt = texture2D(uDetailNormalMap, vUV * uDetailScale); tn.xy += (dt.xy * 2.0 - 1.0) * uDetailBend; high = dt.z;                                       // grain or weave on top of the folds
#endif
  if (uHas.y > 0.5 || uDetailScale > 0.0) { n = normalize(vTBN[0] * tn.x + vTBN[1] * tn.y + N * max(tn.z, 0.05)); }
  vec3 mr = uHas.z > 0.5 ? texture2D(uMR, vUV).rgb : vec3(1.0); float metal = clamp(mr.b * uMat.x, 0.0, 1.0), rough = clamp(mr.g * uMat.y, 0.045, 1.0), ao = uHas.w > 0.5 ? mix(1.0, texture2D(uAO, vUV).r, uHas2.y) : 1.0, dist = length(uCam - vWorld);
#ifdef IS_GUN
  // the grain lightens and darkens the wood, the steel is not equally smooth everywhere, and at the edges the blueing has gone: bare metal (the vertex colour's alpha)
  float gone = (1.0 - vTint.a) * uWear.x * mix(0.70, 1.0, dt.a); alb *= mix(uTone.x, uTone.y, dt.a); alb = mix(alb, vec3(0.44, 0.43, 0.41), gone); metal = mix(metal, 1.0, gone); rough = clamp(rough + (0.5 - dt.a) * uWear.y, 0.12, 1.0); rough = mix(rough, 0.30, gone * 0.7); b4.a = 1.0;
#endif
#if uMaterialType == 1
  metal = 0.0; rough = clamp(mix(uRoughIn.x, uRoughIn.y, rough) + (0.5 - high) * 0.04, 0.88, 0.96); n = perturbClothNormal(n, vWorld, vUV * uMetres, vLocal.xyz, uCloth.x, uCloth.y, vLocal.w);
  float cavity = clamp(dot(n, N), 0.65, 1.0); alb *= mix(0.75, 1.0, (cavity - 0.65) / 0.35) * (0.80 + 0.36 * high);                                            // folds and the gaps between threads are darker
#endif
#ifdef IS_LEATHER
  rough = mix(uRoughIn.x, uRoughIn.y, rough); rough = clamp(rough + (0.5 - high) * 0.22, 0.08, 1.0); alb *= 0.72 + 0.50 * high;                                // the bottoms of the grain are darker and duller
#endif
  float wet = uRain > 0.0 ? uRain * (1.0 - smoothstep(0.08, 0.26, roofAt(vWorld.xz + N.xz * 0.38) - vWorld.y)) : 0.0; rough = mix(rough, min(rough, 0.24), wet * 0.85); alb *= 1.0 - 0.22 * wet * (1.0 - metal);                  // out in the rain
#ifndef IS_HAIR
  { vec3 dx = dFdx(n), dy = dFdy(n); float a = rough * rough; a = sqrt(min(a * a + min(dot(dx, dx) + dot(dy, dy), 0.30), 1.0)); rough = max(rough, sqrt(a)); }                                     // relief finer than a pixel counts as roughness: no glitter (Tokuyoshi and Kaplanyan)
#endif
  vec3 V = normalize(uCam - vWorld), f0 = mix(vec3(0.04), alb, metal), Ls = normalize(uSun); float nv = max(dot(n, V), 1e-3);
#ifdef IS_GUN
  f0 = mix(f0, max(f0, vec3(0.105, 0.112, 0.125)), metal);                         // blueing is a skin of iron oxide (refractive index about 2.4): near black to look into, but it mirrors a tenth of the light and a little more
#endif
  float sh = uShadowOn > 0.5 ? shadowAt(max(dot(n, Ls), 0.0)) : 1.0, ds = uDynOn > 0.5 ? dynAt(vWorld, n) : 1.0; sh *= mix(0.25, 1.0, ds);
  // light from everywhere: the softest level of the cube map for the matt part, a level to match the roughness for the mirrored part
  vec3 R = reflect(-V, n), amb = toLinear(mix(uGnd, uSky, 0.5 + 0.5 * n.y) * 0.62 * uLight), soft = toLinear(textureCube(uEnv, n, uEnvTop).rgb) * 0.5; float seen = mix(0.45, 1.0, ds) * ao;
  vec3 col = alb * (1.0 - metal) * (amb + soft) * seen, mir = toLinear(textureCube(uEnv, R, rough * uEnvTop).rgb) + amb * 0.35; float occ = clamp(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
#ifdef IS_SKIN
  col *= vec3(1.10, 0.97, 0.92); col += mir * envSpecular(vec3(0.028), rough, nv) * occ * seen; col += skinLight(n, V, Ls, alb, rough, uThin) * toLinear(uSunCol * uLight * 1.12) * sh * mix(0.35, 1.0, ao);
#else
  #ifdef IS_HAIR
  // the strand runs along the picture's height; each one tilts a little differently
  vec3 strand = length(vTBN[1]) > 0.5 ? normalize(vTBN[1]) : normalize(cross(N, vec3(0.0, 0.0, 1.0)) + vec3(1e-4)); if (strand.y > 0.0) strand = -strand; float off = (fract(sin(floor(vUV.x * uTexSize.x / 5.0) * 12.9898) * 43758.5453) - 0.5) * 0.22;
  col *= 0.8; col += alb * mir * pow(1.0 - pow(abs(dot(strand, R)), 2.0), 4.0) * 0.55 * ao; col += hairLight(strand, N, V, Ls, alb, off) * toLinear(uSunCol * uLight * 1.12) * sh * mix(0.5, 1.0, ao);
  #else
  col += mir * envSpecular(f0, rough, nv) * occ * mix(0.45, 1.0, ds); col += cookTorrance(n, V, Ls, alb, f0, metal, rough) * toLinear(uSunCol * uLight * 1.12) * sh * contact(dot(N, Ls), ao);
  #endif
  #ifdef IS_WORN
  // at a grazing angle the fibres stand between you and the cloth: they take up the light of the surroundings, and what is under them gets less
  float graze = pow(1.0 - nv, 3.0) * uSheen.x; col *= 1.0 - 0.25 * min(graze, 1.0); col += (alb * 0.65 + 0.020) * (amb + soft * 2.0) * graze * 1.5 * seen; col += computeFabricSheen(n, V, Ls, alb, rough) * uSheen.x * toLinear(uSunCol * uLight * 1.12) * sh * ao;
  #endif
#endif
  for (int i = 0; i < NL; i++) {
    vec3 lc = uLC[i]; if (lc.x + lc.y + lc.z <= 0.0) continue; vec3 d = uLP[i].xyz - vWorld; float r = length(d), rad = uLP[i].w; if (r >= rad) continue; vec3 l = d / max(r, 0.001); float w = 1.0 - pow(r / rad, 4.0), att; w *= w;
    if (uLD[i].w > -1.0) { float a = dot(-l, uLD[i].xyz), t = clamp((a - uLD[i].w) / (1.0 - uLD[i].w), 0.0, 1.0); att = 1.18 * w / (1.0 + 0.016 * r * r) * (smoothstep(0.0, 0.22, t) * 0.26 + pow(t, 1.6)); }                   // the same lamps and torches, with the same reach, as on the walls (client/gl.js)
    else att = 1.5 * w / (1.0 + 0.13 * r * r) * (abs(float(i) - uFshL.x) < 0.5 ? mix(0.16, 1.0, fireSh(vWorld, n)) : mix(0.3, 1.0, ds));
    vec3 E = toLinear(lc * att * 1.32);
#ifdef IS_SKIN
    col += skinLight(n, V, l, alb, rough, uThin) * E * mix(0.35, 1.0, ao);
#elif defined(IS_HAIR)
    col += hairLight(strand, N, V, l, alb, off) * E * mix(0.5, 1.0, ao);
#else
    col += cookTorrance(n, V, l, alb, f0, metal, rough) * E * contact(dot(N, l), ao);
  #ifdef IS_WORN
    col += computeFabricSheen(n, V, l, alb, rough) * uSheen.x * E * ao;
  #endif
#endif
  }
  col += (uHas2.x > 0.5 ? texture2D(uEmi, vUV).rgb : vec3(1.0)) * uEmi3; col *= uExposure;
#ifdef IS_GUN
  { float l = dot(col, vec3(0.2126, 0.7152, 0.0722)), x = l - 0.28; if (x > 0.0) col *= (0.28 + x / (1.0 + x / 0.26)) / l; }                                   // half a dozen torches on polished steel add up to a glare that hides its shape: highlights bend over softly and stop short of white
#endif
  vec3 shown = toSRGB(acesFilmic(col)) * uDark * uBright; vec3 o = untone(min(shown, vec3(0.985))) + max(col - 3.0, 0.0) * 0.35;                       // what is brighter than white keeps its surplus, for the glow round it
  if (uFogOn > 0.5) { float f = clamp((dist - uFogRange.x) / (uFogRange.y - uFogRange.x), 0.0, 1.0); o = mix(o, untone(uFog), f * f * (3.0 - 2.0 * f)); }
  gl_FragColor = vec4(min(o, 60.0), b4.a * uAlpha);
}`;
}

const SIDES = [[[0, 0, -1], [0, -1, 0], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]]];      // for each side of a cube map: where its s and t run, and where it faces
/**
 * The cube map: the sky as the game draws it, and painted over it the street as it is round the camera: dark ground, the line of the roofs, and every lamp, torch and fire where it stands.
 * One side a frame, so it never costs more than a small picture; after the sixth the softer levels are made.
 */
function createEnv(r) {
  const { gl } = r, N = 64, tex = gl.createTexture(), fb = gl.createFramebuffer(); let side = 0, on = false, own = null;
  const fl = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
  for (let i = 0; i < 6; i++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, fl ? gl.RGBA16F : gl.RGBA8, N, N, 0, gl.RGBA, fl ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, a, b); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); gl.activeTexture(gl.TEXTURE0);
  const P = r.program('attribute vec2 aP; varying vec2 v; void main(){ v = aP; gl_Position = vec4(aP, 0.0, 1.0); }', `precision highp float; varying vec2 v; uniform mat3 uRot; uniform vec3 uCam; uniform vec3 uSky; uniform vec3 uGnd; uniform float uLight; uniform vec4 uLP[8]; uniform vec3 uLC[8];
    float h(float x){ return fract(sin(x * 127.1) * 43758.5453); }
    void main(){ vec3 d = normalize(uRot * vec3(v, 1.0)); float a = atan(d.x, d.z) * 3.5, roof = 0.16 + 0.22 * mix(h(floor(a)), h(floor(a) + 1.0), smoothstep(0.42, 0.58, fract(a))), wall = 1.0 - smoothstep(roof - 0.03, roof + 0.03, d.y), street = smoothstep(0.02, -0.06, d.y); vec3 c = mix(uGnd * 0.30, uGnd * 0.22 + uSky * 0.04, street) * uLight; float k = wall;
      vec3 glow = vec3(0.0); for (int i = 0; i < 8; i++) { vec3 q = uLP[i].xyz - uCam; float r = length(q); if (dot(uLC[i], vec3(1.0)) <= 0.0 || r < 0.6) continue; float s = clamp(0.35 / r, 0.02, 0.30), m = dot(d, q / r), w = (1.0 - smoothstep(0.0, 1.0, r / (uLP[i].w * 1.6))) * smoothstep(1.2, 5.0, r); glow += uLC[i] * w * (smoothstep(1.0 - s * s * 1.6, 1.0 - s * s * 0.3, m) * 3.2 + pow(max(m, 0.0), 24.0) * 0.30); glow += uLC[i] * w * street * pow(max(dot(vec3(d.x, -d.y, d.z), q / r), 0.0), 40.0) * 0.35; }
      gl_FragColor = vec4(c * k + glow, k); }`, ['aP']), tri = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tri); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  return {
    get tex() { return own || tex; }, top: Math.log2(N) - 1, get ready() { return on || !!own; },
    /** A cube map of your own instead: six pictures (+x -x +y -y +z -z), or null for the live one. */
    async use(urls) {
      if (!urls) { own = null; return; } const im = await Promise.all(urls.map(async u => createImageBitmap(await (await fetch(u)).blob()))), t = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); im.forEach((q, i) => gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, q)); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.activeTexture(gl.TEXTURE0); own = t;
    },
    /** Paint the next side (all six the first time). Called before the frame's own picture is begun. */
    tick() {
      if (own) return; const go = on ? 1 : 6; gl.viewport(0, 0, N, N); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(false);
      for (let k = 0; k < go; k++, side = (side + 1) % 6) {
        const rot = Float32Array.from(SIDES[side].flat()), sky = rot.slice(); for (let i = 6; i < 9; i++) sky[i] = -sky[i]; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + side, tex, 0);
        gl.disable(gl.BLEND); r.sky(sky); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.useProgram(P.p); const u = P.u, L = r.lights(); gl.uniformMatrix3fv(u.uRot, false, rot); gl.uniform3fv(u.uCam, r.state.cam); gl.uniform3fv(u.uSky, r.state.theme.sky); gl.uniform3fv(u.uGnd, r.state.theme.fog); gl.uniform1f(u.uLight, r.state.theme.light); gl.uniform4fv(u['uLP[0]'], L.LP); gl.uniform3fv(u['uLC[0]'], L.LC);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindBuffer(gl.ARRAY_BUFFER, tri); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.bindFramebuffer(gl.FRAMEBUFFER, null); if (side === 0) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); gl.activeTexture(gl.TEXTURE0); }
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.depthMask(true); on = true; r.dirty();
    },
  };
}

/** Draws loaded .glb models. r: { gl, program, FS, state, common(U), lights(), sky(rot), dirty() } from client/gl.js. */
export function createPBR(r) {
  const { gl } = r;
  let progs = null, tiles = {}, env = null, jt = null, used = 0; const data = new Float32Array(256 * 8 * 4);
  function ready() {
    if (progs) return; const make = (k) => r.program(PBR_VS, pbrFS(r.FS, k), []); progs = { '': make(''), skin: make('SKIN'), hair: make('HAIR') }; progs.wool = progs.weave = make('FABRIC'); progs.leather = make('LEATHER'); progs.steel = progs.wood = progs.polymer = make('GUN');
    for (const [k, c] of Object.entries({ ...CLOTH, ...GUNMAT })) { const t = tiles[k] = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, detailTile(c.of, 512, c.depth)); gl.generateMipmap(gl.TEXTURE_2D); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, a, b); const af = gl.getExtension('EXT_texture_filter_anisotropic'); if (af) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(af.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); } env = createEnv(r);
    jt = gl.createTexture(); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, jt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 8, 0, gl.RGBA, gl.FLOAT, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.activeTexture(gl.TEXTURE0);
  }
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  /**
   * g: a loaded model. o: { at: [x, y, z], yaw, size or matrix (column-major 4x4), clip (name or number), t (seconds), bones: { name: { translation, rotation, scale } }, world (node matrices already worked out), skin: true / false to overrule the material's name, thin, exposure, alpha }
   */
  /** A character holding a rifle and aiming: see poseRifleman in client/kinematics.js. Returns null for a skeleton without two arms and a spine. The result's world goes into draw, its gun (times the character's own matrix) is where to draw the rifle. */
  function rifleman(g, o = {}) { const rig = g.rig === undefined ? g.rig = findRig(g) : g.rig; if (!rig) return null; const clip = o.clip == null ? null : typeof o.clip === 'number' ? g.animations[o.clip] : g.animations.find(c => c.name === o.clip); return poseRifleman({ ...o, rig, local: localsOf(g, clip || null, o.t || 0), world: (L) => worldsOf(g, L) }); }
  function draw(g, o = {}) {
    if (!g || !g.ready) return false; ready(); used = 2; let M = o.matrix; if (!M) { const s = o.size || 1, y = (o.yaw || 0) / 2; M = mat.trs(o.at || [0, 0, 0], [0, Math.sin(y), 0, Math.cos(y)], [s, s, s]); }
    const clip = o.clip == null ? null : typeof o.clip === 'number' ? g.animations[o.clip] : g.animations.find(c => c.name === o.clip), world = o.world || (clip || o.bones ? poseGLB(g, clip || null, o.t || 0, o.bones || null) : g.rest); let now = null, done = null; const flames = [8, 9].map(k => { gl.activeTexture(gl.TEXTURE0 + k); return gl.getParameter(gl.TEXTURE_BINDING_2D); });      // these two units belong to the fire pictures (client/gl.js), which are bound once and for all: give them back at the end
    g.nodes.forEach((n, i) => {
      if (n.mesh < 0 || !world[i]) return; const S = n.skin >= 0 ? g.skins[n.skin] : null;
      if (S && done !== n.skin) { if (S.joints.length * 3 > 2048) throw new Error(S.joints.length + ' joints, 682 is the most'); jointsOf(g, S, world, data); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, jt); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, Math.ceil(S.joints.length * 3 / 256), gl.RGBA, gl.FLOAT, data); done = n.skin; }
      for (const p of g.meshes[n.mesh].prims) {
        const m = g.materials[p.mat] || PLAIN, kind = o.skin === true ? 'skin' : o.skin === false && m.kind === 'skin' ? '' : progs[m.kind] ? m.kind : '', pr = progs[kind], U = pr.u, C = CLOTH[kind], K = GUNMAT[kind];
        if (now !== pr) { gl.useProgram(pr.p); r.common(U); now = pr; gl.uniform1i(U.uDet, 2); gl.uniform1i(U.uMR, 3); gl.uniform1i(U.uEnv, 4); gl.uniform1i(U.uJoints, 5); gl.uniform1i(U.uAO, 6); gl.uniform1i(U.uEmi, 9); gl.uniform1i(U.uDetailNormalMap, 8); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_CUBE_MAP, env.tex); gl.uniform1f(U.uEnvTop, env.top); gl.uniform1f(U.uExposure, o.exposure ?? 2.7); gl.uniform1f(U.uThin, o.thin ?? 0.12); gl.uniform1f(U.uAlpha, o.alpha ?? 1); }
        const T = g.maps, h = (t) => !!(t && T[t.i]), filler = T.find(Boolean) || null, put = (u, t) => bind(u, h(t) ? T[t.i] : filler);
        put(0, m.baseTex); put(2, m.nrmTex); put(3, m.mrTex); put(6, m.aoTex); if (h(m.emitTex)) put(9, m.emitTex); gl.uniform4f(U.uHas, +h(m.baseTex), +(h(m.nrmTex) && p.tangents), +h(m.mrTex), +h(m.aoTex)); gl.uniform2f(U.uHas2, +h(m.emitTex), m.aoTex ? m.aoTex.strength ?? 1 : 1);
        if (C) { bind(8, tiles[kind]); gl.uniform1f(U.uDetailScale, o.detail ?? m.detail); gl.uniform1f(U.uDetailBend, C.bend); gl.uniform2fv(U.uSheen, C.sheen); gl.uniform2fv(U.uRoughIn, C.rough); gl.uniform1f(U.uMetres, p.metres || 1); gl.uniform2f(U.uCloth, o.weave ?? C.knit ?? 0, o.wrinkle ?? C.folds ?? 0); } if (K) { bind(8, tiles[kind]); gl.uniform1f(U.uDetailScale, K.scale * (p.metres || 1)); gl.uniform1f(U.uDetailBend, K.bend); gl.uniform2fv(U.uTone, K.tone); gl.uniform2f(U.uWear, K.wear, K.vary); } if (kind === 'hair') { const z = h(m.baseTex) && T[m.baseTex.i].size || [1, 1]; gl.uniform2f(U.uTexSize, z[0], z[1]); }
        gl.uniform4fv(U.uBase, m.base); gl.uniform3f(U.uMat, m.metal, m.rough, m.nrmTex ? m.nrmTex.scale ?? 1 : 1); gl.uniform3fv(U.uEmi3, m.emit); gl.uniform1f(U.uCutoff, m.alpha === 'MASK' ? m.cut : -1);
        gl.uniform1f(U.uSkinned, S && p.skinned ? 1 : 0); gl.uniform1f(U.uTinted, p.coloured ? 1 : 0); const W = S && p.skinned ? M : mat.mul(M, world[i]), I = mat.inv(W); gl.uniformMatrix4fv(U.uModel, false, W); gl.uniformMatrix3fv(U.uNormalMatrix, false, [I[0], I[4], I[8], I[1], I[5], I[9], I[2], I[6], I[10]]);                        // inverse transpose: right for stretched models too
        if (m.both) gl.disable(gl.CULL_FACE); const soft = m.alpha === 'BLEND' || (o.alpha ?? 1) < 1; if (soft) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
        gl.bindVertexArray(p.vao); if (p.index) gl.drawElements(gl.TRIANGLES, p.count, p.itype, 0); else gl.drawArrays(gl.TRIANGLES, 0, p.count); gl.bindVertexArray(null); r.state.tris += p.count / 3; if (m.both) gl.enable(gl.CULL_FACE); if (soft) { gl.disable(gl.BLEND); gl.depthMask(true); }
      }
    });
    flames.forEach((t, k) => bind(8 + k, t)); gl.activeTexture(gl.TEXTURE0); r.dirty(); return true;
  }
  const PLAIN = { base: [0.8, 0.8, 0.8, 1], metal: 0, rough: 0.8, emit: [0, 0, 0], alpha: 'OPAQUE', kind: '' };
  return { draw, rifleman, /** Once a frame, before it starts: keeps the reflections up to date, and costs nothing while no .glb model is on screen. */ tick() { if (env && used > 0) { used--; env.tick(); } }, environment: (urls) => { ready(); return env.use(urls); } };
}
