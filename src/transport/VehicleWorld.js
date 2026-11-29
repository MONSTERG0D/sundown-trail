import * as THREE from 'three';
import { WORLD } from '../data/world.js';
import { SURFACES, circleContact } from './VehiclePhysics.js';

/**
 * Part 24b: what the vehicle physics needs from the world, shared by the garage's buggy and runabout and by No. 7:
 * the ground under each wheel (terrain, or a bridge deck or floor a wheel can roll up onto), the surface (bridges
 * are planks), how deep the water is, and what a circle of the vehicle runs into (colliders taller than a kerb,
 * cliffs too steep to climb, water too deep to ford, the edge of the world). Plus the dust, mud and spray it throws.
 */
export const TUNING = { deckStep: 0.45, cliff: 0.7, wade: 0.7, dust: 9, edge: 3, headroom: 1.8 };
const _n = new THREE.Vector3(), _p = new THREE.Vector3();

/**
 * The env object for one vehicle (reused every frame). o: { dyn, col?, deck? }; ignore(c): colliders to skip.
 * Call env.update(game) before each step.
 */
export function vehicleEnv(game, terrain, o, probes, ignore = null) {
  const ph = game.physics, hits = [];
  const env = {
    yRef: 0, wet: 0, probes,
    update() {
      env.yRef = o.dyn?.groundY ?? terrain.getHeightAt(o.dyn?.x ?? 0, o.dyn?.z ?? 0);
      env.wet = game.sys('weather')?.wetness || 0;
      return env;
    },
    height(x, z) {
      let h = terrain.getHeightAt(x, z);
      for (const c of ph.query(x - 0.2, z - 0.2, x + 0.2, z + 0.2)) {
        if (c === o.col || ignore?.(c) || c.maxY == null || c.maxY <= h || c.maxY > env.yRef + TUNING.deckStep) continue;
        const top = ph._topAt?.(c, x, z, 0.05); if (top != null && top > h) h = top;
      }
      return h;
    },
    surface: (x, z) => (terrain.getRoadInfo?.(x, z)?.bridge ? 'wood' : terrain.getSurfaceAt(x, z)),
    water: (x, z) => (env.yRef > terrain.getHeightAt(x, z) + 0.25 ? 0 : terrain.getWaterDepth?.(x, z) || 0),
    contacts(x, z, r) {
      hits.length = 0; const y = env.yRef;
      for (const c of ph.query(x - r, z - r, x + r, z + r)) {
        if (c === o.col || ignore?.(c) || (c.maxY != null && (c.maxY <= y + TUNING.deckStep || c.minY >= y + TUNING.headroom))) continue;
        const k = circleContact(c, x, z, r); if (k) hits.push(k);
      }
      const onDeck = o.deck != null, nrm = terrain.getNormalAt?.(x, z, _n);
      if (nrm && nrm.y < TUNING.cliff && !onDeck) { const hl = Math.hypot(nrm.x, nrm.z) || 1; hits.push({ nx: nrm.x / hl, nz: nrm.z / hl, depth: 0.03 }); }
      if (!onDeck && (terrain.getWaterDepth?.(x, z) || 0) > TUNING.wade) {
        const d = o.dyn, s = Math.sign(d?.forward || 1);
        hits.push({ nx: -Math.cos(d?.yaw || 0) * s, nz: Math.sin(d?.yaw || 0) * s, depth: 0.04 });
      }
      const edge = WORLD.wall - TUNING.edge;
      if (Math.abs(x) > edge) hits.push({ nx: -Math.sign(x), nz: 0, depth: Math.abs(x) - edge });
      if (Math.abs(z) > edge) hits.push({ nx: 0, nz: -Math.sign(z), depth: Math.abs(z) - edge });
      return hits;
    },
  };
  return env;
}

/** Dust off dry roads, mud thrown up, spray when wading, snow kicked up: from the rear wheels, more when sliding. */
export function vehicleEffects(game, terrain, o, dt, scale = 1) {
  const d = o.dyn, sp = Math.abs(d.forward);
  if (sp < 0.6) return;
  const vfx = game.sys('vfx'); if (!vfx?.spawn) return;
  o._dustT = (o._dustT || 0) + dt * TUNING.dust * Math.min(1, sp / 6) * (1 + d.skid * 2);
  if (o._dustT < 1) return;
  o._dustT = 0;
  const w = d.wheels[2 + (Math.random() < 0.5 ? 0 : 1)], S = SURFACES[w.surface] || SURFACES.road, wet = game.sys('weather')?.wetness || 0;
  _p.set(w.x, (o.deck ?? terrain.getHeightAt(w.x, w.z)) + 0.05, w.z);
  if (S.splash || d.wading > 0.05) vfx.spawn('water_splash', { position: _p, scale: 0.6 * scale });
  else if (S.mud || (wet > 0.5 && S.dust > 0.5)) vfx.spawn('mud_splash', { position: _p, scale: 0.8 * scale });
  else if (S.snow) vfx.spawn('snow_puff', { position: _p, scale: 0.8 * scale });
  else if (S.dust * (1 - wet) > 0.2) vfx.spawn('hoof_dust', { position: _p, count: 1, scale: (0.7 + 0.5 * S.dust) * scale });
}

/** Sits a vehicle's group on the plane through its four wheels' contact heights (the physics' wheel order). */
export function placeOnWheels(o, v, d, out = { x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), m: new THREE.Matrix4() }) {
  const fx = Math.cos(d.yaw), fz = -Math.sin(d.yaw), rx = -fz, rz = fx, tz = v.track, W = d.wheels;
  const hF = (W[0].hg + W[1].hg) / 2, hB = (W[2].hg + W[3].hg) / 2, hL = (W[0].hg + W[2].hg) / 2, hR = (W[1].hg + W[3].hg) / 2;
  const wb = v.front - v.rear;
  out.x.set(fx * wb, hF - hB, fz * wb).normalize(); out.z.set(rx * tz * 2, hR - hL, rz * tz * 2).normalize();
  out.y.crossVectors(out.z, out.x).normalize(); out.z.crossVectors(out.x, out.y).normalize();
  out.m.makeBasis(out.x, out.y, out.z);
  o.group.position.set(d.x, hB + (hF - hB) * (-v.rear / wb), d.z);
  o.group.quaternion.setFromRotationMatrix(out.m);
  return out;
}

/** The body on its springs, the springs squashed, each wheel's spin, steering and lift. */
export function poseRunningGear(v, d, fore = null) {
  const S = d.susp, W = d.wheels;
  if (v.kit) { v.body.position.y = v.hRoll + S.z; v.body.rotation.set(S.q, 0, S.p); }
  else if (v.body) { v.body.position.y = S.z; v.body.rotation.set(S.q * 0.8, 0, S.p * 0.8); }
  for (const sp of v.springs || []) sp.obj.scale.y = Math.max(0.4, (sp.rest - S.squash(sp.a, sp.b)) / sp.h0);
  for (const w of v.wheelMeshes) {
    const dw = W[(w.steer ? 0 : 2) + (w.z > 0 ? 1 : 0)];
    w.mesh.rotation.z = -dw.angle * (w.z < 0 ? -1 : 1);
    if (w.steer) w.pivot.rotation.y = d.geo.steer === 'knuckle' ? dw.delta : d.steer;
    if (dw.lift > 0.05 || w.mesh.userData.lifted) { w.mesh.position.y = w.r + dw.lift * 0.08; w.mesh.userData.lifted = dw.lift > 0.05; }
  }
  if (fore) fore.rotation.y = d.steer;
  if (v.parts?.tiller) v.parts.tiller.rotation.y = -d.steer * 1.3;
}
