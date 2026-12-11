import * as THREE from 'three';
import { parseSDM } from '../../characters/people/SDM.js';
import { DETAIL, anisotropy } from '../../render/TextureDetail.js';
import { bitmap, texture } from '../../render/BakedMaps.js';
import { HB } from './HorseBones.js';

/**
 * Part 25c: the horse body modelled in Blender (tools/blender/horse_kit.py): a sculpted, muscled body, neck, head,
 * legs and hooves in three LODs on the game's horse skeleton, with a baked normal map (muscles, joints, hoof rings,
 * coat grain) and a detail map (soft occlusion in the creases). Ears, eyes, mane, forelock, tail and tack stay
 * procedural (HorseBody.js). Without the files the whole horse stays procedural.
 */
export const TUNING = { enabled: true, timeoutMs: 15000, size: { low: 1024, medium: 2048, high: 2048 }, roughness: 0.6, normalScale: 1 };

const DIR = new URL('../../../assets/horse/', import.meta.url);

/** The loaded model: lods[i] = { position, normal, uv, skinIndex (game bone indices), skinWeight (0..1), index, count }. */
export const HORSE_MODEL = { loaded: false, lods: null, header: null, normalMap: null, detailMap: null, stats: { bytes: 0, ms: 0 } };

/** Turns a parsed SDM body part into float arrays with horse bone indices (the file names its bones). */
export function adoptHorseModel(parsed) {
  const remap = parsed.header.bones.map((n) => HB[n] ?? HB.body);
  HORSE_MODEL.header = parsed.header;
  HORSE_MODEL.lods = parsed.lods.map((parts) => {
    const p = parts[0], n = p.count;
    const pos = new Float32Array(p.position), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n * 3; i++) nor[i] = p.normal[i] / 127;
    for (let i = 0; i < n * 2; i++) uv[i] = p.uv[i] / 65535;
    for (let i = 0; i < n * 4; i++) { si[i] = remap[p.skinIndex[i]]; sw[i] = p.skinWeight[i] / 255; }
    return { count: n, position: pos, normal: nor, uv, skinIndex: si, skinWeight: sw, index: p.index };
  });
  HORSE_MODEL.bytes = parsed.bytes;
  return HORSE_MODEL;
}

/** Loads horse.sdm and its maps once. Never throws; resolves within TUNING.timeoutMs. */
export async function preloadHorseModel() {
  if (HORSE_MODEL.loaded || !TUNING.enabled || typeof fetch !== 'function' || typeof createImageBitmap !== 'function') return HORSE_MODEL;
  const t0 = performance.now();
  const job = (async () => {
    const res = await fetch(new URL('horse.sdm', DIR).href);
    if (!res.ok) throw new Error(`horse.sdm (${res.status})`);
    adoptHorseModel(parseSDM(await res.arrayBuffer()));
    const size = TUNING.size[DETAIL.tier] ?? 1024, sfx = size >= 2048 ? '' : '_1k', aniso = anisotropy();
    const [n, d] = await Promise.all([
      bitmap(new URL(`horse_normal${sfx}.webp`, DIR).href, size, true),
      bitmap(new URL(`horse_detail${sfx}.webp`, DIR).href, size, true),
    ]);
    HORSE_MODEL.normalMap = texture(n, false, aniso);
    HORSE_MODEL.detailMap = texture(d, false, aniso); // a linear multiplier for the coat colour
    HORSE_MODEL.loaded = true;
  })();
  let timer;
  try {
    await Promise.race([job, new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timed out')), TUNING.timeoutMs); })]);
  } catch (err) {
    HORSE_MODEL.lods = null; HORSE_MODEL.loaded = false;
    console.info(`[horses] procedural bodies (${err.message || err})`);
  } finally { clearTimeout(timer); }
  HORSE_MODEL.stats.ms = Math.round(performance.now() - t0);
  return HORSE_MODEL;
}

/** The material for the modelled body: coat colours come from the vertices, shape from the baked maps. */
export function horseBodyMaterial(envMapIntensity = 0.6) {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, map: HORSE_MODEL.detailMap, normalMap: HORSE_MODEL.normalMap,
    roughness: TUNING.roughness, metalness: 0, envMapIntensity,
  });
  m.normalScale.set(TUNING.normalScale, TUNING.normalScale);
  m.name = 'horse body';
  return m;
}
