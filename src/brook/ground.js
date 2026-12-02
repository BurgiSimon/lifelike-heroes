// The ground: the litter between the stems (a photographed texture, deep in the sward's shade), wet mud and moss on
// the banks, and from FAR.from out the panorama's own field, as the lens sees it there. Laid as a grid fitted to the
// view: rows closer together near the lens, columns spreading with depth, so every one is about as many pixels.
import * as THREE from 'three';
import { ground } from './terrain.js';
import { LIGHT } from './glsl.js';

const VERT = /* glsl */`
attribute float aWet;
varying vec3 vPos; varying vec3 vN; varying float vWet;
void main() { vPos = position; vN = normal; vWet = aWet; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

const FRAG = /* glsl */`
${LIGHT}
uniform sampler2D uLitter; uniform sampler2D uBank;
varying vec3 vPos; varying vec3 vN; varying float vWet;
void main() {
  vec3 n = normalize(vN);
  vec3 V = cameraPosition - vPos; float dist = length(V); V /= dist;
  // Two scales and a slow tint, so no tile shows as a grid.
  vec3 lit = texture2D(uLitter, vPos.xz * 0.8).rgb * (0.6 + 0.8 * texture2D(uLitter, vPos.xz * 0.11 + 0.4).g);
  vec3 mud = texture2D(uBank, vPos.xz * 0.9).rgb * (0.7 + 0.6 * texture2D(uBank, vPos.xz * 0.15 + 0.2).r);
  float bank = 1.0 - smoothstep(0.05, 0.45, vWet);
  float soaked = 1.0 - smoothstep(0.0, 0.12, vPos.y - WATER);        // the last hand's breadth above the water is wet through
  vec3 a = mix(lit * vec3(0.55, 0.62, 0.40), mud * vec3(0.55, 0.6, 0.45), bank) * mix(1.0, 0.5, soaked);
  // Under the sward hardly any sun and little sky reaches the floor; the bank's short turf lies open to both.
  float open = mix(0.16, 0.55, bank);
  vec3 col = a * (skyLight(n) * mix(0.2, 0.9, open) + uSunCol * max(dot(n, uSun), 0.0) * open * 0.8);
  // wet mud mirrors a little of the sky at a glance
  float fr = 0.02 + 0.5 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  col += plate(reflect(-V, n), 5.0) * fr * soaked * 0.035;
  float farT = farK(dist);
  col = air(col, vPos);
  if (farT > 0.0) col = mix(col, beyond(-V), farT);
  gl_FragColor = vec4(pack(col), 1.0);
}`;

// tanH: the widest half-frame any view of the hero takes (at unit distance), so the ground always runs past the edges.
export function createGround(shared, { litter, bank }, { tanH = 1.3, near = 0.4, far = 320, rows = 230, cols = 220 } = {}) {
  const pos = []; const wet = []; const idx = [];
  for (let j = 0; j <= rows; j++) {
    const d = near * (far / near) ** (j / rows);
    const half = tanH * d + 3;
    for (let i = 0; i <= cols; i++) {
      const x = (i / cols * 2 - 1) * half; const z = -d; const g = ground(x, z);
      pos.push(x, g.y, z); wet.push(g.wet);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i; const b = a + cols + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aWet', new THREE.Float32BufferAttribute(wet, 1));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared, uLitter: { value: litter }, uBank: { value: bank } } });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 5;
  return { mesh, dispose() { geo.dispose(); mat.dispose(); } };
}
