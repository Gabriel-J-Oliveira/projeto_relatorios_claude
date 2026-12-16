const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function main(){
  const url=process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/';
  const credentials=process.env.LAB_TEST_CREDENTIALS?JSON.parse(fs.readFileSync(process.env.LAB_TEST_CREDENTIALS,'utf8').replace(/^\uFEFF/,'')):undefined;
  const out=process.env.LAB_SCREENSHOTS;
  if(out)fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1600,height:1000},httpCredentials:credentials});
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    const shot=async name=>{if(out)await page.locator('#spotlight').screenshot({path:path.join(out,name+'.png')})};
    await page.goto(url);await page.locator('#evolution canvas').first().waitFor({timeout:20000});
    assert.equal(await page.locator('#spotlight').isHidden(),true);
    for(const [key,heading,row] of [
      ['total','Variação de despesas por categoria','financial-line'],
      ['average','Valor médio por categoria','balanced-line'],
      ['reports','Volume de relatórios','balanced-line'],
      ['km-trend','Evolução da quilometragem','balanced-line'],
    ]){
      const metric=key==='total'?'total':key==='average'?'average':key==='reports'?'reports':'km';
      await page.locator('#kpi-'+metric+' .kpi-main').click();
      assert.equal(await page.locator('#spotlight').isHidden(),true,'KPI navigation must not open exploration');
      assert.equal(await page.locator('#'+(metric==='total'?'evolution-panel':metric==='average'?'category-avg-panel':metric==='reports'?'report-volume-panel':'km-trend-panel')+'.spot-target').count(),1);
      await page.locator('#kpi-'+metric+' [data-action="explore:'+metric+'"]').click();
      await page.locator('#spot-chart canvas').first().waitFor();
      await page.waitForFunction(()=>document.querySelector('#spotlight')?.hidden===false);
      assert.equal(await page.locator('#spotlight .spotlight-card').count(),1);
      const placement=await page.locator('#spotlight').evaluate(el=>el.previousElementSibling?.className||'');
      assert.match(placement,new RegExp(row));
      const size=await page.locator('#spot-chart').evaluate(el=>({w:el.clientWidth,chart:echarts.getInstanceByDom(el)?.getWidth()}));
      assert.equal(size.chart,size.w);
      if(metric==='total'){
        assert.match(await page.locator('#spot-chart-title').innerText(),/Variação de despesas por categoria/);
        const option=await page.locator('#spot-chart').evaluate(el=>echarts.getInstanceByDom(el).getOption());
        assert.ok(option.series[0].data.some(item=>item.value<0));assert.ok(option.series[0].data.some(item=>item.value>0));
        assert.equal(option.tooltip[0].show,true);
        await shot('lab07-despesas-claro');
        await page.locator('#theme').click();await page.waitForTimeout(250);await shot('lab07-despesas-escuro');
      }else await shot('lab07-'+metric);
    }
    await page.locator('#compare').selectOption('none');
    assert.equal(await page.locator('#spotlight').isHidden(),false,'filters must preserve active exploration');
    assert.equal(await page.locator('[data-action="spot-records-previous"]').isDisabled(),true);
    await page.locator('#kpi-total [data-action="explore:total"]').click();
    assert.equal(await page.locator('#spotlight').isHidden(),false);
    await page.locator('#spot-no-comparison').waitFor({state:'visible'});
    assert.match(await page.locator('#spot-insights').innerText(),/Ative um período comparativo/);
    assert.doesNotMatch(await page.locator('#spot-insights').innerText(),/Variação total reconciliada\s+R\$ 0,00/);
    await page.locator('#compare').selectOption('prev');
    await page.locator('#open-studio').click();await page.locator('#chart-studio[open]').waitFor();
    await page.locator('[data-studio="family:divergent"]').click();
    await page.locator('#studio-value-labels').waitFor();
    await page.locator('#studio-value-labels').selectOption('hide');
    await page.locator('#studio-tooltips').selectOption('hide');
    await page.locator('[data-studio="apply-chart"]').click();
    await page.locator('#chart-studio').evaluate(el=>el.close());
    await page.waitForFunction(()=>document.querySelector('#spotlight').hidden===false);
    assert.equal(await page.locator('#spotlight .spotlight-card').count(),1);
    assert.equal(await page.locator('#spot-chart').evaluate(el=>echarts.getInstanceByDom(el).getOption().tooltip[0].show),false);
    await page.setViewportSize({width:390,height:844});
    const mobile=await page.locator('#spotlight').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,chart:el.querySelector('#spot-chart').clientWidth}));
    assert.equal(mobile.scroll,mobile.width);assert.ok(mobile.chart>0);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('[data-action="spot-close"]').click();
    await page.locator('#spotlight').waitFor({state:'hidden'});
    await page.locator('#kpi-total [data-action="explore:total"]').click();
    await page.locator('#spot-chart canvas').first().waitFor();
    assert.equal(await page.locator('#spotlight').isHidden(),false);
    await page.locator('[data-action="spot-close"]').click();await page.locator('#spotlight').waitFor({state:'hidden'});
    await page.waitForTimeout(250);
    assert.deepEqual(errors,[]);
    console.log('Metric Spotlight browser OK: navegação distinta, quatro métricas, comparação, temas, Studio, resize, mobile e reduced motion.');
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
