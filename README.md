# Sundown Trail

An original open-world western for Android, iOS and desktop browsers, inspired by the feel of Red Dead Redemption 2, built part by part. Everything (models, animation, effects, sound, music) is generated in code.

**Status:** Part 25e filled the world (a World density setting from Light to Max: more trees, brush, grass, props, people, animals, wagons; the presets default fuller) and fixed animals never respawning. Part 25d gave standing horses life (resting a hind leg, pawing, looking around). Part 25c replaced the horse's body with one sculpted in Blender (muscled shoulders, forearms, hindquarters and neck, a real head and hooves, baked normal and occlusion maps). Part 25b gave every person their own way of walking and standing (weight shifts, glances, fidgets, hands on hips, thumbs in the belt, arms crossed). Part 25a made the motion smooth and lifelike: a re-animated horse whose legs carry its body, with real knee, hock and hoof action in every gait; Eli's run, turns and duster; a steadier camera that can follow behind; and an end to a once-a-second stutter. Part 23 is complete: courting June or Marshal Okafor (23a), "The Twelfth Chair", a jury mission in homage to 12 Angry Men (23b), Devil May Cry nods (a style meter from D to SSS, can juggling with bullets, a strawberry sundae, "Jackpot.") (23c), the Long Rain from the FLOODGAME design (washed-out roads to mend, sandbags, barter while the ford is out, a horse whose trust decides whether it comes through a storm) (23d) and manners (hats off, guns away and no running where it matters) (23e). Before that, Part 24 remodelled the guns, the vehicles and now the small props in Blender, with real gun and vehicle physics, and Part 22 added the garage, the gunsmith's workbench and houses on your own land.

## Run it

1. Open a terminal in this folder and run `python3 -m http.server 8000` (on Windows: `python -m http.server 8000`).
2. Visit `http://localhost:8000`. The first load needs internet, because Three.js and the Rye font come from a CDN.
3. On your phone, connect to the same Wi-Fi and open `http://<your-laptop-IP>:8000` (`ipconfig` shows the IP on Windows). Hold the phone sideways.

Double-clicking `index.html` won't work: browsers block ES modules on `file://` pages.

The first launch generates the world (about 1–2 s on a laptop, longer on a phone) and caches it in the browser, so later launches load in a fraction of a second. After you extract a new part over the folder, press **Ctrl+F5** (Cmd+Shift+R on a Mac) once: `http.server` lets the browser keep old copies of changed files. If `python` isn't found on Windows, run the Python from your install by its full path, for example `& "$env:USERPROFILE\miniconda3\python.exe" -m http.server 8000`.

Useful extras:

- `http://localhost:8000/?debug=1` shows an FPS and draw-call overlay, the tuning panel (F1 or the Tune button) and console helpers such as `__game.debug.teleport(20, 8)` and `__game.debug.giveMoney(50)`.
- `http://localhost:8000/tests/test-core.html` drops you straight onto the old flat test ground with debug tools on. Nothing there is saved.
- `http://localhost:8000/tests/test-terrain.html` flies you over the world: fly or walk mode, a clickable minimap, wireframe and LOD colours, and noise sliders that regenerate the land.
- `http://localhost:8000/tests/test-sky.html` is the sky and weather lab: scrub the time of day, change the day length, pick any weather or let it run on its own, strike lightning, switch colour grades, Focus look, depth of field and quality, and fly to the valley, desert, highlands or lake.
- `http://localhost:8000/tests/test-world.html` tours the dressed world. You can jump to 13 places (forest, aspen stand, river, bridge, waterfall, lake, ranch ruin, Hanging Oak, mission, arch, cacti, telegraph road), fly or walk, change tree and grass density, wind and LOD distance, show LOD colours, and toggle trees, shrubs, grass, props and water. The readout shows draw calls and instance counts.
- `http://localhost:8000/tests/test-characters.html` is the people lab. Eli is playable on the flat test ground (WASD, Shift, C, Space, right click or the Aim button to aim), and twelve seeded townsfolk stand ahead. Pick one or all and press any state (walk, run, aim, reload, wave, punch, sit, sleep, skin, cook, death…). You can also send them walking in circles at any speed, show skeletons, hit boxes or forced LODs, add storm wind, and watch the blend weights and animation cost.
- `http://localhost:8000/tests/test-horse.html` is the horse lab: mount (E), ride (WASD, tap Shift to spur, Space to jump), whistle (H), auto-ride at any gait, play every action, swap coats, show the whole herd, add bond XP, and watch the live footfall diagram. Add `?world=1` to ride in the full world.
- `http://localhost:8000/tests/test-combat.html` is the practice range: bottles, paper targets out to 200 m, swinging gongs and three walking dummies. There are buttons for every weapon, fists, ammo and reset, toggles for aim assist, target lock, kill cam and Focus level 2, and a live readout of spread, accuracy and Focus.
- `http://localhost:8000/tests/test-ai.html` is the people lab: a Cinder camp with six bandits to assault and a street with townsfolk, the sheriff and a deputy. There are spawn buttons for every role (including a mounted rider), bounty hunters on demand, vision cones and brain-state labels, difficulty sliders and a live law readout (wanted level, witnesses, search circle).
- `http://localhost:8000/tests/test-social.html` is the street: Mae, Earl the drunk, a preacher, a lost traveler, a card sharp, a thug, the sheriff and townsfolk to greet, antagonize, defuse and rob. There is an honor slider, buttons to draw a gun or get wanted, and a dialogue playground where you can paste your own tree as JSON.
- `http://localhost:8000/tests/test-people.html` is the Part 19–20 lab: the whole Blender-made cast in a row (or a crowd of townsfolk with their own faces and colours). Pick one or all and press a state (walk, talk, aim, sit, death falls as a physics ragdoll…), a face (blink, mouthOpen, smile, sad, angry, surprise, pain) or dress them (coat, hat, beard, vest, bandana, shawl, apron); show skeletons or force a LOD. `__peopleCheck()` in the console reports every person's model, LODs, morphs, proportions and what they wear; `__dress({ coat: 'frock', hat: 'top' })` dresses them.
- `http://localhost:8000/tests/test-transport.html` is the Part 18 lab: the whole world with jumps to the depots, the trestle, Depot Street, the mine, a homestead, the lake landing and the engine yard; buttons to bring the train to you, board it, drive the engine, ride the steamer, catch the stage and fast-forward; a live readout of every train (signal block, speed, stop), the wagons and the steamer; and a self-check that runs it all and reports PASS or FAIL.
- `http://localhost:8000/tests/test-town.html` walks Copperbell standalone: teleport to any building or outpost, scrub the time to dusk, add money or pelts, give yourself a bounty, and watch the townsfolk's routines (the saloon fills in the evening). The readout shows draw calls, the zone you're in and the shop log.
- `http://localhost:8000/tests/test-hunting.html` is the hunting ground: a clearing in the pines with spawn buttons for every animal (single or a whole group), a wind arrow and wind slider, a pelt-quality and AI-state overlay, a hunting kit (bow, repeater, rolling-block, shotgun), make camp, empty the cores to test eating, and a time slider for wolves at night.
- `http://localhost:8000/tests/test-audio.html` is the soundboard. Click once to start the sound. It has every synthesized sound by group, gunshots fired in a canyon, mountains or a valley to compare the echoes, a sound circling you to test direction and distance, and an ambience mixer (biome, hour, weather, wind, indoors, a call now, the church bell). The readout shows voices (24 at most), rendering and the current mix.
- `http://localhost:8000/tests/test-music.html` is the score lab. Click once to start the sound. It has a button for every mood (or auto, to let the director choose), an intensity slider that adds and drops layers, stingers, a transition tester that swaps two moods every few bars, the main motif played on any instrument, and solo/mute per instrument. The readout shows the key, tempo, bar, chord, melody instrument and voices.
- `http://localhost:8000/tests/test-ranch.html` is the ranch: add money, open the ledger, pay for any work and skip to the next morning (or build everything at once, or go back to the ruin), recruit Hollis, June and Abel, scrub the time to evening for the fire, and teleport to the chopping block, the well, the hay and the corral for the chores. The readout shows income, what's built and pending, each companion's routine state and today's chores.
- `http://localhost:8000/tests/test-missions.html` is the mission bench: pick any story, side, job, bounty or stranger mission and start it, jump to any step, skip, complete, fail or abandon, set the branch flags and honor, mark the story done up to a chapter, die to test checkpoints, and trigger any of the twelve road encounters. The readout follows the running mission and the encounter timer.
- `http://localhost:8000/tests/test-photo.html` is the photo-mode bench: open photo mode, run a self-check that changes every option, takes a bordered photo and confirms everything is restored, and set the scene (time of day, rain, Copperbell, the High preset).
- `http://localhost:8000/tests/test-textures.html` shows every painted building and prop material on a block, lit low from the side, at Low, Medium or High texture detail, with paint time and memory. Drag to orbit, Close-up and Block ‹ › to look at one up close.
- `http://localhost:8000/tests/test-ui.html` is the interface bench: sliders for health, stamina, Focus and the cores, riding with the horse's rings, any weapon and its rounds, money and honor changes, wanted levels with the search circle, objective, notices, prompts and subtitles, waypoints with the GPS route, discover-all and a mission marker for the map, buttons for every screen (map, satchel, journal, pause, settings, save, load, credits, the touch editor, the title, death), interface size and colour-blind markers. Use your browser's device mode to try phone and 4K sizes.
- `http://localhost:8000/tests/test-vfx.html` is the effects gallery: it spawns every effect in front of the camera, toggles looping ones, and shows decals, trails, light flashes and screen shake. It also has a burst multiplier, quality switching and a live particle, draw-call and shader-program readout. The program count should not rise as you fire effects.
- Add `?nocache` to any URL to regenerate the world instead of loading the cached copy.

## Android app (Google Play)

The `android/` folder is an Android Studio project (plain Java) that wraps the game in a full-screen WebView app that plays offline: `com.theaamirsheikh.sundowntrail`, Android 8.0+ (minSdk 26), targeting API 36. Since Part 25f (version 1.1) it asks for internet access, used only for ads and gold packs.

- Every build copies `index.html`, `style.css`, `src/`, `assets/` and `vendor/` into the app, so you never copy game files by hand. `vendor/` holds three.js r160 and the Rye font for offline use; the website keeps using the CDN.
- The phone's back gesture opens and closes the pause menu (`window.sundownBack`); leaving the app saves and pauses (`window.sundownPause`).
- To build: open `E:\sundown-trail\android` in Android Studio, let it sync, press Run with a phone plugged in. For the Play Store, build a signed `.aab` (keep the `.jks` key outside this folder and never commit it).
- **android/ANDROID_RELEASE.md** is the full step-by-step guide: signing, the Play developer account, the 14-day closed test with 12 testers, and updates.
- `store/` has the listing text, icon, feature graphic and screenshots; `privacy.html` is the privacy policy (theaamirsheikh.com/sundown-trail/privacy.html).

## Story threads (Part 25g)

Besides the seven-chapter main story, `src/missions/missions/stories.js` holds five story threads (thirteen missions) that open as the story moves on and cross each other: The Survey Line (the railroad and why Crane wanted the ranch), Mercy's Reckoning (who paid for the rope at the Hanging Oak), The Ransome Debt (Jack's sister Lottie), The Sheriff's Markers (freeing or owning Sheriff Pruitt) and The Courier (the newspaper prints what you find). Choices carry across: what you do with Dutch Keller, Wendell Pike, Cornelius Gale and Sheriff Pruitt changes later missions, the courthouse siege, Okafor's arrest speech and the epilogue. To add a thread, copy a mission there, give it `kind: 'story'`, a `kicker`, and a `requires` that reads the flags of the missions it follows.

## The painted look (Part 26a)

Ashwater County is a lush painted western: green valleys with flower drifts, maples in red, orange and gold, white birches by the river, cumulus clouds, turquoise water and snowy peaks. The map (M) is painted from the world itself the first time it opens (`src/ui/PaintedMap.js`); its Style button switches to the old parchment. The look is tunable in the debug Tune panel (Clouds, Painted map, Vegetation, Grass, Sky); the terrain paint settings are `lush`, `paint` and `warm` in `src/world/terrain/Splat.js`.

## Falkenrath and the great falls (Part 26b)

Up the Greywind road the Ashwater drops about 80 m over a granite lip into a gorge. Beside the falls, on its crag, stands Falkenrath Castle, with the half-timbered town of Falkenrath below its gate and a suspension bridge across the gorge to the Falcon's Lookout. The castle and houses are modelled in Blender: `tools/blender/castle_kit.py` (run `build_castle()` inside Blender to re-export `assets/buildings/castle.sdk`) and `tools/blender/castle_materials.py` (`bake_castle()` for the slate, clay tile, granite and cobble textures). `src/town/CastleTown.js` puts it all together; `src/world/Waterfall.js` draws the falls.

## Jade Hollow (Part 26c)

North of Mirror Lake a trail climbs into Jade Hollow: a level valley floor of warm springs and tall bamboo, ringed by green walls and usually full of mist, with the Temple of the Quiet Rain in a walled courtyard at its head. The temple is modelled in Blender: `tools/blender/temple_kit.py` (run `build_temple()` inside Blender to re-export `assets/buildings/temple.sdk`) and `tools/blender/temple_materials.py` (`bake_temple()` for the glazed roof tiles). `tools/blender/export_blend.py` saves the castle and the temple, textured, as `.blend` files in `blender/`. The hollow's data (the bowl, the springs, the layout, the paths) is in `src/data/jadeHollow.js`; `src/world/JadeHollow.js` builds the temple, the paving, the steam, the drifting leaves and the mist.

## The bard of the Singing Stone (Part 26d)

Above the Greywind Lumber Camp, on a snowy ledge called the Singing Stone, Sigrun Vik plays her farmor's tagelharpa (a bowed lyre) from morning until the small hours; you can hear her from about 140 m away. Talk to her to ask for a tune or to hear the old story of the mare, the night visitor. Her tunes and lines are in `src/data/bard.js`; `src/world/Bard.js` gives her the lyre, the bow and the fur mantle, poses her hands, and plays the music from where she sits.

## The 1899 baddies (Part 26e)

Lottie Ransome and the outlaw women of her gang and the Cinder camp are Blender-made people like the rest of the cast (`tools/blender/people.py`: CAST entries `lottie`, `outlawwoman_a`, `outlawwoman_b`; run `build('lottie')` inside Blender to rebuild one). They add round tinted spectacles, hip chains, quilted leather coats and a shag cut to the pipeline. NPCs with the role `outlawwoman` wear them.

## Gold, the Trading Post and ads

**Gold** is the game's second currency, next to dollars. The purse is kept on the device outside the save slots (`sundown.gold.v1`), so a new game or a deleted save keeps it. Everything is tuned in `src/data/monetization.js` (packs, the reward video, the daily streak, what the trail pays) and `src/data/goldStore.js` (the goods).

- **Earning:** 20 per story mission (main story and story threads), 12 per side mission, 6 per job or bounty, 4 per road encounter, 10 for each place found for the first time (once per device), 3 for a three-star pelt (up to 10 a day), a daily reward (10, 12, 14, 16, 18, 20, then 40 on day 7 of a streak), and a reward video: 15 gold, up to 12 a day, 4 minutes apart.
- **Buying (Android app):** four gold packs through Google Play Billing (`gold_120`, `gold_650`, `gold_1400`, `gold_3600`). A pack is credited once per purchase token and then consumed, so a pack paid for while the app was closed arrives the next time it starts.
- **Spending (Trading Post, from the title or pause menu):** shortcuts (a pardon, ammunition, tonics, horse care, $75 of credit, gun parts), four outfits, four horses found nowhere else (buckskin quarter horse Dusty, appaloosa Spirit, black Friesian Nightshade, white Arabian Sultan) and four engraved guns.
- **Ads:** a banner on the title screen only, and the reward video the player chooses to watch. Nothing interrupts play. In the app they come from AdMob behind Google's consent form (`android/.../Monetization.java`, reached from the game as `window.SundownNative`, see `src/store/Native.js`); on the website from AdSense once `web.adsenseClient` is set. The ad ids are Google's test ids until you replace them: **android/ANDROID_RELEASE.md, section 10** walks through Play Console products, AdMob, consent and app-ads.txt.

## Controls

| Action | Keyboard and mouse | Touch | Gamepad |
| --- | --- | --- | --- |
| Look | Click the view, then move the mouse | Drag on the right half | Right stick |
| Move | WASD | Joystick on the left half | Left stick |
| Sprint | Shift | Push the joystick to its edge | L3 |
| Jump | Space | Jump button | A |
| Crouch | Ctrl | Crouch button | B |
| Interact / mount / dismount / doors / counters | E | Context button | X |
| Whistle for your horse | H | Horse button | Y |
| Feed or brush your horse | Q (at her head) | (not on touch yet) | Up |
| Social menu: greet, antagonize, defuse, rob | Hold Q facing someone, steer, release | Tap their name tag | Hold Up |
| Dialogue: continue, answer, leave | Space or click, 1–4, Esc | Tap | A, — , Start |
| Cinematic riding camera | Hold C | Cam button | Right |
| Aim / fire | Right / left mouse | Aim, Fire | LT / RT |
| Reload; shove (unarmed) | R | Reload (Shove while brawling; or tap the ammo) | RB |
| Holster or draw (holstered = fists) | X | — | Down |
| Focus (while aiming) | V | Focus | R3 |
| Weapon wheel | Hold Tab | Guns | Hold LB |
| Brawl: guard, punch (hold for heavy), dodge | Right mouse, left mouse, Space while guarding | Aim, Fire, Dodge | LT, RT, A |
| Lasso: hogtie, pick up, lay on horse | Aim + fire to throw, hold E to hogtie, E to carry | Aim, Fire, Use | LT, RT, X |
| Skin a carcass; sit at the fire, cook, sleep | E | Context button | X |
| Make or pack up camp | Hold B, or from the satchel | — (Part 14 adds the satchel button) | Left, then Make camp |
| Satchel: eat, drink, give the horse food | I | — | Left |
| Pause | Esc or P | Pause button | Start |
| Photo mode (free camera, filters, take a photo) | K, or Photo mode in the pause menu | Photo mode in the pause menu | Photo mode in the pause menu |
| Board a train, the stage or the steamer (at a stop; pay the fare) | E at a coach door, the stage door or the landing | Context button | X |
| Get off (when it has stopped) | E | Context button | X |
| Drive the traction engine: climb on, regulator, steer, whistle, step down | E at the footplate, W / S, A / D, H, E when stopped | Context button, joystick, Horse button | X, left stick, Y |
| Drive your buggy or steam runabout (Part 22): climb on, go and stop, steer, hurry, horn or holler, get down | E beside the seat, W / S, A / D, Shift, H, E when stopped | Context button, joystick, Hurry, Horn | X, left stick, L3, Y |
| Garage, gunsmith's bench, house plans (Part 22) | Services at the carriage or engine works; the workbench at Bramwell Gunsmith; E at a plot's flag or the ranch ledger | Tap | A |
| Court June or Marshal Okafor (Part 23): talk, give a gift, step out for the evening, propose | June: "Just us" in her conversation; Ruth: E on the courthouse porch or at the hotel | Context button | X |
| Serve on a jury (Part 23b): argue round the table, choose your words | Talk to the clerk of court at the courthouse steps; then the choice cards | Tap | A |
| Hat off / on (Part 23e: hats off in church, court, the undertaker's, school, the opera, the hotel and homes) | T, or E at the prompt | Context button | A at the prompt |
| Trick shooting (Part 23c): toss a tin can and keep it in the air with bullets | Satchel › Supplies › Toss it up and shoot, then aim and fire | Satchel, then Aim and Fire | Satchel, then LT and RT |
| A strawberry sundae (Part 23c) | E at the Ashwater Hotel's table for two | Context button | X |
| The Long Rain (Part 23d): sandbag the ranch doors, mend a washed-out road | E at the house or barn door (three sandbags from Kettle & Sons); E at the lumber by a washout | Context button | X |

All keys can be rebound in Settings.

**Texture detail** (Settings › Graphics, Part 16): Auto follows the quality preset (phones and tablets stay on Low). Medium and High paint the building and prop materials at 512 / 1024 px with grain and relief (normal and roughness maps), and use bigger atlases for people, horses, guns and plants. A change applies the next time the game loads. The High preset on a desktop also uses denser models for nearby people and horses and rounder props.

**In photo mode:** WASD move, drag to look, Space / Ctrl rise and sink, Shift faster, wheel zoom, Q / E tilt, F take, H hide the panel, Esc or K leave. Gamepad: sticks, LB / RB sink and rise, LT / RT zoom, A take, Y panel, D-pad left / right filter, up freeze, down hide Eli, B leave. Touch: drag the left of the screen to move and the right to look, pinch to zoom, ▲ ▼ rise and sink, ◉ take. With depth of field on (High), tap the scene to focus. Photos download as PNGs (phones that can share files open the share sheet).

## Building the next parts

Put `GAME_BIBLE.md` in this folder: download the GAME_BIBLE.md tab of the build-kit doc as Markdown. Then follow the build kit: one part per chat, extract each part's zip over this folder, test, append the PROGRESS entry and commit.

## Re-baking the Blender textures

The realistic ground textures in `assets/terrain/` come from `tools/blender/terrain_materials.py`. To change one, edit its recipe, then in Blender's Python console (or through Claude with the Blender MCP) run:

```python
ns = {}; exec(open(r"E:/sundown-trail/tools/blender/terrain_materials.py").read(), ns)
ns["bake_layer"]("dirt")   # or ns["bake_all"](); then ns["cleanup"]()
```

Each layer takes 5–30 s on the CPU. Then press Ctrl+F5 in the browser. Without `assets/`, the game falls back to textures painted in code; the terrain test page has a "Blender textures" switch to compare.

The steam-era materials and the hair (Part 18g) come from `tools/blender/vehicle_materials.py` the same way:

```python
ns = {"__file__": r"E:/sundown-trail/tools/blender/vehicle_materials.py"}
exec(open(ns["__file__"]).read(), ns)
ns["bake_material"]("brass")    # or ns["bake_all"](); paints, metals, boards, coach panels
ns["bake_hair"]("hair_fine")    # or "hair_coarse" for horse manes and tails
ns["cleanup"]()
```

It writes `assets/materials/<name>_albedo|normal|orm.webp` and `assets/hair/<name>_albedo|normal.webp`. Each material takes about 3 s on a GPU (Cycles uses the GPU if one is set up in Blender's preferences). If you change a material's tile size in `MATS`, change it in `src/data/bakedMaterials.js` too (`npm test` checks they match).

The town's walls, roofs and floors (Part 21) come from `tools/blender/building_materials.py`, built on the same baker:

```python
ns = {"__file__": r"E:/sundown-trail/tools/blender/building_materials.py"}
exec(open(ns["__file__"], encoding="utf-8").read(), ns)
ns["bake_buildings"]()                       # all eleven at 2048 px, about 10 s each on a GPU
ns["bake_buildings"](names=["siding"])       # one (the siding also bakes its paint mask into the albedo's alpha)
```

It writes `assets/materials/` sets for `siding` (clapboard baked in white paint; the game tints it into every paint colour by the alpha mask), `shingles`, `tin_roof`, `trim_paint`, `trim_white` (Part 21b: trim baked white and tinted the same way into six trim colours), `brick_red`, `stone_ashlar`, `adobe`, `wallpaper`, `plaster` and `floorboards`. Their tile sizes in `BUILDING_MATS` must match `BUILDING_MATERIALS` in `src/data/bakedMaterials.js`, and the painted fallbacks in `src/town/Buildings.js` use the same metres (`npm test` checks all three).

The buildings themselves (Part 21b) are assembled from a kit of parts modelled in Blender by `tools/blender/building_kit.py`: sash and round-headed windows with casings, heads and sills, shop fronts, door casings with transoms, panelled doors and saloon batwings, turned porch posts with brackets, rails, bracketed cornices and three pediments, fascias and scalloped bargeboards, chimney caps, steps, louvred shutters and Doric columns, each at two levels of detail:

```python
ns = {"__file__": r"E:/sundown-trail/tools/blender/building_kit.py"}
exec(open(ns["__file__"], encoding="utf-8").read(), ns)
ns["build_kit"]()                            # models every part, lays them out standing up, writes assets/buildings/kit.sdk (under a second)
```

The game loads `assets/buildings/kit.sdk` before the towns are built (`src/town/BuildingKit.js`) and keeps the old box shapes when it's missing. `npm test` checks every part the builders place is in the file, at its nominal size.

The guns (Part 24) are modelled in Blender by `tools/blender/gun_kit.py`: the Drover revolver, the Harlan repeater with its octagonal match barrel, the Boone double, the Longshot rolling-block, the skinning knife, the bow, and the telescope, tang peep and ivory bead. Moving parts are separate pieces, each built about its pivot: the cylinder, hammers, the lever, the rolling block and the barrels. Their materials come from `tools/blender/gun_materials.py`: blued steel, plated gunmetal, case colours, scroll engraving, walnut, checkering, horn and leather.

```python
ns = {"__file__": r"E:/sundown-trail/tools/blender/gun_materials.py"}
exec(open(ns["__file__"], encoding="utf-8").read(), ns)
ns["bake_all"]()                             # eight sets at 1024 px, about 3 s each on a GPU
ns = {"__file__": r"E:/sundown-trail/tools/blender/gun_kit.py"}
exec(open(ns["__file__"], encoding="utf-8").read(), ns)
ns["build_guns"]()                           # models every piece at two levels of detail, writes assets/guns/guns.sdk
```

The game loads `assets/guns/guns.sdk` at start (`src/combat/GunKit.js`). If the file is missing, it builds the older guns modelled in code. The gunsmith's choices change which material each part wears and its tint (finish, engraving, grips, limbs and wrap). `npm test` checks that every gun and moving part is in the file, at its pivot, with only known materials.

The road vehicles (Part 24b) are modelled by `tools/blender/vehicle_kit.py`:
- Nyberg's buggy: piano-box, light runabout and surrey bodies, a folding top or a fringed canopy, lamps and shafts.
- Doyle's steam runabout: runabout or rear tonneau, a folding top or a canopy, the high-pressure and flash boilers, horn, whistle, lamps, mudguards and tiller.
- Traction engine No. 7, with its crank, connecting rod, crosshead, flywheel, gear train, governor and steering wheel as moving pieces.
- The Concord stagecoach and the freight wagons (covered, lumber, ore and farm loads).
- Their wheels: carriage, wire, artillery, coach, wagon and road-locomotive.

Each body piece carries a `rig` (axles, track, seats, springs, mounts) that the game assembles from. The paint, canvas and tyre-rubber textures come from `vehicle_materials.py`.

```python
ns = {"__file__": r"E:/sundown-trail/tools/blender/vehicle_materials.py"}
exec(open(ns["__file__"], encoding="utf-8").read(), ns)
for m in ("carriage_paint", "canvas", "rubber"): ns["bake_material"](m)
ns = {"__file__": r"E:/sundown-trail/tools/blender/vehicle_kit.py"}
exec(open(ns["__file__"], encoding="utf-8").read(), ns)
ns["build_vehicles"]()                       # 74 pieces at two levels of detail, writes assets/vehicles/vehicles.sdk (about 3 s)
ns["assemble_engine"]("strakes")             # optional: puts a vehicle together in the scene the way the game does
```

The game loads `assets/vehicles/vehicles.sdk` at start (`src/transport/VehicleKit.js`). If the file is missing, it builds the older vehicles out of boxes. `src/transport/VehiclePhysics.js` drives them: tyre grip per surface, load transfer, slopes, the horse or steam drive, brakes, collisions, and a sprung body that pitches, rolls and bounces.

The small props (Parts 23b-23d) are modelled by `tools/blender/prop_kit.py`: the jury's walnut table and ladder-back chairs, the tin can for trick shooting, the hotel's strawberry sundae, sandbags and a sandbag wall, flood drift (logs, broken boards), a washed-out road bank and a lumber stack. The game loads `assets/props/props.sdk` (`src/world/PropKit.js`); without it, each prop falls back to a few boxes.

```python
ns = {"__file__": r"E:/sundown-trail/tools/blender/prop_kit.py"}
exec(open(ns["__file__"], encoding="utf-8").read(), ns)
ns["build_props"]()                          # 10 pieces at two levels of detail, writes assets/props/props.sdk
```

To look at the models in Blender, open `blender/guns.blend`, `blender/vehicles.blend` and `blender/props.blend`; git skips that folder. They open in Material Preview, looking through the camera. `tools/blender/blend_preview.py` dresses the models with the baked textures and saves those files.

The people (Part 19) come from `tools/blender/people.py`, which needs the MPFB add-on (MakeHuman for Blender, with its CC0 asset packs) in Blender 4.2 or newer. Each character in its `CAST` table is built, re-posed to the game's rest pose, dressed, given its expressions (and, for the townsfolk models, face shapes), baked and exported in about 40 s:

```python
ns = {"__file__": r"E:/sundown-trail/tools/blender/people.py"}
exec(open(ns["__file__"], encoding="utf-8").read(), ns)
ns["build"]("eli")                        # one character
ns["build_queue"](list(ns["CAST"]))       # all of them, one per timer tick (Blender stays usable in between)
ns["preview_final"]("eli")                # renders the exported look to .cache/people/
```

It writes `assets/people/<id>.sdm` (meshes, weights on the game's 34 bones, morphs, the wardrobe piece of every vertex), `<id>_albedo|normal|orm.webp` (and `_1k` halves; the ORM's blue channel is where stubble grows), `hair_atlas.webp` (`ns["build_hair_atlas"]()`), the shared hats (`ns["build_hats"]()` → `hats.sdm` and `hats_albedo|normal|orm.webp`; build them before the people so previews show the hats) and `people.json`, the index the game reads. What each person can wear comes from `WARDROBES` (`man`: every coat, vest, bandana; `woman`: shawl, apron; `woman_trousers`) plus their own outfit, and `beards` lists their beard styles. Finished characters stand in a row in the scene `SDP_People` of `blender/people.blend`. To add a person, add an entry to `CAST` (body, skin, hair, beard, face targets, outfit, colours, and the `roles` or named `people` it plays) and build it.

## Developer checks

Needs Node 20.6 or newer.

- `npm test` runs the unit tests for the engine logic (physics, saves, settings, noise, loader, data). A tiny stub replaces Three.js, so it runs offline.
- `npm run check` syntax-checks every JavaScript file.

## Folder map

```text
index.html, style.css     page shell and the parchment UI kit
src/main.js               boot: core, then every built module, then the title screen
src/core/                 engine: Game, input, camera, physics, UI, audio, saves, settings, loader, fallbacks
src/data/                 world layout, items, weapons, economy, honor (from GAME_BIBLE.md)
src/world/Terrain.js      terrain system: generation in a worker, cache, chunked LOD rendering, terrain API
src/world/terrain/        height field, river/lake/pad/road carving, biome and splat maps, chunks, splat shader, horizon
assets/terrain/           ground textures baked in Blender (colour + normal/roughness WebP); optional
assets/materials/         paint, metal, board and coach-panel materials, and the town's walls, roofs and floors (Part 21), baked in Blender (albedo, normal, ORM WebP); optional
assets/hair/              hair swatches rendered from Blender hair strands (people, horse manes); optional
assets/buildings/         the architectural kit modelled in Blender (Part 21b): kit.sdk, every building part at two levels of detail; optional
assets/people/            the Blender-made people (Part 19): people.json, one .sdm mesh and albedo/normal/ORM per person, hair_atlas.webp, the shared hats (hats.sdm, Part 20); optional
tools/blender/            Blender scripts that make everything in assets/
src/characters/           people: CharacterFactory (createHuman), HumanRig (skinned body, LODs), HumanAnimator, Player (Eli), Wardrobe (Eli's clothes, dyes, beard; Part 20)
src/characters/rig/       skeleton, mesh kit, body, head and hats, texture atlas, outfits per role
src/characters/anim/      quaternion maths, Hermite curves, IK, clips, procedural locomotion, springs (coats, skirts, hats, hair) and the ragdolls (PhysRagdoll: Part 20)
src/characters/people/    real people (Part 19): SDM (the .sdm reader), RealPeople (loading, who wears which model, per-person colours, faces, wardrobe subsets, hats, stubble and materials)
src/data/references.js    the nods to films, games and anime (and to Aamir), with where each one lives
src/horse/                horses: HorseSystem (riding, whistle, bonding, cameras), HorseRig, HorseAnimator, HorseController
src/horse/rig/, anim/     horse skeleton, body and tack, coats and breeds, atlas; gait tables and action clips
src/combat/               guns, aiming, ballistics, effects, Focus, weapon wheel, fists and knife, lasso, combat HUD, the gunsmith's workbench (Part 22)
src/ranch/                the Rourke Ranch, its works and ledger; Homestead and HouseBuilder (Part 22: houses on the building plots)
src/town/                 towns: building kit, Copperbell and the outposts, interiors, doors, lamps, signs and posters, shops and services, things to do inside (Activities.js, Part 21)
src/social/               honor, the social menu (greet, antagonize, defuse, rob), phrase banks, voices, dialogue trees (dialogues/)
src/wildlife/             animals: Wildlife (spawning, gunshots, predator bites), Animals (species table, pelt quality), AnimalRig/AnimalBody (skinned bodies, gaits), AnimalAI (senses, prey, predators, birds), Hunting (tracks, vitals, skinning, pelts on the horse)
src/survival/             Survival (cores, food, buffs, satchel), Camp (tent, fire, sleep), Cooking
src/audio/                SFX (the catalog, aliases, footsteps, horse sounds, gunshot echoes from the terrain) and Ambience (beds, river and town sources, calls, the church bell, indoor muffling)
src/audio/Music.js        the score: the band rendered into a sampler, bar-by-bar scheduling on the audio clock, mood changes on the bar line, stingers, the diegetic saloon piano
src/audio/music/          Instruments (sampler), Moods (keys, tempos, parts), Composer (progressions, voice leading, the motif and its transformations), Sequencer (humanized timing), Director (mood from play)
src/audio/synth/          the synthesis kit (noise, filters, FM, plucks, formants, loops) and the sounds: weapons, foley, creatures, nature, interface
src/world/Railroad.js     the railroad: track, ballast, ties and rails swept along the carved beds, the trestle, stations, buffer stops
src/world/Density.js      the busier world: telegraph along the line, wayside camps, claims, graves, pastures; the wolf pack at the mine
src/transport/            Track (rail lines, routes), Trains, RollingStock (4-4-0, tender, coaches, freight cars), Traffic and Routes (stage and wagons), Wagons and Vehicles (traction engine, paddle steamer), Ride (sitting in or on any of them); Garage (Part 22: the buggy, the steam runabout, refits)
src/town/NewPlaces.js     Ironhorn Junction, Copper Gulch Mine and the three homesteads
src/render/BakedMaps.js   loads the Blender-baked materials and hair before the world builds, and dresses kit and vehicle materials in them
src/ai/                   NPCs (NPCSystem, NPC, Brain, Perception, Navigation, Tactics, Spawner) and the law (LawSystem: crimes, witnesses, bounties, wanted)
android/                  the Android Studio project for Google Play (ANDROID_RELEASE.md is the guide)
vendor/                   three.js and the Rye font, bundled for the offline Android app
store/                    Play Store listing text, icon, feature graphic and screenshots
privacy.html              the privacy policy page
showcase/                 1080p stills for the website (made with tests/showcase-tools.js)
tests/                    test pages per part, plus Node unit tests in tests/node
```
