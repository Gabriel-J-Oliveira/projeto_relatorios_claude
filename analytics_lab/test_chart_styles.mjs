import assert from 'node:assert/strict';
import {test} from 'node:test';
import {newSettings,resolveStyle,validateSettings,readSettings,presets,statusPalette,barFinish} from './assets/lab-static/chart-styles.mjs';

test('defaults and presets have distinct finishes without analytical fields',()=>{
  const recommended=newSettings();
  assert.equal(resolveStyle(recommended,'trend','evolution').style,'highlighted');
  assert.equal(resolveStyle(recommended,'trend','km-trend').style,'dots');
  assert.equal(resolveStyle(recommended,'vertical','report-volume').style,'capsule');
  assert.deepEqual(Object.keys(presets),['original','finance','modern','editorial']);
  assert.equal(resolveStyle(newSettings('modern'),'radial','composition').style,'segments');
  assert.equal(resolveStyle(newSettings('editorial'),'radial','composition').style,'thin');
  assert.equal(resolveStyle(newSettings('original'),'radial','composition').style,'classic');
  assert.equal(statusPalette.light.length,5);
  assert.equal(new Set(statusPalette.dark).size,5);
});

test('chart override takes precedence without modifying another target',()=>{
  const a=newSettings('finance');
  a.families.trend={style:'dual',line:2};
  a.charts.trend={evolution:{style:'dots',line:4}};
  const restored=validateSettings(JSON.parse(JSON.stringify(a)));
  assert.equal(resolveStyle(restored,'trend','evolution').line,4);
  assert.equal(resolveStyle(restored,'trend','km-trend').line,2);
  assert.equal(resolveStyle(restored,'radial','composition').style,'soft');
});

test('import fails closed on unknown scope, invalid CSS, ranges and incompatible ratios',()=>{
  const invalid=[
    {families:{unknown:{style:'classic'}}},
    {families:{trend:{style:'capsule'}}},
    {families:{trend:{color:'url(https://invalid.local)'}}},
    {families:{trend:{line:33}}},
    {families:{radial:{style:'multi'}}},
    {charts:{trend:{dashboard:{style:'dots'}}}},
    {families:{horizontal:{denominator:100}}},
    {version:2},
  ];
  invalid.forEach(entry=>assert.throws(()=>validateSettings({...newSettings(),...entry}),TypeError));
  assert.throws(()=>validateSettings(JSON.parse('{"version":1,"preset":"original","families":{"__proto__":{}},"charts":{}}')));
  assert.deepEqual(readSettings('bad JSON'),newSettings());
});

test('ghost and striped are paint options, not synthetic reference series',()=>{
  const basis=resolveStyle(newSettings(),'vertical','report-volume');
  const ghost=barFinish({...basis,style:'ghost'},'#345bc1','#ffffff');
  assert.equal(ghost.showBackground,true);
  assert.equal(ghost.data,undefined);
  assert.equal(barFinish({...basis,style:'ghost'},'#345bc1','#ffffff',{stacked:true,background:false}).showBackground,false);
  assert.equal(barFinish({...basis,style:'striped'},'#345bc1','#ffffff').itemStyle.decal.symbol,'rect');
});
