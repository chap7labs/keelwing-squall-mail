# keelwing-squall-mail

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/chap7labs/keelwing-squall-mail/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/chap7labs/keelwing-squall-mail/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**KEELWING** is a zero-network, retro-nautical 3D twin-engine flying-boat game rendered on HTML5 Canvas (`1280×720` scaled cabinet) with procedural Web Audio propeller synthesis. Race an advancing coastal squall wall across multi-leg relay sorties: skim below `120 ft` in ground effect for `-28%` fuel burn and sea-spray cushion, or climb above gale shear and ridge downdrafts at higher fuel cost before flaring into harbor slipways.

## Core Systems & Content Breadth

- **36 Sorties · 6 Biomes × 6 Weather Rules · 3 Aircraft · 108 Legs:**
  - **6 Biomes:** `Amber Atoll`, `Basalt Archipelago`, `Fjord Sound`, `Glacier Channel`, `Volcanic Caldera`, and `Monsoon Delta`.
  - **6 Weather Rules:** `Clear Calm`, `Squall Wall`, `Crosswind Gusts`, `Heavy Mail` (`+22%` airframe mass), `Night Beacon Run`, and `Thermal Updrafts`.
  - **3 Twin-Engine Seaplanes:** `Keelwing Mk.I` (balanced Nordic postal boat), `Petrel S-4` (nimble sea-rescue skimmer), and `Albatross H-8` (heavy long-range tanker).
  - **4 Objective Types Across 108 Legs:** `Mail Ring Relay`, `Sea Rescue Hoist`, `Archway Beacon`, and `Harbor Slipway` PAPI flare landing.
- **Ground-Effect & Squall Telemetry:** Real-time aerodynamic lift/drag/fuel physics, localized hull collision & damage states, six-pack analog cockpit deck + compass tape, and an interactive Nautical Chart & Sortie Debrief (`[P]`).

## Controls

- **Pitch (Nose Down / Up):** `W` / `S` (or Right-Click toggle mouse yoke)
- **Bank / Roll:** `A` / `D` or `Left` / `Right`
- **Rudder Yaw:** `Q` / `E`
- **Throttle:** `ArrowUp` / `Shift` / `=` (up) · `ArrowDown` / `Ctrl` / `-` (down)
- **Flaps (`0°` / `15°` / `30°`):** `F` or `B`
- **Airbrake:** `V`
- **Camera View:** `C`
- **Mail Drop / Rescue Hoist:** `Space`
- **Nautical Chart & Debrief:** `P` or `Tab`
- **Reset Sortie / Mute SFX:** `R` / `M`

## Architecture (`game/src/`)

- `game/index.html`, `game/styles.css`, `game/src/main.js` — `1280×720` stage, fixed-cap RAF loop, HUD/instrument wiring
- `game/src/data/` — `airframes.js`, `biomes.js`, `weatherRules.js`, `sortieCatalog.js`
- `game/src/engine/` — `flightPhysics.js`, `squallSystem.js`, `collisionDamage.js`, `cameraRig.js`, `sortieState.js`
- `game/src/input/` — `pilotInput.js`
- `game/src/render/` — `projection3d.js`, `terrainMesh.js`, `aircraftModel.js`, `skyWeather.js`, `worldRenderer.js`, `instrumentPanel.js`, `chartDebriefView.js`
- `game/src/audio/` — `propAudio.js`
- `main.ts` & `vendor/makefun-game.ts` — deterministic `dossier.json` packager
- `serve.ts` — local static server on `127.0.0.1:8080`

## Run it

```sh
node serve.ts
```

To build the deterministic submission dossier locally:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
