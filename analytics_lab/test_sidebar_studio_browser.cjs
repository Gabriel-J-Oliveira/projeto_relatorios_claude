const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function run(){
  const {globalPalettes}=await import('./assets/lab-static/identity.mjs');
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  const out=process.env.LAB_SCREENSHOTS;
  if(out)fs.mkdirSync(out,{recursive:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:940},reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/');
    await page.locator('#report-status canvas').first().waitFor();
    const root=page.locator('html');
    assert.equal(await root.getAttribute('data-global-palette'),'petroleumIce');
    assert.equal(await root.getAttribute('data-sidebar-finish'),'liquidGlass');
    await page.evaluate(()=>{
      const key='rv.analytics.01.design',data=JSON.parse(localStorage.getItem(key));
      delete data.globalPaletteDark;
      Object.assign(data,{theme:'dark',navigation:'connected',sidebarPalette:'corporateSteel',sidebarFinish:'deepGradient'});
      localStorage.setItem(key,JSON.stringify(data));
      localStorage.setItem('rv.analytics.03.charts',JSON.stringify({version:1,preset:'recommended',families:{trend:{color:'#a43568'}},charts:{}}));
    });
    await page.reload();
    await page.locator('#report-status canvas').first().waitFor();
    assert.equal(await root.getAttribute('data-global-palette'),'corporateSteel');
    assert.equal(await root.getAttribute('data-sidebar-finish'),'liquidGlass');
    await page.locator('#playground').click();
    const chooser=page.locator('.global-palette-picker');
    const chartSettings=()=>page.evaluate(()=>localStorage.getItem('rv.analytics.03.charts'));
    const initialSettings=await chartSettings();
    const sample=()=>page.evaluate(()=>{
      const style=getComputedStyle(document.documentElement);
      const swatches=['sidebar-base','sidebar-mid','bg','surface','line'].map(k=>style.getPropertyValue('--'+k).trim().toUpperCase());
      const chart=id=>echarts.getInstanceByDom(document.getElementById(id))?.getOption();
      const paint=s=>[s.color,s.lineStyle?.color,s.areaStyle?.color,s.itemStyle?.color,s.data?.map?.(d=>d?.itemStyle?.color)];
      return {swatches,series:['report-status','composition','evolution','spark-total','geo-chart'].map(k=>{
        const opts=chart(k);return opts&&[opts.color,opts.series?.map(paint),opts.visualMap?.[0]?.inRange];
      }),hero:getComputedStyle(document.querySelector('.kpi-overview.hero')).backgroundImage,
      text:style.getPropertyValue('--text').trim(),muted:style.getPropertyValue('--muted').trim(),accent:style.getPropertyValue('--accent').trim()};
    });
    const contrast=(a,b)=>{
      const l=hex=>[1,3,5].reduce((sum,i,j)=>{
        const x=parseInt(hex.slice(i,i+2),16)/255;
        return sum+[.2126,.7152,.0722][j]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
      },0);
      return (Math.max(l(a),l(b))+.05)/(Math.min(l(a),l(b))+.05);
    };
    for(const theme of ['dark','light']){
      await page.locator('#design-theme').selectOption(theme);
      await page.waitForFunction(()=>document.querySelector('#geo-chart canvas')&&!document.querySelector('#content').classList.contains('busy'));
      assert.equal(await chooser.getByRole('radio').count(),5);
      const baseline=await sample();
      for(const [key,[label,...swatches]] of Object.entries(globalPalettes[theme])){
        await chooser.getByText(label,{exact:true}).click();
        await page.waitForFunction(()=>document.querySelector('#geo-chart canvas')&&!document.querySelector('#content').classList.contains('busy'));
        assert.equal(await root.getAttribute('data-global-palette'),key);
        assert.equal(await root.getAttribute('data-sidebar-finish'),'liquidGlass');
        const result=await sample();
        assert.deepEqual(result.swatches,swatches);
        assert.deepEqual(result.series,baseline.series);
        assert.equal(result.hero,baseline.hero);
        for(const foreground of [result.text,result.muted,result.accent])for(const background of swatches.slice(2,4)){
          assert.ok(contrast(foreground,background)>=4.5,[label,foreground,background].join(' '));
        }
        if(out){
          await page.keyboard.press('Escape');
          await page.screenshot({path:path.join(out,theme+'-'+key+'.png')});
          await page.locator('#playground').click();
        }
      }
      if(out)await chooser.screenshot({path:path.join(out,theme+'-seletor.png')});
    }
    const paints=new Set();
    for(const finish of ['liquidGlass','anodizedMetal','lateralSweep','satin','matte']){
      await page.locator('#design-sidebarFinish').selectOption(finish);
      assert.equal(await root.getAttribute('data-global-palette'),'pearlObsidian');
      paints.add(await page.locator('.sidebar').evaluate(node=>getComputedStyle(node,'::before').backgroundImage));
    }
    assert.equal(paints.size,5);
    await page.locator('#design-theme').selectOption('dark');
    assert.equal(await root.getAttribute('data-global-palette'),'deepAtlantic');
    assert.equal(await chartSettings(),initialSettings);
    await page.locator('#design [data-action="chart-studio"]').click();
    const download=page.waitForEvent('download');
    await page.locator('[data-studio=export]').click();
    const bundle=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));
    assert.equal(bundle.page.globalPaletteDark,'deepAtlantic');
    assert.equal(bundle.page.globalPaletteLight,'pearlObsidian');
    assert.equal(bundle.page.sidebarFinish,'matte');
    assert.equal(Object.hasOwn(bundle.page,'sidebarPalette'),false);
    delete bundle.page.globalPaletteDark;
    bundle.page.sidebarPalette='sapphireMetal';
    bundle.page.sidebarFinish='sapphireSweep';
    await page.locator('#studio-import').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bundle))});
    await page.getByText('Configuração importada e aplicada.').waitFor();
    await page.reload();
    await page.locator('#report-status canvas').first().waitFor();
    assert.equal(await root.getAttribute('data-global-palette'),'sapphireMetal');
    assert.equal(await root.getAttribute('data-sidebar-finish'),'lateralSweep');
    await page.locator('#theme').click();
    assert.equal(await root.getAttribute('data-global-palette'),'pearlObsidian');
    await page.locator('#playground').click();
    await page.getByRole('button',{name:'Restaurar padrão'}).click();
    assert.equal(await root.getAttribute('data-global-palette'),'petroleumIce');
    assert.equal(await root.getAttribute('data-sidebar-finish'),'liquidGlass');
    await page.locator('#design-theme').selectOption('dark');
    assert.equal(await root.getAttribute('data-global-palette'),'corporateSapphire');
    await page.keyboard.press('Escape');
    for(const [key,name] of [['expenses','Despesas'],['clients','Clientes'],['people','Técnicos e viagens'],['explorer','Explorador']]){
      await page.getByRole('tab',{name,exact:true}).click();
      await page.locator('#content[data-page='+key+']').waitFor();
      assert.equal(await root.getAttribute('data-global-palette'),'corporateSapphire');
    }
    await page.setViewportSize({width:390,height:844});
    await page.locator('#playground').click();
    assert.equal(await chooser.getByRole('radio').count(),5);
    if(out)await chooser.screenshot({path:path.join(out,'mobile-seletor.png')});
    assert.deepEqual(errors,[]);
    console.log('10 paletas, 5 acabamentos, contraste AA, séries preservadas e importação/exportação validadas.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
