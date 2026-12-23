const amountKeys=['requested','approved','removed','undecided'];

function centsFor(row,key){
  if(row.financeSlice&&Number.isInteger(row.financeSlice[key]))return row.financeSlice[key];
  if(key==='requested')return row.cents||0;
  if(key==='approved')return row.approvedCents||0;
  if(key==='removed')return row.removedCents||0;
  return (row.cents||0)-(row.approvedCents||0)-(row.removedCents||0);
}

export function financialTotals(rows){
  const totals=Object.fromEntries(amountKeys.map(key=>[key,0]));
  for(const row of rows)for(const key of amountKeys)totals[key]+=centsFor(row,key);
  const specialFields={corporateCost:'corporateCostCents',companyPaid:'companyPaidCents',
    employeeReimbursement:'employeeReimbursementCents',advance:'advanceCents'};
  for(const [key,field] of Object.entries(specialFields))totals[key]=rows.reduce((sum,row)=>{
    const allocated=row.financeSlice?.[key];
    return sum+(Number.isInteger(allocated)?allocated:(row[field]||0));
  },0);
  return totals;
}

export function financialAllocationRows(rows,dimension){
  if(dimension!=='client')return rows;
  return rows.flatMap(row=>{
    if(row.corporateRequest)return [];
    if(row.financeSlice?.clientAllocation)return [row];
    const allocations=row.clientAllocations||[{client:row.client,requestedCents:row.cents||0,
      approvedCents:row.approvedCents||0,removedCents:row.removedCents||0,
      undecidedCents:(row.cents||0)-(row.approvedCents||0)-(row.removedCents||0),
      source:'Cliente vinculado (simulado)'}];
    return allocations.map(allocation=>({...row,client:allocation.client,financeSlice:{
      requested:allocation.requestedCents,approved:allocation.approvedCents,
      removed:allocation.removedCents,undecided:allocation.undecidedCents,
      corporateCost:0,
      companyPaid:row.payer==='Empresa'?allocation.approvedCents:0,
      employeeReimbursement:row.payer==='Empresa'?0:allocation.approvedCents,
      advance:0,
      clientAllocation:true,allocationSource:allocation.source,
    }}));
  });
}

export function financialGroups(rows,dimension,measure='requested'){
  const bins=new Map();
  for(const row of financialAllocationRows(rows,dimension)){
    const name=row[dimension]??'Não informado';
    if(!bins.has(name))bins.set(name,[]);
    bins.get(name).push(row);
  }
  return [...bins].map(([name,items])=>({
    name,rows:items,totals:financialTotals(items),
    expenseCount:new Set(items.map(row=>row.id)).size,
    reportCount:new Set(items.map(row=>row.report)).size,
    value:financialTotals(items)[measure],
  })).sort((a,b)=>b.value-a.value||String(a.name).localeCompare(String(b.name),'pt-BR'));
}

export function financialReports(rows){
  const bins=new Map();
  for(const row of rows){
    if(!bins.has(row.report))bins.set(row.report,[]);
    bins.get(row.report).push(row);
  }
  return [...bins].map(([number,items])=>({number,rows:items,totals:financialTotals(items),
    expenseCount:new Set(items.map(row=>row.id)).size,
    title:items[0]?.reportPurpose||items[0]?.identifier||'Relatório sem finalidade'})).sort((a,b)=>String(a.number).localeCompare(String(b.number),'pt-BR'));
}

export function financeInvestigationLevel(rows,dimension,afterReport,measure){
  if(afterReport)return rows.map(row=>({
    type:'expense',segment:{expense:row.id},name:(row.corporateRequest?row.identifier:'#'+row.id)+' · '+(row.description||row.category),
    rows:[row],totals:financialTotals([row]),expenseCount:1,reportCount:1,
  }));
  if(dimension)return financialGroups(rows,dimension,measure).map(group=>({
    ...group,type:'group',segment:{dimension,value:group.name},
  }));
  return financialReports(rows).map(report=>({
    ...report,type:'report',segment:{report:report.number},reportCount:1,
    name:(report.rows[0]?.corporateRequest?String(report.number):'RV-'+String(report.number).padStart(4,'0'))+' · '+report.title,
  }));
}

export function financePeriodKey(date,grain='month'){
  if(grain==='year')return date.slice(0,4);
  if(grain==='quarter')return `${date.slice(0,4)} · T${Math.floor((Number(date.slice(5,7))-1)/3)+1}`;
  return date.slice(0,7);
}

const isoDate=value=>{
  const date=String(value||'').slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
  const parsed=new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date?null:date;
};

export function financeInvestigationDateRange(filter={}){
  const mode=filter?.mode||'all';
  if(mode==='all')return {start:null,end:null,invalid:false};
  if(mode==='month'&&/^\d{4}-\d{2}$/.test(filter.value||'')){
    const [year,month]=filter.value.split('-').map(Number);
    if(month<1||month>12)return {start:null,end:null,invalid:true};
    return {start:`${filter.value}-01`,end:new Date(Date.UTC(year,month,0)).toISOString().slice(0,10),invalid:false};
  }
  if(mode==='year'&&/^\d{4}$/.test(String(filter.value||''))){
    return {start:`${filter.value}-01-01`,end:`${filter.value}-12-31`,invalid:false};
  }
  if(mode==='week'){
    const selected=isoDate(filter.value);
    if(!selected)return {start:null,end:null,invalid:true};
    const start=new Date(`${selected}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate()-((start.getUTCDay()+6)%7));
    const end=new Date(start);end.setUTCDate(end.getUTCDate()+6);
    return {start:start.toISOString().slice(0,10),end:end.toISOString().slice(0,10),invalid:false};
  }
  if(mode==='custom'){
    const start=isoDate(filter.start),end=isoDate(filter.end);
    if(!start||!end||start>end)return {start:null,end:null,invalid:true};
    return {start,end,invalid:false};
  }
  return {start:null,end:null,invalid:true};
}

export function filterFinanceInvestigationRows(rows,filter={}){
  const range=financeInvestigationDateRange(filter);
  if(range.invalid)return [];
  if(!range.start)return rows;
  return rows.filter(row=>{
    const date=isoDate(row.expenseDate||row.date);
    return date!==null&&date>=range.start&&date<=range.end;
  });
}

export function financialTimeline(rows,grain='month'){
  const bins=new Map();
  for(const row of rows){
    const key=financePeriodKey(row.date,grain);
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(row);
  }
  return [...bins].map(([key,items])=>({
    key,rows:items,totals:financialTotals(items),
    start:items.reduce((min,row)=>row.date<min?row.date:min,items[0].date),
    end:items.reduce((max,row)=>row.date>max?row.date:max,items[0].date),
  })).sort((a,b)=>a.start.localeCompare(b.start));
}

export function financialTimelineSeries(rows,grain='month',range=null){
  const buckets=financialTimeline(rows,grain);
  if(!range||buckets.length<2)return buckets;
  const rangeStart=Date.parse(`${range[0]}T00:00:00Z`),rangeEnd=Date.parse(`${range[1]}T00:00:00Z`);
  return buckets.filter(({key})=>{
    let year,monthStart,monthEnd;
    if(grain==='year'){
      year=Number(key);monthStart=1;monthEnd=12;
    }else if(grain==='quarter'){
      const match=key.match(/^(\d{4}) · T([1-4])$/);if(!match)return true;
      year=Number(match[1]);monthStart=(Number(match[2])-1)*3+1;monthEnd=monthStart+2;
    }else{
      const match=key.match(/^(\d{4})-(\d{2})$/);if(!match)return true;
      year=Number(match[1]);monthStart=monthEnd=Number(match[2]);
    }
    const bucketStart=Date.UTC(year,monthStart-1,1),bucketEnd=Date.UTC(year,monthEnd,0);
    const overlap=Math.max(0,Math.min(bucketEnd,rangeEnd)-Math.max(bucketStart,rangeStart)+86400000);
    return overlap/(bucketEnd-bucketStart+86400000)>=.2;
  });
}

export function reconcileFinance(rows){
  const totals=financialTotals(rows);
  return {...totals,reconciled:totals.approved+totals.removed+totals.undecided,
    balanced:totals.requested===totals.approved+totals.removed+totals.undecided,
    expenseCount:new Set(rows.map(row=>row.id)).size,
    reportCount:new Set(rows.map(row=>row.report)).size};
}
