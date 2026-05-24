// ─── DETECÇÃO DE BLOCOS DE TESTE DE PREÇO ───────────────
function detectPriceTestBlocks() {
  const p = STATE.project;
  const headers = p.headers;
  const blocks = [];

  // Heurística: cabeçalhos que contêm "compraria", "pagaria", "aceitaria" e padrão de preço com m² e R$
  const candidates = [];
  headers.forEach(h => {
    const m = h.match(/(\d{2,4})\s*m[²2]?.*?r?\$?\s*([\d.,]+)\s*(mil|m)?/i)
            || h.match(/r\$?\s*([\d.,]+)\s*(mil|m)?.*?lote.*?(\d{2,4})\s*m[²2]?/i)
            || h.match(/(\d{2,4})\s*m[²2]?.*?por.*?([\d.,]+)/i);
    if (m && /comprari|pagari|aceitari/i.test(h)) {
      // Detecta produto na pergunta
      let product = 'apartamento';
      const hl = h.toLowerCase();
      if (/lote/.test(hl)) product = 'lote';
      else if (/casa/.test(hl)) product = 'casa';

      // Extrair área e preço
      let area = null, price = null;
      const areaM = h.match(/(\d{2,4})\s*m[²2]?/i);
      if (areaM) area = +areaM[1];
      const priceM = h.match(/r\$?\s*([\d.,]+)\s*(mil|m)?/i);
      if (priceM) price = numFromMoney(priceM[1], priceM[2]);

      if (area && price) candidates.push({ col: h, product, area, price });
    }
  });

  // Agrupa por (produto, área)
  const byKey = {};
  candidates.forEach(c => {
    const k = c.product + '_' + c.area;
    if (!byKey[k]) byKey[k] = { product: c.product, area: c.area, items: [] };
    byKey[k].items.push({ col: c.col, price: c.price });
  });

  Object.values(byKey).forEach(grp => {
    if (grp.items.length >= 2) {
      grp.items.sort((a,b) => b.price - a.price);   // do maior para o menor (típico cumulativo)
      blocks.push({
        blockId: 'pt_' + grp.product + '_' + grp.area,
        product: grp.product, area: grp.area,
        columns: grp.items.map(i => ({ col: i.col, price: i.price })),
        autoDetected: true
      });
    }
  });

  STATE.project.priceTestBlocks = blocks;
}
function addPriceTestBlock() {
  const headers = STATE.project.headers;
  const colsTxt = prompt('Digite os nomes das colunas separados por | (ordem: maior preço primeiro):\n\nDisponíveis:\n' + headers.slice(0, 30).join('\n'));
  if (!colsTxt) return;
  const cols = colsTxt.split('|').map(s => s.trim()).filter(Boolean);
  const product = prompt('Produto (apartamento, lote, casa):', 'apartamento');
  const area = parseFloat(prompt('Área (m²):', '50'));
  const items = cols.map(col => {
    const m = col.match(/r?\$?\s*([\d.,]+)\s*(mil|m)?/i);
    const price = m ? numFromMoney(m[1], m[2]) : null;
    return { col, price: price || 0 };
  });
  STATE.project.priceTestBlocks.push({
    blockId: 'pt_manual_' + Date.now(),
    product, area, columns: items, autoDetected: false
  });
  renderPriceTest();
  toast('Bloco adicionado.', 'success');
}
function renderPriceTest() {
  const p = STATE.project;
  if (!p) return;
  const blocks = p.priceTestBlocks || [];
  if (!blocks.length) {
    document.getElementById('pricetest-container').innerHTML = '<div class="alert alert-info">Nenhum bloco de teste de preço detectado. Use ➕ Bloco manual para criar.</div>';
    return;
  }
  const mode = document.querySelector('input[name="pt-mode"]:checked')?.value || 'classic';
  let html = '';
  blocks.forEach(b => {
    const rows = computePriceTestBlock(b, mode);
    html += `<div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">💲 ${esc(b.product)} · ${b.area} m²</div>
          <div class="text-muted" style="font-size:11px">Modo: ${mode}${b.autoDetected ? ' · auto-detectado' : ''}</div>
        </div>
        <button class="btn btn-secondary btn-xs" onclick="removePriceTestBlock('${b.blockId}')">Remover</button>
      </div>
      <div class="table-container"><table>
        <thead><tr><th>Preço</th><th>Sim</th><th>Não</th><th>% Sim</th><th>% Não</th><th>Cumulativo</th></tr></thead>
        <tbody>`;
    rows.forEach(r => {
      html += `<tr>
        <td class="font-mono">${fmtMoney(r.price)}</td>
        <td class="font-mono">${r.yes}</td>
        <td class="font-mono">${r.no}</td>
        <td>${r.pctYes}%</td>
        <td>${r.pctNo}%</td>
        <td class="font-mono">${r.cumulative}</td>
      </tr>`;
    });
    html += `</tbody></table></div>
      <div class="alert alert-info mt-2">📈 ${rows.length ? generatePriceTestReading(b, rows) : 'Sem dados.'}</div>
    </div>`;
  });
  document.getElementById('pricetest-container').innerHTML = html;
}
function computePriceTestBlock(block, mode) {
  const p = STATE.project;
  const items = [...block.columns].sort((a,b) => b.price - a.price);
  // Para cada respondente, identificar maior preço onde disse SIM
  const respondentBest = {};
  p.normalizedDataset.forEach((r, rIdx) => {
    let best = null;   // maior preço onde respondeu sim
    items.forEach(it => {
      const cell = r.cells[it.col];
      if (!cell) return;
      const v = normalize(cell.original);
      if (v === 'sim') { if (best === null || it.price > best) best = it.price; }
    });
    respondentBest[rIdx] = best;
  });

  const rows = [];
  items.forEach((it, i) => {
    let yes = 0, no = 0;
    p.normalizedDataset.forEach((r, rIdx) => {
      const cell = r.cells[it.col];
      if (!cell) return;
      const v = normalize(cell.original);
      if (v === 'sim') yes++;
      else if (v === 'nao' || v === 'não') no++;
    });
    const total = yes + no;
    const pctValues = getExactRoundedPercentages([yes, no], total, value => value);
    const pctYes = pctValues[0] || 0;
    const pctNo = pctValues[1] || 0;

    // Cumulativo
    let cumulative = 0;
    if (mode === 'simple') cumulative = yes;
    else if (mode === 'classic') {
      // Soma quem aceitou neste preço OU em qualquer preço maior anterior
      const upper = items.slice(0, i + 1);   // já está ordenado decrescente
      const set = new Set();
      upper.forEach(u => {
        p.normalizedDataset.forEach((r, rIdx) => {
          const cc = r.cells[u.col];
          if (cc && normalize(cc.original) === 'sim') set.add(rIdx);
        });
      });
      cumulative = set.size;
    } else if (mode === 'lastyes') {
      // Conta quantos respondentes têm "best" >= it.price
      cumulative = Object.values(respondentBest).filter(v => v !== null && v >= it.price).length;
    }
    rows.push({ price: it.price, yes, no, pctYes, pctNo, cumulative });
  });
  return rows;
}
function generatePriceTestReading(block, rows) {
  if (!rows.length) return '';
  // encontra preço onde aceitação cumulativa atinge 50%
  const total = STATE.project.normalizedDataset.length;
  const half = rows.find(r => r.cumulative / total >= 0.5);
  const top = rows.reduce((a,b) => b.cumulative > a.cumulative ? b : a, rows[0]);
  return `Maior aceite cumulativo em <strong>${fmtMoney(top.price)}</strong> (${top.cumulative} respondentes${half?` · 50% atingidos a partir de ${fmtMoney(half.price)}`:''}).`;
}
function removePriceTestBlock(id) {
  STATE.project.priceTestBlocks = STATE.project.priceTestBlocks.filter(b => b.blockId !== id);
  renderPriceTest(); toast('Bloco removido.', 'success');
}

// Re-render price test ao trocar modo
document.addEventListener('change', e => {
  if (e.target?.name === 'pt-mode') renderPriceTest();
});
