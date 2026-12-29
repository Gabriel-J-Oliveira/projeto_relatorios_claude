# PERF-05 — fila durável de finalização e carga inicial

## Escopo

Esta revisão mantém aprovação financeira no caminho síncrono somente para a transação de decisão, snapshot financeiro versionado e criação da tarefa. PDF interno, ZIP por cliente e notificação são processados pelo worker `process_finalization_jobs`, fora da requisição.

Cada tarefa aponta para um snapshot imutável e único. A reabertura cria uma nova versão; tarefas antigas continuam vinculadas ao conteúdo e aos anexos congelados da versão original. Documentos são persistidos no storage privado e associados à tarefa.

## Estados e recuperação

- `pending`: aguardando worker, com backoff exponencial limitado entre 30 segundos e 30 minutos.
- `processing`: geração dos documentos em andamento, com lease renovado durante ZIPs longos.
- `notifying`: transporte de notificação iniciado.
- `sent`: transporte de teste aceitou a mensagem.
- `failed`: tentativas documentais esgotadas; requer ação autorizada para reprocessar.
- `uncertain`: worker caiu ou o transporte falhou depois de começar. Não há retry automático, pois o provedor pode ter aceitado a mensagem.

No Admin, falha documental e envio incerto têm ações distintas. A segunda informa que a confirmação manual pode duplicar a notificação. Erros conhecidos antes da chamada ao transporte ficam como falha reprocessável; somente erro após iniciar o transporte ou queda nessa fase fica incerto. O reprocessamento exige permissão específica, acesso financeiro e visibilidade do relatório; a decisão é registrada no histórico. A chave idempotente identifica a finalização, e o cabeçalho `Message-ID` é determinístico. SMTP não fornece garantia universal de exactly-once; por isso, resultados ambíguos são bloqueados para intervenção humana.

## Operação isolada RV-v2

Migration `0072_perf05_durable_finalization` deve ser aplicada exclusivamente ao banco `rv_v2_homol`, após dump validado. Ela copia os snapshots atuais para versão 1 sem criar notificações retroativas e instala trigger PostgreSQL de imutabilidade. O gatilho só aceita remoção na rotina E2E confirmada, dentro da conexão da homologação.

O worker é definido por `deploy/rv-v2/rv-v2-finalization-worker.service` e usa o mesmo módulo privado de settings já configurado no serviço web via `PYTHONPATH=/etc/rv-v2`, sem editar esse arquivo nem o drop-in de autenticação. O backend de e-mail da configuração V2 permanece `django.core.mail.backends.locmem.EmailBackend`; não envia e-mails reais. Antes de operar, instalar a unidade, executar `systemctl daemon-reload`, habilitar/iniciar e acompanhar `journalctl -u rv-v2-finalization-worker` e `manage.py finalization_queue_status --check --recent 20`.

O worker grava PDFs/ZIPs no storage privado configurado pela V2. Nunca publicar as URLs de arquivo nem mudar a configuração de storage para tornar os documentos públicos.

## Compressão e segurança

`GZipMiddleware` foi habilitado somente em `app_relatorios.settings.rv_v2`. O Django aplica padding BREACH aos corpos comprimidos. Nginx adiciona `deploy/rv-v2/rv-v2-gzip.conf` apenas às duas locations estáticas RV-v2 (`.mjs` e demais assets), sem alterar o ERP V1 nem comprimir a location dinâmica de páginas autenticadas. Validar o arquivo efetivo com `nginx -t` e conferir `Content-Encoding` no prefixo `/rv-v2/static/`.

## Validação

Testes focados cobrem aprovação e enqueue atômicos, versões após reabertura, geração vinculada à versão correta, backoff, recuperação de lease, falha documental, estado incerto de notificação, autorização e middleware gzip. A suíte ampliada de fluxo foi comparada ao commit-base: as seis falhas identificadas reproduzem no baseline e não são regressões desta branch; ficam registradas no relatório PERF-05.

O benchmark deve comparar condições equivalentes com PERF-04, separar latência do POST de aprovação dos estágios documentais e do transporte de teste, e registrar bytes efetivamente transferidos, console, HTTP, long tasks e métricas de navegação. A amostra de aprovação PERF-04 é única e não representa mediana; não inferir P95 a partir dela.

## Resultado observado na homologação

Na suíte autenticada de 29/12/2026, com cinco amostras por operação, Dashboard Overview transferiu 6.147.170 B na baseline PERF-04 e 1.376.685 B nesta revisão (−77,6%). O Dashboard utilizável foi 3.542,4 ms → 4.695,1 ms; conclusão 4.045,3 ms → 5.199 ms; long tasks acumuladas 950 ms → 2.126 ms. Portanto, a meta de 2 s não foi atingida e a redução de bytes não se traduziu em redução observada do tempo. Não se atribui essa piora causalmente ao gzip: as respostas maiores do Dashboard foram comprimidas e os tempos HTTP das duas APIs ficaram entre cerca de 1,4–1,7 s; CPU/renderização e variação do servidor precisam de profiling adicional.

No E2E final, o POST de aprovação foi uma amostra de 340,3 ms; a espera na fila foi 45 ms; PDF+ZIP levou 4.167 ms; o transporte locmem levou 78 ms. O perfil CDP teve 2.149 amostras; frames atribuídos incluíram ECharts (155 ms), GSAP (41,3 ms), módulo de dados (32,1 ms) e `lab.mjs` (31,7 ms). Frames `program`/`idle` não são atribuídos à aplicação. O run teve zero falhas, erros de console e respostas HTTP ≥400; o E2E concluiu 3/3 cenários. Um erro pré-transporte encontrado no primeiro run (decimal JSON como string) foi corrigido e o E2E repetido passou. Os registros marcados pelo harness foram removidos e a limpeza/queue status finais retornaram vazios.

