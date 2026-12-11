import * as THREE from 'three';
import { byDensity } from '../core/Quality.js';
import System from '../core/System.js';
import { WORLD } from '../data/world.js';
import { RoadGraph } from '../ui/Gps.js';
import { ROUTES, buildRoute } from './Routes.js';
import { vehicleKit } from './RollingStock.js';
import { buildStagecoach, buildWagon, finishVehicle } from './Wagons.js';
import { rideOf } from './Ride.js';
import { Suspension, SPECS, roadNoise } from './VehiclePhysics.js';

/**
 * Road traffic (Part 18): the Overland stagecoach and freight wagons drawn by teams of horses, running round trips
 * between the towns, the mine, the lumber camp and the homesteads along the road network (keeping to the right).
 * They stop at each place on their route, slow for bends, follow one another, wait for Eli if he stands in the road
 * (the driver hollers), and hurt if they run him down. Eli can ride inside the stage ($2) and get off at any stop.
 * How many run at once follows the quality preset (Low 2, Medium 4, High 7).
 */
export const TUNING = {
  count: { low: 2, medium: 4, high: 7 }, countByLevel: [2, 4, 7, 9], lane: 1.55, stageSpeed: 5.6, wagonSpeed: 2.7, accel: 0.8, decel: 1.6, lateral: 0.9,
  dwell: 35, endDwell: 50, offmapDwell: 90, follow: 16, yieldAhead: 15, hollerAfter: 2.5, hitSpeed: 2, fare: 2, colliderRange: 50,
  soundRange: 90, enabled: true,
};

const _p = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

class Vehicle {
  constructor(sys, route, path, stops, i) {
    this.sys = sys; this.route = route; this.id = route.id; this.name = route.name; this.path = path; this.C = path.length; this.stops = stops;
    this.S = (path.length * (0.13 + 0.31 * i)) % path.length; this.v = 0; this.state = 'run'; this.wait = 0; this.stopIdx = 0; this._holler = 0;
    const kit = sys.kit;
    this.v0 = route.kind === 'stage' ? TUNING.stageSpeed : TUNING.wagonSpeed;
    const model = route.kind === 'stage' ? buildStagecoach(kit) : buildWagon(kit, route.kind);
    finishVehicle(model, kit);
    this.model = model; this.group = model.group; this.group.name = route.name; sys.group.add(this.group);
    this.seats = model.seats.map((s) => { const o = new THREE.Object3D(); o.position.set(s.x, s.y, s.z); o.rotation.y = Math.PI / 2 + (s.yaw || 0); o.userData.role = s.role; (model.seatParent || this.group).add(o); return o; });
    // Part 24b: the body rides its thoroughbraces (the stage rocks fore and aft) or its bolster springs
    const sp = SPECS[route.kind === 'stage' ? 'coach' : 'wagon'];
    this.susp = new Suspension({ hz: sp.springHz, zeta: sp.zeta, travel: sp.travel, pitchGain: sp.pitchGain, rollGain: sp.rollGain, length: model.wheelbase || 2.4, track: (model.track || 0.9) * 2 });
    this.ax = 0; this.ay = 0; this._pv = 0; this._pyaw = null;
    this._team(); this._crew(); this._nextStop();
    this.steer = 0;
  }
  _team() {
    const hs = this.sys.game.get('horses'), t = this.model.team; this.horses = [];
    if (!hs?.createHorse) return;
    const coats = this.route.kind === 'stage' ? ['bay', 'black', 'chestnut', 'bay'] : ['dappleGrey', 'chestnut', 'black', 'bay'];
    for (let p = 0; p < t.pairs; p++) for (const side of [-1, 1]) {
      const h = hs.createHorse({ seed: `${this.id}:${p}:${side}`, breed: t.breed, coat: coats[(p * 2 + (side > 0 ? 1 : 0)) % 4], harness: true, faction: 'civilian', name: 'Team horse' });
      h.controller.update = () => {}; // the vehicle moves its team
      h.rig.reins?.removeFromParent();
      h.team = { along: t.front + p * t.spacing, side: side * t.lateral };
      this._collar(h);
      this.horses.push(h);
    }
  }
  /** A collar and hames on the neck bone, so the team looks harnessed. */
  _collar(h) {
    const bone = h.rig.bones.find((b) => b.name === 'neck1'); if (!bone) return;
    const m = this.sys.kit.materials;
    const collar = new THREE.Mesh(this.sys.collarGeo, m.leather); collar.position.set(0, 0.05, -0.1); collar.rotation.x = -0.75; collar.castShadow = true;
    const strap = new THREE.Mesh(this.sys.strapGeo, m.leather); strap.position.set(0, -0.32, 0.55); strap.rotation.x = 0.12;
    bone.add(collar); bone.add(strap);
  }
  _crew() {
    const chars = this.sys.game.get('characters'); this.humans = [];
    if (!chars) return;
    for (const seat of this.seats) {
      const role = seat.userData.role;
      if (role !== 'driver' && !(role === 'guard' && this.route.kind === 'stage') && !(role === 'passenger' && this.route.kind === 'covered' && seat.position.y > 1)) continue;
      const h = chars.createHuman({ seed: `${this.id}:${role}`, role: role === 'guard' ? 'lawman' : this.route.kind === 'stage' ? 'cowboy' : role === 'passenger' ? 'ranchwoman' : 'farmer', parent: seat });
      h.object3d.scale.setScalar(h.look.height || 1); h.teleported(); h.setState('sit', { fade: 0.01 });
      seat.userData.taken = true; this.humans.push(h);
    }
  }
  _nextStop() {
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.stops.length; i++) { const d = this._ahead(this.stops[i].S); if (d < bd) { bd = d; best = i; } }
    this.stopIdx = best;
  }
  _ahead(S) { const d = (S - this.S) % this.C; return d < 0 ? d + this.C : d; }

  update(dt, others) {
    const T = TUNING, g = this.sys.game;
    if (this.horses.some((h) => !h.alive)) { this.v = Math.max(0, this.v - T.decel * 2 * dt); this.state = 'stranded'; }
    if (this.state === 'dwell') {
      this.wait -= dt;
      if (this.wait <= 0) { this.state = 'run'; this.atStop = null; this.stopIdx = (this.stopIdx + 1) % this.stops.length; }
    } else if (this.state === 'run') {
      const stop = this.stops[this.stopIdx], dStop = this._ahead(stop.S);
      let limit = dStop;
      // follow traffic ahead in the same lane; wait for Eli in the road
      for (const o of others) {
        if (o === this) continue;
        const dx = o.group.position.x - this.group.position.x, dz = o.group.position.z - this.group.position.z;
        if (dx * dx + dz * dz > 30 * 30) continue;
        this.group.worldToLocal(_p.copy(o.group.position));
        if (_p.x > 0 && _p.x < T.follow + o.model.length && Math.abs(_p.z) < 1.8) limit = Math.min(limit, _p.x - (this.model.length + o.model.length) / 2 - 3);
      }
      // Part 23d: a washed-out road ahead: pull up short and wait for it to be mended
      for (const w of g.get('longrain')?.blocks || []) {
        if (Math.abs(w.x - this.group.position.x) > 70 || Math.abs(w.z - this.group.position.z) > 70) continue;
        this.group.worldToLocal(_p.set(w.x, this.group.position.y, w.z));
        if (_p.x > 0 && _p.x < 60 && Math.abs(_p.z) < 7) limit = Math.min(limit, _p.x - this.model.length / 2 - 8);
      }
      const pl = g.player;
      if (pl.state !== 'vehicle' || pl.vehicle !== this) {
        this.group.worldToLocal(_p.copy(pl.position));
        const front = this.model.team.front + this.model.team.spacing * (this.model.team.pairs - 1) + 1.2;
        if (_p.x > 0 && _p.x < front + T.yieldAhead && Math.abs(_p.z) < 1.8 && Math.abs(_p.y) < 3) {
          limit = Math.min(limit, _p.x - front - 1);
          if (this.v < 0.3 && (this._holler += dt) > T.hollerAfter) { this._holler = -12; if (pl.position.distanceTo(this.group.position) < 30) this.sys.holler(this); }
        } else this._holler = Math.min(this._holler, 0) + 0;
      }
      const vmax = Math.min(this.v0, this._curve(), stop.offmap ? this.v0 : dStop < 40 ? 2.2 : Infinity);
      const target = Math.min(vmax, Math.sqrt(Math.max(0, 2 * T.decel * Math.max(0, limit - 0.5))));
      this.v = target > this.v ? Math.min(target, this.v + T.accel * dt) : Math.max(target, this.v - T.decel * 1.5 * dt);
      if (dStop < 0.8 && this.v < 0.3) { this.state = 'dwell'; this.v = 0; this.atStop = stop; this.wait = stop.offmap ? T.offmapDwell : stop.end ? T.endDwell : T.dwell; }
    }
    this.S = (this.S + this.v * dt) % this.C;
    this._place(dt);
    this._hazard();
  }
  _curve() {
    const P = this.path; let m = Infinity;
    for (let d = 2; d <= 24; d += 4) {
      P.at((this.S + d) % this.C, _a, _x); P.at((this.S + d + 4) % this.C, _b, _y);
      const ang = Math.acos(Math.max(-1, Math.min(1, _x.x * _y.x + _x.z * _y.z))), R = ang > 1e-3 ? 4 / ang : 1e6;
      m = Math.min(m, Math.sqrt(Math.max(1.2, TUNING.lateral * R) + 2 * TUNING.decel * (d - 2) * 0.6));
    }
    return m;
  }
  _place(dt) {
    const P = this.path, C = this.C, T = this.sys.terrain, len = this.model.length;
    P.at(((this.S + len * 0.3) % C + C) % C, _a); P.at(((this.S - len * 0.3) % C + C) % C, _b);
    _a.y = T.getHeightAt(_a.x, _a.z); _b.y = T.getHeightAt(_b.x, _b.z);
    _x.subVectors(_a, _b).normalize(); _z.crossVectors(_x, UP).normalize(); _y.crossVectors(_z, _x);
    // a little roll from the ground under the wheels
    const c = _p.addVectors(_a, _b).multiplyScalar(0.5);
    const hl = T.getHeightAt(c.x - _z.x * 0.9, c.z - _z.z * 0.9), hr = T.getHeightAt(c.x + _z.x * 0.9, c.z + _z.z * 0.9), roll = Math.atan2(hl - hr, 1.8) * 0.8;
    _m.makeBasis(_x, _y, _z);
    this.group.position.copy(c); this.group.quaternion.setFromRotationMatrix(_m); this.group.rotateX(roll);
    // Part 24b: the body on its thoroughbraces (stage) or springs: it pitches when the team pulls away or pulls up, leans out
    // on the bends and bounces over the ruts (VehiclePhysics' Suspension)
    if (dt > 0) {
      const yaw = Math.atan2(-_x.z, _x.x); let dy = this._pyaw == null ? 0 : yaw - this._pyaw;
      if (dy > Math.PI) dy -= Math.PI * 2; else if (dy < -Math.PI) dy += Math.PI * 2;
      const k = Math.min(1, dt * 6);
      this.ax += ((this.v - this._pv) / dt - this.ax) * k; this.ay += (-this.v * dy / dt - this.ay) * k;
      this._pv = this.v; this._pyaw = yaw;
      const bump = (this.route.kind === 'stage' ? 0.014 : 0.01) * Math.min(1, this.v / 2), s0 = this.S;
      const ins = this._ins || (this._ins = [0, 0, 0, 0]);
      ins[0] = roadNoise(s0 + 1.1, 0.3) * bump; ins[1] = roadNoise(s0 + 1.1, 2.1) * bump; ins[2] = roadNoise(s0 - 1.2, 4.2) * bump; ins[3] = roadNoise(s0 - 1.2, 5.9) * bump;
      this.susp.step(dt, ins, this.ax, this.ay);
    }
    const S = this.susp, body = this.model.body;
    if (this.model.kit) { body.position.y = this.model.hRoll + S.z; body.rotation.set(S.q, 0, S.p); }
    else { body.position.y = S.z; body.rotation.x = S.q; body.rotation.z = S.p; }
    // wheels turn, front wheels steer into the bend
    P.at(((this.S + 3) % C + C) % C, _r, _d);
    const steer = Math.max(-0.5, Math.min(0.5, Math.atan2(_d.x * _x.z - _d.z * _x.x, _d.x * _x.x + _d.z * _x.z) * 2));
    this.steer += (steer - this.steer) * Math.min(1, dt * 4);
    for (const w of this.model.wheelMeshes) { w.mesh.rotation.z -= (this.v * dt) / w.r * (w.z < 0 ? -1 : 1); if (w.steer) w.pivot.rotation.y = -this.steer; }
    this.group.updateMatrixWorld(true);
    // the team walks the road ahead of the wagon
    for (const h of this.horses) {
      P.at(((this.S + h.team.along) % C + C) % C, _a, _d);
      _r.set(-_d.z, 0, _d.x).normalize();
      const x = _a.x + _r.x * h.team.side, z = _a.z + _r.z * h.team.side;
      h.position.set(x, T.getHeightAt(x, z), z); h.yaw = Math.atan2(-_d.x, -_d.z);
    }
  }
  _hazard() {
    const g = this.sys.game, pl = g.player;
    if (this.v < TUNING.hitSpeed || pl.state === 'dead' || pl.state === 'vehicle') return;
    this.group.worldToLocal(_p.copy(pl.position));
    const front = this.model.team.front + this.model.team.spacing * (this.model.team.pairs - 1) + 1.2;
    if (_p.x > -this.model.length / 2 && _p.x < front && Math.abs(_p.z) < 1.3 && Math.abs(_p.y) < 2) {
      if ((this._hitT || 0) > performance.now()) return; this._hitT = performance.now() + 1500;
      const dir = _d.set(0.6, 0.3, Math.sign(_p.z) || 1).normalize().transformDirection(this.group.matrixWorld);
      pl.takeDamage?.({ amount: this.route.kind === 'stage' ? 35 : 20, source: 'wagon', direction: dir });
      pl.velocity?.addScaledVector(dir, 4 + this.v);
      this.sys.holler(this, true);
    }
  }
  colliders(on) {
    const ph = this.sys.game.physics;
    if (this._col) { ph.removeCollider(this._col); this._col = null; }
    if (!on) return;
    _e.setFromQuaternion(this.group.quaternion, 'YXZ');
    this._col = ph.addCollider({ type: 'box', position: _p.set(0, this.model.height / 2, 0).applyMatrix4(this.group.matrixWorld), size: _a.set(this.model.length, this.model.height, this.model.width), rotationY: _e.y, surface: 'wood', tag: 'wagon' });
  }
  serialize() { return { S: Math.round(this.S), state: this.state === 'dwell' ? 'dwell' : 'run', wait: Math.round(this.wait), stopIdx: this.stopIdx }; }
  restore(d) { if (!d) return; this.S = (d.S ?? this.S) % this.C; this.state = d.state || 'run'; this.wait = d.wait || 0; this.stopIdx = Math.min(this.stops.length - 1, d.stopIdx ?? this.stopIdx); }
  dispose() {
    this.colliders(false);
    for (const h of this.humans) h.dispose();
    for (const h of this.horses) h.dispose();
    this.group.removeFromParent();
  }
}

export default class Traffic extends System {
  constructor(game) { super(game); this.list = []; this.loops = new Map(); this.stats = { vehicles: 0, horses: 0 }; }

  async init() {
    const g = this.game, T = g.get('terrain');
    if (!T?.roads?.length) { console.info('[traffic] no roads; skipped'); return; }
    this.terrain = T; this.kit = vehicleKit(); this.ride = rideOf(g);
    this.group = new THREE.Group(); this.group.name = 'Traffic'; g.scene.add(this.group);
    this.collarGeo = new THREE.TorusGeometry(0.3, 0.07, 6, 14); this.strapGeo = new THREE.BoxGeometry(0.78, 0.06, 1.0);
    this.graph = new RoadGraph(T.roads);
    const n = byDensity(g, TUNING.countByLevel); // Part 25e: by world density
    ROUTES.slice(0, n).forEach((route, i) => {
      try {
        const { path, stops } = buildRoute(this.graph, T, route.places, TUNING.lane);
        if (stops.length < 2) { console.warn(`[traffic] ${route.id}: no stops`); return; }
        this.list.push(new Vehicle(this, route, path, stops, i));
      } catch (err) { console.warn(`[traffic] ${route.id} failed`, err); }
    });
    this._boarding();
    this.stats.vehicles = this.list.length; this.stats.horses = this.list.reduce((a, v) => a + v.horses.length, 0);
    g.debug?.addTuning?.('Traffic', TUNING);
    console.info(`[traffic] ${this.list.length} vehicles, ${this.stats.horses} team horses: ${this.list.map((v) => `${v.id} ${Math.round(v.C)} m`).join(', ')}`);
  }

  _boarding() {
    const g = this.game, I = g.interact; if (!I) return;
    for (const v of this.list) {
      if (v.route.kind !== 'stage') continue;
      const pos = new THREE.Vector3(); v._doorPos = pos;
      I.register({
        position: pos, radius: 2.2, priority: 0.6,
        label: () => `Ride the ${v.name} ($${TUNING.fare.toFixed(2)})`,
        condition: () => v.state === 'dwell' && !v.atStop?.offmap && g.player.state === 'onFoot',
        onInteract: () => this.board(v),
      });
    }
  }
  board(v) {
    const g = this.game, wallet = g.get('wallet');
    if (g.player.state !== 'onFoot' && g.player.state !== 'aiming') return false;
    const seat = v.seats.find((s) => s.userData.role === 'passenger' && !s.userData.taken);
    if (!seat) { g.ui.notify('The stage is full.'); return false; }
    if (wallet && !wallet.spend(TUNING.fare, 'stage fare')) { g.ui.notify(`The fare is $${TUNING.fare.toFixed(2)}.`); return false; }
    seat.userData.taken = true;
    const names = v.route.places.map((p) => WORLD.locations[p]?.name).filter(Boolean);
    return this.ride.board(seat, {
      vehicle: v, pose: 'sit', camera: 'ride', boardText: `The ${v.name}: ${names.join(' · ')}`,
      canLeave: () => v.v < 0.3 && !v.atStop?.offmap, leaveLabel: 'Get out',
      exitPoint: () => { v.group.localToWorld(_p.set(0, 0, 2.2)); _p.y = this.terrain.getHeightAt(_p.x, _p.z); return _p.clone(); },
      onLeave: () => { seat.userData.taken = false; },
    });
  }
  /** The driver shouts at Eli (a line in the subtitles and a voice blip). */
  holler(v, hit = false) {
    const lines = hit ? ['Watch yourself, fool!', 'You want to get trampled?'] : ['Out of the road!', 'Make way there!', 'Move aside, mister!', 'Hyah! Get clear!'];
    const line = lines[Math.floor(Math.random() * lines.length)];
    if (this.game.ui.subtitle) this.game.ui.subtitle('Driver', line, 2.5); else this.game.ui.notify(`"${line}"`, { duration: 2 });
    this.game.audio.play('voice_blip_low', { position: v.group.position, volume: 0.9 });
  }

  update(dt) {
    if (!TUNING.enabled || !this.list.length) return;
    const g = this.game, pp = g.player.position;
    for (const v of this.list) {
      v.update(dt, this.list);
      const d = v.group.position.distanceTo(pp);
      v.group.visible = Math.abs(v.group.position.x) < WORLD.wall + 8 && Math.abs(v.group.position.z) < WORLD.wall + 8;
      for (const h of v.horses) h.object3d.visible = v.group.visible;
      const near = d < TUNING.colliderRange && v.group.visible && !(g.player.vehicle === v);
      if (near || v._col) v.colliders(near);
      if (v._doorPos) v.group.localToWorld(v._doorPos.set(0, 0.2, 1.2));
      this.loop(v, d < TUNING.soundRange && v.v > 0.3 ? Math.min(1, v.v / 4) * 0.8 : 0);
    }
  }
  loop(v, volume) {
    let h = this.loops.get(v.id);
    if (volume <= 0.01) { if (h) { h.stop(0.4); this.loops.delete(v.id); } return; }
    if (!h) { h = this.game.audio.play('wagon_roll_loop', { position: v.group.position, volume, loop: true }); this.loops.set(v.id, h); }
    h.setPosition(v.group.position); h.setVolume(volume);
  }
  lateUpdate() { this.ride?.update(); }
  serialize() { return { vehicles: this.list.map((v) => ({ id: v.id, ...v.serialize() })) }; }
  deserialize(d) { for (const s of d?.vehicles || []) this.list.find((v) => v.id === s.id)?.restore(s); }
  dispose() { for (const v of this.list) v.dispose(); for (const h of this.loops.values()) h.stop(); this.group?.removeFromParent(); this.kit?.dispose(); }
}
