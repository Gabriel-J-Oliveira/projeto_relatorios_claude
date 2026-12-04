# Analytics Lab 01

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
As cinco views em abas conectadas e o modo lateral restaurável estão em
[Petroleum Connected Tabs 08](analytics-lab-08.md).

A personalização de paletas, acabamentos e seleção da navbar lateral está em
[Sidebar Studio 09](analytics-lab-09.md).

Os refinamentos finais da interface, o preset **Padrão 01**, o acabamento
Sapphire Sweep, as abas conectadas, os KPI cards e a confirmação do Chart Studio
estão em [Analytics Lab 10](analytics-lab-10.md).

## Executar localmente

```powershell
python -m venv .venv-lab
.\.venv-lab\Scripts\python.exe -m pip install -r analytics_lab/requirements.txt
.\.venv-lab\Scripts\python.exe analytics_lab/prepare_assets.py
$env:ANALYTICS_LAB_DEV = "1"
.\.venv-lab\Scripts\python.exe -m django runserver 127.0.0.1:8179 --settings=analytics_lab.settings
```

Abra [Analytics Lab local](http://127.0.0.1:8179/analytics-lab/).
Para testes, execute `node --test analytics_lab/test_data.mjs` e
`node analytics_lab/test_browser.cjs` com Playwright disponível no `NODE_PATH`.
Use `LAB_CHROME` para o executável do Chrome e `LAB_SCREENSHOTS` para a pasta
de evidências. O teste também aceita `LAB_TEST_URL` e
`LAB_TEST_CREDENTIALS` (caminho de um JSON privado com `username` e `password`).
Nunca adicione esse arquivo ao Git.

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

- URL: [homologação HTTPS](https://relatorios.control.local/analytics-lab/).
- Diretório e venv: `/opt/analytics-lab-01` e `/opt/analytics-lab-01/venv`.
  O arquivo `REVISION` identifica o commit correspondente ao pacote.
- Unidade: `analytics-lab-01.service`, usuário dinâmico do systemd e Gunicorn
  em `127.0.0.1:18081`. O Nginx autentica página e assets com um arquivo
  htpasswd dedicado e não repassa credenciais ou cookies do ERP ao processo.
- Para publicar em ambiente limpo, prepare os assets localmente e faça um
  tar.gz da pasta de trabalho `analytics_lab` (sem venv, credenciais ou cache
  Python). Inclua obrigatoriamente `assets/lab-static/vendor/`,
  `assets/lab-static/geo/` e `assets/lab-static/manifest.json`: esses arquivos
  são gerados no build e ignorados pelo Git, mas necessários ao servidor. Um
  `git archive` da árvore rastreada não é um pacote de release completo.
  Envie-o como `lab.tar.gz` a um diretório privado temporário no servidor,
  juntamente com `REVISION` e um `htpasswd` bcrypt gerado por `htpasswd -niB`.
  Execute `sudo bash install.sh <diretório-privado>` com o instalador do
  commit da release. Retire os artefatos de staging depois da instalação.
- Para desativar, remova **somente** a linha de include
  `include /etc/nginx/snippets/analytics-lab-01.conf;` do bloco HTTPS do
  virtual host do ERP. Rode `sudo nginx -t` e, só se passar,
  `sudo systemctl reload nginx`. Depois execute
  `sudo systemctl disable --now analytics-lab-01.service`. Valide o login e
  o PID do ERP. Não reinicie o Gunicorn principal.
- Para remoção definitiva após a desativação, retire a unidade exclusiva,
  o snippet, o htpasswd e o diretório verificado `/opt/analytics-lab-01`, e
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
