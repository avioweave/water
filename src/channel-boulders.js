// In-stream channel boulders / riprap: discrete rock placed INTO a flowing channel — grade control
// (a cross-channel step that locks the bed elevation and slows headward erosion), habitat structure
// (cover/scour pools for fish, see avioweave/wildlife), or bank-toe riprap (loose angular rock armoring
// the toe of a bank). Built as water's own module, not a dependency on avioweave/boulders — see
// README "Dependency decisions: in-stream boulders" for the reasoning (boulders has no implemented
// geometry yet, and its mountain-slope elevation-band scatter model doesn't fit channel-following,
// partially-submerged, flow-interacting placement anyway).
//
// Mirrors the family's established shape (seedFromLocation, a pure plan() returning a typed array,
// a separate geometry() and a three.js-side scatter/build()) — same pattern avioweave/surfaces'
// rocks.js and avioweave/trees use, applied to a 1D channel arc-length coordinate instead of a 2D area.

import * as THREE from 'three';
import { hash32, hash01, seedFromLocation, strSeed, alongPolyline, polylineLength } from './noise.js';

/**
 * Placement modes real streams actually use (not an arbitrary scatter):
 * - 'scatter': loose boulders dropped individually, mostly for habitat/cover (bed roughness, fish lies).
 * - 'cluster': a tight group of 3-6 boulders (a "boulder cluster" grade-control structure).
 * - 'vane':    a short angled line of boulders from bank toward mid-channel (a "cross vane" / "j-hook"
 *              style structure), redirects flow away from an eroding bank toward the channel center.
 * - 'crossSill': a full-width line of boulders set at one elevation (a grade-control sill/step) — this
 *              is also the structure a small cascade (see cascades.js) commonly forms over.
 */
export const PLACEMENT_MODES = ['scatter', 'cluster', 'vane', 'crossSill'];

const VARIANTS = 6;
const STRIDE = 9; // x, y, z, scale, yaw, tilt, variant, submersion(0..1), mode-index

/**
 * Plan in-stream boulders along a channel centerline. Pure (no three.js; worker-safe).
 *   centerline: [[x, z], ...] polyline of the channel centerline (world meters)
 *   waterLevel(s): water surface elevation (m) at arc-length s along the centerline
 *   bedLevel(s): streambed elevation (m) at arc-length s (boulders sit embedded in this)
 *   halfWidth(s): channel half-width (m) at arc-length s — boulders are placed within +/- this of center
 *   density: boulders per meter of channel length for 'scatter' mode (default 0.08, i.e. ~1 every 12 m)
 *   structureSpacing: mean spacing (m) between grade-control structures (cluster/vane/crossSill), default 90
 *   structureMix: relative weights {cluster, vane, crossSill}, default even
 *   size: [min, max] boulder long-axis size in meters — in-stream riprap/grade-control rock runs
 *         0.3-1.4 m typically (notably smaller than avioweave/surfaces' mountain "boulder" kind, which
 *         is 0.9-2.8 m for slope dressing), default [0.3, 1.4]
 *   seed: integer seed
 * Returns a Float32Array of STRIDE-sized records: x, y, z, scale, yaw, tilt, variant, submersion, mode.
 * `submersion` (0 = fully dry, 1 = fully underwater at mean flow) lets the renderer clip/tint the mesh
 * against the water surface instead of letting a rock float visibly above or vanish below it.
 */
export function planChannelBoulders({
  centerline, waterLevel = () => 0, bedLevel = () => -0.5, halfWidth = () => 6,
  density = 0.08, structureSpacing = 90, structureMix = { cluster: 1, vane: 1, crossSill: 1 },
  size = [0.3, 1.4], seed = 0,
} = {}) {
  if (!centerline || centerline.length < 2) return new Float32Array(0);
  const salt = hash32(strSeed('channel-boulders'), seed | 0);
  const length = polylineLength(centerline);
  const out = [];
  const push = (s, offset, sz, modeIdx, h) => {
    const p = alongPolyline(centerline, s);
    const w = halfWidth(s);
    const x = p.x + p.nx * offset * w, z = p.z + p.nz * offset * w;
    const bed = bedLevel(s), wl = waterLevel(s);
    const y = bed + sz * 0.3; // embed ~30% of the long axis, same embed convention as surfaces' rocks
    const topY = y + sz * 0.5;
    const submersion = Math.max(0, Math.min(1, (wl - (y - sz * 0.5)) / Math.max(0.01, topY - (y - sz * 0.5))));
    out.push(x, y, z, sz, h(1) * Math.PI * 2, (h(2) - 0.5) * 0.3, Math.floor(h(3) * VARIANTS), submersion, modeIdx);
  };

  // 1) background scatter (habitat/cover boulders), loosely clustered toward the thalweg
  if (density > 0) {
    const cellLen = 1 / density;
    const n = Math.max(0, Math.floor(length / cellLen));
    for (let i = 0; i < n; i++) {
      const sBase = i * cellLen;
      const sd = seedFromLocation(sBase, cellLen, salt);
      const h = (k) => hash01(sd, k);
      const s = sBase + h(1) * cellLen;
      const offset = (h(2) - 0.5) * 1.4; // mostly near-bank/mid, not hugging the far edge
      const sz = size[0] + (size[1] - size[0]) * h(3) * h(3);
      push(s, Math.max(-0.9, Math.min(0.9, offset)), sz, 0, h);
    }
  }

  // 2) discrete grade-control / habitat structures spaced along the channel
  if (structureSpacing > 0) {
    const weights = Object.entries(structureMix).filter(([, w]) => w > 0);
    const total = weights.reduce((a, [, w]) => a + w, 0);
    let s = structureSpacing * 0.5;
    let i = 0;
    while (s < length && total > 0) {
      const sd = seedFromLocation(s, structureSpacing, hash32(salt, 7));
      const h = (k) => hash01(sd, k);
      let r = h(1) * total, kind = weights[0][0];
      for (const [name, w] of weights) { if (r < w) { kind = name; break; } r -= w; }
      const modeIdx = PLACEMENT_MODES.indexOf(kind);
      const sz0 = size[0] + (size[1] - size[0]) * (0.5 + 0.5 * h(2));
      if (kind === 'cluster') {
        const count = 3 + Math.floor(h(3) * 4);
        for (let k = 0; k < count; k++) {
          const hk = (j) => hash01(sd, 10 + k * 5 + j);
          push(s + (hk(1) - 0.5) * 3, (hk(2) - 0.5) * 1.2, sz0 * (0.7 + hk(3) * 0.6), modeIdx, hk);
        }
      } else if (kind === 'vane' || kind === 'crossSill') {
        const span = kind === 'crossSill' ? 1.7 : 0.9; // crossSill crosses the whole channel, vane angles partway
        const count = 5 + Math.floor(h(4) * 3);
        for (let k = 0; k < count; k++) {
          const t = k / (count - 1);
          const offset = kind === 'crossSill' ? -span + t * span * 2 : (h(5) - 1) * span + t * span * 0.3;
          const hk = (j) => hash01(sd, 20 + k * 5 + j);
          const along = s + (kind === 'vane' ? t * 4 - 2 : 0); // vane angles slightly downstream toward center
          push(along, offset, sz0 * (0.8 + hk(2) * 0.5), modeIdx, hk);
        }
      }
      s += structureSpacing * (0.6 + h(9) * 0.8);
      i++;
      if (i > 5000) break;
    }
  }
  return new Float32Array(out);
}
planChannelBoulders.STRIDE = STRIDE;

/**
 * One in-stream boulder geometry (non-indexed, normals + vertex colors), unit size along its longest
 * axis. Same faceted-icosahedron carving approach as avioweave/surfaces' rockGeometry() (cutting planes
 * for angularity, bump lobes, flattened underside) — the shape-building *technique* is reused on
 * purpose (a proven, cheap way to get varied angular rock silhouettes), written independently here
 * rather than imported, per the dependency decision in README. variant: 0..5, lod: 0 near, 1 far.
 */
export function channelBoulderGeometry(variant = 0, lod = 0) {
  const seed = hash32(strSeed('channel-boulder'), variant, 7);
  const r = (k) => hash01(seed, k);
  const detail = lod === 0 ? 3 : 1;
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position;
  const planes = [];
  const np = 5 + Math.floor(r(1) * 4);
  for (let k = 0; k < np; k++) {
    const th = r(10 + k) * Math.PI * 2, ph = Math.acos(2 * r(30 + k) - 1);
    planes.push([Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th), 0.6 + r(50 + k) * 0.3]);
  }
  const sx = 1, sy = 0.62 + r(2) * 0.2, sz = 0.7 + r(3) * 0.3; // squatter than mountain boulders: water-tumbled
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let rad = 1, cut = 1e9;
    for (const pl of planes) { const d = v.x * pl[0] + v.y * pl[1] + v.z * pl[2]; if (d > 0.05) cut = Math.min(cut, pl[3] / d); }
    rad = Math.min(rad, rad * 0.45 + 0.55 * Math.min(rad, cut)); // river rock: fewer sharp facets than talus
    let y = v.y * rad * sy;
    if (y < -0.25 * sy) y = -0.25 * sy - (y + 0.25 * sy) * 0.15; // flat-ish embedded underside
    pos.setXYZ(i, v.x * rad * sx * 0.5, y * 0.5, v.z * rad * sz * 0.5);
  }
  g.computeVertexNormals();
  // vertex colors: wet-darkened base below the per-instance submersion line is handled by the shader/
  // material consuming the `submersion` attribute at draw time, not baked into geometry color here.
  const palette = ['#6f736a', '#7d7466', '#8a8277', '#5f645c'];
  const base = palette[variant % palette.length];
  const rgb = [parseInt(base.slice(1, 3), 16) / 255, parseInt(base.slice(3, 5), 16) / 255, parseInt(base.slice(5, 7), 16) / 255];
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) col.set(rgb, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  g.computeBoundingSphere();
  return g;
}

let boulderMaterial = null;
/** Shared material: vertex colors, rough, with a submersion-darkening tint hook (see scatterChannelBoulders). */
export function getChannelBoulderMaterial() {
  if (!boulderMaterial) boulderMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  return boulderMaterial;
}

/**
 * Draw a planChannelBoulders() plan as one InstancedMesh per LOD (near/far), matching trees' bucket-
 * per-detail-tier approach. options.plan (required, or pass planChannelBoulders options directly).
 * Per-instance color is darkened toward the `submersion` value baked into the plan, as a cheap stand-in
 * for a real waterline clip plane / refraction darkening until the renderer wires a shared water-surface
 * shader uniform through (tracked as an open question below).
 * Returns { near, far, count, dispose() }.
 */
export function scatterChannelBoulders(options = {}) {
  const plan = options.plan || planChannelBoulders(options);
  const n = plan.length / STRIDE;
  const geosNear = [], geosFar = [];
  for (let v = 0; v < VARIANTS; v++) { geosNear.push(channelBoulderGeometry(v, 0)); geosFar.push(channelBoulderGeometry(v, 1)); }
  const material = options.material || getChannelBoulderMaterial();
  const near = new THREE.InstancedMesh(mergeVariants(geosNear), material, n);
  const far = new THREE.InstancedMesh(mergeVariants(geosFar), material, n);
  near.name = 'avioweave-water:channel-boulders:near';
  far.name = 'avioweave-water:channel-boulders:far';
  near.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  far.instanceColor = near.instanceColor;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const color = new THREE.Color();
  for (let k = 0; k < n; k++) {
    const o = k * STRIDE;
    e.set(plan[o + 5], plan[o + 4], plan[o + 5] * 0.5);
    q.setFromEuler(e);
    const sc = plan[o + 3];
    s.set(sc, sc, sc); p.set(plan[o], plan[o + 1], plan[o + 2]);
    m.compose(p, q, s);
    near.setMatrixAt(k, m); far.setMatrixAt(k, m);
    const dark = 1 - plan[o + 7] * 0.35; // wet/submerged rocks read darker
    color.setRGB(dark, dark, Math.min(1, dark * 1.02));
    near.setColorAt(k, color); far.setColorAt(k, color);
  }
  near.instanceMatrix.needsUpdate = true; far.instanceMatrix.needsUpdate = true;
  if (near.instanceColor) near.instanceColor.needsUpdate = true;
  return {
    near, far, count: n, plan,
    dispose() { geosNear.forEach((g) => g.dispose()); geosFar.forEach((g) => g.dispose()); near.dispose(); far.dispose(); },
  };
}

// InstancedMesh needs one geometry; pick variant 0's geometry as the shared shape for a first pass
// (true per-variant-shape instancing needs BatchedMesh like surfaces' rocks.js — tracked below).
function mergeVariants(geos) {
  const g = geos[0];
  for (let i = 1; i < geos.length; i++) geos[i].dispose();
  return g;
}
