/**
 * Part 25f: gold, gold packs and ads. Everything a publisher changes before release is here (and, for the Android
 * app, in android/app/src/main/res/values/monetization.xml). See README › "Gold, the store and ads".
 *
 * Gold packs are consumable one-time products in Google Play (Play Console › Monetize › Products › In-app products):
 * create one per entry below with the same product ID and set its price there; the game shows Play's price string.
 * Gold packs exist only in the Android app (Google Play Billing). The website earns from ads and in-game gold only.
 */
export const MONETIZATION = Object.freeze({
  goldPacks: Object.freeze([
    { id: 'gold_120', gold: 120, bonus: 0, name: 'A pouch of gold' },
    { id: 'gold_650', gold: 600, bonus: 50, name: 'A saddlebag of gold' },
    { id: 'gold_1400', gold: 1200, bonus: 200, name: 'A strongbox of gold' },
    { id: 'gold_3600', gold: 3000, bonus: 600, name: 'A bank vault of gold' },
  ]),
  /** Watching a rewarded ad (the player always chooses to). */
  rewarded: Object.freeze({ gold: 15, cooldownMinutes: 4, perDay: 12 }),
  /** Daily gold for coming back, day 1 to day 7 of a streak (the streak resets if a day is missed). */
  daily: Object.freeze([10, 12, 14, 16, 18, 20, 40]),
  /** Gold earned in play, on top of the dollars. A place pays the first time this device ever finds it; a three-star
   *  (perfect) pelt pays up to perfectPeltPerDay times a day, so hunting can't be farmed for gold. */
  earn: Object.freeze({ mission: 20, side: 12, job: 6, encounter: 4, perfectPelt: 3, perfectPeltPerDay: 10, firstVisit: 10 }), // mission: main story and story threads
  /** Website ads (AdSense). Empty client = no ads on the web. `test` marks every request as a test (no earnings). */
  web: Object.freeze({ adsenseClient: '', bannerSlot: '', test: true }),
  /** The banner only ever shows on the title screen, never in play. */
  bannerOnTitle: true,
});
