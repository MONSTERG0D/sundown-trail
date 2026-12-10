/**
 * Part 23d: the Long Rain. These are systems taken from the FLOODGAME design (its GDD: weather that changes the map,
 * an engineer who repairs and reinforces, an economy that falls back to barter, a mount whose trust decides whether
 * it comes through a flood), set in 1899 Ashwater County:
 *
 * - Every couple of weeks a Long Rain comes. The day before, the Courier and the wire warn of it, and Kettle & Sons
 *   stocks sandbags.
 * - For two days it pours. Three roads wash out where water crosses them: the Saltmesa ford, the ranch road bridge and
 *   the Dry Creek wash on the Fort Granger road. A torn bank, flood drift and a barrier block the road, and the
 *   stagecoach waits at the edge.
 * - Reinforce: sandbag the ranch house and barn doors before it comes (three bags a door), or the barn floods and the
 *   ranch earns nothing for two days.
 * - Repair: once the rain stops the county leaves lumber at each washout. Mend it yourself for $5 and some honor, and
 *   the road opens again.
 * - Barter: with the ford out, Saltmesa gets no freight and no change, so its shops take goods, not paper money,
 *   until the ford is mended.
 * - Trust: in the storm a horse with a weak bond won't come to the whistle, a middling one comes slowly, and a
 *   trusting one comes as always.
 */
import * as THREE from 'three';
import { System } from '../core/System.js';
import { WORLD } from '../data/world.js';
import { ITEMS } from '../data/items.js';
import { sampleCatmullRom, nearestSample } from './terrain/Splines.js';
import { propPiece } from './PropKit.js';

export const TUNING = {
  enabled: true,
  firstDay: 6, every: [10, 15], warnDays: 1, rainDays: 2,
  repairPay: 5, repairHonor: 2, repairSeconds: 5,
  bagsPerDoor: 3,
  floodIdleDays: 2,
  horse: { refuseBelow: 2, slowBelow: 3, slowSeconds: 5 },
  barter: { premium: 1.15, value: 0.8, takes: ['pelt', 'material', 'valuable', 'food'], shops: ['sm_store', 'sm_butcher', 'sm_stable', 'sm_cantina'], site: 'ford' },
  sites: [
    { id: 'ford', road: 'saltmesaRoad', near: [-76, 330], shift: -16, name: 'the Saltmesa ford', debris: 'debris_logs' },
    { id: 'bridge', road: 'ranchRoad', near: [-16, -30], shift: 22, name: 'the ranch road bridge', debris: 'debris_planks' },
    { id: 'wash', road: 'fortGranger', near: [530, 10], shift: 0, name: 'the Dry Creek wash', debris: 'debris_logs' },
  ],
  block: { across: 9, depth: 3, height: 1.6, stopAhead: 60, stopGap: 8 },
};
export const PHASES = ['calm', 'warning', 'rain', 'after'];

/** Where each washout sits: the road sample nearest the named point, shifted along the road; dir is the road's way. */
export function siteFrames(roads = WORLD.roads, sites = TUNING.sites, wet = null) {
  const out = [];
  for (const s of sites) {
    const r = roads.find((x) => x.id === s.road); if (!r) continue;
    const smp = sampleCatmullRom(r.points, 2), n = smp.xs.length;
    const i0 = nearestSample(smp.xs, smp.zs, s.near[0], s.near[1]);
    let i = Math.max(1, Math.min(n - 2, i0 + Math.round(s.shift / 2)));
    // on dry road: step on away from the crossing while the point is in the water or on the bridge (wet(x, z) says)
    const step = s.shift < 0 ? -1 : 1;
    for (let k = 0; wet && k < 40 && i > 1 && i < n - 2 && wet(smp.xs[i], smp.zs[i]); k++) i += step;
    if (wet) i = Math.max(1, Math.min(n - 2, i + step * 2)); // and a few metres more, onto the bank
    const dx = smp.xs[i + 1] - smp.xs[i - 1], dz = smp.zs[i + 1] - smp.zs[i - 1], L = Math.hypot(dx, dz) || 1;
    out.push({ ...s, x: smp.xs[i], z: smp.zs[i], dir: [dx / L, dz / L] });
  }
  return out;
}
/** Goods that pay a barter price (most valuable first is wasteful: smallest bundle that covers it). Pure, for tests. */
export function barterBundle(have, cost, value = (id) => (ITEMS[id]?.basePrice || 0) * TUNING.barter.value, takes = TUNING.barter.takes) {
  const need = cost * TUNING.barter.premium;
  const pool = Object.entries(have).filter(([id, q]) => q > 0 && takes.includes(ITEMS[id]?.category) && value(id) > 0).map(([id, q]) => ({ id, q, v: value(id) }));
  const one = pool.filter((p) => p.v >= need).sort((a, b) => a.v - b.v)[0];
  if (one) return { items: { [one.id]: 1 }, value: one.v };
  const items = {}; let sum = 0;
  for (const p of pool.sort((a, b) => b.v - a.v)) {
    while (p.q > 0 && sum < need) { items[p.id] = (items[p.id] || 0) + 1; sum += p.v; p.q--; }
    if (sum >= need) break;
  }
  return sum >= need ? { items, value: sum } : null;
}

export default class LongRain extends System {
  constructor(game) {
    super(game);
    this.phase = 'calm'; this.since = 0; this.next = TUNING.firstDay; this.count = 0;
    this.sites = []; this.open = {}; this.bagged = {}; this.floodDays = 0; this._t = 0; this._bagHandles = [];
    this.stats = { rains: 0, mended: 0, bagged: 0, bartered: 0 };
  }
  async init() {
    const T = this.game.sys('terrain');
    const wet = T?.isWater ? (x, z) => T.isWater(x, z) || (T.getWaterDepth?.(x, z) ?? 0) > 0.05 || !!T.getRoadInfo?.(x, z)?.bridge : null;
    try { this.sites = siteFrames(WORLD.roads, TUNING.sites, wet); } catch (err) { console.warn('[longrain] no washout sites', err); this.sites = []; }
    for (const s of this.sites) this.open[s.id] = true;
    this.game.debug?.addTuning('Long Rain', TUNING);
    this.game.events.on('ranch:morning', () => { if (this.floodDays > 0) this.floodDays--; });
  }
  get day() { const sky = this.game.sys('sky'); return (sky?.day || 1) + (sky?.timeOfDay ?? 12) / 24; }
  get active() { return this.phase === 'rain' || this.phase === 'after'; }
  /** Washouts not yet mended (the stagecoach and the barrier read these). */
  get blocks() { return this.sites.filter((s) => !this.open[s.id]); }
  /** Is a point within r metres of an unmended washout? */
  blocked(x, z, r = 12) { return this.blocks.some((s) => Math.hypot(s.x - x, s.z - z) < r); }

  // ---------------------------------------------------------------- the cycle
  update(dt) {
    if (!TUNING.enabled || (this._t -= dt) > 0) return;
    this._t = 1;
    const g = this.game, d = this.day, w = g.sys('weather');
    if (this.phase === 'calm' && d >= this.next) this._enter('warning');
    else if (this.phase === 'warning' && d >= this.since + TUNING.warnDays) this._enter('rain');
    else if (this.phase === 'rain') {
      if (d >= this.since + TUNING.rainDays) this._enter('after');
      else if (w && !['rain', 'storm'].includes(w.current)) w.set?.(Math.random() < 0.4 ? 'storm' : 'rain', 30);
    } else if (this.phase === 'after' && this.blocks.length === 0) this._enter('calm');
  }
  /** Moves the Long Rain on (also the debug/test entry point: longrain.start() brings the next one now). */
  _enter(phase) {
    const g = this.game, ui = g.ui, w = g.sys('weather'), d = this.day;
    this.phase = phase; this.since = d;
    if (phase === 'warning') {
      w?.set?.('cloudy', 60);
      ui.notify('A wire from Greywind: RIVER RISING STOP RAIN COMING BEHIND IT STOP. Kettle & Sons is selling sandbags.', { duration: 6 });
      this._ranchSpots();
    } else if (phase === 'rain') {
      this.stats.rains++; this.count++;
      w?.set?.('storm', 30); w?.strike?.();
      for (const s of this.sites) { this.open[s.id] = false; this._washOut(s); }
      ui.notify(`The Long Rain. Water is over ${this.sites.map((s) => s.name).join(', ')}.`, { duration: 6 });
      this._ranchSpots();
    } else if (phase === 'after') {
      w?.set?.('cloudy', 40);
      const ranch = g.get('ranch'), house = (ranch?.level?.('house') ?? 0) > 0;
      if (house && !(this.bagged.door && this.bagged.barn)) { this.floodDays = TUNING.floodIdleDays; ui.notify('Water got into the ranch. The hands will be mucking out the barn for a couple of days: no ranch income till then.', { duration: 6 }); }
      else if (house) ui.notify('The sandbags held. The ranch came through dry.', { duration: 4 });
      for (const s of this.sites) if (!this.open[s.id]) this._lumber(s);
      ui.notify(`The rain has stopped. The county will pay $${TUNING.repairPay} for each washed-out road somebody mends.`, { duration: 6 });
      this._ranchSpots();
    } else if (phase === 'calm') {
      const [a, b] = TUNING.every; this.next = Math.floor(d) + a + Math.floor(Math.random() * (b - a + 1));
      this.bagged = {}; this._clearBags(); this._ranchSpots();
    }
    g.events.emit('longrain:phase', { phase });
  }
  /** Brings the next Long Rain now (debug panel, test pages). */
  start(phase = 'rain') { if (this.phase === 'calm') this._enter('warning'); if (phase !== 'warning') this._enter('rain'); return this.phase; }

  // ---------------------------------------------------------------- washouts
  _ground(x, z) { return this.game.sys('terrain')?.getHeightAt?.(x, z) ?? 0; }
  _place(obj, x, z, yaw) { obj.position.set(x, this._ground(x, z), z); obj.rotation.y = yaw; this.game.scene.add(obj); return obj; }
  _washOut(s) {
    const g = this.game, B = TUNING.block, [dx, dz] = s.dir, px = -dz, pz = dx, across = Math.atan2(-pz, px);
    s.objs = [];
    const bank = propPiece('washout') || fallbackBank(); s.objs.push(this._place(bank, s.x, s.z, across));
    const drift = propPiece(s.debris) || fallbackDrift(); s.objs.push(this._place(drift, s.x - dx * 3.5, s.z - dz * 3.5, across + 0.4));
    s.col = g.physics.addCollider({ type: 'box', position: new THREE.Vector3(s.x, this._ground(s.x, s.z) + B.height / 2, s.z), size: new THREE.Vector3(B.across, B.height, B.depth), rotationY: across, surface: 'dirt', tag: 'washout' });
    g.get('map')?.addMarker?.(`washout:${s.id}`, { x: s.x, z: s.z, label: `Washed out: ${s.name}`, color: '#6b4a2e' });
  }
  _lumber(s) {
    const g = this.game, [dx, dz] = s.dir, px = -dz, pz = dx, x = s.x + px * 6.5, z = s.z + pz * 6.5;
    const stack = propPiece('lumber_stack') || fallbackLumber(); (s.objs ||= []).push(this._place(stack, x, z, Math.atan2(dx, dz)));
    s.handle = g.interact?.register?.({ position: new THREE.Vector3(x, this._ground(x, z) + 0.6, z), radius: 3.2, priority: 0.6, label: `Mend the road at ${s.name} ($${TUNING.repairPay} from the county)`, onInteract: () => this.mend(s.id), condition: () => !this.open[s.id] && !this._mending });
  }
  /** Eli mends a washout: a few seconds of sawing and hammering, then the road opens. */
  mend(id) {
    const g = this.game, s = this.sites.find((x) => x.id === id);
    if (!s || this.open[id] || this._mending || g.player.state !== 'onFoot') return false;
    this._mending = true;
    g.player.playAction?.('cook', { seconds: TUNING.repairSeconds });
    g.audio?.play?.('saw_wood', { position: g.player.position });
    const knocks = [900, 1700, 2500, 3300].map((ms) => setTimeout(() => g.audio?.play?.('hammer_nail', { position: g.player.position }), ms));
    setTimeout(() => {
      knocks.forEach(clearTimeout); this._mending = false; this.open[id] = true; this.stats.mended++;
      for (const o of s.objs || []) o.removeFromParent(); s.objs = [];
      if (s.col) { g.physics.removeCollider(s.col); s.col = null; }
      if (s.handle) { g.interact?.unregister?.(s.handle); s.handle = null; }
      g.get('map')?.removeMarker?.(`washout:${s.id}`);
      g.sys('wallet')?.add?.(TUNING.repairPay, 'road repair'); g.get('honor')?.change?.(TUNING.repairHonor, 'mended a washed-out road');
      g.ui.notify(`The road at ${s.name} is open again. The county pays $${TUNING.repairPay}.`, { duration: 4 });
    }, TUNING.repairSeconds * 1000);
    return true;
  }

  // ---------------------------------------------------------------- the ranch: sandbags
  _ranchSpots() {
    const g = this.game, ranch = g.get('ranch');
    for (const h of this._bagHandles) g.interact?.unregister?.(h);
    this._bagHandles = [];
    if (!ranch?.spot || !(this.phase === 'warning' || this.phase === 'rain')) return;
    for (const [key, label] of [['door', 'the house door'], ['barn', 'the barn door']]) {
      const p = ranch.spot(key); if (!p || this.bagged[key]) continue;
      const h = g.interact?.register?.({ position: new THREE.Vector3(p.x, p.y ?? this._ground(p.x, p.z), p.z), radius: 2.2, priority: 0.55, label: `Sandbag ${label} (${TUNING.bagsPerDoor} sandbags)`, onInteract: () => this.sandbag(key), condition: () => !this.bagged[key] });
      if (h) this._bagHandles.push(h);
    }
  }
  /** Lays a sandbag wall across a ranch door ('door' or 'barn'). */
  sandbag(key) {
    const g = this.game, inv = g.sys('inventory'), ranch = g.get('ranch'), p = ranch?.spot?.(key);
    if (!p || this.bagged[key]) return false;
    if (!inv?.has?.('sandbag', TUNING.bagsPerDoor)) { g.ui.notify(`You need ${TUNING.bagsPerDoor} sandbags. Kettle & Sons sells them.`); return false; }
    inv.remove('sandbag', TUNING.bagsPerDoor);
    const c = ranch.center || { x: p.x, z: p.z + 1 }, yaw = Math.atan2(p.x - c.x, p.z - c.z) + Math.PI / 2;
    const wall = propPiece('sandbag_wall') || fallbackBags(); this._place(wall, p.x, p.z, yaw); wall.userData.longrainBags = true;
    (this._bags ||= []).push(wall);
    g.player.playAction?.('cook', { seconds: 2 });
    this.bagged[key] = true; this.stats.bagged++;
    g.ui.notify(key === 'door' ? 'Sandbags across the house door.' : 'Sandbags across the barn door.', { duration: 2.5 });
    this._ranchSpots();
    return true;
  }
  _clearBags() { for (const w of this._bags || []) w.removeFromParent(); this._bags = []; }
  /** No ranch income while the barn is drying out (Ranch._morning asks). */
  ranchFlooded() { return this.floodDays > 0; }

  // ---------------------------------------------------------------- barter
  /** Does this shop want goods instead of money right now? */
  barterAt(shopId) { return TUNING.enabled && TUNING.barter.shops.includes(shopId) && this.active && !this.open[TUNING.barter.site]; }
  /** Pays `cost` in goods from the satchel. Returns a description of what went, or null if Eli hasn't enough. */
  barter(cost) {
    const inv = this.game.sys('inventory'), have = {};
    for (const [id, q] of inv?.items || []) have[id] = q;
    const b = barterBundle(have, cost); if (!b) return null;
    for (const [id, q] of Object.entries(b.items)) inv.remove(id, q);
    this.stats.bartered++;
    return Object.entries(b.items).map(([id, q]) => `${q > 1 ? `${q} × ` : ''}${ITEMS[id]?.name || id}`).join(', ');
  }

  // ---------------------------------------------------------------- the horse in a storm
  /** The whistle in the rain: null when the horse comes, or what happens instead. */
  horseAnswer(horse) {
    if (this.phase !== 'rain' || !horse) return null;
    const lvl = horse.bond?.level ?? 1, H = TUNING.horse;
    if (lvl < H.refuseBelow) return { refuse: true, text: `${horse.name || 'Your horse'} won't come. The storm has her spooked. You'll have to go and fetch her.` };
    if (lvl < H.slowBelow) return { delay: H.slowSeconds, text: `${horse.name || 'Your horse'} hesitates at the thunder, then comes.` };
    return null;
  }

  // ---------------------------------------------------------------- saves
  serialize() { return { phase: this.phase, since: this.since, next: this.next, open: { ...this.open }, bagged: { ...this.bagged }, floodDays: this.floodDays, count: this.count, stats: this.stats }; }
  deserialize(d) {
    if (!d) return;
    this.next = d.next ?? this.next; this.floodDays = d.floodDays || 0; this.count = d.count || 0; if (d.stats) Object.assign(this.stats, d.stats);
    // restore the world as it was: washouts that weren't mended come back
    const phase = PHASES.includes(d.phase) ? d.phase : 'calm';
    this.phase = phase; this.since = d.since ?? this.day; this.bagged = { ...(d.bagged || {}) };
    for (const s of this.sites) {
      this.open[s.id] = d.open?.[s.id] ?? true;
      if (!this.open[s.id] && (phase === 'rain' || phase === 'after')) { this._washOut(s); if (phase === 'after') this._lumber(s); }
    }
    this._ranchSpots();
  }
  dispose() { for (const s of this.sites) { for (const o of s.objs || []) o.removeFromParent(); if (s.col) this.game.physics.removeCollider(s.col); } this._clearBags(); }
}

// ---------------------------------------------------------------- fallbacks without the prop kit
const _mat = (color, rough = 0.9) => new THREE.MeshStandardMaterial({ color, roughness: rough });
function fallbackBank() { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(4, 0.6, 1.4), _mat(0x4a3828, 0.55)); m.position.y = 0.2; g.add(m); return g; }
function fallbackDrift() { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 2.6, 8), _mat(0x5a4632)); m.rotation.z = Math.PI / 2; m.rotation.y = i * 0.7; m.position.y = 0.15 + i * 0.12; g.add(m); } return g; }
function fallbackLumber() { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 0.9), _mat(0x8a6a48)); m.position.y = 0.17; g.add(m); return g; }
function fallbackBags() { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(2, 0.4, 0.35), _mat(0xa08a62)); m.position.y = 0.2; g.add(m); return g; }
