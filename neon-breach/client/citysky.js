// The sky over Blackout: a city on fire, all round the horizon and drawn entirely in a shader. From back to front: low cloud lit from
// below, a far skyline in the haze, leaning columns of smoke, nearer towers with floors and rooftops burning, the strobing of police
// lights thrown up the walls, a police helicopter working its searchlight, and embers on the wind. It is drawn after the map, only
// where nothing covers it. `uDetail` 0 leaves out the finest noise (Low quality).
export const CITY_FS = `
precision highp float;
//TONE
varying vec2 vP;
uniform mat3 uCamRot; uniform float uTan; uniform float uAspect; uniform float uTime; uniform float uBright; uniform float uDetail; uniform vec4 uMark;
const float TAU = 6.2831853;
float h1(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
float fb(vec2 p){ float a = vn(p) * 0.54 + vn(p * 2.07 + 5.3) * 0.28; return uDetail > 0.5 ? a + vn(p * 4.3 + 1.7) * 0.18 : a * 1.22; }
float turn(float a, float b){ float d = a - b; return (d - floor(d + 0.5)) * TAU; }                    // signed angle between two bearings (in turns)
/** One ring of n buildings. x: which one, y: height of its roof here, z: position across it (0..1), w: how deep below its roof this point is. */
vec4 block(float az, float el, float n, float seed, float lo, float hi){
  float x = az * n, id = floor(x), f = x - id, k = h1(id + seed);
  if (h1(id * 1.7 + seed + 4.0) > 0.62) { float w = 0.30 + 0.4 * h1(id + seed + 9.0); if (f > w) { id += 0.5; f = (f - w) / (1.0 - w); k = h1(id + seed); } else f /= w; }           // some plots hold two narrow ones
  float top = lo + (hi - lo) * k * k * (0.55 + 0.45 * h1(id + seed + 2.0)), s = h1(id * 3.1 + seed), q = abs(f - 0.5);
  if (s > 0.55) top += (hi - lo) * 0.10 * step(q, 0.30) + (hi - lo) * 0.07 * step(q, 0.16);                                  // set-backs
  if (s > 0.80) top += (hi - lo) * 0.22 * step(q, 0.012);                                                                   // a mast
  if (s < 0.24) top -= (hi - lo) * 0.20 * vn(vec2(f * 5.0, id)) + 0.012 * floor(vn(vec2(f * 17.0, id + 3.0)) * 4.0);          // torn open by something
  top *= 1.0 - 0.5 * smoothstep(0.485, 0.5, q);
  return vec4(id, top, f, top - el);
}
/** Five columns of smoke, leaning with the wind; the fire at the foot lights the first stretch, the burning city the rest. */
vec3 smoke(vec3 col, float set, float az, float el, float e, float t, float heat, float flick, vec3 pol){
  for (int i = 0; i < 5; i++) {
    float fi = float(i) + set * 5.0, a0 = (float(i) + 0.8 * h1(fi + 21.0)) / 5.0 + set * 0.11, foot = 0.04 + 0.13 * h1(fi + 31.0) + 0.10 * set, y = el - foot; if (y < -0.03) continue;
    float big = 0.75 + 0.7 * h1(fi + 41.0), bend = y * (0.30 + 0.55 * y) * (0.8 + 0.5 * h1(fi + 51.0)), dx = turn(az, a0) * cos(el) - bend - 0.030 * sin(y * 7.0 - t * 0.25 + fi) * y * 4.0, wd = (0.030 + 0.30 * y) * big; if (abs(dx) > wd * 2.2 + 0.03) continue;
    vec2 sp = vec2(dx / (0.060 + 0.24 * y), y / (0.080 + 0.17 * y) - t * (0.17 + 0.07 * h1(fi + 61.0))) + fi * 7.3; float w = fb(sp * 0.7 + 9.0), n1 = fb(sp * 1.1 + vec2(w * 1.5, -w * 0.8)), n2 = uDetail > 0.5 ? vn(sp * 4.7 + n1 * 3.0) : 0.5, bil = 1.0 - abs(2.0 * n1 - 1.0);
    float den = smoothstep(1.30, 0.55, abs(dx) / wd + (0.60 - n1) * 1.5 + (0.5 - n2) * 0.28) * smoothstep(-0.03, 0.02, y) * smoothstep(1.35, 0.45, y);
    float side = clamp(0.5 - dx / wd * 0.45 + (n1 - n2) * 1.1, 0.0, 1.0), fire = exp(-y * 9.0) * flick * (0.85 + 0.25 * sin(t * 3.1 + fi * 2.0));
    vec3 c = mix(vec3(0.016, 0.013, 0.014), vec3(0.150, 0.088, 0.062), side * (0.35 + 0.65 * bil)) * (0.45 + 0.75 * heat) * mix(1.0, 0.45, smoothstep(0.2, 1.0, y)) + vec3(0.80, 0.235, 0.040) * fire * (0.20 + 0.90 * n1) + pol * 0.22 * exp(-e * 1.9) * (0.3 + n1);
    col = mix(col, c, den * 0.94);
  }
  return col;
}
void main(){
  vec3 d = normalize(uCamRot * vec3(vP.x * uAspect * uTan, vP.y * uTan, -1.0));
  float el = asin(clamp(d.y, -1.0, 1.0)), az = atan(d.x, -d.z) / TAU + 0.5, t = uTime;
  if (el < -0.06) { gl_FragColor = vec4(SCR(vec3(0.030, 0.020, 0.015) * uBright), 1.0); return; }
  float e = max(el, 0.0), px = uTan * 0.0022;
  // how much is burning in this direction, and how it flares
  float heat = 0.42 + 0.58 * smoothstep(0.30, 0.75, vn(vec2(cos(az * TAU), sin(az * TAU)) * 1.7 + 3.0)), flick = 0.86 + 0.09 * sin(t * 1.7 + az * 23.0) + 0.05 * sin(t * 4.9 + az * 61.0);
  // cloud and smoke overhead, lit from underneath
  vec2 cp = d.xz / (d.y + 0.20); float cl = fb(cp * 1.25 + vec2(t * 0.018, t * 0.007)), c2 = fb(cp * 2.9 - vec2(t * 0.030, 0.0) + cl * 1.4);
  float under = smoothstep(0.30, 0.85, cl * 0.62 + c2 * 0.42), low = exp(-e * 3.3);
  vec3 col = mix(vec3(0.012, 0.011, 0.015), vec3(0.030, 0.018, 0.015), low);
  col += vec3(0.86, 0.270, 0.055) * low * low * heat * flick * (0.42 + 0.62 * under);
  col += vec3(0.330, 0.105, 0.036) * under * exp(-e * 1.35) * heat * flick;
  col *= 1.0 - 0.55 * smoothstep(0.55, 0.25, cl) * smoothstep(0.1, 0.6, e);
  // the police: four places down in the streets, red and blue taking turns in quick double flashes (under three a second at any one place)
  vec3 pol = vec3(0.0);                                                                                                   // (seen above the walls as light on towers and smoke)
  for (int j = 0; j < 4; j++) {
    float fj = float(j), a = turn(az, 0.07 + fj * 0.247 + 0.05 * h1(fj + 3.0)), g = exp(-a * a * 9.0) + 0.35 * exp(-a * a * 1.7); if (g < 0.01) continue;
    float p = fract(t * (0.56 + 0.08 * h1(fj)) + h1(fj + 7.0)), q = fract(p * 2.0), on = smoothstep(0.0, 0.05, q) * smoothstep(0.24, 0.14, q) + smoothstep(0.30, 0.35, q) * smoothstep(0.62, 0.42, q);
    pol += (p < 0.5 ? vec3(1.0, 0.04, 0.03) : vec3(0.04, 0.22, 1.0)) * on * g;
  }
  // the far skyline, half lost in the glow
  vec4 F = block(az, el, 74.0, 11.0, 0.05, 0.40); float m = smoothstep(-px, px, F.w);
  if (m > 0.0) {
    vec3 b = mix(vec3(0.014, 0.011, 0.012), vec3(0.46, 0.150, 0.038) * heat * flick, 0.10 + 0.62 * exp(-e * 8.0));
    vec2 g = vec2(F.z * 7.0, el * 150.0), c = floor(g), q = fract(g); float w = step(0.25, q.x) * step(q.x, 0.8) * step(0.3, q.y) * step(q.y, 0.75), r = h2(c + F.x * 13.0);
    b += w * step(0.955, r) * vec3(0.30, 0.20, 0.09); col = mix(col, b + pol * 0.12 * exp(-e * 3.0), m);
  }
  col = smoke(col, 0.0, az, el, e, t, heat, flick, pol);
  // the nearer towers: black, with floors and rooftops on fire
  vec4 N = block(az, el, 31.0, 47.0, 0.04, 0.66); m = smoothstep(-px, px, N.w); float burn = h1(N.x * 2.3 + 5.0), roof = step(0.74, burn);
  if (m > 0.0) {
    vec3 b = vec3(0.0065, 0.0060, 0.0075) + vec3(0.085, 0.026, 0.007) * exp(-e * 7.0) * heat * flick;
    float edge = smoothstep(0.035, 0.0, min(N.z, 1.0 - N.z)); b += vec3(0.11, 0.036, 0.010) * edge * heat * exp(-e * 2.0);                          // fire behind it picks out the corners
    vec2 g = vec2(N.z * (7.0 + floor(5.0 * h1(N.x + 8.0))), el * 92.0), c = floor(g), q = fract(g); float w = smoothstep(0.14, 0.22, q.x) * smoothstep(0.86, 0.78, q.x) * smoothstep(0.20, 0.30, q.y) * smoothstep(0.84, 0.74, q.y), r = h2(c + N.x * 7.0);
    b += w * vec3(0.012, 0.010, 0.012); b += w * step(0.988, r) * vec3(0.42, 0.33, 0.18) * step(0.08, fract(sin(floor(t * 9.0) + r * 90.0) * 43.0));      // the odd lamp still flickering
    float lvl = N.y * (0.35 + 0.5 * h1(N.x + 14.0)), band = smoothstep(0.085, 0.0, abs(el - lvl - 0.02 * vn(vec2(N.z * 4.0, t * 0.3)))) * step(0.52, burn), blaze = band * smoothstep(0.28, 0.75, vn(vec2(N.z * 6.0 + N.x, el * 26.0 - t * 1.1)) + 0.25 * h2(c));
    float fl = 0.62 + 0.38 * vn(vec2(t * 5.0 + r * 40.0, r * 9.0)); b += w * blaze * mix(vec3(0.95, 0.27, 0.030), vec3(1.25, 0.76, 0.26), blaze * fl) * fl * 0.80; b += vec3(0.28, 0.075, 0.012) * band * (0.3 + 0.7 * blaze) * fl * 0.55;
    b += pol * (0.12 + 0.15 * w) * exp(-e * 2.2);                                                                                                   // the strobes climb the walls
    col = mix(col, b, m);
  }
  if (uMark.w > 0.5) {                                                                                                                              // where this chapter is going: one tower that still has power, with a cross of cold light on it
    float dx = turn(az, uMark.x) * cos(el), hw = uMark.y, tp = uMark.z, in_ = smoothstep(px, -px, abs(dx) - hw) * smoothstep(px, -px, el - tp), wing = smoothstep(px, -px, abs(dx + hw * 0.9) - hw * 1.5) * smoothstep(px, -px, el - tp * 0.58);
    if (in_ + wing > 0.0) { vec2 g = vec2((dx / hw + 1.0) * 5.0, el / tp * 24.0), c = floor(g), q = fract(g); float w = smoothstep(0.12, 0.2, q.x) * smoothstep(0.88, 0.8, q.x) * smoothstep(0.25, 0.35, q.y) * smoothstep(0.8, 0.7, q.y), r = h2(c + 3.7);
      vec3 b = vec3(0.016, 0.017, 0.021) + vec3(0.06, 0.02, 0.008) * exp(-e * 6.0) * heat + w * (step(0.62, r) * vec3(0.30, 0.38, 0.40) * (0.5 + 0.5 * h1(r * 91.0)) + vec3(0.01)); b += pol * 0.10 * exp(-e * 2.2); col = mix(col, b, max(in_, wing)); }
    vec2 k = vec2(dx, el - tp * 0.84) / (hw * 0.42); float bar = max(smoothstep(0.34, 0.28, abs(k.x)) * smoothstep(1.04, 0.98, abs(k.y)), smoothstep(0.34, 0.28, abs(k.y)) * smoothstep(1.04, 0.98, abs(k.x))), hum = 0.90 + 0.10 * step(0.06, fract(sin(floor(t * 7.0)) * 43.7));
    col = mix(col, vec3(0.20, 0.30, 0.30) * hum, bar); col += vec3(0.022, 0.038, 0.040) * exp(-dot(k, k) * 0.45) * hum; col += vec3(1.0, 0.06, 0.03) * smoothstep(0.012, 0.0, length(vec2(dx, el - tp - 0.008))) * step(fract(t * 0.5), 0.5) * 1.4;
  }
  if (roof > 0.5 && N.w < 0.004 && abs(N.z - 0.5) < 0.484) {                                                                                                                       // flames standing on the roof, torn sideways by the wind
    float y = -N.w / (0.026 + 0.042 * h1(N.x + 77.0)); if (y < 2.2) {
      float x = (N.z - 0.5 - y * 0.10), q = fb(vec2(x * 8.0 + N.x, y * 1.7 - t * 1.9)), w2 = vn(vec2(x * 17.0 - N.x, y * 3.1 - t * 3.3)), f = (1.0 - abs(x) / (0.44 - 0.16 * y)) * 0.9 + (q - 0.5) * 1.9 + (w2 - 0.5) * 0.8 - y * 0.85 + 0.12, a = smoothstep(0.05, 0.55, f) * smoothstep(0.5, 0.42, abs(N.z - 0.5));
      col = mix(col, mix(vec3(0.80, 0.15, 0.015), vec3(1.10, 0.62, 0.20), smoothstep(0.35, 1.15, f)), a); }
    col += vec3(0.42, 0.125, 0.022) * exp(-(-N.w) * 13.0) * smoothstep(0.62, 0.15, abs(N.z - 0.5)) * flick * 0.6;                                          // and their glow in the air
  }
  col = smoke(col, 1.0, az, el, e, t, heat, flick, pol);
  // a police helicopter circling, its searchlight raking the streets
  { float ha = t / 170.0 + 0.10, he = 0.62 + 0.05 * sin(t * 0.13); vec2 o = vec2(turn(az, ha) * cos(el), el - he); float reach = he - 0.02;
    if (abs(o.x) < 0.9) {
      vec2 dir = normalize(vec2(0.42 * sin(t * 0.31) + 0.14 * sin(t * 0.83), -1.0)); float al = dot(o, dir), of = abs(o.x * dir.y - o.y * dir.x), wd = 0.004 + al * 0.075;
      if (al > 0.0) col += vec3(0.50, 0.58, 0.70) * smoothstep(wd, wd * 0.25, of) * exp(-al * 2.1) * 0.34 * (0.65 + 0.7 * vn(o * 9.0 + t * 0.25)) * smoothstep(reach + 0.1, reach * 0.3, al) * (1.0 - 0.72 * m);
      float bl = length(o * vec2(1.0, 1.6)); col = mix(col, vec3(0.004), smoothstep(0.0105, 0.0085, length(o * vec2(0.55, 1.6))) + smoothstep(0.0022, 0.0012, abs(o.y - 0.0088)) * step(abs(o.x), 0.026 * abs(cos(t * 31.0))));
      float tk = fract(t * 1.1); col += vec3(1.0, 0.08, 0.05) * smoothstep(0.016, 0.0, length(o - vec2(0.013, 0.0))) * step(tk, 0.14) * 1.5 + vec3(1.0) * smoothstep(0.013, 0.0, length(o + vec2(0.012, 0.004))) * step(0.5, tk) * step(tk, 0.57) * 1.6 + vec3(0.95, 0.98, 1.0) * smoothstep(0.010, 0.0, bl) * 0.55; } }
  // embers going up
  for (int k = 0; k < 2; k++) { float fk = float(k); vec2 g = vec2(az * (90.0 + 50.0 * fk) - e * (5.0 + 3.0 * fk) + 0.25 * sin(e * 14.0 + t * 0.7), e * (16.0 + 8.0 * fk) - t * (0.34 + 0.16 * fk)), c = floor(g), q = fract(g) - 0.5; c.x = mod(c.x, 90.0 + 50.0 * fk);
    float r = h2(c + fk * 31.0); vec2 o = q - (vec2(h2(c + 3.0), h2(c + 7.0)) - 0.5) * 0.7; col += vec3(1.3, 0.50, 0.10) * step(0.80, r) * smoothstep(0.075, 0.0, length(o)) * exp(-e * 3.2) * (0.45 + 0.55 * sin(t * (5.0 + r * 9.0) + r * 60.0)) * heat; }
  gl_FragColor = vec4(SCR(col * uBright), 1.0);
}`;
