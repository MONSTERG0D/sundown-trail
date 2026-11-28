import * as THREE from 'three';
import { parseSDM, skeletonFromJoints } from './SDM.js';
import { BONES } from '../rig/Bones.js';
import { DETAIL, anisotropy } from '../../render/TextureDetail.js';
import { bitmap, texture } from '../../render/BakedMaps.js';

/**
 * Real people (Part 19): MakeHuman bodies built, dressed and baked in Blender by tools/blender/people.py, loaded
 * from assets/people/ (people.json, one .sdm mesh file and an albedo / normal / ORM texture set per model, and one
 * shared hair atlas). They wear the same 34-bone skeleton as the procedural humans, at their own proportions, so
 * every clip, IK solve, attach point and hit box keeps working.
 *
 * Who gets which model: named characters by NPC seed (Eli, Mae, Hollis, June, Abel, Okafor, Crane, Vane, Pruitt,
 * Kiku), everyone else from the models whose `roles` include their role and whose gender matches, picked by seed.
 * Each person then gets their own clothes colours (the baked cloth is grey and tinted per slot in the shader), face
 * (the generic models carry MakeHuman face-shape morphs, mixed by seed), size, hat on or off and beard on or off.
 * Facial expressions are morphs on the face part of LOD0 (HumanAnimator drives them).
 *
 * Part 20, the wardrobe: every vertex belongs to a piece (header.pieces: coats and their tails, vest, bandana, shawl,
 * apron, hair with or without a hat, beard styles). A person draws only the pieces they wear: index subsets of the
 * shared buffers, cached per mask. Hats are one shared model (hats.sdm) placed on each head (header.hatSeat), and
 * stubble is a mask in the ORM texture's blue channel, shaded per person (it grows, the barber shaves it).
 *
 * Optional, like the baked materials: if people.json or a model is missing, those people stay procedural.
 */
export const TUNING = {
  enabled: true,
  textureSize: { low: 512, medium: 1024, high: 1024 },  // per model (GPU memory: 3 textures each)
  heroTextureSize: { low: 1024, medium: 2048, high: 2048 }, // Eli, seen up close all game
  hairSize: { low: 1024, medium: 2048, high: 4096 },
  lod0Distance: { low: 4, medium: 9, high: 12 },     // metres (× the LOD bias); phones keep the 45k-triangle LOD0 close
  lodDistances: [30, 75],                          // LOD1 → LOD2 → (LOD2 to the cull distance)
  clothBase: 0.84,       // the grey the cloth was baked at (tints divide by it)
  hairBase: 0.8, hairBrightness: 1.08, envIntensity: 0.55, normalScale: 0.85, aoIntensity: 0.75,
  faceVariety: 0.45,     // spread of the per-person face shapes (generic models)
  outline: 0.0035,       // toon outline width (metres)
  timeoutMs: 45000,
  // Part 20: stubble shade by beard style (the rest of the face is shaved around a mustache, goatee or chops)
  stubble: { none: 0.06, stubble: 0.55, short: 0.68, full: 0.72, mustache: 0.18, goatee: 0.2, chops: 0.22 },
  stubbleGrow: 0.45,     // extra stubble at full growth (look.beard.grow 0..1)
  stubbleColor: 0.8,     // × the beard colour
  fleece: '#ddd0b4',     // a sheepskin coat's collar and cuffs
};

/** Part 20: coat styles → the pieces they are made of. */
export const COAT_PIECES = Object.freeze({ duster: ['coat', 'tailsShin'], frock: ['coat', 'tailsKnee'], jacket: ['coat', 'tailsHip'],
  sheepskin: ['coat', 'tailsHip', 'fleece'] });
const COAT_OF = { duster: 'duster', poncho: 'duster', frock: 'frock', jacket: 'jacket', sheepskin: 'sheepskin' };
export const HAT_STYLES = ['flat', 'cattleman', 'stetson', 'bowler', 'gambler', 'slouch', 'top', 'bonnet'];

const DIR = new URL('../../../assets/people/', import.meta.url);
const _models = new Map();
/** Load state, models and stats (tests and the debug panel read it). */
export const PEOPLE = { loaded: false, tier: null, index: null, hair: null, hats: null, models: _models, slots: null,
  stats: { models: 0, failed: 0, ms: 0, bytes: 0, tris: 0 } };

const EXPRESSIONS = ['blink', 'mouthOpen', 'smile', 'sad', 'angry', 'surprise', 'pain'];
/** Which morphs each tier expands (dense morph data costs memory). */
const MORPHS = {
  low: (n) => n === 'blink' || n === 'mouthOpen' || n === 'smile' || n === 'pain',
  medium: (n) => !n.startsWith('face.') || ['face.noseWide', 'face.jaw', 'face.cheeks', 'face.age', 'face.fat'].includes(n),
  high: () => true,
};

let _gradient = null;
/** Three-tone ramp for the toon look. */
function toonGradient() {
  if (_gradient) return _gradient;
  const data = new Uint8Array([70, 70, 70, 255, 165, 165, 165, 255, 255, 255, 255, 255]);
  _gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  _gradient.minFilter = _gradient.magFilter = THREE.NearestFilter; _gradient.generateMipmaps = false; _gradient.needsUpdate = true;
  return _gradient;
}

function geometry(part, height) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(part.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(part.normal, 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(part.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(part.skinWeight, 4, true));
  g.setAttribute('slot', new THREE.BufferAttribute(part.slot, 1));
  g.setIndex(new THREE.BufferAttribute(part.index, 1));
  if (part.morphs.length) {
    g.morphAttributes.position = part.morphs.map((m) => { const a = new THREE.BufferAttribute(m.delta, 3); a.name = m.name; return a; });
    g.morphTargetsRelative = true;
  }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), Math.max(1.1, height * 0.7));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.6, 0, -0.6), new THREE.Vector3(0.6, height + 0.1, 0.6));
  g.name = part.name;
  return g;
}

async function loadModel(entry, tier, aniso) {
  const res = await fetch(new URL(entry.file, DIR).href);
  if (!res.ok) throw new Error(`${entry.file} (${res.status})`);
  const sdm = parseSDM(await res.arrayBuffer(), { morphs: MORPHS[tier] || MORPHS.low });
  const h = sdm.header;
  const { offset, rest } = skeletonFromJoints(h.joints, BONES);
  const size = (h.id === 'eli' ? TUNING.heroTextureSize[tier] : TUNING.textureSize[tier]) || 512;
  const small = size <= 1024 && entry.textures1k;
  const file = (k) => new URL(small ? h.textures[k].replace('.webp', '_1k.webp') : h.textures[k], DIR).href;
  const [a, n, o] = await Promise.all(['albedo', 'normal', 'orm'].map((k) => bitmap(file(k), size, true)));
  const tex = { map: texture(a, true, aniso), normalMap: texture(n, false, aniso), ormMap: texture(o, false, aniso) };
  for (const t of Object.values(tex)) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const height = h.height || 1.8;
  const lods = sdm.lods.map((parts) => parts.map((p) => ({ name: p.name, material: p.material, geo: geometry(p, height), morphs: p.morphs.map((m) => m.name),
    piece: p.piece, subsets: new Map() })));
  const j = h.joints, len = (a, b) => Math.hypot(j[a][0] - j[b][0], j[a][1] - j[b][1], j[a][2] - j[b][2]);
  const model = {
    id: h.id, name: h.name, entry, header: h, style: h.style || 'real', gender: h.gender, roles: entry.roles || [], people: entry.people || [],
    skel: { offset, rest, thighLen: (len('thighR', 'shinR') + len('thighL', 'shinL')) / 2, shinLen: (len('shinR', 'footR') + len('shinL', 'footL')) / 2,
      ankle: (j.footR[1] + j.footL[1]) / 2, hipsDiff: 0 },
    lods, tex, height, skirt: !!h.skirt, tris: h.lods.map((l) => l.tris), slots: h.slots, pieces: h.pieces || null,
    wardrobe: h.wardrobe || null, defaults: h.defaults || null, hatSeat: h.hatSeat || null, hairSwing: !!h.hairSwing,
    faceMorphs: (h.morphs || []).filter((m) => m.startsWith('face.')),
    bytes: sdm.bytes,
  };
  return model;
}

/**
 * Loads people.json, every model and the hair atlas for the current texture tier. Never throws; resolves when done
 * or after TUNING.timeoutMs. Call before humans are created (CharacterFactory.init does).
 */
export async function preloadPeople() {
  if (!TUNING.enabled || typeof fetch !== 'function' || typeof createImageBitmap !== 'function') return PEOPLE;
  const tier = DETAIL.tier;
  if (PEOPLE.loaded && PEOPLE.tier === tier) return PEOPLE;
  const t0 = performance.now(), aniso = anisotropy(), st = PEOPLE.stats;
  PEOPLE.tier = tier; st.models = 0; st.failed = 0; st.bytes = 0; st.tris = 0;
  let index;
  try {
    const res = await fetch(new URL('people.json', DIR).href);
    if (!res.ok) throw new Error(`people.json (${res.status})`);
    index = await res.json();
  } catch (err) {
    console.info(`[people] no real people (${err.message || err}); everyone stays procedural`);
    PEOPLE.loaded = true; st.ms = Math.round(performance.now() - t0); return PEOPLE;
  }
  PEOPLE.index = index;
  const jobs = [bitmap(new URL(index.hairAtlas || 'hair_atlas.webp', DIR).href, TUNING.hairSize[tier] || 1024, true)
    .then((bmp) => { PEOPLE.hair?.dispose(); PEOPLE.hair = texture(bmp, true, aniso); PEOPLE.hair.wrapS = PEOPLE.hair.wrapT = THREE.ClampToEdgeWrapping; })
    .catch((err) => { st.failed++; console.info(`[people] hair atlas unavailable (${err.message || err})`); })];
  if (index.hats) jobs.push(loadHats(index.hats, tier, aniso).then((h) => { PEOPLE.hats?.dispose(); PEOPLE.hats = h; })
    .catch((err) => { st.failed++; console.info(`[people] hats unavailable (${err.message || err})`); }));
  for (const entry of index.models || []) {
    jobs.push(loadModel(entry, tier, aniso).then((m) => {
      _models.get(m.id)?.dispose?.();
      m.dispose = () => { for (const t of Object.values(m.tex)) t.dispose(); for (const parts of m.lods) for (const p of parts) p.geo.dispose(); };
      _models.set(m.id, m); st.models++; st.bytes += m.bytes; st.tris += m.tris[0];
      PEOPLE.slots = PEOPLE.slots || m.slots;
    }).catch((err) => { st.failed++; console.info(`[people] ${entry.id} unavailable (${err.message || err})`); }));
  }
  let timer;
  await Promise.race([Promise.all(jobs), new Promise((r) => { timer = setTimeout(r, TUNING.timeoutMs); })]);
  clearTimeout(timer);
  // without the hair atlas the hair would draw as solid cards: drop the models rather than show that
  if (!PEOPLE.hair && _models.size) { console.info('[people] hair atlas missing; real people disabled'); _models.clear(); }
  PEOPLE.loaded = true; st.ms = Math.round(performance.now() - t0);
  return PEOPLE;
}

/** Part 20: the shared hats (one rigid mesh per style and LOD, its own texture set). */
async function loadHats(file, tier, aniso) {
  const res = await fetch(new URL(file, DIR).href);
  if (!res.ok) throw new Error(`${file} (${res.status})`);
  const sdm = parseSDM(await res.arrayBuffer(), { morphs: () => false }), h = sdm.header;
  const size = tier === 'low' ? 512 : 1024;
  const [a, n, o] = await Promise.all(['albedo', 'normal', 'orm'].map((k) => bitmap(new URL(h.textures[k], DIR).href, size, true)));
  const tex = { map: texture(a, true, aniso), normalMap: texture(n, false, aniso), ormMap: texture(o, false, aniso) };
  for (const t of Object.values(tex)) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const styles = new Map();
  sdm.lods.forEach((parts, li) => parts.forEach((p) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(p.normal, 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2, true));
    g.setAttribute('slot', new THREE.BufferAttribute(p.slot, 1));
    g.setIndex(new THREE.BufferAttribute(p.index, 1)); g.computeBoundingSphere(); g.name = `hat:${p.name}:${li}`;
    if (!styles.has(p.name)) styles.set(p.name, []);
    styles.get(p.name)[li] = g;
  }));
  return { ref: h.ref || [0.0915, 0.1075], styles, tex, bytes: sdm.bytes,
    dispose() { for (const t of Object.values(tex)) t.dispose(); for (const l of styles.values()) for (const g of l) g?.dispose(); } };
}

/** The hat geometry for a style at a LOD (falls back to LOD0 and to the flat brim). */
export function hatGeometry(style, lod = 0) {
  const H = PEOPLE.hats; if (!H) return null;
  const l = H.styles.get(style) || H.styles.get('flat'); if (!l) return null;
  return l[Math.min(lod, l.length - 1)] || l[0];
}

// ---------------------------------------------------------------- wardrobe subsets (Part 20)
/** Bit mask of the pieces named in `names` (header.pieces order). */
export function pieceMask(model, names) {
  const P = model.pieces; if (!P) return -1;
  let m = 0;
  for (const n of names) { const i = P.indexOf(n); if (i >= 0) m |= 1 << i; }
  return m;
}
/** A part's geometry with only the pieces in `mask` (shared buffers, own index; cached and counted). */
export function acquireSubset(part, mask) {
  if (!part.piece || mask === -1) return part.geo;
  let e = part.subsets.get(mask);
  if (!e) {
    const src = part.geo.index.array, pc = part.piece, out = new src.constructor(src.length);
    let n = 0;
    for (let t = 0; t < src.length; t += 3) {
      if (mask & (1 << pc[src[t]])) { out[n] = src[t]; out[n + 1] = src[t + 1]; out[n + 2] = src[t + 2]; n += 3; }
    }
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(part.geo.attributes)) g.setAttribute(k, a);
    g.morphAttributes = part.geo.morphAttributes; g.morphTargetsRelative = part.geo.morphTargetsRelative;
    g.setIndex(new THREE.BufferAttribute(out.slice(0, n), 1));
    g.boundingSphere = part.geo.boundingSphere; g.boundingBox = part.geo.boundingBox; g.name = `${part.geo.name}:${mask.toString(16)}`;
    e = { geo: g, refs: 0, tris: n / 3 };
    part.subsets.set(mask, e);
  }
  e.refs++;
  return e.geo;
}
export function releaseSubset(part, geo) {
  if (!geo || geo === part.geo) return;
  for (const [mask, e] of part.subsets) {
    if (e.geo !== geo) continue;
    if (--e.refs <= 0) { // only the index is this subset's own: detach the shared buffers before disposing
      e.geo.attributes = {}; e.geo.morphAttributes = {}; e.geo.dispose(); part.subsets.delete(mask);
    }
    return;
  }
}

export const modelById = (id) => _models.get(id) || null;

/** FNV-1a hash of a string → uint32. */
export function hash32(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * The model for a person, or null (procedural). opts.model: an id to force, or false for procedural.
 * Named people by seed; generic people from the role pool (same gender), picked by seed.
 */
export function pickModel(opts, look) {
  if (!TUNING.enabled || !_models.size || opts.model === false) return null;
  if (typeof opts.model === 'string') return _models.get(opts.model) || null;
  const seed = String(opts.seed ?? '');
  for (const m of _models.values()) if (m.people.includes(seed)) return m;
  if (look.role === 'eli') return _models.get('eli') || null;
  const sex = look.sex === 'f' ? 'female' : 'male';
  const pool = [..._models.values()].filter((m) => m.roles.includes(look.role) && m.gender === sex).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!pool.length) return null;
  return pool[hash32(`${seed}|${look.role}`) % pool.length];
}

// ---------------------------------------------------------------- per-person colours, face and visibility
const _c = new THREE.Color();
function linear(hex, fallback) {
  try { _c.set(hex || fallback || '#ffffff'); } catch { _c.set(fallback || '#ffffff'); }
  return [_c.r, _c.g, _c.b];
}

/**
 * Per-slot tints (Float32Array, 3 per slot, linear) and hair-material visibility (Float32Array per slot) for one
 * person. Named models keep their own colours unless the caller passed colours; generic ones wear the look's.
 */
export function personalize(model, look, opts = {}) {
  const slots = model.slots, n = slots.length;
  const tints = new Float32Array(n * 3).fill(1), vis = new Float32Array(n).fill(1);
  const d = model.header.tints || {}, named = model.people.length > 0, c = opts.colors || {};
  const dyn = !named || model.id === 'eli'; // Eli dresses from his look (wardrobe, tailor) like the townsfolk
  const L = !dyn ? {} : {
    shirt: look.shirt?.color, vest: look.vest?.color, coat: look.coat?.color, trousers: look.pants?.color, boots: look.boots?.color,
    hat: look.hat?.color, band: look.hat?.band, bandana: look.bandana?.color, belt: look.belt?.color,
    dress: look.dress?.color || look.shirt?.color, skirt: look.dress?.color,
    shawl: look.shawl?.color, apron: look.apron?.color, fleece: look.coat?.fleece || TUNING.fleece,
  };
  const pick = (slot) => c[slot] || L[slot] || d[slot] || (slot === 'skirt' ? d.dress : null);
  const h = model.header, rnd = hash32(`${opts.seed ?? ''}|${model.id}|skin`) / 4294967296;
  const hair = c.hair || (named ? h.hairColor : look.hair?.color || h.hairColor);
  const beard = c.hair || (named ? h.beardColor : look.beard?.color || look.hair?.color || h.beardColor);
  slots.forEach((slot, i) => {
    let v = null;
    if (slot === 'skin') { const k = named ? 1 : 0.93 + 0.1 * rnd; v = [k, k, k]; }
    else if (slot === 'eyes' || slot === 'metal') v = [1, 1, 1];
    else if (slot === 'hair' || slot === 'beard' || slot === 'brows') {
      const col = linear(slot === 'beard' ? beard : hair, '#3a281a'), k = TUNING.hairBrightness / TUNING.hairBase * (slot === 'brows' ? 0.85 : 1);
      v = col.map((x) => x * k);
    } else if (slot === 'lashes') v = [0.07, 0.06, 0.06];
    else { const hex = pick(slot); if (hex) v = linear(hex).map((x) => Math.min(1.6, x / TUNING.clothBase)); }
    if (v) tints.set(v, i * 3);
  });
  // beard on or off for files without wardrobe pieces (Part 19 builds: the stubble is painted in the skin)
  const bi = slots.indexOf('beard');
  if (!model.pieces && bi >= 0 && !named && look.beard && (look.beard.style === 'none' || look.sex === 'f')) vis[bi] = 0;
  // the face: generic models mix MakeHuman face shapes by seed (age and build from the look)
  const face = {};
  if (!named && model.faceMorphs.length) {
    let s = hash32(`${opts.seed ?? ''}|face`) || 1;
    const rand = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
    for (const name of model.faceMorphs) {
      const g = (rand() + rand() + rand() - 1.5) * 2 * TUNING.faceVariety; // ~gaussian
      face[name] = Math.max(-0.8, Math.min(1, g));
    }
    if ('face.age' in face) face['face.age'] = Math.max(-0.3, Math.min(1, ((look.age ?? 0.5) - 0.45) * 1.6));
    if ('face.fat' in face) face['face.fat'] = Math.max(-0.5, Math.min(1, ((look.build ?? 1) - 1) * 6));
  }
  // hat off when the look has none (townsfolk, and Eli when he takes his off); other named people keep theirs
  const hatOff = !!(dyn && look.hat && look.hat.style === 'none' && model.header.outfit?.hat);
  const wear = wearOf(model, look, opts, dyn);
  const beardHex = c.hair || (named ? h.beardColor : look.beard?.color || look.hair?.color || h.beardColor);
  const stubble = new Float32Array([...linear(beardHex, '#3a281a').map((x) => x * TUNING.stubbleColor), wear ? wear.stubble : 0]);
  return { tints, vis, face, hatOff: wear ? !wear.hat : hatOff, wear, mask: wear ? wear.mask : -1, stubble, scale: named ? 1 : (look.height || 1) };
}

/**
 * Part 20: what a person wears from their model's wardrobe — { coat, vest, bandana, shawl, apron, hat, beard, stubble,
 * tails (coat bones swing), mask } — from the look (townsfolk and Eli) or the model's defaults (other named people);
 * opts.wear overrides (story scenes). null for Part 19 files (everything they have is always on).
 */
export function wearOf(model, look, opts = {}, dyn = true) {
  if (!model.pieces) return null;
  const W = model.wardrobe || {}, D = model.defaults || {}, female = model.gender === 'female';
  const w = dyn ? {
    coat: look.coat?.style ? COAT_OF[look.coat.style] || null : null,
    vest: !!look.vest, bandana: !!look.bandana, shawl: !!look.shawl, apron: !!look.apron,
    hat: look.hat?.style && look.hat.style !== 'none' ? look.hat.style : null,
    beard: female ? 'none' : (look.beard?.style || 'none'), grow: look.beard?.grow ?? 0,
  } : { coat: D.coat || null, vest: !!D.vest, bandana: !!D.bandana, shawl: !!D.shawl, apron: !!D.apron, hat: D.hat || null,
    beard: D.beard || (model.header.stubble > 0 ? 'stubble' : 'none'), grow: 0 };
  if (opts.wear) Object.assign(w, opts.wear);
  const coats = W.coats || [];
  if (w.coat && !coats.includes(w.coat)) w.coat = coats.includes('jacket') ? 'jacket' : coats[0] || null;
  if (!W.vest) w.vest = false;
  if (!W.bandana) w.bandana = false;
  if (!W.shawl) w.shawl = false;
  if (!W.apron) w.apron = false;
  if (!W.hats || !PEOPLE.hats) w.hat = null;
  else if (w.hat && !HAT_STYLES.includes(w.hat)) w.hat = 'flat';
  const shells = (W.beards || []).includes(w.beard) ? `beard_${w.beard}` : null;
  w.stubble = female ? 0 : Math.min(1, (TUNING.stubble[w.beard] ?? TUNING.stubble.none) + TUNING.stubbleGrow * Math.max(0, Math.min(1, w.grow || 0)));
  const names = ['base', w.hat ? 'hairHat' : 'hairFull'];
  if (w.coat) names.push(...COAT_PIECES[w.coat]);
  for (const k of ['vest', 'bandana', 'shawl', 'apron']) if (w[k]) names.push(k);
  if (shells) names.push(shells);
  w.tails = !!w.coat;
  w.mask = pieceMask(model, names);
  if (!model.pieces.includes('hairHat')) w.mask |= pieceMask(model, ['hairFull']);
  return w;
}

// ---------------------------------------------------------------- materials (one per person: shared program and textures)
function tinted(mat, key, tints, vis, stubble = null) {
  mat.userData.sdTints = { value: tints }; mat.userData.sdVis = { value: vis };
  if (stubble) mat.userData.sdBeard = { value: stubble };
  const n = tints.length / 3;
  // Part 20: stubble from the ORM texture's blue channel (the beard area), shaded by amount in the beard colour
  const beard = stubble ? `
#ifdef USE_ROUGHNESSMAP
{ float sdS = clamp( texture2D( roughnessMap, vRoughnessMapUv ).b * sdBeard.w, 0.0, 1.0 ); diffuseColor.rgb = mix( diffuseColor.rgb, sdBeard.xyz, sdS ); }
#endif` : '';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.sdTints = mat.userData.sdTints; sh.uniforms.sdVis = mat.userData.sdVis;
    if (stubble) sh.uniforms.sdBeard = mat.userData.sdBeard;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float slot;\nuniform vec3 sdTints[${n}];\nuniform float sdVis[${n}];\nvarying vec4 vSdTint;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ int si = int(slot + 0.5); vSdTint = vec4(sdTints[si], sdVis[si]); }');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vSdTint;${stubble ? '\nuniform vec4 sdBeard;' : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.rgb *= vSdTint.rgb;\ndiffuseColor.a *= vSdTint.a;${beard}`);
  };
  mat.customProgramCacheKey = () => `sdp-people-${key}-${n}${stubble ? '-beard' : ''}`;
  return mat;
}

/** Body and hair materials (and the outline, for toon models) for one person. */
export function personMaterials(model, p) {
  const t = model.tex;
  let body;
  if (model.style === 'toon') {
    body = new THREE.MeshToonMaterial({ map: t.map, gradientMap: toonGradient() });
  } else {
    body = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.ormMap, aoMap: t.ormMap,
      aoMapIntensity: TUNING.aoIntensity, roughness: 1, metalness: 0, envMapIntensity: TUNING.envIntensity });
    body.normalScale.set(TUNING.normalScale, TUNING.normalScale);
  }
  tinted(body, `body-${model.style}`, p.tints, p.vis, model.style === 'toon' || !model.pieces ? null : p.stubble);
  const hair = tinted(new THREE.MeshStandardMaterial({ map: PEOPLE.hair, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.6, metalness: 0,
    envMapIntensity: TUNING.envIntensity * 0.6 }), 'hair', p.tints, p.vis);
  let outline = null;
  if (model.style === 'toon') {
    outline = new THREE.MeshBasicMaterial({ color: 0x15121a, side: THREE.BackSide });
    outline.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>\ntransformed += normalize(objectNormal) * ${TUNING.outline.toFixed(5)};`);
    };
    outline.customProgramCacheKey = () => 'sdp-people-outline';
  }
  let hat = null;
  if (PEOPLE.hats) {
    const H = PEOPLE.hats.tex;
    hat = new THREE.MeshStandardMaterial({ map: H.map, normalMap: H.normalMap, roughnessMap: H.ormMap, aoMap: H.ormMap, aoMapIntensity: TUNING.aoIntensity,
      roughness: 1, metalness: 0, envMapIntensity: TUNING.envIntensity });
    tinted(hat, 'hat', p.tints, p.vis); hat.name = `person-hat:${model.id}`;
  }
  body.name = `person:${model.id}`; hair.name = `person-hair:${model.id}`;
  return { body, hair, outline, hat };
}

export function disposePeople() {
  for (const m of _models.values()) m.dispose?.();
  _models.clear(); PEOPLE.hair?.dispose(); PEOPLE.hair = null; PEOPLE.hats?.dispose(); PEOPLE.hats = null; PEOPLE.loaded = false;
}

export { EXPRESSIONS };
