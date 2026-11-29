/**
 * Courtship (Part 23): June Whitfield, who gave up the Copperbell wire to live on the ranch, and Marshal Ruth Okafor,
 * the federal law in Ashwater County. Original writing. Affection runs 0–100; a stage is reached by affection and,
 * from courting on, by something that happened (a first evening out, a kiss, a ring). Eli courts one at a time.
 */
export const STAGES = Object.freeze([
  { key: 'stranger', name: 'Acquainted', min: 0 },
  { key: 'friend', name: 'Friends', min: 15 },
  { key: 'courting', name: 'Courting', min: 35, needs: 'dated' },
  { key: 'sweetheart', name: 'Sweethearts', min: 60, needs: 'kissed' },
  { key: 'engaged', name: 'Engaged', min: 0, needs: 'ring' }, // the proposal itself wants affection 80
  { key: 'married', name: 'Married', min: 0, needs: 'wed' },
]);
export const stageIndex = (key) => STAGES.findIndex((s) => s.key === key);

/** Things to give: sold at Kettle & Sons (and a ring from the jeweller's case at the bank, or one you found). */
/** Everything Eli might hand over (gifts first). */
export const GIVEABLE = Object.freeze(['posy', 'chocolates', 'poems', 'ribbon', 'scent', 'silver_locket', 'pocket_watch', 'gold_pocket_watch', 'coffee', 'canned_peaches', 'ammo_repeater', 'chewing_tobacco']);
export const GIFT_ITEMS = Object.freeze({
  posy: { name: 'Posy of wildflowers', basePrice: 0.5 },
  chocolates: { name: 'Box of chocolates', basePrice: 2.5 },
  poems: { name: 'A book of poems', basePrice: 3 },
  ribbon: { name: 'Silk ribbon', basePrice: 1.5 },
  scent: { name: 'Bottle of scent', basePrice: 4 },
});

export const SUITORS = Object.freeze({
  june: {
    name: 'June Whitfield', short: 'June', role: 'townswoman', seed: 'june-whitfield', home: 'ranch',
    loves: ['poems', 'silver_locket'], likes: ['chocolates', 'ribbon', 'coffee', 'posy', 'canned_peaches'], dislikes: ['chewing_tobacco', 'scent'],
    perk: 'A wire from her old friends on the line every few days, with a little money in it',
    greet: ['Morning, Eli.', 'There you are.', "You've got road dust on your nose, did you know?", 'I was hoping you\'d come by.', 'Hello, you.'],
    talks: [
      { stage: 'stranger', line: "Do you know what I miss about the wire? Hearing the whole country talk at once. Out here it's just the wind.",
        choices: [["Wind's got plenty to say, if you listen.", 4, "Ha. Now you sound like Mae."], ["You could go back to it.", -1, "I could. I won't. I quit for a reason, Eli."], ["Tell me what the country was saying.", 6, "Mostly the price of wheat. And who married whom. I liked that part best."]] },
      { stage: 'stranger', line: 'My mother wanted me to marry a dentist in Baltimore. I wanted to see the West. I can tell you which one of us was right.',
        choices: [['Which one?', 3, "Ask me again in a year."], ['Baltimore must be missing you.', 5, "Baltimore never noticed I was there. That's the trouble with Baltimore."], ["Dentists are steady work.", 1, "So's a grave."]] },
      { stage: 'friend', line: "I read every word that came over that wire for four years. I never once read anything about a man taking his land back from a judge.",
        choices: [["Somebody has to go first.", 6, "That's what scares me. And what doesn't."], ["I'm not doing it for the newspapers.", 4, "I know. That's why I'd read it."], ["It isn't over yet.", 3, "No. Be careful, would you?"]] },
      { stage: 'friend', line: "I've never seen the ocean. Isn't that a thing? Born a day's ride from it, and I've never seen it.",
        choices: [["I'll take you. Someday.", 7, "Don't say it if you don't mean it, Eli Rourke."], ["Big and wet. You're not missing much.", 0, "You've no poetry in you at all."], ["The lake will have to do for now.", 5, "The lake will do fine. For now."]] },
      { stage: 'courting', line: "Hollis asked me if you were sweet on me. I told him to mind his coffee.",
        choices: [["Hollis should mind his coffee.", 3, "Is that a no?"], ["He's not wrong.", 8, "…Well. Good."], ["What did you want to tell him?", 6, "That it was none of his business. And that I hoped so."]] },
      { stage: 'sweetheart', line: "When I was small I used to make up telegrams from people who loved me. Short ones. Ten cents a word makes you choose.",
        choices: [["What would yours say?", 8, "\"Come home. Supper's on. Stop.\" That's all I ever wanted, really."], ['I\'d send you a long one.', 6, "You'd go broke."], ["You don't need to make them up now.", 9, "No. I don't, do I."]] },
    ],
    gifts: { loved: 'Oh — poems. Nobody ever gives a girl poems out here. I\'ll read you one tonight, if you\'ll sit still for it.', liked: "That's sweet of you. Thank you, Eli.", neutral: "Well — thank you. I'll find a use for it.", disliked: "Oh. That's — no. Thank you, but no." },
  },
  okafor: {
    name: 'Ruth Okafor', short: 'Ruth', title: 'Marshal', role: 'marshal', seed: 'okafor', home: 'copperbell',
    loves: ['pocket_watch', 'gold_pocket_watch'], likes: ['coffee', 'poems', 'chocolates', 'ammo_repeater'], dislikes: ['posy', 'scent', 'chewing_tobacco'],
    perk: 'Now and then she squares a small bounty with the county for you',
    greet: ['Rourke.', 'Mr. Rourke.', "Eli. You're keeping out of trouble, I hope.", 'There he is.', 'Eli.'],
    talks: [
      { stage: 'stranger', line: "Folks hear 'federal marshal' and expect a man with a mustache. I've had to arrest a few of them for being disappointed.",
        choices: [["I'd say you're an improvement.", 3, "Flattery. Noted."], ["What made you take the badge?", 6, "My father carried one in the Tenth Cavalry. I wanted to carry it somewhere that would let me."], ["Must be a hard road.", 4, "It is. I didn't take it for the easy part."]] },
      { stage: 'stranger', line: "I've ridden through eleven counties. Every one of them has a Crane. Not every one has a Rourke.",
        choices: [["Is that a compliment, Marshal?", 4, "It's an observation. Take it however you like."], ["I'm just a man who wants his land.", 5, "That's how it starts with most good men."], ["Maybe they need more Rourkes.", 2, "Lord help us."]] },
      { stage: 'friend', line: "My father's watch was taken off him at Fort Sill. A gold Waltham. I still look in every pawn case I pass.",
        choices: [["I'll keep an eye out.", 6, "…Thank you. I mean that."], ["Things come back, sometimes.", 4, "Sometimes. Not often."], ["A watch is just a watch.", -2, "Not to me, it isn't."]] },
      { stage: 'friend', line: "You ever think about what you'll do when this is all done? When the deed's back and Crane's in irons?",
        choices: [["Build something that lasts.", 7, "Good answer. I hope you do."], ["Sleep a week.", 3, "I'd join you. On the sleeping, I mean."], ["Depends who's still around.", 5, "I'm not going anywhere, if that's the question."]] },
      { stage: 'courting', line: "I don't do this, you know. Stand on courthouse steps talking to ranchers. People notice.",
        choices: [["Let them notice.", 8, "…All right. Let them."], ["I can come by less.", -3, "I didn't ask you to."], ["You like the noticing a little.", 5, "Don't push your luck, Rourke."]] },
      { stage: 'sweetheart', line: "When I was a girl my mother told me a woman with a badge would never have a home. I'd like to prove her wrong. Slowly.",
        choices: [["We've got time.", 8, "We do. For once."], ["There's room at the ranch.", 9, "Careful. I might take you up on that."], ["She doesn't know you.", 6, "No. She didn't."]] },
    ],
    gifts: { loved: "That's — that's a Waltham. Eli. Where did you — never mind. Never mind. Thank you.", liked: "Thoughtful. Thank you.", neutral: "I'll put it somewhere sensible. Thank you.", disliked: "I'd have no use for that, Eli. But I see the thought." },
  },
});

/** Evenings out. `at` names a place the romance system can find; `hours` is when; `cost` is Eli's to pay; `lines` are
 * per suitor ('her' is whoever's with him). */
export const DATES = Object.freeze({
  supper: { name: 'Supper at the Copperbell hotel', at: 'hotel', hours: [17, 22], cost: 3, minStage: 'friend',
    lines: { june: [['her', 'The roast is a crime and the coffee is worse. I love it.'], ['eli', "Best meal I've had since I came home."], ['her', "That's not saying much. Say something better."]],
      okafor: [['her', "I don't eat sitting down much. A marshal eats in the saddle, or not at all."], ['eli', 'Then tonight is a treat.'], ['her', "It's a treat. Don't go telling people I said so."]] },
    choices: [["You look fine tonight.", 6, 'Only fine?'], ['Tell me about where you grew up.', 8, 'Pull up your chair. It is a long story, and most of it is good.'], ['They burned the beans.', 2, 'They always burn the beans.']] },
  show: { name: 'A show at the opera house', at: 'opera', hours: [19, 23], cost: 2, minStage: 'friend',
    lines: { june: [['her', 'A man playing a woman playing a man. Copperbell has never had it so good.'], ['eli', 'I liked the part with the trained dog.'], ['her', 'You would.']],
      okafor: [['her', 'I arrested the leading man in Tucson once. He was better in the cells.'], ['eli', 'I liked the part with the trained dog.'], ['her', 'The dog was the only one who knew his lines.']] },
    choices: [["I liked watching you laugh.", 8, "Hush. You'll make me blush in public."], ['Same time next week?', 6, "If the dog's coming back."], ['I fell asleep.', 1, 'I know. You snore, Eli Rourke.']] },
  lake: { name: 'A ride out to the lake at sundown', at: 'lake', hours: [16, 20], cost: 0, minStage: 'friend',
    lines: { june: [['her', 'Look at it. The whole sky in the water, upside down.'], ['eli', 'My father brought me here to fish. Never caught anything.'], ['her', "Maybe you weren't trying very hard."]],
      okafor: [['her', 'Quiet. I forget what quiet sounds like, some weeks.'], ['eli', 'My father brought me here to fish. Never caught anything.'], ['her', 'Maybe the fish knew he was a Rourke.']] },
    choices: [["I was looking at the sky.", 7, "Mm. Like now."], ['Want to skip stones?', 5, "I'll beat you, you know."], ['We should head back before dark.', 2, "Always so sensible."]] },
  stars: { name: 'Stars from the ranch lookout', at: 'lookout', hours: [20, 26], cost: 0, minStage: 'courting',
    lines: { june: [['her', 'You can see more stars here than there are people in Baltimore.'], ['eli', "Pa used to say they're campfires. Folks waiting for the rest of us to ride in."], ['her', "That's the nicest thing I ever heard a Rourke say."]],
      okafor: [['her', "On the trail I'd lie awake and count them. It kept me from counting the miles."], ['eli', "Pa used to say they're campfires. Folks waiting for the rest of us to ride in."], ['her', "Then I hope they've kept some coffee on."]] },
    choices: [["Stay up here with me a while.", 8, "I wasn't planning on leaving."], ['That one there looks like a horse.', 5, "That one there looks like nothing at all. But all right."], ["It's getting cold.", 2, "Then sit closer."]] },
});

/** The proposal and the wedding vows (Eli's are chosen). */
export const VOWS = Object.freeze({
  proposal: { line: 'Eli? What is it — you look like a man about to draw.', yes: "Yes. Yes, you fool. Yes.", no: "Eli — ask me again when I'm sure of you. Not yet." },
  preacher: [['preacher', 'Dearly beloved. We are gathered here, in the sight of God and a good deal of Copperbell, to join this man and this woman.'],
    ['preacher', 'Eli Rourke. Do you take this woman, to have and to hold, in fair weather and foul, from this day on?']],
  eli: [['I do.', 0], ['I do. And then some.', 0], ["I've been doing since the day I met her.", 0]],
  her: (short) => [['preacher', `And you, ${short}. Do you take this man, dust and debts and all?`], ['her', "I do. Heaven help me, I do."], ['preacher', 'Then by the power vested in me by the Territory and the Almighty, in that order — you may kiss the bride.']],
});

/** Affection for a gift: loved, liked, disliked or neither. */
export function giftReaction(suitor, item) {
  const S = SUITORS[suitor]; if (!S) return 'neutral';
  return S.loves.includes(item) ? 'loved' : S.likes.includes(item) ? 'liked' : S.dislikes.includes(item) ? 'disliked' : 'neutral';
}
export const GIFT_AFFECTION = Object.freeze({ loved: 12, liked: 7, neutral: 3, disliked: -4 });
/** The stage reached with this much affection and these flags ({ dated, kissed, ring, wed }). */
export function stageFor(affection, flags = {}) {
  let out = STAGES[0];
  for (const s of STAGES) if (affection >= s.min && (!s.needs || flags[s.needs])) out = s; else if (s.needs && !flags[s.needs]) break;
  return out.key;
}
