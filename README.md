# Emberfall Vale

[![make.fun](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/c/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/feralberry6216-design/survival-game/rank.svg)](https://make.fun/c/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/feralberry6216-design/survival-game/reward.svg)](https://make.fun/c/best-survival-game-20261130-2200)

An entry for [make.fun's best survival game bounty](https://make.fun/c/best-survival-game-20261130-2200): an original 2D top-down survival game that runs offline in a desktop browser from its own static files — no libraries, no network, no build step.

## The game

Ash the wanderer wakes in Emberfall Vale, a seeded valley of ember trees, rock fields, berry bushes and a pond. Gather by day, build a fire before dark, and survive five nights.

- **Gather & craft** — chop ember trees (wood), mine rocks (stone), pick berries, cut grass (fiber). Build a **campfire** (3 wood, 2 stone) whose light keeps wolves back and heals you, a **torch** (1 wood, 1 fiber) for a lantern glow, and a **shelter** (5 wood, 3 fiber) for faster healing. Resources regrow, so the vale never runs dry.
- **Day & night** — 150 seconds of light, 90 of dark, with a sun/moon dial in the HUD. Rain comes and goes on a seeded schedule and makes the night cold bite harder.
- **Threat** — wolves spawn at dusk (2 on night 1, more each other night, up to 5), chase you, and bite for 8. They circle outside campfire light, snarling. The hatchet kills one in two swings; a slain wolf drops meat.
- **Hunger & cold** — hunger drains day and night; empty hunger drains health. At night away from fire or shelter, the cold drains health too. Eat berries (Q) or meat to stay alive.
- **Win / lose** — survive all five nights to see the dawn of day six; death by wolves, hunger or cold ends the run with the cause named.

## Controls

| Key | Action |
| --- | --- |
| WASD / arrows | Walk |
| Click / Space | Gather & fight (hatchet swing) |
| Q | Eat a berry or meat |
| 1 / 2 / 3 | Build campfire / torch / shelter |
| P | Pause |
| M | Mute |

## Feel

Pre-rendered mottled terrain, swaying ember trees, drifting campfire embers, floating pickup text, night lighting with radial light cut-outs around fire, lantern and shelter, rain streaks, a vignette, Y-sorted drawing, and a full HUD (health/hunger bars, day dial, objective, 5-slot inventory, craft hints that light up when affordable). All sound is synthesized WebAudio: chops, pickups, eating, hurt, wolf howls, a craft jingle, fire crackle, a pentatonic pluck by day and a low drone at night. No audio files.

## Play it

```sh
node serve.ts   # serves game/ on http://localhost:8080
```

Or open `game/index.html` from any static server. Screenshots are staged scenes of the real game (`?shot=day|night|shelter|title&seed=1`) driven by a scripted autopilot through the real rules.

## Layout

- `game/` — the playable game: `index.html`, `style.css`, `src/` (`config.js`, `random.js`, `audio.js`, `input.js`, `world.js`, `render.js`, `shots.js`, `main.js`)
- `screenshots/` — four real renders of the game's own code (the first by name is the cover)
- `main.ts` — the hand-in program (Node 22): copies `game/` and `screenshots/` to `/output` and writes `dossier.json` with `vendor/makefun-game.ts`
- `vendor/makefun-game.ts` — the kit's copy, unchanged
- `LICENSE` — MIT

## License

MIT — see `LICENSE`.
