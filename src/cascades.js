// Small cascades / low waterfalls along a rocky streambed. Deliberately GENERIC, not modeled on a
// specific named Shenandoah/Skyline Drive waterfall — see README "Grounding: Skyline Drive
// waterfalls" for what was actually researched and why no specific falls is named here. Short
// version: every named waterfall reachable from Skyline Drive (Dark Hollow, Lewis, Rose River, South
// River, Overall Run, Doyles River, Jones Run, Whiteoak Canyon, Cedar Run, Lands Run — confirmed via
// NPS's own waterfalls page) drops 28-93 feet over a dedicated hike away from the road; none of them
// is "small" by height, and Lewis didn't name one. The NPS page itself draws exactly the distinction
// this module models: "Besides small cascades along streams, there are large and lovely waterfalls in
// each section" — i.e. the park explicitly treats small streambed cascades as a different, more
// commonplace feature than its big named hikes-required falls. That smaller, commonplace feature —
// a short rocky step/ledge a stream tumbles over, well under head height — is what this module
// builds, sized and placed generically rather than copying any one real falls' exact drop/geometry.

import * as THREE from 'three';
import { hash01, seedFromLocation, strSeed, alongPolyline, polylineLength } from './noise.js';
import { channelBoulderGeometry, getChannelBoulderMaterial } from './channel-boulders.js';

/**
 * Plan small cascades along a streambed. Pure (no three.js; worker-safe).
 *   streambed: [[x, z], ...] polyline of the stream (works for a small tributary, not just a main channel)
 *   bedLevel(s): streambed elevation (m) at arc-length s, BEFORE any step is cut in
 *   halfWidth(s): stream half-width (m) at arc-length s
 *   dropsPerKm: how many cascade steps per km of stream, default 2 (sparse — most of a stream is flat
 *               riffle/run, not a cascade; this is deliberately generic/small-scale, not a showpiece)
 *   dropHeight: [min, max] in meters, default [0.3, 1.8] — a short ledge/step, NOT a park-scale named
 *               falls (those run 8-28 m / 28-93 ft per the research above); keeping this range well
 *               under head height is the point, matching "small cascade" rather than "waterfall hike"
 *   seed: integer seed
 * Returns an array of step descriptors: { s, x, z, lipY, poolY, width, rockVariant[] } — each step is
 * a short ledge of in-stream rock (reusing channel-boulders' geometry for the lip rocks, since a
 * cascade's lip is physically the same kind of grade-control rock as a crossSill boulder structure —
 * see channel-boulders.js PLACEMENT_MODES.crossSill, which a cascade step commonly forms directly
 * over in a real stream) followed by a short plunge pool.
 */
export function planCascades({ streambed, bedLevel = () => 0, halfWidth = () => 1.5, dropsPerKm = 2, dropHeight = [0.3, 1.8], seed = 0 } = {}) {
  if (!streambed || streambed.length < 2) return [];
  const salt = strSeed('cascades') ^ (seed | 0);
  const length = polylineLength(streambed);
  const spacing = 1000 / Math.max(0.0001, dropsPerKm);
  const steps = [];
  let s = spacing * 0.5;
  while (s < length) {
    const sd = seedFromLocation(s, spacing, salt);
    const h = (k) => hash01(sd, k);
    const p = alongPolyline(streambed, s);
    const w = halfWidth(s);
    const drop = dropHeight[0] + (dropHeight[1] - dropHeight[0]) * h(1);
    const lipY = bedLevel(s) + drop;
    steps.push({
      s, x: p.x, z: p.z, nx: p.nx, nz: p.nz, width: w * 2, drop, lipY, poolY: bedLevel(s),
      lipRockCount: 4 + Math.floor(h(2) * 3), seed: sd,
    });
    s += spacing * (0.7 + h(9) * 0.8);
  }
  return steps;
}

/**
 * Build a THREE.Group for one cascade step: a sloped/stepped water-channel geometry (the falling
 * sheet — the water shader/mesh itself is out of scope here, same as the rest of this repo's
 * rendering for open water; this builds the ROCK/landform the water would flow over) plus lip rocks
 * drawn from channel-boulders' geometry, and a slightly widened, slightly deeper pool footprint below.
 * This is the integration point noted in README: cascades don't duplicate rock geometry, they reuse
 * channelBoulderGeometry() directly (both modules ship in this same package).
 */
export function buildCascade(step, options = {}) {
  const group = new THREE.Group();
  group.name = 'avioweave-water:cascade-step';
  const rockMat = options.material || getChannelBoulderMaterial();
  // the ledge: a short, slightly tilted slab the water runs over, textured as streambed rock
  const ledgeGeo = new THREE.BoxGeometry(step.width, 0.3, 0.8);
  const ledge = new THREE.Mesh(ledgeGeo, rockMat);
  ledge.position.set(step.x, step.lipY - 0.15, step.z);
  ledge.rotation.y = Math.atan2(step.nz, step.nx);
  group.add(ledge);
  // lip rocks: reuse channel-boulders' rock shape, spaced across the lip (the crossSill resemblance
  // noted in planCascades' doc comment)
  for (let i = 0; i < step.lipRockCount; i++) {
    const h = (k) => hash01(step.seed, 100 + i * 4 + k);
    const geo = channelBoulderGeometry(Math.floor(h(1) * 6), 0);
    const mesh = new THREE.Mesh(geo, rockMat);
    const t = step.lipRockCount <= 1 ? 0.5 : i / (step.lipRockCount - 1);
    const off = (t - 0.5) * step.width * 0.9;
    mesh.position.set(step.x + step.nx * off, step.lipY + 0.1, step.z + step.nz * off);
    const sc = 0.3 + h(2) * 0.25;
    mesh.scale.set(sc, sc, sc);
    mesh.rotation.y = h(3) * Math.PI * 2;
    group.add(mesh);
  }
  // plunge pool footprint: a shallow widened depression below the step (geometry only — the actual
  // water surface mesh/shader is handled by the rest of this repo, not duplicated here)
  const poolGeo = new THREE.CylinderGeometry(step.width * 0.9, step.width * 0.7, 0.2, 16, 1, true);
  const pool = new THREE.Mesh(poolGeo, rockMat);
  pool.position.set(step.x + step.nx * step.width * 0.6, step.poolY - 0.3, step.z + step.nz * step.width * 0.6);
  group.add(pool);
  return group;
}

/** Build every cascade along a streambed. Returns { group, plan, dispose() }. */
export function buildCascades(options = {}) {
  const plan = options.plan || planCascades(options);
  const group = new THREE.Group();
  group.name = 'avioweave-water:cascades';
  for (const step of plan) group.add(buildCascade(step, options));
  return { group, plan, dispose() { group.traverse((o) => o.geometry && o.geometry.dispose()); } };
}
