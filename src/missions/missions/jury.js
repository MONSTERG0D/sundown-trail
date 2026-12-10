/**
 * Part 23b: "The Twelfth Chair" — jury service at the Copperbell courthouse (a 12 Angry Men homage; the writing and the
 * case are this game's own, see src/data/jury.js). The clerk serves Eli a summons; the trial plays as a cutscene in
 * the Part 21 courtroom with Eli in the jury box; the courtroom is cleared and the twelve deliberate round a table in
 * the well, one long dialogue that the player argues through point by point while a storm comes in; the verdict is
 * read; an old prospector asks Eli's name on the steps (or doesn't).
 *
 * Staging is in the courthouse's own frame (building.local), so it follows the building wherever the town puts it.
 */
import * as THREE from 'three';
import { PropBuilder } from '../../world/props/Kit.js';
import { propPiece, hasProp } from '../../world/PropKit.js';
import * as J from '../../data/jury.js';

const TOWN = 'copperbell';
export const TUNING = {
  table: { x: -0.8, z: 2.95, len: 3.7, w: 0.78, h: 0.76, row: 0.66, end: 2.3, gap: 0.72 }, // z measured from the back wall (-hd)
  judgeLift: 0.5,      // the bench is a 1.2 m desk on the floor: the judge sits on an (invisible) dais behind it
  trialHour: 9.5, deliberateHour: 13.5, verdictHour: 17.6, outroHour: 18.2,
  bailiffEvery: 1.5,   // seconds between sweeps that show townsfolk out of the courtroom
  cam: { seated: 1.12, standing: 1.55, dist: 0.85, distStanding: 1.25, side: 0.3, lift: 0.14 },
};

const _v = new THREE.Vector3();

// ------------------------------------------------------------------ the room
function courthouse(g) { return g.get('towns')?.towns?.get(TOWN)?.buildings?.find((b) => b.id === 'courthouse') || null; }
/** The courtroom's frame: local → world helpers, sizes, anchors and the front door. */
export function room(g) {
  const b = courthouse(g); if (!b?.inside || !b.local) return null;
  const F = b.local, I = b.inside, hw = I.w / 2, hd = I.d / 2, y = I.y ?? 0.3;
  const W = (x, z, h = 0) => F.world(x, y + h, z);
  const yaw = (ry = 0) => F.yaw + ry;
  const door = g.get('towns')?.doors?.find((d) => d.building === b) || null;
  return { b, F, I, hw, hd, y, W, yaw, door, A: b.anchors || { seats: [], extra: {} } };
}
const seatAt = (R, x, z, ry) => ({ pos: R.W(x, z), yaw: R.yaw(ry) });
/** The jury box chair for juror i (two rows of six, facing the room). */
export function boxSeat(R, i) {
  const a = R.A.extra?.jury?.[i]; if (a) return { pos: a.pos.clone(), yaw: a.yaw };
  const jx = -R.hw + 1.6; return seatAt(R, i < 6 ? jx - 0.6 : jx + 0.3, -R.hd + 2.0 + (i % 6) * 0.55, -Math.PI / 2);
}
/** Twelve chairs round the deliberation table: 0 the head, 1-5 the bench side, 6 the foot, 7-11 back along the near side. */
export function tableSeat(R, i) {
  const T = TUNING.table, cx = T.x, cz = -R.hd + T.z;
  if (i === 0) return seatAt(R, cx - T.end, cz, -Math.PI / 2);
  if (i === 6) return seatAt(R, cx + T.end, cz, Math.PI / 2);
  if (i < 6) return seatAt(R, cx - 2 * T.gap + (i - 1) * T.gap, cz - T.row, Math.PI);
  return seatAt(R, cx + 2 * T.gap - (i - 7) * T.gap, cz + T.row, 0);
}
const judgeSeat = (R) => ({ pos: (R.A.extra?.judge || R.W(0, -R.hd + 0.5)).clone(), yaw: R.yaw(Math.PI) });
const standSeat = (R) => ({ pos: (R.A.extra?.witness || R.W(1.9, -R.hd + 1.6)).clone(), yaw: R.yaw(Math.PI) });
const counselChair = (R, side) => seatAt(R, side * 1.3, -R.hd + 5.1, 0);
const gallerySeat = (R, side, row, k) => seatAt(R, side * (R.hw / 2 + 0.3) + k * 0.62, -R.hd + 6.6 + row * 1.1, 0);

// ------------------------------------------------------------------ people
/** Puts a stage NPC exactly here, sitting or standing, and keeps their schedule from walking them off. */
function settle(n, p, yaw, anim = 'sit') {
  if (!n) return;
  n.stop?.(); n.clearPose?.();
  n.position.copy(p); n.object3d?.position.copy(p); n.velocity?.set(0, 0, 0);
  n.yaw = yaw; if (n.object3d) n.object3d.rotation.y = yaw; n.faceYaw?.(yaw);
  const slot = n.def?.schedule?.[0];
  if (slot) { slot.at = [p.x, p.z]; slot.yaw = yaw; slot.anim = anim; }
  if (n.brain?.state === 'schedule' && n.brain.d) { n.brain.d.slot = slot || null; n.brain.d.doing = true; n.brain.d.check = 1e9; }
  else if (slot) { n.brain?.set?.('schedule'); if (n.brain?.d) { n.brain.d.slot = slot; n.brain.d.doing = true; n.brain.d.check = 1e9; } }
  n.pose?.(anim);
}
/** Spawns (or reuses) a mission person and settles them on a seat. */
function put(ctx, key, def, seat, anim = 'sit') {
  let n = ctx.stage.get(key);
  if (!n || n.dead) {
    const p = seat.pos;
    n = ctx.stage.spawn(key, { hat: 'none', ...def, at: [p.x, p.z], sitGround: false, schedule: [{ from: 0, to: 24, at: [p.x, p.z], anim, yaw: seat.yaw }] });
  }
  settle(n, seat.pos, seat.yaw, anim);
  return n;
}
function drop(ctx, keys) {
  const npcs = ctx.game.get('npcs');
  for (const k of keys) { const n = ctx.stage.npcs.get(k); if (!n) continue; npcs?.despawn(n); ctx.stage.npcs.delete(k); }
}
const COURT_KEYS = ['bray', 'marsh', 'dunmore', 'jem', 'ada', 'haskell', 'okafor', 'witness', 'crowd0', 'crowd1', 'crowd2', 'crowd3'];
const jurorKey = (id) => `j_${id}`;

/** Eli into a chair and held there until the mission lets him up. */
function seatEli(ctx, seat) {
  const g = ctx.game, pl = g.player, act = g.get('activities');
  if (pl.state === 'mounted') pl.dismount?.({ instant: true });
  if (g._ride?.seat) g._ride.leave();
  act?.stand?.();
  if (pl.state !== 'onFoot') pl.state = 'onFoot';
  pl.teleport(seat.pos.x, seat.pos.z, seat.pos.y);
  act?.sit?.({ pos: seat.pos, yaw: seat.yaw, hold: true, exactY: true });
  pl.yaw = seat.yaw; if (pl.object3d) pl.object3d.rotation.y = seat.yaw;
  pl.setControl?.(false);
  g.get('wardrobe')?.doff?.(true); // hats off in court
}
function freeEli(ctx) { const g = ctx.game; g.get('activities')?.stand?.(); g.player.setControl?.(true); g.get('wardrobe')?.doff?.(false); }

/** Townsfolk who wander in while court is sitting are shown back out the front door. */
function bailiff(ctx, R) {
  const npcs = ctx.game.get('npcs'), o = R?.door?.outside; if (!npcs || !o || !R.b.inv) return 0;
  let moved = 0;
  for (const n of npcs.list || []) {
    if (n.missionKey || n.dead || !n.position) continue;
    const q = _v.copy(n.position).applyMatrix4(R.b.inv);
    if (Math.abs(q.x) < R.hw + 0.3 && Math.abs(q.z) < R.hd + 0.3 && q.y > -1 && q.y < R.I.h + 1) {
      n.clearPose?.(); n.stop?.();
      const a = Math.random() * Math.PI * 2;
      n.position.set(o.x + Math.cos(a) * 1.5, o.y, o.z + Math.sin(a) * 1.5); n.object3d?.position.copy(n.position);
      moved++;
    }
  }
  return moved;
}

// ------------------------------------------------------------------ the courtroom in session
/** Judge, counsel, the accused, his mother, a few townsfolk, the clerk and the marshal; the jury in the box. */
function stageCourt(ctx, R) {
  put(ctx, 'bray', J.COURT.bray, judgeSeat(R));
  put(ctx, 'marsh', J.COURT.marsh, seatAt(R, -1.4, -R.hd + 3.15, Math.PI / 2), 'stand');
  put(ctx, 'dunmore', J.COURT.dunmore, seatAt(R, 2.15, -R.hd + 4.85, 0), 'stand');
  put(ctx, 'jem', J.COURT.jem, counselChair(R, 1));
  put(ctx, 'ada', J.COURT.ada, gallerySeat(R, 1, 0, -3));
  put(ctx, 'haskell', J.COURT.haskell, seatAt(R, -2.2, -R.hd + 0.9, Math.PI), 'stand');
  put(ctx, 'okafor', J.COURT.okafor, seatAt(R, -1.3, R.hd - 0.9, 0), 'stand');
  const spots = [[-1, 0, -2], [-1, 0, 1], [1, 1, -1], [-1, 1, 0]];
  J.CROWD.forEach((c, i) => { const [s, r, k] = spots[i]; put(ctx, `crowd${i}`, c, gallerySeat(R, s, r, k)); });
  J.JURORS.forEach((j, i) => { if (!j.eli) put(ctx, jurorKey(j.id), j, boxSeat(R, i)); });
  seatEli(ctx, boxSeat(R, J.ELI_SEAT));
  bailiff(ctx, R);
}
/** The judge sits on an invisible dais behind the tall bench (NPCs don't move while a cutscene runs). */
function liftJudge(ctx, R) { const n = ctx.stage.get('bray'); if (n) { n.position.y = judgeSeat(R).pos.y + TUNING.judgeLift; n.object3d?.position.copy(n.position); } }
function callWitness(ctx, R, key) {
  const seat = standSeat(R);
  if (key === 'jem') { drop(ctx, ['witness']); settle(ctx.stage.get('jem'), seat.pos, seat.yaw, 'sit'); return; }
  const jem = ctx.stage.get('jem'); if (jem) { const c = counselChair(R, 1); settle(jem, c.pos, c.yaw, 'sit'); }
  drop(ctx, ['witness']);
  put(ctx, 'witness', J.WITNESSES[key], seat);
}

// ------------------------------------------------------------------ the deliberation table
/** The Blender-made walnut table and twelve ladder-back chairs (Part 23c prop kit). */
function kitTable(ctx, R) {
  const T = TUNING.table, cx = T.x, cz = -R.hd + T.z, group = new THREE.Group(); group.name = 'jury table';
  const table = propPiece('jury_table'); table.position.copy(R.W(cx, cz)); table.rotation.y = R.F.yaw; group.add(table);
  for (let i = 0; i < 12; i++) { const s = tableSeat(R, i), c = propPiece('jury_chair'); c.position.copy(s.pos); c.rotation.y = s.yaw; group.add(c); }
  ctx.stage.add(group);
  const col = ctx.stage.collider?.({ type: 'box', position: R.W(cx, cz, T.h / 2), size: new THREE.Vector3(T.len, T.h, T.w), rotationY: R.F.yaw, surface: 'wood', tag: 'jury-table' });
  return { group, col, kit: true };
}
function buildTable(ctx, R) {
  if (hasProp('jury_table') && hasProp('jury_chair')) return kitTable(ctx, R);
  const kit = ctx.game.get('towns')?.kit; if (!kit) return null;
  const T = TUNING.table, B = new PropBuilder(kit), M = R.F.M, cx = T.x, cz = -R.hd + T.z, y = R.y, mat = kit.materials.wood ? 'wood' : Object.keys(kit.materials)[0];
  const leg = kit.materials.trim ? 'trim' : mat, t = { parent: M };
  B.box(mat, T.len, 0.05, T.w + 0.06, { ...t, x: cx, y: y + T.h - 0.025, z: cz });
  B.box(leg, T.len - 0.2, 0.1, 0.03, { ...t, x: cx, y: y + T.h - 0.1, z: cz - T.w / 2 + 0.06 });
  B.box(leg, T.len - 0.2, 0.1, 0.03, { ...t, x: cx, y: y + T.h - 0.1, z: cz + T.w / 2 - 0.06 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(leg, 0.07, T.h - 0.05, 0.07, { ...t, x: cx + sx * (T.len / 2 - 0.12), y: y + (T.h - 0.05) / 2, z: cz + sz * (T.w / 2 - 0.08) });
  // twelve plain chairs (the courtroom's own stay where they are)
  for (let i = 0; i < 12; i++) {
    const s = tableSeat(R, i), q = _v.copy(s.pos).applyMatrix4(R.b.inv), ry = s.yaw - R.F.yaw;
    const fx = -Math.sin(ry), fz = -Math.cos(ry);
    B.box(mat, 0.42, 0.04, 0.42, { ...t, x: q.x, y: y + 0.45, z: q.z, ry });
    B.box(mat, 0.42, 0.5, 0.04, { ...t, x: q.x - fx * 0.2, y: y + 0.72, z: q.z - fz * 0.2, ry });
    for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const lx = a * 0.18, lz = b * 0.18, c = Math.cos(ry), s2 = Math.sin(ry);
      B.box(leg, 0.04, 0.45, 0.04, { ...t, x: q.x + lx * c + lz * s2, y: y + 0.225, z: q.z - lx * s2 + lz * c });
    }
  }
  const group = new THREE.Group(); group.name = 'jury table';
  B.build(group, 'jury table');
  ctx.stage.add(group);
  const col = ctx.stage.collider?.({ type: 'box', position: R.W(cx, cz, T.h / 2), size: new THREE.Vector3(T.len, T.h, T.w), rotationY: R.F.yaw, surface: 'wood', tag: 'jury-table' });
  return { group, col };
}
function removeTable(ctx) {
  const t = ctx.data.table; if (!t) return;
  t.group.parent?.remove(t.group);
  if (!t.kit) t.group.traverse((o) => o.geometry?.dispose?.()); // the kit's geometry is shared
  const i = ctx.stage.objects.indexOf(t.group); if (i >= 0) ctx.stage.objects.splice(i, 1);
  if (t.col) { ctx.game.physics?.removeCollider?.(t.col); const k = ctx.stage.colliders.indexOf(t.col); if (k >= 0) ctx.stage.colliders.splice(k, 1); }
  ctx.data.table = null;
}
function stageTable(ctx, R) {
  drop(ctx, COURT_KEYS);
  if (!ctx.data.table) ctx.data.table = buildTable(ctx, R);
  J.JURORS.forEach((j, i) => { if (!j.eli) put(ctx, jurorKey(j.id), j, tableSeat(R, i)); });
  seatEli(ctx, tableSeat(R, J.ELI_SEAT));
  bailiff(ctx, R);
}
/** A portrait across the table: the camera hangs over the tabletop in front of whoever is talking. */
function framer(ctx) {
  const C = TUNING.cam, pos = new THREE.Vector3(), look = new THREE.Vector3();
  let side = 1, last = null;
  return (npc) => {
    const g = ctx.game, who = npc || g.player, p = who.position; if (!p) return null;
    const sitting = npc ? npc.posing === 'sit' : !!g.get('activities')?.sitting;
    const yaw = npc ? npc.yaw : g.player.yaw, h = sitting ? C.seated : C.standing, d = sitting ? C.dist : C.distStanding;
    if (who !== last) { last = who; side = -side; }
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    pos.set(p.x + fx * d + rx * C.side * side, p.y + h + C.lift, p.z + fz * d + rz * C.side * side);
    look.set(p.x + fx * 0.05, p.y + h, p.z + fz * 0.05);
    return { pos, look };
  };
}
const room$ = (ctx) => { const R = room(ctx.game); if (!R) ctx.game.ui.notify('The courthouse is shut. Try again later.'); return R; };
const timeTo = (g, hour) => { const sky = g.sys('sky'); if (!sky) return; if ((sky.timeOfDay ?? 12) > hour + 0.01) sky.day = (sky.day || 1) + 1; sky.setTime(hour); };

// ------------------------------------------------------------------ cutscenes
function trialShots(ctx, R) {
  const P = (x, h, z) => { const v = R.W(x, z, h); return [v.x, v.y, v.z]; }, hd = R.hd, hw = R.hw, T = J.TRIAL;
  const stand = [P(1.15, 1.42, -hd + 3.25), P(1.9, 1.15, -hd + 1.6)];
  const witness = (key, lines, dur) => ({ dur, from: stand[0], to: P(1.25, 1.4, -hd + 3.0), look: stand[1], fov: 42, lines, stage: (c) => callWitness(c, R, key) });
  return [
    { dur: 6, from: P(-3.5, 1.9, hd + 17), to: P(-2.5, 1.9, hd + 14), look: P(0, 3.4, hd), fov: 50, fade: 'in', lines: T.oyez, stage: (c) => liftJudge(c, R) },
    { dur: 6.5, from: P(-hw + 1.0, 2.5, hd - 0.7), to: P(-hw + 1.6, 2.3, hd - 1.3), look: P(0, 1.4, -hd + 1.2), fov: 55, lines: T.open },
    { dur: 8, from: P(-3.5, 1.45, -hd + 3.5), to: P(-3.5, 1.45, -hd + 3.1), look: P(-1.4, 1.55, -hd + 3.15), fov: 46, lines: T.marsh },
    witness('doctor', T.doctor, 10), witness('fenn', T.fenn, 6), witness('tanner', T.tanner, 7.5), witness('tull', T.tull, 9.5), witness('hale', T.hale, 10), witness('pruitt', T.pruitt, 6),
    { dur: 9, from: P(-3.5, 1.45, -hd + 2.8), to: P(-3.5, 1.45, -hd + 3.3), look: P(-1.4, 1.55, -hd + 3.15), fov: 46, lines: T.sum, stage: (c) => drop(c, ['witness']) },
    { dur: 5.5, from: P(0.3, 1.45, -hd + 2.9), look: P(1.75, 1.3, -hd + 4.95), fov: 46, lines: T.dunmore },
    { dur: 11, from: stand[0], to: P(1.25, 1.4, -hd + 3.0), look: stand[1], fov: 42, lines: T.jem, stage: (c) => callWitness(c, R, 'jem') },
    { dur: 9, from: P(0, 1.25, -hd + 3.6), to: P(0, 1.3, -hd + 3.2), look: P(0, 1.7, -hd + 0.5), fov: 44, lines: T.charge, stage: (c) => { const j = c.stage.get('jem'); const s = counselChair(R, 1); settle(j, s.pos, s.yaw, 'sit'); } },
    { dur: 5, from: P(-2.4, 1.6, -hd + 4.6), to: P(-2.4, 1.6, -hd + 2.2), look: P(-5.0, 1.15, -hd + 3.4), fov: 50, lines: T.retire, fade: 'out' },
  ];
}
function verdictShots(ctx, R, outcome) {
  const P = (x, h, z) => { const v = R.W(x, z, h); return [v.x, v.y, v.z]; }, hd = R.hd, hw = R.hw, V = J.VERDICT, O = V[outcome] || V.hung;
  const bell = boxSeat(R, 0), bq = _v.copy(bell.pos).applyMatrix4(R.b.inv);
  return [
    { dur: 5, from: P(-hw + 1.2, 2.5, hd - 0.8), to: P(-hw + 1.5, 2.4, hd - 1.2), look: P(0, 1.4, -hd + 1.2), fov: 55, fade: 'in', lines: V.ask, stage: (c) => liftJudge(c, R) },
    { dur: 3.5, from: P(-3.4, 1.55, bq.z + 0.6), look: P(bq.x + 0.45, 1.55, bq.z), fov: 44, lines: O.foreman,
      stage: (c) => { const n = c.stage.get(jurorKey('bell')); if (n) settle(n, R.W(bq.x + 0.45, bq.z), bell.yaw, 'stand'); } },
    { dur: outcome === 'hung' ? 7.5 : 8.5, from: P(0, 1.25, -hd + 3.6), to: P(0, 1.3, -hd + 3.3), look: P(0, 1.7, -hd + 0.5), fov: 44, lines: O.read },
    { dur: 6, from: P(0.2, 1.45, -hd + 3.1), look: P(1.5, 1.3, -hd + 5.4), fov: 48, lines: O.react },
    { dur: 3.5, from: P(-hw + 1.2, 2.5, hd - 0.8), look: P(0, 1.4, -hd + 1.2), fov: 55, lines: V.adjourn, fade: 'out' },
  ];
}

// ------------------------------------------------------------------ the steps outside
function stageSteps(ctx, R, outcome) {
  const g = ctx.game, o = R.door?.outside || R.W(0, R.hd + 1.5), out = R.yaw(0) + Math.PI; // facing the street
  drop(ctx, [...COURT_KEYS, ...J.JURORS.filter((j) => !j.eli && j.id !== 'moss').map((j) => jurorKey(j.id))]);
  removeTable(ctx);
  freeEli(ctx);
  const fwd = new THREE.Vector3(-Math.sin(out), 0, -Math.cos(out)), right = new THREE.Vector3(Math.cos(out), 0, -Math.sin(out));
  const at = (f, r) => ctx.stage.ground(o.x + fwd.x * f + right.x * r, o.z + fwd.z * f + right.z * r);
  const e = at(4.2, 0.4); g.player.teleport(e.x, e.z); g.player.yaw = out + Math.PI * 0.25;
  if (outcome !== 'guilty') { const m = put(ctx, jurorKey('moss'), J.BY_ID.moss, { pos: at(4.4, -0.6), yaw: out - Math.PI * 0.6 }, 'stand'); m?.clearPose?.(); }
  else drop(ctx, [jurorKey('moss')]);
  const k = put(ctx, 'okafor', J.COURT.okafor, { pos: at(2.2, 1.6), yaw: out + Math.PI }, 'stand'); k?.clearPose?.();
}

// ------------------------------------------------------------------ the mission
const giverSpot = (g) => { const b = courthouse(g); return b ? { x: b.front.x + Math.sin(b.spec.yaw) * 6.5, z: b.front.z + Math.cos(b.spec.yaw) * 6.5 } : null; };

export const JURY_MISSIONS = [{
  id: 'jury', title: 'The Twelfth Chair', kind: 'side',
  requires: (f) => !!f.done_paperLead,
  giver: { at: (g) => giverSpot(g) || { x: 0, z: 0 }, label: 'Talk to the clerk of court', npc: { name: J.COURT.haskell.name, role: J.COURT.haskell.role, seed: J.COURT.haskell.seed } },
  summary: J.SUMMARY,
  summaryDone: (f) => J.SUMMARY_DONE[f.jury_outcome] || J.SUMMARY,
  story: (f) => J.STORY[f.jury_outcome] || J.STORY.hung,
  rewards: (f) => J.REWARDS[f.jury_outcome] || { money: 2 },
  steps: [
    { id: 'summons', type: 'talk', text: 'Talk to the clerk of court', npc: 'haskell', expect: ['serve'],
      tree: (ctx) => J.summonsTree(ctx.game.sys('sky')?.timeOfDay ?? 12),
      setup: (ctx) => { const p = giverSpot(ctx.game); if (p) ctx.stage.spawn('haskell', { ...J.COURT.haskell, at: [p.x, p.z] }); } },
    { id: 'trial', type: 'custom', text: 'The County v. Jeremiah Calloway', checkpoint: true, waypoint: false,
      start: async (ctx, st) => {
        const g = ctx.game, R = room$(ctx); if (!R) { st.fail = 'The courthouse could not be found.'; return; }
        await g.ui.fade(true, 0.8); if (st.left) return;
        timeTo(g, TUNING.trialHour); g.sys('weather')?.set?.('cloudy', 4);
        stageCourt(ctx, R);
        await ctx.m.cutscene.play(trialShots(ctx, R), { ctx });
        if (!st.left) st.done = true;
      },
      tick: (ctx, st) => (st.fail ? { fail: st.fail } : st.done ? true : null),
      end: (ctx, st) => { st.left = true; } },
    { id: 'deliberate', type: 'custom', text: 'Deliberate with the jury', checkpoint: true, waypoint: false,
      start: async (ctx, st) => {
        const g = ctx.game, R = room$(ctx); if (!R) { st.fail = 'The courthouse could not be found.'; return; }
        if (!g.ui.fadeEl?.classList.contains('sd-on')) { await g.ui.fade(true, 0.6); if (st.left) return; }
        timeTo(g, TUNING.deliberateHour); g.sys('weather')?.set?.('cloudy', 6);
        stageTable(ctx, R);
        g.ui.fade(false, 1.0);
        st.R = R; st.d = J.newDeliberation();
        st.wait = 1.2; st.ready = true; // a breath before Bell calls the first vote
      },
      tick: (ctx, st, dt) => {
        if (st.fail) return { fail: st.fail };
        const g = ctx.game, d = st.d, dlg = g.get('dialogue'); if (!st.ready || !d || !st.R) return null;
        const t = J.tally(d); g.ui.setObjective?.(`The jury · not guilty ${t.ng} · guilty ${t.g} · patience ${'●'.repeat(d.patience)}${'○'.repeat(J.TUNING.patience - d.patience)}`);
        if ((st.sweep = (st.sweep ?? 0) - dt) <= 0) { st.sweep = TUNING.bailiffEvery; bailiff(ctx, st.R); }
        if (d.done || (d.outcome && !dlg?.active && st.started)) { ctx.flags.jury_outcome = d.outcome || 'hung'; return true; }
        if (dlg?.active) return null;
        if ((st.wait -= dt) > 0) return null;
        if (!g.get('activities')?.sitting) seatEli(ctx, tableSeat(st.R, J.ELI_SEAT));
        const fx = {
          who: (id) => ctx.stage.get(jurorKey(id)) || null,
          storm: () => { const w = g.sys('weather'); w?.set?.('storm', 6); w?.strike?.(); },
          turnAway: () => { for (const j of J.JURORS) { const n = ctx.stage.get(jurorKey(j.id)); if (!n || j.id === 'stokes') continue; n.clearPose?.(); n.faceYaw?.(n.yaw + Math.PI); } },
          sitDown: () => J.JURORS.forEach((j, i) => { if (!j.eli) { const s = tableSeat(st.R, i); settle(ctx.stage.get(jurorKey(j.id)), s.pos, s.yaw, 'sit'); } }),
        };
        const ok = dlg?.start(J.deliberationTree(d, fx), { speaker: 'The jury', frame: framer(ctx) });
        if (ok) st.started = true; else st.wait = 0.5;
        if (ok && st.restarts++ > 0) g.ui.notify('The room is waiting on you, Mr. Rourke.', { duration: 2.5 });
        st.restarts = st.restarts || 1;
        return null;
      },
      end: (ctx, st) => { st.left = true; ctx.game.ui.setObjective?.(''); } },
    { id: 'verdict', type: 'custom', text: 'The verdict', waypoint: false,
      start: async (ctx, st) => {
        const g = ctx.game, R = room$(ctx); if (!R) { st.done = true; return; }
        await g.ui.fade(true, 0.8); if (st.left) return;
        removeTable(ctx);
        timeTo(g, TUNING.verdictHour);
        stageCourt(ctx, R); drop(ctx, ['witness', 'haskell']);
        await ctx.m.cutscene.play(verdictShots(ctx, R, ctx.flags.jury_outcome), { ctx });
        if (!st.left) st.done = true;
      },
      tick: (ctx, st) => (st.done ? true : null), end: (ctx, st) => { st.left = true; } },
    { id: 'steps', type: 'custom', text: '', waypoint: false,
      start: async (ctx, st) => {
        const g = ctx.game, R = room$(ctx), outcome = ctx.flags.jury_outcome || 'hung';
        if (!g.ui.fadeEl?.classList.contains('sd-on')) await g.ui.fade(true, 0.4);
        if (st.left) return;
        timeTo(g, TUNING.outroHour);
        g.sys('weather')?.set?.(outcome === 'acquitted' ? 'cloudy' : 'rain', outcome === 'acquitted' ? 12 : 4); // the storm passing (Part 15's rainbow follows a storm)
        if (R) stageSteps(ctx, R, outcome); else freeEli(ctx);
        g.ui.fade(false, 1.0);
        if (outcome === 'guilty') g.ui.subtitle?.('', 'Jubal Moss walks past you without a word.', 3.2);
        await new Promise((r) => setTimeout(r, outcome === 'guilty' ? 3400 : 900));
        await ctx.stage.lines(J.OUTRO[outcome] || J.OUTRO.hung);
        if (!st.left) st.done = true;
      },
      tick: (ctx, st) => (st.done ? true : null),
      end: (ctx, st) => { st.left = true; freeEli(ctx); } },
  ],
}];
