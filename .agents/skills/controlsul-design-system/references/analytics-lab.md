# Analytics Lab: decisões e fonte de verdade

O Analytics Lab é protótipo isolado com dados fictícios e backend dummy. Não o
confundir com o dashboard oficial, nem conectar a banco, sessão, API ou dados
reais do ERP.

## Identidade homologada

- Dez paletas globais: escuro `Corporate Sapphire`, `Corporate Steel`,
  `Sapphire Metal`, `Petroleum Obsidian`, `Deep Atlantic`; claro `Silver
  Metallic`, `Titanium`, `Petroleum Ice`, `Sapphire Ice`, `Pearl Obsidian`.
- `Sapphire Metal` corresponde à variante 03 atual. Não criar outra opção nem
  restaurar os valores anteriores.
- Os hex, defaults por tema e cinco acabamentos da navbar
  (`Liquid Glass`, `Anodized Metal`, `Lateral Sweep`, `Satin`, `Matte`) são
  definidos em `analytics_lab/assets/lab-static/identity.mjs`. Consulte o
  código em vez de copiar tokens para instruções ou CSS paralelo.
- `identity.css` deriva tons de apoio e aplica as identidades. Tema/paleta
  global não substituem paletas, escalas semânticas, sparklines ou estilos do
  Chart Studio (`chart-styles.mjs`, `chart-studio.mjs`). Preferências usam
  escopos/armazenamentos separados; preserve essa independência.
- O marcador luminoso de seleção da navbar é um componente independente do
  acabamento; seus valores-base e migração de preferências antigas estão em
  `identity.mjs`, com pintura em `identity.css` e aplicação em `lab.mjs`.

## Composição e componentes

- **Petroleum Shell** é a moldura compartilhada, com navegação lateral e área
  de trabalho contínua. O modo Original permanece como alternativa. O shell
  não deve reescrever o layout interno dos gráficos nem as cores analíticas.
- **Connected Tabs** são a navegação horizontal integrada à superfície do
  conteúdo. O estado ativo, a geometria e a troca de conteúdo são coordenados;
  GSAP Flip mantém transições de layout, com resize de ECharts após mudanças.
- **Graphite & Petroleum** é a identidade de interface atual no código
  (`data-identity="graphite"`); o card financeiro protagonista usa a superfície
  verde Obsidian. Preserve-o ao trocar paletas globais.
- KPI cards têm hierarquia própria: o total solicitado é o indicador herói;
  sparklines ocupam sua faixa, textos e ações não devem se sobrepor. Consulte
  `lab.mjs`, `lab.css` e `identity.css` antes de mexer na composição.
- Ritmo de espaçamento, escala tipográfica, raios e superfícies usam custom
  properties em `lab.css`; preferências e limites dos controles ficam em
  `identity.mjs`. Consulte esses tokens diretamente ao ajustar densidade ou
  legibilidade, sem criar uma segunda tabela de valores.
- **Design Playground** controla identidade global, shell/navbar e demais
  preferências. Aplique somente os campos relacionados à tarefa e preserve
  importação/exportação, persistência e configurações gráficas existentes.

## Decisão não confirmada

Não foi encontrada, no código, nos documentos atuais nem no histórico
disponível desta branch, uma definição chamada **Executive Editorial**. Não a
trate como identidade homologada nem a equipare a Graphite & Petroleum. Peça
uma referência aprovada ou registre a nova direção explicitamente como
proposta antes de implementá-la.

## Documentação complementar

- `docs/analytics-lab/global-theme.md`: paletas, defaults e independência dos
  gráficos.
- `docs/analytics-lab/navbar-11.md`: identidades escuras, acabamentos e
  marcador.
- `docs/analytics-lab/analytics-lab-06.md`: Petroleum Shell.
- `docs/analytics-lab/analytics-lab-08.md`: Connected Tabs.
- `docs/analytics-lab/analytics-lab-09.md` e `analytics-lab-10.md`: histórico
  do Design Playground e refinamentos. Se um detalhe histórico divergir do
  código atual, prevalecem os tokens/componentes atuais e a aprovação mais
  recente.
