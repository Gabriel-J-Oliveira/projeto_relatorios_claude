# Quilometragem — contratos funcionais

Auditoria local para a etapa Quilometragem do Report Creation Workspace. A
fonte funcional é a implementação Django em `relatorios/`; o Analytics Lab
continua usando apenas rascunhos e entidades fictícias no navegador.

## Comportamento existente no ERP

### Trechos

- `TrechoKm` registra ordem, data, origem/destino, endereço completo e
  coordenadas, KM informado, KM calculado pela API, fonte, divergência
  percentual, geometria, observação e valor/KM. Campos financeiros aprovados e
  estado do workflow são dados separados.
- `TrechoKmForm` não exige campos individualmente; `BaseTrechoKmFormSet.clean`
  ignora linhas realmente vazias e exige data, origem, destino e KM positivo
  para linha iniciada. A data não pode ser futura nem sair do período do
  relatório. Campos geográficos e observação são opcionais.
- A vinculação de clientes é persistida em `TrechoKMCliente`; técnicos do
  trecho são sincronizados com a equipe do relatório. Um relatório
  reembolsável exige cliente no trecho no fluxo do formulário. O formulário
  restringe os vínculos aos clientes/técnicos do relatório.
- A busca de endereços e o cálculo de rota ficam em
  `relatorios/services/maps_service.py`, expostos por endpoints GET
  autenticados. A rota retorna distância e geometria GeoJSON; não é uma tarifa.
- O JS oficial preserva KM calculado, informado, origem da divergência e
  geometria. Ida e volta do formulário oficial copia data, KM, KM informado,
  tarifa e cliente para o trecho inverso e insere observação padrão. Isso difere
  do comportamento aprovado para o protótipo atual, que deixa data e KM em
  branco e mantém clientes e técnicos. A experiência do Lab não altera o ERP.
- O model `RelatorioTecnico` tem um único `km_excedente_interno` e uma única
  `observacao_km_excedente`. KM interno positivo requer observação no
  `RelatorioTecnicoForm`. Não existe uma coleção de deslocamentos internos.

### Valores financeiros e rateios

- Reembolso do técnico usa `valor_km_control_sul()`, que consulta a política
  vigente `VALOR_KM_CONTROLSUL`; o fallback de serviço/configuração é R$ 1,35/km.
  A propriedade do trecho calcula KM × política, sem multiplicar por
  participantes. Rejeição/status financeiro e aprovação afetam os valores
  finais conforme os models e serviços existentes.
- Valor contratual do cliente é outra grandeza: `valor_km_cliente_contratual`
  usa `Cliente.valor_km`; empresas internas do grupo usam o valor de reembolso
  ControlSul. Quando há um cliente, o campo `TrechoKm.valor_km` pode receber a
  tarifa desse cliente. Para vários clientes, o cálculo é feito em
  `TrechoRateioKM`, cliente a cliente, e não se deve exibir uma única tarifa
  como se fosse aplicável a todos.
- O KM interno entra em `total_km_excedente` e
  `total_km_excedente_reembolso_tecnico`. `rateio_km_excedente_clientes`
  divide a quilometragem interna igualmente entre os clientes e aplica a cada
  parcela a tarifa contratual respectiva; o reembolso técnico usa a política
  ControlSul sobre o KM total interno.
- **Divergência de rateio:** a regra de KM interno no model é igualitária entre
  clientes; os trechos normais são sincronizados em `TrechoKmCalculoService`
  como KM integral do trecho por cliente vinculado, aplicando a tarifa
  contratual individual. Não há uma divisão igualitária geral do KM de trechos
  normais. `TrechoKmFormSet` também atribui valor zero ao campo agregado para
  múltiplos clientes, enquanto o serviço versionado persiste os detalhes por
  cliente. Este documento registra a diferença; nenhum desses cálculos foi
  alterado.
- O formulário exige observação para KM interno positivo, mas o campo é
  opcional quando vazio/zero. Modalidade não reembolsável não é interpretada
  pelo Lab como autorização para calcular um reembolso.

## Divergências e limites do Analytics Lab

- O Lab é um frontend estático com backend próprio de banco dummy. O servidor
  local em `127.0.0.1:8179` não disponibiliza as rotas Django do ERP; por isso,
  autocomplete/rota têm fallback manual local. A integração tentada em ambiente
  hospedado é sempre same-origin, autenticada, e não expõe chaves de provedores.
- Os nomes de clientes e técnicos do dataset do Lab são fictícios e não têm
  tarifa contratual. Não é seguro mapear esses nomes a registros reais. A
  tarifa individual aparece como indisponível no Lab; múltiplos clientes usam
  o rótulo “Automático”, sem inventar um valor.
- O backend oficial não tinha endpoint genérico de leitura da política KM para
  o Lab. Foi adicionado localmente `GET /relatorios/mapas/politica-km/`, com
  sessão autenticada e autorização de acesso ao ERP. Ele delega a
  `valor_km_control_sul()` e só serializa o valor vigente/data; não recalcula
  valores, grava dados ou altera rateios. O Analytics Lab continua sem acesso a
  banco ou sessão própria do ERP; em deployment, o endpoint precisa estar
  disponível no mesmo origin e o usuário precisa ter sessão Django válida.
- O modelo oficial `TrechoKm` não possui relação própria com técnicos. A equipe
  do relatório é a fonte oficial; o multiselect de técnicos por trecho desta
  revisão é estado demonstrativo do Analytics Lab, restrito aos técnicos dos
  Dados Gerais e não constitui vínculo persistível. Para integração, não enviar
  esse subconjunto como dado oficial sem uma decisão de contrato/backend.
- O rascunho do Lab não grava dados no ERP. A validade operacional do formulário
  espelha a regra de campos obrigatórios para trechos iniciados, mas não cria
  models, snapshots, rateios ou histórico financeiro.

## Decisões desta homologação

- O mapa inicia recolhido por padrão. Sem geometria retornada pelo serviço não
  se desenha linha ou rota ilustrativa; o estado vazio pede confirmação dos
  pontos.
- A distância permanece focável enquanto é digitada (sem reconstruir o DOM a
  cada tecla). Alterações de endereço invalidam a geometria/cálculo anterior.
- Cada trecho possui observação própria, opcional como no model.
- O deslocamento interno é um único total com uma observação, modelando os dois
  campos do relatório. KM interno positivo sem observação aparece como pendência.
- Relações “Ida e volta”, “Continuação” e “Vínculos de” são metadados locais do
  protótipo, sem inferência nem persistência no ERP.
- Reembolso estimado só é exibido quando a API autenticada fornecer a política
  vigente. O protótipo não cria uma regra extra com base na modalidade de
  reembolso: segue as propriedades financeiras atuais do ERP e deixa claro que
  a prévia não substitui o workflow. KM dos trechos e KM interno aplicam a
  política do técnico uma vez sobre a distância, sem multiplicar participantes.
  A estimativa técnica é separada da tarifa contratual do cliente. O estado da
  tarifa de cliente fictício não é estimado.
