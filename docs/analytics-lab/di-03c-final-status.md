# DI-03C FINAL: estado da integracao

Base: `codex/di-03b`, a partir de `0dcfffe`. A main remota estava em
`73ffdf0`, ja incorporada na branch no inicio da rodada.

| Area | Estado nesta rodada |
| --- | --- |
| Shell | Relatorios e rotas diretas carregam sem depender da resposta do dashboard. O historico do navegador restaura a tela ativa. Os aliases sao exclusivos do settings RV-v2. |
| Dashboard | Mantidos os componentes e contratos anteriores. Nao foram concluidos o refresh apos operacoes e a auditoria completa de filtros, metricas e disponibilidade. |
| RV operacional | Mantidos listagem, V1, autosave, duplicação, exclusão, localidades e envio. O editor carrega comprovantes persistidos de despesas e chama a remoção oficial. Arquivos novos antes do primeiro salvamento continuam locais. Busca Geoapify requer uma chave própria `RV_V2_GEOAPIFY_API_KEY`. |
| Consulta RV | Contexto, resumo oficial, decisões por despesa, histórico, rateios consolidados, itinerário e reabertura autorizada. Traçados do snapshot; sem base cartográfica. PDF interno e ZIP de clientes do RV de ID 303 responderam 200 no navegador. A composição completa homologada não foi portada. |
| Conferência | Estação homologada ligada a leitura autorizada, valores de despesas, rateios, remoção/restauração e workflow oficial. Tela e prévia abertas no RV de ID 306. RV de teste ID 310 (número de homologação 248) foi criado, teve a despesa ajustada de R$ 25,15 para R$ 20,15 pelo navegador, foi rejeitado com justificativa e teve o snapshot final confirmado. Aprovação, reabertura, ajustes de rateio e restauração não foram exercitados ponta a ponta. |
| Historico legado | Listagem, pesquisa, paginacao e detalhe operacional no shell, com o mesmo escopo do Django. Dados monetarios do legado ainda nao foram adaptados. |
| Despesas avulsas e Clientes e Parceiros | Integracao anterior preservada; nenhuma regra nova introduzida. |
| Técnicos e Clientes | Publicados: filtros, consulta e gravação pelo Django. Cadastro AD protegido. |
| Adiantamentos | Publicados: filtros, total e formulário oficial. |
| Usuários e Permissões | Diretório, estados efetivos, alterações individuais, histórico e replicação com prévia assinada pelo serviço oficial. |
| Ajuda | Busca, categorias e leitura conforme perfil; edição editorial ainda usa o fluxo oficial. |
| Manutenção | Logs, políticas e fila de e-mail no shell. Consultas e gravações usam os serviços oficiais; entrega externa de e-mail bloqueada. Navegação e formulário de política verificados no navegador. |
| Base | Nomes reais atualizados transacionalmente para 674 clientes e 126 técnicos por ID mais data de criação. Contas e testes preservados. Quatro RVs de origem não foram importados; há colisões de IDs/numeração entre as bases, e dois RVs compartilhados têm revisão mais recente na origem. Nenhum contato, credencial ou sessão foi copiado. |

Validação: 17 testes em `analytics_lab.tests` com PostgreSQL temporário em Linux.
No servidor publicado, Central, Ajuda, Manutenção, conferência e consulta final
foram abertas em 1440 e 390 px. O hash do módulo principal servido conferiu.
A rota OSRM retornou 200; o autocomplete Geoapify retorna 400 sem chave de homologação.
O teste de mutação da conferência está em `analytics_lab/test_integrated_review_browser.cjs`.

Evidência da rodada anterior:
Playwright com assets candidatos servidos apenas no contexto do navegador,
sessao autenticada e listagem real de homologacao: larguras de 1440 e 390 px,
API de dashboard indisponivel, navegacao voltar/avancar e recarga de Relatorios.
Isso nao equivale a uma validacao ponta a ponta dos modulos novos no servidor.
