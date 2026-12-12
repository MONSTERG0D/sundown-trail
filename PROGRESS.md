# PROGRESS.md: Sundown Trail

One entry per part, newest last. Paste this file into every build chat with GAME_BIBLE.md.

## Part 0: Foundation and architecture (27 Oct 2026)

**Built:** the engine skeleton from GAME_BIBLE §10–11. It includes a module loader that skips unbuilt parts and fallbacks for all 35 manifest ids. Game loop with an evenly paced frame limiter (30 or 60 fps) and dynamic resolution. Input from keyboard and mouse (pointer lock), touch (floating joystick, right-half look, on-screen buttons) and gamepad. Third-person camera with collision, shake and FOV kicks. Grid-based physics: box, cylinder and sphere colliders, capsule movement with step-up, and raycasts. Also entities, interaction prompts and a DOM UI (HUD, notifications, prompts, fades, letterbox). Title, pause, save/load and settings screens. Web Audio engine (buses, 3D panning, reverb, ducking; silent until Part 11). Inventory, wallet, versioned saves (three slots plus autosave), persistent settings, a first-launch GPU benchmark with Low/Medium/High presets, debug overlay and tuning panel. Data files are filled from the Bible. A placeholder capsule player and a temporary test ground complete the playable part.

**Files:** index.html, style.css, README.md, package.json, src/main.js; src/core/: Game, System, EventBus, Events, Storage, Settings, Input, CameraRig, Physics, Entities, Interaction, UI, AudioEngine, Inventory, Wallet, Save, Quality, DebugPanel, ModuleLoader, modules, Fallbacks, TestGround, utils/{rng, noise, math, pool}; src/data/: world, items, weapons, economy, honor; src/characters/Player.js (placeholder); tests/test-core.html; tests/node/ (run-tests, check-syntax, register, three-loader, three-stub).

**Public API added beyond the Bible:**
- `game.quality` (current preset), `game.renderScale`, `game.fpsCap`, `game.fps`, `game.frameMs`, `game.isTouch`, `game.debugMode`.
- Game flow: `game.setState()`, `game.pause()`, `game.resume()`, `game.newGame()`, `game.continueGame()`, `game.loadSlot(slot)`, `game.quitToTitle()`, `game.startPoint()`, `game.applyQuality()`, `game.detectQuality()`.
- `input.move {x, y}` (x right, y forward, length ≤ 1); `input.look` (same as `mouseDelta`); `input.device` ('keyboard' | 'touch' | 'gamepad'); `input.keyLabel(action)`; `input.haptic(ms)`; `input.setTouchVisible()`; `input.setContextLabel()`; `input.captureNextKey(cb)`.
- `cameraRig.yaw`, `pitch`, `forwardXZ(out)`, `rightXZ(out)`, `snap()`, `setSpeedFactor(0..1)`, `setMode('follow' | 'aim' | 'ride' | 'cinematic')`.
- `physics.gravity`, `physics.query(minX, minZ, maxX, maxZ)` (returns a reused array). `moveCapsule()` returns a shared result object; copy it if you keep it.
- `entities.query()` returns nearest first when a position is given; an entity can set `hittable: false`.
- `ui.registerScreen(name, { build(ui, data), onClose })`, `ui.button(label, fn, { primary, disabled, className })`, `ui.topScreen()`, `ui.closeAll()`, `ui.update(rawDt)`.
- `audio.register(name, generator(ctx) → AudioBuffer or Promise, { bus, loop, volume, spatial })`, `audio.has(name)`, `audio.suspend()`, `audio.resume()`.
- `save.read(slot)`, `save.slots()`, `save.latest()`, `save.remove(slot)`.
- `game.debug.addTuning(name, TUNING, meta)`; always call it as `game.debug?.addTuning(...)` because it only exists in debug mode.
- Player additions: `spawn` (Vector3; later parts move it to the last camp, ranch or town), `crouched`, `grounded`, `surface`, `godMode`, `takeDamage()`, `respawn()`.

**Events added:** `settings:changed {key, value}`, `input:device {device}`, `input:unlocked`, `quality:changed {preset}`. Emitted so far: game:start, game:pause, game:resume, game:saved, game:loaded, player:damaged, player:died, player:respawned, money:changed, item:added, item:removed, ui:screen.

**Conventions decided in Part 0:**
- Collider positions: a box is placed by its center, a cylinder by its bottom center (vertical), a sphere by its center.
- A fallback may define `install(game)` (adds visuals) and `update(dt, rawDt, game)`. The test ground and the default sun belong to the terrain and sky fallbacks, so they vanish automatically once Parts 1 and 2 exist.
- Lights that should cast shadows set `light.userData.shadowCaster = true`, so quality changes can switch their shadows on and off.
- `postfx.render(game)` receives the game as its argument.
- Starting a new game or loading from inside a running session reloads the page with a request stored in sessionStorage (`sd.intent`). That gives every system a clean state, so no system needs a reset() method.
- New games start at `WORLD.start` (Fort Granger road) once terrain exists, and at (0, 6) on the test ground before that. The start kit lives in `data/items.js` as START_KIT.
- On-screen touch buttons for later parts are already declared in `TOUCH_BUTTONS` (Input.js), each with a `when(game)` test (Fire, Aim, Reload, Focus, Spur, Guns, Map, Bag, Horse). They appear once their system exists.
- Honor price multipliers for the middle tiers: Outlaw ×1.07, Respected ×0.93. Road control points and region centers in `data/world.js` were designed in Part 0.
- `package.json` has `"type": "module"` and npm scripts (`test`, `check`, `serve`). Part 16 adds Capacitor to it.

**Tunables:** `TUNING` in Game (dynamic resolution, autosave interval), Input (sensitivities, joystick radius, sprint edge), CameraRig (distances, shoulder offsets, FOVs, shake), Physics (gravity, step height), UI (notification timing) and Player (speeds, acceleration, stamina, jump, fall damage). `BENCH` in Quality.js sets the benchmark thresholds. Open the tuning panel with ?debug=1 and F1.

**Tests:** `npm test` passes 11 unit tests: RNG, noise, springs, event bus, settings, inventory and wallet, save round trip and corruption, capsule collisions and step-up, rays against every collider type, the module loader with missing parts, and data consistency. `npm run check`: all 38 JavaScript files pass the syntax check.

**Known issues:**
- Claude's workspace has no browser or GPU, so rendering, input feel and the touch layout have not been seen running yet. Go through the acceptance checklist and report anything odd with the Bug Fix prompt.
- The benchmark thresholds in `BENCH` are first guesses; retune them after trying a real mid-range phone.
- Dynamic resolution uses frame timing measured on the CPU, which is a heuristic.
- Anti-aliasing changes need a restart. Rye loads from Google Fonts and falls back to Georgia offline.
- The player is a capsule and the ground is a grid. Both are placeholders.

**Hooks left for later parts:**
- Part 1: implement the full terrain API, including `raycast`. The test ground disappears and the spawn moves to the Fort Granger road automatically.
- Part 2: Sky creates its own lights (flagged `shadowCaster`), background and fog. PostFX implements `render(game)` and should respect `game.renderScale`. VFX implements `warmup()`, which Game already calls during loading.
- Part 4: replace `characters/Player.js` and keep the same API, including `spawn`, `takeDamage()` and `respawn()`.
- Part 11: register sounds with `audio.register`. The UI already plays `notify`, `ui_click`, `ui_open`, `ui_close`, `honor_up` and `honor_down`.
- Part 14: upgrade `core/UI.js` without renaming methods; the touch layout editor can reuse the slot classes.
- Part 16: replace the `Storage` backend with Capacitor Preferences, and vendor Three.js into /lib.

**Fix (Part 0 browser test, 27 Oct 2026):** CameraRig could clip into crates, walls and posts (about 1.4% of close-quarters poses): a 0.4 m minimum boom length pushed the camera through blocking geometry, the boom ray could start inside a collider when the shoulder offset overlapped it, and pull-in was smoothed instead of instant. The boom is now a five-ray probe, the shoulder offset and the lagged pivot are swept against colliders, and pull-in is instant while push-out still eases. Tunables: added `probeRadius` and `shoulderOut`; removed the unused `zoomIn`. No public API changed.

## Part 1: Terrain and world layout (28 Oct 2026)

**Built:** the whole 2048 m world from `data/world.js` and WORLD_SEED. A pure generator (runs in a module worker, falls back to main-thread slices) builds a 1025 × 1025 grid at 2 m: the natural land on a 4 m lattice (Greywind Range with ridged peaks to ~258 m, a river valley through it, a granite step for the waterfall and a 182 m snowy pass at the lumber camp; rolling Ashwater Valley; Blackstone Hills; Saltmesa's terraced mesas, canyon maze round the hideout and a flat salt pan), then carves the river (meanders pinned at the waterfall, bridge and ford; water level never above the land; ~2 m in the valley), Mirror Lake, flat pads at every location and the roads (smoothed, grade-limited profiles, cut-and-fill shoulders, a bridge deck and a ford). Biome, footstep-surface and splat maps come from the finished heights. The result is cached in IndexedDB. Rendering: 128 m chunks with 2/4/8 m LODs plus 512 m far blocks at 16 m, skirts against cracks, nearest-first streaming within a 4 ms budget; one splat material (8 canvas-painted layers in a texture array in the Bible palettes, biplanar rock tinted granite/sandstone/mesa red, pine-floor tint in the highlands, two-scale anti-tiling, macro variation, detail normal near the camera); a low-detail horizon ring; invisible walls at ±1000 m. The placeholder capsule now walks the real world, with a 48° slope limit.

**Files:** new: src/world/Terrain.js; src/world/terrain/: Generator, HeightField, Carving, Maps, Grid, Splines, TerrainData, Chunks, Splat, Horizon, Cache, worker; tests/test-terrain.html. Changed: core/Physics.js (slope limit), core/Fallbacks.js (lighter fog once terrain exists), core/Events.js (loading:progress), core/Save.js (save location uses region names), core/UI.js (title footnote), main.js (loading bar follows loading:progress), tests/node/run-tests.mjs (8 new tests), README.md.

**Public API (terrain, beyond the Bible):**
- `getNormalAt(x, z, out?)`, `getWaterLevelAt(x, z)` → number or null, `getRoadInfo()` → `{ onRoad, distance, trail, bridge }`, `raycast()` → `{ point, normal, distance, surface }` or null.
- Data for later parts: `terrain.river` `{ xs, zs, s, level, halfWidth, depth, length, knots, ford, waterfall }` (centreline every ~4 m), `terrain.lake` `{ x, z, radius, level }`, `terrain.waterfall` `{ x, z, top, bottom }`, `terrain.pads` `[{ id, x, z, y, flatRadius, radius }]`, `terrain.roads` `[{ id, from, to, trail, halfWidth, length, points }]` (Float32Array x, y, z every 2 m), `terrain.bridges` `[{ roadId, x, z, y, dirX, dirZ, length, waterLevel }]`, `terrain.fords` `[{ roadId, x, z, y }]`.
- Raw grids in `terrain.data` (1025², 2 m, index j·1025+i from (−1024, −1024)): heights, waterY (−10000 = none), riverDist, roadDist, roadKind (1 road, 2 trail, 3 bridge), biome and surface codes (BIOMES / SURFACES in terrain/Maps.js), splat0/splat1/tint.
- `terrain.ready`, `terrain.regenerate(heightFieldOverrides)` (test pages), `terrain.chunks.stats`.
- Physics: `TUNING.maxSlope` (48°) and `moveCapsule(..., { maxSlope })`.

**Events:** added `loading:progress {progress, label}`. Terrain emits it during generation and listens to `game:start` (prebuilds chunks around the player).

**Decisions:**
- getHeightAt interpolates the same triangle split as the LOD0 mesh; measured 0.000 m difference over 900 browser samples.
- River: waterfall at (150, −642), top 65 m, bottom 35 m. Ranch-road bridge at (−15, −30), deck y 4.1, 1.8 m above the water. Saltmesa ford at (−72, 330), depth ≤ 0.35 m. Mirror Lake level 25.6 m. Copperbell pad 6.6 m; lumber camp pad 182 m (snow biome).
- Roads lock to pad heights; grade limit 16% (trails 28%), spread evenly between pads; shoulders widen with cut/fill depth (slope 1:1.6); roads never tilt a location pad.
- Splat `tint`: 0 highland (granite rock, pine-floor grass), 0.5 valley and hills (sandstone), 1 desert (mesa red).
- Cache key = GENERATOR_VERSION (2) + hash of every generation TUNING + WORLD. Bump GENERATOR_VERSION when generation code changes; `?nocache` regenerates.
- The fallback sky's fog thins to 0.0011 once terrain exists (Part 2 replaces it).

**Tunables:** HeightField (regions, noise, mountain shape, pass, waterfall, river valley), Carving (river widths/depths/banks, lake, pads, road widths/grades/smoothing), Maps (snow line, rock steepness), Splat (tile scales, detail, macro, highland tint), Chunks (LOD distances, budget, cache), Terrain (worker, cache, wireframe, LOD colours, horizon). The debug panel shows Terrain and Terrain chunks.

**Tests:** `npm test` passes 18 (8 new: slope limit, splines and grade limiting, determinism and height range, regions, river, pads and roads, terrain queries). `npm run check`: 51 files pass. Browser (desktop Chrome pane): cold first launch to the title in 1.3–1.6 s (worker 1.1–1.25 s), cached about 0.6 s; terrain costs 0.06 ms per frame at rest and ~1 ms (max 4.8) while streaming at 180 m/s; main game 49–69 draw calls and 115–130k triangles at a locked 30 fps (High); no cracks with LOD colours on; no console errors beyond the 33 expected "not built yet" 404s.

**Known issues:**
- The Greywind road averages ~20% grade (40% max near the switchbacks): it climbs 175 m in 890 m. If horses struggle in Part 5, add switchback points to greywindRoad in world.js.
- River and lake have no water surface yet; the channel shows as a bed until Part 3.
- Not yet measured on a phone: first-launch generation (estimated 4–8 s, then cached) and Medium fps. Two-scale sampling and the detail normal can be dropped on Low/Medium if phones need it.
- Two ~51 ms tasks at load (module start-up, final mesh and shader setup), on the loading screen only.
- Texture tiling is reduced but still visible on big flat areas from high up.

**Hooks left for later parts:**
- Part 2: Sky replaces the fallback fog and lights; Weather can bias by `getRegionAt`/`getBiomeAt`; snow above 180 m matches the splat snow line.
- Part 3: Water renders from `data.waterY`, `terrain.river`, `terrain.lake`, `terrain.waterfall`. Props use `terrain.roads`, `terrain.bridges` (deck height and direction), `terrain.fords`, `terrain.pads`. Vegetation keeps clear of roadDist, riverDist, water and pads.
- Part 9: towns place buildings inside `terrain.pads` flat radii.

**Fix (Part 1, 28 Oct 2026):** the Cinder Boys hideout area looked spiky: canyon walls and terrace risers were sampled on the 4 m lattice (jagged rims), the maze made disconnected pits, the hideout trail cut deep notches through the mesas, and its 3.5 m splat stripe stair-stepped on the 2 m grid. Saltmesa is now sampled exactly at 2 m, canyon walls and risers are softer and longer-connected, the hideout sits in a box canyon (pad 6 m) reached along a canyon corridor (trail grade max 22%, average 2%, was 38%/11%), and road/trail splat edges are at least two cells wide. GENERATOR_VERSION 4. First-launch generation ~1.3 s on desktop (was ~1.2 s).
**Fix (Part 1, 28 Oct 2026):** Saltmesa rims were still knife-edged. The generator now rounds them with two passes of a small blur inside the desert mask, before pads and roads are carved (Generator TUNING.rimRounding = 2; 3 smooths the terraces away, 0 restores sharp rims). GENERATOR_VERSION 6.

## Part 1 addition: Blender-baked terrain textures (28 Oct 2026)

**Built:** realistic ground textures baked in Blender 5.2 through the Blender MCP. `tools/blender/terrain_materials.py` builds ten procedural Cycles materials (grass, dry grass, dirt, road, granite, sand, snow, salt, sandstone, red rock; every noise on a flat 4D torus, so every bake tiles seamlessly) and bakes each to `assets/terrain/<layer>_albedo.webp` (colour) and `<layer>_nrm.webp` (normal X/Y + roughness), 1024 px, ~9 MB in all. Splat.js loads them into two texture arrays (512 px on Low/Medium, 1024 px on High), adds per-layer normal mapping and roughness, three rock types chosen by the splat tint (granite / sandstone / red rock, biplanar), and falls back to the painted textures if the files are missing.

**Files:** new: tools/blender/terrain_materials.py, assets/terrain/*.webp (20). Changed: src/world/terrain/Splat.js, src/world/Terrain.js (TUNING.bakedTextures, cached texture sets), tests/test-terrain.html ("Blender textures" switch), GAME_BIBLE.md (version 1.2: §7 and §10 allow Blender-baked assets with code fallbacks; folders assets/ and tools/blender/), Start here.md (Session Starter rule 2), README.md (re-baking).

**Public API:** Splat `createTerrainTextures(renderer, { baked, quality })` (async) → `{ array, nrm, detail, baked, size }`; `LAYERS_ORDER` (11 array layers; index 8 is the painted macro layer). Terrain `TUNING.bakedTextures`; `terrain.textures`.

**Decisions:** the nrm WebP packs tangent-space normal X/Y (OpenGL, +Y = +V) in R/G and roughness in B; no alpha (canvas premultiplication would corrupt it). Ground layers sample two scales with a 0.22 anti-tile blend (painted: 0.4). Anisotropy 2/4/8 by preset. GPU memory: ~120 MB on High, ~30 MB on Low/Medium.

**Known issues:** close up, ground textures are still a little soft where two layers blend; Part 2's lighting and Part 3's 3D grass will carry most of the realism from here. The nrm files (6.4 MB) can be shrunk with lossier WebP if download size matters. Not yet measured on a phone.

**Hooks:** Part 3 can bake bark, foliage cards, rocks and props the same way (tools/blender + assets/ + code fallback).

## Part 2A: sky, light, weather, post-processing (31 Oct 2026)

**Built:**
- **world/Sky.js** handles the time of day. A day lasts 40 real minutes and starts at 06:10. The sun rises in the east (+x) at 06:00, crosses high in the south and sets in the west at 18:30.
- **Sky dome shader** (world/sky/SkyShader.js):
  - palette gradient
  - HDR sun disc with a Mie-like halo
  - horizon haze that meets the fog colour
  - two drifting cloud layers from a seamless CPU noise texture
  - hashed stars, a faint Milky Way and a phased moon
  - a lightning flash
- **One key DirectionalLight**: the sun by day, the moon by night. It switches below the horizon while both are dark. Its shadow box follows the player and snaps to whole shadow texels: 80 m on High, 55 m on Medium.
- **Lighting from a colour table** with 11 keys: the hemisphere light, fog colour, exposure and grade.
- **scene.environment**: the dome is rendered into a 64 px cube and PMREM-filtered every 1.5 s (4.5 s on Low), so PBR materials get sky ambient and wet-ground reflections.
- **Events**: time:hour, time:dawn and time:dusk.
- **world/Weather.js**:
  - six states with continuous parameters and 30–90 s transitions
  - Markov auto-weather with regional bias (Saltmesa rarely rains, Greywind clouds over and snows high up, Blackstone storms more)
  - morning valley fog on some days in the lowlands
  - rain that turns to snow above the snow line
  - gusting wind
  - wetness and snow cover that build and dry over minutes
  - lightning (flash envelope, sky and hemisphere flash, a PostFX flash for near strikes, thunder delayed by distance/343 m/s, a `lightning_bolt` VFX hook)
  - rain splash and ripple spawns through VFX (no-ops until 2B)
- **Weather helpers**:
  - Precipitation.js draws instanced streaks or flakes in a world-stable box that wraps around the camera. The shader keeps them at least 1.5 px wide. Counts are 1200/3200/7000 rain and 700/1800/3600 snow by quality preset.
  - WeatherSounds.js synthesizes rain_loop, thunder and thunder_close (only if nothing else registered those names).
- **render/PostFX.js** + postfx/Shaders.js. The scene renders to a half-float target with a depth texture (4× MSAA on High, after a startup check that MSAA depth resolves). Passes:
  - quarter-resolution bloom (+ an eighth level on Medium/High)
  - god rays: 32 samples at ¼ resolution on High, a 12-sample ⅛ version on Medium
  - light SSAO at half resolution on High
  - DOF on High
  - one merged composite: camera motion blur by depth reprojection (8 samples High, 4 Medium), AO, DOF, bloom, rays, exposure, three's ACES fit, warmth, lift/gamma/gain, contrast, saturation, sepia, the Focus look (sepia, heavy vignette, edge shimmer), vignette, grain, flash and dither
- **Terrain**: the material takes `uWetness`, `uSnowCover` and `uSnowLevel`. Wet ground darkens and turns glossy, with puddles in flat hollows. Fresh snow settles on up-facing ground above `weather.snowLevel`.
- **tests/test-sky.html** has:
  - a time scrubber, day-length slider, clock stop and the four look times
  - weather buttons, auto weather, blend time and a lightning button
  - grade presets, Focus, DOF, quality switch and grade sliders
  - places, fly/walk and a live readout

**Files:**
- new: src/world/Sky.js, src/world/sky/SkyShader.js, src/world/Weather.js, src/world/weather/Precipitation.js, src/world/weather/WeatherSounds.js, src/render/PostFX.js, src/render/postfx/Shaders.js, tests/test-sky.html
- changed: src/world/terrain/Splat.js (weather uniforms, program key sundown-terrain-5), src/world/Terrain.js (`_applyWeather` in lateUpdate), src/core/UI.js (title footnote), tests/node/three-stub.mjs (Color, Vector2, Vector4), tests/node/run-tests.mjs (5 tests)

**Public API (Bible §11 unchanged, additions noted):**
- sky:
  - `timeOfDay`, `day`, `setTime(h)`, `getSunDirection()`, `getMoonDirection()`, `isNight()`, `sunLight`
  - added: `hemiLight`, `daylight` (0–1), `night` (0–1), `look` {exposure, warmth, saturation, contrast, night, daylight}, `palette`
  - static `Sky.sunAngle(h)` and `Sky.directionFromAngle(θ, out)`
- weather:
  - `current`, `set(type, seconds)`, `wetness`, `wind` (m/s), `fogDensity`
  - added: `snowCover`, `snowLevel`, `cloudCover`, `darkness`, `rain`, `snow`, `fog`, `valleyFog`, `flash`, `lightning`, `gust`, `afterStorm` (1 → 0 over 4 min after a storm, for the 2B rainbow), `strike(position?)`
- postfx:
  - `render(game)`, `setFocus(on)`, `flash(color, seconds, strength = 0.6)`, `setGrade('auto'|'warm'|'cold'|'noir'|'sepia')`
  - added: `setDOF({ enabled, distance, range, amount })`, `gradeName`, `msaaDepthOK`
- Exports: Sky `TUNING` (+ `freezeTime`), `SKY_KEYS`; Weather `TUNING`, `STATES`, `WEATHER_TYPES`; PostFX `TUNING`, `GRADES`.

**Intended look (later parts should match):**
- **06:30**: pink-gold dawn. The sun is a low orange disc in the east with a wide warm halo and a lavender zenith. The hemisphere light is cool blue over warm brown bounce. The fog is peach and thick in the valley on fog mornings. Long soft shadows; exposure about 1.2.
- **12:00**: neutral, slightly warm daylight. Deep blue zenith fading to a pale blue-white horizon, small fair-weather clouds, the sun about 65° high in the south. The Greywind Range shows through a light haze. Short crisp shadows, warmth +0.08.
- **18:30**: the golden hour is ending. Amber-to-red sun on the western horizon, a strong Mie glow and god rays when you face it, an orange-purple sky band and an indigo zenith. Mesas and hills read as warm silhouettes against the glow; the warmest grade of the day (+0.3 at 17:54).
- **23:00**: blue-teal moonlight from a high southern moon. Stars and a faint Milky Way under clear skies. Night exposure about 2.1, with lifted blue-teal shadows and saturation 0.78: moody, but the terrain, paths and silhouettes stay readable.

**Decisions:**
- A single shadow-casting light, with the sun and moon sharing it.
- The weather → sky → terrain coupling is one-way and read-only: Sky and Terrain read the weather's numbers.
- Fog density 0.0009 on a clear day, up to 0.0085.
- Rain and snow are world-stable, so walking through rain doesn't drag it along.
- Bloom is thresholded in exposed space but stored unexposed.
- PostFX tiers:
  - Low: bloom ¼ + composite (grade, grain, vignette); no depth texture
  - Medium: adds an ⅛ bloom level, cheap god rays and light motion blur
  - High: adds MSAA, full god rays, SSAO and DOF

**Tests:**
- `npm test` passes 23 (5 new):
  - the sun path is continuous and points the right way
  - the palette wraps and has no jumps minute to minute
  - 24 h takes dayMinutes and emits 24 hours, 1 dawn and 1 dusk; save round trip
  - weather transitions are continuous, wetness follows rain, rain turns to snow above the snow line, thunder plays
  - regional bias
- Browser (desktop pane): checked at 06:30, 12:00, 17:54 (facing and away from the sun), 23:00, in a storm with rain and lightning, and on the main game's title and a new game. A save writes sky {time, day} and weather {current, wetness, snowCover}. No console errors beyond the expected 404s for unbuilt modules.
- Frame cost in a storm with 7000 drops (desktop, forced sync): High 11.1 ms (61 calls), Medium 5.5 ms (58), Low 5.5 ms (41).

**Fixes during testing:** GLSL `smoothstep` with reversed edges is undefined. It hid rain and dimmed stars, so all such calls were rewritten. Rain quads were back-face culled, so precipitation is now double-sided. Storms were too bright: the sky, clouds and fog now darken with `darkness`, and overcast clouds go grey instead of blue.

**Known issues:**
- Not yet measured on a phone (target: Medium at a locked 30 fps in a storm).
- Fog is uniform exponential. Valley fog is a density boost near the ground, not banks (fog banks come with 2B VFX).
- Cloud shadows on the ground are not done yet.
- Snow cover is a flat overlay; snow on props comes later.

## Part 2B: the shared VFX engine and the weather and light effects (31 Oct 2026)

**Built:**
- **render/VFX.js** is the effects engine every part spawns through.
  - **Particles**: GPU-instanced in two pools, alpha and additive. Capacity is `quality.maxParticles` × 0.6 and × 0.45 (at least 256 each).
    - All motion runs in the vertex shader from the birth state: velocity, gravity, drag, wind, size and colour over life, fade-in/out, spin, flipbook frames.
    - Flags select velocity-stretched streaks, flat ground quads, ambient-lit smoke and pulsing glows.
    - Bursts write into a ring buffer with one partial upload per frame and allocate nothing.
    - Continuous emitters are pooled behind `{ stop(), setPosition() }` handles. They can follow a parent object, prewarm, and sit a set height above the terrain.
  - **Decals**: instanced and fading, in a ring buffer (64/160/400 by quality preset).
  - **Trails**: 12 pooled camera-facing ribbons.
  - **Light flashes**: pooled point lights (1/2/4 by quality preset). They are always in the scene, so the shader light count never changes.
  - **Screen feedback**: shake, flash and zoom blur.
  - **Quality tiers**: counts ×0.35/0.65/1, and effects can declare `minTier`.
  - **Soft particles on High**: PostFX copies linear depth after the opaque pass, then draws the VFX layer (layer 2) in a second pass. On Low and Medium the layer draws in the main pass.
- **render/vfx/Atlas.js**: a canvas-drawn 4×4 atlas. Frames: dot, three smoke puffs, spark, ring, rain crown, glint, glow, leaf, mote, scorch, bullet hole, hoofprint, footprint, fog wisp.
- **Weather effects library**:
  - rain_splash and ripple, spawned by Weather around the camera at 160/s in full rain, with ripples on water
  - fog_bank (Medium+): ground-hugging wisps that follow the camera on fog mornings and in the fog state
  - lightning_bolt: a branching midpoint-displacement bolt, HDR so it blooms, with a matching flicker and a light flash when near
  - rainbow: primary and faint secondary bows around the antisolar point. It fades with `weather.afterStorm`, needs the sun below about 35°, and appears after a storm once the rain eases.
  - heat_haze: a screen-space shimmer over distant ground. Weather turns it on over Saltmesa on clear afternoons.
- **Light effects library**:
  - god_rays (Medium+): soft shafts along the sun direction
  - lamp_glow: pooled flickering halos
  - dust_motes (Medium+)
  - shooting_star: Sky fires one every 20–70 s on clear nights
  - fireflies (Medium+): Sky spawns them around the player at dusk, 18:54–22:30, in the valley and along the river
- **PostFX additions**: `blur(amount, seconds)` (zoom blur), `setHeatHaze(v)`, `compileScene(scene, camera)` and the soft-effects pass.
- **Weather and Sky additions**:
  - Weather TUNING: `fogBanks`, `rainbows`, `heatHaze`
  - Sky TUNING: `shootingStarMin`, `shootingStarMax`, `fireflies`
  - Sky's lights and the VFX point lights are also on layer 2.
- **Shader warmup**: `vfx.warmup()` shows every hidden effect mesh (and anything with `userData.warmup`, such as rain and snow), then compiles the whole scene into PostFX's HDR target. The tone-mapping and colour-space variants therefore match the real frame.
- **tests/test-vfx.html**: a gallery of every defined effect (bursts fire, loops toggle), decals, a trail on an orbiting orb, a light flash, shake/flash/blur, a storm toggle, a time slider, a burst multiplier, quality switching, auto-fire, and a readout of particles, emitters, draw calls and shader programs.

**Files:**
- new: src/render/VFX.js, src/render/vfx/Atlas.js, Shared.js, ParticlePool.js, Decals.js, Trails.js, library/weather.js, library/light.js, tests/test-vfx.html
- changed: src/render/PostFX.js, src/render/postfx/Shaders.js (linear depth, heat haze, radial blur), src/world/Weather.js, src/world/Sky.js, src/world/weather/Precipitation.js, README.md

**Public API (Bible §11 VFX API unchanged):**
- `spawn(name, { position, normal, direction, scale, color, parent, count })` returns a handle. Bursts return a shared inert handle.
- `decal(name, { position, normal, size, lifetime, color, angle })`. `name` is an effect with a `decal` block or an atlas frame name.
- `trail(object3d, { width, color, life, additive })`
- `lightFlash({ position, color, intensity, radius, seconds })`
- `screen({ shake, flash, blur, seconds })`
- `define(name, def)` (the definition format is documented at the top of VFX.js)
- `warmup()`
- Extras: `countParticles()`, `tierFactor(part)`, `stats`, `pools`, `defs`
- Exports: VFX `TUNING`, `NULL_HANDLE`, `FRAMES`; vfx/Shared `SHARED`, `VFX_LAYER`, `SHARED_FRAG_GLSL`, `withShared`; ParticlePool `FLAG`, `STRIDE`

**Decisions:**
- Later parts add their own effects by calling `vfx.define` from their own files (Gunplay in Part 6, Riding in Part 5, Fire in Parts 9 and 10, Nature in Part 3 or 10). They reuse the atlas frames or add frames to it.
- The effect shader inputs (time, wind, ambient light, fog colour and density, the soft-depth texture) are shared uniform objects, so one write per frame updates every effect.
- Effects are fogged in their own shaders, using the scene's FogExp2 colour and density.

**Tests:**
- Browser (desktop pane, High):
  - Every effect spawns, and so do decals, trails, flashes, screen shake, storm, lightning and snow. The shader program count stays at 41 before and after: no mid-game compiles.
  - God rays, lamp glow, motes, a lightning bolt in a storm, fog banks at dawn, a rainbow after rain and decals all render as intended.
  - CPU time 1.0–1.9 ms per frame with effects running.
- `npm test` still passes 23 (VFX needs WebGL, so it is covered by the browser gallery).

**Fixes during testing:**
- PostFX: a `_blur` property clashed with the `_blur()` method.
- PostFX: targets were not rebuilt when the drawing buffer was 0×0, which happens when the pane is hidden.
- Rainbow: two handles fought over the same mesh.
- Light flashes were 4× too bright.
- Shaders compiled at first draw because warmup compiled the on-screen variants; it now compiles for the HDR target.

**Known issues:**
- Shooting stars and fireflies were only seen briefly, and the soft-particle pass is not yet profiled on a phone.
- Medium's god rays are the cheap ⅛ version; light shafts (god_rays) are Medium+ only.
- Bolt geometry is built per strike (a few KB, at most one strike every 6 s).
- The heat-haze strength is not yet tuned against real Saltmesa views.

**Phone check (Part 2, 31 Oct 2026):** the user tested the main game and the Part 2 test pages on a Vivo X50 over Wi-Fi (`http://<PC IP>:8000`; Windows Firewall rule for TCP 8000) and reported that they run well. Exact FPS figures were not recorded.

## Part 3: vegetation, water and props (1 Nov 2026)

**Built:**
- **3A world/Vegetation.js** (+ world/vegetation/).
  - **Textures.js**: one 1024 px canvas atlas with pine, oak, aspen and dead-wood bark, cactus skin, and leaf cards (pine, two oaks, aspen gold, sage, reed, tuft, twigs, prickly-pear pad, rock).
  - **Species.js** generates mid-poly plants, each with LOD0 and LOD1:
    - pine ×3, oak ×3, aspen, dead tree, saguaro (ribbed, with arms), prickly pear, sagebrush, reeds, grass tufts and 5 rock shapes
    - foliage cards have normals pointing out from the crown, so canopies shade as volumes
    - an `aSway` attribute drives wind sway
  - **Scatter.js**: seeded Poisson-disk sampling per 128 m chunk.
    - Species are chosen by biome, slope, forest and grove noise, and snow and rock weights.
    - Roads, water, river and lake banks (reeds only), and location pads stay clear.
    - The tree layer for the whole map is built at load (≈0.36 s in Node). Shrubs and rocks fill in one chunk per frame within 170 m of the camera.
  - **Impostors.js** photographs each tree species from the side into a 4×4 atlas. All far trees draw as crossed quads in one instanced draw call.
  - **Vegetation.js**:
    - one shared material (alpha-tested atlas plus a wind-sway vertex shader using `weather.wind`)
    - an InstancedMesh per species per LOD
    - rebuilds instance buffers every 0.2 s while the camera moves (~1–2.5 ms)
    - trunk and rock cylinder colliders for chunks within 90 m of the player
    - LOD colours for debugging
  - **Grass.js**: the GPU grass field.
    - 20 m on Medium, 45 m on High, off on Low.
    - Clumps of 7 blades at world-stable positions wrap around the camera.
    - Exact terrain height comes from a float texture with the same triangle split as the terrain mesh. A density map gives lush/dry, pine floor and wildflowers.
    - Rolling gust waves, and it bends away from the player and (from Part 5) the horse.
  - **Ambient.js** registers falling_leaves (near aspens), pollen (sunny valley), tumbleweed (rolling, bouncing twig balls blown downwind in Saltmesa) and dust_devil, plus a director that spawns them.
- **3B world/Water.js**:
  - River and Mirror Lake surfaces built from the carved `waterY` grid in 128 m chunks (29 meshes, 27k triangles). Each vertex stores flow and depth.
  - Two-phase flow-mapped normals follow the river downstream, and speed rises with the river's slope.
  - Colour runs from shallow tan to deep teal; banks and fast water (the waterfall run) foam.
  - Sky and sun reflections come from the Part 2 environment map, and rain ripples the surface.
  - waterfall_mist: rolling spray plus droplets where the falls land.
  - `getFlowAt(x, z)`.
- **3C world/Props.js** (+ world/props/):
  - **Kit.js**: tiling canvas materials with UVs in metres (weathered and grey wood, barn red, charred wood, adobe, stone, hay, iron, rope, oak bark, sandstone) and a builder that merges each area into one mesh per material.
  - **Builders.js**:
    - rail fences: along roads 125–280 m from Copperbell and approaching the estate, plus the estate perimeter with a gate
    - telegraph lines along the Fort Granger and estate roads, with sagging wires
    - the ranch-road bridge (deck, stringers, pilings, rails, a walkable deck collider) and ford stepping stones
    - 3 roadside wagons
    - haystacks, barrels and crates at the outposts and the hideout
    - 5 signposts with painted place names
    - Hanging Oak with its rope
    - the Old Mission ruins: eroded adobe nave, bell facade with arches and bell, leaning cross, scattered bricks
    - the Stone Arch
    - the burned Rourke Ranch: stone chimney still standing, charred house walls on the foundation, a half-collapsed red barn with its roof slumped, a burned corral fence
  - In total: 265 objects, 22 merged meshes, 60k triangles and 802 colliders, all placed on terrain height.
- **tests/test-world.html**.

**Files:**
- new: src/world/Vegetation.js, src/world/vegetation/{Textures,Species,Scatter,Impostors,Grass,Ambient}.js, src/world/Water.js, src/world/Props.js, src/world/props/{Kit,Builders}.js, tests/test-world.html
- changed:
  - src/render/PostFX.js: `compileScene` also renders one frame (shadow shaders) and compiles the passes for linear targets
  - src/render/VFX.js: `spawn` returns the inert handle before init
  - tests/node/run-tests.mjs: 2 tests
  - README.md

**Public API (additions):**
- Vegetation:
  - methods: `counts()` (instances per species), `rescatter()`
  - properties: `stats`, `atlas`, `species`, `nearestAspen`, `grass` (GrassField)
  - exports: `TUNING`; Scatter `TUNING` (density, spacings), `poisson`, `createScatter`, `scatterWorld`; Grass `TUNING`; Ambient `TUNING`
- Water: `getFlowAt(x, z, out)`, `stats`, `TUNING`.
- Props: `areas` (one group per area: roads, ranch, hangingOak, mission, stoneArch, estate, outposts), `stats`, `TUNING`.
- New VFX library effects: falling_leaves, pollen, tumbleweed, dust_devil, waterfall_mist.

**Decisions:**
- One atlas and one material for all plants, so draw calls are per species and LOD (~30–60 for vegetation in view), plus one for every far tree.
- Grass is fully GPU-placed; the CPU only updates uniforms.
- Colliders exist only near the player.
- The ranch ruin is a single area group, so Part 13 can hide `props.areas.ranch` and build the restored ranch in its place.

**Tests:**
- `npm test`: 25 pass. New:
  - Poisson minimum distance
  - scatter is deterministic, every plant sits on the ground, none in water (except reeds) or on roads, Greywind has forest and Saltmesa has cacti
- Browser (desktop, High):
  - Every place in the test page renders: forest, oak groves, aspens with falling leaves, river, bridge, waterfall, lake, ranch ruin, Hanging Oak, mission, arch and signposts.
  - Measured frames (sync forced): 5–6.5 ms on the CPU and GPU together, 87–117 draw calls, 650–880k triangles (High grass is most of them).
  - No shader compiles after loading: the program count stays at 50 while touring five regions.
  - The main game starts at Fort Granger with 896 colliders and grass around the player.

**Fixes during testing:**
- Water spawned its mist before VFX was initialised.
- The ranch builder misread point pairs, putting the barn and chimney 150 m away.
- The arch tube was sampled by parameter instead of arc length.
- The mission walls looked crenellated, and oak cards had round or square silhouettes.
- Grass and leaves were too shiny from sky reflections.

**Known issues:**
- High-quality grass is ~400k triangles; fine on desktop, and phones use Medium (20 m, ~60k).
- Filling in shrubs and rocks costs ~5 ms for one frame per new chunk while moving fast.
- Shadows of trees don't sway (the depth material has no wind).
- Copperbell itself is still bare until Part 9.
- Not yet checked on a phone.

**Hooks:**
- Part 5: `vegetation.grass` already reads `horses.playerHorse.position` to push grass aside.
- Part 9: towns go inside the pads, which vegetation and fences already avoid.
- Part 13: restore the ranch by replacing `props.areas.ranch`.
- Part 10: wildlife can use `vegetation.counts()` and the chunk lists for cover.

**Polish backlog (agreed with the user, 1 Nov 2026; do in a later polish part):**
- Props textures: bake realistic weathered wood, charred wood, barn paint, stone, adobe and oak bark in Blender (as for the terrain) with normal and roughness maps, replacing the 256 px canvas patterns.
- Water: screen-space refraction of the riverbed, depth fog from the depth buffer, sharper reflections, and a Blender-baked ripple normal map.
- Waterfall: a real falling curtain mesh with scrolling streaks, a foam pool at the base and stronger spray, instead of the steep, foamy river surface.
- Bridge and ranch geometry: individual planks with gaps, bevels and nails, more weathering variation, and more debris around the ruin.
- Horse movement and animation (asked 13 Nov 2026): smoother acceleration and braking, banking into turns, blended gait transitions without pops, less foot sliding, alongside the Blender-made horse model.

## Part 4: characters and animation (10 Nov 2026)

**Built:**
- **4A characters/HumanRig.js** (+ characters/rig/):
  - **Bones.js**: a 32-bone skeleton in a rest pose with identity rotations (model faces −Z, right is +X):
    - root, hips, spine, chest, neck, head, jaw, lids, brows, hat
    - shoulder, upper arm, forearm, hand and fingers on both sides
    - thigh, shin and foot on both sides
    - two-segment left, right and back coat panels
    - Rotation conventions for clips are written at the top of the file.
  - **MeshKit.js**: a skinned vertex builder (four weights per vertex, vertex colours, atlas UVs) and three primitives:
    - lofts along a path, with automatic winding, optional caps and optional seam columns
    - lathes for hats
    - deformable ellipsoids with masks, for shells such as hair and beards
    - Normals are welded across UV seams.
  - **BodyParts.js**:
    - torso cross-sections (male and female shapes, build variation, belly)
    - shirt, vest, coat, tie, suspenders, apron, badge and collar zones, with hard seam columns at coat and vest openings
    - legs with pants or chaps, boots with shaft and foot, and sleeves with cuffs or rolled sleeves
    - mitten hands with a thumb (palm turned slightly back)
    - belt, gun belt with holster and revolver grip
    - duster, frock and jacket hems with a darker lining, dresses with aprons, ponchos, shawls, a bandana with a knotted triangle, and coat and fleece collars
  - **HeadParts.js**:
    - a sculpted skull: jaw taper, cheekbones, brow ridge, eye sockets, lips and mouth line, chin, occiput
    - eyes with four iris colours, upper lids that blink (on the lids bone), lower lids
    - nose, ears and brows
    - hair styles: short, long, bun, braid, bald; beard styles: stubble, short, full, goatee, chops, mustache
    - hats: flat, cattleman, bowler, gambler, slouch, bonnet
  - **HumanTextures.js**: one canvas atlas (4 × 4 swatches) shared by every human: skin, cotton, denim, wool, leather, felt, hair, eyes, oilcloth, plaid, pinstripe, fleece, metal, knit, calico, plain. It includes a normal map and a packed roughness/metalness map. 1024 px on High, 512 px otherwise.
  - **Outfits.js**: 16 roles (eli, cowboy, rancher, lawman, outlaw, thug, gentleman, gambler, townsman, worker, bartender, preacher, farmer, townswoman, ranchwoman, marshal).
    - Seeded variety in skin, hair, beard, face shape, build, height, hats, shirts, vests, coats, pants, boots, bandanas, gloves, chaps, ties and suspenders.
    - Eli is fixed: brown duster, flat-brim hat, rust scarf, short beard, gun belt.
  - **HumanRig**:
    - one SkinnedMesh per LOD, all sharing one skeleton
    - geometry cached by look
    - attach points: handR, handL, hip, back, head
    - 13 invisible hit boxes carrying `hitZone` (head, torso, limb)
    - LOD by distance with hysteresis; head bone scaled 1.12
- **4B characters/HumanAnimator.js** (+ characters/anim/):
  - **QMath.js, Curves.js, IK.js**: pure maths (quaternions, Hermite tracks with Catmull-Rom tangents, analytic two-bone IK), unit-tested in Node.
  - **Clips.js**: keyframed clips for jump, fall, land, sit (chair or ground), sleep, hogtied, skin, cook, mount, ride and dismount (provisional until Part 5), plus upper-body clips: aimPistol, aimRifle, aimBow, reload, holster, draw, wave, talk, carry, punch and block. Left-handed variants are mirrored automatically.
  - **Locomotion.js**: procedural idle, walk, run, sprint, crouchIdle and crouchWalk.
    - The phase advances by distance travelled ÷ stride length; gait parameters blend by speed and crouch.
    - Stance feet are locked to the ground in world space. Swings follow Hermite arcs with heel strike and toe-off.
    - When the body stops, the feet plant and take corrective steps, which also covers turning on the spot.
  - **Secondary.js**:
    - critically damped coat and dress springs (gravity, drag, inertia, leg push, wind) and a hat bob
    - hit reactions, recoil
    - ragdoll-lite: the body topples about the feet and bounces, while the limbs go limp
  - **HumanAnimator layers**, in order:
    - base (locomotion or clip)
    - masked upper body
    - additive: breathing that speeds up after exertion, lean into turns, acceleration lean, landing squash, hits, recoil, aim (spine and chest), look-at (neck and head)
    - ragdoll
    - two-bone foot IK on the terrain (pelvis lowers to reach, feet follow the slope)
    - springs
    - blinks and talking jaw
  - Every state change uses inertial blending: the last shown pose's offset decays over the clip's fade time, so nothing pops while the new motion plays live.
- **4A characters/CharacterFactory.js**: the 'characters' system.
  - `createHuman()` and the shared material.
  - Each frame it picks LODs, culls against the frustum, updates far humans every 2nd frame and off-screen humans every 8th, and runs animators in `lateUpdate` (after movement, before the camera).
  - Humans also animate on the title screen.
- **4C characters/Player.js**: Eli is now a Human, and the public API is unchanged.
  - Camera-relative movement with acceleration curves (start boost, firmer braking).
  - Run, sprint and stamina. Slower uphill, slightly faster downhill.
  - Jump → fall → land (soft or hard), with fall damage.
  - Aim mode: the over-the-shoulder camera, Eli faces the camera, his spine aims at a raycast point and he walks at aim speed.
  - His head follows where the camera looks.
  - Hit reactions, ragdoll death → fade → respawn. The placeholder capsule remains as a fallback.
- **tests/test-characters.html**:
  - Eli playable on the flat test ground, with 12 seeded townsfolk.
  - A button for every Bible state (one character or all), walking in circles at any speed and radius, time scale, look-at toggle.
  - Skeleton and hit-box views, forced LOD, storm wind and quality.
  - A blend-weight panel and a readout of animation time, triangles and LOD budgets.
  - Console helpers `__tick(n)` and `__view(p, t, fov)`.

**Files:**
- new: src/characters/{CharacterFactory,HumanRig,HumanAnimator}.js, src/characters/rig/{Bones,MeshKit,BodyParts,HeadParts,HumanTextures,Outfits}.js, src/characters/anim/{QMath,Curves,IK,Clips,Locomotion,Secondary}.js, tests/test-characters.html
- changed:
  - src/characters/Player.js (rewritten, same API)
  - src/core/Game.js: characters animate on the title screen
  - tests/node/run-tests.mjs: 6 tests
  - README.md

**Public API (additions, all "Added in Part 4"):**
- Human:
  - methods: `stopUpper(fade)`, `teleported()`, `setEntity(entity)`
  - properties: `state` (base), `upperState`, `talking`, `onStep(side, speed)` callback, `forceLOD` (debug), `look`, `rig`, `animator`
- `setState` options: `fade`, `speed`, `onEnd`, `hand: 'L'`, `ground` (sit), `intensity` (land), `direction` + `zone` + `strength` (hit), `weapon` (fire), `impulse` (death).
- Player:
  - methods: `playAction(state, { seconds, onEnd, lock })`
  - properties: `human`, `aiming`, `aimPoint`, `busy`
  - `takeDamage` accepts `zone` and `direction`
- characters system: `humans`, `stats`, `material`, `atlas`.

**Decisions:**
- One material and atlas for every human. Colour lives in vertex colours, so a crowd costs one draw call per human, plus shadows.
- Locomotion is generated rather than keyframed, so foot sliding is solved by construction and NPCs only need to move their object.
- Gameplay talks to the Human API only, so glTF models can replace the procedural body later.

**Tests:**
- `npm test`: 31 pass. New:
  - quaternion maths
  - Hermite tracks (keys hit, seamless loops, eased one-shots)
  - IK reach, bone lengths and knee direction
  - every Bible state is playable
  - planted feet never slide in Node
  - outfits are deterministic and varied, and Eli's look
- Browser (desktop, High):
  - Planted feet slip 0.8–6 mm per frame while walking a tight 8 m circle at 1–6.8 m/s, measured on the rendered foot bones.
  - Animating 13 humans takes 0.33 ms.
  - Triangles (LOD0 / LOD1 / LOD2): Eli 8.4k / 2.5k / 0.77k; NPCs at most 5.8k / 2.35k / 0.77k.
  - Building 12 NPCs takes ~270 ms.
  - All 31 states play. Eli walks, runs, sprints, jumps, lands and aims in the main game on Greywind slopes, with his feet on the slope.

**Fixes during testing:**
- Far humans measured speed from a clamped time step and ran their feet too fast.
- The stance foot slid while turning; it is now world-locked.
- Shoulders were too wide and the head too small.
- Coat-front colours smeared across columns; they now have seam columns.
- Fabric weave was too coarse. Dead bodies held their arms up in the air.
- The duster ballooned when running. The bandana sat inside the chest.
- Building the atlas went from 475 ms to 217 ms by drawing weave as patterns.

**Known issues:**
- Building the texture atlas takes ~0.2 s on desktop (more on phones). It happens once during loading, not during play.
- Off-screen and far humans skip IK and update less often, so their feet slide (unseen).
- The ride, mount and dismount poses are provisional until horses exist (Part 5). Rifle hand placement waits for Part 6 (left-hand IK on the weapon).
- Hats stay on in ragdolls, and the knees pinch slightly at full bend (linear skinning).
- Not yet checked on a phone.

**Hooks:**
- Part 5: `setState('mount'|'ride'|'dismount')`, parent the human to the saddle (the factory handles parented humans), `player.mount()`.
- Part 6: `getAttach('handR'|'hip'|'back')` for weapons, `setState('fire', { weapon })`, `aimAt`, `hit`, `setRagdoll`, and hit boxes carry `hitZone`.
- Part 7: `createHuman({ seed, role })`, `setEntity`, `lookAt`, `talk`; locomotion follows the NPC's movement.
- Part 11: `human.onStep` for footsteps and boot prints.

## Part 5: the horse (12 Nov 2026)

**Built:**
- **5A horse/HorseRig.js** (+ horse/rig/):
  - **HorseBones.js**: a 32-bone horse skeleton (withers 1.55 m), model facing −Z, rest rotations at identity.
    - root, body, front and rear body, neck1, neck2, head, jaw, ears, mane1–2, tail1–4
    - front legs: shoulder → forearm (elbow) → cannon (knee) → pastern (fetlock); hind legs: thigh → gaskin (stifle) → cannon (hock) → pastern
    - Leg table `LEGS` (RF, LF, RH, LH) and hoof offsets for IK.
  - **HorseTextures.js**: one atlas for every horse (coat, dapple, hair, leather, tooled leather, blanket, hoof, eye, metal, rope, canvas, muzzle, fleece), built with the generic `buildAtlas` now exported from HumanTextures.js.
  - **Coats.js**: 6 coats (bay, black, chestnut, palomino, dapple grey, pinto) and 5 breeds (mustang, Morgan, quarter horse, thoroughbred, draft) with build, neck, stamina and speed. `resolveHorse({ seed, coat, name, breed })`. Juniper is a bay mustang with a star and one white hind sock.
  - **HorseBody.js**: the skinned body built from lofted cross-sections, smoothed with Catmull-Rom in-between rings on LOD0/LOD1.
    - barrel, neck with a mane fin, head with cheeks, eyes, ears, nostrils and forelock, tail, four legs with joints and hooves
    - markings: points, socks, star, blaze, snip, pinto patches
    - tack: blanket, saddle with horn, fenders and stirrups, cinch, bedroll, saddlebags, bridle with bit rings and noseband
  - **HorseRig**: one skeleton shared by 3 SkinnedMesh LODs (16 / 45 / 110 m, culled at 220 m), geometry cached per look.
    - attach points: seat, bitR/L, horn, pelts, bagR/L, muzzle, mountL/R
    - hit boxes with `hitZone`; reins as a line from the bit to the rider's hands
- **5B horse/HorseAnimator.js** (+ horse/anim/):
  - **Gaits.js**: walk (4-beat), trot (diagonal), canter (3-beat, right lead) and gallop (4-beat), each with stride length, duty factor, leg phase offsets, lift heights, body bob and pitch, neck bob and tail lift. Gaits blend by speed, with offsets blended on the circle.
  - The phase advances by distance travelled ÷ stride. Stance hooves are locked to the ground in world space; swing hooves follow arcs and the pasterns flip back.
  - Two-bone leg IK on the terrain; the body drops to reach and pitches with the slope and the gait; it rolls into turns.
  - **HorseClips.js**: rear, panic, buck, skid, jump, stumble, graze and shake. Hooves stay planted while the body pivots.
  - Idle life: weight shifts, ear twitches, grazing (never under a rider) and head shakes.
  - Springs for the tail, mane and ears; ragdoll-lite death that rolls her onto her side; inertial blending between states.
  - Footfall callback `onStep(leg, gait, x, z, speed)` drives effects and sounds.
- **5C horse/HorseController.js and horse/HorseSystem.js**: the 'horses' system.
  - **Riding**: camera-relative steering. Tap Shift to step up a gait, hold to keep it; it eases down after 2.6 s. Pull back to brake, skid at speed (bond 3+) or back up. Space jumps (1.35 m) when moving, or rears when standing (bond 2+).
  - Slopes slow her, water slows her, roads speed her up 6 %. Hitting a tree makes her stumble.
  - Stamina: the gallop drains 10/s; a spent horse stumbles and drops to a trot.
  - **Mount and dismount**: E beside her mounts from the side Eli is standing on (mirrored clip on the right); E while slow dismounts to whichever side is free. A new game starts in the saddle. If she dies, Eli is thrown.
  - **Whistle** (H): she trots or gallops over from up to 250 m, steering around obstacles, and turns her shoulder to Eli. From further away she appears 70 m behind the camera, out of view.
  - **Bonding**: XP for riding (per 100 m), patting, brushing and feeding. Levels 1–4 at 0/100/300/600 XP. Each level adds 4 % speed and 15 stamina and unlocks a perk (rear, skid stops and tight turns, calm under fire).
  - **Pat** (E at her head), and **Q** feeds her (carrots, apple, hay) or brushes her if you carry a brush.
  - **Cameras**: the ride camera bobs with the gait; holding C cycles four cinematic angles that travel with her.
  - **Effects**: hoof dust, mud, water splashes, snow puffs and hoofprints per footfall and surface; breath vapour when cold; her coat gets a sweaty sheen at the gallop.
  - Saves her position, bond, health and stamina, and whether Eli is mounted.
- **Eli on horseback**: Human.setRideMotion() adds the riding posture on top of the ride clip: sway at the walk, posting at the trot, rocking at the canter, two-point at the gallop. New mount and dismount clips.
- **render/vfx/library/riding.js**: hoof_dust, mud_splash, water_splash, snow_puff, hoofprint, footprint and breath_vapor.
- **tests/test-horse.html**: the horse lab on flat ground (fences, a log, trees) or `?world=1` in the full world.
  - Mount, whistle, auto-ride at each gait, every action plus death and revive, coat swap, the whole herd, +100 bond XP, hit boxes, forced LOD, time and weather.
  - A live footfall diagram per leg and a readout of gait, speed, stamina, bond, sweat, LOD and animation cost.
- **tests/showcase-tools.js and tests/showcase-reel.js**: developer tools that render stills and a 30 s reel offline at 1080p (fixed time step, WebCodecs H.264). The website stills are in `showcase/`.

**Files:**
- new: src/horse/{HorseSystem,HorseRig,HorseAnimator,HorseController}.js, src/horse/rig/{HorseBones,HorseTextures,Coats,HorseBody}.js, src/horse/anim/{Gaits,HorseClips}.js, src/render/vfx/library/riding.js, tests/test-horse.html, tests/showcase-tools.js, tests/showcase-reel.js, showcase/*.jpg
- changed:
  - src/characters/anim/Clips.js: `compileClip(name, def, mirror, bones, mask)` (bones and mask added); mount, ride and dismount clips; mount and dismount are mirrored
  - src/characters/HumanAnimator.js: riding posture (`setRideMotion`); speed is measured from the unclamped time step
  - src/characters/CharacterFactory.js: `Human.setRideMotion(m)`
  - src/characters/Player.js: `mount(horse)` and `dismount()` go through the horses system; dying in the saddle throws Eli off
  - src/characters/rig/HumanTextures.js: the generic `buildAtlas()` and the drawing helpers are exported
  - src/core/CameraRig.js: `override` hook for scripted cameras and `bob` in ride mode
  - src/render/VFX.js: registers the riding effects
  - tests/node/run-tests.mjs: 2 tests

**Public API (additions, all "Added in Part 5"):**
- horses system: `createHorse({ seed, coat, name, breed, faction })`, `placeNearPlayer(h, dist)`, `whistle()`, `mountPlayer(horse, { instant })`, `dismountPlayer({ thrown })`, `playerHorse`, `horses`, `cinematic`, `stats`, `atlasMs`.
- Horse: `object3d`, `entity`, `position`, `yaw`, `gait`, `speed`, `stamina`, `bond { level, xp }`, `health`, `alive`, `rider`, `riderReady`, `sweat`, `pelts`, `saddleAttach`, `controller`, `animator`, `rig`, `forceLOD`; methods `call(p)`, `mount()`, `dismount()`, `pat()`, `brush()`, `feed(item)`, `takeDamage({ amount, source, direction })`, `revive(health)`, `dispose()`.
- HorseAnimator: `play(name, { onEnd, speed })`, `stopAction(fade)`, `die(side)`, `revive()`, `teleported()`, `onStep`, `ridden`.
- Human: `setRideMotion({ w, phase, speed } | null)`. CameraRig: `override(cam, rawDt)`, `bob`.
- Events: `player:mounted`, `player:dismounted`, `horse:called`, `horse:gait`, `horse:bond`, `horse:hurt`, `horse:died`.

**Decisions:**
- Horses share the human pipeline: lofted skinned meshes, one atlas and one material (cloned per horse only for the sweat sheen), vertex colours for coats and markings.
- Gaits are generated from footfall tables rather than keyframed, so stride, speed and hooves always agree and the gaits blend smoothly.
- Eli rides as a Human parented to the saddle, so his look, clips and IK are the same on foot and in the saddle.

**Tests:**
- `npm test`: 33 pass. New: footfall beats and duty factors for every gait, gait blending; the skeleton, leg chains, coats and breeds.
- Browser (desktop, High), scripted through the input system:
  - Mount takes 1.3 s and dismount 1.1 s; walk 2.0, trot 4.5, canter 8.0, gallop 12.5 m/s; stamina 105 → 76 over 3 s of gallop.
  - Brake from the canter to a stop in about 2 s, then back up. Skid stop at 11 m/s at bond 3.
  - Whistle from 84 m: she arrives in 10.6 s. From 517 m she appears 70 m away and arrives in 8.7 s.
  - Bond 1 → 3 with 300 XP: the gallop becomes 13.5 m/s and stamina 135. Jump clears 1.22 m. Rear on command at bond 2+.
  - Death throws Eli, revive works, the cinematic camera engages after 0.35 s of holding C and releases cleanly.
  - Triangles (LOD0 / LOD1 / LOD2): 7.1k / 2.6k / 0.5k (budget 8k / 3.5k / 1k). Animating a ridden horse takes 0.04–0.27 ms.
  - A new game in the main world starts on Juniper with no console errors.

**Fixes during testing:**
- Hoof dust looked like bright orange clouds; it is now a faint, earthy colour.
- Rearing only worked while pushing the stick; it now works standing still.
- She could start grazing with Eli in the saddle and keep grazing into a gallop. Idle actions now stop when she moves, and she only shakes her head under a rider.
- The barrel, neck and legs looked faceted up close; smoothed rings were added between the authored cross-sections.

**Known issues:**
- Up close the horse is still clearly procedural (no muscle detail, a simple face). The visual polish part will replace the bodies with Blender-made glTF models behind the same API.
- Hoof sounds are hooks only (`hoof_<gait>_<surface>`) until the audio part.
- Only the player's horse has a rider. NPC riders, wagons and horse theft wait for Part 7 and later.
- Feeding and brushing have no touch button yet (Q on keyboard, Up on a gamepad).
- Not yet checked on a phone.

**Hooks:**
- Part 6: shooting from the saddle (`saddleAttach`, `rider.human` aims as usual), `takeDamage` on horses, hit boxes carry `hitZone`; bond level 4 keeps her calm under fire.
- Part 7: `createHorse({ faction })` for NPC riders and the stable; `horse.call()` to lead horses.
- Part 8+: `horse.pelts` and the `pelts` attach point for carcasses; saddlebags (`bagR`/`bagL`) for the satchel.
- Audio part: `hoof_<gait>_<surface>`, `whistle_call`.

## Part 6: guns, combat and Focus (13 Nov 2026)

**Built:**
- **6A combat/CombatSystem.js** (+ combat/):
  - **WeaponTextures.js**: one canvas atlas for every weapon: walnut and ash grain, blued steel with handling wear, scroll-engraved steel, case-hardened steel, brass, leather with stitching, rope, horn, bow string, glass, grip checkering, feathers, polished blade.
  - **WeaponModels.js**: mid-poly models built from superellipse lofts:
    - Drover revolver: fluted cylinder that turns a sixth per shot, cocking hammer, ejector rod, brass trigger guard and backstrap
    - Harlan repeater: brass receiver and a finger lever that cycles after each shot
    - Boone double-barrel: barrels that break open to reload, twin hammers
    - Longshot rolling-block: rolling breech block, octagonal barrel, brass bands
    - ash bow with a live string, arrows, skinning knife, coiled lasso
    - range bottles and brass cases
    - Triangles: revolver 1.2k, long guns 0.9–1.0k, bow 0.65k, knife 0.2k, lasso 0.6k. Clones share geometry.
  - **Weapons.js** (`Arsenal`, one per armed human):
    - owned weapons, rounds per magazine, rate of fire, reloading from carried ammo
    - draw and holster: models move between the hand and the hip or back; two long guns are slung across the back
    - moving parts on each gun
  - **Ballistics.js**:
    - hitscan cones from the Bible's spread (read as the full cone angle)
    - damage falloff from 1× at the weapon's range to 0.5× at twice the range; nothing beyond 2.5×
    - shotgun pellets
    - arrows that fly under gravity, stick where they land and ride along with the bone they hit
  - **HandIK.js**:
    - long guns are shouldered: the butt sits in the shoulder pocket, the barrel points at the aim point and the right arm is solved to the wrist
    - the left hand grips the foregrip (two-bone IK)
    - pistol and bow arms are turned so the barrel or arrow agrees with the crosshair
  - **Effects.js** (all through the shared VFX system):
    - muzzle flashes per weapon class, with a light pulse placed ahead of the muzzle
    - lingering gun smoke that drifts with the wind
    - brass cases that bounce: thrown by the lever, dumped on reload
    - tracers on long shots
    - impacts for dirt, wood, metal, stone, water and glass, plus bottle shatter
    - a small dark-red mist on living targets (never gore) and a dust puff for fists
    - bullet-hole decals
  - **CombatHUD.js**: a crosshair whose gap shows the real spread, a hit marker (rust and heavier for a kill) and an ammo readout (tap it to reload).
  - **CombatSystem**:
    - aiming, hip fire, recoil (camera kick that mostly recovers, weapon kick, shake, FOV kick), dry fire with an automatic reload, auto-holster after 8 s
    - bloom from shots, moving and jumping; rifle and repeater zoom
    - soft aim assist (friction and pull, stronger on touch) and a snap to the nearest target when aim is pressed (Settings toggles)
    - shooting from the saddle (the aim camera rises 0.95 m)
    - every shot lands on the camera ray, started beside the muzzle so nothing behind Eli can be hit
- **6B combat/Focus.js** (the 'focus' system):
  - V while aiming: time scale 0.3, the meter drains 22/s.
  - Sweeping over a body leaves ink-cross marks (fire marks anything under the crosshair, touch taps targets), up to the rounds in the gun.
  - Letting go of aim snaps the camera to each mark in turn and fires; each kill refills 8.
  - Level 2: chest auto-marks and 30 % slower drain.
  - Sepia PostFX focus look and a heartbeat hook.
  - Also owns time-scale requests (Focus 0.3, weapon wheel 0.4, kill cam 0.22; the slowest wins).
  - Slow-motion kill cam on the last hostile of a fight (letterboxed orbit; Settings toggle).
- **6B combat/WeaponWheel.js**: hold Tab: a parchment radial wheel with each weapon's rounds, time slows to 0.4, mouse or stick picks a slot, release equips and draws. Tap a slot on touch. "Fists" holsters.
- **6C combat/Melee.js**: brawling when unarmed (X holsters, or Fists on the wheel) or with the knife.
  - fire punches, alternating hands (8 damage); hold for a heavy punch (22); the knife does 45
  - aim raises a guard that lets 20 % of a frontal hit through
  - jump while guarding dodges about 1.2 m (0.3 s invulnerable); R shoves (target's `onShove`)
  - Eli turns to the nearest body in reach with a small lunge
- **6C combat/Lasso.js**:
  - aim to swing the loop, fire to throw it in an arc (14 m)
  - a loop passing a chest catches; keep aiming to hold, hold fire to haul in, let go to release
  - hold E up close to hogtie
  - E picks the body up (walk speed, carried across the shoulders), lays it across Juniper behind the saddle, and takes it down again
  - the rope is a tube mesh rewritten in place each frame
- **tests/test-combat.html**: the practice range.
  - bottles on two fences, paper targets at 25–200 m, swinging gongs, a rock, a water trough and iron barrels
  - three dummies walking back and forth (entity contract, hit reactions, ragdoll, respawn, lasso hooks)
  - buttons for every weapon, fists, ammo refill, range reset, mount; toggles for aim assist, target lock, kill cam, Focus level 2
  - a readout of weapon state, bloom and spread, shots, hits, kills, Focus and time scale

**Files:**
- new: src/combat/{CombatSystem,Focus,Weapons,WeaponModels,WeaponTextures,WeaponWheel,Effects,Ballistics,HandIK,CombatHUD,Melee,Lasso}.js, tests/test-combat.html
- changed:
  - src/characters/CharacterFactory.js: `Human.getBone(name)`, `posedThisFrame`
  - src/characters/Player.js: carrying speed and no jumping; a guard soaks hits; Eli's body skips the baked holster grip because the real revolver sits there
  - src/characters/rig/BodyParts.js, Outfits.js: the `holsterGrip` look option
  - src/core/CameraRig.js: `lift` and `zoomFov`
  - src/core/Physics.js: raycast hits carry `object`
  - src/core/Settings.js and UI.js: `targetLock` and `killCam` toggles
  - src/horse/HorseSystem.js: no mounting with a body in your arms
  - tests/node: 2 tests and a slightly larger three.js stub

**Public API (additions, all "Added in Part 6"):**
- combat: `draw()`, `give(id)`, `owned`, `fireAt(point, { spreadScale, recoil })`, `shootFrom({ shooter, weaponId, origin, direction, muzzle, spreadScale, power })` for NPCs, `blockFactor(direction)`, `aimHit`, `aimPoint`, `arsenal`, `mode` ('gun' | 'melee' | 'lasso' | 'carry'), `stats`, `melee`, `lasso`, `wheel`.
- Arsenal: `give`, `remove`, `equip`, `draw`, `holster(instant)`, `fire`, `reload`, `canFire`, `rounds`, `reserve(id)`, `unarmed`, `models`, `serialize`/`deserialize`.
- focus: `setLevel(n)`, `requestTime(id, scale|null)`, `marks`, `executing`, `level`.
- Entities (optional, read or called by combat):
  - `assist` (true makes props aim-assist targets) and `aimHeight`
  - `surface` for non-living impacts, `hittable`, `onHit(info)`, `onShove(vector)`
  - lasso: `lassoed`, `hogtied`, `carriedBy`, `onLasso(state, info)`, `lassoPull(vector)`
- Colliders whose object has `userData.onHit(info)` get told when shot (bottles burst this way).
- Player: `carrying`. Human: `getBone(name)`, `posedThisFrame`. CameraRig: `lift`, `zoomFov`. Settings: `targetLock`, `killCam`.
- VFX library: muzzle_flash_{pistol|rifle|shotgun}, gun_smoke, shell_eject, tracer, impact_{dirt|wood|metal|stone|water|glass|flesh|punch}, glass_shatter, bullet_hole, scorch_small, focus_mark, kill_cam.
- Audio hooks: `gun_<id>`, `reload_<id>`, `dry_fire`, `impact_<surface>`, `bullet_flyby`, `hit_marker`, `kill_cue`, `arrow_thunk`, `bottle_break`, `gong`, `focus_in`/`focus_out`/`focus_heartbeat`/`focus_mark`, `punch_swing`/`punch_hit`/`punch_whiff`/`knife_swing`/`knife_hit`/`shove`/`dodge`, `lasso_throw`/`lasso_catch`/`lasso_miss`, `hogtie`, `pick_up`, `ui_tick`.

**Decisions:**
- Bullets fly along the camera ray, so hits land exactly under the crosshair. The guns are bent onto that ray afterwards (IK), not the other way round.
- Weapon models are clones that share geometry and one material. NPCs in Part 7 can carry real guns for almost nothing.
- One owner for game.timeScale (Focus.requestTime), so Focus, the wheel and the kill cam never fight over it.

**Tests:**
- `npm test`: 35 pass. New: the weapon table matches the Bible, and the arsenal handles rate of fire, magazines, reloading from carried ammo, switching and saves.
- Scripted in headless Chromium and on the desktop GPU:
  - Revolver at 12 m breaks two of three bottles from a settled aim.
  - Repeater headshots and body shots kill the walking dummies.
  - The shotgun breaks bottles at 16 m. Reload refills from carried ammo. Bow arrows arc and stick in the boards.
  - Focus: 4–5 marks on two dummies, then auto-fire: 4 hits, 2 kills, +16 Focus.
  - The kill cam fires only on the last hostile and restores the camera and time.
  - The wheel slows time to 0.4 and equips its pick.
  - Fists: punch 8, heavy 22, shove 2; the guard lets 20 % of a frontal hit through and 100 % from behind; the dodge moves 1.2 m.
  - Lasso: caught at 8 m, hauled in, hogtied, carried, laid on Juniper, taken off, put down.
  - Shooting from the saddle in the main game. No console errors.
  - CPU 2–3 ms per frame on the range.

**Fixes during testing:**
- The muzzle light sat on the barrel and burned the sleeve white. It now flashes 0.7 m ahead and dimmer.
- The spread was too wide: the Bible's spread is now read as the full cone angle, settled aim uses half of it, and bloom widens it.
- Long guns were held at arm's length; they are now shouldered with IK.
- A property shadowed the saddle-aim method.
- Focus marks raycast like sprites and broke shooting. Their first frame compiled a shader and blacked out the screen; they now warm up during loading.
- Switching guns with one drawn left the new one holstered.
- A body laid across the horse floated beside it; it is now centred over the rump.

**Known issues:**
- Arms and the rope are good from the gameplay camera but simple up close (no finger posing on triggers, the rope is a smooth tube).
- No sounds yet; every hook above is silent until the audio parts.
- Ammo pickups, shops and NPCs that shoot back arrive in Parts 7 and 9. The range dummies don't fight.
- On touch: Focus marking by tapping is wired but not tried on a phone, and there is no on-screen button for melee shove or dodge (R and Space on desktop).

**Hooks:**
- Part 7: NPCs fight back through `combat.shootFrom()` with their own `Arsenal` (models hang on their hip and back). They respect `blockFactor` through Player.takeDamage, implement `onLasso` and `onShove`, and flag `hostile` for the kill cam.
- Part 9: shops sell guns with `combat.give(id)` and ammo through the inventory.
- Part 10: hunting uses the bow and rifle; `animal:killed` can read `combat:kill`.
- Part 11: the audio hook names above.
- Part 15: duels can use Focus `setLevel` and `requestTime`; Hollis Grant's training sets Focus level 2.

## Part 7: NPCs, AI and the law (13 Nov 2026)

**Built:**
- **7A people who live** (ai/):
  - **NPC.js**: one NPC is a Human, an entity, an `Arsenal`, Perception, a Navigator and a Brain.
    - kinematic capsule movement with walk, run, sprint, crouch and locomotion states
    - faces where it walks, or at what it watches or aims at
    - schedule poses: sit, sleep, cook, talk, wave
    - hit reactions and stagger, ragdoll death, `npc:died`
    - lasso hooks (`onLasso`, `lassoPull`) and shoves (`onShove`)
    - riding: mounted NPCs sit in the saddle and their horse steers itself with `controller.goTo(point, gait)`; a horse that goes down throws its rider
  - **Brain.js**: a hierarchical state machine with these groups:
    - routine: idle, wander (to free spots), schedule (by the hour), patrol, talk (pairs who gesture and murmur), travel, returning
    - alert: alert, investigate, search
    - danger: flee, cower, surrender (hands up, `npc:surrendered`), fight, arrest
    - out: restrained, dead
    - Shared reactions on every tick: seeing an enemy, being aimed at (civilians beg, surrender or cower; armed men draw on you), gunfire.
  - **Perception.js**:
    - a vision cone (115°, 170° once alerted) with a 60 m range
    - night cuts the range to 42 %, crouching to 55 %, sprinting adds 20 %
    - line of sight against colliders and terrain
    - an awareness meter that fills while seen and drains while hidden
    - hearing: guns out to 250 m (rifle 300, shotgun 220), the bow at 28 m, running footsteps at 13 m
    - ? / ! / red ! over heads
  - **Navigation.js**:
    - steering with three feelers against colliders, separation from other people, stuck recovery (sidestep)
    - road following for trips over 90 m
    - `NavGraph` waypoint graphs searched with A*
    - `isBlocked()` checks a collider's real footprint
  - **Spawner.js**: a 150 m bubble around Eli, within the quality budget (Low 8, Medium 12, High 24). Areas:
    - Copperbell townsfolk on daily schedules
    - Sheriff Amos Pruitt and Deputy Hale (persistent)
    - Saltmesa traders, Greywind workers, three Blackstone guards at the estate gate
    - the six Cinder Boys at the hideout (cleared until the next day)
    - travelers on the roads, half of them mounted
    - New NPCs spawn out of sight; extras leave out of sight when the hour changes.
- **7B people who fight**:
  - **Tactics.js**:
    - `findCover` scans colliders for the far side that really blocks the shot at crouch height
    - claims stop two NPCs sharing a spot
    - `clearShot`
    - `aimError` (distance, target and shooter movement, warm-up after spotting, crouching, difficulty)
  - **Fight loop** (Brain): seek cover (shooting on the move now and then) → hold → peek and fire 2–4 shots (after a reaction time) → back down → reload behind cover (call-out "Reloading! / Cover me!").
    - Flanked (the cover no longer blocks): move.
    - No cover: crouch and trade shots from range, or charge.
    - Unarmed: brawl or run.
    - Losing sight for 7 s → search the last known spot → return to routine.
    - Morale: badly hurt men may surrender.
  - **Squads** (NPCSystem):
    - allies join a friend's fight when they hear him shoot
    - an attack alerts the victim's faction within 32 m
    - when Eli is pinned (barely moving for 3.5 s) one fighter is sent round his side at ±65° ("He's pinned!", "Flank him!")
    - "man down" when one falls
    - civilians flee a killing
  - **Factions**: cinder fights law and blackstone. Eli is an enemy to anyone with `def.hostile`, anyone holding a grudge, lawmen at wanted level 2+, and bounty hunters while he has a bounty.
  - **Call-outs**: original lines as subtitles within 40 m, one voice at a time.
  - **Difficulty**: easy, normal and hard scale accuracy, reaction time and aggression (`npcs.setDifficulty`, setting `aiDifficulty`).
- **7C the law** (ai/LawSystem.js, the 'law' system):
  - **Crimes**:
    - hurting or lassoing someone who wasn't fighting Eli is assault; killing them is murder or murder of a lawman
    - outlaws, bounty hunters and anyone who attacked first are self-defence
    - honor hooks: −10 for an innocent, −12 for a lawman, −6 for executing a surrender, +2 for paying
  - **Witnesses**:
    - A lawman who sees it reports at once.
    - Others run off and report after 9–25 s, one report per crime however many saw it.
    - Killing, hogtying or holding them at gunpoint for 1.5 s stops them.
    - Nobody saw: no bounty.
  - **Bounties and levels**: regional bounties from economy.crimes. Wanted levels:
    - 1: lawmen come to arrest
    - 2: shoot on sight
    - 3: a mounted posse
    - Responders spawn out of sight 90–130 m away.
  - **Search and escape**: a red search circle on the ground (200 m around the last sighting, shrinking while unseen). Escape by being outside it and unseen for 30 s (`law:escaped`).
  - **Arrest at level 1**: holster and stand still near the lawman for 2.5 s. You pay the bounty, or pay half your money as a fine and spend a night in jail. Then you are taken to the office. Aiming at the lawman raises you to level 2.
  - **Bounty hunters**: unpaid bounties over $50 send a mounted party now and then (never near an office). `payBounty(region)`. A small wanted HUD top right.
- **Touch**: the jump button reads Dodge while guarding and the reload button reads Shove while brawling (`labelFn`), so phones can do both.
- **tests/test-ai.html**:
  - a Cinder camp (crates, wagon, lean-to, log pile, rocks) with six bandits
  - a street of false-fronts with six townsfolk, the sheriff and a deputy, and a waypoint graph
  - spawn buttons per role (townsman, woman, lawman, outlaw, thug, rider)
  - reset, teleport, bounty hunters, clear bounty
  - vision cones and brain-state labels
  - difficulty and accuracy, reaction and aggression sliders; time of day
  - a law readout

**Files:**
- new: src/ai/{NPCSystem,NPC,Brain,Perception,Navigation,Tactics,Spawner,LawSystem}.js, tests/test-ai.html
- changed:
  - characters/anim/Clips.js: the `surrender` and `cower` upper-body clips
  - horse/HorseController.js: AI riders steer by `goTo(point, level)`
  - horse/HorseSystem.js: an NPC rider is thrown when the horse dies, and `dispose` removes the horse
  - combat/CombatSystem.js: `BUTT` is exported
  - core/Input.js: `labelFn` touch labels
  - tests/node: 3 tests and the stub's `distanceTo`

**Public API (additions, "Added in Part 7"):**
- npcs:
  - `list`, `byId`, `registerGraph(graph)` / `unregisterGraph(name)`, `nearbyNPCs`
  - `hostile(npc, entity)`, `setDifficulty(name|{accuracy, reaction, aggression})`, `spawner`
  - def extras: `id, home, patrol, wander, wanderRadius, mounted, accuracy, reaction, aggression, health, start, destination, sight, fights, bountyHunter, canSurrender`
- NPC:
  - `brain`, `perception`, `nav`, `arsenal`, `human`, `horse`, `alert`
  - `moveTo`, `stop`, `facePoint`, `aim`, `shootAt`, `draw`, `holster`, `mount`, `dismount`, `say`, `die`
- law: `totalBounty()`, `violence(npc, source, killed, info)`, `arrest()`, `sendHunters(n)`, `pending`, `search`, `bounties`. `OFFICES` per region.
- HorseController: `goTo(point, level)`. Horse rider objects may set `ai` and `onHorseDown(horse)`.
- Clips: `surrender`, `cower`. Setting: `aiDifficulty`.
- Audio hooks: `murmur`.

**Decisions:**
- NPCs shoot with the same `combat.shootFrom` and gun models as Eli, with infinite reserve ammo but real magazines, so reloads create openings.
- Far NPCs think every 3rd or 8th frame; anyone fighting thinks every frame.
- The search circle is drawn in the world until the Part 14 minimap can show it.
- Bounty hunters use the civilian faction with a `bountyHunter` flag, since the Bible's faction list has none for them.

**Tests:**
- `npm test`: 38 pass. New:
  - NavGraph A*
  - the aim-error model
  - law: an unseen murder costs nothing; two witnesses make one report; intimidation stops a report; a lawman makes it level 2 at once; escaping after 30 s unseen outside the circle; paying; saves
- Headless Chromium (test-ai.html):
  - The six-bandit camp takes cover, peeks, reloads in cover, searches when Eli hides behind a rock, and calls "He's pinned!".
  - In the open at 30 m: 23 shots, 4 hits in 15 s.
  - Lawmen 80 m away heard the fight and engaged the outlaws.
  - Civilians on the street fled the shove; witnesses reported; level 1 → arrest paid $30 and moved Eli to the office; level 2 escape after 31 s.
  - Visibility at 20 m: day 0.73, crouched 0.39; night 15 m 0.41; crouched at night only within ~12 m.
  - A mounted traveler trotted along the road; bounty hunters rode 110 m in, dismounted and fought.
- Full game: 9 people spawn in Copperbell at noon (townsfolk on schedules, Pruitt and Hale); at the hideout the town despawns except the persistent two and six outlaws appear. AI cost about 0.2 ms per frame.

**Fixes during testing:**
- Two problems with spawning:
  - The world walls' bounding boxes cover the whole map, so every spawn spot looked blocked. `isBlocked` now tests real footprints, and cover search skips the walls.
  - Townsfolk wandered into buildings; wander now picks free spots.
- Three problems with crimes:
  - The victim of a murder counted as his own witness.
  - Every witness filed a separate report (6 × $5 for one shove).
  - Civilians treated Eli as suspicious just for being seen.
- A reload started while drawing never retried, which left a shooter stuck in "reload".

**Known issues:**
- No sounds yet; the call-outs are subtitles.
- Towns are placeholders until Part 9: schedules use fixed spots in Copperbell, people sleep on the ground and there are no doors or interiors.
- Mounted NPCs dismount to fight; there are no running gunfights from the saddle yet.
- Horse theft and robbery are crime types the law accepts, but nothing triggers them until Part 8 (social: rob) and later parts.

**Hooks:**
- Part 8: dialogue and social (greet, antagonize, rob) use `npcs.nearby` and `def.dialogue`; honor `change()` already receives the law's honor deltas.
- Part 9: towns `registerGraph` their streets and doors, replace the Copperbell placeholder spots and offices, and let you pay bounties at the sheriff's office.
- Part 10: wildlife can reuse Perception and Navigator.
- Part 15: missions spawn persistent named NPCs with `npcs.spawn({ id, persistent: true, … })`; encounters use `sendHunters`.

## Part 8: interaction, dialogue and honor (13 Nov 2026)

**Built:**
- **8A social/Honor.js** (the 'honor' system):
  - value, tier, `tierId`, `tierIndex`, `priceMultiplier()`, `change(delta, reason)` (clamped −100..100)
  - every change emits `honor:changed`, pulses on screen at once (greetings add up quietly to 0.25 first) and announces a new tier
  - It applies the Bible's table by listening to events:
    - `social:greet` (once per person per day), `social:rob`, `social:antagonize {fight}`
    - `npc:died` with Eli as killer (an innocent −10, a lawman −12, a surrendered man −6)
    - a surrendered enemy left alive (+4)
    - `money:changed` for a paid bounty (+2)
    - a new `honor:act {action}` event for the other rows (donating, returning property, helping a stranger, looting, horse theft, a hogtied person left in danger)
  - The law no longer calls honor itself.
  - Lawmen give Respected-or-better players 6 s of warning ("I'd hate to shoot a decent man") before level 2 turns to shooting.
  - A reputation line in the debug overlay (`debug.addLine`).
- **8A social/Voice.js**:
  - procedural murmurs: blips per syllable (vowel groups) with pauses at commas and full stops
  - questions rise, statements fall
  - each person's band, pitch and rate come from their seed (Eli low and slow, women mid or high, drunks slurred)
  - plays `voice_blip_low|mid|high`, with a built-in two-formant synth registered when no real sound exists
- **8B social/Social.js** (the 'social' system):
  - Face someone within 6 m and hold Q (D-pad up), or tap their name tag on touch, for a parchment radial with Greet, Antagonize, Defuse (only when they're angry) and Rob (only with a gun drawn). Steer with the mouse or stick and release, or click or tap.
  - **Greet**: Eli's line, then theirs, from role, mood (drunk, sour, cheery), honor tier, hour and wanted state.
    - Friendly people wave.
    - Townsfolk often refuse Outlaws and Villains and turn away.
    - Civilians flee a wanted man.
    - People with a dialogue tree start it instead.
  - **Antagonize**:
    - anger 1: words
    - anger 2: they shove Eli back (no damage)
    - anger 3: a fistfight (they keep their gun holstered), or a drawn gun from hard men (outlaws, thugs, aggressive types, and drunks 35 % of the time)
    - Meek folk back off or cower. Lawmen threaten a cell.
    - Starting the fight costs 1 honor, and fighting back isn't assault.
  - **Drunks**:
    - their own slurred lines, with their name filled in ("Nobody talks to Earl like that!")
    - wild haymakers that miss 40 % of the time and spin them round
  - **Defuse**: success falls with anger and rises with honor tier. Harder mid-fight or with a gun pointed. Failing starts the fight.
  - **Rob**:
    - hands up, then $3–18 handed over (×3 from gentlemen, pocket change from the poor, nothing twice a day), −5 honor
    - the victim is a witness for the law
    - armed hard men and lawmen refuse and draw
  - **Fistfights**:
    - end when Eli drops below 22 hp (they walk off satisfied) or they drop below 28 (they cower and beg)
    - pointing a gun at a brawler makes him draw his own, or give up if he has none or no stomach for it
  - Anger cools after 35 s.
- **8B social/Phrases.js**: 166 original lines in banks:
  - Eli's greetings, insults, apologies and demands
  - greetings: friendly, neutral, cold, night, lawmen, respectful lawmen, drunk, outlaw, refusals, wanted
  - antagonize at three levels: meek, gun, law, drunk
  - defuse: ok, fail, drunk
  - rob: plead, poor, refuse, after
  - lawmen's warnings
  - `pickLine(kind, ctx)`
- **8C social/Dialogue.js** (the 'dialogue' system):
  - Trees as data in the Bible's format, plus `text` and `next` as functions for dynamic lines and branches, `onEnter`, and `timeout` / `timeoutChoice` for timed choices.
  - Over-the-shoulder framing that cuts between speakers; letterbox; parchment caption with the speaker's name.
  - Typewriter text with the speaker's murmured voice and talking animation.
  - Choice cards: click, tap, 1–4, or arrows and Enter.
  - Music ducks under lines.
  - It can't softlock:
    - Esc leaves
    - missing nodes or nodes with no way on end the conversation
    - it ends if the other person dies, flees, fights or is more than 12 m away, or if Eli is hurt
    - 90 s cap per node
  - `register` / `get` / `validateTree`.
- **8C social/dialogues/**: Mae's introduction (choices about the forged deed and staying; she gives beans and coffee) and three strangers:
  - a lost traveler: help, charge a dollar, or mislead
  - the preacher's roof fund: a timed choice, with donations through the wallet
  - a card sharp's coin toss: the branch is a function
- **AI hooks**:
  - Brain state `social` (listening or squaring up; anger cools when Eli walks off)
  - NPC `brawling` (fists only), `hasGun`, `shovePlayer()`, `lastHit`, `voice`
  - call-outs now murmur too
- **tests/test-social.html**:
  - a street with Mae, Earl the drunk, the preacher, a lost traveler, the card sharp, a sour gentleman, a meek farmer, a Blackstone thug, a cheery worker and Sheriff Pruitt
  - honor slider, draw revolver, make wanted or clear the law, time of day
  - a dialogue playground: play any tree with the nearest person or alone, or paste a JSON tree to validate, load and play it
  - a live readout of honor history, the person you're facing and their anger, social results and the law

**Files:**
- new: src/social/{Honor,Social,Dialogue,Voice,Phrases}.js, src/social/dialogues/{index,mae,strangers}.js, tests/test-social.html
- changed:
  - ai/Brain.js: `social` state, brawling
  - ai/NPC.js: `brawling`, `hasGun`, `shovePlayer`, drunk punches, `lastHit`, `warn` call-outs
  - ai/NPCSystem.js: call-outs speak
  - ai/LawSystem.js: honor moved out, warning for respectable players
  - core/DebugPanel.js: `addLine`
  - tests/node: 4 tests

**Public API (additions, "Added in Part 8"):**
- honor: `tierId`, `tierIndex`, `history`. `HONOR_ACT` ('honor:act' {action, times}).
- social:
  - `act(kind, npc)`, `greet`, `antagonize`, `defuse`, `rob`, `startFight(npc, gun)`
  - `say(npc, text)`, `eliSay(text)`, `speaker(npc)`, `voice`
  - `target`, `available(npc)`, `brawls`, `log`
- dialogue: `register(tree)`, `get(id)`, `trees`, `choose(i)`, `advance()`, `end(result)`, `node`, `nodeId`. Tree extras: function `text`/`next`, `onEnter`, `timeout`, `timeoutChoice`, `result`, `speakerName`.
- NPC: `anger`, `brawling`, `hasGun`, `shovePlayer()`, `lastHit`. NPC def: `mood` ('drunk'|'sour'|'cheery'), `dialogue` (tree or id).
- law: TUNING `respectedGrace`. DebugPanel: `addLine(fn)`.
- Audio hooks: `voice_blip_low|mid|high` (a fallback synth is registered), `shove`, `punch_whiff`.

**Decisions:**
- Honor listens instead of being called, so later parts only emit events (or `honor:act`).
- An antagonized fight is not a crime when Eli fights back, because they swung first. Starting it costs 1 honor, as in the Bible.
- The dialogue view is a UI screen, so movement, combat and interaction pause automatically and Esc always leaves.

**Tests:**
- `npm test`: 42 pass. New:
  - honor tiers, prices, clamping and every event rule
  - phrase banks (166 lines; banks follow role, mood, tier, hour and wanted)
  - voice syllables and stable voices
  - every shipped dialogue tree is valid, fully reachable and has an ending
- Headless Chromium (test-social.html):
  - greeting a farmer: lines both ways, +0.5 honor, once a day
  - Mae's tree played to the end (9 nodes, +3 honor, gifts), with the screen and camera restored afterwards
  - Earl the drunk: words, then a shove, then a fistfight; then defused ("We're friends now. Best friends.")
  - robbing the gentleman: hands up, $13.41, −5 honor, reported by the sheriff, who saw it
  - the thug drew at anger 3
  - the sheriff threatened a cell
  - a Villainous greeting was refused; a wanted greeting sent the farmer running
  - Esc and getting hurt both end a conversation cleanly
- Full game: honor, dialogue and social load. Greeting a Copperbell gentleman works.

**Known issues:**
- No real voices or sound effects yet: the murmur is the fallback synth until Part 11.
- Over-the-shoulder shots ignore walls behind the listener; in tight interiors (Part 9) the camera may need a collision check.
- Mae's introduction is reachable on the test page only; mission 1 (Part 15) places her at the ranch.

**Hooks:**
- Part 9: shops use `honor.priceMultiplier()`; townsfolk get `dialogue` trees and `mood` from the saloon (drunks at night).
- Part 13: companions' recruitment conversations are dialogue trees.
- Part 14: the satchel and journal can show honor `history`.
- Part 15: missions start trees with `dialogue.start(id, { speaker, onEnd })` and branch on the `result`; encounters emit `honor:act` (`helpStranger`, `returnProperty`).

## Part 9: Copperbell, outposts and shops (13 Nov 2026)

**Built:**
- **9A town/Buildings.js**: a procedural western building kit on top of the Part 3 PropBuilder, so each town merges into one mesh per material.
  - **Materials**:
    - clapboard siding in five weathered paints, brick, shingles, rusted tin, dark trim, striped awning canvas
    - shelves of goods, red cloth, card-table felt
    - glass (glows warm after dusk), lantern glass, water
    - the sign and poster atlases
  - **Building parts**:
    - floor platform, plank walls (hollow for interiors), corner posts and trim bands
    - framed windows with muntins on every storey and side
    - doors with frames
    - roofs: gable (front-to-back behind a false front, or across), flat with a cornice, or shed
    - false fronts with stepped pediments and painted signs
    - porches with posts and awnings, or balconies with railings on two-storey buildings
    - hitching rails, troughs, chimneys against the back wall, hanging lanterns
  - **Special buildings**:
    - a barn livery (gambrel tin roof, stalls, hay, loft door)
    - an open blacksmith shed (forge, flue, anvil, quench barrel)
    - Crane's stone courthouse (portico columns, steps, pediment, cupola and flag)
    - a white church (steeple, bell, round windows)
  - Street lamp posts and boardwalks.
- **9A town/Signs.js**: hand-lettered sign atlas (20 signs in Rye on weathered boards) and a wanted-poster atlas with seeded ink-sketch portraits (hat or hair, brows, eyes, nose, moustache, stubble, scars), names, crimes and rewards.
- **9A town/TownSystem.js** (the 'towns' system):
  - **Copperbell**:
    - The main street runs east from the crossroads between the forking Fort Granger and estate roads. It is 24 m wide.
    - 19 buildings: saloon, hotel with baths, bank, doctor, general store, gunsmith, sheriff's office with jail and bounty board, post office and telegraph, butcher, livery with a corral, blacksmith, church, six houses, and the courthouse closing the west end.
    - Boardwalks fill the gaps between porches; lamp posts line both sides; barrels, crates, hay and a wagon add clutter.
  - **Saltmesa Trading Post** (adobe around a plaza): store, cantina, butcher stall, corral, house.
  - **Greywind Lumber Camp**: Blackstone Lumber Co. office, two bunkhouses, the cook's shack, and a sawmill with a blade, carriage and log decks.
  - **Placement**:
    - every lot is checked against roads, the river, the pad, props and the buildings already placed
    - blocked lots shift along the street, try alternatives, or search nearby
    - skipped lots are logged
  - **Doors**:
    - instanced leaves in one draw call
    - E opens or closes them, with colliders while they're shut
    - NPCs open them by walking up, and they close again after 4 s
    - the saloon's batwings swing either way for anyone passing
  - **Dusk**: every lantern gets a halo; windows and lanterns brighten with the fading light; the nearest few lamps become real point lights (2 on Medium, 4 on High, kept in the scene so shaders never recompile).
  - **Effects**: chimney smoke, forge sparks with a glow, dust motes in the saloon.
  - **Interiors**: drawn only within 150 m.
  - **Zones**:
    - `zoneAt` returns town, building, interior and shop
    - entering or leaving emits `zone:entered`/`zone:exited`, switches indoor reverb, and sets the music mood (town, saloon, explore)
    - the town's name shows on arrival
  - **Bounty boards**: on the sheriff's office and the post office (Eli's poster appears once he has a bounty).
  - **Shopkeepers**: persistent, at their counters during opening hours and home after.
  - **Waypoint graphs**: street, door outside/inside, counters, seats and homes. The law's offices now point at the real sheriff's door.
- **9B town/Interiors.js** (Bible scope):
  - **Saloon**: bar with bottles, card table and four tables with chairs, piano (music spot), staircase, hanging lamps, dust.
  - **General store**: counter, wall and side shelving, barrels, sacks, stove.
  - **Gunsmith**: counter, gun rack, workbench and vise.
  - **Sheriff's office**: two cells, cots, desk, rifle rack, an inside bounty board.
  - **Hotel**: desk and key board, a partitioned bath with a tub and a bedroom with a bed, stairs.
  - Counters, keeper spots, seats, lamps and extras come back as anchors.
- **9B town/Shops.js** (the 'shops' system):
  - **Catalog**: a parchment screen with Buy, Sell, Drinks, Horses and Services tabs, categories, drawn item icons and previews (gun stats, food and tonic effects, pack sizes), stock, your money, and honor-adjusted prices.
  - **Stock and hours**: stock restocks each morning; opening hours are per shop and can run past midnight.
  - **Shops**: Kettle & Sons general store, Bramwell gunsmith (guns $90–260 and ammo), Ferro butcher (buys pelts and meat), the livery (five horses $60–450 and stabling), the hotel (bath $0.75, room $1), the Brass Rail saloon (drinks, rumors), the sheriff's desk and the post office (pay bounties), the doctor (tonics, treatment $2), Saltmesa's store, butcher, corral and cantina, and Greywind's camp cook.
  - **Sleeping**: to 07:00 or 19:00 (next day if needed), heals, emits `camp:slept`, autosaves.
  - **Drinks**: a swaying camera and drift that wear off (coffee sobers).
  - **Rumors**: 10 rumors that point to places and side content.
  - **Horses**: buying one makes it Eli's horse; the old one stays where it was (`HorseSystem.setPlayerHorse`).
  - **Counters always answer**: a closed shop says when it opens, a missing or dead keeper means nobody's minding the counter, and wanted level 2+ gets refused.
  - **Bounty board**: a screen with every poster drawn large.
- **9C schedules**: the Spawner uses the real town (saloon seats for lunch and evening, house doors, counters, the sheriff's desk, street patrols). Shopkeepers keep hours, the saloon fills at night, and Pruitt sits at his desk mornings and nights and walks the street otherwise.
- **tests/test-town.html**: Copperbell standalone on flat ground with a dirt street:
  - teleport buttons for every key building and both outposts
  - +$200, pelts and valuables, a test bounty, mount
  - a time scrubber and a running clock
  - townsfolk on or off, NPC debug
  - a readout: buildings, meshes, triangles, doors, lamps, zone, reverb, music mood, money, honor, drunkenness, shop log

**Files:**
- new: src/town/{TownSystem,Buildings,Interiors,Shops,Signs}.js, tests/test-town.html
- changed:
  - ai/Spawner.js: real town spots and schedules
  - horse/HorseSystem.js: `setPlayerHorse`; prompts follow the current horse
  - world/Props.js: Copperbell's clutter moved to the town
  - tests/node: shop test

**Public API (additions, "Added in Part 9"):**
- towns: `building(townId, id)`, `spots(townId)`, `towns`, `doors`, `toggleDoor(door, open)`, `zone`, `lit`, `stats`.
- shops:
  - `shopDef(id)`, `price(itemId)`, `sellPrice(itemId)`, `isOpen(id, hour)`, `closedReason(id)`, `labelFor(id)`, `stockOf(shop, item)`
  - `service(kind, shopId)`, `sleep(until)`, `payBounty(region)`, `buyHorse(i)`, `openBoard(townId)`, `drunk`
  - `SHOPS`, `RUMORS`, `DRINKS`
- HorseSystem: `setPlayerHorse(h)`, `stabled`. Signs: `WANTED`, `sketchPortrait()`, `createSignAtlas()`, `createPosterAtlas()`.
- VFX: `chimney_smoke`, `forge_sparks`. Audio hooks: `door_open`, `door_close`, `purchase`.

**Decisions:**
- Interiors are real rooms behind real doorways (no loading screens).
- One merged mesh per material per town, plus instanced doors, keeps all of Copperbell at about 50 meshes. A dusk street view measured 82 draw calls in total, against a Medium budget of 150.
- The street sits between the two roads that fork east of the crossroads, since a single-road axis put half the south side on the estate road.

**Tests:**
- `npm test`: 43 pass. New: shop hours (including past midnight), honor-scaled prices, buying a repeater and ammo boxes, no duplicate guns, butcher sales at Bible prices, stock and the morning restock, every shop item exists.
- Headless Chromium (test-town.html):
  - bought a repeater ($180)
  - sold two ★★ deer pelts and venison ($15.75)
  - bath ($0.75, +30 min); room (21:00 → 07:00 the next day)
  - two whiskeys (sway) and a rumor; the gunsmith is closed at 23:00
  - paid a $25 bounty at the sheriff's desk
  - doors open, swing and drop their collider
  - inside the saloon: zone saloon, interior reverb, saloon mood
  - keepers at every counter; by 19:00 five people were in the saloon, four of them sitting
- Full game: all 29 buildings placed with nothing skipped and none on a road.

**Known issues:**
- No sound yet (doors, purchases, the piano spot are hooks for Parts 11 and 12).
- Chairs and the sit pose don't line up exactly; NPCs sometimes sit a little off the seat.
- Upper floors and the balcony rooms aren't enterable (Bible scope: ground floors only).
- Bought clothing goes into the satchel; wearing it comes with Part 14's wardrobe.

**Hooks:**
- Part 11: `door_open`/`door_close`, `purchase`, interior reverb already switches.
- Part 12: `audio.setMusicMood('town'|'saloon'|'explore')` on zone changes; `towns.spots('copperbell').piano` for the diegetic piano.
- Part 13: the ranch house can reuse buildBuilding and furnish.
- Part 14: the satchel lists purchases; the map can show `towns.buildings()`.
- Part 15: the bounty board's `WANTED` list becomes jobs, rumors become encounters, and Mae, Okafor and June can stand at counters (June already runs the telegraph).

## Part 9 addition: Saltmesa and Greywind detail pass (15 Nov 2026)

The user found both outposts plain and wrong (a red Copperbell barn in the desert, bare boxes, no snow on Greywind's roofs, an empty clearing).

**Built:**
- **town/Outposts.js**:
  - **Saltmesa adobe kit**:
    - thick plastered walls with stepped parapets, protruding vigas, canales
    - deep-set windows with teal shutters, plank doors under heavy lintels
    - ramadas of rough poles and latilla sticks with lanterns
    - chile ristras, benches, terracotta pots with cacti
  - **Saltmesa set pieces**:
    - a stone well with a roofed windlass
    - a windmill on a braced tower with a stock tank (its fan turns with the wind)
    - a beehive horno oven that smokes, a walled cantina patio with a table
    - a pole corral with a shade ramada, trough and hay (the livery is now an adobe tack room beside it)
    - saguaros, cattle skulls on posts, a laundry line, a wagon, barrels and crates
  - **Greywind kit**:
    - snow-capped pines ringing the clearing, stumps across it
    - log decks with ringed ends along the skidway, stacked lumber, sawdust heaps
    - a water tower, a steam donkey engine on a log sled (smoking)
    - two canvas wall tents with stovepipes, firewood ricks, an outhouse, a loaded log sled, a flagpole
    - the sawmill with its carriage, blade, engine and a log on the carriage
- **Buildings.js**:
  - `snow` on any building (snow on gable slopes, flat roofs and porch awnings)
  - new materials: snow, pine needles, cactus, terracotta, chiles, tent canvas, sawdust, teal paint, log ends
- **TownSystem.js**:
  - Outposts are laid out from designed plans (plaza and clearing coordinates). The layout tries four rotations and a mirror and keeps the one that clears the roads best; blocked buildings get nudged before being skipped; set dressing avoids buildings, roads and water.
  - Copperbell: lots where the ground rises are rejected; where it falls away (up to 0.9 m, or 5 m for the courthouse) a stone foundation reaches down to it. The church and a house search for better lots.

**Tests:**
- In the user's browser (real terrain): all 30 buildings placed, none skipped.
- Saltmesa reads as an adobe trading post among red mesas; Greywind is a snowy camp ringed by pines.
- `npm test` 43 pass.

## Part 9 addition: enterable outpost buildings (15 Nov 2026)

**Scope change (asked for by the user):** the Bible only puts interiors in the saloon, general store, gunsmith, sheriff's office, hotel and ranch house. The outposts sold from porch counters, so their doors were painted on and the user couldn't get inside. These outpost buildings are now enterable:
- Saltmesa: trading post, cantina, butcher
- Greywind: lumber company office, both bunkhouses, cook shack

**Built:**
- **Outposts.js**: `adobeBuilding` with `spec.interior` builds:
  - hollow 0.4 m adobe walls with a doorway and a real swinging door
  - a beamed ceiling with vigas, plus a ceiling collider
  - a solid packed-earth floor (0.15 m), and window glass on the inside too
- **Interiors.js**:
  - The floor height now comes from the building (it was hard-coded at 0.3 m).
  - New furnish kinds:
    - `trading`: counter, goods shelves, pelts, blankets, saddle rack, barrels, stove
    - `cantina`: bar with a bottle shelf, three tables with benches (seats for townsfolk), a guitar
    - `butcher`: counter, hanging meat, chopping block
    - `office`: desk and chair, iron safe (`extra.safe`, a hook for the Part 15 deed), files, survey map, stove
    - `bunkhouse`: double bunks along both walls, stove, table with benches
    - `cook`: range, serving counter, long table with benches, shelves
- **TownSystem.js**:
  - `_layout(t, B, plan, innB)` furnishes interior specs; the outposts now have interiors batches, which hide beyond 150 m.
  - Doors carry their own floor height (adobe 0.15, frame 0.3).
  - Locked doors: every building you can't enter answers "Try the door" with a rattle and a line saying why (`TUNING.locked`, by kind). Open-fronted buildings are skipped.
- **Buildings.js**: porch posts are moved aside so none stands in front of a door. The 13 m bunkhouses had one dead centre; Copperbell's general store had the same problem.

**Tests (headless, test-town):**
- All 7 buildings:
  - closed door collider on, open door collider off
  - path from the step to the inside point clear at body height
  - zone reads the building
  - player stands on the floor (0.15 adobe, 0.30 frame)
  - counter and keeper spots clear; shops open from the inside counters
  - no blocked seats
- Keepers spawn behind the new counters.
- 15 locked doors respond.
- Interior screenshots checked.
- `npm test` 43 pass; check 139 files.

## Part 10: wildlife, hunting, survival and camp (15 Nov 2026)

**Built:**
- **wildlife/AnimalBody.js + AnimalRig.js**: procedural mid-poly animals on one generator. The skeleton comes from a species shape (height, length, girth, neck, head, ears, tail, legs, hump).
  - **Bodies**: lofted barrel, neck, head with eyes and ears, four jointed legs with hooves or paws, tails (flag, bushy or puff), antlers for buck and elk, a bear's hump.
  - **Birds**: body, head, beak, wings, fan tail and legs; a wattle on the turkey.
  - **Fur**: vertex-coloured (back, flank, belly, face mask, rump patch, tail tip) over the horse fur atlas for hair detail and normals.
  - **LODs and budgets**: three skinned LODs cached per species. Big game is about 3.1–3.4k / 1.2–1.4k / 520 triangles (budget 5k / 2k / 600). Rabbits are 1.2k / 520 / ~200, birds ~970 / 380 / 300.
  - **Hit boxes**: head, vital (heart and lungs, the front third of the barrel), torso, limb.
  - **Extras**: a Focus vital glow, and eye-shine for predators at night.
  - **Gaits**: procedural four-beat walk, diagonal trot, rotary gallop and a rabbit's bounding hop, blended by speed. Also grazing, alert, ear flicks, a flagged tail, a bear rearing, falling dead onto the flank, and wings that flap, glide or fold.
- **wildlife/Animals.js**:
  - **Species**: buck, doe, elk, rabbit, coyote, wolf, black bear, turkey, hawk and crow. Each has speeds, senses, temperament, biomes and hours, yields and good weapons.
  - **Pelt quality**: each animal is born ★/★★/★★★ (20/45/35%). The kill keeps at most what the weapon allows. Each extra hit costs a star, and so does bleeding out. A predator's kill is ★.
- **wildlife/AnimalAI.js**:
  - **Senses**: sight in a cone, cut by crouching, stillness and night. Hearing uses the player's noise radius (crouch 2.5 m … sprint 24 m, gallop 45 m). Smell only carries downwind.
  - **Prey**: graze, look up, wander, freeze alert, then bolt in zig-zags. The whole group goes together. Wounded animals bleed, leave a trail, tire and can bleed out.
  - **Wolves**: packs stalk low, circle at 11 m and dart in to bite in turns. At night they track you from 90 m; by day they are wary. They scatter when half the pack is down.
  - **Coyotes**: skulk and only press at night in pairs, or when you're hurt.
  - **Bears**: rear and roar, charge, stop short and huff, then commit (65%) or back off. Shoot one and it commits.
  - **Birds**: hawks soar in circles, crow flocks peck and lift off together, turkeys run and flap.
  - **Chases**: coyotes run down rabbits and turkeys, wolves run down deer, away from the player's eyes.
- **wildlife/Wildlife.js** ('wildlife'):
  - spawns in a 70–140 m ring by biome and hour, within caps of 4/8/16 (Low/Medium/High), keeping off roads, towns, water and steep ground
  - despawns past 200 m
  - gunshots scatter prey (a bow is nearly silent) and provoke packs at night and bears nearby
  - bites and swipes go through combat.applyDamage, to Eli or to his horse when he's mounted
  - wolves howl at night
  - API: `spawn(species, position, { group, count })` (also accepts 'deer', 'buck', 'doe') and `nearby(position, radius)`
- **wildlife/Hunting.js** ('hunting'):
  - Focus lights the vitals of every animal within 150 m.
  - Aiming at an animal names it and shows its natural stars.
  - Fleeing or wounded animals leave hoof and paw prints and dark drops (decals, 2.5–3 min).
  - Carcasses get an E prompt with the quality ("Skin the buck (★★★)"). `skin(animal)` plays a short fade and puts the pelt and meat in the satchel.
  - Big pelts (deer, elk, wolf, bear) show strapped behind the saddle, up to three, and you can't take a fourth until you sell. `peltsOnHorse()` also fills `horse.pelts`.
  - A pelt-quality and AI-state overlay for tests.
- **survival/Survival.js** ('survival'):
  - **Cores**: empty over 48 game hours. Sprinting burns stamina ×3; cold in the snow burns health ×1.6. A core under 25 halves its bar's regen and warns once (`core:low`); an empty health core stops health regen.
  - **Health regen**: 0.9/s, starting 6 s after the last hit.
  - **API**: `eat(itemId)` / `use(itemId)` (horse food goes to the horse).
  - **Sleep and buffs**: sleep (hotel or camp, via `camp:slept`) refills cores by the hour. Cooked venison, game meat and roast bird fortify a core for 6–8 minutes.
  - **HUD**: a small core diamond beside each bar (gold when fortified).
  - **Satchel** (I): eat, drink, feed the horse, make or pack up camp. Part 14 replaces it.
- **survival/Camp.js** ('camp'):
  - Hold B (or use the satchel) in the open; not in a town or outpost, not while wanted, not with enemies or stalking predators within 70 m, not on water or a slope.
  - **The camp**: an A-frame canvas tent, a striped bedroll, a stone fire ring with logs and a spit, and a log to sit on, with colliders. The fire has flames, embers, smoke, a glow and a flickering light.
  - **At the camp**: sit by the fire, cook and eat, sleep 2–12 h or until morning or evening. Sleeping skips time, refills cores, brings the horse nearby, autosaves and makes the camp the respawn point.
  - The camp is saved, packs up on hold B or when you ride 400 m away, and has `canCamp()` / `make()` / `breakCamp()` / `sleep(hours)`.
- **survival/Cooking.js**: raw → cooked for small game, venison, game meat and birds. Eli crouches at the spit and the meat browns.
- **Changes to existing files** (no renames):
  - **data/items.js**: new `meat_wild_raw/cooked` and `meat_bird_raw/cooked`; cooked venison gets a fortify buff.
  - **Player**: `regenScale`.
  - **Focus**: regen scaled by the focus core.
  - **style.css**: core diamonds.
- **tests/test-hunting.html**: a pine clearing with spawn buttons for every animal, a wind arrow and slider, the overlay, a hunting kit, make camp, empty cores, and time.

**Tests (headless):**
- **Buck**: a repeater shot in the vitals killed it with ★★★. The prompt read "Skin the buck (★★★)", and skinning gave pelt_deer_3 and 2 venison, with 1 pelt strapped on Juniper.
- **Wounded buck**: shot in the gut with the revolver, it fled, bled and left 48 prints and a blood trail.
- **Wolves at night**: four stalked from 45 m, circled at 11–15 m, then charged and bit (45 HP in about 20 s).
- **Bear**: grazed, then reared at 22 m.
- **Scent**: a crouched player 25 m away was scented when the deer was downwind (130%) and not upwind (0%).
- **Chase**: a coyote ran down a rabbit and fed.
- **Camp**: made 300 m out of town; cooking 2 venison worked; a low core halved regen; eating fortified health; sleeping 8 h went from 07:00 to 15:00 with cores at 100, the horse 6 m away, an autosave and the respawn point set; packing up worked.
- **Main game**: four new systems load with no errors. Valleys fill with deer and coyotes, highlands with deer, the desert with crows.
- `npm test` 46 pass (3 new: pelt quality, senses and scent, cores).

**Notes for later parts:**
- **Part 11** sound names used: wolf_howl, wolf_growl, wolf_bite, bear_roar, bear_swipe, crow_caw, `<species>_death`, skinning, sizzle, campfire, camp_make, eat, drink.
- **Part 14**: a touch button for camp in the satchel; core rings on the HUD (the diamonds are a stand-in).
- **Polish backlog**: animal LOD2 for birds is low-poly (~300 triangles), not a billboard; animal gaits could get foot IK on slopes, like the horse's.

## Part 11: sound effects and ambience (16 Nov 2026)

**Built:**
- **audio/synth/Core.js**: a synthesis kit in plain JavaScript, so buffers render without an AudioContext and in Node tests.
  - Seeded random; white, pink and brown noise; crackle.
  - Envelopes; RBJ biquads (fixed or swept); one-pole filters; table oscillators (sine, saw, square, triangle, pulse); two-operator FM; Karplus-Strong plucks; vowel formant banks.
  - Soft clipping; a baked Schroeder tail.
  - Click-free edge fades and DC blocking.
  - Seamless loops (crossfaded tails; loops skip the DC filter so the seam stays intact); cheap stereo by rotating a loop half way.
- **synth/Weapons.js**:
  - Gunshots as crack + swept body + low thump + baked tail, with a character per weapon. The rolling-block cracks hardest and rings longest; the shotgun is low and wide.
  - Dark echo sounds per class (pistol, rifle, shotgun).
  - Bow and arrow hit, dry fire, reloads timed to each weapon (revolver gate, shells and cylinder; lever ×5; break-action; block; bow), shell tinkle, bullet flyby.
  - Seven bullet impacts by surface.
  - Fighting: punch, whoosh, body fall, knife slash and hit, dodge, shove.
- **synth/Foley.js**:
  - Footsteps on 9 surfaces (4 variations each); hooves at walk, trot, canter and gallop on 9 surfaces (3 variations each).
  - Doors (creak plus latch), coins, cash register, pickup, eat, drink, glass.
  - Rope and leather: lasso throw, tighten and miss, hogtie, saddle creak.
  - The two-tone whistle, skinning, camp make.
  - Loops: the campfire (roar, crackle, pops) and the sizzle.
- **synth/Creatures.js**:
  - Voiced sources through formants: horse snort, whinny and hurt; wolf howl, growl and bite; coyote yips; bear roar and swipe; deer bleat.
  - Death cries per species.
  - Birds: meadowlark (FM whistles), raven, hawk screech, crow caw, owl.
  - Crickets as a stereo loop.
- **synth/Nature.js**: far thunder (rolling rumble), close thunder (crack and boom), plus loops for rain, wind (gusts and whistles), the river, and the crowd (babble from formant syllables). Also a single murmur and the church bell (inharmonic partials).
- **synth/UI.js**: click, hover, tick, open, close, notify chime, honor up and down, Focus enter, exit and mark, the heartbeat loop, hit marker, kill cue, and voice blips in three bands (6 vowel variations).
- **core/AudioEngine.js** (additions only, no renames):
  - `register` options `variants`, `pitchVar` and `priority`; `prerender(name)`; `play` option `delay`.
  - A 24-voice cap that steals the lowest-priority, oldest voice, or drops a less important new sound.
  - Air absorption: a low-pass falling from 18 kHz to 900 Hz over 140 m.
  - `voices` and `stats`.
- **audio/SFX.js** ('sfx'):
  - Registers 140 catalog sounds plus 40 aliases for the names earlier parts play (`gun_revolver`, `impact_wood`, `focus_in`, `purchase`, `skinning`, `sizzle`, `campfire`, the animal death names…). Aliases share the same buffers.
  - Renders everything in 7 ms slices from load (UI, steps and hooves first, beds last).
  - Footsteps for Eli and NPCs within 28 m: floors are wood, wet ground is mud, snow cover is snow.
  - Horse sounds: whinny on rear, panic and whistle arrival; snort on shake, graze and stumble; hurt; saddle creak on mount and dismount.
  - **Gunshot echoes from the land**: `envAt` samples terrain in 12 directions out to 220 m for rising walls.
    - Canyon: 3 echoes from the actual walls, delayed by the extra path, plus the canyon reverb preset.
    - Mountain: 2 longer rolls.
    - Valley: one soft late thump.
    - No echoes indoors.
- **audio/Ambience.js** ('ambience'):
  - Beds: wind from the weather's wind speed (×1.25 in the high country, ×1.15 in the desert, plus the rush when riding) and crickets on dry nights. All fades take 1.6 s.
  - Point sources: the river slides to the nearest bank, the falls are louder, and Copperbell and Saltmesa murmur from 07:30 to 21:30 (not in the rain).
  - Calls by biome and hour, 45–160 m away: meadowlark, raven and hawk by day; owls, distant wolves and coyotes at night; deer at twilight. Rain silences them.
  - The church bell at 8, 12 (four strikes) and 18.
  - Indoors the ambience bus goes through a 650 Hz low-pass at 0.55 level.
  - `override` drives the mixer.
- **tests/test-audio.html**: soundboard, echo comparisons, a circling source, the ambience mixer, and a voice and render readout.

**Tests:**
- **Node**: all 140 sounds render with no NaNs, peaks in range, faded edges, and seamless loops. Warm, they take about 0.6 s of CPU in total, and no single sound takes more than about 35 ms.
- **The user's PC**: all 311 buffers (every variation) render in about 1.7–2.3 s of CPU, spread across the loading time in 7 ms slices, one variation per task.
  - Envelopes are evaluated every 8 samples, sines come from a table, and swept filters recompute every 32 samples.
  - The heaviest single task measured was 73 ms on a cold JIT; the crowd loop has since been shortened.
- **Headless browser**:
  - Every catalog name and alias plays (175, 0 missing); a burst of 40 footsteps holds at 24 voices.
  - A rifle in a canyon gives 3 echoes; in a valley, 1.
  - Night valley gives wind and crickets; indoors the low-pass goes to about 650 Hz.
  - Main game: sfx and ambience load with no errors, footsteps play while walking, and the wind bed runs.
- `npm test` 48 pass (2 new: catalog coverage parsed from the Bible plus code hooks, synth quality).
- I can't hear the sounds. They were checked by the numbers and spectrograms (gunshots decay from broadband to low, the howl glides in harmonics, the meadowlark whistles in sweeps). The user should listen through test-audio.html and flag anything that sounds wrong.

**Notes for later parts:**
- Part 12 music uses `audio.setMusicMood`, and the saloon piano is positional.
- Part 14 HUD sliders can call `audio.setBusVolume`.

## Part 12: adaptive music (16 Nov 2026)

**Built:**
- **audio/music/Instruments.js**: the band as a small sampler. It holds 77 samples rendered during loading, a fourth apart, so a note is never pitch-shifted more than 2.5 semitones. Loading takes about 0.85–1.05 s of CPU in Node, with no single sample over about 47 ms.
  - steel guitar (Karplus-Strong through a body with resonances at 105, 230 and 2600 Hz)
  - banjo (bright pluck with a drum-head ring at 650 Hz)
  - upright bass (pluck plus fundamental)
  - honky-tonk piano (7 partials as detuned string pairs, plus hammer)
  - fiddle (saw through a violin body with delayed vibrato and bow noise)
  - harmonica (pulse and saw reeds, breath, vibrato)
  - whistle
  - tremolo strings (three detuned saws at 11.5 Hz)
  - pad
  - drums: low drum, frame drum, rim, shaker
  - Bowed, blown and pad notes carry a seamless sustain loop: the tail is blended into the samples just before the loop start.
- **audio/music/Moods.js**: the Bible's table with keys, modes, tempos and meters, progressions (borrowed bII and bVII, a major V in minor, ragtime secondary dominants), phrase lengths, rests, and parts that enter at an intensity. It also defines the motif and the stingers.
  - explore: D Dorian 72, 6/8
  - ride: D Dorian 96, 6/8
  - town: G 104, swung 4/4
  - saloon: C 120, ragtime
  - night: A minor 60, 6/8
  - ranch: G 84
  - tension: D minor 90
  - combat: D Phrygian 132
  - mission: D minor 100, 6/8
- **audio/music/Composer.js**:
  - **Theory**: scale steps to MIDI, chord tones, and voicings chosen to move as little as possible from the last one.
  - **Phrases**: each picks a progression (never the same one twice in a row) and a melody instrument (it rotates).
  - **Melody**: grown from the motif, which is played as written, inverted, transposed by a degree, with its pitches reversed, ornamented with neighbour notes, or augmented to 8 bars. A memory of 5 recent choices stops repeats. It is answered by material built from the motif's rhythmic cells (ragtime 3-3-2 cells in the saloon) that steps between chord tones and comes home to the tonic. Explore and night thin out notes, and the saloon anticipates beats.
  - **Parts**: arpeggio, gallop strum (rolled across the strings, upstrokes reversed), boom-chick, bass (two-feel, walking in town, driving eighths in combat), pad, banjo roll, stride piano, gallop and combat drums with phrase-end fills, shaker, tremolo, heartbeat, pulse, ostinato, syncopated stabs.
  - **Stingers**: victory (the motif resolved in D major over strummed I, IV, I), death (the motif in A minor on harmonica over a minor pad and low drum), honor up and down, mission (the motif's opening over a frame-drum roll).
- **audio/music/Sequencer.js**: schedules on the AudioContext clock.
  - Humanizing: ±9 ms timing (±4 ms on drums), 13 ms strum rolls, swing on off-beat eighths, velocity curve.
  - Per-note envelopes: sustained notes release smoothly; plucked notes ring 0.45 s past their value, then damp.
  - Voices are capped at 160, with solo and mute for tests.
- **audio/music/Director.js**: picks the mood every 0.5 s, and a new mood must hold for 1.5 s before it switches. Combat and death switch at once.
  - **Order**: dead → death stinger then silence; NPCs in a fight with Eli within 110 m, or predators charging, circling or bluffing within 45 m → combat; wanted, hostile NPCs searching, or predators stalking → tension; saloon interior → saloon; town zone → town (night after dark); ranch within 100 m → ranch; cantering or galloping for 2 s → ride; night → night; otherwise explore.
  - **Combat**: intensity rises with the number of foes and when Eli is hurt; combat lingers 6 s, and winning plays the victory stinger.
  - **Other stingers**: honor tier changes and mission starts.
  - `override()` lets missions force a mood.
- **audio/Music.js** ('music'):
  - The band renders in 6 ms slices after the sound effects.
  - A 25 ms scheduler timer with a 0.3 s look-ahead.
  - **Mood changes**: they happen on the bar line. The old mood stops writing and its bus fades over 2.2 s while the new one fades in over 1.2 s (combat in 0.12 s), so tempos never overlap rhythmically.
  - Exploration and night rest 20–60 s and 10–30 s between phrases (a few seconds after combat or a ride).
  - Stingers dip the score to 25%.
  - **Saloon**: it is diegetic, played from the piano's spot through an HRTF panner.
  - **API**: `setMusicMood(mood)` from outside forces a mood until `setMusicMood('auto')`; 'victory' and 'death' play stingers; `setIntensity`; `duck(on)`.
- **TownSystem**: stopped calling setMusicMood on zone changes (the director owns that now).
- **Ducking under dialogue**: still Part 8's audio.duck(0.6) per line.
- **tests/test-music.html**: mood buttons plus auto, intensity, stingers, a transition tester, motif playback per instrument, solo and mute, and a readout.

**Tests:**
- **Node**: the motif maps to MIDI 57 62 64 65 64 62 57 60 62. Every transformation stays in each mood's mode and fills 4 bars (augmentation 8). I → IV voice-leads by small steps. Every bar's events sit inside the bar, phrases end on the tonic, ten minutes of explore produce only unique phrases, and about 25–80% of explore bars are silent. All 77 instrument samples are finite and in range, with seamless sustain loops.
- **Headless browser**: the band is ready, and every mood is audible on an analyser (combat loudest at 0.12 RMS, the gentle moods around 0.03–0.04). Mood changes land on the next bar line, combat after 0.52 s. The victory stinger sounds over the score, 935 notes were scheduled with none skipped, and there were no errors.
- **Main game**: explore at the start, town in Copperbell, night out of town at 23:00, combat when wolves charge (intensity 0.62), back to explore once they're gone, and mission forced then auto.
- `npm test` 50 pass (2 new).
- I can't hear it. The user should judge it in test-music.html and in the game.

## Part 13: the ranch, the economy and the companions (16 Nov 2026)

**Built:**
- **ranch/RanchBuilder.js**: the Rourke Ranch structure by structure, each with a ruin (or bare ground) stage and a built stage, drawn with the Part 9 western kit so it matches Copperbell. The layout is in the ranch's own frame on the hill at (−420, −160):
  - house: a burnt-out shell with a standing chimney and Mae's canvas lean-to, cot and ledger crate → a white clapboard house with a porch, a real door, lit windows and an interior (bed, wardrobe, map table, weapon locker, stove, table and chairs, the ledger on a writing desk, two hanging lanterns)
  - barn: a collapsed, charred shell → a red stable with haystacks
  - corral: a burnt, broken fence → a rail corral with a gate
  - garden: weeds → fenced vegetable rows and a red coop with hens
  - smokehouse: scattered stones → a plank shed with a smoking chimney
  - bunkhouse: a lumber stack → an ochre bunkhouse
  - lookout: nothing → an 8 m timber tower with a ladder
  - windmill: a broken stump → a turning windmill with a stock tank
  - always there: the old well, the fire ring (with a collider) and four log benches, a woodpile and chopping block, a trough, a haystack, barrels and crates, and eight yard waypoints.
- **ranch/Ranch.js** ('ranch'): `level(structure)`, `upgrade(structure)`, `dailyIncome()`, plus `info`, `blocked`, `spot`, `anchor`, `meatMultiplier`, `threatsOnMap` (for Part 14's map), `beds`, `donate`, `sleep`, `travel`, `wear`, `store`/`take`, `reveal`.
  - Hides Part 3's ruin and removes its colliders (Props now keeps colliders per area), and registers the ranch with the towns system as a place, so it gets zones, an interior zone for the house (reverb, muffled ambience, no camping indoors), a real door, lamps that light at dusk and an NPC waypoint graph.
  - **Upgrades**: everything after the house needs the house first. Paying puts the work on tonight's list; it's done when you sleep or when morning comes. If you're within 160 m, a 3 s letterboxed camera move circles the new structure with a puff of dust; otherwise a notice says it's finished. Rebuilding swaps the meshes, colliders, doors, lamps, interactions, chimney smoke and the waypoint graph.
  - **Income** each morning at 06:00: corral $12, garden $6, smokehouse $5, all ×1.5 with the windmill ($34.50 at most, under the Bible's $35). Up to 3 missed mornings are paid at once. The garden also adds 2 apples and 2 carrots, and the smokehouse makes butchers pay 25% more for raw meat.
  - **House**: the bed sleeps (until morning, until evening, or 2/4/8 hours), saves, and makes the ranch where you wake after dying; the wardrobe changes Eli's hat and coat from what you own (the sheepskin halves the snow's cold drain); the map table rides you to a town you've visited for $2 plus $4 per km (about $4 to Copperbell), with three hours passing per km; the weapon locker stores long guns (never the revolver, knife or lasso).
- **ranch/Ledger.js**: the account book as a two-page parchment screen. The left page lists the works with cost, effect and state (built, tonight, house first, or Pay). The right page shows each morning's income line by line, money in hand, who lives here, the work done by day, and the church poor box ($5 for +1 honor, up to +10 a day).
- **ranch/Companions.js** ('companions'): `recruit(id)`, `has(id)`, `list()`, plus `talk`, `hum`, `atFire`, `living`.
  - Mae from the start; Hollis, June and Abel through `recruit()` (Part 15's missions call it). Only Mae fits in the ruin or the house; the bunkhouse makes room for the rest, who wait in town until it's built. Recruiting June gives the Copperbell telegraph office a new clerk.
  - **Routines**: daily schedules that walk the ranch's waypoint graph (garden, well, woodpile, corral, barn, lookout, porch, the fire), cooking at the fire at dawn, sleeping indoors at night (the bunkhouse hands go inside). Anyone left standing in a doorway is sent back to the yard, and no routine spot is a door.
  - **Perks**: Mae packs a parcel every morning (jerky, beans, coffee); Hollis trains Focus to level 2; June gives one job lead a day (carry a letter to a town, $15–40 on arrival, waypoint set); Abel sells his horses (needs the barn) and has a horse to break each day (needs the corral).
  - **Talking**: E or the Q greet opens each companion's dialogue tree (Mae's first talk is Part 8's introduction).
  - **Evenings** from 18:30: the fire ring lights (flames, embers, smoke, glow, flickering light, crackle). From 19:00 to 22:00 each companion sits on their own log. When Eli is within 14 m they trade lines (16 single lines and 4 two-person exchanges, original writing), and every minute or two somebody hums the old tune: the main motif on a new closed-mouth hum instrument, with the score ducked under it.
- **ranch/RanchLife.js**: chores, once each a day.
  - **Chop wood**: a timing bar at the chopping block (E, Space or click when the mark is in the notch); five logs, $1 per clean split, +1 honor for three or more.
  - **Carry water**: well → trough, three buckets, $1.50 each, +1 honor.
  - **Feed horses**: hay → corral rail, three forkfuls, $1 each, +1 honor, and your horse nearby is refreshed.
  - **Break a horse** (Abel's job): the same bar, faster, six bucks; stay on and it pays $15–40, get thrown and it pays $4.
  - Carrying shows a bucket or hay bundle, plays the carry pose and slows Eli to a walk (`player.load`); mounting, drawing a gun or wandering off drops it.
- **ranch/Economy.js**: the income table and the economy check (below).
- **Sounds and music**: axe chop, wood split, water pour, bucket, hay toss and hammering in Foley; a `hum` instrument; `playMotif(inst, { mood, transform, octave, vel })` now returns its length.
- **Smaller changes**:
  - TownSystem: `registerPlace`, `refreshGraph`, `addDoors`, `removeDoors`; doors can be built per call.
  - Camp: you may camp in the ranch yard.
  - HumanRig and CharacterFactory: `setLook` swaps hat and outfit on a live character.
  - Shops: Abel's horse shop, with horses delivered to the ranch corral, and the smokehouse meat price.
  - Survival: the sheepskin's cold factor.
  - Player: `load` slows him like a hogtied body.
  - Director: at the ranch by night the score is night.
- **tests/test-ranch.html**: money, the ledger, next morning, build everything, back to ruin, one button per work, recruit buttons, talk to Mae, hum, a rifle and shotgun for the locker, teleports to every chore spot, a time slider, and a readout (day, money, income, works built and pending, zone, music mood, each companion's state, chores done today).

**Economy check: about six and a half hours to max the ranch.** All eight works cost $2,400, and the house must come first. A real hour of play is 1.5 in-game days.
- **Normal play per real hour** (Bible §6 ranges):
  - one side job ($27)
  - most of a bounty ($60)
  - a hunting run, about six 2–3★ pelts plus meat ($90)
  - some looting ($30)
  - 1.5 of June's letter leads ($41)
  - 1.5 of Abel's horses to break ($41)
  - the chores ($19)
  - spending on ammo, food, tonics, a gun and a horse (−$40)
  - net $268 an hour
- **Story**: missions 2–5 pay lump sums along the way: $25, $85, about $375 for mission 4 (the average of the $150 escort and the $600 payroll robbery), and $85.
- **The ranch pays for itself**: once the house is up, the corral, garden, smokehouse and windmill go in early because they earn ($23 a day, then $34.50), every 40 minutes.
- **Simulation** (`economyCheck()`), buying in order as soon as there's $30 left over:
  - house at 1.1 h, corral 2.0, garden 2.3, smokehouse 3.0, windmill 3.5, barn 4.3, lookout 5.0, bunkhouse paid at 6.2 h and built the next morning at **6.7 h**
  - the payroll robbery path is about 6 h; the honest escort path about 7.3 h; with no story missions about 8.7 h
- The node test keeps it between 5 and 7.5 h. June's leads and Abel's job are what bring it from about 8.7 h to six-and-a-half; the Bible's costs and the $35 cap are unchanged.

**Tests:**
- **Node**:
  - The works cost $2,400 and full income ($34.50) stays under the $35 cap.
  - The buy order starts with the house.
  - The economy check lands at 6.7 h and moves the right way when the story pays more or less.
  - Every companion's routine covers each hour at most once, includes 19–22 at the fire, has its own log, and never uses a door as a waiting spot.
  - `npm test` 52 pass (2 new).
- **Headless main game**:
  - **Ranch**: the ranch is its own zone. Barn is blocked until the house is paid for; five works paid at once are all built by morning, which pays $23 and plays the reveal. The house has its door and the five anchors (bed, wardrobe, map table, locker, ledger), and standing at the bed puts you in the "ranch_house" interior zone. Everything built pays $34.50.
  - **Companions**: Hollis, June and Abel move in after the bunkhouse, and all four walk the waypoint ring to their own log by 19:40 and sit. Chatter, exchanges and the hum play; the fire lights.
  - **Chores and house**: chop wood paid $5 for five clean splits, three water trips filled the trough, breaking a colt paid $40, and feeding worked. The locker stored and returned a rifle. The sheepskin halves the cold. Hollis's training gave Focus level 2. June's lead set a waypoint and paid on arrival. Map-table travel to Copperbell cost $3.91 and arrived in its zone.
  - Save and load round-trip exactly, with no page errors.
- **Screenshots** (test page): the ruin; the house repaired; all eight works from two sides; the house interior; the four companions at the lit fire at dusk; the ledger.
- **User's machine** (Browser pane, test-ranch.html): the same flow ran with no errors; all four reached the fire and talked; a tick costs about 5.8 ms.
- **Fixes along the way**:
  - The yard waypoint ring was reordered so routes don't zigzag through the haystack.
  - The trough and hay moved clear of the corral and barn.
  - The bench logs now lie along the ring with matching colliders.
  - Chimney smoke restarts when a structure is rebuilt.

## Part 14: HUD, map and menus (16 Nov 2026)

**Built:**
- **ui/MapArt.js**: the county as a hand-drawn map, baked once from the terrain data into a canvas at 1 m per pixel (High) or 2 m (Low and Medium). It bakes in about 10 ms slices in the background after loading (about 0.4–1.5 s in total). Layers:
  - aged paper with fibres, foxing and burnt edges
  - watercolour washes by biome
  - a sepia hill shade
  - contours every 20 m, with a stronger line every 100 m
  - hachures down every steep slope
  - a stipple of tree marks from the vegetation scatter (pines, oaks, cactus)
  - river and lake in a blue-grey wash, with inked shores and a ripple line
  - roads as double ink lines, trails dashed, bridges cross-hatched
  - `drawIcon` draws place icons for town, ranch, outpost, estate, camp, hideout, lake, landmark and road's end.
- **ui/Gps.js**: `RoadGraph` puts a node every 16 m along each road and joins roads within 14 m of each other.
  - `route()` walks to the nearest road, runs A* along the network and walks to the goal, simplifying the result.
  - It goes straight for trips under 140 m, for trips that start or end far from any road, and when the roads would be a long detour.
- **ui/HUD.js** ('hud'): replaces the Part 0 bars, Part 6 ammo counter and Part 10 core pips (hidden under `.sd-v2`).
  - Rings for health, stamina and Focus: a thick inner arc for the bar and a thin outer arc for the core, with low warnings. They glow during Focus.
  - Horse health and stamina rings while you ride, with the bond level in the middle.
  - A weapon panel with an ink silhouette per gun, rounds and reserve, and tap to reload.
  - A purse and honor scale that slide in when they change.
  - Part 7's wanted badge, restyled as a torn notice.
  - Rings fade after 4 s calm (full bars, cores at least 50, not aiming, wanted or riding); the weapon panel fades once holstered.
  - The GPS route is re-planned when the waypoint moves or Eli strays more than 35 m.
  - `hud.mock` lets test pages override what it reads. It owns the satchel and journal.
- **ui/Minimap.js**: circular, turning with the camera. It zooms out from 170 m to 280 m while riding and redraws 24 times a second. It shows:
  - the GPS route and the wanted search circle
  - places you've discovered (or that are within 260 m) and mission markers clamped to the rim
  - people by faction, with shapes as well as colours: hostile ▲, law ■, companion ◆, civilian ●; predators hunting you as ▲
  - your horse, the waypoint (on the rim when far), Eli's arrow and an N on the rim
  - A colour-blind palette (Okabe–Ito) is a setting.
- **ui/MapScreen.js** ('map', M):
  - The full-screen parchment map, with region names in spaced display type, Ashwater River and Mirror Lake in italic, and an icon and name for every discovered place.
  - Discovery happens when you come within a place's radius, with a notice and a paper sound.
  - Overlays: markers, your horse, the waypoint, the GPS route, the wanted circle, Eli, and lawmen chasing you and companions.
  - A compass rose, a scale bar in miles, a cartouche and a legend.
  - Controls: drag, wheel or pinch to pan and zoom (also +/−, the arrows or WASD, the gamepad stick and triggers). Click, tap, A or Enter sets the waypoint (snapping to a place); clicking it again clears it.
  - API: `isDiscovered`, `discover`, `addMarker(id, { x, z, label, kind, color })`, `removeMarker`, `open`.
- **ui/Satchel.js** (I):
  - Eight tabs: provisions, tonics, ammunition, horse, pelts and meat, valuables, clothing, documents.
  - An item grid with counts against the carry limit, and a detail page (what it does, carried/limit, sell price, Eat / Drink / Give to your horse).
  - The cores, and Make camp here.
  - Carry limits:
    - food 10, tonics 8, horse items 10, raw meat 12 and pelts 12 of each item
    - revolver and repeater rounds 96, shells 40, arrows 36, rifle rounds 30
    - one of each piece of clothing and each document
  - `inventory.limit` caps every add (the new `item:rejected` event reports the rest), and shops refuse sales that won't fit.
- **ui/Journal.js** (J):
  - **Story**: Eli's own entries, starting with his homecoming and growing with ranch work and recruits.
  - **Missions**: in hand, finished and failed, with step checklists (Part 15 fills it through `hud.journal.addEntry` / `updateEntry`); June's errand also shows here.
  - **Ranch**: works done and to come, income, who lives there.
  - **Stats**: miles walked and ridden, days, men killed (headshots), animals, pelts, money earned and spent, deaths, and an SVG honor graph over the five tier bands. Honor is sampled on every change and every 6 in-game hours.
- **ui/Menus.js** ('menus'): the final 'title', 'pause', 'saveload' and 'settings' screens under Part 0's names, plus 'credits', 'confirm', 'touchlayout' and a death overlay.
  - **Title**: Continue, New game (with a confirmation if saves exist), Load, Settings, Credits.
  - **Pause**: place, day and time, money, honor tier, objective, ranch progress and waypoint; Resume, Map, Journal, Satchel, Save, Load, Settings, Quit (confirmed).
  - **Save/load slots**: location, timestamp, playtime, day and money; overwrite and delete are confirmed.
  - **Settings pages**:
    - Graphics: the preset plus shadows, shadow detail, view distance, grass distance, effects and sharpest resolution as overrides.
    - Controls: sensitivity, invert, hold-or-toggle aim and crouch, target snap, kill cam, every key.
    - Gamepad: remap all 16 buttons.
    - Audio: every bus.
    - Accessibility: subtitles, subtitle size and backdrop, interface size, colour-blind markers, reduced motion, camera shake, aim assist, minimap, HUD fading.
    - Touch: sensitivity, button size and opacity, left-handed, vibration, the layout editor and presets.
  - **Touch layout editor**: drag any button, then set its size and opacity. Save, Reset or Cancel; presets Default, Left-handed (mirrored, with the stick on the right) and Compact.
  - **Death**: "Dead" in red display type over the fade, what the undertaker took, and Load the last save.
- **core/UI.js** (same API):
  - Screens can pause the game, close with their own key (M, I, J), turn pages (LB/RB, Q/E, PageUp/PageDown), run their own `update`, and opt out of navigation.
  - Arrow keys and the gamepad D-pad or stick move focus spatially, with repeat. A or Enter activates; B or Esc goes back.
  - Closing fades out over 140 ms.
- **Other core changes**:
  - Input: aim hold-or-toggle, gamepad remapping (`padbinds`, `padLabel`), the touch layout (`applyTouchLayout`, left-handed stick zone), a frame counter, and an exported `TOUCH_BUTTONS`/`DEFAULT_PAD`.
  - Settings: the new defaults.
  - Game: `_qualityFor` applies graphics overrides.
  - Save: slot meta (money, day, hour, honor), and the location fixed to the zone's name (zoneAt returns a record since Part 9).
  - Inventory: `limit`/`space`.
  - CameraRig: reduced motion.
  - Foley: a map paper sound.
- **style.css**: the Part 14 kit (HUD, books, map, menus, death, editor).
  - The interface scales itself by screen: ×0.86 on short landscape phones, ×1.45 at 2200 px wide, ×1.9 at 3000 px.
  - On touch screens the cluster moves to the top-left (the stick owns the bottom-left) and subtitles lift above the buttons.
- **tests/test-ui.html**: mock sliders for every bar and core, riding, aiming and Focus, weapon and rounds, money and honor, wanted 0/1/3, objective, notice, prompt, subtitle and pulses, waypoints, discover-all, a mission marker, every screen including death, interface size, colour-blind and touch layout.

**Tests:**
- **Node**:
  - The road graph is one connected network.
  - Start → ranch follows the roads (every point within 40 m of one) and is under 1.6× the straight line; ranch → Saltmesa goes through Copperbell; short trips go straight.
  - Carry limits clamp and report the rest.
  - The new settings exist, and graphics overrides sit on top of the preset.
  - `npm test` 55 pass (3 new).
- **Headless main game**:
  - The title has Continue, New game, Load, Settings and Credits.
  - The map bakes; the GPS start → ranch route is on the roads (1.49 km, 301 nodes).
  - Satchel, journal and map pause the game and return it to playing.
  - Credits doesn't pause; pause, then six settings pages, save slots, the touch editor and resume all return to playing with an empty stack.
  - I and M open and close their screens.
  - Copperbell is discovered on arrival. Beans cap at 10. The slot meta saves with "Copperbell". No page errors.
- **Screenshots**: HUD at 1280×720, a 740×360 phone and 3840×2160 4K; the map, zoomed and at phone size; satchel, journal stats, pause and settings.
- **User's machine** (Browser pane, index.html, High quality): the title has the new menu; a new game shows the minimap with a GPS route and the rings; the 2048 px map baked in the background in 3.8 s; map, satchel and journal pause and return to playing; no system errors.

## Part 15: missions, story and encounters (16 Nov 2026)

**Built:**
- **missions/MissionSystem.js** ('missions'): `register`, `start`, `active`, `complete`, `fail`, `available`, plus `abandon` and `canStart`.
  - Missions are data: `{ id, title, kind: main|side|job|bounty|stranger|encounter, giver, requires(flags, game), steps, rewards, music, story, summary, onComplete }`.
  - **Givers**: missions you can start show a star on the map and an E prompt where they start (Mae, a person in town, a place). The story missions announce themselves.
  - **Cards**: a letterboxed title card opens and closes each mission (chapter, title, rewards); failing shows a red card.
  - **Flags** carry branches across missions and saves.
  - **Failing or dying** inside a mission fades out, clears its stage and restarts at the last checkpoint. Outside a mission you wake at the last camp, the ranch or the last town you passed through.
  - Saves keep the done missions, flags, the running mission and its checkpoint.
  - A new game starts mission 1 automatically.
- **missions/MissionRunner.js** runs the steps.
  - Step types: goto, ride, talk (expected results, re-offered if you walk off mid-choice), dialogue, kill (surrender counts), survive, wait, defend, escort (wagon or person), follow, chase, hogtie, collect, deliver, stealth (or a branch when spotted), duel, cutscene, custom.
  - Every step can define setup (it re-stages checkpoints), onStart/onEnd, fail(ctx) checks each frame, during(ctx) scripting, and next (an id, 'complete' or a function, for branches).
  - Waypoints and map markers follow the step. The journal gets each step.
- **missions/Stage.js**: everything a mission puts in the world, cleared in one call. Contents:
  - people with mission ids
  - gangs and tags; `attack()` turns a tag on Eli
  - horses, wagons, fires (flames, embers, smoke, flickering light, crackle), cabins from the town kit, pickups, interactions, timers
  - named places: `start`, `ranch`, `ranchYard`, `copperbell`, Copperbell's buildings, `office`, every WORLD location, `road:<id>:<t>`, `flat:<x>,<z>`
  - road paths, spoken lines in turn, and teleporting Eli with his horse
- **missions/Wagon.js**: wagons and the payroll coach.
  - Two real horses pull a timber box on turning wheels along road points, with a driver on the box, an optional strongbox, and a moving collider.
  - The wagon stops when the team falls or the driver dies or bolts.
- **missions/Cutscene.js**: `play(shots, { ctx, skippable })`.
  - Shot fields: `from`/`to` and `look`/`lookTo` in world coordinates or relative to a person (their own frame), eased; spoken lines on cue (Eli's or an NPC's voice); `stage()` hooks; fade in or out; shake.
  - The state is 'cutscene' while it plays: the HUD hides everything but subtitles, and Esc, Space, Enter, E, A, B or the Skip button skips. A skip still runs the remaining staging.
- **missions/Duel.js**: the noon duel (missions 5 and 7, plus a drunk's challenge on the road).
  - The camera circles, then goes over Eli's shoulder; Juniper steps off the line.
  - A bell rings after 2.4–5.5 s. Drawing early loses the duel and costs 2 honor.
  - After the bell, draw (fire, aim, E, A or tap), and time slows to 0.35. A reticle sways around his chest and you fire inside the ring before his draw clock runs out. Opponent skill sets the clock: Ransome 0.72, Vane harder, the drunk easy. Focus level 2 steadies the sway.
  - `cancel()` for skipped steps.
- **missions/Sets.js**: permanent story sets.
  - Judge Crane's two-storey white house with a balcony inside the estate fence, and the brick deed vault beside it.
  - The Cinder Boys' camp: four tents round a fire ring, a woodpile, crates and barrels.
- **The story (missions/missions/main.js, finale.js, dialogues.js)**: all seven missions, each with a set piece and a ✦ choice where the Bible has one.
  1. **Homecoming**: dawn on the Fort Granger road (opening cutscene). The tutorial teaches riding, dismounting, Mae's introduction, whistling, making camp and sleeping.
  2. **Paper and Lead**: the deed book at the courthouse, Sheriff Pruitt, the general store, greeting. ✦ Help, pay off or ignore Tom Reese and the land agent. Then the Brass Rail and a fistfight with Dutch Keller.
  3. **Blackstone Weather**: the Talbot homestead on fire; drive off the riders. ✦ Spare or execute their surrendering leader.
  4. **The Payroll Road**: ✦ rob the payroll coach ($600, −honor) or escort Marshal Okafor's evidence wagon. Both lead to Pike.
  5. **Saltmesa**: the trader, the canyon ambush in the narrows, Ransome's camp, and a noon duel. ✦ Spare Pike (testimony) or kill him (his ledger).
  6. **Greywind**: the snowy lumber camp at night. Sneak to the office, or go in loud; the safe, the deed, then a downhill chase.
  7. **Sundown**:
     - **Honest path (honor ≥ 20)**: hand the deed and testimony to Okafor, hold the courthouse against Crane's men, duel Silas Vane, Crane arrested.
     - **Outlaw path**: storm the estate, burn the deed vault, duel Vane, ride away wanted.
  - **Epilogue** at the ranch at sundown: four shots whose lines reflect the ending, honor, the companions and the ranch level.
- **Side content (missions/missions/side.js, bounties/Bounties.js)**:
  - **Recruitment**: Hollis ("An Old Gun": six bottles in twenty seconds), June ("The Wire": who cuts the telegraph line), Abel ("Horse Sense": rustlers took his stock).
  - **Six jobs**: quinine to Saltmesa, mail to Greywind, seed for the Talbots, the preacher's escort, the ore wagon, the Fort Granger stage. They pay within the Bible's $15–40.
  - **Horse breaking**: Abel's daily horse-breaking job from Part 13.
  - **Three stranger chains**: Old Pete's map → claim jumpers; the widow at the Hanging Oak → Gus Pell; the stolen church bell → Sunday bell.
  - **Bounties**: the sheriff's board posters (Loomis, Calloway, Whitmore, Hatcher, Voss) become jobs. Each has a hideout camp with a few hard men. Report the target dead for the dead reward, or hogtie him and bring him to the sheriff's office for the alive reward. Ransome's poster stays for the story.
- **missions/Encounters.js** ('encounters'): `trigger(id?)`, `active`.
  - One every 2–4 minutes in the saddle, picked from the regional pool, never the same type twice running, each with a 10-minute cooldown.
  - Never in a town or outpost, during a mission, or while wanted; daytime-only types wait for day.
  - Staged 60–90 m ahead, on the road when you're on one. An encounter ends when its steps do or when you ride 220 m on.
- **The twelve encounters (missions/encounters/index.js)**: snakebite, broken wheel, ambush, robbery in progress, the prisoner, a drunk's challenge (a duel), lost traveler, wolves on a rider, poacher, runaway horse, funeral procession, travelling preacher. They carry the Bible's honor values (help a stranger +5, rob −5…).
- **Other changes**:
  - UI: the HUD shows only subtitles in cutscenes.
  - NPCSystem: `addHostility(a, b)` (factions ally, outlaw).
  - Foley: a duel bell.
  - Styles for mission cards, the skip button and the duel.

**Fixed while testing:**
- A mission's title card could start the next mission's runner if the mission was abandoned or replaced during the card.
- Three checkpoints (Saltmesa noon, Hollis's bottles, Old Pete's search) lost people spawned by earlier steps. `restage()` brings them back.

**Tests:**
- **Node**:
  - All 40 missions and encounters have known step types, unique ids, real `next` targets, and registered, valid dialogue trees. There are twelve encounters.
  - The story unlocks in order: Sundown waits for Greywind, and the epilogue follows either ending.
  - Story rewards stay within $25–150 (payroll $600).
  - `npm test` 57 pass (2 new).
- **Headless main game**:
  - New game autostarts Homecoming with its card and the dawn cutscene.
  - Every mission (8 story, 3 recruitment, 6 jobs, 6 stranger, 5 bounties) runs from start to DONE by skipping steps, with no errors. The outlaw ending finishes too.
  - The honest path (honor 30, Pike spared) finishes: branch → hand-over → courthouse siege → Vane duel → arrest; the epilogue reads `ending=honest`.
  - Death in Paper and Lead at the saloon restarts at the saloon checkpoint.
  - Every checkpoint of every mission re-stages the people its later steps need.
  - All 12 encounters start and stage their people.
  - The Saltmesa duel was played for real: the bell, the draw, the aim inside the ring; Ransome falls and the mission moves on to Pike.
- **Screenshots**: the noon duel (circle and aim), the estate house and vault, the hideout camp.
- **tests/test-missions.html**:
  - Pick any mission and start it with or without its card; go to any step; skip, complete, fail or abandon; kill the enemies; die to test checkpoints.
  - Set the branch flags (Reese, the thug, payroll, Pike, loud Greywind) and honor; mark the story done up to any chapter.
  - Trigger any encounter or a random one, or let them come while riding.
  - Mount, noon, night, money, guns. The readout follows mission, step, checkpoint, stage, flags, available missions and encounters.
- **Cutscene camera**: it never goes below the ground (keeps 1.4 m above the terrain); the dawn opening was framing from inside a hill near the map edge.
- **User's machine** (Browser pane, index.html): a new game shows the Homecoming card, then the dawn cutscene (letterboxed, with Skip) over Eli riding the Fort Granger road; 40 missions and the story sets are loaded; no system errors.

## Part 16a: photo mode (16 Nov 2026)

The first piece of Part 16, done ahead of the rest on request (then the texture and model pass, tests, approval, and the app last).

**Built:**
- **ui/PhotoMode.js** ('photo', order 80): `open`, `close`, `active`, `setFilter`, `capture({ border, caption, size, save })`, `take`, `last`. K opens it (new `photo` action, rebindable) and so does a Photo mode button in the pause menu. Esc, B, K or Close leave it and put everything back: time scale, PostFX values and grade, depth of field, the time of day, Eli's visibility, the camera and its FOV.
  - **Free camera**: starts where the game camera was. 40 m leash round Eli, 30 m ceiling, never under the ground (0.4 m), slides along walls instead of passing through them.
    - Keyboard: WASD move, drag to look, Space / Ctrl up and down, Shift faster, wheel zoom, Q / E tilt.
    - Gamepad: sticks, LB / RB, LT / RT zoom, A take, Y panel, D-pad filter, freeze and hide Eli.
    - Touch: left side is a floating stick, right side looks, pinch zooms, ▲ ▼ to rise and sink, ◉ to take.
  - **Filters**: Natural, Warm, Cold, Noir, Sepia and the new Tintype. Each sets its own exposure, contrast, saturation, vignette and grain, and sliders adjust all five on top. Grade changes are instant here, not blended.
  - **Depth of field** (High preset): on/off, focus distance (log slider, 0.5–120 m), depth. Tap the scene to focus on what's under your finger: physics, terrain and visible people and animals are measured along the view axis.
  - **World**: freeze time (on each visit), a time-of-day slider (restored when you leave), hide Eli (off each visit), a rule-of-thirds grid. Eli can't be hurt while photo mode is open. Motion blur is off.
  - **Taking a photo** renders one clean frame (no HUD, no panel), at screen size or Large (2×, up to 4096 px wide). Optionally it's mounted on parchment: blotches, darkened edges, fibres, a shadowed print with an inked keyline, a deckled edge, and a Rye caption ("Ashwater County, 1899" or your own). Then a box-camera shutter, a warm flash, and a thumbnail that drops in the corner. Saves as a PNG download, or the share sheet on phones that can share files.
  - A collapsible parchment panel (H / Y / ›); phone-landscape layout.
  - If a mission cutscene takes the camera while photo mode is open, photo mode steps aside.
- **Changes elsewhere** (all additions):
  - CameraRig: an override can set `ownsFov` to keep the FOV it sets (the cutscene and duel cameras now use it too; before, the rig pulled their FOV back toward the base value each frame).
  - PostFX: `GRADES.tintype`.
  - Settings / Input: the `photo` keybind (K) and label.
  - Menus: the pause-menu button.
  - SFX: `camera_shutter`.
  - style.css: the photo-mode section.

**Tests:**
- **Node**: every filter maps to a PostFX grade with all its values; Tintype has every grade key; K is bound and labelled; the module is in the manifest. `npm test` 58 pass. The Three.js test stub gained Matrix4.
- **Headless**:
  - K opens it (state cutscene, time scale 0, camera override set).
  - W moves the camera about 5 m. The leash holds at 40 m, and the camera stays 0.4 m above the ground when pushed under it.
  - Pressing pause leaves photo mode and every saved value comes back exactly. The pause-menu button opens it, and K closes it.
  - Each filter screenshotted (Tintype is distinct from Noir). The parchment-mounted capture is checked, along with the phone-landscape panel and the collapsed panel.
- **tests/test-photo.html**:
  - Open photo mode; a self-check changes every option, captures a bordered photo, leaves and compares the restored state (PASS headless and on the user's machine).
  - Dawn / noon / dusk / night, rain, Copperbell, mount, and the High preset.
- **User's machine** (Browser pane, High): self-check PASS, 1355×1616 bordered photo. At dusk with depth of field, tapping Eli focused at 4.5 m: Eli sharp, the hillside soft. Sepia on parchment came out clean with no panel in the shot. Leaving returned the game to playing at time scale 1.
- Fixed while testing: Hide Eli and Unfreeze carried over from one visit to the next; they now reset on each visit.

## Part 16b: high-resolution textures and models (16 Nov 2026)

**Built:**
- **render/TextureDetail.js** (new): one switch for texture sharpness. Tier Low / Medium / High comes from Settings › Graphics › Texture detail (`gfx.textures`, Auto by default). Auto follows the quality preset, except on phones and tablets, which stay Low. Low is exactly what Parts 1–15 shipped. The tier is fixed when the game loads (Game.initCore and applyQuality call `configureTextureDetail`).
  - `paintTile(draw, R, metres, opts)`: painters still draw in their 256-px space on a scaled canvas, so lines and shapes come out sharp at 512 / 1024 instead of stretched.
    - On Medium and High it adds a full-resolution colour grain and a **normal map** taken from the paint itself (dark = deep: mortar, board gaps, cracks, bark furrows; computed before the grain so it doesn't read as sandpaper).
    - It also adds a **roughness map** (crevices duller, raised and worn parts smoother).
    - Sizes: Medium 512 px tiles (small materials 256), normals 256 (128), roughness 128. High: 1024 (512), 512 (256), 256. Anisotropic filtering 4 / 8 / 16.
  - `sizeFor`, `anisotropy`, `lodBias`, `segScale`, and `DETAIL` (tier, the model side `mesh`, stats).
- **Props kit and town kit** (Kit.js, Buildings.js): all 33 tiling materials go through `paintTile`. Siding has softer relief; hay, iron, rope, burnt boards and the small town materials use the small sizes. `mapsOf(tex)` gives a material its map plus relief maps.
  - The kit is now **shared per seed and tier**: Props and the towns each painted the same twelve textures before. Each caller gets a handle, and the textures are freed with the last one.
- **Atlases** by tier (Low / Medium / High):
  - people 512 / 1024 / 2048
  - horses 512 / 1024 / 2048
  - guns 256 / 512 / 1024
  - plants 1024 / 1024 / 2048
  - Before: 1024 / 512 / 512 on the High preset and half that elsewhere.
  - Past 1024 px, the people, horse and gun atlases paint in 1024-px space scaled up. The normal map stays at 1024 (nothing finer was painted), the roughness/metal map goes at half size, and a fine multiply grain adds full-resolution detail.
  - The vegetation atlas paints its 1024-px layout scaled to 2048.
- **Terrain**: the close-up detail normal map is 256 / 512 / 1024 with extra fine octaves.
- **Models on the High preset (desktop)**:
  - `LOD_HIGH` and `LOD_HERO_HIGH` for people. Nearest LOD: ring 13 → 16, torso 16 → 20, head 16×24 → 20×28, hat 22 → 26. Eli goes to 20 / 28 / 28×38 / 36.
  - `HLOD_HIGH` for horses: ring 20 → 28, body 26 → 34, legs 12 → 16, head 18 → 24, 4 smoothing subdivisions.
  - The LOD distances stretch ×1.35, and kit cylinders and tubes get 1.5× the sides.
- **Settings**: a Texture detail row on the Graphics page ("takes effect on the next load").

**Changed from the plan:**
- The 2048-px terrain re-bake was dropped. The ground's 11 layers live in two texture arrays: at 1024 px they already take about 120 MB, and at 2048 px they would take about 490 MB, too much for a browser game. Instead, the close-up ground detail went to 1024 px.
- The code-painted terrain fallback stays at 256 px (it only shows if `assets/terrain` is missing).
- Texture memory on High came out above the planned +150 MB (see below).

**Measured:**
- Paint time for the 33 building and prop materials: Low 47 ms, Medium 0.46 s, High 1.0 s on the user's machine (2.0 s and 3.8 s in software rendering).
- Their memory: 11 / 36.5 / 146 MB.
- All textures reachable from the scene, headless: desktop Low 42 MB, Medium 96 MB, High 297 MB. With the atlas trims the user's machine measured 265 MB on High (the old High was about 70 MB, so +195 MB).
- Medium costs about +54 MB.

**Tests:**
- **Node** (60 pass):
  - Auto follows the preset; phones stay Low; an explicit choice wins.
  - Every size table grows with the tier and keeps the Bible caps (phones ≤ 512, tiles ≤ 1024, atlases ≤ 2048).
  - The High LODs are at least as dense as LOD0 and have the same keys.
- **tests/test-textures.html**: every material on a lit block at each tier, with close-ups. Stone, brick, adobe, planks and shingles now show raised blocks, recessed mortar, board gaps and pits in grazing light. Low is unchanged.
- **Headless full game at all three tiers**: loads with no errors. At High, Eli and Juniper close up render with the denser LODs and 2048 atlases with no artifacts. Eli's face at 1024 vs 2048 looks about the same at normal distances; 2048 only shows in full-screen close-ups.
- **User's machine** (Browser pane, High): tier high, model detail high, 33 tiles in 1.1 s, 265 MB of scene textures, 0.6–0.9 M triangles in view.

## Part 16c: full test round (16 Nov 2026)

Every part re-tested after photo mode and the texture and model pass. Nothing broke; no code changes were needed.
- **Node**: `npm test` 60 pass; all 193 files pass the syntax check.
- **All 19 test pages** load headless (core, terrain, sky, world, characters, horse, combat, AI, social, town, hunting, audio, music, ranch, UI, missions, photo, textures, VFX) with no errors and "missing: none", in 16–28 s each.
- **Full game, desktop**:
  - New game opens Homecoming (card, then the dawn cutscene).
  - Riding with spur taps reaches 12.5 m/s.
  - Shooting: the revolver fires 2 shots, then reloads.
  - Copperbell general store sells ammo for $1.50.
  - Hunting: a spawned deer killed and skinned for a pelt.
  - Camp made and packed.
  - Death respawns Eli at full health.
  - Low / Medium / High switch live at 177k / 325k / 775k triangles.
  - Save to slot 3, reload the page, load: money and place come back exactly.
  - No console errors.
- **Missions**: all 28 missions (8 story, 3 recruitment, 6 jobs, 6 stranger, 5 bounties) run from start to DONE, and all 12 road encounters start.
- **Phone** (Android Chrome, 844×390, touch): auto picks Low quality, Low textures and normal models. The touch layout shows Fire, Jump, Crouch, Aim, Reload, Spur, Guns, Map, Bag, Cam, Horse and Pause. No errors.
- **The user's machine** (Browser pane, High): photo-mode self-check PASS, textures page, and the game at High with 265 MB of textures.

## Part 17: Android app for Google Play (28 Nov 2026)

**Built:**
- **android/**: an Android Studio project, plain Java, no frameworks.
  - App: `com.theaamirsheikh.sundowntrail`, version 1.0.0 (code 1). minSdk 26, target and compile SDK 36 (Play's requirement since 31 Aug 2026).
  - Tooling: AGP 8.13.2, Gradle 8.13 (wrapper included), androidx.webkit 1.12.1.
  - **MainActivity** runs the game in a full-screen WebView. WebViewAssetLoader serves the bundled files at `https://appassets.androidplatform.net/assets/game/`, so ES modules, WebGL, Web Audio and localStorage saves work as in a browser.
  - No permissions at all, including no internet.
  - Immersive full screen, landscape, screen kept on.
  - The back gesture (predictive back on Android 13+, onBackPressed below that) calls `window.sundownBack`. Leaving the app calls `window.sundownPause` (save and pause); returning calls `window.sundownResume`.
  - Outside links open in the browser.
  - The `copyGame` task copies `index.html`, `style.css`, `src/`, `assets/` and `vendor/` into the app on every build, and points index.html at the bundled three.js and font.
  - Adaptive icon (sunset, mesas, a cowboy hat) at all densities, with a monochrome layer for themed icons, plus legacy square and round icons.
- **vendor/**: three.js r160 (`three.module.js` plus `addons/utils/BufferGeometryUtils.js`) and the Rye font (OFL). The website keeps using the CDN; the app uses these.
- **Game.js** `_appHooks()` (Added in Part 17):
  - `sundownBack()`: the pause menu, then closing screens; returns false on the bare title screen so the app goes to the background.
  - `sundownPause()`: autosave and pause.
  - `sundownResume()`: sound back on.
- **privacy.html**: the game's privacy policy (nothing collected; saves stay on the device). It goes live at theaamirsheikh.com/sundown-trail/privacy.html.
- **store/**: `listing.md` (name, short and full description, category, tags, App content answers, data safety "no data collected", a content-rating guide), `icon-512.png`, `feature-1024x500.png`, and six 1920×1080 screenshots.
- **android/ANDROID_RELEASE.md**: the step-by-step guide.
  - Install Android Studio; test on a phone.
  - Make the upload key and build the signed `.aab`.
  - Create the Play developer account (US$25 plus ID check) and the app.
  - Run the closed test (12 testers for 14 days, required for personal accounts created after 13 Nov 2023), apply for production, publish.
  - How to ship updates.

**Tests:**
- Offline build, headless as an Android Chrome phone (915×412, touch):
  - Loads in 7 s; **zero requests leave the app**; the Rye font loads.
  - `sundownBack()` returns false on the title screen, opens the pause menu in game, and closes it again.
  - `sundownPause()` saves and pauses.
  - Low quality picked automatically; no errors.
- The rider renders on Juniper at High.
- Not compiled here: Google's Android downloads (dl.google.com, Maven) are blocked in the cloud workspace, so the first compile happens in Android Studio on the PC (step 2 of the guide).

## Part 17b: content pass (28 Nov 2026)

More things to buy, find and hunt down. All of it is data, plus one small feature (searching bodies) that the Bible's honor table already expected.
- **Items** (data/items.js): 25 new.
  - Food: cornbread, canned peaches, sardines, oatmeal, salt pork, chocolate bar.
  - Tonics: snake oil (a bit of everything), chewing tobacco (Focus), potent health tonic (full heal, doctor only).
  - Horse care: sugar cubes (bond), horse ointment (health), horse stimulant (full stamina).
  - Valuables ($5–40, inside the Bible's $5–80): tin harmonica, marked deck of cards, brass compass, ivory comb, gold tooth, silver cufflinks, silver hip flask, cameo brooch, turquoise bracelet, pearl earrings, gold pocket watch.
- **Shops**: Kettle & Sons has the full pantry plus snake oil and tobacco; Saltmesa a smaller pantry; Dr. Abernathy sells the potent tonic; both liveries and Abel sell the new horse care (Saltmesa Corral: sugar cubes); the saloon, cantina and camp cook each got one or two new dishes.
- **Searching bodies** (ai/Looting.js, data/loot.js): every dead NPC gets a "Search body" prompt (on foot only, and not while the lasso is busy). It rolls its faction's table (civilian, law, outlaw, Cinder, Blackstone; bounty hunters use outlaw) into the wallet and satchel and shows what was found. Searching an innocent costs −0.5 honor (`lootCivilian`). The prompt goes when searched or when the corpse despawns. Mission NPCs can opt out with `def.noLoot`.
- **Rumors**: 8 new, three of them pointing at the new bounties.
- **Bounties**: three new posters, each a full bounty job with its own hideout (`hideout` on the WANTED entry, read by Bounties.js):
  - Silas Crowe, poisoned whiskey, $65 alive / $30 dead, camp in the Greywind foothills (560, −540).
  - Nell Pruitt, church robbery, $80 / $40, Blackstone Hills (840, 330).
  - "Deacon" Amos Marsh, gunrunning, $100 / $50, south of the river near Saltmesa (−80, 800).

**Tests:** Node 63 pass (3 new: item and loot table validity, the search prompt and honor rule, shop stock and the new bounties); all 195 files pass the syntax check. Not yet tested in a browser.

## Part 18: steam and a busier world (28 Nov 2026)

No performance limits this time: everything scales with the quality preset (Low for phones, High for 8 GB devices and PCs).

**18a: the railroad** (world/Railroad.js; WORLD.railways, WORLD.stations; terrain carving)
- The Ashwater & Southern, standard gauge, carved into the terrain like the roads but with a 2 % grade, its own bed width and shoulders. The bed is painted as ballast, and rail cells report `rail` instead of `onRoad` from `getRoadInfo`.
- Lines:
  - The main line runs from beyond the south edge to Ironhorn Junction and Copperbell Depot.
  - Balloon loops past Copperbell Depot and out on the Saltmesa salt flat let trains turn without a turntable.
  - The Saltmesa branch leaves the main line just south of the junction, crosses the river on a 32 m timber trestle and stops at Saltmesa Halt.
  - Where lines meet, the later one takes the earlier one's height, so switches meet flush.
- Track: a gravel ballast shoulder, one instanced mesh of ties (3,628), steel rails swept along every line, mileposts, and buffer stops where a line really ends.
- Three stations, each with:
  - a stone-faced plank platform
  - a board-and-batten depot with a telegrapher's bay, a canopy over the platform and name boards
  - benches, baggage carts and milk cans, platform lamps
  - a water tower with a swinging spout, a semaphore signal and freight crates
- The map and minimap draw the railroad as a line with cross ties.

**18b: steam trains** (transport/Trains.js, RollingStock.js, Track.js, Ride.js; audio/synth/Machines.js)
- Rolling stock, built in code:
  - a 4-4-0 "American": diamond stack, brass domes and bell, headlamp, cowcatcher, wooden cab, rods that move with the drivers
  - its tender, an open-platform coach with seats inside, a baggage and mail car
  - boxcars, flatcars carrying logs and rails, Copper Gulch ore cars, a caboose with a cupola
- Every car rides its two trucks along the line, so cars bend round curves and pitch on grades. Wheels are drawn instanced, one mesh per wheel size per train.
- Two services:
  - **Saltmesa Mixed** (No. 60 "Grey Wolf", baggage car and two coaches): runs a 2.5 km circuit (Saltmesa Halt, Ironhorn northbound, Copperbell Depot, Ironhorn southbound).
  - **Fort Granger Freight** (No. 25 "Echo", ten cars): comes in from beyond the south edge, takes water at Ironhorn, turns on the Copperbell loop and leaves.
- The main line north of the junction is one signal block. A train holds 45 m short of the junction until the block is free.
- Trains accelerate and brake to platform stops, slow for curves (√(a·R)), and chuff and puff smoke four times per driver turn. The cylinder cocks hiss when starting. They ring the bell in stations and whistle on departure and at Eli on the track. Rail joints clack, the rolling roar and the idling air pump are positional loops, and the headlamp glows at night.
- Riding:
  - At a stop, E at a coach door buys a $1 ticket and seats Eli.
  - The camera rides along. Get off at any stop.
  - The 'vehicle' player state and Ride.js handle every vehicle the same way.
- Standing on the track in front of a moving train is deadly. Cars near Eli are solid.
- Sounds are synthesized like the rest: chuff, three-chime whistle, bell, hiss, idle, rail clack, rolling.

**18c: road traffic** (transport/Traffic.js, Routes.js, Wagons.js)
- Seven round trips on the road graph, on the right-hand lane, with a teardrop U-turn at each end:
  - two Overland stages (Fort Granger ↔ Copperbell ↔ Saltmesa; Ironhorn ↔ Copperbell ↔ Blackstone Estate)
  - the Greywind lumber wagon, the Copper Gulch ore wagon, an emigrant wagon
  - the McCall hay wagon and the Voss supply wagon
- How many run: Low 2, Medium 4, High 7.
- Models:
  - a Concord stagecoach on leather thoroughbraces (sways), with a driver and a shotgun guard
  - covered, lumber, ore and farm wagons with turning and steering wheels
- Teams: real horses (draft or quarter) walk the road ahead of each wagon. They wear harness instead of a saddle (`harness: true` in resolveHorse), with collars on the neck bone. Their gaits come from their own motion.
- Wagons stop at each place, follow one another, wait for Eli if he stands in the road (the driver hollers) and hurt him if they run him down.
- Eli can ride inside a stage ($2) and get out at any stop.

**18d: machines you use** (transport/Vehicles.js)
- **Traction engine No. 7** in the Ironhorn yard:
  - E climbs on; W/S work the regulator (3.6 m/s ahead, 1.4 astern); A/D steer (bicycle model); H whistles; E steps down when stopped.
  - It tilts with the ground under its four wheels, stops at deep water and buildings, knocks people aside, and chuffs with the flywheel.
  - It stays where you leave it (saved).
- **Mirror Lake Belle**, a stern-wheel paddle steamer:
  - She tours a 54 m circle on Mirror Lake from a new landing on the north shore (dock, bollards, ticket booth, lamp).
  - Board for 50¢, sit or stand on deck, step ashore when she ties up.
  - The wheel turns and splashes, twin stacks smoke, a deep whistle sounds at departure, and she bobs gently.

**18e: more of everything**
- **Ironhorn Junction** (town/NewPlaces.js), on Depot Street (a new road):
  - The Grey Wolf saloon: Kenji Mori says "irasshaimase".
  - Mehtab & Co. Mercantile: sells Assam tea, a new item.
  - The Railroad Hotel, the telegraph and land office with a bounty board.
  - Ironhorn Livery: sells a thoroughbred named Tezpur.
  - A smithy, a boarding house, homes, a section house, stock pens with a loading chute, stacked ties and rails, and a handcar.
  - Six new shops with keepers on schedules, plus seven new signs.
- **Copper Gulch Mine**:
  - a 13 m timber headframe with a sheave wheel and a hoist house
  - an adit in a spoil bank with a tramway and ore carts
  - an ore bin and chute, and the stamp mill with five stamps and a smoking stack
  - the assay office (buys valuables), a bunkhouse, a powder magazine, tailings heaps, a water tower and a tent
  - a new mine road from the estate
- **Three homesteads** (McCall, Ortega, Voss), each with:
  - a house, a barn, a windmill and well
  - two fenced fields (corn or wheat), haystacks, a chicken coop, woodpile, laundry line and outhouse
  - their own trail
- **People** (Spawner):
  - Budgets rise to Low 10, Medium 18, High 34.
  - New areas with schedules built from each place's spots: Ironhorn townsfolk, passengers at the depots, the track gang at the rails, miners working the adit, carts, mill and shaft, and farm families in their fields.
- **Nature:**
  - Trees, shrubs and rocks are denser by preset (Low ×1, Medium ×1.2, High ×1.45, caps to match).
  - Animal caps rise to 6 / 12 / 22.
  - A wolf pack comes down to the Copper Gulch tailings once a night.
- **Props** (world/Density.js, scaled Low 0.6×, High 1.6×):
  - the railroad's telegraph line
  - wayside camps, freight left for collection, broken-down wagons, cairns, desert skulls, haystacks
  - prospectors' claims with sluices along the river, graves with crosses and pickets, fenced pastures outside the towns
- **References for Aamir:** a wolf-named engine and saloon, Mehtab & Co., Assam tea from Calcutta, a horse named Tezpur, a Japanese-speaking bartender, and a professor's self-balancing "Echo" (the freight engine's name).
- New rumors (7) point at all of it.

**Tests:**
- **Node:** 66 pass (3 new):
  - rail beds flush, grades, joins, trestle, stations
  - the routes close, curve limits, stop order
  - every traffic round trip stays on the roads and out of the water
- **Syntax check:** all 207 files pass.
- **tests/test-transport.html self-check: PASS** at Low and High.
  - Both trains reach every stop, and the block is never shared.
  - Eli rides 190 m to Copperbell Depot, steps off onto the platform and pays $1.
  - The engine drives 17 m and stops.
  - The steamer goes round and ties up.
  - All 7 wagons reach stops.
  - 51 buildings in 9 places, 188 props, no errors.
- **All 20 test pages:** load headless with no errors and "missing: none".
- **Full game:**
  - Low, High and an Android phone layout (915×412, touch) all load with no errors.
  - At Ironhorn: Low 312 draw calls / 524k triangles; High 482 / 1.49 M triangles; JS heap 213 MB on Low and 369 MB on High.
- **Saves:** save and reload bring back the trains' positions and the engine where it was parked.

## Part 18g: Blender-baked materials and hair (28 Nov 2026)

Everything on the trains, the road vehicles and the town boards now wears textures baked in Blender (5.2, on the GPU) instead of flat colours or canvas paint. People and horses get hair rendered from real strands.

**The bake** (tools/blender/vehicle_materials.py)
- 15 procedural Cycles materials, each tiling seamlessly (noise on a 4D torus, the node kit from terrain_materials.py):
  - paints: gloss black (soot streaks, ash dust, boiler-water stains, oily patches, chips to primer and bare iron), coach green, red, the steamer's chalky white
  - metals: planished Russia iron (the blue-grey boiler jacket), brass (polished, scratched, tarnished, a little verdigris), machined steel, black wrought iron (mill scale, hammer dents, pitting, rust)
  - boards: natural weathered wood, sun-silvered grey boards, barn paint peeling to bare wood, boxcar siding in oxide red (grain, knots, checks, gaps, nails with rust runs)
  - panels: maroon and green coach panels with gold-leaf lining and moulding, the stagecoach's road-dusty yellow with mud spatter
- Colour, roughness, metalness and height go through an emission shader into float images. numpy turns the height into a normal map and a cavity term, and writes three 1024 px WebPs per material to assets/materials/: albedo, normal, ORM (cavity, roughness, metalness).
- Each texture covers a fixed number of metres (wood 1.2 m, barn 1.5 m, brass 0.5 m, coach panels 1.4 m), so planks, chips and lining keep their real size on any part.
- Hair: 4,700 strands (people) or 2,700 coarser ones (horse manes and tails), as Blender hair curves with clumps, waves and flyaways. Rendered top-down, orthographic, in nine wrapped copies so the swatch tiles. Two passes give assets/hair/: a luminance albedo (the game tints it) and the strands' real normals.
- Each material bakes in about 3 s and each hair swatch renders in about 2 s on the RTX 5060.

**In the game** (render/BakedMaps.js, data/bakedMaterials.js)
- Game.initModules preloads every set before any system builds, about 0.8 s. Sizes by texture tier: phones and Medium 512 px, High 1024 px.
- The props kit's wood, grey, barn and iron wear the baked sets, so every town, the ranch, the railroad and the wagons change at once.
- The rolling stock and road vehicles: black, Russia iron, red, green, white, brass and steel paint and metal, the coach and mail-car panels, the boxcar boards and the stage body. Wheels get UVs in metres so the paint and wood don't stretch.
- The people's and horses' texture atlases take the hair swatches in their hair cell: the strand albedo plus its own normal map.
- Every file is optional: a missing set leaves that material on its painted texture.

**Tests:**
- **Node:** 67 pass (1 new): every set and hair swatch is on disk as WebP, the game's metres match the Blender script's tile sizes, and the kit's painted fallbacks use the same metres.
- **tests/test-transport.html self-check: PASS** (4 new lines): 15 materials and 2 hair swatches loaded with no failures; the rolling stock and the town kit wear them; the people and horse atlases are built.
- **All 20 test pages:** load headless with no errors.


## Part 19: real people (28 Nov 2026)

The people of Ashwater County are now made in Blender: real bodies and faces from MakeHuman (the MPFB add-on and its CC0 assets), dressed in western clothes built on each body, baked into textures and exported for the game. They wear the game's 32-bone skeleton at their own proportions, so every clip, IK solve, attach point and hit box from Parts 4–18 still works. Their faces blink, talk and show expressions.

**The cast** (tools/blender/people.py, 17 people)
- Named: Eli (short beard, brown duster, flat hat), Mae Dorsey, Hollis Grant (white mutton chops, frock coat, stetson), June Whitfield, Abel Hutchins, Marshal Ruth Okafor (duster, tin star), Judge Crane (goatee, frock coat, bowler), Silas Vane (all black, mustache), Sheriff Pruitt (mustache, star), and Kiku Morimoto.
- Townsfolk models: cowboy, drifter, railroad worker, townsman, townswoman, ranch hand, seamstress. Every NPC that uses one gets its own clothes colours (from its look), face (MakeHuman face shapes mixed by seed: nose, jaw, cheeks, lips, brow, age, weight), height, hat on or off and beard on or off.
- Young, middle-aged and old men and women, with African, Asian and European skins and face shapes; ten hair styles, eight brows, three lash sets, eight eye colours; per-character face targets for the named people.
- Kiku Morimoto is an original anime-style character: toon skin, big eyes, solid toon hair (cap, pointed bangs, side locks, a high ponytail with a red ribbon), kimono top, hakama, obi and a sheathed reverse-blade sword. The game draws her with toon shading and an outline.

**How a person is built** (about 40 s each on the RTX 5060)
- An MPFB human with the game_engine rig, re-posed to the game's rest pose (arms and legs straight down) and baked.
- Clothes are cut from MakeHuman's tights and skirt helpers and fitted to the body: shirts, bodices (with a kimono V-neck option), trousers, stockings, boots, vests, coats and jackets, A-line skirts and coat tails on the coat bones, belts (a wide obi), bandanas with a hanging flap, a tin star, a cowboy hat sized to the head (cattleman, flat, bowler, stetson), the sword. Cloth spans the hollows of the body instead of following them; hair is pressed under hats; skin hidden by clothes is removed.
- Beards: stubble painted into the skin, plus up to four hair shells (short, full, mustache, goatee, chops) in a procedural beard cell of the hair atlas.
- Expressions: blink, mouthOpen, smile, sad, angry, surprise and pain, mixed from MakeHuman's expression units and carried over to the brows, lashes, beard and tongue.
- One packed atlas per person (face 2.4× larger), baked in Cycles: albedo, a normal map with cloth folds where the body bends (elbows, knees, waist, boot tops), hanging folds on skirts, weave, and skin pores; ORM with short-range contact shadows (softer on skin). Clothes are baked grey so the game can tint them. Normals are clamped so creases can't render as black specks.
- Three LODs (about 40–64k, 15–25k and 5–8k triangles). LOD0 is split into the face (the only part with morphs) and the body, which keeps morph data small.
- Output: assets/people/<id>.sdm (binary: positions, normals, UVs, weights on the game bones, tint slots, morphs), albedo/normal/ORM WebPs at 2048 px plus 1024 px copies, a shared 4096 px hair atlas (hair, brows, lashes, beard), and people.json. 69 MB in all.

**In the game** (src/characters/people/)
- SDM.js reads the files; RealPeople.js loads them while the characters system starts (about 1.2 s), picks who wears what (named people by NPC seed, everyone else by role and gender, by seed), and builds each person's materials: the cloth slots are tinted in the shader, beards can be hidden, hats folded away.
- HumanRig builds a real person's bones from the model's joints; HumanAnimator uses that person's leg lengths for foot IK, keeps seats and saddles at the old height, and drives the face: blinks, talking, and expressions chosen by itself (smile when talking or waving, angry when aiming or punching, pain when hit or sprinting hard, sad and surprised when cowering or tied, eyes closed asleep or dead). Human.setExpression(name, weight, seconds) holds one; dialogue nodes take a `face` (Mae and the strangers now show them).
- Textures by tier: 512 / 1024 / 1024 px (Eli 1024 / 2048 / 2048). LOD0 is used within 4 / 9 / 12 m. Settings › Graphics › Real people switches back to the drawn people.
- Kiku waits by the Ironhorn Junction depot. Her talk teaches arigatō, sayōnara, ganbatte and dō itashimashite (each with its reading and meaning) and tells stories with nods to Seven Samurai, Rurouni Kenshin, Trigun, Cowboy Bebop, Red Dead Redemption 2 and The Witcher. A rare white wolf now roams the high snow at night.
- src/data/references.js lists every nod (and Part 18's: Tezpur the horse, the Grey Wolf saloon and locomotive) with where it lives.

**Tests:**
- **Node:** 69 pass (2 new): every model in people.json parses, carries the game's 32 bones in order with a standing skeleton (right hand at +X), three LODs getting lighter, weights summing to one, slots and indices in range, a face part with all seven expressions (the blink really moves the lids) and the townsfolk's face shapes, and every texture and its 1024 px copy; the named seeds (eli, mae-dorsey, hollis-grant, june-whitfield, abel-hutchins, okafor, crane, vane, pruitt, kiku) reach their models; every role finds a model of the right gender and never a named one; two cowboys get different colours and faces, named people keep theirs. References: every nod points at a file, string or dialogue node that exists; Kiku's talk has no dead ends and only known faces; she spawns with it; the white wolf walks alone.
- **tests/test-people.html** (new): all 17 load in about 1.2 s with no failures; the cast and a crowd of townsfolk render with their LODs, faces and colours; smile, sad, angry and the rest show on the faces; Kiku draws toon-shaded with her outline.
- **tests/test-transport.html self-check: PASS.** Kiku is at the Ironhorn depot with her own model, among townsfolk wearing theirs.
- **All 21 test pages and the game:** load headless with no errors.

## Part 20: clothes and physics (28 Nov 2026)

Everyone in the territory now has a wardrobe, Eli can change, dye and groom, long hair and coat tails move like cloth and hair, and the dead fall as physics ragdolls.

**The wardrobe** (tools/blender/people.py, src/characters/people/RealPeople.js)
- Every vertex of a person belongs to a piece: the base clothes they always wear, then coats (one coat body with hip, knee and shin-length tails: jacket, frock and duster; a sheepskin is the jacket plus a fleece collar and cuffs), a vest, a bandana with its flap, a shawl and an apron for women in dresses, hair as it falls and hair pressed for a hat, and five beard styles (short, full, mustache, goatee, chops). The game draws only the pieces a person wears: index subsets of the same GPU buffers, cached per combination and freed when nobody wears it, so a change of clothes costs no new vertices and no extra draw calls.
- What each model has: Eli and the four townsmen have every coat, the vest, the bandana and every beard; the townswomen and Mae and June have the shawl and apron; the ranch hand (trousers) has the jacket, duster and sheepskin. The other named people keep their own outfits as pieces (Hollis's frock coat, Okafor's duster and star).
- Ambient occlusion is baked in passes so a piece never darkens what it covers: the shirt under a duster stays clean when the duster comes off.
- Hats are one shared model (assets/people/hats.sdm, one texture set): flat brim, cattleman, stetson, bowler, gambler, slouch, top hat and bonnet. Each person's file carries their hat seat (where the band sits and the head's size there); the game hangs the hat on the hat bone, scaled to the head, and swaps in the pressed hair under it.
- Stubble is no longer painted into the skin: the beard area is a mask in the ORM texture's blue channel, and the game shades it per person in their beard colour, from a clean shave to a few days' growth.
- NPCs dress from their look: the role tables already chose coats, vests, bandanas, shawls, aprons, hats and beards; now the real people wear them.

**Eli's clothes** (src/characters/Wardrobe.js, new system)
- The ranch wardrobe now lists every hat and coat he owns (his own flat-brim and duster, plus what he bought), the vest and the bandana on or off, and his beard.
- Pemberton Tailoring & Hats in Copperbell (new building, sign, interior with a cutting table, dress form, hats on stands and a long mirror) sells every hat and coat, and dyes any garment (coat, vest, shirt, trousers, bandana, hat, hat band) in sixteen colours for $1.50; Restore puts Eli's own colour back.
- Sal's Barber & Bathhouse (new building: two barber chairs, the mirror, a basin, a waiting bench, a tub behind a screen) shaves him clean or to stubble ($0.25), trims him to any of the five beard styles ($0.50), and has a bath.
- His stubble grows by the in-game day; a shaved face left alone a week grows a short beard. The sheepskin keeps the cold off (as before) and any coat helps a little. The Part 13 ranch save still loads.

**Physics** (src/characters/anim/)
- PhysRagdoll (new): deaths fall as a physics ragdoll. Eighteen particles at the joints, Verlet integration, the bones and a braced torso box as distance constraints, joint limits (knees bend back only, elbows forward only, neither folds shut, the head can't fold into the chest), the terrain under every particle with friction, and the floor the body stood on (porches, saloons). It starts from the pose on screen with the body's own speed plus the shot's push, comes to rest in a few seconds and freezes; each frame the particles are turned back into bone rotations, so the clothes, coat tails and hair follow the body down.
- Hair: two new bones (34 now) hang behind the head; long hair (ponytails, braids, long hair, Kiku's locks) is weighted to them in Blender and swings on HairSprings: it hangs with gravity in head space, lags when the body speeds up, swings out on a fast turn, bounces once and never swings into the neck.
- Coats and skirts: the hems whip (the lower segments are under-damped), the tails float up on each running stride (less effective gravity as the hips drop) and flutter in the wind.

**Tests:**
- **Node:** 73 pass (4 new). Wardrobe: every model in people.json has its pieces (every coat it claims has its body and tails, vest, bandana, shawl, apron, hair pressed for a hat, every beard it lists), a hat seat on its head, and its default coat; the shared hats parse with all eight styles in two LODs, sitting on their seat; Eli has every coat and beard; subsets are cached per mask, share the buffers and free themselves; wearOf falls back to a coat a model has, swaps the hair under a hat, and a shaved face has almost no stubble. Physics ragdoll: pushed back, sideways and forward on flat and sloping ground it comes to rest lying down above the ground, bones keep their length, knees never fold shut, no NaNs. Hair springs: hang back when the head bows, never swing into the neck, swing out on a turn. Eli's wardrobe: owned hats and coats, wearing and the Part 13 ranch look, dye and restore, two days of stubble, a beard after a week, the barber's trims, save and load; the tailor's stock exists. The skeleton test now expects 34 bones.
- **tests/test-people.html:** all 17 people and the hats load (1.4 s) with no failures; the cast dressed in frock coats and top hats, sheepskins and bowlers, shawls and aprons, and bare-headed in shirtsleeves; a crowd of townsfolk in their own coats, vests and hats; everyone dropped as ragdolls and lay on the ground.
- **The game:** Copperbell places the tailor and the barber (nothing skipped); Eli starts in his duster, vest, bandana and flat hat with a short beard and stubble.
- **All 22 pages (the game and 21 test pages):** load headless with no errors.

## Part 21: buildings (28 Nov 2026)

Every building in the territory opens now, each furnished with something to do inside; Copperbell and Ironhorn gain seven new buildings; walls, roofs and floors are Blender-baked; and the map stamps every building once you zoom in on a town.

**Every building opens** (src/town/Buildings.js, Interiors.js, TownSystem.js, NewPlaces.js)
- Copperbell's post office, butcher, bank, doctor's, the six homes, the church and the courthouse now have doors and rooms (joining the saloon, store, gunsmith, sheriff, hotel, tailor and barber); the butcher and the doctor serve across their counters inside instead of on the porch. The courthouse's stone walls are hollow and its great door is a real door; the church's nave and bell tower open. In Ironhorn the telegraph office, the boarding house, the four homes and the railroad section house open, and so do Saltmesa's homes and the homestead houses. Only the open-fronted stables, the smithies and the sawmills have no door: you walk straight in.
- Inside every room: floorboards, walls in wallpaper or whitewashed plaster (by kind of building) with a skirting board, a rug by the door, lanterns, and windows that show the daylight from inside (with their muntins and a sill) and go dark at night. After dark, lamplight fills the room while you're indoors, on every quality setting.
- New rooms: a home (bed, stove, table and chairs, drawers and shelves), the bank (tellers behind brass bars, the vault door, the customers' bench), the post office (counter, pigeonholes, the telegraph key, mail sacks), the doctor's (examination table, medicine cabinet, a screen), the church (pews either side of the aisle, the altar and its cross, the pulpit, a harmonium, the poor box) and the courthouse (the judge's bench under the flag, the witness stand, counsel tables, the gallery, and a jury box of twelve chairs, ready for Part 23).

**Things to do inside** (src/town/Activities.js, new system)
- Sit on chairs, pews and benches (move or jump to stand); search drawers and shelves once a day (taking from somebody's home where people can see is theft: honor and the law); lie down a while in a home's bed when nobody's about.
- Pray at the altar once a day (a little honor, full stamina) and leave a dollar in the poor box (honor).
- The Copperbell Bank: deposit and withdraw; deposits earn 1% a week, compounding.
- Wire home from the post or telegraph office (Mae, Hollis, Abel or June, 25 cents); the answer comes by next morning.
- Read the court docket on the courthouse wall (one case is a youth of the Flats on trial for murder, twelve men to decide).
- Buy the Copperbell Courier (5 cents): a front page made from what has happened (a price on Eli's head, the jobs he's seen through, the weather, the opera bill, beef prices).
- Watch tonight's show at the opera house (evenings from six, 50 cents, two hours pass): five acts in rotation, from a ventriloquist to an abridged Hamlet to a courtroom drama about one holdout juror.
- The undertaker's register lists everyone buried this season (the dead are logged as they fall). Help with the lesson at the schoolhouse once a day (honor). Sit for a portrait at the photographer's (photo mode opens in sepia).

**New buildings** (each with its sign, keeper, hours and interior)
- The Copperbell Courier (Amos Whitlock): the press, type cases, the editor's desk, bundles of papers.
- Copperbell Opera House (Mrs. Delacroix), two storeys: the stage with its curtain, footlights, rows of seats; coffee and chocolate at the door.
- E. Hollow, Undertaker (Ezekiel Hollow): coffins standing and on trestles, the counter, the register.
- The schoolhouse: rows of desks, the teacher's desk, the blackboard, the stove.
- Lumière Photographic Studio (Oscar Lind): a painted backdrop, the posing chair, the camera on its tripod, portraits hung between the windows.
- Copperbell Carriage Works (Lars Nyberg): a buggy on blocks, wheels on the wall, a lathe, paint pots; and the Ironhorn Engine Works (Hamish Doyle) in brick behind the telegraph office: a boiler on trestles, a wheel set, a steam hammer, a lathe and a chain hoist. Their workshops open in Part 22 (until then the keeper says the works are busy).
- Big lots now search the whole street (and the rows behind it) for room on the town's flat ground, so nothing is skipped in the real terrain: the engine works keeps clear of the section house.

**Building textures** (tools/blender/building_materials.py, src/render/BakedMaps.js)
- Ten new Blender-baked sets at 2048 px, on the Part 18g baker: clapboard siding (laps about 14 mm thick with a clear shadow line under each, white paint chalking and peeling to grey wood, nails rusting down), cedar shingles, corrugated tin, painted trim, red brick, dressed sandstone, adobe plaster, damask wallpaper, lime plaster and oiled floorboards.
- One siding bake serves every paint: its albedo's alpha marks where the paint is, and the game tints only that part into white, blue, green, ochre, red or teal (bare wood stays wood). The props kit's adobe and stone use the new sets too.
- Sizes follow the texture setting (siding up to 2048 px on High, the rest 1024 px; 512 on Low and on phones). Each set covers the same metres as the painted tile it replaces, so every UV stays right (the teal paint was painted at a different size and now matches).

**The map** (src/ui/MapScreen.js, BuildingIcons.js)
- Zoomed in on a town you've been to, every building gets an inked stamp for what it is (a mug for the saloon, a star for the sheriff, a dollar for the bank, a coffin for the undertaker, a mask for the opera, a gear for the engine works...), and its name from its sign closer still (names that would overlap are left off). The legend switches to the building stamps while you're zoomed in, and clicking a stamp sets the waypoint at its door.

**Tests:**
- **Node:** 76 pass (3 new). Building materials: every set is on disk with the tile size its Blender recipe uses, the siding's albedo carries an alpha channel and the script marks it paint-masked, every town material wearing a set was painted at the same metres. Interiors: every lot you can enter in Copperbell and Ironhorn has a sign and shop that exist, is furnished, its things to do sit inside the room and answer with a prompt; homes, the bank, the post office, the church, the courthouse, the Courier, the opera house, the undertaker, the school and the photographer have their activities; the courthouse seats twelve jurors in twelve chairs; the bank compounds 1% a week; a wire is answered the next day; shows only in the evening; the lesson once a day; the Courier's front page; the register logs a death; save and load. Map stamps: every kind of building in the towns has a stamp and a name, names come from the signs. The node tests now load modules that use three.js addons (a stand-in for mergeGeometries), and a syntax error that only the browser would have caught was fixed.
- **tests/test-town.html:** all 60 buildings placed, nothing skipped; every material wears its baked set and the six paints are tinted; interiors of the opera house, courthouse, church, bank, Courier, school, undertaker, photographer, carriage works, engine works and a home checked by screenshot, day and night.
- **The game:** all 60 buildings placed in the real terrain (the engine works first fell off Ironhorn's pad; it now finds room behind the telegraph office); the map shows the stamps over Copperbell.

## Part 21b: the buildings remodelled in Blender (29 Nov 2026)

Part 21 changed what the buildings were painted with; their shapes were still boxes stacked in code (flat glass with box frames, square posts, slab cornices). Now every facade in the territory is assembled from a kit of parts modelled in Blender, the way the people were.

**The kit** (tools/blender/building_kit.py → assets/buildings/kit.sdk, 25 parts, 700 KB)
- Modelled with real profiles and depth: double-hung sash windows (2-over-2 for shops, 6-over-6 for homes) in stepped casings with a capped head, a sloped sill with horns and an apron, the lower sash in front of the upper; the inside view of each window (stool, casing, daylight through the sashes); a round-headed window with a keystone and a radiating head; a shop front (panelled bulkhead, two display lights, three transom lights, pilasters, a capped head); a door casing with plinth blocks, a glazed transom and a capped head (plain for homes); a four-panel door with raised fields and knobs; a louvred saloon batwing with a scalloped top; a turned porch post with square blocks and quarter-round brackets with drops (both sides, or one for the end posts); a rail with a moulded handrail and chamfered balusters; a cornice (frieze, bead, bed moulding, dentils, corona with drip, cyma recta crown) and its scroll consoles; segmental, stepped and triangular pediments (the last with a round plaque); fascia with a drip, rafter tails, a scalloped bargeboard; a corbelled brick chimney cap with a stone slab and two clay pots; steps with stringers; a louvred shutter; a fluted Doric column with base and capital.
- Every part is a closed solid. The big parts that catch the light have bevelled edges with hardened normals; sash bars, louvres, dentils and balusters stay crisp. Each part comes at two levels of detail (about a quarter of the triangles at the second).

**In the game** (src/town/BuildingKit.js, Buildings.js, TownSystem.js)
- Every frame building is rebuilt from the kit (Saltmesa's adobes keep their own style): windows (with shutters on homes where there's room), shop fronts either side of the door on the shops, the bank and the post offices, door casings, corner boards on every corner and a water table at the base on a stone foundation, turned posts under a beam on every porch with rafters under the roof and steps down to the street, rails on the balconies, bracketed cornices and pediments on the false fronts, fascias along the eaves and bargeboards up the gables, brick chimneys with caps. The courthouse gets fluted columns, round-headed windows on the courtroom floor and tall sashes above under stone hoods; the church round-headed windows and a cased tower door; the smithy turned posts out front. The doors themselves are the panelled leaves and louvred batwings, painted like each building's trim.
- Painted trim: the trim is baked once more in white (tools/blender/building_materials.py, trim_white) and tinted into white, cream, green, red, black and brown; each building wears one that suits its siding (light on colours, dark on white); homes' shutters come in green, black, red or brown.
- Detail where you look: on High and Medium each building's parts sit under a level-of-detail switch (full detail within 50 m on High, 35 m on Medium, the lighter parts beyond); on Low (and phones) the lighter parts merge into the town's meshes. A Copperbell street view draws 0.6 to 1.2 million triangles on High, about 0.2 million on Low.
- Without kit.sdk, every builder keeps its Part 9 boxes.
- Windows seen from inside are less glaring at noon.

**Tests:**
- **Node:** 77 pass (1 new): the kit loads; every part has two levels of detail in the game's materials, real indices and unit normals; the window, door leaves, posts and cornice are at their nominal sizes; every part the builders place is in the file; nothing is placed without the kit. The painted-trim set is checked like the siding (alpha paint mask, tile size, painted fallback at the same metres).
- **tests/test-town.html:** all 60 buildings placed, nothing skipped, no errors, on High and on Low; facades, porches, cornices, the courthouse, the church, a door up close, Saltmesa and Ironhorn checked by screenshot.

## Part 22: vehicles, weapon crafting and house building (29 Nov 2026)

Things Eli can own, change and make. Three new systems, each with a workshop screen docked to the side so the thing being worked on stays in view while the camera turns round it.

**The garage** (src/transport/Garage.js, data/garage.js; models in transport/Wagons.js)
- The Copperbell Carriage Works (Lars Nyberg) sells a one-horse piano-box buggy ($120) with its own harness horse: hickory wheels, elliptic springs, a leather dash, a whip in its socket, shafts that swing with the steering and a horse in a collar and backband between them. Options: a light runabout body or a two-bench surrey, seven body paints and five wheel colours, a folding leather hood or a fringed canopy, rubber tyres or heavy wheels, carriage lamps that light at dusk, and three horses (Clover the Morgan, Pepper the trotter, Duke the draft cross).
- The Ironhorn Engine Works (Hamish Doyle) sells a steam runabout ($480): a carriage body with the boiler under the seat, a two-cylinder engine and chain drive, tiller steering, a steam gauge, an exhaust vent that puffs as it goes. Options: a rear tonneau (four seats), paints, wire wheels with pneumatic tyres, a high-pressure or a racing flash boiler, a bulb horn, steam whistle or five-chime whistle, a folding top or a fringed canopy, brass lamps.
- Doyle also refits the yard's traction engine No. 7: four liveries, canopy or none, the governor opened up or tied down, diagonal strakes or rubber road bands on the drivers, a chime whistle.
- The screen shows each option on the vehicle as you pick it, the change to top speed, pull, handling, comfort and seats, and you pay only for the slots that change. Vehicles stay where you leave them (saved); a works sends for one for a dollar.
- Driving: W / S go and stop (and back up), A / D steer (softer at speed), Shift hurries, H blows the horn (or hollers at the horse), E gets down when stopped. Hills slow the climb; walls and the horse's nose stop it; it fords shallow water and crosses bridges; it can run people down.

**The gunsmith's workbench** (src/combat/Gunsmith.js, data/gunsmith.js; looks in combat/WeaponModels.js)
- At Bramwell Gunsmith, Services › The workbench. The gun lies on the counter on a turntable while Otto works on it.
- Every firearm: barrel (cut down, long, octagonal match), bore (precision rifling, full choke, heavy loads), action (smoothed, hair trigger), loading (quick-release cylinder, extended magazine +4, automatic ejectors, quick breech), sights (ivory bead, tang peep, a 6-power telescope), grips and stock (dark walnut, rosewood, ebony, stag, ivory, mother of pearl), finish (nickel, blackened, copper, silver, gold plate), engraving (scrollwork, gold inlay). The bow: hickory, osage or sinew-backed limbs, a silk string, a red or beaded grip wrap.
- Each part changes the gun's damage, range, spread, rate, reload, capacity, handling (draw speed) or zoom, and you can name the gun; the HUD and the weapon wheel show the name. The model changes too: metal and wood recoloured, steel moved onto the engraved swatch, the barrel (with its muzzle and foregrip) stretched or cut, a telescope on ring mounts.
- Build a gun: the frames Eli doesn't own (repeater, shotgun, rifle, bow) can be built from gun parts and Otto's time for less than a new one costs. Gun parts are on outlaws' bodies and on the counter.
- Only Eli's guns carry the work; outlaws and lawmen keep factory guns.

**Houses on your own land** (src/ranch/Homestead.js, HouseBuilder.js, data/homestead.js)
- Four building plots round the Rourke Ranch, found on level, dry ground clear of the ranch, the roads and each other, each marked with a flag; the ranch ledger lists them.
- Designs: a log cabin ($240, one morning), a farmhouse ($560), a two-storey house with a balcony ($980), a Queen Anne villa with a corner tower ($1,600, four mornings), an adobe house with a ramada ($420), a carriage shed ($260). Choices: siding paint, trim, shutters (or none), the roof's ridge, porch, chimney, inside walls, and a yard (picket fence with a gate, split rail, or a fence with a flower bed).
- The plans screen stands the chosen house on the plot as a pale blue blueprint before you pay.
- The crew builds over the mornings: the plot staked out with string lines, then the floor and the framing (studs, plates and rafters; the first courses of logs; adobe walls drying), then the house closed in, unpainted, behind scaffolding; men at work by day and hammers you can hear. Eli can lend a hand once a day (three hours, half a day's progress). A finished house is shown off with a camera sweep.
- A finished house has a working door, a furnished inside (a bed to sleep in and save, a wardrobe, a table to sit at), lamps and chimney smoke in the evening, and can be repainted. The carriage shed brings the buggy or the runabout round to it.

**Also:** new synthesized sounds (steam runabout chuffs and burner, bulb horn, five-chime whistle, spanner, file, hammer, saw); the sprint and horse buttons read Hurry and Horn while driving on touch; run-over damage happens once per pass, not every frame.

**Tests:**
- **Node:** 80 pass (3 new): garage options, stats, refit costs and saves; gunsmith parts per frame, stats, the arsenal's magazines and names, build costs and where gun parts come from; homestead designs, costs, repainting and stages. The new sounds render finite and click-free.
- **In the game:** buying, refitting and driving both vehicles; the workbench reworking the revolver (gold plate, inlay, long barrel) and building a scoped repeater; all six designs built on the plots through every stage; inside the cabin and the two-storey house; save and load of all three systems. Checked by screenshot on Low and High, no errors.

## Part 23a: courting June or Marshal Okafor (29 Nov 2026)

**Romance** (src/social/Romance.js, data/romance.js)
- Eli can court June Whitfield or Marshal Ruth Okafor, one at a time.
  - **June:** once she lives on the ranch, ask her for "a minute, just us" in her conversation.
  - **Ruth:** after the payroll road she stays in Copperbell, on the courthouse porch by day and at the hotel in the evening. She starts warmer if Eli rode with her wagon, and she won't court a man who took the outlaw's road at the end.
- **Talk:** once a day. Each of them has six things on her mind, unlocked as they grow closer, each with three ways to answer.
- **Gifts:** once a day. Kettle & Sons now sells a posy, chocolates, a book of poems, a silk ribbon, scent and a gold ring. A locket, a watch, peaches and coffee can be given too. June loves poems and the locket; Ruth loves a pocket watch, after her father's. Each also has gifts she can't abide.
- **Evenings out:** once a day, each written for each of them.
  - supper at the hotel ($3), at a new table for two in the lobby
  - a show at the opera house ($2), side by side in the front row
  - the shore of Mirror Lake at sundown
  - once courting: the stars from the ranch lookout
  
  Two hours pass. The first evening out makes it courting, and a kiss at the end of a later one makes them sweethearts.
- **The ring and the wedding:** with a gold ring and enough affection, Eli can propose. The wedding is at the Copperbell church: Reverend Abbott at the altar, the ranch folk in the pews, the bell.
- **Married:**
  - June sleeps in the house Eli built, if he has built one. Every few days her friends on the wire send a little money.
  - Ruth lives at the ranch. About once a week she squares a small bounty with the county.
- Courting one of them cools things with the other, and the other one mentions it.

**Fixes found on the way**
- **Facing:** many interiors had people facing the wrong way, all now fixed.
  - Shopkeepers stood with their backs to the counter in 13 shops, and customers faced away from the keeper.
  - Saloon chairs faced away from the tables.
  - The church and courthouse pews were sat on backwards.
  - The opera audience faced the door.
  - The jury faced the wall, and the judge faced away from the room.
  - The pianist faced away from the piano.
  - The desk chairs in the sheriff's office, the bank, the newspaper and the school faced away from their desks, and the house chairs faced away from the table.
  
  The rule is written in Interiors.js, and a test checks it for every interior.
- **Named characters in missions:** Okafor, Crane, Vane, Pruitt, Hollis, June, Abel and Kiku now wear their own models instead of a stranger's.
- **Dialogue:**
  - A seated person can stay seated through a conversation.
  - A line can be spoken by someone other than the main speaker (the bride's vows, in her own voice).
  - Choice text can change with the situation.
- Sitting down no longer ends when you pick an answer with W or S.

**Tests:**
- **Node:** 81 pass (1 new): stages, gifts, every evening written for both, one at a time, saves. The interiors test also checks who faces where.
- **In the game:** June's conversation; supper, the lookout, the lake and the opera; Ruth on the courthouse porch with her own model; the proposal; the wedding with Mae and Hollis in the pews. No errors.

## Part 24a: the guns remodelled in Blender, and their physics (29 Nov 2026)

**Models** (tools/blender/gun_kit.py → assets/guns/guns.sdk, loaded by src/combat/GunKit.js)
- Every gun is modelled in Blender at two levels of detail. Eli's guns use the full model; other people's guns use the lighter one.
  - **Drover revolver:** a single-action frame shaped like the real thing, with the cylinder window cut out and a narrow top strap. It has a recoil shield, a loading gate, frame screws, a crowned barrel with a visible bore, the front sight blade, and the ejector housing with its rod and stud. The cylinder has six flutes and six chamber mouths. The hammer has a broad spur. The trigger sits well forward in a brass guard. The walnut grip has the plow-handle sweep, with brass back and front straps.
  - **Harlan repeater:** a brass receiver with raised side plates and screws, a loading gate, dust cover, bolt and saddle ring. It has a round barrel or the octagonal match barrel, a magazine tube with its cap, a barrel band, buckhorn and blade sights, and a walnut forend with a steel cap. The lever loop is smooth, and the butt plate is a crescent.
  - **Boone double:** a case-coloured action with side locks and screws, a top lever, two triggers, and twin hammers. The barrels butt against the standing breech, with ribs, lumps, an extractor and a bead. The forend is checkered, with its iron.
  - **Longshot rolling-block:** a flat-sided receiver with its two big pins, a rolling breech block with a thumb piece, an octagonal barrel and a ladder rear sight with a slider. It has two brass bands and a ramrod.
  - **Others:** the knife (stag handle, pins, brass guard and pommel), the recurve bow with horn tips that now meet the string, a Malcolm telescope on ring mounts, a tang peep sight and an ivory bead.
- Every stock and wrist is one continuous piece of wood, checkered at the wrist, with steel tangs along it.
- **Materials** (tools/blender/gun_materials.py): eight new baked sets. They are blued steel worn to bright metal where hands rub, plated gunmetal, case-hardened colours, scroll engraving, oiled walnut, fine checkering, horn and leather.
- **Gunsmith options on the new models:**
  - Finishes are tinted plating: nickel, blackened, copper and blue, silver and gold.
  - Engraving goes on the frame, and gold inlay turns the brass to gold.
  - Grips can be dark walnut, rosewood, ebony, stag, ivory or pearl. The bow's limbs and wrap can be changed too.
  - The octagonal barrel, the tang peep and the ivory bead now show on the gun.
- The hammer now falls from cocked to rest (it used to swing the wrong way). Kit models share their geometry; only a model's own geometry is freed.

**Physics**
- **Bullets fly:** a shot whose straight line hits within 32 m lands at once, as before. Beyond that it is a projectile at its muzzle velocity, falling under gravity, and a ray covers each step of its path.
  - Muzzle velocities: revolver 260 m/s, repeater 380, rifle 460.
  - Sights are zeroed at 25, 60 and 100 m. A rifle shot is about 6 cm high at 50 m and about 0.5 m low at 200 m.
  - A long shot lands after its flight time, and bullets from other people whiz past Eli.
- **Recoil in the hands:** each shot kicks the gun back and up in the hand, and it springs home. The kick differs per gun, and heavy loads kick harder. This comes on top of the camera kick and muzzle climb.
- **Spent cases:** they now bounce off floors, porches, tables and walls, not just the ground, and tinkle when they land hard. They then lie on their side and roll, downhill on a slope, until friction stops them.

**Tests:**
- **Node:** 82 pass (1 new): every gun, moving part, pivot and material is in the kit, and each material choice picks the right set. Zeroed bullets cross the line of aim at the zero and drop beyond it. A bullet hits a wall 100 m away after its flight time, and one fired into the sky is gone after its range.
- **In the game:** the bench showing each gun with finishes, grips, engraving, the long barrel and the octagonal barrel with a scope; Eli holding the revolver and the repeater; a long rifle shot hitting after its flight time; the kick springing back; cases bouncing and coming to rest. No errors.

## Part 24b: the vehicles remodelled in Blender, and their physics (29 Nov 2026)

**Models** (tools/blender/vehicle_kit.py → assets/vehicles/vehicles.sdk, loaded by src/transport/VehicleKit.js)
- Every road vehicle is modelled in Blender at two levels of detail, with the far model used beyond 42 m. Each one is built from separate pieces for what moves: the sprung body, the unsprung gear, the steered front axle, the springs, and the moving parts.
  - **Nyberg's buggy:**
    - three bodies (piano box, light runabout with spindle sides, surrey with two seats), with panel beads and a curved patent-leather dash in an iron frame
    - seats with flared risers, padded backs made of rolls, and seat wings
    - full-elliptic springs (leaf stacks, clips and bolted eyes), and both halves of the fifth wheel on a king bolt
    - a reach with braces; tapered shafts with ferrules, a crossbar and singletree, tugs, backband and traces
    - a folding top on four bows with quarters, a back curtain with a window, and S-iron props; or a fringed canopy on turned posts
    - square carriage lamps, a whip, and iron steps
  - **Doyle's steam runabout:**
    - a tubular reach frame, with four full-elliptic springs at the wheels
    - a panelled seat box over the boiler, with louvres for the burner
    - a foot well with a rubber mat, a brass-railed dash with a steam gauge and water glass, and a little bonnet over the water tank
    - the two-cylinder engine with its chain drive to the differential, sprocket and band brake
    - mudguards that steer with the front wheels on their knuckles, and a tiller that swings as you steer
    - options: the rear tonneau with its door, a folding top or canopy, the brass-banded high-pressure boiler or the tall brass flash-boiler drum, a bulb horn or whistle, and brass acetylene lamps
  - **No. 7:**
    - the barrel lagged and painted in the livery, with brass bands
    - a smokebox with a domed, bolted door, hinge straps and a dart handle; the chimney with a brass cap
    - a round-topped firebox with its gauges; hornplates; the lagged cylinder with its steam chest and safety valves
    - slide bars, a belly tank, the perch bracket, and the steering drum and chains
    - a tender with coal, a toolbox and a coiled water-lifter hose; a reversing lever; a full canopy or rails
    - moving parts: the crank, the connecting rod and crosshead (they follow the crank angle), the flywheel, the gear train, the governor balls and the steering wheel
    - the name plate now curves round the boiler
  - **The Overland stagecoach:** an egg-shaped Concord body with windows and a door, the driver's box and footboard, a leather boot, the roof rail and baggage, and lamps. Its leather thoroughbraces hang between iron jacks, and it has a pole and doubletree.
  - **Freight wagons:** one running gear with a box bed and sideboards, a spring seat and a water barrel, carrying a covered, lumber, ore or farm load.
  - **Wheels:**
    - carriage wheels (steel tyres, rubber tyres in a channel, or heavy hickory)
    - wire wheels on pneumatic tyres, and artillery wheels
    - the engine's wide drivers with staggered flat spokes and the gear ring, with plain, straked or rubber-banded treads
    - coach wheels and wagon wheels
- **New baked textures** (vehicle_materials.py):
  - carriage paint, baked white so the works' colours can tint it
  - cotton duck canvas
  - tyre rubber
  - The leather now covers the vehicles too, and a black patent leather is used on dashes, tops and mudguards.
- **Files to open in Blender:** blender/guns.blend and blender/vehicles.blend, made by tools/blender/blend_preview.py and kept out of git.

**Physics** (src/transport/VehiclePhysics.js and VehicleWorld.js; the buggy, the runabout and No. 7)
- **Tyres and ground:** each wheel grips the ground under it with a slip curve, limited by its load and by:
  - the surface: road, dirt, grass, sand, rock, mud, snow, plank bridges or water, plus how wet it is
  - the tyres: rubber, pneumatic wire, heavy hickory, iron, strakes or rubber road bands
  - Past the limit the wheels slide on bends, spin in mud, or lock and skid under hard braking.
- **Load transfer:** loads shift with acceleration, braking, cornering and the slope. A high buggy unloads its inside wheels in a hard turn and an inside wheel can lift.
- **Drive:**
  - The horse pulls along the shafts at the kingpin, keeps the front from sliding, slows on the climb and holds back on hills.
  - The runabout and No. 7 have steam's full pull from a standstill, fading toward their top speed. A shut regulator holds them back a little. Brakes can lock on loose ground. A parked vehicle holds on a hill, but one that is rolling runs away down a steep one.
- **Steering:** the buggy, coach and No. 7 turn their whole front axle about the kingpin, while the runabout steers each wheel on its knuckle, the inside one more.
- **Collisions:** circles along the vehicle, and the buggy's horse, push against:
  - buildings and other colliders
  - cliffs, deep water and the world's edge
  - A contact pushes the vehicle out and takes an impulse at that point: it bounces back a little, a glancing blow turns it along the wall, and there is a crash sound and a camera shake scaled to the speed.
  - Bridges and decks carry the wheels.
- **Suspension:** each body heaves, pitches and rolls on its own springs, shaken by the road under each wheel. It squats under power, dives under the brakes and leans out on the bends. The springs visibly squash and the riders ride with the body.
  - On the road traffic, the stagecoach rocks fore and aft on its thoroughbraces and the wagons ride stiffly.
- **Effects:** the wheels each turn at their own speed, locking or spinning. The rear wheels throw dust off dry ground, mud when it's wet, spray when wading, and snow. A skid sound plays when the tyres scrub.
- **No. 7's motion:** the crank turns four times to each turn of the drivers, and the chuffs are timed to it.

**Tests:**
- **Node:** 83 pass (1 new). The new test checks:
  - every vehicle piece is in the kit at two levels of detail, with only known materials
  - the wheels are their stated size, and the rigs' seats, axles and springs fit
  - the connecting rod keeps its length through a revolution, and the crosshead slides one stroke
  - the physics: reaching top speed straight; the horse stopping; holding on a hill; running away down a steep one; slower up a 15% grade; turning left with the body leaning out and the outside wheels loaded; squat and dive; mud holding her back; wire wheels riding smoother and strakes biting on grass
  - hitting a wall and bouncing back without passing through; a glancing hit turning the car along the wall; the springs settling after a step
- **In the game:**
  - all five vehicle kinds are built from the kit
  - the runabout was driven, turned hard on grass (skidding, body leaning) and braked (nose diving)
  - the surrey's horse walked on, turned and pulled up
  - No. 7 was driven with her crosshead sliding a full stroke
  - the runabout was driven into a building: a 4.8 m/s knock and a dead stop
  - the box-built fallback still drives without the kit file
  - No errors.


## Part 23b: The Twelfth Chair, a jury mission (11 Dec 2026)

**The mission** (src/missions/missions/jury.js, data/jury.js). It's a side mission in homage to *12 Angry Men*. The case, the people and every line are this game's own.
- **The summons:** after the paper lead, Abner Haskell, clerk of the circuit court, waits at the bottom of the courthouse steps with a jury summons. Refusing costs a $40 fine or three days in Pruitt's cells, so you serve, or walk away and come back.
- **The trial** is a 14-shot cutscene in the Part 21 courtroom. Eli sits in the jury box, chair eight.
  - Judge Cornelius Bray sits behind the bench. The county attorney Gideon Marsh addresses the jury. The appointed defender, Percival Dunmore, barely stands up.
  - Jem Calloway, 19, from the Flats, is tried for shooting the moneylender Obadiah Snell behind the Brass Rail. His mother sits in the gallery.
  - Six witnesses take the stand: Doc Abernathy, Snell's housekeeper, Lou Tanner, the depot agent, Deputy Hale and Sheriff Pruitt.
  - The facts that matter are all said aloud: town time and railroad time, the rain stopping near eleven, the sharp print, a .44 ball against a .45 Colt.
- **The deliberation:** the courtroom is cleared and the twelve sit round a table in the well. It plays as one long conversation, and a new camera frames each juror across the tabletop.
  - The first vote is 11 to 1. Eli can raise his hand, ask for an hour, or ask for a paper ballot (the old prospector Jubal Moss joins him).
  - Then he argues five points: the watch, the boot print, the bullet, the threat, the running. Each has one right answer that can be worked out from the testimony, and two that cost the room's patience. Three strikes and the foreman writes the judge.
  - The typesetter Fred Collier wobbles back to guilty on a bad argument and returns on the next good one.
  - The room has its own beats:
    - The storm breaks over the mesa.
    - The cattle buyer flips "to catch his train" and Moss makes him say it properly.
    - The saloon keeper's rant against the Flats ends with every back turned on him.
    - Royce Cutter holds out last, over his runaway son. Kindness turns him; cruelty hangs the jury.
  - A tally shows on the objective line: not guilty, guilty and patience.
- **Endings:** the verdict is read in court, then the steps outside afterwards.
  - **Acquitted** (+10 honor): Moss asks Eli's name, and the storm passes into a rainbow.
  - **Hung jury** (+2): a retrial in the spring.
  - **Guilty** (−8): Jem hangs on Friday, and Moss walks past without a word.
  - Every outcome pays $2 juror's pay, and the outcome changes the court docket and the Courier's front page.

**Engine bits**
- The dialogue system gained narration lines (no voice, italic, the camera holds) and a caller-placed camera with cuts between speakers.
- A mission can hold Eli in a chair until it lets him up.
- Townsfolk who wander into court are shown out.
- Rain and snow no longer fall inside rooms (the camera indoors during a storm).
- The newspaper, a telegram and the tailor called Eli "Mr. Hale"; they now say Rourke.

84 node tests pass (the deliberation is played through every ending).

## Part 23c-23e: Devil May Cry nods, the Long Rain (FLOODGAME), manners, and props modelled in Blender (11 Dec 2026)

**Props modelled in Blender** (tools/blender/prop_kit.py, assets/props/props.sdk, src/world/PropKit.js; blender/props.blend)
- Ten pieces, each at two levels of detail, in the SDK1 kit format:
  - the jury's walnut table (3.7 m, turned legs) and its twelve rush-seated ladder-back chairs
  - a tin can with a printed label
  - a strawberry sundae (footed glass, three scoops, syrup, a strawberry, a long spoon)
  - a sandbag and a sandbag wall
  - flood drift: logs, and broken boards
  - a washed-out road bank, and a lumber stack with a sawhorse and nail keg
- Materials come from the baked sets (walnut, canvas for burlap and rush, wood, iron, steel) plus a few plain ones (tin, label, glass, ice cream, berry, mud, stone).
- Every prop has a box-built fallback, and missions keep the kit's shared geometry when they clear.

**Devil May Cry nods (23c).** They are mechanical and textual only, with no look-alikes. The new system is combat/Style.js.
- **Style meter:** D Dusty, C Crack Shot, B Bushwhacker, A Ace High, S Smokin', SS Sure Shot, SSS Sundown Stylish.
  - What scores: hits and kills on foes, headshots, long shots, kills from the saddle or in Focus, two kills at once, and switching guns.
  - What costs: the same gun kill after kill earns less, getting hurt drops a rank, and the meter drains when the shooting stops.
- **Can juggling:** tin cans cost 5¢ at Kettle & Sons. Toss one from the Satchel (Supplies) and keep it up with bullets; each hit knocks it higher, and Focus slows it. Your best run is kept.
- **"Jackpot.":** Eli says it after ten hits on one can, or at the end of a fight that reached SSS.
- **Strawberry sundae:** at the Ashwater Hotel's table for two ($0.35). Ida Pell brings it in a footed glass and remembers a drifter in a long red coat who never paid his tab. It restores stamina and Focus.

**The Long Rain (23d), adapted from the FLOODGAME design** (world/LongRain.js)
- **When:** every 10 to 15 days. The day before, the wire and the Courier warn of it, and Kettle & Sons sells sandbags.
- **The rain:** two days of rain and storms. Three roads wash out where water crosses them: the Saltmesa ford, the ranch road bridge and the Dry Creek wash. Each gets a torn bank, flood drift, a barrier and a map mark, and the stagecoach pulls up and waits.
- **Reinforce:** three sandbags across the house door and the barn door. If you don't, the barn floods and the ranch earns nothing for two days.
- **Repair:** when the rain stops, the county leaves lumber at each washout. Mending one takes a few seconds of sawing and hammering, pays $5 and gives honor.
- **Barter:** while the ford is out, the Saltmesa shops take goods instead of money. They pick the smallest thing that covers the price.
- **Trust:** in the storm, a horse with a weak bond won't answer the whistle, a middling one comes slowly, and a trusting one comes as always.
- Rain and snow no longer fall inside rooms.

**Manners (23e)** (social/Etiquette.js)
- **Hats off** in the church, the courtroom, the undertaker's, the school, the opera house, the hotel and homes. Press T, or the prompt. The wardrobe swaps in Eli's hair, and the hat goes back on when he walks out. The jury mission takes it off in court.
- **Guns away** in those places and in the bank and the doctor's. Drawing one costs manners and honor. In the saloon it only gets a warning.
- **No running** in the quiet places.
- **On the street:** greet people, and tip your hat to the ladies.
- **The score:** manners runs from 0 to 100. Someone in the room says something when a rule is broken. Good manners take 5% off shop prices; rough ones add 8%.

86 node tests pass.

## Part 25a: smooth, lifelike motion for Eli, the horses and the camera (11 Dec 2026)

**Why:** the horses moved like stick figures (the body dropped to reach the ground, front knees bent under weight, the walk looked like a gallop), Eli's run looked stiff, and the picture stuttered.

**The horse, re-animated** (horse/HorseAnimator.js, horse/anim/Gaits.js)
- Every leg is solved in its own side plane with real joint chains. A planted front leg stays straight, the way a horse's knee locks; the hind leg's hock and stifle move together, as they do in life.
- A hoof stays put on the ground until it lifts, rolls over its toe first, then folds the knee or hock as it swings forward and reaches out to land.
- The body is carried by the legs, not the other way round: its height comes from what the planted legs can reach, with a little give at mid-stride. The back end rises and falls on its own, so the walk nods, the trot is level and springy, the canter rocks and the gallop gathers and stretches.
- The neck pumps with each gait, the shoulder blade slides with the front leg, and turns lean the body, bend the spine and lead with the head.
- New gait settings: walk 1.9 m/s, trot 4.3, canter 7.6, gallop 12.5, each with its own stride, ground time, fold and breakover.
- Moving off and stopping have momentum (jerk-limited), and turns build up instead of snapping.
- A ridden horse is animated before its rider, so Eli sits in this frame's saddle; riderless horses are animated after traffic, wagons and missions have moved them.

**Measured in the game** (screen jerk of the body against its footing, lower is smoother): walk 110 → 23, trot 104 → 9, canter 186 → 7, gallop 152 → 7. Hooves now land within 5 cm of their mark at a gallop and within 1 cm at a walk.

**Eli**
- Longer, lower running strides with the heel kicking up early; a little more lean in the sprint.
- The hips settle with a spring instead of a hard clamp, so walking over bumps is smooth.
- He turns with a spring towards where he is going, and speeds up and slows down with weight.
- The duster swings and flares with the legs.

**The camera and the frame rate**
- The camera ignores thin posts and branches, so it no longer jumps in and out near fences and trees.
- Its floor height and the ride camera's bob are smoothed; the speed zoom is gentler.
- New setting (Accessibility): "Camera follows behind", on by default. After a moment with the stick still, the camera eases back behind Eli or the horse.
- Dynamic resolution now changes size at the start of a frame, not after drawing. That removes a black frame that flashed about once a second, and it only raises the resolution after three calm checks, so it no longer flips back and forth.

**Tests:** 87 node tests pass, including a new horse motion test: the leg solver rebuilds the rest pose, hooves stay on their marks in every gait, the body never jerks, the front knee stays straight while loaded, and the withers never rise above standing height.

## Part 25b: people who move like people (11 Dec 2026)

**Everyone walks their own way** (characters/anim/Style.js, Locomotion.js)
- Each person gets a motion style from their look and seed: stride length, arm swing, elbow bend, hip sway, bounce, step width, posture (upright to stooped), head tilt and carriage, toe-out, the leg they like to stand on, how restless they are, and how fast they gesture when talking (a quarter of people talk with their left hand).
- Women sway more and step narrower; older people take shorter steps, swing their arms less and stoop. Eli has a fixed, slightly wider and steadier style.
- Runners lean from the hips: a third of the lean tilts the pelvis instead of hunching the back. The running lean is a little stronger (16°).

**Standing still is never still** (IdleLife)
- People shift their weight from leg to leg: the hips move over the standing leg, the other hip drops, its knee softens and its heel lifts, and the shoulders tilt the other way.
- They glance around (wider when standing, smaller when walking) and look back ahead when someone talks to them or they aim.
- Now and then they fidget: a shrug, a neck stretch, a look at the ground, a stretch of the back.
- A slow, never-repeating noise moves the head, chest, arms and fingers a little; seated people glance and breathe too.

**Rest poses:** hands on the hips, thumbs in the belt, hands behind the back, hands clasped in front, or arms crossed. Each person has a favourite (cowboys favour the belt, lawmen the belt or behind the back, women clasped hands, old men behind the back). The wrists are placed by arm IK, so it fits every body; the pose fades in after a moment standing and drops when they walk, talk, aim or carry something, and they let their arms hang now and then.

**Arms with follow-through:** arm swings pass through springs, so the arms lag a touch behind the stride and swing on for a moment when the body stops (body deceleration throws them forward).

**NPCs start, stop and turn with weight:** speed and heading follow critically damped springs instead of snapping (quicker in a fight). The duster's front panels kick forward a little less, so a running coat streams back instead of belling out.

**Tests:** 88 node tests pass, including Part 25b: styles are seeded and varied (women sway more, old people step shorter), a minute standing produces weight shifts, glances and fidgets that stay in range, glances release when not free, the arm springs are stable at 10 fps and settle, and a styled gait never slides a planted foot.

## Part 25c: the horse body modelled in Blender (11 Dec 2026)

**Why:** the procedural horse was smooth tubes on an egg: thin legs and neck, no muscle, which read as a stick figure whatever the animation did.

**The model** (tools/blender/horse_kit.py, run through the Blender MCP; tools/horse_maps.py converts the bakes)
- Built in the rest pose of the game's horse skeleton from anatomical lofts (barrel with withers, dipped back and rising croup; a deep neck that narrows at the throat latch; a head with a round jowl and a narrow face; legs; hooves with a sloped toe and a coronet band) plus muscle and bone volumes: shoulder blade, point of shoulder, triceps, pectorals, forearm muscles, knee, tendons, fetlock and ergot; croup, point of hip, outer and back thigh, the buttocks, stifle and flank fold, gaskin, hock and point of hock; crest, the muscle along the lower neck, cheek, brow, nostrils and chin.
- Fused with a voxel remesh, then the creases are filleted in an SDF (geometry nodes: Mesh to SDF Grid → SDF Grid Fillet → SDF Grid Mean → Grid to Mesh), so muscles swell out of the body instead of sitting on it. About 230k faces.
- One UV-unwrapped mid mesh decimated into three LODs (13,000 / 4,600 / 1,500 triangles) that share one texture set.
- Baked on the GPU: a tangent-space normal map from the high mesh (muscle definition, joints, hoof rings, the grain of a short coat) and the body's own ambient occlusion, which becomes a detail map that the coat colour is multiplied by, so creases (armpits, flank, jowl, between the legs) show in sunlight too.
- Skin weights from Blender's automatic (heat) weights on an armature built from the game's joints; the jaw takes the lower head; four bones per vertex.
- Ships as assets/horse/horse.sdm (the people's SDM1 format, plus the measured crest line and where the head's surface is at the eye) and horse_normal / horse_detail webp at 2k and 1k (about 0.7 MB in all).

**In the game** (horse/rig/HorseModel.js, HorseBody.js, HorseRig.js, HorseSystem.js)
- Loaded once at start (falls back to the old procedural body if the files are missing). The body is geometry group 1 with its own material; eyes, ears, forelock, tail and all the tack stay procedural on the atlas material.
- Coat colours are painted per vertex from the look: belly, dark points, socks per leg, light or dark hooves, muzzle, star, blaze or snip on the face (found from the face's normal), nostrils, dark skin round the eyes, pinto patches and dapples. Breeds still differ: a draft's barrel is wider.
- The mane is a shell over the measured crest, down the right side of the neck, lifted a few millimetres off the skin; it moves with the skin under it and swings a little on the mane bones.
- Sweat makes the body glossier as before.

**Tests:** 89 node tests pass, including Part 25c (the file and its LODs, weights that sum to one on real bones, hooves on the ground hanging from the pasterns, every coat and LOD builds with two groups, a sock on the right fore only, the mane along the neck, and the procedural fallback). The node three stub gained typed attributes, groups and vertex normals for this.

## Part 25d: a standing horse that looks alive (11 Dec 2026)

(horse/HorseAnimator.js `_standing`, TUNING.rest, .paw, .glance)
- **Resting a hind leg:** after a few seconds still, the horse tips one hind hoof onto its toe. That leg stops carrying weight, so its hock and stifle soften. The hip on that side drops, the head lowers a little and the ears go slack and sideways. After a while it swaps legs or stands square again.
- **Pawing:** now and then (more often with a rider waiting) it lifts a front hoof, folds the knee and scrapes the ground three times; each scrape is heard.
- **Looking around:** the neck and head turn to look at things and back, and the ears turn with the head.
- Anything that moves the horse ends all of this at once. Grazing and head shakes are unchanged.

## Part 25e: a fuller world, scaled by a World density setting (11 Dec 2026)

**World density** (core/Quality.js `densityLevel`, `byDensity`; Settings › Graphics › World density): Light, Normal, Dense or Max. The presets now default one step fuller than before: Low → Normal, Medium → Dense, High → Max. Each system picks its numbers from a light/normal/dense/max table:

| | Light | Normal | Dense | Max |
|---|---|---|---|---|
| Trees, shrubs and rocks (×) | 1 | 1.2 | 1.5 | 1.85 |
| Shrubs and rocks drawn out to (m) | 140 | 170 | 205 | 245 |
| Grass blades (×) | 0.85 | 1 | 1.18 | 1.38 |
| Camps, claims, graves and roadside props (×) | 0.6 | 1 | 1.6 | 2.3 |
| People at once (budget) | 10 | 18 | 30 | 44 |
| Townsfolk and workers per place (×) | 0.8 | 1 | 1.4 | 1.9 |
| A traveler on the road every (s) / chance | 60 / 0.5 | 50 / 0.55 | 38 / 0.65 | 28 / 0.75 |
| Animals at once | 6 | 12 | 20 | 30 |
| Wagons and coaches | 2 | 4 | 7 | 9 |
| Train passengers | 1 | 4 | 7 | 10 |
| Tumbleweeds and dust devils (gap ×) | 1.4 | 1 | 0.75 | 0.55 |

Trees, props and grass change on the next load; people, animals and travelers follow at once.

**Bug fixed:** since Part 18, wildlife's spawn interval, spawn distances and despawn distances sat inside a comment, so after the starting animals no new ones ever appeared and nothing despawned. Animals now keep coming and going as you travel. A scan of every TUNING block found no other setting lost this way.

## Part 25f: gold, the Trading Post and ads (11 Dec 2026)

**Gold** (store/Gold.js, data/monetization.js, data/goldStore.js) is a second currency beside dollars. The purse lives on the device outside the save slots (`sundown.gold.v1`: balance, owned goods, credited purchase tokens, places that have paid, the daily streak, today's ads), so a new game keeps it; each save only notes the balance. New players start with 50.

| Earned by | Gold |
|---|---|
| A story mission | 20 |
| A road encounter resolved | 4 |
| A place found for the first time (once per device, even across new games) | 10 |
| A three-star pelt | 3, up to 10 a day |
| Daily visit (streak, day 1 → 7) | 10, 12, 14, 16, 18, 20, 40 |
| A reward video the player chooses | 15, up to 12 a day, 4 min apart |
| Gold packs (Android, Google Play) | 120 · 600+50 · 1,200+200 · 3,000+600 |

**The Trading Post** (title menu and pause menu; ★ in the pause menu when the daily gold is ready): five tabs.
- **Shortcuts:** a governor's pardon (clears the bounty; only when wanted), a crate of cartridges, a case of tonics, horse care (only with a horse nearby), $75 of store credit, six gun parts.
- **Looks:** four outfits (Midnight rider, Riverboat gambler, Desert drifter, Federal marshal). Owned outfits can be worn again at any time.
- **Horses:** four horses found nowhere else: Dusty (buckskin quarter horse), Spirit (appaloosa, with the spotted blanket), Nightshade (black Friesian), Sultan (white Arabian). They arrive beside you and become your horse. Their coats and breeds are marked exclusive and never appear on random horses.
- **Guns:** four engraved guns (gilded revolver, silver repeater "Saint", black shotgun "Widow", copper rifle) built from gunsmith parts, ready to wear on the hip or back.
- **Get gold:** the daily reward, the reward video, how the trail pays, and the gold packs.

**Android** (version 1.1.0, versionCode 2): `Monetization.java` adds Google Play Billing 9.2.1 (one-time consumable packs; a pack is credited once per purchase token, then consumed; packs paid while the app was closed are delivered on the next start; pending payments wait), AdMob 25.5.0 (an anchored adaptive banner only while the title screen is up; rewarded ads only on the player's tap) and Google's consent form (UMP 4.0.0; "Ad privacy choices" in the Trading Post where the law needs it). The game reaches it as `window.SundownNative`; replies come back through `window.sundownNative(kind, json)` (src/store/Native.js). The manifest now asks for INTERNET and ACCESS_NETWORK_STATE; the game itself still plays offline. Ad ids in `res/values/monetization.xml` are Google's test ids until replaced. ANDROID_RELEASE.md section 10 covers the Play Console products, licence testers, AdMob, the consent message and app-ads.txt; `store/listing.md` has the new Ads, Data safety and content-rating answers; `privacy.html` explains what AdMob and Play Billing handle.

**Website:** AdSense hooks (a display banner on the title, H5 Games Ads `adBreak` for the reward video) stay off until `web.adsenseClient` is set in data/monetization.js. Gold packs aren't sold on the web.

**Which ads pay best** (sources consulted Dec 2026: mwm.ai, appfollow.io, monetizemore.com, megadigital.ai, blog.playio.co, cas.ai, appalize, pocketgamer.biz): rewarded video earns far more per thousand views than banners (US roughly $10–30 against $0.10–2; India Android roughly $1–5 against $0.30–1), and players choose it, so it costs no goodwill. Start with AdMob; once there are a few thousand players a day, add mediation (InMobi tends to pay better in India; AppLovin MAX is the most used mediation among top-grossing games; networks claim 30–100% uplift, which should be tested, not assumed). Web reward-video networks other than AdSense mostly want 5,000+ daily players.

**Fix:** a saved player horse whose seed, coat or breed differ from the one built at load (any horse bought at a livery or in the Trading Post) is now rebuilt on load instead of coming back as a bay mustang.

Tests: one new node test (purse, earning, daily streak, ad limits, packs credited once per token, pending payments, catalogue checks, exclusive coats never random); 90 pass.

## Part 25g: five story threads, thirteen new missions, all tied together (12 Dec 2026)

New file `src/missions/missions/stories.js` (missions and dialogue trees), registered by the missions system. Story-thread missions are kind `story`: a steel-blue star on the map, a "New story" notice when one opens, and a kicker on the title card ("The Survey Line · II").

| Thread | Missions | Opens after |
|---|---|---|
| The Survey Line | Chain and Compass · The Field Book · Right of Way · The Railroad Man | Paper and Lead; then Blackstone Weather; then Saltmesa |
| Mercy's Reckoning | Samuel's Letters · A Lamp in the Window | Gus Pell and Chain and Compass |
| The Ransome Debt | Five Hundred on Your Head · The Saltmesa Mixed · Noon at the Old Mission | Saltmesa |
| The Sheriff's Markers | Faro Markers · The Badge | The Payroll Road and Sunday Bell |
| The Courier | Stop the Presses · Extra! | Paper and Lead; Extra! needs evidence from another thread |

**How they connect.** Ida Lindqvist (the railroad's surveyor) shows that the only easy grade west crosses the river at the Rourke ford, Crane's motive. Her chainman was Samuel Hale, Mercy's husband (the Hanging Oak). Dutch Keller, the Brass Rail brawler, steals her field book; jail him, let him go or kill him, and if he went free he's waiting at Crane's camp when Sheriff Pruitt rides with Eli in "The Badge". The Talbots (Blackstone Weather) sell or lease the railroad its strip. Kit Larkin saw a man in a grey city coat pay for the rope, which Eli can throw at the railroad's land agent Cornelius Gale. Lottie Ransome goes after Pike first if Pike lived (Stone Arch rescue) and sends bounty men if he didn't; Hollis, if he's at the ranch, spots her rifleman at the old mission; with honor 25+ she can be talked down. Jo Hartley's Extra prints whichever evidence Eli brings (field book, Kit's account, Gale's letter).

**The finale remembers.** In Sundown's honest path Pruitt fights beside Okafor if Eli freed him, Ostrom wears the star if Okafor took Pruitt, Mercy and Kit come to testify, and Okafor's arrest speech names them (and Gale, if exposed). In the outlaw path a bought Pruitt slows the posse (the crime report is robbery, not murder). The epilogue adds up to two lines on the railroad and the Talbots, Mercy's stone for Samuel, Lottie, Pruitt or the Courier. The Courier's front page carries thread headlines, and the town spawner swaps Pruitt for Sheriff Nils Ostrom once he's gone.

New tricks used: missions that wait for the real Saltmesa Mixed to stand at a platform (75 s at most), attack waves for defend steps, an escorted buggy whose passenger slips a letter to a rider mid-route, and a chase that turns into a fight when the runner is cornered.

**Fixes found on the way.**
- `Stage.gang` ignored a `tag` in the spawn definition, so the courthouse siege's waves never joined the `crane` group: the defend step ended on the clock even with Crane's men standing. Waves now share their group and the siege needs clearing.
- The town's Sheriff Pruitt now wears the Blender Pruitt model (the spawner used a daily random seed). Mission givers for Hollis, June, Abel, Old Pete, Mercy and the Reverend use the same faces as in their missions, and people who recur across missions keep one face.
- The Courier's "Rancher lends a hand" story never ran (it counted `done.length` on a Set).
- A plain-text `summaryDone` no longer crashes mission completion.
- A save during boot no longer logs a HUD error.
- Mission gold now depends on the kind: 20 for story missions (main and threads), 12 side, 6 jobs and bounties, encounters by their own 4.

Tests: one new node test (13 missions, unlock order, every branch, rewards and summaries for every outcome, the newspaper); all 13 run start to finish in the browser harness with no errors. 91 pass.

## Part 26a: the lush painted western (12 Dec 2026)

The look the reference images asked for: fresh green valleys, colourful trees, flower meadows, big white clouds, clear water, snowy peaks and a map you want to look at.

- **Valleys and grass.** The open valley starts greener (`Maps.js` `greenBase`, `greenNoise`), and the terrain shader paints grass and sand smoother and fresher (`Splat.js` `lush`, `paint`, `warm`): less photographic noise, more saturated green, warmer sand. Grass blades are greener with sunlit tips, and flower drifts carry purple, blue, yellow, red and white petals.
- **Trees.** Two maples (puffy multi-cluster crowns) and a white-stemmed birch join the oaks along the river and in the valley, maples in the foothills too. Every maple, birch and flower clump takes its own colour from a palette by drift (red, orange, gold or green maples), so the canopy reads like a painting. Trunks and stems keep their own colour (`aKeep`). Oak, aspen and pine leaves are brighter.
- **Flower meadows.** A new flower-clump plant (daisy, spike, cluster and cup heads) grows in drifts across the valley. You ride through them.
- **Clouds.** `src/world/sky/Cumulus.js`: 48 cumulus clouds of 9 to 18 billboard puffs each, lit by the sun from above, drifting with the wind and wrapping around you, sorted back to front a few times a second. They thin out and turn slate-grey as the weather closes in. One draw call.
- **Sky and air.** Bluer, more saturated day skies and clearer air on fair days (`fogBase` 0.00068), so the mountains stand out.
- **Water.** Clear turquoise shallows and deep blue pools (was tan to dark teal), a little more foam at the banks.
- **Snow.** The snow line comes down 14 m and snow clings to steeper faces, so the Greywind peaks read as white mountains.
- **The painted map.** `src/ui/PaintedMap.js`: the first time the map opens, Ashwater County is photographed from straight above (land, water, roads, rails, towns), tone-mapped like the game with a grade that pulls olive grass toward fresh green, then painted over: exaggerated hill shading from the height grid, the river and lakes in clear water colours, and every tree as a soft crown in its own colour with a shadow. The old parchment's ink lies lightly over it. About a second on a PC; 2048 px on High, 1024 otherwise. A Style button on the map switches back to the plain parchment (remembered).

Fixes found on the way: the map legend's Waypoint row had been swallowed by a comment (Part 25g), and a comment had hidden three weather settings while this part was being written (caught by the weather test). Every changed file was scanned for comments that hide code.

Tests: a new node test (maples, birches and flower drifts in the valley, maples in many colours). 92 pass.

## Part 26b: Falkenrath, the castle town above the great falls (12 Dec 2026)

The castle, the waterfall, the water and the bridge from the reference images, made for Ashwater County.

**The great falls.** The Ashwater now runs broad and calm through the upper valley and pours over a 15 m wide granite lip, dropping about 80 m into a narrow gorge (HeightField.js: the valley ends at a sheer step; the gorge has its own narrow, steep profile for 260 m; Carving.js: a 64 m carved drop, a plunge pool, and banks allowed to stand as cliffs near the falls). New `src/world/Waterfall.js` draws the falls: a curtain of falling water that leaves the lip, curves out like thrown water and never cuts into the cliff behind it, streaks racing down it, fraying into white water lower down; foam churning on the plunge pool; a bigger spray (a rolling cloud, a slow column climbing the cliff, droplets). The steep water cells it replaces are left out of the water surface.

**The castle.** Modelled in Blender (`tools/blender/castle_kit.py` → `assets/buildings/castle.sdk`, 17 parts at two levels of detail): round towers with flared blue slate cones, gilt finials and pennants; the Falcon Tower with its gallery; curtain walls with capped merlons and arrow slits; the gatehouse (vaulted passage, flanking towers, machicolations, a raised portcullis, open oak doors, the Falkenrath arms and banners); the keep (quoins, arched windows on three floors, a hipped slate roof with dormers, four bartizans, chimneys); the great hall (buttresses, pointed windows, a rose window, a bell-cote); a well. It stands on a flat-topped granite crag beside the lip, more than 120 m above the gorge.

**The town.** Twelve half-timbered houses in four designs (stone ground floors, jettied upper floors framed in dark oak with St Andrew's crosses, leaded windows with shutters and flower boxes, steep slate or clay roofs, chimneys; the inn has dormers and an arched door, one house a corner turret), each with its own plaster colour, round a cobbled square with a fountain and its bronze falcon, and along the Greywind road, which now runs through the town and past the castle gate. Townsfolk by day, two of the Count's guards at the gate, iron lamps lit at dusk by the town lighting, windows that glow at night.

**The bridge.** A suspension bridge crosses the gorge in front of the falls from the castle's south terrace to the new Falcon's Lookout on the far rim: stone pylons, a plank deck that sags a little, two main cables, a hanger at every joint, back-stays to anchor blocks. You can walk or ride across (deck and rail colliders).

**New materials** (`tools/blender/castle_materials.py`, baked at 2048 px): blue Welsh slate, terracotta pan tiles, pitch-faced granite courses, cobbles.

**Terrain changes.** Generator version 8. The lumber camp's pass is now level with Falkenrath (the camp sits in a hollow on the pass) so the road climbs gently through the town. Pads can take a fixed height (`padY`). Boulders are no longer scattered on cliff faces.

**Map.** A castle icon on the map and in the legend; Falkenrath, Falkenrath Castle and the Falcon's Lookout can be discovered (and pay their discovery gold).

New system `castle` (`src/town/CastleTown.js`): the parts merged per material into three clusters (castle, town, bridge), each a THREE.LOD; on Low the lighter models everywhere. About 68k triangles near, 39 meshes, 195 colliders.

Tests: a new node test (the kit is whole with two levels of detail and known materials, the materials are baked at the Blender sizes, the layout uses real parts, houses stand apart, the crag is flat and level with the town and the lookout, the falls drop more than 60 m, the castle stands 120 m above the gorge). 93 pass.

## Part 26c: Jade Hollow and the Temple of the Quiet Rain (12 Dec 2026)

The bamboo valley from the user's PhantomForest scene and the Phantom Blade Zero shots, made for Ashwater County.

**The hollow.** North of Mirror Lake, up a new trail that leaves the lake trail and runs round the west shore, the ground opens into a level valley floor ringed by green walls. Chinese miners who worked the Greywind lodes found warm springs there that keep the snow off and the mist hanging, planted bamboo from home round them and built a temple. The data for all of it is in `src/data/jadeHollow.js` (the bowl, the springs, the temple layout, the paved paths and the clearings).

**Terrain.** Generator version 9. HeightField.js digs the bowl (a level floor at 62 m); the generator then caps how steeply the ground may climb within 320 m of the hollow (about 36°, `limitSlopes`: the lower envelope by chamfer passes on the 2 m grid), so the walls are slopes the pines, maples and bamboo can climb and the mist can drape, not bare cliffs. Five warm pools are carved into the floor (`carveSprings`): a big one by the pavilion, a smaller one, and three under the little bridge. Their banks are straight ramps across the shore, so the water meets the ground in a round line instead of the 2 m grid's steps. A road can now be a `branch`: where it leaves another road partway along, it takes that road's height, so the junction stays level.

**Bamboo.** Two new clump species: 12 to 16 culms 9 to 13 m tall from a tight root mat, leaning out and arching at the top, with hanging leaf sprays from a third of the way up and a fan of leaves at each tip, so the grove has a canopy from above too. Each culm is stacked strips of eight internodes, so the node rings stay sharp up close. The vegetation atlas made room for a culm strip and a leaf spray (the cactus and dead bark gave up half their space). The scatter plants about 570 clumps only in the hollow, thick on the floor and thinning up the lower walls, never on the temple ground, the paths or round the pagoda, pavilion and bridge. Both have impostors, so the grove reads from the far ridges.

**The temple.** Modelled in Blender (`tools/blender/temple_kit.py` → `assets/buildings/temple.sdk`, 10 parts at two levels of detail; glazed roof tiles baked by `tools/blender/temple_materials.py`). The hall stands on a stone platform with a balustrade and front steps. It has a verandah of red lacquer columns under painted beams and bracket sets, lattice doors, round lattice windows, a name board, red lanterns under the eaves and a sweeping hip roof with lifted corners. Also built: the gate (four columns, three roofs), plastered walls with tiled caps, two moon gates, a bronze incense burner, six stone lanterns, a hexagonal pagoda of three roofs in green glazed tiles outside the east moon gate, a hexagonal pavilion with benches by the big pool outside the west one, and an arched stone bridge with parapets over the spring brook. The courtyard and the paths are paved. You can climb the hall's steps, walk the verandah, go through the moon gates, cross the bridge and sit in the pavilion (colliders).

**Atmosphere.** The fog thickens while you are down in the hollow (up to 7.5 times at the middle, with a soft green-grey tint), steam rises off the warm pools, bamboo leaves drift down round you, the paper in the lanterns and windows glows from dusk, and the lanterns join the town lighting (the red ones glow red). The hollow's name shows when you come down into it. Keeper Lin tends the courtyard; by day a few people come up from the lake.

**Map.** A temple icon on the map and in the legend; Jade Hollow can be discovered (and pays its discovery gold).

New system `hollow` (`src/world/JadeHollow.js`): the temple merged per material into one THREE.LOD (lighter model past 120 to 170 m, everywhere on Low). About 43k triangles near, 32 meshes, 113 colliders, 12 lanterns. The textured temple is also saved for Blender as `blender/JadeHollow_Temple.blend` (`tools/blender/export_blend.py`).

Tests: a new node test (the kit has every part the layout asks for with two levels of detail and known materials, the tiles are baked at the Blender size, the temple stands on the level floor, the walls rise more than 40 m but stay slopes, the hollow opens toward the lake, the pools are carved, filled and deep enough to wade, bamboo grows thick in the hollow and only there and never on the temple ground, the atlas regions don't overlap, every tree species has an impostor cell, the trail ends on the paved way to the gate). 94 pass.

## Part 26d: the bard of the Singing Stone (12 Dec 2026)

An original folk musician in the mood of the snowy-mountain lyre player from the user's references, made for Ashwater County.

**Sigrun Vik.** A Norwegian timber feller's daughter who cooks at the Greywind Lumber Camp. From eight in the morning until two at night she sits on a rock on the Singing Stone, a new snowy ledge 47 m above the camp (on the map as a landmark), and plays her farmor's tagelharpa, a bowed lyre with horsehair strings. She wears a sheepskin coat and a grey fur mantle with a thick collar, with a storm lantern in the snow beside her that is lit from dusk. She is an NPC like any other (the Spawner brings her; she sits by her schedule), and `src/world/Bard.js` does the rest.

**Playing.** A new upper-body clip (`playLyre`) and hand IK every frame: the lyre stands on her left thigh and leans against her left shoulder, her left hand reaches through its window from behind, and her right hand draws the bow across the strings above the bridge. Each stroke follows the note being played, changing direction with every note.

**The music.** A new sampled instrument in the music bank, `tagelharpa`: a rough bowed saw with a touch of the octave, bow noise and a small box body, with a seamless sustain loop. She plays three tunes of her own (`src/data/bard.js`): The Long Winter (a slow ballad in D minor), Halling from Valdres (a leaping dance) and The Mare's Song (slow and eerie). The open strings drone under every bar. The sound comes from where she sits (HRTF panner) with the mountain's echo, carries about 140 m, and the score falls silent while you can hear her.

**Talking to her.** Ask about the lyre or about her, ask for a tune (slow, dance, or the old song), or ask for stories. The story is the mare: a night visitor who sits on sleepers and drinks their bad dreams. A woman in grey has been seen above the tree line, and Crane, they say, slept badly for years and then one week slept like a child. This is the first word in the game of Somna. It goes into the journal and sets the story flag `heardOfTheMare`; hearing The Mare's Song to the end sets `heardMaresSong`.

**Fixes found on the way.**
- The arm IK (`src/combat/HandIK.js`) reused one vector for two things, so the forearm aimed at a meaningless point. Hands now land exactly where they are sent; this also tightens the left hand on long guns.
- Clouds at night no longer glow magenta. The warm share of the sun colour was extrapolated below the horizon; it is now clamped and fades to moonlight.

New system `bard` (`src/world/Bard.js`), with data in `src/data/bard.js`. Tests: a new node test (the ledge is level, snowy and well above the camp, and she faces the camp; every tune is whole bars of notes the lyre can play over its open-string drone; the instrument renders with a sustain loop; every line of her conversation leads somewhere and each tune can be asked for; the Spawner brings her into the night but not till dawn). 95 pass.

## Part 26e: the 1899 baddies (13 Dec 2026)

Original outlaw women in the spirit of the "baddie" style references (not their likenesses), made in Blender with the people pipeline.

**Lottie Ransome** now has her own model. She has a copper shag (the bob cut choppy, its ends flicked out), round rose-tinted spectacles in gold wire, and a short quilted oxblood leather jacket over a black silk shirt. Below that: black leather trousers in tall boots, a gun belt and a steel chain swinging from her belt to her back pocket. She plays her whole thread in it (Saltmesa, the train raid, noon at the old mission).

**Two outlaw women** for a new role, `outlawwoman`:
- An outlaw in a long leather duster and leather vest, with long black hair and amber spectacles.
- A bounty hunter in a knee-length quilted coat, with a platinum braid and smoked spectacles.

Both have hip chains and tall boots. Every NPC who uses one gets her own face, colours and size, and a hat by chance.
- Lottie's gang at the Stone Arch and her raiders on the Saltmesa Mixed are now men and women.
- So are the bounty hunters she sends down the Saltmesa road, and the Cinder outlaw camp.
- Wanted women on bounty posters now dress like outlaws instead of townswomen.
- Stage.gang takes `roles` to mix a gang.

**New in the people pipeline** (`tools/blender/people.py`):
- `spectacles()`: wire rims, a bridge and temples that follow the head to behind the ears, with tinted lenses (rose, amber or smoke) that bake glossy.
- `hip_chain()`: alternating steel links along a curve round the hip.
- A `quilted` fabric: diamond quilting with stitched seams and puffed pads.
- `shag()`: layers flicked out, choppy ends, the fringe kept.
- `scalp_cap()`: a thin shell in the hair colour under thin long hair, so no skin shows at the crown.

The three are also saved for Blender as `blender/Baddies_1899.blend`.

Tests: the people test now expects Lottie and both outlaw women, resolves Lottie by her seed, and gives the `outlawwoman` role a female model. 95 pass.

