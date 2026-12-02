# Etapa 07F - publicacao e replicacao (01/12/2026)

## Publicacao

- Commit: `0afeff47e8749a214bfe5a7f42cb54352c241203`.
- Atualizacao por fast-forward na `main`; o working tree do servidor continha bytecode gerado e `static/admin/`, preservados e fora do commit.
- Django check e `makemigrations --check --dry-run` em producao passaram; `showmigrations --plan` nao apresentou migrations pendentes.
- `collectstatic --noinput`: 130 arquivos inalterados. `app_relatorios`, `nginx` e `nightowl` ativos. HTTPS `/login/` respondeu 200. Nenhum erro recente da aplicacao foi encontrado no journal.
- Configuracao efetiva: `PERMISSOES_CENTRAL_ENABLED=False`; pilotos `gustavo.cordeiro,maria.teodoro`; 47 usuarios ativos, 2 no motor Central e 45 no Legado.

## Contingencia e Full Access

- `ERP_FULL_ACCESS_USERS` foi definido no `.env` privado como `CONTROL\gabriel.oliveira,gabriel.postgres`; `ERP_LOCAL_CONTINGENCY_USERS` contem somente `gabriel.postgres`. A senha local preexistente permanece intacta, sem leitura, exibicao ou teste interativo.
- Backup anterior do `.env`: `/opt/app_relatorios/projeto_relatorios_claude/.env.backup-20261201-07f`, modo 600.
- O usuario tem senha local utilizavel no banco e esta ativo/staff/superuser. Testes isolados com a Central ligada confirmaram Full Access para ambas as identidades, incluindo ERP, dashboard, usuarios, permissoes e manutencao.
- O fallback local esta implementado apenas para essa identidade, condicionado a indisponibilidade de todos os DCs ou ausencia confirmada no AD. Testes com mocks cobrem senha local correta/incorreta, usuario comum, AD responsivo, ausencia confirmada e falha parcial.
- A verificacao forcada produtiva da identidade `gabriel.postgres` foi inconclusiva: um DC respondeu que nao encontrou a conta; o segundo retornou `SERVER_DOWN`. O codigo corretamente nao trata resultado parcial como ausencia. A homologacao interativa da senha continua a cargo do responsavel.

## Backup de permissoes

- Antes de qualquer escrita de overrides, foi criado backup das tabelas `PermissaoUsuarioOverride` e `HistoricoPermissaoUsuario` em `/var/backups/app_relatorios/permissoes-07f-20261201-023009.json`.
- Diretorio modo 700 e arquivo modo 600; tamanho 33.515 bytes; SHA-256 `bac445a3fd518bf35e4be28002c9b36d8096f9823660073d535d8bb91c5c66fc`.

## Joao Martins

- O override preexistente `erp.somente_leitura_global=PERMITIR` foi preservado.
- Usando `salvar_override_central`, com Gabriel como administrador e transacao atomica, foram cadastrados:
  - `relatorios.pdf_cliente=NEGAR`
  - `relatorios.pdf_interno=NEGAR`
- Foram adicionadas duas linhas ao historico de auditoria. Testes de decisao central com relatorios aprovados e rejeitados confirmaram ambos os PDFs negados; relatorios universais, dashboard e informacoes financeiras de leitura continuam permitidos; escrita, atuacao financeira e administracao continuam negadas.

## Simulacao e gate da replicacao

- O preview foi gerado pelo servico oficial em modo `exato`, com assinatura, para 40 destinos operacionais usando Gustavo e 2 destinos financeiros usando Maria. Joao e os dois Full Access protegidos ficaram fora dos destinos.
- 33 capacidades por destino: operacional 1.120 adicoes, 200 iguais; financeiro 60 adicoes, 6 iguais. Total pendente 1.180 adicoes, 206 iguais, zero substituicoes, zero remocoes e zero conflitos. Somadas as duas negacoes de PDF de Joao, a projecao de perfis e 1.182 adicoes, como esperado.
- **Nenhuma permissao foi replicada para os 42 destinos.** A etapa exige interromper diante de contingencia nao comprovada; como a consulta AD foi inconclusiva devido a indisponibilidade parcial, o preview nao foi aplicado. Nao houve escrita parcial.
- Overrides efetivamente escritos nesta rodada: exatamente 2 (Joao). Gustavo, Maria, Kelly, Raquel e os demais destinos nao foram alterados. Nao houve alteracao em grupos AD, relatorios, snapshots ou historicos.
- Os 59 relatorios historicos sem vinculo canonico foram preservados sem associacao nominal.

## Validacao

- Regressao das etapas 01-06/07E: 115 testes, OK.
- `PermissoesEtapa07E4VisibilidadeContingenciaTests`: 14 testes, OK.
- `manage.py check`: OK; `makemigrations --check` com migrations habilitadas: nenhuma mudanca detectada; `git diff --check`: OK.
- `RelatorioTecnicoFlowTests`: os seis erros por fixtures incompletas foram corrigidos sem alterar regras de negocio. Permanecem um erro ambiental do WeasyPrint no Windows (`libgobject-2.0-0` ausente) e nove assertions ja presentes no baseline limpo.

## Proximos passos e rollback

1. Recuperar `dc02` e repetir consulta forcada. Resultado precisa ser `DEFINITIVELY_ABSENT` ou uma identidade AD existente deve ser atribuida/resolvida sem fallback.
2. O responsavel deve testar a autenticacao local da contingencia sem compartilhar a senha. Confirmar Full Access em Central ON isolada e login AD normal para os pilotos.
3. Gerar previews assinados novos, validar identidades e os mesmos deltas antes de chamar `aplicar_replicacao_permissoes`. Interromper se os totais mudarem ou houver conflito.
4. Rollback atual de Joao: chamar `salvar_override_central(..., estado=HERDAR)` para cada um dos dois codigos PDF, mantendo `erp.somente_leitura_global=PERMITIR`.
5. Rollback de configuracao: editar apenas `ERP_FULL_ACCESS_USERS` e `ERP_LOCAL_CONTINGENCY_USERS` com os valores efetivos anteriores (Gabriel apenas em Full; allowlist vazia), preservando todas as demais chaves; reiniciar `app_relatorios.service`. Os overrides replicados em massa nao existem, portanto nao ha perfil coletivo para reverter.
6. Apos a replicacao futura, usar o backup direcionado e o servico oficial para restaurar somente os usuarios/codigos alterados; nunca restaurar o dump inteiro sobre mudancas posteriores sem reconciliacao.
