import * as THREE from 'three';
import { frame, buildBuilding, lantern } from '../town/Buildings.js';
import { adobeBuilding, ramada } from '../town/Outposts.js';
import { hasPiece } from '../town/BuildingKit.js';
import { DESIGNS, sanitizeOptions } from '../data/homestead.js';

/**
 * Houses on the homestead plots (Part 22), drawn with the same kit as the towns: clapboard frame houses from
 * buildBuilding (one or two storeys, porch or balcony, the villa with a corner tower), a log cabin of chinked
 * logs with a stone chimney, an adobe house with a ramada, and an open-fronted carriage shed. While the crew works,
 * buildSite() draws the stage reached: the plot staked out with string lines, then the floor and the framing
 * (studs, plates and rafters, or the first courses of logs or adobe bricks), then the house closed in, unpainted,
 * behind scaffolding. Every builder works in the house's own frame (front at +Z, the floor at the site's y).
 */
export const TUNING = { logR: 0.16, logRows: 8, studGap: 0.6, scaffold: true };

/**
 * Peeled, hewn logs for the cabin (a warm tan with grain running along each log and a few checks), added to a kit
 * once. Cylinders map u round the log and v along it, so the grain is drawn down the canvas.
 */
export function ensureLogMaterial(kit) {
  if (kit.materials.logs || typeof document === 'undefined') return 'logs';
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
  let s = 91; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  x.fillStyle = '#9c7248'; x.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 70; i++) { const px = R() * 128, w = 1 + R() * 3, l = 60 + R() * 70; x.fillStyle = `rgba(${R() < 0.5 ? '70,45,25' : '190,150,105'},${0.15 + R() * 0.25})`; x.fillRect(px, 0, w, 256); x.fillRect(px + (R() - 0.5) * 4, R() * 256, w, l); }
  for (let i = 0; i < 6; i++) { const px = R() * 128, py = R() * 200; x.strokeStyle = 'rgba(40,25,12,0.7)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (R() - 0.5) * 6, py + 20 + R() * 50); x.stroke(); }
  for (let i = 0; i < 5; i++) { const px = R() * 128, py = R() * 256, r = 2 + R() * 4; x.fillStyle = 'rgba(60,35,18,0.6)'; x.beginPath(); x.ellipse(px, py, r, r * 1.8, 0, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.metres = 1.2;
  kit.tex.logs = t; kit.materials.logs = new THREE.MeshStandardMaterial({ map: t, roughness: 0.88, metalness: 0, envMapIntensity: 0.5 });
  return 'logs';
}

/** The ground under a footprint: the highest corner (floors never sink) and the lowest (for the foundation). */
export function siteLevels(T, x, z, yaw, w, d, front = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw); let hi = -Infinity, lo = Infinity;
  for (const [a, b] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2 + front], [w / 2, d / 2 + front], [0, 0], [0, d / 2 + front], [0, -d / 2]]) {
    const px = x + a * c + b * s, pz = z - a * s + b * c, h = T.getHeightAt(px, pz);
    hi = Math.max(hi, h); lo = Math.min(lo, h);
  }
  return { hi, lo };
}
/** Stone under the floor where the ground falls away. */
function foundation(L, w, d, drop, extraFront = 0) {
  if (drop > 0.06) L.box('stone', w + 0.3, drop + 0.35, d + extraFront + 0.2, 0, -drop / 2 + 0.05, extraFront / 2);
}
const porchOf = (design, o) => o.porch !== 'none' && DESIGNS[design].builder !== 'shed';

// ---------------------------------------------------------------- finished houses
/**
 * A finished house. site: { id, x, y, z, yaw, drop }; returns the building info the towns system understands
 * (doors, inside box, lamps, chimneys), plus garage { pos, yaw } for the carriage shed.
 */
export function buildFinished(B, site, design, opts, { signs = null, shell = false } = {}) {
  const D = DESIGNS[design], o = sanitizeOptions(design, opts);
  let info;
  if (D.builder === 'frame') {
    const spec = {
      id: site.id, kind: 'house', x: site.x, y: site.y, z: site.z, yaw: site.yaw, w: D.w, d: D.d, stories: D.stories || 1,
      paint: shell ? 'wood' : o.paint, roof: o.roof || 'gableSide', interior: !shell, chimney: o.chimney !== 'no', porch: o.porch !== 'none',
      balcony: (D.stories || 1) > 1 && o.porch !== 'none', door: { x: D.w > 11 ? -1.4 : -1.2, w: 1.3 }, windows: D.w > 11 ? 3 : 2, inner: o.inner || 'wallpaper',
      shutters: o.shutters !== 'none' ? o.shutters : undefined, trim: o.trim && o.trim !== 'auto' && !shell ? o.trim : undefined, lamps: !shell,
    };
    if (o.shutters === 'none' || shell) spec.shutters = 'none'; // the painters hang the shutters last
    info = buildBuilding(B, spec, signs);
    if (D.tower) tower(info.local, D, spec, shell);
  } else if (D.builder === 'log') info = logCabin(B, site, D, o, shell);
  else if (D.builder === 'adobe') {
    info = adobeBuilding(B, { id: site.id, kind: 'house', x: site.x, y: site.y, z: site.z, yaw: site.yaw, w: D.w, d: D.d, h: 2.9, interior: !shell, windows: 2, home: true }, signs);
    if (o.porch !== 'none') { ramada(info.local, 0, D.d / 2 + 1.7, D.w - 1, 2.8, 2.5); info.porch = { y: 0, d: 2.8 }; }
  } else info = carriageShed(B, site, D, o);
  foundation(info.local, D.w, D.d, site.drop || 0, porchOf(design, o) && D.builder !== 'adobe' ? 2.6 : 0);
  if (!shell && o.yard && o.yard !== 'none') yard(info.local, D, o.yard);
  info.design = design;
  return info;
}

/** The villa's corner tower: a square turret rising past the eaves with a steep pyramid roof and a finial. */
function tower(L, D, spec, shell) {
  const s = 2.6, x = D.w / 2 - s / 2 + 0.2, z = D.d / 2 - s / 2 + 0.2, F = 0.3, H = (D.stories || 1) * 3.2 + 2.4, paint = spec.paint;
  L.solid(paint, s, H, s, x, F + H / 2, z);
  for (let k = 1; k <= 3; k++) L.box(shell ? 'trim' : spec.trim || 'trimWhite', s + 0.06, 0.12, s + 0.06, x, F + k * 3.2 - 0.06, z);
  for (const [dx, dz, ry] of [[0, s / 2, 0], [s / 2, 0, Math.PI / 2]]) {
    if (hasPiece('win6')) L.piece('win6', x + dx, F + 2 * 3.2 + 1.2, z + dz, { ry, sx: 0.8, sy: 0.85, trim: spec.trim || 'trimWhite' });
    else L.box('glass', 0.8, 1.1, 0.04, x + dx, F + 2 * 3.2 + 1.2, z + dz, { ry });
  }
  const roof = new THREE.ConeGeometry(s * 0.82, 2.6, 4, 1); roof.rotateY(Math.PI / 4);
  L.geo('shingle', roof, x, F + H + 1.3, z);
  L.cyl('iron', 0.03, 0.01, 0.7, x, F + H + 2.55, z, {}, 6);
}

/** The log cabin: notched corners, chinking, a plank door and two windows, a stone chimney, a porch on log posts. */
function logCabin(B, site, D, o, shell) {
  const L = frame(B, site.x, site.y, site.z, site.yaw), w = D.w, d = D.d, r = TUNING.logR, rows = TUNING.logRows, step = r * 2 * 0.92, F = 0.35, LOG = B.kit.materials.logs ? 'logs' : 'barkOak';
  const info = { id: site.id, kind: 'house', spec: { id: site.id, kind: 'house', w, d, yaw: site.yaw, door: { x: -1.2, w: 1.1 } }, local: L, doors: [], lamps: [], chimneys: [], windows: [], front: L.world(0, 0, d / 2) };
  L.solid('stone', w + 0.4, F, d + 0.4, 0, F / 2, 0, { surface: 'stone' });
  if (!shell) L.box('floorboards', w - 4 * r, 0.02, d - 4 * r, 0, F + 0.01, 0);
  const H = rows * step, door = { x: -1.2, w: 1.1, h: 2.1 }, winY = [0.85, 2.05], wins = { front: [1.4], side: [0] };
  // a wall: logs from a to b along its axis, with gaps where openings cross a row; the chinking panel behind doubles as the collider
  const wall = (axis, pos, len, rowOff, openings) => {
    for (let i = 0; i < rows; i++) {
      const y = F + r + i * step + rowOff; if (y > F + H) continue;
      let cuts = [[-len / 2 - 0.28, len / 2 + 0.28]];
      for (const op of openings) if (y + r * 0.6 > F + op.y0 && y - r * 0.6 < F + op.y1) cuts = cuts.flatMap(([a, b]) => (op.a > a && op.b < b ? [[a, op.a], [op.b, b]] : [[a, b]]));
      for (const [a, b] of cuts) {
        if (b - a < 0.15) continue;
        if (axis === 'x') L.cyl(LOG, r, r, b - a, a, y, pos, { rz: -Math.PI / 2 }, 8);
        else L.cyl(LOG, r, r, b - a, pos, y, a, { rx: Math.PI / 2 }, 8);
        for (const e of [a, b]) if (Math.abs(Math.abs(e) - len / 2 - 0.28) < 0.01) { if (axis === 'x') L.cyl('logEnd', r * 0.98, r * 0.98, 0.01, e - (e < 0 ? 0.005 : -0.005), y, pos, { rz: -Math.PI / 2 }, 8); else L.cyl('logEnd', r * 0.98, r * 0.98, 0.01, pos, y, e, { rx: Math.PI / 2 }, 8); }
      }
    }
    // chinking and collider: panels around the openings
    let spans = [[-len / 2, len / 2]];
    const T = r * 1.1;
    for (const op of openings) spans = spans.flatMap(([a, b]) => (op.a > a && op.b < b ? [[a, op.a], [op.b, b]] : [[a, b]]));
    const put = (a, b, y0, y1) => { if (b - a < 0.05 || y1 - y0 < 0.05) return; if (axis === 'x') L.solid('plaster', b - a, y1 - y0, T, (a + b) / 2, (y0 + y1) / 2, pos); else L.solid('plaster', T, y1 - y0, b - a, pos, (y0 + y1) / 2, (a + b) / 2); };
    for (const [a, b] of spans) put(a, b, F, F + H);
    for (const op of openings) { put(op.a, op.b, F + op.y1, F + H); if (op.y0 > 0.05) put(op.a, op.b, F, F + op.y0); }
  };
  const fz = d / 2 - r, sx = w / 2 - r;
  const frontOps = [{ a: door.x - door.w / 2, b: door.x + door.w / 2, y0: 0, y1: door.h }, ...wins.front.map((x) => ({ a: x - 0.5, b: x + 0.5, y0: winY[0], y1: winY[1] }))];
  const sideOps = wins.side.map((z) => ({ a: z - 0.45, b: z + 0.45, y0: winY[0], y1: winY[1] }));
  wall('x', fz, w - 2 * r, 0, frontOps); wall('x', -fz, w - 2 * r, 0, []);
  wall('z', sx, d - 2 * r, step / 2, sideOps); wall('z', -sx, d - 2 * r, step / 2, sideOps);
  // window and door casings, glass (a kit sash when it's loaded)
  for (const x of wins.front) cabinWindow(L, x, F + 1.45, d / 2 - 0.02, 0, shell);
  for (const z of wins.side) for (const s of [-1, 1]) cabinWindow(L, s * (w / 2 - 0.02), F + 1.45, z, s * Math.PI / 2, shell);
  for (const s of [-1, 1]) L.box('wood', 0.12, door.h, 0.34, door.x + s * (door.w / 2 + 0.06), F + door.h / 2, fz);
  L.box('wood', door.w + 0.36, 0.14, 0.34, door.x, F + door.h + 0.07, fz);
  if (shell) L.box('wood', door.w, door.h, 0.05, door.x, F + door.h / 2, d / 2 - 0.1);
  else info.doors.push({ hinge: L.world(door.x - door.w / 2, F, d / 2 - 0.1), yaw: site.yaw, w: door.w, h: door.h, batwing: false, local: { x: door.x, z: d / 2 }, floor: F });
  // ceiling (stops the camera) and the roof: gable ends of boards, shingles, a ridge board
  const top = F + H, ceil = Math.min(H, 2.45);
  if (!shell) { L.box('wood', w - 4 * r, 0.08, d - 4 * r, 0, F + ceil, 0); L.col(w, 0.3, d, 0, F + ceil + 0.12, 0); info.inside = { w: w - 4 * r, d: d - 4 * r, h: ceil, y: F }; }
  const across = (o.roof || 'gableSide') === 'gableSide', span = across ? d : w, run = across ? w : d, rise = span / 2 * 0.62, ov = 0.45;
  const slope = Math.atan2(rise, span / 2), len = Math.hypot(span / 2, rise) + ov;
  for (const s of [-1, 1]) {
    if (across) L.box('shingle', run + ov * 2 + 0.5, 0.1, len, 0, top + rise / 2, s * (span / 4 + ov / 2 * Math.cos(slope)), { rx: s * slope });
    else L.box('shingle', len, 0.1, run + ov * 2 + 0.5, s * (span / 4 + ov / 2 * Math.cos(slope)), top + rise / 2, 0, { rz: -s * slope });
  }
  const gable = (sgn) => { const sh = new THREE.Shape(); sh.moveTo(-span / 2, 0); sh.lineTo(span / 2, 0); sh.lineTo(0, rise); sh.closePath(); const g = new THREE.ShapeGeometry(sh); if (sgn < 0) g.rotateY(Math.PI); return g; };
  if (across) { L.geo('grey', gable(1).rotateY(Math.PI / 2), w / 2 - 0.02, top, 0); L.geo('grey', gable(1).rotateY(-Math.PI / 2), -w / 2 + 0.02, top, 0); }
  else { L.geo('grey', gable(1), 0, top, d / 2 - 0.02); L.geo('grey', gable(-1), 0, top, -d / 2 + 0.02); }
  info.ridge = top + rise;
  // a stone chimney against the left gable wall
  if (o.chimney !== 'no') {
    const cx = -w / 2 - 0.45, chTop = top + rise + 0.6;
    L.solid('stone', 0.9, chTop - 0.1, 1.2, cx, (chTop + 0.1) / 2, 0, { surface: 'stone' }); L.box('stone', 1.0, 0.18, 1.3, cx, chTop, 0);
    info.chimneys.push(L.world(cx, chTop + 0.3, 0));
  }
  // the porch: a deck, three log posts and a shingled lean-to roof
  if (o.porch !== 'none') {
    const pd = 2.2, py = 0.25;
    L.solid('wood', w + 0.4, py, pd, 0, py / 2, d / 2 + pd / 2);
    const ph = 2.4;
    for (const x of [-w / 2 + 0.25, door.x + door.w / 2 + 0.6, w / 2 - 0.25]) { L.cyl(LOG, 0.11, 0.1, ph, x, py, d / 2 + pd - 0.15, {}, 8); L.col(0.2, ph, 0.2, x, py + ph / 2, d / 2 + pd - 0.15); }
    L.box(LOG, w + 0.5, 0.18, 0.2, 0, py + ph, d / 2 + pd - 0.15);
    const a = 0.22, rl = pd + 0.4;
    L.box('shingle', w + 0.7, 0.08, rl / Math.cos(a), 0, py + ph + 0.2, d / 2 + rl / 2 - 0.15, { rx: a });
    if (!shell) { lantern(L, w / 2 - 0.4, py + ph - 0.7, d / 2 + pd - 0.35); info.lamps.push(L.world(w / 2 - 0.4, py + ph - 0.7, d / 2 + pd - 0.35)); }
    info.porch = { y: py, d: pd };
  }
  info.top = top; info.height = info.ridge; info.trim = 'wood';
  B.objects++;
  return info;
}
function cabinWindow(L, x, y, z, ry, shell) {
  const t = { ry }, off = (dx, dy, dz) => { const c = Math.cos(ry), s = Math.sin(ry); return [x + dx * c + dz * s, y + dy, z - dx * s + dz * c]; };
  if (!shell && hasPiece('win6')) { L.piece('win6', x, y, z, { ry, sx: 0.95 / 0.95, sy: 1.15 / 1.35, trim: 'trimBrown' }); L.piece('win_in', ...off(0, 0, -0.3), { ry: ry + Math.PI, sy: 1.15 / 1.35 }); return; }
  L.box('glass', 0.92, 1.12, 0.03, ...off(0, 0, 0), t);
  for (const s of [-1, 1]) L.box('wood', 0.08, 1.24, 0.1, ...off(s * 0.5, 0, 0.03), t);
  L.box('wood', 1.1, 0.08, 0.12, ...off(0, 0.6, 0.03), t); L.box('wood', 1.1, 0.08, 0.16, ...off(0, -0.6, 0.05), t);
}

/** The carriage shed: board walls on three sides, posts across the open front, a gable roof; room for a vehicle. */
function carriageShed(B, site, D, o) {
  const L = frame(B, site.x, site.y, site.z, site.yaw), w = D.w, d = D.d, H = 3.2, paint = o.paint || 'paintRed';
  const info = { id: site.id, kind: 'shed', spec: { id: site.id, kind: 'shed', w, d, yaw: site.yaw }, local: L, doors: [], lamps: [], chimneys: [], windows: [], front: L.world(0, 0, d / 2) };
  L.box('sawdust', w - 0.3, 0.04, d - 0.3, 0, 0.02, 0);
  L.solid(paint, w, H, 0.15, 0, H / 2, -d / 2 + 0.075);
  for (const s of [-1, 1]) L.solid(paint, 0.15, H, d, s * (w / 2 - 0.075), H / 2, 0);
  for (const x of [-w / 2 + 0.1, 0, w / 2 - 0.1]) if (x !== 0 || w > 9) { L.box('trimWhite', 0.18, H, 0.18, x, H / 2, d / 2 - 0.09); L.col(0.2, H, 0.2, x, H / 2, d / 2 - 0.09); }
  L.box('trimWhite', w + 0.2, 0.25, 0.2, 0, H - 0.12, d / 2 - 0.1);
  const span = d, rise = span / 2 * 0.55, ov = 0.4, slope = Math.atan2(rise, span / 2), len = Math.hypot(span / 2, rise) + ov;
  for (const s of [-1, 1]) L.box('shingle', w + ov * 2, 0.1, len, 0, H + rise / 2, s * (span / 4 + ov / 2 * Math.cos(slope)), { rx: s * slope });
  const sh = new THREE.Shape(); sh.moveTo(-span / 2, 0); sh.lineTo(span / 2, 0); sh.lineTo(0, rise); sh.closePath();
  for (const s of [-1, 1]) { const g = new THREE.ShapeGeometry(sh); g.rotateY(s * Math.PI / 2); L.geo(paint, g, s * w / 2, H, 0); }
  L.box('wood', 0.1, 1.6, 2.6, -w / 2 + 0.25, 1.6, -0.5); // a rack of tools and harness on the side wall
  for (let k = 0; k < 4; k++) L.box('iron', 0.05, 0.6, 0.05, -w / 2 + 0.3, 1.5, -1.4 + k * 0.6);
  lantern(L, 0, H - 0.6, -d / 2 + 0.4); info.lamps.push(L.world(0, H - 0.6, -d / 2 + 0.4));
  info.garage = { pos: L.world(0, 0, 0.6), yaw: site.yaw + Math.PI / 2 };
  info.top = H; info.height = H + rise; info.trim = 'trimWhite';
  B.objects++;
  return info;
}

/** A yard in front: a white picket fence with a gate, a split-rail fence, or a fence and a bed of flowers. */
function yard(L, D, kind) {
  const pd = D.builder === 'adobe' ? 3 : D.builder === 'shed' ? 0 : 2.6, z0 = D.d / 2 + pd + 3.2, hw = D.w / 2 + 1.6, gate = 0.6;
  const run = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), ry = -Math.atan2(bz - az, bx - ax), n = Math.max(1, Math.round(len / (kind === 'rail' ? 2.4 : 0.13)));
    if (kind === 'rail') {
      for (let i = 0; i <= n; i++) { const t = i / n; L.cyl('barkOak', 0.07, 0.07, 1.15, ax + (bx - ax) * t, 0, az + (bz - az) * t, {}, 6); }
      for (const h of [0.5, 0.95]) L.box('grey', len, 0.1, 0.1, (ax + bx) / 2, h, (az + bz) / 2, { ry, rx: 0.1 });
    } else {
      for (let i = 0; i <= n; i++) { const t = i / n; L.box('paintWhite', 0.07, 0.95, 0.025, ax + (bx - ax) * t, 0.47, az + (bz - az) * t, { ry }); }
      for (const h of [0.3, 0.75]) L.box('paintWhite', len, 0.06, 0.03, (ax + bx) / 2, h, (az + bz) / 2 - 0.02 * Math.cos(ry), { ry });
      for (const t of [0, 1]) L.box('paintWhite', 0.12, 1.1, 0.12, ax + (bx - ax) * t, 0.55, az + (bz - az) * t);
    }
    L.col(len, 1.0, 0.12, (ax + bx) / 2, 0.5, (az + bz) / 2, { ry, tag: 'fence' });
  };
  const back = D.d / 2 - 0.3;
  run(-hw, back, -hw, z0); run(hw, back, hw, z0);
  run(-hw, z0, -gate, z0); run(gate, z0, hw, z0);
  if (kind === 'garden') for (const s of [-1, 1]) {
    L.box('wood', hw - gate - 0.6, 0.12, 1.0, s * (gate + (hw - gate) / 2), 0.06, z0 - 0.8);
    for (let i = 0; i < 9; i++) { const x = s * (gate + 0.4 + i * (hw - gate - 0.8) / 8); L.box(i % 3 === 0 ? 'chili' : i % 3 === 1 ? 'pine' : 'hay', 0.22, 0.28 + (i % 2) * 0.1, 0.22, x, 0.26, z0 - 0.8 + (i % 2 ? 0.2 : -0.2)); }
  }
}

// ---------------------------------------------------------------- the work in progress
/**
 * The site at a stage: 'staked' (stakes, string lines, stone and lumber stacked), 'frame' (the floor and the
 * skeleton) or 'shell' (closed in, unpainted, scaffolding). Returns { workers: [{ pos, yaw, pose }], noise }.
 */
export function buildSite(B, site, design, opts, stage, { signs = null } = {}) {
  const D = DESIGNS[design], o = sanitizeOptions(design, opts), w = D.w, d = D.d, L = frame(B, site.x, site.y, site.z, site.yaw);
  const out = { workers: [], noise: L.world(0, 1.2, d / 2 + 1), info: null };
  // the builders' yard beside the plot: stacked lumber, sawhorses, a keg of nails
  const lx = w / 2 + 2.2, lz = d / 2 + 1.2;
  for (let k = 0; k < 5; k++) L.box(D.builder === 'adobe' ? 'adobe' : 'wood', 3.6, 0.09, 0.9, lx, 0.06 + k * 0.1, lz, { ry: Math.PI / 2 + (k % 2) * 0.03 });
  L.col(1.0, 0.6, 3.6, lx, 0.3, lz);
  for (const s of [-1, 1]) { const sx = lx - 1.6, sz = lz + s * 0.9; L.box('wood', 1.1, 0.08, 0.1, sx, 0.62, sz); for (const t of [-1, 1]) L.box('wood', 0.06, 0.66, 0.06, sx + t * 0.45, 0.31, sz, { rz: t * 0.18 }); }
  L.box('wood', 1.6, 0.04, 0.22, lx - 1.6, 0.68, lz, { ry: 0.1 }); // a board across the sawhorses
  L.cyl('barkOak', 0.24, 0.22, 0.6, lx - 0.4, 0, lz - 2.2, {}, 10);
  out.workers.push({ pos: L.world(lx - 1.6, 0, lz + 0.4), yaw: site.yaw + Math.PI / 2, pose: 'idle' });
  if (stage === 'staked') {
    const c = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
    for (const [x, z] of c) { L.box('wood', 0.06, 0.6, 0.06, x, 0.3, z); L.box('trimRed', 0.07, 0.08, 0.07, x, 0.58, z); }
    for (let i = 0; i < 4; i++) { const [ax, az] = c[i], [bx, bz] = c[(i + 1) % 4], len = Math.hypot(bx - ax, bz - az); L.box('paintWhite', len, 0.012, 0.012, (ax + bx) / 2, 0.42, (az + bz) / 2, { ry: -Math.atan2(bz - az, bx - ax) }); }
    for (let k = 0; k < 8; k++) L.box('stone', 0.5, 0.3, 0.4, -w / 2 - 1.5 + (k % 4) * 0.55, 0.15 + Math.floor(k / 4) * 0.3, -d / 2 + 0.6, { ry: k * 0.7 });
    out.workers.push({ pos: L.world(-w / 2 + 1, 0, d / 2 + 0.6), yaw: site.yaw + Math.PI, pose: 'skin' });
    return out;
  }
  if (stage === 'frame') {
    const F = D.builder === 'adobe' ? 0.15 : 0.3;
    foundation(L, w, d, site.drop || 0, 0);
    L.solid(D.builder === 'adobe' ? 'adobe' : 'stone', w, F, d, 0, F / 2, 0, { surface: 'stone' });
    if (D.builder === 'log') { // the first courses
      const r = TUNING.logR;
      const LOG = B.kit.materials.logs ? 'logs' : 'barkOak';
      for (let i = 0; i < 3; i++) { const y = F + r + i * r * 1.84; L.cyl(LOG, r, r, w + 0.5, -w / 2 - 0.25, y, d / 2 - r, { rz: -Math.PI / 2 }, 8); L.cyl(LOG, r, r, w + 0.5, -w / 2 - 0.25, y, -d / 2 + r, { rz: -Math.PI / 2 }, 8); for (const s of [-1, 1]) L.cyl(LOG, r, r, d + 0.5, s * (w / 2 - r), y + r * 0.92, -d / 2 - 0.25, { rx: Math.PI / 2 }, 8); }
      out.workers.push({ pos: L.world(1.5, F, d / 2 + 1.2), yaw: site.yaw + Math.PI, pose: 'idle' });
      return out;
    }
    if (D.builder === 'adobe') { // half-height brick walls drying in the sun
      for (const [sx, sz, ww, dd] of [[0, d / 2 - 0.2, w, 0.4], [0, -d / 2 + 0.2, w, 0.4], [w / 2 - 0.2, 0, 0.4, d], [-w / 2 + 0.2, 0, 0.4, d]]) L.solid('adobe', ww, 1.2, dd, sx, F + 0.6, sz, { surface: 'stone' });
      for (let k = 0; k < 24; k++) L.box('adobe', 0.38, 0.1, 0.22, -w / 2 - 2 + (k % 6) * 0.42, 0.05 + Math.floor(k / 6) * 0.11, d / 2 + 2.5);
      out.workers.push({ pos: L.world(-w / 2 - 1.2, 0, d / 2 + 2.0), yaw: site.yaw, pose: 'skin' });
      return out;
    }
    // frame and shed: studs on every wall, top plates, joists for an upper floor, rafters
    const st = D.stories || 1, Hs = D.builder === 'shed' ? 3.2 : 3.2 * st, gap = TUNING.studGap;
    const studs = (ax, az, bx, bz) => { const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / gap)); for (let i = 0; i <= n; i++) { const t = i / n; L.box('wood', 0.05, Hs, 0.1, ax + (bx - ax) * t, F + Hs / 2, az + (bz - az) * t, { ry: -Math.atan2(bz - az, bx - ax) }); } L.box('wood', len, 0.08, 0.1, (ax + bx) / 2, F + Hs + 0.04, (az + bz) / 2, { ry: -Math.atan2(bz - az, bx - ax) }); };
    studs(-w / 2, d / 2, w / 2, d / 2); studs(-w / 2, -d / 2, w / 2, -d / 2); studs(-w / 2, -d / 2, -w / 2, d / 2); studs(w / 2, -d / 2, w / 2, d / 2);
    for (let k = 1; k < st; k++) for (let i = 0; i <= Math.round(w / 0.8); i++) L.box('wood', 0.06, 0.2, d, -w / 2 + i * w / Math.round(w / 0.8), F + k * 3.2, 0);
    const across = D.builder === 'shed' || (o.roof || 'gableSide') === 'gableSide', span = across ? d : w, run = across ? w : d, rise = span / 2 * (D.builder === 'shed' ? 0.55 : 0.6), slope = Math.atan2(rise, span / 2), half = Math.hypot(span / 2, rise);
    const n = Math.round(run / 0.8);
    for (let i = 0; i <= n; i++) {
      const u = -run / 2 + i * run / n;
      for (const s of [-1, 1]) {
        if (across) L.box('wood', 0.05, 0.12, half, u, F + Hs + rise / 2, s * span / 4, { rx: s * slope });
        else L.box('wood', half, 0.12, 0.05, s * span / 4, F + Hs + rise / 2, u, { rz: -s * slope });
      }
    }
    if (across) L.box('wood', run, 0.18, 0.05, 0, F + Hs + rise, 0); else L.box('wood', 0.05, 0.18, run, 0, F + Hs + rise, 0);
    // a ladder up to the plates
    for (let k = 0; k < 10; k++) L.box('wood', 0.5, 0.04, 0.04, -w / 2 + 1, F + 0.3 + k * 0.32, d / 2 + 0.6);
    for (const s of [-1, 1]) L.box('wood', 0.05, 3.4, 0.05, -w / 2 + 1 + s * 0.25, F + 1.6, d / 2 + 0.5, { rx: -0.25 });
    out.workers.push({ pos: L.world(1.2, F, 0.5), yaw: site.yaw, pose: 'skin' }, { pos: L.world(-w / 2 + 1.5, 0, d / 2 + 1.4), yaw: site.yaw + Math.PI, pose: 'idle' });
    return out;
  }
  // shell: the house closed in but unpainted, with scaffolding along the front
  out.info = buildFinished(B, site, design, opts, { signs, shell: true });
  const Hs = D.builder === 'frame' ? 3.2 * (D.stories || 1) : 2.8;
  if (TUNING.scaffold && D.builder !== 'shed') {
    const sz = d / 2 + (porchOf(design, o) && D.builder !== 'adobe' ? 2.6 : 0) + 0.7;
    for (let i = 0; i <= Math.round(w / 2.5); i++) { const x = -w / 2 + i * w / Math.round(w / 2.5); for (const dz of [0, 0.9]) L.box('wood', 0.08, Hs + 1.2, 0.08, x, (Hs + 1.2) / 2, sz + dz); }
    for (const h of [Hs * 0.5, Hs]) { L.box('wood', w + 0.4, 0.05, 1.0, 0, h, sz + 0.45); L.box('wood', w + 0.4, 0.06, 0.06, 0, h + 0.9, sz + 0.9); }
  }
  out.workers.push({ pos: L.world(w / 4, 0, d / 2 + 3.6), yaw: site.yaw + Math.PI, pose: 'idle' });
  return out;
}
