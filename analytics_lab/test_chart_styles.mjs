import assert from 'node:assert/strict';
import {test} from 'node:test';
import {newSettings,resolveStyle,validateSettings,readSettings,presets,statusPalette,barFinish,paletteFor,checkedStyle} from './assets/lab-static/chart-styles.mjs';
import {finishes,identityDefault,referencePageAppearance,shortPeriodWidth,validateIdentity,validatePageAppearance} from './assets/lab-static/identity.mjs';

test('defaults and presets have distinct finishes without analytical fields',()=>{
  const recommended=newSettings();
  assert.equal(resolveStyle(recommended,'trend','evolution').style,'highlighted');
  assert.equal(resolveStyle(recommended,'trend','km-trend').style,'dots');
  assert.equal(resolveStyle(recommended,'vertical','report-volume').style,'capsule');
  assert.ok(['original','finance','modern','editorial','graphite','graphiteReference','textures'].every(id=>Object.hasOwn(presets,id)));
  assert.equal(resolveStyle(newSettings('modern'),'radial','composition').style,'segments');
  assert.equal(resolveStyle(newSettings('editorial'),'radial','composition').style,'thin');
  assert.equal(resolveStyle(newSettings('original'),'radial','composition').style,'classic');
  assert.equal(statusPalette.light.length,5);
  assert.equal(new Set(statusPalette.dark).size,5);
});

test('Deep Chromatic resolves distinct accessible colorways for both themes',()=>{
  const forTheme=theme=>paletteFor('deepChromatic',{closest:()=>({dataset:{theme}})});
  const light=forTheme('light'),dark=forTheme('dark');
  assert.deepEqual(light,['#356CB5','#278B79','#A9741F','#7959AD','#B45365','#24798A','#687786']);
  assert.deepEqual(dark,['#6F9FE0','#45AD94','#D6A14B','#A78BDD','#DB7182','#57B4C5','#A0ADBA']);
  assert.equal(new Set(light).size,7);
  assert.equal(new Set(dark).size,7);
  assert.ok(light.every(color=>/^#[0-9A-F]{6}$/.test(color)));
});

test('reference preset and consolidated page appearance validate without changing legacy bundles',()=>{
  const reference=validateSettings({...newSettings('graphiteReference'),identity:{...identityDefault,theme:'dark'},page:{...referencePageAppearance,theme:'dark'}});
  assert.equal(resolveStyle(reference,'radial','composition','graphite').style,'floating');
  assert.equal(resolveStyle(reference,'trend','evolution','graphite').style,'highlighted');
  assert.equal(resolveStyle(reference,'chrome','evolution','graphite').style,'glass');
  assert.equal(reference.page.theme,'dark');
  assert.equal(reference.page.frame,'original');
  assert.equal(reference.page.navigation,'connected');
  assert.equal(reference.page.tabActiveSize,30);
  const pageDefaults=validatePageAppearance(referencePageAppearance);
  assert.equal(pageDefaults.sidebarPalette,'corporateSapphire');
  assert.equal(pageDefaults.sidebarFinish,'frostedGlass');
  assert.equal(pageDefaults.sidebarCustomColor,'#507DB4');
  assert.equal(pageDefaults.sidebarMarkerColor,'#B9D9FF');
  assert.equal(pageDefaults.sidebarBlueIntensity,.69);
  assert.equal(pageDefaults.sidebarBrightness,0);
  assert.equal(pageDefaults.sidebarGradientIntensity,.45);
  assert.equal(pageDefaults.sidebarGradientDirection,316);
  assert.equal(pageDefaults.sidebarTransparency,.29);
  assert.equal(pageDefaults.sidebarGlow,.64);
  assert.equal(pageDefaults.sidebarReflections,0);
  assert.equal(pageDefaults.sidebarBlur,9);
  assert.equal(pageDefaults.sidebarShadow,.34);
  assert.equal(pageDefaults.sidebarRadius,24);
  assert.equal(pageDefaults.sidebarHighlight,1);
  assert.equal(pageDefaults.sidebarHighlightExtent,.71);
  assert.equal(pageDefaults.sidebarHighlightDirection,109);
  assert.equal(pageDefaults.sidebarHighlightBlur,9);
  assert.equal(pageDefaults.sidebarMarkerSize,6);
  assert.equal(pageDefaults.sidebarMarkerDistance,11);
  assert.equal(pageDefaults.sidebarSpeed,570);
  assert.equal(pageDefaults.sidebarMarker,true);
  assert.equal(pageDefaults.sidebarSweepLightStart,'#001A40');
  assert.equal(pageDefaults.sidebarSweepLightEnd,'#003780');
  assert.equal(pageDefaults.sidebarSweepDarkStart,'#001A40');
  assert.equal(pageDefaults.sidebarSweepDarkEnd,'#003780');
  assert.equal(validatePageAppearance({sidebarFinish:'sapphireSweep'}).sidebarFinish,'sapphireSweep');
  assert.equal(validatePageAppearance({navigation:'classic',tabActiveSize:34,tabInactiveSize:12,tabCurve:10,tabSpeed:750}).navigation,'classic');
  const sidebar=validatePageAppearance({sidebarPalette:'deepAtlantic',sidebarFinish:'liquidGlass',sidebarCustomColor:'#3571AA',
    sidebarMarkerColor:'#B9D9FF',sidebarMarker:false,sidebarReflections:.68,sidebarSpeed:430});
  assert.equal(sidebar.sidebarPalette,'deepAtlantic');
  assert.equal(sidebar.sidebarFinish,'liquidGlass');
  assert.equal(sidebar.sidebarMarker,false);
  assert.throws(()=>validatePageAppearance({sidebarCustomColor:'url(https://invalid.local)'}));
  assert.equal(validatePageAppearance({frame:'petroleum',frameGap:10,frameRadius:20,contentRadius:18,contentPadding:20,shellShadow:.5,surfaceContrast:.5,sidebarTint:.4}).frame,'petroleum');
  assert.equal(validateSettings(newSettings()).page,undefined);
  assert.throws(()=>validateSettings({...newSettings(),page:{theme:'auto'}}));
  assert.throws(()=>validatePageAppearance({frame:'unknown'}));
  assert.throws(()=>validatePageAppearance({frameGap:40}));
  assert.throws(()=>validatePageAppearance({tabSpeed:100}));
  assert.throws(()=>validatePageAppearance({navigation:'experimental-unknown'}));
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

test('Divergent Gradient preserva cores direcionais e controles na validação de estilo',()=>{
  const style=resolveStyle(newSettings(),'divergent','spot-chart');
  assert.equal(style.style,'gradient');
  assert.equal(style.positiveColor,'#176581');
  assert.equal(style.negativeColor,'#16815a');
  assert.equal(style.tooltips,'show');
  const customized=checkedStyle('divergent',{...style,positiveColor:'#2468aa',negativeColor:'#20835f',
    centerOpacity:.35,valueLabels:'hide',tooltips:'hide'},'spot-chart');
  assert.equal(customized.positiveColor,'#2468aa');
  assert.equal(customized.negativeColor,'#20835f');
  assert.equal(customized.centerOpacity,.35);
  assert.equal(customized.valueLabels,'hide');
  assert.equal(customized.tooltips,'hide');
  assert.throws(()=>checkedStyle('divergent',{tooltips:'sometimes'},'spot-chart'),/Opção visual inválida/);
});
