// ─── NAVEGAÇÃO ──────────────────────────────────────────────────
function getPrimaryNavId(page) {
  if (['import','preview','quality'].includes(page)) return 'import';
  if (['columns','filters','rules','grouping'].includes(page)) return 'treat';
  if (['review','editor'].includes(page)) return 'review';
  if (['results','pivot','charts','pricetest','reading','score','suggestions'].includes(page)) return 'results';
  return page;
}

function nav(page) {
  // Aliases do fluxo guiado: a navegação principal tem 4 passos, mas as páginas técnicas continuam existindo.
  const aliases = { treat: 'columns', intelligence: 'results' };
  page = aliases[page] || page;

  // Bloqueio de páginas administrativas para não-admins
  if (['users','audit'].includes(page) && !isCurrentUserAdmin()) {
    toast('Acesso negado: somente Administradores.', 'error'); return;
  }

  STATE.currentPage = page;
  document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
  document.getElementById('nav-' + getPrimaryNavId(page))?.classList.add('active');
  document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
  document.getElementById('page-' + page)?.classList.add('active');
  if (page === 'columns') refreshColChips();
  if (page === 'pivot') refreshPivotSelects();
  if (page === 'charts') { refreshChartSelect(); updateChart(); }
  if (page === 'editor') refreshEditorSelect();
  if (page === 'history') renderHistory();
  if (page === 'rules') renderRulesList();
  if (page === 'grouping') refreshGroupingPage();
  if (page === 'review') renderReview();
  if (page === 'results') renderResults();
  if (page === 'reading') generateReading();
  if (page === 'score') calcScore();
  if (page === 'suggestions') generateSuggestions();
  if (page === 'quality') analyzeQuality();
  if (page === 'pricetest') renderPriceTest();
  if (page === 'preview') renderPreviewTable();
  if (page === 'filters') refreshFilterDropdowns();
  if (page === 'preferences') renderPreferencesList();
  if (page === 'users') renderUsersList();
  if (page === 'audit') renderAuditList();
  if (typeof renderProgress === 'function') renderProgress();
  if (typeof renderHubTabs === 'function') renderHubTabs();
}

// ─── LOADING / TOAST / CONFIRM ──────────────────────────────────
function showLoading(t) { document.getElementById('loading-text').textContent = t || 'Processando...'; document.getElementById('loading-overlay').classList.add('show'); }
function hideLoading() { document.getElementById('loading-overlay').classList.remove('show'); }
function toast(msg, type='info') {
  const c = document.getElementById('toast-container');
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => { t.style.opacity='0'; setTimeout(()=>t.remove(),250); }, 4500);
}
let _confirmCb = null;
function confirmDlg(msg, cb) {
  document.getElementById('confirm-body').textContent = msg;
  _confirmCb = cb;
  document.getElementById('confirm-modal').classList.add('show');
}
function closeConfirm(ok) { document.getElementById('confirm-modal').classList.remove('show'); if (ok && _confirmCb) _confirmCb(); _confirmCb = null; }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function capitalizeFirst(s) { s = String(s ?? ''); return s.charAt(0).toUpperCase() + s.slice(1); }
function fmtPct(value) {
  const num = Number(value);
  const safe = Number.isFinite(num) ? num : 0;
  return Math.round(safe).toLocaleString('pt-BR') + '%';
}
function getExactRoundedPercentages(items, total, getCount) {
  const list = Array.isArray(items) ? items : [];
  const counts = list.map((item, index) => {
    const raw = typeof getCount === 'function' ? getCount(item, index) : (item?.count ?? item);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  });
  const informedTotal = Number(total);
  const baseTotal = Number.isFinite(informedTotal) && informedTotal > 0
    ? informedTotal
    : counts.reduce((sum, value) => sum + value, 0);

  if (!list.length || baseTotal <= 0) return list.map(() => 0);

  const rawPercentages = counts.map(count => (count / baseTotal) * 100);
  const rounded = rawPercentages.map(value => Math.floor(value));
  let diff = 100 - rounded.reduce((sum, value) => sum + value, 0);

  const byRemainderDesc = rawPercentages
    .map((value, index) => ({ index, remainder: value - Math.floor(value), count: counts[index] }))
    .sort((a, b) => (b.remainder - a.remainder) || (b.count - a.count) || (a.index - b.index));

  for (let i = 0; diff > 0 && byRemainderDesc.length; i = (i + 1) % byRemainderDesc.length) {
    rounded[byRemainderDesc[i].index] += 1;
    diff -= 1;
  }

  if (diff < 0) {
    const byRemainderAsc = [...byRemainderDesc].sort((a, b) => (a.remainder - b.remainder) || (a.count - b.count) || (b.index - a.index));
    for (let i = 0; diff < 0 && byRemainderAsc.length; i = (i + 1) % byRemainderAsc.length) {
      const idx = byRemainderAsc[i].index;
      if (rounded[idx] > 0) {
        rounded[idx] -= 1;
        diff += 1;
      }
    }
  }

  return rounded;
}
function fmtDecimal(value, digits = 2) {
  const num = Number(value);
  const safe = Number.isFinite(num) ? num : 0;
  return safe.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
function getColumnTypeLabel(type) {
  const labels = {
    unknown: 'Não definida',
    categorical: 'Categórica',
    open: 'Aberta',
    binary: 'Binária',
    money: 'Dinheiro',
    age: 'Idade',
    area: 'Numérica',
    scale: 'Escala',
    numeric: 'Numérica',
    pricetest: 'Numérica'
  };
  return labels[type] || capitalizeFirst(type || 'Não definida');
}
function getColumnTypeOriginLabel(origin) {
  if (origin === 'manual') return 'ajuste manual';
  if (['name','values','fallback','empty'].includes(origin)) return 'detecção automática';
  return origin || 'detecção automática';
}

// ─── BANNER NEEDS REPROCESSING ─────────────────────────────────
function updateAutoProcessStatus(status = 'idle', detail = '') {
  const box = document.getElementById('auto-process-status');
  const text = document.getElementById('auto-process-text');
  if (!box || !text) return;
  box.classList.remove('is-pending', 'is-running', 'is-done', 'is-off');
  box.classList.add('is-' + status);
  const labels = {
    idle: 'Auto-processamento ativo · alterou, atualizou.',
    pending: 'Alteração detectada · atualização automática em instantes.',
    running: 'Auto-processando base e resultados...',
    done: 'Resultados atualizados automaticamente.',
    off: 'Auto-processamento desativado · use Recarregar resultados.'
  };
  text.textContent = detail || labels[status] || labels.idle;
}

function markNeedsReprocessing(flag = true) {
  if (!STATE.project) return;
  STATE.project.needsReprocessing = flag;
  const auto = STATE.autoProcess !== false;
  const el = document.getElementById('reprocess-banner');
  if (el) el.classList.toggle('show', flag && !auto);
  updateAutoProcessStatus(auto ? (flag ? 'pending' : 'done') : 'off');
  if (!flag || !auto) return;
  if (STATE._reprocessing) {
    STATE._rerunAfterReprocess = true;
    return;
  }
  clearTimeout(STATE._autoTimer);
  STATE._autoTimer = setTimeout(() => { if (typeof reprocessAll === 'function') reprocessAll({ silent: true, reason: 'auto' }); }, 450);
}

// ─── NORMALIZAÇÃO ───────────────────────────────────────────────
function normalize(str) {
  if (str === null || str === undefined) return '';
  const key = String(str);
  if (STATE._normCache.has(key)) return STATE._normCache.get(key);
  const out = key
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim()
    .replace(/[.,;:!?'"]/g, '')
    .replace(/\s+/g, ' ');
  if (STATE._normCache.size < 80000) STATE._normCache.set(key, out);
  return out;
}
function isBlankOrInvalidResponse(value) {
  if (value === null || value === undefined) return true;
  const s = String(value).trim();
  if (!s) return true;
  if (/^[\s\-._/\\]+$/.test(s)) return true;
  return INVALID_VALUES.includes(normalize(s));
}
function isInvalid(v) { return isBlankOrInvalidResponse(v); }

function expandAbbreviations(str) {
  let s = String(str || '').toLowerCase();
  Object.entries(STATE.abbrevDict).forEach(([k,v]) => { s = s.split(k).join(v); });
  return s;
}
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  const dp = Array.from({length:m+1}, (_,i) => Array.from({length:n+1}, (_,j) => j===0?i:(i===0?j:0)));
  for (let i=1;i<=m;i++) for (let j=1;j<=n;j++)
    dp[i][j] = a[i-1]===b[j-1] ? dp[i-1][j-1] : 1+Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1]);
  return dp[m][n];
}
function similarity(a, b) {
  const na = normalize(expandAbbreviations(a));
  const nb = normalize(expandAbbreviations(b));
  if (na === nb) return 1;
  const ml = Math.max(na.length, nb.length);
  if (!ml) return 1;
  return 1 - levenshtein(na, nb) / ml;
}
function areOpposites(a, b) {
  const na = normalize(a), nb = normalize(b);
  return OPPOSITE_PAIRS.some(([x,y]) => (na===x && nb===y) || (na===y && nb===x));
}

// ════════════════════════════════════════════════════════════════
