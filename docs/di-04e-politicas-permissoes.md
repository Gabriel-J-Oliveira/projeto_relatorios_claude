# DI-04E: políticas corporativas e permissões

Base da frente: release DI-04A/B `4c1f3cc`. Implementação isolada na branch `codex/di-04e-corporate-admin`.

## Políticas

O CRUD existente de políticas em `/manutencao/politicas/` agora aceita modalidade corporativa (DA, DH, DE, DU, DKM e DCP), empresa/escopo, vigência, limite financeiro, limite de diárias, tarifa DKM e requisitos configuráveis de comprovante e documento fiscal. Requisitos têm padrão desativado e limites financeiros não recebem valores presumidos.

A submissão corporativa resolve primeiro a política específica da empresa e depois a global para a modalidade e data do item. O item persiste a fotografia JSON dos termos aplicáveis; revisões posteriores mostram a política registrada. A tarifa configurada de DKM substitui a tarifa padrão apenas quando uma política vigente correspondente existe. Os requisitos documentais configurados e o limite de diárias são validados no backend ao enviar.

## Permissões e isolamento

A administração usa `manutencao.politicas`, já protegida por `_exigir_manutencao_politicas` nos endpoints de listar/criar/editar/duplicar/encerrar. Criação corporativa e revisão reutilizam as capacidades já catalogadas em `CodigoPermissao`; não há migração de grants nem novos privilégios padrão. Listagem corporativa limita terceiros à capacidade financeira. Fluxos corporativos continuam em `SolicitacaoCorporativa`, sem criar `RelatorioTecnico`.

## Integração com DI-04C/D

A política é entregue em `corporatePolicy` na resposta da conferência; a regra `policy` existente permanece compatível com o contrato financeiro já homologado. A migration `0070` acrescenta snapshot ao item, então deve ser aplicada após a base DI-04A/B e coordenada com a migration da frente DI-04C/D antes de qualquer homologação compartilhada. Não executar migrations ou publicar esta branch isoladamente.
