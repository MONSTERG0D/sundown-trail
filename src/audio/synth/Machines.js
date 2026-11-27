import { samples, white, pink, brown, crackle, shape, ad, ahr, mix, biquad, lp1, hp1, osc, fm, finish, loopify, softClip, gain, wide } from './Core.js';

/**
 * Steam-era machines (Part 18): the locomotive's exhaust chuff, its three-chime whistle, bell, cylinder-cock hiss and
 * idling air pump; rail joints clacking and the rolling roar; a stagecoach's wheels and trace chains; the traction
 * engine's slow heavy chuff and governor clatter; the paddle steamer's wheel splashes and deep whistle. All rendered
 * from noise, oscillators and filters like every other sound in the game.
 */
const chime = (n, freqs, breath, r, bend = 0.02) => { // a steam whistle: detuned partials over breathy noise
  const d = new Float32Array(n);
  for (const f of freqs) {
    const tone = osc(n, (t) => f * (1 - bend * Math.exp(-t / 0.08)) * (1 + 0.003 * Math.sin(t * 31 + f)), 'saw');
    biquad(tone, 'bandpass', f * 2.1, 1.2); biquad(tone, 'lowpass', f * 5, 0.7); mix(d, tone, 0.6);
  }
  const air = pink(n, r); biquad(air, 'bandpass', freqs[1] * 3, 0.8); mix(d, air, breath);
  return d;
};

export const MACHINE_SOUNDS = {
  loco_chuff: (r) => { // one exhaust beat: a burst of air through the stack, low thump and a hiss tail
    const n = samples(0.55), d = brown(n, r); lp1(d, (t) => 300 + 700 * Math.exp(-t / 0.05)); shape(d, (t) => ad(t, 0.006, 0.09));
    const h = white(n, r); biquad(h, 'bandpass', (t) => 1800 + 900 * Math.exp(-t / 0.1), 0.7); shape(h, (t) => ad(t, 0.004, 0.13) * 0.55); mix(d, h, 1);
    const k = osc(n, (t) => 70 * Math.exp(-t / 0.2) + 35, 'sine'); shape(k, (t) => ad(t, 0.003, 0.07)); mix(d, k, 0.7);
    return finish(softClip(d, 1.6), 0.8, { fadeOut: 40 });
  },
  loco_whistle: (r) => { // a three-chime whistle: two blasts, the second long
    const n = samples(3.2), d = chime(n, [282, 355, 447], 0.35, r);
    shape(d, (t) => (t < 0.7 ? ahr(t, 0.06, 0.5, 0.12) : ahr(t - 0.9, 0.08, 1.7, 0.45)));
    return finish(d, 0.85, { fadeIn: 10, fadeOut: 200 });
  },
  loco_whistle_short: (r) => {
    const n = samples(1.0), d = chime(n, [282, 355, 447], 0.3, r); shape(d, (t) => ahr(t, 0.05, 0.55, 0.25));
    return finish(d, 0.8, { fadeIn: 10, fadeOut: 120 });
  },
  loco_bell: (r) => { // a brass bell strike
    const n = samples(2.2), d = fm(n, 520, 2.76, (t) => 3 * Math.exp(-t / 0.4)); shape(d, (t) => ad(t, 0.002, 0.7));
    const p = fm(n, 1310, 1.41, (t) => 1.6 * Math.exp(-t / 0.2)); shape(p, (t) => ad(t, 0.002, 0.35)); mix(d, p, 0.35);
    return finish(d, 0.6, { fadeOut: 300 });
  },
  loco_hiss: (r) => { // cylinder cocks / safety valve: a burst of steam
    const n = samples(1.8), d = white(n, r); hp1(d, 1500); biquad(d, 'peak', 4200, 1, 6); shape(d, (t) => ahr(t, 0.05, 0.9, 0.8) * (0.85 + 0.15 * Math.sin(t * 40)));
    return finish(d, 0.55, { fadeIn: 20, fadeOut: 300 });
  },
  loco_idle_loop: (r) => { // standing: the air pump's double thud and a simmer
    const make = () => {
      const n = samples(4), d = pink(n, r); biquad(d, 'bandpass', 900, 0.5); gain(d, 0.18);
      for (const t0 of [0.2, 0.55, 2.2, 2.55]) { const k = brown(n, r); lp1(k, 260); shape(k, (t) => ad(t - t0, 0.01, 0.12)); mix(d, k, 0.9); }
      const hum = osc(n, 47, 'tri'); gain(hum, 0.05); mix(d, hum, 1);
      return finish(loopify(d, 0.4), 0.45, { fadeIn: 0, fadeOut: 0 });
    };
    return make();
  },
  rail_clack: (r) => { // wheels over a rail joint: two quick clicks
    const n = samples(0.4), d = new Float32Array(n);
    for (const t0 of [0, 0.11]) { const c = white(n, r); biquad(c, 'bandpass', 2600 + r() * 600, 2); shape(c, (t) => ad(t - t0, 0.001, 0.02)); mix(d, c, 1); const th = brown(n, r); lp1(th, 400); shape(th, (t) => ad(t - t0, 0.002, 0.05)); mix(d, th, 0.8); }
    return finish(d, 0.5, { fadeOut: 30 });
  },
  rail_roll_loop: (r) => { // steel on steel, rumbling
    const make = () => { const n = samples(5), d = brown(n, r); lp1(d, 380); const s = pink(n, r); biquad(s, 'bandpass', 1900, 3); mix(d, s, 0.12); shape(d, (t) => 0.85 + 0.15 * Math.sin(t * 9.3) * Math.sin(t * 2.1)); return finish(loopify(d, 0.6), 0.5, { fadeIn: 0, fadeOut: 0 }); };
    return wide(make());
  },
  wagon_roll_loop: (r) => { // iron tyres on a dirt road, a creaking body, trace chains jingling
    const make = () => {
      const n = samples(4), d = brown(n, r); lp1(d, 520); gain(d, 0.8);
      const grit = crackle(n, 90, r, 0.8, [0.05, 0.4]); biquad(grit, 'bandpass', 1400, 0.8); mix(d, grit, 0.6);
      for (let i = 0; i < 9; i++) { const t0 = r() * 4, c = osc(n, 3200 + r() * 1800, 'sine'); shape(c, (t) => ad(t - t0, 0.001, 0.05)); mix(d, c, 0.08); }
      for (const t0 of [0.6, 2.4]) { const cr = osc(n, (t) => 190 + 60 * Math.sin(t * 7), 'saw'); biquad(cr, 'bandpass', 700, 4); shape(cr, (t) => ahr(t - t0, 0.08, 0.2, 0.15)); mix(d, cr, 0.2); }
      return finish(loopify(d, 0.5), 0.5, { fadeIn: 0, fadeOut: 0 });
    };
    return make();
  },
  traction_chuff: (r) => { // the traction engine: slower, heavier, with a ringing flywheel knock
    const n = samples(0.7), d = brown(n, r); lp1(d, (t) => 220 + 400 * Math.exp(-t / 0.06)); shape(d, (t) => ad(t, 0.008, 0.14));
    const h = white(n, r); biquad(h, 'bandpass', 1300, 0.8); shape(h, (t) => ad(t, 0.005, 0.18) * 0.4); mix(d, h, 1);
    const knock = fm(n, 180, 3.1, (t) => 2 * Math.exp(-t / 0.05)); shape(knock, (t) => ad(t - 0.02, 0.002, 0.05)); mix(d, knock, 0.25);
    return finish(softClip(d, 1.4), 0.75, { fadeOut: 40 });
  },
  traction_idle_loop: (r) => { // governor and gear train ticking over
    const n = samples(2), d = pink(n, r); biquad(d, 'bandpass', 600, 0.7); gain(d, 0.15);
    for (let i = 0; i < 8; i++) { const t0 = i * 0.25, c = white(n, r); biquad(c, 'bandpass', 1200, 3); shape(c, (t) => ad(t - t0, 0.001, 0.03)); mix(d, c, 0.35); }
    return finish(loopify(d, 0.3), 0.4, { fadeIn: 0, fadeOut: 0 });
  },
  paddle_loop: (r) => { // the stern wheel: rhythmic paddles slapping water, a slow engine beat under it
    const make = () => {
      const n = samples(4.8), d = pink(n, r); biquad(d, 'bandpass', 700, 0.5); gain(d, 0.25);
      for (let i = 0; i < 12; i++) { const t0 = i * 0.4, s = white(n, r); biquad(s, 'bandpass', 1100 + r() * 500, 0.9); shape(s, (t) => ad(t - t0, 0.01, 0.12)); mix(d, s, 0.7); }
      for (let i = 0; i < 4; i++) { const t0 = i * 1.2, k = brown(n, r); lp1(k, 160); shape(k, (t) => ad(t - t0, 0.01, 0.2)); mix(d, k, 1.1); }
      return finish(loopify(d, 0.4), 0.5, { fadeIn: 0, fadeOut: 0 });
    };
    return wide(make());
  },
  boat_whistle: (r) => { // the steamer's deep whistle
    const n = samples(3.5), d = chime(n, [148, 186, 222], 0.4, r, 0.04); shape(d, (t) => ahr(t, 0.12, 2.6, 0.6));
    return finish(d, 0.85, { fadeIn: 20, fadeOut: 300 });
  },
};

/** Catalog options for each sound (bus, loop, priority, variants). */
export const MACHINE_OPTS = {
  loco_chuff: { priority: 1, variants: 4, pitchVar: 0.05 }, loco_whistle: { priority: 3 }, loco_whistle_short: { priority: 3 },
  loco_bell: { priority: 2 }, loco_hiss: { priority: 1, variants: 2 }, loco_idle_loop: { priority: 2, loop: true },
  rail_clack: { priority: 0, variants: 3, pitchVar: 0.08 }, rail_roll_loop: { priority: 2, loop: true },
  wagon_roll_loop: { priority: 2, loop: true }, traction_chuff: { priority: 1, variants: 3, pitchVar: 0.04 }, traction_idle_loop: { priority: 2, loop: true },
  paddle_loop: { priority: 2, loop: true }, boat_whistle: { priority: 3 },
};
