# AvioWeave Water

<img src="icon.svg" width="72" height="72" alt="icon" align="right">

Real-time animated water surfaces for three.js: a flow/wave shader for rivers and lakes, a
depth-tint gradient near shorelines, calm-vs-flowing states, and a seasonal ice-cover material
swap. No images or textures are downloaded — the waves, the flow ripple and the ice crack
pattern are all computed in GLSL at render time (see [docs/CREDITS.md](docs/CREDITS.md)).

Part of the [AvioWeave](https://github.com/avioweave) family.

Status: **0.1.0**, public on GitHub. [Live demo](https://avioweave.github.io/water/).

## Quick start

```html
<script type="importmap">{ "imports": { "three": "https://unpkg.com/three@0.170.0/build/three.module.js" } }</script>
<script type="module">
import * as THREE from 'three';
import { buildWater, updateWater, setFlowState, setIceCover } from './src/index.js';

const lake = buildWater({
  type: 'lake', width: 70, length: 70, seed: 7, maxWaveHeight: 0.6, flowState: 'calm',
});
scene.add(lake);

// each frame: advance the wave animation (a no-op while frozen)
updateWater(lake, clockSeconds);

// toggle calm vs flowing without rebuilding the mesh
setFlowState(lake, 'flowing');

// seasonal ice cover: swaps to a static, procedural frozen material
setIceCover(lake, true);
</script>
```

Run the demo locally from the repo root: `python3 -m http.server 18742 --directory docs --bind 127.0.0.1`,
open http://127.0.0.1:18742/ (WebGL 2 needed). It has water type (lake/river), seed, wave height,
flow state (calm/flowing) and an ice-cover toggle.

## API

### `buildWater(input) → THREE.Mesh`

| Field | Type | Default | Notes |
|---|---|---|---|
| `type` | `lake` \| `river` | `lake` | Only affects which defaults/flow direction the caller typically pairs with a given footprint size; both share the same shader. |
| `width`, `length` | metres | 60, 120 | Local flat rectangle; rivers are usually set long and narrow, lakes square-ish. |
| `flowDir` | `[x, z]` | `[0, 1]` | Normalized automatically; the direction the "flowing" state's current and ripple scroll toward. |
| `seed` | integer | 1 | Deterministic: same `seed` + `type` always produces the same wave field (directions, wavelengths, speeds, amplitudes). |
| `maxWaveHeight` | metres | 0.6 | Hard budget: the sum of every wave component's amplitude never exceeds this (see `test/water.test.mjs`). |
| `flowState` | `calm` \| `flowing` | `calm` | Calm is mostly omnidirectional chop with little drift; flowing biases the waves toward `flowDir` and visibly streams the surface ripple downstream. |
| `frozen` | boolean | `false` | Builds already showing the ice material. |
| `shallowColor`, `deepColor`, `foamColor`, `iceColor`, `crackColor`, `skyColor`, `sunColor`, `sunDir` | colours/vector | sensible defaults | Passed straight to the shader uniforms. |
| `shoreBand` | metres | 6 | Distance over which the depth tint and foam fade in near the edge. |
| `resolution`, `maxSegmentsPerAxis` | metres, integer | 1.2, 160 | Controls mesh subdivision / triangle budget for large water bodies. |

### `updateWater(mesh, timeSeconds)`
Advances the wave animation. A no-op while the mesh is frozen (ice doesn't move).

### `setFlowState(mesh, 'calm' | 'flowing')`
Switches calm ↔ flowing live, without rebuilding geometry.

### `setIceCover(mesh, frozen)`
Swaps the mesh's material between the animated water shader and the static, procedural ice
material (a value-noise crack pattern) — a true material swap, not a paused animation.

## Vision

- **Shipped in v1:** rivers and lakes, flow/wave shader with calm-vs-flowing states, depth tint
  near shorelines, and a seasonal ice-cover material swap (this repo, above).
- **Future work (out of scope for v1, tracked here so it isn't lost):**
  - Ponds and the ocean as distinct presets/scales built on the same shader.
  - Wake and reflection (a real screen-space or planar reflection, beyond the current fresnel/sky
    approximation), and current-driven object drift (floating debris, boats).
  - Hydrology events: seasonal flooding (and its effect on roads/low bridges), drought levels
    affecting visible water extent, tied into [Weather](https://github.com/avioweave/weather)'s
    seasonal/event system.
  - Feeding Weather's thermal/ridge-lift work over water, and
    [Wildlife](https://github.com/avioweave/wildlife)'s fish habitat.
  - Non-rectangular shorelines (arbitrary footprint polygons, like `avioweave/buildings`' footprint
    input) instead of today's rectangle-with-edge-distance depth tint.
