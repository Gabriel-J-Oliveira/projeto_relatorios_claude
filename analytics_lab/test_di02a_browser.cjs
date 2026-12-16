const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function run(){
  const executablePath=process.env.LAB_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const browser=await chromium.launch({executablePath,headless:true});
  const base=process.env.LAB_TEST_URL||'http://127.0.0.1:8180/analytics-lab/';
  const errors=[];
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base+'#reports');
    const trigger=page.locator('[data-editorial="new"]');
    await trigger.waitFor({state:'visible'});
    await trigger.click();
    const menu=page.locator('.creation-options');
    assert.equal(await menu.locator(':scope > [role="menuitem"]').count(),3);
    const submenuTrigger=page.locator('[data-action="create-menu-submenu"]');
    await submenuTrigger.click();
    const flyout=page.locator('.creation-flyout');
    await flyout.waitFor({state:'visible'});
    assert.equal(await flyout.locator('[role="menuitem"]').count(),5);
    const desktopBounds=await flyout.boundingBox();
    assert.ok(desktopBounds.x>=0&&desktopBounds.x+desktopBounds.width<=1440);
    assert.equal(await submenuTrigger.getAttribute('aria-expanded'),'true');
    if(process.env.LAB_SCREENSHOTS){
      fs.mkdirSync(process.env.LAB_SCREENSHOTS,{recursive:true});
      await page.waitForTimeout(250);
      await page.screenshot({path:path.join(process.env.LAB_SCREENSHOTS,'di02a-flyout-desktop.png')});
    }
    await page.keyboard.press('Escape');
    assert.equal(await flyout.isVisible(),false);
    assert.equal(await submenuTrigger.evaluate(el=>document.activeElement===el),true);

    await submenuTrigger.click();
    await page.waitForTimeout(240);
    const pointHit=await page.evaluate(()=>{const box=document.querySelector('[data-action="create-flow:casual-km"]').getBoundingClientRect();return document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest('[data-action="create-flow:casual-km"]')!==null});
    assert.equal(pointHit,true,'o submenu deve receber eventos de ponteiro fora do retângulo do menu principal');
    await flyout.locator('[data-action="create-flow:casual-km"]').click();
    await page.locator('.fs[data-flow="casual-km"]').waitFor();
    assert.equal(await page.locator('.fs [name="receipt"]').count(),0,'KM não expõe anexos');
    assert.equal(await page.locator('.fs [name="from"],.fs [name="to"],.fs [name="hora_inicio"],.fs [name="hora_fim"]').count(),0,'fluxos não incluem campos de horário');

    await page.locator('[data-action="workspace:reports"]').click();
    await page.setViewportSize({width:390,height:844});
    await page.emulateMedia({reducedMotion:'reduce'});
    await trigger.click();
    await submenuTrigger.click();
    await flyout.waitFor({state:'visible'});
    const mobileBounds=await flyout.boundingBox();
    assert.ok(mobileBounds.x>=0&&mobileBounds.x+mobileBounds.width<=390);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'o flyout móvel não deve criar overflow horizontal');
    assert.equal(await flyout.evaluate(el=>getComputedStyle(el).animationName),'none','reduced motion desativa a animação');
    await page.keyboard.press('Escape');
    assert.deepEqual(errors,[]);
    if(process.env.LAB_SCREENSHOTS){
      fs.mkdirSync(process.env.LAB_SCREENSHOTS,{recursive:true});
      await trigger.click();await submenuTrigger.click();
      await page.screenshot({path:path.join(process.env.LAB_SCREENSHOTS,'di02a-flyout-mobile.png')});
    }
    console.log('DI-02A browser smoke passed: menu em cascata, teclado, limites desktop/mobile e formulário KM.');
  } finally { await browser.close(); }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
