/**
 * The Blender-baked material set (Part 18g, made by tools/blender/vehicle_materials.py).
 * Pure data, so the node tests can read it.
 *
 * BAKED_MATERIALS: metres covered by one texture repeat, per material. The game sets UVs in metres, so each value
 * must match the bake's tile size in MATS of vehicle_materials.py (the node tests check this).
 */
export const BAKED_MATERIALS = Object.freeze({
  enamel_black: 1.0, enamel_green: 1.0, enamel_red: 1.0, enamel_white: 1.0, russia_iron: 1.0, brass: 0.5, steel: 0.5,
  iron: 0.6, wood: 1.2, grey: 1.2, barn: 1.5, boards_oxide: 1.2, coach_maroon: 1.4, coach_green: 1.4, stage_yellow: 1.4,
});

/** Real-strand hair swatches: fine for people, coarse for horse manes and tails. */
export const BAKED_HAIR = Object.freeze(['hair_fine', 'hair_coarse']);

/** Props-kit materials (towns, ranch, railroad, wagons) that wear a baked set. */
export const KIT_BAKED = Object.freeze({ wood: 'wood', grey: 'grey', barn: 'barn', iron: 'iron' });

/** Steam-era vehicle materials (locomotive, tender, cars, stagecoach, wagons, traction engine, steamer). */
export const VEHICLE_BAKED = Object.freeze({
  black: 'enamel_black', jacket: 'russia_iron', red: 'enamel_red', green: 'enamel_green', white: 'enamel_white', brass: 'brass', steel: 'steel',
  coach: 'coach_maroon', mail: 'coach_green', boxcar: 'boards_oxide', stage: 'stage_yellow',
});
