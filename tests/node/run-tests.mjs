// Unit tests for Part 0 logic. Run from the project root: npm test
import assert from 'node:assert/strict';
import { WEAPONS, HIT_ZONES } from '../../src/data/weapons.js';
import { Arsenal, weaponClass } from '../../src/combat/Weapons.js';
import { RNG } from '../../src/core/utils/rng.js';
import { SimplexNoise, fbm2, ridged2, warp2 } from '../../src/core/utils/noise.js';
import { Spring, wrapAngle, damp, formatPlaytime } from '../../src/core/utils/math.js';
import { EventBus } from '../../src/core/EventBus.js';
import { EVENTS, GAME_SAVED } from '../../src/core/Events.js';
import { Settings } from '../../src/core/Settings.js';
import Inventory from '../../src/core/Inventory.js';
import Wallet from '../../src/core/Wallet.js';
import { Save } from '../../src/core/Save.js';
import { Storage } from '../../src/core/Storage.js';
import { Physics } from '../../src/core/Physics.js';
import { Entities } from '../../src/core/Entities.js';
import { loadModules } from '../../src/core/ModuleLoader.js';
import { MODULES } from '../../src/core/modules.js';
import { getFallback, FALLBACKS } from '../../src/core/Fallbacks.js';
import { Vector3 } from 'three';
import { honorTier } from '../../src/data/honor.js';
import { ITEMS } from '../../src/data/items.js';
import { ECONOMY } from '../../src/data/economy.js';
import { WORLD } from '../../src/data/world.js';
import { generateWorld, generateWorldSync, transferList } from '../../src/world/terrain/Generator.js';
import { TerrainData } from '../../src/world/terrain/TerrainData.js';
import { sampleCatmullRom, segmentDistance, smoothProfile } from '../../src/world/terrain/Splines.js';
import { limitGrade } from '../../src/world/terrain/Carving.js';
import { triangleHeight, N as GRID_N } from '../../src/world/terrain/Grid.js';
import Sky, { TUNING as SKY_TUNING, SKY_KEYS } from '../../src/world/Sky.js';
import { SPECIES } from '../../src/world/vegetation/Species.js';
import { poisson, createScatter, STRIDE as VSTRIDE } from '../../src/world/vegetation/Scatter.js';
import { mulberry32 } from '../../src/core/utils/rng.js';
import { qFromEuler, qMul, qSlerp, qRotate, qInvert } from '../../src/characters/anim/QMath.js';
import { compileTrack, sampleTrack } from '../../src/characters/anim/Curves.js';
import { solveTwoBone } from '../../src/characters/anim/IK.js';
import { COMPILED, ALL_STATES, LOCO_STATES, PROCEDURAL_STATES } from '../../src/characters/anim/Clips.js';
import { Locomotion, blendGait } from '../../src/characters/anim/Locomotion.js';
import { BONES, B as BONE, REST, OFFSET } from '../../src/characters/rig/Bones.js';
import { resolveLook, ROLES } from '../../src/characters/rig/Outfits.js';
import { GAITS, gaitWeights, blendGaits, legPhase } from '../../src/horse/anim/Gaits.js';
import { resolveHorse, COATS } from '../../src/horse/rig/Coats.js';
import { HBONES, HB as HBONE, HREST, LEGS as HLEGS } from '../../src/horse/rig/HorseBones.js';
import Weather, { STATES as WEATHER_STATES, TUNING as WEATHER_TUNING } from '../../src/world/Weather.js';
import { NavGraph } from '../../src/ai/Navigation.js';
import { aimError } from '../../src/ai/Tactics.js';
import LawSystem, { TUNING as LAW_TUNING } from '../../src/ai/LawSystem.js';
import Honor, { HONOR_ACT } from '../../src/social/Honor.js';
import { pickLine, countLines } from '../../src/social/Phrases.js';
import { syllables, voiceFor } from '../../src/social/Voice.js';
import { validateTree } from '../../src/social/Dialogue.js';
import { DIALOGUES } from '../../src/social/dialogues/index.js';
import Shops, { SHOPS, RUMORS } from '../../src/town/Shops.js';

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (err) { failed++; console.error(`  ✗ ${name}\n    ${err.stack?.split('\n').slice(0, 3).join('\n    ')}`); }
}
const near = (a, b, eps = 1e-6, msg) => assert.ok(Math.abs(a - b) <= eps, msg || `${a} ≉ ${b}`);

function fakeGame() {
  const game = { events: new EventBus(), state: 'playing', now: 100, playtime: 0, systems: new Map(), ui: { moneyPopup() {} } };
  game.settings = new Settings(game);
  game.get = (id) => game.systems.get(id);
  game.sys = (id) => game.systems.get(id) || getFallback(id);
  game.entities = new Entities(game);
  return game;
}

console.log('utils');
await test('RNG is deterministic and forks independently', () => {
  const a = new RNG(1899), b = new RNG(1899);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
  const f1 = new RNG(1899).fork('trees').next(), f2 = new RNG(1899).fork('rocks').next();
  assert.notEqual(f1, f2);
  const r = new RNG('seed'); for (let i = 0; i < 1000; i++) { const v = r.int(2, 5); assert.ok(v >= 2 && v <= 5 && Number.isInteger(v)); }
});
await test('simplex noise stays in range and is seeded', () => {
  const n1 = new SimplexNoise(1899), n2 = new SimplexNoise(1899), n3 = new SimplexNoise(7);
  let min = Infinity, max = -Infinity, diff = 0;
  for (let i = 0; i < 4000; i++) {
    const x = (i % 63) * 0.173, y = Math.floor(i / 63) * 0.219;
    const v = n1.noise2(x, y), w = n1.noise3(x, y, 0.5 * x);
    assert.equal(v, n2.noise2(x, y));
    min = Math.min(min, v, w); max = Math.max(max, v, w); diff += Math.abs(v - n3.noise2(x, y));
  }
  assert.ok(min >= -1.0001 && max <= 1.0001, `range ${min}..${max}`);
  assert.ok(max - min > 1.2, 'noise should have contrast');
  assert.ok(diff > 10, 'different seeds should differ');
  const f = fbm2(n1, 3.3, 1.1), r = ridged2(n1, 3.3, 1.1), w = warp2(n1, 3.3, 1.1);
  assert.ok(Math.abs(f) <= 1 && r >= 0 && r <= 1 && Math.abs(w) <= 1);
});
await test('critically damped spring converges without overshoot', () => {
  const s = new Spring(0, 12); s.target = 1;
  let maxV = 0;
  for (let i = 0; i < 120; i++) { s.update(1 / 30); maxV = Math.max(maxV, s.value); }
  near(s.value, 1, 1e-4); assert.ok(maxV <= 1 + 1e-9, 'overshoot');
  near(Math.abs(wrapAngle(3 * Math.PI)), Math.PI, 1e-9); near(wrapAngle(0.5 + 4 * Math.PI), 0.5, 1e-9); near(damp(0, 10, 5, 0), 0);
  assert.equal(formatPlaytime(3725), '1 h 02 m');
});

console.log('core');
await test('event bus: on, once, off, isolated failures', () => {
  const bus = new EventBus(); let a = 0, b = 0;
  const off = bus.on('x', () => a++); bus.once('x', () => b++); bus.on('x', () => { throw new Error('boom'); });
  const err = console.error; console.error = () => {};
  bus.emit('x'); bus.emit('x'); off(); bus.emit('x');
  console.error = err;
  assert.equal(a, 2); assert.equal(b, 1);
  assert.equal(EVENTS.GAME_SAVED, 'game:saved'); assert.equal(GAME_SAVED, 'game:saved');
});
await test('settings: dotted paths, defaults merge, reset keeps the benchmark', () => {
  const g = fakeGame(); let seen = null;
  g.events.on(EVENTS.SETTINGS_CHANGED, (e) => { seen = e; });
  g.settings.set('volumes.music', 0.25); g.settings.set('detectedQuality', 'medium');
  assert.equal(g.settings.get('volumes.music'), 0.25); assert.deepEqual(seen, { key: 'detectedQuality', value: 'medium' });
  assert.deepEqual(g.settings.get('keybinds.jump'), ['Space']);
  g.settings.reset();
  assert.equal(g.settings.get('volumes.music'), 0.7); assert.equal(g.settings.get('detectedQuality'), 'medium');
});
await test('inventory and wallet: add, remove, spend, events, round trip', () => {
  const g = fakeGame(), inv = new Inventory(g), wal = new Wallet(g); const log = [];
  g.events.on(EVENTS.ITEM_ADDED, (e) => log.push(['add', e.id, e.qty])); g.events.on(EVENTS.MONEY_CHANGED, (e) => log.push(['money', e.delta]));
  inv.add('canned_beans', 2); inv.add('ammo_revolver', 24);
  assert.equal(inv.count('canned_beans'), 2); assert.ok(inv.remove('canned_beans')); assert.ok(!inv.remove('canned_beans', 5));
  assert.equal(inv.list('ammo').length, 1);
  assert.equal(wal.money, ECONOMY.startingMoney); assert.ok(!wal.spend(100)); assert.ok(wal.spend(2.5)); wal.add(0.3);
  near(wal.money, 9.8, 1e-9);
  const inv2 = new Inventory(g); inv2.deserialize(inv.serialize()); assert.equal(inv2.count('ammo_revolver'), 24);
  assert.deepEqual(log[0], ['add', 'canned_beans', 2]);
});
await test('save: round trip, slots, latest, corrupted data', () => {
  const g = fakeGame(), inv = new Inventory(g), wal = new Wallet(g);
  g.systems.set('inventory', inv); g.systems.set('wallet', wal); g.player = { position: new Vector3(3, 0, 4) };
  g.save = new Save(g);
  inv.add('jerky', 3); wal.add(40);
  assert.ok(g.save.save('2'));
  inv.remove('jerky', 3); wal.spend(50);
  assert.ok(g.save.load('2'));
  assert.equal(inv.count('jerky'), 3); near(wal.money, 52, 1e-9);
  assert.equal(g.save.latest().slot, '2');
  Storage.set('sundown.save.3', '{not json'); const warn = console.warn; console.warn = () => {};
  assert.equal(g.save.read('3'), null); console.warn = warn; Storage.remove('sundown.save.3');
  assert.ok(g.save.slots().find((s) => s.slot === '1').empty);
  assert.equal(g.save.slots().find((s) => s.slot === '2').location, 'Test ground');
});
await test('physics: walls push out, steps climb, tall boxes block', () => {
  const g = fakeGame(), ph = new Physics(g); g.physics = ph;
  ph.addCollider({ type: 'box', position: new Vector3(2, 1, 0), size: new Vector3(1, 2, 4) });
  const pos = new Vector3(1.2, 0, 0), vel = new Vector3(3, 0, 0);
  for (let i = 0; i < 30; i++) ph.moveCapsule(pos, vel, 0.35, 1.8, 1 / 30, { wasGrounded: true });
  assert.ok(pos.x <= 1.5 - 0.35 + 1e-6, `stopped at wall, x=${pos.x}`); near(vel.x, 0, 1e-9);
  ph.addCollider({ type: 'box', position: new Vector3(0, 0.15, 5), size: new Vector3(2, 0.3, 2) });
  const p2 = new Vector3(0, 0, 3), v2 = new Vector3(0, 0, 2.5);
  for (let i = 0; i < 24; i++) ph.moveCapsule(p2, v2, 0.35, 1.8, 1 / 30, { wasGrounded: true });
  near(p2.y, 0.3, 1e-6, `stepped up onto the 0.3 m box, y=${p2.y}`);
  for (let i = 0; i < 30; i++) ph.moveCapsule(p2, v2, 0.35, 1.8, 1 / 30, { wasGrounded: true });
  near(p2.y, 0, 1e-6, `stepped back down off the far side, y=${p2.y}`);
  ph.addCollider({ type: 'box', position: new Vector3(0, 0.5, 12), size: new Vector3(2, 1, 2) });
  const p4 = new Vector3(0, 0, 9.5), v4 = new Vector3(0, 0, 2.5);
  for (let i = 0; i < 30; i++) ph.moveCapsule(p4, v4, 0.35, 1.8, 1 / 30, { wasGrounded: true });
  assert.ok(p4.y === 0 && p4.z <= 11 - 0.35 + 1e-6, `a 1 m box blocks instead of being climbed (y=${p4.y}, z=${p4.z})`);
  ph.addCollider({ type: 'cylinder', position: new Vector3(0, 0, -3), radius: 0.2, height: 2 });
  const p3 = new Vector3(0.05, 0, -2.6), v3 = new Vector3(0, 0, 0);
  ph.moveCapsule(p3, v3, 0.35, 1.8, 1 / 30, { wasGrounded: true });
  assert.ok(Math.hypot(p3.x, p3.z + 3) >= 0.55 - 1e-6, 'pushed out of post');
});
await test('physics: rotated boxes and rays', () => {
  const g = fakeGame(), ph = new Physics(g);
  ph.addCollider({ type: 'box', position: new Vector3(0, 1, -10), size: new Vector3(2, 2, 2) });
  const hit = ph.raycast(new Vector3(0, 1, 0), new Vector3(0, 0, -1), 50, { ignoreEntities: true });
  near(hit.distance, 9, 1e-6); near(hit.normal.z, 1, 1e-6); near(hit.point.z, -9, 1e-6);
  ph.addCollider({ type: 'cylinder', position: new Vector3(10, 0, 0), radius: 0.5, height: 3 });
  const h2 = ph.raycast(new Vector3(0, 1, 0), new Vector3(1, 0, 0), 50, { ignoreEntities: true });
  near(h2.distance, 9.5, 1e-6); near(h2.normal.x, -1, 1e-6);
  ph.addCollider({ type: 'sphere', position: new Vector3(0, 1, 10), radius: 1 });
  near(ph.raycast(new Vector3(0, 1, 0), new Vector3(0, 0, 1), 50, { ignoreEntities: true }).distance, 9, 1e-6);
  const down = ph.raycast(new Vector3(30, 5, 30), new Vector3(0, -1, 0), 50, { ignoreEntities: true });
  near(down.distance, 5, 1e-6, 'falls through to the terrain fallback plane');
  const rot = ph.addCollider({ type: 'box', position: new Vector3(30, 1, 0), size: new Vector3(4, 2, 0.5), rotationY: Math.PI / 2 });
  const p = new Vector3(30.3, 0, 1.5), v = new Vector3(0, 0, 0);
  ph.moveCapsule(p, v, 0.35, 1.8, 1 / 30, { wasGrounded: true });
  assert.ok(Math.abs(p.x - 30) >= 0.25 + 0.35 - 1e-6, `rotated wall pushes along x, x=${p.x}`);
  ph.removeCollider(rot); assert.ok(!ph.colliders.has(rot));
});
await test('loader: present modules register, missing ones fall back', async () => {
  const g = fakeGame(); const registered = [];
  g.register = (id, sys, order) => { registered.push([id, order]); g.systems.set(id, sys); };
  const info = console.info; console.info = () => {};
  const report = await loadModules(g, [{ id: 'base', file: 'core/System.js', part: 0, order: 5 }, { id: 'terrain', file: 'world/NotBuiltYet.js', part: 1, order: 10 }]);
  console.info = info;
  assert.deepEqual(report.loaded, ['base']); assert.deepEqual(report.missing, ['terrain']);
  assert.deepEqual(registered, [['base', 5]]);
  assert.equal(g.sys('terrain').getHeightAt(5, 5), 0);
  assert.equal(g.sys('somethingNew').anyMethod(), null);
  assert.equal(MODULES.length, 53); assert.equal(new Set(MODULES.map((m) => m.id)).size, 53); // Part 18: railroad, density, trains, traffic, vehicles; Part 20: wardrobe; Part 21: activities; Part 22: garage, gunsmith, homestead; Part 23: romance; Part 25f: gold; Part 26b: castle; Part 26c: hollow; Part 26d: bard
  for (const m of MODULES) assert.ok(FALLBACKS[m.id], `fallback for ${m.id}`);
});
await test('data: honor tiers, item catalog, pelts, ranch total', () => {
  assert.equal(honorTier(-60).id, 'villainous'); assert.equal(honorTier(-59).id, 'outlaw'); assert.equal(honorTier(0).id, 'drifter');
  assert.equal(honorTier(20).id, 'respected'); assert.equal(honorTier(60).id, 'honorable');
  assert.equal(ITEMS.pelt_bear_3.basePrice, 45); assert.equal(ITEMS.ammo_revolver.pack, 12);
  const total = Object.values(ECONOMY.ranchUpgrades).reduce((s, u) => s + u.cost, 0);
  assert.equal(total, 2400);
});

console.log('terrain (Part 1)');
await test('physics: slopes steeper than maxSlope cannot be climbed', () => {
  const g = fakeGame(), ph = new Physics(g); g.physics = ph;
  // A 60° ramp rising toward +x; the slope limit is 48°.
  const k = Math.tan(Math.PI / 3);
  g.systems.set('terrain', { getHeightAt: (x) => Math.max(0, x) * k, getNormalAt: (x, z, out) => (x > 0 ? out.set(-k, 1, 0).normalize() : out.set(0, 1, 0)), getSurfaceAt: () => 'rock' });
  const p = new Vector3(0.5, 0.5 * k, 0), v = new Vector3(4, 0, 0);
  for (let i = 0; i < 30; i++) { v.x = 4; ph.moveCapsule(p, v, 0.35, 1.8, 1 / 30, { wasGrounded: true }); }
  assert.ok(p.x < 0.6, `blocked on the cliff, x=${p.x}`);
  const q = new Vector3(0.5, 0.5 * k, 0), w = new Vector3(-4, 0, 0);
  ph.moveCapsule(q, w, 0.35, 1.8, 1 / 30, { wasGrounded: true });
  assert.ok(q.x < 0.5, 'walking downhill still works');
});
await test('splines pass through control points and space samples evenly', () => {
  const sp = sampleCatmullRom([[0, 0], [100, 0], [100, 100], [0, 100]], 2);
  near(sp.xs[0], 0); near(sp.zs[sp.zs.length - 1], 100, 1e-6);
  for (let i = 1; i < sp.xs.length; i++) near(Math.hypot(sp.xs[i] - sp.xs[i - 1], sp.zs[i] - sp.zs[i - 1]), sp.length / (sp.xs.length - 1), 0.05);
  near(segmentDistance(5, 3, 0, 0, 10, 0).d, 3); near(segmentDistance(-4, 3, 0, 0, 10, 0).d, 5);
  const h = new Float64Array([0, 0, 10, 0, 0]); smoothProfile(h, 1, 1); assert.ok(h[2] < 10 && h[1] > 0);
  const g = new Float64Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 10]), lock = new Uint8Array(10); lock[0] = lock[9] = 1;
  limitGrade(g, lock, 2, 0.1, 1.25);
  for (let i = 1; i < 10; i++) assert.ok(Math.abs(g[i] - g[i - 1]) <= 10 / 18 * 1.25 * 2 + 1e-6, 'grade spread over the span');
});
const t0 = performance.now();
const world = generateWorldSync();
const genMs = performance.now() - t0;
const td = new TerrainData(world);
await test(`world generates deterministically (${Math.round(genMs)} ms) with heights in 0..~260 m`, () => {
  let min = Infinity, max = -Infinity;
  for (const h of world.heights) { if (h < min) min = h; if (h > max) max = h; }
  assert.ok(min >= -0.01, `min ${min}`); assert.ok(max <= 270 && max >= 230, `max ${max}`);
  const it = generateWorld(); let r = it.next(), yields = 0; while (!r.done) { yields++; r = it.next(); }
  assert.ok(yields > 10, 'generation yields often enough to time-slice');
  for (let k = 0; k < world.heights.length; k += 9973) assert.equal(r.value.heights[k], world.heights[k]);
  const list = transferList(world); assert.ok(list.length >= 10 && list.every((b) => b instanceof ArrayBuffer));
});
await test('regions: Greywind high, valley low, mesas and a flat salt pan in Saltmesa', () => {
  const avg = (x0, z0, x1, z1) => { let s = 0, c = 0; for (let z = z0; z <= z1; z += 16) for (let x = x0; x <= x1; x += 16) { s += td.getHeightAt(x, z); c++; } return s / c; };
  assert.ok(avg(-900, -980, 900, -650) > 120, 'Greywind Range is high');
  assert.ok(avg(-200, -150, 300, 250) < 30, 'Ashwater Valley is low and rolling');
  assert.ok(avg(400, -150, 950, 300) > avg(-200, -150, 300, 250) + 10, 'Blackstone Hills rise in the east');
  let mesa = 0; for (let z = 450; z < 1000; z += 8) for (let x = -1000; x < -350; x += 8) if (td.getHeightAt(x, z) > 30) mesa++;
  assert.ok(mesa > 200, 'Saltmesa has mesas');
  let s = 0, s2 = 0, c = 0; for (let a = 0; a < 60; a++) { const h = td.getHeightAt(-470 + Math.cos(a) * a, 905 + Math.sin(a) * a); s += h; s2 += h * h; c++; }
  assert.ok(Math.sqrt(s2 / c - (s / c) ** 2) < 0.3, 'salt pan is flat');
  assert.equal(td.getRegionAt(0, 0), 'copperbell'); assert.equal(td.getRegionAt(700, 100), 'blackstone');
  assert.equal(td.getRegionAt(-650, 700), 'saltmesa'); assert.equal(td.getRegionAt(150, -800), 'greywind');
});
await test('river: flows downhill, sits near y = 2 in the valley, waterfall and ford', () => {
  const r = world.river;
  for (let i = 1; i < r.level.length; i++) assert.ok(r.level[i] <= r.level[i - 1] + 1e-4, `level rises at ${i}`);
  const wf = r.waterfall; assert.ok(wf.top - wf.bottom >= 20, `waterfall drop ${wf.top - wf.bottom}`);
  let wet = 0;
  for (let i = 0; i < r.xs.length; i += 5) {
    const x = r.xs[i], z = r.zs[i];
    if (r.s[i] > r.length - 200) continue;
    if (td.isWater(x, z)) wet++;
    if (z > -120 && z < 560) { const lvl = td.getWaterLevelAt(x, z); assert.ok(lvl !== null && lvl > 1 && lvl < 3, `level ${lvl} at ${x},${z}`); }
  }
  assert.ok(wet / Math.ceil((r.xs.length - 50) / 5) > 0.9, 'the river has water along its length');
  assert.ok(td.getWaterDepth(r.ford.x, r.ford.z) < 0.6 && td.getWaterDepth(r.ford.x, r.ford.z) > 0.1, 'ford is shallow');
  assert.ok(td.isWater(WORLD.locations.mirrorLake.x, WORLD.locations.mirrorLake.z), 'Mirror Lake holds water');
  assert.ok(!td.isWater(WORLD.locations.copperbell.x, WORLD.locations.copperbell.z), 'Copperbell is dry');
});
await test('pads are flat and roads follow their profiles', () => {
  for (const p of world.pads) {
    for (let a = 0; a < 12; a++) {
      const x = p.x + Math.cos(a) * p.flatRadius * 0.4, z = p.z + Math.sin(a) * p.flatRadius * 0.4;
      if (td.isWater(x, z) || world.riverDist[Math.round((z + 1024) / 2) * GRID_N + Math.round((x + 1024) / 2)] < 30) continue;
      assert.ok(Math.abs(td.getHeightAt(x, z) - p.y) < 0.35, `${p.id} pad not flat`);
    }
  }
  for (const rd of world.roads) {
    const pts = rd.points, n = pts.length / 3;
    for (let i = 1; i < n - 1; i += 7) {
      const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
      const info = td.getRoadInfo(x, z);
      if (info.bridge || td.isWater(x, z) || world.lakeEdge[Math.round((z + 1024) / 2) * GRID_N + Math.round((x + 1024) / 2)] < 4) continue;
      assert.ok(Math.abs(td.getHeightAt(x, z) - y) < 0.2, `${rd.id} sample ${i}: ${td.getHeightAt(x, z)} vs ${y}`);
      assert.ok(info.onRoad, `${rd.id} sample ${i} reports onRoad`);
      const tx = pts[(i + 1) * 3] - pts[(i - 1) * 3], tz = pts[(i + 1) * 3 + 2] - pts[(i - 1) * 3 + 2], l = Math.hypot(tx, tz);
      const side = Math.abs(td.getHeightAt(x - tz / l * 2, z + tx / l * 2) - td.getHeightAt(x + tz / l * 2, z - tx / l * 2));
      assert.ok(side < 0.6, `${rd.id} sample ${i} is level across (${side.toFixed(2)} m)`);
    }
  }
  assert.equal(world.bridges.length, 1); assert.equal(world.fords.length, 1);
  const far = td.getRoadInfo(-900, -900); assert.ok(!far.onRoad && far.distance > 100);
});
await test('terrain queries: heights match the mesh triangles, normals, biomes, surfaces, raycast', () => {
  for (let i = 0; i < 200; i++) {
    const x = -1000 + ((i * 7919) % 2000) + 0.37, z = -1000 + ((i * 104729) % 2000) + 0.61;
    assert.equal(td.getHeightAt(x, z), triangleHeight(world.heights, x, z));
    near(td.getHeightAt(x, z), td.getHeightAt(x + 0.001, z), 0.05, 'continuous');
    const nrm = td.getNormalAt(x, z); assert.ok(nrm.y > 0 && Math.abs(nrm.length() - 1) < 1e-6);
  }
  const c = WORLD.locations;
  assert.equal(td.getBiomeAt(c.saltmesaPost.x, c.saltmesaPost.z), 'desert');
  assert.equal(td.getBiomeAt(c.copperbell.x + 30, c.copperbell.z + 30), 'valley');
  assert.ok(['snow', 'highland'].includes(td.getBiomeAt(c.lumberCamp.x, c.lumberCamp.z)));
  assert.ok(td.getSurfaceAt(c.copperbell.x, c.copperbell.z) === 'road' || td.getSurfaceAt(c.copperbell.x, c.copperbell.z) === 'grass');
  assert.equal(td.getSurfaceAt(world.river.xs[400], world.river.zs[400]), 'water');
  const down = td.raycast(new Vector3(100, 300, 100), new Vector3(0, -1, 0), 500);
  near(down.point.y, td.getHeightAt(100, 100), 0.02); assert.ok(down.normal.y > 0);
  const flat = new Vector3(0, 0, -1), o = new Vector3(150, 60, -300); // north into the Greywind Range
  const hit = td.raycast(o, flat, 1500); assert.ok(hit && hit.distance > 50 && hit.point.y >= td.getHeightAt(hit.point.x, hit.point.z) - 0.05);
  assert.equal(td.raycast(new Vector3(0, 400, 0), new Vector3(0, 1, 0), 100), null);
});

console.log('vegetation');
await test('poisson disk: points stay inside and never closer than the minimum distance', () => {
  const pts = poisson(100, 200, 64, 3, mulberry32(7));
  assert.ok(pts.length / 2 > 150, `enough points (${pts.length / 2})`);
  for (let i = 0; i < pts.length; i += 2) {
    assert.ok(pts[i] >= 100 && pts[i] < 164 && pts[i + 1] >= 200 && pts[i + 1] < 264);
    for (let j = i + 2; j < pts.length; j += 2) assert.ok(Math.hypot(pts[i] - pts[j], pts[i + 1] - pts[j + 1]) >= 3 - 1e-9);
  }
});
await test('scatter: deterministic, on the ground, off roads and out of the water; forests in Greywind, cacti in Saltmesa', () => {
  const a = createScatter(world, SPECIES), b = createScatter(world, SPECIES), ids = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));
  const counts = SPECIES.map(() => 0), check = [[11, 3], [12, 3], [3, 13], [2, 14], [7, 7], [5, 9]]; // forest, valley, desert chunks (Part 26b: Falkenrath took the old forest chunks)
  for (const [cx, cz] of check) {
    const c1 = a.chunk(cx, cz), c2 = b.chunk(cx, cz);
    c1.lists.forEach((l, si) => {
      assert.deepEqual(Array.from(l), Array.from(c2.lists[si]), 'same seed, same plants');
      counts[si] += l.length / VSTRIDE;
      for (let o = 0; o < l.length; o += VSTRIDE) {
        const x = l[o], y = l[o + 1], z = l[o + 2], g = td.getHeightAt(x, z);
        assert.ok(y <= g + 0.01 && y > g - 0.6, `${SPECIES[si].id} sits on the ground (${(y - g).toFixed(2)})`);
        if (SPECIES[si].id !== 'reed') assert.ok(!td.isWater(x, z), `${SPECIES[si].id} not in water`);
        assert.ok(!td.getRoadInfo(x, z).onRoad, `${SPECIES[si].id} not on a road`);
      }
    });
  }
  const pines = counts[ids.pine1] + counts[ids.pine2] + counts[ids.pine3];
  assert.ok(pines > 50, `Greywind has a forest (${pines} pines)`);
  assert.ok(counts[ids.saguaro] + counts[ids.sage] > 20, 'Saltmesa has cacti and sage');
});
await test('Falkenrath (Part 26b): the castle kit is whole, its materials are baked at the Blender sizes, the layout uses only real parts', async () => {
  const fs = await import('node:fs');
  const root = new URL('../../', import.meta.url);
  const { parseKit } = await import('../../src/town/BuildingKit.js');
  const { CASTLE_MATERIALS: MATS, castleLayout, townLayout } = await import('../../src/town/CastleTown.js');
  const { CASTLE_MATERIALS } = await import('../../src/data/bakedMaterials.js');
  const buf = fs.readFileSync(new URL('assets/buildings/castle.sdk', root));
  const kit = parseKit(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const want = ['tower', 'tower_slim', 'turret', 'wall', 'gatehouse', 'keep', 'hall', 'house_a', 'house_b', 'house_c', 'house_d', 'fountain', 'well', 'pylon', 'deck', 'banner', 'terrace'];
  for (const n of want) {
    const P = kit.pieces.get(n); assert.ok(P, `${n} is in the kit`);
    assert.equal(P.lods.length, 2, `${n} has two levels of detail`);
    assert.ok(P.tris[1] <= P.tris[0], `${n}: the far model is no heavier`);
    for (const G of P.lods[0]) assert.ok(MATS[G.mat] || ['roof', 'plaster'].includes(G.mat), `${n} uses a known material (${G.mat})`);
  }
  const py = fs.readFileSync(new URL('tools/blender/castle_materials.py', root), 'utf8');
  for (const [name, metres] of Object.entries(CASTLE_MATERIALS)) {
    for (const k of ['albedo', 'normal', 'orm']) { const b = fs.readFileSync(new URL(`assets/materials/${name}_${k}.webp`, root)); assert.equal(b.toString('ascii', 8, 12), 'WEBP', `${name}_${k} is WebP`); }
    const m = py.match(new RegExp(`'${name}': \\((\\w+), ([\\d.]+),`)); assert.ok(m, `${name} is in CASTLE_MATS`); assert.equal(Number(m[2]), metres, `${name} tile size`);
  }
  for (const it of [...castleLayout(), ...townLayout()]) assert.ok(kit.pieces.has(it.p), `layout piece ${it.p}`);
  const houses = townLayout().filter((h) => h.p.startsWith('house'));
  assert.ok(houses.length >= 10, `a town, not a hamlet (${houses.length} houses)`);
  for (let a = 0; a < houses.length; a++) for (let b = a + 1; b < houses.length; b++) assert.ok(Math.hypot(houses[a].x - houses[b].x, houses[a].z - houses[b].z) > 7, 'houses stand apart');
  // the castle crag is a flat top high above the gorge, level with the town and the bridge's far end
  const L = WORLD.locations, hc = td.getHeightAt(L.castle.x, L.castle.z), ht = td.getHeightAt(L.castleTown.x, L.castleTown.z), hl = td.getHeightAt(L.falconLookout.x, L.falconLookout.z);
  assert.ok(Math.abs(hc - ht) < 5 && Math.abs(hc - hl) < 5, `castle ${hc.toFixed(1)}, town ${ht.toFixed(1)}, lookout ${hl.toFixed(1)} are level`);
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; assert.ok(Math.abs(td.getHeightAt(L.castle.x + Math.cos(a) * 20, L.castle.z + Math.sin(a) * 20) - hc) < 1, 'the crag top is flat where the castle stands'); }
  const fall = world.river.waterfall, lv = world.river.level;
  assert.ok(lv[Math.max(0, fall.index - 3)] - lv[Math.min(lv.length - 1, fall.index + 4)] > 60, 'the great falls drop more than 60 m');
  assert.ok(hc - td.getHeightAt(150, -628) > 120, 'the castle stands more than 120 m above the gorge');
});
await test('the bard of the Singing Stone (Part 26d): a snowy ledge above the camp, her tunes in time and in range, the lyre rendered, every line reachable', async () => {
  const { BARD, BARD_YAW, TUNES, bardTree } = await import('../../src/data/bard.js');
  const { INSTRUMENTS, renderJobs } = await import('../../src/audio/music/Instruments.js');
  const { AREAS } = await import('../../src/ai/Spawner.js');
  const L = WORLD.locations, S = L.singingStone, C = L.lumberCamp;
  // the place: a flat ledge in the snow, well above the camp, with Sigrun facing down toward it
  const h = td.getHeightAt(S.x, S.z); assert.ok(Math.abs(h - S.padY) < 0.4, `the ledge is level (${h.toFixed(1)} m)`);
  assert.ok(h > C.padY + 30, 'the stone stands well above the camp');
  const k = Math.round((S.z + 1024) / 2) * GRID_N + Math.round((S.x + 1024) / 2);
  assert.ok(world.splat1[k * 4 + 2] / 255 > 0.5, 'snow lies on the ledge');
  const fx = -Math.sin(BARD_YAW), fz = -Math.cos(BARD_YAW), dx = C.x - S.x, dz = C.z - S.z;
  assert.ok((fx * dx + fz * dz) / Math.hypot(dx, dz) > 0.99, 'she faces the camp');
  // the tunes: whole bars, notes the lyre can play, the drone on its open strings
  const [lo, hi] = INSTRUMENTS.tagelharpa.range;
  for (const m of BARD.drone) assert.ok(m >= lo && m <= hi, 'the drone is in range');
  for (const [id, T] of Object.entries(TUNES)) {
    const beats = T.notes.reduce((s, [, b]) => s + b, 0);
    assert.ok(T.notes.every(([m, b]) => b > 0 && (m === 0 || (m >= lo && m <= hi))), `${id}: notes in range`);
    assert.ok(Math.abs(beats / T.beats - Math.round(beats / T.beats)) < 1e-9 && beats / T.beats >= 8, `${id}: ${beats} beats make whole bars`);
    let t = 0; for (const [, b] of T.notes) { const bar = Math.floor(t / T.beats + 1e-9), end = Math.floor((t + b) / T.beats - 1e-9); assert.ok(end === bar || (t + b) % T.beats < 1e-9 || b > T.beats, `${id}: no note straddles a bar line at beat ${t}`); t += b; }
  }
  // the instrument: rendered with a seamless sustain loop
  const lyreJobs = []; for (const j of renderJobs()) { const r = j(); if (r.inst === 'tagelharpa') lyreJobs.push(r); if (lyreJobs.length >= 2) break; }
  assert.ok(lyreJobs.length >= 2, 'the tagelharpa is in the sampler');
  for (const r of lyreJobs) { assert.ok(r.loopStart > 0 && r.loopEnd > r.loopStart, 'it sustains'); assert.ok(r.data.every(Number.isFinite), 'clean samples'); }
  // what she says: every way on leads somewhere, a tune can be asked for by name
  const asked = []; const tree = bardTree((id) => asked.push(id));
  assert.ok(tree.nodes[tree.start]);
  for (const [id, n] of Object.entries(tree.nodes)) {
    if (typeof n.next === 'string') assert.ok(tree.nodes[n.next], `${id} → ${n.next}`);
    for (const c of n.choices || []) { assert.ok(tree.nodes[c.next], `${id}: "${c.text}" → ${c.next}`); c.action?.(); }
  }
  for (const id of ['winter', 'halling', 'mare']) assert.ok(asked.includes(id), `she will play ${id} on request`);
  // the Spawner brings her
  const zone = AREAS.find((z) => z.id === 'singingStone'); assert.ok(zone, 'a spawn zone'); const d = zone.def(0);
  assert.equal(d.id, 'sigrun'); assert.equal(d.name, 'Sigrun Vik'); assert.equal(d.schedule[0].anim, 'sit');
  assert.ok(zone.count(20) === 1 && zone.count(4) === 0, 'she plays into the night, not till dawn');
});
await test('lush painted western (Part 26a): maples, birches and flower drifts in the valley, each tree its own colour', () => {
  const ids = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));
  for (const id of ['maple1', 'maple2', 'birch', 'flowers']) assert.ok(ids[id] !== undefined, `${id} is a species`);
  assert.equal(SPECIES[ids.flowers].collider, null, 'you ride through flowers');
  const sc = createScatter(world, SPECIES), counts = SPECIES.map(() => 0), tints = new Set();
  for (let cx = 4; cx <= 11; cx++) for (let cz = 4; cz <= 11; cz++) sc.chunk(cx, cz).lists.forEach((l, si) => {
    counts[si] += l.length / VSTRIDE;
    if (SPECIES[si].id.startsWith('maple')) for (let o = 0; o < l.length; o += VSTRIDE) tints.add(`${l[o + 5].toFixed(2)},${l[o + 6].toFixed(2)}`);
  });
  const maples = counts[ids.maple1] + counts[ids.maple2];
  assert.ok(maples > 30, `the valley has maples (${maples})`);
  assert.ok(counts[ids.birch] > 20, `and birches (${counts[ids.birch]})`);
  assert.ok(counts[ids.flowers] > 100, `and flower drifts (${counts[ids.flowers]})`);
  assert.ok(tints.size > 6, `maples come in many colours (${tints.size})`);
});
await test('Jade Hollow (Part 26c): a level floor in green walls, warm springs, bamboo groves off the temple ground, the temple kit whole', async () => {
  const fs = await import('node:fs');
  const root = new URL('../../', import.meta.url);
  const { HOLLOW, hollowClear } = await import('../../src/data/jadeHollow.js');
  const { parseKit } = await import('../../src/town/BuildingKit.js');
  const { TEMPLE_LOOK } = await import('../../src/world/JadeHollow.js');
  const { TEMPLE_MATERIALS } = await import('../../src/data/bakedMaterials.js');
  const { REGIONS, ATLAS_SIZE } = await import('../../src/world/vegetation/Textures.js');
  // the temple kit: every part the layout asks for, two levels of detail, only materials the game knows
  const buf = fs.readFileSync(new URL('assets/buildings/temple.sdk', root));
  const kit = parseKit(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  for (const [part] of HOLLOW.layout) {
    const P = kit.pieces.get(part); assert.ok(P, `${part} is in the kit`);
    assert.equal(P.lods.length, 2, `${part} has two levels of detail`); assert.ok(P.tris[1] <= P.tris[0], `${part}: the far model is no heavier`);
    for (const G of P.lods[0]) assert.ok(TEMPLE_LOOK[G.mat], `${part} uses a known material (${G.mat})`);
  }
  const py = fs.readFileSync(new URL('tools/blender/temple_materials.py', root), 'utf8');
  for (const [name, metres] of Object.entries(TEMPLE_MATERIALS)) {
    for (const k of ['albedo', 'normal', 'orm']) { const b = fs.readFileSync(new URL(`assets/materials/${name}_${k}.webp`, root)); assert.equal(b.toString('ascii', 8, 12), 'WEBP', `${name}_${k} is WebP`); }
    const m = py.match(new RegExp(`'${name}': \\((\\w+), ([\\d.]+),`)); assert.ok(m, `${name} is in TEMPLE_MATS`); assert.equal(Number(m[2]), metres, `${name} tile size`);
  }
  // the ground: level where the temple stands, walls that climb but stay slopes, the way out south toward the lake
  const floor = td.getHeightAt(HOLLOW.x, HOLLOW.z);
  assert.ok(Math.abs(floor - HOLLOW.floor) < 0.5, `the floor is at ${floor.toFixed(1)} m`);
  for (const [part, dx, dz] of HOLLOW.layout) if (!td.isWater(HOLLOW.x + dx, HOLLOW.z + dz)) assert.ok(Math.abs(td.getHeightAt(HOLLOW.x + dx, HOLLOW.z + dz) - floor) < 1.2, `${part} at ${dx}, ${dz} stands on the level floor`);
  for (const a of [-Math.PI / 2, -Math.PI / 4, 0, Math.PI, -3 * Math.PI / 4]) {
    const up = td.getHeightAt(HOLLOW.x + Math.cos(a) * 170, HOLLOW.z + Math.sin(a) * 170) - floor;
    assert.ok(up > 40, `the walls rise round the hollow (${up.toFixed(0)} m at heading ${a.toFixed(2)})`);
    for (let r = 70; r <= 220; r += 6) { const n = td.getNormalAt?.(HOLLOW.x + Math.cos(a) * r, HOLLOW.z + Math.sin(a) * r); if (n) assert.ok(n.y > 0.74, `the walls are slopes, not cliffs (normal ${n.y.toFixed(2)} at ${r} m)`); }
  }
  assert.ok(td.getHeightAt(HOLLOW.x, HOLLOW.z + 110) < floor, 'the hollow opens south toward Mirror Lake');
  // the warm springs: carved, filled, level with each other
  assert.equal(world.springs.length, HOLLOW.springs.length);
  for (const s of world.springs) {
    assert.ok(td.isWater(s.x, s.z), `a pool at ${s.x}, ${s.z}`);
    assert.ok(s.level - td.getHeightAt(s.x, s.z) > 0.9, `the pool at ${s.x}, ${s.z} is deep enough to wade`);
    assert.ok(Math.abs(s.level - floor) < 1, 'pools sit in the floor');
  }
  // bamboo: thick in the hollow, only there, never on the temple ground or the paths
  const sc = createScatter(world, SPECIES), ids = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));
  let bamboo = 0, floorTrees = 0;
  for (let cx = 3; cx <= 7; cx++) for (let cz = 0; cz <= 3; cz++) sc.chunk(cx, cz, 'trees').lists.forEach((l, si) => {
    for (let o = 0; o < l.length; o += VSTRIDE) {
      const x = l[o], z = l[o + 2], d = Math.hypot(x - HOLLOW.x, z - HOLLOW.z), id = SPECIES[si].id;
      if (id.startsWith('bamboo')) { bamboo++; assert.ok(d < HOLLOW.grove, 'bamboo grows only in the hollow'); assert.ok(!hollowClear(x, z, 2.5), `no bamboo on the temple ground (${x.toFixed(0)}, ${z.toFixed(0)})`); }
      else if (d < HOLLOW.inner) floorTrees++;
    }
  });
  assert.ok(bamboo > 400, `a grove, not a garden (${bamboo} clumps)`); assert.equal(floorTrees, 0, 'the floor is bamboo or open ground');
  for (const [, dx, dz] of [['hall', 5, -33], ['gate', 5, -10], ['path', 5, 20], ['pagoda', 33, -23], ['bridge', -14, 28]]) assert.ok(hollowClear(HOLLOW.x + dx, HOLLOW.z + dz), `${dx}, ${dz} is kept clear`);
  assert.ok(!hollowClear(HOLLOW.x - 40, HOLLOW.z - 45) && !hollowClear(HOLLOW.x + 50, HOLLOW.z + 10), 'the grove comes right up to the walls');
  // the atlas made room for the culms and the leaves: no region overlaps another or leaves the canvas
  const R = Object.entries(REGIONS);
  for (const [n, [x, y, w, h]] of R) assert.ok(x >= 0 && y >= 0 && x + w <= ATLAS_SIZE && y + h <= ATLAS_SIZE, `${n} is on the atlas`);
  for (let a = 0; a < R.length; a++) for (let b = a + 1; b < R.length; b++) {
    const [na, [ax, ay, aw, ah]] = R[a], [nb, [bx, by, bw, bh]] = R[b];
    assert.ok(ax + aw <= bx || bx + bw <= ax || ay + ah <= by || by + bh <= ay, `${na} and ${nb} don't overlap`);
  }
  assert.ok(SPECIES.filter((s) => s.impostor).length <= 16, 'every tree species has an impostor cell (4 × 4)');
  // the trail leaves the lake trail and ends at the temple path; the map knows the temple
  const trail = WORLD.roads.find((r) => r.id === 'hollowTrail'), end = trail.points[trail.points.length - 1];
  assert.ok(hollowClear(end[0], end[1]), 'the trail ends on the paved way to the gate');
  assert.equal(WORLD.locations.jadeHollow.type, 'temple');
});

console.log('sky & weather');
await test('sky: sun rises east at 06:00, stands high in the south at noon, sets west at 18:30, stays continuous', () => {
  const d = new Vector3(), prev = new Vector3();
  Sky.directionFromAngle(Sky.sunAngle(SKY_TUNING.sunrise), d); near(d.y, 0, 1e-9); assert.ok(d.x > 0.9, 'east is +x');
  Sky.directionFromAngle(Sky.sunAngle(12.25), d); assert.ok(d.y > 0.85 && d.z > 0.3, 'high, south (+z)');
  Sky.directionFromAngle(Sky.sunAngle(SKY_TUNING.sunset), d); near(d.y, 0, 1e-9); assert.ok(d.x < -0.9, 'west');
  Sky.directionFromAngle(Sky.sunAngle(0), d); assert.ok(d.y < -0.5, 'midnight below');
  Sky.directionFromAngle(Sky.sunAngle(23.999), prev);
  for (let m = 0; m <= 24 * 60; m++) { // one-minute steps: never jumps more than ~0.5°
    Sky.directionFromAngle(Sky.sunAngle(m / 60), d);
    assert.ok(d.clone().sub(prev).length() < 0.009, `jump at ${m} min`); prev.copy(d);
  }
});
await test('sky: palette wraps at midnight and changes smoothly minute to minute', () => {
  const g = fakeGame(); g.quality = { name: 'medium' }; const sky = new Sky(g);
  assert.ok(SKY_KEYS[0].h === 0 && SKY_KEYS.at(-1).h < 24);
  const at = (t) => { const p = sky._palette(t); return { e: p.exposure, r: p.horizon.r, g: p.zenith.g, w: p.warmth }; };
  let last = at(0);
  for (let m = 1; m <= 24 * 60; m++) {
    const c = at((m / 60) % 24);
    for (const k of Object.keys(c)) assert.ok(Math.abs(c[k] - last[k]) < 0.03, `${k} jumps at ${m} min`);
    last = c;
  }
  const n = at(23), noon = at(12); assert.ok(n.e > noon.e * 1.5 && n.w < 0 && noon.w > 0, 'night exposure up, teal; noon warm');
});
await test('sky: time advances 24 h in dayMinutes, wraps the day, emits hour/dawn/dusk, round-trips', () => {
  const g = fakeGame(); g.quality = { name: 'medium' }; const sky = new Sky(g);
  sky._apply = () => {}; sky._updateEnv = () => {}; // no GPU in Node
  const seen = { hour: 0, dawn: 0, dusk: 0 };
  g.events.on(EVENTS.TIME_HOUR, () => seen.hour++); g.events.on(EVENTS.TIME_DAWN, () => seen.dawn++); g.events.on(EVENTS.TIME_DUSK, () => seen.dusk++);
  sky.setTime(5);
  const steps = SKY_TUNING.dayMinutes * 60 * 30;
  for (let i = 0; i < steps; i++) sky.update(1 / 30);
  near(sky.timeOfDay, 5, 0.01); assert.equal(sky.day, 2);
  assert.equal(seen.hour, 24); assert.equal(seen.dawn, 1); assert.equal(seen.dusk, 1);
  const s = new Sky(g); s._apply = () => {}; s.deserialize(sky.serialize()); near(s.timeOfDay, 5, 0.01); assert.equal(s.day, 2);
  s.deserialize(undefined); s.deserialize({ time: 'x' });
});
await test('weather: transitions are continuous, wetness follows rain, snow above the snow line', () => {
  const g = fakeGame(); g.camera = { position: new Vector3(0, 10, 0) }; g.player = null; g.quality = { name: 'medium' };
  const played = []; g.audio = { ctx: null, play: (n) => played.push(n) }; const w = new Weather(g);
  w.rainFx = w.snowFx = { update() {} };
  WEATHER_TUNING.auto = false;
  const changes = []; g.events.on(EVENTS.WEATHER_CHANGED, (e) => changes.push(e));
  w.set('storm', 60); assert.deepEqual(changes, [{ from: 'clear', to: 'storm' }]); assert.equal(w.current, 'storm');
  let last = w.cloudCover;
  for (let i = 0; i < 30 * 70; i++) { w.update(1 / 30); assert.ok(Math.abs(w.cloudCover - last) < 0.002, 'smooth'); last = w.cloudCover; }
  near(w.cloudCover, WEATHER_STATES.storm.cloud, 1e-6); assert.ok(w.rain > 0.95 && w.wetness > 0.2);
  assert.ok(played.some((n) => n.startsWith('thunder')), 'lightning brings thunder');
  g.camera.position.y = WORLD.snowLine + 20; w.update(1 / 30);
  assert.ok(w.snow > 0.95 && w.rain < 0.01, 'rain turns to snow high up');
  w.set('clear', 1); for (let i = 0; i < 30 * 120; i++) w.update(1 / 30);
  assert.ok(w.rain === 0 && w.wetness < 0.95 && w.fogDensity >= WEATHER_TUNING.fogBase);
  w.set('nonsense'); assert.equal(w.current, 'clear');
  const w2 = new Weather(g); w2.deserialize(w.serialize()); assert.equal(w2.current, 'clear'); near(w2.wetness, w.wetness, 0.001);
  WEATHER_TUNING.auto = true;
});
await test('weather: regional bias (Saltmesa rarely rains, Greywind is often overcast)', () => {
  const pick = (region, from, y = 20) => {
    const g = fakeGame(); g.camera = { position: new Vector3(0, y, 0) }; g.player = { position: new Vector3(0, y, 0) };
    g.systems.set('terrain', { getRegionAt: () => region, getHeightAt: () => 0 });
    const w = new Weather(g); w.current = from; const n = {};
    for (let i = 0; i < 4000; i++) { const t = w._pickNext(); n[t] = (n[t] || 0) + 1; }
    return n;
  };
  const desert = pick('saltmesa', 'cloudy'), valley = pick('copperbell', 'cloudy'), high = pick('greywind', 'clear');
  assert.ok((desert.rain || 0) < (valley.rain || 0) * 0.3, `desert rain ${desert.rain} vs valley ${valley.rain}`);
  assert.ok((high.cloudy || 0) > (pick('copperbell', 'clear').cloudy || 0) * 1.3, 'Greywind clouds over more');
  assert.ok(!pick('copperbell', 'cloudy').snow, 'no snow in the valley');
  assert.ok(pick('greywind', 'cloudy', WORLD.snowLine + 10).snow > 0, 'snow up high');
});

console.log('characters (Part 4)');
await test('quaternion maths: euler, multiply, slerp, rotate', () => {
  const q = new Float32Array(4), r = [0, 0, 0];
  qFromEuler(q, 0, 90, 0, 0); qRotate(r, q, 0, [0, -1, 0]); near(r[2], -1, 1e-6, 'thigh +X swings the leg forward (−Z)');
  qFromEuler(q, 0, 0, 90, 0); qRotate(r, q, 0, [0, 0, -1]); near(r[0], -1, 1e-6, '+Y turns left');
  const a = new Float32Array(4), b = new Float32Array(4), m = new Float32Array(4), inv = new Float32Array(4);
  qFromEuler(a, 0, 30, 10, -20); qInvert(inv, 0, a, 0); qMul(m, 0, a, 0, inv, 0); near(m[3], 1, 1e-6);
  qFromEuler(b, 0, 0, 0, 0); qSlerp(m, 0, b, 0, a, 0, 0.5); qMul(m, 0, m, 0, m, 0);
  for (let k = 0; k < 4; k++) near(Math.abs(m[k]), Math.abs(a[k]), 1e-5, 'two half slerps make the whole rotation');
});
await test('Hermite tracks: hit keys, loop seamlessly, ease one-shots', () => {
  const tr = compileTrack([0, 0.25, 0.5, 0.75], [[0], [10], [0], [-10]], true), o = [0];
  near(sampleTrack(tr, 0.25, o)[0], 10, 1e-5); near(sampleTrack(tr, 1.0, o)[0], 0, 1e-5);
  const a = sampleTrack(tr, 0.999, [0])[0], b = sampleTrack(tr, 0.001, [0])[0];
  assert.ok(Math.abs(a - b) < 0.2, `wrap is continuous (${a} vs ${b})`);
  let prev = sampleTrack(tr, 0, [0])[0], maxStep = 0;
  for (let i = 1; i <= 400; i++) { const v = sampleTrack(tr, i / 400, [0])[0]; maxStep = Math.max(maxStep, Math.abs(v - prev)); prev = v; }
  assert.ok(maxStep < 0.3, `smooth, no jumps (max step ${maxStep})`);
  const one = compileTrack([0, 1], [[0], [1]], false);
  near(sampleTrack(one, 0.5, o)[0], 0.5, 1e-6); assert.ok(sampleTrack(one, 0.05, o)[0] < 0.05, 'eases in'); near(sampleTrack(one, 3, o)[0], 1, 1e-9);
});
await test('two-bone IK reaches, keeps bone lengths and bends toward the pole', () => {
  const qa = new Float32Array(4), qb = new Float32Array(4), K = [0, 0, 0], E = [0, 0, 0], r = [0, 0, 0];
  for (const T of [[0.1, 0.1, -0.2], [0.05, 0.3, 0.1], [0.2, 0.2, -0.4], [0, 0.08, 0]]) {
    const A = [0.095, 0.9, 0], ratio = solveTwoBone(A, T, 0.44, 0.39, [0, 0, -1], K, E, qa, 0, qb, 0);
    near(Math.hypot(K[0] - A[0], K[1] - A[1], K[2] - A[2]), 0.44, 1e-5, 'thigh length');
    near(Math.hypot(E[0] - K[0], E[1] - K[1], E[2] - K[2]), 0.39, 1e-5, 'shin length');
    if (ratio < 0.99) for (let k = 0; k < 3; k++) near(E[k], T[k], 1e-5, 'reached');
    const mid = [(A[0] + E[0]) / 2, (A[1] + E[1]) / 2, (A[2] + E[2]) / 2];
    assert.ok(K[2] <= mid[2] + 1e-6, 'knee points forward (−Z)');
    qRotate(r, qa, 0, [0, -0.44, 0]); near(r[0] + A[0], K[0], 1e-4); near(r[1] + A[1], K[1], 1e-4); near(r[2] + A[2], K[2], 1e-4);
  }
});
await test('every Bible state is playable (clip, locomotion or procedural)', () => {
  assert.equal(ALL_STATES.length, 33); // 31 Bible states + Part 7's surrender and cower
  for (const s of ALL_STATES) assert.ok(COMPILED[s] || LOCO_STATES.includes(s) || PROCEDURAL_STATES.includes(s), s);
  for (const c of Object.values(COMPILED)) for (const t of c.tracks) assert.ok(t.kind !== 'bone' || BONES[t.bone], `${c.name}: ${t.name}`);
  assert.ok(COMPILED.punchL.tracks.some((t) => t.name === 'upperArmL'), 'mirrored jab drives the left arm');
  assert.equal(BONES.length, 34); near(REST[BONE.head * 3 + 1], 1.565, 1e-6);
});
await test('locomotion: planted feet never slide, any speed', () => {
  const xf = { yaw: 0, x: 0, z: 0, s: 1, toWorld(lx, lz, o) { o[0] = this.x + lx; o[1] = this.z + lz; return o; }, toLocal(wx, wz, o) { o[0] = wx - this.x; o[1] = wz - this.z; return o; } };
  for (const speed of [1.2, 1.6, 3, 4.2, 6.8]) {
    const L = new Locomotion(), dt = 1 / 30; let worst = 0;
    const prev = [null, null];
    for (let f = 0; f < 240; f++) {
      xf.z -= speed * dt;
      L.update(dt, { vx: 0, vz: -speed, speed, crouch: 0 }, xf);
      for (let i = 0; i < 2; i++) {
        const wz = L.target[i][2] + xf.z, onGround = L.lift[i] < 1e-4 && f > 60;
        if (onGround && prev[i] !== null) worst = Math.max(worst, Math.abs(wz - prev[i]));
        prev[i] = onGround ? wz : null;
      }
    }
    assert.ok(worst < 1e-3, `speed ${speed}: stance foot moved ${(worst * 1000).toFixed(2)} mm per frame`);
  }
  const g = blendGait({}, 4.2, 0); near(g.L, 2.9, 1e-9); assert.equal(g.runness, 1); // Part 25: a longer, slower running stride (about 174 steps a minute)
});
await test('outfits: seeded, varied, and Eli wears his duster and flat-brim', () => {
  const a = resolveLook({ seed: 'x1', role: 'cowboy' }), b = resolveLook({ seed: 'x1', role: 'cowboy' });
  assert.deepEqual(a, b);
  const looks = Array.from({ length: 30 }, (_, i) => resolveLook({ seed: `v${i}`, role: 'townsman' }));
  assert.ok(new Set(looks.map((l) => l.skin + l.hat.style + l.shirt.color)).size > 15, 'variety');
  const eli = resolveLook({ role: 'eli' });
  assert.equal(eli.coat.style, 'duster'); assert.equal(eli.hat.style, 'flat'); assert.ok(eli.gunbelt);
  assert.equal(resolveLook({ role: 'nobody' }).role, 'townsman');
  assert.equal(resolveLook({ seed: 1, role: 'cowboy', hat: 'bowler', colors: { shirt: '#ff0000' } }).hat.style, 'bowler');
  for (const r of Object.keys(ROLES)) { const l = resolveLook({ seed: 3, role: r }); assert.ok(l.skin && l.boots && l.face, r); }
});

await test('people move their own way (Part 25b): styles, weight shifts, glances, arm follow-through', async () => {
  const { makeStyle, HERO_STYLE, IdleLife, ArmSprings, TUNING: ST } = await import('../../src/characters/anim/Style.js');
  const look = (seed, role = 'townsman') => resolveLook({ seed, role });
  const a = makeStyle(look('s1'), 's1'), b = makeStyle(look('s1'), 's1');
  assert.deepEqual(a, b, 'the same person always moves the same way');
  const many = Array.from({ length: 40 }, (_, i) => makeStyle(look(`p${i}`), `p${i}`));
  assert.ok(new Set(many.map((m) => m.stride.toFixed(3))).size > 30, 'strides differ');
  for (const m of many) { assert.ok(m.stride > 0.8 && m.stride < 1.12, 'stride'); assert.ok(m.arm > 0.4 && m.arm < 1.4, 'arm'); assert.ok(Math.abs(m.slouch) < 13, 'slouch'); }
  const f = makeStyle({ sex: 'f', age: 0.3 }, 'f'), mm = makeStyle({ sex: 'm', age: 0.3 }, 'f');
  assert.ok(f.sway > mm.sway && f.width < mm.width, 'women sway more and step narrower');
  const old = makeStyle({ age: 0.95 }, 'o'), young = makeStyle({ age: 0.2 }, 'o');
  assert.ok(old.stride < young.stride && old.slouch > young.slouch, 'old people take shorter steps and stoop');
  assert.equal(HERO_STYLE.talkHand, 'R');
  // standing a minute: weight goes from leg to leg, eyes wander, a fidget or two, nothing blows up
  const il = new IdleLife(a); let sides = new Set(), maxYaw = 0, fidgets = 0, last = null;
  for (let i = 0; i < 1800; i++) {
    il.update(1 / 30, 1, true);
    if (Math.abs(il.w.x) > 0.3) sides.add(Math.sign(il.w.x));
    maxYaw = Math.max(maxYaw, Math.abs(il.gy.x));
    if (il.fidget && il.fidget !== last) fidgets++; last = il.fidget;
    assert.ok(Number.isFinite(il.w.x + il.gy.x + il.gp.x));
  }
  assert.ok(maxYaw > 5 && maxYaw <= ST.idle.glanceYaw + 1, `glances ${maxYaw.toFixed(1)} deg`);
  assert.ok(fidgets >= 1, 'fidgets');
  assert.ok(sides.size >= 1, 'weight shifts');
  // not free (talking, aiming): the eyes come back ahead
  for (let i = 0; i < 90; i++) il.update(1 / 30, 1, false);
  assert.ok(Math.abs(il.gy.x) < 1, 'glance released');
  // arms: stable at slow update rates, lag a little behind the swing, settle when the swing stops
  for (const dt of [1 / 60, 1 / 30, 0.1]) {
    const arms = new ArmSprings(), tg = [0, 0, 0, 0]; let peak = 0;
    for (let i = 0; i < 300; i++) {
      const t = i * dt, target = i < 150 ? 30 * Math.sin(t * Math.PI * 2 * 0.9) : 0;
      tg[0] = target; tg[1] = -target; tg[2] = 20; tg[3] = 20;
      arms.update(dt, tg, 0);
      assert.ok(Number.isFinite(tg[0]) && Math.abs(tg[0]) < 45, `dt ${dt}: arm ${tg[0]}`);
      if (i > 250) peak = Math.max(peak, Math.abs(tg[0]));
    }
    assert.ok(peak < 1, `dt ${dt}: arms settle (${peak.toFixed(2)})`);
  }
  // a style never makes planted feet slide
  const xf = { yaw: 0, x: 0, z: 0, s: 1, toWorld(lx, lz, o) { o[0] = this.x + lx; o[1] = this.z + lz; return o; }, toLocal(wx, wz, o) { o[0] = wx - this.x; o[1] = wz - this.z; return o; } };
  for (const st of [f, old, many[3]]) {
    const L = new Locomotion(); L.style = st; let worst = 0; const prev = [null, null];
    for (let k = 0; k < 240; k++) {
      xf.z -= 1.45 / 30; L.update(1 / 30, { vx: 0, vz: -1.45, speed: 1.45, crouch: 0 }, xf);
      for (let i = 0; i < 2; i++) { const wz = L.target[i][2] + xf.z, on = L.lift[i] < 1e-4 && k > 60; if (on && prev[i] !== null) worst = Math.max(worst, Math.abs(wz - prev[i])); prev[i] = on ? wz : null; }
    }
    assert.ok(worst < 1e-3, `styled stance foot slid ${(worst * 1000).toFixed(2)} mm`);
  }
});

console.log('horse (Part 5)');
await test('gaits: footfall patterns and blending', () => {
  const beats = (g) => { const P = blendGaits(gaitWeights({ walk: 2, trot: 4.5, canter: 8, gallop: 12.5 }[g]), {}); return [...new Set(P.off.map((o) => o.toFixed(2)))].length; };
  assert.equal(beats('walk'), 4); assert.equal(beats('trot'), 2); assert.equal(beats('canter'), 3); assert.equal(beats('gallop'), 4);
  const T = blendGaits(gaitWeights(4.5), {}); assert.equal(T.off[0], T.off[3], 'trot: RF with LH'); assert.equal(T.off[1], T.off[2], 'trot: LF with RH');
  const w = gaitWeights(2.8); near(w[0] + w[1], 1, 1e-9); assert.ok(w[0] > 0 && w[1] > 0, 'walk→trot blends');
  for (let s = 0; s <= 14; s += 0.25) { const ww = gaitWeights(s); near(ww.reduce((a, b) => a + b, 0), 1, 1e-9); }
  // every leg spends `duty` of the cycle on the ground
  for (const g of Object.keys(GAITS)) { const P = blendGaits(gaitWeights({ walk: 2, trot: 4.5, canter: 8, gallop: 12.5 }[g]), {}); for (let l = 0; l < 4; l++) { let on = 0; for (let i = 0; i < 1000; i++) on += legPhase(P, l, i / 1000)[0] ? 1 : 0; near(on / 1000, P.duty, 0.002); } }
});
await test('horse motion (Part 25): smooth body, hooves on their marks, straight front legs in stance', async () => {
  const { HorseAnimator, LEG2, solveLeg } = await import('../../src/horse/HorseAnimator.js');
  const { HBONES: HBN } = await import('../../src/horse/rig/HorseBones.js');
  // the solver reproduces the rest pose of every leg
  for (const G of LEG2) {
    const out = [0, 0, 0, 0, 0];
    const fet = [G.top[0] - Math.cos(G.r0) * G.l0 - Math.cos(G.r1) * G.l1 - Math.cos(G.r2) * G.l2, G.top[1] - Math.sin(G.r0) * G.l0 - Math.sin(G.r1) * G.l1 - Math.sin(G.r2) * G.l2];
    solveLeg(G, G.top, fet, G.rho, out);
    near(out[0], G.r0, 1e-3); near(out[1], G.r1, 1e-3); near(out[2], G.r2, 1e-3);
  }
  const bones = HBN.map(() => ({ quaternion: { set() {} }, position: { set() {} } }));
  for (const speed of [1.9, 4.3, 7.6, 12.5]) {
    const A = new HorseAnimator({ bones }), dt = 1 / 30, env = { x: 0, y: 0, z: 0, yaw: 0, scale: 1, lod: 0, ground: () => 0 };
    let z = 0, worstMiss = 0, sumMiss = 0, n = 0, jerk = 0, kneeInStance = 0;
    const f = [], r = [];
    for (let i = 0; i < 300; i++) {
      z -= Math.min(speed, speed * i / 30) * dt; env.z = z;
      A.update(dt, env);
      if (i < 150) continue;
      worstMiss = Math.max(worstMiss, A.stats.miss); sumMiss += A.stats.miss; n++;
      f.push(A.body.f.x); r.push(A.body.r.x);
      for (let l = 0; l < 2; l++) if (A.hooves[l].stance) kneeInStance = Math.max(kneeInStance, Math.abs(A.hooves[l].ang[2] - A.hooves[l].ang[1]));
    }
    for (const a of [f, r]) for (let i = 1; i < a.length - 1; i++) jerk = Math.max(jerk, Math.abs(a[i + 1] - 2 * a[i] + a[i - 1]));
    assert.ok(worstMiss < 0.08 && sumMiss / n < 0.006, `${speed} m/s: hooves miss their marks (worst ${worstMiss.toFixed(3)} m)`);
    assert.ok(jerk < 0.06, `${speed} m/s: the body jolts (${jerk.toFixed(3)} m per frame²)`);
    assert.ok(kneeInStance < 1e-6, `${speed} m/s: a front knee buckles under weight`);
    assert.ok(Math.max(...f) <= LEG2[0].top[0] + 1e-6, 'the withers never rise above their resting height');
  }
});
await test('horse skeleton and coats', () => {
  assert.ok(HBONES.length >= 30 && HLEGS.length === 4);
  near(HREST[HBONE.fpasternL * 3], -HREST[HBONE.fpasternR * 3], 1e-9, 'left mirrors right');
  const j = resolveHorse({ seed: 'juniper' }); assert.equal(j.coat, 'bay'); assert.equal(j.name, 'Juniper');
  assert.deepEqual(resolveHorse({ seed: 'x' }), resolveHorse({ seed: 'x' }));
  const coats = new Set(Array.from({ length: 40 }, (_, i) => resolveHorse({ seed: `h${i}` }).coat)); assert.ok(coats.size >= 5);
  for (const c of Object.keys(COATS)) assert.equal(resolveHorse({ seed: 1, coat: c }).coat, c);
});
await test('horse body modelled in Blender (Part 25c): file, weights, coats, mane on the crest, fallback', async () => {
  const fs = await import('node:fs');
  const { parseSDM } = await import('../../src/characters/people/SDM.js');
  const { HORSE_MODEL, adoptHorseModel } = await import('../../src/horse/rig/HorseModel.js');
  const { buildHorseGeometry, HLODS } = await import('../../src/horse/rig/HorseBody.js');
  const buf = fs.readFileSync(new URL('../../assets/horse/horse.sdm', import.meta.url));
  const parsed = parseSDM(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  assert.equal(parsed.header.kind, 'horse'); assert.equal(parsed.lods.length, 3);
  assert.ok(parsed.header.tris[0] > 8000 && parsed.header.tris[0] < 20000 && parsed.header.tris[2] < 2500, `tris ${parsed.header.tris}`);
  assert.equal(parsed.header.crest.length, 5);
  for (const f of ['horse_normal.webp', 'horse_normal_1k.webp', 'horse_detail.webp', 'horse_detail_1k.webp']) assert.ok(fs.existsSync(new URL(`../../assets/horse/${f}`, import.meta.url)), f);
  const saved = { lods: HORSE_MODEL.lods, header: HORSE_MODEL.header };
  try {
    adoptHorseModel(parsed);
    const m = HORSE_MODEL.lods[0];
    // weights sum to one, bones are real, the hooves stand on the ground and hang from the pasterns
    let minY = Infinity;
    for (let i = 0; i < m.count; i++) {
      let s = 0; for (let k = 0; k < 4; k++) { s += m.skinWeight[i * 4 + k]; assert.ok(m.skinIndex[i * 4 + k] < HBONES.length); }
      near(s, 1, 0.02); minY = Math.min(minY, m.position[i * 3 + 1]);
      if (m.position[i * 3 + 1] < 0.05) assert.ok([HBONE.fpasternR, HBONE.fpasternL, HBONE.hpasternR, HBONE.hpasternL].includes(m.skinIndex[i * 4]), 'hoof on a pastern');
    }
    assert.ok(minY > -0.01 && minY < 0.01, `hooves on the ground (${minY})`);
    for (const [coat, socks] of [['bay', true], ['pinto', false], ['dappleGrey', false]]) {
      const look = resolveHorse({ seed: `t${coat}`, coat }); if (socks) look.socks = [0.25, 0, 0, 0];
      for (const L of HLODS) {
        const g = buildHorseGeometry(look, L);
        assert.equal(g.groups.length, 2, 'atlas parts + modelled body');
        const body = g.groups[1], col = g.attributes.color.array, pos = g.attributes.position.array, idx = g.index.array;
        assert.ok(Number.isFinite(pos.reduce((a, v) => a + v, 0)));
        if (socks && L.name === 'LOD0') { // the right fore sock is white above the hoof, the left fore is not
          let white = 0, other = 0;
          for (let k = body.start; k < body.start + body.count; k++) {
            const v = idx[k], y = pos[v * 3 + 1], x = pos[v * 3], z = pos[v * 3 + 2];
            if (y > 0.1 && y < 0.2 && z < 0) { const w = col[v * 3 + 2] > 0.45 && col[v * 3] > 0.45; if (x > 0 && w) white++; if (x < 0 && w) other++; }
          }
          assert.ok(white > 10 && other === 0, `sock ${white}/${other}`);
        }
        g.dispose();
      }
    }
    // the mane lies on the crest: its vertices sit within a few cm of the measured crest line
    const g = buildHorseGeometry(resolveHorse({ seed: 'juniper' }), HLODS[0]);
    const uv = g.attributes.uv.array, pos = g.attributes.position.array, si = g.attributes.skinIndex.array;
    let mane = 0;
    for (let v = 0; v < g.groups[0].count; v++) if (si[v * 4] !== undefined && [...si.slice(v * 4, v * 4 + 4)].some((b) => b === HBONE.mane1 || b === HBONE.mane2)) { mane++; assert.ok(pos[v * 3 + 1] > 1.35 && pos[v * 3 + 2] < -0.4, 'mane on the neck'); }
    assert.ok(mane > 50, `mane vertices ${mane}`); void uv;
    g.dispose();
    // without the model the horse is built the old way
    HORSE_MODEL.lods = null;
    const old = buildHorseGeometry(resolveHorse({ seed: 'juniper' }), HLODS[1]);
    assert.equal(old.groups.length, 0); old.dispose();
  } finally { HORSE_MODEL.lods = saved.lods; HORSE_MODEL.header = saved.header; }
});
await test('gold and the Trading Post (Part 25f): purse, daily streak, ad limits, packs credited once, catalogue', async () => {
  const { default: GoldSystem, TUNING: GT } = await import('../../src/store/Gold.js');
  const { MONETIZATION } = await import('../../src/data/monetization.js');
  const { GOLD_STORE, STORE_TABS } = await import('../../src/data/goldStore.js');
  const { COATS: C2, BREEDS: B2 } = await import('../../src/horse/rig/Coats.js');
  const { Storage: St } = await import('../../src/core/Storage.js');
  St.remove(GT.key);
  const events = []; const g = fakeGame(); g.events = { emit: (n, d) => events.push([n, d]), on: () => {} }; g.state = 'title';
  const G = new GoldSystem(g);
  assert.equal(G.balance, GT.startGold);
  G.earn(10, 'test'); assert.equal(G.balance, GT.startGold + 10);
  assert.equal(G.spend(1e6), false); assert.ok(G.spend(20)); assert.equal(G.balance, GT.startGold - 10);
  assert.ok(events.some(([n]) => n === 'gold:changed'));
  // daily: once a day, day 1 pays the first amount
  assert.ok(G.dailyReady); const before = G.balance; assert.ok(G.claimDaily()); assert.equal(G.balance, before + MONETIZATION.daily[0]);
  assert.equal(G.claimDaily(), false);
  // rewarded ads: a cooldown after each, and a daily cap
  assert.equal(G.adWait(), 0);
  G.state.ads = { day: null, count: 0, last: Date.now() }; assert.ok(G.adWait() > 0);
  const d = new Date(), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  G.state.ads = { day: key, count: MONETIZATION.rewarded.perDay, last: 0 }; assert.equal(G.adWait(), -1);
  // a gold pack is credited once per purchase token (a replay after a restart changes nothing); pending is not credited
  const pack = MONETIZATION.goldPacks.find((p) => p.id === 'gold_650'), b0 = G.balance;
  G._native('billing', { type: 'purchase', state: 'purchased', id: 'gold_650', token: 'tok1', quantity: 1 });
  assert.equal(G.balance, b0 + pack.gold + pack.bonus);
  G._native('billing', { type: 'purchase', state: 'purchased', id: 'gold_650', token: 'tok1', quantity: 1 });
  assert.equal(G.balance, b0 + pack.gold + pack.bonus);
  G._native('billing', { type: 'purchase', state: 'pending', id: 'gold_120', token: 'tok2' });
  assert.equal(G.balance, b0 + pack.gold + pack.bonus);
  G._native('billing', { type: 'products', items: [{ id: 'gold_120', price: '₹89.00' }] }); assert.equal(G.prices.gold_120, '₹89.00');
  // the purse is kept outside the save slots
  const again = new GoldSystem(g); assert.equal(again.balance, G.balance); assert.ok(again.state.granted.includes('tok1'));
  // new places pay once per device (even across new games); perfect pelts pay a few times a day
  const v0 = G.balance, place = Object.keys(WORLD.locations).find((k) => WORLD.locations[k].type !== 'edge');
  G._discovered(place); assert.equal(G.balance, v0 + MONETIZATION.earn.firstVisit);
  G._discovered(place); assert.equal(G.balance, v0 + MONETIZATION.earn.firstVisit);
  const p0 = G.balance; for (let k = 0; k < MONETIZATION.earn.perfectPeltPerDay + 5; k++) G._perfectPelt();
  assert.equal(G.balance, p0 + MONETIZATION.earn.perfectPelt * MONETIZATION.earn.perfectPeltPerDay);
  // shortcuts wait for the trail; unknown items are refused
  const pardon = GOLD_STORE.find((i) => i.id === 'pardon'); assert.ok(G.blocked(pardon));
  assert.equal(G.buy('nothing'), false);
  // the catalogue: every tab has goods, ids are unique, prices positive; exclusive horses exist and never appear at random
  for (const [t] of STORE_TABS.filter(([t]) => t !== 'gold')) assert.ok(GOLD_STORE.some((i) => i.tab === t), t);
  assert.equal(new Set(GOLD_STORE.map((i) => i.id)).size, GOLD_STORE.length);
  for (const i of GOLD_STORE) { assert.ok(i.price > 0 && i.name && i.text, i.id); if (i.horse) { assert.ok(C2[i.horse.coat]?.exclusive, i.id); assert.ok(B2[i.horse.breed], i.id); } }
  for (let k = 0; k < 60; k++) { const h = resolveHorse({ seed: `random${k}` }); assert.ok(!C2[h.coat].exclusive && !B2[h.breed].exclusive, `${h.coat}/${h.breed}`); }
  St.remove(GT.key);
});

console.log('combat (Part 6)');
await test('weapons match the Bible table', () => {
  const row = (id, dmg, rate, mag, reload, range, spread) => { const w = WEAPONS[id]; assert.deepEqual([w.damage, w.rate, w.mag, w.reload, w.range, w.spread], [dmg, rate, mag, reload, range, spread], id); };
  row('revolver', 34, 2, 6, 2.4, 45, 1.2); row('repeater', 40, 1.4, 12, 3.2, 80, 0.6); row('shotgun', 12, 1.2, 2, 2.6, 18, 6);
  row('rifle', 95, 0.6, 1, 1.8, 200, 0.2); row('bow', 60, 0.8, 1, 0.9, 60, 0.5);
  assert.equal(WEAPONS.shotgun.pellets, 8); assert.deepEqual(HIT_ZONES, { head: 2.5, torso: 1, limb: 0.6 });
  assert.deepEqual(['revolver', 'repeater', 'bow', 'knife', 'lasso'].map(weaponClass), ['pistol', 'long', 'bow', 'melee', 'tool']);
});
await test('arsenal: rate of fire, magazines, reloading from carried ammo', () => {
  let carried = 7;
  const A = new Arsenal({ buildModel: () => null, ammoCount: () => carried, takeAmmo: (_, n) => { const k = Math.min(n, carried); carried -= k; return k; } }, null);
  A.give('revolver'); assert.equal(A.rounds, 6); assert.equal(A.fire(), false, 'holstered');
  A.draw(); for (let i = 0; i < 20; i++) A.update(0.05); assert.equal(A.state, 'ready');
  assert.ok(A.fire()); assert.equal(A.fire(), false, 'rate limit'); A.update(0.51); assert.ok(A.fire()); assert.equal(A.rounds, 4);
  assert.ok(A.reload()); assert.equal(A.fire(), false, 'busy reloading'); for (let i = 0; i < 60; i++) A.update(0.05);
  assert.equal(A.rounds, 6); assert.equal(carried, 5);
  A.give('repeater'); A.equip('repeater'); assert.equal(A.unarmed, false); for (let i = 0; i < 40; i++) A.update(0.05);
  assert.equal(A.current, 'repeater'); assert.ok(A.drawn, 'switching draws the new gun');
  const saved = A.serialize(); const B = new Arsenal(A.source, null); B.deserialize(saved);
  assert.deepEqual([...B.owned], ['revolver', 'repeater']); assert.equal(B.mags.revolver, 6); assert.equal(B.drawn, false);
});

await test('AI navigation: A* finds the shortest way through a waypoint graph', () => {
  const G = new NavGraph('t');
  const a = G.add(0, 0), b = G.add(10, 0), c = G.add(10, 10), d = G.add(0, 10, 'door'), e = G.add(30, 30);
  G.link(a, b); G.link(b, c); G.link(a, d); G.link(d, c);
  assert.deepEqual(G.path(a, c).length, 3); assert.equal(G.path(a, e), null, 'unlinked node');
  assert.equal(G.nearest(1, 9), d); assert.equal(G.nearest(200, 200), -1, 'too far to snap'); assert.deepEqual(G.tagged('door'), [d]);
  const line = new NavGraph('line'); const ids = [0, 1, 2, 3, 4].map((i) => line.add(i * 5, 0)); for (let i = 0; i < 4; i++) line.link(ids[i], ids[i + 1]);
  assert.deepEqual(line.path(ids[4], ids[0]).map((p) => p[0]), [20, 15, 10, 5, 0]);
});
await test('AI aim error: worse far away, on the move and right after spotting; difficulty scales it', () => {
  const base = { dist: 20, targetSpeed: 0, selfSpeed: 0, sinceSpotted: 10, crouched: false, accuracy: 1 };
  const e = (o) => aimError({ ...base, ...o });
  assert.ok(e({ dist: 60 }) > e({}), 'distance'); assert.ok(e({ targetSpeed: 6 }) > e({}), 'moving target');
  assert.ok(e({ selfSpeed: 3 }) > e({}), 'shooter moving'); assert.ok(e({ sinceSpotted: 0 }) > e({}), 'warm-up');
  assert.ok(e({ crouched: true }) < e({}), 'crouched shooter steadier'); near(e({ accuracy: 0.5 }), e({}) * 0.5, 1e-9);
  assert.ok(e({}) > 2 && e({}) < 8, `sane spread ${e({})}`);
});
await test('law: unseen crimes cost nothing, witnesses report once, levels, escape, pay', () => {
  const g = fakeGame(); g.ui.notify = () => {}; g.ui.prompt = () => {}; g.ui.clearPrompt = () => {};
  g.systems.set('wallet', new Wallet(g)); g.sys('wallet').money = 100;
  g.systems.set('terrain', { getRegionAt: () => 'saltmesa', getHeightAt: () => 0 });
  const pl = { position: new Vector3(0, 0, 0), velocity: new Vector3(), entity: { id: 'player', type: 'player', position: null } };
  pl.entity.position = pl.position; g.systems.set('player', pl); Object.defineProperty(g, 'player', { get: () => pl });
  const mk = (id, faction, x, sees) => {
    const n = { id, faction, def: {}, dead: false, position: new Vector3(x, 0, 0), entity: { health: 50, hogtied: false }, grudges: new Set(), sets: [], reporting: false,
      perception: { visibility: () => (sees ? 1 : 0), sees }, setAlert() {}, say() {}, brain: { state: 'idle', busy: false, d: {}, set(s) { this.state = s; n.sets.push(s); }, onEvent() {}, fight() {} } };
    n.entity.npc = n; return n;
  };
  const list = []; g.systems.set('npcs', { list, nearby: (p, r) => list.filter((n) => n.position.distanceTo(p) <= r), despawn() {}, spawn: () => null });
  const law = new LawSystem(g); g.systems.set('law', law);
  const crimes = []; g.events.on(EVENTS.CRIME_COMMITTED, (c) => crimes.push(c));
  // nobody around
  const victim = mk('v', 'civilian', 2, true); list.push(victim);
  victim.entity.health = 0; law.violence(victim, pl.entity, true, {});
  assert.equal(law.level, 0); assert.equal(law.totalBounty(), 0); assert.equal(crimes.at(-1).witnessed, false);
  // two witnesses, one crime: only one report
  victim.entity.health = 50; victim.dead = false; const w1 = mk('w1', 'civilian', 10, true), w2 = mk('w2', 'civilian', 20, true); list.push(w1, w2);
  assert.equal(law.reportCrime('assault', new Vector3(), { victim }), 'witnessed'); assert.equal(law.pending.length, 3);
  for (let i = 0; i < 30 * 30; i++) law._witnessTick(1 / 30);
  assert.equal(law.pending.length, 0); assert.equal(law.bounty('saltmesa'), ECONOMY.crimes.assault); assert.equal(law.level, 1);
  // a witness held at gunpoint never reports
  g.systems.set('combat', { isAiming: true, aimHit: { entity: w1.entity } });
  law.reportCrime('robbery', new Vector3(), { victim: w2 }); law.pending = law.pending.filter((p) => p.npc === w1);
  for (let i = 0; i < 30 * 30; i++) law._witnessTick(1 / 30);
  assert.equal(law.bounty('saltmesa'), ECONOMY.crimes.assault, 'intimidated'); assert.ok(w1.sets.includes('cower'));
  g.systems.delete('combat');
  // a lawman sees a murder: level 2 at once, then out of sight long enough → escaped
  const cop = mk('cop', 'law', 30, true); list.push(cop);
  law.reportCrime('murder', new Vector3(), { victim: w2 }); assert.equal(law.level, 2); assert.equal(law.bounty('saltmesa'), 45);
  cop.perception.sees = false; pl.position.set(400, 0, 0); let escaped = 0; g.events.on(EVENTS.LAW_ESCAPED, () => escaped++);
  for (let i = 0; i < 30 * (LAW_TUNING.escapeTime + 1) && law.level; i++) law._searchTick(1 / 30);
  assert.equal(law.level, 0); assert.equal(escaped, 1); assert.ok(law.search.radius < LAW_TUNING.searchRadius, 'circle shrank');
  // paying clears the region; bounties survive a save
  const saved = law.serialize(); assert.ok(law.payBounty('saltmesa')); assert.equal(law.bounty('saltmesa'), 0); near(g.sys('wallet').money, 55, 1e-9);
  const law2 = new LawSystem(g); law2.deserialize(saved); assert.equal(law2.bounty('saltmesa'), 45);
});

await test('honor: tiers, prices, clamping, and the table applied from events', async () => {
  const g = fakeGame(); const pulses = []; g.ui.honorPulse = (d) => pulses.push(d); g.ui.notify = () => {};
  g.systems.set('sky', { day: 1 });
  const pl = { entity: { id: 'player' }, position: new Vector3() }; Object.defineProperty(g, 'player', { get: () => pl });
  const h = new Honor(g); g.systems.set('honor', h); await h.init();
  assert.equal(h.tier, 'Drifter'); assert.equal(h.priceMultiplier(), 1);
  const npc = { id: 'n1', faction: 'civilian', def: {}, position: new Vector3(), lastHit: { wasHostile: false } };
  g.events.emit(EVENTS.SOCIAL_GREET, { npc }); g.events.emit(EVENTS.SOCIAL_GREET, { npc }); near(h.value, 0.5, 1e-9, 'once a day');
  g.events.emit(EVENTS.NPC_DIED, { npc, killer: pl.entity }); near(h.value, -9.5, 1e-9, 'innocent');
  const cop = { id: 'c', faction: 'law', def: {}, lastHit: { wasHostile: true } }; g.events.emit(EVENTS.NPC_DIED, { npc: cop, killer: pl.entity }); near(h.value, -21.5, 1e-9);
  assert.equal(h.tier, 'Outlaw'); assert.equal(h.priceMultiplier(), 1.07);
  const bandit = { id: 'b', faction: 'cinder', def: { hostile: true }, lastHit: { wasSurrendered: true } }; g.events.emit(EVENTS.NPC_DIED, { npc: bandit, killer: pl.entity }); near(h.value, -27.5, 1e-9, 'execution only');
  g.events.emit(EVENTS.SOCIAL_ROB, { npc }); g.events.emit(EVENTS.MONEY_CHANGED, { delta: -40, reason: 'bounty' }); near(h.value, -30.5, 1e-9);
  g.events.emit(HONOR_ACT, { action: 'donatePer5', times: 3 }); near(h.value, -27.5, 1e-9);
  h.change(500); assert.equal(h.value, 100); assert.equal(h.tier, 'Honorable'); assert.equal(h.priceMultiplier(), 0.85);
  assert.ok(pulses.length >= 6, 'every change pulses'); const h2 = new Honor(g); h2.deserialize(h.serialize()); assert.equal(h2.value, 100);
});
await test('social phrases: 100+ lines, banks follow role, mood, tier, hour and wanted', () => {
  assert.ok(countLines() >= 100, `${countLines()} lines`);
  const r = () => 0.1;
  assert.equal(pickLine('greet', { tier: 'honorable', hour: 10 }, r).bank, 'greet.friendly');
  assert.equal(pickLine('greet', { tier: 'villainous', faction: 'civilian', hour: 10 }, r).bank, 'refuse');
  assert.equal(pickLine('greet', { wanted: true, faction: 'civilian' }, r).bank, 'wanted');
  assert.equal(pickLine('greet', { mood: 'drunk' }, r).bank, 'greet.drunk');
  assert.equal(pickLine('greet', { faction: 'law', tier: 'respected' }, r).bank, 'greet.lawFriendly');
  assert.equal(pickLine('greet', { hour: 23 }, r).bank, 'greet.night');
  assert.equal(pickLine('antagonize', { anger: 3, gun: true }, r).bank, 'antagonize.gun');
  assert.equal(pickLine('antagonize', { anger: 2, mood: 'drunk', me: 'Hank' }, r).bank, 'antagonize.drunk2');
  assert.equal(pickLine('defuse', { ok: false }, r).bank, 'defuse.fail');
  assert.ok(!/\{/.test(pickLine('greet', { tier: 'honorable', hour: 8 }, () => 0).text), 'tokens filled');
});
await test('voice: syllables follow the text, pauses at punctuation, stable voices per seed', () => {
  const s = syllables('Well, hello there. How are you?');
  assert.ok(s.length >= 7 && s.length <= 9, `${s.length}`); assert.ok(s.some((x) => x.pause > 0.25)); assert.ok(s.some((x) => x.pause > 0.1 && x.pause < 0.25));
  assert.deepEqual(voiceFor('abc'), voiceFor('abc')); assert.equal(voiceFor('x', { eli: true }).band, 'low'); assert.notEqual(voiceFor('x', { female: true }).band, 'low');
});
await test('dialogue trees: every shipped tree is valid, reachable and ends', () => {
  for (const t of DIALOGUES) {
    assert.deepEqual(validateTree(t), [], t.id);
    const seen = new Set(), stack = [t.start];
    while (stack.length) { const id = stack.pop(); if (!id || seen.has(id)) continue; seen.add(id); const n = t.nodes[id]; for (const c of n.choices || []) if (typeof c.next === 'string') stack.push(c.next); if (typeof n.next === 'string') stack.push(n.next); }
    const fnBranches = Object.values(t.nodes).some((n) => (n.choices || []).some((c) => typeof c.next === 'function'));
    if (!fnBranches) assert.equal(seen.size, Object.keys(t.nodes).length, `${t.id}: unreachable nodes`);
    assert.ok(Object.values(t.nodes).some((n) => !n.next && !(n.choices || []).length), `${t.id}: no ending`);
  }
  assert.ok(validateTree({ id: 'x', start: 'a', nodes: { a: { text: 'hi', next: 'nope' } } }).length);
});

await test('shops: hours, honor prices, stock, buying guns and ammo, selling pelts, restock', () => {
  const g = fakeGame(); g.ui.notify = () => {}; g.audio = { play() {} };
  const sky = { timeOfDay: 10, day: 1 }; g.systems.set('sky', sky);
  const inv = new Inventory(g), wal = new Wallet(g); g.systems.set('inventory', inv); g.systems.set('wallet', wal); wal.money = 400;
  const owned = ['revolver']; g.systems.set('combat', { get owned() { return owned; }, give: (id) => owned.push(id) });
  let mult = 1; g.systems.set('honor', { priceMultiplier: () => mult });
  const S = new Shops(g); S._restock();
  assert.ok(S.isOpen('cb_gunsmith')); sky.timeOfDay = 22; assert.ok(!S.isOpen('cb_gunsmith')); assert.ok(S.isOpen('cb_saloon'), 'open past midnight'); sky.timeOfDay = 1; assert.ok(S.isOpen('cb_saloon')); sky.timeOfDay = 3; assert.ok(!S.isOpen('cb_saloon')); sky.timeOfDay = 10;
  S.current = 'cb_gunsmith';
  assert.ok(S.buy('repeater')); near(wal.money, 220, 1e-9); assert.ok(owned.includes('repeater')); assert.ok(!S.buy('repeater'), 'owned already');
  assert.ok(S.buy('ammo_repeater', 2)); assert.equal(inv.count('ammo_repeater'), 24); near(wal.money, 216, 1e-9);
  mult = 0.85; near(S.price('ammo_revolver'), 1.275, 0.006); mult = 1.15; near(S.price('rifle'), 299, 1e-9); mult = 1;
  assert.ok(!S.buy('canned_beans'), 'not sold here');
  S.current = 'cb_butcher'; inv.add('pelt_bear_3', 1); inv.add('meat_small_raw', 4);
  near(S.sell('pelt_bear_3', 1), 45, 1e-9); near(S.sell('meat_small_raw', 4), 2, 1e-9); assert.equal(S.sell('gold_ring', 1), 0, 'butchers don\'t buy rings');
  S.current = 'cb_general'; const before = S.stockOf('cb_general', 'jerky'); assert.ok(S.buy('jerky', 2)); assert.equal(S.stockOf('cb_general', 'jerky'), before - 2);
  sky.day = 2; sky.timeOfDay = 7; S._restock(); assert.equal(S.stockOf('cb_general', 'jerky'), before, 'restocked next morning');
  assert.ok(Object.keys(SHOPS).length >= 12 && RUMORS.length >= 8);
  for (const [id, sh] of Object.entries(SHOPS)) for (const list of Object.values(sh.sells)) for (const it of list) assert.ok(ITEMS[it] || WEAPONS[it], `${id} sells unknown ${it}`);
});

console.log('wildlife, hunting and survival (Part 10)');
const { peltQuality, weaponTier, SPECIES: ANIMALS } = await import('../../src/wildlife/Animals.js');
const { sense, TUNING: AI_T } = await import('../../src/wildlife/AnimalAI.js');
const { default: Survival, TUNING: SURV } = await import('../../src/survival/Survival.js');

await test('pelt quality: right weapon and a clean kill keep the natural stars', () => {
  assert.equal(weaponTier('deer_buck', 'repeater'), 3); assert.equal(weaponTier('deer_buck', 'revolver'), 2); assert.equal(weaponTier('deer_buck', 'shotgun'), 1);
  assert.equal(weaponTier('rabbit', 'bow'), 3); assert.equal(weaponTier('rabbit', 'rifle'), 1); assert.equal(weaponTier('bear', 'rifle'), 3); assert.equal(weaponTier('bear', 'revolver'), 1);
  assert.equal(peltQuality({ natural: 3, species: 'deer_buck', weaponId: 'repeater', hits: 1 }), 3);
  assert.equal(peltQuality({ natural: 2, species: 'deer_buck', weaponId: 'bow', hits: 1 }), 2, 'never better than the animal');
  assert.equal(peltQuality({ natural: 3, species: 'deer_buck', weaponId: 'repeater', hits: 2 }), 2, 'extra hit costs a star');
  assert.equal(peltQuality({ natural: 3, species: 'deer_buck', weaponId: 'repeater', hits: 1, bledOut: true }), 2);
  assert.equal(peltQuality({ natural: 3, species: 'rabbit', weaponId: 'rifle', hits: 1 }), 1, 'a rifle ruins a rabbit');
  assert.equal(peltQuality({ natural: 3, species: 'wolf', weaponId: 'repeater', hits: 4 }), 1, 'floors at one star');
  assert.equal(peltQuality({ natural: 3, species: 'rabbit', predator: true }), 1);
  for (const [id, S] of Object.entries(ANIMALS)) {
    if (S.pelt) for (let q = 1; q <= 3; q++) assert.ok(ITEMS[`pelt_${S.pelt}_${q}`], `${id}: pelt item ${q}`);
    if (S.meat) assert.ok(ITEMS[S.meat[0]], `${id}: meat item`);
  }
});

await test('animal senses: scent only carries downwind, crouching and stillness hide you', () => {
  const mk = (x, z, yaw = 0) => ({ position: new Vector3(x, 0, z), yaw, def: { senses: { sight: 55, smell: 45, hearing: 1, fov: 300 } } });
  const ctx = (o = {}) => ({ player: new Vector3(0, 0, 0), alive: true, noise: 2, vis: 0.65, windX: 0, windZ: -1, ...o });
  const deer = mk(0, -25, 0); // 25 m north, facing north (away)
  assert.ok(sense(deer, ctx()) > 0.4, 'downwind deer smells you');
  assert.equal(sense(deer, ctx({ windZ: 1 })), 0, 'upwind deer does not');
  const facing = mk(0, -25, Math.PI); // turned toward the player
  assert.ok(sense(facing, ctx({ windZ: 1, vis: 1 })) > sense(facing, ctx({ windZ: 1, vis: 0.5 * 0.65 })), 'crouched and still is harder to see');
  assert.ok(sense(mk(0, -10), ctx({ windZ: 1, noise: 24 })) > 0.8, 'sprinting is heard');
  assert.ok(AI_T.noise.crouch < AI_T.noise.walk && AI_T.noise.walk < AI_T.noise.sprint);
});

await test('survival cores: drain over two days, low cores halve regen, food, buffs and sleep', () => {
  const g = fakeGame(); g.ui.notify = () => {}; g.audio = { play() {} };
  const sky = { timeOfDay: 6, day: 1 }; g.systems.set('sky', sky);
  const inv = new Inventory(g); g.systems.set('inventory', inv);
  g.player = { health: 50, maxHealth: 100, stamina: 50, focus: 50, state: 'onFoot', velocity: new Vector3(), position: new Vector3(), regenScale: { health: 1, stamina: 1, focus: 1 } };
  g.input = { pressed: () => false }; g.ui.isScreenOpen = () => false;
  const S = new Survival(g); const lows = []; g.events.on(EVENTS.CORE_LOW, (e) => lows.push(e.core));
  S.update(0.03);
  for (let h = 0; h < 36; h++) for (let k = 0; k < 4; k++) { sky.timeOfDay += 0.25; if (sky.timeOfDay >= 24) { sky.timeOfDay -= 24; sky.day++; } S.update(0.03); }
  assert.ok(Math.abs(S.cores.health - 25) < 1.5, `36 h leaves a quarter (${S.cores.health.toFixed(1)})`);
  sky.timeOfDay += 0.5; S.update(0.03);
  assert.ok(S.isLow('health') && g.player.regenScale.health === SURV.lowRegen, 'under 25 halves regen');
  assert.deepEqual([...new Set(lows)].sort(), ['focus', 'health', 'stamina']); const n = lows.length;
  S.update(0.03); assert.equal(lows.length, n, 'warns once');
  inv.add('meat_big_cooked', 1);
  assert.ok(S.eat('meat_big_cooked')); assert.ok(S.cores.health > 55 && S.buffs.health > 0, 'food refills and fortifies');
  const fort = S.cores.health; sky.timeOfDay += 0.5; S.update(0.03); assert.equal(S.cores.health, fort, 'fortified core holds');
  assert.ok(!S.eat('meat_big_cooked'), 'none left');
  S.rest(8); assert.equal(g.player.health, 100); assert.ok(S.cores.stamina > 90);
  const saved = S.serialize(); const S2 = new Survival(g); S2.deserialize(saved); assert.equal(S2.cores.health, S.cores.health);
});

console.log('sound (Part 11)');
await test('sfx catalog: every Bible name and every name the code plays has a sound', async () => {
  const fs = await import('node:fs');
  const bible = fs.readFileSync(new URL('../../GAME_BIBLE.md', import.meta.url), 'utf8');
  const block = bible.slice(bible.indexOf('SFX catalog'), bible.indexOf('## 9.'));
  const names = [];
  for (const tok of block.slice(block.indexOf('```text') + 7, block.lastIndexOf('```')).split(/\s+/).filter(Boolean)) {
    const groups = [...tok.matchAll(/\{([^}]+)\}/g)].map((m) => m[1].split('|'));
    let list = [tok];
    for (const gr of groups) list = list.flatMap((t) => gr.map((x) => t.replace(/\{[^}]+\}/, x)));
    names.push(...list);
  }
  assert.ok(names.length > 100, `parsed ${names.length} Bible names`);
  const { ALIASES } = await import('../../src/audio/SFX.js');
  const SFXmod = await import('../../src/audio/SFX.js');
  const g = fakeGame(); const reg = new Map(); g.audio = { sounds: reg, register: (n, gen, o) => reg.set(n, { gen, o }), prerender() {} }; g.debug = null;
  const S = new SFXmod.default(g); await S.init(); clearTimeout(S._timer);
  const have = new Set([...S.catalog, ...Object.keys(ALIASES)]);
  for (const n of names) assert.ok(have.has(n), `Bible sound missing: ${n}`);
  const used = ['gun_revolver', 'gun_repeater', 'gun_shotgun', 'gun_rifle', 'gun_bow', 'impact_dirt', 'impact_wood', 'impact_metal', 'impact_stone', 'impact_water', 'impact_glass', 'impact_flesh', 'arrow_thunk', 'punch_swing', 'punch_whiff', 'knife_swing', 'knife_hit', 'dodge', 'shove', 'focus_in', 'focus_out', 'focus_mark', 'focus_heartbeat', 'kill_cue', 'hit_marker', 'ui_tick', 'purchase', 'pick_up', 'lasso_catch', 'lasso_miss', 'hogtie', 'skinning', 'sizzle', 'campfire', 'camp_make', 'murmur', 'thunder_close', 'reload_bow', 'reload_rifle', 'wolf_bite', 'bear_swipe', 'crow_caw', 'deer_death', 'rabbit_death', 'bear_death', 'wolf_death', 'coyote_death', 'elk_death', 'turkey_death', 'hawk_death', 'crow_death', 'coyote_growl', 'hoof_walk_mud', 'footstep_mud'];
  for (const n of used) assert.ok(have.has(n), `hook missing: ${n}`);
  for (const t of Object.values(ALIASES)) assert.ok(S.catalog.includes(t), `alias target ${t}`);
});

await test('synth: sounds are finite, in range, click-free at the edges; loops join seamlessly', async () => {
  const C = await import('../../src/audio/synth/Core.js');
  const W = await import('../../src/audio/synth/Weapons.js'), F = await import('../../src/audio/synth/Foley.js'), U = await import('../../src/audio/synth/UI.js'), CR = await import('../../src/audio/synth/Creatures.js'), N = await import('../../src/audio/synth/Nature.js');
  const oneShots = { revolver_fire: W.WEAPON_SOUNDS.revolver_fire, punch_hit: W.FIGHT_SOUNDS.punch_hit, bullet_impact_metal: W.IMPACT_SOUNDS.bullet_impact_metal, door_open: F.FOLEY_SOUNDS.door_open, ui_click: U.UI_SOUNDS.ui_click, horse_snort: CR.CREATURE_SOUNDS.horse_snort, owl: CR.CREATURE_SOUNDS.owl, footstep: (r) => F.footstep(r, 'gravel' === 'x' ? 'rock' : 'rock'), hoof: (r) => F.hoof(r, 'gallop', 'road'), blip: (r) => U.voiceBlip(r, 'mid') };
  for (const [n, gen] of Object.entries(oneShots)) {
    const d = gen(C.rng(n)), pk = C.peak(d);
    assert.ok(d.every(Number.isFinite), `${n}: finite`); assert.ok(pk <= 1 && pk > 0.05, `${n}: peak ${pk}`);
    assert.ok(Math.abs(d[0]) < 0.02 && Math.abs(d[d.length - 1]) < 0.02, `${n}: edges fade`);
  }
  for (const [n, gen] of Object.entries({ campfire_loop: F.FOLEY_SOUNDS.campfire_loop, heartbeat: U.UI_SOUNDS.heartbeat, river_loop: N.NATURE_SOUNDS.river_loop })) {
    const d = gen(C.rng(n)); let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
    assert.ok(Math.abs(d[d.length - 1] - d[0]) <= step * 1.05 + 1e-4, `${n}: seam no bigger than any step inside`);
  }
  const lp = C.lp1(C.white(44100, C.rng(1)), 200), hp = C.white(44100, C.rng(1));
  const rms = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
  assert.ok(rms(lp) < rms(hp) * 0.2, 'low-pass removes most of white noise');
  assert.ok(Math.abs(C.sin1(0.25) - 1) < 1e-4 && Math.abs(C.sin1(0.5)) < 1e-4, 'sine table');
});

console.log('music (Part 12)');
const { Composer, Theory } = await import('../../src/audio/music/Composer.js');
const { MOODS, SCALES, MOTIF, METERS } = await import('../../src/audio/music/Moods.js');
const { rng: srng } = await import('../../src/audio/synth/Core.js');

await test('music theory: the motif is A3 D4 E4 F4 | E4 D4 A3 | C4 D4 and every transformation stays in key', () => {
  const T = new Theory(MOODS.explore);
  assert.deepEqual(MOTIF.steps.map((s) => T.midi(s)), [57, 62, 64, 65, 64, 62, 57, 60, 62]);
  for (const meter of ['6/8', '4/4']) assert.equal(MOTIF.rhythm[meter].reduce((a, b) => a + b, 0), METERS[meter].ticks * 4, `${meter}: motif fills 4 bars`);
  for (const [name, def] of Object.entries(MOODS)) {
    if (!def.melody) continue;
    const c = new Composer(name, srng(name));
    for (const kind of ['orig', 'invert', 'transpose', 'retro', 'ornament', 'augment']) {
      const n = c.transform(kind, 2), total = n.reduce((a, x) => a + x.dur, 0);
      assert.equal(total, METERS[def.meter].ticks * (kind === 'augment' ? 8 : 4), `${name} ${kind} length`);
      for (const x of n) assert.ok(SCALES[def.scale].includes((((c.T.midi(x.deg) - def.key) % 12) + 12) % 12), `${name} ${kind}: in ${def.scale}`);
    }
  }
  const v1 = T.voice(0, 3, 57), v2 = T.voice(3, 3, 57, v1);
  assert.ok(v2.reduce((s, m, i) => s + Math.abs(m - v1[i]), 0) <= 6, 'i → IV moves by small steps');
});

await test('composer: bars fill their meter, phrases resolve home, ten minutes of explore never repeats a phrase', () => {
  for (const [name, def] of Object.entries(MOODS)) {
    const c = new Composer(name, srng('bars' + name)), TB = METERS[def.meter].ticks;
    for (let i = 0; i < 40; i++) { const b = c.next(1); for (const e of b.events) { assert.ok(e.tick >= 0 && e.tick < TB, `${name}: event inside the bar`); assert.ok(e.midi === null || Number.isFinite(e.midi)); } }
    if (def.melody) { const m = c.melody(8, Array(8).fill(0)); assert.equal(m[m.length - 1].deg, 0, `${name}: phrase ends on the tonic`); }
  }
  const c = new Composer('explore', srng('ten minutes')); let t = 0; const seen = new Map(); let phrases = 0;
  while (t < 600) { const b = c.next(0.6); if (b.phraseBar === 0) { phrases++; const sig = c.phrase.melody.map((n) => `${n.deg}.${n.dur}`).join(' ') + '|' + c.phrase.chords.join(''); seen.set(sig, (seen.get(sig) || 0) + 1); } t += c.barSeconds; }
  assert.ok(phrases >= 6, `${phrases} phrases in ten minutes`);
  assert.equal(seen.size, phrases, 'no phrase repeats note for note');
  const quiet = (() => { const k = new Composer('explore', srng('rest')); let r = 0, n = 0; for (let i = 0; i < 300; i++) { const b = k.next(0.5); n++; if (b.rest) r++; } return r / n; })();
  assert.ok(quiet > 0.25 && quiet < 0.8, `explore rests between phrases (${(quiet * 100).toFixed(0)}% silent bars)`);
});

console.log('ranch (Part 13)');
const { ECONOMY_MODEL, economyCheck, RANCH_INCOME, WINDMILL_MULTIPLIER } = await import('../../src/ranch/Economy.js');
const { COMPANIONS } = await import('../../src/ranch/Companions.js');

await test('ranch economy: $2,400 of works, income tops out under the Bible cap, about six hours to max', () => {
  const total = Object.values(ECONOMY.ranchUpgrades).reduce((a, u) => a + u.cost, 0);
  assert.equal(total, 2400);
  const full = Object.values(RANCH_INCOME).reduce((a, b) => a + b, 0) * WINDMILL_MULTIPLIER;
  assert.ok(full <= ECONOMY.ranchIncomeMax, `full income $${full} ≤ $${ECONOMY.ranchIncomeMax}`);
  assert.deepEqual([...ECONOMY_MODEL.buyOrder].sort(), Object.keys(ECONOMY.ranchUpgrades).sort());
  assert.equal(ECONOMY_MODEL.buyOrder[0], 'house', 'the house comes first');
  const r = economyCheck();
  assert.ok(r.hours >= 5 && r.hours <= 7.5, `max ranch after ${r.hours} h of normal play`);
  const slow = economyCheck({ ...ECONOMY_MODEL, story: [] }), robber = economyCheck({ ...ECONOMY_MODEL, story: [[1, 25], [2, 85], [3.5, 600], [5, 85]] });
  assert.ok(slow.hours > r.hours && robber.hours <= r.hours, 'more money, sooner');
});

await test('companion routines: every hour covered once, evenings at the fire on separate logs', () => {
  const seats = new Set();
  for (const [id, C] of Object.entries(COMPANIONS)) {
    for (let h = 0; h < 24; h += 0.5) {
      const n = C.routine.filter(([a, b]) => (a <= b ? h >= a && h < b : h >= a || h < b)).length;
      assert.ok(n <= 1, `${id}: ${n} slots at ${h}:00`);
    }
    assert.ok(C.routine.some(([a, b, w]) => w === 'seat' && a <= 19 && b >= 22), `${id} sits at the fire 19–22`);
    assert.ok(!seats.has(C.seat), `${id} has their own seat`); seats.add(C.seat);
    for (const [, , w] of C.routine) assert.ok(!w.split('|').includes('door'), `${id} never waits in a doorway`);
  }
});

console.log('interface (Part 14)');
const { RoadGraph, simplify, distToPolyline } = await import('../../src/ui/Gps.js');
const { carryLimit, describe } = await import('../../src/ui/Satchel.js');
const { DEFAULT_SETTINGS } = await import('../../src/core/Settings.js');
const { PRESETS } = await import('../../src/core/Quality.js');
const { Game } = await import('../../src/core/Game.js');

await test('GPS: the road graph joins every road, routes follow them, short or off-road trips go straight', () => {
  const G = new RoadGraph(WORLD.roads.map((r) => ({ id: r.id, trail: r.trail, points: r.points })));
  assert.ok(G.size > 50, `${G.size} nodes`);
  // every road reaches every other through junctions
  const seen = new Set([0]), stack = [0]; while (stack.length) { const a = stack.pop(); for (const [b] of G.adj[a]) if (!seen.has(b)) { seen.add(b); stack.push(b); } }
  assert.equal(seen.size, G.size, 'one connected network');
  const S = WORLD.start, R = WORLD.locations.ranch, sm = WORLD.locations.saltmesaPost;
  const r1 = G.route(S.x, S.z, R.x, R.z);
  assert.ok(r1.onRoads, 'start → ranch uses the roads');
  for (const [x, z] of r1.points.slice(1, -1)) { const near = WORLD.roads.some((rd) => distToPolyline(x, z, rd.points) < 40); assert.ok(near, `route point ${x.toFixed(0)},${z.toFixed(0)} is on a road`); }
  assert.ok(r1.length < Math.hypot(S.x - R.x, S.z - R.z) * 1.6, 'no wild detours');
  const r2 = G.route(R.x, R.z, sm.x, sm.z); assert.ok(r2.onRoads && r2.length > 900, 'ranch → Saltmesa through Copperbell');
  assert.equal(G.route(0, 0, 50, 40).onRoads, false, 'a short trip goes straight');
  assert.equal(simplify([[0, 0], [5, 0.1], [10, 0]], 1).length, 2, 'simplify drops collinear points');
});

await test('satchel: carry limits per kind, inventory clamps adds and reports what did not fit', () => {
  assert.equal(carryLimit('canned_beans'), 10); assert.equal(carryLimit('ammo_revolver'), 96); assert.equal(carryLimit('pocket_watch'), 30); assert.equal(carryLimit('hat_bowler'), 1);
  assert.ok(describe('health_tonic').includes('health'), 'tonics describe their effect');
  const rejected = [], game = { events: { emit: (e, d) => { if (e === 'item:rejected') rejected.push(d); } } };
  const inv = new (class { constructor() { this.items = new Map(); this.game = game; } })();
  Object.setPrototypeOf(inv, Inventory.prototype); inv.limit = carryLimit;
  inv.add('canned_beans', 7); inv.add('canned_beans', 7);
  assert.equal(inv.count('canned_beans'), 10); assert.equal(rejected[0]?.qty, 4); assert.equal(inv.space('canned_beans'), 0);
});

await test('settings: Part 14 defaults exist and graphics overrides apply on top of a preset', () => {
  for (const k of ['subtitleSize', 'colorblind', 'reduceMotion', 'aimToggle', 'touchLayout', 'padbinds', 'gfx', 'minimap']) assert.ok(k in DEFAULT_SETTINGS, k);
  const fake = { settings: { get: (k) => (k === 'gfx' ? { shadows: false, drawDistance: 'auto', scaleMax: 0.5 } : null) } };
  const q = Game.prototype._qualityFor.call(fake, 'high');
  assert.equal(q.shadows, false); assert.equal(q.drawDistance, PRESETS.high.drawDistance); assert.equal(q.scaleMax, 0.5); assert.ok(q.scaleMin <= q.scaleMax);
});

console.log('missions (Part 15)');
const { MAIN_MISSIONS } = await import('../../src/missions/missions/main.js');
const { FINAL_MISSIONS } = await import('../../src/missions/missions/finale.js');
const { SIDE_MISSIONS } = await import('../../src/missions/missions/side.js');
const { STORY_DIALOGUES } = await import('../../src/missions/missions/dialogues.js');
const { ENCOUNTERS, ENCOUNTER_TREES } = await import('../../src/missions/encounters/index.js');
const { STORY_MISSIONS, STORY_TREES, storyNews } = await import('../../src/missions/missions/stories.js');
const { TYPES } = await import('../../src/missions/MissionRunner.js');

await test('missions: every step has a known type, unique id and a real next; every tree exists and is valid', () => {
  const all = [...MAIN_MISSIONS, ...FINAL_MISSIONS, ...SIDE_MISSIONS, ...ENCOUNTERS, ...STORY_MISSIONS];
  const trees = new Set([...DIALOGUES, ...STORY_DIALOGUES, ...STORY_TREES, ...ENCOUNTER_TREES].map((t) => t.id));
  const ids = new Set();
  for (const m of all) {
    assert.ok(!ids.has(m.id), `unique mission id ${m.id}`); ids.add(m.id);
    assert.ok(Array.isArray(m.steps) && m.steps.length, `${m.id} has steps`);
    const sid = new Set(m.steps.map((x) => x.id));
    assert.equal(sid.size, m.steps.length, `${m.id}: step ids are unique`);
    for (const st of m.steps) {
      assert.ok(TYPES[st.type], `${m.id}/${st.id}: type ${st.type}`);
      if (typeof st.next === 'string') assert.ok(st.next === 'complete' || sid.has(st.next), `${m.id}/${st.id} → ${st.next}`);
      if (typeof st.tree === 'string') assert.ok(trees.has(st.tree), `${m.id}/${st.id}: tree ${st.tree}`);
      if (st.tree && typeof st.tree === 'object') assert.deepEqual(validateTree(st.tree), [], `${m.id}/${st.id}: inline tree`);
    }
  }
  for (const t of [...STORY_DIALOGUES, ...STORY_TREES, ...ENCOUNTER_TREES]) assert.deepEqual(validateTree(t), [], `tree ${t.id}`);
  assert.equal(ENCOUNTERS.length, 12, 'twelve road encounters');
});

await test('story: the seven missions unlock in order and the epilogue follows either ending', () => {
  const story = [...MAIN_MISSIONS, ...FINAL_MISSIONS].filter((m) => m.kind === 'main');
  assert.deepEqual(story.map((m) => m.id), ['homecoming', 'paperLead', 'weather', 'payroll', 'saltmesa', 'greywind', 'sundown', 'epilogue']);
  const flags = {}, g = { get: () => null, sys: () => ({}) };
  for (const m of story) {
    if (m.requires) assert.equal(!!m.requires(flags, g), true, `${m.id} opens after the one before`);
    flags[`done_${m.id}`] = true;
  }
  const sd = story.find((m) => m.id === 'sundown');
  assert.equal(!!sd.requires({ done_greywind: true }, g), true);
  assert.equal(!!sd.requires({}, g), false, 'Sundown waits for Greywind');
  const ep = story.find((m) => m.id === 'epilogue');
  for (const ending of ['honest', 'outlaw']) assert.equal(!!ep.requires({ done_sundown: true, ending }, g), true, `epilogue after the ${ending} ending`);
  const r = (m) => (typeof m.rewards === 'function' ? m.rewards({}, g) : m.rewards || {});
  for (const m of story) { const v = r(m); if (v.money) assert.ok(v.money >= 25 && v.money <= 600, `${m.id} pays within the Bible's $25–150 (payroll $600)`); }
});

await test('story threads (Part 25g): thirteen missions in five threads, unlocked by the story and by each other', () => {
  assert.equal(STORY_MISSIONS.length, 13);
  const by = Object.fromEntries(STORY_MISSIONS.map((m) => [m.id, m])), g = { get: () => null, sys: () => ({}) };
  for (const m of STORY_MISSIONS) { assert.equal(m.kind, 'story', m.id); assert.ok(m.kicker && m.giver?.at && m.summary, m.id); assert.equal(!!m.requires({}, g), false, `${m.id} waits for something`); }
  const opens = (id, f) => !!by[id].requires(f, g);
  assert.ok(opens('survey1', { done_paperLead: true }));
  assert.ok(!opens('survey3', { done_survey2: true }), 'Right of Way also needs the Talbots (Blackstone Weather)');
  assert.ok(opens('survey3', { done_survey2: true, done_weather: true }));
  assert.ok(opens('survey4', { done_survey3: true, done_saltmesa: true }));
  assert.ok(!opens('mercy3', { done_widow2: true }), 'Samuel\'s Letters needs the survey too');
  assert.ok(opens('mercy3', { done_widow2: true, done_survey1: true }));
  assert.ok(opens('ransome1', { done_saltmesa: true }) && opens('pruitt1', { done_payroll: true, done_bell2: true }));
  assert.ok(!opens('courier2', { done_courier1: true }), 'Extra! needs something to print');
  for (const k of ['fieldBook', 'kitWitness', 'galeLetter']) assert.ok(opens('courier2', { done_courier1: true, [k]: true }), k);
  // branches follow earlier choices: Pike alive or dead, Dutch dead or alive, Pruitt's fate, Lottie spared
  const branch = (id, flags) => by[id].steps.find((s) => s.id === 'branch').tick({ flags, stage: { get: () => null } });
  assert.equal(branch('ransome1', { m5_pike: 'spare' }), 'arch'); assert.equal(branch('ransome1', { m5_pike: 'kill' }), 'road');
  assert.equal(branch('survey2', { dutchFate: 'dead' }), 'read'); assert.equal(branch('survey2', { dutchFate: 'alive' }), 'fate');
  assert.equal(branch('pruitt2', { pruittFate: 'free' }), 'ride'); assert.equal(branch('pruitt2', { pruittFate: 'leash' }), 'leashEnd'); assert.equal(branch('pruitt2', { pruittFate: 'okafor' }), 'okaforEnd');
  assert.equal(branch('ransome3', { lottie: 'spared' }), 'gone'); assert.equal(branch('ransome3', { lottie: 'duel' }), 'duel');
  // rewards and summaries work for every outcome
  for (const m of STORY_MISSIONS) for (const f of [{}, { dutchFate: 'jail', galeFate: 'expose', pruittFate: 'free', lottie: 'spared', talbotDeal: 'lease', courierExtra: 'letter', m5_pike: 'spare', pr1: 'won' }, { galeFate: 'squeeze', pruittFate: 'leash', dutchFate: 'dead', galeFate2: 1 }]) {
    const r = typeof m.rewards === 'function' ? m.rewards(f, g) : m.rewards; assert.ok(r && typeof r === 'object', m.id);
    for (const k of ['summaryDone', 'story']) { const v = typeof m[k] === 'function' ? m[k](f) : m[k]; assert.ok(typeof v === 'string' && v.length > 20 && !v.includes('undefined'), `${m.id}.${k}`); }
  }
  // the newspaper reports the threads
  assert.ok(storyNews({ courierExtra: 'witness' })[0][0].includes('HANGING OAK'));
  assert.equal(storyNews({}).length, 0);
});
console.log('photo mode (Part 16)');
await test('photo mode: every filter has a PostFX grade, K is bound, the module is in the manifest', async () => {
  const { FILTERS, TUNING: PT } = await import('../../src/ui/PhotoMode.js');
  const { GRADES } = await import('../../src/render/PostFX.js');
  const { DEFAULT_KEYBINDS } = await import('../../src/core/Settings.js');
  const { ACTION_LABELS } = await import('../../src/core/Input.js');
  assert.deepEqual(Object.keys(FILTERS), ['natural', 'warm', 'cold', 'noir', 'sepia', 'tintype']);
  for (const [k, f] of Object.entries(FILTERS)) { assert.ok(GRADES[f.grade], `${k} uses a known grade`); for (const key of ['exposure', 'contrast', 'saturation', 'vignette', 'grain']) assert.ok(Number.isFinite(f[key]), `${k}.${key}`); }
  for (const key of Object.keys(GRADES.auto)) assert.ok(key in GRADES.tintype, `tintype has ${key}`);
  assert.deepEqual(DEFAULT_KEYBINDS.photo, ['KeyK']); assert.equal(ACTION_LABELS.photo, 'Photo mode');
  assert.ok(MODULES.some((m) => m.id === 'photo' && m.file === 'ui/PhotoMode.js'));
  assert.ok(PT.leash === 40 && PT.fovMin < PT.fovMax && PT.minAboveGround > 0);
});

console.log('texture and model detail (Part 16)');
await test('texture detail: auto follows the preset, phones stay Low, sizes grow with the tier and keep the Bible caps', async () => {
  const { configureTextureDetail, DETAIL, TUNING: TD, sizeFor, lodBias, segScale } = await import('../../src/render/TextureDetail.js');
  const game = (q, touch, want = 'auto') => ({ quality: { name: q }, isTouch: touch, settings: { get: (k) => (k === 'gfx.textures' ? want : undefined) }, renderer: { capabilities: { getMaxAnisotropy: () => 16 } } });
  assert.equal(configureTextureDetail(game('high', false)), 'high'); assert.equal(DETAIL.mesh, 'high'); assert.ok(lodBias() > 1 && segScale() > 1);
  assert.equal(configureTextureDetail(game('medium', false)), 'medium'); assert.equal(DETAIL.mesh, 'normal'); assert.equal(lodBias(), 1);
  assert.equal(configureTextureDetail(game('low', false)), 'low');
  assert.equal(configureTextureDetail(game('high', true)), 'low', 'phones and tablets stay on Low unless chosen');
  assert.equal(DETAIL.mesh, 'normal', 'no High models on touch');
  assert.equal(configureTextureDetail(game('low', false, 'high')), 'high', 'an explicit choice wins');
  for (const k of ['tile', 'tileSmall', 'human', 'horse', 'weapon', 'vegetation', 'terrainDetail']) assert.ok(TD[k].low <= TD[k].medium && TD[k].medium <= TD[k].high, `${k} grows with the tier`);
  assert.equal(TD.tile.low, 256, 'Low is what Parts 1-15 shipped'); assert.ok(TD.human.low <= 512 && TD.tile.low <= 512, 'phones: 512 px at most');
  assert.ok(TD.tile.high <= 1024 && TD.human.high <= 2048, 'tiles cap at 1024, atlases at 2048 (High only)');
  assert.equal(sizeFor('human', 'high'), 2048); assert.equal(sizeFor(TD.tile, 'medium'), 512);
  configureTextureDetail(game('low', false));
});
await test('model detail: the High LODs are denser than LOD0 and use the same parts', async () => {
  const { LODS, LOD_HERO, LOD_HIGH, LOD_HERO_HIGH } = await import('../../src/characters/rig/BodyParts.js');
  const { HLODS, HLOD_HIGH } = await import('../../src/horse/rig/HorseBody.js');
  for (const k of ['ring', 'torso', 'hat', 'skirtRows']) { assert.ok(LOD_HIGH[k] >= LODS[0][k], `people ${k}`); assert.ok(LOD_HERO_HIGH[k] >= LOD_HERO[k], `Eli ${k}`); }
  assert.deepEqual(Object.keys(LOD_HIGH).sort(), Object.keys(LODS[0]).sort());
  for (const k of ['ring', 'body', 'legRing', 'head', 'tail', 'sub']) assert.ok(HLOD_HIGH[k] >= HLODS[0][k], `horse ${k}`);
  assert.deepEqual(Object.keys(HLOD_HIGH).sort(), Object.keys(HLODS[0]).sort());
});

console.log('content pass (Part 17b)');
await test('content: new items are valid, valuables stay in the Bible range, every loot id exists', async () => {
  const { LOOT, rollLoot, lootTableFor } = await import('../../src/data/loot.js');
  for (const [id, d] of Object.entries(ITEMS)) { assert.ok(d.name && d.category, `${id} has a name and category`); if (d.category === 'valuable') assert.ok(d.basePrice >= 5 && d.basePrice <= 80, `${id} price`); }
  for (const [f, t] of Object.entries(LOOT)) {
    assert.ok(t.money[0] <= t.money[1] && t.chance > 0 && t.chance <= 1 && t.rolls >= 1, `${f} table shape`);
    for (const [id, w, [a, b]] of t.pool) { assert.ok(ITEMS[id], `${f} drops unknown ${id}`); assert.ok(w > 0 && a >= 1 && b >= a, `${f}:${id} weights`); }
  }
  let k = 0; const seq = [0.5, 0.1, 0.0, 0.0, 0.1, 0.999, 0.999]; const rnd = () => seq[k++ % seq.length];
  const r = rollLoot(LOOT.outlaw, rnd);
  assert.ok(r.money >= LOOT.outlaw.money[0] && r.money <= LOOT.outlaw.money[1]);
  assert.equal(r.items[0][0], 'ammo_revolver', 'a low roll picks the first pool entry');
  assert.deepEqual(rollLoot(LOOT.civilian, () => 0.99).items, [], 'a high chance roll finds nothing');
  assert.equal(lootTableFor({ faction: 'ally' }), LOOT.civilian); assert.equal(lootTableFor({ faction: 'law', def: { bountyHunter: true } }), LOOT.outlaw);
});
await test('content: bodies get a Search prompt, searching pays out once and costs honor only for innocents', async () => {
  const { attachLoot, detachLoot, searchBody } = await import('../../src/ai/Looting.js');
  const regs = new Set(), events = [], notes = [];
  const inv = new Map(); let money = 0;
  const g = { interact: { register: (d) => { regs.add(d); return d; }, unregister: (h) => regs.delete(h) }, player: { state: 'idle' },
    events: { emit: (e, p) => events.push([e, p]) }, ui: { notify: (t) => notes.push(t) },
    sys: (n) => (n === 'wallet' ? { add: (m) => { money += m; } } : n === 'inventory' ? { add: (id, q) => inv.set(id, (inv.get(id) || 0) + q) } : null) };
  const sys = { game: g };
  const civ = { faction: 'civilian', def: {}, dead: true, position: { x: 0, y: 0, z: 0 } };
  const h = attachLoot(sys, civ); assert.ok(h && regs.size === 1 && h.label === 'Search body');
  assert.ok(h.condition(g)); g.player.state = 'mounted'; assert.ok(!h.condition(g), 'not from the saddle'); g.player.state = 'idle';
  const out = searchBody(g, civ); assert.ok(out && regs.size === 0 && notes.length === 1);
  assert.ok(money >= 0.1, 'some money'); assert.ok(events.some(([, p]) => p?.action === 'lootCivilian'), 'honor hit for an innocent');
  assert.equal(searchBody(g, civ), null, 'only once');
  events.length = 0; const gang = { faction: 'cinder', def: {}, dead: true, position: { x: 0, y: 0, z: 0 } };
  attachLoot(sys, gang); searchBody(g, gang); assert.ok(!events.length, 'no honor hit for an outlaw');
  const extra = { faction: 'outlaw', def: { noLoot: true } }; assert.equal(attachLoot(sys, extra), null, 'noLoot opts out');
  const gone = { faction: 'law', def: {}, position: {} }; attachLoot(sys, gone); detachLoot(sys, gone); assert.equal(regs.size, 0, 'despawn removes the prompt');
});
await test('content: shops stock the new goods, three new bounties have hideouts', async () => {
  const { WANTED } = await import('../../src/town/Signs.js');
  const gen = Object.values(SHOPS.cb_general.sells).flat(), doc = Object.values(SHOPS.cb_doctor.sells).flat();
  for (const id of ['cornbread', 'canned_peaches', 'snake_oil', 'sugar_cubes']) assert.ok(gen.includes(id), `general store sells ${id}`);
  assert.ok(doc.includes('potent_health_tonic'));
  assert.ok(RUMORS.length >= 18);
  for (const id of ['crowe', 'pruitt', 'marsh']) { const w = WANTED.find((x) => x.id === id); assert.ok(w?.hideout?.length === 2, `${id} hideout`); assert.ok(Math.abs(w.hideout[0]) < 1000 && Math.abs(w.hideout[1]) < 1000); assert.ok(w.alive >= 35 && w.alive <= 120 && w.dead >= 20 && w.dead <= 60); }
  assert.equal(new Set(WANTED.map((w) => w.id)).size, WANTED.length, 'unique ids');
});

console.log('railroad and trains (Part 18)');
await test('railroad: beds carved flush at gentle grades, joins meet flush, a trestle over the river, stations on their lines', async () => {
  assert.equal(world.rails.length, WORLD.railways.length, 'every railway carved');
  const ix = (x, z) => Math.round((z + 1024) / 2) * GRID_N + Math.round((x + 1024) / 2);
  for (const r of world.rails) {
    const P = r.points, n = P.length / 3;
    for (let i = 1; i < n; i++) assert.ok(Math.abs(P[i * 3 + 1] - P[i * 3 - 2]) / 2 < 0.06, `${r.id} grade at sample ${i}`);
    for (let i = 0; i < n; i += 5) {
      const x = P[i * 3], z = P[i * 3 + 2]; if (Math.abs(x) > 1010 || Math.abs(z) > 1010) continue;
      const info = td.getRoadInfo(x, z); if (info.railBridge) continue;
      assert.ok(Math.abs(td.getHeightAt(x, z) - P[i * 3 + 1]) < 0.25, `${r.id} bed flush at ${x.toFixed(0)},${z.toFixed(0)}`);
      assert.ok(!td.isWater(x, z), `${r.id} dry at ${x.toFixed(0)},${z.toFixed(0)}`);
      assert.ok(info.rail && !info.onRoad, 'rail beds are not roads');
    }
  }
  assert.equal(world.railBridges.length, 1, 'one trestle'); assert.ok(world.railBridges[0].y > world.railBridges[0].waterLevel + 1.5, 'trestle clears the water');
  const by = Object.fromEntries(world.rails.map((r) => [r.id, r]));
  const nearest = (r, x, z) => { let b = Infinity, y = 0; for (let k = 0; k < r.points.length; k += 3) { const d = Math.hypot(r.points[k] - x, r.points[k + 2] - z); if (d < b) { b = d; y = r.points[k + 1]; } } return { d: b, y }; };
  for (const [a, b] of [['copperbellLoop', 'mainLine'], ['saltmesaBranch', 'mainLine'], ['saltmesaLoop', 'saltmesaBranch']]) {
    const P = by[a].points, n = P.length / 3;
    for (const k of a.endsWith('Loop') ? [0, n - 1] : [0]) { const q = nearest(by[b], P[k * 3], P[k * 3 + 2]); assert.ok(q.d < 2.5 && Math.abs(q.y - P[k * 3 + 1]) < 0.05, `${a} meets ${b} flush (${q.d.toFixed(2)} m, Δy ${(q.y - P[k * 3 + 1]).toFixed(2)})`); }
  }
  for (const st of WORLD.stations) { const q = nearest(by[st.line], st.x, st.z); assert.ok(q.d < 3, `${st.id} on ${st.line}`); }
  void ix;
});
await test('trains: routes close on themselves, curve limits slow the loops, stops line up in order', async () => {
  const { RailLine, composite, curveLimits } = await import('../../src/transport/Track.js');
  const L = Object.fromEntries(world.rails.map((r) => [r.id, new RailLine(r.id, r.points)]));
  const main = L.mainLine, cb = L.copperbellLoop, br = L.saltmesaBranch, sl = L.saltmesaLoop;
  const sJ = main.nearest(br.xs[0], br.zs[0]).s, sJoin = main.nearest(cb.xs[cb.n - 1], cb.zs[cb.n - 1]).s, bJoin = br.nearest(sl.xs[sl.n - 1], sl.zs[sl.n - 1]).s;
  const circuit = composite([{ line: br, from: 0, to: br.length }, { line: sl, from: 0, to: sl.length }, { line: br, from: bJoin, to: 0 }, { line: main, from: sJ, to: main.length }, { line: cb, from: 0, to: cb.length }, { line: main, from: sJoin, to: sJ }]);
  const freight = composite([{ line: main, from: -170, to: main.length }, { line: cb, from: 0, to: cb.length }, { line: main, from: sJoin, to: -170 }]);
  for (const P of [circuit, freight]) {
    const gapEnd = Math.hypot(P.xs[0] - P.xs[P.n - 1], P.zs[0] - P.zs[P.n - 1]); assert.ok(gapEnd < 2, `route closes (${gapEnd.toFixed(2)} m)`);
    for (let i = 1; i < P.n; i++) { const d = Math.hypot(P.xs[i] - P.xs[i - 1], P.zs[i] - P.zs[i - 1]); assert.ok(d < (P === freight && (P.lineS[i] < 0 || P.lineS[i - 1] < 0) ? 200 : 4), `no jumps (${d.toFixed(1)} m at ${i})`); }
    const lim = curveLimits(P, 0.9, 13); let lo = Infinity; for (const v of lim) lo = Math.min(lo, v);
    assert.ok(lo >= 4 && lo < 9, `loops are slow (${lo.toFixed(1)} m/s)`);
  }
  assert.ok(circuit.length > 2000 && circuit.length < 3200, `circuit ${circuit.length.toFixed(0)} m`);
  // each platform is passed in the expected order: Saltmesa, Ironhorn north, Copperbell, Ironhorn south
  const at = (id) => { const st = WORLD.stations.find((s) => s.id === id), out = []; for (let i = 1; i < circuit.n; i++) if (circuit.lineIds[i] === st.line && Math.hypot(circuit.xs[i] - st.x, circuit.zs[i] - st.z) < 3) out.push(circuit.s[i]); return out; };
  const s1 = at('saltmesa'), s2 = at('ironhorn'), s3 = at('copperbell');
  assert.ok(s1.length && s2.length >= 2 && s3.length, 'platforms on the circuit');
  assert.ok(s1[0] < Math.min(...s2) && Math.min(...s2) < s3[0] && s3[0] < Math.max(...s2), 'stop order');
  const pos = main.at(100, new Vector3()); assert.ok(Math.abs(pos.y - (main.ys[0] + (main.ys[main._seg(100) + 1] - main.ys[0]) * 0)) < 20, 'at() returns a point on the line');
});
await test('traffic: every round trip follows the roads on the right-hand lane, closes, and stops at its places', async () => {
  const { ROUTES, buildRoute } = await import('../../src/transport/Routes.js');
  const { RoadGraph } = await import('../../src/ui/Gps.js');
  const graph = new RoadGraph(world.roads);
  for (const route of ROUTES) {
    const { path, stops } = buildRoute(graph, td, route.places);
    assert.ok(path.length > 300, `${route.id} has a path (${path.length.toFixed(0)} m)`);
    assert.ok(Math.hypot(path.xs[0] - path.xs[path.n - 1], path.zs[0] - path.zs[path.n - 1]) < 3, `${route.id} closes`);
    for (let i = 1; i < path.n; i++) assert.ok(Math.hypot(path.xs[i] - path.xs[i - 1], path.zs[i] - path.zs[i - 1]) < 8, `${route.id} no jumps at ${i}`);
    const ends = stops.filter((s) => s.end).length; assert.ok(stops.length >= route.places.length && ends === 2, `${route.id} stops ${stops.map((s) => s.place)}`);
    let off = 0, wet = 0, n = 0;
    for (let i = 0; i < path.n; i += 4) {
      const x = path.xs[i], z = path.zs[i]; if (Math.abs(x) > 990 || Math.abs(z) > 990) continue;
      n++; const info = td.getRoadInfo(x, z); if (info.distance > 4.5) off++; if (td.getWaterDepth(x, z) > 0.45) wet++;
    }
    assert.ok(off / n < 0.06, `${route.id} keeps to the roads (${(100 * off / n).toFixed(1)}% off)`);
    assert.ok(wet / n < 0.02, `${route.id} stays out of deep water (${wet} samples)`);
  }
  assert.ok(new Set(ROUTES.map((r) => r.id)).size === ROUTES.length);
});
await test('baked materials (Part 18g): every set and hair swatch is on disk, and the game tiles them at the bake size', async () => {
  const { BAKED_MATERIALS, BAKED_HAIR, KIT_BAKED, VEHICLE_BAKED, BUILDING_MATERIALS, GUN_MATERIALS } = await import('../../src/data/bakedMaterials.js');
  const metresOf = (name) => BAKED_MATERIALS[name] ?? BUILDING_MATERIALS[name] ?? GUN_MATERIALS[name]; // Part 21: adobe and stone; Part 24b: the gunsmith's leather
  const fs = await import('node:fs');
  const root = new URL('../../', import.meta.url);
  const webp = (rel) => { const b = fs.readFileSync(new URL(rel, root)); assert.ok(b.length > 4000, `${rel} has content`); assert.equal(b.toString('ascii', 0, 4), 'RIFF', `${rel} is RIFF`); assert.equal(b.toString('ascii', 8, 12), 'WEBP', `${rel} is WebP`); };
  for (const name of Object.keys(BAKED_MATERIALS)) for (const k of ['albedo', 'normal', 'orm']) webp(`assets/materials/${name}_${k}.webp`);
  for (const name of BAKED_HAIR) for (const k of ['albedo', 'normal']) webp(`assets/hair/${name}_${k}.webp`);
  // the Blender script's tile sizes (MATS: name: (recipe, metres, ...)) must match the metres the game uses for UVs
  const py = fs.readFileSync(new URL('tools/blender/vehicle_materials.py', root), 'utf8');
  for (const [name, metres] of Object.entries(BAKED_MATERIALS)) {
    const m = py.match(new RegExp(`'${name}': \\(\\w+, ([\\d.]+),`)); assert.ok(m, `${name} is in MATS`); assert.equal(Number(m[1]), metres, `${name} tile size`);
  }
  for (const name of [...Object.values(KIT_BAKED), ...Object.values(VEHICLE_BAKED)]) assert.ok(metresOf(name), `${name} is baked`);
  // the props kit paints its fallbacks at the same metres per repeat, so swapping in the baked set keeps every UV
  const kit = fs.readFileSync(new URL('src/world/props/Kit.js', root), 'utf8');
  for (const [key, name] of Object.entries(KIT_BAKED)) { const m = kit.match(new RegExp(`\\n    ${key}: canvasTexture\\([\\s\\S]*?seed \\+ \\d+, ([\\d.]+)`)); assert.ok(m, `kit ${key}`); assert.equal(Number(m[1]), metresOf(name), `kit ${key} metres`); }
});
await test('real people (Part 19): every model parses, fits the skeleton, has its LODs, face morphs and textures; named people and roles resolve', async () => {
  const fs = await import('node:fs');
  const { parseSDM, skeletonFromJoints } = await import('../../src/characters/people/SDM.js');
  const { PEOPLE, pickModel, personalize, EXPRESSIONS } = await import('../../src/characters/people/RealPeople.js');
  const root = new URL('../../', import.meta.url), dir = new URL('assets/people/', root);
  const index = JSON.parse(fs.readFileSync(new URL('people.json', dir), 'utf8'));
  assert.equal(index.format, 'sundown-people');
  const hair = fs.readFileSync(new URL(index.hairAtlas, dir)); assert.equal(hair.toString('ascii', 8, 12), 'WEBP', 'hair atlas');
  const ids = index.models.map((m) => m.id);
  for (const want of ['eli', 'kiku', 'mae', 'hollis', 'june', 'abel', 'okafor', 'crane', 'silas', 'pruitt', 'lottie', 'outlawwoman_a', 'outlawwoman_b']) assert.ok(ids.includes(want), `${want} exported`); // Part 26e: Lottie and the outlaw women
  const stubs = new Map();
  for (const e of index.models) {
    const buf = fs.readFileSync(new URL(e.file, dir)), ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const sdm = parseSDM(ab), h = sdm.header;
    assert.deepEqual(h.bones, BONES.map(([n]) => n), `${e.id}: the game's bones in order`);
    const sk = skeletonFromJoints(h.joints, BONES);
    const hipsY = sk.rest[BONE.hips * 3 + 1], headY = sk.rest[BONE.head * 3 + 1], footY = sk.rest[BONE.footR * 3 + 1];
    assert.ok(hipsY > 0.75 && hipsY < 1.1 && headY > hipsY + 0.45 && footY > 0.03 && footY < 0.12, `${e.id}: a standing skeleton (hips ${hipsY.toFixed(2)})`);
    assert.ok(sk.rest[BONE.handR * 3] > 0.1 && sk.rest[BONE.handL * 3] < -0.1, `${e.id}: right hand at +X`);
    assert.equal(sdm.lods.length, 3, `${e.id}: three LODs`);
    assert.ok(h.lods[0].tris > h.lods[1].tris && h.lods[1].tris > h.lods[2].tris, `${e.id}: LODs get lighter`);
    assert.ok(h.lods[2].tris < 12000, `${e.id}: far LOD is light (${h.lods[2].tris})`);
    for (const [li, parts] of sdm.lods.entries()) for (const p of parts) {
      for (let i = 0; i < p.skinIndex.length; i++) assert.ok(p.skinIndex[i] < BONES.length, `${e.id}: bone index`);
      for (let v = 0; v < p.count; v += 97) { const s = p.skinWeight[v * 4] + p.skinWeight[v * 4 + 1] + p.skinWeight[v * 4 + 2] + p.skinWeight[v * 4 + 3]; assert.ok(s >= 250 && s <= 260, `${e.id}: weights sum to 1`); }
      for (let v = 0; v < p.count; v += 53) assert.ok(p.slot[v] < h.slots.length, `${e.id}: slot`);
      let max = 0; for (let i = 0; i < p.index.length; i++) if (p.index[i] > max) max = p.index[i];
      assert.ok(max < p.count, `${e.id} LOD${li} ${p.name}: indices in range`);
      if (li > 0) assert.equal(p.morphs.length, 0, `${e.id}: morphs only on LOD0`);
    }
    const face = sdm.lods[0].find((p) => p.name === 'face');
    assert.ok(face, `${e.id}: LOD0 has a face part`);
    for (const x of EXPRESSIONS) assert.ok(face.morphs.some((m) => m.name === x), `${e.id}: ${x} morph`);
    const body = sdm.lods[0].find((p) => p.name === 'body');
    assert.ok(body && face.count < body.count, `${e.id}: the morphing face is the small part`);
    const blink = face.morphs.find((m) => m.name === 'blink').delta; let mv = 0; for (let i = 0; i < blink.length; i++) mv = Math.max(mv, Math.abs(blink[i]));
    assert.ok(mv > 0.004 && mv < 0.05, `${e.id}: blink moves the lids (${mv.toFixed(3)} m)`);
    if (e.roles.length && !e.people.length) assert.ok(h.morphs.some((m) => m.startsWith('face.')), `${e.id}: townsfolk carry face shapes`);
    for (const k of ['albedo', 'normal', 'orm']) for (const f of [h.textures[k], h.textures[k].replace('.webp', '_1k.webp')]) {
      const b = fs.readFileSync(new URL(f, dir)); assert.equal(b.toString('ascii', 8, 12), 'WEBP', `${f}`);
    }
    stubs.set(e.id, { id: e.id, header: h, roles: e.roles, people: e.people, gender: h.gender, slots: h.slots, faceMorphs: h.morphs.filter((m) => m.startsWith('face.')) });
  }
  // who wears what
  PEOPLE.models.clear(); for (const [k, v] of stubs) PEOPLE.models.set(k, v);
  for (const [seed, id] of Object.entries({ eli: 'eli', 'mae-dorsey': 'mae', 'hollis-grant': 'hollis', 'june-whitfield': 'june', 'abel-hutchins': 'abel', okafor: 'okafor', crane: 'crane', vane: 'silas', pruitt: 'pruitt', kiku: 'kiku', 'lottie-ransome': 'lottie' })) {
    assert.equal(pickModel({ seed }, resolveLook({ seed, role: 'townsman' }))?.id, id, `seed ${seed}`);
  }
  for (const role of ['cowboy', 'rancher', 'lawman', 'outlaw', 'thug', 'gentleman', 'gambler', 'townsman', 'worker', 'bartender', 'preacher', 'farmer', 'townswoman', 'ranchwoman', 'marshal', 'outlawwoman']) {
    const look = resolveLook({ seed: `t-${role}`, role }), m = pickModel({ seed: `t-${role}` }, look);
    assert.ok(m, `${role} has a model`); assert.equal(m.gender, look.sex === 'f' ? 'female' : 'male', `${role}: gender`); assert.ok(!m.people.length, `${role}: never a named character`);
  }
  assert.equal(pickModel({ seed: 'x', model: false }, resolveLook({ role: 'cowboy' })), null, 'opt out');
  // per-person: tints follow the look, faces differ by seed, named people keep their colours
  const cow = stubs.get('cowboy_a'), lookA = resolveLook({ seed: 'a', role: 'cowboy' }), lookB = resolveLook({ seed: 'b', role: 'cowboy' });
  const pa = personalize(cow, lookA, { seed: 'a' }), pb = personalize(cow, lookB, { seed: 'b' });
  assert.notDeepEqual(Array.from(pa.tints), Array.from(pb.tints), 'two cowboys, two outfits');
  assert.notDeepEqual(pa.face, pb.face, 'two cowboys, two faces');
  for (const v of Object.values(pa.face)) assert.ok(v >= -0.8 && v <= 1, 'face shapes in range');
  const eli = stubs.get('eli'), pe = personalize(eli, resolveLook({ seed: 'eli', role: 'eli' }), { seed: 'eli' });
  assert.deepEqual(pe.face, {}, 'named people keep their own face'); assert.equal(pe.scale, 1);
  PEOPLE.models.clear();
});
await test('references (Part 19): every nod points at something that exists; Kiku waits at the junction; the white wolf is alone', async () => {
  const fs = await import('node:fs');
  const { REFERENCES } = await import('../../src/data/references.js');
  const { DIALOGUES } = await import('../../src/social/dialogues/index.js');
  const { SPECIES } = await import('../../src/wildlife/Animals.js');
  const root = new URL('../../', import.meta.url);
  for (const r of REFERENCES) {
    const text = fs.readFileSync(new URL(r.where, root), 'utf8');
    if (r.check) assert.ok(text.includes(r.check), `${r.nod}: "${r.check}" in ${r.where}`);
    if (r.dialogue) { const t = DIALOGUES.find((d) => d.id === r.dialogue[0]); assert.ok(t?.nodes[r.dialogue[1]], `${r.nod}: dialogue ${r.dialogue.join('.')}`); }
  }
  const kiku = DIALOGUES.find((d) => d.id === 'kiku_meet');
  for (const [id, n] of Object.entries(kiku.nodes)) {
    for (const c of n.choices || []) assert.ok(c.next === null || kiku.nodes[c.next], `kiku ${id} → ${c.next}`);
    if (n.next) assert.ok(kiku.nodes[n.next], `kiku ${id} → ${n.next}`);
    if (n.face) assert.ok(['smile', 'sad', 'angry', 'surprise', 'pain'].includes(n.face), `kiku ${id}: face ${n.face}`);
  }
  const spawner = fs.readFileSync(new URL('src/ai/Spawner.js', root), 'utf8');
  assert.match(spawner, /id: 'kiku'[^\n]*\n[^\n]*dialogue: 'kiku_meet'/, 'Kiku spawns with her talk');
  assert.equal(SPECIES.whiteWolf.group[1], 1, 'the white wolf walks alone'); assert.equal(SPECIES.whiteWolf.pelt, 'wolf');
});
await test('wardrobe (Part 20): every person has their pieces and a hat seat; the shared hats fit; subsets draw only what is worn', async () => {
  const fs = await import('node:fs');
  const THREE = await import('three');
  const { parseSDM } = await import('../../src/characters/people/SDM.js');
  const RP = await import('../../src/characters/people/RealPeople.js');
  const root = new URL('../../', import.meta.url), dir = new URL('assets/people/', root);
  const index = JSON.parse(fs.readFileSync(new URL('people.json', dir), 'utf8'));
  const load = (f) => { const b = fs.readFileSync(new URL(f, dir)); return parseSDM(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
  assert.equal(index.hats, 'hats.sdm', 'the shared hats are indexed');
  const hats = load(index.hats);
  assert.deepEqual(hats.header.styles, RP.HAT_STYLES, 'hat styles match the game'); assert.equal(hats.lods.length, 2, 'two hat LODs');
  for (const st of RP.HAT_STYLES) {
    const p = hats.lods[0].find((q) => q.name === st); assert.ok(p && p.index.length / 3 > 300, `hat ${st}`);
    let lo = 9, hi = -9; for (let i = 1; i < p.position.length; i += 3) { lo = Math.min(lo, p.position[i]); hi = Math.max(hi, p.position[i]); }
    assert.ok(lo > -0.13 && hi > 0.05 && hi < 0.2, `${st}: sits on its seat (${lo.toFixed(2)}..${hi.toFixed(2)} m)`);
  }
  for (const k of ['albedo', 'normal', 'orm']) assert.equal(fs.readFileSync(new URL(hats.header.textures[k], dir)).toString('ascii', 8, 12), 'WEBP', `hats ${k}`);
  for (const e of index.models) {
    const sdm = load(e.file), h = sdm.header;
    assert.ok(Array.isArray(h.pieces) && h.pieces[0] === 'base', `${e.id}: pieces`);
    assert.ok(h.wardrobe && h.defaults, `${e.id}: wardrobe and defaults`);
    assert.equal(h.hatSeat?.length, 5, `${e.id}: hat seat`);
    const [, sy, , rx, rz] = h.hatSeat;
    assert.ok(sy > h.joints.head[1] && sy < h.joints.hat[1] + 0.1 && rx > 0.07 && rx < 0.13 && rz > 0.08 && rz < 0.15, `${e.id}: the hat seat is on the head`);
    const present = new Set();
    for (const parts of sdm.lods) for (const p of parts) { assert.ok(p.piece, `${e.id} ${p.name}: piece per vertex`); for (let v = 0; v < p.count; v += 5) present.add(h.pieces[p.piece[v]]); }
    for (const c of h.wardrobe.coats) for (const pc of RP.COAT_PIECES[c]) assert.ok(present.has(pc), `${e.id}: a ${c} needs its ${pc}`);
    for (const k of ['vest', 'bandana', 'shawl', 'apron']) if (h.wardrobe[k]) assert.ok(present.has(k), `${e.id}: ${k}`);
    if (h.wardrobe.hats) assert.ok(present.has('hairHat') || !present.has('hairFull'), `${e.id}: hair pressed under a hat`);
    for (const st of h.wardrobe.beards) assert.ok(present.has(`beard_${st}`), `${e.id}: beard ${st}`);
    if (h.defaults.coat) assert.ok(h.wardrobe.coats.includes(h.defaults.coat), `${e.id}: wears a coat they have`);
  }
  const eli = load('eli.sdm').header; assert.deepEqual([...eli.wardrobe.coats].sort(), ['duster', 'frock', 'jacket', 'sheepskin'], 'Eli has every coat');
  assert.equal(eli.wardrobe.beards.length, 5, 'Eli can wear every beard');
  // subsets: own index, shared buffers, counted
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3)); geo.setIndex([0, 1, 2, 3, 4, 5]);
  const part = { geo, piece: new Uint8Array([0, 0, 0, 1, 1, 1]), subsets: new Map() };
  const a = RP.acquireSubset(part, 1), b = RP.acquireSubset(part, 1);
  assert.equal(a, b, 'cached per mask'); assert.equal(a.index.count, 3, 'only the base triangle'); assert.equal(a.attributes.position, geo.attributes.position, 'shares the buffers');
  assert.equal(RP.acquireSubset(part, 3).index.count, 6, 'both pieces');
  RP.releaseSubset(part, a); assert.equal(part.subsets.size, 2); RP.releaseSubset(part, b); assert.equal(part.subsets.size, 1, 'freed when nobody wears it');
  assert.ok(geo.attributes.position, 'the shared buffers survive');
  // wearing what the look says
  const model = { id: 'x', pieces: [...eli.pieces], gender: 'male', header: { stubble: 0.7 },
    wardrobe: { coats: ['duster', 'jacket'], vest: true, bandana: true, shawl: false, apron: false, hats: true, beards: ['short'] }, defaults: { coat: 'duster' } };
  RP.PEOPLE.hats = { ref: [0.09, 0.1], styles: new Map(), dispose() {} };
  const w = RP.wearOf(model, { coat: { style: 'frock' }, hat: { style: 'stetson' }, vest: { color: '#000' }, bandana: null, beard: { style: 'short' } });
  assert.equal(w.coat, 'jacket', 'a coat they lack falls back to one they have'); assert.equal(w.hat, 'stetson');
  const has = (n) => !!(w.mask & (1 << model.pieces.indexOf(n)));
  for (const n of ['base', 'coat', 'tailsHip', 'vest', 'hairHat', 'beard_short']) assert.ok(has(n), `wears ${n}`);
  for (const n of ['hairFull', 'bandana', 'tailsShin', 'beard_full']) assert.ok(!has(n), `not ${n}`);
  const bare = RP.wearOf(model, { coat: null, hat: { style: 'none' }, beard: { style: 'none' } });
  assert.ok(bare.mask & (1 << model.pieces.indexOf('hairFull')) && !bare.tails && bare.stubble < 0.1, 'hat off: full hair, no tails, shaved');
  RP.PEOPLE.hats = null;
});
await test('physics ragdoll (Part 20): falls, comes to rest on the ground, keeps its bones and joint limits', async () => {
  const { PhysRagdoll, PARTICLES: P } = await import('../../src/characters/anim/PhysRagdoll.js');
  const N = BONES.length, Q = new Float32Array(N * 4); for (let i = 0; i < N; i++) Q[i * 4 + 3] = 1;
  for (const [push, slope] of [[[0, 0, 1], 0], [[1, 0, 0], 0.25], [[0, 0, -1], -0.15]]) {
    const r = new PhysRagdoll(), ground = (x, z) => slope * x;
    r.start({ Q, rootQ: new Float32Array([0, 0, 0, 1]), rootPos: [0, 0, 0], pelvis: [0, 0, 0], offset: OFFSET }, [0.5, 0, 0], push, 1.5, ground);
    const len = (a, b) => Math.hypot(r.x[a * 3] - r.x[b * 3], r.x[a * 3 + 1] - r.x[b * 3 + 1], r.x[a * 3 + 2] - r.x[b * 3 + 2]);
    const thigh = len(P.thL, P.knL), shin = len(P.knL, P.ftL);
    for (let t = 0; t < 9; t += 1 / 30) r.update(1 / 30, OFFSET);
    assert.ok(r.settled, 'comes to rest');
    for (let i = 0; i < r.x.length; i++) assert.ok(Number.isFinite(r.x[i]), 'no NaN');
    for (let i = 0; i < 18; i++) assert.ok(r.x[i * 3 + 1] >= slope * r.x[i * 3] - 0.01, `particle ${i} above the ground`);
    assert.ok(r.x[P.hips * 3 + 1] - slope * r.x[P.hips * 3] < 0.3, 'lying down, not standing');
    near(len(P.thL, P.knL), thigh, 0.03); near(len(P.knL, P.ftL), shin, 0.03);
    assert.ok(len(P.thL, P.ftL) >= (thigh + shin) * 0.49 && len(P.thR, P.ftR) >= (thigh + shin) * 0.49, 'knees never fold shut');
    for (let i = 0; i < r.out.length; i++) assert.ok(Number.isFinite(r.out[i]), 'finite bone rotations');
  }
});
await test('hair springs (Part 20): long hair hangs back when the head bows, never into the neck, and bounces to rest', async () => {
  const { HairSprings, TUNING: SEC } = await import('../../src/characters/anim/Secondary.js');
  const h = new HairSprings();
  let o; for (let i = 0; i < 240; i++) o = h.update(1 / 60, -40, 0, 0);
  near(o[0], -40 * SEC.hair.follow, 1.5);
  let maxF = -99; for (let i = 0; i < 240; i++) { o = h.update(1 / 60, 60, 0, 0); maxF = Math.max(maxF, o[0]); }
  assert.ok(maxF <= SEC.hair.maxFront + 1e-6, `never swings into the neck (${maxF.toFixed(1)})`);
  h.reset(); for (let i = 0; i < 120; i++) o = h.update(1 / 60, 0, 0, 3);
  assert.ok(o[1] < 0, 'a quick turn swings it the other way');
});
await test('Eli\'s wardrobe (Part 20): owned clothes, the tailor\'s dyes, the beard grows and the barber shaves it', async () => {
  const { Wardrobe, TUNING: WT } = await import('../../src/characters/Wardrobe.js');
  const { SHOPS } = await import('../../src/town/Shops.js');
  const looks = [], sky = { day: 1, timeOfDay: 12 };
  const game = { sys: (n) => (n === 'sky' ? sky : n === 'inventory' ? { has: (id) => id === 'hat_top' } : n === 'wallet' ? { spend: () => true } : null),
    player: { human: { setLook: (o) => looks.push(o) } }, events: { emit() {} }, ui: { registerScreen() {}, openScreen() {}, closeScreen() {}, notify() {} }, debug: null };
  const W = new Wardrobe(game); await W.init();
  assert.ok(W.owned('hat').includes('hat_flat_brim') && W.owned('hat').includes('hat_top') && !W.owned('hat').includes('hat_bowler'), 'his own hat and what he bought');
  W.wear({ hat: 'top', hatItem: 'hat_top', coat: null }); let L = looks.at(-1);
  assert.equal(L.hat, 'top'); assert.equal(L.outfit, 'shirt', 'shirtsleeves'); assert.equal(L.vest, true);
  W.wear({ outfit: 'sheepskin' }); assert.equal(W.look.coat, 'sheepskin', 'the Part 13 ranch look still works'); assert.equal(W.coldFactor(), 0.5);
  W.dye('coat', '#22304a'); assert.equal(looks.at(-1).colors.coat, '#22304a', 'dyed');
  W.dye('coat', null); assert.equal(looks.at(-1).colors.coat, '#6b4a2f', "back to Eli's own colour");
  W.shave('none'); assert.equal(W.beardNow(), 'none'); assert.ok(W.beardGrowth() < 0.01);
  sky.day = 3; assert.equal(W.beardNow(), 'stubble', 'two days of growth'); near(W.beardGrowth(), 2 * WT.growPerDay, 0.02);
  sky.day = 1 + WT.beardAfterDays; assert.equal(W.beardNow(), 'short', 'a week: a beard');
  W.shave('mustache'); assert.equal(W.beardNow(), 'mustache'); assert.equal(looks.at(-1).beard, 'mustache');
  const save = W.serialize(); const W2 = new Wardrobe(game); W2.deserialize(save); assert.deepEqual(W2.look, W.look, 'saves and loads');
  assert.ok(SHOPS.cb_tailor.services.includes('tailor') && SHOPS.cb_barber.services.includes('barber'), 'the tailor and the barber');
  for (const list of Object.values(SHOPS.cb_tailor.sells)) for (const id of list) assert.ok(ITEMS[id], `tailor sells ${id}`);
});
console.log('buildings (Part 21)');
await test('building materials (Part 21): every set is on disk at its Blender tile size, the siding carries a paint mask, the town tiles them at the bake size', async () => {
  const { BUILDING_MATERIALS, TOWN_BAKED, BAKED_MATERIALS } = await import('../../src/data/bakedMaterials.js');
  const fs = await import('node:fs');
  const root = new URL('../../', import.meta.url);
  const py = fs.readFileSync(new URL('tools/blender/building_materials.py', root), 'utf8');
  for (const [name, metres] of Object.entries(BUILDING_MATERIALS)) {
    assert.ok(!BAKED_MATERIALS[name], `${name} is only in one set`);
    for (const k of ['albedo', 'normal', 'orm']) {
      const b = fs.readFileSync(new URL(`assets/materials/${name}_${k}.webp`, root));
      assert.ok(b.length > 1000, `${name}_${k} has content`); assert.equal(b.toString('ascii', 0, 4), 'RIFF'); assert.equal(b.toString('ascii', 8, 12), 'WEBP', `${name}_${k} is WebP`);
    }
    const m = py.match(new RegExp(`'${name}': \\((\\w+), ([\\d.]+),`)); assert.ok(m, `${name} is in BUILDING_MATS`); assert.equal(Number(m[2]), metres, `${name} tile size`);
    assert.ok(new RegExp(`\\n(def ${m[1]}\\(|${m[1]} = )`).test(py), `${name}'s recipe ${m[1]} exists`);
  }
  // the paint masks: the siding's and the white trim's albedos are WebPs with alpha (VP8X, flag bit 4), as the bake script says
  for (const name of ['siding', 'trim_white']) {
    const a = fs.readFileSync(new URL(`assets/materials/${name}_albedo.webp`, root));
    assert.equal(a.toString('ascii', 12, 16), 'VP8X', `${name}: extended WebP`); assert.ok(a[20] & 0x10, `the ${name} albedo has an alpha channel (the paint mask)`);
  }
  assert.match(py, /PAINT_MASKED = \('siding', 'trim_white'\)/);
  // every town material that wears a baked set was painted at the same metres, so swapping it in keeps every UV
  const src = fs.readFileSync(new URL('src/town/Buildings.js', root), 'utf8');
  for (const [key, [name, paint]] of Object.entries(TOWN_BAKED)) {
    assert.ok(BUILDING_MATERIALS[name], `${key} → ${name} is baked`);
    if (paint) { assert.ok(['siding', 'trim_white'].includes(name), 'only the paint-masked sets are tinted'); assert.match(paint, /^#[0-9a-f]{6}$/, `${key} paint`); }
    const m = src.match(new RegExp(`add\\('${key}', canvasTex\\([\\s\\S]*?seed \\+ \\d+, ([\\d.]+)`)) || // the painted trims are added in one loop
      src.match(new RegExp(`\\['${key}', '#[0-9a-f]{6}'\\][\\s\\S]*?seed \\+ 60 \\+ k\\.length, ([\\d.]+)`));
    assert.ok(m, `town ${key}`); assert.equal(Number(m[1]), BUILDING_MATERIALS[name], `town ${key} metres`);
  }
  const { TUNING: BT } = await import('../../src/render/BakedMaps.js');
  for (const tier of ['low', 'medium', 'high']) { assert.ok(BT.buildingSize[tier] <= 2048 && BT.sharpSize[tier] >= BT.buildingSize[tier], tier); }
  assert.ok(BT.paintWhite > 0.3 && BT.paintWhite < 1, 'the white bake brightness the tint divides by');
});
await test('interiors (Part 21): every building you can enter is furnished, its things to do sit inside and answer, the courthouse seats a jury of twelve', async () => {
  const { furnish } = await import('../../src/town/Interiors.js');
  const { COPPERBELL } = await import('../../src/town/TownSystem.js');
  const { IRONHORN } = await import('../../src/town/NewPlaces.js');
  const { default: Activities, TUNING: AT } = await import('../../src/town/Activities.js');
  const { EVENTS } = await import('../../src/core/Events.js');
  const { SIGNS } = await import('../../src/town/Signs.js');
  const { SHOPS } = await import('../../src/town/Shops.js');
  let money = 10; const notes = [], handlers = {}, sky = { day: 2, timeOfDay: 12, setTime(t) { this.timeOfDay = t; } };
  const wallet = { get money() { return money; }, spend: (a) => (money >= a ? ((money -= a), true) : false), add: (a) => { money += a; } };
  const game = { sys: (n) => ({ sky, wallet }[n] || null), get: () => null, events: { on: (e, f) => { handlers[e] = f; } }, debug: null, player: { stamina: 50 },
    ui: { registerScreen() {}, openScreen() {}, closeScreen() {}, notify: (t) => notes.push(t), fade: async () => {} }, input: {} };
  const A = new Activities(game); await A.init();
  // a stand-in builder: every call is a no-op, world() is local (the room is centred on the origin)
  const L = new Proxy({ yaw: 0, world: (x, y, z) => ({ x, y, z }) }, { get: (t, k) => (k in t ? t[k] : () => {}) });
  const want = { house: ['search', 'rest'], bank: ['bank'], post: ['telegraph'], church: ['pray', 'donate'], courthouse: ['docket'], newspaper: ['newspaper'],
    opera: ['show'], undertaker: ['register'], school: ['lesson'], photographer: ['portrait'] };
  const lots = [...COPPERBELL, ...IRONHORN].filter((l) => l.interior);
  lots.push({ id: 'courthouse', kind: 'courthouse', w: 14, d: 11 });
  for (const k of ['newspaper', 'opera', 'undertaker', 'school', 'photographer', 'carriage', 'tailor', 'barber', 'bank', 'post', 'doctor', 'church']) assert.ok(lots.some((l) => l.kind === k), `Copperbell has a ${k} you can enter`);
  assert.ok(lots.some((l) => l.kind === 'engine'), 'Ironhorn has its engine works');
  const signIds = new Set(SIGNS.map((x) => x.id));
  for (const lot of lots) {
    if (lot.sign) assert.ok(signIds.has(lot.sign), `${lot.id} sign ${lot.sign}`);
    if (lot.shop) assert.ok(SHOPS[lot.shop], `${lot.id} shop ${lot.shop}`);
    const I = { w: lot.w - 0.6, d: lot.d - 0.6, h: 3.4, y: 0.3 }, a = furnish(null, { id: lot.id, local: L, inside: I }, lot.kind);
    for (const k of want[lot.kind] || []) assert.ok(a.activities.some((x) => x.kind === k), `${lot.id}: ${k}`);
    for (const ac of a.activities) {
      assert.ok(A.label(ac.kind, ac), `${lot.id}: ${ac.kind} has a prompt`);
      assert.ok(Math.abs(ac.pos.x) <= I.w / 2 && Math.abs(ac.pos.z) <= I.d / 2, `${lot.id}: ${ac.kind} is inside the room`);
      assert.equal(ac.building, lot.id); assert.equal(ac.home, lot.kind === 'house');
    }
    // Part 23: who faces where (yaw a faces (−sin a, −cos a); the room's yaw is 0 here)
    const fw = (yaw) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) }), toward = (from, yaw, to) => { const f = fw(yaw), dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || 1; return (f.x * dx + f.z * dz) / d; };
    if (a.keeper && a.counter) {
      assert.ok(toward(a.keeper, a.keeperYaw, a.counter) > 0.7, `${lot.id}: the keeper faces the counter`);
      assert.ok(toward(a.counter, a.counterYaw, a.keeper) > 0.7, `${lot.id}: the customer faces the keeper`);
    }
    if (lot.kind === 'opera') for (const st of a.seats) assert.ok(fw(st.yaw).z < -0.99, 'the audience faces the stage');
    if (lot.kind === 'church') for (const st of a.seats) assert.ok(fw(st.yaw).z < -0.99, 'the pews face the altar');
    if (lot.kind === 'hotel') { const [s0, s1] = a.seats; assert.ok(toward(s0.pos, s0.yaw, s1.pos) > 0.99 && toward(s1.pos, s1.yaw, s0.pos) > 0.99, 'supper for two: face to face'); }
    if (lot.kind === 'saloon') for (const st of a.seats) assert.ok([[1.5, 2.5], [3.8, -1], [0.8, -4.2], [4.2, 3.6]].some(([tx, tz]) => toward(st.pos, st.yaw, { x: tx, z: tz }) > 0.99), 'saloon chairs face their table');
    if (lot.kind === 'courthouse') {
      for (const j of a.extra.jury) assert.ok(fw(j.yaw).x > 0.99, 'the jury faces the room');
      assert.equal(a.extra.jury?.length, 12, 'twelve jurors');
      assert.equal(new Set(a.extra.jury.map((j) => `${j.pos.x.toFixed(2)},${j.pos.z.toFixed(2)}`)).size, 12, 'twelve chairs');
      for (const j of a.extra.jury) assert.ok(Math.abs(j.pos.x) < I.w / 2 && Math.abs(j.pos.z) < I.d / 2, 'the jury box is inside');
      assert.ok(a.extra.judge && a.extra.witness, 'the judge and the witness stand');
    }
  }
  // the bank pays 1% a week, compounding
  A.account = 100; A.update(0); sky.day = 16; A.update(0); near(A.account, 100 * (1 + AT.bankInterestPerWeek) ** 2, 0.011);
  // a telegram's answer comes the next morning
  A.wires.push({ to: 'mae', day: 16, reply: 'MAE: ALL WELL STOP', read: false }); A.update(0); assert.ok(!A.wires[0].read, 'not the same day');
  sky.day = 17; A.update(0); assert.ok(A.wires[0].read && notes.at(-1).includes('ALL WELL'), 'next day');
  // shows only in the evening, and they cost a seat
  sky.timeOfDay = 12; assert.equal(A.run('show', {}), false); sky.timeOfDay = 19; money = 1; assert.equal(A.run('show', {}), true); near(money, 1 - AT.showPrice, 1e-9);
  // the lesson and the prayer once a day
  assert.ok(A.label('lesson')); A.run('lesson', {}); await new Promise((r) => setTimeout(r, 0)); assert.equal(A.label('lesson'), '', 'once a day');
  // the Courier prints what's happened; the undertaker keeps the dead
  assert.ok(A.headlines().length >= 4 && A.headlines().some(([h]) => h === 'OPERA HOUSE'));
  handlers[EVENTS.NPC_DIED]({ npc: { name: 'Silas Crowe' }, killer: game.player }); assert.equal(A.dead.at(-1).name, 'Silas Crowe'); assert.equal(A.dead.at(-1).cause, 'shot dead');
  const S2 = new Activities(game); S2.deserialize(A.serialize()); assert.equal(S2.account, A.account); assert.equal(S2.dead.length, 1, 'saves and loads');
});
await test('map stamps (Part 21): every kind of building has a stamp and a name; buildings show by their sign', async () => {
  const { BUILDING_KINDS, hasGlyph } = await import('../../src/ui/BuildingIcons.js');
  const { COPPERBELL } = await import('../../src/town/TownSystem.js');
  const { IRONHORN } = await import('../../src/town/NewPlaces.js');
  const fs = await import('node:fs');
  const src = ['src/town/TownSystem.js', 'src/town/NewPlaces.js'].map((f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')).join('\n');
  const kinds = new Set([...src.matchAll(/kind: '([a-z]+)'/g)].map((m) => m[1]).filter((k) => k !== 'adobe'));
  for (const k of kinds) { assert.ok(BUILDING_KINDS[k], `${k} has a name`); assert.ok(hasGlyph(k), `${k} has a stamp`); }
  for (const l of [...COPPERBELL, ...IRONHORN]) assert.ok(BUILDING_KINDS[l.kind], l.id);
  const { buildingName, TUNING: MT } = await import('../../src/ui/MapScreen.js');
  assert.equal(buildingName({ kind: 'newspaper', spec: { sign: 'newspaper' } }), 'The Copperbell Courier');
  assert.equal(buildingName({ kind: 'general', spec: { sign: 'mercantile' } }), 'Mehtab & Co. Mercantile');
  assert.equal(buildingName({ kind: 'house', spec: {} }), 'Home');
  assert.ok(MT.buildingsFrom > MT.startScale && MT.buildingLabelsFrom > MT.buildingsFrom && MT.buildingLabelsFrom <= MT.maxScale);
});
await test('building kit (Part 21b): the Blender parts load with two levels of detail, in the game\'s materials, at their nominal sizes, and every part the builders ask for exists', async () => {
  const fs = await import('node:fs');
  const { parseKit, KIT, hasPiece, placePiece } = await import('../../src/town/BuildingKit.js');
  const buf = fs.readFileSync(new URL('../../assets/buildings/kit.sdk', import.meta.url));
  const k = parseKit(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const mats = new Set(['trim', 'paint', 'glass', 'glassIn', 'wood', 'iron', 'brick', 'stone']);
  for (const [name, P] of k.pieces) {
    assert.equal(P.lods.length, 2, `${name}: two LODs`);
    assert.ok(P.tris[1] <= P.tris[0], `${name}: LOD 1 is the lighter`); assert.ok(P.tris[0] < 2500, `${name}: ${P.tris[0]} triangles`);
    for (const lod of P.lods) for (const g of lod) {
      assert.ok(mats.has(g.mat), `${name}: material ${g.mat}`);
      const pos = g.geometry.getAttribute('position').array, idx = g.geometry.index.array, n = pos.length / 3, nrm = g.geometry.getAttribute('normal').array;
      let top = 0; for (const i of idx) if (i > top) top = i;
      assert.ok(top < n && idx.length % 3 === 0, `${name}: triangles index real vertices`);
      for (let i = 0; i < n; i += 5) { assert.ok(Number.isFinite(pos[i * 3]) && Number.isFinite(pos[i * 3 + 1]), name); const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]); assert.ok(l > 0.9 && l < 1.1, `${name}: unit normals (${l.toFixed(2)})`); }
    }
  }
  const b = (name) => k.pieces.get(name).bounds[0]; // [minx, miny, minz, maxx, maxy, maxz]
  near(b('win')[0], -0.65, 0.05); near(b('win')[3], 0.65, 0.05); assert.ok(b('win')[2] >= -0.001 && b('win')[5] < 0.15, 'a window stands proud of its wall, not into it');
  for (const n of ['leaf', 'batwing']) { const B = b(n); near(B[0], 0, 0.01); near(B[1], 0, 0.01); near(B[3], 1, 0.01); near(B[4], 1, 0.01); } // unit leaves, hinged at x = 0
  near(b('post')[1], 0, 0.01); near(b('post')[4], 3.0, 0.01); near(b('cornice')[0], 0, 0.01); near(b('cornice')[3], 1.0, 0.01);
  assert.ok(b('cornice')[4] > 0.65 && b('cornice')[4] < 0.75 && b('cornice')[5] > 0.25, 'a 0.7 m cornice projecting a quarter metre');
  // every part the builders place exists in the kit (and the door leaves for the instanced doors)
  const src = ['src/town/Buildings.js', 'src/town/TownSystem.js'].map((f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')).join('\n');
  const used = new Set([...src.matchAll(/L\.piece\((?:[^'()]*\? )?'([a-z_0-9]+)'(?: : '([a-z_0-9]+)')?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean));
  for (const m of src.matchAll(/'(post_[lr]|win6?|door_plain|ped_[a-z]+)'/g)) used.add(m[1]);
  used.add('leaf'); used.add('batwing');
  assert.ok(used.size >= 15, [...used].join(' '));
  for (const n of used) assert.ok(k.pieces.has(n), `the kit has '${n}'`);
  // without the kit loaded nothing is placed (the builders keep their boxes)
  assert.equal(KIT.loaded, false); assert.equal(hasPiece('win'), false);
  const B = {}; assert.equal(placePiece(B, { M: null }, 'win', 0, 0, 0), false); assert.equal(B.kitPieces, undefined);
});

// ---------------------------------------------------------------- Part 22
await test('garage (Part 22): vehicles, options and refits — stats move the right way, you pay only for what changes, saves are cleaned', async () => {
  const G = await import('../../src/data/garage.js'), { BREEDS, COATS: HC } = await import('../../src/horse/rig/Coats.js');
  for (const [id, V] of Object.entries(G.GARAGE)) {
    assert.ok(V.name && V.base.speed > 0 && V.base.accel > 0 && V.blurb, id);
    for (const [slot, d] of Object.entries(V.slots)) {
      const opts = Object.entries(d.options); assert.ok(opts.length >= 2 && d.label, `${id}.${slot}`);
      assert.ok(!opts[0][1].price, `${id}.${slot}: the factory option is free`);
      for (const [k, o] of opts) { assert.ok(o.name, `${id}.${slot}.${k}`); assert.ok((o.price ?? 0) >= 0); for (const f of Object.values(o.mod || {})) assert.ok(Number.isFinite(f) && f > 0); }
    }
    const def = G.defaultMods(id); assert.deepEqual(G.sanitizeMods(id, { nonsense: 'x', [Object.keys(V.slots)[0]]: 'nope' }), def);
    assert.equal(G.refitCost(id, def, def), 0);
    assert.ok(Object.values(G.WORKS).some((w) => w.vehicles.includes(id)), `${id} is looked after by a works`);
  }
  const run = (m) => G.vehicleStats('runabout', m);
  assert.ok(run({ boiler: 'flash' }).speed > run({ boiler: 'high' }).speed && run({ boiler: 'high' }).speed > run({}).speed, 'a bigger boiler is faster');
  near(run({ boiler: 'flash' }).speed, 9 * 1.42, 1e-9);
  assert.equal(run({ body: 'tonneau' }).seats, 4); assert.ok(run({ wheels: 'wire' }).comfort > run({}).comfort);
  assert.equal(G.refitCost('runabout', {}, { boiler: 'high', paint: 'cream' }), 90 + 12);
  assert.equal(G.refitCost('runabout', { boiler: 'high' }, { boiler: 'high', horn: 'chime' }), 20, 'only the changed slot is paid for');
  assert.ok(G.vehicleStats('engine', { governor: 'racing' }).speed > G.vehicleStats('engine', {}).speed * 1.5, 'the governor tied down');
  const look = G.vehicleLook('buggy', { horse: 'trotter', top: 'fringe', paint: 'plum' });
  assert.equal(look.top, 'fringe'); assert.equal(look.paint, G.PAINTS.plum.hex);
  for (const o of Object.values(G.GARAGE.buggy.slots.horse.options)) { assert.ok(BREEDS[o.look.horse.breed], o.look.horse.breed); assert.ok(HC[o.look.horse.coat], o.look.horse.coat); }
  assert.ok(SHOPS.cb_carriage.services.includes('carriage') && SHOPS.ih_engine.services.includes('engine'), 'the works open the garage');
  assert.equal(G.WORKS.carriage.shop, 'cb_carriage'); assert.equal(G.WORKS.engine.shop, 'ih_engine');
  // the new machine sounds render clean
  const C = await import('../../src/audio/synth/Core.js'), M = await import('../../src/audio/synth/Machines.js');
  for (const n of ['steamcar_chuff', 'bulb_horn', 'chime_whistle', 'wrench_clank', 'file_rasp', 'hammer_nail', 'saw_wood', 'steamcar_burner_loop']) {
    assert.ok(M.MACHINE_OPTS[n], `${n} options`);
    const d = M.MACHINE_SOUNDS[n](C.rng(n)), pk = C.peak(d);
    assert.ok(d.every(Number.isFinite), `${n}: finite`); assert.ok(pk <= 1 && pk > 0.05, `${n}: peak ${pk}`);
  }
});

await test('gunsmith (Part 22): parts per frame, stats from the bench, magazines and names on the arsenal, frames built from gun parts', async () => {
  const fs = await import('node:fs');
  const S = await import('../../src/data/gunsmith.js');
  for (const id of S.BENCH_FRAMES) {
    const slots = S.slotsFor(id); assert.ok(slots.length >= 3, id);
    const f = S.factoryParts(id); assert.equal(Object.keys(f).length, slots.length);
    assert.equal(S.gunLook(id, f), null, `${id}: a factory gun looks like one`);
    const st = S.gunStats(id, f); for (const k of ['damage', 'rate', 'reload', 'range', 'spread']) near(st[k], WEAPONS[id][k], 1e-3, `${id}.${k}`);
    for (const s of slots) for (const [k, o] of S.optionsFor(id, s)) { assert.ok(o.name, `${id}.${s}.${k}`); if (o.frames) assert.ok(o.frames.includes(id)); }
  }
  assert.ok(!S.optionsFor('revolver', 'sights').some(([k]) => k === 'scope'), 'no telescope on a revolver');
  assert.ok(S.optionsFor('rifle', 'sights').some(([k]) => k === 'scope'));
  assert.ok(!S.slotsFor('bow').includes('barrel') && S.slotsFor('bow').includes('limbs'), 'a bow has limbs, not a barrel');
  const rep = S.gunStats('repeater', { loading: 'extended', sights: 'scope', barrel: 'octagon' }, "Mae's Answer");
  assert.equal(rep.mag, 16); assert.equal(rep.name, "Mae's Answer"); assert.ok(rep.spread < WEAPONS.repeater.spread * 0.5); assert.ok(rep.zoom < 1 && rep.range > WEAPONS.repeater.range);
  assert.deepEqual(S.sanitizeParts('shotgun', { bore: 'precision', grip: 'pearl' }), S.factoryParts('shotgun'), 'rifling and pearl grips are not shotgun parts');
  assert.equal(S.workCost('revolver', {}, { finish: 'gold', engraving: 'inlay' }), 160);
  assert.equal(S.workCost('revolver', { finish: 'gold' }, { finish: 'gold', grip: 'ivory' }), 25);
  assert.deepEqual(S.gunLook('revolver', { finish: 'nickel', grip: 'pearl', barrel: 'short' }), { barrel: 0.72, grip: 'pearl', finish: 'nickel' });
  const bc = S.buildCost('repeater', { sights: 'scope' }); assert.equal(bc.parts, 4); assert.equal(bc.dollars, 92 + 60);
  assert.ok(S.buildCost('repeater', {}).dollars + 4 * ITEMS.gun_parts.basePrice < WEAPONS.repeater.price, 'building is cheaper than buying');
  assert.equal(S.buildCost('revolver', {}), null, 'Eli starts with his revolver');
  // the arsenal carries the bench's numbers; NPC arsenals don't
  const src = { buildModel: () => null, ammoCount: () => 99, takeAmmo: (a, n) => n }, A = new Arsenal(src, null), N = new Arsenal(src, null);
  A.custom = { repeater: rep }; A.give('repeater'); N.give('repeater');
  assert.equal(A.mags.repeater, 16); assert.equal(N.mags.repeater, 12); assert.equal(A.statsOf('repeater').name, "Mae's Answer"); assert.equal(N.statsOf('repeater'), WEAPONS.repeater);
  A.deserialize({ owned: ['repeater'], mags: { repeater: 15 }, current: 'repeater' }); assert.equal(A.mags.repeater, 15, 'a full extended tube survives a load');
  // the model builder knows every finish, grip, limb and wrap the bench offers
  const wm = fs.readFileSync(new URL('../../src/combat/WeaponModels.js', import.meta.url), 'utf8');
  for (const [slot, key] of [['finish', 'finish'], ['grip', 'grip'], ['limbs', 'limbs'], ['wrap', 'wrap']]) for (const o of Object.values(S.GUN_SLOTS[slot].options)) if (o.look?.[key]) assert.ok(new RegExp(`\\b${o.look[key]}:`).test(wm), `WeaponModels has ${key} ${o.look[key]}`);
  // the bench, the parts and where they come from
  assert.ok(SHOPS.cb_gunsmith.services.includes('workbench') && SHOPS.cb_gunsmith.sells.Workbench.includes('gun_parts'));
  const { LOOT } = await import('../../src/data/loot.js');
  assert.ok(['outlaw', 'cinder', 'blackstone'].every((f) => LOOT[f].pool.some(([i]) => i === 'gun_parts')), 'outlaws carry gun parts');
});

await test('homestead (Part 22): designs, choices and costs, repainting, the building stages, and plots that keep clear of the ranch', async () => {
  const fs = await import('node:fs');
  const H = await import('../../src/data/homestead.js'), { LAYOUT } = await import('../../src/ranch/RanchBuilder.js');
  for (const [k, D] of Object.entries(H.DESIGNS)) {
    assert.ok(D.cost > 0 && D.days >= 1 && D.w >= 6 && D.d >= 6 && D.blurb, k);
    assert.ok(['frame', 'log', 'adobe', 'shed'].includes(D.builder), k);
    const o = H.defaultOptions(k); assert.equal(H.houseCost(k, o), D.cost, `${k}: the default choices cost nothing extra`);
    assert.deepEqual(H.sanitizeOptions(k, { paint: 'purple', nonsense: 1 }), o);
    for (const [, c] of H.optionsFor(k)) assert.ok(Object.keys(c.options).length >= 2 && c.label);
  }
  assert.ok(H.DESIGNS.shed.garage, 'the carriage shed keeps vehicles');
  assert.equal(H.houseCost('farmhouse', { paint: 'paintBlue', yard: 'picket' }), 560 + 15 + 30);
  assert.ok(!H.optionsFor('adobe').some(([k]) => k === 'paint'), 'adobe is not painted');
  assert.equal(H.repaintCost('farmhouse', {}, {}), 0);
  assert.equal(H.repaintCost('farmhouse', {}, { paint: 'paintGreen', trim: 'trimRed' }), 15 + 10 + H.REPAINT.labour);
  assert.equal(H.stageOf(0), 'staked'); assert.equal(H.stageOf(0.4), 'frame'); assert.equal(H.stageOf(0.7), 'shell'); assert.equal(H.stageOf(1), 'done');
  assert.ok(H.PLOT_NAMES.length >= 6);
  // the plot finder's rules stand clear of every ranch structure's footprint
  const src = fs.readFileSync(new URL('../../src/ranch/Homestead.js', import.meta.url), 'utf8');
  assert.ok(/structs\.some/.test(src) && /roadClear/.test(src) && /ranchRadius/.test(src), 'plots avoid the ranch, the roads and the boundary');
  assert.ok(Object.values(LAYOUT).filter((p) => p.w).every((p) => Math.hypot(p.x, p.z) + Math.hypot(p.w, p.d) / 2 < 31 + 8.5 + 4 + 30), 'the ranch is small enough for a ring of plots');
  // the ledger offers the plans, the town kit has no-shutter houses
  assert.ok(/Plans for a house/.test(fs.readFileSync(new URL('../../src/ranch/Ledger.js', import.meta.url), 'utf8')));
  assert.ok(/spec\.shutters !== 'none'/.test(fs.readFileSync(new URL('../../src/town/Buildings.js', import.meta.url), 'utf8')));
});
await test('romance (Part 23): stages by affection and what happened, gifts each one loves, evenings for both, one at a time, saves', async () => {
  const R = await import('../../src/data/romance.js'), { ITEMS } = await import('../../src/data/items.js');
  const { default: Romance } = await import('../../src/social/Romance.js'), { EventBus } = await import('../../src/core/EventBus.js');
  const { stageFor: st } = R;
  assert.equal(st(10, {}), 'stranger'); assert.equal(st(20, {}), 'friend'); assert.equal(st(45, {}), 'friend', 'courting needs an evening out');
  assert.equal(st(45, { dated: true }), 'courting'); assert.equal(st(70, { dated: true }), 'courting', 'sweethearts need a kiss');
  assert.equal(st(70, { dated: true, kissed: true }), 'sweetheart'); assert.equal(st(85, { dated: true, kissed: true, ring: true }), 'engaged');
  assert.equal(st(90, { dated: true, kissed: true, ring: true, wed: true }), 'married');
  for (const id of R.GIVEABLE) assert.ok(ITEMS[id], `${id} is an item`);
  for (const [k, S] of Object.entries(R.SUITORS)) {
    for (const id of [...S.loves, ...S.likes, ...S.dislikes]) assert.ok(ITEMS[id] && R.GIVEABLE.includes(id), `${k}: ${id} can be given`);
    assert.ok(S.talks.length >= 6 && S.talks.every((t) => R.stageIndex(t.stage) >= 0 && t.choices.length === 3), `${k}: talks`);
    for (const g of ['loved', 'liked', 'neutral', 'disliked']) assert.ok(S.gifts[g], `${k}: a reaction when ${g}`);
    for (const [dk, D] of Object.entries(R.DATES)) assert.ok(D.lines[k]?.length >= 2 && D.choices.length === 3 && R.stageIndex(D.minStage) >= 0, `${k}: ${dk}`);
  }
  assert.equal(R.giftReaction('june', 'poems'), 'loved'); assert.equal(R.giftReaction('okafor', 'pocket_watch'), 'loved'); assert.equal(R.giftReaction('okafor', 'posy'), 'disliked');
  assert.equal(R.SUITORS.okafor.seed, 'okafor', 'Ruth wears her own model'); assert.equal(R.SUITORS.june.seed, 'june-whitfield');
  // the system: affection moves stages, courting one cools the other, saves round-trip
  const notes = [], ev = new EventBus(), seen = [];
  const game = { events: ev, ui: { notify: (t) => notes.push(t) }, get: () => null, sys: (n) => (n === 'sky' ? { day: 3, timeOfDay: 12 } : null), state: 'menu' };
  ev.on('romance:stage', (e) => seen.push(e.stage));
  const r = new Romance(game);
  r._add('okafor', 50); assert.equal(r.stage('okafor'), 'friend');
  r._add('june', 20); assert.equal(r.stage('june'), 'friend'); assert.deepEqual(seen, ['friend', 'friend']);
  const before = r.stage('june'); r.state.june.dated = true; r._add('june', 20); r._check('june', before);
  assert.equal(r.stage('june'), 'courting'); assert.equal(r.partner, 'june');
  assert.equal(r.affection('okafor'), 30, 'courting June cools things with Ruth'); assert.ok(r.state.okafor.jealous);
  r.state.june.heard = [0, 2]; r.spouse = 'june';
  const r2 = new Romance(game); r2.deserialize(JSON.parse(JSON.stringify(r.serialize())));
  assert.equal(r2.affection('june'), 40); assert.equal(r2.spouse, 'june'); assert.deepEqual(r2.state.june.heard, [0, 2]); assert.equal(r2.stage('okafor'), 'friend');
  r2.deserialize({ spouse: 'nobody', state: { june: { affection: 12 } } }); assert.equal(r2.spouse, null); assert.equal(r2.affection('june'), 12); assert.ok(Array.isArray(r2.state.okafor.heard));
  assert.ok(!r2.available('june') && !r2.available('okafor'), 'nobody to court before they are about');
  await new Promise((res) => setTimeout(res, 650)); // the settle timer
});
await test('guns (Part 24): the Blender kit has every gun, its moving parts at their pivots and only known materials; bullets fly, drop and land', async () => {
  const fs = await import('node:fs');
  const { parseKit } = await import('../../src/town/BuildingKit.js');
  const GK = await import('../../src/combat/GunKit.js');
  const B = await import('../../src/combat/Ballistics.js');
  const { GUN_MATERIALS } = await import('../../src/data/bakedMaterials.js');
  const buf = fs.readFileSync(new URL('../../assets/guns/guns.sdk', import.meta.url));
  const kit = parseKit(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const known = new Set(['blued', 'casehard', 'brass', 'walnut', 'checker', 'horn', 'leather', 'blade', 'bore']);
  for (const id of ['revolver', 'repeater', 'shotgun', 'rifle', 'knife', 'bow']) assert.ok(kit.pieces.has(`${id}_body`), `${id} body`);
  const want = { revolver: ['cylinder', 'hammer'], repeater: ['lever', 'hammer'], shotgun: ['barrels', 'hammer'], rifle: ['block', 'hammer'] };
  for (const [id, parts] of Object.entries(want)) for (const part of parts) {
    const P = [...kit.pieces.values()].find((x) => x.meta.gun === id && x.meta.part === part);
    assert.ok(P && P.meta.pivot?.length === 3, `${id} ${part} has a pivot`);
  }
  for (const n of ['repeater_front', 'repeater_front_oct', 'rifle_front', 'scope', 'peep', 'bead']) assert.ok(kit.pieces.has(n), n);
  for (const [name, P] of kit.pieces) {
    assert.equal(P.lods.length, 2, `${name}: two levels of detail`);
    assert.ok(P.tris[1] < P.tris[0], `${name}: LOD 1 is lighter`);
    for (const g of P.lods[0]) assert.ok(known.has(g.mat), `${name}: material ${g.mat}`);
  }
  // the revolver sits where the old one did: grip behind the palm, muzzle ~0.24 m ahead of the cylinder
  const rb = kit.pieces.get('revolver_body').bounds[0];
  assert.ok(rb[2] > -0.245 && rb[2] < -0.23 && rb[5] > 0.05 && rb[5] < 0.09, `revolver from the muzzle to the grip (${rb})`);
  for (const k of ['blued', 'gunmetal', 'casehard', 'walnut', 'checker', 'engraved', 'horn', 'leather']) {
    assert.ok(GUN_MATERIALS[k] > 0, k);
    for (const c of ['albedo', 'normal', 'orm']) assert.ok(fs.existsSync(new URL(`../../assets/materials/${k}_${c}.webp`, import.meta.url)), `${k}_${c}`);
  }
  // looks pick the right sets (no baked maps in the tests: plain stand-ins, still keyed by choice)
  const M = GK.gunMaterialSpec;
  assert.equal(M('blued').set, 'blued'); assert.equal(M('blued', { finish: 'nickel' }).set, 'gunmetal');
  assert.equal(M('blued', { finish: 'copper' }).set, 'blued', 'copper and blue keeps the blue'); assert.equal(M('casehard', { finish: 'copper' }).set, 'gunmetal');
  assert.equal(M('casehard', { engraved: true }).set, 'engraved'); assert.equal(M('casehard', { engraved: true }, 'part').set, 'casehard', 'only the frame is engraved');
  assert.equal(M('walnut', { grip: 'stag' }).set, 'horn'); assert.equal(M('checker', { grip: 'rosewood' }).set, 'checker');
  assert.ok(M('brass', { inlay: true }).tint && M('walnut', null, 'bow').tint, 'gold inlay; pale ash for the bow');
  assert.ok(GK.FINISHES.gold.keys.includes('brass') && GK.GRIP_LOOKS.ivory[0] === 'horn');
  // ballistics: zeroed, the bullet crosses the line at the zero; drops below it further out
  const v = B.TUNING.speed.rifle, z = B.TUNING.zero.rifle;
  near(B.bulletHeight(z, v, z), 0, 1e-9);
  assert.ok(B.bulletHeight(z / 2, v, z) > 0 && B.bulletHeight(z / 2, v, z) < 0.1, 'a little high before the zero');
  assert.ok(B.bulletHeight(200, v, z) < -0.3 && B.bulletHeight(200, v, z) > -1.5, 'well low at 200 m');
  // a bullet against a wall 100 m off lands after its flight time, not at once
  const { Vector3 } = await import('three');
  let wallHits = 0;
  const game = { physics: { raycast: (o, d, len) => { const zz = o.z + d.z * len; if (o.z > -100 && zz <= -100) { const t = (o.z + 100) / -d.z; wallHits++; return { distance: t, normal: new Vector3(0, 0, 1) }; } return null; } } };
  const BL = new B.Bullets(game); let got = null, time = 0;
  BL.fire(new Vector3(0, 1.6, 0), new Vector3(0, 0, -1), v, z, 500, null, (h) => { got = h; });
  for (let i = 0; i < 100 && !got; i++) { BL.update(1 / 60); time += 1 / 60; }
  assert.ok(got && !got.miss && wallHits === 1, 'it hits the wall');
  near(got.distance, 100, 0.5); near(time, 100 / v, 0.04);
  assert.ok(Math.abs(got.point.y - 1.6) < 0.1, 'near the line of aim at 100 m (zeroed)');
  let miss = null; BL.fire(new Vector3(0, 1.6, 0), new Vector3(0, 0.2, 1).normalize(), 260, 25, 300, null, (h) => { miss = h; });
  for (let i = 0; i < 400 && !miss; i++) BL.update(1 / 60);
  assert.ok(miss?.miss, 'into the sky: gone after its range');
  // weapons data: the gunsmith's looks carry the new model flags
  const GS = await import('../../src/data/gunsmith.js');
  assert.ok(GS.gunLook('repeater', { barrel: 'octagon' }).octagon && GS.gunLook('rifle', { sights: 'peep' }).peep && GS.gunLook('revolver', { sights: 'bead' }).bead);
  // the hammer falls from cocked (spur back, +x) to rest
  assert.ok(/_anim\(P\.hammer\.rotation, 'x', 0\.5, 0/.test(fs.readFileSync(new URL('../../src/combat/Weapons.js', import.meta.url), 'utf8')));
});
await test('vehicles (Part 24b): the Blender kit has every part with its rig; the physics drives, grips, slides, climbs, rolls, leans and bounces off walls', async () => {
  const fs = await import('node:fs');
  const { parseKit } = await import('../../src/town/BuildingKit.js');
  const buf = fs.readFileSync(new URL('../../assets/vehicles/vehicles.sdk', import.meta.url));
  const kit = parseKit(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), P = kit.pieces;
  const want = ['buggy_front', 'buggy_spring', 'buggy_shafts', 'buggy_lamp', 'car_spring', 'car_tiller', 'car_lamp', 'car_vent', 'car_boiler_high', 'car_boiler_flash', 'car_horn_bulb',
    'car_whistle', 'car_fender_f', 'car_fender_r', 'te_body', 'te_front', 'te_canopy', 'te_rails', 'te_flywheel', 'te_crank', 'te_counter', 'te_conrod', 'te_crosshead', 'te_governor', 'te_wheelsteer'];
  for (const b of ['pianobox', 'runabout', 'surrey']) want.push(`buggy_body_${b}`, `buggy_gear_${b}`, `buggy_hood_${b}`, `buggy_fringe_${b}`);
  for (const b of ['runabout', 'tonneau']) want.push(`car_body_${b}`, `car_gear_${b}`, `car_hood_${b}`, `car_canopy_${b}`);
  for (const w of ['buggy_f', 'buggy_r', 'buggy_f_rubber', 'buggy_r_rubber', 'buggy_f_heavy', 'buggy_r_heavy', 'car_wood', 'car_wire', 'te_front', 'te_front_rubber', 'te_rear', 'te_rear_strakes', 'te_rear_rubber',
    'coach_f', 'coach_r', 'wagon_f', 'wagon_r']) want.push(`wheel_${w}`);
  want.push('coach_body', 'coach_gear', 'coach_front', 'wagon_front', 'wagon_gear_long', 'wagon_gear_short', 'wagon_bed_long', 'wagon_bed_short');
  for (const k of ['covered', 'lumber', 'ore', 'farm']) want.push(`wagon_load_${k}`);
  const MATS = new Set(['paint', 'gear', 'black', 'iron', 'steel', 'brass', 'leather', 'patent', 'canvas', 'rubber', 'glass', 'lampLit', 'wood', 'coal', 'barn', 'barkOak', 'rope', 'ore', 'hay']);
  for (const name of want) {
    const p = P.get(name); assert.ok(p, `${name} in the kit`);
    assert.equal(p.lods.length, 2, `${name} has two levels of detail`); assert.ok(p.tris[1] <= p.tris[0], `${name} LOD 1 is no heavier`);
    for (const g of p.lods[0]) assert.ok(MATS.has(g.mat), `${name}: ${g.mat} is a vehicle material`);
  }
  // wheels are as big as they say, round the Z axis
  for (const [name, p] of P) {
    if (p.meta.role !== 'wheel') continue;
    const b = p.bounds[0], r = Math.max(b[4], -b[1], b[3], -b[0]);
    assert.ok(Math.abs(r - p.meta.r) < 0.06 * p.meta.r, `${name} radius ${r.toFixed(3)} ~ ${p.meta.r}`);
  }
  // rigs: seats, axles on their wheels, springs that fit between bed and body
  const rb = P.get('buggy_body_pianobox').meta.rig, rs = P.get('buggy_body_surrey').meta.rig;
  assert.equal(rb.seats.length, 2); assert.equal(rs.seats.length, 4); assert.equal(rb.seats.filter((s) => s[3] === 'driver').length, 1);
  assert.equal(rb.rf, P.get('wheel_buggy_f').meta.r); assert.equal(rb.rr, P.get('wheel_buggy_r').meta.r);
  for (const k of ['front', 'rear']) { const sp = rb.springs[k]; assert.ok(sp[2] > 0.15 && sp[2] < rb.springH * 1.2, `${k} spring ${sp[2]}`); }
  const rc = P.get('car_body_tonneau').meta.rig; assert.equal(rc.seats.length, 4); assert.equal(rc.springs.length, 4); assert.equal(rc.r, P.get('wheel_car_wood').meta.r);
  const rt = P.get('te_body').meta.rig; assert.equal(rt.rr, P.get('wheel_te_rear').meta.r); assert.equal(rt.rf, P.get('wheel_te_front').meta.r);
  const rco = P.get('coach_body').meta.rig; assert.equal(rco.seats.length, 6); assert.equal(rco.rr, P.get('wheel_coach_r').meta.r); assert.ok(rco.pivot[1] > rco.rf, 'the coach rocks from its straps');
  // the engine's motion: the rod keeps its length, the crosshead slides one stroke
  const { engineMotion } = await import('../../src/transport/VehicleKit.js');
  let lo = Infinity, hi = -Infinity;
  for (let a = 0; a < Math.PI * 2; a += 0.1) {
    const m = engineMotion(rt, a); near(Math.hypot(m.cx - m.px, rt.crank[1] - m.py), rt.rod, 1e-6); lo = Math.min(lo, m.cx); hi = Math.max(hi, m.cx);
  }
  near(hi - lo, 2 * rt.rc, 0.01);
  // physics
  const VP = await import('../../src/transport/VehiclePhysics.js');
  const flat = { height: () => 0, surface: () => 'road' };
  const run = (d, secs, input, env = flat) => { for (let i = 0; i < secs * 60; i++) d.step(1 / 60, input, env); return d; };
  const bGeo = { front: rb.fx, rear: rb.rx, track: rb.tz, rf: rb.rf, rr: rb.rr, steer: 'axle', cgX: 0 };
  const cGeo = { front: 0.78, rear: -0.74, track: 0.66, rf: 0.42, rr: 0.42, steer: 'knuckle', cgX: -0.1 };
  const buggy = () => new VP.Dynamics(VP.SPECS.buggy, bGeo, {}, 'buggy').setStats({ speed: 6.2, accel: 1.3, handling: 0.8, comfort: 0.55 });
  const car = (look = {}) => new VP.Dynamics(VP.SPECS.runabout, cGeo, look, 'runabout').setStats({ speed: 9, accel: 1.5, handling: 0.75, comfort: 0.5 });
  let d = run(buggy(), 6, { throttle: 1 });
  near(d.forward, 6.2, 0.4); assert.ok(Math.abs(d.lateral) < 0.01 && Math.abs(d.yaw) < 1e-3, 'straight on the flat');
  run(d, 3, { throttle: 0 }); assert.ok(d.asleep && d.forward === 0, 'the horse stops and stands');
  const down = { height: (x) => -0.1 * x, surface: () => 'road' }, up = { height: (x) => 0.15 * x, surface: () => 'road' };
  d = run(car(), 2, { throttle: 0 }, down); assert.ok(d.asleep && Math.abs(d.x) < 1e-6, 'parked on a hill, she holds');
  const steep = { height: (x) => -0.2 * x, surface: () => 'road' };
  d.vx = 2; d.asleep = false; run(d, 3, { throttle: 0 }, steep); assert.ok(d.forward > 3, 'rolling, she runs away down a steep hill (the engine only holds her back a little)');
  const upB = run(buggy(), 4, { throttle: 1 }, up), flatB = run(buggy(), 4, { throttle: 1 });
  assert.ok(upB.forward < flatB.forward - 1, 'slower up a 15% hill');
  d = run(car(), 3, { throttle: 0 }, up); assert.ok(d.asleep, 'the horse or the brakes hold on the climb');
  // turning left: yaw goes up, the body leans out (right side down), the outside wheels carry the load
  d = run(car(), 6, { throttle: 1 }); run(d, 1.5, { throttle: 1, steer: 1 });
  assert.ok(d.yawRate > 0.3 && d.ay < -2, 'turning left'); assert.ok(d.susp.q > 0.01, 'leans to the outside');
  assert.ok(d.wheels[1].load + d.wheels[3].load > 2 * (d.wheels[0].load + d.wheels[2].load), 'the outside wheels are loaded');
  // braking dips the nose; acceleration squats
  d = run(car(), 6, { throttle: 1 }); assert.ok(d.susp.p >= 0, 'squats under power'); run(d, 0.5, { throttle: -1 }); assert.ok(d.susp.p < 0, 'dives under the brakes');
  // mud: less grip, slower away; wire wheels on pneumatics ride smoother than solid tyres
  const mud = { height: () => 0, surface: () => 'mud' };
  assert.ok(run(car(), 3, { throttle: 1 }, mud).forward < run(car(), 3, { throttle: 1 }).forward, 'mud holds her back');
  assert.ok(VP.tyreFactor('runabout', { wheels: 'wire' }, 'road').bump < VP.tyreFactor('runabout', { wheels: 'wood' }, 'road').bump);
  assert.ok(VP.tyreFactor('engine', { strakes: true }, 'grass').grip > VP.tyreFactor('engine', {}, 'grass').grip, 'strakes bite on grass');
  // a wall: she stops at it with a knock and bounces back a little; a glancing blow turns her along it
  const wall = { type: 'box', position: { x: 14, z: 0 }, size: { x: 2, z: 20 }, rotationY: 0 };
  const envW = { ...flat, probes: [{ a: 1.0, r: 0.7 }, { a: 0, r: 0.7 }, { a: -1.0, r: 0.7 }], contacts: (x, z, r) => { const k = VP.circleContact(wall, x, z, r); return k ? [k] : []; } };
  d = car(); let imp = 0, maxX = 0;
  for (let i = 0; i < 300; i++) { d.step(1 / 60, { throttle: i < 200 ? 1 : 0 }, envW); imp = Math.max(imp, d.impact); maxX = Math.max(maxX, d.x); }
  assert.ok(imp > 3 && maxX < 13 - 0.7 + 0.31, `hit at ${imp.toFixed(1)} m/s, never through`); assert.ok(d.forward < 0.05, 'bounced back');
  d = car(); d.setPose(0, 0, -0.5); for (let i = 0; i < 360; i++) d.step(1 / 60, { throttle: 1 }, envW);
  assert.ok(d.yaw < -1.0 && d.z > 5 && d.x < 13, 'turned along the wall');
  // contacts and the springs
  const c1 = VP.circleContact({ type: 'box', position: { x: 0, z: 0 }, size: { x: 2, z: 2 }, rotationY: 0 }, 1.5, 0, 0.7);
  near(c1.nx, 1, 1e-9); near(c1.depth, 0.2, 1e-9);
  assert.equal(VP.circleContact({ type: 'cylinder', position: { x: 0, z: 0 }, radius: 0.5 }, 3, 0, 1), null);
  const S = new VP.Suspension({ hz: 1.6, zeta: 0.2, travel: 0.06 });
  for (let i = 0; i < 60; i++) S.step(1 / 60, [0.03, 0.03, 0.03, 0.03], 0, 0);
  const peak = S.z; for (let i = 0; i < 600; i++) S.step(1 / 60, [0.03, 0.03, 0.03, 0.03], 0, 0);
  assert.ok(peak > 0.03 && Math.abs(S.z - 0.03) < 0.002, 'overshoots a step, then settles on it');
  // the old builders give way to the kit only when it's loaded
  const src = fs.readFileSync(new URL('../../src/transport/Wagons.js', import.meta.url), 'utf8');
  for (const k of ['buggy', 'runabout', 'engine']) assert.ok(src.includes(`hasKitVehicle('${k}')`), `${k} prefers the kit`);
});
await test('jury (Part 23b): the deliberation tree is whole, and the arguments decide it — acquitted, hung or guilty', async () => {
  const J = await import('../../src/data/jury.js'), fs = await import('node:fs');
  assert.equal(J.JURORS.length, 12); assert.equal(J.JURORS[J.ELI_SEAT].id, 'eli');
  assert.equal(new Set(J.JURORS.map((j) => j.id)).size, 12, 'one chair each');
  for (const p of J.POINTS) {
    assert.equal(p.args.filter((a) => a.good).length, 1, `${p.id}: exactly one right answer`);
    assert.ok(p.flips.length > 0 && p.flips.every((id) => J.BY_ID[id] && !J.BY_ID[id].eli), `${p.id} turns real jurors`);
  }
  // every juror but Eli can be turned by a point or a room event
  const turnable = new Set([...J.POINTS.flatMap((p) => p.flips), 'moss', 'harper', 'stokes', 'cutter']);
  for (const j of J.JURORS) if (!j.eli) assert.ok(turnable.has(j.id), `${j.id} can change his vote`);
  const resolve = (x) => (typeof x === 'function' ? x() : x || null);
  const play = (st, pick) => {
    const tree = J.deliberationTree(st, {});
    for (const r of J.treeRefs(tree)) assert.ok(tree.nodes[r], `dangling ${r}`);
    let id = tree.start, n = 0;
    while (id && n++ < 600) {
      const node = tree.nodes[id]; assert.ok(node, `missing ${id}`); node.onEnter?.();
      assert.ok(String(typeof node.text === 'function' ? node.text() : node.text).length > 0, `${id} says something`);
      const ch = (node.choices || []).filter((c) => !c.condition || c.condition());
      if (ch.length) { const c = ch[pick(id, ch, st)]; assert.ok(c, `a choice at ${id}`); c.action?.(); id = resolve(c.next); } else id = resolve(node.next);
    }
    assert.ok(n < 600, 'the deliberation ends');
    return st;
  };
  const good = (ch) => ch.findIndex((c) => J.POINTS.some((p) => p.args.some((a) => a.good && a.text === c.text)));
  const bad = (ch) => (good(ch) === 0 ? 1 : 0);
  // the whole case argued well: 11-1 becomes 12-0, with the storm, the train, the rant and the hard man in that order
  const st1 = play(J.newDeliberation(), (id, ch) => (id.startsWith('alone') ? 1 : id.startsWith('pt_') ? good(ch) : 0));
  assert.equal(st1.outcome, 'acquitted'); assert.equal(J.tally(st1).ng, 12); assert.ok(st1.done);
  assert.deepEqual([...st1.events], ['storm', 'harper', 'stokes', 'cutter']);
  // three bad arguments and Eli is still alone: the room breaks; holding out hangs the jury, giving in hangs the boy
  const st2 = play(J.newDeliberation(), (id, ch) => (id.startsWith('pt_') ? bad(ch) : id.startsWith('deadlockAlone') ? 1 : 0));
  assert.equal(st2.outcome, 'hung'); assert.equal(st2.patience, 0); assert.equal(J.tally(st2).ng, 1);
  const st3 = play(J.newDeliberation(), (id, ch) => (id.startsWith('pt_') ? bad(ch) : 0));
  assert.equal(st3.outcome, 'guilty'); assert.equal(J.tally(st3).g, 12);
  // keeping your hands in your lap: guilty at the first vote
  const st4 = play(J.newDeliberation(), (id) => (id.startsWith('open') ? 1 : 0));
  assert.equal(st4.outcome, 'guilty'); assert.equal(J.tally(st4).ng, 0);
  // the typesetter wobbles on a bad argument and comes back on the next good one; cruelty to Cutter hangs the jury at 11-1
  const st5 = play(J.newDeliberation(), (id, ch, st) => {
    if (id === 'hub') { const i = ch.findIndex((c) => c.text.startsWith('The boot')); return i >= 0 ? i : 0; }
    if (id.startsWith('pt_watch') && !st.strikes) return bad(ch);
    if (id.startsWith('pt_')) return good(ch);
    return id.startsWith('cutter') ? 2 : 0;
  });
  assert.equal(st5.outcome, 'hung'); assert.equal(J.tally(st5).ng, 11); assert.equal(st5.votes.collier, 'NG'); assert.equal(st5.strikes, 1);
  // the record: rewards, story and docket for every verdict
  for (const o of ['acquitted', 'hung', 'guilty']) { assert.ok(J.REWARDS[o] && J.STORY[o] && J.SUMMARY_DONE[o] && J.VERDICT[o] && J.OUTRO[o]); assert.ok(J.docketLine(o)[1].includes('murder')); }
  assert.ok(J.REWARDS.acquitted.honor > J.REWARDS.hung.honor && J.REWARDS.hung.honor > J.REWARDS.guilty.honor);
  // the summons only moves on when Eli agrees to serve
  const sm = J.summonsTree(15); assert.ok(sm.nodes.c.text.includes('tomorrow'));
  assert.deepEqual(Object.values(sm.nodes).flatMap((n) => [n.result, ...(n.choices || []).map((c) => c.result)]).filter(Boolean).sort(), ['later', 'serve']);
  const src = fs.readFileSync(new URL('../../src/missions/MissionSystem.js', import.meta.url), 'utf8');
  assert.ok(src.includes('...JURY_MISSIONS'), 'the mission is registered');
});
await test('style, props and the Long Rain (Parts 23c-d): ranks climb, the prop kit is whole, washouts sit on their roads, barter pays', async () => {
  const S = await import('../../src/combat/Style.js'), P = await import('../../src/world/PropKit.js'), BK = await import('../../src/town/BuildingKit.js');
  const LR = await import('../../src/world/LongRain.js'), { WORLD } = await import('../../src/data/world.js'), fs = await import('node:fs');
  // the style meter: D to SSS, kills over hits, heads, fresh guns and doing it in style, the same gun over and over earns less
  assert.deepEqual(S.TUNING.ranks.map((r) => r[0]), ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS']);
  assert.equal(S.rankOf(0), -1); assert.equal(S.rankOf(S.TUNING.ranks[0][2]), 0); assert.equal(S.rankOf(S.TUNING.cap), 6);
  const kill = S.scoreOf({ kill: true });
  assert.ok(kill > S.scoreOf({}) && S.scoreOf({ kill: true, head: true }) > kill && S.scoreOf({ kill: true, fresh: true }) > kill && S.scoreOf({ kill: true, stale: true }) < kill);
  assert.ok(S.scoreOf({ kill: true, head: true, multi: true, mounted: true, focus: true, far: true }) > 2 * kill);
  // the prop kit: every piece, two LODs (the far one lighter), only materials the game knows
  const buf = fs.readFileSync(new URL('../../assets/props/props.sdk', import.meta.url));
  const k = BK.parseKit(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  for (const n of ['jury_table', 'jury_chair', 'tin_can', 'sundae', 'sandbag', 'sandbag_wall', 'debris_logs', 'debris_planks', 'washout', 'lumber_stack']) {
    const p = k.pieces.get(n); assert.ok(p, `${n} is in the kit`); assert.equal(p.lods.length, 2, `${n}: two LODs`);
    assert.ok(p.tris[1] < p.tris[0], `${n}: LOD 1 is lighter`);
    for (const L of p.lods) for (const G of L) assert.ok(P.PROP_MATERIALS[G.mat], `${n}: ${G.mat} is a prop material`);
  }
  const chair = k.pieces.get('jury_chair').bounds[0], table = k.pieces.get('jury_table').bounds[0], can = k.pieces.get('tin_can').bounds[0];
  assert.ok(chair[4] > 0.9 && chair[4] < 1.05, 'the chair back stands about a metre'); assert.ok(Math.abs(table[4] - 0.76) < 0.02, 'the table top at 76 cm');
  assert.ok(Math.abs(table[3] - table[0] - 3.7) < 0.05, 'the table is 3.7 m'); assert.ok(Math.abs(can[1] + can[4]) < 0.01, 'the can is centred on its middle');
  P.usePropKit(k.pieces); assert.ok(P.hasProp('sundae'));
  // washouts: three, each on its road and pointing along it
  const sites = LR.siteFrames(); assert.equal(sites.length, 3);
  for (const s of sites) {
    assert.ok(Math.abs(Math.hypot(s.dir[0], s.dir[1]) - 1) < 1e-6, `${s.id}: unit direction`);
    const r = WORLD.roads.find((x) => x.id === s.road), near = Math.min(...r.points.slice(1).map((b, i) => { const a = r.points[i], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((s.x - a[0]) * dx + (s.z - a[1]) * dz) / L2)); return Math.hypot(s.x - a[0] - t * dx, s.z - a[1] - t * dz); }));
    assert.ok(near < 12, `${s.id} sits on ${s.road} (${near.toFixed(1)} m)`);
    assert.ok(Math.hypot(s.x - s.near[0], s.z - s.near[1]) < 30, `${s.id} is near its crossing`);
  }
  // barter: the smallest thing that covers it, or a bundle, never short
  const one = LR.barterBundle({ pocket_watch: 1, tin_harmonica: 3, gold_nugget: 1 }, 3);
  assert.deepEqual(one.items, { tin_harmonica: 1 }, 'a harmonica for a three-dollar purchase, not the nugget');
  const many = LR.barterBundle({ tin_harmonica: 4 }, 10); assert.equal(many.items.tin_harmonica, 3); assert.ok(many.value >= 10 * LR.TUNING.barter.premium);
  assert.equal(LR.barterBundle({ tin_harmonica: 1 }, 50), null, 'not enough goods: no trade');
  assert.equal(LR.barterBundle({ revolver: 1, coins: 5 }, 1), null, 'guns and coins are not barter goods');
  // the hooks are in place: shops barter, the ranch floods, the horse balks, the stage waits
  for (const [f, needle] of [['src/town/Shops.js', 'barterAt'], ['src/ranch/Ranch.js', 'ranchFlooded'], ['src/horse/HorseSystem.js', 'horseAnswer'], ['src/transport/Traffic.js', "get('longrain')?.blocks"]]) assert.ok(fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').includes(needle), `${f} asks the Long Rain`);
});
await test('etiquette (Part 23e): the places with rules, the manners titles and what they do to prices, the hat key', async () => {
  const E = await import('../../src/social/Etiquette.js'), { DEFAULT_KEYBINDS } = await import('../../src/core/Settings.js'), { ACTION_LABELS } = await import('../../src/core/Input.js');
  for (const k of ['church', 'courthouse', 'undertaker', 'school', 'opera', 'hotel', 'house']) assert.ok(E.PLACES[k].hat, `hats off in ${k}`);
  for (const k of ['church', 'courthouse', 'bank', 'doctor', 'hotel', 'saloon']) assert.ok(E.PLACES[k].gun, `guns away in ${k}`);
  assert.ok(!E.PLACES.saloon.hat && !E.PLACES.bank.hat, 'hats stay on in the saloon and the bank');
  assert.equal(E.mannersName(90), 'a gentleman'); assert.equal(E.mannersName(50), 'decent'); assert.equal(E.mannersName(5), 'a brute');
  const sys = new E.default({ events: { on() {} } });
  sys.manners = 80; assert.ok(sys.priceMultiplier() < 1); sys.manners = 50; assert.equal(sys.priceMultiplier(), 1); sys.manners = 10; assert.ok(sys.priceMultiplier() > 1);
  assert.ok(E.TUNING.loss.gun > E.TUNING.loss.hat && E.TUNING.loss.hat > E.TUNING.gain.hatOff, 'a drawn gun costs most');
  assert.deepEqual(DEFAULT_KEYBINDS.hat, ['KeyT']); assert.ok(ACTION_LABELS.hat);
  assert.ok(MODULES.some((m) => m.id === 'etiquette' && m.file === 'social/Etiquette.js'));
});
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
