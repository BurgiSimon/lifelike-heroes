// Self-check of the brook's paper boats: node scripts/fleet-check.mjs
// A boat set down rides the current downstream, never leaves the water, turns as it goes, and either catches at the
// bank and stays there or goes off down the valley; with the current stopped it stays where it was set. Past the cap
// the oldest soaks through and goes under, and is gone once it has. The course is one piece, and every point near it
// knows where across it lies.
import assert from 'node:assert/strict';

globalThis.location = { search: '' };   // the shared kit reads the page's query when it loads
const { createFleet, current, SINK, GONE_AT } = await import('../src/brook/fleet.js');
const { at, nearest, across, ground, LENGTH } = await import('../src/brook/terrain.js');
const { WATER } = await import('../src/brook/config.js');

// the course: no gaps, and its points find themselves again
for (let s = 0; s < LENGTH - 1; s += 0.5) {
  const a = at(s); const b = at(s + 0.5);
  assert.ok(Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - 0.5) < 0.02, `the course runs on evenly at ${s} m`);
  const p = across(s, 0.4 * a.half); const n = nearest(p.x, p.z, 3);
  assert.ok(n && Math.abs(n.s - s) < 0.6 && Math.abs(n.t - 0.4 * a.half) < 0.05, `a point 0.4 of the way to the right bank at ${s} m knows where it is`);
}
// the water is lower than the field, and mid-stream is under it
for (let s = 2; s < 60; s += 3.7) { const c = at(s); assert.ok(ground(c.x, c.z).y < WATER - 0.1, `the bed is under water mid-stream at ${s.toFixed(1)} m`); }
assert.ok(current(10, 0, 1) > current(10, at(10).half * 0.8, 1) * 1.5, 'the water runs faster mid-stream than at the edge');

const step = (fleet, seconds, flow, t0 = 0) => { const ev = []; for (let i = 0; i < seconds * 60; i++) ev.push(...fleet.step(1 / 60, t0 + i / 60, flow)); return ev; };

// one boat, mid-stream: downstream it goes, inside the banks the whole way, turning
{
  const f = createFleet(); const b = f.launch(5, 0, 0); const yaw0 = b.yaw; let wide = 0;
  for (let i = 0; i < 20 * 60 && f.boats.includes(b); i++) { f.step(1 / 60, i / 60, 1); wide = Math.max(wide, Math.abs(b.t) / at(b.s).half); }
  assert.ok(b.s > 9, `a boat rides the current down (${b.s.toFixed(1)} m after 20 s)`);
  assert.ok(wide <= 1, `and never leaves the water (${wide.toFixed(2)} of the half-width at most)`);
  assert.ok(Math.abs(b.yaw - yaw0) > 0.05, 'and turns as it goes');
}
// with the current stopped, a boat stays where it was set
{
  const f = createFleet(); const b = f.launch(8, 0.2, 0); step(f, 10, 0);
  assert.ok(Math.abs(b.s - 8) < 0.05, `no current, no drift (${(b.s - 8).toFixed(3)} m)`);
}
// many boats: each either catches at the bank or goes off down the valley; none is lost in between
{
  const f = createFleet(); const all = [];
  for (let k = 0; k < 24; k++) all.push(f.launch(3 + k * 0.7, (k % 5 - 2) * 0.3, 0));
  const ev = step(f, 900, 2);
  const caught = all.filter((b) => b.lodged); const away = ev.filter((e) => e.kind === 'away').map((e) => e.b);
  assert.ok(caught.length > 0 && away.length > 0, `some catch at the bank (${caught.length}), some go off down the valley (${away.length})`);
  assert.equal(caught.length + away.length, all.length, 'every boat has either caught or gone');
  assert.ok(away.every((b) => b.s > Math.min(GONE_AT, LENGTH - 2)), 'a boat goes only once it is far down the valley');
  for (const b of caught) assert.ok(Math.abs(b.t) >= at(b.s).half - 0.1, 'a caught boat is at the bank');
  const held = caught.map((b) => b.s); step(f, 30, 2, 900);
  assert.ok(caught.every((b, i) => Math.abs(b.s - held[i]) < 0.05), 'and stays there');
}
// the cap: the oldest goes under first, and is gone once it has soaked through
{
  const f = createFleet(); for (let k = 0; k < 5; k++) f.launch(4 + k, 0, k);
  const sunk = f.trim(3, 5);
  assert.deepEqual(sunk.map((b) => b.n), [0, 1], 'past the cap, the oldest two go under');
  assert.ok(f.place(sunk[0], 5 + SINK / 2).soak > 0.4, 'soaking through as it goes');
  step(f, SINK + 0.5, 1, 5);
  assert.equal(f.boats.filter((b) => b.gone).length, 0, 'and gone once it has');
  assert.equal(f.boats.length, 3, 'the rest still afloat');
}
console.log('fleet-check: ok');
