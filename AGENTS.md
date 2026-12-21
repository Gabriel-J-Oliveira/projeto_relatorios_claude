# ERP / Relatórios

## Estrutura e limites

- A aplicação oficial usa Django em `app_relatorios/` e `relatorios/`. Mantenha regras de negócio em `relatorios/services/` quando couber e siga os padrões de templates, Bootstrap, HTMX, Alpine.js e JavaScript em `templates/` e `static/`.
- O Analytics Lab tem branch, dados de teste e ambiente próprios. Use o runbook do Lab na branch correspondente. Credenciais, dados e serviços do ERP ficam fora do Lab.
- Consulte `README.md` para setup e teste, `CONTEXTO_PROJETO.md` e `docs/` para os contratos da área afetada. Trate decisões de entregas anteriores como histórico e confirme a orientação vigente antes de aplicar um procedimento operacional.

## Desenvolvimento e validação

- Reutilize os componentes e helpers existentes. Preserve regras financeiras, workflow, permissões, histórico, compatibilidade e funcionalidades homologadas.
- Use a virtualenv e os settings locais isolados descritos no README, como `app_relatorios.settings.test_sqlite`. Rode os testes Django focados e amplie a cobertura para mudanças em contratos compartilhados, autorizações ou fluxos financeiros. Use apenas dados de teste.
- Em mudanças de interface, reutilize os tokens e componentes do ERP e valide no navegador os fluxos afetados, incluindo acessibilidade e temas claro e escuro quando relevantes. Consulte os testes em `tests_js/`.

## Entrega e operações

- Confira `git status`, o diff e `git diff --check` antes de entregar. Inclua no commit local autorizado apenas o trabalho da tarefa. Mantenha credenciais, arquivos de ambiente, bancos locais e artefatos gerados fora do commit.
- Confirme destino e escopo para push, merge, deploy ou operações com dados reais. Publicação, mudanças em produção e aplicação de migrations em ambientes operacionais exigem autorização explícita.
