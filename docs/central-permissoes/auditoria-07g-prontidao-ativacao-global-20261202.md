# Etapa 07G - LDAP e prontidao para ativacao global

Data: 02/12/2026
Ambiente: producao, consultas e configuracao operacional autorizadas
Resultado: controlador unico configurado; ativacao global continua desligada.

## Configuracao do controlador

- `LDAP_SERVER_URI` ja apontava para `ldap://dc01.control.local:389`.
- `LDAP_SERVER_URIS` foi reduzida para `ldap://dc01.control.local:389`, removendo somente a referencia ao DC02. A configuracao de failover no codigo foi preservada para permitir adicionar DCs no futuro.
- Comparacao do `.env` antes/depois confirmou uma unica linha alterada. Um backup privado `.env.backup-20261202-07g` foi criado com modo `600`; nenhuma credencial ou parametro LDAP foi alterado.
- `LDAP_AUTH_ENABLED=True`, `LDAP_START_TLS=False`. O trafego LDAP esta configurado em `ldap://` na porta 389, sem StartTLS. A decisao desta etapa foi preservar o transporte existente; recomenda-se tratar TLS em uma etapa de seguranca separada.
- `app_relatorios` foi reiniciado. Runtime efetivo: apenas `ldap://dc01.control.local:389`.

## Validacao do LDAP e contingencia

- DC01: DNS resolve para `192.168.104.2`; healthcheck LDAP passou; bind do usuario de servico passou; consulta do usuario forcada completou.
- Busca forcada de `gabriel.postgres` no DC01: nenhum resultado LDAP. O comando `testar_ldap` termina com codigo 1 quando o resultado esperado e usuario ausente; bind e consulta foram concluidos sem erro de conectividade. Como o responsavel designou o DC01 como controlador unico confiavel, essa e a ausencia definitiva para a configuracao do ERP.
- A conta local `gabriel.postgres` e unica, esta ativa, tem `has_usable_password=True`, esta em `ERP_LOCAL_CONTINGENCY_USERS` e e reconhecida por `ERP_FULL_ACCESS_USERS`. `LocalContingencyBackend` esta configurado. A elegibilidade tecnica foi verificada sem tentar login, ler senha ou redefinir credencial.
- Contas comuns nao estao allowlisted para contingencia. Com LDAP ativo, autenticam pelo AD; a contingencia local fica restrita a conta explicitamente listada e aos sinais de indisponibilidade/ausencia determinados pelo backend.
- Homologacao interativa com a conta local permanece pendente do responsavel. Nenhuma senha foi solicitada ou usada.

## Matriz de perfis e auditoria

| Perfil | Quantidade | Aplicacao |
|---|---:|---|
| Operacional | 41 | Gustavo como referencia e 40 destinos com o mesmo conjunto exato de overrides |
| Financeiro | 3 | Maria como referencia, Kelly e Raquel com o mesmo conjunto exato |
| Gestor orcamentario somente leitura | 1 | Joao, RO mantido e negacoes explicitas de manutencao/PDFs |
| Full Access protegido | 2 | Gabriel e `gabriel.postgres`, preservados fora da replicacao |
| Total ativo | 47 | 2 selecionados para Central piloto e 45 no legado |

- Replicacao: 1.180 adicoes, 206 estados iguais, zero substituicoes, remocoes ou conflitos. Aplicacao transacional pelo servico oficial usando previews assinados. Cada adicao gerou evento de historico.
- Totais atuais: 1.242 `PermissaoUsuarioOverride` e 1.242 `HistoricoPermissaoUsuario`.
- Backup de permissao original: 118 linhas (59 overrides + 59 historicos). Delta atual: 1.183 linhas por tabela, composto exatamente por 1.180 da replicacao e 3 ajustes de Joao. O numero 62 citado anteriormente era o total intermediario de overrides apos os ajustes de Joao (59 + 3), nao a diferenca final contra o backup.
- SHA-256 do backup: `bac445a3fd518bf35e4be28002c9b36d8096f9823660073d535d8bb91c5c66fc`; modo `600`.
- Simulacao do motor Central em leitura: 209 pares usuario/relatorio ligados por criador ou identidade tecnica canonica; 209 visiveis. Em 115 pares criador/beneficiario, os dados financeiros pertinentes continuaram visiveis; em 94 pares de participante nao beneficiario, dados financeiros negados. Zero violacoes.
- Nenhuma permissao, relatorio, snapshot, grupo AD, credencial ou regra financeira foi alterada na 07G.

## Configuracao efetiva mantida

```ini
PERMISSOES_CENTRAL_ENABLED=False
PERMISSOES_CENTRAL_PILOT_USERS=gustavo.cordeiro,maria.teodoro
```

Os overrides replicados sao dormentes. Os 45 nao pilotos continuam decididos pelo motor Legado.

## Checklist previo a ativacao global

- [ ] Responsavel completa login interativo da contingencia `gabriel.postgres`, sem compartilhar senha com ferramentas, e confirma retorno a sessao administrativa.
- [ ] Confirmar que os dois pilotos continuam funcionais e que usuarios nao pilotos continuam no legado.
- [ ] Revisar Shadow Mode e ausencia de erros/divergencias inesperadas; classificar divergencias intencionais de visibilidade por vinculo canonico.
- [ ] Confirmar novamente os 47 usuarios, 2 Full protegidos, overrides e historico, e conferir que nao ha alteracoes pendentes de permissao.
- [ ] Aprovar janela operacional e obter autorizacao expressa para `PERMISSOES_CENTRAL_ENABLED=True`.
- [ ] Fazer backup restrito do `.env` imediatamente antes da mudanca e anotar SHA/configuracao anterior.

## Ativacao e rollback

Ativacao somente apos todos os itens do checklist e aprovacao expressa:

1. Preservar a lista de pilotos atual e alterar somente `PERMISSOES_CENTRAL_ENABLED=True` no `.env` privado.
2. Reiniciar os workers da aplicacao; confirmar runtime efetivo, healthcheck LDAP, status HTTP e logs.
3. Executar smoke tests nao destrutivos por perfil e observar erros/Shadow durante a janela acordada.
4. Nao alterar os overrides para rollback do motor; eles sao a configuracao de destino e podem permanecer dormentes.

Rollback global:

1. Restaurar `PERMISSOES_CENTRAL_ENABLED=False` e manter `PERMISSOES_CENTRAL_PILOT_USERS=gustavo.cordeiro,maria.teodoro`.
2. Reiniciar os workers e verificar que somente Gustavo e Maria usam a Central e que os outros 45 voltaram ao Legado.
3. Preservar os overrides, historicos, grupos, relatorios e snapshots. Nao restaurar o backup inteiro de permissoes sobre alteracoes posteriores.

## Estado dos servicos

Depois da alteracao, `app_relatorios`, `nginx` e `nightowl` estavam ativos; `manage.py check` passou e o healthcheck confirmou bind LDAP no unico DC configurado. A autenticacao interativa da contingencia e a aprovacao para cutover global continuam pendentes.
