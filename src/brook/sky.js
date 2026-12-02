// The world beyond the field: the plate (Poly Haven's Lilienstein, a summer morning over a wood's edge) on a dome
// behind everything, as the panorama saw it, with the morning mist lying on the far meadow in front of it.
import * as THREE from 'three';
import { LIGHT } from './glsl.js';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
  gl_Position = p.xyww;                      // on the far plane: only where nothing else was drawn
}`;

const FRAG = /* glsl */`
${LIGHT}
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = beyond(d);   // the panorama's land at its own distance (the flat field, the far wood, the sky), misted
  // the one smooth gradient in the 8-bit scene: dithered here, before it is quantised, so it cannot band
  float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(pack(c) + (dn - 0.5) / 255.0, 1.0);
}`;

export function createSky(shared) {
  const geo = new THREE.SphereGeometry(1, 64, 32);
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: shared, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 9;
  return { mesh, dispose() { geo.dispose(); mat.dispose(); } };
}
