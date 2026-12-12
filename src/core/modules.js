/** Module manifest (GAME_BIBLE §10). `file` is relative to src/. Systems update in ascending `order`. */
export const MODULES = Object.freeze([
  { id: 'terrain', file: 'world/Terrain.js', part: 1, order: 10 },
  { id: 'sky', file: 'world/Sky.js', part: 2, order: 12 },
  { id: 'weather', file: 'world/Weather.js', part: 2, order: 13 },
  { id: 'longrain', file: 'world/LongRain.js', part: 23, order: 14 }, // Added in Part 23d: the Long Rain (washouts, sandbags, barter; from the FLOODGAME design)
  { id: 'vegetation', file: 'world/Vegetation.js', part: 3, order: 15 },
  { id: 'water', file: 'world/Water.js', part: 3, order: 16 },
  { id: 'props', file: 'world/Props.js', part: 3, order: 17 },
  { id: 'railroad', file: 'world/Railroad.js', part: 18, order: 18 }, // Added in Part 18
  { id: 'density', file: 'world/Density.js', part: 18, order: 19 }, // Added in Part 18
  { id: 'trains', file: 'transport/Trains.js', part: 18, order: 31 }, // Added in Part 18
  { id: 'traffic', file: 'transport/Traffic.js', part: 18, order: 32 }, // Added in Part 18
  { id: 'vehicles', file: 'transport/Vehicles.js', part: 18, order: 33 }, // Added in Part 18
  { id: 'characters', file: 'characters/CharacterFactory.js', part: 4, order: 20 },
  { id: 'player', file: 'characters/Player.js', part: 4, order: 25 }, // Part 0 ships a placeholder
  { id: 'horses', file: 'horse/HorseSystem.js', part: 5, order: 30 },
  { id: 'combat', file: 'combat/CombatSystem.js', part: 6, order: 35 },
  { id: 'focus', file: 'combat/Focus.js', part: 6, order: 36 },
  { id: 'style', file: 'combat/Style.js', part: 23, order: 37 }, // Added in Part 23c: the style meter and can juggling (Devil May Cry nods)
  { id: 'npcs', file: 'ai/NPCSystem.js', part: 7, order: 40 },
  { id: 'law', file: 'ai/LawSystem.js', part: 7, order: 41 },
  { id: 'honor', file: 'social/Honor.js', part: 8, order: 45 },
  { id: 'dialogue', file: 'social/Dialogue.js', part: 8, order: 46 },
  { id: 'social', file: 'social/Social.js', part: 8, order: 47 },
  { id: 'etiquette', file: 'social/Etiquette.js', part: 23, order: 48 }, // Added in Part 23e: manners (hats, guns, hush, greetings)
  { id: 'towns', file: 'town/TownSystem.js', part: 9, order: 50 },
  { id: 'shops', file: 'town/Shops.js', part: 9, order: 51 },
  { id: 'activities', file: 'town/Activities.js', part: 21, order: 52 }, // Added in Part 21
  { id: 'garage', file: 'transport/Garage.js', part: 22, order: 53 }, // Added in Part 22: buggies, the steam runabout, No. 7's refit
  { id: 'gunsmith', file: 'combat/Gunsmith.js', part: 22, order: 54 }, // Added in Part 22: the workbench
  { id: 'wildlife', file: 'wildlife/Wildlife.js', part: 10, order: 55 },
  { id: 'hunting', file: 'wildlife/Hunting.js', part: 10, order: 56 },
  { id: 'survival', file: 'survival/Survival.js', part: 10, order: 57 },
  { id: 'camp', file: 'survival/Camp.js', part: 10, order: 58 },
  { id: 'castle', file: 'town/CastleTown.js', part: 26, order: 59 }, // Added in Part 26b: Falkenrath, the castle town above the great falls
  { id: 'hollow', file: 'world/JadeHollow.js', part: 26, order: 60 }, // Added in Part 26c: Jade Hollow, the bamboo valley and the Temple of the Quiet Rain
  { id: 'bard', file: 'world/Bard.js', part: 26, order: 64 }, // Added in Part 26d: Sigrun Vik and her bowed lyre on the Singing Stone
  { id: 'sfx', file: 'audio/SFX.js', part: 11, order: 60 },
  { id: 'ambience', file: 'audio/Ambience.js', part: 11, order: 61 },
  { id: 'music', file: 'audio/Music.js', part: 12, order: 62 },
  { id: 'ranch', file: 'ranch/Ranch.js', part: 13, order: 65 },
  { id: 'companions', file: 'ranch/Companions.js', part: 13, order: 66 },
  { id: 'wardrobe', file: 'characters/Wardrobe.js', part: 20, order: 67 }, // Added in Part 20
  { id: 'homestead', file: 'ranch/Homestead.js', part: 22, order: 68 }, // Added in Part 22: houses on your own land
  { id: 'romance', file: 'social/Romance.js', part: 23, order: 69 }, // Added in Part 23: courting June or Marshal Okafor
  { id: 'hud', file: 'ui/HUD.js', part: 14, order: 70 },
  { id: 'map', file: 'ui/MapScreen.js', part: 14, order: 71 },
  { id: 'menus', file: 'ui/Menus.js', part: 14, order: 72 },
  { id: 'gold', file: 'store/Gold.js', part: 25, order: 73 }, // Added in Part 25f: gold, the Trading Post, gold packs and ads
  { id: 'missions', file: 'missions/MissionSystem.js', part: 15, order: 75 },
  { id: 'encounters', file: 'missions/Encounters.js', part: 15, order: 76 },
  { id: 'photo', file: 'ui/PhotoMode.js', part: 16, order: 80 },
  { id: 'vfx', file: 'render/VFX.js', part: 2, order: 90 },
  { id: 'postfx', file: 'render/PostFX.js', part: 2, order: 99 },
]);
