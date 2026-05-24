// PIVOT · GRÁFICOS · TESTE DE PREÇO · LEITURA · SCORE · SUGESTÕES
// ════════════════════════════════════════════════════════════════

// ─── PIVOT TABLE ─────────────────────────────────────────────
function refreshPivotSelects() {
  const cols = Object.keys(STATE.project?.processedColumns || {});
  ['pivot-row','pivot-col'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = '<option value="">— Selecione —</option>';
    cols.forEach(c => sel.appendChild(new Option(c, c)));
  });
  // pivot-numfield: colunas numéricas
  const numSel = document.getElementById('pivot-numfield');
  if (numSel) {
    numSel.innerHTML = '<option value="">—</option>';
    (STATE.project.headers || []).forEach(h => {
      const meta = STATE.project.columnsMetadata[h];
      if (['money','age','area','scale','numeric'].includes(meta?.type)) numSel.appendChild(new Option(h, h));
    });
  }
}

function buildPivot() {
  const p = STATE.project;
  const rowCol = document.getElementById('pivot-row').value;
  const colCol = document.getElementById('pivot-col').value;
  const valType = document.getElementById('pivot-val').value;
  const numField = document.getElementById('pivot-numfield').value;
  if (!rowCol || !colCol) { toast('Selecione linha e coluna.', 'error'); return; }
  if (rowCol === colCol) { toast('Selecione campos diferentes.', 'error'); return; }

  const rows = p.normalizedDataset;
  const getVal = (r, col) => {
    const c = r.cells[col];
    if (!c || c.isBlank || c.isIgnored) return null;
    return (c.finalValue || c.original || '').trim();
  };
  const getNum = (r, col) => {
    const c = r.cells[col];
    if (!c || c.isBlank || c.isIgnored) return null;
    if (c.numericValue !== undefined && c.numericValue !== null) return c.numericValue;
    const m = String(c.original || '').replace(/[^\d.,-]/g, '').replace(',', '.').match(/-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  };

  const rowVals = [...new Set(rows.map(r => getVal(r, rowCol)).filter(v => v))].sort();
  const colVals = [...new Set(rows.map(r => getVal(r, colCol)).filter(v => v))].sort();

  const matrix = {};
  const totalsRow = {}, totalsCol = {};
  let grand = 0;
  const numericCells = {};   // matrix[rv][cv] = [n1, n2, ...]

  rowVals.forEach(rv => { matrix[rv] = {}; numericCells[rv] = {}; colVals.forEach(cv => { matrix[rv][cv] = 0; numericCells[rv][cv] = []; }); });
  rows.forEach(r => {
    const rv = getVal(r, rowCol);
    const cv = getVal(r, colCol);
    if (!rv || !cv || !matrix[rv]) return;
    matrix[rv][cv] = (matrix[rv][cv] || 0) + 1;
    totalsRow[rv] = (totalsRow[rv] || 0) + 1;
    totalsCol[cv] = (totalsCol[cv] || 0) + 1;
    grand++;
    if (numField) {
      const n = getNum(r, numField);
      if (n !== null) numericCells[rv][cv].push(n);
    }
  });

  const pivotKey = (rv, cv) => JSON.stringify([rv, cv]);
  const pctTotalMap = {}, pctRowMap = {}, pctColMap = {};
  if (valType === 'pct_total') {
    const cells = [];
    rowVals.forEach(rv => colVals.forEach(cv => cells.push({ key: pivotKey(rv, cv), count: matrix[rv][cv] || 0 })));
    const pcts = getExactRoundedPercentages(cells, grand, cell => cell.count);
    cells.forEach((cell, idx) => { pctTotalMap[cell.key] = pcts[idx] || 0; });
  }
  if (valType === 'pct_row') {
    rowVals.forEach(rv => {
      const cells = colVals.map(cv => ({ key: pivotKey(rv, cv), count: matrix[rv][cv] || 0 }));
      const pcts = getExactRoundedPercentages(cells, totalsRow[rv] || 0, cell => cell.count);
      cells.forEach((cell, idx) => { pctRowMap[cell.key] = pcts[idx] || 0; });
    });
  }
  if (valType === 'pct_col') {
    colVals.forEach(cv => {
      const cells = rowVals.map(rv => ({ key: pivotKey(rv, cv), count: matrix[rv][cv] || 0 }));
      const pcts = getExactRoundedPercentages(cells, totalsCol[cv] || 0, cell => cell.count);
      cells.forEach((cell, idx) => { pctColMap[cell.key] = pcts[idx] || 0; });
    });
  }

  const calc = (count, rv, cv) => {
    const arr = numericCells[rv]?.[cv] || [];
    const key = pivotKey(rv, cv);
    if (valType === 'count') return count;
    if (valType === 'pct_total') return fmtPct(pctTotalMap[key] || 0);
    if (valType === 'pct_row') return fmtPct(pctRowMap[key] || 0);
    if (valType === 'pct_col') return fmtPct(pctColMap[key] || 0);
    if (valType === 'sum') return arr.reduce((s,x)=>s+x,0).toLocaleString('pt-BR');
    if (valType === 'mean') return arr.length ? (arr.reduce((s,x)=>s+x,0)/arr.length).toFixed(2) : '—';
    if (valType === 'median') {
      if (!arr.length) return '—';
      const s = [...arr].sort((a,b)=>a-b); const m = Math.floor(s.length/2);
      return (s.length%2 ? s[m] : (s[m-1]+s[m])/2).toFixed(2);
    }
    if (valType === 'min') return arr.length ? Math.min(...arr).toLocaleString('pt-BR') : '—';
    if (valType === 'max') return arr.length ? Math.max(...arr).toLocaleString('pt-BR') : '—';
    return count;
  };

  let html = '<table><thead><tr><th>' + esc(rowCol) + ' / ' + esc(colCol) + '</th>';
  colVals.forEach(cv => html += `<th class="pivot-th-col">${esc(cv)}</th>`);
  html += '<th class="pivot-th-col">Total</th></tr></thead><tbody>';
  rowVals.forEach(rv => {
    html += `<tr><td style="font-weight:600">${esc(rv)}</td>`;
    colVals.forEach(cv => html += `<td class="pivot-td-val">${calc(matrix[rv][cv] || 0, rv, cv)}</td>`);
    html += `<td class="pivot-td-total">${valType==='count'?(totalsRow[rv]||0):'—'}</td></tr>`;
  });
  html += '<tr><td class="pivot-td-total">Total</td>';
  colVals.forEach(cv => html += `<td class="pivot-td-total">${valType==='count'?(totalsCol[cv]||0):'—'}</td>`);
  html += `<td class="pivot-td-total">${valType==='count'?grand:'—'}</td></tr></tbody></table>`;

  document.getElementById('pivot-table-container').innerHTML = html;
  document.getElementById('pivot-result').style.display = '';
  STATE.project._lastPivot = { rowCol, colCol, valType, rowVals, colVals, matrix, totalsRow, totalsCol, grand };
  addHistory('pivot', 'Tabela dinâmica', `${rowCol} × ${colCol} (${valType})`);
}

// ─── EXPORTAÇÃO PIVOT ─────────────────────────────────────
function exportPivot(fmt) {
  const lp = STATE.project._lastPivot;
  if (!lp) { toast('Gere a tabela primeiro.', 'error'); return; }
  if (fmt === 'csv' || fmt === 'xlsx') {
    const rows = [[lp.rowCol + ' / ' + lp.colCol, ...lp.colVals, 'Total']];
    lp.rowVals.forEach(rv => {
      const row = [rv]; lp.colVals.forEach(cv => row.push(lp.matrix[rv][cv]||0)); row.push(lp.totalsRow[rv]||0); rows.push(row);
    });
    rows.push(['Total', ...lp.colVals.map(cv => lp.totalsCol[cv]||0), lp.grand]);
    if (fmt === 'csv') {
      const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(';')).join('\n');
      downloadText(csv, 'tabela-dinamica.csv', 'text/csv');
    } else {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Pivot');
      XLSX.writeFile(wb, 'tabela-dinamica.xlsx');
    }
  } else if (fmt === 'png') {
    const tbl = document.getElementById('pivot-table-container');
    if (!tbl.innerHTML.trim()) { toast('Gere a tabela primeiro.', 'error'); return; }
    const w = Math.min(tbl.scrollWidth + 40, 2000);
    const h = tbl.scrollHeight + 40;
    const bg = STATE.theme === 'dark' ? '#161920' : '#ffffff';
    const fg = STATE.theme === 'dark' ? '#e8ecf4' : '#1a1f2e';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="font-family:'Inter',system-ui,sans-serif;background:${bg};color:${fg};padding:16px">${tbl.innerHTML}</div></foreignObject></svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d'); ctx.fillStyle = bg; ctx.fillRect(0,0,w,h); ctx.drawImage(img,0,0);
      const a = document.createElement('a'); a.download = 'tabela-dinamica.png'; a.href = cv.toDataURL('image/png'); a.click();
      URL.revokeObjectURL(url);
    };
    img.onerror = () => { toast('Falha ao gerar PNG.', 'error'); URL.revokeObjectURL(url); };
    img.src = url;
  }
}
function downloadText(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
