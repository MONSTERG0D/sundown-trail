/**
 * Part 23b–23d: the small props modelled in Blender (tools/blender/prop_kit.py → assets/props/props.sdk): the jury
 * table and its chairs, the tin can Eli juggles with bullets, the hotel's strawberry sundae, sandbags, flood drift,
 * a washed-out road's bank and the lumber that mends it. Same SDK1 format as the building, gun and vehicle kits.
 * Missing file: every caller has a box-built fallback (propPiece returns null).
 */
import * as THREE from 'three';
import { parseKit } from '../town/BuildingKit.js';
import { applyBaked } from '../render/BakedMaps.js';

export const TUNING = { enabled: true, lodFar: 26 };
export const PROPKIT = { loaded: false, pieces: new Map(), stats: { bytes: 0, ms: 0, pieces: 0 } };
const URL_PROPS = new URL('../../assets/props/props.sdk', import.meta.url);

/** Loads the kit once (Game.initModules, after the baked maps). */
export async function preloadPropKit() {
  if (PROPKIT.loaded || !TUNING.enabled || typeof fetch !== 'function') return PROPKIT;
  const t0 = performance.now();
  try {
    const res = await fetch(URL_PROPS);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer(), k = parseKit(buf);
    PROPKIT.pieces = k.pieces; PROPKIT.loaded = true;
    PROPKIT.stats = { bytes: buf.byteLength, ms: Math.round(performance.now() - t0), pieces: k.pieces.size };
    console.info(`[props] ${k.pieces.size} props (${(buf.byteLength / 1024).toFixed(0)} KB) in ${PROPKIT.stats.ms} ms`);
  } catch (err) { console.info('[props] no prop kit; box-built props it is', err?.message || err); }
  return PROPKIT;
}
/** For tests and tools: use an already parsed kit. */
export function usePropKit(pieces) { PROPKIT.pieces = pieces; PROPKIT.loaded = !!pieces?.size; }
export const hasProp = (name) => TUNING.enabled && PROPKIT.loaded && PROPKIT.pieces.has(name);

// ---------------------------------------------------------------- materials (shared by every prop)
/** Key → [baked set or null, colour, roughness, metalness, metres per repeat, extra]. */
export const PROP_MATERIALS = {
  walnut: ['walnut', 0xd9c4a8, 1, 1, 0.3], rope: ['canvas', 0xc9a46a, 1, 1, 0.25], wood: ['wood', 0xffffff, 1, 1, 1.2], grey: ['grey', 0xffffff, 1, 1, 1.2],
  bark: ['grey', 0x6e5640, 1, 1, 0.8], burlap: ['canvas', 0xbfa577, 1, 1, 0.5], iron: ['iron', 0xffffff, 1, 1, 0.6], steel: ['steel', 0xffffff, 1, 1, 0.5],
  tin: [null, 0xc9c6bd, 0.32, 0.9, 1], label: [null, 0xa3301f, 0.7, 0, 1], cream: [null, 0xe9dcc0, 0.75, 0, 1],
  glass: [null, 0xdcebf2, 0.06, 0, 1, { transparent: true, opacity: 0.32, depthWrite: false }], ice: [null, 0xf4e8d2, 0.85, 0, 1],
  berry: [null, 0xb8142c, 0.32, 0, 1], syrup: [null, 0x8e0f1e, 0.15, 0, 1], leaf: [null, 0x4f7a2b, 0.7, 0, 1], mud: [null, 0x6a5440, 0.82, 0, 1], stone: [null, 0x7d7468, 0.9, 0, 1],
};
let _mats = null;
const _tile = {};
export function propMaterials() {
  if (_mats) return _mats;
  _mats = {};
  for (const [key, [baked, color, rough, metal, metres, extra]] of Object.entries(PROP_MATERIALS)) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(extra || {}) });
    if (baked && applyBaked(m, baked)) { m.color.set(color); _tile[key] = metres; } else { _tile[key] = 1; if (baked) { m.metalness = 0; m.roughness = 0.85; } }
    m.name = `prop ${key}`;
    _mats[key] = m;
  }
  return _mats;
}

// ---------------------------------------------------------------- pieces
const _geo = new Map();
function geometry(name, li, gi, metres) {
  const key = `${name}|${li}|${gi}|${metres}`;
  if (_geo.has(key)) return _geo.get(key);
  const g = PROPKIT.pieces.get(name).lods[li][gi].geometry.clone();
  if (metres && metres !== 1) { const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / metres, uv.getY(i) / metres); }
  g.computeBoundingSphere(); g.userData.cached = true; // shared: never disposed with one prop
  _geo.set(key, g);
  return g;
}
/**
 * A prop as a THREE.LOD (near model, far one beyond lodFar), or null without the kit.
 * opts: { shadow = true, lodFar }
 */
export function propPiece(name, { shadow = true, lodFar = TUNING.lodFar } = {}) {
  if (!hasProp(name)) return null;
  const P = PROPKIT.pieces.get(name), mats = propMaterials();
  const lod = new THREE.LOD(); lod.name = `prop:${name}`;
  P.lods.forEach((groups, li) => {
    const grp = new THREE.Group();
    groups.forEach((G, gi) => {
      const mat = mats[G.mat] || mats.wood;
      const mesh = new THREE.Mesh(geometry(name, li, gi, _tile[G.mat] ?? 1), mat);
      mesh.name = `${name}:${G.mat}`; mesh.castShadow = shadow && G.mat !== 'glass'; mesh.receiveShadow = true;
      grp.add(mesh);
    });
    lod.addLevel(grp, li === 0 ? 0 : lodFar);
  });
  return lod;
}
/** Removes a prop from the scene (its geometry and materials are shared and stay). */
export function dropProp(obj) { obj?.removeFromParent?.(); }
