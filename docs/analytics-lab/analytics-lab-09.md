# Analytics Lab 09: Sidebar Studio

Esta rodada adiciona ao Design Playground a seção **Navbar lateral**, mantendo
o corpo analítico, as rotas de navegação e Connected Tabs inalterados.

## Aparência

- Corporate Sapphire é o padrão: base escura `#101B30`, gradiente `#203C65` e
  destaque `#507DB4`.
- Petroleum Obsidian e Deep Atlantic podem ser combinados livremente com a
  identidade padrão.
- Os quatro acabamentos são Original, Deep Gradient, Frosted Glass e Liquid
  Glass. O claro e o escuro têm tokens separados; reflexos do Liquid Glass são
  mais contidos no escuro para preservar o azul profundo.
- O item selecionado usa highlight luminoso sem borda e marcador independente.
  O deslocamento é animado com GSAP, respeitando a navegação existente.
- Paleta, acabamento, cores e controles de superfície/seleção são persistidos
  nas preferências locais e entram no escopo `page` do JSON do Chart Studio.
  A validação da importação aceita apenas enums, faixas, cores hexadecimais e
  booleanos esperados. Preferências anteriores são mescladas aos defaults.

Não há alteração de backend, banco, dependências externas, dados ou componentes
do dashboard oficial.

## Validação

O teste `analytics_lab/test_sidebar_studio_browser.cjs` verifica os três temas
cromáticos, quatro acabamentos, controles ao vivo, seleção única, comparação
claro/escuro, persistência após reload e exportação/importação JSON. O teste
`analytics_lab/test_chart_styles.mjs` cobre a validação dos campos de aparência.

Capturas de homologação geradas pelo teste, em
`analytics-lab-09-evidence`: Liquid Glass claro/escuro, comparação de previews e
capturas dos quatro acabamentos no tema escuro.
