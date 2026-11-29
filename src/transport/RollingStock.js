import * as THREE from 'three';
import { createKit, PropBuilder, mergeGeometries } from '../world/props/Kit.js';
import { WORLD_SEED } from '../data/world.js';
import { applyBaked, bakedSet } from '../render/BakedMaps.js';
import { BAKED_MATERIALS, VEHICLE_BAKED } from '../data/bakedMaterials.js';

/**
 * Rolling stock and machine parts (Part 18): materials shared by every steam-era vehicle, spoked wheels, and the
 * builders for the 4-4-0 locomotive, its tender, open-platform coaches, a baggage car, boxcars, flatcars, ore cars and
 * the caboose. Every car is built in its own frame: +X forward (toward the front coupler), +Y up from the rail top,
 * +Z to the left. Static parts merge per material; wheels are returned as a list of axles so a train can draw all of
 * its wheels with one instanced mesh per wheel size, and the locomotive also returns its side and main rods.
 * Part 18g: the paints, Russia iron, brass, steel, coach panels and boxcar boards use the Blender-baked sets when loaded.
 */
export const RAIL_NAME = 'Ashwater & Southern';

let _shared = null;
/** The vehicle kit: the props kit (wood, iron, barn…) plus paints, brass, glass and lettering. Shared, ref-counted. */
export function vehicleKit() {
  if (_shared) { _shared.users++; return _shared; }
  const base = createKit(WORLD_SEED);
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, envMapIntensity: 0.6, ...o });
  const m = base.materials;
  m.black = std({ color: 0x1c1b1a, roughness: 0.42, metalness: 0.55 });
  m.jacket = std({ color: 0x3d4e5c, roughness: 0.32, metalness: 0.65, envMapIntensity: 0.9 }); // Russia iron, blue-grey
  m.red = std({ color: 0x7a1e16, roughness: 0.55 });
  m.green = std({ color: 0x24412e, roughness: 0.5 });
  m.brass = std({ color: 0xc39a45, roughness: 0.28, metalness: 0.95, envMapIntensity: 1.1 });
  m.steel = std({ color: 0x8b8680, roughness: 0.3, metalness: 0.9 });
  m.glass = std({ color: 0x1d2630, roughness: 0.12, metalness: 0.3, envMapIntensity: 1.3 });
  m.lamp = std({ color: 0xfff1c8, emissive: 0xffd890, emissiveIntensity: 0.0, roughness: 0.2 });
  m.coal = std({ color: 0x141312, roughness: 0.9 });
  m.leather = std({ color: 0x3a2418, roughness: 0.7 });
  m.canvas = std({ color: 0xcfc4a8, roughness: 1, side: THREE.DoubleSide });
  m.ore = std({ color: 0x6b4a36, roughness: 1 });
  m.white = std({ color: 0xe6e0d2, roughness: 0.6 });
  m.rubber = std({ color: 0x161514, roughness: 0.85 }); // Part 22: tyres
  m.lampLit = std({ color: 0xfff1c8, emissive: 0xffd890, emissiveIntensity: 0.0, roughness: 0.2 }); // Part 22: vehicle lamps the garage lights at dusk
  m.patent = std({ color: 0x131313, roughness: 0.3, envMapIntensity: 0.9 }); // Part 24b: patent leather (buggy dashes and tops, mudguards)
  const coach = paintTex('#5b1d18', '#c9a14a'), mail = paintTex('#2b3b2a', '#c9a14a'), freight = paintTex('#8a3a22', '#e8dcc4', true), yellow = paintTex('#b5822c', '#3a2414');
  Object.assign(base.tex, { coach, mail, boxcar: freight, stage: yellow }); // UV scale (metres per repeat)
  m.coach = std({ map: coach, roughness: 0.5 }); m.mail = std({ map: mail, roughness: 0.5 }); m.boxcar = std({ map: freight, roughness: 0.85 }); m.stage = std({ map: yellow, roughness: 0.5 });
  const textures = [coach, mail, freight, yellow];
  // Part 18g: the Blender-baked paints, Russia iron, brass, steel, coach panels and boxcar boards, when they're loaded.
  // Parts in a material with no painted texture get their UVs at the baked tile's metres (brass and steel repeat every 0.5 m).
  for (const [key, name] of Object.entries(VEHICLE_BAKED)) {
    if (applyBaked(m[key], name) && !base.tex[key]) base.tex[key] = { userData: { metres: bakedSet(name)?.metres ?? BAKED_MATERIALS[name] } };
  }
  // Part 24b: patent leather is the leather bake, black and glossy
  if (applyBaked(m.patent, 'leather')) { m.patent.color.set(0x2a2a2c); m.patent.roughness = 0.5; base.tex.patent = { userData: { metres: bakedSet('leather')?.metres ?? 0.25 } }; }
  const letters = new Map();
  _shared = {
    users: 1, tex: base.tex, materials: m,
    /** A lettering material (transparent) for a car side: big text plus an optional small line. */
    lettering(text, sub = '', color = '#d9b65c') {
      const key = `${text}|${sub}|${color}`;
      if (letters.has(key)) return letters.get(key);
      const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
      const x = c.getContext('2d'); x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = 'bold 64px Rye, Georgia, serif'; x.fillText(text, 512, sub ? 50 : 64);
      if (sub) { x.font = 'italic 32px Georgia, serif'; x.fillText(sub, 512, 104); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; textures.push(t);
      const mat = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.25, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      letters.set(key, mat);
      return mat;
    },
    dispose() {
      if (--this.users > 0) return;
      for (const t of textures) t.dispose(); for (const v of letters.values()) v.dispose();
      for (const k of ['black', 'jacket', 'red', 'green', 'brass', 'steel', 'glass', 'lamp', 'coal', 'leather', 'canvas', 'ore', 'white', 'coach', 'mail', 'boxcar', 'stage', 'rubber', 'lampLit', 'patent']) m[k].dispose();
      for (const k of Object.keys(m)) if (m[k]?.userData?.sdExtra) m[k].dispose(); // Part 22: paints and double-sided copies
      base.dispose(); _shared = null;
    },
  };
  return _shared;
}

/** Car-side paint: a varnished panel colour with fine gold lining (or weathered boards for freight). */
function paintTex(base, line, boards = false) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 256, 256);
  let s = 7; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  if (boards) {
    for (let i = 0; i < 256; i += 16) { x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(i, 0, 2, 256); x.fillStyle = `rgba(255,240,220,${R() * 0.06})`; x.fillRect(i + 2, 0, 14, 256); }
    for (let i = 0; i < 1200; i++) { x.fillStyle = `rgba(${R() < 0.5 ? '40,20,10' : '200,170,140'},${R() * 0.12})`; x.fillRect(R() * 256, R() * 256, 1 + R() * 3, 4 + R() * 20); }
  } else {
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,230,200'},${R() * 0.05})`; x.fillRect(R() * 256, R() * 256, 1 + R() * 4, 1 + R() * 4); }
    x.strokeStyle = line; x.lineWidth = 2; x.strokeRect(10, 10, 236, 236); x.lineWidth = 1; x.strokeRect(16, 16, 224, 224);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.userData.metres = boards ? 1.2 : 1.4;
  return t;
}

/** A spoked wheel with its axle stub and flange, axis along Z. r: tread radius. */
/** Scales a primitive's 0..1 UVs to metres (Part 18g: baked paint and wood keep their real size on wheels). */
const metricUV = (g, su, sv) => { const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; };

export function wheelGeometry(r, spokes = 12, spoked = r > 0.6, counterweight = r > 0.6) {
  const parts = [], C = Math.PI * 2;
  const tread = metricUV(new THREE.CylinderGeometry(r, r, 0.14, 20, 1, true), C * r, 0.14); tread.rotateX(Math.PI / 2); parts.push(tread);
  if (counterweight || !spoked || spokes > 0) { const flange = metricUV(new THREE.CylinderGeometry(r + 0.035, r + 0.035, 0.03, 20, 1, true), C * (r + 0.035), 0.03); flange.rotateX(Math.PI / 2); flange.translate(0, 0, 0.07); parts.push(flange); } // a band, not a disc: spokes show through
  const rimIn = metricUV(new THREE.TorusGeometry(r - 0.03, 0.035, 5, 20), C * (r - 0.03), C * 0.035); parts.push(rimIn);
  const hub = metricUV(new THREE.CylinderGeometry(r * 0.18, r * 0.2, 0.2, 10), C * r * 0.2, 0.2); hub.rotateX(Math.PI / 2); parts.push(hub);
  if (counterweight) { const cw = metricUV(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.08, 12, 1, false, -0.7, 1.4), r * 0.77, 0.08); cw.rotateX(Math.PI / 2); cw.translate(0, 0, 0.02); parts.push(cw); } // counterweight
  if (!spoked) { const web = metricUV(new THREE.CylinderGeometry(r * 0.85, r * 0.85, 0.05, 16), C * r * 0.85, 0.05); web.rotateX(Math.PI / 2); parts.push(web); }
  for (let i = 0; i < (spoked ? spokes : 0); i++) { const sp = metricUV(new THREE.BoxGeometry(0.05, r * 0.84, 0.06), 0.06, r * 0.84); sp.translate(0, r * 0.5, 0); sp.rotateZ((i / spokes) * Math.PI * 2); parts.push(sp); }
  for (const g of parts) { for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); if (g.index) continue; const n = g.getAttribute('position').count, idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(new THREE.BufferAttribute(idx, 1)); }
  const merged = mergeGeometries(parts, false); for (const g of parts) g.dispose();
  return merged;
}

/** A small builder bound to one car: boxes and cylinders in the car frame, and the axles under it. */
function car(kit, kind, length, extra = {}) {
  const B = new PropBuilder({ tex: kit.tex, materials: kit.materials });
  const axles = []; // { x, r, gauge }
  const out = { kind, length, B, axles, front: length / 2, back: -length / 2, bogies: extra.bogies || [length * 0.32, -length * 0.32], seats: [], lamps: [], stacks: [], cylinders: [], extras: [] };
  out.box = (key, w, h, d, x, y, z, t = {}) => B.box(key, w, h, d, { ...t, x, y, z });
  /** Horizontal cylinder along X (boiler, tank) from x0 to x1. */
  out.barrel = (key, r, x0, x1, y, z = 0, segs = 18) => B.cyl(key, r, r, x1 - x0, { x: x0, y, z, rz: -Math.PI / 2 }, segs);
  out.post = (key, r0, r1, h, x, y, z, segs = 10) => B.cyl(key, r0, r1, h, { x, y, z }, segs);
  out.lettering = (mat, w, h, x, y, side) => { // a plane on either side
    const key = `letter_${mat.uuid}`; kit.materials[key] = mat;
    for (const s of side ? [side] : [-1, 1]) { const g = new THREE.PlaneGeometry(w, h); if (s < 0) g.rotateY(Math.PI); B.geometry(key, g, { x, y, z: s * (extra.halfWidth ?? 1.46) + s * 0.012 }); }
  };
  out.truck = (x, r = 0.42, base = 1.6) => { // a diamond-frame truck under a car: two axles
    for (const s of [-1, 1]) axles.push({ x: x + s * base / 2, r });
    for (const z of [-0.95, 0.95]) { out.box('black', base + 0.9, 0.16, 0.1, x, r, z); out.box('black', base + 0.5, 0.1, 0.1, x, r + 0.3, z, { rz: 0 }); out.box('black', 0.5, 0.42, 0.14, x, r + 0.14, z); }
    out.box('black', 0.3, 0.22, 2.1, x, r + 0.42, 0); // bolster
    for (const s of [-1, 1]) for (const z of [-0.95, 0.95]) out.box('iron', 0.32, 0.24, 0.16, x + s * base / 2, r, z); // journal boxes
  };
  out.coupler = (x, y = 0.86) => { const s = Math.sign(x); out.box('black', 0.6, 0.18, 0.22, x + s * 0.2, y, 0); out.box('iron', 0.12, 0.24, 0.3, x + s * 0.48, y, 0); };
  return out;
}

/** A 4-4-0 "American" locomotive (cylinders over a four-wheel pilot truck, four drivers, a wooden cab). */
export function buildLocomotive(kit, opts = {}) {
  const L = 11.4, c = car(kit, 'loco', L, { bogies: [4.2, -2.2] });
  const by = 2.4, br = 0.74, num = opts.number ?? 60, name = opts.name ?? 'Grey Wolf';
  // frame, pilot beam and cowcatcher
  for (const z of [-0.55, 0.55]) c.box('black', 10.6, 0.32, 0.12, 0.2, 1.05, z);
  c.box('red', 0.32, 0.36, 2.7, 5.45, 0.98, 0);
  for (let i = -5; i <= 5; i++) c.box('wood', 1.35, 0.07, 0.11, 6.0, 0.55, i * 0.24, { ry: Math.sign(i) * 0.12 * Math.abs(i) / 5, rz: -0.62, order: 'YXZ' });
  c.box('red', 0.12, 0.12, 2.6, 6.4, 0.16, 0); c.box('red', 0.1, 0.1, 2.0, 5.6, 0.9, 0);
  c.coupler(6.55, 0.62);
  // cylinders and steam chests
  for (const z of [-1.05, 1.05]) { c.barrel('black', 0.33, 3.2, 4.35, 1.05, z, 14); c.box('black', 1.05, 0.42, 0.5, 3.78, 1.55, z * 0.92); c.box('brass', 0.06, 0.62, 0.62, 4.36, 1.05, z); c.box('brass', 0.06, 0.62, 0.62, 3.19, 1.05, z); }
  c.box('black', 0.9, 0.8, 1.6, 3.78, 1.62, 0); // saddle
  // crosshead guides
  for (const z of [-1.05, 1.05]) for (const dy of [-0.13, 0.13]) c.box('steel', 1.9, 0.05, 0.08, 2.3, 1.05 + dy, z);
  // smokebox, boiler, firebox
  c.barrel('black', br + 0.06, 3.6, 5.35, by, 0, 22);
  c.box('black', 0.06, br * 1.75, br * 1.75, 5.38, by, 0);
  c.box('brass', 0.08, 0.1, 0.5, 5.42, by, 0); c.post('brass', 0.07, 0.07, 0.05, 5.42, by - 0.05, 0.2);
  c.barrel('jacket', br, -1.7, 3.6, by, 0, 22);
  for (const x of [-1.0, 0.4, 1.8, 3.1]) c.barrel('brass', br + 0.012, x, x + 0.08, by, 0, 22);
  c.box('jacket', 1.7, 1.55, 1.75, -2.45, 2.15, 0); c.box('black', 1.75, 0.18, 1.8, -2.45, 1.38, 0);
  // stack: a diamond spark-arrester stack
  c.post('black', 0.26, 0.24, 0.55, 4.6, by + br - 0.05, 0, 14);
  c.post('black', 0.24, 0.62, 0.62, 4.6, by + br + 0.5, 0, 16);
  c.post('black', 0.62, 0.36, 0.42, 4.6, by + br + 1.12, 0, 16);
  c.post('black', 0.4, 0.4, 0.06, 4.6, by + br + 1.52, 0, 16);
  c.stacks.push(new THREE.Vector3(4.6, by + br + 1.6, 0));
  // domes, sandbox, bell, whistle, headlamp
  c.post('brass', 0.4, 0.36, 0.62, 1.2, by + br - 0.1, 0, 16); c.post('brass', 0.36, 0.1, 0.22, 1.2, by + br + 0.52, 0, 16);
  c.post('jacket', 0.36, 0.32, 0.5, 2.7, by + br - 0.1, 0, 14); c.post('jacket', 0.32, 0.08, 0.2, 2.7, by + br + 0.4, 0, 14);
  c.box('black', 0.08, 0.5, 0.6, 3.35, by + br + 0.2, 0); c.post('brass', 0.08, 0.22, 0.28, 3.35, by + br + 0.25, 0, 12);
  c.post('brass', 0.035, 0.035, 0.4, -0.2, by + br, 0.05, 6); c.post('brass', 0.07, 0.06, 0.24, -0.2, by + br + 0.4, 0.05, 8);
  c.box('black', 0.62, 0.62, 0.68, 5.15, by + br + 0.42, 0); c.box('brass', 0.08, 0.5, 0.5, 5.48, by + br + 0.42, 0); c.box('lamp', 0.03, 0.4, 0.4, 5.53, by + br + 0.42, 0);
  c.box('black', 0.7, 0.08, 0.76, 5.15, by + br + 0.76, 0); c.box('wood', 0.2, 0.1, 0.5, 5.15, by + br + 0.1, 0);
  c.lamps.push(new THREE.Vector3(5.6, by + br + 0.42, 0));
  // running boards and handrails
  for (const z of [-1.28, 1.28]) { c.box('wood', 6.0, 0.06, 0.42, 0.7, 1.6, z); c.box('black', 6.0, 0.08, 0.05, 0.7, 1.56, z * 1.16); }
  for (const z of [-0.86, 0.86]) { c.box('brass', 5.4, 0.035, 0.035, 0.9, by + 0.36, z); for (const x of [-1.5, 0.5, 2.5]) c.box('brass', 0.03, 0.18, 0.03, x, by + 0.28, z * 0.94); }
  // cab: varnished wood with arched roof, windows, the number plate
  const cx = -4.05, cw = 2.85;
  c.box('red', 2.3, 0.2, cw + 0.1, cx, 1.66, 0);
  for (const z of [-1, 1]) {
    c.box('wood', 2.3, 1.05, 0.08, cx, 2.25, z * cw / 2); c.box('wood', 0.3, 1.4, 0.08, cx + 1.0, 3.45, z * cw / 2); c.box('wood', 0.3, 1.4, 0.08, cx - 1.0, 3.45, z * cw / 2); c.box('wood', 0.25, 1.4, 0.08, cx, 3.45, z * cw / 2);
    c.box('glass', 0.62, 0.95, 0.04, cx + 0.5, 3.4, z * cw / 2); c.box('glass', 0.62, 0.95, 0.04, cx - 0.5, 3.4, z * cw / 2);
    c.box('red', 2.34, 0.12, 0.1, cx, 2.8, z * cw / 2); c.box('red', 2.34, 0.12, 0.1, cx, 1.75, z * cw / 2);
  }
  c.box('wood', 0.08, 2.4, 0.5, cx + 1.12, 2.9, 1.15); c.box('wood', 0.08, 2.4, 0.5, cx + 1.12, 2.9, -1.15); c.box('wood', 0.08, 0.5, cw, cx + 1.12, 4.0, 0);
  c.box('glass', 0.04, 0.6, 0.5, cx + 1.14, 3.5, 0.95); c.box('glass', 0.04, 0.6, 0.5, cx + 1.14, 3.5, -0.95);
  for (let i = -2; i <= 2; i++) c.box('red', 2.7, 0.1, 0.72, cx - 0.05, 4.33 - Math.abs(i) * Math.abs(i) * 0.06, i * 0.66, { rx: -i * 0.17 });
  c.box('black', 2.4, 0.06, 0.2, cx, 4.48, 0);
  c.lettering(kit.lettering(String(num), '', '#e7c96c'), 0.9, 0.45, cx, 2.25, 0); // number on the cab side
  c.extras.push({ kind: 'cabPlate', number: num, name });
  // backhead and firedoor visible from the cab
  c.box('black', 0.05, 1.2, 1.4, -2.92, 2.4, 0); c.box('brass', 0.03, 0.3, 0.4, -2.94, 1.95, 0); c.box('brass', 0.03, 0.12, 0.12, -2.94, 2.95, 0.4);
  c.seats.push({ x: cx - 0.2, y: 1.77, z: 0.75, yaw: 0, role: 'engineer' }, { x: cx - 0.5, y: 1.77, z: -0.7, yaw: 0, role: 'fireman' });
  // name panel on the sand dome sides
  c.lettering(kit.lettering(name.toUpperCase(), '', '#e7c96c'), 1.6, 0.2, 1.2, by - 0.25, 0);
  // drivers and truck: axles (wheels drawn instanced)
  c.drivers = [-1.35, -3.15]; c.crank = 0.36;
  for (const x of c.drivers) c.axles.push({ x, r: 0.86, driver: true });
  for (const x of [3.35, 4.55]) c.axles.push({ x, r: 0.42 });
  for (const z of [-0.95, 0.95]) { c.box('black', 1.7, 0.14, 0.12, 3.95, 0.5, z); c.box('black', 0.3, 0.45, 0.16, 3.95, 0.65, z); }
  // spring rigging and equalizers over the drivers
  for (const z of [-0.78, 0.78]) { c.box('steel', 2.4, 0.08, 0.1, -2.25, 1.15, z); for (const x of c.drivers) c.box('black', 0.4, 0.5, 0.18, x, 1.0, z); }
  c.cylinders = [-1.05, 1.05];
  return c;
}

/** The tender: water tank, coal space, two trucks. */
export function buildTender(kit, opts = {}) {
  const L = 7.0, c = car(kit, 'tender', L, { bogies: [1.9, -1.9] });
  c.box('black', 6.6, 0.25, 2.6, 0, 1.18, 0);
  c.box('black', 6.4, 1.55, 2.7, -0.2, 2.05, 0);
  c.box('red', 6.42, 0.1, 2.72, -0.2, 2.82, 0); c.box('red', 6.42, 0.1, 2.72, -0.2, 1.32, 0);
  c.box('black', 1.6, 0.6, 2.7, 3.0, 2.2, 0); // the coal board front
  c.box('coal', 3.0, 0.5, 2.3, 1.7, 2.95, 0, { rz: 0.06 });
  for (let i = 0; i < 9; i++) c.box('coal', 0.45, 0.25, 0.4, 0.5 + (i % 3) * 0.9, 3.2 + (i % 2) * 0.05, -0.8 + Math.floor(i / 3) * 0.75, { ry: i, rx: i * 0.4 });
  c.post('black', 0.32, 0.32, 0.16, -2.2, 2.83, 0, 12); c.post('iron', 0.35, 0.35, 0.03, -2.2, 2.99, 0, 12); // water hatch
  for (const z of [-1, 1]) c.box('brass', 5.0, 0.035, 0.035, -0.4, 2.95, z * 1.34);
  c.lettering(kit.lettering(RAIL_NAME.toUpperCase(), '', '#e7c96c'), 5.2, 0.62, -0.2, 2.15, 0);
  c.truck(1.9); c.truck(-1.9);
  c.coupler(-3.4); c.coupler(3.4);
  c.box('black', 0.05, 0.4, 0.06, -3.3, 2.6, 0.9); c.box('red', 0.06, 0.25, 0.25, -3.33, 2.75, 0.9); // a marker lamp
  return c;
}

/** An open-platform wooden passenger coach (or baggage/mail car with kind 'baggage'). */
export function buildCoach(kit, opts = {}) {
  const baggage = opts.kind === 'baggage', L = baggage ? 13 : 16.4, hl = L / 2 - 1.0, W = 2.92, paint = baggage ? 'mail' : 'coach';
  const c = car(kit, baggage ? 'baggage' : 'coach', L, { bogies: [L / 2 - 2.6, -(L / 2 - 2.6)], halfWidth: W / 2 });
  c.box('black', L - 1.6, 0.25, 2.6, 0, 1.12, 0);
  for (const z of [-1, 1]) for (const dz of [-0.45, 0.45]) c.box('iron', L - 3, 0.03, 0.03, 0, 0.98 - Math.abs(dz) * 0.1, z * dz); // truss rods
  for (const x of [-1.6, 1.6]) c.box('black', 0.12, 0.38, 2.2, x, 0.88, 0);
  // body
  const yb = 1.28, h = 2.45;
  c.box(paint, hl * 2, h, W, 0, yb + h / 2, 0);
  c.box('wood', hl * 2 + 0.04, 0.12, W + 0.04, 0, yb + 0.05, 0); c.box('wood', hl * 2 + 0.04, 0.08, W + 0.04, 0, yb + h - 0.02, 0);
  if (!baggage) {
    const n = 11, step = (hl * 2 - 1.2) / n;
    for (let i = 0; i < n; i++) {
      const x = -hl + 0.6 + step * (i + 0.5);
      for (const z of [-1, 1]) { c.box('glass', step * 0.62, 0.85, 0.03, x, yb + 1.45, z * (W / 2 + 0.005)); c.box('wood', step * 0.8, 0.08, 0.05, x, yb + 1.93, z * (W / 2 + 0.01)); c.box('wood', step * 0.75, 0.06, 0.06, x, yb + 0.99, z * (W / 2 + 0.02)); }
    }
    c.lettering(kit.lettering(RAIL_NAME.toUpperCase(), '', '#d9b65c'), 7.5, 0.6, 0, yb + 2.18, 0);
    c.lettering(kit.lettering(String(opts.number ?? 12), '', '#d9b65c'), 0.6, 0.6, -hl + 0.7, yb + 0.62, 0);
    // seats inside, a stove, lamps
    for (let i = 0; i < 9; i++) for (const z of [-0.72, 0.72]) {
      const x = -hl + 1.4 + i * ((hl * 2 - 2.8) / 8);
      c.box('leather', 0.5, 0.12, 0.95, x, yb + 0.48, z); c.box('leather', 0.1, 0.55, 0.95, x - 0.24, yb + 0.78, z, { rz: -0.1 });
      c.seats.push({ x: x + 0.05, y: yb + 0.08, z, yaw: 0, role: 'passenger' });
    }
    c.box('black', 0.5, 1.0, 0.5, hl - 0.4, yb + 0.5, 0.95);
  } else {
    for (const z of [-1, 1]) { c.box('wood', 1.6, 2.0, 0.05, 0, yb + 1.05, z * (W / 2 + 0.01)); c.box('iron', 1.9, 0.05, 0.06, 0, yb + 2.12, z * (W / 2 + 0.03)); c.box('glass', 0.5, 0.5, 0.03, hl - 1.2, yb + 1.6, z * (W / 2 + 0.005)); c.box('glass', 0.5, 0.5, 0.03, -hl + 1.2, yb + 1.6, z * (W / 2 + 0.005)); }
    c.lettering(kit.lettering('U.S. MAIL', RAIL_NAME, '#d9b65c'), 3.4, 0.5, -hl * 0.55, yb + 1.9, 0);
    c.lettering(kit.lettering('EXPRESS', '', '#d9b65c'), 2.4, 0.45, hl * 0.55, yb + 1.9, 0);
  }
  // clerestory roof: lower deck slopes, raised clerestory with little windows, end hoods
  for (const z of [-1, 1]) c.box('black', hl * 2 + 0.6, 0.06, 0.95, 0, yb + h + 0.1, z * 1.05, { rx: z * 0.18 });
  c.box(paint, hl * 2 - 0.4, 0.42, 1.25, 0, yb + h + 0.38, 0);
  for (let i = 0; i < (baggage ? 0 : 14); i++) for (const z of [-1, 1]) c.box('glass', 0.42, 0.24, 0.02, -hl + 0.8 + i * ((hl * 2 - 1.6) / 13), yb + h + 0.38, z * 0.63);
  c.box('black', hl * 2 - 0.2, 0.06, 1.45, 0, yb + h + 0.62, 0);
  for (const s of [-1, 1]) c.box('black', 0.9, 0.06, 1.3, s * (hl + 0.1), yb + h + 0.55, 0, { rz: s * 0.35 });
  // end platforms, railings, steps, doors
  for (const s of [-1, 1]) {
    const px = s * (hl + 0.5);
    c.box('wood', 1.0, 0.1, 2.6, px, yb - 0.02, 0);
    c.box('wood', 0.06, 2.0, 0.9, s * (hl + 0.02), yb + 1.0, 0); c.box('glass', 0.03, 0.6, 0.5, s * (hl + 0.05), yb + 1.5, 0);
    for (const z of [-1, 1]) { c.box('iron', 0.04, 0.9, 0.04, px + s * 0.42, yb + 0.45, z * 1.25); c.box('iron', 0.9, 0.04, 0.04, px, yb + 0.9, z * 1.25); c.box('iron', 0.04, 0.04, 0.9, px + s * 0.42, yb + 0.9, z * 0.85); c.box('wood', 0.7, 0.05, 0.4, px, yb - 0.4, z * 1.38); c.box('wood', 0.7, 0.05, 0.4, px, yb - 0.75, z * 1.5); }
    c.box('black', 0.06, 2.6, 0.06, px + s * 0.42, yb + 1.3, 0.0);
    c.coupler(s * (L / 2 - 0.15));
  }
  c.truck(L / 2 - 2.6, 0.45, 1.8); c.truck(-(L / 2 - 2.6), 0.45, 1.8);
  c.interiorLight = new THREE.Vector3(0, yb + 2.2, 0);
  return c;
}

/** Freight: boxcar, flatcar (with lumber or rails), ore car (copper ore from the mine), caboose. */
export function buildFreight(kit, kind = 'boxcar', opts = {}) {
  if (kind === 'caboose') return buildCaboose(kit, opts);
  const L = kind === 'ore' ? 7.2 : 10.6, c = car(kit, kind, L, { bogies: [L / 2 - 1.8, -(L / 2 - 1.8)], halfWidth: 1.4 });
  c.box('black', L - 0.2, 0.3, 2.5, 0, 1.12, 0);
  if (kind === 'boxcar') {
    c.box('boxcar', L - 0.3, 2.6, 2.8, 0, 2.6, 0);
    for (const z of [-1, 1]) { c.box('wood', 1.9, 2.3, 0.06, 0.3, 2.5, z * 1.43); c.box('iron', 2.4, 0.06, 0.08, 0.3, 3.72, z * 1.45); c.box('iron', 0.05, 2.5, 0.06, -0.62, 2.5, z * 1.46); }
    c.box('wood', L - 0.2, 0.08, 2.95, 0, 3.95, 0, {}); c.box('wood', L - 0.3, 0.06, 0.5, 0, 4.02, 0); // the roof walk
    for (const s of [-1, 1]) { for (let k = 0; k < 6; k++) c.box('iron', 0.04, 0.04, 0.45, s * (L / 2 - 0.12), 1.6 + k * 0.38, 1.05); c.box('iron', 0.08, 0.25, 0.08, s * (L / 2 - 0.3), 4.15, -1.1); }
    c.lettering(kit.lettering(`A.& S. ${opts.number ?? 3112}`, 'CAPY 40000', '#efe6d0'), 3.2, 0.5, -L / 4 - 0.4, 3.2, 0);
  } else if (kind === 'flat') {
    c.box('wood', L - 0.2, 0.12, 2.7, 0, 1.33, 0);
    for (let i = -4; i <= 4; i++) for (const z of [-1, 1]) c.box('wood', 0.12, 0.9, 0.12, i * (L / 9), 1.8, z * 1.3);
    if (opts.load === 'rails') for (let i = 0; i < 10; i++) c.box('steel', L - 0.6, 0.12, 0.1, 0, 1.46 + Math.floor(i / 5) * 0.13, -0.8 + (i % 5) * 0.4);
    else for (let i = 0; i < 9; i++) c.box('barkOak', L - 0.8, 0.42, 0.42, 0, 1.6 + Math.floor(i / 3) * 0.4, -0.9 + (i % 3) * 0.9, { rx: i }); // logs from Greywind
  } else if (kind === 'ore') {
    for (const z of [-1, 1]) c.box('wood', L - 0.6, 1.0, 0.1, 0, 1.9, z * 1.25, { rx: z * 0.18 });
    for (const s of [-1, 1]) c.box('wood', 0.1, 1.0, 2.4, s * (L / 2 - 0.35), 1.9, 0);
    c.box('ore', L - 0.9, 0.5, 2.2, 0, 2.15, 0); for (let i = 0; i < 12; i++) c.box('ore', 0.5, 0.35, 0.5, -L / 2 + 0.9 + (i % 6) * 1.05, 2.45, -0.5 + Math.floor(i / 6), { ry: i, rx: i * 0.7 });
    c.lettering(kit.lettering('COPPER GULCH', '', '#efe6d0'), 2.8, 0.32, 0, 1.95, 0);
  }
  for (const s of [-1, 1]) c.coupler(s * (L / 2 - 0.1));
  c.truck(L / 2 - 1.8); c.truck(-(L / 2 - 1.8));
  return c;
}

function buildCaboose(kit, opts) {
  const L = 8.8, c = car(kit, 'caboose', L, { bogies: [2.6, -2.6], halfWidth: 1.4 });
  c.box('black', L - 0.2, 0.3, 2.5, 0, 1.12, 0);
  c.box('red', L - 1.8, 2.3, 2.7, 0, 2.45, 0);
  c.box('red', 2.6, 1.1, 2.3, 0.4, 4.1, 0); c.box('black', 2.9, 0.08, 2.6, 0.4, 4.7, 0); // cupola
  for (const z of [-1, 1]) { c.box('glass', 0.55, 0.45, 0.03, 0.4, 4.15, z * 1.16); c.box('glass', 0.5, 0.6, 0.03, -2.2, 2.75, z * 1.36); c.box('glass', 0.5, 0.6, 0.03, 2.4, 2.75, z * 1.36); }
  c.box('black', L - 1.6, 0.08, 2.9, 0, 3.64, 0);
  c.post('black', 0.08, 0.08, 1.0, -2.8, 3.65, 0.7, 8);
  for (const s of [-1, 1]) { c.box('wood', 0.9, 0.1, 2.6, s * (L / 2 - 0.45), 1.25, 0); for (const z of [-1, 1]) c.box('iron', 0.04, 0.9, 0.04, s * (L / 2 - 0.1), 1.7, z * 1.2); c.box('iron', 0.04, 0.04, 2.4, s * (L / 2 - 0.1), 2.15, 0); c.coupler(s * (L / 2 - 0.1)); }
  c.lettering(kit.lettering('A.& S.', '', '#efe6d0'), 1.8, 0.45, 0, 2.9, 0);
  c.lamps.push(new THREE.Vector3(-L / 2 + 0.2, 2.5, 1.2), new THREE.Vector3(-L / 2 + 0.2, 2.5, -1.2));
  c.truck(2.6); c.truck(-2.6);
  return c;
}

/** Turns a built car into a THREE.Group (merged per material). Returns { group, info, tris }. */
export function finishCar(c, name) {
  const group = new THREE.Group(); group.name = name;
  const tris = c.B.build(group, name);
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group, info: c, tris };
}
