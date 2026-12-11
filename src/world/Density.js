import * as THREE from 'three';
import { byDensity } from '../core/Quality.js';
import System from '../core/System.js';
import { WORLD, WORLD_SEED } from '../data/world.js';
import { createKit, PropBuilder } from './props/Kit.js';
import { rng, telegraph, fence, wagon, haystack, barrel, crate } from './props/Builders.js';
import { isBlocked } from '../ai/Navigation.js';

/**
 * A busier world (Part 18). Telegraph wires follow the railroad; the roadsides get more life: freight left for
 * collection, broken-down and abandoned wagons, haystacks and fenced pasture near the towns, a campfire ring with a
 * bedroll at waysides, prospectors' claims with sluice boxes along the river, graves under a cross, cairns marking
 * trails, and cattle skulls in the desert. How much is scattered follows the quality preset (Low 0.6×, High 1.6×).
 * At night a wolf pack comes down to the Copper Gulch tailings.
 */
export const TUNING = { amount: { low: 0.6, medium: 1, high: 1.6 }, amountByLevel: [0.6, 1, 1.6, 2.3], // Part 25e: by world density
  roadsideEvery: 90, wolfHours: [20, 5], wolfRange: 230, wolfPack: 3, enabled: true };

export default class Density extends System {
  constructor(game) { super(game); this.colliders = []; this.stats = { props: 0, tris: 0, camps: 0, claims: 0, graves: 0 }; this._wolfT = 5; }

  async init() {
    const g = this.game, T = g.get('terrain');
    if (!T?.data) { console.info('[density] needs terrain; skipped'); return; }
    this.terrain = T; this.kit = createKit(WORLD_SEED);
    const B = new PropBuilder(this.kit), R = rng(WORLD_SEED ^ 0x18de), k = byDensity(g, TUNING.amountByLevel);
    // telegraph along the railroad (the A&S's own wire)
    for (const r of T.rails || []) {
      if (r.id.endsWith('Loop')) continue;
      const pts = []; for (let i = 0; i < r.points.length; i += 9) pts.push([r.points[i], r.points[i + 2]]);
      telegraph(B, T, pts.filter(([x, z]) => Math.abs(x) < WORLD.wall - 5 && Math.abs(z) < WORLD.wall - 5), -7.5, R);
    }
    this._roadsides(B, R, k);
    this._claims(B, R, k);
    this._graves(B, R, k);
    this._pastures(B, R, k);
    const grp = new THREE.Group(); grp.name = 'World density';
    this.stats.tris = B.build(grp, 'density'); this.stats.props = B.objects;
    for (const c of B.colliders) this.colliders.push(g.physics.addCollider(c));
    g.scene.add(grp); this.group = grp;
    g.debug?.addTuning?.('Density', TUNING);
    console.info(`[density] ${this.stats.props} props, ${Math.round(this.stats.tris / 1000)}k triangles: ${this.stats.camps} camps, ${this.stats.claims} claims, ${this.stats.graves} graves`);
  }

  /** Is (x, z) clear for a prop: dry, off roads and tracks, away from towns and places, not on a collider? */
  _free(x, z, r = 1.5, townMargin = 1) {
    const T = this.terrain;
    if (Math.abs(x) > WORLD.wall - 20 || Math.abs(z) > WORLD.wall - 20 || T.isWater(x, z)) return false;
    const info = T.getRoadInfo(x, z); if (info.distance < 4.5 + r) return false;
    for (const L of Object.values(WORLD.locations)) if (L.type !== 'edge' && Math.hypot(L.x - x, L.z - z) < L.radius * townMargin + r) return false;
    const n = T.getNormalAt?.(x, z); if (n && n.y < 0.86) return false;
    return !isBlocked(this.game.physics, x, z, r);
  }
  /** Points beside the roads every ~`every` metres, offset to one side. */
  *_beside(every, R) {
    for (const r of this.terrain.roads || []) {
      const P = r.points, n = P.length / 3;
      for (let i = 5; i < n - 5; i += Math.max(3, Math.round(every / 2 * (0.7 + R() * 0.6)))) {
        const dx = P[(i + 1) * 3] - P[(i - 1) * 3], dz = P[(i + 1) * 3 + 2] - P[(i - 1) * 3 + 2], l = Math.hypot(dx, dz) || 1, side = R() < 0.5 ? -1 : 1, off = r.halfWidth + 6 + R() * 8;
        yield { x: P[i * 3] - (dz / l) * off * side, z: P[i * 3 + 2] + (dx / l) * off * side, yaw: Math.atan2(-dz, dx), road: r };
      }
    }
  }
  _roadsides(B, R, k) {
    const T = this.terrain;
    for (const p of this._beside(TUNING.roadsideEvery / k, R)) {
      if (!this._free(p.x, p.z, 2.5)) continue;
      const roll = R();
      if (roll < 0.22) { crate(B, T, p.x, p.z, R, 1 + Math.floor(R() * 2)); crate(B, T, p.x + 1.1, p.z + 0.3, R, 1); barrel(B, T, p.x - 0.9, p.z + 0.8, R); } // freight left for collection
      else if (roll < 0.34) wagon(B, T, p.x, p.z, p.yaw + 0.4 + R(), R);
      else if (roll < 0.52) this._camp(B, p.x, p.z, R);
      else if (roll < 0.64) this._cairn(B, p.x, p.z, R);
      else if (roll < 0.74 && T.getBiomeAt?.(p.x, p.z) === 'desert') this._skull(B, p.x, p.z, R);
      else if (roll < 0.84) haystack(B, T, p.x, p.z, R);
      else { barrel(B, T, p.x, p.z, R, R() < 0.5); }
    }
  }
  /** A wayside camp: a ring of fire-blackened stones, a log to sit on, a bedroll and a coffee pot. */
  _camp(B, x, z, R) {
    const T = this.terrain, y = T.getHeightAt(x, z);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, g = new THREE.DodecahedronGeometry(0.16 + R() * 0.06, 0); B.geometry('stone', g, { x: x + Math.cos(a) * 0.6, y: y + 0.08, z: z + Math.sin(a) * 0.6, ry: R() * 3 }); }
    B.box('burnt', 0.7, 0.08, 0.12, { x, y: y + 0.06, z, ry: R() * 3 }); B.box('burnt', 0.6, 0.08, 0.12, { x, y: y + 0.1, z, ry: R() * 3 });
    B.cyl('barkOak', 0.18, 0.18, 1.8, { x: x + 1.6, y: y + 0.18, z, rx: Math.PI / 2, ry: 0.3 }, 8);
    B.box('rope', 1.9, 0.12, 0.7, { x: x - 1.5, y: y + 0.06, z: z + 0.4, ry: 0.4 + R() });
    B.cyl('iron', 0.08, 0.1, 0.22, { x: x + 0.3, y: y + 0.02, z: z + 0.9 }, 8);
    this.stats.camps++; B.objects++;
  }
  _cairn(B, x, z, R) { const y = this.terrain.getHeightAt(x, z); for (let i = 0; i < 6; i++) { const g = new THREE.DodecahedronGeometry(0.35 - i * 0.045, 0); B.geometry('stone', g, { x: x + (R() - 0.5) * 0.1, y: y + 0.2 + i * 0.22, z: z + (R() - 0.5) * 0.1, ry: R() * 3 }); } B.objects++; }
  _skull(B, x, z, R) { const y = this.terrain.getHeightAt(x, z); B.box('stone', 0.4, 0.22, 0.6, { x, y: y + 0.1, z, ry: R() * 3 }); for (const s of [-1, 1]) B.cyl('stone', 0.04, 0.02, 0.5, { x: x + s * 0.3, y: y + 0.15, z, rz: s * 1.2 }, 5); B.objects++; }

  /** Prospectors' claims on the river bars: a sluice box, a rocker, a tent, a pan on a stump. */
  _claims(B, R, k) {
    const T = this.terrain, river = T.river; if (!river) return;
    const want = Math.round(5 * k);
    for (let tries = 0; tries < 60 && this.stats.claims < want; tries++) {
      const i = 40 + Math.floor(R() * (river.xs.length - 80)), side = R() < 0.5 ? -1 : 1;
      const a = Math.max(0, i - 2), b = Math.min(river.xs.length - 1, i + 2), dx = river.xs[b] - river.xs[a], dz = river.zs[b] - river.zs[a], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
      const off = river.halfWidth[i] + 4, x = river.xs[i] + nx * off * side, z = river.zs[i] + nz * off * side;
      if (!this._free(x, z, 3)) continue;
      const y = T.getHeightAt(x, z), yaw = Math.atan2(-dz, dx);
      // the sluice runs from the bank down toward the water
      const sx = x - nx * side * 1.5, sz = z - nz * side * 1.5;
      B.box('wood', 4, 0.1, 0.5, { x: sx, y: y + 0.35, z: sz, ry: yaw + Math.PI / 2, rz: 0.12 }); for (const o of [-0.25, 0.25]) B.box('wood', 4, 0.25, 0.04, { x: sx + Math.cos(yaw) * o, y: y + 0.45, z: sz - Math.sin(yaw) * o, ry: yaw + Math.PI / 2, rz: 0.12 });
      B.box('wood', 0.8, 0.5, 0.5, { x: x + Math.cos(yaw) * 1.5, y: y + 0.25, z: z - Math.sin(yaw) * 1.5, ry: yaw }); // rocker
      const tx = x + nx * side * 4, tz = z + nz * side * 4, ty = T.getHeightAt(tx, tz);
      if (this._free(tx, tz, 1.5)) { const g = new THREE.ConeGeometry(1.4, 1.8, 4, 1, true); B.geometry('rope', g, { x: tx, y: ty + 0.9, z: tz, ry: yaw + Math.PI / 4 }); }
      B.cyl('barkOak', 0.25, 0.25, 0.5, { x: x + Math.cos(yaw) * -1.6, y, z: z - Math.sin(yaw) * -1.6 }, 8); B.cyl('iron', 0.22, 0.12, 0.06, { x: x + Math.cos(yaw) * -1.6, y: y + 0.5, z: z - Math.sin(yaw) * -1.6 }, 12);
      B.collider({ type: 'box', position: new THREE.Vector3(sx, y + 0.4, sz), size: new THREE.Vector3(0.6, 0.8, 4), rotationY: yaw, surface: 'wood', tag: 'sluice' });
      this.stats.claims++; B.objects++;
    }
  }
  /** Lonely graves: a mound, a weathered cross, sometimes a picket fence. */
  _graves(B, R, k) {
    const T = this.terrain, want = Math.round(6 * k), around = [WORLD.locations.hangingOak, WORLD.locations.oldMission, WORLD.locations.ironhornJunction, WORLD.locations.copperGulchMine];
    for (let tries = 0; tries < 80 && this.stats.graves < want; tries++) {
      const c = around[tries % around.length], a = R() * Math.PI * 2, r = (c.radius || 20) + 12 + R() * 30, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (!this._free(x, z, 2, 1.05)) continue;
      const y = T.getHeightAt(x, z), yaw = R() * Math.PI;
      const g = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(0.55, 0.25, 1.1); B.geometry('stone', g, { x, y: y - 0.02, z, ry: yaw });
      B.box('grey', 0.1, 1.1, 0.08, { x: x + Math.sin(yaw) * 1.1, y: y + 0.55, z: z + Math.cos(yaw) * 1.1, ry: yaw, rz: (R() - 0.5) * 0.15 });
      B.box('grey', 0.5, 0.09, 0.07, { x: x + Math.sin(yaw) * 1.1, y: y + 0.85, z: z + Math.cos(yaw) * 1.1, ry: yaw + Math.PI / 2 });
      if (R() < 0.4) for (let i = 0; i < 4; i++) { const a2 = yaw + (i / 4) * Math.PI * 2 + Math.PI / 4; fence(B, T, x + Math.sin(a2) * 1.6, z + Math.cos(a2) * 1.6, x + Math.sin(a2 + Math.PI / 2) * 1.6, z + Math.cos(a2 + Math.PI / 2) * 1.6, R, { broken: 0.3 }); }
      this.stats.graves++; B.objects++;
    }
  }
  /** Fenced pastures outside the towns and the ranch. */
  _pastures(B, R, k) {
    const T = this.terrain, ids = ['copperbell', 'ironhornJunction', 'mccallHomestead', 'vossHomestead', 'ranch'];
    for (const id of ids) {
      const c = WORLD.locations[id]; if (!c) continue;
      for (let n = 0; n < Math.round(1.5 * k); n++) {
        const a = R() * Math.PI * 2, r = c.radius + 30 + R() * 40, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, w = 24 + R() * 20, d = 18 + R() * 14, yaw = R() * Math.PI;
        const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)]);
        if (!corners.every(([px, pz]) => this._free(px, pz, 1.2)) || !this._free(x, z, 3)) continue;
        for (let i = 0; i < 4; i++) { const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4]; if (i === 2) { fence(B, T, ax, az, ax + (bx - ax) * 0.42, az + (bz - az) * 0.42, R); fence(B, T, ax + (bx - ax) * 0.58, az + (bz - az) * 0.58, bx, bz, R); } else fence(B, T, ax, az, bx, bz, R, { broken: 0.05 }); }
        if (R() < 0.6) haystack(B, T, x, z, R);
      }
    }
  }

  update(dt) {
    if (!TUNING.enabled || !this.terrain) return;
    if ((this._wolfT -= dt) > 0) return;
    this._wolfT = 6;
    const g = this.game, wl = g.get('wildlife'), sky = g.sys('sky'), h = sky.timeOfDay ?? 12, [from, to] = TUNING.wolfHours;
    if (!wl?.spawn || g.state !== 'playing') return;
    const night = h >= from || h < to, mine = WORLD.locations.copperGulchMine, p = g.player.position, d = Math.hypot(p.x - mine.x, p.z - mine.z);
    this._pack = (this._pack || []).filter((a) => a.alive && wl.list.includes(a));
    if (!night || d > TUNING.wolfRange || d < 60 || this._pack.length) return;
    if (this._packDay === sky.day) return; // one pack a night
    this._packDay = sky.day;
    const a = Math.atan2(p.z - mine.z, p.x - mine.x) + Math.PI * 0.7, base = new THREE.Vector3(mine.x + Math.cos(a) * 55, 0, mine.z + Math.sin(a) * 55);
    for (let i = 0; i < TUNING.wolfPack; i++) {
      const x = base.x + (Math.random() - 0.5) * 8, z = base.z + (Math.random() - 0.5) * 8;
      if (this.terrain.isWater(x, z)) continue;
      const w = wl.spawn('wolf', new THREE.Vector3(x, this.terrain.getHeightAt(x, z), z));
      if (w) this._pack.push(w);
    }
    if (this._pack.length) g.audio.play('wolf_howl', { position: base.setY(this.terrain.getHeightAt(base.x, base.z) + 1), volume: 1 });
  }
  dispose() { for (const c of this.colliders) this.game.physics.removeCollider(c); this.group?.removeFromParent(); this.kit?.dispose(); }
}
