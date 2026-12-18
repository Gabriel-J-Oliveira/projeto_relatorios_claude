// Translate the V1 model to the official multipart formset contract.
export async function travelFormData(draft, requestId, action, loadAttachment, original){
  const {report,ui}=draft;
  const data=new FormData();
  const set=(key,value)=>data.set(key,value??'');
  const {tecnicos_equipe,clientes_relatorio,motivos_clientes,cidades,despesas,trechos,...general}=report;
  for(const [key,val] of Object.entries(general))set(key,val);
  for(const id of tecnicos_equipe)data.append('tecnicos_equipe',id);
  set('clientes_relatorio',clientes_relatorio.join(','));
  set('motivo',general.motivo||Object.values(motivos_clientes).find(reason=>reason.trim())||'');
  for(const [id,reason] of Object.entries(motivos_clientes))set('motivo_cliente_'+id,reason);
  const primary=cidades.find(city=>city.cidade);
  if(primary){
    set('municipio_atendimento',primary.cidade_internacional?'':primary.municipio);
    set('cidade_internacional_atendimento',primary.cidade_internacional);
    set('cidade_atendimento',primary.cidade);
    set('uf_atendimento',primary.uf);
    set('tipo_localidade',primary.tipo_localidade);
  }
  for(const [prefix,entries] of Object.entries({cidades,despesas,trechos})){
    const previous=original?.report[prefix]?.filter(row=>row.id)||[];
    const byId=new Map(entries.filter(row=>row.id).map(row=>[row.id,row]));
    const rows=previous.map(row=>byId.get(row.id)||{id:row.id,DELETE:'on'}).concat(entries.filter(row=>!row.id));
    set(prefix+'-TOTAL_FORMS',rows.length);
    set(prefix+'-INITIAL_FORMS',previous.length);
    for(const [index,row] of rows.entries()){
      const base=prefix+'-'+index+'-';
      const {cliente_ids=[],tecnico_ids=[],...fields}=row;
      if(prefix==='cidades'&&!row.cidade&&!row.id){set(base+'DELETE','on');continue;}
      for(const [key,val] of Object.entries(fields)){
        const decimal=['valor','km','km_informado','km_calculado_api'].includes(key);
        const normalized=decimal&&typeof val==='string'&&val.includes(',')?val.replaceAll('.','').replace(',','.'):val;
        set(base+key,typeof normalized==='object'?JSON.stringify(normalized):normalized);
      }
      set(base+'clientes',cliente_ids.join(','));
      set(base+'tecnicos',tecnico_ids.join(','));
      const uiIndex=entries.indexOf(row);
      if(prefix==='despesas')for(const file of ui.expenses[uiIndex]?.attachments||[]){
        if(file.remove)continue;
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
