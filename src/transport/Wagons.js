import * as THREE from 'three';
import { PropBuilder } from '../world/props/Kit.js';
import { wheelGeometry } from './RollingStock.js';

/**
 * Road and lake vehicles (Part 18): the Concord stagecoach, freight wagons (covered, lumber, ore, farm), the steam
 * traction engine and the stern-wheel paddle steamer. Same conventions as the rolling stock: built in the vehicle's
 * frame (+X forward, +Y up, +Z to the right, origin on the ground between the axles), static parts merged per
 * material, wheels returned separately so they can turn. Each builder returns { group, wheels, seats, parts }.
 */
const _geoCache = new Map();
const wheelGeo = (r) => { const k = r.toFixed(2); if (!_geoCache.has(k)) _geoCache.set(k, wheelGeometry(r, r > 0.6 ? 14 : 12, true, false)); return _geoCache.get(k); };

function vehicle(kit, name) {
  const B = new PropBuilder({ tex: kit.tex, materials: kit.materials });
  const v = { name, B, wheels: [], seats: [], parts: {}, lamps: [], stacks: [] };
  v.box = (key, w, h, d, x, y, z, t = {}) => B.box(key, w, h, d, { ...t, x, y, z });
  v.cylX = (key, r, x0, x1, y, z = 0, segs = 16) => B.cyl(key, r, r, x1 - x0, { x: x0, y, z, rz: -Math.PI / 2 }, segs);
  v.cylZ = (key, r, z0, z1, x, y, segs = 16) => B.cyl(key, r, r, z1 - z0, { x, y, z: z0, rx: Math.PI / 2 }, segs);
  v.post = (key, r0, r1, h, x, y, z, segs = 10) => B.cyl(key, r0, r1, h, { x, y, z }, segs);
  v.wheel = (x, z, r, mat = 'wood', steer = false) => v.wheels.push({ x, z, r, mat, steer });
  v.seat = (x, y, z, role, yaw = 0) => v.seats.push({ x, y, z, role, yaw });
  v.lettering = (mat, w, h, x, y, halfW) => { const key = `letter_${mat.uuid}`; kit.materials[key] = mat; for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(w, h); if (s < 0) g.rotateY(Math.PI); B.geometry(key, g, { x, y, z: s * (halfW + 0.012) }); } };
  return v;
}

/** Wraps a built vehicle into a group with turning wheel meshes. */
export function finishVehicle(v, kit) {
  const group = new THREE.Group(); group.name = v.name;
  const body = new THREE.Group(); body.name = `${v.name} body`; group.add(body);
  v.tris = v.B.build(body, v.name);
  body.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  v.wheelMeshes = v.wheels.map((w) => {
    const m = new THREE.Mesh(wheelGeo(w.r), kit.materials[w.mat] || kit.materials.wood);
    m.position.set(w.x, w.r, w.z); if (w.z < 0) m.rotation.y = Math.PI; m.castShadow = true;
    const pivot = new THREE.Group(); pivot.position.set(w.x, 0, 0); m.position.x = 0; pivot.add(m);
    group.add(pivot); return { mesh: m, pivot, ...w };
  });
  v.group = group; v.body = body;
  return v;
}

/** The Concord stagecoach: red body on leather thoroughbraces, yellow running gear, driver's box, roof rack, rear boot. */
export function buildStagecoach(kit, opts = {}) {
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

/** The steam traction engine: a road locomotive with big rear drivers, a flywheel, a canopy and the driver's footplate. */
export function buildTractionEngine(kit) {
  const v = vehicle(kit, 'Traction engine');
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
  for (const [x, z] of [[-2.4, -0.85], [-2.4, 0.85], [2.0, -0.85], [2.0, 0.85]]) v.box('black', 0.06, 2.4, 0.06, x, 1.9 + (x > 0 ? 0.2 : 0), z);
  v.box('wood', 4.7, 0.06, 1.95, -0.2, 3.15, 0, { rz: -0.04 }); v.box('black', 4.75, 0.08, 0.06, -0.2, 3.12, 0.98, { rz: -0.04 }); v.box('black', 4.75, 0.08, 0.06, -0.2, 3.12, -0.98, { rz: -0.04 });
  v.post('iron', 0.03, 0.03, 0.9, -1.45, 0.8, 0.45, 6); v.parts.steer = { x: -1.45, y: 1.72, z: 0.45 };
  v.box('brass', 0.12, 0.12, 0.12, -1.1, 2.1, -0.2); // whistle
  v.lettering(kit.lettering('No. 7  IRONHORN', '', '#e8c56a'), 1.4, 0.22, 0.8, 1.45, 0.52);
  // front axle on a pivot, wheels
  v.box('black', 0.3, 0.3, 1.2, 2.1, 0.75, 0);
  for (const z of [-0.95, 0.95]) v.wheel(2.1, z, 0.58, 'black', true);
  for (const z of [-0.95, 0.95]) v.wheel(-1.15, z, 0.95, 'red');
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
