# DI-03C FINAL: estado da integracao

Base: `codex/di-03b`, a partir de `0dcfffe`. A main remota estava em
`73ffdf0`, ja incorporada na branch no inicio da rodada.

| Area | Estado nesta rodada |
| --- | --- |
| Shell | Relatorios e rotas diretas carregam sem depender da resposta do dashboard. O historico do navegador restaura a tela ativa. Os aliases sao exclusivos do settings RV-v2. |
| Dashboard | Mantidos os componentes e contratos anteriores. Nao foram concluidos o refresh apos operacoes e a auditoria completa de filtros, metricas e disponibilidade. |
| RV operacional | Mantidos listagem, V1, autosave, duplicacao, exclusao, localidades e envio ja existentes. Edicao de RV com comprovantes persistidos continua limitada no V1. |
| Consulta RV | Novo acesso direto pelo shell, separado da previa. Exibe contexto, valores autorizados, comprovantes e links oficiais de PDF/ZIP. O resumo de finalizados usa o servico da consulta oficial, que prioriza snapshot. Nao substitui a consulta final homologada com itinerario, rateios e historico completos. |
| Conferencia | Nao integrada nesta rodada. As rotas oficiais foram preservadas para nao perder operacoes existentes. |
| Historico legado | Listagem, pesquisa, paginacao e detalhe operacional no shell, com o mesmo escopo do Django. Dados monetarios do legado ainda nao foram adaptados. |
| Despesas avulsas e Clientes e Parceiros | Integracao anterior preservada; nenhuma regra nova introduzida. |
| Adiantamentos, Tecnicos, Clientes, Usuarios, Permissoes, Manutencao e Ajuda | Ainda usam as paginas oficiais na homologacao; nao contabilizados como integrados ao shell. |
| Base | Atualizacao da copia pseudonimizada nao executada; nenhuma leitura ou alteracao na producao. |

Validacao: suite `analytics_lab.tests` no PostgreSQL temporario em Linux.
Playwright com assets candidatos servidos apenas no contexto do navegador,
sessao autenticada e listagem real de homologacao: larguras de 1440 e 390 px,
API de dashboard indisponivel, navegacao voltar/avancar e recarga de Relatorios.
Isso nao equivale a uma validacao ponta a ponta dos modulos novos no servidor.
