/**
 * Part 25f: what gold buys (the Trading Post, src/store/Gold.js). Shortcuts are used at once and can be bought again;
 * looks, horses and guns are Eli's for good (in every save) and can be called up again from the store at no cost.
 * Prices are in gold. Gold comes from play (missions, encounters, daily visits), rewarded ads, and gold packs in the
 * Android app (data/monetization.js).
 */
export const STORE_TABS = Object.freeze([['shortcuts', 'Shortcuts'], ['looks', 'Looks'], ['horses', 'Horses'], ['guns', 'Guns'], ['gold', 'Get gold']]);

export const GOLD_STORE = Object.freeze([
  // ---------------------------------------------------------------- shortcuts (used at once)
  { id: 'pardon', tab: 'shortcuts', name: "Governor's pardon", price: 120, text: 'Every bounty in the county struck from the books, and the law stands down.', needs: 'wanted' },
  { id: 'ammo_crate', tab: 'shortcuts', name: 'Crate of cartridges', price: 40, text: 'Four dozen rounds for each gun Eli carries and two quivers of arrows.' },
  { id: 'tonic_case', tab: 'shortcuts', name: 'Case of tonics', price: 45, text: 'Three potent health tonics, three stamina tonics and two focus tonics.' },
  { id: 'horse_care', tab: 'shortcuts', name: 'Livery care, anywhere', price: 25, text: 'Your horse fed, brushed and rested on the spot: full health and stamina, and a little more trust.', needs: 'horse' },
  { id: 'credit', tab: 'shortcuts', name: 'Letter of credit', price: 60, text: 'Seventy-five dollars, cashed at once.' },
  { id: 'gun_parts', tab: 'shortcuts', name: 'Box of gun parts', price: 50, text: "Six gun parts for Otto Bramwell's bench." },
  // ---------------------------------------------------------------- looks (Eli's for good)
  { id: 'look_midnight', tab: 'looks', name: 'Midnight rider', price: 300, text: 'Black duster and flat-brim, charcoal vest and shirt, an oxblood bandana.',
    outfit: { hat: 'flat', hatItem: 'hat_flat_brim', coat: 'duster', coatItem: 'coat_duster', vest: true, bandana: true,
      colors: { coat: '#1e1a18', hat: '#1e1a18', band: '#5a2220', vest: '#3a3836', shirt: '#3a3836', pants: '#1e1a18', bandana: '#5a2220' } } },
  { id: 'look_gambler', tab: 'looks', name: "Gambler's finery", price: 350, text: 'A plum frock coat over a cream shirt, a gambler hat with a black band.',
    outfit: { hat: 'gambler', hatItem: 'hat_gambler', coat: 'frock', coatItem: 'coat_frock', vest: true, bandana: false,
      colors: { coat: '#4a2c3e', hat: '#1e1a18', band: '#1e1a18', vest: '#1e1a18', shirt: '#ddd2b8', pants: '#3a3836' } } },
  { id: 'look_desert', tab: 'looks', name: 'Desert ghost', price: 280, text: 'A sand duster, a cream cattleman and a tan bandana for the salt flats.',
    outfit: { hat: 'cattleman', hatItem: 'hat_cattleman', coat: 'duster', coatItem: 'coat_duster', vest: false, bandana: true,
      colors: { coat: '#c9b48c', hat: '#ddd2b8', band: '#6b4a2f', shirt: '#ddd2b8', pants: '#a88a62', bandana: '#a88a62' } } },
  { id: 'look_federal', tab: 'looks', name: 'Federal blue', price: 320, text: 'A navy sack jacket, a stetson and slate trousers. Lawmen nod.',
    outfit: { hat: 'stetson', hatItem: 'hat_stetson', coat: 'jacket', coatItem: 'coat_jacket', vest: true, bandana: false,
      colors: { coat: '#22304a', hat: '#3b2b1f', band: '#22304a', vest: '#4a5a6e', shirt: '#ddd2b8', pants: '#4a5a6e' } } },
  // ---------------------------------------------------------------- horses (exclusive breeds and coats)
  { id: 'horse_buckskin', tab: 'horses', name: 'Dusty, a buckskin quarter horse', price: 700, text: 'A tan coat with black legs, mane and tail. Tough as a boot and quick off the mark.',
    horse: { coat: 'buckskin', breed: 'quarter', name: 'Dusty' } },
  { id: 'horse_appaloosa', tab: 'horses', name: 'Spirit, an Appaloosa', price: 900, text: 'A spotted blanket over the hips. Sure-footed in the hills and slow to tire.',
    horse: { coat: 'appaloosa', breed: 'appaloosa', name: 'Spirit' } },
  { id: 'horse_friesian', tab: 'horses', name: 'Nightshade, a Friesian', price: 1200, text: 'Jet black, long in the mane, strong enough for a coach and calm under gunfire.',
    horse: { coat: 'friesian', breed: 'friesian', name: 'Nightshade' } },
  { id: 'horse_arabian', tab: 'horses', name: 'Sultan, a white Arabian', price: 1400, text: 'The fastest horse in the county, with the wind of a much smaller one.',
    horse: { coat: 'white', breed: 'arabian', name: 'Sultan' } },
  // ---------------------------------------------------------------- guns (Eli's own, reworked by a master)
  { id: 'gun_gilded', tab: 'guns', name: 'The Gilded Drover', price: 800, text: 'Gold plate, scrollwork with gold inlay and mother-of-pearl grips.',
    gun: { id: 'revolver', parts: { finish: 'gold', engraving: 'inlay', grip: 'pearl' }, name: 'The Gilded Drover' } },
  { id: 'gun_saint', tab: 'guns', name: 'The Silver Saint', price: 900, text: 'A silver-plated repeater with scrollwork and an ivory stock.',
    gun: { id: 'repeater', parts: { finish: 'silver', engraving: 'scroll', grip: 'ivory' }, name: 'The Silver Saint' } },
  { id: 'gun_widow', tab: 'guns', name: "The Widow's Boone", price: 700, text: 'A blackened double with an ebony stock and quiet scrollwork.',
    gun: { id: 'shotgun', parts: { finish: 'black', engraving: 'scroll', grip: 'ebony' }, name: "The Widow's Boone" } },
  { id: 'gun_copper', tab: 'guns', name: 'Copper Longshot', price: 850, text: 'A copper-and-blue rolling-block rifle with stag furniture.',
    gun: { id: 'rifle', parts: { finish: 'copper', engraving: 'scroll', grip: 'stag' }, name: 'Copper Longshot' } },
]);

export const storeItem = (id) => GOLD_STORE.find((i) => i.id === id) || null;
