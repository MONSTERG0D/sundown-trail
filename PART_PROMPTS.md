# Part Prompts

Paste one prompt under the Session Starter per chat. Each assumes GAME\_BIBLE.md and PROGRESS.md are attached; the Attach line lists extra files to add.

## Parts 0–3: engine and world

### Part 0 — Foundation & architecture

```text
PART 0 — Foundation & Architecture
Attach: nothing extra (PROGRESS.md is still empty).

Goal: Build the engine skeleton every later part plugs into, exactly as GAME_BIBLE §10–11 specify, plus a playable placeholder.

Build:
1. index.html (import map, canvas, UI root, loading screen), style.css (parchment UI kit: CSS variables, .sd-panel, .sd-button, .sd-title, Rye with serif fallback), README.md (how to run).
2. src/main.js: boot sequence and game loop (requestAnimationFrame with a frame limiter for evenly paced 30 or 60 fps, rawDt clamped to 0.05, timeScale, update → lateUpdate → game.sys('postfx').render()), plus dynamic resolution that nudges render scale from frame times.
3. src/core/: Game, System, EventBus, Events (full catalog), Input (action map; touch controls per Bible §9 with a floating left joystick, right-half look drag and on-screen buttons; pointer lock on desktop; rebinding; basic Gamepad API), CameraRig (third-person spring follow with collision, mouse orbit, modes follow | aim | ride | cinematic, shake(), FOV kick), Physics, Entities, Interaction (nearest interactable → ui.prompt), UI (basic version of every UI API method), AudioEngine (buses, unlock on first click, 3D panners, register/play, reverb sends with generated impulse responses; silent until sounds are registered), Inventory, Wallet, Save (localStorage, 3 slots + autosave, versioned), Settings (graphics preset, sensitivity, volumes, keybinds; persisted), DebugPanel (builds sliders and toggles from TUNING objects; F1), ModuleLoader, modules.js (the full manifest), Fallbacks, utils/ (seeded mulberry32 rng; 2D/3D simplex noise with fbm and domain warp; math helpers including a critically damped spring; object pool).
4. src/data/: world.js, items.js, weapons.js, economy.js, honor.js, filled from the Bible.
5. Placeholder: characters/Player.js (capsule body with a hat, camera-relative WASD, sprint with stamina, jump, crouch; full player API and entity contract) on a flat 600 m test ground with a canvas grid texture and a few box colliders.
6. Title screen ("Sundown Trail" in Rye; Continue / New Game / Settings), pause menu on Esc, basic settings screen.
7. ?debug=1 overlay and console helpers (stubs where a system doesn't exist yet) and tests/test-core.html.
8. Mobile foundation: landscape layout, safe-area insets, a UI scale setting, 48 px minimum touch targets, render scale with a device-pixel-ratio cap, first-launch quality auto-detect, and auto-pause when the app goes to the background.

Acceptance:
- No errors except the loader's clear "not built yet" notes and their 404s.
- The capsule moves smoothly, the camera never clips into boxes, pointer lock works, Esc pauses.
- Save to a slot, reload the page, and Continue restores position and money; settings persist.
- In a phone browser (http://<laptop-IP>:8000) the capsule is fully playable with touch controls.
Fun check: the camera alone should already feel smooth and cinematic. Tune spring stiffness, lag and shoulder offset until it does.
Out of scope: terrain, real characters, horses, sound content.
```

### Part 1 — Terrain & world layout

```text
PART 1 — Terrain & World Layout
Attach: src/data/world.js, src/core/Fallbacks.js, src/core/Physics.js, src/core/utils/noise.js

Goal: Generate the whole 2048 m world from data/world.js and WORLD_SEED and implement the terrain API from the Bible.

Build (world/Terrain.js + helpers in world/terrain/):
- Height field: fbm and ridged noise with domain warping; region masks shape the Greywind Range (north, up to ~260 m, ridges and cliffs), the rolling Ashwater Valley, the Blackstone Hills (east) and Saltmesa (southwest) with terraced mesas (stepped noise), canyons and a flat salt pan.
- River: carve a channel along the control points with sloped banks, a waterfall drop near (150, −640) and a shallow ford on the Saltmesa road; isWater and getWaterDepth.
- Roads: Catmull-Rom splines from world.js, flattened 6 m wide with soft shoulders and dirt tint; flag bridge and ford spots for Part 3; getRoadInfo.
- Level pads at every location so buildings sit flat.
- Biome, surface and region maps (getBiomeAt, getSurfaceAt, getRegionAt) blended at borders.
- Rendering: 128 m chunks with 3 LODs (skirts or stitching, no cracks), smooth shading with a procedural texture splat drawn on canvas (grass, dry grass, dirt, road, rock, sand, snow) in the Bible palettes, slope-based rock, height-based snow, detail normal maps near the camera. Stream chunks progressively: first frame within 2 s.
- A low-res horizon ring so the world never ends abruptly; invisible walls at ±1000 m.
- Fast getHeightAt via bilinear sampling of a cached grid (at least one sample per 2 m).
- tests/test-terrain.html: fly camera (WASD + mouse, Shift fast), minimap of biomes, roads, river and locations, click-to-teleport, wireframe and LOD-color toggles, noise sliders.

Acceptance: the whole map is walkable with the placeholder player; no chunk cracks; roads and river read clearly from a hilltop; getHeightAt matches the rendered surface within 0.1 m; terrain costs under 2 ms per frame once streaming ends.
Fun check: stand at the ranch and at the Greywind switchbacks. The views should make you want to ride somewhere; iterate on shapes until they do.
Out of scope: grass, trees and water rendering (Part 3), sky (Part 2).
```

### Part 2 — Sky, light, weather, VFX & the look

```text
PART 2 — Sky, Light, Weather, VFX & the Look
Attach: src/main.js, src/core/Game.js, src/core/Fallbacks.js, src/core/CameraRig.js

Goal: Make the world gorgeous. Implement sky, weather, postfx and the shared VFX engine per Bible §7 and the API contract. Split into 2A (sky, weather, postfx) and 2B (VFX engine and effect library) if needed.

Build:
- world/Sky.js: time of day (40 real minutes per day, start 06:10); sky-dome shader (gradient, sun disc, Mie-like halo, horizon haze); sun and moon paths; stars and a faint Milky Way; two drifting cloud layers; sun DirectionalLight whose shadow frustum follows the player; hemisphere and ambient light keyed from a color table (dawn, morning, noon, golden hour, dusk, night). Emits time:hour, time:dawn, time:dusk.
- world/Weather.js: clear → cloudy → rain → storm → clearing, plus morning valley fog and snow above 180 m; 30–90 s transitions; instanced rain streaks and splash rings around the camera; lightning flash with delayed thunder; wind vector; wetness that darkens and glosses materials; regional bias (desert rarely rains, highlands often overcast).
- render/PostFX.js: render pass; quarter-resolution bloom for sun, fire and lamps; one merged pass on phones (grade with lift/gamma/gain by time and weather, warm tint, film grain, vignette, bloom composite); god rays (full on High, cheap radial version on Medium); depth of field for cutscenes and photo mode; camera motion blur (High, light version on Medium); light SSAO on High only; the Focus look via setFocus; flash(); Low/Medium/High presets that respect the dynamic render scale.
- render/VFX.js (+ render/vfx/): the shared effects engine per the VFX API — GPU-instanced particles with shader-driven motion (rate, lifetime, velocity, gravity, drag, wind, size and color over life, canvas-drawn flipbook frames), soft particles on High, fading decals, ribbon trails, pooled light flashes, screen shake/flash/blur, and warmup() during loading. Build the weather and light effects from Bible §7 now; later parts add theirs.
- tests/test-sky.html: time scrubber, speed slider, weather buttons, grade sliders; uses terrain if present, fallback ground otherwise.
- tests/test-vfx.html: a gallery that spawns every effect, with tier switching, sliders and a live particle and draw-call readout.

Acceptance: a full day cycle without popping; stable shadows that don't shimmer while moving; night is moody but readable; storms feel dramatic; every effect spawns without a hitch (warmup works); Medium holds a locked 30 fps on a mid-range phone during a storm.
Fun check: golden hour in the valley should look like a painting. Write the intended look for 06:30, 12:00, 18:30 and 23:00 in your PROGRESS entry so later parts can match it.
```

### Part 3 — Vegetation, water & props

```text
PART 3 — Vegetation, Water & Props
Attach: src/data/world.js, src/core/Physics.js, src/world/Terrain.js (or rely on its API in PROGRESS.md), src/world/Weather.js

Goal: Dress the world so it feels lived-in and alive.

Build:
- world/Vegetation.js (+ world/vegetation/): mid-poly generators (smooth-shaded trunks with canvas-drawn bark, layered alpha-tested foliage cards) for pine (3 variants), oak (3), autumn-gold aspen, dead tree, sagebrush, saguaro-like and prickly-pear cactus, grass tufts, wildflowers, reeds, and rocks and boulders (5 shapes, biome tinted). Seeded Poisson-disk scatter by biome density, keeping roads, river and location pads clear. InstancedMesh per type per chunk; LOD (mesh near, simplified mid, crossed-quad impostor far); vertex-shader wind sway from weather.wind; a grass field around the camera (20–45 m by preset) that bends away from player and horse. Ambient effects through vfx: falling aspen leaves, pollen in sunbeams, fireflies near water at dusk, tumbleweeds and dust devils in Saltmesa, waterfall mist.
- world/Water.js: river and Mirror Lake surfaces following the carved channel; procedural flowing normals; depth color (shallow tan → deep teal); foam at banks; sun glint; waterfall sheet with mist particles.
- world/Props.js (+ world/props/): fences along roads and the Blackstone estate, telegraph poles with sagging wires, the wooden bridge and ford stones, broken wagons, haystacks, barrels, crates, signposts with canvas-painted place names at junctions, Hanging Oak with its rope, Old Mission ruins, Stone Arch, and the ruined Rourke Ranch (collapsed barn, burned fence, house shell) that Part 13 rebuilds.
- Register colliders for trunks, rocks, fences and structures, with surface tags.
- tests/test-world.html: fly and walk modes, density and wind sliders, LOD debug colors, draw-call counter.

Acceptance: forests are dense yet within budget; nothing floats or sinks; wind visibly moves grass and trees; the river flows downstream; the ranch ruin tells a story at a glance.
Fun check: a two-minute walk anywhere should pass at least one view or object worth stopping for.
```

## Parts 4–6: the cowboy, the horse, the gun

### Part 4 — Characters & animation

```text
PART 4 — Characters & Animation
Attach: src/characters/Player.js (placeholder), src/core/CameraRig.js, src/core/Physics.js, src/core/Input.js

Goal: Procedural low-poly humans with expressive procedural animation, and Eli replacing the capsule. This part is large: split it into 4A (model + rig), 4B (animation system) and 4C (player controller + cameras) if needed.

Build:
- characters/HumanRig.js: a stylized mid-poly human (smooth-shaded, budgets and LODs per Bible §7, canvas-drawn cloth, leather and skin textures with generated normal maps) from parameters (height, build, skin tone, face with modeled eyes that blink, brows, lips with simple talking shapes, mustache/beard/stubble variants, hair) on a bone hierarchy (hips, spine, chest, neck, head, shoulders, upper/lower arms, hands, thighs, shins, feet). Clothing as separate meshes: hats (flat-brim, cattleman, bowler, gambler, knit cap), duster, vest, shirt, chaps, boots, bandana, gun belt with holster. Outfit presets per role (Eli, townsfolk, lawman, Blackstone thug, Cinder bandit, rancher, shopkeeper, marshal, judge) with seeded variety. Attach points per the Human API.
- characters/HumanAnimator.js: code-driven clips (keyframed poses plus procedural layers) for every Human state in the Bible, sampled continuously with cubic Hermite curves and quaternion slerp, blended with 0.15–0.3 s crossfades or inertial blending, with anticipation and follow-through on big moves; duster tails, hat brims and loose gear on critically damped spring chains; an upper-body layer (aim, reload, wave) over lower-body locomotion; breathing, head look-at, foot IK on slopes, leaning into turns, landing squash, directional hit reactions, ragdoll-lite death (integrated limbs falling within joint limits).
- characters/CharacterFactory.js: createHuman() per the API.
- characters/Player.js: full controller — camera-relative movement with acceleration curves; run, sprint, crouch and stamina; jump, fall and land; stepping up small ledges; slope speed changes; aim mode with over-the-shoulder camera; interaction hooks; health and damage; death → ui.fade → respawn. Keep the player API identical.
- tests/test-characters.html: a lineup of 12 seeded NPCs, buttons for every state, a blend-weight visualizer, and Eli playable on fallback ground.

Acceptance: Eli walks, runs, sprints, crouches, jumps and lands without foot sliding at default speeds; transitions never pop; the lineup looks varied and reads as western; motion looks smooth at a locked 30 fps on a phone; 12 animated characters cost under 5 ms per frame on a mid-range phone.
Fun check: running downhill and stopping should feel weighty. Tune acceleration, deceleration and camera lag until it does.
```

### Part 5 — The horse

```text
PART 5 — The Horse
Attach: src/characters/Player.js, src/characters/HumanAnimator.js, src/core/CameraRig.js

Goal: The heart of the game. Riding must feel amazing.

Build (horse/HorseSystem.js, HorseRig.js, HorseAnimator.js, HorseController.js):
- A procedural mid-poly horse (budgets per Bible §7, muscle definition from generated normal maps, coat textures with dapples and markings) on a bone hierarchy (spine, neck, head, jaw, four 3-segment legs, tail chain, mane). Coats: bay, black, chestnut, palomino, dapple grey, pinto. Tack: saddle, blanket, bedroll, saddlebags, and reins drawn between bit and the rider's hands.
- Gaits with correct footfall patterns and phase offsets: walk (4-beat), trot (diagonal 2-beat), canter (3-beat), gallop (4-beat); plus turn in place, back up, rear, skid stop, jump, stumble, buck, panic and death. Head bob with neck counter-motion, spring-driven tail and mane, foot IK on terrain, body pitch and roll on slopes and turns.
- Controller per Bible §6: tap Shift to step up a gait, hold to keep it; momentum and turning radius scale with speed; slopes and water slow you; stamina drain and regen; fence jumps; tree hits cause a stumble, not a dead stop; roads give a small speed bonus.
- Whistle (H): the horse runs to you along the terrain, steering around obstacles, from up to 250 m; beyond that it appears just out of sight. Mount and dismount from either side with synced human animation; rider posture follows the gait (posting at the trot, forward at the gallop).
- Bonding: XP and levels 1–4 with the Bible's effects; pat, brush and feed through interaction; horse:bond events and a small notification.
- Ride camera: lower and wider, FOV widening with speed, subtle bob; hold C for a cinematic camera that cuts between wide side angles every few seconds.
- Hoof hooks: audio.play('hoof_<gait>_<surface>') on each footfall (silent until Part 11).
- Effects through vfx: hoof dust trails on dry ground, mud and water splashes, snow puffs and hoofprints on each footfall, breath vapor on cold mornings, a sweat sheen after long gallops.
- tests/test-horse.html: ride on terrain (or fallback ground with ramps and fences), a gait and footfall debug overlay, sliders for every TUNING value.

Acceptance: you can ride from the ranch to Copperbell without fighting the controls; gaits are readable from leg motion alone; mounting never visibly teleports; the horse never gets stuck on a tree.
Fun check: galloping down the valley road at golden hour should be the best moment so far. Tune until it is.
```

### Part 6 — Guns, combat & Focus

```text
PART 6 — Guns, Combat & Focus
Attach: src/characters/Player.js, src/characters/HumanAnimator.js, src/core/CameraRig.js, src/core/Physics.js, src/data/weapons.js

Goal: Gunplay with weight, plus the Focus power fantasy.

Build (combat/CombatSystem.js, Weapons.js, Focus.js, WeaponWheel.js, Effects.js, Melee.js, Lasso.js):
- Procedural mid-poly models (canvas-drawn wood grain, engraved and worn metal) for every weapon in data/weapons.js, held through attach points and holstered on hip or back.
- Draw; aim with right mouse (OTS camera, crosshair that blooms with movement); fire as hitscan raycasts with stat-based spread, shotgun pellets, and bow arrows that arc under gravity and stick; recoil as camera kick + weapon kick + recovery; reload from inventory ammo; dry fire; holster.
- Damage through entity.takeDamage with hit zones; combat:hit and combat:kill events; a hit marker and a distinct kill cue.
- Effects through vfx (define them in the library): muzzle flashes per weapon with a light pulse, gun smoke that lingers and drifts with the wind, shell ejection, tracers for long shots, impacts by surface (dust, splinters, sparks, stone chips, water, shattering bottles), small dark-red mist on living targets (no gore), bullet-hole decals, ink-cross Focus marks, flyby audio hooks, and a slow-motion kill cam on the last enemy of a fight (Settings toggle).
- Soft aim assist (Settings toggle) and target lock on a right-mouse tap; on touch, stronger snap-to-target assist is on by default, and in Focus you mark targets by tapping them.
- Focus per Bible §6: time scale 0.3, sweep to mark, release to auto-fire in sequence with a snappy camera, postfx.setFocus(true), heartbeat hook, meter drain and refill.
- Weapon wheel (hold Tab): radial parchment wheel, time scale 0.4, mouse direction selects, ammo shown.
- Melee for brawls: punch, heavy punch, block, dodge, shove.
- Lasso: thrown arc, catch, pull, hogtie (hold E), carry the hogtied body to the horse.
- tests/test-combat.html: a practice range with bottles on posts, swinging targets and moving dummies that implement the entity contract.

Acceptance: each weapon feels distinct in recoil, rate and sound hook; hits land exactly under the crosshair; Focus marks and kills six targets; particles never drop the frame rate.
Fun check: emptying the revolver into bottles should be satisfying with no enemies at all.
```

## Parts 7–10: people, places and the quiet loop

### Part 7 — NPCs, AI, law & wanted

```text
PART 7 — NPCs, AI, Law & Wanted
Attach: src/characters/CharacterFactory.js, src/core/Entities.js, src/core/Physics.js, src/combat/CombatSystem.js (its API in PROGRESS.md is enough if the file is large)

Goal: People who live, react, fight and chase.

Build (ai/NPCSystem.js, NPC.js, Brain.js, Perception.js, Navigation.js, Spawner.js, LawSystem.js):
- NPC = Human + entity + brain. Spawn and despawn in a ~150 m activity bubble by region and hour; persistent named NPCs never despawn.
- Navigation: steering with obstacle avoidance against colliders, road following, waypoint graphs inside towns; mounted NPCs ride horses through HorseSystem when it exists.
- Brain: hierarchical state machine — idle, wander, schedule (work, eat, sleep, saloon by hour), talk (pairs gesture and murmur), alert, investigate, flee, cower, surrender (hands up, emits npc:surrendered), fight (cover from colliders, peek-and-shoot, flank when the player is pinned, reload behind cover), search, return to routine.
- Perception: vision cones with distance and light falloff (night and crouching reduce detection), hearing (gunshots ~250 m, running footsteps), alert levels shown as a small indicator above heads.
- Factions per the entity contract with a hostility table; civilians flee gunfire; lawmen respond.
- LawSystem per Bible §6: crime detection, witnesses who run to report (interruptible), regional bounties, wanted levels 1–3 with escalating response, a shrinking search circle, surrender and arrest at level 1, bounty hunters for unpaid bounties.
- Difficulty tunables: accuracy, reaction time, aggression.
- tests/test-ai.html: spawn buttons for each role, a bandit camp to assault, a short street with civilians and two lawmen, debug drawing of vision cones and brain states.

Acceptance: a six-bandit camp fight feels tactical (cover, flanking, call-outs); civilians react believably; crimes with and without witnesses play out differently; breaking line of sight loses the law.
Fun check: a fight should have rhythm — tension, peaks and quiet. Tune spawn timing and aggression for that.
```

### Part 8 — Interaction, dialogue & honor

```text
PART 8 — Interaction, Dialogue & Honor
Attach: src/ai/NPC.js, src/ai/Brain.js, src/core/UI.js, src/core/Interaction.js, src/data/honor.js

Goal: Make every person a potential story and every choice count.

Build (social/Social.js, Dialogue.js, Honor.js, Voice.js, dialogues/):
- Social menu: hold Q while facing an NPC within 6 m → radial with Greet, Antagonize, Rob (weapon drawn) and Defuse (when they are angry). Replies depend on role, mood, honor tier, hour and wanted state, drawn from original phrase banks (100+ greetings, insults and defusals with western flavor). Antagonize escalates: words → shove → fistfight or a drawn gun. Robbery triggers hands-up and possible witnesses.
- Dialogue: data-driven trees — { id, start, nodes: { id: { speaker, text, choices: [{ text, next, honor, condition(game), action(game) }], next } } } — with speaker subtitles, over-the-shoulder conversation framing, choices on parchment cards, timed auto-advance and skip.
- Voice: procedural murmurs per character (pitch and timbre, syllables from the text) through audio.play('voice_blip_*') with a built-in fallback synth.
- Honor: value, tier, priceMultiplier, change(delta, reason) with ui.honorPulse and honor:changed; apply data/honor.js by listening to existing events (combat:kill with the victim's faction, crime:committed, npc:surrendered followed by a kill, social:rob and so on).
- World reactions: greetings and refusals follow the tier; lawmen tolerance changes; a reputation readout in the debug panel.
- Seed dialogues: Mae's introduction plus three generic stranger conversations that demonstrate the format.
- tests/test-social.html: a street of NPCs of different roles, an honor slider, a dialogue-tree playground.

Acceptance: greeting, antagonizing, robbing and defusing work end to end; honor changes show within a second; dialogue never softlocks the player.
Fun check: antagonizing a drunk in the street should be funny, and escalating it should feel dangerous.
```

### Part 9 — Copperbell, outposts & shops

```text
PART 9 — Copperbell, Outposts & Shops
Attach: src/data/world.js, src/data/items.js, src/world/Props.js; NPCSystem and Social APIs from PROGRESS.md

Goal: A living town that is a joy to return to.

Build (town/TownSystem.js, Buildings.js, Interiors.js, Shops.js, Signs.js):
- A procedural mid-poly western architecture kit: plank walls, bevelled posts and trims, window frames with glass, false-front facades, porches with awnings, boardwalks, hitching posts, water troughs, canvas-painted signs and weathering. Effects through vfx: lamps that light at dusk with glow halos, chimney smoke, light shafts with drifting dust in the saloon, forge sparks at the blacksmith.
- Copperbell on its pad: a main street with saloon, general store, gunsmith, butcher, stable, hotel with bath, sheriff's office with jail and bounty board, post office and telegraph, bank, church, blacksmith, doctor, a few houses, and Crane's courthouse closing the street.
- Enterable interiors for the saloon, general store, gunsmith, sheriff's office and hotel: simple rooms, props, lighting, doors as interactables, hooks for interior reverb and music zones.
- Shops: a parchment catalog with categories, item previews, buy and sell, honor-adjusted prices, stock and opening hours. Gunsmith: weapons and ammo. Butcher: buys pelts and meat. Stable: horses (via HorseSystem) and horse care. Hotel: bath and room (sleep = time skip + autosave).
- Saloon: the diegetic piano spot, drinks with a temporary camera wobble, a bartender who shares rumors pointing to side content.
- Bounty board: wanted posters with canvas ink-sketch portraits of target NPCs and rewards, as hooks for Part 15.
- Saltmesa Trading Post (store, butcher, stable, small cantina) and Greywind Lumber Camp (sawmill, bunkhouses, office) from the same kit.
- Schedules: shops open 07:00–20:00, the saloon fills at night, lawmen patrol, townsfolk follow NPCSystem routines.
- tests/test-town.html: walk Copperbell standalone with fallbacks and a time scrubber.

Acceptance: you can buy a repeater, sell pelts, take a bath, sleep at the hotel and pay a bounty; doors and counters always respond; Copperbell stays inside the draw-call budget.
Fun check: riding into town at dusk as the lamps come on should feel like arriving somewhere.
```

### Part 10 — Wildlife, hunting, survival & camp

```text
PART 10 — Wildlife, Hunting, Survival & Camp
Attach: src/data/items.js, src/data/economy.js; HorseSystem and CombatSystem APIs from PROGRESS.md

Goal: The quiet loop between the gunfights.

Build (wildlife/Wildlife.js, Animals.js, AnimalRig.js, Hunting.js; survival/Survival.js, Camp.js, Cooking.js):
- Procedural mid-poly animals (budgets per Bible §7, fur from canvas textures and normal maps) with procedural gaits: deer (buck and doe), elk, rabbit, coyote, wolf packs, black bear, turkey, circling hawks and crow flocks; spawned by biome, hour and population caps.
- Animal AI: graze and wander; sense the player, with wind direction mattering (downwind approach is stealthier); alert stance; zig-zag flight; predators stalk and attack (wolves circle, bears charge then hesitate); occasional predator-prey chases.
- Hunting: aiming in Focus highlights vital zones; tracking through footprints and blood trails; pelt quality ★/★★/★★★ from the right weapon and a clean kill; skinning as a short fade that adds pelt and meat; up to three pelts visibly strapped to the saddle; selling at butchers.
- Survival: cores per Bible §6, eating and tonics, regeneration effects, core:low warnings.
- Camp: hold B where allowed (not in towns or near enemies) to pitch a tent, bedroll and campfire with flickering light, embers and smoke through vfx; sit, cook raw meat into food with buffs, sleep 2–12 hours (time skip + autosave) with the horse nearby; breakCamp().
- tests/test-hunting.html: a forest clearing with spawn controls, a wind indicator and a pelt-quality debug overlay.

Acceptance: deer from tracking to sold pelt works end to end; wolves are scary at night; camp, cook, sleep and save all work.
Fun check: stalking a buck downwind through tall grass should be tense in a good way.
```

## Parts 11–13: sound, music and home

### Part 11 — Sound effects & ambience

```text
PART 11 — Sound Effects & Ambience
Attach: src/core/AudioEngine.js (PROGRESS.md lists the sound hooks used so far)

Goal: Synthesize every sound in the Bible's SFX catalog plus any extra hooks named in PROGRESS.md, and build the ambient soundscape.

Build (audio/SFX.js, audio/synth/*.js, audio/Ambience.js):
- Synthesis toolkit: white/pink/brown noise, envelopes, filters, FM, Karplus-Strong, formant filters, crackle, generated impulse responses for outdoor/canyon/interior reverb, distance filtering (air absorption) and terrain-dependent echoes for gunshots.
- Sounds: gunshots per weapon (transient + body + tail + distant echo that changes in canyons, valleys and mountains), reloads and mechanical clicks, impacts by surface, flybys, footsteps and hooves per surface with random variation, horse vocalizations through formant synthesis, punches, doors, coins, UI sounds, campfire crackle, cooking sizzle, thunder (distance delay and rumble), rain, wind, river, birds per biome, crickets, owls, wolves, coyotes, deer, bear, crowd murmur, church bell, voice blips.
- Ambience: layered beds per biome × time of day × weather with smooth crossfades; spatial point sources (river, campfire, saloon); interior muffling.
- Performance: pre-render one-shots to AudioBuffers during loading, off the critical path; voice limiting with priorities, max 24 concurrent voices.
- tests/test-audio.html: a soundboard with every catalog sound, a moving-source spatial test, an ambience mixer.

Acceptance: every catalog name plays something convincing; no clicks or pops; gunshots sound different in the canyon and the valley; audio CPU stays low.
Fun check: close your eyes at the ranch at night — you should know where you are.
```

### Part 12 — Adaptive music

```text
PART 12 — Adaptive Music
Attach: src/core/AudioEngine.js, src/audio/synth/ (instruments from Part 11, if built)

Goal: An original, generative western score that reacts to play, per Bible §8.

Build (audio/Music.js, audio/music/Composer.js, Instruments.js, Moods.js, Sequencer.js, Director.js):
- Instruments: steel-string guitar (Karplus-Strong with body resonance), harmonica (breath noise, bends, vibrato), fiddle, upright bass, honky-tonk piano, banjo, whistle, low drums, frame drum, tremolo strings, pads.
- Composer: rule-based generative music in each mood's key and tempo; chord progressions with voice leading; melodies grown from the main motif (A3 D4 E4 F4 | E4 D4 A3 | C4 D4) by inversion, augmentation and ornament; phrase structure with rests; humanized timing and velocity. Nothing imitates an existing soundtrack.
- Adaptive engine: setMusicMood with intensity; changes land on bar boundaries with crossfades or short bridge phrases; combat layers driven by nearby hostiles; stingers for victory, death, honor milestones and mission starts; ducking under dialogue; silences during exploration.
- Director: picks the mood from game state through events (riding speed, town zone, hour, wanted level, combat, ranch); missions can override it.
- Diegetic saloon piano: positional, ragtime-flavored and generative.
- tests/test-music.html: mood buttons, intensity slider, transition tester, motif playback, instrument solo switches.

Acceptance: ten minutes of explore music never feels repetitive; transitions never clash rhythmically; combat music arrives within one bar; CPU stays reasonable on a laptop.
Fun check: the ride theme should make you want to keep galloping.
```

### Part 13 — Ranch, economy & companions

```text
PART 13 — Ranch, Economy & Companions
Attach: src/world/Props.js (ruined-ranch section), src/data/economy.js, src/core/Wallet.js; NPCSystem and Dialogue APIs from PROGRESS.md

Goal: A home that grows with you and a money loop with meaning.

Build (ranch/Ranch.js, RanchBuilder.js, Ledger.js, Companions.js, RanchLife.js):
- The Rourke Ranch with a visible stage for every upgrade in data/economy.js (ruin → repaired → upgraded), using the town architecture kit if present; construction happens overnight with a short reveal.
- Ledger UI (a parchment book): upgrades, costs, effects, a donation box; daily income from corral, garden, smokehouse and windmill.
- Ranch house: bed (sleep and save), wardrobe (outfits and hats), map table (paid fast travel to visited towns once the house is repaired), weapon locker.
- Companions per Bible §4 — Mae from the start; Hollis, June and Abel through recruit() (Part 15 writes their missions). Each has daily routines and a perk: Mae's daily food parcel, Hollis's Focus training, June's job leads, Abel's horses. Evenings by the campfire with chatter and a hummed tune.
- Chores for small money and honor: chop wood, carry water, feed horses, each a short interactive minigame.
- Economy check: confirm the Bible's tables give roughly six hours of normal play to max the ranch, and write the reasoning in PROGRESS.
- tests/test-ranch.html: give money, cycle upgrade stages, spawn companions, skip time.

Acceptance: every upgrade changes the ranch visibly and functionally; income arrives each in-game morning; companions never block doors or clip through buildings.
Fun check: returning home after a long job to lit windows and companions by the fire should feel good.
```

## Parts 14–16: interface, story and release

### Part 14 — HUD, map & menus

```text
PART 14 — HUD, Map & Menus
Attach: src/core/UI.js, src/core/Settings.js, src/core/Save.js, src/data/world.js (terrain API from PROGRESS.md)

Goal: Replace the basic UI with the final parchment-and-ink interface, keeping every UI API name.

Build (ui/HUD.js, Minimap.js, MapScreen.js, Menus.js, Satchel.js, Journal.js, plus an upgraded core/UI.js):
- HUD: circular minimap (roads, river, terrain shading, points of interest, NPC dots by faction, waypoint with a GPS route along roads); core rings and bars for player and horse; Focus bar; ammo and weapon icon; money and honor pulses; wanted badge with the search circle on the minimap; objective line; prompts; notification stack; subtitles. Elements fade by context.
- Map screen (M): a hand-drawn parchment map rendered from terrain data to canvas — hachured mountains, contour hints, ink river, road lines, town icons, region names in display type; named places revealed on discovery; zoom, pan, legend; click to set a waypoint; mission markers.
- Satchel (I): categories, item details, use and eat, carry limits. Journal (J): story recap, mission log, ranch progress, stats (distance ridden, kills, animals hunted, honor history graph).
- Menus: title, pause, settings (graphics presets and individual options, rebindable controls, per-bus audio sliders, accessibility: subtitle size, aim assist, hold/toggle, colorblind-friendly markers, reduced camera shake), save/load slots with timestamps and location names, death screen, credits.
- Screen transitions, UI sound hooks, and full touch, keyboard and gamepad navigation.
- Touch layout editor in Settings: move, resize and fade every on-screen button, with left-handed and compact presets, plus a haptics toggle.
- tests/test-ui.html: mock game-state controls that exercise every widget.

Acceptance: every screen opens and closes without leaving the game in a bad state; the map matches the world; GPS routes follow roads; the UI stays crisp and thumb-friendly from a 6-inch phone in landscape to a 4K monitor.
Fun check: the map alone should feel like an object from 1899 worth unfolding.
```

### Part 15 — Missions, story & encounters

```text
PART 15 — Missions, Story & Encounters
Attach: PROGRESS.md (full), src/core/Events.js; the npcs, dialogue, honor, law, horses, ui and music APIs from PROGRESS.md

Goal: Turn the sandbox into a game: the full story, side content and road encounters. Split into 15A (framework, cutscenes, duel), 15B (main story) and 15C (side content, encounters) if needed.

Build (missions/MissionSystem.js, MissionRunner.js, Cutscene.js, Duel.js, Encounters.js, missions/*.js, encounters/*.js, bounties/*.js):
- Mission framework: data-driven definitions with steps (goto, ride, talk, dialogue, kill, survive, defend, escort, follow, collect, hogtie, deliver, stealth, chase, duel, cutscene, custom), conditions and branches, checkpoints, fail conditions, rewards, map markers, music overrides, and letterboxed title cards at start and end.
- Cutscene tool: keyframed camera shots, character staging and animation, subtitles; always skippable.
- Duel: a quick-draw minigame at noon (circle, wait, draw on the bell, a narrow Focus-style aim window), used in missions 5 and 7.
- The seven main missions from Bible §4 with every ✦ branch, both endings and the epilogue, each with a signature set piece built from vfx and camera work (the burning homestead, the canyon ambush, the snowy night chase, the burning vault).
- Side content: recruitment missions for Hollis, June and Abel; procedural bounties from the sheriff's board (dead or alive); six delivery and escort jobs; horse-breaking jobs; three stranger quest chains of 2–3 steps each.
- Road encounters: at least 12 types (snakebitten stranger, broken wagon, ambush, robbery in progress, lawman transporting a prisoner, drunk duelist, lost traveler in the mountains, wolves attacking a rider, poacher, runaway horse, funeral procession, travelling preacher) with honor choices, triggered by distance ridden with cooldowns and regional pools — one every 2–4 minutes of riding on average.
- Opening: New Game starts on the Fort Granger road at dawn, with mission 1 as the tutorial.
- tests/test-missions.html: mission picker, step skipper, branch flags, encounter trigger.

Acceptance: the story is completable start to finish on both honor paths; failing any mission restarts at its checkpoint without breaking state; encounters never spawn in towns or during missions.
Fun check: play missions 1–3 back to back. If anything drags, cut it or add a beat.
```

### Part 16 — Save, performance, polish & release

```text
PART 16 — Save, Performance, Polish & Release
Attach: PROGRESS.md (full), src/core/Save.js, src/core/Settings.js, src/main.js, and every file named under Known issues

Goal: Ship it.

Build:
- Save and load: audit every system's serialize/deserialize; autosave at camp, sleep, mission checkpoints and every 5 minutes outside combat; save versioning with migration; graceful handling of corrupted saves.
- Performance pass: verify evenly paced 30 fps and zero shader-compile hitches, tune dynamic resolution and VFX counts per tier, profile hotspots, merge static geometry, audit instancing, set LOD distances per preset, tune shadows, remove garbage-collection spikes (pool vectors and particles), smooth chunk streaming, and make Low run on weak phones; test on a real mid-range Android phone and cap Medium at 30 fps to avoid thermal throttling.
- Onboarding: contextual tips (first ride, first gunfight, first hunt, first camp) that never repeat; control hints that switch between keyboard and gamepad.
- Polish: ui/PhotoMode.js (free camera, filters, hidden HUD, time freeze), loading-screen tips, the camera and animation polish list from PROGRESS, consistent UI sounds, a typo pass over all text.
- Balance: Story, Normal and Hard presets adjusting damage, enemy accuracy and economy.
- Offline and installable: vendor Three.js into /lib (plus the Rye font file, or use the serif fallback) and point the import map at local files; add a web manifest, service worker and app icons drawn in code so the game installs from the browser.
- Android and iOS apps with Capacitor: package.json, capacitor.config.json (webDir www/), a script that copies the game into www/, Android and iOS projects, landscape lock, fullscreen, the Preferences plugin for saves and the Haptics plugin. Write step-by-step instructions for Android Studio (run on my phone over USB, then a signed AAB for Google Play) and for Xcode on a Mac (run on my iPhone, then TestFlight).
- Release docs: README with controls and credits, notes for GitHub Pages and itch.io, and a final PROGRESS entry with the full feature list.

Acceptance: a fresh player can play start to finish and save and reload anywhere safe; no console errors; the Android build holds 30 fps on a mid-range phone in Copperbell at night in the rain, and installs and saves correctly on a real device.
Fun check: hand the game to a friend and watch the first 20 minutes without helping. Fix whatever confuses them.
```

## Helper prompts

These go around the build prompts, each in a new chat with GAME\_BIBLE.md and PROGRESS.md attached.

### Bug fix

```text
BUG FIX — Sundown Trail
Attached: GAME_BIBLE.md, PROGRESS.md and the files involved.
Last part merged: Part [N]
What I did: [steps]
What I expected: [...]
What happened: [...]
Console errors, copied in full with file:line: [...]

Find the root cause before changing code and explain it in two or three sentences. Then deliver complete fixed files in a zip (no partial snippets) and a one-line PROGRESS note. Don't rename any public API or event.
```

### Continue a long part

```text
CONTINUE — Part [N], step [X]
Attached: GAME_BIBLE.md, PROGRESS.md and the files delivered so far for this part.
The last chat ended after: [what was delivered]. The remaining plan was: [paste it].
Continue with step [X] exactly as planned, under the same rules as the Session Starter.
```

### Integration check (every 3–4 parts)

```text
INTEGRATION CHECK
Attached: GAME_BIBLE.md, PROGRESS.md and the whole src/ folder as a zip.
Audit the code against the Bible: API names, event names and payloads, the module manifest, System lifecycle, fallbacks, dispose and leaks, the performance budget and save coverage. List mismatches by severity, then deliver fixes as complete files in a zip with a PROGRESS entry. Don't add features.
```

### Fun pass

```text
FUN PASS — [system: riding / gunfights / hunting / town / ...]
Attached: GAME_BIBLE.md, PROGRESS.md and the relevant files.
How it feels right now: [honest notes — what's boring, floaty, frustrating or confusing].
Act as a game designer first: diagnose why it feels that way (feel, feedback, pacing, readability) and propose up to five concrete changes ranked by impact and effort. Then implement the top three with TUNING values exposed, and deliver complete files in a zip.
```

### New feature

```text
NEW FEATURE — [feature]
Attached: GAME_BIBLE.md, PROGRESS.md and related files.
First check the feature against the Bible's pillars and scope guardrails and tell me in a few lines whether it fits and what it costs. If I confirm, update the Bible section it touches, build it as a new module listed in core/modules.js with a fallback, and deliver as usual.
```

### Bible update (every 3–4 parts)

```text
BIBLE UPDATE
Attached: GAME_BIBLE.md, PROGRESS.md.
Fold every decision in PROGRESS.md that changed or extended the Bible back into GAME_BIBLE.md (APIs, events, data, numbers) and bump the version. Then compress PROGRESS.md entries older than the last three parts into a short summary that keeps every public API and known issue. Give me both full files.
```
