# WreckWorks — a physics sandbox game

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/choirunconslet-boop/physics-sandbox-entry-v2/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/choirunconslet-boop/physics-sandbox-entry-v2/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

Build it. Break it. Build it better. WreckWorks is a complete 2D physics
sandbox that runs offline in a desktop browser from static files — no
network requests, no libraries, no build step. An entry for the make.fun
bounty [Make the best physics sandbox game](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300).

## How to play

Open `game/index.html` in desktop Chrome (or serve `game/` with
`node serve.ts` and open http://localhost:8080).

- **Grab** any part with the mouse and drag it — fling it to throw it.
- **Ball, Crate, Plank**: pick the tool, then drag on the yard to aim
  and release to throw the part. Scroll wheel changes the size.
- **Balloon**: click to release a balloon that floats up and drifts
  with the wind. **Bomb**: click to blast parts apart. **Erase**: click
  a part to remove it.
- **Materials matter**: Steel is heavy, Rubber bounces, Ice slides,
  Wood is the all-rounder, Balloons float up.
- **Gravity and Wind sliders**: turn gravity down for moon physics, up
  for heavy drops; wind pushes balloons and light parts around.
- **Scenes**: Open Lot, Tower Topple, Gap Bridge, Domino Run,
  Avalanche Slope.
- **Keys**: 1–7 tools · Space pause · G gravity · C clear · R reset
  scene · M mute.

## Challenges

Each scene has a goal worth +100 points:

- **Tower Topple** — knock 8 of the 10 tower blocks flat or off the pad.
- **Domino Run** — topple all 13 dominoes in one run.
- **Gap Bridge** — lay planks across both gaps on their ledges, then
  roll the steel ball to the red flag.

## What I built

- `game/src/engine.js` — a 2D rigid-body engine written from scratch for
  this game: circles and boxes, gravity, SAT collision with a proper
  two-point contact manifold, sequential-impulse solving with friction
  and restitution (including the rotational effective mass, so stacks
  stand instead of exploding), warm starting, sleeping bodies, and
  radial blasts.
- `game/src/scenes.js` — the materials and the five scenes.
- `game/src/goals.js` — the three +100 goals and how progress is measured.
- `game/src/render.js` — all art drawn in code (sky, hills, materials,
  particles, screen shake); no image assets.
- `game/src/sound.js` — impact thuds and win chimes synthesized with
  WebAudio; no audio files.
- `game/src/controls.js` — mouse grab-and-fling, slingshot spawning, erase,
  bombs, keyboard shortcuts.
- `game/src/main.js` — the game loop, toolbar wiring, and the screenshot
  mode (`?shot=cover|tower|bridge|domino&seed=1`) that builds a scene,
  runs it, and freezes it at its best moment.
- `main.ts` — the entry program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library.
- `screenshots/` — four real renders of the game's own code, taken in
  headless Chrome: the lot mid-blast, the tower toppled, the bridge
  crossed, and the domino run complete.

## Screenshots

1. `1-cover.jpg` — the open lot mid-blast, parts in the air.
2. `2-tower.jpg` — the tower toppled, +100 scored.
3. `3-bridge.jpg` — the steel ball rolling the plank bridge, 71% across.
4. `4-domino.jpg` — all 13 dominoes down, +100 scored.
