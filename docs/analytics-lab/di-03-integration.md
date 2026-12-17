# DI-03 — Integração ao ERP

## Estado

A branch parte de `codex/di-02` e incorpora `origin/main` no commit `1d414f6` via merge não-FF. Esta etapa não aplica migrations nem grava no banco produtivo. A superfície autenticada `/analytics-lab/` exige sessão Django e `erp.acessar`, não usa os dados sintéticos do Lab e responde com cache privado desabilitado.

## Integração efetiva

- **Sessão e identidade:** a página usa o login/sessão Django existente, injeta nome e rotas autorizadas e emite CSRF para chamadas same-origin.
- **Permissões:** links são projetados com `usuario_tem_permissao`; a view também exige `exigir_acesso_erp`. A API corporativa conserva autorização por objeto e permite ao criador com capacidade específica listar/retomar seu próprio rascunho, salvo negação explícita de leitura global.
- **Despesas avulsas e Clientes/Parceiros:** o Form Studio preserva a interface homologada e chama `/relatorios/corporativas/api/` para catálogo, rascunho, itens, anexos e envio. No modo integrado, falha de API não abre armazenamento local nem conteúdo demonstrativo. Novos preenchimentos começam vazios. Limites de anexos vêm da configuração Django.
- **Dashboard:** integração ao serviço oficial de métricas concluída na DI-03B; ver matriz e limitações em [DI-03B](di-03b-integration-status.md).
- **Relatórios de viagem, histórico, adiantamentos, cadastros, usuários, permissões, manutenção e ajuda:** continuam navegando para as views oficiais. Isso não é integração das novas UIs ao shell do Lab.
- **Documentos:** geração continua nas ações oficiais. O Lab integrado não implementa cópia ou renderer próprio de PDFs.

## Rotas e contratos utilizados

- Entrada do Lab: `GET /analytics-lab/` (login, acesso ERP, CSRF bootstrap, `Cache-Control: private, no-store`).
- Solicitações corporativas: `/relatorios/corporativas/api/` e subrotas oficiais de catálogo, lista/detalhe, envio e anexos.
- Módulos existentes: `/dashboard/`, `/relatorios/`, `/relatorios/novo/`, `/relatorios/legados/`, `/adiantamentos/`, `/tecnicos/`, `/clientes/`, `/ajuda/`, `/manutencao/`, `/usuarios/`.

## Migration 0066

O backfill combina categorias não vazias do payload e itens persistidos. Categoria única reconhecida mantém modalidade; múltiplas categorias passam a `legado` com classificação histórica `multicategoria`; categoria única desconhecida fica `legado/categoria_nao_classificada`; payload sem categoria identificável fica `legado/sem_categoria_identificavel`. Isso evita conversão arbitrária de solicitações antigas misturadas.

## Validação e limite atual

- SQLite isolado: `manage.py check`, `makemigrations --check --dry-run`, 30 testes de Lab/API corporativa/backfill; 1 teste de concorrência é corretamente ignorado por exigir PostgreSQL.
- Regressão financeira de separação entre reembolso técnico e cobrança ao cliente passou na branch e na base `origin/main` em SQLite.
- JavaScript: `node --check` para `lab.mjs` e `form-studio.mjs` passou.
- GitHub Actions PostgreSQL 16: execução [50079928160](https://github.com/Gabriel-J-Oliveira/projeto_relatorios_claude/actions/runs/50079928160) passou. `makemigrations --check` retornou “No changes detected”; a cadeia completa aplicou 0064, 0065 e 0066; 31 testes passaram, incluindo concorrência com 8 criadores paralelos e a regressão financeira. O PostgreSQL é efêmero do CI. A máquina Windows desta sessão não dispõe de PostgreSQL, Docker/Podman ou WSL.
- Sem usuários de teste criados no banco produtivo, sem migrations ou operações produtivas nesta missão.

## Fronteira da integração / pendências DI-04

As novas solicitações corporativas têm persistência e anexos reais em ambiente Django. As páginas existentes do ERP são acessadas por navegação autenticada; elas não foram convertidas para o shell visual do Lab. Os dashboards do Lab continuam analíticos e sintéticos no modo standalone; no modo integrado, o usuário é encaminhado ao dashboard oficial, sem renderizar métricas fictícias. Não foi criado um novo API de dados para alimentar o dashboard do Lab.

A conferência financeira das solicitações corporativas, workflow de aprovação/rejeição/ajuste, PDFs/snapshots corporativos e quaisquer regras de contabilização seguem fora do escopo e devem ser tratados na DI-04. A etapa também não altera os contratos das páginas oficiais de viagem, cadastro ou permissões.
