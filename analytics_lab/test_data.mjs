import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {generate,filtered,groups,value,comparison,alignedTrend,START,END,financialReconciliation} from './assets/lab-static/data.mjs';

const catalog=JSON.parse(readFileSync(new URL('./assets/lab-static/geo/catalog.json',import.meta.url)));
const {rows}=generate(catalog);

test('dataset deterministico e dimensoes coerentes',()=>{
  assert.deepEqual(generate(catalog).rows,rows);
  assert.equal(rows.length,8000);
  for(const [m,n] of Object.entries({reports:1500,techs:45,clients:100}))assert.equal(value(rows,m),n);
  assert.equal(new Set(rows.map(r=>r.company)).size,4);
  assert.ok(new Set(rows.map(r=>r.city)).size>=150);
  assert.equal(new Set(rows.map(r=>r.state)).size,27);
  assert.ok(rows.every(r=>r.city.startsWith(r.state)&&r.date>=START&&r.date<=END&&Number.isSafeInteger(r.cents)));
});

test('total, media, mediana, distintos e divisao por zero',()=>{
  const sample=[{cents:250,report:1,trip:1,visits:1,client:'A',km:0},{cents:350,report:1,trip:1,client:'A',km:0}];
  assert.equal(value(sample,'total'),600);
  assert.equal(value(sample,'average'),300);
  assert.equal(value(sample,'median'),300);
  assert.equal(value(sample,'reports'),1);
  assert.equal(value(sample,'clients'),1);
  assert.equal(value(sample,'tripAvg'),600);
  assert.equal(value(sample,'perKm'),null);
  assert.equal(value([],'average'),null);
});

test('filtros combinados e reconciliacao do drill-through',()=>{
  const seed=rows.find(r=>r.date>='2026-09-01');
  const filter={state:[seed.state],city:[seed.city],payer:[seed.payer],category:[seed.category]};
  const subset=filtered(rows,filter,'2026-09-01',END);
  assert.ok(subset.length);
  assert.ok(subset.every(r=>Object.keys(filter).every(k=>filter[k].includes(r[k]))));
  const aggregation=groups(subset,'client','total','month','company');
  assert.equal(aggregation.reduce((s,g)=>s+g.value,0),value(subset,'total'));
  assert.equal(aggregation.reduce((s,g)=>s+g.rows.length,0),subset.length);
  assert.equal(groups(subset,'state','clients')[0].value,new Set(subset.map(r=>r.client)).size);
  assert.deepEqual(filtered(rows,{state:['99'],city:[seed.city]},START,END),[]);
});

test('comparacao de periodos e granularidades',()=>{
  assert.deepEqual(comparison('2026-11-01','2026-11-30','prev'),['2026-10-02','2026-10-31']);
  assert.deepEqual(comparison('2024-02-29','2024-03-05','year'),['2023-02-28','2023-03-05']);
  const dates=comparison('2026-11-01','2026-11-30','prev');
  const a=filtered(rows,{},'2026-11-01','2026-11-30'), b=filtered(rows,{},...dates);
  const trend=alignedTrend(a,b,'total','day','2026-11-01','2026-11-30',dates);
  assert.equal(trend.now.length,30);
  assert.equal(trend.before.length,30);
  assert.equal(trend.now.reduce((s,g)=>s+g.value,0),value(a,'total'));
  assert.equal(trend.before.reduce((s,g)=>s+g.value,0),value(b,'total'));
});

test('reconcilia solicitado, aprovado, removido e ainda nao decidido',()=>{
  const totals=groups(rows,'status','total');
  assert.equal(totals.reduce((sum,g)=>sum+g.value,0),value(rows,'total'));
  const undecided=rows.filter(r=>!['Aprovado','Rejeitado'].includes(r.status));
  assert.equal(value(undecided,'approved')+value(undecided,'removed'),0);
  assert.equal(value(rows,'total'),value(rows,'approved')+value(rows,'removed')+value(undecided,'total'));
  assert.ok(rows.every(r=>r.approvedCents<=r.cents&&Number.isInteger(r.approvedCents)));
  assert.equal(groups(rows,'date','total','year').length,2);
});

test('reconciliacao financeira preserva centavos e saldo residual',()=>{
  const sample=[{cents:1250,approvedCents:700,removedCents:150},{cents:399,approvedCents:0,removedCents:0}];
  assert.deepEqual(financialReconciliation(sample),{requested:1649,approved:700,removed:150,undecided:799});
  assert.equal(financialReconciliation([]).undecided,0);
  const all=financialReconciliation(rows);
  assert.equal(all.requested,all.approved+all.removed+all.undecided);
});

test('comparacao mensal preserva bordas sem ponto sem rotulo',()=>{
  const range=['2026-09-02','2026-11-30'];
  const dates=comparison(...range,'prev');
  const a=filtered(rows,{},...range), b=filtered(rows,{},...dates);
  const result=alignedTrend(a,b,'total','month',...range,dates);
  assert.equal(result.now.length,3);
  assert.equal(result.before.length,result.now.length);
  assert.equal(result.before[0].range[0],dates[0]);
  assert.equal(result.before.at(-1).range[1],dates[1]);
  assert.equal(result.before.reduce((sum,g)=>sum+g.value,0),value(b,'total'));
});

test('faixas filtram relatorio completo mesmo com categorias selecionadas',()=>{
  const report=groups(rows,'report','total').find(g=>g.rows.some(r=>r.km>0)&&g.rows.some(r=>r.cents<g.value));
  const sample=report.rows.find(r=>r.km>0);
  const filters={category:[sample.category],type:[sample.type],beneficiary:[sample.beneficiary]};
  const result=filtered(rows,filters,START,END,{reportCents:[report.value,report.value],reportKm:[sample.reportKm,sample.reportKm]});
  assert.ok(result.some(r=>r.id===sample.id));
  assert.ok(result.every(r=>r.category===sample.category&&r.reportCents===report.value&&r.reportKm===sample.reportKm));
  assert.ok(sample.cents<report.value);
});

test('medias por despesa, por relatorio e por relatorio com KM nao se confundem',()=>{
  const sample=[{report:1,cents:100,km:100},{report:1,cents:200,km:50},{report:2,cents:600,km:0}];
  assert.equal(value(sample,'average'),300);
  assert.equal(value(sample,'median'),200);
  assert.equal(value(sample,'reportAvg'),450);
  assert.equal(value(sample,'kmAvg'),150);
  assert.equal(value(sample.filter(r=>!r.km),'kmAvg'),null);
  assert.equal(value([],'reportAvg'),null);
});
