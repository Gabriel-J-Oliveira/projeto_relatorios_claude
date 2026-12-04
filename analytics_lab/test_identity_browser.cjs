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
    const context=await browser.newContext({viewport:{width:1920,height:1080},httpCredentials:credentials,
      acceptDownloads:true,reducedMotion:'reduce'});
    const p=await context.newPage(), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
    const studio=cmd=>p.locator('[data-studio="'+cmd+'"]');
    const controls=id=>p.locator('#'+id);
    const root=p.locator('html'), total=()=>controls('value-total').getAttribute('data-value');
    async function shot(name,selector){
      if(!out)return;
      await p.evaluate(()=>document.fonts.ready);
      if(selector)await p.locator(selector).screenshot({path:path.join(out,name+'.png')});
      else await p.screenshot({path:path.join(out,name+'.png')});
    }
    const chartOption=(id,key)=>p.evaluate(([i,k])=>echarts.getInstanceByDom(document.getElementById(i)).getOption()[k],[id,key]);
    await p.goto(url);
    await p.locator('#composition canvas').first().waitFor();
    const baseline=await total();
    assert.equal(await root.getAttribute('data-identity'),'graphite');
    for(const [width,height,theme] of [[1920,1080,'light'],[1366,768,'light'],[1920,1080,'dark'],[1366,768,'dark']]){
      await p.setViewportSize({width,height});
      if(await root.getAttribute('data-theme')!==theme)await controls('theme').click();
      await p.waitForFunction(()=>document.querySelector('#content').getAttribute('aria-busy')==='false');
      await p.evaluate(()=>scrollTo(0,0));
      const css=await p.evaluate(()=>{
        const by=(sel,key)=>getComputedStyle(document.querySelector(sel)).getPropertyValue(key).trim();
        return [by('html','--bg'),by('#kpi-total','background-image'),by('.kpi-group','display'),
          by('#report-status-panel','border-inline-start-width'),by('.recent-line','background-image')];
      });
      assert.equal(css[0],theme==='light'?'#edf1f4':'#0d0f11');
      assert.match(css[1],/radial-gradient/);
      assert.equal(css[2],'grid');
      assert.equal(css[3],'1px');
      assert.match(css[4],/linear-gradient/);
      assert.equal(await p.locator('.kpi-group .kpi canvas').count(),3);
      assert.equal(await total(),baseline);
      await shot('overview-'+width+'-'+theme);
      if(width===1366){
        await shot('kpis-'+theme,'#kpis');
        await shot('recent-and-status-'+theme,'.recent-line');
        await shot('floating-ring-'+theme,'#composition-panel');
      }
    }
    const composition=await chartOption('composition','series');
    assert.equal(composition[0].type,'pie');
    assert.ok(composition[0].itemStyle.borderRadius>10);
    assert.ok(composition[0].data.some(x=>x.label.show)&&composition[0].data.some(x=>!x.label.show));
    assert.equal(composition[0].labelLayout.hideOverlap,true);
    const firstCategory=p.locator('#composition-legend .legend-entry').first();
    await firstCategory.click();
    await p.locator('.chip.cross[data-key=category]').waitFor();
    await p.locator('[data-action="records:composition"]').click();
    await p.locator('#records[open]').waitFor();
    assert.equal(await controls('record-total').textContent(),await controls('value-total').textContent());
    await p.keyboard.press('Escape');
    await p.locator('.chip.cross[data-key=category]').click();
    await controls('report-volume-grain').selectOption('month');
    const volume=()=>p.evaluate(()=>{
      const c=echarts.getInstanceByDom(document.querySelector('#report-volume'));
      const o=c.getOption(), date=o.xAxis[0].data;
      return {date,grid:o.grid[0].width,max:c.getWidth(),
        positions:date.map((_,i)=>c.convertToPixel({xAxisIndex:0},i)),points:o.series[0].data.length};
    });
    const few=await volume();
    assert.ok(few.date.length>=2&&few.date.length<=5);
    assert.equal(few.date.length,few.points);
    assert.ok(few.grid<few.max*.78&&few.positions[1]-few.positions[0]<=86);
    await controls('report-volume-segment').selectOption('status');
    assert.deepEqual((await volume()).date,few.date);
    assert.equal((await volume()).grid,few.grid);
    await shot('volume-compact','#report-volume-panel');
    await controls('report-volume-grain').selectOption('week');
    assert.equal((await volume()).grid,null);
    await controls('more').click();
    await p.locator('[data-action="filter:company"]').click();
    assert.equal(await controls('filter-dialog').isVisible(),true);
    await shot('popover','#filter-dialog');
    await p.keyboard.press('Escape');
    await controls('playground').click();
    await controls('identity-finish').selectOption('expressive');
    assert.equal(await root.evaluate(el=>el.style.getPropertyValue('--glow')),'0.52');
    await controls('identity-font').selectOption('inter');
    assert.match(await p.evaluate(()=>getComputedStyle(document.body).fontFamily),/Lab Inter/);
    await controls('identity-integrated').uncheck();
    assert.equal(await root.getAttribute('data-integrated'),'false');
    await controls('identity-integrated').check();
    await shot('design-playground','#design');
    await controls('identity-name').selectOption('original');
    assert.equal(await root.getAttribute('data-identity'),'original');
    assert.equal(await p.locator('.kpi-group').evaluate(el=>getComputedStyle(el).display),'contents');
    await p.keyboard.press('Escape');
    await p.evaluate(()=>scrollTo(0,0));
    await shot('identity-original');
    await controls('playground').click();
    await controls('identity-name').selectOption('graphite');
    await p.keyboard.press('Escape');
    await controls('open-studio').click();
    await studio('family:radial').click();
    await studio('style:floating').click();
    await studio('ab').click();
    await controls('studio-style-b').selectOption('soft');
    await p.waitForFunction(()=>echarts.getInstanceByDom(document.querySelector('#studio-chart-b'))?.getOption().series[0].type==='pie');
    const a=(await chartOption('studio-chart-a','series'))[0], b=(await chartOption('studio-chart-b','series'))[0];
    assert.deepEqual(a.data.map(x=>x.value),b.data.map(x=>x.value));
    assert.ok(a.data.some(x=>x.label.show));
    await shot('chart-studio-ab','#chart-studio');
    const statuses=(await chartOption('report-status','series'))[0].data;
    await controls('studio-target').selectOption('report-status');
    await studio('apply-chart').click();
    const floatingStatus=(await chartOption('report-status','series'))[0];
    assert.ok(floatingStatus.data.some(entry=>entry.label.show));
    assert.deepEqual(floatingStatus.data.map(entry=>[entry.value,entry.itemStyle.color]),
      statuses.map(entry=>[entry.value,entry.itemStyle.color]));
    await studio('style:striped-segment').click();
    await p.waitForFunction(()=>echarts.getInstanceByDom(document.querySelector('#studio-chart-a'))?.getOption().series[0].type==='bar');
    const segmentBars=await chartOption('studio-chart-a','series');
    assert.deepEqual(segmentBars.map(s=>s.data[0]),a.data.map(x=>x.value));
    assert.equal(segmentBars[0].itemStyle.decal.symbol,'rect');
    assert.equal((await chartOption('studio-chart-a','xAxis'))[0].max,a.data.reduce((sum,x)=>sum+x.value,0));
    await studio('family:horizontal').click();
    await studio('style:striped-segment').click();
    await p.waitForFunction(()=>echarts.getInstanceByDom(document.querySelector('#studio-chart-a'))?.getOption().series[0].itemStyle.decal?.symbol==='rect');
    for(const theme of ['dark','light']){
      if(await controls('studio-panel-a').getAttribute('data-theme')!==theme)await studio('theme').click();
      const s=(await chartOption('studio-chart-a','series'))[0];
      assert.equal(s.itemStyle.color.type,'linear');
      assert.equal(s.itemStyle.decal.rotation,-Math.PI/5);
      await shot('striped-segment-'+theme,'#chart-studio');
    }
    await studio('apply-family').click();
    assert.equal((await chartOption('category-avg','series'))[0].itemStyle.decal.symbol,'rect');
    const download=p.waitForEvent('download');
    await studio('export').click();
    const archive=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));
    assert.equal(archive.identity.font,'inter');
    assert.equal(archive.identity.name,'graphite');
    assert.equal(archive.identity.theme,'dark');
    assert.equal(archive.families.horizontal.style,'striped-segment');
    const importFile=async config=>controls('studio-import').setInputFiles({name:'estilos.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(config))});
    await importFile({version:1,preset:'original',families:{},charts:{}});
    await p.getByText('Configuração importada e aplicada.').waitFor();
    assert.equal(await root.getAttribute('data-font'),'inter');
    await importFile({...archive,identity:{...archive.identity,name:'original'}});
    await p.waitForFunction(()=>document.documentElement.dataset.identity==='original');
    await importFile(archive);
    await p.waitForFunction(()=>document.documentElement.dataset.identity==='graphite');
    await studio('close').click();
    await p.setViewportSize({width:360,height:844});
    const fit=await p.evaluate(()=>[...document.querySelectorAll('#kpis,.recent-line,#composition-panel')]
      .every(x=>x.scrollWidth<=x.clientWidth+1));
    assert.equal(fit,true);
    assert.equal(await total(),baseline);
    assert.deepEqual(errors,[]);
    console.log('Graphite & Petroleum Playwright OK: layouts, temas, popover, ring, textura, volume, restauração e exportação.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
