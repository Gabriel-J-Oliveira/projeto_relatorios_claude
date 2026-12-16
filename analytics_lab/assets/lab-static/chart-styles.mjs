import {validateIdentity,validatePageAppearance} from './identity.mjs?v=12';

export const families = {
  vertical:{label:'Barras verticais', styles:{classic:'Classic',capsule:'Capsule',gradient:'Soft Gradient',ghost:'Ghost',striped:'Striped',lollipop:'Lollipop'}},
  trend:{label:'Evolução temporal',styles:{classic:'Classic',aurora:'Aurora',highlighted:'Highlighted',dual:'Dual Line',dots:'Dot Line'}},
  radial:{label:'Donuts e radiais',styles:{classic:'Original',soft:'Soft Ring',floating:'Floating Ring',thin:'Thin Ring',segments:'Segmented Bar','striped-segment':'Striped Segment',multi:'Multi Ring'}},
  horizontal:{label:'Barras horizontais',styles:{classic:'Classic',ranking:'Gradient Ranking',bullet:'Bullet Chart',progress:'Soft Progress',editorial:'Editorial',capsule:'Capsule','striped-segment':'Striped Segment'}},
  divergent:{label:'Variação divergente',styles:{gradient:'Divergent Gradient'}},
  spark:{label:'Sparklines',styles:{classic:'Classic',aurora:'Aurora compacto',dots:'Dot Line',editorial:'Editorial'}},
  chrome:{label:'Legendas e tooltips',styles:{classic:'Original',soft:'Soft',editorial:'Editorial',glass:'Glass'}},
};

export const targets = {
  vertical:{'report-volume':'Volume de relatórios','finance-distribution':'Distribuição de lançamentos por faixa','analysis-chart':'Explorador · análise personalizada'},
  trend:{evolution:'Evolução das despesas','report-avg':'Custo médio por relatório (período)','km-trend':'Evolução da quilometragem','finance-evolution':'Financeiro · reconciliação no tempo','client-history':'Clientes · relatórios ao longo do tempo','analysis-chart':'Explorador · análise personalizada'},
  radial:{composition:'Composição das despesas','report-status':'Status dos relatórios'},
  horizontal:{'category-avg':'Valor por categoria','report-avg':'Custo médio por relatório','km-trend':'Quilometragem por técnico',territory:'Rankings territoriais','finance-analysis':'Financeiro · composição por dimensão','analysis-chart':'Explorador · análise personalizada'},
  divergent:{'spot-chart':'Variação de despesas por categoria','finance-analysis':'Financeiro · variação por dimensão'},
  spark:{'spark-total':'Despesas','spark-average':'Valor médio','spark-reports':'Relatórios','spark-km':'Quilometragem'},
  chrome:{evolution:'Evolução das despesas',composition:'Composição das despesas','report-status':'Status dos relatórios','category-avg':'Valor por categoria','report-avg':'Custo médio por relatório','report-volume':'Volume de relatórios','km-trend':'Quilometragem',territory:'Mapa territorial','finance-analysis':'Financeiro · análise por dimensão','finance-distribution':'Financeiro · faixas de lançamento','finance-evolution':'Financeiro · reconciliação no tempo','client-history':'Clientes · relatórios ao longo do tempo','analysis-chart':'Explorador · análise personalizada'},
};

export const statusPalette = {
  light:['#64748b','#a66d00','#cb5a10','#15815a','#bc3d50'],
  dark:['#9eabc0','#e6bf52','#ed8c43','#48ba87','#ed7a87'],
};
export const chartPalettes={
  theme:null, slate:['#526fbb','#288d84','#8a69bc','#b77731','#4888b4','#b6657b','#6b7d96'],
  coast:['#157f91','#4273ce','#308966','#a270ca','#b86e31','#b35070','#627b91'],
  deepChromatic:{
    light:['#356CB5','#278B79','#A9741F','#7959AD','#B45365','#24798A','#687786'],
    dark:['#6F9FE0','#45AD94','#D6A14B','#A78BDD','#DB7182','#57B4C5','#A0ADBA'],
  },
};
export function paletteFor(key,node=globalThis.document?.documentElement){
  const palette=chartPalettes[key];
  if(!palette)return null;
  if(Array.isArray(palette))return palette;
  if(palette===null)return null;
  const theme=node?.closest?.('[data-theme]')?.dataset.theme||globalThis.document?.documentElement?.dataset.theme||'light';
  return palette[theme==='dark'?'dark':'light'];
}
const defaults={style:'classic', color:'', palette:'theme', gradient:.65, fill:.30, width:29, gap:24,
  radius:7, line:2.8, curve:.29, marker:6, markers:'auto', compare:'dashed',
  grid:'dashed', gridOpacity:.68, thickness:29, separation:3, diameter:84, track:.36,
  texture:.25,angle:36,spacing:5,opacity:.96,glow:.28,positiveColor:'#176581',negativeColor:'#16815a',centerOpacity:.72,valueLabels:'show',tooltips:'show'};
export const presets={
  original:{label:'Original',description:'Acabamento de referência do Lab 02',families:{}},
  finance:{label:'Soft Finance',description:'Preenchimentos suaves e comparações em destaque',
    families:{vertical:{style:'gradient'},trend:{style:'aurora'},radial:{style:'soft'},horizontal:{style:'ranking'},spark:{style:'aurora'},chrome:{style:'soft',gridOpacity:.62}}},
  modern:{label:'Modern Data',description:'Cápsulas, trilhos e marcadores definidos',
    families:{vertical:{style:'capsule',track:.20},trend:{style:'dots',line:2.4},radial:{style:'soft'},horizontal:{style:'ranking',track:.35},spark:{style:'dots'},chrome:{style:'soft'}},
    charts:{radial:{composition:{style:'segments'}},vertical:{'report-volume':{style:'ghost'}}}},
  editorial:{label:'Editorial',description:'Linhas finas, grades leves e anéis delgados',
    families:{vertical:{style:'classic',width:19,radius:2},trend:{style:'dual',line:1.7,curve:0,fill:.09},radial:{style:'thin'},horizontal:{style:'editorial',radius:2},spark:{style:'editorial'},chrome:{style:'editorial',gridOpacity:.36}}},
  graphite:{label:'Graphite & Petroleum',description:'Anel flutuante, linhas petróleo e tooltips elevados',
    families:{vertical:{style:'capsule'},trend:{style:'aurora'},radial:{style:'soft'},horizontal:{style:'ranking'},spark:{style:'aurora'},chrome:{style:'glass'}},
    charts:{radial:{composition:{style:'floating'}},trend:{evolution:{style:'highlighted'}}}},
  graphiteReference:{label:'Graphite & Petroleum — Referência homologada',description:'Identidade e estilos aprovados no Analytics Lab 04',
    families:{vertical:{style:'capsule'},trend:{style:'aurora'},radial:{style:'soft'},horizontal:{style:'ranking'},spark:{style:'aurora'},chrome:{style:'glass'}},
    charts:{vertical:{'report-volume':{style:'capsule'}},trend:{evolution:{style:'highlighted'},'km-trend':{style:'dots'}},
      radial:{composition:{style:'floating'},'report-status':{style:'soft'}},horizontal:{'report-avg':{style:'capsule'},territory:{style:'ranking'}}}},
  textures:{label:'Striped Segment',description:'Textura diagonal em composições e rankings',
    families:{horizontal:{style:'striped-segment'},chrome:{style:'glass'}},charts:{radial:{composition:{style:'striped-segment'}}}},
};
const initialCharts={vertical:{'report-volume':{style:'capsule'}},trend:{evolution:{style:'highlighted'},'km-trend':{style:'dots'}},
  horizontal:{'report-avg':{style:'capsule'},territory:{style:'ranking'}}};

const enumFields={palette:Object.keys(chartPalettes),markers:['auto','show','hide'],compare:['dashed','dotted','solid'],grid:['dashed','solid','none'],valueLabels:['show','hide'],tooltips:['show','hide']};
export const ranges={gradient:[0,1,.05],fill:[0,.75,.05],width:[8,48,1],gap:[8,65,1],radius:[0,15,1],
  line:[1,5,.2],curve:[0,.45,.05],marker:[3,13,1],gridOpacity:[0,1,.05],centerOpacity:[0,1,.05],thickness:[12,48,1],
  separation:[0,6,1],diameter:[60,91,1],track:[0,.85,.05],
  texture:[0,.55,.01],angle:[0,85,1],spacing:[2,12,1],opacity:[.45,1,.01],glow:[0,.6,.01]};
export const sliders={
  vertical:['gradient','width','gap','radius','track','glow'],
  trend:['gradient','fill','line','curve','marker','glow'],
  radial:['gradient','thickness','separation','diameter','radius','texture','angle','spacing','opacity','glow'],
  horizontal:['gradient','width','gap','radius','track','separation','texture','angle','spacing','opacity','glow'],
  divergent:['gradient','width','gap','radius','centerOpacity','gridOpacity'],
  spark:['gradient','fill','line','curve','marker','glow'],
  chrome:['gridOpacity','opacity'],
};

export const newSettings=(preset='recommended')=>({version:1,preset,families:{},charts:{}});
export const chartCompatible=(family,style,id)=>family!=='radial'||style!=='multi'||!id;
function object(value){
  return value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;
}
function assert(test,message){if(!test)throw new TypeError(message)}
export function checkedStyle(family,source,id){
  assert(object(source),'Estilo inválido.');
  const out={};
  for(const [key,value] of Object.entries(source)){
    if(key==='style'){
      assert(Object.hasOwn(families[family].styles,value)&&chartCompatible(family,value,id)&&
        (family!=='radial'||value!=='multi'),'Estilo incompatível com o destino.');
    }else if(['color','positiveColor','negativeColor'].includes(key))assert(typeof value==='string'&&(value===''||/^#[0-9a-f]{6}$/i.test(value)),'Cor inválida.');
    else if(Object.hasOwn(ranges,key)){
      const [min,max]=ranges[key];assert(Number.isFinite(value)&&value>=min&&value<=max,'Controle fora do intervalo.');
    }else if(Object.hasOwn(enumFields,key))assert(enumFields[key].includes(value),'Opção visual inválida.');
    else throw new TypeError('Controle desconhecido.');
    out[key]=value;
  }
  return out;
}
export function validateSettings(source){
  assert(object(source)&&source.version===1&&Object.keys(source).every(k=>['version','preset','families','charts','identity','page'].includes(k)),'Formato de configuração inválido.');
  assert(source.preset==='recommended'||Object.hasOwn(presets,source.preset),'Preset desconhecido.');
  assert(object(source.families)&&object(source.charts),'Escopo inválido.');
  const out=newSettings(source.preset);
  if(Object.hasOwn(source,'identity'))out.identity=validateIdentity(source.identity);
  if(Object.hasOwn(source,'page'))out.page=validatePageAppearance(source.page);
  for(const [family,style] of Object.entries(source.families)){
    assert(Object.hasOwn(families,family),'Família desconhecida.');
    out.families[family]=checkedStyle(family,style);
  }
  for(const [family,settings] of Object.entries(source.charts)){
    assert(Object.hasOwn(families,family)&&object(settings),'Família desconhecida.');
    for(const [id,style] of Object.entries(settings)){
      assert(Object.hasOwn(targets[family],id),'Gráfico desconhecido.');
      (out.charts[family]??={})[id]=checkedStyle(family,style,id);
    }
  }
  return out;
}
export function readSettings(raw){
  try{return validateSettings(JSON.parse(raw))}catch{return newSettings()}
}
export function resolveStyle(settings,family,id,identity){
  const preset=presets[settings.preset]||presets.finance;
  const specific=settings.preset==='recommended'?initialCharts:preset.charts;
  const identityStyle=settings.preset==='recommended'&&identity==='graphite'?
    family==='radial'&&id==='composition'?{style:'floating'}:family==='chrome'?{style:'glass'}:null:null;
  return {...defaults,...(family==='divergent'?{style:'gradient'}:{}),...preset.families[family],...specific?.[family]?.[id],...identityStyle,...settings.families[family],...settings.charts[family]?.[id]};
}
export const originalStyle=(family)=>resolveStyle(newSettings('original'),family);

export function alpha(color,opacity){
  if(/^#[0-9a-f]{6}$/i.test(color))return color+Math.round(Math.max(0,Math.min(1,opacity))*255).toString(16).padStart(2,'0');
  return color;
}
export function fillGradient(color,style,horizontal=false,area=false){
  const start=area?style.fill:style.opacity, end=area?style.fill*(1-style.gradient)*.30:style.opacity*(1-style.gradient*.64);
  return new echarts.graphic.LinearGradient(0,0,horizontal?1:0,horizontal?0:1,
    [{offset:0,color:alpha(color,start)},{offset:1,color:alpha(color,end)}]);
}
export function barFinish(style,color,surface,{horizontal=false,stacked=false,background=true}={}){
  const name=style.style;
  const striped=name==='striped-segment';
  const gradient=striped||['gradient','ranking','bullet'].includes(name);
  const showBackground=background&&(striped||['ghost','ranking','bullet','progress'].includes(name)||name==='capsule'&&style.track<.22);
  const radius=striped?Math.min(style.radius+4,style.width/2):['capsule','ghost','progress','ranking','bullet'].includes(name)?Math.min(style.radius+4,style.width/2):style.radius;
  const rounding=stacked?[Math.min(3,radius),Math.min(3,radius),0,0]:horizontal?[radius,radius,radius,radius]:name==='capsule'||name==='ghost'?[radius,radius,radius,radius]:[radius,radius,0,0];
  return {
    barMaxWidth:name==='lollipop'?Math.max(3,style.width*.18):name==='editorial'?Math.min(12,style.width):style.width,
    barCategoryGap:style.gap+'%',showBackground,backgroundStyle:{color:alpha(color,style.track*.26),borderRadius:rounding},
    itemStyle:{color:gradient?fillGradient(color,style,horizontal):name==='editorial'?alpha(color,.8):color,borderRadius:rounding,
      ...(striped?{borderColor:surface,borderWidth:Math.min(3,style.separation/2)}:{}),
      decal:striped&&style.texture>0?{symbol:'rect',color:alpha(surface,style.texture),dashArrayX:[1,0],
        dashArrayY:[2,style.spacing],rotation:-style.angle*Math.PI/180}:
        name==='striped'?{symbol:'rect',color:alpha(surface,.34),dashArrayX:[1,0],dashArrayY:[2,5],rotation:-Math.PI/4}:undefined},
    emphasis:{itemStyle:{borderColor:surface,borderWidth:1,shadowBlur:style.glow*18,shadowColor:alpha(color,style.glow)}},
  };
}
export function lineFinish(style,color,{compare=false,area=true,small=false,count=0}={}){
  const name=style.style, points=name==='dots';
  const marker=style.markers==='show'||(style.markers==='auto'&&(points||(!small&&count<=4)));
  return {smooth:style.curve,smoothMonotone:'x',
    showSymbol:marker,symbol:compare?'emptyCircle':'circle',symbolSize:small?Math.min(4,style.marker):style.marker,
    lineStyle:{color,width:compare?Math.max(1,style.line*.67):small?Math.min(2,style.line):style.line,
      type:compare?style.compare:points?'dotted':'solid',opacity:compare?.82:1},
    emphasis:{itemStyle:{shadowBlur:style.glow*18,shadowColor:alpha(color,style.glow)}},
    areaStyle:area&&!compare&&name!=='dual'&&style.fill>0?{color:fillGradient(color,style,false,true)}:undefined,
  };
}
export function ringFinish(style,color,surface){
  const floating=style.style==='floating',soft=style.style==='soft'||floating;
  const outer=style.diameter, inner=outer-(style.style==='thin'?Math.min(style.thickness,16):floating?Math.max(style.thickness,36):soft?Math.max(style.thickness,32):style.thickness);
  return {radius:[Math.max(23,inner)+'%',outer+'%'],
    itemStyle:{borderColor:surface,borderWidth:style.separation,borderRadius:floating?Math.min(24,style.radius*2.4):soft?style.radius:Math.min(style.radius,4)},
    emphasis:{scale:true,scaleSize:4,itemStyle:{borderColor:surface,borderWidth:style.separation,shadowBlur:style.glow*18,shadowColor:alpha(color,style.glow)}},
    color:soft&&style.gradient>0?new echarts.graphic.RadialGradient(.46,.40,.72,[{offset:0,color:alpha(color,style.opacity-style.gradient*.22)},{offset:1,color}]):color};
}
