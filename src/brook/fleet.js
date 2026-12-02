// The paper boats, as rules that draw nothing (so a Node script can step them). A boat rides the current: fastest
// mid-stream, slow at the edges, flung toward the outside of a bend, wandering a little across as the eddies take
// it, turning as the faster water on one side of it pulls past the slower. At the bank it may catch among the iris
// leaves and stay there, bobbing; otherwise it goes off down the valley into the haze. Past the cap the oldest one
// soaks through and goes under. Everything is in the brook's own frame: s along it (m), t across (m, + right of the
// flow), yaw against the way it runs (rad); world places come from terrain.js.
import { at, across, LENGTH } from './terrain.js';
import { BROOK } from './config.js';
import { rnd } from '../shared/kit.js';

export const SINK = 2.6;     // s a boat takes to soak through and go under
export const GONE_AT = 130;  // m down the brook: a 16 cm boat is a speck in the haze by then
const CATCH = 0.4;           // chance a boat that reaches the bank catches there
const EDGE = 0.07;           // m: a hull this near the bank's edge is touching it

export function current(s, t, flow) { const c = at(s); const u = t / c.half; return BROOK.flow * flow * Math.max(0.05, 1 - 0.85 * u * u); }

export function createFleet() {
  const boats = []; let made = 0;
  return {
    boats,
    // Sets a boat down at (s, t) at time now. Returns it.
    launch(s, t, now) {
      const n = made++; const c = at(s);
      const b = { n, s, t: Math.max(-c.half + EDGE * 2, Math.min(c.half - EDGE * 2, t)), vs: 0, vt: 0, yaw: (rnd(n * 5 + 1) - 0.5) * 1.6, spin: (rnd(n * 5 + 2) - 0.5) * 0.6, born: now, gone: 0, lodged: false, bumps: 0, seed: rnd(n * 5 + 3) };
      boats.push(b);
      return b;
    },
    // The oldest still afloat begins to sink, until no more than cap are.
    trim(cap, now) {
      const afloat = boats.filter((b) => !b.gone).sort((a, b) => a.born - b.born || a.n - b.n);
      const sunk = [];
      while (afloat.length > cap) { const b = afloat.shift(); b.gone = now || 1e-3; sunk.push(b); }
      return sunk;
    },
    // dt in s. Returns what happened worth a sound: boats that caught on the bank, that bumped it, that left.
    step(dt, now, flow) {
      const events = [];
      for (let i = boats.length; i--;) {
        const b = boats[i];
        if (b.gone && now - b.gone > SINK) { boats.splice(i, 1); continue; }
        if (b.lodged || b.gone) { b.vs *= Math.exp(-dt * 3); b.vt *= Math.exp(-dt * 3); b.s += b.vs * dt; b.t += b.vt * dt; continue; }
        const c = at(b.s); const u = b.t / c.half;
        const want = current(b.s, b.t, flow);
        // eddies: a slow wander across, never the same for two boats
        const wander = 0.05 * flow * Math.sin(b.s * 0.8 + b.seed * 40 + now * 0.35) + 0.03 * flow * Math.sin(b.s * 2.3 + b.seed * 13);
        const fling = -c.curv * b.vs * b.vs * 1.8;           // out of a bend's inside, toward the cut bank
        b.vs += (want - b.vs) * (1 - Math.exp(-dt / 0.7));
        b.vt += (wander + fling - b.vt) * (1 - Math.exp(-dt / 1.2));
        // the water on one side runs past faster than on the other: the boat turns; the current also lines it up
        const shear = -2 * 0.85 * BROOK.flow * flow * u / c.half;
        b.spin += (-shear * 0.9 - b.spin * 0.6 - Math.sin(b.yaw * 2) * 0.12 * flow) * dt;
        b.yaw += b.spin * dt;
        b.s += b.vs * dt; b.t += b.vt * dt;
        const lim = c.half - EDGE;
        if (Math.abs(b.t) > lim) {
          b.t = Math.sign(b.t) * lim;
          if (rnd(b.n * 31 + b.bumps * 7 + 4) < CATCH) { b.lodged = true; b.vs *= 0.3; b.vt = 0; events.push({ kind: 'lodge', b }); }
          else { b.vt = -b.vt * 0.35 - Math.sign(b.t) * 0.04; b.spin += (rnd(b.n * 31 + b.bumps * 7 + 5) - 0.5) * 1.2; events.push({ kind: 'bump', b }); }
          b.bumps++;
        }
        if (b.s > Math.min(GONE_AT, LENGTH - 2)) { boats.splice(i, 1); events.push({ kind: 'away', b }); }
      }
      return events;
    },
    // Where a boat is in the world, which way it points, and how far gone it is (0 afloat, 1 under).
    place(b, now) {
      const p = across(b.s, b.t); const c = at(b.s);
      return { x: p.x, z: p.z, heading: Math.atan2(c.tz, c.tx) + b.yaw, soak: b.gone ? Math.min(1, (now - b.gone) / SINK) : 0 };
    },
    clear() { boats.length = 0; },
  };
}
