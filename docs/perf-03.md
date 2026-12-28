# PERF-03 — Baseline de performance do RV-v2

## Escopo e método

Benchmark somente de leitura da homologação, release `f9010f7`, executado com Playwright/Chromium autenticado por `storageState` protegido localmente. A suíte registra tempos de navegação e conclusão da interface, latência observada no browser, tráfego aproximado, long tasks, heap e estimativa de frames. Amostras são agrupadas por operação; P95 só é publicado com cinco ou mais amostras. Nenhuma otimização foi feita nesta missão.

Comandos reutilizáveis:

```powershell
npm install --no-package-lock
$env:RV_V2_PERF_STORAGE_STATE = "$env:USERPROFILE\.codex\secure\rv-v2-qa\storage-state.json"
$env:RV_V2_PERF_OUTPUT = "artifacts/perf-03"
$env:RV_V2_PERF_SAMPLES = "3"
npm run perf:rv-v2
```

Para repetir uma operação isolada, defina `RV_V2_PERF_ONLY` com o nome da operação. A sessão fica fora do repositório. A fase de escrita é opt-in (`RV_V2_PERF_WRITE_E2E=1` e `RV_V2_ALLOW_HOMOL_TEST_WRITES=1`) e reutiliza o teste E2E financeiro existente, com marcadores rastreáveis. Operações E2E só devem ser executadas contra homologação.

## Resultados

- 42 grupos de operação consolidados. A maior parte das rotas tem três amostras; P95 não é inferido para esses grupos.
- Sem erros de console e sem respostas HTTP ≥400 na baseline. Três requisições `ERR_ABORTED` foram observadas ao desmontar o iframe de preview PDF durante a navegação para fora da conferência; não houve status HTTP de erro correspondente.
- Login GET frio: mediana 1,782 s, P95 3,120 s (5 amostras), FCP mediano 1,240 s, aproximadamente 725 KB de recursos. Recarregamento com cache: mediana 2,136 s, P95 2,740 s e cerca de 3,7 KB transferidos.
- Shell autenticado: mediana 4,271 s, P95 4,405 s; UI utilizável em 1,399 s; aproximadamente 6,15 MB observados e 12 long tasks medianas.
- Dashboard Visão geral: conclusão mediana 6,064 s; UI utilizável 5,568 s; aproximadamente 6,15 MB, 12 long tasks medianas e 2,874 s acumulados de long tasks. As abas Financeiro, Clientes e Explorador concluíram em 4,393 s, 4,742 s e 4,560 s, respectivamente.
- A troca das abas do Dashboard (quatro estados) levou mediana de 9,477 s; aparência (tema e paleta) 9,257 s. Vinte ciclos de navegação levaram mediana de 20,410 s em três amostras, com 70–83 long tasks e heap final igual ao inicial na precisão observada em cada amostra. O heap inicial variou entre contextos (24,5–31,2 MB), então isso não é suficiente para concluir ausência de vazamento.
- Rotas comuns: Relatórios 2,722 s, Solicitações corporativas 2,335 s, Histórico legado 2,319 s, Adiantamentos 2,441 s, Clientes 1,971 s, Manutenção 2,963 s, Usuários 2,252 s e Permissões 2,374 s.
- Consulta final do relatório 327: 3,090 s; conferência do relatório pendente 341: 2,120 s. O relatório 327 está finalizado; não foi usado como alvo de decisão financeira.
- Requisição autenticada direta ao preview PDF: cinco respostas 200, `application/pdf`, 695.475 bytes e `Cache-Control: private, no-store, max-age=0`; mediana 769 ms, P95 1,545 ms.
- No teste E2E de escrita autorizado, mediana de criação 384 ms, decisões de item 129 ms, consulta final 81 ms, autosave 123 ms (10 amostras; P95 1,811 ms), e PDF/ZIP 1,286 ms. A aprovação final foi o outlier da amostra financeira: 4,585 s. Esses tempos são round-trip observado no navegador, não tempo isolado de aplicação/SQL.

## Gargalos e limites de atribuição

1. **Dashboard:** a rota da Visão geral leva mais tempo até ficar utilizável (5,568 s) que a resposta mediana observada do endpoint de dashboard (`GET /analytics-lab/api/dashboard/`, 48 amostras: 1,656 s, máximo 2,704 s). O restante inclui processamento/renderização e outras operações; é uma pista, não prova de custo exclusivamente frontend.
2. **Inicialização e recursos:** shell observado em torno de 6,15 MB; bundles locais de ECharts, Lucide, Flatpickr, GSAP, Tom Select e `lab.mjs` apresentam latências variáveis no browser. Fontes e ícones também tiveram variância. Cache reduz bastante o tráfego do login, mas o tempo da recarga não caiu na mesma proporção nesta amostra.
3. **Renderização:** long tasks se acumulam no Dashboard (mediana de 12 na visão geral; 23 durante as trocas de abas) e no ciclo de 20 navegações (mediana de 80, com cerca de 14,4 s acumulados na janela de 20 ciclos). Isso merece profiling de main thread; não permite atribuir causa específica sem trace de CPU.
4. **Aprovação final:** o endpoint E2E de aprovação demorou 4,585 s numa amostra. Requer novas amostras controladas e correlação com logs/APM antes de atribuir a banco, geração de snapshot, lock ou rede.
5. **SQL e Nginx:** não foi ativado DEBUG nem alterada configuração. `pg_stat_statements` não estava disponível/confirmado e o formato de access log Nginx verificado não expõe `$request_time`; portanto esta baseline não separa SQL, aplicação, proxy e rede.

FPS, frames lentos e heap são aproximações obtidas via Chromium/`requestAnimationFrame`, não medição de GPU nem perfil de memória. LCP aparece indisponível em algumas navegações pela forma como páginas/tabs do SPA geram entradas de navegação; FCP é reportado quando disponível. Os volumes aproximam `Resource Timing`/`content-length` e podem subestimar cache e compressão. A autenticação AD foi excluída porque está desabilitada na homologação.

## Escritas E2E e limpeza

A execução reutilizou o teste `analytics_lab/test_integrated_review_browser.cjs` (3/3 testes aprovados) e gerou exclusivamente os relatórios identificados `344` e `345` em `rv_v2_homol`. A rotina oficial de limpeza removeu os dois e 35 artefatos dependentes. Um segundo dry-run retornou `Nenhum artefato E2E identificado`. Nenhum outro relatório ou registro financeiro foi alterado.

## Inventário de motion observado

O relatório HTML contém o inventário dos gatilhos verificados: transição do shell/rota; abas e gráficos do Dashboard; tema; paleta; pesquisa/paginação de Relatórios; preenchimento e expansões de formulários. Foram medidos os fluxos de troca de abas, tema/paleta e navegação. A lista de implementação CSS/JS é inventário estático e não prova todas as combinações de animação, tema, paleta ou dispositivo.

## Artefatos

O HTML navegável, screenshots e dados completos desta execução são entregues em `Downloads/RV-v2-PERF-03`. Resultados são evidência interna da homologação e podem conter dados operacionais reais; a pasta local é ACL-restrita. O repositório guarda somente a suíte e esta metodologia, não os resultados, screenshots, sessão ou credenciais.
