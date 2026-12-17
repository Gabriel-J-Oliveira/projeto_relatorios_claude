# DI-03B — Integração funcional e limites

## Estado desta entrega

Esta iteração substitui a página de atalhos do modo autenticado por um dashboard
do Analytics Lab que consulta `dashboard_service.get_dashboard_context`, o mesmo
serviço utilizado pelo dashboard oficial. A resposta permanece vinculada à
sessão, ao acesso ERP, às regras de visibilidade, ao escopo individual/global,
à permissão financeira e aos filtros oficiais. Respostas usam `private, no-store`.

O dashboard oferece filtros de período, cliente, técnico (somente quando o
serviço permite) e status. Visão geral, financeiro, clientes, técnicos e
Explorador exibem apenas agregações retornadas pelo serviço. Nenhum dataset
sintético é inicializado no modo autenticado. O Explorador permanece limitado às
agregações oficiais precomputadas; não oferece agrupamento livre nem drill-down.

## Matriz funcional auditada

| Área | Estado | Observação |
| --- | --- | --- |
| Sessão e identidade | Integrada e validada | Sessão Django e verificação `erp.acessar` na entrada e API. |
| Dashboard / filtros / agregações existentes | Integrado e validado | Consulta `dashboard_service`; não inclui agenda, recorrência, mapa ou solicitações corporativas nas agregações. |
| Despesas avulsas | Integrada na DI-03 | Form Studio usa API Django corporativa, rascunhos, itens, anexos e envio. |
| Clientes e Parceiros | Integrada na DI-03 | Mesmo contrato persistente de solicitações corporativas. |
| Lista de relatórios de viagem | Pendente | A navegação ainda leva à view oficial legada; não é contada como integração da nova tela. |
| Criação/edição/autosave RV no workspace novo | Pendente | Requer contrato de persistência e adaptador da UI V1 aos forms/formsets existentes. |
| Geocodificação, rotas e mapas do RV | Pendente | Não conectados à nova tela do Lab. |
| Histórico legado, adiantamentos e cadastros | Pendente | Navegam para páginas oficiais, sem apresentação na UI homologada do Lab. |
| Usuários, permissões, manutenção e ajuda | Pendente | Reutilizam destinos oficiais; não se declara a nova UI integrada. |
| Conferência e consulta financeira de RV | Pendente | Não há sincronização com workflow/snapshots no Lab. |
| PDFs e ZIP | Pendente na nova UI | Os serviços oficiais continuam disponíveis somente nas páginas oficiais. |
| Autorização do dashboard | Integrada | A API segue o limite `exigir_acesso_erp` da view oficial; o serviço restringe registros e dados financeiros. |
| PostgreSQL de homologação | Pendente de provisionamento | Esta documentação não afirma que migration, conta ou instância remota foi criada. |

## Migrações

As migrations corporativas 0065 e 0066 foram mantidas. A migration 0065 de
localidades internacionais publicada em `origin/main` não foi editada. A
0067 é somente uma migration de merge com dependências nas duas linhas:
`0065_cidadeinternacional_and_more` e `0066_corporate_modalities_and_history`.
Ela não contém operações de esquema/dados. A cadeia precisa ser aplicada e
verificada em PostgreSQL isolado antes de declarar a etapa pronta para publicar.

## Prefixo de implantação

O shell usa `FORCE_SCRIPT_NAME` e `STATIC_URL` para que rotas externas, assets e
API possam viver sob `/rv-v2/`. A Nginx precisa encaminhar somente esse prefixo
para a unidade e banco isolados; não reutilizar o socket do ERP principal, banco,
arquivos, cookies ou sessões de produção.
