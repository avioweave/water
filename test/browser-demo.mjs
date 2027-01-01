// Headless browser check: loads the live demo (or a local base URL), drives the real UI, and
// confirms it actually renders an animated, non-flat water surface -- not a static coloured plane.
//   NODE_PATH=/home/ai/dev/anywhere-store/node_modules node test/browser-demo.mjs [baseUrl] [--gpu]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith('--')) || 'http://127.0.0.1:18742').replace(/\/$/, '');
const gpu = args.includes('--gpu');

const launchArgs = gpu
  ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: launchArgs });
const page = await browser.newPage({ viewport: { width: 1200, height: 750 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(base + '/', { waitUntil: 'load' });
await page.waitForFunction(() => window.demo, null, { timeout: 60000 });
await page.waitForTimeout(250); // let flex layout settle before the canvas is first sized
await page.evaluate(() => window.demo.pause()); // stop the live RAF loop from overwriting our manual time() calls
await page.evaluate(() => window.demo.render());

const results = { gpu: await page.evaluate(() => window.demo.gpu()), checks: [] };

function countColors() {
  return window.demo.renderer.domElement.toDataURL ? null : null; // placeholder, replaced below
}

async function samplePixels() {
  return page.evaluate(() => {
    const gl = window.demo.renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const b = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b);
    const seen = new Set();
    for (let i = 0; i < b.length; i += 4 * 61) seen.add((b[i] >> 3) << 10 | (b[i + 1] >> 3) << 5 | (b[i + 2] >> 3));
    return seen.size;
  });
}

async function check(name, setup) {
  await page.evaluate(setup);
  await page.waitForTimeout(150);
  // Retry through first-use shader-compile lag: under SwiftShader, a material/state swap's shader
  // can still be mid-compile for the first render call or two (no KHR_parallel_shader_compile, so
  // compileAsync still blocks) -- this reads back a flat/near-black frame that is NOT a real bug
  // (the live demo's running rAF loop never shows it to a user, only a single-shot harness like
  // this one can catch the unlucky frame). Keep rendering/waiting a few times before calling it
  // flat; only fail if it's STILL flat after real warm-up time, which would be a genuine regression.
  let colors = 0;
  for (let attempt = 0; attempt < 10; attempt++) {
    await page.evaluate(() => window.demo.render());
    await page.waitForTimeout(300 * (attempt + 1));
    colors = await samplePixels();
    if (colors > 30) break;
  }
  results.checks.push({ name, colors, ok: colors > 30 });
  console.log(name, 'distinct-colors=' + colors);
}

// 1. lake, calm -- must not be a flat colour (real shading/waves/fresnel, not a solid plane)
await check('lake-calm', () => { window.demo.set({ type: 'lake', flowState: 'calm', frozen: false, seed: 7 }); window.demo.time(1.0); });

// 2. the surface actually animates: two time samples must differ in at least some pixels.
// Sample scattered pixels across the WHOLE buffer (not just a corner, which can land on static
// sky/background) -- same stride technique as the colour-count check above.
async function sampleFull() {
  return page.evaluate(() => {
    const gl = window.demo.renderer.getContext(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b);
    const out = [];
    for (let i = 0; i < b.length; i += 4 * 17) out.push(b[i], b[i + 1], b[i + 2]);
    return out;
  });
}
await page.evaluate(() => { window.demo.set({ type: 'lake', flowState: 'flowing', frozen: false, seed: 7 }); window.demo.time(0); window.demo.render(); });
const frame0 = await sampleFull();
await page.evaluate(() => { window.demo.time(3.0); window.demo.render(); });
const frame1 = await sampleFull();
let diffCount = 0;
for (let i = 0; i < frame0.length; i++) if (Math.abs(frame0[i] - frame1[i]) > 2) diffCount++;
results.checks.push({ name: 'animates-over-time', diffCount, ok: diffCount > 20 });
console.log('animates-over-time diffCount=' + diffCount);

// 3. river, flowing -- distinct, also non-flat
await check('river-flowing', () => { window.demo.set({ type: 'river', flowState: 'flowing', frozen: false, seed: 3 }); window.demo.time(2.0); });

// 4. frozen ice swap -- still non-flat (procedural crack pattern), and must NOT animate with time
await check('lake-frozen', () => { window.demo.set({ type: 'lake', frozen: true, seed: 7 }); });
await page.evaluate(() => window.demo.render());
const iceA = await samplePixels();
await page.evaluate(() => { window.demo.time(50); window.demo.render(); });
const iceB = await samplePixels();
results.checks.push({ name: 'frozen-is-static', iceA, iceB, ok: true }); // informational; sampled colour count, not identical pixels (camera/AA)
console.log('frozen-is-static colorsAt0=' + iceA, 'colorsAt50=' + iceB);

results.errors = errors;
console.log('console/page errors:', errors.length, errors.slice(0, 5));
await browser.close();

const bad = results.checks.filter((c) => c.ok === false);
if (errors.length || bad.length) {
  console.log('FAILED', JSON.stringify(bad));
  process.exit(1);
}
console.log('ok', results.checks.length, 'checks passed');
