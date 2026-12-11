import { HBONES, HB, HOFFSET, HREST, HPARENT, HOOF, LEGS } from './rig/HorseBones.js';
import { gaitWeights, blendGaits, legPhase, gaitWave, TUNING as GAIT_TUNING } from './anim/Gaits.js';
import { HORSE_CLIPS } from './anim/HorseClips.js';
import { sampleTrack, smooth01, smoother01 } from '../characters/anim/Curves.js';
import { qFromEuler, qMul, qSlerp, qIdentity, qInvert, qRotate, qAxisAngle } from '../characters/anim/QMath.js';
import { springStep } from '../core/utils/math.js';
import { Ragdoll } from '../characters/anim/Secondary.js';

/**
 * Drives a HorseRig. Gaits are procedural: the cycle phase advances by distance ÷ stride, and each leg follows its
 * footfall offset (walk 4-beat, trot diagonal, canter 3-beat, gallop 4-beat).
 *
 * Part 25 rewrote the legs and the body, which used to slam the body down whenever a hoof was out of reach (the
 * jerky, stick-legged look). Now:
 * - Each leg is solved in its own side plane as a real limb. In stance a front leg is a straight column below the
 *   elbow (the knee never buckles under weight) and the shoulder and elbow take up the length; a hind leg bends at
 *   the stifle and the hock together (the reciprocal apparatus). Stance hooves are locked to the ground in world
 *   space and break over before they leave it (heel up, rolling over the toe).
 * - Swings are driven joint by joint: from the pose the leg left the ground in to the pose it will land in, while
 *   the knee (carpus) or hock folds, the forearm or gaskin lifts and the fetlock flips the sole back, then the leg
 *   unfolds and lands exactly on its mark.
 * - The front and back of the body each ride as high as their stance legs can reach (a weighted average that fades
 *   legs in and out at touchdown and lift-off), through a critically damped spring. So the walk vaults over straight
 *   legs, the trot sinks at mid-stance, the canter rocks and the gallop lowers and stretches, all without a jolt.
 *   Gait waveforms add the rocking, spine rounding, sway and neck motion; turns add lean, spine bend and a head that
 *   looks into the turn; speeding up lifts the forehand.
 * - The shoulder blade slides with the front leg (the thoracic sling), which is how a real horse reaches.
 * Head, tail, mane and ears run on springs. Actions (rear, buck, skid, jump, stumble, panic, graze, shake) are
 * keyframed clips, death is a sideways ragdoll-lite, and every change is inertially blended (no pops).
 */
export const TUNING = {
  velSmoothing: 8, turnStepGain: 0.75, moveOn: 0.15, moveOff: 0.08,
  hoofLock: 0.7, rollGain: 0.012, rollMax: 9,
  stepPlanted: { threshold: 0.18, duration: 0.34, height: 0.1, knee: 35 },
  tail: { omega: 6, swish: 12 }, mane: { omega: 7 }, ears: { twitchMin: 1.5, twitchMax: 5 },
  idleEvery: [9, 18], groundClamp: 0.9,
  // Part 25
  bodyOmega: 24, // how fast each end of the body follows its legs (rad/s, critically damped)
  reach: 0.998, // fraction of a leg's full length the body may use
  suspendW: 0.12, // weight of the in-the-air height (keeps the blend continuous when the last hoof lifts)
  accelPitch: 0.35, // degrees of nose-up per m/s² of acceleration
  headLead: 0.3, // seconds the head looks ahead into a turn
  bend: 0.05, // spine bend into a turn (degrees per degree/s of turning), scaled by speed
  slideMax: 0.16, // how far the shoulder blade may slide (m)
  aheadFront: 0.4, aheadHind: 0.44, // share of the stance a hoof lands ahead of its neutral point
  // Part 25d: standing life: resting a hind leg on its toe (the hip drops, the head lowers, the ears go slack),
  // pawing with a front hoof, looking around
  rest: { after: [3, 7], hold: [8, 22], square: [4, 12], pitch: 42, roll: 4, drop: 0.015, head: 7, omega: 3, release: 9 },
  paw: { every: [22, 55], scrapes: 3, period: 0.75, lift: 0.1, reach: 0.15 },
  glance: { every: [3, 9], hold: [1.2, 3.5], yaw: 38, pitch: 10, omega: 4 },
};

const N = HBONES.length, DEG = Math.PI / 180, RAD = 180 / Math.PI;
const CORONET_Y = 0.07; // coronet above the ground at rest
const TOE = [-0.07, -0.1]; // toe relative to the coronet (y, z): breakover rolls the hoof over this point
const ID = new Float32Array([0, 0, 0, 1]);
const _q = new Float32Array(4), _q2 = new Float32Array(4), _inv = new Float32Array(4);
const _v = [0, 0, 0], _w2 = [0, 0], _sol = [0, 0, 0, 0, 0];

// ---------------------------------------------------------------- leg geometry in the side plane
// angles: 0 = straight down, positive = toward −Z (forward); positions are [y, z]
const P2 = (i) => [HREST[i * 3 + 1], HREST[i * 3 + 2]];
const ang = (a, b) => Math.atan2(-(b[1] - a[1]), -(b[0] - a[0]));
const len2 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Length of the chord over two segments whose directions differ by `r`, and its angle from the first segment. */
const chordLen = (l1, l2, r) => Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(r));
const chordAng = (l1, l2, r) => Math.atan2(l2 * Math.sin(r), l1 + l2 * Math.cos(r));
/** A bump that rises from 0 at p = 0 to 1 at p = peak and back to 0 at p = 1. */
function bump(p, peak) {
  if (p <= 0 || p >= 1) return 0;
  const u = p < peak ? 0.5 * p / peak : 0.5 + 0.5 * (p - peak) / (1 - peak);
  return Math.sin(Math.PI * u);
}

export const LEG2 = Object.freeze(LEGS.map((leg) => {
  const t = P2(leg.top), a = P2(leg.a), b = P2(leg.b), c = P2(leg.c);
  const l0 = len2(t, a), l1 = len2(a, b), l2 = len2(b, c);
  const r0 = ang(t, a), r1 = ang(a, b), r2 = ang(b, c), rho = r2 - r1;
  const hoof = leg.front ? HOOF.front : HOOF.hind; // fetlock → coronet
  const base = [HREST[leg.c * 3] + hoof[0], 0, HREST[leg.c * 3 + 2] + hoof[2]]; // coronet ground point at rest
  const lc = chordLen(l1, l2, rho);
  return Object.freeze({ l0, l1, l2, r0, r1, r2, rho, hoof, base, top: t, reach: (l0 + lc) * TUNING.reach, natural: len2(t, c), fold: leg.front ? -1 : 1, ahead: leg.front ? TUNING.aheadFront : TUNING.aheadHind });
}));
const PIVOT_Y = [LEG2[0].top[0], LEG2[2].top[0]]; // withers and hips at rest
const PIVOT_Z = [LEG2[0].top[1], LEG2[2].top[1]];
const PITCH_R = Math.hypot(PIVOT_Y[0] - PIVOT_Y[1], PIVOT_Z[1] - PIVOT_Z[0]), PITCH_A = Math.atan2(PIVOT_Y[0] - PIVOT_Y[1], PIVOT_Z[1] - PIVOT_Z[0]);

/**
 * Solves one leg in its side plane. P pivot [y, z], T fetlock target [y, z], rel = angle of the lowest segment
 * relative to the middle one (front: the knee, 0 = straight; hind: the hock). The middle joint (elbow or stifle)
 * sits forward of the pivot-target line. Writes [a0, a1, a2, reachedY, reachedZ] into out (absolute angles).
 * Returns how far the target is out of reach (m, 0 when reachable).
 */
export function solveLeg(G, P, T, rel, out) {
  const lc = chordLen(G.l1, G.l2, rel), beta = chordAng(G.l1, G.l2, rel);
  const dy = T[0] - P[0], dz = T[1] - P[1];
  let d = Math.hypot(dy, dz);
  const maxD = (G.l0 + lc) * 0.9995, minD = Math.abs(G.l0 - lc) + 1e-3, miss = Math.max(0, d - maxD);
  const aPT = d > 1e-6 ? Math.atan2(-dz, -dy) : 0;
  d = Math.min(maxD, Math.max(minD, d));
  const cosA = Math.max(-1, Math.min(1, (G.l0 * G.l0 + d * d - lc * lc) / (2 * G.l0 * d)));
  const a0 = aPT + Math.acos(cosA);
  const my = P[0] - Math.cos(a0) * G.l0, mz = P[1] - Math.sin(a0) * G.l0;
  const ey = P[0] - Math.cos(aPT) * d, ez = P[1] - Math.sin(aPT) * d;
  const ac = Math.atan2(-(ez - mz), -(ey - my));
  out[0] = a0; out[1] = ac - beta; out[2] = out[1] + rel; out[3] = ey; out[4] = ez;
  return miss;
}

export class HorseAnimator {
  constructor(rig) {
    this.rig = rig; this.bones = rig.bones;
    this.Q = new Float32Array(N * 4); this.OUT = new Float32Array(N * 4); this.DELTA = new Float32Array(N * 4);
    this.MQ = new Float32Array(N * 4); this.MP = new Float32Array(N * 3); // model-space transforms
    this.EU = new Float32Array(N * 3);
    this.slide = new Float32Array(N); // Part 25: shoulder-blade slide along z (front legs)
    for (let i = 0; i < N; i++) { qIdentity(this.Q, i * 4); qIdentity(this.OUT, i * 4); }
    this.rootE = [0, 0, 0]; this.rootPos = [0, 0, 0]; this.rootQ = new Float32Array([0, 0, 0, 1]); this.pelvis = [0, 0, 0];
    this.outRootQ = new Float32Array([0, 0, 0, 1]); this.outRootPos = [0, 0, 0]; this.outPelvis = [0, 0, 0];
    this.dRootQ = new Float32Array([0, 0, 0, 1]); this.dRootPos = [0, 0, 0]; this.dPelvis = [0, 0, 0];
    this.phase = 0; this.moveW = 0; this.speed = 0; this.vel = [0, 0, 0]; this.acc = [0, 0, 0]; this.yawRate = 0;
    this.w = [1, 0, 0, 0]; this.P = blendGaits(this.w, {}); this.gait = 'idle';
    this.hooves = LEGS.map((leg, l) => ({
      stance: true, wx: 0, wz: 0, ox: 0, oz: 0, mode: 'plant', t: 0, fx: 0, fz: 0, tx: 0, tz: 0, g: 0, slope: 0, lift: 0, flex: 0, lx: 0, lz: 0,
      tgx: LEG2[l].base[0], tgz: LEG2[l].base[2], prog: 0, pitch: 0, ang: [LEG2[l].r0, LEG2[l].r1, LEG2[l].r2], lo: [LEG2[l].r0, LEG2[l].r1, LEG2[l].r2], loPitch: 0, loRel: 0,
      T: [0, 0], wgt: 0,
    }));
    this.body = { f: { x: PIVOT_Y[0], v: 0 }, r: { x: PIVOT_Y[1], v: 0 } };
    this.bodyPitch = 0; this.bodyRoll = 0; this.bodyDrop = 0; this.lean = 0; this.accPitch = 0; this.bendYaw = 0;
    this.action = null; this.state = 'idle'; this._first = true; this._last = null; this._time = Math.random() * 50;
    this.tail = [{ x: 0, v: 0 }, { x: 0, v: 0 }, { x: 0, v: 0 }]; this.tailRoll = { x: 0, v: 0 }; this.mane = { x: 0, v: 0 };
    this.ears = [0, 0]; this.earT = [1, 2]; this.earTarget = [0, 0];
    this.rag = new Ragdoll(); this._idleT = 12; this.headLook = 0;
    // Part 25d: standing life
    this.rest = { leg: -1, w: { x: 0, v: 0 }, t: 4 + Math.random() * 4, on: false };
    this.paw = { leg: -1, t: 0, next: 15 + Math.random() * 30 };
    this.glance = { y: { x: 0, v: 0 }, p: { x: 0, v: 0 }, ty: 0, tp: 0, t: 2 + Math.random() * 4, on: false };
    this.ridden = false; // Added in Part 5: set by the horse system each frame (no grazing with a rider)
    this._fadePending = 0; this._fadeT = 0; this._fadeDur = 0; this._hasOut = false;
    this.onStep = null; this._prevStance = [true, true, true, true];
    this.weights = { gait: 'idle', w: this.w, moveW: 0, speed: 0, phase: 0, stance: [1, 1, 1, 1], action: null, ragdoll: 0 };
    this.stats = { miss: 0 }; // Part 25: how far the worst hoof fell short of its mark this frame (m)
    this.xf = { yaw: 0, x: 0, z: 0, s: 1,
      toWorld(lx, lz, o) { const c = Math.cos(this.yaw), sn = Math.sin(this.yaw); o[0] = this.x + (lx * c + lz * sn) * this.s; o[1] = this.z + (-lx * sn + lz * c) * this.s; return o; },
      toLocal(wx, wz, o) { const c = Math.cos(this.yaw), sn = Math.sin(this.yaw), dx = (wx - this.x) / this.s, dz = (wz - this.z) / this.s; o[0] = dx * c - dz * sn; o[1] = dx * sn + dz * c; return o; },
    };
  }

  // ---------- API
  /** Plays an action clip (rear, panic, buck, skid, jump, stumble, graze, shake). Returns false if unknown. */
  play(name, { onEnd = null, speed = 1 } = {}) {
    const clip = HORSE_CLIPS[name];
    if (!clip || this.rag.active) return false;
    this.action = { clip, t: 0, rate: speed, onEnd };
    this.state = name; this._fade(clip.fade);
    return true;
  }
  stopAction(fade = 0.25) { if (!this.action) return; this.action = null; this.state = 'idle'; this._fade(fade); }
  /** Falls on its side. `side` +1 rolls to the right. */
  die(side = 1) { this.action = null; this.rag.start([side, 0, 0], 0.6); this.state = 'death'; this._fade(0.15); }
  revive() { this.rag.stop(); this.state = 'idle'; this._fade(0.5); }
  teleported() { this._last = null; this._first = true; }
  _fade(s) { if (this._hasOut) this._fadePending = Math.max(this._fadePending, s); }

  /** @param {number} dt @param {{x, y, z, yaw, scale, ground(x, z), lod, headYaw?}} env */
  update(dt, env) {
    if (!(dt > 0)) return;
    const xf = this.xf;
    xf.yaw = env.yaw; xf.x = env.x; xf.z = env.z; xf.s = env.scale || 1; this._envY = env.y;
    this._measure(dt, env);
    dt = Math.min(dt, 0.1); this._time += dt;
    this.EU.fill(0); this.rootE.fill(0); this.rootPos.fill(0); this.pelvis.fill(0); this.slide.fill(0);
    // ---------- gait
    const turnSpeed = Math.abs(this.yawRate) * TUNING.turnStepGain;
    const drive = Math.max(this.speed, turnSpeed);
    const moving = drive > (this.moveW > 0.5 ? TUNING.moveOff : TUNING.moveOn);
    this.moveW += ((moving ? 1 : 0) - this.moveW) * (1 - Math.exp(-6 * dt));
    gaitWeights(this.speed, this.w);
    const P = blendGaits(this.w, this.P);
    this._L = P.L * Math.min(1, 0.55 + 0.45 * this.speed / GAIT_TUNING.speeds.walk);
    if (moving) this.phase = (this.phase + drive * dt / this._L) % 1;
    this.gait = this.moveW < 0.2 ? 'idle' : P.gait;
    let feet = 'plant';
    // ---------- action clip
    if (this.action) {
      const a = this.action;
      a.t += dt * a.rate / a.clip.dur;
      if (a.t >= 1) { const cb = a.onEnd; this.action = null; this.state = 'idle'; this._fade(0.25); cb?.(a.clip.name); }
      else {
        for (const tr of a.clip.tracks) {
          if (tr.kind === 'bone') sampleTrack(tr.track, a.t, this.EU, tr.bone * 3);
          else sampleTrack(tr.track, a.t, tr.kind === 'root' ? this.rootE : tr.kind === 'rootPos' ? this.rootPos : this.pelvis, 0);
        }
        feet = a.clip.feet;
      }
    }
    const gaitMode = moving && this.moveW > 0.25;
    if (gaitMode !== this._gaitModePrev && this._gaitModePrev !== undefined) this._fade(0.3); // starting off or pulling up: ease between the gait and the planted stance
    this._gaitModePrev = gaitMode;
    this._hooves(dt, P, gaitMode, env);
    this._body(dt, P, env, !this.action && !this.rag.active, gaitMode);
    for (let i = 0; i < N; i++) qFromEuler(this.Q, i * 4, this.EU[i * 3], this.EU[i * 3 + 1], this.EU[i * 3 + 2]);
    qFromEuler(this.rootQ, 0, this.rootE[0], this.rootE[1], this.rootE[2]);
    // ---------- ragdoll-lite death (rolls onto its side)
    if (this.rag.active) {
      this.rag.update(dt);
      const r = this.rag;
      qAxisAngle(this.rootQ, 0, 0, 0, -r.dir[0], r.angle); // roll about the long axis
      this.rootPos[1] = 0.3 * Math.sin(r.angle) - 0.05; this.rootPos[0] = r.dir[0] * 0.5 * Math.sin(r.angle);
      qFromEuler(_q, 0, -10, 0, r.dir[0] * 25); qSlerp(this.Q, HB.neck1 * 4, this.Q, HB.neck1 * 4, _q, 0, r.limp);
      feet = 'fk';
    }
    this.legsIK = feet;
    if (feet !== 'fk' && (env.lod ?? 0) < 3) this._legs(feet, P, gaitMode);
    this._springs(dt, P);
    this._blendOut(dt);
    this._write();
    const w = this.weights;
    w.gait = this.gait; w.moveW = this.moveW; w.speed = this.speed; w.phase = this.phase; w.action = this.action?.clip.name || null; w.ragdoll = this.rag.active ? this.rag.limp : 0;
    for (let l = 0; l < 4; l++) w.stance[l] = this.hooves[l].stance ? 1 : 0;
  }

  _measure(dt, env) {
    if (!this._last) { this._last = [env.x, env.y, env.z]; this._lastYaw = env.yaw; this.vel.fill(0); this.speed = 0; return; }
    const dx = env.x - this._last[0], dz = env.z - this._last[2];
    if (Math.hypot(dx, dz) > 6) { this._last = [env.x, env.y, env.z]; this._first = true; return; }
    const c = Math.cos(env.yaw), sn = Math.sin(env.yaw), s = env.scale || 1;
    const lx = (dx * c - dz * sn) / s / dt, lz = (dx * sn + dz * c) / s / dt, k = 1 - Math.exp(-TUNING.velSmoothing * dt);
    const nvx = this.vel[0] + (lx - this.vel[0]) * k, nvz = this.vel[2] + (lz - this.vel[2]) * k;
    this.acc[0] += ((nvx - this.vel[0]) / dt - this.acc[0]) * k; this.acc[2] += ((nvz - this.vel[2]) / dt - this.acc[2]) * k;
    this.vel[0] = nvx; this.vel[2] = nvz; this.speed = Math.hypot(nvx, nvz);
    let dy = env.yaw - this._lastYaw; if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI;
    this.yawRate += (dy / dt - this.yawRate) * k;
    this._last[0] = env.x; this._last[1] = env.y; this._last[2] = env.z; this._lastYaw = env.yaw;
  }

  /** Coronet targets (model x, z), stance/swing progress, hoof pitch; stance hooves are world-locked. */
  _hooves(dt, P, gaitMode, env) {
    const xf = this.xf, s = xf.s, d = P.duty, L = this._L;
    const vl = Math.hypot(this.vel[0], this.vel[2]), dx = vl > 0.05 ? this.vel[0] / vl : 0, dz = vl > 0.05 ? this.vel[2] / vl : -1;
    const S = this.speed > 0.05 ? L * d : 0; // stance travel
    const st = TUNING.stepPlanted;
    for (let l = 0; l < 4; l++) {
      const G = LEG2[l], h = this.hooves[l], base = G.base;
      const [stance, prog] = legPhase(P, l, this.phase);
      h.prevProg = h.prog; h.prog = prog;
      let gx = base[0], gz = base[2], pitch = 0;
      if (gaitMode) {
        if (stance) {
          const along = S * (G.ahead - prog); gx += dx * along; gz += dz * along;
          if (!h.stance || this._first) {
            if (!h.stance && h.mode === 'gait' && (h.prevProg ?? 1) < 0.8) this._fade(0.12); // a gait change landed this hoof early: ease it down
            xf.toWorld(gx, gz, _w2); h.wx = _w2[0]; h.wz = _w2[1]; if (!this._first && !h.stance) this._footfall(l, env); h.stance = true;
          }
          xf.toLocal(h.wx, h.wz, _w2);
          if (Math.hypot(_w2[0] - gx, _w2[1] - gz) > TUNING.hoofLock) { xf.toWorld(gx, gz, _w2); h.wx = _w2[0]; h.wz = _w2[1]; xf.toLocal(h.wx, h.wz, _w2); }
          gx = _w2[0]; gz = _w2[1];
          pitch = -(P.brk * DEG) * smooth01((prog - 0.66) / 0.34); // breakover: heel up, rolling over the toe
        } else {
          if (h.stance) { h.lo[0] = h.ang[0]; h.lo[1] = h.ang[1]; h.lo[2] = h.ang[2]; h.loPitch = h.pitch; h.stance = false; }
          // landing mark: where the hoof will touch down (a horse lands a little less far ahead than it pushes behind)
          const along = S * G.ahead; gx += dx * along; gz += dz * along;
        }
        h.mode = 'gait'; h.lx = gx; h.lz = gz;
      } else {
        // standing: hooves stay put in the world and step back under the body when they drift
        if (h.mode !== 'plant' && h.mode !== 'step') {
          if (!h.stance) { xf.toWorld(base[0], base[2], _w2); } else xf.toWorld(h.lx || base[0], h.lz || base[2], _w2);
          h.wx = _w2[0]; h.wz = _w2[1]; h.mode = 'plant';
        }
        if (this._first) { xf.toWorld(base[0], base[2], _w2); h.wx = _w2[0]; h.wz = _w2[1]; }
        if (h.mode === 'step') {
          h.t += dt / st.duration; const k = smooth01(h.t);
          h.wx = h.fx + (h.tx - h.fx) * k; h.wz = h.fz + (h.tz - h.fz) * k;
          if (h.t >= 1) { h.mode = 'plant'; this._footfall(l, env); }
        }
        xf.toLocal(h.wx, h.wz, _w2); gx = _w2[0]; gz = _w2[1]; h.lx = gx; h.lz = gz; h.stance = h.mode !== 'step';
        // Part 25d: a resting hind hoof tips onto its toe; a pawing front hoof scrapes the ground
        h.lift = 0;
        if (l === this.rest.leg) pitch = -TUNING.rest.pitch * DEG * this.rest.w.x;
        if (l === this.paw.leg) {
          const W = TUNING.paw, u = (this.paw.t / W.period) % 1, env1 = Math.min(1, this.paw.t / 0.25, (W.scrapes * W.period - this.paw.t) / 0.25);
          const up = u < 0.45, k = up ? u / 0.45 : 1 - (u - 0.45) / 0.55;
          gz -= W.reach * k * Math.max(0, env1); h.lift = (up ? W.lift * Math.sin(Math.PI * k * 0.5 + Math.PI * 0.5 * (1 - k)) * Math.sin(Math.PI * u / 0.45) : 0.004) * Math.max(0, env1);
          pitch = (up ? -20 : -32) * DEG * Math.max(0, env1);
          if (this._pawU !== undefined && this._pawU < 0.45 && u >= 0.45) this._footfall(l, env); // the scrape lands
          this._pawU = u;
        }
      }
      h.tgx = gx; h.tgz = gz; h.pitch0 = pitch;
      // terrain under the hoof
      let g = 0, slope = 0;
      if (env.ground) {
        xf.toWorld(gx, gz, _w2);
        g = (env.ground(_w2[0], _w2[1]) - env.y) / s;
        if (Math.abs(g) > TUNING.groundClamp) g = 0;
        const fx = -Math.sin(xf.yaw) * 0.12 * s, fz = -Math.cos(xf.yaw) * 0.12 * s;
        slope = Math.atan2(env.ground(_w2[0] + fx, _w2[1] + fz) - env.ground(_w2[0] - fx, _w2[1] - fz), 0.24 * s);
        if (Math.abs(slope) > 0.7) slope = 0;
      }
      const k = 1 - Math.exp(-18 * dt);
      h.g += (g - h.g) * k; h.slope += (slope - h.slope) * k;
      // fetlock target (y, z) for the stance or landing pose: the coronet on the ground, the hoof rolled by `pitch`
      this._fetlock(l, h.slope + pitch, h.T);
    }
    // let one hoof at a time step back under the body when standing
    if (!gaitMode && !this._first && !this.hooves.some((h) => h.mode === 'step')) {
      let worst = -1, err = st.threshold;
      for (let l = 0; l < 4; l++) {
        if (l === this.paw.leg || (l === this.rest.leg && this.rest.w.x > 0.05)) continue;
        const h = this.hooves[l], b = LEG2[l].base;
        xf.toWorld(b[0], b[2], _w2);
        const e = Math.hypot(h.wx - _w2[0], h.wz - _w2[1]);
        if (e > err) { err = e; worst = l; h._tx = _w2[0]; h._tz = _w2[1]; }
      }
      if (worst >= 0) { const h = this.hooves[worst]; h.mode = 'step'; h.t = 0; h.fx = h.wx; h.fz = h.wz; h.tx = h._tx; h.tz = h._tz; }
    }
    this._first = false;
  }

  /** Fetlock position (model y, z) for hoof l with its coronet at the hoof target, the hoof pitched by `pitch` (toe up +). */
  _fetlock(l, pitch, out) {
    const h = this.hooves[l], G = LEG2[l];
    // breakover rolls the hoof about its toe; otherwise about the coronet's ground point
    const c = Math.cos(pitch), sn = Math.sin(pitch);
    let cy = h.g + CORONET_Y + (h.lift || 0), cz = h.tgz;
    if (pitch < 0) { const ty = cy + TOE[0], tz = cz + TOE[1], oy = -TOE[0], oz = -TOE[1]; cy = ty + oy * c - oz * sn; cz = tz + oy * sn + oz * c; }
    // fetlock = coronet − R(pitch)·(fetlock → coronet)
    const hy = G.hoof[1], hz = G.hoof[2];
    out[0] = cy - (hy * c - hz * sn); out[1] = cz - (hy * sn + hz * c);
    return out;
  }

  /** Body height from the stance legs, gait rocking and sway, turning lean and bend, neck and head. Euler degrees into EU. */
  _body(dt, P, env, free, gaitMode) {
    const E = this.EU, mw = this.moveW, w = this.w, ph = this.phase;
    const set = (b, x, y, z) => { E[b * 3] += x; E[b * 3 + 1] += y; E[b * 3 + 2] += z; };
    // ---------- how high each end of the body can ride
    // Each stance leg swings like a pendulum at its resting length (so the walk vaults over it), sinks at mid-stance
    // in the bouncing gaits, and never asks for more than its full reach. The gait's rocking and the lift from
    // speeding up are added here as heights, so they too stay within what the legs can reach.
    const crouch = P.crouch * mw, air = P.air * mw, comp = P.comp * mw;
    this.accPitch += (Math.max(-6, Math.min(6, -this.acc[2] * TUNING.accelPitch)) - this.accPitch) * (1 - Math.exp(-3 * dt));
    const rock = (gaitWave(w, ph, 'pitch', 'pitchPh') + this.accPitch) * mw * DEG;
    let bodyP = 0;
    if (free) {
      for (let end = 0; end < 2; end++) {
        let sw = 0, sh = 0, cap = Infinity;
        const off = end === 0 ? -PIVOT_Z[0] * Math.sin(rock) : -PIVOT_Z[1] * Math.sin(rock);
        for (let l = end * 2; l < end * 2 + 2; l++) {
          const h = this.hooves[l], G = LEG2[l];
          if ((l === this.rest.leg && this.rest.w.x > 0.15) || (l === this.paw.leg)) continue; // a resting or pawing leg carries nothing
          const down = h.stance || h.mode === 'plant';
          const slide = end === 0 ? this._slideFor(l, P) : 0;
          const dz = h.T[1] - (G.top[1] + slide), dz2 = dz * dz;
          const reachY = h.T[0] + Math.sqrt(Math.max(0, G.reach * G.reach - dz2));
          // a hoof about to land lowers the body in time to reach its mark (a soft cap that firms up as it nears)
          const firm = down ? 1 : gaitMode && h.mode !== 'step' ? smooth01((h.prog - 0.3) / 0.5) : 0;
          if (firm > 0) cap = Math.min(cap, reachY + (1 - firm) * 0.35);
          if (!down) continue;
          const wgt = gaitMode ? Math.pow(Math.max(0, Math.sin(Math.PI * h.prog)), 0.6) : 1;
          if (wgt <= 0) continue;
          const natural = h.T[0] + Math.sqrt(Math.max(0, G.natural * G.natural - dz2));
          const want = Math.min(reachY, natural - crouch - (gaitMode ? comp * Math.sin(Math.PI * h.prog) : 0) + off);
          sw += wgt; sh += wgt * want;
        }
        const susp = PIVOT_Y[end] - crouch + air + off;
        const target = Math.min(cap, (sh + TUNING.suspendW * susp) / (sw + TUNING.suspendW)) - (end === 1 ? TUNING.rest.drop * this.rest.w.x : 0);
        const spr = end === 0 ? this.body.f : this.body.r;
        if (this._snapBody) { spr.x = target; spr.v = 0; } else springStep(spr, target, TUNING.bodyOmega, dt);
      }
      this._snapBody = false;
      // pitch and lift that put the withers and hips at those heights (rotation about the root on the ground)
      const yF = this.body.f.x, yR = this.body.r.x;
      const th = Math.asin(Math.max(-0.9, Math.min(0.9, (yF - yR) / PITCH_R))) - PITCH_A;
      this._lift = yF - (PIVOT_Y[0] * Math.cos(th) - PIVOT_Z[0] * Math.sin(th));
      this.bodyPitch = bodyP = th * RAD;
      this.rootE[0] += bodyP;
      this.pelvis[1] += this._lift;
    } else this._snapBody = true;
    // ---------- turning: lean into the turn, bend the spine, look into it
    const rollT = Math.max(-TUNING.rollMax, Math.min(TUNING.rollMax, this.yawRate * RAD * this.speed * TUNING.rollGain));
    this.bodyRoll += (rollT - this.bodyRoll) * (1 - Math.exp(-4 * dt));
    const sway = P.roll * Math.sin(2 * Math.PI * ph) * mw; // weight moving side to side over the stance legs
    if (!this.rag.active) this.rootE[2] += this.bodyRoll + sway;
    const bendT = Math.max(-8, Math.min(8, this.yawRate * RAD * TUNING.bend * Math.min(1, 0.4 + this.speed / 6)));
    this.bendYaw += (bendT - this.bendYaw) * (1 - Math.exp(-5 * dt));
    const look = Math.max(-25, Math.min(25, this.yawRate * RAD * TUNING.headLead));
    this.headLook += (look - this.headLook) * (1 - Math.exp(-4 * dt));
    // ---------- spine rounding (canter, gallop) and bend
    const flex = gaitWave(w, ph, 'flex', 'flexPh') * mw;
    const rw = this.rest.w.x, rside = this.rest.leg >= 0 ? LEGS[this.rest.leg].side : 0; // Part 25d: the resting side's hip drops
    set(HB.front, -flex * 0.5, this.bendYaw * 0.5, 0); set(HB.rear, flex * 0.5, -this.bendYaw * 0.4, -rside * TUNING.rest.roll * rw);
    // ---------- neck and head: the gait's swing, steadied against the body's pitch
    const nb = gaitWave(w, ph, 'neck', 'neckPh', 'neckN') * mw;
    const idle = (1 - mw), bp = bodyP;
    const gy = this.glance.y.x, gp = this.glance.p.x, doze = TUNING.rest.head * rw;
    set(HB.neck1, nb * 0.6 - bp * 0.45 - 4 * w[3] * mw + idle * Math.sin(this._time * 0.3) * 2 - doze + gp * 0.4, this.headLook * 0.4 + this.bendYaw * 0.6 + gy * 0.45, 0);
    set(HB.neck2, nb * 0.4 - bp * 0.3 - doze * 0.4 + gp * 0.3, this.headLook * 0.35 + gy * 0.35, 0);
    set(HB.head, -nb * 0.5 + 4 * w[3] * mw + doze * 0.6 + gp * 0.3, this.headLook * 0.25 + gy * 0.2, 0);
    this._standing(dt);
    // idle life: weight shifts, ear twitches, occasional graze or head shake (no grazing under a rider);
    // idle actions give way as soon as the horse moves off or a rider settles in
    const idleAct = this.action && (this.state === 'graze' || this.state === 'shake');
    if (idleAct && (this.speed > 0.4 || (this.ridden && this.state === 'graze'))) this.stopAction(0.3);
    if (!this.action && !this.rag.active && this.moveW < 0.05 && this.speed < 0.05) {
      this._idleT -= dt;
      if (this._idleT <= 0) { this._idleT = TUNING.idleEvery[0] + Math.random() * (TUNING.idleEvery[1] - TUNING.idleEvery[0]); this.play(!this.ridden && Math.random() < 0.6 ? 'graze' : 'shake'); }
    } else if (this.moveW > 0.3) this._idleT = Math.max(this._idleT, 6);
  }

  /**
   * Part 25d: what a standing horse does between the graze and the head shake: after a few seconds it rests a hind leg
   * on the toe of its hoof (and later swaps legs or stands square), now and then paws the ground with a front hoof,
   * and looks around. Anything that moves the horse ends it at once.
   */
  _standing(dt) {
    const R = TUNING.rest, W = TUNING.paw, Gl = TUNING.glance, r = this.rest, still = !this.action && !this.rag.active && this.moveW < 0.05 && this.speed < 0.05;
    const rnd = (a) => a[0] + Math.random() * (a[1] - a[0]);
    if (!still) { r.on = false; r.t = rnd(R.after); this.paw.leg = -1; this.glance.ty = 0; this.glance.tp = 0; }
    else {
      r.t -= dt;
      if (r.t <= 0) {
        if (r.on) { r.on = false; r.swap = Math.random() < 0.5; r.t = r.swap ? 1 : rnd(R.square); } // ease out, then swap legs or stand square
        else if (this.paw.leg < 0) { r.on = true; r.leg = r.swap ? (r.leg === 2 ? 3 : 2) : Math.random() < 0.5 ? 2 : 3; r.swap = false; r.t = rnd(R.hold); }
      }
      // pawing: impatient, more often under a rider
      if (this.paw.leg >= 0) { this.paw.t += dt; if (this.paw.t >= W.scrapes * W.period) { this.paw.leg = -1; this._pawU = undefined; } }
      else {
        this.paw.next -= dt * (this.ridden ? 1.6 : 1);
        if (this.paw.next <= 0 && r.w.x < 0.1) { this.paw.leg = Math.random() < 0.5 ? 0 : 1; this.paw.t = 0; this.paw.next = rnd(W.every); }
      }
      // glances
      const g = this.glance; g.t -= dt;
      if (g.t <= 0) {
        if (g.on || Math.random() < 0.35) { g.on = false; g.ty = 0; g.tp = 0; g.t = rnd(Gl.every); }
        else { g.on = true; g.ty = (Math.random() * 2 - 1) * Gl.yaw; g.tp = (Math.random() * 2 - 1) * Gl.pitch; g.t = rnd(Gl.hold); }
      }
    }
    springStep(r.w, r.on && still ? 1 : 0, r.on && still ? R.omega : R.release, dt);
    springStep(this.glance.y, this.glance.ty, Gl.omega, dt); springStep(this.glance.p, this.glance.tp, Gl.omega, dt);
  }

  /** The shoulder blade follows its front hoof a little (thoracic sling): z slide (m). */
  _slideFor(l, P) {
    const h = this.hooves[l], G = LEG2[l];
    return Math.max(-TUNING.slideMax, Math.min(TUNING.slideMax, (h.tgz - G.base[2]) * P.slide * this.moveW));
  }

  /** Computes model-space transforms of every bone from Q (+ root, body offset, shoulder slides). */
  _fk() {
    const Q = this.Q, MQ = this.MQ, MP = this.MP;
    for (let i = 0; i < N; i++) {
      const p = HPARENT[i];
      if (p < 0) {
        MQ.set(this.rootQ, 0); MP[0] = this.rootPos[0]; MP[1] = this.rootPos[1]; MP[2] = this.rootPos[2];
        continue;
      }
      qMul(MQ, i * 4, MQ, p * 4, Q, i * 4);
      _v[0] = HOFFSET[i * 3]; _v[1] = HOFFSET[i * 3 + 1]; _v[2] = HOFFSET[i * 3 + 2] + this.slide[i];
      if (i === HB.body) { _v[0] += this.pelvis[0]; _v[1] += this.pelvis[1]; _v[2] += this.pelvis[2]; }
      qRotate(_v, MQ, p * 4, _v);
      MP[i * 3] = MP[p * 3] + _v[0]; MP[i * 3 + 1] = MP[p * 3 + 1] + _v[1]; MP[i * 3 + 2] = MP[p * 3 + 2] + _v[2];
    }
  }

  /** Poses the legs: stance and planted legs by solving them, swings joint by joint onto their landing pose. */
  _legs(mode, P, gaitMode) {
    const Q = this.Q, MQ = this.MQ, MP = this.MP, use = (leg) => !((mode === 'hind' && leg.front) || (mode === 'front' && !leg.front));
    for (let l = 0; l < 2; l++) if (use(LEGS[l])) this.slide[LEGS[l].top] = this._slideFor(l, P);
    this._fk();
    let worst = 0;
    const st = TUNING.stepPlanted;
    for (let l = 0; l < 4; l++) {
      const leg = LEGS[l], G = LEG2[l], h = this.hooves[l];
      if (!use(leg)) continue;
      const Pv = [MP[leg.top * 3 + 1], MP[leg.top * 3 + 2]];
      const a = h.ang;
      let pitch;
      const swinging = gaitMode && !h.stance && !this.action;
      // the landing (or stance) pose for this frame
      let rel = leg.front ? 0 : G.rho;
      let miss = solveLeg(G, Pv, h.T, rel, _sol);
      if (!leg.front && h.stance) {
        // reciprocal apparatus: the hock folds with the stifle
        const stifle = (_sol[1] - _sol[0]) - (G.r1 - G.r0);
        rel = G.rho + Math.max(-0.15, Math.min(0.6, -stifle * 0.9));
        miss = solveLeg(G, Pv, h.T, rel, _sol);
      }
      if (swinging) {
        const p = h.prog, e = smoother01(p), e1 = 1 - Math.pow(1 - p, 2.2); // the forearm/gaskin come forward early, the rest follows
        const relLo = h.lo[2] - h.lo[1], relTd = _sol[2] - _sol[1];
        a[0] = h.lo[0] + (_sol[0] - h.lo[0]) * e;
        if (leg.front) {
          a[1] = h.lo[1] + (_sol[1] - h.lo[1]) * e1 + P.elbow * DEG * bump(p, 0.55);
          a[2] = a[1] + relLo + (relTd - relLo) * e - P.knee * DEG * bump(p, 0.45);
        } else {
          a[1] = h.lo[1] + (_sol[1] - h.lo[1]) * e1 + P.stifle * DEG * bump(p, 0.5);
          a[2] = a[1] + relLo + (relTd - relLo) * e + P.hock * DEG * bump(p, 0.42);
        }
        // the hoof rides on the cannon, with the fetlock folding the sole back, and lands flat
        const fetLo = h.loPitch - (h.lo[2] - G.r2), tdPitch = h.slope;
        const fetTd = tdPitch - (_sol[2] - G.r2);
        pitch = (a[2] - G.r2) + fetLo + (fetTd - fetLo) * e - P.fet * DEG * bump(p, 0.38);
        miss = 0;
      } else {
        a[0] = _sol[0]; a[1] = _sol[1]; a[2] = _sol[2];
        pitch = h.slope + (h.pitch0 || 0);
        if (h.mode === 'step') {
          // a planted hoof stepping back under the body: a small lift and fold
          const b = Math.sin(Math.PI * Math.min(1, h.t));
          a[2] += G.fold * st.knee * DEG * b; a[1] += (leg.front ? 1 : 0.5) * 8 * DEG * b; pitch -= 30 * DEG * b;
        } else if (l === this.paw.leg && h.lift > 0.01) {
          const b = h.lift / TUNING.paw.lift; // Part 25d: pawing folds the knee as the hoof lifts
          a[2] += G.fold * 40 * DEG * b; a[1] += 10 * DEG * b;
        }
      }
      h.pitch = pitch;
      worst = Math.max(worst, miss);
      // model rotations relative to rest (all about X), then local = inverse(parent model) · model
      qAxisAngle(_q, 0, 1, 0, 0, a[0] - G.r0); qInvert(_inv, 0, MQ, HPARENT[leg.top] * 4); qMul(Q, leg.top * 4, _inv, 0, _q, 0);
      qAxisAngle(_q2, 0, 1, 0, 0, a[1] - G.r1); qInvert(_inv, 0, _q, 0); qMul(Q, leg.a * 4, _inv, 0, _q2, 0);
      qAxisAngle(_q, 0, 1, 0, 0, a[2] - G.r2); qInvert(_inv, 0, _q2, 0); qMul(Q, leg.b * 4, _inv, 0, _q, 0);
      qAxisAngle(_q2, 0, 1, 0, 0, pitch); qInvert(_inv, 0, _q, 0); qMul(Q, leg.c * 4, _inv, 0, _q2, 0);
    }
    this.stats.miss = worst;
  }

  _footfall(l, env) {
    if (!this.onStep) return;
    const h = this.hooves[l];
    this.onStep(LEGS[l].id, this.gait, h.wx, h.wz, this.speed);
    void env;
  }

  _springs(dt, P) {
    const Q = this.Q, T = TUNING;
    // tail: lifts and streams with speed, swishes when idle
    const swish = (1 - this.moveW) * Math.sin(this._time * 1.7) * Math.max(0, Math.sin(this._time * 0.23)) * T.tail.swish;
    const lift = -Math.min(45, this.speed * 3.2) - (P.tail || 0) * this.moveW * 0.4;
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(1 / 60, left); left -= h;
      springStep(this.tail[0], lift * 0.6 - this.acc[2] * 0.6 + this.bodyPitch * 0.5, T.tail.omega, h);
      springStep(this.tail[1], lift * 0.3 + (this.tail[0].x - lift * 0.6) * 0.5, T.tail.omega * 0.9, h);
      springStep(this.tail[2], lift * 0.15 + (this.tail[1].x - lift * 0.3) * 0.5, T.tail.omega * 0.8, h);
      springStep(this.tailRoll, swish - this.yawRate * 6, T.tail.omega, h);
      springStep(this.mane, -this.acc[0] * 1.5 + this.yawRate * 8 + Math.sin(this.phase * Math.PI * 2) * 6 * this.moveW, T.mane.omega, h);
    }
    const mul = (b, x, y, z) => { qFromEuler(_q, 0, x, y, z); qMul(Q, b * 4, Q, b * 4, _q, 0); };
    mul(HB.tail1, this.tail[0].x, 0, this.tailRoll.x * 0.5); mul(HB.tail2, this.tail[1].x, 0, this.tailRoll.x * 0.3); mul(HB.tail3, this.tail[2].x, 0, this.tailRoll.x * 0.2);
    mul(HB.tail4, this.tail[2].x * 0.5, 0, 0);
    mul(HB.mane1, 0, 0, this.mane.x * 0.6); mul(HB.mane2, 0, 0, this.mane.x);
    // ears: random twitches; pinned back at the gallop
    for (let e = 0; e < 2; e++) {
      this.earT[e] -= dt;
      if (this.earT[e] <= 0) { this.earT[e] = T.ears.twitchMin + Math.random() * (T.ears.twitchMax - T.ears.twitchMin); this.earTarget[e] = (Math.random() - 0.5) * 60; }
      this.ears[e] += (this.earTarget[e] - this.ears[e]) * (1 - Math.exp(-10 * dt));
    }
    const pin = this.gait === 'gallop' ? -25 : 0, slack = this.rest.w.x, gy = this.glance.y.x * 0.6;
    mul(HB.earR, pin + 12 * slack, -this.ears[0] * 0.6 * (1 - slack) - 28 * slack + gy, -10 * slack);
    mul(HB.earL, pin + 12 * slack, this.ears[1] * 0.6 * (1 - slack) + 28 * slack + gy, 10 * slack);
  }

  _blendOut(dt) {
    const Q = this.Q, O = this.OUT, D = this.DELTA;
    if (this._fadePending > 0 && this._hasOut) {
      for (let i = 0; i < N; i++) { qInvert(_q, 0, Q, i * 4); qMul(D, i * 4, O, i * 4, _q, 0); }
      for (let k = 0; k < 3; k++) { this.dPelvis[k] = this.outPelvis[k] - this.pelvis[k]; this.dRootPos[k] = this.outRootPos[k] - this.rootPos[k]; }
      qInvert(_q, 0, this.rootQ, 0); qMul(this.dRootQ, 0, this.outRootQ, 0, _q, 0);
      this._fadeDur = this._fadePending; this._fadeT = 0;
    }
    this._fadePending = 0;
    let k = 0;
    if (this._fadeDur > 0) { this._fadeT += dt; k = 1 - smoother01(this._fadeT / this._fadeDur); if (k <= 0) { this._fadeDur = 0; k = 0; } }
    if (k > 0) {
      for (let i = 0; i < N; i++) { qSlerp(_q, 0, ID, 0, D, i * 4, k); qMul(O, i * 4, _q, 0, Q, i * 4); }
      for (let j = 0; j < 3; j++) { this.outPelvis[j] = this.pelvis[j] + this.dPelvis[j] * k; this.outRootPos[j] = this.rootPos[j] + this.dRootPos[j] * k; }
      qSlerp(_q, 0, ID, 0, this.dRootQ, 0, k); qMul(this.outRootQ, 0, _q, 0, this.rootQ, 0);
    } else {
      O.set(Q); this.outRootQ.set(this.rootQ);
      for (let j = 0; j < 3; j++) { this.outPelvis[j] = this.pelvis[j]; this.outRootPos[j] = this.rootPos[j]; }
    }
    this._hasOut = true;
  }

  _write() {
    const O = this.OUT, B = this.bones;
    for (let i = 0; i < N; i++) B[i].quaternion.set(O[i * 4], O[i * 4 + 1], O[i * 4 + 2], O[i * 4 + 3]);
    const r = B[HB.root], q = this.outRootQ;
    r.quaternion.set(q[0], q[1], q[2], q[3]); r.position.set(this.outRootPos[0], this.outRootPos[1], this.outRootPos[2]);
    B[HB.body].position.set(HOFFSET[HB.body * 3] + this.outPelvis[0], HOFFSET[HB.body * 3 + 1] + this.outPelvis[1], HOFFSET[HB.body * 3 + 2] + this.outPelvis[2]);
    // Part 25: the shoulder blades slide with the front legs
    for (const leg of LEGS) if (leg.front) { const i = leg.top; B[i].position.set(HOFFSET[i * 3], HOFFSET[i * 3 + 1], HOFFSET[i * 3 + 2] + this.slide[i]); }
  }
}
