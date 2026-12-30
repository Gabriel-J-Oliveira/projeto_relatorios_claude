// One foreground indicator, even when several views await the same data.
const tasks = new Map();
let visible;
function release(task) {
  clearTimeout(task.timer);
  if (tasks.get(task.host) === task) tasks.delete(task.host);
  if (task === visible) {
    task.node.remove();
    task.host.classList.remove('lp-anchor');
    visible = null;
  }
}
function refresh() {
  for (const t of tasks.values()) {
    if (!t.host.isConnected || t.host.closest('[hidden],dialog:not([open])') || t.route !== location.hash)
      release(t);
  }
  const next = [...tasks.values()].reverse().find(t => t.due);
  if (next === visible) return;
  if (visible) {
    visible.node.remove();
    visible.host.classList.remove('lp-anchor');
  }
  visible = next;
  observer.disconnect();
  if (!next) return;
  if (getComputedStyle(next.host).position === 'static') next.host.classList.add('lp-anchor');
  next.host.append(next.node);
  // Observe only this branch, not every change to a chart or table.
  for(let el=next.host;el;el=el.parentElement)
    observer.observe(el,{childList:true,attributes:true,attributeFilter:['hidden','open']});
}
const observer = typeof MutationObserver!=='undefined' && new MutationObserver(() => {
  if (visible && (!visible.node.isConnected || visible.host.closest('[hidden],dialog:not([open])'))) {
    release(visible);
    refresh();
  }
  if (!visible) observer.disconnect();
});
if(typeof window!=='undefined'){
  window.addEventListener('hashchange',refresh);
  window.addEventListener('pagehide',()=>{for(const t of tasks.values())release(t)});
}

export function pulse(host,label,variant='contextual') {
  if (!host) return ()=>{};
  if (tasks.has(host)) release(tasks.get(host));
  const node = document.createElement('span');
  node.className = 'liquid-pulse lp-'+variant;
  node.setAttribute('role','status');
  node.innerHTML='<span class="lp-wave" aria-hidden="true"><i></i><i></i><i></i></span><span class="lp-label"></span>';
  node.lastChild.textContent=label;
  const task={host,node,route:location.hash};
  tasks.set(host,task);
  task.timer=setTimeout(()=>{
    task.due=true;
    refresh();
  },1000);
  return ()=>{release(task);refresh()};
}

export async function during(host,label,operation,variant) {
  const stop=pulse(host,label,variant);
  try { return await operation(); }
  finally { stop(); }
}

export function loadingProof(host) {
  const media=host?.querySelector('img,iframe');
  if (!media || media.complete) return;
  const stop=pulse(host,'Abrindo comprovante');
  const changed=new MutationObserver(()=>{if(!host.contains(media))finish()});
  const finish=()=>{
    changed.disconnect();
    media.removeEventListener('load',finish);
    media.removeEventListener('error',finish);
    stop();
  };
  media.addEventListener('load',finish);
  media.addEventListener('error',finish);
  changed.observe(host,{childList:true});
}
