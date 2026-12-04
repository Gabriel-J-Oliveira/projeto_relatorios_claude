# Analytics Lab 05: consolidação visual

Esta rodada mantém o dashboard do Lab 04 reconhecível e concentra-se no
acesso ao Chart Studio, paletas analíticas e restauração/exportação de presets.
O ambiente continua isolado, com dados simulados e sem banco de dados.

## Identidade institucional

O token institucional de azul petróleo é `#004664`, definido como `--petroleum`
em `analytics_lab/assets/lab-static/identity.css`. O Lab 04 registra que esse
valor foi amostrado do azul escuro do menu do ERP e conferido no símbolo da
marca. O checkout do laboratório não contém um arquivo-fonte independente do
logo Controlsul para nova amostragem; portanto, a referência confirmada aqui é
o token oficial já consolidado no ERP/laboratório. `#164E51` é uma referência
do acabamento financeiro anterior, não o azul institucional.

## Tokens de tema

| Token / papel | Graphite Dark | Petroleum Light | Finalidade |
|---|---:|---:|---|
| `--petroleum` | `#004664` | `#004664` | Azul institucional, símbolo e identidade |
| `--bg` | `#0D0F11` | `#EDF1F4` | Fundo da página |
| `--surface` | `#15181B` | `#F9FAFB` | Superfícies estruturais |
| `--elevated` | `#1D2125` | `#FFFFFF` | Superfície elevada e diálogos |
| `--soft` | `#21262B` | `#EAF0F5` | Estados suaves e controles |
| `--text` | `#F1F3F5` | `#182329` | Texto principal |
| `--muted` | `#A0A8B0` | `#53626E` | Texto auxiliar |
| `--line` | `#292E33` | `#DCE3E8` | Divisores e bordas |
| `--accent` | `#9AB8FF` | `#315BC8` | Interação, foco e cobalto |
| `--petroleum-line` | `#63B7CC` | `#176581` | Linhas de identidade e séries temporais |
| `--green` | `#76D9B2` | `#116E54` | Feedback positivo |
| `--orange` | `#F5AA47` | `#AD5500` | Destaques pontuais |
| `--wash` | `#3B4F6C` | `#A7C3EB` | Mistura localizada em superfícies |
| `--light-ray` | `#69788A` | `#B1C6E8` | Brilho radial discreto |
| `--shade` | `#030405` | `#153351` | Sombra e profundidade |
| `--tooltip` | `#22282E` | `#FFFFFF` | Fundo de tooltip |
| `--obsidian` | `#102D25` | `#102D25` | Base do card financeiro protagonista |
| `--obsidian-ref` | `#164E51` | `#164E51` | Referência de iluminação do card financeiro |
| `--hero-line` | `#68DFBD` | `#68DFBD` | Linha luminosa do KPI financeiro |

Valores de superfície e identidade vêm de `identity.css`; os temas Original
mantêm seus próprios tokens em `lab.css`. No tema claro Original, por exemplo,
`--bg:#F4F6F9`, `--surface:#FFFFFF`, `--text:#171F2E` e `--accent:#315EE3`.

## Paletas

| Nome | Tema claro | Tema escuro | Uso |
|---|---|---|---|
| `Graphite categorical` | `#285CAA`, `#188369`, `#7954AE`, `#A55712`, `#247B91`, `#A54965`, `#657589` | `#719CF8`, `#49B999`, `#B391E0`, `#E4A153`, `#59C1D1`, `#E48199`, `#A0ADBB` | Categorias padrão da identidade Graphite |
| `Deep Chromatic` | `#356CB5`, `#278B79`, `#A9741F`, `#7959AD`, `#B45365`, `#24798A`, `#687786` | `#6F9FE0`, `#45AD94`, `#D6A14B`, `#A78BDD`, `#DB7182`, `#57B4C5`, `#A0ADBA` | Alternativa encorpada para gráficos categóricos |
| `Ardósia` | `#526FBB`, `#288D84`, `#8A69BC`, `#B77731`, `#4888B4`, `#B6657B`, `#6B7D96` | Mesmas cores categóricas; o tema muda as superfícies | Alternativa persistente do Chart Studio |
| `Costa` | `#157F91`, `#4273CE`, `#308966`, `#A270CA`, `#B86E31`, `#B35070`, `#627B91` | Mesmas cores categóricas; o tema muda as superfícies | Alternativa persistente do Chart Studio |

As paletas categóricas não substituem os status nem a escala sequencial do
mapa. Status permanece: rascunho cinza (`#64748B` / `#9EABC0`), conferência
amarelo (`#A66D00` / `#E6BF52`), ajuste laranja (`#CB5A10` / `#ED8C43`),
aprovado verde (`#15815A` / `#48BA87`) e rejeitado vermelho
(`#BC3D50` / `#ED7A87`) em claro/escuro. A aplicação global ignora status e
visualizações territoriais; o mapa conserva sua escala sequencial própria.

## Acabamento e tipografia

- Card financeiro: gradiente radial com `--obsidian-ref`, base Obsidian,
  texto claro, borda verde escura e linha `--hero-line`.
- Painéis: gradiente linear de 145 graus; brilho radial localizado no canto
  superior; nunca uma camada decorativa global.
- Sombra Graphite: `0 9px 24px` com `--shade`, ponderada por `--depth`.
- Borda Graphite: mistura de `--line` com transparência por `--edge-strength`.
- Brilho interativo: `0 0 18px` derivado de `--accent` e `--glow`.
- Parâmetros homologados Balanced: gradiente `0.67`, brilho `0.29`,
  profundidade `0.48`, borda `0.67`, raio `14px`, vidro `0.07`, cobalto `0.72`.
  Subtle/Expressive permanecem disponíveis.
- Fontes locais: Geist ou Inter, ambas com subconjunto latino e licença OFL;
  Original continua usando a pilha do sistema.
- Controles mantêm foco visível, feedback de hover discreto e respeitam
  `prefers-reduced-motion`; interações usam o token rápido de `180ms` e
  atualização de `380ms` do laboratório.

## Chart Studio e presets

O botão compacto **Personalizar gráficos** fica abaixo do título/subtítulo da
Visão Geral e antes dos filtros, alinhado ao início do conteúdo. Ele fica
oculto nas demais abas; o Design Playground preserva sua entrada existente.
No Studio, Deep Chromatic oferece variantes por tema, comparação A/B com paletas
independentes e aplicação por gráfico, família ou globalmente. Preferências
anteriores não são substituídas ao abrir a página. A aplicação global exclui
status e território.

O preset **Graphite & Petroleum — Referência homologada** representa os tokens,
tipografia e estilos de gráfico recomendados do Lab 04. A escolha explícita no
Design Playground restaura esse estado; apenas carregá-lo não muda preferências.
Os presets Original, Soft Finance, Modern Data, Editorial e demais opções
continuam disponíveis. Exportar/Importar do Studio agora agrega identidade da
página, opções de acabamento e estilos de gráfico. Bundles JSON v1 antigos
sem a seção opcional `page` continuam válidos e não limpam as preferências atuais.

## Evidências e validação

Os screenshots esperados para esta rodada são `17-visao-geral-claro`,
`18-visao-geral-escuro`, `20-deep-chromatic-comparacao-clara`,
`21-deep-chromatic-comparacao-escura` e `22-preset-referencia-homologada`,
gerados pelo teste Playwright quando `LAB_SCREENSHOTS` aponta para um diretório.
Os dados são exclusivamente simulados. A implementação permanece somente na
branch do laboratório; não modifica o dashboard oficial nem acessa banco real.
