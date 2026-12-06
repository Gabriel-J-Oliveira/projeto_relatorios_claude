# Mapa de conhecimento para Skills do repositório

As Skills específicas do projeto ficam em `.agents/skills/<nome>/SKILL.md`,
estrutura reconhecida pelo Codex. O mapa separa a Skill já criada das áreas
ainda planejadas; cada pasta mantém suas próprias referências.

| Skill | Estado | Fontes de referência | Escopo sugerido e salvaguardas |
|---|---|---|---|
| `controlsul-design-system` | Criada na Fase 03A | `static/css/custom.css`, `static/css/motion.css`, `templates/base.html`, `templates/partials/_navbar.html`, `docs/analytics-lab/`, `analytics_lab/assets/lab-static/` | Aplicar tokens e componentes existentes por produto; manter tokens do Lab como fonte única; validar claro/escuro e não misturar identidades do ERP e do protótipo. |
| `motion-design` | Criada na Fase 03B | `.agents/skills/motion-design/`, `docs/ai/motion-profile.md` (somente neste ERP) | Especificar intenção, hierarquia, continuidade e coreografia antes da implementação. Acionamento conceitual; sem preferência de framework. |
| `motion-engineering` | Criada na Fase 03B | `.agents/skills/motion-engineering/`, `static/css/motion.css`, `static/js/motion.js`, `analytics_lab/assets/lab-static/lab.mjs` | Implementar no ciclo de vida e stack existentes; ERP e Analytics Lab têm runtimes diferentes. Não adicionar dependências por padrão. |
| `motion-review` | Criada na Fase 03B | `.agents/skills/motion-review/`, `tests_js/motion_browser.cjs`, `analytics_lab/test_*_browser.cjs` | Auditar movimento existente com evidências; separar defeitos reproduzíveis de refinamentos subjetivos. |
| `analytics-dashboard` | Mapeada | `docs/analytics-lab/README.md`, `docs/analytics-lab/analytics-lab-*.md`, `global-theme.md`, `navbar-11.md`, `analytics_lab/test_data.mjs`, `analytics_lab/assets/lab-static/{data,lab,charts,chart-studio}.mjs` | Trabalhar apenas com dados simulados e backend dummy; respeitar semântica de filtros, drill-down e visualizações documentada; nunca conectar o protótipo ao banco do ERP. |
| `visual-quality` | Mapeada | `analytics_lab/test_*_browser.cjs`, `tests_js/*_browser.cjs`, `docs/analytics-lab/README.md`, `analytics_lab/assets/lab-static/identity.css` | Executar smoke local, inspecionar screenshots em tamanhos e temas representativos e relatar limitações; não publicar nem tratar screenshot como substituto de teste funcional. |
| `django-engineering` | Mapeada | `README.md`, `CONTEXTO_PROJETO.md`, `relatorios/services/`, `relatorios/tests.py`, `app_relatorios/settings/`, `docs/central-permissoes/`, `docs/security.md` | Direcionar para serviço e testes proprietários da regra; preservar permissões, workflow, dados históricos e isolamento do banco; usar settings e virtualenv locais explicitamente. |
| `development-delivery` | Mapeada | `docs/analytics-lab/README.md` (execução, empacotamento, ativação/desativação), `analytics_lab/deploy/`, `README.md` (procedimentos do ERP) | Separar commit, push, homologação e produção; validar destino, revisão e conteúdo do pacote; deployment do Lab não pode reiniciar o ERP. Exigir autorização explícita para cada publicação. |

## Compartilhamento futuro com NightOwl

1. Extrair `motion-design`, `motion-engineering` e `motion-review` como pacote genérico, mantendo referências opcionais e links relativos internos às próprias Skills.
2. Levar apenas as três Skills genéricas para uma biblioteca compartilhada; manter perfis (`motion-profile.md`) dentro de cada repositório consumidor.
3. Criar um perfil NightOwl após inspecionar seu produto e stack. “Precision Corporate” é proposta de direção, não regra implementada.
4. Validar roteamento e referências no NightOwl sem copiar tokens, dependências, configurações ou suposições do ERP.
5. Versionar e adotar a biblioteca compartilhada separadamente, com migração reversível e revisão explícita das diferenças locais.

As Skills 03B são genéricas e complementares a `controlsul-design-system`: este último governa identidade e padrões específicos do ERP/Lab; as Skills de motion tratam concepção, implementação e revisão de movimento sem duplicar paletas nem impor aquele design system a outros produtos.

## Validação de acionamento — Fase 03B

| Solicitação conceitual | Acionamento esperado |
|---|---|
| Transformar Connected Tabs | `motion-design` para continuidade/coreografia e `motion-engineering` se a tarefa incluir implementação; consultar o perfil do Analytics Lab, não o do ERP. |
| Coreografar entrada de KPIs | `motion-design` para a sequência e `motion-engineering` para implementá-la; preservar hierarquia e evitar atrasar dados úteis. |
| Expandir contexto de endpoint RMM | `motion-engineering` para a interação e seu lifecycle; carregar `motion-design` se direção/coreografia também for pedida. Inspecionar stack e perfil próprios antes de escolher técnica. |
| Investigar animação lenta | `motion-review` primeiro para evidenciar causa; `motion-engineering` apenas se também houver pedido de correção. |
| Alteração exclusivamente backend | Nenhuma das três Skills de motion; `controlsul-design-system` também não é necessária sem impacto de interface. |

Essa validação verifica limites e roteamento por intenção; não implementa nenhum dos cinco cenários.

## Critério para a próxima fase

Ao transformar um mapa em Skill, manter `SKILL.md` conciso, com descrição de
ativação precisa e passos verificáveis. Referências longas ficam em arquivos
separados dentro da pasta da Skill. Manter comandos e scripts como fonte
executável no repositório em vez de copiá-los para instruções duplicadas.
