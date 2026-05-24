// ─── USUÁRIOS (com hash, sem senha em texto puro) ───────────────
let USERS = [];
function loadUsers() {
  try {
    const raw = localStorage.getItem('oplabs_users');
    USERS = raw ? JSON.parse(raw) : [];
  } catch(e) { USERS = []; }

  const nowIso = new Date().toISOString();
  const defaultUsers = [
    {
      userId: 'u_admin_lays',
      name: 'Lays',
      email: 'lays@empresa.local',
      passwordHash: hashPassword('123456'),
      role: 'Administrador',
      isAdmin: true,
      status: 'active',
      avatar: 'L',
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: 'system'
    },
    {
      userId: 'u_operacional_prospecta',
      name: 'Operacional',
      email: 'operacional@grupoprospecta.com',
      passwordHash: hashPassword('123456'),
      role: 'Analista',
      isAdmin: false,
      status: 'active',
      avatar: 'O',
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: 'system'
    }
  ];

  let changed = false;
  defaultUsers.forEach(defUser => {
    const exists = USERS.some(u => (u.email || '').toLowerCase() === defUser.email.toLowerCase());
    if (!exists) {
      USERS.push(defUser);
      changed = true;
    }
  });

  if (changed || !localStorage.getItem('oplabs_users')) saveUsers();
}
function saveUsers() {
  try { localStorage.setItem('oplabs_users', JSON.stringify(USERS)); } catch(e) {}
}

// ─── AUTH ───────────────────────────────────────────────────────
function fillOperationalLogin() {
  const emailEl = document.getElementById('login-email');
  const passEl = document.getElementById('login-pass');
  const errEl = document.getElementById('login-error');
  if (emailEl) emailEl.value = 'operacional@grupoprospecta.com';
  if (passEl) {
    passEl.value = '123456';
    passEl.focus();
    passEl.select();
  }
  if (errEl) errEl.style.display = 'none';
}

function doLogin() {
  const email = document.getElementById('login-email').value.trim().toLowerCase();
  const pass = document.getElementById('login-pass').value;
  if (!email || !pass) { document.getElementById('login-error').textContent = 'Preencha e-mail e senha.'; document.getElementById('login-error').style.display = 'block'; return; }
  loadUsers();
  const u = USERS.find(u => u.email.toLowerCase() === email && u.status === 'active' && u.passwordHash === hashPassword(pass));
  if (!u) { document.getElementById('login-error').textContent = 'E-mail ou senha incorretos, ou usuário desativado.'; document.getElementById('login-error').style.display = 'block'; return; }
  STATE.user = u;
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app').style.display = 'flex';
  document.getElementById('user-name').textContent = u.name;
  document.getElementById('user-avatar').textContent = (u.avatar || u.name.charAt(0).toUpperCase());
  // Mostra perfil ao lado do nome
  const roleEl = document.querySelector('.topbar-user .text-muted');
  if (roleEl) roleEl.textContent = '· ' + u.role;
  // Toggle sidebar admin
  const sidebarAdmin = document.getElementById('sidebar-admin');
  if (sidebarAdmin) sidebarAdmin.style.display = u.isAdmin ? '' : 'none';
  // Limpa campos por segurança
  document.getElementById('login-email').value = '';
  document.getElementById('login-pass').value = '';
  document.getElementById('login-error').style.display = 'none';
  loadFromStorage();
  addAuditLog('login', 'user', u.userId, null, { email: u.email, role: u.role });
  toast(`Bem-vindo(a), ${u.name}! · ${u.role}`, 'success');
}
document.addEventListener('DOMContentLoaded', () => {
  // Logo embutida
  const lImg = document.getElementById('login-brand-img'); if (lImg) lImg.src = BRAND_LOGO_SVG;
  const tImg = document.getElementById('topbar-brand-img'); if (tImg) tImg.src = BRAND_LOGO_SVG;
  // Garantir campos de login vazios sempre
  const eEl = document.getElementById('login-email'); if (eEl) eEl.value = '';
  const pEl = document.getElementById('login-pass'); if (pEl) { pEl.value = ''; pEl.addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); }); }
  loadThemeFromStorage();
  loadUsers();
  loadPreferences();
  loadAuditLog();
});

function doLogout() {
  if (STATE.user) addAuditLog('logout', 'user', STATE.user.userId, null, null);
  saveToStorage();
  STATE.user = null;
  document.getElementById('login-screen').style.display = '';
  document.getElementById('app').style.display = 'none';
  // Garante campos vazios
  document.getElementById('login-email').value = '';
  document.getElementById('login-pass').value = '';
  const sidebarAdmin = document.getElementById('sidebar-admin');
  if (sidebarAdmin) sidebarAdmin.style.display = 'none';
}
function isCurrentUserAdmin() { return !!(STATE.user && STATE.user.isAdmin); }
function requireAdmin(action = 'esta ação') {
  if (!isCurrentUserAdmin()) { toast('Acesso negado: ' + action + ' requer perfil de Administrador.', 'error'); return false; }
  return true;
}

// ─── TEMA ───────────────────────────────────────────────────────
function applyTheme(theme) {
  STATE.theme = theme;
  document.body.classList.remove('theme-dark', 'theme-light');
  document.body.classList.add('theme-' + theme);
  const txt = theme === 'dark' ? '☀️ Tema claro' : '🌙 Tema escuro';
  ['theme-btn','login-theme-btn'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = txt; });
  try { localStorage.setItem('oplabs_theme', theme); } catch(e) {}
}
function toggleTheme() { applyTheme(STATE.theme === 'dark' ? 'light' : 'dark'); }
function loadThemeFromStorage() {
  let t = 'dark';
  try { t = localStorage.getItem('oplabs_theme') || 'dark'; } catch(e) {}
  applyTheme(t);
}

// ─── STORAGE ────────────────────────────────────────────────────
function saveToStorage() {
  try {
    const snap = STATE.project ? {
      ...STATE.project,
      treatmentFilters: [...STATE.project.treatmentFilters]
    } : null;
    localStorage.setItem('oplabs_project_v4', JSON.stringify(snap));
    localStorage.setItem('oplabs_global_rules', JSON.stringify(STATE.globalRules));
  } catch(e) {}
}
function loadFromStorage() {
  try {
    const d = localStorage.getItem('oplabs_project_v4');
    if (d) {
      const p = JSON.parse(d);
      if (p) {
        STATE.project = p;
        STATE.project.treatmentFilters = new Set(p.treatmentFilters || []);
        refreshUI();
      }
    }
    const gr = localStorage.getItem('oplabs_global_rules');
    if (gr) STATE.globalRules = JSON.parse(gr) || [];
  } catch(e) { console.error(e); }
}
setInterval(saveToStorage, 30000);
