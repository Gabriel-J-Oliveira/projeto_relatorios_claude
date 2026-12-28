// Requires an isolated Django instance with two clients, a technician,
// a municipality in PR, and a user allowed to create, review and reopen test RVs.
// An optional RV_V2_TEST_CLIENT_IDS makes the client pair deterministic.
const { chromium } = require('playwright');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const perfRequests = [];
const perfTracePath = process.env.RV_V2_PERF_TRACE_PATH;
const perfNow = () => Number(process.hrtime.bigint()) / 1e6;
function logPerf(method, value, elapsedMs, status, bytes = null) {
  if (!perfTracePath) return;
  try { const u = new URL(value); if (u.origin !== base.origin) return;
    const route = u.pathname.replace(/\/(travel|review)\/\d+(?=\/)/g, '/$1/:id')
      .replace(/\/anexos\/\d+(?=\/)/g, '/anexos/:id');
    perfRequests.push({ method, path: route, elapsedMs: Number(elapsedMs.toFixed(1)), status,
      bytes: Number(bytes) || null }); } catch {}
}

const base = new URL(process.env.RV_V2_TEST_URL || 'http://127.0.0.1:8187/');
const username = process.env.RV_V2_TEST_USERNAME || 'browser-fixture';
const password = process.env.RV_V2_TEST_PASSWORD || 'local-fixture-only';
const publishedHomol=base.href==='https://relatorios.control.local/rv-v2/'&&process.env.RV_V2_ALLOW_HOMOL_TEST_WRITES==='1';
assert((publishedHomol||['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) &&
  ['/', '/rv-v2/'].includes(base.pathname) && !base.username && !base.password);

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLsQAAAAASUVORK5CYII=', 'base64');
const api = 'analytics-lab/api/';
const url = path => new URL(path, base).href;

async function login(browser) {
  const page = await browser.newPage({ reducedMotion: 'reduce', ignoreHTTPSErrors:publishedHomol });
  page.setDefaultTimeout(10000);
  const starts = new WeakMap();
  page.on('request', request => starts.set(request, perfNow()));
  page.on('response', response => {
    const start = starts.get(response.request());
    if (start != null) logPerf(response.request().method(), response.url(), perfNow() - start,
      response.status(), response.headers()['content-length']);
  });
  // Do not load external assets or follow a login redirect outside this fixture.
  await page.route('**/*', route => new URL(route.request().url()).origin === base.origin
    ? route.continue() : route.abort());
  if (process.env.RV_V2_TEST_SESSION) {
    assert(publishedHomol, 'Session injection is restricted to the explicit RV-v2 homol target.');
    await page.context().addCookies([{
      name: 'rv_v2_session', value: process.env.RV_V2_TEST_SESSION,
      domain: base.hostname, path: '/rv-v2/', secure: true, httpOnly: true, sameSite: 'Lax',
    }]);
    await page.goto(url('analytics-lab/#overview'));
    await page.locator('#main-scroll').waitFor();
    return page;
  }
  await page.goto(url('login/'));
  await page.getByLabel(/Usu.rio/).fill(username);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Acessar sistema' }).click();
  await page.waitForURL('**/#overview');
  return page;
}

async function json(response) {
  const data = await response.json().catch(() => null);
  assert(response.ok() && data, response.url() + ' ' + response.status() + ' ' +
    String(JSON.stringify(data)).slice(0, 1000));
  return data;
}

async function getMeasured(page, endpoint, method = 'GET', options = {}) {
  const start = perfNow();
  const response = await page.request.get(endpoint, options);
  logPerf(method, endpoint, perfNow() - start, response.status(), response.headers()['content-length']);
  return response;
}

const get = async (page, path) => {
  const endpoint = url(api + path), response = await getMeasured(page, endpoint);
  return json(response);
};

function waitPost(page, path) {
  return page.waitForResponse(response => response.request().method() === 'POST' &&
    new URL(response.url()).pathname === new URL(url(path)).pathname);
}

test('integrated shell and read APIs remain available under the authorized homol profile', async () => {
  const browser = await chromium.launch();
  try {
    const page = await login(browser);
    const paths = [
      'dashboard/', 'dashboard/?detail=operational', 'dashboard/?detail=financial',
      'travel/', 'travel/catalog/', 'legacy/', 'directory/customers/',
      'directory/technicians/', 'directory/advances/', 'users/', 'help/', 'maintenance/logs/',
    ];
    for (const path of paths) await get(page, path);
    const dashboard = await get(page,
      'dashboard/?data_inicio=2025-01-01&data_fim=2027-01-01');
    assert(dashboard.filter_options.financial_available);
    const clientId = dashboard.filter_options.clients[0]?.id;
    const technicianId = dashboard.filter_options.technicians[0]?.id;
    const status = dashboard.filter_options.statuses[0]?.value;
    assert(clientId && technicianId && status, 'Dashboard filter options are incomplete.');
    const filters = new URLSearchParams({
      data_inicio: '2025-01-01', data_fim: '2027-01-01', cliente: clientId,
      tecnico: technicianId, status,
    });
    await get(page, 'dashboard/?' + filters);
    for (const route of ['overview', 'reports', 'legacy', 'advances', 'technicians',
      'customers', 'users', 'access', 'help', 'maintenance']) {
      await page.goto(url('analytics-lab/#' + route));
      await page.locator('#main-scroll').waitFor();
      assert.equal(new URL(page.url()).hash, '#' + route);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Integrated shell overflows horizontally at mobile width.');
  } finally {
    await browser.close();
  }
});

async function seedReport(page, action) {
  const catalog = await get(page, 'travel/catalog/');
  const city = catalog.municipalities.find(item => item.uf === 'PR');
  const tech = catalog.technicians[0], clients = catalog.clients.slice(0, 2);
  const configured = new Set((process.env.RV_V2_TEST_CLIENT_IDS || '').split(',').map(id => id.trim()).filter(Boolean));
  const selected = configured.size
    ? catalog.clients.filter(client => configured.has(String(client.id)))
    : clients;
  assert(city && tech && selected.length === 2,
    'Missing isolated catalog fixtures; check RV_V2_TEST_CLIENT_IDS.');
  // The homol cleanup command uses this explicit marker and matching expense description.
  const title = 'RV-V2-E2E ' + randomUUID().slice(0, 8), day = '2025-12-16';
  const ids = selected.map(client => client.id).join(',');
  const csrf = await page.evaluate(() => window.LAB_BOOTSTRAP.csrfToken);
  const createEndpoint = url(api + 'travel/create/'), createStart = perfNow();
  const response = await page.request.post(createEndpoint, {
    maxRedirects: 0,
    headers: {
      'X-CSRFToken': csrf, 'X-Requested-With': 'XMLHttpRequest',
      'X-Relatorio-Async-Submit': '1', Accept: 'application/json', Referer: url('analytics-lab/'),
    },
    multipart: {
      request_id: randomUUID(), acao: action, tipo_relatorio: 'operacional', tipo_reembolso: 'reembolsavel',
      cliente: String(selected[0].id), clientes_relatorio: ids,
      ...Object.fromEntries(selected.map(client => ['motivo_cliente_' + client.id, title])),
      tecnico_responsavel: String(tech.id), tecnico_reembolso: String(tech.id),
      data_inicio: day, data_fim: day, motivo: title,
      municipio_atendimento: String(city.id), cidade_atendimento: city.nome, uf_atendimento: city.uf,
      tipo_localidade: city.tipo_localidade_padrao, 'cidades-TOTAL_FORMS': '1', 'cidades-INITIAL_FORMS': '0',
      'cidades-0-municipio': String(city.id), 'cidades-0-cidade': city.nome, 'cidades-0-uf': city.uf,
      'cidades-0-tipo_localidade': city.tipo_localidade_padrao,
      'despesas-TOTAL_FORMS': '1', 'despesas-INITIAL_FORMS': '0', 'despesas-0-ordem': '1',
      'despesas-0-data': day, 'despesas-0-tipo': 'alimentacao', 'despesas-0-descricao': title,
      'despesas-0-valor': '25.15', 'despesas-0-quem_pagou': 'tecnico', 'despesas-0-clientes': ids,
      'despesas-0-tipo_documento_comprovante': 'recibo',
      'trechos-TOTAL_FORMS': '0', 'trechos-INITIAL_FORMS': '0',
    },
  });
  logPerf('POST', createEndpoint, perfNow() - createStart, response.status(), response.headers()['content-length']);
  return json(response);
}

test('review persists partial value, removal, restoration, allocation, approval and reopening', async () => {
  const browser = await chromium.launch();
  try {
    const page = await login(browser);
    const rv = await seedReport(page, 'enviar');
    const review = 'review/' + rv.id + '/', detail = 'travel/' + rv.id + '/detail/';
    await page.goto(url('analytics-lab/#reports/review/' + rv.id));
    const station = page.locator('#financial-review-workspace');
    const button = action => station.locator('[data-review-action=' + action + ']');
    const item = async () => (await get(page, review)).finance.despesas[0];
    await station.locator('.review-list-row').first().waitFor();
    const expensePath = 'relatorios/' + rv.id;
    const id = (await item()).id;

    async function action(path, click) {
      const [response] = await Promise.all([waitPost(page, path), click()]);
      await json(response);
    }

    await station.locator('[data-review-approved]').fill('20.15');
    const valuesUrl = (await get(page, review)).urls.values;
    await action(new URL(valuesUrl, base).href, () => button('save-partial').click());
    await station.getByText('Alteração confirmada pelo servidor.').waitFor();
    assert.equal((await item()).valor_final, '20.15');

    await button('remove-item').click();
    const reason = station.locator('[data-review-reason-form]');
    await reason.locator('textarea').fill('Remoção de teste');
    await action(expensePath + '/itens/despesa/' + id + '/rejeitar/',
      () => reason.locator('button[type=submit]').click());
    await button('restore-item').waitFor();
    assert.equal((await item()).rejeitado, true);
    assert.equal((await item()).valor_final, '0.00');

    await action(expensePath + '/itens/despesa/' + id + '/restaurar/', () => button('restore-item').click());
    await button('remove-item').waitFor();
    const restored = await item();
    assert.equal(restored.rejeitado, false);
    assert.equal(restored.reason, '');
    assert(Number(restored.valor_final) > 0);

    await action(new URL(valuesUrl, base).href, () => button('approve-item').click());
    await station.locator('[data-review-approved][value="25.15"]').waitFor();
    assert.equal((await item()).valor_final, '25.15');
    const allocations = station.locator('[data-review-allocation]');
    assert.equal(await allocations.count(), 2);
    const shares = ['9.23', '15.92'];
    const names = await allocations.evaluateAll(inputs => inputs.map(input => input.dataset.reviewAllocation));
    const rateioPath = expensePath + '/rateio/despesa/' + id + '/';
    const before = (await item()).rateios;
    await allocations.nth(0).fill(shares[0]);
    await station.locator('[data-review-allocation-reason]').fill('Rateio manual de teste');
    const [invalid] = await Promise.all([
      waitPost(page, rateioPath), button('save-allocation').click(),
    ]);
    assert.equal(invalid.status(), 400);
    await station.locator('[data-review-feedback].is-error').waitFor();
    assert.deepEqual((await item()).rateios, before);
    for (const [index, share] of shares.entries()) await allocations.nth(index).fill(share);
    await action(rateioPath, () => button('save-allocation').click());
    await station.locator('[data-review-allocation][value="9.23"]').waitFor();
    assert.deepEqual(Object.fromEntries((await item()).rateios.map(row => [row.cliente, row.valor_final])),
      Object.fromEntries(names.map((name, index) => [name, shares[index]])));

    await action(api + review, () => button('approve-report').click());
    await page.waitForURL('**/#reports');
    const approved = await get(page, detail);
    assert.equal(approved.record.status, 'Aprovado');
    assert.equal(approved.final.source, 'snapshot');
    assert.equal(approved.final.approved, 2515);
    const consultation = await get(page, 'travel/' + rv.id + '/consultation/');
    assert.equal(consultation.data.source, 'snapshot');
    assert(consultation.data.documents.some(file => file.label === 'PDF interno'));
    assert(consultation.data.documents.some(file => file.label === 'ZIP de clientes'));
    for (const document of consultation.data.documents) {
      const response = await getMeasured(page, new URL(document.url, base).href);
      assert.equal(response.status(), 200, document.label);
      assert.match(response.headers()['content-type'], /pdf|zip/i,
        `${document.label}: ${document.url} -> ${response.url()} HTTP ${response.status()} ${response.headers()['content-type']}`);
    }

    await page.goto(url('analytics-lab/#reports/view/' + rv.id));
    await page.locator('#financial-consultation-title').waitFor();
    assert.match(await page.locator('#financial-consultation-title').innerText(), /Prestação de contas/);
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Final consultation overflows horizontally at mobile width.');
    await page.setViewportSize({ width: 1440, height: 900 });
    page.once('dialog', dialog => dialog.accept());
    await action(api + review, () => page.locator('[data-reopen-report], [data-fc-action=reopen]').click());
    await page.waitForURL('**/#reports/review/' + rv.id);
    await station.locator('.review-list-row').first().waitFor();
    assert.equal((await get(page, detail)).record.status, 'Conferência pendente');
    assert((await get(page, review)).history.some(row => /reaberto/i.test(row.description)));
  } finally {
    await browser.close();
  }
});

test('editor recovers autosave across steps and persists the receipt independently of IndexedDB', async () => {
  const receiptName = 'browser-fixture-' + randomUUID().slice(0, 8) + '.png';
  const browser = await chromium.launch();
  try {
    let page = await login(browser);
    const rv = await seedReport(page, 'rascunho');
    const edit = 'analytics-lab/#reports/edit/' + rv.id;
    const travel = 'travel/' + rv.id + '/';
    const openExpenses = async () => {
      await page.goto(url(edit));
      await page.locator('[data-create=stage-expenses]').first().click();
    };
    const note = 'Autosave ' + randomUUID().slice(0, 8);
    await page.goto(url(edit));
    await page.locator('#create-form [name=observation]').fill(note);
    const [autosave] = await Promise.all([
      waitPost(page, api + travel + 'autosave/'),
      page.locator('[data-create=stage-expenses]').first().click(),
    ]);
    await json(autosave);
    assert.equal((await get(page, travel + 'autosave/')).draft.draft.report.observacoes, note);

    await page.reload();
    await page.locator('#create-form [name=observation]').waitFor();
    assert.equal(await page.locator('#create-form [name=observation]').inputValue(), note);
    await page.locator('[data-create=stage-expenses]').first().click();
    await page.locator('[data-expense-files]').setInputFiles({ name: receiptName, mimeType: 'image/png', buffer: png });
    await page.getByText(receiptName, { exact: true }).waitFor();
    const [attachmentAutosave] = await Promise.all([
      waitPost(page, api + travel + 'autosave/'),
      page.locator('[data-create=back]').click(),
    ]);
    await json(attachmentAutosave);
    await page.waitForURL('**/#reports');
    await openExpenses();
    await page.getByText(receiptName, { exact: true }).waitFor();
    const [saved] = await Promise.all([
      waitPost(page, api + travel + 'save/'),
      page.locator('[data-create=save]').click(),
    ]);
    assert.equal((await json(saved)).id, rv.id);

    // New browser context: no local attachment blobs or saved draft from the first context.
    await page.context().close();
    page = await login(browser);
    await openExpenses();
    const persisted = await get(page, travel + 'edit/');
    assert.equal(persisted.data.report.observacoes, note);
    const expense = persisted.data.report.despesas[0];
    assert.equal(expense.files.length, 1);
    const [file] = expense.files;
    assert.equal(file.name, receiptName);

    await page.getByText(receiptName, { exact: true }).click();
    const preview = page.locator('[data-expense-image-preview]:popover-open');
    await preview.locator('img').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-expense-image-preview] img')?.naturalWidth > 0);
    const download = preview.getByRole('link', { name: 'Baixar' });
    const href = await download.getAttribute('href');
    assert.equal(href, file.download);
    const fileResponse = await getMeasured(page, new URL(href, base).href);
    assert.equal(fileResponse.status(), 200);
    assert.match(fileResponse.headers()['content-disposition'], /attachment/i);
    assert.deepEqual(await fileResponse.body(), png);
    await preview.getByRole('button', { name: /Fechar/ }).click();

    // Saving another edit must not resend the already persisted file.
    await page.locator('[data-expense-field=observation]').fill('Edit with an existing receipt');
    const [resaved] = await Promise.all([
      waitPost(page, api + travel + 'save/'),
      page.locator('[data-create=save]').click(),
    ]);
    await json(resaved);
    await page.waitForURL('**/#reports');
    await openExpenses();
    const resavedExpense = (await get(page, travel + 'edit/')).data.report.despesas[0];
    assert.equal(resavedExpense.observacoes, 'Edit with an existing receipt');
    assert.equal(resavedExpense.files.length, 1);
    assert.equal(resavedExpense.files[0].id, file.id);
    assert.equal(resavedExpense.files[0].download, file.download);
    await page.getByText(receiptName, { exact: true }).waitFor();

    page.once('dialog', dialog => dialog.accept());
    const [removed] = await Promise.all([
      waitPost(page, new URL(file.remove, base).href),
      page.getByRole('button', { name: 'Remover ' + receiptName }).click(),
    ]);
    assert.equal((await json(removed)).success, true);
    await page.getByText(receiptName, { exact: true }).waitFor({ state: 'detached' });
    await page.reload();
    await page.locator('[data-create=stage-expenses]').first().click();
    const after = (await get(page, travel + 'edit/')).data.report.despesas[0];
    assert.equal(after.id, expense.id);
    assert.deepEqual(after.files, []);
    assert.equal((await getMeasured(page, new URL(href, base).href)).status(), 404);
  } finally {
    await browser.close();
  }
});

test.after(() => {
  if (perfTracePath) {
    fs.mkdirSync(require('node:path').dirname(perfTracePath), { recursive: true });
    fs.writeFileSync(perfTracePath, JSON.stringify({ generatedAt: new Date().toISOString(), requests: perfRequests }, null, 2));
  }
});
