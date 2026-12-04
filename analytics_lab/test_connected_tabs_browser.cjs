const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function run(){
  const url=process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/';
  const out=process.env.LAB_SCREENSHOTS;
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
    await page.goto(url);await page.locator('#report-status canvas').first().waitFor();
    await page.evaluate(()=>{const key='rv.analytics.01.design',value=JSON.parse(localStorage.getItem(key)||'{}');Object.assign(value,{theme:'light',frame:'petroleum',navigation:'connected'});localStorage.setItem(key,JSON.stringify(value))});
    await page.reload();await page.locator('#report-status canvas').first().waitFor();
    const tabs=page.locator('#connected-navigation .connected-tab');
    assert.equal(await tabs.count(),5);
    assert.equal(await page.locator('#navigation').isVisible(),false);
    assert.equal(await page.locator('#connected-navigation [aria-selected=true]').count(),1);
    assert.equal(await page.locator('#title').isVisible(),false);

    await page.locator('#quick').selectOption('30');
    const selectedClient=await page.locator('#filter-client').evaluate(select=>{
      const ts=select.tomselect,first=Object.keys(ts.options)[0];ts.setValue([first]);return ts.getValue();
    });
    assert.equal(selectedClient.length,1);

    for(const key of ['expenses','clients','people','explorer','overview']){
      await page.locator(`[data-action="nav:${key}"]`).last().click();
    }
    await page.waitForFunction(()=>document.querySelector('#content').dataset.page==='overview');
    await page.waitForTimeout(650);
    assert.equal(await page.locator('#quick').inputValue(),'30');
    assert.deepEqual(await page.locator('#filter-client').evaluate(select=>select.tomselect.getValue()),selectedClient);
    assert.equal(await page.locator('#connected-navigation [aria-selected=true]').innerText(),'Visão geral');
    await page.locator('[data-action="reset"]').click();
    await page.locator('#quick').selectOption('all');

    await page.locator('#theme').click();
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
    await page.waitForTimeout(650);
    if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,'connected-tabs-dark.png')})}
    await page.locator('[data-action="nav:clients"]').last().click();
    await page.waitForFunction(()=>document.querySelector('#content').dataset.page==='clients');
    await page.locator('#theme').click();
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
    await page.waitForTimeout(650);
    if(out){await page.screenshot({path:path.join(out,'connected-tabs-light.png')})}

    await page.locator('#playground').click();
    await page.locator('#design-navigation').selectOption('classic');
    assert.equal(await page.locator('#navigation').isVisible(),true);
    assert.equal(await page.locator('#connected-navigation').isVisible(),false);
    await page.locator('#design-navigation').selectOption('connected');
    assert.equal(await page.locator('#navigation').isVisible(),false);
    await page.keyboard.press('Escape');
    await page.reload();await page.locator('#client-bars canvas').first().waitFor();
    assert.equal(await page.locator('html').getAttribute('data-navigation'),'connected');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForTimeout(100);
    await page.locator('#connected-navigation [data-action="nav:people"]').click();
    await page.waitForFunction(()=>document.querySelector('#content').dataset.page==='people');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await page.locator('#connected-navigation [data-action="nav:overview"]').click();
    await page.waitForFunction(()=>document.querySelector('#content').dataset.page==='overview');
    await page.waitForFunction(()=>{const el=document.querySelector('#geo-chart'),c=window.echarts?.getInstanceByDom(el);return c&&c.getWidth()===el.clientWidth});
    assert.deepEqual(errors,[]);
    console.log('Connected Tabs Playwright OK: cinco views, navegação rápida, filtros persistentes, dois temas, modo clássico restaurável e movimento reduzido.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
