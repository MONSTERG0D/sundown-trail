import { System } from '../core/System.js';
import { ITEMS } from '../data/items.js';

/**
 * Eli's clothes (Part 20). What he wears (hat, coat, vest, bandana) from what he owns, the colours the tailor dyes,
 * and his beard: stubble grows by the in-game day, a clean face grows a short beard after a week, and the barber
 * shaves or trims it to a style. The ranch wardrobe, the Copperbell tailor and the barber all open screens here.
 * The look is applied to the player's Human (real people swap wardrobe pieces; procedural Eli rebuilds his parts).
 *
 * API: wear(change), look, owned(kind), dye(target, hex), shave(style), coldFactor(), beardGrowth(), open(screen)
 */
export const TUNING = {
  growPerDay: 0.3,     // stubble growth per day since the last shave (0..1)
  beardAfterDays: 7,   // a shaved face left alone this long has grown a short beard
  dyePrice: 1.5, shavePrice: 0.25, trimPrice: 0.5, restorePrice: 0,
  applyEvery: 0.05,    // re-apply the look when the stubble has grown this much
};
/** Wearable items → styles. Eli always owns his flat-brim, his duster, his vest and his bandana. */
export const HAT_ITEMS = { hat_flat_brim: 'flat', hat_cattleman: 'cattleman', hat_stetson: 'stetson', hat_bowler: 'bowler', hat_gambler: 'gambler',
  hat_slouch: 'slouch', hat_top: 'top' };
export const COAT_ITEMS = { coat_duster: 'duster', coat_frock: 'frock', coat_jacket: 'jacket', coat_sheepskin: 'sheepskin' };
export const OWN_ITEMS = ['hat_flat_brim', 'coat_duster', 'vest', 'bandana'];
export const DYES = {
  Black: '#1e1a18', Charcoal: '#3a3836', Grey: '#6e6c68', 'Saddle brown': '#6b4a2f', Chestnut: '#7a4a30', Tan: '#a88a62', Sand: '#c9b48c',
  Cream: '#ddd2b8', Oxblood: '#5a2220', 'Rust red': '#8a3b1e', Mustard: '#a8842e', Olive: '#4e5232', 'Forest green': '#2e4430',
  Navy: '#22304a', 'Slate blue': '#4a5a6e', Plum: '#4a2c3e',
};
export const DYE_TARGETS = { coat: 'Coat', vest: 'Vest', shirt: 'Shirt', pants: 'Trousers', bandana: 'Bandana', hat: 'Hat', band: 'Hat band' };
export const BEARD_NAMES = { none: 'Clean shaven', stubble: 'Stubble', short: 'Short beard', full: 'Full beard', mustache: 'Mustache',
  goatee: 'Goatee', chops: 'Mutton chops' };
const ELI_COLORS = { coat: '#6b4a2f', vest: '#3a2c22', shirt: '#b9ae96', pants: '#4a3e34', bandana: '#8a3b1e', hat: '#3b2b1f', band: '#20160f' };

const defaults = () => ({ hat: 'flat', hatItem: 'hat_flat_brim', coat: 'duster', coatItem: 'coat_duster', vest: true, bandana: true, colors: {},
  beard: 'short', shaved: 1 });

export default class Wardrobe extends System {
  constructor(game) { super(game); this.look = defaults(); this._applied = -1; this._t = 0; }

  async init() {
    this._registerScreens();
    this.game.debug?.addTuning('Wardrobe', TUNING);
    this.apply();
  }

  // ---------------------------------------------------------------- API
  /** Items of a kind ('hat' | 'coat') Eli can put on now: his own plus what's in the satchel. */
  owned(kind) {
    const inv = this.game.sys('inventory'), table = kind === 'hat' ? HAT_ITEMS : COAT_ITEMS;
    return Object.keys(table).filter((id) => OWN_ITEMS.includes(id) || inv?.has?.(id));
  }
  /** Part 23e: hat in hand (manners): takes the hat off without changing what Eli owns; doff(false) puts it back. */
  doff(off = true) {
    if (off) { if (this._doffed || !this.wearingHat) return false; this._doffed = this.look.hat; this.look.hat = 'none'; }
    else { if (!this._doffed) return false; this.look.hat = this._doffed; this._doffed = null; }
    this.apply(); this.game.events.emit('wardrobe:hat', { off });
    return true;
  }
  get wearingHat() { return !!this.look.hat && this.look.hat !== 'none'; }
  get hatInHand() { return !!this._doffed; }
  /** Changes clothes: { hat: style|'none', hatItem, coat: style|null, coatItem, vest, bandana, colors }. */
  wear(change = {}) {
    const L = this.look;
    if (change.hat !== undefined) this._doffed = null; // a new choice of hat ends hat-in-hand
    if (change.outfit !== undefined) { // the Part 13 ranch look { hat, outfit }
      const o = change.outfit;
      if (o === 'vest') { L.coat = null; L.coatItem = null; L.vest = true; } else if (o === 'shirt') { L.coat = null; L.coatItem = null; }
      else if (COAT_ITEMS[`coat_${o}`]) { L.coat = o; L.coatItem = `coat_${o}`; }
    }
    for (const k of ['hat', 'hatItem', 'coat', 'coatItem', 'vest', 'bandana']) if (change[k] !== undefined) L[k] = change[k];
    if (change.colors) L.colors = { ...L.colors, ...change.colors };
    this.apply();
    this.game.events.emit('wardrobe:changed', { ...L });
  }
  /** The tailor dyes one garment (`target` in DYE_TARGETS) to `hex` (null restores Eli's own colour). */
  dye(target, hex) {
    if (!DYE_TARGETS[target]) return false;
    const c = { ...this.look.colors };
    if (hex) c[target] = hex; else delete c[target];
    this.look.colors = c; this.apply();
    return true;
  }
  /** The barber: shave to `style` (see BEARD_NAMES). Growth starts again from today. */
  shave(style = 'none') {
    if (!BEARD_NAMES[style]) return false;
    this.look.beard = style; this.look.shaved = this._now(); this.apply();
    return true;
  }
  /** 0..1 stubble growth since the last shave. */
  beardGrowth() { return Math.max(0, Math.min(1, (this._now() - this.look.shaved) * TUNING.growPerDay)); }
  /** The beard as it is today (a shaved face left alone grows a short beard). */
  beardNow() {
    const L = this.look, days = this._now() - L.shaved;
    if ((L.beard === 'none' || L.beard === 'stubble') && days >= TUNING.beardAfterDays) return 'short';
    if (L.beard === 'none' && days >= 2) return 'stubble';
    return L.beard;
  }
  coldFactor() { return this.look.coat === 'sheepskin' ? 0.5 : this.look.coat ? 0.85 : 1; }
  /** Puts the look on the player's body. */
  apply() {
    const h = this.game.player?.human; if (!h?.setLook) return;
    const L = this.look, grow = this.beardGrowth();
    h.setLook({ hat: L.hat || 'none', outfit: L.coat || 'shirt', vest: !!L.vest, bandana: !!L.bandana, colors: { ...ELI_COLORS, ...L.colors },
      beard: this.beardNow(), beardGrow: grow });
    this._applied = grow;
  }
  open(screen = 'wardrobe') { this.game.ui.openScreen(screen); }

  update(dt, rawDt) {
    if ((this._t += rawDt) < 2) return;
    this._t = 0;
    const g = this.beardGrowth();
    if (Math.abs(g - this._applied) >= TUNING.applyEvery) this.apply();
  }
  _now() { const s = this.game.sys('sky'); return (s?.day ?? 1) + (s?.timeOfDay ?? 12) / 24; }

  serialize() { return { look: { ...this.look, hat: this._doffed || this.look.hat, colors: { ...this.look.colors } } }; } // a hat in hand is still Eli's hat
  deserialize(d) {
    this.look = { ...defaults(), ...(d?.look || {}) };
    this.apply();
  }

  // ---------------------------------------------------------------- screens
  _registerScreens() {
    const g = this.game, ui = g.ui, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const panel = (title, sub) => { const w = el('div', 'sd-panel sd-shop sd-ranch'); const h = el('div', 'sd-shop-head'); h.append(el('h2', 'sd-title', title)); if (sub) h.append(el('small', null, sub)); w.append(h); return w; };
    const swatch = (hex) => { const s = el('span'); s.style.cssText = `display:inline-block;width:26px;height:26px;border-radius:4px;border:1px solid rgba(43,29,18,.5);background:${hex}`; return s; };
    const reopen = (name) => { ui.closeScreen(); ui.openScreen(name); };
    ui.registerScreen('wardrobe', { build: () => {
      const w = panel('Wardrobe', 'What you own. The sheepskin keeps the high-country cold off; the tailor sells more and dyes it.'), list = el('div', 'sd-shop-list'), L = this.look;
      const row = (label, on, fn, hex) => { const r = el('div', 'sd-shop-row'); r.append(hex ? swatch(hex) : el('span'), el('div', null, label), on ? el('small', null, 'wearing') : ui.button('Wear', () => { fn(); reopen('wardrobe'); })); list.append(r); };
      list.append(el('div', 'sd-shop-cat', 'Hats'));
      for (const id of this.owned('hat')) row(id === 'hat_flat_brim' ? "Eli's old flat-brim" : ITEMS[id]?.name || id, L.hat === HAT_ITEMS[id] && L.hatItem === id, () => this.wear({ hat: HAT_ITEMS[id], hatItem: id }));
      row('No hat', L.hat === 'none', () => this.wear({ hat: 'none', hatItem: null }));
      list.append(el('div', 'sd-shop-cat', 'Coats'));
      for (const id of this.owned('coat')) row(id === 'coat_duster' ? "Eli's duster" : ITEMS[id]?.name || id, L.coat === COAT_ITEMS[id], () => this.wear({ coat: COAT_ITEMS[id], coatItem: id }));
      row('Shirtsleeves', !L.coat, () => this.wear({ coat: null, coatItem: null }));
      list.append(el('div', 'sd-shop-cat', 'Vest and bandana'));
      row('Vest', !!L.vest, () => this.wear({ vest: true }), L.colors.vest || ELI_COLORS.vest);
      row('No vest', !L.vest, () => this.wear({ vest: false }));
      row('Bandana', !!L.bandana, () => this.wear({ bandana: true }), L.colors.bandana || ELI_COLORS.bandana);
      row('No bandana', !L.bandana, () => this.wear({ bandana: false }));
      const days = Math.floor(this._now() - L.shaved);
      list.append(el('p', 'sd-hint', `Beard: ${BEARD_NAMES[this.beardNow()]}${days > 0 ? `, ${days} day${days > 1 ? 's' : ''} since the barber` : ''}.`));
      w.append(list, ui.button('Close', () => ui.closeScreen(), { primary: true })); return w;
    } });
    ui.registerScreen('tailor', { build: (u, data) => {
      const w = panel('Dye and alter', `Pick a garment, then a colour. $${TUNING.dyePrice.toFixed(2)} a garment.`), list = el('div', 'sd-shop-list');
      const target = data?.target || this._tailorTarget || 'coat'; this._tailorTarget = target;
      const tabs = el('div', 'sd-shop-tabs');
      for (const [k, name] of Object.entries(DYE_TARGETS)) { const b = ui.button(name, () => { this._tailorTarget = k; reopen('tailor'); }); if (k === target) b.classList.add('on'); tabs.append(b); }
      w.append(tabs);
      const cur = this.look.colors[target] || ELI_COLORS[target];
      list.append(el('div', 'sd-shop-cat', `${DYE_TARGETS[target]} — now`));
      const now = el('div', 'sd-shop-row'); now.append(swatch(cur), el('div', null, this.look.colors[target] ? 'Dyed' : "Eli's own colour"), this.look.colors[target] ? ui.button('Restore', () => { this.dye(target, null); reopen('tailor'); }) : el('span')); list.append(now);
      list.append(el('div', 'sd-shop-cat', 'Dyes'));
      for (const [name, hex] of Object.entries(DYES)) {
        const r = el('div', 'sd-shop-row'); r.append(swatch(hex), el('div', null, name));
        r.append(ui.button(hex === cur ? 'Wearing' : 'Dye', () => {
          if (!g.sys('wallet').spend(TUNING.dyePrice, 'tailor')) { ui.notify("You can't afford that."); return; }
          this.dye(target, hex); g.audio?.play?.('purchase', { volume: 0.6 }); ui.notify(`${DYE_TARGETS[target]} dyed ${name.toLowerCase()}.`); reopen('tailor');
        }, { disabled: hex === cur }));
        list.append(r);
      }
      w.append(list, ui.button('Done', () => ui.closeScreen(), { primary: true })); return w;
    } });
    ui.registerScreen('barber', { build: () => {
      const L = this.look, now = this.beardNow(), days = Math.floor(this._now() - L.shaved);
      const w = panel("The barber's chair", `${BEARD_NAMES[now]}, ${days} day${days === 1 ? '' : 's'} of growth. A hot towel, a sharp razor.`), list = el('div', 'sd-shop-list');
      const opt = (style, price, note) => {
        const r = el('div', 'sd-shop-row'); r.append(el('span'), el('div', null, `${BEARD_NAMES[style]}${note ? ` — ${note}` : ''}`));
        r.append(ui.button(`$${price.toFixed(2)}`, () => {
          if (!g.sys('wallet').spend(price, 'barber')) { ui.notify("You can't afford that."); return; }
          this.shave(style); g.audio?.play?.('purchase', { volume: 0.5 }); ui.notify(style === 'none' ? 'Shaved clean. You look ten years younger.' : `Trimmed: ${BEARD_NAMES[style].toLowerCase()}.`); reopen('barber');
        }));
        list.append(r);
      };
      list.append(el('div', 'sd-shop-cat', 'Shave'));
      opt('none', TUNING.shavePrice, 'smooth as a new saddle'); opt('stubble', TUNING.shavePrice, 'a few days\' shadow kept tidy');
      list.append(el('div', 'sd-shop-cat', 'Trim to a style'));
      for (const st of ['short', 'full', 'mustache', 'goatee', 'chops']) opt(st, TUNING.trimPrice);
      w.append(list, ui.button('Done', () => ui.closeScreen(), { primary: true })); return w;
    } });
  }
}
export { Wardrobe };
