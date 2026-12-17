import {chart,dispose,trend,grouped,spark,summaryDonut,divergentBars,colors} from './charts.mjs?v=10';
import {ringFinish,families,targets,ranges,sliders,presets,newSettings,readSettings,resolveStyle,validateSettings,checkedStyle,paletteFor} from './chart-styles.mjs?v=12';
import {END,days,iso,filtered,groups,alignedTrend,comparison,value,format,number,statuses} from './data.mjs';
import {expenseCategoryVariations} from './metric-spotlight.mjs';
import {identityDefault,referencePageAppearance} from './identity.mjs?v=12';

const storageKey='rv.analytics.03.charts';
const collectionKey='rv.analytics.03.saved';
const glyph=(i)=>'<i data-lucide="'+i+'" aria-hidden="true"></i>';
const escape=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opts=(values,current)=>Object.entries(values).map(([id,name])=>'<option value="'+escape(id)+'"'+(id===current?' selected':'')+'>'+escape(name)+'</option>').join('');
const labels={gradient:'Intensidade do gradiente',fill:'Opacidade do preenchimento',width:'Largura',gap:'Espaçamento',
  radius:'Arredondamento',line:'Espessura da linha',curve:'Curvatura',marker:'Tamanho dos pontos',gridOpacity:'Opacidade da grade',
  thickness:'Espessura do anel',separation:'Separação dos segmentos',diameter:'Diâmetro do anel',track:'Intensidade do trilho',
  texture:'Intensidade da textura',angle:'Inclinação da textura',spacing:'Espaçamento da textura',opacity:'Opacidade',glow:'Iluminação no destaque',centerOpacity:'Intensidade da linha zero'};
const symbols={vertical:'chart-column',trend:'chart-spline',radial:'chart-pie',horizontal:'chart-bar',divergent:'chart-no-axes-combined',spark:'activity',chrome:'message-square',preset:'swatch-book'};
const paletteOptions={theme:'Paleta do tema',slate:'Ardósia',coast:'Costa',deepChromatic:'Deep Chromatic'};
const safeRead=k=>{try{return localStorage.getItem(k)}catch{return null}};
const safeWrite=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};

function fixtures(rows,short){
  const start=iso(days(END)-(short?41:149)), end=END, dates=comparison(start,end,'prev');
  const now=filtered(rows,{},start,end), prior=filtered(rows,{},...dates);
  const trend=alignedTrend(now,prior,'total','week',start,end,dates);
  const volume=alignedTrend(now,prior,'reports','week',start,end,dates);
  const categories=groups(now,'category','average'), rank=short?categories.slice(0,4):categories;
  const reference=new Map(groups(prior,'category','average').map(g=>[g.name,g.value]));
  const composition=groups(now,'category','total');
  const resolved=now.filter(r=>[statuses[3],statuses[4]].includes(r.status));
  return {trend,volume,rank,reference,composition,now,prior,short,rings:[
    {name:'Valor aprovado',numerator:value(resolved,'approved'),denominator:value(resolved,'total'),description:'do solicitado em relatórios finalizados',metric:'total'},
    {name:'Em conferência',numerator:value(now.filter(r=>r.status===statuses[1]),'reports'),denominator:value(now,'reports'),description:'dos relatórios no recorte',metric:'reports'}
  ]};
}

function multiRing(id,records,style,mini,select){
  const node=document.getElementById(id), css=getComputedStyle(node);
  const token=key=>css.getPropertyValue('--'+key).trim();
  const surface=token('surface');
  const chartColors=paletteFor(style.palette,node)||colors(node);
  const series=records.map((r,i)=>{
    const ratio=r.denominator?r.numerator/r.denominator:0;
    const color=i===0&&style.color?style.color:chartColors[i];
    const diameter=style.diameter-i*(22+style.separation), ring=ringFinish({...style,diameter,thickness:Math.min(17,style.thickness/2)},color,surface);
    return {type:'pie',id:r.name,radius:ring.radius,center:['50%','50%'],silent:mini,label:{show:false},itemStyle:ring.itemStyle,
      data:[{name:r.name,value:ratio*100,itemStyle:{color}},{name:'Saldo da referência',value:(1-ratio)*100,tooltip:{show:false},itemStyle:{color:token('line')}}]};
  });
  return chart(id,{tooltip:{show:!mini,renderMode:'richText',confine:true,backgroundColor:surface,
    textStyle:{color:token('text')},formatter:p=>{
      const r=records[p.seriesIndex];return r.name+'\n'+format(r.metric,r.numerator)+' de '+format(r.metric,r.denominator)+'\n'+r.description;
    }},series},{click:p=>{const r=records[p.seriesIndex];select?.(r.name,format(r.metric,r.numerator)+' de '+format(r.metric,r.denominator))}});
}

function sampleChart(id,family,style,model,ui,{mini=false,onPick}={}){
  const {trend:line,volume,rank,reference,composition}=model;
  const withoutComparison=s=>ui.comparison?s:{...s,before:[]};
  const choose=(name,key,g)=>onPick?.(name,format(key,g.value));
  if(family==='divergent')return divergentBars(id,ui.comparison?expenseCategoryVariations(model.now,model.prior):[],{style,mini,
    onPick:item=>choose(item.name,'total',{value:item.delta})});
  if(family==='vertical'){
    if(!ui.comparison)return grouped(id,volume.now,'reports','bar',x=>x,p=>choose(p.name,'reports',p),
      {style,mini,max:Math.max(1,...volume.now.map(x=>x.value))});
    const stacked=[...volume.now,...volume.before];
    return trend(id,volume,'reports',{kind:'bar',style,mini,max:Math.max(1,...stacked.map(x=>x.value)),onPick:p=>choose(p.name,'reports',p)});
  }
  if(family==='horizontal'){
    return grouped(id,rank,'average','ranking',x=>x,p=>choose(p.name,'average',p),
      {style,mini,reference:ui.comparison?reference:null,max:Math.max(1,...rank.map(x=>x.value),...(ui.comparison?[...reference.values()].map(x=>x||0):[]))*1.08});
  }
  if(family==='radial'){
    if(style.style==='multi')return multiRing(id,model.rings,style,mini,onPick);
    const palette=paletteFor(style.palette,document.getElementById(id))||colors(document.getElementById(id));
    return summaryDonut(id,composition.map((g,i)=>({...g,color:i===0&&style.color?style.color:palette[i%palette.length]})),'total',
      p=>choose(p.name,'total',p),{style,mini,center:!mini});
  }
  if(family==='spark'){
    const data=line.now;
    return spark(id,data,false,{style,interactive:!mini,min:Math.min(...data.map(x=>x.value)),max:Math.max(1,...data.map(x=>x.value)),
      onPick:p=>choose(p.name,'total',p)});
  }
  const series=withoutComparison(line);
  return trend(id,series,'total',{kind:'area',style:family==='chrome'?resolveStyle(newSettings('finance'),'trend'):style,
    chrome:family==='chrome'?style:undefined,mini,max:Math.max(1,...series.now.map(x=>x.value),...series.before.map(x=>x.value))*1.06,
    context:style.style==='highlighted'?series.now:null,selection:style.style==='highlighted'?true:null,
    onPick:p=>choose(p.name,'total',p)});
}

export function createStudio({dialog,rows,icons,identity,applyIdentity,page,applyPage,onApply}){
  let settings=readSettings(safeRead(storageKey)), model, frame;
  const ui={family:'vertical',draft:null,chart:'report-volume',right:'gradient',rightPalette:'theme',theme:'light',
    compare:false,comparison:true,short:false,card:true,preset:settings.preset==='recommended'?'finance':settings.preset};
  const byId=id=>document.getElementById(id);
  const button=(cmd,text,icon,soft=false)=>'<button class="button '+(soft?'soft':'')+'" type="button" data-studio="'+cmd+'">'+glyph(icon)+escape(text)+'</button>';
  const field=(label,id,values,current)=>'<label class="filter-field"><span>'+label+'</span><select id="'+id+'">'+opts(values,current)+'</select></label>';
  const readLibrary=()=>{
    try{
      const records=JSON.parse(safeRead(collectionKey)||'[]');
      if(!Array.isArray(records))return [];
      return records.slice(0,12).flatMap(r=>{
        try{return typeof r.name==='string'?[{name:r.name.slice(0,56),settings:validateSettings(r.settings)}]:[]}catch{return []}
      });
    }catch{return []}
  };
  const status=(text,error=false)=>{
    byId('studio-feedback').textContent=text;
    byId('studio-feedback').classList.toggle('studio-error',error);
  };
  function commit(next,message,{restoreIdentity=false}={}){
    const clean=validateSettings(next), design=clean.identity, pageConfig=clean.page;
    delete clean.identity;
    delete clean.page;
    settings=clean;
    const persisted=safeWrite(storageKey,settings);
    if(restoreIdentity&&pageConfig)applyPage(pageConfig);
    if(restoreIdentity&&design)applyIdentity(design);
    onApply();
    status(message+(persisted?'':' O navegador bloqueou a gravação local.'));
  }

  function resetDraft(){
    const target=Object.keys(targets[ui.family]||{})[0];
    ui.chart=target;
    if(ui.family==='preset')return;
    ui.draft=resolveStyle(settings,ui.family,target,identity().name);
    ui.rightPalette=ui.draft.palette;
    const styles=Object.keys(families[ui.family].styles);
    ui.right=styles.find(k=>k!==ui.draft.style&&k!=='classic')||styles[0];
  }
  function paint(){
    if(!dialog.open||!model)return;
    const family=ui.family==='preset'?'trend':ui.family;
    const a=ui.family==='preset'?resolveStyle(newSettings(ui.preset),'trend','evolution'):ui.draft;
    const b={...a,style:ui.right,palette:ui.rightPalette};
    for(const [side,style] of [['a',a],['b',b]]){
      const panel=byId('studio-panel-'+side);if(!panel)continue;
      panel.dataset.theme=ui.theme;panel.dataset.card=String(ui.card);
      byId('studio-caption-'+side).textContent=ui.family==='preset'?presets[ui.preset].label:families[family].styles[style.style];
      byId('studio-metric-'+side).textContent=family==='vertical'?number.format(value(model.now,'reports'))+' relatórios':
        family==='radial'||family==='trend'||family==='chrome'||family==='spark'?format('total',value(model.now,'total')):
          family==='divergent'?'Diferenças por categoria':'Média por categoria';
      const selected=byId('studio-selection-'+side);
      sampleChart('studio-chart-'+side,family,style,model,ui,{onPick:(label,amount)=>{
        selected.textContent=label+' · '+amount;
        selected.hidden=false;
      }});
      const key=byId('studio-ring-key-'+side);
      if(family==='radial'&&style.style==='multi'){
        const palette=paletteFor(style.palette,panel)||colors(panel);
        key.innerHTML=model.rings.map((r,i)=>'<div><i style="background:'+(i===0&&style.color?style.color:palette[i])+'"></i><b>'+r.name+'</b><span>'+
          (r.denominator?number.format(100*r.numerator/r.denominator):'—')+'% · '+r.description+'</span></div>').join('');
      }else key.replaceChildren();
    }
  }
  function schedule(){
    cancelAnimationFrame(frame);frame=requestAnimationFrame(paint);
  }
  function updateControls(){
    const style=ui.draft?.style;
    const striped=style==='striped-segment',segmented=striped||style==='segments';
    for(const el of dialog.querySelectorAll('[data-control]')){
      const key=el.dataset.control;
      el.hidden=(key==='gradient'&&(
        ui.family==='vertical'&&style!=='gradient'||
        ui.family==='horizontal'&&!['ranking','bullet','striped-segment'].includes(style)||
        ui.family==='radial'&&!['soft','floating','striped-segment'].includes(style)||
        ['trend','spark'].includes(ui.family)&&style==='dual'))||
        (key==='track'&&!['ghost','capsule','ranking','bullet','progress','striped-segment'].includes(style))||
        (key==='fill'&&style==='dual')||
        (ui.family==='radial'&&segmented&&['thickness','diameter'].includes(key))||
        (ui.family==='radial'&&key==='width'&&!striped)||
        (['texture','angle','spacing'].includes(key)&&!striped)||
        (key==='opacity'&&!(striped||style==='glass'||style==='floating'))||
        (ui.family==='horizontal'&&key==='separation'&&!striped);
    }
  }
  function rebuild(){
    const focus=document.activeElement, focusKey=dialog.contains(focus)?focus.dataset.studio:null, scroll=dialog.scrollTop;
    dispose(dialog);
    const family=ui.family, selected=ui.draft, presetsTab=family==='preset', multi=family==='radial'&&selected.style==='multi';
    const modelOptions={...ui,compare:ui.compare&&!presetsTab&&!multi};
    dialog.innerHTML='<header class="studio-head"><div><div class="eyebrow">'+glyph('swatch-book')+' DESIGN PLAYGROUND</div><h2 id="studio-title">Chart Studio</h2></div>'+
      '<div class="tools"><span class="lab-badge"><span></span> '+(globalThis.LAB_BOOTSTRAP?.integrated?'Homologação':'Dados simulados')+'</span><button class="icon-button" data-studio="close" aria-label="Fechar Chart Studio" title="Fechar">'+glyph('x')+'</button></div></header>'+
      '<div class="studio-layout"><nav class="studio-nav" aria-label="Famílias de gráficos">'+
      Object.entries({...families,preset:{label:'Presets globais'}}).map(([k,v])=>'<button class="nav-btn'+(family===k?' active':'')+'" data-studio="family:'+k+'" aria-pressed="'+(family===k)+'">'+glyph(symbols[k])+escape(v.label)+'</button>').join('')+
      '</nav><div class="studio-main"><section class="studio-gallery" aria-label="Galeria de estilos">'+(presetsTab?
        Object.entries(presets).map(([k,p],i)=>'<button class="studio-tile" data-studio="preset:'+k+'" aria-pressed="'+(ui.preset===k)+'"><span class="studio-mini" id="studio-mini-'+i+'" aria-hidden="true"></span><b>'+p.label+'</b><small>'+p.description+'</small></button>').join(''):
        Object.entries(families[family].styles).map(([k,name],i)=>'<button class="studio-tile" data-studio="style:'+k+'" aria-pressed="'+(selected.style===k)+'"><span class="studio-mini" id="studio-mini-'+i+'" aria-hidden="true"></span><b>'+name+'</b></button>').join(''))+'</section>'+
      '<div class="studio-workbench"><section class="studio-stage" aria-label="Prévia"><div class="studio-toolbar"><h3>Prévia</h3><div class="tools">'+
      '<button class="icon-button" data-studio="theme" aria-pressed="'+(ui.theme==='dark')+'" title="Alternar tema da prévia" aria-label="Alternar tema da prévia">'+glyph(ui.theme==='dark'?'sun':'moon')+'</button>'+
      '<button class="button" data-studio="card" aria-pressed="'+ui.card+'">'+glyph('panels-top-left')+(ui.card?'Em card':'Isolado')+'</button>'+
      '<button class="button" data-studio="size" aria-pressed="'+ui.short+'">'+glyph('list-filter')+(ui.short?'Amostra':'Completo')+'</button>'+
      (!presetsTab&&!multi?'<button class="button" data-studio="ab" aria-pressed="'+ui.compare+'">'+glyph('columns-2')+' A/B</button>':'')+
      '</div></div>'+(!presetsTab&&['vertical','trend','horizontal','divergent','chrome'].includes(family)?
        '<label class="studio-check"><input id="studio-comparison" type="checkbox" '+(ui.comparison?'checked':'')+'> Série comparativa</label>':'')+
      '<div class="studio-preview'+(modelOptions.compare?' is-compare':'')+'">'+(modelOptions.compare?['a','b']:['a']).map(side=>
        '<article class="studio-plot" id="studio-panel-'+side+'"><div class="studio-plot-head"><span id="studio-caption-'+side+'"></span>'+
        '<strong id="studio-metric-'+side+'"></strong></div><div class="chart studio-canvas" id="studio-chart-'+side+'"></div>'+
        '<p class="studio-selection" id="studio-selection-'+side+'" hidden></p><div class="studio-ring-key" id="studio-ring-key-'+side+'"></div></article>').join('')+'</div>'+
      (modelOptions.compare?'<div class="studio-compare-controls">'+field('Estilo B','studio-style-b',Object.fromEntries(Object.entries(families[family].styles).filter(([id])=>id!=='multi')),ui.right)+
        (family!=='chrome'?field('Paleta B','studio-palette-b',paletteOptions,ui.rightPalette):'')+'</div>':'')+'</section>'+
      '<aside class="studio-options">'+(presetsTab?'<h3>Visão Geral</h3><p class="meta">'+presets[ui.preset].description+'</p>'+
        button('apply-preset','Aplicar preset','check',true)+button('reset-preset','Restaurar preset aplicado','rotate-ccw')+
        button('reset-original','Restaurar Original','history'):
        '<h3>Acabamento</h3><div class="studio-parameters">'+(family==='divergent'?'<label class="studio-color">Aumento <input type="color" data-param="positiveColor" value="'+selected.positiveColor+'"></label><label class="studio-color">Redução <input type="color" data-param="negativeColor" value="'+selected.negativeColor+'"></label>':family!=='chrome'?'<label class="studio-color">Cor principal <input type="color" data-param="color" value="'+(selected.color||colors()[0])+'"></label>'+
        field('Paleta de categorias','studio-palette',paletteOptions,selected.palette):'')+
        (family==='divergent'?field('Rótulos de valores','studio-value-labels',{show:'Visíveis',hide:'Ocultos'},selected.valueLabels)+field('Tooltips','studio-tooltips',{show:'Ativos',hide:'Desativados'},selected.tooltips):'')+
        (family==='chrome'?field('Tipo de grade','studio-grid',{dashed:'Tracejada',solid:'Contínua',none:'Sem grade'},selected.grid):'')+
        (family==='trend'||family==='spark'?field('Marcadores','studio-markers',{auto:'Automático',show:'Visíveis',hide:'Ocultos'},selected.markers):'')+
        (family==='trend'?field('Traçado comparativo','studio-compare-line',{dashed:'Tracejado',dotted:'Pontilhado',solid:'Contínuo'},selected.compare):'')+
        sliders[family].map(k=>'<label class="studio-slider" data-control="'+k+'"><span>'+labels[k]+'</span><output id="studio-value-'+k+'">'+selected[k]+
          '</output><input type="range" data-param="'+k+'" aria-label="'+labels[k]+'" min="'+ranges[k][0]+'" max="'+ranges[k][1]+'" step="'+ranges[k][2]+'" value="'+selected[k]+'"></label>').join('')+
        '</div><div class="studio-apply"><h3>Aplicar estilo</h3>'+field('Destino','studio-target',targets[family],ui.chart)+
        '<div class="tools">'+button('apply-chart','Este gráfico','check',true)+button('apply-family','Toda a família','layers')+'</div>'+
        '<div class="tools">'+button('apply-global-palette','Aplicar paleta globalmente','paintbrush')+'</div>'+
        '<div class="tools">'+button('reset-chart','Restaurar gráfico','undo-2')+button('reset-family','Restaurar família','rotate-ccw')+'</div>'+
        (family==='radial'&&selected.style==='multi'?'<p class="meta">Multi Ring: somente prévia, com denominadores independentes.</p>':'<p class="meta">Ajustes ficam na prévia até aplicar.</p>')+'</div>')+
      '</aside></div></div></div>'+
      '<footer class="studio-footer"><div id="studio-feedback" role="status" aria-live="polite"></div><div class="tools">'+
      '<button type="button" class="button soft studio-save-confirm" data-studio="save-confirm">'+glyph('check')+'Salvar alterações</button>'+button('library','Configurações','bookmark')+button('export','Exportar JSON','download')+button('import','Importar JSON','upload')+
      '<input id="studio-import" type="file" hidden aria-label="Importar configuração visual" accept=".json,application/json"></div><div id="studio-library" hidden></div></footer>';
    if(!dialog.open)dialog.showModal();
    if(presetsTab)Object.keys(presets).forEach((k,i)=>sampleChart('studio-mini-'+i,'trend',resolveStyle(newSettings(k),'trend'),model,ui,{mini:true}));
    else{
      Object.keys(families[family].styles).forEach((k,i)=>sampleChart('studio-mini-'+i,family,{...selected,style:k},model,ui,{mini:true}));
      if(family==='radial'&&selected.style==='multi')dialog.querySelectorAll('[data-studio^="apply-"]').forEach(b=>b.disabled=true);
    }
    updateControls();paint();icons();
    if(focusKey)dialog.querySelector('[data-studio="'+CSS.escape(focusKey)+'"]')?.focus({preventScroll:true});
    dialog.scrollTop=scroll;
  }
  function showLibrary(){
    const node=byId('studio-library');
    if(!node.hidden){node.hidden=true;return}
    const saved=readLibrary();node.hidden=false;
    node.innerHTML='<label class="filter-field"><span>Nome da configuração</span><input id="studio-save-name" maxlength="56"></label>'+
      button('save','Salvar aplicada','bookmark',true)+field('Configurações salvas','studio-saved',{'':'Selecione',...Object.fromEntries(saved.map((r,i)=>[i,r.name]))},'')+
      button('load','Aplicar salva','check');
    icons();
  }
  function open(){
    if(dialog.open)return;
    ui.theme=document.documentElement.dataset.theme||'light';
    model=fixtures(rows(),ui.short);resetDraft();rebuild();
  }
  dialog.addEventListener('close',()=>{cancelAnimationFrame(frame);dispose(dialog)});
  dialog.addEventListener('click',e=>{
    const el=e.target.closest('[data-studio]');if(!el)return;
    const [cmd,arg]=el.dataset.studio.split(':');
    switch(cmd){
      case 'close':dialog.close();return;
      case 'save-confirm':{
        if(!safeWrite(storageKey,settings))return status('Não foi possível gravar as alterações neste navegador.',true);
        status('Alterações aplicadas salvas.');el.disabled=true;
        setTimeout(()=>{if(dialog.open)dialog.close()},420);
        return;
      }
      case 'family':ui.family=arg;resetDraft();rebuild();return;
      case 'style':{
        const structural=arg==='multi'||ui.draft.style==='multi';
        ui.draft={...ui.draft,style:arg};
        if(structural){rebuild();return}
        for(const item of dialog.querySelectorAll('[data-studio^="style:"]'))item.setAttribute('aria-pressed',String(item===el));
        updateControls();schedule();return;
      }
      case 'preset':ui.preset=arg;rebuild();return;
      case 'theme':ui.theme=ui.theme==='dark'?'light':'dark';el.innerHTML=glyph(ui.theme==='dark'?'sun':'moon');el.setAttribute('aria-pressed',String(ui.theme==='dark'));paint();icons();return;
      case 'card':ui.card=!ui.card;rebuild();return;
      case 'size':ui.short=!ui.short;model=fixtures(rows(),ui.short);rebuild();return;
      case 'ab':ui.compare=!ui.compare;rebuild();return;
      case 'apply-chart':
      case 'apply-family':{
        const next=structuredClone(settings), config=checkedStyle(ui.family,ui.draft,ui.chart);
        if(cmd==='apply-chart')(next.charts[ui.family]??={})[ui.chart]=config;
        else{next.families[ui.family]=config;delete next.charts[ui.family]}
        return commit(next,cmd==='apply-chart'?'Aplicado: '+targets[ui.family][ui.chart]+'.':'Aplicado à família '+families[ui.family].label+'.');
      }
      case 'apply-global-palette':{
        const next=structuredClone(settings);
        for(const [family,ids] of Object.entries(targets)){
          for(const id of Object.keys(ids)){
            if(id==='territory'||family==='radial'&&id==='report-status')continue;
            const style={...resolveStyle(settings,family,id,identity().name),palette:ui.draft.palette};
            (next.charts[family]??={})[id]=checkedStyle(family,style,id);
          }
        }
        return commit(next,'Paleta aplicada globalmente aos gráficos compatíveis.');
      }
      case 'reset-chart':
      case 'reset-family':{
        const next=structuredClone(settings), family=ui.family;
        if(cmd==='reset-family'){delete next.families[family];delete next.charts[family]}
        else if(next.charts[family])delete next.charts[family][ui.chart];
        commit(next,'Configuração restaurada.');
        ui.draft=resolveStyle(settings,family,ui.chart,identity().name);rebuild();status('Configuração restaurada.');return;
      }
      case 'apply-preset':
      case 'reset-preset':
      case 'reset-original':{
        const chosen=cmd==='reset-original'?'original':cmd==='reset-preset'?settings.preset:ui.preset;
        return commit(newSettings(chosen),'Preset aplicado: '+(presets[chosen]?.label||'Recomendado')+'.');
      }
      case 'export':{
        const a=document.createElement('a'), url=URL.createObjectURL(new Blob([JSON.stringify({...settings,identity:identity(),page:page()},null,2)],{type:'application/json'}));
        a.href=url;a.download='analytics-lab-chart-style.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),800);
        return status('Configuração exportada.');
      }
      case 'import':return byId('studio-import').click();
      case 'library':return showLibrary();
      case 'save':{
        const input=byId('studio-save-name'), name=input.value.trim();
        if(!name){input.focus();return status('Informe um nome.',true)}
        const saved=[...readLibrary().filter(r=>r.name!==name),{name,settings:{...settings,identity:identity(),page:page()}}].slice(-12);
        if(!safeWrite(collectionKey,saved))return status('Não foi possível gravar neste navegador.',true);
        showLibrary();showLibrary();return status('Configuração salva: '+name+'.');
      }
      case 'load':{
        const selected=byId('studio-saved').value;
        if(selected==='')return status('Selecione uma configuração salva.',true);
        return commit(readLibrary()[+selected].settings,'Configuração salva aplicada.',{restoreIdentity:true});
      }
    }
  });
  dialog.addEventListener('input',e=>{
    const t=e.target,key=t.dataset.param;
    if(!key||!ui.draft)return;
    ui.draft[key]=t.type==='range'?Number(t.value):t.value;
    if(byId('studio-value-'+key))byId('studio-value-'+key).value=t.value;
    schedule();
  });
  dialog.addEventListener('change',async e=>{
    const t=e.target;
    switch(t.id){
      case 'studio-target':ui.chart=t.value;return;
      case 'studio-style-b':ui.right=t.value;break;
      case 'studio-palette':ui.draft.palette=t.value;break;
      case 'studio-palette-b':ui.rightPalette=t.value;break;
      case 'studio-grid':ui.draft.grid=t.value;break;
      case 'studio-value-labels':ui.draft.valueLabels=t.value;break;
      case 'studio-tooltips':ui.draft.tooltips=t.value;break;
      case 'studio-markers':ui.draft.markers=t.value;break;
      case 'studio-compare-line':ui.draft.compare=t.value;break;
      case 'studio-comparison':ui.comparison=t.checked;break;
      case 'studio-import':{
        const file=t.files[0];if(!file)return;
        try{
          if(file.size>65536)throw new TypeError('O arquivo deve ter até 64 KB.');
          const next=validateSettings(JSON.parse(await file.text()));
          if(!dialog.open)return;
          commit(next,'Configuração importada e aplicada.',{restoreIdentity:true});
        }catch(error){if(dialog.open)status('Importação recusada: '+error.message,true)}
        t.value='';return;
      }
    }
    schedule();
  });
  function applyReference(){
    const theme=page().theme||'light';
    return commit({...newSettings('graphiteReference'),identity:{...identityDefault,theme},page:{...referencePageAppearance,theme}},
      'Referência Graphite & Petroleum restaurada.',{restoreIdentity:true});
  }
  return {open,settings:()=>settings,applyReference};
}
