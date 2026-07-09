<script setup>
import { ref, computed, onMounted } from 'vue';
import {
  Search, UserPlus, Filter, RefreshCw, Shield, GitBranch, Server,
  Flame, X, Database, Terminal, Mail, Phone, Lock, Unlock, CheckCircle,
  XCircle, AlertTriangle, Loader2, ChevronRight, Monitor, Cloud, Network,
} from 'lucide-vue-next';
import '~/assets/css/main.css';

// ── State ──────────────────────────────────────────────────
const users = ref([]);
const groups = ref([]);
const systemStatus = ref({ status: 'connecting', mode: 'ldap', ldapUrl: '' });

const q = ref('');
const showInactive = ref(true);
const statusFilter = ref('all');
const selectedGroupFilter = ref(null);
const showAdvancedFilters = ref(false);

const inspectingUser = ref(null);
const toggling = ref({ groupDn: '', action: '' });
const loading = ref(true);
const isSyncing = ref(false);

// Modais
const createModalOpen = ref(false);
const createStep = ref(1);
const createSubmitting = ref(false);
const createForm = ref({
  uid: '', givenName: '', sn: '', mail: '', password: '',
  phone: '', mobile: '', title: '', department: '',
});

const confirmModalOpen = ref(false);
const confirmAction = ref(null);
const lockSubmitting = ref(false);

const toasts = ref([]);

const navItems = [
  { id: 'pessoas', label: 'Pessoas' },
  { id: 'grupos', label: 'Grupos' },
  { id: 'servicos', label: 'Serviços' },
  { id: 'seguranca', label: 'Segurança' },
];
const activeNav = ref('pessoas');

// ── Data fetch ──────────────────────────────────────────────
const fetchInitialData = async () => {
  loading.value = true;
  try {
    const [statusData, usersData, groupsData] = await Promise.all([
      $fetch('/api/status'),
      $fetch('/api/users'),
      $fetch('/api/groups'),
    ]);
    systemStatus.value = statusData;
    users.value = usersData;
    groups.value = groupsData;
  } catch (error) {
    showToast('Erro ao conectar ao servidor', 'error');
    systemStatus.value = { status: 'offline', mode: 'mock', ldapUrl: '' };
  } finally {
    loading.value = false;
  }
};

onMounted(() => fetchInitialData());

// ── Toast ──────────────────────────────────────────────────
const showToast = (message, type = 'success') => {
  const id = Date.now() + Math.random();
  toasts.value.push({ id, message, type });
  setTimeout(() => {
    toasts.value = toasts.value.filter(t => t.id !== id);
  }, 4000);
};

// ── Sync ───────────────────────────────────────────────────
const handleSync = () => {
  if (isSyncing.value) return;
  isSyncing.value = true;
  fetchInitialData().finally(() => {
    setTimeout(() => {
      isSyncing.value = false;
      showToast('Sincronização com LDAP concluída.');
    }, 600);
  });
};

// ── Toggle group membership ─────────────────────────────────
const handleToggleMember = async (user, group, isMember) => {
  const key = `${group.dn}-${isMember ? 'remove' : 'add'}`;
  toggling.value = { groupDn: group.dn, action: key };
  const action = isMember ? 'remove' : 'add';
  try {
    await $fetch('/api/groups/toggle', {
      method: 'POST',
      body: { groupDn: group.dn, username: user.uid, userDn: user.dn, action },
    });
    groups.value = groups.value.map(g => {
      if (g.dn !== group.dn) return g;
      let memberUid = [...g.memberUid];
      let uniqueMember = [...g.uniqueMember];
      if (action === 'add') {
        if (!memberUid.includes(user.uid)) memberUid.push(user.uid);
        if (!uniqueMember.includes(user.dn)) uniqueMember.push(user.dn);
      } else {
        memberUid = memberUid.filter(u => u !== user.uid);
        uniqueMember = uniqueMember.filter(d => d !== user.dn);
      }
      return { ...g, memberUid, uniqueMember };
    });
    showToast(`${user.cn} ${action === 'add' ? 'adicionado ao' : 'removido do'} ${group.cn}`);
  } catch (error) {
    showToast(error.data?.message || 'Erro ao modificar grupo', 'error');
  } finally {
    toggling.value = { groupDn: '', action: '' };
  }
};

// ── Create user (dupla confirmação) ─────────────────────────
const openCreateModal = () => {
  createForm.value = {
    uid: '', givenName: '', sn: '', mail: '', password: '',
    phone: '', mobile: '', title: '', department: '',
  };
  createStep.value = 1;
  createModalOpen.value = true;
};
const closeCreateModal = () => {
  if (createSubmitting.value) return;
  createModalOpen.value = false;
};
const canSubmitCreate = computed(() => {
  const f = createForm.value;
  return f.uid.trim() && f.givenName.trim() && f.sn.trim() && f.mail.trim() && f.password.trim();
});
const reviewCreate = () => {
  if (!canSubmitCreate.value) {
    showToast('Preencha todos os campos obrigatórios', 'error');
    return;
  }
  createStep.value = 2;
};
const confirmCreate = async () => {
  createSubmitting.value = true;
  try {
    await $fetch('/api/users/create', {
      method: 'POST',
      body: { ...createForm.value },
    });
    showToast(`Usuário @${createForm.value.uid} criado com sucesso`);
    createModalOpen.value = false;
    await fetchInitialData();
  } catch (error) {
    showToast(error.data?.message || 'Erro ao criar usuário', 'error');
  } finally {
    createSubmitting.value = false;
  }
};

// ── Lock/unlock com dupla confirmação ao DESATIVAR ─────────
const openLockConfirm = (user) => {
  if (user.locked) {
    confirmAction.value = { type: 'unlock', user };
    executeLock();
    return;
  }
  confirmAction.value = { type: 'lock', user };
  confirmModalOpen.value = true;
};
const executeLock = async () => {
  const action = confirmAction.value;
  if (!action) return;
  const { type, user } = action;
  lockSubmitting.value = true;
  try {
    await $fetch('/api/users/toggle-lock', {
      method: 'POST',
      body: { userDn: user.dn, uid: user.uid, lock: type === 'lock' },
    });
    users.value = users.value.map(u =>
      u.uid === user.uid ? { ...u, locked: type === 'lock' } : u
    );
    if (inspectingUser.value && inspectingUser.value.uid === user.uid) {
      inspectingUser.value = { ...inspectingUser.value, locked: type === 'lock' };
    }
    showToast(`${user.cn} ${type === 'lock' ? 'desativado' : 'reativado'}`);
    confirmModalOpen.value = false;
  } catch (error) {
    showToast(error.data?.message || 'Erro ao alterar status', 'error');
  } finally {
    lockSubmitting.value = false;
    confirmAction.value = null;
  }
};
const cancelLockConfirm = () => {
  if (lockSubmitting.value) return;
  confirmModalOpen.value = false;
  confirmAction.value = null;
};

// ── Computed ───────────────────────────────────────────────
const filteredUsers = computed(() => {
  return users.value.filter(u => {
    const matchQ = !q.value ||
      (u.cn + (u.mail || '') + (u.title || '') + u.uid).toLowerCase().includes(q.value.toLowerCase());
    const matchStatus = statusFilter.value === 'all' || (statusFilter.value === 'inactive' ? u.locked : !u.locked);
    const matchGroup = !selectedGroupFilter.value || isUserInGroup(u, selectedGroupFilter.value);
    const matchShowInactive = showInactive.value || !u.locked;
    return matchQ && matchStatus && matchGroup && matchShowInactive;
  });
});

const servicesList = computed(() => {
  const map = new Map();
  for (const g of groups.value) {
    if (!map.has(g.service)) map.set(g.service, []);
    map.get(g.service).push(g);
  }
  return Array.from(map.entries())
    .map(([service, srvGroups]) => ({ service, groups: srvGroups }))
    .sort((a, b) => a.service.localeCompare(b.service));
});

const stats = computed(() => ({
  total: users.value.length,
  active: users.value.filter(u => !u.locked).length,
  inactive: users.value.filter(u => u.locked).length,
}));

// ── Helpers ────────────────────────────────────────────────
const getServiceIcon = (service) => {
  const icons = {
    git: GitBranch, nextcloud: Cloud, vpn: Network,
    windows: Monitor, fw: Flame, email: Mail,
  };
  return icons[service] || Database;
};

const isUserInGroup = (user, group) => {
  const g = typeof group === 'string' ? groups.value.find(x => x.service === group || x.cn === group) : group;
  if (!g) return false;
  return g.memberUid.includes(user.uid) || g.uniqueMember.includes(user.dn);
};

const getUserServices = (user) => {
  const active = new Set();
  for (const g of groups.value) {
    if (g.memberUid.includes(user.uid) || g.uniqueMember.includes(user.dn)) active.add(g.service);
  }
  return Array.from(active);
};

const initials = (name) => {
  if (!name) return '?';
  return name.trim().split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase();
};

const avatarColor = (name) => {
  const palettes = [
    { from: '#27272a', to: '#09090b' },
    { from: '#312e81', to: '#09090b' },
    { from: '#064e3b', to: '#09090b' },
    { from: '#1e1b4b', to: '#09090b' },
    { from: '#451a03', to: '#09090b' },
  ];
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palettes[h % palettes.length];
};
</script>

<template>
  <div class="shell">
    <!-- Toasts -->
    <div class="toast-container">
      <transition-group name="fade">
        <div v-for="toast in toasts" :key="toast.id" class="toast">
          <span :class="['toast-dot', toast.type]"></span>
          <span class="toast-msg">{{ toast.message }}</span>
          <button class="modal-close" style="width:20px;height:20px;" @click="toasts = toasts.filter(t => t.id !== toast.id)">
            <X :size="14" />
          </button>
        </div>
      </transition-group>
    </div>

    <!-- ════════════ SIDEBAR ════════════ -->
    <aside class="sidebar">
      <div class="sidebar-top">
        <div class="brand">
          <div class="brand-mark">I</div>
          <div class="brand-info">
            <p class="brand-eyebrow">Platform</p>
            <p class="brand-name">Identity</p>
          </div>
        </div>

        <nav class="nav">
          <button
            v-for="item in navItems"
            :key="item.id"
            :class="['nav-item', { active: activeNav === item.id }]"
            @click="activeNav = item.id"
          >
            <span class="nav-dot"></span>
            {{ item.label }}
          </button>
        </nav>
      </div>

      <div>
        <div class="sidebar-divider"></div>
        <div class="user-chip">
          <div class="user-chip-avatar">AS</div>
          <div>
            <p class="user-chip-name">Administrador</p>
            <p class="user-chip-role">{{ systemStatus.mode === 'mock' ? 'Modo offline' : 'LDAP online' }}</p>
          </div>
        </div>
      </div>
    </aside>

    <!-- ════════════ MAIN ════════════ -->
    <main class="main">
      <!-- Hero -->
      <header class="hero">
        <div class="hero-left">
          <p class="eyebrow">
            <span class="eyebrow-dot"></span>
            Diretório Central · {{ systemStatus.mode === 'mock' ? 'Offline' : 'LDAP Conectado' }}
          </p>
          <h1 class="hero-title">Pessoas.</h1>
          <p class="hero-sub">Gestão de identidades, acessos e permissões para a infraestrutura crítica da rede.</p>
        </div>

        <div class="stats">
          <button
            :class="['stat', { 'active-filter': statusFilter === 'active', muted: statusFilter !== 'active' }]"
            @click="statusFilter = statusFilter === 'active' ? 'all' : 'active'"
          >
            <span class="stat-num">{{ String(stats.active).padStart(2, '0') }}</span>
            <span class="stat-label">Ativos</span>
          </button>
          <button
            :class="['stat', { 'active-filter': statusFilter === 'inactive', muted: statusFilter !== 'inactive' }]"
            @click="statusFilter = statusFilter === 'inactive' ? 'all' : 'inactive'"
          >
            <span :class="['stat-num', { 'stat-num-muted': statusFilter !== 'inactive' }]">{{ String(stats.inactive).padStart(2, '0') }}</span>
            <span class="stat-label">Inativos</span>
          </button>
        </div>
      </header>

      <!-- Controls -->
      <div class="controls">
        <div class="search-shell">
          <Search :size="16" />
          <input
            type="text"
            v-model="q"
            placeholder="Buscar por nome ou cargo..."
            class="search-input"
          />
          <button v-if="q" class="search-clear" @click="q = ''">Limpar</button>
        </div>

        <button
          :class="['pill-btn', { active: showAdvancedFilters || selectedGroupFilter }]"
          @click="showAdvancedFilters = !showAdvancedFilters"
        >
          <Filter :size="14" />
          {{ selectedGroupFilter ? 'Grupo Filtrado' : 'Filtros' }}
        </button>

        <button
          :class="['pill-btn', { 'active-muted': showInactive }]"
          @click="showInactive = !showInactive"
        >
          {{ showInactive ? 'Mostrar Inativos' : 'Ocultar Inativos' }}
        </button>

        <button class="pill-btn" @click="handleSync">
          <RefreshCw :size="14" :class="{ 'spin-icon': isSyncing }" />
          Sincronizar
        </button>

        <button class="pill-btn-primary" @click="openCreateModal">
          <UserPlus :size="16" />
          Adicionar
        </button>
      </div>

      <!-- Advanced filters -->
      <transition name="fade">
        <div v-if="showAdvancedFilters || selectedGroupFilter" class="filters-bar">
          <div class="filters-head">
            <span class="filters-label">Filtrar por Serviço LDAP:</span>
            <button v-if="selectedGroupFilter" class="filters-clear" @click="selectedGroupFilter = null">
              Remover Filtro
            </button>
          </div>
          <div class="group-pills">
            <button
              v-for="svc in servicesList"
              :key="svc.service"
              :class="['group-pill', { active: selectedGroupFilter === svc.service }]"
              @click="selectedGroupFilter = selectedGroupFilter === svc.service ? null : svc.service"
            >
              <component :is="getServiceIcon(svc.service)" :size="14" />
              srv-{{ svc.service }}
            </button>
          </div>
        </div>
      </transition>

      <!-- Split: List + Inspector -->
      <div class="split">
        <!-- ══════ LIST ══════ -->
        <div>
          <div class="list-head">
            <div class="list-head-cell">Colaborador</div>
            <div class="list-head-cell">Acessos & Grupos</div>
            <div class="list-head-cell right">Acesso / Status</div>
          </div>

          <div v-if="loading" class="loading-state">
            <div class="spinner"></div>
            <p>Carregando diretório...</p>
          </div>

          <div v-else-if="filteredUsers.length === 0" class="list-empty">
            <div class="list-empty-icon"><Search :size="20" /></div>
            <h3 class="list-empty-title">Nenhuma credencial encontrada</h3>
            <p class="list-empty-text">Tente redefinir os parâmetros de pesquisa ou remover filtros.</p>
          </div>

          <div v-else>
            <div
              v-for="user in filteredUsers"
              :key="user.uid"
              :class="['person-row', { locked: user.locked, inspecting: inspectingUser && inspectingUser.uid === user.uid }]"
              @click="inspectingUser = inspectingUser && inspectingUser.uid === user.uid ? null : user"
            >
              <!-- Name cell -->
              <div class="person-cell-name">
                <div class="avatar-wrap">
                  <div
                    class="avatar"
                    :style="{ '--av-from': avatarColor(user.cn).from, '--av-to': avatarColor(user.cn).to }"
                  >{{ initials(user.cn) }}</div>
                  <span :class="['status-dot', user.locked ? 'off' : 'on']"></span>
                </div>
                <div class="person-name-block">
                  <div class="person-name">{{ user.cn }}</div>
                  <div class="person-meta">
                    {{ user.title || '—' }} <span v-if="user.title" class="person-meta-mono">· {{ user.uid }}</span>
                    <span v-else class="person-meta-mono">· {{ user.uid }}</span>
                  </div>
                </div>
              </div>

              <!-- Groups cell -->
              <div class="person-cell-groups" @click.stop>
                <template v-if="getUserServices(user).length">
                  <span
                    v-for="svc in getUserServices(user)"
                    :key="svc"
                    :class="['tag', `tag-${svc}`]"
                  >srv-{{ svc }}</span>
                </template>
                <span v-else class="tag tag-empty">Sem grupos</span>
              </div>

              <!-- Action cell -->
              <div class="person-cell-action" @click.stop>
                <span class="action-label">{{ user.locked ? 'Inativo' : 'Online' }}</span>
                <label class="tg">
                  <input
                    type="checkbox"
                    :checked="!user.locked"
                    @change="openLockConfirm(user)"
                  />
                  <span class="tg-knob"></span>
                </label>
              </div>
            </div>
          </div>
        </div>

        <!-- ══════ INSPECTOR ══════ -->
        <aside class="inspector">
          <transition name="fade" mode="out-in">
            <div v-if="inspectingUser" :key="inspectingUser.uid">
              <div class="inspector-top">
                <span class="inspector-badge">Registro de Diretório</span>
                <button class="inspector-close" @click="inspectingUser = null">
                  <X :size="14" />
                </button>
              </div>

              <div class="inspector-person">
                <div
                  class="inspector-avatar"
                  :style="{ '--av-from': avatarColor(inspectingUser.cn).from, '--av-to': avatarColor(inspectingUser.cn).to }"
                >{{ initials(inspectingUser.cn) }}</div>
                <div class="inspector-name-block">
                  <h3 class="inspector-name">{{ inspectingUser.cn }}</h3>
                  <div class="inspector-meta">{{ inspectingUser.title || '—' }}</div>
                  <div class="inspector-meta-mono">{{ inspectingUser.uid }}</div>
                </div>
              </div>

              <!-- DN -->
              <div class="inspector-section">
                <h4 class="inspector-section-title">
                  <Terminal :size="13" /> Distinguished Name
                </h4>
                <div class="dn-box">{{ inspectingUser.dn }}</div>
              </div>

              <!-- Contact -->
              <div class="inspector-section" v-if="inspectingUser.mail || inspectingUser.phone">
                <h4 class="inspector-section-title">
                  <Mail :size="13" /> Contato
                </h4>
                <div class="dn-box" style="line-height: 1.8;">
                  <div v-if="inspectingUser.mail">{{ inspectingUser.mail }}</div>
                  <div v-if="inspectingUser.phone">{{ inspectingUser.phone }}</div>
                  <div v-if="inspectingUser.mobile">{{ inspectingUser.mobile }}</div>
                </div>
              </div>

              <!-- Groups toggle -->
              <div class="inspector-section">
                <h4 class="inspector-section-title">
                  <Database :size="13" /> Acessos LDAP
                </h4>

                <div class="inspector-groups">
                  <template v-for="svc in servicesList" :key="svc.service">
                    <label
                      v-for="group in svc.groups"
                      :key="group.dn"
                      :class="['inspector-group-row', { disabled: toggling.groupDn === group.dn }]"
                    >
                      <span class="inspector-group-left">
                        <span class="inspector-group-icon">
                          <component :is="getServiceIcon(svc.service)" :size="14" />
                        </span>
                        <span>
                          <span class="inspector-group-name">{{ group.cn }}</span><br>
                          <span class="inspector-group-count">{{ group.memberUid.length }} membros</span>
                        </span>
                      </span>
                      <label class="tg">
                        <input
                          type="checkbox"
                          :checked="isUserInGroup(inspectingUser, group)"
                          :disabled="toggling.groupDn === group.dn"
                          @change="handleToggleMember(inspectingUser, group, isUserInGroup(inspectingUser, group))"
                        />
                        <span class="tg-knob"></span>
                      </label>
                    </label>
                  </template>
                </div>
              </div>

              <!-- Lock action -->
              <div class="inspector-section">
                <button
                  :class="['btn-ghost', { 'btn-danger': !inspectingUser.locked }]"
                  style="width: 100%; justify-content: center;"
                  @click="openLockConfirm(inspectingUser)"
                >
                  <component :is="inspectingUser.locked ? Unlock : Lock" :size="14" />
                  {{ inspectingUser.locked ? 'Reativar Conta' : 'Desativar Conta' }}
                </button>
              </div>
            </div>

            <!-- Empty state -->
            <div v-else class="inspector-empty" key="empty">
              <div class="inspector-empty-icon"><Shield :size="20" /></div>
              <h3 class="inspector-empty-title">Inspetor LDAP</h3>
              <p class="inspector-empty-text">
                Selecione qualquer colaborador da lista para abrir o inspetor, auditar acessos e gerenciar permissões LDAP.
              </p>
            </div>
          </transition>
        </aside>
      </div>

      <div class="watermark">Identity Management System v.4.0.2</div>
    </main>

    <!-- ════════════ MODAL: CRIAR USUÁRIO ════════════ -->
    <transition name="modal">
      <div v-if="createModalOpen" class="modal-overlay" @click.self="closeCreateModal">
        <div class="modal">
          <div class="modal-head">
            <div class="modal-title-group">
              <div class="modal-icon"><UserPlus :size="18" /></div>
              <div>
                <h2 class="modal-title">Novo Registro</h2>
                <p class="modal-subtitle">
                  {{ createStep === 1 ? 'Preencha os dados do colaborador' : 'Revise antes de confirmar' }}
                </p>
              </div>
            </div>
            <button class="modal-close" @click="closeCreateModal" :disabled="createSubmitting">
              <X :size="16" />
            </button>
          </div>

          <div class="steps">
            <div :class="['step', { active: createStep >= 1, done: createStep > 1 }]">
              <span class="step-num">1</span>
              <span class="step-label">Dados</span>
            </div>
            <div :class="['step-line', { active: createStep > 1 }]"></div>
            <div :class="['step', { active: createStep >= 2 }]">
              <span class="step-num">2</span>
              <span class="step-label">Confirmar</span>
            </div>
          </div>

          <!-- STEP 1 -->
          <div v-if="createStep === 1" class="modal-body">
            <div class="form-grid">
              <div class="field">
                <label>Usuário (uid) <span class="req">*</span></label>
                <input v-model="createForm.uid" type="text" placeholder="joao.silva" class="input" />
              </div>
              <div class="field">
                <label>Senha inicial <span class="req">*</span></label>
                <input v-model="createForm.password" type="text" placeholder="Temporária" class="input" />
              </div>
              <div class="field">
                <label>Nome <span class="req">*</span></label>
                <input v-model="createForm.givenName" type="text" placeholder="João" class="input" />
              </div>
              <div class="field">
                <label>Sobrenome <span class="req">*</span></label>
                <input v-model="createForm.sn" type="text" placeholder="Silva" class="input" />
              </div>
              <div class="field">
                <label>E-mail <span class="req">*</span></label>
                <input v-model="createForm.mail" type="email" placeholder="joao.silva@neeo.com.br" class="input" />
              </div>
              <div class="field">
                <label>Cargo</label>
                <input v-model="createForm.title" type="text" placeholder="Desenvolvedor" class="input" />
              </div>
              <div class="field">
                <label>Departamento</label>
                <input v-model="createForm.department" type="text" placeholder="TI" class="input" />
              </div>
              <div class="field">
                <label>Telefone</label>
                <input v-model="createForm.phone" type="text" placeholder="Fixo" class="input" />
              </div>
              <div class="field">
                <label>Celular</label>
                <input v-model="createForm.mobile" type="text" placeholder="Móvel" class="input" />
              </div>
            </div>

            <div class="modal-footer">
              <button class="btn-ghost" @click="closeCreateModal">Cancelar</button>
              <button class="btn-primary" @click="reviewCreate" :disabled="!canSubmitCreate">
                Revisar <ChevronRight :size="14" />
              </button>
            </div>
          </div>

          <!-- STEP 2 -->
          <div v-else class="modal-body">
            <div class="confirm-banner">
              <AlertTriangle :size="16" />
              <span>Confirme se os dados estão corretos. O usuário será criado no diretório LDAP.</span>
            </div>

            <div class="review-grid">
              <div class="review-item">
                <span class="review-label">Usuário</span>
                <span class="review-value mono">@{{ createForm.uid }}</span>
              </div>
              <div class="review-item">
                <span class="review-label">Nome completo</span>
                <span class="review-value">{{ createForm.givenName }} {{ createForm.sn }}</span>
              </div>
              <div class="review-item">
                <span class="review-label">E-mail</span>
                <span class="review-value">{{ createForm.mail }}</span>
              </div>
              <div class="review-item" v-if="createForm.title">
                <span class="review-label">Cargo</span>
                <span class="review-value">{{ createForm.title }}</span>
              </div>
              <div class="review-item" v-if="createForm.department">
                <span class="review-label">Departamento</span>
                <span class="review-value">{{ createForm.department }}</span>
              </div>
              <div class="review-item">
                <span class="review-label">Senha</span>
                <span class="review-value">••••••••</span>
              </div>
            </div>

            <div class="modal-footer">
              <button class="btn-ghost" @click="createStep = 1" :disabled="createSubmitting">
                <ChevronLeft :size="14" /> Voltar
              </button>
              <button class="btn-primary" @click="confirmCreate" :disabled="createSubmitting">
                <Loader2 v-if="createSubmitting" :size="14" class="spin-icon" />
                <CheckCircle v-else :size="14" />
                Confirmar criação
              </button>
            </div>
          </div>
        </div>
      </div>
    </transition>

    <!-- ════════════ MODAL: CONFIRMAR DESATIVAÇÃO ════════════ -->
    <transition name="modal">
      <div v-if="confirmModalOpen" class="modal-overlay" @click.self="cancelLockConfirm">
        <div class="modal modal-sm">
          <div class="modal-head">
            <div class="modal-title-group">
              <div class="modal-icon modal-icon-danger"><AlertTriangle :size="18" /></div>
              <div>
                <h2 class="modal-title">Desativar Usuário</h2>
                <p class="modal-subtitle">Esta ação impede o acesso imediato aos sistemas</p>
              </div>
            </div>
          </div>

          <div class="modal-body" v-if="confirmAction">
            <div class="confirm-user-card">
              <div
                class="confirm-user-avatar"
                :style="{ background: `linear-gradient(135deg, ${avatarColor(confirmAction.user.cn).from} 0%, ${avatarColor(confirmAction.user.cn).to} 100%)` }"
              >{{ initials(confirmAction.user.cn) }}</div>
              <div>
                <div class="confirm-user-name">{{ confirmAction.user.cn }}</div>
                <div class="confirm-user-uid">@{{ confirmAction.user.uid }}</div>
              </div>
            </div>

            <p class="confirm-text">
              Você está prestes a <strong>desativar</strong> a conta de
              <strong>{{ confirmAction.user.cn }}</strong>. Ao confirmar:
            </p>

            <ul class="confirm-effects">
              <li>O usuário perde acesso ao Nextcloud, GitLab, Keycloak e demais serviços</li>
              <li>A conta Windows/Samba é marcada como desabilitada</li>
              <li>A ação é <strong>reversível</strong> — pode ser reativada a qualquer momento</li>
            </ul>

            <div class="modal-footer">
              <button class="btn-ghost" @click="cancelLockConfirm" :disabled="lockSubmitting">
                Cancelar
              </button>
              <button class="btn-danger" @click="executeLock" :disabled="lockSubmitting">
                <Loader2 v-if="lockSubmitting" :size="14" class="spin-icon" />
                <Lock v-else :size="14" />
                Sim, desativar
              </button>
            </div>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<style>
.spin-icon { animation: spin 0.6s linear infinite; }
</style>
