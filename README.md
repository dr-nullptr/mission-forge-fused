> **Note:** There are some known problems in this project that are not fixed yet. Duo to deadline (we did the project through 24 hours only).

# Mission Forge — Fused Edition

Mission Forge is a space mission design game. Define a science objective, build a spacecraft, select an orbit and launcher, then fly the mission and review the debrief. It supports solo play, hot-seat teams, and online rooms for up to four players.

The fused edition includes mission and instrument references, saved design comparison, a first-mission guide, the full **How to use** tutorial, a guided tab tour, and decision-specific debriefs. Every instrument’s **?** button opens a centered, text-only details panel. Instrument cards add or remove payload; instruments can also be dragged to payload slots. Orbit choices use a path diagram because an orbit is not a physical component. Estimates are simplified game values and are labeled as such.

The **How to use** button explains controls, design tabs, team seats, flight playback, and spacecraft tradeoffs. **Tab tour** explains each design tab and returns to the tab you started on. Flight playback can be paused, replayed, stepped, sped up, or scrubbed with the keyboard. Screen-reader announcements follow the selected point in flight; dialogs support keyboard focus and closing. Reduced-motion settings pause automatic playback.

The interface includes a skip link, visible keyboard focus, and keyboard navigation across design tabs. Saved design names are escaped before display, and storage errors are reported when a design cannot be saved.

## Mission and flight features

- **Define your mission:** choose a body, science objective, priority, and adjustable requirements for life, data return, budget, orbit, and science. Objective instruments receive full science weight; unrelated instruments receive reduced weight.
- **Requirements and debrief:** each requirement has a difficulty weight that affects the score multiplier. Failed requirements explain the spacecraft or mission choice that caused them. Preset missions also include science-target checks and stronger life and data thresholds.
- **Mission types:** orbiters use a monthly operating mission. The Comet Dust Flyby has no orbit insertion, observes for a short encounter, and challenges the onboard buffer, compression, and downlink.
- **Live simulation:** the flight advances in daily steps, tracking battery charge, propellant, onboard data, panel degradation, instrument load shedding, and downlink. The report plots these values and includes a zoomed orbit-power view.
- **Spacecraft view:** a generated SVG reflects the selected bus, panels, radio, instruments, attitude control, propulsion, propellant, and launcher fairing. Panels deploy during flight; orbiters show an insertion burn.
- **Team play:** hot-seat roles own parts of the design and have role goals. Online rooms synchronize one shared design, enforce seat ownership and resource allowances, record trade requests and Ready-vote churn, and launch one shared seeded flight. Solo scoring uses decision quality instead of granting team coordination points.
- **Leaderboards and sharing:** design codes include custom mission settings. The optional server leaderboard recalculates submitted flights and separates preset boards by scenario, difficulty, and crew size. Custom boards also separate exact requirement settings. Challenge codes create a board for the same design and seed.
- **Balance checks:** the automated search samples designs at each difficulty and checks default mission pressure and variety among high-scoring architectures.

## Run locally

Node.js is required for online rooms and the shared leaderboard. On the host machine, run:

```sh
npm start
```

Open `http://127.0.0.1:8000` on that machine. Players on other devices on the same network should open the host machine’s LAN address with port `8000`, for example `http://192.168.1.20:8000`. Set `PORT` to select another port. The server uses only Node.js built-in modules; there are no package dependencies or build step.

Create a room from a multiplayer mission screen and share its six-character code. A room supports at most four seats. A disconnected seat remains reserved for one minute so its player can reconnect. Rooms and their shared design live in server memory and expire after four hours; they are not a persistent account service. The original host can reset the room or start another shared flight. If the server is unavailable, use **Use hot-seat copy** or return to the mission screen and play on one device.

Opening `index.html` directly works for local solo or hot-seat play, but browser file mode cannot provide online rooms or server scores. Reference photos and fonts load from their source URLs and need an internet connection; the game interface itself has no external runtime dependency.

Server-verified scores are stored in `scores.json` beside `server.js`. On a read-only host the board remains in memory for that server run. Set `MF_SCORE_FILE` to use another JSON file path.

## Checks

Run all model, room-server, and balance-search checks with:

```sh
npm test
```

The balance search is deterministic and samples hundreds of candidate designs at each difficulty. It checks multiple distinct high-scoring architectures and limits how often one orbit dominates that sample; it is a regression check, not proof that every possible design has been searched.

## Project files

- `index.html` — page shell and browser script order
- `src/styles.css` — responsive layout, panels, spacecraft and telemetry styling
- `src/data.js` — bodies, scenarios, objectives, parts, orbits, launchers, difficulty, and team roles
- `src/fusion.js` — mission and instrument references, photos, comparisons, and learning center
- `src/model.js` — mission calculations, design checks, daily flight simulation, scoring, and debrief
- `src/home-workspace.js` — home screen, objective and requirements editor, online rooms, and design workspace
- `src/flight-report.js` — launch checks, flight playback, telemetry charts, leaderboards, and report
- `src/a11y.js` — dialog focus handling and safe text escaping
- `server.js` — dependency-free static server, synchronized rooms, score verification, and leaderboard
- `tests/` — model, room-server, and balance checks
