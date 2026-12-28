const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync,spawnSync}=require('node:child_process');

const base=new URL(process.env.RV_V2_TEST_URL||'http://127.0.0.1:8187/rv-v2/');
const homol=base.origin==='https://relatorios.control.local'&&base.pathname==='/rv-v2/';
assert((homol&&process.env.RV_V2_ALLOW_HOMOL_TEST_WRITES==='1')||['localhost','127.0.0.1','[::1]'].includes(base.hostname),
  'Use localhost or explicitly authorize the RV-v2 homol target.');
assert.equal(base.username,'');assert.equal(base.password,'');
const output=path.resolve(process.env.RV_V2_E2E_ARTIFACTS||'artifacts/playwright/qa-01');
fs.mkdirSync(output,{recursive:true});
const authDirectory=path.join(os.homedir(),'.codex','secure','rv-v2-qa');
const authStatePath=path.join(authDirectory,'storage-state.json');
const results=[];
let priorResults=[];
try{priorResults=JSON.parse(fs.readFileSync(path.join(output,'results.json'),'utf8'));if(!Array.isArray(priorResults))priorResults=[];}catch{}
let browser;
let authenticatedStatePath;

const html=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const safeUrl=value=>{try{const u=new URL(value);return u.origin+u.pathname}catch{return String(value)}};
function protectAuthDirectory(){
  fs.mkdirSync(authDirectory,{recursive:true});
  if(process.platform==='win32'){
    const identity=execFileSync('whoami',{encoding:'utf8'}).trim();
    execFileSync('icacls',[authDirectory,'/inheritance:r','/grant:r',`${identity}:(OI)(CI)F`],{stdio:'ignore'});
  }else fs.chmodSync(authDirectory,0o700);
}
async function assertAuthenticated(page){
  await page.locator('#navigation').waitFor({timeout:15000});
  assert(!new URL(page.url()).pathname.includes('/login/'),'Storage state redirected to login.');
  assert((await page.locator('#dataset').innerText()).trim(),'Authenticated user label is missing.');
}
async function setChildSession(context){
  const session=(await context.cookies(new URL('analytics-lab/',base).href))
    .find(cookie=>cookie.name==='rv_v2_session');
  assert(session?.value,'Authenticated browser state has no RV-v2 session cookie.');
  process.env.RV_V2_TEST_SESSION=session.value;
}
async function prepareAuthenticatedState(){
  assert(homol,'Authenticated state is restricted to the authorized RV-v2 homol target.');
  protectAuthDirectory();
  if(fs.existsSync(authStatePath)){
    const context=await browser.newContext({storageState:authStatePath,ignoreHTTPSErrors:homol});
    let page,valid=false,invalidSession=false;
    try{
      page=await context.newPage();
      await page.goto(new URL('analytics-lab/#overview',base).href);
      await assertAuthenticated(page);
      authenticatedStatePath=authStatePath;
      await setChildSession(context);
      await context.storageState({path:authStatePath});
      fs.chmodSync(authStatePath,0o600);
      valid=true;
    }catch(error){
      invalidSession=Boolean(page&&new URL(page.url()).pathname.includes('/login/'));
      if(!invalidSession)throw error;
    }finally{await context.close().catch(()=>{});}
    if(valid)return;
    if(invalidSession)fs.rmSync(authStatePath,{force:true});
  }
  assert.equal(process.env.RV_V2_E2E_MANUAL_AUTH,'1',
    `No valid local storageState at ${authStatePath}; enable one manual login to establish it.`);
  const context=await browser.newContext({ignoreHTTPSErrors:homol});
  try{
    const page=await context.newPage();
    const loginUrl=new URL('login/',base);
    loginUrl.searchParams.set('next','/rv-v2/analytics-lab/#overview');
    await page.goto(loginUrl.href);
    console.log('Storage state ausente ou expirado; conclua o login autorizado nesta janela Playwright.');
    await page.waitForURL(url=>url.pathname.includes('/rv-v2/analytics-lab/'),{
      waitUntil:'domcontentloaded',timeout:300000,
    });
    await assertAuthenticated(page);
    await context.storageState({path:authStatePath});
    fs.chmodSync(authStatePath,0o600);
    authenticatedStatePath=authStatePath;
    await setChildSession(context);
  }finally{await context.close();}
  const verify=await browser.newContext({storageState:authStatePath,ignoreHTTPSErrors:homol});
  try{
    const page=await verify.newPage();
    await page.goto(new URL('analytics-lab/#overview',base).href);
    await assertAuthenticated(page);
  }finally{await verify.close();}
}
async function authenticate(page,target='overview'){
  await page.goto(new URL(`analytics-lab/#${target}`,base).href);
  await assertAuthenticated(page);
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
  const context=await browser.newContext({storageState:authenticatedStatePath,viewport:{width:1440,height:900},ignoreHTTPSErrors:homol});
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
    try{await context.storageState({path:authStatePath});fs.chmodSync(authStatePath,0o600);}catch{}
    await context.close().catch(()=>{});results.push(record);
  }
}
function consolidatedResults(){
  const merged=new Map(priorResults.map(item=>[item.name,item]));
  for(const item of results)merged.set(item.name,item);
  return [...merged.values()];
}
function writeReport(){
  const reportResults=consolidatedResults(),groups=new Map();for(const item of reportResults){if(!groups.has(item.group))groups.set(item.group,[]);groups.get(item.group).push(item);}
  const passed=reportResults.filter(item=>item.status==='pass').length,failed=reportResults.length-passed;
  const evidence=fs.readdirSync(output).filter(file=>/\.(png|zip)$/i.test(file)).sort();
  const evidenceMarkup=evidence.length?`<section><h2>Evidências de execução</h2><p>Capturas e traces vinculados aos cenários. Arquivos de rodadas anteriores são evidência diagnóstica e não alteram o resultado consolidado atual.</p><div class="evidence">${evidence.map(file=>file.toLowerCase().endsWith('.png')?`<a href="${html(file)}"><img src="${html(file)}" alt="Captura ${html(file)}"><span>${html(file)}</span></a>`:`<a class="trace-link" href="${html(file)}" download>${html(file)} · trace Playwright</a>`).join('')}</div></section>`:'';
  const cards=[...groups].map(([group,items])=>`<section><h2>${html(group)}</h2>${items.map(item=>`<article class="${item.status}"><h3>${item.status==='pass'?'✓':'✕'} ${html(item.name)}</h3><p>${html(JSON.stringify(item.metrics))}</p>${item.errors.length?`<pre>${html(JSON.stringify(item.errors,null,2))}</pre>`:''}${item.resourceFailures?.length?`<pre>Recursos HTTP: ${html(JSON.stringify(item.resourceFailures))}</pre>`:''}${item.failedRequests.length?`<pre>Falhas de rede: ${html(JSON.stringify(item.failedRequests))}</pre>`:''}${item.httpFailures.length?`<pre>HTTP: ${html(JSON.stringify(item.httpFailures))}</pre>`:''}${item.error?`<details open><summary>Resultado esperado versus obtido</summary><pre>${html(item.error)}</pre></details>`:''}${item.screenshot?`<p><a href="${html(item.screenshot)}">Screenshot</a> · <a href="${html(item.trace)}">Trace</a></p>`:''}</article>`).join('')}</section>`).join('');
  const document=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RV-v2 · QA-02</title><style>body{font:15px system-ui;max-width:1050px;margin:2rem auto;padding:0 1rem;background:#f5f7fa;color:#182430}h1{margin-bottom:.25rem}.summary{color:#536575}section{margin:2rem 0}article{background:white;border:1px solid #dbe2e9;border-left:5px solid #22865a;border-radius:8px;padding:1rem;margin:.7rem 0}.fail{border-left-color:#c43f43}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f7fa;padding:.7rem;border-radius:6px}a{color:#145a91}.evidence{display:flex;gap:12px;flex-wrap:wrap}.evidence a{display:grid;gap:6px;max-width:260px;background:white;border:1px solid #dbe2e9;border-radius:8px;padding:8px}.evidence img{width:240px;max-height:160px;object-fit:cover}.trace-link{align-content:center}</style><h1>Homologação automatizada RV-v2 · QA-02</h1><p class="summary">${html(new Date().toISOString())} · ${passed} aprovados · ${failed} falhos · ${html(base.origin+base.pathname)}</p>${cards}${evidenceMarkup}</html>`;
  fs.writeFileSync(path.join(output,'index.html'),document);
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(reportResults,null,2));
}
async function main(){
  if(process.env.RV_V2_E2E_REPORT_ONLY==='1'){writeReport();return;}
  browser=await chromium.launch({executablePath:process.env.LAB_CHROME||undefined,headless:process.env.RV_V2_E2E_HEADED!=='1'});
  await prepareAuthenticatedState();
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
  const reportResults=consolidatedResults(),failures=reportResults.filter(result=>result.status==='fail');
  console.log(`QA-01: ${reportResults.length-failures.length}/${reportResults.length} cenários aprovados. Relatório: ${path.join(output,'index.html')}`);
  if(failures.length)process.exitCode=1;
}
main().catch(async error=>{if(browser)await browser.close().catch(()=>{});writeReport();console.error(error);process.exitCode=1;});
