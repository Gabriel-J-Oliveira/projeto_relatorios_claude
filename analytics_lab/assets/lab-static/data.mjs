export const START = '2025-06-01', END = globalThis.LAB_BOOTSTRAP?.today || '2026-11-30';
export const DAY = 86400000;
export const days = x => Date.parse(x + 'T00:00:00Z') / DAY;
export const iso = n => new Date(n * DAY).toISOString().slice(0,10);
export const periodOf = (d, grain) => grain === 'day' ? d : grain === 'week'
  ? iso(days(d) - (new Date(d).getUTCDay() + 6) % 7) : d.slice(0,grain==='year'?4:7);
export const categories = ['Quilometragem','Alimentação','Hospedagem','Pedágios','Estacionamento','Transporte','Outras despesas'];
export const statuses = ['Rascunho','Conferência pendente','Ajuste pendente','Aprovado','Rejeitado'];
export const reportTypes = ['Administrativo','Institucional','Operacional','Treinamento'];
export const dimensions = {
  date:'Data', client:'Cliente', tech:'Técnico', status:'Status', company:'Empresa', area:'Área de gasto',
  category:'Categoria de despesa', center:'Centro de custo', refund:'Tipo de reembolso', payer:'Responsável pelo pagamento',
  state:'Estado', city:'Município', beneficiary:'Técnico reembolsado', type:'Tipo de relatório',
  source:'Origem', modality:'Modalidade',
};
export const rangeLabels={reportCents:'Valor solicitado do relatório',reportKm:'Quilometragem do relatório'};
export const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
export const number = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
export const compact = new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1});

const metricsSpec = [
  ['total','Despesas totais','Financeiro','Soma das despesas registradas, incluindo a despesa de quilometragem.','money'],
  ['approved','Total aprovado','Financeiro','Soma das despesas aprovadas na seleção.','money'],
  ['removed','Diferença removida','Financeiro','Valores cortados ou rejeitados; despesas ainda em análise não são cortes.','money'],
  ['corporateCost','Custo empresarial solicitado','Financeiro','Custo solicitado em despesas corporativas; não inclui cobrança contratual ao cliente.','money'],
  ['companyPaid','Pago diretamente pela empresa','Financeiro','Valor aprovado de lançamentos cujo pagador é a empresa. Não inclui adiantamentos.','money'],
  ['employeeReimbursement','Reembolso ao colaborador','Financeiro','Valor aprovado de lançamentos pagos pelo colaborador e quilometragem elegível.','money'],
  ['advance','Adiantamentos informados','Financeiro','Adiantamentos registrados, apresentados separadamente e sem somá-los ao custo dos lançamentos.','money'],
  ['average','Valor médio por despesa','Financeiro','Despesas totais divididas pela quantidade de despesas.','money'],
  ['median','Mediana por despesa','Financeiro','Valor central das despesas individuais ordenadas.','money'],
  ['count','Quantidade de despesas','Financeiro','Quantidade de lançamentos de despesa.','number'],
  ['reports','Relatórios','Operacional','Contagem distinta dos relatórios com despesas na seleção.','number'],
  ['reportAvg','Custo médio por relatório','Financeiro','Valor solicitado na seleção dividido pela quantidade de relatórios distintos da seleção.','money'],
  ['km','Quilometragem total','Territorial','Soma dos quilômetros registrados nas despesas de quilometragem.','km'],
  ['kmAvg','Quilometragem média','Territorial','Quilômetros selecionados divididos pelos relatórios com deslocamento na seleção.','km'],
  ['tripAvg','Valor médio por viagem','Financeiro','Despesas totais divididas pela quantidade de viagens distintas.','money'],
  ['trips','Viagens','Operacional','Contagem distinta de viagens associadas aos lançamentos.','number'],
  ['visits','Visitas','Territorial','Contagem distinta de visitas associadas aos lançamentos.','number'],
  ['clients','Clientes distintos','Operacional','Contagem distinta de clientes visitados.','number'],
  ['techs','Técnicos distintos','Operacional','Contagem distinta de técnicos participantes.','number'],
  ['hotel','Despesas de hospedagem','Financeiro','Soma dos lançamentos classificados como hospedagem.','money'],
  ['food','Despesas de alimentação','Financeiro','Soma dos lançamentos classificados como alimentação.','money'],
  ['perKm','Custo por km','Financeiro','Despesas totais divididas pela quilometragem registrada; não é tarifa de reembolso.','money'],
];
export const metrics = Object.fromEntries(metricsSpec.map(([key,label,section,description,unit])=>[key,{key,label,section,description,unit}]));
export const format = (key,value,short=false) => value == null ? '—' : metrics[key].unit === 'money'
  ? (short ? 'R$ '+compact.format(value/100) : money.format(value/100))
  : (short ? compact : number).format(value) + (metrics[key].unit === 'km' && !short ? ' km' : '');

export function generate(geo) {
  let seed = 703123;
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const pick=a=>a[Math.floor(rand()*a.length)];
  const cities=[], labels={};
  for (const [code,uf,name,,,municipalities] of geo) {
    labels[code]=name;
    const step=Math.max(1,Math.floor(municipalities.length/9));
    municipalities.forEach(([id,n],i)=>{ labels[id]=n+' · '+uf; if (i%step===0 && i/step<10) cities.push(id); });
  }
  const technicians=Array.from({length:45},(_,i)=>['Alex','Ari','Camila','Dani','Elisa','Iara','Ivo','Lia','Noa'][i%9]+' '+['Amaral','do Vale','Prado','Matos','Rios'][Math.floor(i/9)]);
  const customers=Array.from({length:100},(_,i)=>['Aurora','Brisa','Cedro','Delta','Estrela','Flora','Grão','Horizonte','Íris','Jade'][i%10]+' '+['Logística','Alimentos','Comercial','Agro','Infra','Indústria','Energia','Serviços','Sistemas','Participações'][Math.floor(i/10)]);
  const companies=['Atlas Consultoria','Norte Gestão','Vértice Serviços','Ponte Operações'];
  const areas=['Operacional','Administrativo','Treinamento','Institucional'];
  const centers=['Campo Sul','Campo Norte','Expansão','Contas estratégicas','Suporte regional','Operações'];
  const suppliers={
    'Quilometragem':['Deslocamento urbano','Trecho intermunicipal','Quilometragem em atendimento'],
    'Alimentação':['Restaurante Horizonte','Café da Estação','Refeição durante atendimento'],
    'Hospedagem':['Hotel Central','Pousada das Araucárias','Diária de hospedagem'],
    'Pedágios':['Pedágio rodoviário','Concessionária Via Sul'],
    'Estacionamento':['Estacionamento Centro','Garagem do Terminal'],
    'Transporte':['Aplicativo de transporte','Táxi local','Passagem rodoviária'],
    'Outras despesas':['Material de apoio','Despesa operacional diversa'],
  };
  const purposes=['Instalação e suporte técnico','Visita de acompanhamento','Manutenção preventiva','Reunião de implantação','Treinamento operacional'];
  const adjustmentReasons=['Valor acima da política aplicável','Item parcialmente não elegível','Divergência entre comprovante e valor informado','Trecho ajustado à tarifa de referência'];
  const rejectionReasons=['Comprovante ilegível ou ausente','Despesa fora do escopo da viagem','Documento não comprova o item informado'];
  const allocate=(amount,firstShare)=>{
    const first=Math.round(amount*firstShare);
    return [first,amount-first];
  };
  const rows=[];
  const span=days(END)-days(START)+1;
  for(let i=0;i<1500;i++){
    const date=iso(days(START)+Math.min(span-1,Math.floor(rand()**0.83*span)));
    const tech=technicians[Math.floor(rand()**1.3*technicians.length)];
    const client=customers[Math.floor(rand()**1.8*customers.length)];
    const city=pick(cities), state=city.slice(0,2);
    const company=pick(companies), area=pick(areas), center=pick(centers);
    const status=pick([statuses[3],statuses[3],statuses[3],statuses[3],statuses[1],statuses[2],statuses[0],statuses[4]]);
    const refund=rand()<.82?'Reembolsável':'Não reembolsável', report=i+1, trip=i+1;
    const type=reportTypes[(i*7+Math.floor(i/9))%reportTypes.length];
    const beneficiary=refund==='Não reembolsável'?'Sem técnico reembolsado':i%7===0?technicians[(i*13)%45]:tech;
    const purpose=pick(purposes), team=[...new Set([tech,...(i%4===0?[technicians[(i+11)%technicians.length]]:[])])];
    const advanceCents=refund==='Reembolsável'&&i%5===0?Math.round(4500+rand()*18500):0;
    const reportObservation=i%9===0?'Atendimento reagendado e concluído no mesmo deslocamento.':'';
    const first=rows.length;
    for(let j=0;j<(i<500?6:5);j++){
      const category=j===0&&i%8!==0?categories[0]:pick([1,1,1,2,2,3,4,5,6].map(k=>categories[k]));
      const visit=i*2+1+(i%3===0&&j>=3?1:0);
      const km=category===categories[0] ? Math.ceil(12+rand()**1.8*960):0;
      const base=[0,3800,19000,2800,2000,7200,3800][categories.indexOf(category)];
      const cents=km?km*135:Math.round(base*(.42+rand()**2.1*2.5)*(rand()<.016?4:1));
      const payer=refund==='Não reembolsável'||rand()<.29?'Empresa':'Técnico';
      const approvedCents=status===statuses[3]?Math.round(cents*(1-((i+j)%11===0?.18:0))):0;
      const removedCents=status===statuses[3]||status===statuses[4]?cents-approvedCents:0;
      const expenseDate=iso(Math.min(days(END),days(date)+(j%3)));
      const description=pick(suppliers[category]);
      const isRejected=status===statuses[4],isPending=[statuses[0],statuses[1],statuses[2]].includes(status);
      const refusalReason=removedCents>0&&!isRejected?pick(adjustmentReasons):'';
      const rejectionReason=isRejected?pick(rejectionReasons):'';
      const observation=(i+j)%17===0?'Conferir horário de atendimento e documento anexado.':'';
      const documentType=(i+j)%8===0?'Recibo':'Nota Fiscal';
      const documentNumber=documentType==='Nota Fiscal'?`NF-${String(202600000+i*7+j).padStart(9,'0')}`:`REC-${String(i*7+j+1).padStart(6,'0')}`;
      const hasReceipt=(i+j)%7!==0;
      const attachmentList=hasReceipt?[{
        name:`${documentType==='Recibo'?'recibo':'nota'}-${report}-${j+1}.pdf`,
        type:'application/pdf',size:Math.round(48000+rand()*910000),source:'AnexoRelatorio (simulado)',
      },...((i+j)%19===0?[{name:`complemento-${report}-${j+1}.jpg`,type:'image/jpeg',size:Math.round(24000+rand()*180000),source:'AnexoRelatorio (simulado)'}]:[])]:[];
      const sharedClient=i%13===0&&j===2?customers[(i+37)%customers.length]:null;
      const clientShares=sharedClient?[{client,share:.62},{client:sharedClient,share:.38}]:[{client,share:1}];
      const [requestedFirst,requestedSecond]=allocate(cents,clientShares[0].share);
      const [approvedFirst,approvedSecond]=allocate(approvedCents,clientShares[0].share);
      const [removedFirst,removedSecond]=allocate(removedCents,clientShares[0].share);
      const undecidedCents=cents-approvedCents-removedCents;
      const [undecidedFirst,undecidedSecond]=allocate(undecidedCents,clientShares[0].share);
      const clientAllocations=clientShares.map((share,index)=>({
        client:share.client,requestedCents:index?requestedSecond:requestedFirst,
        approvedCents:index?approvedSecond:approvedFirst,removedCents:index?removedSecond:removedFirst,
        undecidedCents:index?undecidedSecond:undecidedFirst,
        source:sharedClient?'DespesaRateio (simulado)':'DespesaCliente (simulado)',
      }));
      rows.push({
        id:rows.length+1,report,source:'Relatório de viagem',modality:'Relatório de viagem',trip,visit,date,expenseDate,tech,team,client,clientAllocations,city,state,
        company,area,center,status,refund,beneficiary,type,category,km,cents,approvedCents,removedCents,payer,
        financeDecision:isRejected?'rejected':isPending?'undecided':'approved',
        description,reportPurpose:purpose,reportObservation,observation,refusalReason,rejectionReason,
        advanceCents:advanceCents,documentType,documentNumber,hasReceipt,attachments:attachmentList,
        receiptStatus:hasReceipt?'Comprovante anexado':'Sem comprovante simulado',
      });
    }
    setReportTotals(rows.slice(first));
  }
  return {rows,labels};
}

export function setReportTotals(rows){
  const reportCents=value(rows,'total'), reportKm=value(rows,'km');
  for(const row of rows)Object.assign(row,{reportCents,reportKm});
  return rows;
}

export function filtered(rows,filters,start,end,ranges={}){
  const entries=Object.entries(filters).filter(([,values])=>values.length).map(([key,values])=>[key,new Set(values)]);
  const limits=Object.entries(ranges).filter(([key])=>Object.hasOwn(rangeLabels,key));
  const matches=(r,key,set)=>set.has(r[key])||(globalThis.LAB_BOOTSTRAP?.integrated&&(
    (key==='client'&&(r.clientNames?.some(name=>set.has(name))||r.clientAllocations?.some(a=>set.has(a.client))))||
    (key==='tech'&&r.team?.some(name=>set.has(name)))));
  return rows.filter(r=>(!start||r.date>=start)&&(!end||r.date<=end)&&entries.every(([key,set])=>matches(r,key,set))&&
    limits.every(([k,[min,max]])=>(min==null||r[k]>=min)&&(max==null||r[k]<=max)));
}

export function comparison(start,end,mode){
  if(!start||!end||mode==='none')return null;
  if(mode==='year'){
    const yearBefore = d => {
      const y=Number(d.slice(0,4))-1, suffix=d.slice(4);
      return y+(suffix==='-02-29'?'-02-28':suffix);
    };
    return [yearBefore(start),yearBefore(end)];
  }
  return [iso(days(start)-(days(end)-days(start)+1)),iso(days(start)-1)];
}

export function value(rows,key){
  if(!rows.length) return ['average','median','tripAvg','reportAvg','kmAvg','perKm'].includes(key) ? null : 0;
  if(key==='count')return rows.filter(r=>!r.reportOnly).length;
  const distinct={reports:'report',trips:'trip',visits:'visit',clients:'client',techs:'tech'}[key];
  if(distinct)return new Set(rows.map(r=>r[distinct])).size;
  if(key==='km')return rows.reduce((a,r)=>a+r.km,0);
  if(key==='approved'||key==='removed')return rows.reduce((a,r)=>a+(r[key+'Cents']||0),0);
  const financialFields={corporateCost:'corporateCostCents',companyPaid:'companyPaidCents',
    employeeReimbursement:'employeeReimbursementCents',advance:'advanceCents'};
  if(financialFields[key])return rows.reduce((a,r)=>a+(r[financialFields[key]]||0),0);
  if(key==='kmAvg'){
    const count=new Set(rows.filter(r=>r.km>0).map(r=>r.report)).size;
    return count?value(rows,'km')/count:null;
  }
  if(key==='median'){
    const a=rows.filter(r=>!r.reportOnly).map(r=>r.cents).sort((x,y)=>x-y), i=Math.floor(a.length/2);
    if(!a.length)return null;
    return a.length%2?a[i]:(a[i-1]+a[i])/2;
  }
  if(key==='hotel'||key==='food')return rows.reduce((a,r)=>a+(r.category===(key==='hotel'?categories[2]:categories[1])?r.cents:0),0);
  const total=rows.reduce((a,r)=>a+r.cents,0);
  const divisor=key==='average'?value(rows,'count'):key==='tripAvg'?value(rows,'trips'):key==='reportAvg'?value(rows,'reports'):key==='perKm'?value(rows,'km'):1;
  return divisor?total/divisor:null;
}

export function financialReconciliation(rows){
  const requested=value(rows,'total'), approved=value(rows,'approved'), removed=value(rows,'removed');
  return {requested,approved,removed,undecided:requested-approved-removed};
}

export function groups(rows,dimension,metric,grain='month',secondary=''){
  const bins=new Map();
  for(const r of rows){
    const name=dimension==='date'?periodOf(r.date,grain):r[dimension];
    const segment=secondary?r[secondary]:'';
    const id=JSON.stringify([name,segment]);
    if(!bins.has(id))bins.set(id,{name,segment,rows:[]});
    bins.get(id).rows.push(r);
  }
  const data=[...bins.values()].map(bin=>({...bin,value:value(bin.rows,metric)}));
  return data.sort(dimension==='date'?(a,b)=>a.name.localeCompare(b.name):(a,b)=>(b.value??-1)-(a.value??-1)||String(a.name).localeCompare(String(b.name)));
}

export function alignedTrend(current,previous,metric,grain,start,end,previousDates){
  const a=days(start), b=days(end), map=new Map(groups(current,'date',metric,grain).map(g=>[g.name,g]));
  const now=[];
  for(let i=a;i<=b;i++){
    const name=periodOf(iso(i),grain), last=now.at(-1);
    if(last?.name===name){last.end=i;continue}
    now.push({...map.get(name)||{name,value:value([],metric),rows:[]},start:i,end:i});
  }
  if(!previousDates)return {now,before:[]};
  const p=days(previousDates[0]), q=days(previousDates[1]), scale=(q-p+1)/(b-a+1);
  const prevByDay=new Map();
  for(const r of previous){
    const d=days(r.date);
    if(!prevByDay.has(d))prevByDay.set(d,[]);
    prevByDay.get(d).push(r);
  }
  // Match buckets by elapsed position, without dropping edge days of either window.
  const before=now.map(bucket=>{
    const begin=p+Math.round((bucket.start-a)*scale), until=p+Math.round((bucket.end-a+1)*scale)-1;
    const rows=[];
    for(let i=begin;i<=until;i++)rows.push(...(prevByDay.get(i)||[]));
    return {name:iso(begin),range:until<begin?null:[iso(begin),iso(until)],value:until<begin?null:value(rows,metric),rows};
  });
  return {now,before};
}
