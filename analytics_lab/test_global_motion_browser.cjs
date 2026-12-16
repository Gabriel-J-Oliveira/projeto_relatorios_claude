const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

async function run(){
  const url=new URL(process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/');
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Use o Lab local.');
  const out=process.env.LAB_SCREENSHOTS;
  if(out)fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1440,height:980},
      ...(out?{recordVideo:{dir:out,size:{width:1152,height:784}}}:{})});
    if(out)await context.tracing.start({screenshots:true,snapshots:true});
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const view=key=>page.locator('#connected-navigation [data-action="nav:'+key+'"]');
    const settled=(key)=>page.waitForFunction(key=>{
      const content=document.querySelector('#content');
      return content.dataset.page===key&&content.getAttribute('aria-busy')==='false';
    },key);
    const root=page.locator('html'),panel=page.locator('#appearance-panel:popover-open');
    const appearance=(theme,palette,finish)=>page.waitForFunction(([theme,palette,finish])=>{
      const data=document.documentElement.dataset;
      return data.theme===theme&&data.globalPalette===palette&&data.sidebarFinish===finish&&!data.appearanceMotion;
    },[theme,palette,finish]);
    await page.goto(url.href);
    await settled('overview');
    const chartDelay=await page.locator('#report-status').evaluate(el=>echarts.getInstanceByDom(el).getOption().animationDelay);
    assert.ok(chartDelay>0,'Charts should enter with their hosting panel.');
    await page.locator('#theme').click();
    await root.evaluate(el=>{
      if(!document.startViewTransition)throw Error('Browser sem View Transition API.');
    });
    await page.waitForFunction(()=>document.documentElement.dataset.appearanceMotion==='theme');
    await appearance('dark','corporateSapphire','liquidGlass');
    await page.locator('#appearance').click();
    await panel.waitFor();
    assert.equal(await panel.getByRole('radio').count(),5);
    await panel.getByRole('radio',{name:'Corporate Steel'}).check();
    await appearance('dark','corporateSteel','liquidGlass');
    await panel.locator('#appearance-finish').selectOption('anodizedMetal');
    await appearance('dark','corporateSteel','anodizedMetal');
    await panel.getByRole('button',{name:'Claro'}).click();
    await appearance('light','petroleumIce','anodizedMetal');
    await panel.getByRole('radio',{name:'Titanium'}).check();
    await appearance('light','titanium','anodizedMetal');
    if(out)await page.screenshot({path:path.join(out,'aparencia-paleta-clara.png')});
    await page.keyboard.press('Escape');
    await panel.waitFor({state:'hidden'});
    assert.ok(await page.locator('#appearance').evaluate(node=>node===document.activeElement));
    await view('expenses').click();
    await settled('expenses');
    const flow=page.locator('.finance-flow-column');
    await flow.first().locator('.finance-flow-node').first().click();
    await page.waitForFunction(()=>!document.querySelector('.finance-flow-arrive'));
    assert.equal(await flow.count(),2);
    await page.locator('#finance-tree').evaluate(node=>{window.activeBranch=node.querySelector('.finance-flow-column:nth-of-type(2)')});
    await page.locator('#theme').click();
    await appearance('dark','corporateSteel','anodizedMetal');
    assert.ok(await page.locator('#finance-tree').evaluate(node=>node.contains(window.activeBranch)),'Appearance must not rebuild the investigation.');
    const themeButton=await page.locator('#theme').boundingBox();
    for(let i=0;i<3;i++)await page.mouse.click(themeButton.x+themeButton.width/2,themeButton.y+themeButton.height/2);
    await appearance('light','titanium','anodizedMetal');
    await view('clients').click();
    await settled('clients');
    const history=page.locator('#client-history-chart');
    await history.evaluate(node=>{window.historyChart=echarts.getInstanceByDom(node)});
    await page.locator('.client-event-summary').first().click();
    assert.ok(await history.evaluate(node=>echarts.getInstanceByDom(node)===window.historyChart));
    await page.locator('#quick').selectOption('30');
    await settled('clients');
    assert.ok(await history.evaluate(node=>echarts.getInstanceByDom(node)===window.historyChart));
    assert.equal(await history.evaluate(node=>echarts.getInstanceByDom(node).getOption().animationDelay),0);
    await page.evaluate(()=>{
      for(const key of ['expenses','overview','clients','explorer'])document.querySelector('#view-'+key+'-tab').click();
    });
    await settled('explorer');
    assert.equal(await page.locator('#connected-navigation [aria-selected=true]').innerText(),'Explorador');
    await page.locator('#more').click();
    await page.locator('#filter-dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:360,height:800});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('#appearance').click();
    await panel.waitFor();
    await panel.getByRole('button',{name:'Escuro'}).click();
    await appearance('dark','corporateSteel','anodizedMetal');
    assert.equal(await panel.evaluate(node=>getComputedStyle(node).animationName),'none');
    const bounds=await panel.boundingBox();
    assert.ok(bounds.x>=0&&bounds.x+bounds.width<=360,'Appearance popover must fit at 360px.');
    await page.reload();
    await settled('explorer');
    await appearance('dark','corporateSteel','anodizedMetal');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.evaluate(()=>{document.startViewTransition=undefined});
    await page.locator('#theme').click();
    await appearance('light','titanium','anodizedMetal');
    assert.deepEqual(errors,[]);
    const recording=page.video();
    if(out)await context.tracing.stop({path:path.join(out,'playwright-trace.zip')});
    await context.close();
    if(recording)await recording.saveAs(path.join(out,'transicoes-globais.webm'));
    console.log('Global Motion: quatro abas, aparência e persistência, cliques rápidos, filtros, investigação, mobile e reduced motion.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
