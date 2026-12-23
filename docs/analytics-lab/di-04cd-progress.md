# DI-04C/D · Estado de implementação

## Implementado nesta rodada
- Consulta somente leitura para solicitações aprovadas/rejeitadas, com decisões persistidas, comprovantes, dados operacionais, justificativas, histórico e resumo final.
- PDF interno da solicitação corporativa, sem cobrança ou ZIP de clientes.
- Ação explícita de conferir integralmente os itens ainda pendentes; decisões existentes e itens removidos são preservados.
- Saldo parcial estimado durante a conferência, distinguido do saldo final.
- Teste do contrato da consulta final e ações vazias para modo somente leitura.
- Adaptador analítico agora acrescenta itens corporativos submetidos ao contrato itemizado usado pelo Dashboard/Financeiro/Mesa/Explorador, com filtros de origem e modalidade e os filtros já existentes de período, empresa, colaborador e categoria.
- O backend omite valores quando falta a permissão financeira por solicitação. Itens corporativos não recebem `clientAllocations` e são excluídos da dimensão Cliente, sem entrar em cobrança contratual.
- A consulta de detalhe distingue custo pago diretamente pela empresa, reembolso ao colaborador e adiantamento. A lista sinaliza saldo parcial estimado durante conferência.
- Dashboard e Explorador receberam medidas próprias para custo empresarial solicitado, pagamento direto pela empresa, reembolso ao colaborador e adiantamento informado. Na Mesa, essas medidas são selecionáveis e cruzáveis por origem, modalidade, empresa, categoria e colaborador. O adiantamento é agregado uma única vez por relatório e permanece fora do custo dos lançamentos; rateios por cliente nunca recebem custo corporativo.
- A consulta final e o PDF exibem separadamente custo solicitado, aprovado, removido, pago diretamente pela empresa, reembolso aprovado ao colaborador e adiantamento. O rótulo do saldo informa se é valor a reembolsar, a devolver, zerado ou indisponível (rejeitado sem acerto), sem alterar o cálculo.
- No dataset de inteligência, decisões em solicitação ainda pendente são expostas em campos provisórios separados. Apenas solicitações finalizadas contribuem aos totais definitivos aprovados/removidos; a reconciliação permanece completa usando o total pendente.
- A Mesa de Investigação recebeu aumento de legibilidade em títulos, linhas, cabeçalhos e valores, nos modos Tabela e Investigation Flow.

## Validação
- `relatorios.test_corporate_reports`: 21 testes aprovados em PostgreSQL isolado.
- `npm run test:lab:unit`: 33 testes aprovados.
- `node --check` nos módulos corporativos e do Lab; `git diff --check` aprovado.
- Regressão complementar em SQLite isolado: 22 testes Django aprovados (1 teste preexistente ignorado), incluindo gate financeiro e exclusão do rateio por cliente. O runner Windows não cobre o WeasyPrint; a geração PDF deve ser verificada no runtime Linux RV-v2.
- `npm run test:lab:unit`: 35 testes aprovados, incluindo reconciliação das novas medidas por origem, modalidade, empresa e categoria sem dupla contagem.
- Teste focado da rota do PDF interno corporativo com usuário autorizado e solicitação finalizada: 1 aprovado usando renderer stub, conferindo template, cabeçalhos privados e inclusão de saldo/reembolso. A renderização binária pelo WeasyPrint real ainda depende de validação autenticada no runtime Linux.

## Decisões / pendências
- Uma solicitação atualmente possui uma modalidade (`SolicitacaoCorporativa.modalidade`); despesas avulsas novas têm uma categoria por solicitação. O formulário consolidado pode agrupar rascunhos na experiência, mas o contrato persistido mantém IDs separados por modalidade. Dados antigos multicategoria permanecem identificados como `LEGADO`; não foram repartidos nesta missão. Uma única solicitação multi-modalidade requer decisão e evolução do contrato, não transformação silenciosa.
- O workflow atual permite aprovar uma solicitação após todos os seus itens terem sido removidos: a decisão conclui a solicitação com valor líquido zero. Isso foi preservado; Financeiro deve confirmar se tal solicitação deve ser marcada como aprovada ou rejeitada antes de mudar essa regra.
- Os itens regulares podem ser aceitos em lote somente pela ação explícita `Conferir pendentes integralmente`; decisões e remoções anteriores são preservadas e auditadas.
- A consulta/PDF para os seis modos precisa de revisão visual autenticada por um usuário com acesso financeiro. O browser disponível nesta sessão abriu o login da homologação, sem sessão autenticada.

Os valores de solicitações corporativas não devem entrar em cobrança contratual nem rateio por cliente. Os lançamentos são a unidade de custo; resumo da solicitação não deve ser somado novamente.
