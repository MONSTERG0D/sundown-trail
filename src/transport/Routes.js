import { WORLD } from '../data/world.js';
import { sampleCatmullRom } from '../world/terrain/Splines.js';
import { RailLine } from './Track.js';

/**
 * Road routes for the traffic (Part 18), free of rendering so Node tests can check them: the round trips, and
 * buildRoute(), which follows the road graph there and back on the right-hand lane with a U-turn at each end.
 */
/** Round trips: places (WORLD.locations ids; 'edge' runs off the map past the Fort Granger road). */
export const ROUTES = [
  { id: 'stage', kind: 'stage', name: 'Overland Stage', places: ['fortGrangerRoad', 'copperbell', 'saltmesaPost'] },
  { id: 'lumber', kind: 'lumber', name: 'Greywind lumber wagon', places: ['lumberCamp', 'copperbell'] },
  { id: 'ore', kind: 'ore', name: 'Copper Gulch ore wagon', places: ['copperGulchMine', 'ironhornJunction'] },
  { id: 'emigrants', kind: 'covered', name: 'Emigrant wagon', places: ['fortGrangerRoad', 'copperbell', 'ironhornJunction'] },
  { id: 'stage2', kind: 'stage', name: 'Blackstone Stage', places: ['ironhornJunction', 'copperbell', 'blackstoneEstate'] },
  { id: 'farm', kind: 'farm', name: 'McCall hay wagon', places: ['mccallHomestead', 'copperbell'] },
  { id: 'supply', kind: 'covered', name: 'Voss supply wagon', places: ['vossHomestead', 'copperbell', 'ranch'] },
];

/** A place's point on the road (the Fort Granger edge runs 60 m off the map). */
export function placePoint(id) {
  if (id === 'fortGrangerRoad') return [1060, -80];
  const L = WORLD.locations[id];
  if (id === 'ironhornJunction') return [128, 412];
  return [L.x, L.z];
}

/**
 * Builds the closed path of a round trip on the roads: there along the right lane, a U-turn, back along the other
 * lane, a U-turn. Returns { path (RailLine, y = ground), stops: [{ S, place, end }] }.
 */
export function buildRoute(graph, terrain, places, lane = 1.55) {
  const legs = [];
  for (let i = 0; i < places.length - 1; i++) {
    const [ax, az] = placePoint(places[i]), [bx, bz] = placePoint(places[i + 1]);
    const A = graph.nearest(ax, az), Bn = graph.nearest(bx, bz), ids = graph.path(A.id, Bn.id) || [A.id, Bn.id];
    const pts = ids.map((k) => [graph.x[k], graph.z[k]]);
    if (places[i] === 'fortGrangerRoad') pts.unshift([ax, az]);
    if (places[i + 1] === 'fortGrangerRoad') pts.push([bx, bz]);
    legs.push(pts);
  }
  // one way there (with stops in the middle), then the same way back
  const there = []; for (const leg of legs) for (const p of leg) if (!there.length || Math.hypot(there.at(-1)[0] - p[0], there.at(-1)[1] - p[1]) > 1) there.push(p);
  const smooth = (pts) => { const s = sampleCatmullRom(pts, 2); return Array.from(s.xs, (x, i) => [x, s.zs[i]]); };
  const offset = (pts) => pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [p[0] - (dz / l) * lane, p[1] + (dx / l) * lane]; });
  const go = offset(smooth(there)), back = offset(smooth([...there].reverse()));
  const uturn = (from, to) => { // a teardrop turn beyond the end of the road
    const n = from.length, [ex, ez] = from[n - 1], [px, pz] = from[n - 4] || from[0], dx = ex - px, dz = ez - pz, l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l;
    const rx = -fz, rz = fx; // the right of travel
    return smooth([[ex, ez], [ex + fx * 6 + rx * 3, ez + fz * 6 + rz * 3], [ex + fx * 11 - rx * 2, ez + fz * 11 - rz * 2], [ex + fx * 6 - rx * 6, ez + fz * 6 - rz * 6], to[0]]).slice(1, -1);
  };
  const loop = [...go, ...uturn(go, back), ...back, ...uturn(back, go)];
  const flat = new Float32Array(loop.length * 3 + 3);
  loop.forEach(([x, z], i) => { flat[i * 3] = x; flat[i * 3 + 1] = terrain.getHeightAt(x, z); flat[i * 3 + 2] = z; });
  flat.set([loop[0][0], flat[1], loop[0][1]], loop.length * 3); // close
  const path = new RailLine('road', flat, 0);
  // stops: each place, in the order the loop passes them (the ends once, the middles both ways)
  const stops = [];
  const near = (x, z, from) => { let best = -1, bd = Infinity; for (let i = from; i < path.n; i++) { const d = Math.hypot(path.xs[i] - x, path.zs[i] - z); if (d < bd) { bd = d; best = i; } if (bd < 4 && d > 30) break; } return best; };
  let from = 0;
  const order = [...places.slice(1), ...places.slice(0, -1).reverse()];
  for (let k = 0; k < order.length; k++) {
    const id = order[k], [x, z] = placePoint(id), i = near(x, z, from);
    if (i < 0) continue;
    const end = k === places.length - 2 || k === order.length - 1;
    stops.push({ S: path.s[i], place: id, end, offmap: id === 'fortGrangerRoad' });
    from = i + 5;
  }
  return { path, stops };
}

