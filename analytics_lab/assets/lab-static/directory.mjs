import {permissions,labUsers,labNavigation} from './access-lab.mjs';
import {formStudio} from './form-studio.mjs';
import {maintenance} from './maintenance-lab.mjs?v=3';
import {integratedAdministration} from './administration.mjs?v=3';

export function directory({root,local,esc,icon,icons,records,openDestination}){
  let page,db,query='',filter='',limit=30;
  const read=(key,fallback)=>local.get('office.'+key,fallback);
  const save=(key,value)=>local.set('office.'+key,value);
  const btn=(action,label,glyph='',style='')=>`<button type="button" class="${style}" data-do="${esc(action)}">${glyph?icon(glyph):''}${label}</button>`;
  const integrated=window.LAB_BOOTSTRAP?.integrated===true;
  const heading=(title,sub,actions='')=>`<header class="office-head"><div><small>${integrated?'ADMINISTRAÇÃO · RV-v2':'ADMINISTRAÇÃO · SIMULAÇÃO'}</small><h1>${title}</h1><p>${sub}</p></div>${actions}</header>`;
  const options=(values,v)=>values.map(item=>{
    const {value,label}=typeof item==='object'?item:{value:item,label:item};
    return `<option value="${esc(value)}" ${String(value)===String(v??'')?'selected':''}>${esc(label)}</option>`;
  }).join('');
  const field=(name,label,value='',type='text',attrs='')=>`<label>${label}${Array.isArray(type)?`<select name="${name}" ${attrs}>${options(type,value)}</select>`:`<input name="${name}" type="${type}" value="${esc(value??'')}" ${attrs}>`}</label>`;
  const modal=(title,html,submit,accept='Salvar localmente')=>{
    const dialog=root.querySelector('dialog');
    dialog.innerHTML=`<form><header><h2>${esc(title)}</h2><button type="button" data-do="close" aria-label="Fechar">${icon('x')}</button></header><section>${html}</section><footer><output role="alert"></output>${btn('close',submit?'Cancelar':'Fechar')}${submit?`<button class="primary">${accept}</button>`:''}</footer></form>`;
    dialog.querySelector('form').onsubmit=async e=>{
      e.preventDefault();
      if(!submit)return;
      const form=e.currentTarget,button=form.querySelector('[type=submit], .primary');
      if(button.disabled)return;
      button.disabled=true;
      try{
        const error=await submit(Object.fromEntries(new FormData(form)),form);
        if(form.isConnected){if(error)form.querySelector('output').textContent=error;else dialog.close();}
      }catch(error){if(form.isConnected)form.querySelector('output').textContent=error.message;}
      finally{button.disabled=false;}
    };
    icons();dialog.showModal();
  };
  const mount=(html,action,input)=>{
    root.innerHTML=html+'<dialog></dialog>';
    root.onclick=e=>{
      const button=e.target.closest('[data-do]');
      if(!button)return;
      const [op,...args]=button.dataset.do.split(':');
      if(op==='close')root.querySelector('dialog').close();
      else action(op,...args);
    };
    root.oninput=input||null;icons();
  };
  function show(key,flow){
    page=key;query='';filter='';limit=30;
    const shared={root,read,save,esc,icon,icons,btn,heading,field,modal,mount,records,openDestination};
    if(integrated&&['help','users','access'].includes(key))return integratedAdministration(shared,key,flow);
    if(key==='corporate-requests'){
      const modalities=[['','Todas as modalidades'],['alimentacao','Alimentação'],['hotel','Hospedagem'],['estacionamento','Estacionamento'],['uber','Uber'],['quilometragem','Quilometragem'],['clientes_parceiros','Clientes e Parceiros']];
      const statuses=[['','Todos os status'],['rascunho','Rascunho'],['conferencia_pendente','Conferência pendente'],['ajuste_pendente','Ajuste pendente'],['aprovado','Aprovado'],['rejeitado','Rejeitado']];
      let filters={q:'',modalidade:'',inicio:'',fim:'',colaborador:'',status:''};
      let results=[];
      const money=value=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
      const labelStatus=value=>statuses.find(([key])=>key===value)?.[1]||value;
      const draw=()=>{
        const output=root.querySelector('.corporate-results');
        if(!results.length){output.innerHTML='<div class="office-empty">Nenhuma solicitação corporativa encontrada neste recorte.</div>';return}
        output.innerHTML=`<div class="office-caption">${results.length} solicitações visíveis · dados filtrados pelo servidor</div><div class="corporate-table-wrap"><table class="corporate-table"><thead><tr><th>Identificador</th><th>Modalidade</th><th>Colaborador</th><th>Atualização</th><th>Status</th><th class="numeric">Itens</th><th class="numeric">Solicitado</th><th></th></tr></thead><tbody>${results.map(item=>`<tr><td><strong>${esc(item.identifier)}</strong></td><td>${esc(item.modalityLabel)}</td><td>${esc(item.beneficiary||item.creator||'Não designado')}</td><td>${new Date(item.updatedAt).toLocaleDateString('pt-BR')}</td><td>${esc(labelStatus(item.status))}</td><td class="numeric">${item.itemCount}</td><td class="numeric">${money(item.requestedTotal)}</td><td><button type="button" class="button" data-do="detail:${item.id}">Consultar</button></td></tr>`).join('')}</tbody></table></div>`;
      };
      const load=async()=>{
        const output=root.querySelector('.corporate-results');output.innerHTML='<p role="status">Consultando solicitações...</p>';
        try{
          const params=new URLSearchParams(Object.entries(filters).filter(([,value])=>value));
          const response=await fetch((window.LAB_BOOTSTRAP?.urlPrefix||'')+'/relatorios/corporativas/api/?'+params,{credentials:'same-origin',headers:{Accept:'application/json'}});
          const data=await response.json();
          if(!response.ok||!data.ok)throw new Error(data.error||'Não foi possível consultar as solicitações.');
          results=data.items||[];draw();
        }catch(error){output.innerHTML=`<p role="alert">${esc(error.message||'Falha ao consultar. Entre novamente no ERP e tente de novo.')}</p>`}
      };
      mount(heading('Solicitações corporativas','Despesas avulsas e relatórios de Clientes e Parceiros',btn('back','Voltar aos relatórios','arrow-left'))+
        '<section class="office-paper corporate-query"><form class="corporate-filters" aria-label="Filtros das solicitações">'+
        '<label>Identificador ou colaborador<input name="q" type="search" placeholder="DA-0001 ou nome"></label>'+
        '<label>Modalidade<select name="modalidade">'+modalities.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')+'</select></label>'+
        '<label>Colaborador<input name="colaborador" type="search" placeholder="Nome ou usuário"></label>'+
        '<label>Status<select name="status">'+statuses.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')+'</select></label>'+
        '<label>Período inicial<input name="inicio" type="date"></label><label>Período final<input name="fim" type="date"></label>'+
        '<div class="corporate-filter-actions"><button class="primary" type="submit">Aplicar filtros</button><button type="reset" class="button">Limpar</button></div></form><div class="corporate-results" aria-live="polite"></div></section>',
        async(op,id)=>{
          if(op==='back')return openDestination('reports');
          if(op==='detail'){
            const item=results.find(row=>row.id===Number(id));if(!item)return;
            const lines=Array.isArray(item.data?.lines)?item.data.lines:Object.values(item.data?.categories||{}).flat();
            const history=(item.history||[]).map(event=>`<li><b>${esc(event.event.replaceAll('_',' '))}</b><small>${new Date(event.at).toLocaleString('pt-BR')} · ${esc(event.actor)}</small></li>`).join('');
            modal(item.identifier,`<dl><dt>Modalidade</dt><dd>${esc(item.modalityLabel)}</dd><dt>Status</dt><dd>${esc(labelStatus(item.status))}</dd><dt>Criador</dt><dd>${esc(item.creator)}</dd><dt>Beneficiário</dt><dd>${esc(item.beneficiary||'Não designado')}</dd><dt>Itens registrados</dt><dd>${item.itemCount}</dd><dt>Valor solicitado</dt><dd>${money(item.requestedTotal)}</dd></dl><h3>Histórico</h3><ul>${history||'<li>Sem eventos registrados.</li>'}</ul><h3>Itens</h3><ul>${lines.map(line=>`<li>${esc(line.category||item.modalityLabel)} · ${esc(line.why||line.place||'Lançamento')} · ${esc(line.amount||'Valor em preenchimento')}</li>`).join('')}</ul>`,null,'Fechar');
            return;
          }
        });
      const form=root.querySelector('.corporate-filters');
      root.onsubmit=event=>{
        if(event.target!==form)return;event.preventDefault();filters=Object.fromEntries(new FormData(form));
        if(filters.inicio&&filters.fim&&filters.fim<filters.inicio){root.querySelector('.corporate-results').innerHTML='<p role="alert">O período final deve ser igual ou posterior ao inicial.</p>';return}
        load();
      };
      form.addEventListener('reset',()=>{queueMicrotask(()=>{filters={q:'',modalidade:'',inicio:'',fim:'',colaborador:'',status:''};load()})});
      load();return;
    }
    if(key==='users'){
      const users=labUsers(read),canManage=labNavigation(read).access;
      const draw=()=>{
        root.querySelector('.office-results').innerHTML=users.map((user,i)=>{
          if(![user.name,user.group].join(' ').toLowerCase().includes(query))return '';
          return `<div class="office-line"><div><b>${esc(user.name)}</b><small>${esc(user.group)}</small></div>
            <span>${user.active?'Ativo':'Inativo'}</span>${canManage?btn('access:'+i,'Permissões','shield-check'):''}</div>`;
        }).join('')||'<p>Nenhum usuário encontrado.</p>';
        icons();
      };
      mount(heading('Usuários','Diretório de contas simuladas')+
        '<section class="office-paper"><div class="office-tools"><input type="search" aria-label="Buscar usuário ou grupo" placeholder="Buscar usuário ou grupo"></div><div class="office-results"></div></section>',
        (op,id)=>{if(op==='access'&&canManage)openDestination('access/'+id)},
        e=>{query=e.target.value.trim().toLowerCase();draw()});
      draw();return;
    }
    if(key==='access')return permissions({...shared,flow});
    if(key==='studio')return formStudio({...shared,flow});
    if(key==='maintenance')return maintenance(shared);
    if(key==='advances'&&integrated){
      const base=window.LAB_BOOTSTRAP.directoryApi+'advances/';
      let rows=[],choices={},current=1,technician='',version=0;
      const currency=value=>Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
      const api=async(path='',body)=>{
        const response=await fetch(base+path,{method:body?'POST':'GET',headers:{Accept:'application/json',...(body?{'X-CSRFToken':window.LAB_BOOTSTRAP.csrfToken}:{})},body});
        if(response.redirected&&response.url.includes('/login/'))throw Error('Sessão expirada. Entre novamente.');
        const data=await response.json().catch(()=>null);
        if(!response.ok||!data)throw new Error(data?.error||Object.values(data?.errors||{}).flat().map(err=>err.message).join(' ')||'Não foi possível consultar ou salvar o adiantamento.');
        return data;
      };
      const load=async()=>{
        const box=root.querySelector('.office-results'),token=++version;
        if(!box||page!==key||root.hidden)return;
        box.setAttribute('aria-live','polite');box.textContent='Consultando adiantamentos…';
        try{
          const data=await api('?'+new URLSearchParams({tecnico:technician,page:current}));
          if(token!==version||page!==key||root.hidden||!box.isConnected)return;
          rows=data.items;choices=data.choices;current=data.page;
          root.querySelector('[data-do=new]').hidden=false;
          root.querySelector('[name=technician-filter]').innerHTML=options([{value:'',label:'Todos os técnicos'},...choices.tecnico.filter(item=>item.value)],technician);
          box.innerHTML=`<div class="advance-total">${icon("wallet")} Total no recorte <b>${currency(data.total)}</b></div>
            ${rows.map(item=>`<div class="office-line"><div><b>${esc(item.technician)}</b><small>${esc(item.description||"")}</small></div>
              <span><time>${esc(item.date.split('-').reverse().join('/'))}</time><small>${esc(item.type)}</small></span><b>${currency(item.amount)}</b>
              ${btn('edit:'+item.id,'Editar','pencil')}${btn('remove:'+item.id,'Excluir','trash-2')}</div>`).join('')||'<p>Nenhum adiantamento encontrado.</p>'}
            <footer class="office-tools">${data.page>1?btn('previous','Anterior','chevron-left'):''}<span>${data.page} / ${data.pages}</span>${data.page<data.pages?btn('next','Próxima','chevron-right'):''}</footer>`;
          icons();
        }catch(error){if(token===version&&box.isConnected)box.textContent=error.message;}
      };
      mount(heading('Adiantamentos','Registro de valores por técnico e relatório',btn('new','Novo adiantamento','plus','primary'))+
        '<section class="office-paper"><div class="office-tools"><label>Técnico <select name="technician-filter"><option value="">Todos os técnicos</option></select></label></div><div class="office-results"></div></section>',
      (op,id)=>{
        if(op==='next'||op==='previous'){current+=op==='next'?1:-1;return load();}
        const item=rows.find(r=>r.id===Number(id)),data=item?.data||{};
        if(op==='remove'&&item)return modal('Excluir adiantamento',esc(item.technician)+' · '+currency(item.amount),async()=>{await api(id+'/',new URLSearchParams({action:'delete'}));return load();},'Excluir');
        if((op==='edit'&&item)||op==='new')return modal(item?'Editar adiantamento':'Novo adiantamento',
          '<div class="office-fields">'+field('tecnico','Técnico',data.tecnico,choices.tecnico,'required')+
          field('relatorio','Relatório',data.relatorio,choices.relatorio)+field('tipo','Tipo',data.tipo,choices.tipo,'required')+
          field('data','Data',data.data,'date','required')+field('valor','Valor',data.valor,'number','required step=".01"')+
          field('descricao','Descrição',data.descricao,'text','required')+'</div>',async (_,form)=>{await api(item?id+'/':'',new FormData(form));return load();},'Salvar');
      },e=>{if(e.target.name==='technician-filter'){technician=e.target.value;current=1;load();}});
      root.querySelector('[data-do=new]').hidden=true;
      load();return;
    }
    const tech=page==='technicians',title=tech?'Técnicos':'Clientes';
    const reports=integrated?[]:records(),names=[...new Set(reports.flatMap(r=>tech?r.team:[...r.clients,r.company]))].sort((a,b)=>a.localeCompare(b,'pt'));
    const companies=new Set(reports.map(r=>r.company));
    const sectors=['','Atendimento','Operações','Financeiro','Projetos'];
    db=integrated?[]:read(page,names.map((nome,i)=>{
      const group=!tech&&companies.has(nome);
      return {id:i+1,nome,ativo:i%17!==5,email:(tech?'tecnico':'cliente')+(i+1)+'@example.invalid',
        telefone:'',origem:tech?['Local','AD','Local','Conta'][i%4]:group?'Grupo':i%4?'API':'Local',
        ...(tech?{login:i%2?'tecnico'+(i+1):'',setor:sectors[1+i%4],funcao_setor:['Analista','Coordenador','Especialista'][i%3]}:
        {cidade:['Curitiba','Cascavel','Londrina'][i%3],uf:'PR',razao_social:nome+' Ltda',valor_km:group||i%5===0?'':(1.55+i%6*.15).toFixed(2)})};
    }));
    const groups=tech?['Local','AD','Conta']:['Externo','Grupo','Sem tarifa'];
    const fields=tech?[
      ['Identificação',['nome','Nome completo',150],['email','E-mail',254],['telefone','Telefone',20]],
      ['Atuação',['setor','Setor',sectors],['funcao_setor','Função / cargo',100]]
    ]:[
      ['Identificação',['nome','Nome',200],['razao_social','Razão social',200],['nome_fantasia','Nome fantasia',200],['cnpj_cpf','CNPJ / CPF',20]],
      ['Contrato',['valor_km','Valor contratual · R$ / km','number'],['valor_km_observacao','Observação da tarifa']],
      ['Contato',['contato','Contato',100],['telefone','Telefone',20],['email','E-mail',254]],
      ['Endereço',['cep','CEP',12],['cidade','Município',100],['uf','UF',['',...'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')]],['logradouro','Logradouro',200],['numero','Número',30],['bairro','Bairro',100],['complemento','Complemento',150]]
    ];
    const rate=r=>r.valor_km===''?'Não definida':Number(r.valor_km).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    const locked=r=>tech&&(integrated?!r.edit:r.origem!=='Local');
    const linked=r=>reports.filter(x=>tech?x.team.includes(r.original||r.nome):x.clients.includes(r.original||r.nome)||x.company===(r.original||r.nome));
    let visible=[],meta=null,resultPage=1,request=0,timer;
    const remote=async (suffix='',body,url=window.LAB_BOOTSTRAP?.directoryApi+key+'/'+suffix)=>{
      const response=await fetch(url,{method:body?'POST':'GET',headers:{Accept:'application/json',...(body?{'X-CSRFToken':window.LAB_BOOTSTRAP.csrfToken,...(typeof body==='string'?{'Content-Type':'application/json'}:{})}:{})},body});
      if(response.redirected&&response.url.includes('/login/'))throw Error('Sessão expirada. Entre novamente.');
      const payload=await response.json().catch(()=>null);
      if(!response.ok||!payload)throw new Error(payload?.error||Object.values(payload?.errors||{}).flat().map(error=>error.message).join(' ')||(response.status===403?'Sem permissão para esta operação.':'Não foi possível consultar ou salvar o cadastro.'));
      return payload;
    };
    async function load(append=false){
      const box=root.querySelector('.office-results'),version=++request;
      if(!box||root.hidden||page!==key)return;
      if(!append)box.textContent='Consultando cadastro…';
      try{
        const params=new URLSearchParams({busca:query,page:resultPage,status:filter});
        if(filter==='Sem tarifa')params.set('valor_km','pendente');
        const payload=await remote('?'+params);
        if(version!==request||!box.isConnected||root.hidden||page!==key)return;
        meta=payload;db=append?[...db,...meta.items]:meta.items;
        root.querySelector('[data-do=new]').hidden=!meta.create;
        const rateButton=root.querySelector('[data-do=rates]');if(rateButton)rateButton.hidden=!meta.rate;
        const unifyButton=root.querySelector('[data-do=unify]');if(unifyButton)unifyButton.hidden=!meta.reconciliationUrl;
        draw();
      }catch(error){if(version===request&&box.isConnected)box.textContent=error.message;}
    }
    function draw(){
      const list=integrated?db:db.filter(r=>Object.values(r).join(' ').toLowerCase().includes(query.toLowerCase())&&
        (!filter||(filter==='Ativos'?r.ativo:filter==='Inativos'?!r.ativo:filter==='Externo'?r.origem!=='Grupo':filter==='Sem tarifa'?r.ativo&&r.origem!=='Grupo'&&!(Number(r.valor_km)>0):filter===r.origem)));
      visible=integrated?list:list.slice(0,limit);
      root.querySelector('.office-results').innerHTML=`<div class="office-caption">${list.length} de ${integrated?meta.count:db.length} registros</div>
      ${visible.map(r=>`<button class="office-record" data-do="view:${r.id}">
        <span class="office-avatar">${esc(r.nome.slice(0,2).toUpperCase())}</span>
        <span><b>${esc(r.nome)}</b><small>${esc(r.email||r.cnpj_cpf||'Sem contato')}</small></span>
        <span>${esc(tech?r.setor||'Sem setor':[r.cidade,r.uf].filter(Boolean).join(' · '))}<small>${esc(tech?r.funcao_setor:r.origem==='Grupo'?'Empresa do grupo':'Cliente externo')}</small></span>
        <span><b>${tech?r.origem:rate(r)}</b><small>${tech?'Vínculo':'Por km · '+r.origem}</small></span>
        <span class="${r.ativo?'ok':''}">${r.ativo?'Ativo':'Inativo'}</span>${icon('chevron-right')}</button>`).join('')||'<p>Nenhum registro encontrado.</p>'}
        ${(integrated?meta.page<meta.pages:limit<list.length)?btn('more','Mostrar mais','plus'):''}`;icons();
    }
    function persist(){save(page,db);draw()}
    function unifyModal(...args){
      modal(...args);
      const form=root.querySelector('dialog form');
      form.classList.add('directory-unify');
      const title=form.querySelector('h2');
      title.tabIndex=-1;
      const dialog=form.closest('dialog');
      dialog.setAttribute('aria-label',title.textContent);
      dialog.addEventListener('close',event=>event.target.removeAttribute('aria-label'),{once:true});
      (form.elements.namedItem('pair')||title).focus();
      return form;
    }
    async function startUnification(){
      const base=meta?.reconciliationUrl;if(!base)return;
      const data=await remote('',null,base),items=data.items||[];
      if(!items.length)return unifyModal('Unificação assistida','Nenhuma correspondência candidata foi encontrada.');
      const pairKey=item=>`${item.api.id}:${item.local.id}`;
      const choices=items.map(item=>({value:pairKey(item),label:`${item.api.nome} [${item.api.id}] ↔ ${item.local.nome} [${item.local.id}] · ${item.classificacao}`}));
      const picker=unifyModal('Unificação assistida',`<p>Correspondências são sugestões. Nenhum cadastro é unido automaticamente.</p>
        <label>Correspondência candidata<select name="pair">${options(choices,choices[0]?.value)}</select></label>`,async (values,pickerForm)=>{
        const item=items.find(candidate=>pairKey(candidate)===values.pair);if(!item)return 'Selecione uma correspondência válida.';
        const apiRefs=Object.values(item.api.referencias||{}).reduce((sum,value)=>sum+value,0);
        const localRefs=Object.values(item.local.referencias||{}).reduce((sum,value)=>sum+value,0);
        const preferred=item.preferir_id|| (apiRefs>localRefs?item.api.id:item.local.id);
        const canonicalChoices=[{value:item.api.id,label:`${item.api.nome} · ID ${item.api.id} · ${apiRefs} referências`},{value:item.local.id,label:`${item.local.nome} · ID ${item.local.id} · ${localRefs} referências`}];
        const getPreview=canonicalId=>{
          const sourceId=Number(canonicalId)===item.api.id?item.local.id:item.api.id;
          return remote('',null,base+'?'+new URLSearchParams({origem:sourceId,canonico:canonicalId}));
        };
        let canonicalId=preferred;
        const preview=await getPreview(canonicalId);
        if(!pickerForm.isConnected||!pickerForm.closest('dialog').open)return;
        if(pickerForm.elements.pair.value!==values.pair){
          pickerForm.elements.pair.focus();
          return 'A correspondência mudou. Compare o par selecionado.';
        }
        const refs=value=>Object.entries(value||{}).map(([name,count])=>`<li>${esc(name)}: ${esc(count)}</li>`).join('')||'<li>Sem referências relacionais</li>';
        const renderImpact=(preview,id)=>{
          const conflictHtml=(preview.conflitos||[]).map(message=>`<li>${esc(message)}</li>`).join('')||
            (preview.can_apply?'<li>Sem bloqueios detectados.</li>':'<li>A prévia contém bloqueios.</li>');
          const apiCanonical=Number(id)===item.api.id;
          const identity=(record,label,canonical)=>`<div>
            <strong>${canonical?'Canônico':'Origem'} · ${label}</strong>
            <b>${esc(record.nome)} · ID ${esc(record.id)}</b>
            <small>CNPJ/CPF: ${esc(record.documento||'Não informado')}</small>
            <small>KM: ${esc(record.valor_km??'Não definido')}</small>
            <h3>Referências</h3><ul>${refs(canonical?preview.referencias_canonico:preview.referencias_origem)}</ul>
          </div>`;
          return `<div class="office-fields">${identity(item.api,'API',apiCanonical)}${identity(item.local,'Local',!apiCanonical)}</div>
            <div class="${preview.can_apply?'':'directory-blocked'}"><h3>Bloqueios</h3><ul>${conflictHtml}</ul></div>`;
        };
        const evidenceLabels={documento_igual:'CNPJ/CPF normalizado idêntico',documento_divergente:'CNPJ/CPF divergente',nome_normalizado_exato:'Nome normalizado idêntico',similaridade_nome:'Similaridade dos nomes',cidade_uf_iguais:'Município/UF coincidentes',logradouro_igual:'Logradouro coincidente',telefone_igual:'Telefone coincidente',tarifas_km_divergentes:'Tarifas contratuais de KM divergentes'};
        const evidenceHtml=Object.entries(item.evidencias||{}).map(([key,value])=>`<li>${esc(evidenceLabels[key]||key)}: <b>${typeof value==='boolean'?(value?'Sim':'Não'):esc(value)}</b></li>`).join('')||'<li>Sem evidências comparativas.</li>';
        const review=unifyModal('Conferir unificação',`<p>Revise as identidades, a tarifa e todos os vínculos antes de confirmar.</p>
            <label>Manter este ID como canônico<select name="canonico" aria-describedby="directory-preferred">${options(canonicalChoices,canonicalId)}</select></label>
            <small id="directory-preferred">Preferência sugerida pelo histórico: ID ${preferred}.</small>
            <div data-impact>${renderImpact(preview,canonicalId)}</div>
            <h3>Evidências da correspondência · ${esc(item.classificacao)}</h3><ul>${evidenceHtml}</ul>
            <label>Justificativa<textarea name="justificativa" rows="3" minlength="10" required placeholder="Registre a evidência e a decisão de cadastro"></textarea></label>
            <label>Digite UNIFICAR para confirmar<input name="confirmacao" autocomplete="off" required></label>`,async values=>{
            const selected=Number(values.canonico);if(![item.api.id,item.local.id].includes(selected))return 'Selecione um dos dois cadastros comparados.';
            const selectedSource=selected===item.api.id?item.local.id:item.api.id;
            const latest=await getPreview(selected);
            if(!review.isConnected||!review.closest('dialog').open||Number(review.elements.canonico.value)!==selected)return 'Revise o cadastro selecionado.';
            review.querySelector('[data-impact]').innerHTML=renderImpact(latest,selected);
            if(!latest.can_apply)return (latest.conflitos||[]).join(' ')||'A prévia contém bloqueios.';
            if(values.confirmacao!=='UNIFICAR'){
              review.elements.confirmacao.focus();
              return 'Digite UNIFICAR para confirmar.';
            }
            await remote('',new URLSearchParams({origem:selectedSource,canonico:selected,justificativa:values.justificativa,confirmacao:values.confirmacao}),base);
            resultPage=1;await load();return;
          },'Unificar cadastros');
        const select=review.elements.canonico;
        const submit=review.querySelector('.primary');
        const output=review.querySelector('output');
        const impact=review.querySelector('[data-impact]');
        select.onchange=async ()=>{
          if(submit.disabled){select.value=canonicalId;return;}
          submit.disabled=true;
          impact.setAttribute('aria-busy','true');
          output.textContent='Atualizando vínculos…';
          const next=select.value;
          try{
            const updated=await getPreview(next);
            impact.innerHTML=renderImpact(updated,next);
            canonicalId=next;
            review.elements.confirmacao.value='';
            output.textContent='';
          }catch(error){
            output.textContent=error.message;
          }finally{
            select.value=canonicalId;
            impact.removeAttribute('aria-busy');
            submit.disabled=false;
          }
        };
      },'Comparar cadastros');
      const pair=picker.elements.pair;
      const summary=document.createElement('p');
      summary.setAttribute('role','status');
      pair.closest('label').after(summary);
      pair.onchange=()=>{
        const item=items[pair.selectedIndex];
        const preview=(record,label)=>`<div><strong>${label} · ID ${esc(record.id)}</strong><b>${esc(record.nome)}</b><small>${esc(record.documento||'Documento não informado')}</small></div>`;
        summary.innerHTML=preview(item.api,'API')+preview(item.local,'ERP');
        summary.classList.add('pair-preview');
      };
      pair.onchange();
    }
    function action(op,id){
      if(op==='more'){if(integrated){resultPage++;load(true);}else{limit+=30;draw();}return}
      if(op==='unify'){startUnification().catch(error=>modal('Unificação assistida',esc(error.message)));return}
      if(op==='rates'){
        const candidates=visible.filter(r=>r.ativo&&r.origem!=='Grupo');
        if(!candidates.length)return modal('Tarifas contratuais','Nenhum cliente externo ativo na seleção.');
        return modal('Tarifas contratuais',`<p>Clientes externos ativos exibidos</p>
          ${candidates.map(r=>`<h3>${esc(r.nome)}</h3><div class="office-fields">
            ${field('km'+r.id,'R$ / km',r.valor_km,'number','min=".0001" step=".0001"')}
            ${field('note'+r.id,'Observação',r.valor_km_observacao)}</div>`).join('')}`,async v=>{
          const changed=candidates.filter(r=>v['km'+r.id]!==r.valor_km||v['note'+r.id]!== (r.valor_km_observacao||''));
          const invalid=changed.find(r=>!(Number(v['km'+r.id])>0));
          if(invalid)return invalid.nome+': informe uma tarifa positiva.';
          if(integrated){await remote('',JSON.stringify({clientes:changed.map(r=>({cliente_id:r.id,valor_km:v['km'+r.id],observacao:v['note'+r.id]}))}),meta.rateUrl);resultPage=1;await load();return;}
          changed.forEach(r=>Object.assign(r,{valor_km:v['km'+r.id],valor_km_observacao:v['note'+r.id].trim(),changed:new Date().toLocaleString('pt-BR')}));
          persist();
        },'Salvar tarifas');
      }
      if(integrated&&!meta)return;
      const r=db.find(x=>x.id===Number(id))||{ativo:true,origem:'Local',edit:true};
      if(integrated&&op==='remove'&&r.delete&&r.origem!=='Grupo')return modal('Excluir cliente',esc(r.nome),async()=>{await remote(r.id+'/',new URLSearchParams({action:'delete'}));resultPage=1;await load();},'Excluir');
      if(!integrated&&op==='remove'&&!tech&&r.id&&!linked(r).length&&r.origem!=='Grupo')return modal('Excluir cliente',esc(r.nome),()=>{db=db.filter(x=>x!==r);persist()},'Excluir');
      const view=op==='view'||locked(r);
      const content=fields.map(([group,...items])=>[group,...items.filter(([name])=>view||!integrated||meta.fields.includes(name))]).filter(group=>group.length>1).map(([group,...items])=>`<h3>${group}</h3><div class="office-fields">${items.map(([k,label,spec])=>{
        if(integrated&&k==='setor'&&!view)spec=[{value:'',label:'Sem setor'},...meta.sectors];
        const type=k==='email'?'email':typeof spec==='number'||!spec?'text':spec;
        const required=k==='nome'||(tech&&k==='email');
        return view?`<div><small>${label}</small><b>${k==='valor_km'?rate(r):esc(r[k]||'Não informado')}</b></div>`:
          field(k,label,integrated&&k==='setor'?r.setor_id:r[k],type,(required?'required ':'')+(typeof spec==='number'?'maxlength='+spec:type==='number'?'step=".0001" min="0"':''));
      }).join('')}</div>`).join('');
      const count=r.id?linked(r).length:0;
      modal(view?r.nome:(r.id?'Editar ':'Cadastrar ')+(tech?'técnico':'cliente'),`<p>${r.origem==='Grupo'?'Empresa do grupo · vínculo canônico':r.origem}${integrated?'':' · '+count+' relatórios vinculados'}</p>
        ${locked(r)?`<p>Edição indisponível para este cadastro.</p>`:''}
        ${view?`<div class="office-tools">${(integrated?r.edit:!locked(r))?btn('edit:'+id,'Editar','pencil'):''}${(integrated?r.delete:!tech&&!count)&&r.origem!=='Grupo'?btn('remove:'+id,'Excluir','trash-2'):''} ${r.ativo?'Ativo':'Inativo'}</div>`:`<label><input name="ativo" type="checkbox" ${r.ativo?'checked':''}> Ativo</label>`}
        ${content}${r.changed?`<p>Tarifa atualizada em ${esc(r.changed)} · Administrador local</p>`:''}`,view?null:async (values,form)=>{
          if(integrated){await remote(r.id?r.id+'/':'',new FormData(form));resultPage=1;await load();return;}
          values.nome=values.nome.trim();values.email=values.email.trim().toLowerCase();values.ativo=!!values.ativo;
          if(!values.nome)return 'Informe o nome.';
          if(db.some(x=>x!==r&&(tech?x.email===values.email:values.cnpj_cpf&&x.cnpj_cpf===values.cnpj_cpf)))return tech?'E-mail já vinculado.':'Documento já cadastrado.';
          if(!tech&&values.valor_km!==(r.valor_km||''))values.changed=new Date().toLocaleString('pt-BR');
          if(!r.id){r.id=Date.now();db.unshift(r)}
          else r.original??=r.nome;
          Object.assign(r,values);persist();
        },integrated?'Salvar':'Salvar localmente');
    }
    mount(heading(title,tech?'Equipe, setores e vínculos de acesso':'Carteira, empresas do grupo e tarifas contratuais',btn('new',tech?'Novo técnico':'Novo cliente','plus','primary'))+
      `<div class="office-paper"><div class="office-tools"><input type="search" placeholder="Pesquisar no cadastro" aria-label="Pesquisar"><select aria-label="Filtro"><option value="">Todos</option>${options([...groups,'Ativos','Inativos'])}</select>${tech?'':btn('rates','Tarifas por km','route')}${tech?'':btn('unify','Unificar cadastros','git-compare')}</div><div class="office-results"></div></div>`,
      action,e=>{if(e.target.closest('dialog'))return;if(e.target.type==='search')query=e.target.value;else filter=e.target.value;limit=30;if(integrated){resultPage=1;clearTimeout(timer);timer=setTimeout(()=>load(),200);}else draw()});
    if(integrated){root.querySelector('[data-do=new]').hidden=true;const rate=root.querySelector('[data-do=rates]');if(rate)rate.hidden=true;const unify=root.querySelector('[data-do=unify]');if(unify)unify.hidden=true;load();}
    else draw();
  }
  return show;
}
