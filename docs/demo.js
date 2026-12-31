import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { buildWater, updateWater, setFlowState, setIceCover, WATER_TYPES, FLOW_STATES } from './src/index.js';

const canvas = document.getElementById('scene');
const gl2 = canvas.getContext('webgl2');
if (!gl2) document.querySelector('.nogl').hidden = false;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe3ff);
scene.fog = new THREE.Fog(0xbfe3ff, 120, 420);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
camera.position.set(0, 55, 95);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0, 0);
controls.update();

const hemi = new THREE.HemisphereLight(0xd6e6ff, 0x6d6450, 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff3d6, 2.0);
sun.position.set(60, 90, 40);
scene.add(sun);

// a simple shoreline so the depth-tint gradient and "water vs land" edge read clearly
const bank = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshStandardMaterial({ color: 0x3c5a3a, roughness: 1 }),
);
bank.rotation.x = -Math.PI / 2;
bank.position.y = -0.35;
scene.add(bank);

let water = null;
function resize() {
  const w = canvas.clientWidth || 800, h = canvas.clientHeight || 600;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

const PRESET_SIZE = {
  lake: { width: 70, length: 70, flowDir: [1, 0.3] },
  river: { width: 26, length: 160, flowDir: [0, 1] },
};

const state = {
  type: 'lake', flowState: 'calm', frozen: false, maxWaveHeight: 0.6, seed: 7, speed: 1,
};

function rebuild() {
  if (water) scene.remove(water);
  const size = PRESET_SIZE[state.type];
  water = buildWater({
    type: state.type, width: size.width, length: size.length, flowDir: size.flowDir,
    seed: state.seed, maxWaveHeight: state.maxWaveHeight, flowState: state.flowState, frozen: state.frozen,
  });
  scene.add(water);
}

function readUi() {
  state.type = document.getElementById('waterType').value;
  state.flowState = document.getElementById('flowState').value;
  state.frozen = document.getElementById('iceCover').checked;
  state.maxWaveHeight = parseFloat(document.getElementById('waveHeight').value);
  state.seed = parseInt(document.getElementById('seed').value, 10) || 1;
  state.speed = parseFloat(document.getElementById('speed').value);
  document.getElementById('waveHeightOut').textContent = state.maxWaveHeight.toFixed(2) + ' m';
  document.getElementById('speedOut').textContent = state.speed.toFixed(1) + 'x';
}

function applyLiveToggles() {
  // flow state and ice cover can change without rebuilding the whole mesh/geometry
  setFlowState(water, state.flowState);
  setIceCover(water, state.frozen);
}

['waterType', 'seed', 'waveHeight'].forEach((id) => document.getElementById(id).addEventListener('input', () => { readUi(); rebuild(); }));
['flowState', 'iceCover', 'speed'].forEach((id) => document.getElementById(id).addEventListener('input', () => { readUi(); applyLiveToggles(); }));
document.getElementById('randomize').addEventListener('click', () => {
  document.getElementById('seed').value = Math.floor(Math.random() * 1e6);
  readUi(); rebuild();
});

readUi();
resize();
rebuild();

let paused = false;
let clock = 0;
function frame(dtMs) {
  if (!paused) {
    clock += (dtMs / 1000) * state.speed;
    updateWater(water, clock);
  }
  controls.update();
  renderer.render(scene, camera);
}

let last = performance.now();
function loop(t) {
  const dt = t - last; last = t;
  frame(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Headless-test / debugging hook, same shape as the sibling repos' demos.
window.demo = {
  scene, camera, renderer, water,
  pause() { paused = true; },
  resume() { paused = false; },
  set(partial) {
    if (partial.type) document.getElementById('waterType').value = partial.type;
    if (partial.flowState) document.getElementById('flowState').value = partial.flowState;
    if (typeof partial.frozen === 'boolean') document.getElementById('iceCover').checked = partial.frozen;
    if (typeof partial.maxWaveHeight === 'number') document.getElementById('waveHeight').value = String(partial.maxWaveHeight);
    if (typeof partial.seed === 'number') document.getElementById('seed').value = String(partial.seed);
    readUi();
    if (partial.type || typeof partial.seed === 'number' || typeof partial.maxWaveHeight === 'number') rebuild();
    else applyLiveToggles();
    window.demo.water = water;
  },
  time(t) { clock = t; updateWater(water, clock); },
  render() { resize(); renderer.render(scene, camera); },
  info() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
  types: WATER_TYPES,
  flowStates: FLOW_STATES,
  gpu() { try { const gl = renderer.getContext(); return gl.getParameter(gl.RENDERER); } catch { return 'unknown'; } },
};
