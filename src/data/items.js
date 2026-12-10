/** Item catalog (GAME_BIBLE §11). Ammo counts rounds; `pack` is how many a shop purchase adds. */
const items = {
  canned_beans: { name: 'Canned beans', category: 'food', basePrice: 1, effects: { cores: { health: 15, stamina: 10 } } },
  jerky: { name: 'Jerky', category: 'food', basePrice: 0.75, effects: { cores: { stamina: 15 } } },
  coffee: { name: 'Coffee', category: 'food', basePrice: 0.5, effects: { cores: { stamina: 10, focus: 10 } } },
  assam_tea: { name: 'Assam tea', category: 'food', basePrice: 0.6, effects: { stamina: 15, cores: { stamina: 15, focus: 15 } } }, // Added in Part 18: Mehtab & Co.'s import
  apple: { name: 'Apple', category: 'food', basePrice: 0.25, effects: { cores: { health: 5 }, horse: { stamina: 15, bondXp: 10 } } },
  carrots: { name: 'Carrots', category: 'horse', basePrice: 0.3, effects: { horse: { stamina: 20, bondXp: 10 } } },
  hay: { name: 'Hay', category: 'horse', basePrice: 0.5, effects: { horse: { health: 25, stamina: 25, bondXp: 10 } } },
  health_tonic: { name: 'Health tonic', category: 'tonic', basePrice: 6, effects: { health: 60, cores: { health: 40 } } },
  stamina_tonic: { name: 'Stamina tonic', category: 'tonic', basePrice: 5, effects: { stamina: 100, cores: { stamina: 40 } } },
  focus_tonic: { name: 'Focus tonic', category: 'tonic', basePrice: 8, effects: { focus: 100, cores: { focus: 40 } } },
  horse_reviver: { name: 'Horse reviver', category: 'horse', basePrice: 12, effects: { horse: { revive: true, health: 50 } } },
  horse_brush: { name: 'Horse brush', category: 'tool', basePrice: 2, reusable: true },
  ammo_revolver: { name: 'Revolver cartridges', category: 'ammo', basePrice: 1.5, pack: 12 },
  ammo_repeater: { name: 'Repeater cartridges', category: 'ammo', basePrice: 2, pack: 12 },
  ammo_shotgun: { name: 'Shotgun shells', category: 'ammo', basePrice: 2, pack: 8 },
  ammo_arrow: { name: 'Arrows', category: 'ammo', basePrice: 1.5, pack: 6 },
  ammo_rifle: { name: 'Rolling-block cartridges', category: 'ammo', basePrice: 3, pack: 6 },
  meat_small_raw: { name: 'Raw small game', category: 'material', basePrice: 0.5 },
  meat_big_raw: { name: 'Raw venison', category: 'material', basePrice: 1.25 },
  meat_small_cooked: { name: 'Cooked small game', category: 'food', basePrice: 1, effects: { cores: { health: 20, stamina: 15 } } },
  meat_big_cooked: { name: 'Cooked venison', category: 'food', basePrice: 2, effects: { cores: { health: 35, stamina: 25 }, buff: { core: 'health', seconds: 480 } } },
  // Added in Part 10: game meat from predators and birds; cooked meat can fortify a core (it stops draining for a while)
  meat_wild_raw: { name: 'Raw game meat', category: 'material', basePrice: 0.9 },
  meat_wild_cooked: { name: 'Cooked game meat', category: 'food', basePrice: 1.5, effects: { cores: { health: 25, stamina: 30 }, buff: { core: 'stamina', seconds: 480 } } },
  meat_bird_raw: { name: 'Raw bird', category: 'material', basePrice: 0.6 },
  meat_bird_cooked: { name: 'Roast bird', category: 'food', basePrice: 1.2, effects: { cores: { health: 25, stamina: 15, focus: 10 }, buff: { core: 'focus', seconds: 360 } } },
  pocket_watch: { name: 'Pocket watch', category: 'valuable', basePrice: 18 },
  gold_ring: { name: 'Gold ring', category: 'valuable', basePrice: 35 },
  silver_locket: { name: 'Silver locket', category: 'valuable', basePrice: 22 },
  gold_nugget: { name: 'Gold nugget', category: 'valuable', basePrice: 80 },
  hat_flat_brim: { name: 'Flat-brim hat', category: 'clothing', basePrice: 8, slot: 'hat' },
  hat_cattleman: { name: 'Cattleman hat', category: 'clothing', basePrice: 12, slot: 'hat' },
  hat_bowler: { name: 'Bowler hat', category: 'clothing', basePrice: 6, slot: 'hat' },
  hat_gambler: { name: 'Gambler hat', category: 'clothing', basePrice: 15, slot: 'hat' },
  coat_duster: { name: 'Duster coat', category: 'clothing', basePrice: 28, slot: 'coat' },
  coat_sheepskin: { name: 'Sheepskin coat', category: 'clothing', basePrice: 40, slot: 'coat' },
  vest: { name: 'Vest', category: 'clothing', basePrice: 9, slot: 'coat' },
  // Added in Part 20: the Copperbell tailor's stock (the wardrobe wears them; see characters/Wardrobe.js)
  hat_stetson: { name: 'Stetson', category: 'clothing', basePrice: 14, slot: 'hat' },
  hat_slouch: { name: 'Slouch hat', category: 'clothing', basePrice: 7, slot: 'hat' },
  hat_top: { name: 'Top hat', category: 'clothing', basePrice: 18, slot: 'hat' },
  coat_frock: { name: 'Frock coat', category: 'clothing', basePrice: 34, slot: 'coat' },
  coat_jacket: { name: 'Sack jacket', category: 'clothing', basePrice: 18, slot: 'coat' },
  bandana: { name: 'Bandana', category: 'clothing', basePrice: 2, slot: 'neck' },
  // Added in Part 17b (content pass): more food, tonics and horse care for the shops, and valuables found on bodies
  cornbread: { name: 'Cornbread', category: 'food', basePrice: 0.5, effects: { cores: { health: 10, stamina: 10 } } },
  canned_peaches: { name: 'Canned peaches', category: 'food', basePrice: 0.75, effects: { cores: { health: 10, stamina: 5, focus: 5 } } },
  sardines: { name: 'Tin of sardines', category: 'food', basePrice: 0.6, effects: { cores: { health: 12, stamina: 8 } } },
  oatmeal: { name: 'Oatmeal', category: 'food', basePrice: 0.4, effects: { cores: { stamina: 20 } } },
  salt_pork: { name: 'Salt pork', category: 'food', basePrice: 0.8, effects: { cores: { health: 15, stamina: 15 } } },
  chocolate_bar: { name: 'Chocolate bar', category: 'food', basePrice: 1, effects: { cores: { stamina: 10, focus: 15 } } },
  snake_oil: { name: 'Snake oil', category: 'tonic', basePrice: 4, effects: { health: 25, stamina: 25, cores: { health: 10, stamina: 10 } } },
  chewing_tobacco: { name: 'Chewing tobacco', category: 'tonic', basePrice: 2, effects: { focus: 40, cores: { focus: 20 } } },
  potent_health_tonic: { name: 'Potent health tonic', category: 'tonic', basePrice: 12, effects: { health: 100, cores: { health: 100 } } },
  sugar_cubes: { name: 'Sugar cubes', category: 'horse', basePrice: 0.4, effects: { horse: { stamina: 15, bondXp: 15 } } },
  horse_ointment: { name: 'Horse ointment', category: 'horse', basePrice: 3, effects: { horse: { health: 50, bondXp: 5 } } },
  horse_stimulant: { name: 'Horse stimulant', category: 'horse', basePrice: 4, effects: { horse: { stamina: 100 } } },
  tin_harmonica: { name: 'Tin harmonica', category: 'valuable', basePrice: 5 },
  // Part 23c: a tin can to toss up and keep in the air with bullets (combat/Style.js)
  sandbag: { name: 'Sandbag', category: 'supply', basePrice: 0.25, desc: 'Burlap, filled and tied. Three across a door keep the water out.' }, // Part 23d: the Long Rain
  tin_can: { name: 'Tin can', category: 'supply', basePrice: 0.05, toss: true, desc: 'Empty, lid off. Toss it up and see how long you can keep it there.' },
  deck_of_cards: { name: 'Marked deck of cards', category: 'valuable', basePrice: 5 },
  brass_compass: { name: 'Brass compass', category: 'valuable', basePrice: 6 },
  ivory_comb: { name: 'Ivory comb', category: 'valuable', basePrice: 8 },
  gold_tooth: { name: 'Gold tooth', category: 'valuable', basePrice: 9 },
  silver_cufflinks: { name: 'Silver cufflinks', category: 'valuable', basePrice: 12 },
  silver_flask: { name: 'Silver hip flask', category: 'valuable', basePrice: 14 },
  cameo_brooch: { name: 'Cameo brooch', category: 'valuable', basePrice: 20 },
  turquoise_bracelet: { name: 'Turquoise bracelet', category: 'valuable', basePrice: 24 },
  pearl_earrings: { name: 'Pearl earrings', category: 'valuable', basePrice: 26 },
  gold_pocket_watch: { name: 'Gold pocket watch', category: 'valuable', basePrice: 40 },
  forged_deed: { name: 'Forged deed', category: 'quest', basePrice: 0 },
  original_deed: { name: 'Original deed', category: 'quest', basePrice: 0 },
  pike_ledger: { name: "Pike's ledger", category: 'quest', basePrice: 0 },
  // Added in Part 22: what the gunsmith's bench builds guns from (springs, pins, screws, a barrel blank or two)
  gun_parts: { name: 'Gun parts', category: 'material', basePrice: 3 },
  // Added in Part 23: gifts for someone you're sweet on (Kettle & Sons keeps them under the counter)
  posy: { name: 'Posy of wildflowers', category: 'gift', basePrice: 0.5 },
  chocolates: { name: 'Box of chocolates', category: 'gift', basePrice: 2.5 },
  poems: { name: 'A book of poems', category: 'gift', basePrice: 3 },
  ribbon: { name: 'Silk ribbon', category: 'gift', basePrice: 1.5 },
  scent: { name: 'Bottle of scent', category: 'gift', basePrice: 4 },
};

export const PELT_PRICES = Object.freeze({
  rabbit: [1, 2, 3], coyote: [2, 4, 6], deer: [3, 6, 10], elk: [5, 10, 16], wolf: [6, 12, 20], bear: [12, 25, 45],
});
for (const [species, prices] of Object.entries(PELT_PRICES)) {
  prices.forEach((price, i) => {
    const q = i + 1;
    items[`pelt_${species}_${q}`] = { name: `${species[0].toUpperCase()}${species.slice(1)} pelt (${'★'.repeat(q)})`, category: 'pelt', basePrice: price, species, quality: q };
  });
}

export const ITEMS = Object.freeze(items);
/** Starting kit for a new game. */
export const START_KIT = Object.freeze([['ammo_revolver', 24], ['canned_beans', 2], ['jerky', 2], ['horse_brush', 1]]);
