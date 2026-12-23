# QA-01 · Homologação automatizada do RV-v2

## Execução e dados

`analytics_lab/test_qa01_browser.cjs` é o runner Playwright do RV-v2. Ele
valida shell, datasets e navegação, e executa os fluxos de criação, rascunho, comprovante,
conferência, aprovação, reabertura e PDF por Playwright em
`test_integrated_review_browser.cjs`, e remove apenas relatórios de teste
identificados pelo marcador `RV-V2-E2E` através do comando já restrito à base
de homologação. Execute-o em uma estação com Node.js e Playwright, apontando
`RV_V2_TEST_URL` à homologação e autorizando escritas apenas para esse destino.

O runner aceita uma sessão ou credenciais autorizadas por variáveis de ambiente
(`RV_V2_TEST_SESSION`, ou `RV_V2_TEST_USERNAME` e `RV_V2_TEST_PASSWORD`). Não
grava credenciais nem cookies em arquivos. Uma sessão injetada é limitada ao
host e ao caminho do RV-v2 de homologação. Resultados do runner, `results.json`,
screenshots e traces são gravados em `artifacts/playwright/qa-01/`, ignorado
pelo Git. Cada execução do teste de navegação gera `index.html`, agrupado por
funcionalidade, com métricas, erros, HTTP, falhas de rede e resultado esperado
versus obtido; cenários que falham adicionam screenshot e trace. Se nenhuma
sessão estiver disponível, `RV_V2_E2E_MANUAL_AUTH=1` abre o Chromium do
Playwright para a autenticação manual inicial e mantém a sessão apenas em
memória durante a execução. O CS-HOST-INFRA não tem Node.js no PATH, por isso o
runner Playwright é executado na estação de desenvolvimento.

## Cobertura automatizada existente

| Área | Teste / evidência |
|---|---|
| Acesso, shell, rotas, endpoints de leitura e responsividade | `test_integrated_review_browser.cjs` e `test_qa01_browser.cjs` |
| Carga do Dashboard, datasets e telemetria do browser | `test_qa01_browser.cjs`; verificação operacional e financeira por request |
| Relatórios, autosave, edição, comprovante e persistência | `test_integrated_review_browser.cjs` |
| Conferência, valores, remoção/restauração, rateio, decisão e reabertura | `test_integrated_review_browser.cjs` |
| Consulta e documentos PDF/ZIP | `test_integrated_review_browser.cjs` |
| Seis modalidades no menu de criação, cadastros, Manutenção e Permissões | `test_qa01_browser.cjs`; leitura/navegação não altera cadastros |
| Analytics, mapas, Explorador, filtros, presets e modo reduzido | `test_browser.cjs`, `test_explorer_browser.cjs`, `test_metric_spotlight_browser.cjs` |
| Motion e responsividade das transições do Lab | `test_global_motion_browser.cjs`, `test_final_motion_browser.cjs`, `test_connected_tabs_motion.cjs`, `test_di02a_browser.cjs` |
| Shell, temas e comportamento responsivo | `test_shell_browser.cjs`, `test_identity_browser.cjs` |

Os fluxos financeiros de escrita usam relatórios novos e marcados, sem editar
registros existentes. Políticas corporativas sem configuração empresarial
permanecem sem limites fictícios. Permissões são verificadas no backend pelas
rotas e cenários de perfil já cobertos em `analytics_lab/tests.py`.

## Regressão QA-01

Na revisão `39beeb51`, os requests `detail=operational` e `detail=financial`
do boot do Dashboard retornavam HTTP 500 em presença de despesas corporativas.
`analytics_lab/dashboard_rows.py` chamava `get_tipo_documento_display()` em
`ItemSolicitacaoCorporativa`, cujo campo `tipo_documento` não declara choices.
O serializer agora traduz os valores pela enum oficial
`TipoDocumentoComprovante.choices`, mantendo o valor bruto quando uma opção
futura ainda não estiver mapeada. O teste cobre `nota_fiscal` e verifica que
ambos os escopos financeiros preservam a autorização.

O hash `39beeb51` confirma a página da release, mas os testes não conseguem
determinar quais credenciais foram usadas. O RV-v2 de homologação é configurado
com autenticação local isolada; o settings `rv_v2` define
`LDAP_AUTH_ENABLED=False`. Assim, as tentativas AD não são encaminhadas ao
diretório nesta instância. A falha de AD é uma limitação/configuração deliberada
do ambiente isolado, não uma regressão de PERF-02. Nenhuma configuração de
autenticação foi alterada.

## Validação executada

- `IntegratedLabSessionTests`: 14/14 passaram localmente com SQLite temporário.
- `analytics_lab/test_browser.cjs`: passou contra o Lab local; os seletores
  antigos da Biblioteca/Explorador foram ajustados ao DOM atual.
- Testes locais de motion, abas conectadas, temas e movimento reduzido passaram.
- Em homologação, a sessão existente do Chrome foi usada sem exportar sessão
  ou cookies. Após a correção, o Dashboard mostrou KPIs e relatórios; o menu
  de criação expôs Relatório de viagem, Despesas avulsas e Clientes e Parceiros,
  além das cinco modalidades avulsas. Não foram iniciados fluxos de escrita.
- A tentativa de teste Django no servidor foi recusada ao criar
  `test_rv_v2_homol` (`permission denied to create database`). Nenhum teste
  chegou a executar contra o banco de homologação. O teste local cobre a
  regressão; a suíte autenticada de escrita permanece disponível para execução
  com sessão autorizada via variável de ambiente ou autenticação manual no
  Chromium do Playwright.
- O runner integrado autenticado não foi executado nesta homologação: o Chrome
  principal autenticado não é o contexto Playwright isolado, e nenhuma sessão
  foi copiada entre eles. A sessão existente foi usada apenas para as
  verificações visuais de leitura descritas acima. Nenhum registro de teste foi
  criado, portanto a limpeza não foi necessária.
- Sem migrations. O único código funcional publicado foi o serializador do
  Dashboard; os scripts e esta documentação estão na branch isolada
  `codex/qa-01`.

## Inventário de animações

| Tela / componente | Ação para acionar | Comportamento implementado e esperado | Verificação |
|---|---|---|---|
| ERP · botão da navbar | Clicar ou pressionar um item | Resposta de 150 ms, foco preservado | `tests_js/motion_browser.cjs` |
| ERP · ícone de tema | Acionar tema claro/escuro | Ícone sai em até 150 ms e entra em até 200 ms | `tests_js/motion_browser.cjs` |
| ERP · menu de perfil/notificações | Abrir e fechar | Opacidade, escala e deslocamento vertical em 200 ms | `static/css/motion.css` |
| ERP · revelação de tema | Clicar no seletor de tema | View Transition circular de 850 ms, originada no botão; mantém o último tema em cliques consecutivos | `tests_js/motion_browser.cjs` |
| ERP · movimento reduzido | Ativar `prefers-reduced-motion` e mudar o tema | Aplica o tema sem revelar; controles seguem utilizáveis | `tests_js/motion_browser.cjs` |
| Analytics · entrada de página | Abrir Dashboard ou mudar de vista | Painéis e gráficos entram em sequência; a navegação interrompe a sequência anterior | `test_global_motion_browser.cjs` |
| Analytics · Connected Tabs | Trocar Visão geral/Financeiro/Clientes/Explorador | Flip da aba, seguido por uma entrada única do conteúdo | `test_global_motion_browser.cjs`, `test_connected_tabs_motion.cjs` |
| Analytics · Investigation Flow | Abrir Financeiro e escolher um nó/decomposição | Colunas do fluxo entram em ordem, com drill-down sem desmontar o contexto | `test_final_motion_browser.cjs` |
| Analytics · tema e paleta | Alternar tema e selecionar paleta em Aparência | Revelação circular ancorada no controle; paletas por modo independentes; a investigação não é remontada | `test_global_motion_browser.cjs`, `test_final_motion_browser.cjs` |
| Analytics · presets/tema e densidade | Abrir Aparência/Studio e aplicar preset | Preferências visuais transitam no contêiner correspondente; sem bloquear interação | `test_identity_browser.cjs`, `test_shell_browser.cjs` |
| Analytics · menu de criação | Abrir Novo relatório e o submenu | Flyout aparece junto ao acionador, fecha com Escape e cabe em viewport móvel | `test_di02a_browser.cjs` |
| Analytics · filtros | Abrir filtros, selecionar item/intervalo | Popovers ancorados; atualização parcial não reinicia a coreografia da página | `test_browser.cjs`, `test_shell_browser.cjs` |
| Analytics · movimento reduzido | Emular `prefers-reduced-motion: reduce`, navegar e abrir menus | Desativa coreografia/transições decorativas; mantém foco, filtros e ações | `test_browser.cjs`, `test_di02a_browser.cjs` |

Investigation Flow e transições de tema/paleta permanecem como homologados.
O checklist completo do RV-v2 pode crescer por cenário sem alterar o contrato
do relatório HTML ou a limpeza isolada de dados de teste.
