# Método visual e proveniência

## Método de trabalho

- Dê nome à intenção da solicitação e ao elemento que deve carregar a maior
  hierarquia. Use conteúdo realista do domínio, sem inventar dados de negócio.
- Antes de adicionar cor, sombra, gradiente, moldura ou animação, verifique que
  função comunica ou melhora. Superfícies compartilhadas podem organizar a
  página melhor que uma sequência de cards idênticos.
- Para crítica, compare o resultado diretamente com o pedido e com estados
  homologados; priorize primeiro falhas de hierarquia, legibilidade,
  funcionalidade, contraste e overflow. Registre polimento como secundário.
- Quando houver navegador local, observe o resultado real, não apenas CSS ou
  screenshot isolado: valide interação correspondente à mudança, tema(s),
  viewport representativo, foco de teclado e `prefers-reduced-motion`.
- Ajuste escopo e esforço à mudança. Uma alteração de token pode pedir uma
  comparação visual curta; um componente compartilhado ou fluxo interativo pede
  verificações funcionais adicionais.

## Princípios Controlsul

Buscar sofisticação corporativa e personalidade cromática sem saturação
indiscriminada; hierarquia editorial sem tornar todo conteúdo um “hero”; curvas,
gradientes, iluminação e sombras apenas quando reforçam estrutura ou estado;
animação coordenada e responsiva à ação; tipografia e espaçamento coerentes com
os tokens existentes. Manter aprovado o que não está no escopo.

Evitar: composição genérica de dashboard SaaS, cards repetidos ou aninhados sem
hierarquia, bordas em excesso, efeitos de vidro indiscriminados, fundo
transparente sem contraste, animações espalhadas ou abruptas, texto/ícones
decorativos sem função, regressão da ordem visual e refinamentos laterais não
solicitados.

## Inspirações estudadas (não instaladas)

Os projetos abaixo foram lidos para extrair ideias gerais, não para copiar seus
textos, assets, scripts, comandos ou implementação. Esta Skill e suas referências
são originais e adaptadas ao ERP e ao Lab.

- [Anthropic `frontend-design`](https://github.com/anthropics/skills/tree/main/skills/frontend-design):
  orientar escolhas por assunto e usuário; decidir deliberadamente tipografia,
  cor e estrutura; planejar e confrontar a direção com o brief; fazer
  auto-crítica visual, responsividade e acessibilidade. A skill consultada
  declara licença Apache-2.0 no próprio pacote.
- [Impeccable](https://github.com/pbakaus/impeccable):
  vocabulário para pedir mudanças estéticas específicas, revisão focalizada de
  um componente e crítica priorizada por impacto, incluindo acessibilidade,
  desempenho, tema e telas menores. O repositório declara Apache-2.0.
- [Google Stitch Skills](https://github.com/google-labs-code/stitch-skills):
  organização modular de workflows de design e separação entre concepção,
  construção e utilitários; as Skills da coleção dependem do Stitch MCP. Aqui
  somente a ideia de workflows especializados é pertinente; não instalar o
  MCP, plugins ou skills. O repositório declara Apache-2.0.

Essas referências inspiram o método, mas não são autoridade sobre a marca,
preferências, arquitetura ou decisões já homologadas da ControlSul.
