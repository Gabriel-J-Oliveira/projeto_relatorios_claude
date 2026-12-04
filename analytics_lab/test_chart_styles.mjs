import assert from 'node:assert/strict';
import {test} from 'node:test';
import {newSettings,resolveStyle,validateSettings,readSettings,presets,statusPalette,barFinish} from './assets/lab-static/chart-styles.mjs';
import {finishes,identityDefault,shortPeriodWidth,validateIdentity} from './assets/lab-static/identity.mjs';

test('defaults and presets have distinct finishes without analytical fields',()=>{
  const recommended=newSettings();
  assert.equal(resolveStyle(recommended,'trend','evolution').style,'highlighted');
  assert.equal(resolveStyle(recommended,'trend','km-trend').style,'dots');
  assert.equal(resolveStyle(recommended,'vertical','report-volume').style,'capsule');
  assert.ok(['original','finance','modern','editorial','graphite','textures'].every(id=>Object.hasOwn(presets,id)));
  assert.equal(resolveStyle(newSettings('modern'),'radial','composition').style,'segments');
  assert.equal(resolveStyle(newSettings('editorial'),'radial','composition').style,'thin');
  assert.equal(resolveStyle(newSettings('original'),'radial','composition').style,'classic');
  assert.equal(statusPalette.light.length,5);
  assert.equal(new Set(statusPalette.dark).size,5);
});

test('Graphite defaults do not override saved styles or the original identity',()=>{
  const fresh=newSettings();
  assert.equal(resolveStyle(fresh,'radial','composition','graphite').style,'floating');
  assert.equal(resolveStyle(fresh,'radial','report-status','graphite').style,'soft');
  assert.equal(resolveStyle(fresh,'radial','composition','original').style,'soft');
  fresh.charts.radial={composition:{style:'thin'}};
  assert.equal(resolveStyle(fresh,'radial','composition','graphite').style,'thin');
});

test('identity export is additive and validated; legacy bundles do not reset it',()=>{
  const old=newSettings('original');
  assert.deepEqual(validateSettings(old),old);
  const design=validateIdentity({...identityDefault,...finishes.expressive,finish:'expressive',font:'inter',integrated:false});
  const next=validateSettings({...newSettings('textures'),identity:design,families:{horizontal:{style:'striped-segment',texture:.3,angle:45,spacing:7}}});
  assert.deepEqual(next.identity,design);
  assert.equal(next.families.horizontal.texture,.3);
  assert.throws(()=>validateSettings({...old,identity:{...design,glass:.95}}));
  assert.throws(()=>validateSettings({...old,identity:{...design,font:'url(https://invalid.local)'}}));
  assert.throws(()=>validateSettings({...old,identity:{...design,theme:'neon'}}));
  assert.throws(()=>validateSettings({...old,families:{horizontal:{style:'striped-segment',angle:200}}}));
});

test('short volumes reserve up to 86 pixels per group without synthetic periods',()=>{
  assert.equal(shortPeriodWidth(1,700),86);
  assert.equal(shortPeriodWidth(4,700),344);
  assert.equal(shortPeriodWidth(4,300),222);
  assert.equal(shortPeriodWidth(6,700),null);
  assert.equal(shortPeriodWidth(0,350),null);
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
