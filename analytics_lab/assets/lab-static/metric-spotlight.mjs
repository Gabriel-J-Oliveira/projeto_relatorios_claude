import {categories,groups,value} from './data.mjs';

export function metricComparison(current, previous, key, comparable=true){
  const currentValue=value(current,key), previousValue=comparable?value(previous,key):null;
  const delta=currentValue==null||previousValue==null?null:currentValue-previousValue;
  return {current:currentValue,previous:previousValue,delta,
    percent:delta==null||previousValue===0?null:delta/Math.abs(previousValue)*100};
}

export function expenseCategoryVariations(current, previous){
  const now=new Map(groups(current,'category','total').map(group=>[group.name,group]));
  const before=new Map(groups(previous,'category','total').map(group=>[group.name,group]));
  return categories.filter(name=>now.has(name)||before.has(name)).map(name=>{
    const currentGroup=now.get(name), previousGroup=before.get(name);
    const currentValue=currentGroup?.value||0, previousValue=previousGroup?.value||0;
    const delta=currentValue-previousValue;
    return {name,current:currentValue,previous:previousValue,delta,
      percent:previousValue===0?null:delta/Math.abs(previousValue)*100,
      currentCount:currentGroup?.rows.length||0,previousCount:previousGroup?.rows.length||0,
      currentRows:currentGroup?.rows||[],previousRows:previousGroup?.rows||[]};
  }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||categories.indexOf(a.name)-categories.indexOf(b.name));
}

export function sumCategoryVariation(items){return items.reduce((sum,item)=>sum+item.delta,0)}

export function leadingVariations(items){
  return {increase:items.filter(item=>item.delta>0).sort((a,b)=>b.delta-a.delta)[0]||null,
    reduction:items.filter(item=>item.delta<0).sort((a,b)=>a.delta-b.delta)[0]||null};
}
