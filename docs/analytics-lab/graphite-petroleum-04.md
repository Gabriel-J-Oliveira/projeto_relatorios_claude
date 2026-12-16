# Analytics Lab 04: Graphite & Petroleum

[Homologação](https://relatorios.control.local/analytics-lab/) na branch
`feature/analytics-lab-01`. A aplicação oficial não usa estes arquivos.
Os dados do laboratório são simulados e o backend não usa banco.

## Identidade e paletas

O azul **#004664** foi amostrado do PNG azul escuro usado no menu do ERP e
confirmado no símbolo vazado da mesma marca. **#164E51** é a cor do
gradiente financeiro do Lab 03; o novo Obsidian mantém essa referência
na iluminação, com a base **#102D25** nos dois temas.

| Papel | Graphite Dark | Petroleum Light |
| --- | --- | --- |
| Fundo | `#0D0F11` | `#EDF1F4` |
| Superfície | `#15181B` | `#F9FAFB` |
| Superfície elevada | `#1D2125` | `#FFFFFF` |
| Bordas | `#292E33` | `#DCE3E8` |
| Texto | `#F1F3F5` | `#182329` |
| Texto secundário | `#A0A8B0` | `#53626E` |
| Cobalto de interação | `#9AB8FF` | `#315BC8` |
| Linha petróleo | `#63B7CC` | `#176581` |
| Verde de feedback | `#76D9B2` | `#116E54` |
| Laranja pontual | `#F5AA47` | `#AD5500` |

Os tokens de superfície, iluminação e gráficos ficam em `identity.css`.
As cores semânticas de status permanecem separadas da paleta de categorias.
O tema altera somente o acabamento, não as agregações. `Balanced` é o
padrão; `Subtle` e `Expressive` alteram os valores dos controles visuais.
Geist e Inter são fontes locais (subconjunto latino, licença SIL OFL incluída);
o Playground também oferece a pilha tipográfica Original.

## Layout e gráficos

- Na Visão Geral, o KPI financeiro permanece independente. Os três
  indicadores complementares compartilham a superfície, mas continuam
  botões distintos com detalhe, sparkline e navegação. A opção **KPIs
  integrados** pode ser desligada.
- Relatórios recentes e status ocupam uma superfície com um divisor. A ordem
  do dashboard, o zoom do mapa, os filtros, a seleção e os registros não mudam.
- **Floating Ring** é a experiência inicial em Composição das despesas no
  estilo recomendado. É aplicável também a Status, com suas cores
  semânticas. Rótulos abaixo de 6,4% são omitidos e o ECharts oculta colisões;
  a informação permanece na legenda e no tooltip. Os arcos não recebem
  ângulo mínimo artificial.
- **Striped Segment** usa decal nativo, com controle de intensidade,
  ângulo, espaçamento, gradiente, opacidade, largura e cantos. Está disponível
  em barras horizontais e composições percentuais. Na comparação horizontal,
  o marcador representa o mesmo agrupamento no período anterior, não uma meta.
- Até cinco períodos no Volume de relatórios usam no máximo 86 px por
  agrupamento, alinhados à esquerda. A largura responde ao redimensionamento;
  datas, séries, seleção e barra de zoom são mantidas. Intervalos maiores
  voltam à largura disponível.

## Persistência e verificação

Design Playground guarda a identidade separadamente dos estilos. A exportação
e a biblioteca do Chart Studio incluem os dois no mesmo JSON. O formato v1
aceita o campo opcional `identity`, com tipos, valores e intervalos validados.
Arquivos antigos continuam importáveis sem substituir a identidade atual.
A identidade **Original** pode ser restaurada pelo Playground; **Original**
na aba Presets restaura só os estilos de gráficos.

Testes: `node --test analytics_lab/test_data.mjs analytics_lab/test_chart_styles.mjs`;
`node analytics_lab/test_identity_browser.cjs`, `test_studio_browser.cjs` e
`test_browser.cjs` com Chrome/Playwright; Django check com as configurações
isoladas do laboratório. Use `LAB_SCREENSHOTS` para as evidências.

Referências de acabamento: [Fintirx](https://dribbble.com/shots/27368102-Fintirx-Fintech-Management-Dashboard-Design),
[Radix Colors](https://www.radix-ui.com/colors), [Lightdash](https://www.lightdash.com/) e
[Shadcn Area Charts](https://ui.shadcn.com/charts/area).
Para as referências não anexadas, foram usadas as descrições da especificação.
