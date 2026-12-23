import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {generate,filtered,value} from './assets/lab-static/data.mjs';
import {filterFinanceInvestigationRows,financeInvestigationDateRange,financeInvestigationLevel,financialAllocationRows,financialGroups,financialReports,financialTimeline,financialTimelineSeries,financialTotals,reconcileFinance} from './assets/lab-static/finance.mjs';

const catalog=JSON.parse(readFileSync(new URL('./assets/lab-static/geo/catalog.json',import.meta.url)));
const {rows}=generate(catalog);
const measures=['requested','approved','removed','undecided'];

test('colunas sucessivas e tabela compartilham o lançamento exato do cliente rateado',()=>{
  const split=rows.find(row=>row.clientAllocations.length===2&&row.clientAllocations[0].client!==row.clientAllocations[1].client);
  const allocation=split.clientAllocations[1];
  const client=financeInvestigationLevel([split],'client',false,'removed').find(node=>node.name===allocation.client);
  const category=financeInvestigationLevel(client.rows,'category',false,'removed')[0];
  const payer=financeInvestigationLevel(category.rows,'payer',false,'removed')[0];
  const report=financeInvestigationLevel(payer.rows,null,false,'removed')[0];
  const expense=financeInvestigationLevel(report.rows,null,true,'removed')[0];
  assert.deepEqual(expense.segment,{expense:split.id});
  assert.deepEqual(expense.totals,client.totals);
  assert.equal(expense.totals.requested,allocation.requestedCents);
  assert.equal(expense.rows[0].reportCents,split.reportCents);
  assert.equal(expense.rows[0].client,allocation.client);
  assert.deepEqual(financeInvestigationLevel([],null,false,'removed'),[]);
});

test('reconciliação do conjunto financeiro fecha em centavos e conta entidades distintas',()=>{
  const total=reconcileFinance(rows);
  assert.equal(total.balanced,true);
  assert.equal(total.requested,total.approved+total.removed+total.undecided);
  assert.equal(total.expenseCount,new Set(rows.map(row=>row.id)).size);
  assert.equal(total.reportCount,new Set(rows.map(row=>row.report)).size);
  assert.ok(total.approved>0&&total.removed>0&&total.undecided>0);
});

test('agrupamentos primário e cruzado conservam todos os quatro valores',()=>{
  const total=financialTotals(rows);
  for(const dimension of ['category','tech','company','area','center','payer','beneficiary']){
    const groups=financialGroups(rows,dimension,'requested');
    for(const key of measures)assert.equal(groups.reduce((sum,group)=>sum+group.totals[key],0),total[key],dimension+' '+key);
  }
  const primary=financialGroups(rows,'category');
  const crossed=primary.flatMap(group=>financialGroups(group.rows,'payer'));
  for(const key of measures)assert.equal(crossed.reduce((sum,group)=>sum+group.totals[key],0),total[key],key);
});

test('rateios de cliente particionam centavos sem inflar o total e mantêm a contagem distinta',()=>{
  const split=rows.find(row=>row.clientAllocations.length===2);
  assert.ok(split);
  const groups=financialGroups([split],'client');
  assert.equal(groups.length,2);
  for(const key of measures)assert.equal(groups.reduce((sum,group)=>sum+group.totals[key],0),financialTotals([split])[key]);
  assert.equal(groups.reduce((sum,group)=>sum+group.expenseCount,0),2);
  assert.equal(new Set(groups.flatMap(group=>group.rows.map(row=>row.id)).filter(id=>id===split.id)).size,1);
  const byCategory=financialGroups(rows,'category').flatMap(group=>financialGroups(group.rows,'client'));
  for(const key of measures)assert.equal(byCategory.reduce((sum,group)=>sum+group.totals[key],0),financialTotals(rows)[key]);
});

test('solicitações corporativas entram no custo geral, mas não viram cobrança ou rateio de cliente',()=>{
  const corporate={id:-2000000000001,report:'DA-0001',identifier:'DA-0001',corporateRequest:true,
    source:'Solicitação corporativa',modality:'Alimentação',category:'Alimentação',client:'',
    clientAllocations:[],cents:10000,corporateCostCents:10000,approvedCents:9000,removedCents:1000,
    companyPaidCents:3000,employeeReimbursementCents:6000,advanceCents:1000};
  assert.equal(financialTotals([corporate]).requested,10000);
  assert.equal(financialTotals([corporate]).approved,9000);
  assert.equal(financialTotals([corporate]).corporateCost,10000);
  assert.equal(financialTotals([corporate]).companyPaid,3000);
  assert.equal(financialTotals([corporate]).employeeReimbursement,6000);
  assert.equal(financialTotals([corporate]).advance,1000);
  assert.equal(value([corporate],'corporateCost'),10000);
  assert.equal(value([corporate],'companyPaid'),3000);
  assert.equal(value([corporate],'employeeReimbursement'),6000);
  assert.equal(value([corporate],'advance'),1000);
  assert.equal(financialTotals([corporate]).requested,financialTotals([corporate]).corporateCost);
  assert.notEqual(financialTotals([corporate]).corporateCost+financialTotals([corporate]).advance,
    financialTotals([corporate]).requested);
  assert.deepEqual(financialAllocationRows([corporate],'client'),[]);
  assert.deepEqual(financialGroups([corporate],'client','corporateCost'),[]);
  assert.equal(financialGroups([corporate],'source')[0].name,'Solicitação corporativa');
  assert.equal(financialGroups([corporate],'modality')[0].name,'Alimentação');
  assert.match(financeInvestigationLevel([corporate],null,false,'requested')[0].name,/DA-0001/);
});

test('medidas financeiras especializadas reconciliam por empresa, colaborador e modalidade',()=>{
  const rows=[
    {id:-1,report:'DA-0001',corporateRequest:true,source:'Solicitação corporativa',modality:'Alimentação',company:'ControlSul',category:'Alimentação',payer:'Colaborador',cents:10000,corporateCostCents:10000,approvedCents:8000,removedCents:2000,companyPaidCents:0,employeeReimbursementCents:8000,advanceCents:3000},
    {id:-2,report:'DH-0002',corporateRequest:true,source:'Solicitação corporativa',modality:'Hospedagem',company:'ControlSul',category:'Hospedagem',payer:'Empresa',cents:5000,corporateCostCents:5000,approvedCents:5000,removedCents:0,companyPaidCents:5000,employeeReimbursementCents:0,advanceCents:0},
  ];
  const totals=financialTotals(rows);
  for(const dimension of ['source','modality','company','category']){
    const groups=financialGroups(rows,dimension,'corporateCost');
    assert.equal(groups.reduce((sum,group)=>sum+group.totals.corporateCost,0),totals.corporateCost);
    assert.equal(groups.reduce((sum,group)=>sum+group.totals.companyPaid,0),totals.companyPaid);
    assert.equal(groups.reduce((sum,group)=>sum+group.totals.employeeReimbursement,0),totals.employeeReimbursement);
    assert.equal(groups.reduce((sum,group)=>sum+group.totals.advance,0),totals.advance);
  }
  assert.equal(totals.requested,15000);
  assert.equal(totals.approved,13000);
  assert.equal(totals.removed,2000);
  assert.equal(totals.corporateCost,15000);
  assert.equal(totals.companyPaid+totals.employeeReimbursement,totals.approved);
  assert.equal(totals.advance,3000);
});

test('relatórios e despesas preservam valor do recorte separado do valor integral',()=>{
  const split=rows.find(row=>row.clientAllocations.length===2);
  const allocation=financialGroups([split],'client')[0];
  const report=financialReports(allocation.rows)[0];
  const integral=financialTotals(rows.filter(row=>row.report===split.report));
  assert.equal(report.totals.requested,allocation.totals.requested);
  assert.ok(report.totals.requested<integral.requested);
  assert.equal(report.expenseCount,1);
  assert.equal(report.rows[0].cents,split.cents);
});

test('séries temporais mensal, trimestral e anual reconciliam ao universo',()=>{
  for(const grain of ['month','quarter','year']){
    const buckets=financialTimeline(rows,grain);
    const total=financialTotals(rows);
    for(const key of measures)assert.equal(buckets.reduce((sum,bucket)=>sum+bucket.totals[key],0),total[key],grain+' '+key);
  }
});

test('recorte local da Mesa resolve mês, ano, semana ISO e intervalo personalizado',()=>{
  assert.deepEqual(financeInvestigationDateRange({mode:'month',value:'2024-02'}),{start:'2024-02-01',end:'2024-02-29',invalid:false});
  assert.deepEqual(financeInvestigationDateRange({mode:'year',value:'2025'}),{start:'2025-01-01',end:'2025-12-31',invalid:false});
  assert.deepEqual(financeInvestigationDateRange({mode:'week',value:'2026-12-27'}),{start:'2026-12-21',end:'2026-12-27',invalid:false});
  assert.deepEqual(financeInvestigationDateRange({mode:'custom',start:'2026-03-04',end:'2026-03-17'}),{start:'2026-03-04',end:'2026-03-17',invalid:false});
  assert.equal(financeInvestigationDateRange({mode:'custom',start:'2026-03-18',end:'2026-03-17'}).invalid,true);
});

test('recorte da Mesa usa data do lançamento, fallback para início do RV e não altera as linhas de entrada',()=>{
  const source=[
    {id:1,date:'2026-01-12',expenseDate:'2026-02-01'},
    {id:2,date:'2026-02-14',expenseDate:''},
    {id:3,date:'2026-02-15'},
    {id:4,date:'2026-02-16',expenseDate:'data-inválida'},
  ];
  const result=filterFinanceInvestigationRows(source,{mode:'month',value:'2026-02'});
  assert.deepEqual(result.map(row=>row.id),[1,2,3]);
  assert.equal(source.length,4);
  assert.equal(filterFinanceInvestigationRows(source,{mode:'custom',start:'',end:'2026-02-28'}).length,0);
  assert.equal(filterFinanceInvestigationRows(source,{mode:'all'}),source);
});

test('série comparável omite apenas bucket fronteiriço mínimo, sem alterar totais nem recorte único',()=>{
  const previous=filtered(rows,{},'2026-06-04','2026-09-01');
  const current=filtered(rows,{},'2026-09-02','2026-11-30');
  const beforeSeries=financialTimelineSeries(previous,'month',['2026-06-04','2026-09-01']);
  const currentSeries=financialTimelineSeries(current,'month',['2026-09-02','2026-11-30']);
  assert.deepEqual(beforeSeries.map(bucket=>bucket.key),['2026-06','2026-07','2026-08']);
  assert.deepEqual(currentSeries.map(bucket=>bucket.key),['2026-09','2026-10','2026-11']);
  assert.equal(financialTotals(previous).requested,financialTotals(rows.filter(row=>row.date>='2026-06-04'&&row.date<='2026-09-01')).requested);
  assert.equal(financialTimelineSeries(filtered(rows,{},'2026-09-01','2026-09-01'),'month',['2026-09-01','2026-09-01']).length,1);
});

test('detalhes simulados cobrem contratos do ERP sem importar registros reais',()=>{
  assert.ok(rows.every(row=>row.expenseDate&&row.description&&row.documentNumber&&Array.isArray(row.attachments)));
  assert.ok(rows.some(row=>row.refusalReason));
  assert.ok(rows.some(row=>row.rejectionReason));
  assert.ok(rows.some(row=>row.observation));
  assert.ok(rows.some(row=>row.hasReceipt&&row.attachments.length));
  assert.ok(rows.some(row=>row.advanceCents>0));
  assert.ok(rows.every(row=>row.attachments.every(file=>file.source==='AnexoRelatorio (simulado)')));
});
