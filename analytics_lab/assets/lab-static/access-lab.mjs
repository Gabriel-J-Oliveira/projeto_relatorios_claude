// Snapshot do catálogo da Central, sem importar o motor de autorização do ERP.
const catalog=[
{"code":"erp.acessar","title":"Acessar ERP","read":true,"context":false,"protected":false},
{"code":"erp.somente_leitura_global","title":"Perfil global somente leitura","read":true,"context":false,"protected":false},
{"code":"dashboard.global","title":"Ver dashboard global","read":true,"context":false,"protected":false},
{"code":"relatorios.criar","title":"Criar relatório","read":false,"context":false,"protected":false},
{"code":"relatorios.visualizar","title":"Visualizar relatório","read":true,"context":true,"protected":false},
{"code":"relatorios.visualizar_alheios","title":"Visualização Universal","read":true,"context":false,"protected":false},
{"code":"relatorios.editar","title":"Editar relatório","read":false,"context":true,"protected":false},
{"code":"relatorios.editar_alheios","title":"Editar relatórios de outros usuários","read":false,"context":false,"protected":false,"requires":"relatorios.visualizar_alheios"},
{"code":"relatorios.enviar","title":"Enviar relatório","read":false,"context":true,"protected":false},
{"code":"relatorios.duplicar","title":"Duplicar relatório","read":false,"context":true,"protected":false},
{"code":"relatorios.excluir_rascunho","title":"Excluir rascunho","read":false,"context":true,"protected":false},
{"code":"relatorios.pdf_cliente","title":"Gerar PDF do cliente","read":true,"context":true,"protected":false},
{"code":"financeiro.acessar","title":"Acessar financeiro","read":true,"context":false,"protected":false},
{"code":"relatorios.aprovar","title":"Aprovar relatório","read":false,"context":true,"protected":false,"requires":"financeiro.acessar"},
{"code":"relatorios.rejeitar","title":"Rejeitar relatório","read":false,"context":true,"protected":false,"requires":"financeiro.acessar"},
{"code":"relatorios.devolver_ajuste","title":"Devolver para ajuste","read":false,"context":true,"protected":false,"requires":"financeiro.acessar"},
{"code":"relatorios.mudar_status_financeiro","title":"Alterar status financeiro","read":false,"context":true,"protected":false,"requires":"financeiro.acessar"},
{"code":"relatorios.alterar_status_administrativo","title":"Status administrativo (desativado)","read":false,"context":true,"protected":false},
{"code":"financeiro.alterar_valores","title":"Alterar valores aprovados","read":false,"context":true,"protected":false,"requires":"financeiro.acessar"},
{"code":"financeiro.alterar_itens","title":"Rejeitar ou restaurar itens","read":false,"context":true,"protected":false,"requires":"financeiro.acessar"},
{"code":"financeiro.alterar_rateios","title":"Alterar rateios","read":false,"context":true,"protected":false,"requires":"financeiro.acessar"},
{"code":"relatorios.pdf_interno","title":"Gerar PDF interno","read":true,"context":true,"protected":false,"requires":"financeiro.acessar"},
{"code":"relatorios.reabrir","title":"Reabrir relatório","read":false,"context":true,"protected":false},
{"code":"usuarios.gerenciar","title":"Gerenciar usuários","read":false,"context":false,"protected":false},
{"code":"manutencao.acessar","title":"Acessar manutenção","read":true,"context":false,"protected":false},
{"code":"manutencao.politicas","title":"Gerenciar políticas","read":false,"context":false,"protected":false,"requires":"manutencao.acessar"},
{"code":"manutencao.emails","title":"Gerenciar emails","read":false,"context":false,"protected":false,"requires":"manutencao.acessar"},
{"code":"cadastros.clientes.gerenciar","title":"Editar clientes","read":false,"context":false,"protected":false},
{"code":"cadastros.tecnicos.gerenciar","title":"Gerenciar técnicos","read":false,"context":false,"protected":false},
{"code":"cadastros.adiantamentos.gerenciar","title":"Gerenciar adiantamentos","read":false,"context":false,"protected":false},
{"code":"clientes.configurar_valor_km","title":"Configurar valor KM de clientes","read":false,"context":false,"protected":false},
{"code":"ajuda.editar","title":"Editar portal de documentação","read":false,"context":false,"protected":false},
{"code":"permissoes.gerenciar","title":"Gerenciar permissões","read":false,"context":false,"protected":false},
{"code":"cadastros.tecnicos.criar","title":"Cadastrar técnico","protected":true},
{"code":"cadastros.tecnicos.editar_local","title":"Editar técnico local","protected":true}
];
const states=['Herdar','Permitir','Negar'];
const derived=['relatorios.visualizar','relatorios.editar','relatorios.enviar'];
const editable=c=>!c.protected&&!c.code.endsWith('_administrativo');
const ro='erp.somente_leitura_global';
const grants=(...keys)=>Object.fromEntries(['erp.acessar',...keys].map(k=>[k,'Permitir']));
function effective(u,c){
  if(!u.active)return 'Conta inativa';
  if(c.code.endsWith('_administrativo'))return 'Desativada';
  if(u.full)return c.code===ro?'Inativo':'Full Access';
  if(c.protected)return 'Exclusiva de Full Access';
  const readOnly=u.rules[ro]==='Permitir';
  if(readOnly&&!c.read)return 'Bloqueada por leitura';
  if(u.rules[c.code]==='Negar')return 'Negação individual';
  if(!readOnly&&u.rules[c.code]!=='Permitir'&&!derived.includes(c.code))return 'Sem concessão';
  if(c.requires&&!can(u,c.requires))return 'Requer '+catalog.find(x=>x.code===c.requires).title;
  if(c.context)return 'Depende do relatório';
  return readOnly&&c.code!==ro?'Leitura global':'Permitida';
}
function can(u,key){return ['Permitida','Leitura global','Full Access'].includes(effective(u,catalog.find(c=>c.code===key)))}

export function labUsers(read){
  return read('users',[
    ['Lia Prado','Financeiro',grants('financeiro.acessar','relatorios.aprovar','financeiro.alterar_rateios','relatorios.visualizar_alheios')],
    ['Alex Amaral','Técnico',grants('relatorios.criar','relatorios.duplicar')],
    ['Dani do Vale','Auditoria',grants(ro)],['Iara Cruz','Administrativo',grants('manutencao.acessar','manutencao.emails')],
    ['Caio Reis','Técnico',{}],['Administrador local','Full Access',{}]
  ].map(([name,group,rules],i)=>({name,group,rules,active:i!==4,full:i===5,history:[]})));
}

// Apenas navegação simulada. Os destinos externos exigem autorização no ERP.
export function labNavigation(read){
  const actor=labUsers(read).find(user=>user.full&&user.active);
  const allows=code=>!!actor&&can(actor,code);
  return {
    advances:allows('cadastros.adiantamentos.gerenciar'),
    technicians:allows('cadastros.tecnicos.gerenciar'),
    customers:allows('cadastros.clientes.gerenciar'),
    maintenance:allows('manutencao.acessar'),
    users:allows('usuarios.gerenciar')||allows('permissoes.gerenciar'),
    access:allows('permissoes.gerenciar')
  };
}

export function permissions({root,read,save,btn,heading,esc,field,modal,mount,flow}){
  const users=labUsers(read);
  let index=users[flow]?Number(flow):0,filter='Todas',query='';
  const changes=(u,patch)=>Object.entries(patch).filter(([k,v])=>(u.rules[k]||'Herdar')!==v);
  function conflict(u,patch){
    const next={...u,rules:{...u.rules,...patch}};
    return catalog.find(c=>c.requires&&next.rules[c.code]==='Permitir'&&effective(next,c).startsWith('Requer')&&
      (patch[c.code]||!effective(u,c).startsWith('Requer')));
  }
  function apply(u,patch){
    for(const [k,v] of changes(u,patch)){
      u.history.unshift(new Date().toLocaleString('pt-BR')+' · '+k+' · '+(u.rules[k]||'Herdar')+' → '+v);
      u.rules[k]=v;
    }
    save('users',users);
  }
  function matrix(){
    const u=users[index];
    root.querySelector('.matrix').innerHTML=catalog.filter(c=>
      (filter==='Todas'||(filter==='Exceções'?['Permitir','Negar'].includes(u.rules[c.code]):c.code.startsWith(filter+'.')))&&
      (c.title+c.code).toLowerCase().includes(query)).map(c=>{
        const result=effective(u,c);
        return `<div class="office-line"><div><b>${c.title}</b><small>${c.code}</small></div>
        ${field(c.code,'',u.rules[c.code],states,`aria-label="${c.title}" ${!editable(c)||u.full||!u.active?'disabled':''}`)}
        <span class="${can(u,c.code)?'ok':''}">${result}</span></div>`;
      }).join('')||'<p>Nenhuma capacidade encontrada.</p>';
  }
  function render(){
    const u=users[index];
    mount(heading('Central de permissões','Motor central · Administrador local com Full Access protegido')+
      `<div class="office-split"><aside class="office-paper"><h3>Diretório · ${users.length}</h3>
      ${users.map((a,i)=>btn('pick:'+i,`<span>${a.name}<small>${a.active?a.group:'Conta inativa'}</small></span>`,a.full?'shield-check':'user',i===index?'chosen':'')).join('')}</aside>
      <section class="office-paper"><div class="office-tools"><div><h2>${u.name}</h2><small>${u.group} · ${Object.values(u.rules).filter(x=>x!=='Herdar').length} exceções</small></div>
      ${btn('history','Histórico','history')}${u.full||!u.active?'':btn('copy','Replicar','copy','primary')}</div>
      <p>Grupos não concedem acesso no motor central. Ações contextuais dependem de vínculo, visibilidade e estado do relatório.</p>
      <div class="office-tools"><input type="search" aria-label="Buscar capacidade" placeholder="Buscar capacidade" value="${esc(query)}">
      ${field('domain','',filter,['Todas','Exceções',...new Set(catalog.map(c=>c.code.split('.')[0]))],'aria-label="Domínio"')}</div>
      <div class="matrix"></div></section></div>`,action,e=>{
        const t=e.target;if(t.closest('dialog'))return;
        if(t.type==='search')query=t.value.toLowerCase();
        else if(t.name==='domain')filter=t.value;
        else{
          const c=catalog.find(x=>x.code===t.name);
          if(!c||u.full||!u.active||!editable(c))return;
          const missing=conflict(u,{[t.name]:t.value});
          if(missing){
            t.value=u.rules[t.name]||'Herdar';
            return modal('Dependência pendente',missing.title+' requer '+catalog.find(x=>x.code===missing.requires).title+'.');
          }
          apply(u,{[t.name]:t.value});
          render();root.querySelector('.matrix [name="'+t.name+'"]')?.focus({preventScroll:true});return;
        }
        matrix();
      });
    matrix();
  }
  function action(op,id){
    if(op==='pick'){index=+id;render();return}
    const u=users[index];
    if(op==='history')return modal('Histórico · '+u.name,u.history.map(x=>`<p>${esc(x)}</p>`).join('')||'Sem alterações locais.');
    const targets=users.filter(a=>a.active&&!a.full&&a!==u);
    const keys=catalog.filter(editable);
    modal('Replicar · '+u.name,`<h3>Destinos</h3>${targets.map((a,i)=>`<label><input type="checkbox" name="to${i}"> ${a.name}</label>`).join('')}
    ${field('mode','Modo','',['Somente exceções','Exato, incluindo herança'])}
    <h3>Capacidades</h3>${keys.map(c=>`<label><input type="checkbox" checked name="${c.code}"> ${c.title}</label>`).join('')}`,v=>{
      const dest=targets.filter((_,i)=>v['to'+i]);
      const patch=Object.fromEntries(keys.filter(c=>v[c.code]&&(v.mode.startsWith('Exato')||['Permitir','Negar'].includes(u.rules[c.code]))).map(c=>[c.code,u.rules[c.code]||'Herdar']));
      if(!dest.some(a=>changes(a,patch).length))return 'Selecione destinos e capacidades com mudanças.';
      for(const a of dest){
        const missing=conflict(a,patch);

        if(missing)return a.name+' · '+missing.title+' requer '+missing.requires;
      }
      const preview=dest.map(a=>`<h3>${a.name}</h3>${changes(a,patch).map(([k,x])=>`<p>${k}<br>${a.rules[k]||'Herdar'} → <b>${x}</b></p>`).join('')}`).join('');
      const snapshot=JSON.stringify(read('users',users)),expires=Date.now()+900000;
      queueMicrotask(()=>modal('Conferir alterações',preview,()=>{
        if(Date.now()>expires||snapshot!==JSON.stringify(read('users',users)))return 'Prévia desatualizada. Recarregue a página.';
        dest.forEach(a=>apply(a,patch));render();
      },'Confirmar replicação'));
    },'Revisar mudanças');
  }
  render();
}
