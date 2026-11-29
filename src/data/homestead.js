/**
 * Building on your own land (Part 22): the designs a crew can put up on the Rourke Ranch's building plots, and the
 * choices each takes. Dollars pay for the lumber, the hauling and the hands; `days` is how many mornings the crew
 * needs (Eli can lend a hand once a day to bring it on by half a day). The first option of every choice is the
 * default; `price` is added to the design's cost. Builders: 'frame' (clapboard, the Part 21b kit), 'log', 'adobe',
 * 'shed' (an open-fronted carriage shed that can house the garage's vehicles).
 */
export const DESIGNS = Object.freeze({
  cabin: { name: 'Log cabin', builder: 'log', w: 7, d: 6, cost: 240, days: 1, blurb: 'Hewn logs, chinked tight, a stone chimney and a porch to sit on. Two men can raise it in a day.' },
  farmhouse: { name: 'Farmhouse', builder: 'frame', w: 10, d: 8, stories: 1, cost: 560, days: 2, blurb: 'A clapboard house with a front porch, a brick chimney and real glass in the windows.' },
  twostorey: { name: 'Two-storey house', builder: 'frame', w: 10, d: 9, stories: 2, cost: 980, days: 3, blurb: 'Rooms upstairs, a balcony over the porch. The kind of house a family grows into.' },
  villa: { name: 'Queen Anne villa', builder: 'frame', w: 12, d: 10, stories: 2, cost: 1600, days: 4, tower: true, blurb: 'Gables, a corner tower and gingerbread on the porch. Folks will ride out from town to look at it.' },
  adobe: { name: 'Adobe house', builder: 'adobe', w: 9, d: 7, cost: 420, days: 2, blurb: 'Thick mud-brick walls that keep the summer out, vigas under a flat roof, a shaded ramada.' },
  shed: { name: 'Carriage shed', builder: 'shed', w: 8, d: 7, cost: 260, days: 1, garage: true, blurb: 'Room for a buggy or a horseless carriage, out of the weather. Your vehicles can be kept here.' },
});

const PAINTS = { paintWhite: 'White', paintBlue: 'Blue-grey', paintGreen: 'Sage green', paintOchre: 'Ochre', paintRed: 'Barn red', paintTeal: 'Teal' };
const SWATCH = { paintWhite: '#d8d0bf', paintBlue: '#7f93a0', paintGreen: '#71806a', paintOchre: '#b8925a', paintRed: '#8a3b2a', paintTeal: '#3f7f80', trimWhite: '#efeae0', trimCream: '#e0d2ac', trimGreen: '#3e5a45', trimRed: '#7a3226', trimBlack: '#2c2925', trimBrown: '#5b4130' };
const TRIMS = { trimWhite: 'White', trimCream: 'Cream', trimGreen: 'Green', trimRed: 'Red', trimBlack: 'Black', trimBrown: 'Brown' };

/** Choices per builder: { key: { label, options: { key: { name, price?, swatch? } } } } */
export const HOUSE_OPTIONS = Object.freeze({
  paint: { label: 'Siding', builders: ['frame', 'shed'], options: Object.fromEntries(Object.entries(PAINTS).map(([k, n], i) => [k, { name: n, price: i ? 15 : 0, swatch: SWATCH[k] }])) },
  trim: { label: 'Trim', builders: ['frame'], options: { auto: { name: 'To suit' }, ...Object.fromEntries(Object.entries(TRIMS).map(([k, n]) => [k, { name: n, price: 10, swatch: SWATCH[k] }])) } },
  shutters: { label: 'Shutters', builders: ['frame', 'log'], options: { trimGreen: { name: 'Green', swatch: SWATCH.trimGreen }, trimBlack: { name: 'Black', swatch: SWATCH.trimBlack }, trimRed: { name: 'Red', swatch: SWATCH.trimRed }, trimBrown: { name: 'Brown', swatch: SWATCH.trimBrown }, none: { name: 'None' } } },
  roof: { label: 'Roof', builders: ['frame', 'log'], options: { gableSide: { name: 'Ridge along the front' }, gable: { name: 'Gable to the front', price: 20 } } },
  porch: { label: 'Porch', builders: ['frame', 'log', 'adobe'], options: { porch: { name: 'Front porch' }, none: { name: 'No porch' } } },
  chimney: { label: 'Chimney', builders: ['frame', 'log'], options: { yes: { name: 'Chimney and stove' }, no: { name: 'None' } } },
  inner: { label: 'Inside walls', builders: ['frame'], options: { wallpaper: { name: 'Wallpaper' }, plaster: { name: 'Plaster' } } },
  yard: { label: 'Yard', builders: ['frame', 'log', 'adobe', 'shed'], options: { none: { name: 'Open' }, picket: { name: 'White picket fence', price: 30 }, rail: { name: 'Split-rail fence', price: 18 }, garden: { name: 'Fence and a flower bed', price: 40 } } },
});

/** The choices a design offers: [key, choice] in order. */
export function optionsFor(design) { const b = DESIGNS[design]?.builder; return Object.entries(HOUSE_OPTIONS).filter(([, o]) => o.builders.includes(b)); }
/** Default choices for a design. */
export function defaultOptions(design) { return Object.fromEntries(optionsFor(design).map(([k, o]) => [k, Object.keys(o.options)[0]])); }
/** Cleans saved choices. */
export function sanitizeOptions(design, opts = {}) {
  const out = defaultOptions(design);
  for (const [k, o] of optionsFor(design)) if (opts?.[k] && o.options[opts[k]]) out[k] = opts[k];
  return out;
}
/** What a design with these choices costs. */
export function houseCost(design, opts) {
  const D = DESIGNS[design]; if (!D) return 0;
  let sum = D.cost; const o = sanitizeOptions(design, opts);
  for (const [k, c] of optionsFor(design)) sum += c.options[o[k]].price || 0;
  return sum;
}
/** Repainting a finished house (siding, trim, shutters): the price of the changed choices plus the painters' day. */
export const REPAINT = Object.freeze({ labour: 20, keys: ['paint', 'trim', 'shutters'] });
export function repaintCost(design, from, to) {
  const a = sanitizeOptions(design, from), b = sanitizeOptions(design, to);
  let sum = 0, any = false;
  for (const k of REPAINT.keys) if (k in b && a[k] !== b[k]) { any = true; sum += HOUSE_OPTIONS[k].options[b[k]].price || 0; }
  return any ? sum + REPAINT.labour : 0;
}
/** Building stages by progress: staked out, framed, closed in, done. */
export function stageOf(progress) { return progress >= 1 ? 'done' : progress >= 0.67 ? 'shell' : progress >= 0.34 ? 'frame' : 'staked'; }
export const PLOT_NAMES = ['North pasture', 'East rise', 'South field', 'West meadow', 'Creek bend', 'Cottonwood flat'];
