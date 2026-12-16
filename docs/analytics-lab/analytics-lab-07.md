# Analytics Lab 07 — Metric Spotlight

O Lab 07 refina a exploração contextual dos quatro KPI cards sem alterar a ordem
dos gráficos permanentes da Visão Geral.

## Interações

- O corpo de cada KPI navega até o gráfico permanente e o destaca; não abre a exploração.
- A ação explícita **Explorar** abre um único Metric Spotlight por vez.
- Explorar outra métrica substitui o painel ativo. O fechamento é explícito e não reaparece
  em atualizações subsequentes.
- Filtros, comparação, tema e Chart Studio preservam a métrica aberta.
- O painel é inserido após a linha de gráficos correspondente e redimensiona o ECharts
  depois da alteração de layout.

## Métricas

Despesas usam barras horizontais divergentes: reduções à esquerda, aumentos à direita,
eixo zero central, período atual e comparativo, valores, percentuais e quantidades. A soma
das diferenças por categoria reconcilia com a diferença entre os totais, usando a mesma
seleção. Sem comparação, não há diferenças estimadas e a consulta ao período comparativo
fica desabilitada.

As explorações de média, relatórios e quilometragem têm indicadores e painéis laterais
específicos. Agrupamentos por categoria, tipo/status, técnico/estado mostram a referência
comparativa quando habilitada. A média inclui mediana e concentração por faixa; relatórios
usam contagem distinta e preservam os status simulados.

## Chart Studio

A família `divergent` oferece `Divergent Gradient`, cores independentes de aumento e redução,
intensidade do gradiente, largura, espaçamento, arredondamento, linha zero, opacidade da
grade, rótulos e tooltips. Os valores são validados e persistidos no mesmo formato das demais
famílias; exportação/importação JSON e presets continuam compatíveis.

## Validação

`test_metric_spotlight.mjs` cobre reconciliação, categorias ausentes e base percentual zero.
`test_metric_spotlight_browser.cjs` cobre separação de navegação/exploração, quatro métricas,
comparação, temas, Chart Studio, resize, viewport móvel e movimento reduzido.

As capturas de homologação são artefatos locais, fora do repositório, e usam somente dados
fictícios do laboratório.

## Publicação isolada

O Lab 07 continua na branch experimental `feature/analytics-lab-01` e é publicado somente
em `/analytics-lab/`, pelo serviço `analytics-lab-01`. Não integrar na `main`, não usar dados
reais, não executar migrations e não reiniciar o serviço oficial do ERP.
