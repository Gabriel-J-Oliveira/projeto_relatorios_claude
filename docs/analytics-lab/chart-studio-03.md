# Analytics Lab 03: Chart Studio

[Homologação](https://relatorios.control.local/analytics-lab/) na branch
`feature/analytics-lab-01`, com a mesma autenticação independente. O dashboard
oficial não usa estes arquivos. O backend do laboratório continua sem banco.

## Alterações na Visão Geral

- Status: diâmetro desenhado de cerca de 155 para 196 px no desktop no preset
  recomendado. A legenda mantém quantidades, percentuais e o texto do status.
  As cores semânticas são usadas no donut, na segmentação do Volume e nas
  etiquetas dos relatórios recentes, com tons ajustados por tema.
- KPI Relatórios: a ação principal navega ao Volume e o destaca. A segmentação
  por tipo/status está no próprio gráfico permanente. O botão **Explorar
  relatórios** abre o Spotlight sob demanda, sem alterar o recorte.
- Mapa nacional: ajuste de altura útil e de `layoutSize`, com escala proporcional
  aproximadamente 30% maior no desktop. O foco por coordenadas, troca de malha,
  retorno animado e tratamento de respostas desatualizadas não foram redesenhados.
- Inclusão de filtros: aproximadamente 700 ms, com deslocamento e escala da
  cópia visual e opacidade na troca para o campo. As medidas principais são
  tomadas antes da animação e a recomputação do dashboard é deferida. Movimento
  reduzido mantém o mesmo resultado sem percorrer a trajetória.

## Estilos e escopos

| Família | Estilos |
|---|---|
| Barras verticais | Classic, Capsule, Soft Gradient, Ghost, Striped, Lollipop |
| Evolução | Classic, Aurora, Highlighted, Dual Line, Dot Line |
| Radiais | Original, Soft Ring, Thin Ring, Segmented Bar, Multi Ring |
| Horizontais | Classic, Gradient Ranking, Bullet Chart, Soft Progress, Editorial, Capsule |
| Sparklines | Classic, Aurora compacto, Dot Line, Editorial |
| Legendas, tooltips e grades | Original, Soft, Editorial |

Presets: **Original**, **Soft Finance**, **Modern Data**, **Editorial**.
O primeiro acesso usa a combinação recomendada de Soft Finance e Modern Data.
Original restaura o acabamento de referência sem reverter correções desta etapa,
como cores semânticas e vínculo do KPI. Aplicar preset substitui a personalização
da Visão Geral. Uma configuração individual tem prioridade sobre a família; o
comando **Toda a família** substitui também os ajustes individuais daquela família.
Restaurar gráfico remove só seu ajuste; restaurar família remove os ajustes
daquele grupo. Restaurar preset limpa os ajustes mantendo o preset aplicado.

As miniaturas e as prévias A/B são gráficos ECharts reais, com amostras extraídas
do mesmo dataset fictício. A/B compartilha dados, recorte e escala. Tema, modo
isolado/em card, amostra reduzida e série comparativa são controles da prévia,
sem alterar os filtros do dashboard. Sliders redesenham as instâncias atuais;
as instâncias da galeria são descartadas ao fechar ou trocar de família.

Ghost usa o domínio visível do eixo como trilho, não uma meta de negócio.
Bullet marca o valor do mesmo agrupamento no período comparado, quando presente.
Multi Ring fica **somente na prévia**: “Valor aprovado / solicitado em relatórios
finalizados” e “Relatórios em conferência / relatórios no recorte” têm referências
próprias. Não substitui um donut de composição e não entra no A/B desse donut.
Highlighted pode mostrar a série fora do recorte como contexto visual; ela não
entra nos KPIs, nas comparações do recorte nem na consulta de registros.

## Persistência, validação e operação

- As preferências e configurações nomeadas são locais ao navegador. Exportar
  JSON exporta os estilos já aplicados, não dados, filtros nem credenciais.
  A importação valida versão, escopos, destinos, estilos, cores e faixas antes
  de substituir a configuração.
- Validação: `node --test analytics_lab/test_data.mjs analytics_lab/test_chart_styles.mjs`,
  `node analytics_lab/test_browser.cjs` e `node analytics_lab/test_studio_browser.cjs`.
  Os testes reais verificam a equivalência A/B, cliques com cross-filtering,
  reconciliação dos registros, restauração, persistência e movimento reduzido.
- Publicação: somente arquivos do laboratório e reinício de
  `analytics-lab-01.service`. Nenhuma configuração do Nginx, dependência nativa,
  migration ou reinício do Gunicorn oficial é necessário. A release anterior é
  mantida separadamente no diretório do laboratório.

A galeria usa [BoardUI](https://www.boardui.com/pt-br) e [Tremor](https://www.tremor.so/)
como referências de composição; áreas e tooltips foram estudados em
[Shadcn Charts](https://ui.shadcn.com/charts/area), com execução nativa pelo
[ECharts](https://echarts.apache.org/examples/en/index.html).
