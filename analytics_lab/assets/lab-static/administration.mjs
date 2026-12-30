export function integratedAdministration({root,esc,btn,heading,field,modal,mount,icons,openDestination},kind,flow){
  const prefix=window.LAB_BOOTSTRAP.urlPrefix+'/analytics-lab/api/';
  const base=prefix+(kind==='help'?'help/':'users/');
  const api=async (path='',body,url=base+path)=>{
    const response=await during(root,body?'Salvando alterações':'Consultando administração',()=>fetch(url,{method:body?'POST':'GET',body,
      headers:{Accept:'application/json',...(body?{'X-CSRFToken':window.LAB_BOOTSTRAP.csrfToken}:{})}}),'contextual');
    if(response.redirected&&response.url.includes('/login/'))throw Error('Sessão expirada. Entre novamente.');
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data)throw Error(data?.error||Object.values(data?.errors||{}).flat().map(err=>err.message).join(' ')||(response.status===403?'Sem autorização para este módulo.':'Não foi possível consultar o servidor.'));
    return data;
  };
  const title=kind==='help'?'Ajuda':kind==='access'?'Central de permissões':'Usuários';
  mount(heading(title,'')+'<p role="status">Consultando servidor…</p>');
  const marker=root.firstElementChild;
  const alive=()=>marker.isConnected&&!root.hidden;
  const error=err=>{if(alive())root.querySelector('[role=status]').textContent=err.message;};
  const link=(label,dest,current=false)=>`<a class="button" href="#${esc(dest)}"${current?' aria-current="page"':''}>${esc(label)}</a>`;
  const searchForm=(label,value,reset)=>`<form class="office-tools admin-search" role="search">
    <label>${label}<input name="q" type="search" value="${esc(value)}"></label>
    <button class="button">Buscar</button>${value?link('Limpar',reset):''}</form>`;
  if(kind==='help'){
    const slug=flow?.slug,query=flow?.q||'',category=flow?.category||'';
    async function edit(mode,key){
      const anchor=root.firstElementChild;
      try{
        const path=mode+'/'+encodeURIComponent(key)+'/';
        const schema=await api(path);
        if(!anchor.isConnected||root.hidden)return;
        const html=schema.fields.map(f=>{
          const selected=new Set((Array.isArray(f.value)?f.value:[f.value]).map(String));
          const options=f.choices.map(c=>'<option value="'+esc(c.value)+'" '+(selected.has(c.value)?'selected':'')+'>'+esc(c.label)+'</option>').join('');
          if(f.type==='HiddenInput')return '<input type="hidden" name="'+esc(f.name)+'" value="'+esc(f.value)+'">';
          if(f.type==='Textarea')return '<label>'+esc(f.label)+'<textarea name="'+esc(f.name)+'" rows="'+(f.name==='conteudo'?10:3)+'" '+(f.required?'required':'')+'>'+esc(f.value)+'</textarea></label>';
          if(f.type==='CheckboxInput')return '<label><input type="checkbox" name="'+esc(f.name)+'" '+(f.value?'checked':'')+'> '+esc(f.label)+'</label>';
          if(f.choices.length)return '<label>'+esc(f.label)+'<select name="'+esc(f.name)+'" '+(f.multiple?'multiple':'')+' '+(f.required?'required':'')+'>'+options+'</select></label>';
          return field(f.name,esc(f.label),f.value,f.type==='URLInput'?'url':'text',f.required?'required':'');
        }).join('');
        modal(mode==='create'?'Novo artigo':'Editar artigo','<div class="office-fields">'+html+'</div><label>Inserir imagem <input type="file" data-help-image accept="image/png,image/jpeg,image/webp"></label>',async(_,form)=>{
          const result=await api(path,new FormData(form));
          openDestination('help/'+result.slug);
        },'Salvar artigo');
        const dialog=root.querySelector('dialog');
        dialog.querySelector('[data-help-image]').onchange=async event=>{
          const file=event.target.files[0];if(!file)return;
          const body=new FormData();body.append('file',file);
          try{
            const result=await api('',body,schema.uploadUrl);
            const content=dialog.querySelector('[name=conteudo]');
            if(content)content.value+='\n'+(dialog.querySelector('[name=formato]').value==='markdown'?'![Imagem]('+result.url+')':'<img src="'+result.url+'" alt="Imagem">');
          }catch(err){dialog.querySelector('output').textContent=err.message;}
          finally{event.target.value='';}
        };
      }catch(err){if(anchor.isConnected)modal('Não foi possível abrir o editor','<p>'+esc(err.message)+'</p>');}
    }
    api(slug?encodeURIComponent(slug)+'/':'?'+new URLSearchParams({q:query,category})).then(data=>{
      if(!alive())return;
      const articles=items=>items.map(item=>`<div class="office-line"><div><b>${esc(item.title)}</b><small>${esc(item.summary)}</small></div>${link('Ler artigo','help/'+encodeURIComponent(item.slug))}</div>`).join('');
      if(slug){
        mount(heading(esc(data.article.title),esc(data.article.summary),'<div class="office-tools">'+link('Voltar à ajuda','help')+
          (data.canEdit?btn('edit','Editar','pencil')+btn('delete','Excluir','trash-2'):'')+'</div>')+
          '<article class="office-paper office-help-content">'+data.html+'</article>'+
          (data.related.length?'<section class="office-paper admin-articles"><h2>Artigos relacionados</h2>'+articles(data.related)+'</section>':''),
        op=>{
          if(op==='edit')return edit('edit',slug);
          if(op==='delete')return modal('Excluir artigo',esc(data.article.title),async()=>{
            await api('edit/'+encodeURIComponent(slug)+'/',new URLSearchParams({action:'delete'}));
            openDestination('help');
          },'Excluir');
        });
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
      const helpRoute=(category,q)=>'help?'+new URLSearchParams({category,q});
      mount(heading(title,'Central de ajuda do ERP',data.canEdit&&category?btn('new','Novo artigo','plus','primary'):'')+
        '<section class="office-paper admin-articles">'+searchForm('Pesquisar artigos',query,helpRoute(category,''))+
        '<nav class="office-tools admin-categories" aria-label="Categorias">'+link('Todas',helpRoute('',query),!category)+
        data.categories.map(row=>link(row.title+' · '+row.count,helpRoute(row.slug,query),row.slug===category)).join('')+'</nav>'+
        (articles(data.items)||'<p role="status">Nenhum artigo encontrado.</p>')+'</section>',op=>{if(op==='new')edit('create',category);});
      root.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        const q=new FormData(event.currentTarget).get('q').trim();
        openDestination(helpRoute(category,q));
      };
    }).catch(error);
    return;
  }
  const id=flow?.id,q=flow?.q||'',page=flow?.page||1;
  const search=page=>kind+'?'+new URLSearchParams({q,page});
  if(!id){
    api('?'+new URLSearchParams({q,page})).then(data=>{
      if(!alive())return;
      mount(heading(title,data.count===1?'1 conta':data.count+' contas')+
        '<section class="office-paper admin-users">'+searchForm('Pesquisar usuários',q,kind)+
        (data.items.map(user=>`<div class="office-line"><div><b>${esc(user.name)}</b><small>${esc(user.group||user.origin)}</small></div>
          <span><b class="${user.active?'ok':'admin-inactive'}">${user.active?'Ativo':'Inativo'}</b>${user.full?' · Full Access':''}</span>
          ${data.manage?link('Permissões','access/'+user.id):''}</div>`).join('')||'<p role="status">Nenhum usuário encontrado.</p>')+
        (data.pages>1?'<footer class="office-tools">'+(data.page>1?link('Anterior',search(data.page-1)):'')+
          'Página '+data.page+' de '+data.pages+(data.page<data.pages?link('Próxima',search(data.page+1)):'')+'</footer>':'')+'</section>');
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
        '<section class="office-paper admin-access"><div class="office-tools"><label>Buscar capacidade <input type="search" name="permission-search"></label>'+btn('history','Histórico','history')+
        (!person.full&&targets.length&&replication.length?btn('replicate','Replicar','copy','primary'):'')+
        '<output role="alert"></output></div><p role="status" class="admin-matches">'+(groups.some(group=>group.items.length)?'':'Nenhuma capacidade disponível.')+'</p>'+
        '<div class="matrix">'+groups.map(group=>'<section><h3>'+esc(group.label)+'</h3>'+group.items.map(item=>
          `<div class="office-line" data-capability><div><b>${esc(item.title)}</b><small>${esc(item.code)} · ${esc(item.origin)}</small></div>
           ${field(esc(item.code),'Regra',item.override,states,`aria-label="Regra: ${esc(item.title)}" ${item.readOnly?'disabled':''}`)}<span><small>Acesso efetivo</small>${esc(item.effective)}</span></div>`).join('')+'</section>').join('')+'</div></section>',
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
          const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase().trim();
          const term=normalize(input.value);
          let count=0;
          for(const section of root.querySelectorAll('.matrix > section')){
            const before=count;
            const group=section.querySelector('h3').textContent;
            for(const row of section.querySelectorAll('[data-capability]')){
              const text=[group,row.firstElementChild.textContent,row.querySelector('select').selectedOptions[0]?.textContent,row.lastElementChild.textContent];
              row.hidden=!normalize(text.join(' ')).includes(term);
              if(!row.hidden)count++;
            }
            section.hidden=count===before;
          }
          root.querySelector('.admin-matches').textContent=!count?'Nenhuma capacidade encontrada.':term?count+(count===1?' capacidade':' capacidades'):'';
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
import {during} from './liquid-pulse.mjs';
