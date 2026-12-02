// Builds the brook's plate and light from its public source (see public/assets/brook/CREDITS.md):
//   plate.webp  Poly Haven's Lilienstein, 8k HDR, as this lens faces it: PLATE.az degrees either side of the lens's
//               axis by PLATE.el0 to PLATE.el1 of elevation, kept as the panorama has it (azimuth and elevation, not
//               a flat picture: sky.js and the water look it up by direction). Exposed by gain into scene light,
//               rolled off above PLATE.knee, stored as its log between PLATE.lo and PLATE.top (sky.js undoes both).
//   and prints the light to paste into config.js: where the sun is, what it delivers to a card facing it through
//   the haze, and the rest of the sky (and the field it lights from below) as nine spherical-harmonic terms.
// The source is 110 MB and is not kept in the repo:
//   node .claude/skills/lifelike-hero/scripts/find-asset.mjs get lilienstein hdr --res 8k --out lilienstein_8k.hdr
// Run from the project root:
//   node src/brook/tools/build-assets.mjs --hdr lilienstein_8k.hdr --out public/assets/brook
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { PLATE } from '../config.js';

const { values: o } = parseArgs({ options: { hdr: { type: 'string' }, out: { type: 'string' }, gain: { type: 'string' }, quality: { type: 'string', default: '95' } } });
if (!o.hdr || !o.out) { console.error('usage: build-assets.mjs --hdr <8k .hdr> --out public/assets/brook'); process.exit(2); }
fs.mkdirSync(o.out, { recursive: true });
const DEG = Math.PI / 180;

// A Radiance .hdr is run-length coded a row at a time: every row is walked and kept as its four bytes (r, g, b,
// exponent), a quarter of the memory floats would take.
const buf = fs.readFileSync(o.hdr);
let at = buf.indexOf('\n\n') + 2; const dims = /-Y (\d+) \+X (\d+)/.exec(buf.subarray(at, buf.indexOf('\n', at)).toString());
if (!dims) throw new Error('not a top-down Radiance picture');
const H = Number(dims[1]); const W = Number(dims[2]); at = buf.indexOf('\n', at) + 1;
const px = new Uint8Array(W * H * 4); const line = new Uint8Array(W * 4);
for (let y = 0; y < H; y++) {
  if (buf[at] !== 2 || buf[at + 1] !== 2 || ((buf[at + 2] << 8) | buf[at + 3]) !== W) throw new Error(`row ${y}: not the run-length coding this reads`);
  at += 4;
  for (let c = 0; c < 4; c++) {
    for (let x = 0; x < W;) {
      let n = buf[at++];
      if (n > 128) { n -= 128; line.fill(buf[at++], c * W + x, c * W + x + n); x += n; } else { line.set(buf.subarray(at, at + n), c * W + x); at += n; x += n; }
    }
  }
  const to = y * W * 4; for (let x = 0; x < W; x++) { px[to + x * 4] = line[x]; px[to + x * 4 + 1] = line[W + x]; px[to + x * 4 + 2] = line[2 * W + x]; px[to + x * 4 + 3] = line[3 * W + x]; }
}
const rgb = (x, y, out) => { const i = (y * W + x) * 4; const e = px[i + 3]; const f = e ? 2 ** (e - 136) : 0; out[0] = px[i] * f; out[1] = px[i + 1] * f; out[2] = px[i + 2] * f; return out; };
// Direction of a pixel in the lens's world: x right, y up, −z the lens's axis (at u0).
const dirOf = (x, y) => { const az = ((x + 0.5) / W - PLATE.u0) * 2 * Math.PI; const el = (0.5 - (y + 0.5) / H) * Math.PI; return [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)]; };
const lumOf = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// ---- the sun: the brightest spot, found on a coarse grid and refined.
const c = [0, 0, 0]; let best = -1; let sx = 0; let sy = 0;
for (let y = 0; y < H / 2; y += 4) for (let x = 0; x < W; x += 4) { const l = lumOf(rgb(x, y, c)); if (l > best) { best = l; sx = x; sy = y; } }
let wsum = 0; let mx = 0; let my = 0;   // centroid of what is above half the peak, round it
for (let y = sy - 60; y <= sy + 60; y++) for (let x = sx - 60; x <= sx + 60; x++) { const l = lumOf(rgb((x + W) % W, y, c)); if (l > best * 0.5) { wsum += l; mx += l * x; my += l * y; } }
mx /= wsum; my /= wsum;
const sun = dirOf(mx, my);
// The disc and the aureole round it, as far as SUN_R: what lies above the sky's level just outside is the sun's.
const SUN_R = 6 * DEG; const pxRad = 2 * Math.PI / W;
const ring = []; const near = [];
for (let y = Math.floor(my - 10 * DEG / pxRad); y <= my + 10 * DEG / pxRad; y++) {
  for (let x = Math.floor(mx - 14 * DEG / pxRad); x <= mx + 14 * DEG / pxRad; x++) {
    const d = dirOf((x + W) % W, y); const a = Math.acos(Math.min(1, d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2]));
    if (a < SUN_R) near.push([(x + W) % W, y, a]); else if (a < SUN_R + 2 * DEG) ring.push([...rgb((x + W) % W, y, c)]);
  }
}
const level = [0, 1, 2].map((k) => { const v = ring.map((r) => r[k]).sort((p, q) => p - q); return v[v.length >> 1]; });
const sunE = [0, 0, 0];
for (const [x, y, a] of near) {
  const el = (0.5 - (y + 0.5) / H) * Math.PI; const dw = pxRad * pxRad * Math.cos(el);
  rgb(x, y, c); for (let k = 0; k < 3; k++) sunE[k] += Math.max(0, c[k] - level[k]) * dw * Math.cos(a);
}

// ---- the rest of the sky (and the field under it), as irradiance / π in nine SH terms; the sun's excess left out.
// Basis as skyLight() spells it: 1, y, z, x, xy, yz, 3z²−1, xz, x²−y² (three's convention, with its y and z).
const sh = Array.from({ length: 9 }, () => [0, 0, 0]);
const inSun = (d) => Math.acos(Math.min(1, d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2])) < SUN_R;
const STEP = 4;
for (let y = 0; y < H; y += STEP) {
  const el = (0.5 - (y + 0.5) / H) * Math.PI; const dw = (STEP * pxRad) ** 2 * Math.cos(el);
  for (let x = 0; x < W; x += STEP) {
    const d = dirOf(x, y); rgb(x, y, c); if (inSun(d)) { c[0] = Math.min(c[0], level[0]); c[1] = Math.min(c[1], level[1]); c[2] = Math.min(c[2], level[2]); }
    const [X, Y, Z] = d;
    const b = [0.282095, 0.488603 * Y, 0.488603 * Z, 0.488603 * X, 1.092548 * X * Y, 1.092548 * Y * Z, 0.315392 * (3 * Z * Z - 1), 1.092548 * X * Z, 0.546274 * (X * X - Y * Y)];
    for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) sh[i][k] += c[k] * b[i] * dw;
  }
}
// Radiance SH → irradiance / π: the cosine lobe's bands (π, 2π/3, π/4), over π.
const band = [1, 2 / 3, 2 / 3, 2 / 3, 1 / 4, 1 / 4, 1 / 4, 1 / 4, 1 / 4];

// ---- exposure: the scene's units. A card facing the sun gets the sun's irradiance / π plus the sky's.
const sky0 = [0, 1, 2].map((k) => sh[0][k] * band[0] * 0.282095);   // the sky's average: what a card sees of it, roughly
const gain = Number(o.gain || 0) || 3.4 / Math.max(...[0, 1, 2].map((k) => sunE[k] / Math.PI + sky0[k]));
const r4 = (v) => Math.round(v * 1e4) / 1e4;
console.log(`sun at az ${(Math.atan2(sun[0], -sun[2]) / DEG).toFixed(2)}°, el ${(Math.asin(sun[1]) / DEG).toFixed(2)}° (pixel ${mx.toFixed(0)}, ${my.toFixed(0)}); peak ${best.toFixed(1)}, sky round it ${level.map((v) => v.toFixed(2))}`);
console.log(`gain ${gain.toFixed(5)}`);
console.log(`export const SUN = [${sun.map(r4).join(', ')}];`);
console.log(`export const SUN_COL = [${sunE.map((v) => r4(v / Math.PI * gain)).join(', ')}];`);
console.log(`export const SH = [${sh.map((s, i) => `[${s.map((v) => r4(v * band[i] * gain)).join(', ')}]`).join(', ')}];`);

// ---- the plate
const perDeg = W / 360; const w = Math.round(2 * PLATE.az * perDeg); const h = Math.round((PLATE.el1 - PLATE.el0) * perDeg);
const out = Buffer.alloc(w * h * 3); const a = [0, 0, 0]; const b2 = [0, 0, 0];
const enc = (v) => {
  let y = v * gain;
  if (y > PLATE.knee) y = PLATE.knee + (PLATE.top - PLATE.knee) * (1 - Math.exp(-(y - PLATE.knee) / (PLATE.top - PLATE.knee)));
  return Math.round(Math.min(1, Math.max(0, Math.log2(Math.max(y, PLATE.lo) / PLATE.lo) / Math.log2(PLATE.top / PLATE.lo))) * 255);
};
for (let j = 0; j < h; j++) {
  for (let i = 0; i < w; i++) {
    // the same pixel grid as the panorama, offset: a bilinear tap where the window's pixel centres fall between
    const fx = (PLATE.u0 - PLATE.az / 360) * W + i; const fy = (90 - PLATE.el1) / 180 * H + j;
    const x0 = Math.floor(fx); const y0 = Math.floor(fy); const tx = fx - x0; const ty = fy - y0;
    for (let k = 0; k < 3; k++) a[k] = 0;
    for (const [dx, dy, wt] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]]) {
      rgb(((x0 + dx) % W + W) % W, Math.min(H - 1, y0 + dy), b2); for (let k = 0; k < 3; k++) a[k] += b2[k] * wt;
    }
    const p = (j * w + i) * 3; for (let k = 0; k < 3; k++) out[p + k] = enc(a[k]);
  }
}
const file = path.join(o.out, 'plate.webp');
await sharp(out, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: Number(o.quality), smartSubsample: true, effort: 6 }).toFile(file);
console.log(`plate.webp: ${w}×${h}, ${(fs.statSync(file).size / 1e6).toFixed(2)} MB`);
