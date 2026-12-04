import {START,END,days,iso,generate,dimensions,metrics,format,number,filtered,comparison,value,groups,alignedTrend,periodOf,categories,statuses,reportTypes,rangeLabels,setReportTotals} from './data.mjs';
import {chart,dispose,spark,trend,grouped,divergentBars,scatter,histogram,mapChart,summaryDonut,segmentedVolume,allowedCharts,setChartDesign,setOverviewStyle,chartStyle,visual,motion,colors} from './charts.mjs?v=07';
import {alpha,statusPalette} from './chart-styles.mjs?v=07';
import {createStudio} from './chart-studio.mjs?v=08';
import {finishes,fontOptions,identityDefault,identityOptions,identityRanges,readIdentity,referencePageAppearance} from './identity.mjs?v=10';
import {metricComparison,expenseCategoryVariations,sumCategoryVariation,leadingVariations} from './metric-spotlight.mjs';

const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=name=>'<i data-lucide="'+name+'" aria-hidden="true"></i>';
const icons=()=>window.lucide?.createIcons();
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
  expenses:['Despesas','receipt','Distribuição de custos, responsáveis e lançamentos atípicos.'],
  clients:['Clientes','building-2','Visitas, concentração de custos e cobertura por cliente.'],
  people:['Técnicos e viagens','route','Atividade em campo, deslocamentos e custos por viagem.'],
  explorer:['Explorador','compass','Métricas, agrupamentos e registros em uma análise.'],
};
const defaultPrefs={theme:'light',density:18,radius:8,shadow:1,surface:'clean',palette:'mixed',hero:'gradient',duration:740,motion:1,stagger:28,
  frame:'petroleum',frameGap:10,frameRadius:20,contentRadius:18,contentPadding:20,shellShadow:.5,surfaceContrast:.5,sidebarTint:.4,
  navigation:'connected',tabActiveSize:30,tabInactiveSize:14,tabCurve:18,tabSpeed:560,
  sidebarPalette:'corporateSapphire',sidebarFinish:'frostedGlass',sidebarCustomColor:'#507DB4',sidebarBlueIntensity:.69,sidebarBrightness:0,
  sidebarGradientIntensity:.45,sidebarGradientDirection:316,sidebarTransparency:.29,sidebarGlow:.64,sidebarReflections:0,sidebarBlur:9,
  sidebarSweepLightStart:'#001A40',sidebarSweepLightEnd:'#003780',sidebarSweepLightExtent:.32,sidebarSweepLightIntensity:.92,sidebarSweepLightSoftness:.3,sidebarSweepLightDirection:90,
  sidebarSweepDarkStart:'#001A40',sidebarSweepDarkEnd:'#003780',sidebarSweepDarkExtent:.32,sidebarSweepDarkIntensity:.92,sidebarSweepDarkSoftness:.3,sidebarSweepDarkDirection:90,
  sidebarShadow:.34,sidebarRadius:24,sidebarHighlight:1,sidebarHighlightExtent:.71,sidebarHighlightDirection:109,sidebarHighlightBlur:9,
  sidebarMarkerColor:'#B9D9FF',sidebarMarkerSize:6,sidebarMarkerDistance:11,sidebarSpeed:570,sidebarMarker:true};
const presets={
  'Padrão 01':{...defaultPrefs},
  Corporate:{...defaultPrefs,density:13,radius:5,shadow:0,hero:'ink',palette:'blue',duration:600,stagger:15},
  'Modern SaaS':{...defaultPrefs,density:21,shadow:2,palette:'mixed',duration:800,stagger:34},
  'Lightdash Inspired':{...defaultPrefs,density:15,radius:7,surface:'tonal',hero:'soft-hero',palette:'warm',duration:680,stagger:20},
};
let prefs={...defaultPrefs,...local.get('design',{})};
let identity=readIdentity(local.get('identity',identityDefault));
const state={
  page:'overview',start:iso(days(END)-89),end:END,compare:'prev',filters:{},ranges:{},cross:{},range:null,
  extra:new Set(),metric:'total',grain:'week',chartStyle:'area',spot:null,spotDimension:'date',spotToken:0,kpiFocus:null,sim:'',expanded:new Set(),
  geo:{state:'',city:'',metric:'total',mode:'fill',rank:'client',applied:null}, explorer:{metric:'total',dimension:'category',secondary:'',grain:'month',kind:'bar',compare:'global'},
};
const baseDimensions=['client','tech','status'], extras=['company','category','beneficiary','type','reportCents','reportKm','payer','state','city'];
const filterLabels={...dimensions,...rangeLabels};
const names=key=>metrics[key].label;
const metricOpts=Object.fromEntries(Object.entries(metrics).map(([k,m])=>[k,m.label]));
const grains={day:'Dia',week:'Semana',month:'Mês',year:'Ano'};
const chartNames={bar:'Barras',line:'Linha',area:'Área',donut:'Donut',treemap:'Treemap',ranking:'Ranking',heatmap:'Heatmap',table:'Tabela',scatter:'Dispersão'};
const kpiKeys=['total','average','reports','km'], kpiIcons=['wallet','receipt-text','files','route'];
let geo=[], rows=[], labels={}, current=[], previous=[], previousDates=null, cityByState={}, datasetFilters={};
let filterWidgets=new Map(), calculation=0, mapJob=0, schedule, dates={}, scope={};
let filterArrival;
const studio=createStudio({dialog:$('chart-studio'),rows:()=>rows,icons,identity:()=>({...identity,theme:prefs.theme}),applyIdentity:({theme,...config})=>{
  identity=config;
  if(theme)prefs.theme=theme;
  applyPrefs();
},page:()=>({theme:prefs.theme,density:prefs.density,radius:prefs.radius,shadow:prefs.shadow,surface:prefs.surface,
  palette:prefs.palette,hero:prefs.hero,duration:prefs.duration,motion:prefs.motion,stagger:prefs.stagger,
  frame:prefs.frame,frameGap:prefs.frameGap,frameRadius:prefs.frameRadius,contentRadius:prefs.contentRadius,
  contentPadding:prefs.contentPadding,shellShadow:prefs.shellShadow,surfaceContrast:prefs.surfaceContrast,sidebarTint:prefs.sidebarTint,
  navigation:prefs.navigation,tabActiveSize:prefs.tabActiveSize,tabInactiveSize:prefs.tabInactiveSize,tabCurve:prefs.tabCurve,tabSpeed:prefs.tabSpeed,
  ...Object.fromEntries(Object.keys(defaultPrefs).filter(key=>key.startsWith('sidebar')).map(key=>[key,prefs[key]]))}),applyPage:config=>{
  prefs={...prefs,...config};applyPrefs();update();
},onApply:()=>{
  setOverviewStyle(studio.settings(),state.page==='overview');
  if(state.page==='overview'&&$('content').dataset.page==='overview'){
    renderKpis();renderOverview();if(state.spot)renderSpot();refreshMap();icons();
  }
}});
const geoAsset=name=>new URL('geo/'+name,import.meta.url);
const label=x=>labels[x]||x;
const niceDate=d=>d.split('-').reverse().join('/');
const rangeText=(a,b)=>niceDate(a)+' até '+niceDate(b);
const animate=(target,vars)=>motion()&&window.gsap?.fromTo(target,{opacity:0,y:8*prefs.motion},{opacity:1,y:0,duration:.25,ease:'power2.out',...vars,clearProps:'opacity,transform'});
function applyPrefs(){
  const root=document.documentElement;
  root.dataset.theme=prefs.theme;
  root.dataset.bsTheme=prefs.theme;
  root.dataset.shell=prefs.frame;
  root.dataset.navigation=prefs.navigation==='classic'?'classic':'connected';
  root.dataset.sidebarPalette=prefs.sidebarPalette;
  root.dataset.sidebarFinish=prefs.sidebarFinish;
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
  const sidebarVars={
    sidebarCustomColor:['sidebar-custom-color',v=>v],sidebarMarkerColor:['sidebar-marker-color',v=>v],
    sidebarBlueIntensity:['sidebar-blue-intensity',v=>Math.round(v*100)+'%'],sidebarBrightness:['sidebar-brightness',v=>Math.round(v*100)+'%'],
    sidebarGradientIntensity:['sidebar-gradient-intensity',v=>Math.round(v*100)+'%'],sidebarGradientDirection:['sidebar-gradient-direction',v=>v+'deg'],
    sidebarTransparency:['sidebar-transparency',v=>Math.round(v*100)+'%'],sidebarGlow:['sidebar-glow',v=>Math.round(v*100)+'%'],
    sidebarReflections:['sidebar-reflections',v=>Math.round(v*100)+'%'],sidebarBlur:['sidebar-blur',v=>v+'px'],
    sidebarShadow:['sidebar-shadow',v=>Math.round(v*100)+'%'],sidebarRadius:['sidebar-radius',v=>v+'px'],
    sidebarHighlight:['sidebar-highlight',v=>Math.round(v*100)+'%'],sidebarHighlightExtent:['sidebar-highlight-extent',v=>v],
    sidebarHighlightDirection:['sidebar-highlight-direction',v=>v+'deg'],sidebarHighlightBlur:['sidebar-highlight-blur',v=>v+'px'],
    sidebarMarkerSize:['sidebar-marker-size',v=>v+'px'],sidebarMarkerDistance:['sidebar-marker-distance',v=>v+'px'],sidebarSpeed:['sidebar-speed',v=>v+'ms'],
  };
  for(const [key,[name,formatValue]] of Object.entries(sidebarVars))style.setProperty('--'+name,formatValue(prefs[key]));
  const sweepTheme=prefs.theme==='dark'?'Dark':'Light';
  for(const [key,name,formatValue] of [
    ['sidebarSweep'+sweepTheme+'Start','sidebar-sweep-start',v=>v],['sidebarSweep'+sweepTheme+'End','sidebar-sweep-end',v=>v],
    ['sidebarSweep'+sweepTheme+'Extent','sidebar-sweep-extent',v=>Math.round(v*100)+'%'],['sidebarSweep'+sweepTheme+'Intensity','sidebar-sweep-intensity',v=>Math.round(v*100)+'%'],
    ['sidebarSweep'+sweepTheme+'Softness','sidebar-sweep-softness',v=>Math.round(v*100)+'%'],['sidebarSweep'+sweepTheme+'Direction','sidebar-sweep-direction',v=>v+'deg']])style.setProperty('--'+name,formatValue(prefs[key]));
  style.setProperty('--sidebar-light-lift',Math.round(prefs.sidebarBrightness*26)+'%');
  style.setProperty('--sidebar-dark-lift',Math.round(prefs.sidebarBrightness*12)+'%');
  style.setProperty('--sidebar-reflection-active',Math.round(prefs.sidebarReflections*(prefs.theme==='dark'?.22:1)*100)+'%');
  style.setProperty('--sidebar-specular-active',Math.round(prefs.sidebarReflections*(prefs.theme==='dark'?.18:.4)*100)+'%');
  style.setProperty('--sidebar-reflection-dark',Math.round(prefs.sidebarReflections*.22*100)+'%');
  style.setProperty('--sidebar-specular-dark',Math.round(prefs.sidebarReflections*.18*100)+'%');
  style.setProperty('--sidebar-specular-light',Math.round(prefs.sidebarReflections*.4*100)+'%');
  root.style.setProperty('--sidebar-marker-display',prefs.sidebarMarker?'block':'none');
  for(const [key,prop] of Object.entries({shellShadow:'shell-shadow',surfaceContrast:'surface-contrast'})){
    style.setProperty('--'+prop,Math.round(prefs[key]*100)+'%');
  }
  style.setProperty('--sidebar-tint',Math.round(prefs.sidebarTint*12)+'%');
  statusPalette[prefs.theme==='dark'?'dark':'light'].forEach((color,i)=>style.setProperty('--report-color-'+i,color));
  root.classList.toggle('tonal',identity.name==='original'&&prefs.surface==='tonal');
  $('theme').innerHTML=icon(prefs.theme==='dark'?'sun':'moon');
  local.set('design',prefs);local.set('identity',identity);
  setChartDesign({...prefs,identity:identity.name,glow:identity.glow,cobalt:identity.cobalt});icons();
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
  dialog.innerHTML='<div class="panel-head"><h2 id="filter-dialog-title">Adicionar filtro global</h2>'+btn('close:filter-dialog','x','Fechar')+'</div><div class="design-grid">'+extras.map(k=>'<button class="button filter-choice" aria-pressed="false" data-action="filter:'+k+'">'+icon('plus')+'<span>'+filterLabels[k]+'<small>'+filterLevel(k)+'</small></span></button>').join('')+'</div>';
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
  if(!rows.length)return;
  clearTimeout(schedule);const job=++calculation;
  $('content').classList.add('busy');$('content').setAttribute('aria-busy','true');
  schedule=setTimeout(()=>{
    if(job!==calculation)return;
    setOverviewStyle(studio.settings(),state.page==='overview');
    aggregate();chips();renderKpis();renderSpot();renderPage(refresh);
    $('content').classList.remove('busy');$('content').setAttribute('aria-busy','false');
    $('status').textContent=number.format(current.length)+' despesas na seleção.';
    icons();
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
  $('kpis').classList.toggle('is-overview',state.page==='overview');
  if(!$('kpi-total')){
    const tiles=kpiKeys.map((k,i)=>'<article id="kpi-'+k+'" class="kpi" data-metric="'+k+'"><button class="kpi-main" data-action="kpi:'+k+'" aria-controls="'+kpiTarget[k]+'" aria-pressed="false" title="Ir ao gráfico permanente de '+esc(names(k))+'"><span class="kpi-top"><span>'+icon(kpiIcons[i])+'<span id="kpi-title-'+k+'"></span></span><span class="kpi-cue">'+icon('arrow-down-right')+'</span></span><strong class="kpi-val" id="value-'+k+'"></strong><small class="kpi-detail" id="detail-'+k+'"></small><small class="kpi-note" id="note-'+k+'"></small></button><div class="spark" id="spark-'+k+'" aria-hidden="true"></div><button class="kpi-explore" data-action="explore:'+k+'" aria-controls="spotlight" aria-pressed="false" title="Abrir exploração de '+esc(names(k))+'">'+icon('scan-search')+'<span>Explorar</span></button></article>');
    $('kpis').innerHTML=tiles[0]+'<div class="kpi-group">'+tiles.slice(1).join('')+'</div>';
    animate('.kpi',{stagger:prefs.stagger/1000});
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
    if(overview){
      if(key==='total')info.innerHTML='<span>Aprovado <b>'+format('approved',value(current,'approved'))+'</b></span><span>Removido <b>'+format('removed',value(current,'removed'))+'</b></span>';
      if(key==='average')info.textContent=number.format(current.length)+' despesas consideradas';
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
    field('Métrica','geo-metric',choices(geoMetrics),metric)+field('Exibição','geo-mode',{fill:'Intensidade',circles:'Círculos'},mode);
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
    '<div class="mini-grid">'+['visits','clients','techs','total','tripAvg','km'].map(k=>'<div class="mini"><span>'+esc(names(k))+'</span><strong>'+esc(format(k,value(geoRows,k)))+'</strong></div>').join('')+'</div>'+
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
    await Promise.all([mesh,lens?moveCamera(started,lens):null]);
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

const rowColumns={id:'Despesa',report:'Relatório',trip:'Viagem',visit:'Visita',date:'Início do relatório',client:'Cliente',tech:'Técnico',category:'Categoria de despesa',city:'Município',status:'Status',type:'Tipo de relatório',payer:'Pagamento',km:'KM',cents:'Solicitado na seleção',approvedCents:'Aprovado',removedCents:'Removido'};
const sortRows=(r,k,dir)=>[...r].sort((a,b)=>(typeof a[k]==='number'?a[k]-b[k]:String(a[k]).localeCompare(b[k]))*dir);
let recordState=null;
function openRecords(data,title,metric='total',kind='id',context=null){
  if(metric==='hotel'||metric==='food')data=data.filter(r=>r.category===(metric==='hotel'?'Hospedagem':'Alimentação'));
  recordState={data,title,metric,kind,context,filters:{},search:'',page:0,sort:'date',dir:-1};
  const dialog=$('records');renderRecords(true);
  if(!dialog.open)dialog.showModal();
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
    $('records').innerHTML='<div class="panel-head"><div><h2>'+esc(a.title)+'</h2><p>'+esc(names(a.metric))+': <strong id="record-total"></strong></p></div>'+btn('close:records','x','Fechar')+'</div>'+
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
  $('record-total').textContent=format(a.metric,value(rows,a.metric));
  $('record-table').innerHTML='<div class="table-wrap" tabindex="0"><table class="data-table"><thead><tr>'+keys.map(k=>'<th aria-sort="'+(a.sort===k?(a.dir===1?'ascending':'descending'):'none')+'"><button data-action="record-sort" data-key="'+k+'">'+rowColumns[k]+(a.sort===k?(a.dir===1?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+
    sorted.slice(a.page*20,a.page*20+20).map((r,i)=>'<tr>'+keys.map((k,j)=>'<td>'+(j===0&&r.detail?'<button class="link-button" data-action="record-detail" data-index="'+i+'">#'+esc(cell(r,k))+'</button>':esc(cell(r,k)))+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div>'+(sorted.length?'':'<div class="chart-empty">Nenhum registro encontrado.</div>')+
    '<div class="pager"><span>'+number.format(sorted.length)+' registros · Página '+(a.page+1)+'/'+(max+1)+'</span><div class="tools">'+btn('record-prev','chevron-left','Página anterior')+btn('record-next','chevron-right','Próxima página')+'</div></div>';
  a.details=sorted.slice(a.page*20,a.page*20+20);a.max=max;
  $('record-table').querySelector('[data-action=record-prev]').disabled=a.page===0;
  $('record-table').querySelector('[data-action=record-next]').disabled=a.page===max;
  icons();
}

const presetsAnalysis={
  hotel:['Quanto gastamos com hospedagem?',{metric:'hotel',dimension:'date',kind:'area',grain:'month'}],
  clients:['Quais clientes concentram os maiores custos?',{metric:'total',dimension:'client',kind:'ranking'}],
  visits:['Qual técnico realizou mais visitas?',{metric:'visits',dimension:'tech',kind:'ranking'}],
  food:['Qual o valor médio de alimentação por estado?',{metric:'average',dimension:'state',kind:'ranking',filters:{category:['Alimentação']}}],
  company:['Quanto foi pago pela empresa?',{metric:'total',dimension:'company',kind:'bar',filters:{payer:['Empresa']}}],
  cities:['Quais cidades têm o maior custo médio por viagem?',{metric:'tripAvg',dimension:'city',kind:'ranking'}],
};
const analysisDefaults={metric:'total',dimension:'category',secondary:'',grain:'month',kind:'bar',compare:'global',filters:{}};
function explorer(){
  return panel('explorer-panel','Montar análise','Resultados e registros da seleção', '<div id="analysis-controls"></div>'+chartNode('analysis-chart','big')+'<div id="analysis-results"></div>','', 'explore-panel')+
    panel('catalog-panel','Catálogo de métricas','Financeiro, Operacional e Territorial','<label class="filter-field"><span>Buscar no catálogo</span><input type="search" id="metric-search" placeholder="Ex.: custo por km"></label><div id="catalog" class="catalog"></div>');
}
function renderCatalog(){
  const q=$('metric-search').value.trim().toLowerCase();
  $('catalog').innerHTML=Object.values(metrics).filter(m=>(m.label+' '+m.description+' '+m.section).toLowerCase().includes(q)).map(m=>
    '<button class="metric-option" data-action="spot:'+m.key+'"><small>'+esc(m.section)+'</small><b>'+esc(m.label)+'</b><small>'+esc(m.description)+'</small></button>').join('')||'<p class="meta">Nenhuma métrica encontrada.</p>';
}
function analysisSetup(){
  const a=state.explorer;
  if(a.secondary===a.dimension)a.secondary='';
  const valid=allowedCharts(a.metric,a.dimension,a.secondary);
  if(!valid.includes(a.kind))a.kind=valid[0];
  const saved=local.get('analyses',[]);
  $('analysis-controls').innerHTML='<div class="analysis-bar">'+field('Perguntas frequentes','analysis-preset',{'':'Selecionar pergunta',...Object.fromEntries(Object.entries(presetsAnalysis).map(([k,v])=>[k,v[0]]))},'')+
    field('Análises salvas','analysis-saved',{'':'Selecionar análise',...Object.fromEntries(saved.map((s,i)=>[i,s.name]))},'')+
    '<label class="filter-field"><span>Nome da análise</span><input id="analysis-name" maxlength="60" placeholder="Minha análise"></label>'+btn('analysis-save','bookmark','Salvar análise',true)+'</div>'+
    '<div class="explorer-tools">'+field('Métrica','analysis-metric',metricOpts,a.metric)+field('Agrupamento','analysis-dimension',dimensions,a.dimension)+
    field('Segmentação','analysis-secondary',{'':'Sem segmentação',...Object.fromEntries(Object.entries(dimensions).filter(([k])=>k!==a.dimension&&k!=='date'))},a.secondary)+
    field('Granularidade','analysis-grain',grains,a.grain)+field('Visualização','analysis-kind',Object.fromEntries(valid.map(k=>[k,chartNames[k]])),a.kind)+
    field('Comparação','analysis-compare',{global:'Igual ao global',prev:'Período anterior',year:'Ano anterior',none:'Não comparar'},a.compare)+'</div>'+
    (Object.entries(a.filters||{}).map(([k,v])=>'<button class="chip cross" data-action="local-clear">Local · '+dimensions[k]+': '+esc(v.join(', '))+' '+icon('x')+'</button>').join(''));
  $('analysis-grain').disabled=a.dimension!=='date';
  controls({'analysis-metric':'metric','analysis-dimension':'dimension','analysis-secondary':'secondary','analysis-grain':'grain','analysis-kind':'kind','analysis-compare':'compare'},(k,v)=>{
    a[k]=v;const focused='analysis-'+k;analysisSetup();$(focused)?.focus();drawAnalysis();icons();
  });
  controls({'analysis-preset':'preset','analysis-saved':'saved'},(k,v)=>{
    if(!v)return;
    state.explorer={...analysisDefaults,...(k==='preset'?presetsAnalysis[v][1]:saved[+v]?.config)};
    analysisSetup();drawAnalysis();icons();
  });
}
function drawAnalysis(){
  const a=state.explorer, sample=filtered(current,a.filters||{});
  const compareMode=a.compare==='global'?state.compare:a.compare;
  const compareDates=comparison(...crossRange(),compareMode);
  const prior=compareDates&&state.sim!=='empty'?filtered(filtered(rows,scope,...compareDates,state.ranges),a.filters||{}):[];
  const sampled=groups(sample,a.dimension,a.metric,a.grain,a.secondary), groupedData=sampled.slice(0,a.secondary?210:16);
  const priorGroups=new Map(groups(prior,a.dimension,a.metric,a.grain,a.secondary).map(g=>[JSON.stringify([g.name,g.segment]),g.value]));
  const priorSeries=a.dimension==='date'&&!a.secondary&&compareDates?alignedTrend(sample,prior,a.metric,a.grain,...crossRange(),compareDates):null;
  const compareFor=g=>priorSeries?priorSeries.before[priorSeries.now.findIndex(x=>x.name===g.name)]?.value:priorGroups.get(JSON.stringify([g.name,g.segment]));
  $('analysis-chart').hidden=a.kind==='table';
  if(a.kind==='table')dispose($('analysis-chart'));
  else if(a.dimension==='date'&&!a.secondary){
    trend('analysis-chart',priorSeries||alignedTrend(sample,[],a.metric,a.grain,...crossRange(),null),a.metric,{kind:a.kind,onPick:g=>chooseRange([g],'Explorador'),zoom:a.grain==='day'});
  }else if(a.kind==='scatter')scatter('analysis-chart',sampled,g=>pickGroup(g,a.dimension,'Explorador'),a.metric,label);
  else grouped('analysis-chart',groupedData,a.metric,a.kind,label,g=>pickGroup(g,a.dimension,'Explorador',a.secondary));
  $('analysis-results').innerHTML='<div class="pager"><strong>'+format(a.metric,value(sample,a.metric))+'</strong><span class="meta">'+number.format(sampled.length)+' grupos</span>'+btn('analysis-records','list','Consultar registros',true)+'</div>'+
    '<div class="table-wrap" tabindex="0"><table class="data-table"><thead><tr><th>'+dimensions[a.dimension]+'</th>'+(a.secondary?'<th>'+dimensions[a.secondary]+'</th>':'')+'<th>'+names(a.metric)+'</th>'+(compareDates?'<th>Comparação</th>':'')+'</tr></thead><tbody>'+
    sampled.map((g,i)=>'<tr><td><button class="link-button" data-action="analysis-result" data-index="'+i+'">'+esc(label(g.name))+'</button></td>'+(a.secondary?'<td>'+esc(label(g.segment))+'</td>':'')+
    '<td>'+format(a.metric,g.value)+'</td>'+(compareDates?'<td>'+format(a.metric,compareFor(g))+'</td>':'')+'</tr>').join('')+'</tbody></table></div>'+(sampled.length?'':'<div class="chart-empty">Nenhum resultado encontrado.</div>');
  action('analysis-result',e=>{const g=sampled[+e.dataset.index];if(g)openRecords(g.rows,label(g.name)+(g.segment?' · '+label(g.segment):''),a.metric)});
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
const reportNo=n=>'RV-'+String(n).padStart(4,'0');
const dashboardDonut=(id)=>'<div class="overview-donut"><div class="donut-ring">'+chartNode(id)+'<div class="donut-center" id="'+id+'-center"></div></div><div id="'+id+'-legend" class="donut-legend"></div></div>';
const overviewButtons=id=>btn('records:'+id,'list','Consultar registros')+btn('expand:'+id,'maximize-2','Ampliar gráfico');
const overviewControls=id=>'<div class="overview-controls" id="'+id+'-controls"></div>';
const overviewGraph=(id,title)=>panel(id+'-panel',title,'',overviewControls(id)+chartNode(id,'overview-canvas'),
  overviewButtons(id));
function overviewMarkup(){
  return '<div class="grid overview-line recent-line">'+panel('recent-panel','Relatórios recentes','Últimos oito da seleção',
    '<div id="recent"></div>',btn('new-draft','plus','Novo relatório',true)+btn('recent-records','list','Ver todos os relatórios'))+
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
  drawTrend('evolution',evolutionData,evolution.metric,evolution.grain,evolution.compare,evolution.style,catFilters);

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
  donut('composition','total','category',categories);
  donut('report-status','reports','status',statuses);
  const categoryData=groups(current,'category',category.metric);
  subtitle('category-avg',names(category.metric)+' em cada categoria selecionada');
  const refs=(dim,key)=>new Map(groups(previous,dim,key).map(g=>[g.name,g.value]));
  grouped('category-avg',categoryData,category.metric,'ranking',label,g=>pickGroup(g,'category','Métrica por categoria'),{reference:refs('category',category.metric)});
  action('records:category-avg',()=>openContext(current,'Valor por categoria',category.metric));

  function drawRank(id,dim,key,data){
    const title=$(id+'-panel').querySelector('h2').textContent, set=groups(data,dim,key).slice(0,8);
    grouped(id,set,key,'ranking',label,g=>pickGroup(g,dim,title),{reference:refs(dim,key)});
    action('records:'+id,()=>openContext(set.flatMap(g=>g.rows),title,key,id==='km-trend'?'km':'report'));
  }
  $('report-avg-grain').disabled=cost.dimension!=='date';
  subtitle('report-avg','Solicitado ÷ relatórios distintos · '+(cost.dimension==='date'?grains[cost.grain]:dimensions[cost.dimension]));
  if(cost.dimension==='date')drawTrend('report-avg',current,'reportAvg',cost.grain,'none','line');
  else drawRank('report-avg',cost.dimension,'reportAvg',current);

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

  const recent=groups(current,'report','total').sort((a,b)=>b.rows[0].date.localeCompare(a.rows[0].date)||b.name-a.name).slice(0,8);
  $('recent').innerHTML='<div class="table-wrap"><table class="data-table recent-table"><thead><tr><th>Relatório</th><th>Cliente / empresa</th><th>Técnico</th><th>Status</th><th><span class="visually-hidden">Ver relatório</span></th></tr></thead><tbody>'+
    recent.map((g,i)=>{const r=g.rows[0];return '<tr><td><b>'+reportNo(g.name)+'</b></td><td>'+esc(r.client||r.company)+'</td><td>'+esc(r.tech)+'</td><td><span class="report-status status-'+statuses.indexOf(r.status)+'">'+esc(r.status)+'</span></td><td>'+
      '<button class="icon-button" data-action="recent-pick" data-index="'+i+'" title="Visualizar '+reportNo(g.name)+'" aria-label="Visualizar '+reportNo(g.name)+'">'+icon('eye')+'</button></td></tr>'}).join('')+'</tbody></table></div>'+
    (recent.length?'':'<div class="chart-empty">Nenhum relatório nesta seleção.</div>');
  action('recent-pick',el=>{const g=recent[+el.dataset.index];openContext(g.rows,'Relatório '+reportNo(g.name),'total','id')});
  action('recent-records',()=>openContext(current,'Relatórios recentes · Listagem da seleção','reports','report'));
}
function mountPage(page){
  const content=$('content');
  content.before($('spotlight'));
  content.querySelectorAll('select').forEach(x=>x.tomselect?.destroy());
  dispose(content);state.expanded.clear();
  if(page==='overview'){
    content.innerHTML=overviewMarkup();configureOverview();
  }else if(page==='expenses'){
    content.innerHTML=panel('expense-summary','Despesas da seleção','Indicadores consolidados','<div id="expense-mini" class="mini-grid"></div>',btn('all-records','list','Ver despesas',true))+
      '<div class="grid">'+graph('expense-tree','Composição de despesas','Área proporcional ao valor')+graph('payers','Quem pagou','Despesa por responsável')+'</div>'+
      '<div class="grid">'+graph('expense-stack','Empresa e área de gasto','Distribuição por centro de operação')+graph('expense-hist','Faixas de valor','Quantidade de despesas por faixa')+'</div>'+
      '<div class="grid">'+graph('expense-heat','Calendário de despesas','Valor por semana e dia da semana','big')+panel('outliers-panel','Despesas atípicas','Faixa superior (percentil 95 da seleção)','<div id="outliers"></div>')+'</div>';
  }else if(page==='clients'){
    content.innerHTML='<div class="grid">'+graph('client-bars','Concentração de custos','Clientes por despesas totais')+graph('composition','Composição de despesas','Participação por categoria')+'</div>'+
      '<div class="grid">'+graph('client-trend','Evolução financeira','Despesas no tempo')+graph('client-cost','Custo por viagem','Clientes por média de viagem')+'</div>'+
      '<div class="grid">'+panel('client-rank-panel','Clientes visitados','Ranking por visitas','<div id="client-rank"></div>')+
      panel('tech-rank-panel','Técnicos em campo','Ranking por visitas','<div id="tech-rank"></div>')+'</div>'+territory();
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
  animate(content.querySelectorAll('.panel'),{duration:.35,stagger:prefs.stagger/1000});
}
function numericMinis(keys){
  return keys.map(k=>'<div class="mini"><span>'+esc(names(k))+'</span><strong>'+format(k,value(current,k))+'</strong></div>').join('');
}
function renderPage(force=false){
  clearActions();
  if($('content').dataset.page!==state.page||force)mountPage(state.page);
  placeSpot();
  if(state.page==='overview'){
    renderOverview();refreshMap();return;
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
    surfaceContrast:['Contraste das superfícies',0,1,.05],sidebarTint:['Tom petróleo da navegação',0,1,.05],
  };
  const tabRanges={tabActiveSize:['Tamanho da aba ativa',28,34,1],tabInactiveSize:['Tamanho das abas inativas',12,16,1],
    tabCurve:['Raio das curvas côncavas',10,28,1],tabSpeed:['Velocidade da transição',350,750,10]};
  const sidebarRanges={sidebarBlueIntensity:['Intensidade do azul',0,1,.01],sidebarBrightness:['Luminosidade da superfície',0,1,.01],
    sidebarGradientIntensity:['Intensidade do gradiente',0,1,.01],sidebarGradientDirection:['Direção do gradiente',0,360,1],sidebarTransparency:['Transparência',0,.45,.01],
    sidebarGlow:['Brilho',0,1,.01],sidebarReflections:['Reflexos',0,1,.01],sidebarBlur:['Desfoque',0,24,1],sidebarShadow:['Sombras',0,1,.01],
    sidebarRadius:['Arredondamento',4,24,1],sidebarHighlight:['Intensidade do highlight',0,1,.01],sidebarHighlightExtent:['Extensão do highlight',.4,1,.01],
    sidebarHighlightDirection:['Direção do highlight',0,360,1],sidebarHighlightBlur:['Difusão da iluminação',0,48,1],sidebarMarkerSize:['Tamanho do marcador',4,12,1],
    sidebarMarkerDistance:['Distância do marcador',3,18,1],sidebarSpeed:['Velocidade da transição',180,800,10]};
  const sidebarSweepRanges={
    sidebarSweepLightExtent:['Alcance do azul escuro · claro',0,.8,.01],sidebarSweepLightIntensity:['Intensidade · claro',0,1,.01],
    sidebarSweepLightSoftness:['Suavidade da transição · claro',0,.8,.01],sidebarSweepLightDirection:['Direção · claro',0,360,1],
    sidebarSweepDarkExtent:['Alcance do azul escuro · escuro',0,.8,.01],sidebarSweepDarkIntensity:['Intensidade · escuro',0,1,.01],
    sidebarSweepDarkSoftness:['Suavidade da transição · escuro',0,.8,.01],sidebarSweepDarkDirection:['Direção · escuro',0,360,1]};
  const sidebarSweepSliders=keys=>Object.entries(sidebarSweepRanges).filter(([key])=>keys.includes(key)).map(([key,[label,min,max,step]])=>'<label class="studio-slider"><span>'+label+' · <output id="design-value-'+key+'">'+prefs[key]+'</output></span><input id="design-'+key+'" type="range" value="'+prefs[key]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('');
  const identityLabels={gradient:'Gradiente',glow:'Iluminação',shadow:'Profundidade',border:'Contraste das bordas',
    radius:'Arredondamento da identidade',glass:'Transparência',cobalt:'Azul cobalto'};
  const sidebarPreview=theme=>'<div class="sidebar-preview" data-theme="'+theme+'" aria-label="Prévia da navbar no tema '+(theme==='dark'?'escuro':'claro')+'"><div class="sidebar-preview-brand"><i></i><span><b>CONTROLSUL</b><small>ANALYTICS LAB</small></span></div><div class="sidebar-preview-label">ESPAÇO DE ANÁLISE</div><div class="sidebar-preview-item">▦ <span>Visão geral</span></div><div class="sidebar-preview-item selected">◫ <span>Despesas</span><i></i></div><div class="sidebar-preview-item">⌖ <span>Clientes</span></div><div class="sidebar-preview-item">↗ <span>Técnicos e viagens</span></div><div class="sidebar-preview-foot">← Voltar ao ERP</div></div>';
  $('design').innerHTML='<div class="panel-head"><div><h2>Design Playground</h2><p>Acabamento e movimento</p></div>'+btn('close:design','x','Fechar')+'</div>'+
    '<div class="analysis-bar">'+btn('chart-studio','swatch-book','Chart Studio',true)+'</div>'+
    '<section class="identity-controls"><h3>Identidade visual</h3><div class="design-grid">'+
    field('Identidade','identity-name',identityOptions,identity.name)+
    field('Tema','design-theme',identity.name==='graphite'?{light:'Petroleum Light',dark:'Graphite Dark'}:{light:'Claro',dark:'Escuro'},prefs.theme)+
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
    field('Paleta','design-palette',{mixed:'Equilibrada',blue:'Corporativa',warm:'Territorial'},prefs.palette)+
    Object.entries(ranges).filter(([k])=>k!=='radius'||identity.name==='original').map(([k,[t,min,max,step]])=>'<label><span>'+t+' · <output id="design-value-'+k+'">'+prefs[k]+'</output></span><input id="design-'+k+'" type="range" value="'+prefs[k]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+'</div>'+
     '<section class="shell-controls identity-controls"><h3>Estrutura da aplicação</h3><div class="design-grid">'+
    field('Estrutura','design-frame',{original:'Original',petroleum:'Petroleum Shell'},prefs.frame)+
    Object.entries(shellRanges).map(([k,[t,min,max,step]])=>'<label><span>'+t+' · <output id="design-value-'+k+'">'+prefs[k]+'</output></span><input id="design-'+k+'" type="range" value="'+prefs[k]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+
     '</div></section><section class="shell-controls identity-controls"><h3>Petroleum Connected Tabs</h3><p class="meta">Navegação conectada experimental; a estrutura lateral original pode ser restaurada.</p><div class="design-grid">'+
     field('Navegação','design-navigation',{connected:'Abas conectadas',classic:'Menu lateral original'},prefs.navigation)+
     Object.entries(tabRanges).map(([k,[t,min,max,step]])=>'<label><span>'+t+' · <output id="design-value-'+k+'">'+prefs[k]+'</output></span><input id="design-'+k+'" type="range" value="'+prefs[k]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+
     '</div></section><section class="identity-controls sidebar-studio"><h3>Navbar lateral</h3><p class="meta">Paletas e materiais combináveis; as amostras acompanham os dois temas.</p><div class="sidebar-preview-grid">'+sidebarPreview('light')+sidebarPreview('dark')+'</div><div class="design-grid">'+
     field('Paleta','design-sidebarPalette',{corporateSapphire:'Corporate Sapphire',petroleumObsidian:'Petroleum Obsidian',deepAtlantic:'Deep Atlantic'},prefs.sidebarPalette)+
     field('Acabamento','design-sidebarFinish',{original:'Original',deepGradient:'Deep Gradient',frostedGlass:'Frosted Glass',liquidGlass:'Liquid Glass',sapphireSweep:'Sapphire Sweep'},prefs.sidebarFinish)+
     '<label class="sidebar-color-control"><span>Cor principal personalizada</span><input id="design-sidebarCustomColor" type="color" value="'+prefs.sidebarCustomColor+'"></label>'+
     '<label class="sidebar-color-control"><span>Cor do marcador</span><input id="design-sidebarMarkerColor" type="color" value="'+prefs.sidebarMarkerColor+'"></label><div class="sidebar-sweep-controls"><h4>Sapphire Sweep · claro</h4><label class="sidebar-color-control"><span>Início · esquerda</span><input id="design-sidebarSweepLightStart" type="color" value="'+prefs.sidebarSweepLightStart+'"></label><label class="sidebar-color-control"><span>Final · interior</span><input id="design-sidebarSweepLightEnd" type="color" value="'+prefs.sidebarSweepLightEnd+'"></label>'+sidebarSweepSliders(['sidebarSweepLightExtent','sidebarSweepLightIntensity','sidebarSweepLightSoftness','sidebarSweepLightDirection'])+'<h4>Sapphire Sweep · escuro</h4><label class="sidebar-color-control"><span>Início · esquerda</span><input id="design-sidebarSweepDarkStart" type="color" value="'+prefs.sidebarSweepDarkStart+'"></label><label class="sidebar-color-control"><span>Final · interior</span><input id="design-sidebarSweepDarkEnd" type="color" value="'+prefs.sidebarSweepDarkEnd+'"></label>'+sidebarSweepSliders(['sidebarSweepDarkExtent','sidebarSweepDarkIntensity','sidebarSweepDarkSoftness','sidebarSweepDarkDirection'])+'</div>'+Object.entries(sidebarRanges).map(([k,[t,min,max,step]])=>'<label class="studio-slider"><span>'+t+' · <output id="design-value-'+k+'">'+prefs[k]+'</output></span><input id="design-'+k+'" type="range" value="'+prefs[k]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+
     '<label class="studio-check"><input id="design-sidebarMarker" type="checkbox" '+(prefs.sidebarMarker?'checked':'')+'> Exibir marcador</label></div></section>'+
    '<h3 class="mt-3 fs-6">Motion Lab</h3><div class="analysis-bar">'+[
      ['entrance','play','Entrada'],['kpi','activity','KPIs'],['spot','scan','Spotlight'],['map','map-pin','Mapa'],
      ['refresh','rotate-cw','Atualização'],['slow','hourglass','Carregamento lento'],['empty','inbox','Estado vazio'],['default','undo-2','Restaurar padrão'],
    ].map(([k,i,l])=>btn('motion:'+k,i,l,true)).join('')+'</div>';
  const keys=['theme','surface','shadow','palette','hero','frame','navigation','sidebarPalette','sidebarFinish'].filter(k=>$('design-'+k));
  controls(Object.fromEntries(keys.map(k=>['design-'+k,k])),(k,v)=>{prefs[k]=k==='shadow'?Number(v):v;applyPrefs();if(k==='navigation'){renderConnectedNavigation(true);positionSidebarSelection(false)}if(['theme','surface','shadow','palette','hero'].includes(k))update()});
  for(const k of Object.keys(ranges))$('design-'+k)?.addEventListener('input',e=>{prefs[k]=Number(e.target.value);$('design-value-'+k).value=e.target.value;applyPrefs();update()});
  for(const k of [...Object.keys(shellRanges),...Object.keys(tabRanges),...Object.keys(sidebarRanges),...Object.keys(sidebarSweepRanges)])$('design-'+k)?.addEventListener('input',e=>{prefs[k]=Number(e.target.value);$('design-value-'+k).value=e.target.value;applyPrefs()});
  for(const key of ['sidebarCustomColor','sidebarMarkerColor','sidebarSweepLightStart','sidebarSweepLightEnd','sidebarSweepDarkStart','sidebarSweepDarkEnd'])$('design-'+key)?.addEventListener('input',e=>{prefs[key]=e.target.value.toUpperCase();applyPrefs()});
  $('design-sidebarMarker')?.addEventListener('change',e=>{prefs.sidebarMarker=e.target.checked;applyPrefs()});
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
      const shellPrefs=Object.fromEntries([...Object.keys(shellRanges),'frame','navigation',...Object.keys(tabRanges),...Object.keys(defaultPrefs).filter(key=>key.startsWith('sidebar'))].map(key=>[key,prefs[key]]));
      prefs={...presets[e.target.value],...(e.target.value==='Padrão 01'?{}:shellPrefs),theme:prefs.theme};applyPrefs();update();showDesign();
    }
  });
  if(!$('design').open)$('design').showModal();icons();
}
function navigate(page){
  if(!nav[page])return;
  if(page!=='overview'&&state.spot)closeSpot({immediate:true});
  state.page=page;
  $('main-scroll').scrollTo({top:0,behavior:motion()?'smooth':'instant'});
  const [title,,sub]=nav[page];$('title').textContent=title;$('crumb').textContent=title;$('subtitle').textContent=sub;
  renderConnectedNavigation(true);
  $('open-studio').hidden=page!=='overview';
  for(const n of $('navigation').querySelectorAll('button')){
    const here=n.dataset.action==='nav:'+page;n.classList.toggle('active',here);n.setAttribute('aria-current',here?'page':'false');
  }
  positionSidebarSelection();
  if(history.replaceState)history.replaceState(null,'','#'+page);
  update();
  if(motion()){
    const incoming=[$('connected-navigation')?.nextElementSibling,$('filters'),$('kpis'),$('spotlight'),$('content')].filter(Boolean);
    window.gsap?.killTweensOf(incoming);
    window.gsap?.fromTo(incoming,{opacity:.55,y:7},{opacity:1,y:0,duration:.24,ease:'power2.out',clearProps:'opacity,transform',overwrite:true});
    setTimeout(()=>window.dispatchEvent(new Event('resize')),Math.min(240,prefs.tabSpeed));
  }
}

function renderConnectedNavigation(animateChange=false){
  const root=$('connected-navigation');if(!root)return;
  if(!root.children.length){
    root.innerHTML=Object.entries(nav).map(([key,[name]],index)=>'<a id="view-'+key+'-tab" role="tab" class="connected-tab" href="#'+key+'" data-action="nav:'+key+'" data-edge="'+(index===0?'start':index===Object.keys(nav).length-1?'end':'middle')+'" aria-controls="content">'+esc(name)+'</a>').join('');
    root.addEventListener('keydown',event=>{
      const tabs=[...root.querySelectorAll('[role=tab]')],index=tabs.indexOf(document.activeElement);
      const next=event.key==='ArrowRight'?(index+1)%tabs.length:event.key==='ArrowLeft'?(index-1+tabs.length)%tabs.length:event.key==='Home'?0:event.key==='End'?tabs.length-1:-1;
      if(next<0)return;
      event.preventDefault();tabs[next].focus();tabs[next].click();
    });
  }
  const tabs=[...root.querySelectorAll('.connected-tab')];
  if(animateChange&&motion()&&window.Flip){
    Flip.killFlipsOf(tabs);window.gsap?.killTweensOf(tabs);
    const stateBefore=Flip.getState(tabs);
    tabs.forEach((tab,index)=>{
      const key=tab.dataset.action.slice(4),active=state.page===key;
      tab.setAttribute('aria-selected',String(active));tab.setAttribute('aria-current',active?'page':'false');
      tab.classList.toggle('active',active);
    });
    Flip.from(stateBefore,{targets:tabs,duration:prefs.tabSpeed/1000,ease:'power2.inOut',fade:false,stagger:0,overwrite:true});
  }else tabs.forEach(tab=>{
    const active=state.page===tab.dataset.action.slice(4);
    tab.setAttribute('aria-selected',String(active));tab.setAttribute('aria-current',active?'page':'false');
    tab.classList.toggle('active',active);
  });
  root.classList.toggle('is-classic',prefs.navigation==='classic');
  const selected=root.querySelector('[aria-selected=true]');
  if(selected){
    $('content').setAttribute('role','tabpanel');$('content').setAttribute('aria-labelledby',selected.id);
    selected.scrollIntoView({block:'nearest',inline:'nearest',behavior:motion()?'smooth':'instant'});
  }
  icons();
}
function positionSidebarSelection(animateMove=true){
  const root=$('navigation'), marker=$('sidebar-selection'), active=root?.querySelector('.nav-btn.active');
  if(!root||!marker||!active)return;
  const navRect=root.getBoundingClientRect(),itemRect=active.getBoundingClientRect();
  if(!itemRect.width||!itemRect.height)return;
  const target={x:itemRect.left-navRect.left,y:itemRect.top-navRect.top,width:itemRect.width,height:itemRect.height,opacity:1};
  if(animateMove&&motion()&&window.gsap)gsap.to(marker,{...target,duration:prefs.sidebarSpeed/1000,ease:'power3.inOut',overwrite:'auto'});
  else Object.assign(marker.style,{transform:`translate(${target.x}px,${target.y}px)`,width:target.width+'px',height:target.height+'px',opacity:'1'});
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
  const el=e.target.closest('[data-action]');if(!el)return;
  const cmd=el.dataset.action,[op,arg]=cmd.split(':');
  if(actions[cmd])return actions[cmd](el);
  if(op==='nav'){e.preventDefault();return navigate(arg)}
  if(op==='close')return $(arg).close();
  if(op==='kpi')return focusKpiChart(arg);
  if(op==='spot')return spotlight(arg,true);
  if(op==='explore')return spotlight(arg,true);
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
    if(arg==='entrance'){state.sim='';update({refresh:true});animate('.kpi',{stagger:prefs.stagger/1000});}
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
    case 'chart-studio': $('design').close();return studio.open();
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
    case 'new-draft': return openDraft();
    case 'all-records': return openRecords(current,'Despesas da seleção');
    case 'trip-records': return openRecords(current,'Viagens','trips','trip');
    case 'recent-records': return openRecords(current,'Relatórios da seleção','reports','report');
    case 'local-clear': state.explorer.filters={};analysisSetup();drawAnalysis();icons();return;
    case 'analysis-save': {
      const name=$('analysis-name').value.trim();if(!name){$('analysis-name').focus();return}
      const saved=local.get('analyses',[]).filter(x=>x.name!==name);
      local.set('analyses',[...saved,{name,config:{...state.explorer}}].slice(-30));analysisSetup();icons();
      $('status').textContent='Análise salva: '+name;return;
    }
  }
});

$('navigation').innerHTML=Object.entries(nav).map(([k,[n,i]])=>'<button class="nav-btn" data-action="nav:'+k+'">'+icon(i)+esc(n)+'</button>').join('')+'<span id="sidebar-selection" class="sidebar-selection" aria-hidden="true"></span>';
window.addEventListener('resize',()=>positionSidebarSelection(false),{passive:true});
renderConnectedNavigation();
$('theme').addEventListener('click',()=>{prefs.theme=prefs.theme==='dark'?'light':'dark';applyPrefs();update()});
$('playground').addEventListener('click',showDesign);$('more').addEventListener('click',showFilterDialog);
$('open-studio').addEventListener('click',()=>studio.open());
$('quick').addEventListener('change',e=>{choosePeriod(e.target.value);update()});
$('compare').addEventListener('change',e=>{state.compare=e.target.value;update()});
$('apply-period').addEventListener('click',()=>{
  const a=$('from').value,b=$('to').value;
  if(!a||!b||a>b||a<START||b>END){$('status').textContent='Intervalo inválido.';$('to').focus();return}
  state.start=a;state.end=b;state.range=null;update();
});
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>update());
async function init(){
  try{
    gsap.registerPlugin(Flip);
    const r=await fetch(geoAsset('catalog.json'));if(!r.ok)throw new Error('catálogo');
    geo=await r.json();({rows,labels}=generate(geo));rows.push(...local.get(draftKey,[]));
    for(const g of geo)cityByState[g[0]]=g[5];
    datasetFilters=Object.fromEntries(Object.keys(dimensions).filter(k=>k!=='date').map(k=>[k,[...new Set(rows.map(r=>r[k]))].sort((a,b)=>label(a).localeCompare(label(b)))]));
    $('base-filters').innerHTML=baseDimensions.map(filterField).join('');
    baseDimensions.forEach(mountFilter);
    dates=Object.fromEntries(['from','to'].map((k,i)=>[k,flatpickr('#'+k,{dateFormat:'Y-m-d',minDate:START,maxDate:END,defaultDate:i?state.end:state.start,locale:'pt',disableMobile:true,appendTo:document.body})]));
    $('dataset').textContent='Histórico simulado · '+niceDate(START)+' a '+niceDate(END);
    navigate(location.hash.slice(1) in nav?location.hash.slice(1):'overview');icons();
  }catch(error){
    console.error('Analytics Lab:',error);
    $('error').hidden=false;$('error').textContent='Não foi possível carregar o laboratório. Atualize a página para tentar novamente.';
    $('kpis').replaceChildren();$('content').replaceChildren();
  }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
