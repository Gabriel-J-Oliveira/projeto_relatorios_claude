const {chromium}=require('playwright');
const assert=require('node:assert/strict');

async function run(){
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const rows=page.locator('#editorial-rows tr[data-record]'),dialog=page.locator('#reports-dialog');
    const action=(name,root=page)=>root.locator('[data-editorial="'+name+'"]');
    const state=()=>page.locator('html');
    await page.goto((process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/')+'#reports');
    await rows.first().waitFor();
    assert.equal(await page.locator('#navigation .nav-btn').count(),2);
    assert.equal(await page.locator('#connected-navigation').isVisible(),false);
    assert.equal(await rows.count(),15);
    const rowColors=await rows.evaluateAll(list=>list.slice(0,2).map(r=>getComputedStyle(r).backgroundColor));
    assert.notEqual(...rowColors);
    assert.equal(await rows.first().evaluate(row=>row.offsetHeight),68);

    await page.locator('#editorial-sort-trigger').click();
    assert(await page.locator('#editorial-sort-menu').evaluate(e=>e.matches(':popover-open')));
    assert.equal(await action('sort-option').count(),5);
    await page.waitForFunction(()=>document.activeElement?.dataset?.sortValue==='recent');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.sortValue),'number-asc');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#editorial-sort-label').innerText(),'Número crescente');
    assert.equal(await rows.first().getAttribute('data-record'),'1');
    assert.equal(await page.locator('#editorial-sort-menu [data-sort-value="number-asc"]').getAttribute('aria-checked'),'true');
    assert.equal(await page.locator('#editorial-sort-trigger').getAttribute('aria-expanded'),'false');
    await page.locator('#editorial-sort-trigger').click();
    await action('sort-option').filter({hasText:'Mais recentes'}).click();
    assert.equal(await page.locator('#editorial-sort-label').innerText(),'Mais recentes');

    const initial=await rows.first().getAttribute('data-record');
    await action('next').click();
    assert.notEqual(await rows.first().getAttribute('data-record'),initial);
    await action('sort-number').click();
    assert.equal(await rows.first().getAttribute('data-record'),'1');
    await action('sort-number').click();
    assert.equal(await rows.first().getAttribute('data-record'),'1500');
    await page.locator('#editorial-query').fill('RV-1499');
    await page.waitForFunction(()=>document.querySelectorAll('#editorial-rows tr[data-record]').length===1);
    assert.equal(await rows.first().getAttribute('data-record'),'1499');
    await page.locator('#editorial-query').fill('');
    await page.locator('#editorial-filter-button').click();
    await page.locator('#editorial-status').selectOption('Ajuste pendente');
    assert(await page.locator('#editorial-filters').evaluate(e=>e.matches(':popover-open')));
    assert.equal(await rows.first().locator('.editorial-status').textContent(),'Ajuste pendente');
    assert.equal(await action('duplicate',rows.first()).count(),0);
    await page.keyboard.press('Escape');
    await action('clear-one').click();
    assert.equal(await page.locator('#editorial-chips').isVisible(),false);

    await page.locator('#editorial-filter-button').click();
    await page.locator('.editorial-advanced-filters summary').click();
    const reportType=await page.locator('#editorial-type option').evaluateAll(options=>options.find(option=>option.value)?.value);
    await page.locator('#editorial-type').selectOption(reportType);
    assert(await rows.count()>0);
    assert.equal(await page.locator('#editorial-advanced-count').innerText(),'1');
    await action('clear',page.locator('#editorial-filters')).click();
    assert.equal(await page.locator('#editorial-chips').isVisible(),false);
    await page.keyboard.press('Escape');

    await page.locator('#editorial-query').fill('RV-1499');
    await page.waitForFunction(()=>document.querySelectorAll('#editorial-rows tr[data-record]').length===1);
    await page.locator('#editorial-filter-button').click();
    await page.locator('#editorial-tech').selectOption('Alex Matos');
    await page.locator('#editorial-client').selectOption('Íris Alimentos');
    await page.locator('#editorial-start').fill('2025-12-23');
    await page.locator('#editorial-end').fill('2025-12-25');
    assert.equal(await rows.count(),1);
    await page.locator('#editorial-end').fill('2025-12-24');
    assert.equal(await rows.count(),0);
    await action('clear',page.locator('#editorial-filters')).click();
    await page.keyboard.press('Escape');
    const more=action('links').first();
    await more.click();
    await page.locator('#reports-popover:popover-open li').first().waitFor();
    assert(await page.locator('#reports-popover li').count()>1);
    await page.keyboard.press('Escape');
    const firstTitle=await rows.first().locator('.editorial-record-link').innerText();
    await action('preview',rows.first()).first().click();
    assert.equal(await dialog.getAttribute('data-mode'),'preview');
    assert.equal(await page.locator('#reports-dialog-title').innerText(),firstTitle);
    assert.equal(await dialog.locator('.editorial-detail-table').count(),0);
    assert.equal(await dialog.getByRole('button',{name:'Abrir relatório completo'}).count(),0);
    await action('preview-next',dialog).click();
    assert.notEqual(await page.locator('#reports-dialog-title').innerText(),firstTitle);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});

    await page.locator('#editorial-query').fill('RV-1499');
    await page.waitForFunction(()=>document.querySelector('#editorial-rows tr[data-record]')?.dataset.record==='1499');
    await action('open-report',rows.first()).click();
    await page.locator('#financial-review-title').waitFor();
    assert.match(page.url(),/#reports\/review\/1499$/);
    await page.locator('[data-review-action="back"]').click();
    await page.locator('#reports-workspace').waitFor({state:'visible'});
    await page.locator('#editorial-query').fill('RV-1475');
    await page.waitForFunction(()=>document.querySelector('#editorial-rows tr[data-record]')?.dataset.record==='1475');
    await action('open-report',rows.first()).click();
    await page.locator('#financial-consultation-title').waitFor();
    assert.match(page.url(),/#reports\/consult\/1475$/);
    await page.locator('[data-fc-action="back"]').click();
    await page.locator('#reports-workspace').waitFor({state:'visible'});
    await page.locator('#editorial-query').fill('');

    await action('new').click();
    await page.locator('#create-form').waitFor();
    await page.locator('[data-create="back"]').click();
    assert(await page.locator('#reports-workspace').isVisible());
    await page.locator('#editorial-filter-button').click();
    await page.locator('#editorial-status').selectOption('Rascunho');
    await page.keyboard.press('Escape');
    await rows.first().waitFor();
    const custom=rows.first();
    assert.equal(await custom.locator('.editorial-status').innerText(),'Rascunho');
    await action('edit',custom).click();
    await dialog.locator('[name="client"]').fill('Cliente alterado');
    await dialog.getByRole('button',{name:'Salvar'}).click();
    await dialog.getByRole('heading',{name:'Cliente alterado'}).waitFor();
    await page.keyboard.press('Escape');
    await action('duplicate',rows.first()).click();
    await page.keyboard.press('Escape');
    await page.reload();
    await rows.first().waitFor();
    assert.equal(await rows.first().getAttribute('data-record'),'2000');
    await action('delete',rows.first()).click();
    await action('confirm-delete',dialog).click();
    await dialog.waitFor({state:'hidden'});
    assert.notEqual(await rows.first().getAttribute('data-record'),'2000');

    await page.locator('#appearance').click();
    const paints=new Set(),palettes=new Set();
    for(const theme of ['light','dark']){
      await page.locator('[data-appearance-theme="'+theme+'"]').click();
      for(const palette of await page.locator('#appearance-palettes input').evaluateAll(inputs=>inputs.map(input=>input.value))){
        await page.locator('#appearance-palettes label').filter({has:page.locator('input[value="'+palette+'"]')}).click();
        assert.equal(await state().getAttribute('data-global-palette'),palette);
        palettes.add(palette);
      }
    }
    assert.equal(palettes.size,10);
    for(const finish of await page.locator('#appearance-finish option').evaluateAll(options=>options.map(option=>option.value))){
      await page.locator('#appearance-finish').selectOption(finish);
      paints.add(await page.locator('.editorial-table').evaluate(el=>getComputedStyle(el,'::before').backgroundImage));
    }
    assert.equal(paints.size,5);
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await action('preview',rows.first()).first().click();
    assert.equal(await dialog.getAttribute('data-mode'),'preview');
    await page.keyboard.press('Escape');
    await page.locator('[data-action="workspace:dashboard"]').click();
    await page.locator('#connected-navigation [aria-selected=true]').waitFor();
    assert.equal(await page.locator('#reports-workspace').isVisible(),false);
    assert.match(await page.locator('#navigation [aria-current=page]').innerText(),/Dashboard/);
    assert.deepEqual(errors,[]);
    console.log('Relatórios: 8 colunas, zebra de 68 px, busca, filtros, ordenação, páginas, vínculos, prévia, consulta, CRUD local, dez paletas, cinco acabamentos, mobile e Dashboard.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
