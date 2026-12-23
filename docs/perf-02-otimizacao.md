# PERF-02 — Otimização e diagnóstico autenticado

Base: DI-04F `bea5358`, branch isolada `codex/perf-02`.

## Alterações

- Login usa imagens WebP preservando a aparência e pré-carregando o fundo. As
  URLs têm versão no nome e recebem `Cache-Control: public, max-age=31536000,
  immutable` na localização Nginx específica. O fundo caiu de 610.142 para
  19.660 bytes; o logo, de 75.904 para 20.284 bytes (94,2% menos bytes em
  conjunto).
- A API corporativa agrega contagens por status e pagina no banco para quem
  tem permissão global de consulta. Os demais escopos mantêm o avaliador por
  objeto, negações explícitas e acesso próprio; apenas a página serializada é
  devolvida. A tela mantém pesquisa e filtros e mostra total/pendentes globais.
- A lista carrega itens, anexos e histórico da página em lote, reutiliza o
  snapshot de overrides de permissão da requisição e evita buscar decisões uma
  vez por solicitação. A conferência pré-carrega relações e agrupa anexos por
  lançamento. Resolução de política repete consultas somente uma vez por chave
  dentro da requisição; não há cache global de políticas.
- O Lab restaura a rota antes de mostrar o Dashboard. Fora do Dashboard, adia
  os datasets do ERP e o catálogo geográfico até a primeira visita ao Dashboard;
  ECharts e o módulo de solicitações corporativas também são carregados sob
  demanda.

## Validação local

- `relatorios.test_corporate_reports`: 26 testes passaram; dois foram ignorados
  por dependências específicas de Linux e PostgreSQL. Inclui paginação, estados
  globais e comparação de consultas para páginas de 1 e 25 itens, com 30 registros.
- No SQLite local, o capture Django contou 35/34 consultas para páginas de 1/25
  itens com escopo financeiro global, e 34/33 para escopo próprio. A diferença
  fica constante conforme o tamanho da página, cobrindo agregação e autorização.
  A conferência de 1 e 30 lançamentos também passou com no máximo uma consulta
  de diferença, incluindo a pré-carga de anexos e histórico.
- `analytics_lab.tests.IntegratedLabTests`: 6 passaram.
- `npm run test:lab:unit`: 35 passaram.
- `node analytics_lab/test_shell_browser.cjs`: passou em servidor local.
- `manage.py check` e `collectstatic`: passaram; os dois WebP foram publicados
  como recursos estáticos versionados.
- O cliente Django foi autenticado localmente para os testes. Isso valida a
  sessão e a autorização do RV-v2, não o tempo do handshake AD/LDAP.

## Medições e limites

PERF-01 mediu o login de homologação sem sessão: LCP frio 750 ms; repetição com
cache, `loadEventEnd` 278 ms; os dois PNG/JPEG somavam 686.046 bytes e não tinham
cache explícito. Após a publicação, três amostras frias no Chrome DevTools
variaram de 499 a 836 ms de LCP (mediana 662 ms), com TTFB de 20 a 145 ms. Na
última repetição com cache, LCP foi 472 ms e `loadEventEnd` 413 ms. A variação de
TTFB/CDN impede atribuir a diferença de LCP apenas às imagens. A transferência
decodificada das duas imagens é
39.944 bytes e a página mantém oito requisições; CLS ficou em zero. PERF-01 não
capturou consultas SQL do endpoint, portanto não há contagem anterior
comparável. A rota `/rv-v2/analytics-lab/` respondeu 302 para o login sem cookie,
como esperado. Não havia sessão autorizada de homologação no Chrome; assim, não
foram medidos o handshake AD/LDAP nem a navegação autenticada ao vivo. Os testes
locais autenticados validaram a criação de sessão Django e as permissões, não o
serviço de diretório. O tempo da tela de login não deve ser confundido com o
tempo de autenticação.

Não há migrations. Não foi alterada a configuração de autenticação ou produção.
