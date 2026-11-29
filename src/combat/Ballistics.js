import * as THREE from 'three';
import { arrowGeometry } from './WeaponModels.js';

/**
 * Shots (Part 6): hitscan rays with a random spread cone and damage falloff past the weapon's range, shotgun pellet
 * bursts, and arrows: real projectiles that arc under gravity, are tested against the world each step and stick
 * where they land (in an animated body they ride along with the bone they hit).
 */
export const TUNING = {
  falloffEnd: 2, falloffMin: 0.5, maxRangeFactor: 2.5,
  // Part 24: bullets fly. Within `instant` metres a shot lands at once (as before); further out it's a projectile at its
  // muzzle velocity, falling under gravity, the sights zeroed so it crosses the line of aim at `zero` metres.
  speed: { revolver: 260, repeater: 380, rifle: 460, shotgun: 400 }, zero: { revolver: 25, repeater: 60, rifle: 100, shotgun: 20 },
  instant: 32, gravity: 9.8, bulletLife: 2.5, maxBullets: 64,
  arrowSpeed: 58, arrowMinSpeed: 22, arrowGravity: 9.8, arrowPool: 24, arrowLife: 40, arrowStickDepth: 0.12,
};

const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
const FWD = new THREE.Vector3(0, 0, -1);

/** A random direction inside a cone of `deg` degrees (half-angle) around `dir`; written to `out`. */
export function spreadDir(dir, deg, out = new THREE.Vector3()) {
  out.copy(dir);
  if (deg <= 0) return out;
  const a = (deg * Math.PI) / 180 * Math.sqrt(Math.random()), t = Math.random() * Math.PI * 2;
  _right.set(0, 1, 0).cross(dir); if (_right.lengthSq() < 1e-6) _right.set(1, 0, 0); _right.normalize();
  _up.crossVectors(dir, _right);
  out.multiplyScalar(Math.cos(a)).addScaledVector(_right, Math.sin(a) * Math.cos(t)).addScaledVector(_up, Math.sin(a) * Math.sin(t));
  return out.normalize();
}

/** Damage multiplier for distance d against a weapon range. */
export function falloff(d, range) {
  if (d <= range) return 1;
  const k = Math.min(1, (d - range) / (range * (TUNING.falloffEnd - 1)));
  return 1 - (1 - TUNING.falloffMin) * k;
}

/** The launch angle (radians above the line of aim) that brings a bullet back to the line at `zero` metres. */
export function zeroAngle(speed, zero, g = TUNING.gravity) { return speed > 0 ? (g * zero) / (2 * speed * speed) : 0; }
/** Height of a zeroed bullet above (+) or below (−) the line of aim at distance x (small-angle, no drag). */
export function bulletHeight(x, speed, zero, g = TUNING.gravity) { return x * zeroAngle(speed, zero, g) - (g * x * x) / (2 * speed * speed); }

const _bp = new THREE.Vector3(), _bs = new THREE.Vector3(), _bd = new THREE.Vector3(), _bu = new THREE.Vector3();
/**
 * Bullets in flight (Part 24): each frame a bullet moves along its arc and a ray covers the step, so it hits whatever
 * it passes through, after the time it takes to get there and a little lower the further it goes.
 */
export class Bullets {
  constructor(game) { this.game = game; this.list = []; this.stats = { fired: 0, hits: 0, misses: 0 }; }
  /**
   * @param {THREE.Vector3} origin @param {THREE.Vector3} dir unit line of aim @param {number} speed m/s
   * @param {number} zero metres @param {number} max metres it may travel @param shooter entity to ignore
   * @param {(hit) => void} onHit the raycast hit (point, normal, entity, distance = metres travelled), or { miss: true }
   * @param {(a, b) => void} onStep each step's segment (flybys)
   */
  fire(origin, dir, speed, zero, max, shooter, onHit, onStep = null) {
    if (this.list.length >= TUNING.maxBullets) { const old = this.list.shift(); old.onHit?.({ miss: true, point: old.pos.clone(), direction: old.vel.clone().normalize(), distance: old.travelled }); }
    _bu.set(0, 1, 0).addScaledVector(dir, -dir.y); if (_bu.lengthSq() < 1e-8) _bu.set(0, 0, 1); _bu.normalize();
    const v = dir.clone().addScaledVector(_bu, zeroAngle(speed, zero)).normalize().multiplyScalar(speed);
    this.list.push({ pos: origin.clone(), vel: v, travelled: 0, life: 0, max, shooter, onHit, onStep });
    this.stats.fired++;
  }
  update(dt) {
    if (!this.list.length || dt <= 0) return;
    const G = TUNING.gravity, phys = this.game.physics;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      _bs.copy(b.vel).multiplyScalar(dt); _bs.y -= 0.5 * G * dt * dt;
      const len = _bs.length(); if (len < 1e-6) continue;
      _bd.copy(_bs).divideScalar(len);
      const hit = phys.raycast(b.pos, _bd, len, { ignore: b.shooter });
      _bp.copy(b.pos).add(_bs);
      b.onStep?.(b.pos, hit ? b.pos.clone().addScaledVector(_bd, hit.distance) : _bp);
      if (hit) {
        if (!hit.point) hit.point = b.pos.clone().addScaledVector(_bd, hit.distance);
        hit.direction = _bd.clone(); hit.distance = b.travelled + hit.distance;
        this.list.splice(i, 1); this.stats.hits++;
        b.onHit?.(hit); continue;
      }
      b.pos.copy(_bp); b.vel.y -= G * dt; b.travelled += len; b.life += dt;
      if (b.travelled > b.max || b.life > TUNING.bulletLife) {
        this.list.splice(i, 1); this.stats.misses++;
        b.onHit?.({ miss: true, point: b.pos.clone(), direction: _bd.clone(), distance: b.travelled });
      }
    }
  }
  clear() { this.list.length = 0; }
}

/** Casts one shot. @returns raycast hit (with .direction) or a miss { point, distance, miss: true, direction } */
export function castShot(game, origin, dir, range, ignore) {
  const max = range * TUNING.maxRangeFactor;
  const hit = game.physics.raycast(origin, dir, max, { ignore });
  if (hit) { hit.direction = dir.clone(); return hit; }
  return { miss: true, distance: max, point: origin.clone().addScaledVector(dir, max), direction: dir.clone() };
}

/** Arrows in flight and stuck in the world. */
export class Arrows {
  constructor(game, material) {
    this.game = game; this.geo = arrowGeometry(); this.material = material;
    this.items = []; this.flying = [];
  }
  _get() {
    let a = this.items.find((x) => !x.mesh.parent);
    if (!a && this.items.length < TUNING.arrowPool) {
      const mesh = new THREE.Mesh(this.geo, this.material); mesh.castShadow = true; mesh.raycast = () => {}; mesh.name = 'Arrow';
      a = { mesh, pos: new THREE.Vector3(), vel: new THREE.Vector3(), age: 0, stuck: false };
      this.items.push(a);
    }
    if (!a) a = this.items.reduce((o, x) => (x.age > o.age ? x : o)); // recycle the oldest
    a.mesh.removeFromParent();
    return a;
  }
  /**
   * @param {THREE.Vector3} origin @param {THREE.Vector3} dir @param {number} power 0..1 bow draw
   * @param {(hit, arrow) => void} onHit called once when the arrow lands (hit has entity/surface/point/normal)
   */
  shoot(origin, dir, power, onHit, ignore) {
    const a = this._get();
    a.pos.copy(origin); a.vel.copy(dir).multiplyScalar(TUNING.arrowMinSpeed + (TUNING.arrowSpeed - TUNING.arrowMinSpeed) * power);
    a.age = 0; a.stuck = false; a.onHit = onHit; a.ignore = ignore; a.power = power;
    this.game.scene.add(a.mesh); this._orient(a);
    this.flying.push(a);
    return a;
  }
  _orient(a) { _d.copy(a.vel).normalize(); a.mesh.position.copy(a.pos); a.mesh.quaternion.setFromUnitVectors(FWD, _d); }

  update(dt) {
    const g = this.game;
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const a = this.flying[i];
      a.age += dt;
      a.vel.y -= TUNING.arrowGravity * dt;
      const step = a.vel.length() * dt;
      _d.copy(a.vel).normalize(); _o.copy(a.pos);
      const hit = g.physics.raycast(_o, _d, step + 0.76, { ignore: a.ignore }); // 0.76: the head sits that far ahead of the nock
      if (hit && hit.distance <= step + 0.76) {
        this.flying.splice(i, 1);
        // stick: the head buries a little past the surface
        a.pos.copy(hit.point).addScaledVector(_d, TUNING.arrowStickDepth - 0.76);
        this._orient(a); a.stuck = true;
        // hit boxes are scaled stand-ins: ride on the bone that carries them instead
        const target = hit.object && hit.entity ? (hit.object.name?.startsWith('hit:') ? hit.object.parent : hit.object) : null;
        if (target) target.attach(a.mesh); // ride along with the bone or object it hit
        hit.direction = _d.clone();
        a.onHit?.(hit, a);
        continue;
      }
      a.pos.addScaledVector(a.vel, dt);
      this._orient(a);
      if (a.age > 6 || a.pos.y < -50) { this.flying.splice(i, 1); a.mesh.removeFromParent(); }
    }
    // stuck arrows fade out of the world eventually
    for (const a of this.items) if (a.mesh.parent && a.stuck && (a.age += dt) > TUNING.arrowLife) a.mesh.removeFromParent();
    void _q;
  }
  dispose() { for (const a of this.items) a.mesh.removeFromParent(); this.geo.dispose(); }
}
