# Sundown Trail — Game Build Kit

Oct 27, 2026 · @Aamir

## How this kit works

You build Sundown Trail, an original open-world western inspired by Red Dead Redemption 2, one part per chat, and every part drops into the same folder. Claude makes everything in code: mid-poly models, smooth procedural animation, special effects, sound and a generative score. The world, characters and music are original, so you can share or publish the game.

The kit has three pieces. The **GAME\_BIBLE.md** tab is the single source of truth: story, world, rules, numbers, and the technical contract that lets parts built weeks apart fit together. **PROGRESS.md** is a log in your project folder that grows by one entry per part, and the **Part Prompts** tab holds the 17 build steps plus helper prompts for bugs, tuning and continuing.

Divide and conquer works because of the architecture. Every system is its own module with a fixed API, the game loads whichever modules exist, and a missing one is replaced by a harmless fallback. So the game runs after every part, and merging a part means extracting its zip over your folder.

Target result: an installable Android and iOS game with a 2 × 2 km world, one town, two outposts, your ranch, seven story missions, side jobs, hunting and road encounters — about 4–6 hours of play.

## One-time setup

Setup takes about ten minutes and happens once. Create a folder called `sundown-trail`, save the GAME\_BIBLE.md tab into it as `GAME_BIBLE.md` (download the tab as Markdown, or copy-paste into a text file), and add an empty `PROGRESS.md`. Run `git init` there so you can roll back any part that goes wrong.

To play, open a terminal in the folder, run `python -m http.server 8000`, then visit `http://localhost:8000` (VS Code's Live Server works too). Double-clicking index.html usually fails, because browsers block ES modules on file:// URLs. You need internet the first time Three.js loads from its CDN; Part 16 bundles it locally for offline play.

Recommended: create a Claude Project called "Sundown Trail" and add GAME\_BIBLE.md and PROGRESS.md to its project knowledge. Every chat in that project then sees both files, so a session needs only the Session Starter and one Part prompt. Re-upload PROGRESS.md after each part.

## The loop for every part

Every part follows the same seven steps; big parts (4, 6, 7, 14, 15) may take two or three chats.

1. Open a new chat, inside your Claude Project if you made one.
2. Paste the Session Starter with the Part prompt under it. Attach GAME\_BIBLE.md, PROGRESS.md and the files on the prompt's "Attach" line.
3. Read Claude's short plan and say "go" or adjust it. Claude builds and hands you a zip such as `part-05-horse.zip`; if it splits the part into steps, reply exactly as it says, or use the Continue prompt in a new chat.
4. Extract the zip over the project folder and allow overwrites.
5. Open the part's test page in `/tests`, then the full game, and go through the acceptance checklist.
6. Broken? Paste the console error into the Bug Fix prompt. Works but feels flat? Use the Fun Pass prompt.
7. Append Claude's PROGRESS entry to PROGRESS.md and commit: `git add . && git commit -m "Part 5: horse"`.

Every three or four parts, run the Integration Check prompt, then the Bible Update prompt to fold decisions back into the Bible. After Part 0 you can reorder parts because missing systems fall back gracefully; audio (Parts 11–12) is the easiest to pull earlier if you want sound sooner.

## Session Starter

Paste this at the top of every build chat and put the Part prompt where the last line says.

```text
You are the lead developer, technical artist, animator, sound designer and composer for "Sundown Trail", an original open-world western for Android and iOS phones (a web game packaged as native apps, also playable in desktop browsers), inspired by the feel of Red Dead Redemption 2 (original world, characters and music; nothing copied from Rockstar). We build it one part per chat. Attached: GAME_BIBLE.md (single source of truth), PROGRESS.md (what already exists) and any existing files this part replaces or extends.

Rules for this session:
1. Follow GAME_BIBLE.md exactly: folder structure, System interface, module ids, public API names, event names, units and coding rules. If you need something it doesn't define, choose the simplest option that fits and record it in your PROGRESS entry.
2. Create every asset procedurally: in code (mid-poly geometry, canvas-drawn textures and normal maps, procedural animation, particle effects, Web Audio sound and music) or, per GAME_BIBLE §10 Assets, with a Blender script in tools/blender/ that bakes it into assets/ and has a code fallback. No libraries except the pinned Three.js.
3. Deliver complete files only. Never write "// ...rest unchanged". If you change an existing file, deliver its entire new version.
4. Other parts may not exist yet. Reach other systems only through game.sys('id'), which returns a fallback when a module is missing, so the game always runs.
5. Game feel matters as much as correctness. Tune numbers for fun and put every tunable in a TUNING object at the top of its file so the debug panel can expose it.
6. Start with a plan of 15 lines or fewer (files, key decisions, risks) and wait for me to say "go". If the part is too big for one reply, the plan splits it into numbered steps; end each step by telling me exactly what to type to continue.
7. Check your work before delivering: syntax-check every JS file with Node, unit-test pure logic where you can, and re-read your code against the API contract.
8. Package all new and changed files in a zip that mirrors the project folder (for example part-05-horse.zip) so I can extract it over the project root. If you can write directly into my project folder, write the files in place instead.
9. Finish with: (a) merge steps, (b) how to test (test page path, controls, debug commands), (c) the acceptance checklist, (d) a PROGRESS.md entry in a code block: what was built, files, public API, events emitted and listened to, tunables, known issues, and hooks left for later parts.

10. Mobile-first: every feature must work with the touch controls in Bible §9 and fit the phone performance budget in §11, while keyboard, mouse and gamepad keep working. Animation must look smooth at a locked 30 fps, and every special effect goes through game.sys('vfx').

Build this part:
[paste the Part prompt here]
```

## Build order

Tick each part off as it lands; the text after the colon is what you can do once it is merged.

- [ ] Part 0 — Foundation & architecture: walk a placeholder around a test world, with menus, saves and the debug panel
- [ ] Part 1 — Terrain & world layout: explore the full 2 km map of mountains, valley, river, badlands and roads
- [ ] Part 2 — Sky, light, weather, VFX & look: sunrises, golden hour, storms, god rays and the special-effects engine
- [ ] Part 3 — Vegetation, water & props: forests, wind in the grass, the river, fences, wagons and the ruined ranch
- [ ] Part 4 — Characters & animation: play as Eli, a mid-poly cowboy with smooth animation and a proper third-person camera
- [ ] Part 5 — The horse: ride, gallop, whistle for and bond with Juniper
- [ ] Part 6 — Guns, combat & Focus: shooting range, weapon wheel, slow-motion Focus, fists and lasso
- [ ] Part 7 — NPCs, AI, law & wanted: bandit camp fights and lawmen who hunt you
- [ ] Part 8 — Interaction, dialogue & honor: greet, antagonize or rob anyone; honor changes the world
- [ ] Part 9 — Copperbell & outposts: a living town with saloon, shops, sheriff and hotel
- [ ] Part 10 — Wildlife, hunting, survival & camp: track, hunt, cook and camp under the stars
- [ ] Part 11 — Sound effects & ambience: every gunshot, hoofbeat, bird and thunderclap
- [ ] Part 12 — Adaptive music: an original score that follows what you do
- [ ] Part 13 — Ranch, economy & companions: rebuild the Rourke ranch and recruit companions
- [ ] Part 14 — HUD, map & menus: parchment map, minimap, satchel, journal and settings
- [ ] Part 15 — Missions, story & encounters: the full story, side jobs, duels and road encounters
- [ ] Part 16 — Save, performance, polish & release: installable Android and iOS builds you can share

## Android and iOS

Yes — it installs on phones as a real app once Part 16 packages it. Until then you build and test in a desktop browser, where every change shows instantly, and Part 16 wraps the same files with Capacitor into native Android and iOS projects. To play on your phone before then, keep the server running on your laptop and open `http://<your-laptop-IP>:8000` in the phone's browser on the same Wi-Fi.

|  | Android | iPhone |
| --- | --- | --- |
| Build tool | Android Studio, free on Windows, Mac or Linux | Xcode, which runs only on a Mac (or a cloud Mac build service) |
| Install on your own phone | Over USB from Android Studio, or the APK file | From Xcode with a free Apple ID; the app expires after 7 days |
| Publish to the store | Google Play developer account, one-time fee | Apple Developer Program, yearly fee |

A free route for both: host the game on GitHub Pages and install it from the browser (Chrome's "Install app" on Android, Safari's "Add to Home Screen" on iPhone); Part 16 adds the manifest and offline cache for this. Phones are weaker than laptops, so the Bible sets a phone performance budget and every part must work with touch controls.

## Where everything else lives

The spec and the prompts have their own tabs. GAME\_BIBLE.md is the full game spec to save as GAME\_BIBLE.md, and Part Prompts holds the 17 build prompts plus helper prompts for bugs, tuning and long parts.
