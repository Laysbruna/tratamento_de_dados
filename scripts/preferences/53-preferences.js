// ─── PREFERÊNCIAS DE TRATAMENTO ─────────────────────────────────
let PREFERENCES = [];
function loadPreferences() {
  try { PREFERENCES = JSON.parse(localStorage.getItem('oplabs_preferences') || '[]'); } catch(e) { PREFERENCES = []; }
}
function savePreferences() {
  try { localStorage.setItem('oplabs_preferences', JSON.stringify(PREFERENCES)); } catch(e) {}
}
function openSavePreferenceModal() {
  if (!STATE.project) { toast('Importe uma base primeiro.', 'error'); return; }
  document.getElementById('pref-name-input').value = '';
  document.getElementById('pref-desc-input').value = '';
  document.getElementById('pref-type-input').value = 'package';
  document.getElementById('pref-scope-input').value = 'global';
  document.getElementById('pref-product-input').value = STATE.project.productType || '';
  document.getElementById('pref-autoapply-input').checked = false;
  document.getElementById('save-pref-modal').classList.add('show');
}
function closeSavePreferenceModal() { document.getElementById('save-pref-modal').classList.remove('show'); }
function saveCurrentAsPreference() {
  const p = STATE.project;
  const name = document.getElementById('pref-name-input').value.trim();
  const desc = document.getElementById('pref-desc-input').value.trim();
  const type = document.getElementById('pref-type-input').value;
  const scope = document.getElementById('pref-scope-input').value;
  const product = document.getElementById('pref-product-input').value || null;
  const autoApply = document.getElementById('pref-autoapply-input').checked;
  if (!name) { toast('Defina um nome.', 'error'); return; }
  const pref = {
    preferenceId: 'pref_' + Date.now() + '_' + Math.random().toString(36).slice(2,5),
    name, description: desc, type, scope, productType: product,
    rules: type === 'package' || type === 'rule' ? [...(p.permanentRules || []), ...STATE.globalRules] : [],
    groupingSettings: type === 'package' || type === 'grouping' ? { ...(p.groupingSettings || {}) } : {},
    manualGroups: type === 'package' || type === 'manualGroup' ? [...(p.manualGroups || [])] : [],
    abbrevDict: type === 'package' || type === 'abbrev' ? { ...STATE.abbrevDict } : {},
    autoApply,
    createdBy: STATE.user?.userId || 'unknown',
    createdByName: STATE.user?.name || 'desconhecido',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastUsedAt: null,
    usageCount: 0,
    active: true
  };
  PREFERENCES.push(pref);
  savePreferences();
  addAuditLog('preference-create', 'preference', pref.preferenceId, null, { name, type, scope });
  closeSavePreferenceModal();
  renderPreferencesList();
  toast('Preferência salva!', 'success');
}
function renderPreferencesList() {
  loadPreferences();
  const search = (document.getElementById('pref-search')?.value || '').trim().toLowerCase();
  const fType = document.getElementById('pref-filter-type')?.value || '';
  const fScope = document.getElementById('pref-filter-scope')?.value || '';
  const fProduct = document.getElementById('pref-filter-product')?.value || '';
  const fActive = document.getElementById('pref-filter-active')?.value || '';

  let list = PREFERENCES.filter(p => {
    if (search && !(p.name.toLowerCase().includes(search) || (p.description||'').toLowerCase().includes(search))) return false;
    if (fType && p.type !== fType) return false;
    if (fScope && p.scope !== fScope) return false;
    if (fProduct && p.productType !== fProduct) return false;
    if (fActive === 'active' && !p.active) return false;
    if (fActive === 'inactive' && p.active) return false;
    return true;
  });

  if (!list.length) {
    document.getElementById('preferences-list').innerHTML = '<div class="alert alert-info">Nenhuma preferência encontrada. Salve uma a partir do projeto atual.</div>';
    return;
  }
  let html = '<div class="card"><div class="table-container"><table><thead><tr><th>Nome</th><th>Tipo</th><th>Escopo</th><th>Produto</th><th>Itens</th><th>Uso</th><th>Status</th><th>Ações</th></tr></thead><tbody>';
  list.forEach(pref => {
    const items = (pref.rules?.length || 0) + Object.keys(pref.groupingSettings||{}).length + (pref.manualGroups?.length||0) + Object.keys(pref.abbrevDict||{}).length;
    html += `<tr>
      <td>
        <strong>${esc(pref.name)}</strong>
        ${pref.autoApply ? ' <span class="tag tag-purple">auto-aplicar</span>' : ''}
        ${pref.description ? '<div class="text-muted" style="font-size:11px">' + esc(pref.description) + '</div>' : ''}
      </td>
      <td>${esc(pref.type)}</td>
      <td>${esc(pref.scope)}</td>
      <td>${esc(pref.productType || '—')}</td>
      <td class="font-mono">${items}</td>
      <td class="text-muted" style="font-size:11px">${pref.usageCount}× ${pref.lastUsedAt ? '· ' + new Date(pref.lastUsedAt).toLocaleDateString('pt-BR') : ''}</td>
      <td>${pref.active ? '<span class="tag tag-green">ativa</span>' : '<span class="tag tag-gray">inativa</span>'}</td>
      <td>
        <div class="btn-group">
          <button class="btn btn-secondary btn-xs" onclick="applyPreference('${pref.preferenceId}')">Aplicar</button>
          <button class="btn btn-secondary btn-xs" onclick="togglePreferenceActive('${pref.preferenceId}')">${pref.active?'Desativar':'Ativar'}</button>
          <button class="btn btn-secondary btn-xs" onclick="duplicatePreference('${pref.preferenceId}')">Duplicar</button>
          <button class="btn btn-danger btn-xs" onclick="deletePreference('${pref.preferenceId}')">✕</button>
        </div>
      </td>
    </tr>`;
  });
  html += '</tbody></table></div></div>';
  document.getElementById('preferences-list').innerHTML = html;
}
function applyPreference(prefId) {
  const pref = PREFERENCES.find(p => p.preferenceId === prefId);
  if (!pref || !STATE.project) { toast('Preferência ou projeto inválido.', 'error'); return; }
  let applied = 0;
  if (pref.rules?.length) {
    pref.rules.forEach(r => {
      if (!STATE.project.permanentRules.find(x => x.from === r.from && x.to === r.to && x.scope === r.scope)) {
        STATE.project.permanentRules.push({ ...r, ruleId: 'r_' + Date.now() + '_' + Math.random().toString(36).slice(2,5) });
        applied++;
      }
    });
  }
  if (pref.groupingSettings) Object.entries(pref.groupingSettings).forEach(([col, cfg]) => {
    if (STATE.project.headers.includes(col)) { STATE.project.groupingSettings[col] = cfg; applied++; }
  });
  if (pref.manualGroups?.length) pref.manualGroups.forEach(g => {
    if (STATE.project.headers.includes(g.col)) { STATE.project.manualGroups.push(g); applied++; }
  });
  if (pref.abbrevDict) Object.assign(STATE.abbrevDict, pref.abbrevDict);
  pref.usageCount = (pref.usageCount || 0) + 1;
  pref.lastUsedAt = new Date().toISOString();
  savePreferences();
  addAuditLog('preference-apply', 'preference', pref.preferenceId, null, { applied, name: pref.name });
  markNeedsReprocessing();
  renderPreferencesList();
  toast(`${applied} item(s) aplicados. Resultados atualizando automaticamente.`, 'success');
}
function togglePreferenceActive(prefId) {
  const pref = PREFERENCES.find(p => p.preferenceId === prefId); if (!pref) return;
  pref.active = !pref.active;
  pref.updatedAt = new Date().toISOString();
  savePreferences(); renderPreferencesList();
  toast(pref.active ? 'Ativada.' : 'Desativada.', 'success');
}
function duplicatePreference(prefId) {
  const src = PREFERENCES.find(p => p.preferenceId === prefId); if (!src) return;
  const copy = JSON.parse(JSON.stringify(src));
  copy.preferenceId = 'pref_' + Date.now() + '_' + Math.random().toString(36).slice(2,5);
  copy.name = src.name + ' (cópia)';
  copy.usageCount = 0; copy.lastUsedAt = null;
  copy.createdAt = new Date().toISOString();
  PREFERENCES.push(copy); savePreferences(); renderPreferencesList();
  toast('Duplicada.', 'success');
}
function deletePreference(prefId) {
  const pref = PREFERENCES.find(p => p.preferenceId === prefId); if (!pref) return;
  confirmDlg(`Excluir preferência "${pref.name}"?`, () => {
    PREFERENCES = PREFERENCES.filter(p => p.preferenceId !== prefId);
    savePreferences();
    addAuditLog('preference-delete', 'preference', prefId, { name: pref.name }, null);
    renderPreferencesList();
    toast('Excluída.', 'success');
  });
}
function exportPreferences() {
  loadPreferences();
  if (!PREFERENCES.length) { toast('Nenhuma preferência para exportar.', 'error'); return; }
  downloadText(JSON.stringify(PREFERENCES, null, 2), `oplabs-preferences-${Date.now()}.json`, 'application/json');
  toast('Preferências exportadas.', 'success');
}
function importPreferences() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
  inp.onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const arr = JSON.parse(r.result);
        if (!Array.isArray(arr)) throw new Error('Formato inválido');
        let added = 0;
        arr.forEach(p => {
          if (!PREFERENCES.find(x => x.preferenceId === p.preferenceId)) { PREFERENCES.push(p); added++; }
        });
        savePreferences(); renderPreferencesList();
        toast(`${added} preferência(s) importadas.`, 'success');
      } catch(e) { toast('Arquivo inválido.', 'error'); }
    };
    r.readAsText(f);
  };
  inp.click();
}

// ─── DETECÇÃO DE PREFERÊNCIAS APLICÁVEIS APÓS IMPORT ──────────
function findApplicablePreferences() {
  loadPreferences();
  if (!STATE.project) return [];
  const p = STATE.project;
  return PREFERENCES.filter(pref => {
    if (!pref.active) return false;
    if (pref.scope === 'project') return false;   // projeto-específico não migra
    if (pref.scope === 'product' && pref.productType && pref.productType !== p.productType) return false;
    return true;
  });
}
let _foundPrefSelected = new Set();
function showFoundPreferencesIfAny() {
  const apps = findApplicablePreferences();
  if (!apps.length) return;
  const auto = apps.filter(p => p.autoApply);
  const manual = apps.filter(p => !p.autoApply);
  // Aplica automaticamente as marcadas como auto-apply
  if (auto.length) {
    auto.forEach(p => applyPreference(p.preferenceId));
    toast(`${auto.length} preferência(s) globais aplicadas automaticamente.`, 'info');
  }
  if (!manual.length) return;
  document.getElementById('found-pref-summary').textContent = `Foram encontradas ${manual.length} preferência(s) que podem ajudar no tratamento desta pesquisa.`;
  _foundPrefSelected = new Set();
  let html = '<div style="display:flex;flex-direction:column;gap:8px">';
  manual.forEach(p => {
    const items = (p.rules?.length || 0) + Object.keys(p.groupingSettings||{}).length + (p.manualGroups?.length||0);
    html += `<label style="display:flex;align-items:flex-start;gap:10px;padding:10px;background:var(--bg-primary);border:1px solid var(--border-color);border-radius:6px;cursor:pointer">
      <input type="checkbox" data-pid="${p.preferenceId}" onchange="toggleFoundPref('${p.preferenceId}', this.checked)">
      <div style="flex:1">
        <div style="font-weight:600">${esc(p.name)}</div>
        <div class="text-muted" style="font-size:11px">${esc(p.description || '—')}</div>
        <div class="text-muted" style="font-size:11px;margin-top:3px">Tipo: ${esc(p.type)} · Escopo: ${esc(p.scope)} · Produto: ${esc(p.productType || '—')} · ${items} item(s) · Uso: ${p.usageCount}×</div>
      </div>
    </label>`;
  });
  html += '</div>';
  document.getElementById('found-pref-list').innerHTML = html;
  document.getElementById('found-pref-modal').classList.add('show');
}
function toggleFoundPref(pid, ck) { if (ck) _foundPrefSelected.add(pid); else _foundPrefSelected.delete(pid); }
function applySelectedPreferences() {
  if (!_foundPrefSelected.size) { toast('Nenhuma selecionada.', 'info'); closeFoundPreferences(); return; }
  _foundPrefSelected.forEach(pid => applyPreference(pid));
  closeFoundPreferences();
}
function applyAllPreferences() {
  const apps = findApplicablePreferences().filter(p => !p.autoApply);
  apps.forEach(p => applyPreference(p.preferenceId));
  closeFoundPreferences();
}
function closeFoundPreferences() { document.getElementById('found-pref-modal').classList.remove('show'); }

// Hook no parseTabular para sugerir preferências após import
const _origParseTabular = window.parseTabular;
window.parseTabular = function(matrix, meta) {
  _origParseTabular(matrix, meta);
  setTimeout(showFoundPreferencesIfAny, 300);
};
