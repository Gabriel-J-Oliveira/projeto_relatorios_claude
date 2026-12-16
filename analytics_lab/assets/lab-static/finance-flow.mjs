const svgNS='http://www.w3.org/2000/svg';

export function connectFinanceLevels(rail,animateDepth,onCardArrival,onComplete){
  const track=rail.querySelector('.finance-flow-track');
  const canvas=track.querySelector('svg.finance-flow-links');
  const columns=[...track.querySelectorAll('.finance-flow-column')];
  const point=(node,column,right)=>[
    column.offsetLeft+node.offsetLeft+(right?node.offsetWidth:0),
    Math.round(column.offsetTop+node.offsetTop+node.offsetHeight/2),
  ];
  const paths=columns.slice(1).map((column,index)=>{
    const parent=columns[index],source=parent.querySelector('.finance-flow-node[aria-pressed=true]');
    const targets=[...column.querySelectorAll('.finance-flow-node')];
    if(!source||!targets.length)return [];
    const [x,y]=point(source,parent,true);
    return targets.map((target,targetIndex)=>{
      const [left,destination]=point(target,column,false);
      const control=Math.round(x+(left-x)*.56);
      return {d:`M ${x} ${y} C ${control} ${y}, ${control} ${destination}, ${left} ${destination}`,key:target.dataset.key,index,targetIndex,total:targets.length};
    });
  });
  const geometry=JSON.stringify(paths.map(group=>group.map(path=>path.d)));
  if(canvas.dataset.geometry===geometry)return;
  canvas.dataset.geometry=geometry;
  const animated=paths.flat().filter(path=>animateDepth===path.index+1);
  let completed=0;
  canvas.replaceChildren(...paths.flat().map(route=>{
    const path=document.createElementNS(svgNS,'path');
    path.setAttribute('d',route.d);path.setAttribute('pathLength','1');path.dataset.targetKey=route.key;
    path.classList.add('finance-flow-link-active');
    if(animateDepth===route.index+1){
      path.classList.add('finance-flow-draw');
      path.style.animationDelay=`${route.targetIndex*50}ms`;
      path.addEventListener('animationend',event=>{
        if(event.animationName!=='finance-flow-draw')return;
        onCardArrival?.(route.key);
        if(++completed===animated.length)onComplete?.();
      },{once:true});
    }
    return path;
  }));
  if(animateDepth==null||!animated.length)onComplete?.();
}

export function installFinanceRail(rail,onScroll){
  let pointer=null,blockClick=false;
  const stop=()=>{
    if(!pointer)return;
    const id=pointer.id;pointer=null;rail.classList.remove('is-dragging');
    if(rail.hasPointerCapture(id))rail.releasePointerCapture(id);
  };
  rail.addEventListener('pointerdown',event=>{
    blockClick=false;
    if(event.pointerType==='touch'||event.button!==0||event.target.closest('select')||rail.scrollWidth<=rail.clientWidth)return;
    pointer={id:event.pointerId,x:event.clientX,y:event.clientY,left:rail.scrollLeft,dragging:false};
  });
  rail.addEventListener('pointermove',event=>{
    if(pointer?.id!==event.pointerId)return;
    if(!(event.buttons&1)){stop();return}
    const delta=event.clientX-pointer.x,vertical=event.clientY-pointer.y;
    if(!pointer.dragging){
      if(Math.abs(vertical)>8&&Math.abs(vertical)>Math.abs(delta)){stop();return}
      if(Math.abs(delta)<7)return;
      pointer.dragging=true;blockClick=true;rail.setPointerCapture(event.pointerId);
      rail.classList.add('is-dragging');
    }
    rail.scrollLeft=pointer.left-delta;
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture','pointerleave']){
    rail.addEventListener(type,event=>{
      if(pointer?.id===event.pointerId&&(type!=='pointerleave'||!pointer.dragging))stop();
    });
  }
  rail.addEventListener('click',event=>{
    if(blockClick&&event.detail){event.preventDefault();event.stopPropagation();blockClick=false}
  },true);
  rail.addEventListener('dragstart',event=>event.preventDefault());
  rail.addEventListener('scroll',onScroll,{passive:true});
}

export function positionFinancePopover(popover,anchor){
  if(!anchor?.isConnected){popover.hidePopover();return}
  const node=anchor.getBoundingClientRect(),rail=anchor.closest('.finance-flow-rail').getBoundingClientRect();
  const vw=document.documentElement.clientWidth,vh=document.documentElement.clientHeight;
  const left=Math.max(rail.left,8),right=Math.min(rail.right,vw-8);
  const main=anchor.closest('#main-scroll').getBoundingClientRect();
  const top=Math.max(8,main.top),bottom=Math.min(main.bottom,vh-8);
  if(node.right<=left||node.left>=right||node.bottom<=top||node.top>=bottom){popover.hidePopover();return}
  const {offsetWidth:width,offsetHeight:height}=popover;
  const x=Math.min(vw-width-8,Math.max(8,node.left));
  const y=node.bottom+8+height<=vh-8||node.top-height-8<8?node.bottom+8:node.top-height-8;
  popover.style.left=Math.max(8,x)+'px';
  popover.style.top=Math.max(8,Math.min(vh-height-8,y))+'px';
}
