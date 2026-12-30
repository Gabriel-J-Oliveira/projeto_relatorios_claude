import {during} from './liquid-pulse.mjs';
import {travelFormData} from './travel-form.mjs?v=5';
import {installReportLiquidEffects,setMunicipalitySearchCatalog} from './report-liquid-controls.mjs?v=5';

const GROUP_COMPANIES=[['blazius_e_lorenzetti','BLAZIUS E LORENZETTI'],['controlsul','CONTROLSUL'],['fiscalmax','FISCALMAX'],['casa_chico_de_pneus','CASA CHICO DE PNEUS']];
const STEPS=[['Dados Gerais','clipboard-list'],['Despesas','receipt-text'],['Quilometragem','route'],['Resumo','list-check']];

export function createReportCreationWorkspace({root,storage,getRecords,getPlaces,getMunicipalities,esc,icon,icons,motion,onBack,remote=null}){
  const KEY='report-creation-draft-v1';
  const today=new Date().toISOString().slice(0,10);
  const storedDraft=remote?null:storage.get(KEY,null);
  let catalog=null,requestId=null,saving=false,editId=null,original=null,revision='',autosaveRevision='',pendingAuto=null;
  const prefix=globalThis.LAB_BOOTSTRAP?.urlPrefix||'';
  let openVersion=0;
  let flushAutosave=null;
  let autosaveMessage='Rascunho não salvo';
  const entityOptions=kind=>kind==='client'?catalog?.clients:catalog?.technicians;
  const choice=item=>item.nome+' · #'+item.id;
  let draft=null,saveTimer=null,toastTimer=null,dialogReturn=null,pickerDraft=null,pickerReturn=null,initialized=false,activeStep='general',expensePicker=null,expenseTotalTween=null,kmPicker=null,kmPolicyRate=null,kmPolicyState='idle',kmPolicyPromise=null,kmRevealVersion=0,generalObserver=null;
  const kmSearchCache=new Map(),kmSuggestionResults=new Map(),kmSearchTimers=new Map(),kmSearchControllers=new Map(),kmSearchVersions=new Map(),kmRouteVersions=new Map();
  const emptyDraft=()=>({type:'Operacional',refund:'Reembolsável',responsible:'',team:[],clients:[],beneficiary:'',companyGroup:'',start:'',end:'',advance:'',cities:[{city:'',state:'',locality:'',address:'',observation:'',municipalityRef:''}],reasons:{},observation:'',expenses:[],kmSegments:[],internalKm:[],kmMapCollapsed:true,selectedKmSegment:''});
  const attachmentUrls=new Map();
  const data=()=>{draft||=hydrateDraft(storedDraft);draft.expenses||=[];draft.kmSegments||=[];draft.internalKm||=[];if(!Array.isArray(draft.internalKm))draft.internalKm=[draft.internalKm];if(draft.internalKm.length>1){const legacy=draft.internalKm;draft.internalKm=[{id:legacy[0]?.id||('internal-'+Date.now()),distance:String(legacy.reduce((sum,item)=>sum+kmNumber(item.distance),0)||''),observation:legacy.map(item=>String(item.observation||'').trim()).filter(Boolean).join(' · ')}]}if(draft.internalKm.length===1&&!draft.internalKm[0].id)draft.internalKm[0].id='internal-'+Date.now();if(draft.kmMapCollapsed===undefined)draft.kmMapCollapsed=true;return draft};
  const qs=(selector,scope=root)=>scope.querySelector(selector);
  function syncRemoteControls(){
    if(!remote)return;
    showAutosaveStatus(autosaveMessage);
    qsa('[data-create="import"]').forEach(el=>{el.hidden=true});
    const button=qs('.summary-footer button[disabled]');
    if(button){button.disabled=false;button.removeAttribute('aria-disabled');button.removeAttribute('title');button.dataset.create='send';button.textContent='Enviar para conferência';}
    const note=qs('.summary-footer .create-expense-footer-leading');if(note)note.textContent='Homologação · Gravação no ERP isolado';
    qsa('[data-create="save"]').forEach(el=>{if(el.textContent.includes('local'))el.textContent='Salvar rascunho';});
    const badge=qs('.create-progress-foot span:last-child');if(badge?.textContent==='Sem envio ao ERP')badge.textContent='Homologação';
    const internal=qs('#create-section-participants .create-business-note');
    if(internal&&!qs('[name=internalPurpose]')){
      internal.insertAdjacentHTML('afterend',generalField('Motivo da viagem','<input name="internalPurpose" value="'+esc(data().internalPurpose||'')+'">'));
      qs('[name=internalPurpose]').addEventListener('input',event=>{data().internalPurpose=event.target.value;scheduleSave();});
    }
  }
  if(remote)new MutationObserver(records=>{if(records.some(record=>record.target===root))syncRemoteControls()}).observe(root,{childList:true});
  const qsa=(selector,scope=root)=>[...scope.querySelectorAll(selector)];
  const focusField=field=>{if(!field)return null;if(field.type==='date'&&!field._flatpickr){field.dataset.liquidFocusPending='true';return field}const visible=field._flatpickr?.altInput||field;visible.focus?.({preventScroll:true});return visible};
  const chosenTechs=()=>[data().responsible,...data().team].filter(Boolean);
  const selectedReportTechs=()=>[...new Set(chosenTechs())];
  const clients=()=>remote?(catalog?.clients||[]).map(choice):[...new Set((getRecords()||[]).flatMap(record=>record.clients||[record.client]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const techs=()=>remote?(catalog?.technicians||[]).map(choice):[...new Set((getRecords()||[]).flatMap(record=>[record.tech,...(record.team||[])].filter(Boolean)))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const groups=()=>GROUP_COMPANIES.map(([,label])=>label);
  const groupLabel=value=>GROUP_COMPANIES.find(([key])=>key===value)?.[1]||'';
  const money=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(value)||0);
  const dateLabel=value=>value?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z')):'A definir';
  const entityRef=(kind,label)=>{const value=String(label||'').trim();if(remote)return entityOptions(kind)?.find(item=>choice(item)===value)?.id||'';return value?'lab:'+kind+':'+normalize(value).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''):''};
  const entityLabel=(kind,ref)=>{const value=String(ref||'');if(remote){const entry=entityOptions(kind)?.find(item=>String(item.id)===value);return entry?choice(entry):'';}if(!value.startsWith('lab:'+kind+':'))return value;const labels=kind==='client'?clients():kind==='technician'?techs():[];return labels.find(label=>entityRef(kind,label)===value)||''};
  const typeCodes={'Administrativo':'administrativo','Institucional':'institucional','Operacional':'operacional','Treinamento':'treinamento'};
  const typeLabels=Object.fromEntries(Object.entries(typeCodes).map(([label,code])=>[code,label]));
  const refundCodes={'Reembolsável':'reembolsavel','Não reembolsável':'nao_reembolsavel'};
  const refundLabels=Object.fromEntries(Object.entries(refundCodes).map(([label,code])=>[code,label]));
  const legacyGroupCode=value=>GROUP_COMPANIES.find(([code,label])=>code===value||label===value)?.[0]||'';
  function hydrateDraft(raw){
    const blank=emptyDraft();
    if(raw?.schemaVersion===2&&raw.report){
      const report=raw.report,ui=raw.ui||{};
      const clientsSelected=(report.clientes_relatorio||[]).map(ref=>entityLabel('client',ref)).filter(Boolean);
      const technicians=(report.tecnicos_equipe||[]).map(ref=>entityLabel('technician',ref)).filter(Boolean);
      const reasons=Object.fromEntries(Object.entries(report.motivos_clientes||{}).map(([ref,value])=>[entityLabel('client',ref),value]).filter(([label])=>label));
      const cities=(report.cidades||[]).map(city=>{const place=findMunicipality(city.cidade,city.uf);return {internationalId:city.cidade_internacional||'',municipalityRef:place?placeReference(place.city,place.uf):'',city:(city.cidade_internacional?city.label:'')||city.cidade||'',state:city.uf||'',locality:city.cidade_internacional?'internacional':place?.locality||'',address:city.endereco||'',observation:city.observacao||''}});
      const expenses=(report.despesas||[]).map((item,index)=>({
        id:ui.expenses?.[index]?.key||'expense-restored-'+index,dbId:item.id,date:item.data||'',type:item.tipo||'',description:item.descricao||'',value:item.valor||'',payer:item.quem_pagou||'tecnico',
        clients:(item.cliente_ids||[]).map(ref=>entityLabel('client',ref)).filter(Boolean),techs:(item.tecnico_ids||[]).map(ref=>entityLabel('technician',ref)).filter(Boolean),
        documentType:item.tipo_documento_comprovante||'',documentNumber:item.numero_documento_comprovante||'',observation:item.observacoes||'',hotelStart:item.data_inicio_hospedagem||'',hotelEnd:item.data_fim_hospedagem||'',
        attachments:[...(item.files||[]).map(file=>({...file,name:file.name.split(/[\\/]/).at(-1)})),...(ui.expenses?.[index]?.attachments||[]).filter(file=>!file.remove).map(({id,key,name,type,size,invalid})=>({id,key,name,type,size,invalid}))],collapsed:!!ui.expenses?.[index]?.collapsed,
      }));
      const kmSegments=(report.trechos||[]).map((item,index)=>({
        id:ui.kmSegments?.[index]?.key||'km-restored-'+index,dbId:item.id,date:item.data||'',origin:item.origem||'',destination:item.destino||'',
        originConfirmed:!!ui.kmSegments?.[index]?.originConfirmed,destinationConfirmed:!!ui.kmSegments?.[index]?.destinationConfirmed,
        originPoint:item.origem_lat&&item.origem_lon?{lat:item.origem_lat,lon:item.origem_lon,display_name:item.origem_endereco_completo||item.origem}:null,
        destinationPoint:item.destino_lat&&item.destino_lon?{lat:item.destino_lat,lon:item.destino_lon,display_name:item.destino_endereco_completo||item.destino}:null,
        distance:item.km||'',calculatedDistance:item.km_calculado_api||'',routeGeoJSON:item.rota_geojson||null,source:item.fonte_calculo_rota==='api'?'calculated':'manual',
        clients:(item.cliente_ids||[]).map(ref=>entityLabel('client',ref)).filter(Boolean),observation:item.observacao||'',
        relation:ui.kmSegments?.[index]?.relation||null,collapsed:!!ui.kmSegments?.[index]?.collapsed,
        legacyTechs:(ui.kmSegments?.[index]?.legacyTechs||[]).map(ref=>entityLabel('technician',ref)).filter(Boolean),localTechs:Array.isArray(ui.kmSegments?.[index]?.localTechs)?ui.kmSegments[index].localTechs.map(ref=>entityLabel('technician',ref)).filter(Boolean):undefined,attachments:ui.kmSegments?.[index]?.attachments||[],
      }));
      const internalKm=report.km_excedente_interno||report.observacao_km_excedente?[{id:ui.internalKmKey||'internal-restored',distance:report.km_excedente_interno||'',observation:report.observacao_km_excedente||''}]:[];
      return {type:typeLabels[report.tipo_relatorio]||blank.type,refund:refundLabels[report.tipo_reembolso]||blank.refund,
        responsible:entityLabel('technician',report.tecnico_responsavel),team:technicians,clients:clientsSelected,beneficiary:entityLabel('technician',report.tecnico_reembolso),
        companyGroup:groupLabel(report.empresa_grupo),start:report.data_inicio||'',end:report.data_fim||'',advance:report.valor_adiantamento||'',cities:cities.length?cities:blank.cities,reasons,
        observation:report.observacoes||'',internalPurpose:report.motivo||'',expenses,kmSegments,internalKm,kmMapCollapsed:ui.kmMapCollapsed!==false,selectedKmSegment:ui.selectedKmSegment||'',legacyKmTechWarning:kmSegments.some(segment=>segment.legacyTechs.length)};
    }
    if(!raw||typeof raw!=='object')return blank;
    const legacy={...blank,...raw,companyGroup:groupLabel(legacyGroupCode(raw.companyGroup))};
    legacy.cities=(legacy.cities||blank.cities).map(city=>{const place=findMunicipality(city.city,city.state);return {...city,municipalityRef:place?placeReference(place.city,place.uf):'',state:place?.uf||city.state||'',locality:place?.locality||'',}});
    legacy.kmSegments=(legacy.kmSegments||[]).map(segment=>({...segment,legacyTechs:segment.legacyTechs||segment.techs||[],attachments:segment.attachments||[]}));
    return legacy;
  }
  function placeReference(city,state=''){
    const match=findMunicipality(city,state);
    if(remote)return match?.code||'';
    return match?'lab:municipality:'+String(match.code||normalize([match.city,match.uf].filter(Boolean).join('-')).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')):'';
  }
  const municipalityLabel=place=>place?place.city+' - '+place.uf:'';
  const localityLabel=value=>({capital:'Capital',interior:'Interior',fronteira:'Fronteira'})[String(value||'').toLowerCase()]||'Interior';
  const municipalities=()=>remote?(catalog?.municipalities||[]):getMunicipalities?.()||getPlaces?.()||[];
  function findMunicipality(city,state=''){
    const query=normalize(city||'').trim(),uf=String(state||'').trim().toUpperCase();
    if(!query)return null;
    const matches=municipalities().filter(place=>{if(typeof place==='string')return normalize(place)===query;const name=normalize(place.city||''),label=normalize(municipalityLabel(place));return (name===query||label===query)&&(!uf||String(place.uf||'').toUpperCase()===uf)});
    return matches.length===1?matches[0]:matches.find(place=>normalize(municipalityLabel(place))===query)||null;
  }
  function cityHeaderLabel(city){if(city.internationalId)return 'Internacional';const place=findMunicipality(city.city,city.state);return place?municipalityLabel(place)+' · '+localityLabel(place.locality):city.city?city.city+(city.state?' - '+city.state:'')+' · selecione um município':'Selecione um município';}
  function updateCityHeader(index){const city=data().cities[index],row=qs('.create-city[data-city-index="'+index+'"]');if(!city||!row)return;const title=qs('.create-city-title strong',row),meta=qs('.create-city-title small',row);if(title)title.textContent=city.city||'Nova cidade';if(meta)meta.textContent=cityHeaderLabel(city)}
  function updateCityCount(){const count=data().cities.filter(city=>city.city.trim()).length,node=qs('[data-section-heading="create-section-cities"] .create-section-meta');if(node)node.textContent=String(count).padStart(2,'0')+' '+(count===1?'LOCALIDADE':'LOCALIDADES')}
  function revealListRow(row,onComplete){if(!row){onComplete?.();return}if(!motionOK()||!window.gsap){onComplete?.();return}window.gsap.fromTo(row,{opacity:0,y:14},{opacity:1,y:0,duration:.4,ease:'power2.out',overwrite:true,clearProps:'opacity,transform',onComplete})}
  function collapseListRow(row,finish){if(!row)return finish?.();if(!motionOK()||!window.gsap){finish?.();return}window.gsap.killTweensOf(row);row.inert=true;row.setAttribute('aria-hidden','true');const height=row.getBoundingClientRect().height;window.gsap.fromTo(row,{height,opacity:1,y:0},{height:0,opacity:0,y:-8,paddingTop:0,paddingBottom:0,marginTop:0,marginBottom:0,borderWidth:0,duration:.4,ease:'power2.inOut',overwrite:true,onComplete:finish})}
  function serializeDraft(value=data()){
    const confirmedPoint=(segment,field)=>segment[field+'Confirmed']&&segment[field+'Point']?segment[field+'Point']:null;
    return {schemaVersion:2,identityNamespace:'analytics-lab-fake',report:{
      tipo_relatorio:typeCodes[value.type]||'',tipo_reembolso:refundCodes[value.refund]||'',tecnico_responsavel:entityRef('technician',value.responsible),
      tecnicos_equipe:value.team.map(label=>entityRef('technician',label)).filter(Boolean),tecnico_reembolso:entityRef('technician',value.beneficiary),
      empresa_grupo:value.refund==='Não reembolsável'?legacyGroupCode(value.companyGroup):'',data_inicio:value.start,data_fim:value.end,valor_adiantamento:value.advance||'0',
      clientes_relatorio:value.refund==='Reembolsável'?value.clients.map(label=>entityRef('client',label)).filter(Boolean):[],
      motivos_clientes:value.refund==='Reembolsável'?Object.fromEntries(value.clients.map(label=>[entityRef('client',label),value.reasons[label]||''])):{},
      cidades:value.cities.map(city=>({id:city.dbId,municipio:city.municipalityRef||'',cidade_internacional:city.internationalId||'',cidade:city.city||'',uf:city.state||'',tipo_localidade:city.locality||'',endereco:city.address||'',ordem:value.cities.indexOf(city),observacao:city.observation||''})),
      observacoes:value.observation||'',...(remote?{motivo:value.internalPurpose||''}:{}),km_excedente_interno:value.internalKm[0]?.distance||'0',observacao_km_excedente:value.internalKm[0]?.observation||'',
      despesas:value.expenses.map((item,index)=>({
        id:item.dbId,data:item.date,tipo:item.type,descricao:item.description,valor:item.value,quem_pagou:item.payer||'tecnico',data_inicio_hospedagem:item.hotelStart||'',data_fim_hospedagem:item.hotelEnd||'',
        tipo_documento_comprovante:item.documentType||'',numero_documento_comprovante:item.documentNumber||'',observacoes:item.observation||'',
        cliente_ids:(item.clients||[]).map(label=>entityRef('client',label)).filter(Boolean),tecnico_ids:(item.techs||[]).map(label=>entityRef('technician',label)).filter(Boolean),ordem:index,
      })),
      trechos:value.kmSegments.map((segment,index)=>{
        const origin=confirmedPoint(segment,'origin'),destination=confirmedPoint(segment,'destination');
        return {id:segment.dbId,data:segment.date,origem:segment.origin,origem_endereco_completo:origin?.display_name||'',origem_lat:origin?.lat||'',origem_lon:origin?.lon||'',
          destino:segment.destination,destino_endereco_completo:destination?.display_name||'',destino_lat:destination?.lat||'',destino_lon:destination?.lon||'',
          km:segment.distance,km_calculado_api:segment.calculatedDistance||'',km_informado:segment.source==='manual'?segment.distance:'',diferenca_km_percentual:'',
          fonte_calculo_rota:segment.source==='calculated'?'api':'manual',rota_geojson:segment.routeGeoJSON||{},valor_km:'',observacao:segment.observation||'',
          cliente_ids:(segment.clients||[]).map(label=>entityRef('client',label)).filter(Boolean),ordem:index};
      }),
    },ui:{kmMapCollapsed:value.kmMapCollapsed!==false,selectedKmSegment:value.selectedKmSegment||'',internalKmKey:value.internalKm[0]?.id||'',
      expenses:value.expenses.map(item=>({key:item.id,collapsed:!!item.collapsed,attachments:(item.attachments||[]).map(({id,key,name,type,size,invalid,remove})=>({id,key,name,type,size,invalid,remove}))})),
      kmSegments:value.kmSegments.map(item=>({key:item.id,collapsed:!!item.collapsed,originConfirmed:!!item.originConfirmed,destinationConfirmed:!!item.destinationConfirmed,
        relation:item.relation||null,legacyTechs:(item.legacyTechs||[]).map(label=>entityRef('technician',label)).filter(Boolean),localTechs:(item.localTechs||[]).map(label=>entityRef('technician',label)).filter(Boolean),
        attachments:(item.attachments||[]).map(({id,key,name,type,size,invalid})=>({id,key,name,type,size,invalid}))})),
    }};
  }
  function saveDraft(){if(!remote)storage.set(KEY,serializeDraft(data()))}
  function showAutosaveStatus(message){
    autosaveMessage=message;
    const label=qs('#create-save-state span');
    if(label)label.textContent=message;
  }
  function flushDraft(){
    clearTimeout(saveTimer);
    flushAutosave?.();
    saveDraft();
  }
  async function saveToServer(action){
    if(saving)return;
    saving=true;
    flushDraft();
    try{
      await pendingAuto;
      const body=await travelFormData(serializeDraft(),requestId,action,loadBlob,original);
      body.set('revision',revision);
      const saved=await during(root.querySelector('.create-shell')||root,action==='enviar'?'Enviando relatório':'Salvando rascunho',()=>remote.save(body,editId),'inline');
      draft=null;root.hidden=true;onBack?.(saved);
    }catch(error){showToast(error.message);}
    finally{saving=false;}
  }
  const flag=(condition,label,section)=>'<button type="button" class="create-check '+(condition?'is-done':'')+'" data-create="section-go" data-section="'+section+'">'+icon(condition?'check':'circle')+esc(label)+'</button>';
  const motionOK=()=>motion?.()&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&window.gsap;
  function issues(){
    const d=data(),assigned=chosenTechs(),errors=[];
    if(d.refund==='Reembolsável'&&!d.clients.length)errors.push('Selecione ao menos um cliente.');
    if(!d.responsible)errors.push('Defina o técnico responsável.');
    if(d.refund==='Reembolsável'&&assigned.length>1&&!assigned.includes(d.beneficiary))errors.push('Escolha um beneficiário entre os técnicos envolvidos.');
    if(d.refund==='Não reembolsável'&&!d.companyGroup)errors.push('Informe a empresa do grupo responsável pelo custo.');
    if(!d.start||!d.end)errors.push('Informe o período da viagem.');
    else if(d.end<d.start)errors.push('A data final deve ser igual ou posterior à inicial.');
    if(d.start>today||d.end>today)errors.push('As datas do relatório não podem estar no futuro.');
    const cityRows=d.cities.filter(city=>city.city.trim()||city.address.trim()||city.observation.trim());
    if(!cityRows.length)errors.push('Informe ao menos uma cidade atendida.');
    else if(cityRows.some(city=>!city.city.trim()))errors.push('Informe a cidade em cada localidade preenchida.');
    if(d.refund==='Reembolsável'&&d.clients.some(client=>!(d.reasons[client]||'').trim()))errors.push('Informe o motivo da viagem para cada cliente.');
    return errors;
  }
  function progress(){
    const d=data(),assigned=chosenTechs(),required=d.refund==='Reembolsável'?['clientes','responsável','período','cidade','motivos']:['empresa','responsável','período','cidade'];
    const done={clientes:d.refund!=='Reembolsável'||d.clients.length>0,empresa:d.refund!=='Não reembolsável'||!!d.companyGroup,
      responsável:!!d.responsible,período:!!d.start&&!!d.end&&d.end>=d.start&&d.start<=today&&d.end<=today,
      cidade:d.cities.some(city=>city.city.trim()),motivos:d.refund!=='Reembolsável'||(d.clients.length>0&&d.clients.every(client=>(d.reasons[client]||'').trim()))};
    return {required,done,assigned};
  }
  function checklistMarkup(){
    const d=data(),p=progress();
    return flag(d.refund==='Reembolsável'?p.done.clientes:p.done.empresa,d.refund==='Reembolsável'?'Clientes vinculados':'Empresa do grupo','create-section-classification')+
      flag(p.done.responsável,'Equipe e responsável','create-section-participants')+
      flag(p.done.período,'Período da viagem','create-section-trip')+
      flag(p.done.cidade,'Cidades atendidas','create-section-cities')+
      (d.refund==='Reembolsável'?flag(p.done.motivos,'Motivos por cliente','create-section-participants'):'');
  }
  function sectionHeader(number,title,subtitle,meta='',section=''){
    return '<header class="create-section-head" '+(section?'data-section-heading="'+section+'"':'')+'><span class="create-section-number">'+number+'</span><div><h2>'+title+'</h2><p>'+subtitle+'</p></div>'+(meta?'<span class="create-section-meta">'+meta+'</span>':'')+'</header>';
  }
  function generalField(label,control,extra='',help=''){
    return '<label class="create-expense-field create-general-field '+extra+'"><span class="create-expense-control-shell"><span class="create-expense-label">'+label+'</span>'+control+'</span>'+(help?'<small>'+help+'</small>':'')+'</label>';
  }
  function tripDuration(start,end){
    if(!start||!end||end<start)return null;
    const from=Date.parse(start+'T00:00:00Z'),to=Date.parse(end+'T00:00:00Z');
    return Number.isFinite(from)&&Number.isFinite(to)?Math.floor((to-from)/86400000)+1:null;
  }
  function multiPicker(kind,title,values,selected,placeholder){
    const selection=selected.length?selected.map(item=>'<span class="create-selected-chip">'+esc(item)+'<button type="button" data-create="remove-'+kind+'" data-value="'+esc(item)+'" aria-label="Remover '+esc(item)+'">'+icon('x')+'</button></span>').join(''):'<span class="create-picker-empty">'+placeholder+'</span>';
    return '<div class="create-picker create-expense-field create-general-field create-general-picker '+(selected.length?'is-filled':'is-empty')+'" data-picker-field="'+kind+'"><span class="create-expense-control-shell"><span class="create-expense-label">'+title+'</span><span class="create-picker-value">'+selection+'<button type="button" class="create-picker-trigger" data-create="picker-open" data-kind="'+kind+'" aria-haspopup="dialog">'+icon('plus')+' Adicionar</button></span></span></div>';
  }
  function pickerRows(kind,values){
    return values.map((value,index)=>'<tr data-picker-row><td><input type="checkbox" data-create-option="'+kind+'" value="'+esc(value)+'" aria-label="Selecionar '+esc(value)+'"></td><th scope="row"><span>'+esc(value)+'</span>'+(kind==='client'?'<small>Cliente '+String(index+1).padStart(2,'0')+'</small>':'')+'</th><td><span class="create-picker-record-type">'+(kind==='client'?'Cliente':'Técnico')+'</span></td></tr>').join('')||'<tr><td colspan="3" class="create-selection-empty">Nenhum registro disponível.</td></tr>';
  }
  function pickerDialogMarkup(kind,title,values){
    return '<dialog class="create-selection-dialog" data-picker-dialog="'+kind+'" aria-labelledby="create-picker-title-'+kind+'"><header><div><p class="create-kicker">SELEÇÃO MÚLTIPLA · '+(kind==='client'?'ATENDIMENTO':'EQUIPE')+'</p><h2 id="create-picker-title-'+kind+'">Selecionar '+title.toLocaleLowerCase('pt-BR')+'</h2></div><button type="button" class="icon-button" data-create="picker-close" data-kind="'+kind+'" aria-label="Fechar seleção">'+icon('x')+'</button></header><section class="create-selection-body"><label class="create-picker-search">'+icon('search')+'<input type="search" data-picker-search="'+kind+'" placeholder="Buscar por nome" aria-label="Buscar '+title.toLocaleLowerCase('pt-BR')+'"></label><div class="create-selection-table-wrap"><table class="create-selection-table"><caption class="visually-hidden">Opções de '+title.toLocaleLowerCase('pt-BR')+'</caption><thead><tr><th scope="col"><span class="visually-hidden">Selecionar</span></th><th scope="col">Nome</th><th scope="col">Tipo</th></tr></thead><tbody>'+pickerRows(kind,values)+'</tbody></table></div></section><footer><span data-picker-count="'+kind+'" role="status">0 selecionados</span><div><button type="button" class="button soft" data-create="picker-cancel" data-kind="'+kind+'">Cancelar</button><button type="button" class="button create-picker-apply" data-create="picker-apply" data-kind="'+kind+'">'+icon('check')+' Aplicar seleção</button></div></footer></dialog>';
  }
  function beneficiaryMarkup(){
    const p=progress(),d=data();
    return generalField('Beneficiário do reembolso','<select name="beneficiary" '+(!p.assigned.length?'disabled':'')+'><option value="">'+(!p.assigned.length?'Defina a equipe primeiro':'Selecione o beneficiário')+'</option>'+p.assigned.map(tech=>'<option '+(tech===d.beneficiary?'selected':'')+'>'+esc(tech)+'</option>').join('')+'</select>','create-beneficiary-field',p.assigned.length===1?'Atribuído automaticamente ao único técnico.':p.assigned.length>1?'Escolha alguém da equipe selecionada.':'Disponível após definir a equipe.');
  }
  function clientRowMarkup(client){
    const reason=data().reasons[client]||'',filled=!!reason.trim();
    return '<article class="create-client-row '+(filled?'is-complete':'is-pending')+'" data-reason-card data-client="'+esc(client)+'"><div class="create-client-row-name"><strong>'+esc(client)+'</strong><small class="create-client-row-state" aria-live="polite">'+(filled?'Justificativa preenchida':'Justificativa pendente')+'</small></div><label class="create-expense-field create-general-field create-client-reason"><span class="create-expense-control-shell"><span class="create-expense-label">Motivo da viagem</span><textarea data-reason="'+esc(client)+'" rows="1" maxlength="500" required aria-label="Motivo da viagem para '+esc(client)+'" placeholder="Informe o motivo · obrigatório">'+esc(reason)+'</textarea></span></label><button type="button" class="create-client-remove" data-create="remove-client" data-value="'+esc(client)+'" aria-label="Remover '+esc(client)+'">'+icon('x')+'</button></article>';
  }
  function clientWorkspaceMarkup(){
    const d=data(),count=d.clients.length,filled=d.clients.filter(client=>(d.reasons[client]||'').trim()).length;
    return '<div class="create-client-workspace"><header class="create-client-list-head"><div><span class="create-label">Clientes atendidos</span><span class="create-reasons-summary" data-reasons-summary role="status">'+filled+' de '+count+' '+(count===1?'justificativa':'justificativas')+'</span></div><button type="button" class="create-picker-trigger" data-create="picker-open" data-kind="client" aria-haspopup="dialog">'+icon('plus')+' Adicionar clientes</button></header><div class="create-client-columns" aria-hidden="true"><span>Cliente</span><span>Motivo da viagem</span><span></span></div><div class="create-client-rows">'+d.clients.map(clientRowMarkup).join('')+(count?'':'<div class="create-client-empty">Selecione os clientes atendidos para informar uma justificativa por cliente.</div>')+'</div></div>';
  }
  function asideSummaryMarkup(){
    const d=data(),p=progress(),completion=p.required.filter(key=>p.done[key]).length,ratio=Math.round(completion/p.required.length*100),cities=d.cities.filter(city=>city.city.trim()).length,duration=tripDuration(d.start,d.end),team=p.assigned.length;
    const destination=d.refund==='Reembolsável'?'Beneficiário':'Empresa responsável';
    const recipient=d.refund==='Reembolsável'?(d.beneficiary||'A definir'):(d.companyGroup||'A definir');
    return '<section class="create-aside-block create-readiness"><header class="create-aside-overview"><div><span class="create-aside-label">RASCUNHO · DADOS GERAIS</span><p>Prontidão desta etapa</p></div><div class="create-readiness-ring" style="--readiness:'+ratio+'%" role="img" aria-label="'+completion+' de '+p.required.length+' itens essenciais preparados"><span><strong>'+completion+'</strong><small>/ '+p.required.length+'</small></span></div></header><div class="create-checklist">'+checklistMarkup()+'</div><div class="create-aside-note">'+icon('shield-check')+' Esta etapa pode permanecer incompleta. Não representa a validação final do relatório.</div></section><section class="create-aside-block create-aside-summary"><span class="create-aside-label">RESUMO DO ATENDIMENTO</span><div class="create-aside-metrics"><div><strong data-aside-count="clients">'+(d.refund==='Reembolsável'?d.clients.length:'—')+'</strong><span>clientes</span></div><div><strong data-aside-count="team">'+team+'</strong><span>'+ (team===1?'técnico':'técnicos')+'</span></div><div><strong data-aside-count="cities">'+cities+'</strong><span>'+ (cities===1?'cidade':'cidades')+'</span></div><div><strong data-aside-count="duration">'+(duration==null?'—':duration)+'</strong><span data-aside-duration-unit>'+(duration==null?'período pendente':duration===1?'dia corrido':'dias corridos')+'</span></div></div><div class="create-aside-recipient"><span>'+destination+'</span><strong data-aside-recipient>'+esc(recipient)+'</strong></div></section>';
  }
  function refreshAsideSummary(){
    const aside=qs('.create-aside');if(!aside)return;
    const d=data(),p=progress(),completion=p.required.filter(key=>p.done[key]).length,ratio=Math.round(completion/p.required.length*100),cities=d.cities.filter(city=>city.city.trim()).length,duration=tripDuration(d.start,d.end),team=p.assigned.length;
    const ring=qs('.create-readiness-ring',aside);if(ring){ring.style.setProperty('--readiness',ratio+'%');ring.setAttribute('aria-label',completion+' de '+p.required.length+' itens essenciais preparados');ring.querySelector('strong').textContent=completion;ring.querySelector('small').textContent='/ '+p.required.length;}
    const checklist=qs('.create-checklist',aside);if(checklist)checklist.innerHTML=checklistMarkup();
    const values={clients:d.refund==='Reembolsável'?d.clients.length:'—',team,cities,duration:duration==null?'—':duration};
    Object.entries(values).forEach(([key,value])=>{const node=qs('[data-aside-count="'+key+'"]',aside);if(node)node.textContent=value});
    const labels=qs('.create-aside-metrics',aside)?.querySelectorAll('div span');if(labels?.length){labels[1].textContent=team===1?'técnico':'técnicos';labels[2].textContent=cities===1?'cidade':'cidades';labels[3].textContent=duration==null?'período pendente':duration===1?'dia corrido':'dias corridos'}
    const recipient=qs('[data-aside-recipient]',aside);if(recipient)recipient.textContent=d.refund==='Reembolsável'?(d.beneficiary||'A definir'):(d.companyGroup||'A definir');
  }
  function observeGeneralSections(){
    generalObserver?.disconnect();
    if(!('IntersectionObserver'in window))return;
    generalObserver=new IntersectionObserver(entries=>{const visible=entries.filter(entry=>entry.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];if(!visible)return;qsa('.create-check').forEach(button=>button.classList.toggle('is-viewing',button.dataset.section===visible.target.id));},{rootMargin:'-18% 0px -62% 0px',threshold:[0,.2,.5]});
    qsa('#create-form .create-section').forEach(section=>generalObserver.observe(section));
  }
  const expenseTypes=[['alimentacao','Alimentação'],['hospedagem','Hospedagem'],['combustivel','Combustível'],['pedagio','Pedágio'],['passagem','Passagem'],['transporte','Transporte'],['estacionamento','Estacionamento'],['material','Material / Ferramentas'],['comunicacao','Comunicação / Telefone'],['outros','Outros']];
  const expenseById=id=>data().expenses.find(expense=>expense.id===id);
  const parseExpenseCents=value=>{const text=String(value||'').trim().replace(/[R$\s]/g,'');if(!text)return 0;const normalized=text.includes(',')?text.replace(/\./g,'').replace(',','.'):text;const amount=Number(normalized);return Number.isFinite(amount)?Math.round(amount*100):NaN};
  const parseExpenseAmount=value=>parseExpenseCents(value)/100;
  const expenseTotalCents=()=>data().expenses.reduce((sum,expense)=>sum+(parseExpenseCents(expense.value)||0),0);
  const expenseTotal=()=>expenseTotalCents()/100;
  function expenseErrors(expense){
    const errors=[],add=(field,message)=>errors.push({field,message}),cents=parseExpenseCents(expense.value);
    if(!expense.date)add('date','Informe a data da despesa.');
    else if(expense.date>today)add('date','A data da despesa não pode ser futura.');
    else if(data().start&&data().end&&(expense.date<data().start||expense.date>data().end))add('date','A data deve estar dentro do período da viagem.');
    if(!expense.type)add('type','Selecione o tipo de despesa.');
    if(!expense.description?.trim())add('description','Informe a descrição ou fornecedor.');
    if(!expense.value)add('value','Informe o valor.');else if(!Number.isFinite(cents)||cents<=0)add('value','O valor deve ser maior que zero.');
    if(expense.type==='hospedagem'){
      if(!expense.hotelStart)add('hotelStart','Informe a data de entrada.');
      if(!expense.hotelEnd)add('hotelEnd','Informe a data de saída.');
      if(expense.hotelStart&&expense.hotelEnd&&expense.hotelEnd<=expense.hotelStart)add('hotelEnd','A saída deve ser posterior à entrada.');
    }
    if((expense.attachments||[]).length||expense.documentNumber?.trim())if(!expense.documentType)add('documentType','Informe se o documento é Nota Fiscal ou Recibo.');
    if(expense.documentType==='nota_fiscal'&&!expense.documentNumber?.trim())add('documentNumber','Informe o número da Nota Fiscal.');
    const documentNumber=normalize(expense.documentNumber);
    if(documentNumber&&data().expenses.some(other=>other.id!==expense.id&&normalize(other.documentNumber)===documentNumber))add('documentNumber','Este número de documento já está em outro lançamento deste rascunho.');
    if((expense.clients||[]).some(client=>!data().clients.includes(client)))add('clients','Há cliente vinculado que não está mais selecionado nos Dados Gerais; revise este vínculo.');
    if((expense.techs||[]).some(tech=>!selectedReportTechs().includes(tech)))add('techs','Há técnico vinculado que não está mais na equipe dos Dados Gerais; revise este vínculo.');
    for(const attachment of expense.attachments||[])if(attachment.invalid)add('attachments',attachment.invalid);
    if(attachmentTotal()>1024*1024*1024)add('attachments','O conjunto de comprovantes excede 1.024 MB por relatório.');
    return errors;
  }
  function attachmentTotal(){return data().expenses.reduce((sum,expense)=>sum+(expense.attachments||[]).reduce((inner,file)=>inner+(Number(file.size)||0),0),0)}
  function attachmentStats(){const used=attachmentTotal(),files=data().expenses.reduce((sum,expense)=>sum+(expense.attachments||[]).length,0),limit=1024*1024*1024;return {used,files,limit,available:Math.max(0,limit-used),status:used>limit?'over':used>=limit*.8?'near':'normal',excess:Math.max(0,used-limit)}}
  function attachmentMegabytes(bytes,minimumFractionDigits=1){return (bytes/(1024*1024)).toLocaleString('pt-BR',{minimumFractionDigits,maximumFractionDigits:1})}
  function attachmentUsageMarkup(){const stats=attachmentStats(),statusLabel=stats.status==='over'?'Limite excedido':stats.status==='near'?'Próximo do limite':'Dentro do limite';return '<div class="create-attachment-usage-wrap"><button type="button" class="create-attachment-usage is-'+stats.status+'" data-expense="attachment-usage" popovertarget="create-attachment-usage" popovertargetaction="toggle" aria-controls="create-attachment-usage" aria-haspopup="dialog" aria-expanded="false" aria-label="Comprovantes: '+attachmentMegabytes(stats.used)+' MB de 1.024 MB. '+statusLabel+'">'+icon('paperclip')+'<strong>'+attachmentMegabytes(stats.used)+' MB / 1.024 MB</strong><span class="create-attachment-usage-state">'+statusLabel+'</span></button><section class="create-attachment-usage-popover report-liquid-dropdown" id="create-attachment-usage" popover="auto" role="dialog" aria-labelledby="create-attachment-usage-title" style="--liquid-menu-bg:var(--create-raised);--liquid-menu-ink:var(--create-ink);--liquid-menu-dim:var(--create-dim);--liquid-menu-line:var(--create-line);--liquid-menu-accent:var(--create-accent)"><header><div><strong id="create-attachment-usage-title">Utilização de anexos</strong><small>Limite conjunto por relatório</small></div><button type="button" data-expense="attachment-usage-close" popovertarget="create-attachment-usage" popovertargetaction="hide" aria-label="Fechar resumo de anexos">'+icon('x')+'</button></header><dl><div><dt>Arquivos</dt><dd>'+stats.files+' '+(stats.files===1?'arquivo':'arquivos')+'</dd></div><div><dt>Espaço utilizado</dt><dd>'+attachmentMegabytes(stats.used)+' MB</dd></div><div><dt>Espaço disponível</dt><dd>'+attachmentMegabytes(stats.available,0)+' MB</dd></div></dl>'+(stats.status==='over'?'<p class="create-attachment-usage-note is-over">Excedido em '+attachmentMegabytes(stats.excess)+' MB.</p>':stats.status==='near'?'<p class="create-attachment-usage-note is-near">O espaço disponível está próximo do limite.</p>':'')+'</section></div>'}
  function expenseError(expense,field){const found=expenseErrors(expense).find(error=>error.field===field);return found?'<small class="create-expense-error">'+esc(found.message)+'</small>':''}
  function expenseField(expense,field,label,control,extra=''){const error=expenseErrors(expense).some(item=>item.field===field),filled=!!String(expense[field]||'').trim();return '<label class="create-expense-field '+extra+' '+(error?'has-error':'')+' '+(filled?'is-filled':'is-empty')+'"><span class="create-expense-control-shell"><span class="create-expense-label">'+label+'</span>'+control+'</span>'+expenseError(expense,field)+'</label>'}
  function expenseSegmentField(expense,field,label,options,extra=''){
    if(field==='payer'&&!expense.payer)expense.payer='tecnico';
    const selected=expense[field]||'',invalid=expenseErrors(expense).some(item=>item.field===field),count=options.length;
    const choices=options.map(([value,title,glyph])=>'<label><input type="radio" name="expense-'+expense.id+'-'+field+'" data-expense-field="'+field+'" value="'+value+'" '+(selected===value?'checked':'')+'><span>'+icon(glyph)+title+'</span></label>').join('');
    if(field==='payer')return '<div class="create-expense-field '+extra+' '+(invalid?'has-error':'')+' '+(selected?'is-filled':'is-empty')+'"><div class="create-payer-integrated"><span class="create-expense-label">'+label+'</span><div class="create-expense-segments is-integrated" role="radiogroup" aria-label="'+label+'" style="--segment-count:'+count+'">'+choices+'</div></div>'+expenseError(expense,field)+'</div>';
    return '<div class="create-expense-field '+extra+' '+(invalid?'has-error':'')+' '+(selected?'is-filled':'is-empty')+'"><span class="create-expense-label">'+label+'</span><div class="create-expense-segments" role="radiogroup" aria-label="'+label+'" style="--segment-count:'+count+'">'+choices+'</div>'+expenseError(expense,field)+'</div>';
  }
  function expenseSummary(expense){
    const errors=expenseErrors(expense),label=expenseTypes.find(([key])=>key===expense.type)?.[1]||'Categoria pendente',attachments=expense.attachments?.length||0;
    return '<div class="create-expense-summary-main"><span class="create-expense-date">'+(expense.date?dateLabel(expense.date):'Data pendente')+'</span><strong>'+esc(label)+'</strong><span class="create-expense-description">'+esc(expense.description||'Descrição ou fornecedor pendente')+'</span></div><div class="create-expense-summary-value">'+money(parseExpenseAmount(expense.value))+'</div><div class="create-expense-summary-meta"><span class="create-expense-state '+(errors.length?'is-pending':'is-ready')+'">'+icon(errors.length?'circle-alert':'circle-check')+(errors.length?errors.length+' pendência'+(errors.length===1?'':'s'):'Completa')+'</span><span>'+icon('paperclip')+' '+attachments+' comprovante'+(attachments===1?'':'s')+'</span><span>'+icon('users-round')+' '+(expense.clients?.length||0)+' cliente'+(expense.clients?.length===1?'':'s')+' · '+(expense.techs?.length||0)+' técnico'+(expense.techs?.length===1?'':'s')+'</span></div>';
  }
  function expenseRow(expense,index){
    const errors=expenseErrors(expense);if(errors.length)expense.collapsed=false;
    const hidden=expense.collapsed?'hidden':'';
    const options=expenseTypes.map(([value,label])=>'<option value="'+value+'" '+(expense.type===value?'selected':'')+'>'+label+'</option>').join('');
    const entityPicker=(kind,title,choices,selected)=>{const visible=selected.slice(0,1),overflow=Math.max(0,selected.length-visible.length),summary=selected.length?'<span class="create-entity-summary">'+visible.map(name=>'<span class="create-entity-chip" title="'+esc(name)+'">'+esc(name)+'</span>').join('')+(overflow?'<span class="create-entity-overflow">+'+overflow+'</span>':'')+'</span>':'<span class="create-entity-placeholder">'+(choices.length?'Selecionar '+(kind==='client'?'clientes':'técnicos'):'Indisponível nos Dados Gerais')+'</span>';return '<div class="create-expense-field create-expense-entity-field '+(selected.length?'is-filled':'is-empty')+'"><span class="create-expense-control-shell"><span class="create-expense-label">'+title+'</span><button type="button" class="create-expense-entity-trigger" data-expense="entity-picker" data-expense-id="'+expense.id+'" data-kind="'+kind+'" title="'+esc(selected.join(', '))+'" aria-label="'+title+': '+esc(selected.length?selected.join(', '):choices.length?'Selecionar registros':'Indisponível nos Dados Gerais')+'" '+(!choices.length&&!selected.length?'disabled':'')+'>'+icon(kind==='client'?'building-2':'user-round')+summary+'</button></span><small>'+(kind==='client'&&!data().clients.length?'Nenhum cliente vinculado nos Dados Gerais.':kind==='tech'&&!selectedReportTechs().length?'Defina a equipe nos Dados Gerais.':'Somente vínculos selecionados nos Dados Gerais.')+'</small>'+expenseError(expense,kind==='client'?'clients':'techs')+'</div>'};
    const files=(expense.attachments||[]).map(file=>'<div class="create-expense-file" data-attachment-id="'+file.id+'"><button type="button" class="create-expense-file-preview" data-expense="preview" data-expense-id="'+expense.id+'" data-file-id="'+file.id+'">'+(file.type?.startsWith('image/')&&attachmentUrls.has(file.key)?'<img src="'+attachmentUrls.get(file.key)+'" alt="Prévia de '+esc(file.name)+'">':icon(file.type==='application/pdf'?'file-text':'image'))+'<span><strong>'+esc(file.name)+'</strong><small>'+formatBytes(file.size)+' · '+(file.type==='application/pdf'?'PDF':'Imagem')+'</small></span></button><button type="button" class="create-expense-file-remove" data-expense="remove-file" data-expense-id="'+expense.id+'" data-file-id="'+file.id+'" aria-label="Remover '+esc(file.name)+'">'+icon('x')+'</button></div>').join('');
    const payer=expenseSegmentField(expense,'payer','Quem pagou',[['tecnico','Técnico','user-round'],['empresa','Empresa','building-2']],'expense-payer');
    const documentLabels={'':'Selecione',nota_fiscal:'Nota fiscal',recibo:'Recibo'},documentIcons={'':'file-question',nota_fiscal:'file-check-2',recibo:'receipt-text'},documentErrors=expenseErrors(expense),documentInvalid=documentErrors.some(item=>item.field==='documentType'),numberInvalid=documentErrors.some(item=>item.field==='documentNumber');
    const documentType='<div class="create-expense-field create-document-compound '+((documentInvalid||numberInvalid)?'has-error':'')+' '+((expense.documentType||expense.documentNumber)?'is-filled':'is-empty')+'"><div class="create-document-compound-shell"><div class="create-document-type-part"><span class="create-expense-label">Tipo de documento</span><button type="button" class="create-document-toggle" data-expense="cycle-document" data-expense-id="'+expense.id+'" data-expense-field="documentType" aria-label="Tipo de documento: '+documentLabels[expense.documentType||'']+'. Alterar tipo" aria-live="polite"><span class="create-document-current">'+icon(documentIcons[expense.documentType||''])+'<strong>'+documentLabels[expense.documentType||'']+'</strong></span>'+icon('chevrons-up-down')+'</button></div><label class="create-document-number-part"><span class="create-expense-label">Número</span><input type="text" data-expense-field="documentNumber" maxlength="80" value="'+esc(expense.documentNumber||'')+'" placeholder="Nº do doc." aria-label="Número do documento"></label></div>'+expenseError(expense,'documentType')+expenseError(expense,'documentNumber')+'</div>';
    const upload='<div class="create-expense-field create-expense-attachments"><span class="create-expense-control-shell create-expense-attachment-shell"><span class="create-expense-label">Comprovantes <small>opcional</small></span><span class="create-expense-attachments-line"><label class="create-expense-dropzone" data-expense-drop="'+expense.id+'">'+icon('upload-cloud')+'<span><strong>Adicionar</strong><small>Clique ou arraste PDF, JPG, JPEG ou PNG</small></span><input type="file" data-expense-files="'+expense.id+'" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple></label><span class="create-expense-files" aria-label="Comprovantes anexados">'+files+'</span></span></span>'+expenseError(expense,'attachments')+'</div>';
    const hotel=expense.type==='hospedagem'?expenseField(expense,'hotelStart','Entrada da hospedagem','<input type="date" data-expense-field="hotelStart" value="'+esc(expense.hotelStart||'')+'">','expense-hotel')+expenseField(expense,'hotelEnd','Saída da hospedagem','<input type="date" data-expense-field="hotelEnd" value="'+esc(expense.hotelEnd||'')+'">','expense-hotel'):'';
    const lineOne=expenseField(expense,'date','Data','<input type="date" data-expense-field="date" value="'+esc(expense.date||'')+'" max="'+today+'">','expense-date')+expenseField(expense,'type','Categoria','<select data-expense-field="type"><option value="">Selecione</option>'+options+'</select>','expense-type')+expenseField(expense,'description','Descrição / fornecedor','<input type="text" data-expense-field="description" value="'+esc(expense.description||'')+'" maxlength="255" placeholder="Fornecedor ou detalhe">','expense-description')+expenseField(expense,'value','Valor solicitado','<span class="create-expense-currency"><b>R$</b><input type="text" inputmode="decimal" data-expense-field="value" value="'+esc(expense.value||'')+'" placeholder="0,00"></span>','expense-value')+hotel;
    const lineTwo=payer+documentType+entityPicker('client','Clientes',data().refund==='Reembolsável'?data().clients:[],expense.clients||[])+entityPicker('tech','Técnicos',selectedReportTechs(),expense.techs||[]);
    const observation=expenseField(expense,'observation','Observação','<input type="text" data-expense-field="observation" maxlength="500" value="'+esc(expense.observation||'')+'" placeholder="Informação complementar">','expense-observation');
    const lineThree=observation+upload;
    return '<article class="create-expense-row '+(errors.length?'has-pending':'is-ready')+' '+(expense.collapsed?'is-collapsed':'is-expanded')+'" data-expense-row="'+expense.id+'"><div class="create-expense-row-heading"><button type="button" class="create-expense-summary" data-expense="toggle" data-expense-id="'+expense.id+'" aria-expanded="'+(!expense.collapsed)+'"><span class="create-expense-order">'+String(index+1).padStart(2,'0')+'</span>'+expenseSummary(expense)+'<span class="create-expense-chevron">'+icon(expense.collapsed?'chevron-down':'chevron-up')+'</span></button><button type="button" class="create-expense-delete" data-expense="remove" data-expense-id="'+expense.id+'" aria-label="Remover despesa '+String(index+1).padStart(2,'0')+'" title="Remover despesa">'+icon('trash-2')+'</button></div><div class="create-expense-details" '+hidden+'><div class="create-expense-grid"><div class="create-expense-line create-expense-line-one '+(expense.type==='hospedagem'?'has-hotel':'')+'">'+lineOne+'</div><div class="create-expense-line create-expense-line-two">'+lineTwo+'</div><div class="create-expense-line create-expense-line-three">'+lineThree+'</div></div></div></article>';
  }
  function formatBytes(bytes){const size=Number(bytes)||0;if(size<1024)return size+' B';if(size<1024*1024)return (size/1024).toFixed(1)+' KB';return (size/(1024*1024)).toFixed(1)+' MB'}
  function expenseSelectionDialog(){return '<dialog class="create-selection-dialog create-expense-picker-dialog" data-expense-selection><header><div><p class="create-kicker">VÍNCULO POR DESPESA</p><h2 data-expense-picker-title>Selecionar registros</h2></div><button type="button" class="icon-button" data-expense="picker-close" aria-label="Fechar seleção">'+icon('x')+'</button></header><section class="create-selection-body"><label class="create-picker-search">'+icon('search')+'<input type="search" data-expense-picker-search placeholder="Buscar por nome" aria-label="Buscar registros"></label><p class="create-expense-picker-stale" data-expense-picker-stale role="status" hidden></p><div class="create-selection-table-wrap"><table class="create-selection-table"><thead><tr><th></th><th>Nome</th><th>Vínculo</th></tr></thead><tbody data-expense-picker-rows></tbody></table></div></section><footer><span data-expense-picker-count role="status">0 selecionados</span><div><button type="button" class="button soft" data-expense="picker-cancel">Cancelar</button><button type="button" class="button create-picker-apply" data-expense="picker-apply">'+icon('check')+' Aplicar seleção</button></div></footer></dialog>'}
  function renderExpenseStage(animate=true){
    const d=data(),expenses=d.expenses||[],allErrors=expenses.flatMap((expense,index)=>expenseErrors(expense).map(error=>({expense,index,error})));
    const previousProgress=qs('.create-expense-progress'),previousCompleteWidth=previousProgress?.querySelector('.is-complete')?.style.width,previousPendingWidth=previousProgress?.querySelector('.is-pending')?.style.width;
    const totalCents=expenseTotalCents(),total=totalCents/100,previousTotal=Number(qs('[data-expense-total-value]')?.dataset.totalCents),ready=expenses.filter(expense=>!expenseErrors(expense).length).length;
    const pending=expenses.length-ready,completeWidth=expenses.length?Math.round(ready/expenses.length*100):0,pendingWidth=expenses.length?100-completeWidth:0;
    const completedText=ready+' completa'+(ready===1?'':'s'),pendingText=pending+' pendente'+(pending===1?'':'s');
    const progressSummary=ready+' de '+expenses.length+' '+(expenses.length===1?'completa':'completas');
    const groupedErrors=new Map();for(const item of allErrors){if(!groupedErrors.has(item.expense.id))groupedErrors.set(item.expense.id,{...item,count:0});groupedErrors.get(item.expense.id).count++}
    const warning=allErrors.length?'<div class="create-expense-alert" role="alert"><div>'+icon('circle-alert')+'<span><strong>'+allErrors.length+' pendência'+(allErrors.length===1?'':'s')+'</strong> em '+groupedErrors.size+' despesa'+(groupedErrors.size===1?'':'s')+'. Campos obrigatórios não preenchidos; os lançamentos afetados permanecem abertos até a correção.</span></div><ul>'+[...groupedErrors.values()].map(({expense,index,error,count})=>'<li><button type="button" data-expense="focus-error" data-expense-id="'+expense.id+'" data-field="'+error.field+'">Despesa '+(index+1)+' · '+esc(error.message)+(count>1?' (+'+(count-1)+' pendências)':'')+'</button></li>').join('')+'</ul></div>':'';
    const steps=STEPS.map(([step,glyph],index)=>'<button type="button" class="create-step '+(index===1?'is-current':index<1?'is-complete':'is-pending')+'" '+(index===0?'data-create="stage-general"':index===1?'aria-current="step"':index===2?'data-create="stage-km"':'disabled aria-disabled="true" title="Resumo será homologado posteriormente"')+'><span class="create-step-index">'+(index===1?icon(glyph):index===0?icon('check'):'0'+(index+1))+'</span><span class="create-step-text"><strong>'+step+'</strong><small>'+(index===1?'Em preenchimento':index===0?'Dados principais prontos':index===2?'Etapa disponível':'Próxima homologação')+'</small></span>'+(index===3?icon('lock-keyhole'):index===1?icon('circle-dot'):index===0?icon('check'):icon('arrow-right'))+'</button>').join('');
    root.innerHTML='<header class="create-command-row"><button type="button" class="create-back" data-create="back">'+icon('arrow-left')+' <span>Relatórios</span></button><h1 id="create-heading">Despesas</h1><div class="create-command-actions"><div class="create-save-state" id="create-save-state" role="status">'+icon('shield-check')+'<span>Rascunho protegido · salvo neste navegador</span></div><button type="button" class="button create-import-trigger" data-create="stage-general">'+icon('arrow-left')+' Dados gerais</button><button type="button" class="button create-next-button" data-create="stage-km">Próximo · Quilometragem '+icon('arrow-right')+'</button></div></header><div class="create-workflow-head"><aside class="create-progress"><div class="create-progress-head"><span>Despesas</span><strong>'+ready+' de '+expenses.length+' completas</strong></div><div class="create-progress-rail"><span style="width:'+completeWidth+'%"></span></div><div class="create-progress-foot"><span>'+expenses.length+' lançamento'+(expenses.length===1?'':'s')+'</span><span>Rascunho editável</span></div></aside><nav class="create-steps" aria-label="Etapas do relatório">'+steps+'</nav></div><form id="create-form" novalidate><div class="create-layout create-expenses-layout"><div class="create-form-column"><section class="create-section create-expense-workspace"><header class="create-expense-heading"><div><span class="create-expense-kicker">ETAPA 02 · LANÇAMENTOS</span><h2>Despesas do relatório</h2><p>Adicione cada comprovante como um lançamento; despesas incompletas permanecem abertas até serem corrigidas.</p></div><div class="create-expense-heading-actions"><div class="create-expense-total-hero" aria-live="polite"><span>'+icon('wallet')+' Total acumulado</span><strong data-expense-total-value data-total-cents="'+Math.round(total*100)+'">'+money(total)+'</strong></div></div></header><div class="create-expense-totals" aria-label="Resumo de preenchimento"><span class="create-expense-count">'+icon('receipt-text')+' <strong>'+expenses.length+'</strong> despesa'+(expenses.length===1?'':'s')+'</span><span class="create-expense-progress-copy"><span>'+icon('circle-check')+' '+completedText+'</span><span>'+icon('circle-alert')+' '+pendingText+'</span></span><span class="create-expense-progress" role="progressbar" aria-label="Despesas completas" aria-valuemin="0" aria-valuemax="'+expenses.length+'" aria-valuenow="'+ready+'"><span class="is-complete" style="width:'+completeWidth+'%"></span><span class="is-pending" style="width:'+pendingWidth+'%"></span></span></div>'+warning+'<div class="create-expense-list">'+(expenses.map(expenseRow).join('')||'<div class="create-expense-empty">'+icon('receipt-text')+'<strong>Nenhuma despesa lançada</strong><span>Inclua um item para começar. Você poderá voltar aos Dados Gerais sem perder o rascunho.</span></div>')+'</div><footer class="create-expense-stage-footer"><div class="create-expense-footer-leading"><div class="create-expense-split"><button type="button" class="create-picker-trigger create-expense-add-primary" data-expense="add">'+icon('plus')+' Nova despesa</button><button type="button" class="create-expense-add-menu-toggle" data-expense="add-menu-toggle" aria-label="Mais opções para nova despesa" aria-haspopup="menu" aria-expanded="false" aria-controls="create-expense-add-menu">'+icon('chevron-down')+'</button><div class="create-expense-add-menu" id="create-expense-add-menu" data-expense-add-menu role="menu" hidden><button type="button" role="menuitem" data-expense="add-blank">'+icon('file-plus-2')+' Nova despesa em branco</button><button type="button" role="menuitem" data-expense="add-linked">'+icon('copy-plus')+' Nova despesa com os mesmos vínculos</button></div></div><span>'+icon('shield-check')+' Rascunho protegido · salvo neste navegador, sem envio ao ERP</span><small>'+icon('paperclip')+' PDF, JPG, JPEG ou PNG · até 1.024 MB no relatório</small></div><div class="create-expense-stage-actions"><button type="button" class="button create-save-button" data-create="save">'+icon('save')+' Salvar rascunho</button><button type="button" class="button create-next-button" data-create="stage-km">Próximo · Quilometragem '+icon('arrow-right')+'</button></div></footer></section></div></div></form>'+expenseSelectionDialog()+'<dialog class="create-expense-preview-dialog" data-expense-preview><button type="button" data-expense="preview-close" aria-label="Fechar pré-visualização">'+icon('x')+'</button><div data-expense-preview-content></div></dialog><div class="create-expense-image-popover" popover="auto" data-expense-image-preview><button type="button" data-expense="image-preview-close" aria-label="Fechar pré-visualização">'+icon('x')+'</button><div data-expense-image-content></div></div><div class="create-toast" id="create-toast" role="status" aria-live="polite" hidden></div>';
    qs('.create-expense-heading-actions')?.insertAdjacentHTML('beforeend',attachmentUsageMarkup());
    const progress=qs('.create-expense-progress');
    const progressSummaryNode=qs('.create-progress-head strong');if(progressSummaryNode)progressSummaryNode.textContent=progressSummary;
    if(progress&&previousCompleteWidth&&motionOK()&&window.gsap){
      window.gsap.fromTo(qs('.is-complete',progress),{width:previousCompleteWidth},{width:completeWidth+'%',duration:.3,ease:'power2.out'});
      window.gsap.fromTo(qs('.is-pending',progress),{width:previousPendingWidth||'0%'},{width:pendingWidth+'%',duration:.3,ease:'power2.out'});
    }
    qs('.create-expense-progress')?.setAttribute('aria-valuemax',String(Math.max(1,expenses.length)));
    icons?.();wireExpenseForm();hydrateAttachmentPreviews();syncSummaryNavigation();
    const totalValue=qs('[data-expense-total-value]');if(totalValue&&Number.isFinite(previousTotal)&&previousTotal!==totalCents&&motionOK()&&window.gsap){expenseTotalTween?.kill();const counter={cents:previousTotal};expenseTotalTween=window.gsap.to(counter,{cents:totalCents,duration:.42,ease:'power2.out',onUpdate:()=>{if(totalValue.isConnected){totalValue.dataset.totalCents=String(Math.round(counter.cents));totalValue.textContent=money(counter.cents/100)}}})}
    if(animate&&motionOK())window.gsap.fromTo(root.querySelectorAll('.create-expense-row,.create-expense-heading,.create-expense-totals'),{opacity:0,y:8},{opacity:1,y:0,duration:.28,stagger:.025,ease:'power2.out',clearProps:'opacity,transform'});
  }
  const kmSegment=id=>data().kmSegments.find(item=>item.id===id);
  const newKmSegment=(values={})=>({id:crypto.randomUUID?.()||('km-'+Date.now()+'-'+Math.random().toString(36).slice(2,7)),date:'',origin:'',destination:'',originConfirmed:false,destinationConfirmed:false,originPoint:null,destinationPoint:null,distance:'',calculatedDistance:'',routeGeoJSON:null,source:'manual',clients:[],observation:'',relation:null,collapsed:false,attachments:[],...values});
  const kmNumber=value=>Number(String(value||'').replace(',','.'))||0;
  const kmFormat=value=>kmNumber(value).toLocaleString('pt-BR',{maximumFractionDigits:1});
  function updateKmAddressField(input,segment){
    const field=input.dataset.kmField,wrapper=input.closest('.km-address-field'),query=input.value,previousSource=segment.source;segment[field]=query;segment[field+'Confirmed']=false;segment[field+'Point']=null;segment.source='manual';segment.routeMessage='';segment.routeState='idle';kmRouteVersions.set(segment.id,(kmRouteVersions.get(segment.id)||0)+1);
    if(previousSource==='calculated')segment.distance='';
    segment.calculatedDistance='';segment.routeGeoJSON=null;
    const confirm=qs('[data-km="confirm-point"][data-field="'+field+'"][data-km-id="'+CSS.escape(segment.id)+'"]',wrapper);if(confirm){confirm.disabled=!query.trim();confirm.setAttribute('aria-pressed','false');confirm.innerHTML=icon('map-pin-check')+' Confirmar';icons?.()}
    wrapper?.classList.remove('is-confirmed');const key=segment.id+':'+field;clearTimeout(kmSearchTimers.get(key));kmSearchControllers.get(key)?.abort();kmSearchVersions.set(key,(kmSearchVersions.get(key)||0)+1);scheduleKmSearch(segment,field,query);scheduleSave();
    refreshKmMapPanel();
    const summary=qs('.km-summary-route',qs('[data-km-row="'+CSS.escape(segment.id)+'"]'));if(summary)summary.innerHTML='<strong>'+esc(segment.origin||'Origem pendente')+'</strong>'+icon('arrow-right')+'<strong>'+esc(segment.destination||'Destino pendente')+'</strong>';
  }
  function showKmSuggestions(segmentId,field,items,message=''){
    const host=qs('[data-km-suggestions="'+field+'"][data-km-id="'+CSS.escape(segmentId)+'"]');if(!host)return;
    kmSuggestionResults.set(segmentId+':'+field,items||[]);
    host.innerHTML=items?.length?items.slice(0,5).map((item,index)=>'<button type="button" role="option" data-km="select-address" data-km-id="'+segmentId+'" data-field="'+field+'" data-result-index="'+index+'"><strong>'+esc([item.nome,item.numero].filter(Boolean).join(', ')||item.display_name||'Endereço')+'</strong><small>'+esc([item.bairro,item.municipio,item.uf].filter(Boolean).join(' · ')||item.display_name||'')+'</small>'+(item.aproximado?'<em>Localização aproximada</em>':'')+(item.divergente?'<em>Município diferente do contexto</em>':'')+'</button>').join(''):message?'<p role="status">'+esc(message)+'</p>':'';
    host.hidden=!(items?.length||message);
  }
  const kmLocalTestOrigin=Boolean(remote)||['localhost','127.0.0.1'].includes(location.hostname)&&location.port==='8179';
  function scheduleKmSearch(segment,field,value){
    const query=String(value||'').trim(),key=segment.id+':'+field,version=(kmSearchVersions.get(key)||0)+1;kmSearchVersions.set(key,version);clearTimeout(kmSearchTimers.get(key));kmSearchControllers.get(key)?.abort();
    if(query.length<4){showKmSuggestions(segment.id,field,[]);return}
    if(!kmLocalTestOrigin){showKmSuggestions(segment.id,field,[],'Sugestões de endereço indisponíveis no laboratório isolado. Confirme o endereço manualmente.');return}
    showKmSuggestions(segment.id,field,[],'Buscando sugestões…');
    kmSearchTimers.set(key,setTimeout(async()=>{
      const other=field==='origin'?'destination':'origin',point=segment[other+'Point'],city=data().cities.find(item=>item.city),locality=city?[city.city,city.state].filter(Boolean).join(' - '):'',cacheKey=[query.toLocaleLowerCase('pt-BR'),locality,point?.lat||'',point?.lon||''].join('|'),cached=kmSearchCache.get(cacheKey);if(cached){if(kmSearchVersions.get(key)===version&&segment[field]===query)showKmSuggestions(segment.id,field,cached);return}
      const controller=new AbortController();kmSearchControllers.set(key,controller);const params=new URLSearchParams({q:query,modo:'autocomplete'});
      if(point?.lat&&point?.lon)params.set('contexto',point.lat+','+point.lon);
      if(locality)params.set('localidade',locality);
      try{
        const response=await fetch(prefix+(remote?'/mapas/':'/relatorios/mapas/')+'buscar-endereco/?'+params,{credentials:'same-origin',headers:{'X-Requested-With':'XMLHttpRequest'},signal:controller.signal});
        const payload=await response.json();if(!response.ok||!payload.success)throw new Error(payload.error||'Sugestões de endereço indisponíveis.');
        const results=Array.isArray(payload.data)?payload.data:[];kmSearchCache.set(cacheKey,results);
        if(kmSearchVersions.get(key)===version&&segment[field]===query)showKmSuggestions(segment.id,field,results,results.length?'':'Nenhum endereço encontrado. Confirme o texto manualmente.');
      }catch(error){if(error.name==='AbortError'||kmSearchVersions.get(key)!==version)return;showKmSuggestions(segment.id,field,[],location.port==='8179'?'Sugestões externas não estão disponíveis no servidor local. Confirme o endereço manualmente.':'Sugestões indisponíveis. Você pode confirmar o endereço manualmente.');}
    },700));
  }
  async function requestKmRoute(segment){
    if(!segment?.originConfirmed||!segment?.destinationConfirmed||!segment.originPoint||!segment.destinationPoint)return;
    if(!kmLocalTestOrigin){segment.routeState='unavailable';segment.routeMessage='Cálculo automático indisponível no laboratório isolado; informe o KM manualmente.';saveDraft();renderKmStage(false);return}
    const version=(kmRouteVersions.get(segment.id)||0)+1;kmRouteVersions.set(segment.id,version);segment.routeState='loading';segment.routeMessage='Calculando rota confirmada…';renderKmStage(false);
    const params=new URLSearchParams({origem_lat:segment.originPoint.lat,origem_lon:segment.originPoint.lon,destino_lat:segment.destinationPoint.lat,destino_lon:segment.destinationPoint.lon});
    try{
      const response=await during(root,'Calculando rota',()=>fetch(prefix+(remote?'/mapas/':'/relatorios/mapas/')+'calcular-rota/?'+params,{credentials:'same-origin',headers:{'X-Requested-With':'XMLHttpRequest'}})),payload=await response.json();
      if(kmRouteVersions.get(segment.id)!==version||!kmSegment(segment.id))return;
      if(!response.ok||!payload.success)throw new Error(payload.error||'Cálculo da rota indisponível.');
      if(!payload.data?.distancia_km)throw new Error('A API não retornou uma distância válida.');
      segment.calculatedDistance=payload.data.distancia_km;segment.distance=payload.data.distancia_km;segment.routeGeoJSON=payload.data.rota_geojson||payload.data.geometria||null;segment.source='calculated';segment.routeState='ready';segment.routeMessage='';
    }catch(error){if(kmRouteVersions.get(segment.id)!==version)return;segment.routeState='unavailable';segment.routeMessage=location.port==='8179'?'Cálculo automático indisponível no servidor local; informe o KM manualmente.':'Não foi possível calcular a rota; informe o KM manualmente.';}
    saveDraft();renderKmStage(false);
  }
  function selectKmAddress(button){
    const segment=kmSegment(button.dataset.kmId),field=button.dataset.field,key=segment?.id+':'+field;if(!segment)return;
    const items=kmSuggestionResults.get(key)||[],item=items[Number(button.dataset.resultIndex)];if(!item)return;
    clearTimeout(kmSearchTimers.get(key));kmSearchControllers.get(key)?.abort();kmSearchVersions.set(key,(kmSearchVersions.get(key)||0)+1);
    segment[field]=item.display_name||[item.nome,item.numero,item.municipio,item.uf].filter(Boolean).join(', ');segment[field+'Point']={lat:item.lat,lon:item.lon,approximate:!!item.aproximado,divergent:!!item.divergente,display_name:item.display_name};segment[field+'Confirmed']=true;segment.source='manual';segment.routeMessage=item.aproximado?'Localização aproximada selecionada; confira a referência antes de continuar.':'';data().selectedKmSegment=segment.id;showKmSuggestions(segment.id,field,[]);saveDraft();renderKmStage(false);if(segment.originConfirmed&&segment.destinationConfirmed)requestKmRoute(segment);
  }
  function kmErrors(segment){
    const errors=[];
    if(!segment.date)errors.push({field:'date',message:'Informe a data do deslocamento.'});
    else{const now=new Date(),today=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);if(segment.date>today)errors.push({field:'date',message:'A data do deslocamento não pode ser futura.'});else if((data().start&&segment.date<data().start)||(data().end&&segment.date>data().end))errors.push({field:'date',message:'A data deve estar dentro do período do relatório.'})}
    if(!String(segment.origin||'').trim())errors.push({field:'origin',message:'Informe a origem.'});else if(!segment.originConfirmed)errors.push({field:'origin',message:'Confirme a origem selecionada.'});
    if(!String(segment.destination||'').trim())errors.push({field:'destination',message:'Informe o destino.'});else if(!segment.destinationConfirmed)errors.push({field:'destination',message:'Confirme o destino selecionado.'});
    const distance=Number(String(segment.distance||'').replace(',','.'));
    if(!segment.distance)errors.push({field:'distance',message:'Informe a distância do trecho.'});else if(!Number.isFinite(distance)||distance<=0)errors.push({field:'distance',message:'A distância deve ser maior que zero.'});
    if(data().refund==='Reembolsável'&&!segment.clients.length)errors.push({field:'clients',message:'Vincule ao menos um cliente dos Dados Gerais.'});
    return errors;
  }
  const internalKmDistance=()=>data().internalKm.reduce((sum,item)=>sum+kmNumber(item.distance),0);
  const kmDistance=()=>data().kmSegments.reduce((sum,segment)=>sum+kmNumber(segment.distance),0)+internalKmDistance();
  const kmMoney=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value);
  const kmCents=value=>Math.round((Number(value)||0)*100)/100;
  function internalKmReimbursement(rate){
    return kmCents(internalKmDistance()*rate);
  }
  function kmReimbursement(segment){if(kmPolicyRate==null)return null;return kmCents(kmNumber(segment.distance)*kmPolicyRate)}
  function kmReimbursementTotal(){if(kmPolicyRate==null)return null;return kmCents(data().kmSegments.reduce((sum,segment)=>sum+(kmReimbursement(segment)||0),0)+internalKmReimbursement(kmPolicyRate))}
  async function loadKmPolicy(){
    if(remote){kmPolicyRate=Number(catalog?.kmRate);kmPolicyState='ready';updateKmTotals();return;}
    if(kmPolicyPromise)return kmPolicyPromise;
    if(!kmLocalTestOrigin){kmPolicyRate=null;kmPolicyState='unavailable';updateKmTotals();return}
    kmPolicyState='loading';
    kmPolicyPromise=fetch(prefix+'/relatorios/mapas/politica-km/',{credentials:'same-origin',headers:{'X-Requested-With':'XMLHttpRequest'}}).then(async response=>{const payload=await response.json();if(!response.ok||!payload.success)throw new Error(payload.error||'Política de reembolso indisponível.');const value=Number(String(payload.data?.valor_km_reembolso_tecnico||'').replace(',','.'));if(!Number.isFinite(value)||value<0)throw new Error('A API retornou uma política de KM inválida.');kmPolicyRate=value;kmPolicyState='ready'}).catch(()=>{kmPolicyRate=null;kmPolicyState='unavailable'}).finally(()=>{kmPolicyPromise=null;updateKmTotals()});
    return kmPolicyPromise;
  }
  const kmField=(segment,field,label,type='text',placeholder='')=>{const invalid=kmErrors(segment).some(error=>error.field===field),value=segment[field]||'',error=kmErrors(segment).find(item=>item.field===field);return '<label class="create-expense-field km-field '+(invalid?'has-error':'')+' '+(String(value).trim()?'is-filled':'is-empty')+'"><span class="create-expense-control-shell"><span class="create-expense-label">'+label+'</span><input data-km-field="'+field+'" data-km-id="'+segment.id+'" type="'+type+'" value="'+esc(value)+'" '+(type==='number'?'min="0.1" step="0.1" inputmode="decimal"':'')+' placeholder="'+placeholder+'" aria-invalid="'+invalid+'"></span>'+(error?'<small class="create-expense-error">'+esc(error.message)+'</small>':'')+'</label>'};
  function kmPickerMarkup(){return '<dialog class="create-selection-dialog km-picker-dialog" data-km-picker><header><div><p class="create-kicker" data-km-picker-kicker>VÍNCULOS DO TRECHO</p><h2 data-km-picker-title>Selecionar registros</h2></div><button type="button" class="icon-button" data-km="picker-close" aria-label="Fechar seleção">'+icon('x')+'</button></header><section class="create-selection-body"><label class="create-picker-search">'+icon('search')+'<input type="search" data-km-picker-search placeholder="Buscar nos registros dos Dados Gerais"></label><div class="create-selection-table-wrap"><table class="create-selection-table"><thead><tr><th></th><th>Nome</th><th>Vínculo</th></tr></thead><tbody data-km-picker-rows></tbody></table></div></section><footer><span data-km-picker-count role="status">0 selecionados</span><div><button type="button" class="button soft" data-km="picker-cancel">Cancelar</button><button type="button" class="button create-picker-apply" data-km="picker-apply">'+icon('check')+' Aplicar seleção</button></div></footer></dialog>'}
  function kmEntityPicker(segment,kind,label,choices,selected,placeholder,helper){
    const visible=selected.slice(0,2),more=selected.length-visible.length;
    const contents=selected.length?'<span class="create-entity-summary">'+visible.map(name=>'<span class="create-entity-chip">'+esc(name)+'</span>').join('')+(more?'<span class="create-entity-overflow">+'+more+'</span>':'')+'</span>':'<span class="create-entity-placeholder">'+placeholder+'</span>';
    const symbol=kind==='client'?'building-2':'users';
    return '<div class="create-expense-field create-expense-entity-field km-entity '+(kind==='tech'?'km-team-context ':'')+(selected.length?'is-filled':'is-empty')+'"><span class="create-expense-control-shell"><span class="create-expense-label">'+label+'</span><button type="button" class="create-expense-entity-trigger" data-km="picker-open" data-km-id="'+esc(segment.id)+'" data-kind="'+kind+'" '+(!choices.length?'disabled':'')+'>'+icon(symbol)+contents+(selected.length?'<b>'+selected.length+'</b>':'')+'</button></span><small>'+helper+'</small></div>';
  }
  function kmMapMarkup(selected){
    const validRoutes=data().kmSegments.map((segment,index)=>({segment,index,points:segment.routeGeoJSON?.coordinates})).filter(item=>Array.isArray(item.points)&&item.points.length>1&&item.points.every(point=>Array.isArray(point)&&Number.isFinite(Number(point[0]))&&Number.isFinite(Number(point[1])) )&&!kmErrors(item.segment).length);
    const coordinates=validRoutes.flatMap(route=>route.points),xs=coordinates.map(point=>point[0]),ys=coordinates.map(point=>point[1]);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),scale=Math.max(maxX-minX||1,maxY-minY||1),offsetX=(340-(maxX-minX)/scale*270)/2,offsetY=(240-(maxY-minY)/scale*180)/2;
    const project=([x,y])=>[Math.round(offsetX+25+(x-minX)/scale*270),Math.round(offsetY+25+(maxY-y)/scale*180)];
    const routesView=validRoutes.map(({segment,index,points})=>{
      const projected=points.map(project),isSelected=segment.id===data().selectedKmSegment,routeNumber=String(index+1).padStart(2,'0'),path=projected.map(([x,y],pointIndex)=>`${pointIndex?'L':'M'} ${x} ${y}`).join(' '),[startX,startY]=projected[0],[endX,endY]=projected.at(-1);
      return '<g class="km-map-segment '+(isSelected?'is-selected':'')+'" data-km="map-select-segment" data-km-id="'+esc(segment.id)+'" role="button" tabindex="0" aria-label="Selecionar trecho '+(index+1)+' no mapa"><path class="km-map-route is-api-route" d="'+path+'"/><g class="km-map-marker km-map-marker-start"><circle cx="'+startX+'" cy="'+startY+'" r="11"/><text x="'+startX+'" y="'+(startY+3)+'">'+routeNumber+'</text></g><circle class="km-map-marker-end" cx="'+endX+'" cy="'+endY+'" r="6"/></g>';
    }).join('');
    const hasRealRoutes=validRoutes.length>0,selectedRoute=validRoutes.find(item=>item.segment.id===selected?.id);
    const routeView=hasRealRoutes?'<svg viewBox="0 0 340 240" role="group" aria-label="Rotas confirmadas pela API existente">'+routesView+'</svg><div class="km-map-disclaimer">'+icon('route')+' Traçados retornados pela API · sem base cartográfica nesta tela</div>':'<div class="km-map-empty"><svg class="km-map-illustration" viewBox="0 0 340 240" aria-hidden="true"><path class="km-map-illustration-road road-one" d="M26 180 C68 132 86 198 130 144 S202 93 232 128 S284 162 318 76"/><path class="km-map-illustration-road road-two" d="M18 72 C72 90 78 44 124 65 S186 112 220 78 S275 54 324 112"/><path class="km-map-illustration-road road-three" d="M62 225 C86 184 163 202 177 153 S234 24 290 28"/><circle class="km-map-illustration-pin pin-one" cx="72" cy="126" r="6"/><circle class="km-map-illustration-pin pin-two" cx="188" cy="97" r="6"/><circle class="km-map-illustration-pin pin-three" cx="275" cy="152" r="6"/></svg><strong>'+(selected&&!kmErrors(selected).length?'Trecho válido · traçado indisponível':'Aguardando um trecho válido')+'</strong><span>'+(selected&&!kmErrors(selected).length?'A API ainda não forneceu geometria de rota para este trecho.':'Uma ilustração neutra ocupa o mapa até haver dados confirmados; nenhum local ou trajeto é fictício.')+'</span></div>';
    return '<section class="km-map-panel '+(data().kmMapCollapsed?'is-collapsed':'')+'" aria-label="Mapa dos trechos"><header><div><span class="create-expense-kicker">MAPA DOS TRECHOS</span><h3>'+icon('map')+' '+(hasRealRoutes?'Rotas confirmadas':'Prévia cartográfica')+'</h3></div><button type="button" class="button soft" data-km="map-toggle" aria-expanded="'+(!data().kmMapCollapsed)+'">'+icon(data().kmMapCollapsed?'panel-right-open':'panel-right-close')+' '+(data().kmMapCollapsed?'Mostrar mapa':'Recolher')+'</button></header><div class="km-map-canvas" '+(data().kmMapCollapsed?'hidden':'')+'><div class="km-map-grid" aria-hidden="true"></div>'+routeView+'</div><footer><span>'+icon('route')+' '+(selectedRoute?'Trecho '+String(selectedRoute.index+1).padStart(2,'0')+' selecionado · '+kmFormat(selectedRoute.segment.distance)+' km':hasRealRoutes?validRoutes.length+' '+(validRoutes.length===1?'rota confirmada':'rotas confirmadas')+' · selecione uma rota':'A distância será exibida após o preenchimento')+'</span><small>Endereços e geometria só aparecem após confirmação pelas APIs existentes.</small></footer></section>';
  }
  function refreshKmMapPanel(){const panel=qs('.km-map-panel'),selected=data().kmSegments.find(item=>item.id===data().selectedKmSegment)||data().kmSegments.at(-1);if(panel){panel.outerHTML=kmMapMarkup(selected);icons?.()}}
  function decorateKmStage(segments){
    const internalHeading=qs('.km-internal-panel h3');if(internalHeading)internalHeading.innerHTML=icon('building-2')+' KM interno acumulado · único por relatório';
    const internalEmpty=qs('.km-internal-empty');if(internalEmpty)internalEmpty.textContent='Informe o total interno uma vez. O reembolso técnico segue a política vigente; o rateio contratual entre clientes permanece uma regra separada do ERP.';
    segments.forEach((segment,index)=>{
      segment.clients||=[];segment.attachments||=[];segment.legacyTechs||=segment.techs||[];delete segment.techs;
      const reportTechs=selectedReportTechs(),allowedTechs=new Set(reportTechs);
      segment.localTechs=(Array.isArray(segment.localTechs)?segment.localTechs:reportTechs).filter(name=>allowedTechs.has(name));
      const row=qs('[data-km-row="'+CSS.escape(segment.id)+'"]');if(!row)return;
      if(segment.observation===undefined)segment.observation='';
      const sourceLabel=qs('.km-distance-source span',row),sourceNote=qs('.km-distance-source small',row);if(sourceLabel)sourceLabel.textContent=segment.source==='calculated'?'Rota calculada':'Ajuste de distância';if(sourceNote)sourceNote.textContent=segment.source==='calculated'?'Calculada pela API.':segment.calculatedDistance?'KM anterior: '+kmFormat(segment.calculatedDistance)+' km.':'Sem rota confirmada.';
      const relationship=segment.relation,source=relationship&&segments.findIndex(item=>item.id===relationship.sourceId);
      if(relationship&&source>=0){const connector=document.createElement('div');connector.className='km-relation-connector';connector.dataset.relation=relationship.type;const relationName={roundTrip:'Ida e volta',continuation:'Continuação',linked:'Vínculos reutilizados'}[relationship.type]||'Relacionado';connector.innerHTML='<span aria-hidden="true"></span><strong>'+relationName+'</strong><small>do trecho '+String(source+1).padStart(2,'0')+'</small>';row.before(connector)}
    });
    updateKmLinkedAvailability();
    const internalAdd=qs('[data-km="internal-add"]');if(internalAdd){internalAdd.disabled=data().internalKm.length>0;internalAdd.title=internalAdd.disabled?'O KM interno é um único acumulado por relatório.':'Adicionar o KM interno acumulado'}
    const internal=data().internalKm[0],internalRow=qs('.km-internal-row');
    if(internal&&internalRow){const distance=kmNumber(internal.distance),observation=String(internal.observation||'').trim(),field=qs('[data-km-internal="observation"]',internalRow);if(distance>0&&!observation){internalRow.classList.add('has-error');field?.setAttribute('aria-invalid','true');field?.insertAdjacentHTML('afterend','<small class="km-internal-error">Informe uma observação para KM interno positivo.</small>');let alert=qs('.km-alert');if(!alert){alert=document.createElement('div');alert.className='create-expense-alert km-alert';alert.setAttribute('role','alert');qs('.km-progress-row')?.after(alert)}if(!qs('[data-internal-error]',alert))alert.insertAdjacentHTML('beforeend','<p data-internal-error><button type="button" data-km="focus-internal-error">KM interno · Informe a observação obrigatória.</button></p>')}}
    const financeNote=qs('.km-finance-note span');if(financeNote)financeNote.innerHTML='<strong>Prévia de reembolso</strong> A estimativa técnica aplica a política vigente uma vez sobre os quilômetros registrados, inclusive KM interno. Valores finais continuam sujeitos ao workflow do ERP; tarifas contratuais de clientes fictícios não foram simuladas.';
    updateKmTotals();
  }
  function kmSegmentMarkup(segment,index,selectedId){
    const errors=kmErrors(segment),collapsed=segment.collapsed&&!errors.length,clientChoices=data().refund==='Reembolsável'?data().clients:[],techChoices=selectedReportTechs(),selectedTechs=Array.isArray(segment.localTechs)?segment.localTechs:techChoices;
    const clientRate=segment.clients.length>1?'Valor/KM: Automático · aplicado por cliente no ERP.':segment.clients.length===1?'Tarifa contratual indisponível no dataset fictício.':'Selecione clientes dos Dados Gerais.';
    const clientHelper=clientChoices.length?'Clientes disponíveis somente dos Dados Gerais. '+clientRate:'Clientes não aplicáveis nesta modalidade.';
    const clientPicker=kmEntityPicker(segment,'client','Clientes do trecho',clientChoices,segment.clients,clientChoices.length?'Selecionar clientes':'Defina clientes nos Dados Gerais',clientHelper);
    const teamContext=kmEntityPicker(segment,'tech','Técnicos do relatório',techChoices,selectedTechs,techChoices.length?'Selecionar técnicos':'Defina a equipe nos Dados Gerais','Restrito à equipe dos Dados Gerais. Seleção demonstrativa: TrechoKm não persiste equipe por trecho.');
    const confirm=(field,value,confirmed,label)=>'<div class="km-address-field '+(confirmed?'is-confirmed':'')+' '+(!value?'is-empty':'')+'"><label class="create-expense-field km-field '+(kmErrors(segment).some(error=>error.field===field)?'has-error':'')+' '+(String(value||'').trim()?'is-filled':'is-empty')+'"><span class="create-expense-control-shell"><span class="create-expense-label">'+label+'</span><input list="km-place-options" data-km-field="'+field+'" data-km-id="'+segment.id+'" value="'+esc(value||'')+'" placeholder="'+(label==='Origem'?'Informe o ponto de partida':'Informe o destino')+'" aria-invalid="'+kmErrors(segment).some(error=>error.field===field)+'"></span>'+(kmErrors(segment).find(error=>error.field===field)?'<small class="create-expense-error">'+esc(kmErrors(segment).find(error=>error.field===field).message)+'</small>':'')+'</label><button type="button" class="km-confirm-point" data-km="confirm-point" data-km-id="'+segment.id+'" data-field="'+field+'" '+(!String(value||'').trim()?'disabled':'')+' aria-pressed="'+confirmed+'">'+icon(confirmed?'badge-check':'map-pin-check')+' '+(confirmed?'Confirmado':'Confirmar')+'</button><div class="km-address-suggestions" data-km-suggestions="'+field+'" data-km-id="'+segment.id+'" role="listbox" hidden></div></div>';
    const observation='<label class="create-expense-field km-field km-segment-observation '+(String(segment.observation||'').trim()?'is-filled':'is-empty')+'"><span class="create-expense-control-shell"><span class="create-expense-label">Observação do trecho <small>(opcional)</small></span><textarea data-km-field="observation" data-km-id="'+esc(segment.id)+'" rows="1" placeholder="Detalhe útil sobre este deslocamento">'+esc(segment.observation||'')+'</textarea></span></label>';
    const source='<div class="km-distance-source"><span>'+icon(segment.source==='calculated'?'route':'pencil-line')+' '+(segment.source==='calculated'?'Rota calculada':'Ajuste de distância')+'</span><small>'+(segment.source==='calculated'?'Calculada pela API.':segment.calculatedDistance?'KM anterior: '+kmFormat(segment.calculatedDistance)+' km.':'Sem rota confirmada.')+'</small></div>';
    return '<article class="km-segment '+(errors.length?'has-pending':'is-ready')+' '+(collapsed?'is-collapsed':'is-expanded')+' '+(selectedId===segment.id?'is-map-selected':'')+'" data-km-row="'+segment.id+'"><header class="km-segment-head"><button type="button" class="km-segment-summary" data-km="select-segment" data-km-id="'+segment.id+'" aria-expanded="'+(!collapsed)+'"><span class="create-expense-order">'+String(index+1).padStart(2,'0')+'</span><span class="km-summary-route"><strong>'+esc(segment.origin||'Origem pendente')+'</strong>'+icon('arrow-right')+'<strong>'+esc(segment.destination||'Destino pendente')+'</strong></span><span class="km-summary-meta">'+esc(segment.date?dateLabel(segment.date):'Data pendente')+' · '+(errors.length?errors.length+' pendência'+(errors.length===1?'':'s'):'Completo')+'</span><b class="km-summary-distance">'+(segment.distance?kmFormat(segment.distance)+' km':'— km')+'</b><span class="km-summary-reimbursement" data-km-summary-reimbursement="'+esc(segment.id)+'">Reembolso —</span><span class="create-expense-chevron">'+icon(collapsed?'chevron-down':'chevron-up')+'</span></button><div class="km-segment-actions"><button type="button" data-km="round-trip" data-km-id="'+segment.id+'" title="Criar ida e volta" aria-label="Criar ida e volta">'+icon('repeat-2')+'</button><button type="button" data-km="continue" data-km-id="'+segment.id+'" title="Continuar deslocamento" aria-label="Continuar deslocamento">'+icon('route')+'</button><button type="button" data-km="remove" data-km-id="'+segment.id+'" title="Remover trecho" aria-label="Remover trecho">'+icon('trash-2')+'</button></div></header><div class="km-segment-body" '+(collapsed?'hidden':'')+'><div class="km-segment-form"><div class="km-route-column"><div class="km-route-compound">'+confirm('origin',segment.origin,segment.originConfirmed,'Origem')+'<span class="km-route-divider">'+icon('arrow-down')+'</span>'+confirm('destination',segment.destination,segment.destinationConfirmed,'Destino')+'</div>'+observation+'</div><div class="km-segment-fields">'+kmField(segment,'date','Data do deslocamento','date')+'<div class="km-distance-stack">'+kmField(segment,'distance','Distância (km)','number','0,0')+source+'</div>'+clientPicker+teamContext+'</div></div></div></article>';
  }
  function updateKmLinkedAvailability(){
    const segments=data().kmSegments,source=[...segments].reverse().find(item=>!kmErrors(item).length&&item.clients?.length),button=qs('[data-km="add-linked"]');
    if(!button)return;
    let wrapper=button.parentElement;
    if(!wrapper?.classList.contains('km-add-linked-tooltip')){wrapper=document.createElement('span');wrapper.className='km-add-linked-tooltip';button.before(wrapper);wrapper.append(button)}
    const explanation=source?'Copiar somente os clientes do trecho válido '+String(segments.indexOf(source)+1).padStart(2,'0'):'Complete um trecho válido com clientes vinculados para habilitar esta ação.';
    button.disabled=!source;button.dataset.sourceId=source?.id||'';button.title=explanation;button.setAttribute('aria-disabled',String(!source));
    if(wrapper)wrapper.title=explanation;
  }
  function renderKmStage(animate=true){
    const d=data(),segments=d.kmSegments,selected=segments.find(item=>item.id===d.selectedKmSegment)||segments.at(-1),selectedId=selected?.id||'',errors=segments.flatMap((segment,index)=>kmErrors(segment).map(error=>({segment,index,error}))),ready=segments.filter(segment=>!kmErrors(segment).length).length;
    const completeWidth=segments.length?Math.round(ready/segments.length*100):0,pendingWidth=segments.length?100-completeWidth:0,totalKm=kmDistance(),steps=STEPS.map(([step,glyph],index)=>'<button type="button" class="create-step '+(index===2?'is-current':index<2?'is-complete':'is-pending')+'" '+(index===0?'data-create="stage-general"':index===1?'data-create="stage-expenses"':index===2?'aria-current="step"':'disabled aria-disabled="true" title="Resumo será homologado posteriormente"')+'><span class="create-step-index">'+(index===2?icon(glyph):index<2?icon('check'):'04')+'</span><span class="create-step-text"><strong>'+step+'</strong><small>'+(index===2?'Em preenchimento':index<2?'Etapa disponível':'Próxima homologação')+'</small></span>'+(index===2?icon('circle-dot'):index<2?icon('check'):icon('lock-keyhole'))+'</button>').join('');
    const warning=errors.length?'<div class="create-expense-alert km-alert" role="alert"><div>'+icon('circle-alert')+'<span><strong>'+errors.length+' pendência'+(errors.length===1?'':'s')+'</strong> em '+new Set(errors.map(item=>item.segment.id)).size+' trecho'+(new Set(errors.map(item=>item.segment.id)).size===1?'':'s')+'. Os trechos incompletos permanecem abertos.</span></div><ul>'+errors.map(({segment,index,error})=>'<li><button type="button" data-km="focus-error" data-km-id="'+segment.id+'" data-field="'+error.field+'">Trecho '+(index+1)+' · '+esc(error.message)+'</button></li>').join('')+'</ul></div>':'';
    const placeNames=[...(getPlaces?.()||[]).map(place=>typeof place==='string'?place:place.city+(place.uf?' · '+place.uf:'')),...d.cities.map(city=>city.city+(city.state?' · '+city.state:''))].filter(Boolean);
    root.innerHTML='<header class="create-command-row"><button type="button" class="create-back" data-create="back">'+icon('arrow-left')+' <span>Relatórios</span></button><h1 id="create-heading">Quilometragem</h1><div class="create-command-actions"><div class="create-save-state" id="create-save-state" role="status">'+icon('shield-check')+'<span>Rascunho protegido · salvo neste navegador</span></div><button type="button" class="button create-import-trigger" data-create="stage-expenses">'+icon('arrow-left')+' Despesas</button><button type="button" class="button create-next-button" disabled title="Resumo será disponibilizado em próxima homologação">Próximo · Resumo '+icon('arrow-right')+'</button></div></header><div class="create-workflow-head"><aside class="create-progress"><div class="create-progress-head"><span>Quilometragem</span><strong>'+ready+' de '+segments.length+' trechos completos</strong></div><div class="create-progress-rail"><span style="width:'+completeWidth+'%"></span></div><div class="create-progress-foot"><span>'+segments.length+' '+(segments.length===1?'trecho':'trechos')+'</span><span>Rascunho editável</span></div></aside><nav class="create-steps" aria-label="Etapas do relatório">'+steps+'</nav></div><div class="create-layout create-km-layout"><div class="create-form-column"><section class="km-station"><header class="km-station-heading"><div><span class="create-expense-kicker">ETAPA 03 · DESLOCAMENTOS</span><h2>Estação de quilometragem</h2><p>Registre os trechos e vincule apenas entidades selecionadas nos Dados Gerais.</p></div><div class="km-totalizer" aria-label="Resumo de quilometragem e reembolso"><div class="create-expense-total-hero km-totalizer-card" aria-live="polite"><span>'+icon('route')+' Distância acumulada</span><strong data-km-total>'+totalKm.toLocaleString('pt-BR',{maximumFractionDigits:1})+' km</strong><small>Soma dos trechos e deslocamentos internos</small></div><div class="create-expense-total-hero km-totalizer-card" aria-live="polite"><span>'+icon('wallet')+' Reembolso estimado</span><strong data-km-reimbursement-total>—</strong><small data-km-policy-note>Sem valor presumido</small></div></div></header><div class="create-expense-totals km-progress-row" aria-label="Resumo de preenchimento"><span class="create-expense-count">'+icon('route')+' <strong>'+segments.length+'</strong> '+(segments.length===1?'trecho':'trechos')+'</span><span class="create-expense-progress-copy km-progress-copy"><span>'+icon('circle-check')+' '+ready+' completos</span><span>'+icon('circle-alert')+' '+(segments.length-ready)+' pendentes</span></span><span class="create-expense-progress km-progress-track" role="progressbar" aria-label="Trechos completos" aria-valuemin="0" aria-valuemax="'+Math.max(1,segments.length)+'" aria-valuenow="'+ready+'"><span class="is-complete" style="width:'+completeWidth+'%"></span><span class="is-pending" style="width:'+pendingWidth+'%"></span></span></div>'+warning+'<div class="km-station-grid"><div class="km-segment-list">'+(segments.map((segment,index)=>kmSegmentMarkup(segment,index,selectedId)).join('')||'<div class="create-expense-empty">'+icon('route')+'<strong>Nenhum deslocamento lançado</strong><span>Adicione um trecho para iniciar o registro de quilometragem.</span></div>')+'<section class="km-internal-panel"><header><div><span class="create-expense-kicker">DESLOCAMENTOS INTERNOS</span><h3>'+icon('building-2')+' KM interno acumulado · único por relatório</h3></div><button type="button" class="button soft" data-km="internal-add">'+icon('plus')+' Adicionar interno</button></header>'+d.internalKm.map(item=>'<article class="km-internal-row" data-internal-id="'+item.id+'"><label class="km-station-field"><span>Distância interna (km)</span><input type="number" min="0.1" step="0.1" inputmode="decimal" data-km-internal="distance" data-internal-id="'+item.id+'" value="'+esc(item.distance||'')+'" placeholder="0,0"></label><label class="km-station-field"><span>Observação</span><input data-km-internal="observation" data-internal-id="'+item.id+'" value="'+esc(item.observation||'')+'" placeholder="Ex.: deslocamento entre unidades"></label><button type="button" data-km="internal-remove" data-internal-id="'+item.id+'" aria-label="Remover deslocamento interno">'+icon('trash-2')+'</button></article>').join('')+(d.internalKm.length?'':'<p class="km-internal-empty">Os deslocamentos internos são registrados separadamente e não recebem rateio por cliente.</p>')+'</section><footer class="km-stage-footer"><div class="km-add-actions"><button type="button" class="button create-next-button" data-km="add-blank">'+icon('plus')+' Adicionar trecho</button><button type="button" class="button" data-km="add-linked" title="Complete um trecho válido com clientes para habilitar">'+icon('copy-plus')+' Novo trecho com mesmos clientes</button></div><div class="create-expense-stage-actions"><button type="button" class="button create-save-button" data-create="save">'+icon('save')+' Salvar rascunho</button><button type="button" class="button create-next-button" disabled title="Resumo será disponibilizado em próxima homologação">Próximo · Resumo '+icon('arrow-right')+'</button></div></footer></div>'+kmMapMarkup(selected)+'</div><div class="km-finance-note">'+icon('wallet')+' <span><strong>Valores de reembolso</strong> '+(d.refund==='Não reembolsável'?'Não aplicáveis à modalidade interna.':'A estimativa técnica usa exclusivamente a política vigente retornada pelo ERP; tarifas contratuais de clientes fictícios não são presumidas.')+'</span></div><datalist id="km-place-options">'+[...new Set(placeNames)].map(name=>'<option value="'+esc(name)+'"></option>').join('')+'</datalist></section></div></div>'+kmPickerMarkup()+'<div class="create-toast" id="create-toast" role="status" aria-live="polite" hidden></div>';
    const legacyLinks=segments.flatMap((segment,index)=>(segment.legacyTechs||[]).map(name=>'Trecho '+(index+1)+': '+name));if(legacyLinks.length)qs('.km-progress-row')?.insertAdjacentHTML('afterend','<div class="km-api-feedback" role="status">'+icon('info')+' Vínculos de técnico de um rascunho antigo foram preservados apenas como observação local ('+esc(legacyLinks.join(' · '))+'). O contrato oficial não persiste técnicos por trecho; revise a equipe em Dados Gerais.</div>');
    const routeMessages=segments.filter(segment=>segment.routeMessage).map(segment=>segment.routeMessage);if(routeMessages.length)qs('.km-progress-row')?.insertAdjacentHTML('afterend','<div class="km-api-feedback" role="status">'+icon('info')+' '+esc([...new Set(routeMessages)].join(' · '))+'</div>');
    decorateKmStage(segments);if(kmPolicyState==='idle')loadKmPolicy();
    icons?.();wireKmStage();syncSummaryNavigation();
    if(animate&&motionOK())window.gsap.fromTo(root.querySelectorAll('.km-station-heading,.km-progress-row,.km-segment,.km-map-panel,.km-internal-panel'),{opacity:0,y:9},{opacity:1,y:0,duration:.32,stagger:.035,ease:'power2.out',clearProps:'opacity,transform'});
  }
  function wireKmStage(){
    const form=root.querySelector('.km-station');if(!form)return;
    form.addEventListener('input',event=>{const field=event.target.closest('[data-km-field]');if(field){const segment=kmSegment(field.dataset.kmId);if(!segment)return;const name=field.dataset.kmField;if(name==='origin'||name==='destination'){segment.collapsed=false;data().selectedKmSegment=segment.id;updateKmAddressField(field,segment);updateKmLinkedAvailability();return}segment[name]=field.value;segment.collapsed=false;data().selectedKmSegment=segment.id;const row=qs('[data-km-row="'+CSS.escape(segment.id)+'"]');if(name==='distance'){kmRouteVersions.set(segment.id,(kmRouteVersions.get(segment.id)||0)+1);segment.source='manual';segment.routeState='idle';const summary=qs('.km-summary-distance',row);if(summary)summary.textContent=segment.distance?kmFormat(segment.distance)+' km':'— km'}if(name==='date'){const meta=qs('.km-summary-meta',row);if(meta)meta.textContent=(segment.date?dateLabel(segment.date):'Data pendente')+' · '+(kmErrors(segment).length?kmErrors(segment).length+' pendência'+(kmErrors(segment).length===1?'':'s'):'Completo')}updateKmTotals();updateKmLinkedAvailability();scheduleSave();return}const internal=event.target.closest('[data-km-internal]');if(internal){const item=data().internalKm.find(row=>row.id===internal.dataset.internalId);if(item){item[internal.dataset.kmInternal]=internal.value;scheduleSave();updateKmTotals();syncInternalKmValidation(internal.closest('.km-internal-row'),item)}}});
    form.addEventListener('change',event=>{const field=event.target.closest('[data-km-field]');if(field){if(field.dataset.kmField==='origin'||field.dataset.kmField==='destination'){scheduleSave();return}const segment=kmSegment(field.dataset.kmId);if(segment){segment[field.dataset.kmField]=field.value;if(field.dataset.kmField==='distance')segment.source='manual';scheduleSave();updateKmTotals();refreshKmSegmentStatus(segment)}return}const internal=event.target.closest('[data-km-internal]');if(internal){const item=data().internalKm.find(row=>row.id===internal.dataset.internalId);if(item){item[internal.dataset.kmInternal]=internal.value;scheduleSave();updateKmTotals();syncInternalKmValidation(internal.closest('.km-internal-row'),item)}}});
    const picker=qs('[data-km-picker]');picker?.addEventListener('change',event=>{const input=event.target.closest('input[type="checkbox"]');if(!input||!kmPicker)return;input.checked?kmPicker.selection.add(input.value):kmPicker.selection.delete(input.value);input.closest('tr')?.classList.toggle('is-selected',input.checked);updateKmPickerCount()});
    picker?.addEventListener('input',event=>{const search=event.target.closest('[data-km-picker-search]');if(!search)return;const query=normalize(search.value);qsa('[data-km-picker-row]',picker).forEach(row=>row.hidden=!normalize(row.textContent).includes(query))});
  }
  function updateKmTotals(){
    const node=qs('[data-km-total]');if(node)node.textContent=kmDistance().toLocaleString('pt-BR',{maximumFractionDigits:1})+' km';
    const total=qs('[data-km-reimbursement-total]'),totalValue=kmReimbursementTotal();if(total)total.textContent=totalValue==null?'Indisponível':kmMoney(totalValue);
    const note=qs('[data-km-policy-note]');if(note)note.textContent=kmPolicyState==='loading'?'Consultando política vigente…':kmPolicyState==='ready'?'Política vigente · '+kmMoney(kmPolicyRate)+'/km':'Política indisponível nesta sessão.';
    data().kmSegments.forEach(segment=>{const field=qs('[data-km-reimbursement="'+CSS.escape(segment.id)+'"]'),amount=kmReimbursement(segment),label=amount==null?'Indisponível':kmMoney(amount);if(field){qs('strong',field).textContent=label;qs('small',field).textContent=amount==null?'A estimativa depende da política vigente do ERP.':'Baseado em KM do trecho × política, sem multiplicar técnicos.'}const summary=qs('[data-km-summary-reimbursement="'+CSS.escape(segment.id)+'"]');if(summary)summary.textContent='Reembolso '+label});
  }
  function refreshKmSegmentStatus(segment){
    const row=qs('[data-km-row="'+CSS.escape(segment.id)+'"]');if(!row)return;
    const errors=kmErrors(segment);row.classList.toggle('has-pending',errors.length>0);row.classList.toggle('is-ready',errors.length===0);
    row.querySelectorAll('[data-km-field]').forEach(field=>{const label=field.closest('.create-expense-field'),error=errors.find(item=>item.field===field.dataset.kmField),filled=!!String(field.value||'').trim();label?.classList.toggle('has-error',!!error);label?.classList.toggle('is-filled',filled);label?.classList.toggle('is-empty',!filled);field.setAttribute('aria-invalid',String(!!error));let message=qs(':scope > .create-expense-error',label);if(error){if(!message){message=document.createElement('small');message.className='create-expense-error';label.append(message)}message.textContent=error.message}else message?.remove()});
    const meta=qs('.km-summary-meta',row);if(meta)meta.textContent=(segment.date?dateLabel(segment.date):'Data pendente')+' · '+(errors.length?errors.length+' pendência'+(errors.length===1?'':'s'):'Completo');
    updateKmProgress();
  }
  function updateKmProgress(){
    const ready=data().kmSegments.filter(item=>!kmErrors(item).length).length,total=data().kmSegments.length,width=total?Math.round(ready/total*100):0;
    const count=qs('.km-progress-row .create-expense-count strong');if(count){count.textContent=String(total);if(count.nextSibling)count.nextSibling.textContent=' '+(total===1?'trecho':'trechos')}
    const statuses=qsa('.km-progress-copy>span');if(statuses[0])statuses[0].innerHTML=icon('circle-check')+' '+ready+' completos';if(statuses[1])statuses[1].innerHTML=icon('circle-alert')+' '+(total-ready)+' pendentes';
    const bar=qs('.km-progress-track');if(bar){bar.setAttribute('aria-valuemax',String(Math.max(1,total)));bar.setAttribute('aria-valuenow',String(ready));const complete=qs('.is-complete',bar),pending=qs('.is-pending',bar);if(complete)complete.style.width=width+'%';if(pending)pending.style.width=(total?100-width:0)+'%'}
    const progress=qs('.create-progress-head strong');if(progress)progress.textContent=ready+' de '+total+' trechos completos';const rail=qs('.create-progress-rail span');if(rail)rail.style.width=width+'%';
  }
  function syncInternalKmValidation(row,item){
    if(!row||!item)return;const field=qs('[data-km-internal="observation"]',row),invalid=kmNumber(item.distance)>0&&!String(item.observation||'').trim();row.classList.toggle('has-error',invalid);if(invalid){field?.setAttribute('aria-invalid','true');if(!qs('.km-internal-error',row))field?.insertAdjacentHTML('afterend','<small class="km-internal-error">Informe uma observação para KM interno positivo.</small>');let alert=qs('.km-alert');if(!alert){alert=document.createElement('div');alert.className='create-expense-alert km-alert';alert.setAttribute('role','alert');qs('.km-progress-row')?.after(alert)}if(!qs('[data-internal-error]',alert))alert.insertAdjacentHTML('beforeend','<p data-internal-error><button type="button" data-km="focus-internal-error">KM interno · Informe a observação obrigatória.</button></p>')}else{field?.removeAttribute('aria-invalid');qs('.km-internal-error',row)?.remove();qs('[data-internal-error]')?.remove();const alert=qs('.km-alert');if(alert&&!alert.querySelector('div,ul,li,p'))alert.remove()}}
  function updateKmWarnings(){
    const segments=data().kmSegments,errors=segments.flatMap((segment,index)=>kmErrors(segment).map(error=>({segment,index,error}))),existing=qsa('.km-alert').find(node=>node.querySelector('ul'));
    if(!errors.length){existing?.remove();return}
    const count=new Set(errors.map(item=>item.segment.id)).size,markup='<div class="create-expense-alert km-alert" role="alert"><div>'+icon('circle-alert')+'<span><strong>'+errors.length+' pendência'+(errors.length===1?'':'s')+'</strong> em '+count+' trecho'+(count===1?'':'s')+'. Os trechos incompletos permanecem abertos.</span></div><ul>'+errors.map(({segment,index,error})=>'<li><button type="button" data-km="focus-error" data-km-id="'+esc(segment.id)+'" data-field="'+error.field+'">Trecho '+(index+1)+' · '+esc(error.message)+'</button></li>').join('')+'</ul></div>';
    if(existing)existing.outerHTML=markup;else qs('.km-progress-row')?.insertAdjacentHTML('afterend',markup);
  }
  function collapseKmSegmentRow(segment){
    const row=qs('[data-km-row="'+CSS.escape(segment.id)+'"]'),body=qs('.km-segment-body',row),toggle=qs('.km-segment-summary',row);if(!row||!body)return;
    row.classList.remove('is-expanded');row.classList.add('is-collapsed');toggle?.setAttribute('aria-expanded','false');const chevron=qs('.create-expense-chevron',toggle);if(chevron)chevron.innerHTML=icon('chevron-down');
    if(!motionOK()||!window.gsap){body.hidden=true;return}
    window.gsap.to(body,{height:0,paddingTop:0,paddingBottom:0,opacity:0,duration:.4,ease:'power2.inOut',overwrite:true,onComplete:()=>{body.hidden=true;window.gsap.set(body,{clearProps:'height,paddingTop,paddingBottom,opacity'})}});
  }
  function mountKmSegment(segment,index){
    const list=qs('.km-segment-list'),empty=qs('.create-expense-empty',list);if(!list)return null;empty?.remove();
    const template=document.createElement('template');template.innerHTML=kmSegmentMarkup(segment,index,data().selectedKmSegment);const row=template.content.firstElementChild,internal=qs('.km-internal-panel',list);if(!row)return null;list.insertBefore(row,internal||null);
    const relation=segment.relation,source=relation&&data().kmSegments.findIndex(item=>item.id===relation.sourceId);
    if(relation&&source>=0){const connector=document.createElement('div');connector.className='km-relation-connector';connector.dataset.relation=relation.type;const relationName={roundTrip:'Ida e volta',continuation:'Continuação',linked:'Vínculos reutilizados'}[relation.type]||'Relacionado';connector.innerHTML='<span aria-hidden="true"></span><strong>'+relationName+'</strong><small>do trecho '+String(source+1).padStart(2,'0')+'</small>';row.before(connector)}
    icons?.();return row;
  }
  function scrollKmRowIntoPosition(row){
    const reduced=!motionOK(),containers=[];for(let node=row.parentElement;node&&node!==document.body;node=node.parentElement){const overflow=getComputedStyle(node).overflowY;if((overflow==='auto'||overflow==='scroll')&&node.scrollHeight>node.clientHeight+1)containers.push(node)}
    row.scrollIntoView({behavior:reduced?'instant':'smooth',block:'center'});if(reduced)return Promise.resolve();
    return new Promise(resolve=>{let last=[window.scrollY,...containers.map(node=>node.scrollTop)],stable=0,frames=0;const started=performance.now();const check=now=>{const current=[window.scrollY,...containers.map(node=>node.scrollTop)],moved=current.some((value,index)=>Math.abs(value-(last[index]??value))>.5);stable=moved?0:stable+1;last=current;frames++;if((stable>=4&&frames>=4)||now-started>1000)resolve();else requestAnimationFrame(check)};requestAnimationFrame(check)});
  }
  function rebuildKmSegmentRelations(){
    const list=qs('.km-segment-list'),segments=data().kmSegments;if(!list)return;qsa('.km-relation-connector',list).forEach(node=>node.remove());
    segments.forEach((segment,index)=>{const row=qs('[data-km-row="'+CSS.escape(segment.id)+'"]',list);if(!row)return;const number=qs('.create-expense-order',row);if(number)number.textContent=String(index+1).padStart(2,'0');const source=segment.relation&&segments.findIndex(item=>item.id===segment.relation.sourceId);if(!segment.relation||source<0)return;const connector=document.createElement('div');connector.className='km-relation-connector';connector.dataset.relation=segment.relation.type;const label={roundTrip:'Ida e volta',continuation:'Continuação',linked:'Vínculos reutilizados'}[segment.relation.type]||'Relacionado';connector.innerHTML='<span aria-hidden="true"></span><strong>'+label+'</strong><small>do trecho '+String(source+1).padStart(2,'0')+'</small>';row.before(connector)});
  }
  function removeKmSegment(segment){
    const segments=data().kmSegments,index=segments.indexOf(segment),row=qs('[data-km-row="'+CSS.escape(segment.id)+'"]');if(index<0||!row||row.dataset.removing)return;
    const renderedRows=qsa('[data-km-row]',qs('.km-segment-list')),neighbor=renderedRows[index+1]||renderedRows[index-1],focusTarget=(neighbor&&qs('.km-segment-summary',neighbor))||qs('[data-km="add-blank"]');focusTarget?.focus({preventScroll:true});
    kmRevealVersion++;window.gsap?.killTweensOf(row);row.dataset.removing='true';row.inert=true;row.setAttribute('aria-hidden','true');
    data().kmSegments=segments.filter(item=>item.id!==segment.id);if(data().selectedKmSegment===segment.id)data().selectedKmSegment=data().kmSegments.at(-1)?.id||'';
    rebuildKmSegmentRelations();updateKmProgress();updateKmWarnings();updateKmTotals();updateKmLinkedAvailability();refreshKmMapPanel();saveDraft();
    const finish=()=>{row.remove();if(!data().kmSegments.length){const list=qs('.km-segment-list'),internal=qs('.km-internal-panel',list),empty=document.createElement('div');empty.className='create-expense-empty';empty.innerHTML=icon('route')+'<strong>Nenhum deslocamento lançado</strong><span>Adicione um trecho para iniciar o registro de quilometragem.</span>';list?.insertBefore(empty,internal||null)}};
    collapseListRow(row,finish);
  }
  function addKmSegment({copyLinks=false,origin='',destination='',date='',linkSource=null,relationType=''}={}){
    const segments=data().kmSegments,previous=segments.at(-1),copyingLinkedClients=copyLinks&&relationType==='linked';
    const source=linkSource||(copyingLinkedClients?[...segments].reverse().find(item=>!kmErrors(item).length&&item.clients?.length):null);
    if(copyingLinkedClients&&(!source||kmErrors(source).length||!source.clients?.length)){showToast('É necessário um trecho válido com clientes vinculados para reutilizar os clientes.');updateKmLinkedAvailability();return}
    const collapsePrevious=!!previous&&!kmErrors(previous).length&&!previous.collapsed;
    if(previous)previous.collapsed=kmErrors(previous).length===0;
    const relation=source&&copyLinks?{type:relationType||'linked',sourceId:source.id}:null;
    const segment=newKmSegment({origin,destination,date,clients:copyLinks?[...(source?.clients||[])]:[],localTechs:selectedReportTechs(),relation,collapsed:false});
    segments.push(segment);data().selectedKmSegment=segment.id;saveDraft();closeExpenseAddMenu();
    if(collapsePrevious)collapseKmSegmentRow(previous);
    const row=mountKmSegment(segment,segments.length-1);if(row)row.style.visibility='hidden';refreshKmSegmentStatus(segment);updateKmWarnings();updateKmTotals();updateKmLinkedAvailability();refreshKmMapPanel();syncSummaryNavigation();
    const revealVersion=++kmRevealVersion,motionAllowed=motionOK(),positioned=scrollKmRowIntoPosition(row),reveal=()=>{if(!row?.isConnected)return;row.style.visibility='';if(revealVersion!==kmRevealVersion){row.style.opacity='';row.style.transform='';return}const dateField=qs('[data-km-field="date"][data-km-id="'+CSS.escape(segment.id)+'"]'),focusDate=()=>row.isConnected&&revealVersion===kmRevealVersion&&focusField(dateField);if(motionAllowed)revealListRow(row,focusDate);else setTimeout(focusDate,250)};
    if(motionAllowed)positioned.then(reveal);else reveal();
  }
  function openKmPicker(segment,kind,button){const dialog=qs('[data-km-picker]'),choices=kind==='client'?(data().refund==='Reembolsável'?data().clients:[]):kind==='tech'?selectedReportTechs():[];if(!dialog||!segment||!choices.length)return;const selected=kind==='client'?segment.clients:(Array.isArray(segment.localTechs)?segment.localTechs:choices),noun=kind==='client'?'clientes':'técnicos';kmPicker={segmentId:segment.id,kind,selection:new Set(selected),returnEl:button};qs('[data-km-picker-title]',dialog).textContent='Selecionar '+noun;qs('[data-km-picker-kicker]',dialog).textContent=kind==='client'?'CLIENTES DOS DADOS GERAIS':'EQUIPE DOS DADOS GERAIS';qs('[data-km-picker-search]',dialog).value='';qs('[data-km-picker-rows]',dialog).innerHTML=choices.map(name=>'<tr data-km-picker-row><td><input type="checkbox" value="'+esc(name)+'" '+(kmPicker.selection.has(name)?'checked':'')+' aria-label="Selecionar '+esc(name)+'"></td><th scope="row">'+esc(name)+'</th><td><span class="create-picker-record-type">'+(kind==='client'?'Cliente':'Técnico do relatório')+'</span></td></tr>').join('');qsa('[data-km-picker-row]').forEach(row=>row.classList.toggle('is-selected',qs('input',row).checked));updateKmPickerCount();dialog.showModal();qs('[data-km-picker-search]',dialog).focus()}
  function updateKmPickerCount(){const count=kmPicker?.selection.size||0,node=qs('[data-km-picker-count]');if(node)node.textContent=count+' '+(count===1?'selecionado':'selecionados')}
  function closeKmPicker(restore=true){const dialog=qs('[data-km-picker]');if(dialog?.open)dialog.close();if(restore)kmPicker?.returnEl?.focus();kmPicker=null}
  function kmActivate(button){
    const action=button.dataset.km,id=button.dataset.kmId,segment=id&&kmSegment(id);
    if(action==='add-blank'){addKmSegment();return}
    if(action==='add-linked'){if(button.disabled)return;const source=kmSegment(button.dataset.sourceId);addKmSegment({copyLinks:true,linkSource:source,relationType:'linked'});return}
    if(action==='map-toggle'){data().kmMapCollapsed=!data().kmMapCollapsed;renderKmStage(false);scheduleSave();return}
    if(action==='select-segment'&&segment){data().selectedKmSegment=id;if(segment.collapsed){if(kmErrors(segment).length){segment.collapsed=false}else segment.collapsed=false}else if(!kmErrors(segment).length)segment.collapsed=true;renderKmStage(false);scheduleSave();return}
    if(action==='map-select-segment'&&segment){data().selectedKmSegment=id;renderKmStage(false);scheduleSave();qs('[data-km-row="'+CSS.escape(id)+'"]')?.scrollIntoView({behavior:motionOK()?'smooth':'instant',block:'nearest'});return}
    if(action==='confirm-point'&&segment){const field=button.dataset.field,key=id+':'+field;clearTimeout(kmSearchTimers.get(key));kmSearchControllers.get(key)?.abort();kmSearchVersions.set(key,(kmSearchVersions.get(key)||0)+1);segment[field+'Confirmed']=!!segment[field]?.trim();if(!segment[field+'Point'])segment.routeGeoJSON=null;data().selectedKmSegment=id;renderKmStage(false);scheduleSave();if(segment.originConfirmed&&segment.destinationConfirmed)requestKmRoute(segment);return}
    if(action==='select-address'&&segment){selectKmAddress(button);return}
    if(action==='round-trip'&&segment){addKmSegment({copyLinks:true,origin:segment.destination,destination:segment.origin,linkSource:segment,relationType:'roundTrip'});return}
    if(action==='continue'&&segment){addKmSegment({copyLinks:true,origin:segment.destination,linkSource:segment,relationType:'continuation'});return}
    if(action==='remove'&&segment){removeKmSegment(segment);return}
    if(action==='focus-error'&&segment){segment.collapsed=false;data().selectedKmSegment=id;renderKmStage(false);const field=button.dataset.field,target=field==='clients'?qs('[data-km="picker-open"][data-kind="client"]',qs('[data-km-row="'+CSS.escape(id)+'"]')):field==='techs'?qs('[data-km="picker-open"][data-kind="tech"]',qs('[data-km-row="'+CSS.escape(id)+'"]')):qs('[data-km-field="'+CSS.escape(field)+'"]',qs('[data-km-row="'+CSS.escape(id)+'"]'));target?.focus();target?.scrollIntoView?.({behavior:motionOK()?'smooth':'instant',block:'center'});return}
    if(action==='focus-internal-error'){const target=qs('[data-km-internal="observation"]');target?.focus();target?.scrollIntoView?.({behavior:motionOK()?'smooth':'instant',block:'center'});return}
    if(action==='internal-add'){if(data().internalKm.length){showToast('O deslocamento interno é um único campo acumulado por relatório.');return}data().internalKm.push({id:crypto.randomUUID?.()||('internal-'+Date.now()),distance:'',observation:''});renderKmStage(false);const lastInternal=qs('.km-internal-row');qs('[data-km-internal="distance"]',lastInternal)?.focus();scheduleSave();return}
    if(action==='internal-remove'){data().internalKm=data().internalKm.filter(item=>item.id!==button.dataset.internalId);renderKmStage(false);scheduleSave();return}
    if(action==='picker-open'&&segment){const kind=button.dataset.kind;openKmPicker(segment,kind,button);return}
    if(action==='picker-close'||action==='picker-cancel'){closeKmPicker();return}
    if(action==='picker-apply'&&kmPicker){const current=kmSegment(kmPicker.segmentId),kind=kmPicker.kind;if(current){const allowed=new Set(kind==='client'?(data().refund==='Reembolsável'?data().clients:[]):selectedReportTechs());if(kind==='client')current.clients=[...kmPicker.selection].filter(name=>allowed.has(name));else current.localTechs=[...kmPicker.selection].filter(name=>allowed.has(name));}data().selectedKmSegment=kmPicker.segmentId;closeKmPicker(false);renderKmStage(false);scheduleSave();qs('[data-km="picker-open"][data-kind="'+kind+'"][data-km-id="'+CSS.escape(data().selectedKmSegment)+'"]')?.focus();return}
    if(action==='picker-change'&&kmPicker){button.checked?kmPicker.selection.add(button.value):kmPicker.selection.delete(button.value);button.closest('tr')?.classList.toggle('is-selected',button.checked);updateKmPickerCount()}
  }
  function openExpensePicker(button){
    const expense=expenseById(button.dataset.expenseId),kind=button.dataset.kind;if(!expense)return;
    const key=kind==='client'?'clients':'techs',allowed=kind==='client'?(data().refund==='Reembolsável'?data().clients:[]):selectedReportTechs(),allowedSet=new Set(allowed),selected=expense[key]||[],stale=kind==='tech'?selected.filter(name=>!allowedSet.has(name)):[],options=kind==='tech'?allowed:[...new Set([...allowed,...selected])];
    expensePicker={id:expense.id,key,selection:new Set(kind==='tech'?selected.filter(name=>allowed.includes(name)):selected),allowed:new Set(allowed),returnEl:button};
    qs('[data-expense-picker-title]').textContent='Selecionar '+(kind==='client'?'clientes':'técnicos');
    qs('[data-expense-picker-rows]').innerHTML=options.map(name=>'<tr data-expense-picker-row><td><input type="checkbox" data-expense-option value="'+esc(name)+'" '+(expensePicker.selection.has(name)?'checked':'')+'></td><th scope="row"><span>'+esc(name)+'</span></th><td><span class="create-picker-record-type">'+(kind==='client'?'Cliente':'Técnico')+'</span></td></tr>').join('')||'<tr><td colspan="3" class="create-selection-empty">Nenhum vínculo disponível nos Dados Gerais.</td></tr>';
    const staleNotice=qs('[data-expense-picker-stale]');staleNotice.hidden=!stale.length;staleNotice.textContent=stale.length?'Vínculos preservados de uma equipe anterior: '+stale.join(', ')+'. Ao aplicar esta seleção, eles serão removidos; cancele para mantê-los.':'';
    qs('[data-expense-picker-count]').textContent=expensePicker.selection.size+' selecionados';qs('[data-expense-picker-search]').value='';qs('[data-expense-picker-search]').oninput=event=>{const query=normalize(event.target.value);qsa('[data-expense-picker-row]').forEach(row=>row.hidden=!normalize(row.textContent).includes(query))};
    qs('[data-expense-selection]').showModal();qs('[data-expense-picker-search]').focus();
  }
  function closeExpensePicker(restore=true){const dialog=qs('[data-expense-selection]');if(dialog?.open)dialog.close();const trigger=expensePicker?.returnEl;expensePicker=null;if(restore)trigger?.focus()}
  function expensePickerChange(event){const input=event.target.closest('[data-expense-option]');if(!input||!expensePicker||!expensePicker.allowed.has(input.value)){if(input)input.checked=false;return}input.checked?expensePicker.selection.add(input.value):expensePicker.selection.delete(input.value);input.closest('tr')?.classList.toggle('is-selected',input.checked);qs('[data-expense-picker-count]').textContent=expensePicker.selection.size+' selecionados'}
  function applyExpensePicker(){if(!expensePicker)return;const {id,key,selection}=expensePicker,expense=expenseById(id);if(expense){const allowed=key==='techs'?new Set(selectedReportTechs()):null;expense[key]=[...selection].filter(name=>!allowed||allowed.has(name))}closeExpensePicker(false);renderExpenseStage();scheduleSave()}
  function updateExpenseSummary(expense){
    const row=qs('[data-expense-row="'+CSS.escape(expense.id)+'"]');if(!row)return;
    const errors=expenseErrors(expense);row.classList.toggle('has-pending',!!errors.length);row.classList.toggle('is-ready',!errors.length);
    const summary=qs('.create-expense-summary',row);summary.innerHTML='<span class="create-expense-order">'+String(data().expenses.indexOf(expense)+1).padStart(2,'0')+'</span>'+expenseSummary(expense)+'<span class="create-expense-chevron">'+icon(expense.collapsed?'chevron-down':'chevron-up')+'</span>';summary.setAttribute('aria-expanded',String(!expense.collapsed));
    const total=qs('[data-expense-total-value]');if(total){const cents=expenseTotalCents();total.dataset.totalCents=String(cents);total.textContent=money(cents/100)}
    const status=qs('.create-progress-head strong');if(status)status.textContent+='' ;
  }
  function focusExpenseField(id,field){const expense=expenseById(id),row=expense&&qs('[data-expense-row="'+CSS.escape(id)+'"]');if(!expense||!row)return;expense.collapsed=false;renderExpenseStage();const updated=qs('[data-expense-row="'+CSS.escape(id)+'"]'),target=field==='clients'?qs('[data-expense="entity-picker"][data-kind="client"]',updated):field==='techs'?qs('[data-expense="entity-picker"][data-kind="tech"]',updated):field==='attachments'?qs('[data-expense-files]',updated):qs('[data-expense-field="'+CSS.escape(field)+'"]',updated);focusField(target||updated);updated?.scrollIntoView?.({behavior:motionOK()?'smooth':'instant',block:'center'});}
  function closeExpenseAddMenu(){const menu=qs('[data-expense-add-menu]'),toggle=qs('[data-expense="add-menu-toggle"]');if(menu)menu.hidden=true;toggle?.setAttribute('aria-expanded','false')}
  function addExpense(copyLinks=false){
    const expenses=data().expenses,previous=expenses.at(-1);
    expenses.forEach(item=>{item.collapsed=expenseErrors(item).length===0});
    const item={id:crypto.randomUUID?.()||('expense-'+Date.now()+'-'+Math.random().toString(36).slice(2,7)),date:'',type:'',description:'',value:'',payer:copyLinks&&previous?.payer?previous.payer:'tecnico',attachments:[],clients:copyLinks?[...(previous?.clients||[])]:[],techs:copyLinks?[...(previous?.techs||[])]:[],documentType:'',documentNumber:'',observation:'',hotelStart:'',hotelEnd:'',collapsed:false};
    expenses.push(item);activeStep='expenses';saveDraft();closeExpenseAddMenu();renderExpenseStage(false);
    const row=qs('[data-expense-row="'+CSS.escape(item.id)+'"]'),firstPending=qs('[data-expense-field="date"]',row);
    row?.scrollIntoView({behavior:motionOK()?'smooth':'instant',block:'center'});focusField(firstPending);revealListRow(row);
  }
  function expenseActivate(button){
    const action=button.dataset.expense,id=button.dataset.expenseId,expense=id&&expenseById(id);
    if(action==='attachment-usage'){positionAttachmentUsagePopover(button,qs('#create-attachment-usage'));return}
    if(action==='attachment-usage-close')return;
    if(action==='add'){addExpense(false);return}
    if(action==='add-blank'){addExpense(false);return}
    if(action==='add-linked'){addExpense(true);return}
    if(action==='add-menu-toggle'){const menu=qs('[data-expense-add-menu]'),opening=!!menu?.hidden;if(menu)menu.hidden=!opening;button.setAttribute('aria-expanded',String(opening));if(opening)qs('[role="menuitem"]',menu)?.focus();return}
    if(action==='cycle-document'&&expense){const previous=expense.documentType;expense.documentType=previous==='nota_fiscal'?'recibo':'nota_fiscal';renderExpenseStagePreservingFocus(id,'documentType');const current=qs('[data-expense-field="documentType"]',qs('[data-expense-row="'+CSS.escape(id)+'"]'));if(current&&motionOK())window.gsap?.fromTo(qs('.create-document-current',current),{y:previous==='recibo'?-8:8,opacity:0},{y:0,opacity:1,duration:.22,ease:'power2.out',clearProps:'transform,opacity'});scheduleSave();return}
    if(action==='toggle'&&expense){
      if(expense.collapsed){
        expense.collapsed=false;const row=button.closest('[data-expense-row]'),details=qs('.create-expense-details',row);
        row.classList.remove('is-collapsed');row.classList.add('is-expanded');details.hidden=false;
        button.setAttribute('aria-expanded','true');button.querySelector('.create-expense-chevron').innerHTML=icon('chevron-up');
        if(motionOK())window.gsap.fromTo(details,{height:0,opacity:0},{height:'auto',opacity:1,duration:.36,ease:'power2.out',clearProps:'height,opacity'});
        row.scrollIntoView({behavior:motionOK()?'smooth':'instant',block:'nearest'});return;
      }
      const errors=expenseErrors(expense);
      if(errors.length){
        expense.collapsed=false;const first=errors[0],row=button.closest('[data-expense-row]');
        qs('.create-expense-details',row)?.classList.add('has-validation-error');
        showToast('Complete as pendências antes de recolher esta despesa.');
        qs('[data-expense-field="'+CSS.escape(first.field)+'"]',row)?.focus();return;
      }
      expense.collapsed=true;const details=qs('.create-expense-details',button.closest('[data-expense-row]'));
      button.setAttribute('aria-expanded','false');button.querySelector('.create-expense-chevron').innerHTML=icon('chevron-down');
      if(motionOK())window.gsap.to(details,{height:0,opacity:0,duration:.32,ease:'power2.inOut',onComplete:()=>{details.hidden=true;details.style.removeProperty('height');details.style.removeProperty('opacity')}});else details.hidden=true;
      button.closest('[data-expense-row]').classList.add('is-collapsed');return;
    }
    if(action==='remove'&&expense){const row=button.closest('[data-expense-row]');const clean=()=>{(expense.attachments||[]).forEach(file=>{const url=attachmentUrls.get(file.key);if(url)URL.revokeObjectURL(url);attachmentUrls.delete(file.key);deleteBlob(file.key)});data().expenses=data().expenses.filter(item=>item.id!==id);renderExpenseStage(false);scheduleSave()};collapseListRow(row,clean);return}
    if(action==='entity-picker')return openExpensePicker(button);
    if(action==='picker-apply')return applyExpensePicker();
    if(action==='picker-cancel'||action==='picker-close')return closeExpensePicker();
    if(action==='focus-error')return focusExpenseField(id,button.dataset.field);
    if(action==='preview'){
      const file=expense?.attachments?.find(item=>item.id===button.dataset.fileId);if(!file)return;
      const url=file.preview||attachmentUrls.get(file.key);
      if(file.type?.startsWith('image/')&&button instanceof HTMLElement){
        const popover=qs('[data-expense-image-preview]'),content=qs('[data-expense-image-content]'),rect=button.getBoundingClientRect();
        content.innerHTML=url?'<figure><img src="'+esc(url)+'" alt="Prévia de '+esc(file.name)+'"><figcaption><strong>'+esc(file.name)+'</strong><span>'+formatBytes(file.size)+' · imagem</span>'+(file.download?'<a href="'+esc(file.download)+'">Baixar</a>':'')+'</figcaption></figure>':'<p>Prévia não disponível nesta sessão.</p>';
        const width=Math.min(420,window.innerWidth-24),left=Math.max(12,Math.min(window.innerWidth-width-12,rect.left+rect.width/2-width/2)),top=Math.max(12,Math.min(window.innerHeight-300,rect.top-300));
        popover.style.left=left+'px';popover.style.top=top+'px';
        if(popover.showPopover)popover.showPopover();else{qs('[data-expense-preview-content]').innerHTML=url?'<img src="'+url+'" alt="Prévia de '+esc(file.name)+'">':'<p>Prévia não disponível nesta sessão. O arquivo continua no rascunho local.</p>';qs('[data-expense-preview]').showModal()}
        return;
      }
      const content=qs('[data-expense-preview-content]');content.innerHTML=url?'<iframe title="Prévia de '+esc(file.name)+'" src="'+esc(url)+'"></iframe>'+(file.download?'<a class="button" href="'+esc(file.download)+'">Baixar comprovante</a>':''):'<p>Prévia não disponível nesta sessão.</p>';
      qs('[data-expense-preview]').showModal();return;
    }
    if(action==='preview-close'){qs('[data-expense-preview]').close();return}
    if(action==='image-preview-close'){const popover=qs('[data-expense-image-preview]');if(popover?.hidePopover)popover.hidePopover();return}
    if(action==='remove-file'&&expense){
      const file=expense.attachments.find(item=>item.id===button.dataset.fileId);if(!file)return;
      const remove=()=>{const url=attachmentUrls.get(file.key);if(url)URL.revokeObjectURL(url);attachmentUrls.delete(file.key);if(!file.remove)deleteBlob(file.key);expense.attachments=expense.attachments.filter(item=>item.id!==file.id);if(!root.hidden){renderExpenseStage();scheduleSave();}};
      if(!file.remove){remove();return;}
      if(!window.confirm('Remover este comprovante do servidor?'))return;
      button.disabled=true;
      remote.removeFile(file.remove).then(remove).catch(error=>{button.disabled=false;if(!root.hidden)showToast(error.message);});
      return;
    }
  }
  function wireExpenseForm(){
    const form=qs('#create-form');
    form?.addEventListener('input',event=>{const field=event.target.closest('[data-expense-field]');if(!field)return;const expense=expenseById(field.closest('[data-expense-row]')?.dataset.expenseRow);if(!expense)return;expense[field.dataset.expenseField]=field.value;if(field.type==='radio'&&field.dataset.expenseField==='payer')return;if(field.dataset.expenseField==='type'){expense.collapsed=false;renderExpenseStagePreservingFocus(expense.id,field.dataset.expenseField);scheduleSave();return}expense.collapsed=false;renderExpenseStagePreservingFocus(expense.id,field.dataset.expenseField,field.selectionStart);scheduleSave()});
    form?.addEventListener('change',event=>{const field=event.target.closest('[data-expense-field]');if(field){const expense=expenseById(field.closest('[data-expense-row]')?.dataset.expenseRow);if(expense){expense[field.dataset.expenseField]=field.value;if(field.type==='radio'&&field.dataset.expenseField==='payer'){scheduleSave();return}expense.collapsed=false;renderExpenseStagePreservingFocus(expense.id,field.dataset.expenseField);scheduleSave()}return}const input=event.target.closest('[data-expense-files]');if(input)acceptExpenseFiles(input.dataset.expenseFiles,[...input.files])});
    form?.addEventListener('submit',event=>event.preventDefault());
    form?.addEventListener('dragover',event=>{const zone=event.target.closest('[data-expense-drop]');if(!zone)return;event.preventDefault();zone.classList.add('is-dragging')});
    form?.addEventListener('dragleave',event=>{const zone=event.target.closest('[data-expense-drop]');if(zone&&!zone.contains(event.relatedTarget))zone.classList.remove('is-dragging')});
    form?.addEventListener('drop',event=>{const zone=event.target.closest('[data-expense-drop]');if(!zone)return;event.preventDefault();zone.classList.remove('is-dragging');acceptExpenseFiles(zone.dataset.expenseDrop,[...event.dataTransfer.files])});
    qs('[data-expense-picker-rows]')?.addEventListener('change',expensePickerChange);
    const usageButton=qs('[data-expense="attachment-usage"]'),usagePopover=qs('#create-attachment-usage');
    usagePopover?.addEventListener('toggle',event=>{const open=event.newState==='open';usageButton?.setAttribute('aria-expanded',String(open));if(open&&motionOK()&&window.gsap)window.gsap.fromTo(usagePopover,{opacity:0,y:-6,scale:.985,transformOrigin:'top right'},{opacity:1,y:0,scale:1,duration:.15,ease:'power2.out',overwrite:true,clearProps:'transform,opacity'})});
  }
  function renderExpenseStagePreservingFocus(id,field,caret){renderExpenseStage(false);const row=qs('[data-expense-row="'+CSS.escape(id)+'"]'),target=qs('[data-expense-field="'+CSS.escape(field)+'"]:checked',row)||qs('[data-expense-field="'+CSS.escape(field)+'"]:not([type="radio"])',row)||qs('[data-expense-field="'+CSS.escape(field)+'"]',row);focusField(target);if(caret!==undefined&&(target instanceof HTMLTextAreaElement||target?.type==='text'||target?.type==='search'))target.setSelectionRange(caret,caret)}
  async function acceptExpenseFiles(id,files){
    const expense=expenseById(id);if(!expense)return;const originalIds=new Set((expense.attachments||[]).map(file=>file.id));
    for(const file of files){
      const ext=file.name.split('.').pop().toLowerCase(),mime=file.type||'',allowed={pdf:['application/pdf'],jpg:['image/jpeg'],jpeg:['image/jpeg'],png:['image/png']};
      let invalid='';if(!file.size)invalid='Arquivo vazio.';else if(!allowed[ext]||(mime&&!allowed[ext].includes(mime)))invalid='Formato não permitido. Use PDF, JPG, JPEG ou PNG.';else{const sig=new Uint8Array(await file.slice(0,8).arrayBuffer()),valid=ext==='pdf'?String.fromCharCode(...sig.slice(0,4))==='%PDF':ext==='png'?sig.join(',')==='137,80,78,71,13,10,26,10':sig[0]===255&&sig[1]===216&&sig[2]===255;if(!valid)invalid='O conteúdo do arquivo não corresponde ao formato informado.'}
      const item={id:crypto.randomUUID?.()||('file-'+Date.now()+Math.random()),key:'rv.analytics.01.report-expense:'+id+':'+(crypto.randomUUID?.()||Date.now()),name:file.name,type:file.type||allowed[ext]?.[0]||'',size:file.size,invalid};
      expense.attachments.push(item);if(!invalid){const url=URL.createObjectURL(file);attachmentUrls.set(item.key,url);await storeBlob(item.key,file).catch(()=>{item.invalid='Não foi possível guardar este comprovante neste navegador.'})}
    }
    renderExpenseStage(false);if(motionOK()){const added=qsa('[data-expense-row="'+CSS.escape(id)+'"] .create-expense-file').filter(node=>!originalIds.has(node.dataset.attachmentId));if(added.length)window.gsap.fromTo(added,{opacity:0,y:8,scale:.98},{opacity:1,y:0,scale:1,duration:.22,stagger:.035,ease:'power2.out',clearProps:'opacity,transform'})}scheduleSave();
  }
  function attachmentDb(){return new Promise((resolve,reject)=>{if(!indexedDB)return reject(new Error('IndexedDB indisponível'));const request=indexedDB.open('rv-analytics-lab-expense-files',1);request.onupgradeneeded=()=>request.result.createObjectStore('files');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
  async function storeBlob(key,blob){const db=await attachmentDb();return new Promise((resolve,reject)=>{const tx=db.transaction('files','readwrite');tx.objectStore('files').put(blob,key);tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>{db.close();reject(tx.error)}})}
  async function loadBlob(key){const db=await attachmentDb();return new Promise((resolve,reject)=>{const tx=db.transaction('files','readonly'),request=tx.objectStore('files').get(key);request.onsuccess=()=>{db.close();resolve(request.result)};request.onerror=()=>{db.close();reject(request.error)}})}
  async function deleteBlob(key){try{const db=await attachmentDb();await new Promise((resolve,reject)=>{const tx=db.transaction('files','readwrite');tx.objectStore('files').delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close()}catch{}}
  async function hydrateAttachmentPreviews(){for(const expense of data().expenses||[])for(const file of expense.attachments||[]){if(file.invalid||attachmentUrls.has(file.key))continue;try{const blob=await loadBlob(file.key);if(blob)attachmentUrls.set(file.key,URL.createObjectURL(blob));}catch{} }if(activeStep==='expenses')renderExpenseStagePreviews()}
  function renderExpenseStagePreviews(){for(const expense of data().expenses||[])for(const file of expense.attachments||[]){const host=qs('[data-attachment-id="'+CSS.escape(file.id)+'"] .create-expense-file-preview');const url=attachmentUrls.get(file.key);if(host&&url&&file.type?.startsWith('image/'))host.querySelector('img')||(host.insertAdjacentHTML('afterbegin','<img src="'+url+'" alt="Prévia de '+esc(file.name)+'">'),host.querySelector('svg')?.remove())}}
  function positionAttachmentUsagePopover(button,popover){if(!button||!popover)return;const rect=button.getBoundingClientRect(),width=Math.min(310,window.innerWidth-24),height=190,left=Math.max(12,Math.min(window.innerWidth-width-12,rect.right-width));let top=rect.bottom+8;if(top+height>window.innerHeight-12)top=rect.top-height-8;popover.style.width=width+'px';popover.style.left=left+'px';popover.style.top=Math.max(12,top)+'px'}
  function cityMarkup(city,index){
    const hasValue=!!city.city.trim(),open=index===0||index===data().cities.length-1||hasValue;
    const selected=findMunicipality(city.city,city.state),display=selected?municipalityLabel(selected):city.city;
    const selectedOption=display?'<option value="'+esc(city.internationalId?'international:'+city.internationalId:display)+'" selected>'+esc(display)+'</option>':'';
    const municipality='<label class="create-expense-field create-general-field create-city-name"><span class="create-expense-control-shell"><span class="create-expense-label">Município / UF</span><select data-city-field="city" data-municipality-search data-index="'+index+'" aria-label="Pesquisar município e UF" placeholder="Digite município ou UF"><option value=""></option>'+selectedOption+'</select></span></label>';
    const field=(label,control,extra='')=>generalField(label,control,extra);
    return '<article class="create-city '+(open?'is-open':'')+'" data-city-index="'+index+'"><div class="create-city-heading"><button type="button" class="create-city-toggle" data-create="city-toggle" aria-expanded="'+open+'"><span class="create-city-index">'+String(index+1).padStart(2,'0')+'</span><span class="create-city-title"><strong>'+(esc(city.city)||'Nova cidade')+'</strong><small>'+esc(cityHeaderLabel(city))+'</small></span><span class="create-city-chevron">'+icon('chevron-down')+'</span></button>'+(index>0?'<button type="button" data-create="city-remove" aria-label="Remover cidade '+(index+1)+'" class="create-city-remove" data-index="'+index+'">'+icon('trash-2')+'</button>':'')+'</div><div class="create-city-body" '+(!open?'hidden':'')+'><div class="create-city-fields">'+municipality+field('Endereço ou referência <small>opcional</small>','<input data-city-field="address" data-index="'+index+'" value="'+esc(city.address)+'" placeholder="Rua, unidade ou marco de referência">','create-address')+field('Observação da cidade <small>opcional</small>','<input data-city-field="observation" data-index="'+index+'" value="'+esc(city.observation)+'" placeholder="Informação complementar">','create-city-note')+'</div></div></article>';
  }
  function summaryIssues(){
    const result=issues().map(message=>({stage:'general',label:'Dados Gerais',message}));
    data().expenses.forEach((expense,index)=>expenseErrors(expense).forEach(error=>result.push({stage:'expenses',id:expense.id,field:error.field,label:'Despesa '+(index+1),message:error.message})));
    data().kmSegments.forEach((segment,index)=>kmErrors(segment).forEach(error=>result.push({stage:'km',id:segment.id,field:error.field,label:'Trecho '+(index+1),message:error.message})));
    data().internalKm.forEach(item=>{if(kmNumber(item.distance)>0&&!String(item.observation||'').trim())result.push({stage:'km',id:item.id,field:'internal',label:'KM interno',message:'Informe uma observação para o KM interno.'})});
    return result;
  }
  function syncSummaryNavigation(){
    qsa('.create-step').forEach(button=>{if(button.textContent.includes('Resumo')&&button.getAttribute('aria-current')!=='step'){button.disabled=false;button.removeAttribute('aria-disabled');button.removeAttribute('title');button.dataset.create='stage-summary';const small=qs('.create-step-text small',button);if(small)small.textContent='Revisão local';const iconNode=button.lastElementChild;if(iconNode)iconNode.outerHTML=icon('arrow-right')}});
    qsa('.create-next-button').forEach(button=>{if(button.textContent.includes('Próximo')&&button.textContent.includes('Resumo')){button.disabled=false;button.removeAttribute('title');button.dataset.create='stage-summary'}});
    const saveState=qs('#create-save-state span');if(saveState)saveState.textContent='Rascunho local · salvo neste navegador';
    qsa('.create-expense-footer-leading>span').forEach(label=>{if(label.textContent.includes('Rascunho protegido'))label.innerHTML=icon('shield-check')+' Rascunho local · salvo neste navegador, sem envio ao ERP'});
  }
  function renderSummary(){
    const d=data(),errors=summaryIssues(),expenseCents=expenseTotalCents(),distance=kmDistance(),assigned=chosenTechs(),reimbursed=kmReimbursementTotal();
    const paidByTechCents=d.expenses.reduce((sum,item)=>sum+(item.payer==='tecnico'?(parseExpenseCents(item.value)||0):0),0);
    const paidByCompanyCents=d.expenses.reduce((sum,item)=>sum+(item.payer==='empresa'?(parseExpenseCents(item.value)||0):0),0);
    const kmEstimate=distance===0?0:reimbursed,kmEstimateCents=kmEstimate==null?null:Math.round(kmEstimate*100);
    const advanceCents=parseExpenseCents(d.advance)||0,totalCostCents=kmEstimateCents==null?null:expenseCents+kmEstimateCents;
    const balanceCents=kmEstimateCents==null?null:paidByTechCents+kmEstimateCents-advanceCents;
    const financialIncomplete=errors.length>0;
    const balanceState=balanceCents==null?'is-unavailable':financialIncomplete?'is-incomplete':balanceCents>0?'is-refund':balanceCents<0?'is-return':'is-zero';
    const balanceTitle=balanceCents==null?'Saldo aguardando política de KM':financialIncomplete?'Saldo provisório':balanceCents>0?'Valor a reembolsar':balanceCents<0?'Valor a devolver à empresa':'Contas zeradas';
    const balanceDescription=balanceCents==null?'A política de KM não está disponível nesta sessão. O saldo não inclui uma estimativa presumida.':financialIncomplete?'Há pendências no rascunho. Este valor parcial não representa o acerto final.':balanceCents>0?(d.refund==='Não reembolsável'?'Custo assumido pela empresa do grupo; o reembolso ao técnico permanece sujeito aos valores aprovados.':'A empresa deve reembolsar o técnico após a conferência.'):balanceCents<0?'O adiantamento supera os valores devidos; o técnico deve devolver a diferença à empresa.':'Os valores de reembolso e adiantamento se compensam.';
    const customerKmValue=distance===0?money(0):'Indisponível';
    const steps=STEPS.map(([step,glyph],index)=>'<button type="button" class="create-step '+(index===3?'is-current':'is-complete')+'" '+(index===0?'data-create="stage-general"':index===1?'data-create="stage-expenses"':index===2?'data-create="stage-km"':'aria-current="step"')+'><span class="create-step-index">'+(index===3?icon(glyph):String(index+1).padStart(2,'0'))+'</span><span class="create-step-text"><strong>'+step+'</strong><small>'+(index===3?'Revisão local':'Editar etapa')+'</small></span>'+icon(index===3?'circle-dot':'arrow-right')+'</button>').join('');
    const issueStageLabels={general:'Dados Gerais',expenses:'Despesas',km:'Quilometragem'},groupedIssues=new Map();
    errors.forEach(item=>{if(!groupedIssues.has(item.stage))groupedIssues.set(item.stage,[]);groupedIssues.get(item.stage).push(item)});
    const issueList=errors.length?'<div class="create-expense-alert summary-issues" role="alert"><div>'+icon('circle-alert')+'<span><strong>'+errors.length+' pendência'+(errors.length===1?'':'s')+'</strong> para revisar antes de uma futura integração.</span></div><div class="summary-issue-groups">'+[...groupedIssues].map(([stage,items])=>'<section class="summary-issue-group"><header><strong>'+issueStageLabels[stage]+'</strong><span>'+items.length+' pendência'+(items.length===1?'':'s')+'</span></header><ul>'+items.map(item=>'<li><button type="button" data-summary-go="'+item.stage+'" data-summary-id="'+esc(item.id||'')+'" data-summary-field="'+esc(item.field||'')+'">'+esc(item.stage==='general'?item.message:item.label+' · '+item.message)+'</button></li>').join('')+'</ul></section>').join('')+'</div></div>':'<div class="create-expense-alert summary-issues" role="status"><div>'+icon('circle-check')+'<span>Sem pendências locais nos campos verificados.</span></div></div>';
    const beneficiary=d.refund==='Reembolsável'?d.beneficiary:groupLabel(legacyGroupCode(d.companyGroup));
    const citySummary=d.cities.map(city=>[city.city,city.state].filter(Boolean).join(' - ')).filter(Boolean).join(' · ');
    const clientSummary=d.refund==='Reembolsável'?d.clients.join(' · ')||'Pendente':'Não aplicável';
    const summaryFacts=[['Relatório',d.type+' · '+d.refund],['Período',dateLabel(d.start)+' — '+dateLabel(d.end)],['Responsável',d.responsible||'Pendente'],['Equipe',assigned.join(' · ')||'Pendente'],[d.refund==='Reembolsável'?'Beneficiário':'Empresa responsável',beneficiary||'Pendente'],['Atendimento',clientSummary+' · '+(citySummary||'Cidades pendentes')]];
    const technicianExpenseCount=d.expenses.filter(item=>item.payer==='tecnico').length,companyExpenseCount=d.expenses.filter(item=>item.payer==='empresa').length;
    const internalKm=internalKmDistance(),internalKmNote=d.internalKm[0]?.observation?'<small>'+esc(d.internalKm[0].observation)+'</small>':'';
    const recordSummary='<div class="summary-record-totals"><article><span>Despesas</span><strong>'+d.expenses.length+'</strong><small>'+technicianExpenseCount+' pagas pelo técnico · '+companyExpenseCount+' pela empresa</small></article><article><span>Deslocamentos</span><strong>'+d.kmSegments.length+' trechos</strong><small>'+kmFormat(distance)+' km no total'+(internalKm>0?' · '+kmFormat(internalKm)+' km internos':'')+'</small>'+internalKmNote+'</article></div>';
    const clientReasons=d.clients.length?'<section class="summary-reasons summary-reveal"><header><span class="create-expense-kicker">ATENDIMENTO</span><h3>Motivos por cliente</h3></header><div class="summary-facts">'+d.clients.map(client=>'<div class="summary-fact summary-reason"><span>'+esc(client)+'</span><strong>'+esc(d.reasons[client]||'Pendente')+'</strong></div>').join('')+'</div></section>':'';
    const balanceAmount=balanceCents==null?'Indisponível':money(balanceCents/100);
    root.innerHTML='<header class="create-command-row"><button type="button" class="create-back" data-create="back">'+icon('arrow-left')+' <span>Relatórios</span></button><h1 id="create-heading">Resumo</h1><div class="create-command-actions"><div class="create-save-state" id="create-save-state" role="status">'+icon('shield-check')+'<span>Rascunho local · salvo neste navegador</span></div><button type="button" class="button create-import-trigger" data-create="stage-km">'+icon('arrow-left')+' Voltar aos trechos</button></div></header><div class="create-workflow-head"><aside class="create-progress"><div class="create-progress-head"><span>Revisão</span><strong>'+errors.length+' pendência'+(errors.length===1?'':'s')+'</strong></div><div class="create-progress-rail"><span style="width:'+(errors.length?'72':'100')+'%"></span></div><div class="create-progress-foot"><span>Prévia do formulário</span><span>Sem envio ao ERP</span></div></aside><nav class="create-steps" aria-label="Etapas do relatório">'+steps+'</nav></div><div class="create-layout create-summary-layout"><div class="create-form-column"><section class="create-section create-summary-workspace"><header class="create-expense-heading summary-heading summary-reveal"><div><span class="create-expense-kicker">ETAPA 04 · CONFERÊNCIA</span><h2>Resumo financeiro</h2><p>Confira os valores do rascunho antes de concluir. A conferência e a aprovação acontecem no ERP.</p></div></header>'+issueList+'<div class="summary-financial-grid"><section class="summary-payment-surface summary-reveal"><header><div><span class="create-expense-kicker">COMPOSIÇÃO DOS LANÇAMENTOS</span><h3>Despesas por pagador</h3></div><div class="summary-cost-total" aria-live="polite"><span>'+icon('wallet')+' Custo total do relatório</span><strong>'+(totalCostCents==null?'Indisponível':money(totalCostCents/100))+'</strong><small>'+(totalCostCents==null?'Política de KM indisponível; total parcial não será apresentado como total.':'Despesas lançadas + KM a ressarcir')+'</small></div></header><div class="summary-payer-pair"><div><span>Pago pelo técnico</span><strong>'+money(paidByTechCents/100)+'</strong></div><div><span>Pago pela empresa</span><strong>'+money(paidByCompanyCents/100)+'</strong></div></div><div class="summary-supporting-row"><div><span>KM a cobrar do cliente</span><strong>'+customerKmValue+'</strong><small>'+(distance>0?'Tarifa contratual indisponível no dataset fictício.':'Sem deslocamento a cobrar.')+'</small></div><div><span>Adiantamento recebido</span><strong>'+money(advanceCents/100)+'</strong><small>Valor informado em Dados Gerais</small></div></div></section><section class="summary-balance-hero '+balanceState+' summary-reveal" aria-live="polite"><div><span class="create-expense-kicker">SALDO FINAL · PRÉVIA LOCAL</span><h3>'+balanceTitle+'</h3><p>'+balanceDescription+'</p><small>Base: despesas pagas pelo técnico + KM a ressarcir − adiantamento. Sujeito à conferência e aprovação.</small></div><strong>'+balanceAmount+'</strong></section></div>'+clientReasons+'<section class="summary-review-grid"><section class="summary-review-block summary-reveal"><header><span class="create-expense-kicker">CONTEXTO DO RELATÓRIO</span><h3>Contexto</h3></header><div class="summary-facts">'+summaryFacts.map(([label,value])=>'<div class="summary-fact"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>').join('')+'</div></section><section class="summary-review-block summary-reveal"><header><span class="create-expense-kicker">VISÃO CONSOLIDADA</span><h3>Movimentação</h3></header>'+recordSummary+'</section></section><footer class="create-expense-stage-footer summary-footer"><div class="create-expense-footer-leading"><span>'+icon('shield-check')+' Dados fictícios, locais ao navegador</span><small>O Analytics Lab não envia nem conclui relatórios no ERP.</small></div><div class="create-expense-stage-actions"><button type="button" class="button create-save-button" data-create="save">'+icon('save')+' Salvar localmente</button><button type="button" class="button" disabled aria-disabled="true" title="Integração ao ERP não habilitada">Concluir relatório</button></div></footer></section></div></div><div class="create-toast" id="create-toast" role="status" aria-live="polite" hidden></div>';
    if(financialIncomplete){const cost=qs('.summary-cost-total',root);if(cost){const label=qs('span',cost);if(label?.lastChild)label.lastChild.textContent=' Custo informado até agora';const note=qs('small',cost);if(note)note.textContent='Soma parcial; revise as pendências antes do acerto.'}const kicker=qs('.summary-balance-hero .create-expense-kicker',root);if(kicker)kicker.textContent='ACERTO PARCIAL · PENDÊNCIAS'}
    activeStep='summary';icons?.();
    if(motionOK()&&window.gsap)window.gsap.fromTo(root.querySelectorAll('.summary-reveal'),{opacity:0,y:7},{opacity:1,y:0,duration:.28,stagger:.035,ease:'power2.out',clearProps:'opacity,transform'});
  }
  function render(){
    if(activeStep==='summary'){renderSummary();return}
    if(activeStep==='expenses'){renderExpenseStage();return}
    if(activeStep==='km'){renderKmStage();return}
    const d=data(),p=progress(),errors=issues(),records=getRecords()||[];
    const completion=p.required.filter(key=>p.done[key]).length,ratio=Math.round(completion/p.required.length*100);
    root.innerHTML='<header class="create-command-row"><button type="button" class="create-back" data-create="back">'+icon('arrow-left')+' <span>Relatórios</span></button><h1 id="create-heading">Dados gerais</h1><div class="create-command-actions"><div class="create-save-state" id="create-save-state" role="status">'+icon('shield-check')+'<span>Rascunho protegido · salvo neste navegador</span></div><button type="button" class="button create-import-trigger" data-create="import">'+icon('history')+' Importar relatório antigo</button><button type="button" class="button create-next-button" data-create="stage-expenses">Próximo · Despesas '+icon('arrow-right')+'</button></div></header>'+
      '<div class="create-workflow-head"><aside class="create-progress"><div class="create-progress-head"><span>Dados gerais</span><strong>'+completion+' de '+p.required.length+' itens</strong></div><div class="create-progress-rail"><span style="width:'+ratio+'%"></span></div><div class="create-progress-foot"><span>'+ratio+'% preparado</span><span>Rascunho editável</span></div></aside><nav class="create-steps" aria-label="Etapas do relatório">'+STEPS.map(([step,glyph],index)=>'<button type="button" class="create-step '+(!index?'is-current':'is-pending')+'" '+(index===0?'aria-current="step"':index===1?'data-create="stage-expenses"':index===2?'data-create="stage-km"':'disabled aria-disabled="true" title="Resumo será homologado posteriormente"')+'><span class="create-step-index">'+(index?String(index+1).padStart(2,'0'):icon(glyph))+'</span><span class="create-step-text"><strong>'+step+'</strong><small>'+(index===0?(errors.length?'Em preenchimento':'Dados principais prontos'):index===1?'Próxima etapa':index===2?'Etapa disponível':'Próxima homologação')+'</small></span>'+(index===3?icon('lock-keyhole'):index===0?icon(errors.length?'circle-dot':'check'):icon('arrow-right'))+'</button>').join('')+'</nav></div>'+
      '<div class="create-layout"><div class="create-form-column"><form id="create-form" novalidate>'+
      '<section class="create-section create-classification" id="create-section-classification" tabindex="-1">'+sectionHeader('01','Classificação do relatório','Defina o tipo de atividade e como o custo será tratado.','','create-section-classification')+'<div class="create-classification-grid">'+generalField('Tipo de relatório','<select name="type">'+['Administrativo','Institucional','Operacional','Treinamento'].map(value=>'<option '+(value===d.type?'selected':'')+'>'+value+'</option>').join('')+'</select>','create-type-field')+'<div class="create-expense-field create-general-field create-refund-field"><span class="create-expense-control-shell"><span class="create-expense-label">Modalidade do reembolso</span><div class="create-segmented" role="radiogroup" aria-label="Modalidade do reembolso"><label><input type="radio" name="refund" value="Reembolsável" '+(d.refund==='Reembolsável'?'checked':'')+'><span>'+icon('wallet')+'<strong>Reembolsável</strong><small>Despesas para conferência</small></span></label><label><input type="radio" name="refund" value="Não reembolsável" '+(d.refund==='Não reembolsável'?'checked':'')+'><span>'+icon('building-2')+'<strong>Não reembolsável</strong><small>Custo interno da empresa</small></span></label></div></span></div></div>'+
      (d.refund==='Não reembolsável'?'<div class="create-conditional" data-conditional="company">'+generalField('Empresa do grupo responsável pelo custo','<select name="companyGroup"><option value="">Selecione uma empresa</option>'+groups().map(company=>'<option '+(company===d.companyGroup?'selected':'')+'>'+esc(company)+'</option>').join('')+'</select>','','A seleção de clientes e beneficiário não se aplica a esta modalidade.')+'</div>':'')+'</section>'+
      '<section class="create-section" id="create-section-participants" tabindex="-1">'+sectionHeader('02','Participantes e atendimento','Equipe envolvida, destinatário e motivo por cliente.','','create-section-participants')+
      '<div class="create-people-grid">'+generalField('Técnico responsável','<select name="responsible"><option value="">Selecione o responsável</option>'+techs().map(tech=>'<option '+(tech===d.responsible?'selected':'')+'>'+esc(tech)+'</option>').join('')+'</select>','', 'O responsável também integra a equipe do relatório.')+
      multiPicker('tech','Técnicos adicionais',techs().filter(tech=>tech!==d.responsible),d.team,'Sem técnicos adicionais')+
      (d.refund==='Reembolsável'?beneficiaryMarkup():'')+'</div>'+
      (d.refund==='Reembolsável'?'<div class="create-client-full">'+clientWorkspaceMarkup()+'</div>': '<div class="create-business-note">'+icon('info')+'<span>Clientes, beneficiário e motivo individualizado são usados no fluxo reembolsável. A empresa do grupo identifica o custo interno.</span></div>')+'</section>'+
      '<section class="create-section" id="create-section-trip" tabindex="-1">'+sectionHeader('03','Dados da viagem','Período atendido e informações de custo que pertencem ao relatório.','','create-section-trip')+'<div class="create-trip-grid">'+generalField('Início da viagem','<input type="date" name="start" max="'+today+'" value="'+esc(d.start)+'">')+'<span class="create-date-connector" aria-hidden="true">'+icon('arrow-right')+'<small id="create-trip-duration">'+(tripDuration(d.start,d.end)==null?'Duração':tripDuration(d.start,d.end)+' '+(tripDuration(d.start,d.end)===1?'dia':'dias'))+'</small></span>'+generalField('Fim da viagem','<input type="date" name="end" max="'+today+'" value="'+esc(d.end)+'">')+generalField('Adiantamento <small>opcional</small>','<span class="create-general-currency"><b>R$</b><input type="number" name="advance" min="0" step="0.01" value="'+esc(d.advance)+'" placeholder="0,00"></span>','create-advance','Valor informado pelo usuário; a composição financeira pertence às próximas etapas.')+'</div><div class="create-inline-error" id="create-date-error" role="alert" hidden></div></section>'+
      '<section class="create-section create-cities-section" id="create-section-cities" tabindex="-1">'+sectionHeader('04','Cidades atendidas e observações','Adicione os municípios percorridos e contexto geral da viagem.',String(d.cities.length).padStart(2,'0')+' '+(d.cities.length===1?'LOCALIDADE':'LOCALIDADES'),'create-section-cities')+'<div class="create-city-list">'+d.cities.map(cityMarkup).join('')+'</div><button type="button" class="create-add-city" data-create="city-add">'+icon('plus')+' Adicionar cidade atendida</button>'+generalField('Observações gerais <small>opcional</small>','<textarea name="observation" rows="3" maxlength="1000" placeholder="Contexto adicional da viagem">'+esc(d.observation)+'</textarea>','create-observation')+'</section>'+
    '<footer class="create-form-footer"><div class="create-footer-status" id="create-validation-summary" aria-live="polite">'+(errors.length?icon('circle-help')+'<span>'+errors.length+' '+(errors.length===1?'informação':'informações')+' pendente'+(errors.length===1?'':'s')+' · pode salvar o rascunho assim mesmo</span>':icon('circle-check')+'<span>Dados gerais preparados</span>')+'</div><div class="create-form-footer-actions"><button type="button" class="button create-save-button" data-create="save">'+icon('save')+' Salvar rascunho</button><button type="button" class="button create-next-button" data-create="stage-expenses">Próximo · Despesas '+icon('arrow-right')+'</button></div></footer></form><dialog class="create-import-dialog" aria-labelledby="create-import-title"><header><div><p class="create-kicker">IMPORTAÇÃO SIMULADA</p><h2 id="create-import-title">Usar relatório anterior</h2></div><button type="button" class="icon-button" data-create="import-close" aria-label="Fechar">'+icon('x')+'</button></header><p>Escolha registros fictícios e os campos gerais a aproveitar. Despesas, comprovantes e quilometragem não são importados nesta etapa.</p><label class="create-picker-search">'+icon('search')+'<input type="search" data-import-search placeholder="Buscar cliente, técnico ou número"></label><div class="create-import-list">'+records.slice(0,60).map(record=>'<label class="create-import-record"><input type="radio" name="import-record" value="'+record.id+'"><span><strong>RV-'+String(record.id).padStart(4,'0')+' · '+esc((record.clients||[record.client]).join(', '))+'</strong><small>'+esc(record.tech)+' · '+esc(record.date||'')+' · '+esc(record.status)+'</small></span><b>'+money(record.total/100)+'</label>').join('')+'</div><fieldset class="create-import-options"><legend>Campos gerais</legend><label><input type="checkbox" data-import-field="clients" checked> Clientes e motivos</label><label><input type="checkbox" data-import-field="team" checked> Responsável e equipe</label><label><input type="checkbox" data-import-field="trip" checked> Tipo, reembolso e período</label><label><input type="checkbox" data-import-field="cities" checked> Cidades atendidas</label></fieldset><footer><span>Somente dados simulados do Analytics Lab</span><button type="button" class="button create-save-button" data-create="import-apply">'+icon('download')+' Aplicar campos gerais</button></footer></dialog></div>'+
      '<aside class="create-aside">'+asideSummaryMarkup()+'</aside></div><div class="create-toast" id="create-toast" role="status" aria-live="polite" hidden></div>';
    qs('.create-workflow-head')?.classList.add('create-general-workflow');
    root.insertAdjacentHTML('beforeend',pickerDialogMarkup('tech','técnicos',techs().filter(tech=>tech!==d.responsible))+(d.refund==='Reembolsável'?pickerDialogMarkup('client','clientes',clients()):''));
    wireForm();resizeReasonFields();icons?.();syncSummaryNavigation();observeGeneralSections();
    if(motionOK())window.gsap.fromTo(root.querySelectorAll('.create-section,.create-aside-block'),{opacity:0,y:10},{opacity:1,y:0,duration:.32,stagger:.035,ease:'power2.out',clearProps:'opacity,transform'});
  }
  function wireForm(){
    const form=qs('#create-form');
    form.addEventListener('input',event=>{const target=event.target;if(target.name)updateField(target.name,target.value);if(target.dataset.reason!==undefined){data().reasons[target.dataset.reason]=target.value;resizeReasonField(target);updateReasonRow(target.dataset.reason);}if(target.dataset.cityField)updateCity(target);scheduleSave();refreshStatus();});
    form.addEventListener('change',event=>{const target=event.target;if(target.name)updateField(target.name,target.value);if(target.dataset.reason!==undefined)data().reasons[target.dataset.reason]=target.value;if(target.dataset.cityField)updateCity(target);scheduleSave();refreshStatus();});
    form.addEventListener('submit',event=>event.preventDefault());
    qs('[data-import-search]').addEventListener('input',event=>{const query=event.target.value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();qsa('.create-import-record').forEach(row=>row.hidden=!row.textContent.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().includes(query))});
    qs('.create-import-dialog').addEventListener('click',event=>{if(event.target===qs('.create-import-dialog'))closeImport()});
    qsa('.create-selection-dialog').forEach(dialog=>{
      dialog.addEventListener('click',event=>{if(event.target===dialog)closePicker(dialog.dataset.pickerDialog)});
      dialog.addEventListener('cancel',event=>{event.preventDefault();closePicker(dialog.dataset.pickerDialog)});
      dialog.addEventListener('input',event=>{const search=event.target.closest('[data-picker-search]');if(!search)return;const query=normalize(search.value);qsa('[data-picker-row]',dialog).forEach(row=>{row.hidden=!normalize(row.textContent).includes(query)})});
      dialog.addEventListener('change',event=>{const input=event.target.closest('[data-create-option]');if(!input||!pickerDraft)return;input.checked?pickerDraft.add(input.value):pickerDraft.delete(input.value);input.closest('tr')?.classList.toggle('is-selected',input.checked);updatePickerCount(input.dataset.createOption)});
    });
  }
  function normalize(value){return String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR')}
  function updatePickerCount(kind){const count=pickerDraft?.size||0,element=qs('[data-picker-count="'+kind+'"]');if(element)element.textContent=count+' '+(count===1?'selecionado':'selecionados')}
  function openPicker(kind,trigger){const key=kind==='tech'?'team':'clients',dialog=qs('[data-picker-dialog="'+kind+'"]');pickerDraft=new Set(data()[key]);pickerReturn=trigger;qsa('[data-create-option="'+kind+'"]').forEach(input=>{input.checked=pickerDraft.has(input.value);input.closest('tr')?.classList.toggle('is-selected',input.checked)});const search=qs('[data-picker-search="'+kind+'"]',dialog);search.value='';qsa('[data-picker-row]',dialog).forEach(row=>row.hidden=false);updatePickerCount(kind);dialog.showModal();search.focus()}
  function closePicker(kind,{restoreFocus=true}={}){const dialog=qs('[data-picker-dialog="'+kind+'"]');if(dialog?.open)dialog.close();pickerDraft=null;if(restoreFocus)pickerReturn?.focus();pickerReturn=null}
  function syncPickerOptions(kind,values){const dialog=qs('[data-picker-dialog="'+kind+'"]');if(!dialog)return;const chosen=new Set(data()[kind==='tech'?'team':'clients']),tbody=qs('tbody',dialog);tbody.innerHTML=pickerRows(kind,values);qsa('[data-create-option="'+kind+'"]',dialog).forEach(input=>{input.checked=chosen.has(input.value);input.closest('tr')?.classList.toggle('is-selected',input.checked)});}
  function resizeReasonField(field){field.style.height='auto';field.style.height=Math.min(field.scrollHeight,200)+'px';field.style.overflowY=field.scrollHeight>200?'auto':'hidden'}
  function resizeReasonFields(scope=root){qsa('[data-reason]',scope).forEach(resizeReasonField)}
  function updateReasonRow(client){
    const row=qsa('[data-reason-card]').find(item=>item.dataset.client===client);if(!row)return;
    const filled=!!(data().reasons[client]||'').trim();row.classList.toggle('is-complete',filled);row.classList.toggle('is-pending',!filled);
    const status=qs('.create-client-row-state',row);if(status)status.textContent=filled?'Justificativa preenchida':'Justificativa pendente';
  }
  function refreshReasonSummary(){const summary=qs('[data-reasons-summary]');if(!summary)return;const total=data().clients.length,filled=data().clients.filter(client=>(data().reasons[client]||'').trim()).length;summary.textContent=filled+' de '+total+' '+(total===1?'justificativa':'justificativas');}
  function clientEmptyMarkup(){return '<div class="create-client-empty">Selecione os clientes atendidos para informar uma justificativa por cliente.</div>'}
  function reconcileClientRows(){
    const list=qs('.create-client-rows'),selected=data().clients,selectedSet=new Set(selected);if(!list)return;
    let empty=qs('.create-client-empty',list);if(selected.length&&empty)empty.remove();else if(!selected.length&&!empty)list.insertAdjacentHTML('beforeend',clientEmptyMarkup());
    for(const row of qsa('[data-reason-card]',list)){
      const client=row.dataset.client;
      if(selectedSet.has(client)){
        if(row.dataset.removing){window.gsap?.killTweensOf(row);row.removeAttribute('data-removing');['height','opacity','transform','padding-top','padding-bottom','margin-top','margin-bottom','border-width'].forEach(prop=>row.style.removeProperty(prop));}
        continue;
      }
      if(row.dataset.removing)continue;
      row.dataset.removing='true';
      if(!motionOK()){row.remove();continue;}
      window.gsap.to(row,{height:0,opacity:0,y:-5,paddingTop:0,paddingBottom:0,marginTop:0,marginBottom:0,borderWidth:0,duration:.24,ease:'power2.in',overwrite:true,onComplete:()=>{if(!selectedSet.has(client))row.remove();else{row.removeAttribute('data-removing');['height','opacity','transform','padding-top','padding-bottom','margin-top','margin-bottom','border-width'].forEach(prop=>row.style.removeProperty(prop));}}});
    }
    for(const client of selected){
      if(qsa('[data-reason-card]',list).some(row=>row.dataset.client===client))continue;
      const template=document.createElement('template');template.innerHTML=clientRowMarkup(client);const row=template.content.firstElementChild;list.append(row);resizeReasonFields(row);
      if(motionOK())window.gsap.fromTo(row,{height:0,opacity:0,y:-6},{height:'auto',opacity:1,y:0,duration:.3,ease:'power2.out',overwrite:true,clearProps:'height,opacity,transform'});
    }
    refreshReasonSummary();
  }
  function refreshTeamSelection(){
    const selected=data().team,field=qs('[data-picker-field="tech"]');
    field.outerHTML=multiPicker('tech','Técnicos adicionais',techs().filter(tech=>tech!==data().responsible),selected,'Sem técnicos adicionais');
    syncPickerOptions('tech',techs().filter(tech=>tech!==data().responsible));
    const beneficiary=qs('.create-beneficiary-field');if(beneficiary)beneficiary.innerHTML=beneficiaryMarkup();
    refreshStatus();icons?.();
  }
  function refreshClientSelection(){
    const selected=data().clients;
    syncPickerOptions('client',clients());
    reconcileClientRows();
    refreshStatus();icons?.();
  }
  function applyPicker(kind){
    if(!pickerDraft)return;
    const key=kind==='tech'?'team':'clients',previous=new Set(data()[key]),selected=[...pickerDraft];
    data()[key]=selected;
    if(kind==='client')previous.forEach(value=>{if(!pickerDraft.has(value))delete data().reasons[value]});
    else{const team=chosenTechs();data().beneficiary=team.length===1?team[0]:'';}
    closePicker(kind,{restoreFocus:false});
    if(kind==='client')refreshClientSelection();else refreshTeamSelection();
    scheduleSave();qs('[data-create="picker-open"][data-kind="'+kind+'"]')?.focus();
  }
  function updateField(name,value){
    const d=data();if(name==='refund'){d.refund=value;if(value!=='Reembolsável'){d.beneficiary='';d.clients=[];d.reasons={}}else d.companyGroup='';if(d.refund==='Reembolsável'&&chosenTechs().length===1)d.beneficiary=chosenTechs()[0];render();return}
    d[name]=value;
    if(name==='responsible'){d.team=d.team.filter(tech=>tech!==value);const team=chosenTechs();d.beneficiary=team.length===1?team[0]:'';render();return}
    if(name==='type'||name==='companyGroup')return;
  }
  function updateCity(target){
    const index=Number(target.dataset.index),field=target.dataset.cityField,city=data().cities[index];
    if(field==='city'){
      city.internationalId='';
      if(remote&&/^international:\d+$/.test(target.value)){
        city.internationalId=target.value.split(':')[1];city.city=target.tomselect?.options[target.value]?.text||target.selectedOptions[0]?.textContent||'';
        city.state='';city.locality='internacional';city.municipalityRef='';
      }else{
        const query=normalize(target.value).trim(),place=municipalities().find(item=>typeof item!=='string'&&normalize(municipalityLabel(item))===query);
        if(place){city.city=place.city;city.state=place.uf;city.locality=place.locality||'interior';city.municipalityRef=placeReference(place.city,place.uf);if(target.value!==municipalityLabel(place))target.value=municipalityLabel(place)}
        else{city.city=target.value;city.state='';city.locality='';city.municipalityRef='';}
      }
    }else city[field]=target.value;
    updateCityHeader(index);updateCityCount();
  }
  function scheduleSave(){
    clearTimeout(saveTimer);
    if(remote){
      showAutosaveStatus('Alterações não salvas');
      const snapshot=serializeDraft(),id=editId,session=requestId,source=revision;
      flushAutosave=()=>{
        flushAutosave=null;
        pendingAuto=Promise.resolve(pendingAuto).then(async()=>{
          if(session!==requestId)return;
          try{
            const result=await remote.autosave(id,{draft:snapshot,revision:autosaveRevision,source});
            if(session===requestId){autosaveRevision=result.revision;if(!flushAutosave)showAutosaveStatus('Preenchimento recuperável no servidor');}
          }catch(error){if(session===requestId&&!flushAutosave)showAutosaveStatus(error.message);}
        });
      };
      saveTimer=setTimeout(()=>flushAutosave?.(),700);
      return;
    }
    const status=qs('#create-save-state');status.classList.add('is-saving');status.querySelector('span').textContent='Salvando rascunho local…';saveTimer=setTimeout(()=>{saveDraft();status.classList.remove('is-saving');status.querySelector('span').textContent='Rascunho local · salvo neste navegador';if(qs('#create-toast')?.hidden)showToast('Rascunho salvo neste navegador.');},280);
  }
  function refreshStatus(){const d=data(),errors=issues(),p=progress(),completion=p.required.filter(key=>p.done[key]).length,ratio=Math.round(completion/p.required.length*100);qs('.create-progress-head strong').textContent=completion+' de '+p.required.length+' itens';qs('.create-progress-rail span').style.width=ratio+'%';qs('.create-progress-foot span').textContent=ratio+'% preparado';qs('#create-validation-summary').innerHTML=errors.length?icon('circle-help')+'<span>'+errors.length+' '+(errors.length===1?'informação':'informações')+' pendente'+(errors.length===1?'':'s')+' · pode salvar o rascunho assim mesmo</span>':icon('circle-check')+'<span>Dados gerais preparados</span>';qs('#create-date-error').hidden=!(d.start&&d.end&&(d.end<d.start||d.start>today||d.end>today));qs('#create-date-error').textContent=d.end<d.start?'A data final deve ser igual ou posterior à inicial.':'Datas futuras não são permitidas.';const duration=tripDuration(d.start,d.end),durationNode=qs('#create-trip-duration');if(durationNode)durationNode.textContent=duration==null?'Duração':duration+' '+(duration===1?'dia':'dias');const stepStatus=qs('.create-step[aria-current="step"] .create-step-text small');if(stepStatus)stepStatus.textContent=errors.length?'Em preenchimento':'Dados principais prontos';refreshAsideSummary();refreshReasonSummary();icons?.();}
  function showToast(message){const toast=qs('#create-toast');toast.textContent=message;toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.hidden=true,2200)}
  function openImport(trigger){dialogReturn=trigger;const dialog=qs('.create-import-dialog');dialog.showModal();dialog.querySelector('input[type=radio]')?.focus();}
  function closeImport(){const dialog=qs('.create-import-dialog');if(dialog.open)dialog.close();dialogReturn?.focus();}
  function applyImport(){
    const selected=qs('input[name="import-record"]:checked');if(!selected){showToast('Selecione um relatório fictício para importar.');return;}
    const record=(getRecords()||[]).find(item=>String(item.id)===selected.value);if(!record)return;
    const fields=new Set(qsa('[data-import-field]:checked').map(input=>input.dataset.importField)),d=data();
    if(fields.has('clients')){d.clients=[...(record.clients||[record.client]).filter(Boolean)];d.reasons=Object.fromEntries(d.clients.map(client=>[client,record.purpose||'']));}
    if(fields.has('team')){d.responsible=record.tech||'';d.team=(record.team||[]).filter(tech=>tech&&tech!==d.responsible);d.beneficiary=d.refund==='Reembolsável'&&chosenTechs().length===1?chosenTechs()[0]:'';}
    if(fields.has('trip')){d.type=record.type||d.type;d.refund=record.refund||d.refund;d.start=record.date||'';d.end=record.end||record.date||'';}
    if(fields.has('cities'))d.cities=(record.cities||[]).slice(0,8).map(value=>{const [city,state='']=value.split(' · '),place=findMunicipality(city,state);return {city:place?.city||city,state:place?.uf||(/^[A-Z]{2}$/.test(state)?state:''),locality:place?.locality||'',address:'',observation:'',municipalityRef:place?placeReference(place.city,place.uf):''}});
    if(d.refund!=='Reembolsável'){d.clients=[];d.reasons={};d.beneficiary='';}else d.companyGroup='';
    if(!d.cities.length)d.cities=[emptyDraft().cities[0]];
    draft=d;saveDraft();closeImport();render();showToast('Campos gerais fictícios importados.');
  }
  function activate(event){
    const expenseButton=event.target.closest('[data-expense]');if(expenseButton)return expenseActivate(expenseButton);
    const kmButton=event.target.closest('[data-km]');if(kmButton){event.preventDefault();return kmActivate(kmButton)}
    const summaryIssue=event.target.closest('[data-summary-go]');if(summaryIssue){const stage=summaryIssue.dataset.summaryGo,id=summaryIssue.dataset.summaryId,field=summaryIssue.dataset.summaryField;flushDraft();if(stage==='general'){activeStep='general';render();qs('#create-validation-summary')?.scrollIntoView({behavior:motionOK()?'smooth':'instant',block:'center'});return}if(stage==='expenses'){activeStep='expenses';renderExpenseStage();if(id)focusExpenseField(id,field);root.scrollIntoView({block:'start',behavior:motionOK()?'smooth':'instant'});return}activeStep='km';if(id){const segment=kmSegment(id);if(segment){segment.collapsed=false;data().selectedKmSegment=id}}renderKmStage(false);if(field==='internal')qs('[data-km-internal="observation"]')?.focus();else if(id){const row=qs('[data-km-row="'+CSS.escape(id)+'"]'),target=field==='clients'?qs('[data-km="picker-open"][data-kind="client"]',row):qs('[data-km-field="'+CSS.escape(field)+'"]',row);focusField(target)}root.scrollIntoView({block:'start',behavior:motionOK()?'smooth':'instant'});return}
    const button=event.target.closest('[data-create]');if(!button)return;
    const action=button.dataset.create;
    if(action==='section-go'){const section=qs('#'+CSS.escape(button.dataset.section));if(!section)return;section.scrollIntoView({behavior:motionOK()?'smooth':'instant',block:'start'});section.focus({preventScroll:true});return}
    if(action==='back'){flushDraft();root.hidden=true;onBack?.();return}
    if(action==='stage-expenses'){flushDraft();activeStep='expenses';render();root.scrollIntoView({block:'start',behavior:motionOK()?'smooth':'instant'});return}
    if(action==='stage-km'){flushDraft();activeStep='km';renderKmStage();root.scrollIntoView({block:'start',behavior:motionOK()?'smooth':'instant'});return}
    if(action==='stage-summary'){flushDraft();activeStep='summary';renderSummary();root.scrollIntoView({block:'start',behavior:motionOK()?'smooth':'instant'});return}
    if(action==='stage-general'){activeStep='general';render();root.scrollIntoView({block:'start',behavior:motionOK()?'smooth':'instant'});return}
    if(remote&&(action==='send'||action==='save')){
      if(saving)return;
      const send=action==='send';
      return during(button,send?'Enviando relatório':'Salvando rascunho',()=>saveToServer(send?'enviar':'rascunho'),'inline');
    }
    if(action==='save'){clearTimeout(saveTimer);saveDraft();showToast('Rascunho salvo neste navegador.');if(activeStep==='general')refreshStatus();return}
    if(action==='import')return openImport(button);
    if(action==='picker-open')return openPicker(button.dataset.kind,button);
    if(action==='picker-close'||action==='picker-cancel')return closePicker(button.dataset.kind);
    if(action==='picker-apply')return applyPicker(button.dataset.kind);
    if(action==='import-close')return closeImport();
    if(action==='import-apply')return applyImport();
    if(action==='city-add'){const cities=data().cities;cities.push({city:'',state:'',locality:'',address:'',observation:'',municipalityRef:''});const index=cities.length-1;qs('.create-city-list')?.insertAdjacentHTML('beforeend',cityMarkup(cities[index],index));const last=qs('.create-city:last-child');icons?.();updateCityCount();scheduleSave();refreshStatus();last?.scrollIntoView({behavior:motionOK()?'smooth':'instant',block:'nearest'});last?.querySelector('[data-city-field="city"]')?.focus();revealListRow(last);return}
    if(action==='city-toggle'){const city=button.closest('.create-city'),body=qs('.create-city-body',city),opening=body.hidden;city.classList.toggle('is-open',opening);button.setAttribute('aria-expanded',String(opening));body.hidden=!opening;if(motionOK())window.gsap.fromTo(body,{height:opening?0:body.scrollHeight,opacity:opening?0:1},{height:opening?'auto':0,opacity:opening?1:0,duration:.24,ease:'power2.out',onComplete:()=>{if(!opening)body.hidden=true;body.style.removeProperty('height');body.style.removeProperty('opacity')}});return}
    if(action==='city-remove'){event.stopPropagation();const index=Number(button.dataset.index),row=button.closest('.create-city');if(index===0||!row)return;collapseListRow(row,()=>{data().cities.splice(index,1);scheduleSave();render()});return}
    if(action.startsWith('remove-')){const kind=action.slice(7),key=kind==='tech'?'team':'clients';if(kind==='client'){const row=button.closest('[data-reason-card]'),next=row?.nextElementSibling?.querySelector('[data-reason]')||row?.previousElementSibling?.querySelector('[data-reason]');data().clients=data().clients.filter(value=>value!==button.dataset.value);delete data().reasons[button.dataset.value];refreshClientSelection();scheduleSave();(next?.isConnected?next:qs('[data-create="picker-open"][data-kind="client"]'))?.focus();return}data()[key]=data()[key].filter(value=>value!==button.dataset.value);const team=chosenTechs();data().beneficiary=team.length===1?team[0]:'';scheduleSave();render();return}
  }
  function init(){if(initialized)return;initialized=true;setMunicipalitySearchCatalog(municipalities(),remote?.localities);root.addEventListener('click',activate);root.addEventListener('keydown',event=>{
    const mapRoute=event.target.closest('[data-km="map-select-segment"]');if(mapRoute&&(event.key==='Enter'||event.key===' ')){event.preventDefault();mapRoute.click();return}
    if(event.key==='Escape'){if(qs('.create-import-dialog')?.open)closeImport();closeExpenseAddMenu()}
    if(!event.ctrlKey||event.altKey||event.key!=='Enter')return;
    if(activeStep==='km'){event.preventDefault();event.stopPropagation();const segment=kmSegment(data().selectedKmSegment)||data().kmSegments.at(-1);if(segment&&kmErrors(segment).length){showToast('Complete os campos obrigatórios do trecho antes de adicionar outro.');const first=kmErrors(segment)[0];qs('[data-km="focus-error"][data-km-id="'+CSS.escape(segment.id)+'"][data-field="'+CSS.escape(first.field)+'"]')?.click();return}addKmSegment();return}
    if(activeStep!=='expenses')return;
    const row=event.target.closest('[data-expense-row]');if(!row)return;
    event.preventDefault();event.stopPropagation();
    if(qs('[data-expense-selection]')?.open||qs('[data-expense-preview]')?.open)return;
    const expense=expenseById(row.dataset.expenseRow);if(!expense)return;
    if(expenseErrors(expense).length){showToast('Complete os campos obrigatórios desta despesa antes de adicionar outra.');return}
    addExpense(false);
  },true);document.addEventListener('click',event=>{if(!event.target.closest('.create-expense-split'))closeExpenseAddMenu()});render();installReportLiquidEffects(root);}
  return {
    async show(id=null){
      const version=++openVersion;
      if(remote){
        try{
          await pendingAuto;
          if(version!==openVersion)return;
          const [loadedCatalog,loaded,recovered]=await Promise.all([
            remote.catalog(id),id?remote.load(id):null,remote.autosave(id),
          ]);
          if(version!==openVersion)return;
          editId=id;original=null;revision='';catalog=loadedCatalog;
          catalog.municipalities=catalog.municipalities.map(item=>({code:item.id,city:item.nome,uf:item.uf,locality:item.tipo_localidade_padrao,label:item.nome+' - '+item.uf}));
          setMunicipalitySearchCatalog(municipalities(),remote.localities);
          if(id){
            original=loaded.data;revision=loaded.revision;
            draft=hydrateDraft(original);draft.cities.forEach((city,index)=>{city.dbId=original.report.cidades[index]?.id;});
            draft.kmSegments.forEach(segment=>{segment.originConfirmed=Boolean(segment.origin);segment.destinationConfirmed=Boolean(segment.destination);});
          }else draft=emptyDraft();
          autosaveRevision=recovered.revision;
          autosaveMessage=recovered.draft?.draft?'Preenchimento recuperável no servidor':'Rascunho não salvo';
          if(recovered.draft?.draft){
            const payload=recovered.draft.draft;
            const filesByExpense=new Map(original?.report.despesas.map(item=>[item.id,item.files])||[]);
            for(const item of payload.report.despesas)item.files=filesByExpense.get(item.id)||[];
            draft=hydrateDraft(payload);
            draft.cities.forEach((city,index)=>{city.dbId=payload.report.cidades[index]?.id;});
          }
          requestId=crypto.randomUUID();
        }catch(error){
          if(version!==openVersion)return;
          root.hidden=false;root.replaceChildren();
          const back=document.createElement('button');back.type='button';back.className='button';back.textContent='Voltar aos relatórios';back.onclick=()=>onBack?.();
          const message=document.createElement('p');message.setAttribute('role','alert');message.textContent=error.message;
          root.append(message,back);return;
        }
      }
      init();activeStep='general';root.hidden=false;render();history.replaceState(null,'',id?'#reports/edit/'+id:'#reports/create');
      root.scrollIntoView({block:'start',behavior:motionOK()?'smooth':'instant'});
    },
    hide(){openVersion++;if(initialized){flushDraft();root.hidden=true;}},
    reset(){draft=emptyDraft();saveDraft();render();},
  };
}
