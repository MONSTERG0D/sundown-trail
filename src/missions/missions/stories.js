import { hint, talkStep, once, setTime, restage } from './helpers.js';
import { WORLD } from '../../data/world.js';

/**
 * Story threads (Part 25g): thirteen new missions in five threads that cross each other and the main story.
 * Original writing. Each thread is kind 'story' (a blue star on the map, announced when it opens).
 *
 *  The Survey Line  survey1 Chain and Compass · survey2 The Field Book · survey3 Right of Way · survey4 The Railroad Man
 *      Ida Lindqvist, the Ashwater & Southern's surveyor, shows Eli why Crane wanted the Rourke ranch: the only easy
 *      railroad grade west crosses the river at the Rourke ford. Her chainman was Samuel Hale, hanged at the oak.
 *  Mercy's Reckoning  mercy3 Samuel's Letters · mercy4 A Lamp in the Window
 *      After "The Hanging Oak" and "Gus Pell": Samuel's letters name a witness, Kit Larkin, who saw who paid for the rope.
 *  The Ransome Debt  ransome1 Five Hundred on Your Head · ransome2 The Saltmesa Mixed · ransome3 Noon at the Old Mission
 *      After Saltmesa: Jack Ransome's sister Lottie wants Eli dead (and Pike, if Eli spared him).
 *  The Sheriff's Markers  pruitt1 Faro Markers · pruitt2 The Badge
 *      Reverend Marsh (from the bell chain) asks Eli to free Sheriff Pruitt from Crane's faro markers.
 *  The Courier  courier1 Stop the Presses · courier2 Extra!
 *      Jo Hartley prints what Eli finds in the other threads.
 *
 * How they connect: Dutch Keller (the Brass Rail brawler) steals Ida's field book, and what Eli does with him decides
 * who Sheriff Pruitt rides against in "The Badge". The Talbots (Blackstone Weather) sell or lease the railroad its
 * strip. Kit Larkin's account ties the railroad's land agent to the hanging ("The Railroad Man", "Extra!"). Lottie goes
 * after Pike only if Pike lived. Hollis (if he's at the ranch) spots the rifleman at the old mission. In "Sundown",
 * Pruitt stands with Okafor (or doesn't), Mercy and Kit come to testify, and the epilogue remembers all of it.
 *
 * Adding a thread: copy a mission below, give it a unique id, `kind: 'story'`, a `kicker`, and `requires` reading the
 * flags of the missions it follows; dialogue trees go in STORY_TREES.
 */
const L = WORLD.locations;
const at = (p) => (ctx) => ctx.stage.place(p);
const flagsOf = (g) => g.get('missions')?.flags || {};
const honorOf = (g) => g.get('honor')?.value ?? 0;
/** In front of a town building's door (`out` m into the street), or a fallback location. */
const door = (town, id, out = 4, fb = null) => (g) => {
  const t = g.get('towns')?.towns?.get(town), b = t?.buildings?.find((x) => x.id === id);
  if (b) return { x: b.front.x + Math.sin(b.spec.yaw) * out, z: b.front.z + Math.cos(b.spec.yaw) * out };
  return fb ? { x: L[fb].x, z: L[fb].z } : null;
};
const doorAt = (town, id, out = 4, fb = null) => (ctx) => door(town, id, out, fb)(ctx.game);
const near = (loc, dx = 6, dz = 6) => () => ({ x: L[loc].x + dx, z: L[loc].z + dz });
const station = (id) => WORLD.stations.find((s) => s.id === id) || { x: 0, z: 0 };
const platform = (id, dx = -6, dz = 4) => () => { const s = station(id); return { x: s.x + dx, z: s.z + dz }; };
const beside = (p, dx = 0.8, dz = 0.8) => [p.x + dx, p.z + dz];

const IDA = { name: 'Ida Lindqvist', role: 'townswoman', seed: 'ida-lindqvist' };
const MERCY = { name: 'Mercy Hale', role: 'townswoman', seed: 'mercy-hale' };
const JO = { name: 'Jo Hartley', role: 'townswoman', seed: 'jo-hartley' };
const KIT = { name: 'Kit Larkin', role: 'worker', seed: 'kit-larkin' };
const GALE = { name: 'Cornelius Gale', role: 'gentleman', hat: 'bowler', seed: 'cornelius-gale', canSurrender: true };
const LOTTIE = { name: 'Lottie Ransome', role: 'ranchwoman', faction: 'cinder', seed: 'lottie-ransome' };
const OKAFOR = { name: 'Marshal Ruth Okafor', role: 'marshal', faction: 'ally', weapon: ['revolver', 'repeater'], health: 200 };
const ironhornOffice = door('ironhorn', 'ih_telegraph', 4, 'ironhornJunction');
const ironhornHotel = door('ironhorn', 'ih_hotel', 4, 'ironhornJunction');
const mccall = door('mccallHomestead', 'mccallHomestead_house', 4, 'mccallHomestead');
const talbot = (ctx) => (ctx.data.home ||= ctx.stage.place('flat:-70,185'));
const camera = (ctx, key) => { const n = ctx.stage.get(key); n?.facePoint?.(ctx.game.player.position); };

/** Waits for the Saltmesa Mixed to stand at a station, or `max` seconds (it's late; they came on the freight). */
function trainStep(id, stationId, text, onArrive, max = 75) {
  return {
    id, type: 'custom', text, waypoint: false,
    start: (ctx, st) => { st.t = 0; hint(ctx, `train_${stationId}`, 'Trains stop at the platform for about half a minute; you can board for a dollar.'); },
    tick: (ctx, st, dt) => {
      st.t += dt;
      const here = (ctx.game.get('trains')?.list || []).some((t) => t.state === 'dwell' && t.atStop?.station?.id === stationId);
      if (here || st.t > max) { onArrive(ctx, here); return true; }
      return null;
    },
  };
}
/** Spawns attack waves for a `defend` step: every `every` s, up to `waves`, from alternating sides. */
function waves(tag, center, { waves: count = 3, every = 22, size = 3, dist = 65, def = {}, lines = [] } = {}) {
  return (ctx, st, dt) => {
    const S = ctx.stage, c = typeof center === 'function' ? center(ctx) : center; st.w = (st.w ?? 1.5) - dt;
    if (!c || st.w > 0 || (st.n || 0) >= count) return;
    st.w = every; st.n = (st.n || 0) + 1;
    const a = 0.7 + st.n * 2.3;
    const gg = S.gang(`${tag}${st.n}_`, [c.x + Math.cos(a) * dist, c.z + Math.sin(a) * dist], size + (st.n > 1 ? 1 : 0), { role: 'thug', faction: 'blackstone', weapon: ['repeater'], accuracy: 0.75, ...def, tag }, 6);
    for (const n of gg) n.def.hostile = true;
    S.attack(tag);
    const ln = lines[st.n - 1]; if (ln) S.say(ln[0], ln[1]);
  };
}

export const STORY_MISSIONS = [
  // ================================================================ The Survey Line
  {
    id: 'survey1', title: 'Chain and Compass', kind: 'story', kicker: 'The Survey Line · I', requires: (f) => f.done_paperLead,
    giver: { at: ironhornOffice, label: 'Talk to the railroad surveyor', hint: 'Ida Lindqvist, at the Ironhorn Junction land office', npc: { ...IDA } },
    summary: 'The railroad\'s surveyor needs a rodman who can shoot.',
    summaryDone: 'Ran the railroad survey with Ida Lindqvist. The only easy grade west crosses the river at the Rourke ford.',
    story: 'Ida Lindqvist, the railroad\'s surveyor, lost her chainman to the Hanging Oak last spring: Samuel Hale, Mercy\'s husband. I held her rod and kept Blackstone\'s men off her stakes. The line west has to cross the river at my father\'s ford. Now I know why Crane wanted our land.',
    rewards: { money: 30, honor: 2, flags: { surveyKnown: true } },
    prepare: (ctx) => { ctx.data.marks ||= ['flat:-55,-75', 'flat:-150,-115', 'flat:-245,-130'].map((p) => ctx.stage.place(p)); },
    steps: [
      { id: 'meet', type: 'talk', text: 'Talk to Ida Lindqvist', npc: 'ida', tree: 'sv1_ida', store: 'sv1', expect: ['yes'], label: 'Talk to the surveyor',
        setup: (ctx) => { const p = ironhornOffice(ctx.game); ctx.stage.spawn('ida', { ...IDA, at: beside(p) }); } },
      { id: 'ford', type: 'ride', text: 'Ride to the river ford below the Rourke place', at: (ctx) => ctx.data.marks[0], radius: 24, checkpoint: true, waypointLabel: 'The ford',
        setup: (ctx) => { const m = ctx.data.marks[0]; ctx.stage.spawn('ida', { ...IDA, at: [m.x + 3, m.z + 2] }); ctx.stage.spawn('chain', { name: 'Railroad chainman', role: 'worker', at: [m.x - 3, m.z + 1] }); } },
      { id: 'stakes', type: 'collect', text: 'Drive the survey stakes where Ida points', items: [0, 1, 2].map((i) => ({ at: (ctx) => ctx.data.marks[i], label: 'Drive the survey stake' })),
        setup: restage(['ida'], 'ford'),
        onStart: (ctx) => { ctx.stage.say('ida', 'Stake where I wave. Plumb, Mr. Rourke, not pretty.'); hint(ctx, 'stakes', 'Walk to each stake mark and press E.', 'Walk to each stake mark and tap Use.'); },
        during: (ctx, st, dt) => {
          const S = ctx.stage, ida = S.get('ida'), left = st.left ?? 3, next = ctx.data.marks[Math.min(2, 3 - left)];
          st.mv = (st.mv || 0) - dt;
          if (ida && !ida.dead && st.mv <= 0 && !['fight', 'flee', 'cower'].includes(ida.brain?.state)) { st.mv = 2.5; if (ida.position.distanceTo(next) > 7) ida.moveTo(next, 'walk'); }
          once(st, 'amb', () => left <= 1, () => {
            const p = ctx.data.marks[2], gg = S.gang('stakers', [p.x - 45, p.z + 35], 4, { role: 'thug', faction: 'blackstone', weapon: ['revolver'], accuracy: 0.75 }, 8);
            for (const n of gg) n.def.hostile = true;
            S.attack('stakers'); S.say('ida', 'Riders! Those are company men. They pull my stakes every night!');
          });
        },
        fail: (ctx) => (ctx.stage.get('ida')?.dead ? 'Ida Lindqvist was killed.' : null) },
      { id: 'fight', type: 'kill', text: 'Run off Blackstone\'s stake-pullers', group: 'stakers', waypoint: false,
        setup: (ctx) => { if (!ctx.stage.group('stakers').length) { const p = ctx.data.marks[2], gg = ctx.stage.gang('stakers', [p.x - 30, p.z + 25], 3, { role: 'thug', faction: 'blackstone' }, 6); for (const n of gg) n.def.hostile = true; ctx.stage.attack('stakers'); } },
        fail: (ctx) => (ctx.stage.get('ida')?.dead ? 'Ida Lindqvist was killed.' : null) },
      talkStep('sight', [
        ['ida', 'Now look down the glass. See how the land falls to the river right at your father\'s ford? Anywhere else I need a trestle a quarter-mile long.'],
        ['eli', 'So whoever owns the ford owns the railroad\'s way west.'],
        ['ida', 'And Judge Crane owns it, on paper. Samuel Hale said somebody knew our route too early. Then they hanged Samuel.'],
        ['eli', 'Samuel Hale. Mercy Hale\'s husband?'],
        ['ida', 'My chainman. The best I ever had. Come and see me at Ironhorn, Mr. Rourke. I\'m not finished with this.'],
      ], { setup: restage(['ida'], 'ford'), onStart: (ctx) => camera(ctx, 'ida') }),
    ],
  },
  {
    id: 'survey2', title: 'The Field Book', kind: 'story', kicker: 'The Survey Line · II', requires: (f) => f.done_survey1,
    giver: { at: ironhornHotel, label: 'Ida Lindqvist looks worried', hint: 'at the Railroad Hotel, Ironhorn Junction', npc: { ...IDA } },
    summary: 'Somebody stole Ida\'s field book, and Samuel Hale\'s notes with it.',
    summaryDone: (f) => `Ran down Dutch Keller and took back Ida's field book. ${f.dutchFate === 'jail' ? 'Dutch is in the railroad lock-up.' : f.dutchFate === 'release' ? 'I let Dutch ride to Crane with a message.' : 'Dutch Keller is dead.'} Blackstone bought land along the line before the route was public.`,
    story: (f) => `Dutch Keller stole Ida's field book for "the judge's man". I ran him down on the estate road${f.dutchFate === 'dead' ? ' and he didn\'t get up' : f.dutchFate === 'jail' ? ' and handed him to the railroad police' : ' and sent him back to Crane with a message'}. In Samuel Hale's notes: Blackstone bought every parcel along the railroad line weeks before the company told a soul where it would run.`,
    rewards: (f) => ({ money: 25, honor: f.dutchFate === 'jail' ? 2 : 0, flags: { fieldBook: true } }),
    steps: [
      { id: 'meet', type: 'talk', text: 'Talk to Ida', npc: 'ida', label: 'Talk to Ida',
        lines: [['ida', 'My field book is gone. Taken from my room in the night. Samuel\'s notes are in the back of it, everything he wrote before they killed him.'], ['ida', 'The night clerk saw a big man with a broken nose and a Blackstone armband go up the stairs.'], ['eli', 'Dutch Keller. He drinks at the Grey Wolf when he\'s this side of the river.']],
        setup: (ctx) => { const p = ironhornHotel(ctx.game); ctx.stage.spawn('ida', { ...IDA, at: beside(p) }); } },
      { id: 'saloon', type: 'goto', text: 'Look for Dutch Keller at the Grey Wolf saloon', at: doorAt('ironhorn', 'ih_saloon', 6, 'ironhornJunction'), radius: 22, checkpoint: true,
        setup: (ctx) => { const p = door('ironhorn', 'ih_saloon', 6, 'ironhornJunction')(ctx.game); ctx.stage.spawn('dutch', { name: 'Dutch Keller', role: 'thug', faction: 'blackstone', seed: 'dutch-keller', at: [p.x + 4, p.z + 3], mounted: true, weapon: ['revolver'], health: 150, canSurrender: true, aggression: 0.4 }); } },
      talkStep('spotted', [['dutch', 'Rourke! You want the lady\'s little book? Come and take it!']], {
        onEnd: (ctx) => { const d = ctx.stage.get('dutch'); if (d && !d.dead) d.moveTo(ctx.stage.place('road:estateRoad:0.82'), 'gallop'); } }),
      { id: 'chase', type: 'chase', text: 'Run down Dutch Keller (lasso him, or shoot him out of the saddle)', npc: 'dutch', lose: 320, loseText: 'Dutch Keller got away with the field book.', waypoint: false,
        onStart: (ctx) => hint(ctx, 'lassoChase', 'Pick the lasso from the weapon wheel (Tab) and throw it; shooting his horse stops him too.', 'Pick the lasso on the weapon wheel and throw it; shooting his horse stops him too.'),
        during: (ctx, st, dt) => {
          const d = ctx.stage.get('dutch'); if (!d || d.dead || d.surrendered) return;
          st.re = (st.re || 0) - dt; if (st.re > 0 || d.brain?.state === 'fight') return; st.re = 2.5;
          if (d.arrived && d.position.distanceTo(ctx.game.player.position) < 120) { d.def.hostile = true; d.brain?.fight?.(ctx.game.player.entity, ctx.game.player.position); } // cornered: he fights
          else if (!d.arrived && d.horse) d.moveTo(ctx.stage.place('road:estateRoad:0.82'), 'gallop');
        } },
      { id: 'book', type: 'collect', text: 'Take Ida\'s field book', items: [{ at: (ctx) => { const d = ctx.stage.get('dutch'), p = d?.position || ctx.game.player.position; return { x: p.x + 1, z: p.z + 0.6 }; }, label: 'Take the field book' }],
        onEnd: (ctx) => { const d = ctx.stage.get('dutch'); ctx.flags.dutchFate = !d || d.dead ? 'dead' : 'alive'; } },
      { id: 'branch', type: 'custom', tick: (ctx) => (ctx.flags.dutchFate === 'dead' ? 'read' : 'fate') },
      { id: 'fate', type: 'talk', text: 'Decide what to do with Dutch Keller', npc: 'dutch', tree: 'sv2_dutch', store: 'dutchFate', expect: ['release', 'jail'], label: 'Deal with Dutch',
        onEnd: (ctx) => { const d = ctx.stage.get('dutch'); if (!d || d.dead) return; if (ctx.flags.dutchFate === 'release') d.brain?.set?.('flee', { from: ctx.game.player.position.clone() }); else ctx.game.ui.notify('The railroad police will hold Dutch for the circuit judge.'); } },
      talkStep('read', [['eli', 'Samuel\'s hand. Parcel after parcel along the railroad line, all bought by Blackstone in March and April of ninety-six.'], ['eli', 'The railroad didn\'t post its route until June. Somebody sold Crane the survey.']]),
      { id: 'return', type: 'deliver', text: 'Bring the field book back to Ida', at: (ctx) => ctx.stage.get('ida')?.position || ironhornHotel(ctx.game), label: 'Give Ida her field book', checkpoint: true,
        setup: (ctx) => { if (!ctx.stage.get('ida')) { const p = ironhornHotel(ctx.game); ctx.stage.spawn('ida', { ...IDA, at: beside(p) }); } } },
      talkStep('thanks', [['ida', 'March of ninety-six. Only three people in the company had the route in March: the chief engineer, me, and the land agent, Mr. Cornelius Gale.'], ['ida', 'The chief engineer died in Denver in February. Thank you, Mr. Rourke. I\'ll wire you when I need you again.']], { onStart: (ctx) => camera(ctx, 'ida') }),
    ],
  },
  {
    id: 'survey3', title: 'Right of Way', kind: 'story', kicker: 'The Survey Line · III', requires: (f) => f.done_survey2 && f.done_weather,
    giver: { at: platform('copperbell'), label: 'Ida Lindqvist is waiting at the depot', hint: 'at Copperbell Depot', npc: { ...IDA } },
    summary: 'The railroad line crosses the Talbot quarter, and Blackstone has filed a lien on it.',
    summaryDone: (f) => `Held off Blackstone's riders while Walt Talbot signed the railroad's ${f.talbotDeal === 'lease' ? 'lease' : 'purchase'} for his strip.`,
    story: (f) => `The railroad line crosses Walt Talbot's quarter too, and Blackstone filed a lien on it to take it first. Walt ${f.talbotDeal === 'lease' ? 'leased the strip to the railroad, rent every year,' : 'sold the strip to the railroad for cash'} while Ida and I kept Crane's riders off his table.`,
    rewards: { money: 35, honor: 3, flags: { talbotSaved: true } },
    steps: [
      { id: 'meet', type: 'talk', text: 'Talk to Ida at the depot', npc: 'ida', label: 'Talk to Ida',
        lines: [['ida', 'The line crosses the Talbot quarter, too. Blackstone filed a lien on it this morning, for "debts". If Walt hasn\'t signed the railroad\'s option by sundown, Crane\'s lawyer takes it before the judge.'], ['eli', 'Then we put Walt\'s name on your paper before sundown.'], ['ida', 'I\'ll ride with you. I always wanted to see a range war up close. That was a joke, Mr. Rourke.']],
        setup: (ctx) => { const p = platform('copperbell')(); ctx.stage.spawn('ida', { ...IDA, at: beside(p) }); } },
      { id: 'ride', type: 'ride', text: 'Ride to the Talbot homestead', at: talbot, radius: 45, checkpoint: true,
        setup: (ctx) => {
          const h = talbot(ctx), S = ctx.stage;
          ctx.data.cabin = S.cabin(h, 0.6);
          S.spawn('walt', { name: 'Walt Talbot', role: 'farmer', at: [h.x - 6, h.z + 7] });
          S.spawn('nora', { name: 'Nora Talbot', role: 'ranchwoman', at: [h.x - 8, h.z + 8] });
          S.spawn('ida', { ...IDA, at: [h.x - 4, h.z + 9], health: 140 });
        } },
      { id: 'walt', type: 'talk', text: 'Talk to Walt Talbot', npc: 'walt', tree: 'sv3_walt', store: 'talbotDeal', expect: ['sell', 'lease'], label: 'Talk to Walt', setup: restage(['walt', 'ida'], 'ride') },
      { id: 'hold', type: 'defend', text: 'Hold the Talbot place while the papers are signed', seconds: 70, group: 'lien', protect: 'ida', at: talbot, radius: 90, clear: true, checkpoint: true, failText: 'Ida Lindqvist was killed.',
        setup: restage(['walt', 'ida'], 'ride'),
        onStart: (ctx) => hint(ctx, 'defend', 'Keep them away from the house. Crouch behind the wagon and the well.'),
        during: waves('lien', talbot, { lines: [['walt', 'Riders on the Saltmesa road! Blackstone!'], ['ida', 'More of them, from the creek!'], ['ida', 'That\'s the last of them. Keep them off the table!']] }) },
      talkStep('signed', [['walt', 'Signed and witnessed. Nora\'s keeping the pen.'], ['ida', 'And I\'ll wire it to the company tonight. A lien can\'t eat land the railroad already holds, Mr. Talbot.'], ['walt', 'Your daddy would\'ve liked this, Eli. Blackstone beat with a fountain pen.']], { onStart: (ctx) => camera(ctx, 'walt') }),
    ],
  },
  {
    id: 'survey4', title: 'The Railroad Man', kind: 'story', kicker: 'The Survey Line · IV', requires: (f) => f.done_survey3 && f.done_saltmesa,
    giver: { at: ironhornOffice, label: 'Ida has a telegram for you', hint: 'at the Ironhorn Junction land office', npc: { ...IDA } },
    summary: 'The railroad\'s land agent comes in on the Saltmesa Mixed. Ida thinks he sold the route to Crane.',
    summaryDone: (f) => `Caught Cornelius Gale's letter to Judge Crane. ${f.galeFate === 'expose' ? 'Gale is in Okafor\'s custody.' : f.galeFate === 'squeeze' ? 'Gale paid me two hundred dollars to forget it.' : f.galeFate === 'dead' ? 'Gale is dead.' : 'Gale took the next train out of the county.'}`,
    story: (f) => `Cornelius Gale, the railroad's land agent, came in on the Saltmesa Mixed and handed a rider a letter for Judge Crane: the Rourke ford, offered at two dollars an acre to the man who'd stolen it. ${f.galeFate === 'expose' ? 'I gave Gale to Marshal Okafor.' : f.galeFate === 'squeeze' ? 'Gale paid me two hundred dollars. I took it. Pa wouldn\'t have.' : f.galeFate === 'dead' ? 'Gale never got to explain himself.' : 'I put Gale on the next train and told him never to come back.'}`,
    rewards: (f) => (f.galeFate === 'expose' ? { money: 40, honor: 2, flags: { galeLetter: true, railroadAlly: true } } : f.galeFate === 'squeeze' ? { flags: { galeLetter: true } } : { money: 20, flags: { galeLetter: true, railroadAlly: true } }),
    steps: [
      { id: 'meet', type: 'talk', text: 'Talk to Ida', npc: 'ida', label: 'Talk to Ida',
        lines: [['ida', 'Cornelius Gale comes in on the Saltmesa Mixed today to buy the right-of-way across the valley. He handled the survey in ninety-six.'], ['ida', 'Meet his train at Copperbell Depot and see him safe to the courthouse. And watch who he talks to. Samuel never trusted him.']],
        setup: (ctx) => { const p = ironhornOffice(ctx.game); ctx.stage.spawn('ida', { ...IDA, at: beside(p) }); } },
      { id: 'depot', type: 'ride', text: 'Ride to Copperbell Depot', at: platform('copperbell'), radius: 16, checkpoint: true, waypointLabel: 'Copperbell Depot' },
      trainStep('train', 'copperbell', 'Wait for the Saltmesa Mixed', (ctx) => {
        const p = platform('copperbell', -4, 6)(), S = ctx.stage;
        S.spawn('gale', { ...GALE, at: [p.x, p.z] });
      }),
      { id: 'greet', type: 'talk', text: 'Meet Cornelius Gale', npc: 'gale', label: 'Talk to the railroad man',
        lines: [['gale', 'Mr. Rourke? Miss Lindqvist wired that a local man would see me to the courthouse. Charming country. Dreadful roads.'], ['gale', 'I have a buggy waiting. Ride alongside, would you? One hears such stories about the estate road.']],
        setup: (ctx) => { if (!ctx.stage.get('gale')) { const p = platform('copperbell', -4, 6)(); ctx.stage.spawn('gale', { ...GALE, at: [p.x, p.z] }); } } },
      { id: 'escort', type: 'escort', text: 'Ride alongside Gale\'s buggy to the courthouse', wagon: 'buggy', checkpoint: true, lostText: 'Gale\'s buggy was wrecked.',
        setup: (ctx) => {
          const S = ctx.stage, p0 = platform('copperbell', -4, 6)(), c = S.place('courthouse');
          const path = [[p0.x, p0.z], ...S.roadPath('junctionRoad', 0.42, 0), ...S.roadPath('saltmesaRoad', 0.17, 0), ...(c ? [[c.x, c.z]] : [])];
          const old = S.get('gale'); if (old) ctx.game.get('npcs')?.despawn?.(old);
          S.wagon('buggy', { path, coach: false, color: 0x2a2a2e, driver: { key: 'gale', ...GALE }, gait: 1 });
        },
        onStart: (ctx) => ctx.stage.wagons.get('buggy')?.go(),
        during: (ctx, st, dt) => {
          const S = ctx.stage, w = S.wagons.get('buggy'); if (!w) return;
          once(st, 'meet', () => w.i > w.path.length * 0.45, () => {
            w.stop(); const p = w.position, f = Math.atan2(-(w.path[Math.min(w.path.length - 1, w.i + 2)][0] - p.x), -(w.path[Math.min(w.path.length - 1, w.i + 2)][1] - p.z));
            const r = S.spawn('courier', { name: 'Blackstone rider', role: 'cowboy', faction: 'blackstone', at: [p.x - Math.sin(f) * 40, p.z - Math.cos(f) * 40], mounted: true, weapon: ['revolver'], canSurrender: true, aggression: 0.3 });
            r?.moveTo?.(p, 'run'); st.handT = 0;
          });
          const r = S.get('courier');
          if (st.meet && r && !st.handed) {
            st.handT += dt;
            if (r.position.distanceTo(w.position) < 6 || st.handT > 14) {
              st.handed = true; S.say('gale', 'For the judge. Into his own hand, mind.');
              S.after(2.2, () => { r.moveTo?.(S.place('road:estateRoad:0.85'), 'gallop'); S.say('eli', 'He passed that rider something. Wait here, Mr. Gale.'); w.go(); st.chase = true; });
            }
          }
          if (st.chase) { st.chase = false; ctx.runner.goto('courier'); }
        } },
      { id: 'courier', type: 'chase', text: 'Catch the rider with Gale\'s envelope', npc: 'courier', lose: 320, loseText: 'The rider got away with the letter.', waypoint: false,
        during: (ctx, st, dt) => {
          const r = ctx.stage.get('courier'); if (!r || r.dead || r.surrendered) return;
          st.re = (st.re || 0) - dt; if (st.re > 0) return; st.re = 2.5;
          if (r.arrived) { r.def.hostile = true; r.brain?.fight?.(ctx.game.player.entity, ctx.game.player.position); }
          else if (r.brain?.state !== 'fight') r.moveTo(ctx.stage.place('road:estateRoad:0.85'), 'gallop');
        } },
      { id: 'letter', type: 'collect', text: 'Take the envelope', items: [{ at: (ctx) => { const r = ctx.stage.get('courier'), p = r?.position || ctx.game.player.position; return { x: p.x + 1, z: p.z + 0.5 }; }, label: 'Take the envelope' }] },
      talkStep('read', [['eli', '"T.C. The company will offer two dollars an acre for the Rourke ford. Your man will have bought it by then. Burn this. C.G."'], ['eli', 'Two dollars an acre. And Samuel Hale hanged for knowing it.']], { onEnd: (ctx) => { ctx.flags.galeLetter = true; } }),
      { id: 'court', type: 'goto', text: 'Find Gale at the courthouse', at: at('courthouse'), radius: 14, checkpoint: true,
        setup: (ctx) => { const S = ctx.stage, gl = S.get('gale'); if (gl?.dead) return; if (!gl) { const c = S.place('courthouse'); S.spawn('gale', { ...GALE, at: [c.x + 2, c.z + 2] }); } else S.wagons.get('buggy')?.go(); } },
      { id: 'galeAlive', type: 'custom', tick: (ctx) => { if (ctx.stage.get('gale')?.dead) { ctx.flags.galeFate = 'dead'; return 'complete'; } return true; } },
      { id: 'confront', type: 'talk', text: 'Confront Cornelius Gale', npc: 'gale', tree: 'sv4_gale', store: 'galeFate', expect: ['expose', 'squeeze', 'warn'], label: 'Confront Gale' },
      { id: 'branch', type: 'custom', tick: (ctx) => (ctx.flags.galeFate === 'expose' ? 'okafor' : 'complete') },
      talkStep('okafor', [['okafor', 'Mr. Gale. Miss Lindqvist telegraphed me an hour ago. You\'ll come with me.'], ['gale', 'On what charge?'], ['okafor', 'Fraud, to start with. I expect Mr. Rourke\'s envelope will suggest a few more.']], {
        setup: (ctx) => { const c = ctx.stage.place('courthouse'); ctx.stage.spawn('okafor', { ...OKAFOR, at: [c.x - 2, c.z + 3] }); },
        next: 'complete' }),
    ],
  },

  // ================================================================ Mercy's Reckoning
  {
    id: 'mercy3', title: 'Samuel\'s Letters', kind: 'story', kicker: 'Mercy\'s Reckoning · I', requires: (f) => f.done_widow2 && f.done_survey1,
    giver: { at: near('hangingOak', 5, 4), label: 'Mercy Hale wants a word', hint: 'at the Hanging Oak', npc: { ...MERCY } },
    summary: 'Samuel Hale\'s letters name a boy who saw his hanging.',
    summaryDone: 'Found Kit Larkin at the Copper Gulch Mine and brought him to Mercy. He saw who paid for the rope: a man in a grey city coat.',
    story: 'Samuel Hale wrote to his brother that a railroad man offered him a hundred dollars for Ida\'s notes. He said no. The letters named a witness, Kit Larkin, who held the horses the night they hanged Samuel. Blackstone tried to bury Kit at the Copper Gulch Mine. Now Kit is with Mercy, and he says a man in a grey city coat paid for the rope.',
    rewards: { money: 20, honor: 3, flags: { kitWitness: true } },
    steps: [
      { id: 'meet', type: 'talk', text: 'Talk to Mercy Hale', npc: 'mercy', label: 'Talk to Mercy',
        lines: [['mercy', 'I went through Samuel\'s things at last. He wrote to his brother in March: a railroad man offered him a hundred dollars for a copy of Miss Lindqvist\'s notes. Samuel said no.'], ['mercy', 'And this, two weeks before they hanged him: "Kit Larkin holds the horses for Pell\'s crowd. The boy has a conscience. It may get him killed."'], ['mercy', 'Kit Larkin works at the Copper Gulch Mine now. I\'m staying with my sister Ada at the McCall place. Bring him to me, Eli.']],
        setup: (ctx) => { const p = near('hangingOak', 5, 4)(); ctx.stage.spawn('mercy', { ...MERCY, at: beside(p) }); } },
      { id: 'ride', type: 'ride', text: 'Ride to the Copper Gulch Mine', at: at('copperGulchMine'), radius: 45, checkpoint: true,
        setup: (ctx) => { const p = door('mine', 'mine_bunk', 4, 'copperGulchMine')(ctx.game); ctx.stage.spawn('kit', { ...KIT, at: beside(p, 1.5, 1), health: 90 }); } },
      { id: 'kit', type: 'talk', text: 'Find Kit Larkin at the bunkhouse', npc: 'kit', label: 'Talk to Kit Larkin', setup: restage(['kit'], 'ride'),
        lines: [['kit', 'You\'re Rourke. I knew somebody\'d come about Mr. Hale. I didn\'t know it\'d be you.'], ['kit', 'I\'ll tell Mrs. Hale. I owe her that. But they\'ve been watching the mine road since...'], ['eli', 'Since when?'], ['kit', 'Since about now. Get down!']] },
      { id: 'fight', type: 'kill', text: 'Keep Kit alive', group: 'silence', waypoint: false, checkpoint: true,
        setup: (ctx) => {
          restage(['kit'], 'ride')(ctx);
          const p = door('mine', 'mine_bunk', 4, 'copperGulchMine')(ctx.game), gg = ctx.stage.gang('silence', [p.x + 40, p.z - 30], 4, { role: 'thug', faction: 'blackstone', weapon: ['repeater'], accuracy: 0.7 }, 9);
          for (const n of gg) n.def.hostile = true;
          ctx.stage.attack('silence'); const k = ctx.stage.get('kit'); k?.brain?.set?.('cower');
        },
        fail: (ctx) => (ctx.stage.get('kit')?.dead ? 'Kit Larkin was killed.' : null) },
      { id: 'mount', type: 'custom', text: '',
        start: (ctx) => { const S = ctx.stage, k = S.get('kit'), p = k?.position || S.place('copperGulchMine'); S.spawn('kit', { ...KIT, at: [p.x, p.z], mounted: true, health: 90 }); S.say('kit', 'I\'ve a mule. Don\'t laugh. Lead on to the McCall place.'); },
        tick: () => true },
      { id: 'escort', type: 'follow', text: 'Ride with Kit to the McCall homestead', npc: 'kit', keep: 90, farText: 'You left Kit behind.', checkpoint: true,
        setup: (ctx) => { if (!ctx.stage.get('kit')) { const p = ctx.stage.place('copperGulchMine'); ctx.stage.spawn('kit', { ...KIT, at: [p.x + 4, p.z + 4], mounted: true, health: 90 }); } },
        onStart: (ctx) => { const k = ctx.stage.get('kit'); k?.moveTo?.(mccall(ctx.game), 'run'); },
        during: (ctx, st, dt) => { const k = ctx.stage.get('kit'); st.re = (st.re || 0) - dt; if (k && !k.dead && st.re <= 0 && !k.arrived) { st.re = 4; if (!k.nav?.route) k.moveTo(mccall(ctx.game), 'run'); } },
        until: (ctx) => { const k = ctx.stage.get('kit'), m = mccall(ctx.game); return k && m && Math.hypot(k.position.x - m.x, k.position.z - m.z) < 14; } },
      { id: 'tell', type: 'talk', text: 'Bring Kit to Mercy', npc: 'mercy', label: 'Talk to Mercy',
        setup: (ctx) => { const p = mccall(ctx.game); ctx.stage.spawn('mercy', { ...MERCY, at: beside(p, 1.2, 1) }); },
        lines: [['kit', 'Mrs. Hale. I held the horses. I never touched the rope. Gus Pell did that, and two more whose names I\'ll swear to.'], ['kit', 'But it wasn\'t Pell who paid. A man in a grey city coat sat in a buggy by the road the whole time. Never got down. Paid Pell in gold coin.'], ['mercy', 'A grey city coat. Then there\'s one more man to find.']] },
    ],
  },
  {
    id: 'mercy4', title: 'A Lamp in the Window', kind: 'story', kicker: 'Mercy\'s Reckoning · II', requires: (f) => f.done_mercy3,
    giver: { at: mccall, label: 'Mercy is watching the road', hint: 'at the McCall homestead', npc: { ...MERCY } },
    summary: 'Riders have been watching the McCall place. Mercy asks Eli to stay the night.',
    summaryDone: 'Held the McCall homestead through the night. Mercy and Kit will testify.',
    story: 'Crane\'s riders came for the McCall homestead in the dark, to burn out the woman who wouldn\'t stop asking and the boy who saw. We kept them off till dawn. Mercy and Kit Larkin will say it all to a judge.',
    rewards: { money: 30, honor: 4, flags: { mercyTestimony: true } },
    steps: [
      { id: 'meet', type: 'talk', text: 'Talk to Mercy', npc: 'mercy', label: 'Talk to Mercy',
        lines: [['mercy', 'Riders went by twice today, slow, looking at the house. Ada\'s frightened. Kit won\'t leave.'], ['mercy', 'Stay the night, Eli? I\'ll put a lamp in the window. Samuel always said that was how you tell trouble where you are.']],
        setup: (ctx) => { const p = mccall(ctx.game); ctx.stage.spawn('mercy', { ...MERCY, at: beside(p) }); ctx.stage.spawn('kit', { ...KIT, at: beside(p, -1.5, 1) }); ctx.stage.spawn('ada', { name: 'Ada McCall', role: 'ranchwoman', seed: 'ada-mccall', at: beside(p, 2, -1) }); } },
      { id: 'dark', type: 'custom', text: '', start: (ctx, st) => { const sky = ctx.game.sys('sky'), t = sky.timeOfDay ?? 12; if (t >= 21 || t < 4) { st.done = true; return; } setTime(ctx, 22, 'Night at the McCall place.').then(() => { st.done = true; }); }, tick: (ctx, st) => (st.done ? true : null) },
      { id: 'watch', type: 'goto', text: 'Keep watch by the barn', at: (ctx) => { const c = ctx.stage.place('mccallHomestead'); return { x: c.x + 10, z: c.z + 6 }; }, radius: 8, checkpoint: true,
        setup: (ctx) => { if (!ctx.stage.get('mercy')) { const p = mccall(ctx.game); ctx.stage.spawn('mercy', { ...MERCY, at: beside(p) }); ctx.stage.spawn('kit', { ...KIT, at: beside(p, -1.5, 1) }); } } },
      { id: 'hold', type: 'defend', text: 'Hold the McCall place till they give up', seconds: 80, group: 'night', protect: 'mercy', at: at('mccallHomestead'), radius: 75, clear: true, failText: 'Mercy Hale was killed.',
        onStart: (ctx) => { ctx.stage.say('kit', 'Torches on the trail! Mrs. Hale, get down!'); const m = ctx.stage.get('mercy'); m?.brain?.set?.('cower'); },
        during: (ctx, st, dt) => {
          waves('night', at('mccallHomestead'), { waves: 3, every: 24, size: 3, dist: 60, lines: [['eli', 'Here they come.'], ['kit', 'More by the windmill!'], ['eli', 'Last of them. Make them count.']] })(ctx, st, dt);
          once(st, 'hay', () => (st.n || 0) >= 2, () => { const c = ctx.stage.place('mccallHomestead'); ctx.stage.fire([c.x + 21, c.z + 15], 3); ctx.stage.say('kit', 'They fired the haystacks!'); });
        },
        fail: (ctx) => (ctx.stage.get('kit')?.dead ? 'Kit Larkin was killed.' : null) },
      talkStep('dawn', [['mercy', 'They won\'t come back tonight. Samuel would have liked you, Eli Rourke.'], ['kit', 'I\'ll say it to a judge. All of it. The rope, Pell, the man in the grey coat.'], ['mercy', 'And I\'ll sit in the front row while he does.']], { onStart: (ctx) => camera(ctx, 'mercy') }),
    ],
  },

  // ================================================================ The Ransome Debt
  {
    id: 'ransome1', title: 'Five Hundred on Your Head', kind: 'story', kicker: 'The Ransome Debt · I', requires: (f) => f.done_saltmesa,
    giver: { at: near('saltmesaPost', 4, 6), label: 'Rosa Benavides looks worried', hint: 'at the Saltmesa Trading Post', npc: { name: 'Rosa Benavides', role: 'townswoman', seed: 'rosa-benavides' } },
    summary: 'Jack Ransome\'s sister has put a price on Eli\'s head.',
    summaryDone: (f) => (f.m5_pike === 'spare' ? 'Got Wendell Pike back from Lottie Ransome\'s men at the Stone Arch.' : 'Beat the bounty hunters Lottie Ransome sent down the Saltmesa road.'),
    story: (f) => `Jack Ransome's sister Lottie rode into Saltmesa and put five hundred dollars on my head. ${f.m5_pike === 'spare' ? 'Her boys took Pike to the Stone Arch; I took him back.' : 'Her bounty men waited for me on the Saltmesa road. They waited a while.'} She means to hit the Saltmesa Mixed at the Halt.`,
    rewards: { money: 40, flags: { lottieKnown: true } },
    steps: [
      { id: 'meet', type: 'talk', text: 'Talk to Rosa', npc: 'rosa', tree: 'rn1_rosa', label: 'Talk to Rosa',
        setup: (ctx) => { const p = near('saltmesaPost', 4, 6)(); ctx.stage.spawn('rosa', { name: 'Rosa Benavides', role: 'townswoman', seed: 'rosa-benavides', at: beside(p) }); } },
      { id: 'branch', type: 'custom', tick: (ctx) => (ctx.flags.m5_pike === 'spare' ? 'arch' : 'road') },
      // ---- Pike lived: Lottie's boys took him to the Stone Arch
      { id: 'arch', type: 'ride', text: 'Ride to the Stone Arch and get Pike back', at: (ctx) => (ctx.data.arch ||= ctx.stage.place(`flat:${L.stoneArch.x + 20},${L.stoneArch.z - 15}`)), radius: 45, checkpoint: true,
        setup: (ctx) => {
          const S = ctx.stage, p = (ctx.data.arch ||= S.place(`flat:${L.stoneArch.x + 20},${L.stoneArch.z - 15}`));
          S.spawn('pike', { name: 'Wendell Pike', role: 'gentleman', hat: 'bowler', seed: 'wendell-pike', at: [p.x, p.z], start: 'cower', canSurrender: true });
          const gg = S.gang('lottieMen', [p.x + 6, p.z + 4], 4, { roles: ['outlawwoman', 'outlaw', 'outlaw', 'outlawwoman'], faction: 'cinder', weapon: ['repeater'], accuracy: 0.8 }, 8); // Part 26e: Lottie rides with women as well as men
          for (const n of gg) n.def.hostile = true;
        } },
      { id: 'archFight', type: 'kill', text: 'Take Pike back from Lottie\'s men', group: 'lottieMen', waypoint: false, onStart: (ctx) => ctx.stage.attack('lottieMen'), fail: (ctx) => (ctx.stage.get('pike')?.dead ? 'Wendell Pike was killed.' : null) },
      { id: 'pikeTalk', type: 'talk', text: 'See to Pike', npc: 'pike', label: 'Untie Pike',
        lines: [['pike', 'Rourke! Thank God. They meant to hang me at sundown, like... well. Like Samuel Hale.'], ['pike', 'Lottie wants my testimony gone more than she wants you. She talked of the Saltmesa Mixed: the railroad payroll rides in the baggage car at the Halt.']], next: 'done' },
      // ---- Pike is dead: bounty men on the road
      { id: 'road', type: 'ride', text: 'Ride the Saltmesa road (expect company)', at: at('road:saltmesaRoad:0.72'), radius: 35, checkpoint: true,
        setup: (ctx) => {
          const S = ctx.stage, p = S.place('road:saltmesaRoad:0.74');
          const gg = S.gang('hunters', [p.x + 18, p.z + 8], 2, { roles: ['outlawwoman', 'cowboy'], faction: 'outlaw', weapon: ['repeater'], accuracy: 0.85, bountyHunter: true }, 6);
          const boss = S.spawn('hunter', { name: 'Ambrose Tull, bounty man', role: 'cowboy', faction: 'outlaw', hostile: true, tag: 'hunters', at: [p.x + 22, p.z + 2], weapon: ['shotgun'], canSurrender: true, aggression: 0.5, health: 140 });
          for (const n of [...gg, boss]) if (n) n.def.hostile = true;
        } },
      { id: 'roadFight', type: 'kill', text: 'Deal with the bounty men', group: 'hunters', waypoint: false, onStart: (ctx) => { ctx.stage.attack('hunters'); ctx.stage.say('hunter', 'Eli Rourke! Five hundred dollars says you lie down.'); } },
      { id: 'hunterTalk', type: 'custom', text: '',
        start: (ctx, st) => {
          const h = ctx.stage.get('hunter');
          const lines = h && !h.dead ? [['hunter', 'All right, all right! It\'s Lottie\'s money. She\'s got eight men and she\'s going for the train at Saltmesa Halt. The payroll rides in the baggage car.']] : [['eli', 'A handbill with my face on it, and a note in a woman\'s hand: "Saltmesa Halt. The baggage car. L.R."']];
          ctx.stage.lines(lines).then(() => { st.done = true; });
        },
        tick: (ctx, st) => (st.done ? true : null) },
      talkStep('done', [['eli', 'The Saltmesa Mixed. Lottie Ransome means to finish what her brother started.']]),
    ],
  },
  {
    id: 'ransome2', title: 'The Saltmesa Mixed', kind: 'story', kicker: 'The Ransome Debt · II', requires: (f) => f.done_ransome1,
    giver: { at: platform('saltmesa', -6, -6), label: 'Wait for the train at Saltmesa Halt', hint: 'Saltmesa Halt', npc: { name: 'Station agent Hiram Coe', role: 'townsman' } },
    summary: 'Lottie Ransome means to rob the railroad payroll at Saltmesa Halt.',
    summaryDone: 'Kept Lottie Ransome\'s gang off the Saltmesa Mixed. She left a message: noon, at the old mission.',
    story: 'Lottie Ransome\'s gang hit the Saltmesa Mixed at the Halt for the railroad payroll. We held the baggage car. Lottie watched from the ridge and called me out: noon, at the old mission.',
    rewards: { money: 60, honor: 3 },
    steps: [
      { id: 'halt', type: 'ride', text: 'Ride to Saltmesa Halt', at: platform('saltmesa'), radius: 18, checkpoint: true,
        setup: (ctx) => { const p = platform('saltmesa', -6, -6)(); ctx.stage.spawn('agent', { name: 'Station agent Hiram Coe', role: 'townsman', at: [p.x, p.z] }); } },
      trainStep('train', 'saltmesa', 'Wait for the Saltmesa Mixed', (ctx) => {
        const p = platform('saltmesa', -3, 3)(); ctx.stage.spawn('messenger', { name: 'Express messenger', role: 'lawman', faction: 'ally', at: [p.x, p.z], weapon: ['shotgun'], health: 160 });
        ctx.stage.say('messenger', 'Payroll\'s aboard. Stay sharp, mister.');
      }),
      { id: 'raid', type: 'defend', text: 'Hold the platform', seconds: 60, group: 'raid', protect: 'messenger', at: platform('saltmesa'), radius: 80, clear: true, checkpoint: true, failText: 'The express messenger was killed.',
        setup: (ctx) => { if (!ctx.stage.get('messenger')) { const p = platform('saltmesa', -3, 3)(); ctx.stage.spawn('messenger', { name: 'Express messenger', role: 'lawman', faction: 'ally', at: [p.x, p.z], weapon: ['shotgun'], health: 160 }); } },
        during: waves('raid', platform('saltmesa'), { waves: 2, every: 26, size: 4, dist: 55, def: { roles: ['outlaw', 'outlawwoman', 'outlaw'], faction: 'cinder', accuracy: 0.8 }, lines: [['messenger', 'Riders! From the salt flat!'], ['eli', 'More behind the water tank!']] }) },
      { id: 'lottie', type: 'cutscene',
        setup: (ctx) => { const p = platform('saltmesa', 30, -40)(); ctx.stage.spawn('lottie', { ...LOTTIE, at: [p.x, p.z], mounted: true, weapon: ['rifle'] }); },
        shots: () => [
          { dur: 4.5, from: { rel: 'lottie', off: [2, 2.4, 5] }, look: { rel: 'lottie', off: [0, 1.8, 0] }, lines: [['lottie', 'You\'re good, Rourke. Jack said so, the night before you killed him.', 0.4]] },
          { dur: 4.5, from: { rel: 'eli', off: [-1.2, 1.8, -2.6] }, look: { rel: 'lottie', off: [0, 1.8, 0] }, lines: [['lottie', 'Noon, the day after tomorrow. The old mission. Come alone.', 0.4]] },
        ],
        onEnd: (ctx) => { const l = ctx.stage.get('lottie'); l?.moveTo?.(ctx.stage.place(`flat:${L.oldMission.x},${L.oldMission.z}`), 'gallop'); } },
      talkStep('note', [['eli', 'Noon at the old mission. She\'ll have friends there, whatever she says.']]),
    ],
  },
  {
    id: 'ransome3', title: 'Noon at the Old Mission', kind: 'story', kicker: 'The Ransome Debt · III', requires: (f) => f.done_ransome2,
    giver: { at: near('oldMission', -14, 10), label: 'Meet Lottie Ransome', hint: 'at the old mission, at noon' },
    summary: 'Lottie Ransome is waiting at the old mission.',
    summaryDone: (f) => (f.lottie === 'spared' ? 'Talked Lottie Ransome out of her brother\'s fight. She rode south.' : 'Lottie Ransome drew on me at noon. She was faster than Jack. Not fast enough.'),
    story: (f) => (f.lottie === 'spared' ? 'At noon at the old mission Lottie Ransome and I talked instead of drawing. She rode south for Mexico. Jack Ransome\'s war ended there.' : 'At noon at the old mission Lottie Ransome drew on me, with a rifleman on the ridge for luck. Neither of them walked away. The Ransome war is over.'),
    rewards: (f) => (f.lottie === 'spared' ? { honor: 6, money: 0 } : { money: 150 }),
    steps: [
      { id: 'ride', type: 'ride', text: 'Ride to the old mission', at: near('oldMission', -8, 6), radius: 40, checkpoint: true },
      { id: 'noon', type: 'custom', text: '', start: (ctx, st) => { setTime(ctx, 11.9, 'Noon').then(() => { st.done = true; }); }, tick: (ctx, st) => (st.done ? true : null) },
      { id: 'arrive', type: 'goto', text: 'Walk into the mission yard', at: near('oldMission', -4, 4), radius: 12, checkpoint: true,
        setup: (ctx) => {
          const S = ctx.stage, r = S.place(`flat:${L.oldMission.x + 28},${L.oldMission.z - 24}`);
          S.spawn('rifle', { name: 'Cinder rifleman', role: 'outlaw', faction: 'cinder', hostile: true, tag: 'ridge', at: [r.x, r.z], weapon: ['rifle'], accuracy: 0.9 });
        } },
      { id: 'sniper', type: 'kill', text: 'A rifle on the ridge: take him first', group: 'ridge', waypoint: false,
        onStart: (ctx) => {
          if (ctx.game.get('companions')?.has?.('hollis')) { ctx.stage.spawn('hollis', { name: 'Hollis Grant', role: 'gentleman', faction: 'ally', hat: 'cattleman', at: near('oldMission', -20, 12)(), weapon: ['rifle'] }); ctx.stage.say('hollis', 'Ridge, Eli! Two o\'clock! I\'d know that glint anywhere.'); }
          else ctx.stage.say('eli', 'A glint on the ridge. Come alone, she said.');
          ctx.stage.attack('ridge');
        } },
      { id: 'appear', type: 'custom', text: '',
        start: (ctx, st) => {
          const S = ctx.stage, m = near('oldMission', -4, 4)();
          S.spawn('lottie', { ...LOTTIE, at: [m.x + 9, m.z - 3], weapon: ['revolver'], health: 150, accuracy: 1.1 });
          S.after(0.4, () => camera(ctx, 'lottie'));
          S.lines([['lottie', 'Nice shooting. That was my cousin Abner. He never listened either.']]).then(() => { st.done = true; });
        },
        tick: (ctx, st) => (st.done ? true : null) },
      { id: 'talk', type: 'talk', text: 'Face Lottie Ransome', npc: 'lottie', tree: 'rn3_lottie', store: 'lottie', expect: ['duel', 'spared'], label: 'Face Lottie',
        setup: (ctx) => { if (!ctx.stage.get('lottie')) { const m = near('oldMission', -4, 4)(); ctx.stage.spawn('lottie', { ...LOTTIE, at: [m.x + 9, m.z - 3], weapon: ['revolver'], health: 150, accuracy: 1.1 }); } } },
      { id: 'branch', type: 'custom', tick: (ctx) => (ctx.flags.lottie === 'spared' ? 'gone' : 'duel') },
      { id: 'duel', type: 'duel', text: 'Duel Lottie Ransome', npc: 'lottie', skill: 0.86, title: 'Lottie Ransome', waypoint: false, next: 'end' },
      talkStep('gone', [['lottie', 'Tell Rosa I\'ll write.']], { onEnd: (ctx) => { const l = ctx.stage.get('lottie'); l?.moveTo?.(ctx.stage.place(`flat:${L.oldMission.x - 200},${L.oldMission.z + 150}`), 'run'); }, next: 'complete' }),
      talkStep('end', [['eli', 'Jack Ransome\'s war is over. Lord, I hope it\'s over.']]),
    ],
  },

  // ================================================================ The Sheriff's Markers
  {
    id: 'pruitt1', title: 'Faro Markers', kind: 'story', kicker: 'The Sheriff\'s Markers · I', requires: (f) => f.done_payroll && f.done_bell2,
    giver: { at: door('copperbell', 'church', 3), label: 'Reverend Marsh asks for a word', hint: 'at the church in Copperbell', npc: { name: 'Reverend Josiah Marsh', role: 'preacher', seed: 'josiah-marsh' } },
    summary: 'Sheriff Pruitt owes Crane\'s faro bank two thousand dollars. Crane owns him.',
    summaryDone: (f) => `Got Amos Pruitt's faro markers from Lucius Shade at the Brass Rail${f.pr1 === 'bought' ? ' for a hundred and fifty dollars' : f.pr1 === 'won' ? ' on one cut of the cards' : ' the hard way'}.`,
    story: (f) => `Reverend Marsh told me Crane owns Sheriff Pruitt through two thousand dollars of faro markers. ${f.pr1 === 'bought' ? 'I bought them from the dealer, Lucius Shade, for a hundred and fifty.' : f.pr1 === 'won' ? 'I cut the cards for them with Lucius Shade and drew the king of hearts.' : 'Lucius Shade wouldn\'t sell, so I took them past his bouncer.'} Now they're in my coat.`,
    rewards: { honor: 1, flags: { pruittMarkers: true } },
    steps: [
      { id: 'meet', type: 'talk', text: 'Talk to Reverend Marsh', npc: 'marsh', label: 'Talk to the reverend',
        lines: [['marsh', 'Amos Pruitt sat in my back pew on Sunday and didn\'t sing. A man who can\'t sing is carrying something.'], ['marsh', 'He owes Crane\'s faro bank two thousand dollars. The dealer at the Brass Rail, Lucius Shade, keeps the markers. As long as Crane holds them, Copperbell has no sheriff, only a dog on a chain.'], ['eli', 'And you want me to cut the chain.'], ['marsh', 'I want a sheriff, Eli. Pray about it. Then go to the Brass Rail.']],
        setup: (ctx) => { const p = door('copperbell', 'church', 3)(ctx.game); ctx.stage.spawn('marsh', { name: 'Reverend Josiah Marsh', role: 'preacher', seed: 'josiah-marsh', at: beside(p) }); } },
      { id: 'saloon', type: 'goto', text: 'Find Lucius Shade at the Brass Rail', at: at('saloon'), radius: 4, checkpoint: true,
        setup: (ctx) => {
          const b = ctx.stage.buildingInfo('copperbell', 'saloon'), p = b ? b.local.world(-2.5, 0.3, -2) : ctx.stage.place('saloon');
          ctx.stage.spawn('shade', { name: 'Lucius Shade', role: 'gambler', seed: 'lucius-shade', at: [p.x, p.z], hat: 'gambler', canSurrender: true });
          ctx.stage.spawn('bouncer', { name: 'Bram, the bouncer', role: 'thug', faction: 'blackstone', at: [p.x + 1.5, p.z + 1.2], health: 150, weapon: [] });
        } },
      { id: 'shade', type: 'talk', text: 'Talk to Lucius Shade', npc: 'shade', tree: 'pr1_shade', store: 'pr1', expect: ['bought', 'won', 'fight'], label: 'Talk to the faro dealer', setup: restage(['shade', 'bouncer'], 'saloon'),
        next: (ctx) => (ctx.flags.pr1 === 'fight' ? 'brawl' : 'markers') },
      { id: 'brawl', type: 'custom', text: 'Win the fight with Shade\'s bouncer',
        start(ctx, st) { const n = ctx.stage.get('bouncer'), so = ctx.game.get('social'); if (n && so) { so.startFight(n, false); st.n = n; } hint(ctx, 'fists', 'Left click punches, right click blocks, Space dodges.', 'Tap Fire to punch, Aim to block.', 'RT punches, LT blocks.'); },
        tick(ctx, st) {
          const so = ctx.game.get('social'), n = st.n; if (!n || n.dead) return true;
          if (so?.brawls?.has(n)) { st.on = true; return null; }
          if (!st.on) return null;
          return n.brain?.state === 'cower' || n.brain?.state === 'flee' || (n.entity?.health ?? 100) < 40 ? true : { fail: 'Bram knocked you flat.' };
        } },
      { id: 'markers', type: 'collect', text: 'Take Pruitt\'s markers', items: [{ at: (ctx) => { const s = ctx.stage.get('shade'), p = s?.position || ctx.game.player.position; return { x: p.x + 0.9, z: p.z - 0.6 }; }, label: 'Take the bundle of markers' }] },
      talkStep('done', [['eli', 'Two thousand dollars of Amos Pruitt, on cheap paper. Time the sheriff and I had a talk.']]),
    ],
  },
  {
    id: 'pruitt2', title: 'The Badge', kind: 'story', kicker: 'The Sheriff\'s Markers · II', requires: (f) => f.done_pruitt1,
    giver: { at: door('copperbell', 'sheriff', 4), label: 'Confront Sheriff Pruitt', hint: 'at the sheriff\'s office' },
    summary: 'Eli holds Sheriff Pruitt\'s faro markers. What he does with them decides what kind of sheriff Copperbell has.',
    summaryDone: (f) => (f.pruittFate === 'free' ? 'Burned Pruitt\'s markers and rode with him against Crane\'s men. Copperbell has a sheriff again.' : f.pruittFate === 'leash' ? 'Kept Pruitt\'s markers. The sheriff looks the other way for me now.' : 'Gave Pruitt\'s markers to Marshal Okafor. Deputy Ostrom wears the star.'),
    story: (f) => (f.pruittFate === 'free' ? `I burned Amos Pruitt's markers in his own stove. Then he and I rode out to Crane's camp on the estate road${f.dutchFate === 'release' ? ' and took Dutch Keller in for good' : ''}. Copperbell has a sheriff again.` : f.pruittFate === 'leash' ? 'I kept Amos Pruitt\'s markers. Now he\'s my dog instead of Crane\'s. I don\'t much like either of us for it.' : 'I gave Amos Pruitt\'s markers to Marshal Okafor. He went quietly. Nils Ostrom wears the star in Copperbell now.'),
    rewards: (f) => (f.pruittFate === 'free' ? { money: 30, flags: { pruittAlly: true } } : f.pruittFate === 'leash' ? { flags: { pruittBought: true } } : { money: 10, flags: { pruittRemoved: true } }),
    steps: [
      { id: 'talk', type: 'talk', text: 'Show Pruitt his markers', npc: (ctx) => ctx.game.get('npcs')?.byId?.get('pruitt') || ctx.stage.get('pruitt'), tree: 'pr2_pruitt', store: 'pruittFate', expect: ['free', 'leash', 'okafor'], label: 'Talk to the sheriff',
        waypoint: (ctx) => ctx.game.get('npcs')?.byId?.get('pruitt')?.position || door('copperbell', 'sheriff', 4)(ctx.game),
        setup: (ctx) => { const p = door('copperbell', 'sheriff', 4)(ctx.game); if (!ctx.game.get('npcs')?.byId?.get('pruitt')) ctx.stage.spawn('pruitt', { name: 'Sheriff Amos Pruitt', role: 'lawman', faction: 'law', at: beside(p), weapon: ['revolver', 'shotgun'] }); } },
      { id: 'branch', type: 'custom', tick: (ctx) => (ctx.flags.pruittFate === 'free' ? 'ride' : ctx.flags.pruittFate === 'leash' ? 'leashEnd' : 'okaforEnd') },
      { id: 'ride', type: 'ride', text: 'Ride with Pruitt to Crane\'s camp on the estate road', at: (ctx) => (ctx.data.camp ||= ctx.stage.place('flat:470,118')), radius: 45, checkpoint: true,
        setup: (ctx) => {
          const S = ctx.stage, c = (ctx.data.camp ||= S.place('flat:470,118')), p = door('copperbell', 'sheriff', 4)(ctx.game);
          S.spawn('sheriff', { name: 'Sheriff Amos Pruitt', role: 'lawman', faction: 'ally', seed: 'pruitt', at: [p.x + 2, p.z + 2], mounted: true, weapon: ['shotgun', 'revolver'], health: 220 });
          S.after(1, () => S.get('sheriff')?.moveTo?.(c, 'run'));
          S.fire(c, 1.4);
          const gg = S.gang('linecamp', [c.x + 4, c.z + 3], 4, { role: 'thug', faction: 'blackstone', weapon: ['repeater'], accuracy: 0.75 }, 8);
          for (const n of gg) n.def.hostile = true;
          if (ctx.flags.dutchFate === 'release') { const d = S.spawn('dutch', { name: 'Dutch Keller', role: 'thug', faction: 'blackstone', seed: 'dutch-keller', hostile: true, tag: 'linecamp', at: [c.x - 3, c.z + 5], weapon: ['shotgun'], health: 160, canSurrender: true }); if (d) d.def.hostile = true; }
        } },
      { id: 'fight', type: 'kill', text: 'Break up Crane\'s camp', group: 'linecamp', waypoint: false,
        onStart: (ctx) => { ctx.stage.attack('linecamp'); const s = ctx.stage.get('sheriff'); s?.brain?.fight?.(ctx.stage.alive('linecamp')[0]?.entity, ctx.stage.alive('linecamp')[0]?.position); ctx.stage.say('sheriff', ctx.flags.dutchFate === 'release' ? 'County sheriff! Dutch Keller, you\'re under arrest, and so is anybody standing near you!' : 'County sheriff! Throw down and nobody hangs today!'); } },
      talkStep('allyEnd', [['sheriff', 'Six years I\'ve been the judge\'s dog. Felt good to bite.'], ['sheriff', 'When it comes to it, Eli, tell the marshal the county sheriff stands with her.']], { next: 'complete' }),
      talkStep('leashEnd', [['eli', 'Pruitt will look the other way when I need him to. I paid two thousand dollars of someone else\'s debt for a crooked sheriff of my own.']], { next: 'complete' }),
      talkStep('okaforEnd', [['okafor', 'Faro markers. Of course it was faro. Amos, you\'ll ride to Fort Granger with me. Deputy Ostrom, you have the star.'], ['eli', 'Nils Ostrom. He\'ll do.']], {
        setup: (ctx) => { const p = door('copperbell', 'sheriff', 6)(ctx.game); ctx.stage.spawn('okafor', { ...OKAFOR, at: [p.x + 3, p.z + 1] }); },
        next: 'complete' }),
    ],
  },

  // ================================================================ The Courier
  {
    id: 'courier1', title: 'Stop the Presses', kind: 'story', kicker: 'The Courier · I', requires: (f) => f.done_paperLead,
    giver: { at: door('copperbell', 'newspaper', 3), label: 'Talk to the newspaper editor', hint: 'at the Copperbell Courier', npc: { ...JO } },
    summary: 'Crane\'s men smashed the Courier\'s press. A new one is waiting at Ironhorn Junction.',
    summaryDone: 'Brought the Courier\'s new press safe from Ironhorn Junction. Jo Hartley owes me a front page.',
    story: 'Crane\'s men smashed the Copperbell Courier\'s press for printing the price of beef. I brought Jo Hartley a new one off the freight at Ironhorn, past the men who\'d rather she stayed quiet.',
    rewards: { money: 30, honor: 2, flags: { courierPress: true } },
    steps: [
      { id: 'meet', type: 'talk', text: 'Talk to Jo Hartley', npc: 'jo', label: 'Talk to the editor',
        lines: [['jo', 'Jo Hartley, editor, printer and sweeper of glass. Crane\'s men took a sledge to my press last night because I printed what beef really sells for at the railhead.'], ['jo', 'A new press came in on the freight at Ironhorn Junction. If it doesn\'t reach me in one piece, the Courier\'s finished, and this county hears only what the judge tells it.']],
        setup: (ctx) => { const p = door('copperbell', 'newspaper', 3)(ctx.game); ctx.stage.spawn('jo', { ...JO, at: beside(p) }); } },
      { id: 'ride', type: 'ride', text: 'Ride to the freight platform at Ironhorn Junction', at: platform('ironhorn', -8, 6), radius: 20, checkpoint: true,
        setup: (ctx) => {
          const S = ctx.stage, st = station('ironhorn'), path = [[st.x - 8, st.z + 8], ...S.roadPath('junctionRoad', 1, 0), ...S.roadPath('saltmesaRoad', 0.17, 0)];
          const d = door('copperbell', 'newspaper', 6)(ctx.game); if (d) path.push([d.x, d.z]);
          S.wagon('press', { path, coach: false, color: 0x4a3a2a, driver: { key: 'teamster', name: 'Freight teamster', role: 'worker' }, gait: 1 }).stop();
        } },
      { id: 'load', type: 'collect', text: 'Load the press crates', items: [[-12, 10], [-14, 4]].map(([dx, dz]) => ({ at: platform('ironhorn', dx, dz), label: 'Heave the crate onto the wagon' })) },
      { id: 'escort', type: 'escort', text: 'Escort the press to Copperbell', wagon: 'press', checkpoint: true, lostText: 'The press wagon was wrecked.',
        onStart: (ctx) => { ctx.stage.wagons.get('press')?.go(); ctx.stage.say('teamster', 'Easy does it. That press weighs more than my mule.'); },
        during: (ctx, st) => {
          const S = ctx.stage, w = S.wagons.get('press'); if (!w) return;
          once(st, 'amb', () => w.i > w.path.length * 0.4, () => { w.stop(); const p = w.position, gg = S.gang('smashers', [p.x - 25, p.z + 22], 4, { role: 'thug', faction: 'blackstone', weapon: ['revolver'] }, 7); for (const n of gg) n.def.hostile = true; S.attack('smashers'); S.say('teamster', 'Riders! They\'re after the press!'); });
          once(st, 'go', () => st.amb && S.alive('smashers').length === 0, () => w.go());
        } },
      talkStep('done', [['jo', 'Look at her. Washington hand press, and not a scratch. Mr. Rourke, bring me a story worth the ink and I\'ll print it in letters a foot high.']], {
        setup: (ctx) => { if (!ctx.stage.get('jo')) { const p = door('copperbell', 'newspaper', 3)(ctx.game); ctx.stage.spawn('jo', { ...JO, at: beside(p) }); } },
        onStart: (ctx) => camera(ctx, 'jo') }),
    ],
  },
  {
    id: 'courier2', title: 'Extra!', kind: 'story', kicker: 'The Courier · II', requires: (f) => f.done_courier1 && (f.fieldBook || f.kitWitness || f.galeLetter),
    giver: { at: door('copperbell', 'newspaper', 3), label: 'Bring Jo Hartley a story', hint: 'at the Copperbell Courier', npc: { ...JO } },
    summary: 'Jo Hartley will print what Eli has found, if he keeps Crane\'s men off the press.',
    summaryDone: (f) => `The Courier printed an Extra: ${f.courierExtra === 'witness' ? 'Kit Larkin\'s account of the Hanging Oak' : f.courierExtra === 'letter' ? 'Gale\'s two-dollar letter to the judge' : 'Samuel Hale\'s notes on Blackstone\'s land buying'}.`,
    story: (f) => `Jo Hartley printed an Extra on the Copperbell Courier's new press: ${f.courierExtra === 'witness' ? 'what Kit Larkin saw at the Hanging Oak' : f.courierExtra === 'letter' ? 'Cornelius Gale\'s letter offering Judge Crane the Rourke ford at two dollars an acre' : 'Samuel Hale\'s notes showing Blackstone bought the railroad line before the route was public'}. Crane's men came to smash the press again and didn't.`,
    rewards: { money: 10, honor: 4 },
    steps: [
      { id: 'story', type: 'talk', text: 'Give Jo your story', npc: 'jo', tree: 'cr2_jo', store: 'courierExtra', expect: ['book', 'witness', 'letter'], label: 'Talk to Jo',
        setup: (ctx) => { const p = door('copperbell', 'newspaper', 3)(ctx.game); ctx.stage.spawn('jo', { ...JO, at: beside(p) }); } },
      { id: 'guard', type: 'defend', text: 'Guard the Courier while Jo prints the Extra', seconds: 55, group: 'press', at: doorAt('copperbell', 'newspaper', 6), radius: 60, clear: true, checkpoint: true, protect: 'jo', failText: 'Jo Hartley was killed.',
        setup: restage(['jo'], 'story'),
        onStart: (ctx) => { const j = ctx.stage.get('jo'); j?.brain?.set?.('cower'); },
        during: waves('press', doorAt('copperbell', 'newspaper', 6), { waves: 2, every: 24, size: 3, dist: 45, def: { weapon: ['revolver'] }, lines: [['eli', 'Here come the judge\'s boys with their sledges.'], ['jo', 'Keep them off my press!']] }) },
      talkStep('extra', [['jo', 'Hot off the platen. EXTRA. Three hundred copies, and the boys are already shouting it down the street.'], ['eli', 'Crane can buy a judge and a sheriff. Let\'s see him buy every reader in Ashwater County.']], { onStart: (ctx) => camera(ctx, 'jo') }),
    ],
  },
];

// ---------------------------------------------------------------- dialogue trees
export const STORY_TREES = [
  { id: 'sv1_ida', start: 'a', speakerName: 'Ida Lindqvist', nodes: {
    a: { speaker: 'npc', text: 'You\'re Rourke. The telegraph boy says you can shoot and you aren\'t on Crane\'s payroll. Both rare out here.', next: 'b' },
    b: { speaker: 'npc', text: 'Ida Lindqvist. I run the Ashwater and Southern\'s surveys. Somebody pulls up my stakes every night, and my last chainman isn\'t coming back.', choices: [
      { text: 'What happened to him?', next: 'c' },
      { text: 'What do you need?', next: 'd' },
    ] },
    c: { speaker: 'npc', text: 'Samuel Hale. They hanged him from the oak on the Saltmesa road and called him a rustler. Samuel never stole so much as a pencil from me.', next: 'd' },
    d: { speaker: 'npc', text: 'A man to hold the rod, drive the stakes and keep Blackstone\'s riders off me while I run the line west across the river. A dollar a day and my good opinion.', choices: [
      { text: 'I\'ll hold your rod, Miss Lindqvist.', next: 'yes', result: 'yes' },
      { text: 'West across the river? That\'s my father\'s land.', next: 'e' },
    ] },
    e: { speaker: 'npc', text: 'Then you\'ll want to see this more than anyone alive.', choices: [{ text: 'Where do we start?', next: 'yes', result: 'yes' }] },
    yes: { speaker: 'npc', text: 'At the ford below the Rourke place. Bring cartridges. I\'ll bring the coffee.', next: null },
  } },
  { id: 'sv2_dutch', start: 'a', speakerName: 'Dutch Keller', nodes: {
    a: { speaker: 'npc', text: 'All right, all right! The judge\'s man paid me ten dollars for the book. I never read it. I can\'t read!', choices: [
      { text: 'Ride and tell Crane I have it. And that I\'m coming.', next: 'free', result: 'release' },
      { text: 'The railroad has a lock-up at the section house. You\'re going in it.', next: 'jail', result: 'jail', honor: 2 },
    ] },
    free: { speaker: 'npc', text: 'You\'ll be sorry you didn\'t finish it, Rourke.', next: null },
    jail: { speaker: 'npc', text: 'The railroad bulls? Fine. Fine! Better them than you.', next: null },
  } },
  { id: 'sv3_walt', start: 'a', speakerName: 'Walt Talbot', nodes: {
    a: { speaker: 'npc', text: 'Railroad wants a strip across my quarter, Eli, and Blackstone\'s filed a lien saying I owe them for... I don\'t even know what for. Miss Lindqvist says sign today or lose it all.', next: 'b' },
    b: { speaker: 'npc', text: 'She\'s offering two ways. Sell the strip outright, cash now. Or lease it, and the railroad pays rent every year the trains run. What would your daddy do?', choices: [
      { text: 'Sell. Take the cash and rebuild before winter.', next: 'sell', result: 'sell' },
      { text: 'Lease it. Rent every year beats one payday.', next: 'lease', result: 'lease' },
    ] },
    sell: { speaker: 'npc', text: 'Cash it is. Nora\'s wanted a real stove since the day we married.', next: 'c' },
    lease: { speaker: 'npc', text: 'Rent every year. My boys\'ll thank you when I\'m gone.', next: 'c' },
    c: { speaker: 'npc', text: 'Only the ink needs drying now. And look there. Riders. Of course.', next: null },
  } },
  { id: 'sv4_gale', start: 'a', speakerName: 'Cornelius Gale', nodes: {
    a: { speaker: 'npc', text: 'Mr. Rourke. You\'ve been reading my mail. Very well. You\'ll find the company generous to men who understand business.', choices: [
      { text: 'A boy named Kit Larkin saw a man in a grey city coat at the Hanging Oak.', next: 'kit', condition: (g) => !!flagsOf(g).kitWitness },
      { text: 'You sold the route to Crane, and Samuel Hale hanged for knowing it.', next: 'b' },
    ] },
    kit: { speaker: 'npc', text: 'I never touched the rope. I never touched anything. I sat in my buggy. That\'s all I did. That\'s all.', next: 'b' },
    b: { speaker: 'npc', text: 'What do you want? Money? I have money.', choices: [
      { text: 'Marshal Okafor wants you. So do I, in irons.', next: 'expose', result: 'expose', honor: 4 },
      { text: 'Two hundred dollars, and you were never here.', next: 'squeeze', result: 'squeeze', honor: -4, action: (g) => g.sys('wallet').add(200, 'gale') },
      { text: 'Get on the next train and never come back to this county.', next: 'warn', result: 'warn', honor: 1 },
    ] },
    expose: { speaker: 'npc', text: 'You don\'t understand. Crane will have me killed before any trial.', next: null },
    squeeze: { speaker: 'npc', text: 'Two hundred. A bargain, Mr. Rourke. You\'d make a fine railroad man.', next: null },
    warn: { speaker: 'npc', text: 'The ten past four. I\'ll be on it. You\'ll never see me again.', next: null },
  } },
  { id: 'rn1_rosa', start: 'a', speakerName: 'Rosa Benavides', nodes: {
    a: { speaker: 'npc', text: 'Eli. Don\'t sit. Listen. Jack Ransome\'s sister rode in last night. Lottie. She drank one mescal and put five hundred dollars on your head.', next: (g) => (flagsOf(g).m5_pike === 'spare' ? 'pike' : 'road') },
    pike: { speaker: 'npc', text: 'And her boys took Wendell Pike out of my storeroom, where I was hiding him. They rode for the Stone Arch. If you want your witness alive, go now.', next: null },
    road: { speaker: 'npc', text: 'Three bounty men rode out on the Saltmesa road this morning to wait for you. They had your face on a handbill. A bad likeness. Handsomer.', next: null },
  } },
  { id: 'rn3_lottie', start: 'a', speakerName: 'Lottie Ransome', nodes: {
    a: { speaker: 'npc', text: 'You came. Jack said you would. Jack said a lot of things about you, Rourke, most of them the night before you killed him.', choices: [
      { text: 'Your brother drew on me at noon. He was slower. That\'s all there is.', next: 'draw', result: 'duel' },
      { text: 'Jack chose his road, Lottie. You don\'t have to ride it to the end.', next: 'talk', condition: (g) => honorOf(g) >= 25 },
    ] },
    draw: { speaker: 'npc', text: 'Then let\'s see who\'s slower today.', next: null },
    talk: { speaker: 'npc', text: 'Everybody in Saltmesa says you\'re a decent man. I hate that. I hate that it\'s true.', choices: [
      { text: 'Ride south. Mexico\'s big enough to start over in.', next: 'go', result: 'spared', honor: 5 },
      { text: 'Then we settle it the way Jack would have.', next: 'draw', result: 'duel' },
    ] },
    go: { speaker: 'npc', text: 'Don\'t you ever write me, Eli Rourke.', next: null },
  } },
  { id: 'pr1_shade', start: 'a', speakerName: 'Lucius Shade', nodes: {
    a: { speaker: 'npc', text: 'Mr. Rourke. Faro? No? Then you\'re here about the sheriff\'s paper. Two thousand dollars of Amos Pruitt in my strongbox, and the judge likes it there.', choices: [
      { text: 'I\'ll buy them. A hundred and fifty, cash.', next: 'buy', result: 'bought', condition: (g) => (g.sys('wallet')?.money ?? 0) >= 150, action: (g) => g.sys('wallet').spend(150, 'markers') },
      { text: 'Cut the cards for them. High card wins.', next: 'cut' },
      { text: 'I\'ll take them. Your man there can try to stop me.', next: 'fight', result: 'fight', honor: -1 },
    ] },
    buy: { speaker: 'npc', text: 'A hundred and fifty for two thousand. The judge will be furious. I find I like that.', next: null },
    cut: { speaker: 'npc', text: 'A sporting man. Very well. Cut.', next: () => (Math.random() < 0.5 ? 'win' : 'lose') },
    win: { speaker: 'npc', text: 'The king of hearts. ...Take them. I never could abide a winner.', choices: [{ text: 'Pleasure, Mr. Shade.', next: 'end', result: 'won' }] },
    lose: { speaker: 'npc', text: 'Seven of clubs. The house wins, Mr. Rourke. It always does. Run along.', choices: [{ text: 'The house is about to lose a tooth.', next: 'fight', result: 'fight', honor: -1 }] },
    fight: { speaker: 'npc', text: 'Bram. Show Mr. Rourke the door.', next: null },
    end: { speaker: 'npc', text: 'Do give the sheriff my regards.', next: null },
  } },
  { id: 'pr2_pruitt', start: 'a', speakerName: 'Sheriff Amos Pruitt', nodes: {
    a: { speaker: 'npc', text: 'Rourke. Whatever it is, I didn\'t see it and I wasn\'t there.', next: 'b' },
    b: { speaker: 'eli', text: 'Two thousand dollars in faro markers, Amos. Your name on every one.', next: 'c' },
    c: { speaker: 'npc', text: '...Where did you get those? Crane\'s had those since the spring of ninety-six. Since before your father died.', choices: [
      { text: 'Burn them. You\'re nobody\'s man now, Amos. Be the county\'s.', next: 'free', result: 'free', honor: 5 },
      { text: 'I\'ll keep them. You\'ll look the other way when I need you to.', next: 'leash', result: 'leash', honor: -4 },
      { text: 'Marshal Okafor gets these. The county gets a new sheriff.', next: 'okafor', result: 'okafor', honor: 2 },
    ] },
    free: { speaker: 'npc', text: 'Into the stove, then. ...There. Ride with me, Eli. There\'s a camp of Crane\'s on the estate road I\'ve been told not to see.', next: null },
    leash: { speaker: 'npc', text: 'So I\'m your dog now instead of his. Well. At least you\'re honest about it.', next: null },
    okafor: { speaker: 'npc', text: 'The marshal. ...Maybe that\'s right. Maybe I\'m tired. Tell her I\'ll come quiet.', next: null },
  } },
  { id: 'cr2_jo', start: 'a', speakerName: 'Jo Hartley', nodes: {
    a: { speaker: 'npc', text: 'The press is oiled and the type is sorted. Give me something Crane can\'t buy back, Mr. Rourke, and I\'ll put it in front of every reader in the county.', choices: [
      { text: 'Samuel Hale\'s notes: Blackstone bought the railroad line before the route was public.', next: 'book', result: 'book', condition: (g) => !!flagsOf(g).fieldBook },
      { text: 'Kit Larkin saw who paid for the rope at the Hanging Oak.', next: 'witness', result: 'witness', condition: (g) => !!flagsOf(g).kitWitness },
      { text: 'A letter from the railroad\'s land agent to Judge Crane, in his own hand.', next: 'letter', result: 'letter', condition: (g) => !!flagsOf(g).galeLetter },
    ] },
    book: { speaker: 'npc', text: '"LAND COMPANY KNEW THE RAILROAD\'S ROUTE." Oh, that will sell. That will sell to the last copy.', next: 'z' },
    witness: { speaker: 'npc', text: '"WITNESS NAMES THE MEN OF THE HANGING OAK." God keep that boy. We print his name only if he says so.', next: 'z' },
    letter: { speaker: 'npc', text: '"THE TWO-DOLLAR FORD: A RAILROAD MAN WRITES TO THE JUDGE." I\'ll set it in the big type.', next: 'z' },
    z: { speaker: 'npc', text: 'Crane will send men before the ink is dry. Watch the door while I run it off.', next: null },
  } },
];

/** Courier headlines for the threads (read by the newspaper, town/Activities.js). */
export function storyNews(f = {}) {
  const out = [];
  if (f.courierExtra === 'book') out.push(['EXTRA: LAND COMPANY KNEW THE RAILROAD\'S ROUTE', 'Notes kept by the late Samuel Hale show Blackstone Land & Cattle bought every parcel along the Ashwater & Southern\'s western line weeks before the route was made public.']);
  else if (f.courierExtra === 'witness') out.push(['EXTRA: WITNESS NAMES THE MEN OF THE HANGING OAK', 'A young man who held the horses that night will tell the circuit court who put the rope on Samuel Hale, and who paid for it.']);
  else if (f.courierExtra === 'letter') out.push(['EXTRA: THE TWO-DOLLAR FORD', 'A letter in the hand of the railroad\'s land agent offers Judge Crane the Rourke ford at two dollars an acre. The Courier prints it in full.']);
  if (f.done_survey3) out.push(['RAILROAD BUYS ITS WAY WEST', `The Ashwater & Southern has the Talbot strip under ${f.talbotDeal === 'lease' ? 'lease' : 'deed'}. Surveyors are at work west of the river.`]);
  if (f.galeFate === 'expose') out.push(['RAILROAD AGENT ARRESTED', 'Marshal Okafor holds Mr. Cornelius Gale of the A&S on charges of fraud. More are expected.']);
  if (f.done_ransome2 && !f.done_ransome3) out.push(['TRAIN RAID FOILED AT SALTMESA HALT', 'Riders said to follow a Miss Ransome were driven off the Saltmesa Mixed. The express company offers its thanks.']);
  if (f.pruittFate === 'okafor') out.push(['NEW SHERIFF FOR COPPERBELL', 'Deputy Nils Ostrom takes the star. Former Sheriff Pruitt has gone to Fort Granger in the marshal\'s company.']);
  else if (f.pruittFate === 'free') out.push(['SHERIFF RAIDS LAND COMPANY CAMP', 'Sheriff Pruitt and a deputized citizen broke up a Blackstone camp on the estate road. The Courier is astonished.']);
  return out;
}
