import { maeIntro } from './mae.js';
import { lostTraveler, preacher, coinToss } from './strangers.js';
import { kikuMeet } from './kiku.js';

/** Every dialogue tree shipped with the game, registered by the 'dialogue' system at start. Parts 9–15 add more. */
export const DIALOGUES = [maeIntro, lostTraveler, preacher, coinToss, kikuMeet]; // kikuMeet: Part 19
export { maeIntro, lostTraveler, preacher, coinToss, kikuMeet };
