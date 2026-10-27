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
