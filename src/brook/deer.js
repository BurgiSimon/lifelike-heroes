// Two roe deer grazing on the far meadow, as the lens sees them at thirty and forty metres with the sun behind
// them: silhouettes a couple of dozen pixels tall, dark, a rim of light along the back where the sun comes through
// the fur, misted by the air between. Each is one upright card turned to the lens, its outline worked out per pixel
// as a signed distance (body, neck, head, ears, four legs, a tail), so the head can go down to graze and come up.
// A deer grazes for a while, lifts its head and looks about, and grazes again; a boat set down, or a hand moving
// fast through the water, has them both look up at once.
import * as THREE from 'three';
import { LIGHT } from './glsl.js';
import { ground } from './terrain.js';

// [x, z (m), which way it faces (+1: to the right), size, its own seed]
export const HERD = [[-14.2, -34, 1, 1.0, 0.31], [12.6, -27, -1, 0.94, 0.77]];
const TALL = 1.35; const WIDE = 1.5;   // m of card: a roe deer stands about 0.75 m at the shoulder

const VERT = /* glsl */`
uniform vec3 uRoot; uniform float uSize;
varying vec2 vLocal; varying vec3 vPos;
void main() {
  // an upright card turned to the lens about its own vertical
  vec3 toCam = cameraPosition - uRoot; vec3 side = normalize(vec3(toCam.z, 0.0, -toCam.x));
  vec2 q = vec2((position.x - 0.5) * ${WIDE.toFixed(2)}, position.y * ${TALL.toFixed(2)}) * uSize;
  vec3 p = uRoot + side * q.x + vec3(0.0, q.y - 0.04, 0.0);
  vLocal = q / uSize; vPos = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */`
${LIGHT}
uniform float uFace; uniform float uHead; uniform float uSeed;
varying vec2 vLocal; varying vec3 vPos;
float sdCap(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a; vec2 ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
float sdEll(vec2 p, vec2 c, vec2 r, float ang) {
  p -= c; float cs = cos(ang); float sn = sin(ang); p = vec2(cs * p.x + sn * p.y, -sn * p.x + cs * p.y);
  float k0 = length(p / r); float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-5);
}
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
// The deer in profile, facing −x, in metres from the ground under its middle. up: 1 head raised, 0 grazing.
float deer(vec2 p, float up) {
  float d = sdEll(p, vec2(0.02, 0.64), vec2(0.37, 0.15), -0.04);                       // the body, the rump a little higher
  d = smin(d, sdEll(p, vec2(0.25, 0.67), vec2(0.15, 0.15), 0.0), 0.06);                // haunch
  d = smin(d, sdEll(p, vec2(-0.24, 0.66), vec2(0.13, 0.15), 0.0), 0.05);               // shoulder
  vec2 neck0 = vec2(-0.3, 0.72);
  vec2 head = mix(vec2(-0.56, 0.1), vec2(-0.52, 0.99), up);
  d = smin(d, sdCap(p, neck0, head + vec2(0.04, -0.02), 0.088, 0.05), 0.05);
  float hang = mix(-1.25, -0.35, up);                                                   // the head's tilt: down to the grass, or level
  d = smin(d, sdEll(p, head + vec2(-0.05, 0.0), vec2(0.1, 0.048), hang), 0.03);
  // the ears stand from the back of the head, and flick now and then
  vec2 ear = head + mix(vec2(0.06, 0.0), vec2(0.04, 0.03), up);
  float flick = 0.15 * sin(uTime * 7.0 + uSeed * 40.0) * step(0.93, fract(uTime * 0.13 + uSeed));
  d = smin(d, sdEll(p, ear + vec2(0.0, 0.04), vec2(0.022, 0.048), 0.3 + flick), 0.012);
  d = smin(d, sdEll(p, ear + vec2(0.032, 0.03), vec2(0.02, 0.046), 0.7 + flick), 0.012);
  // legs: thighs into thin shanks; one fore leg a little forward
  d = smin(d, sdCap(p, vec2(-0.25, 0.58), vec2(-0.3, 0.0), 0.05, 0.016), 0.03);
  d = smin(d, sdCap(p, vec2(-0.17, 0.58), vec2(-0.15, 0.0), 0.045, 0.015), 0.03);
  d = smin(d, sdCap(p, vec2(0.24, 0.6), vec2(0.31, 0.3), 0.08, 0.03), 0.03);
  d = min(d, sdCap(p, vec2(0.31, 0.3), vec2(0.27, 0.0), 0.025, 0.015));
  d = smin(d, sdCap(p, vec2(0.32, 0.6), vec2(0.4, 0.3), 0.07, 0.028), 0.03);
  d = min(d, sdCap(p, vec2(0.4, 0.3), vec2(0.36, 0.0), 0.023, 0.014));
  return d;
}
void main() {
  vec2 p = vLocal * vec2(-uFace, 1.0);
  float d = deer(p, uHead);
  float px = fwidth(d) * 0.8 + 1e-4;
  float a = 1.0 - smoothstep(-px, px, d);
  if (a < 0.02) discard;
  // the coat, against the light: a dark warm grey-brown, lifted a little by the sky; and a rim of sun through the
  // fur along the edges that face it
  vec2 g = normalize(vec2(deer(p + vec2(0.01, 0.0), uHead) - d, deer(p + vec2(0.0, 0.01), uHead) - d) + 1e-6);
  vec2 sun2 = normalize(vec2(-uSun.x * -uFace, uSun.y));   // the sun's way across the card, in the deer's own frame
  float rim = (1.0 - smoothstep(0.0, 0.035, -d)) * max(dot(g, sun2), 0.0);
  vec3 coat = vec3(0.10, 0.065, 0.04);
  vec3 col = coat * skyLight(vec3(0.0, 0.3, 1.0)) * 0.55 + uSunCol * rim * vec3(0.9, 0.6, 0.35) * 0.55;
  gl_FragColor = vec4(pack(air(col, vPos)), a);
}`;

export function createDeer(shared) {
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1); geo.translate(0.5, 0.5, 0);
  const herd = HERD.map(([x, z, face, size, seed]) => {
    const u = { ...shared, uRoot: { value: new THREE.Vector3(x, ground(x, z).y, z) }, uSize: { value: size }, uFace: { value: face }, uHead: { value: 0 }, uSeed: { value: seed } };
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: false, alphaToCoverage: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 6;
    return { mesh, u, seed, up: seed > 0.5 ? 1 : 0, want: seed > 0.5 ? 1 : 0, until: 2 + 6 * seed, alert: 0 };   // not in step with each other
  });
  return {
    meshes: herd.map((h) => h.mesh),
    // Each grazes and looks up by turns of its own; alerted (a boat set down), both look up at once and stay up a
    // while. still: the settled pose of the still picture.
    step(dt, now, still) {
      for (const h of herd) {
        if (still) { h.up = h.seed > 0.5 ? 1 : 0; h.u.uHead.value = h.up; continue; }
        if (now > h.until) { const grazing = h.want > 0.5; h.want = grazing ? 0 : 1; h.until = now + (grazing ? 7 + 9 * Math.random() : 2.5 + 3 * Math.random()); }
        const want = now < h.alert ? 1 : h.want;
        h.up += (want - h.up) * (1 - Math.exp(-dt / (want > h.up ? 0.35 : 0.8)));
        h.u.uHead.value = h.up;
      }
    },
    alert(now) { for (const h of herd) { h.alert = now + 3 + 2 * h.seed; h.until = Math.max(h.until, h.alert + 1); } },
    dispose() { geo.dispose(); herd.forEach((h) => h.mesh.material.dispose()); },
  };
}
