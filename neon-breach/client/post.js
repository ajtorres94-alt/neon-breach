// Post-processing (WebGL 2): the world is drawn into a multisampled off-screen target at the render resolution, then
//   1. ambient shadowing  - screen-space ambient occlusion from the depth buffer, multiplied in BEFORE particles, glass and
//                           the first-person gun are drawn, so none of those get dirty halos;
//   2. bloom              - lamps, fires, eyes, acid and muzzle flashes (anything brighter than lit surfaces can get) glow;
//   3. smoother edges     - 4x MSAA on geometry plus an FXAA pass that also catches texture and highlight shimmer;
//   4. upscaling          - an edge-clamped Catmull-Rom resample to the full screen resolution with contrast-adaptive
//                           sharpening, so Medium, Low and dynamic resolution stay crisp instead of being stretched.
// Everything is 10 bits per channel with a final dither, which removes the banding in dark fog. If WebGL 2 or a target is
// missing, createPost returns null and the renderer draws straight to the screen as it used to.

const VS = `#version 300 es
out vec2 uv; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 uv; out vec4 o;
`;
const LINZ = `uniform vec2 uNF; float linZ(float d){ return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (d * 2.0 - 1.0) * (uNF.y - uNF.x)); }
`;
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
  float rad = min(RADIUS / (P.z * uTan.y) * 0.5, 0.16);                           // radius as a fraction of the screen height
  float a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, sum = 0.0, asp = uTan.x / uTan.y;
  for (int i = 0; i < N; i++) {
    float k = (float(i) + 0.5) / float(N), a = a0 + k * 6.2831853 * 5.0;
    vec3 v = pos(uv + vec2(cos(a) / asp, sin(a)) * rad * k) - P;
    float vv = dot(v, v), vn = dot(v, n), f = max(RADIUS * RADIUS - vv, 0.0);
    sum += f * f * f * max((vn - 0.012 - 0.0025 * P.z) / (vv + 0.004), 0.0);
  }
  float vis = max(0.12, 1.0 - sum * 5.0 * 0.6 / (pow(RADIUS, 6.0) * float(N)));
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
vec3 b(vec2 p){ vec3 c = textureLod(uTex, p, 0.0).rgb; float m = max(c.r, max(c.g, c.b)); return c * smoothstep(0.78, 0.95, m) * 2.2; }   // lit surfaces top out at 0.8
void main(){ o = vec4((b(uv + uPx * vec2(-0.5, -0.5)) + b(uv + uPx * vec2(1.5, -0.5)) + b(uv + uPx * vec2(-0.5, 1.5)) + b(uv + uPx * vec2(1.5, 1.5))) * 0.25, 1.0); }`;
const DOWN_FS = HEAD + `uniform sampler2D uTex; uniform vec2 uPx;
void main(){ vec3 c = textureLod(uTex, uv, 0.0).rgb * 4.0; for (int i = 0; i < 4; i++) c += textureLod(uTex, uv + uPx * vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0), 0.0).rgb; o = vec4(c / 8.0, 1.0); }`;
const UP_FS = HEAD + `uniform sampler2D uTex; uniform vec2 uPx; uniform float uAmt;
void main(){ vec3 c = vec3(0.0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) c += textureLod(uTex, uv + uPx * vec2(float(i), float(j)), 0.0).rgb * float((2 - abs(i)) * (2 - abs(j))); o = vec4(c / 16.0 * uAmt, 1.0); }`;
// FXAA (edge direction from luma, blend along it) + bloom.
const COMP_FS = HEAD + `uniform sampler2D uTex; uniform sampler2D uBloom; uniform vec2 uPx; uniform float uBloomAmt; uniform float uFilm;
float hd(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float dirt(vec2 p){ float s = 0.0; for (int k = 0; k < 2; k++) { vec2 q = p * (k == 0 ? 7.0 : 15.0), i = floor(q), f = fract(q); float r = hd(i + float(k) * 7.0); vec2 c = vec2(hd(i + 3.1), hd(i + 5.7)) * 0.5 + 0.25; s += step(0.55, r) * smoothstep(0.32 * r, 0.05, length(f - c)) * r; } return s; }   // smudges on the lens: only seen where something bright glows behind them
float L(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 S(vec2 p){ return textureLod(uTex, p, 0.0).rgb; }
vec3 fxaa(){
  vec3 m = S(uv); float lm = L(m), a = L(S(uv + vec2(-0.5, -0.5) * uPx)), b = L(S(uv + vec2(0.5, -0.5) * uPx)), c = L(S(uv + vec2(-0.5, 0.5) * uPx)), d = L(S(uv + vec2(0.5, 0.5) * uPx));
  float lo = min(lm, min(min(a, b), min(c, d))), hi = max(lm, max(max(a, b), max(c, d)));
  if (hi - lo < max(0.03, hi * 0.125)) return m;
  vec2 dir = vec2(-((a + b) - (c + d)), (a + c) - (b + d));
  float k = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((a + b + c + d) * 0.03125, 0.0078));
  dir = clamp(dir * k, -8.0, 8.0) * uPx;
  vec3 A = 0.5 * (S(uv - dir * 0.1667) + S(uv + dir * 0.1667)), B = A * 0.5 + 0.25 * (S(uv - dir * 0.5) + S(uv + dir * 0.5)); float lb = L(B);
  return (lb < lo || lb > hi) ? A : B;
}
void main(){ vec3 c = fxaa(), g = textureLod(uBloom, uv, 0.0).rgb * uBloomAmt; if (uFilm > 0.0) g *= 1.0 + uFilm * 1.1 * dirt(uv * vec2(uPx.y / uPx.x, 1.0)); o = vec4(1.0 - (1.0 - clamp(c, 0.0, 1.0)) * (1.0 - clamp(g, 0.0, 1.0)), 1.0); }`;   // screen blend: never clips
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

export function createPost(gl) {
  if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return null;
  const prog = (fs) => {
    const p = gl.createProgram();
    for (const [ty, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('post shader: ' + gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('post link: ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  let P;
  try { P = { ao: prog(AO_FS), blur: prog(BLUR_FS), aoApply: prog(AO_APPLY_FS), bright: prog(BRIGHT_FS), down: prog(DOWN_FS), up: prog(UP_FS), comp: prog(COMP_FS), final: prog(FINAL_FS) }; } catch (e) { console.warn(e.message); return null; }

  const UNIT = 4;                                        // post textures live on units 4+, so the world renderer's bindings survive
  let T = null, W = 0, H = 0, SMP = -1;
  const maxS = gl.getParameter(gl.MAX_SAMPLES);
  function mkTex(w, h, ifmt, fmt, type, filter) {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, null);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  }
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
    T.scene = add(target(w, h, colTex(w, h), mkTex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST)));
    const ao = () => add(target(half(w, 1), half(h, 1), mkTex(half(w, 1), half(h, 1), gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST)));
    T.ao = ao(); T.ao2 = ao(); T.comp = add(target(w, h, colTex(w, h)));
    T.bloom = [1, 2, 3, 4, 5].map(k => add(target(half(w, k), half(h, k), colTex(half(w, k), half(h, k)))));
    if (samples > 1) {
      const fb = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGB10_A2, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
      gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      T.ms = { fb, c, d }; if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('multisampled target incomplete');
    }
  }
  const drawFb = () => (T.ms || T.scene).fb;
  const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + UNIT + unit); gl.bindTexture(gl.TEXTURE_2D, tex); return UNIT + unit; };
  function pass(pr, to, w, h, set) { gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h); gl.useProgram(pr.p); set(pr.u); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  function resolve(mask) { if (!T.ms) return; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.fb); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, mask, gl.NEAREST); }
  function flat() { gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(false); }

  return {
    /** Bind the off-screen target for a new frame. */
    begin(w, h, samples) {
      const s = Math.min(samples, maxS); if (!T || w !== W || h !== H || s !== SMP) alloc(w, h, s);
      gl.activeTexture(gl.TEXTURE0); gl.bindFramebuffer(gl.FRAMEBUFFER, drawFb()); gl.viewport(0, 0, w, h);
    },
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
    /** Finish the frame on the canvas (outW x outH). */
    end(outW, outH, o) {
      if (!T) return;
      resolve(gl.COLOR_BUFFER_BIT); flat(); const B = T.bloom;
      if (o.bloom > 0) {
        pass(P.bright, B[0].fb, B[0].w, B[0].h, (u) => { gl.uniform1i(u.uTex, bind(0, T.scene.tex)); gl.uniform2f(u.uPx, 1 / W, 1 / H); });
        for (let i = 1; i < B.length; i++) pass(P.down, B[i].fb, B[i].w, B[i].h, (u) => { gl.uniform1i(u.uTex, bind(0, B[i - 1].tex)); gl.uniform2f(u.uPx, 1 / B[i - 1].w, 1 / B[i - 1].h); });
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = B.length - 1; i > 0; i--) pass(P.up, B[i - 1].fb, B[i - 1].w, B[i - 1].h, (u) => { gl.uniform1i(u.uTex, bind(0, B[i].tex)); gl.uniform2f(u.uPx, 1 / B[i].w, 1 / B[i].h); gl.uniform1f(u.uAmt, 1.0); });
        gl.disable(gl.BLEND);
      }
      pass(P.comp, T.comp.fb, W, H, (u) => { gl.uniform1i(u.uTex, bind(0, T.scene.tex)); gl.uniform1i(u.uBloom, bind(1, B[0].tex)); gl.uniform2f(u.uPx, 1 / W, 1 / H); gl.uniform1f(u.uBloomAmt, o.bloom || 0); gl.uniform1f(u.uFilm, o.film || 0); });
      pass(P.final, null, outW, outH, (u) => { gl.uniform1i(u.uTex, bind(0, T.comp.tex)); gl.uniform2f(u.uSize, W, H); gl.uniform1f(u.uSharp, o.sharp); gl.uniform1f(u.uFilm, o.film || 0); gl.uniform1f(u.uSeed, Math.random() * 91); gl.uniform1f(u.uScaled, W === outW && H === outH ? 0 : 1); });
      if (window.__showAO) pass(P.down, null, outW, outH, (u) => { gl.uniform1i(u.uTex, bind(0, T.ao.tex)); gl.uniform2f(u.uPx, 0, 0); });   // test hook: the occlusion buffer (red = visible)
      gl.activeTexture(gl.TEXTURE0); gl.depthMask(true);
    },
    get info() { return { w: W, h: H, samples: SMP }; },
  };
}
