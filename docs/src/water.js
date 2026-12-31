// Core builder: a real-time animated water plane (flow/wave shader), a depth-tint gradient
// near shorelines, and a calm/flowing/frozen state model. See README.md for scope & vision.
import * as THREE from 'three';
import { buildWaveField, WAVE_COUNT } from './waves.js';
import { hashSeed } from './rng.js';
import { WATER_VERTEX, WATER_FRAGMENT, ICE_VERTEX, ICE_FRAGMENT } from './shaders.js';

export const VERSION = '0.1.0';
export const WATER_TYPES = ['lake', 'river'];
export const FLOW_STATES = ['calm', 'flowing'];

// calm: mostly omnidirectional chop, near-zero drift. flowing: waves bias toward the flow
// direction and the surface ripple visibly streams downstream -- this is the literal
// "calm vs flowing" toggle the v1 scope asks for.
export const FLOW_PRESETS = {
  calm: { flowAlign: 0.15, flowSpeed: 0.03, ampScale: 0.55 },
  flowing: { flowAlign: 0.8, flowSpeed: 0.35, ampScale: 1.0 },
};

const DEFAULTS = {
  width: 60,
  length: 120,
  type: 'lake',
  seed: 1,
  maxWaveHeight: 0.6,
  shoreBand: 6,
  flowState: 'calm',
  frozen: false,
  flowDir: [0, 1],
  shallowColor: 0x3fa6a0,
  deepColor: 0x0b2b42,
  foamColor: 0xeaf6f6,
  iceColor: 0xdceef2,
  crackColor: 0x9fbfca,
  skyColor: 0xbfe3ff,
  sunColor: 0xfff3d6,
  sunDir: [0.4, 0.8, 0.3],
  resolution: 1.2, // target metres per segment
  maxSegmentsPerAxis: 160,
};

export function resolveSpec(input = {}) {
  const spec = { ...DEFAULTS, ...input };
  if (!WATER_TYPES.includes(spec.type)) throw new Error(`unknown water type: ${spec.type}`);
  if (!FLOW_STATES.includes(spec.flowState)) throw new Error(`unknown flow state: ${spec.flowState}`);
  spec.seed = hashSeed(spec.seed, spec.type) >>> 0;
  spec.segmentsW = Math.max(2, Math.min(spec.maxSegmentsPerAxis, Math.round(spec.width / spec.resolution)));
  spec.segmentsL = Math.max(2, Math.min(spec.maxSegmentsPerAxis, Math.round(spec.length / spec.resolution)));
  const len = Math.hypot(spec.flowDir[0], spec.flowDir[1]) || 1;
  spec.flowDir = [spec.flowDir[0] / len, spec.flowDir[1] / len];
  return spec;
}

// Shared by the real build and the unit tests, so a geometry bounds / determinism check does
// not need a full THREE.Mesh.
export function buildWaveFieldForSpec(spec) {
  return buildWaveField(spec.seed, spec.maxWaveHeight);
}

function buildGeometry(spec) {
  const geo = new THREE.PlaneGeometry(spec.width, spec.length, spec.segmentsW, spec.segmentsL);
  geo.rotateX(-Math.PI / 2); // plane lies flat in XZ, +y up, matching the rest of the family
  const uv = geo.getAttribute('uv');
  const shoreDist = new Float32Array(uv.count);
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    const du = Math.min(u, 1 - u) * spec.width;
    const dv = Math.min(v, 1 - v) * spec.length;
    shoreDist[i] = Math.min(1, Math.min(du, dv) / spec.shoreBand);
  }
  geo.setAttribute('shoreDist', new THREE.BufferAttribute(shoreDist, 1));
  return geo;
}

function flatWaveUniforms(field) {
  const dirs = new Array(WAVE_COUNT * 2);
  field.dirs.forEach(([x, z], i) => { dirs[i * 2] = x; dirs[i * 2 + 1] = z; });
  return { dirs, wavelengths: field.wavelengths.slice(), speeds: field.speeds.slice(), amplitudes: field.amplitudes.slice() };
}

function col(c) { return new THREE.Color(c); }

function buildWaterMaterial(spec, field) {
  const u = flatWaveUniforms(field);
  const preset = FLOW_PRESETS[spec.flowState];
  const material = new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uWaveDirs: { value: u.dirs },
      uWavelengths: { value: u.wavelengths },
      uSpeeds: { value: u.speeds },
      uAmplitudes: { value: u.amplitudes.map((a) => a * preset.ampScale) },
      uFlowDir: { value: spec.flowDir },
      uFlowAlign: { value: preset.flowAlign },
      uFlowSpeed: { value: preset.flowSpeed },
      uShallowColor: { value: col(spec.shallowColor) },
      uDeepColor: { value: col(spec.deepColor) },
      uFoamColor: { value: col(spec.foamColor) },
      uSkyColor: { value: col(spec.skyColor) },
      uSunColor: { value: col(spec.sunColor) },
      uSunDir: { value: new THREE.Vector3(...spec.sunDir).normalize() },
    },
    side: THREE.DoubleSide,
  });
  material.userData.baseAmplitudes = u.amplitudes;
  return material;
}

function buildIceMaterial(spec) {
  return new THREE.ShaderMaterial({
    vertexShader: ICE_VERTEX,
    fragmentShader: ICE_FRAGMENT,
    uniforms: {
      uIceColor: { value: col(spec.iceColor) },
      uCrackColor: { value: col(spec.crackColor) },
    },
    side: THREE.DoubleSide,
  });
}

export function buildWater(input = {}) {
  const spec = resolveSpec(input);
  const field = buildWaveFieldForSpec(spec);
  const geometry = buildGeometry(spec);
  const waterMaterial = buildWaterMaterial(spec, field);
  const iceMaterial = buildIceMaterial(spec);
  const frozen = !!spec.frozen;
  const mesh = new THREE.Mesh(geometry, frozen ? iceMaterial : waterMaterial);
  mesh.name = 'AvioWeaveWater';
  mesh.userData.water = { spec, field, waterMaterial, iceMaterial, frozen, flowState: spec.flowState, time: 0 };
  return mesh;
}

export function updateWater(mesh, time) {
  const w = mesh.userData.water;
  if (!w || w.frozen) return;
  w.time = time;
  w.waterMaterial.uniforms.uTime.value = time;
}

export function setFlowState(mesh, state) {
  if (!FLOW_STATES.includes(state)) throw new Error(`unknown flow state: ${state}`);
  const w = mesh.userData.water;
  w.flowState = state;
  const preset = FLOW_PRESETS[state];
  const base = w.waterMaterial.userData.baseAmplitudes;
  w.waterMaterial.uniforms.uAmplitudes.value = base.map((a) => a * preset.ampScale);
  w.waterMaterial.uniforms.uFlowAlign.value = preset.flowAlign;
  w.waterMaterial.uniforms.uFlowSpeed.value = preset.flowSpeed;
  return mesh;
}

export function setIceCover(mesh, frozen) {
  const w = mesh.userData.water;
  w.frozen = !!frozen;
  mesh.material = w.frozen ? w.iceMaterial : w.waterMaterial;
  return mesh;
}
