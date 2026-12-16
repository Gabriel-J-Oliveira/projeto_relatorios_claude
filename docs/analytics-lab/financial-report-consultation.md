# Financial Report Consultation

## Propósito

O workspace `#reports/consult/<id>` demonstra uma consulta somente leitura de
relatórios finalizados no Analytics Lab. A rota aceita fixtures marcadas como
**Aprovado** ou **Rejeitado**; não oferece ações de decisão, pagamento,
reabertura ou edição. A listagem mantém a conferência em uma ação separada.

## Contrato oficial investigado

- A view oficial `relatorio_consulta_view` limita a consulta aos estados finais
  Aprovado e Rejeitado e monta a página a partir do serviço de consulta.
- `montar_consulta_relatorio` privilegia um snapshot financeiro válido; quando
  não há snapshot utilizável, a consulta oficial pode recorrer ao relatório
  corrente. A tela do Lab não importa nem executa esse serviço.
- O payload de snapshot e a consulta oficial contemplam valores solicitados,
  aprovados e removidos, decisões e justificativas por lançamento, políticas,
  rateios, rotas/KM interno, contexto do atendimento, histórico, anexos,
  beneficiário e resultado financeiro.
- A view oficial também considera permissões e opções de PDF/reabertura. Esses
  comandos foram deliberadamente deixados fora desta etapa experimental.

## Representação no Lab

Os cenários são gerados em `analytics_lab/assets/lab-static/financial-consultation.mjs`
a partir dos registros fictícios da listagem. Nenhuma consulta é feita ao banco
oficial, snapshots, endpoints do ERP ou armazenamento de anexos. Os comprovantes
são metadados e prévias desenhadas no navegador, sem arquivos fiscais.

| Fixture | Cenário demonstrativo |
| --- | --- |
| RV-1479 | Aprovação integral, um cliente |
| RV-1477 | Reduções, decisão parcial, avanço e múltiplos clientes |
| RV-1475 | Rateio entre múltiplos clientes |
| RV-1473 | Volume, 24 despesas e cinco trechos |
| RV-1471 | Custo interno, quilometragem interna e modalidade não reembolsável |
| RV-1469 | Rejeição definitiva |

Os totais por cliente são consolidações das parcelas simuladas de despesas e
quilometragem. A interface mantém separado o valor cobrado ao cliente do
reembolso do técnico e avisa que totais consolidados não devem ser somados outra
vez aos lançamentos de origem. A topologia de percurso é apenas esquemática, sem
coordenadas ou geografia inventada. Nomes de política, tarifas, decisões,
percentuais, datas de finalização e trilha de auditoria são ilustrativos; não
representam contratos nem a configuração vigente da Controlsul.

## Consulta Final v2 — Financial Statement

A consulta usa uma composição própria de demonstrativo, separada da estação de
conferência. O valor aprovado lidera a página; solicitado e removido aparecem
como deltas, enquanto o saldo a repassar/devolver fica em bloco distinto. A
composição do acerto distingue despesas pagas pelo técnico, despesas pagas pela
empresa, KM aprovado e adiantamento. Assim, aprovação total, custo da empresa,
cobrança ao cliente e saldo do beneficiário não são apresentados como a mesma
medida.

Indicadores complementares expõem despesas aprovadas, distância percorrida,
ressarcimento/custo de KM e cobrança de KM ao cliente. O dataset atual não modela
outras cobranças contratuais; por isso, a interface informa que elas não estão
demonstradas, em vez de apresentar zero como fato. Na tabela, justificativas,
observações financeiras e políticas simuladas permanecem visíveis na linha; o
detalhe progressivo é reservado a rateios e comprovantes. O carrossel de cliente,
contexto do atendimento, histórico, mapa esquemático, trechos e razão consolidada
permanecem disponíveis.

A linguagem de demonstrativo e a hierarquia de montantes foram inspiradas na
[confirmação de transferência Wise](https://wise.com/help/articles/2977946/how-do-i-download-a-transfer-confirmation),
na organização de detalhes de cliente do
[Stripe Dashboard](https://support.stripe.com/questions/updates-to-the-customer-detail-page?locale=en-GB)
e na exploração financeira do conceito
[Fintirx](https://dribbble.com/shots/26309362-Fintirx-Financial-Dashboard-Design).
As referências orientam composição, não fornecem dados ou regras financeiras.

O smoke de navegador cobre aprovação integral/parcial, rejeição, modalidade não
reembolsável, múltiplos clientes, cenário de 24 despesas, reconciliação global e
por cliente, comprovantes, mapa, tela responsiva e redução de movimento.

## Integração futura

Uma integração posterior deve adaptar o snapshot validado para um view model
estável e tipado, sem acoplar os componentes ao ORM. Manter explícitos o estado
final, beneficiário, totais e distinção entre solicitado/aprovado/removido,
lançamentos originais e consolidação por cliente, rateio, evidências, histórico,
rotas e informações de adiantamento. Lidar com ausência ou invalidez de snapshot
segundo a decisão do produto, sem fallback silencioso que altere o significado
financeiro. Autorizações para consulta, documentos, PDFs e reabertura devem
continuar no backend oficial e não ser inferidas pela UI.

## Validação local

Com o Analytics Lab acessível em `127.0.0.1:8179`, execute:

```powershell
node analytics_lab/test_financial_consultation_browser.cjs
```

As capturas são gravadas em `artifacts/playwright/financial-consultation/`.
