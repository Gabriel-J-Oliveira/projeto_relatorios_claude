import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {generate,filtered,groups,value,comparison,START,END} from './assets/lab-static/data.mjs';
import {metricComparison,expenseCategoryVariations,sumCategoryVariation,leadingVariations} from './assets/lab-static/metric-spotlight.mjs';

const geo=JSON.parse(readFileSync(new URL('./assets/lab-static/geo/catalog.json',import.meta.url)));
const rows=generate(geo).rows;

test('variação por categoria reconcilia exatamente os totais dos dois períodos',()=>{
  const dates=comparison('2026-09-01','2026-11-30','prev');
  const current=filtered(rows,{},'2026-09-01','2026-11-30');
  const previous=filtered(rows,{},...dates);
  const deltas=expenseCategoryVariations(current,previous);
  assert.equal(sumCategoryVariation(deltas),value(current,'total')-value(previous,'total'));
  assert.ok(deltas.every(item=>item.currentCount===item.currentRows.length&&item.previousCount===item.previousRows.length));
  assert.ok(deltas.some(item=>item.delta>0));
  assert.ok(deltas.some(item=>item.delta<0));
  const leaders=leadingVariations(deltas);
  assert.equal(leaders.increase.delta,Math.max(...deltas.map(item=>item.delta)));
  assert.equal(leaders.reduction.delta,Math.min(...deltas.map(item=>item.delta)));
  assert.equal(deltas.reduce((sum,item)=>sum+item.currentRows.length,0),current.length);
  assert.equal(deltas.reduce((sum,item)=>sum+item.previousRows.length,0),previous.length);
});

test('percentual não inventa base quando o período comparativo está vazio',()=>{
  const current=[{category:'Alimentação',cents:100,report:1}], previous=[];
  const variation=expenseCategoryVariations(current,previous)[0];
  assert.equal(variation.previous,0);
  assert.equal(variation.percent,null);
  assert.equal(metricComparison(current,previous,'total',false).delta,null);
  assert.equal(metricComparison([],[],'average',true).percent,null);
});

test('categorias ausentes em um dos períodos são comparadas com zero sem perder registros',()=>{
  const current=[{category:'Alimentação',cents:500,report:1}], previous=[];
  const variation=expenseCategoryVariations(current,previous).find(item=>item.name==='Alimentação');
  assert.deepEqual({current:variation.current,previous:variation.previous,delta:variation.delta,
    currentCount:variation.currentCount,previousCount:variation.previousCount},
  {current:500,previous:0,delta:500,currentCount:1,previousCount:0});
  assert.equal(sumCategoryVariation(expenseCategoryVariations(current,previous)),500);
});
