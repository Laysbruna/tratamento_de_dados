// ─── QUALIDADE DA BASE ──────────────────────────────────
function analyzeQuality() {
  const p = STATE.project;
  if (!p?.normalizedDataset.length) {
    document.getElementById('quality-container').innerHTML = '<div class="alert alert-info">Importe uma base primeiro.</div>'; return;
  }
  const totalRows = p.normalizedDataset.length;
  const totalCells = totalRows * p.headers.length;
  let invalidCells = 0, incompleteRows = 0, totalDuplicateRows = 0;

  const seenRows = new Set();
  p.normalizedDataset.forEach(r => {
    let empties = 0;
    p.headers.forEach(h => { if (r.cells[h]?.isBlank) { invalidCells++; empties++; } });
    if (empties > p.headers.length / 2) incompleteRows++;
    const sig = p.headers.map(h => r.cells[h]?.original || '').join('|');
    if (seenRows.has(sig)) totalDuplicateRows++;
    seenRows.add(sig);
  });

  let perColHtml = '<table><thead><tr><th>Coluna</th><th>Tipo</th><th>Preenchidas</th><th>Vazias %</th><th>Únicas</th><th>Status</th></tr></thead><tbody>';
  p.headers.forEach(h => {
    const meta = p.columnsMetadata[h];
    const filled = p.normalizedDataset.filter(r => !r.cells[h]?.isBlank).length;
    const empty = totalRows - filled;
    const pct = totalRows ? (empty/totalRows*100) : 0;
    const unique = new Set(p.normalizedDataset.map(r => normalize(r.cells[h]?.original || ''))).size;
    let status = '<span class="tag tag-green">OK</span>';
    if (pct > 50) status = '<span class="tag tag-red">crítica</span>';
    else if (pct > 20) status = '<span class="tag tag-orange">atenção</span>';
    perColHtml += `<tr><td>${esc(h.length>50?h.slice(0,48)+'…':h)}</td><td>${esc(getColumnTypeLabel(meta?.type))}</td><td class="font-mono">${filled}</td><td class="font-mono">${fmtPct(pct)}</td><td class="font-mono">${unique}</td><td>${status}</td></tr>`;
  });
  perColHtml += '</tbody></table>';

  const html = `
    <div class="stats-grid">
      <div class="stat-card accent"><div class="stat-label">Linhas</div><div class="stat-value">${totalRows}</div></div>
      <div class="stat-card"><div class="stat-label">Colunas</div><div class="stat-value">${p.headers.length}</div></div>
      <div class="stat-card success"><div class="stat-label">Preenchimento</div><div class="stat-value">${fmtPct(totalCells?(((totalCells-invalidCells)/totalCells)*100):0)}</div></div>
      <div class="stat-card warn"><div class="stat-label">Linhas incompletas</div><div class="stat-value">${incompleteRows}</div></div>
      <div class="stat-card danger"><div class="stat-label">Linhas duplicadas</div><div class="stat-value">${totalDuplicateRows}</div></div>
    </div>
    <div class="card mt-3"><div class="card-title mb-2">📊 Análise por coluna</div><div class="table-container">${perColHtml}</div></div>
  `;
  document.getElementById('quality-container').innerHTML = html;
}

// ─── EXPORTAÇÕES ─────────────────────────────────────────
function getColumnResultContext(col) {
  const p = STATE.project;
  const pc = p?.processedColumns?.[col];
  if (!pc) return null;
  const meta = p.columnsMetadata?.[col] || {};
  let groups = (pc.groups || []).filter(g => !g.ignored);
  groups.forEach((g, i) => { if (g._origIdx === undefined) g._origIdx = i; });
  const isNumeric = ['money','age','area','scale','numeric'].includes(meta?.type);
  const defaultSort = isNumeric ? 'num_asc' : 'count_desc';
  const sortMode = _columnSortPref[col] || defaultSort;
  const sortFn = SORT_MODES[sortMode]?.fn || SORT_MODES.count_desc.fn;
  groups = [...groups].sort(sortFn);
  const total = groups.reduce((s,g)=>s+g.count,0) || 1;
  return { p, pc, meta, groups, total, sortMode };
}
function getGroupOriginLabel(g) {
  return g.manuallyEdited ? 'manual' : (g.bMin !== undefined ? 'numérico' : 'auto');
}
function buildColumnResultCopy(col, fmt = 'table') {
  const ctx = getColumnResultContext(col);
  if (!ctx) return '';
  const { pc, meta, groups, total, sortMode } = ctx;
  const groupingInfo = pc.cfg ? `${pc.cfg.size}${pc.cfg.unit==='money'?' R$':pc.cfg.unit==='age'?'a':pc.cfg.unit==='area'?'m²':''}` : '—';

  if (fmt === 'csv') {
    const lines = [
      ['Pergunta', col].join(';'),
      ['Categoria', getColumnTypeLabel(meta?.type)].join(';'),
      ['Classificação', SORT_MODES[sortMode]?.label || sortMode].join(';'),
      ['Válidas', pc.totalValid || 0].join(';'),
      ['Ignoradas', pc.ignored?.length || 0].join(';'),
      ['Agrupamento', groupingInfo].join(';'),
      ''
    ];
    lines.push(['Resposta tratada','Quantidade','Percentual','Variantes','Origem'].join(';'));
    const pctValues = getExactRoundedPercentages(groups, total, g => g.count);
    groups.forEach((g, idx) => {
      lines.push([
        `"${String(g.finalLabel||g.label).replace(/"/g,'""')}"`,
        g.count,
        fmtPct(pctValues[idx] || 0),
        `"${String((g.variants||[]).join(' · ')).replace(/"/g,'""')}"`,
        getGroupOriginLabel(g)
      ].join(';'));
    });
    return lines.join('\n');
  }

  const metaLines = [
    ['Pergunta', col],
    ['Categoria', getColumnTypeLabel(meta?.type)],
    ['Classificação', SORT_MODES[sortMode]?.label || sortMode],
    ['Válidas', pc.totalValid || 0],
    ['Ignoradas', pc.ignored?.length || 0],
    ['Agrupamento', groupingInfo]
  ].map(row => row.join('\t'));

  const tableLines = [['Resposta tratada','QTD','%','VARIANTES','ORIGEM'].join('\t')];
  const pctValues = getExactRoundedPercentages(groups, total, g => g.count);
  groups.forEach((g, idx) => {
    tableLines.push([
      g.finalLabel || g.label,
      g.count,
      fmtPct(pctValues[idx] || 0),
      (g.variants||[]).join(' · '),
      getGroupOriginLabel(g)
    ].join('\t'));
  });

  return [...metaLines, '', ...tableLines].join('\n');
}
function exportColCSV(col) {
  const content = buildColumnResultCopy(col, 'csv');
  if (!content) return;
  downloadText(content, `resultado-${col.slice(0,30).replace(/[^\w]/g,'_')}.csv`, 'text/csv;charset=utf-8');
}
function exportResults(fmt) {
  const p = STATE.project;
  if (!p) return;
  if (fmt === 'csv') {
    const lines = [['Coluna','Resposta tratada','Quantidade','% Total'].join(';')];
    Object.entries(p.processedColumns).forEach(([col, pc]) => {
      const groups = pc.groups.filter(g => !g.ignored);
      const total = groups.reduce((s,g)=>s+g.count,0) || 1;
      const pctValues = getExactRoundedPercentages(groups, total, g => g.count);
      groups.forEach((g, idx) => lines.push([
        `"${col.replace(/"/g,'""')}"`,
        `"${(g.finalLabel||g.label).replace(/"/g,'""')}"`,
        g.count,
        fmtPct(pctValues[idx] || 0)
      ].join(';')));
    });
    downloadText(lines.join('\n'), 'resultados-consolidados.csv', 'text/csv;charset=utf-8');
  } else if (fmt === 'xlsx') {
    const wb = XLSX.utils.book_new();
    Object.entries(p.processedColumns).forEach(([col, pc]) => {
      const groups = pc.groups.filter(g => !g.ignored);
      const total = groups.reduce((s,g)=>s+g.count,0) || 1;
      const data = [['Resposta tratada','Quantidade','% Total','Variantes']];
      const pctValues = getExactRoundedPercentages(groups, total, g => g.count);
      groups.forEach((g, idx) => data.push([(g.finalLabel||g.label), g.count, fmtPct(pctValues[idx] || 0), (g.variants||[]).join(' · ')]));
      const ws = XLSX.utils.aoa_to_sheet(data);
      const sheetName = col.slice(0,28).replace(/[^\w\s]/g,'_') || 'Col';
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
    });
    XLSX.writeFile(wb, 'resultados-completos.xlsx');
  }
}
function exportBackup() {
  if (!STATE.project) { toast('Nenhum projeto.', 'error'); return; }
  const snap = { ...STATE.project, treatmentFilters: [...STATE.project.treatmentFilters], _exportedAt: new Date().toISOString(), _version: 'v4.0' };
  downloadText(JSON.stringify(snap, null, 2), `oplabs-backup-${Date.now()}.json`, 'application/json');
  toast('Backup gerado.', 'success');
}
function importBackup() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
  inp.onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        STATE.project = data;
        STATE.project.treatmentFilters = new Set(data.treatmentFilters || []);
        refreshUI();
        toast('Backup restaurado.', 'success');
      } catch (e) { toast('Arquivo inválido.', 'error'); }
    };
    reader.readAsText(f);
  };
  inp.click();
}



// ════════════════════════════════════════════════════════════════
