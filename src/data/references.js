/**
 * Nods and easter eggs (Parts 18 and 19). Small, original-text references to films, games and anime, and to things
 * Aamir likes, placed where they fit the world. Nothing here quotes or copies a work; each is a tip of the hat.
 * Swap or add entries freely: `where` says which file holds the text or content. The node tests check every
 * entry still points at something that exists.
 */
export const REFERENCES = Object.freeze([
  // ---- Part 18: things about Aamir
  { nod: 'Aamir', what: 'credits: design, direction, code, models, animation, effects, sound and music', where: 'src/ui/Menus.js' },
  { nod: 'Tezpur University', what: 'the fastest horse at the Copperbell stable is a thoroughbred named Tezpur', where: 'src/town/Shops.js', check: 'Tezpur' },
  { nod: 'wolves (Aamir loves them)', what: 'locomotive No. 60 "Grey Wolf" on the Saltmesa Mixed', where: 'src/transport/Trains.js', check: 'Grey Wolf' },
  // ---- Part 19: films, games and anime (Kiku Morimoto at Ironhorn Junction tells most of them)
  { nod: 'wolves + The Witcher (the White Wolf)', what: 'a rare white wolf roams the high snow at night; Kiku has heard of a swordsman called the White Wolf', where: 'src/wildlife/Animals.js', check: 'whiteWolf', dialogue: ['kiku_meet', 'wolf'] },
  { nod: 'Seven Samurai / The Magnificent Seven', what: "Kiku's father was one of seven ronin who held a village against forty bandits", where: 'src/social/dialogues/kiku.js', dialogue: ['kiku_meet', 'home'] },
  { nod: 'Rurouni Kenshin', what: 'Kiku carries a reverse-blade sword (sakabatō) so she can stop a man without ending him', where: 'src/social/dialogues/kiku.js', dialogue: ['kiku_meet', 'sword'] },
  { nod: 'Trigun', what: 'the gunman in a red coat with sixty billion dollars on his head who never killed anyone', where: 'src/social/dialogues/kiku.js', dialogue: ['kiku_meet', 'redcoat'] },
  { nod: 'Cowboy Bebop', what: 'four bounty hunters and a dog on a boat named after a kind of jazz, always broke, always hungry', where: 'src/social/dialogues/kiku.js', dialogue: ['kiku_meet', 'riverboat'] },
  { nod: 'Red Dead Redemption 2', what: 'the big outlaw with a cough and a journal full of drawings, riding to do one good thing', where: 'src/social/dialogues/kiku.js', dialogue: ['kiku_meet', 'journal'] },
  { nod: 'anime', what: 'Kiku Morimoto herself: an original character drawn in a toon (anime) style', where: 'tools/blender/people.py', check: "'kiku'" },
  { nod: 'learning Japanese', what: 'Kiku teaches Eli arigatō, sayōnara, ganbatte and dō itashimashite, with readings and meanings', where: 'src/social/dialogues/kiku.js', dialogue: ['kiku_meet', 'lesson'] },
]);
