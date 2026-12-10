import * as THREE from 'three';
import { lantern } from './Buildings.js';

/**
 * Interiors (Part 9, GAME_BIBLE scope: saloon, general store, gunsmith, sheriff's office, hotel; Part 20 adds the
 * tailor and the barber). Each furnishes the
 * inside box of a building in its local frame (front/door at +Z) and returns anchors the town turns into
 * interactions and NPC spots:
 *   counter (where Eli stands to trade) + keeper (where the shopkeeper stands, and the yaw he faces),
 *   seats (chairs NPCs can sit on at night), lamps (interior lanterns), and extras per kind:
 *   saloon: piano (the diegetic music spot, Part 12), dust (light-shaft motes); sheriff: desk, cells, board;
 *   hotel: bath, bed. Reverb and music zones come from the interior box (TownSystem.zoneAt).
 * Facing (fixed in Part 23): a person, keeper or chair with yaw a faces (−sin a, −cos a), so local yaw 0 looks at the
 * back wall (−z) and π at the door. chair(…, ry) and its seat share ry; a bench(…, ry)'s sitter faces ry + π.
 */
export const TUNING = { counterH: 1.05, shelfH: 2.3 };
/** Floor height of the building being furnished (frame buildings 0.3, adobe 0.15). */
let FY = 0.3;

const yawToward = (L, from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));

/** A chair facing local direction `ry`. */
function chair(L, x, z, ry = 0) {
  const y = FY;
  L.box('wood', 0.45, 0.05, 0.45, x, y + 0.45, z, { ry });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) L.box('wood', 0.04, 0.45, 0.04, x + Math.cos(ry) * sx * 0.19 + Math.sin(ry) * sz * 0.19, y + 0.22, z - Math.sin(ry) * sx * 0.19 + Math.cos(ry) * sz * 0.19, { ry });
  L.box('wood', 0.45, 0.5, 0.04, x - Math.sin(ry) * -0.21, y + 0.72, z - Math.cos(ry) * -0.21, { ry });
}
function table(L, x, z, r = 0.6, felt = false) {
  const y = FY;
  L.cyl(felt ? 'felt' : 'wood', r, r, 0.05, x, y + 0.75, z, {}, 14);
  L.cyl('trim', 0.06, 0.06, 0.75, x, y, z, {}, 6); L.cyl('trim', 0.3, 0.3, 0.04, x, y, z, {}, 8);
  L.col(r * 1.6, 0.8, r * 1.6, x, y + 0.4, z, { tag: 'table' });
}
/** A long counter along local x from x0 to x1 at z, the customer side at +z. */
function counter(L, x0, x1, z, depth = 0.6) {
  const len = x1 - x0, cx = (x0 + x1) / 2, y = FY;
  L.box('trim', len, TUNING.counterH, depth, cx, y + TUNING.counterH / 2, z);
  L.box('wood', len + 0.1, 0.06, depth + 0.12, cx, y + TUNING.counterH + 0.03, z);
  L.col(len, TUNING.counterH + 0.1, depth, cx, y + TUNING.counterH / 2, z, { tag: 'counter' });
}
/** Shelving against a wall: a dark frame with a strip of goods. */
function shelves(L, cx, z, len, h = TUNING.shelfH, ry = 0) {
  L.box('trim', len, h, 0.4, cx, FY + h / 2, z, { ry });
  L.box('goods', len - 0.2, h - 0.3, 0.02, cx + Math.sin(ry) * 0.21, FY + h / 2, z + Math.cos(ry) * 0.21, { ry });
}

/** Part 21 pieces: a bed (the head against the back), a cast-iron stove, a bench, a chest of drawers, a bookcase. */
function bed(L, x, z, w = 1.4) { const y = FY; L.box('wood', w, 0.35, 2.0, x, y + 0.18, z); L.box('cloth', w - 0.1, 0.16, 1.85, x, y + 0.44, z + 0.05); L.box('paintWhite', w - 0.2, 0.1, 0.45, x, y + 0.56, z - 0.72); L.box('wood', w, 1.0, 0.08, x, y + 0.5, z - 1.0); L.col(w, 0.6, 2.0, x, y + 0.3, z, { tag: 'bed' }); }
function stove(L, x, z) { const y = FY; L.solid('iron', 0.75, 0.8, 0.6, x, y + 0.4, z, { surface: 'metal' }); L.cyl('iron', 0.07, 0.07, 2.4, x, y + 0.8, z - 0.15, {}, 6); L.box('iron', 0.3, 0.05, 0.3, x - 0.15, y + 0.83, z + 0.1); }
function bench(L, x, z, len, ry = 0) { const y = FY; L.box('wood', len, 0.06, 0.38, x, y + 0.45, z, { ry }); L.box('trim', len - 0.2, 0.42, 0.06, x, y + 0.21, z, { ry }); L.box('wood', len, 0.5, 0.05, x - Math.sin(ry) * 0.2, y + 0.75, z - Math.cos(ry) * 0.2, { ry }); L.col(len, 0.9, 0.45, x, y + 0.45, z, { ry }); }
function drawers(L, x, z, ry = 0) { const y = FY; L.box('wood', 1.0, 1.0, 0.5, x, y + 0.5, z, { ry }); for (let i = 0; i < 3; i++) L.box('trim', 0.9, 0.24, 0.02, x + Math.sin(ry) * 0.26, y + 0.2 + i * 0.3, z + Math.cos(ry) * 0.26, { ry }); L.col(1.0, 1.0, 0.5, x, y + 0.5, z, { ry }); }
function books(L, x, z, len = 1.6, ry = 0) { shelves(L, x, z, len, 2.1, ry); }

export function furnish(B, info, kind) {
  FY = info.inside.y ?? 0.3;
  const L = info.local, I = info.inside, hw = I.w / 2, hd = I.d / 2, y = FY;
  const a = { counter: null, keeper: null, keeperYaw: 0, seats: [], lamps: [], extra: {}, activities: [] };
  // Part 21: things to do inside (see town/Activities.js): { pos, kind, yaw? }
  const act = (kind2, x, z, more = {}) => a.activities.push({ ...more, pos: L.world(x, y, z), kind: kind2, yaw: more.yaw != null ? L.yaw + more.yaw : undefined, building: info.id, home: kind === 'house' });
  const seat = (x, z, ry, sit = true) => { a.seats.push({ pos: W(x, z), yaw: L.yaw + ry }); if (sit) act('sit', x, z, { yaw: ry }); };
  const W = (x, z, h = 0) => L.world(x, y + h, z);
  const hang = (x, z) => { const ly = I.h + y - 0.65; lantern(L, x, ly, z); L.box('iron', 0.02, 0.4, 0.02, x, ly + 0.5, z); a.lamps.push(L.world(x, ly, z)); };
  L.box('cloth', Math.min(4, I.w * 0.4), 0.01, Math.min(3, I.d * 0.25), 0, y + 0.018, hd - 2.2); // a rug by the door (on the Part 21 floorboards)

  if (kind === 'saloon') {
    // the bar down the left side, bottles on the back shelf, a mirror-ish dark panel
    const bx = -hw + 2.3;
    L.box('trim', 0.6, 1.05, I.d - 6, bx, y + 0.52, -1.5); L.box('wood', 0.75, 0.06, I.d - 5.9, bx, y + 1.08, -1.5);
    L.col(0.6, 1.1, I.d - 6, bx, y + 0.55, -1.5, { tag: 'counter' });
    L.box('trim', 0.4, 2.4, I.d - 6, -hw + 0.25, y + 1.2, -1.5);
    for (let i = 0; i < 18; i++) { const z = -1.5 - (I.d - 6) / 2 + 0.4 + i * (I.d - 6.8) / 17; L.cyl('bottle', 0.04, 0.035, 0.26, -hw + 0.5, y + 1.35 + (i % 2) * 0.55, z, {}, 6); }
    a.keeper = W(-hw + 1.2, -1.5); a.counter = W(bx + 1.1, -1.5); a.keeperYaw = L.yaw - Math.PI / 2; a.counterYaw = L.yaw + Math.PI / 2;
    // tables, chairs and a card table
    for (const [tx, tz, felt] of [[1.5, 2.5, false], [3.8, -1, true], [0.8, -4.2, false], [4.2, 3.6, false]]) {
      table(L, tx, tz, felt ? 0.75 : 0.55, felt);
      for (let k = 0; k < 4; k++) { const ang = k * Math.PI / 2 + 0.3, cx = tx + Math.sin(ang) * 0.95, cz = tz + Math.cos(ang) * 0.95; chair(L, cx, cz, ang); a.seats.push({ pos: W(cx, cz), yaw: L.yaw + ang }); } // facing the table
    }
    // the piano against the back wall, a staircase to the balcony rooms
    L.solid('trim', 1.6, 1.3, 0.6, hw - 1.4, y + 0.65, -hd + 0.45); L.box('paintWhite', 1.3, 0.04, 0.14, hw - 1.4, y + 0.9, -hd + 0.8);
    chair(L, hw - 1.4, -hd + 1.4, 0);
    a.extra.piano = W(hw - 1.4, -hd + 0.8, 1); a.extra.pianoSeat = { pos: W(hw - 1.4, -hd + 1.4), yaw: L.yaw };
    for (let i = 0; i < 12; i++) L.solid('wood', 1.1, 0.25, 0.32, -hw + 0.7, y + 0.125 + i * 0.25, -hd + 1 + i * 0.3 + 2);
    hang(-1, 0); hang(2.5, -3); hang(2.5, 3);
    a.extra.dust = W(1.5, 0, 1.8);
  } else if (kind === 'general') {
    counter(L, -hw + 1.5, hw - 2.5, -hd + 3.2);
    shelves(L, 0, -hd + 0.25, I.w - 0.5);
    shelves(L, -hw + 0.25, 0, 5, TUNING.shelfH, Math.PI / 2); shelves(L, hw - 0.25, -1, 4, TUNING.shelfH, -Math.PI / 2);
    for (const [x, z] of [[hw - 1.2, hd - 2.5], [hw - 1.9, hd - 2.7], [-hw + 1.1, hd - 3.2]]) { L.cyl('wood', 0.32, 0.36, 0.85, x, y, z, {}, 10); L.col(0.7, 0.9, 0.7, x, y + 0.45, z); }
    L.box('hay', 0.8, 0.5, 0.5, -hw + 1.4, y + 0.25, 1.2); L.box('hay', 0.8, 0.5, 0.5, -hw + 1.4, y + 0.75, 1.3); // sacks
    L.cyl('iron', 0.35, 0.35, 0.8, 1.5, y, 1.5, {}, 10); L.cyl('iron', 0.06, 0.06, 2.6, 1.5, y + 0.8, 1.5, {}, 6); L.col(0.7, 0.8, 0.7, 1.5, y + 0.4, 1.5); // stove
    chair(L, 2.4, 1.6, -Math.PI / 2); a.seats.push({ pos: W(2.4, 1.6), yaw: L.yaw - Math.PI / 2 });
    a.keeper = W(0, -hd + 2.1); a.counter = W(0, -hd + 4.3); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    hang(-2, 0); hang(2, -2);
  } else if (kind === 'gunsmith') {
    counter(L, -hw + 1, hw - 1, -hd + 3);
    L.box('trim', I.w - 1, 2.2, 0.15, 0, y + 1.3, -hd + 0.1);
    for (let i = 0; i < 9; i++) { const x = -hw + 1.2 + i * (I.w - 2.4) / 8; L.box('trim', 0.08, 1.05, 0.06, x, y + 1.35, -hd + 0.24, { rz: 0.06 }); L.box('iron', 0.025, 0.9, 0.025, x + 0.02, y + 1.95, -hd + 0.26, { rz: 0.06 }); }
    L.box('wood', 2.2, 0.08, 0.8, hw - 1.4, y + 0.9, 0.8); L.box('trim', 2.1, 0.86, 0.7, hw - 1.4, y + 0.43, 0.8); L.col(2.2, 0.95, 0.8, hw - 1.4, y + 0.47, 0.8); // workbench
    L.box('iron', 0.3, 0.15, 0.2, hw - 1.9, y + 1.0, 0.8); // vise
    a.keeper = W(0, -hd + 1.9); a.counter = W(0, -hd + 4.1); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    hang(0, -1);
  } else if (kind === 'sheriff') {
    // two cells at the back, a desk, a rack, the bounty board by the door inside
    const cz = -hd + 1.5;
    for (let c = 0; c < 2; c++) {
      const cx = -hw + 1.6 + c * 3.2;
      for (let i = 0; i <= 10; i++) L.cyl('iron', 0.025, 0.025, I.h - 0.1, cx - 1.5 + i * 0.3, y, cz + 1.5, {}, 4);
      L.col(3.1, I.h, 0.12, cx, y + I.h / 2, cz + 1.5, { surface: 'metal', tag: 'cell' });
      L.solid('wood', 0.1, I.h, 3, cx + 1.55, y + I.h / 2, cz);
      L.box('cloth', 0.8, 0.3, 1.9, cx - 0.9, y + 0.35, cz - 0.3); // cot
    }
    L.box('wood', 1.8, 0.08, 0.9, hw - 1.8, y + 0.78, 0.6); L.box('trim', 1.7, 0.74, 0.8, hw - 1.8, y + 0.37, 0.6); L.col(1.8, 0.8, 0.9, hw - 1.8, y + 0.4, 0.6, { tag: 'desk' }); // desk
    chair(L, hw - 1.8, -0.2, Math.PI); a.seats.push({ pos: W(hw - 1.8, -0.2), yaw: L.yaw + Math.PI });
    L.box('trim', 0.1, 1.2, 1.6, -hw + 0.12, y + 1.5, hd - 2); // rifle rack
    a.keeper = W(hw - 1.8, -0.15); a.counter = W(hw - 1.8, 1.6); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    a.extra.cells = W(-hw + 1.6, cz); a.extra.board = W(-hw + 0.4, hd - 1, 1.2);
    hang(0, 0);
  } else if (kind === 'hotel') {
    counter(L, -hw + 0.8, -hw + 3.4, 0.5, 0.6);
    L.box('trim', 2.2, 1.6, 0.25, -hw + 2.1, y + 1.6, -0.7); // key board
    // partition walls: bath room (back right), bedroom (back left)
    const pz = -hd + 4.6, gaps = [[-hw + 1.2, 1.1], [hw - 1.5, 1.1]];
    let from = -hw;
    for (const [gx, gw] of [...gaps, [hw + 10, 0]]) { // wall pieces between the two doorways
      const to = Math.min(hw, gx - gw / 2);
      if (to - from > 0.05) L.solid('paintWhite', to - from, I.h, 0.12, (from + to) / 2, y + I.h / 2, pz);
      from = gx + gw / 2;
    }
    L.solid('paintWhite', 0.12, I.h, 4.5, 0, y + I.h / 2, -hd + 2.25); // between the bedroom and the bath
    L.cyl('iron', 0.55, 0.55, 0.55, hw - 1.5, y, -hd + 1.7, { sz: 1.9, sx: 1 }, 14); // tub
    L.box('water', 0.9, 0.02, 1.7, hw - 1.5, y + 0.5, -hd + 1.7);
    L.col(1.2, 0.6, 2.1, hw - 1.5, y + 0.3, -hd + 1.7, { tag: 'tub' });
    L.box('wood', 1.5, 0.35, 2.1, -hw + 1.2, y + 0.18, -hd + 1.6); L.box('cloth', 1.4, 0.15, 1.9, -hw + 1.2, y + 0.43, -hd + 1.6); L.box('paintWhite', 1.3, 0.1, 0.45, -hw + 1.2, y + 0.55, -hd + 0.75); // bed
    L.col(1.5, 0.6, 2.1, -hw + 1.2, y + 0.3, -hd + 1.6, { tag: 'bed' });
    for (let i = 0; i < 12; i++) L.solid('wood', 1.1, 0.25, 0.32, hw - 0.7, y + 0.125 + i * 0.25, hd - 1.2 - i * 0.3);
    table(L, 1.7, 2.2, 0.34); chair(L, 0.85, 2.2, -Math.PI / 2); chair(L, 2.55, 2.2, Math.PI / 2); // a table for two in the lobby (Part 23: supper)
    a.seats.push({ pos: W(0.85, 2.2), yaw: L.yaw - Math.PI / 2 }, { pos: W(2.55, 2.2), yaw: L.yaw + Math.PI / 2 });
    act('sundae', 0.85, 2.2, { yaw: -Math.PI / 2 }); // Part 23c: the strawberry sundae, at the table for two
    a.keeper = W(-hw + 2.1, -0.3); a.counter = W(-hw + 2.1, 1.6); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    a.extra.bath = W(hw - 1.5, -hd + 3.2); a.extra.bed = W(-hw + 1.2, -hd + 3.2);
    hang(0, 1.5); hang(hw - 1.5, -hd + 2); hang(-hw + 1.5, -hd + 2);
  }
  else if (kind === 'trading') {
    // Saltmesa Trading Post: counter, shelves of goods, pelts and blankets, saddles on a rack, barrels, a stove
    counter(L, -hw + 1.2, hw - 2.2, -hd + 3);
    shelves(L, 0, -hd + 0.25, I.w - 0.6);
    for (let i = 0; i < 5; i++) L.box(i % 2 ? 'tent' : 'sawdust', 0.9, 1.2, 0.04, -hw + 0.06, y + 1.4, -1.6 + i * 1.0, { ry: Math.PI / 2, rz: (i - 2) * 0.05 }); // pelts on the wall
    for (let i = 0; i < 4; i++) L.box(['cloth', 'paintTeal', 'awning', 'cloth'][i], 1.0, 0.16, 0.7, hw - 1.0, y + 0.08 + i * 0.16, 1.2); // folded blankets
    L.box('trim', 0.12, 1.0, 2.2, hw - 0.4, y + 0.5, -0.8); for (let i = 0; i < 2; i++) { L.box('cloth', 0.6, 0.35, 0.5, hw - 0.6, y + 1.15, -1.5 + i * 1.3); L.box('trim', 0.1, 0.25, 0.4, hw - 0.6, y + 1.4, -1.3 + i * 1.3); } // saddle rack
    L.col(0.8, 1.4, 2.4, hw - 0.6, y + 0.7, -0.8);
    for (const [x, z] of [[-hw + 1.0, hd - 1.6], [-hw + 1.7, hd - 1.4]]) { L.cyl('wood', 0.32, 0.36, 0.85, x, y, z, {}, 10); L.col(0.7, 0.9, 0.7, x, y + 0.45, z); }
    L.cyl('iron', 0.32, 0.32, 0.75, 1.2, y, 1.4, {}, 10); L.cyl('iron', 0.06, 0.06, 2.6, 1.2, y + 0.75, 1.4, {}, 6); L.col(0.7, 0.8, 0.7, 1.2, y + 0.4, 1.4);
    a.keeper = W(0, -hd + 1.8); a.counter = W(0, -hd + 4.2); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    hang(-2, -0.5); hang(2.5, 0.5);
  } else if (kind === 'cantina') {
    // the cantina: a bar along the back, bottles, tables with benches, a guitar on the wall
    counter(L, -hw + 0.8, hw - 0.8, -hd + 2.4);
    L.box('trim', I.w - 1, 1.6, 0.3, 0, y + 1.4, -hd + 0.2);
    for (let i = 0; i < 16; i++) L.cyl('bottle', 0.04, 0.035, 0.26, -hw + 1 + i * (I.w - 2) / 15, y + 1.38 + (i % 2) * 0.5, -hd + 0.4, {}, 6);
    for (const [tx, tz] of [[-hw + 1.6, 1.4], [1.6, 0.9], [hw - 1.4, hd - 1.1]]) { // kept clear of the doorway on the left
      if (Math.abs(tz) > hd - 1) continue;
      L.box('wood', 1.6, 0.06, 0.8, tx, y + 0.75, tz); L.box('trim', 1.4, 0.72, 0.1, tx, y + 0.36, tz); L.col(1.6, 0.8, 0.8, tx, y + 0.4, tz, { tag: 'table' });
      for (const sz of [-1, 1]) { L.box('wood', 1.6, 0.06, 0.3, tx, y + 0.45, tz + sz * 0.65); L.box('trim', 1.4, 0.42, 0.06, tx, y + 0.21, tz + sz * 0.65); a.seats.push({ pos: W(tx, tz + sz * 0.65), yaw: L.yaw + (sz > 0 ? 0 : Math.PI) }); }
    }
    L.box('wood', 0.38, 0.9, 0.08, hw - 0.1, y + 1.6, 0.5, { ry: -Math.PI / 2, rz: 0.2 }); // guitar
    a.keeper = W(0, -hd + 1.4); a.counter = W(0, -hd + 3.5); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    hang(-1.5, 0.5); hang(1.8, 1.5);
  } else if (kind === 'butcher') {
    counter(L, -hw + 0.6, hw - 0.6, -hd + 2.2);
    for (let i = 0; i < 5; i++) { const x = -hw + 0.9 + i * (I.w - 1.8) / 4; L.box('iron', 0.02, 0.4, 0.02, x, I.h + y - 0.35, -hd + 0.6); L.box('chili', 0.32, 0.6, 0.22, x, I.h + y - 0.85, -hd + 0.6); } // hanging meat
    L.cyl('barkOak', 0.4, 0.42, 0.8, hw - 0.9, y, hd - 1.2, {}, 10); L.cyl('logEnd', 0.4, 0.4, 0.02, hw - 0.9, y + 0.8, hd - 1.2, {}, 10); L.col(0.85, 0.85, 0.85, hw - 0.9, y + 0.4, hd - 1.2);
    a.keeper = W(0, -hd + 1.3); a.counter = W(0, -hd + 3.3); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    hang(0, 0);
  } else if (kind === 'office') {
    // Blackstone Lumber Co. office: desk and chair, an iron safe (where the original deed sits, Part 15), files, a map
    L.box('wood', 1.8, 0.08, 0.9, 0, y + 0.78, -hd + 2); L.box('trim', 1.7, 0.74, 0.8, 0, y + 0.37, -hd + 2); L.col(1.8, 0.8, 0.9, 0, y + 0.4, -hd + 2, { tag: 'desk' });
    L.box('paintWhite', 0.5, 0.02, 0.35, -0.3, y + 0.83, -hd + 2); L.box('paintWhite', 0.3, 0.02, 0.4, 0.4, y + 0.83, -hd + 1.9, { ry: 0.3 });
    chair(L, 0, -hd + 1.1, Math.PI); a.seats.push({ pos: W(0, -hd + 1.1), yaw: L.yaw + Math.PI });
    L.solid('iron', 0.9, 1.2, 0.8, hw - 0.7, y + 0.6, -hd + 0.7, { surface: 'metal' }); L.box('trim', 0.2, 0.2, 0.04, hw - 0.7, y + 0.8, -hd + 1.12); // safe
    L.solid('trim', 0.8, 1.5, 0.6, -hw + 0.6, y + 0.75, -hd + 0.5); // files
    L.box('tent', 2.2, 1.4, 0.03, -1, y + 1.7, -hd + 0.03); // survey map
    L.cyl('iron', 0.32, 0.32, 0.75, hw - 1, y, hd - 1.5, {}, 10); L.cyl('iron', 0.06, 0.06, 2.6, hw - 1, y + 0.75, hd - 1.5, {}, 6); L.col(0.7, 0.8, 0.7, hw - 1, y + 0.4, hd - 1.5);
    a.extra.safe = W(hw - 0.7, -hd + 1.5);
    hang(0, 0);
  } else if (kind === 'bunkhouse') {
    // bunk beds along the walls, a stove in the middle, a table with benches
    const n = Math.max(2, Math.floor((I.w - 2) / 2.2));
    for (let i = 0; i < n; i++) for (const sz of [-1, 1]) {
      const x = -hw + 1.3 + i * (I.w - 2.6) / Math.max(1, n - 1), z = sz * (hd - 0.55);
      for (const lvl of [0.35, 1.45]) { L.box('wood', 1.9, 0.1, 0.85, x, y + lvl, z); L.box('cloth', 1.8, 0.12, 0.75, x, y + lvl + 0.1, z); }
      for (const sx of [-1, 1]) L.box('trim', 0.08, 2.0, 0.08, x + sx * 0.95, y + 1.0, z + sz * 0.38);
      L.col(2, 2, 0.9, x, y + 1, z, { tag: 'bunk' });
    }
    L.cyl('iron', 0.35, 0.35, 0.8, 0, y, 0, {}, 10); L.cyl('iron', 0.06, 0.06, I.h, 0, y + 0.8, 0, {}, 6); L.col(0.75, 0.85, 0.75, 0, y + 0.42, 0);
    if (I.w > 9) { L.box('wood', 2.2, 0.06, 0.8, 2.6, y + 0.75, 0); L.box('trim', 2, 0.72, 0.1, 2.6, y + 0.36, 0); L.col(2.2, 0.8, 0.8, 2.6, y + 0.4, 0); for (const sz of [-1, 1]) { L.box('wood', 2.2, 0.06, 0.28, 2.6, y + 0.45, sz * 0.62); a.seats.push({ pos: W(2.6, sz * 0.62), yaw: L.yaw + (sz > 0 ? 0 : Math.PI) }); } }
    hang(-2, 0); hang(2, 0);
  } else if (kind === 'cook') {
    // the camp cookhouse: a long table, a range, a serving counter by the door
    L.solid('iron', 1.6, 0.85, 0.8, -hw + 1.1, y + 0.42, -hd + 0.6, { surface: 'metal' }); L.cyl('iron', 0.08, 0.08, I.h, -hw + 0.6, y + 0.85, -hd + 0.4, {}, 6);
    for (let i = 0; i < 3; i++) L.cyl('iron', 0.18, 0.16, 0.22, -hw + 0.6 + i * 0.5, y + 0.86, -hd + 0.6, {}, 8);
    counter(L, 0.3, hw - 0.4, -hd + 2.2);
    L.box('wood', 0.8, 0.06, I.d - 4, -hw + 1.3, y + 0.75, 1); L.col(0.8, 0.8, I.d - 4, -hw + 1.3, y + 0.4, 1);
    for (const sx of [-1, 1]) { L.box('wood', 0.28, 0.06, I.d - 4, -hw + 1.3 + sx * 0.6, y + 0.45, 1); a.seats.push({ pos: W(-hw + 1.3 + sx * 0.6, 1), yaw: L.yaw + sx * Math.PI / 2 }); }
    shelves(L, hw - 1.4, -hd + 0.25, 2.2);
    a.keeper = W(hw / 2, -hd + 1.3); a.counter = W(hw / 2, -hd + 3.3); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    hang(0, 0);
  }
  else if (kind === 'house') { // Part 21: a home: bed, stove, table and chairs, drawers to search, a rocking chair
    bed(L, -hw + 0.9, -hd + 1.15); drawers(L, hw - 0.7, -hd + 0.45); stove(L, hw - 0.6, 0.6);
    table(L, -0.4, 0.4, 0.5); chair(L, -0.4, 1.1, 0); chair(L, -0.4, -0.3, Math.PI); seat(-0.4, 1.1, 0); seat(-0.4, -0.3, Math.PI, false);
    shelves(L, 0.4, -hd + 0.25, 1.2, 1.6);
    act('search', hw - 0.7, -hd + 1.1, { what: 'drawers' }); act('search', 0.4, -hd + 0.9, { what: 'shelf' }); act('rest', -hw + 0.9, -hd + 2.4);
    hang(0, 0);
  } else if (kind === 'bank') { // Part 21: tellers behind brass bars, the vault door, a desk and the customers' bench
    counter(L, -hw + 0.6, hw - 0.6, -hd + 2.6);
    for (let i = 0; i <= Math.floor((I.w - 1.2) / 0.16); i++) L.cyl('iron', 0.012, 0.012, 1.0, -hw + 0.6 + i * 0.16, y + TUNING.counterH + 0.06, -hd + 2.6, {}, 4); // teller's bars
    L.solid('iron', 1.6, 2.1, 0.3, 0, y + 1.05, -hd + 0.2, { surface: 'metal' }); L.cyl('trim', 0.45, 0.45, 0.06, 0, y + 1.05, -hd + 0.36, { rx: Math.PI / 2 }, 16); // vault
    L.box('wood', 1.4, 0.08, 0.8, hw - 1.4, y + 0.78, hd - 1.8); L.box('trim', 1.3, 0.74, 0.7, hw - 1.4, y + 0.37, hd - 1.8); chair(L, hw - 1.4, hd - 2.5, Math.PI);
    bench(L, -hw + 1.4, hd - 1.2, 1.8, Math.PI); seat(-hw + 1.4, hd - 1.2, 0);
    a.keeper = W(-1, -hd + 1.6); a.counter = W(-1, -hd + 3.5); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    act('bank', -1, -hd + 3.5); a.extra.vault = W(0, -hd + 0.9);
    hang(-1.5, 0); hang(1.5, 0);
  } else if (kind === 'post') { // Part 21: the counter, pigeonholes, the telegraph key, sacks of mail
    counter(L, -hw + 0.6, hw - 0.8, -hd + 2.2);
    L.box('trim', I.w - 1.2, 1.6, 0.35, 0, y + 1.4, -hd + 0.2); for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) L.box('paintWhite', 0.04, 0.02, 0.25, -hw + 0.9 + c * (I.w - 1.8) / 9, y + 0.8 + r * 0.35, -hd + 0.25); // pigeonholes
    L.box('wood', 1.0, 0.06, 0.6, hw - 1.0, y + 0.78, -hd + 1.0); L.box('iron', 0.18, 0.06, 0.12, hw - 1.0, y + 0.84, -hd + 1.0); // telegraph key
    for (let i = 0; i < 3; i++) L.cyl('tent', 0.25, 0.3, 0.55, -hw + 0.8 + i * 0.5, y, hd - 1.0, {}, 8);
    a.keeper = W(0, -hd + 1.3); a.counter = W(0, -hd + 3.2); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    act('telegraph', hw - 1.6, -hd + 3.2);
    hang(0, 0);
  } else if (kind === 'doctor') { // Part 21: examination table, medicine cabinet, desk, a screen
    L.box('cloth', 0.75, 0.08, 1.9, -hw + 1.0, y + 0.82, -0.5); L.box('wood', 0.75, 0.78, 1.9, -hw + 1.0, y + 0.39, -0.5); L.col(0.8, 0.9, 1.9, -hw + 1.0, y + 0.45, -0.5); // exam table
    L.box('glass', 1.2, 1.6, 0.04, hw - 1.0, y + 1.3, -hd + 0.45); L.box('trim', 1.3, 1.8, 0.4, hw - 1.0, y + 1.2, -hd + 0.22); for (let i = 0; i < 8; i++) L.cyl('bottle', 0.035, 0.03, 0.18, hw - 1.5 + (i % 4) * 0.33, y + 0.9 + Math.floor(i / 4) * 0.5, -hd + 0.3, {}, 6);
    counter(L, -0.4, hw - 0.4, -hd + 2.0, 0.55);
    L.solid('cloth', 0.05, 1.7, 1.8, -hw + 2.0, y + 0.85, -1.1);
    a.keeper = W(hw / 2, -hd + 1.2); a.counter = W(hw / 2, -hd + 3.0); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    seat(-hw + 1.0, 1.3, -Math.PI / 2); chair(L, -hw + 1.0, 1.3, -Math.PI / 2);
    hang(0, -0.5);
  } else if (kind === 'church') { // Part 21: pews either side of the aisle, the altar and the cross, the pulpit, a harmonium, the poor box
    const rows = Math.max(3, Math.floor((I.d - 5.5) / 1.1));
    for (let r = 0; r < rows; r++) for (const sx of [-1, 1]) { const z = -hd + 4.2 + r * 1.1, x = sx * (hw / 2 + 0.25); bench(L, x, z, hw - 1.1, Math.PI); if (r % 2 === 0) seat(x, z, 0); }
    L.solid('wood', 1.8, 0.95, 0.8, 0, y + 0.48, -hd + 1.6); L.box('cloth', 1.9, 0.02, 0.9, 0, y + 0.97, -hd + 1.6); // altar
    L.box('trim', 0.12, 1.6, 0.08, 0, y + 2.4, -hd + 0.1); L.box('trim', 0.8, 0.12, 0.08, 0, y + 2.75, -hd + 0.1); // cross
    for (const sx of [-1, 1]) { L.cyl('paintWhite', 0.03, 0.03, 0.3, sx * 0.6, y + 0.97, -hd + 1.6, {}, 6); L.box('lamp', 0.03, 0.05, 0.03, sx * 0.6, y + 1.3, -hd + 1.6); }
    L.box('wood', 0.7, 1.15, 0.6, hw - 1.2, y + 0.58, -hd + 2.6); L.col(0.7, 1.2, 0.6, hw - 1.2, y + 0.6, -hd + 2.6); // pulpit
    L.box('trim', 1.3, 1.0, 0.55, -hw + 1.0, y + 0.5, -hd + 2.4); L.col(1.3, 1.0, 0.55, -hw + 1.0, y + 0.5, -hd + 2.4); // harmonium
    L.box('wood', 0.3, 0.9, 0.3, hw - 0.5, y + 0.45, hd - 1.2); // poor box
    act('pray', 0, -hd + 2.6, { yaw: 0 }); act('donate', hw - 0.5, hd - 1.9); a.extra.piano = W(-hw + 1.0, -hd + 3.0);
    hang(0, -hd / 2); hang(0, hd / 2 - 1);
  } else if (kind === 'courthouse') { // Part 21: the judge's bench, the jury box (twelve chairs), the witness stand, counsel tables, the gallery
    L.solid('wood', 3.2, 1.2, 1.0, 0, y + 0.6, -hd + 1.2); L.box('wood', 3.4, 0.08, 1.2, 0, y + 1.24, -hd + 1.2); chair(L, 0, -hd + 0.5, Math.PI); // the bench
    L.box('cloth', 1.0, 0.6, 0.02, 0, y + 3.0, -hd + 0.02); // the flag on the wall
    const jx = -hw + 1.6;
    L.box('wood', 0.06, 0.9, 3.4, jx + 1.15, y + 0.45, -hd + 3.4); L.col(0.1, 0.9, 3.4, jx + 1.15, y + 0.45, -hd + 3.4); // jury rail
    for (let i = 0; i < 12; i++) { const r = i < 6 ? 0 : 1, c = i % 6, x = jx - 0.6 + r * 0.9, z = -hd + 2.0 + c * 0.55; chair(L, x, z, -Math.PI / 2); a.seats.push({ pos: W(x, z), yaw: L.yaw - Math.PI / 2 }); }
    a.extra.jury = Array.from({ length: 12 }, (_, i) => ({ pos: W(jx - 0.6 + (i < 6 ? 0 : 0.9), -hd + 2.0 + (i % 6) * 0.55), yaw: L.yaw - Math.PI / 2 })); // facing the room
    L.box('wood', 1.0, 0.9, 1.0, 1.9, y + 0.45, -hd + 1.6); chair(L, 1.9, -hd + 1.6, Math.PI); L.col(1.0, 0.9, 1.0, 1.9, y + 0.45, -hd + 1.6); // witness stand
    for (const sx of [-1, 1]) { table(L, sx * 1.3, -hd + 4.4, 0.55); chair(L, sx * 1.3, -hd + 5.1, 0); a.seats.push({ pos: W(sx * 1.3, -hd + 5.1), yaw: L.yaw }); }
    for (let r = 0; r < Math.floor((I.d - 7) / 1.1); r++) for (const sx of [-1, 1]) { const z = -hd + 6.6 + r * 1.1, x = sx * (hw / 2 + 0.3); bench(L, x, z, hw - 1.2, Math.PI); seat(x, z, 0); }
    act('docket', -hw + 0.6, hd - 1.2); a.extra.judge = W(0, -hd + 0.5); a.extra.witness = W(1.9, -hd + 1.6);
    hang(0, -hd / 2); hang(0, hd / 2 - 1.5);
  } else if (kind === 'newspaper') { // Part 21: the Courier: a press, type cases, the editor's desk, bundles of papers
    L.solid('iron', 1.6, 1.3, 1.1, 0.6, y + 0.65, -hd + 1.4, { surface: 'metal' }); L.cyl('iron', 0.35, 0.35, 1.5, -0.15, y + 1.0, -hd + 1.4, { rz: Math.PI / 2 }, 12); // the press
    L.box('trim', 1.6, 1.1, 0.5, -hw + 1.0, y + 0.55, -0.6); for (let i = 0; i < 6; i++) L.box('goods', 0.7, 0.02, 0.4, -hw + 0.6 + (i % 2) * 0.8, y + 1.12, -0.6 + 0.0 * i); // type cases
    L.box('wood', 1.5, 0.08, 0.8, hw - 1.2, y + 0.78, 0.8); L.box('trim', 1.4, 0.74, 0.7, hw - 1.2, y + 0.37, 0.8); chair(L, hw - 1.2, 0.1, Math.PI); L.col(1.5, 0.8, 0.8, hw - 1.2, y + 0.4, 0.8);
    for (let i = 0; i < 4; i++) L.box('paintWhite', 0.45, 0.25, 0.32, -hw + 0.6, y + 0.13 + i * 0.25, hd - 1.4);
    counter(L, -hw + 0.5, 0.6, hd - 2.4, 0.5);
    a.keeper = W(-0.5, hd - 3.2); a.counter = W(-0.5, hd - 1.5); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    act('newspaper', 1.2, hd - 1.6);
    hang(0, -0.5); hang(0, 1.5);
  } else if (kind === 'opera') { // Part 21: the stage with its curtain and footlights, rows of seats, the box office
    const sz = -hd + 2.4;
    L.solid('wood', I.w - 1, 0.9, 3.6, 0, y + 0.45, -hd + 1.8); // stage
    L.box('cloth', I.w - 0.6, I.h - 1.2, 0.06, 0, y + 1.0 + (I.h - 1.2) / 2, -hd + 0.4); // backdrop
    for (const sx of [-1, 1]) L.box('cloth', 1.6, I.h - 1.0, 0.08, sx * (hw - 0.9), y + 0.9 + (I.h - 1.0) / 2, sz + 1.1); // curtains drawn back
    L.box('cloth', I.w - 0.4, 0.7, 0.08, 0, y + I.h - 0.4, sz + 1.1);
    for (let i = 0; i < 8; i++) L.box('lamp', 0.12, 0.08, 0.08, -hw + 1 + i * (I.w - 2) / 7, y + 0.95, sz + 1.25);
    const rows = Math.max(3, Math.floor((I.d - 7) / 1.0));
    for (let r = 0; r < rows; r++) for (let c = 0; c < Math.floor((I.w - 2.4) / 0.7); c++) { if (c === Math.floor((I.w - 2.4) / 1.4)) continue; const x = -hw + 1.2 + c * 0.7, z = sz + 3.2 + r * 1.0; chair(L, x, z, 0); if ((r + c) % 3 === 0) seat(x, z, 0, r === 0); } // facing the stage
    counter(L, hw - 2.4, hw - 0.4, hd - 1.6, 0.5);
    a.keeper = W(hw - 1.4, hd - 2.2); a.counter = W(hw - 1.4, hd - 0.8); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    act('show', 0, sz + 3.6, { yaw: 0 }); a.extra.stage = W(0, -hd + 1.8, 0.9); a.extra.piano = W(-hw + 1.2, sz + 2.2);
    hang(-hw / 2, 0); hang(hw / 2, 0); hang(0, hd - 2);
  } else if (kind === 'undertaker') { // Part 21: coffins standing against the wall, one on trestles, the register on a lectern
    for (let i = 0; i < 4; i++) { const x = -hw + 0.6 + i * 0.75; L.box('trim', 0.55, 1.9, 0.3, x, y + 0.95, -hd + 0.35, { rx: -0.08 }); }
    L.box('trim', 0.6, 0.45, 1.95, hw - 1.2, y + 0.98, -0.3); for (const sz2 of [-0.7, 0.7]) L.box('wood', 0.7, 0.75, 0.08, hw - 1.2, y + 0.38, -0.3 + sz2); L.col(0.7, 1.2, 2.0, hw - 1.2, y + 0.6, -0.3);
    L.box('wood', 0.5, 1.1, 0.4, -hw + 0.8, y + 0.55, 1.2, { rx: 0 }); L.box('paintWhite', 0.45, 0.02, 0.32, -hw + 0.8, y + 1.12, 1.2, { rx: -0.3 }); // lectern
    counter(L, -0.4, hw - 0.5, -hd + 2.4, 0.5);
    a.keeper = W(hw / 2, -hd + 1.6); a.counter = W(hw / 2, -hd + 3.3); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    act('register', -hw + 0.8, 1.8);
    hang(0, 0);
  } else if (kind === 'school') { // Part 21: rows of desks facing the teacher's desk and the blackboard, a stove, the bell rope
    L.box('trim', 2.6, 1.2, 0.05, 0, y + 1.5, -hd + 0.05); L.box('paintGreen', 2.4, 1.0, 0.02, 0, y + 1.5, -hd + 0.08); // blackboard
    L.box('wood', 1.3, 0.08, 0.7, 0, y + 0.78, -hd + 1.4); L.box('trim', 1.2, 0.74, 0.6, 0, y + 0.37, -hd + 1.4); chair(L, 0, -hd + 0.8, Math.PI);
    for (let r = 0; r < Math.max(2, Math.floor((I.d - 4.5) / 1.1)); r++) for (let c = -1; c <= 1; c++) { const x = c * 1.6, z = -hd + 3.0 + r * 1.1; L.box('wood', 1.0, 0.05, 0.45, x, y + 0.7, z); L.box('trim', 0.9, 0.66, 0.06, x, y + 0.34, z - 0.2); bench(L, x, z + 0.45, 1.0, Math.PI); if (c === 0) seat(x, z + 0.45, 0, r === 0); }
    stove(L, hw - 0.7, -0.5); L.cyl('rope', 0.015, 0.015, I.h - 0.3, -hw + 0.5, y, hd - 0.6, {}, 4);
    act('lesson', 0, -hd + 2.2, { yaw: 0 }); a.extra.teacher = W(0, -hd + 0.8);
    hang(0, -1); hang(0, 2);
  } else if (kind === 'photographer') { // Part 21: the studio: a painted backdrop, a posing chair, the camera on its tripod, portraits on the walls
    L.box('tent', I.w - 1.4, 2.6, 0.03, 0, y + 1.6, -hd + 0.3); // backdrop
    chair(L, 0, -hd + 1.4, Math.PI); L.box('trim', 0.3, 1.1, 0.3, 0.9, y + 0.55, -hd + 1.0); // posing chair and column
    for (const [dx, dz] of [[-0.25, 0], [0.25, 0], [0, -0.3]]) L.box('wood', 0.04, 1.4, 0.04, dx, y + 0.7, 1.0 + dz, { rz: dx * 0.5, rx: dz * 0.5 }); // tripod
    L.box('trim', 0.4, 0.35, 0.45, 0, y + 1.5, 1.0); L.cyl('iron', 0.08, 0.08, 0.2, 0, y + 1.5, 0.75, { rx: Math.PI / 2 }, 10); L.box('cloth', 0.5, 0.5, 0.6, 0, y + 1.5, 1.35); // camera and hood
    const wins = info.winLocal || [], byWindow = (x, z) => wins.some(([wx, wz]) => Math.sign(wx) === Math.sign(x) && Math.abs(Math.abs(wx) - Math.abs(x)) < 0.6 && Math.abs(wz - z) < 0.75);
    for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) { const z = -hd + 1.5 + i * 0.6; if (!byWindow(sx * hw, z)) L.box('paintWhite', 0.02, 0.4, 0.3, sx * (hw - 0.02), y + 1.5, z); } // portraits, between the windows
    counter(L, -hw + 0.5, -hw + 2.3, hd - 1.8, 0.5);
    a.keeper = W(-hw + 1.4, hd - 2.4); a.counter = W(-hw + 1.4, hd - 1.0); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    act('portrait', 0, -hd + 1.4, { yaw: 0 }); a.extra.camera = W(0, 1.0, 1.5);
    hang(0, 0);
  } else if (kind === 'carriage') { // Part 21 (Part 22 builds here): a buggy on blocks, wheels on the wall, a lathe and the paint shop
    for (let i = 0; i < 4; i++) L.cyl('wood', 0.55, 0.55, 0.06, -hw + 0.9 + i * 1.3, y + 1.2, -hd + 0.15, { rx: Math.PI / 2 }, 16); // wheels on the wall
    L.box('wood', 1.4, 0.5, 2.4, -0.5, y + 0.9, -0.5); L.box('trim', 1.2, 0.6, 0.06, -0.5, y + 1.45, -1.6); for (const sx of [-1, 1]) L.box('wood', 0.25, 0.65, 0.25, -0.5 + sx * 0.5, y + 0.33, -0.5); L.col(1.4, 1.3, 2.4, -0.5, y + 0.65, -0.5); // a buggy body on blocks
    L.box('iron', 1.2, 0.9, 0.5, hw - 1.0, y + 0.45, -hd + 0.6); L.col(1.2, 1.0, 0.5, hw - 1.0, y + 0.5, -hd + 0.6); // lathe
    for (let i = 0; i < 5; i++) L.cyl(['paintRed', 'paintGreen', 'paintBlue', 'paintOchre', 'paintWhite'][i], 0.15, 0.15, 0.25, hw - 0.5, y, hd - 1.2 - i * 0.4, {}, 8); // paint pots
    counter(L, -hw + 0.5, -hw + 2.6, hd - 2.0, 0.55);
    a.keeper = W(-hw + 1.5, hd - 2.8); a.counter = W(-hw + 1.5, hd - 1.1); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    a.extra.workshop = W(0.6, 0.5);
    hang(-1, 0); hang(1.5, 0);
  }
  else if (kind === 'engine') { // Part 21 (Part 22 builds here): a boiler on trestles, a wheel set, a steam hammer, the lathe, a chain hoist
    L.cyl('iron', 0.8, 0.8, 3.2, -1.0, y + 1.1, -0.8, { rz: Math.PI / 2 }, 16); L.col(3.2, 1.9, 1.7, -2.6, y + 1.0, -0.8); // boiler
    for (const sx of [-1, 1]) L.cyl('iron', 0.75, 0.75, 0.08, 2.4 + sx * 0.7, y + 0.75, hd - 2.6, { rz: Math.PI / 2 }, 18); L.cyl('iron', 0.08, 0.08, 1.6, 1.6, y + 0.75, hd - 2.6, { rz: Math.PI / 2 }, 8); // wheel set
    L.solid('iron', 1.0, 2.6, 0.8, hw - 1.0, y + 1.3, -hd + 0.8, { surface: 'metal' }); // steam hammer
    L.box('iron', 1.4, 0.9, 0.55, -hw + 1.0, y + 0.45, hd - 1.2); L.col(1.4, 1.0, 0.6, -hw + 1.0, y + 0.5, hd - 1.2); // lathe
    L.box('iron', 0.08, 0.08, I.w - 1, 0, y + I.h - 0.3, 0, { ry: Math.PI / 2 }); L.cyl('iron', 0.02, 0.02, 1.8, 0, y + I.h - 2.1, 0, {}, 4); // hoist rail and chain
    counter(L, hw - 3.0, hw - 0.5, hd - 1.8, 0.55);
    a.keeper = W(hw - 1.7, hd - 2.6); a.counter = W(hw - 1.7, hd - 0.9); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    a.extra.workshop = W(1.0, 0.6);
    hang(-2, 0); hang(2, 0); hang(0, hd - 2);
  }
  else if (kind === 'tailor') { // Added in Part 20: bolts of cloth, a dress form, a cutting table, hats on stands, a long mirror
    counter(L, -hw + 0.8, hw - 2.6, -hd + 2.4);
    shelves(L, 0, -hd + 0.25, I.w - 0.6);
    L.cyl('cloth', 0.17, 0.2, 0.62, hw - 1.4, y + 0.95, -0.3, {}, 10); L.cyl('trim', 0.03, 0.03, 0.95, hw - 1.4, y, -0.3, {}, 6); L.cyl('trim', 0.22, 0.22, 0.04, hw - 1.4, y, -0.3, {}, 8); // dress form
    L.col(0.5, 1.6, 0.5, hw - 1.4, y + 0.8, -0.3);
    L.box('wood', 1.8, 0.06, 0.9, -1, y + 0.82, 0.9); L.box('trim', 1.6, 0.78, 0.1, -1, y + 0.39, 0.9); L.box('paintWhite', 0.8, 0.01, 0.5, -1.4, y + 0.86, 0.85, { ry: 0.2 }); // cutting table
    ['paintTeal', 'paintRed', 'cloth'].forEach((k, i) => L.cyl(k, 0.08, 0.08, 0.8, -0.2, y + 0.93, 0.68 + i * 0.18, { rz: Math.PI / 2 }, 8)); // bolts of cloth
    L.col(1.8, 0.85, 0.9, -1, y + 0.42, 0.9, { tag: 'table' });
    for (let i = 0; i < 3; i++) { const z = -1.6 + i * 1.1; L.cyl('trim', 0.025, 0.025, 1.35, hw - 0.5, y, z, {}, 6); L.cyl('trim', 0.16, 0.18, 0.12, hw - 0.5, y + 1.35, z, {}, 10); L.cyl('trim', 0.3, 0.3, 0.015, hw - 0.5, y + 1.36, z, {}, 12); } // hats on stands
    L.box('glass', 0.7, 1.7, 0.03, -hw + 0.06, y + 1.1, 1.4, { ry: Math.PI / 2 }); L.box('trim', 0.8, 1.8, 0.02, -hw + 0.04, y + 1.1, 1.4, { ry: Math.PI / 2 }); // long mirror
    chair(L, -hw + 1.2, hd - 1.6, 0.4); a.seats.push({ pos: W(-hw + 1.2, hd - 1.6), yaw: L.yaw + 0.4 });
    a.keeper = W(-1, -hd + 1.4); a.counter = W(-1, -hd + 3.4); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    a.extra.mirror = W(-hw + 0.9, 1.4);
    hang(-1, 0); hang(1.5, 1.5);
  } else if (kind === 'barber') { // Added in Part 20: two barber chairs before a mirror, a wash basin, a waiting bench, a tub behind a screen
    for (const x of [-1.2, 0.6]) {
      L.solid('iron', 0.5, 0.45, 0.5, x, y + 0.22, -hd + 1.4, { surface: 'metal' }); L.box('paintRed', 0.62, 0.12, 0.62, x, y + 0.55, -hd + 1.4);
      L.box('paintRed', 0.6, 0.75, 0.1, x, y + 0.95, -hd + 1.08, { rx: -0.25 }); L.box('trim', 0.08, 0.06, 0.5, x - 0.32, y + 0.75, -hd + 1.45); L.box('trim', 0.08, 0.06, 0.5, x + 0.32, y + 0.75, -hd + 1.45);
      L.box('trim', 0.5, 0.06, 0.25, x, y + 0.28, -hd + 1.85, { rx: 0.4 }); // footrest
      a.seats.push({ pos: W(x, -hd + 1.4), yaw: L.yaw + Math.PI });
    }
    L.box('glass', I.w - 3, 1.0, 0.03, -0.3, y + 1.55, -hd + 0.05); L.box('trim', I.w - 2.8, 1.1, 0.02, -0.3, y + 1.55, -hd + 0.03); // the mirror
    L.box('trim', I.w - 3, 0.05, 0.35, -0.3, y + 1.0, -hd + 0.2); for (let i = 0; i < 7; i++) L.cyl('bottle', 0.03, 0.03, 0.16, -2 + i * 0.6, y + 1.03, -hd + 0.18, {}, 6); // tonics shelf
    L.cyl('paintWhite', 0.25, 0.18, 0.2, hw - 1.0, y + 0.85, -hd + 0.5, {}, 12); L.box('trim', 0.6, 0.85, 0.5, hw - 1.0, y + 0.42, -hd + 0.5); L.col(0.6, 0.9, 0.5, hw - 1.0, y + 0.45, -hd + 0.5); // basin
    L.box('wood', 2.2, 0.06, 0.4, -hw + 0.4, y + 0.45, 1.0, { ry: Math.PI / 2 }); L.box('trim', 2.0, 0.42, 0.06, -hw + 0.4, y + 0.21, 1.0, { ry: Math.PI / 2 }); // bench
    a.seats.push({ pos: W(-hw + 0.45, 0.5), yaw: L.yaw - Math.PI / 2 }, { pos: W(-hw + 0.45, 1.5), yaw: L.yaw - Math.PI / 2 });
    L.solid('cloth', 0.06, 1.7, 2.2, hw - 2.2, y + 0.85, hd - 2.6); // screen
    L.cyl('iron', 0.5, 0.5, 0.5, hw - 1.1, y, hd - 2.4, { sz: 1.8 }, 14); L.box('water', 0.8, 0.02, 1.5, hw - 1.1, y + 0.45, hd - 2.4); L.col(1.0, 0.55, 1.9, hw - 1.1, y + 0.28, hd - 2.4, { tag: 'tub' });
    a.keeper = W(-0.3, -hd + 2.2); a.counter = W(-0.3, -hd + 3.4); a.keeperYaw = L.yaw + Math.PI; a.counterYaw = L.yaw;
    a.extra.bath = W(hw - 1.1, hd - 3.6); a.extra.chair = W(-1.2, -hd + 1.4);
    hang(-1, -0.5); hang(1.5, 1.5);
  }
  void yawToward; void THREE;
  return a;
}
