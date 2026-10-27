import * as THREE from 'three';
import System from '../core/System.js';
import { EVENTS } from '../core/Events.js';
import { damp, dampAngle } from '../core/utils/math.js';

/**
 * PLACEHOLDER player (Part 0): a capsule cowboy with the full player API and entity contract.
 * Part 4 replaces this file with Eli's animated mid-poly model; keep the public API identical.
 */
export const TUNING = {
  walkSpeed: 1.6, runSpeed: 4.2, sprintSpeed: 6.8, crouchSpeed: 1.3, acceleration: 14, deceleration: 18, airControl: 0.35,
  turnRate: 12, jumpHeight: 1.1, staminaDrain: 18, staminaRegen: 12, staminaDelay: 1,
  fallDamageHeight: 6, fallDamagePerMeter: 14, radius: 0.35, height: 1.8, crouchHeight: 1.2, respawnDelay: 2.5,
};

const ZERO = { x: 0, y: 0 };
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _wish = new THREE.Vector3();

export default class Player extends System {
  constructor(game) {
    super(game);
    this.position = new THREE.Vector3(); this.velocity = new THREE.Vector3(); this.spawn = new THREE.Vector3(0, 0, 6);
    this.yaw = 0; this.state = 'onFoot'; this.horse = null; this.control = true; this.godMode = false;
    this.health = 100; this.maxHealth = 100; this.stamina = 100; this.focus = 100;
    this.crouched = false; this.grounded = true; this.height = TUNING.height;
    this._wasGrounded = true; this._staminaWait = 0; this._fallTop = 0; this._dead = false;
    this._crouchToggle = game.settings.get('crouchToggle') !== false;
    game.events.on(EVENTS.SETTINGS_CHANGED, () => { this._crouchToggle = game.settings.get('crouchToggle') !== false; });
  }

  async init() {
    const g = this.game;
    this.object3d = this._buildMesh();
    g.scene.add(this.object3d);
    this.entity = {
      id: 'player', type: 'player', faction: 'player', object3d: this.object3d, position: this.position,
      radius: TUNING.radius, height: TUNING.height, alive: true, health: this.health, maxHealth: this.maxHealth,
      takeDamage: (info) => this.takeDamage(info),
    };
    this.object3d.traverse((o) => { if (o.isMesh) { o.userData.entity = this.entity; o.userData.hitZone = o.userData.hitZone || 'torso'; } });
    g.entities.add(this.entity);
    g.cameraRig.setTarget(this);
    this.teleport(this.spawn.x, this.spawn.z);
    g.debug?.addTuning('Player (placeholder)', TUNING);
  }

  update(dt) {
    const g = this.game;
    if (this._dead || this.state === 'mounted' || !this.object3d) return;
    const input = g.input;
    const canMove = this.control && g.state === 'playing' && !g.ui.isScreenOpen() && this.state !== 'cutscene';
    if (canMove) {
      if (this._crouchToggle) { if (input.pressed('crouch')) this.crouched = !this.crouched; }
      else this.crouched = input.isDown('crouch');
    }
    const mv = canMove ? input.move : ZERO, mag = Math.min(1, Math.hypot(mv.x, mv.y)), moving = mag > 0.05;
    g.cameraRig.forwardXZ(_fwd); g.cameraRig.rightXZ(_right);
    _wish.set(0, 0, 0).addScaledVector(_fwd, mv.y).addScaledVector(_right, mv.x);
    if (_wish.lengthSq() > 1) _wish.normalize();
    const sprinting = canMove && moving && input.isDown('sprint') && !this.crouched && this.stamina > 0.5;
    let speed = this.crouched ? TUNING.crouchSpeed : mag < 0.55 ? TUNING.walkSpeed : TUNING.runSpeed;
    if (sprinting) speed = TUNING.sprintSpeed;
    if (sprinting && this.grounded) { this.stamina = Math.max(0, this.stamina - TUNING.staminaDrain * dt); this._staminaWait = TUNING.staminaDelay; }
    else if ((this._staminaWait -= dt) <= 0) this.stamina = Math.min(100, this.stamina + TUNING.staminaRegen * dt);
    const control = this.grounded ? 1 : TUNING.airControl, rate = (moving ? TUNING.acceleration : TUNING.deceleration) * control;
    this.velocity.x = damp(this.velocity.x, _wish.x * speed, rate, dt);
    this.velocity.z = damp(this.velocity.z, _wish.z * speed, rate, dt);
    if (canMove && this.grounded && !this.crouched && input.pressed('jump')) {
      this.velocity.y = Math.sqrt(2 * g.physics.gravity * TUNING.jumpHeight);
      this.grounded = false; this._wasGrounded = false; this._fallTop = this.position.y;
    }
    const res = g.physics.moveCapsule(this.position, this.velocity, TUNING.radius, this.crouched ? TUNING.crouchHeight : TUNING.height, dt, { wasGrounded: this._wasGrounded });
    if (!res.grounded) this._fallTop = this._wasGrounded ? this.position.y : Math.max(this._fallTop, this.position.y);
    else if (!this._wasGrounded) {
      const fall = this._fallTop - this.position.y;
      if (fall > TUNING.fallDamageHeight) this.takeDamage({ amount: (fall - TUNING.fallDamageHeight) * TUNING.fallDamagePerMeter, source: 'fall' });
      if (fall > 1.2) g.cameraRig.shake(Math.min(0.5, fall * 0.05), 0.12);
    }
    this.grounded = res.grounded; this._wasGrounded = res.grounded; this.surface = res.surface;
    const hs = Math.hypot(this.velocity.x, this.velocity.z);
    if (hs > 0.3) this.yaw = dampAngle(this.yaw, Math.atan2(-this.velocity.x, -this.velocity.z), TUNING.turnRate, dt);
    this.object3d.position.copy(this.position);
    this.object3d.rotation.y = this.yaw;
    this.object3d.scale.y = damp(this.object3d.scale.y, this.crouched ? 0.7 : 1, 14, dt);
    g.cameraRig.setSpeedFactor((hs / TUNING.sprintSpeed) * (sprinting ? 1 : 0.35));
    this.entity.health = this.health;
    g.ui.setBars({ health: this.health, stamina: this.stamina, focus: this.focus });
  }

  /** Move instantly; y defaults to the ground height. */
  teleport(x, z, y = null) {
    this.position.set(x, y ?? this.game.sys('terrain').getHeightAt(x, z), z);
    this.velocity.set(0, 0, 0); this._fallTop = this.position.y; this._wasGrounded = true;
    this.object3d?.position.copy(this.position);
    this.game.cameraRig.snap();
  }
  setControl(enabled) { this.control = !!enabled; }
  /** Horses arrive in Part 5. */
  mount() { console.info('[player] mounting arrives with horses in Part 5'); return false; }
  dismount() {}

  takeDamage({ amount = 0, source = null } = {}) {
    if (this._dead || this.godMode || !(amount > 0)) return { killed: false };
    this.health = Math.max(0, this.health - amount);
    this.game.events.emit(EVENTS.PLAYER_DAMAGED, { amount, source });
    this.game.cameraRig.shake(Math.min(0.6, amount / 60), 0.2);
    this.game.input.haptic(30);
    if (this.health <= 0) { this._die(); return { killed: true }; }
    return { killed: false };
  }
  async _die() {
    const g = this.game;
    this._dead = true; this.entity.alive = false; this.state = 'dead';
    g.setState('dead'); g.events.emit(EVENTS.PLAYER_DIED, {});
    await g.ui.fade(true, 1.2);
    await new Promise((r) => setTimeout(r, TUNING.respawnDelay * 1000));
    this.respawn();
    await g.ui.fade(false, 1);
  }
  /** Back at `spawn` (later parts move it to the last camp, ranch or town); costs 5% of carried money. */
  respawn() {
    const g = this.game, wallet = g.sys('wallet');
    const loss = Math.round(wallet.money * 0.05 * 100) / 100;
    if (loss > 0) wallet.spend(loss, 'death');
    this.health = this.maxHealth; this.stamina = 100; this._dead = false; this.entity.alive = true; this.state = 'onFoot';
    this.teleport(this.spawn.x, this.spawn.z);
    g.setState('playing'); g.events.emit(EVENTS.PLAYER_RESPAWNED, {});
  }

  serialize() {
    return { position: this.position.toArray(), yaw: this.yaw, health: this.health, stamina: this.stamina, spawn: this.spawn.toArray() };
  }
  deserialize(d) {
    if (!d) return;
    if (Array.isArray(d.spawn)) this.spawn.fromArray(d.spawn);
    if (Array.isArray(d.position)) this.teleport(d.position[0], d.position[2], d.position[1]);
    if (typeof d.yaw === 'number') { this.yaw = d.yaw; this.game.cameraRig.yaw = d.yaw; }
    if (typeof d.health === 'number') this.health = Math.max(1, d.health);
    if (typeof d.stamina === 'number') this.stamina = d.stamina;
  }

  _buildMesh() {
    const root = new THREE.Group(); root.name = 'Player';
    const coat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc8956b, roughness: 0.7 });
    const scarf = new THREE.MeshStandardMaterial({ color: 0x8a3b1e, roughness: 0.8 });
    const mesh = (geo, mat, x, y, z, zone = 'torso') => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.userData.hitZone = zone; root.add(m); return m; };
    mesh(new THREE.CapsuleGeometry(0.32, 0.85, 6, 14), coat, 0, 0.78, 0);
    mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.12, 12), scarf, 0, 1.4, 0);
    mesh(new THREE.SphereGeometry(0.14, 16, 12), skin, 0, 1.58, 0, 'head');
    mesh(new THREE.BoxGeometry(0.05, 0.05, 0.09), skin, 0, 1.57, -0.15, 'head');
    mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.025, 20), dark, 0, 1.69, 0, 'head');
    mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.14, 14), dark, 0, 1.77, 0, 'head');
    mesh(new THREE.BoxGeometry(0.66, 0.06, 0.36), dark, 0, 0.98, 0);
    return root;
  }
}
