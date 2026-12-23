import {END,money,number,statuses,reportTypes} from './data.mjs';

const filterLabels={query:'Busca',tech:'Técnico',client:'Cliente',status:'Status',start:'Início',end:'Fim',
  company:'Empresa responsável',type:'Tipo de relatório',refund:'Reembolso',beneficiary:'Beneficiário'};
const advancedFilterKeys=['company','type','refund','beneficiary'];
const statusIcons=['file-pen-line','clock-3','undo-2','circle-check','circle-x'];
const pageSize=15;
const currency=cents=>cents==null?'Indisponível':money.format(cents/100);
const dateText=date=>date.split('-').reverse().join('/');
const periodText=({date,end})=>dateText(date)+(date===end?'':' a '+dateText(end));
const recordName=record=>record.identifier||reportNo(record.id);
const reportNo=id=>'RV-'+String(id).padStart(4,'0');
const normalize=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
const digits=s=>String(s).replace(/\D/g,'');
const compareText=(a,b)=>a.localeCompare(b,'pt-BR');
const sortRecords={
  recent:(a,b)=>b.created-a.created,
  'number-asc':(a,b)=>a.id-b.id,
  'number-desc':(a,b)=>b.id-a.id,
  date:(a,b)=>b.date.localeCompare(a.date),
  total:(a,b)=>b.total-a.total,
};
const sortOptions=[['recent','Mais recentes'],['number-asc','Número crescente'],['number-desc','Número decrescente'],['date','Início mais recente'],['total','Maior valor']];
const sortLabel=value=>sortOptions.find(([key])=>key===value)?.[1]||sortOptions[0][1];
const mockDocument=sequence=>'00.000.'+String(sequence).padStart(3,'0')+'/0000-00';
const editable=record=>record.actions?.edit??[statuses[0],statuses[2]].includes(record.status);
const duplicable=record=>record.actions?.duplicate??record.status!==statuses[2];
const reviewSeedIds=new Set([1499,1497,1495,1493,1491,1489]);
const reviewSeedTotals={1499:[34600,80],1497:[135790,640],1495:[56840,210],1493:[214550,460],1491:[129500,389],1489:[78500,0]};
const finalizedSeedConfigs=new Map([
  [1479,{status:'Aprovado',kind:'integral',clientCount:1}],
  [1477,{status:'Aprovado',kind:'adjustments',clientCount:2}],
  [1475,{status:'Aprovado',kind:'multi-client',clientCount:3}],
  [1473,{status:'Aprovado',kind:'volume',clientCount:2}],
  [1471,{status:'Aprovado',kind:'internal',clientCount:2,refund:'Não reembolsável'}],
  [1469,{status:'Rejeitado',kind:'rejected',clientCount:2}],
]);

export function reportFamilyTabs(active,canCorporate=true){
  return '<nav class="report-family-tabs" aria-label="Tipo de relatório">'+
    '<a href="#reports"'+(active==='travel'?' aria-current="page"':'')+'>Relatórios de viagem</a>'+
    (canCorporate?'<a href="#reports/corporate"'+(active==='corporate'?' aria-current="page"':'')+'>Solicitações corporativas</a>':'')+
    '</nav>';
}

export function makeReportRecords(rows,label){
  const records=new Map(),documents=new Map(),territory=new Map();
  for(const row of rows){
    if(!documents.has(row.client))documents.set(row.client,globalThis.LAB_BOOTSTRAP?.integrated?'':mockDocument(documents.size+1));
    if(!territory.has(row.state))territory.set(row.state,new Set());
    territory.get(row.state).add(label(row.city));
    if(!records.has(row.report))records.set(row.report,{
      id:row.report,created:row.report,date:row.date,end:row.date,client:row.client,
      document:documents.get(row.client),company:row.company,tech:row.tech,team:row.team||[row.tech],
      cities:[],clients:[row.client],status:row.status,type:row.type,refund:row.refund,
      beneficiary:row.beneficiary,purpose:row.reportPurpose||'',observation:row.reportObservation||'',
      total:0,km:0,items:[],
    });
    const record=records.get(row.report);
    const city=label(row.city);
    if(!record.cities.includes(city))record.cities.push(city);
    for(const {client} of row.clientAllocations||[]){
      if(!record.clients.includes(client))record.clients.push(client);
    }
    const end=row.expenseDate||row.date;
    if(end>record.end)record.end=end;
    record.total+=row.cents;record.km+=row.km;
    record.items.push({date:end,category:row.category,description:row.description||row.category,
      cents:row.cents,km:row.km,attachments:row.attachments?.map(file=>file.name)||[]});
  }
  if(globalThis.LAB_BOOTSTRAP?.integrated)return [...records.values()];
  // Simulate a second service city in a few records; the analytical dataset stays untouched.
  for(const row of rows){
    if(row.report%11!==0)continue;
    const record=records.get(row.report);
    if(record.cities.length!==1)continue;
    const another=[...territory.get(row.state)].find(city=>city!==record.cities[0]);
    if(another)record.cities.push(another);
  }
  const clientPool=[...new Set([...records.values()].map(record=>record.client).filter(Boolean))];
  for(const record of records.values())if(reviewSeedIds.has(record.id)){
    record.status=statuses[1];
    [record.total,record.km]=reviewSeedTotals[record.id];
    record.refund=record.id===1491||record.id===1489?'Não reembolsável':'Reembolsável';
    if(record.refund==='Não reembolsável')record.beneficiary='Sem técnico reembolsado';
    const clientCount=record.id===1495?3:record.id===1493||record.id===1491?2:1;
    record.clients=[record.client,...clientPool.filter(client=>client!==record.client)].slice(0,clientCount);
  }
  for(const [id,config] of finalizedSeedConfigs){
    const record=records.get(id);
    if(!record)continue;
    record.status=config.status;record.finalScenario=config.kind;
    record.refund=config.refund||'Reembolsável';
    record.clients=[record.client,...clientPool.filter(client=>client!==record.client)].slice(0,config.clientCount);
    if(record.refund==='Não reembolsável')record.beneficiary='Sem técnico reembolsado';
  }
  return [...records.values()];
}

export function selectReportRecords(records,{query='',tech='',client='',status='',start='',end='',company='',type='',refund='',beneficiary='',sort='recent'}={}){
  const needle=normalize(query),doc=/^[\d.\s/-]+$/.test(query.trim())?digits(query):'';
  return records.filter(record=>(!tech||tech===record.tech)&&(!client||(record.clients||[record.client]).includes(client))&&
    (!status||status===record.status)&&(!start||record.date>=start)&&(!end||record.end<=end)&&
    (!company||company===record.company)&&(!type||type===record.type)&&(!refund||refund===record.refund)&&
    (!beneficiary||beneficiary===record.beneficiary)&&
    (!needle||[recordName(record),...(record.clients||[record.client]),record.company,record.tech,...record.cities]
      .some(part=>normalize(part).includes(needle))||Boolean(doc&&digits(record.document).includes(doc)))
  ).sort((a,b)=>(sortRecords[sort]||sortRecords.recent)(a,b)||b.created-a.created);
}

export function createReportsWorkspace({root,dialog,popover,scroller,getRecords,storage,esc,icon,icons,motion,onCreate,onCorporate,onReview,onConsult,canCorporate=false,remote=null}){
  const key='editorial-reports-v1',filters={query:'',tech:'',client:'',status:'',start:'',end:'',company:'',type:'',refund:'',beneficiary:'',sort:'recent'};
  let data=storage.get(key,{patches:{},next:2000}),records=[],results=[],page=0,selected=null;
  let requestVersion=0,remotePage=null,remoteOptions=null;
  let entryFocus,dialogMode='',anchor,searchTimer,rowMotion,dialogMotion;
  let creationMenu=null;
  const find=id=>root.querySelector('#editorial-'+id);
  const button=(action,glyph,label,{text='',disabled=false,cls='',attr=''}={})=>
    '<button type="button" class="'+(text?'button':'icon-button')+' '+cls+'" data-editorial="'+action+'" title="'+esc(label)+'" aria-label="'+esc(label)+'"'+(disabled?' disabled':'')+' '+attr+'>'+icon(glyph)+(text?esc(text):'')+'</button>';
  const option=(value,label)=>'<option value="'+esc(value)+'">'+esc(label)+'</option>';
  const field=(key,label,control)=>'<label class="filter-field" for="editorial-'+key+'"><span>'+label+'</span>'+control+'</label>';
  const statusMarkup=record=>'<span class="editorial-status'+(record.status===statuses[2]?' needs-attention':'')+'">'+icon(statusIcons[statuses.indexOf(record.status)]||'circle')+esc(record.status)+'</span>';
  const join=items=>items.map(esc).join(' · ');
  const motionAllowed=()=>motion()&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  function init(){
    root.innerHTML='<header class="editorial-heading"><div><p class="eyebrow">'+icon('folder-open')+' Operação</p><h1 id="reports-heading">Relatórios Técnicos</h1></div><div class="editorial-actions">'+
      button('guide','circle-help','Ver guia',{text:'Ver guia'})+button('new','plus','Novo relatório',{text:'Novo relatório',cls:'editorial-primary'})+'</div></header>'+reportFamilyTabs('travel',canCorporate)+
      '<section class="editorial-table" aria-labelledby="editorial-list-title"><header class="editorial-toolbar"><h2 id="editorial-list-title">Listagem de relatórios</h2><div class="editorial-controls">'+
      '<label class="editorial-search">'+icon('search')+'<input id="editorial-query" type="search" aria-label="Buscar relatórios" placeholder="Número, cliente, técnico ou cidade"></label>'+
      '<button type="button" class="button" id="editorial-filter-button" popovertarget="editorial-filters">'+icon('list-filter')+'Filtros <span id="editorial-filter-count" hidden></span></button>'+
      '<div class="editorial-order">'+icon('arrow-down-wide-narrow')+'<button type="button" class="editorial-sort-trigger" id="editorial-sort-trigger" popovertarget="editorial-sort-menu" aria-haspopup="menu" aria-expanded="false" aria-label="Ordenar relatórios"><span id="editorial-sort-label">Mais recentes</span>'+icon('chevron-down')+'</button>'+
      '<div id="editorial-sort-menu" class="editorial-popover editorial-sort-menu" popover="auto" role="menu" aria-label="Ordenar relatórios">'+sortOptions.filter(([value])=>!remote||value!=='total').map(([value,label])=>'<button type="button" class="editorial-sort-option" data-editorial="sort-option" data-sort-value="'+value+'" role="menuitemradio" aria-checked="'+(value===filters.sort)+'"><span>'+label+'</span><span class="editorial-sort-check">'+(value===filters.sort?icon('check'):'')+'</span></button>').join('')+'</div></div></div>'+
      '<div id="editorial-chips" class="editorial-chips" hidden></div></header>'+
      '<div class="editorial-table-scroll" tabindex="0" aria-label="Tabela de relatórios técnicos"><table><thead><tr>'+
      '<th scope="col" id="editorial-number-head">'+button('sort-number','arrow-down-up','Ordenar por número',{text:'Número',cls:'editorial-sort-head'})+'</th>'+
      '<th scope="col">Cliente / empresa</th><th scope="col">Técnico</th><th scope="col">Período</th><th scope="col" class="editorial-numeric">KM</th><th scope="col" class="editorial-numeric">Total</th><th scope="col">Status</th><th scope="col" class="editorial-numeric">Ações</th></tr></thead><tbody id="editorial-rows"></tbody></table></div>'+
      '<footer class="editorial-footer"><span id="editorial-count" role="status"></span><nav id="editorial-pagination" aria-label="Paginação dos relatórios"></nav></footer></section>'+
      '<section id="editorial-filters" class="editorial-popover editorial-filters" popover="auto" aria-labelledby="editorial-filter-title"><header><h2 id="editorial-filter-title">Filtros</h2><button type="button" class="icon-button" popovertarget="editorial-filters" popovertargetaction="hide" aria-label="Fechar filtros">'+icon('x')+'</button></header>'+
      '<p class="editorial-filter-caption">Essenciais</p><div class="editorial-filter-fields">'+['tech','client','status','start','end'].map(key=>field(key,filterLabels[key],key==='start'||key==='end'?
        '<input id="editorial-'+key+'" type="date">':'<select id="editorial-'+key+'"></select>')).join('')+'</div>'+
      '<details class="editorial-advanced-filters"><summary>Mais filtros <span id="editorial-advanced-count" hidden></span></summary><div class="editorial-filter-fields editorial-filter-fields-advanced">'+advancedFilterKeys.map(key=>field(key,filterLabels[key],'<select id="editorial-'+key+'"></select>')).join('')+'</div></details>'+
      '<p id="editorial-filter-error" role="alert" hidden>O fim deve ser igual ou posterior ao início.</p>'+
      '<footer>'+button('clear','rotate-ccw','Limpar filtros',{text:'Limpar filtros'})+'<button type="button" class="button editorial-primary" popovertarget="editorial-filters" popovertargetaction="hide">Concluir</button></footer></section>'+
      '<p id="editorial-feedback" class="editorial-feedback" role="status" hidden></p>';
    find('query').addEventListener('input',event=>{
      clearTimeout(searchTimer);filters.query=event.target.value;page=0;
      searchTimer=setTimeout(()=>render('update'),140);
    });
    find('sort-menu').addEventListener('beforetoggle',event=>{
      if(event.newState==='open')place(find('sort-menu'),find('sort-trigger'));
      find('sort-trigger').setAttribute('aria-expanded',String(event.newState==='open'));
    });
    find('sort-menu').addEventListener('toggle',event=>{
      if(event.newState==='open')requestAnimationFrame(()=>find('sort-menu').querySelector('[aria-checked="true"]')?.focus());
    });
    find('sort-menu').addEventListener('keydown',event=>{
      const options=[...find('sort-menu').querySelectorAll('.editorial-sort-option')],index=options.indexOf(document.activeElement);
      if(event.key==='Escape'){event.preventDefault();find('sort-menu').hidePopover();find('sort-trigger').focus();return}
      let target=null;
      if(event.key==='ArrowDown')target=options[(index+1)%options.length];
      if(event.key==='ArrowUp')target=options[(index-1+options.length)%options.length];
      if(event.key==='Home')target=options[0];
      if(event.key==='End')target=options.at(-1);
      if(target){event.preventDefault();target.focus()}
    });
    for(const key of Object.keys(filterLabels).filter(key=>key!=='query'))find(key).addEventListener('change',event=>change(key,event.target.value));
    find('filters').addEventListener('beforetoggle',event=>{
      if(event.newState==='open')place(find('filters'),find('filter-button'));
    });
    popover.addEventListener('beforetoggle',event=>{
      if(event.newState==='closed'){anchor?.setAttribute('aria-expanded','false');anchor=null}
    });
    for(const container of [root,dialog])container.addEventListener('click',activate);
    dialog.addEventListener('close',()=>{
      dialogMotion?.revert();dialogMotion=null;dialogMode='';selected=null;markRow();
      if(root.hidden)return;
      if(entryFocus?.isConnected)entryFocus.focus();
      else find('query').focus();
    });
    dialog.addEventListener('cancel',event=>{event.preventDefault();closeDialog()});
    dialog.addEventListener('click',event=>{if(event.target===dialog)closeDialog()});
    const newButton=root.querySelector('[data-editorial="new"]');
    if(onCreate){
      newButton.setAttribute('aria-haspopup','dialog');
      newButton.setAttribute('aria-controls','draft-dialog');
      newButton.setAttribute('aria-expanded','false');
    }
    scroller.addEventListener('scroll',()=>{
      hidePopover();
      positionMenus();
    },{passive:true});
    root.querySelector('.editorial-table-scroll').addEventListener('scroll',hidePopover,{passive:true});
    function positionMenus(){
      if(popover.matches(':popover-open')&&anchor)place(popover,anchor);
      if(find('filters').matches(':popover-open'))place(find('filters'),find('filter-button'));
      if(find('sort-menu').matches(':popover-open'))place(find('sort-menu'),find('sort-trigger'));
      if(creationMenu?.open)place(creationMenu,newButton);
    }
    window.addEventListener('resize',positionMenus,{passive:true});
    // Native popovers only have measurable dimensions after beforetoggle.
    const sizes=new ResizeObserver(positionMenus);
    for(const popup of [popover,find('filters'),find('sort-menu')])sizes.observe(popup);
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{
      rowMotion?.revert();rowMotion=null;dialogMotion?.revert();dialogMotion=null;
      if(dialog.dataset.closing)dialog.close();
    });
  }
  function refresh(){
    if(remote)return;
    const source=getRecords(),sourceIds=new Set(source.map(record=>record.id));
    records=source.map(record=>Object.hasOwn(data.patches,record.id)?data.patches[record.id]:record).filter(Boolean);
    records.push(...Object.values(data.patches).filter(record=>record&&!sourceIds.has(record.id)));
    for(const key of ['tech','client','status',...advancedFilterKeys]){
      const values=key==='status'?statuses:key==='type'?reportTypes:[...new Set(records.map(r=>r[key]).filter(Boolean))].sort(compareText);
      if(filters[key]&&!values.includes(filters[key]))values.push(filters[key]);
      find(key).innerHTML=option('','Todos')+values.map(v=>option(v,v)).join('');
      find(key).value=filters[key];
    }
  }
  function change(key,value){
    filters[key]=value;page=0;render('update',{keepFocus:document.activeElement});
  }
  function reset(){
    clearTimeout(searchTimer);
    for(const key of Object.keys(filterLabels))find(key).value=filters[key]='';
    page=0;
  }
  function more(record,key,label){
    const items=record[key];
    return items.length>1?button('links','ellipsis',label+' (+'+(items.length-1)+')',{
      text:'+'+(items.length-1),cls:'editorial-more',attr:'data-id="'+record.id+'" data-key="'+key+'" aria-expanded="false" aria-controls="reports-popover"'
    }):'';
  }
  function row(record){
    const encoded='data-id="'+record.id+'"',internal=record.refund==='Não reembolsável';
    const client=internal?record.company:record.clients[0];
    return '<tr data-record="'+record.id+'"'+(selected===record.id?' class="is-current"':'')+'>'+
      '<th scope="row"><span class="editorial-record-link">'+icon('file-text')+esc(recordName(record))+'</span></th>'+
      '<td><div class="editorial-cell-line"><strong>'+esc(client||'Não informado')+'</strong>'+
      (internal?'<small>Custo interno</small>':more(record,'clients','Clientes vinculados'))+'</div>'+
      '<div class="editorial-cell-line editorial-muted">'+icon('map-pin')+esc(record.cities[0]||'Não informado')+more(record,'cities','Cidades atendidas')+'</div></td>'+
      '<td><div class="editorial-cell-line"><strong>'+esc(record.tech||'Não informado')+'</strong>'+more(record,'team','Equipe técnica')+'</div></td>'+
      '<td><time datetime="'+esc(record.date)+'">'+dateText(record.date)+'</time>'+(record.end===record.date?'':'<small>até '+dateText(record.end)+'</small>')+'</td>'+
      '<td class="editorial-numeric editorial-muted">'+number.format(record.km)+' km</td><td class="editorial-numeric"><strong>'+currency(record.total)+'</strong></td>'+
      '<td>'+statusMarkup(record)+'</td><td><div class="editorial-row-actions">'+
      button('preview','eye','Ver '+recordName(record),{attr:encoded})+
      (remote?button('open-report','arrow-up-right','Abrir '+recordName(record),{attr:encoded}):
        [statuses[1],statuses[2]].includes(record.status)?button('open-report','arrow-up-right','Abrir conferência financeira '+recordName(record),{attr:encoded}):
        !remote&&['Aprovado','Rejeitado'].includes(record.status)?button('open-report','arrow-up-right','Consultar relatório final '+recordName(record),{attr:encoded}):'')+
      (duplicable(record)?button('duplicate','copy','Duplicar '+recordName(record),{attr:encoded}):'')+
      (editable(record)?button('edit','pencil','Editar '+recordName(record),{attr:encoded}):'')+
      ((record.actions?.delete??(record.status===statuses[0]))?button('delete','trash-2','Excluir rascunho '+recordName(record),{attr:encoded}):'')+
      '</div></td></tr>';
  }
  async function render(kind,{keepFocus}={}){
    hidePopover();
    const invalid=filters.start&&filters.end&&filters.start>filters.end;
    find('filter-error').hidden=!invalid;
    const version=++requestVersion;
    if(remote&&!invalid){
      try{
        remotePage=await remote.list({...filters,page:page+1,options:remoteOptions?0:1});
        if(version!==requestVersion||root.hidden)return;
        remoteOptions=remotePage.options||remoteOptions;
        for(const [key,values] of Object.entries(remoteOptions||{})){
          find(key).innerHTML=option('','Todos')+values.map(v=>option(v,v)).join('');
          find(key).value=filters[key];
        }
        find('feedback').hidden=true;
        records=remotePage.records;page=remotePage.page-1;
      }catch(error){
        if(version!==requestVersion)return;
        find('feedback').textContent=error.message;find('feedback').hidden=false;
        return;
      }
    }
    results=invalid?[]:remote?records:selectReportRecords(records,filters);
    const count=invalid?0:remote?remotePage.count:results.length;
    const last=Math.max(0,Math.ceil(count/pageSize)-1);
    page=Math.max(0,Math.min(page,last));
    const offset=page*pageSize;
    rowMotion?.revert();rowMotion=null;
    find('rows').innerHTML=results.length?(remote?results:results.slice(offset,offset+pageSize)).map(row).join(''):
      '<tr><td colspan="8"><div class="editorial-empty">'+icon('inbox')+'<strong>Nenhum relatório encontrado</strong>'+
      button('clear','rotate-ccw','Limpar filtros',{text:'Limpar filtros'})+'</div></td></tr>';
    find('count').textContent=count?number.format(offset+1)+'–'+number.format(Math.min(offset+pageSize,count))+' de '+number.format(count)+' relatórios': '0 relatórios';
    const firstPage=Math.max(0,Math.min(last-2,page-1));
    find('pagination').innerHTML=button('previous','chevron-left','Página anterior',{disabled:page===0})+
      Array.from({length:Math.min(last+1,3)},(_,i)=>firstPage+i).map(index=>
        '<button type="button" class="button editorial-page" data-editorial="page" data-page="'+index+'" aria-label="Página '+(index+1)+'"'+(index===page?' aria-current="page"':'')+'>'+(index+1)+'</button>').join('')+
      button('next','chevron-right','Próxima página',{disabled:page===last});
    const active=Object.keys(filterLabels).filter(key=>key!=='query'&&filters[key]);
    const advancedCount=advancedFilterKeys.filter(key=>filters[key]).length;
    find('advanced-count').hidden=!advancedCount;find('advanced-count').textContent=advancedCount;
    find('filter-count').hidden=!active.length;find('filter-count').textContent=active.length;
    find('chips').hidden=!active.length;
    find('chips').innerHTML=active.map(key=>button('clear-one','x','Remover filtro '+filterLabels[key],{
      text:filterLabels[key]+': '+(['start','end'].includes(key)?dateText(filters[key]):filters[key]),
      cls:'editorial-chip',attr:'data-key="'+key+'"'
    })).join('');
    const sort=filters.sort;
    find('number-head').setAttribute('aria-sort',sort==='number-asc'?'ascending':sort==='number-desc'?'descending':'none');
    find('sort-label').textContent=sortLabel(sort);
    for(const item of find('sort-menu').querySelectorAll('.editorial-sort-option')){
      const selected=item.dataset.sortValue===sort;
      item.setAttribute('aria-checked',String(selected));
      item.dataset.selected=String(selected);
      item.querySelector('.editorial-sort-check').innerHTML=selected?icon('check'):'';
    }
    icons();
    if(keepFocus&&!keepFocus.isConnected){
      const action=keepFocus.dataset.editorial;
      (action==='clear-one'?find('filter-button'):keepFocus.closest('nav')||(['next','previous','page'].includes(action)?find('pagination').querySelector('[aria-current=page]'):find('query')))?.focus();
    }
    reveal(kind);
  }
  function reveal(kind){
    rowMotion?.revert();rowMotion=null;
    if(!motionAllowed()||!window.gsap||root.hidden)return;
    const list=[...find('rows').querySelectorAll('tr[data-record]')];
    if(!list.length)return;
    const update=kind==='update',appearance=kind==='appearance';
    rowMotion=gsap.context(()=>{
      gsap.fromTo(list,{opacity:update?.78:.55,y:update?2:6},{
        opacity:1,y:0,duration:appearance?.13:update?.16:.24,
        stagger:{amount:appearance?.04:update?.06:.19},ease:'power2.out',clearProps:'opacity,transform',
      });
    },root);
  }
  function openCreation(trigger){
    if(creationMenu?.open){creationMenu.close();return}
    onCreate(trigger);
    const menu=document.querySelector('#draft-dialog.creation-menu[open]');
    if(!menu)return;
    creationMenu=menu;
    trigger.setAttribute('aria-expanded','true');
    place(menu,trigger);
    // The shared chooser replaces its children and resets its coordinates on submenu changes.
    const changes=new MutationObserver(()=>{
      if(menu.open){
        place(menu,trigger);
        if(menu.classList.contains('editorial-inline-menu')){
          menu.querySelector('.creation-flyout:not([hidden]) button')?.scrollIntoView({block:'nearest'});
        }
      }else {
        changes.disconnect();
        menu.classList.remove('editorial-inline-menu');
        trigger.setAttribute('aria-expanded','false');
        creationMenu=null;
      }
    });
    changes.observe(menu,{childList:true,attributes:true,attributeFilter:['open']});
  }
  function place(popup,button){
    const box=button.getBoundingClientRect(),creation=popup===creationMenu;
    const width=Math.min(creation?430:popup===find('filters')?380:popup===find('sort-menu')?236:270,innerWidth-24);
    if(creation)popup.style.width=width+'px';
    else popup.style.setProperty('--editorial-popover-width',width+'px');
    const left=Math.max(12,Math.min(box.right-width,innerWidth-width-12));
    popup.style.left=left+'px';
    if(creation){
      const right=innerWidth-left-width;
      popup.classList.toggle('editorial-inline-menu',Math.max(left,right)<280||innerHeight<400);
      popup.querySelector('.creation-flyout')?.classList.toggle('opens-left',right<280);
    }
    const height=popup.offsetHeight,below=box.bottom+7,above=box.top-height-7;
    const top=below+height<=innerHeight-12||above<12?below:above;
    popup.style.top=Math.max(12,Math.min(top,innerHeight-height-12))+'px';
    if(creation&&!popup.classList.contains('editorial-inline-menu')){
      const flyout=popup.querySelector('.creation-flyout:not([hidden])');
      if(flyout){
        const source=popup.querySelector('[aria-haspopup="menu"]').getBoundingClientRect();
        const y=Math.min(source.top,innerHeight-flyout.offsetHeight-12);
        flyout.style.top=(Math.max(12,y)-popup.getBoundingClientRect().top-popup.clientTop)+'px';
      }
    }
  }
  function hidePopover(){if(popover.matches(':popover-open'))popover.hidePopover()}
  function links(record,key,button){
    const title={clients:'Clientes do relatório',cities:'Cidades atendidas',team:'Equipe técnica'}[key];
    if(!title||popover.matches(':popover-open')&&anchor===button){hidePopover();return}
    hidePopover();anchor=button;
    button.setAttribute('aria-expanded','true');
    popover.innerHTML='<h2>'+title+'</h2><ul>'+record[key].map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>';
    popover.setAttribute('aria-label',title);place(popover,button);popover.showPopover({source:button});
  }
  function markRow(){
    for(const row of find('rows').querySelectorAll('tr[data-record]'))row.classList.toggle('is-current',Number(row.dataset.record)===selected);
  }
  function showDialog(mode,trigger){
    hidePopover();
    const wasOpen=dialog.open;
    if(!wasOpen)entryFocus=trigger;
    dialogMode=mode;
    dialog.classList.toggle('lab-drawer',mode==='preview');
    dialog.dataset.mode=mode;
    delete dialog.dataset.closing;
    if(!wasOpen){
      dialog.showModal();
      if(motionAllowed()&&window.gsap&&mode==='preview')dialogMotion=gsap.context(()=>{
        gsap.fromTo(dialog,{x:24,opacity:.66},{x:0,opacity:1,duration:.15,ease:'power2.out',clearProps:'opacity,transform'});
      });
    }
    dialog.querySelector('[autofocus]')?.focus();
    icons();
  }
  function closeDialog(){
    if(!dialog.open||dialog.dataset.closing)return;
    dialogMotion?.revert();dialogMotion=null;
    if(dialogMode!=='preview'||!motionAllowed()||!window.gsap){dialog.close();return}
    dialog.dataset.closing='true';
    dialogMotion=gsap.context(()=>{
      gsap.to(dialog,{x:20,opacity:0,duration:.15,ease:'power2.in',onComplete:()=>dialog.close()});
    });
  }
  function header(title,subtitle,tools=''){
    return '<header class="editorial-dialog-header"><div><p class="eyebrow">'+esc(subtitle)+'</p><h2 id="reports-dialog-title">'+esc(title)+'</h2></div>'+
      '<div class="editorial-actions">'+tools+button('close','x','Fechar',{attr:'autofocus'})+'</div></header>';
  }
  function preview(record,trigger){
    const focusAction=dialog.open&&dialog.contains(document.activeElement)?document.activeElement.dataset.editorial:null;
    selected=record.id;markRow();
    const index=results.findIndex(r=>r.id===record.id);
    const controls=button('preview-prev','chevron-up','Relatório anterior',{disabled:index<=0})+
      button('preview-next','chevron-down','Próximo relatório',{disabled:index<0||index>=results.length-1});
    const facts={'Cliente / empresa':join(record.clients),'Empresa responsável':esc(record.company||'Não informada'),
      'Técnico responsável':esc(record.tech),'Equipe':join(record.team),'Cidades':join(record.cities),
      'Tipo de relatório':esc(record.type),'Reembolso':esc(record.refund),
      'Beneficiário':esc(record.beneficiary||'Não informado')};
    dialog.innerHTML=header(recordName(record),index<0?'Prévia':(index+1)+' de '+number.format(results.length)+' · Prévia',controls)+
      '<div class="editorial-dialog-body"><div class="editorial-preview-summary"><h3>'+esc(record.refund==='Não reembolsável'?record.company:record.client)+'</h3>'+
      '<dl class="editorial-preview-metrics"><div><dt>Valor total</dt><dd>'+currency(record.total)+'</dd></div><div><dt>Quilometragem</dt><dd>'+number.format(record.km)+' km</dd></div>'+
      '<div><dt>Status</dt><dd>'+statusMarkup(record)+'</dd></div><div><dt>Período</dt><dd>'+periodText(record)+'</dd></div></dl></div>'+
      '<dl class="editorial-facts">'+Object.entries(facts).map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+(value||'Não informado')+'</dd></div>').join('')+'</dl>'+
      (record.purpose?'<section class="editorial-note"><h3>Motivo da viagem</h3><p>'+esc(record.purpose)+'</p></section>':'')+
      (record.observation?'<section class="editorial-note"><h3>Observações</h3><p>'+esc(record.observation)+'</p></section>':'')+
      (remote&&record.total!=null?'<section class="editorial-note" data-travel-items aria-live="polite"></section>':'')+
      '</div><footer class="editorial-dialog-footer"><span>'+(remote?'Homologação':'Dados fictícios')+'</span></footer>';
    showDialog('preview',trigger);
    const items=dialog.querySelector('[data-travel-items]');
    if(items)remote.detail(record.id).then(({items:rows})=>{
      if(!items.isConnected||!rows.length)return;
      items.innerHTML='<h3>Despesas e comprovantes</h3><dl class="editorial-facts">'+rows.map(item=>
        '<div><dt>'+esc(item.description||'Despesa')+'</dt><dd>'+esc(currency(item.total))+
        item.files.map(file=>'<div>'+esc(file.name)+' · <a href="'+esc(file.preview)+'" target="_blank" rel="noopener noreferrer">Visualizar</a> · <a href="'+esc(file.download)+'">Baixar</a></div>').join('')+'</dd></div>').join('')+'</dl>';
    }).catch(()=>{if(items.isConnected)items.textContent='Não foi possível consultar os comprovantes.';});
    const replacement=focusAction?dialog.querySelector('[data-editorial="'+focusAction+'"]:not(:disabled)'):null;
    replacement?.focus();
  }
  function edit(record,trigger){
    const draft=record||{date:END,end:END,client:'',tech:'',company:'',cities:[],type:'Operacional',refund:'Reembolsável',purpose:'',observation:''};
    const input=(name,label,attrs='',type='text')=>'<label class="filter-field"><span>'+label+'</span><input name="'+name+'" type="'+type+'" value="'+esc(draft[name]??'')+'" '+attrs+'></label>';
    dialog.innerHTML=header(record?'Editar '+recordName(record):'Novo relatório','Rascunho simulado')+
      '<form id="editorial-form"><div class="editorial-dialog-body editorial-form-grid">'+input('client','Cliente','required maxlength="120"')+input('tech','Técnico responsável','required maxlength="120"')+
      input('company','Empresa responsável','required maxlength="120"')+'<label class="filter-field"><span>Cidade / UF</span><input name="city" required maxlength="100" value="'+esc(draft.cities[0]||'')+'"></label>'+
      input('date','Início','required','date')+input('end','Fim','required','date')+
      '<label class="filter-field"><span>Tipo de relatório</span><select name="type">'+reportTypes.map(t=>option(t,t)).join('')+'</select></label>'+
      '<label class="filter-field"><span>Reembolso</span><select name="refund">'+option('Reembolsável','Reembolsável')+option('Não reembolsável','Não reembolsável')+'</select></label>'+
      (!record?'<label class="filter-field"><span>Valor da despesa (R$)</span><input name="value" type="number" value="0" min="0" max="9999999" step=".01" required></label>'+
        '<label class="filter-field"><span>Quilometragem</span><input name="km" type="number" value="0" min="0" max="99999" step=".1" required></label>':'')+
      '<label class="filter-field editorial-wide"><span>Motivo da viagem</span><textarea name="purpose" maxlength="500">'+esc(draft.purpose)+'</textarea></label>'+
      '<label class="filter-field editorial-wide"><span>Observações</span><textarea name="observation" maxlength="500">'+esc(draft.observation)+'</textarea></label>'+
      '</div><footer class="editorial-dialog-footer"><span>'+(remote?'Homologação':'Dados fictícios')+'</span><button class="button editorial-primary" type="submit">'+icon('save')+'Salvar</button></footer></form>';
    const form=dialog.querySelector('form');
    form.elements.type.value=draft.type;form.elements.refund.value=draft.refund;
    for(const name of ['date','end'])form.elements[name].addEventListener('input',()=>form.elements.end.setCustomValidity(''));
    form.addEventListener('submit',event=>{
      event.preventDefault();
      const {city,value,km,...values}=Object.fromEntries(new FormData(form));
      for(const k of ['client','tech','company'])values[k]=values[k].trim();
      if(values.end<values.date){form.elements.end.setCustomValidity('O fim deve ser igual ou posterior ao início.');form.elements.end.reportValidity();return}
      for(const [field,filled] of Object.entries({client:values.client,tech:values.tech,company:values.company,city:city.trim()})){
        if(!filled){form.elements[field].setCustomValidity('Preencha este campo.');form.elements[field].reportValidity();form.elements[field].addEventListener('input',()=>form.elements[field].setCustomValidity(''),{once:true});return}
      }
      const clientRecord=records.find(r=>r.client===values.client);
      const id=record?.id||data.next++;
      const fresh=!record?{status:statuses[0],total:Math.round(Number(value)*100),km:Number(km)}:{};
      const saved={...record,...values,...fresh,id,created:record?.created||id,
        cities:[...new Set([city.trim(),...draft.cities.slice(1)])],clients:[...new Set([values.client,...(draft.clients||[]).slice(1)])],
        team:[...new Set([values.tech,...(draft.team||[]).slice(1)])],
        beneficiary:values.refund==='Não reembolsável'?'':record?.beneficiary===record?.tech||!record?.beneficiary?values.tech:record.beneficiary,
        document:clientRecord?.document||mockDocument(id),
        items:record?.items||[{date:values.date,category:'Outras despesas',description:'Lançamento simulado',attachments:[],cents:fresh.total,km:fresh.km}]};
      if(!record){reset();filters.sort='recent'}
      save(id,saved,record?'Relatório atualizado neste navegador.':'Rascunho criado neste navegador.');
      preview(saved,trigger);
    });
    showDialog('edit',trigger);
    form.elements.client.focus();
  }
  function save(id,record,message){
    data.patches[id]=record;storage.set(key,data);refresh();render('update');
    find('feedback').hidden=false;find('feedback').textContent=message;
  }
  async function activate(event){
    const trigger=event.target.closest('[data-editorial]');
    if(!trigger)return;
    const action=trigger.dataset.editorial,record=records.find(r=>r.id===Number(trigger.dataset.id));
    switch(action){
      case 'sort-number':return change('sort',filters.sort==='number-asc'?'number-desc':'number-asc');
      case 'sort-option':
        find('sort-menu').hidePopover();change('sort',trigger.dataset.sortValue);find('sort-trigger').focus();return;
      case 'clear':reset();return render('update',{keepFocus:trigger});
      case 'clear-one':find(trigger.dataset.key).value='';return change(trigger.dataset.key,'');
      case 'previous':case 'next':case 'page':
        page=action==='page'?Number(trigger.dataset.page):page+(action==='next'?1:-1);
        return render('update',{keepFocus:trigger});
      case 'links':if(record)links(record,trigger.dataset.key,trigger);return;
      case 'close':return closeDialog();
      case 'preview':if(record)preview(record,trigger);return;
      case 'open-report':
        if(!record)return;
        if(remote)return remote.open(record);
        if(['Aprovado','Rejeitado'].includes(record.status)){onConsult?.(record,trigger);return}
        if([statuses[1],statuses[2]].includes(record.status)){onReview?.(record,trigger);return}
        return;
      case 'preview-prev':case 'preview-next': {
        const current=results.findIndex(r=>r.id===selected),index=current+(action==='preview-next'?1:-1);
        if(current<0||!results[index])return;
        const targetPage=Math.floor(index/pageSize);
        if(!remote&&page!==targetPage){page=targetPage;render('update')}
        return preview(results[index],trigger);
      }
      case 'new':return onCreate?openCreation(trigger):edit(null,trigger);
      case 'corporate':return onCorporate?.();
      case 'edit':
        if(record&&editable(record)){
          if(remote){closeDialog();return remote.edit(record.id);}
          edit(record,trigger);
        }
        return;
      case 'duplicate': {
        if(!record||!duplicable(record))return;
        if(remote){
          trigger.disabled=true;
          try{const copy=await remote.action(record.id,'duplicate');reset();remoteOptions=null;await render('update');
            const created=records.find(item=>item.id===copy.id);if(created)preview(created,trigger);
          }catch(error){find('feedback').textContent=error.message;find('feedback').hidden=false;}
          finally{trigger.disabled=false;}
          return;
        }
        const id=data.next++;
        const copy={...record,id,created:id,status:statuses[0],beneficiary:'',items:record.items.map(item=>({...item,attachments:[]}))};
        reset();filters.sort='recent';save(id,copy,'Cópia criada como rascunho, sem comprovantes.');
        return preview(copy,trigger);
      }
      case 'delete':
        if(record?.status!==statuses[0])return;
        dialog.innerHTML=header('Excluir rascunho','Confirmação')+'<div class="editorial-dialog-body"><p>Excluir '+recordName(record)+(remote?' do servidor':' deste navegador')+'? Esta ação não poderá ser desfeita.</p></div>'+
          '<footer class="editorial-dialog-footer">'+button('close','x','Cancelar',{text:'Cancelar'})+
          button('confirm-delete','trash-2','Confirmar exclusão',{text:'Excluir rascunho',attr:'data-id="'+record.id+'"'})+'</footer>';
        return showDialog('confirm',trigger);
      case 'confirm-delete':
        if(record?.status!==statuses[0])return;
        if(remote){
          if(!record.actions.delete)return;
          trigger.disabled=true;
          try{await remote.action(record.id,'delete');closeDialog();remoteOptions=null;await render('update');}
          catch(error){closeDialog();find('feedback').textContent=error.message;find('feedback').hidden=false;}
          finally{trigger.disabled=false;}
          return;
        }
        save(record.id,null,'Rascunho excluído deste navegador.');return closeDialog();
      case 'guide':
        dialog.innerHTML=header('Guia da listagem','Relatórios Técnicos')+'<div class="editorial-dialog-body"><dl class="editorial-facts">'+
          '<div><dt>Localizar</dt><dd>Busque por número, cliente, CNPJ/CPF simulado, técnico ou cidade. Combine a busca com os filtros de vínculo, status e período.</dd></div>'+
          '<div><dt>Consultar</dt><dd>Abra a prévia pelo número ou pelo ícone de olho. Percorra o recorte pelas setas ou abra os lançamentos do relatório completo.</dd></div>'+
          '<div><dt>Trabalhar com rascunhos</dt><dd>Crie, edite, duplique ou exclua quando a ação estiver disponível. As alterações ficam neste navegador.</dd></div></dl></div>';
        return showDialog('guide',trigger);
    }
  }
  return {
    show(){if(!root.children.length)init();refresh();render('navigation')},
    hide(){
      requestVersion++;clearTimeout(searchTimer);rowMotion?.revert();rowMotion=null;
      if(!root.children.length)return;
      hidePopover();
      for(const popup of [find('filters'),find('sort-menu')])if(popup.matches(':popover-open'))popup.hidePopover();
      if(creationMenu?.open)creationMenu.close();
      if(dialog.open)dialog.close();
    },
    setStatus(id,status){if(remote)return;const record=records.find(item=>item.id===Number(id));if(record)save(record.id,{...record,status},'Status atualizado apenas nesta simulação local.')},
    reveal,
  };
}
