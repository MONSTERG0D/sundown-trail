import * as THREE from 'three';
import System from '../core/System.js';
import { EVENTS } from '../core/Events.js';
import { WORLD } from '../data/world.js';
import { GARAGE, WORKS, PAINTS, defaultMods, sanitizeMods, vehicleStats, vehicleLook, refitCost } from '../data/garage.js';
import { vehicleKit } from './RollingStock.js';
import { buildBuggy, buildMotorCar, finishVehicle } from './Wagons.js';
import { rideOf } from './Ride.js';
import { workshopPanel, chipRow, statBars, costLine, orbitCamera, el } from '../ui/Workshop.js';
import { Dynamics, SPECS } from './VehiclePhysics.js';
import { vehicleEnv, vehicleEffects, placeOnWheels, poseRunningGear } from './VehicleWorld.js';

/**
 * The 'garage' system (Part 22): vehicles Eli owns and the two works that build and fit them.
 *  - Copperbell Carriage Works (Lars Nyberg) sells a one-horse buggy with its own harness horse, and fits a different
 *    body (light runabout, surrey), paint, wheel colour, a hood or a fringed canopy, rubber or heavy wheels, lamps
 *    and a different horse.
 *  - Ironhorn Engine Works (Hamish Doyle) sells a steam runabout (boiler under the seat, tiller, chain drive) with a
 *    rear tonneau, paint, wire wheels and pneumatic tyres, a high-pressure or racing flash boiler, a horn or whistle
 *    and lamps; and refits the yard's traction engine No. 7 (livery, canopy, governor, strakes or rubber bands).
 * The workshop screen turns the camera round the vehicle in the yard while you choose, shows what each change does
 * to speed, pull, handling and comfort, and you pay only for what changes. Owned vehicles stay where you leave them
 * (saved); the works send for one for a dollar. Drive with W/S, A/D, Shift to hurry, H for the horn, E to get down.
 * API: open(works) · buy(id, mods) · refit(id, mods) · drive(id) · fetch(id, spot?) · owned · stats(id)
 */
export const TUNING = {
  reverse: 1.3, brake: 3.4, drag: 0.8, steerRate: 1.4, steerMax: 0.5, steerFade: 0.08, sprint: 1.2, wade: 0.7, hitSpeed: 3, hitDamage: 34,
  fetchFee: 1, engineFetchFee: 2, newHorse: 40, lampOn: 19.6, lampOff: 5.6, farFromWorks: 45, soundRange: 90, enabled: true,
  // Part 24b: the physics (transport/VehiclePhysics.js) drives them; these tune what you see and hear of it
  crash: 1.4, skidVolume: 0.5,
};
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _v = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const money = (x) => `$${x.toFixed(2)}`;

export default class Garage extends System {
  constructor(game) {
    super(game);
    this.owned = new Map(); this.engineMods = defaultMods('engine'); this.driving = null; this.loops = new Map(); this.ws = null; this._yards = {};
    this.stats = { owned: 0 };
  }

  async init() {
    const g = this.game, T = g.get('terrain');
    if (!T?.data) { console.info('[garage] needs terrain; skipped'); return; }
    this.terrain = T; this.kit = vehicleKit(); this.ride = rideOf(g);
    this.group = new THREE.Group(); this.group.name = 'Garage'; g.scene.add(this.group);
    this.collarGeo = new THREE.TorusGeometry(0.3, 0.07, 6, 14); this.strapGeo = new THREE.BoxGeometry(0.78, 0.06, 1.0);
    this._registerScreen();
    g.events.on(EVENTS.GAME_START, ({ newGame } = {}) => { if (newGame) this._reset(); });
    g.debug?.addTuning?.('Garage', TUNING);
    const y = this._yard('carriage'), y2 = this._yard('engine');
    console.info(`[garage] carriage works yard ${y ? `${y.x.toFixed(0)}, ${y.z.toFixed(0)}` : 'none'}; engine works yard ${y2 ? `${y2.x.toFixed(0)}, ${y2.z.toFixed(0)}` : 'none'}`);
  }

  // ---------------------------------------------------------------- API
  /** Opens the workshop at 'carriage' (Copperbell) or 'engine' (Ironhorn). @returns {boolean} */
  open(works = 'carriage', vehicle = null) {
    if (!WORKS[works] || !this.kit) return false;
    this.game.ui.openScreen('garage', { works, vehicle });
    return true;
  }
  /** Fitted options and stats of an owned vehicle (or the engine). */
  stats(id) { return vehicleStats(id, id === 'engine' ? this.engineMods : this.owned.get(id)?.mods || defaultMods(id)); }
  has(id) { return this.owned.has(id); }
  get list() { return [...this.owned.values()]; }

  /** Buys a vehicle with options (pays price + options) and parks it in its works' yard. */
  buy(id, mods = null) {
    const g = this.game, V = GARAGE[id];
    if (!V || V.yard || this.owned.has(id)) return false;
    const m = sanitizeMods(id, mods || defaultMods(id)), cost = V.price + refitCost(id, defaultMods(id), m);
    if (!g.sys('wallet').spend(cost, `garage:${id}`)) { g.ui.notify(`You need ${money(cost)}.`); return false; }
    const at = this._yard(this._worksOf(id)) || this._near(g.player.position, 6);
    const o = this._make(id, m, at.x, at.z, at.yaw);
    this.owned.set(id, o); this._own(o);
    g.audio.play('cash_register', { volume: 0.6 });
    g.events.emit('garage:bought', { id, mods: { ...m } });
    this.stats.owned = this.owned.size;
    return o;
  }
  /** Fits options to an owned vehicle (or No. 7), paying only for the slots that change. */
  refit(id, mods) {
    const g = this.game, isEngine = id === 'engine', o = this.owned.get(id);
    if (!isEngine && !o) return false;
    const from = isEngine ? this.engineMods : o.mods, to = sanitizeMods(id, mods), cost = refitCost(id, from, to);
    if (cost > 0 && !g.sys('wallet').spend(cost, `garage:refit:${id}`)) { g.ui.notify(`That comes to ${money(cost)}.`); return false; }
    if (isEngine) { this.engineMods = to; this._applyEngine(); }
    else { o.mods = to; this._rebuild(o, to); }
    g.audio.play('wrench_clank', { volume: 0.8 });
    g.events.emit('garage:refit', { id, mods: { ...to }, cost });
    return true;
  }
  /** Climbs aboard an owned vehicle. */
  drive(id) {
    const g = this.game, o = typeof id === 'string' ? this.owned.get(id) : id;
    if (!o || this.driving || g.player.state !== 'onFoot') return false;
    if (o.horse && !o.horse.alive) { g.ui.notify(`${o.horse.name || 'The horse'} is dead. The carriage works can find you another.`); return false; }
    this._collider(o, false);
    const seat = o.seats.find((s) => s.userData.role === 'driver') || o.seats[0];
    const ok = this.ride.board(seat, {
      vehicle: o, pose: 'sit', camera: 'ride', leaveLabel: 'Get down',
      boardText: o.def.kind === 'horse' ? 'W: walk on · S: whoa · A/D: steer · Shift: hurry her · H: holler' : 'W/S: throttle and brake · A/D: steer · Shift: open her up · H: horn',
      canLeave: () => Math.abs(o.speed) < 0.4,
      exitPoint: () => this._exitPoint(o),
      onLeave: () => { this.driving = null; o.speed = 0; o.dyn?.setPose(o.dyn.x, o.dyn.z, o.dyn.yaw); this.loop(`${o.id}:skid`, 'wheel_skid_loop', o.group.position, 0); this._collider(o, true); },
    });
    if (ok) { this.driving = o; this.game.audio.play(o.def.kind === 'steam' ? 'loco_hiss' : 'saddle_creak', { position: o.group.position, volume: 0.5 }); }
    return ok;
  }
  /** The works send for a vehicle: it turns up at the yard (or at `spot` {x, z, yaw}). */
  fetch(id, spot = null) {
    const o = this.owned.get(id); if (!o || this.driving === o) return false;
    const at = spot || this._yard(this._worksOf(id)); if (!at) return false;
    o.position.set(at.x, 0, at.z); o.yaw = at.yaw ?? o.yaw; o.speed = 0; o.steer = 0;
    o.dyn?.setPose(o.position.x, o.position.z, o.yaw);
    this._place(o, 0); this._collider(o, true);
    return true;
  }
  /** Lars finds a new harness horse when the old one dies. */
  replaceHorse(id = 'buggy') {
    const g = this.game, o = this.owned.get(id); if (!o?.horse || o.horse.alive) return false;
    if (!g.sys('wallet').spend(TUNING.newHorse, 'garage:horse')) { g.ui.notify(`A new harness horse is ${money(TUNING.newHorse)}.`); return false; }
    const look = vehicleLook(id, o.mods); o.horseKey = null; this._horse(o, look.horse, true); this._place(o, 0);
    return true;
  }

  // ---------------------------------------------------------------- vehicles
  _worksOf(id) { return Object.entries(WORKS).find(([, w]) => w.vehicles.includes(id))?.[0] || 'carriage'; }
  _make(id, mods, x, z, yaw) {
    const o = { id, def: GARAGE[id], name: GARAGE[id].name, mods: sanitizeMods(id, mods), position: new THREE.Vector3(x, 0, z), yaw: yaw ?? 0, speed: 0, steer: 0, phase: 0, t: Math.random() * 10, deck: null };
    this._rebuild(o, o.mods);
    return o;
  }
  /** (Re)builds a vehicle's model with a set of options: a preview while choosing, or what's fitted. */
  _rebuild(o, mods) {
    const look = vehicleLook(o.id, mods), kit = this.kit;
    if (o.group) this._disposeModel(o);
    const v = finishVehicle(o.id === 'buggy' ? buildBuggy(kit, look) : buildMotorCar(kit, look), kit);
    if (v.foreB) { const fore = new THREE.Group(); fore.name = 'shafts'; fore.position.set(v.parts.kingpin, 0, 0); v.foreB.build(fore, 'shafts'); fore.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); v.group.add(fore); o.fore = fore; } else o.fore = null;
    if (v.kit) o.fore = v.fore || null; // Part 24b: the kit's front axle carries its own shafts
    o.seats = v.seats.map((s) => { const ob = new THREE.Object3D(); ob.position.set(s.x, s.y, s.z); ob.rotation.y = Math.PI / 2 + (s.yaw || 0); ob.userData.role = s.role; (v.seatParent || v.group).add(ob); return ob; });
    o.model = v; o.group = v.group; o.look = look; o.stats = vehicleStats(o.id, mods);
    // Part 24b: the physics body (rebuilt with the fittings: wheels, tyres and body change how she handles)
    const kind = o.def.kind === 'horse' ? 'buggy' : 'runabout';
    const geo = v.geometry || { front: v.front, rear: v.rear, track: v.track, rf: v.wheels.find((w) => w.steer)?.r ?? 0.45, rr: v.wheels.find((w) => !w.steer)?.r ?? 0.5, steer: kind === 'buggy' ? 'axle' : 'knuckle' };
    o.dyn = new Dynamics(SPECS[kind], geo, look, kind).setStats(o.stats).setPose(o.position.x, o.position.z, o.yaw);
    o.probes = kind === 'buggy'
      ? [{ a: v.rear - 0.15, r: 0.72 }, { a: (v.front + v.rear) / 2, r: 0.75 }, { a: v.front + 0.35, r: 0.62 }, { a: v.front + 1.82 + 0.75, r: 0.45 }]
      : [{ a: v.rear - 0.3, r: 0.72 }, { a: (v.front + v.rear) / 2, r: 0.75 }, { a: v.front + 0.25, r: 0.7 }];
    this.group.add(v.group);
    if (o.id === 'buggy') this._horse(o, look.horse);
    this._place(o, 0);
    if (o.col) this._collider(o, true);
  }
  _disposeModel(o) {
    o.group.removeFromParent();
    o.group.traverse((m) => { if (m.isMesh && !m.geometry.userData.cached) m.geometry.dispose(); });
    o.group = null;
  }
  /** The buggy's harness horse: created once per breed and coat (a new one replaces a dead one). */
  _horse(o, hl, force = false) {
    if (!hl) return;
    const key = `${hl.breed}|${hl.coat}|${hl.name}`;
    if (o.horse && o.horseKey === key && !force) return;
    if (o.horse) { o.horse.dispose?.(); o.horse = null; }
    const hs = this.game.get('horses');
    if (!hs?.createHorse || hs.isFallback) return;
    const h = hs.createHorse({ seed: `garage:${hl.name}:${o.showroom ? 'show' : 'own'}`, breed: hl.breed, coat: hl.coat, name: hl.name, harness: true, faction: 'civilian' });
    if (!h) return;
    h.controller.update = () => {}; // the buggy moves it
    h.rig.reins?.removeFromParent();
    const bone = h.rig.bones?.find((b) => b.name === 'neck1');
    if (bone) {
      const m = this.kit.materials, collar = new THREE.Mesh(this.collarGeo, m.leather); collar.position.set(0, 0.05, -0.1); collar.rotation.x = -0.75; collar.castShadow = true;
      const strap = new THREE.Mesh(this.strapGeo, m.leather); strap.position.set(0, -0.32, 0.55); strap.rotation.x = 0.12; bone.add(collar, strap);
    }
    o.horse = h; o.horseKey = key;
  }
  /** Eli's own: the "Drive" prompt and a collider when it's parked. */
  _own(o) {
    const g = this.game;
    o.boardAt = new THREE.Vector3();
    o.handle = g.interact?.register({
      position: o.boardAt, radius: 2.1, priority: 0.7, label: () => `Drive the ${o.look.body === 'surrey' ? 'surrey' : o.def.kind === 'horse' ? 'buggy' : o.look.body === 'tonneau' ? 'steam tonneau' : 'steam runabout'}`,
      condition: () => g.player.state === 'onFoot' && !this.driving && !g.ui.isScreenOpen(), onInteract: () => this.drive(o),
    });
    this._place(o, 0); this._collider(o, true);
  }
  _forget(o) {
    if (this.driving === o) this.ride.leave();
    this._collider(o, false);
    if (o.handle) this.game.interact?.unregister(o.handle);
    if (o.group) this._disposeModel(o);
    o.horse?.dispose?.(); o.horse = null;
    for (const k of [`${o.id}:roll`, `${o.id}:burner`, `${o.id}:skid`]) { const h = this.loops.get(k); if (h) { h.stop(0.2); this.loops.delete(k); } }
  }
  _collider(o, on) {
    const ph = this.game.physics;
    if (o.col) { ph.removeCollider(o.col); o.col = null; }
    if (!on || !o.group) return;
    const v = o.model, cx = (v.front + v.rear) / 2;
    o.col = ph.addCollider({ type: 'box', position: o.group.localToWorld(_p.set(cx, 0.9, 0)), size: new THREE.Vector3(Math.max(2, v.front - v.rear + 0.9), 1.8, 1.55), rotationY: o.yaw, surface: 'wood', tag: 'vehicle' });
  }
  _exitPoint(o) {
    for (const s of [1, -1]) {
      o.group.localToWorld(_p.set(o.model.parts.bodyX ?? 0, 0, s * 1.25));
      if (!this._blocked(_p.x, _p.z, this.terrain.getHeightAt(_p.x, _p.z), 0.35)) { _p.y = Math.max(this.terrain.getHeightAt(_p.x, _p.z), o.deck ?? -Infinity); return _p.clone(); }
    }
    o.group.localToWorld(_p.set(o.model.rear - 1.2, 0, 0)); _p.y = this.terrain.getHeightAt(_p.x, _p.z);
    return _p.clone();
  }

  // ---------------------------------------------------------------- driving
  /** Something solid at (x, z) between knee and head height above y. */
  _blocked(x, z, y, r = 0.5) {
    for (const c of this.game.physics.query(x - r, z - r, x + r, z + r)) {
      if (c.tag === 'vehicle' || (c.maxY != null && (c.maxY <= y + 0.4 || c.minY >= y + 1.7))) continue;
      const dx = x - c.position.x, dz = z - c.position.z;
      if (c.type === 'box') { const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos; if (Math.abs(lx) < c.size.x / 2 + r && Math.abs(lz) < c.size.z / 2 + r) return true; }
      else if (Math.hypot(dx, dz) < (c.radius || 0.5) + r) return true;
    }
    return false;
  }
  /**
   * Part 24b: one step of the physics (transport/VehiclePhysics.js). The horse or the engine pulls, the tyres grip
   * the ground under each wheel (or don't), hills pull back, walls and cliffs stop you with a knock.
   */
  _drive(o, dt) {
    const g = this.game, input = g.input, me = this.driving === o, d = o.dyn;
    let thr = 0, steer = 0, boost = false;
    if (me && g.state === 'playing' && !g.ui.isScreenOpen()) {
      thr = input.move.y; steer = -input.move.x; boost = input.isDown('sprint');
      if (input.pressed('whistle')) this.horn(o);
    }
    if (o.horse && !o.horse.alive) thr = 0;
    d.setStats(o.stats);
    const env = this._env(o);
    d.step(dt, { throttle: thr, steer, boost, hold: true }, env);
    o.position.set(d.x, 0, d.z); o.yaw = d.yaw; o.speed = d.forward; o.steer = d.steer;
    const th = this.terrain.getHeightAt(d.x, d.z); o.deck = d.groundY > th + 0.25 ? d.groundY : null;
    if (d.impact > TUNING.crash) this._bump(o, d.impact);
    this._place(o, dt);
    if (me) this._hitPeople(o);
    this._effects(o, dt);
  }
  /** What the physics asks of the world for one vehicle (VehicleWorld.js; reused, so no garbage each frame). */
  _env(o) {
    if (!o._env) o._env = vehicleEnv(this.game, this.terrain, o, o.probes);
    return o._env.update();
  }
  /** A knock: the louder and the harder the shake, the faster you hit. */
  _bump(o, impact = 3) {
    const k = Math.min(1, impact / 6);
    this.game.audio.play('cart_crash', { position: o.group.position, volume: 0.35 + 0.65 * k, pitch: o.def.kind === 'horse' ? 1 : 0.9 });
    if (this.driving === o) this.game.cameraRig?.shake?.(0.08 + 0.25 * k, 0.15 + 0.2 * k);
    if (o.horse && impact > 4.5) this.game.audio.play('horse_hurt', { position: o.horse.position, volume: 0.7 });
  }
  /** Dust off dry roads, mud thrown up, spray when wading, and the tyres scrubbing when they slide. */
  _effects(o, dt) {
    const d = o.dyn, sp = Math.abs(d.forward), near = o.group.position.distanceTo(this.game.camera.position) < TUNING.soundRange;
    this.loop(`${o.id}:skid`, 'wheel_skid_loop', o.group.position, near && sp > 1 ? Math.min(1, d.skid * 1.4) * TUNING.skidVolume * Math.min(1, sp / 4) : 0);
    if (near) vehicleEffects(this.game, this.terrain, o, dt);
  }
  _hitPeople(o) {
    if (Math.abs(o.speed) < TUNING.hitSpeed) return;
    for (const n of this.game.get('npcs')?.list || []) {
      if (n.dead || n.position.distanceTo(o.group.position) > 6) continue;
      o.group.worldToLocal(_p.copy(n.position));
      const front = o.horse ? o.model.parts.kingpin + o.model.parts.horse.along + 1.2 : o.model.front + 0.4;
      if (Math.abs(_p.z) < 0.9 && _p.x > o.model.rear - 0.4 && _p.x < front && !((n._runOverT || 0) > this.game.now)) {
        n._runOverT = this.game.now + 1.2; // once, not every frame they're under the wheels
        n.takeDamage?.({ amount: TUNING.hitDamage * Math.min(1.6, Math.abs(o.speed) / 5), source: this.game.player.entity, direction: _v.set(Math.cos(o.yaw), 0.3, -Math.sin(o.yaw)) });
      }
    }
  }
  /**
   * Sits the vehicle on the ground under its four wheels; Part 24b: the body rides its springs (heave, pitch, roll from
   * the physics' suspension), the springs squash, the wheels turn at their own speed (or lock, or spin), the front axle
   * or knuckles steer, the tiller swings; walks the horse.
   */
  _place(o, dt) {
    const v = o.model, d = o.dyn; if (!v || !o.group || !d) return;
    if (dt === 0) d._ground(this._env(o));
    placeOnWheels(o, v, d, this._basis || (this._basis = { x: _x, y: _y, z: _z, m: _m }));
    poseRunningGear(v, d, o.fore);
    o.group.updateMatrixWorld(true);
    if (o.horse) {
      o.group.localToWorld(_p.set(v.parts.kingpin, 0, 0));
      const a = o.yaw + d.steer, dx = Math.cos(a), dz = -Math.sin(a), hx = _p.x + dx * v.parts.horse.along, hz = _p.z + dz * v.parts.horse.along;
      o.horse.position.set(hx, o.deck != null ? o.deck : this.terrain.getHeightAt(hx, hz), hz); o.horse.yaw = Math.atan2(-dx, -dz);
      if (dt === 0) o.horse.animator?.teleported?.();
    }
    if (o.boardAt) o.group.localToWorld(o.boardAt.set(v.parts.bodyX ?? 0, 0.6, 1.0));
  }
  /** H: the horn, the whistle, or (on the buggy) a holler at the horse. */
  horn(o) {
    const g = this.game, pos = o.group.position, h = o.look.horn;
    if (o.def.kind === 'horse') { g.audio.play('voice_blip_low', { position: pos, volume: 0.9 }); g.ui.subtitle?.('Eli', ['Hup! Get on, now.', 'Walk on!', 'Hyah!'][Math.floor(Math.random() * 3)], 1.6); return; }
    if (h === 'chime') g.audio.play('chime_whistle', { position: pos, volume: 1 });
    else if (h === 'whistle') g.audio.play('loco_whistle_short', { position: pos, volume: 0.8, pitch: 1.7 });
    else g.audio.play('bulb_horn', { position: pos, volume: 1 });
  }

  // ---------------------------------------------------------------- the works' yards
  _shopBuilding(shop) {
    for (const t of this.game.get('towns')?.towns?.values?.() || []) for (const b of t.buildings || []) if (b.spec?.shop === shop) return b;
    return null;
  }
  /** Room for a vehicle (and its horse) at (x, z) heading `yaw`: dry, fairly level, off the road, nothing in the way. */
  _fits(x, z, yaw, back = -1.6, front = 4.2) {
    const T = this.terrain, fx = Math.cos(yaw), fz = -Math.sin(yaw);
    let lo = Infinity, hi = -Infinity;
    for (let a = back; a <= front + 1e-6; a += (front - back) / 4) {
      const px = x + fx * a, pz = z + fz * a, h = T.getHeightAt(px, pz);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
      if (T.isWater?.(px, pz) || (T.getRoadInfo?.(px, pz)?.distance ?? 99) < 4.5 || this._blocked(px, pz, h, 1.0)) return false;
      if (Math.abs(px) > WORLD.wall - 10 || Math.abs(pz) > WORLD.wall - 10) return false;
    }
    return hi - lo < 1.3;
  }
  /**
   * Where a works parks its vehicles: the most open spot round the back or the side of the building (room to walk
   * round it, and for the workshop camera), facing along the building.
   */
  _yard(works) {
    if (this._yards[works]) return this._yards[works];
    const b = this._shopBuilding(WORKS[works]?.shop); if (!b) return null;
    const yaw = b.spec.yaw, nx = Math.sin(yaw), nz = Math.cos(yaw), tx = Math.cos(yaw), tz = -Math.sin(yaw), w = b.spec.w, d = b.spec.d;
    const along = Math.atan2(-tz, tx), c = { x: b.front.x - nx * d / 2, z: b.front.z - nz * d / 2 }; // the building's centre
    let best = null;
    const consider = (x, z, score) => {
      for (const yy of [along, along + Math.PI]) {
        if (!this._fits(x, z, yy)) continue;
        let open = 0; for (const r of [4, 7]) for (let a = 0; a < 12; a++) { const px = x + Math.cos(a * 0.5236) * r, pz = z + Math.sin(a * 0.5236) * r; if (!this._blocked(px, pz, this.terrain.getHeightAt(px, pz), 0.4)) open++; }
        const s2 = open * 2 + score;
        if (!best || s2 > best.s) best = { x, z, yaw: yy, s: s2 };
      }
    };
    for (const back of [d / 2 + 4, d / 2 + 7, d / 2 + 10]) for (const off of [0, -3, 3]) consider(c.x - nx * back + tx * off, c.z - nz * back + tz * off, 6);
    for (const side of [1, -1]) for (const off of [4, 7]) for (const fwd of [0, -3, 3]) consider(c.x + tx * side * (w / 2 + off) + nx * fwd, c.z + tz * side * (w / 2 + off) + nz * fwd, 3);
    for (const fwd of [6, 9]) for (const off of [-4, 4]) consider(b.front.x + nx * fwd + tx * off, b.front.z + nz * fwd + tz * off, 0);
    if (best) return (this._yards[works] = { x: best.x, z: best.z, yaw: best.yaw, building: b });
    const p = this._near(b.front, 8);
    return (this._yards[works] = { ...p, building: b });
  }
  _near(c, R) {
    for (let r = 3; r <= R * 3; r += 2) for (let a = 0; a < 12; a++) { const x = c.x + Math.cos(a * 0.52) * r, z = c.z + Math.sin(a * 0.52) * r; if (this._fits(x, z, a * 0.52)) return { x, z, yaw: a * 0.52 }; }
    return { x: c.x + 4, z: c.z, yaw: 0 };
  }

  // ---------------------------------------------------------------- traction engine refit (the vehicles system owns her)
  _applyEngine(mods = this.engineMods) {
    const V = this.game.get('vehicles');
    if (!V?.refitEngine || V.isFallback) return false;
    return V.refitEngine(vehicleLook('engine', mods), vehicleStats('engine', mods));
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    if (!TUNING.enabled || !this.kit) return;
    const g = this.game, cam = g.camera.position;
    for (const o of this.owned.values()) {
      if (this.driving === o || (o.dyn && !o.dyn.asleep)) this._drive(o, dt);
      else if (this.loops.has(`${o.id}:skid`)) this.loop(`${o.id}:skid`, 'wheel_skid_loop', o.group.position, 0);
      const d = o.group.position.distanceTo(cam);
      this._sounds(o, d, dt);
    }
    // lamps light at dusk
    const h = g.sys('sky')?.timeOfDay ?? 12, lit = h >= TUNING.lampOn || h < TUNING.lampOff, mat = this.kit.materials.lampLit;
    if (mat) { const want = lit ? 2.4 : 0; if (mat.emissiveIntensity !== want) mat.emissiveIntensity = want; }
  }
  _sounds(o, d, dt) {
    const near = d < TUNING.soundRange, sp = Math.abs(o.speed);
    if (o.def.kind === 'horse') this.loop(`${o.id}:roll`, 'wagon_roll_loop', o.group.position, near && sp > 0.3 ? Math.min(1, sp / 5) * (o.look.tyres === 'rubber' ? 0.3 : 0.6) : 0);
    else {
      this.loop(`${o.id}:burner`, 'steamcar_burner_loop', o.group.position, d < 40 ? (this.driving === o ? 0.55 : 0.22) : 0);
      o.phase += sp * dt / (2 * Math.PI * 0.42) * 4;
      if (o.phase >= 1) { o.phase %= 1; if (near) this.game.audio.play('steamcar_chuff', { position: o.group.position, volume: 0.35 + Math.min(0.35, sp * 0.04), pitch: 0.9 + Math.min(0.5, sp * 0.04) }); this._puff(o, false); }
      o.idleT = (o.idleT || 0) - dt;
      if (o.idleT <= 0) { o.idleT = 1.6 + Math.random(); if (sp < 0.3 && d < 120) this._puff(o, true); }
    }
  }
  _puff(o, idle) {
    const vfx = this.game.sys('vfx'); if (!vfx.spawn) return;
    for (const s of o.model.stacks) { o.group.localToWorld(_p.copy(s)); vfx.spawn(idle ? 'loco_idle_smoke' : 'loco_puff', { position: _p, count: 1, scale: 0.3 }); }
  }
  loop(key, name, pos, volume) {
    let h = this.loops.get(key);
    if (volume <= 0.01) { if (h) { h.stop(0.4); this.loops.delete(key); } return; }
    if (!h) { h = this.game.audio.play(name, { position: pos, volume, loop: true }); if (!h) return; this.loops.set(key, h); }
    h.setPosition?.(pos); h.setVolume?.(volume);
  }
  lateUpdate() { this.ride?.update(); }

  // ---------------------------------------------------------------- the workshop screen
  _registerScreen() {
    const ui = this.game.ui;
    ui.registerScreen('garage', { build: (u, data) => this._screen(data), onClose: () => this._closeScreen() });
  }
  _screen({ works = 'carriage', vehicle = null } = {}) {
    const g = this.game, ui = g.ui, W = WORKS[works];
    const P = workshopPanel(ui, W.name, `${W.keeper} runs the shop.`);
    this.ws = { works, P, id: null, pick: null, show: null, cam: null };
    this._select(vehicle && W.vehicles.includes(vehicle) ? vehicle : W.vehicles[0]);
    P.render((b) => this._body(b));
    return P.root;
  }
  /** Picks the vehicle the screen works on: Eli's own, No. 7, or one on show in the yard. */
  _select(id) {
    const ws = this.ws, g = this.game;
    if (ws.id && ws.id !== id) this._revert();
    ws.id = id; ws.pick = { ...(id === 'engine' ? this.engineMods : this.owned.get(id)?.mods || defaultMods(id)) };
    if (ws.show) { this._forget(ws.show); ws.show = null; }
    if (id !== 'engine' && !this.owned.has(id)) {
      const at = this._yard(ws.works) || this._near(g.player.position, 6);
      ws.show = this._make(id, ws.pick, at.x, at.z, at.yaw); ws.show.showroom = true;
    }
    this._camera();
  }
  _target() {
    const ws = this.ws; if (!ws) return null;
    if (ws.id === 'engine') return this.game.get('vehicles')?.engine?.group || null;
    return (ws.show || this.owned.get(ws.id))?.group || null;
  }
  _camera() {
    const ws = this.ws, grp = this._target();
    ws.cam?.stop(); ws.cam = null;
    if (!grp) return;
    const len = ws.id === 'engine' ? 6 : ws.id === 'buggy' ? 6.5 : 4;
    ws.cam = orbitCamera(this.game, { target: (out) => out.copy(grp.position), radius: len * 1.05 + 2, height: ws.id === 'engine' ? 2.8 : 2.0, lookY: ws.id === 'engine' ? 1.4 : 0.8, yaw: 0.9, spin: 0.1, fov: 42, collide: true, minRadius: 2.2 });
  }
  /** Shows the picked options on the model (a preview until you pay). */
  _preview() {
    const ws = this.ws;
    if (ws.id === 'engine') { this._applyEngine(ws.pick); return; }
    const o = ws.show || this.owned.get(ws.id); if (o) this._rebuild(o, ws.pick);
  }
  /** Puts back what's fitted (closing without paying). */
  _revert() {
    const ws = this.ws; if (!ws?.id) return;
    if (ws.id === 'engine') this._applyEngine();
    else { const o = this.owned.get(ws.id); if (o && JSON.stringify(ws.pick) !== JSON.stringify(o.mods)) this._rebuild(o, o.mods); }
  }
  _closeScreen() {
    const ws = this.ws; if (!ws) return;
    this._revert();
    if (ws.show) { this._forget(ws.show); ws.show = null; }
    ws.cam?.stop(); this.ws = null;
  }
  _body(b) {
    const g = this.game, ui = g.ui, ws = this.ws, W = WORKS[ws.works], id = ws.id, V = GARAGE[id], wallet = g.sys('wallet');
    const own = this.owned.get(id), isEngine = id === 'engine', fitted = isEngine ? this.engineMods : own?.mods || defaultMods(id);
    // vehicle tabs
    if (W.vehicles.length > 1) {
      const tabs = el('div', 'sd-shop-tabs');
      for (const vid of W.vehicles) { const t = ui.button(vid === 'engine' ? 'No. 7' : GARAGE[vid].name.replace(/^Doyle s/, 'S'), () => { this._select(vid); ws.P.render(); }); t.dataset.key = `tab:${vid}`; if (vid === id) t.classList.add('on'); tabs.append(t); }
      b.append(tabs);
    }
    b.append(el('div', 'sd-work-note', V.blurb));
    // where it is: the works can send for an owned vehicle left somewhere else
    const home = isEngine ? g.get('vehicles')?.engineHome : this._yard(ws.works), grp = this._target();
    const far = home && grp && Math.hypot(grp.position.x - home.x, grp.position.z - home.z) > TUNING.farFromWorks;
    if (far && (own || isEngine)) {
      const fee = isEngine ? TUNING.engineFetchFee : TUNING.fetchFee;
      b.append(el('div', 'sd-work-note', isEngine ? 'No. 7 is out on the road somewhere. Doyle\'s lads can steam her back.' : `Your ${V.name.toLowerCase()} is out on the road. ${W.keeper.split(' ')[0]} can send a boy for it.`));
      const fb = ui.button(`Send for it (${money(fee)})`, () => {
        if (!wallet.spend(fee, 'garage:fetch')) { ui.notify(`That's ${money(fee)}.`); return; }
        if (isEngine) g.get('vehicles')?.returnEngine?.(); else this.fetch(id);
        this._camera(); ws.P.render();
      }, { primary: true });
      fb.dataset.key = 'fetch'; b.append(fb);
      return;
    }
    if (own?.horse && !own.horse.alive) {
      b.append(el('div', 'sd-work-note', `${own.horse.name || 'Your horse'} is dead. Lars can find you another harness horse.`));
      b.append(ui.button(`A new horse (${money(TUNING.newHorse)})`, () => { this.replaceHorse(id); ws.P.render(); }, { primary: true }));
    }
    // options, slot by slot
    for (const [slot, d] of Object.entries(V.slots)) {
      const opts = Object.entries(d.options).map(([k, o]) => ({ key: k, name: o.name, price: o.price, swatch: o.swatch, note: o.note }));
      b.append(chipRow(ui, d.label, opts, ws.pick[slot], (k) => { ws.pick[slot] = k; this._preview(); ws.P.render(); g.audio.play('wrench_clank', { volume: 0.35 }); }, { fitted: own || isEngine ? fitted[slot] : null }));
    }
    // what it does
    const now = vehicleStats(id, ws.pick), was = vehicleStats(id, own || isEngine ? fitted : defaultMods(id)), top = V.base.speed * 1.75;
    b.append(statBars([
      { label: 'Top speed', now: now.speed, was: was.speed, max: top, fmt: (x) => `${Math.round(x * 2.237)} mph` },
      { label: 'Pull', now: now.accel, was: was.accel, max: V.base.accel * 1.6, fmt: (x) => x.toFixed(2) },
      { label: 'Handling', now: now.handling, was: was.handling, max: 1.3, fmt: (x) => Math.round(x * 100).toString() },
      { label: 'Comfort', now: now.comfort, was: was.comfort, max: 1.3, fmt: (x) => Math.round(x * 100).toString() },
      { label: 'Seats', now: now.seats, was: was.seats, max: 4, fmt: (x) => String(x) },
    ]));
    // price and the buttons
    const foot = el('div', 'sd-work-foot');
    if (!own && !isEngine) {
      const cost = V.price + refitCost(id, defaultMods(id), ws.pick);
      b.append(costLine('Price', cost, `You have ${money(wallet.money)}`));
      const buy = ui.button(`Buy it — ${money(cost)}`, () => { const o = this.buy(id, ws.pick); if (o) { if (ws.show) { this._forget(ws.show); ws.show = null; } ui.notify(`The ${V.name.toLowerCase()} is yours. It's waiting in the yard.`, { duration: 4 }); this._camera(); ws.P.render(); } }, { primary: true, disabled: wallet.money < cost });
      buy.dataset.key = 'buy'; foot.append(buy);
    } else {
      const cost = refitCost(id, fitted, ws.pick), changed = JSON.stringify(sanitizeMods(id, ws.pick)) !== JSON.stringify(sanitizeMods(id, fitted));
      b.append(costLine('Work', cost, changed ? `You have ${money(wallet.money)}` : 'Pick what to change'));
      const fit = ui.button(cost > 0 ? `Fit it — ${money(cost)}` : 'Fit it', () => { if (this.refit(id, ws.pick)) { ui.notify(isEngine ? 'Doyle\'s men have her refitted.' : 'All fitted.', { duration: 3 }); ws.P.render(); } }, { primary: true, disabled: !changed || wallet.money < cost });
      fit.dataset.key = 'fit'; foot.append(fit);
      const undo = ui.button('Undo changes', () => { ws.pick = { ...fitted }; this._preview(); ws.P.render(); }, { disabled: !changed }); undo.dataset.key = 'undo'; foot.append(undo);
    }
    const l = ui.button('◀', () => ws.cam?.turn(-0.6)); l.dataset.key = 'turnL'; const r = ui.button('▶', () => ws.cam?.turn(0.6)); r.dataset.key = 'turnR';
    foot.append(l, r, ui.button('Done', () => ui.closeScreen()));
    b.append(foot);
  }

  // ---------------------------------------------------------------- save
  _reset() {
    for (const o of this.owned.values()) this._forget(o);
    this.owned.clear(); this.engineMods = defaultMods('engine'); this._applyEngine(); this.stats.owned = 0;
  }
  serialize() {
    return {
      owned: [...this.owned.values()].map((o) => ({ id: o.id, mods: { ...o.mods }, x: +o.position.x.toFixed(2), z: +o.position.z.toFixed(2), yaw: +o.yaw.toFixed(3) })),
      engine: { ...this.engineMods },
    };
  }
  deserialize(d) {
    if (!this.kit) return;
    for (const o of this.owned.values()) this._forget(o);
    this.owned.clear();
    for (const s of d?.owned || []) {
      if (!GARAGE[s.id] || GARAGE[s.id].yard || this.owned.has(s.id)) continue;
      const o = this._make(s.id, s.mods, s.x ?? 0, s.z ?? 0, s.yaw ?? 0);
      this.owned.set(s.id, o); this._own(o);
    }
    this.engineMods = sanitizeMods('engine', d?.engine || {});
    this._applyEngine();
    this.stats.owned = this.owned.size;
  }
  dispose() {
    if (this.ws) this._closeScreen();
    for (const o of this.owned.values()) this._forget(o);
    for (const h of this.loops.values()) h.stop?.();
    this.collarGeo?.dispose(); this.strapGeo?.dispose();
    this.group?.removeFromParent(); this.kit?.dispose();
  }
}
export { PAINTS };
