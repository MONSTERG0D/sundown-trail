import * as THREE from 'three';
import { DETAIL, anisotropy } from './TextureDetail.js';
import { BAKED_MATERIALS, BAKED_HAIR, BUILDING_MATERIALS, GUN_MATERIALS, CASTLE_MATERIALS, TEMPLE_MATERIALS } from '../data/bakedMaterials.js';

/**
 * Blender-baked materials (Part 18g). PBR tiles for the steam-era vehicles and the props kit (assets/materials/:
 * albedo, normal, and ORM = cavity / roughness / metalness) and real-strand hair swatches for the people and horse
 * atlases (assets/hair/), all made by tools/blender/vehicle_materials.py.
 *
 * Game.initModules preloads them once, before any system builds a material. Everything here is optional: a missing
 * or failed file leaves that material on its painted canvas texture, and pages that never preload (some test labs)
 * simply get the painted look. Sizes follow the texture-detail tier (phones load the small set).
 */
export const TUNING = {
  enabled: true,
  size: { low: 512, medium: 512, high: 1024 },      // material tiles, px
  // Part 21: building materials (siding and brick, the walls you stand next to, sharpest on High)
  buildingSize: { low: 512, medium: 1024, high: 1024 }, sharpSize: { low: 512, medium: 1024, high: 2048 }, sharp: ['siding'],
  hairSize: { low: 256, medium: 512, high: 512 },   // hair swatches (drawn into a 1/4-atlas cell), px
  normalScale: 1, aoIntensity: 0.85, hairBrightness: 1.15, timeoutMs: 20000,
  paintWhite: 0.68,   // the baked white paint's linear brightness (the siding tint divides by it)
};
const MAT_DIR = new URL('../../assets/materials/', import.meta.url);
const HAIR_DIR = new URL('../../assets/hair/', import.meta.url);
const _sets = new Map(), _hair = new Map();
/** Load state and stats, for the test pages and the debug panel. */
export const BAKED = { loaded: false, tier: null, stats: { files: 0, failed: 0, ms: 0 }, sets: _sets, hair: _hair };

/** Fetches an image and decodes it at `size` px (flipped for WebGL when `flip`). Shared with the people loader (Part 19). */
export async function bitmap(url, size, flip) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} (${res.status})`);
  const blob = await res.blob();
  return createImageBitmap(blob, { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: size, resizeHeight: size, resizeQuality: 'high' });
}

/** A mipmapped THREE.Texture from a decoded ImageBitmap. */
export function texture(bmp, srgb, aniso) {
  const t = new THREE.Texture(bmp);
  t.flipY = false; // the bitmap was flipped while decoding (WebGL ignores flipY for ImageBitmap)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/**
 * Loads every baked material and hair swatch for the current texture tier. Safe to call more than once.
 * Never throws; resolves after everything settled or after TUNING.timeoutMs (late files still land for later builds).
 */
export async function preloadBakedMaps() {
  if (!TUNING.enabled || typeof fetch !== 'function' || typeof createImageBitmap !== 'function') return BAKED;
  const tier = DETAIL.tier;
  if (BAKED.loaded && BAKED.tier === tier) return BAKED;
  const t0 = performance.now(), size = TUNING.size[tier] || 512, hs = TUNING.hairSize[tier] || 256, aniso = anisotropy();
  BAKED.tier = tier; BAKED.stats.files = 0; BAKED.stats.failed = 0;
  const fail = (what, err) => { BAKED.stats.failed++; console.info(`[baked] ${what} unavailable, keeping the painted texture (${err?.message || err})`); };
  const sizeOf = (name) => (BUILDING_MATERIALS[name] === undefined && CASTLE_MATERIALS[name] === undefined && TEMPLE_MATERIALS[name] === undefined ? size : (TUNING.sharp.includes(name) ? TUNING.sharpSize : TUNING.buildingSize)[tier] || 512);
  const jobs = Object.entries({ ...BAKED_MATERIALS, ...BUILDING_MATERIALS, ...GUN_MATERIALS, ...CASTLE_MATERIALS, ...TEMPLE_MATERIALS }).map(([name, metres]) => // Part 24: the guns'
    Promise.all(['albedo', 'normal', 'orm'].map((k) => bitmap(new URL(`${name}_${k}.webp`, MAT_DIR).href, sizeOf(name), true)))
      .then(([a, n, o]) => {
        _sets.get(name)?.dispose();
        const set = { name, metres, map: texture(a, true, aniso), normalMap: texture(n, false, aniso), ormMap: texture(o, false, aniso) };
        set.map.userData.metres = metres;
        set.dispose = () => { set.map.dispose(); set.normalMap.dispose(); set.ormMap.dispose(); };
        _sets.set(name, set); BAKED.stats.files += 3;
      })
      .catch((err) => fail(name, err)));
  for (const name of BAKED_HAIR) {
    jobs.push(Promise.all(['albedo', 'normal'].map((k) => bitmap(new URL(`${name}_${k}.webp`, HAIR_DIR).href, hs, false)))
      .then(([albedo, normal]) => { _hair.set(name, { name, albedo, normal }); BAKED.stats.files += 2; })
      .catch((err) => fail(name, err)));
  }
  let timer;
  await Promise.race([Promise.all(jobs), new Promise((r) => { timer = setTimeout(r, TUNING.timeoutMs); })]);
  clearTimeout(timer);
  BAKED.loaded = true; BAKED.stats.ms = Math.round(performance.now() - t0);
  return BAKED;
}

/** The loaded set for a baked material name, or null. */
export const bakedSet = (name) => _sets.get(name) || null;
/** The loaded hair swatch ({ albedo, normal } ImageBitmaps), or null. */
export const bakedHair = (name) => _hair.get(name) || null;

/**
 * Dresses an existing MeshStandardMaterial in a baked set: colour, relief, cavity, roughness and metalness all come
 * from the maps (the scalars become 1, the colour white). Returns false (material untouched) if the set isn't loaded.
 */
export function applyBaked(mat, name, opts = {}) {
  const s = _sets.get(name);
  if (!mat || !s || !mat.isMeshStandardMaterial) return false;
  mat.map = s.map; mat.normalMap = s.normalMap;
  mat.roughnessMap = s.ormMap; mat.metalnessMap = s.ormMap; mat.aoMap = s.ormMap;
  mat.aoMapIntensity = opts.ao ?? TUNING.aoIntensity;
  mat.color.set(0xffffff); mat.roughness = 1; mat.metalness = 1;
  mat.normalScale.set(TUNING.normalScale, TUNING.normalScale);
  if (opts.paint) paintTint(mat, opts.paint);
  mat.userData.baked = name; mat.needsUpdate = true;
  return true;
}
/**
 * Part 21: one baked siding, every paint colour. The albedo is baked in white paint and its alpha marks where the
 * paint is (1) or bare wood (0); this tints only the painted part, scaled so the white bake comes out the given colour.
 */
export function paintTint(mat, hex) {
  const c = new THREE.Color(hex), k = 1 / TUNING.paintWhite;
  const u = { value: new THREE.Vector3(c.r * k, c.g * k, c.b * k) };
  mat.userData.sdPaint = u;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.sdPaint = u;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 sdPaint;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n#ifdef USE_MAP\ndiffuseColor.rgb *= mix( vec3( 1.0 ), sdPaint, sampledDiffuseColor.a );\ndiffuseColor.a = opacity;\n#endif');
  };
  mat.customProgramCacheKey = () => 'sd-paint';
  return mat;
}

/** Overrides for buildAtlas: the hair cell drawn from a baked swatch (null if it isn't loaded). */
export function hairOverride(name) {
  const h = _hair.get(name);
  return h ? { hair: { albedo: h.albedo, normal: h.normal, brightness: TUNING.hairBrightness } } : null;
}

/** Frees every baked texture and bitmap (tests; the game keeps them for the session). */
export function disposeBaked() {
  for (const s of _sets.values()) s.dispose();
  for (const h of _hair.values()) { h.albedo.close?.(); h.normal.close?.(); }
  _sets.clear(); _hair.clear(); BAKED.loaded = false; BAKED.tier = null;
}
