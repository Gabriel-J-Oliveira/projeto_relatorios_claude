import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {generate,filtered,groups,value,comparison,alignedTrend,START,END} from './assets/lab-static/data.mjs';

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
