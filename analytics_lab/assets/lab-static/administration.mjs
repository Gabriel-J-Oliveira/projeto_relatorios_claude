export function integratedAdministration({root,esc,btn,heading,field,modal,mount,icons,openDestination},kind,flow){
  const prefix=window.LAB_BOOTSTRAP.urlPrefix+'/analytics-lab/api/';
  const base=prefix+(kind==='help'?'help/':'users/');
  const api=async (path='',body)=>{
    const response=await fetch(base+path,{method:body?'POST':'GET',body,
      headers:{Accept:'application/json',...(body?{'X-CSRFToken':window.LAB_BOOTSTRAP.csrfToken}:{})}});
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data)throw Error(data?.error||(response.status===403?'Sem autorização para este módulo.':'Não foi possível consultar o servidor.'));
    return data;
  };
  const title=kind==='help'?'Ajuda':kind==='access'?'Central de permissões':'Usuários';
  mount(heading(title,'')+'<p role="status">Consultando servidor…</p>');
  const marker=root.firstElementChild;
  const alive=()=>marker.isConnected&&!root.hidden;
  const error=err=>{if(alive())root.querySelector('[role=status]').textContent=err.message;};
  const link=(label,dest)=>`<a class="button" href="#${dest}">${esc(label)}</a>`;
  if(kind==='help'){
    const slug=flow?.slug,query=flow?.q||'',category=flow?.category||'';
    api(slug?encodeURIComponent(slug)+'/':'?'+new URLSearchParams({q:query,category})).then(data=>{
      if(!alive())return;
      const articles=items=>items.map(item=>`<div class="office-line"><div><b>${esc(item.title)}</b><small>${esc(item.summary)}</small></div>${link('Ler artigo','help/'+encodeURIComponent(item.slug))}</div>`).join('');
      if(slug){
        mount(heading(esc(data.article.title),esc(data.article.summary),link('Voltar à ajuda','help'))+
          '<article class="office-paper office-help-content">'+data.html+'</article>'+
          '<section class="office-paper"><h2>Artigos relacionados</h2>'+articles(data.related)+'</section>');
        for(const anchor of root.querySelectorAll('.office-help-content a[href]')){
          const raw=anchor.getAttribute('href');
          if(raw.startsWith('#'))continue;
          let url;try{url=new URL(raw,location.origin+window.LAB_BOOTSTRAP.urlPrefix+'/ajuda/');}catch{anchor.removeAttribute('href');continue;}
          if(url.origin===location.origin){
            const path=url.pathname.replace(new RegExp('^'+window.LAB_BOOTSTRAP.urlPrefix+'/'),'/');
            const articleRoute=path.match(/^\/ajuda\/([a-z0-9-]+)\/$/);
            const categoryRoute=path.match(/^\/ajuda\/categoria\/([a-z0-9-]+)\/$/);
            if(articleRoute)anchor.href='#help/'+articleRoute[1];
            else if(categoryRoute)anchor.href='#help?category='+categoryRoute[1];
            else anchor.href=window.LAB_BOOTSTRAP.urlPrefix+path+url.search+url.hash;
          }
        }
        for(const image of root.querySelectorAll('.office-help-content img[src^="/ajuda/"]')){
          image.src=window.LAB_BOOTSTRAP.urlPrefix+image.getAttribute('src');
        }
        return;
      }
      mount(heading(title,'Central de ajuda do ERP')+
        '<form class="office-tools"><label>Pesquisar <input name="q" type="search" value="'+esc(query)+'"></label><button class="button">Buscar</button></form>'+
        '<div class="office-tools">'+link('Todas','help')+data.categories.map(row=>link(row.title+' · '+row.count,'help?'+new URLSearchParams({category:row.slug}))).join('')+'</div>'+
        '<section class="office-paper">'+(articles(data.items)||'<p>Nenhum artigo encontrado.</p>')+'</section>');
      root.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        const q=new FormData(event.currentTarget).get('q').trim();
        openDestination('help?'+new URLSearchParams({q,category}));
      };
    }).catch(error);
    return;
  }
  const id=flow?.id,q=flow?.q||'',page=flow?.page||1;
  const search=page=>kind+'?'+new URLSearchParams({q,page});
  if(!id){
    api('?'+new URLSearchParams({q,page})).then(data=>{
      if(!alive())return;
      mount(heading(title,data.count+' contas')+
        '<section class="office-paper"><form class="office-tools"><label>Pesquisar <input name="q" type="search" value="'+esc(q)+'"></label><button class="button">Buscar</button></form>'+
        data.items.map(user=>`<div class="office-line"><div><b>${esc(user.name)}</b><small>${esc(user.group||user.origin)}</small></div><span>${user.active?'Ativo':'Inativo'}${user.full?' · Full Access':''}</span>${data.manage?link('Permissões','access/'+user.id):''}</div>`).join('')+
        '<footer class="office-tools">'+(data.page>1?link('Anterior',search(data.page-1)):'')+(data.page<data.pages?link('Próxima',search(data.page+1)):'')+'</footer></section>');
      root.querySelector('form').onsubmit=event=>{event.preventDefault();openDestination(kind+'?'+new URLSearchParams({q:new FormData(event.currentTarget).get('q').trim()}));};
    }).catch(error);
    return;
  }
  function load(){
    return api(id+'/').then(data=>{
      if(!alive())return;
      const {person,groups,history,targets,replication}=data;
      const states=[{value:'herdar',label:'Herdar'},{value:'permitir',label:'Permitir'},{value:'negar',label:'Negar'}];
      mount(heading(title,esc(person.name)+' · '+esc(person.group)+(person.full?' · Full Access protegido':''),link('Voltar ao diretório','access'))+
        '<section class="office-paper"><div class="office-tools">'+btn('history','Histórico','history')+
        (!person.full&&targets.length&&replication.length?btn('replicate','Replicar','copy','primary'):'')+
        '<label>Buscar capacidade <input type="search" name="permission-search"></label><output role="status"></output></div>'+
        '<div class="matrix">'+groups.map(group=>'<section><h3>'+esc(group.label)+'</h3>'+group.items.map(item=>
          `<div class="office-line" data-capability><div><b>${esc(item.title)}</b><small>${esc(item.code)} · ${esc(item.origin)}</small></div>
           ${field(item.code,item.title,item.override,states,item.readOnly?'disabled':'')}<span>${esc(item.effective)}</span></div>`).join('')+'</section>').join('')+'</div></section>',
      op=>{
        if(op==='history')return modal('Histórico · '+person.name,history.map(row=>'<p>'+esc(row.name)+' · '+esc(row.before)+' → '+esc(row.after)+' · '+esc(new Date(row.date).toLocaleString('pt-BR'))+'</p>').join('')||'Sem alterações registradas.');
        if(op!=='replicate')return;
        const checks=(name,items,value,label)=>items.map(item=>'<label><input type="checkbox" name="'+name+'" value="'+esc(item[value])+'"> '+esc(item[label])+'</label>').join('');
        modal('Replicar permissões','<h3>Destinos</h3>'+checks('destinos',targets,'id','name')+
          field('modo','Modo','overrides',[{value:'overrides',label:'Somente exceções'},{value:'exato',label:'Exato, incluindo herança'}])+
          '<h3>Capacidades</h3>'+checks('codigos',replication,'code','title'),async (_,form)=>{
          const body=new FormData(form);body.set('action','preview');
          const preview=await api(id+'/',body);
          const lines=preview.targets.map(target=>'<h3>'+esc(target.name)+'</h3>'+target.errors.map(e=>'<p>'+esc(e)+'</p>').join('')+
            target.changes.map(change=>'<p>'+esc(change.name)+' · '+esc(change.before)+' → '+esc(change.after)+'</p>').join('')).join('');
          if(form.isConnected)setTimeout(()=>{if(!root.hidden&&root.querySelector('.matrix'))modal('Conferir replicação',preview.errors.map(e=>'<p>'+esc(e)+'</p>').join('')+lines,
            preview.count&&!preview.errors.length?async()=>{body.set('action','apply');body.set('token',preview.token);await api(id+'/',body);openDestination('access/'+id,true);}:null,'Confirmar replicação');},0);
        },'Revisar mudanças');
      },async event=>{
        const input=event.target;if(input.closest('dialog'))return;
        if(input.name==='permission-search'){
          for(const row of root.querySelectorAll('[data-capability]'))row.hidden=!row.textContent.toLocaleLowerCase().includes(input.value.toLocaleLowerCase());
          return;
        }
        if(input.tagName!=='SELECT')return;
        const previous=groups.flatMap(group=>group.items).find(item=>item.code===input.name)?.override;
        input.disabled=true;
        try{await api(id+'/',new URLSearchParams({action:'override',codigo:input.name,estado:input.value}));if(input.isConnected)openDestination('access/'+id,true);}
        catch(err){if(input.isConnected){input.value=previous;input.disabled=false;root.querySelector('output').textContent=err.message;}}
      });
    }).catch(error);
  }
  load();
}
