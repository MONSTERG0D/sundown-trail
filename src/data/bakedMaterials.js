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
  carriage_paint: 1.0, canvas: 0.5, rubber: 0.3, // Part 24b: the garage's paint (baked white, tinted), canvas duck, tyre rubber
});

/**
 * Part 24: the gunsmith's materials (tools/blender/gun_materials.py): metres per repeat, small so a gun keeps its real
 * grain and scratch size. The leather is shared with the vehicles.
 */
export const GUN_MATERIALS = Object.freeze({
  blued: 0.12, gunmetal: 0.12, casehard: 0.06, walnut: 0.3, checker: 0.04, engraved: 0.05, horn: 0.1, leather: 0.25,
});

/** Real-strand hair swatches: fine for people, coarse for horse manes and tails. */
export const BAKED_HAIR = Object.freeze(['hair_fine', 'hair_coarse']);

/**
 * Part 21: the town's walls, roofs and floors (tools/blender/building_materials.py, baked at 2048 px), metres per
 * repeat (the same as the painted tiles they replace, so every existing UV stays right).
 */
export const BUILDING_MATERIALS = Object.freeze({
  siding: 1.6, shingles: 2.0, tin_roof: 2.0, trim_paint: 0.8, brick_red: 1.2, stone_ashlar: 1.6, adobe: 2.0,
  wallpaper: 1.0, plaster: 2.0, floorboards: 1.2, trim_white: 0.8, // Part 21b: trim baked white and tinted like the siding
});
/**
 * Part 26b: Falkenrath's slate and clay roofs, granite and cobbles (tools/blender/castle_materials.py, baked at 2048 px),
 * metres per repeat (CASTLE_MATS there; the node tests compare them).
 */
export const CASTLE_MATERIALS = Object.freeze({ slate_roof: 2.0, clay_tile: 2.0, castle_stone: 2.4, cobble: 2.0 });
/** Part 26c: the Jade Hollow temple's glazed roof tiles (tools/blender/temple_materials.py). */
export const TEMPLE_MATERIALS = Object.freeze({ temple_tile: 2.0 });
/** Town-kit materials → [baked set, paint colour]. The siding is baked in white; its albedo alpha marks the paint, which the game tints. */
export const TOWN_BAKED = Object.freeze({
  paintWhite: ['siding', '#ece7dc'], paintBlue: ['siding', '#7f93a0'], paintGreen: ['siding', '#71806a'], paintOchre: ['siding', '#b8925a'],
  paintRed: ['siding', '#8a3b2a'], paintTeal: ['siding', '#3f7f80'], shingle: ['shingles'], tin: ['tin_roof'], trim: ['trim_paint'],
  brick: ['brick_red'], wallpaper: ['wallpaper'], plaster: ['plaster'], floorboards: ['floorboards'],
  // Part 21b: painted trim in six colours, all from the one white-baked trim
  trimWhite: ['trim_white', '#efeae0'], trimCream: ['trim_white', '#e0d2ac'], trimGreen: ['trim_white', '#3e5a45'], trimRed: ['trim_white', '#7a3226'],
  trimBlack: ['trim_white', '#2c2925'], trimBrown: ['trim_white', '#5b4130'],
});
/** Part 21b: the trim colours a building of each paint may wear (picked per building). Others keep the stained 'trim'. */
export const TRIM_FOR = Object.freeze({
  paintWhite: ['trimGreen', 'trimBlack', 'trimBrown', 'trimRed'], paintBlue: ['trimWhite', 'trimCream'], paintGreen: ['trimCream', 'trimWhite'],
  paintOchre: ['trimBrown', 'trimWhite', 'trimCream'], paintRed: ['trimWhite', 'trimCream'], paintTeal: ['trimWhite', 'trimCream'],
  brick: ['trimCream', 'trimWhite', 'trimGreen'],
});

/** Props-kit materials (towns, ranch, railroad, wagons) that wear a baked set. Part 21 adds adobe and stone. */
export const KIT_BAKED = Object.freeze({ wood: 'wood', grey: 'grey', barn: 'barn', iron: 'iron', adobe: 'adobe', stone: 'stone_ashlar' });

/** Steam-era vehicle materials (locomotive, tender, cars, stagecoach, wagons, traction engine, steamer). */
export const VEHICLE_BAKED = Object.freeze({
  black: 'enamel_black', jacket: 'russia_iron', red: 'enamel_red', green: 'enamel_green', white: 'enamel_white', brass: 'brass', steel: 'steel',
  coach: 'coach_maroon', mail: 'coach_green', boxcar: 'boards_oxide', stage: 'stage_yellow',
  canvas: 'canvas', rubber: 'rubber', leather: 'leather', // Part 24b (the leather is the gunsmith's)
});
