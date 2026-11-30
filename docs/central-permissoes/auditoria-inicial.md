# Auditoria inicial da Central de Permissoes

Data da auditoria: 27/11/2026. Escopo: leitura do checkout local e consultas somente leitura no servidor. Nenhum codigo funcional, configuracao ou dado foi alterado.

## Resumo executivo

A Central existe como registry tecnico, avaliador de overrides, shadow mode, tela de administracao, perfil global RO e varios helpers flag-aware. Ela nao substituiu globalmente a autorizacao legada. A configuracao efetiva de producao ainda usa o motor legado como decisao: `PERMISSOES_CENTRAL_ENABLED=False`.

O cutover efetivo cobre principalmente: visibilidade de relatorios e listagem quando a flag esta ligada; editar/enviar; acesso operacional financeiro; aprovar/rejeitar/devolver ajuste; acesso/gestao de clientes e valor KM; manutencao; edicao da ajuda; e o backstop HTTP do perfil RO. Outras capabilities existem no catalogo sem proteger a operacao correspondente, ou estao combinadas com autorizacao legada. O codigo de permissao no registry, sozinho, nao prova migracao.

O risco operacional de ativar a flag global e alto sem uma matriz de grants revisada: o preview encontrou perdas em 35 dos 47 usuarios ativos. Parte e a retirada intencional do privilegio implicito de grupos/EXTRA_ADMIN, mas o numero nao equivale a 35 regressos confirmados porque o preview nao fornece relatorio, propriedade, status ou contexto de workflow. Ha ainda divergencias no frontend e bypasses legados em operacoes especificas.

## Arquitetura observada

- `relatorios/services/autorizacao_service.py`: regras legadas de grupo, superuser, `EXTRA_ADMIN_USERS`, relacao com criador/responsavel e predicados de status. Helpers publicos de manutencao, clientes, valor KM, visibilidade, edicao/envio e tres acoes de workflow chamam `avaliar_permissao_cutover()`.
- `relatorios/services/permissoes_service.py`: catalogo em memoria (`PERMISSOES`), avaliadores central e legado, Full Access, overrides, shadow e selecao global pela feature flag. Permissao desconhecida e negada; natureza tecnica omitida tem default MUTACAO. Central nao concede negocio por Domain Admin, `is_staff`, `is_superuser` ou EXTRA_ADMIN, exceto pelo Full explicitamente configurado.
- `relatorios/services/usuarios_permissoes_service.py`: catalogo apresentado na UI, dependencias declarativas, edicao de override e replicacao. A validacao das dependencias da UI e uma aproximacao global e nao executa o evaluator por objeto/status.
- `relatorios/middleware.py`: identidade/sessao ainda exige o acesso ERP legado; `SomenteLeituraGlobalMiddleware` e condicionado a flag global e bloqueia metodos inseguros e a rota POST de reabertura.
- `relatorios/views.py`, `workflow_service.py`, services e templates: combinam helpers flag-aware com decorators, checks e contextos legados. A listagem e o detalhe centralizados nao implicam que todos os comandos disparados por eles estejam migrados.
- `app_relatorios/settings/base.py`: flag default `False`; full protegido e usuarios adicionais sao configuracoes de ambiente, nao registros de banco.

## Evidencia de producao

Consultas executadas por SSH no checkout de producao, em 27/11/2026, sem DDL, escrita de dados ou reinicio:

| Item | Estado observado |
|---|---|
| Checkout | branch `main`, SHA `863b5c4561563d6ca82336165868358e41c88ccc` |
| Servico Django | `app_relatorios.service` ativo |
| Migrations `relatorios` | todas aplicadas ate `0063_anexorelatorio_sha256`; `showmigrations relatorios` nao mostrou pendencias |
| `PERMISSOES_CENTRAL_ENABLED` | `False` efetivo |
| LDAP/AD | `LDAP_AUTH_ENABLED=True`; mapeamento AD -> grupos Django tem destinos `Tecnico`, `Financeiro` e `Administrador ERP` |
| Full protegido | uma entrada configurada, com um usuario ativo correspondente |
| Administrador adicional | um usuario ativo em `EXTRA_ADMIN_USERS` |
| Usuarios Django | 47 ativos, 0 inativos; 2 ativos `is_staff`, 2 ativos `is_superuser`; todos com ao menos um grupo Django |
| Grupos (membros ativos, grupos sobrepostos) | `Tecnico` 45; `Financeiro` 24; `Administrador ERP` 20; `Domain Admins` 3; `Gestor` 0 |
| Tecnicos locais | 106 registros; 106 com `ad_username`, 105 com DN AD |
| Overrides | 1: `erp.somente_leitura_global=PERMITIR` |
| Historico de permissao | 1 evento, correspondente ao override observado; mais recente em 24/08/2026 UTC |

Os grupos Django sao sincronizados de grupos AD atraves de `AD_GROUP_MAPPING` e `sincronizacao_service.py`; `Tecnico` contem atributos de vinculo AD. A autorizacao legada consulta os grupos Django locais, nao consulta AD a cada permissao. A validacao de sessao reconsulta o AD quando LDAP esta ativo, mas tambem exige que o usuario ainda tenha grupo ERP reconhecido.

O override RO ja existe em producao; ele nao foi criado nesta auditoria. Com a feature flag OFF, o middleware RO retorna sem bloquear e as decisoes produtivas permanecem legadas; o perfil central e calculado em paralelo pelos helpers de cutover quando exercitados.

No inicio da consulta, `git status` no servidor ja mostrava arquivos `.pyc` rastreados modificados e `static/admin/` nao rastreado. Nao foram limpos nem restaurados. O comando de preview apenas leu usuarios/grupos/overrides; nao alterou banco. Logs podem ser atualizados por execucao normal do Django, mas nao houve comando de escrita deliberado.

## Preview de cutover em producao

Executado explicitamente com settings de producao:

```text
venv/bin/python manage.py permissoes_preview_cutover --settings=app_relatorios.settings.prod
```

Resultado do snapshot de 47 usuarios ativos: 12 sem diferenca no conjunto avaliado; 35 com ao menos uma permissao centralizada que seria retirada; 1 com ganho; 35 marcados para revisao manual; 1 Full Access protegido. As categorias com mais perdas incluem alteracao financeira, PDF interno, visualizacao/edicao universal, acesso financeiro, cadastros/KM, manutencao e ajuda. Houve ganhos de `usuarios.gerenciar` e `permissoes.gerenciar` para o Full protegido. O unico override RO contribui para negar capacidades mutaveis ao seu usuario mesmo se houvesse privilegio legado.

Leitura correta das divergencias:

- Potencialmente intencionais: grupos Financeiro/Admin ERP/Domain Admins e `EXTRA_ADMIN_USERS` deixam de equivaler automaticamente a permissoes centrais; superuser/staff tambem nao sao Full por si so.
- Risco concreto de perda: cada usuario que precisa manter acesso deve receber grants centrais coerentes antes de ativacao. As acoes de workflow tambem dependem de visualizacao universal e acesso financeiro no motor central.
- Nao e prova de perda em objeto real: o comando usa `comparar_permissao_legado_central(usuario, codigo)` sem `objeto`. Seu resultado para permissoes dependentes de objeto/status nao representa dono, participante, visibilidade, status, transicao ou relatorio especifico.
- Em especial, o evaluator legado de varias permissions `objeto_obrigatorio=True` retorna falso sem objeto, enquanto certas regras centrais tambem exigem objeto. Para permissao financeira tecnica cujo evaluator legado e global, o central sem objeto pode retornar falso porque o ramo central exige o relatorio. Assim, a comparacao pode sugerir diferenca sem mostrar se alguma acao concreta em status real mudaria.
- O preview nao inclui todas as capabilities do catalogo (ex.: leitura propria, criar CRUD de tecnicos/adiantamentos, PDF cliente, duplicar/excluir, dashboard); nao valida templates nem endpoints; e nao reporta por status. `--only-changes` apenas filtra linhas, nao corrige essas limitacoes.
- Um usuario pode ter simultaneamente perda e ganho; os totais por usuario nao sao particoes por permissao.

O preview deve ser tratado como triagem de entitlements globais, nao como simulador de impacto. Antes do cutover, ampliar a ferramenta ou rodar uma matriz de casos por usuario/relatorio/status, sem gerar logs com dados excessivos.

## Shadow Mode

`avaliar_permissao_cutover()` calcula legado e central; com flag OFF retorna legado e registra divergencia. Excecao do evaluator central gera `central_error` e preserva legado; com flag ON a excecao propaga. `comparar_permissao_legado_central()` calcula ambos sem mudar a decisao.

Consulta a `journalctl -u app_relatorios.service` no intervalo de 30 dias retornou 4.587 linhas `[PERMISSOES_SHADOW]`, todas agregadas como `legacy=1 central=0`; nenhum `central_error` foi encontrado nesse intervalo consultado. Contagens: `clientes.configurar_valor_km` 2.504; `relatorios.visualizar_alheios` 753; `financeiro.acessar` 710; `manutencao.acessar` 266; `relatorios.aprovar` 90; `relatorios.devolver_ajuste` 77; `relatorios.rejeitar` 73; `relatorios.visualizar` 60; `relatorios.editar` 29; `cadastros.clientes.gerenciar` 20; `relatorios.enviar` 5. Os registros confirmam shadow funcionando em helpers exercitados, mas nao cobertura total: codigo sem `avaliar_permissao_cutover()` nao gera shadow. Volume alto de KM e repeticao por operacao merecem monitoramento/retencao.

## Riscos prioritarios observados

1. **Cutover global, nao por usuario.** Todos os pontos que consultam `PERMISSOES_CENTRAL_ENABLED` trocam juntos; nao existe `PERMISSOES_CENTRAL_PILOT_USERS`.
2. **Porta de entrada ERP ainda legada.** `exigir_acesso_erp`, `AcessoErpMixin` e `IdentidadeCorporativaMiddleware` requerem grupos/eligibilidade legados. Um usuario autenticado no AD, mas sem grupo ERP, nao e liberado apenas por override central.
3. **Dashboard global nao usa o codigo `dashboard.global`.** O alcance global e filtros continuam derivados de `usuario_eh_administrativo` em `dashboard_service.py`.
4. **Criacao/autosave nao estao protegidos pelo codigo `relatorios.criar`.** A view usa acesso ERP legado; autosave usa POST + acesso ERP e politica interna de rascunho/relatorio. Com flag global ON, um usuario legado ERP pode chegar a estes endpoints sem evaluator de `relatorios.criar`.
5. **CRUDs financeiros 4C ainda usam `exigir_financeiro`.** Valores, itens e rateios continuam protegidos pelo grupo/admin legado, nao por suas capabilities individuais.
6. **Reabertura permanece legada.** `usuario_pode_reabrir_relatorio()` e uma allowlist por login; a capability `relatorios.reabrir` central nao protege a view nem gera shadow. O middleware exige POST e o workflow valida status, mas a autoridade de usuario continua legada.
7. **Duplicar e PDF cliente nao aplicam suas capabilities dedicadas.** Duplicacao usa visibilidade central/legada e regra de status; PDF cliente usa visibilidade e status aprovado. `relatorios.duplicar` e `relatorios.pdf_cliente` nao sao a decisao efetiva desses endpoints.
8. **Bypass legado na exclusao de rascunho.** `_usuario_pode_excluir_rascunho()` retorna permitido diretamente para administrativo/superuser antes do helper flag-aware; visibilidade e status ainda limitam o caminho, mas capacidade central nao e autoridade exclusiva para esse perfil.
9. **Templates e contexto mistos.** Botoes de edicao e workflow usam helpers; flags gerais de dashboard, financeiro e varias secoes de cadastro usam valores legados. O middleware RO reduz risco de escrita apenas quando flag global esta ON; nao substitui migracao da UI.
10. **Full Access por identidade normalizada.** O helper remove prefixo de dominio e sufixo apos `@`; nomes iguais em dominios/UPNs diferentes podem colidir. Validar lista e unicidade de identidade antes do piloto.
11. **Gestao da Central em preparacao.** Full pode abrir a Central mesmo com flag OFF; os demais dependem da flag e `permissoes.gerenciar`. Overrides alteram shadow imediatamente mesmo quando a decisao produtiva segue legada.

## Referencias de codigo

- `relatorios/services/autorizacao_service.py`: grupos, defaults legados, wrappers, `queryset_relatorios_visiveis()`, `permissoes_usuario()` e decorators.
- `relatorios/services/permissoes_service.py`: `PERMISSOES`, natureza/escopo, `usuario_tem_permissao_central()`, `_usuario_tem_permissao_central_impl()`, `avaliar_permissao_cutover()`.
- `relatorios/services/usuarios_permissoes_service.py`: overrides, dependencias, replicacao, `CODIGOS_CENTRAL_USUARIOS_V1`.
- `relatorios/middleware.py`: `IdentidadeCorporativaMiddleware`, `CadastroObrigatorioMiddleware`, `SomenteLeituraGlobalMiddleware`.
- `relatorios/models.py` e `relatorios/migrations/0061_permissoes_usuario_override_historico.py`: persistencia unica por usuario/codigo e historico.
- `relatorios/management/commands/permissoes_preview_cutover.py`: limites do preview descritos acima.
- `docs/central_permissoes.md`: documentacao previa resume corretamente o status de preparacao, mas nao registra os dados atuais de producao, os bypasses detalhados nem o limite por objeto do preview.
