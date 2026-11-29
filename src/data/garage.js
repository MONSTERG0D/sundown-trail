/**
 * The garage (Part 22): what the Copperbell Carriage Works and the Ironhorn Engine Works sell and fit. Prices in
 * dollars; every option's `mod` multiplies (speed, accel, handling, comfort) or adds (seats); `look` is what the
 * vehicle builders in transport/Wagons.js read. The first option of every slot is what a new vehicle comes with.
 *
 *  buggy     a one-horse piano-box buggy from Lars Nyberg's works, with its own harness horse
 *  runabout  a steam runabout from Hamish Doyle's engine works (a little boiler under the seat, tiller steering)
 *  engine    No. 7, the Ironhorn yard's traction engine: Doyle will refit her for you (she stays the yard's)
 */
export const PAINTS = Object.freeze({
  black: { name: 'Coach black', hex: '#1d1c1b' }, maroon: { name: 'Maroon', hex: '#5a1a17' }, brewster: { name: 'Brewster green', hex: '#1f3a2a' },
  blue: { name: 'Midnight blue', hex: '#1b2740' }, red: { name: 'Carmine', hex: '#8f1f18' }, yellow: { name: 'Chrome yellow', hex: '#c8962a' },
  cream: { name: 'Cream', hex: '#d9cba4' }, white: { name: 'White', hex: '#e2ddd0' }, plum: { name: 'Plum', hex: '#3e1f33' }, grey: { name: 'Dove grey', hex: '#7c7d78' },
});

const paints = (list, price) => Object.fromEntries(list.map((k, i) => [k, { name: PAINTS[k].name, price: i ? price : 0, look: { paint: PAINTS[k].hex }, swatch: PAINTS[k].hex }]));
const gears = (list, price) => Object.fromEntries(list.map((k, i) => [k, { name: PAINTS[k].name, price: i ? price : 0, look: { gear: PAINTS[k].hex }, swatch: PAINTS[k].hex }]));

export const GARAGE = Object.freeze({
  buggy: {
    name: 'Piano-box buggy', shop: 'cb_carriage', price: 120, kind: 'horse', maker: 'Nyberg',
    blurb: 'A light one-horse buggy on elliptic springs. Lars builds them to last; the harness horse comes with it.',
    base: { speed: 6.2, accel: 1.3, handling: 0.8, comfort: 0.55, seats: 2 },
    slots: {
      body: { label: 'Body', options: {
        pianobox: { name: 'Piano box', price: 0, look: { body: 'pianobox' } },
        runabout: { name: 'Light runabout', price: 25, mod: { speed: 1.08, comfort: 0.85 }, look: { body: 'runabout' }, note: 'lighter and quicker, bumpier' },
        surrey: { name: 'Surrey (two benches)', price: 60, mod: { speed: 0.94, comfort: 1.1, seats: 2 }, look: { body: 'surrey' }, note: 'room for four' },
      } },
      paint: { label: 'Body paint', options: paints(['black', 'maroon', 'brewster', 'blue', 'yellow', 'white', 'plum'], 8) },
      gear: { label: 'Wheels and shafts', options: gears(['red', 'yellow', 'black', 'cream', 'brewster'], 5) },
      top: { label: 'Top', options: {
        none: { name: 'Open', price: 0, look: { top: 'none' } },
        hood: { name: 'Folding leather hood', price: 18, mod: { comfort: 1.08 }, look: { top: 'hood' } },
        fringe: { name: 'Canopy with a fringe', price: 26, mod: { comfort: 1.1 }, look: { top: 'fringe' } },
      } },
      wheels: { label: 'Tyres', options: {
        steel: { name: 'Steel tyres', price: 0, look: { tyres: 'steel' } },
        rubber: { name: 'Rubber tyres', price: 22, mod: { comfort: 1.18, speed: 1.03 }, look: { tyres: 'rubber' }, note: 'quiet and smooth' },
        heavy: { name: 'Heavy hickory wheels', price: 16, mod: { comfort: 1.05, handling: 1.05, speed: 0.96 }, look: { tyres: 'heavy' }, note: 'for rough roads' },
      } },
      lamps: { label: 'Lamps', options: {
        none: { name: 'No lamps', price: 0, look: { lamps: false } },
        lamps: { name: 'Carriage lamps', price: 10, look: { lamps: true }, note: 'they light at dusk' },
      } },
      horse: { label: 'Harness horse', options: {
        morgan: { name: 'Clover — Morgan bay', price: 0, look: { horse: { breed: 'morgan', coat: 'bay', name: 'Clover' } } },
        trotter: { name: 'Pepper — thoroughbred trotter', price: 45, mod: { speed: 1.14, accel: 1.05 }, look: { horse: { breed: 'thoroughbred', coat: 'black', name: 'Pepper' } }, note: 'raced at the county fair' },
        draft: { name: 'Duke — draft cross', price: 30, mod: { accel: 1.15, speed: 0.92, handling: 0.95 }, look: { horse: { breed: 'draft', coat: 'dappleGrey', name: 'Duke' } }, note: 'strong, steady' },
      } },
    },
  },
  runabout: {
    name: 'Doyle steam runabout', shop: 'ih_engine', price: 480, kind: 'steam', maker: 'Doyle',
    blurb: 'A horseless carriage: a fire-tube boiler under the seat, a two-cylinder engine, chain drive and a tiller. Hamish built three. This is the one that works.',
    base: { speed: 9.0, accel: 1.5, handling: 0.75, comfort: 0.5, seats: 2 },
    slots: {
      body: { label: 'Body', options: {
        runabout: { name: 'Runabout', price: 0, look: { body: 'runabout' } },
        tonneau: { name: 'Rear tonneau', price: 80, mod: { seats: 2, speed: 0.95, comfort: 1.05 }, look: { body: 'tonneau' }, note: 'two more seats behind' },
      } },
      paint: { label: 'Paint', options: paints(['red', 'brewster', 'black', 'cream', 'blue', 'yellow', 'maroon'], 12) },
      gear: { label: 'Wheels', options: gears(['black', 'red', 'cream', 'yellow'], 6) },
      top: { label: 'Top', options: {
        none: { name: 'Open', price: 0, look: { top: 'none' } },
        hood: { name: 'Folding top', price: 24, mod: { comfort: 1.06 }, look: { top: 'hood' } },
        canopy: { name: 'Canopy with a fringe', price: 30, mod: { comfort: 1.08 }, look: { top: 'canopy' } },
      } },
      wheels: { label: 'Wheels and tyres', options: {
        wood: { name: 'Artillery wheels, solid tyres', price: 0, look: { wheels: 'wood' } },
        wire: { name: 'Wire wheels, pneumatic tyres', price: 55, mod: { speed: 1.06, comfort: 1.22, handling: 1.08 }, look: { wheels: 'wire' }, note: 'like a bicycle' },
      } },
      boiler: { label: 'Boiler', options: {
        standard: { name: 'Fire-tube boiler, 150 psi', price: 0, look: { boiler: 'standard' } },
        high: { name: 'High-pressure boiler, 300 psi', price: 90, mod: { speed: 1.2, accel: 1.15 }, look: { boiler: 'high' }, note: 'brass-jacketed' },
        flash: { name: 'Flash boiler, racing', price: 210, mod: { speed: 1.42, accel: 1.3, handling: 0.94 }, look: { boiler: 'flash' }, note: "Doyle won't say how fast" },
      } },
      horn: { label: 'Horn', options: {
        bulb: { name: 'Bulb horn', price: 0, look: { horn: 'bulb' } },
        whistle: { name: 'Steam whistle', price: 8, look: { horn: 'whistle' } },
        chime: { name: 'Five-chime whistle', price: 20, look: { horn: 'chime' } },
      } },
      lamps: { label: 'Lamps', options: {
        none: { name: 'No lamps', price: 0, look: { lamps: false } },
        lamps: { name: 'Brass acetylene lamps', price: 16, look: { lamps: true }, note: 'they light at dusk' },
      } },
    },
  },
  engine: {
    name: 'Traction engine No. 7', shop: 'ih_engine', price: 0, kind: 'engine', maker: 'Doyle', yard: true,
    blurb: "The yard's road locomotive. She isn't for sale, but Doyle will refit her any way you like, as long as you pay for it.",
    base: { speed: 3.6, accel: 0.55, handling: 0.9, comfort: 0.6, seats: 2 },
    slots: {
      paint: { label: 'Livery', options: {
        crimson: { name: 'Crimson and black', price: 0, look: { paint: '#7a1e16' }, swatch: '#7a1e16' },
        green: { name: 'Brunswick green', price: 30, look: { paint: '#24412e' }, swatch: '#24412e' },
        blue: { name: 'Caledonian blue', price: 30, look: { paint: '#2e4f7a' }, swatch: '#2e4f7a' },
        maroon: { name: 'Midland maroon', price: 30, look: { paint: '#4e1a18' }, swatch: '#4e1a18' },
        black: { name: 'Plain black', price: 15, look: { paint: '#1c1b1a' }, swatch: '#1c1b1a' },
      } },
      canopy: { label: 'Canopy', options: {
        full: { name: 'Full-length canopy', price: 0, look: { canopy: true } },
        none: { name: 'No canopy', price: 10, mod: { comfort: 0.9 }, look: { canopy: false } },
      } },
      governor: { label: 'Governor', options: {
        factory: { name: 'Factory setting', price: 0 },
        opened: { name: 'Opened up', price: 40, mod: { speed: 1.3 }, note: 'a brisk walk becomes a jog' },
        racing: { name: 'Tied down (racing)', price: 95, mod: { speed: 1.65, accel: 1.25 }, note: 'she rattles like a sack of spanners' },
      } },
      wheels: { label: 'Road wheels', options: {
        plain: { name: 'Plain iron', price: 0, look: { strakes: false } },
        strakes: { name: 'Diagonal strakes', price: 35, mod: { handling: 1.1 }, look: { strakes: true }, note: 'grips on hills' },
        rubber: { name: 'Rubber road bands', price: 45, mod: { comfort: 1.25, handling: 1.04 }, look: { rubber: true }, note: 'kinder to the roads' },
      } },
      whistle: { label: 'Whistle', options: {
        standard: { name: 'Standard', price: 0, look: { horn: 'whistle' } },
        chime: { name: 'Chime', price: 12, look: { horn: 'chime' } },
      } },
    },
  },
});

/** The fitted options a new vehicle comes with (the first in every slot). */
export function defaultMods(id) {
  const V = GARAGE[id]; if (!V) return {};
  return Object.fromEntries(Object.entries(V.slots).map(([s, d]) => [s, Object.keys(d.options)[0]]));
}
/** Cleans a saved mod set: unknown slots and options fall back to the defaults. */
export function sanitizeMods(id, mods = {}) {
  const V = GARAGE[id], out = defaultMods(id); if (!V) return out;
  for (const [s, d] of Object.entries(V.slots)) if (mods?.[s] && d.options[mods[s]]) out[s] = mods[s];
  return out;
}
/** Stats with the fitted options: { speed, accel, handling, comfort, seats }. */
export function vehicleStats(id, mods) {
  const V = GARAGE[id]; if (!V) return null;
  const st = { ...V.base }, m = sanitizeMods(id, mods);
  for (const [s, k] of Object.entries(m)) {
    const o = V.slots[s].options[k];
    for (const [stat, f] of Object.entries(o.mod || {})) st[stat] = stat === 'seats' ? st[stat] + f : st[stat] * f;
  }
  return st;
}
/** What the builders read: every fitted option's `look` merged. */
export function vehicleLook(id, mods) {
  const V = GARAGE[id], m = sanitizeMods(id, mods), look = {};
  if (!V) return look;
  for (const [s, k] of Object.entries(m)) Object.assign(look, V.slots[s].options[k].look || {});
  return look;
}
/** Price of going from one set of options to another (only the changed slots are paid for). */
export function refitCost(id, from, to) {
  const V = GARAGE[id]; if (!V) return 0;
  const a = sanitizeMods(id, from), b = sanitizeMods(id, to);
  let sum = 0;
  for (const s of Object.keys(V.slots)) if (a[s] !== b[s]) sum += V.slots[s].options[b[s]].price;
  return Math.round(sum * 100) / 100;
}
/** The shop's two works and which vehicles each looks after. */
export const WORKS = Object.freeze({
  carriage: { shop: 'cb_carriage', name: 'Copperbell Carriage Works', keeper: 'Lars Nyberg', vehicles: ['buggy'] },
  engine: { shop: 'ih_engine', name: 'Ironhorn Engine Works', keeper: 'Hamish Doyle', vehicles: ['runabout', 'engine'] },
});
