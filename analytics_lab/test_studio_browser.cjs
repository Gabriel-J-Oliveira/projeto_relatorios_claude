const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function run(){
  const url=process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/';
  const credentials=process.env.LAB_TEST_CREDENTIALS?JSON.parse(fs.readFileSync(process.env.LAB_TEST_CREDENTIALS,'utf8').replace(/^\uFEFF/,'')):undefined;
  const out=process.env.LAB_SCREENSHOTS;
  if(out)fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1920,height:1080},httpCredentials:credentials,acceptDownloads:true});
    const page=await context.newPage(), errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    const setting=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('rv.analytics.03.charts')));
    const click=cmd=>page.locator('[data-studio="'+cmd+'"]').click();
    const open=()=>page.locator('#open-studio').click();
    const currentTotal=()=>page.locator('#value-total').getAttribute('data-value');
    const option=id=>page.evaluate(i=>{
      const c=echarts.getInstanceByDom(document.getElementById(i)), o=c.getOption();
      return {width:c.getWidth(),height:c.getHeight(),series:o.series,axes:o.yAxis,tooltip:o.tooltip};
    },id);
    const compositionLayout=()=>page.locator('#composition-panel').evaluate(panel=>{
      const canvas=panel.querySelector('#composition'), legend=panel.querySelector('#composition-legend');
      const ring=canvas.getBoundingClientRect(), labels=legend.getBoundingClientRect();
      const pie=echarts.getInstanceByDom(canvas).getModel().getSeriesByIndex(0).getData().getItemLayout(0);
      return {diameter:pie.r*2,sideBySide:labels.left>=ring.right,below:labels.top>=ring.bottom,
        overflow:panel.scrollWidth>panel.clientWidth,percentages:[...legend.querySelectorAll('small')].every(el=>el.getClientRects().length),
        wordsIntact:[...legend.querySelectorAll('span')].filter(el=>!el.textContent.includes(' ')).every(el=>{
          const word=document.createRange();
          word.selectNodeContents(el);
          return word.getClientRects().length===1;
        })};
    });
    async function shot(name,locator,fullPage=false){
      if(!out)return;
      await page.waitForTimeout(850);
      if(locator)await page.locator(locator).screenshot({path:path.join(out,name+'.png')});
      else await page.screenshot({path:path.join(out,name+'.png'),fullPage});
    }
    await page.goto(url);
    await page.locator('#report-status canvas').first().waitFor({timeout:20000});
    await page.locator('#geo-chart canvas').first().waitFor();
    await page.waitForTimeout(850);
    const total=await currentTotal();
    const status=await option('report-status');
    assert.ok(status.height>=230);
    const fills=status.series[0].data.map(x=>x.itemStyle.color);
    assert.ok(fills[1]&&JSON.stringify(fills[1]).includes('#a66d00'));
    assert.ok(JSON.stringify(fills[3]).includes('#15815a'));
    assert.ok(JSON.stringify(fills[4]).includes('#bc3d50'));
    assert.equal((await option('geo-chart')).series[0].layoutSize,'93%');
    assert.equal((await option('geo-chart')).series[0].aspectScale,1);
    assert.ok((await option('geo-chart')).height>=600);
    const mapShare=await page.locator('#geo-chart').evaluate(el=>el.clientWidth/el.closest('.map-body').clientWidth);
    assert.ok(mapShare>=.63);
    const desktopPie=await compositionLayout();
    assert.ok(desktopPie.diameter>=195&&desktopPie.sideBySide&&desktopPie.percentages&&!desktopPie.overflow);
    await shot('12-composicao-claro','#composition-panel');
    await shot('08-mapa-nacional','#territory');
    await page.locator('#geo-state').selectOption('41');
    await page.waitForFunction(()=>document.querySelector('#geo-chart').dataset.mapState==='41');
    await shot('09-mapa-estadual','#territory');
    await page.locator('[data-action=geo-reset]').click();
    await page.locator('#kpi-reports').click();
    assert.equal(await page.locator('#spotlight').isHidden(),true);
    await page.locator('#report-volume-panel.spot-target').waitFor();
    await page.locator('[data-action="explore:reports"]').click();
    await page.locator('#spot-card canvas').first().waitFor();
    await page.locator('[data-action=spot-close]').click();
    await shot('10-status-ampliado','#report-status-panel');
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await open();
    await page.locator('#studio-chart-a canvas').first().waitFor();
    await shot('05-chart-studio','#chart-studio');
    await click('ab');
    await page.locator('#studio-style-b').selectOption('ghost');
    await page.waitForFunction(()=>echarts.getInstanceByDom(document.getElementById('studio-chart-b')).getOption().series[0].showBackground);
    const va=await option('studio-chart-a'), vb=await option('studio-chart-b');
    assert.deepEqual(va.series[0].data,vb.series[0].data);
    assert.equal(va.axes[0].max,vb.axes[0].max);
    assert.equal(vb.series[0].showBackground,true);
    assert.equal(await setting(),null);
    await shot('06-comparacao-ab','#chart-studio');
    await click('theme');
    assert.equal(await page.locator('#studio-panel-a').getAttribute('data-theme'),'dark');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
    await shot('07-studio-escuro','#chart-studio');
    await click('size');
    assert.ok((await option('studio-chart-a')).series[0].data.length<va.series[0].data.length);
    await click('card');
    assert.equal(await page.locator('#studio-panel-a').getAttribute('data-card'),'false');
    await click('family:trend');
    await click('style:dots');
    await page.locator('[data-param=line]').evaluate(el=>{el.value='4';el.dispatchEvent(new Event('input',{bubbles:true}))});
    await page.waitForFunction(()=>echarts.getInstanceByDom(document.getElementById('studio-chart-a')).getOption().series[0].lineStyle.width===4);
    await click('apply-chart');
    assert.equal((await setting()).charts.trend.evolution.line,4);
    assert.equal((await setting()).families.trend,undefined);
    await click('close');
    assert.equal((await option('evolution')).series[0].lineStyle.width,4);
    assert.notEqual((await option('km-trend')).series[0].lineStyle.width,4);
    assert.equal(await currentTotal(),total);

    await open();
    await click('family:radial');
    await click('style:multi');
    assert.equal((await option('studio-chart-a')).series.length,2);
    assert.match(await page.locator('#studio-ring-key-a').innerText(),/relatórios finalizados/);
    assert.equal(await page.locator('[data-studio=apply-chart]').isDisabled(),true);
    await click('style:thin');
    await click('apply-family');
    assert.equal((await setting()).families.radial.style,'thin');
    await click('family:horizontal');
    await click('style:bullet');
    assert.equal((await option('studio-chart-a')).series.some(x=>x.id==='reference'),true);
    await click('family:chrome');
    await click('style:editorial');
    await page.locator('#studio-grid').selectOption('none');
    await click('apply-family');
    assert.equal((await setting()).families.chrome.grid,'none');
    await click('library');
    await page.locator('#studio-save-name').fill('Comparação guiada');
    await click('save');
    assert.equal(await page.locator('#studio-saved option').count(),2);
    const downloaded=page.waitForEvent('download');
    await click('export');
    const file=await downloaded;
    const valid=fs.readFileSync(await file.path());
    assert.equal(JSON.parse(valid.toString()).version,1);
    await page.locator('#studio-import').setInputFiles({name:'invalido.json',mimeType:'application/json',buffer:Buffer.from('{"version":7}')});
    await page.getByText(/Importação recusada/).waitFor();
    await page.locator('#studio-import').setInputFiles({name:'estilos.json',mimeType:'application/json',buffer:valid});
    await page.getByText('Configuração importada e aplicada.').waitFor();
    await click('close');
    await page.reload();
    await page.locator('#evolution canvas').first().waitFor();
    assert.equal((await option('evolution')).series[0].lineStyle.width,4);
    await open();
    await click('family:trend');
    await click('reset-chart');
    assert.equal((await setting()).charts.trend?.evolution,undefined);
    await click('family:radial');
    await click('reset-family');
    assert.equal((await setting()).families.radial,undefined);
    await click('family:preset');
    await click('reset-preset');
    assert.deepEqual((await setting()).families,{});
    await click('close');
    for(const [preset,name] of [['original','01-original'],['finance','02-soft-finance'],['modern','03-modern-data'],['editorial','04-editorial']]){
      await open();
      await click('family:preset');
      await click('preset:'+preset);
      await click('apply-preset');
      assert.equal((await setting()).preset,preset);
      await click('close');
      await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
      assert.equal(await currentTotal(),total);
      await shot(name,undefined,true);
      if(preset==='finance'){
        await page.setViewportSize({width:1366,height:768});
        await page.locator('#theme').click();
        const compactPie=await compositionLayout();
        assert.ok(compactPie.diameter>=150&&compactPie.sideBySide&&compactPie.percentages&&compactPie.wordsIntact&&!compactPie.overflow);
        await shot('13-composicao-escuro','#composition-panel');
        await shot('15-mapa-ampliado-1366','#territory');
        await shot('11-soft-finance-1366-escuro',undefined,true);
        await page.locator('#theme').click();
        await page.setViewportSize({width:1920,height:1080});
      }
    }
    // A real click on a horizontal bar must still cross-filter by its original group.
    const hit=await page.evaluate(()=>{
      const el=document.getElementById('category-avg'), c=echarts.getInstanceByDom(el);
      el.scrollIntoView({block:'center',behavior:'instant'});
      const r=el.getBoundingClientRect(), layout=c.getModel().getSeriesByIndex(0).getData().getItemLayout(0);
      return [r.left+layout.x+layout.width*.5,r.top+layout.y+layout.height*.5];
    });
    await page.mouse.click(...hit);
    await page.locator('.chip.cross[data-key=category]').waitFor();
    await page.locator('[data-action="records:composition"]').click();
    await page.locator('#records[open]').waitFor();
    await page.waitForFunction(()=>document.querySelector('#record-total').textContent===document.querySelector('#value-total').textContent);
    await page.keyboard.press('Escape');
    await page.locator('.chip.cross[data-key=category]').click();
    await page.evaluate(()=>{
      window.filterFrames=[];
      const watch=new MutationObserver(()=>{
        const ghost=document.querySelector('.filter-flight');
        if(!ghost)return;
        watch.disconnect();
        const sample=()=>{
          if(ghost.isConnected){
            filterFrames.push([performance.now(),ghost.style.width,ghost.style.height,ghost.style.transform]);
            requestAnimationFrame(sample);
          }else window.filterFinished=true;
        };
        requestAnimationFrame(sample);
      });
      watch.observe(document.body,{childList:true});
    });
    await page.locator('#more').click();
    await page.locator('[data-action="filter:reportCents"]').click();
    await page.waitForFunction(()=>window.filterFinished===true);
    const toggle=page.locator('[data-action="filter:reportCents"]');
    assert.equal(await toggle.getAttribute('aria-pressed'),'true');
    const frames=await page.evaluate(()=>filterFrames);
    assert.ok(frames.length>=5);
    assert.ok(new Set(frames.map(f=>f[3])).size>2);
    assert.equal(new Set(frames.map(f=>f[1]+'x'+f[2])).size,1);
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-pressed'),'false');
    assert.equal(await page.locator('#filter-reportCents-min').count(),0);
    assert.equal(await page.locator('#filter-dialog').isVisible(),true);
    await shot('16-popup-filtros','#filter-dialog');
    await page.keyboard.press('Escape');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.setViewportSize({width:768,height:900});
    const tabletMapShare=await page.locator('#geo-chart').evaluate(el=>el.clientWidth/el.closest('.map-body').clientWidth);
    assert.ok(tabletMapShare>=.92);
    await page.setViewportSize({width:360,height:844});
    await page.waitForFunction(()=>echarts.getInstanceByDom(document.querySelector('#composition')).getWidth()<=248);
    const mobilePie=await compositionLayout();
    assert.ok(mobilePie.diameter>=175&&mobilePie.below&&mobilePie.percentages&&!mobilePie.overflow);
    await shot('14-composicao-mobile','#composition-panel');
    await open();
    await click('family:vertical');
    assert.equal(await page.locator('#chart-studio').evaluate(el=>el.scrollWidth-el.clientWidth),0);
    assert.equal(await page.evaluate(()=>echarts.getInstanceByDom(document.getElementById('studio-chart-a')).getOption().animation),false);
    await click('close');
    assert.deepEqual(errors,[]);
    console.log('Chart Studio Playwright OK: estilos, A/B, preview, escopos, presets, JSON, persistência, cross-filtering e isolamento da aparência.');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
