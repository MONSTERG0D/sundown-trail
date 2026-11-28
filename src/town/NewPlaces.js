import * as THREE from 'three';
import { WORLD } from '../data/world.js';
import { barrel, crate, haystack, wagon, fence, rng } from '../world/props/Builders.js';
import { isBlocked } from '../ai/Navigation.js';
import { boardwalk, lampPost, frame, hash } from './Buildings.js';
import { well, windmill, laundry, firewood, outhouse, waterTower, tent } from './Outposts.js';

/**
 * Places added in Part 18, built through the town system (so they get doors, lamps, interiors, shopkeepers, zones and
 * a walking graph like Copperbell):
 *  - Ironhorn Junction, the railroad town west of the depot: Depot Street with the Railroad Hotel, the Grey Wolf
 *    saloon, Mehtab & Co. Mercantile, the telegraph and land office, a livery, a smithy, a boarding house and homes,
 *    plus the stock pens, a section house and the track gang's stacks of ties and rails;
 *  - Copper Gulch Mine in the Blackstone hills: a timber headframe over the shaft, an adit with ore carts on a tramway,
 *    an ore bin and chute, the stamp mill (smoking), the assay office, a bunkhouse, a powder magazine, tailings heaps;
 *  - three homesteads (McCall, Ortega, Voss): a house, a barn, a windmill and well, fenced fields in rows, haystacks,
 *    a chicken coop, woodpiles, a laundry line, an outhouse.
 */
const V = (x, z) => new THREE.Vector3(x, 0, z);
const L = WORLD.locations;
const dirOf = (info) => new THREE.Vector3(Math.sin(info.spec.yaw), 0, Math.cos(info.spec.yaw));

export const IRONHORN = [
  { id: 'ih_saloon', kind: 'saloon', at: 13, side: -1, w: 13, d: 15, stories: 2, interior: true, paint: 'grey', sign: 'greywolf', falseFront: true, balcony: true, hitch: true, trough: true, chimney: true, door: { x: 0, w: 1.6, batwing: true }, shop: 'ih_saloon' },
  { id: 'ih_general', kind: 'general', at: 28, side: -1, w: 11, d: 13, interior: true, paint: 'paintGreen', sign: 'mercantile', falseFront: true, awning: true, hitch: true, chimney: true, shop: 'ih_general' },
  { id: 'ih_hotel', kind: 'hotel', at: 37, side: 1, w: 12, d: 13, stories: 2, interior: true, paint: 'paintWhite', sign: 'railhotel', falseFront: true, balcony: true, chimney: true, shop: 'ih_hotel' },
  { id: 'ih_telegraph', kind: 'post', at: 51, side: 1, w: 9, d: 9, interior: true, paint: 'paintOchre', sign: 'telegraph', falseFront: true, board: true, shop: 'ih_telegraph' },
  { id: 'ih_stable', kind: 'stable', at: 44, side: -1, w: 12, d: 12, sign: 'stable', shop: 'ih_stable', corral: true, counterOut: true },
  { id: 'ih_smithy', kind: 'blacksmith', at: 59, side: -1, w: 10, d: 8, sign: 'blacksmith' },
  { id: 'ih_boarding', kind: 'house', at: 63, side: 1, w: 9, d: 9, stories: 2, interior: true, paint: 'paintRed', sign: 'boarding', roof: 'gableSide', chimney: true },
  { id: 'ih_house1', kind: 'house', at: 72, side: -1, w: 7, d: 8, interior: true, paint: 'paintBlue', roof: 'gableSide', chimney: true },
  { id: 'ih_house2', kind: 'house', at: 74, side: 1, w: 7, d: 7, interior: true, paint: 'paintWhite', roof: 'gableSide', chimney: true },
  { id: 'ih_house3', kind: 'house', at: 32, side: 1, back: 18, w: 7, d: 8, interior: true, paint: 'paintOchre', roof: 'gableSide', chimney: true, porch: false },
  { id: 'ih_house4', kind: 'house', at: 24, side: -1, back: 19, w: 7, d: 7, interior: true, paint: 'paintGreen', roof: 'gableSide', chimney: true, porch: false },
  // Added in Part 21: the engine works, where steam is built and mended (Part 22 builds the motor car here)
  { id: 'ih_engine', kind: 'engine', at: 50, side: 1, search: true, avoid: [[102, 452, 16]], w: 14, d: 14, interior: true, paint: 'brick', sign: 'engineworks', roof: 'gableSide', chimney: true, shop: 'ih_engine', door: { x: 0, w: 3.4 }, windows: 2 },
];

/** Ironhorn Junction: Depot Street runs west from the tracks, the Copperbell road meets it from the north. */
export function buildIronhorn(ts) {
  const T = ts.terrain, g = ts.game, S = { street: 9, boardwalk: 2.6, lampEvery: 15, lampDist: 10.4 };
  const C = V(L.ironhornJunction.x, L.ironhornJunction.z), t = ts._town('ironhorn', 'Ironhorn Junction', C, 95);
  const O = V(147, 421), u = V(-1, 0.02).normalize(), n = V(-u.z, u.x); // street origin by the depot crossing, west along it; n = north
  t.axis = u; t.normal = n;
  const ext = ts._area(t, 'exterior'), inn = ts._area(t, 'interiors'), R = rng(hash('ironhorn'));
  const placed = [];
  for (const lot of IRONHORN) {
    let ok = null;
    const tries = [];
    for (const shift of [0, 3, -3, 6, -6, 9, -9]) for (const back of [lot.back || 0, (lot.back || 0) + 4]) tries.push({ at: lot.at + shift, side: lot.side, back });
    if (lot.search) { // Part 21: big lots look along the whole street (and behind it) for room on the pad, nearest first
      const more = [];
      for (let back = 0; back <= 24; back += 4) for (let at = -6; at <= 72; at += 2) for (const side of [-1, 1]) more.push({ at, side, back, cost: Math.abs(at - lot.at) + back * 1.5 + (side !== lot.side ? 6 : 0) });
      tries.push(...more.sort((a, b) => a.cost - b.cost));
    }
    for (const tr of tries) {
      const dist = S.street + S.boardwalk + lot.d / 2 + tr.back;
      const x = O.x + u.x * tr.at + n.x * tr.side * dist, z = O.z + u.z * tr.at + n.z * tr.side * dist, yaw = Math.atan2(-n.x * tr.side, -n.z * tr.side);
      if ((lot.avoid || []).some(([ax, az, r]) => Math.hypot(x - ax, z - az) < r)) continue; // room kept for something built later
      if (ts._clear(t, x, z, yaw, lot.w, lot.d)) { ok = { x, z, yaw, at: tr.at, side: tr.side, back: tr.back }; break; }
    }
    if (!ok) { ts.stats.skipped.push(`${lot.id} (${ts._why})`); continue; }
    const info = ts._place(t, ext.B, { ...lot, x: ok.x, z: ok.z, yaw: ok.yaw, side: ok.side, back: ok.back || lot.back });
    info.at = ok.at; info.side = ok.side; placed.push(info);
    if (lot.interior) ts._furnish(t, inn.B, info, lot.kind);
    if (lot.board) ts._board(t, ext.B, info);
    if (lot.counterOut) ts._counterOut(t, ext.B, info);
    if (lot.corral) ts._corral(t, ext.B, info, u, n, ok.side, R);
    if (lot.kind === 'house') t.spots.homes.push({ pos: info.front.clone().addScaledVector(dirOf(info), 1.5 + (lot.porch === false ? 0 : 2.6)), yaw: info.spec.yaw + Math.PI });
  }
  // boardwalks between porches, street lamps, clutter
  for (const side of [-1, 1]) {
    const row = placed.filter((b) => b.side === side && !b.spec.back && ['stable', 'blacksmith'].indexOf(b.kind) < 0).sort((a, b) => a.at - b.at);
    for (let i = 0; i < row.length - 1; i++) {
      const a0 = row[i].at + row[i].spec.w / 2 + 0.2, a1 = row[i + 1].at - row[i + 1].spec.w / 2 - 0.2;
      if (a1 - a0 < 0.5 || a1 - a0 > 12) continue;
      const mid = (a0 + a1) / 2, dist = S.street + S.boardwalk / 2;
      boardwalk(ext.B, O.x + u.x * mid + n.x * side * dist, t.y, O.z + u.z * mid + n.z * side * dist, Math.atan2(-n.x * side, -n.z * side), a1 - a0);
    }
  }
  for (let at = 6; at <= 80; at += S.lampEvery) for (const side of [-1, 1]) {
    const lat = at + (side > 0 ? S.lampEvery / 2 : 0), x = O.x + u.x * lat + n.x * side * S.lampDist, z = O.z + u.z * lat + n.z * side * S.lampDist;
    if (T.getRoadInfo?.(x, z)?.distance < 3.2 || isBlocked(g.physics, x, z, 0.3) || ts._inFootprint(t, x, z, 0.3)) continue;
    ts.lamps.push({ pos: lampPost(ext.B, x, t.y, z), town: t, interior: false, post: true });
  }
  for (let k = 0; k < 18; k++) {
    const at = 4 + R() * 76, side = R() < 0.5 ? -1 : 1, dist = S.street + 0.5 + R() * 0.8;
    const x = O.x + u.x * at + n.x * side * dist, z = O.z + u.z * at + n.z * side * dist;
    if (T.getRoadInfo?.(x, z)?.distance < 3.4 || isBlocked(g.physics, x, z, 0.6) || ts._inFootprint(t, x, z, 0.4)) continue;
    const r = R(); if (r < 0.45) barrel(ext.B, T, x, z, R); else if (r < 0.85) crate(ext.B, T, x, z, R, 1 + Math.floor(R() * 2)); else haystack(ext.B, T, x + n.x * side * 3, z + n.z * side * 3, R);
  }
  // the railroad's side of town: stock pens, a section house, ties and rails stacked for the track gang, a handcar
  railYard(ts, t, ext.B, R, inn.B);
  for (let at = 2; at <= 80; at += 8) t.spots.street.push(O.clone().addScaledVector(u, at).setY(t.y));
  t.spots.well = O.clone().addScaledVector(u, 20).addScaledVector(n, -4).setY(t.y);
  t.spots.platform = V(165, 405).setY(t.y + 0.95);
  t.exterior = ext.done(); t.interiors = inn.done();
  return t;
}

function railYard(ts, t, B, R, innB) {
  const T = ts.terrain, g = ts.game;
  const free = (x, z, r = 1.5) => !(T.getRoadInfo?.(x, z)?.distance < r + 3.2) && !isBlocked(g.physics, x, z, r) && !ts._inFootprint(t, x, z, r) && !T.isWater?.(x, z);
  // stock pens south-east of the street, between the town and the junction
  const pc = V(128, 452);
  if (free(pc.x, pc.z, 6)) {
    const P = [[-9, -6], [9, -6], [9, 6], [-9, 6], [-9, -6]];
    for (let k = 1; k < P.length; k++) fence(B, T, pc.x + P[k - 1][0], pc.z + P[k - 1][1], pc.x + P[k][0], pc.z + P[k][1], R);
    fence(B, T, pc.x, pc.z - 6, pc.x, pc.z + 6, R);
    const F = frame(B, pc.x + 11, T.getHeightAt(pc.x + 11, pc.z), pc.z, 0); // a loading chute up toward the track
    F.box('wood', 4, 0.1, 1.2, 0, 0.6, 0, { rz: 0.25 }); for (const s of [-1, 1]) F.box('wood', 4, 1.1, 0.06, 0, 1.1, s * 0.6, { rz: 0.25 });
    t.spots.pens = pc.clone();
  }
  // stacked ties and rails, a handcar on blocks, a coal heap, a tool shed
  for (const [x, z] of [[140, 392], [140, 386], [137, 448]]) {
    if (!free(x, z, 2)) continue;
    const y = T.getHeightAt(x, z), F = frame(B, x, y, z, Math.PI / 2 + (R() - 0.5) * 0.1);
    for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) F.box('grey', 2.6, 0.16, 0.22, 0, 0.08 + k * 0.17, -0.8 + i * 0.32 + (k % 2) * 0.12);
    F.col(2.6, 0.7, 2.2, 0, 0.35, 0, { tag: 'ties' });
  }
  if (free(136, 380, 2)) { const y = T.getHeightAt(136, 380), F = frame(B, 136, y, 380, Math.PI / 2); for (let i = 0; i < 12; i++) F.box('iron', 9, 0.12, 0.09, 0, 0.3 + Math.floor(i / 4) * 0.13, -0.4 + (i % 4) * 0.27); F.box('wood', 0.3, 0.25, 1.4, -3.5, 0.12, 0); F.box('wood', 0.3, 0.25, 1.4, 3.5, 0.12, 0); F.col(9, 0.7, 1.3, 0, 0.35, 0, { tag: 'rails' }); }
  if (free(133, 395, 2)) { const y = T.getHeightAt(133, 395), F = frame(B, 133, y, 395, 0.3); F.box('wood', 2.2, 0.1, 1.5, 0, 0.75, 0); for (const s of [-1, 1]) for (const e of [-1, 1]) F.cyl('iron', 0.3, 0.3, 0.06, e * 0.7, 0.4, s * 0.74, { rx: Math.PI / 2 }, 10); F.box('iron', 0.1, 0.7, 0.1, 0, 1.1, 0); F.box('wood', 1.6, 0.08, 0.08, 0, 1.45, 0, { rz: 0.3 }); F.col(2.2, 1.2, 1.6, 0, 0.6, 0); }
  // the section house where the track gang lives
  const sx = 102, sz = 452;
  if (ts._clear(t, sx, sz, Math.PI, 9, 6, 1.5)) {
    const info = ts._place(t, B, { id: 'ih_section', kind: 'house', x: sx, z: sz, yaw: Math.PI, w: 9, d: 6, paint: 'barn', roof: 'gableSide', chimney: true, porch: false, interior: true });
    if (innB) ts._furnish(t, innB, info, 'house'); // Part 21: the gang's bunks and stove, open to callers
    t.spots.homes.push({ pos: info.front.clone().addScaledVector(dirOf(info), 1.5), yaw: Math.PI * 2 });
  }
}

/** Copper Gulch Mine: headframe, adit and tramway, ore bin, stamp mill, assay office, bunkhouse, powder magazine. */
export function buildMine(ts) {
  const T = ts.terrain, g = ts.game, C = V(L.copperGulchMine.x, L.copperGulchMine.z), t = ts._town('mine', 'Copper Gulch Mine', C, 70);
  const ext = ts._area(t, 'exterior'), inn = ts._area(t, 'interiors'), R = rng(hash('mine')), PI = Math.PI;
  const decor = (x, z, r, build) => ({ type: 'decor', x, z, r, build });
  const smoke = (p) => (t.chimneys || (t.chimneys = [])).push({ pos: p, forge: false });
  const plan = [
    { type: 'frame', x: -14, z: -14, yaw: PI / 4, w: 9, d: 8, spec: { id: 'mine_assay', kind: 'office', w: 9, d: 8, paint: 'paintOchre', sign: 'assay', falseFront: true, chimney: true, interior: true, shop: 'mine_assay', hitch: true } },
    { type: 'frame', x: 16, z: -12, yaw: -PI / 3, w: 13, d: 7, spec: { id: 'mine_bunk', kind: 'bunkhouse', w: 13, d: 7, paint: 'grey', roof: 'gableSide', sign: 'bunkhouse', chimney: true, home: true, interior: true } },
    { type: 'frame', x: 2, z: 20, yaw: PI, w: 15, d: 11, porch: 0.5, spec: { id: 'mine_mill', kind: 'sawmill', w: 15, d: 11, sign: 'mining' } },
    decor(-6, 2, 4, (B, x, y, z, yaw) => headframe(B, x, y, z, yaw, t)),
    decor(22, 12, 3, (B, x, y, z, yaw) => adit(B, T, x, z, yaw + 0.8, t, R)),
    decor(12, 4, 2.5, (B, x, y, z, yaw) => oreBin(B, x, y, z, yaw + 0.3)),
    decor(-22, 8, 2, (B, x, y, z, yaw) => magazine(B, x, y, z, yaw - 0.5)),
    decor(-18, 22, 3, (B, x, y, z) => tailings(B, x, y, z, 5, R)),
    decor(-28, 14, 3, (B, x, y, z) => tailings(B, x, y, z, 4, R)),
    decor(26, -2, 2, (B, x, y, z, yaw) => waterTower(B, x, y, z, yaw)),
    decor(8, -20, 2.2, (B, x, y, z, yaw) => smoke(tent(B, x, y, z, yaw))),
    decor(-2, -22, 1.2, (B, x, y, z, yaw) => firewood(B, x, y, z, yaw, 3)),
    decor(30, -14, 0.9, (B, x, y, z, yaw) => outhouse(B, x, y, z, yaw + PI)),
    decor(-8, -6, 0.6, (B, x, y, z) => { barrel(B, T, x, z, R); barrel(B, T, x + 0.8, z + 0.3, R, true); crate(B, T, x + 0.4, z - 1, R, 2); }),
    decor(6, -8, 0.6, (B, x, y, z) => { crate(B, T, x, z, R, 3); crate(B, T, x + 1.1, z, R, 1); }),
    decor(-12, -26, 3, (B, x, y, z, yaw) => wagon(B, T, x, z, yaw + 1.2, R)),
  ];
  const placed = ts._layout(t, ext.B, plan, inn.B);
  const mill = placed.find((b) => b.id === 'mine_mill');
  if (mill) { // the stamps: a row of iron stems on a cam shaft, a smokestack for the boiler
    const F = mill.local;
    for (let i = 0; i < 5; i++) { F.box('iron', 0.22, 2.6, 0.22, -3 + i * 0.9, 2.1, -1); F.box('iron', 0.4, 0.4, 0.4, -3 + i * 0.9, 0.9, -1); }
    F.box('wood', 6, 0.4, 0.4, -1.2, 3.6, -1); F.box('wood', 6.5, 0.8, 1.6, -1.2, 0.4, -1);
    F.cyl('iron', 0.35, 0.3, 9, 5.5, 0, -3.5, {}, 10); smoke(F.world(5.5, 9.2, -3.5));
    t.spots.mill = F.world(-1, 0, 2);
  }
  for (let k = 0; k < 8; k++) t.spots.street.push(C.clone().add(V(Math.cos(k * 0.785) * 10, Math.sin(k * 0.785) * 10)).setY(t.y));
  t.spots.well = C.clone();
  t.exterior = ext.done(); t.interiors = inn.done();
  void g;
  return t;
}

function headframe(B, x, y, z, yaw, t) {
  const F = frame(B, x, y, z, yaw), H = 13;
  // the shaft collar and four raking legs, back braces, the sheave wheel at the top
  F.box('wood', 3.6, 0.4, 3.6, 0, 0.2, 0); F.box('rock', 2.4, 0.1, 2.4, 0, 0.42, 0);
  for (const [a, b] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) F.box('grey', 0.32, H, 0.32, a * 0.85, H / 2, b * 0.85, { rx: -b * 0.04, rz: a * 0.04 });
  for (let h = 2.5; h < H; h += 3) { F.box('grey', 2.8, 0.18, 0.18, 0, h, 1.36 - h * 0.012); F.box('grey', 2.8, 0.18, 0.18, 0, h, -1.36 + h * 0.012); F.box('grey', 0.18, 0.18, 2.8, 1.36 - h * 0.012, h, 0); F.box('grey', 0.18, 0.18, 2.8, -1.36 + h * 0.012, h, 0); }
  for (const s of [-1, 1]) F.box('grey', 0.3, H * 1.05, 0.3, s * 1.1, H * 0.48, -5.2, { rx: -0.42 });
  F.box('wood', 2.6, 0.4, 2.6, 0, H, 0);
  F.cyl('iron', 1.1, 1.1, 0.14, 0, H + 1.1, -0.07, { rx: Math.PI / 2 }, 20); F.cyl('iron', 0.15, 0.15, 0.8, 0, H + 1.1, -0.4, { rx: Math.PI / 2 }, 8);
  F.box('rope', 0.05, H + 0.6, 0.05, 0, H / 2 + 0.6, 0.9); // the hoist cable down the shaft
  F.box('iron', 1.4, 1.6, 1.4, 0, 2.2, 0.9); // the cage
  F.col(3.6, 2, 3.6, 0, 1, 0, { tag: 'headframe' });
  // the hoist house behind, with its own little stack
  F.box('barn', 4, 3, 4, 0, 1.5, -8); F.box('wood', 4.4, 0.12, 4.4, 0, 3.05, -8); F.col(4, 3, 4, 0, 1.5, -8);
  F.cyl('iron', 0.18, 0.16, 4, 1.2, 3, -9, {}, 8);
  (t.chimneys || (t.chimneys = [])).push({ pos: F.world(1.2, 7.1, -9), forge: false });
  t.spots.shaft = F.world(0, 0, 2.6);
}
function adit(B, T, x, z, yaw, t, R) {
  const y = T.getHeightAt(x, z), F = frame(B, x, y, z, yaw);
  // a timbered portal set into a spoil bank, with a narrow-gauge tramway running out of it
  const g = new THREE.SphereGeometry(6, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1.4, 0.75, 1.2); F.geo('rock', g, 0, -0.4, -6);
  F.box('wood', 0.35, 2.6, 0.35, -1.1, 1.3, 0); F.box('wood', 0.35, 2.6, 0.35, 1.1, 1.3, 0); F.box('wood', 3, 0.4, 0.45, 0, 2.7, 0);
  F.box('iron', 1.9, 2.3, 0.1, 0, 1.15, -0.2);
  for (const s of [-0.35, 0.35]) F.box('iron', 0.05, 0.05, 16, s, 0.06, 8);
  for (let k = 0; k < 26; k++) F.box('grey', 1.0, 0.06, 0.16, 0, 0.03, 0.4 + k * 0.6);
  for (let i = 0; i < 2; i++) { // ore carts on the tramway
    const cz = 4 + i * 4.5; F.box('iron', 0.9, 0.55, 1.3, 0, 0.55, cz); F.box('rock', 0.8, 0.12, 1.2, 0, 0.85, cz);
    for (const s of [-0.38, 0.38]) for (const e of [-0.45, 0.45]) F.cyl('iron', 0.16, 0.16, 0.06, s, 0.16, cz + e, { rz: Math.PI / 2 }, 8);
    F.col(0.9, 1, 1.3, 0, 0.5, cz);
  }
  F.col(3, 2.8, 0.6, 0, 1.4, 0);
  t.spots.adit = F.world(0, 0, 2); t.spots.carts = F.world(0, 0, 9);
  void R;
}
function oreBin(B, x, y, z, yaw) {
  const F = frame(B, x, y, z, yaw);
  for (const [a, b] of [[-1.4, -1.2], [1.4, -1.2], [-1.4, 1.2], [1.4, 1.2]]) F.box('grey', 0.28, 3.2, 0.28, a, 1.6, b);
  F.box('barn', 3.2, 2.2, 2.8, 0, 4.2, 0); F.box('wood', 3.5, 0.12, 3.1, 0, 5.4, 0, { rx: 0.08 });
  F.box('wood', 0.9, 0.1, 2.0, 0, 2.7, 2.0, { rx: 0.6 }); // the chute
  F.box('rock', 2.8, 0.4, 2.4, 0, 5.1, 0);
  F.col(3.2, 5.4, 2.8, 0, 2.7, 0);
}
function magazine(B, x, y, z, yaw) {
  const F = frame(B, x, y, z, yaw);
  F.solid('stone', 3.4, 2.2, 3, 0, 1.1, 0); F.box('iron', 1, 1.8, 0.06, 0, 0.9, 1.52); F.box('wood', 3.8, 0.12, 3.4, 0, 2.3, 0, { rx: 0.06 });
  F.box('paintRed', 0.8, 0.5, 0.03, 0, 1.95, 1.53);
}
function tailings(B, x, y, z, r, R) {
  const F = frame(B, x, y, z, R() * 6);
  const g = new THREE.ConeGeometry(r, r * 0.6, 12, 1, true); F.geo('rock', g, 0, r * 0.3 - 0.05, 0);
  const g2 = new THREE.ConeGeometry(r * 0.6, r * 0.4, 10, 1, true); F.geo('sawdust', g2, r * 0.4, r * 0.2 - 0.05, r * 0.3);
}

/** A homestead: a house facing the trail, a barn, windmill and well, fenced crop fields, haystacks, a coop. */
export function buildHomestead(ts, id, name, opts = {}) {
  const T = ts.terrain, C = V(L[id].x, L[id].z), t = ts._town(id, name, C, 50);
  const ext = ts._area(t, 'exterior'), R = rng(hash(id)), PI = Math.PI;
  const decor = (x, z, r, build) => ({ type: 'decor', x, z, r, build });
  const plan = [
    { type: 'frame', x: 0, z: -9, yaw: 0, w: 8, d: 7, spec: { id: `${id}_house`, kind: 'house', w: 8, d: 7, paint: opts.paint || 'paintWhite', roof: 'gableSide', chimney: true, home: true, interior: true } },
    { type: 'frame', x: 14, z: 4, yaw: -PI / 2, w: 11, d: 12, porch: 1, spec: { id: `${id}_barn`, kind: 'stable', w: 11, d: 12 } },
    decor(-9, 4, 1.4, (B, x, y, z, yaw) => { well(B, x, y, z, yaw); t.spots.well = V(x, z).setY(y); }),
    decor(-12, -6, 2, (B, x, y, z, yaw) => { (ts.fans || (ts.fans = [])).push(ts.group.add(windmill(B, x, y, z, yaw + 0.6, ts.kit)).children.at(-1)); }),
    decor(4, 14, 1.8, (B, x, y, z, yaw) => coop(B, x, y, z, yaw)),
    decor(-6, -16, 0.5, (B, x, y, z, yaw) => laundry(B, x, y, z, x + Math.cos(yaw) * 5, z - Math.sin(yaw) * 5)),
    decor(8, -14, 1.2, (B, x, y, z, yaw) => firewood(B, x, y, z, yaw, 3)),
    decor(-14, 12, 0.9, (B, x, y, z, yaw) => outhouse(B, x, y, z, yaw)),
    decor(20, 16, 1.6, (B, x, y, z) => haystack(B, T, x, z, R)), decor(23, 13, 1.6, (B, x, y, z) => haystack(B, T, x, z, R)),
    decor(-3, 6, 3, (B, x, y, z, yaw) => wagon(B, T, x, z, yaw + 0.8, R)),
  ];
  ts._layout(t, ext.B, plan, null);
  // fields: two fenced plots of crops in rows beside the yard
  for (const [fx, fz, w, d, crop] of [[-26, 8, 18, 14, opts.crop || 'corn'], [6, 32, 22, 12, opts.crop2 || 'wheat']]) {
    const p = ts._plazaPt(C, fx * (t.plaza?.mirror || 1), fz, t.plaza?.th || 0);
    field(ts, t, ext.B, p.x, p.z, (t.plaza?.th || 0), w, d, crop, R);
  }
  for (let k = 0; k < 6; k++) t.spots.street.push(C.clone().add(V(Math.cos(k) * 7, Math.sin(k) * 7)).setY(t.y));
  t.exterior = ext.done();
  return t;
}
function coop(B, x, y, z, yaw) {
  const F = frame(B, x, y, z, yaw);
  F.solid('barn', 2.4, 1.5, 1.8, 0, 0.75, 0); F.box('wood', 2.7, 0.08, 2.1, 0, 1.6, 0, { rx: 0.15 });
  for (let i = 0; i < 4; i++) F.box('wood', 0.05, 0.9, 0.05, -2 + i * 0.6, 0.45, 2.2);
  F.box('wood', 2, 0.04, 0.04, -1.1, 0.85, 2.2); F.box('wood', 0.2, 0.08, 1, -0.9, 0.3, 1.3, { rx: 0.4 });
}
function field(ts, t, B, x, z, yaw, w, d, crop, R) {
  const T = ts.terrain, g = ts.game, F = frame(B, x, T.getHeightAt(x, z), z, yaw);
  const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => F.world(a, 0, b));
  if (corners.some((p) => T.isWater?.(p.x, p.z) || T.getRoadInfo?.(p.x, p.z)?.distance < 4 || isBlocked(g.physics, p.x, p.z, 0.5) || ts._inFootprint(t, p.x, p.z, 1))) return;
  for (let k = 0; k < 4; k++) { const a = corners[k], b = corners[(k + 1) % 4]; if (k === 3) { const m = a.clone().lerp(b, 0.4); fence(B, T, a.x, a.z, m.x, m.z, R); } else fence(B, T, a.x, a.z, b.x, b.z, R); }
  // crop rows: low boxes of greenery (corn taller, wheat golden, vegetables in rows)
  const key = crop === 'wheat' ? 'hay' : 'barkOak', rows = Math.floor(d / 1.2);
  for (let r = 0; r < rows; r++) {
    const lz = -d / 2 + 0.8 + r * 1.2;
    for (let lx = -w / 2 + 0.8; lx < w / 2 - 0.8; lx += crop === 'corn' ? 0.9 : 2.4) {
      const p = F.world(lx, 0, lz), y = T.getHeightAt(p.x, p.z);
      if (crop === 'corn') { const h = 1.3 + R() * 0.6; B.box('pine', 0.45, h, 0.45, { x: p.x, y: y + h / 2, z: p.z, ry: R() * 3 }); }
      else B.box(key, 2.2, 0.55 + R() * 0.15, 0.6, { x: p.x, y: y + 0.28, z: p.z, ry: yaw });
    }
  }
  t.spots.field = F.world(0, 0, 0).setY(t.y);
}
