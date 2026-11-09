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
