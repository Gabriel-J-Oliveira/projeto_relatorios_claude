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
| Clientes e participantes | Integrado; sincronização externa validada | Catálogo Django autorizado; 565 clientes novos da API sincronizados no PostgreSQL `rv_v2_homol`; pesquisa no cadastro autenticado confirmou registro importado. Possíveis correspondências por nome permanecem sem merge automático. |
| Localidades e quilometragem | Integrado e validado em homologação | Localidades nacionais/internacionais, autocomplete Geoapify, seleção/confirmação visual, Redis isolado e OSRM validados com sessão autenticada. A chave permanece somente em `/etc/rv-v2/rv-v2.env`; limite de homologação 100/dia. |
| Conferência financeira | Integrado e validado no navegador | Teste real em homologação alterou valor parcial, removeu/restaurou lançamento, rejeitou rateio inconsistente sem persistir, gravou rateio válido, aprovou, conferiu snapshot e reabriu. |
| Consulta final | Integrado e validado | Payload completo usa snapshot final quando existente, sem recalcular histórico por tarifas atuais; rota `#reports/view/:id`, beneficiário, totais, despesas, trechos, clientes e histórico. Renderização confirmada em largura desktop e 390 px. |
| Comprovantes | Integrado e validado no navegador | Upload, autosave, persistência independente do IndexedDB, preview de imagem, download byte-a-byte, edição sem reenvio e remoção; URL removida passa a 404. |
| PDF interno e PDF/ZIP de clientes | Integrado e validado | Consulta final devolveu links autorizados; PDF interno, PDFs por cliente e ZIP responderam `200` no fluxo de homologação após aprovação. |
| Histórico legado | Integrado; dados financeiros legados limitados | Lista, pesquisa, paginação, detalhe operacional e autorização oficial; o adaptador não publica valores financeiros legados onde não há snapshot/fonte apropriada. |
| Técnicos e Clientes | Integrado | Leitura, pesquisa/filtros e gravação por forms Django; cadastro AD permanece protegido. A lista de Clientes passou a exibir 1.240 registros após a sincronização na homologação. |
| Adiantamentos | Integrado | Filtros, total e operações via form oficial; total calculado no servidor. |
| Usuários e Central de Permissões | Integrado | Estados efetivos, overrides, histórico, replicação com prévia assinada e controle de acesso mantidos no serviço oficial. |
| Manutenção | Integrado em homologação | Leitura/escrita de políticas, logs e fila através dos serviços existentes; backend de e-mail continua em memória e sem envio externo. |
| Ajuda | Integrado | Busca, categorias, leitura e edição/publicação via form oficial. |
| Despesas avulsas / Clientes e Parceiros | Preservados da DI-02 | Rotas e permissões anteriores não foram substituídas; esta rodada não ampliou a cobertura funcional desses fluxos. |
| Dados da homologação | Reconciliados e atualizados | Base isolada `rv_v2_homol`; importação de 565 clientes por API após dry-run, sem transferir credenciais ou tokens da produção. Contas locais preservadas. 597 possíveis pares por nome exigem reconciliação semântica antes de qualquer merge. |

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

Na avaliação inicial da DI-03C, nem todas as combinações de filtros e
visualizações do dashboard estavam comprovadas; o autocomplete Geoapify também
aguardava credencial própria. A validação autenticada Geoapify foi concluída na
DI-03D.1. Continuam sem dados financeiros inventados as linhas legadas sem
snapshot/rateio persistido. A reconciliação por nome dos clientes importados,
descrita na conclusão DI-03D, não foi aplicada automaticamente.

## DI-03D — Homologação aprofundada (2026-12-21)

### Base e estado do ambiente

- A branch parte do SHA `6601f57`; `origin/main` está em `1bdf023`, já
  incorporado pelo merge `ceb5d6b`. Não havia avanço novo da main ao iniciar a
  DI-03D.
- A instância isolada `rv-v2` permaneceu ativa em
  `https://relatorios.control.local/rv-v2/`, no SHA `6601f5701b34c6005a2508f7470494d08e369771` antes desta correção.
- Verificação somente leitura executada em contexto transitório do serviço,
  carregando a configuração isolada sem imprimir valores de ambiente:
  banco corresponde a `rv_v2_homol`; API de clientes e autoautenticação estão
  desativadas; chave Geoapify não configurada.
- Contagens atuais da base isolada: 163 RVs, 679 despesas, 231 trechos,
  703 rateios de despesas, 234 rateios de KM, 142 snapshots, 161 eventos,
  675 clientes e 128 técnicos. São totais da base inteira, incluindo fixtures
  e relatórios de teste persistidos de homologações anteriores.
- Os RVs numerados 244–258 continuam presentes (15 registros). Nenhuma escrita
  foi executada na base durante a auditoria DI-03D.

### Evidências por área

| Área | Verificação DI-03D | Resultado |
| --- | --- | --- |
| Central de Permissões | Suíte `CentralUsuariosPermissoesViewsTests`, motor, histórico, escopo, dependências e replicação; perfis/negações do dashboard exercitados | Aprovada em SQLite isolado; alteração individual, Full Access protegido, preview/aplicação, histórico e negativas explícitas cobertos pelos testes existentes. |
| Histórico legado | Testes de visibilidade por identidade técnica, universal, negação e adaptação do payload | Aprovados; os registros fora do escopo retornam 404 e valores financeiros não são acrescentados ao payload quando a permissão financeira falta. Rateios que não existem na origem continuam indisponíveis, não inferidos. |
| PDF/ZIP e snapshots | Testes de estrutura do PDF interno e fidelidade de snapshot, consulta final e teste E2E anterior (3/3 na DI-03C) | Aprovados nos testes focados. O Linux da instância RV-v2 tem WeasyPrint 68.1. O novo E2E repetido no Windows local teve 2/3 casos aprovados; o caso documental recebeu HTML de redirecionamento porque WeasyPrint não está instalado nessa virtualenv Windows. Isso é limitação do runner local, não evidência de falha do PDF em RV-v2. Nenhuma mudança de layout documental foi feita. |
| Auditoria RV-244 | Snapshot final, serviço oficial, vínculos e totais consultados na base isolada, sem nomes de clientes | 2 trechos; 905 km por cliente, total 1.810 km; cobrança R$ 1.674,26 + R$ 1.674,24 = R$ 3.348,50; reembolso R$ 1.221,76 + R$ 1.221,74 = R$ 2.443,50. Aprovado/removido/adiantamento: R$ 3.069,73 / R$ 15,28 / R$ 0,00. Os dados foram lidos do snapshot; nenhum rateio recalculado ou registro alterado. |
| API de clientes | Cache/expiração, 401 com renovação única, 401 persistente, 403, 429, timeout, concorrência, dry-run; novo teste de criação, idempotência por CNPJ e atualização preservando tarifa contratual | Testes focados passaram. Corrigida uma incompatibilidade real de concorrência no Windows: chmod POSIX no diretório era interpretado como atributo somente leitura. A permissão restritiva do diretório agora é aplicada apenas em POSIX; o lock continua sendo usado em Windows. HTTP segue mockado. A API permanece desligada na homologação; não houve chamadas nem gravações externas. |
| Geoapify/Nominatim/OSRM | Busca curta, resultados aproximados, rate limit/cache, Nominatim explícito sem autocomplete, diagnóstico de provedores; novos testes de OSRM para rota, cache e timeout | Testes com HTTP simulado aprovados. Nenhum endpoint público foi chamado. A Geoapify não pode ser validada ao vivo sem chave própria da homologação; Nominatim é selecionado explicitamente como provedor alternativo, sem fallback silencioso. |

### Correção

Foi removida a inferência que promovia o único participante de um snapshot
esparso a beneficiário. Participação na equipe não comprova a identidade
financeira; sem beneficiário registrado, a API entrega `null`, e a interface
apresenta “Não informado”. O beneficiário explicitamente armazenado e o
beneficiário retornado pelo serviço oficial para registros legados continuam
preservados. Regressão adicionada em `analytics_lab.test_consultation_payload`.

### Validação complementar

- Bateria final dos módulos de Lab, payload, permissões, rateio, PDF, clientes
  e mapas: **135 testes passaram, 1 skip**. A bateria foi repetida depois da
  correção do lock e terminou sem erros. A checagem Django reportou zero
  problemas.
- Navegador Chrome DevTools abriu a página de login da homologação (HTTP 200),
  mas não havia sessão válida/credenciais de teste disponíveis nesta sessão; a
  rota protegida com a sessão anterior respondia 403. Não foi tentado contornar
  a autenticação.
- O runner local em `127.0.0.1:8187` executou o E2E: shell/leitura e
  autosave/anexos passaram; a etapa que baixa PDF interno foi bloqueada pela
  ausência local do WeasyPrint. A instância Linux confirmou a dependência
  WeasyPrint 68.1 instalada; a geração autenticada ao vivo não foi repetida por
  falta de sessão nesta rodada.
- API real de clientes e Geoapify não foram exercitadas: as credenciais e a
  chave própria de homologação não estão configuradas. O Nominatim e o OSRM
  tiveram smoke tests públicos diretos nesta continuação, detalhados abaixo;
  os fluxos autenticados da aplicação ainda aguardam sessão válida.

### Publicação DI-03D

- Commit `137322c5389f56ad1bfedba3d9af4d1399014f19` publicado em
  `origin/codex/di-03b`; a branch mantém `origin/main` integrado.
- Na homologação foram implantados somente
  `analytics_lab/consultation_payload.py` e
  `relatorios/services/clientes_api_token_service.py`, sobre a árvore RV-v2
  existente. As versões anteriores e o marcador de revisão foram guardados em
  `/opt/rv-v2/backups/di03d-137322c/` antes da troca. Não houve substituição
  em massa da árvore nem alteração da produção.
- Serviço `rv-v2`: ativo após restart; login RV-v2 respondeu HTTP 200; SHA-256
  do arquivo servido corresponde ao arquivo validado no commit. Marcador
  `/opt/rv-v2/REVISION` aponta para `137322c5389f56ad1bfedba3d9af4d1399014f19`.
- `git diff --check` passou. O E2E autenticado de documentos permanece com a
  evidência anterior 3/3; nesta rodada não foi repetido porque não havia uma
  sessão autenticada disponível. O impedimento do runner Windows (WeasyPrint
  ausente) permanece registrado acima e não foi mascarado como geração PDF
  validada nesta rodada.
- Um HTTP 502 transitório ocorreu na checagem imediatamente após o segundo
  restart; após a inicialização, a repetição retornou 200 e o unit permaneceu
  ativo. Os logs do serviço mostram apenas a sequência esperada de stop/start,
  sem traceback de inicialização.

## DI-03D.1 — Integrações externas (2026-12-21)

### Configuração e isolamento

- A configuração efetiva da homologação é `rv_v2_local_access`, que importa
  `app_relatorios.settings.rv_v2`. Esta última agora lê flags opt-in de API e
  Redis do ambiente, mantém os defaults desligados e usa por padrão o cache de
  token próprio `/var/lib/rv-v2/clientes_api_token.json`.
- A ativação foi exercitada em processo transitório com credenciais, chave e
  URL Redis descartáveis; as flags e o backend de geocoding foram reconhecidos
  sem iniciar chamadas externas. No processo do serviço, clientes e
  autoautenticação continuam desativados e a chave Geoapify está ausente. Não
  foi reutilizado nem copiado o token/cache produtivo.
- O Redis do host na porta 6379 não foi usado. Foi provisionado o serviço
  isolado `rv-v2-geocoding-cache` em loopback `127.0.0.1:16379`, com ACL,
  persistência AOF, limite de memória sem eviction e diretório próprio. A URL
  autenticada fica apenas no ambiente protegido da RV-v2. `caches["geocoding"]`
  passou teste real de round-trip; a quota Geoapify continua sem chamadas até
  a chave ser fornecida.

### Smoke tests externos e documentos

- Nominatim: uma consulta explícita para Assunção/Paraguai respondeu HTTP 200
  com coordenadas; a resposta foi de região administrativa, não de endereço
  preciso. Isto confirma conectividade do provedor, não autocomplete nem
  confirmação no fluxo autenticado.
- OSRM: rota pública Cascavel–Assunção respondeu `Ok`, 468.955,5 m e duração
  estimada de 24.346,4 s. Foi uma única solicitação internacional; não alterou
  despesas, trechos ou dados financeiros.
- Linux RV-v2: após identificar que o logo já versionado estava ausente do
  `MEDIA_ROOT` isolado, foi copiado somente esse asset para
  `/var/lib/rv-v2/media/Png/`; os SHA-256 da origem e destino conferem. A suíte
  `relatorios.test_pdf_interno_visual` passou **20/20** em Linux com o backend
  nativo de medição Pango disponível. WeasyPrint 68.1 está instalado no
  ambiente, mas essa suíte verifica layout/markup e não executa os endpoints
  PDF/ZIP. O erro inicial era a ausência do asset no media root e foi resolvido
  sem alterar o template do PDF.
- PDFs internos/individuais e ZIP por endpoints autenticados ainda não foram
  gerados ao vivo nesta rodada: não há credencial/sessão de teste acessível.
  A página de login RV-v2 foi verificada no Chrome DevTools (HTTP 200), sem
  tentar contornar a autenticação. A evidência anterior de E2E autenticado
  continua sendo a última geração de ponta a ponta.

### Estado que aguarda insumos

- A API de clientes continua desligada e não há usuário/senha/token de serviço
  disponíveis na configuração da homologação. O cache de token de produção é
  distinto e não foi lido para executar chamadas.
- A chave `RV_V2_GEOAPIFY_API_KEY` não está configurada. Também não há endpoint
  Redis isolado em `MAPS_REDIS_URL`, requisito atual para preservar a quota
  diária concorrente da Geoapify.
- Autocomplete, confirmação de endereços e downloads PDF/ZIP no navegador
  precisam de uma sessão de homologação válida; nenhuma foi fornecida nesta
  sessão.
- Para habilitar a sincronização real, ainda falta uma credencial de serviço
  autorizada da API (usuário/senha para autoauth ou token de escopo mínimo).
- Para fechar os testes de navegador e geração autenticada de PDF/ZIP, ainda
  falta acesso seguro a uma conta de homologação. As credenciais não devem ser
  enviadas em texto no chat.
- Nenhuma alteração foi feita na produção. O serviço `rv-v2` permaneceu ativo,
  e a página de login respondeu HTTP 200 após a publicação.
- A configuração e a unidade Redis isolada foram publicadas pelo commit
  `3656602d14caf11a86d888ece7ff31677a8d7649`; `/opt/rv-v2/REVISION` aponta
  para esse SHA. O sistema e o cache estavam ativos na verificação, e o login
  foi reaberto no Chrome DevTools: formulário de acesso restrito renderizado,
  HTTP 200. A sessão protegida não foi acessada.
- A conta/segredo de API, chave Geoapify e credencial de login de homologação
  não foram encontrados no ambiente autorizado desta sessão; nenhum valor de
  segredo foi inspecionado ou copiado.

### Retomada autenticada e evidências finais

- Foi provisionada exclusivamente na homologação a conta local `di03d.browser`,
  com Full Access pelo mecanismo `ERP_FULL_ACCESS_USERS`; AD e a conta
  `rv-v2.tester` permanecem inalterados. A confirmação cadastral foi concluída
  com dados fictícios. O segredo foi guardado em arquivo local protegido por
  ACL, nunca impresso ou versionado.
- O login por navegador autenticado e a consulta financeira/API retornaram
  sessão e JSON válidos. A suíte `analytics_lab/test_integrated_review_browser.cjs`
  passou **3/3**: shell/leitura, workflow de conferência (aprovação parcial,
  remoção/restauração, rateio, aprovação, PDF interno e ZIP de clientes) e
  autosave/anexo. Os downloads documentais autenticados retornaram HTTP 200 e
  Content-Type PDF/ZIP.
- A interface KM autenticada foi aberta sem envio de relatório. Com a chave
  Geoapify ausente, o autocomplete respondeu “Busca de endereço não
  configurada”; a confirmação manual foi exercitada no navegador e passou a
  `Confirmado`, sem atribuir coordenadas fictícias.
- A busca Nominatim explícita (`provider=nominatim`, modo `search`) passou pelo
  endpoint autenticado e retornou Assunção/Paraguai (HTTP 200, 1 resultado).
  O parâmetro de provedor foi ligado ao serviço existente e ganhou teste
  focado. Nominatim continua sem autocomplete por contrato.
- OSRM autenticado calculou Cascavel–Assunção (HTTP 200, **473,35 km**, geometria
  presente). O cache de geocodificação permaneceu isolado em Redis de loopback.
- `relatorios.test_geoapify`: **12/12** testes passaram em Linux, com cache
  LocMem isolado para o teste. `relatorios.test_pdf_interno_visual`: **20/20**
  passou; o E2E acima comprova adicionalmente os endpoints autenticados PDF/ZIP.
- A configuração de credenciais está em `/etc/rv-v2/rv-v2.env` (CS-HOST-INFRA),
  sem colocar valores no repositório: API usa `CLIENTES_API_ENABLED`,
  `CLIENTES_API_AUTO_AUTH_ENABLED`, `CLIENTES_API_AUTH_URL`,
  `CLIENTES_API_USERNAME` e `CLIENTES_API_PASSWORD` (ou `CLIENTES_API_TOKEN`);
  a chave de mapas usa `RV_V2_GEOAPIFY_API_KEY`. O token cache já está isolado
  em `/var/lib/rv-v2/clientes_api_token.json` e a quota Redis em
  `MAPS_REDIS_URL`.
- Continua pendente somente insumo externo autorizado: credencial de serviço
  da API de clientes e chave Geoapify. A API permanece desligada; não houve
  sincronização externa. Após provisionar esses valores no arquivo protegido,
  reiniciar apenas `rv-v2` e validar a API em dry-run/importação no PostgreSQL
  isolado e o autocomplete Geoapify pelo navegador.
- A implantação da homologação está no commit `08bcbab8518b2e40f9c83498c327ad8d18e25a6c`.
  Serviço `rv-v2` ativo; nenhuma alteração em produção.

### DI-03D.1 — Geoapify habilitada na homologação

- A configuração efetiva do ERP produtivo foi lida pelo runtime Django do
  Gunicorn, sem imprimir ou registrar o valor do segredo. O unit
  `app_relatorios.service` usa o projeto em `/opt/app_relatorios/projeto_relatorios_claude`
  e `gunicorn.conf.py`; o `python-decouple` lê o `.env` privado desse projeto.
  `GEOAPIFY_API_KEY` estava configurada e o provedor efetivo era Geoapify.
- A chave foi copiada internamente, sem alteração no ambiente produtivo, para
  `RV_V2_GEOAPIFY_API_KEY` em `/etc/rv-v2/rv-v2.env`. O arquivo manteve
  proprietário, grupo e modo; o segredo não foi exibido, versionado nem enviado
  ao navegador. `GEOAPIFY_DAILY_LIMIT=100` foi carregado pelo Django da RV-v2.
- A configuração produtiva efetiva indica limite de 2.700 chamadas/dia. Com o
  limite isolado de 100 para RV-v2, o teto configurado conjunto é 2.800/dia,
  abaixo da quota pública de 3.000 créditos/dia do plano gratuito do Geoapify.
  Isso deixa 200 créditos de margem, considerando uma chamada por crédito e
  que ambos os Redis têm contadores independentes. Fontes: [preços e quotas
  Geoapify](https://www.geoapify.com/pricing/) e [documentação da API de
  geocoding](https://apidocs.geoapify.com/docs/geocoding/). A cota compartilhada
  efetivamente contratada da conta não é observável por esta aplicação; não
  houve chamadas de teste para esgotar limites.
- Foi reiniciado somente `rv-v2`. O serviço permaneceu `active`; o
  `app_relatorios.service` permaneceu ativo com o mesmo PID (`4080970`) e
  `ActiveEnterTimestamp` (`2026-12-17 13:21:36 -03`) observado antes e depois.
- Validação em navegador autenticado na URL de homologação: autocomplete do
  Brasil HTTP 200 (5 resultados, município/UF e coordenadas presentes); repetição
  da mesma consulta HTTP 200; autocomplete internacional para Assunção/Paraguai
  HTTP 200 (1 resultado com município e coordenadas); seleção das duas sugestões
  na etapa Quilometragem mostrou `Confirmado` para origem e destino. Nenhum
  POST/PUT/PATCH/DELETE foi permitido pelo teste e nenhum relatório foi enviado.
  A key não apareceu nas URLs observadas no navegador.
- OSRM, chamado a partir dos pontos retornados pelo autocomplete, respondeu HTTP
  200 com rota de 465,93 km e geometria GeoJSON. O Redis dedicado respondeu ao
  `PING` e continha chaves após as consultas (DBSIZE 9), consistente com cache
  ativo. O endpoint repetido também foi exercitado; não foi feita inspeção de
  payload com dados pessoais além dos campos necessários à verificação.
- Tratamento de erros autenticado: autocomplete explicitamente solicitado com
  Nominatim e país não permitido retornaram HTTP 400 com erro controlado. A
  suíte focal `relatorios.test_geoapify` cobre limite diário e respostas de
  provedor/429 com HTTP simulado (**12/12** passou previamente); não foi
  provocado esgotamento real da cota. O cap de 100 foi confirmado no runtime.
- A API de clientes segue desabilitada (`CLIENTES_API_ENABLED=False`); não foi
  configurada nem chamada nesta solicitação.

### DI-03D — Sincronização da API de clientes

- A configuração efetiva usada pelo cron produtivo vem do script
  `/usr/local/bin/sincronizar_clientes_app_relatorios.sh`, que carrega
  `/etc/app_relatorios.env`; nesse contexto `CLIENTES_API_ENABLED` e
  `CLIENTES_API_AUTO_AUTH_ENABLED` estão habilitados e usuário/senha de serviço
  estão configurados. O Gunicorn produtivo tem contexto distinto: seu `.env`
  privado contém token estático expirado e autoautenticação desabilitada. A
  RV-v2 reutilizou exclusivamente as credenciais do cron, sem alterar os dois
  arquivos, o crontab, o Gunicorn ou serviços produtivos.
- Em `/etc/rv-v2/rv-v2.env`, modo `0640`, configurei as credenciais privadas,
  URL de autenticação/consulta e autoautenticação. O token produtivo não foi
  copiado. O primeiro dry-run autenticou de verdade e renovou token; a RV-v2
  passou a guardá-lo exclusivamente em
  `/var/lib/rv-v2/clientes_api_token.json`, modo `0600`, distinto do cache
  produtivo `/var/lib/app_relatorios/clientes_api_token.json`. Execuções
  seguintes reutilizaram o token cacheado, ainda válido.
- Antes de gravar, `sincronizar_clientes_api --dry-run` recebeu 565 registros
  válidos, previu 565 inclusões, 0 atualizações, 0 inativações e 0 erros. A
  verificação do payload encontrou 565 CNPJs únicos e nenhuma duplicidade por
  CNPJ; nenhum CNPJ coincidiu com os 675 cadastros existentes. Uma chamada de
  auditoria posterior ao endpoint externo sofreu timeout, mas os dois runs de
  sincronização já haviam concluído com resposta e dados consistentes.
- A primeira sincronização, sem `--dry-run`, foi executada com o Django ligado
  explicitamente a PostgreSQL `rv_v2_homol`: 565 inclusões, 0 atualizações,
  0 inativações e 0 erros. Foram 564 ativos e 1 inativo; novos registros não
  receberam tarifa contratual `valor_km`, conforme o contrato de integração.
  A segunda sincronização retornou 565 sem alteração, 0 inclusões/atualizações/
  inativações e 0 erros, confirmando idempotência.
- O fingerprint dos 675 clientes anteriores, incluindo tarifa e metadados de
  KM, observação, contato/e-mail e contagem de vínculos `RelatorioCliente`,
  permaneceu idêntico. Os 127 clientes antigos com tarifa e 181 vínculos
  históricos foram preservados. A nova consulta autorizada do cadastro retornou
  1.240 registros, e a pesquisa autenticada encontrou um dos registros
  sincronizados.
- Risco de identidade registrado: a chave de sincronização é CNPJ/CPF. No
  comparador oficial, 597 cadastros preexistentes têm um único candidato da API
  por nome, 2 têm múltiplos candidatos e 76 não têm candidato; não houve
  coincidência por CNPJ. Na direção inversa, 563 registros importados têm ao
  menos um cadastro local com o mesmo nome preferencial, 34 deles têm dois
  candidatos locais e 2 não têm candidato. Nenhum registro foi fundido ou
  removido. As linhas novas permanecem na homologação; correspondências por
  nome precisam de validação de negócio antes de associar históricos ou tarifas.
- O `rv-v2` foi reiniciado para carregar a configuração; permaneceu ativo. O
  serviço e o banco produtivos não foram reiniciados nem escritos. Nenhuma
  operação de gravação foi enviada à API externa; houve autenticação e leitura
  de clientes somente.

### Reconciliação assistida de cadastros de clientes

- Implementada migration `0068_cliente_unificacao_assistida`: marca o alias sem
  apagá-lo e registra origem, canônico, operador, justificativa, snapshots
  cadastrais e de KM anteriores, referências contadas e referências movidas.
  O admin mostra aliases e oferece histórico de unificações estritamente
  somente leitura.
- A prévia considera CNPJ/CPF normalizado, razão social, nome fantasia, nome,
  município/UF, endereço, telefone, tarifa KM e multiplicidade de candidatos.
  Nenhuma correspondência é fundida automaticamente. Confirmação requer
  permissão de gestão de clientes e configuração de tarifa KM, justificativa,
  a palavra `UNIFICAR` e uma prévia atual sem conflitos. Divergência de
  documento/tarifa ou colisão de chave única bloqueia a operação para decisão
  explícita.
- O ID escolhido como canônico é mantido; a ficha cadastral canônica recebe os
  campos da API. Tarifa e metadados locais prevalecem e não são somados nem
  substituídos. Todas as FKs ao cliente são transferidas atomicamente; aliases
  já relacionados são achatados para o canônico. Snapshots financeiros e
  payloads documentais não são atualizados nem recalculados. O cadastro alias
  permanece inativo, consultável e protegido contra edição/exclusão na tela
  operacional.
- Seletores de novos relatórios, clientes empresariais e pendências de tarifa
  excluem aliases; vínculos históricos continuam consultáveis. A sincronização
  futura resolve primeiro o documento API auditado e atualiza o canônico,
  preservando os campos financeiros locais em vez de recriar a duplicidade.
- Validação isolada SQLite: 6 testes de unificação e preservação, 16 testes de
  autenticação/sincronização da API e 2 testes HTTP do diretório/reconciliação
  (24/24); `manage.py check` sem erros; `makemigrations --check --dry-run`
  sem alterações pendentes. Nenhuma fusão produtiva executada.
- Diagnóstico produtivo somente leitura (`SET TRANSACTION READ ONLY`): 675
  clientes (565 API, 110 locais); 80 pares candidatos pelo mesmo limiar da
  prévia: 1 confirmado por documento normalizado, 37 prováveis, 41 ambíguos e
  1 conflitante. A categoria provável ainda requer confirmação humana; nome
  igual não foi tratado como prova. Os 80 candidatos têm tarifa legada e/ou
  referências, mas a contagem de relações inclui tabelas filhas, não equivale
  a quantidade de relatórios.
- Evidências prioritárias: Bononi API ID 293 e local ID 666 têm CNPJ
  normalizado idêntico; o local mantém tarifa R$ 1,85/km e 38 referências
  relacionais (incluindo 4 RVs e seus vínculos de despesa/KM). Italianinha API
  ID 189 e local ID 49 não compartilham CNPJ cadastrado na ficha local; o
  nome/razão social coincide, a tarifa legada é R$ 1,85/km e há 7 vínculos
  diretos a RVs (330, 271, 259, 197, 160, 128 e 87), portanto é provável, não
  confirmado. O cadastro local também possui vínculos de despesas, rateios e
  trechos; nenhum foi alterado.
- Conflito: Pico API ID 643 vs local ID 72 apresenta tarifa R$ 1,85/km vs
  R$ 1,38/km; o cadastro API possui referências. Há ainda um terceiro candidato
  de mesmo nome (local ID 71, R$ 1,85/km), portanto a identidade também exige
  análise. Ambiguidade representativa: Siviero API IDs 657/165/555 para local
  ID 83, que tem tarifa R$ 1,85/km e referências; os registros API distinguem
  localidades e não devem ser colapsados pelo nome-base.
- Homologação: antes da migration `0068_cliente_unificacao_assistida` foi
  criado backup PostgreSQL custom-format em
  `/opt/rv-v2/backups/client-reconciliation-20261222T132643Z/rv_v2_homol.dump`
  (3.614.843 bytes; `pg_restore --list` validado). Código e migration foram
  aplicados somente ao banco `rv_v2_homol`; `manage.py check` passou, a rota de
  login e o asset de Clientes responderam HTTP 200 e o SHA-256 do módulo servido
  coincidiu com o local. Serviço reiniciado: somente `rv-v2`.
- A prévia de homologação contém 160 pares candidatos. A interface antiga
  limitava silenciosamente o retorno aos primeiros 100; o serviço agora retorna
  a lista completa por padrão e mantém truncamento apenas quando o chamador
  solicita `limite` explicitamente. A classificação do conjunto homol foi
  159 ambíguos e 1 conflitante; nenhum foi confirmado automaticamente.
  Prévia pode ser lida pela permissão de gestão de clientes; tarifas e
  observações financeiras são omitidas sem a permissão de configurar KM. A
  ação de fusão também exige essa permissão. Aliases são bloqueados também na
  escrita direta da API, não apenas pela UI. A migration não foi aplicada à
  produção.

### Fechamento da reconciliação assistida em homologação

- Backup PostgreSQL custom-format validado antes das unificações em
  `/opt/rv-v2/backups/client-reconciliation-20261222T132643Z/rv_v2_homol_pre_merge.dump`.
  Antes da sincronização autenticada também foi criado um ponto de recuperação
  em `/opt/rv-v2/backups/client-reconciliation-20261222T132643Z/pre-sync-uDef5YtW/rv_v2_homol_pre_sync.dump`
  (3.624.545 bytes, modo 0600, `pg_restore --list` validado).
- Confirmadas e executadas **somente em `rv_v2_homol`** quatro unificações
  assistidas: Italianinha API 189 e 814 -> canônico 49; Bononi API 293 e 888
  -> canônico 666. As decisões foram registradas em quatro auditorias, com
  justificativa e snapshots dos dois cadastros. IDs 49 e 666 foram mantidos por
  possuírem o histórico dos relatórios. Os quatro aliases estão inativos,
  apontam ao canônico e não conservam CNPJ próprio; os canônicos receberam os
  dados cadastrais da API e mantiveram a tarifa local de R$ 1,85/km.
- A prévia anterior à confirmação mostrou zero referências nos quatro registros
  de origem. O exame posterior de todos os campos FK para `Cliente` também
  encontrou **zero referências residuais** aos aliases. Assim, nenhum vínculo
  de relatório, despesa, rateio ou trecho precisou ser transferido nesta base;
  o histórico já estava preso aos IDs canônicos. O vínculo auditável entre
  cada alias e canônico permanece.
- Os IDs 49 e 666 aparecem no catálogo do formulário para novos relatórios;
  os aliases 189, 814, 293 e 888 não aparecem. A consulta dos dez relatórios
  históricos vinculados aos canônicos permaneceu acessível (HTTP 200), com os
  valores solicitados/aprovados/removidos iguais aos snapshots. Os dez
  checksums de snapshot foram conferidos antes/depois e permaneceram idênticos:
  RVs 108, 116, 128, 136, 157, 178, 179, 198, 205 e 216. Os totais financeiros
  não foram recalculados nem alterados.
- Os 20 documentos dos mesmos dez relatórios (PDF interno e PDF individual por
  cliente) foram novamente gerados pelo navegador autenticado, todos com HTTP
  200 e `application/pdf`. A comparação financeira se baseia nos snapshots
  imutáveis e nos totais acima; o SHA-256 binário dos PDFs emitidos em momentos
  distintos varia, pois a emissão inclui metadados de geração. Não foi
  interpretada como mudança financeira. Nenhum PDF/snapshot histórico foi
  sobrescrito no banco.
- A sincronização autenticada da API foi executada com configuração privada e
  apontamento confirmado para `rv_v2_homol`; não houve gravação na API externa.
  Dry-run: 566 recebidos, 565 sem alteração, 1 novo cadastro não relacionado
  aos documentos auditados, 0 atualizações/inativações/erros. A execução
  autorizada criou esse único cadastro externo, sem valor de KM, sem recriar
  nenhum alias. A segunda execução retornou 566 sem alteração, 0 inclusões e
  0 erros. Os dois documentos auditados continuam resolvendo para os canônicos
  49 e 666.
- Após as quatro unificações, restaram 156 candidatos: 155 ambíguos e 1
  conflitante. O candidato conflitante Pico e as correspondências ambíguas,
  incluindo Siviero, foram preservados sem fusão automática.
- Nenhuma configuração, conta, registro, snapshot, migration ou serviço da
  produção foi alterado. `rv-v2` permaneceu isolado; o backup pré-unificação
  está disponível para recuperação, se necessária.

## Limpeza de artefatos dos testes E2E

Identificados por motivo, descrição de despesa e histórico: 324–335, gerados
por test_integrated_review_browser.cjs com marcador Browser DI-03C; e fixtures
documentados 306 (TESTE-306-246-H, validação DI-03C.1) e 309
(TESTE-309-247-H, integração de teste). O dump completo rv_v2_homol foi
validado em /opt/rv-v2/backups/pre-e2e-cleanup-NYAjgHPd/rv_v2_homol.dump.
A limpeza transacional removeu os 14 registros e objetos filhos. A contagem
final é 151 relatórios: 134 aprovados, 11 em conferência, 1 ajuste pendente,
3 rejeitados e 2 rascunhos. Não restam marcadores nem números de teste.

A rotina limpar_relatorios_e2e exige PostgreSQL de nome exato rv_v2_homol,
é dry-run por padrão e requer --confirmar para excluir. Para os testes novos,
exige correspondência do marcador no motivo e em todas as descrições de
despesa. Os dois fixtures legados são correspondidos por número e motivo
exatos. analytics_lab/run_rv_v2_e2e.sh instala trap EXIT e executa a limpeza
mesmo em falha do runner; testes futuros usam o marcador RV-V2-E2E.
- Publicação final da reconciliação: commit
  `ee9f9d3f5bd67d14df66a87372f9929e532ad3a0`, enviado a
  `origin/codex/di-03b` e implantado em `/opt/rv-v2/app`. O arquivo
  `/opt/rv-v2/REVISION` registra o SHA completo. A migration `0068` já estava
  aplicada; `manage.py check` passou e somente o serviço isolado `rv-v2` foi
  reiniciado. Pós-deploy: serviço ativo; página autenticada do diretório de
  clientes recarregada no navegador; catálogo de novos relatórios respondeu
  HTTP 200 com os canônicos 49/666 e sem os aliases 189/814/293/888; endpoint
  protegido de PDFs redireciona anonimamente para `/rv-v2/login/`, como
  esperado. O asset servido `directory.mjs` respondeu HTTP 200 e seu SHA-256
  (`be00b373c8db38c0710e3c6632ff2daffcfad352188968bb79927e5e9b2e2bba`)
  corresponde ao arquivo publicado. A branch está limpa e sincronizada com
  `origin/codex/di-03b`.

## DI-DATA — Reconciliação integral da base isolada

Staging restaurado de um `pg_dump` consistente da origem produtiva, sem
`django_session`; nenhuma escrita foi feita na origem. As migrations existentes
foram aplicadas apenas em `rv_v2_homol_fresh`, até `relatorios.0068`.
Comparação SQL de origem e staging: 153 relatórios, 676 clientes, 126 técnicos,
671 despesas, 236 trechos, 238 rateios de trechos, 7 adiantamentos, 683 anexos
e 73 relatórios legados em ambos. Status dos RVs em ambos: 147 aprovados, 2
rejeitados, 1 em conferência, 1 ajuste pendente e 2 rascunhos.

O staging contém 48 usuários: os 47 IDs produtivos e a conta piloto local
`rv-v2.tester`. Nomes, IDs, grupos/permissões e vínculos foram preservados;
hashes de senha de origem foram inutilizados, sessões ausentes. Contas locais
autorizadas foram mantidas/provisionadas somente na homologação. Consulta LDAP
foi somente leitura: o piloto `gabriel.oliveira` existe e está ativo no AD;
contas locais de homologação não existem no AD, portanto o acesso destas segue
restrito ao login local de piloto.

Os storages foram copiados para staging isolado. SHA-256 relativo por arquivo
conferido: 885/885 comprovantes (`/home/app_relatorios_files` para
`/var/lib/rv-v2/attachments-di-data`) e 61/61 arquivos de mídia
(`/opt/app_relatorios/projeto_relatorios_claude/media` para
`/var/lib/rv-v2/media-di-data`), manifests idênticos. Foram encontrados dois
refs de anexos já ausentes na origem, ambos do legado RV 173; não foi criada
cópia fictícia. Backups da base anterior e da origem estão preservados em
`/opt/rv-v2/backups/di-data-bSDr7PHr/`.

Regressão executada na nova base: 25 testes de `analytics_lab.tests`,
`analytics_lab.test_consultation_payload` e do ZIP multi-cliente, todos OK;
`manage.py check` sem problemas. Os ZIPs reais dos RVs 244, 235 e 185 foram
abertos e comparados por SHA-256 com todos os comprovantes aplicáveis; PDFs,
pastas por cliente e arquivos passaram na verificação. Resultados: RV 244,
2 clientes e 7 comprovantes por cliente; RV 235, 1 cliente/17 comprovantes;
RV 185, 2 clientes com 5 e 7 comprovantes. Nenhum comprovante de outro cliente
foi encontrado nas pastas conferidas.

## DI-DATA — Cutover e verificação final da base integral

O staging foi promovido para a base ativa isolada `rv_v2_homol` após validar
migrations até `relatorios.0068`, contagens e arquivos. A base anterior foi
renomeada para `rv_v2_homol_before_di_data_20261222T183317Z`; dump pré-cutover,
dump de origem e cópias dos storages estão preservados em
`/opt/rv-v2/backups/di-data-bSDr7PHr/` e
`/var/lib/rv-v2/di-data-recovery-20261222T183317Z/`. Só a unidade `rv-v2` foi
reiniciada; a origem produtiva, seus serviços e banco permaneceram intactos.

Pós-cutover, a conta piloto local autenticou pelo navegador e o RV 244 mostrou
dados históricos reais, os dois clientes, os valores financeiros e os trechos
esperados. Os endpoints autenticados do PDF interno e dos dois PDFs individuais
responderam HTTP 200 (`application/pdf`); o endpoint do ZIP respondeu HTTP 200
(`application/zip`, 1.369.228 bytes). O conteúdo do ZIP foi aberto no servidor
e comparado com os comprovantes associados, incluindo hashes, isolamento por
cliente e múltiplos anexos; RVs 244, 235 e 185 passaram. O dashboard V1/V2
também foi comparado no mesmo recorte, usuário e filtros, com payloads
equivalentes após excluir somente `filter_options`, campo de navegação da V2.

Na consulta individual, a revisão foi feita no Chrome em desktop e mobile,
tema claro/escuro e `prefers-reduced-motion`. A 1440 px, a coluna de lançamentos
mede 407 px, rola internamente (conteúdo 1.748 px) e as colunas de cliente e
atendimento medem 301/354 px sem scroll interno, todas com 760 px de altura.
Em viewport de 390 px não há overflow horizontal; a coluna de lançamentos
permanece a única com `overflow-y:auto` (1.770 px de conteúdo), as demais não
rolam internamente. A navegação mostra nomes reais autorizados e o console não
apresentou erros nessa sessão.

O salvamento de despesas avulsas foi exercitado pelo navegador contra a API da
homologação. O rascunho `DA-0001` foi localizado no banco ativo, com origem,
criador, status e marcador de teste conferidos. Em transação, foi removido
somente esse registro e seus filhos; como não havia outras solicitações
corporativas na cópia, a sequência local de Alimentação foi restaurada de 2
para 1. A verificação final encontrou zero solicitações corporativas de teste.
Isso demonstra persistência real e evita consumir numeração de teste na base
isolada.

Estado implantado: `/opt/rv-v2/REVISION` aponta para
`17e220d125d99a714d54d0b0925d8b0167f8b2be`; `rv-v2` está ativo. Dois anexos
do legado RV 173 continuam ausentes na própria origem produtiva e portanto na
cópia, conforme já registrado acima; nenhum arquivo foi inventado. Os
artefatos e a conta administrativa de piloto permanecem exclusivamente na
homologação. Nenhuma migration, dado ou serviço produtivo foi alterado.

Após reprovisionar as contas locais de piloto, a consulta pós-cutover encontrou
127 técnicos: os 126 registros da cópia e um cadastro técnico exclusivo de
teste (`RV-v2 Homologation`, associado ao endereço `.invalid`). Esse cadastro
não pertence à produção. Os diretórios finais estão em
`/var/lib/rv-v2/attachments` e `/var/lib/rv-v2/media`; os diretórios com sufixo
`-di-data` são as cópias verificadas antes do cutover e ficaram sob a área de
recuperação documentada acima.
