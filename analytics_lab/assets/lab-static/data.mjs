export const START = '2025-06-01', END = '2026-11-30';
export const DAY = 86400000;
export const days = x => Date.parse(x + 'T00:00:00Z') / DAY;
export const iso = n => new Date(n * DAY).toISOString().slice(0,10);
export const periodOf = (d, grain) => grain === 'day' ? d : grain === 'week'
  ? iso(days(d) - (new Date(d).getUTCDay() + 6) % 7) : d.slice(0,7);
export const categories = ['Quilometragem','Alimentação','Hospedagem','Pedágios','Estacionamento','Transporte','Outras despesas'];
export const dimensions = {
  date:'Data', client:'Cliente', tech:'Técnico', status:'Status', company:'Empresa', area:'Área de gasto',
  category:'Categoria', center:'Centro de custo', refund:'Reembolso', payer:'Responsável pelo pagamento',
  state:'Estado', city:'Município',
};
export const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
export const number = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
export const compact = new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1});

const metricsSpec = [
  ['total','Despesas totais','Financeiro','Soma das despesas registradas, incluindo a despesa de quilometragem.','money'],
  ['average','Valor médio por despesa','Financeiro','Despesas totais divididas pela quantidade de despesas.','money'],
  ['median','Mediana por despesa','Financeiro','Valor central das despesas individuais ordenadas.','money'],
  ['count','Quantidade de despesas','Financeiro','Quantidade de lançamentos de despesa.','number'],
  ['reports','Relatórios','Operacional','Contagem distinta dos relatórios com despesas na seleção.','number'],
  ['km','Quilometragem total','Territorial','Soma dos quilômetros registrados nas despesas de quilometragem.','km'],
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
  const rows=[];
  const span=days(END)-days(START)+1;
  for(let i=0;i<1500;i++){
    const date=iso(days(START)+Math.min(span-1,Math.floor(rand()**0.83*span)));
    const tech=technicians[Math.floor(rand()**1.3*technicians.length)];
    const client=customers[Math.floor(rand()**1.8*customers.length)];
    const city=pick(cities), state=city.slice(0,2);
    const company=pick(companies), area=pick(areas), center=pick(centers);
    const status=pick(['Aprovado','Aprovado','Aprovado','Aprovado','Em conferência','Em ajuste','Rascunho','Rejeitado']);
    const refund=rand()<.82?'Reembolsável':'Não reembolsável', report=i+1, trip=i+1;
    for(let j=0;j<(i<500?6:5);j++){
      const category=j===0?categories[0]:pick([1,1,1,2,2,3,4,5,6].map(k=>categories[k]));
      const visit=i*2+1+(i%3===0&&j>=3?1:0);
      const km=j===0 ? Math.ceil(12+rand()**1.8*960):0;
      const base=[0,3800,19000,2800,2000,7200,3800][categories.indexOf(category)];
      const cents=km?km*135:Math.round(base*(.42+rand()**2.1*2.5)*(rand()<.016?4:1));
      const payer=refund==='Não reembolsável'||rand()<.29?'Empresa':'Técnico';
      rows.push({id:rows.length+1,report,trip,visit,date,tech,client,city,state,company,area,center,status,refund,category,km,cents,payer});
    }
  }
  return {rows,labels};
}

export function filtered(rows,filters,start,end){
  const entries=Object.entries(filters).filter(([,values])=>values.length).map(([key,values])=>[key,new Set(values)]);
  return rows.filter(r=>(!start||r.date>=start)&&(!end||r.date<=end)&&entries.every(([key,set])=>set.has(r[key])));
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
  if(!rows.length) return ['average','median','tripAvg','perKm'].includes(key) ? null : 0;
  if(key==='count')return rows.length;
  const distinct={reports:'report',trips:'trip',visits:'visit',clients:'client',techs:'tech'}[key];
  if(distinct)return new Set(rows.map(r=>r[distinct])).size;
  if(key==='km')return rows.reduce((a,r)=>a+r.km,0);
  if(key==='median'){
    const a=rows.map(r=>r.cents).sort((x,y)=>x-y), i=Math.floor(a.length/2);
    return a.length%2?a[i]:(a[i-1]+a[i])/2;
  }
  if(key==='hotel'||key==='food')return rows.reduce((a,r)=>a+(r.category===(key==='hotel'?categories[2]:categories[1])?r.cents:0),0);
  const total=rows.reduce((a,r)=>a+r.cents,0);
  const divisor=key==='average'?rows.length:key==='tripAvg'?value(rows,'trips'):key==='perKm'?value(rows,'km'):1;
  return divisor?total/divisor:null;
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
  const series = (rows,a,b) => {
    const map=new Map(groups(rows,'date',metric,grain).map(g=>[g.name,g]));
    const out=[], seen=new Set();
    for(let i=days(a);i<=days(b);i++){
      const k=periodOf(iso(i),grain);
      if(seen.has(k))continue;
      seen.add(k);out.push(map.get(k)||{name:k,value:value([],metric),rows:[]});
    }
    return out;
  };
  const now=series(current,start,end);
  return {now,before:previousDates?series(previous,...previousDates):[]};
}
