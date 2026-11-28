/**
 * Kiku Morimoto (Part 19): an original character drawn in an anime style, a swordswoman from Meiji Japan who came
 * west with the railroad and drifts around Ironhorn Junction. Her talk carries the game's nods to films, games and
 * anime (listed in src/data/references.js) and a few easy Japanese phrases, each with its reading and meaning.
 * `face` on a node sets the speaker's expression while the line plays (real people only). Original writing.
 */
export const kikuMeet = {
  id: 'kiku_meet', start: 'hello', speakerName: 'Kiku Morimoto',
  nodes: {
    hello: { speaker: 'npc', face: 'smile', text: '「こんにちは。」 Konnichiwa. ...Forgive me. Good afternoon, stranger. You walk like a man who has been somewhere he did not choose.', next: 'eli' },
    eli: {
      speaker: 'eli', text: '...',
      choices: [
        { text: 'Konnichiwa. You\'re a long way from home.', next: 'home' },
        { text: 'That\'s a sword, not a six-shooter.', next: 'sword' },
        { text: 'Teach me a word or two of your language?', next: 'lesson' },
        { text: 'Heard any good stories on the road?', next: 'tales' },
        { text: 'Just passing through.', next: 'bye' },
      ],
    },
    home: { speaker: 'npc', face: 'sad', text: '「遠い国から来ました。」 Tooi kuni kara kimashita: "I came from a far country." My father was one of seven ronin who once held a farming village against forty bandits. Only three walked away. When swords were forbidden, I followed the iron road. It only ever goes west.', next: 'home2' },
    home2: { speaker: 'npc', face: 'smile', text: 'Seven strangers defending people who could not pay them. I hear your country tells the same story with guns. Perhaps every country does.', next: 'eli' },
    sword: { speaker: 'npc', text: 'A sakabatō, a reverse blade. The edge faces me. It can stop a man without ending him.', next: 'sword2' },
    sword2: {
      speaker: 'eli', text: '...',
      choices: [
        { text: 'A strange promise to keep out here.', next: 'promise' },
        { text: 'Out here a man who won\'t kill gets killed.', next: 'killed' },
      ],
    },
    promise: { speaker: 'npc', face: 'smile', text: 'Every promise is strange until you keep it long enough. Then it is only who you are.', next: 'eli', honor: 0 },
    killed: { speaker: 'npc', face: 'angry', text: 'Then I will be killed slowly. I am very fast.', next: 'eli' },
    lesson: { speaker: 'npc', face: 'smile', text: 'Good. 「ありがとう」 arigatō: thank you. 「さようなら」 sayōnara: goodbye. 「がんばって」 ganbatte: do your best. Now you.', next: 'lesson2' },
    lesson2: {
      speaker: 'eli', text: '...',
      choices: [
        { text: 'Arigatō, Kiku-san.', next: 'welcome', honor: 1 },
        { text: 'Ganbatte... to both of us.', next: 'both' },
        { text: 'Sayo... nara? Did I say it right?', next: 'right' },
      ],
    },
    welcome: { speaker: 'npc', face: 'smile', text: '「どういたしまして。」 Dō itashimashite: "you are welcome." Your accent is terrible. It is a very good start.', next: 'eli' },
    both: { speaker: 'npc', face: 'surprise', text: 'Ha! Yes. 「いっしょにがんばろう」 issho ni ganbarō: "let us do our best together." You learn quickly for a cowboy.', next: 'eli' },
    right: { speaker: 'npc', face: 'smile', text: 'Sayōnara. Long "o". Like the wind going round the water tower. Again tomorrow, and the day after. That is how a language is learned: a little, every day.', next: 'eli' },
    tales: { speaker: 'npc', text: 'The road is full of stories. Which one?', next: 'tales2' },
    tales2: {
      speaker: 'eli', text: '...',
      choices: [
        { text: 'The most dangerous man you\'ve heard of.', next: 'redcoat' },
        { text: 'Bounty hunters.', next: 'riverboat' },
        { text: 'Outlaws.', next: 'journal' },
        { text: 'Anything about wolves?', next: 'wolf' },
      ],
    },
    redcoat: { speaker: 'npc', face: 'surprise', text: 'A gunman in a red coat, they said, with sixty billion dollars on his head. Whole towns fall down around him. And in all those ruins, not one man killed. I would like to meet him.', next: 'tales2b' },
    riverboat: { speaker: 'npc', face: 'smile', text: 'Four of them and a dog, on an old riverboat named after a kind of jazz. Very good at catching men. Very bad at keeping the money. Always hungry. "See you around," they say, as if they mean it.', next: 'tales2b' },
    journal: { speaker: 'npc', face: 'sad', text: 'A big outlaw with a cough, coming down from the snow with a journal full of drawings. He rode the whole territory trying to do one good thing before the end. People say he managed it.', next: 'tales2b' },
    wolf: { speaker: 'npc', face: 'surprise', text: 'Up where the snow never leaves, the trappers speak of a white wolf, bigger than any dog, alone. An old traveler from across the sea told me there was once a swordsman called the White Wolf, too. I have only seen its tracks. Wider than my hand.', next: 'tales2b' },
    tales2b: {
      speaker: 'eli', text: '...',
      choices: [
        { text: 'Another one.', next: 'tales2' },
        { text: 'Let me ask you something else.', next: 'eli' },
        { text: 'I should go.', next: 'bye' },
      ],
    },
    bye: { speaker: 'npc', face: 'smile', text: '「さようなら。」 Sayōnara. Kenji-san at the Grey Wolf pours real tea, if you tire of whiskey. And if the wolves sing tonight, keep your fire high.', next: null },
  },
};
