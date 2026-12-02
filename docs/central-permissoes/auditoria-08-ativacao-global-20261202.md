# Etapa 08 - ativacao global da Central

Data: 02/12/2026
Ambiente: producao
Resultado: Central global ativa, validada por simulacoes e GETs nao destrutivos.

## Virada de chave

- O responsavel confirmou a homologacao interativa da conta de contingencia `gabriel.postgres` e autorizou expressamente o cutover.
- Backup restrito do ambiente: `/opt/app_relatorios/projeto_relatorios_claude/.env.backup-20261202-08-activation`, modo `600`, SHA-256 `4c2fb11bf5588e9d9114fbac1cb328b89b62b35b652cb33cbc0ce4d18e8358ce`.
- A comparacao byte/linha entre backup e configuracao ativa confirmou que somente `PERMISSOES_CENTRAL_ENABLED` mudou de `False` para `True`. Lista de pilotos preservada (`gustavo.cordeiro,maria.teodoro`) e URI LDAP permaneceu exclusivamente `ldap://dc01.control.local:389`.
- O servico `app_relatorios` foi reiniciado. Nao houve mudanca de codigo, migration, permissao, grupo, relatorio ou snapshot.

## Shadow Mode antes do cutover

Leitura dos registros das 24 horas anteriores a ativacao:

| Resultado | Quantidade | Classificacao |
|---|---:|---|
| Legado permitia; Central negava | 2.127 | Reducao dos privilegios amplos herdados de grupos, conforme perfis aprovados |
| Legado negava; Central permitia | 1 | `relatorios.reabrir` para perfil Financeiro em status reabrivel; concessao aprovada, workflow continua validando a transicao |
| Erros do avaliador Central | 0 | Nenhum |

Os registros sao ocorrencias de avaliacao, nao usuarios unicos. Nao indicavam falha operacional; as reducoes estavam previstas na matriz aprovada. Os 1.242 overrides e respectivos eventos de historico foram preservados.

## Perfis apos ativacao

| Perfil | Usuarios | Resultado de decisao |
|---|---:|---|
| Operacional | 41 | Criar e editar rascunho proprio; consultar registros proprios/vinculados; sem edicao alheia, finalizada, Financeiro ou administracao |
| Financeiro | 3 | Acesso universal/financeiro; alteracoes, workflow, PDFs e reabertura segundo capacidade e status; sem administracao de usuarios/manutencao |
| Gestor orcamentario RO | 1 | Dashboard, consulta e leitura financeira; escrita, atuacao, manutencao e PDFs negados |
| Full Access protegido | 2 | Gabriel e `gabriel.postgres`; capacidades administrativas preservadas e workflow/status continuam prevalecendo |
| Total | 47 | Todos selecionam o motor Central; 0 no Legado |

Global `True`; a lista de dois pilotos foi mantida para rollback simples. A tabela de overrides permaneceu em 1.242 linhas e a de historico em 1.242.

## Smoke tests nao destrutivos

Os testes de interface executaram GETs pela resolucao de URL e renderizacao de templates, com identidades autenticadas simuladas e armazenamento de mensagens em memoria. Nenhum POST foi enviado.

- Operacional (Gustavo): dashboard, lista e formulario de criacao responderam 200; detalhe de relatorio alheio respondeu 404; Usuarios e Manutencao responderam 403; Adiantamentos redirecionou para `/dashboard/`. Decisoes de capacidade confirmaram criacao, edicao de rascunho proprio, bloqueio de outro criador/relatorio finalizado, aprovacao e alteracoes financeiras negadas. Nao havia relatorio existente proprio/vinculado de Gustavo para amostra visual; a regra de edicao foi verificada com instancia nao persistida. Como amostra adicional, outro usuario Operacional com vinculo canonico abriu detalhe de relatorio em conferencia (200); um relatorio aprovado redireciona do detalhe para a consulta final (302), conforme o fluxo.
- Financeiro (Maria, Kelly e Raquel): dashboard, lista, adiantamentos e detalhe da conferencia responderam 200. Na conferencia, os botoes Aprovar, Solicitar ajuste e Rejeitar foram renderizados. Os tres perfis tiveram valores, itens, rateios, workflow, reabertura e PDFs autorizados nos status correspondentes; administracao de usuarios e Manutencao foram negadas. Nenhuma transicao foi executada.
- Para Maria, a geracao real em memoria de um PDF interno e um PDF de cliente de um relatorio aprovado respondeu HTTP 200 com `application/pdf`. Para Joao, o endpoint do PDF interno foi negado (403); os PDFs tambem estao explicitamente negados no perfil.
- Gestor RO (Joao): dashboard/lista responderam 200; Usuarios, Manutencao e PDF interno foram negados (403). A consulta nao apresentou controles Editar, Aprovar, Rejeitar ou Solicitar ajuste. Capacidade mutavel, atuacao financeira, acesso a manutencao e ambos os PDFs negados; leitura financeira preservada.
- Full Access: paginas da Central de Usuarios e Manutencao responderam 200 para Gabriel; ambos os usuarios protegidos mantiveram acesso administrativo. A verificacao de workflow manteve bloqueio de edicao em relatorio finalizado mesmo para Full.
- A simulacao anterior de vinculos canonicos encontrou 209 pares usuario/relatorio visiveis, 115 pares criador/beneficiario com leitura financeira e 94 pares de participante nao beneficiario sem leitura financeira; zero violacoes.
- Contagem de relatorios permaneceu 115 antes/depois dos GETs. Todas as transacoes de teste com objetos simulados foram revertidas; nenhum dado de relatorio foi alterado.

## Servicos e observabilidade

- `app_relatorios`, `nginx` e `nightowl`: ativos.
- `manage.py check`: sem problemas.
- `healthcheck_ldap`: bind OK em `ldap://dc01.control.local:389`.
- HTTPS `/login/`: HTTP 200.
- Nenhum erro de aplicacao recente nem `central_error` durante a validacao.

## Rollback

Se for detectada regressao critica:

1. Alterar somente `PERMISSOES_CENTRAL_ENABLED=False` no `.env` privado.
2. Manter `PERMISSOES_CENTRAL_PILOT_USERS=gustavo.cordeiro,maria.teodoro`.
3. Reiniciar `app_relatorios` e verificar runtime: Gustavo e Maria no motor Central; outros 45 no Legado.
4. Confirmar HTTP, LDAP, logs e smoke tests basicos.
5. Preservar os 1.242 overrides, historicos, relatorios, snapshots e grupos. Nao restaurar backup de banco.

A Central global permanece ativa ate eventual decisao de rollback. O motor Legado nao foi removido.
