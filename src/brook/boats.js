// The paper boats as the lens sees them: the classic folded boat (a hull of two sloping sides, pointed at both
// ends, and the two flaps of the sail standing up from its middle), instanced, drawn in the scene's light. Paper
// is thin: with the sun ahead of the lens a boat glows through. The waterline darkens as it soaks; a boat going under
// settles, lists and fills. The water cuts its hull where it floats (the depth test does that), and the brook's own
// shader draws its reflection.
import * as THREE from 'three';
import { LIGHT } from './glsl.js';
import { WATER } from './config.js';
import { BOATS } from './water.js';

// m. x along the boat, y up, z across.
const L = 0.12; const Wd = 0.036; const Hh = 0.046; const K = 0.07; const SAIL = 0.108;   // folded from a sheet of A4
function hull() {
  const tri = [];
  const bow = [L, Hh, 0]; const stern = [-L, Hh, 0]; const keelF = [K, 0, 0]; const keelA = [-K, 0, 0];
  for (const s of [1, -1]) {
    const mid = [0, Hh, Wd * s];
    // each side: a sloping panel from the keel up to the gunwale
    tri.push([keelA, keelF, mid], [keelF, bow, mid], [keelA, mid, stern]);
    // the sail: a flap from the gunwale's middle up to the peak
    const a = [-0.064, Hh, 0.005 * s]; const b = [0.064, Hh, 0.005 * s]; const peak = [0, SAIL, 0.0015 * s];
    tri.push([a, b, peak]);
  }
  // the ends below the gunwale
  tri.push([keelF, bow, [K, 0, 0]], [keelA, stern, [-K, 0, 0]]);
  const pos = []; const nor = [];
  for (const [a, b, c] of tri) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1;
    for (const p of [a, b, c]) { pos.push(...p); nor.push(n[0] / l, n[1] / l, n[2] / l); }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

const VERT = /* glsl */`
uniform float uTime;
attribute vec4 iPose;     // x, z, heading (rad), soak 0..1
attribute vec4 iSway;     // seed, size, lodged, unused
varying vec3 vPos; varying vec3 vN; varying float vY; varying float vSoak;
void main() {
  float seed = iSway.x; float soak = iPose.w;
  // it rocks on the ripples, more when it is free than when it is caught in the leaves
  float k = mix(1.0, 0.4, iSway.z);
  float roll = k * (0.06 * sin(uTime * 2.3 + seed * 30.0) + 0.03 * sin(uTime * 3.7 + seed * 11.0)) + soak * 0.35 * (seed - 0.5);
  float pitch = k * 0.04 * sin(uTime * 1.9 + seed * 17.0) + soak * 0.25;
  vec3 p = position * iSway.y; vec3 n = normal;
  mat3 R = mat3(1.0, 0.0, 0.0, 0.0, cos(roll), sin(roll), 0.0, -sin(roll), cos(roll));
  mat3 P = mat3(cos(pitch), sin(pitch), 0.0, -sin(pitch), cos(pitch), 0.0, 0.0, 0.0, 1.0);
  float h = iPose.z; mat3 Y = mat3(cos(h), 0.0, -sin(h), 0.0, 1.0, 0.0, sin(h), 0.0, cos(h));
  p = Y * (P * (R * p)); n = Y * (P * (R * n));
  // a paper boat floats high; soaked, it settles, then goes under
  float draft = 0.006 + 0.01 * soak + 0.11 * smoothstep(0.55, 1.0, soak);
  vec3 w = vec3(iPose.x, ${WATER.toFixed(3)} - draft + 0.002 * sin(uTime * 2.9 + seed * 9.0), iPose.y) + p;
  vPos = w; vN = n; vY = position.y; vSoak = soak;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FRAG = /* glsl */`
${LIGHT}
varying vec3 vPos; varying vec3 vN; varying float vY; varying float vSoak;
void main() {
  vec3 V = normalize(cameraPosition - vPos);
  vec3 n = normalize(vN); if (dot(n, V) < 0.0) n = -n;
  // white paper; the water climbs it as it soaks, darker and greyer where it is wet
  float wet = 1.0 - smoothstep(0.004 + 0.03 * vSoak, 0.012 + 0.04 * vSoak, vY);
  vec3 alb = mix(vec3(0.80, 0.78, 0.72), vec3(0.42, 0.42, 0.40), max(wet, vSoak * 0.6));
  float ndl = dot(n, uSun);
  vec3 col = alb * (skyLight(n) * 0.9 + uSunCol * max(ndl, 0.0));
  col += alb * uSunCol * max(-ndl, 0.0) * mix(0.35, 0.6, wet);   // thin paper lets the sun through
  gl_FragColor = vec4(pack(air(col, vPos)), 1.0);
}`;

export function createBoats(shared) {
  const geo = hull();
  const pose = new THREE.InstancedBufferAttribute(new Float32Array(BOATS * 4), 4); const sway = new THREE.InstancedBufferAttribute(new Float32Array(BOATS * 4), 4);
  pose.setUsage(THREE.DynamicDrawUsage); sway.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPose', pose); geo.setAttribute('iSway', sway); geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: shared, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 3;
  return {
    mesh,
    // places: [{ x, z, heading, soak, seed, lodged }]
    sync(places) {
      const n = Math.min(BOATS, places.length);
      for (let i = 0; i < n; i++) { const p = places[i]; pose.setXYZW(i, p.x, p.z, -p.heading, p.soak); sway.setXYZW(i, p.seed, 1, p.lodged ? 1 : 0, 0); }
      pose.needsUpdate = sway.needsUpdate = true; geo.instanceCount = n;
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}
