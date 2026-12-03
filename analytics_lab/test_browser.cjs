const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function main(){
  const url=process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/';
  const credentials=process.env.LAB_TEST_CREDENTIALS ? JSON.parse(fs.readFileSync(process.env.LAB_TEST_CREDENTIALS,'utf8').replace(/^\uFEFF/,'')) : undefined;
  const out=process.env.LAB_SCREENSHOTS;
  if(out)fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  try{
    const ctx=await browser.newContext({viewport:{width:1920,height:1080},httpCredentials:credentials,ignoreHTTPSErrors:process.env.LAB_TEST_TRUST_INTERNAL_CA==='1'});
    const p=await ctx.newPage();
    const errors=[];
    p.on('pageerror',e=>{errors.push(e.message);console.error('pageerror:',e.message)});
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    const navigate=async tab=>{
      await p.locator('[data-action="nav:'+tab+'"]').click();
      await p.locator('#content[data-page="'+tab+'"]').waitFor();
      await p.waitForFunction(()=>document.querySelector('#content').getAttribute('aria-busy')==='false');
    };
    async function shot(name){
      if(out) await p.screenshot({path:path.join(out,name+'.png')});
    }
    await p.goto(url);
    await p.evaluate(()=>{
      window.motionEvidence=[];
      new MutationObserver(mutations=>{
        for(const m of mutations){
          if(m.attributeName==='data-motion-stage'&&m.target.dataset.motionStage)window.motionEvidence.push(m.target.dataset.motionStage);
          for(const n of m.addedNodes)if(n.nodeType===1&&n.classList.contains('filter-flight'))window.motionEvidence.push('filter-flight');
        }
      }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-motion-stage']});
    });
    await p.locator('#evolution canvas').first().waitFor({timeout:20000});
    await p.locator('#geo-chart canvas').first().waitFor({timeout:20000});
    assert.ok(await p.locator('#evolution canvas').first().evaluate(canvas=>{
      const {data}=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
      return data.some((v,i)=>i%4===3&&v>0);
    }));
    await p.waitForTimeout(850);
    await shot('01-visao-geral-1920-claro');
    assert.deepEqual(await p.locator('#content .overview-line').evaluateAll(lines=>lines.map(line=>[...line.children].map(el=>el.id))),[
      ['recent-panel','report-status-panel'],['evolution-panel','composition-panel'],
      ['category-avg-panel','report-avg-panel'],['report-volume-panel','km-trend-panel'],
    ]);
    assert.equal(await p.locator('.recent-table tbody tr').count(),8);
    assert.equal(await p.locator('#report-status-legend button').count(),5);
    assert.equal(await p.locator('#payers').count(),0);
    assert.match(await p.locator('#detail-total').innerText(),/Aprovado.*Removido/s);
    assert.match(await p.locator('#detail-km').innerText(),/relatórios com deslocamento/);
    await p.locator('[data-action=recent-pick]').first().click();
    await p.locator('#records[open]').waitFor();
    assert.match(await p.locator('#records h2').innerText(),/^Relatório RV-/);
    await p.keyboard.press('Escape');
    await p.locator('[data-action=recent-records]').click();
    await p.locator('#records[open]').waitFor();
    await p.locator('#record-filter-status').selectOption('Aprovado');
    assert.ok((await p.locator('#records tbody tr').count())>0);
    await p.locator('[data-action=record-sort][data-key=report]').click();
    assert.equal(await p.locator('#records th[aria-sort=ascending]').count(),1);
    await p.locator('[data-action=record-detail]').first().click();
    assert.equal(await p.locator('#record-kind').count(),0);
    await p.keyboard.press('Escape');
    await p.locator('[data-action=new-draft]').click();
    await p.locator('#draft-expense').fill('123.45');
    await p.locator('#draft-form button[type=submit]').click();
    assert.match(await p.locator('#records h2').innerText(),/Rascunho simulado/);
    assert.match(await p.locator('#record-total').innerText(),/123,45/);
    await p.keyboard.press('Escape');
    await p.locator('#report-status-legend button:not([disabled])').first().click();
    await p.locator('.chip.cross[data-key=status]').waitFor();
    await p.locator('.chip.cross[data-key=status]').click();
    await p.locator('#evolution-category').selectOption('Hospedagem');
    assert.match(await p.locator('#evolution-panel .panel-head p').innerText(),/Hospedagem/);
    await p.locator('[data-action="records:evolution"]').click();
    await p.locator('#records[open]').waitFor();
    assert.match(await p.locator('#records .inherited').innerText(),/Local.*Hospedagem/);
    assert.deepEqual(await p.locator('#records tbody tr td:nth-child(4)').allTextContents(),Array(20).fill('Hospedagem'));
    await p.keyboard.press('Escape');
    await p.locator('#evolution-category').selectOption('');
    await p.locator('#category-avg-metric').selectOption('median');
    assert.match(await p.locator('#category-avg-panel .panel-head p').innerText(),/Mediana/);
    await p.locator('#report-avg-dimension').selectOption('date');
    await p.locator('#report-avg-grain').selectOption('year');
    await p.locator('#report-volume-segment').selectOption('status');
    await p.locator('#km-trend-metric').selectOption('kmAvg');
    await p.locator('[data-action="records:km-trend"]').click();
    await p.locator('#records[open]').waitFor();
    assert.equal(await p.locator('#record-filter-city').count(),1);
    assert.equal(await p.locator('#record-filter-payer').count(),0);
    assert.ok((await p.locator('#records tbody tr td:last-child').allTextContents()).every(km=>km!=='0'));
    await p.keyboard.press('Escape');
    await p.locator('#more').click();
    await shot('07-popup-de-filtros');
    await p.locator('[data-action="filter:reportCents"]').click();
    await p.waitForFunction(()=>motionEvidence.includes('filter-flight'),null,{timeout:5000});
    await p.locator('.filter-flight').waitFor({state:'detached'});
    await p.locator('#filter-reportCents-min').fill('99999');
    await p.locator('#chips .chip[data-key=reportCents]').waitFor();
    await p.locator('#evolution .chart-empty').waitFor();
    await p.locator('.chip[data-key=reportCents]').click();
    await p.locator('#more').click();
    await p.locator('[data-action="filter:reportKm"]').click();
    await p.locator('#filter-reportKm-max').fill('0');
    await p.locator('#km-trend .chart-empty').waitFor();
    await p.locator('.chip[data-key=reportKm]').click();
    await p.locator('#more').click();
    await p.locator('[data-action="filter:type"]').click();
    await p.locator('.filter-flight').waitFor({state:'detached'});
    await p.locator('#filter-type').evaluate(el=>el.tomselect.setValue(['Operacional']));
    await p.locator('#chips .chip[data-key=type]').waitFor();
    await p.locator('.chip[data-key=type]').click();
    await p.waitForTimeout(850);
    assert.match(await p.locator('#value-total').innerText(),/R\$\s*\d/);
    const total=await p.locator('#value-total').innerText();
    await p.locator('#kpi-total').click();
    await p.locator('#spot-chart canvas').first().waitFor();
    assert.equal(await p.locator('#evolution-panel.spot-target').count(),1);
    await shot('05-spotlight-despesas');
    await p.locator('[data-action="spot-records"]').click();
    await p.locator('#records[open]').waitFor();
    assert.equal(await p.locator('#record-total').innerText(),total);
    assert.equal(await p.locator('#record-kind').count(),0);
    await p.keyboard.press('Escape');
    await p.locator('[data-action=tree][data-value=Hospedagem]').click();
    await p.locator('.chip.cross[data-value=Hospedagem]').waitFor();
    await p.waitForFunction(x=>document.querySelector('#value-total').textContent!==x,total);
    await p.locator('.chip.cross[data-value=Hospedagem]').click();
    await p.locator('[data-action=spot-close]').click();
    const base=(await p.locator('#geo-state option').allTextContents()).length;
    assert.equal(base,28);
    await p.locator('#territory').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await p.locator('#geo-state').selectOption('41');
    await p.waitForFunction(()=>motionEvidence.includes('zoom-in'),null,{timeout:5000});
    if(out){
      await p.waitForTimeout(140);
      await shot('06-zoom-territorial');
    }
    await p.waitForFunction(()=>echarts.getInstanceByDom(document.getElementById('geo-chart'))?.getOption().series[0].map==='ibge-41');
    const city=await p.locator('#geo-city option').evaluateAll(opts=>opts.find(o=>o.value.length===7)?.value);
    await p.locator('#geo-city').evaluate((el,value)=>el.tomselect.setValue(value),city);
    await p.locator('.municipal-ranks').waitFor();
    assert.match(await p.locator('.municipal-ranks').innerText(),/Clientes visitados.*Técnicos em campo/s);
    await p.locator('#geo-mode').selectOption('circles');
    await p.waitForFunction(()=>echarts.getInstanceByDom(document.getElementById('geo-chart'))?.getOption().geo[0]?.map==='ibge-41');
    await p.locator('#territory').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await p.waitForTimeout(750);
    await shot('04-territorio-pr');
    await p.locator('[data-action=geo-apply]').click();
    await p.locator('#chips .chip[data-key=city]').waitFor();
    await p.locator('[data-action=geo-unapply]').click();
    await p.locator('#chips .chip[data-key=city]').waitFor({state:'detached'});
    await p.locator('[data-action=geo-reset]').click();
    await p.waitForFunction(()=>motionEvidence.includes('zoom-out'),null,{timeout:5000});
    await p.locator('#geo-chart[aria-busy=false]').waitFor();
    await p.locator('#geo-state').evaluate(el=>{
      for(const code of ['41','42','43']){
        el.value=code;el.dispatchEvent(new Event('change',{bubbles:true}));
      }
    });
    await p.waitForFunction(()=>document.querySelector('#geo-chart').dataset.mapState==='43');
    assert.equal(await p.locator('#geo-state').inputValue(),'43');
    await p.locator('[data-action=geo-reset]').click();
    await p.locator('#geo-chart[aria-busy=false]').waitFor();
    await p.locator('#geo-mode').selectOption('fill');
    await p.locator('#more').click();
    await p.locator('[data-action="filter:category"]').click();
    await p.locator('#filter-category').evaluate(el=>el.tomselect.setValue(['Alimentação']));
    await p.locator('#chips .chip[data-key=category]').waitFor();
    assert.match(await p.locator('#kpi-title-average').innerText(),/de alimentação/);
    await p.keyboard.press('Escape');
    await navigate('expenses');
    await p.locator('#expense-tree canvas').first().waitFor();
    assert.equal(await p.locator('#evolution').count(),0);
    await navigate('clients');
    await p.locator('#client-bars canvas').first().waitFor();
    await navigate('people');
    await p.locator('#tech-scatter canvas').first().waitFor();
    assert.equal(await p.locator('#chips .chip[data-key=category]').count(),1);
    await p.locator('[data-action=reset]').click();
    await navigate('explorer');
    await p.locator('#analysis-preset').selectOption('food');
    await p.locator('.chip.cross[data-action=local-clear]').waitFor();
    assert.equal(await p.locator('#analysis-kind option[value=donut]').count(),0);
    await p.locator('#analysis-result, [data-action=analysis-result]').first().click();
    await p.locator('#records[open]').waitFor();
    await p.keyboard.press('Escape');
    await p.locator('#analysis-name').fill('Custo médio regional');
    await p.locator('[data-action=analysis-save]').click();
    assert.equal(await p.locator('#analysis-saved option').count(),2);
    await p.locator('#metric-search').fill('quilometragem');
    assert.ok(await p.locator('.metric-option').count()>0);
    await navigate('overview');
    await p.locator('#theme').click();
    await p.locator('html[data-theme=dark]').waitFor();
    await p.setViewportSize({width:1366,height:768});
    await p.waitForTimeout(800);
    await shot('02-visao-geral-1366-escuro');
    await p.locator('#playground').click();
    await p.locator('[data-action="motion:empty"]').click();
    await p.locator('#evolution .chart-empty').waitFor();
    await p.locator('#playground').click();
    await p.locator('[data-action="motion:slow"]').click();
    await p.locator('#content[aria-busy=true]').waitFor();
    await p.locator('#content[aria-busy=false]').waitFor();
    await p.locator('#playground').click();
    await p.locator('[data-action="motion:refresh"]').click();
    for(let i=0;i<8;i++){
      await p.locator('#quick').selectOption(i%2?'180':'30');
      await p.locator('#content[aria-busy=false]').waitFor();
    }
    assert.ok(await p.locator('canvas').count()<25);
    await p.locator('#quick').selectOption('90');
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.setViewportSize({width:390,height:844});
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
    await p.setViewportSize({width:360,height:800});
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
    await p.setViewportSize({width:390,height:844});
    assert.equal(await p.evaluate(()=>echarts.getInstanceByDom(document.getElementById('evolution')).getOption().animation),false);
    await shot('03-mobile-390-escuro');
    await p.reload();
    await p.locator('#evolution canvas').first().waitFor({timeout:20000});
    assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
    assert.match(await p.locator('.recent-table tbody').innerText(),/RV-1501/);
    assert.deepEqual(errors,[]);
    console.log('Playwright OK: navegacao, filtros, geografia, reconciliacao, explorador, playground, responsividade e reduced motion.');
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
