// GLSL source, shared by the water (animated) and ice (static) materials.
// Kept as plain strings (no bundler / .glsl loader needed) so this runs unmodified in a browser
// via an import map, same as the rest of the AvioWeave family.
import { WAVE_COUNT } from './waves.js';

// cheap 2D value noise, used for the flow-detail ripple and the ice crack pattern -- no image
// textures are downloaded, matching the rest of the family's "paint it in code" convention.
export const NOISE_GLSL = `
float avwHash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float avwNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float a = avwHash(i), b = avwHash(i + vec2(1.0, 0.0));
  float c = avwHash(i + vec2(0.0, 1.0)), d = avwHash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}
float avwFbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * avwNoise(p); p *= 2.02; a *= 0.5; }
  return s;
}`;

export const WATER_VERTEX = `
uniform float uTime;
uniform float uWaveDirs[${WAVE_COUNT * 2}];
uniform float uWavelengths[${WAVE_COUNT}];
uniform float uSpeeds[${WAVE_COUNT}];
uniform float uAmplitudes[${WAVE_COUNT}];
uniform vec2 uFlowDir;
uniform float uFlowAlign;
attribute float shoreDist;
varying float vShoreDist;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec2 vUv2;

void main() {
  vUv2 = uv;
  vShoreDist = shoreDist;
  vec3 pos = position;
  float dHdx = 0.0, dHdz = 0.0, h = 0.0;
  for (int i = 0; i < ${WAVE_COUNT}; i++) {
    vec2 d = vec2(uWaveDirs[i * 2], uWaveDirs[i * 2 + 1]);
    float align = uFlowAlign > 0.0 ? max(dot(d, uFlowDir), 0.2) : 1.0;
    float amp = uAmplitudes[i] * (1.0 - uFlowAlign + uFlowAlign * align);
    float k = 6.28318530718 / uWavelengths[i];
    float phase = k * (d.x * pos.x + d.y * pos.z) + uTime * uSpeeds[i];
    h += amp * sin(phase);
    float dcos = amp * k * cos(phase);
    dHdx += dcos * d.x;
    dHdz += dcos * d.y;
  }
  pos.y += h;
  vNormal = normalize(vec3(-dHdx, 1.0, -dHdz));
  vec4 world = modelMatrix * vec4(pos, 1.0);
  vWorldPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const WATER_FRAGMENT = `
${NOISE_GLSL}
uniform vec3 uShallowColor;
uniform vec3 uDeepColor;
uniform vec3 uFoamColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec2 uFlowDir;
uniform float uFlowSpeed;
uniform float uTime;
varying float vShoreDist;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec2 vUv2;

void main() {
  vec3 n = normalize(vNormal);
  // fine scrolling ripple detail: river/flowing water visibly streams along uFlowDir,
  // calm water barely drifts (uFlowSpeed is near zero for the "calm" preset).
  vec2 flowUv = vUv2 * 40.0 - uFlowDir * uTime * uFlowSpeed;
  float ripple = avwFbm(flowUv) - 0.5;
  n = normalize(n + vec3(ripple * 0.35, 0.0, ripple * 0.35));

  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float fresnel = pow(1.0 - clamp(dot(viewDir, n), 0.0, 1.0), 3.0);
  float depthT = smoothstep(0.0, 1.0, vShoreDist);
  vec3 base = mix(uShallowColor, uDeepColor, depthT);
  float foam = smoothstep(0.08, 0.0, vShoreDist) * (0.6 + 0.4 * avwNoise(vUv2 * 60.0 + uTime));
  vec3 color = mix(base, uSkyColor, fresnel * 0.55);
  float spec = pow(max(dot(reflect(-uSunDir, n), viewDir), 0.0), 60.0);
  color += uSunColor * spec * 0.8;
  color = mix(color, uFoamColor, clamp(foam, 0.0, 1.0));
  gl_FragColor = vec4(color, 1.0);
}`;

export const ICE_VERTEX = `
varying vec2 vUv2;
varying float vShoreDist;
attribute float shoreDist;
void main() {
  vUv2 = uv;
  vShoreDist = shoreDist;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Frozen state: a static, non-animated material (no uTime term at all) -- the one "simple
// frozen material swap" the v1 scope calls for. Still procedural: a value-noise crack pattern
// and a pale blue-white tint, not a flat colour fill.
export const ICE_FRAGMENT = `
${NOISE_GLSL}
uniform vec3 uIceColor;
uniform vec3 uCrackColor;
varying vec2 vUv2;
varying float vShoreDist;
void main() {
  vec2 p = vUv2 * 26.0;
  float cells = avwFbm(p);
  float cracks = abs(fract(cells * 3.3) - 0.5);
  float line = smoothstep(0.0, 0.03, cracks);
  float shade = 0.85 + 0.15 * avwNoise(p * 2.3);
  vec3 color = mix(uCrackColor, uIceColor * shade, line);
  color = mix(color * 0.9, color, smoothstep(0.0, 1.0, vShoreDist));
  gl_FragColor = vec4(color, 1.0);
}`;
