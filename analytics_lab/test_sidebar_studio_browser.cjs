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
      const key='rv.analytics.01.design',design=JSON.parse(localStorage.getItem(key)||'{}');
      Object.assign(design,{frame:'petroleum',navigation:'classic',theme:'dark',sidebarPalette:'corporateSapphire',sidebarFinish:'liquidGlass'});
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
    await page.locator('#design-sidebarPalette').selectOption('deepAtlantic');
    assert.equal(await root.getAttribute('data-sidebar-palette'),'deepAtlantic');
    await page.locator('#design-sidebarFinish').selectOption('frostedGlass');
    assert.equal(await root.getAttribute('data-sidebar-finish'),'frostedGlass');
    await page.locator('#design-sidebarFinish').selectOption('deepGradient');
    await page.locator('#design-sidebarFinish').selectOption('original');
    await page.locator('#design-sidebarFinish').selectOption('liquidGlass');
    await page.locator('#design-theme').selectOption('dark');
    for(const [finish,name] of [['original','sidebar-original-dark'],['deepGradient','sidebar-deep-gradient-dark'],['frostedGlass','sidebar-frosted-glass-dark'],['liquidGlass','sidebar-liquid-glass-dark'],['sapphireSweep','sidebar-sapphire-sweep-dark']]){
      await page.locator('#design-sidebarFinish').selectOption(finish);
      if(out)await page.locator('.sidebar').screenshot({path:path.join(out,name+'.png')});
    }
    const sweep=page.locator('.sidebar');
    assert.match(await sweep.evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient\(90deg/);
    await page.locator('#design-sidebarSweepDarkStart').fill('#001A40');
    await page.locator('#design-sidebarSweepDarkEnd').fill('#003780');
    await page.locator('#design-sidebarSweepDarkExtent').fill('0.32');
    await page.locator('#design-sidebarSweepDarkIntensity').fill('0.92');
    await page.locator('#design-sidebarSweepDarkSoftness').fill('0.3');
    await page.locator('#design-sidebarSweepDarkDirection').fill('90');
    await page.locator('#design-theme').selectOption('light');
    await page.locator('#design-sidebarFinish').selectOption('sapphireSweep');
    assert.match(await sweep.evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient\(90deg/);
    if(out)await sweep.screenshot({path:path.join(out,'sidebar-sapphire-sweep-light.png')});
    await page.locator('#design-sidebarCustomColor').fill('#3571AA');
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--sidebar-custom-color').trim()),'#3571AA');
    await page.locator('#design-sidebarGlow').fill('0.9');
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--sidebar-glow').trim()),'90%');
    await page.locator('#design-sidebarMarker').uncheck();
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--sidebar-marker-display').trim()),'none');
    await page.locator('#design-sidebarMarker').check();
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
    await page.locator('[data-action="chart-studio"]').click();
    await page.locator('#chart-studio[open]').waitFor();
    assert.equal(await page.locator('[data-studio^="style:"][aria-pressed="true"]').getAttribute('data-studio'),trendStyleBeforeSave);
    const download=page.waitForEvent('download');
    await page.locator('[data-studio="export"]').click();
    const file=await download,pathName=await file.path();
    const exported=JSON.parse(fs.readFileSync(pathName,'utf8'));
    assert.equal(exported.page.sidebarPalette,'deepAtlantic');
    assert.equal(exported.page.sidebarFinish,'liquidGlass');
    assert.equal(exported.page.sidebarCustomColor,'#3571AA');
    exported.page.sidebarPalette='petroleumObsidian';
    exported.page.sidebarFinish='deepGradient';
    await page.locator('#studio-import').setInputFiles({name:'sidebar.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(exported))});
    await page.getByText('Configuração importada e aplicada.').waitFor();
    assert.equal(await root.getAttribute('data-sidebar-palette'),'petroleumObsidian');
    assert.equal(await root.getAttribute('data-sidebar-finish'),'deepGradient');
    await page.locator('#chart-studio [data-studio="close"]').click();
    await page.reload();await page.locator('#report-status canvas').first().waitFor();
    assert.equal(await root.getAttribute('data-sidebar-palette'),'petroleumObsidian');
    assert.equal(await root.getAttribute('data-sidebar-finish'),'deepGradient');
    console.log('Sidebar Studio Playwright OK: Sapphire Sweep claro/escuro, controles ao vivo, exportação/importação e salvamento sem aplicar previews pendentes.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
