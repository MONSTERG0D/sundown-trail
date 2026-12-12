import System from '../core/System.js';
import { EVENTS } from '../core/Events.js';
import { Storage } from '../core/Storage.js';
import { MONETIZATION } from '../data/monetization.js';
import { GOLD_STORE, STORE_TABS, storeItem } from '../data/goldStore.js';
import { WORLD } from '../data/world.js';
import { factoryParts, sanitizeParts } from '../data/gunsmith.js';
import { Native } from './Native.js';

/**
 * The 'gold' system (Part 25f): gold, a second currency kept on this device for every save (not per save slot), and
 * the Trading Post screen where it is spent on shortcuts, looks, horses and guns.
 *
 * Gold comes from play (missions, encounters, new places, perfect pelts), a daily visit (a seven-day streak), rewarded ads the player chooses to
 * watch, and, in the Android app, gold packs bought through Google Play Billing (Native.js). A pack is credited once
 * per purchase token and then consumed, so a purchase that was paid while the app was closed is delivered on the next
 * start. The title screen carries the only banner ad (AdMob in the app, AdSense on the website); play never shows ads.
 *
 * API: balance · earn(n, reason) · spend(n, reason) · buy(id) · owns(id) · claimDaily() · watchAd() · buyPack(id) · open(tab)
 */
export const TUNING = { key: 'sundown.gold.v1', enabled: true, startGold: 50, packWaitMs: 20000 };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fresh = () => ({ gold: TUNING.startGold, owned: [], granted: [], visited: [], hunt: { day: null, count: 0 }, daily: { last: null, streak: 0 }, ads: { day: null, count: 0, last: 0 }, earned: 0, spent: 0 });

export function loadGold() {
  try { const d = JSON.parse(Storage.get(TUNING.key) || 'null'); if (d && typeof d.gold === 'number') return { ...fresh(), ...d }; } catch { /* a fresh purse */ }
  return fresh();
}

export default class GoldSystem extends System {
  constructor(game) { super(game); this.state = loadGold(); this.tab = 'shortcuts'; this.sel = null; this.prices = {}; this._buying = null; }

  async init() {
    const g = this.game, ui = g.ui;
    if (!ui) return;
    ui.registerScreen('goldstore', {
      build: () => this._screen(),
      onTab: (d) => { const i = STORE_TABS.findIndex(([t]) => t === this.tab); this.tab = STORE_TABS[(i + d + STORE_TABS.length) % STORE_TABS.length][0]; this.sel = null; this._refresh(); },
    });
    Native.on((kind, d) => this._native(kind, d));
    if (Native.android) setTimeout(() => { Native.queryPacks(MONETIZATION.goldPacks.map((p) => p.id)); Native.restore(); }, 1500);
    g.events.on(EVENTS.MISSION_COMPLETED, ({ id } = {}) => this.earn(this.missionGold(id), `mission:${id}`));
    g.events.on(EVENTS.ENCOUNTER_RESOLVED, () => this.earn(MONETIZATION.earn.encounter, 'encounter'));
    g.events.on(EVENTS.ANIMAL_KILLED, ({ quality } = {}) => { if (quality >= 3) this._perfectPelt(); });
    g.events.on('map:discovered', ({ id } = {}) => this._discovered(id));
    g.events.on(EVENTS.UI_SCREEN, () => this._banner());
    g.events.on(EVENTS.GAME_START, () => { this._banner(); if (this.dailyReady) setTimeout(() => g.ui?.notify?.('Your daily gold is waiting at the Trading Post (pause menu).'), 6000); });
    setTimeout(() => this._banner(), 500);
  }

  /** A place pays once per device, the first time it is ever found (a new game doesn't pay again). */
  _discovered(id) {
    const L = id && WORLD.locations[id];
    if (!L || L.type === 'edge' || this.state.visited.includes(id)) return;
    this.state.visited.push(id);
    this.earn(MONETIZATION.earn.firstVisit, `visit:${id}`);
  }

  /** A three-star pelt pays a little gold, a few times a day. */
  _perfectPelt() {
    const today = dayKey(), h = this.state.hunt;
    if (h.day !== today) { h.day = today; h.count = 0; }
    if (h.count >= MONETIZATION.earn.perfectPeltPerDay) return;
    h.count++;
    this.earn(MONETIZATION.earn.perfectPelt, 'hunt');
  }

  /** What finishing a mission pays: story missions most, side work less, road encounters through their own event. */
  missionGold(id) {
    const E = MONETIZATION.earn, kind = this.game.get('missions')?.defs?.get?.(id)?.kind || 'main';
    return kind === 'main' || kind === 'story' ? E.mission : kind === 'side' || kind === 'stranger' ? E.side : kind === 'encounter' ? 0 : E.job;
  }

  // ---------------------------------------------------------------- the purse
  get balance() { return this.state.gold; }
  _save() { Storage.set(TUNING.key, JSON.stringify(this.state)); }
  earn(n, reason = '') {
    if (!(n > 0)) return this.balance;
    this.state.gold += Math.round(n); this.state.earned += Math.round(n); this._save();
    this.game.events.emit('gold:changed', { value: this.balance, delta: Math.round(n), reason });
    if (reason && !reason.startsWith('pack:')) this.game.ui?.notify?.(`+${Math.round(n)} gold`, { duration: 2.5 });
    this._refresh();
    return this.balance;
  }
  spend(n, reason = '') {
    if (!(n > 0)) return true;
    if (this.state.gold < n) return false;
    this.state.gold -= n; this.state.spent += n; this._save();
    this.game.events.emit('gold:changed', { value: this.balance, delta: -n, reason });
    return true;
  }
  owns(id) { return this.state.owned.includes(id); }

  // ---------------------------------------------------------------- the Trading Post
  open(tab) { if (tab) this.tab = tab; this.sel = null; this.game.ui?.openScreen('goldstore'); }
  /** Can `item` be bought or used right now? Returns null, or the reason it can't. */
  blocked(item) {
    const g = this.game, inPlay = g.state === 'playing' || g.state === 'paused';
    if (!inPlay && (item.tab === 'shortcuts' || this.owns(item.id))) return 'On the trail only (load or start a game)';
    if (item.needs === 'wanted' && !(g.get('law')?.totalBounty?.() > 0) && !g.get('law')?.level) return 'No bounty on your head';
    if (item.needs === 'horse' && !g.get('horses')?.playerHorse) return 'No horse with you';
    if (!this.owns(item.id) && this.balance < item.price) return `Needs ${item.price - this.balance} more gold`;
    return null;
  }
  /** Buys `id` (or uses an owned look, horse or gun again at no cost). */
  buy(id) {
    const item = storeItem(id), g = this.game;
    if (!item) return false;
    const why = this.blocked(item);
    if (why) { g.ui?.notify?.(why); return false; }
    const owned = this.owns(id);
    if (!owned && !this.spend(item.price, `store:${id}`)) return false;
    const ok = this._apply(item);
    if (!ok) { if (!owned) this.earn(item.price, 'refund'); return false; }
    if (!owned && item.tab !== 'shortcuts') { this.state.owned.push(id); this._save(); }
    g.audio?.play?.('coins', { volume: 0.6 });
    g.events.emit('store:bought', { id, price: owned ? 0 : item.price });
    this._refresh();
    return true;
  }
  _apply(item) {
    const g = this.game, inv = g.sys('inventory'), ui = g.ui;
    switch (item.id) {
      case 'pardon': {
        const law = g.get('law'); if (!law) return false;
        for (const r of Object.keys(law.bounties || {})) { law.bounties[r] = 0; g.events.emit(EVENTS.BOUNTY_CHANGED, { region: r, amount: 0 }); }
        if (law.level) law._clearWanted?.(false, 'pardon');
        ui?.notify?.('Pardoned. The governor signs, and the county forgets.'); return true;
      }
      case 'ammo_crate': for (const [a, n] of [['ammo_revolver', 48], ['ammo_repeater', 48], ['ammo_shotgun', 32], ['ammo_rifle', 24], ['ammo_arrow', 12]]) inv.add(a, n); ui?.notify?.('A crate of cartridges, stowed.'); return true;
      case 'tonic_case': inv.add('potent_health_tonic', 3); inv.add('stamina_tonic', 3); inv.add('focus_tonic', 2); ui?.notify?.('A case of tonics, stowed.'); return true;
      case 'horse_care': {
        const h = g.get('horses')?.playerHorse; if (!h) return false;
        h.health = h.maxHealth; h.stamina = h.controller.maxStamina; h.sweat = 0; h.system._gainXp?.(h, 15, 'cared');
        ui?.notify?.(`${h.name} is fed, brushed and rested.`); return true;
      }
      case 'credit': g.sys('wallet').add(75, 'store:credit'); return true;
      case 'gun_parts': inv.add('gun_parts', 6); ui?.notify?.('Six gun parts, stowed.'); return true;
      default: break;
    }
    if (item.outfit) {
      const W = g.get('wardrobe'), o = item.outfit; if (!W) return false;
      for (const it of [o.hatItem, o.coatItem]) if (it && !inv.has?.(it)) inv.add(it, 1);
      W.wear(o); ui?.notify?.(`${item.name}: Eli changes his clothes.`); return true;
    }
    if (item.horse) {
      const H = g.get('horses'), p = g.player; if (!H || !p) return false;
      const seed = `store:${item.id}`, existing = [H.playerHorse, ...(H.stabled || [])].find((x) => x?.look?.seed === seed);
      const h = existing || H.createHorse({ seed, ...item.horse }); if (!h) return false;
      const T = g.sys('terrain'), a = (p.yaw ?? 0) + Math.PI / 2, x = p.position.x + Math.cos(a) * 3, z = p.position.z - Math.sin(a) * 3;
      if (!h.rider) { h.position.set(x, T.getHeightAt?.(x, z) ?? p.position.y, z); h.yaw = p.yaw ?? 0; h.animator.teleported(); }
      H.setPlayerHorse(h);
      ui?.notify?.(`${h.name} is yours, and waiting beside you.`); return true;
    }
    if (item.gun) {
      const C = g.get('combat'), S = g.get('gunsmith'), gn = item.gun; if (!C || !S) return false;
      if (!C.arsenal?.owned?.has(gn.id)) C.give(gn.id);
      S._set?.(gn.id, sanitizeParts(gn.id, { ...factoryParts(gn.id), ...gn.parts }), gn.name);
      ui?.notify?.(`${gn.name}: in your satchel, ready to wear on your hip or back.`); return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- getting gold
  get dailyReady() { return this.state.daily.last !== dayKey(); }
  get dailyAmount() {
    const D = MONETIZATION.daily, last = this.state.daily.last, yest = dayKey(new Date(Date.now() - 864e5));
    const streak = last === yest ? this.state.daily.streak : 0;
    return D[Math.min(D.length - 1, streak)];
  }
  claimDaily() {
    if (!this.dailyReady) return false;
    const yest = dayKey(new Date(Date.now() - 864e5)), amount = this.dailyAmount;
    this.state.daily.streak = this.state.daily.last === yest ? (this.state.daily.streak + 1) % MONETIZATION.daily.length : 1;
    if (this.state.daily.streak === 0) this.state.daily.streak = MONETIZATION.daily.length;
    this.state.daily.last = dayKey();
    this.earn(amount, 'daily');
    return true;
  }
  /** Seconds until another rewarded ad may be watched (0 = now), or -1 when today's are used up. */
  adWait() {
    const A = this.state.ads, R = MONETIZATION.rewarded;
    if (A.day === dayKey() && A.count >= R.perDay) return -1;
    return Math.max(0, Math.ceil((A.last + R.cooldownMinutes * 60000 - Date.now()) / 1000));
  }
  async watchAd() {
    if (this.adWait() !== 0 || this._watching) return false;
    this._watching = true; this._refresh();
    const g = this.game; g.audio?.suspend?.();
    let ok = false;
    try { ok = await Native.rewarded(); } catch { ok = false; }
    g.audio?.resume?.();
    this._watching = false;
    if (ok) {
      const A = this.state.ads; if (A.day !== dayKey()) { A.day = dayKey(); A.count = 0; }
      A.count++; A.last = Date.now(); this._save();
      this.earn(MONETIZATION.rewarded.gold, 'ad');
    } else { g.ui?.notify?.('No ad to show just now. Try again in a little while.'); this._refresh(); }
    return ok;
  }
  buyPack(id) {
    if (!Native.android) { this.game.ui?.notify?.('Gold packs are sold in the Android app.'); return false; }
    this._buying = id; this._refresh();
    Native.buy(id);
    setTimeout(() => { if (this._buying === id) { this._buying = null; this._refresh(); } }, TUNING.packWaitMs);
    return true;
  }
  _native(kind, d) {
    if (kind === 'ads' && (d.type === 'open' || d.type === 'closed')) { if (d.type === 'open') this.game.audio?.suspend?.(); else this.game.audio?.resume?.(); return; }
    if (kind !== 'billing') return;
    if (d.type === 'products') { for (const p of d.items || []) this.prices[p.id] = p.price; this._refresh(); return; }
    if (d.type === 'purchase' && d.state === 'purchased' && d.token) {
      if (!this.state.granted.includes(d.token)) {
        const pack = MONETIZATION.goldPacks.find((p) => p.id === d.id), qty = Math.max(1, d.quantity | 0);
        if (!pack) return;
        this.state.granted.push(d.token); if (this.state.granted.length > 200) this.state.granted.splice(0, 50);
        this.earn((pack.gold + pack.bonus) * qty, `pack:${d.id}`);
        this.game.ui?.notify?.(`${pack.name}: +${(pack.gold + pack.bonus) * qty} gold. Thank you, partner.`, { duration: 5 });
      }
      Native.consume(d.token); // delivered (now or before): let Play sell the pack again
      this._buying = null; this._refresh(); return;
    }
    if (d.type === 'purchase' && d.state === 'pending') { this.game.ui?.notify?.('Payment pending. Your gold arrives as soon as it clears.'); this._buying = null; this._refresh(); return; }
    if (d.type === 'cancelled' || d.type === 'error') { if (d.type === 'error' && d.message) console.info('[gold] billing', d.message); this._buying = null; this._refresh(); }
  }

  // ---------------------------------------------------------------- the title-screen banner
  _banner() {
    const ui = this.game.ui;
    Native.banner(!!(MONETIZATION.bannerOnTitle && ui?.topScreen?.() === 'title'));
  }

  // ---------------------------------------------------------------- UI
  _refresh() {
    const ui = this.game.ui;
    if (ui?.topScreen?.() !== 'goldstore') return;
    const w = ui.stack.at(-1).wrap;
    w.firstChild.replaceWith(this._screen());
  }
  _screen() {
    const g = this.game, ui = g.ui, p = el('div', 'sd-panel sd-gold');
    const head = el('div', 'sd-book-head');
    head.append(el('h2', 'sd-title', 'Trading Post'), el('span', 'sd-gold-balance', `${this.balance} gold`));
    p.append(head);
    const tabs = el('nav', 'sd-tabs sd-tabs-row');
    for (const [t, label] of STORE_TABS) tabs.append(ui.button(label, () => { this.tab = t; this.sel = null; this._refresh(); }, { className: `sd-tab${this.tab === t ? ' sd-on' : ''}` }));
    p.append(tabs);
    const body = el('div', 'sd-gold-body');
    if (this.tab === 'gold') this._goldTab(body);
    else {
      const list = el('div', 'sd-gold-list');
      for (const item of GOLD_STORE.filter((i) => i.tab === this.tab)) {
        const owned = this.owns(item.id), why = this.blocked(item), card = el('div', `sd-gold-card${owned ? ' sd-owned' : ''}`);
        const top = el('div', 'sd-gold-card-top'); top.append(el('b', null, item.name), el('span', 'sd-gold-price', owned ? 'Owned' : `${item.price} gold`));
        card.append(top, el('p', 'sd-hint', item.text));
        const verb = owned ? (item.horse ? 'Call this horse' : item.gun ? 'Fit it again' : 'Wear it') : item.tab === 'shortcuts' ? `Buy and use (${item.price})` : `Buy (${item.price})`;
        const b = ui.button(verb, () => this.buy(item.id), { disabled: !!why, primary: !why });
        if (why) b.title = why;
        card.append(b);
        if (why) card.append(el('small', 'sd-hint', why));
        list.append(card);
      }
      body.append(list);
    }
    p.append(body);
    const foot = el('nav', 'sd-menu sd-gold-foot');
    if (Native.privacyOptionsRequired()) foot.append(ui.button('Ad privacy choices', () => Native.privacyOptions()));
    foot.append(ui.button('Back', () => ui.closeScreen(), { primary: true }));
    p.append(foot);
    return p;
  }
  _goldTab(body) {
    const ui = this.game.ui, box = el('div', 'sd-gold-list');
    // daily
    const daily = el('div', 'sd-gold-card');
    daily.append(el('b', null, 'Daily gold'), el('p', 'sd-hint', this.dailyReady ? `Come back every day: day ${Math.min(7, (this.state.daily.last === dayKey(new Date(Date.now() - 864e5)) ? this.state.daily.streak : 0) + 1)} of 7 pays ${this.dailyAmount} gold.` : 'Collected today. Come back tomorrow to keep the streak.'));
    daily.append(ui.button(this.dailyReady ? `Collect ${this.dailyAmount} gold` : 'Collected', () => { this.claimDaily(); this._refresh(); }, { disabled: !this.dailyReady, primary: this.dailyReady }));
    box.append(daily);
    // rewarded ad
    const ad = el('div', 'sd-gold-card'), wait = this.adWait(), R = MONETIZATION.rewarded;
    const ready = Native.rewardedReady();
    ad.append(el('b', null, 'Watch an advertisement'), el('p', 'sd-hint', `A short ad for ${R.gold} gold, up to ${R.perDay} a day. Only when you choose to; the trail itself never shows ads.`));
    const label = this._watching ? 'Showing the ad…' : wait < 0 ? "That's all for today" : wait > 0 ? `Again in ${Math.ceil(wait / 60)} min` : ready ? `Watch for ${R.gold} gold` : 'No ads available here';
    ad.append(ui.button(label, () => this.watchAd(), { disabled: this._watching || wait !== 0 || !ready, primary: wait === 0 && ready }));
    box.append(ad);
    // earned on the trail
    const E = MONETIZATION.earn, trail = el('div', 'sd-gold-card');
    trail.append(el('b', null, 'Earned on the trail'), el('p', 'sd-hint', `${E.mission} for each story mission, ${E.side} for side missions, ${E.job} for jobs and bounties, ${E.encounter} for helping (or handling) strangers on the road, ${E.firstVisit} for every place you find for the first time, and ${E.perfectPelt} for a perfect three-star pelt (up to ${E.perfectPeltPerDay} a day).`));
    box.append(trail);
    // packs
    for (const pack of MONETIZATION.goldPacks) {
      const c = el('div', 'sd-gold-card'), price = this.prices[pack.id];
      const top = el('div', 'sd-gold-card-top'); top.append(el('b', null, pack.name), el('span', 'sd-gold-price', `${pack.gold + pack.bonus} gold`));
      c.append(top, el('p', 'sd-hint', pack.bonus ? `${pack.gold} gold and ${pack.bonus} more on the house.` : `${pack.gold} gold.`));
      const busy = this._buying === pack.id;
      c.append(ui.button(!Native.android ? 'In the Android app' : busy ? 'Waiting for Google Play…' : price ? `Buy for ${price}` : 'Buy', () => this.buyPack(pack.id), { disabled: !Native.android || !!this._buying, primary: Native.android && !this._buying }));
      box.append(c);
    }
    body.append(box);
    body.append(el('p', 'sd-hint', Native.android ? 'Payments go through Google Play. Gold is kept on this device for every save.' : 'Gold is kept in this browser for every save.'));
  }

  serialize() { return { gold: this.balance }; } // a note in each save; the purse itself lives outside the slots
  deserialize() { /* the purse is shared by every save */ }
}

export { GoldSystem };
