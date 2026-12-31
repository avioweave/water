# Credits

- **three.js** (MIT, (c) 2010-2024 three.js authors) -- vendored for the demo in `docs/vendor/`
  (`three.module.min.js` r170, `OrbitControls.js`); licence in `docs/vendor/three-LICENSE`. The
  library itself only peer-depends on `three`.
- **Water surface, flow ripple and ice crack pattern:** no images or textures are downloaded.
  Every visual is computed in GLSL at render time by [`src/shaders.js`](../src/shaders.js):
  a directional sine-wave height field (`src/waves.js`) for the vertex displacement, a value-noise
  flow-detail ripple for the calm/flowing look, and a value-noise crack pattern for the frozen
  material. Shoreline depth tint uses a per-vertex `shoreDist` attribute (distance to the nearest
  edge), not an image gradient.
- No brand logos, trademarks or real-world place names are used.
