// ─── LEITURA ESTRATÉGICA ─────────────────────────────────
function fmtShare(count, total) {
  return total ? fmtPct((count / total) * 100) : '0%';
}
function getProcessedGroups(col, limit = 3) {
  const pc = STATE.project?.processedColumns?.[col];
  if (!pc) return [];
  return (pc.groups || []).filter(g => !g.ignored).slice(0, limit);
}
function findProcessedColumnBySpec(patterns, preferredTypes = [], exclude = []) {
  const p = STATE.project;
  if (!p?.headers?.length) return null;
  const excluded = new Set((Array.isArray(exclude) ? exclude : [exclude]).filter(Boolean));
  let best = null;
  p.headers.forEach(h => {
    if (excluded.has(h) || !p.processedColumns?.[h]) return;
    const nh = normalize(h);
    const metaType = p.columnsMetadata?.[h]?.type || '';
    let score = 0;
    patterns.forEach((re, idx) => { if (re.test(nh)) score += 40 - idx; });
    if (preferredTypes.includes(metaType)) score += 18;
    const validGroups = getProcessedGroups(h, 2).length;
    if (validGroups) score += 6;
    if (!best || score > best.score) best = { col: h, score };
  });
  return best && best.score > 0 ? best.col : null;
}
function buildMarketAnalysisMap() {
  const city = findProcessedColumnBySpec([/cidade/, /municipio/, /município/], ['categorical']);
  const neighborhood = findProcessedColumnBySpec([/bairro/, /onde mora/, /mora/, /reside/, /regiao/, /região/, /localidade/], ['categorical'], city);
  return {
    neighborhood,
    city,
    age: findProcessedColumnBySpec([/idade/, /faixa etaria/, /faixa etária/, /anos/], ['age','numeric']),
    income: findProcessedColumnBySpec([/renda/, /salario/, /salário/, /faixa de renda/, /renda familiar/], ['money']),
    interest: findProcessedColumnBySpec([/intencao/, /intenção/, /interesse/, /compraria/, /nota/, /avaliacao geral/, /avaliação geral/], ['scale','binary','numeric']),
    positives: findProcessedColumnBySpec([/positiv/, /gostou/, /atributo/, /diferencial/, /lazer/, /infraestru/], ['open','categorical']),
    negatives: findProcessedColumnBySpec([/negativ/, /nao gostou/, /não gostou/, /sente falta/, /obje/, /barreira/, /motivo/], ['open','categorical']),
    size: findProcessedColumnBySpec([/metragem/, /m²/, /m2/, /tamanho/, /área/, /area/, /terreno/], ['area','numeric']),
    bedrooms: findProcessedColumnBySpec([/dormitor/, /dormitór/, /quartos?/], ['categorical','numeric']),
    suites: findProcessedColumnBySpec([/suite/, /suíte/], ['categorical','numeric']),
    garage: findProcessedColumnBySpec([/vaga/, /garagem/], ['categorical','numeric']),
    price: findProcessedColumnBySpec([/preco/, /preço/, /valor/, /pagaria/, /ticket/], ['money']),
    entry: findProcessedColumnBySpec([/entrada/, /sinal/], ['money']),
    installment: findProcessedColumnBySpec([/parcela/, /mensal/, /financiamento/], ['money']),
    condo: findProcessedColumnBySpec([/condominio/, /condomínio/, /taxa/], ['money']),
    locationEval: findProcessedColumnBySpec([/localiz/, /bairro do empreendimento/, /regiao do empreendimento/, /região do empreendimento/], ['scale','categorical']),
    timing: findProcessedColumnBySpec([/quando/, /tempo/, /estagio/, /estágio/, /pretende comprar/], ['categorical']),
    payment: findProcessedColumnBySpec([/pagamento/, /forma de pagar/, /como pretende pagar/, /preferencia de pagamento/, /preferência de pagamento/], ['categorical']),
    finishing: findProcessedColumnBySpec([/acabamento/, /revestimento/], ['open','categorical']),
    leisure: findProcessedColumnBySpec([/lazer/, /infraestru/, /equipamento/], ['open','categorical'])
  };
}
function buildSourceChips(sourceCols = []) {
  const unique = [...new Set((sourceCols || []).filter(Boolean))];
  if (!unique.length) return '';
  return `<div class="source-chips"><span class="source-chip-label">Perguntas analisadas</span>${unique.map(col => `<span class="source-chip">${esc(col)}</span>`).join('')}</div>`;
}
function buildInsightCard(block) {
  return `<div class="reading-block ${block.type || ''}">
    <div class="reading-block-cat">${esc(block.cat)}</div>
    <div class="reading-block-title">${esc(block.title || '')}</div>
    <div class="reading-block-headline">${block.headline || ''}</div>
    <div class="reading-block-text">${block.text || ''}</div>
    ${buildSourceChips(block.sources || [])}
  </div>`;
}
function getInterestSnapshot(col) {
  if (!col) return null;
  const pc = STATE.project?.processedColumns?.[col];
  if (!pc) return null;
  if (pc.mean !== undefined) {
    const cls = pc.mean >= 7 ? 'Demanda aquecida' : pc.mean >= 5 ? 'Demanda intermediária' : 'Demanda fraca';
    return { headline: `${pc.mean.toFixed(1)}/10`, text: cls, score: pc.mean, tone: pc.mean >= 7 ? 'success' : pc.mean >= 5 ? 'warn' : 'danger' };
  }
  const groups = getProcessedGroups(col, 3);
  if (!groups.length) return null;
  const total = pc.totalValid || 1;
  const positive = groups.filter(g => /sim|compraria|alto|muito|provavel|provável|interesse/i.test(g.finalLabel || g.label)).reduce((acc, g) => acc + g.count, 0);
  const ratio = positive / total;
  return {
    headline: fmtShare(positive, total),
    text: ratio >= 0.6 ? 'Predomínio de intenção positiva' : ratio >= 0.4 ? 'Mercado dividido' : 'Intenção ainda fraca',
    score: ratio * 10,
    tone: ratio >= 0.6 ? 'success' : ratio >= 0.4 ? 'warn' : 'danger'
  };
}
function generateReading() {
  const p = STATE.project;
  if (!p?.processedColumns || !Object.keys(p.processedColumns).length) {
    document.getElementById('reading-container').innerHTML = '<div class="alert alert-info">Processe a base primeiro.</div>'; return;
  }
  const map = buildMarketAnalysisMap();
  const total = p.normalizedDataset.length || 0;
  const summaryCards = [];
  const insights = [];
  const interestSnap = getInterestSnapshot(map.interest);

  summaryCards.push({ label: 'Base analisada', value: total, note: 'respondentes importados' });
  if (interestSnap) summaryCards.push({ label: 'Sinal de demanda', value: interestSnap.headline, note: interestSnap.text, tone: interestSnap.tone });
  if (map.neighborhood || map.city) {
    const geoCol = map.neighborhood || map.city;
    const top = getProcessedGroups(geoCol, 1)[0];
    const pc = p.processedColumns[geoCol];
    if (top && pc) summaryCards.push({ label: 'Concentração geográfica', value: esc(top.finalLabel || top.label), note: fmtShare(top.count, pc.totalValid || 1) + ' da base', tone: 'accent' });
  }
  if (map.income) {
    const top = getProcessedGroups(map.income, 1)[0];
    if (top) summaryCards.push({ label: 'Faixa dominante', value: esc(top.finalLabel || top.label), note: 'renda mais frequente', tone: 'success' });
  }

  const heroPieces = [];
  if (interestSnap) heroPieces.push(`<strong>${interestSnap.text}</strong> (${interestSnap.headline})`);
  const ageTop = map.age ? getProcessedGroups(map.age, 1)[0] : null;
  const incomeTop = map.income ? getProcessedGroups(map.income, 1)[0] : null;
  if (ageTop || incomeTop) {
    heroPieces.push(`perfil dominante em <strong>${esc([ageTop ? (ageTop.finalLabel || ageTop.label) : '', incomeTop ? (incomeTop.finalLabel || incomeTop.label) : ''].filter(Boolean).join(' · '))}</strong>`);
  }
  const negTop = map.negatives ? getProcessedGroups(map.negatives, 1)[0] : null;
  if (negTop) heroPieces.push(`principal objeção: <strong>${esc(negTop.finalLabel || negTop.label)}</strong>`);

  if (map.neighborhood || map.city) {
    const geoCol = map.neighborhood || map.city;
    const top3 = getProcessedGroups(geoCol, 3);
    const pc = p.processedColumns[geoCol];
    if (top3.length && pc) {
      insights.push({
        cat: 'Perfil geográfico',
        title: map.neighborhood ? 'Origem por bairro' : 'Origem por cidade',
        headline: `<strong>${esc(top3[0].finalLabel || top3[0].label)}</strong> lidera com ${fmtShare(top3[0].count, pc.totalValid || 1)}.`,
        text: `Top 3 concentrações: ${top3.map(g => `<strong>${esc(g.finalLabel || g.label)}</strong> (${fmtShare(g.count, pc.totalValid || 1)})`).join(' · ')}.`,
        type: 'accent',
        sources: [geoCol]
      });
    }
  }

  if (ageTop || incomeTop) {
    insights.push({
      cat: 'Perfil do público',
      title: 'Faixa predominante',
      headline: `<strong>${esc([ageTop ? (ageTop.finalLabel || ageTop.label) : '', incomeTop ? 'Renda ' + (incomeTop.finalLabel || incomeTop.label) : ''].filter(Boolean).join(' · '))}</strong>.`,
      text: 'Esse é o núcleo principal da demanda observada e deve orientar linguagem comercial, ticket e desenho do produto.',
      type: 'success',
      sources: [map.age, map.income]
    });
  }

  if (interestSnap) {
    insights.push({
      cat: 'Intenção de compra',
      title: 'Força da demanda',
      headline: `<strong>${interestSnap.headline}</strong> — ${interestSnap.text}.`,
      text: interestSnap.score >= 7 ? 'Há base consistente para avançar em produto e comunicação.' : interestSnap.score >= 5 ? 'Existe interesse, mas a proposta precisa ganhar precisão comercial.' : 'A proposta ainda enfrenta resistência e precisa de revisão de oferta ou posicionamento.',
      type: interestSnap.tone,
      sources: [map.interest]
    });
  }

  if (p.priceTestBlocks?.length) {
    const mode = document.querySelector('input[name="pt-mode"]:checked')?.value || 'classic';
    const bestBlock = p.priceTestBlocks.map(b => {
      const rows = computePriceTestBlock(b, mode);
      const half = rows.find(r => total && (r.cumulative / total) >= 0.5);
      const top = rows.length ? rows.reduce((a, b2) => b2.cumulative > a.cumulative ? b2 : a, rows[0]) : null;
      return { block: b, rows, half, top };
    }).filter(x => x.rows.length).sort((a, b) => (b.top?.cumulative || 0) - (a.top?.cumulative || 0))[0];
    if (bestBlock?.top) {
      insights.push({
        cat: 'Preço',
        title: 'Sinal de absorção',
        headline: bestBlock.half ? `O patamar de <strong>${fmtMoney(bestBlock.half.price)}</strong> alcança 50% de aceite acumulado.` : `Maior aceite observado em <strong>${fmtMoney(bestBlock.top.price)}</strong>.`,
        text: `Bloco analisado: ${esc(bestBlock.block.product)} ${esc(bestBlock.block.area)}m². Use esse intervalo como referência inicial para calibrar tabela e comunicação de valor.`,
        type: 'success',
        sources: bestBlock.block.columns.map(c => c.col)
      });
    }
  } else if (map.price) {
    const top = getProcessedGroups(map.price, 1)[0];
    if (top) {
      insights.push({
        cat: 'Preço declarado',
        title: 'Faixa mais mencionada',
        headline: `<strong>${esc(top.finalLabel || top.label)}</strong> aparece com maior recorrência.`,
        text: 'Sem bloco formal de teste de preço, essa leitura deve ser usada como sinal preliminar de ticket percebido.',
        type: 'warn',
        sources: [map.price]
      });
    }
  }

  if (map.positives) {
    const top3 = getProcessedGroups(map.positives, 3);
    if (top3.length) {
      const pc = p.processedColumns[map.positives];
      insights.push({
        cat: 'Atributos valorizados',
        title: 'O que mais puxa interesse',
        headline: top3.map(g => `<strong>${esc(g.finalLabel || g.label)}</strong>`).join(' · '),
        text: `Esses atributos concentram as maiores citações positivas e devem aparecer com prioridade no material comercial. ${top3.map(g => `${esc(g.finalLabel || g.label)} (${fmtShare(g.count, pc.totalValid || 1)})`).join(' · ')}.`,
        type: 'success',
        sources: [map.positives, map.leisure, map.finishing]
      });
    }
  }

  if (map.negatives) {
    const top3 = getProcessedGroups(map.negatives, 3);
    if (top3.length) {
      const pc = p.processedColumns[map.negatives];
      insights.push({
        cat: 'Objeções',
        title: 'Principais travas',
        headline: top3.map(g => `<strong>${esc(g.finalLabel || g.label)}</strong>`).join(' · '),
        text: `Esses pontos concentram as barreiras mais citadas pela base. Priorize ajustes de produto, preço ou argumentação comercial para reduzir atrito. ${top3.map(g => `${esc(g.finalLabel || g.label)} (${fmtShare(g.count, pc.totalValid || 1)})`).join(' · ')}.`,
        type: 'warn',
        sources: [map.negatives]
      });
    }
  }

  if (map.timing || map.payment) {
    const timingTop = map.timing ? getProcessedGroups(map.timing, 1)[0] : null;
    const payTop = map.payment ? getProcessedGroups(map.payment, 2) : [];
    insights.push({
      cat: 'Condição comercial',
      title: 'Janela e formato de compra',
      headline: `${timingTop ? `<strong>${esc(timingTop.finalLabel || timingTop.label)}</strong>` : 'Sem janela clara'}${payTop.length ? ` · pagamento preferido em <strong>${esc(payTop[0].finalLabel || payTop[0].label)}</strong>` : ''}.`,
      text: 'Essa leitura ajuda a calibrar campanha, abordagem comercial e desenho das condições de entrada e financiamento.',
      type: 'accent',
      sources: [map.timing, map.payment, map.entry, map.installment]
    });
  }

  Object.entries(p.processedColumns).forEach(([col, pc]) => {
    const groups = (pc.groups || []).filter(g => !g.ignored);
    if (groups.length > 1 && pc.totalValid) {
      const topPct = (groups[0].count / pc.totalValid) * 100;
      if (topPct >= 80) {
        insights.push({
          cat: 'Alerta metodológico',
          title: 'Resposta excessivamente concentrada',
          headline: `Em <strong>${esc(col)}</strong>, uma única resposta representa ${fmtPct(topPct)} da base.`,
          text: 'Isso pode indicar baixa diversidade de respostas, alternativa dominante demais ou necessidade de revisar a formulação da pergunta.',
          type: 'warn',
          sources: [col]
        });
      }
    }
  });

  const html = `
    <div class="reading-layout">
      <div class="reading-hero card">
        <div>
          <div class="reading-hero-kicker">Resumo executivo</div>
          <div class="reading-hero-title">${heroPieces.length ? heroPieces.join(' · ') : 'Leitura gerada a partir das colunas tratadas da pesquisa.'}</div>
          <div class="reading-hero-text">Abaixo estão os principais sinais do mercado, com foco em perfil, interesse, preço, atributos valorizados e barreiras.</div>
        </div>
      </div>
      <div class="reading-summary-grid">
        ${summaryCards.map(card => `<div class="reading-summary-card ${card.tone || ''}"><div class="reading-summary-label">${esc(String(card.label))}</div><div class="reading-summary-value">${card.value}</div><div class="reading-summary-note">${esc(String(card.note || ''))}</div></div>`).join('')}
      </div>
      <div class="reading-section-title">Insights objetivos</div>
      <div class="reading-grid">
        ${insights.length ? insights.map(buildInsightCard).join('') : '<div class="alert alert-info">Não foi possível gerar insights com a base atual.</div>'}
      </div>
    </div>`;
  document.getElementById('reading-container').innerHTML = html;
}
