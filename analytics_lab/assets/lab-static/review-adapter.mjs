const cents=value=>Math.round(Number(value||0)*100);

export function adaptReview(data){
  const {record,finance,actions,history,urls}=data;
  function item(row,type){
    const km=type==='km',requested=cents(km?row.valor_reembolso_tecnico:row.valor_solicitado);
    const approved=km?(row.status_financeiro==='aprovado'?requested:null):row.decision==null?null:cents(row.decision);
    const decision=row.rejeitado?'removed':approved==null?'pending':approved<requested?'partial':'approved';
    const allocations=row.rateios.map(line=>({
      client:line.cliente,clientId:line.cliente_id,requestedCents:cents(km?line.valor_calculado:line.valor_original),
      approvedCents:cents(line.valor_final),currentCents:cents(line.valor_final),status:line.status,
      km:Number(line.km_cliente||0),reimbursement:cents(line.valor_reembolso_tecnico),
    }));
    const base=allocations.reduce((sum,line)=>sum+line.currentCents,0);
    for(const line of allocations)line.percent=base?100*line.currentCents/base:0;
    return {id:type+'-'+row.id,dbId:row.id,type,date:row.date,category:row.category,
      description:km?row.origin+' → '+row.destination:row.description,payer:row.payer,origin:row.origin,destination:row.destination,
      km:Number(row.km||0),chargeCents:cents(row.valor_cobranca_cliente),chargeRate:Number(row.rate||0),
      clients:allocations.map(line=>line.client),allocations,requestedCents:requested,
      approvedCents:row.rejeitado?0:approved,removedCents:row.rejeitado?requested:approved==null?0:Math.max(0,requested-approved),
      decision,status:decision==='removed'?'Removido do reembolso':decision==='partial'?'Parcialmente aprovado':decision==='approved'?'Aprovado':'Aguardando decisão',
      attachment:row.files?.[0],files:row.files||[],policyCents:row.valor_politica?cents(row.valor_politica):null,
      overPolicy:row.acima_politica,policyLabel:row.politica_descricao,reason:row.reason,observation:row.observation,documentNumber:row.document};
  }
  const expenses=finance.despesas.map(row=>item(row,'expense')),routes=finance.trechos.map(row=>item(row,'km'));
  const summary=finance.resumo_global;
  return {record,review:{remote:true,actions,urls,summary,history,expenses,routes,clients:record.clients,map:data.map||[],
    advanceCents:cents(summary.adiantamento),reportStatus:record.status,refund:record.refund,
    officialClients:finance.resumo_clientes.clientes,alerts:finance.alertas,activeTab:'expenses',selectedClient:''}};
}
