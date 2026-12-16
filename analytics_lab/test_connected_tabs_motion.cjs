const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function run(){
  const url=process.env.LAB_TEST_URL||'http://127.0.0.1:8179/analytics-lab/';
  const out=process.env.LAB_SCREENSHOTS||path.resolve('artifacts/connected-tabs');
  const browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:true});
  const recording=process.env.LAB_RECORD==='1';
  const context=await browser.newContext({viewport:{width:1600,height:1000},...(recording?{recordVideo:{dir:out,size:{width:1600,height:1000}}}:{})});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
  try{
    fs.mkdirSync(out,{recursive:true});
    await page.goto(url);
    await page.evaluate(()=>{
      const key='rv.analytics.01.design',prefs=JSON.parse(localStorage.getItem(key)||'{}');
      Object.assign(prefs,{theme:'light',navigation:'connected',tabSpeed:570});
      localStorage.setItem(key,JSON.stringify(prefs));
    });
    await page.reload();
    await page.locator('#report-status canvas').first().waitFor();
    const nav=page.locator('#connected-navigation'),tabs=nav.locator('.connected-tab'),surface=page.locator('#connected-surface path');
    const assertSurface=async()=>{
      assert.equal(await surface.count(),1);
      const geometry=await surface.evaluate(path=>{
        const svg=path.ownerSVGElement,root=svg.nextElementSibling,active=root.querySelector('[aria-selected=true]');
        const n=path.getAttribute('d').match(/-?[\d.]+/g).map(Number);
        const left=active.getBoundingClientRect().left-root.getBoundingClientRect().left+root.scrollLeft;
        return {n,left,right:left+active.getBoundingClientRect().width,scrollX:svg.viewBox.baseVal.x,
          scrollLeft:root.scrollLeft,fill:getComputedStyle(path).fill,background:getComputedStyle(root.closest('.connected-header')).backgroundColor};
      });
      const {n,left,right}=geometry;
      assert(Math.abs(n[7]-left-5)<1&&Math.abs(n[9]-right+5)<1,'Crown aligns to active tab');
      assert(n[2]<n[3]&&n[3]<n[5]&&n[5]<n[7]&&n[9]<n[10]&&n[10]<n[12]&&n[12]<n[14],'Both shoulders increase monotonically');
      assert(n[1]===n[4]&&n[1]===n[13]&&n[1]===n[15]&&n[6]===n[8]&&n[8]===n[11],'Both joins use horizontal tangents');
      assert.equal(geometry.scrollX,geometry.scrollLeft);
      assert.equal(geometry.fill,geometry.background);
    };
    assert.equal(await tabs.count(),4);
    assert.equal(await page.locator('#connected-navigation [aria-selected=true]').count(),1);
    assert.equal(await page.locator('#connected-navigation').evaluate(el=>getComputedStyle(el).getPropertyValue('--tab-speed').trim()),'570ms');
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    await page.waitForTimeout(750);

    const start=await tabs.nth(0).boundingBox();
    const frames=await page.evaluate(async()=>{
      const root=document.querySelector('#connected-navigation'),tabs=[...root.querySelectorAll('.connected-tab')],surface=document.querySelector('#connected-surface path');
      const rows=[];let began=performance.now();
      tabs[1].click();
      await new Promise(resolve=>{
        const capture=now=>{
          const active=tabs.find(tab=>tab.getAttribute('aria-selected')==='true'),a=active.getBoundingClientRect();
          rows.push({t:now-began,activeWidth:a.width,d:surface.getAttribute('d'),overlap:tabs.slice(1).some((tab,index)=>tabs[index].getBoundingClientRect().right>tab.getBoundingClientRect().left+.5)});
          if(now-began<710)requestAnimationFrame(capture);else resolve();
        };
        requestAnimationFrame(capture);
      });
      return rows;
    });
    assert(frames.length>5,`Captured animation frames (${frames.length})`);
    const paths=new Set(frames.map(frame=>frame.d)).size;
    assert(paths>3,`SVG path morphs across multiple frames (${paths} distinct shapes, ${frames.length} samples)`);
    assert(frames.some(frame=>frame.t>40&&frame.t<530&&Math.abs(frame.activeWidth-start.width)>1),'Tab width interpolates during the transition');
    assert(frames.every(frame=>!frame.overlap),'Tab labels do not overlap while reflowing');
    await page.waitForTimeout(100);
    await assertSurface();
    await page.screenshot({path:path.join(out,'connected-tabs-light.png')});

    for(const key of ['expenses','explorer','clients','overview']){
      await page.locator(`#connected-navigation [data-action="nav:${key}"]`).click();
      await page.waitForTimeout(75);
    }
    await page.waitForTimeout(650);
    assert.equal(await page.locator('#connected-navigation [aria-selected=true]').getAttribute('data-action'),'nav:overview');
    await assertSurface();

    await page.locator('#theme').click();
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
    await page.locator('#connected-navigation [data-action="nav:clients"]').click();
    await page.waitForTimeout(650);
    await page.screenshot({path:path.join(out,'connected-tabs-dark.png')});

    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('#connected-navigation [data-action="nav:expenses"]').click();
    await page.waitForFunction(()=>document.querySelector('#content').dataset.page==='expenses');
    assert.equal(await page.locator('#connected-navigation').evaluate(el=>getComputedStyle(el.querySelector('.connected-tab')).transitionDuration),'0s');
    await page.waitForTimeout(80);
    await assertSurface();

    await page.setViewportSize({width:390,height:844});
    await tabs.nth(3).click();
    await page.waitForTimeout(100);
    await assertSurface();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    assert.deepEqual(errors,[]);
    console.log(`Connected Tabs motion OK: ${frames.length} frames, ${paths} distinct shapes, 570ms, quick retargeting, light/dark, reduced motion, mobile.${recording?' Video: '+await page.video().path():''}`);
  }finally{
    await context.close();
    await browser.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1});
