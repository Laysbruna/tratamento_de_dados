// ─── FILTROS ─────────────────────────────────────────────
function toggleFilter(id, card) {
  const f = STATE.project.treatmentFilters;
  if (f.has(id)) f.delete(id); else f.add(id);
  card.classList.toggle('selected', f.has(id));
  document.getElementById('cfg-split').style.display = f.has('split') ? '' : 'none';
  document.getElementById('cfg-fuzzy').style.display = f.has('fuzzy') ? '' : 'none';
  document.getElementById('cfg-blanks').style.display = f.has('blanks') ? '' : 'none';
  markNeedsReprocessing();
}

function refreshFilterDropdowns() {
  const p = STATE.project;
  if (!p) return;
  // Restaurar visual dos filtros já selecionados
  ['quantify','split','fuzzy','money','age','blanks'].forEach(id => {
    document.getElementById('fc-' + id)?.classList.toggle('selected', p.treatmentFilters.has(id));
  });
  document.getElementById('cfg-split').style.display = p.treatmentFilters.has('split') ? '' : 'none';
  document.getElementById('cfg-fuzzy').style.display = p.treatmentFilters.has('fuzzy') ? '' : 'none';
  document.getElementById('cfg-blanks').style.display = p.treatmentFilters.has('blanks') ? '' : 'none';

  // Drop down "Uma coluna específica"
  const sel1 = document.getElementById('filter-one-col');
  if (sel1) {
    sel1.innerHTML = '<option value="">— Selecione —</option>';
    p.headers.forEach(h => sel1.appendChild(new Option(h, h)));
  }
  // Multi-chips
  const multi = document.getElementById('filter-multi-chips');
  if (multi) {
    multi.innerHTML = p.headers.map(h => `<div class="col-chip" onclick="this.classList.toggle('selected')">${esc(h.length>30?h.slice(0,28)+'…':h)}</div>`).join('');
  }
  // Listener nos radios de scope
  document.querySelectorAll('input[name="filter-scope"]').forEach(r => {
    r.onchange = () => {
      document.getElementById('filter-col-select').style.display = r.value === 'one' ? 'block' : 'none';
      document.getElementById('filter-multi-select').style.display = r.value === 'multi' ? 'block' : 'none';
    };
  });
}

function processFilters() {
  if (!STATE.project?.normalizedDataset.length) { toast('Importe uma base primeiro.', 'error'); return; }
  if (!STATE.project.treatmentFilters.size) { toast('Selecione pelo menos um filtro.', 'error'); return; }
  // Determinar escopo das colunas a serem processadas
  const scope = document.querySelector('input[name="filter-scope"]:checked')?.value || 'all';
  if (scope === 'one') {
    const c = document.getElementById('filter-one-col').value;
    if (!c) { toast('Selecione uma coluna específica.', 'error'); return; }
    STATE.project.selectedCols = [c];
  } else if (scope === 'multi') {
    const sel = [];
    document.querySelectorAll('#filter-multi-chips .col-chip.selected').forEach(el => {
      const t = el.textContent.replace(/…$/,'').trim();
      const real = STATE.project.headers.find(h => h.startsWith(t.replace('…','').slice(0,28)));
      if (real) sel.push(real);
    });
    if (!sel.length) { toast('Selecione ao menos uma coluna.', 'error'); return; }
    STATE.project.selectedCols = sel;
  }
  reprocessAll();
  nav('results');
}

// ─── RESULTADOS ───────────────────────────────────────────
function renderResults() {
  const p = STATE.project;
  if (!p) return;
  const pc = p.processedColumns;
  if (!Object.keys(pc).length) {
    document.getElementById('results-container').innerHTML = '<div class="alert alert-info">▶ Nenhuma coluna processada. Vá em Filtros e clique em ▶ Processar.</div>';
    return;
  }
  let html = '';
  Object.entries(pc).forEach(([col, data]) => {
    const meta = p.columnsMetadata[col];
    const groups = (data.groups || []).filter(g => !g.ignored);
    const total = groups.reduce((s, g) => s + g.count, 0) || 1;

    html += `<div class="result-section">
      <div class="result-section-header" onclick="this.parentElement.querySelector('.result-section-body').style.display = this.parentElement.querySelector('.result-section-body').style.display === 'none' ? '' : 'none'">
        <div>
          <div class="result-section-title">📊 ${esc(col)}</div>
          <div class="text-muted" style="font-size:11px;">Categoria: ${esc(getColumnTypeLabel(meta?.type))} · origem: ${esc(getColumnTypeOriginLabel(meta?.typeOrigin))} · ${groups.length} grupo(s) · ${data.totalValid || 0} válidas · ${data.ignored?.length || 0} ignoradas</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="tag tag-blue">${groups.length} grupos</span>
          <span class="tag tag-green">${data.totalValid || 0} válidas</span>
          ${data.cfg ? `<span class="tag tag-purple">agrup. ${data.cfg.size}${data.cfg.unit==='money'?' R$':data.cfg.unit==='age'?'a':data.cfg.unit==='area'?'m²':''}</span>` : ''}
          <button class="btn btn-secondary btn-xs" onclick="event.stopPropagation();exportColCSV('${cssEsc(col)}')">CSV</button>
        </div>
      </div>
      <div class="result-section-body">
        <div class="table-container"><table>
          <thead><tr><th>Resposta tratada</th><th>Qtd</th><th>%</th><th>Variantes</th></tr></thead>
          <tbody>`;
    const pctValues = getExactRoundedPercentages(groups, total, g => g.count);
    groups.forEach((g, idx) => {
      const pctValue = pctValues[idx] || 0;
      const pct = fmtPct(pctValue);
      html += `<tr>
        <td><strong>${esc(g.finalLabel || g.label)}</strong>${g.manuallyEdited ? ' <span class="tag tag-purple">manual</span>' : ''}</td>
        <td class="font-mono">${g.count}</td>
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="font-mono">${pct}</span>
            <div style="flex:1;min-width:60px"><div class="pct-bar"><div class="pct-fill" style="width:${pctValue}%"></div></div></div>
          </div>
        </td>
        <td class="text-muted" style="font-size:11px;">${(g.variants || []).slice(0, 3).map(v => esc(v)).join(' · ')}${(g.variants || []).length > 3 ? ` +${g.variants.length - 3}` : ''}</td>
      </tr>`;
    });
    html += `</tbody></table></div>`;
    if (data.ignored?.length) html += `<div class="text-muted mt-2" style="font-size:11px;">Ignoradas: ${data.ignored.filter(v=>v).slice(0, 5).map(v=>'"'+esc(v)+'"').join(', ')}${data.ignored.length>5?` (+${data.ignored.length-5})`:''}</div>`;
    if (data.mean !== undefined) html += `<div class="alert alert-info mt-2">📐 Média: <strong>${fmtDecimal(data.mean, 2)}</strong></div>`;
    if (data.ambiguous?.length) html += `<div class="alert alert-warn mt-2">⚠️ ${data.ambiguous.length} resposta(s) ambígua(s) que cruzam buckets — revisão manual recomendada.</div>`;
    html += `</div></div>`;
  });
  document.getElementById('results-container').innerHTML = html;
}

// ─── REVIEW ───────────────────────────────────────────────
function renderReview() {
  const p = STATE.project;
  if (!p) return;
  const all = (p.fuzzyGroups || []);
  const sugs = all.filter(g => g.status === 'pending');
  const container = document.getElementById('review-container');
  if (!all.length) {
    container.innerHTML = '<div class="alert alert-info">Execute o filtro "Juntar semelhantes" para ver sugestões.</div>';
    renderReviewEditorInline();
    return;
  }
  if (!sugs.length) {
    container.innerHTML = '<div class="alert alert-success">✓ Nenhuma sugestão pendente. Tudo revisado.</div>';
    renderReviewEditorInline();
    return;
  }
  const done = all.length - sugs.length;
  const sorted = [...sugs].sort((x, y) => (y.confidence || 0) - (x.confidence || 0));
  const highN = sugs.filter(s => (s.confidence || 0) >= 90).length;
  const tiers = [
    { key: 'high', label: 'Alta confiança (≥ 90%)',   cls: 'tag-green',  lo: 90, hi: 101 },
    { key: 'med',  label: 'Confiança média (75–89%)', cls: 'tag-orange', lo: 75, hi: 90 },
    { key: 'low',  label: 'Baixa confiança (< 75%)',  cls: 'tag-red',    lo: 0,  hi: 75 }
  ];
  let html = `
    <div class="card mb-3" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
      <div>
        <div style="font-weight:500;">${sugs.length} sugestão(ões) pendente(s)</div>
        <div class="text-muted" style="font-size:11px;">${done} de ${all.length} já revisada(s) · ordenadas por confiança</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <input class="control-input" id="review-filter" oninput="filterReview(this.value)" placeholder="Filtrar por coluna..." style="font-size:12px;padding:6px 10px;max-width:200px;">
        <button class="btn btn-success btn-sm" ${highN ? '' : 'disabled'} onclick="acceptConfidenceTier(90,101)">✓ Aceitar alta confiança (${highN})</button>
      </div>
    </div>`;
  tiers.forEach(t => {
    const items = sorted.filter(s => (s.confidence || 0) >= t.lo && (s.confidence || 0) < t.hi);
    if (!items.length) return;
    html += `<div class="review-tier" data-tier="${t.key}">
      <div class="result-section-header" style="margin:14px 0 8px;">
        <div style="display:flex;align-items:center;gap:8px;"><span class="tag ${t.cls}">${t.label}</span><span class="text-muted" style="font-size:11px;">${items.length} item(ns)</span></div>
        <button class="btn btn-secondary btn-xs" onclick="acceptConfidenceTier(${t.lo},${t.hi})">Aceitar esta faixa</button>
      </div>`;
    items.forEach(s => { html += reviewCardHtml(s); });
    html += `</div>`;
  });
  container.innerHTML = html;
  renderReviewEditorInline();
}

function renderReviewEditorInline() {
  const box = document.getElementById('review-editor-inline');
  if (!box) return;
  const p = STATE.project;
  const cols = Object.keys(p?.processedColumns || {});
  if (!cols.length) { box.innerHTML = ''; return; }
  const current = document.getElementById('review-editor-col-select')?.value || cols[0];
  box.innerHTML = `<div class="card review-editor-panel">
    <div class="card-header">
      <div>
        <div class="card-title">✏️ Editor integrado</div>
        <div class="card-subtitle">Ajuste nomes, mescle, separe ou ignore grupos sem sair da revisão.</div>
      </div>
      <select class="control-select" id="review-editor-col-select" onchange="loadInlineReviewEditor()" style="max-width:340px">${cols.map(c => `<option value="${esc(c)}" ${c===current?'selected':''}>${esc(c)}</option>`).join('')}</select>
    </div>
    <div id="review-editor-body"></div>
  </div>`;
  loadInlineReviewEditor();
}

function loadInlineReviewEditor() {
  const col = document.getElementById('review-editor-col-select')?.value;
  const body = document.getElementById('review-editor-body');
  if (!body || !col) return;
  body.innerHTML = buildEditorHtml(col);
}

function reviewCardHtml(s) {
  const cls = s.confidence >= 90 ? 'conf-high' : s.confidence >= 75 ? 'conf-med' : 'conf-low';
  return `<div class="review-item" id="rv_${s.groupId}" data-col="${esc(String(s.col).toLowerCase())}">
      <div class="review-item-header">
        <div style="font-size:13px;font-weight:600;">Coluna: <span style="color:var(--accent-color)">${esc(s.col)}</span></div>
        <div class="confidence-badge ${cls}">${s.confidence}% confiança</div>
      </div>
      <div style="margin-bottom:10px;">
        <div class="text-muted" style="font-size:11px;margin-bottom:4px;">Respostas que serão agrupadas:</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">${s.members.map(m => `<span class="tag tag-blue">${esc(m.label)} <span style="opacity:.6">(${m.count})</span></span>`).join('')}</div>
      </div>
      <div style="margin-bottom:10px;">
        <div class="text-muted" style="font-size:11px;margin-bottom:4px;">Nome final sugerido:</div>
        <input class="inline-edit" id="rv_name_${s.groupId}" value="${esc(s.finalLabel)}" style="max-width:300px;">
      </div>
      <div class="btn-group">
        <button class="btn btn-success btn-sm" onclick="acceptSuggestion('${s.groupId}')">✓ Aceitar</button>
        <button class="btn btn-danger btn-sm" onclick="rejectSuggestion('${s.groupId}')">✗ Recusar</button>
      </div>
    </div>`;
}

function acceptSuggestion(gid, silent) {
  const p = STATE.project;
  const s = p.fuzzyGroups.find(g => g.groupId === gid);
  if (!s) return;
  const newLabel = document.getElementById('rv_name_' + gid)?.value || s.finalLabel;
  s.status = 'accepted';
  s.finalLabel = newLabel;
  // Salva como grupo manual
  p.manualGroups.push({
    col: s.col,
    targetLabel: newLabel,
    memberLabels: s.members.map(m => m.label),
    origin: 'fuzzy-accepted'
  });
  addHistory('merge', 'Agrupamento aceito', `"${s.members.map(m => m.label).join('" + "')}" → "${newLabel}" em ${s.col}`);
  document.getElementById('rv_' + gid)?.remove();
  markNeedsReprocessing();
  updateReviewBadge();
  if (!silent) toast('Agrupamento aceito. Resultados atualizando automaticamente.', 'success');
}
function rejectSuggestion(gid) {
  const s = STATE.project.fuzzyGroups.find(g => g.groupId === gid);
  if (s) s.status = 'rejected';
  document.getElementById('rv_' + gid)?.remove();
  updateReviewBadge();
}
function acceptAllSuggestions() {
  const pend = STATE.project.fuzzyGroups.filter(g => g.status === 'pending');
  pend.forEach(g => acceptSuggestion(g.groupId, true));
  renderReview(); updateReviewBadge();
  toast(pend.length + ' agrupamento(s) aceito(s). Resultados atualizando automaticamente.', 'success');
}
function acceptConfidenceTier(min, max) {
  const pend = STATE.project.fuzzyGroups.filter(g => g.status === 'pending' && (g.confidence || 0) >= min && (g.confidence || 0) < max);
  if (!pend.length) { toast('Nenhuma sugestão pendente nesta faixa.', 'info'); return; }
  pend.forEach(g => acceptSuggestion(g.groupId, true));
  renderReview(); updateReviewBadge();
  toast(pend.length + ' agrupamento(s) aceito(s). Resultados atualizando automaticamente.', 'success');
}
function filterReview(q) {
  const term = (q || '').toLowerCase().trim();
  document.querySelectorAll('#review-container .review-item').forEach(el => {
    const col = el.getAttribute('data-col') || '';
    el.style.display = (!term || col.indexOf(term) !== -1) ? '' : 'none';
  });
}
function rejectAllSuggestions() { STATE.project.fuzzyGroups.filter(g => g.status === 'pending').forEach(g => { g.status = 'rejected'; }); renderReview(); updateReviewBadge(); }
function updateReviewBadge() {
  const n = (STATE.project.fuzzyGroups || []).filter(g => g.status === 'pending').length;
  const b = document.getElementById('badge-review');
  if (b) { b.style.display = n ? '' : 'none'; b.textContent = n; }
}

// ─── EDITOR ──────────────────────────────────────────────
function refreshEditorSelect() {
  const sel = document.getElementById('editor-col-select');
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = '<option value="">— Selecione a coluna —</option>';
  Object.keys(STATE.project.processedColumns || {}).forEach(c => sel.appendChild(new Option(c, c)));
  sel.value = prev;
}

function loadEditorCol() {
  const col = document.getElementById('editor-col-select').value;
  if (!col) { document.getElementById('editor-container').innerHTML = ''; return; }
  if (!STATE.project.processedColumns[col]) return;
  document.getElementById('editor-container').innerHTML = buildEditorHtml(col);
}
function buildEditorHtml(col) {
  const pc = STATE.project.processedColumns[col];
  if (!pc) return '';
  let html = `<div class="card">
    <div class="card-header">
      <div class="card-title">✏️ Grupos de "${esc(col)}"</div>
      <div class="btn-group">
        <button class="btn btn-secondary btn-sm" onclick="newManualGroup('${cssEsc(col)}')">＋ Novo grupo</button>
        <button class="btn btn-secondary btn-sm" onclick="mergeSelectedGroups('${cssEsc(col)}')">🔗 Mesclar selecionados</button>
        <button class="btn btn-secondary btn-sm" onclick="splitSelectedGroup('${cssEsc(col)}')">✂️ Separar selecionado</button>
      </div>
    </div>
    <div class="table-container"><table>
      <thead><tr><th><input type="checkbox" onchange="document.querySelectorAll('.eg-chk').forEach(c => c.checked = this.checked)"></th><th>Resposta tratada</th><th>Qtd</th><th>%</th><th>Origem</th><th>Ações</th></tr></thead>
      <tbody>`;
  const visibleGroups = pc.groups.filter(g => !g.ignored);
  const total = visibleGroups.reduce((s,g)=>s+g.count,0) || 1;
  const pctValues = getExactRoundedPercentages(visibleGroups, total, g => g.count);
  let pctIdx = 0;
  pc.groups.forEach((g, idx) => {
    if (g.ignored) return;
    const pctValue = pctValues[pctIdx++] || 0;
    const pct = fmtPct(pctValue);
    html += `<tr>
      <td><input type="checkbox" class="eg-chk" data-idx="${idx}" data-label="${esc(g.label)}"></td>
      <td><input class="inline-edit" value="${esc(g.finalLabel || g.label)}" style="width:90%" onblur="renameGroup('${cssEsc(col)}', ${idx}, this.value)"></td>
      <td class="font-mono">${g.count}</td>
      <td class="font-mono">${pct}</td>
      <td><span class="tag tag-gray">${g.manuallyEdited ? 'manual' : (g.bMin !== undefined ? 'numérico' : 'auto')}</span></td>
      <td>
        <div class="btn-group">
          <button class="btn btn-secondary btn-xs" onclick="ignoreGroup('${cssEsc(col)}', ${idx})">Ignorar</button>
          <button class="btn btn-secondary btn-xs" onclick="addRuleFromGroup('${cssEsc(col)}', '${cssEsc(g.label)}')">📜 Regra</button>
        </div>
      </td>
    </tr>`;
  });
  html += `</tbody></table></div></div>`;
  return html;
}

function renameGroup(col, idx, newName) {
  const g = STATE.project.processedColumns[col]?.groups[idx];
  if (!g || g.label === newName) return;
  STATE.project.undoStack.push({ type: 'rename', col, idx, previousLabel: g.label });
  g.finalLabel = newName;
  g.label = newName;
  g.manuallyEdited = true;
  addHistory('rename', 'Renomear', `"${g.label}" em "${col}"`);
  markNeedsReprocessing();
  toast('Renomeado. Resultados atualizando automaticamente.', 'success');
}
function ignoreGroup(col, idx) {
  const g = STATE.project.processedColumns[col]?.groups[idx];
  if (!g) return;
  confirmDlg(`Ignorar a resposta "${g.label}"?`, () => {
    STATE.project.undoStack.push({ type: 'ignore', col, idx });
    g.ignored = true;
    addHistory('ignore', 'Ignorar', `"${g.label}" em "${col}"`);
    refreshEditorViews(); renderResults();
    markNeedsReprocessing();
    toast('Ignorada.', 'success');
  });
}
function addRuleFromGroup(col, fromLabel) {
  document.getElementById('rule-from').value = fromLabel;
  document.getElementById('rule-to').value = fromLabel;
  document.getElementById('rule-scope').value = 'column';
  onRuleScopeChange();
  // setar coluna correspondente
  const sel = document.getElementById('rule-col');
  sel.innerHTML = STATE.project.headers.map(h => `<option value="${esc(h)}" ${h===col?'selected':''}>${esc(h)}</option>`).join('');
  openNewRuleModal(true);
}
function newManualGroup(col) {
  const name = prompt('Nome do novo grupo:');
  if (!name) return;
  const pc = STATE.project.processedColumns[col];
  pc.groups.push({ key: normalize(name), label: name, finalLabel: name, count: 0, respondents: 0, variants: [], originals: [], ignored: false, manuallyEdited: true });
  addHistory('create-group', 'Novo grupo', `"${name}" em ${col}`);
  refreshEditorViews(); renderResults();
  toast('Grupo criado.', 'success');
}
function mergeSelectedGroups(col) {
  const checks = [...document.querySelectorAll('.eg-chk:checked')];
  if (checks.length < 2) { toast('Selecione pelo menos 2 grupos.', 'error'); return; }
  const labels = checks.map(c => c.dataset.label);
  const target = prompt('Nome do grupo final:', labels[0]);
  if (!target) return;
  STATE.project.manualGroups.push({ col, targetLabel: target, memberLabels: labels, origin: 'manual-merge' });
  addHistory('merge', 'Mesclar manual', `${labels.join(' + ')} → "${target}" em ${col}`);
  markNeedsReprocessing();
  toast('Grupos serão mesclados automaticamente.', 'success');
}


let _splitModalState = null;

function splitSelectedGroup(col) {
  const checks = [...document.querySelectorAll('.eg-chk:checked')];
  if (checks.length !== 1) {
    toast('Selecione exatamente 1 resposta para separar.', 'error');
    return;
  }

  const pc = STATE.project.processedColumns[col];
  const idx = Number(checks[0].dataset.idx);
  const group = pc?.groups?.[idx];
  if (!group) {
    toast('Resposta selecionada não encontrada.', 'error');
    return;
  }

  const selectedLabel = group.finalLabel || group.label;
  const sourceLabels = [...new Set([selectedLabel, group.label, group.finalLabel, ...(group.variants || [])].filter(Boolean))];
  openSplitResponseModal({ col, idx, group, selectedLabel, sourceLabels });
}

function openSplitResponseModal(ctx) {
  ensureSplitResponseModal();
  const suggestions = suggestSplitPartsFromGroup(ctx.col, ctx.selectedLabel, ctx.group);
  _splitModalState = {
    ...ctx,
    suggestions,
    count: Number(ctx.group?.count || ctx.group?.respondents || 0)
  };

  const title = document.getElementById('split-modal-title');
  const original = document.getElementById('split-original-label');
  const count = document.getElementById('split-response-count');
  const impact = document.getElementById('split-impact-text');
  if (title) title.textContent = '✂️ Separar resposta';
  if (original) original.textContent = ctx.selectedLabel;
  if (count) count.textContent = String(_splitModalState.count || 0);
  if (impact) {
    const n = _splitModalState.count || 0;
    impact.innerHTML = `Esta resposta tem <strong>${n}</strong> ocorrência(s). Ao separar em itens diferentes, <strong>cada item receberá ${n} ocorrência(s)</strong>, porque são respostas distintas dadas juntas.`;
  }

  resetSplitDelimiterCheckboxes();
  setSplitManualParts(suggestions.length >= 2 ? suggestions : ['', '']);
  updateSplitAutoPreview();
  document.getElementById('split-response-modal')?.classList.add('show');
}

function ensureSplitResponseModal() {
  ensureSplitModalStyles();
  if (document.getElementById('split-response-modal')) return;

  const wrapper = document.createElement('div');
  wrapper.className = 'modal-overlay';
  wrapper.id = 'split-response-modal';
  wrapper.innerHTML = `
    <div class="modal split-response-modal-card" role="dialog" aria-modal="true" aria-labelledby="split-modal-title">
      <div class="split-modal-topline">
        <div>
          <div class="modal-title" id="split-modal-title">✂️ Separar resposta</div>
          <div class="split-modal-subtitle">Transforme uma resposta composta em duas ou mais respostas independentes.</div>
        </div>
        <button class="split-icon-btn" type="button" onclick="closeSplitResponseModal()" title="Fechar">×</button>
      </div>

      <div class="split-original-box">
        <div>
          <div class="split-mini-label">Resposta selecionada</div>
          <div class="split-original-text" id="split-original-label"></div>
        </div>
        <div class="split-count-pill"><span id="split-response-count">0</span> resp.</div>
      </div>

      <div class="split-impact-box" id="split-impact-text"></div>

      <div class="split-section-box">
        <div class="split-section-head">
          <div>
            <div class="split-section-title">Respostas finais</div>
            <div class="split-help-text">Use um campo para cada resposta. Você pode copiar uma parte da resposta original e colar no campo 1, depois outra parte no campo 2, e assim por diante.</div>
          </div>
          <button class="btn btn-secondary btn-sm" type="button" onclick="addSplitPartRow()">＋ Adicionar</button>
        </div>
        <div id="split-parts-list" class="split-parts-list"></div>
        <div class="split-row-actions">
          <button class="btn btn-secondary btn-sm" type="button" onclick="fillSplitPartsFromSuggestion()">✨ Sugerir separação</button>
          <button class="btn btn-secondary btn-sm" type="button" onclick="clearSplitParts()">Limpar campos</button>
        </div>
      </div>

      <details class="split-auto-box">
        <summary>Separação automática por regra</summary>
        <div class="split-help-text mt-2">Use quando o mesmo padrão aparece em várias respostas, como vírgula, “e”, ponto, barra ou quebra de linha.</div>
        <div class="split-delimiter-grid">
          <label><input type="checkbox" class="split-delim" data-key="comma" onchange="updateSplitAutoPreview()"> Vírgula</label>
          <label><input type="checkbox" class="split-delim" data-key="semicolon" onchange="updateSplitAutoPreview()"> Ponto e vírgula</label>
          <label><input type="checkbox" class="split-delim" data-key="slash" onchange="updateSplitAutoPreview()"> Barra /</label>
          <label><input type="checkbox" class="split-delim" data-key="plus" onchange="updateSplitAutoPreview()"> Sinal +</label>
          <label><input type="checkbox" class="split-delim" data-key="e" onchange="updateSplitAutoPreview()"> Palavra “e”</label>
          <label><input type="checkbox" class="split-delim" data-key="dot" onchange="updateSplitAutoPreview()"> Ponto .</label>
          <label><input type="checkbox" class="split-delim" data-key="newline" onchange="updateSplitAutoPreview()"> Quebra de linha</label>
        </div>
        <label class="split-apply-all"><input type="checkbox" id="split-apply-all"> Aplicar esta regra para toda a coluna selecionada</label>
        <div class="split-preview" id="split-auto-preview"></div>
        <div class="split-row-actions">
          <button class="btn btn-secondary btn-sm" type="button" onclick="fillSplitPartsFromAutoPreview()">Usar prévia nos campos</button>
          <button class="btn btn-sm" type="button" onclick="saveAutomaticSplitRule()">Criar regra automática</button>
        </div>
      </details>

      <div class="modal-footer">
        <button class="btn btn-secondary" type="button" onclick="closeSplitResponseModal()">Cancelar</button>
        <button class="btn" type="button" onclick="saveManualSplitRule()">Salvar separação manual</button>
      </div>
    </div>`;
  document.body.appendChild(wrapper);
}

function ensureSplitModalStyles() {
  if (document.getElementById('split-response-modal-style')) return;
  const style = document.createElement('style');
  style.id = 'split-response-modal-style';
  style.textContent = `
    .split-response-modal-card { max-width:780px; max-height:88vh; overflow:auto; padding:20px; }
    .split-modal-topline { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:14px; }
    .split-modal-subtitle { color:var(--text-secondary); font-size:12px; margin-top:4px; }
    .split-icon-btn { border:1px solid var(--border-color); background:var(--surface2); color:var(--text-primary); border-radius:10px; width:34px; height:34px; cursor:pointer; font-size:20px; line-height:1; }
    .split-original-box { display:flex; align-items:center; justify-content:space-between; gap:12px; border:1px solid var(--border-color); background:var(--surface2); border-radius:14px; padding:13px 14px; margin-bottom:10px; }
    .split-mini-label { color:var(--text-secondary); font-size:10px; text-transform:uppercase; letter-spacing:.08em; margin-bottom:4px; }
    .split-original-text { color:var(--text-primary); font-weight:700; word-break:break-word; }
    .split-count-pill { white-space:nowrap; background:color-mix(in srgb, var(--accent-color) 24%, transparent); color:var(--accent-color); border:1px solid color-mix(in srgb, var(--accent-color) 42%, transparent); border-radius:999px; padding:6px 10px; font-size:12px; font-weight:700; }
    .split-impact-box { border-left:4px solid var(--info-color); background:color-mix(in srgb, var(--info-color) 11%, transparent); border-radius:12px; padding:10px 12px; color:var(--text-primary); font-size:13px; margin-bottom:14px; }
    .split-section-box, .split-auto-box { border:1px solid var(--border-color); background:var(--card-bg); border-radius:14px; padding:14px; margin-top:12px; }
    .split-auto-box summary { cursor:pointer; color:var(--text-primary); font-weight:700; }
    .split-section-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin-bottom:12px; }
    .split-section-title { color:var(--text-primary); font-weight:700; margin-bottom:3px; }
    .split-help-text { color:var(--text-secondary); font-size:12px; line-height:1.45; }
    .split-parts-list { display:flex; flex-direction:column; gap:8px; }
    .split-part-row { display:grid; grid-template-columns:36px 1fr 36px; gap:8px; align-items:center; }
    .split-part-index { width:28px; height:28px; display:flex; align-items:center; justify-content:center; border-radius:999px; background:var(--surface2); color:var(--text-secondary); font-size:12px; font-weight:700; }
    .split-remove-btn { width:32px; height:32px; border-radius:10px; border:1px solid var(--border-color); background:var(--surface2); color:var(--text-secondary); cursor:pointer; }
    .split-remove-btn:hover, .split-icon-btn:hover { border-color:var(--accent-color); color:var(--accent-color); }
    .split-row-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
    .split-delimiter-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:8px; margin:12px 0; }
    .split-delimiter-grid label, .split-apply-all { display:flex; align-items:center; gap:8px; color:var(--text-primary); font-size:12px; }
    .split-apply-all { margin:4px 0 10px; }
    .split-preview { background:var(--surface2); border:1px dashed var(--border-color); border-radius:12px; padding:10px; color:var(--text-secondary); font-size:12px; }
    .split-chip { display:inline-flex; align-items:center; margin:4px 4px 0 0; padding:4px 8px; border-radius:999px; background:color-mix(in srgb, var(--accent-color) 18%, transparent); color:var(--text-primary); border:1px solid color-mix(in srgb, var(--accent-color) 30%, transparent); }
    .mt-2 { margin-top:8px; }
  `;
  document.head.appendChild(style);
}

function closeSplitResponseModal() {
  document.getElementById('split-response-modal')?.classList.remove('show');
}

function setSplitManualParts(parts) {
  const list = document.getElementById('split-parts-list');
  if (!list) return;
  const safeParts = (Array.isArray(parts) && parts.length ? parts : ['', '']).slice();
  while (safeParts.length < 2) safeParts.push('');
  list.innerHTML = safeParts.map((part, idx) => splitPartRowHtml(part, idx)).join('');
}

function splitPartRowHtml(value, idx) {
  return `<div class="split-part-row">
    <div class="split-part-index">${idx + 1}</div>
    <input class="control-input split-part-input" style="width:100%" value="${esc(value || '')}" placeholder="Resposta ${idx + 1}">
    <button class="split-remove-btn" type="button" onclick="removeSplitPartRow(${idx})" title="Remover resposta">×</button>
  </div>`;
}

function getSplitPartInputValues(keepEmpty = true) {
  const values = [...document.querySelectorAll('#split-parts-list .split-part-input')].map(i => i.value);
  return keepEmpty ? values : values.map(v => String(v).trim()).filter(Boolean);
}

function addSplitPartRow(value = '') {
  const values = getSplitPartInputValues(true);
  values.push(value || '');
  setSplitManualParts(values);
  const inputs = document.querySelectorAll('#split-parts-list .split-part-input');
  inputs[inputs.length - 1]?.focus();
}

function removeSplitPartRow(idx) {
  const values = getSplitPartInputValues(true);
  if (values.length <= 2) {
    toast('Mantenha pelo menos 2 campos para separar a resposta.', 'info');
    return;
  }
  values.splice(idx, 1);
  setSplitManualParts(values);
}

function clearSplitParts() {
  setSplitManualParts(['', '']);
  document.querySelector('#split-parts-list .split-part-input')?.focus();
}

function fillSplitPartsFromSuggestion() {
  if (!_splitModalState) return;
  const suggestions = _splitModalState.suggestions?.length >= 2
    ? _splitModalState.suggestions
    : suggestSplitPartsFromGroup(_splitModalState.col, _splitModalState.selectedLabel, _splitModalState.group, true);
  if (suggestions.length < 2) {
    toast('Não encontrei uma sugestão segura. Preencha manualmente os campos.', 'info');
    return;
  }
  setSplitManualParts(suggestions);
}

function resetSplitDelimiterCheckboxes() {
  const defaults = { comma:true, semicolon:true, slash:true, plus:true, e:true, dot:true, newline:true };
  document.querySelectorAll('#split-response-modal .split-delim').forEach(chk => {
    chk.checked = !!defaults[chk.dataset.key];
  });
  const applyAll = document.getElementById('split-apply-all');
  if (applyAll) applyAll.checked = false;
}

function getSplitDelimiterConfigFromModal() {
  const cfg = {};
  document.querySelectorAll('#split-response-modal .split-delim').forEach(chk => {
    cfg[chk.dataset.key] = !!chk.checked;
  });
  return cfg;
}

function updateSplitAutoPreview() {
  const box = document.getElementById('split-auto-preview');
  if (!box || !_splitModalState) return;
  const cfg = getSplitDelimiterConfigFromModal();
  const hasAny = Object.values(cfg).some(Boolean);
  if (!hasAny) {
    box.innerHTML = 'Selecione pelo menos um separador para visualizar a prévia.';
    return;
  }
  const parts = splitByCustomDelimiters(_splitModalState.selectedLabel, cfg).map(p => String(p).trim()).filter(Boolean);
  if (parts.length < 2) {
    box.innerHTML = 'Prévia: nenhum corte detectado nesta resposta. Para este caso, use os campos manuais acima.';
    return;
  }
  box.innerHTML = `Prévia da separação:<br>${parts.map(p => `<span class="split-chip">${esc(p)}</span>`).join('')}`;
}

function fillSplitPartsFromAutoPreview() {
  if (!_splitModalState) return;
  const parts = splitByCustomDelimiters(_splitModalState.selectedLabel, getSplitDelimiterConfigFromModal()).map(p => String(p).trim()).filter(Boolean);
  if (parts.length < 2) {
    toast('A regra selecionada não separou essa resposta. Use os campos manuais.', 'info');
    return;
  }
  setSplitManualParts(uniqueSplitParts(parts));
}

function saveManualSplitRule() {
  if (!_splitModalState) return;
  const parts = uniqueSplitParts(getSplitPartInputValues(false));
  if (parts.length < 2) {
    toast('Informe pelo menos 2 respostas finais.', 'error');
    return;
  }

  STATE.project.splitRules = STATE.project.splitRules || [];
  const rule = {
    ruleId: 'split_' + Date.now() + '_' + Math.random().toString(36).slice(2,5),
    col: _splitModalState.col,
    mode: 'manual',
    sourceLabels: _splitModalState.sourceLabels,
    parts,
    createdAt: new Date().toISOString()
  };
  STATE.project.splitRules.push(rule);
  addHistory('split', 'Separar manualmente', `"${_splitModalState.selectedLabel}" → ${parts.join(' + ')} em ${_splitModalState.col}`);
  markNeedsReprocessing();
  closeSplitResponseModal();
  toast('Separação criada. Resultados atualizando automaticamente.', 'success');
}

function saveAutomaticSplitRule() {
  if (!_splitModalState) return;
  const delimiters = getSplitDelimiterConfigFromModal();
  if (!Object.values(delimiters).some(Boolean)) {
    toast('Selecione pelo menos um separador.', 'error');
    return;
  }

  STATE.project.splitRules = STATE.project.splitRules || [];
  const applyAllColumn = !!document.getElementById('split-apply-all')?.checked;
  const rule = {
    ruleId: 'split_' + Date.now() + '_' + Math.random().toString(36).slice(2,5),
    col: _splitModalState.col,
    mode: 'delimiters',
    delimiters,
    sourceLabels: applyAllColumn ? [] : _splitModalState.sourceLabels,
    createdAt: new Date().toISOString()
  };
  STATE.project.splitRules.push(rule);
  addHistory('split', 'Separar por regra', `${applyAllColumn ? 'Toda a coluna' : 'Resposta "' + _splitModalState.selectedLabel + '"'} em ${_splitModalState.col}`);
  markNeedsReprocessing();
  closeSplitResponseModal();
  toast('Regra de separação criada. Resultados atualizando automaticamente.', 'success');
}

function uniqueSplitParts(parts) {
  const seen = new Set();
  const out = [];
  (parts || []).forEach(part => {
    const clean = String(part || '').trim();
    if (!clean) return;
    const key = normalize(clean);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  });
  return out;
}

function suggestSplitPartsFromGroup(col, selectedLabel, group, allowTokenFallback = false) {
  const value = String(selectedLabel || '').trim();
  if (!value) return [];

  const autoParts = splitByCustomDelimiters(value, { comma:true, semicolon:true, slash:true, plus:true, e:true, dot:true, newline:true });
  if (autoParts.length >= 2) return uniqueSplitParts(autoParts);

  const pc = STATE.project.processedColumns[col];
  const selectedNorm = normalize(value);
  const selectedPadded = ` ${selectedNorm} `;
  const candidates = [];
  (pc?.groups || []).forEach(g => {
    if (!g || g === group || g.ignored) return;
    const label = String(g.finalLabel || g.label || '').trim();
    const key = normalize(label);
    if (!key || key === selectedNorm || key.length < 3) return;
    if (selectedPadded.includes(` ${key} `)) {
      candidates.push({ label, pos: selectedPadded.indexOf(` ${key} `), len: key.length });
    }
  });

  const ordered = candidates
    .sort((a, b) => a.pos - b.pos || b.len - a.len)
    .map(c => c.label);
  const uniqueCandidates = uniqueSplitParts(ordered);
  if (uniqueCandidates.length >= 2) return uniqueCandidates;

  if (allowTokenFallback) {
    const stop = new Set(['de','da','do','das','dos','e','com','para','por','em','no','na','nos','nas']);
    const tokens = value.split(/\s+/).map(t => t.trim()).filter(t => {
      const n = normalize(t);
      return n.length >= 3 && !stop.has(n);
    });
    if (tokens.length >= 2 && tokens.length <= 4) return uniqueSplitParts(tokens.map(titleCaseSplitPart));
  }

  return [];
}

function titleCaseSplitPart(value) {
  const s = String(value || '').trim().toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function parseManualSplitParts(input) {
  const raw = String(input || '').trim();
  if (!raw) return [];
  let parts = raw.split(/\r?\n|;/).map(p => p.trim()).filter(Boolean);
  if (parts.length < 2 && raw.includes(',')) parts = raw.split(',').map(p => p.trim()).filter(Boolean);
  if (parts.length < 2 && raw.includes('/')) parts = raw.split('/').map(p => p.trim()).filter(Boolean);
  if (parts.length < 2 && raw.includes('|')) parts = raw.split('|').map(p => p.trim()).filter(Boolean);
  return uniqueSplitParts(parts);
}

function parseSplitDelimiterInput(input) {
  const raw = String(input || '').toLowerCase();
  const withoutSemicolonName = raw.replace(/ponto\s+e\s+v[íi]rgula/g, '');
  const cfg = {
    comma: raw.includes('virg') || raw.includes(','),
    semicolon: raw.includes(';') || raw.includes('ponto e vírgula') || raw.includes('ponto e virgula'),
    slash: raw.includes('/') || raw.includes('barra'),
    plus: raw.includes('+') || raw.includes('mais'),
    dot: raw.includes('.') || /(^|[\s;,])ponto([\s;,]|$)/i.test(withoutSemicolonName),
    e: /(^|[\s;,.])e([\s;,.]|$)/i.test(withoutSemicolonName) || raw.includes('"e"') || raw.includes("'e'"),
    newline: raw.includes('quebra') || raw.includes('linha') || raw.includes('enter')
  };
  if (!Object.values(cfg).some(Boolean)) {
    cfg.comma = cfg.semicolon = cfg.slash = cfg.plus = cfg.dot = cfg.e = cfg.newline = true;
  }
  return cfg;
}


// ─── EDITOR POR PERGUNTA (modal) ────────────────────────────────
let _colEditorCol = null;
function refreshEditorViews() {
  if (document.getElementById('editor-col-select')) loadEditorCol();
  const m = document.getElementById('col-editor-modal');
  if (m && m.classList.contains('show') && _colEditorCol) {
    document.getElementById('col-editor-modal-body').innerHTML = buildEditorHtml(_colEditorCol);
  }
}
function ensureColEditorModal() {
  if (document.getElementById('col-editor-modal')) return;
  const w = document.createElement('div');
  w.className = 'modal-overlay';
  w.id = 'col-editor-modal';
  w.innerHTML = `<div class="modal" role="dialog" aria-modal="true" style="max-width:780px;width:92%;max-height:85vh;overflow:auto;">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:12px;">
      <div class="modal-title" id="col-editor-modal-title">✏️ Editar grupos</div>
      <button class="btn btn-secondary btn-sm" onclick="closeColEditor()">× Fechar</button>
    </div>
    <div id="col-editor-modal-body"></div>
  </div>`;
  document.body.appendChild(w);
}
function openColEditor(col) {
  if (!STATE.project?.processedColumns?.[col]) { toast('Processe os resultados primeiro.', 'error'); return; }
  ensureColEditorModal();
  _colEditorCol = col;
  const ec = document.getElementById('editor-container'); if (ec) ec.innerHTML = '';
  document.getElementById('col-editor-modal-title').innerHTML = '✏️ Editar grupos · ' + esc(col);
  document.getElementById('col-editor-modal-body').innerHTML = buildEditorHtml(col);
  document.getElementById('col-editor-modal').classList.add('show');
}
function closeColEditor() {
  document.getElementById('col-editor-modal')?.classList.remove('show');
  _colEditorCol = null;
}
