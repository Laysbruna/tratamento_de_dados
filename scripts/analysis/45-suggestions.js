// ─── SUGESTÕES DE PRODUTO ───────────────────────────────
function generateSuggestions() {
  const p = STATE.project;
  if (!p?.processedColumns || !Object.keys(p.processedColumns).length) {
    document.getElementById('suggestions-container').innerHTML = '<div class="alert alert-info">Processe a base primeiro.</div>'; return;
  }
  const map = buildMarketAnalysisMap();
  const top1 = col => col ? getProcessedGroups(col, 1)[0] : null;
  const top3 = col => col ? getProcessedGroups(col, 3) : [];
  const productType = p.productType;
  const isLote = ['lote','lote-condominio'].includes(productType);
  const cards = [];

  const baseSpecs = [];
  if (map.size && top1(map.size)) baseSpecs.push(`${isLote ? 'Lote' : 'Metragem'}: <strong>${esc(top1(map.size).finalLabel || top1(map.size).label)}</strong>`);
  if (!isLote && map.bedrooms && top1(map.bedrooms)) baseSpecs.push(`Dormitórios: <strong>${esc(top1(map.bedrooms).finalLabel || top1(map.bedrooms).label)}</strong>`);
  if (!isLote && map.suites && top1(map.suites)) baseSpecs.push(`Suítes: <strong>${esc(top1(map.suites).finalLabel || top1(map.suites).label)}</strong>`);
  if (!isLote && map.garage && top1(map.garage)) baseSpecs.push(`Vagas: <strong>${esc(top1(map.garage).finalLabel || top1(map.garage).label)}</strong>`);
  if (baseSpecs.length) {
    cards.push({
      title: 'Configuração-base do produto',
      headline: baseSpecs.join(' · '),
      text: 'Essa é a configuração mais aderente ao núcleo dominante da pesquisa e deve ser tratada como ponto de partida do mix.',
      sources: [map.size, map.bedrooms, map.suites, map.garage],
      tone: 'success'
    });
  }

  const commercial = [];
  if (map.price && top1(map.price)) commercial.push(`Preço: <strong>${esc(top1(map.price).finalLabel || top1(map.price).label)}</strong>`);
  if (map.entry && top1(map.entry)) commercial.push(`Entrada: <strong>${esc(top1(map.entry).finalLabel || top1(map.entry).label)}</strong>`);
  if (map.installment && top1(map.installment)) commercial.push(`Parcela: <strong>${esc(top1(map.installment).finalLabel || top1(map.installment).label)}</strong>`);
  if (map.condo && top1(map.condo)) commercial.push(`Condomínio: <strong>${esc(top1(map.condo).finalLabel || top1(map.condo).label)}</strong>`);
  if (p.priceTestBlocks?.length) {
    const mode = document.querySelector('input[name="pt-mode"]:checked')?.value || 'classic';
    const firstBlock = p.priceTestBlocks[0];
    const rows = computePriceTestBlock(firstBlock, mode);
    const half = rows.find(r => p.normalizedDataset.length && (r.cumulative / p.normalizedDataset.length) >= 0.5);
    if (half) commercial.unshift(`Ponto de equilíbrio do teste: <strong>${fmtMoney(half.price)}</strong>`);
  }
  if (commercial.length) {
    cards.push({
      title: 'Faixa comercial recomendada',
      headline: commercial.join(' · '),
      text: 'Use essa combinação como referência inicial de tabela e condição comercial. Ajustes finos dependem do cruzamento final entre renda, intenção e elasticidade de preço.',
      sources: [map.price, map.entry, map.installment, map.condo, ...(p.priceTestBlocks?.[0]?.columns || []).map(c => c.col)],
      tone: 'accent'
    });
  }

  const audience = [];
  if (map.age && top1(map.age)) audience.push(`${esc(top1(map.age).finalLabel || top1(map.age).label)}`);
  if (map.income && top1(map.income)) audience.push(`Renda ${esc(top1(map.income).finalLabel || top1(map.income).label)}`);
  if ((map.neighborhood || map.city) && top1(map.neighborhood || map.city)) audience.push(`Origem ${esc(top1(map.neighborhood || map.city).finalLabel || top1(map.neighborhood || map.city).label)}`);
  if (audience.length) {
    cards.push({
      title: 'Público prioritário',
      headline: audience.map(v => `<strong>${v}</strong>`).join(' · '),
      text: 'Esse é o cluster com maior aderência observada. Campanha, abordagem comercial e segmentação de mídia devem começar por esse público.',
      sources: [map.age, map.income, map.neighborhood, map.city],
      tone: 'success'
    });
  }

  const features = [...top3(map.positives), ...top3(map.leisure), ...top3(map.finishing)].slice(0, 4);
  if (features.length) {
    cards.push({
      title: 'Diferenciais que devem aparecer na oferta',
      headline: features.map(g => `<strong>${esc(g.finalLabel || g.label)}</strong>`).join(' · '),
      text: 'São os atributos com maior poder de atração percebido na pesquisa. Eles devem aparecer tanto no conceito do produto quanto na comunicação.',
      sources: [map.positives, map.leisure, map.finishing],
      tone: 'success'
    });
  }

  const risks = top3(map.negatives);
  if (risks.length) {
    cards.push({
      title: 'Pontos de atenção antes do lançamento',
      headline: risks.map(g => `<strong>${esc(g.finalLabel || g.label)}</strong>`).join(' · '),
      text: 'Esses itens concentram as objeções mais recorrentes. Se não forem tratados, tendem a reduzir conversão, absorção e percepção de valor.',
      sources: [map.negatives],
      tone: 'warn'
    });
  }

  const paymentTop = top1(map.payment);
  const timingTop = top1(map.timing);
  if (paymentTop || timingTop) {
    cards.push({
      title: 'Ajuste de abordagem comercial',
      headline: `${timingTop ? `Janela: <strong>${esc(timingTop.finalLabel || timingTop.label)}</strong>` : ''}${paymentTop ? `${timingTop ? ' · ' : ''}Pagamento: <strong>${esc(paymentTop.finalLabel || paymentTop.label)}</strong>` : ''}`,
      text: 'A régua comercial deve refletir o momento de compra e o modelo de pagamento preferido apontados pela base.',
      sources: [map.timing, map.payment, map.entry, map.installment],
      tone: 'accent'
    });
  }

  const hero = cards[0]?.headline || 'Sem base suficiente para sintetizar uma recomendação principal.';
  const html = `
    <div class="suggestion-hero card">
      <div class="reading-hero-kicker">Recomendação central</div>
      <div class="reading-hero-title">${hero}</div>
      <div class="reading-hero-text">Sugestões geradas a partir da leitura combinada de perfil, intenção, preço, atributos e objeções da pesquisa.</div>
    </div>
    <div class="suggestion-grid">
      ${cards.length ? cards.map(card => `<div class="suggestion-item ${card.tone || ''}"><div class="suggestion-cat">${esc(card.title)}</div><div class="suggestion-val">${card.headline}</div><div class="suggestion-text">${card.text}</div>${buildSourceChips(card.sources || [])}</div>`).join('') : '<div class="alert alert-info">Não foi possível gerar sugestões com a base atual.</div>'}
    </div>`;
  document.getElementById('suggestions-container').innerHTML = html;
}
