// The brook's surface: a ribbon laid along the course at the water's level, a little wider than the water so the
// banks cut its edge where they rise out of it. Per fragment: the ripples (carried downstream at the speed of the
// current there, fastest mid-stream, with standing wrinkles over the shallows and the wind's fine ones), the sky and
// the wood mirrored in them (the panorama, looked up by direction), the near bank's dark reflection along the edges,
// the pebbles on the bed seen through a hand's depth of water, the sun's glitter, the rings a finger or a boat
// leaves, and the boats' own reflections.
import * as THREE from 'three';
import { at, profile, field, LENGTH } from './terrain.js';
import { LIGHT } from './glsl.js';
import { BROOK, WATER } from './config.js';

export const RINGS = 24; export const BOATS = 10;
const f = (v) => (Number.isInteger(v) ? `${v}.0` : `${v}`);

const VERT = /* glsl */`
attribute vec4 aFlow;     // s along the course (m), t across (m, + right of the flow), half-width (m), depth to the bed (m)
attribute vec2 aDir;      // the way the water runs here, in xz
varying vec3 vPos; varying vec4 vFlow; varying vec2 vDir;
void main() { vPos = position; vFlow = aFlow; vDir = aDir; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

const FRAG = /* glsl */`
${LIGHT}
uniform sampler2D uBed; uniform float uFlowT; uniform float uFlow; uniform float uWind;
uniform vec4 uRings[${RINGS}];     // x, z, age (s), strength
uniform vec4 uBoats[${BOATS}];     // x, z, heading (rad), 1 while afloat (less as it soaks)
varying vec3 vPos; varying vec4 vFlow; varying vec2 vDir;

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// value noise with its gradient
vec3 noised(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f); vec2 du = 6.0 * f * (1.0 - f);
  float a = h21(i); float b = h21(i + vec2(1.0, 0.0)); float c = h21(i + vec2(0.0, 1.0)); float d = h21(i + vec2(1.0, 1.0));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
}
// Slope of the moving surface at (s, t), in (along, across): eddies boiled up from the bed and carried off at speed v.
vec2 run(vec2 st, float v, float shallow) {
  vec2 g = vec2(0.0);
  // two phases of the same pattern, each carried for PERIOD then let go while the other takes over, so the shear
  // between fast and slow water never tears it
  const float PERIOD = 2.6;
  for (int k = 0; k < 2; k++) {
    float ph = fract(uFlowT / PERIOD + float(k) * 0.5); float wgt = 1.0 - abs(2.0 * ph - 1.0);
    vec2 q = st - vec2(v * ph * PERIOD, 0.0) + float(k) * vec2(17.3, 5.1);
    g += wgt * (noised(q * vec2(1.3, 2.2)).yz * vec2(1.3, 2.2) * 0.03 + noised(q * vec2(3.2, 4.6) + 3.0).yz * vec2(3.2, 4.6) * 0.012 + noised(q * vec2(9.0, 11.0) + 9.0).yz * vec2(9.0, 11.0) * 0.0035);
  }
  // over the shallows the water stands in rows of little waves that do not move
  float rows = sin(st.x * 9.0 + 2.0 * sin(st.y * 3.0 + st.x * 0.7)) * (0.6 + 0.4 * sin(uFlowT * 7.0 + st.x * 3.0));
  g.x += rows * 0.025 * shallow;
  return g;
}

void main() {
  vec3 V = cameraPosition - vPos; float dist = length(V); V /= dist;
  float s = vFlow.x; float t = vFlow.y; float hw = vFlow.z; float depth = max(vFlow.w, 0.0);
  vec2 along = normalize(vDir); vec2 across = vec2(-along.y, along.x);     // world xz
  float u = clamp(t / hw, -1.2, 1.2);
  float v = uFlow * ${f(BROOK.flow)} * max(0.05, 1.0 - 0.85 * u * u);
  float shallow = smoothstep(0.16, 0.04, depth) * step(0.0, depth);
  // over the stones at the edge the water is a film, darkened and gleaming, the stones' tops just breaking it
  vec2 g = run(vec2(s, t), v, shallow) * (0.6 + 0.6 * smoothstep(0.0, 0.8, v / ${f(BROOK.flow)}));
  // the wind wrinkles the open water, finer and quicker than the current's eddies
  vec2 wd = vec2(0.97, -0.25);
  vec3 wn = noised(vPos.xz * vec2(9.0, 9.0) * mat2(wd.x, -wd.y, wd.y, wd.x) - vec2(uTime * 2.2, 0.0));
  vec2 gw = wn.yz * 9.0 * 0.0012 * min(uWind, 2.0);
  vec2 slope = along * g.x + across * g.y + gw;   // world xz
  // rings: a finger trailed in the water, a boat set down. They ride the current (their centres move on the CPU).
  for (int i = 0; i < ${RINGS}; i++) {
    vec4 r = uRings[i]; if (r.w <= 0.0) continue;
    vec2 d = vPos.xz - r.xy; float l = length(d) + 1e-4;
    float front = 0.03 + 0.32 * r.z; float k = 34.0;
    float env = exp(-pow((l - front) / (0.05 + 0.12 * r.z), 2.0)) * exp(-r.z * 1.1) * r.w;
    slope += d / l * cos((l - front) * k) * env * 0.09;
  }
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  // dist blurs the eddies out: far off the stream is a mirror wrinkled only by what a pixel can still see
  N = normalize(mix(N, vec3(0.0, 1.0, 0.0), smoothstep(14.0, 70.0, dist) * 0.7));

  // ---- the mirror
  vec3 R = reflect(-V, N); R.y = max(R.y, 0.004);
  float rough = 1.0 + 1.5 * clamp(length(slope) * 8.0, 0.0, 1.0);
  vec3 refl = plate(R, rough);
  // the near bank: a reflected ray that crosses the edge before it has climbed past the bank and its grass sees them
  float rl = dot(R.xz, across); float side = sign(rl);
  float reach = (side * hw - t) / max(abs(rl), 1e-3);
  float climb = R.y * reach; float bankH = 0.45 + 0.35 * (0.5 + 0.5 * sin(s * 2.1 + side * 1.7) * sin(s * 0.7));
  float hidden = smoothstep(bankH * 1.25, bankH * 0.75, climb) * smoothstep(14.0, 5.0, reach);
  vec3 bankCol = mix(vec3(0.05, 0.075, 0.03), vec3(0.08, 0.10, 0.05), 0.5 + 0.5 * sin(s * 3.1 + side)) * (skyLight(vec3(0.0, 1.0, 0.0)) * 0.6 + uSunCol * 0.3);
  refl = mix(refl, bankCol, hidden);
  // the boats, mirrored: a reflected ray that passes through a hull (or the folded sail above it) shows its paper
  for (int i = 0; i < ${BOATS}; i++) {
    vec4 b = uBoats[i]; if (b.w <= 0.0) continue;
    vec2 hd = vec2(cos(b.z), sin(b.z));
    for (int k = 0; k < 2; k++) {
      float y = k == 0 ? 0.028 : 0.07; float hl = k == 0 ? 0.105 : 0.05; float hw = k == 0 ? 0.03 : 0.011;
      vec2 q = vPos.xz + R.xz * ((y * b.w) / R.y) - b.xy;
      vec2 lq = vec2(dot(q, hd), dot(q, vec2(-hd.y, hd.x)));
      float inside = 1.0 - smoothstep(0.7, 1.0, length(lq / vec2(hl, hw + (k == 0 ? 0.014 * (1.0 - abs(lq.x) / hl) : 0.0))));
      vec3 paper = vec3(0.78, 0.76, 0.70) * (skyLight(vec3(0.0, 1.0, 0.0)) * 0.75 + uSunCol * 0.5) * mix(0.55, 1.0, b.w);
      refl = mix(refl, paper, inside * (k == 0 ? 1.0 : 0.85));
    }
  }

  // ---- through the water to the bed
  vec3 T = refract(-V, N, 1.0 / 1.333);
  float path = depth / max(-T.y, 0.15);
  vec2 bp = vPos.xz + T.xz * path;
  vec3 bed = texture2D(uBed, bp * 0.7).rgb * (0.6 + 0.6 * texture2D(uBed, bp * 0.09 + 0.3).g) * vec3(0.78, 0.74, 0.58);
  // the sun reaches the bed through the same ripples: a soft net of caustics, faint in the haze
  float caus = 0.55 + 1.1 * pow(abs(sin(bp.x * 7.0 + slope.x * 40.0 + uFlowT * 0.9) * sin(bp.y * 6.0 + slope.y * 40.0 - uFlowT * 0.7)), 1.5);
  float sunPath = depth / max(uSun.y, 0.2);
  vec3 bedLit = bed * (skyLight(vec3(0.0, 1.0, 0.0)) * 0.75 + uSunCol * uSun.y * caus * exp(-vec3(1.4, 0.6, 0.7) * sunPath));
  // a meadow brook carries a little peat: red goes first, and what it carries scatters a green-brown haze into it
  vec3 absorb = vec3(1.3, 0.55, 0.8);
  vec3 lost = exp(-absorb * (path + 0.1));
  vec3 inWater = vec3(0.06, 0.085, 0.045) * (skyLight(vec3(0.0, 1.0, 0.0)) * 0.6 + uSunCol * 0.25);
  vec3 under = (bedLit * lost + inWater * (1.0 - lost)) * mix(1.0, 0.6, shallow);

  float cosV = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
  vec3 col = mix(under, refl, F);
  // the sun's glitter: the ripples that tilt just so toward it and the lens
  vec3 H = normalize(uSun + V);
  float glint = pow(max(dot(N, H), 0.0), 900.0) * 60.0 + pow(max(dot(N, H), 0.0), 120.0) * 0.6;
  col += uSunCol * glint * F * 8.0 * (1.0 - hidden);
  // a dark line where the water meets the bank, and a wet sheen just inside it
  float edge = smoothstep(0.0, 0.03, depth);
  col *= mix(0.55, 1.0, edge);

  gl_FragColor = vec4(pack(air(col, vPos)), 1.0);   // the far reaches stay water: a bright thread into the mist
}`;

export function createWater(shared, bed) {
  const pos = []; const flow = []; const dir = []; const idx = [];
  const ACROSS = 10; let rows = 0;
  for (let s = 0; s <= LENGTH;) {
    const c = at(s); const wide = c.half + 0.45;
    for (let k = 0; k <= ACROSS; k++) {
      const t = (k / ACROSS * 2 - 1) * wide;
      const x = c.x - c.tz * t; const z = c.z + c.tx * t;
      pos.push(x, WATER, z); flow.push(s, t, c.half, WATER - profile(s, t, field(x, z))); dir.push(c.tx, c.tz);
    }
    rows++;
    s += s < 30 ? 0.3 : s < 80 ? 0.8 : 2;
  }
  for (let j = 0; j < rows - 1; j++) for (let k = 0; k < ACROSS; k++) { const a = j * (ACROSS + 1) + k; const b = a + ACROSS + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4)); geo.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 2));
  geo.setIndex(idx);
  const uniforms = {
    ...shared, uBed: { value: bed }, uFlow: { value: 1 },
    uRings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4()) },
    uBoats: { value: Array.from({ length: BOATS }, () => new THREE.Vector4()) },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 4;
  return { mesh, uniforms, dispose() { geo.dispose(); mat.dispose(); } };
}
