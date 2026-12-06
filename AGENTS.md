# Instruções do repositório

## Estrutura e limites

- ERP oficial: aplicação Django em `app_relatorios/` e `relatorios/`; regras de negócio ficam preferencialmente em `relatorios/services/`. Templates e estáticos estão em `templates/` e `static/`.
- Esta branch cobre o ERP oficial. Protótipos analíticos e suas funcionalidades devem permanecer em branches e propostas próprias até revisão explícita; não os trate como parte desta aplicação.
- O backend é Python/Django; o frontend combina templates, Bootstrap, HTMX, Alpine.js e JavaScript em `templates/` e `static/`.
- Use `README.md`, `CONTEXTO_PROJETO.md` e `docs/` como índices. Consulte a documentação da área antes de mudar comportamento nela.

## Desenvolvimento e validação

- ERP local: use a virtualenv existente e settings locais de teste (`app_relatorios.settings.test_sqlite` quando disponível); nunca aponte testes mutáveis para produção.
- Escolha verificações proporcionais ao risco: teste focado para mudanças locais; amplie para contratos compartilhados, workflow, autorização ou fluxos financeiros. Registre falhas preexistentes sem mascará-las.
- Execute `git diff --check` antes de entregar. Inspecione `git status` e o diff; não inclua arquivos gerados, segredos, banco local ou mudanças alheias.

## Convenções duráveis

- Leia os padrões próximos e prefira a arquitetura, helpers e componentes existentes. Mantenha alterações pequenas; não introduza abstrações ou dependências sem necessidade demonstrável.
- Preserve compatibilidade, regras financeiras, workflow, histórico, permissões, acessibilidade e estados claro/escuro. Não altere dados ou regras de produção para satisfazer testes.
- Preserve os tokens e componentes definidos no código do ERP; não replique paletas em instruções ou CSS paralelo.
- Preserve funcionalidades homologadas. Mudanças visuais devem reutilizar o design system existente e receber validação visual representativa.
- Não leia, registre ou versione credenciais. Arquivos de ambiente, configurações locais e dados reais permanecem fora do Git.

## Publicação e entrega

- Não execute deploy, alterações em produção, migrations ou operações de dados sem autorização explícita para aquele escopo. Valide o destino e o diff antes de publicar.
- Faça commit somente quando solicitado, com escopo explícito; nunca inclua alterações preexistentes não relacionadas. Push, merge e deploy são ações distintas e exigem autorização própria.
