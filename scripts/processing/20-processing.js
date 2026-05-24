// PIPELINE ÚNICO DE PROCESSAMENTO
// ════════════════════════════════════════════════════════════════

/**
 * reprocessAll() — única função autorizada a gerar a versão tratada da base.
 * Fluxo: baseOriginal → normalização → blanks → regras permanentes →
 *        regras manuais → split → agrupamento auto → manual → numérico →
 *        resultados → pivot → gráficos → leitura → score → sugestões
 */
function reprocessAll(opts = {}) {
  const silent = opts.silent === true;
  if (!STATE.project || !STATE.project.normalizedDataset.length) {
    if (!silent) toast('Importe uma base primeiro.', 'error');
    return;
  }
  STATE._reprocessing = true;
  STATE._rerunAfterReprocess = false;
  if (typeof updateAutoProcessStatus === 'function') updateAutoProcessStatus(silent ? 'running' : 'running');
  if (!silent) showLoading('Reprocessando todo o pipeline...');
  setTimeout(() => {
    try {
      const p = STATE.project;
      if (p.headers?.length) classifyColumns();
      // Restaurar célula a um estado limpo (sem perder original)
      p.normalizedDataset.forEach(r => {
        Object.values(r.cells).forEach(c => {
          c.valueAfterRules = c.original;
          c.finalValue = c.original;
          c.isIgnored = c.isBlank;
          c.appliedRules = [];
          c.wasSplit = false;
          c.splitParts = null;
          c.groupId = null;
          c.groupLabel = null;
        });
      });

      // 1) Aplicar regras permanentes (do projeto + globais)
      const permRules = [...p.permanentRules, ...STATE.globalRules];
      applyRulesAndRegroup(p.normalizedDataset, permRules, p.manualRules, p.manualGroups);

      // 2) Determinar colunas a processar
      const cols = p.selectedCols.length ? p.selectedCols : p.headers;

      // 3) Processar cada coluna
      p.processedColumns = {};
      cols.forEach(col => {
        const meta = p.columnsMetadata[col] || { type: 'open' };
        const filters = p.treatmentFilters;
        // Tratamentos especializados por tipo, se filtro ativo
        if ((meta.type === 'money') && filters.has('money')) {
          p.processedColumns[col] = processMoneyColumn(col);
        } else if ((meta.type === 'age') && filters.has('age')) {
          p.processedColumns[col] = processAgeColumn(col);
        } else if (meta.type === 'area') {
          p.processedColumns[col] = processAreaColumn(col);
        } else if (meta.type === 'scale' || meta.type === 'numeric') {
          p.processedColumns[col] = processScaleColumn(col);
        } else if (filters.has('quantify') || filters.has('split') || filters.has('fuzzy') || filters.has('blanks')) {
          p.processedColumns[col] = processGenericColumn(col);
        } else {
          // Default mínimo (categórico)
          p.processedColumns[col] = processGenericColumn(col, { defaults: true });
        }
      });

      // 4) Agrupamento numérico configurável (sobrescreve grupos para colunas configuradas)
      Object.entries(p.groupingSettings).forEach(([col, cfg]) => {
        if (p.processedColumns[col]) {
          p.processedColumns[col] = applyNumericGrouping(col, cfg);
        }
      });

      // 5) Fuzzy grouping (se filtro ativo) — gera sugestões
      if (p.treatmentFilters.has('fuzzy')) {
        runFuzzyGrouping(cols);
      } else {
        p.fuzzyGroups = [];
      }

      // 6) Aplicar grupos manuais já aprovados
      applyManualGroups();

      // 7) Re-merge por valor final
      autoMergeByFinalValue();

      // 7b) Reaplicar colunas travadas (Etapa 3)
      if (typeof applyLockedColumns === 'function') applyLockedColumns();

      // 8) Atualizar UI da tela atual
      const page = STATE.currentPage;
      refreshUI();
      if (page === 'results') renderResults();
      else if (page === 'review') renderReview();
      else if (page === 'editor') { refreshEditorSelect(); loadEditorCol(); }
      else if (page === 'pivot') refreshPivotSelects();
      else if (page === 'charts') { refreshChartSelect(); updateChart(); }
      else if (page === 'reading') generateReading();
      else if (page === 'score') calcScore();
      else if (page === 'suggestions') generateSuggestions();
      else if (page === 'quality') analyzeQuality();
      else if (page === 'pricetest') renderPriceTest();
      else if (page === 'rules') renderRulesList();
      else if (page === 'grouping') refreshGroupingPage();
      else if (page === 'preview') renderPreviewTable();

      const rerun = STATE._rerunAfterReprocess === true;
      STATE._reprocessing = false;
      if (typeof renderProgress === 'function') renderProgress();
      if (rerun) {
        STATE._rerunAfterReprocess = false;
        if (typeof updateAutoProcessStatus === 'function') updateAutoProcessStatus('pending', 'Nova alteração detectada durante o processamento · recalculando.');
        clearTimeout(STATE._autoTimer);
        STATE._autoTimer = setTimeout(() => reprocessAll({ silent: true, reason: 'auto-rerun' }), 250);
        hideLoading();
        return;
      }
      markNeedsReprocessing(false);
      STATE._lastAutoProcessedAt = new Date().toISOString();
      saveToStorage();
      hideLoading();
      if (!silent) {
        toast(`Pipeline executado · ${cols.length} colunas tratadas`, 'success');
        addHistory('reprocess', 'Pipeline executado', `${cols.length} colunas · ${[...p.treatmentFilters].join(', ') || 'default'}`);
      }
    } catch (e) {
      STATE._reprocessing = false;
      if (typeof updateAutoProcessStatus === 'function') updateAutoProcessStatus('off', 'Erro no auto-processamento · revise o console e tente novamente.');
      hideLoading();
      console.error(e);
      toast('Erro no pipeline: ' + e.message, 'error');
    }
  }, 60);
}

/**
 * applyRulesAndRegroup — aplica regras permanentes e manuais nas células.
 */
function applyRulesAndRegroup(rows, permRules, manualRules, manualGroups) {
  const allRules = [...permRules, ...manualRules];
  if (!allRules.length) return;
  rows.forEach(r => {
    Object.entries(r.cells).forEach(([col, c]) => {
      if (c.isBlank) return;
      const labelN = normalize(c.original);
      allRules.forEach(rule => {
        const inScope = (rule.scope === 'global') ||
                        (rule.scope === 'project') ||
                        (rule.scope === 'column' && rule.columnNames?.includes(col)) ||
                        (rule.scope === 'multi' && rule.columnNames?.includes(col));
        if (!inScope) return;
        const fromN = rule.fromNormalized || normalize(rule.from);
        if (labelN === fromN) {
          if (rule.action === 'ignore') {
            c.isIgnored = true;
            c.appliedRules.push(rule.ruleId);
          } else {
            c.valueAfterRules = rule.to;
            c.finalValue = rule.to;
            c.appliedRules.push(rule.ruleId);
          }
        }
      });
    });
  });
}

/**
 * processGenericColumn — para colunas categóricas / abertas / binárias.
 */
function processGenericColumn(colName, opts = {}) {
  const p = STATE.project;
  const filters = p.treatmentFilters;
  const doSplit = filters.has('split');
  const doIgnoreBlanks = filters.has('blanks') || opts.defaults;
  const splitMode = document.querySelector('input[name="split-mode"]:checked')?.value || 'all';
  const dontKnowMode = document.querySelector('input[name="dontknow-mode"]:checked')?.value || 'keep';

  const itemMap = {};
  const ignored = [];
  let totalValid = 0;
  let totalDontKnow = 0;

  p.normalizedDataset.forEach((r, rIdx) => {
    const cell = r.cells[colName];
    if (!cell) return;
    if (cell.isBlank || cell.isIgnored) { ignored.push(cell.original); return; }
    const val = cell.finalValue || cell.valueAfterRules || cell.original;

    // Tratamento de "Não sei"
    const nv = normalize(val);
    if (/^(nao sei|não sei|nao soube responder|não soube responder)$/i.test(nv)) {
      if (dontKnowMode === 'ignore') { ignored.push(val); return; }
      if (dontKnowMode === 'separate') { totalDontKnow++; }
    }

    let items = getSplitPartsForColumn(colName, val, doSplit);
    const seenInRow = new Set();
    let countedOnce = false;

    items.forEach(item => {
      item = item.trim();
      if (isBlankOrInvalidResponse(item)) return;
      const norm = normalize(expandAbbreviations(item));
      const key = norm;
      if (!itemMap[key]) {
        itemMap[key] = {
          key, label: capitalizeFirst(item.trim()),
          finalLabel: capitalizeFirst(item.trim()),
          count: 0, respondents: 0, respondentSet: new Set(),
          variants: new Set(), originals: [], ignored: false, manuallyEdited: false
        };
      }
      itemMap[key].variants.add(item.trim());
      if (itemMap[key].originals.length < 5) itemMap[key].originals.push(cell.original);

      if (splitMode === 'unique' && seenInRow.has(key)) return;
      seenInRow.add(key);
      itemMap[key].count++;
      itemMap[key].respondentSet.add(rIdx);
      if (!countedOnce) { countedOnce = true; }
    });
    if (countedOnce) totalValid++;
  });

  const groups = Object.values(itemMap).map(g => ({
    key: g.key, label: g.label, finalLabel: g.finalLabel,
    count: g.count, respondents: g.respondentSet.size,
    variants: [...g.variants], originals: g.originals,
    ignored: g.ignored, manuallyEdited: g.manuallyEdited
  })).sort((a, b) => b.count - a.count);

  return { col: colName, groups, ignored, totalValid, totalDontKnow };
}

// SPLIT automático seguro.
// Importante: barra (/) e palavra "e" NÃO são separadores globais,
// porque muitas perguntas fechadas usam esses caracteres como parte da categoria:
// "Namora/Noivado", "Separado/Divorciado/Desquitado", "Casado ou União Estável" etc.
// Para esses casos, use o botão "Separar selecionado" e crie uma regra explícita.
function splitMultiple(val, colName = '') {
  if (!val) return [val];
  let parts = String(val)
    .replace(/\r?\n/g, '|||')
    .replace(/[;,]+/g, '|||')
    .split('|||')
    .map(p => p.trim())
    .filter(p => p.length > 0);
  return parts.length ? parts : [val];
}

function shouldAutoSplitColumn(colName) {
  const n = normalize(colName || '');

  // Perguntas fechadas/categóricas: nunca separar automaticamente por texto interno.
  const singleChoiceHints = [
    'estado civil', 'sexo', 'idade', 'renda', 'cidade', 'bairro',
    'voce mora', 'voce trabalha', 'condicao do seu domicilio',
    'tipo de imovel', 'objetivo em adquirir', 'perfil de moradia',
    'perfil de investimento', 'estagio', 'quantas vagas', 'conhece',
    'compraria', 'moraria', 'como avalia', 'avaliacao', 'nota de 1 a 10',
    'valor do aluguel', 'tamanho de lote', 'preco voce pagaria',
    'parcela mensal', 'tempo compraria', 'valor de entrada', 'estado civil'
  ];
  if (singleChoiceHints.some(h => n.includes(h))) return false;

  // Perguntas abertas/múltiplas: pode separar apenas por delimitadores seguros
  // (vírgula, ponto e vírgula e quebra de linha).
  const multiResponseHints = [
    'cite', 'ate 3', 'quais', 'atributos', 'itens', 'fatores', 'diferenciais',
    'pontos positivos', 'pontos negativos', 'servicos', 'servico essencial',
    'gostaria de encontrar', 'sente falta', 'faltou', 'o que', 'por que',
    'qual motivo', 'barreira', 'impeditivo', 'considera mais importante',
    'midias sociais', 'mecanismos', 'levam em consideracao'
  ];
  return multiResponseHints.some(h => n.includes(h));
}


function getSplitPartsForColumn(colName, val, useDefaultSplit) {
  const shouldUseAutoSplit = useDefaultSplit && shouldAutoSplitColumn(colName);
  const baseParts = shouldUseAutoSplit ? splitMultiple(val, colName) : [val];
  const expanded = [];
  baseParts.forEach(part => {
    const customParts = applyStoredSplitRules(colName, part);
    customParts.forEach(p => expanded.push(p));
  });
  return expanded.length ? expanded : baseParts;
}

function applyStoredSplitRules(colName, val) {
  const rules = (STATE.project?.splitRules || []).filter(r => r && r.col === colName);
  if (!rules.length) return [val];
  let parts = [val];
  rules.forEach(rule => {
    const next = [];
    parts.forEach(part => {
      const applied = splitPartByRule(part, rule);
      applied.forEach(p => next.push(p));
    });
    parts = next.length ? next : parts;
  });
  return parts;
}

function splitPartByRule(part, rule) {
  const value = String(part ?? '').trim();
  if (!value) return [];
  if (!splitRuleMatchesValue(rule, value)) return [value];

  if (rule.mode === 'manual') {
    const manualParts = (rule.parts || []).map(p => String(p).trim()).filter(Boolean);
    return manualParts.length >= 2 ? manualParts : [value];
  }

  if (rule.mode === 'delimiters') {
    return splitByCustomDelimiters(value, rule.delimiters || {});
  }

  return [value];
}

function splitRuleMatchesValue(rule, value) {
  const labels = Array.isArray(rule.sourceLabels) ? rule.sourceLabels : [];
  if (!labels.length) return true;
  const n = normalize(value);
  return labels.some(label => normalize(label) === n);
}

function splitByCustomDelimiters(value, delimiters = {}) {
  let s = String(value ?? '');
  if (delimiters.newline) s = s.replace(/\r?\n/g, '|||');
  if (delimiters.e) s = s.replace(/\s+e\s+/gi, '|||');
  if (delimiters.comma) s = s.replace(/,/g, '|||');
  if (delimiters.semicolon) s = s.replace(/;/g, '|||');
  if (delimiters.slash) s = s.replace(/\//g, '|||');
  if (delimiters.plus) s = s.replace(/\+/g, '|||');
  if (delimiters.dot) s = s.replace(/(?<!\d)\.(?!\d)/g, '|||');

  const parts = s.split('|||').map(p => p.trim()).filter(Boolean);
  return parts.length >= 2 ? parts : [value];
}

// ── TRATAMENTO MONETÁRIO ────────────────────────────────────
function parseMoney(val) {
  if (!val) return null;
  const s = String(val).toLowerCase();
  // Detectar intervalo: "5.000 a 9.999", "6 a 6.5 mil", "entre R$ 5000 e R$ 9999"
  const rangeM = s.match(/([\d.,]+)\s*(?:mil|m)?\s*(?:a|até|e)\s*([\d.,]+)\s*(mil|m)?/i);
  if (rangeM) {
    const a = numFromMoney(rangeM[1], rangeM[3] || (s.includes('mil') ? 'mil' : ''));
    const b = numFromMoney(rangeM[2], rangeM[3] || (s.includes('mil') ? 'mil' : ''));
    if (a !== null && b !== null) return { min: Math.min(a, b), max: Math.max(a, b), kind: 'range' };
  }
  // "Acima de R$ 60.000" / "Mais de"
  const aboveM = s.match(/(?:acima|mais)\s+(?:de\s+)?(?:r\$\s*)?([\d.,]+)\s*(mil|m)?/i);
  if (aboveM) { const v = numFromMoney(aboveM[1], aboveM[2]); if (v !== null) return { min: v, max: null, kind: 'above' }; }
  // "Até R$ 300.000"
  const upM = s.match(/(?:até|ate|menos\s+de)\s+(?:r\$\s*)?([\d.,]+)\s*(mil|m)?/i);
  if (upM) { const v = numFromMoney(upM[1], upM[2]); if (v !== null) return { min: 0, max: v, kind: 'up' }; }
  // Valor único
  const singleM = s.match(/([\d.,]+)\s*(mil|m)?/i);
  if (singleM) { const v = numFromMoney(singleM[1], singleM[2]); if (v !== null) return { min: v, max: v, kind: 'single' }; }
  return null;
}
function numFromMoney(numStr, unit) {
  if (!numStr) return null;
  // Tira r$, espaços
  let s = numStr.replace(/[^\d.,]/g, '');
  if (!s) return null;
  // formato 1.234.567,89 ou 1234.56 ou 1234,56
  if (s.indexOf(',') > -1 && s.lastIndexOf(',') > s.lastIndexOf('.')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    // 1.234.567 = 1234567 (separador de milhar)
    if (s.split('.').length > 2) s = s.replace(/\./g, '');
  }
  let v = parseFloat(s);
  if (isNaN(v)) return null;
  if (unit && /^(mil|m)$/i.test(unit)) v *= 1000;
  return v;
}
function fmtMoney(v) {
  if (v === null || v === undefined) return '';
  return 'R$ ' + Math.round(v).toLocaleString('pt-BR');
}


function shouldPreserveOriginalMoneyRanges(numericValues) {
  if (!numericValues.length) return false;
  const explicitKinds = numericValues.filter(v => ['range','up','above'].includes(v.parsed?.kind)).length;
  const explicitLabels = numericValues.filter(v => /de.*(a|até|ate)|entre.*e|acima\s+de|mais\s+de|até/i.test(String(v.original || ''))).length;
  const singles = numericValues.filter(v => v.parsed?.kind === 'single').length;
  return (explicitKinds / numericValues.length >= 0.55 || explicitLabels / numericValues.length >= 0.55) && singles / numericValues.length < 0.45;
}
function preserveMoneyRangeLabels(numericValues) {
  const groups = {};
  numericValues.forEach(({ rIdx, parsed, original }) => {
    const key = `${parsed.kind || 'single'}_${parsed.min ?? ''}_${parsed.max ?? ''}`;
    if (!groups[key]) {
      let label = String(original || '').trim();
      if (!label) {
        if (parsed.kind === 'above') label = `Acima de ${fmtMoney(parsed.min)}`;
        else if (parsed.kind === 'up') label = `Até ${fmtMoney(parsed.max)}`;
        else if (parsed.kind === 'range') label = `${fmtMoney(parsed.min)} a ${fmtMoney(parsed.max)}`;
        else label = fmtMoney(parsed.min);
      }
      groups[key] = {
        key,
        label,
        finalLabel: label,
        count: 0,
        respondentSet: new Set(),
        variants: new Set(),
        originals: [],
        ignored: false,
        manuallyEdited: false,
        orderMin: parsed.min ?? 0,
        orderMax: parsed.max ?? parsed.min ?? 0
      };
    }
    groups[key].count++;
    groups[key].respondentSet.add(rIdx);
    groups[key].variants.add(original);
    if (groups[key].originals.length < 5) groups[key].originals.push(original);
  });
  return Object.values(groups)
    .sort((a, b) => (a.orderMin - b.orderMin) || (a.orderMax - b.orderMax))
    .map(g => ({
      key: g.key,
      label: g.label,
      finalLabel: g.finalLabel,
      count: g.count,
      respondents: g.respondentSet.size,
      variants: [...g.variants],
      originals: g.originals,
      ignored: false,
      manuallyEdited: false
    }));
}
function processMoneyColumn(colName) {
  const p = STATE.project;
  const cfg = p.groupingSettings[colName];
  const itemMap = {};
  const ignored = [];
  let totalValid = 0;
  const numericValues = [];

  p.normalizedDataset.forEach((r, rIdx) => {
    const cell = r.cells[colName];
    if (!cell || cell.isBlank || cell.isIgnored) { if (cell) ignored.push(cell.original); return; }
    const val = cell.finalValue || cell.original;
    const nv = normalize(val);
    if (/^(a vista|à vista|avista|zero|nao sei|não sei|0)$/i.test(nv)) {
      const k = nv;
      if (!itemMap[k]) itemMap[k] = newGroup(capitalizeFirst(val));
      itemMap[k].count++;
      itemMap[k].variants.add(val);
      itemMap[k].respondentSet.add(rIdx);
      totalValid++;
      return;
    }
    const parsed = parseMoney(val);
    if (parsed === null) { ignored.push(val); return; }
    cell.numericValue = parsed.kind === 'single' ? parsed.min : ((parsed.min ?? 0) + (parsed.max ?? parsed.min ?? 0)) / 2;
    numericValues.push({ rIdx, parsed, original: val });
    totalValid++;
  });

  const preserveRanges = shouldPreserveOriginalMoneyRanges(numericValues);
  const groups = preserveRanges ? preserveMoneyRangeLabels(numericValues) : bucketize(numericValues, 'money', cfg);
  Object.values(itemMap).forEach(g => groups.push(simplifyGroup(g)));
  groups.sort((a, b) => {
    if (preserveRanges) return (a.orderMin ?? 0) - (b.orderMin ?? 0);
    return (b.count || 0) - (a.count || 0);
  });
  return { col: colName, groups, ignored, totalValid, type: 'money', cfg: preserveRanges ? null : cfg, preservedOriginalRanges: preserveRanges };
}

function newGroup(label) {
  return { label, finalLabel: label, count: 0, respondentSet: new Set(), variants: new Set(), originals: [], ignored: false };
}
function simplifyGroup(g) {
  return { key: normalize(g.label), label: g.label, finalLabel: g.finalLabel, count: g.count,
           respondents: g.respondentSet.size, variants: [...g.variants], originals: g.originals.slice(0,5),
           ignored: false, manuallyEdited: false };
}

function bucketize(numericValues, unitKind, cfg) {
  if (!numericValues.length) return [];
  const size = cfg?.size && cfg.size > 0 ? Number(cfg.size) :
               (unitKind === 'money' ? 5000 : (unitKind === 'age' ? 10 : (unitKind === 'area' ? 50 : 1)));
  let start = 0;
  if (!cfg || cfg.start === 'auto') {
    start = Math.floor(Math.min(...numericValues.map(n => n.parsed.min)) / size) * size;
  } else if (cfg.start === 'zero') {
    start = 0;
  } else if (cfg.start === 'custom' && cfg.startValue != null) {
    start = Number(cfg.startValue) || 0;
  }
  const buckets = {};
  numericValues.forEach(({ rIdx, parsed, original }) => {
    const v = parsed.kind === 'single' ? parsed.min : (parsed.min + parsed.max) / 2;
    const idx = Math.floor((v - start) / size);
    const bMin = start + idx * size;
    const bMax = bMin + size - 1;
    const key = `${bMin}_${bMax}`;
    if (!buckets[key]) {
      buckets[key] = { key, bMin, bMax, label: bucketLabel(bMin, bMax, unitKind),
                       finalLabel: bucketLabel(bMin, bMax, unitKind),
                       count: 0, respondentSet: new Set(), variants: new Set(), originals: [],
                       ignored: false, manuallyEdited: false };
    }
    buckets[key].count++;
    buckets[key].respondentSet.add(rIdx);
    buckets[key].variants.add(original);
    if (buckets[key].originals.length < 5) buckets[key].originals.push(original);
  });
  return Object.values(buckets).sort((a,b) => a.bMin - b.bMin).map(b => ({
    key: b.key, label: b.label, finalLabel: b.finalLabel, count: b.count,
    respondents: b.respondentSet.size, variants: [...b.variants], originals: b.originals,
    ignored: false, manuallyEdited: false, bMin: b.bMin, bMax: b.bMax
  }));
}
function bucketLabel(min, max, kind) {
  if (kind === 'money') return `${fmtMoney(min)} a ${fmtMoney(max)}`;
  if (kind === 'age') return `${min} a ${max} anos`;
  if (kind === 'area') return `${min} a ${max} m²`;
  if (kind === 'score') return `${min} a ${max}`;
  return `${min} a ${max}`;
}

// ── TRATAMENTO DE IDADE ─────────────────────────────────────
function parseAge(val) {
  if (!val) return null;
  const s = String(val).toLowerCase();
  const range = s.match(/(\d{1,3})\s*a\s*(\d{1,3})/);
  if (range) return { min: +range[1], max: +range[2], kind: 'range' };
  const above = s.match(/(?:acima|mais)\s+(?:de\s+)?(\d{1,3})/);
  if (above) return { min: +above[1], max: null, kind: 'above' };
  const up = s.match(/(?:até|ate)\s+(\d{1,3})/);
  if (up) return { min: 0, max: +up[1], kind: 'up' };
  const single = s.match(/(\d{1,3})\s*anos?/);
  if (single) { const n = +single[1]; if (n < 130) return { min: n, max: n, kind: 'single' }; }
  const just = s.match(/^(\d{1,3})$/);
  if (just) { const n = +just[1]; if (n < 130) return { min: n, max: n, kind: 'single' }; }
  return null;
}
function processAgeColumn(colName) {
  const p = STATE.project;
  const cfg = p.groupingSettings[colName] || { size: 10, start: 'auto', unit: 'age' };
  const ignored = [];
  const numericValues = [];
  const ambiguous = [];
  let totalValid = 0;

  p.normalizedDataset.forEach((r, rIdx) => {
    const cell = r.cells[colName];
    if (!cell || cell.isBlank || cell.isIgnored) { if (cell) ignored.push(cell.original); return; }
    const val = cell.finalValue || cell.original;
    const parsed = parseAge(val);
    if (parsed === null) { ignored.push(val); return; }
    // Detecta faixa que cruza dois buckets configurados — ambíguo
    const size = cfg.size || 10;
    if (parsed.kind === 'range' && Math.floor(parsed.min/size) !== Math.floor(parsed.max/size)) {
      ambiguous.push({ original: val, parsed });
    }
    cell.numericValue = parsed.kind === 'single' ? parsed.min : (parsed.min + parsed.max) / 2;
    numericValues.push({ rIdx, parsed, original: val });
    totalValid++;
  });
  const groups = bucketize(numericValues, 'age', cfg);
  return { col: colName, groups, ignored, totalValid, type: 'age', cfg, ambiguous };
}

// ── TRATAMENTO DE METRAGEM ──────────────────────────────────
function parseArea(val) {
  if (!val) return null;
  const s = String(val).toLowerCase();
  const range = s.match(/(\d+)\s*a\s*(\d+)\s*m/);
  if (range) return { min: +range[1], max: +range[2], kind: 'range' };
  const single = s.match(/(\d{2,5})\s*m/);
  if (single) return { min: +single[1], max: +single[1], kind: 'single' };
  const just = s.match(/^(\d{2,5})$/);
  if (just) { const n = +just[1]; if (n >= 10 && n < 50000) return { min: n, max: n, kind: 'single' }; }
  return null;
}
function processAreaColumn(colName) {
  const p = STATE.project;
  const cfg = p.groupingSettings[colName] || { size: 50, start: 'auto', unit: 'area' };
  const ignored = [];
  const numericValues = [];
  let totalValid = 0;
  p.normalizedDataset.forEach((r, rIdx) => {
    const cell = r.cells[colName];
    if (!cell || cell.isBlank || cell.isIgnored) { if (cell) ignored.push(cell.original); return; }
    const val = cell.finalValue || cell.original;
    const parsed = parseArea(val);
    if (parsed === null) { ignored.push(val); return; }
    cell.numericValue = parsed.kind === 'single' ? parsed.min : (parsed.min + parsed.max) / 2;
    numericValues.push({ rIdx, parsed, original: val });
    totalValid++;
  });
  const groups = bucketize(numericValues, 'area', cfg);
  return { col: colName, groups, ignored, totalValid, type: 'area', cfg };
}

// ── TRATAMENTO DE NOTAS ─────────────────────────────────────
function processScaleColumn(colName) {
  const p = STATE.project;
  const cfg = p.groupingSettings[colName];
  const ignored = [];
  const numericValues = [];
  let totalValid = 0; let sum = 0;
  p.normalizedDataset.forEach((r, rIdx) => {
    const cell = r.cells[colName];
    if (!cell || cell.isBlank || cell.isIgnored) { if (cell) ignored.push(cell.original); return; }
    const val = cell.finalValue || cell.original;
    const m = String(val).replace(',', '.').match(/-?\d+(\.\d+)?/);
    if (!m) { ignored.push(val); return; }
    const n = parseFloat(m[0]);
    if (isNaN(n)) { ignored.push(val); return; }
    cell.numericValue = n;
    sum += n;
    numericValues.push({ rIdx, parsed: { min: n, max: n, kind: 'single' }, original: val });
    totalValid++;
  });
  const groups = cfg ? bucketize(numericValues, 'score', cfg) :
    Object.values(numericValues.reduce((acc, v) => {
      const k = String(v.parsed.min);
      if (!acc[k]) acc[k] = { key:k, label: k, finalLabel: k, count: 0, respondentSet: new Set(), variants: new Set(), originals: [] };
      acc[k].count++; acc[k].respondentSet.add(v.rIdx); acc[k].variants.add(v.original); if (acc[k].originals.length<5) acc[k].originals.push(v.original);
      return acc;
    }, {})).sort((a,b) => parseFloat(a.label) - parseFloat(b.label)).map(g => ({ ...g, respondents: g.respondentSet.size, variants:[...g.variants], ignored:false, manuallyEdited:false }));
  const mean = totalValid ? sum / totalValid : 0;
  return { col: colName, groups, ignored, totalValid, type: 'scale', cfg, mean };
}

function applyNumericGrouping(col, cfg) {
  const meta = STATE.project.columnsMetadata[col];
  if (meta?.type === 'money') return processMoneyColumn(col);
  if (meta?.type === 'age') return processAgeColumn(col);
  if (meta?.type === 'area') return processAreaColumn(col);
  if (meta?.type === 'scale' || meta?.type === 'numeric') return processScaleColumn(col);
  return STATE.project.processedColumns[col];
}

// ── FUZZY GROUPING ─────────────────────────────────────────
function runFuzzyGrouping(cols) {
  const p = STATE.project;
  const sensMap = { low: 0.92, medium: 0.82, high: 0.72 };
  const sens = document.getElementById('fuzzy-sensitivity')?.value || 'medium';
  const threshold = sensMap[sens];
  p.fuzzyGroups = [];

  cols.forEach(col => {
    const meta = p.columnsMetadata[col];
    // NÃO rodar fuzzy em colunas numéricas (idade, dinheiro, metragem, escala)
    if (['money','age','area','scale','numeric'].includes(meta?.type)) return;

    const pc = p.processedColumns[col];
    if (!pc) return;
    const labels = pc.groups.map(g => g.label);
    const grouped = new Array(labels.length).fill(-1);
    const suggestions = [];

    for (let i = 0; i < labels.length; i++) {
      if (grouped[i] !== -1) continue;
      grouped[i] = i;
      const members = [i];
      for (let j = i + 1; j < labels.length; j++) {
        if (grouped[j] !== -1) continue;
        if (areOpposites(labels[i], labels[j])) continue;
        const sim = similarity(labels[i], labels[j]);
        if (sim >= threshold) { grouped[j] = i; members.push(j); }
      }
      if (members.length > 1) {
        const best = members.reduce((a, b) => pc.groups[a].count >= pc.groups[b].count ? a : b);
        suggestions.push({
          col, groupId: `fg_${col}_${i}_${Date.now()}`,
          finalLabel: pc.groups[best].label,
          members: members.map(idx => ({ idx, label: pc.groups[idx].label, count: pc.groups[idx].count })),
          confidence: Math.round(similarity(labels[members[0]], labels[members[1] || members[0]]) * 100),
          status: 'pending'
        });
      }
    }
    p.fuzzyGroups.push(...suggestions);
  });

  const badge = document.getElementById('badge-review');
  const pending = p.fuzzyGroups.filter(g => g.status === 'pending').length;
  if (badge) { badge.style.display = pending ? '' : 'none'; badge.textContent = pending; }
}

// Aplicar grupos manuais armazenados
function applyManualGroups() {
  const p = STATE.project;
  (p.manualGroups || []).forEach(mg => {
    const pc = p.processedColumns[mg.col];
    if (!pc) return;
    let primary = pc.groups.find(g => normalize(g.label) === normalize(mg.targetLabel));
    if (!primary) {
      primary = { key: normalize(mg.targetLabel), label: mg.targetLabel, finalLabel: mg.targetLabel, count: 0,
                  respondents: 0, variants: [], originals: [], ignored: false, manuallyEdited: true };
      pc.groups.push(primary);
    }
    mg.memberLabels.forEach(ml => {
      const g = pc.groups.find(g => normalize(g.label) === normalize(ml) && g !== primary);
      if (g && !g.ignored) {
        primary.count += g.count;
        primary.respondents += g.respondents || 0;
        primary.variants = [...new Set([...primary.variants, ...(g.variants||[])])];
        g.ignored = true;
        g.mergedInto = primary.label;
      }
    });
  });
}

// Re-merge automático por valor final normalizado
function autoMergeByFinalValue() {
  Object.values(STATE.project.processedColumns).forEach(pc => {
    if (!pc?.groups) return;
    const map = new Map();
    pc.groups.forEach(g => {
      if (g.ignored) return;
      const k = normalize(g.finalLabel || g.label);
      if (!map.has(k)) map.set(k, g);
      else {
        const target = map.get(k);
        target.count += g.count;
        target.respondents += g.respondents || 0;
        target.variants = [...new Set([...(target.variants||[]), ...(g.variants||[])])];
        g.ignored = true;
        g.mergedInto = target.label;
      }
    });
    pc.groups.sort((a, b) => (a.ignored ? 1 : 0) - (b.ignored ? 1 : 0) || (b.count - a.count));
  });
}

// ════════════════════════════════════════════════════════════════
