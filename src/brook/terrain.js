// The land and the brook's course. Everything here is plain numbers so the planting, the boats and a Node check can
// share it with the shaders (which read what they need from attributes baked from it).
// World: metres, y up, the lens at x = z = 0 looking down −z. s is distance along the brook from where it enters the
// frame (behind the lens, bottom right) toward the far valley; t is the signed distance across it, + to the right of
// the way it flows.
import { WATER, BROOK, FAR } from './config.js';

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// The course, laid out from the frame: in from the bottom right corner, up to the left, back across to the right
// and away, then wandering off into the haze. Catmull-Rom through these.
const KNOTS = [[4.2, 3], [3.2, 0.5], [2.4, -3.0], [1.2, -5.6], [-0.6, -8.2], [-1.6, -11.5], [-0.5, -15.5], [1.6, -19.5], [3.4, -26], [2.0, -34],
  [-1.6, -42], [-5.2, -54], [-4.4, -68], [-1.5, -84], [0.6, -105], [1.5, -135], [-0.8, -170], [-2.5, -220], [-1, -280]];
const STEP = 0.2;   // m between the samples of the course

function sample() {
  const pts = [];
  for (let k = 1; k < KNOTS.length - 2; k++) {
    const [p0, p1, p2, p3] = [KNOTS[k - 1], KNOTS[k], KNOTS[k + 1], KNOTS[k + 2]];
    const n = 200;
    for (let i = 0; i < n; i++) {
      const t = i / n; const t2 = t * t; const t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      pts.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  // resample evenly by length
  const out = [pts[0]]; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]; const [bx, bz] = pts[i]; const l = Math.hypot(bx - ax, bz - az);
    let d = STEP - carry;
    while (d <= l) { out.push([ax + (bx - ax) * d / l, az + (bz - az) * d / l]); d += STEP; }
    carry = l - (d - STEP);
  }
  return out;
}

const P = sample(); const N = P.length;
export const LENGTH = (N - 1) * STEP;
// per sample: x, z, unit tangent (downstream), half-width, curvature (+: bending to the right)
const X = new Float32Array(N); const Z = new Float32Array(N); const TX = new Float32Array(N); const TZ = new Float32Array(N);
const HALF = new Float32Array(N); const CURV = new Float32Array(N);
for (let i = 0; i < N; i++) {
  X[i] = P[i][0]; Z[i] = P[i][1];
  const a = P[Math.max(0, i - 2)]; const b = P[Math.min(N - 1, i + 2)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  TX[i] = (b[0] - a[0]) / l; TZ[i] = (b[1] - a[1]) / l;
  const s = i * STEP;
  // a little wider and narrower by turns, never by a rule; wider on the long reach into the haze
  HALF[i] = BROOK.half * (1 + 0.14 * Math.sin(s * 0.37 + 1.3) + 0.08 * Math.sin(s * 0.91) + 0.25 * smooth(40, 120, s));
}
for (let i = 0; i < N; i++) {
  const a = Math.max(0, i - 8); const b = Math.min(N - 1, i + 8);
  const cross = TX[a] * TZ[b] - TZ[a] * TX[b];   // turn of the tangent over 3 m: + when it turns to the right of the flow, seen from above with −z ahead
  CURV[i] = cross / ((b - a) * STEP);
}

// The course in 2 m buckets, for nearest-point questions.
const CELL = 2; const buckets = new Map();
const key = (cx, cz) => `${cx}|${cz}`;
for (let i = 0; i < N; i++) { const k = key(Math.floor(X[i] / CELL), Math.floor(Z[i] / CELL)); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(i); }

// The nearest point of the course within reach (m) of (x, z): { s, t, i } with t signed (+ right of the flow), or null.
export function nearest(x, z, reach = 6) {
  const r = Math.ceil(reach / CELL); const cx = Math.floor(x / CELL); const cz = Math.floor(z / CELL);
  let best = reach * reach; let bi = -1;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const list = buckets.get(key(cx + dx, cz + dz)); if (!list) continue;
    for (const i of list) { const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < best) { best = d; bi = i; } }
  }
  if (bi < 0) return null;
  const t = (x - X[bi]) * -TZ[bi] + (z - Z[bi]) * TX[bi];   // right of the flow: the tangent turned clockwise seen from above, as across() lays it
  return { s: bi * STEP, t, i: bi };
}
// The course at s: where, which way, how wide.
export function at(s) {
  const f = Math.min(N - 1.001, Math.max(0, s / STEP)); const i = Math.floor(f); const k = f - i;
  const l = (A) => A[i] + (A[i + 1] - A[i]) * k;
  return { x: l(X), z: l(Z), tx: l(TX), tz: l(TZ), half: l(HALF), curv: l(CURV) };
}
// The point t across the brook at s (t + to the right of the flow).
export function across(s, t) { const c = at(s); return { x: c.x - c.tz * t, z: c.z + c.tx * t }; }

// The field: low swells that die away toward the plate, whose own ground is flat and stands EYE under the lens.
export function field(x, z) {
  const d = -z;
  const swell = 0.09 * Math.sin(x * 0.31 + d * 0.17) + 0.07 * Math.sin(x * 0.13 - d * 0.29 + 1.7) + 0.05 * Math.sin(x * 0.7 + d * 0.45 + 0.3);
  return swell * (1 - smooth(FAR.from * 0.6, FAR.to, d)) + 0.12 * Math.exp(-((x - 0.3) ** 2 + d * d) / 30);   // and the lens on a little rise
}

// The bank's profile across: under water the bed, then the bank, then the field. Outside a bend the stream cuts a
// steep bank; inside it lays down a gentle slope of gravel (curv × t > 0 is the inside).
export function profile(s, t, fieldY) {
  const c = at(s); const u = Math.abs(t) / c.half;
  const inside = Math.max(0, Math.min(1, (c.curv * t > 0 ? 1 : -1) * Math.min(1, Math.abs(c.curv) * 6) * 0.5 + 0.5));
  const deep = BROOK.depth * (1 + 0.6 * (inside < 0.5 ? (0.5 - inside) : 0) - 0.4 * Math.max(0, inside - 0.5));
  const bed = WATER - deep * Math.max(0, 1 - u * u) * (0.75 + 0.25 * Math.sin(s * 1.3 + t * 2.1)) - 0.02;
  const bank = BROOK.bank * (0.45 + 0.8 * inside);   // gentle inside, steep outside
  const k = smooth(0, 1, (Math.abs(t) - c.half * 0.92) / bank);
  const edge = WATER + 0.05;
  return u < 0.92 ? bed : k < 1 ? Math.min(edge, bed) + (fieldY - Math.min(edge, bed)) * (inside > 0.5 ? k : Math.sqrt(k)) : fieldY;
}

// The ground at (x, z), and how near the water it is: 0 at the water's edge, 1 a bank's width out.
export function ground(x, z) {
  const f = field(x, z); const n = nearest(x, z, 4.5);
  if (!n) return { y: f, wet: 1, s: -1, t: 99 };
  const c = at(n.s);
  return { y: profile(n.s, n.t, f), wet: Math.min(1, Math.max(0, (Math.abs(n.t) - c.half) / (BROOK.bank * 1.6))), s: n.s, t: n.t };
}
