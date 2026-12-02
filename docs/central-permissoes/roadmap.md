# Roadmap de cutover e piloto individual

## Objetivo operacional

Substituir grupos/flags como autorizacao de negocio por decisoes centralizadas, mantendo AD como fonte de identidade, autenticacao e estado ativo. Fazer rollout por usuario sem alterar o comportamento legado de quem nao esta no piloto. A Central global permanece desligada ate que as etapas abaixo sejam aprovadas.

## Estado de partida

- Producao: SHA `863b5c4561563d6ca82336165868358e41c88ccc`, 47 usuarios ativos, flag global OFF.
- Shadow consultado: 4.587 divergencias `legacy=1 central=0` e nenhum erro central encontrado no intervalo de 30 dias.
- Um override de perfil RO ja existe; nao inferir que isso representa homologacao de piloto nem alterar sua atribuicao nesta auditoria.
- O preview e global e sem relatorios/status; precisa ser enriquecido antes de servir como criterio de ativacao individual.

## Fase 0 — inventario, baseline e evidencias

1. Manter `PERMISSOES_CENTRAL_ENABLED=False`.
2. Transformar esta matriz em inventario vivo de endpoints, incluindo operacoes assicronas, importacao, anexos, PDFs, admin, CRUDs e views de lote.
3. Para cada endpoint, registrar método, objeto, decisao do backend, transicao/workflow, UI e teste negativo/positivo.
4. Expandir preview com cenarios representativos de objetos por criador, relacao tecnica, Universal, Financeiro, estado, workflow e arquivo/PDF. Rotular explicitamente as estimativas sem objeto.
5. Medir taxa de shadow por codigo, endpoint e resultado; mascarar identificadores, reduzir duplicidade de chamadas de template e definir retencao/alertas.
6. Corrigir/documentar antes do piloto os gates ainda fora do central: dashboard, CRUDs ainda legados, `RelatorioLegado`, exportacoes e jobs. `erp.acessar`, relatorios atuais e operacoes financeiras foram tratadas nas Fases 1 a 3 abaixo.

## Fase 1 — politica de selecao por usuario (implementada localmente)

Configuracao em `app_relatorios/settings/base.py`:

```ini
PERMISSOES_CENTRAL_ENABLED=False
PERMISSOES_CENTRAL_PILOT_USERS=
```

O default continua globalmente OFF e a lista default e vazia. Nenhum piloto foi ativado e nenhum `.env`/ambiente de producao foi alterado.

### Comportamento implementado

`motor_central_ativo_para(usuario)` e o unico seletor produtivo:

```text
se flag global: Central
senão, se usuario ativo/autenticado e username AD exato esta na lista: Central
senão: Legado
```

Para pilotos, a identidade e o `username` Django sincronizado do `sAMAccountName`, comparado por igualdade case-insensitive. Nao sao aceitos UPN, `DOMINIO\\usuario`, e-mail, nomes, correspondencia parcial nem parametros HTTP. A verificacao case-insensitive exige que exista somente um usuario correspondente; ambiguidades falham fechadas. A autenticacao AD permanece obrigatoria quando LDAP esta habilitado.

Flag global OFF + lista vazia preserva decisao legada. Com pilotos, somente eles usam a Central nos pontos ja integrados; remover o login da lista retorna o usuario ao legado sem invalidacao de sessao. Flag global ON seleciona Central para toda a populacao. A leitura do modo nao vem de sessao/cookie/request.

`erp.acessar` no motor Central e concedido somente por override central `PERMITIR`, perfil RO (capacidade de leitura) ou Full protegido. Grupos legados, `is_staff`, `is_superuser`, Domain Admin e `EXTRA_ADMIN_USERS` nao concedem acesso Central nem Full. O gate por grupos permanece inalterado para usuarios no motor legado. Um piloto sem `erp.acessar` central nao atravessa o middleware de entrada. A criacao de relatorios, inicialmente descrita como legada nesta fase, foi migrada para selecao por piloto na Fase 2.

### Cobertura da fase

1. `avaliar_permissao_cutover()` seleciona Central por usuario, calcula a comparacao legado/Central e nao faz fallback quando o motor selecionado falha. Para usuarios no legado, erro central permanece shadow e a decisao produtiva continua legada.
2. `usuario_tem_permissao()` usa o mesmo seletor. Wrappers de autorizacao ja integrados, inclusive financeiro, workflow 4B, KM e manutencao, herdam a selecao por usuario.
3. `queryset_relatorios_visiveis()` escolhe a mesma politica do detalhe. Context processors, contexto do usuario, Central de permissoes e `SomenteLeituraGlobalMiddleware` recebem a decisao por usuario.
4. `IdentidadeCorporativaMiddleware` continua revalidando conta/estado AD. Para piloto Central sem grupo ERP legado, a entrada so passa se `erp.acessar` estiver concedido centralmente; o backend LDAP aceita esse entitlement sem remover ou alterar grupos. Conta AD inativa/nao encontrada continua bloqueada.
5. `ERP_ACESSAR` foi adicionado a UI da Central. A UI de overrides reflete Full/RO e o bloqueio de mutacao fail-closed. Full continua definido exclusivamente por `ERP_FULL_ACCESS_USERS`; interface e replicacao impedem editar Full.
6. O log `[PERMISSOES_SHADOW]` registra apenas divergencias/erros, com `engine`, indicador `pilot`, codigo, decisoes e metadados tecnicos de objeto/status; nao registra username, e-mail ou valor de dado de negocio. Para motor Central, calcula Central primeiro e propaga falha; nao reabre a decisao legada. Para motor legado, falha Central e apenas observabilidade e a decisao legada permanece produtiva.
7. O perfil `erp.somente_leitura_global` so produz efeito produtivo para usuario selecionado no motor Central. A allowlist pessoal do middleware permanece por nome especifico de URL. Autosave nao e excecao.

### Limites e pendencias da fase

- Nao foram migradas permissões de relatorio, financeiro, cadastro, dashboard ou manutencao fora dos pontos ja integrados. Criar relatorio continua usando a regra legada de grupo/entrada.
- Com LDAP ativo e `LDAP_BLOCK_USERS_WITHOUT_ERP_GROUP=True`, um piloto sem grupos ERP pode autenticar somente se ja existir usuario/override e `erp.acessar` central concedido. Senha, estado e identidade continuam vindo do AD.
- Full Access continua usando o normalizador historico compartilhado com `ERP_FULL_ACCESS_USERS`; nao alteramos a sintaxe/identidade ja usada pela conta protegida. A allowlist de pilotos usa regra mais estrita e independente.
- A mudanca de settings exige reiniciar/recarregar os workers para ler a nova lista. Remover piloto e reverter para legado no proximo request apos reload; override e historico permanecem intactos.
- Testes locais: 36/36 passaram nas classes `PermissoesMotorPorUsuarioTests` e `CentralUsuariosPermissoesViewsTests`, incluindo autenticacao do cliente, bloqueio RO nos metodos POST/PUT/PATCH/DELETE, excecao pessoal de tour, acesso Full a Central e protecao de overrides/replicacao.
- Foram corrigidos fixtures incompletos da classe de views da Central para respeitar `CadastroObrigatorioMiddleware`; o middleware permaneceu ativo. Um teste de replicacao foi ajustado para verificar a mensagem detalhada no passo de preview e o bloqueio generico no passo de aplicacao, sem aceitar mutacao.
- Validacao ampliada: 162 testes de permissao, visibilidade, edicao/envio, financeiro 4A/4B, RO, Central administrativa, identidade AD e cadastro obrigatorio passaram (SQLite local). `manage.py check` passou sem issues; `makemigrations --check --dry-run` com `MIGRATION_MODULES={}` definido somente em memoria reportou `No changes detected`; `git diff --check` passou. Nenhuma migration foi criada.
- Os testes de identidade/cadastro com grupos esperados agora criam esses grupos em suas fixtures, pois o settings SQLite local desativa as data migrations do app. Isso evita depender de seed fora do proprio teste.

### Identidade, autenticacao e sessao

- AD continua validando senha, conta ativa, identidade e sincronizacao de grupos; Central nao autentica.
- Determinar entitlement no servidor em cada request (ou em helper request-scoped), nao em cookie/sessao controlavel pelo usuario.
- Evitar cache global de “piloto” sem invalidacao. Alteracao no ambiente requer reload dos workers e confirmacao do valor efetivo, nao limpeza de sessao como unico mecanismo.
- Full Access conserva o normalizador historico de identidade; a allowlist de pilotos e independente e usa somente o `sAMAccountName` canonico armazenado no username sincronizado, comparacao case-insensitive com unicidade obrigatoria e falha fechada em colisao.
- `ActiveDirectoryBackend` e `IdentidadeCorporativaMiddleware` agora aceitam conta sem grupo ERP mapeado somente quando a selecao de motor e Central e `erp.acessar` esta concedido. A validacao positiva do snapshot AD continua obrigatoria antes dessa excecao; override nao cria identidade, nao valida senha e nao reativa conta AD inativa.
- Sessao existente nao fixa o motor: a selecao e recalculada por request. Mudar a variavel de ambiente requer reload dos workers para atualizar a configuracao em memoria.

## Fase 2 — autorizacao de relatorios (implementada localmente)

Registro do escopo concluido na etapa 02. Naquele incremento, aprovar/rejeitar/devolver, reabrir, PDF interno e alteracoes financeiras ficaram pendentes; foram integrados na Fase 3 descrita adiante.

Motor selecionado por `motor_central_ativo_para(usuario)` nos helpers publicos; nao foram ativados pilotos nem alterados dados/configuracoes de producao.

### Integracoes concluidas

1. `relatorios.criar`: GET/POST do formulario e autosave sem relatorio existente exigem a capability no motor Central. O ramo legado continua usando o acesso ERP existente.
2. `relatorios.visualizar` e `relatorios.visualizar_alheios`: listagem/pesquisa, detalhe, consulta final, importacao de dados e acesso direto a anexos/comprovantes usam o escopo por queryset/objeto ja aprovado. Criador e a propriedade Central estrutural; tecnico responsavel, participante/equipe e beneficiario nao concedem propriedade nem visibilidade.
3. `relatorios.editar` e `relatorios.editar_alheios`: GET/POST do formulario, autosave de rascunho e remocao de anexos continuam usando o helper por objeto/status. Proprio segue estrutural; alheio exige Universal + Editar Alheios; conferencia/finalizados continuam bloqueados. NEGAR explicito de `editar` bloqueia a capacidade sem permitir que PERMITIR ultrapasse propriedade ou workflow.
4. `relatorios.enviar`: POST de status e fluxo de envio do formulario mantem dono estrutural ou, para alheio, Universal + Editar Alheios; workflow continua sendo a autoridade da transicao. NEGAR explicito de `enviar` bloqueia.
5. `relatorios.duplicar`: POST exige override PERMITIR no Central, visibilidade do original e status permitido. `AJUSTE_PENDENTE` permanece proibido; os demais limites do fluxo de duplicacao permanecem intactos.
6. `relatorios.excluir_rascunho`: POST exige override PERMITIR no Central, propriedade/editar-alheios e status RASCUNHO; Full protegido tem capacidade, mas nao ignora status. Bypass administrativo historico so e usado no ramo legado.
7. `relatorios.pdf_cliente`: PDF individual, ZIP e alias de reembolso exigem capability Central, visibilidade e status APROVADO. O link de UI usa o mesmo helper. PDF interno nao foi alterado.
8. Templates da listagem agora recebem decisoes de criar, duplicar e excluir dos mesmos helpers do backend. A Central lista as capabilities existentes pelo registry; nenhuma permissao nova ou migration foi criada.

### Politica e limites preservados

- Flag global OFF e nao pilotos continuam decididos pelo legado; o motor Central e calculado somente para shadow. Pilotos selecionados usam Central sem fallback produtivo em caso de erro.
- Owner continua sendo exclusivamente `relatorio.criado_por_id == user.pk` na politica Central. Responsavel, equipe/participantes e `tecnico_reembolso` nao se tornam equivalentes ao criador. A regra legada para nao pilotos permanece inalterada.
- `relatorios.editar` e `relatorios.enviar` continuam derivados da relacao e workflow para o criador; nao exigem override PERMITIR proprio. Um NEGAR explicito bloqueia. Em relatorio alheio, Universal + Editar Alheios e workflow sao dependencias obrigatorias.
- `relatorios.criar`, `relatorios.duplicar`, `relatorios.excluir_rascunho` e `relatorios.pdf_cliente` requerem PERMITIR explicito no Central, alem de Full protegido quando aplicavel. RO pode consultar/PDF conforme objeto/status, mas nao mutar.
- Nenhuma acao 4B/4C, PDF interno, reabertura, calculo financeiro, snapshot, KM, dados historicos ou workflow foi migrada nesta etapa.
- `RelatorioLegado` permanece com filtro por nome normalizado do tecnico/admin legado. Nao foi incluido no queryset de `RelatorioTecnico`: a semantica de propriedade e a qualidade do vinculo historico precisam de decisao/projeto separado para evitar ampliar leitura de dados legados.
- `nova-linha-despesa` e `nova-linha-km` permanecem endpoints GET de fragmentos HTML sem persistencia; o POST final e o autosave, que persistem, sao protegidos por create/edit.

## Fase 3 — autorizacao financeira (implementada localmente)

Motor aplicavel continua sendo selecionado exclusivamente por `motor_central_ativo_para(usuario)`. Nenhum piloto foi ativado e `PERMISSOES_CENTRAL_ENABLED`/configuracoes de producao nao foram alterados.

### Integracoes concluidas

1. `financeiro.acessar` permanece leitura operacional e nao concede escrita. A politica do Lote 4A de manter dados financeiros visiveis a quem pode ver o relatorio foi preservada.
2. `financeiro.alterar_valores`, `financeiro.alterar_itens` e `financeiro.alterar_rateios` agora protegem seus endpoints POST e respectivos controles do detalhe, independentemente entre si. Para objetos alheios, exige-se acesso ao relatorio pela politica central; acesso financeiro nao cria visibilidade.
3. `relatorios.aprovar`, `.rejeitar` e `.devolver_ajuste` continuam independentes, exigem tambem `financeiro.acessar` e, em relatorio alheio, visualizacao universal; workflow permanece no service como autoridade da transicao.
4. Aprovar nao concede alterar valores: a view encaminha os campos financeiros somente quando `financeiro.alterar_valores` esta permitido e `aprovar_relatorio()` repete a verificacao antes de persistir. Campos adulterados sem a capacidade sao ignorados.
5. O ramo existente `acao=aprovar` no endpoint de rateios exige adicionalmente `relatorios.mudar_status_financeiro`; essa permissao nao autoriza aprovacao/rejeicao/devolucao do relatorio nem cria transicoes.
6. `relatorios.reabrir` usa helper flag-aware e status compartilhados com `STATUS_REABRIVEIS` (aprovado/rejeitado). O endpoint continua POST e o service preserva sua validacao.
7. `relatorios.pdf_interno` exige sua capacidade, acesso financeiro, visibilidade do objeto e status aprovado/rejeitado. E leitura/exportacao e nao concede mutacao.
8. A tela separa os contextos de valores, itens, rateios, workflow, PDF e reabertura. As acoes seguem os helpers backend; a permissao financeira de leitura nao habilita controles mutaveis.
9. `financeiro.atuar` permanece apenas como codigo de compatibilidade legado e nao concede nada no motor Central. `relatorios.alterar_status_administrativo` permanece fail-closed, sem rota geral correspondente.

### Regras e verificacoes preservadas

- Nao foram alterados formulas, valores KM, politicas, rateios, beneficiarios, snapshots, dados historicos nem transicoes do workflow.
- Full Access protegido continua vindo exclusivamente de `ERP_FULL_ACCESS_USERS`; recebe capacidades conforme evaluator mas respeita objeto, status e workflow.
- Com motor legado, os wrappers usam a autorizacao anterior; para nao pilotos, o seletor mantem o comportamento legado. Shadow inclui a decisao de status nos helpers de reabertura e PDF.
- Negacao central, erro de evaluator e perfil somente leitura nao fazem fallback produtivo para grupos legados.
- O detalhe deixa de reconciliar rateios automaticamente para um usuario Central sem autorizacao de rateio; os dados continuam consultaveis.

### Endpoints financeiros efetivamente protegidos

- `/relatorios/<pk>/status/<status>/` POST: enviar (fora do escopo granular desta fase), aprovar, rejeitar e devolver usam helpers especificos e workflow.
- `/relatorios/<pk>/financeiro/valores/` POST: `financeiro.alterar_valores`.
- `/relatorios/<pk>/itens/<tipo>/<item_pk>/<acao>/` POST: `financeiro.alterar_itens`.
- `/relatorios/<pk>/rateio/<tipo>/<item_pk>/` POST JSON: `financeiro.alterar_rateios`; ramo `acao=aprovar` acrescenta `relatorios.mudar_status_financeiro`.
- `/relatorios/<pk>/reabrir/` POST: `relatorios.reabrir`.
- `/relatorios/<pk>/pdf-interno/` GET: `relatorios.pdf_interno`.

### Testes e pendencias conhecidas

- Testes adicionados cobrem acesso financeiro sem escrita, independencia entre valores/itens/rateios, POST financeiro forjado durante aprovacao, reabertura por status/capacidade, PDF interno independente, controles UI e preservacao dos 4B.
- `RelatorioLegado` segue deliberadamente fora do filtro de permissao Central de relatorios atuais; requer decisao funcional sobre propriedade/vinculos historicos antes de migrar.
- `TrechoKm.valor_km_aprovado` nao tem atualmente controle/endpoint de edicao identificado; o POST de aprovacao persiste valores aprovados de despesas, nao o valor aprovado por KM. A etapa nao criou esse comportamento nem alterou calculos de KM; se surgir operacao de escrita, devera exigir `financeiro.alterar_valores`.
- Nao foi encontrada rota geral para `relatorios.alterar_status_administrativo`; nao se deve inventar uma operacao para tornar essa capability ativa.
- PDF: testes de autorizacao podem usar mock; a geracao visual continua dependendo das bibliotecas nativas WeasyPrint no ambiente local.

## Fase 4 — Cadastros (implementada localmente)

O motor continua selecionado exclusivamente por `motor_central_ativo_para(usuario)`. Não houve alteração de configuração, piloto real, dados ou schema.

### Integracoes concluidas

1. `cadastros.clientes.gerenciar` protege a listagem, criação, edição e exclusão por meio dos helpers existentes, preservando a regra administrativa para usuários no motor legado.
2. `cadastros.tecnicos.gerenciar` protege listagem, detalhe e URLs administrativas informativas. As rotas de criar/editar/excluir técnico permanecem avisos/redirecionamentos: a origem de técnicos é AD/sincronização e nenhum CRUD novo foi criado.
3. `cadastros.adiantamentos.gerenciar` protege fila/listagem, criação, edição e exclusão. Concessões de clientes ou técnicos não implicam esta capacidade.
4. `clientes.configurar_valor_km` permanece uma capacidade própria. No Central, gerenciar cliente sem esta capacidade não permite configurar KM nem por POST forjado no formulário; os endpoints dedicados continuam protegidos pelo serviço. O ramo legado do formulário permanece compatível.
5. `cadastros.gerenciar` foi tratado como identificador de compatibilidade, não como bypass: não é grant V1 e seu evaluator central é fail-closed; grants granulares continuam independentes.
6. Menus e a lista de permissões por usuário reconhecem as capacidades granulares de técnicos e adiantamentos. A seleção de clientes/técnicos e o uso operacional de valores/adiantamentos durante relatórios não dependem de gerenciamento administrativo.

### Limites preservados

- Full Access continua protegido por `ERP_FULL_ACCESS_USERS` e recebe capacidades individuais, respeitando as validações de negócio existentes.
- Perfil RO bloqueia todas as capacidades mutáveis de cadastro, inclusive override `PERMITIR`.
- Não foram alterados tarifas, fórmula de KM, adiantamentos aplicáveis, políticas, histórico, workflow ou modelos. Nenhuma migration é necessária.
- Sincronizações de AD/clientes existentes não foram ampliadas nem transformadas em operações administrativas novas.
- Os comandos de management `sincronizar_clientes_api`, `importar_clientes`, `vincular_clientes_locais_api`, `importar_valor_km_clientes`, `sincronizar_usuarios_ad` e `importar_setores_usuarios` não recebem um usuário HTTP e permanecem fora deste seletor de capabilities; seu acesso operacional deve continuar restrito no servidor. Se forem expostos por UI/API no futuro, precisam de autorização explícita antes da execução.

### Testes e pendências

- Testes focados cobrem separação de capabilities, grants/denies, endpoints diretos, POST sem persistência, KM separado, Full, RO e preservação do formulário legado.
- O gerente de clientes sem grant KM ainda pode consultar valores KM exibidos na listagem; a capacidade `clientes.configurar_valor_km` é de mutação. Se a regra de negócio também exigir ocultar esses valores, isso requer decisão/permissão de leitura separada.
- A UI técnica continua mostrando somente leitura e a sincronização AD continua sendo o mecanismo real de manutenção de técnicos.

## Etapa 05 — dashboard, manutencao, ajuda e relatorios historicos (implementada localmente)

Motor global continua OFF e nenhum piloto real foi configurado. Sem alteracoes de model, migration, dados, producao ou calculos.

### Dashboard

- `/dashboard/` e `/dashboard/dados/` preservam a entrada pelo acesso ERP; `dashboard.global` apenas escolhe o escopo/globalidade de filtros e agrupamentos, via `usuario_pode_ver_dashboard_global()` e o selector individual.
- Os relatorios atuais continuam limitados por `queryset_relatorios_visiveis()`. Relatorios legados usam `queryset_relatorios_legados_visiveis()`. KPIs e series usam apenas os querysets visiveis; listas de filtros de cliente/tecnico tambem sao derivadas deles.
- Relatorios historicos aparecem num indicador separado e respeitam data, cliente/tecnico vinculados e visibilidade. Como `RelatorioLegado` nao tem status validado, filtro de status moderno exclui esse indicador. Nenhum status e inferido; valores financeiros historicos nao sao misturados aos totais modernos.
- `dashboard.global` nao concede Universal nem `financeiro.acessar`. Para usuarios no motor Central, os totais monetarios e series de gastos/evolucao so sao serializados quando `financeiro.acessar` permite; sem ela, as chaves/series monetarias ficam ausentes/vazias e os cards/graficos correspondentes nao sao renderizados. O comportamento dos nao pilotos segue legado. A chave de cache inclui motor, escopo de visibilidade, grupos e overrides para impedir reaproveitamento de dados apos alteracao de autorizacao.
- O botao de criacao no painel recente usa `usuario_pode_criar_relatorio`, igual ao gate backend; a capability de dashboard nao concede criacao.

### Manutencao e ajuda

- `manutencao.acessar` permite entrar na manutencao e ler logs operacionais. `manutencao.politicas` e `manutencao.emails` sao capacidades independentes, requerem tambem acesso a manutencao e protegem leitura/acoes das respectivas areas. Politicas e e-mails sao mutacao para o classificador RO; o middleware transversal segue como backstop.
- A aba de e-mails so carrega logs quando o usuario passou o gate proprio. Listagem, formularios, duplicacao, encerramento, reenvio unitario/lote e teste SMTP estao protegidos nas views; a UI omite as abas sem capability.
- Leitura da Ajuda permanece para usuarios autenticados com acesso ERP. Criar, editar, excluir e upload de imagem passam por `ajuda.editar`; imagem continua sendo leitura. O helper usado nas views e contexto foi mantido.
- O registry/UI da Central disponibiliza `dashboard.global`, `manutencao.acessar`, `manutencao.politicas`, `manutencao.emails` e `ajuda.editar`. Full protegido tem todas; perfil RO pode ler dashboard/manutencao e ajuda, mas nao opera as capabilities mutaveis.

### Relatorios historicos e identidade

- `importado_por` e auditoria da importacao, nunca propriedade do relatorio.
- Para usuario Central, a propriedade individual exige `RelatorioLegado.tecnico_vinculado`, `Tecnico.ad_username` e correspondencia case-insensitive unica com `User.username`; tambem falha fechado se houver duplicidade de tecnico ou conta. O importador preenche a FK apenas quando acha um cadastro tecnico ativo unico pelo nome. Nao se usa nome do relatorio, cliente, grupo ou participante como fallback de propriedade.
- Registros sem vinculo confiavel exigem `relatorios.visualizar_alheios` ou Full protegido. Negacao explicita de `relatorios.visualizar` prevalece antes da universalidade. Motor legado conserva sua regra original por nome/Financeiro/Admin para nao pilotos.
- Nao foram encontradas rotas proprias de PDF/exportacao/anexos de RelatorioLegado nem arquivos de comprovante no modelo. O registro nao tem status moderno validado. Historicos entram no dashboard como contagem separada; datas sem `data_inicio` nao entram no periodo filtrado.

### Testes e pendencias

- Nova classe `PermissoesEtapa05DashboardManutencaoAjudaHistoricosTests` cobre dashboard e ausencia de vazamento agregado (incluindo payload monetario sem `financeiro.acessar`), identidade historica confiavel/ambigua, Universal, negacoes, grants granulares, ajuda, RO, Full e nao piloto. A visibilidade de cada aba de manutencao acompanha sua capability especifica.
- Nenhuma migration e necessaria. A verificacao de schema deve continuar executada com migrations habilitadas.
- Validacao desta implementacao: 170 testes de regressao das etapas 01-04 e 05 passaram; classe focal da etapa 05: 9/9. `manage.py check` sem issues; `makemigrations --check --dry-run` com migrations ativadas em memoria: `No changes detected`; `git diff --check` aprovado depois da revisao final. Nenhuma migration foi gerada.
- Pendencia funcional: relatórios historicos com `tecnico_vinculado` ausente ou sem `ad_username` nao podem ser individualmente associados sem fonte de identidade mais confiavel; permanecem acessiveis apenas via Universal/Full. A etapa nao preenche ou corrige esses dados.
- O endpoint de manutencao agrupa logs diversos na aba geral; sua leitura e liberada por `manutencao.acessar`. Caso logs contenham dados que exijam segregacao adicional, isso demanda decisao de negocio posterior.

## Etapa 06 — diretorio, administracao da Central e auditoria

- GET `/usuarios/` abre com `usuarios.gerenciar` ou `permissoes.gerenciar` no motor Central. Quem tem apenas o primeiro usa o diretorio, sem consultar, filtrar ou editar overrides. O detalhe e os POSTs de override/replicacao requerem `permissoes.gerenciar`. O Full protegido continua sendo o acesso administrativo legado. Nao ha CRUD de identidade nesta Central: AD/LDAP continua responsavel pela autenticacao e sincronizacao.
- A interface apresenta HERDAR/PERMITIR/NEGAR, origem e resultado Central, motor do usuario consultado e decisao aplicada. Regras por objeto nao sao apresentadas como grants incondicionais. Capacidades derivadas de visualizar, editar e enviar preservam propriedade/workflow; PERMITIR nao cria bypass e NEGAR continua explicito. Capacidades genericas nao operacionais ficam fora da UI.
- Apenas Full pode configurar ERP, RO, capacidades administrativas e gates de escopo/prerequisitos amplos (Universal, editar alheios, acesso financeiro e acesso a manutencao), assim como as tres capacidades derivadas. Delegados so podem alterar capacidades efetivamente detidas e os escopos/dependencias correspondentes, sem editar a si mesmos ou outro administrador de permissoes. Nenhum Full pode ser fonte ou alvo de replicacao nem receber override. A recuperacao da Central depende de manter acesso a pelo menos uma conta Full protegida, ativa e testada fora da UI.
- Os modos de copiar overrides ou espelhar estados foram mantidos. A selecao e explicita, e o preview mostra adicoes, alteracoes, remocoes e itens mantidos. O token assinado expira em 15 minutos e vincula operador, fonte, destinos, selecao e estado dos overrides/historico. Na aplicacao, a transacao bloqueia as linhas dos usuarios em ordem, revalida a autoridade e calcula novamente o estado final. Alteracao concorrente exige novo preview; qualquer falha reverte todo o lote, inclusive o historico.
- Dependencias incondicionais sao validadas no estado final. Universal e requisito de operacoes sobre relatorio alheio, nao um prerequisito generico para operar em relatorio proprio. Historico guarda operador, alvo, codigo, antes/depois e data/hora; ausencia de ator em registros antigos aparece como Sistema.
- `permissoes_preview_cutover` informa o motor aplicado e compara capacidades globais operacionais sem gravar. Capacidades de objeto/status sao listadas como nao avaliadas; dependencias compostas precisam de homologacao por cenario.
- O Django Admin, comandos administrativos e acessos de infraestrutura continuam superficies separadas; nao sao concedidos pelas capacidades da Central.
- Validacao local: 33 testes focados de Central/historico e regressao de 219 testes das etapas 01 a 06 passaram em SQLite descartavel. `manage.py check`, `makemigrations --check --dry-run` com migrations habilitadas em memoria e `git diff --check` passaram. LDAP real e locks concorrentes em PostgreSQL ainda precisam de homologacao. A regressao ajustou fixtures de cadastro/e-mail e corrigiu o import ausente de `ValidationError` no formulario de politicas, sem mudar sua validacao.

## Etapa 07A: validacao consolidada e publicacao com o Legado ativo

- A flag global deve estar desligada e a lista de pilotos vazia em todos os workers. O preflight confirmou esse estado no baseline e uma conta Full protegida ativa, sem alterar grupos, credenciais, overrides ou configuracao.
- A revisao preservou o bloqueio LDAP legado quando o AD remove o grupo mapeado, a ordem do gate legado de escrita financeira, a resposta legada de PDF interno sem autorizacao e a disponibilidade do dashboard quando apenas o avaliador Central de shadow falha.
- PostgreSQL 17 descartavel, com migrations reais e conexoes independentes: o banco confirmou a espera por locks, uma edicao concorrente invalidou o preview sem gravacao parcial, duas aplicacoes concorrentes do mesmo preview so gravaram uma vez, e uma violacao de constraint no segundo destino reverteu tambem a primeira gravacao e seu historico. A classe de teste dedicada fica em `relatorios/test_permissoes_postgres.py`.
- Na regressao ampliada, 223 testes passaram; 31 erros em `PoliticaValorEscopoEmpresaTests` e `DespesaTecnicoParticipanteTests` foram reproduzidos em copia limpa do baseline. Ambos os setups usam o argumento obsoleto `Tecnico.usuario`; nenhum desses erros executa o fluxo financeiro que pretendia testar. A biblioteca nativa local do WeasyPrint segue indisponivel; isso nao apresentou falha nos testes de autorizacao.
- Publicacao: confirmar diff e origem, atualizar por fast-forward, executar Django check, verificar migrations sem aplicar, executar collectstatic, reiniciar e verificar HTTPS, LDAP, Central e Shadow. O preview atualizado deve ser comparado com o baseline apenas como simulacao: a lista de capacidades mudou e as dependentes de objeto nao sao mais contabilizadas como perdas ou ganhos.
- No deploy consolidado `0c35c11`: 47 contas ativas no Legado, 0 pilotos e 1 Full protegido. Login HTTP, Central Full e busca de diretorio LDAP responderam; checks do Django e plano de migrations sem pendencias. Preview: 46 contas com perda simulada e 2 com ganho, ante 35 e 1 no baseline; o escopo mudou, e uma conta pode aparecer nas duas contagens. Nenhuma decisao produtiva foi ativada pelo preview.
- O smoke pos-deploy identificou aumento de 131 para 257 consultas no dashboard individual, das quais 130 repetiam leituras de overrides. A correcao compartilha as leituras somente no escopo de calculo/renderizacao do dashboard; nao ha cache compartilhado entre requisicoes nem na escrita administrativa. Regressao final: 224 testes aprovados, incluindo limite de consultas e atualizacao de permissao entre requisicoes.
- Rollback de codigo: manter a flag OFF e a lista vazia, reverter os commits da etapa em main, do mais recente ao mais antigo, e publicar o revert pelo procedimento habitual; verificar SHA, servico, HTTPS e logs. Nao ha rollback de schema previsto. Nenhum piloto faz parte da etapa 07A.

## Etapa 07B: checklist de homologacao com piloto (nao iniciada)

- [ ] Aprovar a implementacao consolidada e publicar com flag global desligada e lista de pilotos vazia. Confirmar configuracao efetiva em todos os workers e testar uma conta Full protegida de recuperacao.
- [ ] Homologar autenticacao, conta inativa, revalidacao de sessao e sincronizacao de grupos com LDAP real. Nao registrar senhas ou tokens.
- [ ] Selecionar uma conta piloto nao Full. Revisar overrides e dependencias com um segundo administrador antes de inclui-la na lista.
- [ ] Executar casos positivos e negativos por categoria, incluindo URLs diretas, relatorios proprios/alheios/historicos e status distintos, RO, URLs financeiras, replicacao seletiva e lote concorrente no PostgreSQL.
- [ ] Repetir os cenarios com nao piloto e comparar contra baseline legado, inclusive entradas e sessoes existentes.
- [ ] Acompanhar latencia, queries, divergencias shadow e erros por capability; revisar preview sem objeto apenas como triagem.
- [ ] Exercitar rollback individual: retirar o login da lista piloto, recarregar todos os workers, confirmar retorno ao Legado em novo request e preservar overrides/historico. Manter flag global OFF durante a homologacao.

## Rollout de piloto (procedimento; nao iniciado)

1. Selecionar 1 usuario de baixo impacto, autenticado pelo AD e representativo do perfil que vai homologar; manter Full protegido fora da lista de pilotos comuns.
2. Preparar overrides minimos, revisados por segundo administrador; conferir dependencias e objetos do preview.
3. Comparar antes do piloto: endpoints que o usuario usa, relatorios proprios/alheios, status, PDFs e tarefas financeiras permitidas.
4. Ativar apenas a identidade piloto; verificar logs de decisao com `motor=central|legado`, code, endpoint e resultado sem expor dados pessoais desnecessarios.
5. Executar roteiro de leitura, escrita permitida, escrita negada, URL direta, POST manual, lista/detalhe, autosave, arquivo, workflow e logout/sessao.
6. Confirmar que um usuario nao piloto com os mesmos grupos recebe exatamente o comportamento legado enquanto a configuracao global segue OFF.
7. Monitorar erros de evaluator, 403/404 inesperados, shadow e suporte; manter rollback simples.

Nao agrupar decisoes diferentes sob `financeiro.atuar` ou `cadastros.gerenciar` quando ja existem capabilities independentes. Nao mover regras de workflow para o catalogo: capability determina quem pode tentar; workflow/status determina se a transicao e valida.

## Procedimento de piloto (detalhado; nao iniciado)

1. Selecionar 1 usuario de baixo impacto, autenticado pelo AD e representativo do perfil que vai homologar; manter Full protegido fora da lista de pilotos comuns.
2. Preparar overrides minimos, revisados por segundo administrador; conferir dependencias e objetos do preview.
3. Comparar antes do piloto: endpoints que o usuario usa, relatórios próprios/alheios, status, PDFs e tarefas financeiras permitidas.
4. Ativar apenas a identidade piloto; verificar logs de decisao com `motor=central|legado`, code, endpoint e resultado sem expor dados pessoais desnecessarios.
5. Executar roteiro de leitura, escrita permitida, escrita negada, URL direta, POST manual, lista/detalhe, autosave, arquivo, workflow e logout/sessao.
6. Confirmar que um usuario nao piloto com os mesmos grupos recebe exatamente o comportamento legado enquanto a configuracao global segue OFF.
7. Monitorar erros de evaluator, 403/404 inesperados, shadow e suporte; manter rollback simples.

## Rollback individual

- Retirar o login canonico da `PERMISSOES_CENTRAL_PILOT_USERS` e recarregar os workers.
- O resolver por request deve voltar imediatamente esse usuario ao motor legado, mantendo AD como identidade.
- Nao apagar overrides ou historico durante rollback; preserva evidencia e permite retomar homologacao. Overrides nao devem afetar usuarios fora do piloto enquanto o modo deles for legado.
- Verificar endpoint, queryset e UI no mesmo teste de rollback. Revogar somente o pilot flag nao e suficiente se decisao ficou armazenada em sessao/cache.

## Procedimento de ativacao individual (nao executado)

1. Revisar o `sAMAccountName` canonico sincronizado no campo `User.username`; nao usar dominio, UPN, e-mail ou nome de exibicao.
2. Preparar e revisar os overrides centrais necessarios. Para entrada no ERP, o piloto precisa de `erp.acessar=PERMITIR`, salvo Full protegido ou perfil global somente leitura; grupos antigos nao concedem essa capacidade no motor Central.
3. No ambiente da aplicacao, definir `PERMISSOES_CENTRAL_PILOT_USERS=login.canonico` (multiplos logins separados por virgula), mantendo `PERMISSOES_CENTRAL_ENABLED=False`.
4. Recarregar os workers por procedimento operacional aprovado e verificar o motor exibido/logs. A lista e consultada por requisicao, nao por parametro HTTP, cookie ou sessao.
5. Para rollback, retirar somente o login da lista e recarregar workers. Nao apagar overrides nem historico; usuarios fora da lista voltam ao legado, inclusive mantendo o mesmo login AD.

Nenhum piloto foi incluido nesta implementacao; o override RO preexistente permanece sem efeito produtivo enquanto o motor Central estiver desligado e a lista de pilotos estiver vazia.

## Gates de ativacao global

- Todos os itens da matriz com owner, reviewer e teste de autorizacao.
- Preview ampliado sem falso positivo por `objeto=None`, com perda/ganho por identidade e contexto de status.
- Sem bypass por grupo, staff, superuser ou EXTRA_ADMIN fora das excecoes explicitamente aprovadas; Full protegido testado.
- Shadow sem erro central e divergencias explicadas, nao apenas sem incidentes reportados.
- Plano de grants conferido, aprovaçao dupla e backup/rollback de configuracao.
- Validacao de filtros, caches, jobs, endpoints auxiliares e dados historicos.
- Aprovar separadamente a flag global e a retirada de grupos administrativos implicitos; sao mudancas relacionadas, mas nao a mesma acao.

## Etapa 07E.2 — auditoria e simulacao de perfis

- Auditoria registrada em [`auditoria-07e2-simulacao-20261201.md`](auditoria-07e2-simulacao-20261201.md).
- Auditoria consolidada em producao por SSH read-only: checkout `51d817ba02702848a41f10929d56deaaa1b44628`, 47 contas ativas, 0 inativas; flag global OFF; pilotos exatamente Gustavo e Maria; 2 usuarios no motor Central, 45 no Legado; 1 Full protegido (`gabriel.oliveira`).
- Kelly foi correlacionada como `kelly.padovim`; Raquel ERP e AD e `raquel.zaleski`. A identidade AD `raquel.mendes` esta desabilitada e nao possui conta/tecnico ERP correspondente. O inventario ERP encontrou uma conta superuser/staff `gabriel.postgres`, sem nome, Full protegido ou vinculo AD inequivoco; fica pendente, fora de classificacao automatica e da simulacao.
- Preview oficial somente leitura, modo exato: operacional 41 destinos, 1.148 adicoes e 1 remocao; financeiro 2 destinos, 58 adicoes; total 1.206 adicoes, 1 remocao, zero substituicoes e zero conflitos. O unico removido seria o override RO de `joao.martins`. A simulacao de objeto/status confirmou propriedade e workflow nos perfis Gustavo/Maria; detalhes e perdas por usuario estao no relatorio.
- Dois limites para 07F: o codigo replicavel nao inclui `relatorios.alterar_status_administrativo` (Maria tem NEGAR; a capacidade hoje e inoperante) nem o guarda-chuva inoperante `cadastros.gerenciar`; e o agregado `preview.alterados` no servico e sobrescrito por um conjunto, entao os deltas individuais, nao esse contador, sustentam os numeros. Corrigir/contornar antes da aplicacao em massa.
- Estado 07E.2: auditoria e simulacao concluidas, matriz aguardando aprovacao humana. Nenhuma permissao, override, grupo, configuracao, relatorio ou dado de producao foi alterado. Nao iniciar 07F ate decidir o destino/owner de `gabriel.postgres`, aprovar explicitamente a perda O-F/O-A e o override RO de Joao, registrar a excecao de codigo nao replicavel e refazer o preview imediatamente antes da aplicacao.

## Etapa 07E.3 - resolucao de pendencias da simulacao

- Auditoria read-only de `gabriel.postgres`: criada em 19/05/2026, ultimo login em 25/05/2026, ativa, staff/superuser e grupo Administrador ERP; nao e Full protegido, nao tem ligacao Tecnico/AD, override, historico central ou relatorio associado. Sem registro de criador, LogEntry, referencia em codigo/configuracao versionados ou mencao no diario retido, a finalidade/owner permanecem desconhecidos. Conta nao alterada e continua fora dos lotes ate decisao humana.
- Impacto de relatorios atuais no perfil Operacional: 25 usuarios com 94 pares de vinculo com relatorio nao criado por si, cobrindo 47 relatorios distintos (46 aprovados, 1 rascunho e nenhum outro nao finalizado). Inclui equipe, responsavel, participantes de despesa, beneficiario e adiantamentos. O rascunho 184, criado por `raquel.zaleski`, relaciona `rodrigo.bucatti` e `rodrigo.pussinini` como equipe.
- Impacto historico: 59 relatorios frios em 13 logins tem correspondencia exata pelo nome normalizado, mas nenhum tem FK `tecnico_vinculado` para essas contas operacionais. Sao candidatos a perda de acesso individual; Central exige ligacao canonica, nao infere identidade pelo texto. Um unico historico explicitamente ligado pertence a Gabriel protegido. Ha 10 usuarios em comum com o impacto atual e 3 apenas no historico, totalizando 28 pessoas distintas com algum impacto atual ou candidato historico. Exige decisao de vinculacao controlada ou perda de acesso sem grants universal.
- Override RO de Joao: `HERDAR -> PERMITIR` gravado em 24/08/2026 pelo Full Access, sem justificativa (o modelo nao armazena esse campo). Joao nao e piloto, portanto atualmente o override nao afeta producao. Replicacao exata Operacional o removeria; requer aprovacao explicita.
- Correcao local: catalogo de replicacao agora aceita `relatorios.alterar_status_administrativo` para transportar NEGAR/limpar; novo PERMITIR e rejeitado e o evaluator segue sempre falso, sem reativar fluxo administrativo descontinuado. Contador agregado `preview.alterados` separado do set local de codigos, mantendo numero serializavel e assinatura/deltas consistentes.
- Nova simulacao exata sobre snapshot read-only de producao, chamando servico oficial corrigido localmente em SQLite temporario: 41 destinos Operacional (1.148 adicoes, 0 substituicoes, 1 remocao, 204 mantidos, 0 conflitos); 2 destinos Financeiro (60 adicoes, 0 substituicoes/remocoes, 6 mantidos, 0 conflitos). Total: 43 destinos, 1.208 adicoes, 0 substituicoes, 1 remocao, 210 mantidos, 1.209 deltas. Inclui uma negacao administrativa adicional para cada destino Financeiro; Joao continua sendo a unica remocao.
- Referencia detalhada e metodos: [`auditoria-07e3-resolucao-pendencias-20261201.md`](auditoria-07e3-resolucao-pendencias-20261201.md). Nenhuma alteracao foi aplicada em producao; flag global segue OFF e pilotos seguem Gustavo/Maria.
- 07F continua bloqueada ate identificar/classificar `gabriel.postgres`, obter decisao sobre os 47 relatorios atuais e 59 candidatos historicos, aprovar a remocao do RO de Joao e executar novo preview assinado imediatamente antes da eventual aplicacao.

## Etapa 07E.4 - vinculacao de leitura, contingencia e perfil orcamentario

- Relatorio da etapa: [`auditoria-07e4-visibilidade-contingencia-joao-20261201.md`](auditoria-07e4-visibilidade-contingencia-joao-20261201.md).
- Localmente, o acesso Central a relatorio moderno passa a incluir criador, tecnico responsavel, membro da equipe, participante de despesa e beneficiario, mediante identidade canonica unica `User.username` ↔ `Tecnico.ad_username`. Nao ha correspondencia por nome. Listagem/pesquisa/dashboard usam queryset com `distinct()`; consulta direta usa o mesmo predicado. O motor Legado e inalterado.
- Vinculo de leitura nao concede edicao, envio, exclusao, duplicacao, PDF ou operacao financeira. Duplicacao e PDF de cliente exigem criador ou visualizacao universal, alem das capabilities proprias; mutacoes mantem suas verificacoes e status.
- Producao read-only tem 47 relatorios modernos/94 pares no recorte operacional (46 aprovados, 1 rascunho), cobertos por FKs. Dos 73 historicos, 59 so tem candidato nominal e nenhum FK canonico operacional; 13 nao tem candidato nominal e 1 FK existente pertence ao Full de Gabriel. Nenhuma regularizacao historica foi feita.
- O perfil proposto de Joao mantem `erp.somente_leitura_global=PERMITIR`. O RO basta para dashboard global, consulta universal e leitura financeira; para impedir exportacao, a proposta exige `NEGAR` explicito em `relatorios.pdf_cliente` e `relatorios.pdf_interno`. Overrides ainda nao foram registrados e Joao nao e piloto.
- A autenticacao local da contingencia foi preparada com `ERP_LOCAL_CONTINGENCY_USERS` vazio por default e backend restrito: somente login allowlisted, senha local valida e indisponibilidade de todos os DCs; se algum DC responder, nenhum fallback. LDAP desligado conserva `ModelBackend`. Nao houve teste desligando AD real.
- O default versionado de `ERP_FULL_ACCESS_USERS` permanece somente `CONTROL\\gabriel.oliveira`; `gabriel.postgres` deve ser adicionado explicitamente na configuracao privada de producao, sem ampliar defaults em outros ambientes. A conta contingencia esta ativa, superuser/staff e tem senha utilizavel (nenhuma senha foi lida); a allowlist de fallback local tem default vazio. Configuracao produtiva a aplicar nesta etapa: `ERP_FULL_ACCESS_USERS=CONTROL\\gabriel.oliveira,gabriel.postgres` e `ERP_LOCAL_CONTINGENCY_USERS=gabriel.postgres`, somente apos validacao do estado AD e backup.
- Matriz definitiva atualizada para 47 contas: 2 administradores protegidos; 3 Financeiro; 1 Gestor RO; 41 Operacional (Gustavo fonte + 40 destinos). Previa derivada do estado exato 07E.3: 40 Operacional (1.120 adicoes, 200 mantidos), 2 Financeiro (60 adicoes, 6 mantidos), Joao individual (2 negacoes PDF, RO mantido); total 43 destinos alteraveis, 1.182 adicoes, 0 substituicoes/remocoes, 207 mantidos, 0 conflitos. Os 2 Full estao excluidos. Esses numeros sao projecao read-only; gerar preview assinado atual imediatamente antes de qualquer 07F.
- Flag global segue OFF, pilotos seguem Gustavo/Maria. Sem permissao, override ou dado produtivo alterado; sem migration, commit, push ou deploy.
- Gates antes da 07F: aprovar configuracao Full/contingencia e executar roteiro de contingencia isolado com credencial mantida; aplicar pelo servico oficial as duas negacoes PDF propostas para Joao e homologar leitura/dashboard; decidir tratamento controlado dos 59 historicos; gerar novo preview assinado e revisar destinos. Nao usar nome textual como identidade historica.

### Revisao final da 07E.4

- A leitura por vinculo nao concede acesso ao modulo financeiro. Nos templates de detalhe e consulta final, o motor Central mostra os valores ao criador do relatorio e ao beneficiario canonico, alem de quem tem `financeiro.acessar`; assim o operacional consulta o proprio relatorio/beneficio. Um mero participante/responsavel sem permissao financeira continua sem valores de terceiros. O ramo Legado preserva a renderizacao anterior.
- Cobertura HTTP adicional confirma detalhe e consulta sem dados financeiros para participante sem a capacidade e confirma bloqueio de PDF cliente mesmo quando o vinculo permite abrir o relatorio. As capabilities de PDF continuam separadas.
- Esta revisao e somente local: nenhum piloto, override, dado ou configuracao produtiva foi alterado; flag global continua OFF e lista produtiva de pilotos continua `gustavo.cordeiro,maria.teodoro`. A projecao 07F acima nao e um preview assinado novo; a simulacao oficial deve ser gerada novamente apos aprovacao das classificacoes e imediatamente antes de qualquer aplicacao.
- Validacao: 14 testes focados 07E.4 OK e 115 testes da regressao de permissoes/identidade/workflow OK. `RelatorioTecnicoFlowTests` executou 68 casos; na base limpa eram 7 erros/9 falhas, e depois de completar as fixtures foram 1 erro/9 falhas. Seis erros por POST incompleto foram removidos atualizando apenas a fixture (formsets, municipio oficial e justificativa por cliente). O erro restante depende de `libgobject-2.0-0` ausente no Windows para WeasyPrint; as nove assertions restantes coincidem nominalmente com a base limpa e incluem expectativas antigas de redirect, serializacao, bundle PDF e calculo financeiro/KM. A expectativa de uma criacao simples foi alinhada a R$ 185,00 (despesa R$ 50 + 100 km * tarifa tecnica vigente R$ 1,35), sem alterar regra de calculo. Checks finais e publicacao da 07F seguem nesta rodada.

## Etapa 07F - publicacao e replicacao de perfis

- Diretriz aprovada: Full Access para as duas contas administrativas; Financeiro para Maria, Kelly e Raquel; perfil gestor orcamentario RO para Joao; perfil operacional para os demais 41 usuarios (Gustavo como referencia e 40 destinos). Joao fica fora da replicacao operacional.
- O global permanece `PERMISSOES_CENTRAL_ENABLED=False`; somente Gustavo e Maria permanecem pilotos. A aplicacao de overrides nesta etapa configura perfis para uso futuro, sem ativar os demais usuarios.
- Preservar os 59 relatorios historicos sem vinculo canonico, sem associacao nominal ou mudanca de dados. Consulta continua disponivel para usuarios com Universal.
- Antes de qualquer override em massa: backup direcionado das tabelas de override/historico, verificar identities/lista de alvos/Full Access, gerar preview assinado no servico oficial e interromper em caso de conflito ou delta inesperado. Aplicar transacionalmente pelo token assinado.
- Para Joao, manter RO e registrar negacoes explicitas dos PDFs cliente e interno antes de qualquer ativacao futura. Ele permanece nao piloto nesta rodada.
- A conta `gabriel.postgres` recebe Full Access privado de producao e contingencia local explicitamente allowlisted; homologacao interativa da credencial continua a cargo do responsavel. Nao compartilhar senha com ferramentas.

### Resultado da execucao 07F (01/12/2026)

- Codigo e correcoes 07E.3/07E.4 publicados em `0afeff47e8749a214bfe5a7f42cb54352c241203`. Checks locais: regressao 115/115, suite focada 07E.4 14/14, Django check, makemigrations com migrations habilitadas e `git diff --check` OK. A verificacao do fluxo amplo manteve o unico erro ambiental conhecido de WeasyPrint e nove assertions que ja falhavam no baseline limpo.
- Producao atualizada por fast-forward; check Django e migrations sem mudancas; `collectstatic` concluiu (130 arquivos ja atualizados); servicos `app_relatorios`, `nginx` e `nightowl` ativos; HTTPS `/login/` respondeu 200 e nao havia erros recentes da aplicacao.
- Configuracao efetiva: global `False`, pilotos `gustavo.cordeiro,maria.teodoro`, 47 contas ativas (2 motor Central, 45 Legado). `ERP_FULL_ACCESS_USERS` agora contem Gabriel e `gabriel.postgres`; `ERP_LOCAL_CONTINGENCY_USERS` contem somente `gabriel.postgres`. Senha local existente foi preservada e nao foi exposta nem testada interativamente.
- Backup restrito das tabelas de overrides e historico: `/var/backups/app_relatorios/permissoes-07f-20261201-023009.json`, modo 600, SHA-256 `bac445a3fd518bf35e4be28002c9b36d8096f9823660073d535d8bb91c5c66fc`. O `.env` anterior tambem foi copiado para `.env.backup-20261201-07f`, modo 600.
- Joao manteve `erp.somente_leitura_global=PERMITIR`; os servicos oficiais gravaram `relatorios.pdf_cliente=NEGAR` e `relatorios.pdf_interno=NEGAR`, com duas novas linhas de auditoria. Simulacao com Central ativa confirmou leitura ERP/Universal/dashboard/financeiro, mutacoes negadas e PDFs negados em aprovado/rejeitado.
- Preview oficial assinado, gerado novamente depois das alteracoes de Joao: 40 destinos Operacional, 2 Financeiro, 33 capacidades; 1.120 adicoes operacionais + 60 financeiras, 206 mantidas, zero substituicoes, remocoes ou conflitos. Com as duas negacoes de Joao ja aplicadas, a projecao total permanece 1.182 adicoes. Nenhum dos 42 destinos foi alterado.
- **Registro historico de 01/12, anterior a autorizacao posterior:** naquele momento a replicacao estava bloqueada pelo gate de contingencia, pois a consulta LDAP forcada encontrou ausencia em `dc01` e `dc02` estava indisponivel. O resultado agregado era indeterminado. A autorizacao posterior removeu esse gate para overrides dormentes; a secao de resultado 07F e os adendos abaixo registram a conclusao subsequente.
- Estado registrado em 01/12, antes das autorizacoes e execucoes posteriores: a etapa 07F estava parcialmente concluida; a replicacao aguardava os gates entao vigentes. Os 59 historicos sem identidade canonica, relatorios, snapshots e grupos AD nao foram tocados.

### Adendo: replicacao dormente concluida (02/12/2026)

- Conforme autorizacao posterior do responsavel, a homologacao interativa da conta local de contingencia deixou de ser gate para os overrides dormentes; continua obrigatoria antes da ativacao global.
- Foram gerados previews oficiais assinados imediatamente antes da aplicacao: 40 destinos Operacional a partir de Gustavo e 2 destinos Financeiro a partir de Maria, 33 capacidades replicaveis. Resultado: 1.180 overrides adicionados, 206 estados iguais, zero substituicoes, remocoes ou conflitos. Aplicacao pelo servico oficial, dentro de transacao atomica; nenhuma gravacao direta por SQL.
- Os 42 destinos foram validados imediatamente antes da aplicacao contra a matriz aprovada. A verificacao posterior confirmou que os 40 destinos operacionais correspondem exatamente ao estado de Gustavo e Kelly/Raquel ao de Maria, incluindo negacoes explicitas. Nenhuma permissao dos dois usuarios-fonte ou dos dois Full Access protegidos foi alterada.
- Simulacao somente leitura do motor Central nos 47 usuarios verificou 209 pares usuario/relatorio ligados por criador ou identidade tecnica canonica: os 209 foram visiveis; nos dados financeiros, 115 pares de criador/beneficiario mantiveram leitura e 94 pares de participante nao beneficiario tiveram leitura financeira negada. Zero violacoes. Foram observadas divergencias Shadow esperadas quando o vinculo canonico permite consulta que o legado nao concedia; a simulacao nao alterou o seletor persistente nem os overrides.
- Estado consolidado: 47 usuarios ativos; 41 Operacional (Gustavo + 40), 3 Financeiro (Maria, Kelly e Raquel), 1 Gestor RO (Joao) e 2 Full Access protegidos. Existem 1.242 overrides e 1.242 eventos de historico. Antes da replicacao, o estado tinha 3 registros adicionais vs. o backup, correspondentes as duas negacoes de PDF e a negacao explicita `manutencao.acessar` de Joao; a replicacao acrescentou mais 1.180 overrides e 1.180 eventos.
- Backup direcionado preservado e conferido: `/var/backups/app_relatorios/permissoes-07f-20261201-023009.json`, SHA-256 `bac445a3fd518bf35e4be28002c9b36d8096f9823660073d535d8bb91c5c66fc`. A comparacao pre-aplicacao mostrou que as linhas anteriores estavam intactas e que as unicas inclusoes anteriores ao lote eram os ajustes documentados de Joao.
- Configuracao produtiva permanece `PERMISSOES_CENTRAL_ENABLED=False` e `PERMISSOES_CENTRAL_PILOT_USERS=gustavo.cordeiro,maria.teodoro`; portanto, os novos perfis sao dormentes e nao mudam a decisao produtiva dos outros 45 usuarios, que continuam no Legado.
- Dois Full Access permanecem `gabriel.oliveira` e `gabriel.postgres`. Joao permanece com RO global e negacoes explicitas de manutencao e PDFs. Relatorios, snapshots, grupos do AD e credenciais nao foram alterados.
- Servidor em `a90c71fee4246ac36590fc57e647c9d0fd613dc2`; `app_relatorios`, `nginx` e `nightowl` ativos. Verificacao somente leitura confirmou 47 contas, 1.242 overrides/historicos, os pilotos exatos e a flag global desligada.
- Diagnostico do DC02 a partir do servidor: `dc02.control.local` nao resolve em DNS; o resolver configurado (`192.168.104.2`) respondeu NXDOMAIN, impedindo TCP/LDAP/bind. DC01 resolveu (`192.168.104.2`), aceitou conexao e bind LDAP; a consulta forcada por `gabriel.postgres` em DC01 nao encontrou a identidade. Como DC02 nao pode ser consultado, o resultado global da busca forcada continua indeterminado. Nenhuma alteracao de DNS, AD, firewall ou configuracao foi feita. A homologacao interativa de contingencia tambem continua pendente; ambos sao gates para ativacao global, nao para os overrides dormentes.
- **Estado:** replicacao dormente da 07F concluida e auditada. **Ativacao global permanece bloqueada** ate homologar a conta local de contingencia e recuperar/verificar o DC02, alem de nova decisao operacional de ativacao.

### Resultado da etapa 07G (02/12/2026)

- Por decisao do responsavel, somente `dc01.control.local` permanece como controlador efetivo. O `.env` privado foi alterado em uma unica linha: `LDAP_SERVER_URIS=ldap://dc01.control.local:389`; `LDAP_SERVER_URI` ja apontava para esse mesmo servidor. Backup restrito `.env.backup-20261202-07g` criado com modo 600; comparacao automatica confirmou que nenhuma outra linha, credencial ou parametro mudou.
- A aplicacao foi reiniciada. O runtime carregou apenas o URI do DC01; `manage.py check` passou e `healthcheck_ldap` confirmou bind do servico. `testar_ldap --usuario gabriel.postgres` tambem completou bind e consulta no DC01, retornando `Usuario nao encontrado no LDAP` (resultado esperado, exit 1 do comando por ausencia). Nenhuma senha foi solicitada ou testada.
- `gabriel.postgres` tem uma unica conta ERP, ativa, `has_usable_password=True`, e consta em `ERP_LOCAL_CONTINGENCY_USERS`; `LocalContingencyBackend` esta configurado e a conta e Full Access protegida. Portanto a contingencia local esta tecnicamente elegivel quando a consulta ao unico DC confirmar ausencia; a homologacao interativa pelo responsavel ainda e necessaria. Os usuarios comuns nao estao allowlisted e continuam autenticando exclusivamente pelo AD.
- Estado final de permissao conferido apos a replicacao: 47 usuarios ativos; 41 Operacional, 3 Financeiro, 1 Gestor RO e 2 Full Access. 1.242 overrides e 1.242 eventos de historico; perfis clonados iguais as fontes e nenhuma divergencia inexplicada. A matriz detalhada e os passos de prontidao estao em `auditoria-07g-prontidao-ativacao-global-20261202.md`.
- **Correcao da reconciliacao numerica:** o backup original contem 118 linhas serializadas: 59 overrides e 59 eventos de historico. O estado final contem 1.242 de cada tabela, logo o delta real vs. backup e 1.183 em cada: 1.180 da replicacao + 3 ajustes de Joao. O numero 62 anteriormente citado era o total intermediario de overrides apos os 3 ajustes de Joao (59 + 3), nao o delta final; a descricao anterior como “diferenca de 62 sobre o backup” estava incorreta. Nao ha delta sem explicacao.
- Aplicacao, Nginx e nightowl estao ativos; flag global continua `False` e pilotos continuam `gustavo.cordeiro,maria.teodoro`. Nenhuma permissao replicada, relatorio, snapshot, grupo ou regra financeira foi alterada nesta etapa.
- **Ativacao global ainda nao autorizada.** Pendencias obrigatorias: login interativo de contingencia pelo responsavel, revisao final do preview/Shadow, janela aprovada e aprovacao expressa para alterar a flag. A mudanca de controlador para apenas DC01 esta concluida; nao e necessario recuperar DC02.

### Resultado da etapa 08 - ativacao global (02/12/2026)

- O responsavel confirmou a homologacao interativa de contingencia e autorizou expressamente o cutover. Foi feito backup restrito do `.env` em `.env.backup-20261202-08-activation`, modo 600, SHA-256 `4c2fb11bf5588e9d9114fbac1cb328b89b62b35b652cb33cbc0ce4d18e8358ce`.
- A comparacao do arquivo confirmou uma unica alteracao: `PERMISSOES_CENTRAL_ENABLED=False` para `True`. `PERMISSOES_CENTRAL_PILOT_USERS=gustavo.cordeiro,maria.teodoro` e `LDAP_SERVER_URIS=ldap://dc01.control.local:389` foram preservados.
- `app_relatorios` reiniciado. Runtime confirmou 47/47 usuarios ativos no motor Central, zero no Legado; os dois pilotos continuam listados para rollback. Existem 1.242 overrides e 1.242 eventos de historico; os perfis clonados continuam iguais as fontes, 2 Full Access protegidos.
- Shadow pre-cutover (24h): 2.128 divergencias, zero `central_error`. 2.127 eram permissoes concedidas pelo Legado que o perfil Central aprovado restringe; 1 era concessao Central de `relatorios.reabrir` para perfil Financeiro em status reabrivel, preservando a validacao de workflow. Nenhuma divergencia inesperada bloqueou o cutover.
- Smoke tests somente de leitura: Operacional teve dashboard/lista/criacao HTTP 200, relatorio alheio 404, administracao/manutencao 403 e adiantamentos redirecionado a `/dashboard/`; a regra de edicao permite rascunho proprio, mas nega alheio e finalizado. Financeiro teve dashboard/lista/adiantamentos/detalhe de conferencia 200 e botoes Aprovar/Devolver/Rejeitar renderizados; valores/itens/rateios, workflow, reabertura e PDFs deram permissao apenas nas combinacoes configuradas de status. Joao teve dashboard/lista 200, manutencao/administracao/PDF interno 403 e nenhum controle de escrita na consulta. Gabriel Full teve Central de Usuarios e Manutencao 200; ambos Full continuam protegidos.
- As verificacoes de interface foram renderizacoes GET pelo dispatcher Django com identidades autenticadas simuladas, sem POSTs. Nao foi encontrado relatorio proprio/vinculado para Gustavo como amostra existente; a regra foi exercitada com instancia nao persistida. Os 209 pares canonicos previamente auditados continuam como evidencia de visibilidade. A contagem de relatorios permaneceu 115 antes/depois do smoke; nenhum relatorio foi alterado.
- Pos-cutover: `manage.py check` OK, LDAP healthcheck OK no unico DC, HTTPS `/login/` HTTP 200; `app_relatorios`, `nginx` e `nightowl` ativos; nenhum erro recente da aplicacao ou `central_error` observado.
- **Estado:** Central global ativa. Rollback somente de configuracao: definir `PERMISSOES_CENTRAL_ENABLED=False`, preservar a lista de pilotos, reiniciar workers e verificar 2 usuarios Central/45 Legado; manter todos os overrides e historicos.
- Auditoria detalhada: `auditoria-08-ativacao-global-20261202.md`. A flag global so deve ser revertida com decisao operacional e sem restauracao do banco.
