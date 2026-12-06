# Interface do ERP oficial

O ERP oficial usa Django templates, Bootstrap 5.3, Bootstrap Icons, HTMX,
Alpine.js e JavaScript próprio. O esqueleto compartilhado está em
`templates/base.html`; navbar e sidebar ficam nos partials de `templates/`.
Estilos globais estão em `static/css/custom.css` e movimento em
`static/css/motion.css`/`static/js/motion.js`.

## Aplicação

- Estenda Bootstrap e tokens/estilos locais; não introduza uma identidade do
  Analytics Lab na aplicação oficial.
- Preserve o comportamento do tema claro/escuro, responsividade, espaçamento,
  tipografia e estados de foco existentes. Inspecione os seletores e variáveis
  atuais em `custom.css` antes de propor novos tokens.
- Reutilize os partials, utilitários Bootstrap e padrões de interação antes de
  criar componentes paralelos. Não esconda autorização ou validação apenas por
  CSS: a interface complementa, mas não substitui o backend.
- O formulário do relatório contém JavaScript e regras de interação relevantes;
  leia o template, scripts e testes proprietários antes de alterar controles.
- Mudanças de UI não devem alterar permissões, workflow, cálculos, persistência
  ou dados históricos, salvo se a solicitação também pedir essa mudança.

## Referências do produto

- `README.md` e `CONTEXTO_PROJETO.md`: arquitetura, comandos e mapa de módulos.
- `templates/base.html`, `templates/partials/`, `static/css/custom.css` e
  `static/css/motion.css`: composição e estilo global atuais.
- `docs/central-permissoes/`: autorização e visibilidade; consulte quando uma
  ação ou navegação aparecer condicionada a permissões.
