import { WORLD } from './world.js';

/**
 * Part 26d: Sigrun Vik and her bowed lyre (a tagelharpa), on the Singing Stone above the Greywind Lumber Camp.
 * Her father fells timber at the camp; her farmor (grandmother) carried the lyre from Valdres. She plays from morning
 * until the small hours, and the mountain answers. She knows the old song of the mare, the night visitor who sits on
 * sleepers and drinks their bad dreams: the first word in Ashwater County of Somna.
 * Pure data: the place, the tunes (her own, written for the game) and what she says. src/world/Bard.js plays it all.
 */
const S = WORLD.locations.singingStone;
const C = WORLD.locations.lumberCamp;

/** She faces down the mountain toward the camp (a human faces −Z turned by yaw, as NPC.js turns them). */
export const BARD_YAW = Math.atan2(-(C.x - S.x), -(C.z - S.z));

export const BARD = Object.freeze({
  id: 'sigrun', name: 'Sigrun Vik', x: S.x, z: S.z, yaw: BARD_YAW,
  hearing: 140, // metres: how far the lyre carries (the score falls silent inside this)
  drone: [50, 57], // the two open strings, D3 and A3
});

/**
 * Her tunes: notes are [MIDI, beats] (0 = a rest). Each bar holds `beats` beats; the drone sounds under every bar.
 * The Long Winter: a slow ballad in D minor. Halling from Valdres: a leaping dance, D with a sharp fourth.
 * The Mare's Song: the old song of the night visitor, slow, with the half-step that makes the hair stand up.
 */
export const TUNES = Object.freeze({
  winter: {
    name: 'The Long Winter', bpm: 66, beats: 3, notes: [
      [69, 2], [67, 1], [65, 2], [64, 1], [62, 3], [60, 1], [62, 1], [64, 1],
      [65, 2], [67, 1], [69, 3], [70, 1], [69, 1], [67, 1], [69, 3],
      [72, 2], [70, 1], [69, 2], [67, 1], [65, 1], [64, 1], [62, 1], [64, 3],
      [65, 1], [64, 1], [62, 1], [60, 2], [62, 1], [62, 3], [0, 3],
    ],
  },
  halling: {
    name: 'Halling from Valdres', bpm: 112, beats: 2, notes: [
      [62, 0.5], [66, 0.5], [69, 0.5], [66, 0.5], [64, 0.5], [66, 0.5], [67, 1],
      [69, 0.5], [71, 0.5], [69, 0.5], [67, 0.5], [66, 0.5], [64, 0.5], [62, 1],
      [62, 0.5], [66, 0.5], [69, 0.5], [74, 0.5], [72, 0.5], [71, 0.5], [69, 1],
      [68, 0.5], [69, 0.5], [71, 0.5], [69, 0.5], [66, 0.5], [64, 0.5], [62, 1],
      [74, 0.5], [72, 0.5], [71, 0.5], [69, 0.5], [71, 0.5], [72, 0.5], [74, 1],
      [76, 0.5], [74, 0.5], [72, 0.5], [71, 0.5], [69, 1], [68, 0.5], [69, 0.5],
      [71, 0.5], [69, 0.5], [68, 0.5], [66, 0.5], [64, 0.5], [66, 0.5], [68, 1],
      [69, 0.5], [66, 0.5], [64, 0.5], [66, 0.5], [62, 1.5], [0, 0.5],
    ],
  },
  mare: {
    name: "The Mare's Song", bpm: 54, beats: 4, notes: [
      [62, 2], [63, 1], [62, 1], [60, 3], [58, 1], [57, 4],
      [58, 1], [60, 1], [62, 2], [63, 2], [65, 1], [63, 1], [62, 4],
      [69, 2], [67, 1], [65, 1], [67, 1], [65, 1], [63, 2], [62, 2], [60, 1], [58, 1], [57, 4],
      [62, 1], [63, 1], [65, 2], [63, 1], [62, 1], [60, 2], [58, 2], [57, 2], [62, 4],
    ],
  },
});

/** What she says. The dialogue system reads the tree; Bard.js fills in the actions (a tune to play, the story flag). */
export function bardTree(play) {
  return {
    id: 'sigrun', start: 'hello',
    nodes: {
      hello: { speaker: 'npc', text: (g) => (g.get('missions')?.flags?.metSigrun ? 'You came back up. The stone likes company.' : 'Shh. Listen. Hear it? The mountain plays the tune back to me, a little late, like an old man.'),
        onEnter: (g) => { const f = g.get('missions')?.flags; if (f) f.metSigrun = true; },
        choices: [
          { text: 'What is that you play?', next: 'lyre' },
          { text: 'Who are you?', next: 'who' },
          { text: 'Play me something.', next: 'request' },
          { text: 'Any stories from up here?', next: 'mare' },
          { text: 'I\'ll leave you to it.', next: 'bye' },
        ] },
      lyre: { speaker: 'npc', text: 'A tagelharpa. Pine box, a window for the hand, three strings of horsehair, and a bow. My farmor carried it from Valdres in a flour sack. The strings came from our old mare, Blakken. She would kick you, but she sang well.', next: 'more' },
      who: { speaker: 'npc', text: 'Sigrun Vik. My father fells timber down at the camp, and I cook for twenty men who say they are not hungry and then eat everything. When the pots are clean I come up here.', next: 'more' },
      request: { speaker: 'npc', text: 'Which one?',
        choices: [
          { text: 'Something slow.', next: 'play', action: () => play('winter'), result: 'winter' },
          { text: 'Something to dance to.', next: 'play', action: () => play('halling'), result: 'halling' },
          { text: 'The old song. The one about the mare.', next: 'play', action: () => play('mare'), result: 'mare' },
        ] },
      play: { speaker: 'npc', text: 'Sit, then. Snow is soft enough.' },
      mare: { speaker: 'npc', text: 'Farmor said there is a night visitor. The mare. She comes in through the keyhole and sits on the chest of a sleeper and drinks the bad dreams out of him. Not wicked, farmor said. Only hungry.', next: 'mare2' },
      mare2: { speaker: 'npc', text: 'The men say a woman in grey walks above the tree line some nights. In the morning nobody remembers what they dreamed. And they say Mr. Crane slept badly for years, and then one week he slept like a child. Make of that what you like.',
        onEnter: (g) => { const M = g.get('missions'); if (M?.flags && !M.flags.heardOfTheMare) { M.flags.heardOfTheMare = true; g.get('hud')?.journal?.addStory?.('Sigrun Vik, up on the Singing Stone, told of the mare: a night visitor who sits on sleepers and drinks their bad dreams. A woman in grey has been seen above the tree line, and Crane, they say, slept badly for years, and then one week he slept like a child.'); } },
        choices: [
          { text: 'Play the mare\'s song.', next: 'play', action: () => play('mare'), result: 'mare' },
          { text: 'Something else.', next: 'more' },
        ] },
      more: { speaker: 'npc', text: 'Anything else, or may I play?',
        choices: [
          { text: 'What is that you play?', next: 'lyre' },
          { text: 'Play me something.', next: 'request' },
          { text: 'Any stories from up here?', next: 'mare' },
          { text: 'Play. I\'ll listen.', next: 'bye' },
        ] },
      bye: { speaker: 'npc', text: 'Ha det. Mind the ice on the way down.' },
    },
  };
}
