# QA-02 · Consolidação RV-v2

## Base e integração

- Base funcional: `codex/di-04f-integration` (`29d1401`), correspondente à
  integração corporativa publicada no serviço isolado `rv-v2`.
- QA-01: `codex/qa-01` (`aaa5bd7`), incorporada em `50430e6`. Inclui o runner
  Playwright, relatório HTML e fallback compatível com os tipos de comprovante
  corporativo no serializer do Dashboard.
- DI-04E.1: `codex/di-04e1-corporate-integrity` (`85245f1`), incorporada em
  `d302903`. Inclui snapshot financeiro corporativo versionado e migration
  `0071_snapshot_financeiro_corporativo`.
- Correções visuais DI-04F que ainda estavam no checkout de trabalho foram
  transferidas para a worktree isolada QA-02; não foram alterados os arquivos
  nem o checkout daquela sessão.
- `origin/main` aponta para `27db531` e não é ancestral da base RV-v2. A
  comparação mostra remoções extensas de módulos e arquivos da V2. Não foi
  mesclada, pois substituiria a linha funcional de homologação por uma base
  divergente e removeria o escopo a preservar.
- A revisão publicada deve ser identificada pelo SHA e pelo conteúdo servido,
  não apenas pelo texto histórico de `/opt/rv-v2/REVISION`.

## Validação local

- `manage.py check` com settings SQLite isolado: aprovado.
- Testes Django corporativos e Analytics Lab: 48 aprovados, 3 skips esperados
  (coberturas específicas de PostgreSQL/WeasyPrint indisponíveis no Windows).
- `npm run test:lab:unit`: 35/35 aprovados.
- `node --check` nos runners QA-01 e integrado e nos módulos JS alterados:
  aprovado.
- `makemigrations --check --dry-run`: sem alterações de modelo. A checagem de
  histórico PostgreSQL local não foi possível porque não há PostgreSQL local.
- `git diff --check`: aprovado.

## Homologação autenticada

O runner existente é `analytics_lab/test_qa01_browser.cjs`; o caso de escrita
usa `test_integrated_review_browser.cjs` e exige login autorizado e a flag de
escrita explícita para o host RV-v2. Ele mantém cookies apenas em memória e
produz `artifacts/playwright/qa-01/index.html`, `results.json` e evidências de
falha.

Os relatórios criados pelo caso integrado usam o prefixo `RV-V2-E2E`. A
limpeza é restrita a `rv_v2_homol` pelo comando
`limpar_relatorios_e2e --confirmar`; o wrapper do host executa a limpeza mesmo
se o Node sair com erro. Após uma execução do runner Playwright na estação, a
mesma limpeza restrita deve ser executada no host em bloco de finalização, e
os IDs/contagem devem ser verificados antes/depois. Não se deve usar a limpeza
em outra base.

## Publicação

Preencher esta seção com o SHA implantado, backup, migrations, health checks,
ativos servidos e resultado do runner autenticado após a publicação. Não
considerar a homologação automatizada concluída antes dessa validação.

