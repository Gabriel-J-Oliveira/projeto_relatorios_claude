const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

const base=new URL(process.env.RV_V2_TEST_URL||'http://127.0.0.1:8187/rv-v2/');
const homol=base.origin==='https://relatorios.control.local'&&base.pathname==='/rv-v2/';
assert((homol&&process.env.RV_V2_ALLOW_HOMOL_TEST_WRITES==='1')||['localhost','127.0.0.1','[::1]'].includes(base.hostname),
  'Use localhost or explicitly authorize the RV-v2 homol target.');
assert.equal(base.username,'');assert.equal(base.password,'');
const output=path.resolve(process.env.RV_V2_E2E_ARTIFACTS||'artifacts/playwright/qa-01');
fs.mkdirSync(output,{recursive:true});
const results=[];
let browser;
let manualAuthFailure;

const html=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const safeUrl=value=>{try{const u=new URL(value);return u.origin+u.pathname}catch{return String(value)}};
async function addCookie(context){
  if(!process.env.RV_V2_TEST_SESSION)return false;
  assert(homol,'Session injection is restricted to the authorized RV-v2 homol target.');
  await context.addCookies([{name:'rv_v2_session',value:process.env.RV_V2_TEST_SESSION,domain:base.hostname,
    path:'/rv-v2/',secure:true,httpOnly:true,sameSite:'Lax'}]);
  return true;
}
async function authenticate(page,target='overview'){
  const injected=await addCookie(page.context());
  if(injected){await page.goto(new URL(`analytics-lab/#${target}`,base).href);return;}
  if(process.env.RV_V2_E2E_MANUAL_AUTH==='1'){
    assert(homol,'Manual authentication is restricted to the authorized RV-v2 homol target.');
    if(manualAuthFailure)throw new Error('A autenticação manual inicial falhou; os demais casos protegidos foram encerrados sem repetir o login.');
    const loginUrl=new URL('login/',base);
    loginUrl.searchParams.set('next',`/rv-v2/analytics-lab/#${target}`);
    await page.goto(loginUrl.href);
    console.log('Aguardando autenticação manual no navegador de homologação. Nenhuma credencial será lida pelo runner.');
    try {
      await page.waitForURL(url=>url.pathname.includes('/rv-v2/analytics-lab/'),{
        waitUntil:'domcontentloaded',timeout:300000,
      });
    } catch(error) {
      manualAuthFailure=error;
      throw error;
    }
    const session=(await page.context().cookies(new URL('analytics-lab/',base).href))
      .find(cookie=>cookie.name==='rv_v2_session');
    if(!session?.value){
      manualAuthFailure=new Error('Cookie de sessão rv-v2 não encontrado no escopo /rv-v2/.');
      throw manualAuthFailure;
    }
    process.env.RV_V2_TEST_SESSION=session.value;
    return;
  }
  const username=process.env.RV_V2_TEST_USERNAME,password=process.env.RV_V2_TEST_PASSWORD;
  assert(username&&password,'Provide an authorized session or credentials through environment variables.');
  await page.goto(new URL('login/',base).href);
  await page.getByLabel(/Usu.rio/).fill(username);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button',{name:'Acessar sistema'}).click();
  await page.waitForURL('**/#overview');
}
async function measure(page){
  return page.evaluate(()=>{
    const n=performance.getEntriesByType('navigation')[0];
    return {domContentLoadedMs:Math.round(n?.domContentLoadedEventEnd||0),loadEventMs:Math.round(n?.loadEventEnd||0),
      transferBytes:n?.transferSize||0,lcp:window.__qaLcp||null};
  });
}
async function runCase(group,name,callback){
  const selected=(process.env.RV_V2_E2E_ONLY||'').split(',').map(value=>value.trim()).filter(Boolean);
  if(selected.length&&!selected.includes(name))return;
  const record={group,name,status:'pass',started:new Date().toISOString(),errors:[],failedRequests:[],httpFailures:[],metrics:{}};
  const context=await browser.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:homol});
  const page=await context.newPage();
  await page.addInitScript(()=>{window.__qaLcp=null;new PerformanceObserver(list=>{for(const entry of list.getEntries())window.__qaLcp=Math.round(entry.startTime)}).observe({type:'largest-contentful-paint',buffered:true});});
  await context.tracing.start({screenshots:true,snapshots:true,sources:false});
  page.on('pageerror',error=>record.errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')record.errors.push({text:message.text(),url:message.location().url?safeUrl(message.location().url):''});});
  page.on('requestfailed',request=>record.failedRequests.push({url:safeUrl(request.url()),reason:request.failure()?.errorText||'failed'}));
  page.on('response',response=>{if(response.status()>=400)record.httpFailures.push({url:safeUrl(response.url()),status:response.status()});});
  try{
    await callback(page,record);
    record.metrics=await measure(page);
    assert.deepEqual(record.errors,[],'Browser console/page errors were reported.');
    assert.deepEqual(record.failedRequests,[],'Browser requests failed.');
    assert.deepEqual(record.httpFailures,[],'Browser received unsuccessful HTTP responses.');
  }catch(error){
    record.status='fail';record.error=error.stack||String(error);
    try{record.resourceFailures=await page.evaluate(()=>performance.getEntriesByType('resource')
      .filter(entry=>entry.responseStatus>=400).map(entry=>({url:new URL(entry.name).origin+new URL(entry.name).pathname,status:entry.responseStatus})));}catch{}
    const stem=`${String(results.length+1).padStart(2,'0')}-${name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`;
    try{await page.screenshot({path:path.join(output,stem+'.png'),fullPage:true});record.screenshot=stem+'.png';}catch{}
    try{await context.tracing.stop({path:path.join(output,stem+'.zip')});record.trace=stem+'.zip';}catch{}
  }finally{
    record.finished=new Date().toISOString();
    if(record.status==='pass')try{await context.tracing.stop();}catch{}
    await context.close().catch(()=>{});results.push(record);
  }
}
function writeReport(){
  const groups=new Map();for(const item of results){if(!groups.has(item.group))groups.set(item.group,[]);groups.get(item.group).push(item);}
  const passed=results.filter(item=>item.status==='pass').length,failed=results.length-passed;
  const cards=[...groups].map(([group,items])=>`<section><h2>${html(group)}</h2>${items.map(item=>`<article class="${item.status}"><h3>${item.status==='pass'?'✓':'✕'} ${html(item.name)}</h3><p>${html(JSON.stringify(item.metrics))}</p>${item.errors.length?`<pre>${html(JSON.stringify(item.errors,null,2))}</pre>`:''}${item.resourceFailures?.length?`<pre>Recursos HTTP: ${html(JSON.stringify(item.resourceFailures))}</pre>`:''}${item.failedRequests.length?`<pre>Falhas de rede: ${html(JSON.stringify(item.failedRequests))}</pre>`:''}${item.httpFailures.length?`<pre>HTTP: ${html(JSON.stringify(item.httpFailures))}</pre>`:''}${item.error?`<details open><summary>Resultado esperado versus obtido</summary><pre>${html(item.error)}</pre></details>`:''}${item.screenshot?`<p><a href="${html(item.screenshot)}">Screenshot</a> · <a href="${html(item.trace)}">Trace</a></p>`:''}</article>`).join('')}</section>`).join('');
  const document=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>RV-v2 · QA-01</title><style>body{font:15px system-ui;max-width:1050px;margin:2rem auto;padding:0 1rem;background:#f5f7fa;color:#182430}h1{margin-bottom:.25rem}.summary{color:#536575}section{margin:2rem 0}article{background:white;border:1px solid #dbe2e9;border-left:5px solid #22865a;border-radius:8px;padding:1rem;margin:.7rem 0}.fail{border-left-color:#c43f43}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f7fa;padding:.7rem;border-radius:6px}a{color:#145a91}</style><h1>Homologação automatizada RV-v2</h1><p class="summary">${html(new Date().toISOString())} · ${passed} aprovados · ${failed} falhos · ${html(base.origin+base.pathname)}</p>${cards}</html>`;
  fs.writeFileSync(path.join(output,'index.html'),document);
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));
}
async function main(){
  browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:process.env.RV_V2_E2E_HEADED!=='1'});
  await runCase('Autenticação e navegação','Acesso autorizado e shell',async(page)=>{
    await authenticate(page);
    await page.locator('#navigation').waitFor();
    assert((await page.locator('#dataset').innerText()).trim().length>0,'Authenticated user label is missing.');
    assert.equal(new URL(page.url()).hash,'#overview');
  });
  await runCase('Dashboard e performance','Inicialização e indicadores financeiros',async(page)=>{
    await authenticate(page);
    await page.locator('#content[aria-busy="false"]').waitFor({timeout:30000});
    await page.getByText(/lançamentos na seleção/).waitFor();
    assert((await page.locator('#kpis').innerText()).trim().length>0);
  });
  await runCase('Carregamento sob demanda','Rotas internas não iniciam datasets do Dashboard',async(page,record)=>{
    const requested=[];
    page.on('request',request=>{if(request.url().includes('/api/dashboard/')&&request.url().includes('detail='))requested.push(safeUrl(request.url()));});
    await authenticate(page,'reports');
    await page.locator('#reports-workspace').waitFor();
    assert.deepEqual(requested,[],'Dashboard datasets were fetched before the user opened Dashboard.');
    await page.locator('#navigation [data-action="workspace:dashboard"]').click();
    await page.locator('#content[aria-busy="false"]').waitFor({timeout:30000});
    record.metrics.dashboardRequests=requested.length;
    assert.equal(requested.length,2,'Expected one operational and one financial dashboard request.');
  });
  await runCase('Solicitações corporativas','Seis modalidades disponíveis na criação',async(page)=>{
    await authenticate(page);
    await page.goto(new URL('analytics-lab/#reports',base).href);
    await page.locator('#reports-workspace').waitFor();
    await page.getByRole('button',{name:'Novo relatório'}).click();
    await page.locator('#draft-dialog[open]').waitFor();
    await page.locator('[data-action="create-menu-submenu"]').click();
    for(const action of ['food','hotel','parking','uber','km'])
      await page.locator(`[data-action="create-flow:casual-${action}"]:visible`).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-action="create-flow:partners"]:visible').waitFor();
  });
  await runCase('Administração e permissões','Telas protegidas disponíveis no bootstrap',async(page)=>{
    await authenticate(page);
    for(const route of ['maintenance','access','users']){
      await page.goto(new URL('analytics-lab/#'+route,base).href);
      await page.locator('#main-scroll').waitFor();
      assert.equal(new URL(page.url()).hash,'#'+route);
    }
  });
  if(process.env.RV_V2_RUN_BUSINESS_E2E!=='0'){
    await runCase('Relatórios, conferência e documentos','Fluxos financeiros de teste marcados',async()=>{
      assert(process.env.RV_V2_TEST_SESSION,'A suíte de escrita exige sessão homologada ou autenticação manual inicial.');
      const child=spawnSync(process.execPath,[path.join(__dirname,'test_integrated_review_browser.cjs')],{
        cwd:path.resolve(__dirname,'..'),encoding:'utf8',timeout:600000,
        env:{...process.env,RV_V2_ALLOW_HOMOL_TEST_WRITES:'1'},
      });
      if(child.error)throw child.error;
      if(child.status!==0)throw new Error(`Fluxos integrados Playwright falharam (exit ${child.status}). ${String(child.stderr||'').slice(-1800)}`);
    });
  }
  await browser.close();browser=null;writeReport();
  const failures=results.filter(result=>result.status==='fail');
  console.log(`QA-01: ${results.length-failures.length}/${results.length} cenários aprovados. Relatório: ${path.join(output,'index.html')}`);
  if(failures.length)process.exitCode=1;
}
main().catch(async error=>{if(browser)await browser.close().catch(()=>{});writeReport();console.error(error);process.exitCode=1;});
