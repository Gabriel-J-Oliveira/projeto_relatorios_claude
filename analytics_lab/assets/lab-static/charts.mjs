import {format, metrics, value, compact} from './data.mjs';

const $ = id=>document.getElementById(id);
const theme = key=>getComputedStyle(document.documentElement).getPropertyValue('--'+key).trim();
const palettes = {
  mixed:['#5578ed','#20a88b','#9271dd','#e69b42','#42a6c4','#e37587','#8795ae'],
  blue:['#3a6ddb','#1aabbb','#6573c8','#efaa50','#38a57e','#b86ac6','#7a98b4'],
  warm:['#b85370','#f09257','#399689','#536fdd','#daaa40','#924dc0','#8ba3bc'],
};
const pool=new Map();
const resize=new ResizeObserver(entries=>entries.forEach(e=>pool.get(e.target)?.resize()));
export let design={palette:'mixed',duration:740,motion:1,stagger:30};
export function setChartDesign(p){design=p}
export const reduce = ()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export const motion=()=>!reduce()&&Number(design.motion)>0;
export const colors=()=>palettes[design.palette]||palettes.mixed;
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
  if(!c){
    el.replaceChildren();
    c=echarts.init(el,null,{renderer:'canvas',devicePixelRatio:Math.min(devicePixelRatio,2)});
    pool.set(el,c);resize.observe(el);
  }
  const base={
    color:colors(),textStyle:{color:theme('muted'),fontFamily:'Segoe UI, sans-serif'},
    animation:motion(),animationDuration:+design.duration,animationDurationUpdate:Math.round(design.duration*.52),
    animationEasing:'cubicOut',aria:{enabled:true},
  };
  c.setOption({...base,...options},{notMerge:!c.getOption(),replaceMerge:['dataset','series','visualMap','geo','xAxis','yAxis','legend','dataZoom','brush']});
  for(const event of ['click','brushselected','georoam']){
    c.off(event); if(events[event])c.on(event,events[event]);
  }
  return c;
}

const axis = () => ({axisLine:{lineStyle:{color:theme('line')}},axisTick:{show:false},axisLabel:{color:theme('muted'),margin:10},splitLine:{lineStyle:{color:theme('line'),type:'dashed'}}});
const tooltip = () => ({renderMode:'richText',backgroundColor:theme('surface'),borderColor:theme('line'),textStyle:{color:theme('text')},confine:true});
const tipValue = (key,v) => v == null ? '—' : format(key,v);
const dateLabel = date => date?.split('-').reverse().join('/') || '';
const axisValue = key=>({type:'value',...axis(),axisLabel:{...axis().axisLabel,formatter:n=>format(key,n,true)}});
const grid={left:9,top:23,bottom:15,right:12,containLabel:true};
const delay = i => Math.min(i,14)*design.stagger;
const data = (g,label) => g.map((p,i)=>({name:label(p.name),value:p.value,group:i}));
const nonAdditive=new Set(['average','median','reports','tripAvg','reportAvg','kmAvg','trips','visits','clients','techs','perKm']);
export function allowedCharts(metric,dimension,secondary){
  if(dimension==='date')return secondary?['line','area','bar','table']:['line','area','bar','table'];
  if(secondary)return ['bar','heatmap','table'];
  return ['bar','ranking',...(metric==='visits'?[]:['scatter']),...(nonAdditive.has(metric)?[]:['donut','treemap']), 'table'];
}

export function trend(id,series,key,{kind='area',labelPrevious=true,onPick,onRange,zoom=false}={}){
  const {now,before}=series;
  const n=Math.max(now.length,before.length);
  const titles=Array.from({length:n},(_,i)=>dateLabel(now[i]?.name));
  function line(name,values,color,compare=false){
    const isBar=kind==='bar';
    return {name,type:isBar?'bar':'line',data:values.map(p=>p.value),smooth:.29,showSymbol:values.length<=4,
      symbolSize:6, universalTransition:true, itemStyle:{color,borderRadius:[5,5,0,0]},barMaxWidth:29,
      lineStyle:{width:compare?1.8:2.8,type:compare?'dashed':'solid',color},
      areaStyle:kind==='area'&&!compare?{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:color+'60'},{offset:1,color:color+'03'}])}:undefined,
      animationDelay:isBar?delay:undefined};
  }
  chart(id,{
    tooltip:{...tooltip(),trigger:'axis',formatter:ps=>[dateLabel(now[ps[0].dataIndex]?.name),...ps.map(p=>{
      const ref=p.seriesIndex?before[p.dataIndex]?.range:null;
      return p.seriesName+(ref?' ('+ref.map(dateLabel).join(' a ')+')':'')+': '+tipValue(key,p.value);
    })].join('\n')},
    legend:before.length&&labelPrevious?{top:0,left:8,textStyle:{color:theme('muted')},itemWidth:14,itemHeight:7}:undefined,
    grid:{...grid, top:before.length?37:22,bottom:zoom?42:15},xAxis:{type:'category',...axis(),data:titles,boundaryGap:kind==='bar'},yAxis:axisValue(key),
    dataZoom:zoom?[{type:'slider',height:17,bottom:5,brushSelect:false,showDetail:false}]:undefined,
    brush:onRange?{toolbox:['lineX','clear'],xAxisIndex:0,brushStyle:{color:colors()[0]+'28',borderColor:colors()[0]}}:undefined,
    toolbox:onRange?{top:0,right:8,feature:{brush:{type:['lineX','clear'],title:{lineX:'Selecionar período',clear:'Limpar seleção'}}}}:undefined,
    series:[line('Período atual',now,colors()[0]),...(before.length?[line('Comparação',before,colors()[1],true)]:[])],
  },{click:p=>{if(p.seriesIndex===0&&now[p.dataIndex]?.rows.length)onPick?.(now[p.dataIndex]);},
    brushselected:e=>{const indices=e.batch?.[0]?.selected?.[0]?.dataIndex;if(indices?.length>1)onRange?.(indices.map(i=>now[i]).filter(Boolean));}});
}

export function grouped(id,g,key,kind,label,onPick){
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
        visualMap:{min:0,max:Math.max(1,...g.map(x=>x.value)),calculable:true,orient:'horizontal',left:'center',bottom:2,inRange:{color:[theme('soft'),p[0]]}},
        series:[{type:'heatmap',data:g.map((x,i)=>({value:[names.indexOf(x.name),segs.indexOf(x.segment),x.value],group:i}))}]},
      {click:p=>onPick?.(g[p.data.group])});
    }
    return chart(id,{grid:{...grid,top:40},tooltip:{...tooltip(),formatter:p=>p.seriesName+' · '+p.name+'\n'+tipValue(key,p.value)},
      legend:{type:'scroll',top:2,textStyle:{color:theme('muted')}},xAxis:{type:'category',...axis(),data:names.map(label)},yAxis:axisValue(key),
      series:segs.map(s=>({name:label(s),type:kind==='line'||kind==='area'?'line':'bar',stack:!nonAdditive.has(key)&&kind==='bar'?'total':undefined,
        areaStyle:kind==='area'?{opacity:.14}:undefined, itemStyle:{borderRadius:[4,4,0,0]},smooth:true,barMaxWidth:22,
        animationDelay:delay,data:names.map(n=>{const i=g.findIndex(x=>x.name===n&&x.segment===s);return i<0?null:{value:g[i].value,group:i}})}))},
    {click:p=>p.data&&onPick?.(g[p.data.group])});
  }
  const rank=kind==='ranking';
  chart(id,{grid,tooltip:{...tooltip(),formatter:p=>p.name+'\n'+tipValue(key,p.value)},
    xAxis:rank?{...axisValue(key),axisLabel:{...axisValue(key).axisLabel,showMaxLabel:false}}:{type:'category',...axis(),data:g.map(x=>label(x.name))},
    yAxis:rank?{type:'category',inverse:true,...axis(),axisLabel:{...axis().axisLabel,width:128,overflow:'truncate'},data:g.map(x=>label(x.name))}:axisValue(key),
    series:[{type:'bar',data:data(g,label),barMaxWidth:rank?20:35,itemStyle:{borderRadius:rank?[0,6,6,0]:[6,6,0,0],color:p[0]},universalTransition:true,animationDelay:delay}]},
  {click:p=>onPick?.(g[p.data.group])});
}

export function spark(id,points,hero){
  const color=hero?'#68dfbd':colors()[0];
  chart(id,{aria:{enabled:false},grid:{top:6,bottom:0,left:0,right:0},xAxis:{type:'category',show:false,boundaryGap:false,data:points.map(x=>x.name)},
    yAxis:{type:'value',show:false,scale:true},series:[{type:'line',data:points.map(x=>x.value),smooth:.4,silent:true,showSymbol:false,
      lineStyle:{color,width:1.65},areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:color+'45'},{offset:1,color:color+'05'}])}}]});
}

export function summaryDonut(id,groups,key,onPick){
  const total=groups.reduce((sum,g)=>sum+g.value,0);
  if(!total)return chart(id,null);
  return chart(id,{
    tooltip:{...tooltip(),formatter:p=>p.name+'\n'+format(key,p.value)+' · '+p.percent.toLocaleString('pt-BR')+'%'+
      (key==='reports'?' dos relatórios':' do total\n'+groups[p.dataIndex].rows.length+' despesas')},
    series:[{type:'pie',radius:['55%','84%'],center:['50%','50%'],label:{show:false},
      itemStyle:{borderColor:theme('surface'),borderWidth:3,borderRadius:4},
      data:groups.map(g=>({name:g.name,value:g.value,itemStyle:{color:g.color}}))}],
  },{click:p=>onPick?.(groups[p.dataIndex])});
}

export function segmentedVolume(id,series,segments,lookup,onPick){
  if(!series.now.some(g=>g.rows.length))return chart(id,null);
  const build=(name,type,data,color,stack)=>({name,type,data,stack,itemStyle:{color,borderRadius:[3,3,0,0]},
    animationDelay:delay,barMaxWidth:26,symbol:'none',lineStyle:{type:'dashed',width:2}});
  chart(id,{
    grid:{...grid,top:38,bottom:35},legend:{type:'scroll',top:0,textStyle:{color:theme('muted')}},
    tooltip:{...tooltip(),trigger:'axis',formatter:ps=>ps[0].axisValue+'\n'+ps.map(p=>p.seriesName+': '+format('reports',p.value)).join('\n')},
    xAxis:{type:'category',...axis(),data:series.now.map(g=>dateLabel(g.name))},yAxis:{...axisValue('reports'),minInterval:1},
    dataZoom:[{type:'slider',height:14,bottom:3,brushSelect:false}],
    series:[...segments.map((name,i)=>build(name,'bar',series.now.map(x=>lookup(x.name,name)?.value??0),colors()[i%colors().length],'report')),
      ...(series.before.length?[build('Comparação · total','line',series.now.map((_,i)=>series.before[i]?.value??null),theme('muted'))]:[])],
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
    itemStyle:f.value==null?{areaColor:muted}:f.value===0?{areaColor:theme('accent-soft')}:undefined});
  const common={map:mesh,left:'center',top:16,bottom:33,layoutCenter:['50%','48%'],layoutSize:'89%',
    roam:true,scaleLimit:{min:1,max:6},itemStyle:{areaColor:muted,borderColor:line,borderWidth:1},
    emphasis:{label:{show:false},itemStyle:{areaColor:tint,borderColor:text}},select:{label:{show:false},itemStyle:{areaColor:colors()[1],borderColor:text}},selectedMode:'single'};
  chart(id,{
    tooltip:{...tooltip(),formatter:tooltipText},
    visualMap:mode==='fill'?{min:0,max,seriesIndex:0,orient:'horizontal',left:'center',bottom:0,showLabel:false,
      calculable:false,itemWidth:10,itemHeight:90,text:['Maior','Menor'],textStyle:{color:theme('muted')},inRange:{color:[theme('accent-soft'),tint]}}:undefined,
    geo:mode==='circles'?{...common,regions:features.map(f=>({name:f.code,selected:f.code===selected}))}:undefined,
    series:mode==='fill'?[{type:'map',...common,data:features.map(region)}]:[{type:'scatter',coordinateSystem:'geo',
      data:features.filter(f=>f.value!=null).map(f=>({name:f.code,value:[f.lon,f.lat,f.value]})),
      symbolSize:v=>Math.max(5,Math.min(35,7+27*Math.sqrt(v[2]/max))),itemStyle:{color:tint,opacity:.8,borderColor:theme('surface'),borderWidth:1}}],
  },{click:p=>{if(dataByCode.has(p.name))choose(p.name);}});
}
