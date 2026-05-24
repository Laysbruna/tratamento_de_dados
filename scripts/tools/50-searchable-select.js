// OPERACIONAL LABS v4.1 — NOVAS FUNCIONALIDADES
// ════════════════════════════════════════════════════════════════

// ─── COMPONENTE DE BUSCA EM SELECT ──────────────────────────────
// Substitui qualquer <select> por um seletor pesquisável (mantendo
// o <select> original sincronizado para compatibilidade com o resto
// do código existente).
function makeSearchableSelect(selectEl, placeholder = 'Pesquisar pergunta...') {
  if (!selectEl || selectEl.dataset.searchableInit === '1') return;
  selectEl.dataset.searchableInit = '1';
  selectEl.style.display = 'none';

  const wrap = document.createElement('div');
  wrap.className = 'search-select';
  wrap.innerHTML = `
    <input class="search-select-input" readonly placeholder="${esc(placeholder)}" value="">
    <span class="search-select-arrow">▼</span>
    <div class="search-select-dropdown">
      <div class="search-select-search"><input type="text" placeholder="${esc(placeholder)}" autocomplete="off"></div>
      <div class="search-select-options"></div>
    </div>`;
  selectEl.parentNode.insertBefore(wrap, selectEl.nextSibling);

  const input = wrap.querySelector('.search-select-input');
  const dropdown = wrap.querySelector('.search-select-dropdown');
  const searchInput = wrap.querySelector('.search-select-search input');
  const optsBox = wrap.querySelector('.search-select-options');

  function renderOpts(filter = '') {
    const f = normalize(filter);
    const opts = [...selectEl.options];
    let html = '';
    let count = 0;
    opts.forEach(o => {
      const lbl = o.textContent;
      const nlbl = normalize(lbl);
      if (f && !nlbl.includes(f)) return;
      count++;
      let display = esc(lbl);
      if (f) {
        const re = new RegExp('(' + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
        display = esc(lbl).replace(re, '<mark>$1</mark>');
      }
      const sel = o.value === selectEl.value ? ' selected' : '';
      html += `<div class="search-select-option${sel}" data-val="${esc(o.value)}" title="${esc(lbl)}">${display}</div>`;
    });
    if (!count) html = '<div class="search-select-empty">Nenhuma pergunta encontrada.</div>';
    optsBox.innerHTML = html;
    optsBox.querySelectorAll('.search-select-option').forEach(el => {
      el.addEventListener('click', () => {
        selectEl.value = el.dataset.val;
        input.value = el.textContent;
        dropdown.classList.remove('show');
        selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        syncDisplay();
      });
    });
  }
  function syncDisplay() {
    const cur = [...selectEl.options].find(o => o.value === selectEl.value);
    input.value = cur ? cur.textContent : '';
  }
  function open() { dropdown.classList.add('show'); searchInput.value = ''; renderOpts(''); searchInput.focus(); }
  function close() { dropdown.classList.remove('show'); }

  input.addEventListener('click', () => dropdown.classList.contains('show') ? close() : open());
  searchInput.addEventListener('input', () => renderOpts(searchInput.value));
  searchInput.addEventListener('keydown', e => {
    const items = [...optsBox.querySelectorAll('.search-select-option')];
    const cur = optsBox.querySelector('.search-select-option.highlighted');
    let idx = items.indexOf(cur);
    if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(items.length - 1, idx + 1); items.forEach(i => i.classList.remove('highlighted')); items[idx]?.classList.add('highlighted'); items[idx]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); items.forEach(i => i.classList.remove('highlighted')); items[idx]?.classList.add('highlighted'); items[idx]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); (cur || items[0])?.click(); }
    else if (e.key === 'Escape') { close(); }
  });
  document.addEventListener('click', e => { if (!wrap.contains(e.target)) close(); });

  // Sincronização: quando o select original mudar (via código), atualizar input
  const obs = new MutationObserver(syncDisplay);
  obs.observe(selectEl, { childList: true, attributes: true, subtree: true });
  selectEl.addEventListener('change', syncDisplay);

  syncDisplay();
}

// Aplica busca a TODOS os selects relevantes
function applySearchableSelectsAll() {
  const ids = [
    'editor-col-select', 'filter-one-col', 'pivot-row', 'pivot-col', 'pivot-numfield',
    'chart-col', 'grp-col', 'rule-col'
  ];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.dataset.searchableInit) makeSearchableSelect(el, 'Buscar pergunta...');
  });
}
// Hook no nav() — aplica busca após mudança de tela
const _origNavSearch = window.nav;
window.nav = function(page) {
  _origNavSearch(page);
  setTimeout(applySearchableSelectsAll, 50);
};
// Aplicar logo após login
const _origDoLogin = window.doLogin;
window.doLogin = function() { _origDoLogin(); setTimeout(applySearchableSelectsAll, 100); };
