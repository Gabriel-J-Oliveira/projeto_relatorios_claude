# Analytics Lab 06 — Petroleum Shell

O Lab 06 adiciona uma estrutura externa compartilhada para todas as abas, sem
reorganizar os gráficos, filtros, indicadores ou métricas do Lab 05. O modo
experimental inicial é **Petroleum Shell**; **Original** permanece disponível
no Design Playground para comparação e restauração. Dados continuam simulados,
sem banco, migration, API de negócio ou integração com o dashboard oficial.

## Composição

| Token / controle | Valor inicial | Finalidade |
|---|---:|---|
| Fundo externo claro | `#D2DAE5` | Moldura da aplicação no tema claro |
| Navegação clara | `#DCE5F1` | Superfície integrada da sidebar |
| Conteúdo claro | `#F8FAFC` | Superfície contínua do workspace |
| Fundo externo escuro | `#202B38` | Estrutura Graphite externa |
| Navegação escura | `#202B38` | Continuidade entre frame e sidebar |
| Conteúdo escuro | `#111315` | Superfície principal escura |
| Azul institucional | `#004664` | Tinta discreta da navegação; o controle varia sua intensidade até 12% |
| Margem do frame | `10px` | Respiro externo; adaptada para `6px` em telas estreitas |
| Raio do frame | `20px` | Cantos da estrutura externa; adaptados para `15px` no mobile |
| Raio do conteúdo | `18px` | Container principal; adaptado para `14px` no mobile |
| Espaço interno | `20px` | Padding do conteúdo; adaptado para `12px` no mobile |
| Contraste entre superfícies | `50%` | Mistura controlada entre conteúdo e navegação |
| Sombra externa | `50%` | Profundidade suave derivada do token de sombra do tema |

As cores da shell são tokens separados das superfícies analíticas do Graphite &
Petroleum. O card financeiro Obsidian, paletas, cores semânticas dos status,
Deep Chromatic e escala sequencial do mapa permanecem como no Lab 05. O azul
institucional é o token existente, sem substituir os acentos cobalto dos
gráficos.

## Estrutura e comportamento

- A sidebar fica integrada ao fundo externo; o cabeçalho e a página ficam numa
  superfície de conteúdo ampla, arredondada e contínua.
- Em desktop, a navegação permanece fixa; a área `main#main-scroll` é o único
  scroller vertical da página. Em telas de até 1040px, a navegação adapta-se
  para uma faixa superior e o conteúdo mantém sua rolagem própria.
- A navegação entre abas retorna o scroller de conteúdo ao início. O
  `ResizeObserver` dos gráficos ECharts acompanha alterações no tamanho do
  workspace, incluindo mudança de shell e viewport; o mapa mantém sua razão de
  aspecto.
- Diálogos nativos usam a top layer do navegador. Dropdowns Tom Select e os
  calendários Flatpickr são anexados a `body`, evitando clipping pelo scroller.
- O modo Original continua usando o fluxo de página anterior e pode ser ativado
  imediatamente pelo playground, sem reload completo.
- A primeira carga lê apenas o valor enumerado `frame` do localStorage para
  evitar flash de shell. O restante dos controles, incluindo valores de
  contraste, raio, margens e sombras, usa o validador existente de aparência.
- Preferências antigas sem propriedades de shell continuam válidas. Ao
  combinar um preset de gráficos existente, a escolha atual da shell é
  preservada; o preset de referência Graphite & Petroleum do Lab 04 restaura a
  estrutura Original.

## Design Playground e portabilidade

O grupo **Estrutura da aplicação** expõe Original/Petroleum Shell e controles
para margem, raios, padding, sombra, contraste e intensidade da tinta petróleo.
Os valores são armazenados junto das preferências visuais existentes e fazem
parte do bundle JSON exportado/importado pelo Chart Studio. Configurações antigas
sem estes campos não resetam a shell escolhida.

## Validação

O teste `analytics_lab/test_shell_browser.cjs` cobre ambos os layouts e temas em
1920×1080, 1600×900 e 1366×768, além de 390×844; navegação, rolagem, overflow,
popovers, calendário, redimensionamento do mapa, persistência e exportação/
importação da configuração.

Screenshots comparativos gerados pelo teste:

- `shell-original-light.png` / `shell-petroleum-light.png`
- `shell-original-dark.png` / `shell-petroleum-dark.png`
- `shell-petroleum-1600-dark.png`
- `shell-petroleum-1366-light.png` / `shell-petroleum-1366-dark.png`
- `shell-petroleum-mobile-dark.png`

## Publicação isolada

A release continua na branch `feature/analytics-lab-01` e no serviço
`analytics-lab-01.service`, sem merge para `main`, sem reinício do serviço do
ERP e sem conexão com banco de produção. Ao empacotar a release, inclua os
assets gerados e ignorados pelo Git (`vendor/`, `geo/` e `manifest.json`); um
arquivo produzido apenas por `git archive` omite esses diretórios e impede a
inicialização do laboratório.
