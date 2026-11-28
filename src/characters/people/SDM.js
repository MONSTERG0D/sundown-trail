/**
 * Reader for .sdm files ("Sundown people mesh", Part 19), written by tools/blender/people.py.
 *
 * Layout (little-endian): 'SDM1', u32 header length, JSON header (padded to 4 bytes), then a binary blob in which
 * every buffer starts on a 4-byte boundary. The header lists, per LOD, the parts (face / body / hair) with byte
 * offsets into the blob:
 *   position f32×3 (game space: −Z forward, +X the character's right, Y up, metres), normal i8×3 (normalized),
 *   uv u16×2 (normalized, Blender's bottom-left origin), skinIndex u8×4 (game bone indices, Bones.js order),
 *   skinWeight u8×4 (normalized), slot u8 (tint slot, header.slots), piece u8 (version 2: wardrobe piece, header.pieces),
 *   index u16|u32,
 *   morphs: [{ name, count, index u32[count], delta f32×3[count] }] (sparse; position deltas only).
 * The header also carries the model's joints (model-space rest positions of the 32 game bones), its default tints,
 * textures, height, outfit and style. Pure JS (no Three.js) so the node tests can read real files.
 */

const MAGIC = 'SDM1';

/**
 * @param {ArrayBuffer} buffer the whole file
 * @param {{morphs?: (name: string) => boolean}} opts morphs: which morphs to expand (default all)
 * @returns {{header: object, lods: Array<Array<object>>, bytes: number}} parts hold typed-array views into `buffer`
 *   (no copies) plus dense morph deltas: part.morphs = [{ name, delta: Float32Array(count*3) }]
 */
export function parseSDM(buffer, { morphs = null } = {}) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 8) throw new Error('sdm: not a file');
  const u8 = new Uint8Array(buffer);
  if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== MAGIC) throw new Error('sdm: bad magic');
  const hlen = new DataView(buffer).getUint32(4, true);
  if (8 + hlen > buffer.byteLength) throw new Error('sdm: truncated header');
  const header = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hlen)));
  if (header.format !== 'sundown-sdm') throw new Error('sdm: unknown format');
  const base = 8 + hlen;
  const view = (T, off, n) => {
    const at = base + off;
    if (at + n * T.BYTES_PER_ELEMENT > buffer.byteLength) throw new Error('sdm: buffer out of range');
    return new T(buffer, at, n);
  };
  const lods = header.lods.map((lod) => lod.parts.map((p) => {
    const n = p.count;
    const part = {
      name: p.name, material: p.material, count: n,
      position: view(Float32Array, p.position, n * 3),
      normal: view(Int8Array, p.normal, n * 3),
      uv: view(Uint16Array, p.uv, n * 2),
      skinIndex: view(Uint8Array, p.skinIndex, n * 4),
      skinWeight: view(Uint8Array, p.skinWeight, n * 4),
      slot: view(Uint8Array, p.slot, n),
      piece: p.piece !== undefined ? view(Uint8Array, p.piece, n) : null, // Part 20: wardrobe piece per vertex (header.pieces)
      index: p.indexType === 'u32' ? view(Uint32Array, p.index, p.indexCount) : view(Uint16Array, p.index, p.indexCount),
      morphs: [],
    };
    for (const m of p.morphs || []) {
      if (morphs && !morphs(m.name)) continue;
      const idx = view(Uint32Array, m.index, m.count), d = view(Float32Array, m.delta, m.count * 3);
      const dense = new Float32Array(n * 3);
      for (let i = 0; i < m.count; i++) {
        const v = idx[i] * 3, s = i * 3;
        dense[v] = d[s]; dense[v + 1] = d[s + 1]; dense[v + 2] = d[s + 2];
      }
      part.morphs.push({ name: m.name, delta: dense });
    }
    return part;
  }));
  return { header, lods, bytes: buffer.byteLength };
}

/**
 * The skeleton of a model from its joints: per-bone offsets from the parent (THREE.Bone positions) and model-space
 * rest positions, both Float32Array(3 × bones). `bones` is [[name, parent], ...] in parent-before-child order.
 */
export function skeletonFromJoints(joints, bones) {
  const n = bones.length, offset = new Float32Array(n * 3), rest = new Float32Array(n * 3), at = {};
  bones.forEach(([name, parent, def], i) => {
    const p = parent ? at[parent] : [0, 0, 0];
    let j = joints[name];
    if (!j) { // a bone added after the model was built (e.g. the hair bones): its default offset from the parent
      if (!def || !p) throw new Error(`sdm: no joint for ${name}`);
      j = [p[0] + def[0], p[1] + def[1], p[2] + def[2]];
    }
    at[name] = j; rest.set(j, i * 3);
    for (let k = 0; k < 3; k++) offset[i * 3 + k] = j[k] - p[k];
  });
  return { offset, rest };
}
