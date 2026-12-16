const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function run(){
  const url=process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/';
  const out=process.env.LAB_SCREENSHOTS;
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1920,height:1080},acceptDownloads:true});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
    const root=page.locator('html');
    const setShell=async frame=>{
      await page.evaluate(frame=>{
        const key='rv.analytics.01.design';
        localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)||'{}'),frame}));
      },frame);
      await page.reload();
      await page.locator('#report-status canvas').first().waitFor();
      await page.waitForFunction(f=>document.documentElement.dataset.shell===f,frame);
    };
    const shot=async name=>{if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,name+'.png')})}};
    const measurements=()=>page.evaluate(()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect();
      const side=box('.sidebar'),work=box('.workspace'),main=document.querySelector('#main-scroll');
      return {frame:document.documentElement.dataset.shell,theme:document.documentElement.dataset.theme,
        side,work,mainClient:main.clientHeight,mainScroll:main.scrollHeight,mainOverflow:getComputedStyle(main).overflowY,
        bodyOverflow:getComputedStyle(document.body).overflow,rootWidth:document.documentElement.scrollWidth,
        viewport:innerWidth,round:getComputedStyle(document.querySelector('.workspace')).borderRadius,
        headerInside:document.querySelector('.workspace').contains(document.querySelector('.topbar'))};
    });
    await page.goto(url);await page.locator('#report-status canvas').first().waitFor();
    assert.equal(await root.getAttribute('data-shell'),'petroleum');
    for(const [width,height,frame,theme,file] of [
      [1920,1080,'original','light','shell-original-light'],[1920,1080,'petroleum','light','shell-petroleum-light'],
      [1920,1080,'original','dark','shell-original-dark'],[1920,1080,'petroleum','dark','shell-petroleum-dark'],
      [1600,900,'petroleum','dark','shell-petroleum-1600-dark'],
      [1366,768,'petroleum','light','shell-petroleum-1366-light'],[1366,768,'petroleum','dark','shell-petroleum-1366-dark'],
    ]){
      await page.setViewportSize({width,height});
      if(await root.getAttribute('data-theme')!==theme)await page.locator('#theme').click();
      if(await root.getAttribute('data-shell')!==frame)await setShell(frame);
      await page.waitForFunction(()=>document.querySelector('#content').getAttribute('aria-busy')==='false');
      const m=await measurements();assert.equal(m.frame,frame);assert.equal(m.theme,theme);assert.equal(m.rootWidth,m.viewport);
      assert.equal(m.headerInside,true);
      if(frame==='petroleum'){
        assert.equal(m.mainOverflow,'auto');assert.equal(m.bodyOverflow,'hidden');assert.ok(m.round.includes('18px')||m.round.includes('18'));assert.ok(m.mainScroll>m.mainClient);
      }else assert.notEqual(m.mainOverflow,'auto');
      await shot(file);
    }
    await page.setViewportSize({width:390,height:844});
    if(await root.getAttribute('data-theme')!=='dark')await page.locator('#theme').click();
    await setShell('petroleum');
    let mobile=await measurements();assert.equal(mobile.rootWidth,390);assert.ok(mobile.side.width<=390&&mobile.work.width<=390);
    await shot('shell-petroleum-mobile-dark');
    await page.locator('#connected-navigation [data-action="nav:clients"]').click();
    assert.equal(await page.locator('#crumb').innerText(),'Clientes');
    assert.equal(await page.locator('#main-scroll').evaluate(el=>el.scrollTop),0);
    await page.locator('#connected-navigation [data-action="nav:overview"]').click();
    await page.setViewportSize({width:1600,height:900});await setShell('petroleum');
    await page.waitForFunction(()=>{const el=document.querySelector('#geo-chart'),c=echarts.getInstanceByDom(el);return c&&c.getWidth()===el.clientWidth});
    await page.locator('#main-scroll').evaluate(el=>el.scrollTop=0);
    await page.locator('#kpi-total').click();
    await page.waitForFunction(()=>document.querySelector('#main-scroll').scrollTop>20);
    await page.locator('#main-scroll').evaluate(el=>el.scrollTop=0);
    await page.locator('#more').click();
    const dialog=page.locator('#filter-dialog');await dialog.waitFor({state:'visible'});
    const bounds=await dialog.boundingBox();assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=1600&&bounds.y+bounds.height<=900);
    await page.keyboard.press('Escape');
    const tom=await page.locator('#filter-client').evaluate(el=>({parent:el.tomselect.dropdown.parentElement===document.body,dropdown:el.tomselect.dropdown}));
    assert.equal(tom.parent,true);
    await page.locator('#quick').selectOption('custom');
    await page.locator('#from').click();
    assert.equal(await page.locator('.flatpickr-calendar.open').evaluate(el=>el.parentElement===document.body),true);
    await page.keyboard.press('Escape');
    await page.locator('#open-studio').click();
    const download=page.waitForEvent('download');await page.locator('[data-studio="export"]').click();
    const bundle=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));
    assert.equal(bundle.page.frame,'petroleum');assert.equal(bundle.page.frameGap,10);assert.equal(bundle.page.contentRadius,18);
    bundle.page.frame='original';
    await page.locator('#studio-import').setInputFiles({name:'shell.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bundle))});
    await page.getByText('Configuração importada e aplicada.').waitFor();
    assert.equal(await root.getAttribute('data-shell'),'original');
    assert.deepEqual(errors,[]);
    console.log('Petroleum Shell Playwright OK: Original/Petroleum, temas, rolagem, navegação, popovers, persistência e exportação.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
