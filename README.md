![AvioWeave](https://avioweave.github.io/brand/avioweave-icon-rounded.svg)

# AvioWeave Water

Rivers, lakes, ponds and the ocean for browser flight sims: currents, flooding, ice and drought.

Part of the [AvioWeave](https://github.com/avioweave) family.

## Vision
- Rendering: rivers, lakes, ponds, flow direction/speed for currents, wake and reflection, depth tint
- Hydrology events: seasonal flooding (and its effect on roads/low bridges), ice cover in winter, drought
  levels affecting visible water extent (ties into Weather's seasonal/event system)
- Feeds [Weather](https://github.com/avioweave/weather)'s thermal/ridge-lift work over water, and
  [Wildlife](https://github.com/avioweave/wildlife)'s fish habitat
- River/stream detail (this pass, Dec 2026 — Lewis's feedback): some rivers have boulders placed in the
  channel, some banks have retaining walls built up to stop erosion, and there are a few small waterfalls
  on Skyline Drive he's aware of. See `src/` below for the three features this adds.

## Architecture

This repo had no implementation before this pass (vision README only) — the code below establishes its
first real architecture, deliberately matching the shape already proven out in
[avioweave/trees](https://github.com/avioweave/trees) and [avioweave/surfaces](https://github.com/avioweave/surfaces):
a stable `seedFromLocation`-keyed hash so a stretch of river looks the same on every reload regardless of
tile/chunk load order, a **pure `plan*()` function** (no three.js, worker-safe, returns plain data) kept
separate from the **three.js-side geometry/draw code**, and near/far detail levels.

- `src/noise.js` — hashing/seeding primitives (`seedFromLocation`, `hash32`, `hash01`, `mulberry32`) plus
  a couple of small polyline helpers (`alongPolyline`, `polylineLength`) this repo needs that trees/surfaces
  don't, since water's features are placed along 1D channel/bank arcs rather than scattered over a 2D area.
- `src/channel-boulders.js` — in-stream channel boulders / riprap.
- `src/bank-walls.js` — erosion-control bank retaining walls (gabion / riprap-faced / sheet-pile).
- `src/cascades.js` — small cascades/low waterfalls along a rocky streambed.

## Dependency decisions

### In-stream boulders: not a dependency on avioweave/boulders

Checked [avioweave/boulders](https://github.com/avioweave/boulders)' actual scope and code before
deciding, rather than defaulting to "just reuse it":

- **It has no implemented mesh generation yet.** Its own `src/index.js` is an explicit scaffold
  (`STATUS = 'scaffold'`, "No geometry generation exists yet") — there is nothing runnable to depend on.
- **Its use case is a different placement model even once built.** Boulders' README frames it
  specifically as mountain-slope/elevation-band dressing: a handful of shapes instanced tens of
  thousands of times across a heightfield, driven by slope and altitude. In-stream placement is
  channel-following (anchored to a 1D centerline + width, not a 2D slope mask), needs partial-submersion
  handling (a `submersion` value per rock so the renderer can tint/clip it against the water surface),
  and follows real hydraulic placement patterns — scatter, cluster, vane, and cross-sill structures (see
  `PLACEMENT_MODES` in `channel-boulders.js`) — that have no equivalent in slope-driven mountain scatter.
- **avioweave/surfaces already has working boulder-shaped rock geometry** (`ROCK_KINDS.boulder`,
  `rockGeometry()`, `planRocks()` in `surfaces/src/rocks.js`) — the real existing reusable asset in the
  family for this shape of mesh, not avioweave/boulders. But no AvioWeave repo currently takes a
  package.json dependency on a sibling for this kind of primitive — trees and surfaces each keep their
  own copy of the same `seedFromLocation` pattern rather than sharing one. Following that same precedent
  (rather than making water the first repo to introduce a cross-repo runtime dependency unprompted),
  `channel-boulders.js` reuses surfaces' proven *technique* (faceted-icosahedron carving with cutting
  planes for angularity) written independently, sized smaller and squatter for water-tumbled in-stream
  rock (0.3-1.4 m, vs. surfaces' mountain boulder 0.9-2.8 m), with its own placement logic entirely.
- If avioweave/boulders ships real rock-type-aware geometry later (granite/limestone/shale/sandstone
  presets, per its README), it's worth revisiting whether `channelBoulderGeometry()` should pull
  variant shapes from there for visual consistency with mountain boulders upstream of a river — but
  that's a future decision once it exists, not one to pre-build against unimplemented code now.

### Retaining walls: a bank-stabilization structure, not a generic wall

Modeled as three named real construction types rather than one generic wall mesh, because they're
built and look different for real engineering reasons (see `bank-walls.js` header comment for the
sourcing — USDA NRCS Engineering Field Handbook ch.16, FHWA HEC-23):

- **gabion** — stacked wire-mesh baskets filled with graded stone; permeable (drains, relieving the
  hydrostatic pressure that would push over a solid wall) and flexible (settles with bank movement).
- **riprapFaced** — a sloped revetment of large angular rock over a graded/filter layer; the
  continuous-engineered-bank version of the loose riprap avioweave/surfaces already scatters as ground
  clutter, not duplicated here since this is a wall segment along a bank, not scattered individual rocks.
- **sheetPile** — vertical interlocking corrugated steel/vinyl sheets, used where space is tight or a
  hard vertical edge is wanted (bridge abutments, developed banks).

### Waterfalls: generic small cascade, not a named Skyline Drive falls

Lewis mentioned "a few small waterfalls on skyline that i'm aware of" without naming one. Researched the
real falls reachable from Skyline Drive before deciding how to ground this (not before deciding whether
to guess a name — that was never on the table):

- Every named waterfall on or near Skyline Drive — Dark Hollow (70 ft), Lewis Falls (81 ft), Rose River
  Falls (67 ft), South River Falls (83 ft), Overall Run Falls (93 ft, the park's tallest), Doyles River
  Falls (28/63 ft upper/lower), Jones Run Falls (42 ft), Whiteoak Canyon Falls (86 ft), Cedar Run Falls
  (34 ft), Lands Run Falls (~80 ft) — is a dedicated hike of a mile or more from the road, confirmed via
  the National Park Service's own waterfalls page (nps.gov/shen/planyourvisit/waterfalls.htm) and the
  park's visitor-trail PDFs. None of them is "small" by drop height, and Lewis didn't name one.
- The NPS page itself draws the exact distinction this feature models: *"Besides small cascades along
  streams, there are large and lovely waterfalls in each section."* The park explicitly treats small
  streambed cascades as a separate, more common feature from its big named falls-requiring-a-hike.
- **Decision: build the generic feature** — a short rocky ledge/step a stream tumbles over (0.3-1.8 m
  drop, well under head height, sparsely spaced — most of a stream is flat riffle/run) — rather than
  modeling or naming any specific real falls on Lewis's behalf. If Lewis later confirms he means a
  specific one (or wants the park's named falls modeled as their own dedicated, taller set-pieces
  alongside this generic cascade feature), that's a follow-up, not a guess to make now.
- A cascade step's lip is, physically, the same kind of grade-control rock as a channel-boulders
  `crossSill` structure, so `cascades.js` reuses `channelBoulderGeometry()` directly for the lip rocks
  rather than inventing a third rock mesh.

## Open questions

- `InstancedMesh` vs `BatchedMesh` for channel boulders: the first pass uses one shared geometry across
  all instances (an `InstancedMesh` limitation) rather than true per-variant shapes — surfaces' approach
  (`BatchedMesh`, one draw call, real per-instance geometry IDs) is the better fit once draw-call/triangle
  budgets are checked against a working demo scene, same as avioweave/boulders flagged for itself.
- Real water-surface clipping/refraction for the `submersion` value baked into each boulder's plan
  record — currently approximated with per-instance color darkening; wiring it to the actual water
  surface shader's uniforms is pending that shader existing.
- Whether bank walls need LOD geometry beyond the `lod` parameter already threaded through
  `bankWallGeometry()` (currently only sheet-pile's rib count changes by LOD) — needs a visual pass at
  flight-sim viewing distances.
- Whether the park's named big falls (Dark Hollow, Overall Run, etc.) should get their own dedicated,
  taller set-piece geometry distinct from this generic small-cascade feature — open until Lewis weighs in.

## License

MIT.
