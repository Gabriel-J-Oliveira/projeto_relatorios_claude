const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function run(){
  const url=process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/';
  const out=process.env.LAB_SCREENSHOTS;
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:950}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
    await page.goto(url);await page.locator('#report-status canvas').first().waitFor();
    await page.evaluate(()=>{
      localStorage.setItem('rv.analytics.03.charts',JSON.stringify({version:1,preset:'recommended',families:{},charts:{}}));
      const key='rv.analytics.01.design',design=JSON.parse(localStorage.getItem(key)||'{}');
      Object.assign(design,{frame:'petroleum',navigation:'classic',theme:'dark',sidebarPalette:'corporateSapphire',sidebarFinish:'deepGradient'});
      localStorage.setItem(key,JSON.stringify(design));
    });
    await page.reload();await page.locator('#report-status canvas').first().waitFor();
    const root=page.locator('html');
    assert.equal(await root.getAttribute('data-sidebar-palette'),'corporateSapphire');
    assert.equal(await root.getAttribute('data-sidebar-finish'),'liquidGlass');
    assert.equal(await page.locator('#navigation .nav-btn.active').count(),1);
    if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,'sidebar-liquid-glass-dark.png')})}
    await page.locator('#theme').click();await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
    if(out)await page.screenshot({path:path.join(out,'sidebar-liquid-glass-light.png')});

    await page.locator('#playground').click();
    assert.equal(await page.locator('.sidebar-preview').count(),2);
    if(out)await page.locator('.sidebar-preview-grid').screenshot({path:path.join(out,'sidebar-studio-theme-comparison.png')});
    const paletteSelect=page.locator('#design-sidebarPalette'),finishSelect=page.locator('#design-sidebarFinish');
    assert.equal(await paletteSelect.locator('option').count(),5);
    assert.equal(await finishSelect.locator('option').count(),5);
    assert.equal(await page.locator('.sidebar-studio input[type=range]').count(),0);
    const sidebar=page.locator('.sidebar');
    const snapshot=()=>sidebar.evaluate(el=>{
      const style=getComputedStyle(el);
      const marker=getComputedStyle(el.querySelector('.sidebar-selection'),'::after');
      return {paint:getComputedStyle(el,'::before').backgroundImage,border:style.borderTopWidth,
        marker:[marker.width,marker.height,marker.right,marker.backgroundColor]};
    });
    const palettes=['corporateSapphire','corporateSteel','sapphireMetal','petroleumObsidian','deepAtlantic'];
    const finishes=['liquidGlass','anodizedMetal','lateralSweep','satin','matte'];
    for(const theme of ['dark','light']){
      await page.locator('#design-theme').selectOption(theme);
      const liquidPaints=new Set();
      for(const palette of palettes){
        await paletteSelect.selectOption(palette);
        assert.equal(await root.getAttribute('data-sidebar-finish'),await finishSelect.inputValue());
        const paints=new Set();
        let markerGeometry;
        for(const finish of finishes){
          await finishSelect.selectOption(finish);
          assert.equal(await root.getAttribute('data-sidebar-palette'),palette);
          assert.equal(await root.getAttribute('data-sidebar-finish'),finish);
          const {paint,border,marker}=await snapshot();
          assert.notEqual(paint,'none');
          assert.equal(border,'0px');
          markerGeometry??=marker;
          assert.deepEqual(marker,markerGeometry);
          paints.add(paint);
          if(finish==='liquidGlass')liquidPaints.add(paint);
          if(out&&(palette==='corporateSapphire'||theme==='dark'&&finish==='liquidGlass')){
            await page.locator('.sidebar-preview[data-theme='+theme+']').screenshot({path:path.join(out,theme+'-'+palette+'-'+finish+'.png')});
          }
        }
        assert.equal(paints.size,5);
      }
      assert.equal(liquidPaints.size,5);
    }
    await paletteSelect.selectOption('deepAtlantic');
    await finishSelect.selectOption('liquidGlass');
    assert.equal(await page.locator('#content').getAttribute('data-page'),'overview');
    assert.equal(await page.locator('#navigation .nav-btn.active').count(),1);
    assert.deepEqual(errors,[]);
    if(out)await page.screenshot({path:path.join(out,'sidebar-studio-controls.png')});
    await page.keyboard.press('Escape');
    await page.locator('#navigation [data-action="nav:overview"]').click();
    await page.locator('#content[data-page="overview"]').waitFor();
    await page.locator('#playground').click();
    await page.locator('[data-action="chart-studio"]').click();
    await page.locator('#chart-studio[open]').waitFor();
    const chartsBeforeSave=await page.evaluate(()=>localStorage.getItem('rv.analytics.03.charts'));
    await page.locator('[data-studio="family:trend"]').click();
    const trendStyleBeforeSave=await page.locator('[data-studio^="style:"][aria-pressed="true"]').getAttribute('data-studio');
    await page.locator('[data-studio="style:dots"]').click();
    await page.locator('[data-studio="save-confirm"]').click();
    await page.getByText('Alterações aplicadas salvas.').waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem('rv.analytics.03.charts')),chartsBeforeSave);
    await page.locator('#chart-studio').waitFor({state:'hidden'});
    await page.locator('#open-studio').click();
    await page.locator('#chart-studio[open]').waitFor();
    assert.equal(await page.locator('[data-studio^="style:"][aria-pressed="true"]').getAttribute('data-studio'),trendStyleBeforeSave);
    const download=page.waitForEvent('download');
    await page.locator('[data-studio="export"]').click();
    const file=await download,pathName=await file.path();
    const exported=JSON.parse(fs.readFileSync(pathName,'utf8'));
    assert.equal(exported.page.sidebarPalette,'deepAtlantic');
    assert.equal(exported.page.sidebarFinish,'liquidGlass');
    assert.equal(Object.hasOwn(exported.page,'sidebarCustomColor'),false);
    exported.page.sidebarPalette='petroleumObsidian';
    exported.page.sidebarFinish='deepGradient';
    await page.locator('#studio-import').setInputFiles({name:'sidebar.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(exported))});
    await page.getByText('Configuração importada e aplicada.').waitFor();
    assert.equal(await root.getAttribute('data-sidebar-palette'),'petroleumObsidian');
    assert.equal(await root.getAttribute('data-sidebar-finish'),'liquidGlass');
    await page.locator('#chart-studio [data-studio="close"]').click();
    await page.reload();await page.locator('#report-status canvas').first().waitFor();
    assert.equal(await root.getAttribute('data-sidebar-palette'),'petroleumObsidian');
    assert.equal(await root.getAttribute('data-sidebar-finish'),'liquidGlass');
    console.log('Sidebar Studio Playwright OK: 25 combinações em cada tema, marcador fixo, importação legada e persistência.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
