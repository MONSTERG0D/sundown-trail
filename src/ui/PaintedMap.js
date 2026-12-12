import * as THREE from 'three';
import { TUNING as PFX } from '../render/PostFX.js';

/**
 * The painted map (Part 26a, lush painted western). Ashwater County photographed from straight above by an
 * orthographic camera (the land, the water, roads, rails, towns and the ranch) under a map-maker's afternoon light
 * from the north-west, tone-mapped like the game, then painted over on a canvas: every tree becomes a soft round
 * crown in its own colour (pines blue-green, oaks green, maples red, orange and gold, birches light green, aspens
 * yellow) with a shadow to the south-east, a little more colour, and a darkened edge. The map screen lays the old
 * parchment's ink lightly over it. Made the first time the map opens (well under a second on a PC) and kept.
 * Everything else (people, horses, sky, clouds, grass, effects) is hidden for the photograph.
 */
export const TUNING = {
  sizeHigh: 2048, sizeLow: 1024, trees: true, treeScale: 1.0, saturation: 1.12, contrast: 1.06, green: 1, vignette: 0.5, exposure: 1.08,
  relief: 0.85, reliefZ: 2.4, // painted hill shading laid over the photograph: strength, and how much the slopes are exaggerated
  water: 0.82, // how strongly the river and lakes are repainted in clear blue-green (deeper is darker)
  sunFrom: [-0.62, 0.55, -0.56], // the light: high in the north-west, so hills shade to the south-east
  show: ['Terrain', 'Water', 'Props', 'Railroad', 'World density', 'Towns', 'Ranch', 'Homestead', 'Garage', 'Story sets', 'Castle town', 'Bamboo hollow'],
};

const CROWN = { // base colours by species family (sRGB 0..255); tints multiply these
  pine: [44, 84, 64], oak: [86, 128, 54], aspen: [222, 182, 62], dead: [118, 102, 84], saguaro: [92, 126, 70], birch: [150, 196, 96], maple: [230, 120, 60],
};
const familyOf = (id) => (id.startsWith('pine') ? 'pine' : id.startsWith('oak') ? 'oak' : id.startsWith('maple') ? 'maple' : id.startsWith('aspen') ? 'aspen' : id.startsWith('dead') ? 'dead' : id);
const PALETTED = new Set(['maple', 'birch']); // their tint is the whole colour, not a shade of the base

const TONE = /* glsl */`
uniform sampler2D tInput; uniform float uExposure; uniform float uSat; uniform float uContrast; uniform float uGreen; varying vec2 vUv;
vec3 RRTAndODTFit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c = IN * (c / 0.6); c = RRTAndODTFit(c); return clamp(OUT * c, 0.0, 1.0);
}
vec3 toSRGB(vec3 c) { return mix(c * 12.92, pow(c, vec3(1.0 / 2.4)) * 1.055 - 0.055, step(0.0031308, c)); }
vec3 rgb2hsv(vec3 c) { vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g)); vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); float e = 1.0e-10; return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x); }
vec3 hsv2rgb(vec3 c) { vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }
void main() {
  vec3 c = toSRGB(aces(texture2D(tInput, vUv).rgb * uExposure));
  vec3 h = rgb2hsv(c);
  // olive and yellow-green grass toward a fresh green (hues ~45°–110° pulled toward ~100°); reds, ochres and blues untouched
  float w = smoothstep(0.11, 0.16, h.x) * (1.0 - smoothstep(0.30, 0.36, h.x)) * uGreen;
  h.x = mix(h.x, 0.275, w * 0.55); h.y = clamp(h.y * mix(uSat, uSat * 1.12, w), 0.0, 1.0);
  c = hsv2rgb(h);
  c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(c, 1.0);
}`;

/**
 * Photographs and paints the map. Synchronous; call it while the game is paused (the map screen).
 * @param {object} game
 * @param {number} size pixels across (the world is 2048 m across)
 * @returns {{ canvas: HTMLCanvasElement, size: number, ms: number }}
 */
export function paintMap(game, size) {
  const t0 = performance.now(), g = game, r = g.renderer, scene = g.scene, half = 1024;
  const half16 = !!g.get('postfx')?.halfFloat;
  const hdr = new THREE.WebGLRenderTarget(size, size, { type: half16 ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: true });
  const ldr = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, depthBuffer: false });
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 10, 4000);
  cam.position.set(0, 1800, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  // hide all but the land and what's built on it
  const keep = new Set(TUNING.show), hidden = [];
  for (const o of scene.children) { if (o.isLight || o.isCamera || o.type === 'Object3D' || keep.has(o.name) || !o.visible) continue; o.visible = false; hidden.push(o); }
  // a map-maker's light; no fog; no shadows (the shadow box covers only the ground around Eli)
  const sky = g.get('sky'), sun = sky?.sunLight, hemi = sky?.hemiLight, fog = scene.fog;
  const saved = { bg: scene.background, clear: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha(), auto: r.shadowMap.autoUpdate, fogD: fog?.density };
  if (sun) Object.assign(saved, { sp: sun.position.clone(), st: sun.target.position.clone(), si: sun.intensity, sc: sun.color.clone() });
  if (hemi) Object.assign(saved, { hi: hemi.intensity, hc: hemi.color.clone(), hg: hemi.groundColor.clone() });
  if (fog && 'density' in fog) fog.density = 0;
  scene.background = null; r.shadowMap.autoUpdate = false;
  const [lx, ly, lz] = TUNING.sunFrom;
  if (sun) { sun.position.set(lx * 1000, ly * 1000, lz * 1000); sun.target.position.set(0, 0, 0); sun.target.updateMatrixWorld(); sun.intensity = 2.5; sun.color.setRGB(1, 0.98, 0.94); }
  if (hemi) { hemi.intensity = 1.0; hemi.color.setRGB(0.74, 0.82, 0.96); hemi.groundColor.setRGB(0.5, 0.43, 0.33); }
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tInput: { value: hdr.texture }, uExposure: { value: TUNING.exposure * (PFX.exposure || 1) }, uSat: { value: TUNING.saturation }, uContrast: { value: TUNING.contrast }, uGreen: { value: TUNING.green } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: TONE, depthTest: false, depthWrite: false,
  }));
  const quadScene = new THREE.Scene(); quadScene.add(quad); quad.frustumCulled = false;
  const px = new Uint8Array(size * size * 4);
  try {
    if (sun?.castShadow && sun.shadow?.map) { r.setRenderTarget(sun.shadow.map); r.setClearColor(0xffffff, 1); r.clear(); } // all lit
    r.setRenderTarget(hdr); r.setClearColor(0x4f6a3a, 1); r.clear();
    r.render(scene, cam);
    r.setRenderTarget(ldr); r.render(quadScene, cam);
    r.readRenderTargetPixels(ldr, 0, 0, size, size, px);
  } finally {
    r.setRenderTarget(null); r.setClearColor(saved.clear, saved.alpha); r.shadowMap.autoUpdate = saved.auto;
    if (sun?.shadow) sun.shadow.needsUpdate = true;
    if (fog && 'density' in fog) fog.density = saved.fogD;
    scene.background = saved.bg;
    if (sun) { sun.position.copy(saved.sp); sun.target.position.copy(saved.st); sun.target.updateMatrixWorld(); sun.intensity = saved.si; sun.color.copy(saved.sc); }
    if (hemi) { hemi.intensity = saved.hi; hemi.color.copy(saved.hc); hemi.groundColor.copy(saved.hg); }
    for (const o of hidden) o.visible = true;
    hdr.dispose(); ldr.dispose(); quad.geometry.dispose(); quad.material.dispose();
  }
  // onto a canvas (GL rows run bottom-up; the camera's up is −Z, so row 0 of the canvas is north, z = −1024)
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), img = x.createImageData(size, size), row = size * 4;
  for (let j = 0; j < size; j++) img.data.set(px.subarray((size - 1 - j) * row, (size - j) * row), j * row);
  x.putImageData(img, 0, 0);
  const td = g.get('terrain')?.data;
  if (td?.heights && TUNING.relief > 0) paintRelief(x, td, size);
  if (td?.heights && td.waterY && TUNING.water > 0) paintWater(x, td, size);
  if (TUNING.trees) paintTrees(x, g.get('vegetation'), size);
  if (TUNING.vignette > 0) {
    const vg = x.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size * 0.74);
    vg.addColorStop(0, 'rgba(60,40,20,0)'); vg.addColorStop(1, `rgba(60,40,20,${TUNING.vignette})`);
    x.fillStyle = vg; x.fillRect(0, 0, size, size);
  }
  return { canvas: c, size, ms: Math.round(performance.now() - t0) };
}

const N = 1025, SP = 2, NONE = -10000; // the terrain grid: 1025 × 1025 heights, 2 m apart, from (−1024, −1024)

/** Hill shading from the height grid, exaggerated, laid over the photograph with 'overlay' (grey 128 leaves it alone). */
export function paintRelief(x, data, size) {
  const H = data.heights, Z = TUNING.reliefZ, [a, b, c] = TUNING.sunFrom, ll = Math.hypot(a, b, c), lx = a / ll, ly = b / ll, lz = c / ll;
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const cx = cv.getContext('2d'), img = cx.createImageData(N, N), px = img.data, k = TUNING.relief;
  for (let j = 0; j < N; j++) {
    const j0 = j > 0 ? j - 1 : 0, j1 = j < N - 1 ? j + 1 : N - 1;
    for (let i = 0; i < N; i++) {
      const i0 = i > 0 ? i - 1 : 0, i1 = i < N - 1 ? i + 1 : N - 1;
      const gx = ((H[j * N + i1] - H[j * N + i0]) / ((i1 - i0) * SP)) * Z, gz = ((H[j1 * N + i] - H[j0 * N + i]) / ((j1 - j0) * SP)) * Z;
      const d = (-gx * lx + ly - gz * lz) / Math.sqrt(gx * gx + 1 + gz * gz) - ly; // lit minus flat: −1..1
      const v = Math.max(46, Math.min(236, 128 + 127 * k * (d > 0 ? d * 0.95 : d * 0.9))); // capped, so steep shade stays paint, not black
      const o = (j * N + i) * 4; px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255;
    }
  }
  cx.putImageData(img, 0, 0);
  x.save(); x.globalCompositeOperation = 'overlay'; x.imageSmoothingQuality = 'high'; x.drawImage(cv, 0, 0, size, size); x.restore();
}

/** The river and lakes repainted in clear water colours: turquoise in the shallows, deep blue in the middle, a pale shore line. */
export function paintWater(x, data, size) {
  const H = data.heights, W = data.waterY, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const cx = cv.getContext('2d'), img = cx.createImageData(N, N), px = img.data, A = Math.round(255 * TUNING.water);
  const wet = (i, j) => { if (i < 0 || j < 0 || i >= N || j >= N) return false; const w = W[j * N + i]; return w > NONE / 2 && w > H[j * N + i] + 0.05; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (!wet(i, j)) continue;
    const o = (j * N + i) * 4, depth = W[j * N + i] - H[j * N + i], t = Math.min(1, depth / 3.5);
    const shore = !wet(i + 1, j) || !wet(i - 1, j) || !wet(i, j + 1) || !wet(i, j - 1);
    if (shore) { px[o] = 196; px[o + 1] = 228; px[o + 2] = 222; px[o + 3] = A; continue; }
    px[o] = 70 - 46 * t; px[o + 1] = 176 - 82 * t; px[o + 2] = 186 - 34 * t; px[o + 3] = A; // turquoise → deep blue
  }
  cx.putImageData(img, 0, 0);
  x.save(); x.imageSmoothingQuality = 'high'; x.drawImage(cv, 0, 0, size, size); x.restore();
}

/** Every tree as a soft crown: a shadow pass to the south-east, then the crowns with a sunlit dab to the north-west. */
export function paintTrees(x, veg, size) {
  if (!veg?.chunks || !veg.species) return 0;
  const k = size / 2048, half = 1024;
  const fam = veg.species.map((s) => (s.collider === 'trunk' ? familyOf(s.id) : null));
  const rad = veg.species.map((s) => (s.radius || 2.2) * 0.7);
  let n = 0;
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 0) x.fillStyle = 'rgba(24,30,18,0.3)';
    for (const ch of veg.chunks) ch.lists?.forEach((l, si) => {
      const f = fam[si]; if (!f) return;
      const base = CROWN[f] || CROWN.oak, pal = PALETTED.has(f), thin = f === 'saguaro' ? 0.35 : f === 'dead' ? 0.6 : 1;
      for (let i = 0; i < l.length; i += 8) {
        const sx = (l[i] + half) * k, sy = (l[i + 2] + half) * k, rr = Math.max(0.8, rad[si] * l[i + 4] * k * TUNING.treeScale * thin);
        if (pass === 0) { x.beginPath(); x.ellipse(sx + rr * 0.6, sy + rr * 0.55, rr * 1.05, rr * 0.8, 0.7, 0, Math.PI * 2); x.fill(); continue; }
        const cr = pal ? 255 * Math.min(1, l[i + 5]) * 0.86 : base[0] * l[i + 5], cg = pal ? 255 * Math.min(1, l[i + 6]) * 0.84 : base[1] * l[i + 6], cb = pal ? 255 * Math.min(1, l[i + 7]) * 0.66 : base[2] * l[i + 7];
        x.fillStyle = `rgb(${cr | 0},${cg | 0},${cb | 0})`; x.beginPath(); x.arc(sx, sy, rr, 0, Math.PI * 2); x.fill();
        if (rr > 1.5) { x.fillStyle = `rgba(${Math.min(255, cr * 1.3 + 34) | 0},${Math.min(255, cg * 1.3 + 34) | 0},${Math.min(255, cb * 1.25 + 22) | 0},0.6)`; x.beginPath(); x.arc(sx - rr * 0.32, sy - rr * 0.34, rr * 0.52, 0, Math.PI * 2); x.fill(); }
        n++;
      }
    });
  }
  return n;
}
