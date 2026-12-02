// GLSL shared by every material in the brook: the light, the plate as the world beyond the field, the air and its
// mist, and the wind. One set of uniform objects per mounted hero (createShared), shared by reference.
import * as THREE from 'three';
import { SUN, SUN_COL, SH, PLATE, EYE, WIND, FAR, WATER } from './config.js';

const f = (v) => (Number.isInteger(v) ? `${v}.0` : `${v}`);

export function createShared() {
  return {
    uSun: { value: new THREE.Vector3(...SUN).normalize() },
    uSunCol: { value: new THREE.Vector3(...SUN_COL) },
    uSH: { value: SH.map((c) => new THREE.Vector3(...c)) },
    uPlate: { value: null },
    uTime: { value: 0 },                                   // the wind's own clock, s
    uFlowT: { value: 0 },                                  // the water's own clock, s
    uWind: { value: 1 },
    uMist: { value: 1 },
    uPush: { value: null },                                // pointer spring field: (x share, depth share) → lean, rad
    uHz: { value: new THREE.Vector2(0.54, 1.03) },         // horizon and foot of the field as shares of the height
    uPx: { value: 0.001 },                                 // world size of one pixel at unit distance
  };
}

// Colour is stored tone-compressed, then square-rooted into 8 bits (as the meadow does): the MSAA resolve averages
// close to what the eye will see. The post chain inverts it.
export const PACK = /* glsl */`vec3 pack(vec3 c) { return sqrt(c / (1.0 + max(c.r, max(c.g, c.b)))); }`;

const rad = (deg) => (deg * Math.PI / 180).toFixed(6);
export const LIGHT = /* glsl */`
uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uSH[9]; uniform sampler2D uPlate; uniform float uMist; uniform float uTime;
const float EYE = ${f(EYE)};
const float WATER = ${f(WATER)};

// Sky light on a surface facing n: irradiance / pi, from the panorama.
vec3 skyLight(vec3 n) {
  return max(vec3(0.0), uSH[0] * 0.282095 + 0.488603 * (uSH[1] * n.y + uSH[2] * n.z + uSH[3] * n.x)
    + 1.092548 * (uSH[4] * n.x * n.y + uSH[5] * n.y * n.z + uSH[7] * n.x * n.z)
    + uSH[6] * 0.315392 * (3.0 * n.z * n.z - 1.0) + uSH[8] * 0.546274 * (n.x * n.x - n.y * n.y));
}
${PACK}
// The plate: what the panorama saw in direction d, as scene light. lod blurs it (a rough mirror, the air's glow).
vec2 plateUv(vec3 d) {
  float az = atan(d.x, -d.z); float el = asin(clamp(d.y, -1.0, 1.0));
  return vec2(az / ${rad(2 * PLATE.az)} + 0.5, (el - ${rad(PLATE.el0)}) / ${rad(PLATE.el1 - PLATE.el0)});
}
vec3 decodePlate(vec3 e) {
  vec3 y = ${f(PLATE.lo)} * exp2(e * ${Math.log2(PLATE.top / PLATE.lo).toFixed(6)});
  vec3 hi = ${f(PLATE.knee)} - ${f(PLATE.top - PLATE.knee)} * log(max(vec3(0.002), 1.0 - (y - ${f(PLATE.knee)}) / ${f(PLATE.top - PLATE.knee)}));
  return mix(y, hi, step(${f(PLATE.knee)}, y));
}
vec3 plate(vec3 d, float lod) { return decodePlate(textureLod(uPlate, clamp(plateUv(d), vec2(0.001), vec2(0.999)), lod).rgb); }

// The air between the lens and a point: a thin haze everywhere, and a morning mist lying on the field, thickest at
// the ground and gone a few metres up, in drifts that move off with the air. Returns the share of light let through.
float vnoise2(vec2 p) {
  vec2 i = floor(p); vec2 u = fract(p); u = u * u * (3.0 - 2.0 * u);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, u.x), mix(h.z, h.w, u.x), u.y);
}
float drifts(vec2 xz) {
  vec2 q = xz * vec2(0.035, 0.06) + vec2(uTime * 0.018, 0.0);
  return 0.35 + 1.3 * smoothstep(0.25, 0.85, 0.6 * vnoise2(q) + 0.4 * vnoise2(q * 2.3 + 7.0));
}
float through(vec3 rd, float L, vec2 endXZ) {
  const float A = 0.02; const float HM = 1.2;   // mist density at the field (per m), and how fast it thins with height (m)
  float m = rd.y; float y0 = EYE;
  float mist = abs(m) > 1e-4 ? A * HM / m * (exp(-y0 / HM) - exp(-max(y0 + m * L, -2.0) / HM)) : A * exp(-y0 / HM) * L;
  // the sun has already burnt it off the near meadow; it lies on in the low ground further out
  mist *= smoothstep(10.0, 55.0, L);
  return exp(-(0.0012 * L + uMist * mist * drifts(endXZ)));
}
// What the air adds: the colour of the sky low down behind it, brighter toward the sun it is lit from behind by.
vec3 airGlow(vec3 rd) {
  vec3 h = normalize(vec3(rd.x, 0.17, rd.z));   // the sky a little above the far wood: what lights the mist from behind
  float toward = max(dot(normalize(vec3(rd.x, 0.0, rd.z)), normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
  return plate(h, 7.0) * 0.8 + uSunCol * 0.3 * pow(toward, 6.0);
}
vec3 air(vec3 c, vec3 P) {
  vec3 d = P - cameraPosition; float L = length(d); vec3 rd = d / L;
  return mix(airGlow(rd), c, through(rd, L, P.xz));
}
// What lies beyond in direction d, as the dome draws it: the panorama's land at its own distance, and the mist over it.
vec3 beyond(vec3 d) {
  float L = d.y < 0.0 ? min(EYE / -d.y, 1200.0) : 420.0;
  return mix(airGlow(d), plate(d, 0.0), through(d, L, cameraPosition.xz + d.xz * L));
}
// How far the live field reaches: 0 near, 1 where the plate takes over.
float farK(float dist) { return smoothstep(${f(FAR.from)}, ${f(FAR.to)}, dist); }
`;

export const WIND_GLSL = /* glsl */`
uniform float uWind; uniform sampler2D uPush; uniform vec2 uHz;
const vec2 WDIR = vec2(${f(WIND.dir[0])}, ${f(WIND.dir[1])});
// Lean from the weather, in rad along WDIR: a ripple and slow gusts whose fronts cross the field on a slant.
float weather(vec2 xz, float ph) {
  float u = dot(xz, WDIR); float v = dot(xz, vec2(-WDIR.y, WDIR.x));
  float warp = 0.9 * sin(v * 0.31 + 1.3 * sin(u * 0.11)) + 0.5 * sin(v * 0.83 + u * 0.27);
  float g = max(0.0, sin(u * ${f(WIND.gust.k)} - uTime * ${f(WIND.gust.w)} + warp));
  return uWind * (${f(WIND.ripple.amp)} * sin(u * ${f(WIND.ripple.k)} - uTime * ${f(WIND.ripple.w)} + ph)
    + ${f(WIND.gust.amp)} * g * g * g * (0.55 + 0.45 * sin(u * 0.05 - uTime * 0.11 + 2.0 * sin(v * 0.07))))
    + ${f(WIND.lean)} * max(0.0, uWind - 1.0);
}
// Lean from the pointer, rad along +x: the spring field is laid by the root's place across the frame and down it.
float pushAt(vec4 rootClip) {
  vec2 s = rootClip.xy / rootClip.w;
  float p = clamp((0.5 - 0.5 * s.y - uHz.x) / (uHz.y - uHz.x), 0.0, 1.0);
  return texture2D(uPush, vec2(s.x * 0.5 + 0.5, p)).r;
}
// A stem of height h rooted at the origin, leaning by lean (rad, in xz): a quadratic curve; nod bows the top over.
vec3 stemAt(float t, float h, vec2 lean, float nod, out vec3 tangent) {
  float a = length(lean); vec2 dir = a > 1e-4 ? lean / a : vec2(1.0, 0.0);
  a = 1.2 * (1.0 - exp(-a / 1.2));
  float sa = sin(a);
  vec3 p1 = vec3(dir.x * 0.15 * sa, 0.6, dir.y * 0.15 * sa) * h;
  vec3 p2 = vec3(dir.x * sa, cos(a), dir.y * sa) * h;
  float k = clamp((t - 0.55) / 0.45, 0.0, 1.0); vec3 bow = vec3(dir.x, -0.55, dir.y) * h * nod;
  tangent = normalize(2.0 * (1.0 - t) * p1 + 2.0 * t * (p2 - p1) + bow * k * 4.4);
  return 2.0 * t * (1.0 - t) * p1 + t * t * p2 + bow * k * k;
}
`;
