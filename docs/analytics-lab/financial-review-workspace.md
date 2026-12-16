# Financial Review Workspace

## Escopo da homologação

A bancada é uma simulação isolada do Analytics Lab. Os seis relatórios preparados, lançamentos, políticas, rateios, históricos, rotas e comprovantes são fictícios. Decisões são guardadas no `localStorage` deste navegador; não há chamada de escrita ao ERP, nem aprovação ou alteração de registros reais. O botão de conferência aparece em alguns registros da listagem para facilitar a homologação dos cenários.

## Contratos do ERP consultados

- O valor final da despesa considera o valor aprovado quando informado; sem valor aprovado, considera o solicitado. Itens rejeitados não entram no total reembolsável.
- Aprovação parcial preserva a distinção entre solicitado, aprovado e diferença removida. Alterações de valores e decisões devem deixar histórico.
- A remoção do reembolso de um item exige justificativa; a reativação também é uma ação de workflow registrada.
- Rateios de despesa precisam fechar exatamente com o valor final do item e devem usar somente clientes vinculados. A alteração manual requer motivo.
- A aprovação do relatório valida o status permitido, os itens e rateios, as políticas e a existência de valor aprovado. Solicitação de ajuste e rejeição exigem justificativa; aprovação, ajuste e rejeição geram histórico. Autorização depende de permissões do ERP.
- Quilometragem tem dois conceitos financeiros distintos: reembolso ao técnico segundo a política empresarial e cobrança contratual atribuída a clientes. A cobrança não é derivada do valor reembolsado e não deve multiplicar a tarifa pelo número de participantes.

## Limites explícitos da simulação

- A bancada demonstra reconciliação, rateio, documentos e ações de workflow localmente; não substitui os serviços Django nem reproduz autenticação, autorização, snapshots, persistência de auditoria ou validação integral do ERP.
- Políticas de despesa, limites, valores de cobrança de KM e rateios pré-carregados são exemplos didáticos, não políticas vigentes da empresa.
- O diagrama de rota é esquemático, sem geocodificação ou coordenadas. PDF e imagem são comprovantes sintéticos sem validade fiscal e não são enviados.
- A simulação não deve ser usada para inferir elegibilidade financeira real ou testar permissões de usuários.
