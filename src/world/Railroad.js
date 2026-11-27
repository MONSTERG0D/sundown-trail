import * as THREE from 'three';
import System from '../core/System.js';
import { WORLD, WORLD_SEED } from '../data/world.js';
import { createKit, PropBuilder } from './props/Kit.js';
import { rng, crate, barrel } from './props/Builders.js';
import { frame } from '../town/Buildings.js';
import { RailLine, RAIL_TOP, TRACK } from '../transport/Track.js';

/**
 * The railroad (Part 18). Lays standard-gauge track on the beds the terrain carved for WORLD.railways: a ballast
 * shoulder, one instanced mesh of cross ties, steel rails swept along the line, a timber trestle where the Saltmesa
 * branch crosses the river, and the three stations (platform, depot with a painted name board, water tower, semaphore
 * signal, baggage carts and freight). The line API (line(id) → RailLine) is what trains run on.
 */
export const TUNING = {
  ...TRACK, railHead: 0.075, tieSpacing: 0.62, tieLength: 2.6, tieWidth: 0.24,
  ballastHalfTop: 1.7, ballastHalfBase: 2.5, platformLength: 46, platformWidth: 4.5, platformHeight: 0.95,
  platformOffset: 1.75,
};

export { RailLine, RAIL_TOP };

const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _one = new THREE.Vector3(1, 1, 1);

function boardTexture(text, sub) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 192;
  const x = c.getContext('2d');
  x.fillStyle = '#efe4c8'; x.fillRect(0, 0, 1024, 192);
  x.strokeStyle = '#2a2018'; x.lineWidth = 14; x.strokeRect(10, 10, 1004, 172);
  x.fillStyle = '#2a2018'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 92px Rye, Georgia, serif'; x.fillText(text.toUpperCase(), 512, sub ? 84 : 98);
  if (sub) { x.font = 'italic 34px Georgia, serif'; x.fillText(sub, 512, 152); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function gravelTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), R = rng(WORLD_SEED ^ 0x7a11);
  x.fillStyle = '#6d655c'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const l = 60 + R() * 90; x.fillStyle = `rgb(${l},${l * 0.95},${l * 0.88})`; x.beginPath(); x.ellipse(R() * 256, R() * 256, 1.5 + R() * 3.5, 1 + R() * 2.5, R() * 3, 0, 7); x.fill(); }
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(40,30,20,${R() * 0.4})`; x.fillRect(R() * 256, R() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Sweeps a closed 2D profile (in the plane across the line: [across, up] pairs) along a line. */
export function sweep(line, profile, offset = 0, every = 1, from = 0, to = line.n - 1) {
  const pos = [], nor = [], uv = [], idx = [], m = profile.length;
  let rows = 0;
  for (let i = from; i <= to; i += every) {
    const k = Math.min(i, line.n - 1), a = Math.max(0, k - 1), b = Math.min(line.n - 1, k + 1);
    const dx = line.xs[b] - line.xs[a], dz = line.zs[b] - line.zs[a], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    for (let j = 0; j < m; j++) {
      const [ac, up] = profile[j], o = ac + offset;
      pos.push(line.xs[k] + nx * o, line.ys[k] + up, line.zs[k] + nz * o);
      const [pa, pb] = [profile[(j + m - 1) % m], profile[(j + 1) % m]], tx = pb[0] - pa[0], ty = pb[1] - pa[1], tl = Math.hypot(tx, ty) || 1;
      nor.push(nx * (ty / tl), -tx / tl, nz * (ty / tl));
      uv.push(j / (m - 1), line.s[k] / 2);
    }
    rows++;
    if (k === line.n - 1) break;
  }
  for (let r = 0; r < rows - 1; r++) for (let j = 0; j < m - 1; j++) { const a = r * m + j, b = a + m; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export default class Railroad extends System {
  constructor(game) {
    super(game);
    this.lines = new Map(); this.stations = []; this.colliders = []; this.stats = { ties: 0, tris: 0, stations: 0, trestles: 0 };
  }

  async init() {
    const g = this.game, T = g.get('terrain');
    if (!T?.rails?.length) { console.info('[railroad] no rail beds in the terrain; skipped'); return; }
    this.terrain = T;
    for (const r of T.rails) this.lines.set(r.id, new RailLine(r.id, r.points));
    this.group = new THREE.Group(); this.group.name = 'Railroad'; g.scene.add(this.group);
    this.kit = createKit(WORLD_SEED);
    this.kit.materials.glass = new THREE.MeshStandardMaterial({ color: 0x1d2630, roughness: 0.15, metalness: 0.3, envMapIntensity: 1.2 });
    this._track();
    for (const br of T.railBridges || []) this._trestle(br);
    this._buildStations();
    for (const c of this._B.colliders) this.colliders.push(g.physics.addCollider(c));
    const grp = new THREE.Group(); grp.name = 'Railroad structures';
    this.stats.tris += this._B.build(grp, 'railroad'); this.group.add(grp);
    g.debug?.addTuning?.('Railroad', TUNING);
    console.info(`[railroad] ${this.lines.size} lines, ${Math.round([...this.lines.values()].reduce((a, l) => a + l.length, 0))} m of track, ${this.stats.ties} ties, ${this.stations.length} stations, ${this.stats.trestles} trestles`);
  }

  // ---------------------------------------------------------------- API
  /** @returns {RailLine|null} */
  line(id) { return this.lines.get(id) || null; }
  station(id) { return this.stations.find((s) => s.id === id) || null; }
  /** Nearest track to a point: { line, s, distance } or null. */
  nearestTrack(x, z) {
    let best = null;
    for (const l of this.lines.values()) { const r = l.nearest(x, z); if (!best || r.distance < best.distance) best = { line: l, s: r.s, distance: r.distance }; }
    return best;
  }

  // ---------------------------------------------------------------- track
  _track() {
    const T = TUNING, B = (this._B = new PropBuilder(this.kit));
    const gravel = gravelTexture(); gravel.repeat.set(1, 1);
    const ballastMat = new THREE.MeshStandardMaterial({ map: gravel, roughness: 1, envMapIntensity: 0.3 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x5b534c, roughness: 0.35, metalness: 0.85, envMapIntensity: 0.8 });
    const tieMat = this.kit.materials.grey;
    const bt = T.ballastTop, h = T.railHeight, hw = T.railHead / 2;
    const ballastP = [[-T.ballastHalfBase, -0.25], [-T.ballastHalfTop, bt - 0.02], [T.ballastHalfTop, bt - 0.02], [T.ballastHalfBase, -0.25]];
    const railP = [[-hw * 1.9, 0], [-hw * 1.9, 0.02], [-hw * 0.35, 0.03], [-hw * 0.4, h - 0.045], [-hw, h - 0.04], [-hw, h], [hw, h], [hw, h - 0.04], [hw * 0.4, h - 0.045], [hw * 0.35, 0.03], [hw * 1.9, 0.02], [hw * 1.9, 0]];
    let ties = 0;
    const lines = [...this.lines.values()];
    for (const l of lines) ties += Math.floor(l.length / T.tieSpacing) + 1;
    const tieGeo = new THREE.BoxGeometry(T.tieLength, T.tieHeight, T.tieWidth);
    const tiesMesh = new THREE.InstancedMesh(tieGeo, tieMat, ties); tiesMesh.name = 'rail ties'; tiesMesh.receiveShadow = true; tiesMesh.castShadow = false;
    const R = rng(WORLD_SEED ^ 0x51e5);
    let k = 0;
    for (const l of lines) {
      // rails ride RAIL_TOP above the bed; the swept parts are built relative to the rail top
      const below = -(bt + T.tieHeight + h), bedLine = { ...l, ys: l.ys.map((y) => y + below), n: l.n, s: l.s, xs: l.xs, zs: l.zs };
      const ballast = new THREE.Mesh(sweep(bedLine, ballastP), ballastMat); ballast.receiveShadow = true; ballast.name = `${l.id} ballast`; this.group.add(ballast);
      const railLine = { ...bedLine, ys: l.ys.map((y) => y - h) };
      for (const side of [-1, 1]) {
        const m = new THREE.Mesh(sweep(railLine, railP, side * T.gauge / 2), steel); m.castShadow = true; m.receiveShadow = true; m.name = `${l.id} rail`; this.group.add(m);
      }
      for (let s = 0; s < l.length; s += T.tieSpacing) {
        l.at(s, _p, _d);
        _e.set(0, Math.atan2(-_d.z, _d.x) + Math.PI / 2 + (R() - 0.5) * 0.04, 0, 'YXZ'); _q.setFromEuler(_e);
        _p.y -= h + T.tieHeight / 2;
        tiesMesh.setMatrixAt(k++, _m.compose(_p, _q, _one));
      }
      // a milepost every 400 m and a whistle post before each station
      for (let s = 200; s < l.length - 50; s += 400) this._post(B, l, s, 'mile');
      // buffer stops where a line ends inside the map
      for (const end of [0, l.length]) {
        l.at(end, _p, _d);
        const joined = lines.some((o) => o !== l && o.nearest(_p.x, _p.z).distance < 4); // a switch, not the end of the line
        if (!joined && Math.abs(_p.x) < WORLD.wall && Math.abs(_p.z) < WORLD.wall) this._buffer(B, l, end === 0 ? 1.5 : l.length - 1.5, end === 0 ? -1 : 1);
      }
    }
    tiesMesh.count = k; tiesMesh.instanceMatrix.needsUpdate = true; tiesMesh.computeBoundingSphere();
    this.group.add(tiesMesh); this.stats.ties = k;
  }
  /** A timber buffer stop with a cross beam at the end of a line (dir +1: the line ends ahead). */
  _buffer(B, l, s, dir) {
    l.at(s, _p, _d);
    const yaw = Math.atan2(-_d.z, _d.x), y = _p.y - RAIL_TOP + TUNING.ballastTop;
    const L = frame(B, _p.x, y, _p.z, yaw);
    for (const c of [-0.75, 0.75]) { L.box('grey', 2.2, 0.25, 0.25, -dir * 0.6, 0.5, c, { rz: dir * 0.5 }); L.box('grey', 0.3, 1.2, 0.3, dir * 0.2, 0.6, c); }
    L.solid('barn', 0.35, 0.4, 2.6, dir * 0.05, 1.05, 0); L.box('iron', 0.1, 0.25, 0.25, -dir * 0.15, 1.05, -0.75); L.box('iron', 0.1, 0.25, 0.25, -dir * 0.15, 1.05, 0.75);
  }
  _post(B, l, s, kind) {
    l.at(s, _p, _d);
    const x = _p.x - _d.z * 3.4, z = _p.z + _d.x * 3.4, y = this.terrain.getHeightAt(x, z);
    B.box('grey', 0.16, 1.3, 0.16, { x, y: y + 0.65, z, ry: Math.atan2(-_d.z, _d.x) });
    B.box(kind === 'mile' ? 'wood' : 'iron', 0.35, 0.3, 0.05, { x, y: y + 1.15, z, ry: Math.atan2(-_d.z, _d.x) + Math.PI / 2 });
  }

  /** Timber trestle: bents of four posts with cross bracing every 4 m, stringers, a walkway and a handrail. */
  _trestle(br) {
    const B = this._B, T = this.terrain, ry = Math.atan2(-br.dirZ, br.dirX), L = br.length + 8, y = br.y + TUNING.ballastTop - 0.1;
    const at = (along, across) => ({ x: br.x + br.dirX * along - br.dirZ * across, z: br.z + br.dirZ * along + br.dirX * across });
    for (let a = -L / 2; a <= L / 2 + 0.01; a += 4) {
      const ground = Math.min(...[-1.4, 1.4].map((c) => { const p = at(a, c); return Math.min(T.getHeightAt(p.x, p.z), br.waterLevel ?? 99); })) - 1.2;
      const hgt = y - ground;
      for (const c of [-1.6, -0.55, 0.55, 1.6]) { const p = at(a, c); B.box('grey', 0.3, hgt, 0.3, { x: p.x, y: ground + hgt / 2, z: p.z, ry, rz: c > 1 ? -0.08 : c < -1 ? 0.08 : 0, order: 'YXZ' }); }
      const cap = at(a, 0); B.box('wood', 0.4, 0.3, 4.2, { x: cap.x, y: y - 0.15, z: cap.z, ry });
      if (hgt > 1.6) for (const sgn of [-1, 1]) B.box('grey', 0.12, Math.hypot(hgt - 0.8, 3.2), 0.2, { x: cap.x, y: ground + 0.4 + (hgt - 0.8) / 2, z: cap.z, ry, rx: sgn * Math.atan2(3.2, hgt - 0.8), order: 'YXZ' });
    }
    for (const c of [-0.75, 0.75]) { const p = at(0, c); B.box('grey', L, 0.4, 0.3, { x: p.x, y: y - 0.5, z: p.z, ry }); }
    const deck = at(0, 0); B.box('wood', L, 0.1, 3.6, { x: deck.x, y: y + 0.0, z: deck.z, ry });
    for (const c of [-1.9, 1.9]) { const p = at(0, c); B.box('grey', L, 0.1, 0.1, { x: p.x, y: y + 1.05, z: p.z, ry }); for (let a = -L / 2; a <= L / 2; a += 2) { const q = at(a, c); B.box('grey', 0.1, 1.05, 0.1, { x: q.x, y: y + 0.5, z: q.z, ry }); } }
    B.collider({ type: 'box', position: new THREE.Vector3(deck.x, y - 0.2, deck.z), size: new THREE.Vector3(L, 0.5, 3.8), rotationY: ry, surface: 'wood', tag: 'trestle' });
    for (const c of [-1.95, 1.95]) { const p = at(0, c); B.collider({ type: 'box', position: new THREE.Vector3(p.x, y + 0.6, p.z), size: new THREE.Vector3(L, 1.2, 0.15), rotationY: ry, surface: 'wood', tag: 'trestle' }); }
    this.stats.trestles++;
  }

  // ---------------------------------------------------------------- stations
  _buildStations() {
    const subs = { ironhorn: 'Elev. 34 ft · Main line & Saltmesa branch', copperbell: 'Ashwater County seat', saltmesa: 'Water & mail' };
    for (const st of WORLD.stations || []) {
      const l = this.lines.get(st.line); if (!l) continue;
      const { s } = l.nearest(st.x, st.z);
      const info = this._station(l, s, st, subs[st.id]);
      this.stations.push(info);
    }
    this.stats.stations = this.stations.length;
  }
  /** Platform on the right of the line (looking toward increasing s), a depot behind it, a water tower and a signal. */
  _station(l, s, st, sub) {
    const B = this._B, T = TUNING, R = rng(WORLD_SEED ^ s);
    l.at(s, _p, _d);
    const yaw = Math.atan2(-_d.z, _d.x), side = st.side ?? 1;
    const nx = -_d.z * side, nz = _d.x * side, bed = _p.y - RAIL_TOP;
    const py = bed + T.platformHeight, cx = _p.x + nx * (T.platformOffset + T.platformWidth / 2), cz = _p.z + nz * (T.platformOffset + T.platformWidth / 2);
    // platform: plank deck on a stone face
    const P = frame(B, cx, bed, cz, yaw);
    P.solid('stone', T.platformLength, T.platformHeight - 0.08, T.platformWidth, 0, (T.platformHeight - 0.08) / 2, 0, { surface: 'stone' });
    P.box('wood', T.platformLength + 0.2, 0.08, T.platformWidth + 0.15, 0, T.platformHeight - 0.04, 0);
    for (const e of [-1, 1]) P.box('stone', 3, 0.1, T.platformWidth, e * (T.platformLength / 2 + 1.4), T.platformHeight * 0.5, 0, { rz: e * 0.32 });
    if (st.small) return this._shelter(B, P, l, s, st, side, yaw, cx, cz, py);
    // the depot: a board-and-batten building with a deep hip-roof canopy over the platform
    const dw = 14, dd = 7, dh = 3.4;
    const D = frame(B, cx, py, cz, yaw);
    const ox = 0, oz = side * (T.platformWidth / 2 + dd / 2 - 0.4); // local +z points away from the track on side +1
    const wall = (w, h, d, x, y, z) => D.solid('barn', w, h, d, x, y, z);
    wall(dw, dh, dd, ox, dh / 2, oz);
    for (const e of [-1, 1]) D.box('wood', 0.12, dh, dd + 0.05, ox + e * dw / 2, dh / 2, oz);
    for (let i = -2; i <= 2; i++) { D.box('glass', 0.9, 1.3, 0.05, ox + i * 2.6 + (i === 0 ? 0 : 0.2), 1.7, oz - side * (dd / 2 + 0.03)); D.box('wood', 1.1, 0.12, 0.08, ox + i * 2.6 + 0.2, 2.4, oz - side * (dd / 2 + 0.04)); }
    D.box('wood', 1.2, 2.3, 0.06, ox + 1.3, 1.15, oz - side * (dd / 2 + 0.04));
    // roof: two pitched slabs and a canopy reaching out over the platform edge
    const rw = dw + 1.2, run = dd / 2 + 1.0, pitch = 0.38;
    for (const e of [-1, 1]) D.box('wood', rw, 0.12, run / Math.cos(pitch), ox, dh + Math.tan(pitch) * run / 2, oz + e * run / 2, { rx: e * pitch });
    const gable = new THREE.Shape(); gable.moveTo(-dd / 2, 0); gable.lineTo(dd / 2, 0); gable.lineTo(0, Math.tan(pitch) * (dd / 2 + 0.2)); gable.closePath();
    for (const e of [-1, 1]) { const gg = new THREE.ExtrudeGeometry(gable, { depth: 0.12, bevelEnabled: false }); gg.rotateY(Math.PI / 2); D.geo('barn', gg, ox + e * (dw / 2) - 0.06, dh, oz); }
    // the telegrapher's bay: a three-sided window box facing the track, so the agent can see both ways down the line
    D.solid('barn', 3, dh - 0.2, 1.2, ox - 2.6, (dh - 0.2) / 2, oz - side * (dd / 2 + 0.55));
    for (const e of [-1, 0, 1]) D.box('glass', e ? 0.05 : 1.6, 1.2, e ? 0.8 : 0.05, ox - 2.6 + e * 1.52, 1.75, oz - side * (dd / 2 + (e ? 0.55 : 1.17)));
    D.box('wood', 3.3, 0.12, 1.5, ox - 2.6, dh - 0.1, oz - side * (dd / 2 + 0.55));
    // trim: corner boards, a ridge cap, brackets under the canopy
    D.box('grey', rw, 0.14, 0.2, ox, dh + Math.tan(pitch) * run + 0.04, oz);
    const cRun = T.platformWidth - 0.4;
    D.box('wood', T.platformLength * 0.7, 0.1, cRun, 0, dh - 0.1, oz - side * (dd / 2 + cRun / 2), { rx: side * 0.12 });
    for (let i = -3; i <= 3; i++) D.box('grey', 0.18, dh - 0.1, 0.18, i * (T.platformLength * 0.7 / 6.4), (dh - 0.1) / 2, oz - side * (dd / 2 + cRun - 0.3));
    for (let i = -3; i <= 3; i++) D.box('grey', 0.12, 0.9, 0.12, i * (T.platformLength * 0.7 / 6.4), dh - 0.6, oz - side * (dd / 2 + cRun - 0.75), { rx: side * 0.75 });
    D.box('stone', 0.7, 1.4, 0.7, ox - dw / 2 + 1.5, dh + 1.0, oz); // chimney
    // the name boards at each end of the canopy
    const board = boardTexture(st.name, sub), mat = new THREE.MeshStandardMaterial({ map: board, roughness: 0.8 });
    this.kit.materials[`board_${st.id}`] = mat; this.kit.tex[`board_${st.id}`] = board;
    for (const e of [-1, 1]) {
      const g = new THREE.PlaneGeometry(4.8, 0.9); if (side > 0) g.rotateY(Math.PI); // face the track
      D.geo(`board_${st.id}`, g, e * (T.platformLength * 0.35 - 3), dh + 0.6, oz - side * (dd / 2 + 0.5));
    }
    D.box('wood', 5, 0.08, 0.12, -T.platformLength * 0.35 + 3, dh + 1.08, oz - side * (dd / 2 + 0.5)); D.box('wood', 5, 0.08, 0.12, T.platformLength * 0.35 - 3, dh + 1.08, oz - side * (dd / 2 + 0.5));
    // benches, a clock, lanterns, baggage carts, milk cans, crates
    for (let i = -2; i <= 2; i += 2) { D.box('wood', 2, 0.08, 0.45, i * 4.5 + 1, 0.48, oz - side * (dd / 2 + 0.6)); D.box('wood', 2, 0.5, 0.06, i * 4.5 + 1, 0.75, oz - side * (dd / 2 + 0.35)); }
    for (let i = 0; i < 2; i++) { const bx = -T.platformLength / 2 + 5 + i * 3.2; D.box('wood', 2.2, 0.1, 1.1, bx, 0.55, 0.6); for (const e of [-1, 1]) D.cyl('iron', 0.3, 0.3, 0.06, bx + e * 0.8, 0.3, 0.6 + 0.58, { rx: Math.PI / 2 }, 10); D.box('wood', 0.9, 0.5, 0.7, bx, 0.86, 0.6); }
    for (let i = 0; i < 4; i++) D.cyl('iron', 0.17, 0.15, 0.6, T.platformLength / 2 - 3 - (i % 2) * 0.45, 0, 0.9 + Math.floor(i / 2) * 0.45);
    // lamps along the platform
    this.lampSpots = this.lampSpots || [];
    for (let i = -2; i <= 2; i++) { const lp = P.world(i * 9, T.platformHeight, side * (T.platformWidth / 2 - 0.35)); B.box('iron', 0.1, 3, 0.1, { x: lp.x, y: lp.y + 1.5, z: lp.z }); B.box('glass', 0.3, 0.4, 0.3, { x: lp.x, y: lp.y + 3.1, z: lp.z }); this.lampSpots.push(lp.clone().setY(lp.y + 3.1)); }
    // water tower beside the line, before the platform
    const wt = l.at(s - T.platformLength / 2 - 18, new THREE.Vector3(), _d);
    const wx = wt.x - _d.z * side * 4.8, wz = wt.z + _d.x * side * 4.8, wy = this.terrain.getHeightAt(wx, wz);
    for (const [a, b] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) B.box('grey', 0.3, 6, 0.3, { x: wx + a, y: wy + 3, z: wz + b });
    B.cyl('wood', 2.6, 2.6, 3.4, { x: wx, y: wy + 6, z: wz }, 16); B.cyl('wood', 2.75, 0.2, 1.1, { x: wx, y: wy + 9.4, z: wz }, 16);
    for (const hy of [6.6, 7.8, 8.9]) B.cyl('iron', 2.64, 2.64, 0.08, { x: wx, y: wy + hy, z: wz }, 16);
    B.cyl('iron', 0.16, 0.16, 2.6, { x: wx + _d.z * side * 1.2, y: wy + 6.4, z: wz - _d.x * side * 1.2, ry: yaw, rx: side * (Math.PI / 2 + 0.5), order: 'YXZ' }, 8); // the spout, swung toward the track
    B.collider({ type: 'box', position: new THREE.Vector3(wx, wy + 3, wz), size: new THREE.Vector3(3.6, 6, 3.6), surface: 'wood', tag: 'tower' });
    // semaphore signal past the platform
    const sgS = s + T.platformLength / 2 + 25;
    if (sgS < l.length - 6) {
    const sg = l.at(sgS, new THREE.Vector3(), _d), sx = sg.x - _d.z * side * 3.2, sz = sg.z + _d.x * side * 3.2, sy = this.terrain.getHeightAt(sx, sz);
    B.box('grey', 0.25, 7, 0.25, { x: sx, y: sy + 3.5, z: sz }); B.box('barn', 1.6, 0.28, 0.06, { x: sx + 0.7 * Math.cos(yaw), y: sy + 6.4, z: sz - 0.7 * Math.sin(yaw), ry: yaw, rz: -0.6 });
    }
    // freight on the platform end and beside the depot
    for (let i = 0; i < 4; i++) { const c = P.world(-T.platformLength / 2 + 1.2 + (i % 2) * 1.1, T.platformHeight, -side * 0.6 + Math.floor(i / 2) * 1.1); crate(B, { getHeightAt: () => c.y }, c.x, c.z, R, 1 + (i === 0 ? 1 : 0)); }
    const bp = P.world(T.platformLength / 2 - 2, 0, side * (T.platformWidth / 2 + 8.5)); barrel(B, this.terrain, bp.x, bp.z, R); barrel(B, this.terrain, bp.x + 1, bp.z + 0.3, R);
    const front = P.world(0, T.platformHeight, -side * (T.platformWidth / 2 - 0.8));
    return { id: st.id, name: st.name, line: l.id, s, side, position: new THREE.Vector3(cx, py, cz), yaw, board: front, stopS: s, platformY: py };
  }

  /** A small station: an open-front shelter with a bench and a name board, and lamps. */
  _shelter(B, P, l, s, st, side, yaw, cx, cz, py) {
    const T = TUNING, D = frame(B, cx, py, cz, yaw), z0 = side * (T.platformWidth / 2 - 1.2);
    D.solid('wood', 6, 2.8, 0.12, 0, 1.4, z0 + side * 0.9);
    for (const e of [-1, 1]) D.solid('wood', 0.12, 2.8, 1.9, e * 3, 1.4, z0);
    D.box('wood', 6.6, 0.1, 2.6, 0, 2.85, z0 - side * 0.1, { rx: side * 0.12 });
    D.box('wood', 5, 0.08, 0.45, 0, 0.48, z0 + side * 0.5); D.box('wood', 5, 0.5, 0.06, 0, 0.78, z0 + side * 0.75);
    const board = boardTexture(st.name, 'Saltmesa branch'), key = `board_${st.id}`;
    this.kit.materials[key] = new THREE.MeshStandardMaterial({ map: board, roughness: 0.8 }); this.kit.tex[key] = board;
    const g = new THREE.PlaneGeometry(4.2, 0.8); if (side > 0) g.rotateY(Math.PI);
    D.geo(key, g, 0, 3.35, z0 - side * 0.5);
    this.lampSpots = this.lampSpots || [];
    for (const i of [-1, 1]) { const lp = P.world(i * 12, T.platformHeight, side * (T.platformWidth / 2 - 0.35)); B.box('iron', 0.1, 3, 0.1, { x: lp.x, y: lp.y + 1.5, z: lp.z }); B.box('glass', 0.3, 0.4, 0.3, { x: lp.x, y: lp.y + 3.1, z: lp.z }); this.lampSpots.push(lp.clone().setY(lp.y + 3.1)); }
    return { id: st.id, name: st.name, line: l.id, s, side, position: new THREE.Vector3(cx, py, cz), yaw, stopS: s, platformY: py, small: true };
  }

  dispose() {
    for (const c of this.colliders) this.game.physics.removeCollider(c);
    this.group?.removeFromParent();
    this.kit?.dispose();
  }
}
