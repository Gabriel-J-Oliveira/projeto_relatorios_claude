# Skills do repositório ERP

As Skills do projeto ficam em `.agents/skills/<nome>/SKILL.md` e são descobertas localmente pelo Codex. Este mapa indica o escopo e as fontes principais; as instruções completas permanecem nas Skills e referências vinculadas.

| Skill | Origem/estado | Escopo e referências |
|---|---|---|
| `controlsul-design-system` | Skill própria do ERP, Fase 03A | Identidade ERP/Analytics Lab e componentes em `static/css/`, `templates/base.html`, `templates/partials/` e `docs/analytics-lab/`. Não misturar identidades de produtos. |
| `analytics-dashboard` | Skill própria, Fase 04 | Princípios de métricas, visualizações e exploração; referências em `.agents/skills/analytics-dashboard/references/`. Semântica fictícia do Analytics Lab está em `docs/ai/analytics-lab-dashboard.md` e não deve ser inferida para o ERP oficial. |
| `motion-design` | Controlsul AI Toolkit 1.1.0 | Concepção e coreografia; consultar o perfil Premium Corporate em `docs/ai/motion-profile.md`. |
| `motion-engineering` | Controlsul AI Toolkit 1.1.0 | Implementação no ciclo de vida e stack existentes; não impõe dependências. |
| `motion-review` | Controlsul AI Toolkit 1.1.0 | Revisão de fluidez, conflitos, acessibilidade e evidências. |
| `fixing-motion-performance` | Externa, MIT, opt-in no Toolkit | Diagnóstico e correção de jank/performance; complementar à revisão geral de motion. |
| `gsap-core`, `gsap-timeline`, `gsap-plugins`, `gsap-performance` | Externas, MIT, opt-in no Toolkit; selecionadas no ERP | Orientação GSAP para os contextos que realmente utilizam GSAP, incluindo o Analytics Lab. Não são dependências do backend nem devem ser propagadas a outros projetos sem avaliar sua stack. |

## Controlsul AI Toolkit

O Toolkit privado está em `https://github.com/Gabriel-J-Oliveira/controlsul-ai-toolkit`, com a branch `main` e tags `v1.0.0` e `v1.1.0`. A versão 1.1.0 contém três Skills próprias de motion e cinco Skills externas catalogadas separadamente. O ERP consome as oito Skills selecionadas pelo lock `.agents/controlsul-ai-toolkit.lock.json`, com procedência e hashes SHA-256.

Para instalação ou atualização, autentique-se no GitHub, clone o Toolkit, faça checkout explícito da tag aprovada e use o sincronizador oficial `scripts/sync_skills.py` com `sync` e depois `check`. Consulte o README do Toolkit para exemplos portáveis. O lock do consumidor registra a versão/commit adotados; a seleção externa é explícita e não há atualização automática.

O ERP mantém `AGENTS.md`, `controlsul-design-system`, `analytics-dashboard` e o perfil Premium Corporate como conhecimento específico do consumidor. A origem e a adoção estão registradas em `docs/ai/harness-roadmap.md`.

## Limites

- Skills de UI não substituem testes, autorização, regras de negócio ou revisão humana.
- Não publicar nos documentos deste mapa resultados do benchmark de motion X/Y/Z; seu registro não faz parte da integração do Harness na `main`.
- Conteúdo do Analytics Lab continua documentação/tooling do protótipo; a aplicação não é incluída nesta consolidação.
