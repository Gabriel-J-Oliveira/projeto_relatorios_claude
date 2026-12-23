const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function run(){
  const url=process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/';
  const out=process.env.LAB_SCREENSHOTS||path.resolve('artifacts/final-motion');
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:900},...(process.env.LAB_RECORD==='1'?{recordVideo:{dir:out,size:{width:1440,height:900}}}:{})});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.goto(url);
    await page.locator('#report-status canvas').first().waitFor();
    await page.evaluate(()=>{
      const key='rv.analytics.01.design',prefs=JSON.parse(localStorage.getItem(key)||'{}');
      Object.assign(prefs,{theme:'light',navigation:'connected',motion:1,tabSpeed:570});
      localStorage.setItem(key,JSON.stringify(prefs));
    });
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#content').getAttribute('aria-busy')==='false');
    await page.waitForTimeout(900);

    const navClick=page.locator('#connected-navigation [data-action="nav:expenses"]');
    // Start the observer before the click so it samples the live stagger, not only the settled page.
    await page.evaluate(()=>{
      const content=document.querySelector('#content'),selector='.panel, .finance-opening, .finance-reconciliation, .finance-investigation, .client-wallet, .client-profile-shell > :not(footer)';
      const start=performance.now();let startedAt=0,nodes=[],count=0,lastFinish=0,samples=0,seen=false;
      const visible=node=>{const r=node.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight+64};
      const tick=now=>{
        if(content.dataset.page==='expenses'&&content.getAttribute('aria-busy')==='false'&&!nodes.length){
          const candidates=[...content.querySelectorAll(selector)],blocks=candidates.filter(node=>!candidates.some(parent=>parent!==node&&parent.contains(node))&&visible(node));
          nodes=[...document.querySelectorAll('#kpis:not([hidden]) .kpi')].filter(visible).concat(blocks).sort((a,b)=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);count=nodes.length;
        }
        if(nodes.length){
          samples++;const done=nodes.every(node=>node.style.opacity===''&&node.style.transform==='');
          if(!done)seen=true;
          if(!done&&!startedAt)startedAt=now;
          if(done&&startedAt)lastFinish=now-startedAt;
          if(done&&startedAt&&seen){window.__navMotionResult={elapsed:lastFinish,count,samples};return}
        }
        if(now-start>1600){window.__navMotionResult={elapsed:lastFinish,count,samples};return}
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await navClick.click();
    await page.waitForFunction(()=>window.__navMotionResult);
    const navResult=await page.evaluate(()=>window.__navMotionResult);
    assert(navResult.count>=3,'Expected the three visible finance sections to enter in sequence');
    assert(navResult.elapsed>100&&(process.env.LAB_RECORD==='1'||navResult.elapsed<=750),`Navigation reveal completes within 750ms (${navResult.elapsed}ms)`);
    await page.waitForTimeout(80);
    assert.equal(await page.locator('#content').getAttribute('aria-busy'),'false');
    await page.screenshot({path:path.join(out,'organic-tabs-and-revealed-finance.png')});

    await page.evaluate(()=>{
      const content=document.querySelector('#content'),selector='.panel, .finance-opening, .finance-reconciliation, .finance-investigation, .client-wallet, .client-profile-shell > :not(footer)';
      const start=performance.now();let began=0,last=0,samples=0,nodes=[],circleEnd=0,revealStart=0,seen=false;
      document.addEventListener('animationend',event=>{if(event.animationName==='lab-appearance-reveal'&&event.pseudoElement==='::view-transition-new(root)')circleEnd=performance.now()-began},{once:true});
      const tick=now=>{
        samples++;
        if(document.documentElement.dataset.appearanceMotion&&!began)began=now;
        if(began&&!document.documentElement.dataset.appearanceMotion&&!nodes.length){
          const visible=node=>{const r=node.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight+64};
          const candidates=[...content.querySelectorAll(selector)],blocks=candidates.filter(node=>!candidates.some(parent=>parent!==node&&parent.contains(node))&&visible(node));
          nodes=[...document.querySelectorAll('#kpis:not([hidden]) .kpi')].filter(visible).concat(blocks);
        }
        if(began&&nodes.length){
          if(nodes.some(node=>node.style.opacity!==''||node.style.transform!=='')){seen=true;revealStart ||= now-began}
          if(seen&&nodes.every(node=>node.style.opacity===''&&node.style.transform==='')){last=now-began;window.__appearanceMotionResult={elapsed:last,circleEnd,revealStart,samples};return}
        }
        if(now-start>1600){window.__appearanceMotionResult={elapsed:last,circleEnd,revealStart,samples};return}
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.locator('#theme').click();
    await page.waitForFunction(()=>window.__appearanceMotionResult);
    const appearanceResult=await page.evaluate(()=>window.__appearanceMotionResult);
    assert(appearanceResult.circleEnd>100&&appearanceResult.circleEnd<=1500,
      `Theme reveal emits a completion event within 1.5s (${JSON.stringify(appearanceResult)})`);
    await page.waitForTimeout(80);

    const navTabs=page.locator('#connected-navigation .connected-tab');
    for(const key of ['clients','explorer','overview']){
      await page.locator(`#connected-navigation [data-action="nav:${key}"]`).click();
      await page.waitForFunction(key=>document.querySelector('#content').dataset.page===key&&document.querySelector('#content').getAttribute('aria-busy')==='false',key);
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('#connected-navigation [data-action="nav:expenses"]').click();
    await page.waitForFunction(()=>document.querySelector('#content').dataset.page==='expenses'&&document.querySelector('#content').getAttribute('aria-busy')==='false');
    assert.equal(await page.locator('#connected-navigation').evaluate(node=>getComputedStyle(node.querySelector('.connected-tab')).transitionDuration),'0s');
    assert.equal(await navTabs.count(),4);
    assert.deepEqual(errors,[]);
    await context.close();
    if(process.env.LAB_RECORD==='1'){
      const recording=page.video();
      await recording.saveAs(path.join(out,'connected-tabs-and-content-reveal.webm'));
    }
    console.log(`Final Motion OK: navegação ${Math.round(navResult.elapsed)}ms, tema + cascata ${Math.round(appearanceResult.elapsed)}ms, ${navResult.count} unidades, reduced motion${process.env.LAB_RECORD==='1'?`. Gravação: ${path.join(out,'connected-tabs-and-content-reveal.webm')}`:''}`);
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
