// Builds the private, local PERF-04 comparison from PERF-03 and PERF-04 JSON evidence.
const fs = require('node:fs');
const path = require('node:path');

const [beforePath, afterPath, sqlPath, outputPath, e2ePath, cpuPath] = process.argv.slice(2);
if (!beforePath || !afterPath || !sqlPath || !outputPath) {
  throw new Error('Usage: node build_perf04_report.cjs before.json after.json sql-profile.json output.html [e2e-http.json]');
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const before = read(beforePath), after = read(afterPath), sql = read(sqlPath);
const e2e = e2ePath && fs.existsSync(e2ePath) ? read(e2ePath) : null;
const cpu = cpuPath && fs.existsSync(cpuPath) ? read(cpuPath) : null;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const fmt = (value, digits = 0) => Number.isFinite(value)
  ? new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value)
  : '—';
const median = values => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const pct = (oldValue, newValue) => oldValue > 0 ? (oldValue - newValue) * 100 / oldValue : null;
const p = value => value == null ? '—' : `${fmt(value, 1)}%`;
const stat = (operation, key) => operation?.summary?.[key]?.median ?? null;
const find = (data, name) => data.operations.find(operation => operation.name === name);
const comparisonNames = [
  'Dashboard · Visão geral',
  'Dashboard · aba individual · expenses',
  'Dashboard · aba individual · clients',
  'Dashboard · aba individual · explorer',
  'Aparência · tema individual · dark',
  'Aparência · tema individual · light',
  'Aparência · paleta individual',
];
const comparisons = comparisonNames.map(name => {
  const oldOperation = find(before, name), newOperation = find(after, name);
  if (!oldOperation || !newOperation) return null;
  const oldMs = stat(oldOperation, 'usableMs'), newMs = stat(newOperation, 'usableMs');
  return { name, oldOperation, newOperation, oldMs, newMs, gain: pct(oldMs, newMs),
    oldLong: stat(oldOperation, 'longTaskTotalMs'), newLong: stat(newOperation, 'longTaskTotalMs'),
    oldBytes: stat(oldOperation, 'transferredBytes'), newBytes: stat(newOperation, 'transferredBytes') };
}).filter(Boolean);
const dashboard = comparisons.find(row => row.name === 'Dashboard · Visão geral');
const p95Label = op => op?.summary?.completionMs?.n >= 5
  ? `${fmt(op.summary.completionMs.p95)} ms*` : 'n/a';
const operationRows = after.operations.map(operation => {
  const summary = operation.summary || {};
  const passed = operation.samples.filter(sample => !sample.error).length;
  return `<tr><th>${esc(operation.name)}</th><td>${fmt(summary.completionMs?.median)} ms</td><td>${fmt(summary.usableMs?.median)} ms</td><td>${p95Label(operation)}</td><td>${fmt(summary.responseMs?.median, 1)} ms</td><td>${fmt(summary.endpointMs?.median, 1)} ms</td><td>${fmt(summary.transferredBytes?.median)} B</td><td>${fmt(summary.longTasksCount?.median, 1)} / ${fmt(summary.longTaskTotalMs?.median)} ms</td><td>${passed}/${operation.samples.length}</td></tr>`;
}).join('');
const comparisonRows = comparisons.map(row => `<tr><th>${esc(row.name)}</th><td>${fmt(row.oldMs)} ms</td><td>${fmt(row.newMs)} ms</td><td class="${row.gain >= 0 ? 'good' : 'warn'}">${p(row.gain)}</td><td>${fmt(row.oldLong)} → ${fmt(row.newLong)} ms</td><td>${fmt(row.oldBytes)} → ${fmt(row.newBytes)} B</td></tr>`).join('');
const sqlRows = ['operational', 'financial'].map(mode => {
  const old = sql.before[mode], current = sql.after[mode];
  const oldWall = median(old.wallMs), newWall = median(current.wallMs);
  const oldCount = median(old.sqlCount), newCount = median(current.sqlCount);
  return `<tr><th>${mode === 'operational' ? 'Operacional' : 'Financeiro'}</th><td>${old.rows} → ${current.rows}</td><td>${fmt(oldWall, 1)} → ${fmt(newWall, 1)} ms</td><td class="good">${p(pct(oldWall, newWall))}</td><td>${fmt(oldCount)} → ${fmt(newCount)}</td><td>${fmt(median(old.kmPolicyLookupQueries))} → ${fmt(median(current.kmPolicyLookupQueries))}</td><td>${fmt(median(old.sqlCumulativeMs))} → ${fmt(median(current.sqlCumulativeMs))} ms</td></tr>`;
}).join('');
const resources = (() => {
  const operation = find(after, 'Dashboard · Visão geral');
  const sample = operation?.samples?.[0];
  const unique = new Map();
  for (const request of sample?.requests || []) {
    if (!request.bytes) continue;
    const previous = unique.get(request.path);
    if (!previous || request.bytes > previous.bytes) unique.set(request.path, request);
  }
  return [...unique.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 12)
    .map(row => `<tr><td><code>${esc(row.path)}</code></td><td>${fmt(row.bytes)} B</td><td>${fmt(row.elapsedMs, 1)} ms</td></tr>`).join('');
})();
const approvalPosts = (e2e?.requests || []).filter(request => request.method === 'POST' && request.path === '/rv-v2/analytics-lab/api/review/:id/');
const baselineCpuRows = (sql.baselineCpuProfile?.topFramesMs || []).map(row => `<tr><td>PERF-03 · ${esc(row.frame)}</td><td>${fmt(row.sampledMs, 1)} ms</td></tr>`).join('');
const currentCpuRows = (cpu?.topFrames || []).slice(0, 12).map(row => `<tr><td>PERF-04 · ${esc(row.frame)}</td><td>${fmt(row.sampledMs, 1)} ms</td></tr>`).join('');
const screenshots = [
  { label: 'Dashboard · baseline PERF-03', folder: path.dirname(beforePath), name: '01-dashboard-vis-o-geral.png' },
  { label: 'Dashboard · revisão final PERF-04', folder: path.dirname(afterPath), name: '04-dashboard-vis-o-geral.png' },
].filter(item => fs.existsSync(path.join(item.folder, item.name)));
const screenshotHtml = screenshots.map(item => {
  const href = path.relative(path.dirname(outputPath), path.join(item.folder, item.name)).replaceAll('\\', '/');
  return `<a href="${esc(href)}"><img src="${esc(href)}" alt="${esc(item.label)}"><span>${esc(item.label)}</span></a>`;
}).join('');
const output = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RV-v2 · PERF-04</title><style>
:root{color-scheme:light;--ink:#17212b;--muted:#637483;--line:#d7e0e7;--blue:#176d93;--bg:#f2f6f8;--good:#08765b;--warn:#aa5b00}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,Segoe UI,sans-serif}.wrap{max-width:1500px;margin:auto;padding:26px}header.hero{background:#102c3b;color:#f6fbfd;border-radius:12px;padding:25px 28px}h1{margin:0;font-size:27px}header p{color:#c7d9e3;margin:7px 0}.meta{display:flex;gap:20px;flex-wrap:wrap;margin-top:14px;color:#d5e5ed}main{display:grid;gap:16px;margin-top:16px}.card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:18px 20px;overflow:auto}h2{margin:0 0 10px;font-size:18px}h3{margin:14px 0 6px;font-size:15px}.muted{color:var(--muted)}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.metric{border:1px solid var(--line);border-radius:8px;padding:14px;background:#f8fafb}.metric strong{display:block;font-size:22px}.metric span{color:var(--muted)}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:8px 9px;border-bottom:1px solid var(--line);vertical-align:top}th{font-weight:650}code{font-size:12px;overflow-wrap:anywhere}.good{color:var(--good);font-weight:700}.warn{color:var(--warn);font-weight:700}.callout{border-left:4px solid var(--blue);padding:10px 14px;background:#eef6f8}.callout.warnbox{border-color:var(--warn);background:#fff8ed}.evidence{display:flex;gap:14px;flex-wrap:wrap}.evidence a{width:min(48%,620px);color:var(--ink);text-decoration:none;border:1px solid var(--line);border-radius:8px;padding:8px;background:#fff}.evidence img{width:100%;height:auto;max-height:500px;object-fit:contain;object-position:top}.evidence span{display:block;padding:7px 2px 2px}.scroll{overflow:auto}.fine{font-size:12px;color:var(--muted)}@media(max-width:800px){.wrap{padding:12px}.grid{grid-template-columns:1fr}.evidence a{width:100%}header.hero{padding:18px}}
</style><div class="wrap"><header class="hero"><h1>PERF-04 · Otimização estrutural</h1><p>Comparação com a baseline PERF-03 e validação da revisão implantada exclusivamente na homologação RV-v2.</p><div class="meta"><span>Baseline: ${esc(before.release)} · ${esc(before.generatedAt)}</span><span>Revisão final: ${esc(after.release)} · ${esc(after.generatedAt)}</span><span>Ambiente: ${esc(after.base)}</span><span>Atualizado: ${new Date().toISOString()}</span></div></header><main>
<section class="card"><h2>Leitura executiva</h2><div class="grid"><div class="metric"><span>Dashboard utilizável · mediana</span><strong>${fmt(dashboard?.oldMs)} → ${fmt(dashboard?.newMs)} ms</strong><span class="good">${p(dashboard?.gain)} mais rápido</span></div><div class="metric"><span>Long tasks acumuladas · Dashboard</span><strong>${fmt(dashboard?.oldLong)} → ${fmt(dashboard?.newLong)} ms</strong><span class="good">${p(pct(dashboard?.oldLong, dashboard?.newLong))} de redução</span></div><div class="metric"><span>Transferência inicial · Dashboard</span><strong>${fmt(dashboard?.oldBytes)} → ${fmt(dashboard?.newBytes)} B</strong><span class="warn">Sem redução material</span></div></div><p>As medidas são medianas de cinco execuções da mesma suíte. O “utilizável” encerra após o critério de interface/data do harness; não equivale a login interativo. Com cinco amostras, o p95 informado pelo harness é o maior valor observado, não uma estimativa estatística robusta.</p></section>
<section class="card"><h2>Antes e depois · operações comparáveis</h2><div class="scroll"><table><thead><tr><th>Operação</th><th>Antes · usável</th><th>Depois · usável</th><th>Variação</th><th>Long tasks acumuladas</th><th>Bytes transferidos</th></tr></thead><tbody>${comparisonRows}</tbody></table></div><p class="fine">Comparação pareada apenas para operações presentes nas duas evidências. Tempo de conclusão e tempo usável aparecem separadamente no inventário completo abaixo.</p></section>
<section class="card"><h2>Perfil do adapter · SQL observado</h2><p>${esc(sql.source)}. Instrumentação temporária/restrita via <code>CaptureQueriesContext</code>; sem DEBUG público e sem exportar valores ou registros.</p><div class="scroll"><table><thead><tr><th>Modo</th><th>Linhas</th><th>Wall mediano</th><th>Variação wall</th><th>Consultas/req.</th><th>Lookup de tarifa KM/req.</th><th>SQL acumulado</th></tr></thead><tbody>${sqlRows}</tbody></table></div><p>A resposta financeira caiu de 59 para 40 consultas por amostra (−32,2%); os 20 lookups repetidos de política KM por requisição foram eliminados. A mediana wall medida no processo caiu, mas o tempo SQL acumulado mudou pouco: rede, aplicação e outras consultas continuam relevantes.</p></section>
<section class="card"><h2>Inventário final · operações, rede e renderização</h2><div class="scroll"><table><thead><tr><th>Operação</th><th>Conclusão</th><th>Usável</th><th>p95* conclusão</th><th>Resposta documento</th><th>API mediana</th><th>Transferência mediana</th><th>Long tasks (contagem / ms)</th><th>Amostras</th></tr></thead><tbody>${operationRows}</tbody></table></div><p class="fine">Resposta documento e API são round-trip observado pelo browser (proxy + rede + servidor), não uma decomposição. Long tasks são tarefas ≥50 ms. FPS e heap são aproximados. “Concorrência controlada” possui três amostras e não calcula p95.</p></section>
<section class="card"><h2>CPU · perfis amostrados</h2><p>PERF-03 registrou ECharts measureText (336 ms), ECharts anônimo (218 ms) e GC (133 ms) como principais frames. PERF-04 foi capturado via CDP em navegação fria: ${cpu ? `${fmt(cpu.sampleCount)} amostras durante ${fmt(cpu.elapsedMs)} ms, ${fmt(cpu.totalSampledMs)} ms atribuídos no perfil.` : 'perfil pós-publicação não disponível.'}</p><div class="grid"><div><h3>Baseline PERF-03</h3><table><tbody>${baselineCpuRows}</tbody></table></div><div><h3>Perfil PERF-04</h3><table><tbody>${currentCpuRows}</tbody></table></div><div class="callout"><strong>Limite:</strong> perfis são amostragens independentes e não estritamente pareadas. A conclusão pareada usa long tasks e tempos de interação da suíte, não a soma do profiler.</div></div></section>
<section class="card"><h2>Recursos iniciais mais pesados</h2><div class="scroll"><table><thead><tr><th>Recurso / endpoint</th><th>Bytes reportados</th><th>Tempo de resposta</th></tr></thead><tbody>${resources}</tbody></table></div><p>O runtime Lucide de ~602 KB agora começa pelo ponto de uso, depois que o módulo do Lab pode iniciar; a tela foi verificada com 25 SVGs montados. A resposta final ainda o transfere durante o carregamento inicial, então não se contabiliza economia de banda. O payload operacional/financeiro e ECharts permanecem grandes.</p></section>
<section class="card"><h2>Aprovação final · caminho E2E</h2><p>Suíte autenticada de escrita isolada: 3/3 cenários passaram (review parcial/remover/restaurar/rateio/aprovar/reabrir; autosave/anexo). Registro criado pela suíte foi limpo pelo comando oficial, que removeu 2 relatórios, 2 despesas e 35 artefatos relacionados; dry-run posterior retornou “Nenhum artefato E2E identificado”.</p>${approvalPosts.length ? `<table><thead><tr><th>POST review final</th><th>Status</th><th>Round-trip</th></tr></thead><tbody>${approvalPosts.map((row, index) => `<tr><td>${index === 0 ? 'Aprovação final · primeiro POST do fluxo' : 'Reabertura · POST seguinte'}</td><td>${row.status}</td><td>${fmt(row.elapsedMs, 1)} ms</td></tr>`).join('')}</tbody></table>` : '<p>Trace E2E de decisão indisponível.</p>'}<div class="callout warnbox"><strong>Gargalo restante comprovado:</strong> a aprovação executa PDF interno, ZIP de clientes e notificação sincronamente após o snapshot/status. O primeiro POST mediu aproximadamente 4,96 s (uma amostra). O restante exige fila durável/worker e validação de entrega; não foi alterado com thread efêmera nesta rodada.</div></section>
<section class="card"><h2>Falhas, limites e segurança</h2><ul><li>Benchmark final: ${after.operations.length} operações; ${after.failures.length} falhas registradas; ${after.totals.consoleErrors} erros de console; ${after.totals.httpFailures} respostas HTTP ≥400.</li><li>${after.totals.failedRequests} cancelamentos de request observados ao desmontar o iframe do comprovante ao sair da conferência; reproduzíveis nas três amostras daquele fluxo e sem resposta HTTP de erro. O GET autenticado direto do comprovante continuou respondendo 200.</li><li>Login GET frio/com cache foi medido; autenticação AD foi excluída e o POST local não foi medido com credencial. Shell foi carregado por sessão local protegida e confirmado programaticamente.</li><li>Não houve alteração a V1, banco produtivo, autenticação, fórmulas financeiras ou migrations. SQL probe e benchmarks foram somente leitura; a única escrita foi a suíte E2E identificada e limpa.</li><li>Metas ainda não atingidas: Dashboard utilizável ≤2 s; listagens ≤800 ms; interação ≤100 ms (não atribuída isoladamente em toda tela); PDF interno ≤3 s na geração final do workflow.</li></ul></section>
<section class="card"><h2>Prioridades seguintes</h2><ol><li>Fazer profiling no frontend da montagem/recalculo de charts (ECharts measureText foi o custo líder no perfil PERF-03) e reduzir inicialização sem remover gráficos nem animações.</li><li>Reduzir o payload dos detalhes operacionais/financeiros por projeção, compressão e consultas seletivas, mantendo todos os dados e permissões.</li><li>Introduzir geração de documentos/notificações em fila durável com estado/retry auditável, sem bloquear o POST final e sem perder comunicações.</li><li>Medir novamente login POST local apenas com um fluxo de credencial de teste autorizado; AD fica fora enquanto desabilitado.</li><li>Repetir em horário/concorrência equivalentes; os recursos externos e variabilidade de homol ainda afetam p95.</li></ol></section>
${screenshotHtml ? `<section class="card"><h2>Capturas comparativas</h2><div class="evidence">${screenshotHtml}</div><p class="fine">Capturas de homologação, protegidas localmente nesta pasta.</p></section>` : ''}
<section class="card"><h2>Dados brutos</h2><p><a href="before/results.json">Baseline PERF-03</a> · <a href="final/results.json">Benchmark final</a> · <a href="sql-profile.json">Perfil SQL agregado</a> · ${e2ePath ? `<a href="${esc(path.relative(path.dirname(outputPath), e2ePath).replaceAll('\\', '/'))}">Trace HTTP E2E</a>` : ''} · ${cpuPath ? `<a href="${esc(path.relative(path.dirname(outputPath), cpuPath).replaceAll('\\', '/'))}">Perfil CPU PERF-04</a>` : ''}</p></section>
</main></div></html>`;
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, output, 'utf8');
console.log(JSON.stringify({ outputPath, comparisons: comparisons.length, operations: after.operations.length,
  approvalPosts: approvalPosts.map(row => row.elapsedMs), dashboardGainPercent: dashboard?.gain }, null, 2));
