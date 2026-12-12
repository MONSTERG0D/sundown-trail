import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import System from '../core/System.js';
import { WORLD } from '../data/world.js';
import { HOLLOW } from '../data/jadeHollow.js';
import { parseKit } from '../town/BuildingKit.js';
import { applyBaked } from '../render/BakedMaps.js';

/**
 * Jade Hollow (Part 26c): the warm-spring valley north of Mirror Lake. Chinese miners from the Greywind lodes found
 * springs here that keep the snow off and the mist hanging, planted bamboo from home round them and built the Temple of
 * the Quiet Rain: a walled courtyard with a bronze incense burner and stone lanterns, the hall at the back on its
 * platform, a three-roofed pagoda outside the east moon gate, a pavilion by the big warm pool outside the west one,
 * and a little arched bridge over the spring brook. The mood comes from the user's PhantomForest scene and the Phantom
 * Blade Zero shots he sent: tall bamboo all round, mist, lanterns glowing at dusk.
 *
 * The parts are modelled in Blender (tools/blender/temple_kit.py → assets/buildings/temple.sdk, glazed roof tiles
 * baked by temple_materials.py). The terrain (the bowl and the springs) and the bamboo come from src/data/jadeHollow.js
 * through the terrain generator and the scatter. This system puts the temple together (merged per material into one
 * THREE.LOD), paves the courtyard and the paths, gives everything colliders (you can climb the hall's steps, walk the
 * verandah, cross the bridge, sit in the pavilion), hangs its lanterns on the town lighting, makes the paper glow at
 * night, raises steam off the warm pools, lets bamboo leaves drift down round you, and thickens the fog while you are
 * in the hollow (the sky reads `mist`).
 * API: ready, centre, inside(p), mist (0..1), lamps, springs.
 */
export const TUNING = {
  enabled: true,
  lodDistance: { low: 0, medium: 120, high: 170 }, // where the temple switches to its lighter model (Low: always the lighter one)
  shadows: true, paving: true, nightGlow: 1.0,
  mistInner: 80, mistOuter: 170, mistCeiling: 110, // full mist inside mistInner of the middle, none beyond mistOuter or this high above the floor
  steam: true, steamCount: 110, steamRise: 3.4,
  leaves: true, leafCount: 70,
};
const URL_TEMPLE = new URL('../../assets/buildings/temple.sdk', import.meta.url);
export const TEMPLE_KIT = { loaded: false, pieces: new Map(), stats: { bytes: 0, ms: 0, pieces: 0 } };

/** Material key → [baked set or null, colour, roughness, metalness, metres per repeat, extra]. Colours match tools/blender/export_blend.py's TEMPLE_LOOK. */
export const TEMPLE_LOOK = {
  stone: ['stone_ashlar', 0xecebe7, 1, 1, 1.6], stoneDark: ['stone_ashlar', 0xadaca9, 1, 1, 1.6],
  plaster: ['plaster', 0xf9f5eb, 1, 1, 2.0], tile: ['temple_tile', 0xffffff, 1, 1, 2.0], tileGreen: ['temple_tile', 0x9fd0a6, 1, 1, 2.0],
  lacquer: [null, 0x99211a, 0.38, 0, 1], lacquerDark: [null, 0x280d0a, 0.4, 0, 1], teal: [null, 0x1a6159, 0.55, 0, 1],
  gold: [null, 0xc9a23a, 0.35, 0.85, 1], wood: ['wood', 0x6b3828, 1, 1, 1.2], iron: ['iron', 0xffffff, 1, 1, 0.6],
  paper: [null, 0xece5cc, 0.85, 0, 1, { emissive: 0xffc27a, emissiveIntensity: 0 }], paperRed: [null, 0xcc281a, 0.7, 0, 1, { emissive: 0xff3a1a, emissiveIntensity: 0 }],
  bronze: [null, 0x587a66, 0.45, 0.7, 1], void: [null, 0x0c0c0c, 1, 0, 1],
  paving: ['stone_ashlar', 0xa9ada2, 1, 1, 2.2],
};

/** Loads the temple kit once (Game.initModules runs this through the system's init). */
export async function preloadTempleKit() {
  if (TEMPLE_KIT.loaded || !TUNING.enabled || typeof fetch !== 'function') return TEMPLE_KIT;
  const t0 = performance.now();
  try {
    const res = await fetch(URL_TEMPLE);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer(), k = parseKit(buf);
    TEMPLE_KIT.pieces = k.pieces; TEMPLE_KIT.loaded = true;
    TEMPLE_KIT.stats = { bytes: buf.byteLength, ms: Math.round(performance.now() - t0), pieces: k.pieces.size };
  } catch (err) { console.info('[hollow] no temple kit; Jade Hollow keeps only its bamboo and springs', err?.message || err); }
  return TEMPLE_KIT;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A soft round puff (steam) or a slim leaf, painted once. */
function spriteTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  if (kind === 'leaf') {
    x.translate(32, 32); x.rotate(0.7); x.fillStyle = '#9fb85a'; x.beginPath(); x.ellipse(0, 0, 6, 26, 0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(70,90,30,0.8)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(0, -24); x.lineTo(0, 24); x.stroke();
  } else {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export default class JadeHollow extends System {
  constructor(game) {
    super(game);
    this.ready = false; this.colliders = []; this.lamps = []; this.springs = []; this.mist = 0; this.centre = null;
    this.stats = { tris: 0, meshes: 0, colliders: 0, lamps: 0 };
  }

  /** True when p (x, z) stands on the hollow's floor. */
  inside(p) { return !!this.centre && Math.hypot(p.x - HOLLOW.x, p.z - HOLLOW.z) < HOLLOW.inner + 8; }

  async init() {
    const g = this.game, T = g.get('terrain');
    if (!TUNING.enabled || !T?.data || !WORLD.locations.jadeHollow) { this.skipped = !TUNING.enabled ? 'disabled' : !T?.data ? 'no terrain' : 'no hollow in the world'; console.info(`[hollow] skipped: ${this.skipped}`); return; }
    this.terrain = T;
    this.centre = new THREE.Vector3(HOLLOW.x, T.getHeightAt(HOLLOW.x, HOLLOW.z), HOLLOW.z);
    this.springs = (T.data.springs || []).map((s) => ({ ...s }));
    this.group = new THREE.Group(); this.group.name = 'Bamboo hollow';
    await preloadTempleKit();
    if (TEMPLE_KIT.loaded) {
      this.mats = this._materials();
      const tier = g.quality?.name || 'medium', far = TUNING.lodDistance[tier] ?? 120;
      const cl = { name: 'Temple of the Quiet Rain', centre: this.centre.clone(), lists: [new Map(), new Map()] };
      for (const [part, dx, dz, yaw, sx = 1, lift = 0] of HOLLOW.layout) {
        const x = HOLLOW.x + dx, z = HOLLOW.z + dz, y = T.getHeightAt(x, z);
        const swap = part === 'pagoda' || part === 'pavilion' ? { tile: 'tileGreen' } : null;
        this._place(cl, part, x, z, yaw, { sx, y: y + lift, ground: y, swap });
      }
      if (TUNING.paving) for (const p of HOLLOW.paths) this._drape(cl, p.pts.map(([px, pz]) => [HOLLOW.x + px, HOLLOW.z + pz]), p.w, p.box ? 0.04 : 0.06);
      this.group.add(this._finish(cl, far));
      const towns = g.get('towns'); // the lanterns join the town lighting (glow, the few real point lights, lit at dusk)
      if (towns?.lamps) for (const l of this.lamps) towns.lamps.push({ pos: l.pos, town: null, interior: false, post: true, color: l.color, scale: l.scale });
    } else this.skipped = 'no kit';
    this._effects();
    g.scene.add(this.group);
    this.ready = true;
    this.stats.colliders = this.colliders.length; this.stats.lamps = this.lamps.length;
    console.info(`[hollow] Jade Hollow: ${TEMPLE_KIT.stats.pieces} temple parts (${(TEMPLE_KIT.stats.bytes / 1048576).toFixed(1)} MB, ${TEMPLE_KIT.stats.ms} ms), ${Math.round(this.stats.tris / 1000)}k triangles in ${this.stats.meshes} meshes, ${this.colliders.length} colliders, ${this.lamps.length} lanterns, ${this.springs.length} springs`);
    g.debug?.addTuning('Jade Hollow', TUNING);
  }

  update(dt) {
    if (!this.ready) return;
    const g = this.game, cam = g.camera?.position; if (!cam) return;
    const sky = g.get('sky'), night = sky ? Math.max(sky.night || 0, 1 - Math.min(1, (sky.daylight ?? 1) * 1.6)) : 0;
    // the paper in the lanterns and the windows glows from dusk
    if (this.mats) {
      const k = night * TUNING.nightGlow;
      if (Math.abs(k - (this._glow ?? -1)) > 0.01) { this._glow = k; this.mats.paper.emissiveIntensity = k * 0.9; this.mats.paperRed.emissiveIntensity = k * 1.6; }
    }
    // mist: thick on the floor, thinning up the walls and away from the hollow
    const d = Math.hypot(cam.x - HOLLOW.x, cam.z - HOLLOW.z), above = cam.y - HOLLOW.floor;
    const target = (1 - smooth(TUNING.mistInner, TUNING.mistOuter, d)) * (1 - smooth(TUNING.mistCeiling * 0.5, TUNING.mistCeiling, above));
    this.mist += (target - this.mist) * Math.min(1, dt * 0.8);
    // the name, once each time you come down into the hollow
    const p = g.player?.position;
    if (p) {
      const pd = Math.hypot(p.x - HOLLOW.x, p.z - HOLLOW.z);
      if (!this._in && pd < HOLLOW.inner + 10) { this._in = true; g.ui?.notify?.('Jade Hollow · Temple of the Quiet Rain', { duration: 3 }); }
      else if (this._in && pd > HOLLOW.inner + 40) this._in = false;
    }
    const near = d < 300;
    if (this.steam) { this.steam.visible = near && TUNING.steam; if (this.steam.visible) this._steam(g.now || 0, night); }
    if (this.leaves) { this.leaves.visible = TUNING.leaves && this.mist > 0.2; if (this.leaves.visible) this._leaves(dt, cam); }
  }

  // ---------------------------------------------------------------- building
  _materials() {
    const out = {};
    for (const [key, [baked, color, rough, metal, metres, extra]] of Object.entries(TEMPLE_LOOK)) {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(extra || {}) });
      if (baked && applyBaked(m, baked)) { m.color.set(color); m.userData.metres = metres; }
      else { m.userData.metres = 1; if (baked) { m.metalness = 0; m.roughness = 0.88; } }
      if (key === 'paving') { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.roughnessMap = null; m.roughness = 0.9; m.metalness = 0; }
      m.name = `temple ${key}`;
      out[key] = m;
    }
    return out;
  }
  _add(cl, li, key, geo) { const L = cl.lists[li]; if (!L.has(key)) L.set(key, []); L.get(key).push(geo); }
  /** Places a kit piece: both levels of detail into the cluster, its colliders into the physics, its lanterns into `lamps`. */
  _place(cl, name, x, z, yaw, { sx = 1, y, ground = y, swap = null } = {}) {
    const P = TEMPLE_KIT.pieces.get(name); if (!P) return;
    _m.compose(_p.set(x - cl.centre.x, y - cl.centre.y, z - cl.centre.z), _q.setFromAxisAngle(_up, yaw), _s.set(sx, 1, 1));
    P.lods.forEach((groups, li) => {
      if (li > 1) return;
      for (const G of groups) {
        const key = swap?.[G.mat] || G.mat, mat = this.mats[key] || this.mats.stone, metres = mat.userData.metres || 1;
        const geo = G.geometry.clone();
        if (metres !== 1) { const uv = geo.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / metres, uv.getY(i) / metres); }
        geo.applyMatrix4(_m);
        this._add(cl, li, this.mats[key] ? key : 'stone', geo);
      }
    });
    const meta = P.meta || {};
    if (meta.light) { // stone lanterns and the red ones under the gate
      const [lx, ly, lz] = meta.light, [wx, wz] = this._local(x, z, yaw, lx, lz), red = name === 'lantern_red';
      this.lamps.push({ pos: new THREE.Vector3(wx, y + ly, wz), color: red ? 0xff5030 : 0xffc27a, scale: red ? 0.8 : 0.7 });
    }
    if (name === 'hall') for (const [lx, s] of [[-6, 0.6], [-2.9, 0.8], [2.9, 0.8], [6, 0.6]]) { // the red lanterns under the eaves
      const [wx, wz] = this._local(x, z, yaw, lx, 5.45); this.lamps.push({ pos: new THREE.Vector3(wx, y + 5.0, wz), color: 0xff5030, scale: s });
    }
    this._collide(name, meta, x, ground, z, yaw, sx);
  }
  /** World point of a piece-local offset (three's rotation.y convention). */
  _local(x, z, yaw, lx, lz) { const c = Math.cos(yaw), s = Math.sin(yaw); return [x + lx * c + lz * s, z - lx * s + lz * c]; }
  _box(x, y, z, w, h, d, yaw, surface = 'stone', tag = 'temple') {
    const ph = this.game.physics; if (!ph) return;
    this.colliders.push(ph.addCollider({ type: 'box', position: new THREE.Vector3(x, y, z), size: new THREE.Vector3(w, h, d), rotationY: yaw, surface, tag }));
  }
  /** A box in the piece's frame: local centre (lx, lz), from y0 to y1 above the piece's ground. */
  _lbox(x, y, z, yaw, lx, lz, w, d, y0, y1, surface = 'stone') { const [cx, cz] = this._local(x, z, yaw, lx, lz); this._box(cx, y + (y0 + y1) / 2, cz, w, y1 - y0, d, yaw, surface); }
  _cyl(x, y, z, r, h, surface = 'stone') {
    const ph = this.game.physics; if (!ph) return;
    this.colliders.push(ph.addCollider({ type: 'cylinder', position: new THREE.Vector3(x, y, z), radius: r, height: h, surface, tag: 'temple' }));
  }
  _lcyl(x, y, z, yaw, lx, lz, r, y0, y1, surface = 'stone') { const [cx, cz] = this._local(x, z, yaw, lx, lz); this._cyl(cx, y + y0, cz, r, y1 - y0, surface); }
  _collide(name, meta, x, y, z, yaw, sx) {
    if (!this.game.physics) return;
    switch (name) {
      case 'hall': { // the platform, three steps up the front, the closed hall, the verandah's columns
        this._lbox(x, y, z, yaw, 0, 0.05, 17, 13.1, -1, 1.2);
        this._lbox(x, y, z, yaw, 0, 6.8, 5.2, 0.4, -1, 0.9); this._lbox(x, y, z, yaw, 0, 7.225, 5.2, 0.45, -1, 0.6); this._lbox(x, y, z, yaw, 0, 7.7, 5.2, 0.5, -1, 0.3);
        this._lbox(x, y, z, yaw, 0, 0, 11.4, 7.8, 1.2, 5.6, 'wood');
        for (const cx of [-7.2, -4.3, -1.45, 1.45, 4.3, 7.2]) for (const cz of [-5.4, 5.4]) this._lcyl(x, y, z, yaw, cx, cz, 0.26, 1.2, 5.6, 'wood');
        for (const cx of [-7.2, 7.2]) for (const cz of [-1.8, 1.8]) this._lcyl(x, y, z, yaw, cx, cz, 0.26, 1.2, 5.6, 'wood');
        return;
      }
      case 'gate': for (const cx of [-4.6, -1.8, 1.8, 4.6]) this._lcyl(x, y, z, yaw, cx, 0, 0.45, -1, Math.abs(cx) > 3 ? 4.3 : 5.2, 'wood'); return;
      case 'pavilion': { // a step all round, the floor, six columns, railings on five sides (the sixth is the way in)
        this._cyl(x, y - 1, z, 3.9, 1.3); this._cyl(x, y - 1, z, 3.3, 1.6);
        const cols = []; for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k / 6) * Math.PI * 2; cols.push([Math.cos(a) * 2.65, Math.sin(a) * 2.65]); }
        for (const [cx, cz] of cols) this._lcyl(x, y, z, yaw, cx, cz, 0.2, 0.6, 3.6, 'wood');
        for (let k = 0; k < 6; k++) {
          if (k === 1) continue;
          const [ax, az] = cols[k], [bx, bz] = cols[(k + 1) % 6], mx = (ax + bx) / 2, mz = (az + bz) / 2;
          const ry = yaw + Math.atan2(-(bz - az), bx - ax); // the rail runs from column to column
          const [wx, wz] = this._local(x, z, yaw, mx, mz); this._box(wx, y + 1.0, wz, 2.65, 0.8, 0.16, ry, 'wood');
        }
        return;
      }
      case 'wall': this._lbox(x, y, z, yaw, 0, 0, 6 * sx, 0.6, -1, 3.2); return;
      case 'moongate': // the round doorway: walls either side, a lintel over the opening (walk through; a rider ducks or goes round)
        for (const s of [-1, 1]) this._lbox(x, y, z, yaw, s * 1.875, 0, 2.25, 0.6, -1, 3.2);
        this._lbox(x, y, z, yaw, 0, 0, 1.5, 0.6, 2.25, 3.2); return;
      case 'bridge': { // the arched deck in short level steps you can walk up, and its parapets
        const top = (lx) => 0.12 + 1.73 * Math.sin(Math.PI * Math.min(1, Math.max(0, (lx + 4.9) / 9.8))), n = 20, seg = 9.8 / n;
        for (let k = 0; k < n; k++) { const lx = -4.9 + (k + 0.5) * seg, t = top(lx); this._lbox(x, y, z, yaw, lx, 0, seg + 0.02, 2.4, t - 0.6, t, 'stone'); }
        for (let k = 0; k < 10; k++) { const lx = -4.5 + (k + 0.5) * 0.9, t = top(lx); for (const s of [-1, 1]) this._lbox(x, y, z, yaw, lx, s * 1.12, 0.92, 0.18, t, t + 0.9); }
        return;
      }
      default: if (meta.collider === 'cylinder') this._cyl(x, y - 1, z, meta.radius, meta.height + 1);
    }
  }

  /** Stone paving draped over the ground in 1 m cells; clears the grass under it. */
  _drape(cl, pts, width, lift) {
    const T = this.terrain, pos = [], uv = [], idx = [], along = []; let total = 0;
    for (let i = 0; i < pts.length; i++) { if (i) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); along.push(total); }
    const n = Math.max(1, Math.ceil(total)), m = Math.max(1, Math.ceil(width));
    const at = (d) => { let i = 1; while (i < pts.length - 1 && along[i] < d) i++; const t = (d - along[i - 1]) / ((along[i] - along[i - 1]) || 1); const a = pts[i - 1], b = pts[i]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [a[0] + dx * t, a[1] + dz * t, -dz / l, dx / l]; };
    for (let i = 0; i <= n; i++) {
      const [x, z, nx, nz] = at((i / n) * total);
      for (let j = 0; j <= m; j++) {
        const o = (j / m - 0.5) * width, px = x + nx * o, pz = z + nz * o;
        pos.push(px - cl.centre.x, T.getHeightAt(px, pz) + lift - cl.centre.y, pz - cl.centre.z); uv.push(px / 2, pz / 2);
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals();
    this._add(cl, 0, 'paving', g); this._add(cl, 1, 'paving', g.clone());
    this._clearGrass(pts, width + 1.2);
  }
  /** No grass or flowers through the paving: clears the grass density map under a strip. */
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
  /** Merges the cluster per material into a THREE.LOD (near, far). */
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
          mesh.name = `${cl.name}:${key}`; mesh.castShadow = TUNING.shadows && key !== 'paving' && key !== 'paper' && key !== 'paperRed'; mesh.receiveShadow = true;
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

  // ---------------------------------------------------------------- steam and leaves
  _effects() {
    if (this.springs.length && TUNING.steam) {
      const n = TUNING.steamCount, geo = new THREE.BufferGeometry(), area = this.springs.map((s) => s.r * s.r), sum = area.reduce((a, b) => a + b, 0);
      geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4));
      this._puffs = [];
      for (let i = 0; i < n; i++) {
        let r = Math.random() * sum, k = 0; while (k < area.length - 1 && r > area[k]) { r -= area[k]; k++; }
        this._puffs.push({ s: this.springs[k], a: Math.random() * Math.PI * 2, d: Math.sqrt(Math.random()) * 0.85, ph: Math.random(), sp: 0.07 + Math.random() * 0.06 });
      }
      const mat = new THREE.PointsMaterial({ size: 3.4, map: spriteTexture('puff'), transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true });
      this.steam = new THREE.Points(geo, mat); this.steam.name = 'Spring steam'; this.steam.frustumCulled = false; this.steam.renderOrder = 2;
      this.group.add(this.steam);
    }
    if (TUNING.leaves) {
      const n = TUNING.leafCount, geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
      this._falling = []; for (let i = 0; i < n; i++) this._falling.push({ x: 0, y: -1e4, z: 0, ph: Math.random() * 6.28, sp: 0.5 + Math.random() * 0.5 });
      const mat = new THREE.PointsMaterial({ size: 0.3, map: spriteTexture('leaf'), transparent: true, alphaTest: 0.3, depthWrite: true, sizeAttenuation: true, color: 0xd8e0b0 });
      this.leaves = new THREE.Points(geo, mat); this.leaves.name = 'Drifting bamboo leaves'; this.leaves.frustumCulled = false; this.leaves.visible = false;
      this.group.add(this.leaves);
    }
  }
  _steam(t, night) {
    const pos = this.steam.geometry.getAttribute('position'), col = this.steam.geometry.getAttribute('color'), P = pos.array, C = col.array;
    const strength = 0.1 + 0.16 * night + 0.1 * this.mist, wind = this.game.get('weather')?.wind, wx = wind?.x ?? 0.6, wz = wind?.z ?? 0.2;
    for (let i = 0; i < this._puffs.length; i++) {
      const p = this._puffs[i], age = (t * p.sp + p.ph) % 1, r = p.s.r * p.d;
      P[i * 3] = p.s.x + Math.cos(p.a) * r + wx * age * 1.4; P[i * 3 + 1] = p.s.level + 0.1 + age * TUNING.steamRise; P[i * 3 + 2] = p.s.z + Math.sin(p.a) * r + wz * age * 1.4;
      C[i * 4] = C[i * 4 + 1] = C[i * 4 + 2] = 1; C[i * 4 + 3] = Math.sin(Math.PI * age) * strength;
    }
    pos.needsUpdate = true; col.needsUpdate = true;
  }
  _leaves(dt, cam) {
    const pos = this.leaves.geometry.getAttribute('position'), P = pos.array, T = this.terrain, t = this.game.now || 0;
    for (let i = 0; i < this._falling.length; i++) {
      const L = this._falling[i];
      const ground = Math.abs(L.x - cam.x) < 30 && Math.abs(L.z - cam.z) < 30 ? T.getHeightAt(L.x, L.z) : -1e4;
      if (L.y < ground || Math.abs(L.x - cam.x) > 30 || Math.abs(L.z - cam.z) > 30) { // a new leaf somewhere above you
        const a = Math.random() * Math.PI * 2, r = 5 + Math.random() * 22; // never right in front of the lens
        L.x = cam.x + Math.cos(a) * r; L.z = cam.z + Math.sin(a) * r; L.y = T.getHeightAt(L.x, L.z) + 4 + Math.random() * 10;
      }
      L.y -= L.sp * dt; L.x += Math.sin(t * 1.3 + L.ph) * 0.6 * dt + 0.25 * dt; L.z += Math.cos(t * 0.9 + L.ph) * 0.5 * dt;
      P[i * 3] = L.x; P[i * 3 + 1] = L.y; P[i * 3 + 2] = L.z;
    }
    pos.needsUpdate = true;
  }
}
