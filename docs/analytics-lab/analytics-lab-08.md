# Analytics Lab 08 — Petroleum Connected Tabs

As cinco visões do dashboard usam uma navegação horizontal conectada à superfície
do conteúdo: Visão geral, Despesas, Clientes, Técnicos e viagens e Explorador.
A view ativa assume o título principal; as demais permanecem como opções menores.
O menu lateral do shell continua reservado à marca e ao retorno ao ERP.

## Comportamento

- A troca de view anima a posição e a hierarquia das abas com GSAP Flip e faz uma
  entrada curta do conteúdo. ECharts recebe `resize` após a mudança de layout.
- Os filtros globais, filtros cruzados, Spotlight, configurações dos gráficos e
  demais dados de navegação permanecem no estado existente do laboratório.
- O Design Playground oferece `Petroleum Connected Tabs`, com modo conectado
  experimental por padrão, restauração do menu lateral original e controles de
  tamanho ativo/inativo, raio das curvas e velocidade.
- Os valores novos fazem parte das preferências JSON já exportadas/importadas pelo
  Chart Studio. `prefers-reduced-motion` remove as transições e a navegação continua
  utilizável por teclado.

## Validação

`analytics_lab/test_connected_tabs_browser.cjs` testa as cinco views, cliques
rápidos, preservação dos filtros, temas claro/escuro, restauração do menu lateral,
movimento reduzido, largura móvel de 390 px e resize do mapa ECharts.
As capturas locais com dados fictícios ficam fora do repositório.

## Publicação

Esta versão permanece isolada na branch `feature/analytics-lab-01` e no serviço
`analytics-lab-01`, em `/analytics-lab/`. Não integra o dashboard oficial, não usa
dados reais, não requer migration e não reinicia o serviço principal do ERP.
