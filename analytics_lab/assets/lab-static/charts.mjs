import {format, metrics, value, compact, number} from './data.mjs';
import {financialTimelineSeries} from './finance.mjs?v=02';
import {alpha,barFinish,lineFinish,ringFinish,paletteFor,statusPalette,newSettings,originalStyle,resolveStyle,targets} from './chart-styles.mjs?v=12';
import {shortPeriodWidth} from './identity.mjs?v=06';
import {chartEntrance} from './lab-motion.mjs?v=4';

const $ = id=>document.getElementById(id);
const theme = key=>getComputedStyle(document.documentElement).getPropertyValue('--'+key).trim();
const palettes = {
  mixed:['#5578ed','#20a88b','#9271dd','#e69b42','#42a6c4','#e37587','#8795ae'],
  blue:['#3a6ddb','#1aabbb','#6573c8','#efaa50','#38a57e','#b86ac6','#7a98b4'],
  warm:['#b85370','#f09257','#399689','#536fdd','#daaa40','#924dc0','#8ba3bc'],
};
const pool=new Map();
const compactPeriods=new WeakMap();
const resize=new ResizeObserver(entries=>entries.forEach(({target})=>{
  const c=pool.get(target);
  if(!c)return;
  c.resize();
  const count=compactPeriods.get(target);
  if(count)c.setOption({grid:{width:shortPeriodWidth(count,target.clientWidth)}});
}));
export let design={palette:'mixed',duration:740,motion:1,stagger:30};
export function setChartDesign(p){design=p}
export const reduce = ()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export const motion=()=>!reduce()&&Number(design.motion)>0;
function mixHex(from,to,weight){
  return '#'+[1,3,5].map(i=>Math.round(parseInt(from.slice(i,i+2),16)*(1-weight)+parseInt(to.slice(i,i+2),16)*weight).toString(16).padStart(2,'0')).join('');
}
export const colors=(node=document.documentElement)=>{
  const base=palettes[design.palette]||palettes.mixed;
  if(design.identity!=='graphite'||design.palette!=='mixed')return base;
  const css=getComputedStyle(node);
  const tokens=base.map((fallback,i)=>css.getPropertyValue('--data-'+(i+1)).trim()||fallback);
  const petroleum=css.getPropertyValue('--petroleum-line').trim();
  if(/^#[0-9a-f]{6}$/i.test(petroleum))tokens[0]=mixHex(petroleum,tokens[0],design.cobalt);
  return tokens;
};
let styling=newSettings(), overview=false;
export function setOverviewStyle(settings,active){styling=settings;overview=active}
export function chartStyle(id,family){return overview&&Object.hasOwn(targets[family],id)?resolveStyle(styling,family,id,design.identity):originalStyle(family)}
export function visual(id,family,options={}){
  const node=$(id), style=options.style||chartStyle(id,family);
  const get=key=>node?getComputedStyle(node).getPropertyValue('--'+key).trim()||theme(key):theme(key);
  const nodeTheme=node?.closest?.('[data-theme]')?.dataset.theme||document.documentElement.dataset.theme||'light';
  const palette=id==='report-status'?statusPalette[nodeTheme==='dark'?'dark':'light']:
    paletteFor(style.palette,node)||colors(node||document.documentElement);
  const petroleum=design.identity==='graphite'&&style.palette==='theme'&&family==='trend'?get('petroleum-line'):'';
  const tuned=design.identity==='graphite'?{...style,glow:style.glow*design.glow/.29}:style;
  return {style:tuned,palette,color:style.color||petroleum||palette[0],compare:palette[1],surface:get('surface'),text:get('text'),muted:get('muted'),
    line:get('line'),tooltip:get('tooltip'),chrome:options.chrome||chartStyle(id,'chrome')};
}
export function dispose(root){
  for(const [node,chart] of pool)if(root.contains(node)){resize.unobserve(node);chart.dispose();pool.delete(node);}
}
export function chart(id,options,events={}){
  const el=typeof id==='string'?$(id):id;
  if(!el)return;
  if(!options){
    dispose(el); el.innerHTML='<div class="chart-empty">Nenhum registro nesta seleção.</div>';return;
  }
  let c=pool.get(el);
  const fresh=!c;
  if(!c){
    el.replaceChildren();
    c=echarts.init(el,null,{renderer:'canvas',devicePixelRatio:Math.min(devicePixelRatio,2)});
    pool.set(el,c);resize.observe(el);
  }
  const base={
    color:colors(el),textStyle:{color:theme('muted'),fontFamily:getComputedStyle(el).fontFamily},
    animation:motion(),animationDuration:+design.duration,animationDurationUpdate:Math.round(design.duration*.52),
    animationEasing:'cubicOut',aria:{enabled:true},
  };
  const entrance=chartEntrance(el);
  const lead=fresh?entrance?.lead||0:0,maxDelay=fresh?entrance?.maxDelay:null;
  const delayed=delay=>{
    const resolve=(...args)=>{
      const raw=typeof delay==='function'?Number(delay(...args))||0:Number(delay)||0;
      return lead+(maxDelay==null?raw:Math.min(Math.max(0,raw),maxDelay));
    };
    return typeof delay==='function'?resolve:resolve();
  };
  const series=Array.isArray(options.series)?options.series.map(item=>({
    ...item,animationDelay:delayed(item.animationDelay??options.animationDelay??0),
  })):options.series;
  c.setOption({...base,...options,
    ...(fresh&&entrance?.animationDuration?{animationDuration:entrance.animationDuration}:{}),
    animation:entrance?.animation===false?false:(options.animation??base.animation),
    ...(series?{series}:{}),
    animationDelay:delayed(options.animationDelay??0),
  },{notMerge:fresh,replaceMerge:['dataset','series','visualMap','geo','xAxis','yAxis','legend','dataZoom','brush','toolbox','graphic']});
  for(const event of ['click','brushselected','georoam']){
    c.off(event); if(events[event])c.on(event,events[event]);
  }
  return c;
}

const axis = v => ({axisLine:{lineStyle:{color:v?.line||theme('line')}},axisTick:{show:false},axisLabel:{color:v?.muted||theme('muted'),margin:10,hideOverlap:true},
  splitLine:{show:v?.chrome.grid!=='none',lineStyle:{color:alpha(v?.line||theme('line'),v?.chrome.gridOpacity??1),type:v?.chrome.grid==='solid'?'solid':'dashed'}}});
const tooltip = v => ({renderMode:'richText',backgroundColor:v?.chrome.style==='glass'?alpha(v.tooltip||v.surface,.90+(v.chrome.opacity-.45)/.55*.10):
  v?.surface||theme('surface'),borderColor:v?.line||theme('line'),
  padding:v?.chrome.style==='editorial'?[6,9]:[9,12],borderRadius:v?.chrome.style==='glass'?10:v?.chrome.style==='soft'?7:4,
  ...(v?.chrome.style==='glass'?{shadowBlur:14,shadowColor:'#00000032',shadowOffsetY:4}:{}),
  textStyle:{color:v?.text||theme('text'),fontSize:12},confine:true});
const legendFinish=(v)=>({textStyle:{color:v.muted,fontSize:v.chrome.style==='editorial'?10:11},icon:v.chrome.style==='soft'?'roundRect':undefined,
  itemWidth:v.chrome.style==='editorial'?10:14,itemHeight:7});
const tipValue = (key,v) => v == null ? '—' : format(key,v);
const dateLabel = date => date?.split('-').reverse().join('/') || '';
const axisValue = (key,v)=>({type:'value',...axis(v),axisLabel:{...axis(v).axisLabel,formatter:n=>format(key,n,true)}});
const grid={left:9,top:23,bottom:15,right:12,containLabel:true};
function volumeGrid(id,count){
  const node=$(id);
  if(id!=='report-volume'||!node)return {};
  if(count>0&&count<=5)compactPeriods.set(node,count);
  else compactPeriods.delete(node);
  return {width:shortPeriodWidth(count,node.clientWidth)};
}
const delay = i => Math.min(i,14)*design.stagger;
const data = (g,label) => g.map((p,i)=>({name:label(p.name),value:p.value,group:i}));
const nonAdditive=new Set(['average','median','reports','tripAvg','reportAvg','kmAvg','trips','visits','clients','techs','perKm']);
export function allowedCharts(metric,dimension,secondary){
  if(dimension==='date')return secondary?['line','area','bar','table']:['line','area','bar','table'];
  if(secondary)return ['bar','heatmap','table'];
  return ['bar','ranking',...(metric==='visits'?[]:['scatter']),...(nonAdditive.has(metric)?[]:['donut','treemap']), 'table'];
}

export function trend(id,series,key,{kind='area',labelPrevious=true,onPick,onRange,zoom=false,context=null,selection=null,
  style,chrome,mini=false,max}={}){
  const {now,before}=series;
  const isBar=kind==='bar', v=visual(id,isBar?'vertical':'trend',{style,chrome});
  const highlighted=!isBar&&['highlighted','aurora'].includes(v.style.style)&&selection;
  const shown=highlighted&&context?.length?context:now;
  const currentByName=new Map(now.map((p,i)=>[p.name,{...p,prior:before[i]}]));
  const aligned=shown.map(p=>currentByName.get(p.name));
  const titles=shown.map(p=>dateLabel(p.name));
  const linear=(id,name,data,color,compare=false,forceLine=false)=>({
    id,name,type:isBar&&!forceLine?'bar':'line',data,universalTransition:true,
    itemStyle:{color},...(isBar&&!forceLine?barFinish(v.style,color,v.surface,{background:!compare}):
      lineFinish(v.style,color,{compare,area:kind==='area'||v.style.style==='highlighted',count:data.length})),
    animationDelay:isBar?delay:undefined
  });
  const active=linear('current','Período atual',aligned.map(p=>p?.value??null),v.color);
  const indices=aligned.flatMap((p,i)=>p?[i]:[]);
  if(highlighted&&indices.length){
    const from=selection===true?Math.floor(indices.length*.32):indices[0];
    const to=selection===true?Math.min(indices.length-1,Math.ceil(indices.length*.56)):indices.at(-1);
    active.markArea={silent:true,label:{show:false},itemStyle:{color:alpha(v.color,.13)},
      data:[[{xAxis:titles[from]},{xAxis:titles[to]}]]};
    active.markLine={silent:true,label:{show:false},symbol:'none',lineStyle:{color:alpha(v.color,.54),type:'dotted'},
      data:[{xAxis:titles[to]}]};
    active.markPoint={silent:true,label:{show:false},symbol:'circle',symbolSize:9,itemStyle:{color:v.color,borderColor:v.surface,borderWidth:2},
      data:aligned[to]?.value==null?[]:[{coord:[titles[to],aligned[to].value]}]};
  }else{
    active.markArea={data:[]};active.markLine={data:[]};active.markPoint={data:[]};
  }
  const seriesOptions=[active,...(before.length?[linear('previous','Comparação',aligned.map(p=>p?.prior?.value??null),v.compare,true)]:[])];
  if(isBar&&v.style.style==='lollipop')seriesOptions.push({id:'heads',type:'scatter',silent:true,symbolSize:v.style.marker+3,
    tooltip:{show:false},itemStyle:{color:v.color},data:aligned.flatMap((p,i)=>p?.value==null?[]:[[i,p.value]])});
  if(highlighted&&shown!==now)seriesOptions.push({...linear('context','Fora do recorte',shown.map(p=>p.value),v.muted,true,true),
    lineStyle:{color:alpha(v.muted,.48),type:'dotted',width:1.5},showSymbol:false});
  return chart(id,{
    tooltip:{...tooltip(v),show:!mini,trigger:'axis',formatter:ps=>{
      const i=ps[0].dataIndex,item=aligned[i],prev=item?.prior;
      const lines=[titles[i],...ps.filter(p=>p.seriesId!=='heads').map(p=>{
        const ref=p.seriesId==='previous'?prev?.range:null;
        return p.seriesName+(ref?' ('+ref.map(dateLabel).join(' a ')+')':'')+': '+tipValue(key,p.value);
      })];
      if(item?.value!=null&&prev?.value!=null){
        const delta=item.value-prev.value;
        lines.push('Diferença: '+(delta>0?'+':'')+format(key,delta)+(prev.value===0?'':' · '+(delta>0?'+':'')+
          (delta/Math.abs(prev.value)*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'));
      }
      return lines.join('\n');
    }},
    legend:!mini&&(before.length||shown!==now)&&labelPrevious?{top:0,left:8,...legendFinish(v),
      data:['Período atual',...(before.length?['Comparação']:[]),...(shown!==now?['Fora do recorte']:[])]}:undefined,
    grid:mini?{top:4,bottom:3,left:3,right:3}:{...grid,...volumeGrid(id,isBar?titles.length:0),top:before.length||shown!==now?37:22,bottom:zoom?42:15},
    xAxis:{type:'category',...axis(v),show:!mini,data:titles,boundaryGap:isBar},
    yAxis:{...axisValue(key,v),show:!mini,max},
    dataZoom:zoom?[{type:'slider',height:17,bottom:5,brushSelect:false,showDetail:false}]:undefined,
    brush:onRange?{toolbox:['lineX','clear'],xAxisIndex:0,brushStyle:{color:alpha(v.color,.16),borderColor:v.color}}:undefined,
    toolbox:onRange?{top:0,right:8,feature:{brush:{type:['lineX','clear'],title:{lineX:'Selecionar período',clear:'Limpar seleção'}}}}:undefined,
    series:seriesOptions,
  },{click:p=>{
    const entry=p.seriesId==='context'?shown[p.dataIndex]:p.seriesId==='current'?aligned[p.dataIndex]:null;
    if(entry?.rows.length)onPick?.(entry);
  },brushselected:e=>{
    const selected=e.batch?.[0]?.selected||[];
    const indices=[...new Set(selected.flatMap(s=>s.dataIndex))].sort((a,b)=>a-b);
    if(indices.length>1)onRange?.(indices.map(i=>shown[i]).filter(Boolean));
  }});
}

export function financialTrend(id,current,previous,{onPick,grain='month',currentRange=null,comparisonRange=null}={}){
  const now=financialTimelineSeries(current,grain,currentRange),before=financialTimelineSeries(previous,grain,comparisonRange);
  const periods=[...now,...before].sort((a,b)=>a.start.localeCompare(b.start));
  const labels=[...new Set(periods.map(period=>period.key))];
  if(!labels.length)return chart(id,null);
  const style=visual(id,'trend'),chrome=visual(id,'chrome'),colors=style.palette;
  const seriesKeys=[
    ['requested','Solicitado'],['approved','Aprovado'],['removed','Removido'],['undecided','Sem decisão final'],
  ];
  const series=[];
  for(const [key,name] of seriesKeys){
    for(const [side,buckets] of [['current',now],['comparison',before]]){
      if(side==='comparison'&&!before.length)continue;
      const lookup=new Map(buckets.map(bucket=>[bucket.key,bucket]));
      const color=key==='requested'&&style.style.color?style.style.color:colors[seriesKeys.findIndex(item=>item[0]===key)%colors.length];
      const compare=side==='comparison';
      series.push({id:`finance-${key}-${side}`,name:`${name} · ${compare?'comparação':'atual'}`,type:'line',
        data:labels.map(period=>{
          const bucket=lookup.get(period);return bucket?{value:bucket.totals[key],financePeriod:{side,key:period,start:bucket.start,end:bucket.end,label:period}}:null;
        }),
        ...lineFinish(style.style,color,{compare,area:key==='requested'&&!compare,count:labels.length}),
        connectNulls:false,animationDelay:compare?undefined:delay(seriesKeys.findIndex(item=>item[0]===key)),
      });
    }
  }
  return chart(id,{
    legend:{type:'scroll',top:0,left:8,right:8,...legendFinish(style)},
    tooltip:{...tooltip(chrome),trigger:'axis',axisPointer:{type:'line'},formatter:points=>{
      const visible=points.filter(point=>point.value!=null&&point.value!=='-');
      const bucket=visible.find(point=>point.data?.financePeriod)?.data.financePeriod;
      return [labels[visible[0]?.dataIndex]||'',...(bucket?[bucket.start===bucket.end?bucket.start:`${bucket.start} a ${bucket.end}`]:[]),
        ...visible.map(point=>`${point.seriesName}: ${format('total',point.value)}`)].join('\n');
    }},
    grid:{left:10,right:18,top:62,bottom:34,containLabel:true},
    xAxis:{type:'category',...axis(style),boundaryGap:false,data:labels},
    yAxis:{type:'value',...axisValue('total',style),scale:true},
    series,
  },{click:point=>{
    const period=point.data?.financePeriod;
    if(period)onPick?.(period);
  }});
}

export function grouped(id,g,key,kind,label,onPick,options={}){
  if(!g.some(p=>p.value!==null))return chart(id,null);
  const p=colors();
  if(kind==='donut'||kind==='treemap'){
    const options=kind==='donut'?{type:'pie',radius:['46%','71%'],center:['50%','46%'],itemStyle:{borderRadius:4,borderColor:theme('surface'),borderWidth:3},
      label:{show:false}}:
      {type:'treemap',roam:false,breadcrumb:{show:false},nodeClick:false,top:12,bottom:10,left:3,right:3,
        label:{color:'#fff',overflow:'truncate',fontWeight:600},itemStyle:{borderColor:theme('surface'),borderWidth:2,gapWidth:2}};
    return chart(id,{legend:kind==='donut'?{type:'scroll',bottom:0,left:8,right:8,itemWidth:9,itemHeight:9,textStyle:{color:theme('muted'),fontSize:10},selectedMode:false}:undefined,
      tooltip:{...tooltip(),formatter:p=>p.name+'\n'+tipValue(key,p.value)},series:[{...options,universalTransition:true,data:data(g,label)}]},{
      click:p=>g[p.data.group]&&onPick?.(g[p.data.group]),
    });
  }
  if(kind==='heatmap'||g.some(x=>x.segment)){
    const names=[...new Set(g.map(x=>x.name))], segs=[...new Set(g.map(x=>x.segment))];
    if(kind==='heatmap'){
      return chart(id,{grid:{...grid,bottom:43},tooltip:{...tooltip(),formatter:p=>label(names[p.value[0]])+' · '+label(segs[p.value[1]])+'\n'+tipValue(key,p.value[2])},
        xAxis:{type:'category',...axis(),data:names.map(label)},yAxis:{type:'category',...axis(),data:segs.map(label)},
        visualMap:{min:0,max:Math.max(1,...g.map(x=>x.value)),calculable:true,orient:'horizontal',left:'center',bottom:2,inRange:{color:[theme('heat-scale-min'),p[0]]}},
        series:[{type:'heatmap',data:g.map((x,i)=>({value:[names.indexOf(x.name),segs.indexOf(x.segment),x.value],group:i}))}]},
      {click:p=>onPick?.(g[p.data.group])});
    }
    return chart(id,{grid:{...grid,top:40},tooltip:{...tooltip(),formatter:p=>p.seriesName+' · '+p.name+'\n'+tipValue(key,p.value)},
      legend:{type:'scroll',top:2,textStyle:{color:theme('muted')}},xAxis:{type:'category',...axis(),data:names.map(label)},yAxis:axisValue(key),
      series:segs.map(s=>({name:label(s),type:kind==='line'||kind==='area'?'line':'bar',stack:!options.nonStack&&!nonAdditive.has(key)&&kind==='bar'?'total':undefined,
        areaStyle:kind==='area'?{opacity:.14}:undefined, itemStyle:{borderRadius:[4,4,0,0]},smooth:true,barMaxWidth:22,
        animationDelay:delay,data:names.map(n=>{const i=g.findIndex(x=>x.name===n&&x.segment===s);return i<0?null:{value:g[i].value,group:i}})}))},
    {click:p=>p.data&&onPick?.(g[p.data.group])});
  }
  const rank=kind==='ranking';
  const v=visual(id,rank?'horizontal':'vertical',options), names=g.map(x=>label(x.name)), max=options.max;
  const reference=rank&&['bullet','striped-segment'].includes(v.style.style)?options.reference:null;
  const anchors=reference?g.flatMap((g,i)=>reference.get(g.name)==null?[]:[{value:[reference.get(g.name),i],group:i}]):[];
  const scaleMax=anchors.length?Math.max(max||0,...anchors.map(x=>x.value[0]),...g.map(x=>x.value||0)):max;
  const xValue=axisValue(key,v), mini=options.mini;
  const series=[{id:'bars',type:'bar',data:data(g,label),universalTransition:true,animationDelay:delay,
    ...barFinish(v.style,v.color,v.surface,{horizontal:rank})}];
  if(anchors.length)series.push({id:'reference',name:'Período comparado',type:'scatter',data:anchors,
    symbol:'rect',symbolSize:[3,13],itemStyle:{color:v.text},z:6});
  if(!rank&&v.style.style==='lollipop')series.push({id:'heads',type:'scatter',silent:true,
    symbolSize:v.style.marker+3,itemStyle:{color:v.color},tooltip:{show:false},
    data:g.flatMap((x,i)=>x.value==null?[]:[[i,x.value]])});
  return chart(id,{
    grid:mini?{top:4,bottom:3,left:3,right:3}:{...grid,right:rank?21:grid.right,top:anchors.length?37:grid.top},
    tooltip:{...tooltip(v),show:!mini,formatter:p=>{
      const group=g[p.data.group];
      if(!group)return '';
      const ref=reference?.get(group.name);
      return label(group.name)+'\n'+tipValue(key,group.value)+(ref==null?'':'\nPeríodo comparado: '+tipValue(key,ref));
    }},
    legend:!mini&&anchors.length?{top:0,left:8,data:['Período comparado'],...legendFinish(v)}:undefined,
    xAxis:rank?{...xValue,show:!mini,max:scaleMax,splitNumber:3,axisLabel:{...xValue.axisLabel,showMaxLabel:false}}:
      {type:'category',...axis(v),show:!mini,data:names},
    yAxis:rank?{type:'category',inverse:true,...axis(v),show:!mini,axisLabel:{...axis(v).axisLabel,width:128,overflow:'truncate'},data:names}:
      {...axisValue(key,v),show:!mini,max},
    series,
  },{click:p=>p.data&&onPick?.(g[p.data.group])});
}

export function divergentBars(id,items,{style=chartStyle(id,'divergent'),onPick,mini=false}={}){
  if(!items.length)return chart(id,null);
  const v=visual(id,'divergent',{style}), positive=v.style.positiveColor||'#176581', negative=v.style.negativeColor||'#16815a';
  const limit=Math.max(1,...items.map(item=>Math.abs(item.delta||0)))*1.16;
  const bars=items.map((item,index)=>{
    const base=item.delta>=0?positive:negative, end=alpha(base,1-v.style.gradient*.42);
    const color=new echarts.graphic.LinearGradient(item.delta>=0?0:1,0,item.delta>=0?1:0,0,
      [{offset:0,color:base},{offset:1,color:end}]);
    return {value:item.delta,group:index,itemStyle:{color,borderRadius:Math.max(0,v.style.radius)},
      label:{show:!mini&&v.style.valueLabels!=='hide',position:item.delta>=0?'right':'left',formatter:p=>format('total',p.value,true),color:v.text,fontSize:10,fontWeight:650}};
  });
  return chart(id,{
    grid:mini?{top:2,bottom:2,left:3,right:3}:{top:12,bottom:24,left:12,right:38,containLabel:true},
    tooltip:{...tooltip(v),show:!mini&&v.style.tooltips!=='hide',formatter:p=>{
      const item=items[p.data.group];if(!item)return '';
      const pct=item.percent==null?'Sem base comparativa':`${item.percent>=0?'+':'−'}${number.format(Math.abs(item.percent))}%`;
      return `${item.name}\nAtual: ${format('total',item.current)} · ${number.format(item.currentCount)} despesas\n`+
        `Comparação: ${format('total',item.previous)} · ${number.format(item.previousCount)} despesas\n`+
        `Diferença: ${format('total',item.delta)} · ${pct}`;
    }},
    xAxis:{type:'value',min:-limit,max:limit,splitNumber:4,...axis(v),axisLabel:{...axis(v).axisLabel,formatter:n=>format('total',n,true),show:!mini},
      splitLine:{show:!mini,lineStyle:{color:alpha(v.line,v.style.gridOpacity),type:'dashed'}}},
    yAxis:{type:'category',inverse:true,...axis(v),axisLabel:{...axis(v).axisLabel,show:!mini,width:126,overflow:'truncate'},data:items.map(item=>item.name)},
    series:[{id:'divergent-bars',type:'bar',barMaxWidth:v.style.width,barCategoryGap:v.style.gap+'%',data:bars,
      markLine:mini?undefined:{silent:true,symbol:'none',label:{show:false},lineStyle:{color:alpha(v.text,v.style.centerOpacity),width:1.5,type:'solid'},data:[{xAxis:0}]}}],
  },{click:p=>{const item=items[p.data.group];if(item)onPick?.(item)}});
}

export function spark(id,points,hero,options={}){
  const v=visual(id,'spark',options), color=hero&&!v.style.color?theme('hero-line'):v.color;
  const preview=Boolean(options.interactive);
  const s=v.style.style==='classic'?{...v.style,line:1.65,curve:.4,fill:.27}:v.style.style==='editorial'?{...v.style,line:1.2,curve:0,fill:.08}:v.style;
  return chart(id,{aria:{enabled:preview},tooltip:preview?{...tooltip(v),trigger:'axis',formatter:p=>dateLabel(points[p[0].dataIndex]?.name)+'\n'+format(options.metric||'total',p[0].value)}:undefined,
    grid:{top:8,bottom:0,left:0,right:0},xAxis:{type:'category',show:false,boundaryGap:false,data:points.map(x=>x.name)},
    yAxis:{type:'value',show:false,scale:true,min:options.min,max:options.max},
    series:[{id:'spark',type:'line',data:points.map(x=>x.value),silent:!preview,...lineFinish(s,color,{small:!preview,count:points.length})}]},
  {click:p=>options.onPick?.(points[p.dataIndex])});
}

export function summaryDonut(id,groups,key,onPick,options={}){
  const total=groups.reduce((sum,g)=>sum+g.value,0);
  if(!total)return chart(id,null);
  const v=visual(id,'radial',options), ring=ringFinish(v.style,v.color,v.surface);
  const textured=v.style.style==='striped-segment',segmented=textured||v.style.style==='segments',floating=v.style.style==='floating'&&!options.mini;
  const pick=p=>onPick?.(groups[segmented?p.seriesIndex:p.dataIndex]);
  const diagram=segmented?{
    grid:{top:'28%',bottom:'28%',left:0,right:0},
    xAxis:{type:'value',max:total,show:false},yAxis:{type:'category',show:false,data:['Total']},
    series:groups.map((g,i)=>{
      const finish=textured?barFinish(v.style,g.color,v.surface,{horizontal:true,background:false}):null;
      return {id:g.name,type:'bar',stack:'categories',data:[g.value],barWidth:textured?v.style.width:'85%',emphasis:finish?.emphasis,
        itemStyle:{color:g.color,borderColor:v.surface,borderWidth:Math.min(2,v.style.separation)/2,
          borderRadius:i===0?[v.style.radius,0,0,v.style.radius]:i===groups.length-1?[0,v.style.radius,v.style.radius,0]:0,
          ...finish?.itemStyle}};
    })
  }:{
    series:[{id:'composition',type:'pie',...ring,center:['50%','50%'],label:{show:false},labelLayout:{hideOverlap:true},
      selectedMode:'single',selectedOffset:2,data:groups.map(g=>({name:g.name,value:g.value,selected:g.selected===true,
        label:floating?{show:g.value/total>=.064,position:'inside',formatter:(g.value/total*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%',
          color:v.text,backgroundColor:v.tooltip||v.surface,fontSize:10,fontWeight:700,borderRadius:8,padding:[3,4],
          shadowBlur:4,shadowColor:'#00000030'}:undefined,
        itemStyle:{color:ringFinish(v.style,g.color,v.surface).color,borderColor:g.selected?v.text:v.surface}}))}]
  };
  return chart(id,{...diagram,...(options.center&&floating?{graphic:[{type:'text',silent:true,left:'center',top:'middle',
    style:{text:format(key,total,true),font:'bold 14px sans-serif',fill:v.text}}]}:{}),
    tooltip:{...tooltip(v),show:!options.mini,formatter:p=>{
    const g=groups[segmented?p.seriesIndex:p.dataIndex];
    return g.name+'\n'+format(key,g.value)+' · '+(g.value/total*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'+
      (key==='reports'?' dos relatórios':' do total\n'+g.rows.length+' despesas');
  }}},{click:pick});
}

export function segmentedVolume(id,series,segments,lookup,onPick,options={}){
  if(!series.now.some(g=>g.rows.length))return chart(id,null);
  const v=visual(id,'vertical',options);
  const build=(name,type,data,color,stack,idx)=>({id:name,name,type,data,stack,itemStyle:{color},
    ...(type==='bar'?barFinish(v.style,color,v.surface,{stacked:Boolean(stack),background:idx===0}):{lineStyle:{type:'dashed',width:2}}),
    animationDelay:delay,symbol:'none'});
  chart(id,{
    grid:{...grid,...volumeGrid(id,series.now.length),top:38,bottom:35},legend:{type:'scroll',top:0,...legendFinish(v),
      data:[...segments,...(series.before.length?['Comparação · total']:[])]},
    tooltip:{...tooltip(v),trigger:'axis',formatter:ps=>ps[0].axisValue+'\n'+ps.map(p=>p.seriesName+': '+format('reports',p.value)).join('\n')},
    xAxis:{type:'category',...axis(v),data:series.now.map(g=>dateLabel(g.name))},yAxis:{...axisValue('reports',v),minInterval:1},
    dataZoom:[{type:'slider',height:14,bottom:3,brushSelect:false}],
    series:[...segments.map((name,i)=>build(name,'bar',series.now.map(x=>lookup(x.name,name)?.value??0),options.segmentColors?.[i]||v.palette[i%v.palette.length],'report',i)),
      ...(series.before.length?[build('Comparação · total','line',series.now.map((_,i)=>series.before[i]?.value??null),v.muted)]:[]),
      ...(v.style.style==='lollipop'?[{id:'heads',type:'scatter',silent:true,tooltip:{show:false},symbolSize:v.style.marker+3,
        itemStyle:{color:v.color},data:series.now.map((row,i)=>[i,row.value])}]:[])],
  },{click:p=>{
    const period=series.now[p.dataIndex],category=segments[p.seriesIndex],g=period&&lookup(period.name,category);
    if(g?.rows.length)onPick(g);
  }});
}

export function scatter(id,g,onPick,key='total',labels=x=>x){
  chart(id,{grid:{...grid,bottom:27},tooltip:{...tooltip(),formatter:p=>p.name+'\n'+p.value[0]+' visitas · '+format(key,p.value[1])},
    xAxis:{...axisValue('visits'),name:'Visitas',nameLocation:'middle',nameGap:25},yAxis:axisValue(key),
    series:[{type:'scatter',data:g.filter(p=>p.value!=null).map(p=>({name:labels(p.name),value:[value(p.rows,'visits'),p.value,value(p.rows,'km')],group:g.indexOf(p)})),
      symbolSize:v=>Math.max(7,Math.min(26,6+Math.sqrt(v[2])*.2)),itemStyle:{opacity:.76}}]},
  {click:p=>onPick?.(g[p.data.group])});
}

export function histogram(id,rows,onPick){
  const edges=[0,2500,5000,10000,20000,40000,80000,160000,Infinity];
  const bins=edges.slice(1).map((edge,i)=>({name:edge===Infinity?'R$ 1.600+':compact.format(edges[i]/100)+'–'+compact.format(edge/100),rows:rows.filter(r=>r.cents>=edges[i]&&r.cents<edge)}));
  grouped(id,bins.map(b=>({...b,value:b.rows.length})),'count','bar',x=>x,onPick);
}

export function mapChart(id,mesh,features,selected,mode,metric,choose){
  const dataByCode=new Map(features.map(x=>[x.code,x]));
  const max=Math.max(1,...features.map(x=>x.value||0));
  const tint=colors()[0], muted=theme('soft'), line=theme('line'), text=theme('text');
  const tooltipText=p=>{const item=dataByCode.get(p.name);return (item?.label||p.name)+'\n'+(item?.value==null?'Sem dados':tipValue(metric,item.value));};
  const region=(f)=>({name:f.code,value:f.value==null?NaN:f.value,selected:f.code===selected,
    itemStyle:f.value==null?{areaColor:muted}:f.value===0?{areaColor:theme('map-scale-min')}:undefined});
  const common={map:mesh,left:'center',top:16,bottom:33,layoutCenter:['50%','48%'],layoutSize:overview&&mesh==='ibge-br'?'93%':'89%',
    ...(overview?{aspectScale:1}:{}),
    roam:true,scaleLimit:{min:1,max:6},itemStyle:{areaColor:muted,borderColor:line,borderWidth:1},
    emphasis:{label:{show:false},itemStyle:{areaColor:tint,borderColor:text}},select:{label:{show:false},itemStyle:{areaColor:colors()[1],borderColor:text}},selectedMode:'single'};
  chart(id,{
    tooltip:{...tooltip(visual('territory','chrome')),formatter:tooltipText},
    visualMap:mode==='fill'?{min:0,max,seriesIndex:0,orient:'horizontal',left:'center',bottom:0,showLabel:false,
      calculable:false,itemWidth:10,itemHeight:90,text:['Maior','Menor'],textStyle:{color:theme('muted')},inRange:{color:[theme('map-scale-min'),tint]}}:undefined,
    geo:mode==='circles'?{...common,regions:features.map(f=>({name:f.code,selected:f.code===selected}))}:undefined,
    series:mode==='fill'?[{type:'map',...common,data:features.map(region)}]:[{type:'scatter',coordinateSystem:'geo',
      data:features.filter(f=>f.value!=null).map(f=>({name:f.code,value:[f.lon,f.lat,f.value]})),
      symbolSize:v=>Math.max(5,Math.min(35,7+27*Math.sqrt(v[2]/max))),itemStyle:{color:tint,opacity:.8,borderColor:theme('surface'),borderWidth:1}}],
  },{click:p=>{if(dataByCode.has(p.name))choose(p.name);}});
}
