// UI — REFRESH, RENDER, RESULTADOS, REVIEW, EDITOR
// ════════════════════════════════════════════════════════════════

function refreshUI() {
  const p = STATE.project;
  if (!p || !p.normalizedDataset?.length) return;
  const totalCells = p.normalizedDataset.length * p.headers.length;
  let invalidCount = 0;
  p.normalizedDataset.forEach(r => p.headers.forEach(h => { if (r.cells[h]?.isBlank) invalidCount++; }));
  const validCount = totalCells - invalidCount;
  const quality = totalCells ? Math.round((validCount / totalCells) * 100) : 0;

  document.getElementById('topbar-project').textContent =
    `Base: ${p.normalizedDataset.length} linhas · ${p.headers.length} colunas · ${p.encoding} · produto: ${p.productType}`;

  // Stats da tela preview
  const stats = document.getElementById('import-stats');
  if (stats) {
    stats.innerHTML = `
      <div class="stat-card accent"><div class="stat-label">Linhas</div><div class="stat-value">${p.normalizedDataset.length}</div></div>
      <div class="stat-card"><div class="stat-label">Colunas</div><div class="stat-value">${p.headers.length}</div></div>
      <div class="stat-card success"><div class="stat-label">Válidas</div><div class="stat-value">${validCount}</div></div>
      <div class="stat-card warn"><div class="stat-label">Em branco</div><div class="stat-value">${invalidCount}</div></div>
      <div class="stat-card"><div class="stat-label">Qualidade</div><div class="stat-value">${quality}%</div></div>
      <div class="stat-card"><div class="stat-label">Múltiplas detectadas</div><div class="stat-value">${p.multipleGroups.length}</div></div>
      <div class="stat-card"><div class="stat-label">Blocos teste preço</div><div class="stat-value">${p.priceTestBlocks.length}</div></div>
    `;
  }
  const bc = document.getElementById('badge-cols');
  if (bc) { bc.style.display = ''; bc.textContent = p.selectedCols.length; }
}

function renderPreviewTable() {
  const p = STATE.project;
  if (!p || !p.normalizedDataset.length) return;
  const previewRows = p.normalizedDataset.slice(0, 10);
  let html = '<thead><tr>';
  p.headers.forEach(h => {
    const meta = p.columnsMetadata[h];
    html += `<th title="${esc(h)}">${esc(h.length > 38 ? h.slice(0, 36) + '…' : h)}<br><span class="tag tag-blue" style="font-size:9px">${meta?.type || '?'}</span></th>`;
  });
  html += '</tr></thead><tbody>';
  previewRows.forEach(r => {
    html += '<tr>';
    p.headers.forEach(h => {
      const cell = r.cells[h];
      const v = cell?.original || '';
      const inv = cell?.isBlank;
      html += `<td style="${inv ? 'color:var(--text-muted);font-style:italic' : ''}">${esc(v.length > 60 ? v.slice(0,58)+'…' : v) || '—'}</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody>';
  document.getElementById('preview-table').innerHTML = html;
  document.getElementById('preview-hint').textContent = `Exibindo ${Math.min(10, p.normalizedDataset.length)} de ${p.normalizedDataset.length} linhas.`;

  // Alertas
  let alerts = '';
  if (p.multipleGroups.length) alerts += `<div class="alert alert-info">💡 ${p.multipleGroups.length} grupo(s) de múltipla escolha detectados (cabeçalhos repetidos / sufixo _M).</div>`;
  if (p.priceTestBlocks.length) alerts += `<div class="alert alert-info">💲 ${p.priceTestBlocks.length} bloco(s) de teste de preço detectados.</div>`;
  p.headers.forEach(h => {
    const empty = p.normalizedDataset.filter(r => r.cells[h]?.isBlank).length;
    const pct = p.normalizedDataset.length ? Math.round(empty / p.normalizedDataset.length * 100) : 0;
    if (pct > 40) alerts += `<div class="alert alert-warn">⚠️ "${esc(h)}" tem ${pct}% de respostas em branco.</div>`;
  });
  document.getElementById('import-alerts').innerHTML = alerts;
}

// ─── COLUNAS ─────────────────────────────────────────────
function refreshColChips() {
  const p = STATE.project;
  if (!p) return;
  let html = '';
  p.headers.forEach(h => {
    const sel = p.selectedCols.includes(h);
    const meta = p.columnsMetadata[h];
    html += `<div class="col-chip ${sel ? 'selected' : ''}" onclick="toggleCol('${cssEsc(h)}')" title="${esc(h)} · ${meta?.type || '?'}">
      <span class="check">${sel ? '✓' : ''}</span>
      ${esc(h.length > 30 ? h.slice(0, 28) + '…' : h)}
      <span class="tag tag-gray" style="font-size:9px">${meta?.type || '?'}</span>
    </div>`;
  });
  document.getElementById('col-chips').innerHTML = html || '<span class="text-muted">Nenhuma coluna disponível.</span>';
  renderColInfo();
}
function cssEsc(s) { return String(s).replace(/[\\'"]/g, '\\$&'); }
function toggleCol(h) {
  const sc = STATE.project.selectedCols;
  const i = sc.indexOf(h);
  if (i >= 0) sc.splice(i, 1); else sc.push(h);
  refreshColChips();
  markNeedsReprocessing();
}
function selectAllCols(all) { STATE.project.selectedCols = all ? [...STATE.project.headers] : []; refreshColChips(); markNeedsReprocessing(); }

function renderColInfo() {
  const p = STATE.project;
  if (!p.selectedCols.length) { document.getElementById('col-info-card').style.display = 'none'; return; }
  document.getElementById('col-info-card').style.display = '';
  let html = '';
  p.selectedCols.forEach(h => {
    const meta = p.columnsMetadata[h];
    const vals = p.normalizedDataset.map(r => r.cells[h]?.original).filter(v => v && !isBlankOrInvalidResponse(v));
    const unique = new Set(vals.map(v => normalize(v))).size;
    html += `<div class="column-treatment-row">
      <div style="font-weight:600;min-width:220px;font-size:13px;">${esc(h.length>50?h.slice(0,48)+'…':h)}</div>
      <select class="control-select" style="font-size:11px;padding:3px 8px;" onchange="changeColType('${cssEsc(h)}', this.value)">
        ${(()=>{const opts=['unknown','categorical','open','binary','money','age','scale','numeric'];const extra=opts.includes(meta.type)?'':`<option value="${meta.type}" selected>${getColumnTypeLabel(meta.type)}</option>`;return extra+opts.map(t => `<option value="${t}" ${meta.type===t?'selected':''}>${getColumnTypeLabel(t)}</option>`).join('');})()}
      </select>
      <span class="tag tag-blue">${vals.length} válidas</span>
      <span class="tag tag-gray">${unique} únicas</span>
      ${unique > 50 ? '<span class="tag tag-red">Alta variação</span>' : ''}
      ${unique < 6 ? '<span class="tag tag-green">Baixa variação</span>' : ''}
      <div class="inline-column-actions">
        <button class="btn btn-secondary btn-xs" onclick="event.stopPropagation();openColRules('${cssEsc(h)}')">Regra</button>
        <button class="btn btn-secondary btn-xs" onclick="event.stopPropagation();openGroupingForCol('${cssEsc(h)}')">Agrupar</button>
        <button class="btn btn-secondary btn-xs" onclick="event.stopPropagation();openColEditor('${cssEsc(h)}')">Editar</button>
      </div>
    </div>`;
  });
  document.getElementById('col-info-list').innerHTML = html;
}
function changeColType(col, newType) {
  STATE.project.columnsMetadata[col].type = newType;
  STATE.project.columnsMetadata[col].typeOrigin = 'manual';
  markNeedsReprocessing();
  toast(`Tipo da coluna "${col.length>30?col.slice(0,28)+'…':col}" alterado para ${newType}`, 'success');
}


// ─── BARRA DE PROGRESSO + HUB DE RESULTADOS (PPT) ───────────────
function renderProgress() {
  const el = document.getElementById('flow-progress'); if (!el) return;
  const p = STATE.project;
  const imported = !!(p && p.normalizedDataset && p.normalizedDataset.length);
  const treated = !!(p && p.processedColumns && Object.keys(p.processedColumns).length);
  const pendingFuzzy = p ? (p.fuzzyGroups || []).filter(g => g.status === 'pending').length : 0;
  const reviewed = treated && pendingFuzzy === 0;
  const stepOfPage = { import:1, preview:1, columns:1, quality:1, filters:2, rules:2, grouping:2, review:3, editor:3, results:4, pivot:4, charts:4, pricetest:4, reading:4, score:4, suggestions:4 };
  const current = stepOfPage[STATE.currentPage] || 1;
  const steps = [
    { n:1, label:'Importar', done:imported },
    { n:2, label:'Tratar', done:treated },
    { n:3, label:'Revisar', done:reviewed },
    { n:4, label:'Resultados', done:treated }
  ];
  el.innerHTML = steps.map(s => {
    const state = s.n === current ? 'atual' : (s.done ? 'feito' : 'pendente');
    const mark = (s.done && s.n !== current) ? '✓' : s.n;
    return `<div class="flow-step ${state}"><span class="flow-step-num">${mark}</span><span class="flow-step-label">${s.label}</span></div>`;
  }).join('<span class="flow-arrow">›</span>');
}
function renderHubTabs() {
  const el = document.getElementById('hub-tabs'); if (!el) return;
  const page = STATE.currentPage;
  const groups = {
    import: {
      pages: ['import','preview','quality'],
      tabs: [['import','📥 Importar'],['preview','📋 Preview'],['quality','✅ Qualidade']]
    },
    treat: {
      pages: ['columns','filters','rules','grouping'],
      tabs: [['columns','🗂️ Colunas'],['filters','⚙️ Tratamentos'],['rules','📜 Regras'],['grouping','🔢 Agrupamento']]
    },
    review: {
      pages: ['review','editor'],
      tabs: [['review','🔍 Revisar e editar'],['editor','✏️ Editor ampliado']]
    },
    results: {
      pages: ['results','pivot','charts','pricetest','reading','score','suggestions'],
      tabs: [['results','📊 Tabela'],['pivot','↔️ Dinâmica'],['charts','📈 Gráficos'],['pricetest','💲 Teste preço'],['reading','🧠 Leitura'],['score','🎯 Score'],['suggestions','💡 Sugestões']]
    }
  };
  const currentGroup = Object.values(groups).find(g => g.pages.includes(page));
  if (!currentGroup) { el.style.display = 'none'; el.innerHTML = ''; return; }
  const imported = !!(STATE.project?.normalizedDataset?.length);
  const treated = !!(STATE.project && Object.keys(STATE.project.processedColumns || {}).length);
  const disabledPages = new Set();
  if (!imported) ['preview','quality','columns','filters','rules','grouping','review','editor','results','pivot','charts','pricetest','reading','score','suggestions'].forEach(p => disabledPages.add(p));
  if (imported && !treated) ['review','editor','results','pivot','charts','pricetest','reading','score','suggestions'].forEach(p => disabledPages.add(p));
  el.style.display = '';
  el.innerHTML = currentGroup.tabs.map(([pg,lab]) => {
    const disabled = disabledPages.has(pg);
    return `<button class="hub-tab ${page===pg?'active':''}" ${disabled ? 'disabled' : ''} onclick="nav('${pg}')">${lab}</button>`;
  }).join('');
}
