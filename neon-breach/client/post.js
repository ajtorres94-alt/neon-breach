// Post-processing (WebGL 2): the world is drawn into a multisampled off-screen target at the render resolution, then
//   1. ambient shadowing  - screen-space ambient occlusion from the depth buffer, multiplied in BEFORE particles, glass and
//                           the first-person gun are drawn, so none of those get dirty halos;
//   2. bloom              - lamps, fires, eyes, acid and muzzle flashes (anything brighter than lit surfaces can get) glow;
//   3. smoother edges     - 4x MSAA on geometry plus an FXAA pass that also catches texture and highlight shimmer;
//   4. upscaling          - an edge-clamped Catmull-Rom resample to the full screen resolution with contrast-adaptive
//                           sharpening, so Medium, Low and dynamic resolution stay crisp instead of being stretched.
// Everything is 10 bits per channel with a final dither, which removes the banding in dark fog. If WebGL 2 or a target is
// missing, createPost returns null and the renderer draws straight to the screen as it used to.

/** The film curve the whole picture goes through at the very end, and its inverse: shaders that think in screen colours (sky, fire, particles, fog) put them through untone() so they come out as meant, and anything brighter than the screen glows. */
export const TONE = `float tone1(float x){ x = max(x, 0.0) * 1.12; float y = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); return min(y, 1.0) * mix(0.8, 1.0, smoothstep(1.2, 7.0, x)); }
float untone1(float y){ float z = clamp(y / 0.8, 0.0, 0.93), a = 2.51 - 2.43 * z, b = 0.03 - 0.59 * z; return (-b + sqrt(max(b * b + 4.0 * a * 0.14 * z, 0.0))) / (2.0 * a) / 1.12 + max(y - 0.744, 0.0) * 4.0; }
vec3 tone(vec3 c){ return vec3(tone1(c.r), tone1(c.g), tone1(c.b)); }
vec3 untone(vec3 c){ return vec3(untone1(c.r), untone1(c.g), untone1(c.b)); }
`;

const VS = `#version 300 es
out vec2 uv; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 uv; out vec4 o;
`;
const LINZ = `uniform vec2 uNF; float linZ(float d){ return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (d * 2.0 - 1.0) * (uNF.y - uNF.x)); }
`;
// Reflections in standing water and on damp ground: from every wet pixel a ray is followed through the depth buffer until it meets something. Where the ground is only damp the image it finds is blurred.
const SSR_FS = HEAD + LINZ + `uniform sampler2D uTex; uniform sampler2D uSharpT; uniform sampler2D uDepth; uniform vec2 uTan; uniform vec3 uR, uU, uF, uCam; uniform float uAmt, uTime, uRain;
vec2 ring(vec2 p, float s, float t){ vec2 i = floor(p), f = fract(p) - 0.5; float h = fract(sin(dot(i, vec2(127.1, 311.7)) + s) * 43758.5453), k = t * (1.1 + 0.6 * h) + h * 9.0, c = floor(k), u = k - c; vec2 d = f - (vec2(fract(h * 17.0 + c * 0.37), fract(h * 31.0 + c * 0.71)) - 0.5) * 0.5; float r = length(d), w = sin((r - u * 0.42) * 62.0) * smoothstep(0.07, 0.0, abs(r - u * 0.42)) * (1.0 - u); return d / max(r, 0.01) * w; }      // the same rings as on the ground itself (client/gl.js)
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main(){
  float m = (1.0 - textureLod(uSharpT, uv, 0.0).a) / 0.75; if (m < 0.03) discard; m = min(m, 1.0);
  float z = linZ(textureLod(uDepth, uv, 0.0).r); if (z > 60.0) discard; vec3 P = vec3((uv * 2.0 - 1.0) * uTan * z, z), W = uCam + uR * P.x + uU * P.y + uF * P.z;
  float far = 1.0 / (1.0 + z * 0.12); vec2 g = vec2(n2(W.xz * 9.0 + uTime * 0.35) - n2(W.xz * 9.0 + vec2(0.7, 0.2) + uTime * 0.35), n2(W.xz * 8.0 - uTime * 0.3 + 5.0) - n2(W.xz * 8.0 + vec2(0.2, 0.7) - uTime * 0.3 + 5.0)) * (0.035 + 0.10 * (1.0 - m)) * far;      // the skin of the water is never quite still
  if (uRain > 0.0 && z < 16.0) g += (ring(W.xz * 3.4, 0.0, uTime) + ring(W.xz * 2.5 + 3.7, 5.0, uTime) + ring(W.xz * 5.1 + 1.3, 9.0, uTime) * 0.7) * smoothstep(16.0, 7.0, z) * m * uRain * 0.16;
  vec3 nw = normalize(vec3(g.x, 1.0, g.y)), N = vec3(dot(nw, uR), dot(nw, uU), dot(nw, uF)), V = normalize(P), R = reflect(V, N); float nv = max(dot(-V, N), 0.0);
  float jit = 0.7 + 0.6 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), t = 0.12 * jit, dt = 0.16 * jit, hit = 0.0; vec2 q = uv;
  for (int i = 0; i < 26; i++) {
    t += dt; vec3 S = P + R * t; if (S.z < 0.08) break; q = S.xy / (uTan * S.z) * 0.5 + 0.5; if (q.x < 0.0 || q.x > 1.0 || q.y > 1.0 || q.y < 0.0) break;
    float d = textureLod(uDepth, q, 0.0).r, e = S.z - linZ(d);
    if (e > 0.0 && e < 0.22 + dt * 1.7) { float a = t - dt, b = t; for (int k = 0; k < 5; k++) { float c = (a + b) * 0.5; vec3 M = P + R * c; vec2 w = M.xy / (uTan * M.z) * 0.5 + 0.5; if (M.z > linZ(textureLod(uDepth, w, 0.0).r)) { b = c; q = w; } else a = c; } t = b; hit = 1.0; break; }
    if (i == 25 && d > 0.99999) hit = 0.9;                                          // nothing in the way: the sky
    dt *= 1.19;
  }
  if (hit <= 0.0) discard; vec2 ed = min(q, 1.0 - q); float fade = smoothstep(0.0, 0.10, min(ed.x, ed.y * 1.4)), lod = clamp((1.0 - m) * 5.0 + log2(1.0 + t * (0.25 + 2.2 * (1.0 - m))) , 0.0, 5.5);
  vec3 c = min(textureLod(uTex, q, lod).rgb, vec3(9.0)); float F = 0.10 + 0.90 * pow(1.0 - nv, 4.0); o = vec4(c * F * mix(0.45, 1.0, m) * m * hit * fade * uAmt, 0.0);
}`;
// Light hanging in the damp air. Lamps have an exact answer for what a ray gathers from them; torches and searchlights are stepped through. Output alpha = distance, for the depth-aware blur.
const AIR_FS = HEAD + LINZ + `uniform sampler2D uDepth; uniform vec2 uTan; uniform vec3 uR, uU, uF, uCam, uFogC; uniform vec4 uLP[8]; uniform vec3 uLC[8]; uniform vec4 uLD[8]; uniform float uAmt, uTime;
float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float hg(float c, float g){ return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
void main(){
  float z = min(linZ(textureLod(uDepth, uv, 0.0).r), 60.0); vec3 p = vec3((uv * 2.0 - 1.0) * uTan, 1.0); float len = length(p), T = z * len; vec3 rd = (uR * p.x + uU * p.y + uF) / len, sum = vec3(0.0);
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < 8; i++) {
    vec3 lc = uLC[i]; if (lc.x + lc.y + lc.z <= 0.0) continue; float r = uLP[i].w; vec3 q = uCam - uLP[i].xyz; float b = dot(rd, q), h2 = dot(q, q) - b * b; if (h2 > r * r) continue;
    float half_ = sqrt(r * r - h2), t0 = max(0.0, -b - half_), t1 = min(T, -b + half_); if (t1 <= t0) continue;
    if (uLD[i].w <= -1.0) {
      float hh = sqrt(h2 + 0.06), w = 1.0 - sqrt(max(h2, 0.0)) / r, tm = clamp(-b, t0, t1); w *= w; float den = 0.55 + 0.9 * n3((uCam + rd * tm) * vec3(0.55, 0.9, 0.55) + vec3(uTime * 0.12, -uTime * 0.05, uTime * 0.07));
      sum += lc * (atan((t1 + b) / hh) - atan((t0 + b) / hh)) / hh * w * 0.020 * den;
    } else {
      float dt = (t1 - t0) / 10.0, acc = 0.0; for (int k = 0; k < 10; k++) { float t = t0 + (float(k) + jit) * dt; vec3 x = q + rd * t; float d = max(length(x), 0.35), a = dot(x / d, uLD[i].xyz), c = clamp((a - uLD[i].w) / (1.0 - uLD[i].w), 0.0, 1.0); if (c > 0.0) acc += c * c * (1.0 - d / r) / (1.0 + 0.05 * d * d) * smoothstep(0.35, 1.6, t) * (0.45 + 1.1 * n3((uCam + rd * t) * 0.8 + vec3(uTime * 0.16, -uTime * 0.06, uTime * 0.1))); }
      sum += lc * acc * dt * 0.030 * hg(dot(uLD[i].xyz, -rd), 0.45);
    }
  }
  o = vec4(min(sum * uAmt, vec3(6.0)), z);
}`;
const AIRBLUR_FS = HEAD + `uniform sampler2D uTex; uniform vec2 uDir;
void main(){ vec4 c = textureLod(uTex, uv, 0.0); vec3 s = c.rgb; float w = 1.0; for (int i = -4; i <= 4; i++) { if (i == 0) continue; vec4 t = textureLod(uTex, uv + uDir * float(i), 0.0); float k = exp(-float(i * i) * 0.12) * max(0.0, 1.0 - abs(t.a - c.a) / (0.25 + c.a * 0.10)); s += t.rgb * k; w += k; } o = vec4(s / w, c.a); }`;
const AIRUP_FS = HEAD + LINZ + `uniform sampler2D uTex; uniform sampler2D uDepth; uniform vec2 uHalf;
void main(){ float zc = min(linZ(textureLod(uDepth, uv, 0.0).r), 60.0), w = 0.0; vec3 s = vec3(0.0); vec2 g = uv / uHalf - 0.5, b = floor(g), f = g - b;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { vec2 q = vec2(float(i), float(j)); vec4 t = textureLod(uTex, (b + q + 0.5) * uHalf, 0.0); float k = mix(1.0 - f.x, f.x, q.x) * mix(1.0 - f.y, f.y, q.y) / (0.05 + abs(t.a - zc)) + 1e-4; s += t.rgb * k; w += k; }
  o = vec4(s / w, 0.0); }`;
const COPY_FS = HEAD + `uniform sampler2D uTex; void main(){ o = vec4(min(textureLod(uTex, uv, 0.0).rgb, vec3(12.0)), 1.0); }`;
// Occlusion around each pixel within RADIUS metres. Output: r = visibility, gb = distance (packed) for the depth-aware blur.
const AO_FS = HEAD + LINZ + `uniform sampler2D uDepth; uniform vec2 uTan; uniform vec2 uPx; uniform float uH;
const float RADIUS = 0.6; const int N = 14;
vec3 pos(vec2 p){ ivec2 sz = textureSize(uDepth, 0), c = clamp(ivec2(p * vec2(sz)), ivec2(0), sz - 1); p = (vec2(c) + 0.5) / vec2(sz);   // snap to the depth pixel, or slanted walls stripe
  float z = linZ(texelFetch(uDepth, c, 0).r); return vec3((p * 2.0 - 1.0) * uTan * z, z); }
void main(){
  float d = textureLod(uDepth, uv, 0.0).r; vec3 P = pos(uv);
  float pk = min(P.z / 64.0, 0.9999) * 255.0; vec2 zp = vec2(floor(pk) / 255.0, fract(pk));
  if (d >= 0.99999 || P.z > 42.0) { o = vec4(1.0, zp, 1.0); return; }
  vec3 r = pos(uv + vec2(uPx.x, 0.0)) - P, l = P - pos(uv - vec2(uPx.x, 0.0)), u = pos(uv + vec2(0.0, uPx.y)) - P, b = P - pos(uv - vec2(0.0, uPx.y));
  vec3 dx = abs(r.z) < abs(l.z) ? r : l, dy = abs(u.z) < abs(b.z) ? u : b;       // the flatter neighbour, so normals don't smear over silhouettes
  vec3 n = normalize(cross(dy, dx)); if (dot(n, P) > 0.0) n = -n;
  float rad = min(RADIUS / (P.z * uTan.y) * 0.5, 0.11);                           // radius as a fraction of the screen height
  float a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, sum = 0.0, asp = uTan.x / uTan.y;
  for (int i = 0; i < N; i++) {
    float k = (float(i) + 0.5) / float(N), a = a0 + k * 6.2831853 * 5.0;
    vec3 v = pos(uv + vec2(cos(a) / asp, sin(a)) * rad * k) - P;
    float vv = dot(v, v), vn = dot(v, n), f = max(RADIUS * RADIUS - vv, 0.0);
    sum += f * f * f * max((vn - 0.012 - 0.0025 * P.z) / (vv + 0.004), 0.0);
  }
  float vis = max(0.12, 1.0 - sum * 5.0 * 0.6 / (pow(RADIUS, 6.0) * float(N)));
  vis = mix(1.0, vis, mix(0.30, 1.0, smoothstep(0.7, 2.8, P.z)));                  // a face right in front of you: fourteen samples across half the screen draw bars on it, and its own folds are baked into the model
  o = vec4(mix(vis, 1.0, smoothstep(24.0, 42.0, P.z)), zp, 1.0);
}`;
const BLUR_FS = HEAD + `uniform sampler2D uTex; uniform vec2 uDir;
float z(vec4 c){ return (c.g + c.b / 255.0) * 64.0; }
void main(){ vec4 c = textureLod(uTex, uv, 0.0); float zc = z(c), s = c.r, w = 1.0;
  for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec4 t = textureLod(uTex, uv + uDir * float(i), 0.0);
    float k = exp(-float(i * i) * 0.16) * max(0.0, 1.0 - abs(z(t) - zc) / (0.08 + zc * 0.03)); s += t.r * k; w += k; }
  o = vec4(s / w, c.gb, 1.0); }`;
// Multiplied onto the scene: a depth-aware upsample of the half-resolution result.
const AO_APPLY_FS = HEAD + LINZ + `uniform sampler2D uTex; uniform sampler2D uDepth; uniform vec2 uHalf; uniform float uAmt;
float z(vec4 c){ return (c.g + c.b / 255.0) * 64.0; }
void main(){ float zc = linZ(textureLod(uDepth, uv, 0.0).r), s = 0.0, w = 0.0;
  vec2 g = uv / uHalf - 0.5, b = floor(g), f = g - b;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { vec2 q = vec2(float(i), float(j)); vec4 t = textureLod(uTex, (b + q + 0.5) * uHalf, 0.0);
    float k = mix(1.0 - f.x, f.x, q.x) * mix(1.0 - f.y, f.y, q.y) / (0.02 + abs(z(t) - min(zc, 63.99))) + 1e-4; s += t.r * k; w += k; }
  float v = mix(1.0, s / w, uAmt); o = vec4(mix(vec3(0.02, 0.025, 0.05), vec3(1.0), v), 1.0); }`;   // shadows lean slightly cool
const BRIGHT_FS = HEAD + `uniform sampler2D uTex; uniform vec2 uPx;
#ifdef HDR
vec3 b(vec2 p){ vec3 c = min(textureLod(uTex, p, 0.0).rgb, vec3(14.0)); float m = max(c.r, max(c.g, c.b)), k = max(m - 0.85, 0.0); return c * (k * k / (k + 0.6)) / max(m, 1e-3) / (1.0 + m * 0.09); }                      // real light units: only what is brighter than white glows, and single sparkles can't flood the picture
#else
vec3 b(vec2 p){ vec3 c = textureLod(uTex, p, 0.0).rgb; float m = max(c.r, max(c.g, c.b)); return c * smoothstep(0.78, 0.95, m) * 2.2; }   // lit surfaces top out at 0.8
#endif
void main(){ o = vec4((b(uv + uPx * vec2(-0.5, -0.5)) + b(uv + uPx * vec2(1.5, -0.5)) + b(uv + uPx * vec2(-0.5, 1.5)) + b(uv + uPx * vec2(1.5, 1.5))) * 0.25, 1.0); }`;
const DOWN_FS = HEAD + `uniform sampler2D uTex; uniform vec2 uPx;
void main(){ vec3 c = textureLod(uTex, uv, 0.0).rgb * 4.0; for (int i = 0; i < 4; i++) c += textureLod(uTex, uv + uPx * vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0), 0.0).rgb; o = vec4(c / 8.0, 1.0); }`;
const UP_FS = HEAD + `uniform sampler2D uTex; uniform vec2 uPx; uniform float uAmt;
void main(){ vec3 c = vec3(0.0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) c += textureLod(uTex, uv + uPx * vec2(float(i), float(j)), 0.0).rgb * float((2 - abs(i)) * (2 - abs(j))); o = vec4(c / 16.0 * uAmt, 1.0); }`;
// FXAA (edge direction from luma, blend along it) + bloom.
const COMP_FS = HEAD + LINZ + `uniform sampler2D uTex; uniform sampler2D uBloom; uniform vec2 uPx; uniform float uBloomAmt; uniform float uFilm; uniform vec3 uShadowC, uMidC, uHighC; uniform vec2 uSatCon; uniform sampler2D uDepth; uniform vec4 uHeat[3]; uniform float uHeatD[3]; uniform float uHeatT; uniform float uLens, uLensT; vec2 P;
float hd(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float dirt(vec2 p){ float s = 0.0; for (int k = 0; k < 2; k++) { vec2 q = p * (k == 0 ? 7.0 : 15.0), i = floor(q), f = fract(q); float r = hd(i + float(k) * 7.0); vec2 c = vec2(hd(i + 3.1), hd(i + 5.7)) * 0.5 + 0.25; s += step(0.55, r) * smoothstep(0.32 * r, 0.05, length(f - c)) * r; } return s; }   // smudges on the lens: only seen where something bright glows behind them
float L(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
#ifdef HDR
/** Film curve, then the chapter's colour grade: a tint each for shadows, middle and highlights, saturation, and contrast round a dark grey. */
vec3 S(vec2 p){ vec3 c = tone(textureLod(uTex, p, 0.0).rgb); float l = L(c), hi = smoothstep(0.18, 0.75, l), lo = 1.0 - smoothstep(0.0, 0.22, l); c = mix(vec3(l), c, uSatCon.x); c *= uShadowC * lo + uHighC * hi + uMidC * max(1.0 - lo - hi, 0.0); return clamp(mix(c, c * c * (3.0 - 2.0 * c) * 1.12, uSatCon.y * smoothstep(0.02, 0.35, l)), 0.0, 1.0); }
#else
vec3 S(vec2 p){ return textureLod(uTex, p, 0.0).rgb; }
#endif
vec3 fxaa(){
  vec3 m = S(P); float lm = L(m), a = L(S(P + vec2(-0.5, -0.5) * uPx)), b = L(S(P + vec2(0.5, -0.5) * uPx)), c = L(S(P + vec2(-0.5, 0.5) * uPx)), d = L(S(P + vec2(0.5, 0.5) * uPx));
  float lo = min(lm, min(min(a, b), min(c, d))), hi = max(lm, max(max(a, b), max(c, d)));
  if (hi - lo < max(0.03, hi * 0.125)) return m;
  vec2 dir = vec2(-((a + b) - (c + d)), (a + c) - (b + d));
  float k = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((a + b + c + d) * 0.03125, 0.0078));
  dir = clamp(dir * k, -8.0, 8.0) * uPx;
  vec3 A = 0.5 * (S(P - dir * 0.1667) + S(P + dir * 0.1667)), B = A * 0.5 + 0.25 * (S(P - dir * 0.5) + S(P + dir * 0.5)); float lb = L(B);
  return (lb < lo || lb > hi) ? A : B;
}
float hn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hd(i), hd(i + vec2(1, 0)), f.x), mix(hd(i + vec2(0, 1)), hd(i + vec2(1, 1)), f.x), f.y); }
/** Hot air over a fire bends the light: what is behind it swims, what is in front of it does not. */
vec2 swim(){ vec2 asp = vec2(uPx.x / uPx.y, 1.0), w = vec2(0.0); for (int i = 0; i < 3; i++) { if (uHeat[i].w <= 0.0) continue; vec2 d = (uv - uHeat[i].xy) / (asp * vec2(uHeat[i].z, uHeat[i].z * 1.5)); float m = smoothstep(1.0, 0.15, length(d)); if (m <= 0.0 || linZ(textureLod(uDepth, uv, 0.0).r) < uHeatD[i] * 0.8) continue;
  vec2 q = uv / asp / uHeat[i].z * 15.0 - vec2(0.0, uHeatT * 3.4); w += (vec2(hn(q), hn(q + 17.3)) + 0.5 * vec2(hn(q * 2.3 + 5.0), hn(q * 2.3 + 31.0)) - 0.75) * asp * m * uHeat[i].w * min(uHeat[i].z, 0.5) * 0.0105; } return w; }
/** Water on the lens: xy = how it bends the picture, z = how much of this pixel is under a bead. Small beads that sit and dry, and a few heavy ones that run down in jerks and leave a trail of smaller ones. */
vec3 beads(vec2 p, float t, float k){
  vec3 o = vec3(0.0); for (int j = 0; j < 2; j++) { float N = j == 0 ? 11.0 : 23.0; vec2 q = p * N + float(j) * 5.3, i = floor(q), f = fract(q) - 0.5; float h = hd(i), life = fract(t * (0.05 + 0.06 * h) + h * 7.0), r = (0.10 + 0.17 * fract(h * 41.0)) * smoothstep(1.0, 0.75, life) * smoothstep(0.0, 0.03, life) * step(h, 0.34 * k); if (r <= 0.0) continue;
    vec2 d = f - (vec2(fract(h * 13.0), fract(h * 29.0)) - 0.5) * 0.45; d.y *= 0.88; float l = length(d); if (l < r) { float m = smoothstep(r, r * 0.55, l); o = vec3(d / r * (0.35 + 0.65 * l / r), m); } }
  for (int j = 0; j < 2; j++) { float N = j == 0 ? 5.0 : 8.0, cx = floor(p.x * N + float(j) * 2.7), h = hd(vec2(cx, 7.0 + float(j))); if (h > 0.45 * k + 0.05) continue; float s = t * (0.10 + 0.10 * h) + h * 11.0, n = floor(s), u = s - n, y = 1.15 - 1.4 * (u + 0.035 * sin(u * 43.0) + 0.02 * sin(u * 97.0)); float fx = fract(p.x * N + float(j) * 2.7) - 0.5 - 0.16 * sin(p.y * 9.0 + h * 20.0 + n) * 0.6 - (h - 0.25) * 0.5; vec2 d = vec2(fx / N, (p.y - y) * 0.62); float r = 0.017 + 0.011 * fract(h * 19.0), l = length(d); if (l < r) { o = vec3(d / r, smoothstep(r, r * 0.5, l)); continue; }
    if (p.y > y && p.y < y + 0.35 * k) { float w = r * 0.42 * (1.0 - (p.y - y) / (0.35 * k)), a = abs(d.x); if (a < w && o.z < 0.1) o = vec3(d.x / w * 0.5, 0.0, 0.35 * smoothstep(w, w * 0.4, a)); } }
  return o; }
void main(){ P = uv; if (uHeat[0].w > 0.0) P += swim(); vec3 dw = vec3(0.0); if (uLens > 0.01) { dw = beads(vec2(uv.x * uPx.y / uPx.x, uv.y), uLensT, uLens); P = clamp(P - dw.xy * dw.z * vec2(uPx.x / uPx.y, 1.0) * 0.060, 0.002, 0.998); } vec3 c = fxaa(), g = textureLod(uBloom, uv, 0.0).rgb * uBloomAmt;
#ifdef HDR
  g = 1.0 - exp(-g * 0.42); if (dw.z > 0.0) { c = mix(c, c * (1.0 + 0.55 * smoothstep(0.0, 0.9, -dw.y)) + 0.006 + textureLod(uBloom, P, 1.0).rgb * 0.10, dw.z); }      // a bead gathers the light round it and is brightest at its lower edge
#endif
  if (uFilm > 0.0) g *= 1.0 + uFilm * 1.1 * dirt(uv * vec2(uPx.y / uPx.x, 1.0)); o = vec4(1.0 - (1.0 - clamp(c, 0.0, 1.0)) * (1.0 - clamp(g, 0.0, 1.0)), 1.0); }`;   // screen blend: never clips
const FINAL_FS = HEAD + `uniform sampler2D uTex; uniform vec2 uSize; uniform float uSharp; uniform float uScaled; uniform float uFilm; uniform float uSeed;
vec3 S(vec2 p){ return textureLod(uTex, p, 0.0).rgb; }
void main(){
  vec2 px = 1.0 / uSize; vec3 c;
  vec3 n = S(uv - vec2(0.0, px.y)), s = S(uv + vec2(0.0, px.y)), w = S(uv - vec2(px.x, 0.0)), e = S(uv + vec2(px.x, 0.0)), m = S(uv);
  vec3 lo = min(m, min(min(n, s), min(w, e))), hi = max(m, max(max(n, s), max(w, e)));
  if (uScaled > 0.5) {                                                            // Catmull-Rom in five bilinear taps, clamped so edges don't ring
    vec2 p = uv * uSize, t1 = floor(p - 0.5) + 0.5, f = p - t1;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
    vec2 q0 = (t1 - 1.0) * px, q3 = (t1 + 2.0) * px, q12 = (t1 + w2 / w12) * px;
    vec4 a = vec4(S(vec2(q12.x, q0.y)), 1.0) * w12.x * w0.y + vec4(S(vec2(q0.x, q12.y)), 1.0) * w0.x * w12.y + vec4(S(q12), 1.0) * w12.x * w12.y + vec4(S(vec2(q3.x, q12.y)), 1.0) * w3.x * w12.y + vec4(S(vec2(q12.x, q3.y)), 1.0) * w12.x * w3.y;
    c = clamp(a.rgb / a.a, lo, hi);
  } else c = m;
  // contrast-adaptive sharpening: strong in soft areas, backs off where contrast is already high
  vec3 amp = sqrt(clamp(min(lo, 1.0 - hi) / max(hi, 1e-3), 0.0, 1.0)); vec3 k = -amp * mix(0.0, 0.19, uSharp);
  c = clamp((c + (n + s + w + e) * k) / (1.0 + 4.0 * k), 0.0, 1.0);
  if (uFilm > 0.0) {
    vec2 q = uv - 0.5; float e = dot(q, q); vec2 off = q * e * 0.0042 * uFilm;                                    // the lens splits colours slightly towards the corners, never at the crosshair
    if (e > 0.06) { c.r += S(uv + off).r - m.r; c.b += S(uv - off).b - m.b; }
    c = mix(c, c * 0.955 + vec3(0.019, 0.022, 0.026), uFilm);                                                    // blacks stop short of zero, so dark corners stay readable
    float l = dot(c, vec3(0.299, 0.587, 0.114)), gr = fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) + fract(sin(dot(gl_FragCoord.xy - uSeed, vec2(39.3461, 11.135))) * 24634.6345) - 1.0;
    c = clamp(c + gr * uFilm * 0.030 * (1.0 - 0.75 * smoothstep(0.0, 0.8, l)) * (0.35 + smoothstep(0.0, 0.12, l)), 0.0, 1.0);
  }
  float d = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(c + d / 255.0, 1.0);
}`;

/** Colour grade when a chapter has none of its own. */
const GRADE = { shadow: [0.96, 1.0, 1.06], mid: [1, 1, 1], high: [1.03, 1.0, 0.96], sat: 1, contrast: 0.12 };
export function createPost(gl) {
  if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return null;
  // true HDR needs half-float targets that can be multisampled: try one before anything is compiled for it
  let off = false; try { off = !!sessionStorage.getItem('nb.nohdr'); } catch { /* private window */ }
  const hdr = !off && !window.__noHDR && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')) && (() => {
    const fb = gl.createFramebuffer(), rb = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), gl.RGBA16F, 64, 64); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && !gl.getError(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb); return ok;
  })();
  const prog = (fs) => {
    if (hdr) fs = fs.replace(HEAD, HEAD + '#define HDR\n' + TONE);
    const p = gl.createProgram();
    for (const [ty, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('post shader: ' + gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('post link: ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  let P;
  try { P = { ao: prog(AO_FS), blur: prog(BLUR_FS), aoApply: prog(AO_APPLY_FS), bright: prog(BRIGHT_FS), down: prog(DOWN_FS), up: prog(UP_FS), comp: prog(COMP_FS), final: prog(FINAL_FS), ...(hdr ? { ssr: prog(SSR_FS), air: prog(AIR_FS), airBlur: prog(AIRBLUR_FS), airUp: prog(AIRUP_FS), copy: prog(COPY_FS) } : null) }; } catch (e) { console.warn(e.message); return null; }

  const UNIT = 4;                                        // post textures live on units 4+, so the world renderer's bindings survive
  let T = null, W = 0, H = 0, SMP = -1, deep = false;
  const maxS = gl.getParameter(gl.MAX_SAMPLES);
  function mkTex(w, h, ifmt, fmt, type, filter) {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, null);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  }
  const lightTex = (w, h, f = gl.LINEAR) => mkTex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, f);
  const colTex = (w, h) => mkTex(w, h, gl.RGB10_A2, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, gl.LINEAR);
  function target(w, h, tex, depth) {
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('post target incomplete');
    return { fb, tex, depth, w, h };
  }
  function free() {
    if (!T) return;
    for (const t of T.all) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); if (t.depth) gl.deleteTexture(t.depth); }
    if (T.ms) { gl.deleteFramebuffer(T.ms.fb); gl.deleteRenderbuffer(T.ms.c); gl.deleteRenderbuffer(T.ms.d); }
    T = null;
  }
  function alloc(w, h, samples) {
    free(); W = w; H = h; SMP = samples; const all = [], add = (t) => (all.push(t), t), half = (v, k) => Math.max(1, v >> k);
    T = { all };
    T.scene = add(target(w, h, hdr ? lightTex(w, h) : colTex(w, h), mkTex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST)));
    const ao = () => add(target(half(w, 1), half(h, 1), mkTex(half(w, 1), half(h, 1), gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST)));
    T.ao = ao(); T.ao2 = ao(); T.comp = add(target(w, h, colTex(w, h)));
    T.bloom = [1, 2, 3, 4, 5].map(k => add(target(half(w, k), half(h, k), (hdr ? lightTex : colTex)(half(w, k), half(h, k)))));
    if (hdr) { const l = (f) => add(target(half(w, 1), half(h, 1), lightTex(half(w, 1), half(h, 1), f))); T.air = l(gl.NEAREST); T.air2 = l(gl.NEAREST); T.mir = l(gl.LINEAR); gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, T.mir.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
    if (samples > 1) {
      const fb = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, hdr ? gl.RGBA16F : gl.RGB10_A2, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
      gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      T.ms = { fb, c, d }; if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('multisampled target incomplete');
    }
  }
  const drawFb = () => (T.ms || T.scene).fb;
  const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + UNIT + unit); gl.bindTexture(gl.TEXTURE_2D, tex); return UNIT + unit; };
  function pass(pr, to, w, h, set) { gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h); gl.useProgram(pr.p); set(pr.u); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  function resolve(mask) { if (!T.ms) return; if (mask & gl.DEPTH_BUFFER_BIT) deep = true; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.fb); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, mask, gl.NEAREST); }
  function flat() { gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(false); }

  return {
    /** Bind the off-screen target for a new frame. */
    begin(w, h, samples) {
      const s = Math.min(samples, maxS); if (!T || w !== W || h !== H || s !== SMP) alloc(w, h, s);
      deep = false; gl.activeTexture(gl.TEXTURE0); gl.bindFramebuffer(gl.FRAMEBUFFER, drawFb()); gl.viewport(0, 0, w, h);
    },
    /** The depth of everything solid in this frame, to read while drawing on it (only the multisampled target allows that). */
    depth() { if (!T || !T.ms) return null; if (!deep) { resolve(gl.DEPTH_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, drawFb()); } return { tex: T.scene.depth, w: W, h: H }; },
    rebind() { gl.bindFramebuffer(gl.FRAMEBUFFER, drawFb()); gl.viewport(0, 0, W, H); },
    /** Darken creases and contact points of everything opaque drawn so far. view: { near, far, tan, aspect }. */
    occlude(view, amount) {
      if (!T || amount <= 0) return;
      resolve(gl.DEPTH_BUFFER_BIT); flat(); const a = T.ao, nf = (u) => gl.uniform2f(u.uNF, view.near, view.far);
      pass(P.ao, a.fb, a.w, a.h, (u) => { gl.uniform1i(u.uDepth, bind(0, T.scene.depth)); nf(u); gl.uniform2f(u.uTan, view.tan * view.aspect, view.tan); gl.uniform2f(u.uPx, 1 / W, 1 / H); });
      pass(P.blur, T.ao2.fb, a.w, a.h, (u) => { gl.uniform1i(u.uTex, bind(0, a.tex)); gl.uniform2f(u.uDir, 1 / a.w, 0); });
      pass(P.blur, a.fb, a.w, a.h, (u) => { gl.uniform1i(u.uTex, bind(0, T.ao2.tex)); gl.uniform2f(u.uDir, 0, 1 / a.h); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
      // without multisampling the scene's own depth texture is attached to the target being drawn: detach it for this pass (sampling an attached texture is undefined)
      if (!T.ms) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.scene.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, null, 0); }
      pass(P.aoApply, drawFb(), W, H, (u) => { gl.uniform1i(u.uTex, bind(0, a.tex)); gl.uniform1i(u.uDepth, bind(1, T.scene.depth)); nf(u); gl.uniform2f(u.uHalf, 1 / a.w, 1 / a.h); gl.uniform1f(u.uAmt, amount); });
      if (!T.ms) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, T.scene.depth, 0);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.activeTexture(gl.TEXTURE0);
    },
    hdr,
    /** Add what the wet ground mirrors. Needs the multisampled target, so the scene can be read while it is drawn on. */
    reflect(v, amt) {
      if (!T || !T.ms || !hdr) return; resolve(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); flat();
      pass(P.copy, T.mir.fb, T.mir.w, T.mir.h, (u) => gl.uniform1i(u.uTex, bind(0, T.scene.tex))); bind(0, T.mir.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      pass(P.ssr, drawFb(), W, H, (u) => { gl.uniform1i(u.uTex, bind(0, T.mir.tex)); gl.uniform1i(u.uSharpT, bind(1, T.scene.tex)); gl.uniform1i(u.uDepth, bind(2, T.scene.depth)); gl.uniform2f(u.uNF, v.near, v.far); gl.uniform2f(u.uTan, v.tan * v.aspect, v.tan); gl.uniform3fv(u.uR, v.r); gl.uniform3fv(u.uU, v.u); gl.uniform3fv(u.uF, v.f); gl.uniform3fv(u.uCam, v.cam); gl.uniform1f(u.uRain, v.rain || 0); gl.uniform1f(u.uAmt, amt); gl.uniform1f(u.uTime, v.time); });
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.activeTexture(gl.TEXTURE0);
    },
    /** Add the light that lamps, torches and searchlights leave in the air. */
    air(v, amt, fog) {
      if (!T || !T.ms || !hdr) return; resolve(gl.DEPTH_BUFFER_BIT); flat(); const a = T.air, b = T.air2, nf = (u) => gl.uniform2f(u.uNF, v.near, v.far);
      pass(P.air, a.fb, a.w, a.h, (u) => { gl.uniform1i(u.uDepth, bind(0, T.scene.depth)); nf(u); gl.uniform2f(u.uTan, v.tan * v.aspect, v.tan); gl.uniform3fv(u.uR, v.r); gl.uniform3fv(u.uU, v.u); gl.uniform3fv(u.uF, v.f); gl.uniform3fv(u.uCam, v.cam); gl.uniform4fv(u['uLP[0]'], v.LP); gl.uniform3fv(u['uLC[0]'], v.LC); gl.uniform4fv(u['uLD[0]'], v.LD); gl.uniform1f(u.uAmt, amt); gl.uniform1f(u.uTime, v.time); });
      pass(P.airBlur, b.fb, a.w, a.h, (u) => { gl.uniform1i(u.uTex, bind(0, a.tex)); gl.uniform2f(u.uDir, 1 / a.w, 0); }); pass(P.airBlur, a.fb, a.w, a.h, (u) => { gl.uniform1i(u.uTex, bind(0, b.tex)); gl.uniform2f(u.uDir, 0, 1 / a.h); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); pass(P.airUp, drawFb(), W, H, (u) => { gl.uniform1i(u.uTex, bind(0, a.tex)); gl.uniform1i(u.uDepth, bind(1, T.scene.depth)); nf(u); gl.uniform2f(u.uHalf, 1 / a.w, 1 / a.h); });
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.activeTexture(gl.TEXTURE0);
    },
    /** Finish the frame on the canvas (outW x outH). grade: the chapter's colours (theme.grade). */
    end(outW, outH, o, grade, heat) {
      if (!T) return;
      resolve(gl.COLOR_BUFFER_BIT); flat(); const B = T.bloom;
      if (o.bloom > 0) {
        pass(P.bright, B[0].fb, B[0].w, B[0].h, (u) => { gl.uniform1i(u.uTex, bind(0, T.scene.tex)); gl.uniform2f(u.uPx, 1 / W, 1 / H); });
        for (let i = 1; i < B.length; i++) pass(P.down, B[i].fb, B[i].w, B[i].h, (u) => { gl.uniform1i(u.uTex, bind(0, B[i - 1].tex)); gl.uniform2f(u.uPx, 1 / B[i - 1].w, 1 / B[i - 1].h); });
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = B.length - 1; i > 0; i--) pass(P.up, B[i - 1].fb, B[i - 1].w, B[i - 1].h, (u) => { gl.uniform1i(u.uTex, bind(0, B[i].tex)); gl.uniform2f(u.uPx, 1 / B[i].w, 1 / B[i].h); gl.uniform1f(u.uAmt, 1.0); });
        gl.disable(gl.BLEND);
      }
      pass(P.comp, T.comp.fb, W, H, (u) => { gl.uniform1i(u.uTex, bind(0, T.scene.tex)); gl.uniform1i(u.uBloom, bind(1, B[0].tex)); { const on = deep && heat ? heat.list : [], v = new Float32Array(12), d = new Float32Array(3); on.slice(0, 3).forEach((h, i) => { v.set(h.slice(0, 4), i * 4); d[i] = h[4]; }); gl.uniform1i(u.uDepth, bind(2, T.scene.depth)); gl.uniform4fv(u['uHeat[0]'], v); gl.uniform1fv(u['uHeatD[0]'], d); if (heat) { gl.uniform2f(u.uNF, heat.near, heat.far); gl.uniform1f(u.uHeatT, heat.t); } gl.uniform1f(u.uLens, heat && heat.lens || 0); gl.uniform1f(u.uLensT, heat ? heat.t : 0); } gl.uniform2f(u.uPx, 1 / W, 1 / H); gl.uniform1f(u.uBloomAmt, o.bloom || 0); if (hdr) { const g = { ...GRADE, ...grade }; gl.uniform3fv(u.uShadowC, g.shadow); gl.uniform3fv(u.uMidC, g.mid); gl.uniform3fv(u.uHighC, g.high); gl.uniform2f(u.uSatCon, g.sat, g.contrast); } gl.uniform1f(u.uFilm, o.film || 0); });
      pass(P.final, null, outW, outH, (u) => { gl.uniform1i(u.uTex, bind(0, T.comp.tex)); gl.uniform2f(u.uSize, W, H); gl.uniform1f(u.uSharp, o.sharp); gl.uniform1f(u.uFilm, o.film || 0); gl.uniform1f(u.uSeed, Math.random() * 91); gl.uniform1f(u.uScaled, W === outW && H === outH ? 0 : 1); });
      if (window.__showAO) pass(P.down, null, outW, outH, (u) => { gl.uniform1i(u.uTex, bind(0, T.ao.tex)); gl.uniform2f(u.uPx, 0, 0); });   // test hook: the occlusion buffer (red = visible)
      gl.activeTexture(gl.TEXTURE0); gl.depthMask(true);
    },
    get info() { return { w: W, h: H, samples: SMP }; },
  };
}
