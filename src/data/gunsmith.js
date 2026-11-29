import { WEAPONS } from './weapons.js';

/**
 * The gunsmith's workbench (Part 22): Otto Bramwell's bench in Copperbell. Every gun Eli carries can be reworked part
 * by part, and the frames he doesn't own yet can be built from gun parts (found on outlaws, sold at the counter) for
 * less than a new one costs. Options multiply a stat (damage, rate, reload, range, spread, handling, zoom) or add
 * to the magazine; `look` is what the model builder in combat/WeaponModels.js reads (finish colours, grip material,
 * engraving, barrel length, a telescope). The first option in a slot is the factory part.
 */
export const FIREARMS = ['revolver', 'repeater', 'shotgun', 'rifle'];
export const BENCH_FRAMES = ['revolver', 'repeater', 'shotgun', 'rifle', 'bow'];

/** Building a frame from parts at the bench: labour and materials in dollars, gun parts used. */
export const FRAMES = Object.freeze({
  repeater: { cost: 92, parts: 4 }, shotgun: { cost: 80, parts: 3 }, rifle: { cost: 148, parts: 5 }, bow: { cost: 38, parts: 0, note: 'a stave of ash, sinew and a linen string' },
});

const F = FIREARMS;
export const GUN_SLOTS = Object.freeze({
  barrel: { label: 'Barrel', frames: F, options: {
    standard: { name: 'Factory length' },
    short: { name: 'Cut down', price: 10, mod: { range: 0.82, spread: 1.12, handling: 1.25 }, look: { barrel: 0.72 }, note: 'quicker out of the holster or off the shoulder' },
    long: { name: 'Long barrel', price: 16, mod: { range: 1.22, spread: 0.86, handling: 0.88 }, look: { barrel: 1.25 } },
    octagon: { name: 'Octagonal match barrel', price: 38, frames: ['repeater', 'rifle'], mod: { range: 1.35, spread: 0.72, damage: 1.06, handling: 0.9 }, look: { barrel: 1.15, octagon: true } },
  } },
  bore: { label: 'Bore', frames: F, options: {
    standard: { name: 'Factory bore' },
    precision: { name: 'Precision rifling', price: 24, frames: ['revolver', 'repeater', 'rifle'], mod: { spread: 0.76 } },
    choke: { name: 'Full choke', price: 18, frames: ['shotgun'], mod: { spread: 0.7, range: 1.18 }, note: 'a tighter pattern' },
    heavy: { name: 'Heavy loads', price: 30, mod: { damage: 1.14, rate: 0.9 }, note: 'hits harder, kicks harder' },
  } },
  action: { label: 'Action', frames: F, options: {
    factory: { name: 'Factory action' },
    smoothed: { name: 'Smoothed and polished', price: 20, mod: { rate: 1.15 } },
    hair: { name: 'Hair trigger', price: 14, mod: { rate: 1.28, spread: 1.1 }, note: "fast, if you don't mind a little jump" },
  } },
  loading: { label: 'Loading', frames: F, options: {
    standard: { name: 'Factory' },
    fastcyl: { name: 'Quick-release cylinder', price: 22, frames: ['revolver'], mod: { reload: 0.7 } },
    extended: { name: 'Extended magazine (+4)', price: 26, frames: ['repeater'], mod: { mag: 4, reload: 1.1 } },
    ejectors: { name: 'Automatic ejectors', price: 24, frames: ['shotgun'], mod: { reload: 0.72 } },
    quick: { name: 'Quick breech', price: 20, frames: ['rifle'], mod: { reload: 0.7 } },
  } },
  sights: { label: 'Sights', frames: F, options: {
    iron: { name: 'Iron sights' },
    bead: { name: 'Ivory bead', price: 6, frames: ['revolver', 'shotgun'], mod: { spread: 0.9 }, look: { bead: true } },
    peep: { name: 'Tang peep sight', price: 9, frames: ['repeater', 'rifle'], mod: { spread: 0.88 }, look: { peep: true } },
    scope: { name: 'Telescope sight', price: 60, frames: ['repeater', 'rifle'], mod: { spread: 0.66, zoom: 0.62, handling: 0.85 }, look: { scope: true }, note: 'a Malcolm tube, 6 power' },
  } },
  grip: { label: 'Grips and stock', frames: F, options: {
    walnut: { name: 'Walnut', swatch: '#5e3420' },
    dark: { name: 'Dark walnut', price: 6, look: { grip: 'dark' }, swatch: '#3e2214' },
    rosewood: { name: 'Rosewood', price: 12, look: { grip: 'rosewood' }, swatch: '#5a2418' },
    ebony: { name: 'Ebony', price: 14, look: { grip: 'ebony' }, swatch: '#1c1612' },
    stag: { name: 'Stag horn', price: 18, look: { grip: 'stag' }, swatch: '#c8b69a' },
    ivory: { name: 'Ivory', price: 25, look: { grip: 'ivory' }, swatch: '#e6dac0' },
    pearl: { name: 'Mother of pearl', price: 35, frames: ['revolver'], look: { grip: 'pearl' }, swatch: '#efe9e6' },
  } },
  finish: { label: 'Finish', frames: F, options: {
    blued: { name: 'Factory blue', swatch: '#2b3038' },
    nickel: { name: 'Nickel', price: 20, look: { finish: 'nickel' }, swatch: '#b9bec2' },
    black: { name: 'Blackened', price: 10, look: { finish: 'black' }, swatch: '#18191b' },
    copper: { name: 'Copper and blue', price: 25, look: { finish: 'copper' }, swatch: '#b06a3a' },
    silver: { name: 'Silver plate', price: 40, look: { finish: 'silver' }, swatch: '#d6d9dc' },
    gold: { name: 'Gold plate', price: 90, look: { finish: 'gold' }, swatch: '#d4a84a', note: 'for a man who wants to be seen' },
  } },
  engraving: { label: 'Engraving', frames: F, options: {
    none: { name: 'Plain' },
    scroll: { name: 'Scrollwork', price: 30, look: { engraved: true } },
    inlay: { name: 'Scroll with gold inlay', price: 70, look: { engraved: true, inlay: true } },
  } },
  // the bow
  limbs: { label: 'Limbs', frames: ['bow'], options: {
    ash: { name: 'Ash', swatch: '#b58d5c' },
    hickory: { name: 'Hickory', price: 10, mod: { damage: 1.1 }, look: { limbs: 'hickory' }, swatch: '#a87848' },
    osage: { name: 'Osage orange', price: 22, mod: { damage: 1.18, range: 1.15 }, look: { limbs: 'osage' }, swatch: '#c9922e' },
    sinew: { name: 'Sinew-backed', price: 30, mod: { damage: 1.14, rate: 1.1, range: 1.08 }, look: { limbs: 'sinew' }, swatch: '#6a4a2a' },
  } },
  string: { label: 'String', frames: ['bow'], options: {
    linen: { name: 'Linen' },
    silk: { name: 'Waxed silk', price: 8, mod: { rate: 1.08, spread: 0.9 } },
  } },
  wrap: { label: 'Grip wrap', frames: ['bow'], options: {
    leather: { name: 'Leather', swatch: '#5d3a22' },
    red: { name: 'Red-dyed leather', price: 4, look: { wrap: 'red' }, swatch: '#7a2a1e' },
    beads: { name: 'Beadwork', price: 12, look: { wrap: 'beads' }, swatch: '#2f6f8f' },
  } },
});

/** Slots a frame can take, in bench order. */
export function slotsFor(id) { return Object.entries(GUN_SLOTS).filter(([, s]) => s.frames.includes(id)).map(([k]) => k); }
/** Options of a slot this frame can take: [[key, option]]. */
export function optionsFor(id, slot) { return Object.entries(GUN_SLOTS[slot]?.options || {}).filter(([, o]) => !o.frames || o.frames.includes(id)); }
/** The factory parts of a frame. */
export function factoryParts(id) { return Object.fromEntries(slotsFor(id).map((s) => [s, optionsFor(id, s)[0][0]])); }
/** Cleans saved parts: unknown slots or options become the factory part. */
export function sanitizeParts(id, parts = {}) {
  const out = factoryParts(id);
  for (const s of Object.keys(out)) if (parts?.[s] && optionsFor(id, s).some(([k]) => k === parts[s])) out[s] = parts[s];
  return out;
}
/** A gun's stats with its parts: WEAPONS[id] with damage/rate/reload/range/spread/handling/zoom multiplied and mag added. */
export function gunStats(id, parts, name = null) {
  const base = WEAPONS[id]; if (!base) return null;
  const st = { ...base, handling: 1, zoom: 1, parts: sanitizeParts(id, parts) };
  for (const [s, k] of Object.entries(st.parts)) {
    const o = GUN_SLOTS[s].options[k];
    for (const [stat, f] of Object.entries(o.mod || {})) st[stat] = stat === 'mag' ? st[stat] + f : st[stat] * f;
  }
  for (const k of ['damage', 'rate', 'reload', 'range', 'spread', 'handling', 'zoom']) st[k] = Math.round(st[k] * 1000) / 1000;
  if (name) st.name = String(name).slice(0, 32);
  st.custom = true;
  return st;
}
/** What the model builder reads: every fitted part's `look` merged (null for a factory gun). */
export function gunLook(id, parts) {
  const p = sanitizeParts(id, parts), look = {};
  for (const [s, k] of Object.entries(p)) Object.assign(look, GUN_SLOTS[s].options[k].look || {});
  return Object.keys(look).length ? look : null;
}
/** The bench's price for going from one set of parts to another (only the changed slots). */
export function workCost(id, from, to) {
  const a = sanitizeParts(id, from), b = sanitizeParts(id, to);
  let sum = 0;
  for (const s of Object.keys(b)) if (a[s] !== b[s]) sum += GUN_SLOTS[s].options[b[s]].price || 0;
  return Math.round(sum * 100) / 100;
}
/** What building a frame from parts costs: { dollars, parts } (null when it can't be built at the bench). */
export function buildCost(id, parts) {
  const f = FRAMES[id]; if (!f) return null;
  return { dollars: Math.round((f.cost + workCost(id, factoryParts(id), parts)) * 100) / 100, parts: f.parts };
}
