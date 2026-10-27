# Sundown Trail

An original open-world western for Android, iOS and desktop browsers, inspired by the feel of Red Dead Redemption 2 and built part by part with Claude. Everything (models, animation, effects, sound, music) is generated in code.

**Status:** Part 0, the foundation. You can walk a placeholder cowboy around a test ground, and use menus, settings, saves, touch controls and the debug tools. The world arrives in Part 1.

## Run it

1. Open a terminal in this folder and run `python3 -m http.server 8000` (on Windows: `python -m http.server 8000`).
2. Visit `http://localhost:8000`. The first load needs internet, because Three.js and the Rye font come from a CDN.
3. On your phone, connect to the same Wi-Fi and open `http://<your-laptop-IP>:8000` (`ipconfig` shows the IP on Windows). Hold the phone sideways.

Double-clicking `index.html` won't work: browsers block ES modules on `file://` pages.

Useful extras:

- `http://localhost:8000/?debug=1` shows an FPS and draw-call overlay, the tuning panel (F1 or the Tune button) and console helpers such as `__game.debug.teleport(20, 8)` and `__game.debug.giveMoney(50)`.
- `http://localhost:8000/tests/test-core.html` drops you straight onto the test ground with debug tools on. Nothing there is saved.

## Controls in Part 0

| Action | Keyboard and mouse | Touch | Gamepad |
| --- | --- | --- | --- |
| Look | Click the view, then move the mouse | Drag on the right half | Right stick |
| Move | WASD | Joystick on the left half | Left stick |
| Sprint | Shift | Push the joystick to its edge | L3 |
| Jump | Space | Jump button | A |
| Crouch | Ctrl | Crouch button | B |
| Interact | E | Context button | X |
| Pause | Esc or P | Pause button | Start |

All keys can be rebound in Settings.

## Building the next parts

Put `GAME_BIBLE.md` in this folder: download the GAME_BIBLE.md tab of the build-kit doc as Markdown. Then follow the build kit: one part per chat, extract each part's zip over this folder, test, append the PROGRESS entry and commit.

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
src/characters/Player.js  placeholder player; Part 4 replaces it
tests/                    test pages per part, plus Node unit tests in tests/node
```
