// Unit tests: determinism, wave-height amplitude budget, geometry/attribute sanity, state toggles.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  VERSION, buildWater, updateWater, setFlowState, setIceCover, resolveSpec,
  buildWaveFieldForSpec, waveHeight, FLOW_STATES, WATER_TYPES,
} from '../src/index.js';
import fs from 'node:fs';

test('version matches package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
  assert.equal(VERSION, pkg.version);
});

test('resolveSpec normalizes dimensions, flow direction and segment counts', () => {
  const spec = resolveSpec({ width: 50, length: 100, flowDir: [3, 4] });
  assert.equal(Math.hypot(...spec.flowDir).toFixed(5), '1.00000');
  assert.ok(spec.segmentsW >= 2 && spec.segmentsL >= 2);
  assert.throws(() => resolveSpec({ type: 'ocean' }));
  assert.throws(() => resolveSpec({ flowState: 'raging' }));
});

test('deterministic: same seed+type produces an identical wave field; different seed differs', () => {
  const a = buildWaveFieldForSpec(resolveSpec({ seed: 42, type: 'lake' }));
  const b = buildWaveFieldForSpec(resolveSpec({ seed: 42, type: 'lake' }));
  assert.deepEqual(a.amplitudes, b.amplitudes);
  assert.deepEqual(a.dirs, b.dirs);
  const c = buildWaveFieldForSpec(resolveSpec({ seed: 43, type: 'lake' }));
  assert.notDeepEqual(a.amplitudes, c.amplitudes);
});

test('wave-field amplitude budget: sum of component amplitudes never exceeds maxWaveHeight', () => {
  for (const seed of [1, 2, 7, 99]) {
    for (const maxWaveHeight of [0.2, 0.6, 1.5]) {
      const field = buildWaveFieldForSpec(resolveSpec({ seed, maxWaveHeight }));
      const sum = field.amplitudes.reduce((s, a) => s + a, 0);
      assert.ok(sum <= maxWaveHeight + 1e-9, `seed=${seed} max=${maxWaveHeight} sum=${sum}`);
      assert.ok(field.amplitudes.every((a) => a > 0), 'every component contributes');
    }
  }
});

test('waveHeight stays within the amplitude budget and is finite everywhere', () => {
  const spec = resolveSpec({ seed: 5, maxWaveHeight: 0.8, type: 'river', flowState: 'flowing' });
  const field = buildWaveFieldForSpec(spec);
  for (let x = -20; x <= 20; x += 3.7) {
    for (let z = -20; z <= 20; z += 4.1) {
      for (let t = 0; t < 6; t += 1.3) {
        const h = waveHeight(field, x, z, t, spec.flowDir, 0.8);
        assert.ok(Number.isFinite(h));
        assert.ok(Math.abs(h) <= spec.maxWaveHeight + 1e-6, `h=${h} at ${x},${z},${t}`);
      }
    }
  }
});

test('buildWater returns a mesh with a shoreDist attribute that is 0 at the shoreline and rises toward the centre', () => {
  for (const type of WATER_TYPES) {
    const mesh = buildWater({ type, width: 40, length: 80, seed: 3 });
    assert.ok(mesh.isMesh);
    const shoreDist = mesh.geometry.getAttribute('shoreDist');
    const uv = mesh.geometry.getAttribute('uv');
    let minAtEdge = 1, maxNearCenter = 0;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      const d = shoreDist.getX(i);
      assert.ok(d >= 0 && d <= 1);
      if (u < 0.02 || v < 0.02 || u > 0.98 || v > 0.98) minAtEdge = Math.min(minAtEdge, d);
      if (Math.abs(u - 0.5) < 0.05 && Math.abs(v - 0.5) < 0.05) maxNearCenter = Math.max(maxNearCenter, d);
    }
    assert.equal(minAtEdge, 0, `${type}: edge vertices must be at the shoreline (shoreDist=0)`);
    assert.ok(maxNearCenter > 0.5, `${type}: centre should read as deep water`);
  }
});

test('buildWater is deterministic: same spec/seed gives identical geometry and uniforms', () => {
  const input = { type: 'lake', width: 30, length: 60, seed: 11, flowState: 'flowing' };
  const a = buildWater(structuredClone(input));
  const b = buildWater(structuredClone(input));
  assert.deepEqual(Array.from(a.geometry.getAttribute('position').array), Array.from(b.geometry.getAttribute('position').array));
  assert.deepEqual(a.userData.water.field.amplitudes, b.userData.water.field.amplitudes);
  assert.deepEqual(a.material.uniforms.uAmplitudes.value, b.material.uniforms.uAmplitudes.value);
});

test('updateWater advances uTime while flowing, and does nothing once frozen', () => {
  const mesh = buildWater({ seed: 1 });
  updateWater(mesh, 4.5);
  assert.equal(mesh.userData.water.waterMaterial.uniforms.uTime.value, 4.5);
  setIceCover(mesh, true);
  updateWater(mesh, 9.9);
  assert.equal(mesh.userData.water.waterMaterial.uniforms.uTime.value, 4.5, 'frozen water should not keep animating');
  assert.equal(mesh.material, mesh.userData.water.iceMaterial);
  setIceCover(mesh, false);
  assert.equal(mesh.material, mesh.userData.water.waterMaterial);
});

test('setFlowState swaps calm vs flowing amplitude scale, flow alignment and flow speed', () => {
  const mesh = buildWater({ seed: 2, flowState: 'calm' });
  const calmAmp = mesh.material.uniforms.uAmplitudes.value.slice();
  const calmAlign = mesh.material.uniforms.uFlowAlign.value;
  setFlowState(mesh, 'flowing');
  const flowingAmp = mesh.material.uniforms.uAmplitudes.value;
  assert.ok(flowingAmp.every((a, i) => a > calmAmp[i]), 'flowing amplitude must exceed calm');
  assert.ok(mesh.material.uniforms.uFlowAlign.value > calmAlign);
  assert.ok(mesh.material.uniforms.uFlowSpeed.value > 0.03);
  assert.throws(() => setFlowState(mesh, 'turbulent'));
});

test('ice material has no uTime uniform (a true static swap, not a paused animation)', () => {
  const mesh = buildWater({ seed: 1 });
  assert.equal('uTime' in mesh.userData.water.iceMaterial.uniforms, false);
});

test('resolution caps segment counts for large water bodies (perf budget)', () => {
  const spec = resolveSpec({ width: 4000, length: 4000, maxSegmentsPerAxis: 160 });
  assert.ok(spec.segmentsW <= 160 && spec.segmentsL <= 160);
});

test('FLOW_STATES and WATER_TYPES are the documented small sets', () => {
  assert.deepEqual(FLOW_STATES, ['calm', 'flowing']);
  assert.deepEqual(WATER_TYPES, ['lake', 'river']);
});
