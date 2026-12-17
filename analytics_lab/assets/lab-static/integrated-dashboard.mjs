import {chart, dispose, colors} from './charts.mjs?v=12';

const money = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const count = new Intl.NumberFormat('pt-BR');
const date = value => value ? new Date(value + 'T00:00:00').toLocaleDateString('pt-BR') : '—';
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const labels = {
  overview:'Visão geral', expenses:'Despesas', clients:'Clientes', technicians:'Técnicos', explorer:'Explorador',
};

export function createIntegratedDashboard({root, api, userName, onTabChange}) {
  let currentTab = 'overview';
  let data = null;
  let request = null;
  let requestId = 0;
  let initialized = false;

  function mount(initial = 'overview') {
    if (initialized) return;
    initialized = true;
    root.hidden = false;
    root.innerHTML = '<section class="live-dashboard" aria-labelledby="live-title">' +
      '<header class="live-heading"><div><p class="eyebrow">CONTROLSUL · DADOS DO ERP</p><h1 id="live-title">Inteligência operacional</h1><p>Visões calculadas pelos serviços autorizados da aplicação.</p></div><span class="live-source">Sessão: '+esc(userName)+'</span></header>'+
      '<div class="live-filters" aria-label="Filtros do dashboard">'+
        '<label>Início<input id="live-start" type="date"></label><label>Fim<input id="live-end" type="date"></label>'+
        '<label>Cliente<select id="live-client"><option value="">Todos os clientes visíveis</option></select></label>'+
        '<label id="live-tech-wrap">Técnico<select id="live-tech"><option value="">Todos os técnicos</option></select></label>'+
        '<label>Status<select id="live-status"><option value="">Todos os status</option></select></label>'+
        '<button type="button" class="button live-apply" data-live="apply">Aplicar</button></div>'+
      '<nav class="live-tabs" role="tablist" aria-label="Visões analíticas">'+Object.entries(labels).map(([key,title],index)=>'<button type="button" role="tab" id="live-tab-'+key+'" aria-controls="live-panel" aria-selected="'+(index===0)+'" tabindex="'+(index===0?'0':'-1')+'" data-live-tab="'+key+'">'+title+'</button>').join('')+'</nav>'+
      '<div id="live-message" class="live-message" role="status" aria-live="polite" hidden></div><section id="live-panel" role="tabpanel" aria-labelledby="live-tab-overview"></section>'+
      '<div class="live-footer">Métricas e escopo respeitam os serviços de visibilidade e as permissões efetivas do ERP.</div></section>';
    root.addEventListener('click', event => {
      const tab=event.target.closest('[data-live-tab]');
      if(tab){selectTab(tab.dataset.liveTab);return}
      if(event.target.closest('[data-live="apply"]'))load();
    });
    root.addEventListener('keydown', event => {
      const tab=event.target.closest('[data-live-tab]');
      if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      event.preventDefault();
      const keys=Object.keys(labels),index=keys.indexOf(tab.dataset.liveTab);
      const next=event.key==='Home'?keys[0]:event.key==='End'?keys.at(-1):keys[(index+(event.key==='ArrowRight'?1:-1)+keys.length)%keys.length];
      selectTab(next);root.querySelector('[data-live-tab="'+next+'"]').focus();
    });
    for(const id of ['live-start','live-end','live-client','live-tech','live-status'])root.querySelector('#'+id).addEventListener('change',load);
    if(Object.hasOwn(labels,initial)||initial===''){
      selectTab(initial||'overview');
      load();
    }else{
      root.hidden=true;
    }
  }

  function selectTab(key) {
    currentTab=Object.hasOwn(labels,key)?key:'overview';
    for(const tab of root.querySelectorAll('[data-live-tab]')){
      const active=tab.dataset.liveTab===currentTab;
      tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;
    }
    root.querySelector('#live-panel').setAttribute('aria-labelledby','live-tab-'+currentTab);
    onTabChange?.(currentTab);
    render();
  }

  async function load() {
    request?.abort();request=new AbortController();const token=++requestId;
    const message=root.querySelector('#live-message');message.hidden=false;message.textContent='Atualizando dados autorizados…';
    const params=new URLSearchParams();
    for(const [control,key] of [['live-start','data_inicio'],['live-end','data_fim'],['live-client','cliente'],['live-tech','tecnico'],['live-status','status']]){
      const value=root.querySelector('#'+control).value;if(value)params.set(key,value);
    }
    try{
      const response=await fetch(api+'?'+params,{credentials:'same-origin',headers:{Accept:'application/json'},signal:request.signal});
      if(response.status===401||response.redirected)throw new Error('Sua sessão expirou. Entre novamente para carregar dados do ERP.');
      if(response.status===403)throw new Error('Você não tem permissão para acessar esta visão do dashboard.');
      if(!response.ok)throw new Error('Não foi possível carregar os dados do ERP ('+response.status+').');
      const payload=await response.json();if(token!==requestId)return;
      data=payload;populateFilters(payload);message.hidden=true;render();
    }catch(error){
      if(error.name==='AbortError'||token!==requestId)return;
      data=null;dispose(root.querySelector('#live-panel'));root.querySelector('#live-panel').innerHTML='';
      message.hidden=false;message.className='live-message is-error';message.textContent=error.message||'Falha ao consultar o dashboard.';
    }
  }

  function populateFilters(payload) {
    const filters=payload.filtros||{}, options=payload.filter_options||{};
    const start=root.querySelector('#live-start'),end=root.querySelector('#live-end');
    if(!start.value)start.value=filters.data_inicio||'';if(!end.value)end.value=filters.data_fim||'';
    fill('live-client',options.clients||[],'Todos os clientes visíveis',filters.cliente);
    fill('live-tech',options.technicians||[],'Todos os técnicos',filters.tecnico);
    fill('live-status',options.statuses||[],'Todos os status',filters.status);
    root.querySelector('#live-tech-wrap').hidden=!options.can_filter_technician;
  }

  function fill(id, options, placeholder, selected) {
    const select=root.querySelector('#'+id),prior=select.value;
    select.innerHTML='<option value="">'+esc(placeholder)+'</option>'+options.map(option=>'<option value="'+esc(option.id??option.value)+'">'+esc(option.name??option.label)+'</option>').join('');
    select.value=selected||prior||'';
  }

  function render() {
    if(!data)return;
    const panel=root.querySelector('#live-panel');dispose(panel);panel.innerHTML='';
    const k=data.kpis||{}, charts=data.charts||{}, finance=data.financeiro_disponivel===true;
    const cards=[
      ['Relatórios',count.format(k.total_relatorios||0),'No período filtrado'],
      ['Em conferência',count.format(k.relatorios_pendentes||0),'Aguardam decisão'],
      ['Quilometragem',count.format(k.km_total||0)+' km','Trechos no período'],
      ...(finance?[
        ['Solicitado',money.format(k.total_solicitado||0),'Valores solicitados'],
        ['Aprovado',money.format(k.total_aprovado||0),'Decisões registradas'],
        ['Diferença removida',money.format(k.diferenca_removida||0),'Solicitado menos aprovado'],
      ]:[]),
    ];
    const kpis='<section class="live-kpis" aria-label="Indicadores">'+cards.map(([title,value,hint])=>'<article><span>'+esc(title)+'</span><strong>'+esc(value)+'</strong><small>'+esc(hint)+'</small></article>').join('')+'</section>';
    if(currentTab==='overview'){
      panel.innerHTML=kpis+'<div class="live-chart-grid"><article class="live-chart-panel"><header><h2>Evolução financeira</h2><p>Solicitado, aprovado e diferença removida</p></header><div id="live-financial-chart" class="live-chart"></div></article><article class="live-chart-panel"><header><h2>Status dos relatórios</h2><p>Contagem distinta no recorte</p></header><div id="live-status-chart" class="live-chart"></div></article></div>';
      lineChart('live-financial-chart',charts.evolucao_financeira,'money');donutChart('live-status-chart',charts.status_relatorios);return;
    }
    if(currentTab==='expenses'){
      panel.innerHTML=kpis+'<article class="live-chart-panel"><header><h2>Evolução das despesas</h2><p>Valores de solicitações visíveis ao seu perfil</p></header><div id="live-financial-chart" class="live-chart live-chart-tall"></div></article>';
      if(finance)lineChart('live-financial-chart',charts.evolucao_financeira,'money');else noFinance('live-financial-chart');return;
    }
    if(currentTab==='clients'){
      panel.innerHTML=kpis+'<article class="live-chart-panel"><header><h2>Gastos atribuídos por cliente</h2><p>Projeção oficial do dashboard; não equivale a cobrança efetivada</p></header><div id="live-client-chart" class="live-chart live-chart-tall"></div></article>';
      if(finance)barChart('live-client-chart',charts.gastos_por_cliente);else noFinance('live-client-chart');return;
    }
    if(currentTab==='technicians'){
      panel.innerHTML=kpis+'<div class="live-chart-grid"><article class="live-chart-panel"><header><h2>Relatórios por técnico</h2><p>Equipe incluída segundo a regra oficial do dashboard</p></header><div id="live-tech-reports" class="live-chart"></div></article><article class="live-chart-panel"><header><h2>Quilometragem por técnico</h2><p>Quilometragem dos relatórios atribuídos</p></header><div id="live-tech-km" class="live-chart"></div></article></div>';
      barChart('live-tech-reports',charts.relatorios_por_tecnico,'#');barChart('live-tech-km',charts.km_por_tecnico,' km');return;
    }
    const choices=[['evolucao_financeira','Evolução financeira'],['gastos_por_cliente','Gastos por cliente'],['relatorios_por_tecnico','Relatórios por técnico'],['km_por_tecnico','Quilometragem por técnico'],['status_relatorios','Status']];
    panel.innerHTML=kpis+'<section class="live-explorer"><label>Visualização<select id="live-explorer-chart">'+choices.map(([key,title])=>'<option value="'+key+'">'+title+'</option>').join('')+'</select></label><div id="live-explorer-result" class="live-chart live-chart-tall"></div><p class="live-note">Este painel usa somente agregações fornecidas pelo serviço oficial; construtor livre e drill-down detalhado ainda não estão integrados.</p></section>';
    const select=root.querySelector('#live-explorer-chart');const draw=()=>{
      const result=root.querySelector('#live-explorer-result');dispose(result);result.innerHTML='';
      const key=select.value;if(['evolucao_financeira','gastos_por_cliente'].includes(key)&&!finance){noFinance('live-explorer-result');return}
      if(key==='evolucao_financeira')lineChart('live-explorer-result',charts[key],'money');
      else if(key==='status_relatorios')donutChart('live-explorer-result',charts[key]);else barChart('live-explorer-result',charts[key],key==='km_por_tecnico'?' km':'');
    };select.addEventListener('change',draw);draw();
  }

  function themeTokens(){const css=getComputedStyle(document.documentElement);return {text:css.getPropertyValue('--text').trim(),muted:css.getPropertyValue('--muted').trim(),line:css.getPropertyValue('--line').trim(),accent:css.getPropertyValue('--accent').trim(),surface:css.getPropertyValue('--surface').trim()}}
  function lineChart(id, series, format) {
    const node=root.querySelector('#'+id);if(!node||!series?.labels?.length){noChart(id);return}
    const token=themeTokens(),palette=colors(node),items=series.series||[];
    chart(node,{tooltip:{trigger:'axis',valueFormatter:value=>format==='money'?money.format(value):count.format(value)},legend:{show:items.length>1,textStyle:{color:token.muted}},grid:{left:14,right:18,top:28,bottom:18,containLabel:true},xAxis:{type:'category',data:series.labels,axisLabel:{color:token.muted},axisLine:{lineStyle:{color:token.line}}},yAxis:{type:'value',axisLabel:{color:token.muted,formatter:value=>format==='money'?money.format(value):count.format(value)},splitLine:{lineStyle:{color:token.line}}},series:items.map((item,index)=>({name:item.name,type:'line',smooth:.32,showSymbol:false,data:item.data,lineStyle:{width:2},areaStyle:index===0?{opacity:.06}:undefined,itemStyle:{color:palette[index%palette.length]},emphasis:{focus:'series'}}))});
  }
  function barChart(id, series, suffix='') {
    const node=root.querySelector('#'+id);if(!node||!series?.labels?.length){noChart(id);return}
    const token=themeTokens(),palette=colors(node),values=Array.isArray(series.series?.[0]?.data)?series.series[0].data:(series.series||[]);
    chart(node,{grid:{left:12,right:22,top:10,bottom:10,containLabel:true},tooltip:{trigger:'axis',axisPointer:{type:'shadow'},valueFormatter:value=>suffix===' km'?count.format(value)+' km':suffix==='#'?count.format(value):money.format(value)},xAxis:{type:'value',axisLabel:{color:token.muted},splitLine:{lineStyle:{color:token.line}}},yAxis:{type:'category',data:series.labels,axisLabel:{color:token.text,width:170,overflow:'truncate'},axisLine:{show:false},axisTick:{show:false}},series:[{type:'bar',data:values,itemStyle:{color:palette[0],borderRadius:[0,5,5,0]},barMaxWidth:24,label:{show:true,position:'right',color:token.text,formatter:entry=>suffix==='#'?count.format(entry.value):suffix===' km'?count.format(entry.value)+' km':money.format(entry.value)}}]});
  }
  function donutChart(id, series) {
    const node=root.querySelector('#'+id);if(!node||!series?.labels?.length){noChart(id);return}
    const values=series.labels.map((name,index)=>Array.isArray(series.series?.[0]?.data)?series.series[0].data[index]:(series.series?.[index]||0));
    if(!values.some(value=>Number(value)>0)){noChart(id);return}
    const token=themeTokens(),palette=series.colors?.length?series.colors:colors(node);
    chart(node,{tooltip:{trigger:'item',formatter:'{b}: {c} ({d}%)'},legend:{type:'scroll',orient:'vertical',right:4,top:'middle',textStyle:{color:token.muted}},series:[{type:'pie',radius:['47%','73%'],center:['37%','52%'],avoidLabelOverlap:true,itemStyle:{borderColor:token.surface,borderWidth:2},label:{show:false},emphasis:{scale:true,scaleSize:6},data:series.labels.map((name,index)=>({name,value:values[index],itemStyle:{color:palette[index%palette.length]}}))}]});
  }
  function noChart(id){const node=root.querySelector('#'+id);if(node)node.innerHTML='<p class="live-empty">Nenhum registro no período e escopo selecionados.</p>'}
  function noFinance(id){const node=root.querySelector('#'+id);if(node)node.innerHTML='<p class="live-empty">Dados financeiros indisponíveis para as permissões efetivas desta sessão.</p>'}

  return {mount,refresh:load,repaint:render,selectTab,hide(){request?.abort();dispose(root);root.hidden=true}};
}
