// The field: spring grass in tussocks, broad leaves of the herbs among it, a few early seed heads, and Siberian
// iris in clumps along the banks and in drifts across the meadow: sword leaves, a stem or two, and on each stem a
// flower built of its own parts (three falls that arch out and droop, three standards that stand up, three style arms
// over the falls) or a bud still furled. Every part rides its stem: it is planted with the stem's root, height, lean
// and phase, so wind and the pointer move it exactly as they move the stem. The camera never moves, so the field is
// planted for this one view: dense near the lens, thinner toward the plate, sorted near to far once.
// All light is worked out in the vertex shader (most parts are a few pixels wide); the petals add their veins and
// the white signal on the falls per fragment.
import * as THREE from 'three';
import { rnd } from '../shared/kit.js';
import { ground } from './terrain.js';
import { LIGHT, PACK, WIND_GLSL } from './glsl.js';
import { FAR, SUN } from './config.js';

export const LEAF = 0; export const BROAD = 1; export const STALK = 2; export const SWORD = 3; export const STEM = 4;
export const FALL = 5; export const STANDARD = 6; export const STYLE = 7; export const BUD = 8; export const HEAD = 9;

const VERT = /* glsl */`
${LIGHT}
${WIND_GLSL}
attribute vec3 iRoot;     // where it stands
attribute vec4 iA;        // height, width, yaw, rest lean
attribute vec4 iB;        // phase, tone, dryness, kind
attribute vec4 iC;        // a part: where on its stem (0..1), its length, the way it points (rad), its own seed. A plant: 0, 0, 0, hue
attribute vec4 iS;        // the sward's height 0.3, 0.9 and 2 m toward the sun, and its height here
uniform float uPx;
varying vec3 vCol; varying vec4 vPet;   // petal: across −1..1, along 0..1, which part, how far off (for the veins)

void main() {
  float t = position.y; float side = position.x;
  float h = iA.x; float w = iA.y; float ph = iB.x * 6.2831853; float kind = iB.w;
  bool part = kind > 4.5; bool iris = kind > 2.5;
  vec2 rdir = vec2(cos(iA.z), sin(iA.z));
  vec4 rclip = projectionMatrix * viewMatrix * vec4(iRoot, 1.0);
  float wl = weather(iRoot.xz, ph);
  float push = pushAt(rclip);
  float flex = kind < 0.5 ? 1.0 : kind < 1.5 ? 0.45 : kind < 2.5 ? 0.8 : kind < 3.5 ? 0.55 : 0.5;
  flex *= 0.8 + 0.4 * iB.y;
  float fl = uWind * (0.012 + 0.35 * abs(wl)) * sin(uTime * (iris ? 6.0 : 9.0) + ph * 7.0 + iRoot.x * 3.1);
  vec2 lean = rdir * iA.w + (WDIR * (wl + 0.4 * fl) + vec2(-WDIR.y, WDIR.x) * 0.6 * fl) * flex + vec2(push * (iris ? 0.7 : 1.0), 0.0);
  float nod = kind < 0.5 ? 0.05 : kind < 2.5 ? 0.0 : kind < 3.5 ? 0.14 : 0.0;   // a sword leaf's tip bows over

  vec3 T; vec3 P; vec3 sideT = vec3(-rdir.y, 0.0, rdir.x); float wide;
  vec3 toCam0 = normalize(cameraPosition - iRoot);
  if (part) {
    // The flower's frame at the top of its stem: up the stem, out the way this part points, and across.
    vec3 U; vec3 top = iRoot + stemAt(iC.x, h, lean, 0.0, U);
    vec3 O = normalize(vec3(cos(iC.z), 0.0, sin(iC.z)) - U * dot(vec3(cos(iC.z), 0.0, sin(iC.z)), U));
    vec3 S = cross(U, O);
    float r = iC.y; float droop = 0.75 + 0.5 * fract(iC.w * 7.3);
    vec3 p1; vec3 p2; float lift = 0.0;
    if (kind < 5.5) {          // fall: out and a little up on its haft, then over and down; broad as a spoon
      p1 = O * 0.55 * r + U * 0.22 * r; p2 = O * 0.92 * r - U * 0.62 * r * droop;
      wide = w * (0.28 + 0.72 * smoothstep(0.12, 0.5, t)) * sqrt(max(0.0, 1.0 - pow(t, 5.0)));
    } else if (kind < 6.5) {   // standard: up and a little out, narrower
      p1 = U * 0.55 * r + O * 0.05 * r; p2 = U * 0.9 * r + O * 0.38 * r;
      wide = w * 0.62 * (0.3 + 0.7 * smoothstep(0.1, 0.45, t)) * sqrt(max(0.0, 1.0 - pow(t, 4.0)));
    } else if (kind < 7.5) {   // style arm: a short pale ridge lying out over its fall
      p1 = O * 0.4 * r + U * 0.16 * r; p2 = O * 0.62 * r + U * 0.1 * r;
      wide = w * 0.4 * (0.5 + 0.5 * t);
    } else if (kind < 8.5) {   // bud: furled, a dark spindle up the stem's line
      p1 = U * 0.5 * r + O * 0.03 * r; p2 = U * r + O * 0.06 * r;
      wide = w * 0.5 * pow(sin(3.14159 * min(1.0, t * 1.15)), 0.7);
    } else {                   // a far flower: too small for its parts, one soft knot of colour
      p1 = U * 0.5 * r; p2 = U * r; lift = 0.0;
      wide = w * pow(sin(3.14159 * t), 0.6);
    }
    T = normalize(2.0 * (1.0 - t) * p1 + 2.0 * t * (p2 - p1));
    P = top + 2.0 * t * (1.0 - t) * p1 + t * t * p2;
    sideT = S;
  } else {
    P = iRoot + stemAt(t, h, lean, nod, T);
    if (kind < 0.5) wide = w * mix(0.55, 1.0, smoothstep(0.0, 0.3, t)) * (1.0 - pow(t, 2.2));
    else if (kind < 1.5) wide = w * (0.14 + 0.86 * pow(sin(3.14159 * pow(t, 0.62)), 1.2)) * (1.0 - pow(t, 6.0));
    else if (kind < 2.5) { float hd = smoothstep(0.78, 0.84, t); wide = max(w * (1.0 - 0.5 * t), hd * 0.0065 * pow(sin(3.14159 * clamp((t - 0.8) / 0.2, 0.0, 1.0)), 0.4)); }
    else if (kind < 3.5) wide = w * (0.6 + 0.4 * smoothstep(0.0, 0.15, t)) * (1.0 - pow(t, 3.5));   // a sword: even, then a long point
    else wide = w * (1.0 - 0.35 * t);
  }
  vec3 toCam = cameraPosition - P; float dist = length(toCam); vec3 V = toCam / dist;
  // never thinner than a pixel and a bit: a sub-pixel blade only shimmers
  float halfW = 0.5 * max(wide, uPx * dist * (part ? 0.9 : 1.2) * (part ? 1.0 : 1.0 - pow(t, 6.0)));
  vec3 sideC = normalize(cross(T, V));
  if (dot(sideT, sideC) < 0.0) sideT = -sideT;
  vec3 sdir = normalize(mix(sideT, sideC, part ? 0.15 : kind > 0.5 && kind < 1.5 ? 0.25 : 0.7));
  vec3 n = normalize(cross(sideT, T)); if (dot(n, V) < 0.0) n = -n;
  n = normalize(n + sideT * side * (part ? 0.3 : 0.45));   // a blade is a shallow gutter, a petal a shallow cup

  // ---- light
  float up = max(P.y - iRoot.y, 0.0); float sw = iS.w;
  float ao = mix(0.12, 1.0, smoothstep(0.0, 1.0, up / max(sw, 0.05)));
  float h0 = up + (iB.x - 0.5) * 0.1; float rise = uSun.y / length(uSun.xz);
  float sunVis = smoothstep(-0.10, 0.05, h0 + 0.3 * rise - iS.x) * smoothstep(-0.12, 0.06, h0 + 0.9 * rise - iS.y) * smoothstep(-0.14, 0.08, h0 + 2.0 * rise - iS.z);
  float hue = iC.w;
  vec3 alb; vec3 trn;
  if (!iris) {
    float dry = smoothstep(0.45, 0.9, clamp(iB.z + (t - 0.5) * 0.3, 0.0, 1.0));
    // fresh spring grass: yellow-green, and yellower still with the sun through it
    vec3 green = kind > 0.5 && kind < 1.5 ? mix(vec3(0.026, 0.070, 0.020), vec3(0.055, 0.125, 0.028), iB.y) : mix(vec3(0.050, 0.100, 0.020), vec3(0.110, 0.175, 0.030), iB.y);
    green *= mix(vec3(0.7, 0.95, 1.25), vec3(1.2, 1.05, 0.7), hue);
    vec3 straw = mix(vec3(0.30, 0.25, 0.13), vec3(0.45, 0.40, 0.22), iB.y);
    alb = mix(green, straw, dry); trn = mix(green * vec3(2.1, 2.1, 0.7), straw * vec3(0.9, 0.7, 0.4), dry);
    if (kind > 1.5) { float hd = smoothstep(0.8, 0.86, t); vec3 hc = mix(vec3(0.20, 0.17, 0.14), vec3(0.32, 0.26, 0.20), iB.y); alb = mix(alb, hc, hd); trn = mix(trn, hc * 1.4, hd); }
  } else if (!part) {          // iris leaves and stems: a cool blue-green, glaucous, paler at the base
    alb = mix(vec3(0.026, 0.060, 0.038), vec3(0.050, 0.098, 0.050), iB.y) * mix(1.25, 1.0, smoothstep(0.0, 0.25, t));
    trn = alb * vec3(1.7, 2.1, 1.0);
  } else {                     // petals: the deep violet of Iris sibirica, paler on the standards, a white haft on the falls
    vec3 vio = mix(vec3(0.088, 0.050, 0.47), vec3(0.15, 0.085, 0.58), iB.y);
    alb = kind < 5.5 ? vio * 0.85 : kind < 6.5 ? vio * vec3(1.25, 1.2, 1.1) : kind < 7.5 ? mix(vio, vec3(0.45, 0.42, 0.62), 0.55) : kind < 8.5 ? mix(vio * 0.6, vec3(0.03, 0.06, 0.03), 0.35) : vio;
    trn = alb * vec3(1.25, 1.05, 1.5);
  }
  float ndl = dot(n, uSun);
  float lit = max(ndl * 0.8 + 0.2, 0.0); float thru = max(-ndl * 0.85 + 0.15, 0.0);
  vec3 col = alb * (skyLight(n) * 0.55 + skyLight(-n) * 0.3) * ao;
  col += uSunCol * sunVis * (alb * lit + trn * thru * 0.6);
  float fwd = pow(max(dot(V, -uSun), 0.0), 8.0);    // toward the sun, thin things glow
  col += uSunCol * sunVis * trn * fwd * (part ? 1.2 : 0.6);
  vec3 hv = normalize(uSun + V);
  col += uSunCol * sunVis * pow(max(dot(n, hv), 0.0), 30.0) * (part ? 0.05 : 0.14) * t;   // a little sheen on the waxy faces
  col += skyLight(n) * 0.035 * (part ? 0.3 : 1.0);   // the waxy faces mirror a little of the bright haze, whatever their colour
  col *= min(1.0, 3.0 / max(max(col.r, max(col.g, col.b)), 1e-3));
  // Toward the plate the field gives way to the panorama's own: the same light at that distance, as photographed.
  // (near the lens the air adds nothing a pixel could show, and only the far field reaches the plate: both are skipped where they do nothing)
  float farT = farK(dist);
  vCol = dist < 9.0 ? col : air(col, P);
  if (farT > 0.0) vCol = mix(vCol, beyond(-V), farT);
  vPet = vec4(side, t, kind, smoothstep(6.0, 1.5, dist));

  P += sdir * side * halfW;
  gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
  if (farT > 0.999 || halfW <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAG = /* glsl */`
${PACK}
varying vec3 vCol; varying vec4 vPet;
void main() {
  vec3 c = vCol;
  float k = vPet.z;
  if (k > 4.5 && k < 6.5) {
    // veins run the length of a petal, closer at its base; on a fall the haft is white, netted with violet, and the
    // signal patch shades to yellow where it meets the stem
    float a = abs(vPet.x); float along = vPet.y;
    float vein = 0.5 + 0.5 * sin(vPet.x * (14.0 + 10.0 * (1.0 - along)) + along * 3.0);
    c *= mix(1.0, 0.8 + 0.3 * vein, vPet.w);
    if (k < 5.5) {
      float haft = (1.0 - smoothstep(0.18, 0.5, along)) * (1.0 - smoothstep(0.35, 0.95, a));
      vec3 white = vec3(dot(c, vec3(0.3, 0.4, 0.3))) * vec3(2.6, 2.5, 2.4) * mix(vec3(1.0), vec3(1.15, 1.0, 0.55), 1.0 - smoothstep(0.05, 0.2, along));
      c = mix(c, mix(white, c * 1.2, smoothstep(0.55, 0.85, vein) * 0.7), haft * mix(0.6, 1.0, vPet.w));
    }
  }
  gl_FragColor = vec4(pack(c), 1.0);
}`;

// One strip of rings, x = side (−1 / +1), y = 0..1 along it.
export function bladeGeometry(rings) {
  const pos = []; const idx = [];
  for (let k = 0; k <= rings; k++) pos.push(-1, k / rings, 0, 1, k / rings, 0);
  for (let k = 0; k < rings; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (v) => Math.min(1, Math.max(0, v));
// How tall the sward stands: lush, ankle to knee high, shorter on the trodden bank by the water.
export function sward(x, z) {
  const a = Math.sin(x * 1.3 + z * 0.55) * Math.sin(x * 0.4 + z * 0.25 + 1.3);
  const b = Math.sin(x * 0.31 + 1.7 * Math.sin(z * 0.23 + 0.4)) * Math.sin(z * 0.37 + 1.1 * Math.sin(x * 0.19));
  return 0.27 + 0.06 * a + 0.09 * b;
}
// Where the irises grow thick: along the water, and in drifts across the wet meadow (0..1).
export function irisy(x, z, wet, s) {
  const drift = 0.5 + 0.5 * Math.sin(x * 0.17 + 1.9 * Math.sin(z * 0.11 + 0.7)) * Math.sin(z * 0.21 + 1.3 * Math.sin(x * 0.13) + 0.4);
  const reach = s < 0 ? 0 : smooth(0.1, 0.7, 0.5 + 0.5 * Math.sin(s * 0.37 + 1.1) * Math.sin(s * 0.13 + 0.4));   // the bank has its iris stretches and its bare ones
  return Math.max(smooth(0.72, 0.92, drift), 0.9 * smooth(0.5, 0.08, wet) * reach);
}

// Plants the field for a view: tanH is the half-width of the frame at unit distance, near the nearest ground planted.
export function plant({ tanH, near, count, irisCap }) {
  const far = FAR.to + 2; const e = 0.6;   // blades per metre of depth fall off as depth^-0.4
  const a = near ** e; const b = far ** e;
  const out = []; let irises = 0;
  const put = (d, x, y, z, h, w, yaw, rest, ph, tone, dry, kind, c0, c1, c2, c3) => { out.push({ d, x, y, z, h, w, yaw, rest, ph, tone, dry, kind, c0, c1, c2, c3 }); };
  const flower = (d, x, y, z, h, yaw, rest, ph, tone, seed, open) => {
    // the flower's parts, set at the top of its stem, each pointing its own way round it
    const a0 = seed * 6.2832; const size = 0.9 + 0.3 * rnd(Math.floor(seed * 1e6) + 3);
    if (d > 16) { put(d, x, y, z, h, 0.05 * size, yaw, rest, ph, tone, 0, open ? HEAD : BUD, 1, 0.05 * size, 0, seed); return; }
    if (!open) { put(d, x, y, z, h, 0.018 * size, yaw, rest, ph, tone, 0, BUD, 1, 0.05 * size, a0, seed); return; }
    for (let k = 0; k < 3; k++) {
      const az = a0 + k * 2.0944;
      put(d, x, y, z, h, 0.032 * size, yaw, rest, ph, tone, 0, FALL, 1, 0.058 * size, az, seed + k * 0.13);
      put(d, x, y, z, h, 0.024 * size, yaw, rest, ph, tone, 0, STANDARD, 1, 0.048 * size, az + 1.0472, seed + k * 0.17);
      if (d < 7) put(d, x, y, z, h, 0.014 * size, yaw, rest, ph, tone, 0, STYLE, 1, 0.04 * size, az, seed);
    }
  };
  let i = 0; let guard = 0;
  while (out.length < count && guard++ < count * 8) {
    const id = i++ * 31;
    const d = (rnd(id) * (b - a) + a) ** (1 / e);
    const x = (rnd(id + 1) * 2 - 1) * (tanH * d + 1.2);
    const z = -d;
    if (d < near + 0.8 && rnd(id + 10) > smooth(near - 0.3, near + 0.8, d)) continue;
    const g = ground(x, z);
    if (g.y < -0.27) continue;                                                     // the water, and the mud just at its edge
    const patch = 0.5 + 0.5 * Math.sin(x * 0.9 + 1.7 * Math.sin(z * 0.6 + 0.4)) * Math.sin(z * 0.75 + 1.2 * Math.sin(x * 0.5));
    if (rnd(id + 2) > 0.62 + 0.38 * smooth(0.1, 0.55, patch)) continue;
    const sw = sward(x, z) * (0.7 + 0.3 * smooth(0.0, 0.7, g.wet));              // shorter where the bank is trodden and wet
    const y = g.y;
    const tone = rnd(id + 5); const hue = clamp01(0.5 + (patch - 0.5) * 0.6 + (rnd(id + 15) - 0.5) * 0.6);
    // An iris clump, where they grow: swords, then a stem or two, each with a flower open or a bud.
    // and a few big clumps right at the lens, toward the frame's sides, as a foreground to look past
    const fore = smooth(4.2, 2.2, d) * smooth(0.25, 0.65, Math.abs(x) / (tanH * d));
    if (irises < irisCap && rnd(id + 3) < 0.004 + 0.3 * irisy(x, z, g.wet, g.s) ** 1.5 + 0.12 * fore) {
      irises++;
      const n = d > 16 ? 4 + Math.floor(rnd(id + 6) * 3) : 8 + Math.floor(rnd(id + 6) * 8);
      const tall = (0.55 + 0.35 * rnd(id + 7)) * (1 - 0.3 * smooth(14, 40, d));   // the far ones are hidden to their flowers by the grass in front
      for (let k = 0; k < n; k++) {
        const q = id * 11 + k * 13; const yaw = rnd(q) * 6.2832; const r = 0.01 + 0.07 * rnd(q + 1);
        put(d, x + Math.cos(yaw) * r, y, z + Math.sin(yaw) * r, tall * (0.55 + 0.5 * rnd(q + 3)), 0.008 + 0.005 * rnd(q + 4), yaw, 0.06 + 0.3 * rnd(q + 5) ** 1.4, rnd(q + 6), clamp01(tone + (rnd(q + 7) - 0.5) * 0.3), 0, SWORD, 0, 0, 0, hue);
      }
      const stems = 1 + Math.floor(rnd(id + 8) * (d < 12 ? 3.2 : 2.2));
      for (let k = 0; k < stems; k++) {
        const q = id * 11 + 200 + k * 17; const yaw = rnd(q) * 6.2832; const r = 0.02 + 0.05 * rnd(q + 1);
        const sx = x + Math.cos(yaw) * r; const sz = z + Math.sin(yaw) * r;
        const h = tall * (1.05 + 0.35 * rnd(q + 3)); const rest = 0.03 + 0.12 * rnd(q + 5); const ph = rnd(q + 6); const tn = rnd(q + 7);
        put(d, sx, y, sz, h, 0.0045, yaw, rest, ph, tn, 0, STEM, 0, 0, 0, hue);
        flower(d, sx, y, sz, h, yaw, rest, ph, tn, rnd(q + 9), rnd(q + 10) < 0.78);
      }
      if (rnd(id + 11) < 0.25) continue;   // the grass grows on through the clump, a little thinner
    }
    const herb = d < 18 && rnd(id + 9) < 0.06;
    const n = herb ? 3 + Math.floor(rnd(id + 6) * 3) : 5 + Math.floor(rnd(id + 6) * 6);
    const dryC = 0.25 * rnd(id + 4) ** 2;
    for (let k = 0; k < n && out.length < count; k++) {
      const q = id * 11 + k * 13;
      const yaw = rnd(q) * 6.2832; const r = 0.015 + 0.06 * rnd(q + 1);
      const bx = x + Math.cos(yaw) * r; const bz = z + Math.sin(yaw) * r; const ph = rnd(q + 6); const tn = clamp01(tone + (rnd(q + 7) - 0.5) * 0.3);
      if (herb) put(d, bx, y, bz, (0.09 + 0.16 * rnd(q + 3)) * (0.6 + sw), 0.016 + 0.016 * rnd(q + 4), yaw, 0.5 + 0.6 * rnd(q + 5), ph, tn, 0.05 * rnd(q + 8), BROAD, 0, 0, 0, hue);
      else if (k === 0 && d < 18 && rnd(q + 2) < 0.12 * smooth(0.2, 0.6, g.wet)) put(d, bx, y, bz, sw * (1.4 + 0.6 * rnd(q + 3)), 0.0024, yaw, 0.04 + 0.12 * rnd(q + 5), ph, tn, 0.3 + 0.4 * rnd(q + 8), STALK, 0, 0, 0, hue);
      else put(d, bx, y, bz, sw * (0.45 + 0.75 * rnd(q + 3) ** 1.3), 0.005 + 0.004 * rnd(q + 4), yaw, 0.12 + 0.55 * rnd(q + 5) ** 1.5, ph, tn, clamp01(dryC + (rnd(q + 8) - 0.5) * 0.2), LEAF, 0, 0, 0, hue);
    }
  }
  return out;
}

const ATTRS = [['iRoot', 3], ['iA', 4], ['iB', 4], ['iS', 4], ['iC', 4]];
function alloc(geo, cap) {
  for (const [name, size] of ATTRS) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); }
  geo.instanceCount = 0;
}
function write(geo, list) {
  const at = geo.attributes; const n = Math.min(list.length, at.iRoot.count);
  const R = at.iRoot.array; const A = at.iA.array; const B = at.iB.array; const S = at.iS.array; const C = at.iC.array;
  const sl = Math.hypot(SUN[0], SUN[2]); const sx = SUN[0] / sl; const sz = SUN[2] / sl;
  for (let i = 0; i < n; i++) {
    const b = list[i]; const j = i * 4;
    R[i * 3] = b.x; R[i * 3 + 1] = b.y; R[i * 3 + 2] = b.z;
    A[j] = b.h; A[j + 1] = b.w; A[j + 2] = b.yaw; A[j + 3] = b.rest;
    B[j] = b.ph; B[j + 1] = b.tone; B[j + 2] = b.dry; B[j + 3] = b.kind;
    C[j] = b.c0; C[j + 1] = b.c1; C[j + 2] = b.c2; C[j + 3] = b.c3;
    S[j] = 0.9 * sward(b.x + sx * 0.3, b.z + sz * 0.3); S[j + 1] = 0.9 * sward(b.x + sx * 0.9, b.z + sz * 0.9); S[j + 2] = 0.9 * sward(b.x + sx * 2, b.z + sz * 2);
    S[j + 3] = sward(b.x, b.z);
  }
  for (const [name, size] of ATTRS) { const a = at[name]; a.clearUpdateRanges(); a.addUpdateRange(0, n * size); a.needsUpdate = true; }
  geo.instanceCount = n;
}

export function createGrass(shared, max) {
  const nearGeo = bladeGeometry(7); const farGeo = bladeGeometry(3);
  alloc(nearGeo, Math.ceil(max * 0.6)); alloc(farGeo, Math.ceil(max * 0.7));
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: shared, side: THREE.DoubleSide });
  const near = new THREE.Mesh(nearGeo, mat); const far = new THREE.Mesh(farGeo, mat);
  near.frustumCulled = far.frustumCulled = false; near.renderOrder = 1; far.renderOrder = 2;
  return {
    meshes: [near, far],
    build(view) {
      const list = plant(view).sort((p, q) => p.d - q.d);
      const split = (b) => b.d < (b.kind >= FALL ? 16 : 8 + 3 * b.ph);
      write(nearGeo, list.filter(split)); write(farGeo, list.filter((b) => !split(b)));
      return list.length;
    },
    dispose() { nearGeo.dispose(); farGeo.dispose(); mat.dispose(); },
  };
}
