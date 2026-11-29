/**
 * Road vehicle physics (Part 24b), for the buggy, the steam runabout and traction engine No. 7 (and the body sway
 * of the coaches and wagons). Pure maths, no three.js, so the node tests can drive it.
 *
 * Dynamics: a rigid body moving over the ground plane under its wheels, x / z / yaw with velocity and yaw rate.
 *  - Each wheel's load comes from the weight shared between the axles, shifted by acceleration, braking, cornering
 *    and the slope (a high, light buggy unloads its inside wheels in a hard turn; an inside wheel can lift).
 *  - Tyre forces: grip along and across the wheel with a slip curve, limited by the load times the surface's grip
 *    (road, dirt, grass, sand, rock, mud, snow, wood, water) and the tyres fitted (rubber, wire and pneumatic,
 *    heavy hickory, iron, strakes, rubber road bands). Past the limit the wheels skid, spin or lock.
 *  - Drive: the buggy's horse pulls at the kingpin along the shafts, walks, trots and holds back on hills; the steam
 *    runabout and No. 7 drive their rear wheels with steam's torque (all of it from standstill, fading to the top
 *    speed). Rolling resistance by surface, air drag, gravity along the slope (they run away downhill, crawl up).
 *  - Steering: the buggy and No. 7 turn their whole front axle about the kingpin (fifth wheel); the runabout steers
 *    each front wheel on its knuckle (Ackermann).
 *  - Collisions: circles along the vehicle (and the horse) against the world's colliders, cliffs and the world edge;
 *    contacts push the vehicle out and take an impulse at the contact point, so a glancing blow turns it.
 * Suspension: the sprung body heaves, pitches and rolls on its springs (each vehicle's own stiffness and damping),
 * shaken by the road's roughness under each wheel and leaning with acceleration, braking and cornering.
 *
 * API: new Dynamics(spec, geometry) · dyn.setPose(x, z, yaw) · dyn.step(dt, input, env) · new Suspension(opts) ·
 * susp.step(dt, inputs, ax, ay) · circleContact(collider, x, z, r) · SURFACES · SPECS · tyreFactor(kind, look, surface)
 */
export const TUNING = {
  substep: 1 / 120, gravity: 9.81, airDensity: 1.2, slipStiffness: 7, slipFloor: 0.6, restitution: 0.22, wallFriction: 0.35,
  hold: 0.3, sleep: 0.04, wetGrip: 0.3, wetRoll: 0.5, maxPush: 0.6, cliff: 0.72, filter: 8, tipMargin: 0.97,
  bumpScale: 1, horseGrip: 4200, horseLateral: 2600,
};

/** Ground under a wheel: grip (friction coefficient), rolling resistance, roughness amplitude (m), dust and spray. */
export const SURFACES = {
  road: { grip: 0.82, roll: 0.014, bump: 0.006, dust: 1.0 },
  dirt: { grip: 0.74, roll: 0.028, bump: 0.012, dust: 1.0 },
  grass: { grip: 0.62, roll: 0.04, bump: 0.016, dust: 0.25 },
  sand: { grip: 0.55, roll: 0.09, bump: 0.01, dust: 1.3 },
  rock: { grip: 0.78, roll: 0.02, bump: 0.03, dust: 0.4 },
  mud: { grip: 0.42, roll: 0.1, bump: 0.02, dust: 0, mud: 1 },
  snow: { grip: 0.32, roll: 0.05, bump: 0.01, dust: 0, snow: 1 },
  wood: { grip: 0.7, roll: 0.01, bump: 0.004, dust: 0 },
  water: { grip: 0.45, roll: 0.22, bump: 0.01, dust: 0, splash: 1 },
};
const SOFT = new Set(['grass', 'mud', 'dirt', 'sand', 'snow']), HARD = new Set(['road', 'rock', 'wood']);

/**
 * Per vehicle: mass (kg, with a driver), CG height, drive ('horse' or 'rear'), pull (the most force, as m/s² of the
 * vehicle's own mass), holding force on the reins (horse), brakes (m/s²), springs (natural frequency, damping ratio,
 * travel), the body's lean per m/s² of acceleration, its roll centre height, and frontal drag area.
 */
export const SPECS = {
  buggy: { mass: 330, hcg: 0.95, drive: 'horse', pull: 2.4, hold: 3.6, brake: 0, reverse: 1.0, baseAccel: 1.3, coast: 0, springHz: 1.6, zeta: 0.2, travel: 0.06,
    pitchGain: 0.009, rollGain: 0.016, hRoll: 0.55, cdA: 1.1, steerMax: 0.5, steerRate: 1.4, yawK: 0.3 },
  runabout: { mass: 520, hcg: 0.8, drive: 'rear', pull: 2.6, hold: 0, brake: 4.5, reverse: 1.3, baseAccel: 1.5, coast: 0.15, springHz: 2.0, zeta: 0.26, travel: 0.05,
    pitchGain: 0.007, rollGain: 0.012, hRoll: 0.5, cdA: 1.0, steerMax: 0.45, steerRate: 1.5, yawK: 0.3 },
  engine: { mass: 9000, hcg: 1.25, drive: 'rear', pull: 1.6, hold: 0, brake: 2.2, reverse: 1.4, baseAccel: 0.55, coast: 0.4, springHz: 5.0, zeta: 0.55, travel: 0.015,
    pitchGain: 0.0025, rollGain: 0.004, hRoll: 0.95, cdA: 3.2, steerMax: 0.55, steerRate: 0.9, yawK: 0.34 },
  coach: { mass: 1600, hcg: 1.6, drive: 'kinematic', springHz: 0.8, zeta: 0.14, travel: 0.1, pitchGain: 0.03, rollGain: 0.02, hRoll: 1.0 },
  wagon: { mass: 1800, hcg: 1.2, drive: 'kinematic', springHz: 3.2, zeta: 0.3, travel: 0.03, pitchGain: 0.006, rollGain: 0.01, hRoll: 0.7 },
};

/** What a vehicle's tyres do on a surface: { grip, roll, bump } multipliers. kind: the vehicle; look: its fittings. */
export function tyreFactor(kind, look = {}, surface = 'road') {
  const hard = HARD.has(surface), soft = SOFT.has(surface);
  let grip = 1, roll = 1, bump = 1;
  if (kind === 'buggy') {
    if (look.tyres === 'rubber') { bump = 0.55; roll = 0.9; if (hard) grip = 1.08; }
    else if (look.tyres === 'heavy') { bump = 0.8; grip = 1.04; if (soft) roll = 0.85; }
    else if (surface === 'rock') grip = 0.92;
  } else if (kind === 'runabout') {
    if (look.wheels === 'wire') { bump = 0.45; grip = 1.1; if (hard) roll = 0.8; }
    else bump = 0.8;
  } else if (kind === 'engine') {
    if (look.strakes) { if (soft) grip = 1.4; }
    else if (look.rubber) { bump = 0.6; if (hard) grip = 1.15; }
    else if (surface === 'rock' || surface === 'wood') grip = 0.9;
  }
  return { grip, roll, bump };
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
/** Smooth road roughness: a sum of waves with unrelated lengths (0.4–2.5 m), about −1..1, for a distance s. */
export function roadNoise(s, seed = 0) {
  return 0.5 * Math.sin(s * 2.51 + seed) + 0.3 * Math.sin(s * 6.83 + seed * 1.7) + 0.2 * Math.sin(s * 13.1 + seed * 2.9 + 0.5 * Math.sin(s * 0.71));
}

/**
 * How deep a circle at (x, z), radius r, sits in a collider (the same shapes as core/Physics: an oriented box, or a
 * circle for everything else). Returns { nx, nz, depth } pushing the circle out, or null.
 */
export function circleContact(c, x, z, r) {
  const dx = x - c.position.x, dz = z - c.position.z;
  if (c.type === 'box') {
    const cs = c.cos ?? Math.cos(c.rotationY || 0), sn = c.sin ?? Math.sin(c.rotationY || 0);
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs, hx = c.size.x / 2, hz = c.size.z / 2;
    const ex = lx - clamp(lx, -hx, hx), ez = lz - clamp(lz, -hz, hz), d2 = ex * ex + ez * ez;
    if (d2 >= r * r) return null;
    let px, pz, depth;
    if (d2 > 1e-10) { const d = Math.sqrt(d2); depth = r - d; px = ex / d; pz = ez / d; }
    else { const ox = hx - Math.abs(lx), oz = hz - Math.abs(lz); if (ox < oz) { depth = ox + r; px = lx >= 0 ? 1 : -1; pz = 0; } else { depth = oz + r; px = 0; pz = lz >= 0 ? 1 : -1; } }
    return { nx: px * cs + pz * sn, nz: -px * sn + pz * cs, depth };
  }
  const rr = (c.radius || 0.5) + r, d2 = dx * dx + dz * dz;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2);
  return d > 1e-5 ? { nx: dx / d, nz: dz / d, depth: rr - d } : { nx: 1, nz: 0, depth: rr };
}

/**
 * The sprung body: heave (m), pitch (rad, nose up +) and roll (rad, right side down +), each a damped spring chasing
 * its target: the road under the wheels plus the lean that acceleration and cornering give it.
 */
export class Suspension {
  /** opts: { hz, zeta, travel, pitchGain, rollGain, length, track } */
  constructor(opts = {}) {
    this.o = { hz: 1.6, zeta: 0.2, travel: 0.06, pitchGain: 0.008, rollGain: 0.014, length: 1.6, track: 1.4, ...opts };
    this.z = 0; this.zv = 0; this.p = 0; this.pv = 0; this.q = 0; this.qv = 0;
  }
  reset() { this.z = this.zv = this.p = this.pv = this.q = this.qv = 0; }
  /**
   * inputs: road heights under [front-left, front-right, rear-left, rear-right] relative to the chassis (m);
   * ax / ay: acceleration forward / to the right (m/s²); lift: extra roll from a lifting wheel (rad).
   */
  step(dt, inputs, ax, ay, lift = 0) {
    const o = this.o, w = 2 * Math.PI * o.hz, c = 2 * o.zeta * w, n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
    const [fl, fr, rl, rr] = inputs;
    const zt = (fl + fr + rl + rr) / 4;
    const pt = ((fl + fr) - (rl + rr)) / 2 / Math.max(0.5, o.length) + ax * o.pitchGain;
    const qt = ((fl + rl) - (fr + rr)) / 2 / Math.max(0.5, o.track) - ay * o.rollGain + lift;
    for (let i = 0; i < n; i++) {
      this.zv += (w * w * (zt - this.z) - c * this.zv) * h; this.z += this.zv * h;
      this.pv += (w * w * (pt - this.p) - c * this.pv) * h; this.p += this.pv * h;
      this.qv += (w * w * 0.8 * (qt - this.q) - c * 0.9 * this.qv) * h; this.q += this.qv * h;
    }
    const T = o.travel;
    if (Math.abs(this.z) > T) { this.z = clamp(this.z, -T, T); this.zv *= -0.3; }
    const A = T * 2.5;
    if (Math.abs(this.p) > A) { this.p = clamp(this.p, -A, A); this.pv *= -0.3; }
    if (Math.abs(this.q) > A * 1.4) { this.q = clamp(this.q, -A * 1.4, A * 1.4); this.qv *= -0.3; }
    return this;
  }
  /** How far the body has come down onto its spring at (a, b) along and across (m, + = compressed). */
  squash(a, b) { return -(this.z + a * this.p - b * this.q); }
}

/**
 * A wheeled vehicle on the ground. geometry: { front, rear, track, rf, rr, steer: 'axle' | 'knuckle', cgX }.
 * State in world space: x, z, yaw (forward = (cos yaw, −sin yaw), right = (sin yaw, cos yaw)), vx, vz, yawRate.
 */
export class Dynamics {
  constructor(spec, geo, look = {}, kind = 'buggy') {
    this.spec = { ...spec }; this.geo = { steer: 'axle', cgX: (geo.front + geo.rear) / 2, ...geo }; this.look = look; this.kind = kind;
    this.mass = this.spec.mass;
    const L = geo.front - geo.rear, T = geo.track * 2;
    this.inertia = this.mass * (L * L + T * T) / 12 * (1 + (this.spec.yawK ?? 0.3));
    this.x = 0; this.z = 0; this.yaw = 0; this.vx = 0; this.vz = 0; this.yawRate = 0; this.steer = 0;
    this.ax = 0; this.ay = 0; this.slopeF = 0; this.slopeR = 0; this.asleep = true;
    this.skid = 0; this.spin = 0; this.lock = 0; this.impact = 0; this.lift = 0; this.surface = 'road'; this.wading = 0; this.blocked = false;
    // wheels: front-left, front-right, rear-left, rear-right (b: + to the right)
    this.wheels = [[geo.front, -geo.track, geo.rf, true], [geo.front, geo.track, geo.rf, true], [geo.rear, -geo.track, geo.rr, false], [geo.rear, geo.track, geo.rr, false]]
      .map(([a, b, r, front]) => ({ a0: a, b0: b, a, b, r, front, delta: 0, angle: 0, omega: 0, load: 0, slip: 0, s: 0, h: 0, surface: 'road', lift: 0, x: 0, z: 0 }));
    this.susp = new Suspension({ hz: spec.springHz, zeta: spec.zeta, travel: spec.travel, pitchGain: spec.pitchGain, rollGain: spec.rollGain, length: L, track: T });
    this.stats = { speed: 6, accel: 1.3, handling: 0.8, comfort: 0.6 };
  }
  /** Vehicle stats from the garage (speed m/s, accel, handling, comfort). */
  setStats(st) { if (st) this.stats = { ...this.stats, ...st }; return this; }
  setPose(x, z, yaw) {
    this.x = x; this.z = z; this.yaw = yaw; this.vx = this.vz = this.yawRate = 0; this.asleep = true; this.susp.reset();
    for (const w of this.wheels) w.omega = 0;
    return this;
  }
  get forward() { return Math.cos(this.yaw) * this.vx - Math.sin(this.yaw) * this.vz; }
  get lateral() { return Math.sin(this.yaw) * this.vx + Math.cos(this.yaw) * this.vz; }
  get speed() { return Math.hypot(this.vx, this.vz); }

  /** Where wheel i touches down (world x, z) for the current pose and steering. */
  wheelPoint(w, out = {}) {
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw), rx = -fz, rz = fx;
    out.x = this.x + fx * w.a + rx * w.b; out.z = this.z + fz * w.a + rz * w.b; return out;
  }

  _geometry() {
    const g = this.geo, d = this.steer, L = g.front - g.rear, t = Math.tan(d);
    for (const w of this.wheels) {
      if (!w.front) { w.a = w.a0; w.b = w.b0; w.delta = 0; continue; }
      if (g.steer === 'knuckle') { w.a = w.a0; w.b = w.b0; w.delta = Math.abs(t) < 1e-6 ? 0 : Math.atan2(L * t, L + w.b0 * t); }
      else { w.a = g.front + w.b0 * Math.sin(d); w.b = w.b0 * Math.cos(d); w.delta = d; }
    }
  }

  /**
   * Advances by dt. input: { throttle −1..1 (W/S), steer −1..1 (+ = left), boost (Shift), brake 0..1, hold (stop and
   * stay put when nearly still with nothing pressed) }. env: { height(x, z), surface(x, z), water(x, z),
   * wet (0..1), contacts(x, z, r, y) → [{ nx, nz, depth }], horse: { along, r } }.
   * Returns this (read x, z, yaw, forward, skid, spin, lock, impact, blocked, susp).
   */
  step(dt, input = {}, env = {}) {
    if (dt <= 0) return this;
    const n = Math.max(1, Math.ceil(dt / TUNING.substep)), h = dt / n;
    this.impact = 0;
    for (let i = 0; i < n; i++) this._sub(h, input, env);
    // the body on its springs, shaken by the road under each wheel
    const W = this.wheels, comfort = clamp(1.35 - (this.stats.comfort ?? 0.6) * 0.7, 0.35, 1.2);
    const ins = W.map((w, k) => {
      const S = SURFACES[w.surface] || SURFACES.road, tf = tyreFactor(this.kind, this.look, w.surface);
      return roadNoise(w.s * 1.0, k * 1.9 + (w.front ? 0 : 0.7)) * S.bump * tf.bump * comfort * TUNING.bumpScale * Math.min(1, Math.abs(this.forward) / 1.5) + w.h;
    });
    this.susp.step(dt, ins, this.ax, this.ay, this.lift);
    return this;
  }

  _sub(h, input, env) {
    const s = this.spec, g = TUNING.gravity, W = this.wheels, st = this.stats;
    const thr = clamp(input.throttle || 0, -1, 1), boost = input.boost ? 1.2 : 1;
    // steering, quicker at a walk than at a gallop
    const sMax = (s.steerMax ?? 0.5) * (0.7 + 0.38 * (st.handling ?? 0.8)) / (1 + Math.abs(this.forward) * 0.06);
    this.steer += clamp(clamp(input.steer || 0, -1, 1) * sMax - this.steer, -(s.steerRate ?? 1.4) * h, (s.steerRate ?? 1.4) * h);
    this._geometry();
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), fx = cy, fz = -sy, rx = sy, rz = cy;
    let u = fx * this.vx + fz * this.vz, wv = rx * this.vx + rz * this.vz;
    const wantsMove = Math.abs(thr) > 0.05;
    const slow = Math.abs(u) < TUNING.hold && Math.abs(wv) < TUNING.hold && Math.abs(this.yawRate) < 0.1;
    if (!wantsMove && input.hold !== false && (slow || this.asleep)) {   // standing: the brakes (or the horse) hold it
      this.vx = this.vz = this.yawRate = 0; this.asleep = true; this.skid = this.spin = this.lock = 0;
      for (const w of this.wheels) w.omega = 0;
      this._ground(env); return;
    }
    this.asleep = false;
    this._ground(env);
    // loads: the weight shared between the axles, moved by acceleration and the slope; across by cornering
    const L = this.geo.front - this.geo.rear, cgX = this.geo.cgX, mg = this.mass * g / Math.sqrt(1 + this.slopeF ** 2 + this.slopeR ** 2);
    const front = mg * (cgX - this.geo.rear) / L, rear = mg - front;
    const axe = this.ax + g * this.slopeF, aye = this.ay + g * this.slopeR;
    const dLong = this.mass * axe * s.hcg / L;
    const tipLimit = g * this.geo.track / s.hcg * TUNING.tipMargin;
    const dLat = this.mass * clamp(aye, -tipLimit, tipLimit) * s.hcg / (2 * this.geo.track);
    let lift = 0;
    for (const w of W) {
      const axle = (w.front ? front - dLong : rear + dLong) / 2, share = w.front ? front / mg : rear / mg;
      const raw = axle + (w.b0 > 0 ? -1 : 1) * dLat * share;
      w.load = Math.max(0, raw);
      w.lift = raw < 0 ? Math.min(1, -raw / Math.max(1, axle)) : 0;
      lift = Math.max(lift, w.lift * (w.b0 > 0 ? -1 : 1));
    }
    this.lift = lift * 0.06;
    // drive and brakes
    const vmax = Math.max(0.5, (st.speed ?? 6) * boost);
    let drive = 0, brake = 0, horse = 0;
    if (s.drive === 'horse') {
      const target = thr > 0.05 ? vmax * thr : thr < -0.05 ? (s.reverse ?? 1) * thr : 0;
      const err = target - u;
      const pull = this.mass * (s.pull ?? 2.4) * clamp((st.accel ?? 1.3) / (s.baseAccel ?? 1.3), 0.6, 1.6) * (input.boost ? 1.15 : 1);
      horse = clamp(err * this.mass * 2.2, -this.mass * (s.hold ?? 3.6), pull);
    } else if (s.drive === 'rear') {
      const F0 = this.mass * (s.pull ?? 2.6) * clamp((st.accel ?? 1.5) / (s.baseAccel ?? 1.5), 0.5, 1.8);
      if (Math.abs(thr) <= 0.05 && Math.abs(u) > 0.3) brake = s.coast ?? 0;   // regulator shut: the engine holds her back a little
      if (thr > 0.05) {
        if (u < -0.3) brake = thr; else drive = thr * F0 * Math.max(0, 1 - Math.max(0, u) / (vmax * 1.06)) * (input.boost ? 1.12 : 1);
      } else if (thr < -0.05) {
        if (u > 0.3) brake = -thr; else drive = thr * F0 * 0.6 * Math.max(0, 1 + Math.min(0, u) / (s.reverse ?? 1.3));
      }
    }
    if (input.brake) brake = Math.max(brake, input.brake);
    // tyre forces, summed in the vehicle frame (F forward, R right), and the yaw moment (+ = to the left)
    let FF = 0, FR = 0, M = 0, skid = 0, spin = 0, lock = 0;
    const wet = clamp(env.wet || 0, 0, 1);
    const handGrip = 0.88 + 0.15 * clamp(st.handling ?? 0.8, 0.5, 1.4);
    for (const w of W) {
      const S = SURFACES[w.surface] || SURFACES.road, tf = tyreFactor(this.kind, this.look, w.surface);
      const mu = S.grip * tf.grip * handGrip * (1 - (S.dust > 0.5 || w.surface === 'grass' ? TUNING.wetGrip * wet : 0));
      const up = u + this.yawRate * w.b, wp = wv - this.yawRate * w.a;   // the contact's own velocity
      const cd = Math.cos(w.delta), sd = Math.sin(w.delta);
      const vl = up * cd - wp * sd, vt = up * sd + wp * cd;
      const N = w.load, lim = mu * N;
      // across: a slip curve that saturates at the grip limit
      const slipA = vt / Math.max(Math.abs(vl), TUNING.slipFloor);
      let Ft = -lim * Math.tanh(TUNING.slipStiffness * slipA);
      // along: drive on the driven wheels, brakes, rolling resistance
      const driven = s.drive === 'rear' && !w.front;
      let want = driven ? drive / 2 : 0;
      const sgn = clamp(vl / 0.25, -1, 1);
      if (brake > 0 && (s.drive !== 'horse') && (!w.front || this.kind === 'engine')) want -= brake * this.mass * (s.brake ?? 3) / (this.kind === 'engine' ? 4 : 2) * sgn;
      want -= S.roll * tf.roll * (1 + TUNING.wetRoll * wet * (S.dust > 0.5 ? 1 : 0)) * N * sgn;
      let Fl = want, over = Math.hypot(Fl, Ft) / Math.max(1e-6, lim);
      if (over > 1) { Fl /= over; Ft /= over; }
      // what the wheel is doing: rolling, spinning (too much drive) or locked (too much brake)
      const sp = driven && over > 1.02 && Math.abs(drive) > 0 ? clamp((over - 1) * 2, 0, 1) : 0;
      const lk = brake > 0 && over > 1.02 && Math.abs(vl) > 0.4 && !(driven && sp) ? clamp((over - 1) * 2, 0, 1) : 0;
      w.omega = lk > 0.5 ? 0 : (vl + Math.sign(drive || 1) * sp * 3) / w.r;
      w.slip = Math.max(Math.abs(slipA) > 0.12 && Math.abs(vt) > 0.4 ? clamp(Math.abs(vt) / 3, 0, 1) : 0, sp, lk);
      skid = Math.max(skid, w.slip); spin = Math.max(spin, sp); lock = Math.max(lock, lk);
      const fF = Fl * cd + Ft * sd, fR = -Fl * sd + Ft * cd;
      FF += fF; FR += fR; M += w.b * fF - w.a * fR;
    }
    // the horse: pulls along the shafts at the kingpin, and its hooves keep the front from sliding sideways
    if (s.drive === 'horse') {
      const d = this.steer, a = this.geo.front;
      const hl = Math.sin(d) * u + Math.cos(d) * (wv - this.yawRate * a);   // the kingpin's sideways speed across the shafts
      const side = clamp(-hl * this.mass * 6, -TUNING.horseLateral, TUNING.horseLateral);
      const pf = horse * Math.cos(d) + side * Math.sin(d), pr = -horse * Math.sin(d) + side * Math.cos(d);
      FF += pf; FR += pr; M += -a * pr;
    }
    // gravity along the slope, air drag
    FF -= this.mass * g * this.slopeF / Math.sqrt(1 + this.slopeF ** 2);
    FR -= this.mass * g * this.slopeR / Math.sqrt(1 + this.slopeR ** 2);
    const sp = Math.hypot(u, wv), drag = 0.5 * TUNING.airDensity * (s.cdA ?? 1) * sp;
    FF -= drag * u; FR -= drag * wv;
    // integrate
    const aF = FF / this.mass, aR = FR / this.mass;
    u += aF * h; wv += aR * h;
    this.yawRate += (M / this.inertia) * h;
    if (Math.abs(this.yawRate) > 3) this.yawRate = Math.sign(this.yawRate) * 3;
    this.vx = fx * u + rx * wv; this.vz = fz * u + rz * wv;
    const k = Math.min(1, TUNING.filter * h);
    this.ax += (aF - this.ax) * k; this.ay += (aR - this.ay) * k;   // what the loads and the body feel (smoothed)
    this.skid = skid; this.spin = spin; this.lock = lock;
    this.x += this.vx * h; this.z += this.vz * h; this.yaw += this.yawRate * h;
    for (const w of W) { w.angle += w.omega * h; w.s += Math.abs(w.omega * w.r) * h; }
    this._collide(env);
  }

  /** Heights and surfaces under the wheels; the slope along and across. */
  _ground(env) {
    const W = this.wheels, p = {};
    let wade = 0;
    for (const w of W) {
      this.wheelPoint(w, p); w.x = p.x; w.z = p.z;
      w.hg = env.height ? env.height(p.x, p.z) : 0;
      w.surface = env.surface ? env.surface(p.x, p.z) || 'grass' : 'road';
      const d = env.water ? env.water(p.x, p.z) || 0 : 0;
      if (d > 0.05) { w.surface = 'water'; wade = Math.max(wade, d); }
    }
    this.wading = wade;
    const [fl, fr, rl, rr] = W, L = this.geo.front - this.geo.rear, T = this.geo.track * 2;
    this.slopeF = ((fl.hg + fr.hg) - (rl.hg + rr.hg)) / 2 / L;
    this.slopeR = ((fr.hg + rr.hg) - (fl.hg + rl.hg)) / 2 / T;
    // the twist the rigid chassis can't follow goes into the springs
    const mid = (fl.hg + fr.hg + rl.hg + rr.hg) / 4, tw = ((fl.hg - fr.hg) - (rl.hg - rr.hg)) / 4;
    fl.h = tw; fr.h = -tw; rl.h = -tw; rr.h = tw;
    this.groundY = mid; this.surface = W[2].surface;
  }

  /** Pushes out of what it ran into and takes the impulse where it hit. */
  _collide(env) {
    if (!env.contacts) return;
    this.blocked = false;
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    for (const pr of env.probes || []) {
      const px = this.x + fx * pr.a, pz = this.z + fz * pr.a;
      for (const c of env.contacts(px, pz, pr.r, this) || []) {
        const depth = Math.min(c.depth, TUNING.maxPush);
        this.x += c.nx * depth; this.z += c.nz * depth;
        const rxp = px - this.x, rzp = pz - this.z;
        const perpN = rzp * c.nx - rxp * c.nz;     // perp(r) · n, perp(r) = (r.z, −r.x)
        const vpx = this.vx + this.yawRate * rzp, vpz = this.vz - this.yawRate * rxp;
        const vn = vpx * c.nx + vpz * c.nz;
        this.blocked = true;
        if (vn >= 0) continue;
        const j = -(1 + TUNING.restitution) * vn / (1 / this.mass + perpN * perpN / this.inertia);
        const tx = -c.nz, tz = c.nx, vt = vpx * tx + vpz * tz, perpT = rzp * tx - rxp * tz;
        const jt = clamp(-vt / (1 / this.mass + perpT * perpT / this.inertia), -TUNING.wallFriction * j, TUNING.wallFriction * j);
        this.vx += (j * c.nx + jt * tx) / this.mass; this.vz += (j * c.nz + jt * tz) / this.mass;
        this.yawRate += (perpN * j + perpT * jt) / this.inertia;
        this.impact = Math.max(this.impact, -vn);
      }
    }
  }
}
