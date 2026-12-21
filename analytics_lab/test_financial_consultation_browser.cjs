const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { test } = require('node:test');
const { chromium } = require('playwright');

const assets = join(__dirname, 'assets', 'lab-static');
const base = 'http://127.0.0.1:8189';
const files = new Set(['financial-consultation.mjs', 'confirmed-routes.mjs', 'financial-consultation.css']);
const proof = '/rv-v2/anexos/19/preview/';
const minimal = { record: { id: 5, identifier: 'RV-503', status: 'Aprovado' },
  data: { source: 'snapshot', balance: null, histories: null, notes: null } };

test('homologated consultation renders snapshot-only values, handles nulls and uses authorized links', async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 920 }, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        const name = url.pathname.slice(1);
        if (files.has(name)) return route.fulfill({
          body: await readFile(join(assets, name)),
          contentType: name.endsWith('.mjs') ? 'text/javascript' : 'text/css',
        });
        if (url.pathname === proof) return route.fulfill({ contentType: 'image/png',
          body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLsQAAAAASUVORK5CYII=', 'base64') });
        if (url.pathname !== '/') return route.abort();
        return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <link rel="stylesheet" href="/financial-consultation.css">
          <main id="consultation" hidden></main>
          <script type="module">
            import {createFinancialConsultation} from '/financial-consultation.mjs';
            window.consultation=createFinancialConsultation({root:document.querySelector('main'),
              onReopen:async id=>{window.reopened=id;}});
          </script>` });
      });
      await page.goto(base);
      await page.waitForFunction(() => Boolean(window.consultation));
      assert.equal(await page.evaluate(payload => window.consultation.showRemote(payload), minimal), true);
      assert.match(await page.locator('.fc-settlement').innerText(), /Não informado/);
      assert.equal(await page.getByRole('button', { name: 'Reabrir conferência' }).count(), 0);
      assert.equal(await page.locator('article.fc-route').count(), 0);

      await page.evaluate(({ minimal, proof }) => window.consultation.showRemote({
        record: { ...minimal.record, refundCode: 'nao_reembolsavel', beneficiary: 'Pessoa beneficiária' },
        data: { source: 'snapshot', requested: 10045, approved: 9030, balance: -1714, kmCharges: 4250,
          reopen: true, documents: [{ label: 'PDF interno', url: '/rv-v2/relatorios/5/pdf-interno/' },
            { label: 'Link externo', url: '//example.invalid/arquivo.pdf' }],
          histories: [{ title: 'Decisão', author: null, date: null }],
          notes: [{ title: 'Nota', text: 'Conferência concluída' }],
          expenses: [{ id: 'expense-9', description: 'Despesa A', approved: 9030, removed: 1015,
            allocations: null, attachments: [{ name: 'recibo.png', mime: 'image/png', preview: proof,
              download: '/rv-v2/anexos/19/baixar/' }] }],
          clientSummaries: [{ key: '12', client: 'Cliente A', expenses: [], routes: [] },
                            { key: '13', client: 'Cliente B', expenses: [], routes: [] }],
          routes: [{ id: 'route-2', ordem: 1, origin: 'Origem registrada', destination: 'Destino registrado',
            km: '20.75', allocations: [], rota_geojson: { type: 'LineString', coordinates: [[-53, -24], [-52, -25]] } }],
        },
      }), { minimal, proof });
      const main = page.locator('main');
      assert.match(await main.innerText(), /Pessoa beneficiária/);
      assert.match(await main.innerText(), /17,14/);
      assert.doesNotMatch(await main.innerText(), /Dados fictícios|Sem reembolso|Invalid Date/);
      assert.equal(await page.getByRole('img', { name: 'Geometria confirmada dos trechos' }).count(), 1);
      const marker = page.getByRole('button', { name: 'Destacar trecho 1 no mapa' });
      await marker.click();
      assert.equal(await marker.getAttribute('aria-pressed'), 'true');
      await page.getByRole('button', { name: 'Próximo cliente' }).click();
      assert.equal(await page.locator('.fc-slide h2').innerText(), 'Cliente B');
      await page.getByRole('button', { name: 'Rateio e comprovante' }).click();
      await page.getByRole('button', { name: /recibo.png/ }).click();
      assert.equal(await page.getByRole('img', { name: 'recibo.png' }).getAttribute('src'), proof);
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Histórico completo' }).click();
      assert.match(await page.getByRole('dialog').innerText(), /Decisão/);
      await page.keyboard.press('Escape');
      assert.equal(await page.getByRole('link', { name: 'PDF interno' }).getAttribute('href'), '/rv-v2/relatorios/5/pdf-interno/');
      assert.equal(await page.getByRole('link', { name: 'Link externo' }).count(), 0);
      await page.getByRole('button', { name: 'Reabrir conferência' }).click();
      assert.equal(await page.evaluate(() => window.reopened), 5);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
