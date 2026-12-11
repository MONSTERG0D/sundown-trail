import { RNG } from '../../core/utils/rng.js';

/**
 * Part 25b: no two people move alike. Each person gets a motion style from their look (sex, age, build) and a
 * seed: stride, arm swing, hip sway, bounce, posture, head carriage, how they stand and how restless they are.
 * IdleLife is what a person does while standing: shifting weight from leg to leg (contrapposto), glancing
 * around, small fidgets (a shrug, a neck stretch, a look at the ground, a stretch of the back) and a layer of
 * slow noise so nothing is ever perfectly still or perfectly periodic.
 */
export const TUNING = {
  spread: { stride: 0.07, arm: 0.3, elbow: 0.25, sway: 0.35, bob: 0.3, width: 0.18, slouch: 5, headTilt: 2.5, chin: 3, toeOut: 4 },
  female: { sway: 1.7, roll: 1.6, width: 0.72, arm: 0.85, abduct: 0.55, stride: 0.94 },
  old: { stride: 0.12, arm: 0.35, slouch: 7, bob: 0.3 }, // at the oldest
  idle: {
    shiftEvery: [3.5, 9], shiftOmega: 2.6, shift: 0.032, drop: 0.012, hipRoll: 4.5, spineRoll: 3, chestRoll: 2.5, headRoll: 1.5, heel: 0.14,
    glanceEvery: [1.6, 5.5], glanceHold: [0.7, 2.6], glanceYaw: 55, glancePitch: 9, glanceOmega: 10, chestFollow: 0.15,
    fidgetEvery: [7, 18], fidgetDur: [1.4, 2.6],
  },
  noise: { head: [2.4, 1.4, 0.8], chest: [0.6, 0.8, 0.8], arm: 2.2, elbow: 3, fingers: 7, moving: 0.45 },
  arms: { omega: 13, zeta: 0.55, elbowOmega: 17, inertia: 3, maxStep: 1 / 60 },
  // how people rest their arms while standing, chosen per person (weights by role and sex); they drop them now and then
  restPoses: {
    man: { none: 3, hips: 1.5, belt: 2, behind: 1.5, crossed: 1.5, clasp: 0.5 },
    cowboy: { none: 2, belt: 3.5, hips: 1.5, crossed: 1.5 },
    law: { none: 1, belt: 2.5, behind: 2, hips: 1.5, crossed: 1 },
    woman: { none: 3, clasp: 3, hips: 1.2, crossed: 1.5, behind: 0.8 },
    old: { none: 2, behind: 3, clasp: 1.5 },
  },
  restOn: [14, 40], restOff: [5, 16], restOmega: 3.2,
};

/**
 * Wrist targets in model space relative to the hips joint (x right, y up, z back; the left arm mirrors x) and the
 * direction each elbow points; `crossed` has its own left target so the forearms lie one over the other.
 */
export const REST_POSES = Object.freeze({
  hips: { hand: [0.2, 0.07, -0.015], pole: [0.9, 0.05, 0.35], wrist: [0, 0, -25], fingers: -20 },
  belt: { hand: [0.125, 0.045, -0.14], pole: [0.75, -0.3, 0.45], wrist: [-10, 0, 0], fingers: -60 },
  behind: { hand: [0.06, 0.04, 0.17], pole: [0.55, -0.25, 0.8], wrist: [0, 0, 0], fingers: -45 },
  clasp: { hand: [0.035, 0.01, -0.15], pole: [0.5, -0.45, 0.35], wrist: [0, 0, 0], fingers: -40 },
  crossed: { hand: [-0.035, 0.325, -0.2], handL: [0.045, 0.37, -0.168], pole: [0.5, -0.75, -0.25], wrist: [0, 0, 18], fingers: -40 },
});

/** Eli: a little wider and steadier than most, with a loose arm swing. */
export const HERO_STYLE = Object.freeze({
  stride: 1.03, arm: 1.05, elbow: 1, sway: 0.9, roll: 1, bob: 1, width: 1.08, abduct: 1, slouch: 1.5, headTilt: 0, chin: 0, toeOut: 2,
  weightBias: 0.25, restless: 0.7, talkRate: 1, talkHand: 'R', phase: 17.3, restPose: null,
});

/** A person's motion style from their look; the same look always moves the same way. */
export function makeStyle(look = {}, seed = '') {
  const r = new RNG(`style:${seed}`), S = TUNING.spread, f = look.sex === 'f';
  const old = Math.max(0, Math.min(1, ((look.age ?? 0.4) - 0.55) / 0.4)); // 0 until middle age, 1 at the oldest
  const u = () => r.range(-1, 1);
  const st = {
    stride: 1 + u() * S.stride - old * TUNING.old.stride,
    arm: (1 + u() * S.arm) * (1 - old * TUNING.old.arm),
    elbow: 1 + u() * S.elbow,
    sway: 1 + u() * S.sway, roll: 1,
    bob: (1 + u() * S.bob) * (1 - old * TUNING.old.bob),
    width: 1 + u() * S.width, abduct: 1,
    slouch: u() * S.slouch + old * TUNING.old.slouch, // degrees of forward chest
    headTilt: u() * S.headTilt, chin: u() * S.chin, toeOut: u() * S.toeOut,
    weightBias: r.range(-0.6, 0.6), // the leg they prefer to stand on
    restless: r.range(0.6, 1.4), // how often they glance and fidget
    talkRate: r.range(0.85, 1.15), talkHand: r.chance(0.25) ? 'L' : 'R',
    phase: r.range(0, 100), // noise offsets
  };
  if (f) { const F = TUNING.female; st.sway *= F.sway; st.roll = F.roll; st.width *= F.width; st.arm *= F.arm; st.abduct = F.abduct; st.stride *= F.stride; }
  if ((look.build ?? 1) > 1.1) { st.width *= 1.12; st.sway *= 1.2; }
  const role = look.role || '', P = TUNING.restPoses;
  const table = old > 0.6 ? P.old : f ? P.woman : /marshal|sheriff|deputy|law/.test(role) ? P.law : /cowboy|ranch|drover|outlaw|gang/.test(role) ? P.cowboy : P.man;
  let sum = 0; for (const k in table) sum += table[k];
  let x = r.next() * sum; st.restPose = 'none';
  for (const k in table) { x -= table[k]; if (x <= 0) { st.restPose = k; break; } }
  if (st.restPose === 'none') st.restPose = null;
  return st;
}

/** Slow quasi-periodic noise in −1..1 (three incommensurate sines), cheap and allocation-free. */
export function wobble(t, k) { return 0.55 * Math.sin(t * 0.71 + k) + 0.3 * Math.sin(t * 1.37 + k * 2.3) + 0.15 * Math.sin(t * 2.93 + k * 4.1); }

const FIDGETS = ['shrug', 'neck', 'lookDown', 'stretch', 'shrug', 'neck'];

/** What a standing person does with their weight, eyes and shoulders. Outputs are read by HumanAnimator. */
export class IdleLife {
  constructor(style) {
    this.st = style;
    const r = this.r = new RNG(`idle:${style.phase}`);
    this.w = { x: style.weightBias * 0.5, v: 0 }; this.wTarget = style.weightBias;
    this.tShift = r.range(1, 4);
    this.gy = { x: 0, v: 0 }; this.gp = { x: 0, v: 0 }; this.gTarget = [0, 0]; this.tGlance = r.range(0.5, 3); this.glancing = false;
    this.fidget = null; this.fT = 0; this.fDur = 1; this.tFidget = r.range(3, 10);
  }
  reset() { this.gy.x = this.gy.v = this.gp.x = this.gp.v = 0; this.fidget = null; }

  /** @param {number} dt @param {number} idleW 0 walking … 1 standing @param {boolean} free no look target, aim or talk */
  update(dt, idleW, free) {
    const T = TUNING.idle, r = this.r, st = this.st, pace = st.restless;
    // weight shifts: mostly onto the favourite leg, sometimes square, sometimes the other
    this.tShift -= dt * pace;
    if (this.tShift <= 0) {
      this.tShift = r.range(T.shiftEvery[0], T.shiftEvery[1]);
      const p = r.next();
      this.wTarget = p < 0.5 ? Math.sign(st.weightBias || 1) * r.range(0.6, 1) : p < 0.8 ? -Math.sign(st.weightBias || 1) * r.range(0.5, 0.9) : r.range(-0.2, 0.2);
    }
    spring(this.w, idleW > 0.5 ? this.wTarget : 0, T.shiftOmega, dt);
    // glances: look somewhere for a moment, then back ahead
    this.tGlance -= dt * pace;
    if (this.tGlance <= 0) {
      if (this.glancing || !free) { this.gTarget[0] = 0; this.gTarget[1] = 0; this.glancing = false; this.tGlance = r.range(T.glanceEvery[0], T.glanceEvery[1]); }
      else {
        const wide = r.chance(0.35) ? 1 : 0.45, walk = idleW < 0.5 ? 0.4 : 1;
        this.gTarget[0] = r.range(-1, 1) * T.glanceYaw * wide * walk;
        this.gTarget[1] = r.range(-0.6, 1) * T.glancePitch * walk;
        this.glancing = true; this.tGlance = r.range(T.glanceHold[0], T.glanceHold[1]);
      }
    }
    if (!free) { this.gTarget[0] = 0; this.gTarget[1] = 0; }
    spring(this.gy, this.gTarget[0], T.glanceOmega, dt); spring(this.gp, this.gTarget[1], T.glanceOmega, dt);
    // fidgets, only while standing still and free
    if (this.fidget) { this.fT += dt / this.fDur; if (this.fT >= 1) this.fidget = null; }
    else {
      this.tFidget -= dt * pace * idleW;
      if (this.tFidget <= 0 && free && idleW > 0.9) {
        this.fidget = r.pick(FIDGETS); this.fT = 0; this.fDur = r.range(T.fidgetDur[0], T.fidgetDur[1]); this.fSide = r.sign();
        this.tFidget = r.range(T.fidgetEvery[0], T.fidgetEvery[1]);
      }
    }
  }

  /** Envelope of the current fidget: 0 → 1 → 0 with soft ends. */
  get fEnv() { const t = this.fT; return this.fidget ? Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 2 : 0; }
}

/** Critically damped spring on {x, v}. */
function spring(s, target, omega, dt) {
  const e = Math.exp(-omega * dt), c = s.x - target, tmp = (s.v + omega * c) * dt;
  s.v = (s.v - omega * tmp) * e; s.x = target + (c + tmp) * e;
}

/**
 * Arms that lag a little behind the swing and keep moving when the body stops (underdamped springs, in degrees).
 * `targets` are the four channels' x angles [upperR, upperL, lowerR, lowerL]; `accZ` is the body's forward deceleration.
 */
export class ArmSprings {
  constructor() { this.s = [0, 0, 0, 0].map(() => ({ x: 0, v: 0 })); this.ready = false; }
  reset() { this.ready = false; }
  update(dt, targets, accZ) {
    const T = TUNING.arms;
    if (!this.ready) { for (let i = 0; i < 4; i++) { this.s[i].x = targets[i]; this.s[i].v = 0; } this.ready = true; return; }
    const n = Math.max(1, Math.ceil(dt / T.maxStep)), h = dt / n;
    for (let i = 0; i < 4; i++) {
      const s = this.s[i], om = i < 2 ? T.omega : T.elbowOmega, push = i < 2 ? accZ * T.inertia * om * om : 0;
      for (let k = 0; k < n; k++) {
        const a = -om * om * (s.x - targets[i]) - 2 * T.zeta * om * s.v + push;
        s.v += a * h; s.x += s.v * h;
      }
      if (!Number.isFinite(s.x)) { s.x = targets[i]; s.v = 0; }
      targets[i] = s.x;
    }
  }
}
