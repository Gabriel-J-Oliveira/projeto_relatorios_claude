(() => {
  const key = 'rv-v2:entry';
  const base = new URL('.', document.currentScript.src);
  const login = document.querySelector('#access[type="submit"]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let previous;
  // The two documents share a clock and the same button geometry. Only public
  // labels and the button's position cross the visual hand-off to the lens.
  function ease(t,a,b,c,d) {
    if (t<=0 || t>=1) return Math.max(0,Math.min(1,t));
    const cubic=(u,p,q)=>3*u*(1-u)*((1-u)*p+u*q)+u*u*u;
    let lo=0, hi=1;
    for(let i=0;i<12;i++){
      const u=(lo+hi)/2;
      if(cubic(u,a,c)<t) lo=u; else hi=u;
    }
    return cubic((lo+hi)/2,b,d);
  }

  function action(ctx,w,h,age,success) {
    const press=ease(age/680,.2,.8,.2,1);
    const merge=ease((age-60)/490,.4,0,.2,1);
    const done=ease(success/440,.4,0,.2,1);
    const swell=Math.sin(Math.PI*ease(success/650,.34,0,.35,1));
    const target=Math.min(232,Math.max(184,w*.72));
    const half=(w+(target-w)*press-26*done)/2;
    const r=h/2, radius=12+(r-12)*press;
    const neck=Math.sin(Math.PI*merge);
    const joint=half-radius-17, pinch=r*.65*neck;
    ctx.save();
    ctx.scale(1-.04*Math.sin(Math.PI*press)+.06*swell,1-.07*neck+.08*swell);
    const fill=ctx.createLinearGradient(-half,-r,half,r);
    fill.addColorStop(0,'#70e5fa');
    fill.addColorStop(.5,'rgb('+(74+100*swell)+' 214 248)');
    fill.addColorStop(1,'#23c1ec');
    ctx.fillStyle=fill;
    // Symmetric Bezier shoulders join the trailing droplet to the body.
    ctx.beginPath();
    ctx.moveTo(-half+radius,-r);
    ctx.lineTo(joint-38,-r);
    ctx.bezierCurveTo(joint-14,-r,joint-12,-r+pinch,joint,-r+pinch);
    ctx.bezierCurveTo(joint+9,-r+pinch,joint+7,-r,half-radius,-r);
    ctx.arcTo(half,-r,half,0,radius);
    ctx.arcTo(half,r,0,r,radius);
    ctx.bezierCurveTo(joint+7,r,joint+9,r-pinch,joint,r-pinch);
    ctx.bezierCurveTo(joint-12,r-pinch,joint-14,r,joint-38,r);
    ctx.arcTo(-half,r,-half,0,radius);
    ctx.arcTo(-half,-r,0,-r,radius);
    ctx.closePath();
    ctx.shadowColor='#31dfff66';
    ctx.shadowBlur=12+14*swell;
    ctx.fill();
    ctx.shadowBlur=0;
    ctx.fillStyle=ctx.strokeStyle='#002337';
    ctx.font='650 15px Geist, sans-serif';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    const label=(text,alpha,dy)=>{
      ctx.globalAlpha=alpha;
      ctx.fillText(text,-15,dy,2*half-65);
    };
    label('Acessar sistema',1-merge,-9*merge);
    label('Verificando…',merge*(1-done),9*(1-merge)-8*done);
    label('Confirmado',done,8*(1-done));
    ctx.translate(64+neck*(half-radius-64)-10*done,0);
    ctx.lineWidth=2;
    ctx.lineCap=ctx.lineJoin='round';
    ctx.globalAlpha=1-merge;
    ctx.beginPath();ctx.moveTo(-7,0);ctx.lineTo(7,0);
    ctx.moveTo(1,-6);ctx.lineTo(7,0);ctx.lineTo(1,6);ctx.stroke();
    ctx.globalAlpha=merge*(1-done);
    ctx.beginPath();ctx.arc(0,0,7,age/155,age/155+4.6);ctx.stroke();
    ctx.globalAlpha=done;
    ctx.setLineDash([24,24]);ctx.lineDashOffset=24*(1-done);
    ctx.beginPath();ctx.moveTo(-7,0);ctx.lineTo(-2,5);ctx.lineTo(8,-6);ctx.stroke();
    ctx.restore();
  }

  function animateButton(parent,w,h,at,confirmed) {
    const canvas=document.createElement('canvas');
    const density=Math.min(2,devicePixelRatio);
    canvas.width=Math.round((w+64)*density);
    canvas.height=Math.round((h+64)*density);
    canvas.style.cssText='position:absolute;pointer-events:none;left:-32px;top:-32px;width:'+(w+64)+'px;height:'+(h+64)+'px';
    const ctx=canvas.getContext('2d');
    ctx.scale(density,density);
    ctx.translate(w/2+32,h/2+32);
    parent.append(canvas);
    function update(){
      if (!canvas.isConnected) return;
      const age=Date.now()-at;
      const success=confirmed?.at?Math.max(0,Date.now()-confirmed.at):0;
      ctx.clearRect(-w/2-32,-h/2-32,w+64,h+64);
      action(ctx,w,h,age,success);
      if (success<650) requestAnimationFrame(update);
    }
    update();
  }
  try {
    previous = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
  } catch { /* Native navigation still works. */ }

  if (login) {
    const reveal = document.getElementById('reveal');
    const password = login.form.elements.namedItem('password');
    reveal.hidden = false;
    reveal.onclick = () => {
      const visible = password.type === 'password';
      password.type = visible ? 'text' : 'password';
      reveal.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
      document.getElementById('slash').setAttribute('visibility', visible ? 'visible' : 'hidden');
    };
    let pending = false;
    const original = [...login.childNodes];
    const main = document.querySelector('main');
    const scale = .955;
    function reset() {
      if (!pending) return;
      pending = false;
      login.replaceChildren(...original);
      login.removeAttribute('style');
      login.removeAttribute('aria-label');
      login.removeAttribute('aria-busy');
      login.removeAttribute('aria-disabled');
      main.getAnimations().forEach(a => a.cancel());
      login.getAnimations().forEach(a => a.cancel());
      try { sessionStorage.removeItem(key); } catch {}
    }
    window.addEventListener('pageshow', reset);
    login.form.addEventListener('submit', event => {
      if (event.defaultPrevented) return;
      if (pending) return event.preventDefault();
      pending = true;
      const boxes = [...main.querySelectorAll('.brand,h1,p,label,.field,#access,footer')].map(el => {
        const {x,y,width,height} = el.getBoundingClientRect();
        return [x,y,width,height,parseFloat(getComputedStyle(el).fontSize)];
      });
      login.setAttribute('aria-busy','true');
      login.setAttribute('aria-disabled','true');
      const at=Date.now();
      setTimeout(reset,20000);
      if (reduced.matches || !main.animate) {
        login.textContent='Verificando acesso…';
        return;
      }
      const [x,y,w,h] = boxes[7];
      main.style.transformOrigin = (x+w/2)+'px '+(y+h/2+scrollY)+'px';
      main.animate([{transform:'scale(1)'},{transform:'scale('+scale+')'}],
        {duration:650,easing:'cubic-bezier(.18,.76,.2,1)',fill:'forwards'});
      login.replaceChildren();
      login.setAttribute('aria-label','Verificando acesso');
      login.style.cssText='position:relative;background:none;box-shadow:none;filter:none';
      animateButton(login,w,h,at,null);
      try {
        sessionStorage.setItem(key, JSON.stringify({at,boxes,scale,w:innerWidth,h:innerHeight}));
      } catch {}
    });
    return;
  }

  const overlay = document.getElementById('entry-bridge');
  if (!overlay) return;
  if (!previous?.boxes || reduced.matches || Date.now()-previous.at>45000) return overlay.remove();
  const {w,h,boxes,scale} = previous;
  if (Math.abs(w-innerWidth)>24 || Math.abs(h-innerHeight)>24 || boxes.length!==9) return overlay.remove();
  const [left,top,width,height] = boxes[7];
  const x = left+width/2, y = top+height/2;
  const ready = () => document.querySelector('#content[data-page][aria-busy="false"]');
  const failed = () => document.querySelector('#error:not([hidden])');
  if (failed()) return overlay.remove();
  overlay.setAttribute('role','status');
  overlay.setAttribute('aria-label','Carregando o sistema');
  const picture = document.createElement('canvas');
  const ratio = Math.min(devicePixelRatio,1200/Math.max(w,h));
  picture.width = Math.round(w*ratio);
  picture.height = Math.round(h*ratio);
  picture.style.cssText='width:100%;height:100%;display:block';
  const ctx = picture.getContext('2d');
  if (!ctx) return overlay.remove();
  ctx.scale(ratio,ratio);
  const art = new Image(), logo = new Image();
  art.src = new URL('controlsul-sweep.webp',base);
  logo.src = new URL('controlsul-wordmark.webp',base);

  // Rebuild only public artwork and fixed copy. No DOM serialization or field values.
  function paint(decoded=true) {
    if (decoded) {
      ctx.fillStyle='#010915';
      ctx.fillRect(0,0,w,h);
      const mobile = w<=850 || w<=h;
      const size = !mobile && w/h<=1.5 ? w : Math.max(w,h*art.width/art.height);
      const tall = size*art.height/art.width;
      ctx.globalAlpha = mobile ? .18 : 1;
      ctx.drawImage(art,(w-size)*(mobile?.65:.5),(h-tall)/2,size,tall);
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    ctx.translate(-x,-y);
    ctx.textBaseline='middle';
    const copy = ['', 'Relatórios de viagem','Entre com sua conta Controlsul.','Usuário','','Senha','','Acesso confirmado','Acesso restrito a usuários autorizados'];
    boxes.forEach(([a,b,c,d,font],i)=>{
      if (!i) {
        if (!decoded) return;
        ctx.filter='brightness(1.58)';
        ctx.drawImage(logo,a,b,c,d);
        ctx.filter='none';
        return;
      }
      if (i===7) return;
      if (i===4 || i===6) {
        ctx.beginPath();
        ctx.roundRect(a,b,c,d,12);
        ctx.fillStyle='#0c1a29';
        ctx.fill();
        ctx.strokeStyle='#abbdd04a';
        ctx.stroke();
        ctx.fillStyle='#98acbf';
        for(let j=0;j<6;j++){ctx.beginPath();ctx.arc(a+22+j*10,b+d/2,2,0,Math.PI*2);ctx.fill()}
        return;
      }
      ctx.fillStyle=i===2||i===8?'#b3c2d3':'#f5fbff';
      ctx.font=(i===1?'600 ':'400 ')+font+'px Geist, sans-serif';
      ctx.fillText(copy[i],a,b+d/2,c);
    });
    ctx.restore();
  }
  const confirmation={at:0};
  let renderer, engine, frame, stopped=false;
  const observer = new MutationObserver(check);
  const timeout = setTimeout(stop,Math.max(0,15000-performance.now()));
  function stop() {
    if (stopped) return;
    stopped=true;
    clearTimeout(timeout);
    observer.disconnect();
    cancelAnimationFrame(frame);
    overlay.remove();
    renderer?.dispose();
    window.removeEventListener('resize',stop);
    window.removeEventListener('pagehide',stop);
    reduced.removeEventListener('change',stop);
  }
  window.addEventListener('resize',stop);
  window.addEventListener('pagehide',stop);
  reduced.addEventListener('change',stop);
  const watch = () => {
    for (const el of document.querySelectorAll('#content,#error'))
      observer.observe(el,{attributes:true,attributeFilter:['hidden','data-page','aria-busy']});
    check();
  };
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',watch,{once:true});
  else queueMicrotask(watch);
  function check() {
    if (stopped || failed()) return stop();
    if (frame || !engine) return;
    if (!confirmation.at && (ready() || document.querySelector('#content[aria-busy="true"]')))
      confirmation.at=Math.max(previous.at+440,Date.now());
    if (!ready()) return;
    observer.disconnect();
    const {canvas,draw} = engine;
    // Start on the first painted frame; slow frames must not stretch the timeline.
    let last, elapsed=0;
    function tick(now) {
      if (Date.now()-confirmation.at<560) {
        frame=requestAnimationFrame(tick);
        return;
      }
      if (last === undefined) {
        overlay.replaceChildren(canvas);
        overlay.style.background='transparent';
        overlay.style.pointerEvents='none';
      }
      else elapsed+=Math.min(64,now-last);
      last=now;
      const progress=elapsed/2600;
      if (progress>=1 || renderer.lost) return stop();
      try { draw(Math.max(0,progress)); } catch { return stop(); }
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  }
  // The form and running button must already be there when decoding is slow.
  function mount() {
    paint(false);
    overlay.append(picture);
    const holder=document.createElement('div');
    holder.style.cssText='position:absolute;left:'+left+'px;top:'+top+'px;width:'+width+'px;height:'+height+'px;transform:scale('+scale+')';
    overlay.append(holder);
    overlay.setAttribute('aria-label','Acesso confirmado. Carregando o sistema.');
    animateButton(holder,width,height,previous.at,confirmation);
  }
  mount();
  const painted=Promise.all([art.decode(),logo.decode()]).then(()=>{
    if (stopped || failed()) return stop();
    paint();
  }).catch(stop);

  Promise.all([import(new URL('glass-wave-model.mjs',base)),import(new URL('glass-wave-renderer.mjs',base)),
    painted,document.fonts.load('600 16px Geist')]).then(([model,{WaveRenderer}])=>{
    if (stopped) return;
    paint();
    const canvas=picture.cloneNode();
    renderer=new WaveRenderer(canvas,{alpha:true});
    if (!renderer.ok) return stop();
    // Keep text sharp while waiting. Only the transient lens needs a smaller buffer.
    const gl=canvas.getContext('webgl2');
    const info=gl.getExtension('WEBGL_debug_renderer_info');
    const software=info && /swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    const resolution=Math.min(ratio,Math.sqrt((software?44000:880000)/(w*h)));
    canvas.width=Math.round(w*resolution);
    canvas.height=Math.round(h*resolution);
    const unit=Math.max(1,Math.max(w,h)/1000);
    const source={x:(x-height/2)/unit,y:top/unit,w:height/unit,h:height/unit};
    const style={...model.defaultStyle('center'),palette:model.PALETTES.ocean,aberration:.14,
      cornerRadius:0,particleSize:2.4,particleSpread:1.06,particleCount:128};
    const particles=model.makeParticles(style);
    const dots={data:new Float32Array(particles.length*3),count:particles.length};
    const texture=picture.cloneNode();
    const surface=texture.getContext('2d');
    surface.drawImage(picture,0,0);
    surface.scale(ratio,ratio);
    surface.translate(x,y);
    surface.scale(scale,scale);
    action(surface,width,height,1000,700);
    renderer.setScreen(texture,w/unit,h/unit,style.blur);
    function draw(progress) {
      const front=model.waveFront(progress,source,w/unit,h/unit,style);
      particles.forEach((particle,i)=>{
        const spot=model.particleAt(particle,front,source,style);
        dots.data[3*i]=spot.x;
        dots.data[3*i+1]=spot.y;
        dots.data[3*i+2]=spot.a;
      });
      renderer.render(front,style,model.rimLumps(front.time,w/unit,h/unit,0,style.rimPulse),dots);
    }
    const first=model.waveFront(0,source,w/unit,h/unit,style);
    renderer.prime(first,style,model.rimLumps(0,w/unit,h/unit,0,style.rimPulse),dots);
    engine={canvas,draw};
    check();
  }).catch(stop);
})();
