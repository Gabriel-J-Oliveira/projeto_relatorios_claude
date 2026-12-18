// Translate the V1 model to the official multipart formset contract.
export async function travelFormData(draft, requestId, action, loadAttachment){
  const {report,ui}=draft;
  const data=new FormData();
  const set=(key,value)=>data.set(key,value??'');
  const {tecnicos_equipe,clientes_relatorio,motivos_clientes,cidades,despesas,trechos,...general}=report;
  for(const [key,val] of Object.entries(general))set(key,val);
  for(const id of tecnicos_equipe)data.append('tecnicos_equipe',id);
  set('clientes_relatorio',clientes_relatorio.join(','));
  set('motivo',Object.values(motivos_clientes).find(reason=>reason.trim())||'');
  for(const [id,reason] of Object.entries(motivos_clientes))set('motivo_cliente_'+id,reason);
  const primary=cidades.find(city=>city.cidade);
  if(primary){
    set('municipio_atendimento',primary.municipio);
    set('cidade_atendimento',primary.cidade);
    set('uf_atendimento',primary.uf);
    set('tipo_localidade',primary.tipo_localidade);
  }
  for(const [prefix,rows] of Object.entries({cidades,despesas,trechos})){
    set(prefix+'-TOTAL_FORMS',rows.length);
    set(prefix+'-INITIAL_FORMS',0);
    for(const [index,row] of rows.entries()){
      const base=prefix+'-'+index+'-';
      const {cliente_ids=[],tecnico_ids=[],...fields}=row;
      if(prefix==='cidades'&&!row.cidade){set(base+'DELETE','on');continue;}
      for(const [key,val] of Object.entries(fields))set(base+key,typeof val==='object'?JSON.stringify(val):val);
      set(base+'clientes',cliente_ids.join(','));
      set(base+'tecnicos',tecnico_ids.join(','));
      if(prefix==='despesas')for(const file of ui.expenses[index]?.attachments||[]){
        const blob=!file.invalid&&await loadAttachment(file.key);
        if(!blob)throw new Error('Comprovante indisponível: '+file.name);
        data.append(base+'comprovante',blob,file.name);
      }
    }
  }
  set('request_id',requestId);
  set('acao',action);
  return data;
}
