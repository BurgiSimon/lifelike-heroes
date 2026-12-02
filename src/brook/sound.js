// The brook's sound: running water over stones (a low body and a babble of small voices that never quite repeat),
// the air in the irises, a cuckoo across the valley now and then; a boat's paper and its little splash as it is set
// down, the tap of one against the bank, the rustle as one catches in the leaves; and a hand trailed in the water.
// Every voice takes pan: -1 left to 1 right.
export function voices(kit) {
  const src = kit.noise();
  // the body of the water: low, always moving
  const body = kit.filter('lowpass', 520, 0.6); const bodyG = kit.gain(0.075); src.connect(body); body.connect(bodyG);
  // the babble: narrow bands that wander fast and independently, as water over stones does
  const babble = kit.gain(0.03);
  for (const [f, q, rate, depth] of [[620, 7, 3.1, 160], [1150, 8, 4.7, 260], [1900, 9, 6.3, 420], [2900, 10, 8.9, 600]]) {
    const b = kit.filter('bandpass', f, q); const g = kit.gain(1);
    src.connect(b); b.connect(g); g.connect(babble);
    kit.sway(b.frequency, rate, depth); kit.sway(b.frequency, rate * 0.37, depth * 0.6); kit.sway(g.gain, rate * 0.23, 0.6);
  }
  const water = kit.gain(1); bodyG.connect(water); babble.connect(water); water.connect(kit.dry);
  kit.sway(water.gain, 0.09, 0.15);
  // the air in the leaves, and a hand in the water
  const leaves = kit.filter('bandpass', 2600, 0.9); const air = kit.gain(0.003); src.connect(leaves); leaves.connect(air); air.connect(kit.dry);
  const swish = kit.filter('bandpass', 900, 1.4); const hand = kit.gain(0); src.connect(swish); swish.connect(hand); hand.connect(kit.dry);
  kit.sway(swish.frequency, 2.3, 300);

  let cuckoo = kit.ctx.currentTime + 14 + 20 * Math.random();
  const plip = (f, gain, pan, at = 0, decay = 0.08) => kit.note({ f, to: f * 1.6, at, attack: 0.004, decay, gain, pan, send: 0.35 });
  return {
    // flow and wind: the options; brush: how fast a hand moves through the water, px/ms
    air(flow, wind, brush) {
      const t = kit.ctx.currentTime; const b = Math.min(1, brush / 1.5);
      water.gain.setTargetAtTime(0.25 + 0.75 * Math.min(flow, 2) / 1.5, t, 0.8);
      air.gain.setTargetAtTime(0.0015 + 0.003 * wind, t, 1.2);
      hand.gain.setTargetAtTime(0.1 * b, t, b > 0.05 ? 0.08 : 0.4);
      // across the valley, far off: two falling notes, once or twice, then quiet for a while
      if (t > cuckoo) {
        const n = 2 + Math.floor(Math.random() * 3);
        for (let k = 0; k < n; k++) {
          kit.note({ f: 660, at: k * 0.95, attack: 0.03, decay: 0.32, gain: 0.006, pan: -0.5, send: 0.9 });
          kit.note({ f: 540, at: k * 0.95 + 0.3, attack: 0.03, decay: 0.42, gain: 0.006, pan: -0.5, send: 0.9 });
        }
        cuckoo = t + 30 + 40 * Math.random();
      }
    },
    // A boat is set down: the paper, then its hull touching the water, and a ring or two going out.
    launch(pan, far = 0) {
      const g = 1 - 0.6 * far;
      for (let k = 0; k < 4; k++) kit.burst({ f: 3000 + 2500 * Math.random(), q: 2.5, at: k * 0.035 + 0.02 * Math.random(), attack: 0.002, decay: 0.03, gain: 0.05 * g, pan, send: 0.15 });
      plip(520 + 120 * Math.random(), 0.05 * g, pan, 0.16, 0.1);
      kit.burst({ f: 700, q: 0.8, at: 0.16, attack: 0.02, decay: 0.25, gain: 0.08 * g, pan, send: 0.3 });
      plip(900 + 200 * Math.random(), 0.015 * g, pan, 0.3, 0.06);
    },
    bump(pan) { kit.burst({ f: 1700, q: 2, attack: 0.002, decay: 0.04, gain: 0.04, pan, send: 0.2 }); plip(760, 0.012, pan, 0.02, 0.05); },
    lodge(pan) {
      kit.burst({ f: 2800, q: 0.9, attack: 0.04, decay: 0.35, gain: 0.05, pan, send: 0.25 });
      kit.burst({ f: 1500, q: 1.5, at: 0.05, attack: 0.002, decay: 0.05, gain: 0.03, pan, send: 0.2 });
    },
  };
}
