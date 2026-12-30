# Liquid Pulse Loader

Origem: pulso de 2248030, ciclos de 1500 ms, ondas em 0/120/260 ms.
Demo isolada: /rv-v2/static/lab-static/liquid-pulse.html (sem dados ou gravações).

Use during(elemento, descrição, operação, variante) para promessas. Para
outros ciclos, pulse() devolve a função de encerramento para o finally.
O relógio de 1 s não atrasa o trabalho. Apenas a última espera elegível
fica visível. Substituição no mesmo elemento invalida a anterior.

| Área | Estado | Tratamento |
| --- | --- | --- |
| Dashboard | Abertura direta | Workspace sobre o skeleton; sem intervir no Sweep |
| Analytics | Atualização integrada e malha geográfica | Contextual |
| Mesa e Explorador | Agregações locais e transições | Sem espera artificial |
| RV e solicitações | Pesquisa, paginação e filtros remotos | Contextual na tabela |
| Legado, RV, conferência, consulta corporativa | Leitura inicial | Workspace |
| Consulta financeira e conferência de RV | Prévia de imagem ou PDF | Contextual até load/error, não indica validade do PDF |
| Viagens, avulsas e parceiros | Gravações explícitas e envio | Inline no acionador |
| Autosave, opções, consultas financeiras secundárias | Segundo plano | Sem pulso |
| Downloads nativos e links externos | Sem evento de conclusão confiável | Controle do navegador |

Para conferir, use latência de rede acima de 1 s no DevTools e navegue
durante a espera. Verifique também movimento reduzido e falha de rede.
O exemplo isolado mantém cada variante ativa até a troca de seleção.
