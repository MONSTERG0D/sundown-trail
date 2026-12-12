import * as THREE from 'three';
import { System } from '../core/System.js';
import { ITEMS } from '../data/items.js';
import { EVENTS } from '../core/Events.js';
import { docketLine } from '../data/jury.js';
import { propPiece } from '../world/PropKit.js';
import { storyNews } from '../missions/missions/stories.js';

/** Part 23c: what Ida Pell says when she brings the sundae (the man in the red coat is a nod, not a cameo). */
const SUNDAE_LINES = [
  ['Ida Pell', 'One strawberry sundae. A drifter in a long red coat ate six of these last spring and told me to put them on his tab. I am still waiting.'],
  ['Ida Pell', "Strawberries came up on the morning train, packed in ice. Don't tell the other guests; there were only the four boxes."],
  ['Ida Pell', 'That red-coat fellow wired from Fort Granger. Asked if we still make these. Not one word about his tab.'],
];
/** A sundae when the prop kit isn't loaded. */
function fallbackSundae() {
  const grp = new THREE.Group(), glass = new THREE.MeshStandardMaterial({ color: 0xdcebf2, roughness: 0.06, transparent: true, opacity: 0.35, depthWrite: false });
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.012, 0.08, 16), glass); cup.position.y = 0.11; grp.add(cup);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.045, 0.07, 12), glass); stem.position.y = 0.035; grp.add(stem);
  const ice = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), new THREE.MeshStandardMaterial({ color: 0xf4e8d2, roughness: 0.85 })); ice.position.y = 0.17; grp.add(ice);
  const berry = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), new THREE.MeshStandardMaterial({ color: 0xb8142c, roughness: 0.3 })); berry.position.y = 0.22; grp.add(berry);
  return grp;
}

const JURY_NEWS = { // Part 23b: the Courier on the Calloway verdict
  acquitted: ['CALLOWAY BOY WALKS FREE', 'After a long afternoon and a longer storm, twelve men of Copperbell found Jeremiah Calloway not guilty of the murder of Obadiah Snell. The county attorney declined to comment. The real killer, if there is one, has not been named.'],
  hung: ['MISTRIAL IN SNELL MURDER', 'The jury in the Calloway case could not agree. Judge Bray has set the matter over to the spring term. The defendant remains in the county jail.'],
  guilty: ['CALLOWAY HANGED', 'Jeremiah Calloway, 19, of the Flats, was hanged at sunrise on Friday for the murder of Obadiah Snell. His mother was not permitted to watch. The jury deliberated less than an hour.'],
};

/**
 * Things to do inside buildings (Part 21). Interiors.furnish() leaves anchors ({ kind, pos, yaw }) and the town
 * turns each into an interaction; this system answers them:
 *   sit        take a seat (chairs, pews, benches); move or jump to stand
 *   search     go through drawers and shelves (once a day each); someone seeing you take from a home is theft
 *   rest       lie down in a home's bed for an hour (only when nobody's about)
 *   pray       a quiet word at the altar once a day: honor, stamina
 *   donate     a dollar in the poor box: honor
 *   bank       the Copperbell Bank: deposit, withdraw, interest by the week (bank screen)
 *   telegraph  send a wire home (to Mae, Hollis, Abel or June); an answer comes next day
 *   docket     the court docket on the courthouse wall: who's to be tried and when
 *   newspaper  the Copperbell Courier: headlines made from what's happened lately (newspaper screen)
 *   show       tonight's show at the opera house (evenings): two hours pass, the act is described
 *   register   the undertaker's register of the dead
 *   lesson     help with the lesson at the schoolhouse once a day: honor
 *   portrait   sit for a portrait at the photographer's: photo mode in sepia, framed
 * API: label(kind, ctx), run(kind, ctx), account (bank balance), stats
 */
export const TUNING = {
  searchPerDay: 1, prayHonor: 1, donate: 1, donateHonor: 2, lessonHonor: 1, theftHonor: -2,
  showPrice: 0.5, showHours: 2, showFrom: 18, showTo: 23, paperPrice: 0.05, wirePrice: 0.25, portraitPrice: 1,
  sundaePrice: 0.35, sundaeSeconds: 7, sundae: { health: 8, stamina: 25, focus: 15 }, // Part 23c: the Ashwater Hotel's strawberry sundae
  bankInterestPerWeek: 0.01, restHours: 1,
};
const LOOT = { // what a search can turn up, by what you search
  drawers: [['coins', 0.45, 0.25, 1.5], ['canned_beans', 0.2], ['pocket_watch', 0.06], ['silver_locket', 0.05], ['tin_harmonica', 0.06], ['coffee', 0.1]],
  shelf: [['canned_peaches', 0.2], ['oatmeal', 0.2], ['cornbread', 0.2], ['coins', 0.2, 0.05, 0.4], ['chewing_tobacco', 0.1]],
};
const ACTS = [
  ['THE OLD SOFT SHOE', 'A troupe from St. Louis tap and twirl; a ventriloquist with a dummy in a stovepipe hat brings the house down.'],
  ['HAMLET, ABRIDGED', 'Hamlet in forty minutes. Yorick gets a laugh he never had in life. The Dane dies to whoops and stamping.'],
  ['MADAME LUCETTE SINGS', 'A soprano from New Orleans; the lamps tremble on the high notes and half the miners weep into their hats.'],
  ['THE ELECTRIC MARVEL', 'A professor makes sparks crawl over a brass globe and a volunteer\'s hair stand on end. The front row ducks.'],
  ['TWELVE GOOD MEN', 'A courtroom drama: one juror holds out against eleven. By the curtain the room is arguing about it in the aisles.'],
];
const WIRES = { mae: 'Mae Dorsey (the ranch)', hollis: 'Hollis Grant', abel: 'Abel Hutchins', june: 'June Whitfield' };
const REPLIES = {
  mae: ['MAE: ALL WELL AT RANCH STOP CHICKENS LAYING STOP COME HOME FOR SUPPER STOP', 'MAE: ROOF HOLDING STOP DONT GET SHOT STOP'],
  hollis: ['HOLLIS: RECEIVED STOP KEEP YOUR HEAD DOWN SON STOP', 'HOLLIS: CATTLE SOLD GOOD PRICE STOP DRINKS ON ME STOP'],
  abel: ['ABEL: MARE FOALED STOP A FILLY STOP NAMED HER TROUBLE STOP', 'ABEL: FENCE MENDED STOP NO THANKS TO YOU STOP'],
  june: ['JUNE: YOUR WIRE MADE MY DAY STOP SAVE ME A DANCE STOP', 'JUNE: TELEGRAPH OFFICE QUIET WITHOUT YOU STOP COME BY STOP'],
};

export default class Activities extends System {
  constructor(game) {
    super(game);
    this.account = 0; this.lastInterestDay = null; this.used = {}; this.wires = []; this.stats = { sits: 0, searches: 0, prayers: 0, shows: 0, papers: 0, sundaes: 0 };
    this.sitting = null;
  }
  async init() {
    this._screens(); this.game.debug?.addTuning('Activities', TUNING);
    this.dead = []; // for the undertaker's register
    this.game.events.on(EVENTS.NPC_DIED, (e) => { const n = e?.npc || e; this.dead.push({ name: n?.name || n?.def?.name || 'Unknown man', cause: e?.killer === this.game.player ? 'shot dead' : e?.killer ? 'killed' : 'passed', day: Math.floor(this._day()) }); if (this.dead.length > 60) this.dead.shift(); });
  }

  // ---------------------------------------------------------------- API
  /** The prompt for an activity (empty hides it). */
  label(kind, ctx = {}) {
    const day = this._day();
    switch (kind) {
      case 'sit': return this.sitting ? '' : 'Sit down';
      case 'search': return this._usedToday(`search:${ctx.building}:${ctx.what}`) ? '' : `Search the ${ctx.what || 'drawers'}`;
      case 'rest': return 'Lie down a while';
      case 'pray': return this._usedToday('pray') ? 'Sit a moment' : 'Pray';
      case 'donate': return `Leave $${TUNING.donate.toFixed(2)} in the poor box`;
      case 'bank': return 'Bank: deposit or withdraw';
      case 'telegraph': return `Send a telegram ($${TUNING.wirePrice.toFixed(2)})`;
      case 'docket': return 'Read the court docket';
      case 'newspaper': return `Buy the Copperbell Courier ($${TUNING.paperPrice.toFixed(2)})`;
      case 'show': return this._showTime() ? `Watch tonight's show ($${TUNING.showPrice.toFixed(2)})` : 'The stage (shows from 6 in the evening)';
      case 'register': return 'Read the register of the dead';
      case 'lesson': return this._usedToday('lesson') ? '' : 'Help with the lesson';
      case 'portrait': return `Sit for a portrait ($${TUNING.portraitPrice.toFixed(2)})`;
      case 'sundae': return this.sundaeOn ? '' : `Order a strawberry sundae ($${TUNING.sundaePrice.toFixed(2)})`;
      default: void day; return '';
    }
  }
  /** Does it. @returns {boolean} */
  run(kind, ctx = {}) {
    const g = this.game, ui = g.ui, wallet = g.sys('wallet'), honor = g.get('honor');
    const pay = (amt, why) => { if (wallet.spend(amt, why)) return true; ui.notify("You can't afford that."); return false; };
    switch (kind) {
      case 'sit': return this.sit(ctx);
      case 'search': return this.search(ctx);
      case 'rest': {
        if (this._watched(ctx.pos, 9)) { ui.notify('Not with folks about. It\'s their bed.'); return false; }
        g.get('ranch')?.sleep ? this._passHours(TUNING.restHours, 'You lie down a spell. Nobody minds.') : ui.notify('You rest a moment.');
        return true;
      }
      case 'pray': {
        this.sit(ctx);
        if (this._use('pray')) { honor?.change?.(TUNING.prayHonor, 'prayed'); g.player.stamina = 100; ui.notify('A quiet word. You feel steadier.', { duration: 3 }); this.stats.prayers++; }
        return true;
      }
      case 'donate': if (!pay(TUNING.donate, 'donation')) return false; honor?.change?.(TUNING.donateHonor, 'gave to the poor box'); ui.notify('The coin rings in the box.'); return true;
      case 'bank': ui.openScreen('bank'); return true;
      case 'telegraph': ui.openScreen('telegraph'); return true;
      case 'docket': ui.openScreen('docket'); return true;
      case 'newspaper': if (!pay(TUNING.paperPrice, 'newspaper')) return false; this.stats.papers++; ui.openScreen('newspaper'); return true;
      case 'show': return this.show();
      case 'register': ui.openScreen('register'); return true;
      case 'lesson': {
        if (!this._use('lesson')) return false;
        this._passHours(1, 'You help the little ones with their sums. The teacher thanks you.'); honor?.change?.(TUNING.lessonHonor, 'helped at the school');
        return true;
      }
      case 'portrait': return this.portrait(ctx);
      case 'sundae': return this.sundae(ctx);
      default: return false;
    }
  }
  /** Takes a seat at ctx.pos facing ctx.yaw; moving or jumping stands up. */
  sit(ctx) {
    const pl = this.game.player; if (!pl?.human || pl.state !== 'onFoot') return false;
    pl.teleport?.(ctx.pos.x, ctx.pos.z, ctx.exactY ? ctx.pos.y : null); if (ctx.yaw != null) pl.yaw = ctx.yaw;
    pl.busy = true; pl.velocity?.set(0, 0, 0);
    pl.human.setState('sit', { ground: false });
    // Part 23b: hold = a mission keeps Eli in his chair (a jury box) until it stands him up itself
    this.sitting = { since: this.game.now, hold: !!ctx.hold, pos: ctx.pos.clone ? ctx.pos.clone() : new THREE.Vector3(ctx.pos.x, ctx.pos.y, ctx.pos.z) };
    this.stats.sits++;
    return true;
  }
  stand() { const pl = this.game.player; if (!this.sitting) return; this.sitting = null; pl.busy = false; pl.human?.setState('idle', { fade: 0.3 }); }
  /** Goes through a container once a day; taking from a home where someone can see is theft. */
  search(ctx) {
    const g = this.game, key = `search:${ctx.building}:${ctx.what}`;
    if (!this._use(key)) { g.ui.notify('Already been through it.'); return false; }
    g.player.playAction?.('cook', { seconds: 1.6 });
    const found = [], R = Math.random;
    for (const [id, p, lo, hi] of LOOT[ctx.what] || LOOT.drawers) {
      if (R() > p) continue;
      if (id === 'coins') { const amt = Math.round((lo + R() * (hi - lo)) * 100) / 100; g.sys('wallet').add(amt, 'searched'); found.push(`$${amt.toFixed(2)}`); }
      else if (ITEMS[id]) { g.sys('inventory').add(id, 1); found.push(ITEMS[id].name); }
    }
    this.stats.searches++;
    g.ui.notify(found.length ? `Found: ${found.join(', ')}.` : 'Nothing worth taking.', { duration: 3 });
    if (found.length && (ctx.home || /house|home|boarding/.test(ctx.building || ''))) {
      g.get('honor')?.change?.(TUNING.theftHonor, 'stole from a home');
      g.sys('law')?.reportCrime?.('theft', g.player.position.clone());
    }
    return true;
  }
  show() {
    const g = this.game;
    if (!this._showTime()) { g.ui.notify('No show till evening. Six o\'clock curtain.'); return false; }
    if (!g.sys('wallet').spend(TUNING.showPrice, 'show')) { g.ui.notify("You can't afford a seat."); return false; }
    const act = ACTS[(this._day() + this.stats.shows) % ACTS.length];
    this.stats.shows++;
    this._passHours(TUNING.showHours, null).then(() => g.ui.openScreen('show', { act }));
    g.player.stamina = 100;
    return true;
  }
  /**
   * Part 23c (a Devil May Cry nod): a strawberry sundae at the hotel's table for two. Eli sits, it comes in a footed
   * glass (the Blender prop kit), he eats it, and it puts back stamina and Focus. Ida Pell remembers another customer.
   */
  sundae(ctx) {
    const g = this.game, T = TUNING;
    if (this.sundaeOn || g.player.state !== 'onFoot') return false;
    if (!g.sys('wallet').spend(T.sundaePrice, 'sundae')) { g.ui.notify("You can't afford that."); return false; }
    if (!this.sit(ctx)) return false;
    this.sundaeOn = true;
    const yaw = ctx.yaw ?? g.player.yaw, f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const glass = propPiece('sundae') || fallbackSundae();
    glass.position.copy(ctx.pos).addScaledVector(f, 0.5); glass.position.y = ctx.pos.y + 0.775; glass.rotation.y = yaw;
    g.scene.add(glass);
    const line = SUNDAE_LINES[this.stats.sundaes++ % SUNDAE_LINES.length];
    g.ui.subtitle?.(line[0], line[1], 5);
    g.audio?.play?.('eat', { volume: 0.6, delay: 1.5 });
    setTimeout(() => {
      g.get('survival')?._apply?.({ cores: T.sundae }); g.player.stamina = Math.min(100, (g.player.stamina ?? 0) + 40);
      g.player.human?.setExpression?.('smile', 0.8, 3);
      const social = g.get('social'); if (social?.eliSay) social.eliSay(this.stats.sundaes === 1 ? 'Now that is the stuff.' : 'Still the stuff.');
    }, 3200);
    setTimeout(() => { glass.removeFromParent(); this.sundaeOn = false; this.stand(); }, T.sundaeSeconds * 1000);
    return true;
  }
  portrait() {
    const g = this.game, photo = g.get('photo');
    if (!g.sys('wallet').spend(TUNING.portraitPrice, 'portrait')) { g.ui.notify("You can't afford that."); return false; }
    if (photo?.open) { photo.open(); photo.setFilter?.('sepia'); g.ui.notify('Hold still... The photographer counts to ten. Frame your shot.', { duration: 4 }); }
    else g.ui.notify('Flash! A portrait for the mantel.');
    return true;
  }

  update() {
    // stand up when the player moves away from the seat
    if (this.sitting && !this.sitting.hold && !this.game.get('dialogue')?.active) { const inp = this.game.input; if (inp.pressed?.('jump') || Math.hypot(inp.move?.x || 0, inp.move?.y || 0) > 0.5) this.stand(); } // Part 23: not mid-conversation (a supper)
    // bank interest each week
    const day = Math.floor(this._day());
    if (this.lastInterestDay == null) this.lastInterestDay = day;
    if (day - this.lastInterestDay >= 7) { const weeks = Math.floor((day - this.lastInterestDay) / 7); this.account = Math.round(this.account * (1 + TUNING.bankInterestPerWeek) ** weeks * 100) / 100; this.lastInterestDay += weeks * 7; }
    // telegram answers arrive next morning
    for (const w of this.wires) if (!w.read && day > w.day) { w.read = true; this.game.ui.notify(`Telegram for Mr. Rourke: ${w.reply}`, { duration: 8 }); }
  }
  serialize() { return { account: this.account, lastInterestDay: this.lastInterestDay, used: this.used, wires: this.wires.slice(-12), stats: this.stats, dead: (this.dead || []).slice(-30) }; }
  deserialize(d) {
    if (!d) return;
    this.account = d.account || 0; this.lastInterestDay = d.lastInterestDay ?? null; this.used = d.used || {}; this.wires = d.wires || [];
    this.stats = { ...this.stats, ...(d.stats || {}) }; this.dead = d.dead || [];
  }

  // ---------------------------------------------------------------- helpers
  _day() { const s = this.game.sys('sky'); return (s?.day ?? 1) + (s?.timeOfDay ?? 12) / 24; }
  _usedToday(key) { return this.used[key] === Math.floor(this._day()); }
  _use(key) { if (this._usedToday(key)) return false; this.used[key] = Math.floor(this._day()); return true; }
  _showTime() { const h = this.game.sys('sky')?.timeOfDay ?? 12; return h >= TUNING.showFrom && h < TUNING.showTo; }
  _watched(pos, r) { const npcs = this.game.get('npcs'); for (const n of npcs?.list || []) if (!n.dead && n.position?.distanceTo(pos) < r) return true; return false; }
  async _passHours(h, text) {
    const g = this.game, sky = g.sys('sky');
    await g.ui.fade?.(true, 0.6);
    let t = (sky.timeOfDay ?? 12) + h; if (t >= 24) { t -= 24; sky.day = (sky.day || 1) + 1; }
    sky.setTime?.(t);
    await g.ui.fade?.(false, 0.6);
    if (text) g.ui.notify(text, { duration: 3 });
  }
  /** The Courier's front page from what has happened lately. */
  headlines() {
    const g = this.game, law = g.sys('law'), out = [], w = g.sys('weather');
    const bounties = Object.entries(law?.bounties || {}).filter(([, v]) => v > 0);
    if (bounties.length) out.push(['OUTLAW AT LARGE', `A reward of $${bounties.reduce((a, [, v]) => a + v, 0).toFixed(2)} stands for a man answering Mr. Rourke's description. The sheriff urges calm.`]);
    const m = g.get('missions'), done = m?.done?.size ?? 0; // Part 25g: missions.done is a Set (this was always 0)
    if (done) out.push(['RANCHER LENDS A HAND', `Folks say the Rourke boy has seen ${done} hard job${done > 1 ? 's' : ''} through this season. Opinions differ on his methods.`]);
    const jury = JURY_NEWS[m?.flags?.jury_outcome]; if (jury) out.push(jury); // Part 23b
    out.push(...storyNews(m?.flags || {})); // Part 25g: the story threads make the paper
    const rain = g.get('longrain'), open = rain ? rain.sites.filter((x) => !rain.open[x.id]).map((x) => x.name) : []; // Part 23d
    if (rain?.phase === 'warning') out.unshift(['RIVER RISING', 'The wire from Greywind reports the river over its banks in the hills and more rain behind it. Kettle & Sons has laid in sandbags. Ranchers are advised to see to their doors.']);
    else if (rain?.phase === 'rain') out.unshift(['THE LONG RAIN', `Water over ${open.join(', ') || 'the low roads'}. The Saltmesa stage is held at the ford. Stay off the roads after dark.`]);
    else if (rain?.phase === 'after' && open.length) out.unshift(['ROADS OUT', `${open.length} road${open.length > 1 ? 's' : ''} still washed out (${open.join(', ')}). The county pays $${5} to any man who mends one; lumber is left at each.`]);
    out.push(['WEATHER', `${w?.state ? `Expect ${String(w.state).toLowerCase()}.` : 'Fair to middling.'} The almanac promises rain by the new moon; the almanac has been wrong before.`]);
    out.push(['IRONHORN JUNCTION BOOMS', 'The railroad brings a new engine works and two more trains a day. Land office reports record claims.']);
    out.push(['OPERA HOUSE', `Tonight: ${ACTS[this._day() % ACTS.length | 0][0]}. Curtain at six. Gentlemen will remove their hats.`]);
    out.push(['PRICES', `Beef $${(3 + (Math.floor(this._day()) % 5) * 0.25).toFixed(2)} a hundredweight at the railhead. Coffee dear. Whiskey dearer.`]);
    return out;
  }

  _screens() {
    const g = this.game, ui = g.ui, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const panel = (title, sub) => { const w = el('div', 'sd-panel sd-shop sd-ranch'); const h = el('div', 'sd-shop-head'); h.append(el('h2', 'sd-title', title)); if (sub) h.append(el('small', null, sub)); w.append(h); return w; };
    const reopen = (n) => { ui.closeScreen(); ui.openScreen(n); };
    ui.registerScreen('bank', { build: () => {
      const wallet = g.sys('wallet'), w = panel('Copperbell Bank', `Your account: $${this.account.toFixed(2)} · in your pocket: $${wallet.money.toFixed(2)} · ${(TUNING.bankInterestPerWeek * 100).toFixed(0)}% a week on deposits`), m = el('nav', 'sd-menu');
      for (const amt of [1, 5, 20, 100]) m.append(ui.button(`Deposit $${amt}`, () => { if (wallet.spend(amt, 'deposit')) { this.account = Math.round((this.account + amt) * 100) / 100; reopen('bank'); } else ui.notify('Not that much on you.'); }, { disabled: wallet.money < amt }));
      for (const amt of [1, 5, 20, 100]) m.append(ui.button(`Withdraw $${amt}`, () => { if (this.account >= amt) { this.account = Math.round((this.account - amt) * 100) / 100; wallet.add(amt, 'withdrawal'); reopen('bank'); } }, { disabled: this.account < amt }));
      m.append(ui.button('Leave', () => ui.closeScreen(), { primary: true })); w.append(m); return w;
    } });
    ui.registerScreen('telegraph', { build: () => {
      const w = panel('Western Union', `A wire costs $${TUNING.wirePrice.toFixed(2)}. Answers come by morning.`), m = el('nav', 'sd-menu');
      for (const [id, name] of Object.entries(WIRES)) m.append(ui.button(`Wire ${name}`, () => {
        if (!g.sys('wallet').spend(TUNING.wirePrice, 'telegram')) { ui.notify("You can't afford that."); return; }
        const r = REPLIES[id][(this.wires.length + id.length) % REPLIES[id].length];
        this.wires.push({ to: id, day: Math.floor(this._day()), reply: r, read: false }); ui.closeScreen(); ui.notify('The operator taps it out. STOP.');
      }));
      m.append(ui.button('Leave', () => ui.closeScreen(), { primary: true })); w.append(m); return w;
    } });
    ui.registerScreen('docket', { build: () => {
      const w = panel('Court docket', 'Ashwater County Circuit Court · Judge presiding'), list = el('div', 'sd-shop-list');
      const cases = [['The County v. Rawlins', 'cattle rustling · jury trial · Monday'], docketLine(g.get('missions')?.flags?.jury_outcome) || ['The County v. a youth of the Flats', 'murder · twelve men to decide · Wednesday'], ['Pell v. Kettle', 'a disputed debt · Friday'], ['In re: the estate of Old Hen', 'probate · when the will turns up']]; // Part 23b: the Calloway case once it's tried
      for (const [c, d] of cases) { const r = el('div', 'sd-shop-row'); r.append(el('span'), el('div', null, c), el('small', null, d)); list.append(r); }
      list.append(el('p', 'sd-hint', 'Jurors are drawn from the townsfolk. Upstanding men may be called.'));
      w.append(list, ui.button('Close', () => ui.closeScreen(), { primary: true })); return w;
    } });
    ui.registerScreen('newspaper', { build: () => {
      const w = panel('The Copperbell Courier', `Price five cents · day ${Math.floor(this._day())}`), list = el('div', 'sd-shop-list');
      for (const [h, t] of this.headlines()) { list.append(el('div', 'sd-shop-cat', h)); list.append(el('p', null, t)); }
      w.append(list, ui.button('Fold it up', () => ui.closeScreen(), { primary: true })); return w;
    } });
    ui.registerScreen('show', { build: (u, data) => {
      const [title, text] = data?.act || ACTS[0], w = panel(`Tonight: ${title}`, 'The Copperbell Opera House'), p = el('p', null, text);
      w.append(p, el('p', 'sd-hint', 'Two hours pass. You leave with your spirits up.'), ui.button('Applaud', () => ui.closeScreen(), { primary: true })); return w;
    } });
    ui.registerScreen('register', { build: () => {
      const dead = (this.dead || []).slice(-12), w = panel('Register of the dead', 'Ezekiel Hollow, Undertaker · "We bury all, and ask no questions"'), list = el('div', 'sd-shop-list');
      if (!dead.length) list.append(el('p', 'sd-hint', 'A quiet season. The pages are mostly old names.'));
      for (const d of dead) { const r = el('div', 'sd-shop-row'); r.append(el('span'), el('div', null, d.name || 'Unknown man'), el('small', null, d.cause || '')); list.append(r); }
      list.append(el('p', 'sd-hint', `${(this.dead || []).length} buried at the county's expense this season.`));
      w.append(list, ui.button('Close the book', () => ui.closeScreen(), { primary: true })); return w;
    } });
  }
}
export { Activities };
