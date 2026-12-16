# Analytics Lab 11 · Financeiro

> Esta nota registra a primeira iteração 11.0. A composição investigativa atual
> está documentada em [Analytics Lab 11.1](analytics-lab-11-1-financial-intelligence.md);
> em caso de divergência, consulte 11.1 e o código atual.

## Escopo

A tela `expenses` foi renomeada para **Financeiro** sem mudar sua chave interna, mantendo compatibilidade com links e preferências existentes. A navegação passa a exibir Visão Geral, Financeiro, Clientes e Explorador. A implementação de Técnicos e viagens permanece no código, fora da navegação.

Esta é uma experiência local de investigação sobre dados fictícios. Não consulta nem altera o ERP ou dados produtivos.

## Reconciliação

Os valores usam centavos inteiros e o grão de lançamento/despesa:

`solicitado = aprovado + removido + sem decisão final`

O saldo sem decisão final é o residual do solicitado após aprovação e remoção. Os quatro componentes mostram, quando existe uma base, a diferença em relação ao período anterior já alinhado pelo filtro global. Uma base anterior zerada ou ausente não recebe percentual inventado.

## Investigação

- Agrupamento por categoria, pagador, beneficiário, empresa, área ou centro de custo.
- Medida solicitada, aprovada, removida ou sem decisão final.
- Composição do período e variação contra o período comparativo global.
- Clique em grupo aplica filtro cruzado global; o resumo lateral abre os lançamentos daquele grupo.
- Distribuição recolhida por padrão: quantidade de lançamentos em faixas de valor.
- Maiores lançamentos mostram até oito itens a partir do corte de percentil 95. Isso é uma triagem por concentração, não uma detecção estatística nem declaração de erro; empates no limiar podem incluir mais de 5% dos registros.
- No modal, o número do relatório abre os lançamentos do relatório e permite voltar à seleção anterior.

O Chart Studio reutiliza o registro global de estilos, com destinos próprios para a composição/variação financeira e distribuição. A identidade global, tema, paletas, filtros, Connected Tabs e Design Playground continuam utilizando os mecanismos existentes.

## Limitações dos dados

As comparações temporais usam o **início do relatório**, não a data real de cada lançamento. O dataset não inclui data individual da despesa, chave de centro de custo contábil externo nem trilha real de alterações financeiras. Os valores e identidades são simulados. Não inferir comportamento de pagamento ou auditoria produtiva a partir desta tela.

## Validação local

```powershell
$env:ANALYTICS_LAB_DEV='1'
.\.venv-lab\Scripts\python.exe manage.py runserver 127.0.0.1:8179 --settings=analytics_lab.settings
```

Com Playwright e Chrome disponíveis:

```powershell
$env:LAB_TEST_URL='http://127.0.0.1:8179/analytics-lab/'
$env:LAB_CHROME='C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:LAB_SCREENSHOTS='artifacts\playwright\analytics-lab-finance'
node analytics_lab/test_browser.cjs
node analytics_lab/test_connected_tabs_browser.cjs
```
