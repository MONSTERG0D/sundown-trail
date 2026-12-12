import * as THREE from 'three';
import { uvRect, REGIONS, ATLAS_SIZE, BAMBOO_NODES } from './Textures.js';

/**
 * Mid-poly plant and rock generators (GAME_BIBLE §6 budgets: tree 2.5k tris at LOD0, 900 at LOD1, impostor beyond).
 * Every geometry carries position, normal, uv (into the vegetation atlas) and aSway (0 = rigid … 1 = tips that move most).
 * Part 26a: and aKeep (1 = bark and stems, which keep their own colour; 0 = leaves, petals and rocks, which take the
 * instance colour fully). Maples, birches and flowers are pale in the atlas and painted by that colour.
 * Foliage cards use normals pointing out from the crown centre, so canopies shade as soft volumes instead of flat planes.
 */

/** Small builder: append quads and tubes, then build one indexed BufferGeometry. */
class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.s = []; this.i = []; this.kp = []; this.keep = 0; }
  get count() { return this.p.length / 3; }
  vert(x, y, z, nx, ny, nz, u, v, sway) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.s.push(sway); this.kp.push(this.keep); return this.count - 1; }
  /** A quad from four corners (a b c d counter-clockwise), uv rect [u0,v0,u1,v1], one shared normal per corner via normalFn. */
  quad(a, b, c, d, rect, sway, normalFn) {
    const [u0, v0, u1, v1] = rect, corners = [[a, u0, v0], [b, u1, v0], [c, u1, v1], [d, u0, v1]], base = this.count;
    for (const [q, u, v] of corners) { const nn = normalFn(q); this.vert(q.x, q.y, q.z, nn.x, nn.y, nn.z, u, v, sway(q)); }
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  /**
   * A tapered tube through points [{x,y,z,r}] with `segs` sides; u wraps the bark region, v runs along the length.
   * capTop closes the end (cactus tops).
   */
  tube(pts, segs, rect, sway, vRepeat = 1, capTop = false) {
    const keep = this.keep; this.keep = 1; // bark keeps its own colour
    const [u0, v0, u1, v1] = rect, base = this.count, rings = pts.length;
    let len = 0; const lens = [0];
    for (let k = 1; k < rings; k++) { len += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y, pts[k].z - pts[k - 1].z); lens.push(len); }
    const t = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), ref = new THREE.Vector3(1, 0, 0);
    for (let k = 0; k < rings; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(rings - 1, k + 1)];
      t.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
      side.crossVectors(t, Math.abs(t.x) > 0.9 ? up.set(0, 0, 1) : ref).normalize(); up.crossVectors(side, t).normalize();
      const v = v0 + (v1 - v0) * Math.min(1, (lens[k] / Math.max(len, 1e-3)) * vRepeat * 0.5); // the strip is long: no wrap seam
      for (let s = 0; s <= segs; s++) {
        const ang = (s / segs) * Math.PI * 2, cs = Math.cos(ang), sn = Math.sin(ang);
        const nx = side.x * cs + up.x * sn, ny = side.y * cs + up.y * sn, nz = side.z * cs + up.z * sn, p = pts[k];
        const q = { x: p.x + nx * p.r, y: p.y + ny * p.r, z: p.z + nz * p.r };
        this.vert(q.x, q.y, q.z, nx, ny, nz, u0 + (u1 - u0) * (s / segs), v, sway(q));
      }
    }
    for (let k = 0; k < rings - 1; k++) for (let s = 0; s < segs; s++) {
      const a = base + k * (segs + 1) + s, b = a + segs + 1;
      this.i.push(a, b, a + 1, a + 1, b, b + 1);
    }
    if (capTop) {
      const p = pts[rings - 1], c = this.vert(p.x, p.y + p.r * 0.6, p.z, 0, 1, 0, (u0 + u1) / 2, v1, sway(p)), ring = base + (rings - 1) * (segs + 1);
      for (let s = 0; s < segs; s++) this.i.push(ring + s, c, ring + s + 1);
    }
    this.keep = keep;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.s, 1));
    g.setAttribute('aKeep', new THREE.Float32BufferAttribute(this.kp, 1));
    g.setIndex(this.i); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _n = new THREE.Vector3();
/** A foliage card centred at c, facing direction `face` (horizontal yaw) with tilt, size w × h; normals point away from `crown`. */
function card(B, c, w, h, yaw, tilt, rect, sway, crown, roll = 0) {
  const right = V(Math.cos(yaw), 0, -Math.sin(yaw)), up = V(0, 1, 0).applyAxisAngle(right, tilt);
  if (roll) { right.applyAxisAngle(up.clone().cross(right).normalize(), roll); }
  const hw = w / 2, hh = h / 2;
  const a = c.clone().addScaledVector(right, -hw).addScaledVector(up, -hh), b = c.clone().addScaledVector(right, hw).addScaledVector(up, -hh);
  const cc = c.clone().addScaledVector(right, hw).addScaledVector(up, hh), d = c.clone().addScaledVector(right, -hw).addScaledVector(up, hh);
  const nf = crown ? (q) => _n.set(q.x - crown.x, (q.y - crown.y) * 0.7 + 0.35, q.z - crown.z).normalize() : () => _n.copy(up).cross(right).normalize();
  B.quad(a, b, cc, d, rect, sway, nf);
}

const rng = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };
const swayH = (H, start = 0.15) => (q) => Math.max(0, (q.y / H - start) / (1 - start)) ** 1.5;

// ------------------------------------------------------------------ trees
function pine(seed, lod) {
  const R = rng(seed), B = new Builder(), H = 15 + R() * 4, r0 = 0.32 + R() * 0.1, crownR = 3.2 + R() * 1.2, sway = swayH(H, 0.2);
  const lean = (R() - 0.5) * 0.4, pts = [];
  for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push({ x: lean * t * t, y: t * H, z: 0, r: r0 * (1 - t * 0.9) + 0.03 }); }
  B.tube(pts, lod ? 5 : 8, uvRect('barkPine'), sway, 2);
  const levels = lod ? 6 : 11, perLevel = lod ? 4 : 6, rect = uvRect('pine'), crownBase = 0.22 + R() * 0.08;
  for (let L = 0; L < levels; L++) {
    const t = crownBase + (1 - crownBase) * (L / levels), y = t * H, reach = crownR * (1 - (t - crownBase) / (1 - crownBase)) * (0.85 + R() * 0.3) + 0.6;
    for (let k = 0; k < perLevel; k++) {
      const yaw = (k / perLevel) * Math.PI * 2 + L * 0.9 + R() * 0.5, dir = V(Math.cos(yaw), 0, -Math.sin(yaw));
      const c = V(lean * t * t, y - reach * 0.12, 0).addScaledVector(dir, reach * 0.5);
      const crown = V(lean * t * t, y + 0.5, 0);
      // the card lies along the branch, drooping, rolled so it reads from the side and from below
      card(B, c, reach * 0.75, reach * 1.05, yaw + Math.PI / 2, -1.15 + R() * 0.2, rect, sway, crown, (R() - 0.5) * 0.8);
      if (!lod && k % 2 === 0) card(B, c.clone().add(V(0, 0.3, 0)), reach * 0.55, reach * 0.8, yaw, 0.2, rect, sway, crown);
    }
  }
  card(B, V(lean, H + 0.4, 0), 1.2, 2.2, R() * 3, 0, rect, sway, V(lean, H - 0.5, 0));
  card(B, V(lean, H + 0.4, 0), 1.2, 2.2, R() * 3 + Math.PI / 2, 0, rect, sway, V(lean, H - 0.5, 0));
  return { geo: B.build(), height: H, radius: crownR + 0.8, trunk: r0 };
}

function broadleaf(seed, lod, kind) {
  const R = rng(seed), B = new Builder(), aspen = kind === 'aspen';
  const H = aspen ? 10 + R() * 4 : 8 + R() * 4, r0 = aspen ? 0.16 + R() * 0.05 : 0.38 + R() * 0.14, sway = swayH(H, aspen ? 0.3 : 0.25);
  const barkRect = uvRect(aspen ? 'barkAspen' : 'barkOak'), split = aspen ? 0.55 : 0.32 + R() * 0.1;
  const trunk = [];
  for (let k = 0; k <= 4; k++) { const t = (k / 4) * (aspen ? 0.95 : split + 0.05); trunk.push({ x: (R() - 0.5) * 0.15 * k, y: t * H, z: (R() - 0.5) * 0.15 * k, r: r0 * (1 - t * (aspen ? 0.85 : 0.5)) }); }
  B.tube(trunk, lod ? 5 : 8, barkRect, sway, aspen ? 2 : 1);
  const crown = V(trunk[4].x, H * (aspen ? 0.72 : 0.68), trunk[4].z), crownR = aspen ? 2.2 + R() * 0.6 : 3.8 + R() * 1.4, crownH = aspen ? 3.6 + R() : 2.6 + R() * 0.8;
  if (!aspen) { // main limbs
    const limbs = lod ? 3 : 5;
    for (let b = 0; b < limbs; b++) {
      const a = (b / limbs) * Math.PI * 2 + R(), top = trunk[4];
      const end = { x: crown.x + Math.cos(a) * crownR * 0.75, y: crown.y + (R() - 0.2) * crownH * 0.6, z: crown.z + Math.sin(a) * crownR * 0.75, r: 0.06 };
      const mid = { x: (top.x + end.x) / 2, y: (top.y + end.y) / 2 + 0.6, z: (top.z + end.z) / 2, r: r0 * 0.35 };
      B.tube([{ ...top, r: r0 * 0.55 }, mid, end], lod ? 4 : 5, barkRect, sway);
    }
  }
  const cards = lod ? (aspen ? 14 : 22) : (aspen ? 44 : 70), rects = aspen ? [uvRect('aspen')] : [uvRect('oak'), uvRect('oakDark')];
  for (let k = 0; k < cards; k++) {
    // points spread through an ellipsoid crown, denser near the shell
    const u = R() * 2 - 1, a = R() * Math.PI * 2, rr = 0.55 + 0.45 * Math.sqrt(R()), s = Math.sqrt(1 - u * u);
    const c = V(crown.x + Math.cos(a) * s * crownR * rr, crown.y + u * crownH * rr, crown.z + Math.sin(a) * s * crownR * rr);
    const size = (aspen ? 1.8 : 2.9) * (lod ? 1.45 : 1) * (0.8 + R() * 0.4);
    card(B, c, size, size, R() * Math.PI, (R() - 0.5) * 1.2, rects[k % rects.length], sway, crown);
  }
  return { geo: B.build(), height: H, radius: crownR + 0.5, trunk: r0 };
}

function deadTree(seed, lod) {
  const R = rng(seed), B = new Builder(), H = 6 + R() * 4, r0 = 0.25 + R() * 0.1, sway = swayH(H, 0.4), rect = uvRect('deadBark');
  const pts = []; for (let k = 0; k <= 4; k++) { const t = k / 4; pts.push({ x: Math.sin(t * 2 + seed) * 0.3 * t, y: t * H, z: 0, r: r0 * (1 - t * 0.85) }); }
  B.tube(pts, lod ? 4 : 6, rect, sway);
  const limbs = lod ? 3 : 6;
  for (let b = 0; b < limbs; b++) {
    const t = 0.35 + R() * 0.55, base = pts[Math.min(4, Math.round(t * 4))], a = R() * Math.PI * 2, l = (1.5 + R() * 2.5) * (1.2 - t);
    const end = { x: base.x + Math.cos(a) * l, y: t * H + l * (0.4 + R() * 0.6), z: Math.sin(a) * l, r: 0.03 };
    B.tube([{ x: base.x, y: t * H, z: 0, r: r0 * 0.3 * (1.2 - t) }, end], 4, rect, sway);
    if (!lod) card(B, V(end.x, end.y + 0.4, end.z), 1.6, 1.6, a + Math.PI / 2, 0, uvRect('twigs'), sway, null);
  }
  return { geo: B.build(), height: H, radius: 2.5, trunk: r0 };
}

// ------------------------------------------------------------------ Part 26a: maples, birches, flowers
/** Rounded, puffy crown of several leaf clusters (the painted-storybook tree): cards face out of each cluster. */
function maple(seed, lod) {
  const R = rng(seed), B = new Builder(), H = 7.5 + R() * 3.5, r0 = 0.3 + R() * 0.1, sway = swayH(H, 0.3), bark = uvRect('barkOak'), leaf = uvRect('leafPale');
  const trunk = []; for (let k = 0; k <= 4; k++) { const t = (k / 4) * 0.5; trunk.push({ x: (R() - 0.5) * 0.12 * k, y: t * H, z: (R() - 0.5) * 0.12 * k, r: r0 * (1 - t * 0.6) }); }
  B.tube(trunk, lod ? 5 : 8, bark, sway);
  const top = trunk[4], crownY = H * 0.68, spread = 2.6 + R() * 0.8, clusters = lod ? 4 : 6;
  const centres = [V(top.x, crownY + 0.8, top.z)];
  for (let c = 1; c < clusters; c++) { const a = (c / (clusters - 1)) * Math.PI * 2 + R() * 0.6; centres.push(V(top.x + Math.cos(a) * spread * (0.55 + R() * 0.35), crownY + (R() - 0.35) * 1.8, top.z + Math.sin(a) * spread * (0.55 + R() * 0.35))); }
  for (const c of centres.slice(1)) B.tube([{ ...top, r: r0 * 0.5 }, { x: (top.x + c.x) / 2, y: (top.y + c.y) / 2 + 0.4, z: (top.z + c.z) / 2, r: r0 * 0.3 }, { x: c.x, y: c.y - 0.4, z: c.z, r: 0.05 }], lod ? 4 : 5, bark, sway);
  const per = lod ? 6 : 16;
  for (const c of centres) {
    const rr = 1.5 + R() * 0.5;
    for (let k = 0; k < per; k++) {
      const u = R() * 1.6 - 0.6, a = R() * Math.PI * 2, s = Math.sqrt(1 - Math.min(1, u * u)), d = 0.6 + 0.4 * Math.sqrt(R());
      const p = V(c.x + Math.cos(a) * s * rr * d, c.y + u * rr * 0.8 * d, c.z + Math.sin(a) * s * rr * d), size = (2.1 + R() * 0.7) * (lod ? 1.5 : 1);
      card(B, p, size, size, R() * Math.PI, (R() - 0.5) * 1.1, leaf, sway, c);
    }
  }
  return { geo: B.build(), height: H, radius: spread + 2, trunk: r0 };
}
/** Two or three slim white stems with light, airy crowns. */
function birch(seed, lod) {
  const R = rng(seed), B = new Builder(), H = 9 + R() * 4, sway = swayH(H, 0.3), bark = uvRect('barkBirch'), leaf = uvRect('leafPale'), stems = 2 + Math.floor(R() * 2);
  let maxR = 1.5;
  for (let s = 0; s < stems; s++) {
    const a = R() * Math.PI * 2, lean = 0.05 + R() * 0.08, hh = H * (0.8 + R() * 0.2), r0 = 0.11 + R() * 0.05, pts = [];
    for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push({ x: Math.cos(a) * (0.3 + t * hh * lean), y: t * hh, z: Math.sin(a) * (0.3 + t * hh * lean), r: r0 * (1 - t * 0.8) }); }
    B.tube(pts, lod ? 4 : 6, bark, sway, 2);
    const crown = V(pts[5].x, hh * 0.72, pts[5].z), cr = 1.5 + R() * 0.5, n = lod ? 9 : 26;
    maxR = Math.max(maxR, Math.hypot(crown.x, crown.z) + cr);
    for (let k = 0; k < n; k++) {
      const u = R() * 2 - 1, b = R() * Math.PI * 2, s2 = Math.sqrt(1 - u * u), d = 0.55 + 0.45 * Math.sqrt(R());
      card(B, V(crown.x + Math.cos(b) * s2 * cr * d, crown.y + u * hh * 0.22 * d, crown.z + Math.sin(b) * s2 * cr * d), (1.5 + R() * 0.5) * (lod ? 1.5 : 1), (1.5 + R() * 0.5) * (lod ? 1.5 : 1), R() * Math.PI, (R() - 0.5) * 1.2, leaf, sway, crown);
    }
  }
  return { geo: B.build(), height: H, radius: maxR + 0.5, trunk: 0.15 };
}
/** A clump of wildflowers: green stems that keep their colour, white heads the instance colour paints. */
function flowerClump(seed, lod) {
  const R = rng(seed), B = new Builder(), H = 0.45 + R() * 0.3, sway = (q) => Math.max(0, q.y / H) ** 1.2, crown = V(0, H * 0.2, 0);
  const [fx, fy, fw, fh] = REGIONS.flowers, S = ATLAS_SIZE, inset = 1.5, n = lod ? 3 : 7;
  B.keep = 1;
  for (let k = 0; k < (lod ? 2 : 4); k++) card(B, V((R() - 0.5) * 0.3, H * 0.45, (R() - 0.5) * 0.3), H * 0.9, H * 0.9, (k / 4) * Math.PI + R() * 0.3, (R() - 0.5) * 0.2, uvRect('stems'), sway, crown);
  B.keep = 0;
  for (let k = 0; k < n; k++) {
    const cell = Math.floor(R() * 4), cx = fx + (cell % 2) * fw / 2, cy = fy + Math.floor(cell / 2) * fh / 2;
    const rect = [(cx + inset) / S, 1 - (cy + fh / 2 - inset) / S, (cx + fw / 2 - inset) / S, 1 - (cy + inset) / S];
    const a = R() * Math.PI * 2, d = R() * 0.32;
    card(B, V(Math.cos(a) * d, H * (0.75 + R() * 0.3), Math.sin(a) * d), 0.42 + R() * 0.2, 0.42 + R() * 0.2, R() * Math.PI, (R() - 0.5) * 0.5, rect, sway, crown);
  }
  return { geo: B.build(), height: H * 1.2, radius: 0.5, trunk: 0 };
}

// ------------------------------------------------------------------ shrubs, cacti, reeds, tufts
function crossed(seed, lod, region, minH, maxH, widthK, count, bend = 0.15) {
  const R = rng(seed), B = new Builder(), H = minH + R() * (maxH - minH), sway = (q) => Math.max(0, q.y / H) ** 1.2;
  const n = lod ? Math.max(2, Math.ceil(count / 2)) : count, rect = uvRect(region), crown = V(0, H * 0.25, 0);
  for (let k = 0; k < n; k++) {
    const yaw = (k / n) * Math.PI + R() * 0.3, off = V((R() - 0.5) * H * 0.3, 0, (R() - 0.5) * H * 0.3);
    card(B, V(off.x, H / 2, off.z), H * widthK * (0.8 + R() * 0.4), H, yaw, (R() - 0.5) * bend, rect, sway, crown);
  }
  return { geo: B.build(), height: H, radius: H * widthK * 0.6, trunk: 0 };
}

function sagebrush(seed, lod) {
  const R = rng(seed), B = new Builder(), H = 0.7 + R() * 0.6, W = H * (1.4 + R() * 0.5), sway = (q) => Math.max(0, q.y / H) ** 1.3, rect = uvRect('sage');
  const crown = V(0, H * 0.2, 0), n = lod ? 4 : 10;
  for (let k = 0; k < n; k++) {
    const a = R() * Math.PI * 2, d = R() * W * 0.3, c = V(Math.cos(a) * d, H * (0.35 + R() * 0.3), Math.sin(a) * d);
    card(B, c, W * (0.6 + R() * 0.3), H * (0.7 + R() * 0.3), R() * Math.PI, (R() - 0.5) * 0.9, rect, sway, crown);
  }
  return { geo: B.build(), height: H, radius: W / 2, trunk: 0 };
}

function saguaro(seed, lod) {
  const R = rng(seed), B = new Builder(), H = 4 + R() * 4, r = 0.28 + R() * 0.08, rect = uvRect('cactus'), sway = () => 0, segs = lod ? 6 : 10;
  const main = []; for (let k = 0; k <= 6; k++) { const t = k / 6; main.push({ x: 0, y: t * H, z: 0, r: r * (1 - Math.pow(t, 6) * 0.35) }); }
  B.tube(main, segs, rect, sway, 1, true);
  const arms = Math.floor(R() * 3.2);
  for (let a = 0; a < arms; a++) {
    const ang = R() * Math.PI * 2, y0 = H * (0.35 + R() * 0.3), out = 0.6 + R() * 0.5, up = 1 + R() * (H - y0 - 0.8) * 0.6, ar = r * 0.7;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    B.tube([{ x: 0, y: y0, z: 0, r: ar }, { x: dx * out * 0.6, y: y0 + 0.05, z: dz * out * 0.6, r: ar }, { x: dx * out, y: y0 + 0.4, z: dz * out, r: ar },
      { x: dx * out, y: y0 + up, z: dz * out, r: ar * 0.95 }], lod ? 5 : 8, rect, sway, 0.5, true);
  }
  return { geo: B.build(), height: H, radius: 1.2, trunk: r };
}

function pricklyPear(seed, lod) {
  const R = rng(seed), B = new Builder(), rect = uvRect('pad'), n = lod ? 4 : 9, sway = () => 0;
  let maxY = 0;
  const place = (c, depth) => {
    if (B.count / 4 >= n) return;
    const s = 0.32 + R() * 0.12, yaw = R() * Math.PI, tilt = (R() - 0.5) * 0.6;
    card(B, c, s, s * 1.25, yaw, tilt, rect, sway, null);
    maxY = Math.max(maxY, c.y + s * 0.6);
    if (depth > 0) for (let k = 0; k < 2; k++) place(V(c.x + (R() - 0.5) * 0.35, c.y + s * 0.55, c.z + (R() - 0.5) * 0.35), depth - 1);
  };
  place(V(0, 0.2, 0), 3); place(V(0.3, 0.18, 0.1), 2);
  return { geo: B.build(), height: maxY, radius: 0.6, trunk: 0 };
}

// ------------------------------------------------------------------ rocks
function rock(seed, lod, shape) {
  const R = rng(seed);
  const base = new THREE.IcosahedronGeometry(1, lod ? 1 : 2);
  const pos = base.getAttribute('position'), v = new THREE.Vector3();
  const sx = [1.2, 1.4, 1.8, 0.7, 1.1][shape], sy = [0.8, 0.55, 0.35, 1.6, 0.7][shape], sz = [1.0, 1.1, 1.3, 0.75, 1.0][shape];
  const k1 = R() * 10, k2 = R() * 10;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = 1 + 0.18 * Math.sin(v.x * 3.1 + k1) * Math.cos(v.z * 2.7 + k2) + 0.1 * Math.sin(v.y * 5.3 + k1 * 2) + (R() - 0.5) * 0.06;
    v.multiplyScalar(n); v.x *= sx; v.y *= sy; v.z *= sz;
    if (v.y < -0.15 * sy) v.y = -0.15 * sy - (v.y + 0.15 * sy) * 0.15; // flat-ish bottom sits in the ground
    pos.setXYZ(i, v.x, v.y + 0.12 * sy, v.z);
  }
  const geo = base.toNonIndexed(); geo.computeVertexNormals();
  // box-projected UVs into the rock region, no sway
  const p = geo.getAttribute('position'), nrm = geo.getAttribute('normal'), uv = new Float32Array(p.count * 2), [u0, v0, u1, v1] = uvRect('rock');
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i));
    let a, b; if (ay > 0.6) { a = p.getX(i); b = p.getZ(i); } else if (ax > 0.6) { a = p.getZ(i); b = p.getY(i); } else { a = p.getX(i); b = p.getY(i); }
    const fa = ((a * 0.35) % 1 + 1) % 1, fb = ((b * 0.35) % 1 + 1) % 1;
    uv[i * 2] = u0 + (u1 - u0) * fa; uv[i * 2 + 1] = v0 + (v1 - v0) * fb;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(p.count), 1));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  base.dispose();
  return { geo, height: sy * 1.1, radius: Math.max(sx, sz), trunk: 0 };
}

/**
 * Species table. lod: [LOD0 max distance, LOD1 max distance]; beyond LOD1 trees switch to impostors, the rest disappear.
 * size: [min, max] instance scale. tint: [[r,g,b] min, [r,g,b] max] per-instance colour multiplier.
 * collider: 'trunk' (cylinder of trunk radius) or 'rock' (cylinder of the rock footprint) or null.
 */
// ------------------------------------------------------------------ Part 26c: bamboo (Jade Hollow)
/**
 * A clump of bamboo, like the groves in the user's PhantomForest scene: culms rising from a tight root mat, leaning
 * out and arching at the top, with hanging sprays from about a third of the way up. Each culm is a stack of strips of
 * BAMBOO_NODES internodes each, so the node rings stay sharp.
 */
function bamboo(seed, lod) {
  const R = rng(seed), B = new Builder(), H = 12.2 + R() * 1.2, sway = swayH(H, 0.1), culmRect = uvRect('bambooCulm'), leaf = uvRect('bambooLeaf');
  const n = lod ? 7 : 12 + Math.floor(R() * 5), clumpR = 1.3, segs = lod ? 4 : 6;
  let reach = 2;
  for (let c = 0; c < n; c++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * clumpR, h = H * (0.6 + R() * 0.4), r0 = 0.05 + R() * 0.03;
    const ax = Math.cos(a), az = Math.sin(a), bx = ax * d, bz = az * d;
    const lean = 0.03 + R() * 0.07 + (d / clumpR) * 0.06, arch = 0.05 + R() * 0.1, node = 0.34 + R() * 0.12;
    /** The culm's centre line at t (0 root … 1 tip): almost straight, then arching outward. */
    const at = (t) => ({ x: bx + ax * (lean * t + arch * t ** 3) * h, y: h * t * (1 - 0.07 * t ** 3), z: bz + az * (lean * t + arch * t ** 3) * h, r: r0 * (1 - 0.72 * t) + 0.008 });
    const strip = node * BAMBOO_NODES, strips = Math.max(1, Math.ceil(h / strip));
    for (let k = 0; k < strips; k++) {
      const t0 = (k * strip) / h, t1 = Math.min(1, ((k + 1) * strip) / h), tm = (t0 + t1) / 2;
      const part = (t1 - t0) * h / strip; // the last strip is cut short: map only that much of the texture
      const rect = [culmRect[0], culmRect[1], culmRect[2], culmRect[1] + (culmRect[3] - culmRect[1]) * part];
      B.tube([at(t0), at(tm), at(t1)], segs, rect, sway, 2);
    }
    reach = Math.max(reach, d + (lean + arch) * h + 1.2);
    // hanging sprays: tops near the culm, swinging out and down; normals point out from the culm
    const sprays = lod ? 4 : 9;
    for (let k = 0; k < sprays; k++) {
      const t = 0.33 + 0.67 * ((k + R() * 0.8) / sprays), p = at(t), b = R() * Math.PI * 2, dir = V(Math.cos(b), 0, Math.sin(b));
      const ch = (1.7 + R() * 0.7) * (lod ? 1.35 : 1) * (0.8 + t * 0.3), cw = ch * 0.5, tilt = 0.35 + R() * 0.45;
      const up = V(0, 1, 0).applyAxisAngle(V(-dir.z, 0, dir.x), tilt);
      const top = V(p.x, p.y, p.z).addScaledVector(dir, 0.12), centre = top.clone().addScaledVector(up, -ch / 2);
      card(B, centre, cw, ch, -b - Math.PI / 2, tilt, leaf, sway, V(p.x, p.y + 0.3, p.z), (R() - 0.5) * 0.3);
    }
    const tip = at(1); // a fan at the tip, spread almost flat so the grove has a canopy seen from above
    for (let k = 0; k < (lod ? 2 : 4); k++) {
      const b = a + (k - 1.5) * 0.8 + (R() - 0.5) * 0.4, dir = V(Math.cos(b), 0, Math.sin(b)), ch = (1.9 + R() * 0.6) * (lod ? 1.3 : 1), tilt = 0.85 + R() * 0.45;
      const up = V(0, 1, 0).applyAxisAngle(V(-dir.z, 0, dir.x), tilt), centre = V(tip.x, tip.y + 0.2, tip.z).addScaledVector(up, -ch / 2);
      card(B, centre, ch * 0.5, ch, -b - Math.PI / 2, tilt, leaf, sway, V(tip.x, tip.y - 0.5, tip.z));
    }
  }
  return { geo: B.build(), height: H, radius: reach, trunk: 0.85 };
}

export const SPECIES = [
  { id: 'pine1', make: (l) => pine(11, l), lod: [70, 200], impostor: true, size: [0.8, 1.25], tint: [[0.85, 0.9, 0.85], [1.05, 1.05, 1]], collider: 'trunk', shadow: true },
  { id: 'pine2', make: (l) => pine(23, l), lod: [70, 200], impostor: true, size: [0.7, 1.15], tint: [[0.8, 0.88, 0.8], [1, 1, 1]], collider: 'trunk', shadow: true },
  { id: 'pine3', make: (l) => pine(37, l), lod: [70, 200], impostor: true, size: [0.9, 1.35], tint: [[0.85, 0.9, 0.85], [1.05, 1.05, 1]], collider: 'trunk', shadow: true },
  { id: 'oak1', make: (l) => broadleaf(41, l, 'oak'), lod: [70, 200], impostor: true, size: [0.85, 1.3], tint: [[0.85, 0.85, 0.8], [1.1, 1.05, 0.95]], collider: 'trunk', shadow: true },
  { id: 'oak2', make: (l) => broadleaf(53, l, 'oak'), lod: [70, 200], impostor: true, size: [0.8, 1.2], tint: [[0.9, 0.88, 0.8], [1.1, 1.05, 0.9]], collider: 'trunk', shadow: true },
  { id: 'oak3', make: (l) => broadleaf(67, l, 'oak'), lod: [70, 200], impostor: true, size: [1.0, 1.45], tint: [[0.85, 0.85, 0.78], [1.05, 1.0, 0.9]], collider: 'trunk', shadow: true },
  { id: 'aspen', make: (l) => broadleaf(79, l, 'aspen'), lod: [70, 200], impostor: true, size: [0.85, 1.2], tint: [[0.9, 0.85, 0.8], [1.1, 1.05, 0.95]], collider: 'trunk', shadow: true },
  { id: 'dead', make: (l) => deadTree(83, l), lod: [70, 200], impostor: true, size: [0.8, 1.3], tint: [[0.85, 0.85, 0.85], [1.05, 1.05, 1.05]], collider: 'trunk', shadow: true },
  { id: 'saguaro', make: (l) => saguaro(97, l), lod: [80, 220], impostor: true, size: [0.8, 1.2], tint: [[0.9, 0.95, 0.9], [1.05, 1.05, 1]], collider: 'trunk', shadow: true },
  { id: 'sage', make: (l) => sagebrush(101, l), lod: [45, 110], size: [0.7, 1.3], tint: [[0.85, 0.9, 0.85], [1.1, 1.05, 1]], collider: null },
  { id: 'pear', make: (l) => pricklyPear(103, l), lod: [40, 90], size: [0.8, 1.3], tint: [[0.9, 0.95, 0.9], [1.05, 1.05, 1]], collider: null },
  { id: 'reed', make: (l) => crossed(107, l, 'reed', 1.1, 1.9, 0.9, 4), lod: [45, 100], size: [0.8, 1.25], tint: [[0.9, 0.9, 0.85], [1.1, 1.05, 0.95]], collider: null },
  { id: 'tuft', make: (l) => crossed(109, l, 'tuft', 0.45, 0.75, 1.2, 3), lod: [55, 110], size: [0.8, 1.4], tint: [[0.85, 0.85, 0.75], [1.1, 1.05, 0.9]], collider: null },
  // Part 26a: autumn maples (red, orange, gold or green, chosen by the scatter), birches and wildflower drifts
  { id: 'maple1', make: (l) => maple(149, l), lod: [70, 200], impostor: true, size: [0.85, 1.25], tint: [[1, 1, 1], [1, 1, 1]], palette: 'maple', collider: 'trunk', shadow: true },
  { id: 'maple2', make: (l) => maple(157, l), lod: [70, 200], impostor: true, size: [0.8, 1.2], tint: [[1, 1, 1], [1, 1, 1]], palette: 'maple', collider: 'trunk', shadow: true },
  { id: 'birch', make: (l) => birch(163, l), lod: [70, 200], impostor: true, size: [0.85, 1.2], tint: [[1, 1, 1], [1, 1, 1]], palette: 'birch', collider: 'trunk', shadow: true },
  { id: 'flowers', make: (l) => flowerClump(167, l), lod: [55, 110], size: [0.8, 1.35], tint: [[1, 1, 1], [1, 1, 1]], palette: 'flowers', collider: null },
  // Part 26c: bamboo clumps, only in Jade Hollow (Scatter.js)
  { id: 'bamboo1', make: (l) => bamboo(173, l), lod: [60, 190], impostor: true, size: [0.8, 1.1], tint: [[0.88, 0.95, 0.85], [1.05, 1.05, 0.95]], collider: 'trunk', shadow: true },
  { id: 'bamboo2', make: (l) => bamboo(179, l), lod: [60, 190], impostor: true, size: [0.75, 1.05], tint: [[0.85, 0.92, 0.85], [1.05, 1.08, 1]], collider: 'trunk', shadow: true },
  { id: 'rock1', make: (l) => rock(113, l, 0), lod: [90, 400], size: [0.5, 2.2], tint: [[0.8, 0.8, 0.8], [1.05, 1.05, 1.05]], collider: 'rock', shadow: true },
  { id: 'rock2', make: (l) => rock(127, l, 1), lod: [90, 400], size: [0.6, 2.5], tint: [[0.8, 0.8, 0.8], [1.05, 1.05, 1.05]], collider: 'rock', shadow: true },
  { id: 'rock3', make: (l) => rock(131, l, 2), lod: [90, 400], size: [0.8, 3.0], tint: [[0.8, 0.8, 0.8], [1.05, 1.05, 1.05]], collider: 'rock', shadow: true },
  { id: 'rock4', make: (l) => rock(137, l, 3), lod: [90, 400], size: [0.6, 2.4], tint: [[0.8, 0.8, 0.8], [1.05, 1.05, 1.05]], collider: 'rock', shadow: true },
  { id: 'rock5', make: (l) => rock(139, l, 4), lod: [90, 400], size: [0.4, 1.6], tint: [[0.8, 0.8, 0.8], [1.05, 1.05, 1.05]], collider: 'rock', shadow: true },
];
export const SPECIES_INDEX = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));

/** Build both LOD geometries for every species (plus measurements used by scatter, colliders and impostors). */
export function buildSpecies() {
  return SPECIES.map((s) => {
    const a = s.make(0), b = s.make(1);
    return { ...s, lod0: a.geo, lod1: b.geo, height: a.height, radius: a.radius, trunk: a.trunk };
  });
}
