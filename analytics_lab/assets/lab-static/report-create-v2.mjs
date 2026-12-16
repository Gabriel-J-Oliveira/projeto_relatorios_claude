import {installReportLiquidEffects} from './report-liquid-controls.mjs?v=3';

const COMPANY_GROUPS=['BLAZIUS E LORENZETTI','CONTROLSUL','FISCALMAX','CASA CHICO DE PNEUS'];
const fresh=()=>({type:'Operacional',refund:'Reembolsável',responsible:'',team:[],clients:[],beneficiary:'',companyGroup:'',start:'',end:'',advance:'',cities:[{city:'',state:'',locality:'Urbana',address:'',observation:''}],reasons:{},observation:''});

export function createLivingReport({root,storage,getRecords,getPlaces,esc,icon,icons,motion,onBack}){
  const now=new Date(),KEY='report-creation-v2-draft-v1',today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  let draft=storage.get(KEY,null),saveTimer,toastTimer,initialized=false,returnFocus=null;
  const data=()=>draft||=(fresh()),qs=(s,scope=root)=>scope.querySelector(s),qsa=(s,scope=root)=>[...scope.querySelectorAll(s)];
  const records=()=>getRecords()||[],team=()=>[data().responsible,...data().team].filter(Boolean);
  const people=()=>[...new Set(records().flatMap(report=>[report.tech,...(report.team||[])].filter(Boolean)))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const clients=()=>[...new Set(records().flatMap(report=>report.clients||[report.client]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const places=()=>getPlaces?.()||[];
  const money=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(value)||0);
  const dateLabel=value=>value?new Intl.DateTimeFormat('pt-BR',{dateStyle:'long',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z')):'data em aberto';
  const motionOK=()=>motion?.()&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&window.gsap;
  function validation(){
    const d=data(),errors=[];
    if(!d.responsible)errors.push('Escolha o técnico responsável.');
    if(d.refund==='Reembolsável'&&!d.clients.length)errors.push('Adicione ao menos um cliente atendido.');
    if(d.refund==='Reembolsável'&&team().length>1&&!team().includes(d.beneficiary))errors.push('Escolha o beneficiário entre os técnicos da equipe.');
    if(d.refund==='Não reembolsável'&&!d.companyGroup)errors.push('Escolha a empresa do grupo que assume o custo.');
    if(!d.start||!d.end)errors.push('Complete o intervalo da viagem.');
    if(d.start&&d.end&&d.end<d.start)errors.push('A data de retorno não pode preceder a data de início.');
    if(d.start>today||d.end>today)errors.push('O período não pode avançar para uma data futura.');
    if(!d.cities.some(city=>city.city.trim()))errors.push('Registre ao menos uma cidade atendida.');
    if(d.refund==='Reembolsável'&&d.clients.some(client=>!(d.reasons[client]||'').trim()))errors.push('Escreva o motivo para cada cliente.');
    return errors;
  }
  function status(){
    const d=data(),checks=d.refund==='Reembolsável'
      ?[!!d.clients.length,!!d.responsible,!!d.start&&!!d.end&&d.end>=d.start&&d.start<=today&&d.end<=today,d.cities.some(city=>city.city.trim()),d.clients.length>0&&d.clients.every(client=>(d.reasons[client]||'').trim())]
      :[!!d.companyGroup,!!d.responsible,!!d.start&&!!d.end&&d.end>=d.start&&d.start<=today&&d.end<=today,d.cities.some(city=>city.city.trim())];
    return {checks,done:checks.filter(Boolean).length,total:checks.length,errors:validation()};
  }
  function inlinePicker(kind,label,options,selected,empty){
    const selectedHtml=selected.length?selected.map(value=>'<span class="living-chip">'+esc(value)+'<button type="button" data-v2="remove" data-kind="'+kind+'" data-value="'+esc(value)+'" aria-label="Remover '+esc(value)+'">'+icon('x')+'</button></span>').join(''):'<span class="living-empty">'+empty+'</span>';
    const checkboxes=options.map(value=>'<label class="living-option"><input type="checkbox" data-v2-option="'+kind+'" value="'+esc(value)+'" '+(selected.includes(value)?'checked':'')+'><span>'+esc(value)+'</span></label>').join('');
    return '<span class="living-inline-picker"><span class="living-picker-label">'+label+'</span><span class="living-picker-content">'+selectedHtml+'<details class="living-picker"><summary aria-label="'+label+'">'+icon('plus')+' adicionar</summary><span class="living-picker-pop"><label class="living-search">'+icon('search')+'<input type="search" placeholder="Filtrar lista" aria-label="Filtrar '+label+'"></label><span class="living-options">'+(checkboxes||'<span class="living-empty">Sem opções.</span>')+'</span></span></details></span></span>';
  }
  function cityStrip(city,index){
    const cityName=city.city||'Novo destino';
    return '<article class="living-strip" data-city-index="'+index+'"><header><span class="living-strip-no">'+String(index+1).padStart(2,'0')+'</span><span class="living-strip-route">'+icon(index?'milestone':'map-pin')+'<strong>'+esc(cityName)+'</strong><small>'+(city.state?esc(city.state):'UF')+' · '+esc(city.locality||'Urbana')+'</small></span><span class="living-strip-route-line" aria-hidden="true"></span>'+(index?'<button type="button" data-v2="remove-city" data-index="'+index+'" class="living-strip-remove" aria-label="Remover destino '+(index+1)+'">'+icon('x')+'</button>':'<span class="living-strip-origin">ORIGEM</span>')+'</header><div class="living-strip-fields"><label><span>Município</span><input data-place="city" data-index="'+index+'" list="living-place-list" value="'+esc(city.city)+'" placeholder="Buscar cidade"></label><label class="living-uf"><span>UF</span><input data-place="state" data-index="'+index+'" maxlength="2" value="'+esc(city.state)+'" placeholder="PR"></label><label><span>Tipo</span><select data-place="locality" data-index="'+index+'">'+['Urbana','Rural','Rodovia','Outra'].map(value=>'<option '+(value===city.locality?'selected':'')+'>'+value+'</option>').join('')+'</select></label><label class="living-strip-address"><span>Endereço ou referência <i>opcional</i></span><input data-place="address" data-index="'+index+'" value="'+esc(city.address)+'" placeholder="Unidade, bairro, rodovia ou marco"></label></div><label class="living-strip-note"><span>'+icon('message-square-text')+' Nota deste destino</span><input data-place="observation" data-index="'+index+'" value="'+esc(city.observation)+'" placeholder="Acesso, orientação ou contexto local"></label></article>';
  }
  function render(){
    const d=data(),s=status(),placeOptions=places().map(place=>typeof place==='string'?'<option value="'+esc(place)+'"></option>':'<option value="'+esc(place.city)+'" label="'+esc(place.city+(place.uf?' · '+place.uf:''))+'"></option>').join('');
    const narrativeClients=d.refund==='Reembolsável'
      ?inlinePicker('client','Clientes atendidos',clients(),d.clients,'adicione os clientes')
      :'<span class="living-muted-inline">o custo será interno</span>';
    const narrativeTech=inlinePicker('tech','Técnicos adicionais',people().filter(person=>person!==d.responsible),d.team,'sem equipe adicional');
    const benefit=d.refund==='Reembolsável'
      ?'<div class="living-pay-pass"><div class="living-pass-notch"></div><div class="living-pass-header"><span>DESTINO DO REEMBOLSO</span><span>'+icon('scan-line')+' RV / 01</span></div><strong class="living-pass-name">'+esc(d.beneficiary||'Beneficiário a designar')+'</strong><label class="living-pass-select"><span>'+(team().length===1?'Atribuição automática':'Defina entre os participantes')+'</span><select name="beneficiary" '+(!team().length?'disabled':'')+'><option value="">'+(team().length?'Escolher beneficiário':'Selecione a equipe')+'</option>'+team().map(person=>'<option '+(person===d.beneficiary?'selected':'')+'>'+esc(person)+'</option>').join('')+'</select></label><div class="living-pass-foot"><span>CONTROLSUL · RV</span><span>'+icon('wallet-cards')+' PESSOAL</span></div></div>'
      :'<div class="living-cost-ticket"><span>'+icon('building-2')+' CUSTO DA EMPRESA</span><label><span>Empresa do grupo</span><select name="companyGroup"><option value="">Selecione</option>'+COMPANY_GROUPS.map(company=>'<option '+(company===d.companyGroup?'selected':'')+'>'+esc(company)+'</option>').join('')+'</select></label><small>O reembolso pessoal e os clientes não se aplicam a esta modalidade.</small></div>';
    const reasons=d.refund==='Reembolsável'&&d.clients.length?'<section class="living-reason-sheet" aria-label="Motivos por cliente"><div class="living-margin-label">ANOTAÇÕES DE CAMPO</div>'+d.clients.map((client,index)=>'<label class="living-reason"><span class="living-note-pin" aria-hidden="true">'+String(index+1).padStart(2,'0')+'</span><span class="living-reason-title"><strong>'+esc(client)+'</strong><small>FINALIDADE DO ATENDIMENTO</small></span><textarea data-reason="'+esc(client)+'" rows="2" maxlength="500" placeholder="Escreva o motivo desta visita…">'+esc(d.reasons[client]||'')+'</textarea></label>').join('')+'</section>':'';
    const narrative='Eu, <label class="living-blank living-person"><span class="visually-hidden">Técnico responsável</span><select name="responsible"><option value="">escolher responsável</option>'+people().map(person=>'<option '+(person===d.responsible?'selected':'')+'>'+esc(person)+'</option>').join('')+'</select></label>'+(d.responsible?'':'<span class="living-prompt">responsável</span>')+', junto de '+narrativeTech+', '+(d.refund==='Reembolsável'?'atenderei ':'realizarei uma atividade para ')+narrativeClients+'.';
    root.innerHTML='<div class="living-shell"><header class="living-toolbar"><button type="button" class="living-back" data-v2="back">'+icon('arrow-left')+' Relatórios</button><div class="living-save" role="status" id="living-save">'+icon('cloud-check')+'<span>Rascunho V2 salvo neste navegador</span></div><button type="button" class="living-import" data-v2="import">'+icon('ticket-check')+' Trazer de um relatório anterior</button></header><article class="living-paper" aria-labelledby="living-title"><header class="living-paper-top"><div><span class="living-edition">CADERNO DE VIAGEM <i>·</i> N. 01</span><span class="living-paper-status"><b></b> DOCUMENTO EM COMPOSIÇÃO</span></div><span class="living-paper-code">RV — 0000<br><small>RASCUNHO LOCAL</small></span></header><section class="living-paper-title"><span class="living-overline">RELATÓRIO TÉCNICO · DADOS GERAIS</span><h1 id="living-title">Uma viagem,<br><em>em suas próprias palavras.</em></h1><p>Preencha o documento no contexto. O rascunho fica neste navegador e pode permanecer incompleto.</p></section><div class="living-document-body"><p class="living-narrative">'+narrative+'</p><p class="living-narrative living-narrative-second">O relatório é <span class="living-blank living-type"><span class="visually-hidden">Tipo de relatório</span><select name="type">'+['Administrativo','Institucional','Operacional','Treinamento'].map(value=>'<option '+(value===d.type?'selected':'')+'>'+value+'</option>').join('')+'</select></span> e segue como <span class="living-refund-switch" role="group" aria-label="Modalidade de reembolso"><button type="button" data-v2="refund" data-value="Reembolsável" aria-pressed="'+(d.refund==='Reembolsável')+'">'+icon('user-round')+' Pessoal</button><button type="button" data-v2="refund" data-value="Não reembolsável" aria-pressed="'+(d.refund==='Não reembolsável')+'">'+icon('building-2')+' Interno</button></span>.'+(d.refund==='Reembolsável'?' O valor será encaminhado a quem a equipe indicar.':' O custo será atribuído a uma empresa do grupo.')+'</p><div class="living-journey"><div class="living-journey-label"><span>'+icon('calendar-range')+' PERÍODO DA VIAGEM</span><span>'+((d.start&&d.end)?'INTERVALO REGISTRADO':'INTERVALO EM ABERTO')+'</span></div><div class="living-date-line"><label><span>SAÍDA</span><input type="date" name="start" max="'+today+'" value="'+esc(d.start)+'"></label><span class="living-date-rail" aria-hidden="true"><i></i></span><label><span>RETORNO</span><input type="date" name="end" max="'+today+'" value="'+esc(d.end)+'"></label></div><div class="living-date-caption"><span>'+dateLabel(d.start)+'</span><span>'+dateLabel(d.end)+'</span></div><div class="living-date-error" role="alert" id="living-date-error" '+(!(d.start&&d.end&&(d.end<d.start||d.start>today||d.end>today))?'hidden':'')+'>'+(d.end<d.start?'Retorno anterior à saída.':'Datas futuras não são permitidas.')+'</div></div><div class="living-cost-line"><span class="living-margin-label">REGISTRO FINANCEIRO</span><p>Foi informado um adiantamento de <label class="living-money"><span>R$</span><input type="number" name="advance" min="0" step="0.01" placeholder="0,00" value="'+esc(d.advance)+'"><span class="visually-hidden">Valor do adiantamento</span></label>.'+(d.refund==='Reembolsável'?'':' '+icon('arrow-right')+' '+(d.companyGroup?esc(d.companyGroup):'<span class="living-prompt">empresa do grupo</span>'))+'</p></div><div class="living-locations"><header><div><span class="living-margin-label">ITINERÁRIO · '+String(d.cities.length).padStart(2,'0')+'</span><h2>Onde o trabalho aconteceu</h2></div><span class="living-route-index">ROTA / RV-01</span></header><div class="living-route-list">'+d.cities.map(cityStrip).join('')+'</div><button type="button" class="living-add-stop" data-v2="add-city">'+icon('plus')+' Anotar outro destino</button><datalist id="living-place-list">'+placeOptions+'</datalist></div><div class="living-sticky-note"><span class="living-note-top">'+icon('sparkles')+' NOTA DE BORDO <span>OPCIONAL</span></span><label><span class="visually-hidden">Observações gerais</span><textarea name="observation" rows="2" maxlength="1000" placeholder="Um detalhe que ajuda a entender esta viagem…">'+esc(d.observation)+'</textarea></label><i class="living-note-corner" aria-hidden="true"></i></div>'+reasons+'<footer class="living-paper-end"><span>'+icon('fingerprint')+' Campos estruturados · narrativa gerada dos dados do rascunho</span><span>FIM DOS DADOS GERAIS</span></footer></div></article><aside class="living-side"><div class="living-status-stamp"><span>LEITURA DO DOCUMENTO</span><strong>'+s.done+'<i>/'+s.total+'</i></strong><small>marcas preenchidas</small><div class="living-progress"><i style="width:'+Math.round(s.done/s.total*100)+'%"></i></div></div>'+benefit+'<div class="living-validation" aria-live="polite"><span class="living-margin-label">ANTES DE ENVIAR</span><strong>'+(s.errors.length?s.errors.length+' pontos em aberto':'Dados gerais prontos')+'</strong><ul>'+s.errors.slice(0,4).map(error=>'<li>'+esc(error)+'</li>').join('')+(s.errors.length>4?'<li>e mais '+(s.errors.length-4)+'</li>':'')+'</ul><small>O envio e as próximas etapas ainda não fazem parte desta experiência.</small></div><div class="living-annotation"><span>'+icon('quote')+' PRINCÍPIO</span><p>Um documento para compor, não um cadastro para percorrer.</p></div></aside><div class="living-bottom"><span>'+icon('shield-check')+' RASCUNHO PROTEGIDO NESTE NAVEGADOR</span><button type="button" data-v2="save">'+icon('save')+' Guardar este documento</button></div><dialog class="living-import-dialog" aria-labelledby="living-import-title"><header><span class="living-edition">ARQUIVO DE VIAGENS</span><button type="button" data-v2="import-close" aria-label="Fechar importação">'+icon('x')+'</button></header><h2 id="living-import-title">Retomar um caminho conhecido.</h2><p>Selecione um relatório fictício e escolha quais informações gerais trazer. Despesas, quilômetros e anexos não entram nesta etapa.</p><label class="living-search">'+icon('search')+'<input type="search" data-v2-search placeholder="Cliente, técnico ou relatório"></label><div class="living-import-list">'+records().slice(0,50).map(record=>'<label class="living-import-item"><input type="radio" name="living-import-record" value="'+record.id+'"><span><strong>RV-'+String(record.id).padStart(4,'0')+' · '+esc((record.clients||[record.client]).join(', '))+'</strong><small>'+esc(record.tech)+' · '+esc(record.date)+' · '+esc(record.status)+'</small></span><b>'+money(record.total/100)+'</b></label>').join('')+'</div><div class="living-import-fields"><label><input type="checkbox" data-import-v2="clients" checked> Clientes e motivos</label><label><input type="checkbox" data-import-v2="team" checked> Responsável e equipe</label><label><input type="checkbox" data-import-v2="trip" checked> Tipo e período</label><label><input type="checkbox" data-import-v2="cities" checked> Destinos</label></div><footer><span>Fonte fictícia · armazenamento independente da V1</span><button type="button" data-v2="import-apply">'+icon('arrow-down-to-line')+' Compor com estes dados</button></footer></dialog><div class="living-toast" id="living-toast" role="status" aria-live="polite" hidden></div></div>';
    bind();icons?.();
    if(motionOK())window.gsap.fromTo(root.querySelectorAll('.living-paper-title,.living-document-body,.living-side>*'),{opacity:0,y:9},{opacity:1,y:0,duration:.28,stagger:.025,ease:'power2.out',clearProps:'opacity,transform'});
  }
  function bind(){
    root.addEventListener('input',edit);root.addEventListener('change',edit);
    root.addEventListener('input',event=>{const search=event.target.closest('.living-picker-pop .living-search input');if(!search)return;const needle=normalize(search.value);qsa('.living-option',search.closest('.living-picker-pop')).forEach(option=>option.hidden=!normalize(option.textContent).includes(needle))});
    qs('[data-v2-search]').addEventListener('input',event=>{const needle=normalize(event.target.value);qsa('.living-import-item').forEach(item=>item.hidden=!normalize(item.textContent).includes(needle))});
    qs('.living-import-dialog').addEventListener('click',event=>{if(event.target===qs('.living-import-dialog'))closeImport()});
  }
  const normalize=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR');
  function edit(event){
    const el=event.target,d=data();
    if(el.dataset.v2Option){const kind=el.dataset.v2Option,key=kind==='tech'?'team':'clients',items=new Set(d[key]);el.checked?items.add(el.value):items.delete(el.value);d[key]=[...items];if(kind==='client'&&!items.has(el.value))delete d.reasons[el.value];if(kind==='tech'){const current=team();d.beneficiary=current.length===1?current[0]:'';}rebuildPicker(kind,el);return;}
    if(el.dataset.reason!==undefined){d.reasons[el.dataset.reason]=el.value;refresh();queueSave();return;}
    if(el.dataset.place){const index=Number(el.dataset.index),field=el.dataset.place;d.cities[index][field]=el.value;if(field==='city'){d.cities[index].state='';const matched=places().find(place=>(typeof place==='string'?place:place.city).toLocaleLowerCase('pt-BR')===el.value.toLocaleLowerCase('pt-BR'));if(matched&&typeof matched!=='string')d.cities[index].state=matched.uf||'';const strip=el.closest('.living-strip');strip.querySelector('.living-strip-route strong').textContent=el.value||'Novo destino';strip.querySelector('.living-strip-route small').textContent=(d.cities[index].state||'UF')+' · '+d.cities[index].locality;}queueSave();refresh();return;}
    if(!el.name)return;
    if(el.name==='refund'){d.refund=el.dataset.value;if(d.refund!=='Reembolsável'){d.clients=[];d.reasons={};d.beneficiary='';}else{d.companyGroup='';if(team().length===1)d.beneficiary=team()[0];}render();queueSave();return;}
    d[el.name]=el.value;
    if(el.name==='responsible'){d.team=d.team.filter(person=>person!==el.value);d.beneficiary=team().length===1?team()[0]:'';render();queueSave();return;}
    if(el.name==='beneficiary'&&!team().includes(el.value))d.beneficiary='';
    if(el.name==='companyGroup'){render();queueSave();return;}
    refresh();queueSave();
  }
  function rebuildPicker(kind,old){
    const value=old.value,search=old.closest('.living-picker-pop')?.querySelector('input[type=search]')?.value||'',scroll=old.closest('.living-options')?.scrollTop||0;
    render();const option=qs('[data-v2-option="'+kind+'"][value="'+CSS.escape(value)+'"]');if(option){const details=option.closest('details');details.open=true;const searchInput=details.querySelector('input[type=search]');searchInput.value=search;option.focus();details.querySelector('.living-options').scrollTop=scroll;}queueSave();
  }
  function refresh(){
    const d=data(),s=status();qs('.living-status-stamp strong').innerHTML=s.done+'<i>/'+s.total+'</i>';qs('.living-progress i').style.width=Math.round(s.done/s.total*100)+'%';
    qs('.living-validation strong').textContent=s.errors.length?s.errors.length+' pontos em aberto':'Dados gerais prontos';
    qs('.living-validation ul').innerHTML=s.errors.slice(0,4).map(error=>'<li>'+esc(error)+'</li>').join('')+(s.errors.length>4?'<li>e mais '+(s.errors.length-4)+'</li>':'');
    qs('.living-date-error').hidden=!(d.start&&d.end&&(d.end<d.start||d.start>today||d.end>today));
    qs('.living-date-error').textContent=d.end<d.start?'Retorno anterior à saída.':'Datas futuras não são permitidas.';
    const beneficiaryName=qs('.living-pass-name');if(beneficiaryName)beneficiaryName.textContent=d.beneficiary||'Beneficiário a designar';
    const routeLabels=qsa('.living-date-caption span');routeLabels[0].textContent=dateLabel(d.start);routeLabels[1].textContent=dateLabel(d.end);
    const badge=qs('.living-save span');if(badge&&!qs('.living-save').classList.contains('is-saving'))badge.textContent='Rascunho V2 salvo neste navegador';
    icons?.();
  }
  function queueSave(){clearTimeout(saveTimer);const state=qs('.living-save');state.classList.add('is-saving');state.querySelector('span').textContent='Registrando no caderno…';saveTimer=setTimeout(()=>{storage.set(KEY,data());state.classList.remove('is-saving');state.querySelector('span').textContent='Rascunho V2 salvo neste navegador';toast('Atualizado no rascunho local.');},300);}
  function toast(message){const el=qs('#living-toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,2100)}
  function openImport(trigger){returnFocus=trigger;const dialog=qs('.living-import-dialog');dialog.showModal();dialog.querySelector('input[type=radio]')?.focus();}
  function closeImport(){const dialog=qs('.living-import-dialog');if(dialog.open)dialog.close();returnFocus?.focus();}
  function importSelected(){
    const selected=qs('input[name="living-import-record"]:checked');if(!selected){toast('Escolha um relatório da lista fictícia.');return;}
    const record=records().find(item=>String(item.id)===selected.value);if(!record)return;
    const fields=new Set(qsa('[data-import-v2]:checked').map(input=>input.dataset.importV2)),d=data();
    if(fields.has('clients')){d.clients=[...(record.clients||[record.client]).filter(Boolean)];d.reasons=Object.fromEntries(d.clients.map(client=>[client,record.purpose||'']));}
    if(fields.has('team')){d.responsible=record.tech||'';d.team=(record.team||[]).filter(person=>person&&person!==d.responsible);d.beneficiary=team().length===1?team()[0]:'';}
    if(fields.has('trip')){d.type=record.type||d.type;d.refund=record.refund||d.refund;d.start=record.date||'';d.end=record.end||record.date||'';}
    if(fields.has('cities'))d.cities=(record.cities||[]).slice(0,8).map(value=>{const [city,state='']=value.split(' · ');return {city,state:/^[A-Z]{2}$/.test(state)?state:'',locality:'Urbana',address:'',observation:''}});
    if(d.refund!=='Reembolsável'){d.clients=[];d.reasons={};d.beneficiary='';}else d.companyGroup='';
    if(!d.cities.length)d.cities=[fresh().cities[0]];
    storage.set(KEY,d);draft=d;closeImport();render();toast('Dados gerais anteriores adicionados ao documento.');
  }
  function activate(event){
    const control=event.target.closest('[data-v2]');if(!control)return;
    const action=control.dataset.v2;
    if(action==='back'){clearTimeout(saveTimer);storage.set(KEY,data());root.hidden=true;onBack?.();return;}
    if(action==='save'){clearTimeout(saveTimer);storage.set(KEY,data());toast('Documento guardado neste navegador.');return;}
    if(action==='refund')return edit({target:{name:'refund',dataset:{value:control.dataset.value}}});
    if(action==='add-city'){data().cities.push({city:'',state:'',locality:'Urbana',address:'',observation:''});queueSave();render();qs('.living-strip:last-child input[data-place=city]')?.focus();return;}
    if(action==='remove-city'){const index=Number(control.dataset.index);if(index>0)data().cities.splice(index,1);queueSave();render();return;}
    if(action==='remove'){const kind=control.dataset.kind,key=kind==='tech'?'team':'clients';data()[key]=data()[key].filter(value=>value!==control.dataset.value);if(kind==='client')delete data().reasons[control.dataset.value];if(kind==='tech'){const current=team();data().beneficiary=current.length===1?current[0]:'';}queueSave();render();return;}
    if(action==='import')return openImport(control);
    if(action==='import-close')return closeImport();
    if(action==='import-apply')return importSelected();
  }
  function init(){if(initialized)return;initialized=true;root.addEventListener('click',activate);root.addEventListener('keydown',event=>{if(event.key==='Escape'&&qs('.living-import-dialog')?.open)closeImport()});render();installReportLiquidEffects(root);}
  return {
    show(){init();root.hidden=false;render();history.replaceState(null,'','#reports/create-v2');root.scrollIntoView({block:'start',behavior:motionOK()?'smooth':'instant'});},
    hide(){clearTimeout(saveTimer);if(initialized){storage.set(KEY,data());root.hidden=true;}},
  };
}
