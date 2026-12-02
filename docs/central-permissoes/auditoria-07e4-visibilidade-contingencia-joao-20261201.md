# Etapa 07E.4 - visibilidade vinculada, contingencia e perfil orcamentario

**Data:** 01/12/2026
**Base de producao consultada:** `7283c6285ddca33932d2a94c15e0f7b136f00dac`
**Escopo:** alteracoes e testes locais; consultas produtivas exclusivamente de leitura. Nenhuma permissao, conta, senha, grupo, configuracao, relatorio ou dado foi alterado em producao. A flag global permanece `False`; pilotos permanecem Gustavo e Maria.

## 1. Visibilidade de relatorios atuais

O motor Central agora considera visivel um relatorio para seu criador ou para o tecnico canonicamente ligado como responsavel, membro da equipe, participante de despesa ou beneficiario. O vinculo de identidade exige correspondencia unica e case-insensitive entre `User.username` e `Tecnico.ad_username`; nomes, e-mail, campos livres e JSON historico nao estabelecem identidade. A propriedade `criado_por` nao e alterada.

A regra foi aplicada tanto a verificacao por objeto quanto ao queryset compartilhado por listagem, pesquisa, consulta e dashboard. O queryset usa joins por FKs e `distinct()` para nao duplicar relatorios com varios papeis. `relatorios.visualizar=NEGAR` continua bloqueando a consulta. A politica so opera quando `motor_central_ativo_para(usuario)` escolhe Central; o ramo Legado nao foi modificado.

Vinculo operacional concede somente consulta. Edicao, envio e exclusao continuam exigindo propriedade ou a capacidade de editar alheios, alem de status/workflow. Duplicacao e PDF do cliente foram deliberadamente limitados a criador ou visualizacao universal, alem de suas capacidades e estados: a nova visibilidade de participante nao os libera. Acesso financeiro e PDFs continuam exigindo suas capabilities independentes. A relacao, sozinha, nao concede escrita financeira.

### Validacao produtiva read-only dos 47 relatorios do recorte anterior

O banco foi consultado de novo por SSH sem gravacao. O recorte de usuarios operacionais, excluindo o criador de cada relatorio, continua cobrindo:

| Medida | Atual |
|---|---:|
| Relatorios modernos distintos com vinculo externo ao criador | 47 |
| Pares usuario-relatorio | 94 |
| Usuarios com ao menos um par | 25 |
| Aprovados | 46 |
| Rascunhos | 1 |
| Outros status nao finalizados | 0 |
| Relatorios por vinculo de equipe | 42 |
| Relatorios por tecnico responsavel | 21 |
| Relatorios por participante de despesa | 7 |
| Relatorios por beneficiario | 0 |

Os numeros por papel se sobrepoem. Os 47 relatorios permanecem legiveis a seus 94 pares por FKs atuais e identidade canonica, sem ampliar propriedade. A contagem de participantes de despesa read-only (7) e inferior a fotografia da auditoria anterior (26); equipe/responsavel completam a cobertura do recorte. O unico rascunho permanece nao finalizado; nenhuma acao mutavel foi executada.

O inventario geral da mesma consulta tem 115 relatorios modernos, 133 pares e 51 relatorios distintos vinculados a 42 contas ativas. Esses totais incluem perfis fora do recorte operacional e nao substituem a metrica aprovada dos 47/94.

## 2. Registros historicos

O banco tem 73 `RelatorioLegado`, todos historicos frios. Um possui `tecnico_vinculado` explicito, mas e de Gabriel, protegido; portanto nenhum dos candidatos do perfil operacional tem FK canonica confirmada. Os 59 registros que coincidem com nomes normalizados de tecnicos sao **candidatos, nao vinculos comprovados**. Os 13 restantes nao possuem essa correspondencia nominal. Coincidencia de nome nao sera convertida em permissao.

| Classe para os 59/73 registros | Quantidade | Tratamento |
|---|---:|---|
| Vinculos confirmaveis com contas operacionais | 0 | Nenhum dos candidatos tem FK canonica para tecnico operacional. |
| Candidatos por nome, insuficientes/ambiguos para identidade | 59 | Revisao individual; obter fonte externa verificavel ou aprovacao documentada para associacao controlada. |
| Sem candidato nominal identificado | 13 | Permanecer sem acesso individual ate surgir evidencia confiavel. |
| FK historica explicita fora do perfil operacional | 1 | Ja ligada ao tecnico de Gabriel; nao alterar. |

Nao foram alterados relatorios, snapshots ou FKs historicas. A visibilidade universal continuara sendo a alternativa para estes historicos ate que haja regularizacao canonica aprovada.

## 3. Administradores protegidos e contingencia AD

Consulta produtiva de leitura: ambas as contas existem de forma unica e estao ativas; `gabriel.postgres` e staff/superuser e possui senha local utilizavel (somente o booleano foi consultado; nenhuma credencial foi lida). A conta principal `gabriel.oliveira` usa identidade corporativa e nao tem senha local utilizavel. A configuracao efetiva de producao ainda protege somente Gabriel; `gabriel.postgres` ainda nao esta em `ERP_FULL_ACCESS_USERS`. A conta de contingencia nao tem overrides. A finalidade foi declarada pelo responsavel e nao altera o registro historico da auditoria 07E.3.

O codigo local prepara o mecanismo oficial de Full Access e o backend local de contingencia, mas nao altera a configuracao efetiva no servidor. A configuracao a aplicar **somente apos aprovacao** e:

```ini
ERP_FULL_ACCESS_USERS=CONTROL\\gabriel.oliveira,gabriel.postgres
ERP_LOCAL_CONTINGENCY_USERS=gabriel.postgres
```

`ERP_LOCAL_CONTINGENCY_USERS` tem default vazio. Com LDAP ativo, o backend local aceita somente login canonico explicitamente allowlisted, com conta Django ativa e senha local correta, e apenas quando todos os DCs configurados falharam por timeout/conexao. Se qualquer DC responder (inclusive recusar credenciais), nao ha fallback local. Ausencia da biblioteca LDAP, usuario AD inexistente/inativo ou erros nao classificados como indisponibilidade tambem nao habilitam contingencia. Quando LDAP esta desligado, o backend mantem o `ModelBackend` normal. Nenhuma senha foi solicitada, redefinida, escrita em log ou usada na validacao.

A inclusao de `gabriel.postgres` na lista oficial `ERP_FULL_ACCESS_USERS` excluira a conta da interface e das operacoes de replicacao porque o servico rejeita qualquer destino Full protegido. A mesma identidade precisa estar explicitamente no ambiente de producao antes de uma ativacao global; esta etapa nao fez essa alteracao. O default do codigo inclui as duas identidades para ambientes sem override de ambiente, mas isso nao substitui a atualizacao explicitamente aprovada do `.env` de producao.

## 4. Joao Martins - gestor orcamentario RO

Estado produtivo lido: conta ativa, sem Full Access e sem vinculo a piloto; um override `erp.somente_leitura_global=PERMITIR`, ja documentado na 07E.3, permanece intacto. O motor efetivo continua Legado enquanto ele nao for piloto e a flag global estiver desligada.

No motor Central, o override RO sozinho concede leitura de ERP, dashboard global, relatorios alheios e acesso de leitura financeiro; o status/workflow nao limita a consulta. Ele bloqueia capabilities classificadas como mutacao, inclusive quando uma delas tiver override `PERMITIR`. Para o perfil orcamentario solicitado, a proposta e manter o RO e adicionar `NEGAR` para `relatorios.pdf_cliente` e `relatorios.pdf_interno`; PDFs sao capabilities independentes e o RO, por si, trataria essas exports como leitura. Assim, Joao ve valores financeiros na consulta/dashboard sem ganhar exportacao, administracao financeira ou escrita. Nao ha necessidade de grant individual adicional para `dashboard.global`, `relatorios.visualizar_alheios` ou `financeiro.acessar` no evaluator atual enquanto o RO estiver ativo.

Perfil proposto, sem overrides novos gravados: `PERMITIR erp.somente_leitura_global` (override existente), que deriva `erp.acessar`, `relatorios.visualizar`, `relatorios.visualizar_alheios`, `dashboard.global` e `financeiro.acessar` somente para leitura, sujeito aos checks normais do objeto. Propor `NEGAR relatorios.pdf_cliente` e `NEGAR relatorios.pdf_interno` para retirar exportacao. Nao conceder `relatorios.aprovar`, `rejeitar`, `devolver_ajuste`, `reabrir`, `financeiro.alterar_*`, cadastros, manutencao ou administracao. A capacidade `dashboard.global` apenas amplia o escopo de consulta; nao habilita mutacoes financeiras. Como RO e mais abrangente para capabilities de leitura, os dois DENY de PDF sao pre-requisito antes de selecionar Joao no motor Central.

Nao foram gravados os dois overrides PDF nem alterado o piloto de Joao. A proposta requer registro posterior pelo servico oficial, com ator administrativo e historico, apos aprovacao.

## 5. Classificacao e preview 07E.4

| Perfil | Contas | Fontes/destinos |
|---|---:|---|
| Administradores protegidos | 2 | `gabriel.oliveira`, `gabriel.postgres`; nao replicar. |
| Financeiro | 3 | Maria fonte; Kelly e Raquel destinos. |
| Gestor orcamentario RO | 1 | Joao tratado individualmente; nao copiar perfil operacional. |
| Operacional | 41 | Gustavo fonte; outros 40 destinos. |

Os estados das fontes foram relidos no banco. Gustavo tem 28 overrides (perfil homologado), Maria 30, Joao 1 (RO), Kelly/Raquel nenhum. Os pilotos permanecem os dois sources e nao sao destinos.

O calculo abaixo e uma nova consulta read-only ao estado atual de producao. Como o checkout implantado ainda contem o defeito 07E.3 no contador, os modulos locais corrigidos foram carregados apenas na memoria de um processo Django descartavel (`python -B`, `PYTHONDONTWRITEBYTECODE=1`); nenhum arquivo remoto foi alterado. O servico oficial `preparar_preview_replicacao_permissoes(..., modo="exato")` foi executado contra os overrides atuais para os 40 destinos operacionais e os 2 financeiros, com os 33 codigos corrigidos. Nao foi chamado `aplicar_replicacao_permissoes`; nenhum token assinado foi emitido ou armazenado. Para Joao, os dois estados `NEGAR` foram submetidos separadamente a `validar_alteracao_override`, sem persistencia.

| Lote proposto | Destinos | Adicoes | Substituicoes | Remocoes | Mantidos | Conflitos |
|---|---:|---:|---:|---:|---:|---:|
| Operacional exato (Joao excluido) | 40 | 1.120 | 0 | 0 | 200 | 0 |
| Financeiro exato (Kelly e Raquel) | 2 | 60 | 0 | 0 | 6 | 0 |
| Joao: manter RO e negar os dois PDFs | 1 | 2 | 0 | 0 | 1 | 0 |
| Administradores protegidos (excluidos) | 0 | 0 | 0 | 0 | 0 | 0 |
| **Total de destinos de alteracao** | **43** | **1.182** | **0** | **0** | **207** | **0** |

Resultado da chamada read-only atual: 47 contas ativas; flag global `False`; pilotos `gustavo.cordeiro,maria.teodoro`; 1 das 2 contas Gabriel consta no Full Access efetivo de producao; `gabriel.postgres` foi excluido explicitamente dos destinos. O preview operacional retornou 40 destinos/33 codigos, 1.120 adicoes, 200 mantidos, zero substituicoes, remocoes ou conflitos. O financeiro retornou 2 destinos/33 codigos, 60 adicoes, 6 mantidos e zero substituicoes, remocoes ou conflitos. A validacao oficial aceitou as duas negacoes de PDF propostas para Joao e confirmou seu override RO existente. O total de 1.182 adicoes/207 mantidos inclui essas duas mudancas individuais ainda nao gravadas.

Ha **43 alvos que receberiam alteracoes** (40 + 2 + Joao); as duas contas protegidas foram verificadas e excluidas, nao sao destinos. A projecao operacional 1.120/200 subtrai a linha anterior de Joao (28 grants, quatro codigos mantidos e uma remocao do RO); sua nova linha individual adiciona duas negacoes e mantem o RO. O total de alteracoes projetadas e 1.182; os administradores nao estao incluidos no denominador de alvos alteraveis.

**Status do preview:** trata-se de uma chamada atual do servico oficial de calculo sobre os dados produtivos, executada com os modulos locais corrigidos somente em memoria. Nao foi criado token assinado de aplicacao, nem houve gravacao. O checkout remoto continua em `7283c6285ddca33932d2a94c15e0f7b136f00dac` e seu codigo versionado ainda tem o contador antigo; seu working tree contem artefatos preexistentes alterados e `static/admin/` nao rastreado, todos preservados. Para 07F, deve-se gerar um novo preview assinado pela interface depois de publicar/aplicar a correcao aprovada e validar novamente os destinos. Os totais desta tabela sao um retrato read-only atual, nao autorizacao para aplicar.

As adicoes financeiras incluem a negacao de `relatorios.alterar_status_administrativo` transportada pela correção 07E.3; ela segue inoperante e nao e reativada. O perfil RO prevalece sobre qualquer mutacao acidentalmente permitida. Antes da 07F, deve ser gerado o preview oficial assinado imediatamente antes da aplicacao, com esta classificacao, lista de Full Access atualizada e validação independente das dependencias.

## 6. Validacoes locais e limites

- Testes da etapa: criador, participante e beneficiario; identidade case-insensitive ambigua falha fechada; lista/queryset e URL de detalhe/consulta; participante/beneficiario sem edicao, duplicacao, PDF ou alteracao financeira implicitamente concedidos; João RO em todos os status amostrados, dashboard financeiro e bloqueio de POST; ambos Full fora da replicacao; indisponibilidade de AD e resposta parcial de DC.
- A suite focada e os testes de identidade passaram (resultado consolidado no handoff da etapa).
- Sem models ou migrations alterados.
- A autenticacao local da contingencia foi validada por mocks isolados, nao por indisponibilidade real de AD. Nao reiniciamos servico nem tocamos em configuracao produtiva.
- A conta de contingencia deve ser testada em ambiente isolado com uma credencial local conhecida pelo owner antes de ativacao. Nao usar tentativa de login produtiva para validar nem remover a conta principal do AD.
- `joao.martins` nao foi ativado como piloto. Overrides PDF propostos aguardam aprovacao.
- Os 59 historicos permanecem sem permissao individual; exige processo futuro de saneamento documentado.
- Nenhuma replicacao, alteracao de permissoes, ativacao global, commit, push ou deploy foi executado.

## 7. Controle de informacao financeira nas telas de leitura vinculada

Na revisao final do detalhe e da consulta final, foi observado que o template de detalhe renderizava valores, beneficiario e rateios para qualquer pessoa que conseguisse abrir o relatorio, embora os avisos e algumas acoes ja fossem condicionados a `financeiro.acessar`. Isso faria a nova visibilidade por vinculo operacional revelar dados financeiros sem a capability correspondente.

O working tree calcula `exibir_dados_financeiros` em ambos os endpoints. E verdadeiro no motor Legado (preservando o comportamento) e, no Central, para quem tem `financeiro.acessar`, para o criador do proprio relatorio ou para o beneficiario canonico do reembolso. Assim, o perfil operacional consulta os valores dos relatorios que criou e o valor do proprio beneficio, sem ganhar acesso ao modulo financeiro administrativo. Um participante/responsavel sem esses vinculos de criacao/beneficio continua vendo os dados operacionais, mas nao os valores consolidados, beneficiario, rateios, politicas monetarias ou totais. O detalhe/consulta mantem um aviso neutro no lugar do saldo quando os dados financeiros estao ocultos. A listagem e dashboard continuam usando os gates proprios de visibilidade e de dados financeiros.

O PDF interno e o PDF cliente continuam com suas capabilities e regras de status/escopo separadas. A leitura por participante/beneficiario nao concede PDF; o teste de URL confirma 403 mesmo com visibilidade por vinculo e override PDF cliente, se o ator nao satisfaz a regra do evaluator (propriedade ou Universal). Nenhuma permissao ou dado foi alterado em producao.

Testes HTTP verificam a leitura financeira para criador e beneficiario, ocultacao para participante sem `financeiro.acessar`, e que a leitura nao concede edicao ou alteracao financeira. A validacao desta rodada permanece local ate concluir a publicacao autorizada.

## 8. Resultado de validacao final local

- `PermissoesEtapa07E4VisibilidadeContingenciaTests`: 14 testes OK, incluindo consulta do criador/beneficiario, segregacao de participantes, URL PDF cliente negada, Full protegido e contingencia local restrita.
- Regressao consolidada das etapas 01-06, identidade e 07E.4 nesta rodada: 115 testes OK.
- `RelatorioTecnicoFlowTests`: comparado com worktree limpa no mesmo HEAD. A base limpa tinha 7 erros/9 falhas; apos corrigir a fixture local, foram 1 erro/9 falhas em 68 testes. Os seis erros de POST foram corrigidos na fixture: management forms, municipio oficial, justificativa do cliente e itens/clientes coerentes com a validacao atual. O setup cria `Financeiro` e completa o cadastro obrigatorio; a hipotese de grupo ausente nao se confirmou. O erro restante, `test_pdf_interno_renderiza_dados_financeiros_reais`, e a indisponibilidade nativa do WeasyPrint (`libgobject-2.0-0`) no Windows. As nove falhas restantes tem os mesmos nomes da base limpa e incluem expectativas preexistentes de redirect/canonicalizacao, serializacao, bundle PDF e valores financeiros/KM; nenhuma regra financeira foi modificada. O teste de envio agora espera R$ 185,00 conforme a tarifa tecnica atual de R$ 1,35, sem alterar calculos.
- `manage.py check --settings=app_relatorios.settings.test_sqlite`: OK.
- `makemigrations --check --dry-run` com `MIGRATION_MODULES={}` (migrations habilitadas): `No changes detected`.
- `git diff --check`: limpo; somente avisos Git de conversao LF/CRLF.
- Testes executados localmente com `LDAP_AUTH_ENABLED=False` para evitar dependencia de python-ldap ausente; os fluxos LDAP/contingencia foram exercitados com backends simulados. Nenhum teste conectou ao banco de producao ou gravou dados produtivos.
