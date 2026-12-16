# DI-01 / DI-02 | Form Studio corporativo

[Form Studio local](http://127.0.0.1:8179/analytics-lab/#studio) · simulação sem gravação.
DI-02.1 corrige o menu para três destinos: viagem (formulário V1 preservado), Despesas avulsas e Relatório de despesas — clientes e parceiros. Avulsas é um único rascunho com cinco coleções isoladas: Alimentação, Estacionamento, Hotel, Uber e Quilometragem. Cada aba filtra exclusivamente sua categoria, define-a ao adicionar e mostra sua contagem. O resumo financeiro e a revisão consolidada percorrem as cinco coleções. Linhas, Bancada e Extrato operam sobre a coleção da categoria ativa sem duplicar ou descartar itens. Clientes e parceiros mantém formulário e rascunho independentes. Estado e File objects sobrevivem à troca de abas/modos e à navegação entre áreas enquanto a página permanece carregada, mas não a um reload.

O Form Studio reutiliza Tom Select e Flatpickr/Liquid Glass já servidos pelo Lab, sem instalar dependências. Comprovantes aceitam PDF/JPEG/PNG, são verificados localmente e têm limite de exemplo agregado de 1.024 MB por fluxo. A faixa resume contagem e uso; clicar abre os valores disponível/usado. Não há upload.

DI-02.1 inclui campos condicionais demonstrativos: check-in/out para Hotel, percurso textual para Uber e odômetros para KM. Uma solicitação avulsa pode conter somente KM. Valores do resumo são estimativas fictícias, não decisão financeira. O fator R$ 1,35/km aparece apenas em rascunho de exemplo por ser fator da planilha analisada; não é tarifa contratual ou política da empresa. Rascunho em branco permanece sem tarifa, e a conferência informa que aguarda política. O sistema real deve consultar política versionada por empresa e período, sem usar o valor de exemplo como fallback.

### Paridade e integração futura

| Fluxo DI-02.1 | Dados que a interface mantém | Integração a definir antes do backend |
|---|---|---|
| Viagem | Formulário V1 intacto | Mantém formulário, endpoints, validações e persistência oficiais atuais. |
| Despesas avulsas | Titular, empresa, lançamentos mistos por categoria, data, descrição/local, pagador, valor, documento, horário/condutor quando útil e comprovantes locais | Nova origem corporativa ou adaptação explicitamente aprovada; categorias e pagadores devem resolver para catálogo/contratos oficiais. Não criar RelatorioTecnico artificial. Confirmar campos obrigatórios e limites de política. |
| Quilometragem (categoria de Despesas avulsas) | Veículo/placa compartilhados no rascunho, data, origem/destino, motivo, leituras inicial/final; distância calculada localmente. Pode ser a única categoria preenchida. | Consultar serviços vigentes de política e cálculo, precisão, vínculo do veículo e tratamento de odômetro. Não converter o fator da planilha em tarifa definitiva nem reutilizar valor contratual do cliente como reembolso ao técnico. |
| Clientes e parceiros | Empresa, beneficiário, cliente/parceiro livre, cidade, período, finalidade, participantes, pagador e itens | Resolver IDs canônicos de cliente, parceiro e empresa; definir participantes elegíveis, beneficiário, aprovadores e compatibilidade com relatório atual. Não inferir aprovação nem contabilidade a partir dos arquivos Excel. |

O protótipo não envia dados, não chama endpoints do ERP, não grava no banco, não persiste drafts no localStorage e não inicia workflow financeiro. Aprovação coordenadora, contabilização, rateio, políticas por categoria, tratamento de adiantamento, identidade de parceiros externos, anexação no servidor, histórico e permissões são pendências de contrato/backend, não implementações simuladas.

## Diagnóstico e matriz

Inspeção somente leitura dos seis modelos, sem executar VBA, atualizar vínculos ou importar lançamentos. Uma folha visível Plan1 por arquivo. Nenhuma validação de célula ou proteção de folha encontrada. Os rótulos não provam obrigatoriedade. As cinco fichas simples/KM trazem colaborador em D2, repetido em D29 para assinatura, e espaços de financeiro e coordenação/supervisão. Isso não define uma cadeia de aprovação. Não há contratos de anexação digital, prazo ou obrigatoriedade de comprovante comprovados pelos arquivos.

| Modelo | Dados individuais além do colaborador | Evidência de cálculo | Tratamento proposto |
|---|---|---|---|
| REEMBOLSO ALIMENTAÇÃO.xls | Data, local, motivo, condutor, saída, chegada, total | H24 soma H6:H23; H26 multiplica por H25 (1); H27 repete H26 | Somar valores. Não modelar veículo ou tarifa para refeições. Confirmar se há limites por refeição. |
| REEMBOLSO ESTACIONAMENTO.xls | Mesmas colunas | H24 soma 18 linhas; H27 recebe H24 | Horários acessíveis; não calcular preço por hora. Descartar legendas de KM. |
| REEMBOLSO HOTEL.xls | Mesmas colunas, sem coluna de diárias | H24 soma 18 linhas; H27 recebe H24 | Valor informado, não deduzir noites por horário. Confirmar política para frações e período de hospedagem. |
| REEMBOLSO UBER.xls | Data, percurso em local, motivo, condutor, horários, valor | H24 soma os valores; H26 repete H24; saldo H27 sem fórmula observada | Um percurso textual pode ter várias paradas. Não exigir veículo próprio nem reproduzir dados preenchidos. |
| REEMBOLSO KM.xls | Veículo e placa no topo; data, local, motivo, condutor, horários e odômetros por linha | J6:J23 final menos inicial, J24 soma, J25 fator 1,35, J26 produto e J27 saldo | O título menciona combustível, mas calcula distância, não litros. Fator demonstrativo editável, não tarifa contratual de cliente. Não cobrar cliente automaticamente. |
| REL. DE DESP. CLIENTES E PARCEIROS.xlsm | Cliente, cidade, técnico(s), data/período, motivo; data, documento, descrição e valor por linha; adiantamentos, contabilização e declaração | AG43 inclui bloco AG20:AK41 e AG42; AG47 soma AG20:AK34, deduz AG45 e adiciona H47 | Distinguir quem pagou. Linha 35 separa gastos da empresa. AG43 não representa sozinho o crédito do técnico. AG42/H47 sem base preenchida na referência. Não deduzir KM nem gerar lançamento contábil. |

O XLSM contém um vínculo externo para uma pasta de viagem de 2017. Não foi aberto o destino. Na faixa 49–52 há percentual (G51 = 100), KM, hotel, passagem, táxi, alimentação, veículos, locação, combustível, pedágio, excesso e valores da empresa. As somas condicionais e B54 dependem de outra pasta. H51 usa o maior entre AG42 e H47 e AA51 trata excesso positivo proporcional; intervalos contábeis não são um contrato seguro de rateio. G54 é volátil e a declaração menciona alimentação indevidamente. Não usar nomes fixos, totais em cache, declarações herdadas ou fórmulas externas. Nenhum dos seis arquivos indicou projeto VBA na propriedade HasVBProject; não se inferiu comportamento da extensão.

## Hipóteses de uso

- Linhas: alimentação, estacionamento, hotel e Uber compartilham dados. Experimentar uma prestação com várias categorias por beneficiário e empresa, mantendo categoria no item e conferência individual. As 18 linhas de impressão não são um limite confirmado.
- Bancada: KM, com seleção de trecho e leitura contínua do total. Calcular distância positiva em centésimos de km e multiplicar a soma pela tarifa de até quatro casas, arredondando o produto em centavos na simulação. Confirmar precisão, vigência, troca de veículo e divergência de odômetro. Mapas do cadastro de viagem podem fornecer evidência opcional se houver endereços confirmados; não converter local livre em rota nem substituir o odômetro.
- Extrato: parceiros, com edição em painel. Custo = soma dos dois pagadores. Acerto ilustrativo = pago pela pessoa menos adiantamento, sem valor residual de KM presumido. Saldo negativo indica devolução, não desconto automático. Participantes não multiplicam valores. Titular como beneficiário único é uma hipótese, não identificação automática por nome.
- Conferir dados verifica no protótipo identificação, empresa, existência de itens, data, local, motivo e valor positivo ou odômetros crescentes; KM pede veículo, placa e tarifa. Parceiros pede cliente, cidade, motivo e período ordenado. Condutor, horários, documento, participantes adicionais, anexo e adiantamento não bloqueiam a simulação. Não são novas exigências do ERP.

## Arquitetura recomendada: núcleo compartilhado, origens distintas

Não estender RelatorioTecnico com campos fictícios: exige datas de viagem, técnico responsável e vínculos com equipe, cidades e clientes. ItemDespesa, TrechoKm e AnexoRelatorio têm chaves de viagem. Também não clonar seus serviços. Propor uma solicitação corporativa separada e um contrato de leitura financeira explícito por origem (viagem ou corporativa), com adaptador para a viagem atual antes de qualquer alteração de schema.

| Responsabilidade | Reuso e limite |
|---|---|
| Identidade | Reutilizar conta autenticada, Tecnico quando associado, Cliente e EmpresaGrupo canônicos. Diferenciar autor, colaborador, beneficiário e participantes. Decidir identidade de não técnicos e representação de parceiro sem cadastro. Não criar técnicos ou clientes fictícios. |
| Documento | Solicitação com empresa, titular, beneficiário, finalidade, estado, moeda e versão. Itens com data, categoria, descrição, pagador e valor em decimal. Extensão KM para veículo, leituras e tarifa versionada; extensão de atendimento para parceiro, período e participantes. Não iniciar outra máquina de aprovação. |
| Políticas e KM | Reutilizar TipoDespesa e serviços politica_valor_service, politica_aprovacao_service e km_financeiro_service por contrato, após mapear Uber/Transporte e Hotel/Hospedagem. Resolver empresa, data e elegibilidade no servidor. Não igualar reembolso por KM a valor_km do cliente. |
| Documentos | Reaproveitar validadores de relatorios/validators.py e ciclo de arquivos; associação corporativa explícita sem forçar FK de viagem. Studio aceita PDF/JPEG/PNG locais, até 1.024 MB agregados, sem transmissão. Validar novamente no servidor na fase futura. |
| Adiantamentos | Adiantamento hoje vincula técnico; conciliar com valor_adiantamento do relatório antes de expor uma alocação por solicitação. Uma origem de verdade, bloqueio transacional e saldo disponível contra dedução dupla. |
| Rateio e conferência | Adaptar rateio_service, financeiro_validator e financeiro_detail_service. Preservar solicitado, aprovado, removido, pendente, justificativas e fechamento em centavos. Rateio por cliente não equivale ao percentual contábil. Não criar cobrança por simples participação do cliente. |
| Auditoria e saídas | HistoricoRelatorio, RelatorioSnapshotFinanceiro e snapshot_service dependem da viagem. Compartilhar eventos, versionamento, checksum e serialização por adaptador. Congelar evidências, decisões e tarifas; distinguir conclusão de pagamento. PDF interno/cliente e dashboard devem ler a mesma projeção sem dupla contagem nem viagens artificiais. |
| Autorização | Especificar capacidades por ação, origem, empresa e objeto com permissoes_service e autorizacao_service. Validar segregação, leitura, delegação e acesso a anexos no servidor. Não herdar automaticamente acesso financeiro ou publicar permissões nesta etapa. |

## Próxima decisão

Homologar primeiro uma solicitação mista simples, um percurso com correção de leitura e um atendimento com pagamento misto e devolução. Confirmar política por categoria, obrigatoriedade documental, beneficiários, empresa, assinaturas, classificação contábil, precisão e origem dos campos de KM antes de codificar regras. Em seguida testar o adaptador de leitura contra snapshots fictícios de viagem e validar invariantes de reconciliação, autorização e idempotência. Só depois planejar migrations e integração.
