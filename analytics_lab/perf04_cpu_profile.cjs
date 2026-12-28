// Read-only CDP CPU sampling of a cold authenticated RV-v2 Dashboard visit.
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

const base = new URL(process.env.RV_V2_TEST_URL || 'https://relatorios.control.local/rv-v2/');
if (base.href !== 'https://relatorios.control.local/rv-v2/') throw new Error('CPU profile is restricted to RV-v2 homol.');
const statePath = path.join(os.homedir(), '.codex', 'secure', 'rv-v2-qa', 'storage-state.json');
const outputPath = process.argv[2];
if (!outputPath) throw new Error('Usage: node perf04_cpu_profile.cjs output.json');

async function main() {
  if (!fs.existsSync(statePath)) throw new Error('Protected Playwright session is unavailable.');
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ storageState: statePath, ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 960 } });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
    await cdp.send('Profiler.start');
    const started = performance.now();
    await page.goto(new URL('analytics-lab/#overview', base).href, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.locator('#navigation').waitFor({ timeout: 20000 });
    await page.locator('#content[data-page="overview"][aria-busy="false"]').waitFor({ timeout: 45000 });
    await page.waitForTimeout(900);
    const stopped = await cdp.send('Profiler.stop');
    const elapsedMs = performance.now() - started;
    const profile = stopped.profile;
    const nodes = new Map(profile.nodes.map(node => [node.id, node.callFrame]));
    const byFrame = new Map();
    for (let index = 0; index < profile.samples.length; index++) {
      const frame = nodes.get(profile.samples[index]);
      if (!frame) continue;
      let asset = 'runtime';
      try { if (frame.url) asset = new URL(frame.url).pathname.split('/').slice(-2).join('/'); } catch {}
      const key = `${asset} · ${frame.functionName || '(anonymous)'}`;
      byFrame.set(key, (byFrame.get(key) || 0) + (profile.timeDeltas?.[index] || 1000));
    }
    const totalSampledMs = [...byFrame.values()].reduce((sum, value) => sum + value, 0) / 1000;
    const result = { capturedAt: new Date().toISOString(), release: process.env.RV_V2_PERF_RELEASE || 'unknown',
      route: 'analytics-lab/#overview', elapsedMs: Number(elapsedMs.toFixed(1)),
      sampleCount: profile.samples.length, totalSampledMs: Number(totalSampledMs.toFixed(1)),
      topFrames: [...byFrame].map(([frame, microseconds]) => ({ frame, sampledMs: Number((microseconds / 1000).toFixed(1)) }))
        .sort((a, b) => b.sampledMs - a.sampledMs).slice(0, 30) };
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ outputPath, elapsedMs: result.elapsedMs, sampleCount: result.sampleCount,
      totalSampledMs: result.totalSampledMs, topFrames: result.topFrames.slice(0, 8) }, null, 2));
    await context.close();
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exit(1); });
