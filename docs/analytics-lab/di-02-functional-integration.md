# DI-02 — Integração funcional dos novos relatórios

## Arquitetura implementada

As solicitações de **Despesas avulsas** e **Clientes e parceiros** são documentos próprios e não criam `RelatorioTecnico`, `ItemDespesa` ou `TrechoKm`. Isso evita inventar uma viagem para satisfazer FKs que não representam esses fluxos. O formulário homologado continua sendo dono da apresentação; `form-studio.mjs` usa os endpoints corporativos quando servido pelo Django e mantém o rascunho local demonstrativo quando a API não está disponível.

O modelo `SolicitacaoCorporativa` armazena origem, modalidade imutável, identificador, estado, criador, beneficiário, empresa, cliente/parceiro informado, período, finalidade, adiantamento, veículo, participantes e payload versionável. Itens e valores são normalizados também durante o rascunho. `ItemSolicitacaoCorporativa` mantém odômetro, tarifa de reembolso capturada no envio, hospedagem, condutor, pagador e documento; campos de horário foram removidos. `AnexoSolicitacaoCorporativa` associa arquivos ao documento e à chave estável do item. A modalidade de KM recusa anexos no frontend, API e modelo.

### Endpoints

| Método e rota | Comportamento |
|---|---|
| `GET /relatorios/corporativas/api/catalogo/?origem=...` | Empresas do grupo, técnicos ativos sem dados de contato e tarifa de reembolso de KM do serviço vigente. |
| `GET /relatorios/corporativas/api/?modalidade=...&q=...&inicio=...&fim=...&colaborador=...&status=...` | Consulta separada de RV, filtrada no servidor e limitada por `relatorios.visualizar`; retorna `schemaVersion: 1`, identificador, totais, itens e histórico recente. |
| `POST /relatorios/corporativas/api/` | Cria um rascunho com modalidade autorizada e identificador imutável atribuído pelo servidor. |
| `GET`, `PUT` `/relatorios/corporativas/api/<id>/` | Consulta/atualiza somente rascunho próprio; a leitura respeita `relatorios.visualizar`, inclusive negativa explícita. |
| `POST /relatorios/corporativas/api/<id>/anexos/` | Valida e guarda arquivo de item pertencente ao rascunho próprio. |
| `DELETE /relatorios/corporativas/api/<id>/anexos/<anexo>/` | Remove arquivo de rascunho próprio. |
| `GET /relatorios/corporativas/api/<id>/anexos/<anexo>/preview/` | Prévia autenticada, sujeita à mesma permissão de visibilidade. |
| `POST /relatorios/corporativas/api/<id>/enviar/` | Valida, normaliza, congela itens e muda o estado para conferência pendente em transação. |

## Regras preservadas e limites deliberados

- A permissão legada `relatorios.criar` continua exclusiva do fluxo de viagem. As novas capacidades `relatorios.criar_despesas_avulsas` e `relatorios.criar_clientes_parceiros` aparecem no registry e na Central; sem override próprio, herdam a permissão efetiva de `relatorios.criar`. Override explícito `PERMITIR`/`NEGAR`, somente leitura, Full Access protegido e mecanismos existentes de auditoria/delegação permanecem aplicáveis. A herança é calculada, sem gravar overrides redundantes. Nenhuma permissão financeira ou administrativa é concedida por isso.
- A checagem de criação ocorre no catálogo, criação, edição, upload e envio, além de autenticação e acesso ao ERP. Edição/anexos só são possíveis em rascunho e pelo criador. `relatorios.visualizar` é aplicado por objeto; objetos sem visibilidade retornam 404 para não revelar sua existência. O envio ainda passa por `usuario_pode_enviar_relatorio`.
- Despesas avulsas são persistidas como pagas pelo colaborador, mesmo se o browser adulterar o pagador. Clientes/parceiros conserva o pagador escolhido.
- Cada solicitação avulsa contém itens de uma única categoria; são formulários independentes, com múltiplos lançamentos permitidos dentro da mesma modalidade. Clientes e Parceiros mantém categorias e pagadores próprios. Linha, Bancada, Extrato e revisão consolidada continuam compartilhando o mesmo estado por solicitação.
- Identificadores independentes são `DA`, `DH`, `DE`, `DU`, `DKM` e `DCP`, sequenciados por tabela com lock transacional e constraint única. A sequência não é reduzida ao excluir registros. RV e sua numeração permanecem intactos.
- Beneficiário, participantes e empresa são resolvidos contra cadastros existentes; empresa é validada pelo enum `EmpresaGrupo`. Datas, campos numéricos, categorias, documentos e hospedagem são revalidados no servidor. Número da NF continua obrigatório para NF, como no formulário compartilhado.
- KM usa leituras do odômetro, exige final maior que inicial e origem/destino. A distância e o valor são calculados no servidor usando `km_financeiro_service.valor_km_reembolso_tecnico()`, com tarifa registrada no item. Isso é reembolso ao colaborador, não a tarifa contratual de cobrança ao cliente. O backend não aceita tarifa enviada pelo cliente.
- Datas futuras de item são recusadas, no mesmo sentido do formulário oficial. A saída de hospedagem precisa ser posterior à entrada. O valor digitado não é substituído por diária estimada e não se deduz adiantamento automaticamente.
- Itens incompletos do rascunho também são persistidos, sem equivaler a uma decisão financeira. Erros de envio preservam o rascunho; envio revalida e congela os itens normalizados, registrando `enviado_em`, mas não calcula aprovação, rateio, cobrança, saldo final ou pagamento.

## Central de Permissões

Os dois códigos novos estão nas coleções de registry e apresentação da Central. `usuarios_permissoes_service` apresenta a origem `Herdado de Criar relatório` e estado `herdar` quando não existe override individual. Alterar uma nova capacidade não grava nem altera `relatorios.criar`; e alterar `relatorios.criar` afeta os dois fluxos enquanto permanecerem herdados. As rotas da Central continuam sendo responsáveis por validar administrador, negativas explícitas, somente leitura, Full Access, histórico e replicação. A migration não cria permissões por usuário.

## Migration e implantação

`0065` cria as tabelas corporativas. `0066_corporate_modalities_and_history.py` adiciona modalidades, identificadores, sequenciadores, histórico e índices, além de remover campos de horário. Inclui backfill de linhas corporativas existentes na branch. **Nenhuma migration foi aplicada em produção**; a cadeia 0064→0065→0066 exige validação em PostgreSQL isolado.

## Pendências para fechamento do fluxo financeiro

1. A solicitação aparece como `conferencia_pendente`, mas ainda não foi integrada à fila/estação oficial de conferência. Os endpoints atuais listam apenas documentos do próprio usuário; não há uma UI de revisor para esses modelos.
2. Ações financeiras de ajuste, aprovação/rejeição, justificativa, política, rateio por cliente, histórico auditável e snapshot final precisam de adaptador explícito para o novo tipo. Não se deve converter a solicitação em viagem nem reutilizar os endpoints financeiros de `RelatorioTecnico`.
3. Clientes/parceiros ainda são texto livre porque o contrato de entidade e os IDs canônicos de parceiros externos não foram estabelecidos. A tela não produz rateio ou cobrança de cliente.
4. Política de despesas por categoria, limites de hotel, regras de comprovantes obrigatórios, aprovação por coordenação, elegibilidade do beneficiário, adiantamento/compensação e contabilização ainda exigem confirmação de negócio. Nenhuma dessas regras foi inventada.
5. O payload do formulário é salvo como JSON para preservar drafts enquanto o contrato evolui; ao enviar, campos compartilhados passam também às colunas normalizadas. Um versionamento explícito de schema e migração de payload será necessário antes de mudanças incompatíveis.

## Validação e limitações

Os testes e o escopo atualizados estão em [DI-02A — Solicitações corporativas independentes](di-02a-corporate-requests.md). A lista de validação antiga desta página é histórica e não representa o total atual.

O ambiente SQLite de testes usa `MIGRATION_MODULES={"relatorios": None}` e cria o schema diretamente dos models atuais, porque a migration histórica `0028_repair_trechokm_geocoding_fields.py` contém SQL PostgreSQL-only. Assim, os testes não validam a aplicação da migration 0065 na cadeia real PostgreSQL; essa validação deve ocorrer em banco isolado compatível antes do deploy. O servidor estático independente do Analytics Lab (porta 8179) continua sem sessão Django e sem API: nele, a interface permanece em modo de demonstração local. A camada de API está implementada na aplicação ERP e exige autenticação/CSRF/permissões; não foi feita inspeção visual da integração de formulário com uma sessão Django de homologação.

Na regressão financeira existente `RelatorioTecnicoFlowTests.test_resumo_financeiro_km_usa_reembolso_tecnico_e_separa_cobranca_cliente`, o esperado é R$ 801,05 e o código atual retorna R$ 701,05. O teste não foi alterado, e os serviços/fórmulas preexistentes não foram modificados nesta branch. Essa divergência precisa de triagem separada antes de considerar o conjunto de regressões financeiras aprovado.
