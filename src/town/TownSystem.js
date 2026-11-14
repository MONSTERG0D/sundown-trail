import * as THREE from 'three';
import System from '../core/System.js';
import { EVENTS } from '../core/Events.js';
import { WORLD, WORLD_SEED } from '../data/world.js';
import { PropBuilder } from '../world/props/Kit.js';
import { barrel, crate, haystack, wagon, fence, rng } from '../world/props/Builders.js';
import { NavGraph, isBlocked } from '../ai/Navigation.js';
import { createTownKit, buildBuilding, buildStable, buildSmithy, buildCourthouse, buildChurch, boardwalk, lampPost, frame, hash } from './Buildings.js';
import { furnish } from './Interiors.js';
import { createSignAtlas, createPosterAtlas, WANTED } from './Signs.js';
import { OFFICES } from '../ai/LawSystem.js';

/**
 * The 'towns' system (Part 9, GAME_BIBLE §11): zoneAt(position) · buildings(zone) · doorAt(position).
 * Builds Copperbell on its pad along the Fort Granger road (a crossroads where the other roads meet, Crane's
 * courthouse closing the west end), Saltmesa Trading Post (adobe, around a plaza) and Greywind Lumber Camp. Lots
 * that would sit on a road, in the river or on a prop are shifted or skipped. Per town: one merged mesh per
 * material for the exteriors and another for the interiors (hidden from afar), instanced door leaves that swing
 * (E for Eli, automatic for NPCs, colliders while shut), lanterns and windows that light at dusk (halos everywhere,
 * a few real lights nearest the camera), chimney smoke, forge sparks, dust in the saloon, bounty boards with
 * posters (Eli's own once he has a price on his head), shopkeepers on schedules, interactions at counters, tubs,
 * beds and boards (Shops.js handles them), a waypoint graph for NPCs, and zone events with interior reverb and
 * music-mood hooks.
 */
export const TUNING = {
  street: 12, boardwalk: 2.6, lampEvery: 15, lampDist: 13.4, interiorsDist: 150, lights: { low: 0, medium: 2, high: 4 },
  lightIntensity: 7, lightRange: 11, lightRefresh: 0.25, duskDaylight: 0.42, windowGlow: 0.85, lampGlow: 2.4,
  doorOpen: 1.55, doorSpeed: 4, doorAuto: 1.5, doorClose: 4, zoneEvery: 0.25,
};

const L = WORLD.locations;
const V = (x, z) => new THREE.Vector3(x, 0, z);

/** Copperbell lots: along the street axis (metres from the crossroads), side (−1 north, +1 south), kind and size. */
const COPPERBELL = [
  { id: 'general', kind: 'general', at: 15, side: -1, w: 12, d: 14, interior: true, paint: 'paintGreen', sign: 'general', falseFront: true, awning: true, hitch: true, shop: 'cb_general', chimney: true },
  { id: 'gunsmith', kind: 'gunsmith', at: 29.5, side: -1, w: 9, d: 11, interior: true, paint: 'paintBlue', sign: 'gunsmith', falseFront: true, shop: 'cb_gunsmith' },
  { id: 'sheriff', kind: 'sheriff', at: 42, side: -1, w: 11, d: 11, interior: true, paint: 'paintOchre', sign: 'sheriff', roof: 'flat', hitch: true, trough: true, board: true, shop: 'cb_sheriff' },
  { id: 'post', kind: 'post', at: 54, side: -1, w: 9, d: 9, paint: 'paintWhite', sign: 'post', falseFront: true, board: true, shop: 'cb_post' },
  { id: 'butcher', kind: 'butcher', at: 65, side: -1, w: 8, d: 9, paint: 'paintRed', sign: 'butcher', falseFront: true, awning: true, shop: 'cb_butcher', counterOut: true },
  { id: 'stable', kind: 'stable', at: 75, side: -1, w: 12, d: 13, sign: 'stable', shop: 'cb_stable', corral: true, search: true },
  { id: 'saloon', kind: 'saloon', at: 15, side: 1, w: 14, d: 16, stories: 2, interior: true, paint: 'paintRed', sign: 'saloon', falseFront: true, balcony: true, hitch: true, trough: true, chimney: true, door: { x: 0, w: 1.6, batwing: true }, shop: 'cb_saloon' },
  { id: 'hotel', kind: 'hotel', at: 32, side: 1, w: 12, d: 14, stories: 2, interior: true, paint: 'paintWhite', sign: 'hotel', falseFront: true, balcony: true, chimney: true, shop: 'cb_hotel' },
  { id: 'bank', kind: 'bank', at: 46, side: 1, w: 10, d: 10, paint: 'brick', sign: 'bank', roof: 'flat' },
  { id: 'doctor', kind: 'doctor', at: 58, side: 1, w: 8, d: 9, paint: 'paintBlue', sign: 'doctor', falseFront: true, shop: 'cb_doctor', counterOut: true },
  { id: 'house1', kind: 'house', at: 68, side: 1, w: 7, d: 8, paint: 'paintOchre', roof: 'gableSide', chimney: true, search: true },
  { id: 'smithy', kind: 'blacksmith', at: -15, side: 1, w: 10, d: 8, sign: 'blacksmith' },
  { id: 'church', kind: 'church', at: -31, side: 1, w: 9, d: 15, sign: 'church' },
  { id: 'house2', kind: 'house', at: -18, side: -1, w: 7, d: 8, paint: 'paintWhite', roof: 'gableSide', chimney: true },
  { id: 'house3', kind: 'house', at: -30, side: -1, w: 8, d: 8, paint: 'paintBlue', roof: 'gableSide', chimney: true },
  { id: 'house4', kind: 'house', at: 22, side: 1, back: 20, w: 7, d: 8, paint: 'paintGreen', roof: 'gableSide', chimney: true, porch: false },
  { id: 'house5', kind: 'house', at: 50, side: -1, back: 18, w: 7, d: 7, paint: 'paintWhite', roof: 'gableSide', chimney: true, porch: false },
  { id: 'house6', kind: 'house', at: 75, side: 1, back: 16, w: 8, d: 8, paint: 'paintRed', roof: 'gableSide', chimney: true, porch: false, search: true },
];

export default class TownSystem extends System {
  constructor(game) {
    super(game);
    this.towns = new Map(); this.doors = []; this.lamps = []; this.interactions = []; this.zone = null; this._zoneT = 0; this._lightT = 0; this.lit = null;
    this.stats = { buildings: 0, tris: 0, meshes: 0, doors: 0, lamps: 0, skipped: [] };
  }

  async init() {
    const g = this.game, T = g.sys('terrain');
    this.terrain = T;
    this.signs = createSignAtlas();
    this.posters = createPosterAtlas(WANTED);
    this.kit = createTownKit(WORLD_SEED, this.signs.tex, this.posters.tex);
    this.group = new THREE.Group(); this.group.name = 'Towns'; g.scene.add(this.group);
    this._defineEffects();
    this._buildCopperbell();
    this._buildSaltmesa();
    this._buildGreywind();
    this._buildDoors();
    this._makeLights();
    for (const t of this.towns.values()) this._registerGraph(t);
    g.events.on(EVENTS.BOUNTY_CHANGED, () => this._refreshPosters());
    g.events.on(EVENTS.GAME_START, () => this._spawnKeepers());
    if (g.state === 'playing') this._spawnKeepers();
    this.stats.doors = this.doors.length; this.stats.lamps = this.lamps.length;
    g.debug?.addTuning('Towns', TUNING);
    console.info(`[towns] ${this.stats.buildings} buildings, ${this.stats.meshes} meshes, ${Math.round(this.stats.tris / 1000)}k triangles, ${this.doors.length} doors, ${this.lamps.length} lamps${this.stats.skipped.length ? `; skipped ${this.stats.skipped.join(', ')}` : ''}`);
  }

  // ---------------------------------------------------------------- Bible API
  /** Where is this point? → { town, name, building, kind, interior, shop } or null outside every town. */
  zoneAt(p) {
    for (const t of this.towns.values()) {
      if (Math.hypot(p.x - t.center.x, p.z - t.center.z) > t.radius) continue;
      for (const b of t.buildings) {
        if (!b.inside || !b.inv) continue;
        const q = _v.copy(p).applyMatrix4(b.inv), I = b.inside;
        if (Math.abs(q.x) < I.w / 2 && Math.abs(q.z) < I.d / 2 && q.y > -0.5 && q.y < I.h + 1) return { town: t.id, name: t.name, building: b.id, kind: b.kind, interior: true, shop: b.spec.shop || null };
      }
      return { town: t.id, name: t.name, building: null, kind: null, interior: false, shop: null };
    }
    return null;
  }
  /** Buildings of a town (zone id or a zone object); all of them without an argument. */
  buildings(zone) {
    const id = typeof zone === 'string' ? zone : zone?.town;
    if (!id) return [...this.towns.values()].flatMap((t) => t.buildings);
    return this.towns.get(id)?.buildings || [];
  }
  /** The door nearest this point within 2.5 m, or null. */
  doorAt(p) {
    let best = null, bd = 2.5;
    for (const d of this.doors) { const dist = d.center.distanceTo(p); if (dist < bd) { bd = dist; best = d; } }
    return best;
  }
  /** Added in Part 9: a building by id (e.g. 'saloon') in a town. */
  building(townId, id) { return this.towns.get(townId)?.buildings.find((b) => b.id === id) || null; }
  /** Added in Part 9: named spots for NPC schedules (homes, seats, work counters, the sheriff's desk, the piano…). */
  spots(townId) { return this.towns.get(townId)?.spots || null; }

  // ---------------------------------------------------------------- building
  _area(town, name) {
    const B = new PropBuilder(this.kit);
    return { B, done: () => {
      const grp = new THREE.Group(); grp.name = `${town.name} ${name}`;
      this.stats.tris += B.build(grp, `${town.id} ${name}`); this.stats.meshes += grp.children.length;
      for (const c of B.colliders) town.colliders.push(this.game.physics.addCollider(c));
      this.group.add(grp);
      return grp;
    } };
  }
  _town(id, name, center, radius) {
    const pad = (this.terrain.pads || []).find((p) => Math.hypot(p.x - center.x, p.z - center.z) < 6);
    const t = { id, name, center: center.clone(), radius, pad, y: pad ? pad.y : this.terrain.getHeightAt(center.x, center.z), buildings: [], colliders: [], lamps: [], spots: { homes: [], seats: [], work: {}, street: [] }, graphNodes: [] };
    t.center.y = t.y;
    this.towns.set(id, t);
    return t;
  }
  /** Is a footprint (with porch) clear of roads, water and props, and on the pad? */
  _clear(t, x, z, yaw, w, d, porch = TUNING.boardwalk) {
    const T = this.terrain, c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2 + porch], [w / 2, d / 2 + porch], [0, 0], [0, -d / 2], [-w / 2, 0], [w / 2, 0], [0, d / 2 + porch], [-w / 4, 0], [w / 4, 0]]) {
      const px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
      for (const f of t.footprints || []) { // other buildings already placed in this town (with their porches)
        const q = _v.set(px, 0, pz).applyMatrix4(f.inv);
        if (Math.abs(q.x) < f.hw + 0.6 && q.z > -f.hd - 0.6 && q.z < f.hd + f.front + 0.6) { this._why = 'building'; return false; }
      }
      if (T.isWater?.(px, pz)) { this._why = 'water'; return false; }
      const ri = T.getRoadInfo?.(px, pz);
      if (ri && ri.distance < 3.6) { this._why = `road ${lx.toFixed(0)},${lz.toFixed(0)}`; return false; }
      if (t.pad && Math.hypot(px - t.pad.x, pz - t.pad.z) > t.pad.flatRadius + 3) { this._why = 'off pad'; return false; }
      if (isBlocked(this.game.physics, px, pz, 0.2)) { this._why = 'prop'; return false; }
    }
    return true;
  }
  _place(t, B, spec) {
    const builders = { stable: buildStable, blacksmith: buildSmithy, sawmill: buildSmithy, courthouse: buildCourthouse, church: buildChurch };
    const info = (builders[spec.kind] || buildBuilding)(B, { ...spec, y: t.y }, this.signs);
    info.inv = info.local.M.clone().invert();
    (t.footprints || (t.footprints = [])).push({ inv: info.inv, hw: spec.w / 2, hd: spec.d / 2, front: spec.porch === false ? 0.5 : spec.kind === 'courthouse' ? 3 : TUNING.boardwalk });
    t.buildings.push(info); this.stats.buildings++;
    for (const p of info.lamps) this.lamps.push({ pos: p, town: t, interior: false });
    for (const c of info.chimneys) (t.chimneys || (t.chimneys = [])).push({ pos: c, forge: spec.kind === 'blacksmith' });
    if (info.forge && spec.kind === 'blacksmith') (t.forges || (t.forges = [])).push(info.forge);
    return info;
  }

  _buildCopperbell() {
    const T = this.terrain, C = V(L.copperbell.x, L.copperbell.z);
    const t = this._town('copperbell', 'Copperbell', C, 130);
    // the street runs east between the Fort Granger and estate roads (they fork at the crossroads), n is its south normal
    const u = V(220 - C.x, 50 - C.z).normalize().add(V(200 - C.x, 90 - C.z).normalize()).normalize(), n = V(-u.z, u.x);
    t.axis = u; t.normal = n;
    const ext = this._area(t, 'exterior'), inn = this._area(t, 'interiors');
    const S = TUNING, R = rng(hash('copperbell'));
    const placed = [];
    for (const lot of COPPERBELL) {
      let ok = null;
      const tries = [];
      for (const alt of [{ at: lot.at, side: lot.side, back: lot.back || 0 }, ...(lot.alts || [])]) for (const shift of [0, 3, -3, 6, -6]) tries.push({ ...alt, at: alt.at + shift });
      if (lot.search) for (let back = 0; back <= 24; back += 4) for (let k = 0; k < 60; k++) for (const side of [-1, 1]) tries.push({ at: lot.at + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2, side, back }); // anywhere near the street
      for (const tr of tries) {
        const at = tr.at, dist = S.street + S.boardwalk + lot.d / 2 + tr.back;
        const x = C.x + u.x * at + n.x * tr.side * dist, z = C.z + u.z * at + n.z * tr.side * dist;
        const yaw = Math.atan2(-n.x * tr.side, -n.z * tr.side);
        if (this._clear(t, x, z, yaw, lot.w, lot.d)) { ok = { x, z, yaw, at, side: tr.side }; break; }
      }
      if (!ok) { this.stats.skipped.push(`${lot.id} (${this._why})`); continue; }
      const info = this._place(t, ext.B, { ...lot, x: ok.x, z: ok.z, yaw: ok.yaw });
      info.at = ok.at; info.side = ok.side; placed.push(info);
      if (lot.interior) this._furnish(t, inn.B, info, lot.kind);
      if (lot.board) this._board(t, ext.B, info);
      if (lot.counterOut) this._counterOut(t, ext.B, info);
      if (lot.corral) this._corral(t, ext.B, info, u, n, ok.side, R);
      if (lot.kind === 'house') t.spots.homes.push({ pos: info.front.clone().addScaledVector(_dirOf(info), 1.5 + (lot.porch === false ? 0 : 2.6)), yaw: info.spec.yaw + Math.PI });
    }
    // the courthouse closes the west end of the street
    for (const shift of [0, 4, 8, 12, 16, 20]) {
      const at = -44 + shift, x = C.x + u.x * at, z = C.z + u.z * at, yaw = Math.atan2(u.x, u.z);
      if (this._clear(t, x, z, yaw, 14, 11, 3)) { const ci = this._place(t, ext.B, { id: 'courthouse', kind: 'courthouse', x, z, yaw, w: 14, d: 11, sign: 'courthouse' }); ci.at = at; break; }
      if (shift === 20) this.stats.skipped.push(`courthouse (${this._why})`);
    }
    // boardwalks in the gaps between porches, street lamps, clutter
    for (const side of [-1, 1]) {
      const row = placed.filter((b) => b.side === side && !b.spec.back && ['stable', 'blacksmith', 'church'].indexOf(b.kind) < 0).sort((a, b) => a.at - b.at);
      for (let i = 0; i < row.length - 1; i++) {
        const a0 = row[i].at + row[i].spec.w / 2 + 0.2, a1 = row[i + 1].at - row[i + 1].spec.w / 2 - 0.2;
        if (a1 - a0 < 0.5 || a1 - a0 > 14) continue;
        const mid = (a0 + a1) / 2, dist = S.street + S.boardwalk / 2;
        const x = C.x + u.x * mid + n.x * side * dist, z = C.z + u.z * mid + n.z * side * dist;
        boardwalk(ext.B, x, t.y, z, Math.atan2(-n.x * side, -n.z * side), a1 - a0);
      }
    }
    for (let at = -38; at <= 92; at += S.lampEvery) {
      if (Math.abs(at) < 9) continue;
      for (const side of [-1, 1]) {
        const lat = at + (side > 0 ? S.lampEvery / 2 : 0), x = C.x + u.x * lat + n.x * side * S.lampDist, z = C.z + u.z * lat + n.z * side * S.lampDist;
        if (T.getRoadInfo?.(x, z)?.distance < 3.2 || isBlocked(this.game.physics, x, z, 0.3)) continue;
        this.lamps.push({ pos: lampPost(ext.B, x, t.y, z), town: t, interior: false, post: true });
      }
    }
    for (let k = 0; k < 14; k++) {
      const at = -30 + R() * 120, side = R() < 0.5 ? -1 : 1, dist = S.street + 0.6 + R() * 0.8;
      const x = C.x + u.x * at + n.x * side * dist, z = C.z + u.z * at + n.z * side * dist;
      if (Math.abs(at) < 10 || T.getRoadInfo?.(x, z)?.distance < 3.4 || isBlocked(this.game.physics, x, z, 0.6)) continue;
      const r = R();
      if (r < 0.45) barrel(ext.B, T, x, z, R); else if (r < 0.8) crate(ext.B, T, x, z, R, 1 + Math.floor(R() * 2)); else haystack(ext.B, T, x + n.x * side * 3, z + n.z * side * 3, R);
    }
    const wx = C.x + u.x * 4 + n.x * 30, wz = C.z + u.z * 4 + n.z * 30;
    if (!isBlocked(this.game.physics, wx, wz, 3) && !(T.getRoadInfo?.(wx, wz)?.distance < 5)) wagon(ext.B, T, wx, wz, 0.7, R);
    // spots for schedules: street points, the well (the crossroads)
    for (let at = -36; at <= 90; at += 9) t.spots.street.push(C.clone().addScaledVector(u, at).setY(t.y));
    t.spots.well = C.clone().addScaledVector(n, 6).setY(t.y);
    t.exterior = ext.done(); t.interiors = inn.done();
    // the law pays and jails here now
    const sh = t.buildings.find((b) => b.id === 'sheriff');
    if (sh) { const f = sh.front.clone().addScaledVector(_dirOf(sh), 4); for (const r of ['copperbell', 'blackstone']) Object.assign(OFFICES[r], { x: f.x, z: f.z, name: "Copperbell sheriff's office" }); }
  }

  _buildSaltmesa() {
    const T = this.terrain, C = V(L.saltmesaPost.x, L.saltmesaPost.z), t = this._town('saltmesa', 'Saltmesa Trading Post', C, 70);
    const ext = this._area(t, 'exterior'), R = rng(hash('saltmesa'));
    const lots = [
      { id: 'sm_trading', kind: 'trading', w: 12, d: 10, paint: 'adobe', roof: 'flat', sign: 'trading', shop: 'sm_store', counterOut: true, hitch: true },
      { id: 'sm_cantina', kind: 'cantina', w: 10, d: 9, paint: 'adobe', roof: 'flat', sign: 'cantina', shop: 'sm_cantina', counterOut: true, chimney: true },
      { id: 'sm_butcher', kind: 'butcher', w: 7, d: 7, paint: 'adobe', roof: 'flat', sign: 'butcher', shop: 'sm_butcher', counterOut: true },
      { id: 'sm_stable', kind: 'stable', w: 11, d: 12, sign: 'stable', shop: 'sm_stable' },
      { id: 'sm_house', kind: 'house', w: 6, d: 6, paint: 'adobe', roof: 'flat', porch: false },
    ];
    this._ring(t, ext.B, lots, 19, R);
    for (let k = 0; k < 10; k++) { const a = R() * Math.PI * 2, r = 8 + R() * 6, x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r; if (!isBlocked(this.game.physics, x, z, 0.8) && !(T.getRoadInfo?.(x, z)?.distance < 3.4)) (R() < 0.5 ? barrel : crate)(ext.B, T, x, z, R, 1); }
    t.exterior = ext.done();
  }

  _buildGreywind() {
    const T = this.terrain, C = V(L.lumberCamp.x, L.lumberCamp.z), t = this._town('greywind', 'Greywind Lumber Camp', C, 75);
    const ext = this._area(t, 'exterior'), R = rng(hash('greywind'));
    const lots = [
      { id: 'gw_office', kind: 'office', w: 9, d: 8, paint: 'paintOchre', sign: 'lumber', falseFront: true, chimney: true },
      { id: 'gw_bunk1', kind: 'bunkhouse', w: 12, d: 7, paint: 'grey', roof: 'gableSide', sign: 'bunkhouse', chimney: true },
      { id: 'gw_bunk2', kind: 'bunkhouse', w: 12, d: 7, paint: 'grey', roof: 'gableSide', chimney: true },
      { id: 'gw_cook', kind: 'house', w: 7, d: 7, paint: 'wood', roof: 'gableSide', chimney: true, shop: 'gw_cook', counterOut: true },
    ];
    this._ring(t, ext.B, lots, 20, R);
    // the sawmill: a long open shed with a carriage, a blade and log decks
    for (const shift of [0, 1, 2, 3]) {
      const a = Math.PI * 0.25 + shift * 0.9, x = C.x + Math.cos(a) * 30, z = C.z + Math.sin(a) * 30, yaw = Math.atan2(C.x - x, C.z - z);
      if (!this._clear(t, x, z, yaw, 16, 9, 1)) continue;
      const info = this._place(t, ext.B, { id: 'gw_sawmill', kind: 'sawmill', x, z, yaw, w: 16, d: 9, sign: 'sawmill' });
      const F = info.local;
      F.box('wood', 12, 0.5, 1.2, 0, 0.9, 0.5); F.cyl('iron', 0.8, 0.8, 0.04, 1.5, 1.2, 0.5, { rx: Math.PI / 2 }, 20);
      for (let i = 0; i < 6; i++) F.cyl('barkOak', 0.32, 0.32, 7, -5 + (i % 3) * 0.7, 0.32 + Math.floor(i / 3) * 0.6, 3.6 + (i % 3) * 0.05, { rz: Math.PI / 2 }, 10);
      F.col(7, 1.3, 2, -5, 0.65, 3.6, { tag: 'logs' });
      break;
    }
    for (let k = 0; k < 6; k++) { const a = R() * Math.PI * 2, r = 10 + R() * 8, x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r; if (!isBlocked(this.game.physics, x, z, 2) && !(T.getRoadInfo?.(x, z)?.distance < 4)) for (let i = 0; i < 3; i++) ext.B.cyl('barkOak', 0.3, 0.3, 5, { x: x + (i - 1) * 0.62, y: T.getHeightAt(x, z) + 0.3, z, rz: Math.PI / 2, ry: a }, 10); }
    t.exterior = ext.done();
  }

  /** Places outpost buildings around a plaza, facing its centre, avoiding the roads. */
  _ring(t, B, lots, radius, R) {
    const C = t.center;
    let a = R() * Math.PI * 2;
    for (const lot of lots) {
      let placed = null;
      for (let k = 0; k < 18 && !placed; k++) {
        const ang = a + k * 0.35, r = radius + lot.d / 2, x = C.x + Math.cos(ang) * r, z = C.z + Math.sin(ang) * r, yaw = Math.atan2(C.x - x, C.z - z);
        if (this._clear(t, x, z, yaw, lot.w, lot.d)) placed = { x, z, yaw, ang };
      }
      if (!placed) { this.stats.skipped.push(lot.id); continue; }
      const info = this._place(t, B, { ...lot, x: placed.x, z: placed.z, yaw: placed.yaw, lamps: lot.porch !== false });
      if (lot.counterOut) this._counterOut(t, B, info);
      if (lot.kind === 'house' || lot.kind === 'bunkhouse') t.spots.homes.push({ pos: info.front.clone().addScaledVector(_dirOf(info), 3), yaw: info.spec.yaw + Math.PI });
      a = placed.ang + (lot.w + 4) / (radius + lot.d / 2);
    }
    t.spots.well = C.clone();
    for (let k = 0; k < 6; k++) t.spots.street.push(C.clone().add(V(Math.cos(k) * 9, Math.sin(k) * 9)).setY(t.y));
  }

  /** Furnishes an interior and registers its anchors. */
  _furnish(t, B, info, kind) {
    const a = furnish(B, info, kind);
    info.anchors = a;
    for (const p of a.lamps) this.lamps.push({ pos: p, town: t, interior: true, building: info.id });
    t.spots.seats.push(...a.seats.map((s) => ({ ...s, building: info.id })));
    if (a.keeper) t.spots.work[info.id] = { keeper: a.keeper, yaw: a.keeperYaw, counter: a.counter, counterYaw: a.counterYaw };
    if (a.extra.piano) t.spots.piano = a.extra.piano;
    if (a.extra.dust) (t.dust || (t.dust = [])).push(a.extra.dust);
    this._interactions(t, info);
  }
  /** A serving counter out on the porch (stalls, outposts): the keeper stands behind it by the door. */
  _counterOut(t, B, info) {
    const F = info.local, d = info.spec.d, pd = info.porch ? info.porch.d : 1.6, cz = d / 2 + pd * 0.55, y0 = info.porch ? 0.25 : 0.3;
    F.box('trim', 2.4, 1.05, 0.55, 1.2, y0 + 0.52, cz); F.box('wood', 2.5, 0.06, 0.65, 1.2, y0 + 1.07, cz); F.col(2.4, 1.1, 0.55, 1.2, y0 + 0.55, cz, { tag: 'counter' });
    info.anchors = { counter: F.world(1.2, y0, cz + 1.3), keeper: F.world(1.2, y0, cz - 0.8), keeperYaw: info.spec.yaw, counterYaw: info.spec.yaw + Math.PI, seats: [], lamps: [], extra: {} };
    t.spots.work[info.id] = { keeper: info.anchors.keeper, yaw: info.anchors.keeperYaw, counter: info.anchors.counter };
    this._interactions(t, info);
  }
  /** A bounty board on the front wall beside the door, papered with posters. */
  _board(t, B, info) {
    const F = info.local, w = info.spec.w, d = info.spec.d, bx = w / 2 - 1.5, by = 1.75, bz = d / 2 + 0.06;
    F.box('trim', 2.2, 1.5, 0.08, bx, by, bz); F.box('trim', 2.4, 0.12, 0.14, bx, by + 0.8, bz + 0.03);
    for (let i = 0; i < 4; i++) {
      const g = new THREE.PlaneGeometry(0.46, 0.63), uv = g.getAttribute('uv'), [u0, v0, u1, v1] = this.posters.uv(i);
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + (u1 - u0) * uv.getX(k), v0 + (v1 - v0) * uv.getY(k));
      F.geo('posters', g, bx - 0.78 + i * 0.52, by + (i % 2 ? -0.05 : 0.04), bz + 0.05, { rz: (i % 2 ? 1 : -1) * 0.03 });
    }
    const pos = F.world(bx, 0.25, d / 2 + 1.0);
    this.interactions.push(this.game.interact.register({ position: pos, radius: 1.6, label: 'Read the bounty board', onInteract: () => this.game.get('shops')?.openBoard?.(t.id) }));
    t.spots.board = pos;
  }
  _corral(t, B, info, u, n, side, R) {
    const T = this.terrain, c = info.front.clone().addScaledVector(u, info.spec.w / 2 + 9).addScaledVector(n, -side * -2);
    const pts = [[-6, -6], [6, -6], [6, 6], [-6, 6], [-6, -6]].map(([a, b]) => [c.x + u.x * a + n.x * b * -side, c.z + u.z * a + n.z * b * -side]);
    for (let k = 1; k < pts.length; k++) if (!(T.getRoadInfo?.((pts[k][0] + pts[k - 1][0]) / 2, (pts[k][1] + pts[k - 1][1]) / 2)?.distance < 3.5)) fence(B, T, pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], R);
    t.spots.corral = c.setY(t.y);
  }

  /** Counter, bath, bed interactions; the shop decides what each does. */
  _interactions(t, info) {
    const g = this.game, a = info.anchors, shop = info.spec.shop;
    if (shop && a?.counter) {
      this.interactions.push(g.interact.register({
        position: a.counter, radius: 1.9, priority: 0.5,
        label: () => g.get('shops')?.labelFor?.(shop) || 'Shop',
        onInteract: () => g.get('shops')?.open(shop),
      }));
    }
    if (a?.extra.bath) this.interactions.push(g.interact.register({ position: a.extra.bath, radius: 1.8, label: () => g.get('shops')?.labelFor?.('bath') || 'Take a bath', onInteract: () => g.get('shops')?.service?.('bath', shop) }));
    if (a?.extra.bed) this.interactions.push(g.interact.register({ position: a.extra.bed, radius: 1.8, label: () => g.get('shops')?.labelFor?.('room') || 'Sleep', onInteract: () => g.get('shops')?.service?.('room', shop) }));
    if (a?.extra.board) { this.interactions.push(g.interact.register({ position: a.extra.board, radius: 1.6, label: 'Read the bounty board', onInteract: () => g.get('shops')?.openBoard?.(t.id) })); }
  }

  // ---------------------------------------------------------------- doors
  _buildDoors() {
    const list = [];
    for (const t of this.towns.values()) for (const b of t.buildings) for (const d of b.doors) {
      const leaves = d.batwing ? [{ x: 0, w: d.w / 2, sign: 1 }, { x: d.w, w: d.w / 2, sign: -1 }] : [{ x: 0, w: d.w, sign: 1 }];
      const door = { building: b, town: t, hinge: d.hinge, yaw: d.yaw, w: d.w, h: d.h, batwing: d.batwing, angle: 0, target: 0, openT: 0, leaves: [], collider: null };
      door.center = b.local.world(d.local.x, 0.3, d.local.z);
      door.outside = b.local.world(d.local.x, 0.25, d.local.z + 2.2); door.inside = b.local.world(d.local.x, 0.3, d.local.z - 1.8);
      for (const lf of leaves) { door.leaves.push({ ...lf, index: list.length }); list.push(door); }
      this.doors.push(door);
    }
    if (!list.length) return;
    const geo = new THREE.BoxGeometry(1, 1, 0.05); geo.translate(0.5, 0.5, 0);
    this.doorMesh = new THREE.InstancedMesh(geo, this.kit.materials.trim, list.length);
    this.doorMesh.castShadow = true; this.doorMesh.receiveShadow = true; this.doorMesh.name = 'Doors';
    this.doorMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.doorMesh);
    for (const door of this.doors) {
      if (!door.batwing) this._doorCollider(door, true);
      this._poseDoor(door);
      const g = this.game;
      if (!door.batwing) this.interactions.push(g.interact.register({
        position: door.center, radius: 1.9, priority: 0.2,
        label: () => (door.target ? 'Close the door' : 'Open the door'),
        onInteract: () => this.toggleDoor(door, !door.target),
      }));
    }
  }
  _doorCollider(door, on) {
    const P = this.game.physics;
    if (on && !door.collider) {
      const c = door.building.local.world(door.building.doors[0].local.x, 0.3 + door.h / 2, door.building.doors[0].local.z - 0.08);
      door.collider = P.addCollider({ type: 'box', position: c, size: new THREE.Vector3(door.w, door.h, 0.12), rotationY: door.yaw, surface: 'wood', tag: 'door' });
    } else if (!on && door.collider) { P.removeCollider(door.collider); door.collider = null; }
  }
  /** Opens or closes a door (Eli presses E; NPCs open them by walking up). */
  toggleDoor(door, open) {
    door.target = open ? 1 : 0; door.openT = 0;
    this._doorCollider(door, !open && !door.batwing);
    this.game.audio.play(open ? 'door_open' : 'door_close', { position: door.center });
  }
  _poseDoor(door) {
    const m = this.doorMesh;
    for (const lf of door.leaves) {
      const a = door.angle * TUNING.doorOpen * (door.batwing ? 0.75 : 1) * lf.sign * (door.swing || 1);
      _q.setFromAxisAngle(_up, door.yaw + (lf.sign < 0 ? Math.PI : 0) + a);
      const off = door.building.local.world(door.building.doors[0].local.x - door.w / 2 + lf.x, door.batwing ? 0.85 : 0.3, door.building.doors[0].local.z - 0.08, _p);
      _s.set(lf.w, door.batwing ? 1.25 : door.h, 1);
      _m.compose(off, _q, _s);
      m.setMatrixAt(lf.index, _m);
    }
    m.instanceMatrix.needsUpdate = true;
  }
  _doorsTick(dt) {
    if (!this.doorMesh) return;
    const g = this.game, npcs = g.get('npcs')?.list || [], pl = g.player.position;
    for (const door of this.doors) {
      // NPCs (and anyone through batwings) open them by walking up; they close again a few seconds later
      let near = false, side = 1;
      for (const n of npcs) if (!n.dead && !n.horse && n.position.distanceTo(door.center) < TUNING.doorAuto) { near = true; side = this._side(door, n.position); break; }
      if (door.batwing && pl.distanceTo(door.center) < TUNING.doorAuto) { near = true; side = this._side(door, pl); }
      if (near && !door.target) { door.swing = side; this.toggleDoor(door, true); }
      if (door.target && !near) { door.openT += dt; if (door.openT > (door.batwing ? 0.6 : TUNING.doorClose) && pl.distanceTo(door.center) > 1.4) this.toggleDoor(door, false); }
      else if (near) door.openT = 0;
      const prev = door.angle;
      door.angle += Math.sign(door.target - door.angle) * Math.min(Math.abs(door.target - door.angle), dt * TUNING.doorSpeed);
      if (door.angle !== prev) this._poseDoor(door);
    }
  }
  /** +1 when p is outside the door (the leaf swings inward), −1 inside. */
  _side(door, p) { const q = _v.copy(p).applyMatrix4(door.building.inv); return q.z > door.building.doors[0].local.z - 0.1 ? 1 : -1; }

  // ---------------------------------------------------------------- lights, smoke, keepers
  _makeLights() {
    const n = TUNING.lights[this.game.quality?.name] ?? 2;
    this.lights = [];
    for (let i = 0; i < n; i++) { const L2 = new THREE.PointLight(0xffb060, 0, TUNING.lightRange, 2); L2.castShadow = false; this.group.add(L2); this.lights.push(L2); }
  }
  _defineEffects() {
    const vfx = this.game.sys('vfx');
    if (!vfx.define) return;
    vfx.define('chimney_smoke', { parts: [
      { pool: 'alpha', rate: 2.2, prewarm: true, duration: Infinity, frame: 'smokeB', frames: 2, life: [6, 10], speed: [0.2, 0.5], spread: 0.25, vel: [0, 0.7, 0], size: [[0.35, 0.5], [1.8, 2.8]], spin: [-0.2, 0.2], color: 0xb8b2aa, alpha: [0.28, 0], fadeIn: 0.15, drag: 0.4, wind: 0.9, lit: true },
    ] });
    vfx.define('forge_sparks', { parts: [
      { pool: 'additive', rate: 5, duration: Infinity, frame: 'dot', life: [0.5, 1.2], speed: [0.6, 2], spread: 0.6, vel: [0, 1.2, 0], gravity: 1.2, stretch: true, size: 0.02, color: [0xffd080, 0xff6020], alpha: [1, 0], drag: 0.6, wind: 0.2 },
      { pool: 'alpha', rate: 0.8, duration: Infinity, frame: 'smokeC', life: [2, 3.5], speed: [0.2, 0.4], spread: 0.3, vel: [0, 0.6, 0], size: [[0.2, 0.3], [0.8, 1.2]], color: 0x6a625a, alpha: [0.2, 0], drag: 0.6, wind: 0.6, lit: true },
    ] });
  }
  /** Shopkeepers for every counter: at work by day, home by night (the bartender works late). */
  _spawnKeepers() {
    const g = this.game, npcs = g.get('npcs');
    if (!npcs || this._keepers) return;
    this._keepers = true;
    const shops = g.get('shops');
    for (const t of this.towns.values()) {
      const homes = t.spots.homes;
      let i = 0;
      for (const [bid, w] of Object.entries(t.spots.work)) {
        const b = t.buildings.find((x) => x.id === bid), shopId = b?.spec.shop, def = shops?.shopDef?.(shopId);
        if (!def || def.keeper === false || bid === 'sheriff') continue;
        const home = homes.length ? homes[i++ % homes.length] : { pos: t.center };
        const [from, to] = def.hours || [7, 20];
        const n = npcs.spawn({
          id: `keeper:${shopId}`, name: def.keeperName, role: def.keeperRole || 'townsman', faction: 'civilian', persistent: true, wander: false,
          position: { x: w.keeper.x, z: w.keeper.z }, home: [w.keeper.x, w.keeper.z], yaw: w.yaw, canSurrender: true, aggression: 0.3,
          schedule: [{ from, to, at: [w.keeper.x, w.keeper.z], anim: 'stand', yaw: w.yaw }, { from: to, to: from, at: [home.pos.x, home.pos.z], anim: null }],
        });
        if (n) n.shop = shopId;
      }
    }
  }

  _refreshPosters() {
    const law = this.game.sys('law'), b = law.totalBounty?.() || 0;
    const list = b > 0 ? [{ name: 'Eli Rourke', crime: 'Crimes in Ashwater County', alive: Math.round(b * 1.5), dead: Math.round(b), seed: 7 }, ...WANTED] : WANTED;
    this.posters.redraw(list.slice(0, 8));
  }

  _registerGraph(t) {
    const npcs = this.game.get('npcs');
    if (!npcs?.registerGraph) return;
    const G = new NavGraph(t.id), street = t.spots.street.map((p) => G.add(p.x, p.z, 'street'));
    for (let i = 0; i < street.length - 1; i++) G.link(street[i], street[i + 1]);
    if (t.id !== 'copperbell') for (let i = 0; i < street.length; i++) G.link(street[i], street[(i + 1) % street.length]);
    const nearestStreet = (p) => street.reduce((best, id) => (Math.hypot(G.nodes[id].x - p.x, G.nodes[id].z - p.z) < Math.hypot(G.nodes[best].x - p.x, G.nodes[best].z - p.z) ? id : best), street[0]);
    for (const door of this.doors.filter((d) => d.town === t)) {
      const o = G.add(door.outside.x, door.outside.z, 'door'), i = G.add(door.inside.x, door.inside.z, 'inside');
      G.link(nearestStreet(door.outside), o); G.link(o, i);
      for (const [id, w] of Object.entries(t.spots.work)) if (id === door.building.id) { const k = G.add(w.keeper.x, w.keeper.z, 'keeper'); G.link(i, k); }
      for (const s of t.spots.seats.filter((s) => s.building === door.building.id)) { const k = G.add(s.pos.x, s.pos.z, 'seat'); G.link(i, k); }
    }
    for (const h of t.spots.homes) { const k = G.add(h.pos.x, h.pos.z, 'home'); G.link(nearestStreet(h.pos), k); }
    for (const [id, w] of Object.entries(t.spots.work)) if (!this.doors.some((d) => d.building.id === id && d.town === t)) { const k = G.add(w.keeper.x, w.keeper.z, 'keeper'); G.link(nearestStreet(w.keeper), k); }
    npcs.registerGraph(G);
    t.graph = G;
  }

  // ---------------------------------------------------------------- per frame
  update(dt, rawDt) {
    const g = this.game;
    if (!this.towns.size) return;
    this._doorsTick(dt);
    // dusk: lanterns and windows light up
    const sky = g.sys('sky'), day = typeof sky.daylight === 'number' ? sky.daylight : sky.isNight?.() ? 0 : 1;
    const lit = day < TUNING.duskDaylight;
    const k = Math.max(0, Math.min(1, (TUNING.duskDaylight - day) / 0.2));
    this.kit.materials.glass.emissiveIntensity = TUNING.windowGlow * k;
    this.kit.materials.lamp.emissiveIntensity = 0.15 + TUNING.lampGlow * k;
    if (lit !== this.lit) this._setLit(lit);
    // effects near the camera; interiors only when close
    const cam = g.camera.position;
    for (const t of this.towns.values()) {
      const near = cam.distanceTo(t.center) < TUNING.interiorsDist;
      if (t.interiors) t.interiors.visible = near;
      if (near !== t._fx) { t._fx = near; this._townFx(t, near); }
    }
    if ((this._lightT -= rawDt) <= 0) { this._lightT = TUNING.lightRefresh; this._assignLights(lit); }
    if ((this._zoneT -= rawDt) <= 0) { this._zoneT = TUNING.zoneEvery; this._zoneTick(); }
  }
  _setLit(lit) {
    this.lit = lit;
    const vfx = this.game.sys('vfx');
    for (const l of this.lamps) {
      if (l.interior) { if (!l.glow) l.glow = vfx.spawn('lamp_glow', { position: l.pos, scale: 0.7, flicker: 0.12, intensity: 1.2 }); continue; }
      if (lit && !l.glow) l.glow = vfx.spawn('lamp_glow', { position: l.pos, scale: 1.0, flicker: 0.15 });
      else if (!lit && l.glow) { l.glow.stop(); l.glow = null; }
    }
  }
  _townFx(t, on) {
    const vfx = this.game.sys('vfx');
    if (!on) { for (const h of t.fx || []) h.stop(); t.fx = []; return; }
    t.fx = [];
    for (const c of t.chimneys || []) t.fx.push(vfx.spawn(c.forge ? 'forge_sparks' : 'chimney_smoke', { position: c.pos }));
    for (const f of t.forges || []) if (f) { t.fx.push(vfx.spawn('forge_sparks', { position: f })); t.fx.push(vfx.spawn('lamp_glow', { position: f, color: 0xff5a20, scale: 1.4, flicker: 0.35, intensity: 2.2 })); }
    for (const d of t.dust || []) t.fx.push(vfx.spawn('dust_motes', { position: d }));
  }
  /** The few real point lights go to the lit lamps nearest the camera (interior lamps count day and night). */
  _assignLights(lit) {
    if (!this.lights.length) return;
    const cam = this.game.camera.position, cand = [];
    for (const l of this.lamps) { if (!lit && !l.interior) continue; const d = l.pos.distanceTo(cam); if (d < 45) cand.push([d, l]); }
    cand.sort((a, b) => a[0] - b[0]);
    this.lights.forEach((L2, i) => {
      const c = cand[i];
      if (c) { L2.position.copy(c[1].pos); L2.position.y -= 0.15; L2.intensity = TUNING.lightIntensity * (c[1].interior ? 0.8 : 1); }
      else L2.intensity = 0;
    });
  }
  _zoneTick() {
    const g = this.game, z = this.zoneAt(g.player.position), key = z ? (z.building && z.interior ? `${z.town}/${z.building}` : z.town) : null;
    if (key === this._zoneKey) return;
    const prev = this._zoneKey;
    this._zoneKey = key; this.zone = z;
    if (prev) g.events.emit(EVENTS.ZONE_EXITED, { zone: prev });
    if (key) g.events.emit(EVENTS.ZONE_ENTERED, { zone: key, info: z });
    g.audio.setReverb?.(z?.interior ? 'interior' : 'outdoor');
    g.audio.setMusicMood?.(z?.interior && z.building === 'saloon' ? 'saloon' : z ? 'town' : 'explore');
    if (z && !prev?.startsWith(z.town)) g.ui.notify(z.name, { duration: 2.5 });
  }

  serialize() { return { doors: this.doors.map((d) => (d.target ? 1 : 0)) }; }
  deserialize(d) { if (Array.isArray(d?.doors)) d.doors.forEach((v, i) => { const door = this.doors[i]; if (door && !!v !== !!door.target) this.toggleDoor(door, !!v); }); }
  dispose() {
    for (const t of this.towns.values()) { for (const c of t.colliders) this.game.physics.removeCollider(c); for (const h of t.fx || []) h.stop(); }
    for (const d of this.doors) this._doorCollider(d, false);
    for (const it of this.interactions) this.game.interact.unregister(it);
    this.group?.removeFromParent(); this.kit?.dispose();
  }
}

const _v = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
/** World direction a building's front faces. */
function _dirOf(info) { return new THREE.Vector3(Math.sin(info.spec.yaw), 0, Math.cos(info.spec.yaw)); }
void frame;

export { TownSystem };
