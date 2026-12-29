(() => {
  const key = 'rv-v2:entry';
  const login = document.querySelector('#access[type="submit"]');
  let previous;
  try {
    previous = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
  } catch { /* Native navigation still works. */ }

  function sweep({x, y}, entering) {
    const panel = document.createElement('div');
    panel.setAttribute('role', 'status');
    panel.style.cssText = 'position:fixed;inset:0;z-index:2147483646;display:grid;place-content:center;justify-items:center;gap:20px;background:#02101eef;color:white;font:500 16px system-ui;overflow:hidden';
    const mark = document.createElement('img');
    mark.src = '/rv-v2/static/lab-static/controlsul-wordmark.webp';
    mark.alt = 'Controlsul';
    mark.style.cssText = 'width:180px;filter:brightness(1.55)';
    const label = document.createElement('span');
    label.textContent = entering ? 'Carregando o sistema…' : 'Verificando acesso…';
    panel.append(mark, label);
    document.body.append(panel);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || !panel.animate;
    const origin = x * 100 + '% ' + y * 100 + '%';
    if (!reduced) {
      const easing = 'cubic-bezier(.2,.5,.45,1)';
      if (!entering) panel.animate([{clipPath:'circle(1vmax at '+origin+')'}, {clipPath:'circle(150vmax at '+origin+')'}],
        {duration:1500,easing});
      for (const offset of [0, 120, 260]) {
        const wave = document.createElement('div');
        wave.style.cssText = 'position:absolute;pointer-events:none;width:100vmax;height:100vmax;border-radius:50%;margin:-50vmax;left:'+x*100+'%;top:'+y*100+'%;background:radial-gradient(closest-side,transparent 74%,#009ad51c 87%,#08507666 93%,#4ceeff75 96%,#d5ffff9c 96.6%,#007dae54 97%,transparent 100%);backdrop-filter:blur(4px);mask-image:radial-gradient(closest-side,transparent 78%,black 95%,transparent)';
        panel.prepend(wave);
        wave.animate([{transform:'scale(.015)',opacity:0},{opacity:.95,offset:.09},{transform:'scale(3)',opacity:0}],
          {duration:1500,iterations:Infinity,delay:offset,easing,fill:'backwards'});
      }
    }
    let done = false;
    const timer = setTimeout(() => {
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.textContent = entering ? 'Exibir sistema' : 'Voltar ao login';
      dismiss.style.cssText = 'background:transparent;color:white;border:1px solid #8db4d0;padding:10px;border-radius:8px;cursor:pointer';
      dismiss.onclick = () => entering ? finish() : location.replace(location.href);
      panel.append(dismiss);
    }, 10000);
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      panel.style.pointerEvents = 'none';
      if (reduced || !entering) return panel.remove();
      panel.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(1.06)'}],
        {duration:320,easing:'ease-out'}).finished.finally(() => panel.remove());
    }
    return finish;
  }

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
    let pending;
    login.form.addEventListener('submit', event => {
      if (event.defaultPrevented) return;
      if (pending) return event.preventDefault();
      const box = login.getBoundingClientRect();
      const entry = {at:Date.now(), x:(box.left+box.width/2)/innerWidth, y:(box.top+box.height/2)/innerHeight};
      try { sessionStorage.setItem(key, JSON.stringify(entry)); } catch {}
      pending = sweep(entry, false);
    });
    window.addEventListener('pageshow', () => { pending?.(); pending = null; });
  } else if (previous && Date.now()-previous.at < 45000 && [previous.x,previous.y].every(v => v>=0 && v<=1)) {
    const ready = () => document.querySelector('#content[data-page][aria-busy="false"], #error:not([hidden])');
    if (ready()) return;
    const finish = sweep(previous, true);
    const observer = new MutationObserver(() => { if (ready()) stop(); });
    const timeout = setTimeout(stop, 15000);
    function stop() {
      clearTimeout(timeout);
      observer.disconnect();
      finish();
    }
    observer.observe(document.body, {subtree:true,childList:true,attributes:true,attributeFilter:['aria-busy','data-page','hidden']});
    window.addEventListener('pagehide', stop, {once:true});
  }
})();
