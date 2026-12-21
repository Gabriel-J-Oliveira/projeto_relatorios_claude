# DI-03C FINAL — matriz de integração

Base de retomada: `0e0138e`. A branch `codex/di-03b` incorpora `origin/main`
em `1bdf023` pelo merge `ceb5d6b`. O runtime funcional foi publicado na
homologação isolada em `c589263`. A revisão final publicada acrescenta apenas
o teste de navegador e esta matriz; não altera o runtime, as regras ou os
assets funcionais. Esta matriz registra o estado demonstrado no candidato e
separa limites externos do trabalho efetivamente integrado.

## Matriz

| Área | Estado | Evidência / limite |
| --- | --- | --- |
| Shell, navegação e sessão | Integrado e validado | Sessão Django, identidade e prefixo `/rv-v2/`; aliases e assets usam o prefixo isolado. Os endpoints exigem login e autorização ERP. |
| Dashboard | Integrado e validado no navegador | Serviços oficiais; consultas operacional/financeira separadas, resposta privada, seleção de período, cliente, técnico e status exercitada. Atualização após operações corrigida. A matriz de visualização de todos os gráficos por perfil continua coberta por testes de serviço, não por screenshots de cada combinação. |
| Relatórios de viagem — listagem e ações | Integrado e validado | Consulta Django paginada, pesquisa, filtros, escopo por usuário e ações autorizadas; identificadores numéricos e identificadores locais de teste coexistem. |
| RV — formulário, rascunho e autosave | Integrado e validado | Teste no navegador salvou rascunho, atravessou etapas, recarregou e recuperou dados do servidor. |
| Clientes e participantes | Integrado | Catálogo Django e vínculos de clientes/técnicos usados pelo formulário; autorização e filtros exercitados pelo teste. |
| Localidades e quilometragem | Integrado, com limite externo conhecido | Localidades nacionais/internacionais, OSRM e cálculos do servidor preservados. Autocomplete Geoapify depende de `RV_V2_GEOAPIFY_API_KEY`, ausente em homologação; preenchimento/confirmação manual permanece disponível. |
| Conferência financeira | Integrado e validado no navegador | Teste real em homologação alterou valor parcial, removeu/restaurou lançamento, rejeitou rateio inconsistente sem persistir, gravou rateio válido, aprovou, conferiu snapshot e reabriu. |
| Consulta final | Integrado e validado | Payload completo usa snapshot final quando existente, sem recalcular histórico por tarifas atuais; rota `#reports/view/:id`, beneficiário, totais, despesas, trechos, clientes e histórico. Renderização confirmada em largura desktop e 390 px. |
| Comprovantes | Integrado e validado no navegador | Upload, autosave, persistência independente do IndexedDB, preview de imagem, download byte-a-byte, edição sem reenvio e remoção; URL removida passa a 404. |
| PDF interno e PDF/ZIP de clientes | Integrado e validado | Consulta final devolveu links autorizados; PDF interno, PDFs por cliente e ZIP responderam `200` no fluxo de homologação após aprovação. |
| Histórico legado | Integrado; dados financeiros legados limitados | Lista, pesquisa, paginação, detalhe operacional e autorização oficial; o adaptador não publica valores financeiros legados onde não há snapshot/fonte apropriada. |
| Técnicos e Clientes | Integrado | Leitura, pesquisa/filtros e gravação por forms Django; cadastro AD permanece protegido. |
| Adiantamentos | Integrado | Filtros, total e operações via form oficial; total calculado no servidor. |
| Usuários e Central de Permissões | Integrado | Estados efetivos, overrides, histórico, replicação com prévia assinada e controle de acesso mantidos no serviço oficial. |
| Manutenção | Integrado em homologação | Leitura/escrita de políticas, logs e fila através dos serviços existentes; backend de e-mail continua em memória e sem envio externo. |
| Ajuda | Integrado | Busca, categorias, leitura e edição/publicação via form oficial. |
| Despesas avulsas / Clientes e Parceiros | Preservados da DI-02 | Rotas e permissões anteriores não foram substituídas; esta rodada não ampliou a cobertura funcional desses fluxos. |
| Dados da homologação | Reconciliados | Importação transacional somente para `rv_v2_homol`, com mapeamento por ID/data, nomes necessários à avaliação e contas locais preservadas; sem credenciais, sessões, contatos ou arquivos pessoais de produção. |

## Reconciliação

O `scripts/reconcile_rv_v2.py` executou prévia e importação idempotentes contra
origem somente-leitura e banco de destino isolado. A origem acrescentou 13 RVs
e atualizou dois registros já compartilhados; a cópia contém os números oficiais
244–258 (15 RVs no conjunto reconciliado), 54 despesas, 29 trechos, 61 rateios
de despesas, 31 rateios de KM, quatro snapshots sanitizados e 88 eventos de
histórico. Foram reconciliados 675 clientes e 126 técnicos, além de 15
localidades. Três RVs de teste locais e as contas locais foram preservados.

Os snapshots copiados mantêm os valores financeiros gravados; somente as
referências/identidades da cópia e o checksum correspondente à cópia foram
adequados. Não houve alteração de banco, aplicação ou registros produtivos.
Arquivos binários de comprovantes não foram copiados da produção; os anexos
criados pelo teste de navegador são dados de homologação identificados como
teste.

## Validação registrada

- PostgreSQL isolado: 22 testes focados de `analytics_lab.tests` e
  `analytics_lab.test_consultation_payload` aprovados. Os testes cobrem
  prefixo, autenticação/autorização, escopos e payload de snapshot, rateios e
  comprovantes.
- Navegador na URL isolada: `node --test
  analytics_lab/test_integrated_review_browser.cjs` — 3/3 passaram após a
  publicação. Um cenário cobriu shell, 12 contratos de leitura, período +
  filtros de cliente/técnico/status e dez rotas; outro cobriu revisão,
  consulta final, PDFs/ZIP e largura de 390 px; o terceiro percorreu autosave,
  upload/preview/download e remoção do comprovante.
- SHA-256 do candidato e do asset efetivamente servido coincidiu em
  `lab.mjs` (`90AFA1C034F78E2458F8999E4C18283D49D6658BD5D12719A3840764B6F672E2`),
  `financial-consultation.mjs` (`176842B4F1A0B746EA894D8E5FA179BF6DB622D07D05F125EE67ACA821E576F6`),
  `report-create-workspace.mjs` (`5FA19EA334B658B89343FD406586F568BE4E3C767E3FB8A67616BF806D8FE1E2`) e
  `directory.mjs` (`15AF59D3C2296A8B7F449A7A89C0D42323303A7E3ED7347E04A2863EE025E2C6`).
  `rv-v2` permaneceu `active`; o serviço oficial reportou PID `0` durante
  essas verificações, sem reinício.
- `scripts/Invoke-ErpValidation.ps1 -Mode quick`: passou com a configuração
  SQLite local isolada e `LDAP_AUTH_ENABLED=False`: `check` sem issues e
  `makemigrations --check --dry-run` sem alterações. A configuração local foi
  mantida fora do Git.
- `git diff --check` passou antes desta atualização final; será repetido antes
  do commit.

## Limites explícitos

Não se consideram comprovadas nesta rodada todas as combinações de filtros e
visualizações do dashboard para cada perfil. O autocomplete Geoapify segue
indisponível até que exista uma chave específica de homologação. Não há dados
financeiros históricos inventados para linhas legadas sem snapshot/rateio
persistido. Essas restrições não bloqueiam a integração, consulta final,
conferência ou comprovantes demonstrados acima.
