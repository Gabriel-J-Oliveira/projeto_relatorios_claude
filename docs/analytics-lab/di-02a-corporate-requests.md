# DI-02A — Solicitações corporativas independentes

## Escopo consolidado

Esta branch consolida a DI-02 e a DI-02A em homologação. A V1 de viagem continua em `#reports/create`; o menu de criação oferece viagem, despesas avulsas e Clientes e Parceiros. Despesas avulsas abre um flyout lateral com Alimentação, Hospedagem, Estacionamento, Uber e Quilometragem. Cada opção tem seu próprio rascunho e documento no servidor. A navegação RV permanece separada.

O flyout abre por clique, alinha-se ao acionador e reposiciona-se para caber na viewport. Inclui fechamento por clique externo/Escape, movimentação por setas/Enter/Espaço, foco restaurado, apresentação móvel adaptada e respeito a `prefers-reduced-motion`. A duração visual é 200 ms. O fluxo conserva as apresentações Linhas, Bancada e Extrato, quando aplicáveis; elas operam sobre a mesma coleção, anexos e revisão consolidada daquela modalidade. Uma solicitação avulsa aceita vários itens de sua modalidade, nunca categorias diferentes.

Os rascunhos IndexedDB da versão anterior, que continham cinco categorias no mesmo documento, são repartidos uma única vez em cinco chaves independentes. O registro legado não é apagado; cada modalidade existente conserva seus campos gerais, itens e objetos de arquivo. A migração é idempotente e não transfere rascunhos entre a V1 de viagem e solicitações corporativas.

## Persistência e identificadores

`SolicitacaoCorporativa` mantém modalidade, identificador, status, criador, beneficiário, empresa, cliente/parceiro, período, finalidade, adiantamento, veículo, participantes, payload e timestamps. `ItemSolicitacaoCorporativa`, anexos e histórico permanecem relacionados sem criar tabelas físicas por categoria. A modalidade é imutável pela camada de modelo e os serviços/endpoints verificam origem e modalidade em cada escrita.

| Modalidade | Prefixo |
|---|---|
| Alimentação | `DA-` |
| Hospedagem | `DH-` |
| Estacionamento | `DE-` |
| Uber | `DU-` |
| Quilometragem | `DKM-` |
| Clientes e Parceiros | `DCP-` |

Sequências são independentes por modalidade, incrementadas sob transação/lock e protegidas por unicidade do identificador. Exclusão não reduz o contador. A numeração RV não muda. A criação concorrente tem teste específico que só roda em PostgreSQL.

Os cinco formulários casuais não têm campos de horário. KM conserva odômetros, validação e cálculo pela política de reembolso existente no servidor; não aceita anexos na UI, API ou modelo. O cliente não fornece tarifa de KM. A tarifa é snapshot do serviço existente no envio. A V1 de viagem não é alterada por essas regras.

## Contrato de API

| Rota | Contrato |
|---|---|
| `GET /relatorios/corporativas/api/catalogo/?origem=...` | Retorna cadastros e política de KM aplicáveis à sessão autenticada. |
| `GET /relatorios/corporativas/api/?origem=&modalidade=&q=&inicio=&fim=&colaborador=&status=` | Lista independente de RV, filtrada no servidor, com `schemaVersion`, identificador, modalidade, totais e histórico recente; sujeita a `relatorios.visualizar`. |
| `POST /relatorios/corporativas/api/` | Cria rascunho com origem/modalidade autorizadas; resposta inclui ID interno e identificador humano. |
| `GET/PUT /relatorios/corporativas/api/<id>/` | Consulta respeitando visibilidade; edição apenas do próprio rascunho. |
| `POST/DELETE /relatorios/corporativas/api/<id>/anexos/...` | Upload/remoção autenticados, limitados ao item e ao rascunho do criador; KM não aceita arquivo. |
| `GET /relatorios/corporativas/api/<id>/anexos/<anexo>/preview/` | Prévia autenticada sujeita à visibilidade do documento. |
| `POST /relatorios/corporativas/api/<id>/enviar/` | Revalida campos, persiste itens, registra evento e muda para conferência pendente; não aprova nem efetua pagamento. |

O GET aceita filtros no backend e não devolve solicitações invisíveis. Os endpoints aplicam autenticação, acesso ao ERP, capacidade por origem/modalidade e ownership nas mutações. A interface é conveniência, não fronteira de autorização.

## Permissões

Somente duas capacidades novas: `relatorios.criar_despesas_avulsas` e `relatorios.criar_clientes_parceiros`. Sem override próprio, cada uma herda a permissão efetiva `relatorios.criar`; podem ser administradas separadamente. Não são concedidos acesso financeiro, acesso administrativo ou criação de RV. Read-only global, Full Access, negativas explícitas, delegação/replicação e auditoria permanecem sob o registry/serviços existentes. A validação cobre chamadas diretas aos endpoints.

## Migrações e fronteiras

`0065` cria o conjunto corporativo separado; `0066` acrescenta modalidade, IDs sequenciais, histórico, índice e remoção de horários. Nenhuma foi aplicada em produção. A interface de listagem corporativa e o contrato versionado preparam a DI-03, mas não integram o dashboard nem a estação de conferência.

Não houve mudança nos PDFs RV, exportação ZIP, filtragem por cliente, descrição de rateio, snapshots, beneficiário/reembolso, fórmulas financeiras ou permissões financeiras. Solicitações corporativas não são convertidas em `RelatorioTecnico`, e não reutilizam acidentalmente as rotas financeiras de RV.

## Validação e limitações

- `manage.py check` e `makemigrations --check --dry-run`: aprovados.
- 19 testes de `relatorios.test_corporate_reports`: aprovados em SQLite; o teste de concorrência PostgreSQL foi ignorado por incompatibilidade do backend SQLite.
- Um harness SQLite temporário aplicou 0065→0066 a partir de uma base mínima compatível com o estado 0064, incluindo backfill de uma solicitação legada: aprovado. Isso não equivale à validação da cadeia histórica completa nem substitui PostgreSQL.
- `node --check` e testes de unidade/smoke visual do Lab são registrados separadamente na entrega; não inferir validação visual da API a partir do Lab estático, que não possui sessão Django.
- PostgreSQL isolado para banco novo e upgrade real de 0064, concorrência e inspeção visual autenticada permanecem gates de homologação. Não executar contra produção.
- A regressão financeira conhecida (teste espera R$ 801,05 e o código da main calcula R$ 701,05) não foi alterada. Não é uma regressão causada por este escopo; investigar separadamente antes do release.

## Próxima integração

Antes da DI-03, definir modelo de aprovação próprio, regras de política por categoria, exigência de comprovantes, rateio/cliente, revisão financeira, eventos e snapshot final. A solicitação pode entrar em conferência, mas esta branch não cria uma fila operacional nem determina aprovação, cobrança ou saldo.
