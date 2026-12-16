# Analytics Lab 11.1 · Financial Intelligence Workspace

## Escopo e navegação

A aba Financeiro substitui a tela anterior de Despesas dentro do Analytics Lab, sem alterar o ERP oficial. As quatro abas visíveis são Visão Geral, Financeiro, Clientes e Explorador; a implementação legada de Técnicos e viagens continua preservada fora da navegação. O laboratório usa exclusivamente registros determinísticos e fictícios.

A investigação segue cinco níveis: consolidação, dimensões, relatórios, despesas e detalhe da despesa. Filtros globais e o período escolhido continuam sendo a população de base. A dimensão primária pode ser cruzada por uma segunda dimensão; dimensões disponíveis: categoria, cliente, técnico, empresa, área, centro de custo, pagador e beneficiário. Clicar em um cabeçalho de grupo altera a medida usada para ordenar e realçar; expandir percorre a hierarquia. O gráfico temporal seleciona um período e o mesmo recorte alimenta a reconciliação e a mesa. Os controles de recorte são removíveis.

## Contrato financeiro

O grão monetário é a despesa individual, agregada em centavos inteiros. A regra de conciliação apresentada é:

`solicitado = aprovado + removido + sem decisão final`

Os valores são arredondados somente na apresentação. A comparação usa o período comparável calculado pelos filtros globais; sem baseline válido não se inventa uma variação. O período é atribuído pela data de início do relatório. A data própria da despesa aparece no lançamento, mas não dirige a série temporal.

No recorte por cliente, os lançamentos com rateio são particionados em centavos conforme as alocações fictícias. Contagens são entidades distintas em cada linha, não componentes aditivos: o mesmo relatório ou lançamento pode pertencer a múltiplos grupos. A tabela mostra também o total integral do relatório em coluna separada; essa coluna é contextual e não deve ser somada aos valores filtrados do recorte.

## Correspondência com o ERP

Os contratos foram inspecionados em `relatorios/models.py`, sem consulta ao banco ou a dados de produção:

- `ItemDespesa`: data, tipo, descrição/fornecedor, valor, valor aprovado, estado financeiro, marca de rejeição, motivos de recusa/rejeição, pagador, comprovante legado, tipo/número de documento e observações.
- `DespesaCliente` e `DespesaTecnico`: vínculos da despesa a clientes e técnicos.
- `DespesaRateio`: cliente, valor original/final, percentual, estado e motivo do ajuste.
- `AnexoRelatorio`: despesa ou trecho relacionado, nome original, MIME, tamanho, SHA-256, data, observação e metadados do documento.
- `RelatorioTecnico`: origem dos campos propagados para a análise, incluindo período, clientes, equipe, beneficiário do reembolso, empresa, área/centro de custo e adiantamento.

O dataset representa esses campos com nomes e valores sintéticos; anexos são metadados fictícios, nunca arquivos abertos ou transmitidos. “Sem decisão final” é um residual analítico criado para a reconciliação do protótipo: não é um valor de status que o model da despesa armazene. No ERP, `StatusFinanceiroItem` oferece aprovado/rejeitado e o fluxo geral do relatório também influencia o tratamento. Não interpretar o saldo sintético como uma nova regra financeira produtiva. Motivos, fornecedores, documentos, vínculos e rateios foram gerados para cobrir casos de uso, sem refletir registros reais.

Área, centro de custo, empresa, beneficiário e adiantamento pertencem ao contexto do relatório e são propagados aos itens no dataset para tornar os agrupamentos exploráveis. O laboratório não contém uma chave contábil externa de centro de custo nem trilha real de alterações. Adiantamento é mostrado como contexto e não é subtraído da reconciliação das despesas.

## Visualizações e configuração

A série temporal compara solicitado, aprovado, removido e saldo sem decisão final, em frequência mensal, trimestral ou anual. Ela usa linhas diferenciadas por cor e marcador, com legenda, tooltip e seleção temporal; os valores correspondentes continuam disponíveis na reconciliação e tabela. A mesa de investigação substitui histogramas e ranking fixo: esses formatos não explicavam origem nem status com a mesma continuidade até o lançamento.

O gráfico `finance-evolution` está registrado no Chart Studio como alvo da família temporal e da família de acabamento/chrome. Sua configuração individual permanece no armazenamento já existente `rv.analytics.03.charts`; estilos do gráfico não alteram paleta, identidade global, preferências do Design Playground ou demais gráficos.

O modal de detalhe mostra o valor do recorte, o valor solicitado integral do item, o contexto do relatório, motivo/observações, pagador, beneficiário, documento, anexos simulados, total integral do relatório e adiantamento contextual. Abrir relatório de origem leva ao modal de registros; ao fechá-lo, a despesa permanece aberta.

## Referências e limites

O desenho segue o sistema atual do Analytics Lab e as Skills `analytics-dashboard`, `controlsul-design-system` e as Skills de motion usadas para revisar a interação. Fintirx e Lightdash constam nas referências locais existentes; Lightdash também informa o catálogo de métricas e o padrão de drill-through descritos no README. Não foram localizadas evidências locais de uma referência chamada Folia nem uma especificação homologada denominada Executive Editorial. Portanto, nenhuma delas foi tratada como design aprovado; não se atribuem decisões de produto a essas referências ausentes.

## Investigation Flow

A mesa abre por padrão em **Investigation Flow**, uma árvore horizontal com
níveis conectados. A Tabela continua disponível como outra visualização. No nível Relatórios,
use **Adicionar dimensão** para inserir outro nível; no seletor de um nível
existente, **Ir direto aos relatórios** remove aquele nível e os posteriores.
Dimensões não se repetem. A trilha permite voltar a um ramo anterior, e trocar
de visualização conserva o recorte, a medida e a despesa selecionada. O
navegador conserva o modo e as dimensões ao recarregar, mas reinicia a trilha.

A árvore cresce na página, sem rolagem vertical nos níveis. **Mostrar mais**
revela os próximos itens sem alterar as contagens nem os valores do grupo.
O trilho tem rolagem, setas, arraste horizontal no desktop e deslize nativo no
mobile. Cards intermediários mostram um resumo ao passar o mouse ou receber
foco de teclado; ativá-los fecha o resumo e avança a árvore. Fios individuais
partem do card selecionado: cada um percorre 750 ms, com início escalonado em
50 ms, e revela seu card na chegada. As animações se sobrepõem; com movimento
reduzido, todos aparecem imediatamente. O card final abre
o resumo por clique e oferece **Detalhar despesa**, sem painel embutido. Apenas um ramo por nível alimenta os próximos
níveis. Conectores e entrada dos cards dispensam animação com movimento reduzido.

As barras de cada coluna mostram a participação na medida do grupo pai; o
valor integral do relatório continua separado. Flow e Tabela usam o mesmo
motor de agrupamentos, rateios e detalhamento. A inspiração é a
[árvore de decomposição da Microsoft](https://learn.microsoft.com/pt-br/power-bi/visuals/power-bi-visualization-decomposition-tree)
e a [navegação em colunas da Apple](https://developer.apple.com/design/human-interface-guidelines/column-views).

## Validação local

```powershell
node --test analytics_lab/test_data.mjs analytics_lab/test_finance.mjs analytics_lab/test_chart_styles.mjs
$env:LAB_TEST_URL='http://127.0.0.1:8179/analytics-lab/'
$env:LAB_CHROME='C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:LAB_SCREENSHOTS='artifacts\playwright\analytics-lab-finance-11-1'
node analytics_lab/test_browser.cjs
node analytics_lab/test_connected_tabs_browser.cjs
node analytics_lab/test_investigation_flow.cjs
```

As capturas ficam em `artifacts/playwright/analytics-lab-finance-11-1/` (diretório de artefatos ignorado pelo Git). O servidor é local, em loopback. Não executar publicação no ERP ou sincronização de dados para homologar esta tela.
