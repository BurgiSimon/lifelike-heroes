// The numbers the whole brook agrees on: where the lens stands, the plate behind the field, the light, the stream.
// World: metres, y up, the lens at x = z = 0 and EYE above the far field, looking down −z (the plate's U0).

export const EYE = 1.7;              // lens above the far field (the panorama's own camera stood about as high)

// The plate: a window cut from the panorama (Poly Haven, lilienstein) the way the lens faces. Its x is azimuth
// (right of the lens's axis, degrees), its y elevation. The bake tool writes it; sky.js reads it back.
// U0 is where the lens's axis falls on the panorama, as a share of its width.
// Stored as log2 of scene light between lo and top, 8 bits a channel (3.6 % a step everywhere: the dark wood and the
// bright haze both keep their gradations, and the sun's aureole its fall-off); above knee it rolls off softly to top.
export const PLATE = { u0: 0.665, az: 56, el0: -5, el1: 62, lo: 0.008, knee: 8, top: 72 };

// Light, baked from the panorama by tools/build-assets.mjs: a summer morning's sun 21° up through high haze, 23° left
// of the lens's axis. Hazy, so the sun gives less than the sky: shadows are soft and the shade is pale blue.
export const SUN = [-0.3662, 0.3592, -0.8584];
export const SUN_COL = [2.2693, 1.632, 1.1103];        // radiance of a white card facing the sun through the haze
// Sky (and field) irradiance / π as nine SH terms (basis: 1, y, z, x, xy, yz, 3z²−1, xz, x²−y²).
export const SH = [[4.0081, 4.5905, 5.276], [1.7503, 2.0997, 3.1621], [-1.9736, -1.9866, -2.1058], [-0.2323, -0.1527, -0.0737], [-0.1618, -0.1477, -0.1229], [-0.6898, -0.7073, -0.7697], [0.4008, 0.3531, 0.2351], [0.2079, 0.1871, 0.1719], [-0.0789, -0.1142, -0.2621]];

// Where the live field gives way to the plate: from FAR.from to FAR.to metres out, the ground takes the panorama's
// own colour for its direction, and past FAR.to nothing of the field is drawn but the stream.
export const FAR = { from: 26, to: 66 };

// The brook: two or three metres wide, its surface WATER below the field, its bed a hand's depth or two under that.
// It runs away from the lens, so what is set on it goes off down the valley.
export const WATER = -0.3;
export const BROOK = { half: 1.35, depth: 0.36, bank: 0.9, flow: 0.42 };   // m, m, m of bank, m/s mid-stream

// Wind: a light morning air from the left, enough to stir the irises and to wrinkle the open water.
const TH = 0.25;
export const WIND = {
  dir: [Math.cos(TH), -Math.sin(TH)],            // in (x, z)
  ripple: { k: 6.2832 / 2.6, w: 1.6, amp: 0.05 },
  gust: { k: 6.2832 / 14, w: 0.8, amp: 0.14 },
  lean: 0.05,
};
export const SPRING = { k: 0.012, damping: 0.1 };    // per 60 Hz frame, as the meadow's
