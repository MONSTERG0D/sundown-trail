import * as THREE from 'three';
import { PropBuilder } from '../world/props/Kit.js';
import { wheelGeometry } from './RollingStock.js';
import { mergeGeometries } from '../world/props/Kit.js';
import { hasKitVehicle, kitBuggy, kitRunabout, kitEngine, kitCoach, kitWagon } from './VehicleKit.js';
import { applyBaked } from '../render/BakedMaps.js';

/**
 * Road and lake vehicles (Part 18): the Concord stagecoach, freight wagons (covered, lumber, ore, farm), the steam
 * traction engine and the stern-wheel paddle steamer. Same conventions as the rolling stock: built in the vehicle's
 * frame (+X forward, +Y up, +Z to the right, origin on the ground between the axles), static parts merged per
 * material, wheels returned separately so they can turn. Each builder returns { group, wheels, seats, parts }.
 */
const _geoCache = new Map();
const cache = (k, make) => { if (!_geoCache.has(k)) { const g = make(); g.userData.cached = true; _geoCache.set(k, g); } return _geoCache.get(k); }; // Part 22: shared, never disposed with a vehicle
const wheelGeo = (r) => cache(r.toFixed(2), () => wheelGeometry(r, r > 0.6 ? 14 : 12, true, false));
/** Part 22: a rubber tyre (a torus round the rim) and a ring of diagonal strakes, cached by size. */
const tyreGeo = (r, tube) => cache(`t${r.toFixed(2)}|${tube}`, () => new THREE.TorusGeometry(r - tube * 0.35, tube, 8, 32));
const strakeGeo = (r) => cache(`s${r.toFixed(2)}`, () => {
  const parts = [];
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, g = new THREE.BoxGeometry(0.05, 0.045, 0.2); g.rotateY(0.6); g.translate(0, r + 0.02, 0); g.rotateZ(a); parts.push(g); }
  const m = mergeGeometries(parts, false); for (const g of parts) g.dispose(); return m;
});

function vehicle(kit, name) {
  const B = new PropBuilder({ tex: kit.tex, materials: kit.materials });
  const v = { name, B, wheels: [], seats: [], parts: {}, lamps: [], stacks: [] };
  v.box = (key, w, h, d, x, y, z, t = {}) => B.box(key, w, h, d, { ...t, x, y, z });
  v.cylX = (key, r, x0, x1, y, z = 0, segs = 16) => B.cyl(key, r, r, x1 - x0, { x: x0, y, z, rz: -Math.PI / 2 }, segs);
  v.cylZ = (key, r, z0, z1, x, y, segs = 16) => B.cyl(key, r, r, z1 - z0, { x, y, z: z0, rx: Math.PI / 2 }, segs);
  v.post = (key, r0, r1, h, x, y, z, segs = 10) => B.cyl(key, r0, r1, h, { x, y, z }, segs);
  v.wheel = (x, z, r, mat = 'wood', steer = false, more = {}) => v.wheels.push({ x, z, r, mat, steer, ...more }); // Part 22: more = { geo, tyre, strakes }
  v.seat = (x, y, z, role, yaw = 0) => v.seats.push({ x, y, z, role, yaw });
  v.lettering = (mat, w, h, x, y, halfW) => { const key = `letter_${mat.uuid}`; kit.materials[key] = mat; for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(w, h); if (s < 0) g.rotateY(Math.PI); B.geometry(key, g, { x, y, z: s * (halfW + 0.012) }); } };
  return v;
}

/** Wraps a built vehicle into a group with turning wheel meshes (Part 24b: a kit-built vehicle comes finished). */
export function finishVehicle(v, kit) {
  if (v.kit) return v;
  const group = new THREE.Group(); group.name = v.name;
  const body = new THREE.Group(); body.name = `${v.name} body`; group.add(body);
  v.tris = v.B.build(body, v.name);
  body.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  v.wheelMeshes = v.wheels.map((w) => {
    const m = new THREE.Mesh(w.geo || wheelGeo(w.r), kit.materials[w.mat] || kit.materials.wood);
    m.position.set(w.x, w.r, w.z); if (w.z < 0) m.rotation.y = Math.PI; m.castShadow = true;
    // Part 22: a rubber tyre round the rim, and diagonal strakes on a traction engine's drivers (they turn with it)
    if (w.tyre) { const t = new THREE.Mesh(tyreGeo(w.r, w.tyre), kit.materials.rubber || kit.materials.black); t.castShadow = true; m.add(t); }
    if (w.strakes) { const t = new THREE.Mesh(strakeGeo(w.r), kit.materials.steel || kit.materials.iron); t.castShadow = true; m.add(t); }
    const pivot = new THREE.Group(); pivot.position.set(w.x, 0, 0); m.position.x = 0; pivot.add(m);
    group.add(pivot); return { mesh: m, pivot, ...w };
  });
  v.group = group; v.body = body;
  return v;
}

/** The Concord stagecoach: red body on leather thoroughbraces, yellow running gear, driver's box, roof rack, rear boot. */
export function buildStagecoach(kit, opts = {}) {
  if (hasKitVehicle('coach')) { const k = kitCoach(kit, opts, paintKey); if (k) return k; } // Part 24b: the Blender model
  const v = vehicle(kit, 'Stagecoach');
  const by = 1.05;
  // running gear: perch, axles, springs (thoroughbraces) and the pole for the team
  v.box('stage', 3.2, 0.12, 0.14, -0.1, 0.72, 0); v.cylZ('iron', 0.05, -0.95, 0.95, 1.1, 0.55); v.cylZ('iron', 0.06, -0.95, 0.95, -1.25, 0.75);
  for (const z of [-0.62, 0.62]) { v.box('leather', 2.7, 0.06, 0.12, -0.1, by - 0.02, z, { rz: 0.02 }); v.box('stage', 0.12, 0.42, 0.12, 1.15, 0.82, z); v.box('stage', 0.12, 0.42, 0.12, -1.35, 0.92, z); }
  v.box('stage', 2.7, 0.08, 0.08, 2.55, 0.62, 0, { rz: 0.06 }); v.box('stage', 0.08, 0.08, 1.1, 1.3, 0.6, 0);
  // the body: egg-shaped from boxes, with a curved bottom
  v.box('red', 2.25, 1.25, 1.52, 0, by + 0.82, 0); v.box('red', 1.9, 0.25, 1.4, 0, by + 0.12, 0); v.box('red', 2.5, 0.12, 1.56, 0, by + 1.47, 0);
  for (const s of [-1, 1]) { v.box('red', 0.2, 1.1, 1.5, s * 1.18, by + 0.85, 0, { rz: s * -0.12 }); }
  for (const z of [-1, 1]) {
    v.box('stage', 2.3, 0.05, 0.03, 0, by + 1.38, z * 0.77); v.box('stage', 2.3, 0.05, 0.03, 0, by + 0.25, z * 0.77);
    v.box('glass', 0.55, 0.5, 0.02, 0, by + 1.05, z * 0.765); v.box('wood', 0.75, 1.05, 0.02, 0, by + 0.8, z * 0.77);
    v.box('glass', 0.35, 0.45, 0.02, 0.78, by + 1.05, z * 0.765); v.box('glass', 0.35, 0.45, 0.02, -0.78, by + 1.05, z * 0.765);
  }
  v.lettering(kit.lettering('OVERLAND STAGE', 'U.S. MAIL', '#e8c56a'), 1.9, 0.26, 0, by + 1.58, 0.79);
  // driver's box and footboard up front, roof rail and luggage, leather-covered rear boot
  v.box('stage', 0.7, 0.55, 1.5, 1.35, by + 1.25, 0); v.box('leather', 0.55, 0.12, 1.4, 1.3, by + 1.58, 0); v.box('leather', 0.1, 0.45, 1.4, 1.05, by + 1.8, 0);
  v.box('stage', 0.6, 0.06, 1.45, 1.85, by + 0.85, 0, { rz: -0.4 });
  for (const z of [-0.7, 0.7]) v.box('iron', 2.1, 0.04, 0.04, -0.2, by + 1.72, z); for (const x of [-1.2, 0.8]) v.box('iron', 0.04, 0.04, 1.4, x, by + 1.72, 0);
  v.box('canvas', 1.1, 0.4, 1.1, -0.45, by + 1.75, 0); v.box('wood', 0.6, 0.35, 0.5, 0.35, by + 1.72, 0.25); v.box('leather', 0.45, 0.3, 0.4, 0.3, by + 1.7, -0.35);
  v.box('leather', 0.75, 0.9, 1.4, -1.55, by + 0.55, 0, { rz: 0.12 });
  for (const z of [-0.85, 0.85]) { v.box('black', 0.16, 0.25, 0.16, 1.65, by + 1.4, z); v.box('lamp', 0.1, 0.14, 0.1, 1.74, by + 1.4, z); }
  v.lamps.push(new THREE.Vector3(1.75, by + 1.4, 0.85), new THREE.Vector3(1.75, by + 1.4, -0.85));
  // wheels: front 0.55, rear 0.78 (painted yellow)
  for (const z of [-0.9, 0.9]) { v.wheel(1.1, z, 0.55, 'stage', true); v.wheel(-1.25, z, 0.78, 'stage'); }
  v.seat(1.3, by + 1.52, -0.38, 'driver'); v.seat(1.3, by + 1.52, 0.38, 'guard');
  v.seat(0.55, by + 0.25, 0.4, 'passenger', Math.PI); v.seat(-0.55, by + 0.25, -0.4, 'passenger'); v.seat(0.55, by + 0.25, -0.4, 'passenger', Math.PI); v.seat(-0.55, by + 0.25, 0.4, 'passenger');
  for (const x of [0.55, -0.55]) for (const z of [-1, 1]) v.box('leather', 0.4, 0.5, 1.3, x + Math.sign(x) * 0.25, by + 0.55, 0); // benches facing each other
  v.parts.pole = { x: 3.9, y: 0.6 }; v.parts.door = { x: 0, y: 0.7, z: 0.95 };
  v.team = { pairs: 2, breed: 'quarter', spacing: 2.6, front: 3.6, lateral: 0.62 };
  v.length = 4.2; v.width = 2.0; v.height = by + 2.0;
  void opts;
  return v;
}

/** Freight wagons. kind: 'covered' | 'lumber' | 'ore' | 'farm'. */
export function buildWagon(kit, kind = 'covered', opts = {}) {
  if (hasKitVehicle('wagon')) { const k = kitWagon(kit, kind); if (k) return k; } // Part 24b: the Blender model
  const v = vehicle(kit, `${kind} wagon`);
  const bedY = 0.95, L = kind === 'ore' ? 3.4 : 3.9, W = 1.35;
  v.box('wood', L + 0.2, 0.12, W, 0, bedY, 0); v.cylZ('iron', 0.05, -0.85, 0.85, L * 0.32, 0.5); v.cylZ('iron', 0.06, -0.85, 0.85, -L * 0.33, 0.66);
  v.box('grey', L * 0.9, 0.1, 0.12, 0, 0.62, 0); v.box('grey', 2.6, 0.08, 0.08, L * 0.32 + 1.6, 0.52, 0, { rz: 0.08 });
  if (kind === 'covered' || kind === 'farm') {
    for (const z of [-1, 1]) v.box('barn', L, 0.65, 0.06, 0, bedY + 0.38, z * W / 2);
    for (const s of [-1, 1]) v.box('barn', 0.06, 0.65, W, s * L / 2, bedY + 0.38, 0);
  }
  if (kind === 'covered') { // canvas over hickory bows
    for (let i = 0; i < 5; i++) { const x = -L / 2 + 0.3 + i * (L - 0.6) / 4; const g = new THREE.TorusGeometry(0.78, 0.035, 5, 14, Math.PI); g.rotateY(Math.PI / 2); v.B.geometry('wood', g, { x, y: bedY + 0.7, z: 0 }); }
    const c = new THREE.CylinderGeometry(0.8, 0.8, L - 0.2, 14, 1, true, -Math.PI / 2, Math.PI); c.rotateZ(Math.PI / 2); v.B.geometry('canvas', c, { x: 0, y: bedY + 0.72, z: 0 });
    v.box('wood', 0.5, 0.4, 0.4, -L / 2 - 0.25, bedY + 0.2, 0.3); v.post('iron', 0.18, 0.18, 0.4, -L / 2 - 0.25, bedY - 0.3, -0.35); // a box and a water barrel
  } else if (kind === 'lumber') {
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) v.box('wood', L + 0.5, 0.06, 0.32, 0, bedY + 0.1 + k * 0.07, -0.5 + i * 0.33);
    for (let i = 0; i < 3; i++) v.cylX('barkOak', 0.2, -L / 2 - 0.4, L / 2 + 0.4, bedY + 0.45, -0.38 + i * 0.38, 10);
    v.box('rope', 0.06, 0.5, W + 0.1, 0.6, bedY + 0.4, 0); v.box('rope', 0.06, 0.5, W + 0.1, -0.8, bedY + 0.4, 0);
  } else if (kind === 'ore') {
    for (const z of [-1, 1]) v.box('wood', L, 0.7, 0.08, 0, bedY + 0.42, z * W / 2, { rx: z * 0.14 });
    for (const s of [-1, 1]) v.box('wood', 0.08, 0.7, W + 0.2, s * L / 2, bedY + 0.42, 0);
    v.box('ore', L - 0.2, 0.35, W - 0.1, 0, bedY + 0.55, 0); for (let i = 0; i < 8; i++) v.box('ore', 0.35, 0.25, 0.35, -L / 2 + 0.5 + (i % 4) * 0.8, bedY + 0.78, -0.3 + Math.floor(i / 4) * 0.6, { ry: i, rx: i * 0.5 });
  } else if (kind === 'farm') {
    v.box('hay', L - 0.2, 0.7, W - 0.1, 0, bedY + 0.75, 0); v.box('hay', L - 0.6, 0.4, W - 0.3, 0, bedY + 1.2, 0);
  }
  v.box('wood', 0.4, 0.08, W, L / 2 - 0.2, bedY + 0.75, 0); v.box('wood', 0.08, 0.35, W, L / 2 - 0.35, bedY + 0.95, 0); // the seat
  for (const z of [-0.85, 0.85]) { v.wheel(L * 0.32, z, 0.5, 'wood', true); v.wheel(-L * 0.33, z, 0.66, 'wood'); }
  v.seat(L / 2 - 0.2, bedY + 0.8, -0.3, 'driver'); v.seat(L / 2 - 0.2, bedY + 0.8, 0.3, kind === 'covered' ? 'passenger' : 'none');
  v.team = { pairs: kind === 'ore' || kind === 'lumber' ? 2 : 1, breed: 'draft', spacing: 2.7, front: L * 0.32 + 2.5, lateral: 0.66 };
  v.length = L + 0.4; v.width = 1.9; v.height = bedY + (kind === 'covered' ? 1.6 : 1.2);
  void opts;
  return v;
}

/**
 * The steam traction engine: a road locomotive with big rear drivers, a flywheel, a canopy and the driver's footplate.
 * Part 22: `look` from the engine works (data/garage.js): { paint, canopy, strakes, rubber }.
 */
export function buildTractionEngine(kit, look = {}) {
  if (hasKitVehicle('engine')) { const k = kitEngine(kit, look, paintKey); if (k) return k; } // Part 24b: the Blender model
  const v = vehicle(kit, 'Traction engine');
  const RED = look.paint ? paintKey(kit, look.paint) : 'red';
  // boiler along X (smokebox forward), firebox at the back, chimney up front
  v.cylX('jacket', 0.5, -0.6, 2.2, 1.45, 0, 18); v.cylX('black', 0.53, 2.2, 2.75, 1.45, 0, 18); v.box('black', 0.06, 0.95, 0.95, 2.77, 1.45, 0);
  for (const x of [-0.2, 0.7, 1.6]) v.cylX('brass', 0.512, x, x + 0.07, 1.45, 0, 18);
  v.box('jacket', 1.0, 1.15, 1.1, -1.0, 1.35, 0);
  v.post('black', 0.17, 0.15, 1.9, 2.45, 1.9, 0, 12); v.post('brass', 0.21, 0.21, 0.1, 2.45, 3.8, 0, 12); v.stacks.push(new THREE.Vector3(2.45, 3.9, 0));
  // cylinder and crosshead on top, the flywheel on the right side, gearing to the rear axle
  v.cylX('black', 0.2, 0.9, 1.7, 2.05, 0.18, 12); v.box('steel', 1.0, 0.06, 0.12, 0.35, 2.05, 0.18);
  v.box('black', 0.25, 0.6, 0.25, 0.4, 2.25, -0.3); v.post('brass', 0.08, 0.08, 0.35, 0.4, 2.55, -0.3, 8); // governor
  v.parts.flywheel = { x: 0.1, y: 1.95, z: 0.75, r: 0.62 };
  for (const z of [-0.55, 0.55]) v.box('black', 0.4, 0.7, 0.12, -1.15, 1.0, z);
  v.box('iron', 0.5, 0.5, 0.5, -1.0, 0.9, 0.55);
  // footplate, coal bunker, water tank, canopy on four posts, steering wheel
  v.box('iron', 1.1, 0.08, 1.6, -1.85, 0.75, 0); v.box('black', 0.6, 0.8, 1.5, -2.25, 1.15, 0); v.box('coal', 0.5, 0.25, 1.3, -2.25, 1.6, 0);
  if (look.canopy !== false) {
    for (const [x, z] of [[-2.4, -0.85], [-2.4, 0.85], [2.0, -0.85], [2.0, 0.85]]) v.box('black', 0.06, 2.4, 0.06, x, 1.9 + (x > 0 ? 0.2 : 0), z);
    v.box('wood', 4.7, 0.06, 1.95, -0.2, 3.15, 0, { rz: -0.04 }); v.box(RED, 4.75, 0.08, 0.06, -0.2, 3.12, 0.98, { rz: -0.04 }); v.box(RED, 4.75, 0.08, 0.06, -0.2, 3.12, -0.98, { rz: -0.04 });
  } else { v.box('iron', 0.05, 0.9, 0.05, -2.45, 1.6, -0.75); v.box('iron', 0.05, 0.9, 0.05, -2.45, 1.6, 0.75); v.box('iron', 0.05, 0.05, 1.5, -2.45, 2.05, 0); } // a hand rail round the footplate
  v.post('iron', 0.03, 0.03, 0.9, -1.45, 0.8, 0.45, 6); v.parts.steer = { x: -1.45, y: 1.72, z: 0.45 };
  v.box('brass', 0.12, 0.12, 0.12, -1.1, 2.1, -0.2); // whistle
  v.lettering(kit.lettering('No. 7  IRONHORN', '', '#e8c56a'), 1.4, 0.22, 0.8, 1.45, 0.52);
  // front axle on a pivot, wheels
  v.box('black', 0.3, 0.3, 1.2, 2.1, 0.75, 0);
  for (const z of [-0.95, 0.95]) v.wheel(2.1, z, 0.58, 'black', true, { tyre: look.rubber ? 0.05 : 0 });
  for (const z of [-0.95, 0.95]) v.wheel(-1.15, z, 0.95, RED, false, { tyre: look.rubber ? 0.06 : 0, strakes: !!look.strakes });
  v.parts.paint = RED;
  v.seat(-1.8, 0.79, 0.3, 'driver'); v.seat(-1.9, 0.79, -0.4, 'fireman');
  v.length = 5.6; v.width = 2.4; v.height = 3.3;
  return v;
}

/** The stern-wheel paddle steamer: hull, main deck with cabins, hurricane deck, pilot house, twin stacks, the wheel. */
export function buildSteamboat(kit, opts = {}) {
  const v = vehicle(kit, 'Paddle steamer');
  const L = 21, W = 6.4, deck = 0.9, name = opts.name || 'Mirror Lake Belle';
  // hull: a flat-bottomed scow with a raked bow
  v.box('white', L - 3, 1.3, W, -1.5, 0.25, 0); v.box('white', 3, 1.3, W - 1.2, L / 2 - 1.5, 0.35, 0, { rz: 0.1 });
  for (const z of [-1, 1]) v.box('white', 3.4, 1.3, 0.6, L / 2 - 1.6, 0.35, z * (W / 2 - 0.9), { ry: -z * 0.35 });
  v.box('red', L - 2.5, 0.12, W + 0.04, -1.3, -0.25, 0);
  v.box('wood', L - 1, 0.1, W, -0.5, deck, 0); // main deck
  // main-deck cabin with windows and doors
  v.box('white', 11, 2.1, W - 1.4, -2.5, deck + 1.05, 0);
  for (let i = 0; i < 8; i++) for (const z of [-1, 1]) v.box('glass', 0.6, 0.8, 0.03, -7.5 + i * 1.4, deck + 1.35, z * (W / 2 - 0.69));
  v.box('wood', 0.9, 1.9, 0.04, 2.95, deck + 0.95, 0);
  // hurricane deck, railings, posts
  const hd = deck + 2.2;
  v.box('white', 15, 0.12, W + 0.4, -2, hd, 0);
  for (const z of [-1, 1]) { v.box('white', 15, 0.05, 0.05, -2, hd + 0.95, z * (W / 2 + 0.15)); for (let x = -9.4; x <= 5.4; x += 0.8) v.box('white', 0.04, 0.95, 0.04, x, hd + 0.47, z * (W / 2 + 0.15)); }
  for (const z of [-1, 1]) { v.box('white', L - 2, 0.05, 0.05, -0.5, deck + 0.9, z * (W / 2 - 0.05)); for (let x = -10; x <= 8.5; x += 2.2) v.box('white', 0.08, 2.2, 0.08, x, deck + 1.1, z * (W / 2 - 0.05)); }
  // texas deck cabin, pilot house with windows all round
  v.box('white', 5, 1.6, 3, -3, hd + 0.86, 0); v.box('red', 5.3, 0.1, 3.3, -3, hd + 1.7, 0);
  v.box('white', 2, 1.5, 2, 0.5, hd + 0.85, 0); v.box('glass', 2.02, 0.7, 1.6, 0.5, hd + 1.1, 0); v.box('red', 2.4, 0.12, 2.4, 0.5, hd + 1.64, 0);
  v.box('brass', 0.08, 0.4, 0.08, 0.5, hd + 1.9, 0);
  // twin stacks ahead of the pilot house, with crowns
  for (const z of [-1.1, 1.1]) { v.post('black', 0.32, 0.32, 5.2, 2.6, hd, z, 12); v.post('black', 0.34, 0.5, 0.5, 2.6, hd + 5.2, z, 12); v.stacks.push(new THREE.Vector3(2.6, hd + 5.8, z)); }
  v.box('iron', 0.06, 0.06, 2.2, 2.6, hd + 4.6, 0);
  // bow: capstan, jackstaff with a flag, a gangplank on a boom
  v.post('iron', 0.25, 0.25, 0.5, L / 2 - 1.8, deck, 0, 10); v.post('wood', 0.05, 0.05, 3, L / 2 - 0.3, deck, 0, 6); v.box('red', 0.8, 0.5, 0.02, L / 2 + 0.1, deck + 2.6, 0);
  v.box('wood', 4.5, 0.08, 1.0, L / 2 + 0.8, deck + 0.9, 0, { rz: 0.35 });
  // stern wheel housing; the wheel itself turns (parts.wheel)
  v.box('wood', 0.3, 0.3, W + 0.6, -L / 2 + 0.2, deck + 0.3, 0); for (const z of [-1, 1]) { v.box('wood', 4, 0.25, 0.25, -L / 2 - 1.2, deck + 0.35, z * (W / 2 - 0.2)); v.box('wood', 0.25, 2.4, 0.25, -L / 2 - 1.8, deck + 0.4, z * (W / 2 - 0.2)); }
  v.parts.wheel = { x: -L / 2 - 1.8, y: deck + 0.4, r: 1.9, width: W - 0.8 };
  v.lettering(kit.lettering(name.toUpperCase(), '', '#a52a1c'), 7, 0.6, -2.5, deck + 2.5, W / 2 + 0.2);
  v.seat(-6, deck + 0.05, 1.6, 'passenger', Math.PI / 2); v.seat(-4, deck + 0.05, -1.6, 'passenger', -Math.PI / 2); v.seat(4.5, deck + 0.05, 0, 'deck');
  v.seat(-2, hd + 0.1, -1.2, 'rail', -Math.PI / 2); v.seat(0.5, hd + 0.15, 0, 'pilot');
  v.length = L + 4; v.width = W; v.height = hd + 6;
  return v;
}

/** The turning stern wheel: hub, spokes and buckets, axis along Z. */
export function paddleWheel(kit, r, width) {
  const B = new PropBuilder({ tex: kit.tex, materials: kit.materials });
  for (const z of [-width / 2, width / 2, 0]) { const t = new THREE.TorusGeometry(r * 0.75, 0.05, 5, 18); B.geometry('red', t, { z }); }
  B.cyl('iron', 0.18, 0.18, width + 0.6, { rx: Math.PI / 2, z: -(width + 0.6) / 2 }, 10);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    B.box('wood', 0.08, 0.5, width, { x: Math.cos(a) * r, y: Math.sin(a) * r, rz: a });
    for (const z of [-width / 2, width / 2]) B.box('red', 0.06, r, 0.06, { x: Math.cos(a) * r / 2, y: Math.sin(a) * r / 2, z, rz: a + Math.PI / 2 });
  }
  const g = new THREE.Group(); g.name = 'stern wheel'; B.build(g, 'stern wheel');
  return g;
}

// ---------------------------------------------------------------- Part 22: the garage's vehicles
/**
 * A painted enamel in a chosen colour, cached on the kit under a material key the builders can use. When the baked
 * white enamel is loaded the clone keeps its maps and is tinted (the bake is a little below white, so lift it).
 */
export function paintKey(kit, hex, base = 'white') {
  const key = `paint_${base}_${String(hex).replace('#', '')}`;
  if (!kit.materials[key]) {
    let m;
    if (base === 'gloss') { // fresh varnished coach paint (Part 24b: the baked carriage paint, tinted, when it's loaded)
      m = new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.3, metalness: 0.05, envMapIntensity: 0.95 });
      if (applyBaked(m, 'carriage_paint')) { m.color.set(hex).multiplyScalar(1.1); m.envMapIntensity = 1.0; kit.tex[key] = { userData: { metres: 1.0 } }; }
    }
    else { const src = kit.materials[base] || kit.materials.red, c = new THREE.Color(hex); m = src.clone(); if (src.userData?.baked) c.multiplyScalar(1.12); m.color.copy(c); m.userData = { ...src.userData }; if (kit.tex[base] && !kit.tex[key]) kit.tex[key] = kit.tex[base]; }
    m.name = key; m.userData.sdExtra = true;
    kit.materials[key] = m;
  }
  return key;
}

/**
 * A light carriage wheel (axis along Z): a thin felloe and tyre, a hub and wooden spokes, or many fine wire spokes
 * laced from both flanges of the hub. Cached by size and kind.
 */
export function carriageWheelGeometry(r, { spokes = 14, wire = false, heavy = false } = {}) {
  return cache(`cw${r.toFixed(2)}|${spokes}|${wire}|${heavy}`, () => carriageWheel(r, spokes, wire, heavy));
}
function carriageWheel(r, spokes, wire, heavy) {
  const parts = [], tw = heavy ? 0.07 : 0.05;
  const tread = new THREE.CylinderGeometry(r, r, tw, 32, 1, true); tread.rotateX(Math.PI / 2); parts.push(tread);
  parts.push(new THREE.TorusGeometry(r - 0.028, heavy ? 0.034 : 0.026, 6, 32));
  const hub = new THREE.CylinderGeometry(r * 0.1, r * 0.13, heavy ? 0.2 : 0.16, 12); hub.rotateX(Math.PI / 2); parts.push(hub);
  if (wire) {
    const n = 32, len = r * 0.9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, side = i % 2 ? 1 : -1, sp = new THREE.BoxGeometry(0.007, len, 0.007);
      sp.translate(0, len / 2 + r * 0.06, 0); sp.rotateX(side * 0.07); sp.rotateZ(a + side * 0.12); sp.translate(0, 0, side * 0.022); parts.push(sp);
    }
  } else {
    const w = heavy ? 0.05 : 0.032;
    for (let i = 0; i < spokes; i++) { const sp = new THREE.BoxGeometry(w, r * 0.86, w * 0.9); sp.translate(0, r * 0.5, 0); sp.rotateZ((i / spokes) * Math.PI * 2); parts.push(sp); }
  }
  for (const g of parts) for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
  const merged = mergeGeometries(parts, false); for (const g of parts) g.dispose();
  return merged;
}

/** A double-sided copy of a material (hoods and canopies are seen from inside too). */
function doubleSided(kit, base) {
  const key = `${base}_ds`;
  if (!kit.materials[key]) { const m = kit.materials[base].clone(); m.side = THREE.DoubleSide; m.userData = { ...m.userData, sdExtra: true }; kit.materials[key] = m; if (kit.tex[base]) kit.tex[key] = kit.tex[base]; }
  return key;
}
/** A folding hood's leather: half a cylinder along X arching over +Y, `r` across, `len` long, `rise` × r high. */
function hoodShell(r, len, rise) {
  const g = new THREE.CylinderGeometry(r, r, len, 18, 1, true, -Math.PI / 2, Math.PI);
  g.rotateZ(Math.PI / 2); g.rotateX(-Math.PI / 2); g.scale(1, rise, 1);
  return g;
}
/** A bent rod through points in the vehicle frame (shafts, hood bows, the tiller). */
const rodPath = (v, key, pts, r, segs = 6) => v.B.tube(key, pts, r, segs);

/**
 * The buggy from Nyberg's carriage works. look: { body: 'pianobox' | 'runabout' | 'surrey', paint, gear, top: 'none' |
 * 'hood' | 'fringe', tyres: 'steel' | 'rubber' | 'heavy', lamps }. The shafts and the singletree are built into
 * `v.foreB`, a second builder whose origin is the fifth-wheel kingpin over the front axle, so they swing with the
 * steering; the harness horse walks at `v.parts.horse` ahead of the kingpin.
 */
export function buildBuggy(kit, look = {}) {
  if (hasKitVehicle('buggy')) { const k = kitBuggy(kit, look, paintKey); if (k) return k; } // Part 24b: the Blender model
  const body = look.body || 'pianobox', surrey = body === 'surrey', light = body === 'runabout';
  const v = vehicle(kit, surrey ? 'Surrey' : light ? 'Runabout buggy' : 'Buggy');
  const P = paintKey(kit, look.paint || '#1d1c1b', 'gloss'), G = paintKey(kit, look.gear || '#8f1f18', 'gloss');
  const fx = surrey ? 1.08 : light ? 0.72 : 0.8, rx = surrey ? -1.02 : light ? -0.7 : -0.76, heavy = look.tyres === 'heavy';
  const rf = heavy ? 0.49 : 0.46, rr = heavy ? 0.55 : 0.52, tz = 0.72;
  const L = surrey ? 2.35 : light ? 1.2 : 1.62, W = light ? 0.74 : 0.84, by = Math.max(rf, rr) + 0.36, bx = (fx + rx) / 2 + 0.06;
  // running gear: axles on their beds, a reach between them, elliptic springs across each axle
  for (const [x, r] of [[fx, rf], [rx, rr]]) {
    v.cylZ('iron', 0.022, -tz, tz, x, r, 10); v.box(G, 0.08, 0.06, 1.26, x, r + 0.05, 0);
    const spring = new THREE.TorusGeometry(0.4, 0.018, 4, 20); spring.scale(1, 0.24, 1.4); spring.rotateY(Math.PI / 2);
    v.B.geometry('black', spring, { x, y: r + 0.2, z: 0 });
  }
  v.box(G, fx - rx, 0.05, 0.06, (fx + rx) / 2, 0.58, 0);
  v.box('iron', 0.1, 0.02, 0.5, fx, by - 0.02, 0); // the fifth wheel under the body
  // the body: panels, a bead of gear colour along the top edge, a sloping footboard and the leather dash
  const BH = light ? 0.22 : 0.3;
  v.box(P, L, BH, W, bx, by + BH / 2, 0); v.box(G, L + 0.012, 0.022, W + 0.012, bx, by + BH - 0.05, 0);
  v.box(P, 0.36, 0.035, W - 0.04, bx + L / 2 + 0.12, by + 0.06, 0, { rz: -0.32 });
  v.box('leather', 0.035, light ? 0.36 : 0.44, W - 0.02, bx + L / 2 + 0.28, by + 0.3, 0, { rz: -0.28 });
  v.box('iron', 0.02, 0.02, W, bx + L / 2 + 0.34, by + 0.52, 0); // dash rail
  // seats: a cushion on a riser, a padded back with iron arm rails
  const seatAt = surrey ? [bx + 0.42, bx - 0.62] : [bx - L / 2 + (light ? 0.42 : 0.46)];
  for (const sx of seatAt) {
    v.box(P, 0.62, 0.12, W - 0.02, sx, by + BH + 0.06, 0); v.box('leather', 0.6, 0.11, W - 0.08, sx, by + BH + 0.17, 0);
    v.box('leather', 0.07, 0.36, W - 0.08, sx - 0.3, by + BH + 0.4, 0, { rz: 0.14 });
    for (const s of [-1, 1]) rodPath(v, 'iron', [[sx + 0.24, by + BH + 0.24, s * (W / 2 - 0.03)], [sx + 0.05, by + BH + 0.42, s * (W / 2 - 0.02)], [sx - 0.3, by + BH + 0.5, s * (W / 2 - 0.03)]], 0.011, 5);
    v.seat(sx + 0.02, by + BH + 0.22 - 0.44, 0.21, sx === seatAt[0] ? 'driver' : 'passenger'); v.seat(sx + 0.02, by + BH + 0.22 - 0.44, -0.21, 'passenger');
  }
  const top = by + BH + 0.22; // the cushion's top
  if (light) for (let i = 0; i < 7; i++) v.box('iron', 0.012, 0.16, 0.012, bx - L / 2 + 0.1 + i * (L - 0.2) / 6, by + BH + 0.08, W / 2 - 0.01); // spindle sides on the light runabout
  // the top: a folding leather hood on three bows, or a canopy on four posts with a fringe
  const rearSeat = seatAt[seatAt.length - 1];
  if (look.top === 'hood') {
    for (const [k, dx] of [[0, -0.34], [1, -0.14], [2, 0.1]]) {
      const lean = 0.08 * (1 - k * 0.5), h = 0.86 - k * 0.03, x0 = rearSeat + dx;
      rodPath(v, 'black', [[x0, top + 0.02, -W / 2 + 0.02], [x0 - lean, top + h * 0.75, -W / 2 + 0.06], [x0 - lean * 1.2, top + h, 0], [x0 - lean, top + h * 0.75, W / 2 - 0.06], [x0, top + 0.02, W / 2 - 0.02]], 0.012, 5);
    }
    v.B.geometry(doubleSided(kit, 'leather'), hoodShell(W / 2 - 0.02, 0.5, 1.55), { x: rearSeat - 0.16, y: top + 0.18, z: 0 });
    v.box('leather', 0.04, 0.5, W - 0.02, rearSeat - 0.42, top + 0.24, 0, { rz: 0.12 });
  } else if (look.top === 'fringe') {
    const x0 = (surrey ? seatAt[1] : seatAt[0]) - 0.32, x1 = seatAt[0] + 0.42, ch = top + 1.02;
    for (const x of [x0, x1]) for (const s of [-1, 1]) v.box(G, 0.025, ch - by - BH, 0.025, x, (by + BH + ch) / 2, s * (W / 2 - 0.02));
    v.box('canvas', x1 - x0 + 0.24, 0.04, W + 0.2, (x0 + x1) / 2, ch + 0.02, 0);
    v.box(P, x1 - x0 + 0.26, 0.05, W + 0.22, (x0 + x1) / 2, ch + 0.06, 0);
    const n = Math.round((x1 - x0 + 0.24) / 0.06);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) v.box('canvas', 0.022, 0.09, 0.012, x0 - 0.12 + i * (x1 - x0 + 0.24) / n, ch - 0.04, s * (W / 2 + 0.105));
    const m = Math.round((W + 0.2) / 0.06);
    for (let i = 0; i <= m; i++) for (const x of [x0 - 0.12, x1 + 0.12]) v.box('canvas', 0.012, 0.09, 0.022, x, ch - 0.04, -W / 2 - 0.1 + i * (W + 0.2) / m);
  }
  // carriage lamps either side of the dash
  if (look.lamps) for (const s of [-1, 1]) {
    const lx = bx + L / 2 + 0.2, lz = s * (W / 2 + 0.07), ly = by + 0.42;
    v.box('iron', 0.1, 0.02, 0.08, lx, ly - 0.02, s * (W / 2 + 0.03)); v.box('black', 0.11, 0.17, 0.11, lx, ly + 0.08, lz); v.box('lampLit', 0.07, 0.11, 0.115, lx + 0.01, ly + 0.08, lz);
    v.post('black', 0.035, 0.012, 0.08, lx, ly + 0.16, lz, 6); v.lamps.push(new THREE.Vector3(lx + 0.06, ly + 0.08, lz));
  }
  // a whip socket by the driver
  v.post('black', 0.012, 0.012, 0.2, bx + L / 2 - 0.05, by + BH, 0.36, 5); rodPath(v, 'leather', [[bx + L / 2 - 0.05, by + BH + 0.2, 0.36], [bx + L / 2 - 0.1, by + BH + 0.75, 0.38], [bx + L / 2 - 0.32, by + BH + 1.0, 0.4]], 0.007, 4);
  // the shafts and singletree, in the kingpin's frame (they swing with the steering)
  const F = v.foreB = new PropBuilder({ tex: kit.tex, materials: kit.materials });
  for (const s of [-1, 1]) {
    F.tube(G, [[0.12, 0.6, s * 0.36], [0.9, 0.8, s * 0.39], [1.7, 1.04, s * 0.42], [2.6, 1.12, s * 0.42], [3.05, 1.08, s * 0.39]], 0.024, 6);
    F.box('leather', 0.1, 0.12, 0.05, 2.05, 1.12, s * 0.42); // tug loops on the saddle pad's straps
    F.tube('leather', [[2.05, 1.18, s * 0.43], [2.05, 1.5, s * 0.3], [2.05, 1.6, 0]], 0.03, 4); // the backband over the saddle pad
  }
  F.box(G, 0.06, 0.05, 0.84, 0.22, 0.62, 0); F.box(G, 0.05, 0.05, 0.66, 0.5, 0.66, 0); // crossbar, singletree
  for (const s of [-1, 1]) F.tube('leather', [[0.5, 0.66, s * 0.3], [1.2, 0.98, s * 0.3], [2.75, 1.28, s * 0.24]], 0.012, 4); // traces up to the collar
  v.parts.kingpin = fx; v.parts.horse = { along: 1.82, y: 0 }; v.parts.bodyX = bx;
  // wheels: hickory spokes in the gear colour; rubber tyres optional
  const tyre = look.tyres === 'rubber' ? 0.022 : 0;
  for (const z of [-tz, tz]) {
    v.wheel(fx, z, rf, G, true, { geo: carriageWheelGeometry(rf, { spokes: 14, heavy }), tyre });
    v.wheel(rx, z, rr, G, false, { geo: carriageWheelGeometry(rr, { spokes: 16, heavy }), tyre });
  }
  v.team = { pairs: 0, horses: 1, front: fx + 1.82 };
  v.length = L + 0.8; v.width = 1.6; v.height = by + BH + (look.top && look.top !== 'none' ? 1.3 : 0.9);
  v.wheelbase = fx - rx; v.front = fx; v.rear = rx; v.track = tz;
  return v;
}

/**
 * Hamish Doyle's steam runabout (Part 22): a carriage body on a tubular frame, the boiler under the seat, a two-cylinder
 * engine and chain drive to the rear axle, tiller steering, a vent for the exhaust behind. look: { body: 'runabout' |
 * 'tonneau', paint, gear, top: 'none' | 'hood' | 'canopy', wheels: 'wood' | 'wire', boiler: 'standard' | 'high' | 'flash',
 * horn, lamps }.
 */
export function buildMotorCar(kit, look = {}) {
  if (hasKitVehicle('runabout')) { const k = kitRunabout(kit, look, paintKey); if (k) return k; } // Part 24b: the Blender model
  const ton = look.body === 'tonneau', v = vehicle(kit, ton ? 'Steam tonneau' : 'Steam runabout');
  const P = paintKey(kit, look.paint || '#8f1f18', 'gloss'), G = paintKey(kit, look.gear || '#1d1c1b', 'gloss'), wire = look.wheels === 'wire';
  const fx = 0.78, rx = ton ? -1.08 : -0.74, r = wire ? 0.4 : 0.42, tz = 0.66, W = 0.92;
  // frame: two tubes front to back, springs, axles
  for (const s of [-1, 1]) v.cylX('black', 0.025, rx - 0.15, fx + 0.12, 0.62, s * 0.36, 8);
  for (const x of [fx, rx]) { v.cylZ('iron', 0.025, -tz, tz, x, r, 10); const sp = new THREE.TorusGeometry(0.34, 0.016, 4, 18); sp.scale(1, 0.22, 1.25); sp.rotateY(Math.PI / 2); v.B.geometry('black', sp, { x, y: r + 0.12, z: 0 }); }
  // the boiler box under the seat (brass bands on the high-pressure boiler, a brass drum showing on the flash)
  const sx = ton ? -0.05 : -0.12, by = 0.66;
  v.box(P, 0.95, 0.46, W, sx, by + 0.23, 0); v.box(G, 0.96, 0.025, W + 0.01, sx, by + 0.42, 0);
  if (look.boiler === 'high' || look.boiler === 'flash') for (const dx of [-0.3, 0, 0.3]) v.box('brass', 0.035, 0.47, W + 0.012, sx + dx, by + 0.23, 0);
  if (look.boiler === 'flash') { v.cylZ('brass', 0.2, -0.3, 0.3, sx - 0.05, by - 0.05, 14); v.post('brass', 0.07, 0.07, 0.28, sx, by + 0.02, -0.5, 8); }
  v.box('black', 0.5, 0.2, 0.36, sx - 0.15, by - 0.13, 0); // the engine
  v.box('steel', 0.62, 0.03, 0.03, (sx + rx) / 2 - 0.1, r + 0.02, 0.3, { rz: 0.1 }); // chain
  // seat with a padded back and arm rolls
  v.box('leather', 0.6, 0.12, W - 0.08, sx + 0.05, by + 0.52, 0);
  v.box('leather', 0.08, 0.42, W - 0.08, sx - 0.27, by + 0.76, 0, { rz: 0.16 });
  for (const s of [-1, 1]) v.cylX('leather', 0.05, sx - 0.28, sx + 0.25, by + 0.66, s * (W / 2 - 0.05), 8);
  const cushion = by + 0.58;
  v.seat(sx + 0.08, cushion - 0.44, 0.22, 'driver'); v.seat(sx + 0.08, cushion - 0.44, -0.22, 'passenger');
  // front: a curved dash and a sloping footboard over the front axle, the water tank in a box ahead of it
  v.box(P, 0.5, 0.04, W - 0.04, sx + 0.62, by + 0.08, 0, { rz: -0.18 });
  v.box(P, 0.05, 0.42, W - 0.02, sx + 0.88, by + 0.26, 0, { rz: -0.3 });
  v.box(P, 0.32, 0.3, W - 0.12, fx + 0.05, by - 0.02, 0); v.box(G, 0.33, 0.02, W - 0.11, fx + 0.05, by + 0.12, 0);
  // tiller: a post by the driver's knee, a bent handle back toward him
  rodPath(v, 'black', [[sx + 0.48, by + 0.05, 0.3], [sx + 0.46, by + 0.55, 0.3], [sx + 0.3, by + 0.66, 0.3]], 0.014, 5);
  v.box('brass', 0.05, 0.05, 0.05, sx + 0.29, by + 0.66, 0.3);
  v.post('brass', 0.025, 0.02, 0.18, sx + 0.52, by + 0.3, -0.36, 8); v.box('glass', 0.07, 0.07, 0.02, sx + 0.52, by + 0.5, -0.36); // steam gauge
  // the tonneau: a rear seat box with a door at the back
  if (ton) {
    v.box(P, 0.8, 0.58, W + 0.06, rx - 0.12, by + 0.29, 0); v.box(G, 0.81, 0.025, W + 0.07, rx - 0.12, by + 0.5, 0);
    v.box('leather', 0.5, 0.1, W - 0.06, rx - 0.12, by + 0.63, 0); v.box('leather', 0.08, 0.36, W - 0.06, rx - 0.45, by + 0.85, 0, { rz: 0.14 });
    v.box('iron', 0.02, 0.02, 0.1, rx - 0.53, by + 0.32, 0.25);
    v.seat(rx - 0.08, by + 0.68 - 0.44, 0.22, 'passenger'); v.seat(rx - 0.08, by + 0.68 - 0.44, -0.22, 'passenger');
  }
  // exhaust vent behind, taller on the flash boiler
  const ventX = (ton ? rx - 0.55 : sx - 0.5), ventH = look.boiler === 'flash' ? 0.9 : 0.55;
  v.post('black', 0.045, 0.04, ventH, ventX, by, 0, 8); v.post('brass', 0.055, 0.055, 0.04, ventX, by + ventH, 0, 8);
  v.stacks.push(new THREE.Vector3(ventX, by + ventH + 0.06, 0));
  // tops
  const back = ton ? rx - 0.42 : sx - 0.3, roofY = cushion + 0.95;
  if (look.top === 'hood') {
    for (const [k, dx] of [[0, 0], [1, 0.22], [2, 0.44]]) rodPath(v, 'black', [[back + dx, cushion + 0.05, -W / 2 + 0.02], [back + dx - 0.06, cushion + 0.7 - k * 0.04, -W / 2 + 0.06], [back + dx - 0.08, cushion + 0.88 - k * 0.04, 0], [back + dx - 0.06, cushion + 0.7 - k * 0.04, W / 2 - 0.06], [back + dx, cushion + 0.05, W / 2 - 0.02]], 0.012, 5);
    v.B.geometry(doubleSided(kit, 'leather'), hoodShell(W / 2, 0.5, 1.6), { x: back + 0.2, y: cushion + 0.18, z: 0 });
  } else if (look.top === 'canopy') {
    const x0 = back - 0.05, x1 = sx + 0.55;
    for (const x of [x0, x1]) for (const s of [-1, 1]) v.box(G, 0.025, roofY - by - 0.4, 0.025, x, (by + 0.4 + roofY) / 2, s * (W / 2 - 0.02));
    v.box('canvas', x1 - x0 + 0.26, 0.04, W + 0.22, (x0 + x1) / 2, roofY + 0.02, 0); v.box(P, x1 - x0 + 0.28, 0.05, W + 0.24, (x0 + x1) / 2, roofY + 0.06, 0);
    const n = Math.round((x1 - x0 + 0.26) / 0.06);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) v.box('canvas', 0.022, 0.09, 0.012, x0 - 0.13 + i * (x1 - x0 + 0.26) / n, roofY - 0.04, s * (W / 2 + 0.115));
  }
  // brass lamps on the dash, a bulb horn by the tiller
  if (look.lamps) for (const s of [-1, 1]) {
    const lx = sx + 0.9, lz = s * (W / 2 + 0.04), ly = by + 0.42;
    v.cylX('brass', 0.07, lx - 0.08, lx + 0.06, ly, lz, 10); v.cylX('lampLit', 0.055, lx + 0.06, lx + 0.075, ly, lz, 10); v.lamps.push(new THREE.Vector3(lx + 0.08, ly, lz));
  }
  if ((look.horn || 'bulb') === 'bulb') { v.post('brass', 0.012, 0.03, 0.22, sx + 0.62, by + 0.4, 0.46, 8); v.box('black', 0.07, 0.07, 0.07, sx + 0.62, by + 0.38, 0.46); }
  else { v.post('brass', 0.02, 0.02, 0.2, sx + 0.7, by + 0.42, -0.3, 8); } // a whistle on the dash
  for (const z of [-tz, tz]) {
    v.wheel(fx, z, r, wire ? 'steel' : G, true, { geo: carriageWheelGeometry(r, { spokes: 12, wire }), tyre: wire ? 0.038 : 0.028 });
    v.wheel(rx, z, r, wire ? 'steel' : G, false, { geo: carriageWheelGeometry(r, { spokes: 12, wire }), tyre: wire ? 0.038 : 0.028 });
  }
  v.length = (fx + 0.3) - (ton ? rx - 0.6 : sx - 0.6); v.width = 1.5; v.height = look.top && look.top !== 'none' ? roofY + 0.1 : cushion + 0.6;
  v.wheelbase = fx - rx; v.front = fx; v.rear = rx; v.track = tz;
  return v;
}
