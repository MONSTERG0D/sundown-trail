import * as THREE from 'three';
import { byDensity } from '../core/Quality.js';
import System from '../core/System.js';
import { WORLD } from '../data/world.js';
import { composite, curveLimits } from './Track.js';
import { vehicleKit, wheelGeometry, buildLocomotive, buildTender, buildCoach, buildFreight, finishCar } from './RollingStock.js';
import { rideOf } from './Ride.js';

/**
 * Trains (Part 18). Two services run on the Ashwater & Southern all day:
 *  - the Saltmesa Mixed (No. 60 "Grey Wolf": tender, baggage car, two coaches) runs a circuit: out along the branch to
 *    Saltmesa Halt, round the loop on the salt flat, back across the trestle to Ironhorn Junction, north to Copperbell
 *    Depot, round the Copperbell loop and south again;
 *  - the Fort Granger freight (No. 25 "Echo": boxcars, a lumber flat, ore cars, a caboose) comes in from the south edge,
 *    takes water at Ironhorn, turns on the Copperbell loop and leaves south.
 * Both need the main line north of the junction, which is one signal block: a train waits at the junction signal
 * until it is clear. Trains accelerate and brake to platform stops, slow for curves, ring the bell in stations, whistle
 * when they start and when Eli stands on the line ahead, and puff smoke and chuff in time with the driving wheels.
 * Eli can board a coach at a stop (a $1 fare), ride, and get off at any stop. Being hit by a train hurts badly.
 */
export const TUNING = {
  maxSpeed: 13, freightMaxSpeed: 10, accel: 0.32, decel: 0.55, lateral: 0.9, stationSpeed: 7, dwell: 38, termDwell: 55, freightDwell: 30,
  offmapDwell: 160, holdBack: 45, gap: 0.9, colliderRange: 70, soundRange: 260, chuffRange: 180, hitSpeed: 1.2, fare: 1,
  passengers: { low: 1, medium: 4, high: 9 }, passengersByLevel: [1, 4, 7, 10], enabled: true,
};

const _p = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const UPV = new THREE.Vector3(0, 1, 0);

class Train {
  constructor(sys, def) {
    this.sys = sys; this.def = def; this.id = def.id; this.name = def.name;
    this.path = def.path; this.C = def.path.length; this.stops = def.stops; this.S = def.startS ?? 0; this.v = 0;
    this.state = 'run'; this.wait = 0; this.stopIdx = 0; this.block = false; this.holding = false;
    this.cars = []; this.chuffPhase = 0; this.clackAcc = 0; this.wheelAngle = 0; this.bellT = 0; this.whistledFor = -1;
    this.group = new THREE.Group(); this.group.name = `Train ${def.name}`;
    sys.group.add(this.group);
    this._build();
    this._nextStop();
  }

  _build() {
    const sys = this.sys, kit = sys.kit;
    let offset = 0, tris = 0;
    const axlesBySize = new Map();
    for (const spec of this.def.consist) {
      const c = spec.kind === 'loco' ? buildLocomotive(kit, spec) : spec.kind === 'tender' ? buildTender(kit, spec)
        : spec.kind === 'coach' || spec.kind === 'baggage' ? buildCoach(kit, spec) : buildFreight(kit, spec.kind, spec);
      const { group, info, tris: t } = finishCar(c, `${this.name} ${spec.kind}`);
      tris += t;
      const car = { kind: spec.kind, info, group, length: info.length, center: offset + info.length / 2, seats: [], colliders: [], doors: [] };
      offset += info.length + TUNING.gap;
      this.group.add(group);
      for (const ax of info.axles) { const key = ax.r.toFixed(2); if (!axlesBySize.has(key)) axlesBySize.set(key, []); axlesBySize.get(key).push({ car, ax }); }
      if (spec.kind === 'loco') { this.loco = car; this._rods(car); }
      // seat anchors (−Z of an Object3D faces forward along +X: rotate so the rider looks down the car's axis)
      for (const st of info.seats) {
        const o = new THREE.Object3D(); o.position.set(st.x, st.y, st.z); o.rotation.y = Math.PI / 2 + (st.yaw || 0); o.userData.role = st.role;
        group.add(o); car.seats.push(o);
      }
      if (spec.kind === 'coach') for (const s of [-1, 1]) for (const z of [-1.7, 1.7]) { const o = new THREE.Object3D(); o.position.set(s * (info.length / 2 - 0.5), 0.6, z); group.add(o); car.doors.push(o); }
      this.cars.push(car);
    }
    this.length = offset - TUNING.gap;
    // instanced wheels: one mesh per wheel size, two wheels per axle
    this.wheelSets = [];
    for (const [key, list] of axlesBySize) {
      const r = Number(key), geo = sys.wheelGeo(r);
      const mesh = new THREE.InstancedMesh(geo, sys.kit.materials[r > 0.6 ? 'red' : 'black'], list.length * 2);
      mesh.castShadow = true; mesh.frustumCulled = false; mesh.name = `${this.name} wheels ${key}`;
      this.group.add(mesh); this.wheelSets.push({ mesh, list, r });
    }
    this.tris = tris;
    this._crew();
  }

  /** Side rods and main rods on the locomotive (moved every frame from the crank angle). */
  _rods(car) {
    const m = this.sys.kit.materials.steel, info = car.info;
    const span = info.drivers[0] - info.drivers[1];
    car.rods = [];
    for (const z of [-0.93, 0.93]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(span + 0.3, 0.1, 0.05), m); side.castShadow = true;
      const main = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 0.05), m); main.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.12), m);
      car.group.add(side, main, head); car.rods.push({ z, side, main, head, phase: z > 0 ? 0 : Math.PI / 2 });
    }
  }

  /** The engineer and fireman in the cab; passengers in the coaches (by quality); a brakeman in the caboose. */
  _crew() {
    const chars = this.sys.game.get('characters');
    if (!chars) return;
    const want = byDensity(this.sys.game, TUNING.passengersByLevel); // Part 25e: by world density
    this.humans = [];
    let placed = 0;
    for (const car of this.cars) {
      for (const seat of car.seats) {
        const role = seat.userData.role;
        if (role === 'passenger') { if (this.def.freight || placed >= want || Math.random() < 0.45) continue; placed++; }
        const h = chars.createHuman({ seed: `${this.id}:${car.kind}:${this.humans.length}`, role: role === 'engineer' || role === 'fireman' ? 'worker' : ['townsman', 'townswoman', 'gentleman', 'ranchwoman', 'farmer'][this.humans.length % 5], parent: seat });
        h.object3d.position.set(0, 0, 0); h.object3d.scale.setScalar(h.look.height || 1); h.teleported(); h.setState(role === 'passenger' ? 'sit' : 'idle', { fade: 0.01 });
        seat.userData.taken = true;
        this.humans.push(h);
      }
    }
  }

  // ---------------------------------------------------------------- driving
  _nextStop() {
    // the first stop ahead of S
    let best = null, bd = Infinity;
    for (let i = 0; i < this.stops.length; i++) { const d = this._ahead(this.stops[i].S); if (d < bd) { bd = d; best = i; } }
    this.stopIdx = best ?? 0;
  }
  _ahead(S) { const d = (S - this.S) % this.C; return d < 0 ? d + this.C : d; }
  /** Speed limit at path sample i (curves), precomputed per route. */
  update(dt) {
    const T = TUNING, sys = this.sys;
    // --- stopped at a platform (or holding at the signal)
    if (this.state === 'dwell') {
      this.wait -= dt; this.v = 0;
      if (this.wait <= 0) { this.state = 'run'; this.stopIdx = (this.stopIdx + 1) % this.stops.length; this._depart(); }
    } else {
      const stop = this.stops[this.stopIdx], dStop = this._ahead(stop.S);
      // the signal block: ask for it before reaching its entry, hold short of it while it is taken
      let limitD = dStop;
      const entry = this.def.blockEntry !== undefined ? this._ahead(this.def.blockEntry) : Infinity;
      if (!this.block && entry < 260) {
        if (sys.blockFree(this)) { this.block = true; sys.blockOwner = this; this.holding = false; }
        else { this.holding = true; limitD = Math.min(limitD, Math.max(0, entry - T.holdBack)); }
      }
      if (this.block && this.def.blockExit !== undefined) {
        const tailS = (this.S - this.length + this.C) % this.C;
        if (this._ahead(this.def.blockExit) > this.C - (this.length + 90) && this._behindOf(tailS, this.def.blockExit)) { this.block = false; if (sys.blockOwner === this) sys.blockOwner = null; }
      }
      const vmax = Math.min(this.def.maxSpeed, this._curveLimit(), stop.slow && dStop < 220 ? T.stationSpeed : Infinity);
      const brake = Math.sqrt(Math.max(0, 2 * T.decel * Math.max(0, limitD - 0.6)));
      const target = Math.min(vmax, brake);
      this.v = target > this.v ? Math.min(target, this.v + T.accel * dt) : Math.max(target, this.v - T.decel * 1.6 * dt);
      if (limitD < 0.8 && this.v < 0.4) {
        this.v = 0;
        if (!this.holding && dStop < 1.2) this._arrive(stop);
      }
      this.S = (this.S + this.v * dt) % this.C;
    }
    this._place(dt);
    this._effects(dt);
    this._hazard();
  }
  _behindOf(s, mark) { const d = (mark - s + this.C) % this.C; return d > this.C / 2; } // s is past mark
  _curveLimit() {
    const lim = this.sys.limits.get(this.path);
    if (!lim) return Infinity;
    const P = this.path, look = Math.min(160, this.v * this.v / (2 * TUNING.decel) + 25);
    let m = Infinity;
    for (let d = 0; d <= look; d += 6) {
      const i = P._seg((this.S + d) % this.C);
      const allowed = Math.sqrt(lim[i] ** 2 + 2 * TUNING.decel * d * 0.8);
      if (allowed < m) m = allowed;
    }
    return m;
  }
  _arrive(stop) {
    this.state = 'dwell'; this.wait = stop.dwell; this.v = 0; this.atStop = stop;
    if (stop.station && this._near(180)) this.sys.sound('loco_hiss', this.loco, 0.7);
  }
  _depart() {
    this.atStop = null;
    if (this._near(400)) this.sys.sound('loco_whistle_short', this.loco, 1);
    this._puff(6, true);
  }
  _near(r) { return this.loco && this.headPos && this.headPos.distanceTo(this.sys.game.camera.position) < r; }

  /** Places every car from its two bogie points on the path; turns wheels and moves the rods. */
  _place(dt) {
    const P = this.path, C = this.C;
    const dist = this.v * dt; this.wheelAngle += dist;
    let anyVisible = false;
    for (const car of this.cars) {
      const sc = this.S - car.center, b0 = car.info.bogies[0], b1 = car.info.bogies[1];
      P.at(((sc + b0) % C + C) % C, _a); P.at(((sc + b1) % C + C) % C, _b);
      _x.subVectors(_a, _b).normalize(); _z.crossVectors(_x, UPV).normalize(); _y.crossVectors(_z, _x);
      _m.makeBasis(_x, _y, _z); // local +X = travel, +Z = right of travel
      const mid = _p.copy(_a).sub(_b).multiplyScalar(-b1 / (b0 - b1)).add(_b);
      car.group.position.copy(mid); car.group.quaternion.setFromRotationMatrix(_m);
      const off = Math.abs(mid.x) > WORLD.wall + 5 || Math.abs(mid.z) > WORLD.wall + 5;
      car.group.visible = !off; if (!off) anyVisible = true;
      car.group.updateMatrixWorld(true);
    }
    this.offmap = !anyVisible;
    this.headPos = this.cars[0].group.position;
    // wheels
    for (const ws of this.wheelSets) {
      let k = 0; const ang = this.wheelAngle / ws.r;
      for (const { car, ax } of ws.list) {
        for (const z of [-0.72, 0.72]) {
          _q.setFromAxisAngle(_z.set(0, 0, 1), -ang);
          _m.compose(_p.set(ax.x, ax.r, z), _q, _s).premultiply(car.group.matrixWorld);
          if (!car.group.visible) _m.makeScale(0, 0, 0);
          ws.mesh.setMatrixAt(k++, _m);
        }
      }
      ws.mesh.instanceMatrix.needsUpdate = true;
    }
    // rods: crank pins on a circle around each driver axle
    const L = this.loco;
    if (L?.rods) {
      const info = L.info, r = info.crank, ang = this.wheelAngle / 0.86, by = 0.86;
      for (const rod of L.rods) {
        const a = ang + rod.phase, cx = Math.cos(a) * r, cy = Math.sin(a) * r;
        rod.side.position.set((info.drivers[0] + info.drivers[1]) / 2 + cx, by - cy, rod.z);
        const pinX = info.drivers[0] + cx, pinY = by - cy, crossX = 2.35 + cx * 0.95;
        rod.head.position.set(crossX, 1.05, rod.z * 1.13);
        const dx = crossX - pinX, dy = 1.05 - pinY, len = Math.hypot(dx, dy);
        rod.main.scale.set(len, 1, 1); rod.main.position.set((crossX + pinX) / 2, (1.05 + pinY) / 2, rod.z * 1.07); rod.main.rotation.set(0, 0, Math.atan2(dy, dx));
      }
    }
  }

  // ---------------------------------------------------------------- sound and smoke
  _effects(dt) {
    const sys = this.sys, L = this.loco;
    if (!L || this.offmap) return;
    const cam = sys.game.camera.position, d = this.headPos.distanceTo(cam);
    // exhaust: four beats per driver turn
    const rev = (this.v * dt) / (2 * Math.PI * 0.86);
    this.chuffPhase += rev * 4;
    if (this.chuffPhase >= 1) {
      this.chuffPhase %= 1;
      this._puff(this.v < 4 ? 3 : 2, false);
      if (d < TUNING.chuffRange) sys.sound('loco_chuff', L, Math.min(1, 0.45 + this.v * 0.05) * (this.v < 3 ? 1.1 : 0.8));
    }
    // idle smoke and the air pump while standing
    this._idleT = (this._idleT || 0) - dt;
    if (this.v < 0.2 && this._idleT <= 0) { this._idleT = 0.9 + Math.random() * 0.6; this._puff(1, false, true); }
    // rail joints every 12 m under each car (only the nearest few)
    this.clackAcc += this.v * dt;
    if (this.clackAcc > 12) { this.clackAcc = 0; if (d < 120) for (let i = 0; i < Math.min(3, this.cars.length); i++) { const c = this.cars[(this._clackI = ((this._clackI || 0) + 1) % this.cars.length)]; if (c.group.position.distanceTo(cam) < 80) sys.sound('rail_clack', c, 0.6, i * 0.12); } }
    // rolling loop and idle loop follow the train
    sys.loop(this, 'roll', 'rail_roll_loop', this.cars[Math.min(1, this.cars.length - 1)].group.position, d < TUNING.soundRange && this.v > 0.5 ? Math.min(1, this.v / 10) * 0.8 : 0);
    sys.loop(this, 'idle', 'loco_idle_loop', this.headPos, d < 120 && this.v < 1 ? 0.6 : 0);
    // the bell rings approaching and leaving a station
    const stop = this.stops[this.stopIdx], nearStop = this.state === 'dwell' ? this.wait < 8 : (this._ahead(stop.S) < 140 && stop.station);
    this.bellT -= dt;
    if (nearStop && this.bellT <= 0 && d < 220) { this.bellT = 0.85; sys.sound('loco_bell', L, 0.5); }
    // whistle for Eli on the line ahead, and for road crossings
    const ahead = this._ahead(sys.playerTrackS(this));
    if (this.v > 3 && ahead > 20 && ahead < 140 && sys.playerOnTrack(this) && this.whistledFor !== Math.round(this.S / 50)) { this.whistledFor = Math.round(this.S / 50); sys.sound('loco_whistle', L, 1); }
  }
  _puff(n, steam = false, idle = false) {
    const vfx = this.sys.game.sys('vfx'); if (!vfx.spawn) return;
    const L = this.loco; L.group.localToWorld(_p.copy(L.info.stacks[0]));
    vfx.spawn(idle ? 'loco_idle_smoke' : 'loco_puff', { position: _p, count: n, direction: _d.set(0, 1, 0) });
    if (steam) for (const z of L.info.cylinders) { L.group.localToWorld(_a.set(3.9, 0.9, z)); vfx.spawn('loco_steam', { position: _a, direction: _d.set(0, 0.2, Math.sign(z)).transformDirection(L.group.matrixWorld) }); }
  }

  // ---------------------------------------------------------------- danger
  _hazard() {
    const g = this.sys.game, pl = g.player;
    if (this.v < TUNING.hitSpeed || pl.state === 'dead' || pl.state === 'vehicle') return;
    const front = this.cars[0].group;
    if (front.position.distanceTo(pl.position) > 12) return;
    front.worldToLocal(_p.copy(pl.position));
    if (_p.x > this.cars[0].info.length / 2 - 1.5 && _p.x < this.cars[0].info.length / 2 + 1.2 && Math.abs(_p.z) < 1.7 && _p.y > -0.6 && _p.y < 3.5) {
      const dir = _d.set(1, 0.4, 0).transformDirection(front.matrixWorld);
      pl.takeDamage?.({ amount: this.v > 6 ? 999 : 60, source: 'train', direction: dir });
      if (pl.state !== 'dead') { pl.velocity.addScaledVector(dir, 6 + this.v); }
      if (pl.state === 'mounted') g.get('horses')?.dismountPlayer?.({ thrown: true });
    }
  }

  // ---------------------------------------------------------------- colliders near Eli (static boxes re-placed every frame)
  colliders(on) {
    const ph = this.sys.game.physics;
    for (const car of this.cars) {
      for (const c of car.colliders) ph.removeCollider(c);
      car.colliders.length = 0;
      if (!on || !car.group.visible) continue;
      const q = car.group.quaternion; _e.setFromQuaternion(q, 'YXZ');
      const h = car.kind === 'loco' ? 4.2 : car.kind === 'flat' || car.kind === 'ore' ? 2 : 3.8;
      car.colliders.push(ph.addCollider({ type: 'box', position: _p.set(0, h / 2 + 0.3, 0).applyMatrix4(car.group.matrixWorld), size: _a.set(car.length - 0.4, h, 2.9), rotationY: _e.y, surface: 'wood', tag: 'train' }));
    }
  }

  serialize() { return { S: Math.round(this.S * 10) / 10, state: this.state, wait: Math.round(this.wait), stopIdx: this.stopIdx }; }
  restore(d) { if (!d) return; this.S = d.S ?? this.S; this.state = d.state === 'dwell' ? 'dwell' : 'run'; this.wait = d.wait ?? 0; this.stopIdx = d.stopIdx ?? this.stopIdx; this.block = false; }
  dispose() {
    this.colliders(false);
    for (const h of this.humans || []) h.dispose();
    this.group.removeFromParent();
    this.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) o.geometry.dispose(); });
  }
}
const _e = new THREE.Euler();

export default class Trains extends System {
  constructor(game) {
    super(game);
    this.list = []; this.limits = new Map(); this.loops = new Map(); this.blockOwner = null; this.events = game.events; this._wheelGeos = new Map(); this.night = false;
    this.stats = { trains: 0, cars: 0, tris: 0 };
  }

  async init() {
    const g = this.game, rr = g.get('railroad');
    if (!rr?.lines?.size) { console.info('[trains] no railroad; skipped'); return; }
    this.rr = rr; this.kit = vehicleKit(); this.ride = rideOf(g);
    this.group = new THREE.Group(); this.group.name = 'Trains'; g.scene.add(this.group);
    this._effectsDefs();
    const main = rr.line('mainLine'), cb = rr.line('copperbellLoop'), br = rr.line('saltmesaBranch'), sl = rr.line('saltmesaLoop');
    if (!main || !cb || !br || !sl) { console.warn('[trains] missing a line'); return; }
    const sJ = main.nearest(br.xs[0], br.zs[0]).s, sJoin = main.nearest(cb.xs[cb.n - 1], cb.zs[cb.n - 1]).s, bJoin = br.nearest(sl.xs[sl.n - 1], sl.zs[sl.n - 1]).s;
    this.junction = { main: sJ, join: sJoin };
    // the circuit (Saltmesa Mixed) and the freight's out-and-back
    const circuit = composite([{ line: br, from: 0, to: br.length }, { line: sl, from: 0, to: sl.length }, { line: br, from: bJoin, to: 0 }, { line: main, from: sJ, to: main.length }, { line: cb, from: 0, to: cb.length }, { line: main, from: sJoin, to: sJ }]);
    // the freight runs from beyond the south edge: extend the main line straight on for 160 m
    const freight = composite([{ line: main, from: -170, to: main.length }, { line: cb, from: 0, to: cb.length }, { line: main, from: sJoin, to: -170 }]);
    for (const p of [circuit, freight]) this.limits.set(p, curveLimits(p, TUNING.lateral, TUNING.maxSpeed));
    const stopAt = (path, stationId, dirTest, trainLen, dwell, slow = true) => {
      const st = rr.station(stationId); if (!st) return null;
      // the composite sample on the station's line nearest the platform, travelling the given way
      let best = null;
      for (let i = 1; i < path.n; i++) {
        if (path.lineIds[i] !== st.line) continue;
        const ds = Math.abs(path.lineS[i] - st.s); if (ds > 3) continue;
        const forward = path.lineS[i] > path.lineS[i - 1];
        if (dirTest !== null && forward !== dirTest) continue;
        if (!best || ds < best.ds) best = { i, ds };
      }
      if (!best) return null;
      return { S: (path.s[best.i] + trainLen / 2) % path.length, dwell, station: st, slow };
    };
    // consists
    const mixed = [{ kind: 'loco', number: 60, name: 'Grey Wolf' }, { kind: 'tender' }, { kind: 'baggage' }, { kind: 'coach', number: 12 }, { kind: 'coach', number: 14 }];
    const goods = [{ kind: 'loco', number: 25, name: 'Echo' }, { kind: 'tender' }, { kind: 'boxcar', number: 3112 }, { kind: 'boxcar', number: 3147 }, { kind: 'flat' }, { kind: 'flat', load: 'rails' }, { kind: 'ore' }, { kind: 'ore' }, { kind: 'boxcar', number: 3160 }, { kind: 'caboose' }];
    const lenOf = (list) => list.reduce((a, c) => a + ({ loco: 11.4, tender: 7, baggage: 13, coach: 16.4, boxcar: 10.6, flat: 10.6, ore: 7.2, caboose: 8.8 }[c.kind] || 10) + TUNING.gap, -TUNING.gap);
    const mixedLen = lenOf(mixed), goodsLen = lenOf(goods);
    const cStops = [stopAt(circuit, 'saltmesa', true, mixedLen, TUNING.dwell), stopAt(circuit, 'ironhorn', true, mixedLen, TUNING.dwell), stopAt(circuit, 'copperbell', true, mixedLen, TUNING.termDwell), stopAt(circuit, 'ironhorn', false, mixedLen, TUNING.dwell)].filter(Boolean);
    const fStops = [stopAt(freight, 'ironhorn', true, goodsLen, TUNING.freightDwell), { S: freight.length - 1, dwell: TUNING.offmapDwell, station: null, slow: false }].filter(Boolean);
    const firstMain = (path) => { for (let i = 0; i < path.n; i++) if (path.lineIds[i] === 'mainLine' && path.lineS[i] >= sJ - 0.5) return path.s[i]; return 0; };
    const lastMain = (path) => { let last = 0; for (let i = 0; i < path.n; i++) if ((path.lineIds[i] === 'mainLine' && path.lineS[i] >= sJ - 0.5) || path.lineIds[i] === 'copperbellLoop') last = path.s[i]; return last; };
    const circuitDef = { id: 'mixed', name: 'Saltmesa Mixed', path: circuit, consist: mixed, stops: cStops, maxSpeed: TUNING.maxSpeed, blockEntry: firstMain(circuit), blockExit: lastMain(circuit), startS: cStops[0] ? cStops[0].S - 0.5 : 0 };
    const freightDef = { id: 'freight', name: 'Fort Granger Freight', freight: true, path: freight, consist: goods, stops: fStops, maxSpeed: TUNING.freightMaxSpeed, blockEntry: firstMain(freight), blockExit: lastMain(freight), startS: freight.length - 2 };
    this.list.push(new Train(this, circuitDef), new Train(this, freightDef));
    for (const t of this.list) { if (t.S === t.stops[0]?.S - 0.5) { t.state = 'dwell'; t.wait = 12; t.atStop = t.stops[0]; } this.stats.cars += t.cars.length; this.stats.tris += t.tris; }
    this.stats.trains = this.list.length;
    this._boarding();
    g.debug?.addTuning?.('Trains', TUNING);
    console.info(`[trains] ${this.list.length} trains, ${this.stats.cars} cars, ${Math.round(this.stats.tris / 1000)}k triangles; circuit ${Math.round(circuit.length)} m, freight ${Math.round(freight.length)} m`);
  }

  wheelGeo(r) { const k = r.toFixed(2); if (!this._wheelGeos.has(k)) this._wheelGeos.set(k, wheelGeometry(r)); return this._wheelGeos.get(k); }

  blockFree(t) { return !this.blockOwner || this.blockOwner === t; }

  _effectsDefs() {
    const vfx = this.game.sys('vfx'); if (!vfx.define) return;
    vfx.define('loco_puff', { parts: [{ pool: 'alpha', count: 3, frame: 'smokeA', frames: 3, life: [3.5, 6], speed: [1.5, 3.5], spread: 0.35, vel: [0, 2.6, 0], size: [[0.6, 0.9], [3.2, 5.0]], spin: [-0.4, 0.4], color: [0x4a4642, 0x9a948c], alpha: [0.55, 0], fadeIn: 0.05, drag: 0.7, wind: 1.2, lit: true }] });
    vfx.define('loco_idle_smoke', { parts: [{ pool: 'alpha', count: 1, frame: 'smokeB', frames: 2, life: [4, 7], speed: [0.3, 0.7], spread: 0.25, vel: [0, 1.1, 0], size: [[0.5, 0.7], [2.2, 3.4]], spin: [-0.3, 0.3], color: 0x6a655f, alpha: [0.35, 0], fadeIn: 0.1, drag: 0.5, wind: 1.2, lit: true }] });
    vfx.define('loco_steam', { parts: [{ pool: 'alpha', count: 6, frame: 'smokeC', life: [0.8, 1.6], speed: [3, 6], spread: 0.35, vel: [0, 0.6, 0], size: [[0.3, 0.45], [1.6, 2.4]], color: 0xf2f2f0, alpha: [0.6, 0], drag: 1.6, wind: 0.6, lit: true }] });
    vfx.define('wheel_sparks', { parts: [{ pool: 'additive', count: 6, frame: 'dot', life: [0.2, 0.5], speed: [1, 3], spread: 0.8, vel: [0, 0.6, 0], gravity: 4, stretch: true, size: 0.02, color: [0xffe0a0, 0xff7020], alpha: [1, 0] }] });
  }

  /** Coach doors: board at a stop (a $1 fare), choose a free seat. */
  _boarding() {
    const g = this.game, I = g.interact; if (!I) return;
    for (const t of this.list) {
      if (t.def.freight) continue;
      for (const car of t.cars) for (const door of car.doors) {
        const pos = new THREE.Vector3();
        door.userData.pos = pos;
        I.register({
          position: pos, radius: 2.4, priority: 0.6,
          label: () => `Board the ${t.name} (${t.atStop?.station ? `$${TUNING.fare.toFixed(2)}` : 'stopped'})`,
          condition: () => t.state === 'dwell' && g.player.state === 'onFoot' && car.group.visible,
          onInteract: () => this.board(t, car),
        });
      }
    }
  }

  board(t, car) {
    const g = this.game, wallet = g.get('wallet');
    if (g.player.state !== 'onFoot' && g.player.state !== 'aiming') return false;
    if (t.atStop?.station && wallet && !wallet.spend(TUNING.fare, 'train fare')) { g.ui.notify(`The fare is $${TUNING.fare.toFixed(2)}.`); return false; }
    const seat = car.seats.find((s) => !s.userData.taken && s.userData.role === 'passenger') || car.seats[0];
    if (!seat) return false;
    seat.userData.taken = true;
    this.riding = { train: t, car, seat };
    return this.ride.board(seat, {
      vehicle: t, camera: 'ride', pose: 'sit', boardText: `Aboard the ${t.name}. ${t.stops.map((s) => s.station?.name).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ')}`,
      canLeave: () => t.v < 0.5, leaveLabel: t.atStop?.station ? `Get off at ${t.atStop.station.name}` : 'Get off',
      exitPoint: () => { // step down toward the platform (or the left side between stations)
        const st = t.atStop?.station, c = car.group.position;
        car.group.localToWorld(_a.set(0, 0, 1)).sub(c).setY(0).normalize(); // the car's right
        let sgn = -1; if (st) sgn = Math.sign(_a.dot(_b.copy(st.position).sub(c).setY(0))) || 1;
        _p.copy(c).addScaledVector(_a, sgn * 2.9); _p.y = g.sys('terrain').getHeightAt(_p.x, _p.z);
        if (st && _p.distanceTo(st.position) < 26) _p.y = Math.max(_p.y, st.platformY);
        return _p.clone();
      },
      onLeave: () => { seat.userData.taken = false; this.riding = null; },
    });
  }

  /** Arc length on this train's path nearest Eli, and whether he stands on the rails. */
  playerTrackS(t) {
    const pp = this.game.player.position;
    if (!t._ptT || t._ptT < performance.now() - 400) {
      t._ptT = performance.now();
      const r = t.path.nearest(pp.x, pp.z); t._pt = r;
    }
    return t._pt.s;
  }
  playerOnTrack(t) { return t._pt && t._pt.distance < 2.2; }

  /** One-shot positional sound from a car (with an optional delay). */
  sound(name, car, volume = 1, delay = 0) {
    const pos = car?.group ? car.group.position : car;
    if (!pos || pos.distanceTo(this.game.camera.position) > TUNING.soundRange * 1.5) return null;
    return this.game.audio.play(name, { position: pos, volume, delay });
  }
  /** A looping positional sound kept alive while volume > 0. */
  loop(owner, key, name, pos, volume) {
    const id = `${owner.id}:${key}`; let h = this.loops.get(id);
    if (volume <= 0.01) { if (h) { h.stop(0.4); this.loops.delete(id); } return; }
    if (!h || !h.playing && h.stopped) { h = this.game.audio.play(name, { position: pos, volume, loop: true }); this.loops.set(id, h); }
    h.setPosition(pos); h.setVolume(volume);
  }

  update(dt) {
    if (!TUNING.enabled || !this.list.length) return;
    const g = this.game, sky = g.sys('sky');
    this.night = (sky.daylight ?? 1) < 0.35;
    const lamp = this.kit.materials.lamp; lamp.emissiveIntensity = this.night ? 2.2 : 0.0;
    const pp = g.player.position;
    for (const t of this.list) {
      t.update(dt);
      const near = !t.offmap && t.cars.some((c) => c.group.position.distanceTo(pp) < TUNING.colliderRange);
      if (near || t._coll) { t.colliders(near && !(this.riding?.train === t)); t._coll = near; }
      for (const car of t.cars) for (const door of car.doors) car.group.localToWorld(door.userData.pos?.copy(door.position) || _p);
    }
  }
  lateUpdate() { this.ride?.update(); }

  serialize() { return { trains: this.list.map((t) => ({ id: t.id, ...t.serialize() })) }; }
  deserialize(d) { for (const s of d?.trains || []) this.list.find((t) => t.id === s.id)?.restore(s); }
  dispose() { if (this.ride?.active) this.ride.leave(); for (const t of this.list) t.dispose(); for (const h of this.loops.values()) h.stop(); this.group?.removeFromParent(); this.kit?.dispose(); }
}
