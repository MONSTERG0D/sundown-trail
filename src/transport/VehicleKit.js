import * as THREE from 'three';
import { parseKit } from '../town/BuildingKit.js';

/**
 * The Blender-modelled road vehicles (Part 24b): tools/blender/vehicle_kit.py models Nyberg's buggy (piano box, light
 * runabout and surrey bodies, a folding top or a fringed canopy, lamps, shafts), Doyle's steam runabout (runabout or
 * rear tonneau, folding top or canopy, the high-pressure and flash boilers, horn or whistle, lamps, mudguards, tiller)
 * and traction engine No. 7 (canopy or rails, a working crank, connecting rod, crosshead, flywheel, gear train and
 * governor), with their carriage, wire, artillery and road-locomotive wheels, and exports assets/vehicles/vehicles.sdk.
 * Each vehicle is put together here the way the old builders in Wagons.js returned it ({ group, body, wheelMeshes,
 * seats, parts, ... }), plus what the physics moves: the sprung body on its roll centre, the springs (squashed by the
 * suspension), the steered front axle or knuckles and the moving parts. Without the file the old builders are used.
 *
 * The road traffic too: the Concord stagecoach (its body rocking on leather thoroughbraces) and the freight wagons
 * (covered, lumber, ore and farm loads on one running gear).
 *
 * API: preloadVehicleKit() · hasKitVehicle(id) · kitBuggy(kit, look, paintKey) · kitRunabout(kit, look, paintKey) ·
 * kitEngine(kit, look, paintKey) · kitCoach(kit, opts, paintKey) · kitWagon(kit, kind) · engineMotion(rig, theta) · VEHKIT
 */
export const TUNING = { enabled: true, lodFar: 42 };
export const VEHKIT = { loaded: false, pieces: new Map(), stats: { bytes: 0, ms: 0, pieces: 0 } };
const URL_VEH = new URL('../../assets/vehicles/vehicles.sdk', import.meta.url);
const HAS = { buggy: 'buggy_body_pianobox', runabout: 'car_body_runabout', engine: 'te_body', coach: 'coach_body', wagon: 'wagon_bed_long' };

/** Loads the kit once (Game.initModules, after the baked maps). Missing file: the old builders. */
export async function preloadVehicleKit() {
  if (VEHKIT.loaded || !TUNING.enabled || typeof fetch !== 'function') return VEHKIT;
  const t0 = performance.now();
  try {
    const res = await fetch(URL_VEH);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer(), k = parseKit(buf);
    VEHKIT.pieces = k.pieces; VEHKIT.loaded = true;
    VEHKIT.stats = { bytes: buf.byteLength, ms: Math.round(performance.now() - t0), pieces: k.pieces.size };
    console.info(`[vehicles] ${k.pieces.size} vehicle parts (${(buf.byteLength / 1048576).toFixed(1)} MB) in ${VEHKIT.stats.ms} ms`);
  } catch (err) { console.info('[vehicles] no vehicle kit; the box-built vehicles it is', err?.message || err); }
  return VEHKIT;
}
/** For tests and tools: use an already parsed kit. */
export function useVehicleKit(pieces) { VEHKIT.pieces = pieces; VEHKIT.loaded = !!pieces?.size; }
export const hasKitVehicle = (id) => TUNING.enabled && VEHKIT.loaded && VEHKIT.pieces.has(HAS[id]);
const rigOf = (name) => VEHKIT.pieces.get(name)?.meta?.rig || null;

// ---------------------------------------------------------------- pieces
const _geo = new Map();
/** A piece's geometry for one LOD and material group, its UVs scaled to that material's tile (cached, shared). */
function geometry(name, li, gi, metres) {
  const key = `${name}|${li}|${gi}|${metres}`;
  if (_geo.has(key)) return _geo.get(key);
  const g = VEHKIT.pieces.get(name).lods[li][gi].geometry.clone();
  if (metres && metres !== 1) { const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / metres, uv.getY(i) / metres); }
  g.computeBoundingSphere();
  g.userData.cached = true; // shared by every vehicle built with it: never disposed with one
  _geo.set(key, g);
  return g;
}
/** A piece as a THREE.LOD (the near model, the far one beyond TUNING.lodFar), its kit keys mapped by keyFor. */
function piece(kit, name, keyFor, { at = null, rot = null, scale = null, shadow = true } = {}) {
  const P = VEHKIT.pieces.get(name); if (!P) return null;
  const lod = new THREE.LOD(); lod.name = `kit:${name}`;
  P.lods.forEach((groups, li) => {
    const grp = new THREE.Group();
    groups.forEach((G, gi) => {
      const key = keyFor(G.mat), mat = kit.materials[key] || kit.materials.black;
      const mesh = new THREE.Mesh(geometry(name, li, gi, kit.tex?.[key]?.userData?.metres ?? 1), mat);
      mesh.name = `${name}:${G.mat}`;
      mesh.castShadow = shadow && G.mat !== 'glass' && G.mat !== 'lampLit'; mesh.receiveShadow = true;
      grp.add(mesh);
    });
    lod.addLevel(grp, li === 0 ? 0 : TUNING.lodFar);
  });
  if (at) lod.position.fromArray(at);
  if (rot) lod.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) lod.scale.fromArray(scale);
  return lod;
}
/** The record the old builders returned, empty: the game's garage and vehicles code read it the same way. */
function record(name) {
  const group = new THREE.Group(); group.name = name;
  return { name, group, wheels: [], wheelMeshes: [], seats: [], parts: {}, lamps: [], stacks: [], springs: [], kit: true, tris: 0 };
}
/** The sprung body: a pivot at the roll centre, an inner group back at the vehicle frame (what sits on the springs). */
function sprung(v, hRoll) {
  const body = new THREE.Group(); body.name = `${v.name} body`; body.position.y = hRoll; v.group.add(body);
  const inner = new THREE.Group(); inner.position.y = -hRoll; body.add(inner);
  v.body = body; v.inner = inner; v.hRoll = hRoll; v.seatParent = inner;
  return inner;
}
/** A wheel on a pivot (the steered ones turn with it); left wheels face out by turning half round. */
function wheel(v, kit, name, keyFor, pivot, at, x, z, r, steer) {
  const m = piece(kit, name, keyFor, { at });
  if (z < 0) m.rotation.y = Math.PI;
  pivot.add(m);
  v.wheels.push({ x, z, r, steer }); v.wheelMeshes.push({ mesh: m, pivot, x, z, r, steer });
  return m;
}
function countTris(v) {
  let t = 0;
  v.group.traverse((o) => { if (o.isMesh && o.parent?.parent?.isLOD && o.parent === o.parent.parent.levels[0].object) t += (o.geometry.index ? o.geometry.index.count : 0) / 3; });
  v.tris = Math.round(t);
}

// ---------------------------------------------------------------- the buggy
/** Nyberg's buggy from the kit. look as Wagons.buildBuggy; paintKey(kit, hex, base) makes the paint materials. */
export function kitBuggy(kit, look = {}, paintKey) {
  const kind = look.body === 'surrey' ? 'surrey' : look.body === 'runabout' ? 'runabout' : 'pianobox';
  const rig = rigOf(`buggy_body_${kind}`); if (!rig) return null;
  const P = paintKey(kit, look.paint || '#1d1c1b', 'gloss'), G = paintKey(kit, look.gear || '#8f1f18', 'gloss');
  const keyFor = (k) => (k === 'paint' ? P : k === 'gear' ? G : k);
  const heavy = look.tyres === 'heavy', lift = heavy ? 0.03 : 0, suf = look.tyres === 'rubber' ? '_rubber' : heavy ? '_heavy' : '';
  const v = record(kind === 'surrey' ? 'Surrey' : kind === 'runabout' ? 'Runabout buggy' : 'Buggy');
  const inner = sprung(v, 0.55);
  inner.add(piece(kit, `buggy_body_${kind}`, keyFor, { at: [0, lift, 0] }));
  if (look.top === 'hood' || look.top === 'fringe') inner.add(piece(kit, `buggy_${look.top}_${kind}`, keyFor, { at: [0, lift, 0] }));
  if (look.lamps) {
    const L = rig.lamp;
    inner.add(piece(kit, 'buggy_lamp', keyFor, { at: [L[0], L[1] + lift, L[2]] }), piece(kit, 'buggy_lamp', keyFor, { at: [L[0], L[1] + lift, -L[2]], scale: [1, 1, -1] }));
    for (const s of [-1, 1]) v.lamps.push(new THREE.Vector3(L[0] + 0.06, L[1] + lift + 0.1, s * (L[2] + 0.11)));
  }
  v.group.add(piece(kit, `buggy_gear_${kind}`, keyFor, { at: [0, lift, 0] }));
  // the steered front: axle, shafts and front spring turn together about the king bolt
  const fore = new THREE.Group(); fore.name = 'front axle'; fore.position.set(rig.fx, lift, 0); v.group.add(fore);
  fore.add(piece(kit, 'buggy_front', keyFor), piece(kit, 'buggy_shafts', keyFor));
  const sf = rig.springs.front, sr = rig.springs.rear, H = rig.springH;
  const fs = piece(kit, 'buggy_spring', keyFor, { at: [0, sf[1], 0], scale: [1, sf[2] / H, 1] }); fore.add(fs);
  const rs = piece(kit, 'buggy_spring', keyFor, { at: [sr[0], sr[1] + lift, 0], scale: [1, sr[2] / H, 1] }); v.group.add(rs);
  v.springs.push({ obj: fs, a: rig.fx, b: 0, rest: sf[2], h0: H }, { obj: rs, a: sr[0], b: 0, rest: sr[2], h0: H });
  const rf = rig.rf + lift, rr = rig.rr + lift, rear = new THREE.Group(); rear.position.set(rig.rx, 0, 0); v.group.add(rear);
  for (const s of [1, -1]) {
    wheel(v, kit, `wheel_buggy_f${suf}`, keyFor, fore, [0, rf, s * rig.tz], rig.fx, s * rig.tz, rf, true);
    wheel(v, kit, `wheel_buggy_r${suf}`, keyFor, rear, [0, rr, s * rig.tz], rig.rx, s * rig.tz, rr, false);
  }
  for (const [x, y, z, role] of rig.seats) v.seats.push({ x, y: y + lift, z, role, yaw: 0 });
  v.fore = fore; v.parts = { kingpin: rig.fx, horse: { along: 1.82, y: 0 }, bodyX: rig.bx };
  v.team = { pairs: 0, horses: 1, front: rig.fx + 1.82 };
  v.length = rig.L + 0.8; v.width = 1.6; v.height = rig.top + (look.top && look.top !== 'none' ? 1.1 : 0.7);
  v.wheelbase = rig.fx - rig.rx; v.front = rig.fx; v.rear = rig.rx; v.track = rig.tz;
  v.geometry = { front: rig.fx, rear: rig.rx, track: rig.tz, rf, rr, steer: 'axle', cgX: rig.bx - 0.12 };
  countTris(v);
  return v;
}

// ---------------------------------------------------------------- the steam runabout
export function kitRunabout(kit, look = {}, paintKey) {
  const kind = look.body === 'tonneau' ? 'tonneau' : 'runabout';
  const rig = rigOf(`car_body_${kind}`); if (!rig) return null;
  const P = paintKey(kit, look.paint || '#8f1f18', 'gloss'), G = paintKey(kit, look.gear || '#1d1c1b', 'gloss');
  const keyFor = (k) => (k === 'paint' ? P : k === 'gear' ? G : k);
  const wire = look.wheels === 'wire', dy = wire ? -0.02 : 0, r = rig.r + dy;
  const v = record(kind === 'tonneau' ? 'Steam tonneau' : 'Steam runabout');
  const inner = sprung(v, 0.5);
  inner.add(piece(kit, `car_body_${kind}`, keyFor, { at: [0, dy, 0] }));
  if (look.top === 'hood' || look.top === 'canopy') inner.add(piece(kit, `car_${look.top}_${kind}`, keyFor, { at: [0, dy, 0] }));
  if (look.boiler === 'high') inner.add(piece(kit, 'car_boiler_high', keyFor, { at: [rig.sx, dy, 0] }));
  const flash = look.boiler === 'flash', vent = flash ? 'car_boiler_flash' : 'car_vent';
  inner.add(piece(kit, vent, keyFor, { at: [rig.stack[0], dy, 0] }));
  v.stacks.push(new THREE.Vector3(rig.stack[0], (VEHKIT.pieces.get(vent)?.meta?.stackY ?? rig.stack[1]) + dy + 0.03, 0));
  if (look.lamps) {
    const L = rig.lamp;
    inner.add(piece(kit, 'car_lamp', keyFor, { at: [L[0], L[1] + dy, L[2]] }), piece(kit, 'car_lamp', keyFor, { at: [L[0], L[1] + dy, -L[2]], scale: [1, 1, -1] }));
    for (const s of [-1, 1]) v.lamps.push(new THREE.Vector3(L[0] + 0.08, L[1] + dy + 0.06, s * L[2]));
  }
  if ((look.horn || 'bulb') === 'bulb') inner.add(piece(kit, 'car_horn_bulb', keyFor, { at: [rig.horn[0], rig.horn[1] + dy, rig.horn[2]] }));
  else inner.add(piece(kit, 'car_whistle', keyFor, { at: [rig.whistle[0], rig.whistle[1] + dy, rig.whistle[2]] }));
  const tiller = piece(kit, 'car_tiller', keyFor, { at: [rig.tiller[0], rig.tiller[1] + dy, rig.tiller[2]] }); inner.add(tiller);
  v.group.add(piece(kit, `car_gear_${kind}`, keyFor, { at: [0, dy, 0] }));
  for (const [x, y, z] of rig.springs) {
    const s = piece(kit, 'car_spring', keyFor, { at: [x, y + dy, z] }); v.group.add(s);
    v.springs.push({ obj: s, a: x, b: z, rest: rig.springH, h0: rig.springH });
  }
  // wheels: the front ones steer on their knuckles (each its own pivot), mudguards with them; the rear ones on the axle
  const wn = wire ? 'wheel_car_wire' : 'wheel_car_wood', kp = rig.tz - 0.075;
  for (const s of [1, -1]) {
    const pv = new THREE.Group(); pv.position.set(rig.fx, 0, s * kp); v.group.add(pv);
    wheel(v, kit, wn, keyFor, pv, [0, r, s * 0.075], rig.fx, s * rig.tz, r, true).userData.kingpin = s * kp;
    pv.add(piece(kit, 'car_fender_f', keyFor, { at: [0, r, s * 0.075], scale: [1, 1, s] }));
    const rp = new THREE.Group(); rp.position.set(rig.rx, 0, 0); v.group.add(rp);
    wheel(v, kit, wn, keyFor, rp, [0, r, s * rig.tz], rig.rx, s * rig.tz, r, false);
    v.group.add(piece(kit, 'car_fender_r', keyFor, { at: [rig.rx, r, s * rig.tz], scale: [1, 1, s] }));
  }
  for (const [x, y, z, role] of rig.seats) v.seats.push({ x, y: y + dy, z, role, yaw: 0 });
  v.parts = { bodyX: rig.sx, tiller }; v.fore = null;
  v.length = rig.fx - rig.rx + 1.3; v.width = 1.5; v.height = rig.top + (look.top && look.top !== 'none' ? 1.0 : 0.6);
  v.wheelbase = rig.fx - rig.rx; v.front = rig.fx; v.rear = rig.rx; v.track = rig.tz;
  v.geometry = { front: rig.fx, rear: rig.rx, track: rig.tz, rf: r, rr: r, steer: 'knuckle', cgX: rig.sx - 0.05 };
  countTris(v);
  return v;
}

// ---------------------------------------------------------------- No. 7
/** Where the crank pin is, how the connecting rod lies and where the crosshead slides, at crank angle theta. */
export function engineMotion(rig, theta, out = {}) {
  const [kx, ky] = rig.crank, px = kx + rig.rc * Math.cos(theta), py = ky + rig.rc * Math.sin(theta);
  const cx = px + Math.sqrt(Math.max(1e-6, rig.rod * rig.rod - (py - ky) ** 2));
  out.px = px; out.py = py; out.cx = cx; out.rodAngle = Math.atan2(ky - py, cx - px);
  return out;
}

/** The boiler's name plate: a strip bent round the barrel (x along, around at radius r), the text reading forward. */
function curvedLabel(mat, w, h, r, x, y, side) {
  const nx = 12, ny = 4, pos = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) {
    const a = (j / ny - 0.5) * h / r;
    for (let i = 0; i <= nx; i++) {
      pos.push(x - w / 2 + w * i / nx, y + r * Math.sin(a), side * r * Math.cos(a));
      uv.push(side > 0 ? i / nx : 1 - i / nx, j / ny);
    }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    if (side > 0) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.name = 'name plate';
  return m;
}

export function kitEngine(kit, look = {}, paintKey) {
  const rig = rigOf('te_body'); if (!rig) return null;
  const P = paintKey(kit, look.paint || '#7a1e16', 'gloss');
  const keyFor = (k) => (k === 'paint' || k === 'gear' ? P : k);
  const v = record('Traction engine');
  const inner = sprung(v, 0.95);
  inner.add(piece(kit, 'te_body', keyFor), piece(kit, look.canopy === false ? 'te_rails' : 'te_canopy', keyFor));
  const plate = kit.lettering('No. 7  IRONHORN', '', '#e8c56a');
  const [lx, ly, lr] = rig.lettering;
  inner.add(curvedLabel(plate, 1.4, 0.22, lr, lx, ly, 1), curvedLabel(plate, 1.4, 0.22, lr, lx, ly, -1));
  // the moving parts, posed by engineMotion
  const [kx, ky] = rig.crank, m = {};
  m.crank = piece(kit, 'te_crank', keyFor, { at: [kx, ky, 0] });
  m.flywheel = piece(kit, 'te_flywheel', keyFor, { at: [kx, ky, rig.flyZ] });
  m.counter = piece(kit, 'te_counter', keyFor, { at: [rig.counter[0], rig.counter[1], 0] });
  m.conrod = piece(kit, 'te_conrod', keyFor); m.crosshead = piece(kit, 'te_crosshead', keyFor, { at: [0, ky, 0] });
  m.governor = piece(kit, 'te_governor', keyFor, { at: rig.governor });
  m.steerwheel = piece(kit, 'te_wheelsteer', keyFor, { at: rig.steer });
  for (const o of Object.values(m)) inner.add(o);
  v.moving = m;
  const fore = new THREE.Group(); fore.name = 'front axle'; fore.position.set(rig.fx, 0, 0); v.group.add(fore);
  fore.add(piece(kit, 'te_front', keyFor));
  const fw = look.rubber ? 'wheel_te_front_rubber' : 'wheel_te_front', rw = look.strakes ? 'wheel_te_rear_strakes' : look.rubber ? 'wheel_te_rear_rubber' : 'wheel_te_rear';
  const rear = new THREE.Group(); rear.position.set(rig.rx, 0, 0); v.group.add(rear);
  for (const s of [1, -1]) {
    wheel(v, kit, fw, keyFor, fore, [0, rig.rf, s * rig.tz], rig.fx, s * rig.tz, rig.rf, true);
    wheel(v, kit, rw, keyFor, rear, [0, rig.rr, s * rig.tz], rig.rx, s * rig.tz, rig.rr, false);
  }
  for (const [x, y, z, role] of rig.seats) v.seats.push({ x, y, z, role, yaw: 0 });
  v.stacks.push(new THREE.Vector3(...rig.stack));
  v.fore = fore; v.rig = rig;
  v.parts = { flywheel: { x: kx, y: ky, z: rig.flyZ, r: rig.fly }, steer: { x: rig.steer[0], y: rig.steer[1], z: rig.steer[2] }, paint: P };
  v.length = 5.6; v.width = 2.4; v.height = 3.3;
  v.wheelbase = rig.fx - rig.rx; v.front = rig.fx; v.rear = rig.rx; v.track = rig.tz;
  v.geometry = { front: rig.fx, rear: rig.rx, track: rig.tz, rf: rig.rf, rr: rig.rr, steer: 'axle', cgX: -0.25 };
  /** Poses the crank, flywheel, gears, rod, crosshead, governor and steering wheel. */
  v.animate = (theta, steer = 0) => {
    const k = engineMotion(rig, theta);
    m.crank.rotation.z = theta; m.flywheel.rotation.z = theta; m.counter.rotation.z = -theta / 2;
    m.conrod.position.set(k.px, k.py, 0); m.conrod.rotation.z = k.rodAngle; m.crosshead.position.x = k.cx;
    m.governor.rotation.y = theta * 2.5; m.steerwheel.rotation.x = steer * 6;
  };
  v.animate(0.6, 0);
  countTris(v);
  return v;
}

// ---------------------------------------------------------------- the road traffic
/** A flat sign on each side of a body (the coach's OVERLAND STAGE / U.S. MAIL), facing out. */
function signs(v, mat, w, h, x, y, halfW) {
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(w, h); if (s < 0) g.rotateY(Math.PI);
    const m = new THREE.Mesh(g, mat); m.position.set(x, y, s * halfW); m.name = 'lettering'; v.inner.add(m);
  }
}
/** The Overland stage from the kit: the body rocks on its thoroughbraces (pivot at the straps), gear painted yellow. */
export function kitCoach(kit, opts = {}, paintKey) {
  const rig = rigOf('coach_body'); if (!rig) return null;
  const P = paintKey(kit, opts.paint || '#8a2219', 'gloss'), G = paintKey(kit, opts.gear || '#c8962a', 'gloss');
  const keyFor = (k) => (k === 'paint' ? P : k === 'gear' ? G : k);
  const v = record('Stagecoach');
  const inner = sprung(v, rig.pivot[1]);
  inner.add(piece(kit, 'coach_body', keyFor));
  signs(v, kit.lettering('OVERLAND STAGE', 'U.S. MAIL', '#e8c56a'), 1.5, 0.21, rig.lettering[0], rig.lettering[1], rig.lettering[2]);
  v.group.add(piece(kit, 'coach_gear', keyFor));
  const fore = new THREE.Group(); fore.name = 'front axle'; fore.position.set(rig.fx, 0, 0); v.group.add(fore);
  fore.add(piece(kit, 'coach_front', keyFor));
  const rear = new THREE.Group(); rear.position.set(rig.rx, 0, 0); v.group.add(rear);
  for (const s of [1, -1]) {
    wheel(v, kit, 'wheel_coach_f', keyFor, fore, [0, rig.rf, s * rig.tz], rig.fx, s * rig.tz, rig.rf, true);
    wheel(v, kit, 'wheel_coach_r', keyFor, rear, [0, rig.rr, s * rig.tz], rig.rx, s * rig.tz, rig.rr, false);
  }
  for (const [x, y, z, role, yaw] of rig.seats) v.seats.push({ x, y, z, role, yaw: yaw || 0 });
  for (const L of rig.lamps) v.lamps.push(new THREE.Vector3(...L));
  v.fore = fore; v.parts = { pole: { x: 3.9, y: 0.6 }, door: { x: 0, y: 0.7, z: 0.95 } };
  v.team = { pairs: 2, breed: 'quarter', spacing: 2.6, front: 3.6, lateral: 0.62 };
  v.length = 4.2; v.width = 2.0; v.height = rig.by + 2.0;
  v.wheelbase = rig.fx - rig.rx; v.front = rig.fx; v.rear = rig.rx; v.track = rig.tz;
  countTris(v);
  return v;
}
/** A freight wagon from the kit. kind: 'covered' | 'lumber' | 'ore' | 'farm' (the ore wagon is the short one). */
export function kitWagon(kit, kind = 'covered') {
  const tag = kind === 'ore' ? 'short' : 'long', rig = rigOf(`wagon_bed_${tag}`); if (!rig || !VEHKIT.pieces.has(`wagon_load_${kind}`)) return null;
  const keyFor = (k) => (k === 'gear' || k === 'paint' ? 'wood' : k);
  const L = rig.L, v = record(`${kind} wagon`);
  const inner = sprung(v, rig.pivot[1]);
  inner.add(piece(kit, `wagon_bed_${tag}`, keyFor), piece(kit, `wagon_load_${kind}`, keyFor));
  v.group.add(piece(kit, `wagon_gear_${tag}`, keyFor));
  const fore = new THREE.Group(); fore.name = 'front axle'; fore.position.set(rig.fx, 0, 0); v.group.add(fore);
  fore.add(piece(kit, 'wagon_front', keyFor));
  const rear = new THREE.Group(); rear.position.set(rig.rx, 0, 0); v.group.add(rear);
  for (const s of [1, -1]) {
    wheel(v, kit, 'wheel_wagon_f', keyFor, fore, [0, rig.rf, s * rig.tz], rig.fx, s * rig.tz, rig.rf, true);
    wheel(v, kit, 'wheel_wagon_r', keyFor, rear, [0, rig.rr, s * rig.tz], rig.rx, s * rig.tz, rig.rr, false);
  }
  v.seats.push({ x: L / 2 - 0.2, y: rig.bedY + 0.8, z: -0.3, role: 'driver', yaw: 0 }, { x: L / 2 - 0.2, y: rig.bedY + 0.8, z: 0.3, role: kind === 'covered' ? 'passenger' : 'none', yaw: 0 });
  v.fore = fore; v.parts = {};
  v.team = { pairs: kind === 'ore' || kind === 'lumber' ? 2 : 1, breed: 'draft', spacing: 2.7, front: rig.fx + 2.5, lateral: 0.66 };
  v.length = L + 0.4; v.width = 1.9; v.height = rig.bedY + (kind === 'covered' ? 1.6 : 1.2);
  v.wheelbase = rig.fx - rig.rx; v.front = rig.fx; v.rear = rig.rx; v.track = rig.tz;
  countTris(v);
  return v;
}

/** Frees the cached geometries (a quality change, the tests). */
export function disposeVehicleKit() { for (const g of _geo.values()) g.dispose(); _geo.clear(); }
