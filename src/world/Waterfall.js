import * as THREE from 'three';

/**
 * The great falls (Part 26b): the Ashwater pours over the granite lip below Falkenrath Castle and drops about 80 m into
 * the gorge. The water surface (a height grid) can't show a curtain of falling water, so the steep cells are left out of
 * it and this draws the falls instead:
 *  - the curtain: a sheet that leaves the lip, curves out and down like thrown water (x ∝ √drop), spreads a little and
 *    never cuts into the cliff behind it; streaks race down it at falling speed, it frays into foam lower down and fades
 *    at the edges and into the spray at the foot;
 *  - a smooth glassy tongue where the river bends over the lip;
 *  - foam on the plunge pool, churning outward.
 * Lit by the sky's own lights each frame, so it greys in rain and darkens at night. One draw call each.
 */
export const TUNING = { enabled: true, segsX: 28, segsY: 56, speed: 1.0, opacity: 0.94, out: 11, spread: 0.32, wobble: 0.6, poolFoam: 1, steepCell: 5 };

const FALL_VS = /* glsl */`
uniform float uTime; uniform float uWobble;
attribute vec2 aFall; // x: across (-1..1), y: down (0 at the lip .. 1 at the foot)
varying vec2 vFall; varying vec3 vWorld; varying float vFacing;
#include <common>
#include <fog_pars_vertex>
void main() {
  vFall = aFall;
  vec3 p = position;
  float t = aFall.y;
  // the curtain breathes: slow sideways ripples that grow as the water falls
  p += normal * (sin(aFall.x * 7.0 + uTime * 1.7 + t * 9.0) * 0.35 + sin(aFall.x * 17.0 - uTime * 2.3) * 0.15) * uWobble * (0.2 + t);
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vFacing = abs(dot(n, normalize(cameraPosition - world.xyz)));
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FALL_FS = /* glsl */`
uniform float uTime; uniform float uSpeed; uniform float uOpacity; uniform sampler2D tStreak; uniform vec3 uLight; uniform vec3 uWater; uniform float uLen;
varying vec2 vFall; varying vec3 vWorld; varying float vFacing;
#include <common>
#include <fog_pars_fragment>
void main() {
  float u = vFall.x * 0.5 + 0.5, t = vFall.y;
  // falling streaks: two layers at different scales, both moving at about the speed of falling water
  float fall = uTime * uSpeed;
  float s1 = texture2D(tStreak, vec2(u * 2.0, t * uLen * 0.05 - fall * 0.9)).r;
  float s2 = texture2D(tStreak, vec2(u * 4.3 + 0.37, t * uLen * 0.11 - fall * 1.6)).g;
  float streak = s1 * 0.6 + s2 * 0.4;
  // glassy near the lip, white water lower down
  float foam = smoothstep(0.42, 0.95, streak * 0.8 + t * 0.55 + (1.0 - vFacing) * 0.25);
  vec3 col = mix(uWater, vec3(0.95, 0.97, 0.98), foam) * uLight;
  float edge = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.88, u);
  float alpha = uOpacity * mix(0.55, 1.0, foam) * (0.75 + 0.25 * streak) * edge;
  alpha *= smoothstep(1.0, 0.86, t); // into the spray at the foot
  alpha *= smoothstep(0.0, 0.015, t) * 0.5 + 0.5;
  gl_FragColor = vec4(col, alpha);
  #include <fog_fragment>
}`;
const POOL_FS = /* glsl */`
uniform float uTime; uniform sampler2D tStreak; uniform vec3 uLight; uniform float uOpacity;
varying vec2 vFall; varying vec3 vWorld; varying float vFacing;
#include <common>
#include <fog_pars_fragment>
void main() {
  float r = length(vFall), a = atan(vFall.y, vFall.x);
  float churn = texture2D(tStreak, vec2(a * 0.6366 + uTime * 0.02, r * 1.5 - uTime * 0.35)).r;
  float churn2 = texture2D(tStreak, vec2(a * 1.27 - uTime * 0.03, r * 3.1 - uTime * 0.6)).g;
  float foam = smoothstep(0.35, 0.8, churn * 0.6 + churn2 * 0.4 + (1.0 - r) * 0.45);
  float alpha = uOpacity * foam * smoothstep(1.0, 0.55, r);
  gl_FragColor = vec4(vec3(0.94, 0.96, 0.97) * uLight, alpha);
  #include <fog_fragment>
}`;
const POOL_VS = /* glsl */`
attribute vec2 aFall; varying vec2 vFall; varying vec3 vWorld; varying float vFacing;
#include <common>
#include <fog_pars_vertex>
void main() { vFall = aFall; vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; vFacing = 1.0; vec4 mvPosition = viewMatrix * world; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`;

/** Tileable streak noise: long vertical streaks (red) and finer ones (green), seamless both ways. */
export function streakTexture(w = 128, h = 256, seed = 1899) {
  let s = seed >>> 0; const R = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const data = new Uint8Array(w * h * 4), a = new Float32Array(w * h), b = new Float32Array(w * h);
  const stamp = (arr, n, len, wid) => {
    for (let k = 0; k < n; k++) {
      const cx = R() * w, cy = R() * h, L = len * (0.5 + R()), W = wid * (0.5 + R()), amp = 0.4 + R() * 0.6;
      for (let y = -L; y <= L; y++) for (let x = -W * 2; x <= W * 2; x++) {
        const px = ((Math.round(cx + x) % w) + w) % w, py = ((Math.round(cy + y) % h) + h) % h;
        const f = Math.exp(-(x * x) / (W * W)) * (1 - Math.abs(y / L)) * amp;
        arr[py * w + px] = Math.min(1, arr[py * w + px] + f);
      }
    }
  };
  stamp(a, 140, 40, 2.4); stamp(b, 320, 16, 1.2);
  for (let i = 0; i < w * h; i++) { data[i * 4] = Math.round(a[i] * 255); data[i * 4 + 1] = Math.round(b[i] * 255); data[i * 4 + 2] = 0; data[i * 4 + 3] = 255; }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}

/**
 * Where the falls are, read from the river profile: the last sample before the big drop (the lip), the first one at
 * the bottom (the foot), the flow direction and width at the lip. Null when the river has no drop of 10 m or more.
 */
export function findFalls(river) {
  if (!river?.level?.length) return null;
  const L = river.level, n = L.length, wf = river.waterfall;
  let iL = -1, best = 0;
  const from = wf ? Math.max(1, wf.index - 12) : 1, to = wf ? Math.min(n - 2, wf.index + 12) : n - 2;
  for (let i = from; i < to; i++) { const d = L[i] - L[i + 1]; if (d > best) { best = d; iL = i; } }
  if (iL < 0) return null;
  while (iL > 1 && L[iL - 1] - L[iL] > 1.5) iL--; // back up to where the drop starts
  let iB = iL + 1;
  while (iB < n - 1 && L[iB] - L[iB + 1] > 0.6) iB++;
  const top = L[iL], bottom = L[iB];
  if (top - bottom < 10) return null;
  const a = Math.max(0, iL - 2), dx = river.xs[iL] - river.xs[a], dz = river.zs[iL] - river.zs[a], l = Math.hypot(dx, dz) || 1;
  return {
    lip: new THREE.Vector3(river.xs[iL], top, river.zs[iL]), foot: new THREE.Vector3(river.xs[iB], bottom, river.zs[iB]),
    dir: new THREE.Vector3(dx / l, 0, dz / l), halfWidth: river.halfWidth[iL], footWidth: river.halfWidth[iB], top, bottom, height: top - bottom, lipIndex: iL, footIndex: iB,
  };
}

/** The curtain's centre line, one point per row: thrown-water curve, pushed out wherever the cliff would cut it. */
export function curtainPath(F, groundAt, rows = TUNING.segsY, out = TUNING.out) {
  const pts = [];
  let push = 0;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows, y = F.top - F.height * t;
    let f = out * Math.sqrt(t) + push;
    for (let k = 0; k < 40 && groundAt(F.lip.x + F.dir.x * f, F.lip.z + F.dir.z * f) > y - 1.2; k++) f += 0.5; // clear of the rock
    push = Math.max(push, f - out * Math.sqrt(t)); // once pushed out, the water doesn't swing back into the cliff
    pts.push({ t, y, f });
  }
  return pts;
}

export class Falls {
  /** @param {object} river terrain river data; @param {(x, z) => number} groundAt terrain height */
  constructor(river, groundAt) {
    this.F = findFalls(river);
    this.group = new THREE.Group(); this.group.name = 'Falls';
    if (!this.F || !TUNING.enabled) return;
    const F = this.F, tex = (this.tex = streakTexture());
    const fog = THREE.UniformsLib.fog;
    this.uniforms = { uTime: { value: 0 }, uSpeed: { value: TUNING.speed }, uOpacity: { value: TUNING.opacity }, uWobble: { value: TUNING.wobble }, tStreak: { value: tex },
      uLight: { value: new THREE.Color(1, 1, 1) }, uWater: { value: new THREE.Color(0.55, 0.72, 0.74) }, uLen: { value: F.height } };
    // ---- the curtain
    const path = curtainPath(F, groundAt), X = TUNING.segsX, across = new THREE.Vector3(-F.dir.z, 0, F.dir.x);
    const pos = [], nrm = [], fall = [], idx = [];
    for (let r = 0; r < path.length; r++) {
      const { t, y, f } = path[r], hw = F.halfWidth * 0.95 * (1 + TUNING.spread * t);
      const prev = path[Math.max(0, r - 1)], next = path[Math.min(path.length - 1, r + 1)];
      const tan = new THREE.Vector3(F.dir.x * (next.f - prev.f), next.y - prev.y, F.dir.z * (next.f - prev.f)).normalize();
      const n = new THREE.Vector3().crossVectors(across, tan).normalize(); // faces out, away from the cliff
      if (n.dot(F.dir) < 0) n.negate();
      for (let c = 0; c <= X; c++) {
        const u = (c / X) * 2 - 1;
        pos.push(F.lip.x + F.dir.x * f + across.x * u * hw, y, F.lip.z + F.dir.z * f + across.z * u * hw);
        nrm.push(n.x, n.y, n.z); fall.push(u, t);
      }
    }
    for (let r = 0; r < path.length - 1; r++) for (let c = 0; c < X; c++) { const a = r * (X + 1) + c, b = a + X + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('aFall', new THREE.Float32BufferAttribute(fall, 2)); g.setIndex(idx); g.computeBoundingSphere();
    this.curtainMat = new THREE.ShaderMaterial({ uniforms: { ...fog, ...this.uniforms }, vertexShader: FALL_VS, fragmentShader: FALL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
    const curtain = new THREE.Mesh(g, this.curtainMat); curtain.name = 'Falls curtain'; curtain.renderOrder = 12; curtain.frustumCulled = true;
    this.group.add(curtain);
    // ---- foam on the plunge pool
    const R = Math.max(8, F.footWidth * 1.15), segA = 40, segR = 6, pp = [], pf = [], pi = [];
    const footCentre = new THREE.Vector3(F.lip.x + F.dir.x * path[path.length - 1].f, F.bottom + 0.12, F.lip.z + F.dir.z * path[path.length - 1].f);
    for (let r = 0; r <= segR; r++) for (let a = 0; a <= segA; a++) {
      const rr = r / segR, ang = (a / segA) * Math.PI * 2;
      pp.push(footCentre.x + Math.cos(ang) * R * rr, footCentre.y, footCentre.z + Math.sin(ang) * R * rr); pf.push(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    for (let r = 0; r < segR; r++) for (let a = 0; a < segA; a++) { const i0 = r * (segA + 1) + a, i1 = i0 + segA + 1; pi.push(i0, i1, i0 + 1, i0 + 1, i1, i1 + 1); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('aFall', new THREE.Float32BufferAttribute(pf, 2)); pg.setIndex(pi); pg.computeBoundingSphere();
    this.poolMat = new THREE.ShaderMaterial({ uniforms: { ...fog, uTime: this.uniforms.uTime, tStreak: this.uniforms.tStreak, uLight: this.uniforms.uLight, uOpacity: { value: 0.85 * TUNING.poolFoam } },
      vertexShader: POOL_VS, fragmentShader: POOL_FS, transparent: true, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -2 });
    const pool = new THREE.Mesh(pg, this.poolMat); pool.name = 'Falls pool foam'; pool.renderOrder = 11;
    this.group.add(pool);
    this.footCentre = footCentre;
  }
  /** Spray belongs where the curtain lands. */
  get sprayPosition() { return this.footCentre || null; }
  update(dt, sky) {
    if (!this.uniforms) return;
    this.uniforms.uTime.value += dt; this.uniforms.uSpeed.value = TUNING.speed; this.uniforms.uOpacity.value = TUNING.opacity; this.uniforms.uWobble.value = TUNING.wobble;
    const L = this.uniforms.uLight.value;
    if (sky?.hemiLight && sky?.sunLight) {
      const h = sky.hemiLight, s = sky.sunLight;
      const a = h.intensity * 0.55, b = s.intensity * 0.32;
      L.setRGB(Math.min(1.25, h.color.r * a + s.color.r * b), Math.min(1.25, h.color.g * a + s.color.g * b), Math.min(1.25, h.color.b * a + s.color.b * b));
    }
  }
  dispose() {
    this.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    this.curtainMat?.dispose(); this.poolMat?.dispose(); this.tex?.dispose();
  }
}
