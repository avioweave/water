// Seeded hashing / placement primitives, mirroring the same function-name family used by
// avioweave/trees and avioweave/surfaces (hash32, seedFromLocation) so a reader already familiar
// with those repos recognizes the pattern immediately. Deliberately a small local copy rather than
// a cross-repo dependency: no AvioWeave repo currently depends on another's package.json for this
// kind of primitive (trees and surfaces each keep their own copy too) — see README "Dependency
// decisions" for why water follows the same precedent rather than introducing the family's first
// cross-repo runtime dependency on its own.

/** 32-bit hash of any number of integer-ish inputs. */
export function hash32(...v) {
  let h = 2166136261;
  for (const n of v) {
    h ^= Math.floor(n) | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/** Hash to [0, 1). */
export const hash01 = (...v) => hash32(...v) / 4294967296;

/**
 * A stable seed for a place along a 1D channel/bank arc-length coordinate `s` (meters), quantized
 * to `cell` meters, plus a salt for the feature and the caller's seed. Everything placed along a
 * river/bank/streambed (boulders, wall segments, cascade steps) derives its randomness from this,
 * so a stretch of river looks the same on every revisit regardless of tile/chunk load order.
 */
export function seedFromLocation(s, cell = 1, salt = 0) {
  return hash32(Math.floor(s / cell), Math.round(cell * 1000), salt | 0);
}

/** Small fast seeded PRNG (returns a function giving [0, 1)). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable hash of a short string (feature name), for salting (same trick trees/surfaces use). */
export function strSeed(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h >>> 0;
}

/** Linear-interpolate a point and tangent along a polyline of [x, z] pairs at arc-length `s` (m). */
export function alongPolyline(points, s) {
  let acc = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i], [x1, z1] = points[i + 1];
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    if (s <= acc + len || i === points.length - 2) {
      const t = len > 0 ? Math.max(0, Math.min(1, (s - acc) / len)) : 0;
      const tx = len > 0 ? dx / len : 1, tz = len > 0 ? dz / len : 0;
      return { x: x0 + dx * t, z: z0 + dz * t, tx, tz, nx: -tz, nz: tx };
    }
    acc += len;
  }
  const [x, z] = points[points.length - 1];
  return { x, z, tx: 1, tz: 0, nx: 0, nz: 1 };
}

/** Total length (m) of a polyline of [x, z] pairs. */
export function polylineLength(points) {
  let len = 0;
  for (let i = 0; i < points.length - 1; i++) len += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  return len;
}
