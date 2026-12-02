// The lens and the film: the scene (multisampled 8-bit, packed tone-compressed colour) → bloom of what really is
// bright → one pass that is the lens and the film: falloff, the sun's veiling glare, the mist the type stands in,
// the AgX curve, a restrained grade, grain. A 24 mm at f/8 holds the whole field sharp, so there is no blur pass.
import * as THREE from 'three';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const UNPACK = /* glsl */`vec3 unpack(vec3 c) { c *= c; return c / max(1e-3, 1.0 - max(c.r, max(c.g, c.b))); }`;

// First bloom level: a quarter of the frame, highlights only.
const GLOW = /* glsl */`
uniform sampler2D tScene; uniform vec2 uTexel; uniform float uKnee;
varying vec2 vUv;
${UNPACK}
void main() {
  vec3 c = vec3(0.0);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) c += unpack(texture2D(tScene, vUv + uTexel * (vec2(float(i), float(j)) * 2.0 - 1.0)).rgb);
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b)); c *= smoothstep(uKnee * 0.6, uKnee * 1.8, l);
  gl_FragColor = vec4(min(c, vec3(40.0)), 1.0);
}`;
const DOWN = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4((texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb) * 0.25, 1.0);
}`;
const UP = /* glsl */`
uniform sampler2D tSrc; uniform sampler2D tAdd; uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = (texture2D(tSrc, vUv + uTexel * vec2(-0.5, -0.5)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.5, -0.5)).rgb
    + texture2D(tSrc, vUv + uTexel * vec2(-0.5, 0.5)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.5, 0.5)).rgb) * 0.25;
  gl_FragColor = vec4(c + texture2D(tAdd, vUv).rgb, 1.0);
}`;

const FINAL = /* glsl */`
#include <common>
#include <tonemapping_pars_fragment>
uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tMask;
uniform float uExposure; uniform float uBloom; uniform vec2 uRes; uniform float uFrameNo; uniform float uGrain; uniform vec3 uGlare;
uniform vec4 uMaskMap; uniform vec3 uVeil; uniform float uHorizon;
varying vec2 vUv;
${UNPACK}
float hash(vec2 p) {
  uvec2 q = uvec2(p) * uvec2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  return float(n) * (1.0 / 4294967295.0);
}
void main() {
  vec3 c = unpack(texture2D(tScene, vUv).rgb);
  #ifdef BLOOM
    c += texture2D(tBloom, vUv).rgb * uBloom;
  #endif
  // The type stands in the morning's haze: under the headline's lines the mist hangs a little thicker over the
  // wood and the far treeline, so dark letters keep their contrast where they cross them. Not on the field: the
  // mist lies above the horizon there. (CSS px, y down → the mask's texels.)
  vec2 css = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  float quiet = (1.0 - texture2D(tMask, css * uMaskMap.xy + uMaskMap.zw).r) * smoothstep(uHorizon - 0.03, uHorizon + 0.04, vUv.y);
  c = mix(c, uVeil, quiet * 0.2 * smoothstep(uVeil.g * 0.9, uVeil.g * 0.2, dot(c, vec3(0.2126, 0.7152, 0.0722))));
  // natural falloff toward the corners, applied to scene light as a lens does it
  vec2 q = (vUv - 0.5) * vec2(uRes.x / max(uRes.x, uRes.y), uRes.y / max(uRes.x, uRes.y)); float r2 = dot(q, q);
  c *= 1.0 / pow(1.0 + r2 * 0.9, 2.0);
  // Veiling glare: the hazy sun near the frame lifts the shadows on its side, warm.
  c += vec3(1.0, 0.86, 0.68) * uGlare.z * exp(-1.8 * length((vUv - uGlare.xy) * vec2(uRes.x / uRes.y, 1.0)));
  c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.2), 0.0);
  c = AgXToneMapping(c * uExposure);
  // Grade, on display light: a touch more contrast than the flat AgX base, cool shadows under warm lights.
  c = pow(max(c, 0.0), vec3(1.14));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c += vec3(-0.002, 0.0, 0.009) * (1.0 - smoothstep(0.0, 0.35, l));
  c *= mix(vec3(1.0), vec3(1.02, 1.0, 0.97), smoothstep(0.1, 0.7, l));
  c = clamp(max(c, l * 0.06), 0.0, 1.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // Grain: fine, strongest in the mid-tones; it is also the dither that keeps the haze from banding.
  vec2 gp = gl_FragCoord.xy + vec2(uFrameNo * 37.0, uFrameNo * 17.0);
  float g = hash(gp) + hash(gp + 91.7) - 1.0;
  c += g * (0.010 + 0.02 * (1.0 - abs(2.0 * l - 1.0))) * uGrain;
  gl_FragColor = vec4(c, 1.0);
}`;

export function createPost(renderer, { low }) {
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(tri, null); quad.frustumCulled = false;
  const mk = (frag, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false });
  const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const scene = new THREE.WebGLRenderTarget(4, 4, { ...opts, type: THREE.UnsignedByteType, depthBuffer: true, samples: low ? 2 : 4 });
  const LEVELS = low ? 0 : 4;
  const downs = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, opts));
  const ups = Array.from({ length: Math.max(0, LEVELS - 1) }, () => new THREE.WebGLRenderTarget(4, 4, opts));

  // Where the type lies, as a small feathered field rebuilt on layout (255: open scene, 0: under a line of type).
  const maskTex = new THREE.DataTexture(new Uint8Array(4).fill(255), 2, 2, THREE.RedFormat, THREE.UnsignedByteType);
  maskTex.minFilter = maskTex.magFilter = THREE.LinearFilter; maskTex.unpackAlignment = 1; maskTex.needsUpdate = true;

  const glow = mk(GLOW, { tScene: { value: scene.texture }, uTexel: { value: new THREE.Vector2() }, uKnee: { value: 6 } });
  const down = mk(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const up = mk(UP, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const fin = mk(FINAL, {
    tScene: { value: scene.texture }, tBloom: { value: null }, tMask: { value: maskTex }, uMaskMap: { value: new THREE.Vector4(1, 1, 0, 0) }, uVeil: { value: new THREE.Vector3(3.0, 3.05, 3.12) }, uHorizon: { value: 0.46 },
    uExposure: { value: 0.37 }, uBloom: { value: 0.1 }, uGlare: { value: new THREE.Vector3(0, 1, 0) },
    uRes: { value: new THREE.Vector2(1, 1) }, uFrameNo: { value: 0 }, uGrain: { value: 1 }, toneMappingExposure: { value: 1 },
  }, low ? {} : { BLOOM: 1 });
  const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quad, cam); };
  let W = 1; let H = 1;

  return {
    // w, h: render pixels; cw, ch: the hero's CSS size. fill: canvas pixels per device pixel.
    setSize(w, h, cw, ch, fill = 1) {
      W = cw; H = ch;
      scene.setSize(w, h);
      let bw = w >> 1; let bh = h >> 1;
      for (let i = 0; i < LEVELS; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); downs[i].setSize(bw, bh); if (i < LEVELS - 1) ups[i].setSize(bw, bh); }
      glow.uniforms.uTexel.value.set(1 / w, 1 / h);
      fin.uniforms.uRes.value.set(cw, ch);
      fin.uniforms.uGrain.value = Math.min(1, Math.max(0.35, fill * 1.6));
    },
    // rects: the lines of type in CSS px.
    mask(rects) {
      const s = 8; const w = Math.ceil(W / s) + 1; const h = Math.ceil(H / s) + 1; const data = new Uint8Array(w * h).fill(255);
      if (rects.length) for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          let sd = 1e9; const x = i * s; const y = j * s;
          for (const r of rects) {
            const dx = Math.max(r.l - x, x - r.r); const dy = Math.max(r.t - y, y - r.b);
            sd = Math.min(sd, Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0));
          }
          const t = Math.min(1, Math.max(0, (sd + 12) / 90));
          data[j * w + i] = Math.round(255 * t * t * (3 - 2 * t));
        }
      }
      maskTex.dispose();
      maskTex.image = { data, width: w, height: h }; maskTex.needsUpdate = true;
      fin.uniforms.uMaskMap.value.set(1 / (s * w), 1 / (s * h), 0.5 / w, 0.5 / h);
    },
    compile(world, camera) {
      if (!renderer.extensions.has('KHR_parallel_shader_compile')) return Promise.resolve();
      renderer.setRenderTarget(scene);
      const all = [renderer.compileAsync(world, camera)];
      for (const m of [glow, down, up, fin]) { quad.material = m; all.push(renderer.compileAsync(quad, cam)); }
      renderer.setRenderTarget(null);
      return Promise.all(all);
    },
    // the sun's place in the frame (uv, y up) and how much it veils
    setSun(u, v, k) { fin.uniforms.uGlare.value.set(u, v, k); },
    // where the horizon crosses the frame (uv, y up)
    setHorizon(v) { fin.uniforms.uHorizon.value = v; },
    render(world, camera, frameNo) {
      renderer.setRenderTarget(scene); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(world, camera);
      if (LEVELS) {
        pass(glow, downs[0]);
        let src = downs[0];
        for (let i = 1; i < LEVELS; i++) { down.uniforms.tSrc.value = src.texture; down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height); pass(down, downs[i]); src = downs[i]; }
        for (let i = LEVELS - 2; i >= 0; i--) {
          up.uniforms.tSrc.value = src.texture; up.uniforms.tAdd.value = downs[i].texture; up.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
          pass(up, ups[i]); src = ups[i];
        }
        fin.uniforms.tBloom.value = src.texture;
      }
      fin.uniforms.uFrameNo.value = frameNo % 1024;
      pass(fin, null);
    },
    dispose() { [scene, ...downs, ...ups, maskTex].forEach((t) => t.dispose()); [glow, down, up, fin].forEach((m) => m.dispose()); tri.dispose(); },
  };
}
