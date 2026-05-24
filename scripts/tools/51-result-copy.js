// ─── CLASSIFICAÇÃO DE RESULTADOS ────────────────────────────────
const SORT_MODES = {
  'count_desc': { label: 'Maior quantidade', fn: (a,b) => b.count - a.count },
  'count_asc':  { label: 'Menor quantidade', fn: (a,b) => a.count - b.count },
  'pct_desc':   { label: 'Maior percentual', fn: (a,b) => b.count - a.count },
  'pct_asc':    { label: 'Menor percentual', fn: (a,b) => a.count - b.count },
  'alpha_asc':  { label: 'Alfabética A-Z', fn: (a,b) => (a.finalLabel||a.label).localeCompare(b.finalLabel||b.label, 'pt-BR') },
  'alpha_desc': { label: 'Alfabética Z-A', fn: (a,b) => (b.finalLabel||b.label).localeCompare(a.finalLabel||a.label, 'pt-BR') },
  'num_asc':    { label: 'Numérico ↑', fn: (a,b) => sortNumKey(a) - sortNumKey(b) },
  'num_desc':   { label: 'Numérico ↓', fn: (a,b) => sortNumKey(b) - sortNumKey(a) },
  'orig':       { label: 'Ordem original', fn: (a,b) => (a._origIdx ?? 0) - (b._origIdx ?? 0) }
};
function sortNumKey(g) {
  if (g.bMin !== undefined) return g.bMin;
  const m = String(g.finalLabel || g.label || '').match(/-?\d+([.,]\d+)?/);
  return m ? parseFloat(m[0].replace(',', '.')) : 0;
}
const _columnSortPref = {};   // col -> mode

// Sobrescreve renderResults para manter toda a tela de resultados em formato tabular
const _origRenderResults = window.renderResults;
window.renderResults = function() {
  const p = STATE.project;
  if (!p) return;
  const pc = p.processedColumns || {};
  if (!Object.keys(pc).length) {
    document.getElementById('results-container').innerHTML = '<div class="alert alert-info">▶ Nenhuma coluna processada. Vá em Filtros e clique em ▶ Processar.</div>';
    return;
  }
  let html = '';
  Object.entries(pc).forEach(([col, data]) => {
    const ctx = getColumnResultContext(col);
    if (!ctx) return;
    const { meta, groups, total, sortMode } = ctx;
    const safeId = 'col_' + Math.abs(hashStr(col));
    const sortOptions = Object.entries(SORT_MODES).map(([k, v]) =>
      `<option value="${k}" ${sortMode===k?'selected':''}>${v.label}</option>`).join('');

    html += `<div class="result-section" id="result-${safeId}">
      <div class="result-section-header">
        <div>
          <div class="result-section-title">📊 ${esc(col)}</div>
          <div class="text-muted" style="font-size:11px;">Categoria: ${esc(getColumnTypeLabel(meta?.type))} · origem: ${esc(getColumnTypeOriginLabel(meta?.typeOrigin))} · ${groups.length} grupo(s) · ${data.totalValid || 0} válidas · ${data.ignored?.length || 0} ignoradas</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="text-muted" style="font-size:10px">Classificar por:</span>
          <select class="sort-select" onchange="changeColumnSort('${cssEsc(col)}', this.value)">${sortOptions}</select>
          ${data.cfg ? `<span class="tag tag-purple">agrup. ${data.cfg.size}${data.cfg.unit==='money'?' R$':data.cfg.unit==='age'?'a':data.cfg.unit==='area'?'m²':''}</span>` : ''}
          <div class="copy-menu" id="cm_${safeId}">
            <button class="copy-menu-btn" onclick="event.stopPropagation();toggleCopyMenu('${safeId}')">📋 Copiar esta coluna ▾</button>
            <div class="copy-menu-list">
              <button class="copy-menu-item" onclick="copyColumnResult('${cssEsc(col)}','table')">📋 Copiar esta tabela</button>
              <button class="copy-menu-item" onclick="copyColumnResult('${cssEsc(col)}','csv')">📄 Copiar como CSV</button>
              <button class="copy-menu-item" onclick="copyColumnResult('${cssEsc(col)}','excel')">📊 Copiar para Excel</button>
              <button class="copy-menu-item" onclick="exportColCSV('${cssEsc(col)}')">⬇️ Exportar esta coluna</button>
            </div>
          </div>
        </div>
      </div>
      <div class="result-section-tools" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 0 2px;border-top:1px dashed var(--border-color);margin-top:6px;">
        ${(STATE.project.lockedColumns && STATE.project.lockedColumns[col]) ? `<span class="tag tag-amber">🔒 Resposta travada</span><span class="text-muted" style="font-size:10px">imune ao auto-processamento${STATE.project.lockedColumns[col].savedAt ? ` · salva ${new Date(STATE.project.lockedColumns[col].savedAt).toLocaleString('pt-BR')}` : ''}</span><button class="btn btn-secondary btn-xs" onclick="toggleColLock('${cssEsc(col)}')">🔓 Destravar</button>` : `<span class="text-muted" style="font-size:10px">Tipo:</span><select class="sort-select" onchange="setColTypeAndReprocess('${cssEsc(col)}', this.value)">${buildColumnTypeOptions(meta?.type)}</select><button class="btn btn-secondary btn-xs" onclick="openColEditor('${cssEsc(col)}')">✏️ Editar grupos</button><button class="btn btn-secondary btn-xs" onclick="openColRules('${cssEsc(col)}')">📜 Regras</button>${['money','age','area','scale','numeric'].includes(meta?.type) ? `<span class="text-muted" style="font-size:10px">Agrupar de:</span><input type="number" min="1" step="1" id="grp_inp_${safeId}" value="${data.cfg?.size || ''}" placeholder="ex: 10" class="control-input" style="width:64px;font-size:11px;padding:3px 6px;"><span class="text-muted" style="font-size:10px">${meta?.type==='area'?'em m²':meta?.type==='money'?'em R$':meta?.type==='age'?'em anos':'em pontos'}</span><button class="btn btn-secondary btn-xs" onclick="setColGrouping('${cssEsc(col)}','${safeId}')">Aplicar agrup.</button>${data.cfg ? `<button class="btn btn-secondary btn-xs" onclick="clearColGrouping('${cssEsc(col)}')">Remover</button>` : ''}` : ''}<button class="btn btn-secondary btn-xs" onclick="toggleColLock('${cssEsc(col)}')">🔒 Salvar/Travar</button>`}
      </div>
      <div class="result-section-body">
        <div class="table-container"><table>
          <thead>
            <tr>
              <th><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><span>RESPOSTA TRATADA</span><button class="btn btn-secondary btn-xs" onclick="event.stopPropagation();copySingleResultField('${cssEsc(col)}','treated')" title="Copiar somente a coluna Resposta tratada">📋</button></div></th>
              <th><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><span>QTD</span><button class="btn btn-secondary btn-xs" onclick="event.stopPropagation();copySingleResultField('${cssEsc(col)}','count')" title="Copiar somente a coluna QTD">📋</button></div></th>
              <th><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><span>%</span><button class="btn btn-secondary btn-xs" onclick="event.stopPropagation();copySingleResultField('${cssEsc(col)}','percent')" title="Copiar somente a coluna %">📋</button></div></th>
              <th><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><span>VARIANTES</span><button class="btn btn-secondary btn-xs" onclick="event.stopPropagation();copySingleResultField('${cssEsc(col)}','variants')" title="Copiar somente a coluna Variantes">📋</button></div></th>
              <th><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><span>ORIGEM</span><button class="btn btn-secondary btn-xs" onclick="event.stopPropagation();copySingleResultField('${cssEsc(col)}','origin')" title="Copiar somente a coluna Origem">📋</button></div></th>
            </tr>
          </thead>
          <tbody>`;

    if (!groups.length) {
      html += `<tr><td colspan="5" class="text-muted">Nenhum grupo disponível para esta coluna.</td></tr>`;
    } else {
      const pctValues = getExactRoundedPercentages(groups, total, g => g.count);
      groups.forEach((g, idx) => {
        const pctValue = pctValues[idx] || 0;
        const pct = fmtPct(pctValue);
        const origin = getGroupOriginLabel(g);
        html += `<tr>
          <td><strong>${esc(g.finalLabel || g.label)}</strong>${g.manuallyEdited ? ' <span class="tag tag-purple">manual</span>' : ''}</td>
          <td class="font-mono">${g.count}</td>
          <td>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="font-mono">${pct}</span>
              <div style="flex:1;min-width:60px"><div class="pct-bar"><div class="pct-fill" style="width:${pctValue}%"></div></div></div>
            </div>
          </td>
          <td class="text-muted" style="font-size:11px;">${(g.variants || []).join(' · ') || '—'}</td>
          <td><span class="tag tag-gray">${origin}</span></td>
        </tr>`;
      });
    }

    html += `</tbody><tfoot>`;
    html += `<tr><td colspan="5" style="font-size:11px;color:var(--text-muted)">Resumo: ${data.totalValid || 0} válida(s) · ${data.ignored?.length || 0} ignorada(s) · classificação atual: ${esc(SORT_MODES[sortMode]?.label || sortMode)}</td></tr>`;
    if (data.ignored?.length) html += `<tr><td colspan="5" style="font-size:11px;color:var(--text-muted)">Ignoradas: ${data.ignored.filter(v=>v).slice(0, 5).map(v=>'"'+esc(v)+'"').join(', ')}${data.ignored.length>5?` (+${data.ignored.length-5})`:''}</td></tr>`;
    if (data.mean !== undefined) html += `<tr><td colspan="5" style="font-size:11px;color:var(--text-muted)">Média: <strong>${fmtDecimal(data.mean, 2)}</strong></td></tr>`;
    if (data.ambiguous?.length) html += `<tr><td colspan="5" style="font-size:11px;color:var(--warn-color)">⚠️ ${data.ambiguous.length} resposta(s) ambígua(s) que cruzam buckets — revisão manual recomendada.</td></tr>`;
    html += `</tfoot></table></div></div></div>`;
  });
  document.getElementById('results-container').innerHTML = html;
};
function hashStr(s) { let h = 0; for (let i = 0; i < s.length; i++) h = ((h<<5)-h) + s.charCodeAt(i) | 0; return h; }
function changeColumnSort(col, mode) {
  _columnSortPref[col] = mode;
  renderResults();
}
function toggleCopyMenu(id) {
  document.querySelectorAll('.copy-menu.open').forEach(el => { if (el.id !== 'cm_'+id) el.classList.remove('open'); });
  document.getElementById('cm_' + id)?.classList.toggle('open');
}
document.addEventListener('click', e => {
  if (!e.target.closest('.copy-menu')) document.querySelectorAll('.copy-menu.open').forEach(el => el.classList.remove('open'));
});

// ─── CÓPIA INDIVIDUAL DE COLUNA ─────────────────────────────────
function copyTextToClipboard(text, successMsg, auditPayload = null) {
  navigator.clipboard.writeText(text).then(() => {
    toast(successMsg, 'success');
    if (auditPayload?.col) addAuditLog('export', 'column', auditPayload.col, null, auditPayload);
  }).catch(() => {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try {
      document.execCommand('copy');
      toast(successMsg, 'success');
      if (auditPayload?.col) addAuditLog('export', 'column', auditPayload.col, null, auditPayload);
    } catch (e) {
      toast('Falha ao copiar. Use Ctrl+C no diálogo.', 'error');
    }
    ta.remove();
  });
}
function copySingleResultField(col, field) {
  const ctx = getColumnResultContext(col);
  if (!ctx) return;
  const { groups, total } = ctx;
  const labelMap = {
    treated: 'RESPOSTA TRATADA',
    count: 'QTD',
    percent: '%',
    variants: 'VARIANTES',
    origin: 'ORIGEM'
  };
  const pctValues = getExactRoundedPercentages(groups, total, g => g.count);
  const extractors = {
    treated: g => String(g.finalLabel || g.label || ''),
    count: g => String(g.count ?? ''),
    percent: (g, idx) => fmtPct(pctValues[idx] || 0),
    variants: g => (g.variants || []).join(' · ') || '—',
    origin: g => getGroupOriginLabel(g)
  };
  const header = labelMap[field] || 'COLUNA';
  const getValue = extractors[field] || extractors.treated;
  const lines = [header, ...groups.map((g, idx) => getValue(g, idx))];
  copyTextToClipboard(lines.join('\n'), `Coluna ${header} copiada com sucesso.`, { col, format: 'single-field', field });
}
function copyColumnResult(col, fmt) {
  const final = buildColumnResultCopy(col, fmt === 'csv' ? 'csv' : 'table');
  if (!final) return;
  copyTextToClipboard(final, 'Tabela da coluna copiada com sucesso.', { col, format: fmt });
}


// ─── CONTROLES POR PERGUNTA (Tipo + Agrupamento flexível) ───────
function buildColumnTypeOptions(curType) {
  const opts = ['unknown','categorical','open','binary','money','age','scale','numeric'];
  const extra = opts.includes(curType) ? '' : `<option value="${curType}" selected>${getColumnTypeLabel(curType)}</option>`;
  return extra + opts.map(t => `<option value="${t}" ${curType===t?'selected':''}>${getColumnTypeLabel(t)}</option>`).join('');
}
function setColTypeAndReprocess(col, type) {
  changeColType(col, type);
}
function setColGrouping(col, safeId) {
  const el = document.getElementById('grp_inp_' + safeId);
  const v = parseFloat(el?.value);
  if (!v || v <= 0 || isNaN(v)) { toast('Digite um passo numérico positivo (ex: 10).', 'error'); return; }
  const meta = STATE.project.columnsMetadata[col] || {};
  const unit = meta.type === 'area' ? 'area' : meta.type === 'money' ? 'money' : meta.type === 'age' ? 'age' : 'score';
  STATE.project.groupingSettings[col] = { size: v, unit, start: 'auto', startValue: 0 };
  addHistory('grouping', 'Agrupamento por pergunta', `${col} → ${v} ${unit}`);
  markNeedsReprocessing();
  toast('Agrupamento aplicado. Resultados atualizando automaticamente.', 'success');
}
function clearColGrouping(col) {
  delete STATE.project.groupingSettings[col];
  markNeedsReprocessing();
  toast('Agrupamento removido. Resultados atualizando automaticamente.', 'success');
}


// ─── SALVAR / TRAVAR RESPOSTA POR PERGUNTA (Etapa 3) ────────────
function cloneResult(o) { try { return structuredClone(o); } catch (e) { return JSON.parse(JSON.stringify(o)); } }
function toggleColLock(col) {
  const p = STATE.project; if (!p) return;
  p.lockedColumns = p.lockedColumns || {};
  if (p.lockedColumns[col]) {
    delete p.lockedColumns[col];
    toast('Pergunta destravada — voltará a reprocessar.', 'info');
  } else {
    const pc = p.processedColumns[col];
    if (!pc) { toast('Processe os resultados primeiro.', 'error'); return; }
    p.lockedColumns[col] = { pc: cloneResult(pc), sort: (typeof _columnSortPref !== 'undefined' ? _columnSortPref[col] : undefined), savedAt: new Date().toISOString() };
    if (typeof addHistory === 'function') addHistory('lock', 'Resposta travada', col);
    toast('Resposta salva e travada — não muda no auto-processamento.', 'success');
  }
  if (typeof saveToStorage === 'function') saveToStorage();
  renderResults();
}
function applyLockedColumns() {
  const p = STATE.project; if (!p) return;
  const locks = p.lockedColumns || {};
  Object.keys(locks).forEach(col => {
    const snap = locks[col];
    if (snap && snap.pc) {
      p.processedColumns[col] = cloneResult(snap.pc);
      if (snap.sort && typeof _columnSortPref !== 'undefined') _columnSortPref[col] = snap.sort;
    }
  });
}
