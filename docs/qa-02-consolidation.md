# QA-02 · Consolidação RV-v2

## Base e integração

- Base funcional: `codex/di-04f-integration` (`29d1401`), publicada no serviço
  isolado `rv-v2`.
- QA-01 (`codex/qa-01`, `aaa5bd7`) integrada em `50430e6`, com runner
  Playwright, relatório HTML e fallback de comprovantes corporativos.
- DI-04E.1 (`codex/di-04e1-corporate-integrity`, `85245f1`) integrada em
  `d302903`, incluindo snapshot financeiro corporativo e migration
  `0071_snapshot_financeiro_corporativo`.
- Correções DI-04F da worktree independente foram transferidas sem alterar
  aquele checkout.
- `origin/main` (`27db531`) não é ancestral da base RV-v2 e sua integração
  removeria módulos V2. Não foi mesclada.

## Validação local

- Django: 48 testes aprovados, 3 skips esperados (dependências de
  PostgreSQL/WeasyPrint específicas do Linux).
- Analytics Lab unit: 35/35 aprovados.
- `manage.py check`, verificações JS, `makemigrations --check --dry-run` e
  `git diff --check`: aprovados; sem alterações de modelo.

## Homologação autenticada

- A primeira rodada Playwright passou pelos indicadores do Dashboard e pelo
  fluxo financeiro integrado: aprovação parcial, rateio, snapshots, anexos,
  PDFs/ZIP e limpeza de teste. O Dashboard não retornou HTTP 500.
- Os registros E2E 342 e 343, criados nessa rodada em `rv_v2_homol`, foram
  removidos pelo comando restrito `limpar_relatorios_e2e --confirmar`; a
  verificação subsequente `--dry-run` encontrou zero registros. Nenhum registro
  importado da produção ou inserido manualmente foi alvo da limpeza.
- Shell/navegação e modalidades passaram após a correção do asset e dos
  seletores do teste. O caso lazy-loading então revelou duas requisições reais
  prematuras: `init()` carregava os datasets do dashboard antes de avaliar a
  rota restaurada. A inicialização agora consulta os datasets somente se o
  dashboard for a rota inicial; em rotas internas, busca-os ao abrir Dashboard.
  A repetição direcionada passou: zero datasets em Relatórios e duas chamadas
  ao entrar no Dashboard. Resultado consolidado dos três cenários: 3/3.
- O asset ausente decorreu da falta de `BASE_DIR/static` em `STATICFILES_DIRS`
  das settings isoladas. A correção foi adicionada às settings da RV-v2, com
  prioridade para os assets do Lab em colisões, sem alterar a V1. `findstatic`
  confirmou a origem esperada e o SHA-256 de `lab.mjs` coletado corresponde ao
  bundle versionado.

O runner é `analytics_lab/test_qa01_browser.cjs`; o caso de escrita usa
`test_integrated_review_browser.cjs`. O runner valida primeiro o shell e o
usuário no estado salvo; a sessão fica em
`%USERPROFILE%\.codex\secure\rv-v2-qa\storage-state.json`, fora do repositório,
com ACL limitada à conta local. Se o estado expirar, solicita login manual uma
vez e revalida antes de executar. `RV_V2_E2E_ONLY` repete cenários seletivos;
o relatório mantém os resultados prévios e substitui apenas os casos repetidos.

## Publicação

- Banco isolado: `rv_v2_homol`; migration `0071_snapshot_financeiro_corporativo`
  aplicada somente nele.
- Backup pré-publicação do banco:
  `/opt/rv-v2/backups/rv-v2-pre-qa02-db-20261228T134931Z.dump`.
- Backup pré-publicação do código:
  `/opt/rv-v2/backups/rv-v2-pre-qa02-code-20261228T135117Z.tar.gz`.
- SHA atual: `f9010f7bd90ca4a8ca5426ffad5f5a4de408bc77`.
- `rv-v2.service` ativo; login GET 200, acesso não autenticado ao Lab 302 e
  assets Lab sob `/rv-v2/static/` 200. Configuração AD e ERP produtivo
  permaneceram intocados.
- Settings publicadas somente em `/opt/rv-v2/app`; `collectstatic` copiou 188
  assets no primeiro passe e `findstatic` confirmou `images/favicon.ico` de
  `app/static` e `lab-static/lab.mjs` de `analytics_lab/assets`. Ambos respondem
  HTTP 200; o hash do módulo coletado corresponde ao bundle versionado.
- A repetição final dos três cenários usou o storageState; o preflight confirmou
  autenticação pelo seletor `#navigation` e pelo nome de usuário,
  e armazenada localmente fora do Git. Os três cenários direcionados foram
  consolidados em `artifacts/playwright/qa-01/index.html`; as evidências
  diagnósticas anteriores permanecem linkadas no índice.
- A prévia final `limpar_relatorios_e2e --dry-run` na base isolada retornou
  nenhum artefato; nenhum dado foi apagado nesta rodada.
- Pacote navegável do relatório, JSON, screenshots e traces copiado para
  `C:\Users\gabriel.oliveira\Downloads\RV-v2-QA-02` com ACL restrita à conta
  local. O `storage-state.json` permanece fora da pasta do projeto e do Git.
