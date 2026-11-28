import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DETAIL } from '../render/TextureDetail.js';

/**
 * The architectural kit (Part 21b): building parts modelled in Blender (tools/blender/building_kit.py) and loaded
 * from assets/buildings/kit.sdk: sash and arched windows with casings, heads and sills; shop fronts; door casings
 * with transoms; panelled and batwing door leaves; turned porch posts with brackets; rails; bracketed cornices and
 * pediments for false fronts; fascias and bargeboards; chimney caps; steps; shutters; Doric columns.
 *
 * Each piece has two levels of detail (LOD 0 with bevelled edges and full profiles, LOD 1 lighter). The building
 * code places pieces through its local frame (L.piece(name, x, y, z, { ry, sx, sy, sz, paint })); buildKitMeshes()
 * then merges every building's pieces per material, under a THREE.LOD per building (LOD 0 close, LOD 1 beyond
 * TUNING.lodDistance), or straight into the town's meshes on Low. Without the file (or before it loads) every
 * builder falls back to its boxes, so nothing depends on it.
 *
 * Kit UVs are in metres; each piece takes its material's tile size from the town kit when it's placed.
 */
export const TUNING = { lodDistance: { low: 0, medium: 35, high: 50 }, farShadows: false, enabled: true };
export const KIT = { loaded: false, version: 0, pieces: new Map(), stats: { bytes: 0, ms: 0, pieces: 0 } };
const URL_KIT = new URL('../../assets/buildings/kit.sdk', import.meta.url);
const NO_SHADOW = new Set(['glass', 'glassIn']); // panes are too thin to cast anything worth a shadow pass

/** Parses a kit file (ArrayBuffer) into { name: { lods: [[{ mat, geometry }]], meta } }. Exported for the tests. */
export function parseKit(buf) {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'SDK1') throw new Error(`not a kit file (${magic})`);
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), base = 8 + hl;
  const out = new Map();
  for (const [name, P] of Object.entries(head.pieces)) {
    const lods = P.lods.map((L) => L.groups.map((g) => {
      const pos = new Float32Array(buf, base + g.position, g.count * 3), uv = new Float32Array(buf, base + g.uv, g.count * 2);
      const n8 = new Int8Array(buf, base + g.normal, g.count * 4), nrm = new Float32Array(g.count * 3);
      for (let i = 0; i < g.count; i++) { nrm[i * 3] = n8[i * 4] / 127; nrm[i * 3 + 1] = n8[i * 4 + 1] / 127; nrm[i * 3 + 2] = n8[i * 4 + 2] / 127; }
      const idx = g.indexType === 'u16' ? new Uint16Array(buf, base + g.index, g.indexCount) : new Uint32Array(buf, base + g.index, g.indexCount);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv.slice(), 2));
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); // u32 so every kit and box geometry merges alike
      return { mat: g.mat, geometry: geo, tris: g.indexCount / 3 };
    }));
    const { lods: _l, ...meta } = P;
    out.set(name, { lods, meta, tris: P.lods.map((L) => L.tris), bounds: P.lods.map((L) => L.bounds) });
  }
  return { version: head.version, pieces: out };
}

/** Loads the kit once (Game.initModules calls this before the towns are built). Missing file: boxes everywhere. */
export async function preloadBuildingKit() {
  if (KIT.loaded || !TUNING.enabled) return KIT;
  const t0 = performance.now();
  try {
    const res = await fetch(URL_KIT);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer(), k = parseKit(buf);
    KIT.pieces = k.pieces; KIT.version = k.version; KIT.loaded = true;
    KIT.stats = { bytes: buf.byteLength, ms: Math.round(performance.now() - t0), pieces: k.pieces.size };
    console.info(`[kit] ${k.pieces.size} building parts (${(buf.byteLength / 1024).toFixed(0)} KB) in ${KIT.stats.ms} ms`);
  } catch (err) { console.info('[kit] no building kit; boxes it is', err?.message || err); }
  return KIT;
}

/** Is this piece available? (Builders keep their boxes when it isn't.) */
export const hasPiece = (name) => KIT.loaded && KIT.pieces.has(name);

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();
/**
 * Records one piece in a builder, in a building's frame L (Buildings.frame). t: { rx, ry, rz, sx, sy, sz, paint,
 * trim, shadow }. Returns false (and records nothing) when the piece isn't loaded.
 */
export function placePiece(B, L, name, x, y, z, t = {}) {
  if (!hasPiece(name)) return false;
  _e.set(t.rx || 0, t.ry || 0, t.rz || 0, 'YXZ'); _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(t.sx || 1, t.sy || 1, t.sz || 1));
  const m = new THREE.Matrix4().multiplyMatrices(L.M, _m);
  (B.kitPieces || (B.kitPieces = [])).push({ name, m, L, paint: t.paint || 'paintWhite', trim: t.trim || 'trim' });
  return true;
}

/** Which LOD levels this device builds: [near, far] (far may be null). */
export function kitLevels(tier = DETAIL.tier) { return tier === 'low' ? [1, null] : [0, 1]; }

/**
 * Merges the pieces recorded in builder B into `group` (one LOD per building, or plain meshes on Low), using the
 * town kit's materials and tile sizes. Clears the record. @returns the triangle count of the near level
 */
export function buildKitMeshes(B, group, kit, tier = DETAIL.tier) {
  const list = B.kitPieces; B.kitPieces = [];
  if (!list?.length || !KIT.loaded) return 0;
  const [near, far] = kitLevels(tier);
  if (far === null) return mergeLevel(group, list, near, kit, null, true); // Low: one mesh per material for the whole area, no LODs
  const byL = new Map();
  for (const p of list) { if (!byL.has(p.L)) byL.set(p.L, []); byL.get(p.L).push(p); }
  let tris = 0;
  for (const [L, ps] of byL) {
    const lod = new THREE.LOD(); lod.name = 'kit LOD'; lod.position.set(L.x, L.y, L.z);
    const a = new THREE.Group(), b = new THREE.Group();
    tris += mergeLevel(a, ps, near, kit, lod.position, true);
    mergeLevel(b, ps, far, kit, lod.position, TUNING.farShadows);
    lod.addLevel(a, 0); lod.addLevel(b, TUNING.lodDistance[tier] || 45);
    group.add(lod);
  }
  return tris;
}

/** One level: every piece's geometry for that LOD, by material, merged into meshes under `parent`. */
function mergeLevel(parent, ps, level, kit, origin, shadows) {
  const byKey = new Map();
  for (const p of ps) {
    const P = KIT.pieces.get(p.name); if (!P) continue;
    for (const g of P.lods[Math.min(level, P.lods.length - 1)]) {
      const key = g.mat === 'paint' ? p.paint : g.mat === 'trim' ? p.trim : g.mat;
      const geo = g.geometry.clone(), metres = kit.tex?.[key]?.userData?.metres ?? 1;
      if (metres !== 1) { const uv = geo.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / metres, uv.getY(i) / metres); }
      geo.applyMatrix4(p.m);
      if (origin) geo.translate(-origin.x, -origin.y, -origin.z);
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(geo);
    }
  }
  let tris = 0;
  for (const [key, geos] of byKey) {
    const merged = mergeGeometries(geos, false); for (const g of geos) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, kit.materials?.[key] || kit.materials?.trim);
    mesh.castShadow = shadows && !NO_SHADOW.has(key); mesh.receiveShadow = true; mesh.name = `kit ${key}`;
    parent.add(mesh);
    tris += merged.index.count / 3;
  }
  return tris;
}

/** A piece's geometry (one LOD, all its materials merged) for instancing, e.g. door leaves. Null without the kit. */
export function pieceGeometry(name, level = kitLevels()[0]) {
  const P = KIT.pieces.get(name); if (!P) return null;
  const geos = P.lods[Math.min(level, P.lods.length - 1)].map((g) => g.geometry.clone());
  const merged = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
  merged?.computeBoundingSphere();
  return merged;
}
