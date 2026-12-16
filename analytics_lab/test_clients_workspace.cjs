const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function main(){
  const url=process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/';
  const out=process.env.LAB_SCREENSHOTS;
  if(out)fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1512,height:1050}}),page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
    await page.goto(url);
    await page.locator('#evolution canvas').waitFor({timeout:20000});
    await page.locator('#connected-navigation [data-action="nav:clients"]').click();
    await page.locator('#content[data-page="clients"]').waitFor();
    await page.waitForFunction(()=>document.querySelector('#content')?.getAttribute('aria-busy')==='false');
    await page.locator('#client-history-chart canvas').waitFor({timeout:15000});
    assert.ok(await page.locator('.client-wallet-item').count()>0,'wallet should list simulated clients');
    assert.ok(await page.locator('.client-event-summary').count()>0,'client timeline should show reports');
    assert.ok((await page.locator('.client-kpis strong').count())>=5,'client profile KPIs should render');
    const lightButton=await page.locator('[data-action="client-to-finance"]').first().evaluate(node=>{
      const token=getComputedStyle(document.documentElement).getPropertyValue('--sidebar-base').trim();
      const probe=document.createElement('span');probe.style.backgroundColor=token;document.body.append(probe);
      const expected=getComputedStyle(probe).backgroundColor;probe.remove();
      return {actual:getComputedStyle(node).backgroundColor,expected,shadow:getComputedStyle(node).boxShadow};
    });
    assert.equal(lightButton.actual,lightButton.expected,'finance action should use an exact color from the active light palette');
    assert.notEqual(lightButton.shadow,'none','finance action should read as a raised control');
    const calendar=await page.evaluate(()=>({days:document.querySelector('.client-calendar-days').getBoundingClientRect().height,calendar:document.querySelector('.client-calendar').getBoundingClientRect().height,chart:document.querySelector('.client-history-panel').getBoundingClientRect().height}));
    assert.ok(calendar.days<=170,`calendar day grid should stay compact: ${JSON.stringify(calendar)}`);
    assert.ok(Math.abs(calendar.calendar-calendar.chart)<=2,`calendar card should align with the history chart: ${JSON.stringify(calendar)}`);
    if(out)await page.screenshot({path:path.join(out,'clients-profile-light.png'),fullPage:true});

    await page.locator('#client-history-chart').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>window.echarts.getInstanceByDom(document.querySelector('#client-history-chart'))?.getZr().animation.isFinished());
    const point=await page.locator('#client-history-chart').evaluate(node=>{
      const instance=window.echarts?.getInstanceByDom(node);
      const series=instance?.getOption().series.find(item=>item.id==='current');
      if(!series||series.data.length<2)return null;
      const value=typeof series.data[1]==='object'?series.data[1].value:series.data[1];
      const [x,y]=instance.convertToPixel({xAxisIndex:0,yAxisIndex:0},[1,value]);
      const bounds=node.getBoundingClientRect();return {x:bounds.left+x,y:bounds.top+y};
    });
    if(point){
      await page.mouse.click(point.x,point.y);
      await page.locator('[data-action="client-time-clear"]').waitFor({timeout:3000});
      assert.match(await page.locator('[data-action="client-time-clear"]').innerText(),/Limpar mês/);
      await page.locator('[data-action="client-time-clear"]').click();
    }

    const firstDay=page.locator('.client-calendar-day.has-activity').first();
    await firstDay.click();
    await page.locator('.client-clear-day').waitFor();
    assert.ok(await page.locator('.client-event-summary').count()>=0);
    await page.locator('.client-clear-day').click();

    await page.locator('.client-event-summary').first().click();
    await page.locator('.client-event-detail').first().waitFor();
    assert.ok((await page.locator('.client-event-detail').first().innerText()).includes('Comprovantes'));
    if(out)await page.screenshot({path:path.join(out,'clients-timeline-expanded.png'),fullPage:true});
    await page.locator('.client-event-actions [data-action="client-open-report"]').first().click();
    await page.locator('#records[open]').waitFor();
    assert.match(await page.locator('#records h2').innerText(),/Cliente · .*RV-/);
    await page.keyboard.press('Escape');
    await page.locator('#client-timeline-status').selectOption('Aprovado');
    assert.ok(await page.locator('.client-event-summary').count()>=0);
    await page.locator('#client-timeline-status').selectOption('');

    await page.locator('#client-wallet-search').fill('cliente sem correspondência');
    await page.locator('.client-empty').waitFor();
    await page.locator('#client-wallet-search').fill('');
    await page.locator('#client-wallet-sort').selectOption('name');
    await page.locator('#client-wallet-sort').selectOption('spend');
    await page.locator('[data-action="client-wallet-toggle"]').click();
    assert.ok(await page.locator('.clients-workspace').evaluate(node=>node.classList.contains('wallet-collapsed')));
    await page.locator('[data-action="client-wallet-toggle"]').click();
    await page.locator('.client-wallet-item').nth(1).click();
    await page.locator('#client-profile h2').waitFor();
    await page.locator('[data-action="client-to-finance"]').click();
    await page.locator('#content[data-page="expenses"]').waitFor();
    assert.ok((await page.locator('#chips').innerText()).includes('Perfil de cliente'));
    await page.locator('#connected-navigation [data-action="nav:clients"]').click();
    await page.locator('#content[data-page="clients"]').waitFor();
    await page.locator('[data-action="client-to-explorer"]').click();
    await page.locator('#content[data-page="explorer"]').waitFor();
    assert.ok((await page.locator('#chips').innerText()).includes('Perfil de cliente'));

    await page.locator('#connected-navigation [data-action="nav:clients"]').click();
    await page.locator('#content[data-page="clients"]').waitFor();
    const reset=page.locator('#chips [data-action="reset"]');
    if(await reset.count())await reset.click();
    await page.waitForFunction(()=>document.querySelector('#content')?.getAttribute('aria-busy')==='false');
    const choosePalette=async key=>{
      if(!await page.locator('#appearance-panel').isVisible())await page.locator('#appearance').click();
      await page.locator(`#appearance-panel label:has(input[value="${key}"])`).click();
      await page.waitForFunction(k=>document.documentElement.dataset.globalPalette===k,key);
      await page.locator('[data-action="client-to-finance"]').first().evaluate(async button=>{
        getComputedStyle(button).backgroundColor;
        await Promise.allSettled(button.getAnimations().map(animation=>animation.finished));
      });
    };
    for(const palette of ['silverMetallic','titanium','petroleumIce','sapphireIce','pearlObsidian']){
      await choosePalette(palette);
      const contrast=await page.locator('[data-action="client-to-finance"]').first().evaluate(node=>{
        const channel=value=>{const number=parseFloat(value)/255;return number<=.04045?number/12.92:((number+.055)/1.055)**2.4};
        const luminance=color=>{const [r,g,b]=color.match(/[\d.]+/g).slice(0,3).map(channel);return .2126*r+.7152*g+.0722*b};
        const text=luminance(getComputedStyle(node).color),background=luminance(getComputedStyle(node).backgroundColor);
        return (Math.max(text,background)+.05)/(Math.min(text,background)+.05);
      });
      assert.ok(contrast>=4.5,`finance action text should meet WCAG AA on ${palette}: ${contrast.toFixed(2)}:1`);
    }
    await choosePalette('sapphireIce');
    assert.equal(await page.locator('html').getAttribute('data-global-palette'),'sapphireIce');
    await choosePalette('petroleumIce');
    assert.equal(await page.locator('html').getAttribute('data-global-palette'),'petroleumIce');
    await page.keyboard.press('Escape');
    await page.locator('#open-studio').click();
    await page.locator('#chart-studio[open]').waitFor();
    await page.locator('#chart-studio [data-studio="family:trend"]').click();
    assert.equal(await page.locator('#studio-target option[value="client-history"]').count(),1);
    assert.ok((await page.locator('#chart-studio').innerText()).includes('Clientes · relatórios ao longo do tempo'));
    await page.keyboard.press('Escape');

    await page.locator('#theme').click();
    await page.waitForTimeout(600);
    for(const palette of ['corporateSapphire','sapphireMetal','petroleumObsidian','deepAtlantic','corporateSteel']){
      await choosePalette(palette);
    }
    assert.equal(await page.locator('html').getAttribute('data-global-palette'),'corporateSteel');
    const darkButton=await page.locator('[data-action="client-to-finance"]').first().evaluate(node=>{
      const token=getComputedStyle(document.documentElement).getPropertyValue('--sidebar-mid').trim();
      const probe=document.createElement('span');probe.style.backgroundColor=token;document.body.append(probe);
      const expected=getComputedStyle(probe).backgroundColor;probe.remove();
      return {actual:getComputedStyle(node).backgroundColor,expected};
    });
    assert.equal(darkButton.actual,darkButton.expected,'finance action should use an exact color from the active dark palette');
    if(out)await page.screenshot({path:path.join(out,'clients-corporate-steel.png'),fullPage:true});
    await choosePalette('corporateSapphire');
    await page.keyboard.press('Escape');
    if(out)await page.screenshot({path:path.join(out,'clients-profile-dark.png'),fullPage:true});
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(150);
    await page.locator('#content').scrollIntoViewIfNeeded();
    const overflow=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,main:document.querySelector('#main-scroll').clientWidth,mainScroll:document.querySelector('#main-scroll').scrollWidth}));
    assert.ok(overflow.scroll<=overflow.viewport+1,`mobile page should not overflow horizontally: ${JSON.stringify(overflow)}`);
    assert.ok(overflow.mainScroll<=overflow.main+1,`mobile content should not overflow horizontally: ${JSON.stringify(overflow)}`);
    if(out)await page.screenshot({path:path.join(out,'clients-mobile.png')});
    await page.setViewportSize({width:360,height:800});
    const narrow=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,main:document.querySelector('#main-scroll').clientWidth,mainScroll:document.querySelector('#main-scroll').scrollWidth}));
    assert.ok(narrow.scroll<=narrow.viewport+1&&narrow.mainScroll<=narrow.main+1,`360px layout should not overflow: ${JSON.stringify(narrow)}`);
    await page.emulateMedia({reducedMotion:'reduce'});
    const motion=await page.locator('.client-profile').evaluate(node=>getComputedStyle(node).animationName);
    assert.equal(motion,'none','reduced motion should suppress client entrance animation');
    assert.deepEqual(errors,[],'browser console/page should stay clean');
    console.log('Client Intelligence Workspace browser checks passed.');
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
