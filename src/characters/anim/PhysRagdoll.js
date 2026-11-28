import { B, BONES } from '../rig/Bones.js';
import { qMul, qRotate, qInvert, qSlerp, qIdentity } from './QMath.js';

/**
 * Part 20: a physics ragdoll for deaths. Eighteen particles at the joints (Verlet integration), held together by
 * distance constraints (the bones, a rigid torso box), joint limits (knees and elbows fold one way and never shut,
 * the head can't fold into the chest) and the ground (terrain height at each particle, with friction). It starts
 * from the last animated pose with the body's velocity plus the shot's push, settles in a few seconds and freezes.
 * Each frame the particles are turned back into local bone rotations (shortest-arc per limb, twist inherited from
 * the parent), so the skinned body, coat and hair follow. Model space throughout (the corpse's object stays put).
 */
export const TUNING = {
  gravity: 9.8, substep: 1 / 90, iterations: 8, damping: 0.992, friction: 0.55, bounce: 0.0,
  settleSpeed: 0.05, settleTime: 0.6, maxTime: 8,
  push: 1.6, pushPerStrength: 1.4, lift: 0.35,                          // the shot's push (m/s) on the upper body
  radius: { head: 0.1, chest: 0.13, hips: 0.11, limb: 0.05, hand: 0.04, foot: 0.05 },
  kneeMin: 0.5, elbowMin: 0.45, headSoft: 0.35, // closest a joint may fold (× limb length); head-to-chest stiffness
};

// particles
const P = { hips: 0, chest: 1, neck: 2, head: 3, shL: 4, elL: 5, haL: 6, shR: 7, elR: 8, haR: 9, thL: 10, knL: 11, ftL: 12, thR: 13, knR: 14, ftR: 15, toL: 16, toR: 17 };
const NP = 18;
const RAD = [TUNING.radius.hips, TUNING.radius.chest, TUNING.radius.limb, TUNING.radius.head, TUNING.radius.limb, TUNING.radius.limb, TUNING.radius.hand,
  TUNING.radius.limb, TUNING.radius.limb, TUNING.radius.hand, TUNING.radius.limb, TUNING.radius.limb, TUNING.radius.foot, TUNING.radius.limb,
  TUNING.radius.limb, TUNING.radius.foot, TUNING.radius.foot, TUNING.radius.foot];
// distance constraints: [a, b, stiffness]; 1 = rigid (bones and the torso box)
const LINKS = [
  [P.hips, P.chest, 1], [P.chest, P.neck, 1], [P.neck, P.head, 1],
  [P.chest, P.shL, 1], [P.shL, P.elL, 1], [P.elL, P.haL, 1], [P.chest, P.shR, 1], [P.shR, P.elR, 1], [P.elR, P.haR, 1],
  [P.hips, P.thL, 1], [P.thL, P.knL, 1], [P.knL, P.ftL, 1], [P.hips, P.thR, 1], [P.thR, P.knR, 1], [P.knR, P.ftR, 1],
  [P.ftL, P.toL, 1], [P.ftR, P.toR, 1], [P.knL, P.toL, 0.5], [P.knR, P.toR, 0.5],
  // the torso: a braced box from the shoulders to the hip joints
  [P.shL, P.shR, 1], [P.thL, P.thR, 1], [P.shL, P.thL, 1], [P.shR, P.thR, 1], [P.shL, P.thR, 1], [P.shR, P.thL, 1],
  [P.neck, P.shL, 1], [P.neck, P.shR, 1], [P.chest, P.thL, 1], [P.chest, P.thR, 1],
  [P.chest, P.head, TUNING.headSoft], [P.shL, P.head, TUNING.headSoft * 0.5], [P.shR, P.head, TUNING.headSoft * 0.5],
];
// joint limits: [a, b, mid, min fraction of the straight length] (the joint can't fold shut)
const LIMITS = [[P.shL, P.haL, P.elL, TUNING.elbowMin], [P.shR, P.haR, P.elR, TUNING.elbowMin], [P.thL, P.ftL, P.knL, TUNING.kneeMin], [P.thR, P.ftR, P.knR, TUNING.kneeMin]];

const _a = [0, 0, 0], _b = [0, 0, 0], _q = new Float32Array(4), _q2 = new Float32Array(4), _qi = new Float32Array(4);
const _M = new Float32Array(4), _right = [0, 0, 0], _up = [0, 0, 0], _back = [0, 0, 0];
const DOWN = [0, -1, 0], FWD = [0, 0, -1];

export class PhysRagdoll {
  constructor() {
    this.active = false; this.settled = false; this.t = 0; this.still = 0;
    this.x = new Float32Array(NP * 3); this.px = new Float32Array(NP * 3); this.rest = new Float32Array(LINKS.length); this.lim = new Float32Array(LIMITS.length);
    this.W = new Float32Array(BONES.length * 4); this.WP = new Float32Array(BONES.length * 3); // FK scratch (world rotations, positions)
    this.out = new Float32Array(BONES.length * 4); this.pelvis = [0, 0, 0]; this.ground = null;
  }
  stop() { this.active = false; this.settled = false; }

  /**
   * @param {object} pose { Q: local quats (Float32Array), rootQ, rootPos, pelvis, offset (skeleton offsets) }
   * @param {number[]} vel model-space velocity of the body (m/s); @param {number[]} push model-space unit direction
   * @param {number} strength @param {(x: number, z: number) => number} ground model-space ground height
   */
  start(pose, vel, push, strength, ground) {
    const T = TUNING;
    this.fk(pose);
    const W = this.W, WP = this.WP, x = this.x;
    const at = (i, b, ox = 0, oy = 0, oz = 0) => {
      _a[0] = ox; _a[1] = oy; _a[2] = oz; qRotate(_a, W, b * 4, _a);
      x[i * 3] = WP[b * 3] + _a[0]; x[i * 3 + 1] = WP[b * 3 + 1] + _a[1]; x[i * 3 + 2] = WP[b * 3 + 2] + _a[2];
    };
    at(P.hips, B.hips); at(P.chest, B.chest); at(P.neck, B.neck); at(P.head, B.head, 0, 0.15, -0.02);
    at(P.shL, B.upperArmL); at(P.elL, B.lowerArmL); at(P.haL, B.handL); at(P.shR, B.upperArmR); at(P.elR, B.lowerArmR); at(P.haR, B.handR);
    at(P.thL, B.thighL); at(P.knL, B.shinL); at(P.ftL, B.footL); at(P.thR, B.thighR); at(P.knR, B.shinR); at(P.ftR, B.footR);
    at(P.toL, B.footL, 0, -0.06, -0.14); at(P.toR, B.footR, 0, -0.06, -0.14);
    LINKS.forEach(([a, b], k) => { this.rest[k] = dist(x, a, b); });
    LIMITS.forEach(([a, b, m], k) => { this.lim[k] = (dist(x, a, m) + dist(x, m, b)) * LIMITS[k][3]; });
    // velocities (as previous positions): the body's own motion, then the shot pushes the upper body
    const dt = T.substep, kp = T.push + T.pushPerStrength * Math.min(3, strength);
    const UPPER = { [P.chest]: 1, [P.neck]: 0.9, [P.head]: 0.8, [P.shL]: 0.8, [P.shR]: 0.8, [P.hips]: 0.35, [P.elL]: 0.4, [P.elR]: 0.4 };
    for (let i = 0; i < NP; i++) {
      const w = UPPER[i] || 0.1;
      const vx = vel[0] + push[0] * kp * w, vy = (vel[1] || 0) + T.lift * w, vz = vel[2] + push[2] * kp * w;
      this.px[i * 3] = x[i * 3] - vx * dt; this.px[i * 3 + 1] = x[i * 3 + 1] - vy * dt; this.px[i * 3 + 2] = x[i * 3 + 2] - vz * dt;
    }
    this.ground = ground; this.active = true; this.settled = false; this.t = 0; this.still = 0; this._acc = 0;
    this._rest = pose; // keep the rest offsets for writing
    this.write(pose.offset);
  }

  /** Forward kinematics of the last shown pose → world (model) rotations W and joint positions WP. */
  fk(pose) {
    const W = this.W, WP = this.WP, off = pose.offset;
    for (let i = 0; i < BONES.length; i++) {
      const p = BONES[i][1] == null ? -1 : B[BONES[i][1]];
      if (p < 0) { W.set(pose.rootQ, i * 4); WP[i * 3] = pose.rootPos[0]; WP[i * 3 + 1] = pose.rootPos[1]; WP[i * 3 + 2] = pose.rootPos[2]; continue; }
      _a[0] = off[i * 3]; _a[1] = off[i * 3 + 1]; _a[2] = off[i * 3 + 2];
      if (i === B.hips) { _a[0] += pose.pelvis[0]; _a[1] += pose.pelvis[1]; _a[2] += pose.pelvis[2]; }
      qRotate(_a, W, p * 4, _a);
      WP[i * 3] = WP[p * 3] + _a[0]; WP[i * 3 + 1] = WP[p * 3 + 1] + _a[1]; WP[i * 3 + 2] = WP[p * 3 + 2] + _a[2];
      qMul(W, i * 4, W, p * 4, pose.Q, i * 4);
    }
  }

  update(dt, offset) {
    if (!this.active) return;
    this.t += dt;
    if (!this.settled) {
      this._acc += Math.min(dt, 0.1);
      while (this._acc >= TUNING.substep) { this._acc -= TUNING.substep; this._step(TUNING.substep); }
      // settled when nothing moves for a moment (or after a while regardless)
      let v2 = 0; for (let i = 0; i < NP * 3; i++) { const d = this.x[i] - this.px[i]; v2 = Math.max(v2, Math.abs(d)); }
      const sp = v2 / TUNING.substep;
      this.still = sp < TUNING.settleSpeed ? this.still + dt : 0;
      if (this.still > TUNING.settleTime || this.t > TUNING.maxTime) this.settled = true;
    }
    this.write(offset);
  }

  _step(h) {
    const T = TUNING, x = this.x, px = this.px, g = T.gravity * h * h;
    for (let i = 0; i < NP; i++) {
      const k = i * 3;
      for (let c = 0; c < 3; c++) {
        const cur = x[k + c], v = (cur - px[k + c]) * T.damping;
        px[k + c] = cur; x[k + c] = cur + v - (c === 1 ? g : 0);
      }
    }
    for (let it = 0; it < T.iterations; it++) {
      for (let k = 0; k < LINKS.length; k++) {
        const [a, b, s] = LINKS[k];
        relax(x, a, b, this.rest[k], s, 0);
      }
      for (let k = 0; k < LIMITS.length; k++) { const [a, b] = LIMITS[k]; relax(x, a, b, this.lim[k], 1, 1); } // min distance only
      this._hinges();
      this._collide();
    }
  }
  /** Knees bend backwards only and elbows forwards only (relative to the torso's facing). */
  _hinges() {
    const x = this.x;
    // torso back direction (+Z at rest): right × up
    sub(x, P.thR, P.thL, _right); sub(x, P.chest, P.hips, _up); cross(_right, _up, _back); norm(_back);
    for (const [hp, kn, ft, sign] of [[P.thL, P.knL, P.ftL, -1], [P.thR, P.knR, P.ftR, -1], [P.shL, P.elL, P.haL, 1], [P.shR, P.elR, P.haR, 1]]) {
      const k = kn * 3;
      const mx = (x[hp * 3] + x[ft * 3]) / 2, my = (x[hp * 3 + 1] + x[ft * 3 + 1]) / 2, mz = (x[hp * 3 + 2] + x[ft * 3 + 2]) / 2;
      const d = (x[k] - mx) * _back[0] + (x[k + 1] - my) * _back[1] + (x[k + 2] - mz) * _back[2];
      // knees must point forward (-back): d <= 0; elbows backward: d >= 0
      const bad = sign < 0 ? d : -d;
      if (bad > 0) { const f = bad * sign; x[k] += _back[0] * f; x[k + 1] += _back[1] * f; x[k + 2] += _back[2] * f; }
    }
  }
  _collide() {
    const x = this.x, px = this.px, gr = this.ground, fr = TUNING.friction;
    for (let i = 0; i < NP; i++) {
      const k = i * 3, gy = gr ? gr(x[k], x[k + 2]) : 0, lo = gy + RAD[i];
      if (x[k + 1] < lo) {
        x[k + 1] = lo;
        if (px[k + 1] < lo) px[k + 1] = lo + (lo - px[k + 1]) * TUNING.bounce;
        px[k] += (x[k] - px[k]) * fr; px[k + 2] += (x[k + 2] - px[k + 2]) * fr; // friction: lose some sliding speed
      }
    }
  }

  /** Particles → local bone rotations (this.out) and the pelvis offset; hands, feet and the head follow their limbs. */
  write(offset) {
    const x = this.x, W = this.W, out = this.out;
    for (let i = 0; i < BONES.length; i++) qIdentity(out, i * 4);
    // hips: a frame from the hip joints (right) and the spine (up)
    sub(x, P.thR, P.thL, _right); norm(_right);
    sub(x, P.chest, P.hips, _up); orth(_up, _right); norm(_up);
    frameQ(_right, _up, _M); out.set(_M, B.hips * 4); W.set(_M, B.hips * 4);
    // chest: from the shoulders and the neck; the spine takes half the bend
    sub(x, P.shR, P.shL, _right); norm(_right);
    sub(x, P.neck, P.chest, _up); orth(_up, _right); norm(_up);
    frameQ(_right, _up, _q2); // chest world
    qSlerp(_q, 0, W, B.hips * 4, _q2, 0, 0.5); W.set(_q, B.spine * 4);
    local(out, B.spine, W, B.hips, W, B.spine);
    W.set(_q2, B.chest * 4); local(out, B.chest, W, B.spine, W, B.chest);
    // neck and head share the bend towards the head particle
    W.set(W.subarray(B.chest * 4, B.chest * 4 + 4), B.shoulderL * 4); W.set(W.subarray(B.chest * 4, B.chest * 4 + 4), B.shoulderR * 4);
    limb(out, W, x, B.neck, B.chest, P.neck, P.head, [0, 1, 0], 0.5);
    limb(out, W, x, B.head, B.neck, P.neck, P.head, [0, 1, 0], 1);
    // arms and legs
    limb(out, W, x, B.upperArmL, B.shoulderL, P.shL, P.elL, DOWN); limb(out, W, x, B.lowerArmL, B.upperArmL, P.elL, P.haL, DOWN);
    limb(out, W, x, B.upperArmR, B.shoulderR, P.shR, P.elR, DOWN); limb(out, W, x, B.lowerArmR, B.upperArmR, P.elR, P.haR, DOWN);
    limb(out, W, x, B.thighL, B.hips, P.thL, P.knL, DOWN); limb(out, W, x, B.shinL, B.thighL, P.knL, P.ftL, DOWN);
    limb(out, W, x, B.thighR, B.hips, P.thR, P.knR, DOWN); limb(out, W, x, B.shinR, B.thighR, P.knR, P.ftR, DOWN);
    limb(out, W, x, B.footL, B.shinL, P.ftL, P.toL, FWD); limb(out, W, x, B.footR, B.shinR, P.ftR, P.toR, FWD);
    // the hips bone sits where the hips particle is (root stays at the origin, unrotated)
    this.pelvis[0] = x[0] - offset[B.hips * 3]; this.pelvis[1] = x[1] - offset[B.hips * 3 + 1]; this.pelvis[2] = x[2] - offset[B.hips * 3 + 2];
  }
}

// ---------------------------------------------------------------- helpers
function dist(x, a, b) { return Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]); }
/** Moves a and b along their line toward length L (mode 1: only if shorter, a minimum distance). */
function relax(x, a, b, L, s, mode) {
  const ka = a * 3, kb = b * 3, dx = x[kb] - x[ka], dy = x[kb + 1] - x[ka + 1], dz = x[kb + 2] - x[ka + 2];
  const d = Math.hypot(dx, dy, dz) || 1e-6;
  if (mode === 1 && d >= L) return;
  const f = ((d - L) / d) * 0.5 * s;
  x[ka] += dx * f; x[ka + 1] += dy * f; x[ka + 2] += dz * f; x[kb] -= dx * f; x[kb + 1] -= dy * f; x[kb + 2] -= dz * f;
}
function sub(x, a, b, o) { o[0] = x[a * 3] - x[b * 3]; o[1] = x[a * 3 + 1] - x[b * 3 + 1]; o[2] = x[a * 3 + 2] - x[b * 3 + 2]; return o; }
function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; }
function cross(a, b, o) { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; }
function orth(v, axis) { const d = v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2]; v[0] -= axis[0] * d; v[1] -= axis[1] * d; v[2] -= axis[2] * d; }
/** Quaternion of the frame with columns right (x), up (y), right × up (z). */
function frameQ(r, u, out) {
  const b = cross(r, u, [0, 0, 0]);
  const m00 = r[0], m01 = u[0], m02 = b[0], m10 = r[1], m11 = u[1], m12 = b[1], m20 = r[2], m21 = u[2], m22 = b[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); out[3] = 0.25 / s; out[0] = (m21 - m12) * s; out[1] = (m02 - m20) * s; out[2] = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); out[3] = (m21 - m12) / s; out[0] = 0.25 * s; out[1] = (m01 + m10) / s; out[2] = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); out[3] = (m02 - m20) / s; out[0] = (m01 + m10) / s; out[1] = 0.25 * s; out[2] = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); out[3] = (m10 - m01) / s; out[0] = (m02 + m20) / s; out[1] = (m12 + m21) / s; out[2] = 0.25 * s; }
  const l = Math.hypot(out[0], out[1], out[2], out[3]) || 1; for (let i = 0; i < 4; i++) out[i] /= l;
  return out;
}
/** out[bone] = inverse(W[parent]) · W[bone]. */
function local(out, bone, Wp, parent, Wb, b2) { qInvert(_qi, 0, Wp, parent * 4); qMul(out, bone * 4, _qi, 0, Wb, b2 * 4); }
/** Shortest-arc rotation of `restDir` (bone-local) onto the particle direction a→b, in the parent's frame; `k` scales it. */
function limb(out, W, x, bone, parent, a, b, restDir, k = 1) {
  sub(x, b, a, _b); norm(_b);
  qInvert(_qi, 0, W, parent * 4); qRotate(_b, _qi, 0, _b); // direction in the parent's frame
  const d = restDir[0] * _b[0] + restDir[1] * _b[1] + restDir[2] * _b[2];
  if (d < -0.9999) { _q[0] = 1; _q[1] = 0; _q[2] = 0; _q[3] = 0; } // straight back: any perpendicular axis
  else {
    cross(restDir, _b, _a); _q[0] = _a[0]; _q[1] = _a[1]; _q[2] = _a[2]; _q[3] = 1 + d;
    const l = Math.hypot(_q[0], _q[1], _q[2], _q[3]); for (let i = 0; i < 4; i++) _q[i] /= l;
  }
  if (k !== 1) { _q2[0] = 0; _q2[1] = 0; _q2[2] = 0; _q2[3] = 1; qSlerp(_q, 0, _q2, 0, _q, 0, k); }
  out.set(_q, bone * 4);
  qMul(W, bone * 4, W, parent * 4, _q, 0);
}
export { P as PARTICLES };
