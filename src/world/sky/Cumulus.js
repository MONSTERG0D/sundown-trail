import * as THREE from 'three';

/**
 * Painted cumulus (Part 26a, lush painted western). Big sunlit cloud heaps over the county, each a cluster of soft
 * billboard puffs, all in ONE instanced draw call. They drift with the wind and wrap around the camera so the sky never
 * runs out; the sun lights their crowns and shades their bellies; the sky palette colours them (gold at sunset, blue-grey
 * at night, slate in a storm); the weather's cloud cover decides how many show. Puffs are sorted back to front a few
 * times a second (cheap: a few hundred) so the soft edges layer correctly.
 */
export const TUNING = { enabled: true, clouds: 48, puffsMin: 9, puffsMax: 18, altitude: [340, 480], area: 3800, size: [80, 175], speed: 1.0, opacity: 0.95, sortEvery: 0.3 };

/** Four soft puff shapes in a 2×2 atlas (alpha = density, red = inner light for the shading). */
function puffAtlas(size = 256, rand = Math.random) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), h = size / 2;
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * h, oy = Math.floor(v / 2) * h;
    x.save(); x.beginPath(); x.rect(ox, oy, h, h); x.clip();
    for (let b = 0; b < 26; b++) { // overlapping round lumps, denser in the middle
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * h * 0.24, r = h * (0.12 + rand() * 0.14);
      const cx = ox + h / 2 + Math.cos(a) * d, cy = oy + h / 2 + Math.sin(a) * d * 0.8 + h * 0.04;
      const g = x.createRadialGradient(cx - r * 0.25, cy - r * 0.35, r * 0.1, cx, cy, r);
      g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.55, 'rgba(200,200,200,0.35)'); g.addColorStop(1, 'rgba(120,120,120,0)');
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    }
    x.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true;
  return tex;
}

const VERT = /* glsl */`
attribute vec4 aPuff;   // offset from the cloud centre (x, y, z), size
attribute vec4 aCloud;  // cloud centre (x, y, z), show threshold (0..1)
attribute float aVar;   // atlas cell 0..3
uniform vec3 uDrift; uniform float uArea; uniform vec3 uCam; uniform vec3 uSunDir; uniform float uCover;
varying vec2 vUv; varying float vShade; varying float vAlpha; varying float vFog; varying float vRim;
void main() {
  vec3 c = aCloud.xyz + vec3(uDrift.x, 0.0, uDrift.z);
  c.xz = uCam.xz + mod(c.xz - uCam.xz + uArea * 0.5, uArea) - uArea * 0.5; // wrap around the camera
  vec3 p = c + aPuff.xyz;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  mv.xy += position.xy * aPuff.w;
  gl_Position = projectionMatrix * mv;
  float cell = aVar;
  vUv = uv * 0.5 + vec2(mod(cell, 2.0), floor(cell / 2.0)) * 0.5;
  // light: crowns bright, bellies shaded, the sun side of the heap brighter still
  vec3 n = normalize(aPuff.xyz + vec3(0.0, aPuff.w * 0.6, 0.0));
  vShade = clamp(0.3 + 0.6 * (aPuff.y / max(aPuff.w * 0.9, 1.0)) + 0.32 * dot(n, uSunDir), 0.0, 1.0);
  vRim = pow(clamp(1.0 - abs(dot(normalize(p - uCam), uSunDir)) , 0.0, 1.0), 3.0);
  float show = smoothstep(aCloud.w - 0.06, aCloud.w + 0.06, uCover);
  float d = length(p.xz - uCam.xz);
  vAlpha = show * (1.0 - smoothstep(uArea * 0.36, uArea * 0.5, d));
  vFog = smoothstep(uArea * 0.12, uArea * 0.5, d);
}`;

const FRAG = /* glsl */`
uniform sampler2D uTex; uniform vec3 uLit; uniform vec3 uShadeCol; uniform vec3 uFogCol; uniform float uOpacity;
varying vec2 vUv; varying float vShade; varying float vAlpha; varying float vFog; varying float vRim;
void main() {
  vec4 t = texture2D(uTex, vUv);
  float a = t.a * 1.9 * vAlpha * uOpacity;
  if (a < 0.01) discard;
  float s = clamp(vShade + (t.r - 0.45) * 0.55, 0.0, 1.0);
  vec3 col = mix(uShadeCol, uLit, smoothstep(0.1, 0.95, s));
  col += uLit * vRim * 0.12;
  col = mix(col, uFogCol, vFog * 0.75);
  gl_FragColor = vec4(col, min(a, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Cumulus {
  /** @param {THREE.Scene} scene @param {() => number} rand seeded random */
  constructor(scene, rand = Math.random, T = TUNING) {
    this.T = T; this.drift = new THREE.Vector3(); this._sortT = 0;
    const puffs = [];
    for (let c = 0; c < T.clouds; c++) {
      const cx = (rand() - 0.5) * T.area, cz = (rand() - 0.5) * T.area, cy = T.altitude[0] + rand() * (T.altitude[1] - T.altitude[0]);
      const big = T.size[0] + rand() * (T.size[1] - T.size[0]), n = T.puffsMin + Math.floor(rand() * (T.puffsMax - T.puffsMin + 1)), show = rand();
      const wide = 1.4 + rand() * 1.2;
      for (let k = 0; k < n; k++) {
        const t = k / Math.max(1, n - 1), a = rand() * Math.PI * 2;
        const ox = Math.cos(a) * big * wide * (0.15 + rand() * 0.55), oz = Math.sin(a) * big * 0.7 * (0.15 + rand() * 0.5);
        const oy = big * (0.05 + 0.55 * Math.max(0, 1 - Math.hypot(ox / (big * wide), oz / big) * 1.4) * (0.4 + rand() * 0.8)) - big * 0.1 * t;
        puffs.push({ c: [cx, cy, cz, show], p: [ox, oy, oz, big * (0.7 + rand() * 0.6) * (1 - 0.3 * Math.abs(ox) / (big * wide))], v: Math.floor(rand() * 4) });
      }
    }
    this.puffs = puffs;
    const base = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index; geo.setAttribute('position', base.getAttribute('position')); geo.setAttribute('uv', base.getAttribute('uv'));
    const N = puffs.length;
    this.aCloud = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.aPuff = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.aVar = new THREE.InstancedBufferAttribute(new Float32Array(N), 1);
    for (const a of [this.aCloud, this.aPuff, this.aVar]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCloud', this.aCloud); geo.setAttribute('aPuff', this.aPuff); geo.setAttribute('aVar', this.aVar);
    geo.instanceCount = N;
    this._order = puffs.map((_, i) => i); this._write();
    this.tex = puffAtlas(256, rand);
    this.uniforms = {
      uTex: { value: this.tex }, uDrift: { value: this.drift }, uArea: { value: T.area }, uCam: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uCover: { value: 0.3 }, uLit: { value: new THREE.Color(1, 1, 1) }, uShadeCol: { value: new THREE.Color(0.6, 0.66, 0.75) }, uFogCol: { value: new THREE.Color(0.8, 0.85, 0.9) }, uOpacity: { value: T.opacity },
    };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true, fog: false, toneMapped: true });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'Cumulus'; this.mesh.frustumCulled = false; this.mesh.renderOrder = -900; // after the dome, before anything solid's transparency
    scene.add(this.mesh);
    base.dispose();
  }

  _write() {
    const P = this.puffs, c = this.aCloud.array, p = this.aPuff.array, v = this.aVar.array;
    this._order.forEach((pi, i) => { const q = P[pi]; c.set(q.c, i * 4); p.set(q.p, i * 4); v[i] = q.v; });
    this.aCloud.needsUpdate = this.aPuff.needsUpdate = this.aVar.needsUpdate = true;
  }

  /**
   * @param {number} dt
   * @param {THREE.Camera} cam
   * @param {{ sun: THREE.Vector3, sunColor: THREE.Color, zenith: THREE.Color, horizon: THREE.Color, fog: THREE.Color, cover: number, dark: number, daylight: number, wind: {x:number,z:number}|null }} s
   */
  update(dt, cam, s) {
    const T = this.T, U = this.uniforms;
    this.mesh.visible = T.enabled;
    if (!T.enabled) return;
    const wx = s.wind ? s.wind.x : 2.4, wz = s.wind ? s.wind.z : 0.7;
    this.drift.x += wx * T.speed * dt; this.drift.z += wz * T.speed * dt;
    U.uCam.value.copy(cam.position); U.uSunDir.value.copy(s.sun); U.uArea.value = T.area; U.uOpacity.value = T.opacity;
    U.uCover.value = Math.min(1, 0.32 + s.cover * 0.95);
    const day = s.daylight, dark = s.dark;
    // lit crowns: white by day, warm at sunset (the sun colour), moonlit blue at night; storms grey everything
    // (Part 26d fix: the warm share is clamped, so below the horizon it no longer overshoots the sun colour into magenta)
    const low = 1 - Math.min(1, Math.max(0, s.sun.y * 3)); // 0 with the sun high, 1 at the horizon and below it
    U.uLit.value.setRGB(1, 1, 1).lerp(s.sunColor, (0.35 + 0.4 * low) * Math.min(1, day * 3)).lerp(_moon.set(0.62, 0.7, 0.9), 1 - Math.min(1, day * 2.5))
      .multiplyScalar(0.25 + 0.95 * day).lerp(_slate.set(0.55, 0.58, 0.62), dark * 0.7);
    U.uShadeCol.value.copy(s.zenith).lerp(s.horizon, 0.55).multiplyScalar(0.55 + 0.22 * day).lerp(_slate.set(0.28, 0.3, 0.34), dark * 0.6);
    U.uFogCol.value.copy(s.horizon);
    // back-to-front, a few times a second
    if ((this._sortT -= dt) <= 0) {
      this._sortT = T.sortEvery;
      const cx = cam.position.x, cz = cam.position.z, A = T.area, P = this.puffs, dist = new Float32Array(P.length);
      for (let i = 0; i < P.length; i++) {
        const q = P[i]; let x = q.c[0] + this.drift.x, z = q.c[2] + this.drift.z;
        x = cx + ((((x - cx + A / 2) % A) + A) % A) - A / 2; z = cz + ((((z - cz + A / 2) % A) + A) % A) - A / 2;
        const dx = x + q.p[0] - cx, dy = q.c[1] + q.p[1] - cam.position.y, dz = z + q.p[2] - cz; dist[i] = dx * dx + dy * dy + dz * dz;
      }
      this._order.sort((a, b) => dist[b] - dist[a]);
      this._write();
    }
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.material.dispose(); this.tex.dispose(); }
}
const _slate = new THREE.Color(), _moon = new THREE.Color();
