// Smoke tests: pure plan functions (no three.js needed) produce sane, deterministic output.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planChannelBoulders, PLACEMENT_MODES } from '../src/channel-boulders.js';
import { planBankWalls, WALL_TYPES } from '../src/bank-walls.js';
import { planCascades } from '../src/cascades.js';

const centerline = [[0, 0], [200, 0], [400, 40]];

test('planChannelBoulders is deterministic for the same seed', () => {
  const opts = { centerline, waterLevel: () => 0.4, bedLevel: () => -0.3, halfWidth: () => 5, seed: 7 };
  const a = planChannelBoulders(opts);
  const b = planChannelBoulders(opts);
  assert.equal(a.length, b.length);
  assert.deepEqual(Array.from(a), Array.from(b));
  assert.ok(a.length > 0, 'expected some boulders over a 400+ m channel');
});

test('planChannelBoulders produces only known placement modes', () => {
  const plan = planChannelBoulders({ centerline, seed: 3 });
  const stride = planChannelBoulders.STRIDE;
  for (let i = 0; i < plan.length / stride; i++) {
    const modeIdx = plan[i * stride + 8];
    assert.ok(modeIdx >= 0 && modeIdx < PLACEMENT_MODES.length);
  }
});

test('planBankWalls respects the requested wall type and height bounds', () => {
  const segs = planBankWalls({ bankline: centerline, bankTop: () => 3, toe: () => 0.5, type: 'gabion', seed: 2 });
  assert.ok(segs.length > 0);
  for (const seg of segs) {
    assert.equal(seg.type, 'gabion');
    assert.ok(seg.height >= WALL_TYPES.gabion.height[0] - 1e-6 && seg.height <= WALL_TYPES.gabion.height[1] + 1e-6);
  }
});

test('planBankWalls rejects an unknown wall type', () => {
  assert.throws(() => planBankWalls({ bankline: centerline, type: 'notAType' }));
});

test('planCascades keeps drop heights small (generic cascade, not a named park falls)', () => {
  const steps = planCascades({ streambed: centerline, dropsPerKm: 3, dropHeight: [0.3, 1.8], seed: 5 });
  assert.ok(steps.length > 0);
  for (const step of steps) {
    assert.ok(step.drop >= 0.3 && step.drop <= 1.8, 'drop height should stay within the generic small-cascade range');
  }
});
