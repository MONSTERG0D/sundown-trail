import { MONETIZATION } from '../data/monetization.js';

/**
 * Part 25f: the one door to money from outside the game.
 *
 * In the Android app, MainActivity adds a Java object as `window.SundownNative` (Google Play Billing for gold packs,
 * AdMob for the title-screen banner and rewarded ads, Google's consent form). Java answers by calling
 * `window.sundownNative(kind, json)`: kind 'billing' ({type: 'ready' | 'products' | 'purchase' | 'consumed' |
 * 'cancelled' | 'error'}) or 'ads' ({type: 'rewarded', req, earned} | {type: 'open'} | {type: 'closed'}).
 *
 * On the website, AdSense: a display banner on the title screen and rewarded ads through the H5 Games Ad Placement
 * API (adBreak). Both stay off until MONETIZATION.web.adsenseClient is set. AdSense never runs inside the app.
 */
const listeners = new Set();
const pending = new Map();
let seq = 0;
const bridge = () => (typeof window !== 'undefined' ? window.SundownNative || null : null);
const call = (fn, ...args) => { const b = bridge(); try { return b && typeof b[fn] === 'function' ? b[fn](...args) : undefined; } catch (err) { console.warn(`[native] ${fn} failed`, err); return undefined; } };

export const Native = {
  get android() { return !!bridge(); },
  get platform() { return this.android ? 'android' : 'web'; },
  /** fn(kind, data) for every message from the app. Returns an unsubscribe function. */
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  // ---------------------------------------------------------------- gold packs (Google Play Billing)
  billingReady() { return !!call('billingReady'); },
  queryPacks(ids) { call('queryProducts', JSON.stringify(ids)); },
  buy(id) { if (!this.android) return false; call('buy', String(id)); return true; },
  consume(token) { call('consume', String(token)); },
  /** Asks Play again for purchases that were paid but not yet delivered (the app closed mid-purchase). */
  restore() { call('restorePurchases'); },

  // ---------------------------------------------------------------- ads
  banner(show) { if (this.android) call('showBanner', !!show); else WebAds.banner(!!show); },
  rewardedReady() { return this.android ? !!call('rewardedReady') : WebAds.ready(); },
  /** Shows a rewarded ad the player asked for. Resolves true if they watched it through. */
  rewarded() {
    if (!this.android) return WebAds.rewarded();
    const id = ++seq;
    return new Promise((resolve) => {
      pending.set(id, resolve);
      call('showRewarded', String(id));
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); resolve(false); } }, 150000);
    });
  },
  privacyOptionsRequired() { return this.android ? !!call('privacyOptionsRequired') : false; },
  privacyOptions() { call('showPrivacyOptions'); },
};

if (typeof window !== 'undefined') {
  window.sundownNative = (kind, data) => {
    let d = data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = {}; } }
    if (kind === 'ads' && d?.type === 'rewarded') {
      const r = pending.get(Number(d.req));
      if (r) { pending.delete(Number(d.req)); r(!!d.earned); }
    }
    for (const fn of listeners) { try { fn(kind, d || {}); } catch (err) { console.error('[native] listener', err); } }
    return true;
  };
}

/** AdSense on the website: a responsive banner on the title screen and H5 Games rewarded ads. */
export const WebAds = {
  loaded: false,
  get enabled() { return typeof document !== 'undefined' && !!MONETIZATION.web.adsenseClient && !bridge(); },
  load() {
    if (this.loaded || !this.enabled) return;
    const W = MONETIZATION.web, s = document.createElement('script');
    s.async = true; s.crossOrigin = 'anonymous';
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(W.adsenseClient)}`;
    s.setAttribute('data-ad-client', W.adsenseClient);
    if (W.test) s.setAttribute('data-adbreak-test', 'on');
    document.head.append(s);
    window.adsbygoogle = window.adsbygoogle || [];
    window.adBreak = window.adConfig = function adPlacement(o) { window.adsbygoogle.push(o); };
    window.adConfig({ preloadAdBreaks: 'on', sound: 'on' });
    this.loaded = true;
  },
  banner(show) {
    if (!this.enabled || !MONETIZATION.web.bannerSlot) return;
    this.load();
    let box = document.getElementById('sd-ad-banner');
    if (!box && show) {
      box = document.createElement('div'); box.id = 'sd-ad-banner'; box.className = 'sd-ad-banner';
      const ins = document.createElement('ins');
      ins.className = 'adsbygoogle'; ins.style.display = 'block';
      ins.setAttribute('data-ad-client', MONETIZATION.web.adsenseClient); ins.setAttribute('data-ad-slot', MONETIZATION.web.bannerSlot);
      ins.setAttribute('data-ad-format', 'horizontal'); ins.setAttribute('data-full-width-responsive', 'true');
      if (MONETIZATION.web.test) ins.setAttribute('data-adtest', 'on');
      box.append(ins); document.body.append(box);
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (err) { console.info('[ads] banner', err); }
    }
    if (box) box.hidden = !show;
  },
  ready() { return this.enabled; },
  rewarded() {
    if (!this.enabled) return Promise.resolve(false);
    this.load();
    return new Promise((resolve) => {
      let earned = false, done = false;
      const finish = () => { if (!done) { done = true; resolve(earned); } };
      window.adBreak({
        type: 'reward', name: 'gold',
        beforeReward: (showAdFn) => showAdFn(), // the player already chose to watch
        adViewed: () => { earned = true; },
        adDismissed: () => { earned = false; },
        adBreakDone: finish,
      });
      setTimeout(finish, 90000);
    });
  },
};
