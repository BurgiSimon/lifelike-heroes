// Brook hero — Lansen's home page, photographed: a meadow brook on a summer morning, from its bank. The lens is a
// 24 mm at f/8, level, 1.7 m up, facing a hazy sun 21° high just off the top left; beyond the live field lies a real
// panorama (Poly Haven's Lilienstein: a wood's edge, a far treeline, a mist on the meadow). The brook winds in from
// the bottom right and away into the haze, between drifts of Siberian iris.
// What moves by itself: the water (carried downstream, fastest mid-stream, wrinkled by the air), the grass and the
// irises in a light wind, the mist drifting off the far meadow.
// A fine pointer parts the irises and grass on springs and, over the water, trails rings that ride the current; a
// finger drawn sideways does the same. A click (or the button) sets a paper boat on the brook at the nearest
// stretch of water; it rides the current away, turns, may catch among the irises at the bank and stay. Past the cap
// the oldest soaks through and goes under. Two roe deer graze on the far meadow, and look up at the splash.
// Reduced motion: no loop; one settled frame, drawn again whenever the visitor does something.
// mount(root, options) returns { update(options), action(id), destroy() }.
import './style.css';
import * as THREE from 'three';
import { loop, governor, opening, stroke, reducedMotion, finePointer, quality, rnd, clamp, lerp } from '../shared/kit.js';
import { EYE, WATER } from './config.js';
import { ground, nearest, at as course, across, LENGTH } from './terrain.js';
import { createShared } from './glsl.js';
import { createSky } from './sky.js';
import { createGround } from './ground.js';
import { createGrass } from './grass.js';
import { createWater, RINGS, BOATS } from './water.js';
import { createBoats } from './boats.js';
import { createDeer } from './deer.js';
import { createFleet, current } from './fleet.js';
import { createField } from './field.js';
import { createPost } from './post.js';
import { createSound } from '../shared/sound.js';
import { voices } from './sound.js';

const DEFAULTS = { flow: 1, wind: 1, mist: 1, reach: 150, cap: 8, text: true, sound: false };
// What a page may offer for tweaking (the ranges tidy() holds the options to), and the actions it may trigger.
export const controls = [
  { id: 'flow', label: 'Current', min: 0, max: 2, step: 0.1, value: 1, unit: '×' },
  { id: 'wind', label: 'Wind', min: 0, max: 3, step: 0.1, value: 1, unit: '×' },
  { id: 'mist', label: 'Mist', min: 0, max: 2, step: 0.1, value: 1, unit: '×' },
  { id: 'reach', label: 'Pointer reach', min: 60, max: 280, step: 10, value: 150, unit: 'px' },
  { id: 'cap', label: 'Most boats', min: 2, max: BOATS, step: 1, value: 8 },
];
export const actions = [{ id: 'launch', label: 'Launch a boat' }];
const ASSETS = '/assets/brook/';
const STILL_T = 14;          // s of the scene's own motion a still shows
const SETTLED = 1.2;         // s after landing a boat is drawn when nothing moves: its rings a little way out
const TRAIL = 0.22;          // m of a pointer's travel over the water between two rings
const num = (v, d) => (v === null || v === '' || !Number.isFinite(+v) ? d : +v);
const tidy = (o) => ({
  flow: clamp(num(o.flow, 1), 0, 2), wind: clamp(num(o.wind, 1), 0, 3), mist: clamp(num(o.mist, 1), 0, 2),
  reach: clamp(num(o.reach, 150), 60, 280), cap: clamp(Math.round(num(o.cap, 8)), 2, BOATS),
  text: o.text !== false,   // false: the brook alone, without the headline, the button or the name
  sound: o.sound === true,  // the water and a bird; off until a page asks
});
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export default function mount(root, options = {}) {
  let cfg = tidy({ ...DEFAULTS, ...options });
  let still = reducedMotion(); let fine = finePointer();
  const low = quality() === 'low' || (quality() === 'auto' && !fine);
  const ac = new AbortController(); const { signal } = ac;
  root.classList.add('brk'); root.classList.toggle('is-still', still); root.classList.toggle('is-bare', !cfg.text);
  root.innerHTML = `
    <canvas class="brk__canvas" aria-hidden="true"></canvas>
    <p class="brk__brand"><span class="brk__mark" aria-hidden="true"></span>Lansen</p>
    <div class="brk__copy">
      <h1 class="brk__title"><span class="brk__line">Build quietly.</span> <span class="brk__line brk__line--accent">Launch <em>beautifully.</em></span></h1>
      <p class="brk__lede">The calm workspace for founders and creators turning late-night ideas into products.</p>
      <button type="button" class="brk__cue">Start Building<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 10h11M11 5.5 15.5 10 11 14.5"/></svg></button>
    </div>
    <p class="sr-only" role="status"></p>`;
  const canvas = root.querySelector('canvas'); const title = root.querySelector('h1'); const cue = root.querySelector('button');
  const lede = root.querySelector('.brk__lede'); const status = root.querySelector('[role="status"]');

  const view = { W: 0, H: 0, tanH: 0.8, tanTop: 0.5, tanBot: 0.45, hz: 0.54, ratio: 1, planted: '' };
  // The frame for this box. A wide one is a 24 mm across; a tall one keeps the brook and the wood in by looking
  // further down and up instead. The horizon sits a little above the middle, so the type has the sky.
  const place = () => {
    const W = root.clientWidth; const H = root.clientHeight;
    if (!W || !H) return false;
    const aspect = W / H;
    const hz = lerp(0.5, 0.56, smooth(0.6, 1.5, aspect));
    const tanH = clamp(aspect * 0.53, 0.4, 0.92); const tanV = tanH / aspect;
    Object.assign(view, { W, H, tanH, hz, tanTop: 2 * tanV * hz, tanBot: 2 * tanV * (1 - hz) });
    return true;
  };

  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) {
    root.classList.add('is-static'); console.info('Brook: no WebGL2, the headline stands on the still ground.');
    return { update(next = {}) { if ('text' in next) root.classList.toggle('is-bare', next.text === false); }, action() {}, destroy() { ac.abort(); root.classList.remove('brk', 'is-static', 'is-bare', 'is-still'); root.innerHTML = ''; } };
  }
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // every shader here writes its own output
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, EYE, 0); camera.updateMatrixWorld();
  const world = new THREE.Scene();
  const shared = createShared();
  const post = createPost(renderer, { low });
  const snd = createSound(voices, { room: 2.2 }); snd.set(cfg.sound);
  const fleet = createFleet();
  let parts = null; let dead = false; let lost = false; let stop = null; let regrow = 0; let queued = 0;
  let frameNo = 0; let now = 0; let wt = STILL_T; let ft = STILL_T;   // frames drawn, the visitor's clock, the wind's and the water's
  let launched = 0;
  // Rings on the water: { x, z, born, k }. They ride the current; the shader gets their age.
  const rings = [];
  const ring = (x, z, k, age = 0) => { rings.push({ x, z, born: now - age, k }); if (rings.length > RINGS) rings.shift(); };
  const ptr = { x: null, y: 0, t: 0, v: 0 };     // a fine pointer or a finger over the scene: px, ms, px/ms horizontal
  let wake = null;                               // where the pointer last left a ring on the water

  // A point of the frame where it meets the land or the water: the ray is marched out to the plate's distance.
  const hitAt = (px, py) => {
    const dx = (px / view.W * 2 - 1) * view.tanH; const dy = view.tanTop - (py / view.H) * (view.tanTop + view.tanBot);
    let prev = 0.3;
    for (let s = 0.5; s <= 60; s *= 1.04) {
      const x = dx * s; const z = -s; const y = EYE + dy * s;
      const g = ground(x, z);
      if (y < Math.max(g.y, WATER)) {
        let a = prev; let b = s;
        for (let k = 0; k < 10; k++) { const m = (a + b) / 2; const gm = ground(dx * m, -m); if (EYE + dy * m < Math.max(gm.y, WATER)) b = m; else a = m; }
        const gx = dx * b; const gz = -b; const gg = ground(gx, gz);
        return { x: gx, z: gz, d: b, water: gg.y < WATER + 0.005 };
      }
      prev = s;
    }
    return null;
  };
  // The stretch of water nearest a point of the frame: every sample of the course, seen through the lens.
  const v3 = new THREE.Vector3();
  const nearestWater = (px, py) => {
    let best = Infinity; let bs = 0;
    for (let s = 1; s < Math.min(LENGTH, 90); s += 0.5) {
      const c = course(s); v3.set(c.x, WATER, c.z).project(camera);
      if (v3.z > 1) continue;
      const sx = (v3.x * 0.5 + 0.5) * view.W; const sy = (0.5 - v3.y * 0.5) * view.H;
      if (sy > view.H * 1.02 || sx < -20 || sx > view.W + 20) continue;
      const d = Math.hypot(sx - px, (sy - py) * 1.6); if (d < best) { best = d; bs = s; }
    }
    return bs;
  };

  const count = () => fleet.boats.filter((b) => !b.gone).length;
  const launch = (s, t) => {
    if (!parts || lost || !view.W) return;   // nothing on screen to act on: still loading, or the static fallback
    const b = fleet.launch(s, t, still ? now - SETTLED : now);
    const p = across(b.s, b.t);
    for (let k = 0; k < 3; k++) ring(p.x, p.z, 1 - k * 0.25, (still ? SETTLED : 0) + k * 0.18);
    if (still) { b.s += current(b.s, b.t, cfg.flow) * SETTLED * 0.6; }
    const sunk = fleet.trim(cfg.cap, now);
    if (still) for (const x of sunk) fleet.boats.splice(fleet.boats.indexOf(x), 1);
    launched++;
    status.textContent = `Boat ${launched} launched; ${count()} on the water.`;
    const sp = new THREE.Vector3(p.x, WATER, p.z).project(camera);
    snd.play('launch', sp.x, clamp(b.s / 30, 0, 1));
    if (!still) parts.deer.alert(now);   // the splash carries: the deer on the far meadow look up
    once();
  };
  const launchAt = (px, py) => {
    const hit = hitAt(px, py);
    if (hit?.water) { const n = nearest(hit.x, hit.z, 3); if (n) { launch(n.s, n.t); return; } }
    const s = nearestWater(px, py); const c = course(s);
    launch(s, (rnd(launched * 7 + 3) - 0.5) * c.half * 0.9);
  };
  // The button's spots: a new one each time, the same ones on every load, on the near reaches where a boat shows.
  const launchSeeded = () => { const s = 3.5 + 9 * rnd(launched * 13 + 5); launch(s, (rnd(launched * 13 + 6) - 0.5) * course(s).half * 0.9); };

  const draw = () => {
    queued = 0;
    if (!parts || dead || lost || !view.W) return;
    shared.uTime.value = wt; shared.uFlowT.value = ft; shared.uWind.value = still ? Math.min(cfg.wind, 0.3) : cfg.wind; shared.uMist.value = cfg.mist;
    parts.water.uniforms.uFlow.value = cfg.flow;
    // the boats, and the rings on the water (oldest first, the newest last in the array)
    const places = fleet.boats.map((b) => ({ ...fleet.place(b, now), seed: b.seed, lodged: b.lodged }));
    parts.boats.sync(places);
    parts.water.uniforms.uBoats.value.forEach((v, i) => { const p = places[i]; if (p) v.set(p.x, p.z, p.heading, 1 - p.soak); else v.set(0, 0, 0, 0); });
    parts.water.uniforms.uRings.value.forEach((v, i) => { const r = rings[i]; if (r) v.set(r.x, r.z, now - r.born, r.k); else v.set(0, 0, 0, 0); });
    post.render(world, camera, still ? 0 : frameNo++);
  };
  // Without a loop (reduced motion, or before it starts) a change asks for one frame; several in a row share it.
  const once = () => { if ((still || !stop) && !queued) queued = requestAnimationFrame(draw); };

  const depthY = (p) => (view.hz + (1.03 - view.hz) * p) * view.H;
  const layout = () => {
    if (!place() || lost) return;
    const { W, H, tanH } = view; const n = 0.1;
    camera.projectionMatrix.makePerspective(-tanH * n, tanH * n, view.tanTop * n, -view.tanBot * n, n, 2000);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const pw = Math.max(2, Math.round(W * view.ratio)); const ph = Math.max(2, Math.round(H * view.ratio));
    renderer.setPixelRatio(1); renderer.setSize(pw, ph, false);
    post.setSize(pw, ph, W, H, view.ratio / (devicePixelRatio || 1));
    shared.uPx.value = 2 * tanH / pw; shared.uHz.value.set(view.hz, 1.03);
    measure();
    // The sun's place in the frame (uv, y up), for its glare.
    const sun = new THREE.Vector3(...shared.uSun.value.toArray()).multiplyScalar(100).add(camera.position).project(camera);
    post.setSun(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5, 0.14); post.setHorizon(1 - view.hz);
    if (!parts) return;
    // Replant only when the frame takes in different ground, and once a window being dragged has come to rest.
    const wide = Math.ceil(tanH / 0.05) * 0.05; const near = Math.round(clamp(EYE / view.tanBot * 0.45, 0.9, 3) * 5) / 5;
    const key = `${wide.toFixed(2)}|${near}`;
    if (key !== view.planted) {
      const grow = () => { regrow = 0; parts.grass.build({ tanH: wide, near, count: low ? 50000 : 140000, irisCap: low ? 500 : 1300 }); once(); };
      const wait = !!view.planted; view.planted = key; clearTimeout(regrow);
      if (wait) regrow = setTimeout(grow, 150); else grow();
    }
    parts.field.layout(W, depthY, (p) => { const d = EYE / Math.max(0.02, (p * (1.03 - view.hz)) / (1 - view.hz) * view.tanBot); return 0.5 * W / (2 * tanH * Math.max(1, d)); });
    once();
  };
  // Where the type lies: the haze thickens under the headline's lines, the lede and the button.
  const measure = () => {
    const h = root.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(title);
    const box = (r) => ({ l: r.left - h.left, t: r.top - h.top, r: r.right - h.left, b: r.bottom - h.top });
    post.mask(cfg.text ? [...range.getClientRects(), lede.getBoundingClientRect()].map(box) : []);   // the button is opaque: it needs nothing
  };

  const tick = (dt) => {
    gov.tick(dt);
    const f = Math.min(2, dt * 60);
    now += dt; wt += dt * (0.55 + 0.45 * cfg.wind); ft += dt * cfg.flow;
    for (const e of fleet.step(dt, now, cfg.flow)) {
      const p = across(e.b.s, e.b.t); const sp = new THREE.Vector3(p.x, WATER, p.z).project(camera);
      if (e.kind === 'lodge') { status.textContent = `A boat has caught among the irises; ${count()} on the water.`; snd.play('lodge', sp.x); }
      if (e.kind === 'bump') { ring(p.x, p.z, 0.4); snd.play('bump', sp.x); }
      if (e.kind === 'away') status.textContent = `A boat has gone off down the valley; ${count()} on the water.`;
    }
    // rings ride the current where they are
    for (let i = rings.length; i--;) {
      const r = rings[i]; if (now - r.born > 4) { rings.splice(i, 1); continue; }
      const nb = nearest(r.x, r.z, 2.5); if (!nb) continue;
      const c = course(nb.s); const v = current(nb.s, nb.t, cfg.flow);
      r.x += c.tx * v * dt; r.z += c.tz * v * dt;
    }
    ptr.v *= 0.9 ** f;
    parts.field.step(f, ptr, cfg.reach * clamp(view.W / 900, 0.6, 1));
    parts.deer.step(dt, now, false);
    snd.play('air', cfg.flow, cfg.wind, wake ? Math.abs(ptr.v) : 0);
    draw();
  };

  const dpr = devicePixelRatio || 1; const r0 = root.getBoundingClientRect();
  const most = Math.min(dpr, r0.width * r0.height * Math.min(dpr, 2) ** 2 < 1.4e6 ? 2 : 1.5);
  const gov = governor({ min: Math.min(most, clamp(900 / Math.max(1, r0.width), 0.75, 1.5)), max: most, start: opening(r0.width, r0.height, most), onChange: (r) => { view.ratio = r; layout(); } });

  const tex = (file, { srgb = false, repeat = false, aniso = 4, mips = true } = {}) => new THREE.TextureLoader().loadAsync(ASSETS + file).then((t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips;
    return t;
  });
  const fallBack = () => { stop?.(); stop = null; root.classList.remove('is-ready'); root.classList.add('is-static'); };
  Promise.all([tex('plate.webp', { aniso: 2 }), tex('litter_diff.webp', { srgb: true, repeat: true, aniso: 8 }), tex('bank_diff.webp', { srgb: true, repeat: true, aniso: 8 }), tex('bed_diff.webp', { srgb: true, repeat: true, aniso: 4 })]).then(async (maps) => {
    if (dead) { maps.forEach((t) => t.dispose()); return; }
    const [plate, litter, bank, bed] = maps;
    shared.uPlate.value = plate;
    parts = { sky: createSky(shared), ground: createGround(shared, { litter, bank }), grass: createGrass(shared, low ? 60000 : 160000), water: createWater(shared, bed), boats: createBoats(shared), deer: createDeer(shared), field: createField(shared), maps };
    world.add(parts.sky.mesh, parts.ground.mesh, ...parts.grass.meshes, parts.water.mesh, parts.boats.mesh, ...parts.deer.meshes);
    parts.deer.step(0, now, still);
    layout();
    await post.compile(world, camera);
    if (dead) return;
    draw();
    cancelAnimationFrame(queued); queued = 0;
    if (lost || gl.isContextLost() || renderer.info.programs.some((p) => p.diagnostics && p.diagnostics.runnable === false)) { fallBack(); return; }
    root.classList.add('is-ready');
    if (!still) stop = loop(root, tick);
  }).catch((e) => { if (!dead) { console.info('Brook: could not start, the headline stands on the still ground.', e?.message || e); fallBack(); } });
  document.fonts?.ready.then(() => { if (!dead) { measure(); once(); } });

  const ro = new ResizeObserver(layout); ro.observe(root);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; fallBack(); }, { signal });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false; if (!parts || dead) return;
    view.planted = ''; layout(); draw();
    root.classList.remove('is-static'); root.classList.add('is-ready');
    if (!still && !stop) stop = loop(root, tick);
  }, { signal });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
    if (still === reducedMotion()) return;
    still = !still; root.classList.toggle('is-still', still);
    if (!still) { if (parts && !stop && !lost) stop = loop(root, tick); return; }
    stop?.(); stop = null; ptr.x = null; wake = null; parts?.field.reset(); once();
  }, { signal });
  matchMedia('(hover: hover) and (pointer: fine)').addEventListener('change', () => { fine = finePointer(); if (!fine) ptr.x = null; }, { signal });

  // Pointer: over the land it parts the irises and the grass; over the water it trails rings that ride away.
  const at = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const touch = (x, y, t) => {
    if (still) return;
    if (ptr.x !== null && t > ptr.t) ptr.v = 0.7 * ptr.v + 0.3 * clamp((x - ptr.x) / (t - ptr.t), -3, 3);
    ptr.x = x; ptr.y = y; ptr.t = t;
    const hit = hitAt(x, y);
    if (hit?.water && hit.d < 40) {
      if (!wake || Math.hypot(hit.x - wake.x, hit.z - wake.z) > TRAIL * Math.max(1, hit.d / 8)) { ring(hit.x, hit.z, clamp(0.35 + Math.abs(ptr.v) * 0.5, 0.35, 1)); wake = { x: hit.x, z: hit.z }; }
    } else wake = null;
  };
  root.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch' || !fine) return; const p = at(e); touch(p.x, p.y, e.timeStamp); }, { signal });
  for (const type of ['pointerleave', 'pointercancel']) root.addEventListener(type, () => { ptr.x = null; wake = null; }, { signal });
  // A finger drawn sideways across the scene is a hand trailed through the water or brushed through the irises;
  // upright, it is the page's scroll.
  stroke(root, { move: (x, y, t, first) => { if (first) { ptr.x = null; wake = null; } touch(x, y, t); }, end: () => { ptr.x = null; wake = null; } }, signal);
  // click, not pointerdown: a touch scroll that starts on the brook must not launch a boat.
  root.addEventListener('click', (e) => { if (e.target.closest('button')) return; const p = at(e); launchAt(p.x, p.y); }, { signal });
  cue.addEventListener('click', launchSeeded, { signal });

  return {
    update(next = {}) {
      const before = cfg; cfg = tidy({ ...cfg, ...next });
      snd.set(cfg.sound); if (still) snd.play('air', cfg.flow, cfg.wind, 0);
      if (cfg.cap < before.cap) { const sunk = fleet.trim(cfg.cap, now); if (still) for (const x of sunk) fleet.boats.splice(fleet.boats.indexOf(x), 1); if (sunk.length) status.textContent = `${sunk.length === 1 ? 'A boat goes' : `${sunk.length} boats go`} under; ${count()} on the water.`; }
      if (cfg.text !== before.text) { root.classList.toggle('is-bare', !cfg.text); measure(); }
      once();
    },
    action(id) { if (id === 'launch') launchSeeded(); },
    destroy() {
      dead = true; ac.abort(); stop?.(); stop = null; ro.disconnect(); cancelAnimationFrame(queued); clearTimeout(regrow); snd.destroy();
      if (parts) { for (const k of ['sky', 'ground', 'grass', 'water', 'boats', 'deer', 'field']) parts[k].dispose(); parts.maps.forEach((t) => t.dispose()); }
      post.dispose(); renderer.dispose();
      if (!gl.isContextLost()) renderer.forceContextLoss();
      root.classList.remove('brk', 'is-ready', 'is-still', 'is-static', 'is-bare'); root.innerHTML = '';
    },
  };
}
