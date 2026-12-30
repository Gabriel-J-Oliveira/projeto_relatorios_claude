import {during,loadingProof} from './liquid-pulse.mjs';
import {confirmedRoutesMarkup} from './confirmed-routes.mjs';

const scenarioConfig=new Map([
  [1499,{key:'simple',expenseCount:4,clientCount:1,kmCount:1,refund:'Reembolsável'}],
  [1497,{key:'volume',expenseCount:24,clientCount:3,kmCount:3,refund:'Reembolsável'}],
  [1495,{key:'allocation',expenseCount:9,clientCount:3,kmCount:2,refund:'Reembolsável'}],
  [1493,{key:'policy',expenseCount:8,clientCount:2,kmCount:2,refund:'Reembolsável'}],
  [1491,{key:'routes',expenseCount:5,clientCount:2,kmCount:5,refund:'Não reembolsável'}],
  [1489,{key:'internal',expenseCount:7,clientCount:1,kmCount:0,refund:'Não reembolsável'}],
]);
const categories=['Hospedagem','Alimentação','Pedágio','Transporte','Estacionamento','Outras despesas'];
const suppliers={Hospedagem:'Hotel Araucária',Alimentação:'Restaurante Central',Pedágio:'Concessionária Via Sul',Transporte:'Mobilidade Urbana',Estacionamento:'Garagem Centro','Outras despesas':'Material de apoio'};
const historyLabels={submitted:'Enviado para conferência',value:'Valor aprovado alterado',itemRemoved:'Item removido do reembolso',itemRestored:'Item reativado para reembolso',allocation:'Rateio ajustado',approved:'Relatório aprovado',adjustment:'Ajuste solicitado',rejected:'Relatório rejeitado'};
const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const amount=cents=>currency.format((Number(cents)||0)/100);
const formatDate=value=>value?new Date(value+'T12:00:00').toLocaleDateString('pt-BR'):'Data pendente';
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const centsFromInput=value=>{
  let text=String(value??'').trim().replace(/R\$/gi,'').replace(/\s/g,'');
  if(text.includes(','))text=text.replace(/\./g,'').replace(',','.');
  const numeric=Number(text);return Number.isFinite(numeric)?Math.round(numeric*100):NaN;
};
const distribute=(total,clients)=>{
  const weights=clients.map((_,index)=>index===0?62:index===1?28:10/(clients.length-2||1));
  const scale=10000,weightUnits=weights.map(weight=>Math.round(weight*scale)),denominator=weightUnits.reduce((sum,value)=>sum+value,0)||1;
  let allocated=0;
  return clients.map((client,index)=>{const value=index===clients.length-1?total-allocated:Math.floor(total*weightUnits[index]/denominator);allocated+=value;return {client,requestedCents:value,approvedCents:0,currentCents:value,status:'auto',percent:0}})
    .map(line=>({...line,percent:total?line.currentCents/total*100:0}));
};
const splitTotal=(total,count)=>{
  if(!count)return[];
  const weights=Array.from({length:count},(_,index)=>index===0?4:1+((index*7)%3)),sum=weights.reduce((a,b)=>a+b,0);let used=0;
  return weights.map((weight,index)=>{const value=index===count-1?total-used:Math.floor(total*weight/sum);used+=value;return value});
};
const slugId=(type,index)=>type+'-'+String(index+1).padStart(2,'0');

function makeScenario(record,allRecords){
  const config=scenarioConfig.get(Number(record.id));
  if(!config)return null;
  const clientPool=[...new Set([...(record.clients||[]),...allRecords.flatMap(item=>item.clients||[item.client]),record.client].filter(Boolean))];
  const clients=[...new Set([record.client,...clientPool.filter(name=>name!==record.client)])].slice(0,config.clientCount);
  while(clients.length<config.clientCount)clients.push('Cliente simulado '+(clients.length+1));
  const requestedKmCents=Math.round((Number(record.km)||0)*135),expenseCents=Math.max(0,(Number(record.total)||0)-requestedKmCents);
  const expenses=splitTotal(expenseCents,config.expenseCount).map((requestedCents,index)=>{
    const category=config.key==='policy'&&index<3?'Hospedagem':categories[index%categories.length];
    const policyCents=category==='Hospedagem'?Math.min(requestedCents,18000):category==='Alimentação'?Math.min(requestedCents,9500):null;
    const overPolicy=policyCents!=null&&requestedCents>policyCents;
    const partial=(config.key==='policy'&&index===0)||(config.key==='volume'&&index===2);
    const decision=partial?'partial':'pending',approvedCents=partial?Math.min(policyCents??Math.round(requestedCents*.72),requestedCents):null;
    const requestedAllocations=distribute(requestedCents,clients);
    const approvedAllocations=distribute(approvedCents||0,clients);
    const allocations=requestedAllocations.map((line,lineIndex)=>({...line,
      approvedCents:approvedAllocations[lineIndex]?.currentCents||0,
      currentCents:decision==='pending'?line.currentCents:approvedAllocations[lineIndex]?.currentCents||0}));
    const docType=index%5===1?'image':'pdf';
    return {
      id:slugId('expense',index),type:'expense',date:record.date,category,description:suppliers[category]+' · '+(index+1),
      requestedCents,approvedCents,removedCents:partial?requestedCents-approvedCents:0,decision,
      payer:config.refund==='Não reembolsável'||index%4===3?'Empresa':'Técnico',policyCents,overPolicy,
      policyLabel:category==='Hospedagem'?'Diária simulada':'Referência fictícia',
      reason:partial?'Valor ajustado ao limite demonstrativo da política.':'',
      observation:index%6===0?'Atendimento realizado conforme agenda técnica.':'',
      clients:[...clients],allocations,attachment:{type:docType,name:(docType==='pdf'?'nota':'recibo')+'-'+record.id+'-'+(index+1)+(docType==='pdf'?'.pdf':'.jpg'),mime:docType==='pdf'?'application/pdf':'image/svg+xml',size:docType==='pdf'?148000+index*7600:48200+index*3400},
      documentNumber:(docType==='pdf'?'NF-':'REC-')+String(record.id*100+index+1),status:partial?'Parcialmente aprovado':'Aguardando decisão',
    };
  });
  const routeCount=config.kmCount,routeDistances=splitTotal(Number(record.km)||0,routeCount),places=record.cities?.length?record.cities:['Cascavel - PR','Curitiba - PR','Londrina - PR','Maringá - PR'];
  const routes=routeDistances.map((km,index)=>{
    const chargeRate=clients.length===1?1.85:1.65+index*.05,chargeCents=Math.round(km*chargeRate*100),reimbursementCents=km*135;
    return {id:slugId('route',index),type:'km',date:record.date,origin:places[index%places.length],destination:places[(index+1)%places.length],km,
      requestedCents:reimbursementCents,approvedCents:null,removedCents:0,decision:'pending',chargeCents,chargeRate,
      allocations:distribute(chargeCents,clients).map(line=>({...line,approvedCents:line.currentCents})),clients:[...clients],status:'Aguardando decisão',
      attachment:index===0?{type:'pdf',name:'comprovante-rota-'+record.id+'.pdf',mime:'application/pdf',size:93000}:null};
  });
  const history=[{kind:'submitted',date:record.date,time:'08:42',author:'Técnico responsável · simulação',description:'Relatório enviado para conferência financeira.'},{kind:'value',date:record.date,time:'09:05',author:'Sistema · simulação',description:'Políticas e valores calculados para análise local.'}];
  return {reportId:record.id,scenario:config.key,reportStatus:'Conferência pendente',refund:config.refund,clients,expenses,routes,history,advanceCents:record.id===1493?25000:record.id===1499?5000:0,selectedClient:'',activeTab:'expenses'};
}

function makeSvgReceipt(item,reportNo){
  const safeName=escapeHTML(item.description||'Despesa simulada');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="720" height="900" viewBox="0 0 720 900"><rect width="720" height="900" fill="#f3f5f6"/><rect x="72" y="52" width="576" height="796" rx="18" fill="#fff" stroke="#c8d1d8" stroke-width="3"/><text x="112" y="132" font-family="Arial" font-size="20" fill="#597087">COMPROVANTE FICTÍCIO</text><text x="112" y="196" font-family="Arial" font-size="38" font-weight="700" fill="#152233">'+safeName+'</text><path d="M112 238H608" stroke="#d4dde4" stroke-width="2"/><text x="112" y="300" font-family="Arial" font-size="20" fill="#526273">Relatório RV-'+String(reportNo).padStart(4,'0')+'</text><text x="112" y="360" font-family="Arial" font-size="20" fill="#526273">Data: '+escapeHTML(formatDate(item.date))+'</text><rect x="112" y="430" width="496" height="140" rx="14" fill="#edf3f7"/><text x="140" y="480" font-family="Arial" font-size="18" fill="#536477">Valor solicitado</text><text x="140" y="536" font-family="Arial" font-size="40" font-weight="700" fill="#152233">'+escapeHTML(currency.format(item.requestedCents/100))+'</text><text x="112" y="760" font-family="Arial" font-size="17" fill="#83909d">Arquivo demonstrativo · sem validade fiscal</text></svg>';
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}

function fakePdfMarkup(item,reportNo){
  return '<article class="review-pdf-page" aria-label="Representação visual de comprovante PDF fictício"><span>DOCUMENTO DEMONSTRATIVO</span><h3>'+escapeHTML(item.category||'Comprovante')+'</h3><p>Relatório RV-'+String(reportNo).padStart(4,'0')+'</p><hr><dl><div><dt>Descrição</dt><dd>'+escapeHTML(item.description)+'</dd></div><div><dt>Data</dt><dd>'+escapeHTML(formatDate(item.date))+'</dd></div><div><dt>Número</dt><dd>'+escapeHTML(item.documentNumber)+'</dd></div><div><dt>Valor solicitado</dt><dd>'+escapeHTML(amount(item.requestedCents))+'</dd></div></dl><footer>Arquivo visual fictício · sem validade fiscal</footer></article>';
}

export function createFinancialReview({root,getRecords,storage,icon,icons,motion,onBack,onStatusChange,remote=null}){
  const storageKey=id=>'financial-review-'+id;
  const iconHTML=name=>icon(name);
  let record=null,review=null,currentId=null,search='',selectedItemId='',clientCursor=0,clientStepDirection=0,listCollapsed=false,drawerOpen=false,showAllNotices=false,actionMode='',entryFocus=null,rateioDraft=new Map(),feedback='';
  const q=(selector,scope=root)=>scope.querySelector(selector),qa=(selector,scope=root)=>[...scope.querySelectorAll(selector)];
  const reviewRecords=()=>getRecords().filter(item=>scenarioConfig.has(Number(item.id)));
  const getItems=()=>review?.activeTab==='km'?review.routes:review?.expenses||[];
  const selectedItem=()=>getItems().find(item=>item.id===selectedItemId)||null;
  const displayStatus=value=>value||'Conferência pendente';
  const totals=()=>{
    const all=[...review.expenses,...review.routes];
    const requested=all.reduce((sum,item)=>sum+item.requestedCents,0);
    const approved=all.reduce((sum,item)=>sum+(item.approvedCents??0),0);
    const removed=all.reduce((sum,item)=>sum+(item.removedCents||0),0);
    return {requested,approved,removed,undecided:Math.max(0,requested-approved-removed)};
  };
  const itemTotal=item=>item.type==='km'?Math.max(0,item.chargeCents||0):item.decision==='removed'?0:item.decision==='pending'?item.requestedCents:(item.approvedCents??item.requestedCents);
  function initialHistory(){return review.history.map(item=>({...item}))}
  function loadReview(id){
    const found=reviewRecords().find(item=>Number(item.id)===Number(id));if(!found)return false;
    record=found;currentId=Number(id);review=storage.get(storageKey(id),null)||makeScenario(record,getRecords());
    if(!review)return false;
    if(!review.history?.length)review.history=initialHistory();
    review.reportStatus=record.status==='Aprovado'||record.status==='Rejeitado'||record.status==='Ajuste pendente'?record.status:review.reportStatus;
    search='';showAllNotices=false;rateioDraft.clear();selectedItemId=review.activeTab==='km'?(review.routes[0]?.id||''):(review.expenses[0]?.id||'');clientCursor=Math.max(0,review.clients.indexOf(review.selectedClient));feedback='';return true;
  }
  function persist(message='Alteração salva apenas nesta simulação local.'){
    storage.set(storageKey(currentId),review);feedback=message;
  }
  function logEvent(kind,description){review.history.unshift({kind,date:new Date().toISOString().slice(0,10),time:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),author:'Financeiro · simulação',description});persist()}
  function alertItems(){
    const alerts=[];
    for(const item of review.expenses){
      if(item.overPolicy)alerts.push({id:item.id,tab:'expenses',icon:'triangle-alert',title:'Acima da política',detail:item.description+' · '+amount(item.requestedCents-item.policyCents)+' acima da referência simulada.'});
      if(!item.attachment)alerts.push({id:item.id,tab:'expenses',icon:'file-warning',title:'Sem comprovante',detail:item.description+' · documento ausente no cenário.'});
      if(item.decision==='partial')alerts.push({id:item.id,tab:'expenses',icon:'circle-dollar-sign',title:'Aprovação parcial',detail:item.description+' · '+amount(item.requestedCents-item.approvedCents)+' removidos do solicitado.'});
    }
    for(const item of review.routes)if(item.decision==='partial')alerts.push({id:item.id,tab:'km',icon:'route',title:'Quilometragem ajustada',detail:item.origin+' → '+item.destination+' · conferir valor aprovado.'});
    return alerts;
  }
  function clientTotals(){
    const map=new Map(review.clients.map(client=>[client,{requested:0,approved:0,expenseRequested:0,expenseApproved:0,removed:0,undecided:0,km:0,kmReimbursement:0,kmBilled:0,expenses:0,routes:0}]));
    if(review.remote){
      for(const row of review.officialClients){
        const monetary=value=>Math.round(Number(value||0)*100);
        const items=review.expenses.filter(item=>item.allocations.some(line=>line.client===row.cliente));
        const routeItems=review.routes.filter(item=>item.allocations.some(line=>line.client===row.cliente));
        const expensesApproved=items.flatMap(item=>item.allocations.filter(line=>line.client===row.cliente&&item.decision!=='pending')).reduce((sum,line)=>sum+line.approvedCents,0);
        map.set(row.cliente,{requested:monetary(row.total_solicitado),approved:monetary(row.total_aprovado),
          expenseRequested:monetary(row.despesas_solicitadas),expenseApproved:expensesApproved,
          km:Number(row.km_total||0),kmReimbursement:monetary(row.valor_km_reembolso_tecnico),
          kmBilled:routeItems.flatMap(item=>item.allocations.filter(line=>line.client===row.cliente)).reduce((sum,line)=>sum+line.currentCents,0),
          removed:monetary(row.diferenca_removida),undecided:items.filter(item=>item.decision==='pending').flatMap(item=>item.allocations.filter(line=>line.client===row.cliente)).reduce((sum,line)=>sum+line.requestedCents,0),
          expenses:items.length,routes:routeItems.length});
      }
      return map;
    }
    for(const item of review.expenses){for(const allocation of item.allocations){const row=map.get(allocation.client);if(!row)continue;const requested=Number(allocation.requestedCents)||0,approved=Number(allocation.approvedCents)||0;row.requested+=requested;row.approved+=approved;row.expenseRequested+=requested;row.expenseApproved+=approved;row.removed+=item.decision==='removed'?requested:item.decision==='partial'?Math.max(0,requested-approved):Number(allocation.removedCents)||0;row.undecided+=item.decision==='pending'?Math.max(0,requested-approved-(Number(allocation.removedCents)||0)):0;row.expenses++}}
    for(const route of review.routes){const billingValues=route.allocations.map(line=>Number(line.currentCents??line.requestedCents)||0),billingTotal=billingValues.reduce((sum,value)=>sum+value,0);let requestedUsed=0,approvedUsed=0,removedUsed=0;route.allocations.forEach((allocation,index)=>{const row=map.get(allocation.client);if(!row)return;const billed=billingValues[index],share=billingTotal?billed/billingTotal:(route.allocations.length?1/route.allocations.length:0),last=index===route.allocations.length-1,requested=last?Math.max(0,Number(route.requestedCents||0)-requestedUsed):Math.round(Number(route.requestedCents||0)*share),approved=last?Math.max(0,Number(route.approvedCents||0)-approvedUsed):Math.round(Number(route.approvedCents||0)*share),removed=last?Math.max(0,Number(route.removedCents||0)-removedUsed):Math.round(Number(route.removedCents||0)*share),undecided=route.decision==='pending'?Math.max(0,requested-approved-removed):0;requestedUsed+=requested;approvedUsed+=approved;removedUsed+=removed;row.km+=Number(route.km||0)*share;row.kmReimbursement+=requested;row.requested+=requested;row.approved+=approved;row.removed+=removed;row.undecided+=undecided;row.kmBilled+=Number(allocation.currentCents??allocation.requestedCents)||0;row.routes++})}
    return map;
  }
  function reportLabel(){return record.identifier||'RV-'+String(record.id).padStart(4,'0')}
  function totalsMarkup(){
    const t=totals(),paidBy=(payer)=>review.expenses.filter(item=>item.payer===payer).reduce((sum,item)=>sum+item.requestedCents,0),kmRequested=review.routes.reduce((sum,item)=>sum+item.requestedCents,0),kmBilled=review.routes.reduce((sum,item)=>sum+item.chargeCents,0),beneficiary=review.refund==='Não reembolsável'?'Não aplicável · relatório não reembolsável':record.beneficiary||'Não informado';
    const approvedExpenses=review.refund==='Reembolsável'?review.expenses.filter(item=>item.payer==='Técnico'&&item.decision!=='pending'&&item.decision!=='removed').reduce((sum,item)=>sum+(Number(item.approvedCents)||0),0):0;
    const approvedKm=review.routes.filter(item=>item.decision!=='pending'&&item.decision!=='removed').reduce((sum,item)=>sum+(Number(item.approvedCents)||0),0);
    const advance=Number(review.advanceCents)||0,hasApprovedValue=approvedExpenses+approvedKm>0,finalized=review.reportStatus==='Aprovado'&&t.undecided===0;
    let balanceValue='Aguardando análise',balanceStatus=review.refund==='Não reembolsável'?'KM em análise':'Em conferência',balanceNote=review.refund==='Não reembolsável'?'Despesas internas não entram no reembolso. O saldo depende do KM aprovado e do adiantamento.':'O saldo será apresentado quando houver valores aprovados para o acerto.',balanceClass='is-pending';
    if(review.reportStatus==='Rejeitado'||review.reportStatus==='Ajuste pendente'){
      balanceValue='Indisponível';balanceStatus=review.reportStatus==='Rejeitado'?'Conferência rejeitada':'Aguardando ajuste';balanceNote='O acerto não está concluído neste estado do relatório.';balanceClass='is-pending';
    }else if(finalized){
      const balance=approvedExpenses+approvedKm-advance;
      balanceValue=amount(balance);balanceStatus=balance<0?'Valor a devolver à empresa':balance>0?'Valor final a reembolsar':'Saldo final';balanceNote=review.refund==='Não reembolsável'?'Despesas internas excluídas; saldo considera KM aprovado ao técnico menos o adiantamento.':'Valores aprovados ao técnico menos o adiantamento informado.';balanceClass=balance<0?'is-negative':'is-positive';
    }else if(hasApprovedValue){
      const balance=approvedExpenses+approvedKm-advance;
      balanceValue=amount(balance);balanceStatus=t.undecided>0?'Saldo parcial · há lançamentos sem decisão':'Projeção · relatório em conferência';balanceNote=review.refund==='Não reembolsável'?'Prévia considera KM aprovado ao técnico menos o adiantamento; despesas internas não entram e a conferência segue aberta.':'Prévia baseada nos valores aprovados até agora, menos o adiantamento; ainda não é o acerto final.';balanceClass=balance<0?'is-negative':'is-positive';
    }
    return '<section class="review-summary-panel" aria-label="Resumo financeiro e beneficiário"><header class="review-panel-heading"><div><span class="review-kicker">ACERTO FINANCEIRO</span><h2>Resumo do relatório</h2></div><span class="review-summary-period">'+escapeHTML(review.refund)+'</span></header><div class="review-beneficiary-hero"><span class="review-beneficiary-icon">'+iconHTML(review.refund==='Não reembolsável'?'briefcase-business':'user-round-check')+'</span><div><span class="review-kicker">BENEFICIÁRIO DO REEMBOLSO</span><strong>'+escapeHTML(beneficiary)+'</strong><small>Responsável: '+escapeHTML(record.tech||'Não informado')+' · Equipe: '+escapeHTML((record.team||[record.tech]).filter(Boolean).join(' · ')||'Não informada')+'</small></div></div><div class="review-summary-strip"><div><span>Solicitado</span><strong>'+amount(t.requested)+'</strong></div><div><span>Aprovado</span><strong>'+amount(t.approved)+'</strong></div><div><span>Removido</span><strong>'+amount(t.removed)+'</strong></div><div><span>Sem decisão</span><strong>'+amount(t.undecided)+'</strong></div></div><div class="review-settlement-breakdown"><div><span>Pago pelo técnico</span><strong>'+amount(paidBy('Técnico'))+'</strong><small>despesas solicitadas</small></div><div><span>Pago pela empresa</span><strong>'+amount(paidBy('Empresa'))+'</strong><small>despesas solicitadas</small></div><div><span>Reembolso de KM</span><strong>'+amount(kmRequested)+'</strong><small>ao técnico · solicitado</small></div><div><span>Cobrança de KM</span><strong>'+amount(kmBilled)+'</strong><small>ao cliente · contratual</small></div><div><span>Adiantamento</span><strong>'+amount(advance)+'</strong><small>informado no relatório</small></div></div><div class="review-balance-hero '+balanceClass+'"><div><span class="review-kicker">SALDO DO ACERTO</span><strong>'+escapeHTML(balanceValue)+'</strong><small>'+escapeHTML(balanceNote)+'</small></div><span class="review-balance-status">'+escapeHTML(balanceStatus)+'</span></div></section>';
  }
  function distributionMarkup(){
    const byClient=clientTotals(),clients=review.clients||[],index=Math.min(clientCursor,Math.max(0,clients.length-1)),client=clients[index]||'',values=byClient.get(client)||{requested:0,approved:0,removed:0,undecided:0,km:0,kmReimbursement:0,kmBilled:0,expenses:0,routes:0},totalRequested=values.requested,totalApproved=values.approved,active=review.selectedClient===client,reason=record.clientPurposes?.[client]||record.purpose||'';
    const motionClass=motion()&&clientStepDirection===1?'is-from-next':motion()&&clientStepDirection===-1?'is-from-previous':'';
    return '<section class="review-client-distribution" aria-label="Distribuição financeira por cliente"><header class="review-panel-heading"><div><span class="review-kicker">RECORTE POR CLIENTE</span><h2>Distribuição</h2></div><nav class="review-client-nav" aria-label="Navegação entre clientes"><button type="button" class="icon-button" data-review-client-step="-1" aria-label="Cliente anterior" '+(clients.length<2?'disabled':'')+'>'+iconHTML('chevron-left')+'</button><span aria-live="polite">'+(clients.length?index+1:0)+' / '+clients.length+'</span><button type="button" class="icon-button" data-review-client-step="1" aria-label="Próximo cliente" '+(clients.length<2?'disabled':'')+'>'+iconHTML('chevron-right')+'</button></nav></header>'+(client?'<article class="review-client-slide '+motionClass+'"><div class="review-client-title"><div><span class="review-kicker">CLIENTE '+String(index+1).padStart(2,'0')+'</span><h3>'+escapeHTML(client)+'</h3></div><span class="review-client-count">'+values.expenses+' desp. · '+values.routes+' trechos</span></div><div class="review-client-metrics"><div><span>Despesas solicitadas</span><strong>'+amount(values.expenseRequested)+'</strong></div><div><span>Despesas aprovadas</span><strong>'+amount(values.expenseApproved)+'</strong></div><div><span>KM atribuídos</span><strong>'+values.km.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+' km</strong></div><div><span>Reembolso KM · técnico</span><strong>'+amount(values.kmReimbursement)+'</strong></div><div><span>Cobrança KM · cliente</span><strong>'+amount(values.kmBilled)+'</strong></div></div><div class="review-client-reconciliation"><div><span>Total solicitado*</span><strong>'+amount(totalRequested)+'</strong></div><div><span>Total aprovado</span><strong>'+amount(totalApproved)+'</strong></div><div><span>Removido</span><strong>'+amount(values.removed)+'</strong></div><div><span>Sem decisão</span><strong>'+amount(values.undecided)+'</strong></div></div><p class="review-client-reason"><span>Motivo do atendimento</span><strong>'+escapeHTML(reason||'Não informado no relatório')+'</strong></p><div class="review-client-footer"><small>* Total solicitado inclui reembolso técnico de KM atribuído proporcionalmente ao rateio simulado; cobrança contratual é exibida à parte.</small><button type="button" class="review-inline-clear" data-review-client-filter="'+(active?'clear':'apply')+'">'+(active?'Mostrar todos os lançamentos':'Filtrar lançamentos deste cliente')+'</button></div></article>':'<p class="review-client-empty">Nenhum cliente vinculado.</p>')+'</section>';
  }
  function attendanceMarkup(){
    const categories=[...new Set(review.expenses.map(item=>item.category).filter(Boolean))],clients=review.clients||[],cityText=(record.cities||[]).join(' · '),team=(record.team||[record.tech]).filter(Boolean).join(' · '),nonreimbursable=review.refund==='Não reembolsável';
    const field=(label,value,extra='')=>'<div class="review-description-item '+extra+'"><dt>'+label+'</dt><dd>'+escapeHTML(value||'Não informado')+'</dd></div>';
    const categoryField=categories.length?'<div class="review-description-item review-description-categories"><dt>Categorias</dt><dd class="review-category-list">'+categories.map(category=>'<span>'+escapeHTML(category)+'</span>').join('')+'</dd></div>':'';
    const purpose=record.purpose?'<div class="review-purpose-card"><span>'+iconHTML('notebook-pen')+' Motivo do atendimento</span><strong>'+escapeHTML(record.purpose)+'</strong></div>':'';
    return '<section class="review-attendance-panel"><header class="review-panel-heading"><div><span class="review-kicker">CONTEXTO OPERACIONAL</span><h2>Dados do atendimento</h2></div><span class="review-context-count">'+clients.length+' '+(clients.length===1?'cliente':'clientes')+'</span></header><div class="review-description-groups"><section class="review-description-group"><h3>'+iconHTML('map-pinned')+' Atendimento</h3><dl class="review-description-list">'+field('Cidades',cityText,'is-wide')+field('Período',formatDate(record.date)+' — '+formatDate(record.end))+field('Clientes',clients.join(' · '),'is-wide')+'</dl>'+purpose+'</section><div class="review-description-side"><section class="review-description-group"><h3>'+iconHTML('users-round')+' Equipe</h3><dl class="review-description-list">'+field('Responsável',record.tech)+field('Beneficiário',nonreimbursable?'Não aplicável':record.beneficiary)+field('Técnicos participantes',team,'is-wide')+'</dl></section><section class="review-description-group review-description-classification"><h3>'+iconHTML('tags')+' Classificação</h3><dl class="review-description-list">'+field('Tipo',record.type)+field('Modalidade',review.refund)+categoryField+'</dl></section></div></div></section>';
  }
  function recentHistoryMarkup(){
    const recent=(review.history||[]).slice(0,5);
    return '<section class="review-recent-history"><header class="review-panel-heading"><div><span class="review-kicker">ATIVIDADE</span><h2>Histórico recente</h2></div><button type="button" class="review-inline-clear" data-review-action="history">Histórico completo</button></header><ol>'+recent.map(event=>'<li><span class="review-history-marker">'+iconHTML(event.kind==='approved'?'check':event.kind==='rejected'?'x':event.kind==='adjustment'?'undo-2':'circle')+'</span><div><strong>'+escapeHTML(historyLabels[event.kind]||'Evento financeiro')+'</strong><div class="review-history-meta"><time datetime="'+escapeHTML(event.date||'')+(event.time?'T'+escapeHTML(event.time):'')+'">'+formatDate(event.date)+(event.time?' · '+escapeHTML(event.time):' · hora não registrada')+'</time><span>'+escapeHTML(event.author||'Registro demonstrativo')+'</span></div><p>'+escapeHTML(event.description)+'</p></div></li>').join('')+'</ol></section>';
  }
  function noticeMarkup(){
    const alerts=alertItems(),hasMore=alerts.length>4;
    return '<section class="review-notice-wall '+(!alerts.length?'is-clear':'')+'"><header class="review-notice-heading"><div><strong>'+iconHTML('bell-ring')+' Avisos financeiros</strong><span class="review-notice-count">'+alerts.length+'</span></div>'+(hasMore?'<button type="button" class="review-inline-clear" data-review-action="toggle-notices" aria-expanded="'+showAllNotices+'">'+(showAllNotices?'Recolher':'Ver todos')+'</button>':'<span>'+(!alerts.length?'Nenhuma pendência identificada.':'Selecione um aviso para abrir o lançamento.')+'</span>')+'</header>'+(alerts.length?'<div class="review-notice-list '+(showAllNotices?'is-expanded':'')+'">'+alerts.map(item=>'<button type="button" data-review-alert="'+item.id+'" data-review-tab-target="'+item.tab+'"><span>'+iconHTML(item.icon)+'</span><span><strong>'+escapeHTML(item.title)+'</strong><small>'+escapeHTML(item.detail)+'</small></span>'+iconHTML('arrow-up-right')+'</button>').join('')+'</div>':'<p class="review-notice-empty">'+iconHTML('circle-check')+' Sem avisos financeiros demonstrativos.</p>')+'</section>';
  }
  function tabMarkup(){return '<nav class="review-tabs" role="tablist" aria-label="Lançamentos financeiros"><button type="button" role="tab" aria-selected="'+(review.activeTab==='expenses')+'" class="'+(review.activeTab==='expenses'?'is-active':'')+'" data-review-tab="expenses">'+iconHTML('receipt-text')+' Despesas <span>'+review.expenses.length+'</span></button><button type="button" role="tab" aria-selected="'+(review.activeTab==='km')+'" class="'+(review.activeTab==='km'?'is-active':'')+'" data-review-tab="km">'+iconHTML('route')+' Quilometragem <span>'+review.routes.length+'</span></button></nav>'}
  function renderList(){
    const list=q('[data-review-list-items]');if(!list)return;
    const clients=review.selectedClient,items=getItems().filter(item=>!clients||item.allocations.some(allocation=>allocation.client===clients));
    const filtered=items.filter(item=>!search||[item.description,item.category,item.origin,item.destination,item.documentNumber,...item.clients].some(value=>String(value||'').toLowerCase().includes(search.toLowerCase())));
    list.innerHTML=filtered.length?filtered.map((item,index)=>{
      const selected=item.id===selectedItemId,notice=item.overPolicy||item.decision==='partial'||!item.attachment;
      const summary=item.type==='km'?item.origin+' → '+item.destination:item.description;
      const secondary=item.type==='km'?formatDate(item.date)+' · '+item.km+' km':formatDate(item.date)+' · '+item.category+' · '+item.payer;
      return '<button type="button" class="review-list-row '+(selected?'is-selected':'')+' '+(item.decision==='removed'?'is-removed':'')+'" data-review-select="'+item.id+'" data-review-kind="'+item.type+'" aria-pressed="'+selected+'"><span class="review-list-index">'+String(index+1).padStart(2,'0')+'</span><span class="review-list-copy"><strong>'+escapeHTML(summary)+'</strong><small>'+escapeHTML(secondary)+'</small><span class="review-item-state '+(item.decision==='pending'?'is-pending':item.decision==='partial'?'is-partial':item.decision==='removed'?'is-removed':'is-approved')+'">'+iconHTML(notice?'circle-alert':item.decision==='pending'?'circle-dot':'circle-check')+' '+escapeHTML(item.status)+'</span></span><strong class="review-list-value">'+amount(item.requestedCents)+'</strong></button>';
    }).join(''):'<p class="review-empty-list">Nenhum lançamento neste recorte.</p>';
  }
  function allocationsMarkup(item){
    const total=itemTotal(item),draft=rateioDraft.get(item.id)||item.allocations.map(entry=>({...entry,currentCents:entry.currentCents??entry.requestedCents}));
    return '<section class="review-allocation"><header><div><span class="review-kicker">RATEIO DO LANÇAMENTO</span><h3>'+ (item.type==='km'?'Cobrança ao cliente por trecho':'Distribuição por cliente')+'</h3></div><strong>'+amount(total)+' <small>'+(item.type==='km'?'valor contratual simulado':'valor base da decisão')+'</small></strong></header><div class="review-allocation-lines">'+draft.map(entry=>'<label class="review-allocation-row"><span><strong>'+escapeHTML(entry.client)+'</strong><small>'+Number(entry.percent||0).toLocaleString('pt-BR',{maximumFractionDigits:2})+'%</small></span><span class="review-money-input"><span>R$</span><input inputmode="decimal" data-review-allocation="'+escapeHTML(entry.client)+'" value="'+(Number(entry.currentCents||0)/100).toFixed(2)+'" aria-label="Valor rateado para '+escapeHTML(entry.client)+'"></span></label>').join('')+'</div><div class="review-allocation-footer"><label>Motivo da alteração<input type="text" data-review-allocation-reason placeholder="Obrigatório ao alterar o rateio"></label><span data-review-allocation-sum>Σ '+amount(draft.reduce((sum,entry)=>sum+Number(entry.currentCents||0),0))+' / '+amount(total)+'</span></div><button type="button" class="button review-secondary-action" data-review-action="save-allocation">Salvar rateio local</button><p class="review-field-error" data-review-allocation-error hidden></p></section>';
  }
  function documentMarkup(item){
    if(review.remote){
      const file=item.attachment;
      if(!file)return '<section class="review-document-panel is-empty"><strong>Sem comprovante registrado</strong></section>';
      const preview=file.type?.startsWith('image/')?'<img src="'+escapeHTML(file.preview)+'" alt="Comprovante">':'<iframe title="Comprovante" src="'+escapeHTML(file.preview)+'"></iframe>';
      const links=item.files.map(file=>'<div><a href="'+escapeHTML(file.preview)+'" target="_blank" rel="noopener">'+escapeHTML(file.name)+'</a> · <a href="'+escapeHTML(file.download)+'">Baixar</a></div>').join('');
      return '<section class="review-document-panel"><header><strong>Comprovantes</strong></header><div class="review-document-preview">'+preview+'</div>'+links+'</section>';
    }
    if(!item.attachment)return '<section class="review-document-panel is-empty"><header><span class="review-kicker">COMPROVANTE</span><span>Não anexado</span></header><div class="review-document-empty">'+iconHTML('file-warning')+'<strong>Sem documento neste cenário</strong><small>O estado é fictício e não representa um arquivo real.</small></div></section>';
    const src=item.attachment.type==='image'?makeSvgReceipt(item,record.id):'',preview=item.attachment.type==='image'?'<img src="'+src+'" alt="Comprovante fictício de '+escapeHTML(item.description||'despesa')+'">':fakePdfMarkup(item,record.id);
    return '<section class="review-document-panel"><header><div><span class="review-kicker">COMPROVANTE</span><strong>'+escapeHTML(item.attachment.name)+'</strong><small>'+escapeHTML(item.attachment.mime==='application/pdf'?'PDF demonstrativo':'Imagem demonstrativa')+' · '+(item.attachment.size/1024).toLocaleString('pt-BR',{maximumFractionDigits:0})+' KB</small></div><button type="button" class="icon-button" data-review-action="enlarge-document" aria-label="Ampliar comprovante">'+iconHTML('maximize-2')+'</button></header><div class="review-document-preview '+(item.attachment.type==='image'?'is-image':'is-pdf')+'" data-review-preview>'+preview+'</div><small class="review-document-disclaimer">Arquivo fictício para homologação. Sem validade fiscal e sem upload.</small><dialog class="review-document-dialog" data-review-document-dialog><header><strong>'+escapeHTML(item.attachment.name)+'</strong><button type="button" class="icon-button" data-review-action="close-document" aria-label="Fechar comprovante">'+iconHTML('x')+'</button></header><div>'+preview+'</div></dialog></section>';
  }
  function itemStationMarkup(item){
    if(!item)return '<div class="review-station-empty"><span>'+iconHTML('mouse-pointer-2')+'</span><strong>Selecione um lançamento</strong><small>Os detalhes, controles e documentos aparecem nesta estação.</small></div>';
    if(item.type==='km')return kmStationMarkup(item);
    const current=item.decision==='pending'?item.requestedCents:item.decision==='removed'?0:item.approvedCents??item.requestedCents;
    return '<div class="review-station-grid"><section class="review-item-form"><header class="review-item-heading"><div><span class="review-kicker">DESPESA · '+escapeHTML(item.category)+'</span><h2>'+escapeHTML(item.description)+'</h2><p>'+formatDate(item.date)+' · '+escapeHTML(item.payer)+' · '+escapeHTML(item.documentNumber)+'</p></div><span class="review-item-badge '+(item.overPolicy?'is-warning':'')+'">'+(item.overPolicy?'Acima da política':'Lançamento')+'</span></header><div class="review-item-value-grid"><div><span>Solicitado</span><strong>'+amount(item.requestedCents)+'</strong></div><div><span>Limite da política</span><strong>'+(item.policyCents==null?'Sem limite definido':amount(item.policyCents))+'</strong><small>'+escapeHTML(item.policyLabel)+'</small></div></div>'+(item.overPolicy?'<div class="review-policy-note">'+iconHTML('triangle-alert')+' Solicitação excede a referência em <strong>'+amount(item.requestedCents-item.policyCents)+'</strong>. A decisão é do conferente.</div>':'')+'<div class="review-decision-panel"><label>Valor aprovado<input type="number" min="0" max="'+(item.requestedCents/100).toFixed(2)+'" step="0.01" inputmode="decimal" data-review-approved value="'+(current/100).toFixed(2)+'"><small>Solicitado: '+amount(item.requestedCents)+' · diferença aprovada é tratada como removida.</small></label><label>Motivo / observação<input type="text" data-review-decision-reason value="'+escapeHTML(item.reason||'')+'" placeholder="Registre a justificativa, quando necessária"></label><div class="review-decision-actions"><button type="button" class="button review-primary-action" data-review-action="approve-item">Aprovar integralmente</button><button type="button" class="button review-secondary-action" data-review-action="save-partial">Salvar valor aprovado</button>'+(item.decision==='removed'?'<button type="button" class="button review-secondary-action" data-review-action="restore-item">Reativar para reembolso</button>':'<button type="button" class="button review-danger-action" data-review-action="remove-item">Remover do reembolso</button>')+'</div><p class="review-feedback" data-review-feedback role="status">'+escapeHTML(feedback||'Decisões simuladas somente neste navegador.')+'</p></div>'+allocationsMarkup(item)+'</section>'+documentMarkup(item)+'</div>';
  }
  function kmMapMarkup(item){
    if(review.remote)return '<section class="review-km-map"><header><h3>Trajetos do relatório</h3></header>'+
      confirmedRoutesMarkup(review.map,escapeHTML)+'</section>';
    const routes=review.routes,width=620,pad=38,step=routes.length>1?(width-pad*2)/(routes.length-1):0;
    const coords=routes.map((route,index)=>({x:pad+index*step,y:index%2?94:58}));
    const line=coords.map(point=>point.x+','+point.y).join(' ');
    return '<section class="review-km-map"><header><div><span class="review-kicker">MAPA CONTEXTUAL</span><h3>Trajetos do relatório</h3></div><small>Representação esquemática · sem coordenadas</small></header><svg viewBox="0 0 '+width+' 150" role="img" aria-label="Diagrama esquemático de '+routes.length+' trechos de quilometragem"><polyline points="'+line+'" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-dasharray="6 7"/>'+coords.map((point,index)=>'<g class="'+(routes[index].id===item.id?'is-active':'')+'"><circle cx="'+point.x+'" cy="'+point.y+'" r="15"/><text x="'+point.x+'" y="'+(point.y+4)+'">'+(index+1)+'</text><title>'+escapeHTML(routes[index].origin+' para '+routes[index].destination)+'</title></g>').join('')+'</svg><div class="review-map-legend"><span>'+iconHTML('route')+' '+routes.length+' trechos</span><strong>'+routes.reduce((sum,route)=>sum+route.km,0).toLocaleString('pt-BR')+' km no total</strong></div></section>';
  }
  function kmStationMarkup(item){
    const approved=item.decision==='pending'?item.requestedCents:item.decision==='removed'?0:item.approvedCents??item.requestedCents;
    return '<div class="review-station-grid review-km-station"><section class="review-item-form"><header class="review-item-heading"><div><span class="review-kicker">QUILOMETRAGEM · TRECHO</span><h2>'+escapeHTML(item.origin)+' <span>→</span> '+escapeHTML(item.destination)+'</h2><p>'+formatDate(item.date)+' · '+Number(item.km).toLocaleString('pt-BR')+' km · valor técnico padrão simulado R$ 1,35/km</p></div><span class="review-item-badge">'+escapeHTML(item.status)+'</span></header><div class="review-item-value-grid"><div><span>Reembolso técnico solicitado</span><strong>'+amount(item.requestedCents)+'</strong></div><div><span>Cobrança contratual simulada</span><strong>'+amount(item.chargeCents)+'</strong><small>'+Number(item.chargeRate).toLocaleString('pt-BR',{minimumFractionDigits:2})+' / km · somente demonstração</small></div></div><div class="review-decision-panel"><label>Reembolso aprovado<input type="number" min="0" max="'+(item.requestedCents/100).toFixed(2)+'" step="0.01" data-review-approved value="'+(approved/100).toFixed(2)+'"></label><label>Motivo / observação<input type="text" data-review-decision-reason value="'+escapeHTML(item.reason||'')+'" placeholder="Registre a justificativa, quando necessária"></label><div class="review-decision-actions"><button type="button" class="button review-primary-action" data-review-action="approve-item">Aprovar reembolso</button><button type="button" class="button review-secondary-action" data-review-action="save-partial">Salvar valor aprovado</button>'+(item.decision==='removed'?'<button type="button" class="button review-secondary-action" data-review-action="restore-item">Reativar para reembolso</button>':'<button type="button" class="button review-danger-action" data-review-action="remove-item">Remover do reembolso</button>')+'</div></div>'+allocationsMarkup(item)+'</section><section class="review-km-context">'+kmMapMarkup(item)+'<div class="review-km-data"><span>Clientes vinculados</span><strong>'+escapeHTML(item.clients.join(' · '))+'</strong><small>A tarifa contratual demonstrativa não altera o reembolso técnico.</small></div></section></div>';
  }
  function pendingReportActions(){
    const t=totals(),blocked=t.undecided>0||t.approved<=0||review.reportStatus!=='Conferência pendente';
    return '<div class="review-header-actions"><button type="button" class="button review-header-secondary" data-review-action="history">'+iconHTML('history')+' Histórico</button><button type="button" class="button review-header-secondary" data-review-action="request-adjustment" '+(review.reportStatus!=='Conferência pendente'?'disabled':'')+'>'+iconHTML('undo-2')+' Solicitar ajuste</button><button type="button" class="button review-header-danger" data-review-action="reject-report" '+(review.reportStatus!=='Conferência pendente'?'disabled':'')+'>'+iconHTML('circle-x')+' Rejeitar</button><button type="button" class="button review-header-primary" data-review-action="approve-report" '+(blocked?'disabled':'')+' title="'+(blocked?'Resolva os valores sem decisão e confirme ao menos um valor aprovado.':'Aprovar relatório simulado')+'>'+iconHTML('circle-check')+' Aprovar relatório</button></div>';
  }
  function render(){
    if(!review||!record)return;
    const active=selectedItem(),listScroll=q('.review-list-scroll')?.scrollTop||0,main=root.closest('#main-scroll'),mainScroll=main?.scrollTop||0;
    const reportClients=review.clients.join(' · '),nonreimbursable=review.refund==='Não reembolsável';
    const station='<section class="review-station-wrap '+(listCollapsed?'is-list-collapsed':'')+'"><div class="review-list-pane"><header><div><span class="review-kicker">'+(review.activeTab==='expenses'?'DESPESAS':'QUILOMETRAGEM')+'</span><strong>'+getItems().length+' lançamentos</strong></div><button type="button" class="icon-button" data-review-action="collapse-list" aria-label="'+(listCollapsed?'Mostrar listagem':'Recolher listagem')+'" title="'+(listCollapsed?'Mostrar listagem':'Recolher listagem')+'">'+iconHTML(listCollapsed?'panel-left-open':'panel-left-close')+'</button></header><label class="review-list-search">'+iconHTML('search')+'<input type="search" data-review-search placeholder="Buscar lançamento" value="'+escapeHTML(search)+'"></label><div class="review-list-scroll"><div class="review-list-items" data-review-list-items></div></div><footer><span>'+getItems().filter(item=>item.decision==='pending').length+' sem decisão</span><span>'+getItems().filter(item=>item.decision!=='pending').length+' revisados</span></footer></div><div class="review-station-pane"><header class="review-station-toolbar"><div><span class="review-kicker">ESTAÇÃO DE CONFERÊNCIA</span><strong>'+(active?escapeHTML(active.type==='km'?'Trecho de quilometragem':'Lançamento de despesa'):'Seleção necessária')+'</strong></div><div><button type="button" class="icon-button review-show-list" data-review-action="expand-list" aria-label="Mostrar listagem" title="Mostrar listagem">'+iconHTML('panel-left-open')+'</button>'+(active?'<button type="button" class="icon-button" data-review-action="select-previous" aria-label="Lançamento anterior">'+iconHTML('chevron-left')+'</button><button type="button" class="icon-button" data-review-action="select-next" aria-label="Próximo lançamento">'+iconHTML('chevron-right')+'</button>':'')+'</div></header><div class="review-station-content">'+itemStationMarkup(active)+'</div></div></section>';
    const history='<aside class="review-history-overlay" data-review-history '+(drawerOpen?'':'hidden')+'><button type="button" class="review-history-backdrop" data-review-action="close-history" aria-label="Fechar histórico"></button><section class="review-history-drawer" role="dialog" aria-modal="true" aria-labelledby="review-history-title"><header><div><span class="review-kicker">REGISTRO DE ATIVIDADE</span><h2 id="review-history-title">Histórico do relatório</h2></div><button type="button" class="icon-button" data-review-action="close-history" aria-label="Fechar histórico">'+iconHTML('x')+'</button></header><p>'+reportLabel()+' · eventos demonstrativos e ações locais desta sessão.</p><ol>'+review.history.map(event=>'<li><span class="review-history-marker">'+iconHTML(event.kind==='approved'?'check':event.kind==='rejected'?'x':event.kind==='adjustment'?'undo-2':'circle')+'</span><div><strong>'+escapeHTML(historyLabels[event.kind]||'Evento financeiro')+'</strong><small>'+formatDate(event.date)+'</small><p>'+escapeHTML(event.description)+'</p></div></li>').join('')+'</ol></section></aside>';
    const reasonDialog='<dialog class="review-reason-dialog" data-review-reason-dialog><form data-review-reason-form><header><div><span class="review-kicker">AÇÃO DE WORKFLOW</span><h2>'+escapeHTML(actionMode==='request-adjustment'?'Solicitar ajuste':actionMode==='reject-report'?'Rejeitar relatório':'Remover item do reembolso')+'</h2></div><button type="button" class="icon-button" data-review-action="close-reason" aria-label="Fechar">'+iconHTML('x')+'</button></header><p>Informe o motivo para registrar esta ação no histórico simulado.</p><label>Justificativa<textarea name="reason" required rows="3" placeholder="Descreva o que precisa ser ajustado"></textarea></label><footer><button type="button" class="button" data-review-action="close-reason">Cancelar</button><button type="submit" class="button review-header-primary">Confirmar ação local</button></footer></form></dialog>';
    root.innerHTML='<header class="financial-review-header"><div class="review-header-main"><button type="button" class="icon-button review-back-button" data-review-action="back" aria-label="Voltar à listagem">'+iconHTML('arrow-left')+'</button><div><div class="review-title-line"><h1 id="financial-review-title">Conferência financeira</h1><span class="review-report-number">RV-'+String(record.id).padStart(4,'0')+'</span></div><div class="review-report-context"><span class="review-status-badge">'+escapeHTML(displayStatus(review.reportStatus))+'</span><span>'+escapeHTML(review.refund)+'</span><span>'+escapeHTML(record.type||'Operacional')+'</span><span>'+escapeHTML(reportClients)+'</span><span>'+escapeHTML(record.company)+'</span></div></div></div>'+pendingReportActions()+'</header><div class="review-content"><section class="review-intro-strip"><span>'+iconHTML('shield-check')+' Simulação local · nenhuma decisão é enviada ao ERP</span><span>'+escapeHTML(record.tech||'Técnico não informado')+' · '+formatDate(record.date)+' a '+formatDate(record.end)+'</span></section>'+noticeMarkup()+'<section class="review-overview-grid">'+totalsMarkup()+distributionMarkup()+'</section><section class="review-context-grid">'+attendanceMarkup()+recentHistoryMarkup()+'</section>'+tabMarkup()+station+'<footer class="review-workspace-footer"><span>'+iconHTML('database')+' Dados fictícios com valores de exemplo</span><span>'+(nonreimbursable?'Modalidade interna · sem beneficiário de reembolso':'Beneficiário: '+escapeHTML(record.beneficiary||record.tech||'Técnico vinculado'))+'</span></footer></div>'+history+reasonDialog;
    if(review.remote)refreshLiveMarkup(active);
    if(review.remote)loadingProof(q('.review-document-preview'));
    renderList();icons?.();
    const dialog=q('[data-review-reason-dialog]');dialog?.addEventListener('close',()=>{actionMode='';entryFocus?.focus?.()},{once:true});
    requestAnimationFrame(()=>{const scroll=q('.review-list-scroll');if(scroll)scroll.scrollTop=listScroll;if(main)main.scrollTop=mainScroll});
  }
  function setTab(tab){review.activeTab=tab;search='';const list=getItems();selectedItemId=list[0]?.id||'';rateioDraft.clear();render()}
  function selectItem(id,kind){if(kind)review.activeTab=kind==='km'?'km':'expenses';selectedItemId=id;rateioDraft.clear();render()}
  function saveAllocation(item){
    const draft=rateioDraft.get(item.id)||item.allocations.map(entry=>({...entry,currentCents:entry.currentCents??entry.requestedCents}));
    if(review.remote)return live('allocation',item,{rateios:draft.map(entry=>({cliente_id:entry.clientId,valor_final:(entry.currentCents/100).toFixed(2)})),motivo:q('[data-review-allocation-reason]')?.value.trim()||''});
    const total=itemTotal(item),sum=draft.reduce((value,entry)=>value+Number(entry.currentCents||0),0),error=q('[data-review-allocation-error]');
    if(sum!==total){if(error){error.hidden=false;error.textContent='O rateio precisa fechar exatamente em '+amount(total)+'.'}return}
    const changed=draft.some((entry,index)=>entry.currentCents!==item.allocations[index]?.currentCents);
    const reason=q('[data-review-allocation-reason]')?.value.trim()||'';
    if(changed&&!reason){if(error){error.hidden=false;error.textContent='Informe o motivo da alteração manual do rateio.'}q('[data-review-allocation-reason]')?.focus();return}
    item.allocations=draft.map(entry=>({...entry,
      requestedCents:item.type==='expense'&&item.decision==='pending'?entry.currentCents:entry.requestedCents,
      approvedCents:item.type==='km'?entry.currentCents:item.decision==='pending'?0:entry.currentCents,
      currentCents:entry.currentCents,status:changed?'adjusted':entry.status,
      percent:total?entry.currentCents/total*100:0,motive:changed?reason:entry.motive}));
    rateioDraft.delete(item.id);logEvent('allocation','Rateio de '+item.description+' alterado. Motivo: '+(reason||'sem alteração manual.'));render();
  }
  function adjustAllocations(item,target){
    if(item.type==='km')return;
    const newLines=distribute(target,item.allocations.map(line=>line.client));
    item.allocations=item.allocations.map((line,index)=>({...line,currentCents:newLines[index].currentCents,
      approvedCents:item.decision==='pending'?0:newLines[index].currentCents,percent:newLines[index].percent}));
    rateioDraft.delete(item.id);
  }
  function decisionValue(){return centsFromInput(q('[data-review-approved]')?.value)}
  function saveItemDecision(item,mode){
    if(review.remote)return live('value',item,{value:mode==='approve-item'?item.requestedCents:decisionValue()});
    const value=decisionValue(),reason=q('[data-review-decision-reason]')?.value.trim()||'';
    if(!Number.isFinite(value)||value<0||value>item.requestedCents){setFeedback('O valor deve ficar entre R$ 0,00 e o valor solicitado.',true);return}
    if(mode==='approve-item'&&value!==item.requestedCents){setFeedback('Para um valor diferente do solicitado, use Salvar valor aprovado.',true);return}
    if(mode==='save-partial'&&value===0){setFeedback('Use Remover do reembolso para registrar valor aprovado zero com justificativa.',true);return}
    const previous=item.approvedCents;
    item.approvedCents=value;item.removedCents=Math.max(0,item.requestedCents-value);item.decision=value===item.requestedCents?'approved':'partial';item.status=value===item.requestedCents?'Aprovado integralmente':'Aprovado parcialmente';item.reason=reason;
    adjustAllocations(item,value);
    logEvent('value',(item.type==='km'?'Quilometragem':'Despesa')+' '+item.description+' · aprovado '+amount(value)+' (antes '+amount(previous||0)+').'+(reason?' Motivo: '+reason:''));render();
  }
  function setFeedback(message,isError=false){const node=q('[data-review-feedback]');if(node){node.textContent=message;node.classList.toggle('is-error',isError)}else{feedback=message;render()}}
  function removeItem(item,reason){
    if(review.remote)return live('rejeitar',item,{motivo_rejeicao:reason});
    item.decision='removed';item.approvedCents=0;item.removedCents=item.requestedCents;item.status='Removido do reembolso';item.reason=reason;
    if(item.type==='expense')item.allocations.forEach(line=>{line.currentCents=0;line.approvedCents=0;line.percent=0});
    logEvent('itemRemoved',item.description+' removido do reembolso. Motivo: '+reason);selectedItemId=item.id;actionMode='';render();
  }
  function showReason(mode,trigger){actionMode=mode;entryFocus=trigger;render();const dialog=q('[data-review-reason-dialog]');dialog?.showModal();dialog?.querySelector('textarea')?.focus()}
  function finalizeReport(mode,reason=''){
    if(review.remote)return live({'approve-report':'approve','request-adjustment':'adjust','reject-report':'reject'}[mode],null,{reason});
    if(mode==='approve-report'){
      const t=totals();if(t.undecided||t.approved<=0){feedback='Resolva os lançamentos sem decisão e informe um valor aprovado antes de concluir.';render();return}
      review.reportStatus='Aprovado';logEvent('approved','Relatório aprovado na simulação local. Total aprovado '+amount(t.approved)+'.');onStatusChange?.(currentId,'Aprovado');onBack?.();return;
    }
    if(mode==='request-adjustment'){review.reportStatus='Ajuste pendente';logEvent('adjustment','Financeiro solicitou correções: '+reason);onStatusChange?.(currentId,'Ajuste pendente');onBack?.();return}
    if(mode==='reject-report'){review.reportStatus='Rejeitado';logEvent('rejected','Relatório rejeitado definitivamente: '+reason);onStatusChange?.(currentId,'Rejeitado');onBack?.()}
  }
  function documentPreview(){
    const item=selectedItem();if(!item?.attachment)return;
    const src=item.attachment.type==='image'?makeSvgReceipt(item,record.id):'';
    const dialog=q('[data-review-document-dialog]');if(!dialog)return;
    dialog.innerHTML='<header><strong>'+escapeHTML(item.attachment.name)+'</strong><button type="button" class="icon-button" data-review-action="close-document" aria-label="Fechar comprovante">'+iconHTML('x')+'</button></header><div>'+(item.attachment.type==='image'?'<img src="'+src+'" alt="Comprovante fictício ampliado">':fakePdfMarkup(item,record.id))+'</div>';
    icons?.();dialog.showModal();
  }
  function click(event){
    const actionButton=event.target.closest('[data-review-action]');
    if(actionButton){
      const action=actionButton.dataset.reviewAction,item=selectedItem();
      if(action==='back'){onBack?.();return}
      if(action==='collapse-list'){listCollapsed=!listCollapsed;render();return}
      if(action==='expand-list'){listCollapsed=false;render();return}
      if(action==='history'){drawerOpen=true;render();q('[data-review-history] button[data-review-action="close-history"]')?.focus();return}
      if(action==='close-history'){drawerOpen=false;render();q('[data-review-action="history"]')?.focus();return}
      if(action==='toggle-notices'){showAllNotices=!showAllNotices;render();q('[data-review-action="toggle-notices"]')?.focus();return}
      if(action==='select-previous'||action==='select-next'){const items=getItems(),index=items.findIndex(row=>row.id===selectedItemId),next=items[index+(action==='select-next'?1:-1)];if(next)selectItem(next.id);return}
      if(action==='approve-item'||action==='save-partial'){if(item)saveItemDecision(item,action);return}
      if(action==='remove-item'){if(item)showReason('remove-item',actionButton);return}
      if(action==='restore-item'&&item){if(review.remote)return live('restaurar',item);item.decision='pending';item.approvedCents=null;item.removedCents=0;item.status='Aguardando decisão';item.reason='';adjustAllocations(item,item.requestedCents);logEvent('itemRestored',item.description+' reativado para conferência.');render();return}
      if(action==='save-allocation'&&item){saveAllocation(item);return}
      if(action==='request-adjustment'||action==='reject-report'){showReason(action,actionButton);return}
      if(action==='approve-report'){finalizeReport(action);return}
      if(action==='enlarge-document'){documentPreview();return}
      if(action==='close-document'){q('[data-review-document-dialog]')?.close();return}
      if(action==='close-reason'){q('[data-review-reason-dialog]')?.close();actionMode='';return}
    }
    const clientStep=event.target.closest('[data-review-client-step]');if(clientStep){
      const count=review.clients.length,step=Number(clientStep.dataset.reviewClientStep);
      if(count<2)return;
      clientCursor=(clientCursor+step+count)%count;clientStepDirection=Math.sign(step);
      const current=q('.review-client-distribution');if(current)current.outerHTML=distributionMarkup();
      clientStepDirection=0;
      q('[data-review-client-step="'+step+'"]')?.focus({preventScroll:true});
      return;
    }
    const clientFilter=event.target.closest('[data-review-client-filter]');if(clientFilter){const client=review.clients[Math.min(clientCursor,review.clients.length-1)]||'';review.selectedClient=clientFilter.dataset.reviewClientFilter==='clear'?'':client;const visible=getItems().filter(item=>!review.selectedClient||item.allocations.some(line=>line.client===review.selectedClient));if(!visible.some(item=>item.id===selectedItemId))selectedItemId=visible[0]?.id||'';render();return}
    const client=event.target.closest('[data-review-client]');if(client){
      review.selectedClient=client.dataset.reviewClient;
      const visible=getItems().filter(item=>!review.selectedClient||item.allocations.some(line=>line.client===review.selectedClient));
      if(!visible.some(item=>item.id===selectedItemId))selectedItemId=visible[0]?.id||'';
      render();return;
    }
    const tab=event.target.closest('[data-review-tab]');if(tab){setTab(tab.dataset.reviewTab);return}
    const alert=event.target.closest('[data-review-alert]');if(alert){setTab(alert.dataset.reviewTabTarget);selectItem(alert.dataset.reviewAlert,alert.dataset.reviewTabTarget==='km'?'km':'expense');q('.review-station-wrap')?.scrollIntoView({behavior:motion()?'smooth':'instant',block:'start'});return}
    const select=event.target.closest('[data-review-select]');if(select){selectItem(select.dataset.reviewSelect,select.dataset.reviewKind);return}
  }
  function input(event){
    const target=event.target;
    if(target.matches('[data-review-search]')){search=target.value;renderList();return}
    const allocation=target.closest('[data-review-allocation]');if(allocation){const item=selectedItem();if(!item)return;const draft=rateioDraft.get(item.id)||item.allocations.map(entry=>({...entry,currentCents:entry.currentCents??entry.requestedCents}));const entry=draft.find(row=>row.client===allocation.dataset.reviewAllocation);const cents=centsFromInput(allocation.value);if(entry&&Number.isFinite(cents)){entry.currentCents=cents;entry.percent=itemTotal(item)?cents/itemTotal(item)*100:0;rateioDraft.set(item.id,draft);const sum=q('[data-review-allocation-sum]');if(sum)sum.textContent='Σ '+amount(draft.reduce((value,line)=>value+line.currentCents,0))+' / '+amount(itemTotal(item));q('[data-review-allocation-error]')?.setAttribute('hidden','')}return}
  }
  function submit(event){
    if(!event.target.matches('[data-review-reason-form]'))return;
    event.preventDefault();const reason=new FormData(event.target).get('reason')?.toString().trim()||'';if(!reason){event.target.elements.reason.focus();return}
    const mode=actionMode,item=selectedItem();q('[data-review-reason-dialog]')?.close();
    if(mode==='remove-item'&&item)removeItem(item,reason);else finalizeReport(mode,reason);
  }
  function keydown(event){
    if(event.key==='Escape'&&drawerOpen){drawerOpen=false;render();q('[data-review-action="history"]')?.focus();return}
    if(!['ArrowDown','ArrowUp'].includes(event.key))return;
    const current=event.target.closest('[data-review-select]');if(!current)return;
    event.preventDefault();const buttons=qa('[data-review-select]'),index=buttons.indexOf(current),next=buttons[index+(event.key==='ArrowDown'?1:-1)];next?.focus();
  }
  function init(){root.addEventListener('click',click);root.addEventListener('input',input);root.addEventListener('submit',submit);root.addEventListener('keydown',keydown)}
  let liveBusy=false,loadToken=0;
  function refreshLiveMarkup(item){
    const a=review.actions;
    q('.review-report-number').textContent=record.identifier;
    q('.review-intro-strip span').textContent='Homologação · Decisões gravadas no ERP isolado';
    q('.review-workspace-footer span').textContent='Dados da homologação';
    q('.review-workspace-footer span:last-child').textContent='Beneficiário: '+(record.beneficiary||'Não informado');
    q('.review-beneficiary-hero strong').textContent=record.beneficiary||'Não informado';
    q('.review-balance-hero strong').textContent='Em conferência';
    q('.review-balance-hero small').textContent='O saldo definitivo é registrado na finalização.';
    q('.review-balance-status').textContent='Acerto ainda não finalizado';
    q('.review-client-footer small')?.remove();
    q('.review-history-drawer > p').textContent=record.identifier+' · Histórico oficial';
    q('.review-notice-empty')?.replaceChildren('Sem avisos financeiros neste recorte.');
    const station=q('.review-km-station');
    if(station){
      station.querySelector('.review-item-heading p').textContent=formatDate(item.date)+' · '+item.km.toLocaleString('pt-BR')+' km';
      const fields=station.querySelectorAll('.review-item-value-grid > div:nth-child(2) span,.review-item-value-grid > div:nth-child(2) small');
      if(fields[0])fields[0].textContent='Cobrança contratual';
      if(fields[1])fields[1].textContent='';
      station.querySelector('.review-km-data small')?.remove();
    }
    const controls={'request-adjustment':a.adjust,'reject-report':a.reject,'approve-report':a.approve,
      'approve-item':a.values&&item?.type==='expense','save-partial':a.values&&item?.type==='expense',
      'remove-item':a.items,'restore-item':a.items,'save-allocation':a.allocate};
    for(const [key,allowed] of Object.entries(controls))for(const button of qa('[data-review-action="'+key+'"]')){
      button.hidden=!allowed;button.disabled=!allowed||liveBusy;button.removeAttribute('title');
    }
    for(const input of qa('[data-review-allocation],[data-review-allocation-reason]'))input.disabled=!a.allocate;
    for(const input of qa('[data-review-approved],[data-review-decision-reason]'))input.disabled=!a.values||item?.type!=='expense';
    const allocation=q('[data-review-action=save-allocation]');if(allocation)allocation.textContent='Salvar rateio';
    const confirmation=q('[data-review-reason-form] button[type=submit]');if(confirmation)confirmation.textContent='Confirmar';
    q('[data-review-reason-form] > p').textContent='Informe o motivo para registrar a ação no histórico.';
    const status=q('[data-review-feedback]');if(status)status.textContent=feedback;
    if(!status&&feedback)q('.review-station-toolbar').insertAdjacentHTML('afterend','<p role="status" data-review-feedback>'+escapeHTML(feedback)+'</p>');
  }
  async function live(action,item,data={}){
    if(liveBusy)return;
    if(action==='value'&&!Number.isFinite(data.value))return setFeedback('Informe um valor válido.',true);
    const token=loadToken;
    liveBusy=true;
    try{
      await during(q('.review-workspace')||root,'Salvando decisão financeira',()=>remote.mutate(currentId,review.urls,action,item,data));
      if(token!==loadToken)return;
      if(!item){onStatusChange?.(currentId,action);onBack?.();return;}
      const loaded=await remote.load(currentId);
      if(token!==loadToken)return;
      const tab=review.activeTab,selectedClient=review.selectedClient;
      ({record,review}=loaded);review.activeTab=tab;review.selectedClient=selectedClient;
      rateioDraft.clear();feedback='Alteração confirmada pelo servidor.';render();
    }catch(error){if(token===loadToken)setFeedback(error.message,true);}
    finally{liveBusy=false;if(token===loadToken&&review?.remote)refreshLiveMarkup(selectedItem());}
  }
  return {
    async showRemote(id){
      if(!remote)return;
      const token=++loadToken;
      if(!root.dataset.reviewReady){init();root.dataset.reviewReady='true';}
      root.hidden=false;root.innerHTML='<p role="status">Consultando conferência…</p>';
      try{
        const loaded=await during(root,'Consultando conferência',()=>remote.load(id),'workspace');
        if(token!==loadToken)return;
        ({record,review}=loaded);currentId=id;search='';feedback='';drawerOpen=false;listCollapsed=false;
        rateioDraft.clear();clientCursor=0;selectedItemId=review.expenses[0]?.id||review.routes[0]?.id||'';
        if(!review.expenses.length)review.activeTab='km';render();
      }catch(error){if(token===loadToken)root.innerHTML='<p role="alert">'+escapeHTML(error.message)+'</p><button type="button" class="button" data-review-action="back">Voltar</button>';}
    },
    show(id,trigger){if(!root.dataset.reviewReady){init();root.dataset.reviewReady='true'}if(!loadReview(id))return false;entryFocus=trigger;drawerOpen=false;listCollapsed=false;root.hidden=false;render();q('h1')?.focus({preventScroll:true});return true},
    hide(){loadToken++;drawerOpen=false;if(root)root.hidden=true},
    reset(id){storage.set(storageKey(id),null)},
  };
}
