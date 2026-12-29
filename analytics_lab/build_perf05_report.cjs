// Produces a private, local PERF-05 comparison from existing browser evidence.
const fs = require('node:fs');
const path = require('node:path');

const [beforePath, afterPath, outputPath, e2ePath, queuePath] = process.argv.slice(2);
if (!beforePath || !afterPath || !outputPath) {
  throw new Error('Usage: node analytics_lab/build_perf05_report.cjs before.json after.json output.html [e2e-http.json] [queue.json]');
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const before = read(beforePath), after = read(afterPath);
const e2e = e2ePath && fs.existsSync(e2ePath) ? read(e2ePath) : null;
const queue = queuePath && fs.existsSync(queuePath) ? read(queuePath) : null;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const fmt = (value, digits = 0) => Number.isFinite(value)
  ? new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value)
  : '—';
const pct = (oldValue, newValue) => oldValue > 0 ? (oldValue - newValue) * 100 / oldValue : null;
const percentLabel = value => value == null ? '—' : `${fmt(value, 1)}%`;
const stat = (operation, key) => operation?.summary?.[key]?.median ?? null;
const find = (data, name) => data.operations.find(operation => operation.name === name);
const dashboardBefore = find(before, 'Dashboard · Visão geral');
const dashboardAfter = find(after, 'Dashboard · Visão geral');
const metrics = [
  ['Dashboard utilizável (mediana)', stat(dashboardBefore, 'usableMs'), stat(dashboardAfter, 'usableMs'), ' ms'],
  ['Dashboard concluído (mediana)', stat(dashboardBefore, 'completionMs'), stat(dashboardAfter, 'completionMs'), ' ms'],
  ['Bytes transferidos (mediana)', stat(dashboardBefore, 'transferredBytes'), stat(dashboardAfter, 'transferredBytes'), ' B'],
  ['Long tasks (duração acumulada)', stat(dashboardBefore, 'longTaskTotalMs'), stat(dashboardAfter, 'longTaskTotalMs'), ' ms'],
].map(([label, oldValue, newValue, unit]) => ({ label, oldValue, newValue, unit, change: pct(oldValue, newValue) }));
const metricRows = metrics.map(row => `<tr><th>${esc(row.label)}</th><td>${fmt(row.oldValue)}${row.unit}</td><td>${fmt(row.newValue)}${row.unit}</td><td class="${row.change >= 0 ? 'good' : 'warn'}">${percentLabel(row.change)}</td></tr>`).join('');
const operationRows = after.operations.map(operation => {
  const summary = operation.summary || {};
  const passed = operation.samples.filter(sample => !sample.error).length;
  const p95 = summary.completionMs?.n >= 5 ? `${fmt(summary.completionMs.p95)} ms` : '—';
  return `<tr><th>${esc(operation.name)}</th><td>${fmt(summary.usableMs?.median)} ms</td><td>${fmt(summary.completionMs?.median)} ms</td><td>${p95}</td><td>${fmt(summary.transferredBytes?.median)} B</td><td>${fmt(summary.longTaskTotalMs?.median)} ms</td><td>${passed}/${operation.samples.length}</td></tr>`;
}).join('');
const approval = (e2e?.requests || []).filter(item => item.method === 'POST' && /review/.test(item.path));
const approvalRows = approval.map(item => `<tr><td>${esc(item.path)}</td><td>${esc(item.status)}</td><td>${fmt(item.elapsedMs, 1)} ms</td></tr>`).join('');
const stageRows = (queue?.tasks || []).map(task => `<tr><td>${esc(task.job)}</td><td>v${esc(task.snapshot)}</td><td>${esc(task.status)}</td><td>${fmt(task.queueWaitMs)} ms</td><td>${fmt(task.documentsMs)} ms</td><td>${fmt(task.notificationMs)} ms</td><td>${esc(task.attempts)}</td></tr>`).join('');
const largestResources = (() => {
  const sample = dashboardAfter?.samples?.[0];
  const unique = new Map();
  for (const request of sample?.requests || []) {
    if (!request.bytes) continue;
    const old = unique.get(request.path);
    if (!old || request.bytes > old.bytes) unique.set(request.path, request);
  }
  return [...unique.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 15)
    .map(item => `<tr><td><code>${esc(item.path)}</code></td><td>${fmt(item.bytes)} B</td><td>${fmt(item.elapsedMs, 1)} ms</td></tr>`).join('');
})();
const comparisonCards = metrics.map(row => `<article><span>${esc(row.label)}</span><strong>${fmt(row.oldValue)} → ${fmt(row.newValue)}${row.unit}</strong><small class="${row.change >= 0 ? 'good' : 'warn'}">${percentLabel(row.change)} de redução</small></article>`).join('');
const output = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RV-v2 · PERF-05</title><style>
:root{color-scheme:light;--ink:#182630;--muted:#61717d;--line:#d7e0e6;--blue:#14698d;--good:#087653;--warn:#a45000;--bg:#f1f5f7}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,Segoe UI,sans-serif}.wrap{max-width:1450px;margin:auto;padding:24px}header{background:#102c3b;color:#f5fafc;border-radius:12px;padding:24px}h1{font-size:27px;margin:0}header p{color:#c8d9e2;margin:7px 0}.meta{display:flex;gap:18px;flex-wrap:wrap;margin-top:12px;color:#d4e4eb}main{display:grid;gap:15px;margin-top:15px}.card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:18px 20px;overflow:auto}h2{font-size:18px;margin:0 0 10px}.cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.cards article{padding:13px;border:1px solid var(--line);border-radius:8px;background:#f8fafb}.cards span,.cards small{display:block;color:var(--muted)}.cards strong{display:block;font-size:19px;margin:4px 0}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:left;vertical-align:top;padding:8px;border-bottom:1px solid var(--line)}th{font-weight:650}.good{color:var(--good);font-weight:700}.warn{color:var(--warn);font-weight:700}.scroll{overflow:auto}.note{padding:11px 14px;border-left:4px solid var(--blue);background:#eef6f8}.note.warnbox{border-color:var(--warn);background:#fff8ec}code{font-size:12px;overflow-wrap:anywhere}.fine{font-size:12px;color:var(--muted)}a{color:#145f81}@media(max-width:900px){.wrap{padding:11px}.cards{grid-template-columns:1fr 1fr}header{padding:17px}}@media(max-width:540px){.cards{grid-template-columns:1fr}}
</style><div class="wrap"><header><h1>PERF-05 · Processamento assíncrono e carga inicial</h1><p>Baseline autenticada PERF-04 comparada com a revisão PERF-05 publicada somente na homologação RV-v2.</p><div class="meta"><span>Antes: ${esc(before.release)} · ${esc(before.generatedAt)}</span><span>Depois: ${esc(after.release)} · ${esc(after.generatedAt)}</span><span>Ambiente: ${esc(after.base)}</span><span>Amostras Dashboard: ${esc(dashboardAfter?.summary?.usableMs?.n ?? 0)}</span></div></header><main>
<section class="card"><h2>Resumo de performance</h2><div class="cards">${comparisonCards}</div><p>Percentuais positivos significam redução. A transferência é a medida do harness do navegador; resultados de cache frio/quente permanecem separados nas operações. P95 só é exibido quando há pelo menos cinco amostras.</p></section>
<section class="card"><h2>Dashboard · comparação equivalente</h2><div class="scroll"><table><thead><tr><th>Métrica</th><th>PERF-04</th><th>PERF-05</th><th>Redução</th></tr></thead><tbody>${metricRows}</tbody></table></div><p>A alteração de entrega preserva datasets, ECharts, ícones, gráficos e animações. Nginx aplica gzip apenas a assets estáticos RV-v2; Django comprime respostas da configuração RV-v2 com o middleware que inclui padding BREACH. A location dinâmica personalizada do ERP e toda a V1 permanecem fora da mudança de Nginx.</p></section>
<section class="card"><h2>Aprovação, documentos e notificação</h2><p>A aprovação grava status, snapshot versionado e tarefa durável na mesma transação. PDF e ZIP e a chamada de transporte executam no worker; os estágios são medidos independentemente. Transporte configurado na RV-v2: backend de e-mail local de teste, sem envio externo.</p>${approvalRows ? `<h3>POST de aprovação / revisão</h3><table><thead><tr><th>Endpoint</th><th>HTTP</th><th>Round-trip</th></tr></thead><tbody>${approvalRows}</tbody></table>` : '<p>Trace HTTP da operação de decisão não foi disponibilizado; não estimar a latência a partir dos estágios do worker.</p>'}${stageRows ? `<h3>Estágios do worker</h3><div class="scroll"><table><thead><tr><th>Tarefa E2E</th><th>Snapshot</th><th>Status</th><th>Espera de fila</th><th>PDF + ZIP</th><th>Transporte</th><th>Tentativas</th></tr></thead><tbody>${stageRows}</tbody></table></div>` : '<p>Tempos por estágio do worker não foram coletados ou foram removidos na limpeza E2E. Não há valores inferidos.</p>'}<div class="note warnbox"><strong>Limite de exactly-once:</strong> se o worker cair após o SMTP aceitar uma mensagem mas antes do banco confirmar, o estado vira “incerto” e não é reenviado automaticamente. Há reprocessamento manual com permissão e aviso de possível duplicidade. O transporte de homologação não mede entrega externa.</div></section>
<section class="card"><h2>Inventário de operações pós-deploy</h2><div class="scroll"><table><thead><tr><th>Operação</th><th>Utilizável</th><th>Conclusão</th><th>P95 conclusão*</th><th>Transferência</th><th>Long tasks acumuladas</th><th>Amostras OK</th></tr></thead><tbody>${operationRows}</tbody></table></div><p class="fine">* P95 ausente para menos de cinco amostras. O harness separa critério de usabilidade e conclusão da operação; não atribuir o round-trip do endpoint apenas à aplicação.</p></section>
<section class="card"><h2>Maiores recursos iniciais observados</h2><div class="scroll"><table><thead><tr><th>Recurso / endpoint</th><th>Bytes observados</th><th>Tempo</th></tr></thead><tbody>${largestResources}</tbody></table></div><p>Sem remover conteúdo ou funcionalidade, o foco desta entrega é compressão de transferência. Bibliotecas e datasets continuam presentes e permanecem candidatos para uma rodada posterior de profiling seletivo.</p></section>
<section class="card"><h2>Confiabilidade e operação</h2><ul><li>Snapshot append-only versionado; aprovação e criação da tarefa são atômicas.</li><li>Worker PostgreSQL com claim transacional e skip-locked, lease, recuperação após reinício e retentativas limitadas para documentos.</li><li>Versão histórica e anexos congelados preservados em reabertura.</li><li>Falha documental pode ser reprocessada; transporte incerto exige confirmação explícita e nunca recebe repetição automática.</li><li>Migration 0072 aplicada somente após dump verificado do banco rv_v2_homol; nenhuma alteração à produção/V1/autenticação.</li></ul><div class="note">A suíte focada do snapshot/fila e middleware gzip passou. As seis falhas da regressão ampliada foram reproduzidas com os mesmos resultados na revisão-base 2ad0f22; estão discriminadas como preexistentes, não como falhas introduzidas nesta entrega.</div></section>
<section class="card"><h2>Falhas e evidência automatizada</h2><p>Operações: ${esc(after.operations.length)} · falhas: ${esc(after.failures.length)} · console: ${esc(after.totals.consoleErrors)} · HTTP ≥400: ${esc(after.totals.httpFailures)}.</p><ul>${after.failures.map(item => `<li>${esc(item.operation)}: ${esc(item.error)}</li>`).join('') || '<li>Nenhuma falha automatizada coletada.</li>'}</ul><p>Artifacts e traces permanecem na pasta privada desta entrega. Não incluir storageState, cookies ou credenciais.</p></section>
<section class="card"><h2>Dados de origem</h2><p><a href="before/results.json">Resultados PERF-04</a> · <a href="after/results.json">Resultados PERF-05</a>${e2ePath ? ` · <a href="${esc(path.relative(path.dirname(outputPath), e2ePath).replaceAll('\\', '/'))}">Trace E2E de aprovação</a>` : ''}${queuePath ? ` · <a href="${esc(path.relative(path.dirname(outputPath), queuePath).replaceAll('\\', '/'))}">Medições agregadas da fila</a>` : ''}</p></section>
</main></div></html>`;
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, output, 'utf8');
console.log(`PERF-05 report written: ${outputPath}`);
