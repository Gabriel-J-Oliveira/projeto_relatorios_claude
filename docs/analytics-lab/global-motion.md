# Global Motion & Appearance

O seletor **Aparência** no cabeçalho aplica modo, paleta do modo ativo e
acabamento da navbar. Os valores vêm de `identity.mjs` e são salvos nas mesmas
preferências do Design Playground. As paletas de cada modo são independentes
entre si; o acabamento é compartilhado. O botão de tema continua disponível.

- Entrada inicial: filtros, indicadores e grupos visíveis entram em sequência.
- Navegação: Connected Tabs preserva o Flip existente; a vista de destino
  recebe uma única sequência GSAP. Gráficos novos iniciam com o bloco
  correspondente e usam a animação nativa do ECharts.
- Atualização parcial: não há nova entrada de página nem espera artificial.
  O ECharts atualiza as séries; os controles e animações contextuais mantêm
  sua própria lógica. A simulação de lentidão continua no Motion Lab.
- Aparência: tema e paleta usam uma revelação circular com origem no controle.
  Acabamento faz uma transição restrita à navbar. A troca não remonta a
  investigação do Financeiro. Navegadores sem View Transition API aplicam
  diretamente a preferência.
- Movimento reduzido: a seleção, a navegação, os popovers e os gráficos
  continuam disponíveis sem a coreografia global.

`lab-motion.mjs` concentra os estágios e interrompe a sequência anterior ao
trocar de aba. Novas vistas com blocos `.panel` herdam a entrada no
`renderPage()`; componentes com motion próprio devem permanecer separados da
coreografia de entrada. `lab-motion.css` contém as transições dos overlays.

Com o Lab local aberto, execute `node analytics_lab/test_global_motion_browser.cjs`.
`LAB_CHROME` seleciona uma instalação de Chrome; `LAB_SCREENSHOTS` habilita
captura, vídeo e trace do Playwright.
