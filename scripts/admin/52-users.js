// ─── ADMINISTRAÇÃO DE USUÁRIOS ──────────────────────────────────
function renderUsersList() {
  if (!isCurrentUserAdmin()) {
    document.getElementById('users-list').innerHTML = '<div class="alert alert-danger">Acesso negado.</div>';
    return;
  }
  loadUsers();
  let html = '<div class="table-container"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Status</th><th>Criado em</th><th>Ações</th></tr></thead><tbody>';
  USERS.forEach(u => {
    const isMe = STATE.user && u.userId === STATE.user.userId;
    html += `<tr>
      <td><strong>${esc(u.name)}</strong>${isMe?' <span class="tag tag-blue">você</span>':''}</td>
      <td>${esc(u.email)}</td>
      <td>${u.isAdmin ? '<span class="tag tag-purple">Administrador</span>' : esc(u.role)}</td>
      <td>${u.status === 'active' ? '<span class="tag tag-green">Ativo</span>' : '<span class="tag tag-red">Inativo</span>'}</td>
      <td class="text-muted" style="font-size:11px">${new Date(u.createdAt).toLocaleString('pt-BR')}</td>
      <td>
        <div class="btn-group">
          <button class="btn btn-secondary btn-xs" onclick="editUser('${u.userId}')">Editar</button>
          <button class="btn btn-secondary btn-xs" onclick="resetUserPassword('${u.userId}')">🔑 Senha</button>
          ${u.isAdmin ?
            `<button class="btn btn-secondary btn-xs" onclick="toggleAdmin('${u.userId}', false)">↓ Tirar admin</button>` :
            `<button class="btn btn-secondary btn-xs" onclick="toggleAdmin('${u.userId}', true)">↑ Tornar admin</button>`}
          <button class="btn btn-${u.status==='active'?'warning':'success'} btn-xs" onclick="toggleUserStatus('${u.userId}')">${u.status==='active'?'Desativar':'Ativar'}</button>
        </div>
      </td>
    </tr>`;
  });
  html += '</tbody></table></div>';
  document.getElementById('users-list').innerHTML = html;
}
function openNewUserModal() {
  if (!requireAdmin('criar usuário')) return;
  document.getElementById('user-modal-title').textContent = 'Novo Usuário';
  document.getElementById('user-edit-id').value = '';
  document.getElementById('user-name-input').value = '';
  document.getElementById('user-email-input').value = '';
  document.getElementById('user-pass-input').value = '';
  document.getElementById('user-role-input').value = 'Analista';
  document.getElementById('user-status-input').value = 'active';
  document.getElementById('user-modal').classList.add('show');
}
function editUser(userId) {
  if (!requireAdmin('editar usuário')) return;
  const u = USERS.find(x => x.userId === userId); if (!u) return;
  document.getElementById('user-modal-title').textContent = 'Editar Usuário';
  document.getElementById('user-edit-id').value = u.userId;
  document.getElementById('user-name-input').value = u.name;
  document.getElementById('user-email-input').value = u.email;
  document.getElementById('user-pass-input').value = '';
  document.getElementById('user-role-input').value = u.role;
  document.getElementById('user-status-input').value = u.status;
  document.getElementById('user-modal').classList.add('show');
}
function closeUserModal() { document.getElementById('user-modal').classList.remove('show'); }
function saveUser() {
  if (!requireAdmin('salvar usuário')) return;
  const id = document.getElementById('user-edit-id').value;
  const name = document.getElementById('user-name-input').value.trim();
  const email = document.getElementById('user-email-input').value.trim().toLowerCase();
  const pass = document.getElementById('user-pass-input').value;
  const role = document.getElementById('user-role-input').value;
  const status = document.getElementById('user-status-input').value;
  if (!name || !email) { toast('Preencha nome e e-mail.', 'error'); return; }
  if (!id && !pass) { toast('Defina uma senha para o novo usuário.', 'error'); return; }
  const dup = USERS.find(x => x.email.toLowerCase() === email && x.userId !== id);
  if (dup) { toast('Já existe usuário com este e-mail.', 'error'); return; }
  if (id) {
    const u = USERS.find(x => x.userId === id);
    const before = JSON.parse(JSON.stringify({ ...u, passwordHash: '***' }));
    u.name = name; u.email = email; u.role = role; u.status = status;
    if (role === 'Administrador') u.isAdmin = true;
    else if (u.isAdmin && role !== 'Administrador') u.isAdmin = false;
    if (pass) u.passwordHash = hashPassword(pass);
    u.updatedAt = new Date().toISOString();
    addAuditLog('user-edit', 'user', u.userId, before, { ...u, passwordHash: '***' });
    toast('Usuário atualizado.', 'success');
  } else {
    const newUser = {
      userId: 'u_' + Date.now() + '_' + Math.random().toString(36).slice(2,5),
      name, email,
      passwordHash: hashPassword(pass),
      role, isAdmin: role === 'Administrador',
      status, avatar: name.charAt(0).toUpperCase(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: STATE.user?.userId || 'unknown'
    };
    USERS.push(newUser);
    addAuditLog('user-create', 'user', newUser.userId, null, { ...newUser, passwordHash: '***' });
    toast('Usuário criado.', 'success');
  }
  saveUsers(); closeUserModal(); renderUsersList();
}
function resetUserPassword(userId) {
  if (!requireAdmin('redefinir senha')) return;
  const u = USERS.find(x => x.userId === userId); if (!u) return;
  const np = prompt(`Nova senha para ${u.name}:`);
  if (!np) return;
  u.passwordHash = hashPassword(np); u.updatedAt = new Date().toISOString();
  saveUsers();
  addAuditLog('user-resetpass', 'user', u.userId, null, null);
  toast('Senha redefinida.', 'success');
}
function toggleAdmin(userId, makeAdmin) {
  if (!requireAdmin('alterar permissões')) return;
  const u = USERS.find(x => x.userId === userId); if (!u) return;
  // Não pode remover último admin
  if (!makeAdmin) {
    const otherActiveAdmins = USERS.filter(x => x.isAdmin && x.status === 'active' && x.userId !== userId).length;
    if (otherActiveAdmins === 0) { toast('Não é possível remover o último Administrador ativo.', 'error'); return; }
    if (u.userId === STATE.user.userId) { toast('Você não pode remover sua própria permissão sendo o único admin.', 'error'); return; }
  }
  confirmDlg(makeAdmin ? `Tornar ${u.name} administrador?` : `Remover permissão de admin de ${u.name}?`, () => {
    const before = { isAdmin: u.isAdmin, role: u.role };
    u.isAdmin = makeAdmin;
    u.role = makeAdmin ? 'Administrador' : (u.role === 'Administrador' ? 'Analista' : u.role);
    u.updatedAt = new Date().toISOString();
    saveUsers();
    addAuditLog(makeAdmin ? 'user-grant-admin' : 'user-revoke-admin', 'user', u.userId, before, { isAdmin: u.isAdmin, role: u.role });
    renderUsersList();
    toast(makeAdmin ? 'Agora é administrador.' : 'Permissão de admin removida.', 'success');
  });
}
function toggleUserStatus(userId) {
  if (!requireAdmin('alterar status')) return;
  const u = USERS.find(x => x.userId === userId); if (!u) return;
  if (u.status === 'active' && u.isAdmin) {
    const otherActive = USERS.filter(x => x.isAdmin && x.status === 'active' && x.userId !== userId).length;
    if (otherActive === 0) { toast('Não é possível desativar o último admin ativo.', 'error'); return; }
  }
  if (u.userId === STATE.user.userId && u.status === 'active') { toast('Você não pode desativar a si mesmo.', 'error'); return; }
  confirmDlg(`${u.status==='active'?'Desativar':'Ativar'} ${u.name}?`, () => {
    const before = { status: u.status };
    u.status = u.status === 'active' ? 'inactive' : 'active';
    u.updatedAt = new Date().toISOString();
    saveUsers();
    addAuditLog('user-status', 'user', u.userId, before, { status: u.status });
    renderUsersList();
    toast('Status atualizado.', 'success');
  });
}
