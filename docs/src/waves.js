// Deterministic wave-field generation: a small set of directional sine components whose
// direction, wavelength, speed and amplitude are derived from the seed, so the same input
// always produces the same water surface (and a different seed gives visibly different water).
import { mulberry32 } from './rng.js';

export const WAVE_COUNT = 4;

// amplitude budget: the sum of every component's amplitude must never exceed maxWaveHeight,
// so callers can reason about worst-case surface displacement.
export function buildWaveField(seed, maxWaveHeight) {
  const rnd = mulberry32(seed >>> 0);
  const dirs = [];
  const wavelengths = [];
  const speeds = [];
  const weights = [];
  let weightSum = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const baseAngle = (i / WAVE_COUNT) * Math.PI * 2;
    const angle = baseAngle + (rnd() - 0.5) * (Math.PI / WAVE_COUNT);
    dirs.push([Math.cos(angle), Math.sin(angle)]);
    wavelengths.push(4 + rnd() * 18); // metres, 4-22m chop-to-swell range
    speeds.push(0.4 + rnd() * 1.4); // rad/s multiplier
    const w = 0.35 + rnd() * 0.65;
    weights.push(w);
    weightSum += w;
  }
  const amplitudes = weights.map((w) => (w / weightSum) * maxWaveHeight);
  return { dirs, wavelengths, speeds, amplitudes };
}

// Height-field evaluation used by both the geometry bounds check and the parity test
// (the real-time version of this runs per-vertex in the vertex shader, see shaders.js).
export function waveHeight(field, x, z, t, flowDir, flowAlign) {
  let h = 0;
  for (let i = 0; i < field.dirs.length; i++) {
    const [dx, dz] = field.dirs[i];
    const align = flowAlign > 0 ? Math.max(dx * flowDir[0] + dz * flowDir[1], 0.2) : 1;
    const amp = field.amplitudes[i] * (1 - flowAlign + flowAlign * align);
    const k = (Math.PI * 2) / field.wavelengths[i];
    h += amp * Math.sin(k * (dx * x + dz * z) + t * field.speeds[i]);
  }
  return h;
}
