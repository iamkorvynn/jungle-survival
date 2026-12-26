# Jungle Survival

A first-person survival game in a realistic, code-only 3D jungle. Your plane
went down by a river deep in the rainforest. Rescue comes at dawn on the
fourth day — survive three days and three nights.

No models, no texture files, no audio files: every texture is drawn in code
(canvas/shader) and every sound is synthesized with WebAudio.

**Play:** https://jungle-survival-cyan.vercel.app (landing + leaderboard) ·
direct game at `/play.html`

## How to play

- **Gather** berries from red-glowing bushes, wood from fallen logs, stone
  from piles, leaves from banana plants. Drink from the river.
- **Eat** berries raw (Q) or cook them at a campfire for a bigger boost.
- **Build** a campfire (3 wood + 2 stone) before dark, and a shelter
  (6 wood + 4 leaves) to recover health.
- **At night** a jaguar stalks the dark. It will not enter firelight —
  stay near your fire, keep it fed with wood, and don't wander.
- Watch for snakes near the river. Hunger and thirst drain constantly;
  empty bars drain health.
- **Win:** reach dawn of day 4. **Lose:** health hits zero.

Each day lasts about 3 minutes: dawn, morning, midday, afternoon, dusk,
night. The ancient ruins north-west of the clearing are worth finding.

## Leaderboard & scoring

Score = (days survived × 1,000) + seconds alive + 5,000 win bonus, multiplied
by difficulty (Easy 0.8×, Normal 1×, Hard 1.5×). Scores are submitted under
your chosen name to a public leaderboard (All-time / Today, top 50) served by
a Cloudflare Worker + KV (`leaderboard-worker/`), which validates ranges and
computes the score server-side.

Also in game: pause menu (Esc/P) with quality/sensitivity/mute settings,
difficulty select, achievements, best score, and share-score.

## Controls

| Action | PC | Touch |
| --- | --- | --- |
| Move | WASD / arrow keys | Left joystick |
| Look | Mouse (click to lock) or drag | Drag right side |
| Sprint | Hold Shift (uses stamina) | Sprint toggle |
| Gather / drink / cook / stoke | E (when prompt shows) | ✋ button |
| Eat berry | Q | Eat berry button |
| Build campfire | 1 or button | Campfire button |
| Build shelter | 2 or button | Shelter button |
| Pause / settings | Esc or P | ⏸ button |
| Mute | M or 🔊 button | 🔊 button |

## Run locally

```bash
python3 -m http.server 8000
# landing: http://localhost:8000/   game: http://localhost:8000/play.html
```

## Structure

- `index.html` — landing page (hero, live leaderboard, features, FAQ)
- `play.html` — the game page (HUD, start/pause/end screens)
- `css/landing.css`, `css/styles.css` — styles
- `js/landing.js` — landing behaviour; `js/leaderboard.js` — leaderboard client
- `js/app.js` — jungle world, survival systems, predator, day/night cycle
- `js/three.min.js` — three.js (vendored)
- `leaderboard-worker/` — Cloudflare Worker + KV leaderboard API
- `assets/shots/` — screenshots captured from the game
- `manifest.webmanifest` — installable PWA metadata

## Rendering techniques

Displaced terrain with procedural moss/dirt/rock shading, alpha-cut foliage
cards (canopy, palm fronds, ferns, banana leaves, vines), instancing in the
thousands (trees, grass, flowers, rocks), soft shadows, backlit subsurface
glow, planar river reflection with animated flow normals, volumetric mist and
god-ray shafts, emissive + bloom for campfire, fireflies and predator eyes.
Quality scales down automatically on weak/software GPUs, with manual
Auto/High/Low in the pause menu.
