import * as THREE from 'three';
import { parseKit } from '../town/BuildingKit.js';
import { bakedSet, applyBaked } from '../render/BakedMaps.js';

/**
 * The Blender-modelled guns (Part 24): tools/blender/gun_kit.py models the Drover revolver, the Harlan repeater (and
 * its octagonal match barrel), the Boone double, the Longshot rolling-block, the skinning knife and the bow, with a
 * telescope, a tang peep and an ivory bead, and exports assets/guns/guns.sdk. Each gun is built here with exactly the
 * frame, sockets and moving parts the old lofts had (WeaponModels.js), so hands, aiming, the cylinder turning, the
 * hammer falling, the lever cycling, the block rolling and the barrels breaking all work unchanged.
 *
 * Materials are Blender-baked tiles (tools/blender/gun_materials.py): blued steel, case colours, plated gunmetal,
 * scroll engraving, oiled walnut, checkering, horn and leather (plus the steam-era brass and steel). The gunsmith's
 * look picks and tints them: finishes (nickel, blackened, copper and blue, silver, gold), engraving and gold inlay,
 * grips and stocks (dark walnut, rosewood, ebony, stag, ivory, pearl), bow limbs and wraps. Without the file, or before
 * it loads, WeaponModels.js builds the old lofts.
 *
 * API: preloadGunKit() · hasKitGun(id) · buildKitWeapon(id, look, { lineMaterial, lod }) · GUNKIT
 */
export const TUNING = { enabled: true, nearLod: 0, npcLod: 1, envIntensity: 1.0 };
export const GUNKIT = { loaded: false, pieces: new Map(), stats: { bytes: 0, ms: 0, pieces: 0 } };
const URL_GUNS = new URL('../../assets/guns/guns.sdk', import.meta.url);

/** Loads the kit once (Game.initModules, after the baked maps). Missing file: the old lofts. */
export async function preloadGunKit() {
  if (GUNKIT.loaded || !TUNING.enabled || typeof fetch !== 'function') return GUNKIT;
  const t0 = performance.now();
  try {
    const res = await fetch(URL_GUNS);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer(), k = parseKit(buf);
    GUNKIT.pieces = k.pieces; GUNKIT.loaded = true;
    GUNKIT.stats = { bytes: buf.byteLength, ms: Math.round(performance.now() - t0), pieces: k.pieces.size };
    console.info(`[guns] ${k.pieces.size} gun parts (${(buf.byteLength / 1024).toFixed(0)} KB) in ${GUNKIT.stats.ms} ms`);
  } catch (err) { console.info('[guns] no gun kit; the lofted guns it is', err?.message || err); }
  return GUNKIT;
}
/** For tests and tools: use an already parsed kit. */
export function useGunKit(pieces) { GUNKIT.pieces = pieces; GUNKIT.loaded = !!pieces?.size; }
export const hasKitGun = (id) => GUNKIT.loaded && GUNKIT.pieces.has(`${id}_body`);

// ---------------------------------------------------------------- materials
/** Each kit material: its baked set, and a stand-in [colour, metalness, roughness] when the set isn't loaded. */
const BASE = {
  blued: ['blued', '#20242b', 1, 0.28], casehard: ['casehard', '#5f6470', 1, 0.3], brass: ['brass', '#c4954a', 1, 0.3],
  walnut: ['walnut', '#5e3420', 0, 0.45], checker: ['checker', '#4a2a16', 0, 0.6], horn: ['horn', '#e2d9c6', 0, 0.35],
  leather: ['leather', '#55321c', 0, 0.62], blade: ['steel', '#c4c8cc', 1, 0.22], bore: [null, '#060606', 0.4, 0.8],
};
/** Plated and blackened finishes: which metal keys turn to plated gunmetal, and its colour. */
export const FINISHES = {
  nickel: { keys: ['blued', 'casehard'], tint: '#e2ded6' },
  black: { keys: ['blued', 'casehard', 'brass'], tint: '#3a3c40' },
  copper: { keys: ['casehard', 'brass'], tint: '#c27a4e' },
  silver: { keys: ['blued', 'casehard', 'brass'], tint: '#f0f2f4' },
  gold: { keys: ['blued', 'casehard', 'brass'], tint: '#f2c462' },
};
/** Grips and stocks: a tint on the walnut, or horn tinted. */
export const GRIP_LOOKS = {
  dark: ['walnut', '#8f7563'], rosewood: ['walnut', '#c8867c'], ebony: ['walnut', '#3a3330'],
  stag: ['horn', '#c9b393'], ivory: ['horn', '#fff7e6'], pearl: ['horn', '#f6f7fb', 0.18],
};
const LIMB_LOOKS = { hickory: '#d9a87e', osage: '#ffc35a', sinew: '#8c6e55' }, WRAP_LOOKS = { red: '#d96a5a', beads: '#7fb8d8' };
const ENGRAVE_TINT = { blued: '#4a5466', casehard: '#a9a3a8', brass: '#e2b46a' };
const METAL = new Set(['blued', 'casehard', 'brass']);
const _mats = new Map();

/**
 * What a kit key wears under a look (pure, for the tests): { set, tint, rough, fb, metal, baseRough }. part: 'body' (the
 * frame or receiver: engravable), 'bow', or anything else.
 */
export function gunMaterialSpec(key, look = null, part = 'body') {
  let [set, fb, metal, rough] = BASE[key] || BASE.blued, tint = null, roughOverride = null;
  if (look) {
    const F = FINISHES[look.finish];
    if (F && F.keys.includes(key)) { set = 'gunmetal'; tint = F.tint; }
    if (look.engraved && part === 'body' && METAL.has(key)) { tint = F && F.keys.includes(key) ? F.tint : ENGRAVE_TINT[key]; set = 'engraved'; }
    if (look.inlay && key === 'brass') { set = 'gunmetal'; tint = '#ffd36e'; }
    if ((key === 'walnut' || key === 'checker') && look.grip && GRIP_LOOKS[look.grip] && part !== 'bow') {
      const [gs, gt, gr] = GRIP_LOOKS[look.grip];
      if (gs === 'horn') set = 'horn';
      tint = gt; roughOverride = gr ?? null;
    }
    if (part === 'bow' && key === 'walnut' && look.limbs && LIMB_LOOKS[look.limbs]) tint = LIMB_LOOKS[look.limbs];
    if (part === 'bow' && key === 'leather' && look.wrap && WRAP_LOOKS[look.wrap]) tint = WRAP_LOOKS[look.wrap];
  }
  if (part === 'bow' && key === 'walnut' && !(look?.limbs && LIMB_LOOKS[look.limbs])) tint = '#e9c79c'; // ash: pale
  if (set === 'casehard' && !tint) tint = '#cfc4b8'; // the case colours, a touch warmer and darker than the bake
  return { set, tint, rough: roughOverride, fb, metal, baseRough: rough };
}

/** The material for one kit key under a look (cached: every gun with the same choice shares it). */
export function gunMaterial(key, look = null, part = 'body') {
  const S = gunMaterialSpec(key, look, part), ck = `${key}|${S.set}|${S.tint}|${S.rough}`;
  if (_mats.has(ck)) return _mats.get(ck);
  const m = new THREE.MeshStandardMaterial({ color: S.fb, metalness: S.metal, roughness: S.baseRough, envMapIntensity: TUNING.envIntensity });
  m.name = `gun:${key}`;
  const baked = S.set && applyBaked(m, S.set);
  if (S.tint) { if (baked) m.color.set(S.tint).multiplyScalar(key === 'walnut' || key === 'checker' ? 1.6 : 1.12); else m.color.set(S.tint); }
  if (!baked && (S.set === 'gunmetal' || S.set === 'engraved')) { m.metalness = 1; m.roughness = 0.2; }
  if (S.rough != null) { m.roughness = baked ? Math.min(1, S.rough * 2.5) : S.rough; }
  m.userData.metres = baked ? bakedSet(S.set)?.metres || 0.1 : 0.1;
  _mats.set(ck, m);
  return m;
}

// ---------------------------------------------------------------- building a gun
/** Where the old builders put each gun's sockets (in the 'body' frame, or on a part). */
const SOCKETS = {
  revolver: { muzzle: [0, 0.072, -0.24], eject: [0.012, 0.06, -0.01] },
  repeater: { muzzle: [0, 0.052, -0.668], eject: [0, 0.07, -0.05], foregrip: [0, 0.017, -0.27] },
  shotgun: { muzzle: ['barrels', 0, 0.022, -0.605], eject: [0, 0.06, -0.08], foregrip: [0, 0.01, -0.22] },
  rifle: { muzzle: [0, 0.05, -0.806], eject: [0, 0.065, -0.045], foregrip: [0, 0.015, -0.3] },
  knife: { muzzle: [0, 0, -0.2] },
  bow: { muzzle: [0, 0.012, -0.02], nock: [0, 0, 0.11] },
};
/** The 'body' group's offset (the revolver's grip shift; long guns slide so the palm sits on the wrist). */
const OFFSET = { revolver: [0, 0, -0.035], repeater: [0, -0.004, -0.07], shotgun: [0, -0.004, -0.07], rifle: [0, -0.004, -0.07] };
/** The breech: vertices ahead of it stretch with the barrel length (on the piece named). */
export const BREECH = { revolver: ['revolver_body', -0.0605], repeater: ['front', -0.12], rifle: ['front', -0.09], shotgun: ['shotgun_barrels', -0.06] };
const BORE_Y = { repeater: 0.052, rifle: 0.05 };
const _geo = new Map();

/** A piece's geometry for one LOD and group, UVs scaled to a material's tile and the barrel stretched (cached). */
function pieceGeometry(name, lod, gi, metres, stretch) {
  const key = `${name}|${lod}|${gi}|${metres}|${stretch ? stretch.join(',') : ''}`;
  if (_geo.has(key)) return _geo.get(key);
  const P = GUNKIT.pieces.get(name), L = P.lods[Math.min(lod, P.lods.length - 1)], src = L[gi].geometry;
  const g = src.clone();
  if (metres && metres !== 1) { const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / metres, uv.getY(i) / metres); }
  if (stretch) {
    const [z0, k] = stretch, pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i); if (z < z0) pos.setZ(i, z0 + (z - z0) * k); }
    g.computeBoundingSphere();
  }
  g.userData.shared = true; // shared by every gun built with it: never disposed with a model
  _geo.set(key, g);
  return g;
}
function addPiece(parent, name, look, { lod = 0, part = 'body', stretch = null, at = null } = {}) {
  const P = GUNKIT.pieces.get(name); if (!P) return null;
  const grp = new THREE.Group(); grp.name = `kit:${name}`;
  if (at) grp.position.fromArray(at);
  const groups = P.lods[Math.min(lod, P.lods.length - 1)];
  groups.forEach((G, gi) => {
    const mat = gunMaterial(G.mat, look, part);
    const mesh = new THREE.Mesh(pieceGeometry(name, lod, gi, mat.userData.metres, stretch), mat);
    mesh.name = `${name}:${G.mat}`; mesh.castShadow = G.mat !== 'bore'; mesh.receiveShadow = false; mesh.raycast = () => {};
    grp.add(mesh);
  });
  parent.add(grp);
  return grp;
}
function socket(parent, name, p) { const o = new THREE.Object3D(); o.name = name; o.position.fromArray(p); parent.add(o); return o; }

/**
 * Builds a gun from the kit: { root, sockets, parts, tris, kit: true } in the same frame as WeaponModels.buildWeapon,
 * or null when the kit doesn't have it.
 */
export function buildKitWeapon(id, look = null, { lineMaterial = null, lod = TUNING.nearLod } = {}) {
  if (!hasKitGun(id)) return null;
  const root = new THREE.Group(), body = new THREE.Group(); body.name = 'body'; root.add(body);
  root.name = `weapon:${id}`;
  if (OFFSET[id]) body.position.fromArray(OFFSET[id]);
  const k = look?.barrel && Math.abs(look.barrel - 1) > 1e-3 ? look.barrel : null, cut = BREECH[id];
  const stretchFor = (name) => (k && cut && (cut[0] === name || (cut[0] === 'front' && name.startsWith(`${id}_front`))) ? [cut[1], k] : null);
  const partKind = id === 'bow' ? 'bow' : 'body';
  addPiece(body, `${id}_body`, look, { lod, part: partKind, stretch: stretchFor(`${id}_body`) });
  const front = id === 'repeater' && look?.octagon && GUNKIT.pieces.has('repeater_front_oct') ? 'repeater_front_oct' : `${id}_front`;
  if (GUNKIT.pieces.has(front)) addPiece(body, front, look, { lod, part: 'front', stretch: stretchFor(front) });
  const parts = {};
  for (const [name, P] of GUNKIT.pieces) {
    if (P.meta.gun !== id || P.meta.role !== 'part') continue;
    const g = addPiece(body, name, look, { lod, part: 'part', at: P.meta.pivot, stretch: stretchFor(name) });
    g.name = `part:${P.meta.part}`; parts[P.meta.part] = g;
  }
  // the gunsmith's extras
  if (look?.scope && BORE_Y[id] != null && GUNKIT.pieces.has('scope')) addPiece(body, 'scope', look, { lod, part: 'scope', at: [0, BORE_Y[id] + 0.042, -0.02] });
  if (look?.peep && BORE_Y[id] != null && GUNKIT.pieces.has('peep')) addPiece(body, 'peep', look, { lod, part: 'peep', at: [0, 0.047, 0.04] });
  const stretchZ = (z) => (k && cut && z < cut[1] ? cut[1] + (z - cut[1]) * k : z);
  if (look?.bead && id === 'revolver' && GUNKIT.pieces.has('bead')) addPiece(body, 'bead', look, { lod, part: 'bead', at: [0, 0.0856, stretchZ(-0.2292)] });
  // sockets where the old models had them (the muzzle and foregrip follow the barrel length)
  const sockets = {};
  for (const [name, p] of Object.entries(SOCKETS[id] || {})) {
    if (typeof p[0] === 'string') { const part = parts[p[0]]; sockets[name] = socket(part || body, name, [p[1], p[2], name === 'muzzle' ? stretchZ(p[3]) : p[3]]); continue; }
    sockets[name] = socket(body, name, [p[0], p[1], name === 'muzzle' || name === 'foregrip' ? stretchZ(p[2]) : p[2]]);
  }
  if (id === 'bow') { // the string: three points (tips and nock), the combat system moves the middle while drawing
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.672, 0.073, 0, 0, 0.11, 0, -0.672, 0.073], 3));
    const string = new THREE.Line(g, lineMaterial || new THREE.LineBasicMaterial({ color: 0xe6dcc4 })); string.name = 'bowstring'; string.frustumCulled = false; string.raycast = () => {};
    body.add(string); sockets.string = string;
  }
  let tris = 0; root.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.getAttribute('position').count) / 3; });
  return { root, sockets, parts, tris, kit: true, look };
}

/** Frees the cached materials and geometries (a quality change, the tests). */
export function disposeGunKit() {
  for (const m of _mats.values()) m.dispose(); _mats.clear();
  for (const g of _geo.values()) g.dispose(); _geo.clear();
}
