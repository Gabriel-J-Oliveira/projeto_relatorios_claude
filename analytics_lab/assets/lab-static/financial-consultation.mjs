import {loadingProof} from './liquid-pulse.mjs';
import {confirmedRoutesMarkup} from './confirmed-routes.mjs';

const scenarios=new Map([
  [1479,{kind:'integral',expenseCount:4,routeCount:1}],
  [1477,{kind:'adjustments',expenseCount:9,routeCount:3}],
  [1475,{kind:'multi-client',expenseCount:9,routeCount:2}],
  [1473,{kind:'volume',expenseCount:24,routeCount:5}],
  [1471,{kind:'internal',expenseCount:7,routeCount:2}],
  [1469,{kind:'rejected',expenseCount:5,routeCount:2}],
]);
// Frozen, illustrative LineStrings for the Lab. Never derive reimbursement or distances from these coordinates.
const routeExamples=new Map([
  [1475,[
    ['Iracema · RR','Mucajaí · RR',[[-62.4492,2.1738],[-62.39,2.19],[-62.33,2.26],[-62.25,2.27],[-62.19,2.32],[-62.16,2.42],[-62.07,2.48],[-61.9548,2.5285]]],
    ['Mucajaí · RR','Iracema · RR',[[-61.9548,2.5285],[-62.01,2.43],[-62.085,2.36],[-62.1,2.27],[-62.19,2.22],[-62.29,2.205],[-62.36,2.14],[-62.4492,2.1738]]],
  ]],
  [1477,[
    ['Currais Novos · RN','Caicó · RN',[[-36.4395,-6.2422],[-36.5,-6.32],[-36.61,-6.39],[-36.67,-6.405],[-36.8,-6.37],[-36.88,-6.43],[-36.99,-6.44],[-37.0458,-6.4625]]],
    ['Caicó · RN','Jucurutu · RN',[[-37.0458,-6.4625],[-37.12,-6.37],[-37.08,-6.29],[-37.09,-6.17],[-37.025,-6.11],[-37.0153,-6.0224]]],
    ['Jucurutu · RN','Currais Novos · RN',[[-37.0153,-6.0224],[-36.92,-5.99],[-36.85,-6.03],[-36.69,-6.05],[-36.61,-6.14],[-36.52,-6.15],[-36.4395,-6.2422]]],
  ]],
  [1471,[
    ['Petrolina · PE','Bom Conselho · PE',[[-40.5839,-9.0532],[-40.14,-8.89],[-39.33,-8.81],[-39.01,-8.67],[-38.2,-8.74],[-37.64,-8.96],[-36.6901,-9.1761]]],
    ['Bom Conselho · PE','Petrolina · PE',[[-36.6901,-9.1761],[-37.16,-9.19],[-37.66,-9.12],[-38.17,-8.9],[-38.76,-8.97],[-39.5,-9.08],[-40.11,-9.03],[-40.5839,-9.0532]]],
  ]],
  [1479,[
    ['Cruzeiro do Sul · AC','Sena Madureira · AC',[[-72.7888,-7.9566],[-72.48,-7.78],[-72.15,-7.87],[-71.71,-8.12],[-71.39,-8.26],[-70.86,-8.9],[-70.5,-9.02],[-69.77,-9.4],[-69.4204,-9.7691]]],
  ]],
]);
const categories=['Hospedagem','Alimentação','Pedágio','Transporte','Estacionamento','Outras despesas'];
const vendors={Hospedagem:'Hotel Araucária',Alimentação:'Restaurante Central',Pedágio:'Concessionária Via Sul',Transporte:'Mobilidade Urbana',Estacionamento:'Garagem Centro','Outras despesas':'Material de apoio'};
const moneyFormat=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const numberFormat=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const unavailable='Não informado';
const numeric=value=>value!=null&&value!==''&&Number.isFinite(Number(value));
const money=value=>numeric(value)?moneyFormat.format(Number(value)/100):unavailable;
const unit=(value,suffix)=>numeric(value)?numberFormat.format(Number(value))+suffix:unavailable;
const rateFormat=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:4});
const rateLabel=value=>numeric(value)?rateFormat.format(Number(value))+'/km':unavailable;
const dateLabel=value=>{
  if(!value)return unavailable;
  const text=String(value);
  if(!/^\d{4}-\d{2}-\d{2}/.test(text))return text;
  if(text.length===10)return text.slice(8)+'/'+text.slice(5,7)+'/'+text.slice(0,4);
  const date=new Date(text);
  return Number.isNaN(date.getTime())?unavailable:
    date.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
};
const localHref=value=>typeof value==='string'&&/^\/(?![/\\])/.test(value)&&!/[\\\s]/.test(value)?value:'';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const iconMarkup=name=>'<i data-lucide="'+name+'" aria-hidden="true"></i>';
const centsSplit=(total,count)=>{
  if(!count)return[];
  const share=Math.floor(total/count),parts=Array(count).fill(share);
  parts[parts.length-1]+=total-share*count;
  return parts;
};
const splitBudget=(total,count)=>{
  if(!count)return[];
  const parts=Array.from({length:count},(_,index)=>Math.floor(total/count));
  parts[parts.length-1]+=total-parts.reduce((sum,value)=>sum+value,0);
  return parts;
};

function makeFinalData(record){
  if(!['Aprovado','Rejeitado'].includes(record.status))return null;
  const km=Math.max(0,Number(record.km)||0);
  const config=scenarios.get(Number(record.id))||{
    kind:record.status==='Rejeitado'?'rejected':'integral',
    expenseCount:Math.max(1,Math.min(record.items?.length||4,24)),
    routeCount:Math.min(5,Math.ceil(km/200)),
  };
  const clients=[...new Set(record.clients||[record.client])].filter(Boolean);
  const kind=config.kind,volume=kind==='volume',internalKm=kind==='internal'?Math.min(18,km):0;
  const kmRequested=Math.round(km*135),expenseRequested=Math.max(0,(Number(record.total)||0)-kmRequested);
  const expenseParts=splitBudget(expenseRequested,config.expenseCount);
  const sourceItems=record.items||[];
  const expenses=expenseParts.map((requested,index)=>{
    const source=sourceItems[index%Math.max(sourceItems.length,1)]||{};
    const category=kind==='adjustments'&&index<3?'Hospedagem':categories[index%categories.length];
    const payer=record.refund==='Não reembolsável'||index%5===4?'Empresa':'Técnico';
    const isRejected=kind==='rejected'||(kind==='adjustments'&&index===4)||(volume&&index===12);
    const isPartial=!isRejected&&((kind==='adjustments'&&index===1)||(volume&&index===3));
    const approved=isRejected?0:isPartial?Math.max(0,Math.round(requested*.72)):requested;
    const linked=clients.length>1&&index%4===3?[clients[index%clients.length]]:clients;
    const allocated=linked.length?centsSplit(requested,linked.length):[];
    const approvedShares=linked.length?centsSplit(approved,linked.length):[];
    const attachmentNames=[(index%3?'nota':'recibo')+'-'+record.id+'-'+(index+1)+(index%3?'.pdf':'.jpg')];
    const policy=category==='Hospedagem'?18000:category==='Alimentação'?9500:null;
    const decisionReason=isRejected?'Despesa não aprovada na conferência demonstrativa.':isPartial?'Redução simulada para demonstrar uma aprovação parcial; não representa política real.':'';
    return {id:'expense-'+(index+1),date:source.date||record.date,category,description:(vendors[category]||category)+' · '+(index+1),requested,approved,removed:requested-approved,
      status:isRejected?'Rejeitada':isPartial?'Aprovada parcialmente':'Aprovada integralmente',reason:decisionReason,observation:index%5===0?'Observação financeira demonstrativa: documentação conferida.':'',payer,
      policy,policyLabel:category==='Hospedagem'?'Limite de diária simulado':category==='Alimentação'?'Referência por lançamento simulada':'Sem política demonstrada',clients:linked,
      attachments:attachmentNames.map((name,fileIndex)=>({name,mime:name.toLowerCase().endsWith('.pdf')?'PDF':'Imagem',size:74000+index*3900+fileIndex*12000})) ,
      allocations:linked.map((client,clientIndex)=>({client,requested:allocated[clientIndex],approved:approvedShares[clientIndex],percent:requested?allocated[clientIndex]/requested*100:0}))};
  });
  const routeParts=centsSplit(Math.round(Math.max(0,km-internalKm)*100),config.routeCount).map(value=>value/100);
  const places=(record.cities||[]).length?record.cities:['Cascavel - PR','Curitiba - PR','Londrina - PR'];
  const routes=routeParts.map((distance,index)=>{
    const linked=clients.length>1&&index%2===1?[clients[(index+1)%clients.length]]:clients;
    const rejected=kind==='rejected'||(kind==='adjustments'&&index===2);
    const partial=!rejected&&volume&&index===2;
    const reimbursement=Math.round(distance*135),approved=rejected?0:partial?Math.round(reimbursement*.8):reimbursement;
    const allocations=linked.map((client,clientIndex)=>{
      const rate=record.refund==='Não reembolsável'?1.35:1.75+(clientIndex*.2);
      return {client,km:distance,rate,charge:Math.round(distance*rate*100)};
    });
    const originCity=places[index%places.length],destinationCity=places[(index+1)%places.length];
    const [origin,destination,coordinates]=routeExamples.get(record.id)?.[index]||[];
    return {id:'route-'+(index+1),ordem:index+1,date:record.date,
      origin:origin||(places.length>1?originCity:'Ponto A · '+originCity),
      destination:destination||(places.length>1?destinationCity:'Ponto B · '+destinationCity),km:distance,
      rota_geojson:coordinates?{type:'LineString',coordinates}:null,
      reimbursement,approved,removed:reimbursement-approved,status:rejected?'Rejeitado':partial?'Aprovado parcialmente':'Aprovado integralmente',
      reason:rejected?'Trecho não aprovado na conferência demonstrativa.':partial?'Ajuste demonstrativo do reembolso de quilometragem.':'',clients:linked,allocations};
  });
  const advance=record.refund==='Não reembolsável'?0:record.id===1477?5000:record.id===1473?12500:0;
  const internalReimbursement=Math.round(internalKm*135),internalApproved=internalKm?internalReimbursement:0;
  const internalObservation=internalKm?'Deslocamento interno consolidado · cenário demonstrativo.':'';
  const finalDate=new Date(new Date((record.end||record.date)+'T12:00:00').getTime()+2*86400000).toISOString().slice(0,10);
  const histories=[
    {title:record.status==='Aprovado'?'Relatório aprovado':'Relatório rejeitado',date:finalDate,author:'Financeiro · simulação',description:record.status==='Aprovado'?'Conferência final concluída no cenário de homologação.':'Decisão final registrada no cenário de homologação.'},
    {title:'Valores conferidos',date:record.end,author:'Financeiro · simulação',description:'Itens, políticas, rateios e comprovantes revisados.'},
    {title:'Enviado para conferência',date:record.date,author:'Técnico responsável · simulação',description:'Relatório fictício encaminhado para análise financeira.'},
  ];
  const clientSummaries=new Map(clients.map(client=>[client,{client,requested:0,approved:0,removed:0,expenseRequested:0,expenseApproved:0,km:0,kmReimbursement:0,kmCharge:0,expenses:[],routes:[],internalKm:0,internalReimbursement:0}]))
  for(const item of expenses)for(const allocation of item.allocations){
    const summary=clientSummaries.get(allocation.client);if(!summary)continue;
    summary.requested+=allocation.requested;summary.approved+=allocation.approved;summary.removed+=allocation.requested-allocation.approved;
    summary.expenseRequested+=allocation.requested;summary.expenseApproved+=allocation.approved;summary.expenses.push({item,allocation});
  }
  for(const route of routes){
    const reimbursementShares=centsSplit(route.reimbursement,route.clients.length),approvedShares=centsSplit(route.approved,route.clients.length);
    const kmShares=centsSplit(Math.round(route.km*100),route.clients.length).map(value=>value/100);
    route.clients.forEach((client,index)=>{
      const summary=clientSummaries.get(client);if(!summary)return;
      const req=reimbursementShares[index]||0,app=approvedShares[index]||0;
      summary.requested+=req;summary.approved+=app;summary.removed+=req-app;summary.km+=kmShares[index]||0;summary.kmReimbursement+=app;summary.routes.push({route,requested:req,approved:app});
    });
    for(const allocation of route.allocations){const summary=clientSummaries.get(allocation.client);if(summary)summary.kmCharge+=allocation.charge;}
  }
  const internalShares=centsSplit(internalReimbursement,clients.length),internalKmShares=centsSplit(Math.round(internalKm*100),clients.length).map(value=>value/100);
  clients.forEach((client,index)=>{
    const summary=clientSummaries.get(client);if(!summary)return;
    const requestedShare=internalShares[index]||0;
    summary.requested+=requestedShare;summary.approved+=requestedShare;summary.km+=internalKmShares[index]||0;
    summary.kmReimbursement+=requestedShare;summary.internalKm=internalKmShares[index]||0;summary.internalReimbursement=requestedShare;
  });
  const requested=expenses.reduce((sum,item)=>sum+item.requested,0)+routes.reduce((sum,route)=>sum+route.reimbursement,0)+internalReimbursement;
  const approved=expenses.reduce((sum,item)=>sum+item.approved,0)+routes.reduce((sum,route)=>sum+route.approved,0)+internalApproved;
  const removed=requested-approved;
  const reimbursableExpense=expenses.filter(item=>item.payer==='Técnico').reduce((sum,item)=>sum+item.approved,0);
  const balance=record.refund==='Não reembolsável'?0:reimbursableExpense+routes.reduce((sum,route)=>sum+route.approved,0)+internalApproved-advance;
  const approvedExpenses=expenses.reduce((sum,item)=>sum+item.approved,0);
  const kmCharges=routes.reduce((sum,route)=>sum+route.allocations.reduce((subtotal,line)=>subtotal+line.charge,0),0);
  return {approvedExpenses,approvedKm:approved-approvedExpenses,reimbursableExpense,internalApproved,kmCharges,
    config,kind,clients,expenses,routes,clientSummaries:[...clientSummaries.values()],requested,approved,removed,advance,balance,internalKm,internalObservation,
    finalDate,histories};
}

export function createFinancialConsultation({root,getRecords,icon=iconMarkup,icons,motion=()=>false,onBack,onReopen,getMesh,getGeo}){
  let record=null,data=null,clientIndex=0,expandedItem='',expandedClient='',integrated=false,documents=[],reopen=null;
  const q=(selector,scope=root)=>scope.querySelector(selector);
  const internal=()=>record.refundCode==='nao_reembolsavel'||record.refund==='Não reembolsável';
  const rejected=()=>record.status==='Rejeitado';
  const countText=(n,one,many)=>n+' '+(n===1?one:many);
  const list=values=>esc(values?.join(' · ')||'Não informado');
  const pair=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const initials=name=>esc(name.split(/\s+/).map(word=>word[0]).slice(0,2).join(''));
  const billingLabel=()=>rejected()||internal()?'Referência contratual de KM':'KM a cobrar dos clientes';
  const numberLabel=()=>esc(record.identifier||(integrated?unavailable:'RV-'+String(record.id).padStart(4,'0')));
  const mapGeometry=route=>route.rota_geojson?.geometry||route.rota_geojson;
  const isAdjusted=item=>item.removed>0||item.status==='Ajustado'||/^Rejeitad/.test(item.status||'');
  const mappedRoutes=()=>data.routes.filter(route=>{
    const geometry=mapGeometry(route);
    return geometry?.type==='LineString'&&Array.isArray(geometry.coordinates)&&geometry.coordinates.length>1&&
      geometry.coordinates.every(point=>Array.isArray(point)&&Number.isFinite(point[0])&&Number.isFinite(point[1])&&
        Math.abs(point[0])<=180&&Math.abs(point[1])<=90);
  });
  const notice=()=>rejected()?'A rejeição não libera repasse.':'O valor aprovado é o custo do relatório.';
  const expenseIcons=['bed-double','utensils','tickets','car','square-parking','package'];
  let adjustmentsOnly=false;

  function statement(){
    const paidByCompany=numeric(data.approvedExpenses)&&numeric(data.reimbursableExpense)?data.approvedExpenses-data.reimbursableExpense:null;
    const person=!integrated&&internal()?record.company:record.beneficiary;
    const noReimbursement=!integrated&&internal();
    const label=rejected()?'Repasse não autorizado':noReimbursement?'Custo interno aprovado':!numeric(data.balance)?'Saldo do acerto':data.balance<0?'A devolver à empresa':data.balance>0?'A repassar ao técnico':'Sem saldo a repassar';
    const settlement=rejected()?'Sem liberação de pagamento':noReimbursement?'Sem reembolso':money(numeric(data.balance)?Math.abs(data.balance):null);
    const share=data.requested>0&&numeric(data.approved)?data.approved/data.requested:null;
    const metric=(glyph,title,value,note)=>`<article><span>${icon(glyph)}${title}</span><strong>${value}</strong><small>${note}</small></article>`;
    return `<section class="fc-summary-panel" aria-label="Demonstrativo financeiro">
      <div class="fc-approved-block">
        <svg class="fc-engraving" viewBox="0 0 600 260" preserveAspectRatio="none" aria-hidden="true">
          ${Array.from({length:32},(_,i)=>`<path d="M -10 ${180+i*4} C 230 ${380+i*3} 375 ${62+i*9} 462 ${130+i*5} S 600 ${-30+i*7} 640 ${-95+i*5}"/>`).join('')}
        </svg>
        <span>${icon(rejected()?'circle-x':'badge-check')} Valor final aprovado</span>
        <strong>${money(data.approved)}</strong>
        <small>${share===null?(data.requested===0?'Sem valor solicitado':unavailable):unit(share*100,'% do valor solicitado')}</small>
        ${share===null?'':`<div class="fc-ruler" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,share*100))}%"></i></div>`}
        <div class="fc-statement-deltas"><span>Solicitado <b>${money(data.requested)}</b></span><span>Removido <b>${money(data.removed)}</b></span></div>
      </div>
      <aside class="fc-settlement">
        <div class="fc-payee"><span>${person?initials(person):icon('user')}</span><div><small>${noReimbursement?'Empresa responsável':'Beneficiário do reembolso'}</small><h2>${esc(person||unavailable)}</h2></div></div>
        <span class="fc-kicker">${label.toUpperCase()}</span>
        <strong class="${rejected()||noReimbursement||!numeric(data.balance)?'is-text':''}">${settlement}</strong>
        <div class="fc-settlement-breakdown">
          <div>Despesas pagas pelo técnico <b>${money(data.reimbursableExpense)}</b></div>
          <div class="fc-company">Despesas da empresa · fora do repasse <b>${money(paidByCompany)}</b></div>
          <div>${noReimbursement?'KM da empresa':'KM a ressarcir'} <b>${money(data.approvedKm)}</b></div>
          <div>Adiantamento recebido <b>${data.advance?'− ':''}${money(data.advance)}</b></div>
        </div>
      </aside>
      <div class="fc-statement-metrics">
        ${metric('receipt-text','Despesas aprovadas',money(data.approvedExpenses),countText(data.expenses.length,'despesa apresentada','despesas apresentadas'))}
        ${metric('route','Distância percorrida',unit(record.km,' km'),countText(data.routes.length,'trecho','trechos')+(Number(data.internalKm)>0?' + '+unit(data.internalKm,' km internos'):''))}
        ${metric('car',noReimbursement?'Custo interno de KM':'KM aprovado ao técnico',money(data.approvedKm),'Incluído no total aprovado')}
        ${metric('building-2',billingLabel(),money(data.kmCharges),rejected()||internal()?'Não indica faturamento':'Valor contratual registrado · fora do acerto')}
      </div>
    </section>`;
  }

  function clientSlide(){
    const c=data.clientSummaries[clientIndex];
    if(!c)return '<p>Nenhum cliente vinculado.</p>';
    const share=data.approved>0&&numeric(c.approved)?c.approved/data.approved:null;
    return `<h2>${esc(c.client||unavailable)}</h2>
      <div class="fc-share"><strong>${money(c.approved)}</strong><span>${share===null?'':unit(share*100,'% do aprovado')}</span></div>
      ${share===null?'':`<div class="fc-ruler"><i style="width:${Math.max(0,Math.min(100,share*100))}%"></i></div>`}
      <dl>${pair('Total solicitado',money(c.requested))}${pair('Removido',money(c.removed))}
        ${pair('Despesas solicitadas',money(c.expenseRequested))}${pair(integrated?'Despesas aprovadas nos rateios':'Despesas aprovadas',money(c.expenseApproved))}
        ${pair('Distância atribuída',unit(c.km,' km'))}
        ${pair('Reembolso de KM',money(c.kmReimbursement))}
        ${pair(integrated?'KM contratual solicitado':billingLabel(),money(c.kmCharge))}</dl>
      <p><small>Motivo do atendimento</small>${esc(c.purpose||(!integrated&&(record.clientPurposes?.[c.client]||record.purpose))||unavailable)}</p>`;
  }

  function clientMarkup(){
    const total=data.clientSummaries.length;
    const arrow=(step,name,glyph)=>`<button type="button" class="icon-button" data-fc-action="client-${step}" aria-label="${name}" ${total<2?'disabled':''}>${icon(glyph)}</button>`;
    return `<section class="fc-client-panel">
      <header><span class="fc-kicker">Extrato por cliente</span><nav aria-label="Clientes">
        ${arrow('prev','Cliente anterior','chevron-left')}<span>${total?clientIndex+1:0} / ${total}</span>${arrow('next','Próximo cliente','chevron-right')}
      </nav></header>
      <div class="fc-slide" aria-live="polite" aria-atomic="true">${clientSlide()}</div>
      ${total?`<button type="button" class="fc-link" data-fc-action="origins">Ver composição do rateio ${icon('arrow-down-right')}</button>`:''}
    </section>`;
  }

  function attendance(){
    const group=(glyph,title,values)=>`<div class="fc-facts">
      <h3>${icon(glyph)}${title}</h3><dl>${values}</dl></div>`;
    return `<section class="fc-attendance" aria-labelledby="fc-attendance-title">
      <header><h2 id="fc-attendance-title">${icon('clipboard-list')} Dados do atendimento</h2></header>
      <div class="fc-facts-body">
        <div class="fc-place">${icon('map-pin')}<div><strong>${list(record.cities)}</strong>
          <small>${esc(dateLabel(record.date))} a ${esc(dateLabel(record.end))}</small></div></div>
        <p><small>Motivo do atendimento</small>${esc(record.purpose||'Não informado')}</p>
        ${group('users-round','Equipe e clientes',
          pair('Empresa',esc(record.company||unavailable))+pair('Responsável',esc(record.tech||unavailable))+
          pair('Participantes',list(record.team))+pair('Clientes',list(data.clients)))}
        ${group('layers','Classificação',
          pair('Tipo',esc(record.type||unavailable))+pair('Modalidade',esc(record.refund||unavailable))+
          pair('Categorias',list([...new Set(data.expenses.map(item=>item.category).filter(Boolean))])))}
        ${record.observation?`<p><small>Observações</small>${esc(record.observation)}</p>`:''}
      </div>
    </section>`;
  }

  function proofLinks(attachments,itemId){
    return (attachments||[]).map((file,i)=>{
      if(!file)return '';
      const type=file.mime==='application/pdf'?'PDF':file.mime?.startsWith('image/')?'Imagem':file.mime;
      const meta=[type,numeric(file.size)?unit(file.size/1024,' KB'):''].filter(Boolean).join(' · ');
      if(integrated&&!localHref(file.preview))return '';
      return `<button type="button" class="fc-file" data-fc-action="proof" data-item="${esc(itemId)}" data-file="${i}">
        ${icon(type==='PDF'?'file-text':'paperclip')}<span>${esc(file.name)}<small>${esc(meta)}</small></span>${icon('maximize-2')}</button>`;
    }).join('');
  }

  function itemDetails(item){
    return `<div class="fc-item-details"><section class="fc-nested-allocation"><h4>Rateio por cliente</h4>
      <div class="fc-split"><span>Cliente</span><span>Parcela</span><span>Solicitado</span><span>Aprovado</span></div>
      ${(item.allocations||[]).map(a=>`<div class="fc-split"><span>${esc(a.client)}${a.status||a.reason?`<small> · ${esc([a.status,a.reason].filter(Boolean).join(' · '))}</small>`:''}</span><span>${unit(a.percent,'%')}</span><span>${money(a.requested)}</span><b>${money(a.approved)}</b></div>`).join('')||'<p>Nenhum rateio registrado.</p>'}
      </section>
      <section class="fc-attachments"><h4>Comprovantes</h4>${item.documentType||item.documentNumber?`<p>${esc([item.documentType,item.documentNumber].filter(Boolean).join(' · '))}</p>`:''}
      ${proofLinks(item.attachments,item.id)||(!item.proofUnavailable?'Nenhum comprovante':'')}
      ${item.proofUnavailable?'<p>Comprovante histórico indisponível.</p>':''}</section>
      </div>`;
  }

  function expensesMarkup(){
    return `<section class="fc-original-items">
      <header class="fc-columns"><span>Lançamento</span><span>Solicitado</span><span>Aprovado</span><span>Removido</span></header>
      ${data.expenses.map(item=>{
        const open=expandedItem===item.id;
        const note=(label,text)=>text?`<span><b>${label}</b> · ${esc(text)}</span>`:'';
        return `<article class="fc-item-summary" ${adjustmentsOnly&&!isAdjusted(item)?'hidden':''}>
          <button type="button" class="fc-item-toggle fc-columns" data-fc-action="toggle-item" data-item="${item.id}" aria-expanded="${open}" aria-controls="fc-${item.id}">
            <span class="fc-item-intro"><i>${icon(expenseIcons[categories.indexOf(item.category)]||'receipt')}</i>
            <span><strong>${esc(item.description||unavailable)}</strong><small>${esc([dateLabel(item.date),item.category,item.payer].filter(Boolean).join(' · '))}</small></span></span>
            <span data-label="Solicitado">${money(item.requested)}</span><b data-label="Aprovado">${money(item.approved)}</b>
            <span data-label="Removido">${money(item.removed)}</span>${icon('chevron-down')}
          </button>
          <div class="fc-line-meta"><span class="fc-status ${item.removed?'has-change':''}">${icon(item.removed?'circle-minus':item.status?'circle-check':'circle')}${esc(item.status||unavailable)}</span>
          <span>${list(item.clients)}</span><button type="button" class="fc-link" data-fc-action="detail" aria-expanded="${open}" aria-controls="fc-${item.id}">${icon('paperclip')} Rateio e comprovante</button></div>
          <div class="fc-expense-notes">${note('Motivo da decisão',item.reason)}${note(integrated?'Observação do lançamento':'Observação financeira',item.observation)}${note('Política',[item.policyLabel,item.policy==null?'':money(item.policy)].filter(Boolean).join(' · '))}${note('Acima da política',item.policyExcess==null?'':money(item.policyExcess))}</div>
          <div id="fc-${item.id}" class="fc-item-detail-row" ${open?'':'hidden'}>${itemDetails(item)}</div>
        </article>`;
      }).join('')}
    </section>`;
  }
  let disposeMap,paintMap,selectedRoute='';
  const geometryMarkup=()=>confirmedRoutesMarkup(mappedRoutes().map(route=>({
    id:route.id,ordem:route.ordem,origem:route.origin||unavailable,destino:route.destination||unavailable,
    rota_geojson:mapGeometry(route),
  })),esc,selectedRoute||null);
  function focusRoute(id){
    selectedRoute=id===selectedRoute?'':id;
    for(const button of root.querySelectorAll('[data-fc-route]')){
      button.setAttribute('aria-pressed',String(button.dataset.fcRoute===selectedRoute));
    }
    const fallback=q('[data-fc-geometry]:not([hidden])');
    if(fallback)fallback.innerHTML=geometryMarkup();
    paintMap?.();
  }

  async function locateService(){
    const host=q('.fc-mesh');
    if(!host||!getMesh||!getGeo||!window.echarts)return;
    const cityLabels=(record.cities||[]).map(city=>city.replace(/\s*[-/]\s*([A-Z]{2})$/,' · $1'));
    const state=getGeo()?.find(([,uf])=>cityLabels[0]?.endsWith(' · '+uf));
    if(!state)return;
    const [code,uf,name,,,municipalities]=state;
    const places=municipalities.filter(([,city])=>cityLabels.includes(city+' · '+uf));
    const paths=mappedRoutes();
    if(!places.length)return;
    try{
      await getMesh(code);
      if(host!==q('.fc-mesh')||root.hidden)return;
      host.hidden=false;
      const chart=window.echarts.init(host,null,{renderer:'svg'});
      const stops=new Map();
      if(!paths.length){
        for(const [,city,lon,lat] of places)stops.set(city,[lon,lat]);
      }
      for(const route of paths){
        const coords=mapGeometry(route).coordinates;
        if(route.origin)stops.set(route.origin,coords[0]);
        if(route.destination)stops.set(route.destination,coords.at(-1));
      }
      const points=paths.flatMap(route=>mapGeometry(route).coordinates);
      const north=Math.max(...[...stops.values()].map(([,lat])=>lat));
      // Frame the whole journey even when focusing a single leg.
      function viewport(){
        if(!points.length)return {layoutCenter:['50%','50%'],layoutSize:'89%'};
        const [west,east,south,north]=points.reduce(([w,e,s,n],[x,y])=>[
          Math.min(w,x),Math.max(e,x),Math.min(s,y),Math.max(n,y),
        ],[Infinity,-Infinity,Infinity,-Infinity]);
        const cx=(west+east)/2,cy=(south+north)/2;
        const aspect=host.clientWidth/host.clientHeight;
        const inset=host.clientWidth<380 ? .91 : .76;
        const halfHeight=Math.max((east-west)/aspect,north-south,.01)*inset;
        const halfWidth=halfHeight*aspect;
        return {left:0,right:0,top:0,bottom:0,boundingCoords:[[cx-halfWidth,cy+halfHeight],[cx+halfWidth,cy-halfHeight]]};
      }
      const paint=()=>{
        if(!host.clientWidth||!host.clientHeight)return;
        const style=getComputedStyle(host);
        const color=key=>style.getPropertyValue('--'+key).trim();
        const accent=color('accent'),surface=color('surface'),line=color('line'),ink=color('text');
        const series=paths.map(route=>{
          const active=!selectedRoute||route.id===selectedRoute;
          return {name:route.id,type:'lines',coordinateSystem:'geo',polyline:true,
            data:[{coords:mapGeometry(route).coordinates}],z:active?4:2,
            lineStyle:{width:active?4:2,opacity:active?1:.45,color:active?accent:color('muted'),join:'round',type:active?'solid':'dashed'}};
        });
        series.push({name:'route-numbers',type:'scatter',coordinateSystem:'geo',symbolSize:23,z:5,
          label:{show:true,formatter:point=>point.data.number,fontSize:12,fontWeight:700,color:surface},
          data:paths.map(route=>{
            const coords=mapGeometry(route).coordinates;
            const active=!selectedRoute||route.id===selectedRoute;
            // On round trips, put each number nearer its own departure point.
            const position=paths.length===2?Math.round((coords.length-1)/3):Math.floor(coords.length/2);
            return {name:route.id,number:String(route.ordem),value:coords[position],
              itemStyle:{color:active?accent:color('muted'),borderColor:surface,borderWidth:2,opacity:1}};
          })});
        series.push({type:'scatter',coordinateSystem:'geo',symbolSize:13,z:6,silent:true,
          itemStyle:{color:surface,borderColor:accent,borderWidth:3,opacity:1},
          label:{show:paths.length>0,formatter:'{b}',fontSize:12,fontWeight:650,color:ink,backgroundColor:surface,padding:[4,6],borderRadius:4},
          data:[...stops].map(([label,value])=>({name:label.split(' · ')[0],value,
            label:{position:value[1]===north?'top':'bottom'}}))});
        chart.setOption({animation:false,geo:{map:'ibge-'+code,silent:true,...viewport(),
          itemStyle:{areaColor:color('soft'),borderColor:line,borderWidth:1.2},
          regions:places.map(([id])=>({name:id,itemStyle:{areaColor:color('accent-soft')}}))},series});
      };
      const size=new ResizeObserver(()=>{chart.resize();paint()});
      const theme=new MutationObserver(paint);
      chart.on('click',event=>{
        if(event.seriesType==='lines')focusRoute(event.seriesName);
        if(event.seriesName==='route-numbers')focusRoute(event.data.name);
      });
      disposeMap=()=>{size.disconnect();theme.disconnect();chart.dispose();disposeMap=null;paintMap=null;};
      paintMap=paint;
      paint();
      size.observe(host);
      theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-global-palette','style']});
      const fallback=q('[data-fc-geometry]');
      if(fallback)fallback.hidden=true;
      q('.fc-map-status').textContent=(paths.length?name:places.map(place=>place[1]).join(', ')+' · '+uf)+' · Malha municipal do IBGE';
      q('.fc-map-controls').hidden=!paths.length;
    }catch{
      if(host===q('.fc-mesh')){disposeMap?.();host.hidden=true;q('.fc-map-status').textContent=paths.length?'Traçados registrados':'Mapa indisponível';}
    }
  }

  function routeMap(){
    const paths=mappedRoutes();
    return `<aside class="fc-route-map">
      <div class="fc-mesh" role="img" aria-label="Área de atendimento: ${list(record.cities)}" ${integrated?'hidden':''}></div>
      ${integrated&&paths.length?`<div data-fc-geometry>${geometryMarkup()}</div>`:''}
      <div class="fc-map-caption"><strong class="fc-map-status">${integrated&&paths.length?'Traçados registrados':'Área de atendimento'}</strong>
      <small>${integrated?(paths.length?'Geometria registrada no relatório.':'Sem traçados registrados.'):(paths.length?'Traçados fictícios para homologação · distâncias do relatório':'Somente localização municipal. Sem rotas registradas no exemplo.')}</small></div>
      <nav class="fc-map-controls" aria-label="Destacar no mapa" ${integrated&&paths.length?'':'hidden'}>
        <button type="button" data-fc-route="" aria-pressed="true">Todos</button>
        ${paths.map(route=>`<button type="button" data-fc-route="${route.id}" aria-pressed="false">Trecho ${route.ordem}</button>`).join('')}
      </nav>
    </aside>`;
  }
  function originLine(id,title,requested,approved){
    return '<div><button type="button" class="fc-link" data-fc-action="origin" data-origin="'+esc(id)+'">'+icon('arrow-up-right')+esc(title)+'</button><small>Solicitado '+money(requested)+'</small><b>Final '+money(approved)+'</b></div>';
  }
  const clientLedgerMarkup=()=>{
    const rows=data.clientSummaries.map((summary,index)=>{
      const origins=(summary.expenses||[]).map(part=>{
        const item=part.item||data.expenses.find(row=>row.id===part.id), allocation=part.allocation||part;
        return item?originLine(item.id,'Despesa · '+(item.description||unavailable),allocation.requested,allocation.approved):'';
      });
      for(const part of summary.routes||[]){
        const route=part.route||data.routes.find(row=>row.id===part.id);
        const context=route?(route.origin||unavailable)+' → '+(route.destination||unavailable):'Deslocamento interno';
        origins.push(originLine(route?.id||'internal',(integrated?'KM contratual · ':'Reembolso KM · ')+context,part.requested,part.approved));
      }
      if(summary.internalKm)origins.push(originLine('internal','Quilometragem interna · '+numberFormat.format(summary.internalKm)+' km',summary.internalReimbursement,summary.internalReimbursement));
      const key=summary.key||summary.client;
      return '<tr class="fc-ledger-summary '+(index%2?'is-zebra':'')+'"><td><button type="button" class="fc-item-toggle" data-fc-action="toggle-client" data-client="'+esc(key)+'" aria-expanded="'+(expandedClient===key)+'">'+icon('chevron-down')+'<strong>'+esc(summary.client||unavailable)+'</strong></button></td><td class="fc-money">'+money(summary.requested)+'</td><td class="fc-money">'+money(summary.approved)+'</td><td class="fc-money">'+money(summary.removed)+'</td><td>'+unit(summary.km,' km')+'</td><td class="fc-money">'+money(summary.kmReimbursement)+'</td><td class="fc-money">'+money(summary.kmCharge)+'</td></tr><tr class="fc-client-detail-row" '+(expandedClient===key?'':'hidden')+'><td colspan="7"><div class="fc-client-origin-list"><strong>Origem dos valores deste cliente</strong>'+(origins.join('')||'<span>Sem parcelas registradas.</span>')+'</div></td></tr>';
    }).join('');
    return '<section class="fc-panel fc-ledger"><header class="fc-section-heading"><div><span class="fc-kicker">Parcelas atribuídas</span><h2>Resultado consolidado por cliente</h2></div></header><p class="fc-section-note">O KM contratual é separado do reembolso ao técnico.</p>'+
      (data.distributionWarnings?.length?'<ul class="fc-section-note">'+data.distributionWarnings.map(text=>'<li>'+esc(text)+'</li>').join('')+'</ul>':'')+
      '<div class="fc-table-wrap"><table class="fc-table fc-ledger-table"><thead><tr><th>Cliente</th><th>Solicitado</th><th>Aprovado</th><th>Removido</th><th>KM</th><th>Reembolso KM</th><th>KM contratual'+(integrated?' solicitado':'')+'</th></tr></thead><tbody>'+rows+'</tbody></table></div></section>';
  };
  function routesMarkup(){
    const drawable=new Set(mappedRoutes().map(route=>route.id));
    return `<section class="fc-routes" aria-labelledby="fc-km-title">
      <header class="fc-entry-head"><h2 id="fc-km-title" tabindex="-1">${icon('route')} Quilometragem <span>${countText(data.routes.length,'trecho','trechos')}</span></h2>
      <strong>${unit(record.km,' km')}</strong></header>
      <div class="fc-journey">${routeMap()}
      <div class="fc-route-list">${data.routes.map((route,i)=>`<article class="fc-route" id="fc-${route.id}" tabindex="-1">
        ${drawable.has(route.id)?`<button type="button" class="fc-route-no" data-fc-route="${route.id}" aria-pressed="false" aria-label="Destacar trecho ${i+1} no mapa">${i+1}</button>`:`<span class="fc-route-no">${i+1}</span>`}
        <div><small>${esc([dateLabel(route.date),route.status].filter(Boolean).join(' · '))}</small>
        <h3>${esc(route.origin||unavailable)} → ${esc(route.destination||unavailable)}</h3>
        <dl>${pair('Distância',unit(route.km,' km'))}
          ${numeric(route.calculatedKm)?pair('Distância da rota registrada',unit(route.calculatedKm,' km')):''}
          ${numeric(route.rate)?pair('Tarifa interna',rateLabel(route.rate)):''}
          ${pair('Reembolso solicitado',money(route.reimbursement))}${pair('Reembolso aprovado',money(route.approved))}${pair('Removido',money(route.removed))}</dl>
        ${route.reason?`<p>${esc(route.reason)}</p>`:''}
        ${route.observation?`<p>${esc(route.observation)}</p>`:''}
        <h4>${integrated?'KM contratual · valor final registrado':billingLabel()} · ${money(integrated?route.charge:route.allocations.reduce((sum,a)=>sum+a.charge,0))}</h4>
        ${(route.allocations||[]).map(a=>`<div class="fc-contract"><span>${esc(a.client||unavailable)}${a.reason?`<small>${esc(a.reason)}</small>`:''}</span><span>${unit(a.km,' km')} · ${rateLabel(a.rate)}</span><b>${money(integrated?a.approved:a.charge)}</b></div>`).join('')}
        ${route.attachments?.length?`<section class="fc-attachments"><h4>Comprovantes do trecho</h4>${proofLinks(route.attachments,route.id)}</section>`:''}
        </div></article>`).join('')}
        ${Number(data.internalKm)>0?`<article class="fc-route" id="fc-internal" tabindex="-1"><span class="fc-route-no">${icon('map-pin')}</span><div><h3>Deslocamento interno</h3>
          <dl>${pair('KM excedente',unit(data.internalKm,' km'))}${pair('Reembolso',money(data.internalApproved))}${integrated?pair('KM contratual',money(data.internalCharge)):''}</dl>
          <small>${esc(data.internalObservation)}</small></div></article>`:''}
        ${!data.routes.length&&!(Number(data.internalKm)>0)?'<p class="fc-no-routes">Nenhum deslocamento registrado.</p>':''}
      </div></div></section>`;
  }

  function entries(){
    const changes=data.expenses.filter(isAdjusted).length;
    const proofs=data.expenses.reduce((total,item)=>total+(item.attachments||[]).length,0);
    return `<header class="fc-entry-head"><h2>${icon('receipt-text')} Despesas <span>${data.expenses.length}</span></h2>
      ${changes>0&&changes<data.expenses.length?`<button class="fc-adjustments" type="button" data-fc-action="adjustments" aria-pressed="${adjustmentsOnly}">${icon('list-filter')}Só ajustes (${changes})</button>`:''}
      </header>${expensesMarkup()}<footer class="fc-entry-footer"><span>${countText(data.expenses.length,'lançamento','lançamentos')}</span><span>${countText(proofs,'comprovante','comprovantes')}</span></footer>`;
  }

  const events=()=>data.histories.map((event,i)=>`<li>
    <span class="fc-timeline-marker">${icon(i===0?(rejected()?'x':'check'):'circle')}</span>
    <div><strong>${esc(event.title||unavailable)}</strong><small>${esc([dateLabel(event.date),event.author].filter(Boolean).join(' · '))}</small><p>${esc(event.description)}</p></div>
  </li>`).join('')||'<li>Nenhum evento registrado.</li>';
  function render(){
    const reportNo=numberLabel();
    root.innerHTML=`<div class="fc-statement-page">
      <header class="fc-header">
        <button type="button" class="icon-button" data-fc-action="back" aria-label="Voltar à listagem">${icon('arrow-left')}</button>
        <div><div class="fc-title-row"><h1 id="financial-consultation-title" tabindex="-1">Prestação de contas <span>${reportNo}</span></h1>
          <span class="fc-report-status ${rejected()?'is-rejected':''}">${icon(rejected()?'circle-x':'circle-check')}${esc(record.status)}</span></div>
          <div class="fc-header-meta">${esc([record.company,record.refund,data.finalDate?'Finalizado em '+dateLabel(data.finalDate):'',data.finalAuthor].filter(Boolean).join(' · '))}</div>
        </div>
        <button type="button" class="fc-history-button" data-fc-action="history" aria-label="Histórico completo">${icon('history')}<span>Histórico completo</span></button>
      </header>
      ${statement()}
      <div class="fc-guide">
        <p class="fc-disclaimer">${icon('info')} ${notice()} A decisão financeira não representa pagamento.</p>
        <nav aria-label="Ir para"><button type="button" class="fc-link" data-fc-action="jump-items">Lançamentos ${icon('arrow-down')}</button>
        <button type="button" class="fc-link" data-fc-action="jump-routes">Quilometragem ${icon('arrow-down')}</button>
        <button type="button" class="fc-link" data-fc-action="jump-ledger">Consolidado ${icon('arrow-down')}</button></nav>
      </div>
      ${(documents.length||reopen)?`<div class="fc-guide"><nav aria-label="Documentos e ações do relatório">${documents.map(doc=>`<a class="button" href="${esc(doc.url)}" target="_blank" rel="noopener">${icon('file-text')}${esc(doc.label)}</a>`).join('')}
        ${reopen?`<button type="button" class="button" data-fc-action="reopen">${icon('rotate-ccw')} Reabrir conferência</button>`:''}</nav><p role="alert" data-fc-feedback hidden></p></div>`:''}
      <div class="fc-book">
        <div class="fc-entries">${entries()}</div>
        ${clientMarkup()}
        ${attendance()}
      </div>
      ${routesMarkup()}
      ${clientLedgerMarkup()}
      ${data.notes?.some(note=>note.text)?`<section class="fc-panel fc-ledger"><h2>Observações e justificativas</h2><dl>${data.notes.filter(note=>note.text).map(note=>pair(esc(note.title||'Observação'),esc(note.text))).join('')}</dl></section>`:''}
      ${data.attachments?.length?`<section class="fc-panel fc-ledger"><h2>Comprovantes do relatório</h2>${proofLinks(data.attachments,'report')}</section>`:''}
      <footer class="fc-footer">${icon('shield-check')} Consulta somente leitura · ${integrated?(data.source==='snapshot'?'Snapshot financeiro':'Registro legado sem snapshot financeiro'):'Dados fictícios'}</footer>
      <dialog class="fc-history-drawer" data-fc-history aria-labelledby="fc-history-title">
        <header><h2 id="fc-history-title">Histórico completo</h2><button type="button" class="icon-button" data-fc-action="history-close" aria-label="Fechar histórico">${icon('x')}</button></header>
        <p>${reportNo} · ${esc(record.status||unavailable)}</p><ol>${events()}</ol>
      </dialog>
      <dialog class="fc-proof-dialog" data-fc-proof aria-labelledby="fc-proof-title"><header><div><span class="fc-kicker">${integrated?'Comprovante':'Comprovante fictício'}</span><strong id="fc-proof-title"></strong></div>
        <button type="button" class="icon-button" data-fc-action="proof-close" aria-label="Fechar comprovante">${icon('x')}</button></header>
        <div data-fc-proof-body></div><footer data-fc-proof-footer>${integrated?'':'Arquivo fictício sem validade fiscal · nenhum upload foi realizado.'}</footer></dialog>
    </div>`;
    icons?.();
    locateService();
    const columns=Array.from(root.querySelectorAll('.fc-ledger th'),th=>th.textContent);
    root.querySelectorAll('.fc-ledger-summary td:not(:first-child)').forEach(cell=>cell.dataset.label=columns[cell.cellIndex]);
    if(motion()&&window.gsap)window.gsap.fromTo(root.querySelectorAll('.fc-summary-panel,.fc-book,.fc-routes,.fc-ledger'),{opacity:0,y:7},{opacity:1,y:0,duration:.24,stagger:.04,ease:'power2.out',clearProps:'opacity,transform'});
  }
  function openProof(itemId,fileIndex){
    const item=data.expenses.find(entry=>entry.id===itemId)||data.routes.find(entry=>entry.id===itemId);
    const file=(itemId==='report'?data.attachments:item?.attachments)?.[Number(fileIndex)];
    if(!file)return;
    const dialog=q('[data-fc-proof]');
    q('#fc-proof-title',dialog).textContent=file.name;
    if(integrated){
      const preview=localHref(file.preview),download=localHref(file.download);
      if(!preview)return;
      const body=q('[data-fc-proof-body]',dialog);
      const markup=file.mime==='application/pdf'?`<iframe src="${esc(preview)}" title="${esc(file.name)}" style="display:block;width:100%;height:min(60vh,600px);border:0"></iframe>`:
        ['image/jpeg','image/png'].includes(file.mime)?`<img src="${esc(preview)}" alt="${esc(file.name)}" style="display:block;max-width:100%;max-height:60vh;margin:auto">`:'';
      body.innerHTML=markup||'<p>Pré-visualização incorporada indisponível.</p>';
      loadingProof(body);
      q('[data-fc-proof-footer]',dialog).innerHTML=`<nav class="fc-guide"><a class="button" href="${esc(preview)}" target="_blank" rel="noopener">Abrir em nova aba</a>${download?`<a class="button" href="${esc(download)}">Baixar comprovante</a>`:''}</nav>`;
      dialog.addEventListener('close',()=>{body.replaceChildren()},{once:true});
      dialog.showModal();
      return;
    }
    q('[data-fc-proof-body]',dialog).innerHTML=file.mime==='PDF'?'<article class="fc-fake-document"><span>DOCUMENTO DEMONSTRATIVO</span><h3>'+esc(item.category)+'</h3><p>Relatório RV-'+String(record.id).padStart(4,'0')+'</p><hr><dl><div><dt>Descrição</dt><dd>'+esc(item.description)+'</dd></div><div><dt>Data</dt><dd>'+dateLabel(item.date)+'</dd></div><div><dt>Documento</dt><dd>'+esc(file.name)+'</dd></div><div><dt>Valor solicitado</dt><dd>'+money(item.requested)+'</dd></div></dl><footer>Prévia visual fictícia · sem validade fiscal</footer></article>':'<article class="fc-fake-image-proof"><div class="fc-fake-receipt"><span>COMPROVANTE · DEMONSTRATIVO</span><h3>'+esc(item.description)+'</h3><p>'+esc(item.category)+' · '+dateLabel(item.date)+'</p><div><span>VALOR</span><strong>'+money(item.requested)+'</strong></div><small>Imagem ilustrativa gerada na simulação · sem validade fiscal</small></div></article>';
    dialog.showModal();
  }
  function changeClient(step){
    const total=data.clientSummaries.length;
    if(total<2)return;
    clientIndex=(clientIndex+step+total)%total;
    const slide=q('.fc-slide');
    window.gsap?.killTweensOf(slide);
    slide.style.removeProperty('transform');
    slide.innerHTML=clientSlide();
    q('.fc-client-panel nav span').textContent=(clientIndex+1)+' / '+total;
    if(motion()&&window.gsap)window.gsap.fromTo(slide,{x:step*Math.min(160,Math.max(52,slide.clientWidth*.12))},{x:0,duration:.75,ease:'power1.inOut',clearProps:'transform'});
  }
  function toggleItem(button){
    const next=expandedItem===button.dataset.item?'':button.dataset.item;
    for(const row of root.querySelectorAll('.fc-item-summary')){
      const open=q('[data-item]',row).dataset.item===next;
      row.querySelectorAll('[aria-expanded]').forEach(control=>control.setAttribute('aria-expanded',String(open)));
      q('.fc-item-detail-row',row).hidden=!open;
    }
    expandedItem=next;
    button.scrollIntoView({block:'nearest'});
  }
  function selectClient(client,scroll=false){
    expandedClient=client;
    for(const button of root.querySelectorAll('[data-fc-action="toggle-client"]')){
      const open=client===button.dataset.client;
      button.setAttribute('aria-expanded',String(open));
      const row=button.closest('tr');
      row.nextElementSibling.hidden=!open;
      if(open&&scroll){
        button.focus({preventScroll:true});
        row.scrollIntoView({block:'start',behavior:motion()?'smooth':'instant'});
      }
    }
  }
  function locateOrigin(id){
    const expense=data.expenses.find(item=>item.id===id);
    if(expense){
      if(!isAdjusted(expense))adjustmentsOnly=false;
      expandedItem=id;
      q('.fc-entries').innerHTML=entries();
      icons?.();
    }else if(mappedRoutes().some(r=>r.id===id)&&selectedRoute!==id)focusRoute(id);
    const target=expense?q('[data-item="'+id+'"]'):q('#fc-'+id);
    target?.focus({preventScroll:true});
    target?.scrollIntoView({behavior:motion()?'smooth':'instant',block:'start'});
  }
  function click(event){
    const action=event.target.closest('[data-fc-action],[data-fc-route]');
    if(!action)return;
    if(action.hasAttribute('data-fc-route')){focusRoute(action.dataset.fcRoute);return;}
    switch(action.dataset.fcAction){
      case 'jump-routes':
      case 'jump-items':
      case 'jump-ledger':{
        const target=q(action.dataset.fcAction==='jump-items'?'.fc-entries':action.dataset.fcAction==='jump-routes'?'.fc-routes':'.fc-ledger');
        target.querySelector('h2[tabindex],button')?.focus({preventScroll:true});
        target.scrollIntoView({behavior:motion()?'smooth':'instant',block:'start'});
        break;
      }
      case 'back':onBack?.();break;
      case 'client-next':changeClient(1);break;
      case 'client-prev':changeClient(-1);break;
      case 'origin':locateOrigin(action.dataset.origin);break;
      case 'origins':{
        const summary=data.clientSummaries[clientIndex];
        if(summary)selectClient(summary.key||summary.client,true);
        break;
      }
      case 'toggle-client':selectClient(expandedClient===action.dataset.client?'':action.dataset.client);break;
      case 'detail':toggleItem(q('[data-item]',action.closest('article')));break;
      case 'toggle-item':toggleItem(action);break;
      case 'adjustments':
        adjustmentsOnly=!adjustmentsOnly;
        action.setAttribute('aria-pressed',String(adjustmentsOnly));
        root.querySelectorAll('.fc-item-summary').forEach((row,i)=>row.hidden=adjustmentsOnly&&!isAdjusted(data.expenses[i]));
        break;
      case 'history':q('[data-fc-history]').showModal();break;
      case 'history-close':q('[data-fc-history]').close();break;
      case 'proof':openProof(action.dataset.item,action.dataset.file);break;
      case 'proof-close':q('[data-fc-proof]').close();break;
      case 'reopen':{
        if(!reopen||action.disabled)return;
        action.disabled=true;
        const feedback=q('[data-fc-feedback]');
        feedback.hidden=true;
        Promise.resolve().then(reopen).catch(error=>{
          if(!action.isConnected||root.hidden)return;
          feedback.textContent=error?.message||'Não foi possível reabrir a conferência.';
          feedback.hidden=false;
        }).finally(()=>{action.disabled=false;});
        break;
      }
    }
  }
  root.addEventListener('click',event=>{
    if(event.target.matches('[data-fc-history]')&&event.clientX<event.target.getBoundingClientRect().left)event.target.close();
    else click(event);
  });
  function display(){
    disposeMap?.();
    clientIndex=0;selectedRoute='';adjustmentsOnly=false;expandedItem='';expandedClient='';root.hidden=false;
    render();
    root.querySelector('h1')?.focus({preventScroll:true});return true;
  }
  function showIntegrated(payload,{documents:links=[],onReopen:reopenAction}={}){
    if(!payload?.record||!['snapshot','legacy'].includes(payload.data?.source))return false;
    record=payload.record;integrated=true;
    data={...payload.data};
    for(const key of ['clients','expenses','routes','clientSummaries','histories','notes','attachments']){
      data[key]=Array.isArray(data[key])?data[key].filter(value=>value!=null):[];
    }
    documents=Array.isArray(links)?links.filter(doc=>doc?.label&&localHref(doc.url)):[];
    reopen=typeof reopenAction==='function'?reopenAction:null;
    return display();
  }
  return {
    show(id){
      const item=getRecords?.().find(item=>Number(item.id)===Number(id));
      const demo=item?makeFinalData(item):null;
      if(!demo)return false;
      record=item;data=demo;integrated=false;documents=[];reopen=null;
      return display();
    },
    showRemote(payload){
      const id=payload?.record?.id;
      return showIntegrated(payload,{
        documents:payload?.data?.documents,
        onReopen:payload?.data?.reopen===true&&id!=null&&typeof onReopen==='function'?()=>onReopen(id):null,
      });
    },
    hide(){
      disposeMap?.();
      root.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
      root.hidden=true;
    },
  };
}
