// Stand-ins for the three.js addons the game imports, so modules that use them load in the node tests (no GPU).
export function mergeGeometries(geos) { return geos?.[0] ?? null; }
