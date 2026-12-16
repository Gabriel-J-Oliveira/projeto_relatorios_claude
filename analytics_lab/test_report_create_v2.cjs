const {chromium}=require('playwright');
const assert=require('node:assert/strict');

async function run(){
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{if(!sessionStorage.getItem('living-reset')){localStorage.removeItem('rv.analytics.01.report-creation-v2-draft-v1');sessionStorage.setItem('living-reset','1')}});
  try{
    const base=process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/';
    await page.goto(base+'#reports/create-v2');
    await page.locator('#living-title').waitFor();
    assert.equal(await page.locator('#report-create-v2-workspace').isVisible(),true);
    assert.equal(await page.locator('#report-create-workspace').isVisible(),false);
    assert.equal(await page.locator('.living-paper').count(),1);
    assert.equal(await page.locator('.living-step,.create-steps').count(),0,'V2 sem wizard da V1');
    await page.screenshot({path:'artifacts/playwright/report-create-v2-empty.png'});

    await page.locator('[data-v2="refund"][data-value="Não reembolsável"]').click();
    assert(await page.locator('.living-cost-ticket').isVisible());
    assert.equal(await page.locator('[data-v2-option="client"]').count(),0);
    await page.locator('select[name="companyGroup"]').selectOption({label:'CONTROLSUL'});
    assert.match(await page.locator('.living-cost-line').innerText(),/CONTROLSUL/);
    await page.locator('[data-v2="refund"][data-value="Reembolsável"]').click();
    assert(await page.locator('.living-pay-pass').isVisible());

    const responsible=page.locator('select[name="responsible"]');
    await responsible.selectOption({index:1});
    const beneficiary=page.locator('select[name="beneficiary"]');
    assert.equal(await beneficiary.inputValue(),await responsible.inputValue(),'um técnico: destinatário automático');
    await page.locator('.living-picker summary').first().click();
    const techOption=page.locator('.living-option').filter({has:page.locator('[data-v2-option="tech"]')}).first();
    await techOption.click();
    assert.equal(await beneficiary.inputValue(),'','mudança da equipe exige escolher beneficiário novamente');
    const beneficiaryOptions=await beneficiary.locator('option').evaluateAll(items=>items.map(item=>item.textContent).filter(Boolean));
    assert(beneficiaryOptions.includes(await responsible.inputValue()));
    assert.equal(beneficiaryOptions.length,3,'apenas os dois técnicos escolhidos + prompt');
    await beneficiary.selectOption({index:1});

    await page.locator('.living-picker summary').nth(1).click();
    const firstClient=page.locator('.living-option').filter({has:page.locator('[data-v2-option="client"]')}).first();
    const clientName=await firstClient.locator('[data-v2-option="client"]').inputValue();
    await firstClient.click();
    assert.equal(await page.locator('[data-reason]').count(),1);
    await page.locator('[data-reason]').fill('Visita de instalação');
    const secondClient=page.locator('.living-option').filter({has:page.locator('[data-v2-option="client"]')}).nth(1);
    await secondClient.click();
    assert.equal(await page.locator('[data-reason]').count(),2,'um campo de motivo por cliente');
    assert.equal(await page.locator('[data-reason]').first().getAttribute('data-reason'),clientName);
    await page.locator('[data-reason]').nth(1).fill('Acompanhamento de operação');

    await page.locator('[data-liquid-date-alt="start"]').fill('12/09/2026');
    await page.locator('[data-liquid-date-alt="end"]').fill('11/09/2026');
    assert(await page.locator('.living-date-error').isVisible());
    await page.locator('[data-liquid-date-alt="end"]').fill('13/09/2026');
    const futureDate=await page.evaluate(()=>{const date=new Date();date.setDate(date.getDate()+1);return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')});
    const [futureYear,futureMonth,futureDay]=futureDate.split('-');
    await page.locator('[data-liquid-date-alt="start"]').fill(futureDay+'/'+futureMonth+'/'+futureYear);
    assert(await page.locator('.living-date-error').isVisible());
    await page.locator('[data-liquid-date-alt="start"]').fill('12/09/2026');

    await page.locator('[data-place="city"]').first().fill('Cascavel');
    await page.locator('[data-place="state"]').first().fill('PR');
    await page.locator('[data-v2="add-city"]').click();
    assert.equal(await page.locator('.living-strip').count(),2);
    await page.locator('[data-place="city"]').last().fill('Toledo');
    await page.locator('[data-place="state"]').last().fill('PR');
    await page.locator('textarea[name="observation"]').fill('Atendimento acompanhado pela equipe local.');
    await page.locator('[data-v2="save"]').click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('rv.analytics.01.report-creation-v2-draft-v1')||'null')?.cities?.length===2);
    assert.equal(await page.evaluate(()=>localStorage.getItem('rv.analytics.01.report-creation-draft-v1')),null,'estado não compartilhado com V1');
    await page.locator('#main-scroll').evaluate(el=>el.scrollTo(0,0));
    await page.waitForTimeout(2200);
    await page.screenshot({path:'artifacts/playwright/report-create-v2-desktop.png',fullPage:true});

    await page.locator('[data-v2="import"]').click();
    assert(await page.locator('.living-import-dialog').evaluate(dialog=>dialog.open));
    await page.locator('.living-import-item input[type="radio"]').first().check();
    await page.locator('[data-v2="import-apply"]').click();
    assert.equal(await page.locator('.living-import-dialog').evaluate(dialog=>dialog.open),false);
    await page.keyboard.press('Tab');
    await page.locator('[data-v2="back"]').click();
    assert(await page.locator('#reports-workspace').isVisible());
    await page.locator('[data-editorial="new"]').click();
    assert(await page.locator('#report-create-workspace').isVisible(),'Novo relatório continua abrindo V1');
    assert.equal(await page.locator('#report-create-v2-workspace').isVisible(),false);
    assert.match(page.url(),/#reports\/create$/);

    await page.setViewportSize({width:390,height:844});
    await page.goto(base+'#reports/create-v2');
    await page.reload();
    await page.locator('#living-title').waitFor();
    assert.equal(await page.locator('#report-create-v2-workspace').evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'sem overflow horizontal no mobile');
    await page.screenshot({path:'artifacts/playwright/report-create-v2-mobile.png',fullPage:true});
    assert.deepEqual(errors,[],'sem erros JavaScript no navegador');
    console.log('Living Report V2 smoke passed: inline edit, refund modes, beneficiary rules, per-client reasons, date validation, route strips, separate autosave/import, list/V1 routing and mobile.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
