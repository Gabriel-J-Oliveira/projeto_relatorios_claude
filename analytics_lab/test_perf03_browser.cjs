// Reusable authenticated RV-v2 performance baseline. Writes only when the
// existing isolated E2E business-flow test is explicitly enabled.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const base = new URL(process.env.RV_V2_TEST_URL || 'https://relatorios.control.local/rv-v2/');
assert.equal(base.href, 'https://relatorios.control.local/rv-v2/', 'Benchmark is restricted to RV-v2 homol.');
const secureDir = path.join(os.homedir(), '.codex', 'secure', 'rv-v2-qa');
const statePath = path.join(secureDir, 'storage-state.json');
const output = path.resolve(process.env.RV_V2_PERF_OUTPUT || 'artifacts/perf-03');
const sampleCount = Number(process.env.RV_V2_PERF_SAMPLES || 3);
const only = (process.env.RV_V2_PERF_ONLY || '').split('|').filter(Boolean);
let priorData = null;
try { priorData = JSON.parse(fs.readFileSync(path.join(output, 'results.json'), 'utf8')); } catch {}
const results = [];
const failures = [];
const routeCases = [
  ['Dashboard · Visão geral', 'overview', 'dashboard'],
  ['Dashboard · Financeiro', 'expenses', 'dashboard'],
  ['Dashboard · Clientes', 'clients', 'dashboard'],
  ['Dashboard · Explorador', 'explorer', 'dashboard'],
  ['Relatórios', 'reports', 'reports'],
  ['Solicitações corporativas', 'reports/corporate', 'corporate'],
  ['Histórico legado', 'legacy', 'legacy'],
  ['Adiantamentos', 'advances', 'office'],
  ['Técnicos', 'technicians', 'office'],
  ['Clientes', 'customers', 'office'],
  ['Manutenção', 'maintenance', 'office'],
  ['Usuários', 'users', 'office'],
  ['Permissões', 'access', 'office'],
  ['Ajuda', 'help', 'office'],
  ['Criar relatório · formulário', 'reports/create', 'create'],
];

const now = () => Number(process.hrtime.bigint()) / 1e6;
const safePath = value => {
  try {
    const url = new URL(value);
    const detail = url.pathname.endsWith('/api/dashboard/') ? url.searchParams.get('detail') : null;
    return url.pathname + (detail && ['operational', 'financial', 'items'].includes(detail) ? `?detail=${detail}` : '');
  } catch { return String(value); }
};
const percentile = (values, p) => {
  if (values.length < 5) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.ceil(p * sorted.length) - 1].toFixed(1));
};
const stats = values => {
  const xs = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!xs.length) return null;
  return { n: xs.length, median: Number(xs[Math.floor(xs.length / 2)].toFixed(1)),
    min: Number(xs[0].toFixed(1)), max: Number(xs.at(-1).toFixed(1)), p95: percentile(xs, .95) };
};

function secureOutput() {
  fs.mkdirSync(output, { recursive: true });
  if (process.platform === 'win32') {
    const { execFileSync } = require('node:child_process');
    const identity = execFileSync('whoami', { encoding: 'utf8' }).trim();
    execFileSync('icacls', [output, '/inheritance:r', '/grant:r', `${identity}:(OI)(CI)F`], { stdio: 'ignore' });
  } else fs.chmodSync(output, 0o700);
}

async function authenticatedContext(browser) {
  if (fs.existsSync(statePath)) {
    const context = await browser.newContext({ storageState: statePath, ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 960 } });
    const page = await context.newPage();
    try {
      const response = await page.goto(new URL('analytics-lab/#overview', base).href,
        { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.locator('#navigation').waitFor({ timeout: 12000 });
      assert(response?.ok() || response?.status() === 304, `RV-v2 bootstrap returned HTTP ${response?.status()}`);
      assert((await page.locator('#dataset').innerText()).trim(), 'Authenticated username label missing.');
      await context.storageState({ path: statePath });
      if (process.platform !== 'win32') fs.chmodSync(statePath, 0o600);
      return context;
    } catch (error) {
      await context.close();
      if (!process.env.RV_V2_PERF_MANUAL_AUTH) throw new Error(`Saved session is invalid; manual auth required: ${error.message}`);
    }
  } else if (!process.env.RV_V2_PERF_MANUAL_AUTH) {
    throw new Error('No protected Playwright storageState; set RV_V2_PERF_MANUAL_AUTH=1 for one manual login.');
  }

  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  const login = new URL('login/', base);
  login.searchParams.set('next', '/rv-v2/analytics-lab/#overview');
  await page.goto(login.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
  console.log('A janela Playwright está no login; conclua a autenticação manual para habilitar as medições.');
  await page.waitForURL(url => url.pathname.includes('/analytics-lab/'), { waitUntil: 'domcontentloaded', timeout: 300000 });
  await page.locator('#navigation').waitFor({ timeout: 20000 });
  assert((await page.locator('#dataset').innerText()).trim(), 'Authenticated username label missing after login.');
  fs.mkdirSync(secureDir, { recursive: true });
  await context.storageState({ path: statePath });
  if (process.platform === 'win32') {
    const { execFileSync } = require('node:child_process');
    const identity = execFileSync('whoami', { encoding: 'utf8' }).trim();
    execFileSync('icacls', [secureDir, '/inheritance:r', '/grant:r', `${identity}:(OI)(CI)F`], { stdio: 'ignore' });
  } else { fs.chmodSync(secureDir, 0o700); fs.chmodSync(statePath, 0o600); }
  await context.close();
  const verify = await browser.newContext({ storageState: statePath, ignoreHTTPSErrors: true });
  const check = await verify.newPage();
  await check.goto(new URL('analytics-lab/#overview', base).href, { waitUntil: 'domcontentloaded' });
  await check.locator('#navigation').waitFor({ timeout: 15000 });
  await verify.close();
  return browser.newContext({ storageState: statePath, ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 960 } });
}

async function attachTelemetry(page, sample) {
  const inflight = new Map();
  sample.pending = inflight;
  page.on('request', request => inflight.set(request, now()));
  page.on('response', response => {
    const request = response.request();
    const start = inflight.get(request);
    if (start == null) return;
    inflight.delete(request);
    sample.requests.push({ method: request.method(), path: safePath(response.url()), status: response.status(),
      elapsedMs: Number((now() - start).toFixed(1)), bytes: Number(response.headers()['content-length']) || null });
    if (response.status() >= 400) sample.httpFailures.push({ path: safePath(response.url()), status: response.status() });
  });
  page.on('requestfailed', request => {
    inflight.delete(request);
    sample.failedRequests.push({ method: request.method(), path: safePath(request.url()), reason: request.failure()?.errorText || 'failed' });
  });
  page.on('pageerror', error => sample.consoleErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') sample.consoleErrors.push(message.text().slice(0, 300)); });
  await page.addInitScript(() => {
    window.__perf03 = { longTasks: [], frames: { n: 0, slow: 0, maxGap: 0 }, last: 0 };
    try { new PerformanceObserver(list => window.__perf03.longTasks.push(...list.getEntries().map(x => Math.round(x.duration))))
      .observe({ type: 'longtask', buffered: true }); } catch {}
    const frame = timestamp => {
      const state = window.__perf03;
      if (state.last) { const gap = timestamp - state.last; state.frames.n++; if (gap > 20) state.frames.slow++; state.frames.maxGap = Math.max(state.frames.maxGap, gap); }
      state.last = timestamp; requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

async function waitForNetworkQuiet(sample, quietMs = 450, timeoutMs = 12000) {
  const start = now();
  let quietStart = sample.pending.size ? 0 : now();
  while (now() - start < timeoutMs) {
    if (sample.pending.size === 0) {
      if (!quietStart) quietStart = now();
      if (now() - quietStart >= quietMs) return;
    } else quietStart = 0;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}

async function waitRoute(page, type, target = '') {
  if (type === 'dashboard') {
    await page.locator(`#content[data-page="${target}"][aria-busy="false"]`).waitFor({ timeout: 45000 });
    if (target === 'overview') await page.waitForFunction(() =>
      !document.querySelector('#kpis')?.hidden && document.querySelector('#kpis')?.innerText.trim().length > 0,
    null, { timeout: 30000 });
    return;
  }
  if (type === 'reports') await page.locator('#reports-workspace').waitFor({ timeout: 30000 });
  else if (type === 'corporate') await page.locator('#office').waitFor({ timeout: 30000 });
  else if (type === 'legacy' || type === 'office') await page.locator('#office h1').waitFor({ timeout: 30000 });
  else if (type === 'create') await page.locator('#report-create-workspace').waitFor({ timeout: 30000 });
  else if (type === 'review') await page.locator('#financial-review-workspace').waitFor({ timeout: 30000 });
  else if (type === 'consult') await page.locator('#financial-consultation-workspace').waitFor({ timeout: 30000 });
  const selector = type === 'reports' ? '#reports-workspace' : type === 'review' ? '#financial-review-workspace' :
    type === 'consult' ? '#financial-consultation-workspace' : type === 'create' ? '#report-create-workspace' : '#office';
  await page.waitForFunction(selector => {
    const area = document.querySelector(selector);
    return area && !area.hidden && !/Consultando|Carregando/i.test(area.innerText || '') && (area.innerText || '').trim().length > 20;
  }, selector, { timeout: 35000 });
}

async function navMetrics(page) {
  return page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    const entries = performance.getEntriesByType('resource');
    const p = window.__perf03 || { longTasks: [], frames: {} };
    return { responseStartMs: Math.round(n?.responseStart || 0), domContentLoadedMs: Math.round(n?.domContentLoadedEventEnd || 0),
      loadMs: Math.round(n?.loadEventEnd || 0), fcpMs: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0),
      lcpMs: Math.round(performance.getEntriesByType('largest-contentful-paint').at(-1)?.startTime || 0),
      transferBytes: entries.reduce((sum, e) => sum + (e.transferSize || 0), n?.transferSize || 0),
      resourceCount: entries.length, longTasksMs: p.longTasks, frames: p.frames,
      heapBytes: performance.memory?.usedJSHeapSize || null };
  });
}

async function sampleOperation(browser, name, task, options = {}) {
  if (only.length && !only.includes(name)) return;
  const samples = [];
  const count = options.samples || sampleCount;
  for (let i = 0; i < count; i++) {
    const record = { index: i + 1, requests: [], failedRequests: [], httpFailures: [], consoleErrors: [] };
    const context = await browser.newContext({ storageState: options.auth === false ? undefined : statePath,
      ignoreHTTPSErrors: true, viewport: { width: 1440, height: 960 } });
    const page = await context.newPage();
    await attachTelemetry(page, record);
    const start = now();
    try {
      const detail = await task(page, context, record);
      await waitForNetworkQuiet(record);
      record.elapsedMs = Number((now() - start).toFixed(1));
      record.detail = detail || {};
      if (options.screenshot && i === 0) {
        const file = `${String(results.length + 1).padStart(2, '0')}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
        await page.screenshot({ path: path.join(output, file), fullPage: true, animations: 'disabled' }); record.screenshot = file;
      }
      const browserData = await navMetrics(page).catch(() => ({}));
      record.browser = browserData;
      record.endpointMs = record.requests.map(x => x.elapsedMs);
      samples.push(record);
    } catch (error) {
      record.elapsedMs = Number((now() - start).toFixed(1));
      record.error = error.stack || String(error);
      failures.push({ operation: name, sample: i + 1, error: error.message });
      console.warn(`PERF-03 sample failed: ${name} #${i + 1}: ${error.message}`);
      try {
        const file = `${String(results.length + 1).padStart(2, '0')}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-failure-${i + 1}.png`;
        await page.screenshot({ path: path.join(output, file), fullPage: true }); record.screenshot = file;
      } catch {}
      samples.push(record);
    } finally { await context.close(); }
  }
  results.push({ name, samples, summary: { completionMs: stats(samples.map(x => x.elapsedMs)),
    responseMs: stats(samples.map(x => x.browser?.responseStartMs)), usableMs: stats(samples.map(x => x.detail?.usableMs)),
    endpointMs: stats(samples.flatMap(x => x.endpointMs || [])), transferredBytes: stats(samples.map(x => x.detail?.responseBytes || x.browser?.transferBytes).filter(Boolean)),
    dclMs: stats(samples.map(x => x.browser?.domContentLoadedMs)), fcpMs: stats(samples.map(x => x.browser?.fcpMs)),
    lcpMs: stats(samples.map(x => x.browser?.lcpMs)), loadMs: stats(samples.map(x => x.browser?.loadMs)),
    longTasksCount: stats(samples.map(x => x.browser?.longTasksMs?.length || 0)),
    longTaskTotalMs: stats(samples.map(x => (x.browser?.longTasksMs || []).reduce((sum, value) => sum + value, 0))),
    heapBytes: stats(samples.map(x => x.browser?.heapBytes).filter(Boolean)),
    fps: stats(samples.map(x => x.browser?.frames?.n && x.elapsedMs ? x.browser.frames.n * 1000 / x.elapsedMs : null).filter(Boolean)),
    slowFramePercent: stats(samples.map(x => x.browser?.frames?.n ? 100 * x.browser.frames.slow / x.browser.frames.n : null).filter(Number.isFinite)),
    maxFrameGapMs: stats(samples.map(x => x.browser?.frames?.maxGap).filter(Boolean)) } });
  console.log(`PERF-03 ${name}: ${stats(samples.map(x => x.elapsedMs))?.median ?? 'n/a'} ms median; ${samples.filter(x => !x.error).length}/${samples.length} samples`);
}

async function navigationOperation(page, target, type) {
  const started = now();
  await page.goto(new URL(`analytics-lab/#${target}`, base).href, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await waitRoute(page, type, target);
  const navigation = await navMetrics(page);
  return { usableMs: Number((now() - started).toFixed(1)), domContentLoadedMs: navigation.domContentLoadedMs,
    fcpMs: navigation.fcpMs, lcpMs: navigation.lcpMs };
}

function summarizeRequests() {
  const map = new Map();
  for (const result of results) for (const sample of result.samples) for (const req of sample.requests) {
    const key = `${req.method} ${req.path}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(req.elapsedMs);
  }
  return [...map].map(([endpoint, values]) => ({ endpoint, ...stats(values) })).sort((a, b) => b.median - a.median);
}

function summarizeE2eRequests(requests) {
  let reviewPostNumber = 0;
  const classify = request => {
    const p = request.path;
    if (/\/travel\/create\//.test(p)) return 'E2E API · criar/enviar RV';
    if (/\/autosave\//.test(p)) return 'E2E API · autosave';
    if (/\/save\//.test(p)) return 'E2E API · salvar edição/rascunho';
    if (/\/financeiro\/valores\//.test(p)) return 'E2E API · aprovação parcial';
    if (/\/rateio\//.test(p)) return 'E2E API · salvar rateio';
    if (/\/itens\/despesa\//.test(p)) return 'E2E API · decisão de item';
    if (/\/files\/.*\/remove\//.test(p)) return 'E2E API · remover comprovante';
    if (/\/anexos\/.*\/preview\//.test(p)) return 'E2E API · preview de comprovante';
    if (/\/anexos\/.*\/baixar\//.test(p)) return 'E2E API · download de comprovante';
    if (/\/anexos\//.test(p)) return 'E2E API · comprovante';
    if (/\/analytics-lab\/api\/review\//.test(p) && request.method === 'POST')
      return ++reviewPostNumber === 1 ? 'E2E API · aprovar solicitação' : 'E2E API · reabrir solicitação';
    if (/\.pdf$|\.zip$|\/pdf(?:-|\/)/i.test(p)) return 'E2E documento · PDF/ZIP';
    if (/\/consultation\//.test(p)) return 'E2E API · consulta final';
    return null;
  };
  const groups = new Map();
  for (const request of requests) {
    const name = classify(request); if (!name) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(request);
  }
  return [...groups].map(([name, values]) => ({ name, samples: values.map((value, index) => ({ index: index + 1,
    elapsedMs: value.elapsedMs, detail: { status: value.status, method: value.method, path: value.path, bytes: value.bytes } })),
    summary: { completionMs: stats(values.map(value => value.elapsedMs)), endpointMs: stats(values.map(value => value.elapsedMs)),
      usableMs: null, transferredBytes: stats(values.map(value => value.bytes).filter(Boolean)) } }));
}

function reportHtml(data) {
  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bars = data.operations.filter(x => x.summary.completionMs).map(x => ({ name: x.name, ms: x.summary.completionMs.median })).sort((a, b) => b.ms - a.ms);
  const max = Math.max(1, ...bars.map(x => x.ms));
  const table = data.operations.map(x => `<tr><th>${esc(x.name)}</th><td>${x.summary.completionMs?.median ?? '—'}</td><td>${x.summary.completionMs?.p95 ?? 'n/a (&lt;5 amostras)'}</td><td>${x.summary.completionMs?.min ?? '—'} / ${x.summary.completionMs?.max ?? '—'}</td><td>${x.summary.usableMs?.median ?? '—'}</td><td>${x.summary.endpointMs?.median ?? '—'}</td><td>${x.summary.fcpMs?.median ?? '—'} / ${x.summary.lcpMs?.median ?? '—'}</td><td>${x.summary.transferredBytes?.median ?? '—'}</td><td>${x.summary.longTasksCount?.median ?? '—'}</td><td>${x.summary.fps?.median?.toFixed?.(1) ?? '—'} / ${x.summary.slowFramePercent?.median?.toFixed?.(1) ?? '—'}%</td><td>${x.summary.heapBytes?.median ?? '—'}</td><td>${x.samples.filter(s => !s.error).length}/${x.samples.length}</td></tr>`).join('');
  const endpointTable = data.endpoints.slice(0, 35).map(x => `<tr><td><code>${esc(x.endpoint)}</code></td><td>${x.median}</td><td>${x.p95 ?? '—'}</td><td>${x.n}</td></tr>`).join('');
  const chart = bars.map(x => `<div class="barrow"><span>${esc(x.name)}</span><div class="track"><i style="width:${Math.max(2, 100 * x.ms / max)}%"></i></div><b>${x.ms.toFixed(0)} ms</b></div>`).join('');
  const evidence = data.operations.flatMap(o => o.samples.filter(s => s.screenshot).map(s => `<a href="${esc(s.screenshot)}"><img src="${esc(s.screenshot)}" alt="${esc(o.name)}"><span>${esc(o.name)} · amostra ${s.index}</span></a>`)).join('');
  const animation = data.animationInventory.map(x => `<tr><td>${esc(x.area)}</td><td>${esc(x.trigger)}</td><td>${esc(x.implementation)}</td><td>${esc(x.expected)}</td></tr>`).join('');
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RV-v2 · PERF-03</title><style>
  :root{color-scheme:light;--ink:#17212b;--muted:#647483;--line:#d9e1e8;--blue:#1967b2;--bg:#f3f6f9}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,Segoe UI,sans-serif}.wrap{max-width:1380px;margin:auto;padding:34px 28px}header{padding:26px 30px;background:#102c3b;color:white;border-radius:12px}h1{margin:0;font-size:28px}header p{margin:8px 0 0;color:#c7d9e3}.meta{display:flex;gap:22px;flex-wrap:wrap;margin-top:18px}main{display:grid;gap:18px;margin-top:18px}.card{background:white;border:1px solid var(--line);border-radius:10px;padding:20px 22px;box-shadow:0 3px 12px #1524350a}h2{margin:0 0 12px;font-size:19px}h3{font-size:15px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{font-weight:650}code{overflow-wrap:anywhere}.barrow{display:grid;grid-template-columns:minmax(170px,260px) 1fr 84px;gap:12px;align-items:center;margin:8px 0}.track{height:10px;background:#e8eff5;border-radius:10px;overflow:hidden}.track i{height:100%;display:block;background:linear-gradient(90deg,#137d9d,#3180d6);border-radius:10px}.evidence{display:flex;gap:12px;flex-wrap:wrap}.evidence a{width:min(32%,370px);background:white;border:1px solid var(--line);padding:8px;border-radius:8px;color:var(--ink);text-decoration:none}.evidence img{width:100%;height:190px;object-fit:cover;object-position:top;border-radius:4px}.muted{color:var(--muted)}.warn{border-left:4px solid #d68a16}.bad{color:#a52c2c}pre{white-space:pre-wrap;overflow-wrap:anywhere}@media(max-width:760px){.wrap{padding:16px}.barrow{grid-template-columns:1fr 65px}.barrow span{grid-column:1/-1}.evidence a{width:100%}.card{overflow:auto}}</style><div class="wrap"><header><h1>Benchmark de performance · RV-v2</h1><p>PERF-03 · somente medição · release servida f9010f7 · ambiente isolado de homologação</p><div class="meta"><span>Executado: ${esc(data.generatedAt)}</span><span>URL: ${esc(data.base)}</span><span>Amostras padrão: ${data.sampleCount}</span><span>Login AD: não medido (desabilitado)</span></div></header><main>
  <section class="card"><h2>Resumo por operação</h2><p class="muted">Mediana, extremos e latências do browser. P95 é exibido somente com pelo menos 5 amostras; “n/a” significa amostragem insuficiente. Tempos de resposta são observados no navegador e incluem rede + servidor. FCP/LCP são valores de navegação; FPS e percentual de frames &gt;20 ms são estimativas de requestAnimationFrame. Bytes, long tasks e heap são aproximados e dependem do Chromium.</p><table><thead><tr><th>Operação</th><th>Mediana (ms)</th><th>P95 (ms)</th><th>Mín / máx (ms)</th><th>UI utilizável (ms)</th><th>Endpoint mediano (ms)</th><th>FCP / LCP (ms)</th><th>Bytes medianos</th><th>Long tasks (med.)</th><th>FPS / frames lentos</th><th>Heap (med. bytes)</th><th>Sucesso</th></tr></thead><tbody>${table}</tbody></table></section>
  <section class="card"><h2>Comparação visual dos tempos</h2>${chart}</section>
  <section class="card"><h2>Endpoints observados mais lentos</h2><table><thead><tr><th>Método e rota (sem query)</th><th>Mediana ms</th><th>P95 ms</th><th>N</th></tr></thead><tbody>${endpointTable || '<tr><td colspan="4">Nenhuma resposta observada.</td></tr>'}</tbody></table></section>
  <section class="card"><h2>Rede, renderização e estabilidade</h2><p>Erros de console: <b>${data.totals.consoleErrors}</b> · requisições falhas: <b>${data.totals.failedRequests}</b> · HTTP ≥ 400: <b>${data.totals.httpFailures}</b> · long tasks ≥ 50 ms observadas: <b>${data.totals.longTasks}</b>.</p><p>Heap JS e long tasks dependem do suporte do Chromium. FPS é uma amostragem aproximada de requestAnimationFrame e não equivale a telemetria de GPU. Volumes usam Resource Timing/content-length e podem ser subestimados por cache/transferência comprimida.</p></section>
  <section class="card warn"><h2>Limitações de atribuição</h2><ul><li>Não foi ativado DEBUG nem alterado Nginx. O benchmark mede HTTP no browser, não tempo SQL isolado.</li><li>pg_stat_statements não está disponível/foi confirmado no ambiente; os logs Nginx consultados não expõem $request_time. Consultas SQL por endpoint ficam fora desta baseline.</li><li>A autenticação interativa/AD não é comparável nesta rodada; medimos carregamento do login GET e retomada autenticada via sessão local protegida.</li><li>Operações financeiras de escrita só podem ser medidas pelo teste E2E identificado. A execução/cleanup aparece separada se autorizada no ambiente.</li></ul></section>
  <section class="card"><h2>Inventário de motion</h2><table><thead><tr><th>Área</th><th>Ação de disparo</th><th>Implementação observada</th><th>Comportamento esperado</th></tr></thead><tbody>${animation}</tbody></table><p>Transições avaliadas por amostras de navegação/tema/paleta; o inventário de CSS/JS é estático e não prova que cada animação ocorreu em toda combinação.</p></section>
  <section class="card"><h2>Plano de investigação priorizado</h2><ol><li>Priorizar operações com mediana alta e endpoint dominante: correlacionar requisições lentas a logs/APM e consultas em ambiente controlado, sem alterar a configuração desta baseline.</li><li>Se o custo estiver antes da resposta, inspecionar rede, latência de origem, cache e tamanho dos bundles.</li><li>Se HTTP for rápido mas a conclusão de UI longa, perfilar tarefas longas, ciclos de layout, DOM e componentes de visualização.</li><li>Repetir baseline em horários e concorrência controlados antes de qualquer otimização; comparar p95 com ≥5 amostras.</li><li>Investigar aumento sustentado de heap por ciclo prolongado com heap snapshots dedicados e mesma sequência de rotas.</li></ol></section>
  <section class="card ${data.networkIssues.length ? 'warn' : ''}"><h2>Ocorrências observadas</h2>${data.networkIssues.length ? `<table><thead><tr><th>Operação</th><th>Tipo</th><th>Rota</th><th>Detalhe</th></tr></thead><tbody>${data.networkIssues.map(x => `<tr><td>${esc(x.operation)} · ${esc(x.sample)}</td><td>${esc(x.kind)}</td><td><code>${esc(x.path || '')}</code></td><td>${esc(x.status || x.reason || x.text || '')}</td></tr>`).join('')}</tbody></table>` : '<p>Nenhuma falha de rede ou erro de console na baseline consolidada.</p>'}<ul>${data.notes.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>
  ${evidence ? `<section class="card"><h2>Evidências visuais (dados de homologação; pasta local protegida)</h2><div class="evidence">${evidence}</div></section>` : ''}
  <section class="card"><h2>Dados brutos e divergências</h2><p><a href="results.json">Baixar resultados JSON</a></p><pre>${esc(JSON.stringify(data.failures, null, 2))}</pre></section>
  </main></div></html>`;
}

async function main() {
  secureOutput();
  const browser = await chromium.launch({ headless: process.env.RV_V2_PERF_HEADED !== '1' && process.env.RV_V2_PERF_MANUAL_AUTH !== '1' });
  let context;
  try {
    context = await authenticatedContext(browser);
    const verify = await context.newPage();
    await verify.goto(new URL('analytics-lab/#overview', base).href, { waitUntil: 'domcontentloaded' });
    assert(await verify.locator('#navigation').isVisible(), 'Programmatic auth preflight failed.');
    await context.close(); context = null;

    // Unauthenticated login GET: cold context and a cached reload in the same context.
    await sampleOperation(browser, 'Login · carregamento frio', async page => {
      const started = now();
      await page.goto(new URL('login/', base).href, { waitUntil: 'load', timeout: 45000 });
      await page.locator('form').waitFor();
      return { usableMs: Number((now() - started).toFixed(1)) };
    }, { auth: false, samples: 5, screenshot: true });
    await sampleOperation(browser, 'Login · recarga com cache', async (page, ctx) => {
      await page.goto(new URL('login/', base).href, { waitUntil: 'load', timeout: 45000 });
      const started = now();
      await page.reload({ waitUntil: 'load', timeout: 45000 });
      await page.locator('form').waitFor();
      return { usableMs: Number((now() - started).toFixed(1)) };
    }, { auth: false, samples: 5 });

    await sampleOperation(browser, 'Sistema · sessão e shell inicial', async page => {
      const start = now();
      await page.goto(new URL('analytics-lab/#overview', base).href, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.locator('#navigation').waitFor({ timeout: 20000 });
      return { usableMs: Number((now() - start).toFixed(1)), labelPresent: Boolean((await page.locator('#dataset').innerText()).trim()) };
    }, { samples: 5, screenshot: true });

    for (const [name, target, type] of routeCases) {
      await sampleOperation(browser, name, page => navigationOperation(page, target, type), { screenshot: ['Dashboard · Visão geral', 'Relatórios', 'Solicitações corporativas'].includes(name) });
    }

    await sampleOperation(browser, 'Dashboard · alternância de abas', async page => {
      const start = now();
      await navigationOperation(page, 'overview', 'dashboard');
      for (const tab of ['expenses', 'clients', 'explorer', 'overview']) {
        await page.locator(`#view-${tab}-tab`).click();
        await page.locator(`#content[data-page="${tab}"][aria-busy="false"]`).waitFor({ timeout: 45000 });
      }
      return { usableMs: Number((now() - start).toFixed(1)), route: new URL(page.url()).hash };
    });

    for (const tab of ['expenses', 'clients', 'explorer']) {
      await sampleOperation(browser, `Dashboard · aba individual · ${tab}`, async page => {
        await navigationOperation(page, 'overview', 'dashboard');
        const started = now();
        await page.locator(`#view-${tab}-tab`).click();
        await page.locator(`#content[data-page="${tab}"][aria-busy="false"]`).waitFor({ timeout: 45000 });
        return { usableMs: Number((now() - started).toFixed(1)), target: tab };
      });
    }

    await sampleOperation(browser, 'Relatórios · pesquisa e paginação', async page => {
      await navigationOperation(page, 'reports', 'reports');
      const started = now();
      const input = page.locator('#editorial-query');
      await input.fill('RV-');
      await page.waitForTimeout(220);
      const count = await page.locator('#editorial-count').innerText();
      await input.fill('');
      const next = page.locator('#editorial-pagination button').last();
      if (await next.count() && await next.isEnabled().catch(() => false)) await next.click();
      return { usableMs: Number((now() - started).toFixed(1)), countText: count.slice(0, 80) };
    });

    await sampleOperation(browser, 'Relatórios · atualização direta de rota', page => navigationOperation(page, 'reports', 'reports'));
    await sampleOperation(browser, 'Formulário · preencher sem salvar', async page => {
      const started = now();
      await navigationOperation(page, 'reports/create', 'create');
      const firstInput = page.locator('#report-create-workspace input:visible').first();
      if (await firstInput.count()) await firstInput.fill('PERF-03 preenchimento local');
      const fields = await page.locator('#report-create-workspace input:visible, #report-create-workspace textarea:visible').count();
      return { usableMs: Number((now() - started).toFixed(1)), editableFieldCount: fields, writes: 0 };
    });

    for (const [name, target, type] of [
      ['Conferência financeira · relatório 341', 'reports/review/341', 'review'],
      ['Consulta final · relatório 327', 'reports/view/327', 'consult'],
    ]) {
      await sampleOperation(browser, name, async page => {
        const started = now();
        await page.goto(new URL(`analytics-lab/#${target}`, base).href, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await waitRoute(page, type, target);
        return { usableMs: Number((now() - started).toFixed(1)) };
      }, { samples: 3, screenshot: true });
    }

    await sampleOperation(browser, 'Comprovante · preview PDF protegido', async page => {
      const started = now();
      const response = await page.request.get(new URL('relatorios/anexos/857/preview/', base).href, { timeout: 30000 });
      const body = await response.body();
      assert.equal(response.status(), 200, `Attachment preview returned HTTP ${response.status()}`);
      assert.match(response.headers()['content-type'] || '', /application\/pdf/i);
      return { usableMs: Number((now() - started).toFixed(1)), status: response.status(),
        contentType: response.headers()['content-type'], responseBytes: body.length, cacheControl: response.headers()['cache-control'] || '' };
    }, { samples: 5 });

    await sampleOperation(browser, 'Aparência · tema e paleta', async page => {
      await navigationOperation(page, 'overview', 'dashboard');
      const start = now();
      await page.locator('#appearance').click();
      await page.locator('#appearance-panel').waitFor({ state: 'visible' });
      const light = page.locator('#appearance-panel [data-appearance-theme="light"]');
      await light.click();
      const palette = page.locator('#appearance-palettes input[name="appearance-palette"]').first();
      if (await palette.count()) await palette.check({ force: true });
      const dark = page.locator('#appearance-panel [data-appearance-theme="dark"]');
      await dark.click();
      return { usableMs: Number((now() - start).toFixed(1)), paletteCount: await page.locator('#appearance-palettes input[name="appearance-palette"]').count() };
    });

    for (const theme of ['dark', 'light']) {
      await sampleOperation(browser, `Aparência · tema individual · ${theme}`, async page => {
        await navigationOperation(page, 'overview', 'dashboard');
        await page.locator('#appearance').click();
        await page.locator('#appearance-panel').waitFor({ state: 'visible' });
        const started = now();
        await page.locator(`#appearance-panel [data-appearance-theme="${theme}"]`).click();
        await page.waitForFunction(expected => document.documentElement.dataset.theme === expected, theme, { timeout: 15000 });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        return { usableMs: Number((now() - started).toFixed(1)), theme };
      });
    }
    await sampleOperation(browser, 'Aparência · paleta individual', async page => {
      await navigationOperation(page, 'overview', 'dashboard');
      await page.locator('#appearance').click();
      await page.locator('#appearance-panel').waitFor({ state: 'visible' });
      const started = now();
      const palette = page.locator('#appearance-palettes input[name="appearance-palette"]:not(:checked)').first();
      const current = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
      await palette.check({ force: true });
      await page.waitForFunction(previous => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() !== previous, current, { timeout: 15000 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      return { usableMs: Number((now() - started).toFixed(1)), palette: await palette.inputValue() };
    });

    await sampleOperation(browser, 'Navegação prolongada · 20 ciclos', async page => {
      const heaps = [];
      const started = now();
      for (let i = 0; i < 20; i++) {
        const target = i % 2 ? 'reports' : 'overview';
        await navigationOperation(page, target, target === 'reports' ? 'reports' : 'dashboard');
        heaps.push(await page.evaluate(() => performance.memory?.usedJSHeapSize || null));
      }
      const heapStart = heaps.find(Boolean) || null;
      const heapEnd = [...heaps].reverse().find(Boolean) || null;
      return { usableMs: Number((now() - started).toFixed(1)), heapStart, heapEnd,
        heapDeltaBytes: heapStart && heapEnd ? heapEnd - heapStart : null,
        heapSamples: heaps.filter(Boolean).length };
    }, { samples: 3 });

    await sampleOperation(browser, 'Concorrência controlada · 3 sessões somente leitura', async () => {
      const starts = [0, 1, 2].map(async () => {
        const ctx = await browser.newContext({ storageState: statePath, ignoreHTTPSErrors: true });
        const page = await ctx.newPage();
        const t = now(); await navigationOperation(page, 'reports', 'reports');
        const elapsed = Number((now() - t).toFixed(1)); await ctx.close(); return elapsed;
      });
      const values = await Promise.all(starts);
      return { usableMs: Math.max(...values), individualMs: values };
    }, { samples: 3 });

    if (process.env.RV_V2_PERF_WRITE_E2E === '1') {
      const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      const cookie = state.cookies.find(x => x.name === 'rv_v2_session' && x.domain.includes('relatorios.control.local'));
      assert(cookie?.value, 'Authenticated session cookie is missing.');
      const t = now(), tracePath = path.join(output, 'e2e-http.json');
      fs.rmSync(tracePath, { force: true });
      const child = spawnSync(process.execPath, [path.join(__dirname, 'test_integrated_review_browser.cjs')], {
        cwd: path.resolve(__dirname, '..'), encoding: 'utf8', timeout: 600000,
        env: { ...process.env, RV_V2_TEST_URL: base.href, RV_V2_ALLOW_HOMOL_TEST_WRITES: '1', RV_V2_TEST_SESSION: cookie.value,
          RV_V2_PERF_TRACE_PATH: tracePath },
      });
      const e2eMs = Number((now() - t).toFixed(1));
      let requests = [];
      try { requests = JSON.parse(fs.readFileSync(tracePath, 'utf8')).requests || []; } catch {}
      results.push({ name: 'E2E identificado · fluxo financeiro, anexos, PDF/ZIP e autosave', samples: [{ index: 1,
        elapsedMs: e2eMs, detail: { exitCode: child.status, output: String(child.stdout || '').slice(-1200),
          stderr: String(child.stderr || '').slice(-1000), e2eRecordsTagged: true, needsRestrictedMarkerCleanup: true } }],
        summary: { completionMs: stats([e2eMs]), usableMs: null, endpointMs: null, transferredBytes: null } });
      if (child.status !== 0) failures.push({ operation: 'E2E identificado', error: `exit ${child.status}` });
    }

    const tracePath = path.join(output, 'e2e-http.json');
    let e2eRequests = [];
    try { e2eRequests = JSON.parse(fs.readFileSync(tracePath, 'utf8')).requests || []; } catch {}
    if (e2eRequests.length) results.push(...summarizeE2eRequests(e2eRequests));

    const merged = new Map((priorData?.operations || [])
      .filter(operation => operation.name !== 'Conferência financeira · relatório 327' &&
        (operation.name !== 'E2E API · decisão/reabertura' && !operation.name.startsWith('E2E API') && !operation.name.startsWith('E2E documento')))
      .map(operation => [operation.name, operation]));
    for (const operation of results) merged.set(operation.name, operation);
    const operations = [...merged.values()];
    const mergedFailures = [...(priorData?.failures || []).filter(failure => !results.some(operation => operation.name === failure.operation)), ...failures];
    const totals = { consoleErrors: 0, failedRequests: 0, httpFailures: 0, longTasks: 0 };
    for (const operation of operations) for (const sample of operation.samples) {
      totals.consoleErrors += sample.consoleErrors?.length || 0;
      totals.failedRequests += sample.failedRequests?.length || 0;
      totals.httpFailures += sample.httpFailures?.length || 0;
      totals.longTasks += sample.browser?.longTasksMs?.length || 0;
    }
    const animationInventory = [
      { area: 'Shell · transição de tela', trigger: 'Selecionar módulo na sidebar / hash route', implementation: 'CSS/JS motion do workspace + render assíncrono', expected: 'Conteúdo entra sem bloquear navegação; observar long tasks e completion.' },
      { area: 'Dashboard · abas', trigger: 'Visão geral, Financeiro, Clientes, Explorador', implementation: 'Abas ligadas a estado e gráficos ECharts', expected: 'Conteúdo selecionado e dados atualizados; medido em 4 trocas.' },
      { area: 'Aparência · tema', trigger: 'Botões Claro/Escuro no painel de aparência', implementation: 'Tokens CSS e repaint de superfície/gráficos', expected: 'Sem navegação/reload; mudança de tema concluída.' },
      { area: 'Aparência · paleta', trigger: 'Selecionar input em #appearance-palettes', implementation: 'Tokens compartilhados por identidade', expected: 'Paleta aplica-se sem reinicializar a aplicação.' },
      { area: 'Reports · tabelas/drawers', trigger: 'Pesquisa e paginação da listagem', implementation: 'Debounce + atualização de linhas; popovers nativos', expected: 'Resposta de pesquisa sem layout bloqueado.' },
      { area: 'Formulários · campos e expansões', trigger: 'Abrir criação, preencher campos e expandir componentes', implementation: 'Componentes existentes + animação CSS/GSAP localizada', expected: 'Sem salvar na amostra de preenchimento; regressão de foco/long tasks observável.' },
    ];
    const allRequests = operations.flatMap(operation => operation.samples.flatMap(sample => sample.requests || []));
    const endpointMap = new Map();
    for (const request of allRequests) {
      const key = `${request.method} ${request.path}`;
      if (!endpointMap.has(key)) endpointMap.set(key, []);
      endpointMap.get(key).push(request.elapsedMs);
    }
    const endpoints = [...endpointMap].map(([endpoint, values]) => ({ endpoint, ...stats(values) })).sort((a, b) => b.median - a.median);
    const data = { generatedAt: new Date().toISOString(), base: base.href,
      release: process.env.RV_V2_PERF_RELEASE || 'unknown', sampleCount,
      operations, endpoints, failures: mergedFailures, totals, animationInventory,
      notes: ['Autenticação AD excluída; login GET e retomada de sessão observados.',
        'Medições de endpoint são round-trip browser (rede + servidor), não SQL isolado.',
        'O relatório 327 está aprovado: o endpoint de conferência respondeu 409 ao acesso exploratório; a bancada foi medida no relatório pendente 341.',
        'O iframe do PDF 857 cancelou a navegação com ERR_ABORTED ao desmontar o conteúdo da bancada; o GET autenticado direto respondeu 200 application/pdf e 695.475 bytes em cinco amostras (sem cache público).',
        'O teste de escrita corporativa é opt-in via RV_V2_PERF_WRITE_E2E=1 e cria exclusivamente registros marcados pelo harness E2E.'] };
    data.networkIssues = operations.flatMap(operation => operation.samples.flatMap(sample => [
      ...(sample.httpFailures || []).map(issue => ({ operation: operation.name, sample: sample.index, kind: 'HTTP', ...issue })),
      ...(sample.failedRequests || []).map(issue => ({ operation: operation.name, sample: sample.index, kind: 'request', ...issue })),
      ...(sample.consoleErrors || []).map(text => ({ operation: operation.name, sample: sample.index, kind: 'console', text })),
    ]));
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(data, null, 2));
    fs.writeFileSync(path.join(output, 'index.html'), reportHtml(data));
    console.log(JSON.stringify({ report: path.join(output, 'index.html'), operations: results.length, failures: failures.length,
      totals, e2e: process.env.RV_V2_PERF_WRITE_E2E === '1' }, null, 2));
    if (failures.length) process.exitCode = 1;
  } finally { await context?.close().catch(() => {}); await browser.close(); }
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
