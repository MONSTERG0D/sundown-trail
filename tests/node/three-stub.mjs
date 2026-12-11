// Minimal stand-in for the parts of Three.js used by logic under test. Not used by the game itself.
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vector3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  negate() { return this.multiplyScalar(-1); }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length() { return Math.sqrt(this.lengthSq()); }
  normalize() { return this.divideScalar(this.length() || 1); }
  lerp(v, t) { this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t; this.z += (v.z - this.z) * t; return this; }
  transformDirection() { return this; }
  toArray() { return [this.x, this.y, this.z]; }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  distanceToSquared(v) { return (this.x - v.x) ** 2 + (this.y - v.y) ** 2 + (this.z - v.z) ** 2; }
  equals(v) { return this.x === v.x && this.y === v.y && this.z === v.z; }
  fromArray(a) { return this.set(a[0], a[1], a[2]); }
}
export class Raycaster { constructor() { this.near = 0; this.far = Infinity; } set() {} intersectObjects() { return []; } }
export const EquirectangularReflectionMapping = 303, SRGBColorSpace = 'srgb';
// Part 2: Color (sRGB hex in, linear stored, like Three.js with colour management) and small extras.
const toLinear = (c) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
export class Color {
  constructor(r, g, b) { this.r = 1; this.g = 1; this.b = 1; if (g !== undefined) this.setRGB(r, g, b); else if (r !== undefined) this.set(r); }
  set(v) {
    if (v instanceof Color) return this.copy(v);
    const hex = typeof v === 'string' ? parseInt(v.replace('#', ''), 16) : v;
    this.r = toLinear(((hex >> 16) & 255) / 255); this.g = toLinear(((hex >> 8) & 255) / 255); this.b = toLinear((hex & 255) / 255);
    return this;
  }
  setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  clone() { return new Color(this.r, this.g, this.b); }
  lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  addScalar(s) { this.r += s; this.g += s; this.b += s; return this; }
  offsetHSL() { return this; }
}
export class Vector2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } set(x, y) { this.x = x; this.y = y; return this; } }
export class Vector4 { constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; } }
// Added in Part 6: enough for the combat modules' module-level scratch objects
export class Quaternion { constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; } setFromEuler() { return this; } copy(q) { Object.assign(this, q); return this; } }
export class Euler { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
export class Matrix4 { constructor() { this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; } copy() { return this; } multiplyMatrices() { return this; } invert() { return this; } } // Part 16: PostFX's module scope
// Part 20: geometry containers (the wardrobe's index subsets share buffers)
export class BufferAttribute { constructor(array, itemSize, normalized = false) { this.array = array; this.itemSize = itemSize; this.normalized = normalized; this.count = array.length / itemSize; } }
// Part 25c: typed attributes, groups and vertex normals, so procedural meshes (the horse) can be built in the tests
export class Float32BufferAttribute extends BufferAttribute { constructor(a, n, norm) { super(a instanceof Float32Array ? a : new Float32Array(a), n, norm); } }
export class Uint16BufferAttribute extends BufferAttribute { constructor(a, n, norm) { super(a instanceof Uint16Array ? a : new Uint16Array(a), n, norm); } }
export class Uint32BufferAttribute extends BufferAttribute { constructor(a, n, norm) { super(a instanceof Uint32Array ? a : new Uint32Array(a), n, norm); } }
export class BufferGeometry {
  constructor() { this.attributes = {}; this.morphAttributes = {}; this.index = null; this.boundingSphere = null; this.boundingBox = null; this.name = ''; this.morphTargetsRelative = false; this.disposed = false; this.groups = []; }
  setAttribute(n, a) { this.attributes[n] = a; return this; }
  getAttribute(n) { return this.attributes[n]; }
  setIndex(i) { this.index = Array.isArray(i) ? new BufferAttribute(new Uint32Array(i), 1) : i; return this; }
  addGroup(start, count, materialIndex = 0) { this.groups.push({ start, count, materialIndex }); }
  computeVertexNormals() {
    const p = this.attributes.position.array, n = new Float32Array(p.length), I = this.index ? this.index.array : null, tris = I ? I.length : p.length / 3;
    for (let t = 0; t < tris; t += 3) {
      const a = I ? I[t] : t, b = I ? I[t + 1] : t + 1, c = I ? I[t + 2] : t + 2;
      const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
      const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) { n[v * 3] += nx; n[v * 3 + 1] += ny; n[v * 3 + 2] += nz; }
    }
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
    this.attributes.normal = new Float32BufferAttribute(n, 3);
  }
  dispose() { this.disposed = true; }
}
