// Rain. Everything that falls is worked out on the graphics card from a few fixed seeds, in boxes that travel with the camera: blurred streaks close to the lens, drops in the middle
// distance, a faint curtain further off; splashes where they land, and water running off the edges of roofs and canopies. A map of the roofs seen from above keeps all of it, and the wet
// on the ground (client/gl.js), out of wherever it is dry. Drops have no colour of their own: what you see of them is the lamps behind them.
const CELL = 0.25, MAX = 1400, TOP = 40;
/** The roofs from above: for every quarter of a metre, how high the topmost thing there is (R + G / 255, times TOP metres). */
export function roofMap(map, awnings = []) {
  const hx = map.hx + 4, hz = map.hz + 4, cell = Math.max(CELL, 2 * Math.max(hx, hz) / MAX), w = Math.ceil(2 * hx / cell), h = Math.ceil(2 * hz / cell), H = new Float32Array(w * h), lay = (b, y) => {
    const i0 = Math.max(0, Math.round((b.x0 + hx) / cell)), i1 = Math.min(w, Math.round((b.x1 + hx) / cell)), j0 = Math.max(0, Math.round((b.z0 + hz) / cell)), j1 = Math.min(h, Math.round((b.z1 + hz) / cell)); for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (y > H[j * w + i]) H[j * w + i] = y; };
  for (const b of map.boxes) if (!b.dyn && !b.clip && b.y1 > 0.05 && b.y1 < 90) lay(b, Math.min(TOP, b.y1)); for (const a of awnings) lay(a, a.yt - 0.25);
  const d = new Uint8Array(w * h * 4); for (let k = 0; k < H.length; k++) { const v = H[k] / TOP * 255, a = Math.min(254, Math.floor(v)); d[k * 4] = a; d[k * 4 + 1] = Math.floor((v - a) * 255); d[k * 4 + 3] = 255; }
  return { H, d, w, h, cell, hx, hz, at: (x, z) => { const i = Math.floor((x + hx) / cell), j = Math.floor((z + hz) / cell); return i < 0 || j < 0 || i >= w || j >= h ? 0 : H[j * w + i]; } };
}
/** Where water runs off: points along the edges of roofs, ledges and canopies that have a drop below them. [x, y, z, ground, phase] each. */
export function dripLines(map, roof, awnings = []) {
  const out = [], rnd = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); }, put = (x, y, z) => { const g = roof.at(x, z); if (y - g > 1.2) out.push([x, y, z, g, rnd(out.length + 1)]); };
  for (const a of awnings) { const L = a.ax ? a.z1 - a.z0 : a.x1 - a.x0, n = Math.ceil(L / 0.24); for (let i = 0; i < n; i++) { const q = (i + rnd(out.length + i * 3)) / n * L; if (a.ax) put(a.s > 0 ? a.x1 + 0.04 : a.x0 - 0.04, a.y0 + 0.02, a.z0 + q); else put(a.x0 + q, a.y0 + 0.02, a.s > 0 ? a.z1 + 0.04 : a.z0 - 0.04); } }
  for (const b of map.boxes) {
    if (b.dyn || b.clip || b.y0 < 1.9 || b.y1 - b.y0 > 0.9 || b.y1 > 14 || (b.x1 - b.x0) * (b.z1 - b.z0) < 0.8 || roof.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) > b.y1 + 0.3) continue;
    for (const [ax, p, s] of [[1, b.x0, -1], [1, b.x1, 1], [0, b.z0, -1], [0, b.z1, 1]]) { const a0 = ax ? b.z0 : b.x0, L = (ax ? b.z1 : b.x1) - a0, n = Math.min(60, Math.ceil(L / 0.42)); for (let i = 0; i < n; i++) { const q = a0 + (i + rnd(out.length * 1.7 + i)) / n * L, e = p + s * 0.14; if (ax) put(e, b.y0, q); else put(q, b.y0, e); } }
  }
  return out.length > 9000 ? out.filter((_, i) => i % Math.ceil(out.length / 9000) === 0) : out;
}
/** How dry it is at a point: looked up in the map of the roofs. Shared by the drops and by every surface that can get wet. */
export const ROOF_GLSL = `uniform sampler2D uRoof; uniform vec4 uRoofA; uniform float uRain;
float roofAt(vec2 p){ vec2 h = texture2D(uRoof, (p + uRoofA.xy) * uRoofA.zw).rg; return (h.r * 255.0 + h.g) / 255.0 * ${TOP}.0; }
`;
const VS = `precision highp float; attribute vec2 aQ; attribute vec4 aS; attribute vec4 aD; uniform mat4 uVP; uniform vec3 uCam, uMove, uWind; uniform float uT, uKind; uniform vec4 uLP[8]; uniform vec3 uLC[8]; uniform vec4 uLD[8]; uniform vec3 uAmb;
uniform vec4 uBox; uniform vec4 uLook;
` + ROOF_GLSL + `varying vec2 vQ; varying vec3 vC; varying float vA; varying float vS; varying float vD;
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
/** What reaches the eye from the lamps through (or off) a drop at p: water sends most of it on the way it was going, so a lamp behind the rain lights it up. */
vec3 lit(vec3 p){ vec3 v = normalize(p - uCam), s = uAmb; for (int i = 0; i < 8; i++) { vec3 c = uLC[i]; if (c.x + c.y + c.z <= 0.0) continue; vec3 d = p - uLP[i].xyz; float r = length(d), w = uLP[i].w; if (r >= w) continue; vec3 l = d / max(r, 0.01); float a = 1.0 - r / w, k = a * a * (uLD[i].w > -1.0 ? smoothstep(uLD[i].w, uLD[i].w + 0.16, dot(l, uLD[i].xyz)) * 0.55 : 1.0);
  float m = dot(l, -v); s += c * k * (0.16 + 1.5 * pow(max(m, 0.0), 5.0) + 0.14 * max(-m, 0.0)); } return s; }
void main(){
  vQ = aQ; vS = aS.w; vec3 p, up, side; float w, len; vA = 1.0;
  if (uKind < 0.5) {                                    // falling: a box of uBox.xyz metres round the camera, endless because whatever leaves it on one side comes in on the other
    vec3 vel = uWind * (0.85 + 0.3 * aS.w); vec3 q = aS.xyz * uBox.xyz + vel * uT; p = mod(q - uCam, uBox.xyz) - uBox.xyz * 0.5; float r = length(p); vec3 rel = vel - uMove; len = length(rel) * uLook.y; up = normalize(rel); p += uCam; w = uLook.x * (0.7 + 0.6 * h1(aS.w * 9.0)) * max(1.0, r * uLook.z);
    vA = uLook.w * smoothstep(0.35, 1.0, r) * (1.0 - smoothstep(0.36, 0.5, max(max(abs(p.x - uCam.x) / uBox.x, abs(p.z - uCam.z) / uBox.z), abs(p.y - uCam.y) / uBox.y))); if (p.y < roofAt(p.xz) - 0.02) vA = 0.0;
  } else if (uKind < 1.5) {                             // a splash: somewhere new each time, on whatever is topmost there
    float life = 0.16 + 0.12 * aS.w, k = uT / life + aS.x * 7.0, n = floor(k), u = k - n; vec2 g = vec2(h1(n * 0.37 + aS.y * 91.0), h1(n * 0.73 + aS.z * 57.0)) * uBox.x; g = mod(g - uCam.xz, uBox.x) - uBox.x * 0.5 + uCam.xz; float y = roofAt(g); p = vec3(g.x, y + 0.012, g.y); float r = length(p - uCam); up = vec3(0.0, 1.0, 0.0); w = (0.022 + 0.055 * sqrt(u)) * (0.6 + 0.8 * aS.w); len = (0.018 + 0.075 * u * (1.25 - u)) * (0.6 + 0.8 * aS.w); p.y += len * 0.5; vA = uLook.w * (1.0 - u) * (1.0 - smoothstep(uBox.x * 0.32, uBox.x * 0.5, r)) * step(y, uCam.y + 3.0); vS = u;
  } else {                                              // off an edge: it gathers, lets go, falls faster and faster
    float P = 0.35 + 1.1 * aD.y * aD.y, k = uT / P + aD.y * 13.0, u = fract(k) * P, drop = aS.y - aD.x, y = 4.9 * u * u; p = vec3(aS.x, aS.y - y, aS.z); up = vec3(0.0, -1.0, 0.0); len = max(0.02, 9.8 * u * 0.021); w = 0.0042; float r = length(p - uCam); vA = y < drop && r < 26.0 ? uLook.w * (1.0 - smoothstep(18.0, 26.0, r)) * smoothstep(0.3, 0.8, r) : 0.0; w *= max(1.0, r * 0.16);
  }
  if (vA <= 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  side = normalize(cross(up, p - uCam)); vC = lit(p); p += side * aQ.x * w * 0.5 + up * aQ.y * len * 0.5; gl_Position = uVP * vec4(p, 1.0); vD = gl_Position.w; }`;
const FS = `precision highp float;
//TONE
varying vec2 vQ; varying vec3 vC; varying float vA; varying float vS; varying float vD; uniform float uKind, uBlur;
void main(){ float a;
  if (uKind > 0.5 && uKind < 1.5) { float x = vQ.x, y = vQ.y * 0.5 + 0.5, u = vS, c = smoothstep(0.34, 0.06, abs(abs(x) - (0.28 + 0.52 * y))) * smoothstep(1.0, 0.25, y), d = smoothstep(0.17, 0.02, length(vec2(x - 0.62, (y - 0.9 + 0.4 * u) * 1.3))) + smoothstep(0.14, 0.02, length(vec2(x + 0.5, (y - 0.75 + 0.5 * u) * 1.3))) + smoothstep(0.13, 0.02, length(vec2(x - 0.05, (y - 1.0 + 0.55 * u) * 1.3))); a = clamp(c * (1.0 - u) + d * 0.9, 0.0, 1.0); }      // a little crown of water and the beads it throws
  else { float x = abs(vQ.x), core = mix(smoothstep(1.0, 0.0, x), 0.45 + 0.55 * smoothstep(0.25, 0.85, x) * smoothstep(1.0, 0.85, x) + 0.35 * smoothstep(0.3, 0.0, abs(vQ.x + 0.35)), uBlur); a = core * smoothstep(1.0, 0.35, abs(vQ.y)) * smoothstep(1.0, 0.8, x); }      // a streak: soft ends; close to, brighter down its edges, the way a drop bends the light round itself
  a *= vA; vec3 c = vC * a; gl_FragColor = vec4(LIT(c), a * 0.10); }`;
/** One per renderer. program(gl, vs, fs, attributes), tn: puts the tone code in. */
export function createRain(gl, program, tn) {
  let P = null, seeds = null, quad = null, drips = null, nDrips = 0, tex = null, roof = null; const N = 8400, inst = typeof gl.drawArraysInstanced === 'function'; let prev = null; const mv = [0, 0, 0];
  return {
    get roof() { return roof; }, get ok() { return inst && !!roof; },
    /** A new map: work out where its roofs are. unit: the texture unit the roof map stays on. */
    setMap(map, awnings, unit) {
      roof = roofMap(map, awnings); tex ||= gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, roof.w, roof.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, roof.d); roof.d = null; for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0);
      const L = dripLines(map, roof, awnings); nDrips = L.length; const d = new Float32Array(Math.max(1, nDrips) * 8); L.forEach((q, i) => d.set([q[0], q[1], q[2], 0, q[3], q[4], 0, 0], i * 8)); drips ||= gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, drips); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    },
    bind(unit) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.activeTexture(gl.TEXTURE0); },
    uniforms(U, unit, k) { gl.uniform1i(U.uRoof, unit); gl.uniform1f(U.uRain, roof ? k : 0); if (roof) gl.uniform4f(U.uRoofA, roof.hx, roof.hz, 1 / (roof.w * roof.cell), 1 / (roof.h * roof.cell)); },
    /** Inside the blended pass. o: { vp, cam: [x, y, z], t, dt, LP, LC, LD, unit, k: 0-1 how hard it rains, amb, lots: 0-1 how many drops } */
    draw(o) {
      if (!this.ok || !(o.k > 0)) return 0; P ||= program(gl, VS, tn(FS), ['aQ', 'aS', 'aD']); if (!seeds) { const r = Math.random, d = new Float32Array(N * 4).map(() => r()); seeds = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, seeds); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW); }
      const U = P.u, c = o.cam, dt = Math.max(0.001, o.dt || 0.016); if (prev) for (let i = 0; i < 3; i++) { const v = (c[i] - prev[i]) / dt; mv[i] += ((Math.abs(v) > 12 ? 0 : v) - mv[i]) * Math.min(1, dt * 10); } prev = c.slice();
      gl.useProgram(P.p); gl.uniformMatrix4fv(U.uVP, false, o.vp); gl.uniform3fv(U.uCam, c); gl.uniform3fv(U.uMove, mv); gl.uniform1f(U.uT, o.t % 600); gl.uniform4fv(U['uLP[0]'], o.LP); gl.uniform3fv(U['uLC[0]'], o.LC); gl.uniform4fv(U['uLD[0]'], o.LD); gl.uniform3fv(U.uAmb, o.amb); this.uniforms(U, o.unit, o.k); this.bind(o.unit);
      gl.disable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); for (const i of [1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); } let n = 0;
      const wind = [o.wind[0], -9.2, o.wind[1]], go = (kind, from, count, box, look, blur, speed = 1) => { gl.uniform1f(U.uKind, kind); gl.uniform3f(U.uWind, wind[0] * speed, wind[1] * speed, wind[2] * speed); gl.uniform4f(U.uBox, ...box, 0); gl.uniform4f(U.uLook, ...look); gl.uniform1f(U.uBlur, blur); gl.bindBuffer(gl.ARRAY_BUFFER, seeds); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, from * 16); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.round(count * o.lots)); n += count; };
      go(0, 0, 420, [5, 4, 5], [0.0050, 0.021, 0, 0.42 * o.k], 1, 1.1);                          // close to the lens: few, wide and blurred
      go(0, 420, 4000, [16, 11, 16], [0.0036, 0.019, 0.22, 1.15 * o.k], 0);                     // the middle distance
      go(0, 4420, 3980, [40, 20, 40], [0.0042, 0.026, 0.20, 0.70 * o.k], 0, 0.92);                // further off it is a curtain more than it is drops
      go(1, 400, 1300, [16, 16, 16], [0, 0, 0, 1.3 * o.k], 0);
      if (nDrips) { gl.uniform1f(U.uKind, 2); gl.uniform4f(U.uLook, 0, 0, 0, 1.0 * o.k); gl.uniform1f(U.uBlur, 0); gl.bindBuffer(gl.ARRAY_BUFFER, drips); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nDrips); }
      for (const i of [1, 2]) gl.vertexAttribDivisor(i, 0); gl.disableVertexAttribArray(2); gl.enable(gl.CULL_FACE); return n;
    } };
}
