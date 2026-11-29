import * as THREE from 'three';
import System from '../core/System.js';
import { WORLD, WORLD_SEED } from '../data/world.js';
import { PropBuilder } from '../world/props/Kit.js';
import { rng } from '../world/props/Builders.js';
import { vehicleKit } from './RollingStock.js';
import { buildTractionEngine, buildSteamboat, paddleWheel, finishVehicle } from './Wagons.js';
import { rideOf } from './Ride.js';
import { isBlocked } from '../ai/Navigation.js';
import { Dynamics, SPECS } from './VehiclePhysics.js';
import { vehicleEnv, vehicleEffects, placeOnWheels, poseRunningGear } from './VehicleWorld.js';

/**
 * Machines Eli can use (Part 18):
 *  - the steam traction engine "No. 7" parked in the Ironhorn Junction yard. E climbs onto the footplate; W/S open and
 *    close the regulator (forward and reverse), A/D steer, H blows the whistle, E steps down when stopped. It crawls
 *    at a walking pace, climbs, tilts with the ground, pushes through brush, stops at deep water and buildings, and
 *    chuffs and smokes with every stroke. It stays where you leave it (saved).
 *  - the stern-wheel paddle steamer "Mirror Lake Belle", which tours Mirror Lake from a new landing on the north
 *    shore: board at the landing for 50¢, stand at the rail while she goes round the lake, and step off when she ties up.
 */
export const TUNING = {
  engineMax: 3.6, engineReverse: 1.4, engineAccel: 0.55, engineBrake: 1.4, steerRate: 0.9, steerMax: 0.55, wheelbase: 3.25,
  boatSpeed: 3.0, boatAccel: 0.25, boatDwell: 45, boatFare: 0.5, boatClear: 4.3, dockLength: 18, maxWade: 0.8, enabled: true,
};

const _p = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler();

export default class Vehicles extends System {
  constructor(game) { super(game); this.list = []; this.loops = new Map(); this.colliders = []; }

  async init() {
    const g = this.game, T = g.get('terrain');
    if (!T?.data) { console.info('[vehicles] needs terrain; skipped'); return; }
    this.terrain = T; this.kit = vehicleKit(); this.ride = rideOf(g);
    this.group = new THREE.Group(); this.group.name = 'Vehicles'; g.scene.add(this.group);
    this._engine();
    if (T.lake) this._steamer(T.lake);
    g.debug?.addTuning?.('Vehicles', TUNING);
    console.info(`[vehicles] traction engine at ${this.engine.position.x.toFixed(0)}, ${this.engine.position.z.toFixed(0)}${this.boat ? `; steamer loop ${Math.round(this.boat.R)} m radius on Mirror Lake, landing at ${this.boat.dock.x.toFixed(0)}, ${this.boat.dock.z.toFixed(0)}` : ''}`);
  }

  // ---------------------------------------------------------------- traction engine
  _engine() {
    const g = this.game;
    const e = this.engine = { id: 'engine', position: new THREE.Vector3(141, 0, 452), yaw: Math.PI, speed: 0, steer: 0, throttle: 0, phase: 0, idleT: 0, look: {} };
    this._engineModel(e, {});
    const yard = this._clearSpot(141, 452, 16) || { x: 141, z: 452 };
    this.engineHome = { x: yard.x, z: yard.z }; // Part 22: where the engine works send her back to
    e.position.set(yard.x, this.terrain.getHeightAt(yard.x, yard.z), yard.z); e.dyn.setPose(yard.x, yard.z, e.yaw);
    this._placeEngine(0);
    this._engineCollider(true);
    g.interact?.register({
      position: e.board = new THREE.Vector3(), radius: 2.6, priority: 0.7, label: 'Drive the traction engine',
      condition: () => g.player.state === 'onFoot' && !this.driving, onInteract: () => this.drive(),
    });
    this.list.push(e);
  }
  /** The engine's model (Part 22: rebuilt with the engine works' refit): body, wheels, the turning flywheel, the footplate seat. */
  _engineModel(e, look) {
    if (e.group) { e.group.removeFromParent(); e.group.traverse((o) => { if (o.isMesh && !o.geometry.userData.cached) o.geometry.dispose(); }); }
    const v = finishVehicle(buildTractionEngine(this.kit, look), this.kit);
    e.model = v; e.group = v.group; e.look = look; e.fly = null;
    this.group.add(v.group);
    if (!v.kit) { // the box-built engine: a flywheel that turns with the crank
      const fw = v.parts.flywheel, fly = new THREE.Mesh(new THREE.CylinderGeometry(fw.r, fw.r, 0.12, 20), this.kit.materials.black);
      fly.rotation.x = Math.PI / 2; fly.position.set(fw.x, fw.y, fw.z); fly.castShadow = true;
      const spokeMat = this.kit.materials[v.parts.paint] || this.kit.materials.red, hub = new THREE.Group(); hub.position.copy(fly.position);
      for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, fw.r * 1.8, 0.05), spokeMat); s.rotation.z = (i / 6) * Math.PI; s.position.z = 0.07; hub.add(s); }
      v.group.add(fly, hub); e.fly = hub;
    }
    // footplate seat for the driver (Part 24b: on the sprung body, so you feel her ride)
    e.seat = new THREE.Object3D(); e.seat.position.set(-1.75, 0.8, 0.25); e.seat.rotation.y = Math.PI / 2; (v.seatParent || v.group).add(e.seat);
    // Part 24b: the physics body, in the pose she had
    const geo = v.geometry || { front: 2.1, rear: -1.15, track: 0.95, rf: 0.58, rr: 0.95, steer: 'axle', cgX: -0.25 };
    e.dyn = new Dynamics(SPECS.engine, geo, look, 'engine').setStats({ speed: e.maxSpeed ?? TUNING.engineMax, accel: e.accel ?? TUNING.engineAccel, handling: e.handling ?? 0.9, comfort: 0.6 })
      .setPose(e.position.x, e.position.z, e.yaw);
    e._env = null; e.theta = e.theta || 0.6;
  }
  /**
   * Part 22: Hamish Doyle's refit (the garage system calls this): a new livery, canopy or road wheels, and the
   * governor's speed. Not while someone's driving her. @returns {boolean}
   */
  refitEngine(look = {}, stats = null) {
    const e = this.engine; if (!e || this.driving) return false;
    e.maxSpeed = stats?.speed; e.accel = stats?.accel; e.handling = stats?.handling;
    this._engineModel(e, look);
    this._placeEngine(0); this._engineCollider(true);
    return true;
  }
  /** Part 22: puts her back in the Ironhorn yard (the engine works' lads steam her home). */
  returnEngine() {
    const e = this.engine; if (!e || this.driving) return false;
    const yard = this.engineHome || { x: 141, z: 452 };
    e.position.set(yard.x, 0, yard.z); e.yaw = Math.PI; e.speed = 0; e.dyn?.setPose(yard.x, yard.z, Math.PI);
    this._placeEngine(0); this._engineCollider(true);
    return true;
  }
  /** A spot near (x, z) that is dry, off the roads and tracks, and clear of colliders. */
  _clearSpot(x, z, R) {
    const T = this.terrain, ph = this.game.physics;
    for (let r = 0; r <= R; r += 2) for (let a = 0; a < 12; a++) {
      const px = x + Math.cos(a * 0.52) * r, pz = z + Math.sin(a * 0.52) * r, info = T.getRoadInfo(px, pz);
      if (T.isWater(px, pz) || info.distance < 5) continue;
      if (isBlocked(ph, px, pz, 3)) continue;
      return { x: px, z: pz };
    }
    return null;
  }
  drive() {
    const g = this.game, e = this.engine;
    if (this.driving || g.player.state !== 'onFoot') return false;
    this._engineCollider(false);
    const ok = this.ride.board(e.seat, {
      vehicle: e, pose: 'idle', camera: 'ride', boardText: 'W/S: regulator · A/D: steer · H: whistle',
      canLeave: () => Math.abs(e.speed) < 0.4, leaveLabel: 'Step down',
      exitPoint: () => { e.group.localToWorld(_p.set(-1.9, 0, 1.7)); _p.y = this.terrain.getHeightAt(_p.x, _p.z); return _p.clone(); },
      onLeave: () => { this.driving = false; e.throttle = 0; e.dyn?.setPose(e.dyn.x, e.dyn.z, e.dyn.yaw); this._engineCollider(true); },
    });
    this.driving = ok;
    if (ok) this._sound('loco_hiss', e.group.position, 0.6);
    return ok;
  }
  _engineCollider(on) {
    const ph = this.game.physics, e = this.engine;
    if (e.col) { ph.removeCollider(e.col); e.col = null; }
    if (!on) return;
    e.col = ph.addCollider({ type: 'box', position: _p.set(0.2, 1.5, 0).applyMatrix4(e.group.matrixWorld), size: new THREE.Vector3(5.4, 3, 2.3), rotationY: e.yaw, surface: 'wood', tag: 'engine' });
  }
  /**
   * Part 24b: No. 7 under the physics (transport/VehiclePhysics.js): nine tons on iron wheels, steam's pull from a
   * standstill, strakes biting on grass and mud, rubber bands on the road; she stops at walls with a knock, can't
   * climb a cliff or ford deep water. The crank turns with the rear wheels through the gear train, and she chuffs
   * twice a revolution.
   */
  _updateEngine(dt) {
    const g = this.game, e = this.engine, input = g.input, d = e.dyn;
    let throttle = 0, steerIn = 0;
    if (this.driving && g.state === 'playing' && !g.ui.isScreenOpen()) {
      throttle = input.move.y; steerIn = -input.move.x;
      if (input.pressed('whistle')) this._sound(e.look?.horn === 'chime' ? 'chime_whistle' : 'loco_whistle_short', e.group.position, 1, e.look?.horn === 'chime' ? 1 : 1.25);
    }
    const awake = this.driving || !d.asleep;
    if (awake) {
      d.setStats({ speed: e.maxSpeed ?? TUNING.engineMax, accel: e.accel ?? TUNING.engineAccel, handling: e.handling ?? 0.9 });
      if (!e._env) e._env = vehicleEnv(g, this.terrain, e, [{ a: -2.2, r: 0.9 }, { a: -0.6, r: 1.15 }, { a: 1.0, r: 1.15 }, { a: 2.55, r: 0.8 }]);
      d.step(dt, { throttle, steer: steerIn, hold: true }, e._env.update());
      e.position.set(d.x, 0, d.z); e.yaw = d.yaw; e.speed = d.forward; e.steer = d.steer;
      const th = this.terrain.getHeightAt(d.x, d.z); e.deck = d.groundY > th + 0.25 ? d.groundY : null;
      if (d.impact > 0.8) { this._sound('cart_crash', e.group.position, Math.min(1, 0.4 + d.impact / 4), 0.6); if (this.driving) g.cameraRig?.shake?.(0.15 + Math.min(0.3, d.impact * 0.1), 0.3); }
      this._placeEngine(dt);
      if (this.driving) this._hitPeople(e);
      vehicleEffects(g, this.terrain, e, dt, 1.4);
    }
    // the crank: four turns to one of the drivers, two chuffs a turn
    const near = e.group.position.distanceTo(g.camera.position), w = d.wheels[2];
    const dTheta = (w.omega || 0) * dt * 4, before = Math.floor(e.theta / Math.PI);
    e.theta += dTheta;
    if (e.model.animate) e.model.animate(e.theta, d.steer);
    if (e.fly) e.fly.rotation.z = -e.theta;
    if (Math.floor(e.theta / Math.PI) !== before) { this._puff(e, 2); if (near < 120) this._sound('traction_chuff', e.group.position, 0.7 + Math.min(0.3, Math.abs(e.speed) * 0.1)); }
    e.idleT -= dt;
    if (e.idleT <= 0) { e.idleT = this.driving ? 0.9 : 2.2; if (Math.abs(e.speed) < 0.3) this._puff(e, 1, true); }
    this.loop('engineIdle', 'traction_idle_loop', e.group.position, near < 60 ? (this.driving ? 0.7 : 0.35) : 0);
    if (e.board) e.group.localToWorld(e.board.set(-2.3, 0.5, 1.3));
  }
  _placeEngine(dt) {
    const e = this.engine, v = e.model, d = e.dyn;
    if (dt === 0) { if (!e._env) e._env = vehicleEnv(this.game, this.terrain, e, []); d._ground(e._env.update()); }
    placeOnWheels(e, v, d, this._basis || (this._basis = { x: _x, y: _y, z: _z, m: _m }));
    poseRunningGear(v, d, v.fore || null);
    e.group.updateMatrixWorld(true);
  }
  _hitPeople(e) {
    if (Math.abs(e.speed) < 1) return;
    for (const n of this.game.get('npcs')?.list || []) {
      if (n.dead || n.position.distanceTo(e.group.position) > 4.5) continue;
      e.group.worldToLocal(_p.copy(n.position));
      if (Math.abs(_p.z) < 1.4 && _p.x > -3 && _p.x < 3.4 && !((n._runOverT || 0) > this.game.now) && (n._runOverT = this.game.now + 1.2)) n.takeDamage?.({ amount: 40, source: this.game.player.entity, direction: _d.set(Math.cos(e.yaw), 0.3, -Math.sin(e.yaw)) });
    }
  }

  // ---------------------------------------------------------------- the paddle steamer
  _steamer(lake) {
    const g = this.game, T = this.terrain;
    // the landing: on the north shore toward the lake trail, from the waterline out over deep water
    const trail = (T.roads || []).find((r) => r.id === 'lakeTrail'), P = trail?.points;
    let ang = -Math.PI / 2;
    if (P) ang = Math.atan2(P[P.length - 10 * 3 + 2] - lake.z, P[P.length - 10 * 3] - lake.x);
    let shore = 10;
    for (let r = 10; r < lake.radius * 1.4; r += 0.5) { if (!T.isWater(lake.x + Math.cos(ang) * r, lake.z + Math.sin(ang) * r)) { shore = r; break; } }
    const tipR = shore - TUNING.dockLength, dirX = Math.cos(ang), dirZ = Math.sin(ang);
    const dock = { x: lake.x + dirX * tipR, z: lake.z + dirZ * tipR, shoreX: lake.x + dirX * shore, shoreZ: lake.z + dirZ * shore, ang };
    // the loop the boat sails: a circle through a point beside the dock's tip, shrunk until the hull has deep water
    let R = tipR - TUNING.boatClear;
    const deepEnough = (r) => { for (let a = 0; a < Math.PI * 2; a += 0.1) for (const off of [-4, 0, 4]) if ((T.getWaterDepth(lake.x + Math.cos(a) * (r + off), lake.z + Math.sin(a) * (r + off)) || 0) < 1.1) return false; return true; };
    while (R > 15 && !deepEnough(R)) R -= 1;
    const level = lake.level;
    this._dock(dock, level);
    const v = finishVehicle(buildSteamboat(this.kit), this.kit);
    const wheel = paddleWheel(this.kit, v.parts.wheel.r, v.parts.wheel.width); wheel.position.set(v.parts.wheel.x, v.parts.wheel.y, 0); v.group.add(wheel);
    this.group.add(v.group);
    const stopA = ang; // the boat stops abeam the dock tip
    const boat = this.boat = { id: 'boat', model: v, group: v.group, wheel, R, level, dock, stopA, a: stopA, speed: 0, state: 'dwell', wait: 20, lake, seats: [], phase: 0 };
    for (const s of v.seats) { const o = new THREE.Object3D(); o.position.set(s.x, s.y, s.z); o.rotation.y = Math.PI / 2 + (s.yaw || 0); o.userData.role = s.role; v.group.add(o); boat.seats.push(o); }
    // crew and passengers (more on higher quality)
    const chars = g.get('characters'), want = { low: 1, medium: 3, high: 5 }[g.quality?.name] ?? 3; boat.humans = [];
    if (chars) for (const seat of boat.seats) {
      if (boat.humans.length >= want) break;
      const role = seat.userData.role, h = chars.createHuman({ seed: `boat:${role}:${boat.humans.length}`, role: role === 'pilot' ? 'gentleman' : ['townswoman', 'gentleman', 'townsman', 'ranchwoman'][boat.humans.length % 4], parent: seat });
      h.object3d.scale.setScalar(h.look.height || 1); h.teleported(); h.setState(role === 'passenger' ? 'sit' : 'idle', { fade: 0.01 }); seat.userData.taken = true; boat.humans.push(h);
    }
    this._placeBoat(0);
    g.interact?.register({
      position: boat.boardAt = new THREE.Vector3(dock.x, level + 1.2, dock.z), radius: 3.2, priority: 0.7,
      label: () => `Board the Mirror Lake Belle ($${TUNING.boatFare.toFixed(2)})`,
      condition: () => boat.state === 'dwell' && g.player.state === 'onFoot', onInteract: () => this.boardBoat(),
    });
  }
  _dock(d, level) {
    const B = new PropBuilder({ tex: this.kit.tex, materials: this.kit.materials }), T = this.terrain, R = rng(WORLD_SEED ^ 0xd0c);
    const yaw = Math.atan2(-Math.sin(d.ang), Math.cos(d.ang)), L = TUNING.dockLength + 4, top = level + 1.05;
    const cx = (d.x + d.shoreX) / 2 + Math.cos(d.ang) * 2, cz = (d.z + d.shoreZ) / 2 + Math.sin(d.ang) * 2;
    for (let s = -L / 2; s < L / 2; s += 0.5) B.box('wood', 0.46, 0.1, 3, { x: cx + Math.cos(d.ang) * s, y: top + (R() - 0.5) * 0.02, z: cz + Math.sin(d.ang) * s, ry: yaw });
    for (let s = -L / 2; s <= L / 2; s += 3) for (const o of [-1.4, 1.4]) { const x = cx + Math.cos(d.ang) * s - Math.sin(d.ang) * o, z = cz + Math.sin(d.ang) * s + Math.cos(d.ang) * o, gy = Math.min(T.getHeightAt(x, z), level) - 1.5; B.box('grey', 0.25, top - gy, 0.25, { x, y: (top + gy) / 2, z }); }
    for (const o of [-1.3, 1.3]) B.cyl('iron', 0.12, 0.12, 0.4, { x: d.x - Math.sin(d.ang) * o, y: top, z: d.z + Math.cos(d.ang) * o }, 8); // bollards
    // a ticket booth at the shore end with a name board and a lamp
    const bx = d.shoreX + Math.cos(d.ang) * 4 - Math.sin(d.ang) * 3, bz = d.shoreZ + Math.sin(d.ang) * 4 + Math.cos(d.ang) * 3, by = T.getHeightAt(bx, bz);
    B.box('barn', 1.8, 2.2, 1.6, { x: bx, y: by + 1.1, z: bz, ry: yaw }); B.box('wood', 2.2, 0.1, 2.0, { x: bx, y: by + 2.25, z: bz, ry: yaw });
    B.box('iron', 0.08, 2.6, 0.08, { x: d.x, y: top + 1.3, z: d.z }); B.box('lamp', 0.25, 0.3, 0.25, { x: d.x, y: top + 2.7, z: d.z });
    B.collider({ type: 'box', position: new THREE.Vector3(cx, top - 0.25, cz), size: new THREE.Vector3(L, 0.5, 3), rotationY: yaw, surface: 'wood', tag: 'dock' });
    B.collider({ type: 'box', position: new THREE.Vector3(bx, by + 1.1, bz), size: new THREE.Vector3(1.8, 2.2, 1.6), rotationY: yaw, surface: 'wood', tag: 'booth' });
    const grp = new THREE.Group(); grp.name = 'Mirror Lake landing'; B.build(grp, 'landing'); this.group.add(grp);
    for (const c of B.colliders) this.colliders.push(this.game.physics.addCollider(c));
  }
  boardBoat() {
    const g = this.game, b = this.boat, wallet = g.get('wallet');
    if (g.player.state !== 'onFoot') return false;
    if (wallet && !wallet.spend(TUNING.boatFare, 'steamer fare')) { g.ui.notify(`The fare is $${TUNING.boatFare.toFixed(2)}.`); return false; }
    const seat = b.seats.find((s) => !s.userData.taken) || b.seats[0];
    seat.userData.taken = true;
    return this.ride.board(seat, {
      vehicle: b, pose: seat.userData.role === 'passenger' ? 'sit' : 'idle', camera: 'ride', boardText: 'Aboard the Mirror Lake Belle: once round the lake.',
      canLeave: () => b.state === 'dwell', leaveLabel: 'Step ashore',
      exitPoint: () => _p.set(b.dock.x - Math.cos(b.dock.ang) * -1.5, b.level + 1.1, b.dock.z - Math.sin(b.dock.ang) * -1.5).clone(),
      onLeave: () => { seat.userData.taken = false; },
    });
  }
  _updateBoat(dt) {
    const b = this.boat, T = TUNING, g = this.game;
    if (b.state === 'dwell') {
      b.wait -= dt; b.speed = 0;
      if (b.wait <= 0) { b.state = 'run'; b.left = 0; if (b.group.position.distanceTo(g.camera.position) < 300) this._sound('boat_whistle', b.group.position, 1); }
    } else {
      const ang = b.speed / b.R * dt; b.a += ang; b.left += ang;
      const toGo = Math.PI * 2 - b.left, dist = toGo * b.R;
      const target = Math.min(T.boatSpeed, Math.sqrt(Math.max(0, 2 * 0.12 * dist)));
      b.speed += Math.max(-T.boatAccel * dt, Math.min(T.boatAccel * dt, target - b.speed));
      if (toGo <= 0.002 || (dist < 0.3 && b.speed < 0.1)) { b.a = b.stopA; b.state = 'dwell'; b.wait = T.boatDwell; b.speed = 0; }
    }
    this._placeBoat(dt);
    const near = b.group.position.distanceTo(g.camera.position);
    b.phase += b.speed * dt / 1.9 / (Math.PI * 2) * 3;
    if (b.phase >= 1 || (b.state === 'dwell' && Math.random() < dt * 0.4)) { b.phase %= 1; this._puff(b, 1, b.state === 'dwell'); }
    this.loop('paddle', 'paddle_loop', b.group.position, near < 160 && b.speed > 0.2 ? Math.min(1, b.speed / 3) : 0);
    if (b.speed > 0.5 && near < 200 && Math.random() < dt * 4) {
      const vfx = g.sys('vfx'); b.group.localToWorld(_p.set(b.model.parts.wheel.x - 1.5, 0.1, (Math.random() - 0.5) * 5)); _p.y = b.level + 0.05;
      vfx.spawn?.('water_splash', { position: _p, scale: 0.8 });
    }
  }
  _placeBoat(dt) {
    const b = this.boat, L = b.lake;
    const x = L.x + Math.cos(b.a) * b.R, z = L.z + Math.sin(b.a) * b.R;
    // heading: along the circle (counter-clockwise as a grows), so forward = d/da
    const fx = -Math.sin(b.a), fz = Math.cos(b.a), yaw = Math.atan2(-fz, fx);
    this._t = (this._t || 0) + dt;
    b.group.position.set(x, b.level - 0.15 + Math.sin(this._t * 0.9) * 0.04, z);
    b.group.rotation.set(Math.sin(this._t * 0.7) * 0.012, yaw, Math.sin(this._t * 0.55 + 1) * 0.01, 'YXZ');
    b.wheel.rotation.z -= b.speed * dt / 1.9;
    b.group.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- shared
  _puff(v, n, idle = false) {
    const vfx = this.game.sys('vfx'); if (!vfx.spawn) return;
    for (const s of v.model.stacks) { v.group.localToWorld(_p.copy(s)); vfx.spawn(idle ? 'loco_idle_smoke' : 'loco_puff', { position: _p, count: n }); }
  }
  _sound(name, pos, volume = 1, pitch = 1) { if (pos.distanceTo(this.game.camera.position) > 400) return null; return this.game.audio.play(name, { position: pos, volume, pitch }); }
  loop(key, name, pos, volume) {
    let h = this.loops.get(key);
    if (volume <= 0.01) { if (h) { h.stop(0.4); this.loops.delete(key); } return; }
    if (!h) { h = this.game.audio.play(name, { position: pos, volume, loop: true }); this.loops.set(key, h); }
    h.setPosition(pos); h.setVolume(volume);
  }

  update(dt) {
    if (!TUNING.enabled || !this.engine) return;
    this._updateEngine(dt);
    if (this.boat) this._updateBoat(dt);
  }
  lateUpdate() { this.ride?.update(); }

  serialize() { const e = this.engine; return e ? { engine: { x: +e.position.x.toFixed(2), z: +e.position.z.toFixed(2), yaw: +e.yaw.toFixed(3) } } : null; }
  deserialize(d) {
    const e = this.engine; if (!e || !d?.engine) return;
    e.position.set(d.engine.x, 0, d.engine.z); e.yaw = d.engine.yaw ?? e.yaw; e.speed = 0; e.dyn?.setPose(e.position.x, e.position.z, e.yaw);
    this._placeEngine(0); if (!this.driving) this._engineCollider(true);
  }
  dispose() {
    if (this.ride?.active && (this.driving || this.game.player.vehicle === this.boat)) this.ride.leave();
    for (const c of this.colliders) this.game.physics.removeCollider(c);
    if (this.engine?.col) this.game.physics.removeCollider(this.engine.col);
    for (const h of this.boat?.humans || []) h.dispose();
    for (const h of this.loops.values()) h.stop();
    this.group?.removeFromParent(); this.kit?.dispose();
  }
}
