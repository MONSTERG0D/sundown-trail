# GAME\_BIBLE.md — Sundown Trail

Single source of truth for every build chat. Version 1.2, 28 Oct 2026 (Blender-baked assets allowed). When a part changes a rule, update this file and note the change in PROGRESS.md.

## 1. Vision

Sundown Trail is a compact, atmospheric open-world western for Android and iOS phones, built as a web game that also runs in desktop browsers. You play Eli Rourke, an ex-outlaw who rides home to Ashwater County in autumn 1899 to take back his family's stolen ranch, the honest way or the outlaw way. Every choice moves your honor and changes how the territory treats you.

It borrows the slow-burn immersion of Red Dead Redemption 2 — a horse you bond with, golden-hour rides, honor, campfires, a living town, sudden violence — in an original world built entirely from code: stylized mid-poly visuals, smooth procedural animation, rich special effects and generative music. It uses no names, characters, places, logos or music from Rockstar's games.

Target: 4–6 hours of content in a 2 × 2 km world with one town, two outposts, the ranch, seven story missions, side jobs, hunting and road encounters. Platforms: Android 9+ and iOS 16.4+ as installable apps (Capacitor) or an installed web app, plus desktop Chrome, Edge and Firefox for development. Input: touch first, with keyboard, mouse and gamepad also supported. Performance: a locked, evenly paced 30 fps on a mid-range phone; 30 or 60 fps on newer phones and laptops.

## 2. Design pillars

| Pillar | What it means in practice |
| --- | --- |
| The ride is the reward | The horse feels alive and responsive; light and weather make travel beautiful; something worth stopping for happens every 2–4 minutes of riding. |
| Every shot has weight | Gunfights are punchy and readable: recoil, echo, dust, hit reactions. Focus slow-motion is the power fantasy, earned rather than spammed. |
| Choices leave marks | Honor changes prices, greetings, the law's patience, missions and the ending, and the game shows feedback the moment it changes. |
| A home worth fighting for | Money always has a meaningful sink: the ranch grows visibly from ruin to homestead, and companions bring it to life. |
| A world that doesn't wait | Day and night routines, weather, wildlife and strangers carry on with or without you. |

Feel rules for every part: input responds within one frame; cameras move on critically damped springs, never linear snaps; big moments combine sound, camera shake, particles and a brief time dip; the HUD stays minimal and fades when idle.

## 3. Scope guardrails

Everything in this Bible is in scope. Out of scope unless a later Bible version adds it: multiplayer, swimming (deep water pushes you back to shore), interiors beyond the saloon, general store, gunsmith, sheriff's office, hotel and ranch house, character creation beyond outfits and hats, fishing, trains, first-person mode, crafting trees and online features. A part tempted to add something outside scope lists it under "Stretch ideas" in PROGRESS.md instead.

## 4. Setting, characters and story

Autumn 1899, Ashwater County, a fictional frontier territory where land companies are fencing the open range. Tone: melancholic, dry humor, quiet beauty, sudden violence — western, not grimdark. Violence is stylized: small dark-red puffs, no gore, no dismemberment; animal kills and skinning cut away with a fade.

Premise: Eli Rourke, 38, walks out of the Fort Granger stockade after six years. His late father's ranch has been seized by the Blackstone Land & Cattle Company with a forged deed signed by Judge Thaddeus Crane, who also owns Copperbell's sheriff. The honest path runs through evidence and the circuit marshal; the outlaw path runs through robbery, fire and fear.

| Name | Role | Notes |
| --- | --- | --- |
| Eli Rourke | Player | 38, weathered, dry wit, regretful but capable; brown duster, flat-brim hat |
| Juniper | Eli's horse | Bay mare, steady and brave; renamable |
| Mae Dorsey | Family friend, cook | Lives in the ruined ranch house; sharp-tongued, warm; gives the first missions |
| Judge Thaddeus Crane | Antagonist | Owns Blackstone Land & Cattle; polished, patient, ruthless |
| Silas Vane | Crane's enforcer | Fastest gun in the county; final duel |
| Sheriff Amos Pruitt | Copperbell sheriff | Crane's man; can be pressured or exposed |
| Marshal Ruth Okafor | Circuit marshal | Incorruptible; ally on the honest path |
| Wendell Pike | Forger | Nervous, hiding with bandits; can be spared or killed |
| Jack Ransome | Cinder Boys leader | Bandit gang in the Saltmesa canyons |
| Hollis Grant | Retired gunslinger | Companion; trains Focus and trick shots |
| June Whitfield | Telegraph operator | Companion; brings job leads and bounty tips |
| Abel Hutchins | Horse wrangler | Companion; sells breeds, runs horse-breaking jobs |

Main story: seven missions; ✦ marks an honor choice.

1. Homecoming — Ride in at sunrise on the Fort Granger road, reach the ruined ranch, meet Mae, make the first camp. Teaches movement, riding, whistle and camp.
2. Paper and Lead — In Copperbell, learn about the forged deed, meet Sheriff Pruitt, shop, greet and antagonize; ends in a saloon brawl that teaches fistfighting. ✦ Help or ignore a cheated homesteader.
3. Blackstone Weather — Blackstone thugs torch a homestead; drive them off. Teaches shooting, cover and Focus. ✦ Spare or execute a surrendering thug.
4. The Payroll Road — ✦ Rob Blackstone's payroll coach (big money, −honor) or escort Marshal Okafor's evidence wagon (+honor). Both paths reveal that Wendell Pike forged the deed.
5. Saltmesa — Track Pike to the Cinder Boys' canyon hideout, survive the canyon shootout, win a noon duel with Jack Ransome. ✦ Spare Pike (he testifies) or kill him (take his ledger).
6. Greywind — The original deed sits in Blackstone's lumber-camp office in the snowy pass. Night infiltration, stealthy or loud, then a downhill horse chase.
7. Sundown — Honor ≥ 20: bring deed and testimony to Okafor, hold the courthouse against Crane's men, win a quick-draw duel with Silas Vane, see Crane arrested. Honor < 20: storm Crane's estate, burn the deed vault, duel Vane, keep the ranch by force as a wanted man. An epilogue at the ranch reflects honor, companions and ranch level.

## 5. World layout

The world is 2048 × 2048 m centered on the origin: 1 unit = 1 m, Y is up, north is −Z, east is +X. Terrain height runs from 0 to about 260 m, and the river surface sits near y = 2 in the valley. Generation is deterministic from WORLD\_SEED = 1899, so every part sees the same world.

Regions. The Greywind Range fills the north (z < −450): steep pine slopes, granite cliffs, snow above 180 m and a waterfall at the river's source. The Ashwater Valley is the heart of the map: rolling golden grassland and oak groves, with the river winding north to south. The Blackstone Hills rise in the east as fenced grazing land, and Saltmesa fills the southwest (x < −250, z > 350) with red terraced mesas, a canyon maze, a salt pan, sagebrush and cactus.

| Location | Position (x, z) | Purpose |
| --- | --- | --- |
| Copperbell | (40, 60) | Main town, east bank of the river |
| Rourke Ranch | (−420, −160) | Player home on a low hill, west bank |
| Blackstone Estate | (620, 180) | Crane's fenced, guarded mansion |
| Saltmesa Trading Post | (−560, 640) | Desert outpost: store, butcher, stable, cantina |
| Cinder Boys hideout | (−820, 860) | Bandit camp deep in the canyons |
| Greywind Lumber Camp | (320, −720) | Blackstone sawmill and office in the snowy pass |
| Hanging Oak | (−150, 380) | Lone oak with a frayed rope; eerie at night |
| Old Mission ruins | (480, 620) | Crumbling adobe; encounter spot |
| Stone Arch | (−700, 420) | Desert landmark |
| Mirror Lake | (−260, −560) | Foothill lake rich in wildlife |
| Fort Granger road end | (1000, −80) | Map edge where the game begins |

River control points (x, z), north to south: (120, −1000) → (150, −640) waterfall → (60, −380) → (−10, −120) → (−20, 60) → (−60, 300) → (−200, 560) → (−420, 880), where it fades into the salt pan.

Roads are Catmull-Rom splines, 6 m wide, flattened into the terrain: Fort Granger road → Copperbell; Copperbell → Rourke Ranch over a wooden bridge just northwest of town; Copperbell → Blackstone Estate; Copperbell → Saltmesa Trading Post through a shallow ford, then a trail to the hideout; Copperbell → Greywind Lumber Camp with switchbacks past the waterfall; a trail from the ranch to Mirror Lake.

Bounty regions are copperbell (valley), blackstone (east hills), saltmesa (southwest) and greywind (north); terrain.getRegionAt returns the nearest of the four.

## 6. Systems and numbers

Player. Health 100, stamina 100 (sprint drains 18/s; regen 12/s after a 1 s pause), Focus 100. Speeds: walk 1.6 m/s, run 4.2, sprint 6.8, crouch 1.3; jump height 1.1 m; fall damage starts at 6 m. Three cores (health, stamina, focus) run 0–100 and drain fully over about two in-game days; a core under 25 halves that bar's regeneration, and food, sleep and tonics refill them.

Horse. Gaits: walk 2.0 m/s, trot 4.5, canter 8.0, gallop 12.5. Tap sprint to step up one gait and hold it to keep pace; gallop drains horse stamina 10/s, and spurring an exhausted horse makes it stumble and slow. Whistle range is 250 m. Bonding XP: ride 1 per 100 m, pat 5, brush 15, feed 10, calm in danger 10. Levels 1–4 at 0/100/300/600 XP each add +4% top speed and +15 max stamina; level 2 unlocks rear, level 3 skid stops and tight turns, level 4 keeps calm under gunfire. Horse health is 100; it carries up to three pelts and gives access to the saddlebags.

Weapons (damage against 100-HP humans; headshot ×2.5, limb ×0.6):

| id | Name | Damage | Shots/s | Mag | Reload (s) | Range (m) | Spread (°) | Price |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| revolver | Drover .45 revolver | 34 | 2.0 | 6 | 2.4 | 45 | 1.2 | starter |
| repeater | Harlan lever repeater | 40 | 1.4 | 12 | 3.2 | 80 | 0.6 | $180 |
| shotgun | Boone double-barrel | 12 × 8 pellets | 1.2 | 2 | 2.6 | 18 | 6.0 | $160 |
| rifle | Longshot rolling-block | 95 | 0.6 | 1 | 1.8 | 200 | 0.2 | $260 |
| bow | Ash hunting bow | 60 | 0.8 | 1 | 0.9 | 60 | 0.5 | $90 |
| knife | Skinning knife | 45 | 1.5 | – | – | 1.6 | – | starter |
| lasso | Rope lasso | 0 | – | – | – | 14 | – | starter |

Focus. Usable while aiming: time scale drops to 0.3 for everything except camera and UI, and the meter drains 22 per real second. Sweep the crosshair to mark targets (up to the rounds left in the gun), then release to fire at each mark in order; each kill refills 8 Focus. Hollis Grant's training adds level 2: chest auto-marking on aim and 30% slower drain.

Honor. Ranges −100 to +100 and starts at 0. Tiers: Villainous ≤ −60, Outlaw −59 to −20, Drifter −19 to 19, Respected 20 to 59, Honorable ≥ 60. Shop prices scale from ×1.15 (Villainous) to ×0.85 (Honorable); lawmen warn Respected-or-better players before shooting; some townsfolk refuse to talk to Outlaws; encounters, mission branches and the ending check honor.

| Action | Honor |
| --- | --- |
| Greet a stranger (once per NPC per day) | +0.5 |
| Help a stranger in an encounter | +5 |
| Spare a surrendering enemy | +4 |
| Return lost property | +3 |
| Pay off a bounty | +2 |
| Donate at church ($5 each, max +10 per day) | +1 |
| Loot a civilian body | −0.5 |
| Start a fight by antagonizing | −1 |
| Leave a hogtied person in danger | −3 |
| Steal a horse | −4 |
| Rob someone | −5 |
| Execute a surrendering enemy | −6 |
| Kill an innocent | −10 |
| Kill a lawman | −12 |

Wanted. A crime adds bounty in its region: assault $5, horse theft $15, robbery $20, murder $40, murder of a lawman $60. Witnesses run to report within 25 s; aiming at them or stopping them prevents the report. Level 1: lawmen investigate and offer arrest; level 2: shoot on sight; level 3: mounted posse. Escape by leaving the search circle (200 m around the last sighting, shrinking) and staying unseen for 30 s. Pay bounties at a sheriff's office or post office; an unpaid bounty above $50 sends occasional bounty hunters.

Economy. Starting money is $12.

| Income | Amount |
| --- | --- |
| Bounty, dead / alive | $20–60 / $35–120 |
| Pelts ★ / ★★ / ★★★ | rabbit $1/2/3 · coyote $2/4/6 · deer $3/6/10 · elk $5/10/16 · wolf $6/12/20 · bear $12/25/45 |
| Delivery or escort job | $15–40 |
| Story mission | $25–150 (payroll robbery $600) |
| Selling valuables | $5–80 |
| Ranch income, fully upgraded | up to $35 per day |

| Cost | Amount |
| --- | --- |
| Food | $0.25–3 |
| Tonics | $5–12 |
| Ammo | $1.50–3 per box |
| Hotel room / bath | $1 / $0.75 |
| Guns | $90–260 |
| Hats and coats | $6–40 |
| Horses | $60–450 |
| All ranch upgrades | $2,400 total (below) |

Ranch upgrades: house repair $300 (bed, save, wardrobe), barn $400 (stable, second horse), corral $250 (horse breaking, breeding income), garden and chicken coop $150 (daily food), smokehouse $200 (better meat prices), bunkhouse $450 (needed for a second companion), lookout tower $250 (threats show on the map), windmill and well $400 (ranch income ×1.5).

Time and death. One in-game day lasts 40 real minutes (tunable), and a new game starts at 06:10 on day 1. Sleeping at camp, the hotel or the ranch skips to morning or evening and autosaves. On death you respawn at the last camp, ranch or town, lose 5% of carried money, and your horse returns; missions restart at their last checkpoint.

## 7. Art direction

Stylized mid-poly: smooth-shaded forms with bevelled edges, PBR materials (MeshStandardMaterial) and procedural textures — baked in Blender from procedural materials (see §10, Assets) or drawn on canvas — wood grain, leather, cloth weave, bark, rock strata, plus normal and roughness maps for detail the geometry doesn't carry. The target sits between a stylized indie game and RDR2's realism: readable silhouettes, believable materials, and light, fog and color grading carrying the mood. Faces have modeled eyes that blink, brows, nose, lips and ears, with beard, mustache and hair variants; clothing and hats define each character.

Mid-poly triangle budgets per level of detail (LOD0 near, LOD1 mid, LOD2 far):

| Asset | LOD0 | LOD1 | LOD2 |
| --- | --- | --- | --- |
| Eli (player) | 9k | 4k | 1.5k |
| NPC human | 6k | 2.5k | 800 |
| Horse | 8k | 3.5k | 1k |
| Elk, bear, wolf, deer | 5k | 2k | 600 |
| Rabbit, bird, turkey | 1.5k | 600 | billboard |
| Tree (trunk + foliage cards) | 2.5k | 900 | impostor card |
| Building | 4–8k | 2k | 400 |
| Rock or prop | 300–1.5k | 40% of LOD0 | culled |

Animation must look smooth at 30 fps: weighty, readable motion with anticipation and follow-through. Poses are sampled continuously with cubic Hermite curves and quaternion slerp, never stepped; transitions use 0.15–0.3 s crossfades or inertial blending; feet and hands use IK; secondary motion (duster tails, hat brims, saddlebags, mane and tail) runs on critically damped springs. The game renders at an evenly paced, locked 30 fps on Medium, never wobbling between 30 and 60, with optional camera motion blur for fast pans.

Special effects are a pillar of the look. Every part spawns them through one shared system (render/VFX.js, built in Part 2), so they share pooling, quality tiers and shader warmup.

| Category | Effects | Tiers |
| --- | --- | --- |
| Gunplay | Muzzle flashes with a light pulse, lingering gun smoke, shell ejection, tracers, impacts by surface (dust, splinters, sparks, stone chips, water, shattering bottles), small dark-red mist on living targets (never gore), bullet holes, ink-cross Focus marks, slow-motion kill cam on the last enemy | All; High adds soft smoke and haze |
| Riding | Hoof dust trails, mud and water splashes, snow puffs, hoof and boot prints, breath vapor on cold mornings, sweat sheen after long gallops | All; prints and vapor from Medium |
| Weather | Rain with splashes and ripples, wet reflective ground, branching lightning, fog banks, snow, a rainbow after storms | All; reflections and fog banks from Medium |
| Light | God rays through trees and windows, lamp and lantern glow halos, campfire flicker, dust motes in light shafts, shooting stars | Glow on all; god rays on High, a cheap version on Medium |
| Fire | Campfire embers, chimney smoke, burning buildings with smoke columns, forge sparks, scripted explosions with debris | All, counts scaled |
| Nature | Fireflies at dusk, falling aspen leaves, pollen in sunbeams, tumbleweeds, dust devils, desert heat haze, waterfall mist | Medium and High |
| Camera | Bloom, grading by time and weather, film grain, vignette, depth of field in cutscenes and photo mode, camera motion blur | Grading on all; DOF and blur on High, light blur on Medium |

Palettes. Valley: grass #b8a25a and #8c8a46, soil #a07c4f, oak #4f5b2e. Highlands: pine #2f4a35 and #24382b, granite #7c7f86, snow #eef1f4. Saltmesa: sand #c9824a, mesa red #a4502f, sage #8f9a6a, salt #e8e1d0. Buildings: wood #6b4a2f, weathered paints #b5562f, #3f5a6b and #d8c7a0.

Light. Dawn is pink-gold, noon neutral and warm, golden hour amber with long shadows, dusk purple-orange, night blue-teal moonlight that stays readable. Post-processing: ACES filmic tone mapping, exponential fog matched to the horizon color, subtle film grain, soft vignette and a gentle warm grade. Focus mode adds desaturated sepia, a heavy vignette and a faint shimmer at the screen edges.

UI. Aged parchment panels, ink text #2b1d12, rust accents #8a3b1e. Display font "Rye" from Google Fonts with a Georgia/serif fallback; body text in Georgia/serif. Icons are drawn in canvas or inline SVG in an ink-stamp style, and HUD elements stay small, low-contrast and fade out when idle. On phones the game is landscape-only, respects safe-area insets around notches, and every touch target is at least 48 px.

## 8. Audio direction

All sound is synthesized live with the Web Audio API, and the score is original and generative. Instruments: plucked steel-string guitar (Karplus-Strong), harmonica (filtered sawtooth with breath noise and vibrato), fiddle, upright bass, honky-tonk piano (detuned pairs), banjo, whistling, low drums and frame drum, tremolo strings and pads.

Main motif, recurring and re-harmonized in every mood: A3 D4 E4 F4 | E4 D4 A3 | C4 D4 (held), in D Dorian with a slow 6/8 lilt.

| Mood | Key, BPM | Character |
| --- | --- | --- |
| explore | D Dorian, 72 | Sparse guitar arpeggios, distant harmonica, long silences |
| ride | D Dorian, 96 | Galloping 6/8 rhythm guitar and bass, fiddle on the motif |
| town | G major, 104 | Light banjo and guitar |
| saloon | C major, 120 | Diegetic honky-tonk piano, positional, inside only |
| night | A minor, 60 | Solo harmonica or whistle over a soft pad |
| ranch | G major, 84 | Warm guitar and fiddle; hopeful motif |
| tension | D minor, 90 | Tremolo strings, heartbeat drum, no melody |
| combat | D Phrygian, 132 | Driving drums, low strings, stabbing guitar |
| victory / death | stingers | 4–6 s phrases resolving the motif major or minor |

Moods crossfade over 2–4 s on bar boundaries; combat intensity adds layers; music ducks 60% under dialogue; exploration music plays in phrases separated by 20–60 s of ambience. Ambience by biome: valley wind and meadowlarks, river water, pine wind and ravens, dry desert wind and hawks; at night crickets, owls and distant howls; rain and thunder layered by weather. Reverb presets: outdoor (short), canyon (long slapback), interior (small room).

SFX catalog — exact names for audio.play:

```text
revolver_fire repeater_fire shotgun_fire rifle_fire bow_release arrow_hit dry_fire
reload_revolver reload_repeater reload_shotgun shell_drop bullet_flyby
bullet_impact_dirt bullet_impact_wood bullet_impact_metal bullet_impact_flesh
punch_hit punch_whoosh body_fall knife_slash
footstep_{grass|dirt|road|sand|rock|snow|wood|mud|water}
hoof_{walk|trot|canter|gallop}_{grass|dirt|road|sand|rock|snow|wood|water}
horse_snort horse_whinny horse_hurt saddle_creak whistle_call lasso_throw lasso_tighten
door_open door_close coins cash_register pickup eat drink glass_clink
ui_click ui_hover ui_open ui_close notify honor_up honor_down focus_enter focus_exit heartbeat
campfire_loop cooking_sizzle skin_cut thunder rain_loop wind_loop river_loop crickets_loop
owl wolf_howl coyote_yip wolf_growl bear_roar deer_bleat bird_meadowlark bird_raven bird_hawk
crowd_murmur_loop church_bell voice_blip_{low|mid|high}
```

## 9. Controls

All bindings are rebindable in Settings.

| Action | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Move / look | WASD / mouse | Left / right stick |
| Sprint; spur horse (tap) | Shift | L3 |
| Crouch / stealth | Ctrl | B |
| Jump; horse jump | Space | A |
| Interact, mount, dismount | E | X |
| Social menu (greet, antagonize, rob, defuse) | Hold Q near an NPC | Hold D-pad up |
| Whistle for horse | H | Y |
| Aim / fire | Right / left mouse | LT / RT |
| Reload | R | RB |
| Weapon wheel | Hold Tab | Hold LB |
| Holster / draw | X | D-pad down |
| Focus (while aiming) | V | R3 |
| Camera mode; cinematic ride cam | C; hold C while riding | Tap / hold D-pad right |
| Map | M | Back |
| Satchel; make camp | I; hold B | Tap / hold D-pad left |
| Journal | J | Pause menu |
| Pause | Esc | Start |

Touch is the primary scheme on phones; Part 14 lets players move, resize and fade every button.

| Action | Touch |
| --- | --- |
| Move; sprint | Floating joystick on the left half; push to the edge to sprint |
| Look | Drag anywhere on the right half |
| Spur horse | Tap the spur button to step up a gait; hold to keep pace |
| Jump; horse jump | Jump button |
| Interact, mount, dismount | Context button that appears with its label |
| Social menu | Tap an NPC's name tag |
| Whistle for horse | Horse button, top right |
| Aim / fire | Hold Aim, tap Fire; aim assist on by default |
| Reload | Tap the ammo counter |
| Weapon wheel | Hold the weapon icon and slide |
| Focus | Focus button, shown while aiming; tap targets to mark them |
| Crouch | Crouch toggle |
| Map, satchel, journal, pause | Icons along the top edge; make camp from the satchel |

Haptics pulse on shots, hits and hard landings, and gyro aiming is an optional setting.

## 10. Technical contract

Every part must match this section exactly; it is what lets parts built weeks apart plug together.

Stack. Three.js r160 through an import map from jsDelivr, vanilla JavaScript ES modules, no build step and no other libraries (optional Google Font "Rye" with a serif fallback).

Assets (from version 1.2). Everything is still made procedurally, but it may be baked in Blender (5.x, driven through the Blender MCP) instead of generated at runtime: a Python script in `tools/blender/` builds procedural materials or models and writes the results into `assets/` (WebP textures, at most 1024 px, colour plus a packed normal/roughness map; later glTF models within the §7 triangle budgets). Rules: every baked asset is reproducible from its script, original (no third-party textures or models unless their licence allows redistribution inside the game), loaded asynchronously, and backed by a code-generated fallback so the game still runs if `assets/` is missing. Phones load textures at 512 px (Low and Medium) and laptops at 1024 px (High). The game runs from any static server such as `python -m http.server`, and saves go to localStorage (Capacitor Preferences on phones). Part 16 packages the same files as Android and iOS apps with Capacitor and adds a web manifest and service worker; those builds load Three.js and fonts from local files instead of the CDN.

```html
<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"
} }
</script>
```

Folders:

```text
sundown-trail/
  index.html  style.css  README.md  GAME_BIBLE.md  PROGRESS.md
  src/
    main.js          boot sequence + game loop
    core/            Part 0: Game, System, EventBus, Events, Input, CameraRig, Physics, Entities,
                     Interaction, UI, AudioEngine, Inventory, Wallet, Save, Settings, DebugPanel,
                     ModuleLoader, modules.js, Fallbacks, utils/ (rng, noise, math, pool)
    data/            Part 0: world.js, items.js, weapons.js, economy.js, honor.js
    world/           Parts 1-3: Terrain, Sky, Weather, Vegetation, Water, Props (+ helper subfolders)
    render/          Part 2: PostFX, VFX and vfx/ (effect library)
    characters/      Part 4: CharacterFactory, HumanRig, HumanAnimator, Player (placeholder from Part 0)
    horse/           Part 5: HorseSystem, HorseRig, HorseAnimator, HorseController
    combat/          Part 6: CombatSystem, Weapons, Focus, WeaponWheel, Effects, Melee, Lasso
    ai/              Part 7: NPCSystem, NPC, Brain, Perception, Navigation, LawSystem
    social/          Part 8: Social, Dialogue, Honor, Voice, dialogues/
    town/            Part 9: TownSystem, Buildings, Interiors, Shops, Signs
    wildlife/        Part 10: Wildlife, Animals, AnimalRig, Hunting
    survival/        Part 10: Survival, Camp, Cooking
    audio/           Parts 11-12: SFX, Ambience, Music, synth/, music/
    ranch/           Part 13: Ranch, RanchBuilder, Ledger, Companions
    ui/              Part 14: HUD, Minimap, MapScreen, Menus, Satchel, Journal; Part 16: PhotoMode
    missions/        Part 15: MissionSystem, Duel, Encounters, missions/, encounters/
  assets/            baked asset files (Part 1: terrain/ ground textures); always optional, code fallbacks exist
  tools/blender/     Blender scripts that bake everything in assets/ (Part 1: terrain_materials.py)
  tests/             one standalone page per part: test-core.html, test-terrain.html, ...
```

Boot. main.js creates the Game and the core systems, then ModuleLoader dynamically imports each entry of core/modules.js in order. A module that fails to load (not built yet) is skipped with a clear console note such as "\[loader\] terrain not built yet (Part 1)", and game.sys(id) returns its fallback. All systems then run init() in order, the title screen appears and the loop starts; browser 404s for unbuilt modules are expected.

System interface — every module's default export extends this class:

```js
export default class System {
  constructor(game) { this.game = game; }
  async init() {}              // build meshes, register colliders, listen to events
  update(dt, rawDt) {}         // dt = rawDt * game.timeScale; rawDt clamped to 0.05 s
  lateUpdate(dt, rawDt) {}     // after every update: cameras, follow-UI
  serialize() { return null; } // JSON-safe slice for saves
  deserialize(data) {}         // must accept missing or older data
  dispose() {}
}
```

Game API (src/core/Game.js):

```text
game.renderer  game.scene  game.camera  game.cameraRig
game.events    on(evt, fn) · off · once · emit(evt, payload)
game.input     isDown(action) · pressed(action) · released(action) · mouseDelta · lockPointer()
game.entities  add(e) · remove(e) · byId(id) · query({ position, radius, type, faction })
game.physics   addCollider(desc) · removeCollider(c) · moveCapsule(pos, vel, radius, height, dt) · raycast(origin, dir, max, opts)
game.interact  register({ position|object, radius, label, key, condition, onInteract }) · unregister(handle)
game.ui        UI API below            game.audio  Audio API below
game.settings  get(key) · set(key, value)        game.save  save(slot) · load(slot) · autosave() · slots()
game.state     'title' | 'playing' | 'paused' | 'cutscene' | 'dead'
game.timeScale 1 normally; Focus sets 0.3, the weapon wheel 0.4
game.register(id, system) · game.get(id) → system or undefined · game.sys(id) → system or its fallback, never undefined
game.player    shortcut for game.sys('player')       game.debug  helpers, only with ?debug=1
```

Core systems always exist (Part 0, static imports): input, cameraRig, physics, entities, interact, ui, audio, inventory, wallet, save, settings, debug. Everything else loads from core/modules.js in this update order; the frame is rendered last through game.sys('postfx').render(), whose fallback is a plain renderer.render.

| id | File (under src/) | Part | Order |
| --- | --- | --- | --- |
| terrain | world/Terrain.js | 1 | 10 |
| sky | world/Sky.js | 2 | 12 |
| weather | world/Weather.js | 2 | 13 |
| vegetation | world/Vegetation.js | 3 | 15 |
| water | world/Water.js | 3 | 16 |
| props | world/Props.js | 3 | 17 |
| characters | characters/CharacterFactory.js | 4 | 20 |
| player | characters/Player.js | 0 placeholder, 4 final | 25 |
| horses | horse/HorseSystem.js | 5 | 30 |
| combat | combat/CombatSystem.js | 6 | 35 |
| focus | combat/Focus.js | 6 | 36 |
| npcs | ai/NPCSystem.js | 7 | 40 |
| law | ai/LawSystem.js | 7 | 41 |
| honor | social/Honor.js | 8 | 45 |
| dialogue | social/Dialogue.js | 8 | 46 |
| social | social/Social.js | 8 | 47 |
| towns | town/TownSystem.js | 9 | 50 |
| shops | town/Shops.js | 9 | 51 |
| wildlife | wildlife/Wildlife.js | 10 | 55 |
| hunting | wildlife/Hunting.js | 10 | 56 |
| survival | survival/Survival.js | 10 | 57 |
| camp | survival/Camp.js | 10 | 58 |
| sfx | audio/SFX.js | 11 | 60 |
| ambience | audio/Ambience.js | 11 | 61 |
| music | audio/Music.js | 12 | 62 |
| ranch | ranch/Ranch.js | 13 | 65 |
| companions | ranch/Companions.js | 13 | 66 |
| hud | ui/HUD.js | 14 | 70 |
| map | ui/MapScreen.js | 14 | 71 |
| menus | ui/Menus.js | 14 | 72 |
| missions | missions/MissionSystem.js | 15 | 75 |
| encounters | missions/Encounters.js | 15 | 76 |
| photo | ui/PhotoMode.js | 16 | 80 |
| postfx | render/PostFX.js | 2 | 99 (renders the frame) |
| vfx | render/VFX.js | 2 | 90 (shared effects) |

## 11. Shared contracts

Fallbacks (core/Fallbacks.js). terrain: flat ground at y = 0, biome 'valley', surface 'grass', no water, region 'copperbell'. sky: fixed 10:00 sun. weather: 'clear', wind (1, 0, 0.3). postfx: plain renderer.render. honor: value 0, tier 'Drifter', priceMultiplier 1. law: never wanted. Any other missing id: a no-op object whose methods return null.

Entities. Player, NPCs, animals and horses share one shape, and every hittable mesh sets mesh.userData.entity and mesh.userData.hitZone so combat can raycast it.

```text
entity = { id, type: 'player'|'npc'|'animal'|'horse',
  faction: 'player'|'law'|'civilian'|'blackstone'|'cinder'|'wildlife'|'predator',
  object3d, position (live Vector3), radius, height, alive, health, maxHealth,
  takeDamage({ amount, zone: 'head'|'torso'|'limb', source, weaponId, point, direction }) → { killed } }
```

Physics. Colliders are static shapes: { type: 'box'|'cylinder'|'sphere', position, size or radius + height, rotationY, surface, tag }. moveCapsule slides along colliders, steps up to 0.35 m, clamps to terrain height through game.sys('terrain').getHeightAt, and returns { position, grounded, hitWall }. raycast tests terrain, colliders and hittable meshes, returning { point, normal, distance, entity, hitZone, surface } or null.

UI API — Part 0 builds basic versions; Part 14 upgrades them without renaming anything:

```text
ui.notify(text, { icon, duration }) · ui.prompt(id, text, keyLabel) · ui.clearPrompt(id)
ui.setObjective(text | null) · ui.setWaypoint(x, z, label) · ui.clearWaypoint()
ui.subtitle(speaker, text, seconds) · ui.honorPulse(delta) · ui.moneyPopup(delta)
ui.setBars({ health, stamina, focus, horseStamina }) · ui.fade(toBlack, seconds) → Promise · ui.letterbox(on)
ui.openScreen(name, data) · ui.closeScreen() · ui.isScreenOpen() · ui.panel(html, opts) → element
style.css provides --parchment, --ink, --rust and the classes .sd-panel, .sd-button, .sd-title
```

Audio API — engine and buses in Part 0, sounds in Part 11, music in Part 12:

```text
audio.play(name, { position, volume, pitch, loop }) → handle { stop(fadeSeconds), setPosition(v3), setVolume(v) }
audio.register(name, generatorFn)            Part 11 registers synthesized sounds under catalog names
audio.setMusicMood(mood, { intensity }) · audio.duck(amount, seconds)
audio.setBusVolume('master'|'music'|'sfx'|'ambience'|'ui', v) · audio.setReverb('outdoor'|'canyon'|'interior')
Unknown names play nothing and warn once.
Moods: silence explore ride town saloon night ranch tension combat victory death mission
```

VFX API — Part 2 builds the engine plus the weather and light effects; later parts define their own effects in the library:

```text
vfx.spawn(name, { position, normal, direction, scale, color, parent, count }) → handle { stop(), setPosition(v3) }
vfx.decal(name, { position, normal, size, lifetime }) · vfx.trail(object3d, { width, color, life }) → handle
vfx.lightFlash({ position, color, intensity, radius, seconds }) · vfx.screen({ shake, flash, blur, seconds })
vfx.define(name, def) adds an effect · vfx.warmup() compiles every effect shader during loading
Quality tiers scale counts and drop High-only features; unknown names do nothing and warn once.
Library: muzzle_flash_{pistol|rifle|shotgun} gun_smoke shell_eject tracer bullet_hole focus_mark kill_cam
  impact_{dirt|wood|metal|stone|water|glass|flesh} (flesh = a small dark-red mist, never gore)
  hoof_dust foot_dust mud_splash water_splash snow_puff hoofprint footprint breath_vapor
  rain_splash ripple lightning_bolt fog_bank god_rays heat_haze rainbow shooting_star
  fire_small fire_large smoke_column chimney_smoke embers sparks explosion debris lamp_glow dust_motes
  fireflies falling_leaves pollen tumbleweed dust_devil waterfall_mist
```

Events (core/Events.js exports each as a constant; payloads in braces):

```text
game:start · game:pause · game:resume · game:saved {slot} · game:loaded {slot}
time:hour {hour, day} · time:dawn · time:dusk · weather:changed {from, to} · weather:lightning {position}
zone:entered {zone} · zone:exited {zone}
player:damaged {amount, source} · player:died · player:respawned · player:mounted {horse} · player:dismounted {horse}
horse:called · horse:gait {gait} · horse:bond {level} · horse:hurt · horse:died
weapon:equipped {weaponId} · weapon:fired {weaponId, position, shooter} · weapon:reloaded {weaponId}
combat:hit {target, zone, amount, killed} · combat:kill {target, weaponId, headshot} · focus:start · focus:end
npc:alerted {npc} · npc:surrendered {npc} · npc:died {npc, killer}
crime:committed {type, position, witnessed, region} · wanted:changed {level, region} · bounty:changed {region, amount} · law:escaped
honor:changed {value, delta, reason} · social:greet {npc} · social:antagonize {npc} · social:rob {npc}
dialogue:start {id} · dialogue:end {id, result} · money:changed {value, delta, reason} · item:added {id, qty} · item:removed {id, qty}
animal:killed {species, quality, position, weaponId} · hunting:skinned {species, quality}
core:low {core} · camp:made {position} · camp:slept {hours}
ranch:upgraded {structure, level} · companion:recruited {id}
mission:available {id} · mission:started {id} · mission:step {id, step} · mission:completed {id} · mission:failed {id, reason}
encounter:started {id} · encounter:resolved {id, outcome} · ui:screen {name, open}
```

System APIs — the cross-part contract:

```text
terrain    getHeightAt(x,z) · getNormalAt(x,z) · getBiomeAt(x,z) → 'valley'|'riverbank'|'highland'|'snow'|'desert'
           getSurfaceAt(x,z) → footstep surface · isWater(x,z) · getWaterDepth(x,z) · getRoadInfo(x,z) → {onRoad, distance}
           getRegionAt(x,z) → 'copperbell'|'blackstone'|'saltmesa'|'greywind' · raycast(origin, dir, max)
sky        timeOfDay (0-24) · day · setTime(h) · getSunDirection() · getMoonDirection() · isNight() · sunLight
weather    current: 'clear'|'cloudy'|'rain'|'storm'|'fog'|'snow' · set(type, seconds) · wetness (0-1) · wind (Vector3)
postfx     render() · setFocus(on) · flash(color, seconds) · setGrade(name)
characters createHuman({ seed, role, outfit, hat, colors, scale }) → Human
Human      object3d · setState(name, opts) · lookAt(v3|null) · aimAt(v3|null) · getAttach('handR'|'handL'|'hip'|'back'|'head')
           setRagdoll(impulse) · dispose()
           states: idle walk run sprint crouchIdle crouchWalk jump fall land aimPistol aimRifle aimBow fire reload holster draw
                   punch block hit death mount dismount ride sit talk wave carry hogtied skin cook sleep
player     position · yaw · velocity · state 'onFoot'|'mounted'|'aiming'|'dead'|'cutscene' · health · stamina · focus
           entity · horse · mount(horse) · dismount() · teleport(x, z) · setControl(enabled)
horses     playerHorse · createHorse({ seed, coat, name, breed }) → Horse
Horse      object3d · entity · gait · speed · stamina · bond {level, xp} · health · rider · pelts[] · saddleAttach
           call(position) · mount(rider) · dismount() · pat() · brush() · feed(itemId)
combat     current · isAiming · equip(id) · holster() · fire() · reload() · applyDamage(entity, info)
focus      active · meter · activate() · deactivate()
npcs       spawn(def) → NPC · despawn(npc) · nearby(position, radius, filter)
           def = { role, faction, name, seed, position, schedule, weapon, dialogue, hostile, persistent }
law        level · bounty(region) · reportCrime(type, position, opts) · payBounty(region) · isWanted()
honor      value · tier · change(delta, reason) · priceMultiplier()
dialogue   start(tree, { speaker, onEnd }) · active          social  registers NPCs itself; reacts through events
towns      zoneAt(position) · buildings(zone) · doorAt(position)
shops      open(shopId) · buy(itemId, qty) · sell(itemId, qty)
wildlife   spawn(species, position) · nearby(position, radius)   hunting  skin(animal) · peltsOnHorse()
survival   cores {health, stamina, focus} · eat(itemId) · use(itemId)
camp       canCamp() · make() · breakCamp() · sleep(hours)
ranch      level(structure) · upgrade(structure) · dailyIncome()  companions  recruit(id) · has(id) · list()
missions   register(def) · start(id) · active · complete() · fail(reason) · available()
encounters trigger(id?) · active
inventory  add(id, qty) · remove(id, qty) · count(id) · has(id, qty) · list(category)
wallet     money · add(amount, reason) · spend(amount, reason) → boolean
```

Data files. Part 0 writes these from this Bible; later parts read them and may append entries. data/world.js holds the seed, bounds, locations, roads, river points and regions. data/items.js holds id, name, category, basePrice and effects for: consumables (canned beans $1, jerky $0.75, coffee $0.50, apple $0.25, carrots $0.30, hay $0.50, health tonic $6, stamina tonic $5, focus tonic $8, horse reviver $12, horse brush), ammo (revolver and repeater rounds per 12 at $1.50 and $2, shotgun shells per 8 at $2, arrows per 6 at $1.50, rolling-block cartridges per 6 at $3), raw and cooked meat, pelts per species and quality, valuables (pocket watch, gold ring, silver locket, gold nugget), clothing (flat-brim, cattleman, bowler and gambler hats; duster, sheepskin coat, vest) and quest items (forged deed, original deed, Pike's ledger). data/weapons.js, data/economy.js and data/honor.js copy §6.

Save format: { version: 1, savedAt, slot, playtime, location, systems: { \[id\]: system.serialize() } }.

Coding rules. ES2020 modules; classes with JSDoc on public methods; a TUNING object at the top of each file; no globals except window.\_\_game with ?debug=1; seeded RNG (core/utils/rng.js) for anything world-related; dispose every geometry, material and texture you create; never block the main thread for more than 50 ms (spread heavy generation across frames); share materials and use InstancedMesh for repeats; keep files under about 800 lines by splitting helpers into sibling files; read input only through game.input actions so touch, keyboard and gamepad stay interchangeable, and never depend on hover, right-click or pointer lock. Frame pacing: main.js caps rendering to an evenly paced target (30 fps on Medium) and adjusts render scale from frame times; systems that need stability (physics, ragdolls, springs, cloth) substep internally at 1/60 s or less; nothing allocates per frame in hot paths (pool vectors, particles and effects); every effect goes through game.sys('vfx'), and every material registers for warmup so no shader compiles mid-game. Gameplay code talks to the Human and Horse APIs, never to raw meshes, so procedural models can later be swapped for CC0 glTF models without touching gameplay.

Performance budget, phones first. Medium is the phone default: a locked, evenly paced 30 fps on a mid-range Android phone, held by dynamic resolution between 0.6 and 0.85 render scale (device pixel ratio capped at 1.5); under 150 draw calls and 500k visible triangles; one 1024 shadow map near the player plus blob shadows for distant NPCs and animals; grass within 20 m; at most 12 active NPCs and 8 animals nearby; up to 1,500 live particles; all post effects merged into one full-screen pass with quarter-resolution bloom; no SSAO; memory under 600 MB. Low: 250k triangles, 400 particles, no real-time shadows, shorter view distance. High (newer phones, laptops): 30 or 60 fps by choice, under 300 draw calls and 1.2M triangles, 2048 shadows, grass within 45 m, 24 NPCs, 16 animals, 5,000 particles, soft particles, god rays, depth of field and motion blur. The game picks a preset on first launch from a short GPU benchmark, and players can change it.

Testing. Each part ships tests/test-\<name>.html that boots the Game with only the systems it needs plus fallbacks, shows its TUNING values as sliders in the debug panel (F1), and prints its controls on screen; every test page must also run in a phone browser with touch controls. The main game with ?debug=1 adds an FPS and draw-call overlay, coordinates and console helpers: \_\_game.debug.teleport(x, z), setTime(h), setWeather(type), giveMoney(n), giveItem(id, n), setHonor(v), spawn(kind), godMode().
