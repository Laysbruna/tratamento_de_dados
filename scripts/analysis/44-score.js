// ─── SCORE DE ATRATIVIDADE ──────────────────────────────
function calcScore() {
  const p = STATE.project;
  if (!p?.processedColumns || !Object.keys(p.processedColumns).length) {
    document.getElementById('score-container').innerHTML = '<div class="alert alert-info">Processe a base primeiro.</div>'; return;
  }
  const map = buildMarketAnalysisMap();
  const parts = [];
  let score = 0;

  const pushPart = (name, value, max, reading, sources = []) => {
    const safeValue = Math.max(0, Math.min(max, value || 0));
    score += safeValue;
    parts.push({ name, value: safeValue, max, reading, sources: [...new Set(sources.filter(Boolean))] });
  };

  const interestSnap = getInterestSnapshot(map.interest);
  if (interestSnap) {
    const partValue = Math.min(25, Math.max(0, (interestSnap.score / 10) * 25));
    pushPart('Intenção de compra', partValue, 25, `${interestSnap.text} (${interestSnap.headline}).`, [map.interest]);
  } else {
    parts.push({ name: 'Intenção de compra', value: 0, max: 25, reading: 'Sem pergunta clara de intenção para compor esse pilar.', sources: [] });
  }

  if (p.priceTestBlocks?.length) {
    const total = p.normalizedDataset.length || 1;
    const mode = document.querySelector('input[name="pt-mode"]:checked')?.value || 'classic';
    let bestRatio = 0;
    let bestBlock = null;
    p.priceTestBlocks.forEach(b => {
      const rows = computePriceTestBlock(b, mode);
      if (!rows.length) return;
      const top = Math.max(...rows.map(r => r.cumulative / total));
      if (top > bestRatio) { bestRatio = top; bestBlock = b; }
    });
    pushPart('Aceite de preço', bestRatio * 20, 20, bestRatio >= 0.6 ? 'Sinal forte de absorção no teste de preço.' : bestRatio >= 0.4 ? 'Aceite intermediário no teste de preço.' : 'Aceite fraco no teste de preço.', bestBlock ? bestBlock.columns.map(c => c.col) : []);
  } else if (map.price || map.entry || map.installment) {
    pushPart('Aceite de preço', 10, 20, 'Há sinais comerciais declarados, mas sem bloco estruturado de teste de preço.', [map.price, map.entry, map.installment]);
  } else {
    parts.push({ name: 'Aceite de preço', value: 0, max: 20, reading: 'Sem evidência de preço suficiente para compor o pilar.', sources: [] });
  }

  if (map.income && (map.price || p.priceTestBlocks?.length || map.entry || map.installment)) {
    const incomeTop = getProcessedGroups(map.income, 1)[0];
    const depth = getProcessedGroups(map.income, 4).length;
    const base = depth >= 3 ? 12 : 9;
    const bonus = incomeTop ? 2 : 0;
    pushPart('Compatibilidade renda × preço', base + bonus, 15, incomeTop ? `Faixa dominante em ${incomeTop.finalLabel || incomeTop.label} e presença de variáveis comerciais para leitura de ticket.` : 'Há renda declarada e perguntas comerciais suficientes para leitura do ticket.', [map.income, map.price, map.entry, map.installment]);
  } else if (map.income) {
    pushPart('Compatibilidade renda × preço', 6, 15, 'Existe renda declarada, mas faltam mais perguntas comerciais para cruzamento completo.', [map.income]);
  } else {
    parts.push({ name: 'Compatibilidade renda × preço', value: 0, max: 15, reading: 'Sem pergunta de renda estruturada para esse pilar.', sources: [] });
  }

  const profileCols = [map.age, map.neighborhood || map.city, findProcessedColumnBySpec([/sexo/, /genero/, /gênero/], ['categorical']), findProcessedColumnBySpec([/estado civil/], ['categorical'])].filter(Boolean);
  if (profileCols.length) {
    const avgConcentration = profileCols.map(col => {
      const top = getProcessedGroups(col, 1)[0];
      const totalValid = p.processedColumns[col]?.totalValid || 1;
      return top ? top.count / totalValid : 0;
    }).reduce((a, b) => a + b, 0) / profileCols.length;
    pushPart('Clareza do perfil', Math.min(10, avgConcentration * 14), 10, avgConcentration >= 0.45 ? 'Perfil relativamente nítido na base.' : 'Perfil difuso; demanda pede segmentação mais cuidadosa.', profileCols);
  } else {
    parts.push({ name: 'Clareza do perfil', value: 0, max: 10, reading: 'Poucas variáveis de perfil processadas.', sources: [] });
  }

  const productCols = [map.size, map.bedrooms, map.suites, map.garage].filter(Boolean);
  if (productCols.length) {
    const avgTop = productCols.map(col => {
      const top = getProcessedGroups(col, 1)[0];
      const totalValid = p.processedColumns[col]?.totalValid || 1;
      return top ? top.count / totalValid : 0;
    }).reduce((a, b) => a + b, 0) / productCols.length;
    pushPart('Definição do produto ideal', Math.min(10, avgTop * 12), 10, avgTop >= 0.45 ? 'Há convergência em atributos físicos do produto.' : 'Ainda há dispersão em tamanho ou configuração desejada.', productCols);
  } else {
    parts.push({ name: 'Definição do produto ideal', value: 0, max: 10, reading: 'Sem perguntas suficientes sobre metragem e tipologia.', sources: [] });
  }

  if (map.locationEval) {
    const pc = p.processedColumns[map.locationEval];
    const groups = (pc.groups || []).filter(g => !g.ignored);
    const totalValid = pc.totalValid || 1;
    const positive = groups.filter(g => /otim|ótim|bom|excel|gostei|favoravel|favorável|positiv/i.test(g.finalLabel || g.label)).reduce((sum, g) => sum + g.count, 0);
    pushPart('Localização', Math.min(10, (positive / totalValid) * 10), 10, positive / totalValid >= 0.5 ? 'Avaliação positiva da localização.' : 'Localização ainda não se destaca de forma clara.', [map.locationEval, map.neighborhood, map.city]);
  } else if (map.neighborhood || map.city) {
    pushPart('Localização', 6, 10, 'A base permite leitura geográfica, mas não há pergunta explícita de avaliação da localização.', [map.neighborhood, map.city]);
  } else {
    parts.push({ name: 'Localização', value: 0, max: 10, reading: 'Sem evidência territorial suficiente.', sources: [] });
  }

  if (map.positives || map.negatives) {
    const posPc = map.positives ? p.processedColumns[map.positives] : null;
    const negPc = map.negatives ? p.processedColumns[map.negatives] : null;
    const posStrength = posPc ? Math.min(1, getProcessedGroups(map.positives, 3).length / 3) : 0.35;
    const negTop = negPc ? getProcessedGroups(map.negatives, 1)[0] : null;
    const negPenalty = (negPc && negTop) ? Math.min(0.45, negTop.count / (negPc.totalValid || 1)) : 0;
    pushPart('Atributos e barreiras', Math.min(10, Math.max(2, (posStrength * 10) - (negPenalty * 5))), 10, negPenalty >= 0.3 ? 'Atributos existem, mas objeções relevantes ainda pesam.' : 'Os atributos valorizados superam as objeções principais.', [map.positives, map.negatives, map.leisure, map.finishing]);
  } else {
    parts.push({ name: 'Atributos e barreiras', value: 0, max: 10, reading: 'Sem perguntas abertas suficientes sobre atributos e objeções.', sources: [] });
  }

  score = Math.round(Math.min(100, Math.max(0, score)));
  const cls = score >= 80 ? 'Alta' : score >= 60 ? 'Boa' : score >= 40 ? 'Moderada' : 'Baixa';
  const color = score >= 80 ? 'var(--success-color)' : score >= 60 ? 'var(--accent-color)' : score >= 40 ? 'var(--warning-color)' : 'var(--danger-color)';
  const angle = (score / 100) * 360;
  const usedQuestions = [...new Set(parts.flatMap(p2 => p2.sources || []).filter(Boolean))];
  const strongest = [...parts].sort((a, b) => (b.value / (b.max || 1)) - (a.value / (a.max || 1)))[0];
  const weakest = [...parts].sort((a, b) => (a.value / (a.max || 1)) - (b.value / (b.max || 1)))[0];
  const missing = parts.filter(p2 => !(p2.sources || []).length).length;

  let html = `<div class="score-overview card">
    <div class="score-overview-main">
      <div class="score-ring" style="background:conic-gradient(${color} 0deg ${angle}deg, var(--surface3) ${angle}deg 360deg);border-radius:50%;">
        <div style="position:absolute;inset:14px;background:var(--card-bg);border-radius:50%"></div>
        <div class="score-text"><div class="score-num" style="color:${color}">${score}</div><div class="score-label">${cls}</div></div>
      </div>
      <div class="score-copy">
        <div class="score-title">Atratividade ${cls.toLowerCase()}</div>
        <div class="score-subtitle">Leitura composta por intenção, preço, compatibilidade de ticket, clareza de perfil, produto ideal, localização e atributos/barreiras.</div>
        ${buildSourceChips(usedQuestions)}
      </div>
    </div>
    <div class="score-mini-grid">
      <div class="score-mini-card"><div class="score-mini-label">Perguntas usadas</div><div class="score-mini-value">${usedQuestions.length}</div><div class="score-mini-note">variáveis com evidência</div></div>
      <div class="score-mini-card"><div class="score-mini-label">Maior força</div><div class="score-mini-value">${esc(strongest?.name || '—')}</div><div class="score-mini-note">${esc(strongest?.reading || '')}</div></div>
      <div class="score-mini-card"><div class="score-mini-label">Ponto mais fraco</div><div class="score-mini-value">${esc(weakest?.name || '—')}</div><div class="score-mini-note">${esc(weakest?.reading || '')}</div></div>
      <div class="score-mini-card"><div class="score-mini-label">Lacunas de base</div><div class="score-mini-value">${missing}</div><div class="score-mini-note">pilares com baixa evidência</div></div>
    </div>
  </div>`;

  html += `<div class="card mt-3"><div class="card-title mb-2">📊 Como o score foi calculado</div><div class="table-container"><table>
    <thead><tr><th>Pilar</th><th>Pontos</th><th>Peso</th><th>Leitura</th><th>Perguntas analisadas</th><th>Barra</th></tr></thead><tbody>`;
  parts.forEach(part => {
    const width = part.max ? (part.value / part.max) * 100 : 0;
    html += `<tr>
      <td>${esc(part.name)}</td>
      <td class="font-mono">${part.value.toFixed ? part.value.toFixed(1) : Number(part.value || 0).toFixed(1)}</td>
      <td class="font-mono">${part.max}</td>
      <td>${esc(part.reading)}</td>
      <td>${part.sources.length ? part.sources.map(src => `<span class="source-chip inline">${esc(src)}</span>`).join('') : '<span class="text-muted">Sem base suficiente</span>'}</td>
      <td style="min-width:160px"><div class="score-bar-track"><div class="score-bar-fill" style="width:${width}%;background:${color}"></div></div></td>
    </tr>`;
  });
  html += `</tbody></table></div></div>`;
  document.getElementById('score-container').innerHTML = html;
}
