// Erosion-control bank retaining walls: a bank-STABILIZATION structure, not a generic retaining wall.
// Real bank-toe/erosion-control walls differ from a generic earth-retaining wall in how they're built
// and why: they face directly into moving water and seasonal stage changes, so they're built to drain
// and flex rather than hold a rigid face. Researched the three real construction types before
// modeling anything so the mesh/material split matches what's actually built:
//
//   - gabion:     wire-mesh baskets filled with graded stone, stacked (often stepped back per course).
//                 Permeable (water drains through the fill, relieving hydrostatic pressure that would
//                 otherwise push a solid wall over) and flexible (settles with minor bank movement
//                 instead of cracking). Visually: a rectangular basket grid filled with randomly
//                 packed angular stone, usually stacked 2-4 courses with a slight stepped batter.
//   - riprapFaced: a sloped (not vertical) revetment of large angular rock laid over a graded/filter
//                 layer, sometimes over an engineered core. The erosion-control version of what
//                 avioweave/surfaces already renders as loose ground-level riprap, but here it's a
//                 continuous engineered bank slope, not scattered clutter — so it's modeled as a wall
//                 segment (a sloped band along the bank), not individual scattered rocks.
//   - sheetPile:  interlocking corrugated steel (or vinyl/composite) sheets driven vertically into the
//                 bank/bed, forming a continuous rigid wall face — used where space is tight (can't
//                 afford a sloped riprap footprint) or where a vertical hard edge is wanted (near a
//                 bridge abutment, a developed bank). Visually: a vertical corrugated/ribbed wall face.
//
// Sources: USDA NRCS Engineering Field Handbook ch. 16 (streambank protection), FHWA HEC-23 (bridge
// scour/stream stability countermeasures) — standard references distinguishing gabion / riprap /
// sheet-pile bank treatments by permeability, flexibility and footprint, which is why all three are
// modeled here rather than one generic "wall" mesh.
//
// Same family shape as channel-boulders.js: seedFromLocation-keyed pure plan(), separate geometry
// builder, three.js-side assembly.

import * as THREE from 'three';
import { hash01, seedFromLocation, strSeed, alongPolyline, polylineLength } from './noise.js';

export const WALL_TYPES = {
  gabion: { height: [0.6, 1.8], battDeg: 8, permeable: true, courseHeight: 0.4 },
  riprapFaced: { height: [0.8, 2.5], battDeg: 32, permeable: true, courseHeight: 0 },
  sheetPile: { height: [0.6, 2.2], battDeg: 0, permeable: false, courseHeight: 0 },
};

/**
 * Plan wall segments along a bankline. Pure (no three.js; worker-safe).
 *   bankline: [[x, z], ...] polyline running along the top-of-bank
 *   bankTop(s): bank crest elevation (m) at arc-length s
 *   toe(s): elevation (m) the wall's toe sits at (usually bed/low-flow level) at arc-length s
 *   type: 'gabion' | 'riprapFaced' | 'sheetPile' (or an array to mix segment-by-segment)
 *   segmentLength: meters per planned segment (default 8)
 *   seed: integer seed
 * Returns an array of plain segment descriptors (not a packed typed array — walls are few and
 * geometrically heavier per-unit than scattered boulders, so object-per-segment is fine here, unlike
 * the thousands-of-instances boulder/cascade case).
 */
export function planBankWalls({ bankline, bankTop = () => 2, toe = () => 0, type = 'gabion', segmentLength = 8, seed = 0 } = {}) {
  if (!bankline || bankline.length < 2) return [];
  const salt = strSeed('bank-walls') ^ (seed | 0);
  const length = polylineLength(bankline);
  const n = Math.max(1, Math.round(length / segmentLength));
  const segs = [];
  for (let i = 0; i < n; i++) {
    const s0 = (i / n) * length, s1 = ((i + 1) / n) * length, sMid = (s0 + s1) / 2;
    const p0 = alongPolyline(bankline, s0), p1 = alongPolyline(bankline, s1);
    const sd = seedFromLocation(sMid, segmentLength, salt);
    const h = (k) => hash01(sd, k);
    const t = Array.isArray(type) ? type[Math.floor(h(1) * type.length)] : type;
    const T = WALL_TYPES[t];
    if (!T) throw new Error(`unknown wall type "${t}" (one of ${Object.keys(WALL_TYPES).join(', ')})`);
    const height = Math.max(T.height[0], Math.min(T.height[1], toe(sMid) === bankTop(sMid) ? T.height[0] : bankTop(sMid) - toe(sMid)));
    segs.push({
      type: t, start: [p0.x, p0.z], end: [p1.x, p1.z], length: Math.hypot(p1.x - p0.x, p1.z - p0.z),
      toeY: toe(sMid), topY: toe(sMid) + height, height, battDeg: T.battDeg, seed: sd, variant: Math.floor(h(2) * 4),
    });
  }
  return segs;
}

/**
 * Build one wall segment's geometry + a rough draw-cost estimate. type: 'gabion' | 'riprapFaced' |
 * 'sheetPile'. seg: one entry from planBankWalls(). lod: 0 near (full detail), 1 far (flat extrusion).
 * Returns { geometry, material } — geometry is a plain extruded/ribbed box-family mesh per type;
 * the per-rock/basket surface DETAIL at lod 0 is layered on as vertex-color noise rather than real
 * sub-geometry, the same "detail via color/normal variation, not more triangles" trick surfaces uses
 * for its near-tier textures, since a wall segment can run many meters and doesn't need thousands of
 * individually-modeled gabion stones to read correctly from flight-sim viewing distances.
 */
export function bankWallGeometry(seg, lod = 0) {
  const dx = seg.end[0] - seg.start[0], dz = seg.end[1] - seg.start[1];
  const len = Math.hypot(dx, dz) || 1;
  const battRad = (seg.battDeg * Math.PI) / 180;
  const faceSlope = Math.tan(battRad); // horizontal run per unit height, into the bank
  let geometry;
  if (seg.type === 'sheetPile') {
    // vertical corrugated face: a ribbed plane, ribs via a sine-displaced width profile
    const segsH = lod === 0 ? 10 : 2, segsL = lod === 0 ? Math.max(4, Math.round(len)) : 2;
    geometry = new THREE.PlaneGeometry(len, seg.height, segsL, segsH);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setZ(i, Math.sin((x / len) * Math.PI * 2 * Math.max(6, Math.round(len / 0.4))) * 0.03);
    }
    geometry.computeVertexNormals();
  } else if (seg.type === 'gabion') {
    // stacked, stepped-back courses: a small stack of boxes, each course set back by the batter
    const courseH = WALL_TYPES.gabion.courseHeight;
    const courses = Math.max(1, Math.round(seg.height / courseH));
    const boxes = [];
    for (let c = 0; c < courses; c++) {
      const y0 = c * courseH, h = Math.min(courseH, seg.height - y0);
      if (h <= 0) break;
      const setback = c * courseH * faceSlope;
      const depth = Math.max(0.5, 1 - setback * 0.15); // courses get a touch slimmer as they step back
      const bx = new THREE.BoxGeometry(len, h, depth);
      bx.translate(0, y0 + h / 2, setback + depth / 2);
      boxes.push(bx);
    }
    geometry = mergeGeometries(boxes, lod === 0);
  } else { // riprapFaced
    // a single sloped slab (the engineered revetment face) — individual stone detail is color noise,
    // not sub-geometry, per the note above
    const depth = seg.height / Math.max(0.2, Math.cos(battRad)) * Math.sin(battRad) + 0.6;
    geometry = new THREE.BoxGeometry(len, seg.height, Math.max(0.6, depth));
    geometry.translate(0, seg.height / 2, depth / 2 - 0.3);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) pos.setZ(i, pos.getZ(i) + pos.getY(i) * faceSlope);
    geometry.computeVertexNormals();
  }
  geometry.computeBoundingSphere();
  return geometry;
}

function mergeGeometries(geos, withVertexColors) {
  // minimal non-indexed merge (avoids pulling in three/examples/BufferGeometryUtils as a hard dep
  // for one call site); good enough for the course-count a wall segment actually needs (a handful)
  const arrays = { position: [], normal: [] };
  for (const g of geos) {
    g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { arrays.position.push(p.getX(i), p.getY(i), p.getZ(i)); arrays.normal.push(n.getX(i), n.getY(i), n.getZ(i)); }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(arrays.position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(arrays.normal, 3));
  if (withVertexColors) {
    const col = new Float32Array(arrays.position.length);
    for (let i = 0; i < col.length; i += 3) { const t = 0.75 + 0.2 * Math.sin(i * 0.37); col[i] = col[i + 1] = col[i + 2] = t; }
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  return out;
}

let wallMaterials = null;
/** One material per wall type (gabion: stone-grey + vertex-color noise; riprap: stone; sheet pile: metal). */
export function getWallMaterials() {
  if (wallMaterials) return wallMaterials;
  wallMaterials = {
    gabion: new THREE.MeshStandardMaterial({ color: '#8c8579', vertexColors: true, roughness: 0.9 }),
    riprapFaced: new THREE.MeshStandardMaterial({ color: '#726b60', roughness: 0.92 }),
    sheetPile: new THREE.MeshStandardMaterial({ color: '#5a5f63', roughness: 0.55, metalness: 0.6 }),
  };
  return wallMaterials;
}

/**
 * Build a THREE.Group of wall segment meshes for a planBankWalls() plan (or pass planBankWalls()
 * options directly via options.plan / the same keys). Segments are few (walls are local structures,
 * not thousands-of-instances scatter), so plain meshes rather than instancing is the right call here.
 */
export function buildBankWalls(options = {}) {
  const plan = options.plan || planBankWalls(options);
  const materials = options.materials || getWallMaterials();
  const group = new THREE.Group();
  group.name = 'avioweave-water:bank-walls';
  for (const seg of plan) {
    const geometry = bankWallGeometry(seg, options.lod ?? 0);
    const mesh = new THREE.Mesh(geometry, materials[seg.type]);
    mesh.position.set(seg.start[0], seg.toeY, seg.start[1]);
    const dx = seg.end[0] - seg.start[0], dz = seg.end[1] - seg.start[1];
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.userData.wallType = seg.type;
    group.add(mesh);
  }
  return { group, plan, dispose() { group.traverse((o) => o.geometry && o.geometry.dispose()); } };
}
