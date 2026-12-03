import {START,END,days,iso,generate,dimensions,metrics,format,number,filtered,comparison,value,groups,alignedTrend,periodOf} from './data.mjs';
import {chart,dispose,spark,trend,grouped,scatter,histogram,mapChart,allowedCharts,setChartDesign,motion,colors} from './charts.mjs';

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
const defaultPrefs={theme:'light',density:18,radius:8,shadow:1,surface:'clean',palette:'mixed',hero:'gradient',duration:740,motion:1,stagger:28};
const presets={
  Corporate:{...defaultPrefs,density:13,radius:5,shadow:0,hero:'ink',palette:'blue',duration:600,stagger:15},
  'Modern SaaS':{...defaultPrefs,density:21,shadow:2,palette:'mixed',duration:800,stagger:34},
  'Lightdash Inspired':{...defaultPrefs,density:15,radius:7,surface:'tonal',hero:'soft-hero',palette:'warm',duration:680,stagger:20},
};
let prefs={...defaultPrefs,...local.get('design',{})};
const state={
  page:'overview',start:iso(days(END)-89),end:END,compare:'prev',filters:{},cross:{},range:null,
  extra:new Set(),metric:'total',grain:'week',chartStyle:'area',spot:null,spotDimension:'date',sim:'',expanded:new Set(),
  geo:{state:'',city:'',metric:'total',mode:'fill',rank:'client'}, explorer:{metric:'total',dimension:'category',secondary:'',grain:'month',kind:'bar',compare:'global'},
};
const baseDimensions=['client','tech','status'], extras=Object.keys(dimensions).filter(k=>!['date',...baseDimensions].includes(k));
const names=key=>metrics[key].label;
const metricOpts=Object.fromEntries(Object.entries(metrics).map(([k,m])=>[k,m.label]));
const grains={day:'Dia',week:'Semana',month:'Mês'};
const chartNames={bar:'Barras',line:'Linha',area:'Área',donut:'Donut',treemap:'Treemap',ranking:'Ranking',heatmap:'Heatmap',table:'Tabela',scatter:'Dispersão'};
const kpiKeys=['total','average','reports','km'], kpiIcons=['wallet','receipt-text','files','route'];
let geo=[], rows=[], labels={}, current=[], previous=[], previousDates=null, cityByState={}, datasetFilters={};
let filterWidgets=new Map(), calculation=0, mapJob=0, schedule, dates={};
const geoAsset=name=>new URL('geo/'+name,import.meta.url);
const label=x=>labels[x]||x;
const niceDate=d=>d.split('-').reverse().join('/');
const rangeText=(a,b)=>niceDate(a)+' até '+niceDate(b);
const animate=(target,vars)=>motion()&&window.gsap?.fromTo(target,{opacity:0,y:8*prefs.motion},{opacity:1,y:0,duration:.25,ease:'power2.out',...vars,clearProps:'opacity,transform'});
function applyPrefs(){
  document.documentElement.dataset.theme=prefs.theme;
  document.documentElement.dataset.bsTheme=prefs.theme;
  const style=document.documentElement.style;
  style.setProperty('--space',prefs.density+'px');
  style.setProperty('--radius',prefs.radius+'px');
  style.setProperty('--shadow',prefs.shadow===0?'none':prefs.shadow===2?'0 6px 19px #15233b1a':'0 2px 4px #192b4210');
  document.documentElement.classList.toggle('tonal',prefs.surface==='tonal');
  $('theme').innerHTML=icon(prefs.theme==='dark'?'sun':'moon');
  local.set('design',prefs);setChartDesign(prefs);icons();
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
  return new TomSelect(el,{create:false,maxOptions:250,hideSelected:true,...opts});
}
function filterField(key){
  return '<label class="filter-field"><span>'+dimensions[key]+'</span><select id="filter-'+key+'" multiple aria-label="'+dimensions[key]+'"></select></label>';
}
function mountFilter(key){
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
  for(const k of extras){filterWidgets.get(k)?.destroy();filterWidgets.delete(k)}
  $('extra-filters').innerHTML=[...state.extra].map(filterField).join('');
  for(const k of state.extra)mountFilter(k);
}
function showFilterDialog(){
  $('filter-dialog').innerHTML='<div class="panel-head"><h2>Adicionar filtro global</h2>'+btn('close:filter-dialog','x','Fechar')+'</div><div class="design-grid">'+extras.map(k=>btn('filter:'+k,state.extra.has(k)?'minus':'plus',dimensions[k],true)).join('')+'</div>';
  $('filter-dialog').showModal();icons();
}
function reset(){
  state.filters={};state.cross={};state.range=null;state.sim='';
  state.extra.clear();mountExtras();
  const q=$('quick');q.value='90';choosePeriod('90');
  for(const ts of filterWidgets.values())ts.clear(true);
  refreshCities();update();
}
const crossRange=()=>state.range?state.range.slice(0,2):[state.start,state.end];
function chips(){
  const all=[];
  for(const [k,values] of Object.entries(state.filters)) for(const v of values)all.push(['global',k,v,dimensions[k]+': '+label(v)]);
  for(const [k,x] of Object.entries(state.cross)) all.push(['cross',k,x.value,x.source+' · '+label(x.value)]);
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
  const scope={...state.filters};let conflict=false;
  for(const [k,x] of Object.entries(state.cross)){
    if(scope[k]?.length&&!scope[k].includes(x.value)){conflict=true;break}
    scope[k]=[x.value];
  }
  previousDates=comparison(start,end,state.compare);
  current=conflict||state.sim==='empty'?[]:filtered(rows,scope,start,end);
  previous=conflict||state.sim==='empty'||!previousDates?[]:filtered(rows,scope,...previousDates);
}
function update({refresh=false}={}){
  if(!rows.length)return;
  clearTimeout(schedule);const job=++calculation;
  $('content').classList.add('busy');$('content').setAttribute('aria-busy','true');
  schedule=setTimeout(()=>{
    if(job!==calculation)return;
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
  if(!$('kpi-total')){
    $('kpis').innerHTML=kpiKeys.map((k,i)=>'<button id="kpi-'+k+'" class="kpi" data-action="spot:'+k+'" aria-controls="spotlight" aria-pressed="false" title="'+esc(metrics[k].description)+'"><span class="kpi-top"><span>'+icon(kpiIcons[i])+esc(names(k))+'</span>'+icon('arrow-up-right')+'</span><strong class="kpi-val" id="value-'+k+'"></strong><small class="kpi-note" id="note-'+k+'"></small><div class="spark" id="spark-'+k+'" aria-hidden="true"></div></button>').join('');
    animate('.kpi',{stagger:prefs.stagger/1000});
  }
  kpiKeys.forEach((key,i)=>{
    const node=$('kpi-'+key), val=value(current,key), prev=value(previous,key);
    node.className='kpi'+(i===0?' hero '+prefs.hero:'');node.setAttribute('aria-pressed',String(state.spot===key));
    const delta=previous.length&&prev!==null&&prev!==0&&val!==null?(val-prev)/Math.abs(prev):null;
    const note=$('note-'+key);
    note.textContent=delta!==null?(delta>=0?'+':'−')+number.format(Math.abs(delta*100))+'% vs. comparação':previousDates?'Sem referência comparável':'Período selecionado';
    note.classList.toggle('flat',delta===null);
    if(replay)$('value-'+key).dataset.value=0;
    metricCount($('value-'+key),key,val);spark('spark-'+key,groups(current,'date',key,'week'),i===0&&prefs.hero!=='soft-hero');
  });
}
function renderSpot(){
  const root=$('spotlight');
  if(!state.spot){dispose(root);root.replaceChildren();root.hidden=true;return}
  const k=state.spot, newSpot=root.dataset.metric!==k||root.hidden;
  if(newSpot){
    dispose(root);root.dataset.metric=k;root.hidden=false;
    root.innerHTML=panel('spot-card',names(k),esc(metrics[k].description),
      '<div class="mini-grid" id="spot-minis"></div>'+chartNode('spot-chart')+'<div class="analysis-bar" id="spot-tree"></div>',
      field('Agrupar','spot-dim',{date:'Tempo',category:'Categoria',client:'Cliente',tech:'Técnico',state:'Estado'},state.spotDimension)+btn('spot-records','list','Consultar registros',true)+btn('spot-close','x','Fechar destaque'));
    controls({'spot-dim':'spotDimension'},(key,val)=>{state[key]=val;renderSpot();icons()});
    animate('#spot-card',{duration:.43});
  }
  $('spot-minis').innerHTML=[['Atual',format(k,value(current,k))],['Comparação',previous.length?format(k,value(previous,k)):'—'],['Despesas na seleção',number.format(current.length)]].map(([a,b])=>'<div class="mini"><span>'+a+'</span><strong>'+b+'</strong></div>').join('');
  if(newSpot)animate('#spot-minis .mini',{stagger:prefs.stagger/1000});
  if(state.spotDimension==='date') trend('spot-chart',alignedTrend(current,previous,k,state.grain,...crossRange(),previousDates),k,{onPick:g=>chooseRange([g],'Métrica')});
  else grouped('spot-chart',groups(current,state.spotDimension,k).slice(0,9),k,'ranking',label,g=>pickGroup(g,state.spotDimension,'Métrica'));
  $('spot-tree').innerHTML=k==='total'?groups(current,'category','total').map(g=>'<button class="chip" data-action="tree" data-value="'+esc(g.name)+'">'+esc(g.name)+' · '+format(k,g.value,true)+'</button>').join(''):'';
}

const geoMetrics=['total','tripAvg','visits','clients','techs','km','hotel','food'];
const choices=(keys)=>Object.fromEntries(keys.map(k=>[k,names(k)]));
const metricSelector=(id,keys,selected)=>select(id,choices(keys),selected);
function territory(){
  return '<section class="panel" id="territory"><header class="panel-head"><div><h2>Despesas por território</h2><p>Brasil · IBGE</p></div>'+btn('geo-records','list','Consultar registros')+'</header>'+
    '<div class="map-controls" id="map-controls"></div><div class="map-body"><div><div class="geo-path" id="geo-path"></div>'+chartNode('geo-chart','map-canvas')+
    '<div class="geo-legend"><span>Sem dados</span><span>Inclui valor zero</span></div></div><aside class="map-aside" id="geo-aside"></aside></div></section>';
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
    refreshMap();
  });
}
const mapPromise=new Map();
function getMesh(s){
  const name=s||'br';
  if(!mapPromise.has(name))mapPromise.set(name,fetch(geoAsset(name+'.json')).then(r=>{
    if(!r.ok)throw new Error('Malha indisponível');
    return r.json();
  }).then(doc=>{echarts.registerMap('ibge-'+name,doc);return doc}).catch(e=>{mapPromise.delete(name);throw e}));
  return mapPromise.get(name);
}
function geoScope(){
  const {state:s,city}=state.geo;
  return current.filter(r=>(!s||r.state===s)&&(!city||r.city===city));
}
function ranking(g,k,cmd){
  if(!g.length)return '<p class="meta">Nenhum registro nesta seleção.</p>';
  const highest=Math.max(1,...g.map(x=>x.value));
  return '<ol class="rank">'+g.map((p,i)=>'<li><button data-action="'+cmd+'" data-index="'+i+'"><small>'+String(i+1).padStart(2,'0')+'</small><strong>'+esc(label(p.name))+'</strong><span>'+esc(format(k,p.value))+'</span><span class="track" style="width:'+Math.max(0,Math.min(70,70*p.value/highest))+'%"></span></button></li>').join('')+'</ol>';
}
function geoPick(code){
  if(!state.geo.state){state.geo.state=code;state.geo.city=''}
  else state.geo.city=state.geo.city===code?'':code;
  geoControls();refreshMap(true);
}
async function refreshMap(animateMap=false){
  const node=$('geo-chart');if(!node)return;
  const job=++mapJob;const {state:s,city,metric,mode,rank}=state.geo;
  const geoRows=geoScope();
  $('geo-path').innerHTML='<button data-action="geo-reset">Brasil</button>'+(s?icon('chevron-right')+'<button data-action="geo-clear-city">'+esc(label(s))+'</button>':'')+(city?icon('chevron-right')+esc(label(city)):'');
  const rankDimension=city?rank:s?'city':'state';
  const rankMetric=city?'visits':metric;
  const ranked=groups(geoRows,rankDimension,rankMetric).slice(0,6);
  $('geo-aside').innerHTML='<h3>'+esc(city?label(city):s?label(s):'Brasil')+'</h3>'+
    '<div class="mini-grid">'+['visits','clients','techs','total','tripAvg','km'].map(k=>'<div class="mini"><span>'+esc(names(k))+'</span><strong>'+esc(format(k,value(geoRows,k)))+'</strong></div>').join('')+'</div>'+
    '<div class="analysis-bar">'+(city?field('Ranking','geo-rank',{client:'Clientes visitados',tech:'Técnicos com mais visitas'},rank):'<h3>Principais '+(s?'municípios':'estados')+'</h3>')+'</div>'+
    ranking(ranked,rankMetric,'geo-rank-pick')+(s?'<div class="analysis-bar">'+btn('geo-apply','filter','Aplicar ao dashboard',true)+'</div>':'');
  controls({'geo-rank':'rank'},(k,v)=>{state.geo[k]=v;refreshMap()});
  action('geo-rank-pick',e=>{
    const g=ranked[+e.dataset.index];if(!g)return;
    if(!city)geoPick(g.name);else openRecords(g.rows,'Visitas · '+label(g.name),'visits','visit');
  });
  if(!mapPromise.has(s||'br')){dispose(node);node.innerHTML='<div class="skeleton skeleton-main" role="status" aria-label="Carregando malha"></div>'}
  try{
    await getMesh(s);
    if(job!==mapJob||$('geo-chart')!==node)return;
    const group=new Map(groups(current,s?'city':'state',metric).map(x=>[x.name,x.value]));
    const items=s?(cityByState[s]||[]):geo.map(([code,,name,lon,lat])=>[code,name,lon,lat]);
    mapChart('geo-chart','ibge-'+(s||'br'),items.map(([code,n,lon,lat])=>({code,label:n,lon,lat,value:group.get(code)??null})),city,mode,metric,geoPick);
    if(animateMap)animate(node,{duration:.65});
  }catch(error){
    if(job===mapJob&&$('geo-chart')===node){
      console.error('Malha territorial:',error);
      dispose(node);node.innerHTML='<div class="chart-empty"><div>Malha indisponível.<br>'+btn('geo-retry','refresh-cw','Tentar novamente',true)+'</div></div>';
    }
  }
  icons();
}

const rowColumns={id:'Despesa',report:'Relatório',trip:'Viagem',visit:'Visita',date:'Data',client:'Cliente',tech:'Técnico',category:'Categoria',city:'Município',status:'Status',payer:'Pagamento',km:'KM',cents:'Valor'};
const sortRows=(r,k,dir)=>[...r].sort((a,b)=>(typeof a[k]==='number'?a[k]-b[k]:String(a[k]).localeCompare(b[k]))*dir);
let recordState=null;
function openRecords(data,title,metric='total',kind='id'){
  if(metric==='hotel'||metric==='food')data=data.filter(r=>r.category===(metric==='hotel'?'Hospedagem':'Alimentação'));
  recordState={data,title,metric,kind,search:'',page:0,sort:'date',dir:-1};
  const dialog=$('records');renderRecords(true);
  if(!dialog.open)dialog.showModal();
}
function renderRecords(initial=false){
  const a=recordState;
  if(initial){
    $('records').innerHTML='<div class="panel-head"><div><h2>'+esc(a.title)+'</h2><p>'+esc(names(a.metric))+': <strong id="record-total"></strong></p></div>'+btn('close:records','x','Fechar')+'</div>'+
      '<div class="analysis-bar"><label class="filter-field"><span>Buscar registros</span><input id="record-search" type="search" placeholder="Cliente, técnico, cidade ou ID"></label>'+
      field('Detalhamento','record-kind',{id:'Despesas',report:'Relatórios',trip:'Viagens',visit:'Visitas'},a.kind)+'</div><div id="record-table"></div>';
    $('record-search').addEventListener('input',e=>{a.search=e.target.value.toLocaleLowerCase('pt-BR');a.page=0;renderRecords()});
    $('record-kind').addEventListener('change',e=>{a.kind=e.target.value;a.page=0;renderRecords()});
  }
  const rows=a.search?a.data.filter(r=>[r.id,r.report,r.client,r.tech,label(r.city),r.category].some(v=>String(v).toLocaleLowerCase('pt-BR').includes(a.search))):a.data;
  const visible=a.kind==='id'?rows:groups(rows,a.kind,'total').map(g=>({...g.rows[0],cents:g.value,km:value(g.rows,'km'),detail:g.rows}));
  const sorted=sortRows(visible,a.sort,a.dir),max=Math.max(0,Math.ceil(sorted.length/20)-1);
  a.page=Math.min(a.page,max);
  const keys=[a.kind,'date','client','tech',...(a.kind==='id'?['category','payer']:['status']),'city','km','cents'];
  const cell=(r,k)=>k==='cents'?format('total',r.cents):k==='city'?label(r.city):k==='date'?niceDate(r.date):k==='km'?number.format(r.km):r[k];
  $('record-total').textContent=format(a.metric,value(rows,a.metric));
  $('record-table').innerHTML='<div class="table-wrap" tabindex="0"><table class="data-table"><thead><tr>'+keys.map(k=>'<th><button data-action="record-sort" data-key="'+k+'">'+rowColumns[k]+(a.sort===k?(a.dir===1?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+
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
  const scope={...state.filters};
  for(const [k,x] of Object.entries(state.cross)){
    scope[k]=scope[k]?.length&&!scope[k].includes(x.value)?['__empty__']:[x.value];
  }
  const prior=compareDates&&state.sim!=='empty'?filtered(filtered(rows,scope,...compareDates),a.filters||{}):[];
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

function mountPage(page){
  const content=$('content');
  content.querySelectorAll('select').forEach(x=>x.tomselect?.destroy());
  dispose(content);state.expanded.clear();
  if(page==='overview'){
    content.innerHTML='<div class="grid">'+panel('evolution-panel','Evolução financeira','Despesas no período selecionado',chartNode('evolution'),
      metricSelector('trend-metric',['total','average','count'],state.metric)+select('trend-grain',grains,state.grain)+
      select('trend-style',{area:'Área',line:'Linha',bar:'Barras'},state.chartStyle)+btn('records:evolution','list','Consultar registros')+btn('expand:evolution','maximize-2','Ampliar gráfico'))+
      graph('composition','Composição de despesas','Participação por categoria')+'</div>'+territory()+
      '<div class="grid">'+panel('client-rank-panel','Ranking de clientes','Despesas totais','<div id="client-rank"></div>')+
      panel('tech-rank-panel','Ranking de técnicos','Visitas realizadas','<div id="tech-rank"></div>')+'</div><div class="grid">'+
      recentPanel()+graph('payers','Quem pagou','Despesa por responsável')+'</div>';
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
  controls({'trend-metric':'metric','trend-grain':'grain','trend-style':'chartStyle'},(key,val)=>{state[key]=val;renderPage();renderSpot();icons()});
  animate(content.querySelectorAll('.panel'),{duration:.35,stagger:prefs.stagger/1000});
}
function recentPanel(){
  return panel('recent-panel','Relatórios recentes','Por data de lançamento','<div id="recent"></div>',btn('recent-records','list','Todos os relatórios',true));
}
function numericMinis(keys){
  return keys.map(k=>'<div class="mini"><span>'+esc(names(k))+'</span><strong>'+format(k,value(current,k))+'</strong></div>').join('');
}
function renderPage(force=false){
  clearActions();
  if($('content').dataset.page!==state.page||force)mountPage(state.page);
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
  if($('recent')){
    const g=groups(data,'report','total').sort((a,b)=>b.rows[0].date.localeCompare(a.rows[0].date)||b.name-a.name).slice(0,6);
    $('recent').innerHTML='<div class="table-wrap"><table class="data-table"><thead><tr><th>Relatório</th><th>Cliente</th><th>Situação</th><th>Despesa</th></tr></thead><tbody>'+
      g.map((x,i)=>'<tr><td><button class="link-button" data-action="recent-pick" data-index="'+i+'">RV-'+String(x.name).padStart(4,'0')+'</button></td><td>'+esc(x.rows[0].client)+'</td><td>'+esc(x.rows[0].status)+'</td><td>'+format('total',x.value)+'</td></tr>').join('')+'</tbody></table></div>'+
      (g.length?'':'<div class="chart-empty">Nenhum relatório nesta seleção.</div>');
    action('recent-pick',e=>{const x=g[+e.dataset.index];openRecords(x.rows,'Relatório RV-'+String(x.name).padStart(4,'0'))});
  }
  if($('geo-chart'))refreshMap();
  if($('analysis-chart'))drawAnalysis();
}

function showDesign(){
  const ranges={
    density:['Espaçamento',8,27,1],radius:['Arredondamento',0,8,1],duration:['Duração (ms)',200,1200,20],
    motion:['Intensidade',0,2,.25],stagger:['Stagger (ms)',0,80,1],
  };
  $('design').innerHTML='<div class="panel-head"><div><h2>Design Playground</h2><p>Acabamento e movimento</p></div>'+btn('close:design','x','Fechar')+'</div>'+
    '<div class="design-grid">'+field('Preset','design-preset',{'':'Personalizado',...Object.fromEntries(Object.keys(presets).map(k=>[k,k]))},'')+
    field('Tema','design-theme',{light:'Claro',dark:'Escuro'},prefs.theme)+field('Superfícies','design-surface',{clean:'Neutras',tonal:'Tonais'},prefs.surface)+
    field('Sombras','design-shadow',{0:'Nenhuma',1:'Suave',2:'Difusa'},prefs.shadow)+
    field('Paleta','design-palette',{mixed:'Equilibrada',blue:'Corporativa',warm:'Territorial'},prefs.palette)+
    field('KPI principal','design-hero',{gradient:'Gradiente',ink:'Sólido', 'soft-hero':'Tonal'},prefs.hero)+
    Object.entries(ranges).map(([k,[t,min,max,step]])=>'<label><span>'+t+' · <output id="design-value-'+k+'">'+prefs[k]+'</output></span><input id="design-'+k+'" type="range" value="'+prefs[k]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+'</div>'+
    '<h3 class="mt-3 fs-6">Motion Lab</h3><div class="analysis-bar">'+[
      ['entrance','play','Entrada'],['kpi','activity','KPIs'],['spot','scan','Spotlight'],['map','map-pin','Mapa'],
      ['refresh','rotate-cw','Atualização'],['slow','hourglass','Carregamento lento'],['empty','inbox','Estado vazio'],['default','undo-2','Restaurar padrão'],
    ].map(([k,i,l])=>btn('motion:'+k,i,l,true)).join('')+'</div>';
  const keys=['theme','surface','shadow','palette','hero'];
  controls(Object.fromEntries(keys.map(k=>['design-'+k,k])),(k,v)=>{prefs[k]=k==='shadow'?Number(v):v;applyPrefs();update()});
  for(const k of Object.keys(ranges))$('design-'+k).addEventListener('input',e=>{prefs[k]=Number(e.target.value);$('design-value-'+k).value=e.target.value;applyPrefs();update()});
  $('design-preset').addEventListener('change',e=>{if(presets[e.target.value]){prefs={...presets[e.target.value],theme:prefs.theme};applyPrefs();update();showDesign()}});
  if(!$('design').open)$('design').showModal();icons();
}
function navigate(page){
  if(!nav[page])return;
  state.page=page;
  const [title,,sub]=nav[page];$('title').textContent=title;$('crumb').textContent=title;$('subtitle').textContent=sub;
  for(const n of $('navigation').querySelectorAll('button')){
    const here=n.dataset.action==='nav:'+page;n.classList.toggle('active',here);n.setAttribute('aria-current',here?'page':'false');
  }
  if(history.replaceState)history.replaceState(null,'','#'+page);
  update();
}
function spotlight(key){
  const snapshot=motion()&&window.Flip?.getState('.kpi');
  state.spot=key;renderKpis();renderSpot();icons();
  if(snapshot)Flip.from(snapshot,{duration:.43,ease:'power2.inOut'});
  $('spotlight').scrollIntoView({behavior:motion()?'smooth':'instant',block:'nearest'});
}
function applyGeo(){
  const s=state.geo.state,city=state.geo.city;
  if(!s)return;
  state.extra.add('state');state.filters.state=[s];delete state.cross.state;delete state.cross.city;
  if(city){state.extra.add('city');state.filters.city=[city]}else delete state.filters.city;
  mountExtras();update();
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]');if(!el)return;
  const cmd=el.dataset.action,[op,arg]=cmd.split(':');
  if(actions[cmd])return actions[cmd](el);
  if(op==='nav')return navigate(arg);
  if(op==='close')return $(arg).close();
  if(op==='spot')return spotlight(arg);
  if(op==='expand'){
    const node=$(arg);if(!node)return;
    const flip=motion()&&window.Flip?.getState(node);
    node.classList.toggle('expanded');el.setAttribute('aria-pressed',String(node.classList.contains('expanded')));
    if(flip)Flip.from(flip,{duration:.45,ease:'power2.inOut',scale:true});
    return;
  }
  if(op==='filter'){
    const shouldAdd=!state.extra.has(arg);
    if(shouldAdd){state.extra.add(arg);if(arg==='city')state.extra.add('state')}
    else{state.extra.delete(arg);delete state.filters[arg];}
    mountExtras();$('filter-dialog').close();if(shouldAdd)filterWidgets.get(arg)?.focus();
    return update();
  }
  if(op==='chip'){
    const {kind,key,value}=el.dataset;
    if(kind==='cross')delete state.cross[key];
    else if(kind==='range')state.range=null;
    else{state.filters[key]=state.filters[key].filter(v=>v!==value);filterWidgets.get(key)?.setValue(state.filters[key],true);if(key==='state')refreshCities();}
    return update();
  }
  if(op==='motion'){
    if(arg==='default'){prefs={...defaultPrefs};state.sim='';applyPrefs();showDesign();update();return;}
    $('design').close();
    if(arg==='kpi')renderKpis(true);
    if(arg==='entrance'){state.sim='';update({refresh:true});animate('.kpi',{stagger:prefs.stagger/1000});}
    if(arg==='spot')spotlight(state.spot||'total');
    if(arg==='map'){if(!$('geo-chart'))navigate('overview');setTimeout(()=>{$('territory')?.scrollIntoView({behavior:motion()?'smooth':'instant'});refreshMap(true)},100)}
    if(arg==='refresh'||arg==='slow'||arg==='empty'){state.sim=arg==='refresh'?'':state.sim===arg?'':arg;update();}
    return;
  }
  switch(op){
    case 'reset': return reset();
    case 'tree': return pickGroup({name:el.dataset.value},'category','Métrica');
    case 'spot-records': return openRecords(current,names(state.spot),state.spot);
    case 'spot-close': state.spot=null;renderSpot();renderKpis();icons();return;
    case 'geo-reset': state.geo.state='';state.geo.city='';geoControls();return refreshMap(true);
    case 'geo-clear-city': state.geo.city='';geoControls();return refreshMap(true);
    case 'geo-apply': return applyGeo();
    case 'geo-records': return openRecords(geoScope(),'Território · '+label(state.geo.city||state.geo.state||'Brasil'),state.geo.metric);
    case 'geo-retry': return refreshMap();
    case 'record-sort': recordState.dir=recordState.sort===el.dataset.key?-recordState.dir:1;recordState.sort=el.dataset.key;recordState.page=0;return renderRecords();
    case 'record-prev': recordState.page--;return renderRecords();
    case 'record-next': recordState.page++;return renderRecords();
    case 'record-detail': {const r=recordState.details[+el.dataset.index];return openRecords(r.detail,rowColumns[recordState.kind]+' #'+r[recordState.kind]);}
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

$('navigation').innerHTML=Object.entries(nav).map(([k,[n,i]])=>'<button class="nav-btn" data-action="nav:'+k+'">'+icon(i)+esc(n)+'</button>').join('');
$('theme').addEventListener('click',()=>{prefs.theme=prefs.theme==='dark'?'light':'dark';applyPrefs();update()});
$('playground').addEventListener('click',showDesign);$('more').addEventListener('click',showFilterDialog);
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
    geo=await r.json();({rows,labels}=generate(geo));
    for(const g of geo)cityByState[g[0]]=g[5];
    datasetFilters=Object.fromEntries(Object.keys(dimensions).filter(k=>k!=='date').map(k=>[k,[...new Set(rows.map(r=>r[k]))].sort((a,b)=>label(a).localeCompare(label(b)))]));
    $('base-filters').innerHTML=baseDimensions.map(filterField).join('');
    baseDimensions.forEach(mountFilter);
    dates=Object.fromEntries(['from','to'].map((k,i)=>[k,flatpickr('#'+k,{dateFormat:'Y-m-d',minDate:START,maxDate:END,defaultDate:i?state.end:state.start,locale:'pt',disableMobile:true})]));
    $('dataset').textContent='Histórico simulado · '+niceDate(START)+' a '+niceDate(END);
    navigate(location.hash.slice(1) in nav?location.hash.slice(1):'overview');icons();
  }catch(error){
    console.error('Analytics Lab:',error);
    $('error').hidden=false;$('error').textContent='Não foi possível carregar o laboratório. Atualize a página para tentar novamente.';
    $('kpis').replaceChildren();$('content').replaceChildren();
  }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
