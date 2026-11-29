# AGENT.md — WreckWorks entry notes

## What this is

A make.fun bounty entry for "Make the best physics sandbox game"
(`best-physics-sandbox-game-20261129-0300`, $100, program/v1 harness).
The game is `game/` (static files, no network), the entry program is
`main.ts`, the vendored library is `vendor/makefun-game.ts` (kit copy,
unchanged). This is a REBUILD: the first attempt's session began before
the competition opened, so its transcripts fail thinking_in_window. This
repo was built fresh in a session that started after the opening.

## How to run it

- Play: `node serve.ts` → http://localhost:8080 (serves `game/`).
- Hand in locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
  (writes `out/game`, `out/screenshots`, `out/dossier.json`).
- Screenshots: `shots.json` lists the four shots; each is a real render
  taken in headless Chrome via Playwright (`?shot=cover|tower|bridge|domino&seed=1`,
  frozen at its best moment). Script: `~/workspace/makefun/wreckworks-shots.py`.

## Physics notes (earned the hard way)

- The impulse solver MUST use the rotational effective mass at the contact
  point (`invMass + invInertia * (r x n)^2`). With bare translational mass
  only, off-centre contacts kick far too hard and a 10-block tower explodes.
- Box–box needs a proper two-point contact manifold (reference-face /
  incident-face clipping). A single corner contact spins a resting box off
  its stack; two contacts hold it upright.
- `supportFace` must consider all FOUR face normals (±x, ±y). With only
  +x/+y, a downward axis picks the wrong face and the clip returns zero
  contacts — bodies fall straight through the floor.
- The manifold penetration sign: points behind the reference face plane
  (inside the reference box) have `sep = refOffset - dot(p, refAxis) >= 0`.
  Flipped, no contact is ever kept and everything tunnels.
- `circleBox`'s normal must point from the box to the circle, and the
  `collide()` dispatcher must flip it only when the circle is A. Flipped
  the wrong way, circles sink 50px into the ground and rest there.
- A deep SAT overlap flips the minimum axis: once a box sinks deeper than
  its own width into a big static box, the solver pushes it sideways
  instead of up. Keep penetrations small (2 substeps, position
  correction every substep) so the axis never flips.
- Warm starting carries the NORMAL impulse forward; the friction cap
  follows the current step's accumulated normal impulse.
- A rolling ball's contact friction is sliding friction until the ball
  spins up: keep angular damping light (0.15/s, not 0.6/s) or balls
  decelerate from 850 to 0 in ~250px instead of rolling.
- Pushing the BASE block of a loaded tower fights the whole tower's
  ground friction (friction force ~ μ × total weight) — the pair stops
  after ~24px. A mid-height hit topples the tower; a base shove does not.
- A plank laid flat on top of two supports sits 14px proud, and a ball
  rolling at 200–400 px/s bounces off that 14px step (only 500+ px/s
  climbs it). The bridge therefore rests its planks on LEDGES set 14px
  below the cliff tops, so the plank top is flush with the cliffs — and
  the plank must be exactly gap-length (180px) so its ends never overlap
  the cliff/pier bodies, or the solver pops it up off the ledges.
- Dominoes and slope piles must be placed by their lowest corner / the
  slope surface normal, never by absolute height: a domino spawned sunk
  39px into the floor flips the SAT axis and falls through it.

## Structure

- `game/src/engine.js` — engine (bodies, SAT, solver, sleep, blasts).
- `game/src/scenes.js` — materials + five scenes.
- `game/src/goals.js` — the three +100 goals.
- `game/src/render.js` — canvas drawing + particles.
- `game/src/sound.js` — synthesized WebAudio sounds (unlocked on first
  user gesture; never created before one, or Chrome logs autoplay warnings).
- `game/src/controls.js` — mouse/keyboard tools.
- `game/src/main.js` — loop, UI wiring, screenshot mode.
