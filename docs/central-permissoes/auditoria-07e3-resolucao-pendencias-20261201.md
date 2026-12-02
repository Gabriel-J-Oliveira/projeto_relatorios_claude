# Etapa 07E.3 - Resolucao de pendencias da auditoria 07E.2

**Data da verificacao:** 01/12/2026
**Producao consultada:** SHA `7283c6285ddca33932d2a94c15e0f7b136f00dac`
**Motor:** `PERMISSOES_CENTRAL_ENABLED=False`; pilotos `gustavo.cordeiro,maria.teodoro`; 47 contas ativas; Full Access `CONTROL\gabriel.oliveira`.
**Escopo:** auditoria somente leitura em producao, correcao local do servico/testes/documentacao e simulacao exata. Nenhum override, conta, grupo, relatorio, configuracao ou dado de producao foi alterado.

## 1. Conta `gabriel.postgres`

| Evidencia | Resultado |
|---|---|
| Criacao | `date_joined` em 19/05/2026 15:57 UTC |
| Ultimo login registrado | 25/05/2026 19:26 UTC |
| Estado Django | Ativa, `is_staff=True`, `is_superuser=True` |
| Grupos | `Administrador ERP` |
| Full Access protegido | Nao |
| `EXTRA_ADMIN_USERS` / helper de admin legado | Nao esta na allowlist; `usuario_eh_admin_extra=False` |
| Acesso ERP legado | Sim |
| Tecnico/AD | Nenhum `Tecnico.ad_username` correspondente; nenhum vinculo UPN/DN no tecnico |
| Overrides e historico central | Nenhum |
| Relatorios | Nenhum criado, aprovado, rejeitado ou importado; nenhum vinculo operacional por tecnico |
| Outras referencias persistidas a partir da conta | Somente um `PerfilUsuario` |
| Origem em log do Django Admin | Nenhum `LogEntry` da criacao/edicao da conta encontrado |
| Codigo/configuracao versionados | Nenhuma referencia fora desta documentacao |
| Diario da aplicacao | Nenhuma mencao a esse login no intervalo retido consultado |

O banco registra a data de criacao e o ultimo login, mas nao registra `created_by` para a conta. O mecanismo atual de auditoria de identidade escreve em logger e declara explicitamente que ainda nao persiste eventos; portanto, nao existe trilha suficiente para identificar quem criou a conta, seu owner, finalidade ou atividade apos 25/05. Os dados comprovam que e uma conta privilegiada de Django, mas nao comprovam se e tecnica, contingencia ou humana. **Decisao humana ainda obrigatoria; nao classificar nem replicar.** A conta permaneceu intacta.

## 2. Impacto em relatorios existentes

Universo do perfil operacional proposto: 42 pessoas/contas ativas, incluindo Gustavo como fonte de referencia. Excluidos do calculo: Gabriel protegido, `gabriel.postgres` pendente e as tres contas financeiras Maria, Kelly e Raquel. A contagem considera os vinculos atuais com `Tecnico.ad_username` e os campos de relatorio; somente relatorios nao criados pelo proprio usuario contam como perda potencial de acesso.

### Relatorios atuais

| Medida | Resultado |
|---|---:|
| Usuarios operacionais com ao menos um relatorio relacionado criado por outra conta | 25 |
| Pares usuario-relatorio afetados | 94 |
| Relatorios atuais distintos | 47 |
| Aprovados | 46 |
| Rascunhos | 1 |
| Outros status nao finalizados (ajuste/conferencia) | 0 |
| Relatorios nao finalizados afetados | 1 |

No conjunto atual, sao 25 usuarios. Cruzando-os com os 13 usuarios que tem nomes historicos exatos, ha 10 em comum: **28 usuarios distintos** com pelo menos um relatorio atual diretamente vinculado ou um historico candidato por nome. Os tres usuarios apenas no conjunto historico sao `audrey.rosa`, `jeferson.silva` e `bruna.brito`.

Os papeis se sobrepoem e os totais abaixo sao contagens de relatorios distintos por papel, nao parcelas aditivas: equipe adicional 42; participante de despesas 26; tecnico responsavel 21; beneficiario distinto 0; adiantamento vinculado 0. Todos os 47 relatorios tem ao menos um vinculo operacional direto entre equipe, responsavel ou participante de despesa. O calculo inclui tambem `tecnico_reembolso` e `Adiantamento.tecnico`; esses dois papeis nao adicionaram casos nesta fotografia.

### Usuarios e relatorios por perfil operacional

| Login | Relatorios atuais nao criados por ele |
|---|---:|
| `sara.martinelli` | 11 |
| `henrique.santos` | 10 |
| `sabrina.garcia` | 9 |
| `raiana.deparis` | 9 |
| `jose.somariva` | 7 |
| `pedro.santos` | 7 |
| `airessa.oldoni` | 4 |
| `rodrigo.pussinini` | 4 |
| `lucas.teske` | 4 |
| `tiago.pedrao` | 4 |
| `vinicius.nascimento` | 3 |
| `ana.silva` | 3 |
| `wagner.copatti` | 3 |
| `alexandre.bracht` | 2 |
| `lucas.milani` | 2 |
| `guilherme.paulo` | 2 |
| `rodrigo.bucatti` | 2 |
| `pollyana.ferreira` | 1 |
| `carlos.vieira` | 1 |
| `flavia.zanin` | 1 |
| `francieli.sganderla` | 1 |
| `anderson.favero` | 1 |
| `carlos.macedo` | 1 |
| `jaciara.colvero` | 1 |
| `roberto.nascimento` | 1 |

### Criadores mais frequentes

Contagem por relatorio distinto: `rodrigo.bucatti` 10; `carlos.macedo` 8; `francieli.sganderla` 6; `anderson.favero` e `henrique.santos` 5 cada; `sabrina.garcia` 3; `alvonei.bresolin`, `jeferson.silva` e `pedro.santos` 2 cada; `jose.somariva`, `lucas.teske`, `raiana.deparis` e `raquel.zaleski` 1 cada. Um relatorio compartilhado por varios usuarios e contado uma vez para o criador.

### Exemplos representativos

| Relatorio | Status | Criador | Vinculo operacional externo ao criador |
|---|---|---|---|
| ID 54 / numero 108 | Aprovado | `rodrigo.bucatti` | `henrique.santos` e `sara.martinelli` na equipe/responsabilidade |
| ID 70 / numero 112 | Aprovado | `francieli.sganderla` | `pedro.santos` e `raiana.deparis` na equipe |
| ID 96 / numero 120 | Aprovado | `sabrina.garcia` | `ana.silva` e `carlos.macedo` em vinculos operacionais |
| ID 184 / rascunho sem numero | Rascunho | `raquel.zaleski` | `rodrigo.bucatti` e `rodrigo.pussinini` na equipe |

O risco imediato mais sensivel e o rascunho 184, pois ainda nao esta finalizado e foi criado por uma usuaria financeira, embora dois operadores participem. Nao houve mudanca de owner nem de regra nesta etapa.

### Relatorios historicos

Existem 73 registros `RelatorioLegado`; todos sao historicos frios. Somente um tem `tecnico_vinculado` explicito e esse registro aponta para Gabriel protegido. Para as contas operacionais, a consulta reproduziu o mesmo nome normalizado usado na filtragem legada: **59 relatorios historicos** coincidem exatamente com nomes de 13 tecnicos/usuarios operacionais, e os 59 nao possuem `tecnico_vinculado` FK. Sao candidatos de alta relevancia a perda de acesso individual, mas nao uma identidade canonica: homonimos ou variantes da importacao nao podem ser eliminados sem revisao. O motor Central atual exige FK unica (`Tecnico.ad_username`); nao concede propriedade a partir de nome livre/JSON.

Correspondencias por login: `carlos.macedo` 10; `audrey.rosa` 7; `francieli.sganderla` 6; `ana.silva`, `jeferson.silva`, `lucas.teske`, `rodrigo.bucatti` e `sabrina.garcia` 5 cada; `lucas.milani` 4; `raiana.deparis` 3; `henrique.santos` 2; `anderson.favero` e `bruna.brito` 1 cada. A soma e 59 nesta fotografia, sem sobreposicao de IDs. Todos os 59 sao `is_historico_frio=True`.

**Intencao vs impacto colateral:** retirar acesso universal e intencional. Os 47 registros atuais com FK operacional e os 59 historicos identificados apenas por nome sao dados diretamente relacionados ao colaborador e podem deixar de ser acessiveis, logo requerem decisao especifica antes da replicacao. Nao houve consulta nem alteracao de conteudo financeiro/historico.

## 3. Override somente leitura de Joao

`joao.martins` conserva `erp.somente_leitura_global=PERMITIR`, criado em 24/08/2026 13:23 UTC por `gabriel.oliveira`; o historico e `HERDAR -> PERMITIR`. O modelo de historico nao tem campo de justificativa e nao existe justificativa textual associada. Joao nao e piloto; a regra atual do motor e Legado, portanto este override nao tem efeito produtivo hoje.

No modo exato operacional, a fonte Gustavo herda essa capacidade, entao o preview remove o override antigo de Joao. O perfil operacional deixa de conceder leituras globais que o override RO concederia no motor Central (visibilidade universal, dashboard/financeiro e PDFs conforme suas regras) e passa a conceder operacoes do perfil operacional sobre relatorios proprios, sempre condicionadas a workflow. O perfil RO bloqueia mutacoes, de modo que sua retirada nao e uma perda simples de escrita; e sobretudo uma reducao de leitura global mais a mudanca para operacao propria. Nao removido nesta etapa; a remocao deve ser aprovada explicitamente.

## 4. Replicacao e preview corrigidos localmente

1. `relatorios.alterar_status_administrativo` foi incluido na lista oficial de codigos replicaveis para que a negacao explicita da Maria nao seja omitida.
2. A capability continua desativada: evaluator Central retorna falso mesmo diante de um override PERMITIR. O servico oficial rejeita novo `PERMITIR`; um preview tambem gera conflito se encontrar estado final permitido. O rotulo/descricao tecnicos indicam a desativacao. Assim, o modo exato pode copiar `NEGAR` sem reativar a funcao.
3. `preparar_preview_replicacao_permissoes` agora mantem um contador inteiro `total_substituidos` e um conjunto separado `codigos_alterados` por destino. Contadores agregados, validacao de dependencias e deltas individuais usam os tipos corretos. `preview.alterados` permanece numero para a interface e e serializavel; o token HMAC assinado continua ligado a fonte, destinos, overrides, historico, modo e codigos.

Teste de regressao cobre dois destinos substituindo o mesmo estado, confirmando `alterados=2`, duas alteracoes individuais, JSON numerico, copia da negacao e ausencia de conflito. Outro teste verifica que a capacidade administrativa nao pode ser concedida pelo servico e que o evaluator continua negando um override PERMITIR preexistente/corrompido.

## 5. Nova simulacao exata

A simulacao utilizou uma fotografia somente leitura dos overrides ativos de producao, carregada em banco SQLite temporario, e chamou `preparar_preview_replicacao_permissoes` da versao local corrigida. `aplicar_replicacao_permissoes` nao foi chamado. Full Access e os dois usuarios fonte/pilotos foram preservados.

| Perfil | Destinos | Codigos | Criar | Substituir | Remover | Mantidos | Deltas totais | Criticos | Conflitos |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Operacional (fonte Gustavo) | 41 | 33 | 1.148 | 0 | 1 | 204 | 1.149 | 411 | 0 |
| Financeiro (fonte Maria) | 2 | 33 | 60 | 0 | 0 | 6 | 60 | 24 | 0 |
| **Total** | **43** | | **1.208** | **0** | **1** | **210** | **1.209** | **435** | **0** |

Os 60 grants financeiros sao 30 por Kelly e Raquel; incluem a negacao de status administrativo da Maria, antes omitida (mais uma por destino). As 41 linhas adicionais em `mantidos` no operacional sao a nova capacidade que a fonte Gustavo herda e cada destino tambem herda. A unica remocao segue sendo o RO de Joao. Gustavo e Maria permanecem fontes e nao destinos; Gabriel Full protegido e `gabriel.postgres` pendente ficam fora dos destinos. Pilotos continuam exatamente Gustavo e Maria. A simulacao nao altera overrides nem cria historico.

## 6. Gates restantes antes da 07F

- Identificar owner/finalidade de `gabriel.postgres` e decidir tratamento; nenhuma evidencia permite classifica-la como tecnica ou humana.
- Aprovar ou rejeitar individualmente o impacto atual: 25 usuarios/47 relatorios modernos (inclui rascunho 184) e 13 usuarios/59 relatorios legados por correspondencia nominal sem FK.
- Aprovar explicitamente a remocao do RO de Joao, sem justificativa documental encontrada.
- Confirmar se os 59 legados devem receber vinculacao canonica via processo controlado ou permanecer sem acesso individual no Central. Nao fazer vinculo automatico por nome.
- Refazer o preview assinado imediatamente antes de qualquer aplicacao; os totais acima sao fotografia desta simulacao, nao autorizacao para 07F.
- Manter `PERMISSOES_CENTRAL_ENABLED=False` e a lista de dois pilotos ate aprovacao separada da etapa 07F.
