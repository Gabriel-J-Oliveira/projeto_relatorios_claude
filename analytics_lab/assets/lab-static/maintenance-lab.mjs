export function maintenance({root,read,save,btn,field,heading,modal,mount,esc,records}){
  if(window.LAB_BOOTSTRAP?.integrated)return integratedMaintenance({root,btn,field,heading,modal,mount,esc});
  const today=()=>new Date().toLocaleDateString('sv-SE');
  const types=['Geral','Refeição','Passagem','Hospedagem','KM diário / Uber / Táxi','Valor KM'];
  const companies=[...new Set(records().map(x=>x.company))];
  const data=read('maintenance',{
    policies:[
      {name:'Hospedagem em capitais',type:'Hospedagem',expense:'Hospedagem',region:'Capital',limit:'390.00'},
      {name:'Reembolso por distância',type:'Valor KM',km:'1.3500'},
      {name:'Almoço em viagem',type:'Refeição',expense:'Alimentação',limit:'54.00',end:'2026-03-31'},
      {name:'Transporte regional',type:'Passagem',limit:'180.00',companies:companies.slice(0,1)}
    ].map((r,i)=>({active:true,start:'2026-01-01',companies:[],key:'LAB-0'+(i+1),...r})),
    emails:['Falha','Pendente','Enviado','Falha'].map((status,i)=>({to:'equipe'+i+'@example.invalid',subject:['Ajuste solicitado','Envio para conferência','Aprovação do relatório','Resumo mensal'][i],date:today(),status})),
    logs:['ERROR','INFO','WARNING','INFO'].map((level,i)=>({level,date:today(),time:'09:0'+i,source:['email','financeiro','cadastro','relatórios'][i],text:['Fila indisponível','Conferência iniciada','Tarifa ausente','Relatório criado'][i]}))
  });
  let tab=0;
  const status=p=>!p.active?'Inativa':p.start>today()?'Futura':p.end&&p.end<today()?'Encerrada':'Vigente';
  function log(source,text){
    data.logs.unshift({date:today(),time:new Date().toLocaleTimeString('pt-BR'),text,level:'INFO',source});
    save('maintenance',data);render();
  }
  const date=s=>s?.split('-').reverse().join('/')||'Sem término';
  function render(){
    const filters=[['Vigente','Encerrada','Futura','Inativa'],['Falha','Pendente','Enviado'],['DEBUG','INFO','WARNING','ERROR','CRITICAL']][tab];
    const entries=[data.policies,data.emails,data.logs][tab];
    const tasks=[btn('new','Nova política','plus','primary'),btn('test','Simular teste','mail','primary'),''][tab];
    mount(heading('Central de manutenção','Ambiente isolado · Nenhum envio ou alteração no ERP',tasks)+
      `<div class="office-tools">${['Políticas financeiras','E-mails','Logs'].map((n,i)=>btn('tab:'+i,n,['sliders-horizontal','mail','scroll-text'][i],i===tab?'chosen':'')).join('')}</div>
      <section class="office-paper"><div class="office-tools"><input type="search" aria-label="Pesquisar" placeholder="${['Política, empresa ou cidade','Destinatário ou assunto','Evento ou origem'][tab]}">
      ${field('status','', '',['Todos',...filters],'aria-label="Estado"')}${field('from','De','','date')}${field('until','Até','','date')}
      ${tab===1?btn('batch','Reenviar seleção','send'):''}</div><div class="office-results"></div></section>`,action,e=>{if(!e.target.closest('dialog')&&e.target.type!=='checkbox')draw()});
    function draw(){
      const val=n=>root.querySelector('[name="'+n+'"]').value;
      const q=root.querySelector('input[type=search]').value.toLowerCase();
      root.querySelector('.office-results').innerHTML=entries.map((r,i)=>{
        const state=tab===0?status(r):r.status||r.level;
        const d=r.date||r.start;
        if(!JSON.stringify(r).toLowerCase().includes(q)||val('status')!=='Todos'&&state!==val('status')||val('from')>d||val('until')&&val('until')<d)return '';
        return `<div class="office-line"><div><b>${tab===1&&state!=='Enviado'?`<input type="checkbox" aria-label="Selecionar ${esc(r.subject)}" value="${i}">`:''}${esc(r.name||r.subject||r.text)}</b>
        <small>${esc(tab===0?r.type+' · '+(r.companies.join(', ')||'Global'):tab===1?r.to:r.source+' · '+r.time)}</small></div>
        <div><b class="${['Vigente','Enviado','INFO'].includes(state)?'ok':''}">${state}</b><small>${date(d)} ${tab===0?(r.end?'até '+date(r.end):'· Sem término'):''}</small></div>
        <div class="office-tools">${tab===0?`<strong>R$ ${esc((r.km||r.limit).replace('.',','))}${r.km?'/km':''}</strong>${btn('edit:'+i,'Editar')+btn('duplicate:'+i,'Duplicar')+(state==='Vigente'&&r.end!==today()?btn('end:'+i,'Encerrar'):'')}`:tab===1?btn('retry:'+i,'Reenviar','rotate-cw'):''}</div></div>`;
      }).join('')||'<p>Nenhum resultado.</p>';
    }
    draw();
  }
  function action(op,id){
    if(op==='tab'){tab=+id;render();return}
    if(op==='test')return modal('Teste de e-mail',field('to','Destinatário fictício','lab@example.invalid','email','required'),v=>{
      data.emails.unshift({to:v.to,date:today(),subject:'Teste local',status:'Enviado'});log('email','Teste simulado');
    },'Simular envio');
    if(op==='batch'||op==='retry'){
      const chosen=op==='retry'?[data.emails[id]]:[...root.querySelectorAll('.office-results input:checked')].map(t=>data.emails[t.value]);
      if(!chosen.length||chosen.length>20)return modal('Reenvio','Selecione de 1 a 20 mensagens pendentes ou com falha.');
      return modal('Confirmar simulação',chosen.map(x=>`<p>${esc(x.subject)} · ${esc(x.to)} · ${x.status}</p>`).join(''),()=>{
        chosen.forEach(x=>{x.status='Enviado';x.date=today()});log('email',chosen.length+' reenvio(s) simulados');
      },'Simular reenvio');
    }
    const p=data.policies[id]||{active:true,companies:[],start:today()};
    if(op==='end')return modal('Encerrar política',esc(p.name),()=>{p.end=today();log('políticas','Encerramento · '+p.name)},'Encerrar hoje');
    const duplicate=op==='duplicate';
    modal(op==='new'?'Nova política':duplicate?'Duplicar política':'Editar política',`<div class="office-fields">
      ${field('name','Descrição',p.name,'text','required maxlength=100')+field('key','Chave',duplicate?'':p.key,'text','maxlength=80')}
      ${field('type','Tipo',p.type,types)+field('expense','Despesa',p.expense,['','Alimentação','Hospedagem','Combustível','Pedágio','Passagem','Transporte','Estacionamento','Material / Ferramentas','Comunicação / Telefone','Outros'])}
      ${field('region','Localidade',p.region,['','Capital','Interior','Fronteira'])+field('city','Cidade',p.city)+field('origin','Origem',p.origin)+field('destination','Destino',p.destination)}
      ${field('limit','Limite · R$',p.limit,'number','min=0 max=99999999.99 step=.01')+field('km','Ou tarifa · R$/km',p.km,'number','min=0 max=99.9999 step=.0001')}
      ${field('start','Início',duplicate?today():p.start,'date','required')+field('end','Término',duplicate?'':p.end,'date')}
      ${field('scope','Escopo',p.companies.length?'Empresas':'Global',['Global','Empresas'])}<label><input type="checkbox" name="active" ${p.active?'checked':''}> Ativa</label></div>
      <h3>Empresas específicas</h3>${companies.map((n,i)=>`<label><input type="checkbox" name="company${i}" ${p.companies.includes(n)?'checked':''}> ${esc(n)}</label>`).join('')}`,v=>{
        if(!!v.limit===!!v.km)return 'Informe apenas um valor: limite ou tarifa.';
        if(v.end&&v.end<v.start)return 'Término anterior ao início.';
        v.companies=v.scope==='Global'?[]:companies.filter((_,i)=>v['company'+i]);
        if(v.scope!=='Global'&&!v.companies.length)return 'Selecione uma empresa.';
        if(v.companies.length&&data.policies.some(a=>a.active&&(op!=='edit'||a!==p)&&a.key===v.key&&
          a.companies.some(n=>v.companies.includes(n))&&(!v.end||a.start<=v.end)&&(!a.end||a.end>=v.start)))
          return 'Vigência sobreposta para a mesma chave e empresa.';
        if(op==='edit')data.policies[id]=v;else data.policies.unshift(v);
        log('políticas','Política salva · '+v.name);
      });
  }
  render();
}

function integratedMaintenance({root,btn,field,heading,modal,mount,esc}){
  const base=window.LAB_BOOTSTRAP.urlPrefix+'/analytics-lab/api/maintenance/';
  let tab='logs',grants={},page=1,items=[],version=0,filters={};
  const labels={logs:'Logs',policies:'Políticas financeiras',emails:'E-mails'};
  const api=async(path,body)=>{
    const response=await during(root,body?'Aplicando manutenção':'Consultando manutenção',()=>fetch(base+path,{method:body?'POST':'GET',body,headers:{Accept:'application/json',
      ...(body?{'X-CSRFToken':window.LAB_BOOTSTRAP.csrfToken}:{})}}));
    if(response.redirected&&response.url.includes('/login/'))throw Error('Sessão expirada. Entre novamente.');
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data)throw Error(data?.error||Object.values(data?.errors||{}).flat().map(err=>err.message).join(' ')||'Não foi possível concluir a operação.');
    return data;
  };
  const refresh=async()=>{
    const marker=root.firstElementChild,token=++version;
    const queries=tab==='policies'?{q:filters.q||'',page}:tab==='emails'?{email_destinatario:filters.q||'',email_status:filters.status||'',email_data_inicio:filters.from||'',email_data_fim:filters.until||''}:filters;
    try{
      const data=await api(tab+'/?'+new URLSearchParams(queries));
      if(token!==version||!marker.isConnected||root.hidden)return;
      if(tab==='logs')grants=data;
      items=data.items;page=data.page||1;
      const actions=tab==='policies'?btn('new','Nova política','plus','primary'):tab==='emails'?btn('test','Testar e-mail','mail')+btn('retry','Reenviar seleção','send'):'';
      mount(heading('Central de manutenção','Homologação · E-mails não saem do ambiente',actions)+
        '<div class="office-tools">'+Object.entries(labels).filter(([key])=>key==='logs'||grants[key]).map(([key,label])=>btn('tab:'+key,label,({logs:'scroll-text',emails:'mail',policies:'sliders-horizontal'})[key],tab===key?'chosen':'')).join('')+'</div>'+
        '<section class="office-paper maintenance-list"><form class="office-tools">'+field('q',tab==='emails'?'Destinatário':'Pesquisar',filters.q,'search')+
        (tab==='logs'?field('status','Nível',filters.status,['','DEBUG','INFO','WARNING','ERROR','CRITICAL']):'')+
        (tab==='policies'?'':field('from','De',filters.from,'date')+field('until','Até',filters.until,'date'))+
        '<button class="button">Buscar</button></form><output role="status"></output>'+
        items.map(item=>'<div class="office-line"><div><b>'+esc(item.name)+'</b><small>'+esc(item.detail||item.location)+'</small></div><span><strong>'+esc(item.status)+'</strong><small>'+esc(item.date)+'</small></span><div class="office-tools">'+
          (tab==='policies'?'<b>'+esc(item.value)+'</b>'+btn('edit:'+item.id,'Editar')+btn('duplicate:'+item.id,'Duplicar')+btn('end:'+item.id,'Encerrar'):
          item.retry?'<label><input type="checkbox" data-retry value="'+item.id+'"> Selecionar</label>':'')+'</div></div>').join('')+
        (items.length?'':'<p role="status">Nenhum resultado para estes filtros.</p>')+
        '<footer class="office-tools">'+(page>1?btn('previous','Anterior'):'')+(page<(data.pages||1)?btn('next','Próxima'):'')+'</footer></section>',action);
      root.querySelector('form').onsubmit=e=>{e.preventDefault();filters=Object.fromEntries(new FormData(e.currentTarget));page=1;refresh();};
    }catch(error){if(marker.isConnected&&!root.hidden){const message=root.querySelector('[role=status]');if(message)message.textContent=error.message;}}
  };
  async function action(op,id){
    if(op==='tab'){tab=id;page=1;filters={};return refresh();}
    if(op==='next'||op==='previous'){page+=op==='next'?1:-1;return refresh();}
    if(op==='retry'){
      const ids=[...root.querySelectorAll('[data-retry]:checked')].map(input=>input.value);
      return modal('Reenviar em homologação','<p>'+ids.length+' mensagens selecionadas. Nenhuma entrega externa será feita.</p>',async()=>{
        const body=new URLSearchParams();ids.forEach(id=>body.append('ids',id));const result=await api('emails/',body);
        await refresh();root.querySelector('output').textContent=result.sent+' processadas · '+result.failed+' falhas.';
      },'Reenviar');
    }
    if(op==='test')return modal('Teste de e-mail',field('recipient','Destinatário','','email','required'),async data=>{
      await api('emails/',new URLSearchParams({action:'test',...data}));await refresh();
    },'Testar');
    const item=items.find(row=>row.id===Number(id));
    if(op==='end'&&item)return modal('Encerrar política',esc(item.name),async()=>{
      await api('policies/'+id+'/',new URLSearchParams({action:'end'}));await refresh();
    },'Encerrar');
    if(!['new','edit','duplicate'].includes(op))return;
    const marker=root.firstElementChild;
    try{
      const model=await api('policies/'+(id?id+'/':'')+'?form=1&duplicate='+(op==='duplicate'?1:0));
      if(!marker.isConnected||root.hidden)return;
      const html=model.fields.map(f=>{
        if(f.name==='empresas')return '<fieldset><legend>'+esc(f.label)+'</legend>'+f.choices.map(choice=>
          '<label><input type="checkbox" name="empresas" value="'+esc(choice.value)+'" '+(f.value?.includes(choice.value)?'checked':'')+'> '+esc(choice.label)+'</label>').join('')+'</fieldset>';
        if(f.type==='checkbox')return '<label><input type="checkbox" name="'+esc(f.name)+'" '+(f.value?'checked':'')+'> '+esc(f.label)+'</label>';
        return field(f.name,esc(f.label),f.value,f.choices.length?f.choices:f.type||'text',(f.required?'required ':'')+(f.type==='number'?'step="any"':''));
      }).join('');
      modal(op==='duplicate'?'Duplicar política':op==='edit'?'Editar política':'Nova política','<div class="office-fields">'+html+'</div>',
        async(_,form)=>{await api('policies/'+(op==='edit'?id+'/':''),new FormData(form));await refresh();},'Salvar');
    }catch(error){if(marker.isConnected&&!root.hidden)root.querySelector('output').textContent=error.message;}
  }
  mount(heading('Central de manutenção','')+'<p role="status">Consultando servidor…</p>');
  refresh();
}
import {during} from './liquid-pulse.mjs';
