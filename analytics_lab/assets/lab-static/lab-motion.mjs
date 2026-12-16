const root=document.documentElement;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let channel,appearance,appearanceRequest=0,appearanceFinishCleanup;
let chartPhase=null;

export function withChartMotion(phase,render){
  const previous=chartPhase;
  chartPhase=phase;
  try{return render()}finally{chartPhase=previous}
}

const blockSelector='.panel, .finance-opening, .finance-reconciliation, .finance-investigation, .client-wallet, .client-profile-shell > :not(footer)';
const visible=node=>{
  const rect=node.getBoundingClientRect();
  return rect.width>0&&rect.height>0&&rect.bottom>0&&rect.top<innerHeight+64;
};
function revealTargets(content=document.getElementById('content')){
  const candidates=[...content.querySelectorAll(blockSelector)];
  const blocks=candidates.filter(block=>!candidates.some(parent=>parent!==block&&parent.contains(block))&&visible(block));
  const kpis=[...document.querySelectorAll('#kpis:not([hidden]) .kpi')].filter(visible);
  return [...kpis,...blocks].sort((a,b)=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);
}
function revealPlan(kind,count,totalDuration){
  const total=totalDuration??(kind==='appearance'?520:420);
  const duration=kind==='appearance'?Math.min(totalDuration?110:280,Math.max(80,total-24)):kind==='initial'?260:230;
  const amount=count>1?Math.max(0,total-duration-24):0;
  return {duration,total,amount,delay:index=>count>1?Math.round(amount*index/(count-1)):0};
}

export function chartEntrance(node){
  if(!chartPhase||chartPhase.kind==='update')return null;
  if(chartPhase.kind==='appearance')return {animation:false};
  const block=node.closest(blockSelector);
  if(node.getBoundingClientRect().top>innerHeight)return null;
  const targets=revealTargets(),index=Math.max(0,targets.findIndex(target=>target===block||target.contains(block)||block?.contains(target)));
  const plan=revealPlan(chartPhase.kind,targets.length),lead=plan.delay(index);
  return {lead,animationDuration:Math.max(120,Math.min(260,plan.total-lead-100)),maxDelay:84};
}

export function enterView({kind,stagger,motion,intensity,totalDuration}){
  channel?.revert();
  channel=null;
  if(!motion||reduced.matches||!window.gsap)return;
  const content=document.getElementById('content');
  const targets=revealTargets(content);
  const initial=kind==='initial';
  const plan=revealPlan(kind,targets.length,totalDuration);
  channel=window.gsap.context(()=>{
    const timeline=window.gsap.timeline({defaults:{ease:'power2.out',clearProps:'opacity,transform'}});
    if(initial)timeline.fromTo('.filters',{opacity:.72,y:4*intensity},{opacity:1,y:0,duration:.2},0);
    if(targets.length)timeline.fromTo(targets,{opacity:.5,y:10*intensity},{opacity:1,y:0,duration:plan.duration/1000,stagger:{amount:plan.amount/1000,from:'start'}},initial?.04:.015);
  });
}

export function stopViewMotion(){
  channel?.revert();
  channel=null;
}

export function transitionAppearance(apply,{origin,kind,motion,onFinished}){
  const request=++appearanceRequest;
  appearanceFinishCleanup?.();
  appearanceFinishCleanup=null;
  appearance?.skipTransition();
  appearance=null;
  let committed=false;
  const commit=()=>{if(request===appearanceRequest){apply();committed=true}};
  let didFinish=false;
  const finish=transitioned=>{if(committed&&!didFinish){didFinish=true;appearanceFinishCleanup?.();appearanceFinishCleanup=null;onFinished?.({transitioned})}};
  const sidebar=kind==='finish'?document.querySelector('.sidebar'):null;
  if(!motion||reduced.matches||document.hidden||!document.startViewTransition||
    !CSS.supports('selector(::view-transition-new(root))')||
    (!sidebar&&(!origin||!CSS.supports('clip-path','circle(0px at 0px 0px)')))){
    root.removeAttribute('data-appearance-motion');
    commit();
    finish(false);
    return;
  }
  if(!sidebar){
    const rect=origin.getBoundingClientRect();
    const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
    const radius=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
    for(const [key,value] of Object.entries({x,y,radius}))root.style.setProperty('--appearance-'+key,value+'px');
  }
  root.dataset.appearanceMotion=kind;
  try{
    if(kind==='theme'||kind==='palette'){
      const onRevealEnd=event=>{
        if(request===appearanceRequest&&event.animationName==='lab-appearance-reveal'&&event.pseudoElement==='::view-transition-new(root)')finish(true);
      };
      document.addEventListener('animationend',onRevealEnd);
      const fallback=window.setTimeout(()=>finish(true),500);
      appearanceFinishCleanup=()=>{document.removeEventListener('animationend',onRevealEnd);window.clearTimeout(fallback)};
    }
    const transition=document.startViewTransition(commit);
    appearance=transition;
    transition.ready.catch(()=>{});
    const cleanup=()=>{
      if(request!==appearanceRequest)return;
      appearance=null;
      root.removeAttribute('data-appearance-motion');
      finish(true);
    };
    transition.finished.then(cleanup,cleanup);
  }catch{
    root.removeAttribute('data-appearance-motion');
    commit();
    finish(false);
  }
}

reduced.addEventListener('change',event=>{
  if(!event.matches)return;
  stopViewMotion();
  appearance?.skipTransition();
});
