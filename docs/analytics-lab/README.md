# Analytics Lab 01

O estado da integração autenticada com o ERP, as rotas oficiais reutilizadas,
os limites da DI-03 e a validação PostgreSQL estão em
[DI-03 — Integração ao ERP](di-03-integration.md).

Protótipo de homologação do RV. A branch `feature/analytics-lab-01` não altera
nem substitui o dashboard oficial. O laboratório não importa settings, apps,
middleware, sessões nem credenciais do ERP. O único backend de banco configurado
é `django.db.backends.dummy`; não há models, migrations ou chamadas a dados reais.

A segunda iteração está descrita em [Visão Geral 02](visao-geral-02.md), com as
decisões sobre período, filtros de relatório e reconciliação financeira.

Para os estilos aplicáveis, o significado das referências e o procedimento de
validação desta rodada, consulte [Chart Studio 03](chart-studio-03.md).

A identidade atual está em [Graphite & Petroleum](graphite-petroleum-04.md).
Os refinamentos e tokens consolidados da quinta iteração estão em
[Analytics Lab 05](analytics-lab-05.md).
O layout externo integrado da sexta iteração está em
[Petroleum Shell 06](analytics-lab-06.md).

A exploração contextual dos indicadores e as barras divergentes estão em
[Metric Spotlight 07](analytics-lab-07.md).
As abas conectadas e o modo lateral restaurável estão em
[Petroleum Connected Tabs 08](analytics-lab-08.md).

A personalização de paletas, acabamentos e seleção da navbar lateral está em
[Sidebar Studio 09](analytics-lab-09.md).

Os refinamentos finais da interface, o preset **Padrão 01**, o acabamento
Sapphire Sweep, as abas conectadas, os KPI cards e a confirmação do Chart Studio
estão em [Analytics Lab 10](analytics-lab-10.md).

A arquitetura provisória de quatro abas e a implementação financeira da
iteração 11 estão em [Analytics Lab 11 · Financeiro](analytics-lab-11-financeiro.md).
O workspace investigativo com reconciliação temporal e drill-down hierárquico está em
[Analytics Lab 11.1 · Financial Intelligence Workspace](analytics-lab-11-1-financial-intelligence.md).

[Global Motion & Appearance](global-motion.md) descreve a coreografia
compartilhada, o seletor do cabeçalho e o smoke local.

## Navegação de homologação

O Lab público usa o administrador fictício protegido para a navegação simulada.
Não representa o usuário conectado no ERP. Os links com seta (Legado, Ajuda
e Adiantamentos) abrem o ERP em outra aba, sujeitos ao login e à autorização
do destino. Não há consulta de sessão no Lab. Na integração, substituir a
projeção de menu pelos flags de `permissoes_erp` da sidebar oficial.
Usuários abre o diretório simulado; Permissões usa a mesma coleção de contas.

Em Dashboard > Clientes, o ritmo mensal da carteira exclui rascunhos.
A agenda mensal respeita os filtros e mostra valores atribuídos, não o total
integral de um relatório compartilhado. O Playground não tem entrada na UI;
Aparência e Chart Studio continuam disponíveis.

## UI Lab: Relatórios Técnicos

Na navegação principal, **Dashboard** reúne as quatro Connected Tabs e
**Relatórios** abre a listagem operacional experimental (`#reports`). A tabela
editorial compartilha paletas e acabamentos do shell, mas não tem dependência
do Chart Studio.

O protótipo espelha as colunas, filtros e ações da listagem oficial. A prévia
percorre os resultados filtrados e abre a consulta simulada completa. Criar,
editar, duplicar e excluir gravam somente no armazenamento do navegador; essas
mudanças não são levadas ao dataset analítico nem ao ERP. Os comprovantes
são nomes fictícios, sem arquivos associados.

O botão **Novo relatório** abre o workspace experimental de criação V1 (`#reports/create`), com **Dados Gerais**, **Despesas** e **Quilometragem**. O rascunho é salvo apenas no `localStorage`; nenhuma informação é enviada ao ERP. Quando publicado, o Lab não chama endpoints autenticados do ERP para geocodificação, rota ou política de reembolso: esses recursos ficam indisponíveis e mantêm fallback manual, sem coordenadas ou tarifas inventadas. O servidor loopback `127.0.0.1:8179` pode ser usado pelos smokes com respostas locais interceptadas. Contratos oficiais e divergências: [Quilometragem — contratos funcionais](report-creation-km-contracts.md). Smokes: `node analytics_lab/test_report_create_workspace.cjs` e `node analytics_lab/test_report_km_stage.cjs`.

No Studio, **Novo relatório** oferece três destinos: viagem (V1 preservada), Despesas avulsas e Relatório de despesas — clientes e parceiros. Avulsas tem abas isoladas para Alimentação, Estacionamento, Hotel, Uber e Quilometragem, com contadores e resumo/revisão consolidados. Linhas, Bancada e Extrato não duplicam lançamentos ou anexos. O fluxo de KM não é independente e pode ser o único tipo de item na solicitação. A tarifa do exemplo é apenas fator demonstrativo da planilha, nunca política contratual. Matriz e pendências: [DI-01 / DI-02 — Form Studio corporativo](di-01-form-studio.md). Smoke: `node analytics_lab/test_di02_studio.cjs`.

O **Living Report V2** é uma alternativa experimental independente em
`#reports/create-v2`; a V1 e o botão **Novo relatório** permanecem inalterados.
Na V2, os Dados Gerais são compostos diretamente no documento narrativo, com
modalidade de custo, clientes e motivos, equipe e beneficiário, período, destinos
e anotações. O rascunho usa a chave local `rv.analytics.01.report-creation-v2-draft-v1`,
separada da V1; a importação aceita apenas registros fictícios e não transfere
despesas, quilometragem ou comprovantes. A etapa não grava dados no ERP.
Smoke: `node analytics_lab/test_report_create_v2.cjs`.

A bancada local de conferência financeira é aberta pela ação de conferência em
alguns relatórios fictícios da listagem (`#reports/review/<id>`). Ações, rateios
e histórico permanecem no navegador e não são enviados ao ERP. Contratos
consultados e limites da simulação: [Financial Review Workspace](financial-review-workspace.md).

A consulta final somente leitura está disponível pela seta em registros fictícios
aprovados ou rejeitados (`#reports/consult/<id>`). O Financial Statement destaca o
resultado aprovado e o acerto ao beneficiário, mantendo despesas, comprovantes,
itinerário, clientes, histórico e consolidação por cliente; não consulta snapshots
nem dados reais, e valores/políticas são cenários de interface.
Contratos e limites: [Financial Report Consultation](financial-report-consultation.md).

Referências de composição: [SlothUI](https://dribbble.com/slothUI) para
hierarquia tabular, [Tablecn](https://github.com/sadmann7/tablecn) para controles
de investigação e [Attio](https://attio.com/help/reference/managing-your-data/records/create-and-view-records)
para a prévia que preserva o contexto da lista. Smoke dedicado:
`node analytics_lab/test_reports_workspace.cjs`, com o Lab local em execução.

## Executar localmente

```powershell
python -m venv .venv-lab
.\.venv-lab\Scripts\python.exe -m pip install -r analytics_lab/requirements.txt
.\.venv-lab\Scripts\python.exe analytics_lab/prepare_assets.py
$env:ANALYTICS_LAB_DEV = "1"
.\.venv-lab\Scripts\python.exe -m django runserver 127.0.0.1:8179 --settings=analytics_lab.settings
```

Abra [Analytics Lab local](http://127.0.0.1:8179/analytics-lab/).
As ferramentas JavaScript de desenvolvimento ficam no `package.json` raiz,
separadas dos requirements e do pacote de produção. Com Node.js 24.22 ou mais
recente, instale as versões fixadas pelo lockfile:

```powershell
npm ci
npm run test:lab:unit
npm run smoke:lab:visual
```

O smoke visual existente (`analytics_lab/test_shell_browser.cjs`) usa o Chrome
instalado quando detectável e cobre navegação, temas, viewport, popovers e
exportação. Por padrão, aceita somente o servidor local em
`http://127.0.0.1:8179/analytics-lab/` e grava screenshots em
`artifacts/playwright/analytics-lab-shell/` (ignorado pelo Git). Para outro
Chrome local, defina `LAB_CHROME`; o URL pode ser ajustado com
`LAB_TEST_URL`, desde que permaneça em loopback. Se não houver Chrome local,
instale o Chromium gerenciado por Playwright com
`npm run install:playwright-browser`.

Os demais scripts existentes podem ser executados diretamente com
`node analytics_lab/test_*.cjs` ou `npm exec -- node tests_js/...` após `npm ci`.
Alguns aceitam `LAB_SCREENSHOTS`; os que usam autenticação de homologação também
aceitam `LAB_TEST_CREDENTIALS`, caminho de um JSON privado com `username` e
`password`. Nunca adicione credenciais ao Git. Não copie `node_modules`, o
manifesto JS ou screenshots para a publicação do ERP ou do serviço do Lab.

## Dados e interpretação

- Fonte única em `data.mjs`: seed fixa; 18 meses (jun/2025 a nov/2026);
  1.500 relatórios, 8.000 despesas, 45 técnicos, 100 clientes e 4 empresas fictícias.
  Nomes são gerados, sem importação ou vínculo com pessoas e entidades reais.
- Cada relatório corresponde a uma viagem com uma ou duas visitas. Despesas
  referenciam a visita, viagem e relatório; a seleção pode conter apenas parte de
  uma viagem. Médias usam somente as despesas e os denominadores distintos da
  seleção. Soma monetária em centavos; arredondamento apenas na apresentação.
- Filtros globais, seleções de gráficos e filtros de presets locais são visíveis
  e combinados por interseção. O mapa tem seleção local até o comando de aplicar.
  Gráficos de top N abrem os registros dos grupos exibidos. Distintos e médias
  não são partições aditivas e não aparecem como donut/treemap no Explorador.
- Municípios usam códigos e malhas do [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3).
  O mapa utiliza a malha de menor resolução oficial e baixa somente a UF aberta.
  Marcadores proporcionais usam o centro da caixa envolvente da geometria, não
  coordenadas de visitas reais. Uma região sem registros é diferente de uma
  região com registros cujo indicador vale zero.
- Preferências de design e análises nomeadas são locais ao navegador. O
  laboratório não envia telemetria e não depende de APIs externas em execução.

## Assets e referências

Python: Django 6.0.4, Gunicorn 23.0.0 e WhiteNoise 6.12.0. Frontend: Bootstrap
5.3.3, ECharts 5.6.0, GSAP/Flip 3.13.0, Tom Select 2.4.3, Flatpickr 4.6.13 e
Lucide 0.468.0. Os arquivos são adquiridos no build, servidos localmente e
enumerados com SHA-256 no manifesto gerado. Sem React; Alpine e HTMX não foram
necessários, pois não há renderização parcial do servidor. Tabelas usam HTML
nativo com busca, ordenação e paginação, sem Tabulator.

O [Metrics Catalog](https://www.lightdash.com/metrics-catalog) inspirou Spotlight,
catálogo pesquisável e decomposição, e as
[demonstrações de embedding](https://www.lightdash.com/embedding) orientaram o
drill-through. As coleções [SaaSUI Analytics](https://www.saasui.design/pattern/analytics)
e [Tremor Blocks](https://blocks.tremor.so/) serviram de referência para densidade
e composição. A navegação territorial foi construída com dados oficiais do IBGE
e ECharts, sem usar mapas ou assets de produtos de referência.

## Operação no servidor

- URL: [homologação HTTPS](https://relatorios.control.local/analytics-lab/); o caminho do laboratório não exige autenticação HTTP e não encaminha cookies ou credenciais ao serviço isolado. O login do ERP permanece protegido e independente.
- Diretório e venv: `/opt/analytics-lab-01` e `/opt/analytics-lab-01/venv`.
  O arquivo `REVISION` identifica o commit correspondente ao pacote.
- Unidade: `analytics-lab-01.service`, usuário dinâmico do systemd e Gunicorn
  em `127.0.0.1:18081`. O Nginx não repassa credenciais ou cookies do ERP ao
  processo; a rota do laboratório aceita apenas leitura (`GET`/`HEAD`).
- Para publicar em ambiente limpo, prepare os assets localmente e faça um
  tar.gz da pasta de trabalho `analytics_lab` (sem venv, credenciais ou cache
  Python). Inclua obrigatoriamente `assets/lab-static/vendor/`,
  `assets/lab-static/geo/` e `assets/lab-static/manifest.json`: esses arquivos
  são gerados no build e ignorados pelo Git, mas necessários ao servidor. Um
  `git archive` da árvore rastreada não é um pacote de release completo.
  Envie-o como `lab.tar.gz` a um diretório privado temporário no servidor,
  juntamente com `REVISION`; não é necessário criar credenciais HTTP para o Lab.
  Execute `sudo bash install.sh <diretório-privado>` com o instalador do
  commit da release. Retire os artefatos de staging depois da instalação.
- Para desativar, remova **somente** a linha de include
  `include /etc/nginx/snippets/analytics-lab-01.conf;` do bloco HTTPS do
  virtual host do ERP. Rode `sudo nginx -t` e, só se passar,
  `sudo systemctl reload nginx`. Depois execute
  `sudo systemctl disable --now analytics-lab-01.service`. Valide o login e
  o PID do ERP. Não reinicie o Gunicorn principal.
- Para remoção definitiva após a desativação, retire a unidade exclusiva,
  o snippet e o diretório verificado `/opt/analytics-lab-01`, e
  execute `sudo systemctl daemon-reload`. A cópia pré-instalação do virtual
  host é apenas referência, não deve sobrescrever mudanças posteriores.

## Roteiro de homologação

1. Abra Despesas totais, compare períodos e confira a soma em Consultar registros.
2. Selecione Hospedagem no gráfico ou no Spotlight e verifique o chip de origem
   e a atualização dos rankings. Abra um relatório e navegue até suas despesas.
3. Explore uma UF e um município, alterne intensidade/círculos e confirme que
   apenas o mapa muda até aplicar ao dashboard.
4. No Explorador, escolha uma pergunta, altere o agrupamento e salve a análise.
5. Alterne o tema e teste os presets, a entrada e os estados lento/vazio pelo
   Design Playground.

Este ambiente não modela a contabilidade oficial nem os casos históricos do ERP.
Não há contas individuais, compartilhamento de análises ou armazenamento em
servidor; são decisões para a fase de integração após homologação.
