import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import System from '../core/System.js';
import { WORLD } from '../data/world.js';
import { parseKit } from './BuildingKit.js';
import { applyBaked } from '../render/BakedMaps.js';

/**
 * Falkenrath (Part 26b): the castle town above the great falls. Count Otto von Falkenrath came west with Bavarian money
 * and Greywind silver and built what he remembered of home on the crag beside the falls; below his gate a town of
 * half-timbered houses grew round a fountain, and a suspension bridge crosses the gorge in front of the falls to the
 * Falcon's Lookout on the far rim.
 *
 * The parts are modelled in Blender (tools/blender/castle_kit.py → assets/buildings/castle.sdk, baked materials from
 * castle_materials.py). This system puts them together: the castle on the crag (four towers, the Falcon Tower, curtain
 * walls, the gatehouse facing the town, the keep over the cliff, the great hall, a well), the town on its plateau
 * (houses round the square and along the Greywind road, each with its own plaster and a slate or clay roof, the
 * fountain), the bridge (stone pylons, a deck of planks that sags a little, two main cables, hangers and back-stays),
 * cobbles in the yard, on the square and up to the gate, iron lamps that the town lighting lights at night, and
 * colliders so you can walk the yard, ride through the gate and cross the bridge. Everything is merged per material
 * into three clusters (castle, town, bridge), each a THREE.LOD (near model, lighter model further off).
 * API: castle (world centre), gate (where the gate opens), bridge { east, west, deckAt(t) }, houses, lamps, ready.
 */
export const TUNING = {
  enabled: true,
  lodDistance: { low: 0, medium: 130, high: 190 }, // where each cluster switches to its lighter model (Low: always the lighter one)
  shadows: true, sag: 1.6, cableDip: 1.3, paving: true, lamps: true, nightGlow: 0.55,
};
const URL_CASTLE = new URL('../../assets/buildings/castle.sdk', import.meta.url);
export const CASTLE_KIT = { loaded: false, pieces: new Map(), stats: { bytes: 0, ms: 0, pieces: 0 } };

/** Material key → [baked set or null, colour, roughness, metalness, metres per repeat, extra]. */
export const CASTLE_MATERIALS = {
  stone: ['castle_stone', 0xffffff, 1, 1, 2.4], stoneDark: ['castle_stone', 0x9a948a, 1, 1, 2.4],
  slate: ['slate_roof', 0xffffff, 1, 1, 2.0], clay: ['clay_tile', 0xffffff, 1, 1, 2.0],
  plasterWhite: ['plaster', 0xfbf6ea, 1, 1, 2.0], plasterCream: ['plaster', 0xf3e2b8, 1, 1, 2.0], plasterOchre: ['plaster', 0xe8c88e, 1, 1, 2.0],
  plasterRose: ['plaster', 0xeed2c6, 1, 1, 2.0], plasterSage: ['plaster', 0xdfe6d2, 1, 1, 2.0],
  timber: ['wood', 0x5a3f2c, 1, 1, 1.2], wood: ['wood', 0xb08a60, 1, 1, 1.2], iron: ['iron', 0xffffff, 1, 1, 0.6],
  gold: [null, 0xc9a23a, 0.35, 0.85, 1], glass: [null, 0x1b2730, 0.12, 0.5, 1, { emissive: 0xffa04a, emissiveIntensity: 0 }],
  flag: ['canvas', 0x9a1c24, 1, 1, 0.5], flagGold: ['canvas', 0xe0b84e, 1, 1, 0.5], flowers: [null, 0xc8303a, 0.7, 0, 1], leaf: [null, 0x4f7a2b, 0.75, 0, 1],
  water: [null, 0x6aa6ae, 0.06, 0.2, 1], bronze: [null, 0x587a66, 0.45, 0.7, 1], void: [null, 0x0c0c0c, 1, 0, 1],
  cobble: ['cobble', 0xffffff, 1, 1, 2.0],
};
/** Ground-floor footprints of the houses (the roofs overhang, the colliders don't). */
const FOOTPRINT = { house_a: [7.0, 8.0], house_b: [5.6, 8.0], house_c: [10.0, 7.5], house_d: [7.5, 7.5] };
const PLASTERS = ['plasterWhite', 'plasterCream', 'plasterOchre', 'plasterRose', 'plasterSage'];

/** Castle pieces, relative to the castle's centre (x east, z south); yaw turns a piece's front (+Z) toward (sin, cos). */
export function castleLayout() {
  const P = [], H = Math.PI / 2;
  const run = (x0, z0, x1, z1, yaw) => { // curtain wall from one tower to the next, in 8 m pieces stretched to fit
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 8)), seg = L / n;
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; P.push({ p: 'wall', x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, yaw, sx: seg / 8 }); }
  };
  P.push({ p: 'tower', x: -16, z: -13 }, { p: 'tower', x: 16, z: -13, yaw: 0.6 }, { p: 'tower', x: 16, z: 13, yaw: 1.4 }, { p: 'tower_slim', x: -16, z: 13, yaw: 2.2 });
  run(-12.6, -13, 12.6, -13, Math.PI); run(-13.0, 13, 12.6, 13, 0);
  run(-16, -9.6, -16, -6.6, -H); run(-16, 6.6, -16, 10.0, -H);
  run(16, -9.6, 16, -6.0, H); run(16, 6.0, 16, 9.6, H);
  P.push({ p: 'gatehouse', x: 16.5, z: 0, yaw: H }, { p: 'keep', x: -9.5, z: 0, yaw: H }, { p: 'hall', x: 5, z: -7.6, yaw: 0 }, { p: 'well', x: 6, z: 5, yaw: 0.3 });
  return P;
}

/** Town pieces in world coordinates. */
export function townLayout() {
  const H = Math.PI / 2;
  return [
    { p: 'fountain', x: 250, z: -656, yaw: 0.25 },
    { p: 'house_a', x: 240, z: -671, yaw: 0, roof: 'slate', plaster: 0 },
    { p: 'house_d', x: 250.5, z: -670.5, yaw: 0, roof: 'clay', plaster: 2 },
    { p: 'house_b', x: 259.5, z: -671, yaw: 0, roof: 'slate', plaster: 3 },
    { p: 'house_b', x: 233, z: -663.5, yaw: H, roof: 'clay', plaster: 1 },
    { p: 'house_a', x: 238.5, z: -638, yaw: Math.PI, roof: 'clay', plaster: 4 },
    { p: 'house_c', x: 252, z: -637.5, yaw: Math.PI, roof: 'slate', plaster: 1 },
    { p: 'house_a', x: 284, z: -650, yaw: -H, roof: 'slate', plaster: 2 },
    { p: 'house_d', x: 294, z: -663, yaw: -H, roof: 'slate', plaster: 0 },
    { p: 'house_b', x: 302, z: -678, yaw: -H - 0.25, roof: 'clay', plaster: 4 },
    { p: 'house_a', x: 270, z: -683, yaw: H + 0.3, roof: 'clay', plaster: 3 },
    { p: 'house_c', x: 262, z: -694, yaw: 0.55, roof: 'slate', plaster: 0 },
  ];
}

/** Loads the castle kit once (Game.initModules runs this through the system's init). */
export async function preloadCastleKit() {
  if (CASTLE_KIT.loaded || !TUNING.enabled || typeof fetch !== 'function') return CASTLE_KIT;
  const t0 = performance.now();
  try {
    const res = await fetch(URL_CASTLE);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer(), k = parseKit(buf);
    CASTLE_KIT.pieces = k.pieces; CASTLE_KIT.loaded = true;
    CASTLE_KIT.stats = { bytes: buf.byteLength, ms: Math.round(performance.now() - t0), pieces: k.pieces.size };
  } catch (err) { console.info('[castle] no castle kit; Falkenrath stays an empty crag', err?.message || err); }
  return CASTLE_KIT;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

export default class CastleTown extends System {
  constructor(game) {
    super(game);
    this.ready = false; this.colliders = []; this.lamps = []; this.houses = []; this.stats = { tris: 0, meshes: 0, colliders: 0 };
  }

  async init() {
    const g = this.game, T = g.get('terrain'), L = WORLD.locations;
    if (!TUNING.enabled || !T?.data || !L.castle) { this.skipped = !TUNING.enabled ? 'disabled' : !T?.data ? 'no terrain' : 'no castle in the world'; console.info(`[castle] skipped: ${this.skipped}`); return; }
    await preloadCastleKit();
    if (!CASTLE_KIT.loaded) { this.skipped = 'no kit'; return; }
    this.terrain = T; this.mats = this._materials();
    this.group = new THREE.Group(); this.group.name = 'Castle town';
    const C = L.castle, y0 = T.getHeightAt(C.x, C.z);
    this.castle = new THREE.Vector3(C.x, y0, C.z);
    this.gate = new THREE.Vector3(C.x + 23.5, y0, C.z);
    const tier = g.quality?.name || 'medium', far = TUNING.lodDistance[tier] ?? 130;
    // the castle
    const ca = this._cluster('Falkenrath Castle', this.castle);
    for (const it of castleLayout()) this._place(ca, it.p, C.x + it.x, C.z + it.z, it.yaw || 0, { sx: it.sx, y: y0 });
    // the town
    const tc = L.castleTown, ty = T.getHeightAt(tc.x, tc.z), to = this._cluster('Falkenrath', new THREE.Vector3(tc.x, ty, tc.z));
    for (const it of townLayout()) {
      const roof = it.roof === 'clay' ? 'clay' : 'slate', plaster = PLASTERS[(it.plaster ?? 0) % PLASTERS.length];
      const y = T.getHeightAt(it.x, it.z), info = this._place(to, it.p, it.x, it.z, it.yaw || 0, { y, swap: { roof, plaster, glass: 'glass' } });
      if (it.p.startsWith('house')) this.houses.push(info);
    }
    // the bridge and the lookout
    const br = this._cluster('Falkenrath bridge', new THREE.Vector3((C.x + L.falconLookout.x) / 2, y0, C.z + 25));
    this._bridge(br);
    // cobbles and lamps
    if (TUNING.paving) this._paving(ca, to);
    if (TUNING.lamps) this._lampPosts(to, br);
    for (const cl of [ca, to, br]) this.group.add(this._finish(cl, far));
    g.scene.add(this.group);
    // the town's lamps join the town lighting (glow, the few real point lights, on at dusk)
    const towns = g.get('towns');
    if (towns?.lamps) for (const p of this.lamps) towns.lamps.push({ pos: p, town: null, interior: false, post: true });
    this.ready = true;
    this.stats.colliders = this.colliders.length;
    console.info(`[castle] Falkenrath: ${CASTLE_KIT.stats.pieces} parts (${(CASTLE_KIT.stats.bytes / 1048576).toFixed(1)} MB, ${CASTLE_KIT.stats.ms} ms), ${this.houses.length} houses, ${Math.round(this.stats.tris / 1000)}k triangles in ${this.stats.meshes} meshes, ${this.colliders.length} colliders, ${this.lamps.length} lamps`);
    g.debug?.addTuning('Castle town', TUNING);
  }

  update() {
    if (!this.ready) return;
    const sky = this.game.get('sky'), k = (sky ? Math.max(sky.night || 0, 1 - Math.min(1, (sky.daylight ?? 1) * 1.6)) : 0) * TUNING.nightGlow; // windows glow from dusk
    if (Math.abs(k - (this._glow ?? -1)) > 0.01) { this._glow = k; this.mats.glass.emissiveIntensity = k; }
  }

  // ---------------------------------------------------------------- building
  _materials() {
    const out = {};
    for (const [key, [baked, color, rough, metal, metres, extra]] of Object.entries(CASTLE_MATERIALS)) {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(extra || {}) });
      if (baked && applyBaked(m, baked)) { m.color.set(color); m.userData.metres = metres; }
      else { m.userData.metres = 1; if (baked) { m.metalness = 0; m.roughness = 0.88; } }
      if (key === 'cobble') { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.roughnessMap = null; m.roughness = 0.92; m.metalness = 0; } // matte: the baked puddles read as water from afar
      m.name = `castle ${key}`;
      out[key] = m;
    }
    return out;
  }
  _cluster(name, centre) { return { name, centre, lists: [new Map(), new Map()] }; }
  _add(cl, li, key, geo) { const L = cl.lists[li]; if (!L.has(key)) L.set(key, []); L.get(key).push(geo); }
  /** Places a kit piece: both levels of detail into the cluster, merged later; its collider into the physics. */
  _place(cl, name, x, z, yaw, { sx = 1, y = null, swap = null } = {}) {
    const P = CASTLE_KIT.pieces.get(name); if (!P) return null;
    const by = y ?? this.terrain.getHeightAt(x, z);
    _m.compose(_p.set(x - cl.centre.x, by - cl.centre.y, z - cl.centre.z), _q.setFromAxisAngle(_up, yaw), _s.set(sx, 1, 1));
    P.lods.forEach((groups, li) => {
      if (li > 1) return;
      for (const G of groups) {
        const key = swap?.[G.mat] || (G.mat === 'roof' ? 'slate' : G.mat === 'plaster' ? 'plasterWhite' : G.mat);
        const mat = this.mats[key] || this.mats.stone, metres = mat.userData.metres || 1;
        const geo = G.geometry.clone();
        if (metres !== 1) { const uv = geo.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / metres, uv.getY(i) / metres); }
        geo.applyMatrix4(_m);
        this._add(cl, li, key, geo);
      }
    });
    const info = { name, x, y: by, z, yaw };
    this._collide(name, P, x, by, z, yaw, sx);
    return info;
  }
  _box(x, y, z, w, h, d, yaw, surface = 'stone', tag = 'castle') {
    this.colliders.push(this.game.physics.addCollider({ type: 'box', position: new THREE.Vector3(x, y, z), size: new THREE.Vector3(w, h, d), rotationY: yaw, surface, tag }));
  }
  _cyl(x, y, z, r, h, surface = 'stone') {
    this.colliders.push(this.game.physics.addCollider({ type: 'cylinder', position: new THREE.Vector3(x, y, z), radius: r, height: h, surface, tag: 'castle' }));
  }
  /** World point of a piece-local offset. */
  _local(x, z, yaw, lx, lz) { const c = Math.cos(yaw), s = Math.sin(yaw); return [x + lx * c + lz * s, z - lx * s + lz * c]; }
  _collide(name, P, x, y, z, yaw, sx) {
    const ph = this.game.physics; if (!ph) return;
    const meta = P.meta || {}, b = P.bounds?.[0] || [-1, 0, -1, 1, 4, 1];
    if (meta.collider === 'cylinder') { this._cyl(x, y - 1, z, meta.radius, meta.height + 1); return; }
    if (name === 'wall') { const [cx, cz] = this._local(x, z, yaw, 0, 0.2); this._box(cx, y + 5, cz, 8 * sx, 12, 3.2, yaw); return; }
    if (name === 'gatehouse') {
      for (const s of [-1, 1]) {
        const [bx, bz] = this._local(x, z, yaw, s * 4.1, 0); this._box(bx, y + 6.5, bz, 3.8, 15, 9, yaw);
        const [tx, tz] = this._local(x, z, yaw, s * 5.0, 3.9); this._cyl(tx, y - 1, tz, 3.3, 16);
      }
      const [ox, oz] = this._local(x, z, yaw, 0, 0); this._box(ox, y + 9.3, oz, 4.4, 7.4, 9, yaw); // over the passage: above any rider's head
      return;
    }
    if (FOOTPRINT[name]) { const [w, d] = FOOTPRINT[name]; this._box(x, y + 4, z, w, 10, d, yaw, 'stone', 'house'); return; }
    if (meta.collider === 'box') {
      const w = (b[3] - b[0]) * sx, d = b[5] - b[2], cxl = (b[0] + b[3]) / 2 * sx, czl = (b[2] + b[5]) / 2, top = Math.min(b[4], 30);
      const [cx, cz] = this._local(x, z, yaw, cxl, czl);
      this._box(cx, y + top / 2 - 0.5, cz, w, top + 1, d, yaw);
    }
  }

  // ---------------------------------------------------------------- the bridge
  /** The suspension bridge from the castle's south terrace across the gorge to the Falcon's Lookout. */
  _bridge(cl) {
    const T = this.terrain, Lk = WORLD.locations.falconLookout;
    const E = new THREE.Vector3(193, 0, -629), W = new THREE.Vector3(Lk.x + 6, 0, Lk.z - 0.5);
    E.y = T.getHeightAt(E.x, E.z); W.y = T.getHeightAt(W.x, W.z);
    const u = new THREE.Vector3().subVectors(W, E).setY(0), span = u.length(); u.normalize();
    const v = new THREE.Vector3(-u.z, 0, u.x), yaw = Math.atan2(-u.z, u.x), sag = TUNING.sag;
    const deckAt = (t) => E.y + (W.y - E.y) * t - sag * 4 * t * (1 - t);
    this.bridge = { east: E.clone(), west: W.clone(), span, yaw, deckAt, dir: u.clone() };
    // pylons
    this._place(cl, 'pylon', E.x, E.z, yaw, { y: E.y });
    this._place(cl, 'pylon', W.x, W.z, yaw, { y: W.y });
    for (const P of [E, W]) for (const s of [-1, 1]) this._box(P.x + v.x * s * 2.75, P.y + 6, P.z + v.z * s * 2.75, 1.9, 12, 1.9, yaw);
    // the deck: the main span, plus short approaches onto the crag and the lookout
    const segs = [], n = Math.ceil(span / 3), seg = span / n;
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; segs.push({ t, x: E.x + u.x * span * t, z: E.z + u.z * span * t, y: deckAt(t), len: seg }); }
    for (let k = 1; k <= 2; k++) segs.push({ t: -1, x: E.x - u.x * (k * 3 - 1.5), z: E.z - u.z * (k * 3 - 1.5), y: E.y, len: 3 });
    segs.push({ t: 2, x: W.x + u.x * 1.5, z: W.z + u.z * 1.5, y: W.y, len: 3 });
    for (const S of segs) {
      this._place(cl, 'deck', S.x, S.z, yaw, { y: S.y, sx: S.len / 3 });
      this._box(S.x, S.y - 0.16, S.z, S.len + 0.15, 0.32, 3.7, yaw, 'wood', 'bridge');
      for (const s of [-1, 1]) this._box(S.x + v.x * s * 1.82, S.y + 0.62, S.z + v.z * s * 1.82, S.len + 0.1, 1.2, 0.14, yaw, 'wood', 'bridge');
    }
    // cables, hangers and back-stays (iron), generated here: they depend on where the pylons stand
    const iron = [];
    for (const s of [-1, 1]) {
      const a = new THREE.Vector3(E.x + v.x * s * 2.75, E.y + 14.5, E.z + v.z * s * 2.75), b = new THREE.Vector3(W.x + v.x * s * 2.75, W.y + 14.5, W.z + v.z * s * 2.75);
      const mid = (a.y + b.y) / 2, low = deckAt(0.5) + TUNING.cableDip, c = mid - low;
      const cableY = (t) => a.y + (b.y - a.y) * t - c * 4 * t * (1 - t);
      const pts = []; for (let k = 0; k <= 48; k++) { const t = k / 48; pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, cableY(t), a.z + (b.z - a.z) * t)); }
      iron.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 0.11, 6, false));
      for (const [P, back] of [[a, -1], [b, 1]]) {
        const anchor = new THREE.Vector3(P.x + u.x * back * 10, 0, P.z + u.z * back * 10); anchor.y = T.getHeightAt(anchor.x, anchor.z) - 0.2;
        iron.push(new THREE.TubeGeometry(new THREE.LineCurve3(P, anchor), 8, 0.09, 6, false));
        const blk = new THREE.BoxGeometry(1.2, 0.8, 1.2); blk.translate(anchor.x, anchor.y + 0.2, anchor.z); iron.push(blk);
      }
      for (let k = 1; k < n; k++) { // a hanger at every deck joint
        const t = k / n, x = E.x + u.x * span * t + v.x * s * 1.92, z = E.z + u.z * span * t + v.z * s * 1.92, y0 = deckAt(t) - 0.05, y1 = cableY(t);
        if (y1 - y0 < 0.3) continue;
        const h = new THREE.CylinderGeometry(0.028, 0.028, y1 - y0, 4, 1, true); h.translate(x, (y0 + y1) / 2, z); iron.push(h);
      }
    }
    for (const g of iron) {
      if (!g.index) { const idx = []; for (let i = 0; i < g.getAttribute('position').count; i++) idx.push(i); g.setIndex(idx); }
      g.translate(-cl.centre.x, -cl.centre.y, -cl.centre.z);
      for (const li of [0, 1]) this._add(cl, li, 'iron', li ? g.clone() : g);
    }
    // the lookout's low walls (open toward the falls)
    const ly = W.y;
    this._place(cl, 'terrace', Lk.x - 1, Lk.z + 8.5, 0, { y: ly });
    this._place(cl, 'terrace', Lk.x - 1, Lk.z - 8.5, Math.PI, { y: ly });
    this._place(cl, 'terrace', Lk.x - 8.2, Lk.z, -Math.PI / 2, { y: ly, sx: 2.6 });
  }

  // ---------------------------------------------------------------- cobbles and lamps
  /** A cobbled strip or patch draped over the terrain, 1 m cells. */
  _drape(cl, pts, width, lift = 0.05) {
    const T = this.terrain, pos = [], uv = [], nrm = [], idx = [];
    const along = []; let total = 0;
    for (let i = 0; i < pts.length; i++) { if (i) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); along.push(total); }
    const n = Math.max(1, Math.ceil(total)), m = Math.max(1, Math.ceil(width));
    const at = (d) => { let i = 1; while (i < pts.length - 1 && along[i] < d) i++; const t = (d - along[i - 1]) / ((along[i] - along[i - 1]) || 1); const a = pts[i - 1], b = pts[i]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [a[0] + dx * t, a[1] + dz * t, -dz / l, dx / l]; };
    for (let i = 0; i <= n; i++) {
      const [x, z, nx, nz] = at((i / n) * total);
      for (let j = 0; j <= m; j++) {
        const o = (j / m - 0.5) * width, px = x + nx * o, pz = z + nz * o;
        pos.push(px - cl.centre.x, T.getHeightAt(px, pz) + lift - cl.centre.y, pz - cl.centre.z); uv.push(px / 2, pz / 2); nrm.push(0, 1, 0);
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals();
    this._add(cl, 0, 'cobble', g); this._add(cl, 1, 'cobble', g.clone());
    this._clearGrass(pts, width + 1.5);
  }
  /** No grass or flowers through the cobbles: clears the grass density map under a paved strip. */
  _clearGrass(pts, width) {
    const dens = this.game.get('vegetation')?.grassMaps?.density; if (!dens?.image?.data) return;
    const D = dens.image.data, N = dens.image.width, S = 2, O = -1024, hw = width / 2;
    for (let s = 1; s < pts.length; s++) {
      const [ax, az] = pts[s - 1], [bx, bz] = pts[s], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - hw - O) / S)), i1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + hw - O) / S));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - hw - O) / S)), j1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + hw - O) / S));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = O + i * S, z = O + j * S, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) > hw) continue;
        const k = (j * N + i) * 4; D[k] = 0; D[k + 2] = 0;
      }
    }
    dens.needsUpdate = true;
  }
  _paving(ca, to) {
    const C = this.castle;
    this._drape(ca, [[C.x - 14, C.z], [C.x + 14, C.z]], 23);                       // the castle yard
    this._drape(ca, [[C.x + 21, C.z], [238, C.z]], 5.4);                            // up to the gate
    this._drape(to, [[238, -656], [262, -656]], 20);                                // the square
    this._drape(ca, [[C.x + 22, C.z + 8], [C.x + 19, C.z + 19], [196, -629.5]], 3.2, 0.06); // round the south wall to the bridge
  }
  /** Iron lamp posts: round the square, by the gate, at both ends of the bridge. */
  _lampPosts(to, br) {
    const spots = [[[242, -647.5], to], [[258, -647.5], to], [[242, -664.5], to], [[258, -664.5], to], [[230, -647.2], to], [[230, -652.8], to],
      [[this.bridge.east.x + 3, this.bridge.east.z - 2.4], br], [[this.bridge.east.x + 3, this.bridge.east.z + 2.4], br],
      [[this.bridge.west.x - 3, this.bridge.west.z - 2.4], br], [[this.bridge.west.x - 3, this.bridge.west.z + 2.4], br]];
    for (const [[x, z], cl] of spots) {
      const y = this.terrain.getHeightAt(x, z);
      const pole = new THREE.CylinderGeometry(0.055, 0.08, 3.3, 8); pole.translate(x, y + 1.65, z);
      const arm = new THREE.BoxGeometry(0.5, 0.06, 0.06); arm.translate(x + 0.22, y + 3.2, z);
      const cap = new THREE.ConeGeometry(0.2, 0.22, 4); cap.translate(x + 0.42, y + 3.0, z);
      const lan = new THREE.BoxGeometry(0.24, 0.32, 0.24); lan.translate(x + 0.42, y + 2.74, z);
      for (const g of [pole, arm, cap]) { g.translate(-cl.centre.x, -cl.centre.y, -cl.centre.z); this._add(cl, 0, 'iron', g); this._add(cl, 1, 'iron', g.clone()); }
      lan.translate(-cl.centre.x, -cl.centre.y, -cl.centre.z); this._add(cl, 0, 'glass', lan); this._add(cl, 1, 'glass', lan.clone());
      this.lamps.push(new THREE.Vector3(x + 0.42, y + 2.74, z));
      this._cyl(x, y - 0.5, z, 0.15, 3.8, 'metal');
    }
  }

  /** Merges each cluster per material into a THREE.LOD (near, far). */
  _finish(cl, far) {
    const lod = new THREE.LOD(); lod.name = cl.name; lod.position.copy(cl.centre);
    cl.lists.forEach((map, li) => {
      if (far <= 0 && li === 0) return; // Low: the lighter model everywhere
      const grp = new THREE.Group(); grp.name = `${cl.name} L${li}`;
      for (const [key, list] of map) {
        const clean = list.map((g) => { for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); return g.index ? g : g.toNonIndexed(); });
        const indexed = clean.filter((g) => g.index), loose = clean.filter((g) => !g.index);
        for (const set of [indexed, loose]) {
          if (!set.length) continue;
          const merged = mergeGeometries(set, false); if (!merged) continue;
          merged.computeBoundingSphere();
          const mesh = new THREE.Mesh(merged, this.mats[key]);
          mesh.name = `${cl.name}:${key}`; mesh.castShadow = TUNING.shadows && key !== 'glass' && key !== 'cobble'; mesh.receiveShadow = true;
          grp.add(mesh); this.stats.meshes++;
          if (li === 0 || far <= 0) this.stats.tris += (merged.index ? merged.index.count : merged.getAttribute('position').count) / 3;
        }
        for (const g of clean) g.dispose();
      }
      lod.addLevel(grp, li === 0 ? 0 : (far <= 0 ? 0 : far));
    });
    lod.autoUpdate = true;
    return lod;
  }
}
