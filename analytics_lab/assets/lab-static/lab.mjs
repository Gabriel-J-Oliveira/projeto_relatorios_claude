import {pulse,during} from './liquid-pulse.mjs';
import {START,END,days,iso,generate,dimensions,metrics,format,number,filtered,comparison,value,groups,alignedTrend,periodOf,categories,statuses,reportTypes,rangeLabels,setReportTotals,financialReconciliation} from './data.mjs?v=3';
import {chart,dispose,spark,trend,financialTrend,grouped,divergentBars,scatter,histogram,mapChart,summaryDonut,segmentedVolume,allowedCharts,setChartDesign,setOverviewStyle,chartStyle,visual,motion,colors} from './charts.mjs?v=12';
  import {enterView,stopViewMotion,transitionAppearance,withChartMotion} from './lab-motion.mjs?v=4';
import {financialTotals,financialAllocationRows,filterFinanceInvestigationRows,financeInvestigationDateRange,financeInvestigationLevel,financialTimeline,reconcileFinance} from './finance.mjs?v=05';
import {connectFinanceLevels,installFinanceRail,positionFinancePopover} from './finance-flow.mjs?v=03';
import {alpha,statusPalette} from './chart-styles.mjs?v=12';
import {createStudio} from './chart-studio.mjs?v=13';
import {finishes,fontOptions,identityDefault,identityOptions,identityRanges,readIdentity,referencePageAppearance,sidebarDefaults,globalPalettes,globalPaletteKey,sidebarFinishes,sidebarMarkerSpeed,readPagePreferences} from './identity.mjs?v=13';
import {metricComparison,expenseCategoryVariations,sumCategoryVariation,leadingVariations} from './metric-spotlight.mjs';
import {createReportsWorkspace,makeReportRecords} from './reports-workspace.mjs?v=13';
  import {createReportCreationWorkspace} from './report-create-workspace.mjs?v=24';
import {createLivingReport} from './report-create-v2.mjs?v=2';
import {createFinancialReview} from './financial-review.mjs?v=5';
import {adaptReview} from './review-adapter.mjs?v=2';
import {createFinancialConsultation} from './financial-consultation.mjs?v=11';
const $=id=>document.getElementById(id);
const integrated=window.LAB_BOOTSTRAP?.integrated===true;
let financeReady=!integrated;
const financeNotice='Dados financeiros indisponíveis para o escopo exibido.';

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=name=>'<i data-lucide="'+name+'" aria-hidden="true"></i>';
let lucideLoad;
const icons=()=>{
  if(window.lucide)return window.lucide.createIcons();
  lucideLoad??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('./vendor/lucide.js',import.meta.url).href;
    script.onload=()=>resolve();
    script.onerror=()=>resolve();
    document.head.append(script);
  });
  return lucideLoad.then(()=>window.lucide?.createIcons());
};
const btn=(action,ico,title,visible=false)=>'<button type="button" class="'+(visible?'button':'icon-button')+'" data-action="'+action+'" title="'+esc(title)+'" aria-label="'+esc(title)+'">'+icon(ico)+(visible?esc(title):'')+'</button>';
const options=(opts,selected)=>Object.entries(opts).map(([k,v])=>'<option value="'+esc(k)+'"'+(String(selected)===k?' selected':'')+'>'+esc(v)+'</option>').join('');
const select=(id,opts,selected)=>'<select id="'+id+'">'+options(opts,selected)+'</select>';
const field=(title,id,opts,selected)=>'<label class="filter-field"><span>'+title+'</span>'+select(id,opts,selected)+'</label>';
const local={
  get(key,fallback){try{return JSON.parse(localStorage.getItem('rv.analytics.01.'+key))??fallback}catch{return fallback}},
  set(key,value){try{localStorage.setItem('rv.analytics.01.'+key,JSON.stringify(value))}catch{}},
};
const nav={
  overview:['Visão geral','layout-dashboard','Despesas, visitas e deslocamentos em uma só visão.'],
  expenses:['Financeiro','landmark','Reconciliação, investigação e origem dos lançamentos.'],
  clients:['Clientes','building-2','Histórico operacional, custos atribuídos e deslocamentos por cliente.'],
  explorer:['Explorador','compass','Métricas, agrupamentos e registros em uma análise.'],
};
import {directory} from './directory.mjs?v=15';
import {labNavigation} from './access-lab.mjs';
const allowed=integrated
  ?Object.fromEntries((window.LAB_BOOTSTRAP.routes||[]).map(route=>[route.key,true]))
  :labNavigation((key,fallback)=>local.get('office.'+key,fallback));
function workspaceURL(destination){
  const family=$('report-family');
  family.hidden=!(integrated&&allowed.corporate_list&&['reports','reports/corporate'].includes(destination));
  if(!family.hidden){
    family.dataset.active=destination==='reports'?'travel':'corporate';
    for(const link of family.querySelectorAll('a')){
      if(link.hash==='#'+destination)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
  }
  const hash='#'+destination;
  if(location.hash!==hash)history[integrated&&location.hash&&!restoringRoute?'pushState':'replaceState'](null,'',hash);
}
let restoringRoute=false, operationalReady=false, operationalLoaded=false, reportRequest=0, dashboardRefreshPending=false;
const sections=[
  ['',{dashboard:['Dashboard','layout-dashboard']}],
  ['Operações',{reports:['Relatórios','files'],legacy:['Histórico legado','archive','/relatorios/legados/'],advances:['Adiantamentos','wallet','/adiantamentos/']}],
  ['Cadastros',{technicians:['Técnicos','contact-round'],customers:['Clientes','building-2']}],
  ['Sistema',{help:['Ajuda','circle-help','/ajuda/'],maintenance:['Manutenção','settings-2'],users:['Usuários','users'],access:['Permissões','shield-check']}]
];
const workspaces={};
function sidebarMarkup(){
  return sections.map(([title,entries])=>{
    const items=Object.entries(entries).filter(([key])=>integrated?allowed[key]:allowed[key]!==false).map(([key,[name,glyph,url]])=>{
      const content=icon(glyph)+esc(name);
      if(url&&!integrated)return `<a class="nav-btn" href="https://relatorios.control.local${url}" target="_blank" rel="noopener noreferrer" title="Abrir no ERP · requer acesso">${content}${icon('arrow-up-right')}</a>`;
      workspaces[key]=entries[key];
      return `<button type="button" class="nav-btn" data-action="workspace:${key}">${content}</button>`;
    }).join('');
    return items&&((title?`<span class="nav-label" data-group="${title}">${title}</span>`:'')+items);
  }).join('');
}
const defaultPrefs={theme:'light',density:18,radius:8,shadow:1,surface:'clean',palette:'mixed',hero:'gradient',duration:740,motion:1,stagger:28,
  frame:'petroleum',frameGap:10,frameRadius:20,contentRadius:18,contentPadding:20,shellShadow:.5,surfaceContrast:.5,sidebarTint:.4,
  navigation:'connected',tabActiveSize:30,tabInactiveSize:14,tabCurve:18,tabSpeed:570,
  ...sidebarDefaults};
const presets={
  'Padrão 01':{...defaultPrefs},
  Corporate:{...defaultPrefs,density:13,radius:5,shadow:0,hero:'ink',palette:'blue',duration:600,stagger:15},
  'Modern SaaS':{...defaultPrefs,density:21,shadow:2,palette:'mixed',duration:800,stagger:34},
  'Lightdash Inspired':{...defaultPrefs,density:15,radius:7,surface:'tonal',hero:'soft-hero',palette:'warm',duration:680,stagger:20},
};
let prefs={...defaultPrefs,...readPagePreferences(local.get('design',{}))};
let identity=readIdentity(local.get('identity',identityDefault));
const state={
  workspace:'dashboard',page:'overview',start:iso(days(END)-89),end:END,compare:'prev',filters:{},ranges:{},cross:{},range:null,
  extra:new Set(),metric:'total',grain:'week',chartStyle:'area',spot:null,spotDimension:'date',spotToken:0,kpiFocus:null,sim:'',expanded:new Set(),
  clients:{selected:'',search:'',sort:'spend',walletCollapsed:false,month:'',day:'',focusMonth:'',timelineQuery:'',status:'',expanded:new Set(),page:0},
  finance:{dimension:'category',secondary:'client',extraDimensions:[],view:'flow',measure:'requested',grain:'month',compare:true,investigationDate:{mode:'all'},...local.get('finance',{})},
  geo:{state:'',city:'',metric:'total',mode:'fill',rank:'client',applied:null}, explorer:{metric:'total',dimension:'category',secondary:'',grain:'month',kind:'bar',compare:'global'},
};
const baseDimensions=['client','tech','status'], extras=['source','modality','company','category','beneficiary','type','reportCents','reportKm','payer','state','city'];
const filterLabels={...dimensions,...rangeLabels};
const names=key=>metrics[key].label;
const metricOpts=Object.fromEntries(Object.entries(metrics).map(([k,m])=>[k,m.label]));
const grains={day:'Dia',week:'Semana',month:'Mês',year:'Ano'};
const chartNames={bar:'Barras',line:'Linha',area:'Área',donut:'Donut',treemap:'Treemap',ranking:'Ranking',heatmap:'Heatmap',table:'Tabela',scatter:'Dispersão'};
const kpiKeys=['total','average','reports','km'], kpiIcons=['wallet','receipt-text','files','route'];
let geo=[], rows=[], labels={}, current=[], previous=[], previousDates=null, cityByState={}, datasetFilters={};
const financeExpanded=new Set();
let financePath=[];
let financeTableCollapseTargets=[],financeTableCollapseTween=null,financeTableCollapseToken=0;
const financeVisible=new Map(),financePageSize=8;
let financeFlowObserver,financePopoverAnchor,financeDialogAnchor;
let financePreviewTimer,financePreviewBlocked,financePreviewClick;
let filterWidgets=new Map(), calculation=0, mapJob=0, schedule, dates={}, scope={};
let filterArrival;
let pendingAppearance={},repaintClientHistory;
const reportRecords=()=>makeReportRecords(rows,label);
const showOffice=directory({root:$('office'),local,esc,icon,icons,records:reportRecords,openDestination(path,reload=false){
  if(integrated&&/^(help|access|users)(\/|\?|$)/.test(path)){
    if(!reload)workspaceURL(path);
    return restoreIntegratedRoute();
  }
  if(path.startsWith('access/')&&allowed.access)return selectWorkspace('access',path.split('/')[1]);
  if(path==='clients')return navigate(path);
  if(path==='reports')return selectWorkspace(path);
  const [,mode,id]=path.split('/');
  const record=reportRecords().find(r=>r.id===Number(id));
  if(!record)return;
  $('office').hidden=true;
  if(mode==='consult')showFinancialConsultation(record,null);
  else showFinancialReview(record,null);
}});
const municipalityCapitals={AC:'Rio Branco',AL:'Maceió',AP:'Macapá',AM:'Manaus',BA:'Salvador',CE:'Fortaleza',DF:'Brasília',ES:'Vitória',GO:'Goiânia',MA:'São Luís',MT:'Cuiabá',MS:'Campo Grande',MG:'Belo Horizonte',PA:'Belém',PB:'João Pessoa',PR:'Curitiba',PE:'Recife',PI:'Teresina',RJ:'Rio de Janeiro',RN:'Natal',RS:'Porto Alegre',RO:'Porto Velho',RR:'Boa Vista',SC:'Florianópolis',SP:'São Paulo',SE:'Aracaju',TO:'Palmas'};
async function travelRequest(path='',options={}){
  const response=await fetch(window.LAB_BOOTSTRAP.travelApi+path,{...options,headers:{Accept:'application/json',...(options.method?{'X-CSRFToken':window.LAB_BOOTSTRAP.csrfToken}:{}),...options.headers}});
  const payload=await response.json().catch(()=>null);
  if(!response.ok||!payload){
    const details=[...(payload?.field_errors||[]),...(payload?.summary||[])].map(item=>item.mensagem).filter(Boolean).slice(0,4).join(' ');
    throw new Error(details||payload?.error||payload?.message||(response.status===403?'Sem autorização para esta ação.':'Não foi possível consultar ou atualizar os relatórios.'));
  }
  if(options.method==='POST')dashboardRefreshPending=true;
  return payload;
}
const reportsWorkspace=createReportsWorkspace({root:$('reports-workspace'),dialog:$('reports-dialog'),popover:$('reports-popover'),
  scroller:$('main-scroll'),getRecords:reportRecords,storage:local,esc,icon,icons,motion,onCreate:trigger=>showCreationMenu(false,trigger),
  remote:integrated?{list:params=>travelRequest('?'+new URLSearchParams(params)),action:(id,action)=>travelRequest(id+'/'+action+'/',{method:'POST'}),edit:id=>showReportCreate(id),detail:id=>travelRequest(id+'/detail/'),open:record=>record.total!=null&&['Conferência pendente','Ajuste pendente'].includes(record.status)?showFinancialReview(record):showIntegratedReport(record.id)}:null,
  onReview:(record,trigger)=>showFinancialReview(record,trigger),onConsult:(record,trigger)=>showFinancialConsultation(record,trigger)});
async function reviewRequest(url,body){
  const response=await fetch(url,{method:body?'POST':'GET',body,headers:{Accept:'application/json',
    ...(body?{'X-CSRFToken':window.LAB_BOOTSTRAP.csrfToken,'X-Requested-With':'XMLHttpRequest',
      ...(typeof body==='string'?{'Content-Type':'application/json'}:{})}:{})}});
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data||data.success===false)throw Error(data?.error||data?.errors?.join(' ')||(response.status===403?'Sem autorização para esta operação.':'Falha ao consultar ou gravar a conferência.'));
  if(body)dashboardRefreshPending=true;
  return data;
}
const reviewUrl=id=>window.LAB_BOOTSTRAP.urlPrefix+'/analytics-lab/api/review/'+id+'/';
const financialReview=createFinancialReview({root:$('financial-review-workspace'),getRecords:reportRecords,storage:local,icon,icons,
  remote:integrated?{
    load:async id=>adaptReview(await reviewRequest(reviewUrl(id))),
    mutate:(id,urls,action,item,data)=>{
      if(!item)return reviewRequest(reviewUrl(id),new URLSearchParams({action,...data}));
      if(action==='value')return reviewRequest(urls.values,new URLSearchParams({['despesa_'+item.dbId+'_valor_aprovado']:(data.value/100).toFixed(2)}));
      const type=item.type==='km'?'trecho':'despesa',base=window.LAB_BOOTSTRAP.urlPrefix+'/relatorios/'+id+'/';
      if(action==='allocation')return reviewRequest(base+'rateio/'+type+'/'+item.dbId+'/',JSON.stringify(data));
      return reviewRequest(base+'itens/'+type+'/'+item.dbId+'/'+action+'/',new URLSearchParams(data));
    },
  }:null,
  motion,onBack:()=>selectWorkspace('reports'),onStatusChange:(id,status)=>reportsWorkspace.setStatus(id,status)});
const financialConsultation=createFinancialConsultation({root:$('financial-consultation-workspace'),getRecords:reportRecords,icon,icons,getMesh,getGeo:()=>geo,
  motion,onBack:()=>selectWorkspace('reports'),onReopen:async id=>{
    if(!window.confirm('Reabrir o relatório para conferência?'))return;
    await reviewRequest(reviewUrl(id),new URLSearchParams({action:'reopen'}));
    showFinancialReview({id});
  }});
const reportCreationWorkspace=createReportCreationWorkspace({root:$('report-create-workspace'),storage:local,getRecords:reportRecords,
  remote:integrated?{catalog:id=>travelRequest('catalog/'+(id?'?report='+id:'')),load:id=>travelRequest(id+'/edit/'),
    removeFile:async url=>{
      const response=await fetch(url,{method:'POST',headers:{'X-CSRFToken':window.LAB_BOOTSTRAP.csrfToken,'X-Requested-With':'XMLHttpRequest'}});
      if(!response.ok||!(await response.json().catch(()=>null))?.success)throw Error('Não foi possível remover o comprovante.');
    },
    localities:async query=>(await travelRequest('localities/?'+new URLSearchParams({q:query}))).cities,
    autosave:(id,payload)=>travelRequest((id?id+'/':'')+'autosave/',payload?{method:'POST',body:JSON.stringify(payload),headers:{'Content-Type':'application/json'}}:{}),
    save:(body,id)=>travelRequest(id?id+'/save/':'create/',{method:'POST',body,headers:{'X-Relatorio-Async-Submit':'1'}})}:null,
  getPlaces:()=>[...new Map(rows.map(row=>{const cityLabel=label(row.city),parts=cityLabel.split(' · '),state=geo.find(item=>item[0]===row.state);return [parts[0],{city:parts[0],uf:state?.[1]||''}]})).values()].sort((a,b)=>a.city.localeCompare(b.city,'pt-BR')),
  getMunicipalities:()=>geo.flatMap(state=>state[5].map(([code,city])=>({code,city,uf:state[1],locality:city===municipalityCapitals[state[1]]?'capital':'interior',label:city+' - '+state[1]}))).sort((a,b)=>a.city.localeCompare(b.city,'pt-BR')||a.uf.localeCompare(b.uf)),
  esc,icon,icons,motion,onBack:()=>selectWorkspace('reports')});
const livingReport=createLivingReport({root:$('report-create-v2-workspace'),storage:local,getRecords:reportRecords,
  getPlaces:()=>[...new Map(rows.map(row=>{const cityLabel=label(row.city),parts=cityLabel.split(' · '),state=geo.find(item=>item[0]===row.state);return [parts[0],{city:parts[0],uf:state?.[1]||''}]})).values()].sort((a,b)=>a.city.localeCompare(b.city,'pt-BR')),
  esc,icon,icons,motion,onBack:()=>selectWorkspace('reports')});
const studio=createStudio({dialog:$('chart-studio'),rows:()=>rows,icons,identity:()=>({...identity,theme:prefs.theme}),applyIdentity:({theme,...config})=>{
  identity=config;
  if(theme)prefs.theme=theme;
  applyPrefs();
},page:()=>({theme:prefs.theme,density:prefs.density,radius:prefs.radius,shadow:prefs.shadow,surface:prefs.surface,
  palette:prefs.palette,hero:prefs.hero,duration:prefs.duration,motion:prefs.motion,stagger:prefs.stagger,
  frame:prefs.frame,frameGap:prefs.frameGap,frameRadius:prefs.frameRadius,contentRadius:prefs.contentRadius,
  contentPadding:prefs.contentPadding,shellShadow:prefs.shellShadow,surfaceContrast:prefs.surfaceContrast,
  navigation:prefs.navigation,tabActiveSize:prefs.tabActiveSize,tabInactiveSize:prefs.tabInactiveSize,tabCurve:prefs.tabCurve,tabSpeed:prefs.tabSpeed,
  ...Object.fromEntries(Object.keys(defaultPrefs).filter(key=>key.startsWith('sidebar')||key.startsWith('globalPalette')).map(key=>[key,prefs[key]]))}),applyPage:config=>{
  prefs={...prefs,...config};applyPrefs();update();
},onApply:()=>{
    setOverviewStyle(studio.settings(),['overview','expenses','clients','explorer'].includes(state.page));
  if(state.page==='explorer'&&$('analysis-chart'))return drawAnalysis({chartsOnly:true});
  if(['overview','expenses','clients'].includes(state.page)&&$('content').dataset.page===state.page){
    if(state.page==='overview'){renderKpis();renderOverview();if(state.spot)renderSpot();refreshMap()}
    renderPage();
    icons();
  }
}});
const geoAsset=name=>new URL('geo/'+name,import.meta.url);
const label=x=>labels[x]||x;
const niceDate=d=>d.split('-').reverse().join('/');
const rangeText=(a,b)=>niceDate(a)+' até '+niceDate(b);
const animate=(target,vars)=>motion()&&window.gsap?.fromTo(target,{opacity:0,y:8*prefs.motion},{opacity:1,y:0,duration:.25,ease:'power2.out',...vars,clearProps:'opacity,transform'});
const mix=(a,b,weight)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-weight)+parseInt(b.slice(i,i+2),16)*weight).toString(16).padStart(2,'0')).join('');
function applyGlobalPalette(root){
  const dark=prefs.theme==='dark', key=prefs[globalPaletteKey(prefs.theme)];
  const [,start,end,body,card,border]=globalPalettes[dark?'dark':'light'][key];
  const text=dark?mix('#f1f5f9',card,.03):mix('#101a23',start,.11);
  const accent=dark?mix(end,'#dae7f3',.69):mix(start,'#122c45',.82);
  const soft=mix(card,accent,dark?.1:.12);
  const elevated=mix(card,dark?border:end,dark?.26:.13);
  const tokens={
    'sidebar-base':start,'sidebar-mid':end,'sidebar-ink':text,
    'sidebar-muted':mix(text,dark?end:start,.18),
    'sidebar-accent-live':mix(accent,dark?end:start,.28),
    'sidebar-marker-color':dark?accent:mix(accent,start,.15),
    bg:body,surface:card,line:border,text,muted:mix(text,body,dark?.25:.23),
    accent,soft,elevated,tooltip:elevated,'accent-soft':soft,
    'app-frame':mix(body,dark?'#080b10':start,dark?.33:.23),
    'workspace-base':body,'sidebar-surface':mix(body,border,.15),
    wash:mix(card,border,.6),'light-ray':mix(card,accent,.3),
    shade:mix(body,'#080e16',.79),'shell-shadow-color':mix(body,'#080e16',.79),
  };
  root.dataset.globalPalette=key;
  for(const [name,value] of Object.entries(tokens))root.style.setProperty('--'+name,value);
}
function applyPrefs(){
  const root=document.documentElement;
  const geometryChanged=root.dataset.font!==identity.font||root.dataset.labMotion!==(Number(prefs.motion)>0?'on':'off')||
    Object.entries({tabActiveSize:'tab-active-size',tabInactiveSize:'tab-inactive-size',tabCurve:'tab-curve'}).some(([key,prop])=>root.style.getPropertyValue('--'+prop)!==prefs[key]+'px');
  root.dataset.theme=prefs.theme;
  root.dataset.bsTheme=prefs.theme;
  root.dataset.shell=prefs.frame;
  prefs.navigation='connected';
  applyGlobalPalette(root);
  root.dataset.sidebarFinish=prefs.sidebarFinish;
  root.dataset.labMotion=Number(prefs.motion)>0?'on':'off';
  root.dataset.identity=identity.name;
  root.dataset.font=identity.font;
  root.dataset.integrated=String(identity.integrated);
  const style=root.style;
  style.setProperty('--space',prefs.density+'px');
  style.setProperty('--radius',(identity.name==='graphite'?identity.radius:prefs.radius)+'px');
  if(identity.name==='graphite')style.removeProperty('--shadow');
  else style.setProperty('--shadow',prefs.shadow===0?'none':prefs.shadow===2?'0 6px 19px #15233b1a':'0 2px 4px #192b4210');
  for(const [key,prop] of Object.entries({gradient:'ambient',glow:'glow',shadow:'depth',border:'edge-strength',glass:'glass',cobalt:'cobalt'})){
    style.setProperty('--'+prop,identity[key]);
  }
  for(const [key,prop] of Object.entries({frameGap:'frame-gap',frameRadius:'frame-radius',contentRadius:'content-radius',contentPadding:'content-padding'})){
    style.setProperty('--'+prop,prefs[key]+'px');
  }
  for(const [key,prop] of Object.entries({tabActiveSize:'tab-active-size',tabInactiveSize:'tab-inactive-size',tabCurve:'tab-curve',tabSpeed:'tab-speed'}))style.setProperty('--'+prop,prefs[key]+(key==='tabSpeed'?'ms':'px'));
  style.setProperty('--sidebar-speed',sidebarMarkerSpeed+'ms');
  for(const [key,prop] of Object.entries({shellShadow:'shell-shadow',surfaceContrast:'surface-contrast'})){
    style.setProperty('--'+prop,Math.round(prefs[key]*100)+'%');
  }
  style.setProperty('--sidebar-tint',Math.round(prefs.sidebarTint*12)+'%');
  statusPalette[prefs.theme==='dark'?'dark':'light'].forEach((color,i)=>style.setProperty('--report-color-'+i,color));
  root.classList.toggle('tonal',identity.name==='original'&&prefs.surface==='tonal');
  $('theme').innerHTML=icon(prefs.theme==='dark'?'sun':'moon');
  $('theme').setAttribute('aria-pressed',String(prefs.theme==='dark'));
  syncAppearance();
  local.set('design',prefs);local.set('identity',identity);
  setChartDesign({...prefs,identity:identity.name,glow:identity.glow,cobalt:identity.cobalt});icons();
  if(geometryChanged&&$('connected-navigation').firstElementChild)syncConnectedSurface($('connected-navigation'));
}
function paletteSamples(theme,group,selected){
  return Object.entries(globalPalettes[theme]).map(([key,[name,start,end,body,card,border]])=>
    '<label class="global-palette-option"><input type="radio" name="'+group+'" value="'+key+'" '+(selected===key?'checked':'')+'>'+
    '<span class="global-palette-sample" aria-hidden="true" style="--sample-start:'+start+';--sample-end:'+end+';--sample-bg:'+body+';--sample-card:'+card+';--sample-border:'+border+'"><i></i><b></b></span><span>'+name+'</span></label>').join('');
}
function syncAppearance(){
  const panel=$('appearance-panel'),palettes=$('appearance-palettes'),finish=$('appearance-finish');
  const key=prefs[globalPaletteKey(prefs.theme)];
  panel.querySelectorAll('[data-appearance-theme]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.appearanceTheme===prefs.theme)));
  if(palettes.dataset.mode!==prefs.theme){
    palettes.dataset.mode=prefs.theme;
    palettes.innerHTML=paletteSamples(prefs.theme,'appearance-palette',key);
  }else palettes.querySelector('input[value="'+key+'"]').checked=true;
  if(!finish.options.length)finish.innerHTML=options(sidebarFinishes,prefs.sidebarFinish);
  finish.value=prefs.sidebarFinish;
}
function repaintAppearanceCharts(){
  if($('content').dataset.page!==state.page)return;
  withChartMotion({kind:'appearance'},()=>{
    if(state.page==='overview'){
      renderKpis();renderOverview();if(state.spot)renderSpot();refreshMap();
    }else if(state.page==='expenses'){
      drawFinanceEvolution();
    }else if(state.page==='clients'){
      repaintClientHistory?.();
    }else{
      drawAnalysis({chartsOnly:true});
    }
    if(!$('kpis').hidden&&state.page!=='overview')renderKpis();
  });
  icons();
}
function changeAppearance(key,value,origin,kind){
  if(value===(pendingAppearance[key]??prefs[key]))return;
  pendingAppearance[key]=value;
  if(kind==='finish'&&Object.keys(pendingAppearance).some(key=>key!=='sidebarFinish'))kind='palette';
  let reveal=false;
  transitionAppearance(()=>{
    const recolor=Object.keys(pendingAppearance).some(key=>key!=='sidebarFinish');
    reveal=recolor;
    prefs={...prefs,...pendingAppearance};
    pendingAppearance={};
    applyPrefs();
  if(recolor&&state.workspace==='dashboard'){
    repaintAppearanceCharts();
  }
  },{origin,kind,motion:motion(),onFinished:({transitioned})=>{
    if(!reveal)return;
    if(state.workspace==='reports')reportsWorkspace.reveal('appearance');
    else enterView({kind:'appearance',stagger:prefs.stagger,motion:motion(),intensity:prefs.motion,totalDuration:transitioned?180:520});
  }});
}
applyPrefs();
function panel(id,title,subtitle,body,tools='',classes=''){
  return '<section class="panel '+classes+'" id="'+id+'"><header class="panel-head"><div><h2>'+title+'</h2><p>'+subtitle+'</p></div><div class="tools">'+tools+'</div></header><div class="panel-body">'+body+'</div></section>';
}
const chartNode=(id,cls='')=>'<div class="chart '+cls+'" id="'+id+'"></div>';
const graph=(id,title,subtitle,cls='')=>panel(id+'-panel',title,subtitle,chartNode(id,cls),btn('records:'+id,'list','Consultar registros')+btn('expand:'+id,'maximize-2','Ampliar gráfico'));
const actions={};
function clearActions(){for(const key of Object.keys(actions))delete actions[key]}
function action(name,fn){actions[name]=fn;return name}
function controls(obj,handler){
  for(const [id,key] of Object.entries(obj)) $(id)?.addEventListener('change',e=>handler(key,e.target.value));
}
function makeTom(el,opts={}){
  return new TomSelect(el,{create:false,maxOptions:250,hideSelected:true,dropdownParent:'body',...opts});
}
function filterField(key){
  if(rangeLabels[key])return '<fieldset class="filter-field range-field" data-filter="'+key+'" data-flip-id="filter-'+key+'"><legend>'+rangeLabels[key]+' ('+(key==='reportCents'?'R$':'km')+')</legend><div>'+
    ['min','max'].map((side,i)=>'<input type="number" min="0" step="0.01" aria-label="'+rangeLabels[key]+': '+(i?'máximo':'mínimo')+'" placeholder="'+(i?'Máx.':'Mín.')+'" id="filter-'+key+'-'+side+'">').join('')+'</div></fieldset>';
  return '<label class="filter-field" data-filter="'+key+'" data-flip-id="filter-'+key+'"><span>'+dimensions[key]+'</span><select id="filter-'+key+'" multiple aria-label="'+dimensions[key]+'"></select></label>';
}
function mountFilter(key){
  if(rangeLabels[key]){
    const inputs=['min','max'].map(part=>$('filter-'+key+'-'+part)), factor=key==='reportCents'?100:1;
    inputs.forEach((el,i)=>{
      const amount=state.ranges[key]?.[i];el.value=amount==null?'':amount/factor;
      el.addEventListener('input',()=>{
        const limits=inputs.map(input=>input.value===''?null:Number(input.value)*factor);
        const invalid=inputs.some(input=>!input.validity.valid)||(limits[0]!=null&&limits[1]!=null&&limits[0]>limits[1]);
        inputs.forEach(input=>input.setAttribute('aria-invalid',String(invalid)));
        if(invalid){$('status').textContent='Informe um intervalo válido, do mínimo ao máximo.';return}
        if(limits.every(x=>x==null))delete state.ranges[key];
        else state.ranges[key]=limits.map(v=>v==null?null:key==='reportCents'?Math.round(v):v);
        update();
      });
    });
    return;
  }
  const el=$('filter-'+key);
  const ts=makeTom(el,{placeholder:'Todos',plugins:['remove_button'],options:filterOptions(key),onChange:items=>{
    state.filters[key]=items;
    if(key==='state')refreshCities();
    update();
  }});
  ts.setValue(state.filters[key]||[],true);filterWidgets.set(key,ts);
}
function filterOptions(key){
  let list=datasetFilters[key]||[];
  if(key==='city'){
    const states=state.filters.state||[];
    if(states.length)list=list.filter(id=>states.includes(id.slice(0,2)));
  }
  return list.map(value=>({value,text:label(value)}));
}
function refreshCities(){
  const cities=filterOptions('city'), allowed=new Set(cities.map(c=>c.value));
  state.filters.city=(state.filters.city||[]).filter(c=>allowed.has(c));
  const ts=filterWidgets.get('city');if(!ts)return;
  ts.clear(true);ts.clearOptions();ts.addOptions(cities);ts.setValue(state.filters.city,true);
}
function mountExtras(){
  const root=$('extra-filters');
  for(const el of root.children ? [...root.children]:[]){
    const k=el.dataset.filter;
    if(!state.extra.has(k)){filterWidgets.get(k)?.destroy();filterWidgets.delete(k);el.remove()}
  }
  for(const k of state.extra){
    const el=root.querySelector('[data-filter="'+k+'"]');
    if(!el){root.insertAdjacentHTML('beforeend',filterField(k));mountFilter(k)}
    else if(rangeLabels[k]){
      for(const [i,part] of ['min','max'].entries()){
        const amount=state.ranges[k]?.[i];$('filter-'+k+'-'+part).value=amount==null?'':amount/(k==='reportCents'?100:1);
      }
    }else filterWidgets.get(k)?.setValue(state.filters[k]||[],true);
  }
  refreshCities();
}
const filterLevel=k=>['category','payer'].includes(k)?'Despesa':k==='reportKm'?'Deslocamento':'Relatório';
function positionFilters(){
  const dialog=$('filter-dialog');
  if(!dialog.open)return;
  const at=$('more').getBoundingClientRect(),rect=dialog.getBoundingClientRect();
  dialog.style.left=Math.max(12,Math.min(innerWidth-rect.width-12,at.right-rect.width))+'px';
  dialog.style.top=Math.max(12,Math.min(innerHeight-rect.height-12,at.bottom+8))+'px';
}
function showFilterDialog(){
  filterArrival?.progress(1);
  const dialog=$('filter-dialog');
  dialog.innerHTML='<div class="panel-head"><h2 id="filter-dialog-title">Adicionar filtro global</h2>'+btn('close:filter-dialog','x','Fechar')+'</div><div class="design-grid">'+extras.filter(k=>financeReady||k!=='reportCents').map(k=>'<button class="button filter-choice" aria-pressed="false" data-action="filter:'+k+'">'+icon('plus')+'<span>'+filterLabels[k]+'<small>'+filterLevel(k)+'</small></span></button>').join('')+'</div>';
  syncFilterChoices();
  dialog.showModal();positionFilters();
}
function syncFilterChoices(){
  for(const choice of $('filter-dialog').querySelectorAll('.filter-choice')){
    const active=state.extra.has(choice.dataset.action.split(':')[1]);
    if(choice.getAttribute('aria-pressed')===String(active))continue;
    choice.setAttribute('aria-pressed',String(active));
    choice.firstElementChild.outerHTML=icon(active?'minus':'plus');
  }
  icons();
}
addEventListener('resize',()=>{positionFilters();filterArrival?.progress(1)});
function reset(){
  state.filters={};state.ranges={};state.cross={};state.range=null;state.sim='';state.geo.applied=null;
  state.extra.clear();mountExtras();
  const q=$('quick');q.value='90';choosePeriod('90');
  for(const ts of filterWidgets.values())ts.clear(true);
  refreshCities();update();
}
const crossRange=()=>state.range?state.range.slice(0,2):[state.start,state.end];
function chips(){
  const all=[];
  for(const [k,values] of Object.entries(state.filters)) for(const v of values)all.push(['global',k,v,dimensions[k]+': '+label(v)]);
  for(const [k,[lo,hi]] of Object.entries(state.ranges)){
    const formatLimit=v=>k==='reportCents'?format('total',v):format('km',v);
    all.push(['numeric',k,'',rangeLabels[k]+': '+[lo==null?'':(hi==null?'≥ ':'')+formatLimit(lo),hi==null?'':(lo==null?'≤ ':'')+formatLimit(hi)].filter(Boolean).join(' a ')]);
  }
  for(const [k,x] of Object.entries(state.cross)) all.push(['cross',k,x.value,x.source+' · '+label(x.value)]);
  for(const [k,v] of Object.entries(state.geo.applied||{}))all.push(['geo',k,v,'Mapa · '+label(v)]);
  if(state.range)all.push(['range','date','',state.range[2]+' · '+rangeText(...crossRange())]);
  $('chips').innerHTML=all.map(([kind,k,v,t])=>'<button class="chip '+(kind==='global'?'':'cross')+'" data-action="chip" data-kind="'+kind+'" data-key="'+k+'" data-value="'+esc(v)+'" title="Remover filtro">'+esc(t)+' '+icon('x')+'</button>').join('')+(all.length?btn('reset','rotate-ccw','Limpar filtros',true):'');
}
function choosePeriod(v){
  $('custom-period').hidden=v!=='custom';
  if(v==='custom')return;
  state.end=END;state.start=v==='all'?START:iso(days(END)-Number(v)+1);state.range=null;
  dates.from?.setDate(state.start);dates.to?.setDate(state.end);
}
function aggregate(){
  const [start,end]=crossRange();
  scope={...state.filters};let conflict=false;
  for(const [k,x] of Object.entries(state.cross)){
    if(scope[k]?.length&&!scope[k].includes(x.value)){conflict=true;break}
    scope[k]=[x.value];
  }
  for(const [k,v] of Object.entries(state.geo.applied||{})){
    if(scope[k]?.length&&!scope[k].includes(v))conflict=true;
    scope[k]=[v];
  }
  if(conflict)scope.state=['__sem_intersecao__'];
  previousDates=comparison(start,end,state.compare);
  current=conflict||state.sim==='empty'?[]:filtered(rows,scope,start,end,state.ranges);
  previous=conflict||state.sim==='empty'||!previousDates?[]:filtered(rows,scope,...previousDates,state.ranges);
}
function update({refresh=false}={}){
  if(state.workspace!=='dashboard'||(integrated&&!operationalReady))return;
  clearTimeout(schedule);const job=++calculation;
  const content=$('content');
  content.classList.toggle('busy',state.sim==='slow');
  content.setAttribute('aria-busy','true');
  schedule=setTimeout(()=>{
    if(job!==calculation||state.workspace!=='dashboard')return;
    const oldPage=content.dataset.page;
    const kind=!oldPage?'initial':oldPage!==state.page||refresh?'navigation':'update';
    if(kind!=='update')stopViewMotion();
    const phase={kind,stagger:prefs.stagger};
    setOverviewStyle(studio.settings(),['overview','expenses','clients','explorer'].includes(state.page));
    aggregate();chips();
    withChartMotion(phase,()=>{renderKpis();renderSpot();renderPage(refresh)});
    content.classList.remove('busy');content.setAttribute('aria-busy','false');
    $('status').textContent=number.format(current.filter(row=>!row.reportOnly).length)+' lançamentos na seleção.';
    icons();
    if(kind!=='update')enterView({...phase,motion:motion(),intensity:prefs.motion});
  },state.sim==='slow'?1100:0);
}
function pickGroup(group,dimension,source,secondary){
  if(dimension==='date'){
    return chooseRange([group],source);
  }
  for(const [dim,v] of [[dimension,group.name],[secondary,group.segment]])if(dim){
    if(state.cross[dim]?.value===v)delete state.cross[dim];
    else state.cross[dim]={value:v,source};
  }
  update();
}
function chooseRange(groups,source){
  const records=groups.flatMap(g=>g.rows).map(r=>r.date).sort();
  if(!records.length)return;
  const a=records[0],b=records.at(-1);
  state.range=state.range?.[0]===a&&state.range?.[1]===b?null:[a,b,source];update();
}
function metricCount(el,key,val){
  if(window.gsap)gsap.killTweensOf(el);
  const from=Number(el.dataset.value);
  el.dataset.value=val??'';
  if(!motion()||val==null||from===val){el.textContent=format(key,val);return}
  const ticker={v:Number.isFinite(from)?from:0};
  gsap.to(el,{duration:Math.max(.15,prefs.duration/1300),ease:'power2.out',onUpdate(){
    const progress=this.progress();
    el.textContent=format(key,ticker.v+(val-ticker.v)*progress);
  },onComplete(){el.textContent=format(key,val)}});
}
function renderKpis(replay=false){
  $('kpis').hidden=state.page==='expenses'||state.page==='explorer';
  $('kpis').classList.toggle('is-overview',state.page==='overview');
  if(state.page==='explorer')return;
  if(!$('kpi-total')){
    const tiles=kpiKeys.map((k,i)=>'<article id="kpi-'+k+'" class="kpi" data-metric="'+k+'"><button class="kpi-main" data-action="kpi:'+k+'" aria-controls="'+kpiTarget[k]+'" aria-pressed="false" title="Ir ao gráfico permanente de '+esc(names(k))+'"><span class="kpi-top"><span>'+icon(kpiIcons[i])+'<span id="kpi-title-'+k+'"></span></span><span class="kpi-cue">'+icon('arrow-down-right')+'</span></span><strong class="kpi-val" id="value-'+k+'"></strong><small class="kpi-detail" id="detail-'+k+'"></small><small class="kpi-note" id="note-'+k+'"></small></button><div class="spark" id="spark-'+k+'" aria-hidden="true"></div><button class="kpi-explore" data-action="explore:'+k+'" aria-controls="spotlight" aria-pressed="false" title="Abrir exploração de '+esc(names(k))+'">'+icon('scan-search')+'<span>Explorar</span></button></article>');
    $('kpis').innerHTML=tiles[0]+'<div class="kpi-group">'+tiles.slice(1).join('')+'</div>';
  }
  kpiKeys.forEach((key,i)=>{
    const node=$('kpi-'+key), nav=node.querySelector('.kpi-main'), explore=node.querySelector('.kpi-explore'), val=value(current,key), prev=value(previous,key);
    const overview=state.page==='overview';
    node.className='kpi'+(i===0?' hero '+prefs.hero:'')+(overview?' kpi-overview':'');
    nav.setAttribute('aria-pressed',String(state.kpiFocus===key));nav.setAttribute('aria-controls',kpiTarget[key]);
    explore.setAttribute('aria-pressed',String(state.spot===key));
    const cats=scope.category||[];
    $('kpi-title-'+key).textContent=overview&&key==='total'?'Despesas · Total solicitado':overview&&key==='average'&&cats.length===1?
      'Valor médio por despesa de '+cats[0].toLocaleLowerCase('pt-BR'):names(key);
    const info=$('detail-'+key);info.hidden=!overview;
    if(!financeReady&&['total','average'].includes(key)){
      nav.disabled=explore.disabled=true;
      $('value-'+key).textContent='Indisponível';
      info.textContent=financeNotice;$('note-'+key).textContent='';
      return;
    }
    nav.disabled=explore.disabled=false;
    if(overview){
      if(key==='total')info.innerHTML='<span>Aprovado <b>'+format('approved',value(current,'approved'))+'</b></span><span>Removido <b>'+format('removed',value(current,'removed'))+'</b></span>'+(integrated?'<span>Sem decisão final <b>'+format('total',value(current,'total')-value(current,'approved')-value(current,'removed'))+'</b></span>':'');
      if(key==='average')info.textContent=number.format(current.filter(row=>!row.reportOnly).length)+' lançamentos considerados';
      if(key==='reports')info.textContent=value(current.filter(r=>r.status===statuses[1]),'reports')+' em conferência · '+value(current.filter(r=>r.status===statuses[2]),'reports')+' em ajuste';
      if(key==='km')info.textContent=number.format(value(current.filter(r=>r.km>0),'reports'))+' relatórios com deslocamento';
    }
    const delta=previous.length&&prev!==null&&prev!==0&&val!==null?(val-prev)/Math.abs(prev):null;
    const note=$('note-'+key);
    note.textContent=delta!==null?(delta>=0?'+':'−')+number.format(Math.abs(delta*100))+'% vs. comparação':previousDates?'Sem referência comparável':'Período selecionado';
    note.classList.toggle('flat',delta===null);
    if(replay)$('value-'+key).dataset.value=0;
    metricCount($('value-'+key),key,val);spark('spark-'+key,groups(current,'date',key,'week'),i===0&&(identity.name==='graphite'||prefs.hero!=='soft-hero'));
  });
}
const kpiTarget={total:'evolution-panel',average:'category-avg-panel',reports:'report-volume-panel',km:'km-trend-panel'};
const spotInitial={total:'delta',average:'distribution',reports:'type',km:'tech'};
const spotChoices={
  total:{delta:'Variação por categoria',category:'Composição por categoria',date:'Evolução financeira'},
  average:{distribution:'Distribuição dos valores',category:'Médias por categoria',date:'Média no tempo'},
  reports:{type:'Tipo de relatório',status:'Status',date:'Evolução temporal'},
  km:{tech:'Quilometragem por técnico',state:'Quilometragem por estado',date:'Evolução temporal'},
};
function placeSpot(){
  const root=$('spotlight'), target=$(kpiTarget[state.spot]);
  if(state.page==='overview'&&target&&!root.hidden)target.closest('.overview-line').after(root);
  else $('content').before(root);
}
function spotPeriodText(){
  const [start,end]=crossRange();
  return 'Período atual · '+rangeText(start,end)+(previousDates?'  |  Comparação · '+rangeText(...previousDates):'  |  Comparação desativada');
}
function spotMini(labelText,valueText,detail=''){
  return '<div class="spot-mini"><span>'+esc(labelText)+'</span><strong>'+esc(valueText)+'</strong>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</div>';
}
function recordsKind(key){return key==='reports'?'report':key==='km'?'km':'id'}
function spotInsights(key,hasComparison,variations){
  if(key==='total'){
    const {increase,reduction}=leadingVariations(variations), net=sumCategoryVariation(variations);
    const share=item=>hasComparison&&net!==0&&Math.sign(item.delta)===Math.sign(net)?number.format(Math.abs(item.delta/net)*100)+'% da variação líquida':'';
    const item=(title,data,kind)=>data?'<article class="spot-insight '+kind+'"><span>'+title+'</span><b>'+esc(data.name)+'</b><strong>'+format('total',data.delta)+'</strong><small>'+esc(share(data))+'</small><div class="spot-insight-actions"><button data-action="spot-category" data-value="'+esc(data.name)+'">Filtrar categoria</button><button data-action="spot-variation-records" data-value="'+esc(data.name)+'" data-period="current">Atual · '+number.format(data.currentCount)+'</button><button data-action="spot-variation-records" data-value="'+esc(data.name)+'" data-period="previous">Comparação · '+number.format(data.previousCount)+'</button></div></article>':'<article class="spot-insight"><span>'+title+'</span><b>Sem variação nesta seleção</b></article>';
    return '<h3>Principais variações</h3><p class="spot-aside-copy">Diferenças calculadas no mesmo escopo e nas mesmas categorias do gráfico.</p>'+item('Maior aumento',increase,'increase')+item('Maior redução',reduction,'reduction')+
      (hasComparison?'<div class="spot-neutral"><span>Variação total reconciliada</span><b>'+format('total',net)+'</b><small>Soma das diferenças por categoria</small></div>':'<div class="spot-no-comparison-note">Ative um período comparativo para calcular aumentos e reduções.</div>');
  }
  if(key==='average'){
    const now=groups(current,'category','average').sort((a,b)=>b.value-a.value), median=value(current,'median'), average=value(current,'average');
    const buckets=[['Até R$ 25',0,2500],['R$ 25–50',2500,5000],['R$ 50–100',5000,10000],['R$ 100–200',10000,20000],
      ['R$ 200–400',20000,40000],['R$ 400–800',40000,80000],['R$ 800–1,6 mil',80000,160000],['Acima de R$ 1,6 mil',160000,Infinity]];
    const concentrated=buckets.map(([name,min,max])=>({name,count:current.filter(row=>row.cents>=min&&row.cents<max).length})).sort((a,b)=>b.count-a.count)[0];
    return '<h3>Leitura da distribuição</h3><p class="spot-aside-copy">Médias usam os lançamentos selecionados; mediana é o valor central individual.</p>'+[
      ['Maior média por categoria',now[0]?.name||'—',now[0]?.value==null?'—':format('average',now[0].value)],
      ['Menor média por categoria',now.at(-1)?.name||'—',now.at(-1)?.value==null?'—':format('average',now.at(-1).value)],
      ['Diferença entre média e mediana','Valor absoluto',average==null||median==null?'—':format('average',Math.abs(average-median))],
      ['Faixa com mais despesas',concentrated?.name||'—',number.format(concentrated?.count||0)+' despesas'],
    ].map(([labelText,name,valueText])=>'<article class="spot-insight"><span>'+labelText+'</span><b>'+esc(name)+'</b><strong>'+esc(valueText)+'</strong></article>').join('');
  }
  if(key==='reports'){
    const currentStatus=new Map(groups(current,'status','reports').map(g=>[g.name,g.value]));
    const previousStatus=new Map(groups(previous,'status','reports').map(g=>[g.name,g.value]));
    const currentTypes=groups(current,'type','reports').sort((a,b)=>b.value-a.value);
    const previousTypes=new Map(groups(previous,'type','reports').map(g=>[g.name,g.value]));
    const leadingType=currentTypes[0];
    return '<h3>Panorama operacional</h3><p class="spot-aside-copy">Contagem distinta de relatórios na seleção, sem somar linhas de despesas.</p>'+statuses.map(status=>{
      const now=currentStatus.get(status)||0, before=hasComparison?previousStatus.get(status)||0:null;
      return '<div class="spot-status-row"><span>'+esc(status)+'</span><b>'+number.format(now)+'</b><small>'+ (before==null?'—':(now-before>=0?'+':'−')+number.format(Math.abs(now-before))+' vs. comparação')+'</small></div>';
    }).join('')+'<div class="spot-neutral"><span>Tipo mais frequente</span><b>'+esc(leadingType?.name||'—')+'</b><small>'+number.format(leadingType?.value||0)+' relatórios'+(hasComparison&&leadingType?' · '+(leadingType.value-(previousTypes.get(leadingType.name)||0)>=0?'+':'−')+number.format(Math.abs(leadingType.value-(previousTypes.get(leadingType.name)||0)))+' vs. comparação':'')+'</small></div>';
  }
  if(key==='km'){
    const traveled=current.filter(r=>r.km>0), tech=groups(traveled,'tech','km').sort((a,b)=>b.value-a.value)[0], regions=groups(traveled,'state','km').sort((a,b)=>b.value-a.value)[0];
    return '<h3>Perfil de deslocamento</h3><p class="spot-aside-copy">Médias consideram apenas relatórios com quilometragem registrada.</p>'+[
      ['Maior distância por técnico',tech?.name||'—',tech?format('km',tech.value):'—'],
      ['Estado com maior distância',regions?.name?label(regions.name):'—',regions?format('km',regions.value):'—'],
      ['Distância média por relatório',format('kmAvg',value(traveled,'kmAvg')),number.format(value(traveled,'reports'))+' relatórios com deslocamento'],
    ].map(([labelText,name,valueText])=>'<article class="spot-insight"><span>'+labelText+'</span><b>'+esc(name)+'</b><strong>'+esc(valueText)+'</strong></article>').join('');
  }
  return '<h3>Contexto</h3><p class="spot-aside-copy">'+esc(metrics[key]?.description||'Exploração da seleção atual.')+'</p>';
}
function renderSpot(){
  const root=$('spotlight');
  if(!state.spot){dispose(root);root.replaceChildren();root.hidden=true;return}
  const k=state.spot, overview=state.page==='overview'&&!!spotChoices[k], spotKey=k+':'+overview, newSpot=root.dataset.metric!==spotKey||root.hidden;
  const dimensionsForSpot=spotChoices[k]||{date:'Tempo',category:'Categoria',client:'Cliente',tech:'Técnico',state:'Estado'};
  if(newSpot){
    if(!Object.hasOwn(dimensionsForSpot,state.spotDimension))state.spotDimension=Object.keys(dimensionsForSpot)[0];
    dispose(root);root.dataset.metric=spotKey;root.hidden=false;
    root.innerHTML='<section id="spot-card" class="panel spotlight-card" aria-labelledby="spot-title"><header class="panel-head"><div><h2 id="spot-title">Exploração · '+esc(names(k))+'</h2><p>'+esc(metrics[k]?.description||'Exploração contextual da seleção.')+'</p><small class="spot-period" id="spot-period"></small></div><div class="spot-tools">'+field('Análise','spot-dim',dimensionsForSpot,state.spotDimension)+btn('spot-records-current','list','Consultar atual',true)+btn('spot-records-previous','list-restart','Consultar comparação',true)+btn('spot-close','x','Fechar exploração')+'</div></header><div class="panel-body"><div class="spot-summary" id="spot-minis"></div><div class="spot-layout"><section class="spot-main"><div class="spot-chart-heading"><h3 id="spot-chart-title"></h3><span class="spot-direction-key" id="spot-direction-key" hidden><i class="reduction">Redução</i><i>Zero</i><i class="increase">Aumento</i></span></div><div id="spot-no-comparison" class="spot-no-comparison" hidden>Ative uma comparação nos filtros globais para calcular variações. Nenhuma diferença é estimada sem período comparativo.</div>'+chartNode('spot-chart')+'</section><aside class="spot-aside" id="spot-insights"></aside></div></div></section>';
    placeSpot();
    controls({'spot-dim':'spotDimension'},(key,val)=>{state[key]=val;renderSpot();icons()});
  }
  const hasComparison=state.compare!=='none'&&Boolean(previousDates), summary=metricComparison(current,previous,k,hasComparison), variations=k==='total'&&hasComparison?expenseCategoryVariations(current,previous):[];
  const compareRecords=root.querySelector('[data-action="spot-records-previous"]');
  compareRecords.disabled=!hasComparison;
  compareRecords.title=hasComparison?'Consultar registros do período comparativo':'Nenhum período comparativo selecionado';
  const comparisonText=summary.delta==null?'Sem comparação':format(k,summary.delta)+(summary.percent==null?'':' · '+(summary.percent>=0?'+':'−')+number.format(Math.abs(summary.percent))+'%');
  $('spot-period').textContent=spotPeriodText();
  const minis=k==='average'?[spotMini('Média atual',format(k,summary.current)),spotMini('Média comparativa',format(k,summary.previous)),spotMini('Mediana atual',format('median',value(current,'median'))),spotMini('Despesas consideradas',number.format(current.length))]:
    k==='reports'?[spotMini('Relatórios atuais',number.format(summary.current)),spotMini('Relatórios comparativos',hasComparison?number.format(summary.previous):'—'),spotMini('Variação',comparisonText),spotMini('Em conferência',number.format(value(current.filter(r=>r.status===statuses[1]),'reports')))]:
    k==='km'?[spotMini('Distância atual',format('km',summary.current)),spotMini('Distância comparativa',hasComparison?format('km',summary.previous):'—'),spotMini('Diferença',comparisonText),spotMini('Com deslocamento',number.format(value(current.filter(r=>r.km>0),'reports'))+' relatórios')]:
    [spotMini('Valor atual',format(k,summary.current)),spotMini('Valor comparativo',hasComparison?format(k,summary.previous):'—'),spotMini('Diferença',comparisonText),spotMini('Aprovado no período',format('approved',value(current,'approved')))];
  $('spot-minis').innerHTML=minis.join('');
  if(newSpot)animate('#spot-minis .spot-mini',{stagger:prefs.stagger/1000});
  const chartTitle=k==='total'&&state.spotDimension==='delta'?'Variação de despesas por categoria':dimensionsForSpot[state.spotDimension]||names(k);
  $('spot-chart-title').textContent=chartTitle;
  $('spot-no-comparison').hidden=!(k==='total'&&state.spotDimension==='delta'&&!hasComparison);
  $('spot-direction-key').hidden=!(k==='total'&&state.spotDimension==='delta'&&hasComparison);
  $('spot-insights').innerHTML=spotInsights(k,hasComparison,variations);
  if(state.spotDimension==='date'){
    if(k==='total'||k==='average'||k==='reports'||k==='km'){
      const now=k==='km'?current.filter(r=>r.km>0):current, before=k==='km'?previous.filter(r=>r.km>0):previous;
      trend('spot-chart',alignedTrend(now,hasComparison?before:[],k,state.grain,...crossRange(),hasComparison?previousDates:null),k,{onPick:g=>chooseRange([g],'Métrica')});
    }else chart('spot-chart',null);
  }
  else if(state.spotDimension==='distribution'){
    if(current.length)histogram('spot-chart',current,g=>openContext(g.rows,'Faixa de valores · '+g.name,'count'));
    else chart('spot-chart',null);
  }else if(state.spotDimension==='delta'){
    if(hasComparison)divergentBars('spot-chart',variations,{style:chartStyle('spot-chart','divergent'),onPick:item=>pickGroup({name:item.name},'category','Variação de despesas')});
    else chart('spot-chart',null);
  }else{
    const source=state.spotDimension==='km'||k==='km'?current.filter(r=>r.km>0):current;
    const metric=k==='reports'?'reports':k==='average'?'average':k==='km'?'km':k;
    const referenceSource=state.spotDimension==='km'||k==='km'?previous.filter(r=>r.km>0):previous;
    const reference=hasComparison?new Map(groups(referenceSource,state.spotDimension,metric).map(group=>[group.name,group.value])):null;
    const chartGroups=groups(source,state.spotDimension,metric).slice(0,12);
    grouped('spot-chart',chartGroups,metric,'ranking',label,g=>pickGroup(g,state.spotDimension,'Exploração · '+names(k)),
      {reference,max:Math.max(1,...chartGroups.map(group=>group.value||0),...(reference?[...reference.values()]:[]))*1.08});
  }
  placeSpot();
  requestAnimationFrame(resizeSpotChart);
}

const geoMetrics=['total','tripAvg','visits','clients','techs','km','hotel','food'];
const choices=(keys)=>Object.fromEntries(keys.map(k=>[k,names(k)]));
function territory(){
  return '<section class="panel" id="territory"><header class="panel-head"><div><h2>Inteligência territorial</h2><p>Brasil · Malhas do IBGE</p></div>'+btn('geo-records','list','Consultar registros')+'</header>'+
    '<div class="map-body"><div><div class="geo-path" id="geo-path"></div>'+chartNode('geo-chart','map-canvas')+
    '<div class="geo-legend"><span>Sem dados</span><span>Inclui valor zero</span></div></div><aside class="map-aside"><div class="map-controls" id="map-controls"></div><div id="geo-aside"></div></aside></div></section>';
}
function geoControls(){
  const {state:s,city,metric,mode}=state.geo;
  const controlsNode=$('map-controls');
  controlsNode.querySelectorAll('select').forEach(x=>x.tomselect?.destroy());
  controlsNode.innerHTML=field('Estado','geo-state',{'':'Brasil',...Object.fromEntries(geo.map(n=>[n[0],n[2]]))},s)+
    field('Município','geo-city',{'':'Todos os municípios',...Object.fromEntries((cityByState[s]||[]).map(c=>[c[0],c[1]]))},city)+
    field('Métrica','geo-metric',choices(financeReady?geoMetrics:geoMetrics.filter(k=>['km','reports','visits','clients','techs'].includes(k))),metric)+field('Exibição','geo-mode',{fill:'Intensidade',circles:'Círculos'},mode);
  makeTom($('geo-city'),{allowEmptyOption:true,maxOptions:100});if(!s)$('geo-city').tomselect.disable();
  controls({'geo-state':'state','geo-city':'city','geo-metric':'metric','geo-mode':'mode'},(k,v)=>{
    state.geo[k]=v;
    if(k==='state'){state.geo.city='';geoControls();}
    refreshMap(k==='state');
  });
}
const mapPromise=new Map();
const mapDocs=new Map();
function getMesh(s){
  const name=s||'br';
  if(!mapPromise.has(name))mapPromise.set(name,fetch(geoAsset(name+'.json')).then(r=>{
    if(!r.ok)throw new Error('Malha indisponível');
    return r.json();
  }).then(doc=>{echarts.registerMap('ibge-'+name,doc);mapDocs.set(name,doc);return doc}).catch(e=>{mapPromise.delete(name);throw e}));
  return mapPromise.get(name);
}
function geoScope(){
  const {state:s,city}=state.geo;
  return current.filter(r=>(!s||r.state===s)&&(!city||r.city===city));
}
function ranking(g,k,cmd,territorial=false,ref=new Map()){
  if(!g.length)return '<p class="meta">Nenhum registro nesta seleção.</p>';
  const v=territorial?visual('territory','horizontal'):null, style=v?.style.style||'classic',bullet=style==='bullet';
  const highest=Math.max(1,...g.map(x=>x.value),...(bullet?g.map(x=>ref.get(x.name)||0):[]));
  return '<ol class="rank rank-'+style+'" style="--rank-color:'+(v?.color||'var(--accent)')+';--rank-fade:'+alpha(v?.color||'#5578ed',1-(v?.style.gradient||0)*.75)+'">'+g.map((p,i)=>{
    const target=bullet?ref.get(p.name):null;
    return '<li><button data-action="'+cmd+'" data-index="'+i+'"'+(target==null?'':' title="Período comparado: '+esc(format(k,target))+'"')+'><small>'+String(i+1).padStart(2,'0')+'</small><strong>'+
      esc(label(p.name))+'</strong><span>'+esc(format(k,p.value))+'</span><span class="rank-rail"><span class="track" style="width:'+Math.max(0,100*p.value/highest)+'%"></span>'+
      (target==null?'':'<span class="rank-reference" style="left:'+100*target/highest+'%"></span>')+'</span></button></li>';
  }).join('')+'</ol>'+(bullet&&g.some(p=>ref.has(p.name))?'<p class="meta rank-key">│ Período comparado</p>':'');
}
function geoPick(code){
  if(!state.geo.state){state.geo.state=code;state.geo.city=''}
  else state.geo.city=state.geo.city===code?'':code;
  geoControls();refreshMap(true);
}
function stateLens(node,code){
  const instance=echarts.getInstanceByDom(node);
  const feature=mapDocs.get('br')?.features.find(f=>f.properties.name===code);
  if(!instance||!feature)return null;
  const coords=feature.geometry.coordinates.flat(feature.geometry.type==='Polygon'?1:2);
  const bounds=coords.reduce(([w,s,e,n],[x,y])=>[Math.min(x,w),Math.min(y,s),Math.max(x,e),Math.max(y,n)],[Infinity,Infinity,-Infinity,-Infinity]);
  const finder=instance.getOption().geo?.length?{geoIndex:0}:{seriesIndex:0};
  const a=instance.convertToPixel(finder,bounds.slice(0,2)),b=instance.convertToPixel(finder,bounds.slice(2));
  if(!a||!b||![...a,...b].every(Number.isFinite))return null;
  const w=node.clientWidth,h=node.clientHeight;
  const scale=Math.max(1.25,Math.min(9,.86*w/Math.max(1,Math.abs(b[0]-a[0])),.86*h/Math.max(1,Math.abs(b[1]-a[1]))));
  return {scale,x:w/2-scale*(a[0]+b[0])/2,y:.48*h-scale*(a[1]+b[1])/2};
}
function moveCamera(layer,props,duration=.63){
  return new Promise(resolve=>gsap.to(layer,{...props,duration,ease:'power2.inOut',onComplete:resolve,onInterrupt:resolve}));
}
async function refreshMap(animateMap=false){
  const node=$('geo-chart');if(!node)return;
  const job=++mapJob;const {state:s,city,metric,mode,applied}=state.geo;
  const old=node.dataset.mapState, started=node.firstElementChild;
  if(started&&window.gsap){gsap.killTweensOf(started);gsap.set(started,{clearProps:'transform,transformOrigin,opacity'})}
  delete node.dataset.motionStage;
  const geoRows=geoScope();
  $('geo-path').innerHTML='<button data-action="geo-reset">Brasil</button>'+(s?icon('chevron-right')+'<button data-action="geo-clear-city">'+esc(label(s))+'</button>':'')+(city?icon('chevron-right')+esc(label(city)):'');
  const ranked=groups(geoRows,s?'city':'state',metric).slice(0,6);
  const clients=city?groups(geoRows,'client','visits').slice(0,4):[];
  const techs=city?groups(geoRows,'tech','visits').slice(0,4):[];
  const reference=(dim,k)=>new Map(groups(previous.filter(r=>(!s||r.state===s)&&(!city||r.city===city)),dim,k).map(g=>[g.name,g.value]));
  $('geo-aside').innerHTML='<h3>'+esc(city?label(city):s?label(s):'Brasil')+'</h3>'+
    '<div class="mini-grid">'+(financeReady?['visits','clients','techs','total','tripAvg','km']:['visits','clients','techs','km']).map(k=>'<div class="mini"><span>'+esc(names(k))+'</span><strong>'+esc(format(k,value(geoRows,k)))+'</strong></div>').join('')+'</div>'+
    (city?'<div class="municipal-ranks"><div><h3>Clientes visitados</h3>'+ranking(clients,'visits','geo-clients',true,reference('client','visits'))+'</div><div><h3>Técnicos em campo</h3>'+ranking(techs,'visits','geo-techs',true,reference('tech','visits'))+'</div></div>':
      '<div class="analysis-bar"><h3>Principais '+(s?'municípios':'estados')+'</h3></div>'+ranking(ranked,metric,'geo-rank-pick',true,reference(s?'city':'state',metric)))+
    '<div class="geo-apply-block"><p class="meta">'+(applied?'Aplicado ao dashboard · '+esc(label(applied.city||applied.state)):'Exploração local · filtros globais preservados')+'</p>'+
    '<div class="analysis-bar">'+(s?btn('geo-apply','filter','Aplicar ao dashboard',true):'')+(applied?btn('geo-unapply','x','Limpar',true):'')+'</div></div>';
  action('geo-rank-pick',e=>{
    const g=ranked[+e.dataset.index];if(!g)return;
    geoPick(g.name);
  });
  action('geo-clients',e=>{const r=clients[+e.dataset.index];openContext(r.rows,'Visitas · '+label(r.name),'visits','visit',{client:[r.name]})});
  action('geo-techs',e=>{const r=techs[+e.dataset.index];openContext(r.rows,'Visitas · '+label(r.name),'visits','visit',{tech:[r.name]})});
  if(!started&&!mapPromise.has(s||'br'))node.innerHTML='<div class="skeleton skeleton-main" role="status" aria-label="Carregando malha"></div>';
  const mesh=getMesh(s);
  const zoomIn=animateMap&&motion()&&old===''&&s&&started;
  const zoomOut=animateMap&&motion()&&old&&s==='';
  node.setAttribute('aria-busy','true');icons();
  try{
    const lens=zoomIn?stateLens(node,s):null;
    if(lens){
      node.dataset.motionStage='zoom-in';
      const instance=echarts.getInstanceByDom(node);
      instance.dispatchAction({type:'highlight',name:s});
      gsap.set(started,{transformOrigin:'0 0'});
    }
    await during(node,'Carregando mapa',()=>Promise.all([mesh,lens?moveCamera(started,lens):null]));
    if(job!==mapJob||$('geo-chart')!==node)return;
    if(started&&window.gsap)gsap.set(started,{clearProps:'transform,transformOrigin,opacity'});
    const group=new Map(groups(current,s?'city':'state',metric).map(x=>[x.name,x.value]));
    const items=s?(cityByState[s]||[]):geo.map(([code,,name,lon,lat])=>[code,name,lon,lat]);
    mapChart('geo-chart','ibge-'+(s||'br'),items.map(([code,n,lon,lat])=>({code,label:n,lon,lat,value:group.get(code)??null})),city,mode,metric,code=>{
      if(state.geo.state===s)geoPick(code);
    });
    node.dataset.mapState=s;
    const layer=node.firstElementChild;
    if(zoomOut){
      const reverse=stateLens(node,old);
      if(reverse){
        node.dataset.motionStage='zoom-out';
        gsap.set(layer,{...reverse,transformOrigin:'0 0'});
        await moveCamera(layer,{scale:1,x:0,y:0,clearProps:'transform,transformOrigin'});
      }
    }else if(lens){
      node.dataset.motionStage='reveal';
      gsap.fromTo(layer,{opacity:.8},{opacity:1,duration:.22,clearProps:'opacity'});
    }
  }catch(error){
    if(job===mapJob&&$('geo-chart')===node){
      console.error('Malha territorial:',error);
      dispose(node);node.innerHTML='<div class="chart-empty"><div>Malha indisponível.<br>'+btn('geo-retry','refresh-cw','Tentar novamente',true)+'</div></div>';
      delete node.dataset.mapState;
    }
  }
  if(job===mapJob&&$('geo-chart')===node){
    node.setAttribute('aria-busy','false');
    if(node.dataset.motionStage!=='reveal')delete node.dataset.motionStage;
  }
  icons();
}

const rowColumns={id:'Despesa',identifier:'Identificador',source:'Origem',modality:'Modalidade',report:'Relatório',trip:'Viagem',visit:'Visita',date:'Início do relatório',client:'Cliente',tech:'Técnico',category:'Categoria de despesa',city:'Município',status:'Status',type:'Tipo de relatório',payer:'Pagamento',km:'KM',cents:'Solicitado na seleção',approvedCents:'Aprovado',removedCents:'Removido'};
const sortRows=(r,k,dir)=>[...r].sort((a,b)=>(typeof a[k]==='number'?a[k]-b[k]:String(a[k]).localeCompare(b[k]))*dir);
let recordState=null;
function openRecords(data,title,metric='total',kind='id',context=null){
  if(!financeReady)return;
  if(metric==='hotel'||metric==='food')data=data.filter(r=>r.category===(metric==='hotel'?'Hospedagem':'Alimentação'));
  recordState={data,title,metric,kind,context,filters:{},search:'',page:0,sort:'date',dir:-1};
  const dialog=$('records');renderRecords(true);
  if(!dialog.open)dialog.showModal();
}
const financeMeasures={requested:'Solicitado',approved:'Aprovado',removed:'Removido',undecided:'Sem decisão final',
  corporateCost:'Custo empresarial',companyPaid:'Pago diretamente pela empresa',
  employeeReimbursement:'Reembolso ao colaborador',advance:'Adiantamento informado'};
const financeDimensions={source:'Origem',modality:'Modalidade',category:'Categoria',client:'Cliente',tech:'Colaborador',company:'Empresa',area:'Área',center:'Centro de custo',payer:'Pagador',beneficiary:'Beneficiário'};
function financeAmount(source,measure){
  return financialTotals(source)[measure]||0;
}
const financeMoney=cents=>format('total',cents);
function openFinanceRecords(source,title,measure='requested',parent=null){
  openRecords(source,title,'total','id',{...recordConfigs.id,inherited:inheritedContext({}),kind:'id'});
  recordState.finance={measure,parent};
  renderRecords(true);
}
function openFinanceReport(report){
  const parent=recordState, subset=parent.data.filter(row=>row.report===report);
  openFinanceRecords(subset,'Relatório de origem · '+reportNo(report),parent.finance.measure,parent);
}
const recordConfigs={
  id:{columns:['id','date','report','category','tech','client','payer','cents','approvedCents','removedCents'],local:['category','payer']},
  report:{columns:['report','date','client','tech','type','status','cents','km'],local:['status','type']},
  km:{columns:['id','report','date','tech','city','km'],local:['tech','city']},
  visit:{columns:['visit','report','date','client','tech','city'],local:['client','tech']},
};
function inheritedContext(extra){
  const description=[rangeText(...crossRange())+' · '+dateRef];
  for(const [k,values] of Object.entries(state.filters))if(values.length)description.push(dimensions[k]+': '+values.map(label).join(', '));
  for(const [k,[a,b]] of Object.entries(state.ranges)){
    const val=x=>x==null?'':format(k==='reportCents'?'total':'km',x);
    description.push(rangeLabels[k]+': '+[a==null?'':'≥ '+val(a),b==null?'':'≤ '+val(b)].filter(Boolean).join(' / '));
  }
  for(const [k,selection] of Object.entries(state.cross))description.push(selection.source+' · '+dimensions[k]+': '+label(selection.value));
  for(const [k,v] of Object.entries(state.geo.applied||{}))description.push('Mapa · '+dimensions[k]+': '+label(v));
  for(const [k,values] of Object.entries(extra))description.push('Local · '+dimensions[k]+': '+values.map(label).join(', '));
  return description;
}
function openContext(data,title,metric='total',kind='id',localFilters={}){
  if(kind==='km')data=data.filter(r=>r.km>0);
  openRecords(data,title,metric,kind==='km'?'id':kind,{...recordConfigs[kind],inherited:inheritedContext(localFilters),kind});
}
function renderRecords(initial=false){
  const a=recordState;
  if(initial){
    const selectors=a.context?a.context.local.map(k=>field(dimensions[k],'record-filter-'+k,{'':'Todos',...Object.fromEntries([...new Set(a.data.map(r=>r[k]))].sort((x,y)=>label(x).localeCompare(label(y))).map(v=>[v,label(v)]))},'')).join(''):
      field('Detalhamento','record-kind',{id:'Despesas',report:'Relatórios',trip:'Viagens',visit:'Visitas'},a.kind);
    $('records').innerHTML='<div class="panel-head"><div>'+(a.finance?.parent?btn('finance-records-back','arrow-left','Voltar à seleção'):'')+'<h2>'+esc(a.title)+'</h2><p>'+esc(a.finance?financeMeasures[a.finance.measure]:names(a.metric))+': <strong id="record-total"></strong></p></div>'+btn('close:records','x','Fechar')+'</div>'+
      (a.context?'<div class="inherited" aria-label="Filtros herdados">'+a.context.inherited.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>':'')+
      '<div class="analysis-bar"><label class="filter-field"><span>Buscar registros</span><input id="record-search" type="search" placeholder="Cliente, técnico, cidade ou ID"></label>'+
      selectors+'</div><div id="record-table"></div>';
    $('record-search').addEventListener('input',e=>{a.search=e.target.value.toLocaleLowerCase('pt-BR');a.page=0;renderRecords()});
    $('record-kind')?.addEventListener('change',e=>{a.kind=e.target.value;a.page=0;renderRecords()});
    for(const k of a.context?.local||[])$('record-filter-'+k).addEventListener('change',e=>{a.filters[k]=e.target.value;a.page=0;renderRecords()});
  }
  const rows=a.data.filter(r=>Object.entries(a.filters).every(([k,v])=>!v||r[k]===v)&&(!a.search||
    [r.id,reportNo(r.report),r.report,r.client,r.tech,label(r.city),r.category,r.status,r.type].some(v=>String(v).toLocaleLowerCase('pt-BR').includes(a.search))));
  const visible=a.kind==='id'?rows:groups(rows,a.kind,'total').map(g=>({...g.rows[0],cents:g.value,km:value(g.rows,'km'),detail:g.rows}));
  const sorted=sortRows(visible,a.sort,a.dir),max=Math.max(0,Math.ceil(sorted.length/20)-1);
  a.page=Math.min(a.page,max);
  const keys=a.context?.columns||[a.kind,'date','client','tech',...(a.kind==='id'?['category','payer']:['status']),'city','km','cents'];
  const cell=(r,k)=>['cents','approvedCents','removedCents'].includes(k)?format('total',r[k]):k==='report'?reportNo(r.report):k==='city'?label(r.city):k==='date'?niceDate(r.date):k==='km'?number.format(r.km):r[k];
  $('record-total').textContent=a.finance?financeMoney(financeAmount(rows,a.finance.measure)):format(a.metric,value(rows,a.metric));
  $('record-table').innerHTML='<div class="table-wrap" tabindex="0"><table class="data-table"><thead><tr>'+keys.map(k=>'<th aria-sort="'+(a.sort===k?(a.dir===1?'ascending':'descending'):'none')+'"><button data-action="record-sort" data-key="'+k+'">'+rowColumns[k]+(a.sort===k?(a.dir===1?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+
    sorted.slice(a.page*20,a.page*20+20).map((r,i)=>'<tr>'+keys.map((k,j)=>'<td>'+(a.finance&&k==='report'?'<button class="link-button" data-action="finance-report" data-report="'+esc(r.report)+'">'+esc(cell(r,k))+'</button>':j===0&&r.detail?'<button class="link-button" data-action="record-detail" data-index="'+i+'">#'+esc(cell(r,k))+'</button>':esc(cell(r,k)))+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div>'+(sorted.length?'':'<div class="chart-empty">Nenhum registro encontrado.</div>')+
    '<div class="pager"><span>'+number.format(sorted.length)+' registros · Página '+(a.page+1)+'/'+(max+1)+'</span><div class="tools">'+btn('record-prev','chevron-left','Página anterior')+btn('record-next','chevron-right','Próxima página')+'</div></div>';
  a.details=sorted.slice(a.page*20,a.page*20+20);a.max=max;
  $('record-table').querySelector('[data-action=record-prev]').disabled=a.page===0;
  $('record-table').querySelector('[data-action=record-next]').disabled=a.page===max;
  if(a.finance?.parent)action('finance-records-back',()=>{recordState=a.finance.parent;renderRecords(true)});
  if(a.finance)action('finance-report',el=>openFinanceReport(Number(el.dataset.report)));
  icons();
}

const presetsAnalysis={
  cuts:['Onde há mais cortes por categoria e empresa?',{metric:'removed',dimension:'category',secondary:'company',kind:'heatmap'}],
  costs:['Como evoluíram os valores solicitados e aprovados?',{metric:'total',metrics:['total','approved'],dimension:'date',kind:'bar',grain:'month'}],
  hotel:['Quanto gastamos com hospedagem?',{metric:'hotel',dimension:'date',kind:'area',grain:'month'}],
  clients:['Quais clientes concentram os maiores custos?',{metric:'total',dimension:'client',kind:'ranking'}],
  visits:['Qual técnico realizou mais visitas?',{metric:'visits',dimension:'tech',kind:'ranking'}],
  food:['Qual o valor médio de alimentação por estado?',{metric:'average',dimension:'state',kind:'ranking',filters:{category:['Alimentação']}}],
  company:['Quanto foi pago pela empresa?',{metric:'total',dimension:'company',kind:'bar',filters:{payer:['Empresa']}}],
  cities:['Quais cidades têm o maior custo médio por viagem?',{metric:'tripAvg',dimension:'city',kind:'ranking'}],
};
const analysisDefaults={metric:'total',dimension:'category',secondary:'',grain:'month',kind:'bar',compare:'global',filters:{}};
const metricFamilies={total:'money-total',approved:'money-total',removed:'money-total',corporateCost:'money-total',companyPaid:'money-total',employeeReimbursement:'money-total',advance:'money-total',hotel:'money-total',food:'money-total',average:'money-per-expense',median:'money-per-expense',reportAvg:'money-per-report',tripAvg:'money-per-trip',count:'expense-count',reports:'report-count',trips:'trip-count',visits:'visit-count',clients:'client-count',techs:'tech-count',km:'distance-total',kmAvg:'distance-average',perKm:'rate'};
const selectedMetrics=a=>[...new Set([a.metric,...(a.metrics||[])])].filter(key=>metrics[key]&&metricFamilies[key]===metricFamilies[a.metric]);
function explorer(){
  return '<section class="explorer-studio"><header class="explorer-masthead"><div><span class="finance-eyebrow">INTELIGÊNCIA · EXPLORADOR</span><h2>Mesa de análise</h2><p></p></div><div class="office-tools"><button class="button" type="button" data-action="library-toggle" aria-expanded="false" aria-controls="library-panel">Biblioteca de análises</button><button class="button" type="button" data-action="analysis-new">'+icon('plus')+' Nova análise</button></div></header><section class="explorer-discovery" id="library-panel" hidden><div class="explorer-library"><header><div><span class="finance-eyebrow">PONTOS DE PARTIDA</span><h3>Explore uma pergunta</h3></div><label class="explorer-search"><i data-lucide="search"></i><span class="visually-hidden">Buscar métricas</span><input type="search" id="metric-search" placeholder="Métrica, dimensão ou pergunta"></label></header><div id="catalog" class="explorer-suggestions"></div></div><aside class="explorer-saved"><span class="finance-eyebrow">SUA BIBLIOTECA</span><h3>Recentes e salvas</h3><div id="analysis-library"></div></aside></section><section class="explorer-builder"><header class="explorer-builder-head"><div><span class="finance-eyebrow">CONSTRUTOR ANALÍTICO</span><h3 id="analysis-title">Explore o recorte atual</h3><p>O resultado herda filtros globais; filtros locais só afetam esta análise.</p></div><label class="explorer-name"><span class="visually-hidden">Nome da análise</span><input id="analysis-name" maxlength="60" placeholder="Nomeie sua análise"></label></header><div id="analysis-controls"></div><div class="explorer-gallery-heading"><span>Como visualizar</span><small>Representações compatíveis com esta métrica</small></div><div id="analysis-gallery" class="explorer-gallery"></div><div id="analysis-lens" class="explorer-lens"></div><section class="explorer-result panel"><div id="analysis-chart" class="chart big"></div><div id="analysis-results"></div></section></section><footer class="explorer-provenance">Valores em centavos e comparações no mesmo recorte. Médias e contagens distintas mantêm seus próprios denominadores; não são somadas como partes de um todo.</footer></section>';
}
function renderCatalog(){
  const q=$('metric-search').value.trim().toLowerCase();
  const suggested=Object.entries(presetsAnalysis).filter(([,item])=>(item[0]+' '+item[1].metric+' '+item[1].dimension).toLowerCase().includes(q));
  const metricMatches=Object.values(metrics).filter(m=>(m.label+' '+m.description+' '+m.section).toLowerCase().includes(q));
  $('catalog').innerHTML=suggested.map(([key,[title,config]])=>'<button class="explorer-suggestion" data-action="analysis-question" data-key="'+key+'"><span>'+icon('sparkles')+'</span><b>'+esc(title)+'</b><small>'+esc(dimensions[config.dimension])+' · '+esc(metrics[config.metric].label)+'</small>'+icon('arrow-up-right')+'</button>').join('')+
    (metricMatches.length?'<div class="explorer-catalog-heading">Métricas e indicadores <small>'+metricMatches.length+' disponíveis</small></div>':'')+
    metricMatches.map(m=>'<button class="explorer-metric" data-action="analysis-metric-pick" data-key="'+m.key+'"><span><b>'+esc(m.label)+'</b><small>'+esc(m.section)+' · '+esc(m.description)+'</small></span>'+icon('plus')+'</button>').join('')||'<p class="meta">Nenhuma métrica ou pergunta encontrada.</p>';
}
function rememberAnalysis(name,config){
  if(!name)return;
  local.set('analysis-recent',[{name,config:{...config,filters:{...(config.filters||{})}}},...local.get('analysis-recent',[]).filter(item=>item.name!==name)].slice(0,5));
}
function renderAnalysisLibrary(){
  const saved=local.get('analyses',[]),recent=local.get('analysis-recent',[]);
  $('analysis-library').innerHTML=[...recent.map((item,index)=>({...item,recent:true,index})),...saved.map((item,index)=>({...item,index}))].slice(0,7).map(item=>'<button class="explorer-library-item" data-action="'+(item.recent?'analysis-recent':'analysis-open')+'" data-index="'+item.index+'"><span>'+icon(item.recent?'clock-3':'bookmark')+'</span><span><b>'+esc(item.name)+'</b><small>'+esc(dimensions[item.config.dimension])+' · '+esc(metrics[item.config.metric].label)+'</small></span>'+icon('arrow-up-right')+'</button>').join('')||'<p class="explorer-library-empty">Análises recentes e salvas aparecem aqui.</p>';
}
const chartDescriptions={bar:'Comparar grupos',ranking:'Ordenar valores',line:'Evoluir no tempo',area:'Destacar volume',donut:'Partes do total',treemap:'Concentração',heatmap:'Intensidade',scatter:'Relação entre grupos',table:'Ler e comparar valores'};
const chartIcons={bar:'chart-no-axes-column-increasing',ranking:'list-ordered',line:'chart-no-axes-combined',area:'chart-area',donut:'chart-pie',treemap:'blocks',heatmap:'grid-3x3',scatter:'chart-scatter',table:'table-2'};
function analysisSetup(){
  const a=state.explorer;
  const chosenMetrics=selectedMetrics(a);
  const nameLabel=$('analysis-name')?.closest('.explorer-name');
  if(nameLabel&&!nameLabel.parentElement.classList.contains('explorer-builder-actions')){
    const actionGroup=document.createElement('div');actionGroup.className='explorer-builder-actions';
    const saveActions=document.createElement('div');saveActions.className='explorer-save-actions';
    nameLabel.replaceWith(actionGroup);actionGroup.append(nameLabel);
    saveActions.innerHTML='<button class="button" type="button" data-action="analysis-save" title="Salvar na biblioteca">'+icon('bookmark')+' Salvar</button><button class="button" type="button" data-action="analysis-duplicate" title="Criar uma cópia">'+icon('copy')+' Duplicar</button><button class="button explorer-delete" type="button" data-action="analysis-delete" title="Excluir da biblioteca">'+icon('trash-2')+'</button>';
    actionGroup.append(saveActions);
  }
  if($('analysis-name'))$('analysis-name').value=a.name||'';
  if(a.secondary===a.dimension)a.secondary='';
  const valid=chosenMetrics.length>1?['bar','heatmap','table']:allowedCharts(a.metric,a.dimension,a.secondary);
  if(!valid.includes(a.kind))a.kind=valid[0];
  $('analysis-title').textContent=a.name||'Explore o recorte atual';
  const compatibleMetrics=Object.fromEntries(Object.entries(metrics).filter(([key])=>metricFamilies[key]===metricFamilies[a.metric]&&!chosenMetrics.includes(key)).map(([key,item])=>[key,item.label]));
  $('analysis-controls').innerHTML='<div class="explorer-controls">'+field('Métrica','analysis-metric',metricOpts,a.metric)+field('Agrupamento','analysis-dimension',dimensions,a.dimension)+
    field('Segmentação','analysis-secondary',{'':'Sem segmentação',...Object.fromEntries(Object.entries(dimensions).filter(([k])=>k!==a.dimension&&k!=='date'))},a.secondary)+
    field('Granularidade','analysis-grain',grains,a.grain)+field('Comparação','analysis-compare',{global:'Filtros globais',prev:'Período anterior',year:'Ano anterior',none:'Não comparar'},a.compare)+'</div>'+
    '<div class="explorer-metric-tools">'+field('Adicionar métrica compatível','analysis-add-metric',{'':Object.keys(compatibleMetrics).length?'Escolha uma métrica':'Sem outras métricas compatíveis',...compatibleMetrics},'')+'<button class="button" type="button" data-action="analysis-metric-add" '+(!Object.keys(compatibleMetrics).length||a.secondary?'disabled':'')+'>'+icon('plus')+' Adicionar</button><div class="explorer-metric-chips">'+chosenMetrics.map((key,index)=>'<span class="explorer-metric-chip">'+esc(metrics[key].label)+(index?'<button type="button" aria-label="Remover '+esc(metrics[key].label)+'" data-action="analysis-metric-remove" data-metric="'+key+'">'+icon('x')+'</button>':'<small>base</small>')+'</span>').join('')+'</div></div>'+
    '<div class="explorer-local-filter">'+field('Dimensão local','analysis-local-dimension',dimensions,a.localDimension||'category')+field('Valor','analysis-local-value',{'':'Todos',...Object.fromEntries([...new Set(current.map(row=>row[a.localDimension||'category']).filter(Boolean))].sort((x,y)=>label(x).localeCompare(label(y))).map(value=>[value,label(value)]))},'')+'<button class="button" type="button" data-action="analysis-filter-add">'+icon('plus')+' Aplicar filtro local</button><div class="explorer-local-chips">'+Object.entries(a.filters||{}).flatMap(([key,values])=>values.map(value=>'<button class="chip cross" data-action="analysis-filter-remove" data-dimension="'+key+'" data-value="'+esc(value)+'">Local · '+esc(dimensions[key])+': '+esc(label(value))+' '+icon('x')+'</button>')).join('')+'</div></div>';
  $('analysis-grain').disabled=a.dimension!=='date';
  controls({'analysis-metric':'metric','analysis-dimension':'dimension','analysis-secondary':'secondary','analysis-grain':'grain','analysis-kind':'kind','analysis-compare':'compare'},(k,v)=>{
    a[k]=v;if(k==='metric')a.metrics=[v];if(k==='secondary'&&v)a.metrics=[a.metric];const focused='analysis-'+k;analysisSetup();$(focused)?.focus();drawAnalysis();icons();
  });
  controls({'analysis-local-dimension':'localDimension'},(k,v)=>{
    a[k]=v;analysisSetup();$('analysis-local-dimension').value=v;drawAnalysis();icons();
  });
  controls({'analysis-preset':'preset','analysis-saved':'saved'},(k,v)=>{
    if(!v)return;
    state.explorer={...analysisDefaults,...(k==='preset'?presetsAnalysis[v][1]:saved[+v]?.config)};
    analysisSetup();drawAnalysis();icons();
  });
  $('analysis-gallery').innerHTML=valid.map(kind=>'<button class="explorer-chart-option" type="button" data-action="analysis-chart-pick" data-kind="'+kind+'" aria-pressed="'+(a.kind===kind)+'"><span class="explorer-chart-icon">'+icon(chartIcons[kind]||'chart-no-axes-column-increasing')+'</span><b>'+chartNames[kind]+'</b><small>'+chartDescriptions[kind]+'</small></button>').join('');
  renderAnalysisLibrary();
}
function drawAnalysis({chartsOnly=false}={}){
  const a=state.explorer, sample=filtered(current,a.filters||{});
  const chosenMetrics=selectedMetrics(a),multiMetric=chosenMetrics.length>1;
  const compareMode=a.compare==='global'?state.compare:a.compare;
  const compareDates=comparison(...crossRange(),compareMode);
  const prior=compareDates&&state.sim!=='empty'?filtered(filtered(rows,scope,...compareDates,state.ranges),a.filters||{}):[];
  const collect=(data)=>multiMetric?chosenMetrics.flatMap(metric=>groups(data,a.dimension,metric,a.grain,'').map(group=>({...group,segment:metrics[metric].label,metricKey:metric}))):groups(data,a.dimension,a.metric,a.grain,a.secondary);
  const sampled=collect(sample), groupedData=sampled.slice(0,multiMetric?16*chosenMetrics.length:a.secondary?210:16);
  const priorGroups=new Map(collect(prior).map(g=>[JSON.stringify([g.name,g.segment]),g.value]));
  const priorSeries=!multiMetric&&a.dimension==='date'&&!a.secondary&&compareDates?alignedTrend(sample,prior,a.metric,a.grain,...crossRange(),compareDates):null;
  const compareFor=g=>priorSeries?priorSeries.before[priorSeries.now.findIndex(x=>x.name===g.name)]?.value:priorGroups.get(JSON.stringify([g.name,g.segment]));
  $('analysis-chart').hidden=a.kind==='table';
  if(a.kind==='table')dispose($('analysis-chart'));
  else if(!multiMetric&&a.dimension==='date'&&!a.secondary){
    trend('analysis-chart',priorSeries||alignedTrend(sample,[],a.metric,a.grain,...crossRange(),null),a.metric,{kind:a.kind,onPick:g=>chooseRange([g],'Explorador'),zoom:a.grain==='day'});
  }else if(a.kind==='scatter')scatter('analysis-chart',sampled,g=>pickGroup(g,a.dimension,'Explorador'),a.metric,label);
  else grouped('analysis-chart',groupedData,a.metric,a.kind,label,g=>multiMetric?openRecords(g.rows,label(g.name)+' · '+metrics[g.metricKey].label,g.metricKey):pickGroup(g,a.dimension,'Explorador',a.secondary),{nonStack:multiMetric});
  if(chartsOnly)return;
  const insights=[];
  for(const metric of chosenMetrics){
    const candidates=sampled.filter(g=>(g.metricKey||a.metric)===metric&&Number.isFinite(g.value));
    const peak=candidates.reduce((best,g)=>!best||g.value>best.value?g:best,null);
    if(peak)insights.push(['Maior valor',peak,metric,peak.value]);
    if(!multiMetric&&compareDates){
      const comparable=candidates.filter(g=>Number.isFinite(compareFor(g)));
      const delta=g=>g.value-compareFor(g);
      for(const sign of [1,-1]){
        const top=comparable.reduce((best,g)=>sign*delta(g)>(best?sign*delta(best):0)?g:best,null);
        if(top)insights.push([sign===1?'Maior aumento':'Maior queda',top,metric,delta(top)]);
      }
    }
  }
  $('analysis-lens').innerHTML=insights.map(([title,g,key,n],i)=>`<button type="button" data-action="lens-open" data-index="${i}">
    <small>${title} · ${esc(metrics[key].label)}</small><strong>${format(key,n)}</strong>
    <b>${esc(label(g.name))}${a.secondary?' · '+esc(label(g.segment)):''} ↗</b></button>`).join('');
  action('lens-open',e=>{
    const [,g,key]=insights[+e.dataset.index];
    openRecords(g.rows,label(g.name),key);
  });
  const groupCount=new Set(sampled.map(group=>group.name)).size;
  $('analysis-results').innerHTML='<div class="pager"><strong>'+(multiMetric?chosenMetrics.length+' métricas':format(a.metric,value(sample,a.metric)))+'</strong><span class="meta">'+number.format(groupCount)+' grupos'+(multiMetric?' · comparação sem empilhamento':'')+'</span>'+btn('analysis-records','list','Consultar registros',true)+'</div>'+
    '<div class="table-wrap" tabindex="0"><table class="data-table"><thead><tr><th>'+dimensions[a.dimension]+'</th>'+(a.secondary?'<th>'+dimensions[a.secondary]+'</th>':multiMetric?'<th>Métrica</th>':'')+'<th>'+(multiMetric?'Valor':names(a.metric))+'</th>'+(compareDates?'<th>Comparação</th>':'')+'</tr></thead><tbody>'+
    sampled.map((g,i)=>'<tr><td><button class="link-button" data-action="analysis-result" data-index="'+i+'">'+esc(label(g.name))+'</button></td>'+(a.secondary?'<td>'+esc(label(g.segment))+'</td>':multiMetric?'<td>'+esc(metrics[g.metricKey].label)+'</td>':'')+
    '<td>'+format(g.metricKey||a.metric,g.value)+'</td>'+(compareDates?'<td>'+format(g.metricKey||a.metric,compareFor(g))+'</td>':'')+'</tr>').join('')+'</tbody></table></div>'+(sampled.length?'':'<div class="chart-empty">Nenhum resultado encontrado.</div>');
  action('analysis-result',e=>{const g=sampled[+e.dataset.index];if(g)openRecords(g.rows,label(g.name)+(g.segment?' · '+label(g.segment):''),g.metricKey||a.metric)});
  action('analysis-records',()=>openRecords(sample,'Explorador · '+names(a.metric),a.metric));
}

const comparisons={global:'Igual aos filtros globais',prev:'Período anterior',year:'Ano anterior',none:'Não comparar'};
const allCategories=Object.fromEntries(categories.map(x=>[x,x]));
const overviewOptions={
  evolution:{metric:'total',grain:'week',category:'',compare:'global',style:'area'},
  category:{metric:'average'},
  cost:{dimension:'type',grain:'month'},
  volume:{segment:'',grain:'month',compare:'global'},
  km:{metric:'km',dimension:'date',grain:'month',compare:'global'},
};
const draftKey='drafts-v2';
const dateRef='Data de início do relatório';
const reportNo=n=>typeof n==='string'?n:n<0?'Rascunho #'+(-n):'RV-'+String(n).padStart(4,'0');
const dashboardDonut=(id)=>'<div class="overview-donut"><div class="donut-ring">'+chartNode(id)+'<div class="donut-center" id="'+id+'-center"></div></div><div id="'+id+'-legend" class="donut-legend"></div></div>';
const overviewButtons=id=>btn('records:'+id,'list','Consultar registros')+btn('expand:'+id,'maximize-2','Ampliar gráfico');
const overviewControls=id=>'<div class="overview-controls" id="'+id+'-controls"></div>';
const overviewGraph=(id,title)=>panel(id+'-panel',title,'',overviewControls(id)+chartNode(id,'overview-canvas'),
  overviewButtons(id));
function overviewMarkup(){
  return '<div class="grid overview-line recent-line">'+panel('recent-panel','Relatórios recentes','Últimos oito da seleção',
    '<div id="recent"></div>',(!integrated||allowed.travel_create||allowed.casual_create||allowed.partners_create?btn('new-draft','plus','Novo relatório',true):'')+btn('recent-records','list','Ver todos os relatórios'))+
    panel('report-status-panel','Status dos relatórios','Relatórios distintos na seleção',dashboardDonut('report-status'),overviewButtons('report-status'))+'</div>'+
    '<div class="grid overview-line financial-line">'+overviewGraph('evolution','Evolução das despesas')+
    panel('composition-panel','Composição das despesas','Participação no valor solicitado',dashboardDonut('composition'),overviewButtons('composition'))+'</div>'+
    '<div class="grid overview-line balanced-line">'+overviewGraph('category-avg','Valor médio por categoria')+overviewGraph('report-avg','Custo médio por relatório')+'</div>'+
    '<div class="grid overview-line balanced-line">'+overviewGraph('report-volume','Volume de relatórios')+overviewGraph('km-trend','Evolução da quilometragem')+'</div>'+territory();
}
function configureOverview(){
  const {evolution,category,cost,volume,km}=overviewOptions;
  const fields={
    evolution:[
      ['Métrica analisada','metric',{'total':'Valor solicitado','average':'Valor médio por despesa','count':'Quantidade de despesas'}],
      ['Agrupar datas por','grain',grains],['Categoria de despesa','category',{'':'Todas as categorias',...allCategories}],
      ['Comparar com','compare',comparisons],['Exibição','style',{area:'Área',line:'Linha'}],
    ],
    'category-avg':[['Métrica analisada','metric',choices(['average','median','total','count'])]],
    'report-avg':[['Agrupar por','dimension',Object.fromEntries(['type','client','tech','company','date'].map(k=>[k,k==='date'?'Período':dimensions[k]]))],['Agrupar datas por','grain',grains]],
    'report-volume':[['Agrupar datas por','grain',grains],['Separar valores por','segment',{'':'Sem separação',type:'Tipo de relatório',status:'Status'}],['Comparar com','compare',comparisons]],
    'km-trend':[['Métrica analisada','metric',choices(['km','kmAvg'])],['Agrupar por','dimension',{date:'Período',tech:'Técnico'}],['Agrupar datas por','grain',grains],['Comparar com','compare',comparisons]],
  };
  const values={evolution,'category-avg':category,'report-avg':cost,'report-volume':volume,'km-trend':km};
  for(const [id,config] of Object.entries(fields)){
    $(id+'-controls').innerHTML=config.map(([title,k,opts])=>field(title,id+'-'+k,opts,values[id][k])).join('');
    controls(Object.fromEntries(config.map(([,k])=>[id+'-'+k,k])),(k,v)=>{
      values[id][k]=v;renderOverview();icons();
    });
  }
}
function subtitle(id,text){
  $(id+'-panel').querySelector('.panel-head p').textContent=text;
}
function renderOverview(){
  const {evolution,category,cost,volume,km}=overviewOptions;
  function reportSeries(data,key,grain,mode,localFilter={}){
    const d=comparison(...crossRange(),mode==='global'?state.compare:mode);
    const prior=d&&state.sim!=='empty'?filtered(filtered(rows,scope,...d,state.ranges),localFilter):[];
    return alignedTrend(data,prior,key,grain,...crossRange(),prior.length?d:null);
  }
  function drawTrend(id,data,key,grain,compare,chartStyle,filters={}){
    const source=$(id+'-panel').querySelector('h2').textContent, series=reportSeries(data,key,grain,compare,filters);
    const fullRange=state.range&&chartStyle!=='bar'?
      alignedTrend(filtered(filtered(rows,scope,state.start,state.end,state.ranges),filters),[],key,grain,state.start,state.end,null).now:null;
    if(data.length)trend(id,series,key,{kind:chartStyle,zoom:true,context:fullRange,selection:state.range,onPick:g=>chooseRange([g],source),onRange:g=>chooseRange(g,source)});
    else chart(id,null);
    action('records:'+id,()=>openContext(data,source,key,id==='km-trend'?'km':id==='report-avg'?'report':'id',filters));
    return series;
  }
  const catFilters=evolution.category?{category:[evolution.category]}:{};
  const evolutionData=filtered(current,catFilters);
  subtitle('evolution',(evolution.metric==='total'?'Valor solicitado':names(evolution.metric))+
    (evolution.category?' · '+evolution.category:'')+' por '+grains[evolution.grain].toLowerCase()+' · '+dateRef);
  if(financeReady)drawTrend('evolution',evolutionData,evolution.metric,evolution.grain,evolution.compare,evolution.style,catFilters);

  function donut(id,metric,dimension,order){
    const title=$(id+'-panel').querySelector('h2').textContent;
    const lookup=new Map(groups(current,dimension,metric).map(g=>[g.name,g]));
    const v=visual(id,'radial'), palette=dimension==='status'?statusPalette[prefs.theme==='dark'?'dark':'light']:v.palette;
    const g=order.map((name,i)=>({...lookup.get(name)||{name,value:0,rows:[]},color:i===0&&dimension!=='status'&&v.style.color?v.color:palette[i%palette.length],
      selected:state.cross[dimension]?.value===name}));
    const total=value(current,metric);
    const centerValue=format(metric,total,metric==='total');
    $(id).parentElement.classList.toggle('segmented-donut',['segments','striped-segment'].includes(v.style.style));
    $(id).parentElement.classList.toggle('floating-donut',v.style.style==='floating');
    $(id+'-center').innerHTML=total?'<strong>'+esc(metric==='total'?centerValue.replace(/^R\$\s*/, ''):centerValue)+'</strong><small>'+(metric==='reports'?'relatórios':'R$ · solicitado')+'</small>':'';
    $(id+'-legend').innerHTML=g.map((p,i)=>'<button class="legend-entry" data-action="'+id+'-pick" data-index="'+i+'" aria-pressed="'+(state.cross[dimension]?.value===p.name)+'"'+(!p.rows.length?' disabled':'')+'><i style="background:'+p.color+'"></i><span>'+esc(p.name)+'</span><b>'+format(metric,p.value,metric==='total')+'</b><small>'+number.format(total?100*p.value/total:0)+'%</small></button>').join('');
    const pick=p=>pickGroup(p,dimension,title);
    summaryDonut(id,g,metric,pick);
    action(id+'-pick',el=>pick(g[+el.dataset.index]));
    action('records:'+id,()=>openContext(current,title,metric,metric==='reports'?'report':'id'));
  }
  if(financeReady)donut('composition','total','category',categories);
  donut('report-status','reports','status',statuses);
  const categoryData=groups(current,'category',category.metric);
  subtitle('category-avg',names(category.metric)+' em cada categoria selecionada');
  const refs=(dim,key)=>new Map(groups(previous,dim,key).map(g=>[g.name,g.value]));
  if(financeReady)grouped('category-avg',categoryData,category.metric,'ranking',label,g=>pickGroup(g,'category','Métrica por categoria'),{reference:refs('category',category.metric)});
  action('records:category-avg',()=>openContext(current,'Valor por categoria',category.metric));

  function drawRank(id,dim,key,data){
    const title=$(id+'-panel').querySelector('h2').textContent, set=groups(data,dim,key).slice(0,8);
    grouped(id,set,key,'ranking',label,g=>pickGroup(g,dim,title),{reference:refs(dim,key)});
    action('records:'+id,()=>openContext(set.flatMap(g=>g.rows),title,key,id==='km-trend'?'km':'report'));
  }
  $('report-avg-grain').disabled=cost.dimension!=='date';
  subtitle('report-avg','Solicitado ÷ relatórios distintos · '+(cost.dimension==='date'?grains[cost.grain]:dimensions[cost.dimension]));
  if(financeReady){
    if(cost.dimension==='date')drawTrend('report-avg',current,'reportAvg',cost.grain,'none','line');
    else drawRank('report-avg',cost.dimension,'reportAvg',current);
  }else for(const id of ['evolution','composition','category-avg','report-avg']){
    $(id).textContent=financeNotice;
    $(id+'-panel').querySelectorAll('button,select').forEach(el=>{el.disabled=true});
  }

  subtitle('report-volume','Relatórios distintos por '+grains[volume.grain].toLowerCase()+(volume.segment?' · '+dimensions[volume.segment]:''));
  if(!volume.segment)drawTrend('report-volume',current,'reports',volume.grain,volume.compare,'bar');
  else{
    const series=reportSeries(current,'reports',volume.grain,volume.compare);
    const lookup=new Map(groups(current,'date','reports',volume.grain,volume.segment).map(g=>[JSON.stringify([g.name,g.segment]),g]));
    segmentedVolume('report-volume',series,volume.segment==='status'?statuses:reportTypes,(p,s)=>lookup.get(JSON.stringify([p,s])),g=>{
      state.cross[volume.segment]={value:g.segment,source:'Volume de relatórios'};
      chooseRange([g],'Volume de relatórios');
    },{segmentColors:volume.segment==='status'?statusPalette[prefs.theme==='dark'?'dark':'light']:undefined});
  }
  action('records:report-volume',()=>openContext(current,'Volume de relatórios','reports','report'));

  const kmRows=current.filter(r=>r.km>0);
  $('km-trend-grain').disabled=$('km-trend-compare').disabled=km.dimension!=='date';
  subtitle('km-trend',names(km.metric)+' por '+(km.dimension==='date'?grains[km.grain].toLowerCase():'técnico')+
    (km.metric==='kmAvg'?' · só relatórios com deslocamento':' · distâncias registradas'));
  if(km.dimension==='date')drawTrend('km-trend',kmRows,km.metric,km.grain,km.compare,'line');
  else drawRank('km-trend','tech',km.metric,kmRows);

  const recent=groups(current,'report','reports').sort((a,b)=>b.rows[0].date.localeCompare(a.rows[0].date)||b.name-a.name).slice(0,8);
  $('recent').innerHTML='<div class="table-wrap"><table class="data-table recent-table"><thead><tr><th>Relatório</th><th>Cliente / empresa</th><th>Técnico</th><th>Status</th><th><span class="visually-hidden">Ver relatório</span></th></tr></thead><tbody>'+
    recent.map((g,i)=>{const r=g.rows[0],ref=esc(r.identifier||reportNo(g.name));return '<tr><td><b>'+ref+'</b></td><td>'+esc(r.client||r.company)+'</td><td>'+esc(r.tech)+'</td><td><span class="report-status status-'+statuses.indexOf(r.status)+'">'+esc(r.status)+'</span></td><td>'+
      '<button class="icon-button" data-action="recent-pick" data-index="'+i+'" title="Visualizar '+ref+'" aria-label="Visualizar '+ref+'">'+icon('eye')+'</button></td></tr>'}).join('')+'</tbody></table></div>'+
    (recent.length?'':'<div class="chart-empty">Nenhum relatório nesta seleção.</div>');
  action('recent-pick',el=>{const g=recent[+el.dataset.index];
    if(integrated)return showIntegratedReport(g.rows[0].trip);
    openContext(g.rows,'Relatório '+reportNo(g.name),'total','id');
  });
  action('recent-records',()=>{
    if(integrated)return selectWorkspace('reports');
    openContext(current,'Relatórios recentes · Listagem da seleção','reports','report');
  });
}
function mountPage(page){
  const content=$('content');
  financeFlowObserver?.disconnect();closeFinancePopover();
  content.before($('spotlight'));
  content.querySelectorAll('select').forEach(x=>x.tomselect?.destroy());
  dispose(content);state.expanded.clear();
  if(!financeReady&&page!=='overview'){
    content.innerHTML=panel('finance-unavailable','Dados financeiros','', '<p class="chart-empty">'+financeNotice+'</p>');
  }else if(page==='overview'){
    content.innerHTML=overviewMarkup();configureOverview();
  }else if(page==='expenses'){
    content.innerHTML=financeMarkup();
    for(const key of ['dimension','secondary','measure','grain'])$('finance-'+key).addEventListener('change',event=>{
      state.finance[key]=event.target.value;
      if(key==='secondary'&&!state.finance.secondary)state.finance.extraDimensions=[];
      if(key!=='measure')resetFinancePath();
      saveFinancePreferences();drawFinance();
    });
    setupFinanceInvestigationDate();
    $('finance-compare').addEventListener('change',event=>{state.finance.compare=event.target.checked;if(!event.target.checked&&state.finance.timePeriod?.side==='comparison'){state.finance.timePeriod=null;resetFinancePath()}saveFinancePreferences();drawFinance()});
    $('finance-tree').addEventListener('change',event=>{
      if(event.target.matches('.finance-flow-dimension'))actions['finance-flow-dimension']?.(event.target);
    });
  }else if(page==='clients'){
    content.innerHTML=clientsMarkup();
  }else if(page==='people'){
    content.innerHTML=panel('travel-summary','Atividade em campo','Indicadores de técnicos e viagens','<div id="travel-mini" class="mini-grid"></div>',btn('trip-records','list','Consultar viagens',true))+
      '<div class="grid">'+graph('tech-scatter','Visitas e despesas','Tamanho do ponto proporcional à quilometragem','big')+graph('tech-km','Quilometragem por técnico','Ranking de deslocamentos','big')+'</div>'+territory();
  }else{
    content.innerHTML=explorer();
    $('metric-search').addEventListener('input',renderCatalog);
    analysisSetup();renderCatalog();
  }
  content.dataset.page=page;
  if($('geo-chart'))geoControls();
}
function numericMinis(keys){
  return keys.map(k=>'<div class="mini"><span>'+esc(names(k))+'</span><strong>'+format(k,value(current,k))+'</strong></div>').join('');
}
function financeInvestigationDateMarkup(){
  return '<div class="finance-date-filter" id="finance-date-filter" aria-label="Filtro de data local da Mesa de investigação">'+
    '<label class="filter-field"><span>Período nesta Mesa</span><select id="finance-date-mode"><option value="all">Todo o recorte global</option><option value="month">Mês</option><option value="year">Ano</option><option value="week">Semana</option><option value="custom">Personalizado</option></select></label>'+
    '<label class="filter-field" data-finance-date-field="month" hidden><span>Mês</span><input id="finance-date-month" type="month"></label>'+
    '<label class="filter-field" data-finance-date-field="year" hidden><span>Ano</span><input id="finance-date-year" type="number" inputmode="numeric" min="1900" max="2100" step="1" placeholder="AAAA"></label>'+
    '<label class="filter-field" data-finance-date-field="week" hidden><span>Semana de</span><input id="finance-date-week" type="date"></label>'+
    '<div class="finance-date-custom" data-finance-date-field="custom" hidden><label class="filter-field"><span>De</span><input id="finance-date-start" type="date"></label><label class="filter-field"><span>Até</span><input id="finance-date-end" type="date"></label></div>'+
    '<p id="finance-date-status" class="finance-date-status" role="status" aria-live="polite"></p><button type="button" class="link-button" id="finance-date-clear" hidden>Limpar período</button></div>';
}
function financeMarkup(){
  return '<section class="finance-opening"><div class="finance-opening-copy"><span class="finance-eyebrow">FINANCEIRO · INVESTIGAÇÃO</span><h2 id="finance-heading">Da consolidação ao lançamento</h2><p>Reconcilie os valores, compare períodos e percorra dimensões, relatórios e despesas sem perder o contexto.</p></div><span class="lab-badge"><span></span> '+(integrated?'Dados de homologação':'Dados integralmente fictícios')+'</span></section>'+
    '<section class="finance-reconciliation" aria-label="Consolidação financeira"><div class="finance-recon-top"><div><span class="finance-eyebrow">01 · CONSOLIDAÇÃO</span><strong id="finance-recon-equation">Solicitado = aprovado + removido + sem decisão final</strong></div><div id="finance-recon-counts" class="finance-recon-counts"></div></div><div id="finance-recon" class="finance-recon-grid" aria-live="polite"></div><div id="finance-recon-foot" class="finance-recon-foot"></div></section>'+
    '<section class="finance-evolution panel" aria-labelledby="finance-evolution-title"><header class="finance-evolution-head"><div><span class="finance-eyebrow">02 · EVOLUÇÃO E COMPARAÇÃO</span><h2 id="finance-evolution-title">Como os valores se movem no tempo?</h2><p id="finance-period-note"></p></div><div class="finance-evolution-controls">'+field('Granularidade','finance-grain',{month:'Mensal',quarter:'Trimestral',year:'Anual'},state.finance.grain)+'<label class="finance-check"><input id="finance-compare" type="checkbox" '+(state.finance.compare?'checked':'')+' '+(previousDates?'':'disabled')+'><span>Incluir período comparável</span></label></div></header>'+chartNode('finance-evolution','finance-evolution-chart')+'<div id="finance-time-scope" class="finance-time-scope" hidden></div><p class="finance-data-note">Série pela data de início do relatório. Buckets de fronteira menores que 20% da granularidade são omitidos apenas do gráfico; totais reconciliados mantêm todo o recorte. A data individual da despesa aparece no detalhe.</p></section>'+
    '<section class="finance-investigation panel" aria-labelledby="finance-table-title"><header class="finance-table-head"><div><span class="finance-eyebrow">03–05 · SEGMENTAÇÃO, RELATÓRIOS E LANÇAMENTOS</span><h2 id="finance-table-title">Mesa de investigação</h2></div><div class="finance-view-switch" role="group" aria-label="Visualização da investigação"><button type="button" data-action="finance-view" data-view="flow" aria-pressed="false">'+icon('columns-3')+'Investigation Flow</button><button type="button" data-action="finance-view" data-view="table" aria-pressed="true">'+icon('table-2')+'Tabela</button></div><div class="finance-tree-controls">'+field('Agrupamento primário','finance-dimension',financeDimensions,state.finance.dimension)+field('Cruzar por','finance-secondary',{...financeDimensions,'':'Sem segundo agrupamento'},state.finance.secondary)+field('Medida em foco','finance-measure',financeMeasures,state.finance.measure)+'</div></header>'+financeInvestigationDateMarkup()+'<div id="finance-path" class="finance-path" aria-label="Caminho de investigação"></div><div id="finance-tree" class="finance-tree"></div><p class="finance-tree-note">Contagens são distintas por grupo, não aditivas. Rateios por cliente são repartidos em centavos; o total integral é separado do recorte.</p></section>'+
    (integrated?'<footer class="finance-provenance"><b>Origem e cobertura</b><span>Linhas e valores vêm dos serviços Django autorizados da homologação. Relatórios finalizados priorizam snapshots financeiros; o recorte de data desta Mesa não altera filtros globais, indicadores ou valores de outras seções.</span><span>A Mesa não carrega arquivos de comprovantes e alguns metadados podem estar indisponíveis. Abra o relatório de origem para consultar os documentos e os campos completos.</span></footer>':'<footer class="finance-provenance"><b>Contrato do modelo e simulação</b><span>Campos correspondentes ao ERP: descrição, data, valores, decisão/rejeição, pagador, motivo, observações, vínculos, rateios e metadados de comprovantes. Área, centro de custo, empresa, beneficiário e adiantamento são dados do relatório propagados aos itens.</span><span>Valores, justificativas, documentos e vínculos desta tela são exemplos sintéticos. Campos não disponíveis no model não são inferidos.</span></footer>');
}
function clientsMarkup(){
  return '<section class="clients-workspace" aria-label="Inteligência operacional por cliente"><aside class="client-wallet" id="client-wallet"><header class="client-wallet-head"><div><span class="finance-eyebrow">CARTEIRA OPERACIONAL</span><h2>Clientes</h2><p id="client-wallet-count"></p></div><button type="button" class="icon-button" data-action="client-wallet-toggle" aria-expanded="true" aria-controls="client-wallet-body" aria-label="Recolher carteira">'+icon('panel-left-close')+'</button></header><div id="client-wallet-body"><label class="client-search"><span class="visually-hidden">Pesquisar clientes</span><i data-lucide="search" aria-hidden="true"></i><input id="client-wallet-search" type="search" placeholder="Cliente, técnico ou RV" value="'+esc(state.clients.search)+'"></label><label class="client-sort"><span>Ordenar por</span>'+select('client-wallet-sort',{spend:'Despesa vinculada',reports:'Relatórios',recent:'Atividade recente',name:'Nome'},state.clients.sort)+'</label><div class="client-wallet-list" id="client-wallet-list" role="listbox" aria-label="Clientes na seleção"></div></div></aside><main class="client-profile" id="client-profile" aria-live="polite"></main></section>';
}
function clientAllocated(source,name){
  return financialAllocationRows(source,'client').filter(row=>row.client===name);
}
function clientReportRows(allocated){
  const byReport=new Map();
  for(const row of allocated){if(!byReport.has(row.report))byReport.set(row.report,[]);byReport.get(row.report).push(row)}
  return [...byReport.entries()].map(([number,items])=>{
    const first=items[0], totals=financialTotals(items);
    const cities=[...new Set(items.map(row=>row.city).filter(Boolean))];
    const team=[...new Set(items.flatMap(row=>row.team||[row.tech]).filter(Boolean))];
    const categories=[...new Set(items.map(row=>row.category).filter(Boolean))];
    const km=Number(first.reportKm||0);
    return {number,rows:items,first,date:first.date,status:first.status,refund:first.refund,
      purpose:first.reportPurpose||'Atendimento sem motivo informado',team,cities,categories,km,totals,
      visits:new Set(items.map(row=>row.visit).filter(Boolean)).size,
      expenses:new Set(items.map(row=>row.id)).size,
      advanceCents:first.advanceCents||0};
  }).sort((a,b)=>b.date.localeCompare(a.date)||b.number-a.number);
}
function clientWalletData(source){
  const allocated=financialAllocationRows(source,'client'),map=new Map();
  for(const row of allocated){if(!row.client)continue;if(!map.has(row.client))map.set(row.client,[]);map.get(row.client).push(row)}
  return [...map].map(([name,items])=>{
    const reports=clientReportRows(items),totals=financialTotals(items);
    return {name,items,reports,totals,reportCount:reports.length,
      visits:new Set(items.map(row=>row.visit).filter(Boolean)).size,
      lastDate:reports[0]?.date||'',cities:new Set(reports.flatMap(report=>report.cities)).size};
  });
}
function clientCalendar(reports,month){
  const [year,monthNumber]=month.split('-').map(Number),first=new Date(Date.UTC(year,monthNumber-1,1));
  const offset=(first.getUTCDay()+6)%7,daysInMonth=new Date(Date.UTC(year,monthNumber,0)).getUTCDate();
  const weeks=Math.ceil((offset+daysInMonth)/7);
  const counts=new Map();for(const report of reports)counts.set(report.date,(counts.get(report.date)||0)+1);
  const weekdays=['S','T','Q','Q','S','S','D'];
  const title=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
  const cells=Array.from({length:weeks*7},(_,index)=>{
    const day=index-offset+1,inMonth=day>=1&&day<=daysInMonth;
    if(!inMonth)return '<span class="client-calendar-empty" aria-hidden="true"></span>';
    const date=month+'-'+String(day).padStart(2,'0'),count=counts.get(date)||0,selected=state.clients.day===date;
    return '<button type="button" class="client-calendar-day '+(count?'has-activity':'')+(selected?' is-selected':'')+'" style="--activity:'+Math.min(1,count/4)+'" data-action="client-day" data-date="'+date+'" aria-pressed="'+selected+'" aria-label="'+day+' de '+esc(title)+(count?' · '+count+' relatórios':' · sem relatórios')+'">'+day+(count?'<i aria-hidden="true"></i>':'')+'</button>';
  }).join('');
  const minMonth=START.slice(0,7),maxMonth=END.slice(0,7);
  const focusLabel=state.clients.day?'Limpar dia · '+niceDate(state.clients.day):state.clients.focusMonth?'Limpar mês · '+esc(title):'';
  return '<section class="client-calendar '+(state.clients.focusMonth===month?'is-month-focused':'')+'" aria-labelledby="client-calendar-title"><header><div><span class="finance-eyebrow">RITMO DE ATENDIMENTO</span><h3 id="client-calendar-title">'+esc(title.charAt(0).toLocaleUpperCase('pt-BR')+title.slice(1))+'</h3></div><div class="client-calendar-nav"><button class="icon-button" type="button" data-action="client-month" data-direction="-1" aria-label="Mês anterior" '+(month<=minMonth?'disabled':'')+'>'+icon('chevron-left')+'</button><button class="icon-button" type="button" data-action="client-month" data-direction="1" aria-label="Próximo mês" '+(month>=maxMonth?'disabled':'')+'>'+icon('chevron-right')+'</button></div></header><div class="client-calendar-grid" role="group" aria-label="Calendário de atividade"><div class="client-calendar-week">'+weekdays.map(day=>'<span>'+day+'</span>').join('')+'</div><div class="client-calendar-days" style="--calendar-weeks:'+weeks+'">'+cells+'</div></div><div class="client-calendar-legend"><span><i></i>Menos atividade</span><span class="legend-more"><i></i>Mais relatórios</span><span>'+number.format([...counts.values()].reduce((sum,count)=>sum+count,0))+' relatórios no recorte</span></div>'+(focusLabel?'<button type="button" class="client-clear-day" data-action="client-time-clear">'+icon('x')+' '+focusLabel+'</button>':'')+'</section>';
}
function clientProfileMarkup(name,reports,allocated,previousReports){
  if(!name)return '<div class="client-empty"><span>'+icon('building-2')+'</span><h2>Nenhum cliente neste recorte</h2><p>Amplie o período ou remova filtros globais para encontrar clientes com atividade operacional.</p></div>';
  const totals=financialTotals(allocated),visits=new Set(allocated.map(row=>row.visit).filter(Boolean)).size;
  const reportKm=reports.reduce((sum,report)=>sum+report.km,0),avg=reports.length?totals.requested/reports.length:0;
  const priorTotals=financialTotals(previousReports.flatMap(report=>report.rows));
  const delta=priorTotals.requested?((totals.requested-priorTotals.requested)/Math.abs(priorTotals.requested))*100:null;
  const month=state.clients.month||reports[0]?.date?.slice(0,7)||crossRange()[1].slice(0,7);
  const categories=new Map();for(const row of allocated)categories.set(row.category,(categories.get(row.category)||0)+(row.financeSlice?.requested??row.cents));
  const topCategories=[...categories].sort((a,b)=>b[1]-a[1]).slice(0,4),categoryMax=Math.max(1,...topCategories.map(([,amount])=>amount));
  const techs=new Map(),cities=new Map();for(const report of reports){for(const tech of report.team)techs.set(tech,(techs.get(tech)||0)+1);for(const city of report.cities)cities.set(city,(cities.get(city)||0)+1)}
  const topTechs=[...techs].sort((a,b)=>b[1]-a[1]).slice(0,4),topCities=[...cities].sort((a,b)=>b[1]-a[1]).slice(0,4);
  const reportDates=reports.map(report=>report.rows[0]);
  return '<section class="client-profile-shell"><header class="client-profile-head"><div class="client-profile-title"><span class="client-monogram" aria-hidden="true">'+esc(name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toLocaleUpperCase('pt-BR'))+'</span><div><span class="finance-eyebrow">PERFIL OPERACIONAL · '+number.format(reports.length)+' RELATÓRIOS</span><h2>'+esc(name)+'</h2><p>'+esc(reports[0]?.cities.map(label).join(', ')||'Sem município no período')+(reports[0]?.first.state?' · '+esc(label(reports[0].first.state)):'')+' <span>·</span> atividade mais recente '+(reports[0]?niceDate(reports[0].date):'—')+'</p></div></div><div class="client-profile-actions"><button type="button" class="button client-finance-action" data-action="client-to-finance">'+icon('landmark')+' Investigar no Financeiro</button><button type="button" class="button" data-action="client-to-explorer">'+icon('compass')+' Explorar</button></div></header><div class="client-kpis" aria-label="Indicadores do cliente"><div><span>Valor solicitado atribuído</span><strong>'+financeMoney(totals.requested)+'</strong><small>'+(delta==null?'Sem base comparável':(delta>0?'+':'')+number.format(delta)+'% vs. período anterior')+'</small></div><div><span>Relatórios distintos</span><strong>'+number.format(reports.length)+'</strong><small>'+number.format(new Set(previousReports.map(report=>report.number)).size)+' no período comparável</small></div><div><span>Visitas vinculadas</span><strong>'+number.format(visits)+'</strong><small>'+number.format(reports.filter(report=>report.status==='Aprovado').length)+' relatórios aprovados</small></div><div><span>KM em relatórios vinculados</span><strong>'+number.format(reportKm)+' km</strong><small>Não aditivo entre clientes em viagens compartilhadas</small></div><div class="client-kpi-average"><span>Média atribuída / relatório</span><strong>'+financeMoney(avg)+'</strong><small>Rateio aplicado quando disponível</small></div></div><div class="client-analysis-grid"><section class="client-history-panel"><header class="client-section-head"><div><span class="finance-eyebrow">HISTÓRICO E RECORRÊNCIA</span><h3>Atividade ao longo do tempo</h3><p>Relatórios por mês · clique numa série ou num dia para focar a timeline.</p></div></header><div id="client-history-chart" class="chart client-history-chart"></div></section>'+clientCalendar(reports,month)+'</div><section class="client-operational-strip"><div class="client-brief-block"><span class="finance-eyebrow">EQUIPE MAIS ENVOLVIDA</span><h3>Técnicos</h3>'+(topTechs.map(([tech,count])=>'<div class="client-rank-line"><span>'+esc(tech)+'</span><b>'+number.format(count)+' <small>rel.</small></b><i style="--rank:'+Math.round(count/Math.max(1,topTechs[0]?.[1]||1)*100)+'%"></i></div>').join('')||'<p class="client-muted">Sem equipe no recorte.</p>')+'</div><div class="client-brief-block"><span class="finance-eyebrow">DISTRIBUIÇÃO POR TIPO</span><h3>Despesas vinculadas</h3>'+(topCategories.map(([category,amount])=>'<div class="client-rank-line"><span>'+esc(category)+'</span><b>'+financeMoney(amount)+'</b><i style="--rank:'+Math.round(amount/categoryMax*100)+'%"></i></div>').join('')||'<p class="client-muted">Sem despesas atribuídas.</p>')+'</div><div class="client-brief-block"><span class="finance-eyebrow">ALCANCE TERRITORIAL</span><h3>Municípios atendidos</h3>'+(topCities.map(([city,count])=>'<div class="client-place-line"><span>'+esc(label(city))+'</span><b>'+number.format(count)+' <small>rel.</small></b></div>').join('')||'<p class="client-muted">Sem município identificado.</p>')+'<p class="client-data-note">Localidades por município/UF disponíveis no relatório; sem coordenadas precisas para um mapa de cliente.</p></div></section><section class="client-timeline" aria-labelledby="client-timeline-heading"><header class="client-timeline-head"><div><span class="finance-eyebrow">HISTÓRICO OPERACIONAL</span><h3 id="client-timeline-heading">Relatórios e atividades</h3><p>Expanda um registro para ver equipe, deslocamentos, rateios e estado financeiro.</p></div><div class="client-timeline-controls"><label><span class="visually-hidden">Pesquisar no histórico</span><i data-lucide="search" aria-hidden="true"></i><input id="client-timeline-search" type="search" placeholder="Pesquisar histórico" value="'+esc(state.clients.timelineQuery)+'"></label>'+select('client-timeline-status',{'':'Todos os status',...Object.fromEntries(statuses.map(status=>[status,status]))},state.clients.status)+'</div></header><div id="client-timeline-body"></div></section><footer class="client-data-provenance"><b>Escopo dos dados</b><span>Perfil derivado dos relatórios e despesas sintéticas no recorte global. Valores respeitam os rateios por cliente; relatórios e visitas são contagens distintas. KM vem do nível do relatório e pode aparecer para mais de um cliente quando a viagem é compartilhada.</span><span>Sem pipeline comercial, contatos, receita ou metas: esses dados não pertencem aos contratos operacionais consultados.</span></footer></section>';
}
function renderClientsWorkspace(){
  const root=$('client-profile');if(!root)return;
  const historyChart=$('client-history-chart');
  repaintClientHistory=null;
  const wallet=clientWalletData(current),query=state.clients.search.trim().toLocaleLowerCase('pt-BR');
  const filteredWallet=wallet.filter(item=>item.name.toLocaleLowerCase('pt-BR').includes(query)||
    item.reports.some(r=>[reportNo(r.number),...r.team].join(' ').toLocaleLowerCase('pt-BR').includes(query)));
  const sorters={spend:(a,b)=>b.totals.requested-a.totals.requested,reports:(a,b)=>b.reportCount-a.reportCount,recent:(a,b)=>b.lastDate.localeCompare(a.lastDate),name:(a,b)=>a.name.localeCompare(b.name,'pt-BR')};
  filteredWallet.sort(sorters[state.clients.sort]||sorters.spend);
  if(!filteredWallet.some(item=>item.name===state.clients.selected))state.clients.selected=filteredWallet[0]?.name||'';
  const selected=filteredWallet.find(item=>item.name===state.clients.selected),name=selected?.name||'';
  const allocated=selected?.items||[],reports=selected?.reports||[],previousAllocated=name?clientAllocated(previous,name):[],previousReports=clientReportRows(previousAllocated);
  $('client-wallet-count').textContent=number.format(filteredWallet.length)+' clientes · '+number.format(wallet.reduce((sum,item)=>sum+item.reportCount,0))+' vínculos a relatórios';
  const [start,end]=crossRange(),periods=[];
  for(let d=new Date(start.slice(0,7)+'-01T00:00:00Z');d.toISOString().slice(0,7)<=end.slice(0,7);d.setUTCMonth(d.getUTCMonth()+1)){
    periods.push(d.toISOString().slice(0,7));
  }
  const pulse=item=>{
    const counts=periods.map(month=>item.reports.filter(r=>r.status!==statuses[0]&&r.date.startsWith(month)).length);
    const max=Math.max(1,...counts);
    return '<span class="wallet-rhythm" aria-label="Relatórios enviados por mês">'+counts.map((n,i)=>
      `<i title="${periods[i].split('-').reverse().join('/')} · ${n} enviados" style="height:${n?Math.max(20,100*n/max):10}%;opacity:${n?1:.25}"></i>`).join('')+'</span>';
  };
  $('client-wallet-list').innerHTML=filteredWallet.map(item=>'<button type="button" class="client-wallet-item '+(item.name===name?'is-active':'')+'" role="option" aria-selected="'+(item.name===name)+'" data-action="client-select" data-client="'+esc(item.name)+'"><span class="client-wallet-monogram" aria-hidden="true">'+esc(item.name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toLocaleUpperCase('pt-BR'))+'</span><span class="client-wallet-copy"><b>'+esc(item.name)+'</b><small>'+number.format(item.reportCount)+' relatórios · '+(item.lastDate?niceDate(item.lastDate):'sem atividade')+'</small></span><strong>'+financeMoney(item.totals.requested)+'</strong>'+pulse(item)+'</button>').join('')||'<p class="client-wallet-empty">Nenhum cliente encontrado neste recorte.</p>';
  $('client-wallet').classList.toggle('is-collapsed',state.clients.walletCollapsed);
  $('client-wallet').parentElement.classList.toggle('wallet-collapsed',state.clients.walletCollapsed);
  const walletToggle=$('client-wallet').querySelector('[data-action="client-wallet-toggle"]');
  walletToggle.setAttribute('aria-expanded',String(!state.clients.walletCollapsed));
  walletToggle.setAttribute('aria-label',state.clients.walletCollapsed?'Expandir carteira':'Recolher carteira');
  walletToggle.innerHTML=icon(state.clients.walletCollapsed?'panel-left-open':'panel-left-close');
  root.innerHTML=clientProfileMarkup(name,reports,allocated,previousReports);
  if(!name){if(historyChart)dispose(historyChart);action('client-wallet-toggle',el=>{state.clients.walletCollapsed=!state.clients.walletCollapsed;$('client-wallet').classList.toggle('is-collapsed',state.clients.walletCollapsed);$('client-wallet').parentElement.classList.toggle('wallet-collapsed',state.clients.walletCollapsed);el.setAttribute('aria-expanded',String(!state.clients.walletCollapsed));el.setAttribute('aria-label',state.clients.walletCollapsed?'Expandir carteira':'Recolher carteira');el.innerHTML=icon(state.clients.walletCollapsed?'panel-left-open':'panel-left-close');icons()});return}
  if(historyChart)$('client-history-chart').replaceWith(historyChart);
  const reportFilter=state.clients.day?reports.filter(report=>report.date===state.clients.day):state.clients.focusMonth?reports.filter(report=>report.date.startsWith(state.clients.focusMonth)):reports;
  const statusFiltered=state.clients.status?reportFilter.filter(report=>report.status===state.clients.status):reportFilter;
  const text=state.clients.timelineQuery.toLocaleLowerCase('pt-BR');
  const matched=statusFiltered.filter(report=>[report.number,report.purpose,report.team.join(' '),report.cities.map(label).join(' '),report.categories.join(' ')].join(' ').toLocaleLowerCase('pt-BR').includes(text));
  const visible=matched.slice(0,state.clients.page+12);
  const months=new Map();for(const report of visible){const key=report.date.slice(0,7);if(!months.has(key))months.set(key,[]);months.get(key).push(report)}
  const eventMarkup=report=>{
    const expanded=state.clients.expanded.has(report.number),statusIndex=statuses.indexOf(report.status),city=report.cities.map(label).join(', ')||'Localidade não informada';
    const reasons=[...new Set(report.rows.flatMap(row=>[row.refusalReason,row.rejectionReason,row.observation].filter(Boolean)))];
    const receiptCount=new Set(report.rows.filter(row=>row.hasReceipt).map(row=>row.id)).size;
    const attachmentCount=report.rows.reduce((sum,row)=>sum+(row.attachments?.length||0),0);
    return '<article class="client-event '+(expanded?'is-expanded':'')+'"><button type="button" class="client-event-summary" data-action="client-expand" data-report="'+report.number+'" aria-expanded="'+expanded+'"><span class="client-event-date"><b>'+report.date.slice(8,10)+'</b><small>'+new Intl.DateTimeFormat('pt-BR',{weekday:'short',timeZone:'UTC'}).format(new Date(report.date+'T00:00:00Z')).replace('.','')+'</small></span><span class="client-event-marker" aria-hidden="true"></span><span class="client-event-main"><span><b>'+esc(reportNo(report.number))+'</b><span class="report-status status-'+statusIndex+'">'+esc(report.status)+'</span></span><strong>'+esc(report.purpose)+'</strong><small>'+esc(city)+(report.first.state?' · '+esc(label(report.first.state)):'')+' · '+report.visits+' '+(report.visits===1?'visita':'visitas')+' · '+report.team.length+' '+(report.team.length===1?'técnico':'técnicos')+'</small></span><span class="client-event-value"><b>'+financeMoney(report.totals.requested)+'</b><small>'+report.expenses+' despesas</small></span><span class="client-event-chevron">'+icon('chevron-down')+'</span></button>'+(expanded?'<div class="client-event-detail"><div><span>Equipe envolvida</span><b>'+esc(report.team.join(', ')||'Não informada')+'</b></div><div><span>Deslocamento do relatório</span><b>'+number.format(report.km)+' km</b><small>Distância do relatório; não somada por despesa.</small></div><div><span>Composição</span><b>'+esc(report.categories.join(' · ')||'Sem despesas')+'</b></div><div><span>Financeiro atribuído ao cliente</span><b>'+financeMoney(report.totals.approved)+' aprovado</b><small>'+financeMoney(report.totals.removed)+' removido · '+financeMoney(report.totals.undecided)+' sem decisão</small></div><div><span>Finalidade e observação</span><b>'+esc(report.first.reportPurpose||'Não informada')+'</b><small>'+esc(report.first.reportObservation||'Sem observação do relatório.')+'</small></div><div><span>Adiantamento no relatório</span><b>'+financeMoney(report.advanceCents)+'</b><small>Valor informativo, não é rateado automaticamente por cliente.</small></div><div><span>Comprovantes</span><b>'+receiptCount+' de '+report.expenses+' itens com comprovante</b><small>'+attachmentCount+' anexos disponíveis.</small></div><div><span>Observações e motivos</span><b>'+esc(reasons.join(' · ')||'Nenhum motivo de ajuste ou observação informado.')+'</b></div><div class="client-event-actions">'+(recordIndex.has(report.number)?'<button type="button" class="button soft" data-action="client-document" data-report="'+report.number+'">'+icon('file-text')+' Ver relatório</button>':'')+'<button type="button" class="button soft" data-action="client-open-report" data-report="'+report.number+'">'+icon('file-search')+' Abrir despesas do relatório</button><button type="button" class="button" data-action="client-to-finance">'+icon('landmark')+' Continuar no Financeiro</button></div></div>':'')+'</article>';
  };
  const recordIndex=new Map(reportRecords().filter(r=>r.status!==statuses[0]&&r.clients.includes(name)).map(r=>[r.id,r]));
  action('client-document',el=>{
    const record=recordIndex.get(Number(el.dataset.report));
    if(!record)return;
    if(integrated)return openContext(rows.filter(r=>r.report===record.id),reportNo(record.id),'total','id');
    if(['Aprovado','Rejeitado'].includes(record.status))showFinancialConsultation(record,el);
    else showFinancialReview(record,el);
  });
  function agenda(month){
    const group=matched.filter(r=>r.date.startsWith(month));
    const team=new Set(group.flatMap(r=>r.team));
    const sum=group.reduce((total,r)=>total+r.totals.requested,0);
    return `<span>${group.length} RV · ${team.size} técnico${team.size===1?'':'s'} · <b>${financeMoney(sum)}</b> atribuídos</span>`;
  }
  $('client-timeline-body').innerHTML=matched.length?[...months].map(([month,items])=>'<section class="client-timeline-month"><header><h4>'+esc(new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z')) )+'</h4>'+agenda(month)+'</header><div>'+items.map(eventMarkup).join('')+'</div></section>').join('')+(visible.length<matched.length?'<button type="button" class="button soft client-load-more" data-action="client-more">Mostrar mais relatórios ('+number.format(matched.length-visible.length)+' restantes)</button>':''):'<div class="client-timeline-empty"><b>Nenhuma atividade encontrada</b><span>Experimente outro termo, status ou dia do calendário.</span></div>';
  if(name){
    const previousByDate=previousReports.map(report=>report.rows[0]);
    const series=alignedTrend(reports.map(report=>report.rows[0]),previousByDate,'reports','month',...crossRange(),previousReports.length?previousDates:null);
    repaintClientHistory=()=>trend('client-history-chart',series,'reports',{kind:'line',zoom:true,onPick:period=>{if(period?.name?.length>=7){state.clients.month=period.name.slice(0,7);state.clients.focusMonth=period.name.slice(0,7);state.clients.day='';state.clients.page=0;renderClientsWorkspace();icons()}}});
    repaintClientHistory();
  }
  action('client-select',el=>{state.clients.selected=el.dataset.client;state.clients.day='';state.clients.focusMonth='';state.clients.page=0;state.clients.expanded.clear();state.clients.month='';renderClientsWorkspace();icons()});
  action('client-wallet-toggle',el=>{state.clients.walletCollapsed=!state.clients.walletCollapsed;$('client-wallet').classList.toggle('is-collapsed',state.clients.walletCollapsed);$('client-wallet').parentElement.classList.toggle('wallet-collapsed',state.clients.walletCollapsed);el.setAttribute('aria-expanded',String(!state.clients.walletCollapsed));el.setAttribute('aria-label',state.clients.walletCollapsed?'Expandir carteira':'Recolher carteira');el.innerHTML=icon(state.clients.walletCollapsed?'panel-left-open':'panel-left-close');icons()});
  action('client-day',el=>{state.clients.day=state.clients.day===el.dataset.date?'':el.dataset.date;state.clients.focusMonth='';state.clients.page=0;state.clients.expanded.clear();renderClientsWorkspace();icons()});
  action('client-time-clear',()=>{state.clients.day='';state.clients.focusMonth='';state.clients.page=0;renderClientsWorkspace();icons()});
  action('client-month',el=>{const date=new Date(state.clients.month+'-01T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+Number(el.dataset.direction));state.clients.month=date.toISOString().slice(0,7);state.clients.day='';state.clients.focusMonth='';renderClientsWorkspace();icons()});
  action('client-expand',el=>{const id=Number(el.dataset.report);state.clients.expanded.has(id)?state.clients.expanded.delete(id):state.clients.expanded.add(id);renderClientsWorkspace();icons()});
  action('client-more',()=>{state.clients.page+=12;renderClientsWorkspace();icons()});
  action('client-open-report',el=>{const report=reports.find(item=>item.number===Number(el.dataset.report));if(report)openContext(report.rows,'Cliente · '+name+' · '+reportNo(report.number),'total','id',{client:[name]})});
  action('client-to-finance',()=>{if(!name)return;state.cross.client={value:name,source:'Perfil de cliente'};state.finance.view='table';financePath=[];financeExpanded.clear();navigate('expenses')});
  action('client-to-explorer',()=>{if(!name)return;state.cross.client={value:name,source:'Perfil de cliente'};state.explorer.dimension='category';navigate('explorer')});
}
function financeComparison(now,before){
  if(!previousDates)return 'Sem período comparável.';
  if(before===0)return 'Comparação: base anterior zerada.';
  const delta=now-before,pct=delta/Math.abs(before);
  return (delta>0?'+':'')+financeMoney(delta)+' · '+(delta>0?'+':'')+number.format(pct*100)+'% vs. período anterior';
}
function financeMeasureGroups(source,dimension,measure){
  return groups(source,dimension,'total').map(group=>({...group,value:financeAmount(group.rows,measure)}))
    .sort((a,b)=>b.value-a.value||String(a.name).localeCompare(String(b.name)));
}
function drawFinanceLegacy(){
  if(!financeDimensions[state.finance.dimension])state.finance.dimension='category';
  if(!financeMeasures[state.finance.measure])state.finance.measure='requested';
  if(!['current','change'].includes(state.finance.mode))state.finance.mode='current';
  const reconciliation=financialReconciliation(current), prior=financialReconciliation(previous);
  const items=[['Solicitado',reconciliation.requested,prior.requested,'requested'],['Aprovado',reconciliation.approved,prior.approved,'approved'],
    ['Removido',reconciliation.removed,prior.removed,'removed'],['Sem decisão final',reconciliation.undecided,prior.undecided,'undecided']];
  $('finance-recon').innerHTML=items.map(([title,amount,previousAmount,key])=>'<button class="finance-recon-item '+key+'" data-action="finance-recon-pick" data-measure="'+key+'"><span>'+title+'</span><strong>'+financeMoney(amount)+'</strong><small>'+esc(financeComparison(amount,previousAmount))+'</small></button>').join('');
  $('finance-recon-foot').innerHTML='<span>Composição do recorte atual</span><b>'+number.format(value(current,'reports'))+' relatórios · '+number.format(current.length)+' lançamentos</b><span>Valores calculados em centavos; nenhuma informação é persistida.</span>';
  $('finance-period-note').textContent=previousDates?'Atual: '+rangeText(...crossRange())+' · Comparação: '+rangeText(...previousDates):'Atual: '+rangeText(...crossRange())+' · sem período comparável';
  const dimension=state.finance.dimension,measure=state.finance.measure;
  $('finance-dimension').value=financeDimensions[dimension]?dimension:'category';
  $('finance-measure').value=financeMeasures[measure]?measure:'requested';
  for(const button of $('content').querySelectorAll('[data-action^="finance-mode:"]'))button.setAttribute('aria-pressed',String(button.dataset.action.endsWith(state.finance.mode)));

  const currentGroups=financeMeasureGroups(current,dimension,measure);
  const previousGroups=financeMeasureGroups(previous,dimension,measure),groupByName=new Map(currentGroups.map(group=>[group.name,group]));
  const top=currentGroups.slice(0,12),titles={requested:'Valor solicitado',approved:'Valor aprovado',removed:'Valor removido',undecided:'Saldo sem decisão final'};
  let focus=top[0]||null;
  if(state.finance.mode==='change'&&previousDates){
    const before=new Map(previousGroups.map(group=>[group.name,group]));
    const all=[...new Set([...currentGroups.map(group=>group.name),...previousGroups.map(group=>group.name)])].map(name=>{
      const now=groupByName.get(name),old=before.get(name),currentValue=now?.value||0,previousValue=old?.value||0,delta=currentValue-previousValue;
      return {name,current:currentValue,previous:previousValue,delta,percent:previousValue?delta/Math.abs(previousValue):null,
        currentCount:now?.rows.length||0,previousCount:old?.rows.length||0};
    }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)).slice(0,12);
    divergentBars('finance-analysis',all,{onPick:item=>pickGroup(groupByName.get(item.name)||{name:item.name},dimension,'Financeiro · variação')});
    focus=all.length?groupByName.get(all[0].name)||{name:all[0].name,rows:[]}:null;
    $('finance-analysis-caption').textContent='Diferença em relação ao período anterior · até 12 grupos';
  }else{
    grouped('finance-analysis',top,'total','ranking',label,group=>pickGroup(group,dimension,'Financeiro · '+financeDimensions[dimension]));
    $('finance-analysis-caption').textContent=(state.finance.mode==='change'?'Sem base comparável; ':'')+'Até 12 grupos por '+titles[measure].toLowerCase();
  }
  $('finance-insight-title').textContent=focus?label(focus.name):'Sem lançamentos neste recorte';
  $('finance-insight-value').textContent=focus?financeMoney(financeAmount(focus.rows||[],measure)):'—';
  $('finance-insight-copy').textContent=focus?titles[measure]+' · '+number.format((focus.rows||[]).length)+' lançamentos · '+financeDimensions[dimension].toLowerCase():'Ajuste os filtros globais para investigar outra seleção.';
  action('finance-records',()=>openFinanceRecords(current,'Lançamentos · seleção atual',measure));
  const setFinanceMode=el=>{state.finance.mode=el.dataset.action.split(':')[1];local.set('finance',state.finance);drawFinance();icons()};
  action('finance-mode:current',setFinanceMode);action('finance-mode:change',setFinanceMode);
  action('finance-recon-pick',el=>openFinanceRecords(current,'Reconciliação · '+financeMeasures[el.dataset.measure],el.dataset.measure));
  action('finance-insight-records',()=>focus&&openFinanceRecords(focus.rows||current,financeDimensions[dimension]+' · '+label(focus.name),measure));

  const details=$('content').querySelector('.finance-distribution');
  if(details){
    const drawDistribution=()=>{if(details.open&&$('finance-distribution'))histogram('finance-distribution',current,group=>openFinanceRecords(group.rows,'Faixa de valor · '+group.name,measure))};
    details.ontoggle=drawDistribution;
    if(details.open)drawDistribution();
  }
  const sorted=[...current].sort((a,b)=>b.cents-a.cents),cutoff=sorted.length?sorted[Math.floor((sorted.length-1)*.05)].cents:0;
  const largest=sorted.filter(row=>row.cents>=cutoff).slice(0,8);
  $('finance-largest-note').textContent=largest.length?'Faixa superior pelo corte P95, a partir de '+financeMoney(cutoff)+'; exibindo até oito itens. Isso destaca concentração, não erro.':'Nenhum lançamento no recorte.';
  $('finance-largest').innerHTML=largest.length?'<div class="table-wrap"><table class="data-table finance-table"><thead><tr><th>Lançamento</th><th>Categoria</th><th>Pagador</th><th>Empresa</th><th>Beneficiário</th><th>Relatório</th><th>Solicitado</th></tr></thead><tbody>'+largest.map((row,index)=>'<tr><td><button class="link-button" data-action="finance-largest" data-index="'+index+'">#'+row.id+'</button></td><td>'+esc(row.category)+'</td><td>'+esc(row.payer)+'</td><td>'+esc(row.company)+'</td><td>'+esc(row.beneficiary)+'</td><td>'+esc(reportNo(row.report))+'</td><td><b>'+financeMoney(row.cents)+'</b></td></tr>').join('')+'</tbody></table></div>':'<div class="chart-empty">Sem lançamentos para apresentar.</div>';
  action('finance-largest',el=>{const row=largest[+el.dataset.index];if(row)openFinanceRecords([row],'Lançamento #'+row.id,measure)});
  action('finance-largest-records',()=>openFinanceRecords(largest,'Maiores lançamentos',measure));
}
function drawFinanceEvolution(){
  financialTrend('finance-evolution',current,state.finance.compare?previous:[],{grain:state.finance.grain,currentRange:crossRange(),comparisonRange:state.finance.compare?previousDates:null,onPick:period=>{
    state.finance.timePeriod={side:period.side,key:period.key};resetFinancePath();drawFinance();
  }});
}
function drawFinance(){
  if(!Object.hasOwn(financeDimensions,state.finance.dimension))state.finance.dimension='category';
  if(!Object.hasOwn(financeMeasures,state.finance.measure))state.finance.measure='requested';
  if(!['month','quarter','year'].includes(state.finance.grain))state.finance.grain='month';
  const {measure}=state.finance;
  $('finance-grain').value=state.finance.grain;
  $('finance-compare').checked=Boolean(state.finance.compare);$('finance-compare').disabled=!previousDates;

  const currentTimeline=financialTimeline(current,state.finance.grain),previousTimeline=financialTimeline(previous,state.finance.grain);
  drawFinanceEvolution();
  let timeline=state.finance.timePeriod?.side==='comparison'?previousTimeline:currentTimeline;
  let activeBucket=state.finance.timePeriod?timeline.find(bucket=>bucket.key===state.finance.timePeriod.key):null;
  if(state.finance.timePeriod&&!activeBucket){state.finance.timePeriod=null;resetFinancePath();}
  const scoped=activeBucket?activeBucket.rows:(state.finance.timePeriod?.side==='comparison'?previous:current);
  const totals=reconcileFinance(scoped),prior=reconcileFinance(previous);
  $('finance-recon-counts').innerHTML='<span><b>'+number.format(totals.reportCount)+'</b> relatórios distintos</span><span><b>'+number.format(totals.expenseCount)+'</b> despesas distintas</span>';
  $('finance-recon').innerHTML=[['requested','Solicitado'],['approved','Aprovado'],['removed','Removido'],['undecided','Sem decisão final']].map(([key,title])=>{
    const amount=totals[key],before=prior[key],delta=amount-before;
    const comparisonText=!previousDates?'Sem período comparável':before===0?'Base anterior zerada':`${delta>0?'+':''}${financeMoney(delta)} · ${number.format(delta/Math.abs(before)*100)}%`;
    return '<button class="finance-recon-item '+key+(measure===key?' is-selected':'')+'" data-action="finance-measure-pick" data-measure="'+key+'" aria-pressed="'+(measure===key)+'"><span>'+title+'</span><strong>'+financeMoney(amount)+'</strong><small>'+(activeBucket?'Recorte temporal selecionado':key==='requested'?'Base da reconciliação':esc(comparisonText)+' vs. período anterior')+'</small></button>';
  }).join('');
  $('finance-recon-foot').innerHTML='<span class="finance-equation-check '+(totals.balanced?'is-balanced':'is-unbalanced')+'">'+(totals.balanced?'✓':'!')+' '+(totals.balanced?'Reconciliação fechada ao centavo':'Diferença de '+financeMoney(totals.requested-totals.reconciled))+'</span><span>'+(activeBucket?'Recorte: '+esc(activeBucket.key)+' · ':'')+'Solicitado = aprovado + removido + saldo sem decisão final</span><span>Valores em centavos; arredondamento apenas na exibição.</span>';
  $('finance-period-note').textContent='Data de referência: início do relatório · '+rangeText(...crossRange())+(previousDates?' · comparação '+rangeText(...previousDates):' · sem período comparável');
  const scopeNode=$('finance-time-scope');scopeNode.hidden=!activeBucket;
  scopeNode.innerHTML=activeBucket?'<span>Investigando '+(state.finance.timePeriod.side==='comparison'?'período comparável':'período atual')+' · <b>'+esc(activeBucket.key)+'</b></span><button type="button" class="link-button" data-action="finance-time-clear">Limpar recorte temporal ×</button>':'';

  const investigationRows=filterFinanceInvestigationRows(scoped,financeInvestigationDateFilter());
  syncFinanceInvestigationDate();
  renderFinanceWorkspace(investigationRows,reconcileFinance(investigationRows),activeBucket);
  action('finance-measure-pick',el=>{state.finance.measure=el.dataset.measure;saveFinancePreferences();drawFinance()});
  action('finance-time-clear',()=>{state.finance.timePeriod=null;resetFinancePath();drawFinance()});
  action('finance-detail-report',el=>{
    if(el.dataset.corporate==='true'){showCorporateRequests(el.dataset.report,true);return;}
    openFinanceRecords(rows.filter(row=>row.report===Number(el.dataset.report)),'Relatório de origem · RV-'+String(el.dataset.report).padStart(4,'0'),measure);
  });
}

const financeKey=path=>encodeURIComponent(JSON.stringify(path));
const financePathStartsWith=(path,prefix)=>financeKey(path.slice(0,prefix.length))===financeKey(prefix);
function resetFinancePath(){
  financePath=[];financeExpanded.clear();financeVisible.clear();
}
function cancelFinanceTableCollapse(){
  financeTableCollapseToken++;
  if(financeTableCollapseTween)financeTableCollapseTween.kill();
  financeTableCollapseTween=null;financeTableCollapseTargets=[];
}
function saveFinancePreferences(){
  const {timePeriod,path,...preferences}=state.finance;
  local.set('finance',preferences);
}
function financeInvestigationDateFilter(){
  const filter=state.finance.investigationDate;
  return filter&&typeof filter==='object'?filter:{mode:'all'};
}
function financeDateText(start,end){return niceDate(start)+' a '+niceDate(end)}
function syncFinanceInvestigationDate(){
  const root=$('finance-date-filter');if(!root)return;
  const filter=financeInvestigationDateFilter(),mode=root.querySelector('#finance-date-mode');
  mode.value=['all','month','year','week','custom'].includes(filter.mode)?filter.mode:'all';
  root.querySelector('#finance-date-month').value=filter.mode==='month'?filter.value||'':'';
  root.querySelector('#finance-date-year').value=filter.mode==='year'?filter.value||'':'';
  root.querySelector('#finance-date-week').value=filter.mode==='week'?filter.value||'':'';
  root.querySelector('#finance-date-start').value=filter.mode==='custom'?filter.start||'':'';
  root.querySelector('#finance-date-end').value=filter.mode==='custom'?filter.end||'':'';
  root.querySelectorAll('[data-finance-date-field]').forEach(field=>{field.hidden=field.dataset.financeDateField!==mode.value});
  const range=financeInvestigationDateRange(filter),status=root.querySelector('#finance-date-status');
  if(mode.value==='all')status.textContent='A Mesa acompanha a seleção global; outros blocos não são alterados.';
  else if(range.invalid)status.textContent=mode.value==='custom'?'Informe início e fim válidos, em ordem.':'Selecione o período para aplicar o recorte local.';
  else status.textContent='Data do lançamento (ou início do RV) · '+financeDateText(range.start,range.end)+' · somente nesta Mesa.';
  root.querySelector('#finance-date-clear').hidden=mode.value==='all';
  const from=root.querySelector('#finance-date-start'),to=root.querySelector('#finance-date-end');
  to.min=from.value||'';from.max=to.value||'';
}
function setupFinanceInvestigationDate(){
  const root=$('finance-date-filter');if(!root)return;
  root.addEventListener('change',event=>{
    const filter={...financeInvestigationDateFilter()},[,globalEnd]=crossRange();
    if(event.target.id==='finance-date-mode'){
      filter.mode=event.target.value;
      if(filter.mode==='month')filter.value=globalEnd.slice(0,7);
      else if(filter.mode==='year')filter.value=globalEnd.slice(0,4);
      else if(filter.mode==='week')filter.value=globalEnd;
      else if(filter.mode==='custom'){filter.start='';filter.end='';}
      else filter.mode='all';
    }else if(event.target.id==='finance-date-month')filter.value=event.target.value;
    else if(event.target.id==='finance-date-year')filter.value=event.target.value;
    else if(event.target.id==='finance-date-week')filter.value=event.target.value;
    else if(event.target.id==='finance-date-start')filter.start=event.target.value;
    else if(event.target.id==='finance-date-end')filter.end=event.target.value;
    else return;
    state.finance.investigationDate=filter;
    resetFinancePath();saveFinancePreferences();syncFinanceInvestigationDate();drawFinance();
  });
  root.querySelector('#finance-date-clear').addEventListener('click',()=>{
    state.finance.investigationDate={mode:'all'};resetFinancePath();saveFinancePreferences();syncFinanceInvestigationDate();drawFinance();
  });
  syncFinanceInvestigationDate();
}
function renderFinanceWorkspace(scoped,totals,bucket,{reveal=false,advance=null,focusNext=false,tableMotionKey=null,tableMotionKind=''}={}){
  if(financeTableCollapseTargets.length)cancelFinanceTableCollapse();
  const config=state.finance,{measure}=config,flow=config.view==='flow';
  const extra=Array.isArray(config.extraDimensions)?config.extraDimensions:[];
  const dimensions=[...new Set([config.dimension,config.secondary,...extra].filter(key=>Object.hasOwn(financeDimensions,key)))];
  [config.dimension,config.secondary='',...config.extraDimensions]=dimensions;
  const root=$('finance-tree'),previousRail=root.querySelector('.finance-flow-rail');
  const previousTable=root.querySelector('.finance-table-scroll');
  let tableFlipState=null;
  if(tableMotionKind&&!flow&&previousTable&&motion()&&window.Flip){
    const existing=[...previousTable.querySelectorAll('[data-row-key],.finance-last-level-surface')];
    existing.forEach(el=>{el.dataset.flipId=el.matches('.finance-last-level-surface')?'surface:'+el.dataset.reportKey:'row:'+el.dataset.rowKey});
    if(existing.length)tableFlipState=window.Flip.getState(existing);
    window.Flip.killFlipsOf(existing);
  }
  const position=previousRail?.scrollLeft||0, tablePosition=previousTable?.scrollLeft||0;
  const active=document.activeElement;
  const focusKey=active?.closest('.finance-investigation')?active.dataset.financeFocus:null;
  financeFlowObserver?.disconnect();closeFinancePopover();
  const pathRoot=$('finance-path');
  const nodePaths=new Map();
  const level=(items,path)=>financeInvestigationLevel(items,dimensions[path.length],Object.hasOwn(path.at(-1)||{},'report'),measure)
    .map(node=>{
      node.path=[...path,node.segment];node.key=financeKey(node.path);
      nodePaths.set(node.key,node);return node;
    });
  const columns=[];
  let branch=[],items=scoped;
  while(!Object.hasOwn(branch.at(-1)||{},'expense')){
    const nodes=level(items,branch);
    const selected=nodes.find(node=>node.key===financeKey(financePath.slice(0,branch.length+1)));
    columns.push({path:branch,nodes,selected,summary:branch.length?financialTotals(items):totals});
    if(!selected)break;
    branch=selected.path;items=selected.rows;
  }
  financePath=branch;
  $('finance-dimension').value=config.dimension;
  $('finance-secondary').value=config.secondary;
  $('finance-measure').value=measure;
  $('finance-secondary').querySelectorAll('option').forEach(option=>{option.disabled=option.value===config.dimension});
  for(const key of ['dimension','secondary'])$('finance-'+key).closest('label').hidden=flow;
  root.closest('.finance-investigation').dataset.view=flow?'flow':'table';
  for(const button of root.closest('.finance-investigation').querySelectorAll('[data-action=finance-view]')){
    button.setAttribute('aria-pressed',String(button.dataset.view===(flow?'flow':'table')));
  }
  const trail=columns.flatMap(column=>column.selected?[column.selected]:[]);
  pathRoot.innerHTML='<button type="button" class="link-button finance-path-root" data-action="finance-tree-reset" data-finance-focus="root">'+icon('git-fork')+'Financeiro</button>'+
    (bucket?'<span aria-hidden="true">›</span><b>'+esc(bucket.key)+'</b>':'')+
    (trail.length?trail.map((node,index)=>'<span aria-hidden="true">›</span>'+(index===trail.length-1?'<strong aria-current="location">'+esc(node.type==='expense'?'Despesa #'+node.segment.expense:node.name)+'</strong>':'<button type="button" class="link-button" data-action="finance-path-back" data-key="'+node.key+'" data-finance-focus="crumb-'+node.key+'">'+esc(node.name)+'</button>')).join(''):
      '<span aria-hidden="true">›</span><span>'+dimensions.map(key=>esc(financeDimensions[key])).join(' × ')+'</span>')+
    (!flow&&dimensions.length>2?'<small class="finance-path-dimensions">'+dimensions.map(key=>esc(financeDimensions[key])).join(' × ')+'</small>':'')+
    '<button type="button" class="link-button finance-path-reset" data-action="finance-tree-reset" data-finance-focus="reset">'+(flow?'Reiniciar caminho':'Recolher caminho')+'</button>';

  if(!scoped.length)root.innerHTML='<div class="chart-empty">Nenhuma despesa neste recorte.</div>';
  else if(flow)root.innerHTML=financeFlowMarkup(columns,dimensions,totals,measure,advance);
  else {
    const activeKey=financeKey(financePath);
    const focusDepth=Math.max(0,financePath.length-(Object.hasOwn(financePath.at(-1)||{},'expense')?1:0));
    const columnCount=4+Object.keys(financeMeasures).length;
    const rowFocus=depth=>depth===focusDepth?'finance-focus-level':depth<focusDepth?'finance-past-level':'finance-context-level';
    const expenseSurface=(nodes,report,depth)=>'<tr class="finance-last-level-row"><td colspan="'+columnCount+'"><section class="finance-last-level-surface'+(tableMotionKind==='expand'&&report.key===tableMotionKey?' finance-row-enter':'')+'" data-report-key="'+report.key+'" data-flip-id="surface:'+report.key+'" aria-label="Detalhamento das despesas do relatório RV-'+String(report.number).padStart(4,'0')+'"><header><div><span class="finance-eyebrow">ÚLTIMO NÍVEL · '+number.format(nodes.length)+' LANÇAMENTOS</span><h3>Despesas do relatório RV-'+String(report.number).padStart(4,'0')+'</h3></div><small>Selecione uma despesa para abrir o detalhamento completo.</small></header><div class="finance-last-level-scroll"><table class="finance-last-level-table"><thead><tr><th scope="col">Despesa e data</th><th scope="col">Cliente</th><th scope="col">Pagador / beneficiário</th><th scope="col">Documento</th><th scope="col">Decisão</th><th scope="col">Solicitado</th><th scope="col">Aprovado</th><th scope="col">Removido</th><th scope="col">Sem decisão</th></tr></thead><tbody>'+nodes.map(node=>{
      const row=node.rows[0],selected=node.key===activeKey;
      const document=[row.documentType,row.documentNumber?'Nº '+row.documentNumber:''].filter(Boolean).join(' · ');
      return '<tr class="finance-last-row '+rowFocus(depth)+(selected?' finance-current-row':'')+'" data-depth="'+depth+'" aria-level="'+(depth+1)+'" data-row-key="'+node.key+'" data-flip-id="row:'+node.key+'"><th scope="row"><button type="button" class="link-button finance-expense-link" data-action="finance-expense-detail" data-key="'+node.key+'" data-finance-focus="'+node.key+'"'+(selected?' aria-current="true"':'')+'>'+esc(node.name)+'</button><small>'+niceDate(row.expenseDate||row.date)+' · '+esc(row.category)+'</small></th><td>'+esc(row.client)+'</td><td>'+esc(row.payer)+'<small>'+esc(row.beneficiary)+'</small></td><td>'+esc(document)+'<small>'+esc(row.receiptStatus)+'</small></td><td><span class="finance-decision '+row.financeDecision+'">'+financeDecisionLabel(row)+'</span></td><td class="requested">'+financeMoney(node.totals.requested)+'</td><td class="approved">'+financeMoney(node.totals.approved)+'</td><td class="removed">'+financeMoney(node.totals.removed)+'</td><td class="undecided">'+financeMoney(node.totals.undecided)+'</td></tr>';
    }).join('')+'</tbody></table></div></section></td></tr>';
    const markup=(nodes,depth,parentKey='')=>nodes.map(node=>{
      const leaf=node.type==='expense',report=node.type==='report',expanded=financeExpanded.has(node.key);
      const kind=leaf?'expense-row':report?'relatorio':depth?'cruzamento':'dimensão';
      const integral=leaf||report?financeMoney(node.rows[0].reportCents):'—';
      const cells=Object.keys(financeMeasures).map(key=>'<td class="money-cell '+(key===measure?'measure-focus ':'')+key+'">'+financeMoney(node.totals[key])+'</td>').join('');
      const pathAttrs=' data-key="'+node.key+'" data-finance-focus="'+node.key+'"';
      const row=node.rows[0];
      const selected=node.key===activeKey;
      const animate=tableMotionKind==='expand'&&parentKey===tableMotionKey;
      const label=leaf?'<span class="finance-leaf-mark" aria-hidden="true">↳</span><button type="button" class="link-button finance-expense-link" data-action="finance-expense-detail"'+pathAttrs+(node.key===activeKey?' aria-current="true"':'')+'>'+esc(node.name)+'</button><small>'+niceDate(row.expenseDate||row.date)+' · '+esc(row.category)+(row.financeSlice?.clientAllocation&&node.totals.requested!==row.cents?' · parcela rateada':'')+'</small>':
        '<button type="button" class="finance-tree-toggle" data-action="finance-expand"'+pathAttrs+' aria-expanded="'+expanded+'" aria-label="'+(expanded?'Recolher':'Expandir')+' '+esc(node.name)+'">'+icon(expanded?'chevron-down':'chevron-right')+'</button><span class="finance-level-tag">'+(report?'Relatório':depth?'Cruzamento':'Dimensão')+'</span><span class="finance-node-name">'+esc(node.name)+'</span>'+(report?'<small class="finance-row-hint">recorte × total integral</small>':'');
      const childNodes=!leaf&&expanded?level(node.rows,node.path):[];
      const children=childNodes.length&&childNodes.every(child=>child.type==='expense')?expenseSurface(childNodes,node,depth+1):markup(childNodes,depth+1,node.key);
      const rowClass='finance-tree-row level-'+(leaf?Math.max(4,depth):depth)+' '+kind+' '+rowFocus(depth)+(selected?' finance-current-row':'')+(animate?' finance-row-enter':'');
      return '<tr class="'+rowClass+'" data-depth="'+depth+'" aria-level="'+(depth+1)+'" data-row-key="'+node.key+'" data-flip-id="row:'+node.key+'" data-parent-key="'+parentKey+'"><th scope="row"><div class="finance-tree-label" style="--tree-depth:'+Math.min(depth,5)+'">'+label+'</div></th><td>'+number.format(node.expenseCount)+'</td><td>'+number.format(node.reportCount)+'</td>'+cells+'<td class="report-integral">'+integral+'</td></tr>'+children;
    }).join('');
    if(window.gsap)window.gsap.killTweensOf(root.querySelectorAll('.finance-tree-row.finance-row-enter,.finance-last-level-surface.finance-row-enter'));
    const measureHeaders=Object.entries(financeMeasures).map(([key,title])=>'<th scope="col" class="'+key+'">'+esc(title)+'</th>').join('');
    root.innerHTML='<div class="finance-table-scroll" tabindex="0" aria-label="Tabela de investigação"><table class="data-table finance-hierarchy"><thead><tr><th scope="col">Caminho de investigação</th><th scope="col">Despesas</th><th scope="col">Relatórios</th>'+measureHeaders+'<th scope="col">Total integral do relatório</th></tr></thead><tbody>'+markup(columns[0].nodes,0)+'</tbody></table></div>';
    root.firstElementChild.scrollLeft=tablePosition;
    if(tableFlipState&&window.Flip){
      const targets=root.querySelectorAll('[data-flip-id]');
      window.Flip.from(tableFlipState,{targets,duration:.65,ease:'power2.out',scale:false,prune:true,fade:false,overwrite:true});
    }
    const entering=root.querySelectorAll('.finance-tree-row.finance-row-enter,.finance-last-level-surface.finance-row-enter');
    if(entering.length&&motion()&&window.gsap){
      window.gsap.fromTo(entering,{autoAlpha:0,y:6},{autoAlpha:1,y:0,duration:.28,stagger:.035,ease:'power2.out',clearProps:'opacity,visibility,transform',overwrite:true,onComplete:()=>entering.forEach(row=>row.classList.remove('finance-row-enter'))});
    }else entering.forEach(row=>row.classList.remove('finance-row-enter'));
  }

  icons();
  const rail=root.querySelector('.finance-flow-rail');
  const cardFor=key=>root.querySelector('.finance-flow-node[data-key="'+CSS.escape(key)+'"]');
  const updateRail=()=>{
    for(const button of root.querySelectorAll('[data-action=finance-pan]')){
      button.disabled=button.dataset.direction==='-1'?rail.scrollLeft<2:rail.scrollWidth-rail.clientWidth-rail.scrollLeft<2;
    }
    repositionFinancePopover();
  };
  const showLevel=(column,focus=false,align=true)=>{
    if(!column)return;
    const bounds=rail.getBoundingClientRect(),target=column.getBoundingClientRect();
    if(align||target.right>bounds.right||target.left<bounds.left){
      rail.scrollBy({left:align||target.left<bounds.left?target.left-bounds.left:target.right-bounds.right,behavior:motion()?'smooth':'instant'});
    }
    if(focus){
      column.focus({preventScroll:true});
    }
  };
  if(rail){
    rail.scrollLeft=position;
    installFinanceRail(rail,updateRail);
    const revealFlowCard=key=>{
      const card=rail.querySelector('.finance-flow-node[data-key="'+CSS.escape(key)+'"]');
      if(!card)return;
      card.classList.add('finance-flow-revealed','finance-flow-card-enter');
      card.addEventListener('animationend',()=>card.classList.remove('finance-flow-card-enter'),{once:true});
    };
    const finishFlow=()=>{
      const arriving=rail.querySelector('.finance-flow-arrive');
      arriving?.querySelectorAll('.finance-flow-node:not(.finance-flow-revealed)').forEach(card=>revealFlowCard(card.dataset.key));
      arriving?.classList.remove('finance-flow-arrive');
      arriving?.removeAttribute('aria-busy');
      connectFinanceLevels(rail);
    };
    connectFinanceLevels(rail,motion()?advance:null,revealFlowCard,finishFlow);
    financeFlowObserver=new ResizeObserver(()=>{
      if(!rail.querySelector('.finance-flow-arrive'))connectFinanceLevels(rail,null,revealFlowCard,finishFlow);
      updateRail();
    });
    financeFlowObserver.observe(rail.querySelector('.finance-flow-track'));
    financeFlowObserver.observe(rail);
    if(advance!==null)showLevel(rail.querySelectorAll('.finance-flow-column')[advance],focusNext,false);
    else if(reveal)showLevel(rail.querySelector('.finance-flow-column:last-child'),false,false);
    updateRail();

    const preview=(anchor,delay)=>{
      if(!anchor||anchor.dataset.key===financePreviewBlocked||financePopoverAnchor?.matches(':not([data-preview])'))return;
      const node=nodePaths.get(anchor.dataset.key);
      if(!node)return;
      clearTimeout(financePreviewTimer);
      financePreviewTimer=setTimeout(()=>{
        if(anchor.isConnected)openFinancePopover(anchor,node,columns[node.path.length-1].summary,measure);
      },delay);
    };
    rail.addEventListener('pointerover',event=>{
      const anchor=event.target.closest('[data-preview]');
      if(event.pointerType==='touch'||event.buttons)return;
      releaseFinancePreviewClick(event);
      if(!financePreviewClick&&!anchor?.contains(event.relatedTarget))preview(anchor,120);
    });
    rail.addEventListener('pointerout',event=>{
      const anchor=event.target.closest('[data-preview]');
      if(anchor&&!anchor.contains(event.relatedTarget))leaveFinancePreview();
    });
    rail.addEventListener('pointerdown',()=>{
      clearTimeout(financePreviewTimer);
      if(financePopoverAnchor?.matches('[data-preview]'))closeFinancePopover();
    });
    rail.addEventListener('focusin',event=>{
      if(event.target.matches('[data-preview]:focus-visible'))preview(event.target,0);
    });
    rail.addEventListener('focusout',event=>{
      if(event.target.matches('[data-preview]')){
        if(event.relatedTarget&&event.target.dataset.key===financePreviewBlocked)financePreviewBlocked=null;
        leaveFinancePreview();
      }
    });
  }
  if(focusKey&&!focusNext)root.closest('.finance-investigation').querySelector('[data-finance-focus="'+CSS.escape(focusKey)+'"]')?.focus({preventScroll:true});

  const redraw=opts=>renderFinanceWorkspace(scoped,totals,bucket,opts);
  const follow=node=>{
    financePath=node.path;
    for(let n=1;n<=node.path.length;n++)if(!Object.hasOwn(node.path[n-1],'expense'))financeExpanded.add(financeKey(node.path.slice(0,n)));
  };
  action('finance-view',el=>{if(config.view===el.dataset.view)return;config.view=el.dataset.view;saveFinancePreferences();redraw({reveal:true})});
  action('finance-tree-reset',()=>{resetFinancePath();redraw({reveal:true})});
  action('finance-path-back',el=>{const node=nodePaths.get(el.dataset.key);if(node){follow(node);redraw({reveal:true})}});
  action('finance-expand',el=>{
    const node=nodePaths.get(el.dataset.key);if(!node)return;
    if(financeExpanded.has(node.key)){
      cancelFinanceTableCollapse();
      for(const key of financeExpanded)if(financePathStartsWith(JSON.parse(decodeURIComponent(key)),node.path))financeExpanded.delete(key);
      if(financePathStartsWith(financePath,node.path))financePath=node.path.slice(0,-1);
      const parentKey=node.path.length>1?financeKey(node.path.slice(0,-1)):node.key;
      const toggle=root.querySelector('.finance-tree-row[data-row-key="'+CSS.escape(node.key)+'"] .finance-tree-toggle');
      toggle?.setAttribute('aria-expanded','false');
      if(toggle)toggle.setAttribute('aria-label','Expandir '+node.name);
      const focusDepth=Math.max(0,financePath.length-(Object.hasOwn(financePath.at(-1)||{},'expense')?1:0));
      const activeKey=financeKey(financePath);
      root.querySelectorAll('.finance-tree-row,.finance-last-row').forEach(row=>{
        const depth=Number(row.dataset.depth),key=row.dataset.rowKey;
        row.classList.toggle('finance-focus-level',depth===focusDepth);
        row.classList.toggle('finance-past-level',depth<focusDepth);
        row.classList.toggle('finance-context-level',depth>focusDepth);
        row.classList.toggle('finance-current-row',key===activeKey);
      });
      const leaving=[...root.querySelectorAll('.finance-hierarchy [data-row-key],.finance-hierarchy .finance-last-level-surface')].filter(item=>{
        const key=item.matches('.finance-last-level-surface')?item.dataset.reportKey:item.dataset.rowKey;
        if(!key)return false;
        const itemPath=JSON.parse(decodeURIComponent(key));
        return (item.matches('.finance-last-level-surface')||key!==node.key)&&financePathStartsWith(itemPath,node.path);
      });
      if(!motion()||!window.gsap||!leaving.length){redraw({tableMotionKey:parentKey,tableMotionKind:'collapse'});return}
      financeTableCollapseTargets=leaving;
      const token=financeTableCollapseToken;
      const rows=leaving.filter(item=>item.matches('tr'));
      const cells=rows.flatMap(row=>[...row.cells]);
      window.gsap.set(cells,{overflow:'hidden'});
      financeTableCollapseTween=window.gsap.timeline({onComplete:()=>{
        if(token!==financeTableCollapseToken)return;
        financeTableCollapseTargets=[];financeTableCollapseTween=null;
        redraw({tableMotionKey:parentKey,tableMotionKind:'collapse'});
      }});
      financeTableCollapseTween.to(cells,{height:0,paddingTop:0,paddingBottom:0,borderBottomWidth:0,duration:.65,ease:'power2.inOut',overwrite:true},0)
        .to(rows,{autoAlpha:0,duration:.52,ease:'power2.in'},0)
        .to(leaving.filter(item=>item.matches('.finance-last-level-surface')),{height:0,autoAlpha:0,duration:.65,ease:'power2.inOut',overwrite:true},0);
    }else{
      cancelFinanceTableCollapse();
      follow(node);redraw({tableMotionKey:node.key,tableMotionKind:'expand'});
    }
  });
  action('finance-flow-pick',(el,event)=>{
    const node=nodePaths.get(el.dataset.key);
    if(!node)return;
    if(node.type!=='expense'){
      financePreviewBlocked=node.key;
      if(event.detail>0)financePreviewClick=[event.clientX,event.clientY];
      closeFinancePopover();
      if(!financePathStartsWith(financePath,node.path)){
        follow(node);redraw({advance:node.path.length,focusNext:event.detail===0});
      }else showLevel(el.closest('.finance-flow-column').nextElementSibling,event.detail===0,false);
      return;
    }
    const summary=columns[node.path.length-1].summary;
    if(!financePathStartsWith(financePath,node.path)){follow(node);redraw()}
    openFinancePopover(cardFor(node.key),node,summary,measure,event.detail===0);
  });
  action('finance-popover-close',()=>closeFinancePopover(true));
  action('finance-expense-detail',el=>{
    const node=nodePaths.get(el.dataset.key);if(!node)return;
    const anchor=financePopoverAnchor||el;
    if(!flow){follow(node);redraw()}
    openFinanceDetail(node.rows[0],anchor);
  });
  action('finance-pan',el=>{
    if(!rail)return;
    const columns=[...rail.querySelectorAll('.finance-flow-column')];
    const bounds=rail.getBoundingClientRect(),direction=Number(el.dataset.direction);
    const target=direction>0?columns.find(col=>col.getBoundingClientRect().right>bounds.right+2):
      columns.findLast(col=>col.getBoundingClientRect().left<bounds.left-2);
    closeFinancePopover();
    showLevel(target);
  });
  action('finance-flow-more',el=>{
    const column=columns[Number(el.dataset.depth)],key=financeKey(column.path);
    const limit=financeVisible.get(key)||financePageSize;
    financeVisible.set(key,limit+financePageSize);redraw();
    cardFor(column.nodes[limit]?.key)?.focus({preventScroll:true});
  });
  action('finance-flow-dimension',el=>{
    const depth=Number(el.dataset.depth),key=el.value;
    if(depth>dimensions.length||(key&&!Object.hasOwn(financeDimensions,key))||dimensions.some((dimension,i)=>dimension===key&&i!==depth))return;
    const next=key?[...dimensions.slice(0,depth),key,...dimensions.slice(depth+1)]:dimensions.slice(0,depth);
    [config.dimension,config.secondary='',...config.extraDimensions]=next;
    financePath=financePath.slice(0,depth);financeExpanded.clear();
    for(let n=1;n<=financePath.length;n++)financeExpanded.add(financeKey(financePath.slice(0,n)));
    saveFinancePreferences();redraw({reveal:true});
  });
}

function financeFlowMarkup(columns,dimensions,totals,measure,advance){
  const root='<section class="finance-flow-root" aria-label="Total do recorte"><header><span>'+icon('git-fork')+'</span><h3>Total do recorte</h3></header><div class="finance-flow-total"><small>'+esc(financeMeasures[measure])+'</small><strong>'+financeMoney(totals[measure])+'</strong></div><div class="finance-flow-counts"><span><b>'+number.format(totals.reportCount)+'</b> relatórios</span><span><b>'+number.format(totals.expenseCount)+'</b> despesas</span></div></section>';
  const steps=columns.map(({path,nodes,selected,summary},depth)=>{
    const dimension=dimensions[depth],expenses=Object.hasOwn(path.at(-1)||{},'report');
    const title=dimension?financeDimensions[dimension]:expenses?'Despesas':'Relatórios';
    const choices=Object.fromEntries(Object.entries(financeDimensions).filter(([key])=>key===dimension||!dimensions.includes(key)));
    const selector=!expenses&&(Object.keys(choices).length||depth>0&&dimension)?
      '<select class="finance-flow-dimension" data-depth="'+depth+'" data-finance-focus="dimension-'+depth+'" aria-label="'+(dimension?'Alterar dimensão da coluna '+(depth+1):'Adicionar próxima dimensão')+'">'+(depth?'<option value="">'+(dimension?'Ir direto aos relatórios':'+ Adicionar dimensão')+'</option>':'')+options(choices,dimension)+'</select>':'';
    const limit=financeVisible.get(financeKey(path))||financePageSize;
    const visible=nodes.slice(0,limit);
    if(selected&&!visible.includes(selected))visible.push(selected);
    const remaining=nodes.length-visible.length;
    const arriving=motion()&&depth===advance;
    return '<section class="finance-flow-column'+(arriving?' finance-flow-arrive':'')+'" tabindex="-1"'+(arriving?' aria-busy="true"':'')+' aria-label="'+esc(title)+'"><header><div><span class="finance-flow-step">'+String(depth+1).padStart(2,'0')+'</span><h3>'+esc(title)+'</h3><small>'+number.format(nodes.length)+'</small></div>'+selector+'</header><div class="finance-flow-list">'+
      visible.map(node=>{
        const chosen=node.key===selected?.key,row=node.rows[0],amount=node.totals[measure];
        const share=summary[measure]>0?Math.max(0,Math.min(100,amount/summary[measure]*100)):0;
        const count=number.format(node.expenseCount)+(node.expenseCount===1?' despesa':' despesas');
        const meta=node.type==='expense'?(row.category+' · '+niceDate(row.expenseDate||row.date)):
          node.type==='report'?count+' · Total do relatório '+financeMoney(row.reportCents):
          number.format(node.reportCount)+' rel. · '+count;
        return '<button type="button" class="finance-flow-node '+measure+'" aria-pressed="'+chosen+'" '+(expenses?'aria-expanded="false" aria-haspopup="dialog" aria-controls="finance-popover"':'data-preview')+' data-action="finance-flow-pick" data-key="'+node.key+'" data-finance-focus="'+node.key+'"><span class="finance-flow-name">'+esc(node.name)+'</span>'+icon(expenses?'file-text':'chevron-right')+'<strong>'+financeMoney(amount)+'</strong><small>'+esc(meta)+'</small><span class="finance-flow-share" aria-hidden="true"><i style="--share:'+share+'%"></i></span></button>';
      }).join('')+'</div>'+
      (remaining?'<button type="button" class="button finance-flow-more" data-action="finance-flow-more" data-depth="'+depth+'">'+icon('plus')+'Mostrar mais <small>'+number.format(remaining)+'</small></button>':'')+'</section>';
  }).join('');
  return '<div class="finance-flow"><div class="finance-flow-toolbar">'+root+
    '<div class="finance-flow-pan" role="group" aria-label="Navegação horizontal"><button type="button" class="icon-button" data-action="finance-pan" data-direction="-1" aria-label="Voltar um nível" title="Voltar um nível">'+icon('arrow-left')+'</button><button type="button" class="icon-button" data-action="finance-pan" data-direction="1" aria-label="Avançar um nível" title="Avançar um nível">'+icon('arrow-right')+'</button></div></div>'+
    '<div class="finance-flow-rail" tabindex="0" aria-label="Níveis da investigação"><div class="finance-flow-track"><svg class="finance-flow-links" aria-hidden="true" focusable="false"></svg>'+steps+'</div></div></div>';
}

function repositionFinancePopover(){
  const popover=$('finance-popover');
  if(popover.matches(':popover-open'))positionFinancePopover(popover,financePopoverAnchor);
}
function closeFinancePopover(restoreFocus=false){
  clearTimeout(financePreviewTimer);
  const popover=$('finance-popover'),anchor=financePopoverAnchor;
  if(popover.matches(':popover-open'))popover.hidePopover();
  clearFinancePopoverAnchor();
  if(restoreFocus)anchor?.focus({preventScroll:true});
}
function clearFinancePopoverAnchor(){
  if(financePopoverAnchor?.matches('[data-preview]'))financePopoverAnchor.removeAttribute('aria-describedby');
  else financePopoverAnchor?.setAttribute('aria-expanded','false');
  financePopoverAnchor=null;
}
function leaveFinancePreview(){
  clearTimeout(financePreviewTimer);
  if(financePopoverAnchor?.matches('[data-preview]'))financePreviewTimer=setTimeout(()=>closeFinancePopover(),130);
}
function releaseFinancePreviewClick(event){
  if(financePreviewClick&&(event.clientX!==financePreviewClick[0]||event.clientY!==financePreviewClick[1])){
    financePreviewClick=null;financePreviewBlocked=null;
  }
}
const financeDecisionLabel=row=>row.financeDecision==='rejected'?'Rejeitada':row.financeDecision==='approved'?'Aprovada':row.financeDecision==='partial'?(row.financeProvisional?'Decidida parcialmente':'Aprovação parcial'):'Sem decisão final';
function openFinancePopover(anchor,node,parent,measure,keyboard){
  if(!anchor)return;
  closeFinancePopover();
  const popover=$('finance-popover'),row=node.rows[0],leaf=node.type==='expense';
  const caption=node.type==='group'?financeDimensions[node.segment.dimension]:leaf?row.category:'Relatório';
  const participation=parent[measure]>0?number.format(node.totals[measure]/parent[measure]*100)+'% do grupo pai':'';
  const field=(title,value)=>'<div><dt>'+esc(title)+'</dt><dd>'+esc(value)+'</dd></div>';
  const fields=leaf?field('Situação',financeDecisionLabel(row))+field('Data',niceDate(row.expenseDate||row.date))+
    field('Relatório','RV-'+String(row.report).padStart(4,'0'))+field('Solicitado integral',financeMoney(row.cents))+
    field('Aprovado no recorte',financeMoney(node.totals.approved))+field('Removido no recorte',financeMoney(node.totals.removed)):
    field('Relatórios',number.format(node.reportCount))+field('Despesas',number.format(node.expenseCount))+
    (node.type==='report'?field('Solicitado integral',financeMoney(row.reportCents)):'');
  const footer=leaf?'<footer><button type="button" class="button soft" data-action="finance-expense-detail" data-key="'+node.key+'">'+icon('file-search')+'Detalhar despesa</button></footer>':'';
  popover.setAttribute('role',leaf?'dialog':'tooltip');
  popover.innerHTML='<header><div><small>'+esc(caption)+'</small><h3 id="finance-popover-title">'+esc(node.name)+'</h3></div>'+(leaf?btn('finance-popover-close','x','Fechar resumo'):'')+'</header>'+
    '<div class="finance-popover-metric"><small>'+esc(financeMeasures[measure])+' no recorte</small><b>'+financeMoney(node.totals[measure])+'</b>'+
    (participation?'<small>'+esc(participation)+'</small>':'')+'</div><dl>'+fields+'</dl>'+footer;
  financePopoverAnchor=anchor;
  if(leaf)anchor.setAttribute('aria-expanded','true');
  else anchor.setAttribute('aria-describedby',popover.id);
  popover.showPopover({source:anchor});icons();repositionFinancePopover();
  if(leaf&&keyboard&&popover.matches(':popover-open'))popover.querySelector('footer button').focus({preventScroll:true});
}
function openFinanceDetail(row,anchor){
  if(!row)return;
  closeFinancePopover();
  financeDialogAnchor=anchor?.dataset.financeFocus;
  const panel=$('finance-detail');
  renderFinanceDetail(row);
  panel.querySelector('.finance-detail-actions').insertAdjacentHTML('beforeend',btn('close:finance-detail','x','Fechar detalhe'));
  icons();
  if(!panel.open)panel.showModal();
  panel.scrollTop=0;
  panel.querySelector('[data-action="close:finance-detail"]').focus({preventScroll:true});
}
function renderFinanceDetail(row){
  const panel=$('finance-detail');if(!panel)return;
  if(!row.expenseDate)row={...row,expenseDate:row.date,description:row.description||row.category};
  const full=rows.filter(item=>item.report===row.report),reportTotals=financialTotals(full),slice=financialTotals([row]);
  const decision=financeDecisionLabel(row);
  const fieldLine=(name,value)=>'<div class="finance-detail-field"><span>'+name+'</span><strong>'+esc(value||'Não informado')+'</strong></div>';
  const attachments=row.attachments||[];
  const corporate=Boolean(row.corporateRequest);
  const context=[fieldLine('Pagador',row.payer),fieldLine('Beneficiário',row.beneficiary),
    ...(corporate?[]:[fieldLine('Cliente vinculado',row.client),fieldLine('Técnicos relacionados',(row.team||[row.tech]).join(', '))]),
    fieldLine('Empresa do relatório',row.company),...(corporate?[]:[fieldLine('Área',row.area),fieldLine('Centro de custo',row.center),
      fieldLine('Viagem e visita',`Viagem ${row.trip} · Visita ${row.visit}`),
      fieldLine('Rateio',row.clientAllocations?.length>1?row.financeSlice?.allocationSource||row.clientAllocations[0].source:'Sem rateio entre clientes')])].join('');
  const attachmentMarkup=attachments.map(file=>'<li><i data-lucide="paperclip" aria-hidden="true"></i><span><b>'+esc(file.name)+'</b><small>'+esc(file.type)+' · '+number.format(file.size/1024)+' KB · '+esc(file.source)+'</small></span>'+
    (corporate&&file.url?'<a href="'+esc(file.url)+'" target="_blank" rel="noopener">Abrir comprovante</a>':'<span class="simulated-label">SIMULADO</span>')+'</li>').join('');
  const financeContext=corporate?fieldLine('Custo empresarial solicitado',financeMoney(row.corporateCostCents)||'R$ 0,00')+
    fieldLine(row.financeProvisional?'Aceito provisoriamente pela empresa':'Pago diretamente pela empresa',financeMoney(row.financeProvisional?row.provisionalCompanyPaidCents:row.companyPaidCents)||'R$ 0,00')+
    fieldLine(row.financeProvisional?'Reembolso provisório ao colaborador':'Reembolso ao colaborador',financeMoney(row.financeProvisional?row.provisionalEmployeeReimbursementCents:row.employeeReimbursementCents)||'R$ 0,00')+
    (row.financeProvisional?fieldLine('Redução provisória',financeMoney(row.provisionalRemovedCents)||'R$ 0,00'):''):
    fieldLine('Despesas deste relatório, sem rateio por cliente',financeMoney(reportTotals.requested));
  panel.innerHTML='<header class="finance-detail-head"><div><span class="finance-eyebrow">05 · DETALHAMENTO COMPLETO</span><h2 id="finance-detail-title">'+(corporate?'Solicitação '+esc(row.identifier):'Despesa #'+row.id)+' · '+esc(row.description)+'</h2><p>'+esc(row.category)+' · lançada em '+niceDate(row.expenseDate)+' · '+(corporate?'solicitação corporativa':'relatório iniciado em '+niceDate(row.date))+'</p></div><div class="finance-detail-actions"><span class="finance-decision '+row.financeDecision+'">'+decision+'</span>'+btn('finance-detail-report','file-search',corporate?'Abrir solicitação de origem':'Abrir relatório de origem',true)+'</div></header><div class="finance-detail-ledger"><div><span>Solicitado no recorte</span><b>'+financeMoney(slice.requested)+'</b></div><div><span>Aprovado no recorte</span><b>'+financeMoney(slice.approved)+'</b></div><div><span>Removido no recorte</span><b>'+financeMoney(slice.removed)+'</b></div><div><span>Sem decisão final no recorte</span><b>'+financeMoney(slice.undecided)+'</b></div><div><span>Solicitado no item integral</span><b>'+financeMoney(row.cents)+'</b></div></div><div class="finance-detail-columns"><section><h3>Contexto da despesa</h3><div class="finance-detail-grid">'+context+'</div><h3>Justificativas e observações</h3><div class="finance-reasons">'+fieldLine('Descrição / fornecedor',row.description)+fieldLine('Finalidade da solicitação',row.reportPurpose)+fieldLine('Motivo de recusa / corte',row.refusalReason)+fieldLine('Motivo de rejeição',row.rejectionReason)+fieldLine('Observação da despesa',row.observation)+fieldLine('Observação do relatório',row.reportObservation)+'</div></section><section><h3>Documento e comprovantes</h3><div class="finance-document-summary">'+fieldLine('Tipo do documento',row.documentType)+fieldLine('Número do documento',row.documentNumber)+fieldLine('Comprovantes',row.hasReceipt?'Arquivos vinculados ao item':'Indisponível')+'</div><ul class="finance-attachments">'+(attachmentMarkup||'<li class="empty-attachment">Nenhum comprovante vinculado a este item.</li>')+'</ul><h3>Conciliação do relatório</h3><div class="finance-report-total"><span>'+ (corporate?'Custo solicitado na solicitação':'Despesas deste relatório, sem rateio por cliente')+'</span><b>'+financeMoney(reportTotals.requested)+'</b></div>'+financeContext+'<div class="finance-report-total"><span>Adiantamento informado</span><b>'+financeMoney(row.advanceCents||0)+'</b></div></section></div>'+(corporate?'':'<p class="finance-simulation-note">Ambiente de homologação. Nenhum arquivo real é aberto ou transmitido.</p>');
  if(integrated){
    const unavailable=panel.querySelector('.empty-attachment');
    if(unavailable)unavailable.textContent='A Mesa não carrega comprovantes; consulte o relatório de origem.';
    const receiptLabel=[...panel.querySelectorAll('.finance-document-summary .finance-detail-field')].find(field=>field.firstElementChild.textContent==='Comprovante legado');
    if(receiptLabel){receiptLabel.firstElementChild.textContent='Comprovantes';receiptLabel.lastElementChild.textContent='Consulte o relatório de origem';}
    panel.querySelector('.finance-simulation-note').textContent='Dados financeiros da homologação. A Mesa não abre nem transmite arquivos.';
  }
  const originAction=panel.querySelector('[data-action="finance-detail-report"]');
  originAction.dataset.report=corporate?row.requestId:row.report;
  if(corporate)originAction.dataset.corporate='true';else delete originAction.dataset.corporate;
  icons();
}
function renderPage(force=false){
  clearActions();
  if($('content').dataset.page!==state.page||force)mountPage(state.page);
  placeSpot();
  $('kpis').hidden=['expenses','clients','explorer'].includes(state.page);
  if(state.page==='overview'){
    renderOverview();refreshMap();return;
  }
  if(!financeReady)return;
  if(state.page==='expenses'){
    drawFinance();return;
  }
  if(state.page==='clients'){
    $('spotlight').hidden=true;
    renderClientsWorkspace();return;
  }
  const data=current;
  function display(id,dim,metric,kind,limit=12,secondary=''){
    if(!$(id))return;
    const g=groups(data,dim,metric,'month',secondary).slice(0,limit);
    grouped(id,g,metric,kind,label,p=>pickGroup(p,dim,$(id+'-panel').querySelector('h2').textContent,secondary));
    action('records:'+id,()=>openRecords(g.flatMap(p=>p.rows),$(id+'-panel').querySelector('h2').textContent,metric));
  }
  function rankList(id,dim,k,highest){
    if(!$(id))return;
    const g=groups(data,dim,k).slice(0,highest);
    const root=$(id), previousOrder=[...root.querySelectorAll('strong')].map(x=>x.textContent).join('|');
    root.innerHTML=ranking(g,k,id+'-pick');
    if(previousOrder&&previousOrder!==g.map(p=>label(p.name)).join('|'))animate(root.querySelectorAll('li'),{stagger:prefs.stagger/1000});
    action(id+'-pick',e=>{const p=g[+e.dataset.index];if(p)pickGroup(p,dim,$(id+'-panel').querySelector('h2').textContent)});
  }
  function timeGraph(id,k){
    if(!$(id))return;
    const series=alignedTrend(data,previous,k,state.grain,...crossRange(),previous.length?previousDates:null);
    const name=$(id+'-panel').querySelector('h2').textContent;
    if(!data.length)chart(id,null);
    else trend(id,series,k,{kind:state.chartStyle,zoom:true,onPick:p=>chooseRange([p],name),onRange:p=>chooseRange(p,name)});
    action('records:'+id,()=>openRecords(data,name,k));
  }
  timeGraph('evolution',state.metric);timeGraph('client-trend','total');
  display('composition','category','total','donut');display('payers','payer','total','donut');
  display('expense-tree','category','total','treemap');display('expense-stack','company','total','bar',100,'area');
  display('client-bars','client','total','ranking',8);display('client-cost','client','tripAvg','ranking',8);
  display('tech-km','tech','km','ranking',10);
  rankList('client-rank','client',state.page==='clients'?'visits':'total',6);rankList('tech-rank','tech','visits',6);
  if($('expense-mini'))$('expense-mini').innerHTML=numericMinis(['total','average','median','count']);
  if($('travel-mini'))$('travel-mini').innerHTML=numericMinis(['km','trips','clients','total','tripAvg','perKm']);
  if($('expense-hist')){
    if(data.length)histogram('expense-hist',data,g=>openRecords(g.rows,'Faixa · '+g.name,'count'));
    else chart('expense-hist',null);
    action('records:expense-hist',()=>openRecords(data,'Faixas de valor','count'));
  }
  if($('expense-heat')){
    const weekly=groups(data.map(r=>({...r,weekday:['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][new Date(r.date).getUTCDay()]})),'date','total','week','weekday').slice(-210);
    grouped('expense-heat',weekly,'total','heatmap',label,g=>openRecords(g.rows,g.name+' · '+g.segment));
    action('records:expense-heat',()=>openRecords(data,'Calendário de despesas'));
  }
  if($('outliers')){
    const sorted=[...data].sort((a,b)=>b.cents-a.cents), limit=sorted.length?sorted[Math.floor((sorted.length-1)*.05)].cents:Infinity;
    const outliers=sorted.filter(r=>r.cents>=limit);
    $('outliers').innerHTML=ranking(outliers.slice(0,5).map(r=>({name:r.category+' · #'+r.id,value:r.cents})),'total','outlier-pick')+
      btn('outlier-records','list','Consultar atípicas',true);
    action('outlier-records',()=>openRecords(outliers,'Despesas atípicas'));
    action('outlier-pick',e=>openRecords([outliers[+e.dataset.index]],'Despesa atípica'));
  }
  if($('tech-scatter')){
    if(!data.length)chart('tech-scatter',null);
    else scatter('tech-scatter',groups(data,'tech','total'),g=>pickGroup(g,'tech','Visitas e despesas'));
    action('records:tech-scatter',()=>openRecords(data,'Visitas e despesas','visits','visit'));
  }
  if($('geo-chart'))refreshMap();
  if($('analysis-chart'))drawAnalysis();
}

function showDesign(){
  const ranges={
    density:['Espaçamento',8,27,1],radius:['Arredondamento',0,8,1],duration:['Duração (ms)',200,1200,20],
    motion:['Intensidade',0,2,.25],stagger:['Stagger (ms)',0,80,1],
  };
  const shellRanges={
    frameGap:['Margem externa',8,12,1],frameRadius:['Raio da estrutura',18,24,1],contentRadius:['Raio do conteúdo',16,20,1],
    contentPadding:['Espaço interno',16,24,1],shellShadow:['Sombra da estrutura',0,1,.05],
    surfaceContrast:['Contraste das superfícies',0,1,.05],
  };
  const tabRanges={tabActiveSize:['Tamanho da aba ativa',28,34,1],tabInactiveSize:['Tamanho das abas inativas',12,16,1],
    tabCurve:['Raio das curvas côncavas',10,28,1],tabSpeed:['Velocidade da transição',350,750,10]};

  const identityLabels={gradient:'Gradiente',glow:'Iluminação',shadow:'Profundidade',border:'Contraste das bordas',
    radius:'Arredondamento da identidade',glass:'Transparência',cobalt:'Azul cobalto'};
  const paletteKey=globalPaletteKey(prefs.theme);
  const paletteChoices='<fieldset class="global-palette-picker"><legend>Paleta global</legend><div class="global-palette-options">'+
    paletteSamples(prefs.theme,'global-palette',prefs[paletteKey])+
    '</div></fieldset>';
  $('design').innerHTML='<div class="panel-head"><div><h2>Design Playground</h2><p>Acabamento e movimento</p></div>'+btn('close:design','x','Fechar')+'</div>'+
    '<div class="analysis-bar">'+btn('chart-studio','swatch-book','Chart Studio',true)+'</div>'+
    '<section class="identity-controls"><h3>Identidade visual</h3><div class="design-grid">'+
    field('Identidade','identity-name',identityOptions,identity.name)+
    field('Tema','design-theme',{light:'Claro',dark:'Escuro'},prefs.theme)+
    field('Acabamento da navbar','design-sidebarFinish',sidebarFinishes,prefs.sidebarFinish)+paletteChoices+
    (identity.name==='graphite'?
      field('Acabamento','identity-finish',{subtle:'Subtle',balanced:'Balanced',expressive:'Expressive'},identity.finish)+
      field('Fonte','identity-font',fontOptions,identity.font)+
      '<label class="studio-check"><input type="checkbox" id="identity-integrated" '+(identity.integrated?'checked':'')+'> KPIs integrados</label>'+
      Object.entries(identityRanges).map(([k,[min,max,step]])=>'<label><span>'+identityLabels[k]+' · <output id="identity-value-'+k+'">'+identity[k]+'</output></span><input id="identity-'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+identity[k]+'"></label>').join(''):'')+
    '</div></section>'+
    '<div class="design-grid">'+field('Preset','design-preset',{'':'Personalizado',graphiteReference:'Graphite & Petroleum — Referência homologada',...Object.fromEntries(Object.keys(presets).map(k=>[k,k]))},'')+
    (identity.name==='original'?field('Superfícies','design-surface',{clean:'Neutras',tonal:'Tonais'},prefs.surface)+
    field('Sombras','design-shadow',{0:'Nenhuma',1:'Suave',2:'Difusa'},prefs.shadow)+
    field('KPI principal','design-hero',{gradient:'Gradiente',ink:'Sólido', 'soft-hero':'Tonal'},prefs.hero):'')+
    Object.entries(ranges).filter(([k])=>k!=='radius'||identity.name==='original').map(([k,[t,min,max,step]])=>'<label><span>'+t+' · <output id="design-value-'+k+'">'+prefs[k]+'</output></span><input id="design-'+k+'" type="range" value="'+prefs[k]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+'</div>'+
     '<section class="shell-controls identity-controls"><h3>Estrutura da aplicação</h3><div class="design-grid">'+
    field('Estrutura','design-frame',{original:'Original',petroleum:'Petroleum Shell'},prefs.frame)+
    Object.entries(shellRanges).map(([k,[t,min,max,step]])=>'<label><span>'+t+' · <output id="design-value-'+k+'">'+prefs[k]+'</output></span><input id="design-'+k+'" type="range" value="'+prefs[k]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+
     '</div></section><section class="shell-controls identity-controls"><h3>Petroleum Connected Tabs</h3><p class="meta">Navegação conectada experimental; a estrutura lateral original pode ser restaurada.</p><div class="design-grid">'+
     Object.entries(tabRanges).map(([k,[t,min,max,step]])=>'<label><span>'+t+' · <output id="design-value-'+k+'">'+prefs[k]+'</output></span><input id="design-'+k+'" type="range" value="'+prefs[k]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+
     '</div></section>'+
    '<h3 class="mt-3 fs-6">Motion Lab</h3><div class="analysis-bar">'+[
      ['entrance','play','Entrada'],['kpi','activity','KPIs'],['spot','scan','Spotlight'],['map','map-pin','Mapa'],
      ['refresh','rotate-cw','Atualização'],['slow','hourglass','Carregamento lento'],['empty','inbox','Estado vazio'],['default','undo-2','Restaurar padrão'],
    ].map(([k,i,l])=>btn('motion:'+k,i,l,true)).join('')+'</div>';
  const keys=['theme','surface','shadow','hero','frame','sidebarFinish'].filter(k=>$('design-'+k));
  controls(Object.fromEntries(keys.map(k=>['design-'+k,k])),(k,v)=>{
    prefs[k]=k==='shadow'?Number(v):v;applyPrefs();
    if(['theme','surface','shadow','hero'].includes(k))update();
    if(k==='theme'){showDesign();$('design-theme').focus()}
  });
  $('design').querySelector('.global-palette-picker').addEventListener('change',e=>{
    if(!Object.hasOwn(globalPalettes[prefs.theme],e.target.value))return;
    prefs[paletteKey]=e.target.value;applyPrefs();update();
  });
  for(const k of Object.keys(ranges))$('design-'+k)?.addEventListener('input',e=>{prefs[k]=Number(e.target.value);$('design-value-'+k).value=e.target.value;applyPrefs();update()});
  for(const k of [...Object.keys(shellRanges),...Object.keys(tabRanges)])$('design-'+k)?.addEventListener('input',e=>{prefs[k]=Number(e.target.value);$('design-value-'+k).value=e.target.value;applyPrefs()});
  for(const k of Object.keys(identityRanges))$('identity-'+k)?.addEventListener('input',e=>{
    identity[k]=Number(e.target.value);$('identity-value-'+k).value=e.target.value;applyPrefs();update();
  });
  const identityChange=(key,value,rebuild=false)=>{
    identity={...identity,[key]:value,...(key==='finish'?finishes[value]:{})};applyPrefs();update();
    if(rebuild){showDesign();$('identity-'+key).focus()}
  };
  for(const key of ['name','finish','font','integrated'])$('identity-'+key)?.addEventListener('change',e=>
    identityChange(key,key==='integrated'?e.target.checked:e.target.value,key==='name'||key==='finish'));
  $('design-preset').addEventListener('change',e=>{
    if(e.target.value==='graphiteReference'){
      prefs={...referencePageAppearance,theme:prefs.theme};identity={...identityDefault};
      studio.applyReference();showDesign();return;
    }
    if(presets[e.target.value]){
      const shellPrefs=Object.fromEntries([...Object.keys(shellRanges),'frame','navigation',...Object.keys(tabRanges),...Object.keys(defaultPrefs).filter(key=>key.startsWith('sidebar')||key.startsWith('globalPalette'))].map(key=>[key,prefs[key]]));
      prefs={...presets[e.target.value],...(e.target.value==='Padrão 01'?{}:shellPrefs),theme:prefs.theme};applyPrefs();update();showDesign();
    }
  });
  if(!$('design').open)$('design').showModal();icons();
}
function selectWorkspace(workspace,flow){
  reportRequest++;
  $('crumb-area').textContent=workspace==='studio'?'Relatórios':'Relatórios de viagem';
  document.documentElement.classList.remove('report-create-active');
  state.workspace=workspace;
  const reports=workspace==='reports';
  $('dashboard-workspace').hidden=workspace!=='dashboard';
  $('office').hidden=reports||workspace==='dashboard';
  $('reports-workspace').hidden=!reports||flow==='detail';
  $('report-create-workspace').hidden=true;
  $('report-create-v2-workspace').hidden=true;
  $('financial-review-workspace').hidden=true;
  $('financial-consultation-workspace').hidden=true;
  reportCreationWorkspace.hide();
  livingReport.hide();
  financialReview.hide();
  financialConsultation.hide();
  for(const entry of $('navigation').querySelectorAll('.nav-btn')){
    const active=entry.dataset.action==='workspace:'+(workspace==='studio'?'reports':workspace);
    entry.classList.toggle('active',active);
    if(active)entry.setAttribute('aria-current','page');
    else entry.removeAttribute('aria-current');
  }
  positionSidebarSelection();
  if(reports){
    stopViewMotion();
    $('crumb').textContent=workspaces.reports[0];
    $('main-scroll').scrollTo({top:0,behavior:'instant'});
    if(flow==='detail')reportsWorkspace.hide();
    else {reportsWorkspace.show();workspaceURL('reports');}
  }else reportsWorkspace.hide();
  if(!$('office').hidden){
    stopViewMotion();$('crumb').textContent=workspace==='studio'?'Novo relatório':workspaces[workspace][0];
    $('main-scroll').scrollTop=0;
    if(integrated&&workspace==='legacy')return showLegacy(flow);
    showOffice(workspace,flow);
    workspaceURL(workspace==='studio'?'reports/create/'+flow:flow?.destination||workspace);
  }
}
async function showLegacy({id=null,q='',page=1}={}){
  const root=$('office'),version=++reportRequest;
  root.onclick=null;root.oninput=null;
  const search=new URLSearchParams();
  if(q)search.set('q',q);
  if(page>1)search.set('page',page);
  workspaceURL(id?'legacy/'+id:'legacy'+(search.size?'?'+search:''));
  const heading='<header class="office-head archive-head"><div><small>ACERVO · SOMENTE LEITURA</small><h1>Histórico legado</h1></div></header>';
  root.innerHTML=heading+'<p role="status">Consultando histórico…</p>';
  const list=(query=q,p=1)=>showLegacy({q:query,page:p});
  const finish=pulse(root,'Consultando histórico','workspace');
  try{
    const response=await fetch(window.LAB_BOOTSTRAP.legacyApi+(id?id+'/':'?'+search),{headers:{Accept:'application/json'}});
    if(response.redirected&&response.url.includes('/login/'))throw new Error('Sessão expirada. Entre novamente para consultar o histórico.');
    if(!response.ok)throw new Error('Não foi possível consultar o histórico.');
    const data=await response.json();
    if(version!==reportRequest)return;
    const period=rv=>[rv.start,rv.end].filter(Boolean).map(niceDate).join(' a ');
    const makeFacts=entries=>'<dl class="editorial-facts">'+entries.filter(([,value])=>value).map(([title,value])=>'<div><dt>'+title+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>';
    if(id){
      const rv=data.record;
      const currency=value=>value==null?'—':Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
      root.innerHTML=heading+'<button type="button" class="button" data-legacy-back>'+icon('arrow-left')+' Voltar ao histórico</button>'+
        '<section class="editorial-note"><h2>Relatório #'+esc(rv.number)+'</h2>'+makeFacts([['Cliente',rv.client],['Técnico',rv.technician],['Cidade',rv.city],['Período',period(rv)],['Motivo',rv.purpose],['Observações',rv.observation],['Quilometragem',rv.km]])+'</section>'+
        (rv.finance?'<section class="editorial-note"><h3>Totais registrados</h3>'+makeFacts([
          ['Despesas',currency(rv.finance.expenses)],['Quilometragem',currency(rv.finance.km)],
          ['Adiantamento',currency(rv.finance.advance)],['Total',currency(rv.finance.total)],
        ])+'</section>':'')+
        (rv.expenses.length?'<section class="editorial-note"><h3>Despesas registradas</h3>'+makeFacts(rv.expenses.map(item=>[esc(item.description||item.type||'Despesa'),[item.date,item.document,item.value==null?'':currency(item.value)].filter(Boolean).join(' · ')||'Registrada']))+'</section>':'');
      root.querySelector('[data-legacy-back]').onclick=()=>list();
    }else{
      root.innerHTML=heading+'<form class="office-tools archive-search"><label>'+icon('search')+'<input aria-label="Pesquisar no histórico" placeholder="Pesquisar no histórico" type="search" name="q" value="'+esc(q)+'"></label><button class="button">Buscar</button><span role="status">'+data.count+(data.count===1?' relatório':' relatórios')+'</span></form>'+
        '<div class="table-wrap archive-list"><table class="data-table"><thead><tr><th>Relatório</th><th>Cliente</th><th>Técnico</th><th>Cidade</th><th>Período</th></tr></thead><tbody>'+
        data.items.map(rv=>'<tr><th scope="row"><button type="button" class="link-button" data-legacy-id="'+rv.id+'">#'+esc(rv.number)+'</button></th><td data-field="Cliente">'+esc(rv.client)+'</td><td data-field="Técnico">'+esc(rv.technician)+'</td><td data-field="Cidade">'+esc(rv.city)+'</td><td data-field="Período">'+esc(period(rv))+'</td></tr>').join('')+
        '</tbody></table></div>'+(data.count?'':'<p>Nenhum relatório encontrado.</p>')+
        '<footer class="office-tools"><button type="button" class="button" data-legacy-page="'+(data.page-1)+'" '+(data.page<=1?'disabled':'')+'>Anterior</button> <span>'+data.page+' / '+data.pages+'</span> <button type="button" class="button" data-legacy-page="'+(data.page+1)+'" '+(data.page>=data.pages?'disabled':'')+'>Próxima</button></footer>';
      root.querySelector('form').onsubmit=e=>{e.preventDefault();list(new FormData(e.currentTarget).get('q').trim());};
      root.querySelectorAll('[data-legacy-id]').forEach(button=>{button.onclick=()=>showLegacy({id:Number(button.dataset.legacyId),q,page});});
      root.querySelectorAll('[data-legacy-page]').forEach(button=>{button.onclick=()=>list(q,Number(button.dataset.legacyPage));});
    }
    icons();
  }catch(error){
    if(version!==reportRequest)return;
    root.querySelector('[role="status"]').textContent=error.message;
    const button=document.createElement('button');
    button.type='button';button.className='button';button.textContent='Tentar novamente';
    button.onclick=()=>showLegacy({id,q,page});root.append(button);
  }finally{finish()}
}
async function showIntegratedReport(id){
  selectWorkspace('reports', 'detail');
  const version=++reportRequest;
  const root=$('office');
  root.onclick=null;root.oninput=null;
  $('reports-workspace').hidden=true;
  root.hidden=false;
  $('crumb').textContent='Relatório de viagem';
  workspaceURL('reports/view/'+id);
  const back=btn('workspace:reports','arrow-left','Voltar aos relatórios',true);
  root.innerHTML='<header class="office-head">'+back+'<p role="status">Consultando relatório…</p></header>';
  const finish=pulse(root,'Consultando relatório','workspace');
  icons();
  try{
    const {record,documents,items}=await travelRequest(id+'/detail/?operational=1');
    if(version!==reportRequest)return;
    if(record.total!=null&&['Aprovado','Rejeitado'].includes(record.status)){
      const payload=await travelRequest(id+'/consultation/');
      if(version!==reportRequest)return;
      $('crumb').textContent=record.identifier;
      if(!financialConsultation.showRemote(payload))throw new Error('A consulta financeira está indisponível.');
      root.hidden=true;
      return;
    }
    const money=value=>(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    const facts=[['Cliente',record.clients.join(' · ')||record.client],['Empresa',record.company],
      ['Período',niceDate(record.date)+' a '+niceDate(record.end)],['Cidades',record.cities.join(' · ')],
      ['Técnico responsável',record.tech],['Equipe',record.team.join(' · ')],['Beneficiário',record.beneficiary],
      ['Tipo',record.type],['Modalidade',record.refund],['Quilometragem',number.format(record.km)+' km']];
    if(record.total!=null)facts.push(['Valor solicitado',money(record.total)]);
    $('crumb').textContent=record.identifier;
    root.innerHTML='<header class="office-head"><div><small>'+esc(record.status)+'</small><h1>'+esc(record.identifier)+'</h1></div>'+back+'</header>'+
      '<dl class="editorial-facts">'+facts.map(([title,value])=>'<div><dt>'+title+'</dt><dd>'+esc(value||'Não informado')+'</dd></div>').join('')+'</dl>'+
      (documents.length?'<section class="editorial-note"><h3>Documentos oficiais</h3><div class="editorial-actions">'+documents.map(doc=>'<a class="button" href="'+esc(doc.url)+'" target="_blank" rel="noopener">'+icon('download')+esc(doc.label)+'</a>').join('')+'</div></section>':'')+
      (items.length?'<section class="editorial-note"><h3>Despesas e comprovantes</h3><dl class="editorial-facts">'+items.map(item=>
        '<div><dt>'+esc(item.description||'Despesa')+' · '+esc(niceDate(item.date))+'</dt><dd>'+esc(money(item.total))+
        item.files.map(file=>'<div>'+esc(file.name)+' · <a href="'+esc(file.preview)+'" target="_blank" rel="noopener">Visualizar</a> · <a href="'+esc(file.download)+'">Baixar</a></div>').join('')+'</dd></div>').join('')+'</dl></section>':'');
    icons();
  }catch(error){
    if(version!==reportRequest)return;
    root.querySelector('[role="status"]').textContent=error.message;
    const retry=document.createElement('button');
    retry.type='button';retry.className='button';retry.textContent='Tentar novamente';
    retry.onclick=()=>showIntegratedReport(id);
    root.firstElementChild.append(retry);
  }finally{finish()}
}
function showFinancialReview(record,trigger){
  reportRequest++;
  document.documentElement.classList.remove('report-create-active');
  state.workspace='reports';
  $('dashboard-workspace').hidden=true;
  $('office').hidden=true;reportsWorkspace.hide();
  $('reports-workspace').hidden=true;
  $('report-create-workspace').hidden=true;
  $('report-create-v2-workspace').hidden=true;
  $('financial-consultation-workspace').hidden=true;
  $('financial-review-workspace').hidden=false;
  reportCreationWorkspace.hide();livingReport.hide();financialConsultation.hide();
  if(integrated)financialReview.showRemote(record.id);
  else if(!financialReview.show(record.id,trigger)){selectWorkspace('reports');return}
  for(const entry of $('navigation').querySelectorAll('.nav-btn')){
    const active=entry.dataset.action==='workspace:reports';
    entry.classList.toggle('active',active);
    if(active)entry.setAttribute('aria-current','page');else entry.removeAttribute('aria-current');
  }
  positionSidebarSelection();stopViewMotion();
  $('crumb').textContent='Conferência · RV-'+String(record.id).padStart(4,'0');
  $('main-scroll').scrollTo({top:0,behavior:'instant'});
  workspaceURL('reports/review/'+record.id);
}
function showFinancialConsultation(record,trigger){
  document.documentElement.classList.remove('report-create-active');
  state.workspace='reports';
  $('dashboard-workspace').hidden=true;
  $('reports-workspace').hidden=true;
  $('report-create-workspace').hidden=true;
  $('report-create-v2-workspace').hidden=true;
  $('financial-review-workspace').hidden=true;
  $('financial-consultation-workspace').hidden=false;
  reportCreationWorkspace.hide();livingReport.hide();financialReview.hide();
  if(!financialConsultation.show(record.id)){selectWorkspace('reports');return}
  for(const entry of $('navigation').querySelectorAll('.nav-btn')){
    const active=entry.dataset.action==='workspace:reports';
    entry.classList.toggle('active',active);
    if(active)entry.setAttribute('aria-current','page');else entry.removeAttribute('aria-current');
  }
  positionSidebarSelection();stopViewMotion();
  $('crumb').textContent='Consulta final · RV-'+String(record.id).padStart(4,'0');
  $('main-scroll').scrollTo({top:0,behavior:'instant'});
  history.replaceState(null,'','#reports/consult/'+record.id);
}
function showCreationMenu(openSubmenu=false,anchor){
  const dialog=$('draft-dialog');
  const trigger=anchor||[...document.querySelectorAll('[data-action="new-draft"],[data-editorial="new"]')].find(el=>el.getClientRects().length);
  const categories=[['food','Alimentação','utensils'],['hotel','Hospedagem','bed-double'],['parking','Estacionamento','square-parking'],['uber','Uber','car-front'],['km','Quilometragem','gauge']];
  dialog.innerHTML='<div class="panel-head"><div><h2>Novo relatório</h2><p>Escolha o fluxo de preenchimento</p></div>'+btn('close:draft-dialog','x','Fechar')+'</div>'+
    '<div class="creation-options" role="menu" aria-label="Tipo de relatório">'+
    '<button type="button" role="menuitem" data-action="create-flow:travel"><strong>Relatório de viagem</strong><small>Percursos, despesas e atendimento</small>'+icon('arrow-up-right')+'</button>'+
    '<button type="button" role="menuitem" data-action="create-menu-submenu" aria-haspopup="menu" aria-expanded="'+Boolean(openSubmenu)+'"><strong>Despesas avulsas</strong><small>Solicitações por modalidade independente</small>'+icon('chevron-right')+'</button>'+
    '<button type="button" role="menuitem" data-action="create-flow:partners"><strong>Clientes e Parceiros</strong><small>Atividades institucionais e participantes</small>'+icon('arrow-up-right')+'</button></div>'+
    '<div class="creation-flyout" '+(openSubmenu?'':'hidden')+' role="menu" aria-label="Modalidade de despesa">'+categories.map(([key,title,glyph])=>'<button type="button" role="menuitem" data-action="create-flow:casual-'+key+'">'+icon(glyph)+'<span>'+title+'</span></button>').join('')+'</div>';
  if(integrated){
    if(!allowed.travel_create)dialog.querySelector('[data-action="create-flow:travel"]').remove();
    if(!allowed.casual_create)dialog.querySelector('[data-action="create-menu-submenu"]').remove();
    if(!allowed.partners_create)dialog.querySelector('[data-action="create-flow:partners"]').remove();
  }
  dialog.classList.add('creation-menu');
  if(!dialog.open)dialog.show();
  if(!openSubmenu)dialog.querySelector('.creation-options button')?.focus({preventScroll:true});
  if(trigger){
    const rect=trigger.getBoundingClientRect(),width=Math.min(430,window.innerWidth-24);
    dialog.style.width=width+'px';
    dialog.style.left=Math.max(12,Math.min(window.innerWidth-width-12,rect.right-width))+'px';
    const height=dialog.scrollHeight,below=rect.bottom+8+height<=window.innerHeight-12;
    dialog.style.top=Math.max(12,Math.min(window.innerHeight-height-12,below?rect.bottom+8:rect.top-height-8))+'px';
  }
  if(openSubmenu){
    const source=dialog.querySelector('[data-action="create-menu-submenu"]'),flyout=dialog.querySelector('.creation-flyout');
    const sourceRect=source.getBoundingClientRect(),dialogRect=dialog.getBoundingClientRect();
    const flyWidth=Math.min(260,window.innerWidth-24),flyHeight=flyout.scrollHeight;
    const openLeft=dialogRect.right+flyWidth+10>window.innerWidth;
    flyout.classList.toggle('opens-left',openLeft);
    flyout.style.width=flyWidth+'px';
    flyout.style.top=Math.max(8,Math.min(dialog.clientHeight-flyHeight-8,sourceRect.top-dialogRect.top))+'px';
    requestAnimationFrame(()=>flyout.querySelector('[role="menuitem"]')?.focus({preventScroll:true}));
  }
  dialog.onkeydown=e=>{
    if(e.key==='Escape'&&!openSubmenu){
      e.preventDefault();dialog.close();trigger?.focus({preventScroll:true});return;
    }
    if(e.key==='Escape'&&openSubmenu){e.preventDefault();e.stopPropagation();showCreationMenu(false);dialog.querySelector('[data-action="create-menu-submenu"]')?.focus();return}
    if(e.key==='ArrowRight'&&e.target.closest('[data-action="create-menu-submenu"]')){e.preventDefault();showCreationMenu(true);return}
    if(e.key==='ArrowLeft'&&openSubmenu){e.preventDefault();showCreationMenu(false);dialog.querySelector('[data-action="create-menu-submenu"]')?.focus();return}
    if(['ArrowDown','ArrowUp'].includes(e.key)){
      const items=[...dialog.querySelectorAll('.creation-options [role="menuitem"],.creation-flyout:not([hidden]) [role="menuitem"]')];
      const index=items.indexOf(document.activeElement);if(index<0)return;e.preventDefault();
      items[(index+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
    }
  };
  icons();
}
function showReportCreate(id=null){
  reportRequest++;
  reportCreationWorkspace.hide();
  reportsWorkspace.hide();
  document.documentElement.classList.add('report-create-active');
  state.workspace='reports';
  $('dashboard-workspace').hidden=true;
  $('office').hidden=true;
  $('reports-workspace').hidden=true;
  $('report-create-v2-workspace').hidden=true;
  $('financial-review-workspace').hidden=true;
  $('financial-consultation-workspace').hidden=true;
  financialReview.hide();
  financialConsultation.hide();
  livingReport.hide();
  $('report-create-workspace').hidden=false;
  for(const entry of $('navigation').querySelectorAll('.nav-btn')){
    const active=entry.dataset.action==='workspace:reports';
    entry.classList.toggle('active',active);
    if(active)entry.setAttribute('aria-current','page');else entry.removeAttribute('aria-current');
  }
  positionSidebarSelection();
  stopViewMotion();
  $('crumb').textContent='Novo relatório';
  $('main-scroll').scrollTo({top:0,behavior:'instant'});
  workspaceURL(id?'reports/edit/'+id:'reports/create');
  reportCreationWorkspace.show(id);
}
function showCorporateRequests(id='',final=false){
  reportRequest++;
  document.documentElement.classList.remove('report-create-active');
  state.workspace='reports';
  $('dashboard-workspace').hidden=true;
  $('reports-workspace').hidden=true;
  $('office').hidden=false;
  $('report-create-workspace').hidden=true;
  $('report-create-v2-workspace').hidden=true;
  $('financial-review-workspace').hidden=true;
  $('financial-consultation-workspace').hidden=true;
  reportCreationWorkspace.hide();livingReport.hide();financialReview.hide();financialConsultation.hide();
  for(const entry of $('navigation').querySelectorAll('.nav-btn')){
    const active=entry.dataset.action==='workspace:reports';
    entry.classList.toggle('active',active);
    if(active)entry.setAttribute('aria-current','page');else entry.removeAttribute('aria-current');
  }
  positionSidebarSelection();stopViewMotion();
  $('crumb').textContent='Solicitações corporativas';
  $('main-scroll').scrollTo({top:0,behavior:'instant'});
  showOffice('corporate-requests',id);
  workspaceURL((final?'reports/corporate-final':'reports/corporate')+(id?'/'+id:''));
}
function showLivingReport(){
  document.documentElement.classList.remove('report-create-active');
  state.workspace='reports';
  $('dashboard-workspace').hidden=true;
  $('reports-workspace').hidden=true;
  $('report-create-workspace').hidden=true;
  reportCreationWorkspace.hide();
  $('report-create-v2-workspace').hidden=false;
  $('financial-review-workspace').hidden=true;
  $('financial-consultation-workspace').hidden=true;
  financialReview.hide();
  financialConsultation.hide();
  for(const entry of $('navigation').querySelectorAll('.nav-btn')){
    const active=entry.dataset.action==='workspace:reports';
    entry.classList.toggle('active',active);
    if(active)entry.setAttribute('aria-current','page');else entry.removeAttribute('aria-current');
  }
  positionSidebarSelection();
  stopViewMotion();
  $('crumb').textContent='Novo relatório · Living Report V2';
  $('main-scroll').scrollTo({top:0,behavior:'instant'});
  livingReport.show();
}
function navigate(page){
  if(!nav[page])return;
  if(state.workspace!=='dashboard'||!$('navigation').querySelector('[aria-current=page]'))selectWorkspace('dashboard');
  const changed=state.page!==page;
  if(page!=='overview'&&state.spot)closeSpot({immediate:true});
  state.page=page;
  $('main-scroll').scrollTo({top:0,behavior:motion()?'smooth':'instant'});
  const [title,,sub]=nav[page];$('title').textContent=title;$('crumb').textContent=title;$('subtitle').textContent=sub;
  renderConnectedNavigation(changed);
  $('open-studio').hidden=!financeReady;
  workspaceURL(page);
  if(integrated&&dashboardRefreshPending&&geo.length)refreshIntegratedDashboard();
  if(integrated&&!operationalReady){$('content').textContent=operationalLoaded?'Indicadores operacionais indisponíveis.':'Carregando indicadores…';return;}
  update();
}

async function dashboardRowsFor(detail){
  const response=await fetch(window.LAB_BOOTSTRAP.apiBase+'?detail='+detail);
  if(!response.ok)throw new Error('Dashboard HTTP '+response.status);
  return (await response.json()).rows;
}
function mergeFinancialRows(financial){
  financeReady=false;
  if(!financial?.length||!rows.length)return;
  const byId=new Map(financial.map(row=>[row.id,row]));
  if(!rows.every(row=>row.reportOnly||byId.has(row.id)))return;
  financeReady=true;
  rows=rows.map(row=>({...row,...byId.get(row.id),...(row.reportOnly?{cents:0,approvedCents:0,removedCents:0}:{})}));
  const grouped=new Map();
  for(const row of rows){if(!grouped.has(row.report))grouped.set(row.report,[]);grouped.get(row.report).push(row);}
  for(const group of grouped.values())setReportTotals(group);
}
function refreshDashboardFilters(){
  datasetFilters=Object.fromEntries(Object.keys(dimensions).filter(k=>k!=='date').map(k=>[k,[...new Set(rows.map(r=>r[k]).filter(value=>value!==null&&value!==undefined&&value!==''))].sort((a,b)=>label(a).localeCompare(label(b)))]));
  if(integrated){
    datasetFilters.client=[...new Set(rows.flatMap(r=>r.clientNames||[]))].sort();
    datasetFilters.tech=[...new Set(rows.flatMap(r=>[r.tech,...r.team]))].sort();
  }
}
let dashboardRefreshVersion=0;
async function refreshIntegratedDashboard(){
  const version=++dashboardRefreshVersion;
  dashboardRefreshPending=false;
  const [operational,financial]=await during($('content'),'Atualizando indicadores',()=>Promise.all(['operational','financial'].map(detail=>dashboardRowsFor(detail).catch(()=>null))));
  if(version!==dashboardRefreshVersion)return;
  if(!operational){dashboardRefreshPending=true;return;}
  const codes=new Map(geo.map(([code,uf])=>[uf,code]));
  rows=operational.map(row=>({...row,state:codes.get(row.uf)||'Não localizado'}));
  operationalReady=true;
  mergeFinancialRows(financial);
  refreshDashboardFilters();
  for(const [key,widget] of filterWidgets){
    const options=filterOptions(key),allowed=new Set(options.map(option=>option.value));
    state.filters[key]=(state.filters[key]||[]).filter(value=>allowed.has(value));
    widget.clear(true);widget.clearOptions();widget.addOptions(options);widget.setValue(state.filters[key],true);
  }
  if(state.workspace==='dashboard'){$('open-studio').hidden=!financeReady;update({refresh:true});}
}

let tabTravel,tabCrown;
function syncConnectedViewport(root){
  const {width,height}=root.getBoundingClientRect();
  if(width&&height)$('connected-surface').setAttribute('viewBox',`${root.scrollLeft} 0 ${width} ${height}`);
}
function tabBounds(tab){
  const box=tab.getBoundingClientRect(),label=tab.firstElementChild.getBoundingClientRect();
  return {left:box.left,width:box.width,y:label.top+label.height/2,size:label.height};
}
function syncConnectedSurface(root,previous){
  if(!root.clientWidth)return;
  tabTravel?.kill();
  const tabs=[...root.children],path=$('connected-surface').firstElementChild;
  function clear(){
    for(const tab of tabs){
      tab.style.removeProperty('transform');
      tab.firstElementChild.style.removeProperty('transform');
    }
  }
  clear();
  const track=root.getBoundingClientRect(),target=tabs.map(tabBounds);
  const index=tabs.findIndex(tab=>tab.matches('[aria-selected=true]'));
  if(index<0)return;
  const box=target[index],left=box.left-track.left+root.scrollLeft+5,right=left+box.width-10;
  const top=tabs[index].getBoundingClientRect().top-track.top+1,base=root.clientHeight-6;
  const w=parseFloat(getComputedStyle(root).paddingLeft),width=Math.max(root.scrollWidth,right+w);
  const from=tabCrown;
  function paint(l,r,y){
    tabCrown={l,r,y};
    const start=l-w,end=r+w;
    path.setAttribute('d',`M 0 ${base} H ${start} C ${start+w*.49} ${base} ${l-w*.44} ${y} ${l} ${y} H ${r} C ${r+w*.44} ${y} ${end-w*.49} ${base} ${end} ${base} H ${width} V ${track.height} H 0 Z`);
  }
  syncConnectedViewport(root);
  if(!previous||!from||!motion()||!window.gsap){paint(left,right,top);return}
  // Interpolate the visual boxes, not font sizes or flex layout on every frame.
  const travel=Math.abs(left+right-from.l-from.r)/2;
  const stretch=Math.min(w*.58,travel*.16),dip=Math.min((base-top)*.64,travel*.042),progress={value:0};
  function renderFrame(){
      const t=progress.value,remaining=1-t,pulse=4*t*remaining;
      const l=from.l*remaining+left*t,r=from.r*remaining+right*t;
      paint(l-Math.min(stretch*pulse,Math.max(0,l-w)),r+stretch*pulse,Math.min(base-8,from.y*remaining+top*t+pulse*dip));
      tabs.forEach((tab,i)=>{
        const first=previous[i],last=target[i];
        const scale=1+(first.width/last.width-1)*remaining;
        const size=1+(first.size/last.size-1)*remaining;
        const x=(first.left-last.left+(first.width-last.width)/2)*remaining;
        tab.style.transform=`translateX(${x}px) scaleX(${scale})`;
        tab.firstElementChild.style.transform=`translateY(${(first.y-last.y)*remaining}px) scale(${size/scale},${size})`;
      });
  }
  renderFrame();
  tabTravel=gsap.to(progress,{value:1,duration:prefs.tabSpeed/1000,ease:'power2.inOut',onUpdate:renderFrame,onComplete:clear});
}
function renderConnectedNavigation(animateChange=false){
  const root=$('connected-navigation');if(!root)return;
  if(!root.children.length){
    root.innerHTML=Object.entries(nav).map(([key,[name]])=>'<a id="view-'+key+'-tab" role="tab" class="connected-tab" href="#'+key+'" data-action="nav:'+key+'" aria-controls="content"><span>'+esc(name)+'</span></a>').join('');
    root.addEventListener('scroll',()=>syncConnectedViewport(root),{passive:true});
    new ResizeObserver(()=>{
      syncConnectedSurface(root);
      const active=root.querySelector('.active');
      if(active&&root.clientWidth&&root.scrollWidth>root.clientWidth){
        root.scrollLeft=active.offsetLeft+(active.offsetWidth-root.clientWidth)/2;
        syncConnectedViewport(root);
      }
    }).observe(root);
    document.fonts.ready.then(()=>syncConnectedSurface(root));
    root.addEventListener('keydown',event=>{
      const tabs=[...root.querySelectorAll('[role=tab]')],index=tabs.indexOf(document.activeElement);
      const next=event.key==='ArrowRight'?(index+1)%tabs.length:event.key==='ArrowLeft'?(index-1+tabs.length)%tabs.length:event.key==='Home'?0:event.key==='End'?tabs.length-1:-1;
      if(next<0)return;
      event.preventDefault();tabs[next].focus();tabs[next].click();
    });
  }
  const tabs=[...root.querySelectorAll('.connected-tab')];
  const previous=animateChange&&motion()?tabs.map(tabBounds):null;
  tabs.forEach(tab=>{
    const active=state.page===tab.dataset.action.slice(4);
    tab.setAttribute('aria-selected',String(active));tab.setAttribute('aria-current',active?'page':'false');
    tab.classList.toggle('active',active);
  });
  const selected=root.querySelector('[aria-selected=true]');
  if(selected){
    $('content').setAttribute('role','tabpanel');$('content').setAttribute('aria-labelledby',selected.id);
    selected.scrollIntoView({block:'nearest',inline:'nearest',behavior:motion()?'smooth':'instant'});
  }
  syncConnectedSurface(root,previous);
  icons();
}
function positionSidebarSelection(animateMove=true){
  const root=$('navigation'), marker=$('sidebar-selection'), active=root?.querySelector('.nav-btn.active');
  if(!root||!marker||!active)return;
  const navRect=root.getBoundingClientRect(),itemRect=active.getBoundingClientRect();
  if(!itemRect.width||!itemRect.height)return;
  const target={x:active.offsetLeft,y:active.offsetTop,width:itemRect.width,height:itemRect.height,opacity:1};
  if(animateMove&&motion()&&window.gsap)gsap.to(marker,{...target,duration:sidebarMarkerSpeed/1000,ease:'power3.inOut',overwrite:'auto'});
  else gsap.set(marker,{...target,overwrite:true});
  if(root.scrollWidth>root.clientWidth&&(itemRect.left<navRect.left||itemRect.right>navRect.right)){
    root.scrollTo({left:target.x+(target.width-root.clientWidth)/2,behavior:animateMove&&motion()?'smooth':'instant'});
  }
}
function highlightTarget(target){
  if(!target)return;
  target.scrollIntoView({behavior:motion()?'smooth':'instant',block:'start'});
  target.classList.add('spot-target');clearTimeout(target.highlightTimer);
  target.highlightTimer=setTimeout(()=>target.classList.remove('spot-target'),1300);
}
function focusKpiChart(key){
  if(!kpiTarget[key])return;
  if(state.spot)closeSpot({immediate:true});
  state.kpiFocus=key;
  renderKpis();
  if(state.page!=='overview'){
    navigate('overview');
    setTimeout(()=>highlightTarget($(kpiTarget[key])),60);
    return;
  }
  highlightTarget($(kpiTarget[key]));
}
function closeSpot({immediate=false}={}){
  const root=$('spotlight'), token=++state.spotToken;
  state.spot=null;state.kpiFocus=null;renderKpis();
  const finish=()=>{
    if(token!==state.spotToken||state.spot)return;
    dispose(root);root.replaceChildren();root.hidden=true;root.removeAttribute('data-metric');root.style.removeProperty('height');root.style.removeProperty('opacity');root.style.removeProperty('overflow');
  };
  if(immediate||root.hidden||!motion()||!window.gsap){finish();return}
  const height=root.getBoundingClientRect().height;
  gsap.killTweensOf(root);root.style.overflow='hidden';root.style.height=height+'px';
  gsap.to(root,{height:0,opacity:0,y:-5,duration:.23,ease:'power2.in',onComplete:finish});
}
function spotlight(key,explicit=true){
  if(!metrics[key])return;
  if(state.spot===key){closeSpot();return}
  const root=$('spotlight'),wasOpen=!root.hidden;
  const flip=wasOpen&&motion()&&window.Flip?.getState(root);
  const token=++state.spotToken;
  state.spotDimension=spotInitial[key]||'date';state.kpiFocus=key;state.spot=key;
  window.gsap?.killTweensOf(root);root.style.removeProperty('height');root.style.removeProperty('opacity');root.style.removeProperty('overflow');
  renderKpis();renderSpot();icons();
  if(flip)Flip.from(flip,{duration:.34,ease:'power2.inOut',absolute:false,onComplete:()=>resizeSpotChart()});
  else if(motion()&&window.gsap){
    const height=root.scrollHeight;root.style.height='0px';root.style.overflow='hidden';root.style.opacity='0';
    gsap.to(root,{height,opacity:1,y:0,duration:.34,ease:'power2.out',onComplete:()=>{
      if(token!==state.spotToken)return;
      root.style.removeProperty('height');root.style.removeProperty('overflow');resizeSpotChart();
    }});
  }
  const scroller=$('main-scroll'),bounds=root.getBoundingClientRect(),view=scroller.getBoundingClientRect();
  if(!wasOpen||bounds.bottom>view.bottom||bounds.top<view.top)root.scrollIntoView({behavior:motion()?'smooth':'instant',block:'nearest'});
}
function resizeSpotChart(){
  requestAnimationFrame(()=>window.echarts?.getInstanceByDom($('spot-chart'))?.resize());
}
function changeFilter(el,k){
  filterArrival?.progress(1);
  const start=el.getBoundingClientRect(), shouldAdd=!state.extra.has(k);
  const siblings=[...$('extra-filters').children];
  const before=motion()&&siblings.length?Flip.getState(siblings):null;
  if(shouldAdd){state.extra.add(k);if(k==='city')state.extra.add('state')}
  else{state.extra.delete(k);delete state.filters[k];delete state.ranges[k];}
  mountExtras();syncFilterChoices();
  if(before)Flip.from(before,{targets:siblings.filter(x=>x.isConnected),duration:.69,ease:'sine.inOut',scale:true});
  if(!shouldAdd){update();return}
  const dest=$('extra-filters').querySelector('[data-filter="'+k+'"]');
  const end=dest.getBoundingClientRect();
  if(!motion()||!start.width||!end.width){update();return}
  const ghost=document.createElement('div');
  ghost.className='filter-flight';ghost.setAttribute('aria-hidden','true');
  ghost.innerHTML='<strong>'+esc(filterLabels[k])+'</strong><span>'+esc(rangeLabels[k]?'Mínimo · Máximo':'Todos')+'</span>';
  Object.assign(ghost.style,{left:end.left+'px',top:end.top+'px',width:end.width+'px',height:end.height+'px'});
  document.body.append(ghost);dest.classList.add('filter-arriving');
  const finish=()=>{
    ghost.remove();dest.classList.remove('filter-arriving');filterArrival=null;update();
  };
  filterArrival=gsap.timeline({defaults:{ease:'sine.inOut'},onComplete:finish});
  filterArrival.fromTo(ghost,{x:start.left-end.left,y:start.top-end.top,scaleX:start.width/end.width,scaleY:start.height/end.height},
    {x:0,y:0,scaleX:1,scaleY:1,duration:.70},0)
    .fromTo(ghost.lastElementChild,{opacity:0},{opacity:1,duration:.20},.31)
    .to(ghost,{opacity:0,duration:.12},.58)
    .to(dest,{opacity:1,duration:.14,clearProps:'opacity'},.56);
}
function applyGeo(){
  const s=state.geo.state,city=state.geo.city;
  if(!s)return;
  state.geo.applied=city?{state:s,city}:{state:s};update();
}
function openDraft(){
  const dialog=$('draft-dialog');
  dialog.classList.remove('creation-menu');
  dialog.style.removeProperty('left');dialog.style.removeProperty('top');dialog.style.removeProperty('width');
  const list=k=>Object.fromEntries(datasetFilters[k].map(v=>[v,label(v)]));
  dialog.innerHTML='<div class="panel-head"><div><h2>Novo relatório</h2><p>Rascunho simulado · salvo neste navegador</p></div>'+btn('close:draft-dialog','x','Fechar')+'</div>'+
    '<form id="draft-form"><div class="design-grid">'+
    '<label>Início do relatório<input id="draft-date" type="date" required min="'+START+'" max="'+END+'" value="'+END+'"></label>'+
    field('Tipo de relatório','draft-type',Object.fromEntries(reportTypes.map(t=>[t,t])),'Operacional')+
    field('Cliente','draft-client',list('client'),'')+field('Técnico','draft-tech',list('tech'),'')+
    field('Empresa','draft-company',list('company'),'')+field('Município','draft-city',list('city'),'')+
    '<label>Outras despesas (R$)<input id="draft-expense" type="number" min="0" step="0.01" value="0" required></label>'+
    '<label>Quilometragem<input id="draft-km" type="number" min="0" step="1" value="0" required></label></div>'+
    '<div class="analysis-bar"><button class="button soft" type="submit">Salvar rascunho simulado</button></div></form>';
  dialog.showModal();icons();
  $('draft-form').addEventListener('submit',e=>{
    e.preventDefault();
    const localRows=local.get(draftKey,[]);
    const report=Math.max(1500,...localRows.map(r=>r.report))+1, city=$('draft-city').value;
    const common={report,trip:report,visit:report*2+1,date:$('draft-date').value,tech:$('draft-tech').value,
      client:$('draft-client').value,company:$('draft-company').value,city,state:city.slice(0,2),type:$('draft-type').value,
      area:'Operacional',center:'Operações',status:statuses[0],refund:'Reembolsável',beneficiary:$('draft-tech').value,payer:'Técnico',
      approvedCents:0,removedCents:0};
    const km=Number($('draft-km').value), cents=Math.round(Number($('draft-expense').value)*100);
    const draft=setReportTotals([{...common,id:8000+(report-1500)*2-1,km:0,cents,category:'Outras despesas'},
      ...(km?[{...common,id:8000+(report-1500)*2,km,cents:km*135,category:'Quilometragem'}]:[])]);
    rows.push(...draft);local.set(draftKey,[...localRows,...draft]);
    dialog.close();update();openContext(draft,'Rascunho simulado '+reportNo(report),'total');
  });
}
document.addEventListener('click',e=>{
  const chooser=$('draft-dialog');
  if(chooser.open&&chooser.classList.contains('creation-menu')&&!chooser.contains(e.target)&&!e.target.closest('[data-editorial="new"]'))chooser.close();
  const el=e.target.closest('[data-action]');if(!el)return;
  const cmd=el.dataset.action,[op,arg]=cmd.split(':');
  if(op==='create-flow'){
    $('draft-dialog').close();
    if(arg==='travel')return showReportCreate();
    if(arg==='casual')return selectWorkspace('studio','casual-food');
    if(arg.startsWith('casual-'))return selectWorkspace('studio',arg);
    if(arg==='partners')return selectWorkspace('studio','partners');
  }
  if(op==='create-menu-submenu')return showCreationMenu(true);
  if(actions[cmd])return actions[cmd](el,e);
  if(op==='analysis-metric-add'){
    const metric=$('analysis-add-metric').value;if(!metric||state.explorer.secondary)return;
    state.explorer.metrics=[...selectedMetrics(state.explorer),metric];analysisSetup();drawAnalysis();icons();return;
  }
  if(op==='analysis-metric-remove'){
    state.explorer.metrics=selectedMetrics(state.explorer).filter(metric=>metric!==el.dataset.metric);analysisSetup();drawAnalysis();icons();return;
  }
  if(op==='nav'){e.preventDefault();return navigate(arg)}
  if(op==='workspace'){
    if(arg===state.workspace&&!(arg==='reports'&&$('reports-workspace').hidden))return;
    if(arg!=='dashboard'&&Object.hasOwn(workspaces,arg))return selectWorkspace(arg);
    if(arg==='dashboard')return navigate(state.page);
  }
  if(op==='close')return $(arg).close();
  if(op==='kpi')return focusKpiChart(arg);
  if(op==='spot')return spotlight(arg,true);
  if(op==='explore')return spotlight(arg,true);
  if(op==='library-toggle'){
    const panel=$('library-panel');
    panel.hidden=!panel.hidden;el.setAttribute('aria-expanded',String(!panel.hidden));
    if(!panel.hidden)$('metric-search').focus({preventScroll:true});
    return;
  }
  if(['analysis-question','analysis-metric-pick','analysis-open','analysis-recent','analysis-new'].includes(op)){
    $('library-panel').hidden=true;
    document.querySelector('[data-action="library-toggle"]').setAttribute('aria-expanded','false');
  }
  if(op==='analysis-question'){
    const preset=presetsAnalysis[el.dataset.key];if(!preset)return;
    state.explorer={...analysisDefaults,...preset[1],filters:{...(preset[1].filters||{})},name:preset[0]};
    rememberAnalysis(preset[0],state.explorer);
    analysisSetup();drawAnalysis();icons();return;
  }
  if(op==='analysis-metric-pick'){
    const metric=el.dataset.key;if(!metrics[metric])return;
    state.explorer.metric=metric;state.explorer.filters={};analysisSetup();drawAnalysis();icons();return;
  }
  if(op==='analysis-chart-pick'){
    if(!allowedCharts(state.explorer.metric,state.explorer.dimension,state.explorer.secondary).includes(el.dataset.kind))return;
    state.explorer.kind=el.dataset.kind;analysisSetup();drawAnalysis();icons();return;
  }
  if(op==='expand'){
    const node=$(arg);if(!node)return;
    const flip=motion()&&window.Flip?.getState(node);
    node.classList.toggle('expanded');el.setAttribute('aria-pressed',String(node.classList.contains('expanded')));
    if(flip)Flip.from(flip,{duration:.45,ease:'power2.inOut',scale:true});
    return;
  }
  if(op==='filter')return changeFilter(el,arg);
  if(op==='chip'){
    const {kind,key,value}=el.dataset;
    if(kind==='cross')delete state.cross[key];
    else if(kind==='range')state.range=null;
    else if(kind==='numeric'){delete state.ranges[key];mountExtras()}
    else if(kind==='geo'){if(key==='city')delete state.geo.applied.city;else state.geo.applied=null}
    else{state.filters[key]=state.filters[key].filter(v=>v!==value);filterWidgets.get(key)?.setValue(state.filters[key],true);if(key==='state')refreshCities();}
    return update();
  }
  if(op==='motion'){
    if(arg==='default'){prefs={...defaultPrefs};identity={...identityDefault};state.sim='';applyPrefs();showDesign();update();return;}
    $('design').close();
    if(arg==='kpi')renderKpis(true);
    if(arg==='entrance'){state.sim='';update({refresh:true});}
    if(arg==='spot')spotlight(state.spot||'total',true);
    if(arg==='map'){if(!$('geo-chart'))navigate('overview');setTimeout(()=>{$('territory')?.scrollIntoView({behavior:motion()?'smooth':'instant'});refreshMap(true)},100)}
    if(arg==='refresh'||arg==='slow'||arg==='empty'){state.sim=arg==='refresh'?'':state.sim===arg?'':arg;update();}
    return;
  }
  switch(op){
    case 'reset': return reset();
    case 'tree': return pickGroup({name:el.dataset.value},'category','Métrica');
    case 'spot-records-current': return openContext(current,'Exploração · período atual · '+names(state.spot),state.spot,recordsKind(state.spot));
    case 'spot-records-previous': return previousDates?openContext(previous,'Exploração · período comparativo · '+names(state.spot),state.spot,recordsKind(state.spot)):null;
    case 'spot-category':
      if(state.cross.category?.value===el.dataset.value)delete state.cross.category;
      else state.cross.category={value:el.dataset.value,source:'Principais variações'};
      return update();
    case 'spot-variation-records': {
      const rowsForPeriod=el.dataset.period==='previous'?previous:current, categoryName=el.dataset.value;
      const matching=rowsForPeriod.filter(row=>row.category===categoryName);
      return openContext(matching,'Despesas · '+categoryName+' · '+(el.dataset.period==='previous'?'comparação':'período atual'),'total');
    }
    case 'spot-close': return closeSpot();
    case 'chart-studio': $('design').close();if(financeReady)return studio.open();return;
    case 'geo-reset': state.geo.state='';state.geo.city='';geoControls();return refreshMap(true);
    case 'geo-clear-city': state.geo.city='';geoControls();return refreshMap(true);
    case 'geo-apply': return applyGeo();
    case 'geo-unapply': state.geo.applied=null;return update();
    case 'geo-records': return openContext(geoScope(),'Território · '+label(state.geo.city||state.geo.state||'Brasil'),state.geo.metric,state.geo.metric==='km'?'km':state.geo.metric==='visits'?'visit':'id',
      Object.fromEntries(['state','city'].filter(k=>state.geo[k]).map(k=>[k,[state.geo[k]]])));
    case 'geo-retry': return refreshMap();
    case 'record-sort': recordState.dir=recordState.sort===el.dataset.key?-recordState.dir:1;recordState.sort=el.dataset.key;recordState.page=0;return renderRecords();
    case 'record-prev': recordState.page--;return renderRecords();
    case 'record-next': recordState.page++;return renderRecords();
    case 'record-detail': {const r=recordState.details[+el.dataset.index], name=rowColumns[recordState.kind]+' #'+r[recordState.kind];return recordState.context?openContext(r.detail,name):openRecords(r.detail,name);}
    case 'new-draft': return integrated?showCreationMenu():openDraft();
    case 'all-records': return openRecords(current,'Despesas da seleção');
    case 'trip-records': return openRecords(current,'Viagens','trips','trip');
    case 'recent-records': return openRecords(current,'Relatórios da seleção','reports','report');
    case 'local-clear': state.explorer.filters={};analysisSetup();drawAnalysis();icons();return;
    case 'analysis-new':
      state.explorer={...analysisDefaults,filters:{}};analysisSetup();drawAnalysis();$('analysis-name').focus();icons();return;
    case 'analysis-filter-add': {
      const key=$('analysis-local-dimension').value,value=$('analysis-local-value').value;
      if(!value)return;
      const values=state.explorer.filters[key]||[];
      state.explorer.filters={...state.explorer.filters,[key]:values.includes(value)?values:[...values,value]};
      analysisSetup();drawAnalysis();icons();return;
    }
    case 'analysis-filter-remove': {
      const key=el.dataset.dimension,value=el.dataset.value;
      state.explorer.filters[key]=(state.explorer.filters[key]||[]).filter(item=>item!==value);
      if(!state.explorer.filters[key].length)delete state.explorer.filters[key];
      analysisSetup();drawAnalysis();icons();return;
    }
    case 'analysis-open':
    case 'analysis-recent': {
      const collection=op==='analysis-open'?local.get('analyses',[]):local.get('analysis-recent',[]);
      const item=collection[Number(el.dataset.index)];if(!item)return;
      state.explorer={...analysisDefaults,...item.config,filters:{...(item.config.filters||{})},name:item.name};
      rememberAnalysis(item.name,state.explorer);
      if(op==='analysis-recent'){
        const recent=collection.filter((_,index)=>index!==Number(el.dataset.index));
        local.set('analysis-recent',[item,...recent].slice(0,5));
      }
      analysisSetup();drawAnalysis();icons();return;
    }
    case 'analysis-duplicate': {
      state.explorer={...state.explorer,name:(state.explorer.name||'Análise')+' · cópia',filters:{...(state.explorer.filters||{})}};
      $('analysis-name').value=state.explorer.name;analysisSetup();drawAnalysis();$('analysis-name').focus();icons();return;
    }
    case 'analysis-delete': {
      const name=$('analysis-name').value.trim()||state.explorer.name;if(!name)return;
      if(!local.get('analyses',[]).some(item=>item.name===name))return;
      if(!window.confirm('Excluir a análise salva “'+name+'”?'))return;
      local.set('analyses',local.get('analyses',[]).filter(item=>item.name!==name));
      local.set('analysis-recent',local.get('analysis-recent',[]).filter(item=>item.name!==name));
      state.explorer={...state.explorer,name:''};analysisSetup();$('status').textContent='Análise removida da biblioteca local.';icons();return;
    }
    case 'analysis-save': {
      const name=$('analysis-name').value.trim();if(!name){$('analysis-name').focus();return}
      const saved=local.get('analyses',[]).filter(x=>x.name!==name);
      const config={...state.explorer,filters:{...(state.explorer.filters||{})},name};
      local.set('analyses',[...saved,{name,config}].slice(-30));
      const recent=local.get('analysis-recent',[]).filter(item=>item.name!==name);
      local.set('analysis-recent',[{name,config},...recent].slice(0,5));
      state.explorer={...config};analysisSetup();drawAnalysis();icons();
      $('status').textContent='Análise salva: '+name;return;
    }
  }
});

$('navigation').innerHTML=sidebarMarkup()+'<span id="sidebar-selection" class="sidebar-selection" aria-hidden="true"></span>';
new ResizeObserver(()=>positionSidebarSelection(false)).observe($('navigation'));
document.fonts.ready.then(()=>positionSidebarSelection(false));
renderConnectedNavigation();
$('theme').addEventListener('click',event=>changeAppearance('theme',(pendingAppearance.theme??prefs.theme)==='dark'?'light':'dark',event.currentTarget,'theme'));
function positionAppearance(){
  const bounds=$('appearance').getBoundingClientRect(),panel=$('appearance-panel');
  panel.style.setProperty('--appearance-top',bounds.bottom+8+'px');
  panel.style.setProperty('--appearance-right',Math.max(12,innerWidth-bounds.right)+'px');
}
const appearancePanel=$('appearance-panel');
appearancePanel.addEventListener('beforetoggle',event=>{if(event.newState==='open')positionAppearance()});
window.addEventListener('resize',()=>{if(appearancePanel.matches(':popover-open'))positionAppearance()},{passive:true});
appearancePanel.addEventListener('click',event=>{
  const button=event.target.closest('[data-appearance-theme]');
  if(button)changeAppearance('theme',button.dataset.appearanceTheme,button,'theme');
});
appearancePanel.addEventListener('change',event=>{
  const input=event.target;
  if(input.name==='appearance-palette'){
    const theme=$('appearance-palettes').dataset.mode;
    if(Object.hasOwn(globalPalettes[theme],input.value))changeAppearance(globalPaletteKey(theme),input.value,input.closest('label'),'palette');
  }else if(input.id==='appearance-finish'&&Object.hasOwn(sidebarFinishes,input.value)){
    changeAppearance('sidebarFinish',input.value,input,'finish');
  }
});
$('main-scroll').addEventListener('scroll',repositionFinancePopover,{passive:true});
window.addEventListener('resize',repositionFinancePopover);
$('finance-popover').addEventListener('toggle',()=>{
  if(!$('finance-popover').matches(':popover-open'))clearFinancePopoverAnchor();
});
$('finance-popover').addEventListener('pointerenter',()=>{if(financePopoverAnchor?.matches('[data-preview]'))clearTimeout(financePreviewTimer)});
$('finance-popover').addEventListener('pointerleave',event=>{
  if(!financePopoverAnchor?.contains(event.relatedTarget))leaveFinancePreview();
});
function refreshClientControl(event,key){
  const element=event.target,id=element.id;
  if(!['client-wallet-search','client-wallet-sort','client-timeline-search','client-timeline-status'].includes(id))return;
  state.clients[key]=id.includes('search')?element.value:element.value;
  state.clients.page=0;
  const caret=id.includes('search')?element.selectionStart:null;
  renderClientsWorkspace();icons();
  if(id.includes('search')){const next=$(id);next?.focus({preventScroll:true});if(caret!=null)next?.setSelectionRange(caret,caret)}
}
document.addEventListener('input',event=>{
  const id=event.target.id;
  if(id==='client-wallet-search')refreshClientControl(event,'search');
  else if(id==='client-timeline-search')refreshClientControl(event,'timelineQuery');
});
document.addEventListener('change',event=>{
  const id=event.target.id;
  if(id==='client-wallet-sort')refreshClientControl(event,'sort');
  else if(id==='client-timeline-status')refreshClientControl(event,'status');
});
document.addEventListener('pointermove',releaseFinancePreviewClick,{passive:true});
$('finance-detail').addEventListener('close',()=>{
  if(financeDialogAnchor) $('finance-tree')?.querySelector('[data-finance-focus="'+CSS.escape(financeDialogAnchor)+'"]')?.focus({preventScroll:true});
  financeDialogAnchor=null;
});
$('more').addEventListener('click',showFilterDialog);
$('open-studio').addEventListener('click',()=>{if(financeReady)studio.open()});
$('quick').addEventListener('change',e=>{choosePeriod(e.target.value);update()});
$('compare').addEventListener('change',e=>{state.compare=e.target.value;update()});
$('apply-period').addEventListener('click',()=>{
  const a=$('from').value,b=$('to').value;
  if(!a||!b||a>b||a<START||b>END){$('status').textContent='Intervalo inválido.';$('to').focus();return}
  state.start=a;state.end=b;state.range=null;update();
});
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{
  if(!motion())syncConnectedSurface($('connected-navigation'));
  positionSidebarSelection(false);
  if(state.workspace==='dashboard'){repaintAppearanceCharts()}
});
function restoreIntegratedRoute(){
  const [destination,query]=location.hash.slice(1).split('?');
  const route=window.LAB_BOOTSTRAP.routes.find(r=>r.href.endsWith('#'+destination));
  restoringRoute=true;
  try{
    if(allowed.legacy&&(destination==='legacy'||/^legacy\/\d+$/.test(destination))){
      const params=new URLSearchParams(query);
      selectWorkspace('legacy',{id:Number(destination.split('/')[1])||null,q:params.get('q')||'',page:Number(params.get('page'))||1});
    }
    else if(destination==='reports'&&allowed.reports)selectWorkspace('reports');
    else if(['technicians','customers','advances','maintenance'].includes(destination)&&allowed[destination])selectWorkspace(destination);
    else if(/^(help(?:\/[a-z0-9-]+)?|users|access(?:\/\d+)?)$/.test(destination)&&allowed[destination.split('/')[0]]){
      const [workspace,identifier]=destination.split('/'),params=new URLSearchParams(query);
      selectWorkspace(workspace,{destination:destination+(query?'?'+query:''),id:workspace==='access'?Number(identifier):null,
        slug:workspace==='help'?identifier:null,q:params.get('q')||'',category:params.get('category')||'',page:Number(params.get('page'))||1});
    }
    else if(destination==='reports/create'&&allowed.travel_create)showReportCreate();
    else if(/^reports\/edit\/\d+$/.test(destination))showReportCreate(Number(destination.split('/').at(-1)));
    else if(/^reports\/review\/\d+$/.test(destination))showFinancialReview({id:Number(destination.split('/').at(-1))});
    else if(/^reports\/(view|consult)\/\d+$/.test(destination))showIntegratedReport(Number(destination.split('/').at(-1)));
    else if(/^reports\/corporate(?:\/\d+)?$/.test(destination)&&allowed.corporate_list)showCorporateRequests(destination.split('/')[2]);
    else if(/^reports\/corporate-final\/\d+$/.test(destination)&&allowed.corporate_list)showCorporateRequests(destination.split('/').at(-1),true);
    else if(/^reports\/create\/casual-(food|hotel|parking|uber|km)$/.test(destination)&&allowed.casual_create)selectWorkspace('studio',destination.split('/').pop());
    else if(destination==='reports/create/partners'&&allowed.partners_create)selectWorkspace('studio','partners');
    else navigate(Object.hasOwn(nav,destination)?destination:'overview');
  }finally{restoringRoute=false;}
}
async function init(){
  let finishDashboard;
  try{
    gsap.registerPlugin(Flip);
    if(integrated){
      document.querySelector('.footer').textContent='RV-v2 · Homologação · Dados protegidos';
      $('lab-badge').innerHTML='<span></span> Homologação';
      $('dataset').textContent=window.LAB_BOOTSTRAP.user.name;
      window.addEventListener('hashchange',restoreIntegratedRoute);
      restoreIntegratedRoute();
      icons();
    }
    const loadDashboard=integrated&&state.workspace==='dashboard';
    if(loadDashboard&&!document.getElementById('entry-bridge')){
      $('content').replaceChildren();
      finishDashboard=pulse($('content'),'Carregando indicadores','workspace');
    }
    if(integrated&&!loadDashboard)dashboardRefreshPending=true;
    const source=loadDashboard?dashboardRowsFor('operational').catch(()=>null):null;
    const financeSource=loadDashboard?dashboardRowsFor('financial').catch(()=>null):null;
    const r=await fetch(geoAsset('catalog.json'));if(!r.ok)throw new Error('catálogo');
    geo=await r.json();
    if(integrated){
      const operational=source?await source:null;
      rows=operational||[];
      state.geo.metric='km';
      if(source&&!operational){$('error').hidden=false;$('error').textContent='Indicadores operacionais indisponíveis.';}
      labels={};
      const codes=new Map();
      for(const [code,uf,name,,,cities] of geo){
        labels[code]=name;codes.set(uf,code);
        for(const [id,city] of cities)labels[id]=city+' · '+uf;
      }
      for(const row of rows)row.state=codes.get(row.uf)||'Não localizado';
      operationalReady=Array.isArray(operational);
      operationalLoaded=Boolean(source);
    }else{
      ({rows,labels}=generate(geo));rows.push(...local.get(draftKey,[]));
    }
    for(const g of geo)cityByState[g[0]]=g[5];
    refreshDashboardFilters();
    $('base-filters').innerHTML=baseDimensions.map(filterField).join('');
    baseDimensions.forEach(mountFilter);
    dates=Object.fromEntries(['from','to'].map((k,i)=>[k,flatpickr('#'+k,{dateFormat:'Y-m-d',minDate:START,maxDate:END,defaultDate:i?state.end:state.start,locale:'pt',disableMobile:true,appendTo:document.body})]));
    if(!integrated)$('dataset').textContent='Histórico simulado · '+niceDate(START)+' a '+niceDate(END);
    const destination=location.hash.slice(1);
    if(integrated){
      if(state.workspace==='dashboard')navigate(state.page);
      financeSource?.then(financial=>{
        if(dashboardRefreshVersion)return;
        mergeFinancialRows(financial);
        if(!financeReady)return;
        state.geo.metric='total';
        if(state.workspace==='dashboard'){$('open-studio').hidden=false;update({refresh:true});}
      });
    }
    else if(destination==='reports/create-v2')showLivingReport();
    else if(destination==='reports/create')showReportCreate();
    else if(destination==='reports/corporate')showCorporateRequests();
    else if(/^reports\/corporate-final\/\d+$/.test(destination))showCorporateRequests(destination.split('/').pop(),true);
    else if(destination==='studio')selectWorkspace('studio','casual');
    else if(/^reports\/create\/(casual-(food|hotel|parking|uber|km)|partners)(-demo)?$/.test(destination))selectWorkspace('studio',destination.split('/').pop());
    else if(/^reports\/consult\/\d+$/.test(destination)){
      const record=reportRecords().find(item=>item.id===Number(destination.split('/').pop()));
      record?showFinancialConsultation(record,null):selectWorkspace('reports');
    }
    else if(/^reports\/review\/\d+$/.test(destination)){
      const report=reportRecords().find(item=>item.id===Number(destination.split('/').pop()));
      report?showFinancialReview(report,null):selectWorkspace('reports');
    }
    else if(Object.hasOwn(workspaces,destination)&&destination!=='dashboard')selectWorkspace(destination);
    else navigate(destination in nav?destination:'overview');
    icons();
  }catch(error){
    console.error('Analytics Lab:',error);
    $('error').hidden=false;$('error').textContent='Não foi possível carregar o laboratório. Atualize a página para tentar novamente.';
    $('kpis').replaceChildren();$('content').replaceChildren();
  }finally{finishDashboard?.()}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
