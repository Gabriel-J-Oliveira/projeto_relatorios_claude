import {corporateApi} from './form-studio.mjs?v=5';
import {reportFamilyTabs} from './reports-workspace.mjs?v=10';

const types={alimentacao:['Alimentação','casual-food'],hotel:['Hospedagem','casual-hotel'],estacionamento:['Estacionamento','casual-parking'],uber:['Uber','casual-uber'],quilometragem:['Quilometragem','casual-km'],clientes_parceiros:['Clientes e Parceiros','partners']};
const states={conferencia_pendente:'Conferência pendente',ajuste_pendente:'Ajuste pendente',rascunho:'Rascunho',aprovado:'Aprovado',rejeitado:'Rejeitado'};
const labels={accept:'Integral',accept_remaining:'Conferir pendentes integralmente',partial:'Parcial',remove:'Rejeitar item',restore:'Restaurar',approve:'Aprovar solicitação',adjust:'Solicitar ajustes',reject:'Rejeitar solicitação',reopen:'Reabrir'};
const money=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const date=v=>v?v.split('-').reverse().join('/'):'—';
const base='#reports/corporate';
const edit=(key,id='new')=>'#reports/create/'+types[key][1]+'?request='+id;
let filters={};

export async function corporateWorkspace(ui,id){
  const {root,mount,heading,btn,esc,field,icons,modal,openDestination}=ui;
  const allowed=new Set(window.LAB_BOOTSTRAP.routes.map(r=>r.key));
  const finalView=location.hash.startsWith('#reports/corporate-final/');
  const api=id+(finalView?'/consulta/':'/conferencia/');
  let doc,selected,query='',busy=false;
  root.onsubmit=null;
  mount('<div class="office-paper" role="status">Consultando solicitações…</div>');
  const marker=root.firstElementChild;
  if(id){
    try{doc=await corporateApi(api);if(marker.isConnected)draw();}
    catch(e){if(marker.isConnected)marker.innerHTML=`<a href="#reports/corporate">Voltar à central</a> · ${esc(e.message)}`}
    return;
  }
  const options=obj=>Object.entries(obj).map(([value,label])=>({value,label}));
  const create=Object.entries(types).filter(([,v])=>allowed.has(v[1]==='partners'?'partners_create':'casual_create'));
  const listActions=create.length?btn('new','Nova solicitação','plus','primary'):'';
  mount((id?'':reportFamilyTabs('corporate',allowed.has('corporate_list')))+
    heading('Solicitações corporativas','Custos internos · conferência e acerto',id?btn('back','Solicitações corporativas','arrow-left'):listActions)+
    `<section class="office-paper corporate-query"><form class="corporate-filters">
      ${field('q','Pesquisa',filters.q,'search','placeholder="Número ou colaborador"')}
      ${field('modalidade','Modalidade',filters.modalidade,options({'':'Todas',...Object.fromEntries(Object.entries(types).map(([k,v])=>[k,v[0]])),legado:'Legado'}))}
      ${field('status','Situação',filters.status,options({'':'Todas',...states}))}
      ${field('colaborador','Colaborador',filters.colaborador)}
      ${field('inicio','De',filters.inicio,'date')}${field('fim','Até',filters.fim,'date')}
      <div class="corporate-filter-actions"><button type="reset">Limpar</button><button class="primary" type="submit">Aplicar filtros</button></div>
    </form><div class="corporate-results" aria-live="polite"></div></section>`,op=>{
      if(op==='back')openDestination('reports');
      if(op==='new')modal('Nova solicitação',create.map(([k,v])=>`<a class="co-choice" href="${edit(k)}">${v[0]} →</a>`).join(''),null);
    });
  const form=root.querySelector('.corporate-filters'),out=root.querySelector('.corporate-results');
  let serial=0,page=1;
  async function load(){
    const token=++serial;
    filters=Object.fromEntries(new FormData(form));
    if(filters.fim&&filters.inicio>filters.fim){out.textContent='Confira a ordem das datas.';return}
    out.textContent='Consultando…';
    try{
      const result=await corporateApi('?'+new URLSearchParams({...filters,page:String(page),page_size:'25'}));
      const {items=[]}=result;
      if(token!==serial)return;
      out.innerHTML=items.length?`<div class="office-caption">${result.total} no recorte · ${result.statusCounts?.conferencia_pendente||0} em conferência</div>
        <div class="corporate-table-wrap"><table class="corporate-table"><thead><tr><th>Solicitação</th><th>Beneficiário / empresa</th><th>Atualização</th><th>Situação</th><th class="numeric">Solicitado</th><th class="numeric">Decidido / aprovado</th><th class="numeric">Saldo</th><th></th></tr></thead>
      <tbody>${items.map(i=>`<tr><td><strong>${esc(i.identifier)}</strong><small>${esc(i.modalityLabel)} · ${i.itemCount} ${i.itemCount===1?'item':'itens'}</small></td><td>${esc(i.beneficiary||i.data.owner||'A definir')}<small>${esc(i.company||'—')}</small></td><td>${new Date(i.updatedAt).toLocaleDateString('pt-BR')}</td><td>${esc(states[i.status])}</td><td class="numeric">${money(i.requestedTotal)}</td><td class="numeric">${money(i.status==='rascunho'?null:i.summary?.approved)}${i.summary?.provisional?'<small>Provisório</small>':''}</td><td class="numeric">${money(i.summary?.balance)}${i.summary?.provisional?'<small>Saldo parcial estimado</small>':i.summary?.balance!=null?'<small>Final</small>':''}</td><td>${i.summary?`<a class="button" href="${i.status==='aprovado'||i.status==='rejeitado'?'#reports/corporate-final':'#reports/corporate'}/${i.id}">${i.status==='conferencia_pendente'?'Conferir':'Consultar'} →</a>`:'—'}</td></tr>`).join('')}</tbody></table></div>
        <nav class="corporate-pagination" aria-label="Paginação das solicitações"><button type="button" data-page="${page-1}" ${result.hasPrevious?'':'disabled'}>Anterior</button><span>Página ${result.page} de ${result.pages} · ${result.total} solicitações</span><button type="button" data-page="${page+1}" ${result.hasNext?'':'disabled'}>Próxima</button></nav>`:'Nenhuma solicitação neste recorte.';
      out.querySelectorAll('[data-page]').forEach(button=>button.addEventListener('click',()=>{page=Number(button.dataset.page);load()}));
    }catch(e){out.textContent=e.message}
  }
  form.onsubmit=e=>{e.preventDefault();page=1;load()};
  form.onreset=e=>{e.preventDefault();for(const el of form.elements)if(el.name)el.value='';page=1;load()};
  load();

  function draw(){
    const d=doc,s=d.summary,lines=d.lines;
    selected=lines.find(i=>i.id===selected?.id)||lines.find(i=>!i.decision)||lines[0];
    const metric=(title,v)=>`<div><small>${title}</small><strong>${money(v)}</strong></div>`;
    const balanceLabel=s.provisional?(Number(s.balance)<0?'Saldo parcial · devolver à empresa':'Saldo parcial estimado'):
      s.balanceLabel|| (s.balance==null?'Sem acerto definitivo':Number(s.balance)>0?'A reembolsar ao colaborador':Number(s.balance)<0?'A devolver à empresa':'Saldo final zerado');
    const controls=['accept_remaining','adjust','reject','approve','reopen'].filter(k=>d.actions.includes(k)).map(k=>btn(k,labels[k],'',k==='approve'?'primary':'')).join('');
    const canEdit=d.editable&&types[d.modality];
    const data=d.data;
    mount(`<div class="financial-review-workspace co-review">
      ${heading(esc(d.identifier)+' · '+esc(d.modalityLabel),esc(d.statusLabel)+' · '+esc(d.company||'—')+' · '+esc(d.creator),btn('list','Central','arrow-left')+btn('history','Histórico','history')+(d.final?`<a class="button" href="${window.LAB_BOOTSTRAP.urlPrefix}/relatorios/corporativas/${d.id}/pdf-interno/" target="_blank" rel="noopener">PDF interno</a>`:'')+ (canEdit?`<a class="button" href="${edit(d.modality,d.id)}">Editar solicitação</a>`:''))}
      <section class="office-paper co-summary"><div><small>Beneficiário</small><strong>${esc(d.beneficiary||data.owner||'A definir')}</strong></div>
      ${metric('Custo empresarial solicitado',d.requestedTotal)}${metric('Aprovado',s.approved)}${metric('Pago diretamente pela empresa',s.companyPaid)}${metric('Reembolso ao colaborador',s.employee)}${metric('Pendente',s.pending)}${metric('Removido',s.removed)}${metric('Adiantamento informado',s.advance)}${metric(balanceLabel,s.balance)}</section>
      <p>${esc([data.client,data.city,data.purpose,data.car,data.plate,...d.team].filter(Boolean).join(' · '))}</p>
      ${d.history[0]?.note?`<p class="co-note">${esc(labels[d.history[0].event]||'Financeiro')} · ${esc(d.history[0].note)}</p>`:''}
      <div class="review-station-wrap"><aside class="review-list-pane"><header><strong>Lançamentos · ${lines.length}</strong>${d.status==='conferencia_pendente'&&lines.some(i=>!i.decision)?btn('next','Próxima pendência','arrow-down'):''}</header>
      <input type="search" class="co-query" placeholder="Pesquisar lançamento" aria-label="Pesquisar lançamento" value="${esc(query)}">
      <div class="review-list-scroll"><div class="review-list-items">${lines.map((i,n)=>`<button type="button" class="review-list-row" data-do="pick:${i.id}" aria-pressed="${selected===i}"><span>${String(n+1).padStart(2,'0')}</span><span><b>${esc(i.place||i.origin||i.category)}</b><small>${date(i.date)} · ${esc(i.category)}</small><small>${d.status==='rejeitado'?'Rejeitado':labels[i.decision?.action]||'Pendente'}${+i.policy?.excess?' · Acima da política':''}</small></span><b>${money(i.amount)}</b></button>`).join('')}</div></div></aside>
      <div class="review-station-pane co-pane"></div></div>
      <footer class="co-end"><span>${s.balance==null?'Sem acerto definitivo':'Decisão financeira · não confirma pagamento'}</span>${controls}</footer></div>`,action);
    root.querySelector('.co-query').oninput=e=>{query=e.target.value;filter()};
    filter();detail();
  }
  function filter(){
    root.querySelectorAll('.review-list-row').forEach((b,n)=>{
      b.hidden=!(b.textContent+' '+doc.lines[n].description).toLowerCase().includes(query.toLowerCase());
      b.setAttribute('aria-pressed',String(doc.lines[n]===selected));
    });
  }
  function detail(){
    const i=selected,pane=root.querySelector('.co-pane');
    if(!i){pane.textContent='Sem lançamentos.';return}
    const p=i.policy,a=i.decision,km=i.km!=null;
    const buttons=(a?.action==='remove'?['restore']:['accept','partial','remove']).filter(k=>doc.actions.includes(k));
    const info=[i.description,i.notes,i.document,i.payer,km&&[i.driver,i.initial+' → '+i.final+' km',i.km+' km × R$ '+i.rate].filter(Boolean).join(' · '),i.nights&&date(i.start)+' a '+date(i.end)+' · '+i.nights+(i.nights===1?' diária':' diárias')].filter(Boolean);
    pane.innerHTML=`<div class="co-grid ${km?'co-km':''}"><section><small>${date(i.date)} · ${esc(i.category)} · #${i.id}</small><h2>${esc(km?i.origin+' → '+i.destination:i.place||i.category)}</h2>
      ${info.map(x=>`<p>${esc(x)}</p>`).join('')}
      <h2>${money(i.amount)}</h2>
      ${p?`<div class="co-note">${esc(p.city||'Município não informado')}<p>${p.key?esc(p.key)+' · '+money(p.unit)+' por unidade · limite '+money(p.limit)+' · excedente '+money(p.excess):'Sem limite identificado'}</p>
      ${buttons.length?'<input class="co-city" placeholder="Pesquisar município da despesa" aria-label="Município da despesa"><div class="co-options"></div>':''}</div>`:''}
      ${a?`<p>${doc.status==='rejeitado'?'Antes da rejeição':labels[a.action]} · ${money(a.amount)} · ${esc(a.note)}</p>`:''}
      ${buttons.length?`<div class="review-decision-panel">${buttons.includes('partial')?`<label>Valor parcial · R$<input inputmode="decimal" class="co-amount" value="${a?.amount||p?.limit&&+p.excess>0&&p.limit||''}"></label>`:''}
      <label>Justificativa ou observação<textarea maxlength="4000" class="co-reason">${esc(a?.note||'')}</textarea></label>
      <div class="co-buttons">${buttons.map(k=>btn(k,labels[k],'',k==='accept'?'primary':'')).join('')}</div><output role="alert"></output></div>`:''}</section>
      ${km?'':`<section class="review-document-panel"><strong>Comprovantes · ${i.files.length}</strong>${i.files.map((f,n)=>btn('file:'+n,esc(f.name),'paperclip')).join('')||'<p>Nenhum arquivo vinculado.</p>'}<div class="co-preview"></div></section>`}</div>`;
    if(i.files.length&&!km)preview(0);
    const input=pane.querySelector('.co-city');
    if(input)input.oninput=async()=>{
      const q=input.value.trim(),out=input.nextElementSibling;
      out.innerHTML='';
      if(q.length<3)return;
      try{
        const {cities}=await corporateApi(api+'?search='+encodeURIComponent(q));
        if(input.value.trim()===q)out.innerHTML=cities.map(c=>btn('city:'+c.codigo_ibge,esc(c.nome+' - '+c.uf))).join('')||'Nenhum município encontrado.';
      }catch(e){out.textContent=e.message}
    };
    icons();
  }
  function preview(n){
    const f=selected.files[n],url=esc(f.url);
    root.querySelector('.co-preview').innerHTML=`<a href="${url}" target="_blank" rel="noopener">Ampliar ↗</a>${f.type==='application/pdf'?`<iframe title="Comprovante" src="${url}"></iframe>`:`<img alt="Comprovante" src="${url}">`}`;
  }
  async function submit(op,note){
    if(busy)return;
    busy=true;
    const current=root.querySelector('.co-review');
    try{
      doc=await corporateApi(api,{method:'POST',body:JSON.stringify({action:op,note,version:doc.updatedAt,item:selected?.id,city:selected?.policy?.code,amount:root.querySelector('.co-amount')?.value})});
      if(current.isConnected)draw();
    }finally{busy=false}
  }
  async function action(op,arg){
    if(busy)return;
    if(op==='list')location.hash=base;
    if(op==='history')return modal(doc.identifier,doc.history.map(h=>`<p><b>${esc(labels[h.event]||h.event.replaceAll('_',' '))} ${h.item?'#'+h.item:''} ${h.amount?money(h.amount):''}</b><br>${esc(h.actor)} · ${new Date(h.at).toLocaleString('pt-BR')}<br>${esc(h.note||'')}</p>`).join(''),null);
    if(op==='file')return preview(+arg);
    if(op==='pick'||op==='next'){
      const index=doc.lines.indexOf(selected);
      selected=op==='pick'?doc.lines.find(i=>i.id===+arg):[...doc.lines.slice(index+1),...doc.lines.slice(0,index+1)].find(i=>!i.decision)||selected;
      if(op==='next'){query='';root.querySelector('.co-query').value=''}
      filter();detail();root.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});return;
    }
    try{
      if(op==='city'){
        const line=selected;
        const result=await corporateApi(api+'?item='+line.id+'&city='+arg);
        if(selected===line&&result.updatedAt===doc.updatedAt){line.policy=result.lines.find(i=>i.id===line.id).policy;detail()}
        return;
      }
      if(['approve','reject','adjust','reopen'].includes(op))return modal(labels[op],`<p>${esc(doc.identifier)} · ${money(doc.summary.approved)} aprovados</p><label>Justificativa / observação<textarea name="note" maxlength="4000"></textarea></label>`,({note})=>submit(op,note),'Confirmar');
      if(doc.actions.includes(op))await submit(op,root.querySelector('.co-reason').value);
    }catch(e){root.querySelector('.co-pane output').textContent=e.message}
  }
}
