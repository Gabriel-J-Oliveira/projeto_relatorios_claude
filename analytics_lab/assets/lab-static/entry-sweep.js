(() => {
  const key = 'rv-v2:entry';
  const base = new URL('.', document.currentScript.src);
  const login = document.querySelector('#access[type="submit"]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let previous;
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
      login.textContent = 'Verificando acesso…';
      setTimeout(reset, 20000);
      if (reduced.matches || !main.animate) return;
      const [x,y,w,h] = boxes[7];
      main.style.transformOrigin = (x+w/2)+'px '+(y+h/2+scrollY)+'px';
      main.animate([{transform:'scale(1)'},{transform:'scale('+scale+')'}],
        {duration:650,easing:'cubic-bezier(.18,.76,.2,1)',fill:'forwards'});
      const inset = Math.max(0,(w-232)/2);
      const caption = document.createElement('span');
      caption.textContent = login.textContent;
      login.replaceChildren(caption);
      caption.animate([{transform:'translateY(6px)',opacity:.35},{transform:'none',opacity:1}],
        {duration:220,easing:'ease-out'});
      login.animate([
        {transform:'scale(1)',clipPath:'inset(0 round 12px)'},
        {transform:'scale(.94,.9)',offset:.21},
        {transform:'scale(1.025,1.05)',clipPath:'inset(0 '+inset+'px round 28px)',offset:.75},
        {transform:'scale(1)',clipPath:'inset(0 '+inset+'px round 28px)'}
      ],{duration:440,easing:'cubic-bezier(.2,.64,.3,1)',fill:'forwards'});
      try {
        sessionStorage.setItem(key, JSON.stringify({at:Date.now(),boxes,scale,w:innerWidth,h:innerHeight}));
      } catch {}
    });
    return;
  }

  const bridge = document.getElementById('entry-bridge');
  if (!previous?.boxes || reduced.matches || Date.now()-previous.at>45000) return bridge?.remove();
  const {w,h,boxes,scale} = previous;
  if (Math.abs(w-innerWidth)>24 || Math.abs(h-innerHeight)>24 || boxes.length!==9) return bridge?.remove();
  const [left,top,width,height] = boxes[7];
  const x = left+width/2, y = top+height/2;
  const ready = () => document.querySelector('#content[data-page][aria-busy="false"]');
  const failed = () => document.querySelector('#error:not([hidden])');
  if (ready() || failed()) return bridge?.remove();
  const overlay = document.createElement('div');
  overlay.style.cssText='position:fixed;inset:0;z-index:2147483646;pointer-events:none';
  overlay.setAttribute('role','status');
  overlay.setAttribute('aria-label','Carregando o sistema');
  const picture = document.createElement('canvas');
  const ratio = Math.min(devicePixelRatio,1200/Math.max(w,h));
  picture.width = Math.round(w*ratio);
  picture.height = Math.round(h*ratio);
  picture.style.cssText='width:100%;height:100%;display:block';
  const ctx = picture.getContext('2d');
  if (!ctx) return;
  ctx.scale(ratio,ratio);
  const art = new Image(), logo = new Image();
  art.src = new URL('controlsul-sweep.webp',base);
  logo.src = new URL('controlsul-wordmark.webp',base);

  // Rebuild only public artwork and fixed copy. No DOM serialization or field values.
  function paint() {
    ctx.fillStyle='#010915';
    ctx.fillRect(0,0,w,h);
    const mobile = w<=850 || w<=h;
    const size = !mobile && w/h<=1.5 ? w : Math.max(w,h*art.width/art.height);
    const tall = size*art.height/art.width;
    ctx.globalAlpha = mobile ? .18 : 1;
    ctx.drawImage(art,(w-size)*(mobile?.65:.5),(h-tall)/2,size,tall);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    ctx.translate(-x,-y);
    ctx.textBaseline='middle';
    const copy = ['', 'Relatórios de viagem','Entre com sua conta Controlsul.','Usuário','','Senha','','Acesso confirmado','Acesso restrito a usuários autorizados'];
    boxes.forEach(([a,b,c,d,font],i)=>{
      if (!i) {
        ctx.filter='brightness(1.58)';
        ctx.drawImage(logo,a,b,c,d);
        ctx.filter='none';
        return;
      }
      if ([4,6,7].includes(i)) {
        ctx.beginPath();
        const pill = Math.min(c,232);
        ctx.roundRect(i===7?x-pill/2:a,b,i===7?pill:c,d,i===7?d/2:12);
        ctx.fillStyle=i===7?'#54daf5':'#0c1a29';
        ctx.shadowColor='#31dfff80';
        ctx.shadowBlur=i===7?30:0;
        ctx.fill();
        ctx.shadowBlur=0;
        if (i!==7) {
          ctx.strokeStyle='#abbdd04a';
          ctx.stroke();
          ctx.fillStyle='#98acbf';
          for(let j=0;j<6;j++){ctx.beginPath();ctx.arc(a+22+j*10,b+d/2,2,0,Math.PI*2);ctx.fill()}
          return;
        }
      }
      ctx.fillStyle=i===7?'#002337':i===2||i===8?'#b3c2d3':'#f5fbff';
      ctx.font=(i===1||i===7?'600 ':'400 ')+font+'px Geist, sans-serif';
      ctx.textAlign=i===7?'center':'left';
      ctx.fillText(copy[i],i===7?x+12:a,b+d/2,c);
    });
    ctx.restore();
  }
  let renderer, engine, frame, stopped=false;
  const observer = new MutationObserver(check);
  const timeout = setTimeout(stop,15000);
  function stop() {
    if (stopped) return;
    bridge?.remove();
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
  else watch();
  function check() {
    if (stopped || failed()) return stop();
    if (frame) return;
    if (!ready()) return;
    observer.disconnect();
    if (!engine) return stop();
    const {canvas,draw} = engine;
    // Start on the first painted frame; slow frames must not stretch the timeline.
    let last, elapsed=0;
    function tick(now) {
      if (last === undefined) overlay.replaceChildren(canvas);
      else elapsed+=Math.min(64,now-last);
      last=now;
      const progress=elapsed/2000;
      if (progress>=1 || renderer.lost) return stop();
      try { draw(Math.max(0,progress)); } catch { return stop(); }
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  }
  Promise.all([art.decode(),logo.decode()]).then(()=>{
    if (stopped || ready() || failed()) return stop();
    paint();
    overlay.append(picture);
    const checkmark = document.createElementNS('http://www.w3.org/2000/svg','svg');
    checkmark.setAttribute('viewBox','0 0 24 24');
    checkmark.style.cssText='position:absolute;width:22px;height:22px;color:#002337;left:'+(x-94)+'px;top:'+(y-11)+'px';
    const stroke = document.createElementNS(checkmark.namespaceURI,'path');
    stroke.setAttribute('d','M4 12l5 5L20 6');
    stroke.style.cssText='stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;fill:none;stroke-dasharray:26';
    checkmark.append(stroke);
    overlay.append(checkmark);
    stroke.animate([{strokeDashoffset:26},{strokeDashoffset:0}],{duration:320,easing:'ease-out'});
    document.body.append(overlay);
    bridge?.remove();
  }).catch(stop);

  Promise.all([import(new URL('glass-wave-model.mjs',base)),import(new URL('glass-wave-renderer.mjs',base)),
    art.decode(),logo.decode(),document.fonts.load('600 16px Geist')]).then(([model,{WaveRenderer}])=>{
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
    surface.beginPath();
    surface.moveTo(x-90,y);surface.lineTo(x-86,y+4);surface.lineTo(x-76,y-6);
    surface.lineWidth=2.5;surface.strokeStyle='#002337';surface.stroke();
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
    draw(0);
    engine={canvas,draw};
    check();
  }).catch(stop);
})();
