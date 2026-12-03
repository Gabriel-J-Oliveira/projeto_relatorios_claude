# Analytics Lab 02: Visão Geral

A Visão Geral usa a ordem do dashboard do ERP como referência, sem importar seus
settings, serviços ou registros. Filtros e quatro KPIs são seguidos por Relatórios
recentes / Status, Evolução / Composição, Média por categoria / Custo por relatório,
Volume / Quilometragem e, por último, Inteligência territorial. As demais abas e o
Design Playground permanecem disponíveis.

## Regras da simulação

- **Período:** corresponde à data de início do relatório, como no dashboard oficial.
  Não há uma segunda data de referência no laboratório. “Agrupar datas por” muda
  apenas a granularidade do eixo (dia, semana, mês ou ano), sem mudar o recorte.
  A comparação alinha faixas pela posição equivalente nas duas janelas, e o
  tooltip mostra as datas reais da faixa anterior.
- **Técnico reembolsado:** representa uma pessoa vinculada ao relatório, não o tipo de
  reembolso nem necessariamente o técnico responsável. Um relatório pode não ter
  beneficiário. Os cinco status e os quatro tipos usam os rótulos do ERP.
- **Faixas:** valor é o total solicitado do relatório inteiro, incluindo a despesa
  de quilometragem; a distância é o total em km do relatório inteiro. Filtrar uma
  categoria posteriormente seleciona lançamentos, mas não redefine essas faixas.
- **Financeiro:** solicitado soma todos os lançamentos selecionados. Aprovado
  considera os valores efetivamente aprovados. Removido soma cortes ou rejeições
  simulados. Pendências de análise não são remoções. A diferença entre solicitado
  e aprovado, portanto, pode também incluir valores ainda não decididos.
- **Denominadores:** uma despesa para média/mediana por despesa; relatórios
  distintos para custo por relatório; somente relatórios com deslocamento
  selecionado para média de quilometragem. Divisão sem denominador aparece como
  indisponível. Os popups exibem o recorte atual, não o período de comparação.
- **Novo relatório:** o botão cria um rascunho fictício no armazenamento local do
  navegador. Não grava em servidor, não usa dados reais, e o rascunho obedece aos
  filtros. A recarga preserva o rascunho apenas no navegador que o criou.

## Interações

- KPIs levam ao gráfico correspondente e abrem a exploração independente,
  inspirada no [Metrics Catalog](https://www.lightdash.com/metrics-catalog):
  contribuição das categorias, distribuição/mediana, tipo/status ou território.
- Os popups de despesa, relatório e deslocamento têm colunas e filtros próprios.
  Ordenação, pesquisa, filtros e paginação do popup não alteram o dashboard.
- A opção do popup de filtros percorre em tela a distância até o novo campo.
  Os controles existentes são reposicionados com GSAP Flip quando necessário.
- O mapa aproxima a câmera da região, carregando a malha municipal em paralelo.
  O retorno desfaz o zoom, e uma solicitação mais recente substitui a anterior.
  No município, os rankings de clientes e técnicos são simultâneos. A transição
  troca malhas no enquadramento aproximado; não interpola polígonos.
- Aplicar ao dashboard cria chips geográficos próprios. Limpar remove apenas os
  filtros aplicados pelo mapa e mantém filtros manuais e exploração territorial.
  Movimento reduzido elimina deslocamentos animados.

## Publicação e validação

- [Homologação](https://relatorios.control.local/analytics-lab/) no serviço existente
  `analytics-lab-01.service`. A publicação substitui apenas os arquivos do
  laboratório e reinicia esse serviço; a configuração de Nginx não muda.
- Execute `node --test analytics_lab/test_data.mjs` e
  `node analytics_lab/test_browser.cjs`. O [runbook](README.md) descreve as
  variáveis para validar a URL HTTPS com a credencial independente.
- O teste de navegador cobre ordem dos painéis, KPIs, interseção e faixas,
  seleção de status, descarga contextual, movimento do filtro, zoom em ambas
  as direções e regressão nas abas compartilhadas.
- Cálculos, relatórios e mapas são material de homologação, não a contabilidade
  do ERP. Preferências, rascunhos e análises não são compartilhados.
