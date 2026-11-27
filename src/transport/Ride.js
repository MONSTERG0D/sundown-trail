import * as THREE from 'three';

/**
 * Riding in or on a vehicle (Part 18): the player's body is parented to a seat on a moving object (a coach seat,
 * the traction engine's footplate, the steamer's deck rail, a stagecoach roof), the player state becomes 'vehicle'
 * (Player.update steps aside, like it does for horses), and every frame the player's position follows the seat so the
 * camera, the HUD and the map keep working. leave() puts Eli back on his feet at a chosen spot.
 *
 * board(seat, { pose, camera, label, canLeave(), exitPoint(), onLeave(), drive }) · leave() · update(dt)
 */
const _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

export class Ride {
  constructor(game) { this.game = game; this.seat = null; this.opts = null; this._promptShown = null; }
  get active() { return !!this.seat; }

  /** @param {THREE.Object3D} seat an object on the vehicle (its −Z faces where the rider looks) */
  board(seat, opts = {}) {
    const g = this.game, pl = g.player, hu = pl.human;
    if (this.seat || !pl || pl.state === 'dead' || pl.state === 'mounted' || pl.state === 'vehicle') return false;
    if (pl.aiming) pl._setAiming?.(false);
    this.seat = seat; this.opts = opts;
    pl.state = 'vehicle'; pl.vehicle = opts.vehicle || null; pl.velocity.set(0, 0, 0); pl.crouched = false;
    this._control = pl.control; pl.setControl(false);
    g.cameraRig.setMode(opts.camera || 'ride');
    seat.updateMatrixWorld(true);
    if (hu) {
      seat.attach(hu.object3d);
      hu.object3d.position.set(0, 0, 0); hu.object3d.quaternion.identity();
      hu.object3d.scale.setScalar((hu.look.height || 1) / (seat.getWorldScale(_w).x || 1));
      hu.teleported();
      hu.setState(opts.pose || 'sit', { fade: 0.25 });
    } else pl.object3d.visible = false;
    this.update(0);
    g.ui.notify(opts.boardText || 'All aboard.', { duration: 2.5 });
    return true;
  }

  /** Back on foot. `to` (Vector3) is where Eli steps down; defaults to opts.exitPoint() or beside the seat. */
  leave(to = null) {
    const g = this.game, pl = g.player, hu = pl.human, seat = this.seat;
    if (!seat) return false;
    const p = to || this.opts.exitPoint?.() || seat.getWorldPosition(new THREE.Vector3());
    const T = g.sys('terrain');
    if (p.y === undefined || Number.isNaN(p.y)) p.y = T.getHeightAt(p.x, p.z);
    seat.getWorldQuaternion(_q); _e.setFromQuaternion(_q, 'YXZ');
    if (hu) {
      g.scene.attach(hu.object3d);
      hu.object3d.rotation.set(0, _e.y, 0); hu.object3d.scale.setScalar(hu.look.height || 1);
      hu.object3d.position.copy(p); hu.teleported(); hu.setState('idle', { fade: 0.2 });
    } else pl.object3d.visible = true;
    pl.state = 'onFoot'; pl.vehicle = null; pl.position.copy(p); pl.yaw = _e.y; pl.velocity.set(0, 0, 0);
    pl._wasGrounded = true; pl._fallTop = p.y; pl.setControl(this._control ?? true);
    g.cameraRig.setMode('follow'); g.cameraRig.snap();
    g.ui.clearPrompt('vehicle'); g.input.setContextLabel?.(null);
    const cb = this.opts.onLeave; this.seat = null; this.opts = null; this._promptShown = null;
    cb?.();
    return true;
  }

  /** Keeps the player on the seat and offers "get off" when allowed. */
  update() {
    const g = this.game, pl = g.player;
    if (!this.seat) return;
    const frame = g.renderer?.info?.render?.frame ?? 0; // several systems call this; run once a frame
    if (frame === this._frame) return; this._frame = frame;
    if (pl.state !== 'vehicle') { this.seat = null; return; } // something else took over (death, a cutscene)
    this.seat.getWorldPosition(_w);
    pl.position.copy(_w);
    if (pl.object3d && !pl.human) pl.object3d.position.copy(_w);
    this.seat.getWorldQuaternion(_q); _e.setFromQuaternion(_q, 'YXZ'); pl.yaw = _e.y;
    const can = g.state === 'playing' && !g.ui.isScreenOpen() && (this.opts.canLeave ? this.opts.canLeave() : true);
    const label = can ? (this.opts.leaveLabel || 'Get off') : null;
    if (label !== this._promptShown) {
      this._promptShown = label;
      if (label) g.ui.prompt('vehicle', label, g.input.keyLabel('interact')); else g.ui.clearPrompt('vehicle');
      g.input.setContextLabel?.(label); // the touch layout's context button
    }
    if (can && g.input.pressed('interact')) this.leave();
  }
}

/** One Ride per game, shared by every vehicle system. */
export function rideOf(game) { return game._ride || (game._ride = new Ride(game)); }
