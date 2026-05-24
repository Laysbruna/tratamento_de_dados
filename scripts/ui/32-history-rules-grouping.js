// ─── HISTÓRICO ───────────────────────────────────────────
function addHistory(type, action, description) {
  if (!STATE.project) return;
  STATE.project.history.unshift({ at: new Date().toISOString(), type, action, description });
  if (STATE.project.history.length > 500) STATE.project.history.pop();
}
function renderHistory() {
  const list = STATE.project?.history || [];
  if (!list.length) { document.getElementById('history-list').innerHTML = '<div class="text-muted">Nenhuma ação registrada.</div>'; return; }
  let html = '';
  list.forEach(h => {
    const dt = new Date(h.at);
    html += `<div class="history-item">
      <span class="history-time">${dt.toLocaleString('pt-BR')}</span>
      <span class="history-action">${esc(h.action)}</span>
      <span style="flex:1">${esc(h.description)}</span>
    </div>`;
  });
  document.getElementById('history-list').innerHTML = html;
}
function clearHistory() {
  confirmDlg('Limpar todo o histórico?', () => { STATE.project.history = []; renderHistory(); toast('Histórico limpo.', 'success'); });
}
function undoLastAction() {
  const stack = STATE.project?.undoStack;
  if (!stack || !stack.length) { toast('Nada para desfazer.', 'info'); return; }
  const last = stack.pop();
  if (last.type === 'rename') {
    const g = STATE.project.processedColumns[last.col]?.groups[last.idx];
    if (g) { g.label = last.previousLabel; g.finalLabel = last.previousLabel; }
  } else if (last.type === 'ignore') {
    const g = STATE.project.processedColumns[last.col]?.groups[last.idx];
    if (g) g.ignored = false;
  } else if (last.type === 'rule') {
    STATE.project.permanentRules = STATE.project.permanentRules.filter(r => r.ruleId !== last.ruleId);
  } else if (last.type === 'manualGroup') {
    STATE.project.manualGroups = STATE.project.manualGroups.filter(g => g !== last.group);
  }
  addHistory('undo', 'Desfazer', last.type);
  markNeedsReprocessing();
  renderHistory(); renderResults();
  toast('Última ação desfeita.', 'success');
}

// ─── REGRAS ──────────────────────────────────────────────
function openNewRuleModal(skipReset) {
  if (!skipReset) {
    document.getElementById('rule-from').value = '';
    document.getElementById('rule-to').value = '';
    document.getElementById('rule-scope').value = 'column';
    const sel = document.getElementById('rule-col');
    sel.innerHTML = STATE.project.headers.map(h => `<option value="${esc(h)}">${esc(h)}</option>`).join('');
  }
  // multi-chips
  const multi = document.getElementById('rule-multi-chips');
  multi.innerHTML = STATE.project.headers.map(h => `<div class="col-chip" onclick="this.classList.toggle('selected')">${esc(h.length>30?h.slice(0,28)+'…':h)}</div>`).join('');
  onRuleScopeChange();
  document.getElementById('rule-modal').classList.add('show');
}
function closeRuleModal() { document.getElementById('rule-modal').classList.remove('show'); }
function onRuleScopeChange() {
  const sc = document.getElementById('rule-scope').value;
  document.getElementById('rule-col-wrap').style.display = sc === 'column' ? '' : 'none';
  document.getElementById('rule-multi-wrap').style.display = sc === 'multi' ? '' : 'none';
}
function saveNewRule() {
  const from = document.getElementById('rule-from').value.trim();
  const to = document.getElementById('rule-to').value.trim();
  const scope = document.getElementById('rule-scope').value;
  const action = document.getElementById('rule-action').value;
  if (!from) { toast('Preencha "De".', 'error'); return; }
  if (action === 'rename' && !to) { toast('Preencha "Para".', 'error'); return; }
  let columnNames = [];
  if (scope === 'column') columnNames = [document.getElementById('rule-col').value];
  else if (scope === 'multi') {
    const chips = [...document.querySelectorAll('#rule-multi-chips .col-chip.selected')];
    columnNames = chips.map(el => {
      const t = el.textContent.replace(/…$/,'').trim();
      return STATE.project.headers.find(h => h.startsWith(t.replace('…','').slice(0,28))) || t;
    });
  }
  const rule = {
    ruleId: 'r_' + Date.now() + '_' + Math.random().toString(36).slice(2,6),
    from, to, fromNormalized: normalize(from),
    scope, columnNames, action,
    createdAt: new Date().toISOString()
  };
  if (scope === 'global') STATE.globalRules.push(rule);
  else STATE.project.permanentRules.push(rule);
  STATE.project.undoStack.push({ type: 'rule', ruleId: rule.ruleId });
  addHistory('rule', 'Regra criada', `"${from}" → "${to}" · ${scope} · ${columnNames.join(', ')}`);
  closeRuleModal();
  renderRulesList();
  markNeedsReprocessing();
  saveToStorage();
  toast('Regra criada. Resultados atualizando automaticamente.', 'success');
}
function renderRulesList() {
  const all = [...(STATE.project?.permanentRules || []), ...STATE.globalRules.map(r => ({ ...r, _global: true }))];
  if (!all.length) { document.getElementById('rules-list').innerHTML = '<div class="text-muted">Nenhuma regra criada ainda.</div>'; return; }
  let html = '<div class="table-container"><table><thead><tr><th>De</th><th>Para</th><th>Escopo</th><th>Coluna</th><th>Ação</th><th>Criada em</th><th></th></tr></thead><tbody>';
  all.forEach(r => {
    html += `<tr>
      <td><span class="tag tag-red">${esc(r.from)}</span></td>
      <td><span class="tag tag-green">${esc(r.to)}</span></td>
      <td>${r.scope}${r._global?' 🌐':''}</td>
      <td style="font-size:11px;">${(r.columnNames||[]).map(esc).join(', ') || '—'}</td>
      <td>${r.action}</td>
      <td class="text-muted" style="font-size:11px">${new Date(r.createdAt).toLocaleString('pt-BR')}</td>
      <td><button class="btn btn-danger btn-xs" onclick="deleteRule('${r.ruleId}')">✕</button></td>
    </tr>`;
  });
  html += '</tbody></table></div>';
  document.getElementById('rules-list').innerHTML = html;
}
function deleteRule(id) {
  STATE.project.permanentRules = STATE.project.permanentRules.filter(r => r.ruleId !== id);
  STATE.globalRules = STATE.globalRules.filter(r => r.ruleId !== id);
  renderRulesList(); markNeedsReprocessing(); saveToStorage();
  toast('Regra removida.', 'success');
}

// ─── AGRUPAMENTO NUMÉRICO ────────────────────────────────
function refreshGroupingPage() {
  const sel = document.getElementById('grp-col');
  if (!sel) return;
  const numCols = (STATE.project.headers || []).filter(h => ['money','age','area','scale','numeric'].includes(STATE.project.columnsMetadata[h]?.type));
  sel.innerHTML = '<option value="">— Selecione —</option>' + numCols.map(h => `<option value="${esc(h)}">${esc(h)} (${STATE.project.columnsMetadata[h].type})</option>`).join('');
  document.getElementById('grp-start').onchange = e => {
    document.getElementById('grp-start-custom-wrap').style.display = e.target.value === 'custom' ? '' : 'none';
  };
  renderGroupingList();
}
function openGroupingForCol(col) {
  if (!STATE.project) return;
  const meta = STATE.project.columnsMetadata[col] || {};
  if (!['money','age','area','scale','numeric'].includes(meta.type)) {
    toast('Agrupamento numérico exige coluna de dinheiro, idade, área, escala ou número. Ajuste o tipo da coluna antes.', 'info');
    return;
  }
  nav('grouping');
  setTimeout(() => {
    const sel = document.getElementById('grp-col');
    if (sel) sel.value = col;
    const unit = document.getElementById('grp-unit');
    if (unit) unit.value = meta.type === 'money' ? 'money' : meta.type === 'age' ? 'age' : meta.type === 'area' ? 'area' : meta.type === 'scale' ? 'score' : 'number';
    document.getElementById('grp-size')?.focus();
  }, 0);
}
function addGroupingSetting() {
  const col = document.getElementById('grp-col').value;
  const size = parseFloat(document.getElementById('grp-size').value);
  const unit = document.getElementById('grp-unit').value;
  const start = document.getElementById('grp-start').value;
  const startValue = parseFloat(document.getElementById('grp-start-value').value) || 0;
  if (!col) { toast('Selecione uma coluna.', 'error'); return; }
  if (!size || size <= 0 || isNaN(size)) { toast('Tamanho inválido. Digite um número positivo.', 'error'); return; }
  STATE.project.groupingSettings[col] = { size, unit, start, startValue };
  addHistory('grouping', 'Agrupamento configurado', `${col} → ${size} ${unit}`);
  renderGroupingList();
  markNeedsReprocessing();
  toast('Configuração salva. Resultados atualizando automaticamente.', 'success');
}
function addGroupingSettingPermanent() {
  addGroupingSetting();
  // já vai para o storage via save
}
function renderGroupingList() {
  const list = STATE.project?.groupingSettings || {};
  const keys = Object.keys(list);
  if (!keys.length) { document.getElementById('grouping-list').innerHTML = '<div class="text-muted">Nenhum agrupamento configurado.</div>'; return; }
  let html = '<div class="table-container"><table><thead><tr><th>Coluna</th><th>Tamanho</th><th>Unidade</th><th>Início</th><th></th></tr></thead><tbody>';
  keys.forEach(k => {
    const c = list[k];
    html += `<tr>
      <td>${esc(k)}</td>
      <td class="font-mono">${c.size}</td>
      <td>${c.unit}</td>
      <td>${c.start}${c.start==='custom'?' ('+c.startValue+')':''}</td>
      <td><button class="btn btn-danger btn-xs" onclick="removeGrouping('${cssEsc(k)}')">✕</button></td>
    </tr>`;
  });
  html += '</tbody></table></div>';
  document.getElementById('grouping-list').innerHTML = html;
}
function removeGrouping(col) {
  delete STATE.project.groupingSettings[col];
  renderGroupingList(); markNeedsReprocessing();
  toast('Agrupamento removido.', 'success');
}

function clearAll() {
  confirmDlg('Limpar TODA a base, regras e histórico?', () => {
    STATE.project = newProject();
    STATE.globalRules = [];
    saveToStorage();
    location.reload();
  });
}

// ════════════════════════════════════════════════════════════════


// ─── REGRAS POR PERGUNTA ────────────────────────────────────────
function openColRules(col) {
  if (!STATE.project) return;
  document.getElementById('rule-from').value = '';
  document.getElementById('rule-to').value = '';
  document.getElementById('rule-scope').value = 'column';
  const sel = document.getElementById('rule-col');
  if (sel) sel.innerHTML = STATE.project.headers.map(h => `<option value="${esc(h)}" ${h===col?'selected':''}>${esc(h)}</option>`).join('');
  openNewRuleModal(true);
}
