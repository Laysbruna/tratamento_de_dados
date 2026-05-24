// ─── AUDITORIA ─────────────────────────────────────────────────
let AUDIT_LOG = [];
function loadAuditLog() {
  try { AUDIT_LOG = JSON.parse(localStorage.getItem('oplabs_audit_log') || '[]'); } catch(e) { AUDIT_LOG = []; }
}
function saveAuditLog() {
  try {
    if (AUDIT_LOG.length > 2000) AUDIT_LOG = AUDIT_LOG.slice(-2000);
    localStorage.setItem('oplabs_audit_log', JSON.stringify(AUDIT_LOG));
  } catch(e) {}
}
function addAuditLog(action, entityType, entityId, before, after) {
  const entry = {
    logId: 'log_' + Date.now() + '_' + Math.random().toString(36).slice(2,5),
    userId: STATE.user?.userId || 'anonymous',
    userName: STATE.user?.name || 'anonymous',
    action, entityType, entityId,
    before, after,
    createdAt: new Date().toISOString()
  };
  AUDIT_LOG.unshift(entry);
  saveAuditLog();
}
function renderAuditList() {
  if (!isCurrentUserAdmin()) {
    document.getElementById('audit-list').innerHTML = '<div class="alert alert-danger">Acesso negado.</div>'; return;
  }
  loadAuditLog();
  const search = (document.getElementById('audit-search')?.value || '').trim().toLowerCase();
  const fAction = document.getElementById('audit-filter-action')?.value || '';
  let list = AUDIT_LOG.filter(l => {
    if (fAction && !l.action.startsWith(fAction)) return false;
    if (search) {
      const blob = (l.action + ' ' + l.userName + ' ' + l.entityType + ' ' + (l.entityId||'')).toLowerCase();
      if (!blob.includes(search)) return false;
    }
    return true;
  }).slice(0, 500);
  if (!list.length) { document.getElementById('audit-list').innerHTML = '<div class="text-muted">Nenhum registro encontrado.</div>'; return; }
  let html = '<div class="table-container"><table><thead><tr><th>Quando</th><th>Usuário</th><th>Ação</th><th>Entidade</th><th>ID</th><th>Detalhes</th></tr></thead><tbody>';
  list.forEach(l => {
    const det = l.after ? JSON.stringify(l.after).slice(0, 80) : (l.before ? JSON.stringify(l.before).slice(0, 80) : '');
    html += `<tr>
      <td class="text-muted" style="font-size:11px;white-space:nowrap">${new Date(l.createdAt).toLocaleString('pt-BR')}</td>
      <td>${esc(l.userName)}</td>
      <td><span class="tag tag-blue">${esc(l.action)}</span></td>
      <td>${esc(l.entityType)}</td>
      <td class="text-muted font-mono" style="font-size:11px">${esc((l.entityId||'').slice(0,40))}</td>
      <td class="text-muted" style="font-size:11px">${esc(det)}</td>
    </tr>`;
  });
  html += '</tbody></table></div>';
  document.getElementById('audit-list').innerHTML = html;
}
function exportAuditLog() {
  if (!requireAdmin('exportar log')) return;
  loadAuditLog();
  downloadText(JSON.stringify(AUDIT_LOG, null, 2), `oplabs-audit-${Date.now()}.json`, 'application/json');
  toast('Log exportado.', 'success');
}

// Hook em ações principais do sistema
const _origSaveNewRule = window.saveNewRule;
window.saveNewRule = function() { _origSaveNewRule(); };  // já loga via addHistory
const _origReprocessAll = window.reprocessAll;
window.reprocessAll = function(opts) {
  _origReprocessAll(opts);
  if (STATE.user) addAuditLog('reprocess', 'project', STATE.project?.projectName || 'current', null, null);
};
const _origExportResults = window.exportResults;
window.exportResults = function(fmt) {
  _origExportResults(fmt);
  addAuditLog('export-results', 'project', STATE.project?.projectName || 'current', null, { format: fmt });
};
const _origExportBackup = window.exportBackup;
window.exportBackup = function() {
  _origExportBackup();
  addAuditLog('export-backup', 'project', STATE.project?.projectName || 'current', null, null);
};
