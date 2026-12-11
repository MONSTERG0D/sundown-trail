/**
 * Horse gaits with their real footfall patterns (GAME_BIBLE §6 speeds). Each gait gives a stride length per cycle,
 * a duty factor (fraction of the cycle a hoof is on the ground) and each leg's footfall offset in the cycle:
 *   walk   4-beat lateral:  LH 0, LF 0.25, RH 0.5, RF 0.75
 *   trot   2-beat diagonal: RF+LH 0, LF+RH 0.5
 *   canter 3-beat (right lead): LH 0, RH+LF 0.22, RF 0.42, then a moment of suspension
 *   gallop 4-beat (right lead): LH 0, RH 0.12, LF 0.42, RF 0.52, then suspension
 * Leg order everywhere is RF, LF, RH, LH. Pure data and maths (unit-tested in Node).
 *
 * Part 25: strides fit the rig's legs (a 15-hand horse: walk 1.75 m, trot 2.8 m, canter 3.9 m, gallop 5.8 m, so the
 * cadence is about 1.1, 1.5, 1.95 and 2.15 strides a second), and each gait carries the joint and body motion the
 * animator needs: how far the knee (carpus), hock and fetlock fold in the swing, how high the forearm and gaskin
 * lift, how far the hoof breaks over before it leaves the ground, how much the body sinks at mid-stance, rocks and
 * flexes, and how the neck moves.
 *   crouch  body lower while moving (m)        comp   extra sink at mid-stance in the bouncing gaits (m)
 *   air     lift while no hoof is down (m)     roll   side-to-side sway (deg)
 *   knee    carpal fold in the swing (deg)     elbow  forearm lift in the swing (deg)
 *   hock    hock fold in the swing (deg)       stifle gaskin lift in the swing (deg)
 *   fet     fetlock fold in the swing (deg)    brk    breakover: heel lift before the hoof leaves (deg)
 *   slide   how far the shoulder blade follows the hoof (fraction)
 * Waveforms (summed per gait by weight, so a blend never mixes one-beat and two-beat rhythms):
 *   pitch/pitchPh  rocking (deg) and the phase of the nose-up peak   flex/flexPh  spine rounding (deg) and its phase
 *   neck/neckN/neckPh  neck swing (deg), beats per stride, phase of the high point
 */
export const TUNING = {
  speeds: { walk: 1.9, trot: 4.3, canter: 7.6, gallop: 12.5 },
  bands: [[2.4, 3.1], [5.3, 6.3], [9.3, 10.5]], // walk→trot, trot→canter, canter→gallop blend ranges (m/s)
};

export const GAITS = Object.freeze({
  walk: { L: 1.75, duty: 0.62, off: [0.75, 0.25, 0.5, 0.0], crouch: 0.03, comp: 0.0, air: 0, roll: 1.4, knee: 46, elbow: 16, hock: 30, stifle: 10, fet: 36, brk: 22, slide: 0.28, tail: 4,
    pitch: 0.6, pitchPh: 0.1, flex: 1.0, flexPh: 0.0, neck: 5, neckN: 2, neckPh: 0.55 },
  trot: { L: 2.8, duty: 0.42, off: [0.0, 0.5, 0.5, 0.0], crouch: 0.05, comp: 0.035, air: 0.012, roll: 1.0, knee: 84, elbow: 28, hock: 48, stifle: 16, fet: 60, brk: 32, slide: 0.3, tail: 14,
    pitch: 0.5, pitchPh: 0.0, flex: 1.5, flexPh: 0.0, neck: 2, neckN: 2, neckPh: 0.46 },
  canter: { L: 3.9, duty: 0.38, off: [0.42, 0.22, 0.22, 0.0], crouch: 0.08, comp: 0.04, air: 0.02, roll: 1.2, knee: 92, elbow: 32, hock: 54, stifle: 20, fet: 70, brk: 38, slide: 0.32, tail: 26,
    pitch: 5, pitchPh: 0.16, flex: 4, flexPh: 0.12, neck: 8, neckN: 1, neckPh: 0.16 },
  gallop: { L: 5.8, duty: 0.27, off: [0.52, 0.42, 0.12, 0.0], crouch: 0.11, comp: 0.05, air: 0.03, roll: 1.0, knee: 102, elbow: 38, hock: 62, stifle: 24, fet: 78, brk: 45, slide: 0.34, tail: 38,
    pitch: 4, pitchPh: 0.2, flex: 7, flexPh: 0.14, neck: 10, neckN: 1, neckPh: 0.2 },
});
export const GAIT_NAMES = Object.freeze(['walk', 'trot', 'canter', 'gallop']);
const KEYS = ['L', 'duty', 'crouch', 'comp', 'air', 'roll', 'knee', 'elbow', 'hock', 'stifle', 'fet', 'brk', 'slide', 'tail'];

/** Weights of walk/trot/canter/gallop for a speed (m/s). */
export function gaitWeights(speed, out = [0, 0, 0, 0]) {
  out.fill(0);
  const B = TUNING.bands;
  let i = 0;
  while (i < 3 && speed > B[i][1]) i++;
  if (i < 3 && speed > B[i][0]) { const t = (speed - B[i][0]) / (B[i][1] - B[i][0]); out[i] = 1 - t; out[i + 1] = t; } else out[i] = 1;
  return out;
}
/** Shortest signed difference between two phases in [0, 1). */
export const phaseDiff = (a, b) => { let d = (b - a) % 1; if (d > 0.5) d -= 1; if (d <= -0.5) d += 1; return d; };

/** Blended gait parameters (offsets interpolate around the cycle). Writes into `out`. */
export function blendGaits(w, out) {
  out.off = out.off || [0, 0, 0, 0];
  for (const k of KEYS) out[k] = 0;
  let first = -1;
  for (let g = 0; g < 4; g++) {
    if (w[g] <= 0) continue;
    const G = GAITS[GAIT_NAMES[g]];
    for (const k of KEYS) out[k] += G[k] * w[g];
    if (first < 0) { first = g; for (let l = 0; l < 4; l++) out.off[l] = G.off[l]; }
    else for (let l = 0; l < 4; l++) out.off[l] = (out.off[l] + phaseDiff(out.off[l], G.off[l]) * w[g] / (w[first] + w[g]) + 1) % 1;
  }
  out.gait = GAIT_NAMES[w.indexOf(Math.max(...w))];
  return out;
}

/**
 * Part 25: a gait waveform summed over the gaits by weight (so a blend never mixes rhythms): `amp` and `ph` name the
 * amplitude and phase keys, `n` the beats per stride (a number, or a key). Returns amp · cos(2π · n · (phase − ph)).
 */
export function gaitWave(w, phase, amp, ph, n = 1) {
  let v = 0;
  for (let g = 0; g < 4; g++) {
    if (w[g] <= 0) continue;
    const G = GAITS[GAIT_NAMES[g]], k = typeof n === 'string' ? G[n] : n;
    v += w[g] * G[amp] * Math.cos(2 * Math.PI * k * (phase - G[ph]));
  }
  return v;
}

/** Is leg `l` in stance at cycle phase `phase` for gait parameters P? Returns [stance, progress 0..1]. */
export function legPhase(P, l, phase) {
  const psi = (phase - P.off[l] + 2) % 1;
  return psi < P.duty ? [true, psi / P.duty, psi] : [false, (psi - P.duty) / (1 - P.duty), psi];
}
