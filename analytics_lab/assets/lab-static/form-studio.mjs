import {installReportLiquidEffects} from './report-liquid-controls.mjs?v=4';

const kinds=['Alimentação','Estacionamento','Hotel','Uber','Quilometragem','Clientes e parceiros'];
const symbols=['utensils','square-parking','bed-double','car-front','gauge','handshake'];
const people=['Lia Prado','Alex Matos','Dani do Vale','Iara Cruz'];
const simple=kinds.slice(0,4);
const flowNames={casual:'Despesas avulsas',partners:'Relatório de despesas — clientes e parceiros'};
const modes=['Linhas','Bancada','Extrato'];
const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const number=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:2});
const cents=v=>Math.round(Number(v)*100);
const defaults=[['Bistrô Estação','Almoço em campo','48.90'],['Garagem Central','Visita técnica','24.00'],['Hotel Aurora','Treinamento','315.00'],['Terminal → escritório','Reunião externa','38.45'],['Base → Unidade Norte','Instalação','']];
function sample(k,blank=false){
  const kind=k===5?0:k;
  const line=(category,index)=>{
    const [place,why,amount]=index&&k!==5&&k!==4?[
      ['Café da Praça','Reunião de equipe','26.50'],['Pátio Sul','Atendimento externo','18.00'],
      ['Pousada Norte','Retorno da equipe','229.00'],['Escritório → terminal','Retorno','32.10']
    ][category]:defaults[category];
    return {category:simple[category]||'Quilometragem',place,origin:category===4?'Base Controlsul':'',destination:category===4?'Unidade Norte':'',why,amount,date:'2026-11-18',from:'08:00',to:'09:15',checkin:'2026-11-18',checkout:'2026-11-19',
      initial:String(32000+index*42),final:String(32042+index*42),driver:people[0],payer:index&&k===5?'Empresa':'Colaborador',
      docType:index?'Recibo':'Nota Fiscal',docNumber:String(820+index),files:[],...(!index?{}:{from:'17:00',to:'18:10'}),...(category===4&&index?{place:'Unidade Norte → Base'}:{})};
  };
  const lines=blank?[]:k===0?[line(0,0),line(1,1),line(2,0),line(3,1)]:[line(kind,0),line(k===5?2:kind,1)];
  return {owner:blank?'':people[0],company:blank?'':'Atlas Consultoria',team:[],client:blank?'':'Aurora Alimentos',city:blank?'':'Cascavel · PR',
    start:blank?'':'2026-11-18',end:blank?'':'2026-11-19',purpose:blank?'':'Implantação e treinamento',advance:blank?'':'30.00',
    car:blank?'':'Hatch · prata',plate:blank?'':'LAB1A23',rate:k===4?'1.3500':'',
    lines,selected:0};
}
function casualSample(blank=false){
  const draft=sample(0,blank),km=sample(4,blank);
  draft.categories=Object.fromEntries([...simple,'Quilometragem'].map(category=>[category,[]]));
  for(const item of draft.lines)draft.categories[item.category].push(item);
  draft.categories.Quilometragem=km.lines;
  draft.car=km.car;draft.plate=km.plate;draft.rate=km.rate;
  draft.currentCategory=0;draft.selectedByCategory={};
  draft.lines=draft.categories[simple[0]];
  return draft;
}
const studioDrafts={};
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
let studioMode=0;
function distance(x){
  return x.initial!==''&&x.final!==''&&+x.initial>=0&&+x.final>=+x.initial?cents(x.final)-cents(x.initial):null;
}
function validNumber(v,decimals=2){
  return /^\d+(?:\.\d+)?$/.test(v)&&Number(v)<100000000&&(v.split('.')[1]?.length||0)<=decimals;
}
export async function formStudio({root,esc,btn,field,icon,icons,mount,modal,openDestination,flow='casual'}){
  const drafts=studioDrafts;
  const activeFlow=flow,partnersFlow=flow.startsWith('partners'),demo=flow.endsWith('-demo');
  const fresh=()=>partnersFlow?sample(5,!demo):casualSample(!demo);
  if(!drafts[flow]){
    mount('<p role="status">Abrindo relatório…</p>');
    const marker=root.firstElementChild;
    try{
      const saved=await localReport(flow);
      if(!marker.isConnected)return;
      drafts[flow]=saved||fresh();
    }catch{
      if(marker.isConnected)marker.textContent='Não foi possível abrir o armazenamento local. Verifique as permissões do navegador.';
      return;
    }
  }
  let k=partnersFlow?5:drafts[flow].currentCategory,mode=studioMode,checking=false,pendingFiles=0;
  const draw=()=>{
    const d=drafts[activeFlow],casual=!partnersFlow,km=casual&&k===4,partners=partnersFlow;
    if(casual){d.currentCategory=k;d.lines=d.categories[kinds[k]];d.selected=d.selectedByCategory[kinds[k]]||0}
    const allLines=casual?Object.values(d.categories).flat():d.lines;
    const categories=partners?[...simple,'Passagem','Táxi','Locação','Combustível','Pedágio','Outros']:simple;
    const f=(obj,key,title,type='text',attrs='')=>field(key,title,obj[key],type,type==='date'?'aria-label="'+title+'"':attrs);
    const currency=(obj,key,title)=>f(obj,key,title,'number','step=".01" min="0" max="99999999.99" inputmode="decimal"');
    const dates=(x)=>f(x,'from','Saída','time')+f(x,'to','Chegada','time');
    const isKm=x=>x.category==='Quilometragem';
    const status=(x)=>!x.date||!(isKm(x)?x.origin?.trim()&&x.destination?.trim():x.place?.trim())||!x.why.trim()||
      (isKm(x)?(!validNumber(x.initial)||!validNumber(x.final)||!(distance(x)>0)):(!validNumber(x.amount)||+x.amount<=0))||
      (!isKm(x)&&x.category==='Hotel'&&(!x.checkin||!x.checkout||x.checkout<x.checkin));
    const lineAmount=x=>isKm(x)?(distance(x)===null?'—':number(distance(x)/100)+' km'):validNumber(x.amount)?money(cents(x.amount)):'—';
    function context(){
      return `<section class="fs-context"><div class="fs-grid">
        ${f(d,'owner','Colaborador · beneficiário',['',...people])}
        ${f(d,'company','Empresa do grupo',['','Atlas Consultoria','Norte Gestão','Brisa Serviços'])}
        ${km?f(d,'car','Veículo')+f(d,'plate','Placa')+`<div class="fs-policy" role="status"><small>POLÍTICA DE QUILOMETRAGEM</small><strong>${d.rate?numberRate(d.rate)+' / km · fator demonstrativo':'Aguardando política empresarial'}</strong><span>R$ 1,35/km é apenas o fator da planilha de exemplo; não representa tarifa contratual. A integração deve resolver a política por empresa e período.</span></div>`:''}
        ${partners?f(d,'client','Cliente ou parceiro')+f(d,'city','Cidade')+f(d,'start','Início','date')+f(d,'end','Fim','date')+
          f(d,'purpose','Motivo do atendimento')+currency(d,'advance','Adiantamento · R$'):''}
        </div>${partners?`<div class="fs-team">Participantes · ${esc(d.owner||'Beneficiário pendente')} ${people.filter(p=>p!==d.owner).map(p=>`<label><input type="checkbox" name="team" value="${p}" ${d.team.includes(p)?'checked':''}> ${p}</label>`).join('')}</div>`:''}</section>`;
    }
    function files(x,i){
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
      const lineKm=isKm(x),hotel=x.category==='Hotel',parking=x.category==='Estacionamento',ride=x.category==='Uber';
      const timeFields=parking?f(x,'from','Entrada','time')+f(x,'to','Saída','time'):dates(x);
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
        ${!partners?(lineKm||parking||ride?slot('fs-times',timeFields+f(x,'driver','Condutor')):`<details><summary>Horários e condutor</summary>${slot('fs-times',timeFields+f(x,'driver','Condutor'))}</details>`):''}
        ${lineKm?'':`<div class="fs-payment">
          ${partners?choices(x,i,'payer','Pago por',[['Colaborador','Colaborador','user-round'],['Empresa','Empresa','building-2']]):''}
          ${choices(x,i,'docType','Documento',[['','Sem tipo','minus'],['Nota Fiscal','Nota fiscal','file-text'],['Recibo','Recibo','receipt'],['Outro','Outro','files']])}
          ${f(x,'docNumber','Número do documento')}</div>`}
        ${files(x,i)}<small role="status" data-error></small></div></article>`;
    }
    const selectedIndex=()=>casual?(d.selectedByCategory[kinds[k]]||0):d.selected;
    const setSelected=i=>{d.selected=i;if(casual)d.selectedByCategory[kinds[k]]=i};
    const row=(x,i)=>btn('select:'+i,`<span><b>${esc(isKm(x)?[x.origin,x.destination].filter(Boolean).join(' → ')||'Novo trecho':x.place||'Novo lançamento')}</b><small>${esc(x.category)} · ${x.date?x.date.split('-').reverse().join('/'):'Sem data'}${partners?' · '+x.payer:''} · ${x.files.length} anexo(s)</small></span><strong>${lineAmount(x)}</strong>`,'',`fs-row ${mode===1&&selectedIndex()===i?'chosen':''}`);
    const add=btn('add',km?'Adicionar trecho':'Adicionar despesa','plus','primary');
    function body(){
      if(!d.lines.length)return `<div class="fs-empty">${icon(symbols[k])}<h2>Nenhum lançamento</h2>${add}</div>`;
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
      const subtotals=casual?Object.entries(d.categories).map(([name,items])=>{
        const value=name==='Quilometragem'?(tariff?money(kmReimbursement):'—'):money(items.reduce((sum,x)=>sum+(validNumber(x.amount)?cents(x.amount):0),0));
        return items.length?pair(name,value):'';
      }).join(''):'';
      root.querySelector('.fs-total').innerHTML=`<small>ACERTO SIMULADO</small><h2>${esc(d.owner||'Sem beneficiário')}</h2>
      <dl>${pair('Lançamentos',allLines.length)}${subtotals}
      ${hasKm?pair('Percorrido',number(km100/100)+' km')+pair(d.rate?'Fator demonstrativo':'Política empresarial',tariff?numberRate(d.rate)+' / km':'Pendente'):''}
      ${partners?pair('Pago pelo colaborador',money(own))+pair('Pago pela empresa',money(paid))+pair('Custo total estimado',money(own+paid)):''}
      ${partners?pair('Adiantamento',money(advanced)):''}
      ${pair('Comprovantes',allLines.reduce((n,x)=>n+x.files.length,0))}</dl>
      <div class="fs-net"><small>${partners?(net<0?'Devolução estimada à empresa':net>0?'Repasse estimado ao beneficiário':'Sem saldo estimado'):'Reembolso estimado ao colaborador'}${incomplete?' · prévia parcial':''}</small><strong>${hasKm&&!tariff?'—':money(incomplete?net:Math.abs(net))}</strong></div>
      <p role="status">${incomplete?(checking?'Revise: '+issues.join(' · '):'Preenchimento incompleto'):checking?'Conferido localmente. Nenhum envio realizado.':'Valores ilustrativos · sem envio'}</p>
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
        try{
          await localReport(flow,d,finish);
        }catch{
          notice.textContent='Não foi possível salvar. Confira o espaço disponível e tente novamente.';
          return;
        }finally{page.inert=false;dialog.inert=false}
        if(finish)delete drafts[flow];
        if(!page.isConnected)return;
        if(dialog.open)dialog.close();
        if(finish){
          const summary=[...page.querySelectorAll('.fs-total h2,.fs-total dl,.fs-net')].map(el=>el.outerHTML).join('');
          mount(`<div class="fs"><header class="fs-tools"><h1>Relatório salvo</h1>${btn('back','Relatórios','arrow-left')}</header>
            <p>Simulação concluída neste navegador. Nenhum envio ao financeiro.</p>
            <div class="fs-work"><section>${dialog.querySelector('.fs-review').outerHTML}</section>
            <aside class="fs-total">${summary}</aside></div></div>`,action);
          root.scrollIntoView({block:'start'});
        }else root.querySelector('[data-save]').textContent='Rascunho salvo neste navegador.';
        return;
      }
      const i=Number(a);
      if(op==='kind'){
        if(casual){d.categories[kinds[k]]=d.lines;d.selectedByCategory[kinds[k]]=selectedIndex()}
        k=i;checking=false;draw();return;
      }
      if(op==='mode'){mode=i;studioMode=i;draw();return}
      if(op==='attachment-info'){
        const used=allLines.flatMap(line=>line.files).reduce((sum,file)=>sum+file.size,0);
        const count=allLines.reduce((sum,line)=>sum+line.files.length,0);
        modal('Utilização de anexos',`<p>${count} arquivo(s) · ${formatBytes(used)} utilizados · ${formatBytes(Math.max(0,1024**3-used))} disponíveis</p><p>Limite conjunto demonstrativo: 1.024 MB. Os arquivos permanecem no navegador e não são enviados.</p>`,null,'Fechar');return;
      }
      if(op==='review'){
        const sections=Object.entries(casual?d.categories:{'Clientes e parceiros':d.lines}).map(([category,items])=>{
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
        d.lines.push({date:'',category:km?'Quilometragem':partners?'Alimentação':simple[k],place:'',origin:'',destination:'',why:'',initial:'',final:'',amount:'',checkin:'',checkout:'',driver:d.owner,from:'',to:'',payer:'Colaborador',docType:'',docNumber:'',files:[]});
        refresh(d.lines.length-1);return;
      }
      if(op==='remove'){
        d.lines.splice(i,1);setSelected(Math.max(0,Math.min(selectedIndex(),d.lines.length-1)));draw();return;
      }

      if(op==='previous'||op==='next'){refresh((selectedIndex()+(op==='next'?1:-1)+d.lines.length)%d.lines.length);return}
      if(op==='select'){setSelected(i);if(mode===2)openLine();else draw();return}
      if(op==='detach'){d.lines[i].files.splice(+b,1);refresh(i);return}
      if(op==='preview'){
        const file=d.lines[i].files[+b];
        if(file.type==='application/pdf'){
          const url=URL.createObjectURL(file);
          window.open(url,'_blank','noopener,noreferrer');
          setTimeout(()=>URL.revokeObjectURL(url),60000);
          return;
        }
        const preview=document.createElement('dialog');
        preview.className='fs-preview';
        preview.innerHTML=`<header><b>${esc(file.name)}</b><button type="button" aria-label="Fechar prévia">${icon('x')}</button></header><img alt="Comprovante">`;
        const reader=new FileReader();
        reader.onload=()=>{preview.querySelector('img').src=reader.result};
        reader.readAsDataURL(file);
        root.append(preview);preview.querySelector('button').onclick=()=>preview.close();
        preview.onclose=()=>{reader.abort();preview.remove()};icons();preview.showModal();return;
      }
      if(op==='check'){
        checking=true;totals();
        const first=allLines.find(status);
        if(first&&casual){
          const categoryIndex=[...simple,'Quilometragem'].indexOf(first.category);
          if(categoryIndex>=0){k=categoryIndex;const index=d.categories[first.category].indexOf(first);refresh(index);return}
        }else if(first){refresh(d.lines.indexOf(first));return}
        if(casual&&allLines.some(isKm))k=4;
        draw();
        root.querySelector('.fs-context').scrollIntoView({block:'center'});
      }
    }
    async function change(e){
      const t=e.target,entry=t.closest('[data-line]'),obj=entry?d.lines[+entry.dataset.line]:d;
      if(!t.name)return;
      if(t.name==='receipt'){
        const added=[...(e.dataTransfer?.files||t.files)];t.value='';
        if(!added.length)return;
        const all=[...allLines.flatMap(x=>x.files),...added];
        if(added.some(x=>!['application/pdf','image/jpeg','image/png'].includes(x.type)||!x.size||!/[.](pdf|png|jpe?g)$/i.test(x.name))||all.reduce((n,x)=>n+x.size,0)>1024**3){
          entry.querySelector('[data-error]').textContent='Use PDF, JPG ou PNG não vazio. Limite conjunto de 1.024 MB.';return;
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
        const current=casual?Object.values(d.categories).flat():d.lines;
        if(!current.includes(obj))return;
        if(current.flatMap(x=>x.files).reduce((n,file)=>n+file.size,0)+added.reduce((n,file)=>n+file.size,0)>1024**3){
          entry.querySelector('[data-error]').textContent='Limite conjunto de 1.024 MB.';return;
        }
        obj.files.push(...added);
        if(entry.isConnected)refresh(+entry.dataset.line);
        else if(root.querySelector('.fs')?.dataset.flow===(partners?'partners':'casual'))root.querySelector('.fs').dispatchEvent(new Event('receipts'));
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
    const visibleKinds=casual?[0,1,2,3,4]:[];
    const categoryTabs=visibleKinds.map(i=>{
      const label=kinds[i],count=d.categories[label].length;
      return btn('kind:'+i,`${esc(label)}<span class="fs-tab-count">${count}</span>`,symbols[i],i===k?'chosen':'');
    }).join('');
    mount(`<div class="fs" data-kind="${k}" data-layout="${mode}" data-flow="${partners?'partners':'casual'}">
      <header class="fs-tools"><div>${btn('back','Relatórios','arrow-left')}<h1>${esc(flowNames[partners?'partners':'casual'])}</h1></div>
      <div class="fs-header-actions">${btn('attachment-info',`${attachments.length} · ${formatBytes(attachmentBytes)}`,'paperclip','fs-attachment-meter')}<div class="fs-modes">${modes.map((m,i)=>btn('mode:'+i,m,['rows-3','columns-2','receipt-text'][i],mode===i?'chosen':'')).join('')}</div></div></header>
      ${casual?`<div class="fs-category-bar"><nav aria-label="Categoria do lançamento">${categoryTabs}</nav>${btn('review','Revisão consolidada','clipboard-check')}</div>`:''}
      <div class="fs-work"><section><div class="fs-tools"><h2>${kinds[k]}</h2></div>
      ${context()}<div class="fs-list">${body()}</div>
      <p>Somente neste navegador · PDF, JPG e PNG · Limite simulado conjunto de 1.024 MB</p>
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
