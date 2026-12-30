import {during} from './liquid-pulse.mjs';
import {installReportLiquidEffects} from './report-liquid-controls.mjs?v=4';

const kinds=['Alimentação','Hospedagem','Estacionamento','Uber','Quilometragem','Clientes e parceiros'];
const symbols=['utensils','bed-double','square-parking','car-front','gauge','handshake'];
let people=['Lia Prado','Alex Matos','Dani do Vale','Iara Cruz'];
let companies=['Atlas Consultoria','Norte Gestão','Brisa Serviços'];
const simple=kinds.slice(0,4);
const casualFlows={food:{index:0,label:'Alimentação',slug:'food',modality:'alimentacao'},hotel:{index:1,label:'Hospedagem',slug:'hotel',modality:'hotel'},parking:{index:2,label:'Estacionamento',slug:'parking',modality:'estacionamento'},uber:{index:3,label:'Uber',slug:'uber',modality:'uber'},km:{index:4,label:'Quilometragem',slug:'km',modality:'quilometragem'}};
const flowNames={...Object.fromEntries(Object.values(casualFlows).map(item=>['casual-'+item.slug,item.label])),'partners':'Relatório de despesas — clientes e parceiros'};
const modes=['Linhas','Bancada','Extrato'];
const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const number=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:2});
const cents=v=>Math.round(Number(v)*100);
const defaults=[['Bistrô Estação','Almoço em campo','48.90'],['Hotel Aurora','Treinamento','315.00'],['Garagem Central','Visita técnica','24.00'],['Terminal → escritório','Reunião externa','38.45'],['Base → Unidade Norte','Instalação','']];
function sample(k,blank=false){
  const kind=k===5?0:k;
  const line=(category,index)=>{
    const [place,why,amount]=index&&k!==5&&k!==4?[
      ['Café da Praça','Reunião de equipe','26.50'],['Pousada Norte','Retorno da equipe','229.00'],
      ['Pátio Sul','Atendimento externo','18.00'],['Escritório → terminal','Retorno','32.10']
    ][category]:defaults[category];
    return {category:simple[category]||'Quilometragem',place,origin:category===4?'Base Controlsul':'',destination:category===4?'Unidade Norte':'',why,amount,date:'2026-11-18',checkin:category===1?'2026-11-18':'',checkout:category===1?'2026-11-19':'',
      initial:String(32000+index*42),final:String(32042+index*42),driver:people[0],payer:index&&k===5?'Empresa':'Colaborador',
      docType:index?'Recibo':'Nota Fiscal',docNumber:String(820+index),files:[],...(category===4&&index?{place:'Unidade Norte → Base'}:{})};
  };
  const lines=blank?[]:k===0?[line(0,0),line(1,1),line(2,0),line(3,1)]:[line(kind,0),line(k===5?2:kind,1)];
  return {owner:blank?'':people[0],company:blank?'':'Atlas Consultoria',team:[],client:blank?'':'Aurora Alimentos',city:blank?'':'Cascavel · PR',
    start:blank?'':'2026-11-18',end:blank?'':'2026-11-19',purpose:blank?'':'Implantação e treinamento',advance:blank?'':'30.00',
    car:blank?'':'Hatch · prata',plate:blank?'':'LAB1A23',rate:k===4?'1.3500':'',
    lines,selected:0};
}
const studioDrafts={};
const serverDraftIds={};
const serverReferences={};
let attachmentLimits={perFileBytes:10*1024**2,totalBytes:1024**3};
const corporateApiRoot=(window.LAB_BOOTSTRAP?.urlPrefix||'')+'/relatorios/corporativas/api/';
function csrfToken(){const name=(window.LAB_BOOTSTRAP?.csrfCookieName||'csrftoken')+'=';return document.cookie.split(';').map(part=>part.trim()).find(part=>part.startsWith(name))?.slice(name.length)||''}
export async function corporateApi(path='',options={}){
  const headers=new Headers(options.headers||{});
  if(options.body&&!headers.has('Content-Type')&&!(options.body instanceof FormData))headers.set('Content-Type','application/json');
  if(!['GET','HEAD'].includes((options.method||'GET').toUpperCase()))headers.set('X-CSRFToken',csrfToken());
  const response=await fetch(corporateApiRoot+path,{credentials:'same-origin',...options,headers});
  const contentType=response.headers.get('content-type')||'';
  if(!contentType.includes('application/json')){
    const error=new Error('Backend indisponível nesta origem.');
    error.status=response.redirected?401:response.status;
    throw error;
  }
  const data=await response.json();
  if(!response.ok||data.ok===false){
    const error=new Error(data.error||'Não foi possível salvar no servidor.');
    error.status=response.status;
    throw error;
  }
  return data;
}
function apiOrigin(flow){return flow.startsWith('partners')?'clientes_parceiros':'despesas_avulsas'}
function apiModality(flow){return flow==='partners'?'clientes_parceiros':Object.values(casualFlows).find(item=>'casual-'+item.slug===flow)?.modality||'alimentacao'}
async function loadCorporateDraft(flow){
  if(flow.endsWith('-demo'))return {available:false,data:null};
  delete serverDraftIds[flow];
  delete serverReferences[flow];
  try{
    const origin=apiOrigin(flow);
    const catalog=await corporateApi(`catalogo/?origem=${encodeURIComponent(origin)}`);
    if(Array.isArray(catalog.technicians))people=catalog.technicians.map(person=>person.nome);
    if(catalog.companies?.length)companies=catalog.companies.map(company=>company.label);
    const modality=apiModality(flow);
    const target=new URLSearchParams(location.hash.split('?')[1]).get('request');
    const saved=target?{items:target==='new'?[]:[await corporateApi(Number(target)+'/')]}:await corporateApi(`?origem=${encodeURIComponent(origin)}&modalidade=${encodeURIComponent(modality)}`);
    const latest=saved.items.find(item=>item.editable&&item.modality===modality);
    if(target&&target!=='new'&&!latest)return {available:true,denied:true};
    if(!latest)return {available:true,data:null,kmRate:catalog.kmReimbursementRate,attachmentLimits:catalog.attachmentLimits};
    serverDraftIds[flow]=latest.id;
    serverReferences[flow]=latest.identifier;
    return {available:true,data:latest.data,kmRate:catalog.kmReimbursementRate,attachmentLimits:catalog.attachmentLimits};
  }catch(error){
    if([401,403].includes(error.status))return {available:true,denied:true,data:null};
    return {available:false,data:null};
  }
}
function jsonDraft(d){
  return JSON.parse(JSON.stringify(d,(key,value)=>{
    if(key==='files')return (value||[]).filter(file=>file?.server).map(file=>({
      id:file.id,name:file.name,type:file.type,size:file.size,url:file.url,server:true
    }));
    if(typeof File!=='undefined'&&value instanceof File)return undefined;
    return value;
  }));
}
function draftLines(d,flow){
  return d.lines||[];
}
async function persistCorporateDraft(flow,d,submit=false){
  const origin=apiOrigin(flow),lines=draftLines(d,flow),id=serverDraftIds[flow];
  for(const line of lines)line.id ||=crypto.randomUUID();
  const data=jsonDraft(d);
  const saved=id
    ?await corporateApi(`${id}/`,{method:'PUT',body:JSON.stringify({data})})
    :await corporateApi('',{method:'POST',body:JSON.stringify({origem:origin,modalidade:apiModality(flow),data})});
  serverDraftIds[flow]=saved.id;
  serverReferences[flow]=saved.identifier;
  for(const line of lines){
    for(let index=0;index<(line.files||[]).length;index++){
      const file=line.files[index];
      if(file?.server||!(typeof File!=='undefined'&&file instanceof File))continue;
      const form=new FormData();form.append('key',line.id);form.append('file',file,file.name);
      const uploaded=await corporateApi(`${saved.id}/anexos/`,{method:'POST',body:form});
      line.files[index]=uploaded.attachment;
    }
  }
  if(submit)return corporateApi(`${saved.id}/enviar/`,{method:'POST'});
  return saved;
}
// File objects and fields share one transaction, including removal of a completed draft.
function localReport(key,record,complete=false){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('analytics-lab-corporate',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('reports');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction('reports',record?'readwrite':'readonly');
      const store=tx.objectStore('reports');
      const result=record?store.put(record,complete?key+':final:'+crypto.randomUUID():key):store.get(key);
      if(complete)store.delete(key);
      tx.oncomplete=()=>resolve(result.result);
      tx.onabort=()=>reject(tx.error);
      db.close();
    };
  });
}
async function splitLegacyCasualDraft(){
  const marker='casual:split-v1';
  if(await localReport(marker))return;
  const legacy=await localReport('casual');
  if(legacy?.categories&&typeof legacy.categories==='object'){
    const aliases={
      'alimentação':'food','alimentacao':'food','food':'food',
      'hospedagem':'hotel','hotel':'hotel',
      'estacionamento':'parking','parking':'parking',
      'uber':'uber','quilometragem':'km','km':'km',
    };
    for(const [category,items] of Object.entries(legacy.categories)){
      const slug=aliases[String(category).trim().toLocaleLowerCase('pt-BR')];
      if(!slug||!Array.isArray(items))continue;
      const flow=`casual-${slug}`;
      if(await localReport(flow))continue;
      const modality=casualFlows[slug];
      const lines=items.map(line=>({...line,category:line.category||modality.label}));
      await localReport(flow,{...legacy,lines,selected:0});
    }
  }
  // Keep the legacy record intact; the marker makes this migration idempotent.
  await localReport(marker,{completedAt:new Date().toISOString()});
}
let studioMode=0;
function distance(x){
  return x.initial!==''&&x.final!==''&&+x.initial>=0&&+x.final>=+x.initial?cents(x.final)-cents(x.initial):null;
}
function validNumber(v,decimals=2){
  return /^\d+(?:\.\d+)?$/.test(v)&&Number(v)<100000000&&(v.split('.')[1]?.length||0)<=decimals;
}
export async function formStudio({root,esc,btn,field,icon,icons,mount,modal,openDestination,flow='casual'}){
  const drafts=studioDrafts;
  const demo=flow.endsWith('-demo');
  const activeFlow=(flow==='casual'?'casual-food':flow.replace(/-demo$/,'')),partnersFlow=activeFlow.startsWith('partners');
  const categoryIndex=Object.values(casualFlows).find(item=>'casual-'+item.slug===activeFlow)?.index??0;
  const fresh=()=>sample(partnersFlow?5:categoryIndex,!demo);
  mount('<p role="status">Abrindo relatório…</p>');
  const marker=root.firstElementChild;
  const apiState=await loadCorporateDraft(demo?activeFlow+'-demo':activeFlow);
  if(apiState.denied){
    if(marker.isConnected)mount(`<div class="fs"><header class="fs-tools"><h1>${esc(flowNames[partnersFlow?'partners':activeFlow])}</h1>${btn('back','Voltar aos relatórios','arrow-left')}</header><p role="alert">Seu usuário não tem permissão para criar este tipo de relatório.</p></div>`,op=>op==='back'&&openDestination('reports'));
    return;
  }
  const backendEnabled=apiState.available;
  if(window.LAB_BOOTSTRAP?.integrated&&!backendEnabled){
    if(marker.isConnected)mount(`<div class="fs"><header class="fs-tools"><h1>${esc(flowNames[partnersFlow?'partners':activeFlow])}</h1>${btn('back','Voltar','arrow-left')}</header><p role="alert">Não foi possível confirmar a conexão com o servidor. Nenhum rascunho local ou dado demonstrativo foi aberto.</p></div>`,op=>op==='back'&&openDestination('reports'));
    return;
  }
  if(apiState.attachmentLimits)attachmentLimits=apiState.attachmentLimits;
  if(!marker.isConnected)return;
  if(backendEnabled||!drafts[activeFlow]){
    try{
      const integrated=Boolean(window.LAB_BOOTSTRAP?.integrated);
      if(!integrated)await splitLegacyCasualDraft();
      const localSaved=integrated?null:await localReport(activeFlow);
      if(!marker.isConnected)return;
      drafts[activeFlow]=apiState.data||(window.LAB_BOOTSTRAP?.integrated?null:localSaved)||fresh();
    }catch{
      if(marker.isConnected)marker.textContent='Não foi possível abrir o armazenamento local. Verifique as permissões do navegador.';
      return;
    }
  }
  if(!partnersFlow&&drafts[activeFlow].categories){
    drafts[activeFlow].lines=drafts[activeFlow].categories[kinds[categoryIndex]]||[];
    delete drafts[activeFlow].categories;
    delete drafts[activeFlow].selectedByCategory;
  }
  if(backendEnabled&&apiState.kmRate&&activeFlow==='casual-km')drafts[activeFlow].rate=apiState.kmRate;
  for(const line of draftLines(drafts[activeFlow],activeFlow))line.id ||=crypto.randomUUID();
  let k=partnersFlow?5:categoryIndex,mode=studioMode,checking=false,pendingFiles=0;
  const draw=()=>{
    const d=drafts[activeFlow],casual=!partnersFlow,km=casual&&k===4,partners=partnersFlow;
    const allLines=d.lines;
    const categories=partners?[...simple,'Passagem','Táxi','Locação','Combustível','Pedágio','Outros']:simple;
    const f=(obj,key,title,type='text',attrs='')=>field(key,title,obj[key],type,type==='date'?'aria-label="'+title+'"':attrs);
    const currency=(obj,key,title)=>f(obj,key,title,'number','step=".01" min="0" max="99999999.99" inputmode="decimal"');
    const isKm=x=>x.category==='Quilometragem';
    const status=(x)=>!x.date||!(isKm(x)?x.origin?.trim()&&x.destination?.trim():x.place?.trim())||!x.why.trim()||
      (isKm(x)?(!validNumber(x.initial)||!validNumber(x.final)||!(distance(x)>0)):(!validNumber(x.amount)||+x.amount<=0))||
      (!isKm(x)&&x.category==='Hotel'&&(!x.checkin||!x.checkout||x.checkout<=x.checkin));
    const lineAmount=x=>isKm(x)?(distance(x)===null?'—':number(distance(x)/100)+' km'):validNumber(x.amount)?money(cents(x.amount)):'—';
    function context(){
      return `<section class="fs-context"><div class="fs-grid">
        ${f(d,'owner','Colaborador · beneficiário',['',...people])}
        ${f(d,'company','Empresa do grupo',['',...companies])}
        ${km?f(d,'car','Veículo')+f(d,'plate','Placa')+`<div class="fs-policy" role="status"><small>REEMBOLSO DE QUILOMETRAGEM</small><strong>${d.rate?numberRate(d.rate)+' / km'+(backendEnabled?' · tarifa atual':' · fator demonstrativo'):'Aguardando tarifa configurada'}</strong><span>${backendEnabled?'Tarifa consultada do serviço vigente de reembolso ao técnico; não representa cobrança contratual ao cliente.':'Fator ilustrativo local, sem envio ao financeiro.'}</span></div>`:''}
        ${partners?f(d,'client','Cliente ou parceiro')+f(d,'city','Cidade')+f(d,'start','Início','date')+f(d,'end','Fim','date')+
          f(d,'purpose','Motivo do atendimento')+currency(d,'advance','Adiantamento · R$'):''}
        </div>${partners?`<div class="fs-team">Participantes · ${esc(d.owner||'Beneficiário pendente')} ${people.filter(p=>p!==d.owner).map(p=>`<label><input type="checkbox" name="team" value="${p}" ${d.team.includes(p)?'checked':''}> ${p}</label>`).join('')}</div>`:''}</section>`;
    }
    function files(x,i){
      if(km)return '';
      return `<div class="fs-files"><label>${icon('upload-cloud')} Adicionar comprovante<input type="file" aria-label="Anexar comprovante" accept=".pdf,.jpg,.jpeg,.png" multiple name="receipt"></label>
      ${x.files.map((file,j)=>`<span>${btn('preview:'+i+':'+j,esc(file.name),'eye')}<button type="button" data-do="detach:${i}:${j}" aria-label="Remover comprovante">${icon('x')}</button></span>`).join('')}</div>`;
    }
    const attachments=allLines.flatMap(line=>line.files);
    const attachmentBytes=attachments.reduce((sum,file)=>sum+file.size,0);
    const formatBytes=size=>size>=1024**2?(size/1024**2).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MB':size>=1024?(size/1024).toLocaleString('pt-BR',{maximumFractionDigits:1})+' KB':size+' B';
    function choices(x,i,key,title,options){
      return `<fieldset class="fs-choice"><legend>${title}</legend><div>${options.map(([value,label,glyph])=>
        `<label><input type="radio" name="${key}-${i}" data-choice="${key}" value="${value}" ${x[key]===value?'checked':''}><span>${icon(glyph)}${label}</span></label>`).join('')}</div></fieldset>`;
    }
    function editor(x,i){
      const lineKm=isKm(x),hotel=x.category==='Hotel'||x.category==='Hospedagem',parking=x.category==='Estacionamento',ride=x.category==='Uber';
      const slot=(name,content)=>`<div class="fs-strip ${name}">${content}</div>`;
      const title=partners?'Despesa':x.category;
      return `<article data-line="${i}" class="fs-entry"><header class="fs-index">
        <strong>${String(i+1).padStart(2,'0')}</strong>${icon(symbols[k])}<b>${title}</b>
        <span data-meter>${lineAmount(x)}</span><button type="button" aria-label="Excluir lançamento ${i+1}" data-do="remove:${i}">${icon('trash-2')}</button></header>
        <div class="fs-fields">
        ${slot('fs-main',f(x,'date','Data','date')+(partners?f(x,'category','Categoria',categories):'')+
          (lineKm?f(x,'origin','Origem')+f(x,'destination','Destino'):f(x,'place',ride?'Percurso / local':hotel?'Hotel / local':parking?'Estacionamento':partners?'Local':'Estabelecimento')+currency(x,'amount','Valor · R$')))}
        ${lineKm?slot('fs-readings',currency(x,'initial','Odômetro inicial')+icon('arrow-right')+currency(x,'final','Odômetro final')+'<output data-derived></output>'):''}
        ${hotel?slot('fs-readings',f(x,'checkin','Entrada','date')+icon('arrow-right')+f(x,'checkout','Saída','date')+'<output data-derived></output>'):''}
        ${slot('fs-description',f(x,'why',partners?'Descrição da despesa':'Descrição'))}
        ${!partners&&ride?slot('fs-times',f(x,'driver','Condutor · opcional')):''}
      ${lineKm?'':`<div class="fs-payment">
          ${partners?choices(x,i,'payer','Pago por',[['Colaborador','Colaborador','user-round'],['Empresa','Empresa','building-2']]):''}
          ${choices(x,i,'docType','Documento',[['','Sem tipo','minus'],['Nota Fiscal','Nota fiscal','file-text'],['Recibo','Recibo','receipt'],['Outro','Outro','files']])}
          ${f(x,'docNumber','Número do documento')}</div>`}
        ${files(x,i)}<small role="status" data-error></small></div></article>`;
    }
    const selectedIndex=()=>d.selected||0;
    const setSelected=i=>{d.selected=i};
    const row=(x,i)=>btn('select:'+i,`<span><b>${esc(isKm(x)?[x.origin,x.destination].filter(Boolean).join(' → ')||'Novo trecho':x.place||'Novo lançamento')}</b><small>${esc(x.category)} · ${x.date?x.date.split('-').reverse().join('/'):'Sem data'}${partners?' · '+x.payer:''} · ${x.files.length} anexo(s)</small></span><strong>${lineAmount(x)}</strong>`,'',`fs-row ${mode===1&&selectedIndex()===i?'chosen':''}`);
    const add=btn('add',km?'Adicionar trecho':'Adicionar lançamento','plus','primary');
    function body(){
      if(!d.lines.length)return `<div class="fs-empty">${icon(symbols[k])}<h2>Nenhum lançamento de ${esc(partners?'clientes e parceiros':kinds[k])}</h2>${add}</div>`;
      const rows=d.lines.map(row).join('');
      if(mode===1)return `<div class="fs-bank"><aside>${rows}${add}</aside><div>${editor(d.lines[selectedIndex()],selectedIndex())}<div class="fs-tools">${btn('previous','Anterior','arrow-left')}${btn('next','Próximo','arrow-right')}</div></div></div>`;
      if(mode===2)return `<div class="fs-statement">${rows}${add}</div>`;
      return d.lines.map(editor).join('')+add;
    }
    function totals(){
      let own=0,paid=0,km100=0;
      const pendingLines=allLines.filter(status),hasKm=allLines.some(isKm);
      for(const x of allLines){
        if(isKm(x)){if(validNumber(x.initial)&&validNumber(x.final))km100+=distance(x)||0}
        else if(validNumber(x.amount)){if(partners&&x.payer==='Empresa')paid+=cents(x.amount);else own+=cents(x.amount)}
      }
      const tariff=validNumber(d.rate,4)&&+d.rate>0&&+d.rate<100;
      const kmReimbursement=hasKm&&tariff?Number((BigInt(km100)*BigInt(Math.round(+d.rate*10000))+5000n)/10000n):0;
      const advanced=partners&&validNumber(d.advance)?cents(d.advance):0;
      const net=partners?own-advanced:own+kmReimbursement;
      const issues=[!d.owner&&'beneficiário',!d.company&&'empresa',hasKm&&(!tariff||!d.plate.trim()||!d.car.trim())&&'veículo e política de quilometragem',
        partners&&(!d.client.trim()||!d.city.trim()||!d.purpose.trim())&&'cliente, cidade e motivo',
        partners&&(!d.start||!d.end||d.end<d.start)&&'período inválido',partners&&d.advance!==''&&!validNumber(d.advance)&&'adiantamento',
        !allLines.length&&'lançamentos',pendingLines.length&&(`${pendingLines.length} lançamento(s) incompleto(s)`)].filter(Boolean);
      const incomplete=issues.length>0;
      const pair=(label,v)=>`<div><dt>${label}</dt><dd>${v}</dd></div>`;
      const subtotals=casual&&allLines.length?pair(kinds[k],km?(tariff?money(kmReimbursement):'—'):money(allLines.reduce((sum,x)=>sum+(validNumber(x.amount)?cents(x.amount):0),0))):'';
      root.querySelector('.fs-total').innerHTML=`<small>${backendEnabled?'RESUMO DA SOLICITAÇÃO':'ACERTO SIMULADO'}</small><h2>${esc(d.owner||'Sem beneficiário')}</h2>
      <dl>${pair('Lançamentos',allLines.length)}${subtotals}
      ${hasKm?pair('Percorrido',number(km100/100)+' km')+pair('Política empresarial',tariff?numberRate(d.rate)+' / km':'Pendente'):''}
      ${partners?pair('Pago pelo colaborador',money(own))+pair('Pago pela empresa',money(paid))+pair('Custo total estimado',money(own+paid)):''}
      ${partners?pair('Adiantamento',money(advanced)):''}
      ${pair('Comprovantes',allLines.reduce((n,x)=>n+x.files.length,0))}</dl>
      <div class="fs-net"><small>${partners?(net<0?'Devolução estimada à empresa':net>0?'Repasse estimado ao beneficiário':'Sem saldo estimado'):'Reembolso estimado ao colaborador'}${incomplete?' · prévia parcial':''}</small><strong>${hasKm&&!tariff?'—':money(incomplete?net:Math.abs(net))}</strong></div>
      <p role="status">${incomplete?(checking?'Revise: '+issues.join(' · '):'Preenchimento incompleto'):checking?(backendEnabled?'Dados prontos para conferência.':'Conferido localmente. Nenhum envio realizado.'):(backendEnabled?'Valores sujeitos à conferência financeira.':'Valores ilustrativos · sem envio')}</p>
      ${btn('review','Conferir dados','list-checks','primary')}${btn('draft','Salvar rascunho','save')}<small role="status" data-save></small>`;
      root.querySelectorAll('[data-line]').forEach(el=>{
        const x=d.lines[+el.dataset.line];if(!x)return;el.querySelector('[data-meter]').textContent=lineAmount(x);
        const derived=el.querySelector('[data-derived]');
        if(derived){
          const nights=(Date.parse(x.checkout)-Date.parse(x.checkin))/86400000;
          derived.textContent=isKm(x)?lineAmount(x):nights>=0?nights+(nights===1?' noite':' noites'):'Verifique as datas';
        }
        el.querySelector('[data-error]').textContent=status(x)&&(checking||isKm(x)&&x.final&&x.initial&&+x.final<=+x.initial)?'Informe '+(isKm(x)?'data, origem, destino, descrição e odômetro final superior ao inicial.':'data, local, descrição e valor positivo.'+(x.category==='Hotel'?' Confira entrada e saída.':'')):'';
      });
      root.querySelectorAll('.fs-row').forEach((node,i)=>{
        const x=d.lines[i];if(!x)return;
        node.querySelector('b').textContent=isKm(x)?[x.origin,x.destination].filter(Boolean).join(' → ')||'Novo trecho':x.place||'Novo lançamento';
        node.querySelector('strong').textContent=lineAmount(x);
      });
      return issues;
    }
    function numberRate(v){return 'R$ '+Number(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:4})}
    function focusLine(i){
      const node=root.querySelector('[data-line="'+i+'"]');
      node?.querySelector('input')?.focus({preventScroll:true});
      node?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
    }
    function openLine(){
      modal('Lançamento '+(selectedIndex()+1),editor(d.lines[selectedIndex()],selectedIndex()));
      root.querySelector('dialog').addEventListener('close',()=>{if(root.querySelector('.fs'))draw()},{once:true});
      totals();
    }
    function refresh(i){
      setSelected(i);draw();
      if(mode===2)root.querySelector('[data-do="select:'+i+'"]').click();
      else focusLine(i);
    }
    async function action(op,a,b){
      if(op==='back')return openDestination('reports');
      if(op==='draft'||op==='finish'){
        const finish=op==='finish',dialog=root.querySelector('dialog'),page=root.querySelector('.fs');
        const notice=dialog.open?dialog.querySelector('output'):root.querySelector('[data-save]');
        if(pendingFiles){notice.textContent='Aguarde a verificação dos comprovantes.';return}
        if(finish&&totals().length){dialog.close();return action('check')}
        page.inert=true;
        dialog.inert=true;
        let serverResult=null;
        try{
          if(backendEnabled)serverResult=await during((dialog.open?dialog:page).querySelector('[data-do="'+op+'"]'),finish?'Enviando solicitação':'Salvando rascunho',()=>persistCorporateDraft(activeFlow,d,finish),'inline');
          else await localReport(activeFlow,d,finish);
        }catch(error){
          notice.textContent=error.message||'Não foi possível salvar. Confira o espaço disponível e tente novamente.';
          return;
        }finally{page.inert=false;dialog.inert=false}
        if(finish){delete drafts[activeFlow];delete serverDraftIds[activeFlow];delete serverReferences[activeFlow]}
        if(!page.isConnected)return;
        if(dialog.open)dialog.close();
        if(finish){
          const summary=[...page.querySelectorAll('.fs-total h2,.fs-total dl,.fs-net')].map(el=>el.outerHTML).join('');
          mount(`<div class="fs"><header class="fs-tools"><h1>${backendEnabled?'Solicitação enviada':'Relatório salvo'}</h1>${btn('back','Relatórios','arrow-left')}</header>
            <p>${backendEnabled?'Solicitação '+esc(serverResult?.reference||'')+' encaminhada para conferência.':'Simulação concluída neste navegador. Nenhum envio ao financeiro.'}</p>
            <div class="fs-work"><section>${dialog.querySelector('.fs-review').outerHTML}</section>
            <aside class="fs-total">${summary}</aside></div></div>`,action);
          root.scrollIntoView({block:'start'});
        }else{
          const reference=root.querySelector('.fs-identifier');if(reference&&serverReferences[activeFlow])reference.textContent=serverReferences[activeFlow];
          root.querySelector('[data-save]').textContent=backendEnabled?'Rascunho salvo no servidor.':'Rascunho salvo neste navegador.';
        }
        return;
      }
      const i=Number(a);
      if(op==='kind')return;
      if(op==='mode'){mode=i;studioMode=i;draw();return}
      if(op==='attachment-info'){
        if(km){modal('Comprovantes','<p>Comprovantes não se aplicam a solicitações de quilometragem.</p>',null,'Fechar');return}
        const used=allLines.flatMap(line=>line.files).reduce((sum,file)=>sum+file.size,0);
        const count=allLines.reduce((sum,line)=>sum+line.files.length,0);
        modal('Utilização de anexos',`<p>${count} arquivo(s) · ${formatBytes(used)} utilizados · ${formatBytes(Math.max(0,attachmentLimits.totalBytes-used))} disponíveis</p><p>Limite por arquivo: ${formatBytes(attachmentLimits.perFileBytes)} · Limite total: ${formatBytes(attachmentLimits.totalBytes)}${backendEnabled?' · conforme servidor':' · somente demonstração local'}.</p>`,null,'Fechar');return;
      }
      if(op==='review'){
        if(backendEnabled){
          const notice=root.querySelector('[data-save]');
          notice.textContent='Salvando rascunho no servidor…';
          try{
            const saved=await during(root.querySelector('[data-do="review"]'),'Salvando rascunho',()=>persistCorporateDraft(activeFlow,d),'inline');
            if(!root.querySelector('.fs')?.isConnected)return;
            serverReferences[activeFlow]=saved.identifier||saved.reference||serverReferences[activeFlow];
            const reference=root.querySelector('.fs-identifier');
            if(reference&&serverReferences[activeFlow])reference.textContent=serverReferences[activeFlow];
            notice.textContent='Rascunho salvo no servidor.';
          }catch(error){
            notice.textContent=error.message||'Não foi possível salvar no servidor. A revisão não foi atualizada.';
            return;
          }
        }
        const sections=Object.entries({[casual?kinds[k]:'Clientes e parceiros']:d.lines}).map(([category,items])=>{
          const amount=items.filter(x=>!isKm(x)&&validNumber(x.amount)).reduce((sum,x)=>sum+cents(x.amount),0);
          const body=items.length?items.map((x,index)=>`<div class="fs-review-row"><span><strong>${esc(isKm(x)?[x.origin,x.destination].filter(Boolean).join(' → ')||'Trecho sem rota':x.place||'Lançamento sem local')}</strong><small>${x.date?x.date.split('-').reverse().join('/'):'Sem data'} · ${esc(x.why||'Sem descrição')} · ${status(x)?'Pendente':'Completo'} · ${x.files.length} anexo(s)</small></span><b>${lineAmount(x)}</b></div>`).join(''):'<p class="fs-review-empty">Nenhum lançamento nesta categoria.</p>';
          return `<section class="fs-review-group"><header><h3>${esc(category)}</h3><span>${items.length} lançamento(s)${category==='Quilometragem'?' · '+number(items.reduce((sum,x)=>sum+(distance(x)||0),0)/100)+' km':' · '+money(amount)}</span></header>${body}</section>`;
        }).join('');
        const issues=totals();
        modal('Revisão consolidada',`<div class="fs-review"><strong>${esc(d.owner||'Beneficiário pendente')} · ${esc(d.company||'Empresa pendente')}</strong>
          ${root.querySelector('.fs-net').outerHTML}${issues.length?'<p>Revise: '+esc(issues.join(' · '))+'</p>':''}${sections}</div>`);
        root.querySelector('dialog footer').insertAdjacentHTML('beforeend',btn('draft','Salvar rascunho','save')+btn('finish','Salvar relatório','check','primary'));
        icons();return;
      }
      if(op==='add'){
        d.lines.push({id:crypto.randomUUID(),date:'',category:km?'Quilometragem':partners?'Alimentação':simple[k],place:'',origin:'',destination:'',why:'',initial:'',final:'',amount:'',checkin:'',checkout:'',driver:d.owner,payer:'Colaborador',docType:'',docNumber:'',files:[]});
        refresh(d.lines.length-1);return;
      }
      if(op==='remove'){
        if(backendEnabled&&serverDraftIds[activeFlow])for(const file of d.lines[i]?.files||[]){
          if(file?.server)await corporateApi(`${serverDraftIds[activeFlow]}/anexos/${file.id}/`,{method:'DELETE'});
        }
        d.lines.splice(i,1);setSelected(Math.max(0,Math.min(selectedIndex(),d.lines.length-1)));draw();return;
      }

      if(op==='previous'||op==='next'){refresh((selectedIndex()+(op==='next'?1:-1)+d.lines.length)%d.lines.length);return}
      if(op==='select'){setSelected(i);if(mode===2)openLine();else draw();return}
      if(op==='detach'){
        const file=d.lines[i]?.files[+b];
        if(backendEnabled&&file?.server&&serverDraftIds[activeFlow])await corporateApi(`${serverDraftIds[activeFlow]}/anexos/${file.id}/`,{method:'DELETE'});
        d.lines[i].files.splice(+b,1);refresh(i);return;
      }
      if(op==='preview'){
        const file=d.lines[i].files[+b];
        if(file.type==='application/pdf'&&file.server){window.open(file.url,'_blank','noopener,noreferrer');return}
        if(file.type==='application/pdf'){
          const url=URL.createObjectURL(file);
          window.open(url,'_blank','noopener,noreferrer');
          setTimeout(()=>URL.revokeObjectURL(url),60000);
          return;
        }
        const preview=document.createElement('dialog');
        preview.className='fs-preview';
        preview.innerHTML=`<header><b>${esc(file.name)}</b><button type="button" aria-label="Fechar prévia">${icon('x')}</button></header><img alt="Comprovante">`;
        if(file.server){
          preview.querySelector('img').src=file.url;
          root.append(preview);preview.querySelector('button').onclick=()=>preview.close();
          preview.onclose=()=>preview.remove();icons();preview.showModal();return;
        }
        const reader=new FileReader();
        reader.onload=()=>{preview.querySelector('img').src=reader.result};
        reader.readAsDataURL(file);
        root.append(preview);preview.querySelector('button').onclick=()=>preview.close();
        preview.onclose=()=>{reader.abort();preview.remove()};icons();preview.showModal();return;
      }
      if(op==='check'){
        checking=true;totals();
        const first=allLines.find(status);
        if(first){refresh(d.lines.indexOf(first));return}
        draw();
        root.querySelector('.fs-context').scrollIntoView({block:'center'});
      }
    }
    async function change(e){
      const t=e.target,entry=t.closest('[data-line]'),obj=entry?d.lines[+entry.dataset.line]:d;
      if(!t.name)return;
      if(t.name==='receipt'){
        if(km){t.value='';return}
        const added=[...(e.dataTransfer?.files||t.files)];t.value='';
        if(!added.length)return;
        const all=[...allLines.flatMap(x=>x.files),...added];
        if(added.some(x=>!['application/pdf','image/jpeg','image/png'].includes(x.type)||!x.size||x.size>attachmentLimits.perFileBytes||!/[.](pdf|png|jpe?g)$/i.test(x.name))||all.reduce((n,x)=>n+x.size,0)>attachmentLimits.totalBytes){
          entry.querySelector('[data-error]').textContent='Use PDF, JPG ou PNG não vazio, respeitando o limite por arquivo e o limite conjunto.';return;
        }
        pendingFiles++;
        try{for(const file of added){
          const sig=new Uint8Array(await file.slice(0,8).arrayBuffer());
          const valid=file.type==='application/pdf'?/\.pdf$/i.test(file.name)&&String.fromCharCode(...sig.slice(0,5))==='%PDF-':
            file.type==='image/png'?/\.png$/i.test(file.name)&&sig.join(',')==='137,80,78,71,13,10,26,10':
            /\.jpe?g$/i.test(file.name)&&sig[0]===255&&sig[1]===216&&sig[2]===255;
          if(!valid){entry.querySelector('[data-error]').textContent='Conteúdo incompatível com o formato informado.';return}
        }
        }finally{pendingFiles--}
        if(drafts[activeFlow]!==d)return;
        const current=d.lines;
        if(!current.includes(obj))return;
        if(added.some(file=>file.size>attachmentLimits.perFileBytes)||current.flatMap(x=>x.files).reduce((n,file)=>n+file.size,0)+added.reduce((n,file)=>n+file.size,0)>attachmentLimits.totalBytes){
          entry.querySelector('[data-error]').textContent='Limite por arquivo ou conjunto excedido.';return;
        }
        obj.files.push(...added);
        if(entry.isConnected)refresh(+entry.dataset.line);
        else if(root.querySelector('.fs')?.dataset.flow===activeFlow)root.querySelector('.fs').dispatchEvent(new Event('receipts'));
        return;
      }
      if(t.name==='team')d.team=[...root.querySelectorAll('[name=team]:checked')].map(x=>x.value);
      else obj[t.dataset.choice||t.name]=t.value;
      if(t.name==='owner'){
        d.team=d.team.filter(p=>p!==d.owner);
        if(partners){draw();root.querySelector('[name=owner]').focus({preventScroll:true});return}
      }
      if(t.name==='category'){
        const i=+entry.dataset.line;
        entry.outerHTML=editor(obj,i);icons();
        root.querySelector('[data-line="'+i+'"] [name="'+t.name+'"]').focus({preventScroll:true});
      }
      if(entry&&mode===1&&['date','category','payer'].includes(t.dataset.choice||t.name))root.querySelectorAll('.fs-row')[selectedIndex()].outerHTML=row(obj,selectedIndex());
      totals();
    }
    mount(`<div class="fs" data-kind="${k}" data-layout="${mode}" data-flow="${esc(activeFlow)}">
      <header class="fs-tools"><div>${btn('back','Relatórios','arrow-left')}<h1>${esc(flowNames[partners?'partners':activeFlow])}</h1><span class="fs-identifier">${esc(serverReferences[activeFlow]|| (backendEnabled?'Número ao salvar':'ID atribuído ao salvar no servidor'))}</span></div>
      <div class="fs-header-actions">${km?'':btn('attachment-info',`${attachments.length} · ${formatBytes(attachmentBytes)}`,'paperclip','fs-attachment-meter')}<div class="fs-modes">${modes.map((m,i)=>btn('mode:'+i,m,['rows-3','columns-2','receipt-text'][i],mode===i?'chosen':'')).join('')}</div></div></header>
      <div class="fs-category-bar">${btn('review','Revisão consolidada','clipboard-check')}</div>
      <div class="fs-work"><section><div class="fs-tools"><h2>${kinds[k]}</h2></div>
      ${context()}<div class="fs-list">${body()}</div>
      <p>${km?'Comprovantes não se aplicam a solicitações de quilometragem.':backendEnabled?'Anexos vinculados ao rascunho no servidor · PDF, JPG e PNG · '+formatBytes(attachmentLimits.totalBytes)+' no conjunto':'Somente neste navegador · PDF, JPG e PNG · Limite simulado conjunto de 1.024 MB'}</p>
      </section><aside class="fs-total"></aside></div></div>`,action,change);
    root.querySelector('.fs').addEventListener('receipts',draw);
    for(const area of [root.querySelector('.fs'),root.querySelector('dialog')]){
      area.ondragover=e=>{
        if(e.target.closest('.fs-files'))e.preventDefault();
      };
      area.ondrop=e=>{
        const target=e.target.closest('.fs-files')?.querySelector('input');
        if(!target)return;
        e.preventDefault();
        change({target,dataTransfer:e.dataTransfer});
      };
    }
    installReportLiquidEffects(root,{scopeSelector:'.fs,dialog .fs-entry'});
    root.querySelectorAll('.fs-modes button,.fs nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.classList.contains('chosen'))));
    root.querySelector('.fs').onkeydown=e=>{
      if(e.ctrlKey&&e.key==='Enter'){e.preventDefault();action('add')}
    };
    totals();
  };
  draw();
}
