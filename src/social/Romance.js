import * as THREE from 'three';
import System from '../core/System.js';
import { EVENTS } from '../core/Events.js';
import { ITEMS } from '../data/items.js';
import { WORLD } from '../data/world.js';
import { LAYOUT } from '../ranch/RanchBuilder.js';
import { SUITORS, DATES, VOWS, STAGES, GIVEABLE, GIFT_AFFECTION, giftReaction, stageFor, stageIndex } from '../data/romance.js';

/**
 * The 'romance' system (Part 23): Eli can court June Whitfield (on the ranch once she's joined) or Marshal Ruth
 * Okafor (about Copperbell once the payroll business has brought her to town). One at a time.
 *  - Talk once a day: something on her mind, three ways to answer.
 *  - A gift once a day: flowers, chocolates, poems, a ribbon, scent (Kettle & Sons), a locket, a watch, coffee…
 *    each has things she loves, likes and can't abide.
 *  - An evening out once a day: supper at the hotel, a show at the opera house, the lake at sundown, the stars from
 *    the ranch lookout. The first evening out makes it courting; a kiss at the end of one makes you sweethearts.
 *  - A gold ring, enough affection and the question; then the wedding at the Copperbell church, the ranch folk in
 *    the pews. She comes home with you: to the house you built, if you built one.
 *  - Married: June's friends on the wire send a little money now and then; Ruth squares a small bounty now and then.
 * Talk to June through her own conversation ("Just us"); to Ruth by walking up to her (courthouse porch by day,
 * the hotel of an evening). API: open(id) · affection(id) · stage(id) · stageName(id) · partner · spouse.
 */
export const TUNING = {
  okaforAfter: 'payroll', jealousCap: 30, proposeAt: 80, kissAt: 50, escortBonus: 8, repeatTalk: 0.5,
  perkEvery: 3, juneWire: [8, 16], pardonEvery: 7, pardonMax: 60, dateHours: 2, okaforHours: [8, 21], enabled: true,
};
const BUSY = ['payroll', 'sundown', 'jury']; // missions that bring their own Ruth (or need her elsewhere)
const COMPANION_LOOK = { mae: ['Mae Dorsey', 'ranchwoman', 'mae-dorsey'], hollis: ['Hollis Grant', 'gentleman', 'hollis-grant'], june: ['June Whitfield', 'townswoman', 'june-whitfield'], abel: ['Abel Hutchins', 'rancher', 'abel-hutchins'] };
const day = (g) => Math.floor(g.sys('sky')?.day || 1);
const pick = (a, k) => a[Math.abs(k | 0) % a.length];
const xz = (v) => [v.x, v.z];
const blank = () => ({ affection: 0, dated: false, kissed: false, ring: false, wed: false, met: false, talkDay: 0, giftDay: 0, dateDay: 0, heard: [], jealous: false });

export default class Romance extends System {
  constructor(game) {
    super(game);
    this.state = { june: blank(), okafor: blank() }; this.spouse = null; this.perkDay = 0;
    this.okafor = null; this._t = 0; this._pending = null; this.stats = { dates: 0, gifts: 0, talks: 0 };
  }

  async init() {
    const g = this.game;
    g.events.on(EVENTS.GAME_START, ({ newGame } = {}) => { if (newGame) this._reset(); });
    g.events.on(EVENTS.MISSION_STARTED, () => this._okaforPresence());
    g.events.on(EVENTS.MISSION_COMPLETED, () => this._okaforPresence());
    // June's own conversation gets a way in
    const t = g.get('dialogue')?.get?.('companion_june');
    if (t?.nodes?.hi?.choices && !t.nodes.hi.choices.some((c) => c.romance)) {
      t.nodes.hi.choices.splice(t.nodes.hi.choices.length - 1, 0, {
        romance: true, text: () => (this.spouse === 'june' ? 'Come here, Mrs. Rourke.' : 'Have you got a minute, June? Just us.'), next: null,
        action: () => setTimeout(() => this.open('june'), 350),
      });
    }
    g.debug?.addTuning?.('Romance', TUNING);
  }

  // ---------------------------------------------------------------- state
  affection(id) { return this.state[id]?.affection ?? 0; }
  stage(id) { const s = this.state[id]; return s ? stageFor(s.affection, s) : 'stranger'; }
  stageName(id) { return STAGES[stageIndex(this.stage(id))]?.name || ''; }
  /** Who Eli is courting (or married to): the one past friendship. */
  get partner() { return this.spouse || Object.keys(SUITORS).find((k) => stageIndex(this.stage(k)) >= stageIndex('courting')) || null; }
  available(id) {
    const g = this.game, m = g.get('missions');
    if (id === 'june') return !!g.get('companions')?.has?.('june');
    if (id === 'okafor') {
      if (this.spouse === 'okafor') return true;
      if (!m?.done?.has?.(TUNING.okaforAfter)) return false;
      return !(m.flags?.ending && m.flags.ending !== 'honest'); // a federal marshal doesn't court an outlaw
    }
    return false;
  }
  _add(id, n, why = '') {
    const s = this.state[id], before = this.stage(id);
    s.affection = Math.max(0, Math.min(100, s.affection + n));
    this._check(id, before);
    if (why) this.game.events.emit('romance:affection', { id, amount: n, why });
  }
  /** After anything that can move a stage: one at a time (courting one cools the other), and say so. */
  _check(id, before) {
    const other = id === 'june' ? 'okafor' : 'june', o = this.state[other], after = this.stage(id);
    if (stageIndex(after) >= stageIndex('courting') && o.affection > TUNING.jealousCap && !o.wed) { o.affection = TUNING.jealousCap; o.jealous = true; }
    if (after !== before) {
      this.game.ui.notify(`${SUITORS[id].name} — ${this.stageName(id)}`, { duration: 3.5 });
      this.game.events.emit('romance:stage', { id, stage: after });
    }
  }

  // ---------------------------------------------------------------- where she is
  npc(id) { return id === 'june' ? this.game.get('companions')?.npcs?.get?.('june') || null : this.okafor; }
  _town() { return this.game.get('towns')?.towns?.get('copperbell') || null; }
  _building(id) { return this._town()?.buildings?.find((b) => b.id === id) || null; }
  /** Ruth by day on the courthouse porch, evenings in the hotel; at home once you're married. */
  _okaforPresence() {
    const g = this.game, npcs = g.get('npcs'); if (!npcs || g.state !== 'playing' || this._busy) return;
    const busy = BUSY.includes(g.get('missions')?.active?.id);
    if (!this.available('okafor') || busy) { if (this.okafor) this._dropOkafor(); return; }
    const s = this.state.okafor;
    if (!s.met) { s.met = true; if (g.get('missions')?.flags?.payroll === 'escort') s.affection = Math.max(s.affection, TUNING.escortBonus); }
    const n = this.okafor;
    if (n && npcs.list.includes(n) && !n.dead) { this._bunk(n); return; }
    if (n) this._dropOkafor();
    const sched = this._okaforSchedule(); if (!sched.length) return;
    const h = g.sys('sky')?.timeOfDay ?? 12, slot = slotAt(sched, h) || sched[0];
    const o = npcs.spawn({ id: 'romance:okafor', name: 'Marshal Ruth Okafor', role: 'marshal', seed: SUITORS.okafor.seed, faction: 'law', persistent: true, wander: false,
      position: { x: slot.at[0] + 0.3, z: slot.at[1] + 0.3 }, home: slot.at, schedule: sched, weapon: ['revolver', 'repeater'], aggression: 0.6, health: 220, canSurrender: false });
    if (!o) return;
    this.okafor = o;
    o._talk = g.interact.register({ object: o.object3d, radius: 2.2, priority: 0.35,
      label: () => (this.spouse === 'okafor' ? 'Talk to Ruth' : stageIndex(this.stage('okafor')) >= stageIndex('courting') ? 'Talk to Ruth' : 'Talk to Marshal Okafor'),
      condition: () => g.player.state === 'onFoot' && !o.dead && !o._away && o.object3d.visible && !g.get('missions')?.active && !g.get('dialogue')?.active,
      onInteract: () => this.open('okafor') });
  }
  /** A schedule slot marked bunk means she's indoors (asleep): hidden once she gets there. */
  _bunk(n) {
    const slot = slotAt(n.def.schedule || [], this.game.sys('sky')?.timeOfDay ?? 12);
    const hide = (!!slot?.bunk && n.arrived && n.brain?.state === 'schedule') || !!n._away;
    if (n.object3d.visible === hide) n.object3d.visible = !hide;
  }
  _dropOkafor() { const n = this.okafor; this.okafor = null; if (!n) return; if (n._talk) this.game.interact.unregister(n._talk); this.game.get('npcs')?.despawn(n); }
  _okaforSchedule() {
    if (this.spouse === 'okafor') {
      const H = this._home();
      if (H) return [{ from: 7, to: 18, at: H.day, anim: null }, { from: 18, to: 22, at: H.evening, anim: 'sit', yaw: H.eveningYaw }, { from: 22, to: 7, at: H.bed, anim: null, bunk: true }];
    }
    const ch = this._building('courthouse'), ho = this._building('hotel'); if (!ch) return [];
    const porch = [ch.front.x + Math.sin(ch.spec.yaw) * 3, ch.front.z + Math.cos(ch.spec.yaw) * 3];
    const seat = ho?.anchors?.seats?.[1], hotel = seat ? [seat.pos.x, seat.pos.z] : porch, inside = ho?.anchors?.extra?.bed ? xz(ho.anchors.extra.bed) : hotel;
    const [a, b] = TUNING.okaforHours;
    return [{ from: a, to: 12, at: porch, anim: null }, { from: 12, to: 13, at: hotel, anim: 'sit', yaw: seat?.yaw }, { from: 13, to: 18, at: porch, anim: null },
      { from: 18, to: b, at: hotel, anim: 'sit', yaw: seat?.yaw }, { from: b, to: a, at: inside, anim: null, bunk: true }];
  }
  /** The home a wife comes to: the house you built on a plot (its table and bed), else the ranch house. */
  _home() {
    const H = this.game.get('homestead'), R = this.game.get('ranch');
    const p = H?.plots?.find?.((q) => q.state === 'done' && q.built?.anchors?.seats?.length >= 2);
    if (p) {
      const a = p.built.anchors, L = p.built.info.local, I = p.built.info.inside, bed = a.activities?.find((k) => k.kind === 'rest')?.pos;
      return { day: xz(L.world(1.2, 0, I.d / 2 + 2.2)), evening: xz(a.seats[1].pos), eveningYaw: a.seats[1].yaw, bed: bed ? xz(bed) : xz(a.seats[1].pos), seat: a.seats[0] };
    }
    if (R?.center) {
      const porch = R.spot('porch') || R.center, seats = R.spot('seats'), sp = Array.isArray(seats) && seats.length ? seats[seats.length - 1] : null, door = R.spot('door') || R.center;
      return { day: xz(porch), evening: sp ? xz(sp.pos) : xz(R.spot('fire') || R.center), eveningYaw: sp?.yaw, bed: xz(door) };
    }
    return null;
  }
  /** Companions ask this for a wife's routine (June sleeps in your house once you're married and have one). */
  scheduleFor(id, base) {
    if (this.spouse !== id || id !== 'june') return null;
    const H = this.game.get('homestead')?.plots?.find?.((q) => q.state === 'done' && q.built?.anchors?.seats?.length >= 2); if (!H) return null;
    const home = this._home(), out = base().map((s) => ({ ...s }));
    for (const s of out) if (s.bunk) s.at = home.bed;
    const eve = out.find((s) => s.from >= 18 && s.from < 22 && !s.bunk); if (eve) { eve.at = home.evening; eve.anim = 'sit'; eve.yaw = home.eveningYaw; }
    return out;
  }
  _settle() {
    if (this.spouse === 'okafor') { this._dropOkafor(); this._okaforPresence(); return; }
    if (this.spouse !== 'june') return;
    const C = this.game.get('companions'), n = this.npc('june'); if (!C || !n) return;
    n.def.schedule = C._schedule('june');
    if (n.brain?.state === 'schedule') { n.brain.d.slot = undefined; n.brain.d.check = 0; }
  }

  // ---------------------------------------------------------------- talking
  /** Opens a conversation with her: talk, a gift, an evening out, the question, the wedding. */
  open(id) {
    const g = this.game, S = SUITORS[id], s = this.state[id], npc = this.npc(id), dlg = g.get('dialogue');
    if (!S || !dlg || !this.available(id) || !npc) return false;
    const today = day(g), stage = this.stage(id), idx = stageIndex(stage), wife = this.spouse === id;
    const greet = s.jealous && !this.spouse ? (id === 'june' ? "I hear you've been taking the Marshal to supper. That's your business, I suppose." : "Word is you're keeping company with the Whitfield girl. Good for you, Rourke.")
      : wife ? pick(['There you are. Supper\'s at six.', 'Hello, husband.', 'Come here, you.', 'You look tired. Sit a minute.'], today) : pick(S.greet, today + idx);
    s.jealous = false;
    // something on her mind: the first one she hasn't said yet, else an old favourite (counts for less)
    const avail = S.talks.map((t, i) => [t, i]).filter(([t]) => stageIndex(t.stage) <= idx);
    const fresh = avail.find(([, i]) => !s.heard.includes(i)), [topic, ti] = fresh || avail[today % avail.length];
    const scale = fresh ? 1 : TUNING.repeatTalk;
    const gifts = this._gifts();
    const dates = Object.entries(DATES).filter(([, d]) => idx >= stageIndex(d.minStage) && this._inHours(d.hours) && this._dateSpots(d.at));
    const other = this.partner && this.partner !== id;
    const nodes = {
      hi: { speaker: 'npc', text: greet, choices: [
        { text: 'Sit and talk a while.', condition: () => s.talkDay !== today, next: 'talk' },
        { text: 'I brought you something.', condition: () => s.giftDay !== today && gifts.length > 0, next: 'gift' },
        { text: 'Would you step out with me this evening?', condition: () => s.dateDay !== today && idx >= stageIndex('friend') && !wife && !other, next: 'date' },
        { text: "There's something I want to ask you.", condition: () => stage === 'sweetheart' && g.sys('inventory').has('gold_ring'), next: 'propose' },
        { text: "Let's find the preacher. Today.", condition: () => stage === 'engaged', next: 'wed' },
        { text: 'Just saying hello.', next: null },
      ] },
      talk: { speaker: 'npc', text: topic.line, choices: topic.choices.map(([text, n], i) => ({ text, next: `r${i}`, action: () => {
        s.talkDay = today; if (!s.heard.includes(ti)) s.heard.push(ti); this.stats.talks++;
        this._add(id, Math.round(n * scale), 'talk');
      } })) },
      ...Object.fromEntries(topic.choices.map(([, , reply], i) => [`r${i}`, { speaker: 'npc', text: reply, next: null }])),
      gift: { speaker: 'npc', text: id === 'june' ? 'For me? What is it?' : 'Oh? What have you got there?', choices: [
        ...gifts.slice(0, 4).map((it) => ({ text: `${ITEMS[it]?.name || it}.`, next: `g_${giftReaction(id, it)}`, action: () => this._give(id, it) })),
        { text: 'Never mind.', next: null }] },
      g_loved: { speaker: 'npc', text: S.gifts.loved, next: null, face: 'smile' }, g_liked: { speaker: 'npc', text: S.gifts.liked, next: null, face: 'smile' },
      g_neutral: { speaker: 'npc', text: S.gifts.neutral, next: null }, g_disliked: { speaker: 'npc', text: S.gifts.disliked, next: null, face: 'sad' },
      date: { speaker: 'npc', text: dates.length ? (id === 'june' ? 'Step out where, exactly?' : 'Depends where, Rourke.') : 'Not at this hour. Ask me of an evening.',
        choices: [...dates.map(([k, d]) => ({ text: `${d.name}${d.cost ? ` ($${d.cost})` : ''}.`, next: 'yes', condition: () => !d.cost || g.sys('wallet').money >= d.cost, action: () => { this._pending = { id, kind: k }; } })),
          { text: 'Another time.', next: null }] },
      yes: { speaker: 'npc', text: id === 'june' ? "Give me a minute to fix my hair. Go on, I'll meet you there." : "All right. I'll see you there. Don't be late.", next: null, face: 'smile' },
      propose: { speaker: 'npc', text: VOWS.proposal.line, choices: [{ text: '(Kneel.) Marry me.', next: () => (s.affection >= TUNING.proposeAt ? 'accept' : 'notyet') }, { text: '…It\'ll keep.', next: null }] },
      accept: { speaker: 'npc', text: VOWS.proposal.yes, onEnter: () => this._engage(id), next: null, face: 'smile' },
      notyet: { speaker: 'npc', text: VOWS.proposal.no, next: null },
      wed: { speaker: 'npc', text: id === 'june' ? 'Today? In these boots? …Yes. Today.' : 'Today. Good. I hate waiting.', next: null, face: 'smile', onEnter: () => { this._pending = { id, kind: 'wedding' }; } },
    };
    this._pending = null;
    return dlg.start({ id: `romance_${id}`, start: 'hi', speakerName: S.name, nodes }, {
      speaker: npc,
      onEnd: () => { const p = this._pending; this._pending = null; if (!p) return; if (p.kind === 'wedding') this._wedding(p.id); else this._date(p.id, p.kind); },
    });
  }
  _inHours([a, b]) { const h = this.game.sys('sky')?.timeOfDay ?? 12; return b > 24 ? h >= a || h < b - 24 : h >= a && h < b; }
  /** What Eli could give: gifts and keepsakes he carries (not the ring: that's for asking). */
  _gifts() { const inv = this.game.sys('inventory'); return GIVEABLE.filter((id) => inv.has?.(id)); }
  _give(id, item) {
    const g = this.game, s = this.state[id], r = giftReaction(id, item);
    if (!g.sys('inventory').remove(item, 1)) return;
    s.giftDay = day(g); this.stats.gifts++;
    this._add(id, GIFT_AFFECTION[r], `gift:${item}`);
  }
  /** Hours pass (over midnight too). */
  _pass(hours) { const sky = this.game.sys('sky'); if (!sky) return; let t = (sky.timeOfDay ?? 12) + hours; while (t >= 24) { t -= 24; sky.day = (sky.day || 1) + 1; } sky.setTime(t); }

  // ---------------------------------------------------------------- an evening out
  /** Where an evening happens: Eli's place (a) and hers (b), with the way each faces. */
  _dateSpots(at) {
    const g = this.game;
    if (at === 'hotel') { // the table for two in the lobby
      const s = this._building('hotel')?.anchors?.seats; if (!s || s.length < 2) return null;
      return { a: s[0], b: s[1], sit: true };
    }
    if (at === 'opera') { // two seats side by side in the front row
      const b = this._building('opera'), s0 = b?.anchors?.seats?.[0]; if (!s0) return null;
      const y = b.local.yaw, side = new THREE.Vector3(Math.cos(y), 0, -Math.sin(y)).multiplyScalar(0.7);
      return { a: s0, b: { pos: s0.pos.clone().add(side), yaw: s0.yaw }, sit: true };
    }
    if (at === 'lookout') { // up on the platform, side by side
      const R = g.get('ranch'); if (!R?.R || !R.level?.('lookout')) return null;
      const P = LAYOUT.lookout, c = R.R.world(P.x, P.z), y = c.y + 8.1, yaw = R.R.yaw ?? 0, dx = Math.cos(yaw) * 0.55, dz = -Math.sin(yaw) * 0.55, face = yaw + Math.PI;
      return { a: { pos: new THREE.Vector3(c.x - dx, y, c.z - dz), yaw: face }, b: { pos: new THREE.Vector3(c.x + dx, y, c.z + dz), yaw: face }, high: true };
    }
    if (at === 'lake') { // an open bit of shore near where the trail comes down (clear of the steamer landing)
      const L = WORLD.locations.mirrorLake, T = g.sys('terrain'); if (!L || !T?.getHeightAt) return null;
      const dock = g.get('vehicles')?.boat?.dock, base = Math.atan2(-300 - L.x, -440 - L.z);
      for (const off of [0.9, -0.9, 1.4, -1.4, 0.5, -0.5, 2, -2, 0]) {
        const ang = base + off, ux = Math.sin(ang), uz = Math.cos(ang);
        let r = L.radius * 0.4; while (r < L.radius * 2.5 && T.isWater?.(L.x + ux * r, L.z + uz * r)) r += 1.5;
        const x = L.x + ux * (r + 3), z = L.z + uz * (r + 3);
        if (dock && Math.hypot(dock.x - x, dock.z - z) < 30) continue;
        const face = Math.atan2(ux, uz), px = -uz * 0.6, pz = ux * 0.6; // side by side, facing the water
        const at2 = (sx) => new THREE.Vector3(x + px * sx, T.getHeightAt(x + px * sx, z + pz * sx), z + pz * sx), a = at2(-1), b = at2(1);
        if (Math.abs(a.y - b.y) > 0.5 || T.isWater?.(a.x, a.z) || T.isWater?.(b.x, b.z)) continue;
        return { a: { pos: a, yaw: face }, b: { pos: b, yaw: face } };
      }
    }
    return null;
  }
  /** Is there a place for this evening right now (the lookout has to be built)? */
  dateOpen(kind) { return !!this._dateSpots(DATES[kind]?.at); }
  async _date(id, kind) {
    const g = this.game, S = SUITORS[id], D = DATES[kind], s = this.state[id], wallet = g.sys('wallet'), npcs = g.get('npcs');
    const spots = this._dateSpots(D.at);
    if (!spots || !npcs) { g.ui.notify(D.at === 'lookout' ? "There's no lookout on the ranch yet." : 'Not tonight, it seems.'); return; }
    if (D.cost && !wallet.spend(D.cost, `date:${kind}`)) { g.ui.notify(`You'll need $${D.cost.toFixed(2)}.`); return; }
    s.dateDay = day(g);
    await g.ui.fade(true, 0.8);
    if (g.player.state === 'mounted') g.player.dismount?.();
    this._busy = true; if (id === 'okafor') this._dropOkafor();
    const real = this.npc(id); if (real) { real._away = true; real.object3d.visible = false; }
    const her = npcs.spawn({ id: `romance:date:${id}`, name: S.name, role: S.role, seed: S.seed, faction: 'civilian', persistent: true, wander: false,
      position: { x: spots.b.pos.x, z: spots.b.pos.z }, home: [spots.b.pos.x, spots.b.pos.z], sitGround: false,
      schedule: [{ from: 0, to: 24, at: [spots.b.pos.x, spots.b.pos.z], anim: spots.sit ? 'sit' : null, yaw: spots.b.yaw }] });
    if (her) settle(her, spots.b.pos, spots.b.yaw, spots.sit ? 'sit' : null);
    if (spots.sit) g.get('activities')?.sit?.({ pos: spots.a.pos, yaw: spots.a.yaw });
    else { g.player.teleport(spots.a.pos.x, spots.a.pos.z, spots.a.pos.y); g.player.yaw = spots.a.yaw; }
    await g.ui.fade(false, 0.8);
    const before = this.stage(id);
    const canKiss = () => stageIndex(this.stage(id)) >= stageIndex('courting') && s.affection >= TUNING.kissAt - 6;
    const lines = (D.lines[id] || D.lines.june).map(([who, text]) => [who === 'her' ? 'npc' : 'eli', text]);
    const nodes = {};
    lines.forEach(([speaker, text], i) => { nodes[`l${i}`] = { speaker, text, next: i + 1 < lines.length ? `l${i + 1}` : 'c' }; });
    nodes.c = { speaker: 'npc', text: id === 'june' ? 'Well? Say something, Eli.' : 'Your turn, Rourke.', choices: D.choices.map(([text, n], i) => ({ text, next: `cr${i}`, action: () => this._add(id, n + 4, `date:${kind}`) })) };
    D.choices.forEach(([, , reply], i) => { nodes[`cr${i}`] = { speaker: 'npc', text: reply, next: () => (canKiss() ? 'end' : 'bye') }; });
    nodes.end = { speaker: 'npc', text: id === 'june' ? "It's late. Walk me back?" : "It's late. I should go.", choices: [
      { text: '(Kiss her.)', next: 'kiss', action: () => { s.kissed = true; this._add(id, 8, 'kiss'); } },
      { text: 'Goodnight.', next: 'bye', action: () => this._add(id, 2, 'goodnight') }] };
    nodes.kiss = { speaker: 'npc', text: id === 'june' ? "…Oh. Well. That's the end of my good sense." : "…Don't tell the county.", next: null, face: 'smile', onEnter: () => this._moment() };
    nodes.bye = { speaker: 'npc', text: id === 'june' ? 'Goodnight, Eli. Thank you. Truly.' : 'Goodnight, Eli.', next: null, face: 'smile' };
    const finish = async () => {
      s.dated = true; this.stats.dates++;
      await g.ui.fade(true, 1.0);
      if (her) npcs.despawn(her);
      if (real) real._away = false;
      this._busy = false; this._okaforPresence();
      g.get('activities')?.stand?.();
      if (spots.high) { const p = g.get('ranch')?.spot?.('lookout'); if (p) g.player.teleport(p.x, p.z); }
      this._pass(TUNING.dateHours);
      await g.ui.fade(false, 1.0);
      this._check(id, before);
      g.events.emit('romance:date', { id, kind, kissed: s.kissed });
    };
    const ok = g.get('dialogue')?.start({ id: `date_${kind}`, start: 'l0', speakerName: S.name, nodes }, { speaker: her || undefined, keepPose: !!spots.sit, onEnd: finish });
    if (!ok) finish();
  }
  /** A quiet moment: the music swells. */
  _moment() { this.game.get('music')?.stinger?.('honor_up'); }

  // ---------------------------------------------------------------- a ring and a wedding
  _engage(id) {
    const g = this.game, s = this.state[id], before = this.stage(id);
    if (!g.sys('inventory').remove('gold_ring', 1)) return;
    s.ring = true; s.affection = Math.min(100, s.affection + 5);
    this._check(id, before);
    g.events.emit('romance:engaged', { id });
  }
  async _wedding(id) {
    const g = this.game, S = SUITORS[id], s = this.state[id], npcs = g.get('npcs'), church = this._building('church');
    if (!church?.inside || !npcs) { g.ui.notify("The preacher can't be found today."); return; }
    const L = church.local, I = church.inside, hd = I.d / 2, y = I.y, at = (x, z) => L.world(x, y, z);
    const toAltar = L.yaw, fromAltar = L.yaw + Math.PI; // facing the altar (local −z) and facing the pews
    await g.ui.fade(true, 1.0);
    if (g.player.state === 'mounted') g.player.dismount?.();
    const h = g.sys('sky')?.timeOfDay ?? 12; if (h >= 17) this._pass(24 - h + 11); else if (h < 9) this._pass(11 - h); // a wedding is a daytime thing
    const spawned = [];
    const put = (key, def, p, yaw, anim = null) => {
      const n = npcs.spawn({ id: `romance:wed:${key}`, persistent: true, wander: false, faction: 'civilian', sitGround: false, ...def, position: { x: p.x, z: p.z }, home: [p.x, p.z], schedule: [{ from: 0, to: 24, at: [p.x, p.z], anim, yaw }] });
      if (n) { settle(n, p, yaw, anim); spawned.push(n); }
      return n;
    };
    const preacher = put('preacher', { name: 'Reverend Abbott', role: 'preacher', seed: 'reverend-abbott' }, at(0, -hd + 2.5), fromAltar);
    this._busy = true; if (id === 'okafor') this._dropOkafor();
    const real = this.npc(id); if (real) { real._away = true; real.object3d.visible = false; }
    const bride = put('bride', { name: S.name, role: S.role, seed: S.seed }, at(0.5, -hd + 3.5), toAltar);
    const pews = church.anchors?.seats || []; let k = 0;
    for (const c of ['mae', 'hollis', 'abel', 'june']) {
      if (c === id || !g.get('companions')?.has?.(c)) continue;
      const seat = pews[k++]; if (!seat) break;
      const [name, role, seed] = COMPANION_LOOK[c]; put(c, { name, role, seed }, seat.pos, seat.yaw, 'sit');
    }
    const p = at(-0.5, -hd + 3.5); g.player.teleport(p.x, p.z, p.y); g.player.yaw = toAltar;
    await g.ui.fade(false, 1.0);
    const nodes = {}, P = VOWS.preacher, H = VOWS.her(S.short);
    P.forEach(([, text], i) => { nodes[`p${i}`] = { speaker: 'Reverend Abbott', text, next: i + 1 < P.length ? `p${i + 1}` : 'eli' }; });
    nodes.eli = { speaker: 'Reverend Abbott', text: 'Well, son?', choices: VOWS.eli.map(([text]) => ({ text, next: 'h0' })) };
    H.forEach(([who, text], i) => { nodes[`h${i}`] = who === 'her' ? { speaker: S.short, who: bride, text, next: i + 1 < H.length ? `h${i + 1}` : 'kiss', face: 'smile' } : { speaker: 'Reverend Abbott', text, next: i + 1 < H.length ? `h${i + 1}` : 'kiss' }; });
    nodes.kiss = { speaker: S.short, who: bride, text: '…Hello, husband.', next: null, face: 'smile', onEnter: () => { g.audio.play('church_bell', { volume: 0.9 }); this._moment(); } };
    const finish = async () => {
      const before = this.stage(id);
      s.wed = true; this.spouse = id; s.affection = Math.min(100, s.affection + 10);
      g.get('honor')?.change?.(5, 'married');
      await g.ui.fade(true, 1.2);
      for (const n of spawned) npcs.despawn(n);
      if (real) real._away = false;
      this._busy = false; this._settle();
      await g.ui.fade(false, 1.2);
      this._check(id, before);
      g.ui.notify(`Married: ${S.name}. She's coming home with you.`, { duration: 5 });
      g.events.emit('romance:married', { id });
    };
    const ok = g.get('dialogue')?.start({ id: 'wedding', start: 'p0', speakerName: 'Reverend Abbott', nodes }, { speaker: preacher || undefined, onEnd: finish });
    if (!ok) finish();
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    if (!TUNING.enabled) return;
    const g = this.game; if (g.state !== 'playing') return;
    if ((this._t -= dt) > 0) return; this._t = 2;
    this._okaforPresence();
    // a wife's kindness, now and then of a morning
    const today = day(g), h = g.sys('sky')?.timeOfDay ?? 12;
    if (this.spouse && h >= 7 && h < 12 && today - this.perkDay >= (this.spouse === 'okafor' ? TUNING.pardonEvery : TUNING.perkEvery)) {
      this.perkDay = today;
      if (this.spouse === 'june') {
        const amt = TUNING.juneWire[0] + Math.round(Math.random() * (TUNING.juneWire[1] - TUNING.juneWire[0]));
        g.sys('wallet').add(amt, 'june wire'); g.ui.notify(`June: "A friend on the line sent this. Said a Rourke would know what to do with it." +$${amt}`, { duration: 5 });
      } else {
        const law = g.sys('law'), r = Object.entries(law?.bounties || {}).find(([, v]) => v > 0 && v <= TUNING.pardonMax);
        if (r) { law.bounties[r[0]] = 0; g.events.emit(EVENTS.BOUNTY_CHANGED, { region: r[0], amount: 0 }); g.ui.notify(`Ruth squared your bounty in ${r[0][0].toUpperCase()}${r[0].slice(1)} with the county. "Don't make me do that twice."`, { duration: 5 }); }
      }
    }
  }

  // ---------------------------------------------------------------- save
  _reset() { this.state = { june: blank(), okafor: blank() }; this.spouse = null; this.perkDay = 0; this._dropOkafor(); }
  serialize() { return { state: JSON.parse(JSON.stringify(this.state)), spouse: this.spouse, perkDay: this.perkDay, stats: { ...this.stats } }; }
  deserialize(d) {
    const fix = (o) => ({ ...blank(), ...(o || {}), heard: Array.isArray(o?.heard) ? o.heard.slice() : [] });
    this.state = { june: fix(d?.state?.june), okafor: fix(d?.state?.okafor) };
    this.spouse = SUITORS[d?.spouse] ? d.spouse : null; this.perkDay = d?.perkDay || 0; Object.assign(this.stats, d?.stats || {});
    this._dropOkafor(); setTimeout(() => this._settle(), 600);
  }
  dispose() { this._dropOkafor(); }
}
/** Puts a freshly spawned NPC in its (only) schedule slot as if it had arrived: posed, facing, no walk. */
function settle(n, p, yaw, anim) {
  n.position.copy(p); n.object3d.position.copy(p); n.yaw = yaw; n.object3d.rotation.y = yaw; n.faceYaw(yaw);
  if (n.brain?.state === 'schedule' && n.def.schedule?.[0]) { n.brain.d.slot = n.def.schedule[0]; n.brain.d.doing = true; n.brain.d.check = 1e9; }
  if (anim) n.pose(anim);
}
function slotAt(sched, h) { return sched.find((s) => (s.from <= s.to ? h >= s.from && h < s.to : h >= s.from || h < s.to)) || null; }
export { Romance };
