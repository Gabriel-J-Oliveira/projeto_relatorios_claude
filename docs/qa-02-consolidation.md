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
- Três cenários restantes revelaram um erro de expectativa do runner (rota
  inicial de lazy loading), outro estado de menu (modalidade) e um asset real
  ausente (`/rv-v2/static/images/favicon.ico`). O runner foi ajustado para
  iniciar na rota observada, testar o submenu aberto e capturar URLs de falhas
  sanitizadas. A repetição final deve ser feita após nova sessão autenticada.
- O asset ausente decorreu da falta de `BASE_DIR/static` em `STATICFILES_DIRS`
  das settings isoladas. A correção foi adicionada às settings da RV-v2, com
  prioridade para os assets do Lab em colisões, sem alterar a V1. `findstatic`
  confirmou a origem esperada e o SHA-256 de `lab.mjs` coletado corresponde ao
  bundle versionado.

O runner é `analytics_lab/test_qa01_browser.cjs`; o caso de escrita usa
`test_integrated_review_browser.cjs`. A autenticação é mantida apenas em
memória. O filtro `RV_V2_E2E_ONLY` permite repetir somente cenários afetados.

## Publicação

- Banco isolado: `rv_v2_homol`; migration `0071_snapshot_financeiro_corporativo`
  aplicada somente nele.
- Backup pré-publicação do banco:
  `/opt/rv-v2/backups/rv-v2-pre-qa02-db-20261228T134931Z.dump`.
- Backup pré-publicação do código:
  `/opt/rv-v2/backups/rv-v2-pre-qa02-code-20261228T135117Z.tar.gz`.
- SHA atual: `2ba11bf8968507157b6799a5cd0d0c6abcb9ac38`.
- `rv-v2.service` ativo; login GET 200, acesso não autenticado ao Lab 302 e
  assets Lab sob `/rv-v2/static/` 200. Configuração AD e ERP produtivo
  permaneceram intocados.
- Settings publicadas somente em `/opt/rv-v2/app`; `collectstatic` copiou 188
  assets no primeiro passe e `findstatic` confirmou `images/favicon.ico` de
  `app/static` e `lab-static/lab.mjs` de `analytics_lab/assets`. Ambos respondem
  HTTP 200; o hash do módulo coletado corresponde ao bundle versionado.
- A repetição final dos três cenários foi iniciada, mas a janela Playwright
  permaneceu no login e expirou após 300 s. Ficou registrada como dependente da
  autenticação manual nessa janela; saúde do serviço e verificações locais
  permaneceram aprovadas.
