# Cadastro de relatórios: paridade funcional da V1

## Escopo e premissas

Este documento mapeia a V1 do Analytics Lab para contratos verificados no ERP oficial. O Lab usa dados fictícios e armazenamento do navegador; esta matriz não é um payload pronto para POST e não habilita integração, autenticação ou persistência no ERP.

O backend oficial continua sendo a autoridade de validação, identidade, regras financeiras, transições, gravação e anexos. A camada futura de integração deverá adaptar o rascunho local ao formulário Django existente, sem duplicar serviços de domínio.

## Mapa por etapa

| Etapa e estado da V1 | Contrato oficial | Paridade e adaptação futura |
|---|---|---|
| **Dados Gerais**: tipo, modalidade, responsável, equipe adicional, beneficiário, empresa do grupo, período, adiantamento, clientes, motivo por cliente, cidades e observações | RelatorioTecnicoForm em relatorios/forms.py contém tipo_relatorio, tipo_reembolso, tecnico_responsavel, tecnicos_equipe, tecnico_reembolso, empresa_grupo, data_inicio, data_fim, valor_adiantamento e observacoes. Clientes/motivos usam RelatorioCliente via sync_clientes_relatorio; equipe adicional usa RelatorioTecnicoEquipe. | Campos visíveis têm correspondência. IDs do Lab são referências lab:* e nunca PKs Django. No adaptador, resolver entidades reais e enviar IDs aceitos pelos campos e relações. Responsável é separado de técnicos adicionais. Beneficiário continua sujeito às regras do backend. |
| **Localidade primária e cidades**: lista com município, UF, tipo, endereço e observação | CidadeAtendimentoForm/FormSet e modelo CidadeAtendimento; relatorio_form_view usa prefixo cidades. _sincronizar_relatorio_com_primeira_cidade projeta a primeira localidade preenchida nos campos de compatibilidade do relatório. | A lista deve ser fonte de edição. O helper oficial projeta a primeira localidade; não manter cópias divergentes. FK de Município é opcional: o backend aceita cidade digitada quando preenchida. Referência lab:municipality:* é auxiliar e nunca pode ser enviada como PK. |
| **Motivos dos clientes** | RelatorioCliente.motivo_viagem; POST recebe clientes_relatorio e motivo_cliente_<id>. | Vínculo individual preservado. Remover motivo junto do cliente, manter motivos dos clientes ainda selecionados. RelatorioTecnico.motivo é campo legado oculto no template oficial; seu valor de compatibilidade deve vir do fluxo oficial, sem criar segundo campo visível no Lab. |
| **Despesas**: data, categoria, descrição, valor, pagador, período de hospedagem, documento, observação, clientes, técnicos e comprovantes | ItemDespesaFormSet com prefixo despesas e modelo ItemDespesa; vínculos em DespesaCliente e DespesaTecnico. IDs chegam também em despesas-<i>-clientes e despesas-<i>-tecnicos. Formset trata datas, linhas iniciadas, hospedagem, número de documento e vínculos. | Correspondência de campos, incluindo pagador, datas de hospedagem e ordem. No formulário oficial, campos do formset podem ficar vazios; validação do Lab antecipa pendências para orientar, mas não substitui nem deve endurecer o envio. Valores são strings decimais e totais locais usam centavos inteiros. |
| **Quilometragem**: trechos, origem/destino, confirmação de pontos, KM, origem do cálculo, GeoJSON, observação e clientes | TrechoKmFormSet com prefixo trechos e modelo TrechoKm; campos incluem endereços, coordenadas, KM da API, KM informado, diferença percentual, fonte, rota GeoJSON, valor_km e observação. Relação por cliente em TrechoKMCliente. | Campos de rota correspondem. Só coordenadas confirmadas entram no envelope local; texto sem confirmação não gera coordenadas nem alimenta cálculo. Clientes por trecho têm contrato. Não existe vínculo de técnicos por trecho. A equipe aparece só como contexto. Vínculos técnicos de rascunho legado ficam preservados e sinalizados, sem conversão em associação oficial. |
| **KM interno**: um acumulado e observação | Campos de relatório km_excedente_interno e observacao_km_excedente. | O Lab consolida rascunhos antigos de várias linhas num acumulado, refletindo o contrato atual. KM positivo sem observação fica pendente conforme regra oficial. Não atribuir cliente nem confundir KM interno com KM reembolsável. |
| **Resumo**: revisão navegável, valores preliminares e atalhos de pendências | Não há submissão equivalente ao resumo local. relatorio_form_view valida formulário, formsets e vínculos; persistência oficial ocorre em transação e aplica workflow. | Resumo é leitura, devolve às etapas e rotula despesas como prévia solicitada. Não converte solicitado em aprovado, corte ou reembolso final. Envio permanece indisponível no Lab. |

## Envelope de estado local

O rascunho usa schemaVersion 2, com duas áreas:

- report: campos de domínio em vocabulário próximo ao contrato, listas ordenadas e referências lab:client:*, lab:technician:* e lab:municipality:*.
- ui: chaves das linhas, expansão/recolhimento, seleção do mapa, confirmação visual de coordenadas, relações de continuidade e metadados de anexos.

Isso separa domínio de estado visual, mas não é wire-compatible. O adaptador futuro deverá:

1. Resolver referências lab:* para PKs ativos/autorizados no ERP e rejeitar não resolvidos.
2. Construir FormData com nomes e prefixos do template, incluindo management forms Django (TOTAL_FORMS, INITIAL_FORMS, MIN_NUM_FORMS, MAX_NUM_FORMS) para cidades, despesas e trechos.
3. Enviar listas de clientes, equipe, motivos e vínculos nos parâmetros auxiliares já consumidos pelos serviços.
4. Enviar binários em request.FILES; não confiar em metadados locais ou chaves IndexedDB.
5. Deixar validações, rateios, snapshots, IDs, auditoria e workflow com as views/serviços oficiais.

O número do relatório é atribuído no fluxo oficial de envio; o Lab não reserva números.

## Anexos e autosave

- A V1 aceita PDF/JPG/JPEG/PNG, verifica assinatura básica e guarda binários fictícios no IndexedDB. localStorage mantém metadados e chaves locais.
- No ERP, AnexoRelatorio relaciona arquivo ao relatório e opcionalmente à despesa ou trecho, com nome, MIME, tamanho, hash e auditoria. Persistência oficial usa os helpers de anexos em relatorios/views.py, não IndexedDB.
- O limite oficial é agregado ao relatório, configurado por RELATORIO_ANEXOS_MAX_TOTAL_MB (padrão 1024 MB). Confirmar configuração efetiva na integração; não converter em limite por arquivo.
- Autosave oficial em /relatorios/autosave/ grava snapshot de rascunho e static/js/relatorio_autosave.js exclui arquivos. Não equivale a salvar um RelatorioTecnico final.
- Mensagens da V1 identificam salvamento local no navegador; não prometer proteção/autosave de servidor.

## Regras mantidas no lado oficial

| Domínio | Contrato observado | Limite do protótipo |
|---|---|---|
| Workflow/transação | relatorio_form_view valida RelatorioTecnicoForm, CidadeAtendimentoFormSet, ItemDespesaFormSet, TrechoKmFormSet e vínculos; grava em transaction.atomic(). A ação de rascunho difere do envio. | issues() e progresso são orientação, não cópia completa de clean() nem autorização de envio. |
| Datas | Formsets verificam futuro e período do relatório para despesas e trechos. | Revalidar no servidor, incluindo data local. |
| Hospedagem/documento | Datas de hospedagem e tipo/número têm validações específicas. Formset normaliza e compara números no envio e no banco. | Lab não altera a duplicidade. A consulta atual não exclui Recibo; permitir repetição em recibos requer decisão separada. |
| Clientes/equipe | IDs de despesa/KM são validados contra clientes do relatório; técnicos de despesa contra equipe. Serviços limpam vínculos inválidos ao salvar. | Seletores limitados não substituem validação dos IDs no backend. |
| Financeiro/tarifa | Serviços calculam rateios, tarifas, aprovações e snapshots. valor_km pode vir da tarifa real do cliente; múltiplos clientes seguem serviço de rateio. | Sem tarifa estimada nem rateio inventado. Lab não transforma KM em total financeiro oficial. |
| Beneficiário/modalidade | Campos distintos para responsável, equipe, beneficiário e empresa; regras dependem da modalidade e participantes. | Escolhas visuais não contornam o formulário/serviço. |
| Localidade | CidadeAtendimento.municipio é FK opcional; a primeira cidade também é projetada para campos legados do relatório. | Nome digitado é aceito; FK só entra se resolvida para Município real. Referência lab:* nunca atravessa a fronteira. |

## Reutilização oficial

| Necessidade | Recurso |
|---|---|
| Criar/editar | relatorios:relatorio_novo e relatorios:relatorio_editar → relatorio_form_view. |
| Autosave | relatorios:relatorio_autosave → relatorio_autosave_view e static/js/relatorio_autosave.js; manter como snapshot separado. |
| Importar antigo | relatorios:relatorio_import_list/detail. O payload de detalhe inclui clientes/motivos, equipe, adiantamento, despesas e trechos, sem transferir arquivos. Importação atual da V1 só oferece campos gerais porque seus registros analíticos fictícios não contêm entidades completas; não derivar lançamento de agregado. |
| Município/endereço/rota/política | Endpoints oficiais de busca de município, mapas:buscar_endereco, mapas:calcular_rota e mapas:politica_km. Preservar confirmação, cache, concorrência e respostas. |
| Anexos | Helpers oficiais de upload/validação e AnexoRelatorio; multipart e vínculo a relatório, despesa ou trecho. |
| Vínculos/rateio/cálculo | sync_clientes_relatorio, validações de vínculos, garantir_rateio_* e serviços financeiros/snapshot existentes. Não replicar em JavaScript. |

## Divergências corrigidas

1. O rascunho plano foi substituído por envelope versionado; campos do relatório e estado visual/anexos ficam separados.
2. O envelope usa nomes próximos aos contratos e preserva ordem, sem alegar ser POST Django.
3. V1 exigia Município oficial para a primeira cidade. Corrigido: cidade digitada é aceitável; FK oficial é opcional. Localidade preenchida sem nome de cidade segue pendente.
4. Total e animação de despesas usam centavos inteiros.
5. Revisão local está navegável e atalhos retornam à etapa/registro; envio continua desabilitado.
6. Vínculo de técnico por trecho foi removido da representação ativa. Rascunhos legados que o continham são sinalizados como metadado legado.
7. Mensagens identificam o armazenamento local, sem prometer autosave do servidor.

## Pendências antes de integrar

- Implementar/testar adaptador FormData contra HTML e POST oficial, sem mudar contratos Django.
- Definir compatibilidade do campo oculto RelatorioTecnico.motivo e relação com motivos individuais conforme fluxo oficial.
- Reconciliar importação oficial de despesas/KM com fixtures completas; não derivar de agregados nem copiar anexos.
- Testar round-trip de edição, DELETE de formsets e anexos já persistidos.
- Mapear upload/remoção/retensão de AnexoRelatorio; o controle local não cobre exclusão de anexo oficial.
- Resolver entidades e validar atividade/permissão em cada POST no servidor.
- Comparar validações condicionais do formulário e serviços, incluindo política e workflow.
- Decidir semântica para números duplicados em Recibos antes de qualquer mudança; esta rodada preserva regra atual.
- Não adicionar schema ou migrations: modelos e relações existentes cobrem os dados descritos.

## Fontes consultadas

- relatorios/forms.py: RelatorioTecnicoForm, CidadeAtendimentoFormSet, ItemDespesaFormSet, TrechoKmFormSet.
- relatorios/views.py: relatorio_form_view, sincronização da primeira cidade, validações de vínculos, upload de anexos, autosave e importação.
- relatorios/models.py: RelatorioTecnico, CidadeAtendimento, RelatorioCliente, ItemDespesa, DespesaCliente, DespesaTecnico, TrechoKm, TrechoKMCliente, AnexoRelatorio.
- relatorios/validators.py, relatorios/services/financeiro_validator.py, relatorios/services/clientes_relatorio_service.py, relatorios/services/snapshot_service.py.
- templates/relatorios/relatorio_form.html e static/js/relatorio_autosave.js.
- Lab: analytics_lab/assets/lab-static/report-create-workspace.mjs e analytics_lab/test_report_create_workspace.cjs.
