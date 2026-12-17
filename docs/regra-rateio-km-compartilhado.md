# Rateio de quilometragem por trecho

## Regra vigente

Cada trecho considera somente seus próprios clientes vinculados. A distância do trecho, armazenada com precisão de 0,01 km, é dividida igualmente entre esses clientes. Centésimos de quilômetro residuais são atribuídos deterministicamente por ID crescente do cliente. A parcela de cada cliente é multiplicada pela sua tarifa contratual efetiva; os valores monetários são arredondados em conjunto para centavos, com os resíduos distribuídos pelo maior resto e desempate pelo ID do cliente. As parcelas fecham exatamente o total calculado para o trecho.

Um cliente único recebe toda a distância. A tarifa de empresa interna continua sujeita à regra de grupo vigente. KM interno agregado continua distribuído entre os clientes exibidos no relatório, conforme sua regra própria; não é convertido em trecho compartilhado.

O reembolso do técnico continua calculado sobre a distância integral elegível, com a política interna vigente da Controlsul. Sua visualização distribuída entre clientes é apenas uma alocação de reconciliação; a soma fecha com o reembolso integral. Rejeições mantêm a referência solicitada, mas têm valor final aprovado zero. A modalidade não reembolsável altera a cobrança/assunção do custo, não a fórmula da parcela de KM do cliente.

## Exemplo de reconciliação

Para um trecho de 905 km compartilhado por dois clientes com tarifa de R$ 1,85/km, cada parcela é 452,50 km. O total calculado é R$ 1.674,25; como cada parcela exata é R$ 837,125, os centavos são distribuídos deterministicamente como R$ 837,13 e R$ 837,12. O reembolso técnico do trecho continua sendo 905 km × tarifa interna (R$ 1.221,75 na política de R$ 1,35/km), alocado entre os clientes em R$ 610,88 e R$ 610,87 para fechar o total. Dois trechos iguais totalizam 1.810 km, R$ 3.348,50 cobrados e R$ 2.443,50 de reembolso técnico.

## Valores manuais e históricos

`valor_calculado`/`km_cliente`/`valor_km` são a referência automática. `valor_final` é o valor autorizado. Linhas `adjusted` ou `approved` não são substituídas pelo cálculo automático. Se sua referência automática persistida divergir da regra, ou se a linha manual pertencer a cliente não vinculado ao trecho, a sincronização bloqueia e exige revisão financeira. Um valor manual compatível com a referência permanece intacto.

Relatórios aprovados/rejeitados e seus snapshots não são recalculados. Leitores de relatórios vivos usam a referência canônica para linhas automáticas; valores finais manuais continuam sendo lidos do rateio persistido. A abertura GET da conferência é somente leitura e apresenta alerta para inconsistências; correções em lote são ação explícita, transacional e auditada.

## Auditoria e correção de dados pendentes

O comando `python manage.py auditar_rateios_km_compartilhados` é somente leitura por padrão. Ele apresenta estado, linhas atuais, referência calculada e indicação de snapshot sem alterá-los. Linhas automáticas divergentes podem ser aplicadas após revisão explícita:

```powershell
python manage.py auditar_rateios_km_compartilhados --apply --usuario-id <ID_STAFF_ATIVO>
```

O comando exclui relatórios finalizados, bloqueia linhas manual/aprovadas incompatíveis, trava relatório e trecho em transação e registra no histórico os valores antes/depois. Reexecução sem novas divergências não cria evento nem modifica linhas. Antes de `--apply`, guardar e aprovar a saída da execução somente leitura. Snapshots não são atualizados.

## Reconciliação independente 801,05 / 701,05

O teste financeiro correspondente contém adiantamento de R$ 100,00. R$ 801,05 é o total bruto solicitado/aprovado; R$ 701,05 é o saldo líquido a reembolsar após deduzir o adiantamento. Essa diferença é independente da divisão de KM.
