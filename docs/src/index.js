// Public API. See README.md for scope: real-time animated rivers/lakes with a flow/wave
// shader, a depth-tint gradient near shorelines, calm-vs-flowing, and a frozen material swap
// for seasonal ice cover. Flooding, full hydrology events and Weather/Wildlife integration are
// out of scope for v1 (tracked in README > Vision > Future work).
export { VERSION, WATER_TYPES, FLOW_STATES, FLOW_PRESETS, resolveSpec, buildWater, buildWaveFieldForSpec, updateWater, setFlowState, setIceCover } from './water.js';
export { buildWaveField, waveHeight, WAVE_COUNT } from './waves.js';
