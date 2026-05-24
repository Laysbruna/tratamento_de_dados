// IMPORTAÇÃO — CSV / XLSX / PASTE com parser robusto
// ════════════════════════════════════════════════════════════════

function switchImportTab(idx, el) {
  document.querySelectorAll('.import-tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  document.querySelectorAll('.import-tab-panel').forEach((p, i) => p.classList.toggle('hidden', i !== idx));
  document.querySelectorAll('.import-tab-panel').forEach((p, i) => p.classList.toggle('active', i === idx));
}

function onDragOver(e) { e.preventDefault(); document.getElementById('drop-zone').classList.add('drag-over'); }
function onDragLeave(e) { document.getElementById('drop-zone').classList.remove('drag-over'); }
function onDrop(e) { e.preventDefault(); document.getElementById('drop-zone').classList.remove('drag-over'); const f = e.dataTransfer.files[0]; if (f) readFile(f); }
function handleFileInput(e) { if (e.target.files[0]) readFile(e.target.files[0]); }

function readFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'csv') readCSVFile(file);
  else if (['xlsx','xls','xlsm'].includes(ext)) readXLSXFile(file);
  else toast('Formato não suportado. Use CSV, XLSX ou XLSM.', 'error');
}

// PARSER CSV ROBUSTO ─────────────────────────────────────────────
function parseCsvLine(line, sep) {
  const out = [];
  let cur = '', inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') { inQuote = false; }
      else { cur += ch; }
    } else {
      if (ch === '"') inQuote = true;
      else if (ch === sep) { out.push(cur); cur = ''; }
      else { cur += ch; }
    }
  }
  out.push(cur);
  return out.map(c => c.trim());
}

// Parser CSV multi-linha (suporta quebra dentro de aspas)
function parseCsvFull(text, sep) {
  const rows = [];
  let cur = '', row = [], inQuote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuote) {
      if (ch === '"' && text[i+1] === '"') { cur += '"'; i++; }
      else if (ch === '"') { inQuote = false; }
      else { cur += ch; }
    } else {
      if (ch === '"') inQuote = true;
      else if (ch === sep) { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (ch === '\r') { /* ignore */ }
      else { cur += ch; }
    }
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(v => v));
}

function readCsvWithEncodingDetection(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.onload = () => {
      try {
        const buf = reader.result;
        const bytes = new Uint8Array(buf);
        // Remoção de BOM (UTF-8 EF BB BF)
        let start = 0;
        if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) start = 3;
        let text;
        let encoding = 'UTF-8';
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(start));
        } catch (e) {
          text = new TextDecoder('windows-1252').decode(bytes.subarray(start));
          encoding = 'Windows-1252';
        }
        // Heurística de mojibake típico de Excel BR salvo como UTF-8 incorretamente
        const mojibake = (text.match(/Ã[£§µ¡©³º­¨¬ª®]|�/g) || []).length;
        if (encoding === 'UTF-8' && mojibake > 5) {
          text = new TextDecoder('windows-1252').decode(bytes.subarray(start));
          encoding = 'Windows-1252 (auto-corrigido)';
        }
        if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
        if (STATE.project) STATE.project.encoding = encoding;
        resolve({ text, encoding });
      } catch (err) { reject(err); }
    };
    reader.readAsArrayBuffer(file);
  });
}

function readCSVFile(file) {
  showLoading('Lendo CSV...');
  readCsvWithEncodingDetection(file).then(({ text, encoding }) => {
    // Detectar separador na primeira linha não-vazia
    const firstLine = text.split(/\r?\n/).find(l => l.trim());
    const candidates = [
      { c: '\t', n: (firstLine?.match(/\t/g) || []).length },
      { c: ';', n: (firstLine?.match(/;/g) || []).length },
      { c: ',', n: (firstLine?.match(/,/g) || []).length },
      { c: '|', n: (firstLine?.match(/\|/g) || []).length }
    ].sort((a, b) => b.n - a.n);
    const sep = candidates[0].n > 0 ? candidates[0].c : ',';
    const matrix = parseCsvFull(text, sep);
    hideLoading();
    if (!matrix.length) { toast('CSV vazio ou ilegível.', 'error'); return; }
    parseTabular(matrix, { source: 'csv', encoding, separator: sep });
    toast(`CSV lido: ${matrix.length} linhas · separador "${sep === '\t' ? 'TAB' : sep}" · ${encoding}`, 'success');
  }).catch(err => { hideLoading(); toast('Erro: ' + err.message, 'error'); });
}

function readXLSXFile(file) {
  showLoading('Lendo XLSX...');
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const wb = XLSX.read(e.target.result, { type: 'binary' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
      hideLoading();
      parseTabular(matrix, { source: 'xlsx', sheet: wb.SheetNames[0] });
      toast(`XLSX lido: ${matrix.length} linhas · planilha "${wb.SheetNames[0]}"`, 'success');
    } catch (err) { hideLoading(); toast('Erro ao ler XLSX: ' + err.message, 'error'); }
  };
  reader.readAsBinaryString(file);
}

function processPaste() {
  const raw = document.getElementById('paste-input').value.trim();
  if (!raw) { toast('Cole os dados primeiro.', 'error'); return; }
  const lines = raw.split('\n').map(l => l.replace(/\r$/, ''));
  const first = lines[0] || '';
  const sep = first.includes('\t') ? '\t' : (first.includes(';') ? ';' : (first.includes(',') ? ',' : '\t'));
  const matrix = lines.map(l => parseCsvLine(l, sep));
  parseTabular(matrix, { source: 'paste', separator: sep });
  toast(`Paste processado: ${matrix.length} linhas`, 'success');
}

// PARSE TABULAR ─────────────────────────────────────────────────
function parseTabular(matrix, meta = {}) {
  if (!matrix.length) return;
  const hasHeader = document.getElementById('opt-has-header')?.checked !== false;
  const skipBlank = document.getElementById('opt-skip-blank')?.checked !== false;
  const detectMultiple = document.getElementById('opt-detect-multiple')?.checked !== false;
  const detectPriceTest = document.getElementById('opt-detect-pricetest')?.checked !== false;
  const productType = document.getElementById('opt-product-type')?.value || 'auto';

  // Cria projeto novo
  STATE.project = newProject();
  STATE.project.firstRowIsHeader = hasHeader;
  STATE.project.skipBlank = skipBlank;
  STATE.project.detectMultiple = detectMultiple;
  STATE.project.detectPriceTest = detectPriceTest;
  STATE.project.productType = productType;
  STATE.project.encoding = meta.encoding || 'UTF-8';

  // Determina cabeçalhos
  let headers, dataMatrix;
  if (hasHeader) {
    headers = matrix[0].map((h, i) => {
      const t = (h ?? '').toString().trim();
      return t || `Coluna ${i + 1}`;
    });
    dataMatrix = matrix.slice(1);
  } else {
    headers = matrix[0].map((_, i) => `Coluna ${i + 1}`);
    dataMatrix = matrix;
  }

  // Trata duplicidade de cabeçalho — agrega contagem por nome
  const headerCounts = {};
  const headerIdxs = {};
  headers.forEach((h, i) => {
    const k = h;
    if (!headerCounts[k]) { headerCounts[k] = 1; headerIdxs[k] = [i]; }
    else { headerCounts[k]++; headerIdxs[k].push(i); }
  });

  // Renomeia duplicatas para garantir unicidade visual mas guarda info do grupo
  const finalHeaders = [];
  const headerGroups = {};   // { groupName: [originalIndexes] }
  Object.entries(headerCounts).forEach(([name, n]) => {
    if (n === 1) {
      finalHeaders[headerIdxs[name][0]] = name;
    } else {
      // Detectar padrão "_M1", "_M2" no nome
      headerIdxs[name].forEach((origIdx, k) => {
        finalHeaders[origIdx] = `${name} (${k + 1})`;
      });
      headerGroups[name] = headerIdxs[name];
    }
  });

  // Constrói linhas com células detalhadas
  const rows = [];
  let inconsistent = 0;
  dataMatrix.forEach((row, rIdx) => {
    if (row.length !== headers.length) inconsistent++;
    const cells = {};
    let hasAnyValue = false;
    finalHeaders.forEach((h, i) => {
      const original = (row[i] !== undefined && row[i] !== null) ? String(row[i]).trim() : '';
      if (original) hasAnyValue = true;
      cells[h] = {
        original,
        normalized: normalize(original),
        valueAfterRules: original,
        finalValue: original,
        isBlank: isBlankOrInvalidResponse(original),
        isIgnored: false,
        wasSplit: false,
        splitParts: null,
        groupId: null,
        groupLabel: null,
        appliedRules: []
      };
    });
    if (hasAnyValue || !skipBlank) {
      rows.push({ rowId: 'r_' + rIdx, cells });
    }
  });

  STATE.project.headers = finalHeaders;
  STATE.project.originalDataset = dataMatrix.map(r => r.slice());
  STATE.project.normalizedDataset = rows;
  STATE.project.selectedCols = [...finalHeaders];

  // Classifica automaticamente
  classifyColumns();

  // Detecta múltipla escolha desnormalizada (colunas com mesmo nome base)
  STATE.project.multipleGroups = [];
  if (detectMultiple) {
    Object.entries(headerGroups).forEach(([baseName, idxs]) => {
      if (idxs.length >= 2) {
        STATE.project.multipleGroups.push({
          baseName,
          columnNames: idxs.map(i => finalHeaders[i]),
          mergedName: baseName + ' [Múltipla]',
          autoDetected: true
        });
      }
    });
    // Detecção adicional via sufixo _M1.._M9
    detectMultipleBySuffix();
  }

  // Detecta blocos de teste de preço
  STATE.project.priceTestBlocks = [];
  if (detectPriceTest) detectPriceTestBlocks();

  // Detecta tipo de produto
  if (productType === 'auto') STATE.project.productType = autoDetectProductType();

  refreshUI();
  addHistory('import', 'Base importada', `${rows.length} linhas × ${finalHeaders.length} colunas · ${meta.source || ''} · ${meta.encoding || ''}`);

  if (inconsistent) toast(`⚠️ ${inconsistent} linha(s) com nº de células divergente do cabeçalho`, 'info');

  nav('preview');
}

function detectMultipleBySuffix() {
  const headers = STATE.project.headers;
  const groups = {};
  headers.forEach(h => {
    const m = h.match(/^(.+?)_M\d+$/i) || h.match(/^(.+?)\s*-\s*M\d+$/i);
    if (m) {
      const base = m[1].trim();
      if (!groups[base]) groups[base] = [];
      groups[base].push(h);
    }
  });
  Object.entries(groups).forEach(([base, cols]) => {
    if (cols.length >= 2) {
      STATE.project.multipleGroups.push({
        baseName: base,
        columnNames: cols,
        mergedName: base + ' [Múltipla]',
        autoDetected: true,
        suffixPattern: '_M'
      });
    }
  });
}

// CLASSIFICAÇÃO AUTOMÁTICA DE COLUNAS ─────────────────────────
function classifyColumns() {
  const p = STATE.project;
  const prevMetadata = p.columnsMetadata || {};
  p.columnsMetadata = {};
  p.headers.forEach(h => {
    const vals = p.normalizedDataset.map(r => r.cells[h]?.original).filter(v => v && !isBlankOrInvalidResponse(v));
    const tipo = detectColumnType(h, vals);
    const prev = prevMetadata[h] || {};
    const keepManualType = prev.typeOrigin === 'manual' && prev.type;
    p.columnsMetadata[h] = {
      id: h,
      name: h,
      type: keepManualType ? prev.type : tipo.type,
      unit: keepManualType ? (prev.unit ?? tipo.unit) : tipo.unit,
      typeOrigin: keepManualType ? 'manual' : tipo.origin,
      autoType: tipo.type,
      autoUnit: tipo.unit,
      autoTypeOrigin: tipo.origin,
      sampleValues: vals.slice(0, 5)
    };
  });
}


function detectColumnType(colName, values) {
  const nname = normalize(colName);

  // Pelo nome — ordem importa para evitar falsos positivos
  if (/bairro|cidade|municipio|município|estado|uf|cep|regiao|região|localidade|onde mora|mora|reside|residencia|residência|endereco|endereço|origem/.test(nname)) return { type: 'categorical', unit: '', origin: 'name' };
  if (/sexo|genero|gênero|estado civil|profissao|profissão|ocupacao|ocupação|escolaridade|classe social|condicao|condição/.test(nname)) return { type: 'categorical', unit: '', origin: 'name' };
  if (/idade|faixa etaria|faixa etária|quantos anos|idade do respondente/.test(nname)) return { type: 'age', unit: 'anos', origin: 'name' };
  if (/renda|salario|salário|faixa de renda|renda familiar/.test(nname)) return { type: 'money', unit: 'R$', origin: 'name' };
  if (/preco|preço|valor|sinal|entrada|parcela|condominio|condomínio|aluguel|financiamento|balao|balão|taxa|pagaria/.test(nname)) return { type: 'money', unit: 'R$', origin: 'name' };
  if (/m²|m2|metros|metragem|tamanho|área|area|terreno/.test(nname)) return { type: 'area', unit: 'm²', origin: 'name' };
  if (/escala|nota|grau|importancia|importância|satisfacao|satisfação|avaliacao|avaliação/.test(nname)) return { type: 'scale', unit: 'nota', origin: 'name' };
  if (/positiv|negativ|motivo|atributos|servic|serviç|fator|gostou|sente falta|finalidade|preferencia|preferência|opiniao|opinião|comentario|comentário|justifique|por que/.test(nname)) return { type: 'open', unit: '', origin: 'name' };
  if (/^compraria|^pagaria|^aceitaria|considera justo/.test(nname) || /compraria.*por\s*r\$/.test(nname.toLowerCase())) return { type: 'pricetest', unit: '', origin: 'name' };

  // Pelos valores (heurística)
  if (!values.length) return { type: 'unknown', unit: '', origin: 'empty' };
  const valids = values.slice(0, 120).map(v => String(v).trim()).filter(Boolean);
  let yesNoCount = 0, numCount = 0, moneyCount = 0, ageCount = 0, areaCount = 0, openLong = 0, locationLike = 0, shortText = 0;
  valids.forEach(v => {
    const nv = normalize(v);
    if (['sim','nao','não','yes','no'].includes(nv)) yesNoCount++;
    if (/r\$|mil|\.000/i.test(v) || /\d{3,}/.test(v.replace(/\D/g,''))) moneyCount++;
    if (/\d{1,2}\s*anos?|\d{1,2}\s*a\s*\d{1,2}/i.test(v)) ageCount++;
    if (/m²|m2|metros?/i.test(v)) areaCount++;
    if (/^-?\d+([.,]\d+)?$/.test(v)) numCount++;
    if (v.length > 35) openLong++;
    if (!/\d/.test(v) && /^[A-Za-zÀ-ÿ'`´^~çÇ\-\s]{3,45}$/.test(v)) locationLike++;
    if (!/\d/.test(v) && v.split(/\s+/).filter(Boolean).length <= 4) shortText++;
  });
  const n = valids.length || 1;
  if (yesNoCount / n > 0.6) return { type: 'binary', unit: '', origin: 'values' };
  if (moneyCount / n > 0.4) return { type: 'money', unit: 'R$', origin: 'values' };
  if (areaCount / n > 0.3) return { type: 'area', unit: 'm²', origin: 'values' };
  if (ageCount / n > 0.35 && locationLike / n < 0.35) return { type: 'age', unit: 'anos', origin: 'values' };
  if (numCount / n > 0.7) {
    const nums = valids.map(v => parseFloat(v.replace(',', '.'))).filter(x => !isNaN(x));
    const mx = nums.length ? Math.max(...nums) : 0;
    if (mx <= 10 && nums.every(x => x >= 0)) return { type: 'scale', unit: 'nota', origin: 'values' };
    return { type: 'numeric', unit: '', origin: 'values' };
  }
  if ((locationLike / n > 0.55 && shortText / n > 0.55) || (openLong / n < 0.25 && new Set(valids.map(v => normalize(v))).size / n < 0.75)) return { type: 'categorical', unit: '', origin: 'values' };
  if (openLong / n > 0.35) return { type: 'open', unit: '', origin: 'values' };
  return { type: 'categorical', unit: '', origin: 'fallback' };
}

function autoDetectProductType() {
  const headers = STATE.project.headers.map(h => normalize(h)).join(' | ');
  if (/lote/.test(headers) && /condomin/.test(headers)) return 'lote-condominio';
  if (/lote/.test(headers)) return 'lote';
  if (/apartamento|prédio|predio|empreendimento.*apto/.test(headers)) return 'apartamento';
  if (/casa/.test(headers)) return 'casa';
  return 'misto';
}

// ════════════════════════════════════════════════════════════════
