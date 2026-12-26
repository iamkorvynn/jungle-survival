# Jungle Survival

A first-person survival game in a realistic, code-only 3D jungle. Your plane
went down by a river deep in the rainforest. Rescue comes at dawn on the
fourth day — survive three days and three nights.

No models, no texture files, no audio files: every texture is drawn in code
(canvas/shader) and every sound is synthesized with WebAudio.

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
  Best days survived is saved in your browser.

Each day lasts about 3 minutes: dawn, morning, midday, afternoon, dusk,
night. The ancient ruins north-west of the clearing are worth finding.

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
| Mute | M or 🔊 button | 🔊 button |

## Run

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

Live version: https://iamkorvynn.github.io/jungle-survival/

## Structure

- `index.html` — page shell, HUD, start/end screens
- `css/styles.css` — styles
- `js/app.js` — jungle world, survival systems, predator, day/night cycle
- `js/three.min.js` — three.js (vendored)

## Rendering techniques

Displaced terrain with procedural moss/dirt/rock shading, alpha-cut foliage
cards (canopy, palm fronds, ferns, banana leaves, vines), instancing in the
thousands (trees, grass, flowers, rocks), soft shadows, backlit subsurface
glow, planar river reflection with animated flow normals, volumetric mist and
god-ray shafts, emissive + bloom for campfire, fireflies and predator eyes.
Quality scales down automatically on weak/software GPUs.
