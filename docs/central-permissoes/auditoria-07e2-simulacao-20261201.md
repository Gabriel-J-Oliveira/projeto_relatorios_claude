# Etapa 07E.2 — Auditoria e simulacao de perfis

> **Adendo de conclusao, 01/12/2026:** a consulta de producao descrita abaixo foi reexecutada com sucesso por SSH somente leitura. As conclusoes e contagens do adendo final deste documento substituem os campos marcados como nao verificados na tentativa inicial. O inventario nao autoriza a 07F; uma conta tecnica/superusuario continua pendente de decisao humana.

**Data da verificacao:** 01/12/2026
**Estado:** inconclusiva; nao apta a autorizar a etapa 07F.
**Escopo:** somente leitura e documentacao. Nenhuma permissao, override, grupo, relatorio, configuracao ou dado de producao foi alterado.

## Resumo executivo

A classificacao de produto foi registrada, mas nao foi possivel obter uma fotografia atual do cadastro ERP nem executar a previa oficial por usuario. A conexao ao PostgreSQL configurado no ambiente local expirou antes de qualquer consulta; o SQLite local e antigo e contem apenas um usuario. Portanto, nao ha evidencias para afirmar o total atual de usuarios, suas permissoes efetivas, grupos locais, overrides, excecoes, contagens de divergencia ou quantidade de alteracoes propostas.

Os 47 usuarios ativos documentados na auditoria de 27/11/2026 sao uma observacao historica, nao o inventario atual. Nao devem ser usados como denominador da 07E.2.

O AD foi consultado em modo leitura. Os resultados identificam contas candidatas, mas sem leitura do cadastro ERP nao comprovam que sejam os mesmos registros nem que Kelly/Raquel correspondam aos logins pretendidos. Especialmente para Raquel ha duas identidades AD, uma ativa e outra desabilitada; nao se deve escolher uma automaticamente.

## Regras de classificacao aprovadas

| Perfil | Identidade/classificacao | Regra para a futura simulacao |
|---|---|---|
| Administrador | `gabriel.oliveira` | Manter integralmente o Full Access protegido e a configuracao existente; excluir de replicacao e de qualquer alteracao. |
| Financeiro | `maria.teodoro`, Kelly e Raquel, apos correlacao inequívoca ERP/AD | Usar o perfil homologado de Maria como fonte exata. |
| Operacional | Demais usuarios humanos ativos | Usar o perfil homologado de `gustavo.cordeiro`, sem preservar grants herdados apenas de grupos Legado/AD. |
| Pendente de classificacao | Contas tecnicas, servico, duplicadas ou sem identidade inequívoca | Nao classificar automaticamente como operacional; apresentar para decisao individual. |

## Evidencias e limites

### ERP e banco

- Worktree local: `C:/Users/gabriel.oliveira/Downloads/projeto_relatorios_claude`, HEAD `51d817ba02702848a41f10929d56deaaa1b44628`.
- `manage.py shell` com settings de producao nao iniciou: falta o modulo Python `ldap`. Nenhuma consulta foi executada.
- Com settings de desenvolvimento, o Django carregou, mas a conexao PostgreSQL expirou antes da consulta. Nenhuma escrita foi solicitada.
- A configuracao local de desenvolvimento mostrou `PERMISSOES_CENTRAL_ENABLED=False` e lista de pilotos vazia. Isto nao comprova a configuracao efetiva de producao.
- O `db.sqlite3` local, modificado em 12/08/2026, tem somente `auth_user` e uma linha; nao e uma fonte valida para o inventario atual.
- A documentacao anterior descreve 47 contas ativas, Central desligada e zero pilotos em 27/11. Esse retrato e historico e diverge da lista de pilotos informada para esta tarefa; prevalece a necessidade de coleta atual, nao uma inferencia.

### AD (consulta somente leitura)

Contexto observado: dominio `CONTROL`, servidor de logon `DC01`. O modulo PowerShell ActiveDirectory nao estava instalado; a consulta LDAP por `System.DirectoryServices` foi bem-sucedida.

| Nome AD retornado | Login | UPN | AD enabled | Leitura para a classificacao |
|---|---|---|---:|---|
| Kelly Cristine Padovim | `kelly.padovim` | `kelly.padovim@control.local` | Sim | Candidata de Kelly no AD; vinculo ao usuario ERP ainda nao comprovado. |
| Raquel Vanessa Mendes | `raquel.mendes` | `raquel.mendes@control.local` | Nao | Conta desabilitada; nao selecionar como Raquel financeira sem confirmacao de identidade e estado ERP. |
| Raquel Vitoria Zaleski | `raquel.zaleski` | `raquel.zaleski@control.local` | Sim | Candidata ativa de Raquel; nao selecionar automaticamente enquanto a identidade pretendida nao for confirmada no ERP. |
| Maria Gabriela Teodoro | `maria.teodoro` | `maria.teodoro@control.local` | Sim | Corresponde ao login de referencia solicitado no AD; estado/cadastro ERP atual nao consultado. |
| Gustavo Correa Cordeiro | `gustavo.cordeiro` | `gustavo.cordeiro@control.local` | Sim | Corresponde ao login de referencia solicitado no AD; estado/cadastro ERP atual nao consultado. |
| Gabriel Jose de Oliveira | `gabriel.oliveira` | `gabriel.oliveira@control.local` | Sim | Candidato a identidade protegida; o vinculo ao registro ERP/Full protegido nao foi reconfirmado nesta rodada. |

Nao foram consultados historicos de DHCP, grupos AD, ou outros atributos alem dos necessarios para a busca. A busca dirigida nao equivale a inventario completo de contas ou grupos.

## Matriz consolidada disponivel

A tabela abaixo contem todas as identidades verificadas nesta rodada, mas nao substitui a matriz completa dos usuarios ERP. O status ERP, grupos locais, motor, overrides e permissoes efetivas ficam como **nao verificados**, nao como ausencia.

| Nome | Login | Grupos atuais | Perfil proposto | Permissoes perdidas | Permissoes adquiridas | Observacoes |
|---|---|---|---|---|---|---|
| Gabriel Jose de Oliveira (AD) | `gabriel.oliveira` | Nao verificados | Administrador protegido | Nenhuma; preservar estado integral | Nenhuma | Confirmar ERP, Full Access protegido e exclusao formal da replicacao antes da 07F. |
| Maria Gabriela Teodoro (AD) | `maria.teodoro` | Nao verificados | Financeiro / referencia | Nao calculadas | Nao calculadas | Nao modificar a fonte homologada; verificar que o perfil atual continua aprovado. |
| Gustavo Correa Cordeiro (AD) | `gustavo.cordeiro` | Nao verificados | Operacional / referencia | Nao calculadas | Nao calculadas | Nao modificar a fonte homologada; verificar que o perfil atual continua aprovado. |
| Kelly Cristine Padovim (AD) | `kelly.padovim` | Nao verificados | Financeiro, condicionado a correlacao ERP | Nao calculadas | Nao calculadas | Candidato AD ativo; login canonico ERP ainda nao confirmado. |
| Raquel Vanessa Mendes (AD) | `raquel.mendes` | Nao verificados | Pendente | Nao calculadas | Nao calculadas | AD desabilitado; nao classificar automaticamente. |
| Raquel Vitoria Zaleski (AD) | `raquel.zaleski` | Nao verificados | Financeiro, condicionado a correlacao ERP | Nao calculadas | Nao calculadas | Candidata AD ativa; decisao de identidade ainda necessaria. |

## Simulacao oficial e semantica de permissao

O servico oficial em `relatorios/services/usuarios_permissoes_service.py` disponibiliza `preparar_preview_replicacao_permissoes(...)` e modos de replicacao. A 07E.2 deve usar o preview em modo exato, com Gustavo ou Maria como fonte conforme o perfil, e sem chamar `aplicar_replicacao_permissoes`.

No modo exato, estados explicitos PERMITIR/NEGAR da fonte sao copiados; codigos HERDAR removem overrides preexistentes do destino. O preview lista adicoes, substituicoes, remocoes e itens mantidos. A aplicacao posterior e transacional, revalida o preview assinado e a autoridade, mas pode recusar Full protegido, mudancas fora da delegacao ou estados que violem dependencias. A simulacao precisa registrar tais recusas; nao deve contorna-las.

O codigo/documentacao da Central indicam que grupos Legado/AD nao constituem grants no motor Central. Contudo, enquanto a Central estiver globalmente desligada ou o usuario nao for selecionado para o motor Central, o seletor pode continuar encaminhando usuarios ao Legado. Assim, nao e seguro afirmar que os privilegios de grupo deixarao de valer para todos apenas por preparar overrides: a migracao de motor e um gate separado, e qualquer ativacao deve ser planejada sem perder o acesso Full protegido.

As permissoes globais tambem nao substituem propriedade de relatorio, status/workflow, restricoes financeiras ou autorizacao por objeto. A previa por capacidades nao prova, por si so, que cada usuario manteria acesso a cada relatorio existente; a 07F deve incluir cenarios de objetos proprios/alheios, workflow e dados financeiros.

## Resultado quantitativo

| Indicador solicitado | Resultado desta rodada |
|---|---|
| Usuarios ERP ativos | Nao apurado; conexao PostgreSQL indisponivel. O numero historico 47 nao e atual. |
| Quantidade por perfil | Nao apurada. |
| Usuarios com divergencias | Nao apurado. |
| Overrides a adicionar/substituir/remover | Nao simulado; quantidade desconhecida, nao zero. |
| Contas de servico, duplicadas, inativas e excecoes | Nao inventariadas no ERP. A busca AD identificou uma conta Raquel desabilitada e duas identidades Raquel distintas. |
| Permissoes mantidas/perdidas/adquiridas por usuario | Nao calculadas sem usuarios, grupos, overrides e catalogo efetivo do banco atual. |

## Configuracao e seguranca

- Producao solicitada: `PERMISSOES_CENTRAL_ENABLED=False` e `PERMISSOES_CENTRAL_PILOT_USERS=gustavo.cordeiro,maria.teodoro`.
- Estado efetivo de producao: **nao confirmado nesta rodada**.
- Ambiente local de desenvolvimento: flag global `False`, lista de pilotos vazia; nao inferir producao a partir dele.
- Nenhuma conta foi incluida/removida de piloto; nenhum override ou grupo foi alterado.
- Arquivos de aplicacao, banco, relatorios e configuracao de producao nao foram alterados.
- Quatro arquivos `.pyc` preexistentes apareceram modificados na worktree durante as tentativas locais. Foram preservados e nao fazem parte desta entrega documental.

## Bloqueios para concluir 07E.2 e seguir a 07F

1. Disponibilizar uma rota de consulta somente leitura ao PostgreSQL atual do ERP (ou exportacao sanitizada, datada e autorizada) contendo usuarios ativos/inativos, grupos locais, estado do motor, overrides/historico e catalogo efetivo de capacidades. O acesso atual expirou e nao foi contornado.
2. Reexecutar a previa oficial exata para cada destino, separando contas humanas, servico, duplicadas e protegidas; guardar os diffs sem aplicar.
3. Confirmar no ERP os logins canonicos de Kelly e Raquel e correlaciona-los individualmente com AD. A identidade Raquel continua ambigua.
4. Revalidar que Gustavo e Maria permanecem homologados e que os respectivos estados explicitos/negacoes ainda representam os perfis aprovados.
5. Produzir avaliacao de impacto em relatorios por propriedade, workflow e financeiro para as perdas/gains do diff de capacidades.
6. Obter evidencia operacional atual da configuracao efetiva e definir, em etapa propria, como usuarios deixarao de ser encaminhados ao Legado antes de depender das restricoes do perfil Central.

**Conclusao:** NO-GO para aprovar a matriz consolidada ou iniciar a 07F. GO limitado a manter esta auditoria documental e obter uma fonte ERP atual somente leitura. Nenhuma replicacao em massa foi executada.

---

## Adendo: fotografia ERP e preview oficial read-only

### Evidencia e escopo

- Producao consultada em `nightowl-release`, checkout `/opt/app_relatorios/projeto_relatorios_claude`, SHA `51d817ba02702848a41f10929d56deaaa1b44628`; servico estava ativo.
- Configuracao efetiva confirmada: `PERMISSOES_CENTRAL_ENABLED=False` e pilotos `gustavo.cordeiro,maria.teodoro`.
- Consulta Django direta ao banco de producao e ao registry de capacidades. Foram lidos usuarios, grupos Django, overrides, historico, correspondencias por `Tecnico.ad_username` e decisoes dos motores. Nenhum dado foi escrito.
- O preview oficial `preparar_preview_replicacao_permissoes(..., modo="exato")` foi chamado para os dois conjuntos; `aplicar_replicacao_permissoes` nao foi chamado. Para avaliar o estado final da Central, os mapas de overrides-fonte foram substituidos somente em memoria durante a chamada do evaluator; nada foi persistido.
- As 47 contas ERP estao ativas; nao ha contas inativas no User model. O seletor aplica Central a 2 e Legado a 45. O unico Full protegido e `gabriel.oliveira`.
- Nao foram consultados todos os grupos AD da populacao. Para Kelly e Raquel, aproveita-se a consulta LDAP read-only dirigida documentada acima; os demais usuarios tem correspondencia unica com `Tecnico.ad_username` pelo login ERP, o que comprova o vinculo sincronizado no ERP, nao a atividade AD em tempo real de cada conta.
- Nenhum nome de usuario/login duplicado foi encontrado na tabela de usuarios. Nenhum nome de exibicao duplicado foi encontrado nessa tabela. Nao ha duplicidade de `Tecnico.ad_username` nao vazio. Ha dois registros `Tecnico` chamados Maria Gabriela Teodoro: um ativo vinculado a `maria.teodoro` e outro ativo sem `ad_username`; nao sao duas contas ERP/AD da Maria.

### Identidade financeira e contas que ficam fora da classificacao automatica

| Pessoa/conta | ERP | Evidencia de vinculo AD no ERP/consulta AD | Decisao 07E.2 |
|---|---|---|---|
| Kelly Cristine Padovim | `kelly.padovim`, ativa, grupos Financeiro/Tecnico | Tecnico ativo com `ad_username=kelly.padovim`; consulta LDAP dirigida encontrou Kelly ativa | Financeiro; correlacao inequivoca |
| Raquel Vitoria Zaleski | `raquel.zaleski`, ativa, grupos Financeiro/Tecnico | Tecnico ativo com `ad_username=raquel.zaleski`; consulta LDAP dirigida encontrou Raquel ativa | Financeiro; correlacao inequivoca |
| Raquel Vanessa Mendes | Nenhuma conta ERP com esse login | Consulta LDAP anterior encontrou `raquel.mendes` desabilitada; nenhum tecnico/usuario ERP ligado | Nao e a Raquel do registro ERP; nao incluir |
| Gabriel Jose de Oliveira | `gabriel.oliveira`, ativo; Full Access protegido | Conta protegida verificada na configuracao; grupos locais Domain Admins/Tecnico | Administrador; excluir de toda replicacao e preservar sem alteracoes |
| `gabriel.postgres` | Ativo, `is_staff=True`, `is_superuser=True`, grupo Administrador ERP; nome vazio | Sem correspondencia `Tecnico.ad_username`; nao esta em `ERP_FULL_ACCESS_USERS` | Pendente: provavel conta tecnica/admin. Nao classificar como operacional nem replicar antes de identificar owner e uso |
| `joao.martins` | Ativo, atualmente no Legado; um override `erp.somente_leitura_global=PERMITIR` | Vinculo ERP existente; nao e piloto nessa configuracao | Operacional pela regra geral aprovada. O preview exato removeria seu override RO antigo; impacto intencional, mas destacado para confirmacao na aprovacao da matriz |

A conta `gabriel.postgres` e o principal impedimento para uma replicacao em massa segura. Embora a regra geral diga “demais usuarios ativos = operacional”, a excecao explicita para contas tecnicas impede inferir seu uso. Tambem e superusuario Django, mas nao e o Full protegido; o seu acesso ao Django Admin e uma superficie separada da Central. Deve ser decidido como conta de servico, conta humana ou desativacao/retirada de uso antes de 07F.

### Perfis de permissao observados

No Legado, o calculo usa o registry efetivo e os grupos locais, nao apenas os nomes dos grupos:

| Perfil legado observado | Contagem / usuarios | Permissoes globais verdadeiras no registry |
|---|---|---|
| Tecnico apenas | 12: airessa.oldoni, alvonei.bresolin, carlos.vieira, guilherme.paulo, leticia.daros, patricia.ferreira, pollyana.ferreira, roberto.nascimento, rodrigo.pussinini, tiago.pedrao, vinicius.nascimento, wagner.copatti | `erp.acessar`, `relatorios.criar`; capabilities por objeto ainda dependem de propriedade/status |
| Financeiro/Tecnico sem Administrador ERP | 11: alexandre.bracht, bruna.brito, flavia.zanin, henrique.santos, jaciara.colvero, kelly.padovim, lucas.milani, lucas.teske, maria.teodoro, raquel.zaleski, sara.martinelli | ERP, dashboard, criar, Universal, editar alheios, financeiro e alteracoes financeiras, CRUD de clientes/tecnicos/adiantamentos, capability guarda-chuva e KM |
| Financeiro/Admin ERP/Domain Admins com grants amplos | 23, incluindo gustavo.cordeiro e `gabriel.postgres` | Perfil anterior mais manutencao/politicas/e-mail/ajuda conforme grupos e regras legadas |
| Full Access protegido | 1: gabriel.oliveira | Perfil administrativo protegido; nenhuma alteracao proposta |

As contagens acima representam assinaturas de permissoes legadas, que podem se sobrepor aos grupos locais. `Financeiro`, `Administrador ERP` e `Domain Admins` nao serao grants no perfil proposto; as reducoes descritas sao intencionais, exceto a conta tecnica pendente.

Overrides atuais: Maria 30; Gustavo 28; Joao 1; todos os demais 0. O historico de alteracoes corresponde a esses registros existentes; nenhuma alteracao foi feita nesta etapa. Maria e Gustavo continuam sendo as fontes homologadas. O perfil central atual de Maria concede dashboard, visibilidade universal, financeiro e adiantamentos, mas nega clientes/tecnicos/KM, edicao alheia, duplicacao, manutencao, ajuda e administracao. Gustavo concede ERP/criacao/duplicacao/exclusao de rascunho/PDF cliente nos limites definidos e nega dashboard, Universal, financeiro, cadastros, manutencao e administracao.

Para os demais usuarios sem override, a decisao direta do evaluator Central e negar as capabilities globais configuraveis; isso nao e o motor produtivo deles enquanto nao pilotos. `joao.martins` tem o perfil RO calculavel no Central, mas atualmente usa o Legado. `gabriel.oliveira` continua Full protegido. Na coluna de divergencias por usuario, `O-F`, `O-A` e `F` representam o resultado previsto da Central comparado com os grants globais legados; as capabilities de objeto/status sao detalhadas na simulacao abaixo. O rótulo “perfil proprio/status” significa capacidade do perfil, nao afirma ganho liquido contra o endpoint legado.

### Matriz consolidada dos 47 usuarios

Motor atual por linha: somente `gustavo.cordeiro` e `maria.teodoro` usam Central; os outros 45 registros ativos, inclusive `gabriel.oliveira` (cujo Full protegido e independente do seletor), usam Legado.

Legenda de divergencias em relacao ao Legado: `O-T` = sem perda de grants globais legados; operacao propria continua condicionada por status. `O-F` = perde `dashboard.global`, `relatorios.visualizar_alheios`, `relatorios.editar_alheios`, `financeiro.acessar`, `financeiro.alterar_valores/itens/rateios`, `cadastros.clientes/tecnicos/adiantamentos.gerenciar` e `clientes.configurar_valor_km`; os guarda-chuvas `financeiro.atuar` e `cadastros.gerenciar` deixam de ser efetivos no motor Central. `O-A` = O-F mais `manutencao.acessar/politicas/emails` e `ajuda.editar`. Perfil `F` = mantem dashboard, Universal, Financeiro, alteracoes financeiras, aprovar/rejeitar/devolver e PDFs conforme objeto/status, adiantamentos; perde CRUD de clientes/tecnicos, KM, edicao alheia e duplicacao. Kelly e Raquel passam a poder reabrir relatorios finalizados nos estados aceitos; Maria ja esta no piloto e nao e alterada. Operacional recebe os estados explicitamente configurados na fonte Gustavo, incluindo duplicacao exceto ajuste, exclusao de rascunho proprio e PDF cliente aprovado. Os textos “perfil proprio/status” e “ganhos operacionais” nas linhas significam capacidades previstas no perfil, nao necessariamente novas capacidades liquidas frente ao endpoint Legado.

| Nome | Login | Grupos locais atuais | Perfil proposto | Permissoes perdidas / adquiridas | Observacoes |
|---|---|---|---|---|---|
| Airessa Monteiro Oldoni | `airessa.oldoni` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides; legado apenas ERP/criar |
| Alexandre Paetzhold Bracht | `alexandre.bracht` | Financeiro, Tecnico | Operacional | O-F; perfil proprio/status | Sem overrides |
| Alvonei Lucas Bresolin | `alvonei.bresolin` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |
| Ana Carolina Weiler Silva | `ana.silva` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides; remocao de grants administrativos intencional |
| Anderson Roberto Favero | `anderson.favero` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides; remocao de grants administrativos intencional |
| Audrey Bazanella Rosa | `audrey.rosa` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides; remocao de grants administrativos intencional |
| Bianca Mizael Popowicz Genguini | `bianca.popowicz` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides; remocao de grants administrativos intencional |
| Bruna Luana da Cruz de Brito | `bruna.brito` | Financeiro, Tecnico | Operacional | O-F; ganhos operacionais condicionados | Sem overrides |
| Carlos Henrique Macedo | `carlos.macedo` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Carlos Henrique Goncalves dos Santos Vieira | `carlos.vieira` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |
| Fabiana China Lorenzetti Pacagnan | `fabiana.lorenzetti` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Flavia Eliza Bukieta Zanin | `flavia.zanin` | Financeiro, Tecnico | Operacional | O-F; ganhos operacionais condicionados | Sem overrides |
| Francieli Marquardt Sganderla | `francieli.sganderla` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Gabriel Jose de Oliveira | `gabriel.oliveira` | Domain Admins, Tecnico | Administrador | Nenhuma; estado preservado | Full Access protegido; fonte/destino proibido na replicacao |
| (nome vazio) | `gabriel.postgres` | Administrador ERP | Pendente tecnico | Nao simulado | Ativo, staff e superuser; sem Full protegido ou vinculo Tecnico/AD inequívoco. Nao replicar ate decisao humana |
| Guilherme Augusto de Paulo | `guilherme.paulo` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |
| Gustavo Correa Cordeiro | `gustavo.cordeiro` | Domain Admins, Tecnico | Operacional / fonte | Sem alteracao; seu Central ja e a referencia homologada | Piloto preservado |
| Gustavo Henrique Ehlke Furlanetto | `gustavo.furlanetto` | Administrador ERP, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Henrique Maikszak dos Santos | `henrique.santos` | Financeiro, Tecnico | Operacional | O-F; ganhos operacionais condicionados | Sem overrides |
| Irio Andre Moesch | `irio.moesch` | Administrador ERP, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Jaciara Franciele Colvero | `jaciara.colvero` | Financeiro, Tecnico | Operacional | O-F; ganhos operacionais condicionados | Sem overrides |
| Jeferson Antonio da Silva | `jeferson.silva` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Joao Paulo Martins Joaquim | `joao.martins` | Tecnico | Operacional | O-A; ganhos operacionais condicionados | Override RO antigo seria removido pelo modo exato; atual nao-piloto continua no Legado ate mudanca separada de motor |
| Jocenei Vebber | `jocenei.vebber` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Jonathan Angeli | `jonathan.angeli` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Jose Elias Paz Somariva | `jose.somariva` | Administrador ERP, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Kelly Cristine Padovim | `kelly.padovim` | Financeiro, Tecnico | Financeiro | F; ganha reabertura central conforme status | Conta ERP/AD correlacionada; sem overrides; 29 overrides seriam criados no preview exato |
| Leticia Rodrigues Daros | `leticia.daros` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |
| Lucas Andrei Milani | `lucas.milani` | Financeiro, Tecnico | Operacional | O-F; ganhos operacionais condicionados | Sem overrides |
| Lucas Eduardo Teske | `lucas.teske` | Financeiro, Tecnico | Operacional | O-F; ganhos operacionais condicionados | Sem overrides |
| Maria Gabriela Teodoro | `maria.teodoro` | Financeiro, Tecnico | Financeiro / fonte | Sem alteracao; seu Central e referencia homologada | Piloto preservado; um segundo cadastro Tecnico homonimo esta sem AD username |
| Patricia Maria Ferreira | `patricia.ferreira` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |
| Pedro Inacio A. De Souza Santos | `pedro.santos` | Administrador ERP, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides; reducao administrativa intencional |
| Pollyana Cristina Martins Ferreira | `pollyana.ferreira` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |
| Raiana Soboleski Deparis | `raiana.deparis` | Administrador ERP, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Raquel Vitoria Zaleski | `raquel.zaleski` | Financeiro, Tecnico | Financeiro | F; ganha reabertura central conforme status | Conta ERP/AD correlacionada; sem overrides; 29 overrides seriam criados no preview exato |
| Renan Lorenzo Librelato Santos | `renan.santos` | Domain Admins, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides; grupo Domain Admins nao sera grant no motor Central |
| Roberto Roveda do Nascimento | `roberto.nascimento` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |
| Rodrigo Carlos Bucatti | `rodrigo.bucatti` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Rodrigo Pussinini | `rodrigo.pussinini` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |
| Roseli Salete Rech Branco | `roseli.branco` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Sabrina Janning Garcia | `sabrina.garcia` | Administrador ERP, Financeiro, Tecnico | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Sara Caroline Martinelli | `sara.martinelli` | Financeiro, Tecnico | Operacional | O-F; ganhos operacionais condicionados | Sem overrides; registro Tecnico tem sobrenome adicional, mas `ad_username` coincide exatamente |
| Sidimar Hennig | `sidimar.hennig` | Administrador ERP | Operacional | O-A; ganhos operacionais condicionados | Sem overrides |
| Tiago de Oliveira Pedrao | `tiago.pedrao` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |
| Vinicius Edvin do Nascimento | `vinicius.nascimento` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |
| Wagner Copatti dos Santos | `wagner.copatti` | Tecnico | Operacional | O-T; perfil proprio/status | Sem overrides |

### Simulacao por objeto/status e divergencias

A simulacao Central com os mapas exatos dos perfis foi executada sem gravar, usando objetos sinteticos proprio/alheio nos status rascunho, ajuste, conferencia, aprovado e rejeitado. Ela prova a regra de autorizacao por objeto/status, nao enumera cada relatorio existente nem calcula quantos registros cada pessoa perderia.

- Operacional: visibilidade somente propria; editar/enviar somente proprio em rascunho/ajuste; excluir somente rascunho proprio; PDF cliente somente aprovado e visivel. Duplicacao e permitida para relatorios visiveis exceto `ajuste_pendente`; portanto tambem pode aparecer para relatorios proprios em conferencia/aprovado/rejeitado, conforme regra atual do motor.
- Financeiro: Universal e Financeiro em objetos visiveis; editar/enviar somente relatorio proprio em rascunho/ajuste, pois `relatorios.editar_alheios=NEGAR`; alterar valores/itens/rateios em estados nao finalizados; aprovar/rejeitar/devolver somente `conferencia_pendente`; reabrir e PDF interno somente aprovado/rejeitado; PDF cliente somente aprovado; adiantamentos gerenciaveis. Duplicacao permanece negada.
- Full protegido Gabriel nao foi replicado, continua com acesso integral protegido e motor aplicado Legado nesta configuracao individual.
- Overrides de grupos, Domain Admins, staff/superuser e EXTRA_ADMIN_USERS nao se tornam grants na Central. Quando o motor Central for selecionado, o perfil replicado determina o acesso conforme o registry, propriedade e workflow.
- Comparacao global vs Legado: os usuarios `O-F`/`O-A` perdem os grants herdados de grupos descritos acima; `F` perde CRUD cliente/tecnico, KM e edicao alheia/duplicacao, mas ganha a capacidade central de reabrir finalizados nos estados aceitos. As operacoes em status foram validadas separadamente para nao confundir permissao com workflow.
- Impacto em registros existentes ainda nao quantificado: no Central, propriedade operacional e `RelatorioTecnico.criado_por_id == user.pk`; ser responsavel, participante ou beneficiario nao substitui criador. Usuarios operacionais podem deixar de ver relatorios que preencham/participem mas que foram criados por outro login (por exemplo, recepcao). A 07F precisa de uma contagem read-only por usuario/relatorio e aprovacao do impacto antes de aplicar o perfil.

### Resultado do preview oficial de replicacao exata

| Lote simulado | Destinos | Overrides a criar | Substituir | Remover | Mantidos | Conflitos |
|---|---:|---:|---:|---:|---:|---:|
| Operacional, fonte Gustavo | 41 (Gustavo fonte preservado) | 1.148 | 0 | 1 | 163 | 0 |
| Financeiro, fonte Maria | 2 (Kelly e Raquel) | 58 | 0 | 0 | 6 | 0 |
| Total de destinos simulados | 43 | 1.206 | 0 | 1 | 169 | 0 |

O unico override removido e `joao.martins: erp.somente_leitura_global=PERMITIR`, porque Gustavo herda esse codigo. Essa remocao e parte do perfil exato operacional, mas deve ficar visivel na aprovacao e no preview da 07F. Nao ha overrides atuais em Kelly/Raquel; por isso suas 29 linhas aplicaveis seriam adicoes por pessoa.

**Limitacao do catalogo de replicacao:** `CODIGOS_CENTRAL_USUARIOS_V1` nao inclui `relatorios.alterar_status_administrativo` nem o guarda-chuva inoperante `cadastros.gerenciar`. Maria tem `relatorios.alterar_status_administrativo=NEGAR`, mas essa linha nao e replicada. Hoje a capability administrativa retorna falso no motor Central, portanto nao surge concessao efetiva; ainda assim, a replicacao nao e copia literal das 30 linhas da Maria. Antes da 07F deve-se registrar explicitamente a excecao ou ampliar a selecao pelo servico oficial depois de revisar o catalogo, sem replicar capacidades guarda-chuva inoperantes.

**Limitacao do resumo do preview:** na implementacao atual, `preparar_preview_replicacao_permissoes` reutiliza a variavel `alterados` como conjunto local de codigos; o campo agregado `preview.alterados` deixa de ser contador. Os deltas individuais por destino foram lidos e contados diretamente, e sao a base dos numeros acima. Corrigir ou contornar esse resumo antes de usar contadores agregados da interface na 07F.

### Resultado quantitativo e decisao

| Indicador | Resultado atual |
|---|---:|
| Usuarios ERP ativos / inativos | 47 / 0 |
| Administrador protegido | 1 |
| Financeiro (inclui Maria fonte) | 3 |
| Operacional (inclui Gustavo fonte) | 42 |
| Conta tecnica/superuser pendente | 1 (`gabriel.postgres`) |
| Pilotos atuais / motor Central / motor Legado | 2 / 2 / 45 |
| Humanos com diferenca global entre Legado e perfil proposto | 33 aproximadamente: 30 operacionais com grants amplos herdados e 3 financeiros com restricoes administrativas; granularidade por objeto/status continua condicionada |
| Overrides na replicacao exata simulada | 1.206 adicoes, 0 substituicoes, 1 remocao |
| Conflitos no preview oficial | 0 nos 43 destinos simulados |

**Decisao:** auditoria e simulacao 07E.2 concluidas, sem alteracao de producao. A matriz continua **aguardando aprovacao** antes da 07F. O inicio da 07F deve ficar bloqueado ate: (1) definir o destino/owner de `gabriel.postgres`; (2) aprovar explicitamente a retirada do RO antigo de Joao e as perdas O-F/O-A/F descritas; (3) decidir como registrar a negacao administrativa da Maria que nao integra a lista replicavel; (4) corrigir/contornar o contador agregado defeituoso; (5) executar de novo o preview imediatamente antes de qualquer aplicacao, pois a assinatura e estado podem mudar. Configuracao de producao permaneceu global OFF e pilotos somente Gustavo/Maria.
