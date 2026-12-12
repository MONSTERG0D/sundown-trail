import { WORLD } from './world.js';

/**
 * Part 26c: Jade Hollow, the warm-spring valley north of Mirror Lake, and the Temple of the Quiet Rain.
 * Chinese miners who worked the Greywind lodes found springs here that keep the snow off and the mist hanging,
 * planted bamboo from home round them and built a small temple. Pure data: the terrain (a deep bowl with a level
 * floor, the springs carved into it), the scatter (bamboo groves, kept off the temple ground and the paths) and the
 * game (src/world/JadeHollow.js) all read it. World metres; "relative" means from the hollow's middle (x, z).
 */
const L = WORLD.locations.jadeHollow;
const H = Math.PI / 2;

/** The courtyard and its neighbours, relative: [part, dx, dz, yaw, scale along the part's x, lift]. tools/blender/export_blend.py has the same list. */
function layout() {
  const P = [['hall', 5, -33, 0], ['gate', 5, -3, 0], ['burner', 5, -15, 0]];
  for (const x of [-8.55, -3.65, 18.55, 13.65]) P.push(['wall', x, -3, 0, 0.817]);
  for (let k = 0; k < 7; k++) { const z = -6 - k * 6; P.push([k === 3 ? 'moongate' : 'wall', -11, z, -H]); P.push([k === 3 ? 'moongate' : 'wall', 21, z, H]); }
  for (let k = 0; k < 5; k++) P.push(['wall', -11 + 3.2 + k * 6.4, -45, Math.PI, 1.067]);
  for (const [x, z] of [[-1, 9], [11, 9], [-1, 21], [11, 21], [-3, -19], [13, -19]]) P.push(['lantern', x, z, 0]);
  P.push(['pagoda', 33, -23, 0.4], ['pavilion', -23, -1, 0.2], ['bridge', -14, 28, -2.034]);
  P.push(['lantern_red', 1.8, -3, 0, 1, 3.6], ['lantern_red', 8.2, -3, 0, 1, 3.6]);
  return P;
}

export const HOLLOW = Object.freeze({
  name: L.name, x: L.x, z: L.z,
  floor: L.padY, inner: 58, outer: 150, wobble: 12, // the bowl: a level floor out to `inner`, cliffs up to the old ridges by `outer`
  grove: 140, // bamboo grows this far from the middle (thinning over the last 30 m, up the lower walls)
  /** The warm springs [x, z, radius]: one big pool by the pavilion, a smaller one, and three under the little bridge. */
  springs: Object.freeze([[-320, -793, 7.5], [-328, -776, 4.5], [-316, -781, 2.6], [-309, -777, 2.6], [-302, -774, 2.6]]),
  springDepth: 1.6,
  /** Stone paving, relative: points and width. The first is the whole courtyard. */
  paths: Object.freeze([
    { pts: [[5, -3.2], [5, -44.8]], w: 31.6, name: 'courtyard', box: true }, // a straight north-south strip: tested as a box
    { pts: [[5, 27], [5, -3]], w: 3.4, name: 'gate' },
    { pts: [[-11.3, -24], [-16, -19.5], [-19.6, -5.5]], w: 2.2, name: 'west' },
    { pts: [[21.3, -24], [29.3, -23.6]], w: 2.2, name: 'east' },
    { pts: [[-20, 2.6], [-15.5, 9], [-13.2, 17.5], [-12.1, 23.7]], w: 2.0, name: 'springs' },
    { pts: [[-12.1, 23.7], [-6, 21.2], [3.3, 19]], w: 2.0, name: 'bridge east' },
    { pts: [[-16.1, 32.2], [-22, 34], [-27, 33.6]], w: 1.8, name: 'bridge west' },
  ].map((p) => Object.freeze(p))),
  /** Round clearings, relative [dx, dz, r]: the pagoda, the pavilion, the bridge. */
  clearings: Object.freeze([[33, -23, 5], [-23, -1, 5], [-14, 28, 5.5]]),
  layout: Object.freeze(layout().map((p) => Object.freeze(p))),
});

const segDist = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
/** True where plants keep off (the temple ground and the paths), with `margin` metres to spare. World coordinates. */
export function hollowClear(x, z, margin = 0) {
  const rx = x - HOLLOW.x, rz = z - HOLLOW.z;
  if (rx < -40 - margin || rx > 42 + margin || rz < -50 - margin || rz > 40 + margin) return false;
  for (const p of HOLLOW.paths) {
    if (p.box) { const [[ax, az], [, bz]] = p.pts; if (Math.abs(rx - ax) < p.w / 2 + margin && rz < Math.max(az, bz) + margin && rz > Math.min(az, bz) - margin) return true; continue; }
    for (let i = 1; i < p.pts.length; i++) if (segDist(rx, rz, p.pts[i - 1][0], p.pts[i - 1][1], p.pts[i][0], p.pts[i][1]) < p.w / 2 + margin) return true;
  }
  for (const [cx, cz, r] of HOLLOW.clearings) if (Math.hypot(rx - cx, rz - cz) < r + margin) return true;
  return false;
}
