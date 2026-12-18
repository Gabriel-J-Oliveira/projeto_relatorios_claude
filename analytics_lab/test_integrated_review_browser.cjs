// Run only with an authenticated test session in an isolated RV-v2 instance.
const { chromium } = require('playwright');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');

(async () => {
  const base = process.env.RV_V2_TEST_URL;
  const password = process.env.RV_V2_TEST_PASSWORD;
  const username = process.env.RV_V2_TEST_USERNAME;
  assert(base && new URL(base).pathname === '/rv-v2/' && password && username);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ignoreHTTPSErrors:true});
    await page.goto(base+'login/');
    await page.getByLabel(/Usu.rio/).fill(username);
    await page.getByLabel('Senha').fill(password);
    await page.getByRole('button',{name:'Acessar sistema'}).click();
    await page.waitForURL('**/#overview');
    const csrf = await page.evaluate(()=>window.LAB_BOOTSTRAP.csrfToken);
    const get = async path => {
      const response = await page.request.get(base+path);
      assert(response.ok(), path+' '+response.status());
      return response.json();
    };
    const post = async (path,fields,multipart=false) => {
      const response = await page.request.post(base+path,{
        headers:{'X-CSRFToken':csrf,'X-Requested-With':'XMLHttpRequest','X-Relatorio-Async-Submit':'1',Accept:'application/json',Referer:base+'analytics-lab/'},
        [multipart?'multipart':'form']:fields,
      });
      assert(response.ok(),path+' '+response.status()+' '+(await response.text()).slice(0,800));
      return response.json();
    };
    const catalog = await get('analytics-lab/api/travel/catalog/');
    const city = catalog.municipalities.find(item=>item.uf==='PR');
    const tech = catalog.technicians[0], client = catalog.clients.find(item=>Number(item.valor_km)>0)||catalog.clients[0];
    const title = 'Validação DI-03C '+randomUUID().slice(0,8), day='2026-12-16';
    const rv = await post('analytics-lab/api/travel/create/',{
      request_id:randomUUID(),acao:'enviar',tipo_relatorio:'operacional',tipo_reembolso:'reembolsavel',
      cliente:String(client.id),clientes_relatorio:String(client.id),['motivo_cliente_'+client.id]:title,
      tecnico_responsavel:String(tech.id),tecnico_reembolso:String(tech.id),data_inicio:day,data_fim:day,motivo:title,
      municipio_atendimento:String(city.id),cidade_atendimento:city.nome,uf_atendimento:city.uf,tipo_localidade:city.tipo_localidade_padrao,
      'cidades-TOTAL_FORMS':'1','cidades-INITIAL_FORMS':'0','cidades-0-municipio':String(city.id),
      'cidades-0-cidade':city.nome,'cidades-0-uf':city.uf,'cidades-0-tipo_localidade':city.tipo_localidade_padrao,
      'despesas-TOTAL_FORMS':'1','despesas-INITIAL_FORMS':'0','despesas-0-ordem':'1','despesas-0-data':day,
      'despesas-0-tipo':'alimentacao','despesas-0-descricao':title,'despesas-0-valor':'25.15',
      'despesas-0-quem_pagou':'tecnico','despesas-0-clientes':String(client.id),
      'trechos-TOTAL_FORMS':'0','trechos-INITIAL_FORMS':'0',
    },true);
    console.log('RV de teste criado:',rv.id,rv.identifier);
    await page.goto(base+'analytics-lab/#reports/review/'+rv.id);
    await page.locator('#financial-review-workspace .review-list-row').first().waitFor({timeout:10000});
    await page.locator('[data-review-approved]').fill('20.15');
    await page.locator('[data-review-action=save-partial]').click();
    await page.getByText('Alteração confirmada pelo servidor.').waitFor({timeout:12000});
    const after = await get('analytics-lab/api/review/'+rv.id+'/');
    assert.equal(after.finance.despesas[0].valor_final,'20.15');
    await page.locator('[data-review-action=reject-report]').click();
    await page.locator('[data-review-reason-form] textarea').fill('Encerramento de cenário de validação em homologação');
    await page.locator('[data-review-reason-form] button[type=submit]').click();
    await page.waitForURL('**/#reports');
    const final = await get('analytics-lab/api/travel/'+rv.id+'/detail/');
    assert.equal(final.record.status,'Rejeitado');
    assert.equal(final.final.source,'snapshot');
    console.log('Gravação da decisão e snapshot final verificados.');
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
