/**
 * Part 23e: manners, 1899. The places that have rules, and how Ashwater County takes it when Eli keeps them or
 * doesn't:
 *
 * - Hats off in the church, the courtroom, the undertaker's parlour, the schoolhouse, the opera house, the hotel and
 *   people's homes. Press T (or the prompt) to take it off. It goes back on by itself when Eli walks out.
 * - Guns away in the church, the court, the school, the bank, the hotel, the doctor's and the undertaker's. A drawn
 *   gun there frightens people and costs honor. In the saloon it only gets a warning.
 * - No running in the church, the court, the undertaker's, the school or the opera house.
 * - Good manners on the street: greet people, and tip your hat to the ladies.
 *
 * Manners is a score from 0 to 100 that starts at 50. Kept manners raise it a little, with a small honor gift now and
 * then. Broken ones lower it, and someone in the room says so. Well-mannered (70+) gets a little off at the shops;
 * rough manners (under 30) pay a little more.
 */
import { System } from '../core/System.js';
import { EVENTS } from '../core/Events.js';

export const TUNING = {
  enabled: true,
  start: 50, grace: 5, // seconds to take your hat off after walking in
  gain: { hatOff: 2, greet: 0.5, tipHat: 1, greetDayMax: 4 },
  loss: { hat: 3, gun: 6, run: 1.5, antagonize: 4 },
  honor: { gun: -1, kept: 1, keptEvery: 5 }, // honor lost for a drawn gun in a quiet place; gained every few kept manners
  price: { good: 70, goodMul: 0.95, rough: 30, roughMul: 1.08 },
  runSpeed: 5.2,
};
/** Building kinds with rules: hat (off indoors), gun (holstered), hush (walk, don't run), and who speaks up. */
export const PLACES = {
  church: { name: 'the church', hat: true, gun: true, hush: true, voice: 'the Reverend' },
  courthouse: { name: 'the courthouse', hat: true, gun: true, hush: true, voice: 'the clerk' },
  undertaker: { name: "the undertaker's parlour", hat: true, gun: true, hush: true, voice: 'Mr. Hollow' },
  school: { name: 'the schoolhouse', hat: true, gun: true, hush: true, voice: 'the schoolteacher' },
  opera: { name: 'the opera house', hat: true, gun: true, hush: true, voice: 'an usher' },
  hotel: { name: 'the hotel', hat: true, gun: true, voice: 'Ida Pell' },
  house: { name: 'the house', hat: true, voice: 'the lady of the house' },
  bunkhouse: { name: 'the bunkhouse', hat: false },
  bank: { name: 'the bank', gun: true, voice: 'the teller' },
  doctor: { name: "the doctor's", gun: true, voice: 'the doctor' },
  saloon: { name: 'the saloon', gun: true, saloon: true, voice: 'the barkeep' },
  cantina: { name: 'the cantina', gun: true, saloon: true, voice: 'Mateo' },
};
/** What someone in the room says, by rule and place (default for places not listed). */
const LINES = {
  hat: { church: 'Your hat, mister. This is a house of God.', courthouse: 'Hats off in court.', undertaker: 'Your hat, sir. There are people grieving here.',
    school: 'Hat, mister. There are children watching.', opera: 'Your hat, sir. The people behind you would like to see the stage.',
    hotel: 'Gentlemen remove their hats in the dining room, Mr. Rourke.', house: 'Mister, your hat. You are in my home.', default: 'Your hat, sir.' },
  gun: { church: 'Put that away! In a church!', courthouse: 'Holster that iron or the marshal will do it for you.', undertaker: 'Not in here. Have some respect for the dead.',
    school: 'There are children in here!', opera: 'Put that away before you start a panic.', hotel: 'Put that away, please. This is a respectable house.',
    bank: 'Easy! Easy. Nobody needs to get hurt.', doctor: 'I patch up the holes those things make. Put it away.', house: 'Lord, put that away.', default: 'Put that away.' },
  run: { church: 'Walk, please.', courthouse: 'No running in court.', undertaker: 'Softly, sir. Softly.', school: 'No running in the schoolroom!', opera: 'Mind your step, sir. The curtain is up.', default: 'Walk, please.' },
  antagonize: { default: 'Not here. Not in this place.' },
  thanks: ['Thank you, sir.', 'Good afternoon, Mr. Rourke.', 'Much obliged.', 'Manners. That is rare out here.'],
  saloon: 'Easy, friend. Keep that holstered in here or take it outside.',
};
const LADIES = new Set(['townswoman', 'ranchwoman', 'marshal', 'outlawwoman']);
export const mannersName = (m) => (m >= 85 ? 'a gentleman' : m >= TUNING.price.good ? 'well-mannered' : m >= TUNING.price.rough ? 'decent' : m >= 15 ? 'rough' : 'a brute');

export default class Etiquette extends System {
  constructor(game) {
    super(game);
    this.manners = TUNING.start; this.place = null; this.placeKey = null; this.t = 0; this.inside = 0; this.kept = 0;
    this.breached = new Set(); this.today = { day: -1, greets: 0, places: new Set(), ladies: new Set() }; this.autoHat = false;
    this.stats = { hatOff: 0, hatKept: 0, guns: 0, runs: 0, greets: 0, tips: 0 };
  }
  async init() {
    const g = this.game;
    g.events.on(EVENTS.SOCIAL_GREET, (e) => this._greet(e?.npc));
    g.events.on(EVENTS.SOCIAL_ANTAGONIZE, () => { if (this.place?.hush) this._lose('antagonize', 'antagonize'); });
    // the T key, and a prompt for touch and gamepad when a hat should come off (low priority: other prompts win)
    this.handle = g.interact?.register?.({ object: g.player, radius: 3, priority: -0.4, key: 'interact', label: () => 'Take your hat off',
      condition: () => !!(this.place?.hat && this._wearing() && !g.get('dialogue')?.active), onInteract: () => this.hat(false) });
    g.debug?.addTuning('Etiquette', TUNING);
  }
  // ---------------------------------------------------------------- the hat
  _wardrobe() { return this.game.get('wardrobe'); }
  _wearing() { const w = this._wardrobe(); return !!w?.wearingHat; }
  /** Hat on (true) or off (false); toggles without an argument. */
  hat(on) {
    const w = this._wardrobe(); if (!w?.doff) return false;
    const off = on === undefined ? this._wearing() : !on;
    const ok = w.doff(off);
    if (ok && off && this.place?.hat && !this.breached.has('hat:kept')) {
      this.breached.add('hat:kept'); this.stats.hatOff++;
      this._gain(TUNING.gain.hatOff);
      if (this._daily(`hat:${this.placeKey}`) && Math.random() < 0.6) this._say(LINES.thanks[Math.floor(Math.random() * LINES.thanks.length)]);
    }
    return ok;
  }
  // ---------------------------------------------------------------- the frame
  update(dt, rawDt) {
    if (!TUNING.enabled) return;
    const g = this.game;
    if (g.input?.pressed?.('hat') && g.state === 'playing' && !g.ui.isScreenOpen?.()) this.hat();
    if ((this.t += rawDt) < 0.5) return;
    const step = this.t; this.t = 0;
    if (g.state !== 'playing' || g.player?.state === 'dead') return;
    const zone = g.get('towns')?.zoneAt?.(g.player.position), key = zone?.interior ? (PLACES[zone.kind] ? zone.kind : PLACES[zone.building] ? zone.building : null) : null;
    if (key !== this.placeKey) this._enterPlace(key, zone);
    if (!this.place) return;
    this.inside += step;
    const P = this.place, pl = g.player, A = g.get('combat')?.arsenal;
    const mission = !!g.get('missions')?.active && g.get('missions').active.id === 'jury'; // the jury box manages itself
    if (P.hat && this._wearing() && this.inside > TUNING.grace && !this.breached.has('hat') && !mission) { this.breached.add('hat'); this.stats.hatKept++; this._lose('hat', 'hat'); }
    if (P.gun && A?.drawn && pl.state === 'onFoot' && !this.breached.has('gun')) {
      this.breached.add('gun'); this.stats.guns++;
      if (P.saloon) this._say(LINES.saloon); else { this._lose('gun', 'gun'); g.get('honor')?.change?.(TUNING.honor.gun, `drew a gun in ${P.name}`); }
    }
    const speed = Math.hypot(pl.velocity?.x || 0, pl.velocity?.z || 0);
    if (P.hush && speed > TUNING.runSpeed && !this.breached.has('run')) { this.breached.add('run'); this.stats.runs++; this._lose('run', 'run'); }
  }
  _enterPlace(key, zone) {
    const g = this.game, prev = this.place;
    this.placeKey = key; this.place = key ? PLACES[key] : null; this.inside = 0; this.breached.clear();
    if (prev?.hat && !this.place?.hat && this._wardrobe()?.hatInHand) this._wardrobe().doff(false); // back on, walking out
    if (this.place?.hat && this._wearing()) {
      const k = g.input?.keyLabel?.('hat') || 'T';
      if (this._daily(`hint:${key}`)) g.ui.notify(`Hats off in ${this.place.name}. Press ${k} to take yours off.`, { duration: 3.5 });
    }
  }
  // ---------------------------------------------------------------- the street
  _greet(n) {
    if (!n || !TUNING.enabled) return;
    this._rollDay(); this.stats.greets++;
    if (this.today.greets < TUNING.gain.greetDayMax) { this.today.greets++; this._gain(TUNING.gain.greet); }
    if (LADIES.has(n.role) && this._wearing() && !this.today.ladies.has(n.id)) { // tips his hat
      this.today.ladies.add(n.id); this.stats.tips++; this._gain(TUNING.gain.tipHat);
      this.game.player.human?.setState?.('wave');
    }
  }
  // ---------------------------------------------------------------- score
  _gain(v) {
    this.manners = Math.min(100, this.manners + v);
    if (++this.kept % TUNING.honor.keptEvery === 0) this.game.get('honor')?.change?.(TUNING.honor.kept, 'good manners');
  }
  _lose(kind, line) {
    this.manners = Math.max(0, this.manners - (TUNING.loss[kind] ?? 1));
    const set = LINES[line] || {}, text = set[this.placeKey] || set.default;
    if (text) this._say(text, this.place?.voice || 'Someone');
  }
  _say(text, who = null) {
    const g = this.game, n = this._nearest();
    const social = g.get('social');
    if (n && social?.say) social.say(n, text); else g.ui.subtitle?.(who || this.place?.voice || '', text, 3.2);
  }
  _nearest() {
    const g = this.game, p = g.player.position; let best = null, bd = 12 * 12;
    for (const n of g.get('npcs')?.list || []) { if (n.dead || !n.def) continue; const d = n.position.distanceToSquared(p); if (d < bd) { bd = d; best = n; } }
    return best;
  }
  _rollDay() { const d = Math.floor(this.game.sys('sky')?.day || 1); if (d !== this.today.day) this.today = { day: d, greets: 0, places: new Set(), ladies: new Set() }; }
  _daily(key) { this._rollDay(); if (this.today.places.has(key)) return false; this.today.places.add(key); return true; }
  /** Shop prices follow manners a little (Shops.price). */
  priceMultiplier() { return this.manners >= TUNING.price.good ? TUNING.price.goodMul : this.manners < TUNING.price.rough ? TUNING.price.roughMul : 1; }
  get title() { return mannersName(this.manners); }
  serialize() { return { manners: Math.round(this.manners * 10) / 10, stats: this.stats }; }
  deserialize(d) { if (!d) return; this.manners = Number.isFinite(d.manners) ? d.manners : TUNING.start; if (d.stats) Object.assign(this.stats, d.stats); }
  dispose() { if (this.handle) this.game.interact?.unregister?.(this.handle); }
}
