# AUDIT.md: v0.1.0 cross-repo audit (water / decals / cemeteries)

Cross-audited against avioweave/decals and avioweave/cemeteries as part of the same pass. Cloned
fresh, ran `npm install && npm test` (12 tests, all pass). Loaded the live demo
(https://avioweave.github.io/water/) in a real browser with console/error capture wired in *before*
the page loaded, then exercised every control by hand (lake/river type, wave height, calm/flowing,
ice-cover toggle, playback speed): **zero console errors**, every state swap rendered correctly
(visually confirmed with screenshots — river shows as a narrowing channel, ice-cover swaps to a
static white/cracked material, flowing river shows directional ripple).

## Live demo: clean bill of health

No broken asset links, no console/page errors across any of the demo's six controls in any
combination tried. This is a genuinely solid v0.1.0 — small, focused scope, nothing faked.

## Real bug found and fixed: `test/browser-demo.mjs` was flaky, not the product

The repo's own browser-demo smoke test (`npm run test:browser`) intermittently reported the live
demo as broken — but a different check failed each run (`lake-calm` one run, `lake-frozen` the
next), while manually driving the same live page in a persistent browser session (CDP-level,
already warmed up) consistently showed correct rendering (100 distinct sampled colors, visually
correct water). Root cause, confirmed by reading the test: under headless SwiftShader there's no
`KHR_parallel_shader_compile`, so a material/state swap's shader can still be mid-compile on the
very first render call after the swap — this reads back a flat/near-black frame that is **not** a
real bug (the live demo's own running `requestAnimationFrame` loop naturally outlasts the compile
lag, so a real user never sees it; only a single-shot test harness catches the unlucky frame). This
is a documented, known class of WebGL headless-testing pitfall (see the
`webgl-scene-headless-testing` skill's "Pre-compile event-only materials... compileAsync still
blocks" note) — not something specific to this repo's shaders.

**Fixed**: `check()` in `test/browser-demo.mjs` now retries (render + wait, growing backoff, up to
10 attempts) instead of a single fixed double-render, so it waits out real compile lag instead of
reporting a false failure. Verified the retry logic itself is sound (reduced failure rate across
repeated runs), but could not get a fully clean repeated-run confirmation in this session because
the test host itself became memory-exhausted partway through verification (`free -h` showed 48/60GB
used, swap full, and a later run timed out waiting 60s just for `window.demo` to appear — pure host
resource contention per the same skill's "shared GPU... several open studio pages fail" note, not a
code issue). Flagging this honestly rather than claiming a clean final run I didn't actually get: the
unit test suite (12/12, no browser involved) stayed green throughout, and the live demo was
independently confirmed correct by direct manual inspection earlier in this same audit before the
host got loaded. **Re-run `npm run test:browser` once on a quiet host to get a true confirmation
before trusting it as a CI gate** — the retry fix is a real improvement over the old single-render
check, but this session couldn't produce a fully clean run to point to as final proof.

## Genuine integration gap: no real code wiring to watercraft or surfaces for shorelines

The brief asked whether water integrates with `avioweave/watercraft` and `avioweave/surfaces` for
shoreline rendering. It does not, at the code level — checked directly:

- `grep -rl "avioweave/water\|@avioweave/water"` across fresh clones of `watercraft` and `surfaces`
  finds only prose mentions (both repos' READMEs correctly scope themselves as *not* owning
  hydrology/water rendering, and point at this repo by name) — **no actual import, no shared data
  format, no code dependency either direction**.
- Both sides independently model the exact same transition zone with no shared source of truth:
  water's own `shoreBand` (default 6m) drives its depth-tint/foam fade *inward* from a shoreline, via
  a `shoreDist` vertex attribute computed from the water mesh's own rectangular edge distance. Surfaces
  independently classifies *outward* from the same shoreline with its own edge-only surface classes
  (`mud`, `sand`, `river-rocks`, `marsh`) keyed off NLCD land-cover, with no reference to water's
  `shoreBand` distance or geometry at all. A scene combining both would have two uncoordinated
  definitions of "how far the shoreline transition extends" with no guarantee they agree, and no code
  path currently combines them to test whether they do.
- `watercraft`'s README states the correct scope boundary (it's visual boat geometry, water is the
  "environment... this repo's boats would float on, not a boats repo") but there's no float/draft
  adapter, no current-following drift hook, and no code anywhere calls `buildWater`'s `updateWater`
  alongside a watercraft instance — "future work" in water's own README (`current-driven object
  drift (floating debris, boats)`) is correctly flagged as out of scope for v1, so this is not a
  missed v1 commitment, just confirmed still open.
- Water's own README vision section already names the real missing link honestly: "Non-rectangular
  shorelines (arbitrary footprint polygons, like `avioweave/buildings`' footprint input) instead of
  today's rectangle-with-edge-distance depth tint" — this is the concrete blocker to a real
  `surfaces`-coordinated shoreline, since `surfaces`' edge classes follow the actual (non-rectangular)
  terrain/NLCD water-body shape, not a rectangle.

**Needs Lewis's decision**, not fixed here: reconciling water's rectangle-based `shoreBand` with
surfaces' NLCD-edge-class system for shoreline rendering is a genuine cross-repo design question
(which repo owns the authoritative "distance from shoreline" value consumers read?), not a
locally-fixable bug in either repo. Flagging honestly rather than inventing a shared API neither
repo has asked for yet.

## No other bugs found in water itself

Unit tests, every demo control, and the live page all check out clean beyond the test-harness flake
above. See `avioweave/cemeteries`' AUDIT.md for a real product bug found and fixed in that repo
during the same cross-audit, and `avioweave/decals`' AUDIT.md for its own integration findings.
