/**
 * The Twelfth Chair (Part 23b): jury service at the Copperbell courthouse, in homage to a certain 1957 courtroom
 * drama. Eleven men want to hang a boy from the Flats before supper; the twelfth chair is Eli's. Every line here is
 * written for this game. The nods are in the shape of it: the lone hand, the secret ballot, the old man who goes
 * first, the impatient man with a train, the room turning its back, the hard man with a son, the storm.
 *
 * The case — the County against Jeremiah "Jem" Calloway, 19, for the murder of Obadiah Snell, moneylender — has five
 * points, and each can be answered from the testimony if you listened:
 *   watch  · Snell's watch stopped at 10:20 by the bank (town, sun) clock; the westbound came in at 10:05 railroad time.
 *            Town clocks run 22 minutes ahead of the depot, so 10:20 town = 9:58 railroad: Jem was on the platform.
 *   print  · It rained hard till near eleven; a Prairie King print "sharp as a seal" was pressed after the rain stopped.
 *   bullet · Doc took a .44 ball out of Snell; Jem's Colt is a .45.
 *   threat · "You'll be in the ground…" — half the county owed Snell money and said worse.
 *   ran    · A nineteen-year-old from the Flats, deputies with rifles at dawn.
 * Pure data and logic (no three.js) so node tests can play the whole deliberation.
 */

export const TUNING = {
  patience: 3,   // wrong arguments before the foreman gives up and writes the judge
  stormAfter: 2, // the storm breaks after this many points are made (or when the room is at stormAt not guilty)
  stormAt: 4,
  harperAt: 6,   // the cattle buyer flips "to get it over with" when this many vote not guilty
  stokesAt: 8,   // the saloon keeper's rant comes when the room tips this far
};

export const G = 'G', NG = 'NG';

/** The twelve, in juror-number order. seat = index: the jury-box chair at trial and the chair at the table. */
export const JURORS = [
  { id: 'bell', no: 1, name: 'Horace Bell', role: 'gentleman', seed: 'jury-bell-2', what: 'the schoolmaster, foreman' },
  { id: 'purdy', no: 2, name: 'Ned Purdy', role: 'townsman', seed: 'jury-purdy-1', what: 'a clerk at the bank' },
  { id: 'cutter', no: 3, name: 'Royce Cutter', role: 'worker', seed: 'jury-cutter-1', what: 'runs the freight yard' },
  { id: 'lowell', no: 4, name: 'Arthur Lowell', role: 'gentleman', seed: 'jury-lowell-2', what: 'the county surveyor' },
  { id: 'ochoa', no: 5, name: 'Samuel Ochoa', role: 'cowboy', seed: 'jury-ochoa-3', what: 'a cowhand, raised in the Flats' },
  { id: 'treadwell', no: 6, name: 'Bill Treadwell', role: 'worker', seed: 'jury-treadwell', what: 'a teamster' },
  { id: 'harper', no: 7, name: 'Lyle Harper', role: 'rancher', seed: 'jury-harper-3', what: 'a cattle buyer with a train to catch' },
  { id: 'eli', no: 8, name: 'Eli Rourke', eli: true },
  { id: 'moss', no: 9, name: 'Jubal Moss', role: 'farmer', seed: 'jury-moss-2', what: 'an old prospector' },
  { id: 'stokes', no: 10, name: 'Virgil Stokes', role: 'bartender', seed: 'jury-stokes-8', what: 'keeps the Gilt Spur' },
  { id: 'bramwell', no: 11, name: 'Otto Bramwell', role: 'worker', seed: 'keeper:cb_gunsmith', what: 'the gunsmith' },
  { id: 'collier', no: 12, name: 'Fred Collier', role: 'townsman', seed: 'jury-collier-2', what: 'typesetter at the Courier' },
];
export const ELI_SEAT = 7;
export const BY_ID = Object.fromEntries(JURORS.map((j) => [j.id, j]));

/** Everyone else in the courtroom. Witnesses that already live in Copperbell borrow their own looks. */
export const COURT = {
  bray: { name: 'Judge Cornelius Bray', role: 'gentleman', seed: 'jury-bray-23' },
  marsh: { name: 'Gideon Marsh', role: 'gentleman', seed: 'jury-marsh-1' },
  dunmore: { name: 'Percival Dunmore', role: 'gentleman', seed: 'jury-dunmore' },
  jem: { name: 'Jem Calloway', role: 'cowboy', seed: 'jury-jem-357' },
  ada: { name: 'Ada Calloway', role: 'townswoman', seed: 'jury-ada' },
  haskell: { name: 'Abner Haskell', role: 'townsman', seed: 'jury-haskell' },
  okafor: { name: 'Marshal Ruth Okafor', role: 'marshal', seed: 'okafor' },
};
export const WITNESSES = {
  doctor: { name: 'Dr. Silas Abernathy', role: 'gentleman', seed: 'keeper:cb_doctor' },
  fenn: { name: 'Clara Fenn', role: 'townswoman', seed: 'jury-fenn-20' },
  tanner: { name: 'Lou Tanner', role: 'bartender', seed: 'keeper:cb_saloon' },
  tull: { name: 'Ambrose Tull', role: 'townsman', seed: 'jury-tull-1' },
  hale: { name: 'Deputy Hale', role: 'lawman', seed: 'deputy' },
  pruitt: { name: 'Sheriff Amos Pruitt', role: 'lawman', seed: 'pruitt' },
};
export const CROWD = [
  { role: 'townsman', seed: 'jury-crowd-0', name: 'Townsman' }, { role: 'townswoman', seed: 'jury-crowd-1', name: 'Townswoman' },
  { role: 'farmer', seed: 'jury-crowd-2', name: 'Farmer' }, { role: 'ranchwoman', seed: 'jury-crowd-3', name: 'Rancher\'s wife' },
];

// ------------------------------------------------------------------ the summons (talk step with the clerk)
/** The clerk of court serves the summons. Results: 'serve' (on to the trial) or 'later' (walked off; offered again). */
export function summonsTree(hour = 12) {
  const when = hour < 9 ? 'Court sits at half past nine.' : 'Court sits tomorrow, half past nine sharp.';
  return {
    id: 'jury_summons', start: 'a', speakerName: COURT.haskell.name,
    nodes: {
      a: { text: 'Mr. Rourke? Abner Haskell, clerk of the circuit court. This is for you.', choices: [{ text: 'What is it?', next: 'b' }] },
      b: { text: 'A summons. Jury service. One of the panel came down with the grippe, and your name came out of the box.', next: 'c' },
      c: { text: `The County against Jeremiah Calloway. Murder. ${when}`, choices: [
        { text: "I'll serve.", next: 'yes' },
        { text: "And if I'd rather not?", next: 'no' },
      ] },
      no: { text: "Then it's a forty-dollar fine, or three days as Sheriff Pruitt's guest. The county isn't asking, Mr. Rourke.", choices: [
        { text: "Then I'll serve.", next: 'yes' },
        { text: '(Walk away.)', next: null, result: 'later' },
      ] },
      yes: { text: 'Good man. Two dollars a day and mileage. Hats off in the courtroom, and the marshal holds your iron at the door.', next: null, result: 'serve' },
    },
  };
}

// ------------------------------------------------------------------ the trial (cutscene lines; who = stage key)
/** [who, text, at?] per shot. Witness lines are spoken by whoever is on the stand ('witness'). */
export const TRIAL = {
  oyez: [['haskell', 'Oyez, oyez. The circuit court for Ashwater County is now in session, Judge Cornelius Bray presiding.']],
  open: [['bray', 'Be seated. The County against Jeremiah Calloway, on a charge of murder. Mr. Marsh, for the county.']],
  marsh: [['marsh', 'Gentlemen. On the night of the fourteenth, in a cold rain, behind the Brass Rail Saloon, Obadiah Snell was shot dead.'], ['marsh', 'The county will show you who did it, and why.', 5]],
  doctor: [['witness', 'A forty-four calibre ball, under the heart. His watch broke when he fell. The hands stopped at twenty past ten.'], ['witness', 'The rain quit near eleven, while I was kneeling by him.', 5.5]],
  fenn: [['witness', 'Mr. Snell set his watch by the bank clock every morning on his way to the office. Regular as church.']],
  tanner: [['witness', "Two days before, that boy stood in my saloon and told Mr. Snell he'd be in the ground before he got the Calloway place."]],
  tull: [['witness', "He was hanging about my platform before ten. When the westbound came in — five past ten, railroad time; we don't keep the town's clocks — he tried to ride the blind baggage."], ['witness', 'I hauled him off myself.', 6.5]],
  hale: [['witness', 'Behind the Brass Rail, by the body, a boot print in the mud. Prairie King, star nails in the heel, same as the boy wears. Sharp as a seal in wax.'], ['witness', 'We went for him at first light. He went out the back window like a jackrabbit.', 6.5]],
  pruitt: [['witness', 'Found his Colt rolled up in his bedding. A forty-five. One chamber fired.']],
  sum: [['marsh', 'The westbound came in at five past ten. Snell died at twenty past. Fifteen minutes, gentlemen, to walk four hundred yards and kill a man. The county rests.']],
  dunmore: [['bray', 'Mr. Dunmore. For the defense?'], ['dunmore', '…The defense calls the defendant, Your Honor.', 2.6]],
  jem: [['jem', 'I was at the depot. I meant to ride to Fort Granger and find work. Mr. Tull put me off the train and I walked home in the rain. I never went near the Brass Rail.'], ['marsh', 'And what you said to Mr. Snell?', 7], ['jem', '…I said it. He was taking our place.', 9]],
  charge: [['bray', "Gentlemen of the jury. If you have a reasonable doubt of the defendant's guilt, you must acquit."], ['bray', 'Your verdict must be unanimous. A verdict of guilty carries the rope.', 5]],
  retire: [['okafor', 'The jury will retire.']],
};

// ------------------------------------------------------------------ the deliberation
/** Each point: a holdout states the county's case, then Eli answers. One answer is right; the others cost patience. */
export const POINTS = [
  {
    id: 'watch', topic: 'The watch that stopped at twenty past ten.',
    claim: [['cutter', "The westbound came in at five past ten. Snell's watch stopped at twenty past. Fifteen minutes and four hundred yards. That's arithmetic, Rourke."]],
    args: [
      { text: 'Maybe the watch ran slow.', reply: [['purdy', "It didn't. He set it at our counter every morning, by the bank clock. Six years I watched him do it."]] },
      { text: "Snell's watch kept bank time. The depot keeps railroad time. Who says those are the same clock?", good: true, reply: [
        ['lowell', '…They aren\'t.'],
        ['lowell', "Copperbell keeps the sun's time. The railroad keeps standard time, off the meridian. We're east of it. Every clock in town runs twenty-two minutes ahead of the depot."],
        ['bell', 'Twenty-two minutes. Then twenty past ten by the bank is…'],
        ['lowell', 'Two minutes short of ten by the railroad. Seven minutes before the westbound came in, with the agent swearing that boy was on his platform.'],
        ['cutter', "That's a trick of clocks."],
        ['bell', "It's a trick I teach the children every spring, Royce. I ought to be ashamed I didn't see it."],
      ], flips: ['lowell', 'bell'] },
      { text: 'The depot agent might have the hour wrong.', reply: [['harper', 'A railroad man, wrong about a train? They get docked for being a minute out.']] },
    ],
  },
  {
    id: 'print', topic: 'The boot print behind the Brass Rail.',
    claim: [['stokes', 'A Prairie King print by the body, and the boy wears Prairie Kings. What is there to talk about?']],
    args: [
      { text: 'Anybody could have walked back there that night.', reply: [['cutter', "Anybody could have. The boy's boots did."]] },
      { text: 'Deputy Hale is lying about that print.', reply: [['stokes', "Now you're calling a lawman a liar. On what, exactly?"]] },
      { text: 'It rained hard till near eleven. A print pressed at twenty past ten would have washed soft. That one was sharp.', good: true, reply: [
        ['moss', "He's right. Forty years I've tracked men and mules. A hard rain fills a fresh print and rounds the edges off. Sharp means it was pressed after the rain quit."],
        ['collier', "Sharp as new type. That's what Hale said. Like a seal in wax."],
        ['purdy', 'And after eleven there were a dozen men back there with lanterns. The deputy, the doctor, half the saloon…'],
        ['treadwell', "…And Kettle's sells Prairie Kings for four dollars. I've got a pair on my own feet."],
      ], flips: ['purdy', 'collier'] },
    ],
  },
  {
    id: 'bullet', topic: 'The bullet Doc Abernathy took out of Snell.',
    claim: [['harper', "Doc dug a ball out of him and the boy's Colt had a chamber fired. I'd call that the end of it."]],
    args: [
      { text: "Doc said a forty-four ball. The sheriff said Jem's Colt is a forty-five.", good: true, reply: [
        ['narr', 'Bramwell sets down his pipe.'],
        ['bramwell', 'Say that again.'],
        ['eli', "A forty-four out of Snell. A forty-five in Jem's bedroll."],
        ['bramwell', 'Nine years I sell guns in this town. A forty-four ball in a forty-five barrel goes down like a pea in a stovepipe. You could not hit a barn door at ten feet. Behind a saloon, in the dark, in the rain? No.'],
        ['bramwell', "That boy's pistol did not kill this man."],
      ], flips: ['bramwell'] },
      { text: 'Nobody saw Jem with a gun that night.', reply: [['cutter', 'Nobody saw anybody. It was pouring. The gun was in his bedroll.']] },
      { text: 'Maybe he fired that chamber at a coyote.', reply: [['stokes', "Sure he did. And I'm the Queen of Sheba."]] },
    ],
  },
  {
    id: 'threat', topic: 'What Jem said to Snell in the saloon.',
    claim: [['cutter', "\"You'll be in the ground before you get my mother's place.\" Lou Tanner heard it. The whole saloon heard it."]],
    args: [
      { text: "He didn't mean it.", reply: [['harper', "Somebody meant it. Snell's dead."]] },
      { text: "He'd probably been drinking.", reply: [['stokes', 'Tanner said sober as a parson. Which is worse, if you ask me.']] },
      { text: 'Snell held paper on half this county. How many men at this table ever wished him in the ground?', good: true, reply: [
        ['narr', 'Nobody answers. Then Treadwell clears his throat.'],
        ['treadwell', "I owed him forty dollars on my wagon. Last month I told him I'd see him in hell first. Said it on Main Street."],
        ['harper', '…He bought up my notes at forty cents on the dollar. I said a few things myself.'],
        ['treadwell', "Words are cheap, Royce. If they hanged a man for every one, there'd be nobody left to tie the knots."],
      ], flips: ['treadwell'] },
    ],
  },
  {
    id: 'ran', topic: 'Why Jem ran from the deputies.',
    claim: [['stokes', "Innocent men don't go out the back window when the law knocks."]],
    args: [
      { text: 'Maybe he was going for a lawyer.', reply: [['cutter', 'Out a window? At dawn? In his socks?']] },
      { text: "He's nineteen, from the Flats, and men with rifles came at dawn. What would you have done at nineteen?", good: true, reply: [
        ['ochoa', "I'd have run."],
        ['ochoa', "I did run, once. Nineteen, in the Flats, a deputy at the door at first light. I hadn't done a thing, and I knew it wouldn't matter. Down there the law doesn't knock to ask."],
        ['ochoa', "Running doesn't make that boy guilty. It makes him from the Flats."],
      ], flips: ['ochoa'] },
      { text: "Maybe he'd done something else he was scared of.", reply: [['harper', "Oh, that's a fine help, Rourke. Now he's guilty of two things."]] },
    ],
  },
];
for (const p of POINTS) p.flips = p.args.find((a) => a.good)?.flips || []; // who each point turns
export const POINT = Object.fromEntries(POINTS.map((p) => [p.id, p]));

export const LINES = {
  open: [
    ['bell', "Well, gentlemen. Let's see where we stand. With any luck we'll all be home for supper. Hands up for guilty."],
    ['narr', "Eleven hands. Harper's is up before Bell has finished asking."],
    ['bell', 'And not guilty?'],
  ],
  quick: [['narr', 'Your hands stay in your lap.'], ['bell', 'Twelve to nothing. Well. That was painless, gentlemen.']],
  alone: [
    ['narr', 'One hand. Yours.'],
    ['cutter', "Oh, for the love of — there's always one."],
    ['harper', "I've got the six-ten to Fort Granger, Rourke. You going to explain that to my buyers?"],
    ['bell', "Easy, Lyle. Mr. Rourke, do you really think the boy's innocent?"],
  ],
  hour: [['cutter', "An hour. Fine. I'll be watching that clock."]],
  ballot: [
    ['narr', "Bell tears a page from his ledger into eleven slips. They go round the table and come back folded, into Harper's hat."],
    ['bell', 'Guilty. Guilty. Guilty…'],
    ['bell', '…Guilty. And — not guilty.'],
    ['cutter', 'Who did that? Ochoa? It was you, wasn\'t it?'],
    ['ochoa', "Wasn't me, Cutter."],
    ['moss', "It was mine. The young man stood up alone against eleven of us. That's more sand than I had at his age. I'd like to hear what he's got."],
  ],
  lowered: [['narr', 'Your hand comes down.'], ['bell', 'Twelve to nothing, then. Well. That was painless, gentlemen.']],
  recap: [
    ['bell', "Then let's have it plain. From my notes."],
    ['bell', 'Snell was shot behind the Brass Rail. His watch broke when he fell and stopped at twenty past ten. He set it every morning by the bank clock.'],
    ['bell', 'The depot agent swears the boy was on his platform when the westbound came in: five past ten, by the railroad clock.'],
    ['bell', 'It rained hard till near eleven. Deputy Hale found a Prairie King print by the body, sharp as a seal. The boy wears Prairie Kings.'],
    ['bell', "Doc took a forty-four ball out of Snell. The sheriff found the boy's forty-five in his bedroll, one chamber fired."],
    ['bell', "Two days before, the boy told Snell he'd be in the ground. And when the deputies came at dawn, he ran."],
  ],
  resume: [['bell', 'Where were we. Mr. Rourke?']],
  heckle1: [['cutter', "That isn't an argument, Rourke. That's a wish."]],
  heckle2: [['harper', "Clock's running, Rourke. Some of us have trains."]],
  heckle3: [['stokes', "We could have been finished an hour ago."]],
  wobble: [['collier', '…You know, maybe I was hasty. Put me back down for guilty, Horace.'], ['bell', "Fred, you can't just —"], ['collier', 'I can. I just did.']],
  warn: [['bell', "Mr. Rourke, I'll be plain with you. Men are losing their patience. One more like that and I send a note to the judge."]],
  collierBack: [['collier', "All right, all right. Not guilty. Again. Don't look at me like that, Horace."]],
  mossLate: [['moss', "Put me down with the young man, Horace. I'd like to hear the rest before we hang anybody."]],
  storm: [
    ['narr', 'Thunder rolls down off the mesa. The windows go white, then black, and the rain comes all at once.', { fx: 'storm' }],
    ['moss', "Well. Nobody's going anywhere now."],
    ['harper', 'There goes my six-ten.'],
  ],
  harper: [
    ['harper', "Oh, the devil with it. Put me down not guilty. That's what you all want? Fine. Let's go home."],
    ['moss', "No. You don't get to do that."],
    ['moss', "You voted guilty because you were hungry. Now you vote not guilty because you're bored. It's a boy's neck, Mr. Harper, not a train ticket. Which is it?"],
    ['harper', "…I don't think he did it. All right? I don't think the kid did it."],
    ['moss', "Then that's your vote."],
  ],
  stokes: [
    ['stokes', "I don't understand you people. Eleven years I've kept a saloon at the edge of the Flats. You know what they are down there? Liars from the cradle."],
    ['stokes', 'They drink, they brawl, they breed like rabbits, and any one of them would cut your throat for a dollar and a bottle —', { fx: 'turnAway' }],
    ['narr', 'One by one, chairs scrape back. Bramwell stands and turns to the window. Then Ochoa. Then Bell.'],
    ['stokes', '— and you want to turn one loose on this town? What are you — listen to me. Listen —'],
  ],
  stokes2: [
    ['narr', 'Stokes looks round the table. Every back is turned. He sits down, very slowly.'],
    ['stokes', "…All right. Not guilty. Do what you want. I don't care anymore."],
    ['narr', 'The others take their seats again.', { fx: 'sitDown' }],
  ],
  cutter: [
    ['bell', 'Eleven to one, Royce.'],
    ['cutter', "Eleven soft-hearted — you're going to let him walk. A boy who'd say that to a man's face."],
    ['cutter', 'I had a boy. Sixteen, he sassed me, and I took the strap to him, and he ran. Clear to Kansas City. He wrote me twice. I burned both letters without opening them.'],
    ['cutter', 'They take everything you give them and then they spit on you, every one of them —'],
  ],
  cutterYes: [['narr', 'Cutter stares at the table for a long time.'], ['cutter', '…Not guilty.'], ['cutter', 'Not guilty. God help me.']],
  cutterNo: [['cutter', 'Damn you, Rourke. Damn every one of you. Guilty. Guilty till the sun comes up.'], ['bell', "Then we're hung. I'll write the judge."]],
  givein: [['bell', "You're changing your vote, Mr. Rourke?"]],
  giveHold: [['moss', "Then you'll go on without me. I'm not moving, Horace. Not guilty."], ['bell', "Then we're hung. I'll write the judge."]],
  gaveGuilty: [['narr', 'Nobody says anything. Bell writes it down.'], ['bell', "Twelve for guilty. I'll tell the marshal we're ready."]],
  deadlock: [['bell', "That's it, gentlemen. We're going round in circles. I'll send a note to the judge: we cannot agree.", { fx: 'hung' }]],
  deadlockAlone: [['cutter', "That's enough. Eleven to one, Rourke, and we'll sit here till the snow flies. Change your vote."]],
  hungNote: [['bell', "Then we're hung. I'll write the judge."]],
  endAcquitted: [['bell', 'Twelve. Not guilty.'], ['narr', 'Nobody speaks. Out over the mesa the storm is moving off east.']],
  endHung: [['narr', 'Bell folds the note and knocks on the door for the marshal.']],
  endGuilty: [['narr', 'Bell knocks on the door for the marshal. Nobody looks at anybody.']],
};
export const CHOICES = {
  raise: '(Raise your hand.)', keep: '(Keep your hands in your lap.)',
  hour: "I don't know. But a boy's neck ought to be worth an hour of our afternoon.",
  ballot: "Vote again, on paper, and leave me out of it. If it's still eleven, I'll sign with you.",
  lower: '(Lower your hand.)',
  turn: '(Stand, and turn your back on him.)', sitStokes: "Sit down, Mr. Stokes. You've said enough.",
  notYourSon: "It isn't your son in that chair, Mr. Cutter.", write: 'Write to him, Royce. While there\'s still an address.',
  cruel: "You'd hang this boy to get even with the other one.",
  giveIn: '(Give in. Change your vote.)', giveYes: 'Yes. Put me down for guilty.', giveNo: 'No. Not yet.',
  change: '(Change your vote.)', hold: 'No. Write your note, Bell.',
  coat: '(Hand Cutter his coat.)', leave: '(Leave him be.)',
};
const HUB = ["You've got the floor, Mr. Rourke. Where do you want to start?", 'Go on, then. What else is sticking in your craw?', "What's left, Mr. Rourke?"];

// ------------------------------------------------------------------ deliberation state and rules
export function newDeliberation() {
  const votes = {}; for (const j of JURORS) votes[j.id] = j.eli ? NG : G;
  return { votes, patience: TUNING.patience, raised: new Set(), events: new Set(), strikes: 0, queue: [], outcome: null, done: false, opened: false, wobble: false, ballot: false, log: [] };
}
export function tally(st) { let ng = 0; for (const v of Object.values(st.votes)) if (v === NG) ng++; return { ng, g: JURORS.length - ng }; }
export const othersNG = (st) => tally(st).ng - (st.votes.eli === NG ? 1 : 0);

/** Eli makes a point, well or badly. Returns what changed (for the lines that follow). */
export function applyArgument(st, pointId, good) {
  const p = POINT[pointId], out = { flipped: [], moss: false, collierBack: false, wobble: false };
  if (!p) return out;
  if (good) {
    st.raised.add(pointId);
    for (const id of p.flips) if (st.votes[id] === G) { st.votes[id] = NG; out.flipped.push(id); }
    if (st.votes.moss === G) { st.votes.moss = NG; out.moss = true; out.flipped.push('moss'); } // the old man goes first
    if (p.flips.includes('collier')) st.wobble = false;
    else if (st.wobble && st.votes.collier === G) { st.votes.collier = NG; st.wobble = false; out.collierBack = true; }
  } else {
    st.strikes++; st.patience = Math.max(0, st.patience - 1);
    if (st.votes.collier === NG && !st.wobble) { st.votes.collier = G; st.wobble = true; out.wobble = true; } // the typesetter blows with the wind
  }
  st.log.push(`${pointId}:${good ? 'good' : 'bad'}`);
  return out;
}

/** Room events, checked in order after every beat. */
export const EVENTS = [
  { id: 'storm', when: (st) => st.raised.size >= TUNING.stormAfter || tally(st).ng >= TUNING.stormAt },
  { id: 'harper', when: (st) => st.votes.harper === G && tally(st).ng >= TUNING.harperAt, apply: (st) => { st.votes.harper = NG; } },
  { id: 'stokes', when: (st) => st.votes.stokes === G && tally(st).ng >= TUNING.stokesAt, apply: (st) => { st.votes.stokes = NG; } },
  { id: 'cutter', when: (st) => st.votes.cutter === G && tally(st).ng === JURORS.length - 1 },
];
export const pendingEvent = (st) => EVENTS.find((e) => !st.events.has(e.id) && e.when(st)) || null;

const END = { acquitted: 'endAcquitted_0', hung: 'endHung_0', guilty: 'endGuilty_0' };
const voteText = (st) => { const t = tally(st); return `Show of hands, gentlemen. Guilty: ${t.g}. Not guilty: ${t.ng}.`; };
const hubText = (st) => HUB[Math.min(HUB.length - 1, st.raised.size === 0 ? 0 : st.raised.size < 3 ? 1 : 2)];

/**
 * The whole deliberation as one dialogue tree. Choices queue up the beats that follow; every chain ends in `route`,
 * which plays the queue, then any room event that is due, then the hub (or an ending).
 * @param {object} st newDeliberation() state (mutated as the player plays)
 * @param {{ who?: (id) => object|null, storm?: Function, turnAway?: Function, sitDown?: Function }} fx game hooks
 */
export function deliberationTree(st, fx = {}) {
  const nodes = {}, who = (id) => fx.who?.(id) || null, q = (...ids) => st.queue.push(...ids.filter(Boolean));
  const hook = (f) => (typeof f === 'function' ? () => f(st) : f === 'hung' ? () => { st.outcome = st.outcome || 'hung'; } : () => fx[f]?.(st));
  const mk = (spk, text, extra = {}) => {
    const { fx: f, ...rest } = extra, n = spk === 'eli' ? { speaker: 'eli', text } : spk === 'narr' ? { narrate: true, silent: true, text } : { speaker: BY_ID[spk]?.name || spk, who: who(spk), text };
    if (f) n.onEnter = hook(f);
    return Object.assign(n, rest);
  };
  const route = () => {
    if (st.queue.length) return st.queue.shift();
    if (st.outcome) return END[st.outcome];
    if (st.patience <= 0) return othersNG(st) > 0 ? 'deadlock_0' : 'deadlockAlone_0';
    const ev = pendingEvent(st);
    if (ev) { st.events.add(ev.id); ev.apply?.(st); return `${ev.id}_0`; }
    if (tally(st).ng === JURORS.length) { st.outcome = 'acquitted'; return END.acquitted; }
    return 'hub';
  };
  const chain = (key, lines, last = {}) => {
    lines.forEach(([spk, text, extra], i) => {
      const n = mk(spk, text, extra);
      if (i < lines.length - 1) n.next = `${key}_${i + 1}`; else Object.assign(n, { next: route }, last);
      nodes[`${key}_${i}`] = n;
    });
    return `${key}_0`;
  };
  const pick = (text, fn, extra = {}) => ({ text, next: route, action: () => fn?.(), ...extra });
  const done = () => { st.done = true; };

  // opening vote
  chain('open', LINES.open, { choices: [
    pick(CHOICES.raise, () => { st.opened = true; q('alone_0'); }),
    pick(CHOICES.keep, () => { st.opened = true; st.votes.eli = G; st.outcome = 'guilty'; q('quick_0'); }),
  ] });
  chain('quick', LINES.quick);
  chain('alone', LINES.alone, { choices: [
    pick(CHOICES.hour, () => q('hour_0', 'recap_0')),
    pick(CHOICES.ballot, () => { st.ballot = true; st.votes.moss = NG; q('ballot_0', 'recap_0', 'vote_0'); }),
    pick(CHOICES.lower, () => { st.votes.eli = G; st.outcome = 'guilty'; q('lowered_0'); }),
  ] });
  for (const k of ['hour', 'ballot', 'lowered', 'recap', 'resume', 'heckle1', 'heckle2', 'heckle3', 'wobble', 'warn', 'collierBack', 'mossLate', 'storm', 'harper', 'stokes2', 'cutterYes', 'cutterNo', 'giveHold', 'gaveGuilty', 'deadlock', 'hungNote']) chain(k, LINES[k]);
  chain('vote', [['bell', () => voteText(st)]]);

  // the hub: what to raise next
  nodes.hub = { speaker: BY_ID.bell.name, who: who('bell'), text: () => hubText(st), choices: [
    ...POINTS.map((p) => ({ text: p.topic, condition: () => !st.raised.has(p.id), next: `pt_${p.id}_0` })),
    { text: CHOICES.giveIn, next: 'givein_0' },
  ] };
  for (const p of POINTS) {
    chain(`pt_${p.id}`, p.claim, { choices: p.args.map((a, i) => pick(a.text, () => {
      const r = applyArgument(st, p.id, !!a.good);
      if (a.good) q(`good_${p.id}_0`, r.moss && 'mossLate_0', r.collierBack && 'collierBack_0', 'vote_0');
      else q(`bad_${p.id}_${i}_0`, `heckle${Math.min(st.strikes, 3)}_0`, r.wobble && 'wobble_0', st.patience === 1 && 'warn_0');
    })) });
    p.args.forEach((a, i) => chain(a.good ? `good_${p.id}` : `bad_${p.id}_${i}`, a.reply));
  }

  // room events (storm, harper, stokes2 chained above; stokes and cutter end in choices)
  chain('stokes', LINES.stokes, { choices: [pick(CHOICES.turn, () => q('stokes2_0'), { honor: 1 }), pick(CHOICES.sitStokes, () => q('stokes2_0'))] });
  chain('cutter', LINES.cutter, { choices: [
    pick(CHOICES.notYourSon, () => { st.votes.cutter = NG; q('cutterYes_0'); }, { honor: 1 }),
    pick(CHOICES.write, () => { st.votes.cutter = NG; q('cutterYes_0'); }, { honor: 1 }),
    pick(CHOICES.cruel, () => { st.outcome = 'hung'; q('cutterNo_0'); }),
  ] });

  // giving in, running out of patience
  chain('givein', LINES.givein, { choices: [
    pick(CHOICES.giveYes, () => { st.votes.eli = G; if (othersNG(st) === 0) { st.outcome = 'guilty'; q('gaveGuilty_0'); } else { st.outcome = 'hung'; q('giveHold_0'); } }),
    { text: CHOICES.giveNo, next: 'hub' },
  ] });
  chain('deadlockAlone', LINES.deadlockAlone, { choices: [
    pick(CHOICES.change, () => { st.votes.eli = G; st.outcome = 'guilty'; q('gaveGuilty_0'); }),
    pick(CHOICES.hold, () => { st.outcome = 'hung'; q('hungNote_0'); }),
  ] });

  // endings
  chain('endAcquitted', LINES.endAcquitted, { next: null, choices: [
    { text: CHOICES.coat, next: null, honor: 1, result: 'acquitted', action: done },
    { text: CHOICES.leave, next: null, result: 'acquitted', action: done },
  ] });
  chain('endHung', LINES.endHung, { next: null, result: 'hung', onEnter: done });
  chain('endGuilty', LINES.endGuilty, { next: null, result: 'guilty', onEnter: done });

  const start = st.outcome ? END[st.outcome] : !st.opened ? 'open_0' : 'resume_0';
  return { id: 'jury_deliberation', start, speakerName: 'The jury', nodes };
}

/** Every node id a tree refers to (static next strings and choice targets) — for tests. */
export function treeRefs(tree) {
  const refs = new Set();
  for (const n of Object.values(tree.nodes)) {
    if (typeof n.next === 'string') refs.add(n.next);
    for (const c of n.choices || []) if (typeof c.next === 'string') refs.add(c.next);
  }
  return refs;
}

// ------------------------------------------------------------------ verdict, the steps, the record
export const VERDICT = {
  ask: [['bray', 'Mr. Foreman. Has the jury agreed upon a verdict?']],
  acquitted: {
    foreman: [['bell', 'We have, Your Honor.']],
    read: [['bray', 'The jury finds the defendant, Jeremiah Calloway, not guilty. Mr. Calloway, you are discharged.']],
    react: [['ada', 'Oh, thank God. Thank God.'], ['jem', '…Thank you. Thank you, sirs.', 2.6]],
  },
  hung: {
    foreman: [['bell', 'We have not, Your Honor. We cannot agree.']],
    read: [['bray', 'Then I declare a mistrial. The defendant is remanded to the county jail, to be tried again at the spring term.']],
    react: [['jem', '…Again?'], ['ada', "Spring. Jem, it's only till spring.", 2]],
  },
  guilty: {
    foreman: [['bell', 'We have, Your Honor.']],
    read: [['bray', 'The jury finds the defendant, Jeremiah Calloway, guilty as charged. The sentence of this court is that you be hanged by the neck on Friday at sunrise.']],
    react: [['ada', 'No. No, he was at the depot. He was at the depot!'], ['jem', 'I never went near the Brass Rail. I never went near it.', 3]],
  },
  adjourn: [['bray', 'This court is adjourned.']],
};

/** Outside on the courthouse steps afterwards. [who, text] for stage.lines. */
export const OUTRO = {
  acquitted: [
    ['moss', 'Mister.'], ['eli', 'Mr. Moss.'],
    ['moss', 'I never did get your name.'], ['eli', 'Rourke. Eli Rourke.'],
    ['moss', "Jubal Moss. Forty years I've been reading tracks, Rourke. Never once read a room."],
    ['moss', "Rain's quitting. Go careful."],
    ['okafor', "Eleven men wanted their supper, Rourke. You kept them from it. I won't forget that."],
  ],
  hung: [
    ['moss', "They'll try him again in the spring. Twelve new men."], ['eli', "Maybe they'll listen better."],
    ['moss', 'Maybe. I never got your name.'], ['eli', 'Rourke.'], ['moss', 'Moss. Good night, Rourke.'],
    ['okafor', "A mistrial isn't nothing. It's a winter he gets to live."],
  ],
  guilty: [
    ['okafor', "You did what the law asked of you. That's what folks will say."],
  ],
};

export const SUMMARY = 'Jury service at the Copperbell courthouse: the County against Jem Calloway, for murder.';
export const SUMMARY_DONE = {
  acquitted: 'Twelve to nothing, not guilty. Jem Calloway walked out of the courthouse.',
  hung: 'A hung jury. Jem Calloway will be tried again in the spring.',
  guilty: 'Guilty. Jem Calloway was hanged on Friday at sunrise.',
};
export const STORY = {
  acquitted: 'I sat on a jury in Copperbell: the County against Jem Calloway, nineteen, from the Flats, for the murder of Obadiah Snell. Eleven men wanted him hanged before supper. By the time the storm blew over, twelve of us had voted him free. On the courthouse steps an old prospector named Moss asked my name.',
  hung: "I sat on a jury in Copperbell: the County against Jem Calloway, for the murder of Obadiah Snell. We couldn't agree. The judge declared a mistrial, and Jem went back to the cells to wait for the spring term and twelve new men.",
  guilty: 'I sat on a jury in Copperbell: the County against Jem Calloway, nineteen, from the Flats. We found him guilty inside the hour. They hanged him on Friday at sunrise. Nobody asked my name on the courthouse steps.',
};
export const REWARDS = { acquitted: { money: 2, honor: 10 }, hung: { money: 2, honor: 2 }, guilty: { money: 2, honor: -8 } };

/** The court docket's line for this case, before and after (Part 21's docket board). */
export function docketLine(outcome) {
  if (outcome === 'acquitted') return ['The County v. Jeremiah Calloway', 'murder · acquitted by the jury'];
  if (outcome === 'hung') return ['The County v. Jeremiah Calloway', 'murder · mistrial; to be tried at the spring term'];
  if (outcome === 'guilty') return ['The County v. Jeremiah Calloway', 'murder · guilty; sentence carried out'];
  return null;
}
