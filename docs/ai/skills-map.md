# Mapa de conhecimento para Skills do repositório

As Skills específicas do projeto ficam em `.agents/skills/<nome>/SKILL.md`,
estrutura reconhecida pelo Codex. O mapa separa a Skill já criada das áreas
ainda planejadas; cada pasta mantém suas próprias referências.

| Skill | Estado | Fontes de referência | Escopo sugerido e salvaguardas |
|---|---|---|---|
| `controlsul-design-system` | Criada na Fase 03A | `static/css/custom.css`, `static/css/motion.css`, `templates/base.html`, `templates/partials/_navbar.html`, `docs/analytics-lab/`, `analytics_lab/assets/lab-static/` | Aplicar tokens e componentes existentes por produto; manter tokens do Lab como fonte única; validar claro/escuro e não misturar identidades do ERP e do protótipo. |
| `analytics-dashboard` | Mapeada | `docs/analytics-lab/README.md`, `docs/analytics-lab/analytics-lab-*.md`, `global-theme.md`, `navbar-11.md`, `analytics_lab/test_data.mjs`, `analytics_lab/assets/lab-static/{data,lab,charts,chart-studio}.mjs` | Trabalhar apenas com dados simulados e backend dummy; respeitar semântica de filtros, drill-down e visualizações documentada; nunca conectar o protótipo ao banco do ERP. |
| `visual-quality` | Mapeada | `analytics_lab/test_*_browser.cjs`, `tests_js/*_browser.cjs`, `docs/analytics-lab/README.md`, `analytics_lab/assets/lab-static/identity.css` | Executar smoke local, inspecionar screenshots em tamanhos e temas representativos e relatar limitações; não publicar nem tratar screenshot como substituto de teste funcional. |
| `django-engineering` | Mapeada | `README.md`, `CONTEXTO_PROJETO.md`, `relatorios/services/`, `relatorios/tests.py`, `app_relatorios/settings/`, `docs/central-permissoes/`, `docs/security.md` | Direcionar para serviço e testes proprietários da regra; preservar permissões, workflow, dados históricos e isolamento do banco; usar settings e virtualenv locais explicitamente. |
| `development-delivery` | Mapeada | `docs/analytics-lab/README.md` (execução, empacotamento, ativação/desativação), `analytics_lab/deploy/`, `README.md` (procedimentos do ERP) | Separar commit, push, homologação e produção; validar destino, revisão e conteúdo do pacote; deployment do Lab não pode reiniciar o ERP. Exigir autorização explícita para cada publicação. |

## Critério para a próxima fase

Ao transformar um mapa em Skill, manter `SKILL.md` conciso, com descrição de
ativação precisa e passos verificáveis. Referências longas ficam em arquivos
separados dentro da pasta da Skill. Manter comandos e scripts como fonte
executável no repositório em vez de copiá-los para instruções duplicadas.
