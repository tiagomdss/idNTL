<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue';
import {
  Search, UserPlus, Filter, RefreshCw, Shield, GitBranch, Server,
  Flame, X, Database, Terminal, Mail, Phone, Lock, Unlock, CheckCircle,
  XCircle, AlertTriangle, Loader2, ChevronRight, Monitor, Cloud, Network,
  Edit, Globe, BookOpen, Heart, Eye, EyeOff, LayoutGrid, Check, Settings,
  LogOut, Users, SlidersHorizontal
} from 'lucide-vue-next';
import '~/assets/css/main.css';

// ── State ──────────────────────────────────────────────────
const users = ref([]);
const groups = ref([]);
const systemStatus = ref({ status: 'connecting', mode: 'ldap', ldapUrl: '' });
const props = defineProps({ user: { type: Object, required: true } });
const emit = defineEmits(['logout', 'session-expired']);
async function request(...args) {
  try { return await $fetch(...args); }
  catch (error) {
    if ((error?.response?.status ?? error?.statusCode) === 401) emit('session-expired');
    throw error;
  }
}
const searchInput = ref(null);
const inspector = ref(null);
let rowTrigger;
const focusSearch = () => searchInput.value?.focus();
const clearSearch = () => { q.value = ''; focusSearch() };
const openFilters = async () => {
  showAdvancedFilters.value = true;
  await nextTick();
  document.getElementById('directory-filters')?.focus();
};
const selectPerson = async (person, event) => {
  if (inspectingUser.value?.uid === person.uid) return closeInspector();
  rowTrigger = event.currentTarget.closest('.person-row')?.querySelector('.person-open');
  inspectingUser.value = person;
  activeInspectorTab.value = 'ldap';
  await nextTick();
  inspector.value?.focus();
};
const closeInspector = async () => {
  inspectingUser.value = null;
  await nextTick();
  if (rowTrigger?.isConnected) rowTrigger.focus();
  else focusSearch();
};
const q = ref('');
const showInactive = ref(true);
const statusFilter = ref('all');
const selectedGroupFilter = ref(null);
const showAdvancedFilters = ref(false);

const inspectingUser = ref(null);
// Searching or filtering always returns to results, including the compact detail view.
watch([q, selectedGroupFilter, showInactive, statusFilter], () => { inspectingUser.value = null; });
const toggling = ref({ groupDn: '', action: '' });
const loading = ref(true);
const isSyncing = ref(false);

// Modais
const createModalOpen = ref(false);
const createStep = ref(1);
const createSubmitting = ref(false);
const activeCreateTab = ref('acesso');

const createForm = ref({
  uid: '', givenName: '', sn: '', mail: '', password: '',
  phone: '', mobile: '', title: '', department: '',
  brCpf: '', ntlClienteAlocado: '', ntlDataAdmissao: '', ntlDataContratacao: '',
  ntlMatricula: '', ntlMatriculaESocial: '', ntlNacionalidade: 'Brasileiro', ntlNaturalidade: '',
  ntlDataNascimento: '', ntlGrauInstrucao: '', ntlEndereco: '', ntlNomePai: '', ntlNomeMae: '',
  ntlNomeConjuge: '', ntlCtps: '', ntlRg: '', ntlPis: '', ntlCargo: '', ntlCbo: '',
  ntlCentroCusto: '', ntlHorarioTrabalho: '', ntlSalarioInicial: '', ntlFgts: '',
  ntlPronouns: '', ntlPronunciation: '', ntlBiography: '',
  ntlLinkLinkedin: '', ntlLinkTwitter: '', ntlLinkX: '', ntlLinkDiscord: '',
  ntlLinkBluesky: '', ntlLinkMastodon: '', ntlLinkFediverso: '', ntlLinkGithub: '', ntlLinkOrcid: '',
  ntlFirstDayOfWeek: '1', ntlTimeZone: 'America/Sao_Paulo', ntlGitLabQuota: '',
  ntlNextcloudQuota: '10GB', ntlTimeFormat: '24h', ntlRelativeDateTime: '1',
  ntlGitCommitEmail: '', ntlProfilePrivate: '0', ntlPrivateContributions: '0', ntlShowAchievements: '1'
});

// Modal de Edição
const editModalOpen = ref(false);
const editForm = ref({});
const editSubmitting = ref(false);
const activeEditTab = ref('acesso');

// Inspector Sub-Tabs
const activeInspectorTab = ref('ldap');

// CPF Validation States
const cpfChecking = ref(false);
const cpfValid = ref(true);
const cpfError = ref('');

const confirmModalOpen = ref(false);
const confirmAction = ref(null);
const lockSubmitting = ref(false);

const toasts = ref([]);

const extendedAttributes = [
  'brCpf', 'ntlClienteAlocado', 'ntlDataAdmissao', 'ntlDataContratacao',
  'ntlMatricula', 'ntlMatriculaESocial', 'ntlNacionalidade', 'ntlNaturalidade',
  'ntlDataNascimento', 'ntlGrauInstrucao', 'ntlEndereco', 'ntlNomePai',
  'ntlNomeMae', 'ntlNomeConjuge', 'ntlCtps', 'ntlRg', 'ntlPis', 'ntlCargo',
  'ntlCbo', 'ntlCentroCusto', 'ntlHorarioTrabalho', 'ntlSalarioInicial',
  'ntlFgts', 'ntlPronouns', 'ntlPronunciation', 'ntlBiography',
  'ntlLinkLinkedin', 'ntlLinkTwitter', 'ntlLinkX', 'ntlLinkDiscord',
  'ntlLinkBluesky', 'ntlLinkMastodon', 'ntlLinkFediverso', 'ntlLinkGithub',
  'ntlLinkOrcid', 'ntlFirstDayOfWeek', 'ntlTimeZone', 'ntlGitLabQuota',
  'ntlNextcloudQuota', 'ntlTimeFormat', 'ntlRelativeDateTime', 'ntlGitCommitEmail',
  'ntlProfilePrivate', 'ntlPrivateContributions', 'ntlShowAchievements'
];

// ── Data fetch ──────────────────────────────────────────────
const fetchInitialData = async () => {
  loading.value = true;
  try {
    const [statusData, usersData, groupsData] = await Promise.all([
      request('/api/status'),
      request('/api/users'),
      request('/api/groups'),
    ]);
    systemStatus.value = statusData;
    users.value = usersData;
    groups.value = groupsData;
    return true;
  } catch (error) {
    showToast('Erro ao conectar ao servidor', 'error');
    systemStatus.value = { status: 'offline', mode: 'unknown', ldapUrl: '' };
    return false;
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  fetchInitialData();
});

// ── Toast ──────────────────────────────────────────────────
const showToast = (message, type = 'success') => {
  const id = Date.now() + Math.random();
  toasts.value.push({ id, message, type });
  setTimeout(() => {
    toasts.value = toasts.value.filter(t => t.id !== id);
  }, 4000);
};

// ── CPF Helpers ─────────────────────────────────────────────
const formatCpf = (val) => {
  if (!val) return '';
  const clean = val.replace(/\D/g, '');
  if (clean.length <= 3) return clean;
  if (clean.length <= 6) return `${clean.substring(0, 3)}.${clean.substring(3)}`;
  if (clean.length <= 9) return `${clean.substring(0, 3)}.${clean.substring(3, 6)}.${clean.substring(6)}`;
  return `${clean.substring(0, 3)}.${clean.substring(3, 6)}.${clean.substring(6, 9)}-${clean.substring(9, 11)}`;
};

const checkCpf = async (cpf, excludeUid = '') => {
  const clean = cpf.replace(/\D/g, '');
  if (clean.length === 0) {
    cpfValid.value = true;
    cpfError.value = '';
    return;
  }
  if (clean.length < 11) {
    cpfValid.value = false;
    cpfError.value = 'CPF incompleto (mínimo 11 dígitos)';
    return;
  }

  cpfChecking.value = true;
  try {
    const res = await request('/api/users/check-cpf', {
      query: { cpf, excludeUid }
    });
    cpfValid.value = res.valid && !res.exists;
    if (!res.valid) {
      cpfError.value = 'Formato de CPF inválido';
    } else if (res.exists) {
      cpfError.value = `CPF já vinculado a @${res.owner.uid} (${res.owner.cn})`;
    } else {
      cpfError.value = '';
    }
  } catch (err) {
    console.error(err);
    cpfError.value = 'Erro ao verificar CPF';
    cpfValid.value = false;
  } finally {
    cpfChecking.value = false;
  }
};

const onCpfInput = (event, formType) => {
  const rawValue = event.target.value;
  const formatted = formatCpf(rawValue);
  if (formType === 'create') {
    createForm.value.brCpf = formatted;
    checkCpf(formatted, '');
  } else {
    editForm.value.brCpf = formatted;
    checkCpf(formatted, editForm.value.uid);
  }
};

// ── Sync ───────────────────────────────────────────────────
const handleSync = async () => {
  if (isSyncing.value) return;
  isSyncing.value = true;
  try { if (await fetchInitialData()) showToast('Diretório atualizado.'); }
  finally { isSyncing.value = false; }
};

// ── Toggle group membership ─────────────────────────────────
const handleToggleMember = async (user, group, isMember) => {
  const key = `${group.dn}-${isMember ? 'remove' : 'add'}`;
  toggling.value = { groupDn: group.dn, action: key };
  const action = isMember ? 'remove' : 'add';
  try {
    await request('/api/groups/toggle', {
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
    brCpf: '', ntlClienteAlocado: '', ntlDataAdmissao: '', ntlDataContratacao: '',
    ntlMatricula: '', ntlMatriculaESocial: '', ntlNacionalidade: 'Brasileiro', ntlNaturalidade: '',
    ntlDataNascimento: '', ntlGrauInstrucao: '', ntlEndereco: '', ntlNomePai: '', ntlNomeMae: '',
    ntlNomeConjuge: '', ntlCtps: '', ntlRg: '', ntlPis: '', ntlCargo: '', ntlCbo: '',
    ntlCentroCusto: '', ntlHorarioTrabalho: '', ntlSalarioInicial: '', ntlFgts: '',
    ntlPronouns: '', ntlPronunciation: '', ntlBiography: '',
    ntlLinkLinkedin: '', ntlLinkTwitter: '', ntlLinkX: '', ntlLinkDiscord: '',
    ntlLinkBluesky: '', ntlLinkMastodon: '', ntlLinkFediverso: '', ntlLinkGithub: '', ntlLinkOrcid: '',
    ntlFirstDayOfWeek: '1', ntlTimeZone: 'America/Sao_Paulo', ntlGitLabQuota: '',
    ntlNextcloudQuota: '10GB', ntlTimeFormat: '24h', ntlRelativeDateTime: '1',
    ntlGitCommitEmail: '', ntlProfilePrivate: '0', ntlPrivateContributions: '0', ntlShowAchievements: '1'
  };
  createStep.value = 1;
  activeCreateTab.value = 'acesso';
  cpfValid.value = true;
  cpfError.value = '';
  createModalOpen.value = true;
};
const closeCreateModal = () => {
  if (createSubmitting.value) return;
  createModalOpen.value = false;
};
const canSubmitCreate = computed(() => {
  const f = createForm.value;
  return f.uid.trim() && f.givenName.trim() && f.sn.trim() && f.mail.trim() && f.password.trim() && cpfValid.value;
});
const reviewCreate = () => {
  if (!canSubmitCreate.value) {
    if (!cpfValid.value) {
      showToast(cpfError.value || 'Corrija os erros de validação do CPF', 'error');
    } else {
      showToast('Preencha todos os campos obrigatórios (*)', 'error');
    }
    return;
  }
  createStep.value = 2;
};
const confirmCreate = async () => {
  createSubmitting.value = true;
  try {
    await request('/api/users/create', {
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

// ── Edit user profile ───────────────────────────────────────
const openEditModal = () => {
  if (!inspectingUser.value) return;
  editForm.value = JSON.parse(JSON.stringify(inspectingUser.value));
  // Inicializa atributos estendidos ausentes como string vazia
  extendedAttributes.forEach(attr => {
    if (editForm.value[attr] === undefined) {
      editForm.value[attr] = '';
    }
  });
  activeEditTab.value = 'acesso';
  cpfValid.value = true;
  cpfError.value = '';
  editModalOpen.value = true;
};

const closeEditModal = () => {
  if (editSubmitting.value) return;
  editModalOpen.value = false;
};

const canSubmitEdit = computed(() => {
  const f = editForm.value;
  return f.uid && f.givenName && f.sn && f.mail && cpfValid.value;
});

const saveEdit = async () => {
  if (!canSubmitEdit.value) {
    if (!cpfValid.value) {
      showToast(cpfError.value || 'Corrija os erros de validação do CPF', 'error');
    } else {
      showToast('Campos básicos obrigatórios não podem ficar em branco', 'error');
    }
    return;
  }
  editSubmitting.value = true;
  try {
    await request('/api/users/update-profile', {
      method: 'POST',
      body: { ...editForm.value }
    });
    showToast(`Perfil de @${editForm.value.uid} atualizado com sucesso`);
    editModalOpen.value = false;
    await fetchInitialData();
    // Atualiza dados no inspetor
    if (inspectingUser.value && inspectingUser.value.uid === editForm.value.uid) {
      inspectingUser.value = users.value.find(u => u.uid === editForm.value.uid) || inspectingUser.value;
    }
  } catch (error) {
    showToast(error.data?.message || 'Erro ao atualizar perfil', 'error');
  } finally {
    editSubmitting.value = false;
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
    await request('/api/users/toggle-lock', {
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
const normalizeSearch = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const filteredUsers = computed(() => {
  return users.value.filter(u => {
    const matchQ = !q.value ||
      normalizeSearch([u.cn, u.mail, u.title, u.uid, u.brCpf].filter(Boolean).join(' ')).includes(normalizeSearch(q.value.trim()));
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
const profileUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
};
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
// Modal keyboard support; preserve focus on the opener when dismissing.
const dialogOpen = computed(() => createModalOpen.value || editModalOpen.value || confirmModalOpen.value);
let opener;
function trapDialog(event) {
  if (!dialogOpen.value) return;
  if (event.key === 'Escape') {
    if (createModalOpen.value) closeCreateModal();
    else if (editModalOpen.value) closeEditModal();
    else cancelLockConfirm();
  } else if (event.key === 'Tab') {
    const box = document.querySelector('[role="dialog"]');
    const items = [...(box?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]') || [])].filter(el => el.getClientRects().length);
    if (!items.length) { event.preventDefault(); box?.focus(); return; }
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === box)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
}
watch(dialogOpen, async (open) => {
  if (open) {
    opener = document.activeElement;
    await nextTick();
    document.querySelector('[role="dialog"]')?.focus();
  } else if (opener?.isConnected) { await nextTick(); opener.focus(); }
});
onMounted(() => document.addEventListener('keydown', trapDialog));
onBeforeUnmount(() => document.removeEventListener('keydown', trapDialog));
</script>

<template>
  <div class="shell">
    <!-- Toasts -->
    <div class="toast-container" aria-live="polite" aria-atomic="false">
      <transition-group name="fade">
        <div v-for="toast in toasts" :key="toast.id" class="toast">
          <span :class="['toast-dot', toast.type]" aria-hidden="true"></span>
          <span class="toast-msg">{{ toast.message }}</span>
          <button class="modal-close" aria-label="Dispensar aviso" @click="toasts = toasts.filter(t => t.id !== toast.id)">
            <X :size="14" />
          </button>
        </div>
      </transition-group>
    </div>

    <!-- ════════════ SIDEBAR ════════════ -->
    <aside class="sidebar" :inert="dialogOpen">
      <div class="sidebar-top">
        <div class="brand">
          <img class="id-brand-light" src="/brand/id-ntl-claro.svg" alt="ID NTL">
          <img class="id-brand-dark" src="/brand/id-ntl-escuro.svg" alt="ID NTL">
        </div>
        <nav class="nav" aria-label="Atalhos do diretório">
          <button class="nav-item active" @click="focusSearch"><Users :size="18" /> Buscar pessoas</button>
          <button class="nav-item" @click="openFilters"><SlidersHorizontal :size="18" /> Filtrar por acesso</button>
        </nav>
      </div>
      <div class="account-tools">
        <div class="user-chip">
          <div class="user-chip-avatar">{{ initials(props.user?.displayName || props.user?.uid || '') }}</div>
          <div class="user-chip-summary">
            <p class="user-chip-name">{{ props.user?.displayName || props.user?.uid }}</p>
            <p class="user-chip-role">{{ props.user?.isAdmin ? 'Administrador' : 'Minha conta' }}</p>
          </div>
        </div>
        <div class="account-buttons">
          <ThemeToggle />
          <button type="button" class="logout-btn" @click="emit('logout')"><LogOut :size="16" /> Sair</button>
        </div>
      </div>
    </aside>

    <!-- ════════════ MAIN ════════════ -->
    <main class="main" :inert="dialogOpen">
      <!-- Hero -->
      <header class="hero">
        <div class="hero-left">
          <p class="eyebrow">
            <span class="eyebrow-dot"></span>
            Diretório central · {{ systemStatus.mode === 'mock' ? 'Demonstração' : systemStatus.status === 'offline' ? 'Indisponível' : systemStatus.status === 'connecting' ? 'Conectando' : 'LDAP' }}
          </p>
          <h1 class="hero-title">Pessoas</h1>
          <p class="hero-sub">Encontre colaboradores e gerencie perfis e acessos.</p>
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
            @click="statusFilter = statusFilter === 'inactive' ? 'all' : 'inactive'; if (statusFilter === 'inactive') showInactive = true"
          >
            <span :class="['stat-num', { 'stat-num-muted': statusFilter !== 'inactive' }]">{{ String(stats.inactive).padStart(2, '0') }}</span>
            <span class="stat-label">Inativos</span>
          </button>
        </div>
      </header>

      <!-- Controls -->
      <div class="controls">
        <label for="people-search" class="search-label">Buscar pessoas</label>
        <div class="search-shell">
          <Search :size="16" />
          <input
            id="people-search" ref="searchInput" type="search" autocomplete="off" spellcheck="false"
            v-model="q" @keydown.esc="clearSearch"
            placeholder="Nome, usuário ou cargo"
            class="search-input"
          />
          <button v-if="q" type="button" class="search-clear" aria-label="Limpar busca" @click="clearSearch"><X :size="16" /></button>
        </div>

        <div class="directory-actions">
        <button
          aria-controls="directory-filters" :aria-expanded="Boolean(showAdvancedFilters || selectedGroupFilter)"
          :class="['pill-btn', { active: showAdvancedFilters || selectedGroupFilter }]"
          @click="showAdvancedFilters = !showAdvancedFilters"
        >
          <Filter :size="14" />
          {{ selectedGroupFilter ? 'Grupo Filtrado' : 'Filtros' }}
        </button>

        <button
          :class="['pill-btn', { 'active-muted': showInactive }]"
          :aria-pressed="showInactive" @click="showInactive = !showInactive; if (!showInactive && statusFilter === 'inactive') statusFilter = 'all'"
        >
          Incluir inativos
        </button>

        <button class="pill-btn" :disabled="isSyncing" @click="handleSync">
          <RefreshCw :size="14" :class="{ 'spin-icon': isSyncing }" />
          Sincronizar
        </button>

        <button class="pill-btn-primary" @click="openCreateModal">
          <UserPlus :size="16" />
          Adicionar pessoa
        </button>
        </div>
      </div>

      <!-- Advanced filters -->
      <transition name="fade">
        <div v-if="showAdvancedFilters || selectedGroupFilter" class="filters-bar" id="directory-filters" tabindex="-1">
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
      <div class="result-summary" role="status">{{ loading ? 'Carregando…' : filteredUsers.length === 1 ? '1 pessoa' : filteredUsers.length + ' pessoas' }}<template v-if="q"> na busca</template></div>
      <div class="split" :class="{ 'split-detail': inspectingUser }">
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
              @click="selectPerson(user, $event)"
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
                  <button class="person-name person-open" :aria-label="'Abrir perfil de ' + user.cn" @click.stop="selectPerson(user, $event)">{{ user.cn }}</button>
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
                <span class="action-label">{{ user.locked ? 'Inativo' : 'Ativo' }}</span>
                <label class="tg">
                  <input
                    type="checkbox"
                    @click.prevent="openLockConfirm(user)" :disabled="lockSubmitting"
                    :aria-label="'Conta ativa: ' + user.cn" :checked="!user.locked"

                  />
                  <span class="tg-knob"></span>
                </label>
              </div>
            </div>
          </div>
        </div>

        <!-- ══════ INSPECTOR ══════ -->
        <aside ref="inspector" class="inspector" tabindex="-1" aria-label="Detalhes da pessoa">
          <transition name="fade" mode="out-in">
            <div v-if="inspectingUser" :key="inspectingUser.uid">
              <div class="inspector-top">
                <span class="inspector-badge">Registro de Diretório</span>
                <button class="inspector-close" aria-label="Fechar detalhes e retornar à lista" @click="closeInspector">
                  <X :size="14" />
                </button>
              </div>

              <div class="inspector-person" style="border-bottom: none; margin-bottom: 12px; padding-bottom: 12px;">
                <div
                  class="inspector-avatar"
                  :style="{ '--av-from': avatarColor(inspectingUser.cn).from, '--av-to': avatarColor(inspectingUser.cn).to }"
                >{{ initials(inspectingUser.cn) }}</div>
                <div class="inspector-name-block">
                  <h3 class="inspector-name">{{ inspectingUser.cn }}</h3>
                  <div class="inspector-meta">{{ inspectingUser.title || 'Colaborador' }}</div>
                  <div class="inspector-meta-mono">{{ inspectingUser.uid }}</div>
                  <button
                    class="pill-btn"
                    style="margin-top: 8px;"
                    @click="openEditModal"
                  >
                    <Edit :size="11" /> Editar Perfil
                  </button>
                </div>
              </div>

              <div class="inspector-section" aria-label="Gerenciar foto">
                <UdmUserPhoto :key="inspectingUser.uid" :uid="inspectingUser.uid" :initials="initials(inspectingUser.cn)" />
              </div>

              <!-- Inspector Navigation Sub-Tabs -->
              <div class="inspector-tabs" style="display: flex; gap: 4px; border-bottom: 1px solid var(--border); margin-bottom: 20px; padding-bottom: 2px;">
                <button
                  v-for="tab in ['ldap', 'person', 'settings']"
                  :key="tab"
                  :class="['pill-btn', { active: activeInspectorTab === tab }]"
                  :aria-pressed="activeInspectorTab === tab"
                  @click="activeInspectorTab = tab"
                >
                  {{ tab === 'ldap' ? 'Acessos' : tab === 'person' ? 'Ficha pessoal' : 'Preferências' }}
                </button>
              </div>

              <!-- TAB 1: ACCESS & GROUPS -->
              <div v-if="activeInspectorTab === 'ldap'">
                <!-- DN -->
                <div class="inspector-section">
                  <h4 class="inspector-section-title">
                    <Terminal :size="13" /> Distinguished Name
                  </h4>
                  <div class="dn-box">{{ inspectingUser.dn }}</div>
                </div>

                <!-- Contact -->
                <div class="inspector-section" v-if="inspectingUser.mail || inspectingUser.phone || inspectingUser.mobile">
                  <h4 class="inspector-section-title">
                    <Mail :size="13" /> Contato
                  </h4>
                  <div class="dn-box" style="line-height: 1.8;">
                    <div v-if="inspectingUser.mail" style="display: flex; align-items: center; gap: 6px;">
                      <span style="color: var(--text-3); font-size: 11px; width: 44px;">E-mail:</span>
                      <span>{{ inspectingUser.mail }}</span>
                    </div>
                    <div v-if="inspectingUser.phone" style="display: flex; align-items: center; gap: 6px;">
                      <span style="color: var(--text-3); font-size: 11px; width: 44px;">Fixo:</span>
                      <span>{{ inspectingUser.phone }}</span>
                    </div>
                    <div v-if="inspectingUser.mobile" style="display: flex; align-items: center; gap: 6px;">
                      <span style="color: var(--text-3); font-size: 11px; width: 44px;">Celular:</span>
                      <span>{{ inspectingUser.mobile }}</span>
                    </div>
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
                        <span class="tg">
                          <input
                            type="checkbox"
                            :checked="isUserInGroup(inspectingUser, group)"
                            :disabled="toggling.groupDn === group.dn"
                            @click.prevent="handleToggleMember(inspectingUser, group, isUserInGroup(inspectingUser, group))"
                          />
                          <span class="tg-knob"></span>
                        </span>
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

              <!-- TAB 2: PERSONAL PROFILE (ntlPerson.schema) -->
              <div v-else-if="activeInspectorTab === 'person'">
                <!-- CPF Principal -->
                <div class="inspector-section">
                  <h4 class="inspector-section-title" style="color: var(--text-1); font-weight: 700;">
                    <CheckCircle :size="13" style="color: var(--green);" /> Chave Cadastral (CPF)
                  </h4>
                  <div class="dn-box" style="display: flex; justify-content: space-between; align-items: center; background: var(--green-bg); border-color: var(--green-border);">
                    <span style="font-size: 15px; font-weight: 700; color: var(--text-1); font-family: var(--font-mono);">
                      {{ inspectingUser.brCpf || 'NÃO CADASTRADO' }}
                    </span>
                    <span v-if="inspectingUser.brCpf" class="tag tag-git" style="font-size: 10px;">VALIDADO</span>
                    <span v-else class="tag tag-fw" style="font-size: 10px;">PENDENTE</span>
                  </div>
                </div>

                <!-- Ficha Funcional -->
                <div class="inspector-section">
                  <h4 class="inspector-section-title"><BookOpen :size="13" /> Ficha Funcional</h4>
                  <div class="dn-box" style="line-height: 1.8; font-size: 11px;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px; border-bottom: 1px dashed var(--border); padding-bottom: 4px;">
                      <span style="color: var(--text-3);">Matrícula:</span>
                      <span class="mono" style="color: var(--text-1);">{{ inspectingUser.ntlMatricula || '—' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px; border-bottom: 1px dashed var(--border); padding-bottom: 4px;">
                      <span style="color: var(--text-3);">Matrícula eSocial:</span>
                      <span class="mono" style="color: var(--text-1);">{{ inspectingUser.ntlMatriculaESocial || '—' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px; border-bottom: 1px dashed var(--border); padding-bottom: 4px;">
                      <span style="color: var(--text-3);">Admissão:</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlDataAdmissao || inspectingUser.ntlDataContratacao || '—' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px; border-bottom: 1px dashed var(--border); padding-bottom: 4px;">
                      <span style="color: var(--text-3);">Cargo Oficial:</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlCargo || inspectingUser.title || '—' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px; border-bottom: 1px dashed var(--border); padding-bottom: 4px;">
                      <span style="color: var(--text-3);">CBO / C.Custo:</span>
                      <span class="mono" style="color: var(--text-1);">{{ inspectingUser.ntlCbo || '—' }} / {{ inspectingUser.ntlCentroCusto || '—' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px; border-bottom: 1px dashed var(--border); padding-bottom: 4px;">
                      <span style="color: var(--text-3);">Alocado em (Cliente):</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlClienteAlocado || 'Uso Interno' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px; border-bottom: 1px dashed var(--border); padding-bottom: 4px;">
                      <span style="color: var(--text-3);">Escolaridade:</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlGrauInstrucao || '—' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px; border-bottom: 1px dashed var(--border); padding-bottom: 4px;">
                      <span style="color: var(--text-3);">Salário Base / FGTS:</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlSalarioInicial ? `R$ ${inspectingUser.ntlSalarioInicial}` : '—' }} / {{ inspectingUser.ntlFgts || '—' }}</span>
                    </div>
                  </div>
                </div>

                <!-- Documentos Adicionais -->
                <div class="inspector-section" v-if="inspectingUser.ntlRg || inspectingUser.ntlCtps || inspectingUser.ntlPis">
                  <h4 class="inspector-section-title"><Shield :size="13" /> Documentos</h4>
                  <div class="dn-box" style="line-height: 1.8; font-size: 11px;">
                    <div v-if="inspectingUser.ntlRg" style="display: flex; justify-content: space-between;">
                      <span style="color: var(--text-3);">RG:</span>
                      <span class="mono" style="color: var(--text-1);">{{ inspectingUser.ntlRg }}</span>
                    </div>
                    <div v-if="inspectingUser.ntlCtps" style="display: flex; justify-content: space-between;">
                      <span style="color: var(--text-3);">CTPS:</span>
                      <span class="mono" style="color: var(--text-1);">{{ inspectingUser.ntlCtps }}</span>
                    </div>
                    <div v-if="inspectingUser.ntlPis" style="display: flex; justify-content: space-between;">
                      <span style="color: var(--text-3);">PIS/PASEP:</span>
                      <span class="mono" style="color: var(--text-1);">{{ inspectingUser.ntlPis }}</span>
                    </div>
                  </div>
                </div>

                <!-- Biografia e Informações Pessoais -->
                <div class="inspector-section">
                  <h4 class="inspector-section-title"><Heart :size="13" /> Identidade & Bio</h4>
                  <div class="dn-box" style="font-size: 11px; line-height: 1.6;">
                    <div v-if="inspectingUser.ntlPronouns" style="margin-bottom: 8px;">
                      <span style="color: var(--text-3); font-size: 10px; display: block; text-transform: uppercase;">Pronomes & Fonética</span>
                      <strong>{{ inspectingUser.ntlPronouns }}</strong>
                      <span v-if="inspectingUser.ntlPronunciation" style="color: var(--text-3); font-style: italic;"> ({{ inspectingUser.ntlPronunciation }})</span>
                    </div>
                    <div v-if="inspectingUser.ntlBiography" style="margin-bottom: 8px; border-top: 1px solid var(--border); padding-top: 8px;">
                      <span style="color: var(--text-3); font-size: 10px; display: block; text-transform: uppercase; margin-bottom: 4px;">Biografia</span>
                      <p style="color: var(--text-2); font-style: italic;">"{{ inspectingUser.ntlBiography }}"</p>
                    </div>
                    <div style="border-top: 1px solid var(--border); padding-top: 8px; font-size: 10px; line-height: 1.6;">
                      <div style="display: flex; justify-content: space-between;">
                        <span style="color: var(--text-3);">Nascimento:</span>
                        <span style="color: var(--text-1);">{{ inspectingUser.ntlDataNascimento || '—' }}</span>
                      </div>
                      <div style="display: flex; justify-content: space-between;">
                        <span style="color: var(--text-3);">Origem:</span>
                        <span style="color: var(--text-1);">{{ inspectingUser.ntlNaturalidade || '—' }} ({{ inspectingUser.ntlNacionalidade || 'Brasileiro' }})</span>
                      </div>
                      <div v-if="inspectingUser.ntlEndereco" style="margin-top: 4px;">
                        <span style="color: var(--text-3); display:block;">Endereço:</span>
                        <span style="color: var(--text-2); font-size: 10px;">{{ inspectingUser.ntlEndereco }}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Redes Sociais -->
                <div class="inspector-section">
                  <h4 class="inspector-section-title"><Globe :size="13" /> Redes e Integração</h4>
                  <div class="dn-box" style="font-size: 11px; line-height: 1.8;">
                    <div v-if="profileUrl(inspectingUser.ntlLinkLinkedin)" style="display:flex; justify-content:space-between;">
                      <span style="color: var(--text-3);">LinkedIn:</span>
                      <a :href="profileUrl(inspectingUser.ntlLinkLinkedin)" target="_blank" rel="noopener noreferrer" style="color: var(--indigo); text-decoration: underline;">Conectar ↗</a>
                    </div>
                    <div v-if="profileUrl(inspectingUser.ntlLinkGithub)" style="display:flex; justify-content:space-between;">
                      <span style="color: var(--text-3);">GitHub:</span>
                      <a :href="profileUrl(inspectingUser.ntlLinkGithub)" target="_blank" rel="noopener noreferrer" style="color: var(--green); text-decoration: underline;">@{{ inspectingUser.uid }} ↗</a>
                    </div>
                    <div v-if="inspectingUser.ntlLinkDiscord" style="display:flex; justify-content:space-between;">
                      <span style="color: var(--text-3);">Discord:</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlLinkDiscord }}</span>
                    </div>
                    <div v-if="inspectingUser.ntlLinkBluesky" style="display:flex; justify-content:space-between;">
                      <span style="color: var(--text-3);">Bluesky:</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlLinkBluesky }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- TAB 3: SYSTEM SETTINGS (ntlSettings.schema) -->
              <div v-else-if="activeInspectorTab === 'settings'">
                <!-- Preferências Gerais -->
                <div class="inspector-section">
                  <h4 class="inspector-section-title"><Settings :size="13" /> Configurações de Exibição</h4>
                  <div class="dn-box" style="line-height: 1.8; font-size: 11px;">
                    <div style="display: flex; justify-content: space-between;">
                      <span style="color: var(--text-3);">Fuso Horário:</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlTimeZone || 'America/Sao_Paulo' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                      <span style="color: var(--text-3);">Início da Semana:</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlFirstDayOfWeek === '0' ? 'Domingo (0)' : 'Segunda-feira (1)' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                      <span style="color: var(--text-3);">Formato de Hora:</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlTimeFormat || '24h' }}</span>
                    </div>
                  </div>
                </div>

                <!-- Cotas e Desenvolvimento -->
                <div class="inspector-section">
                  <h4 class="inspector-section-title"><Cloud :size="13" /> Cotas e Limites</h4>
                  <div class="dn-box" style="line-height: 1.8; font-size: 11px;">
                    <div style="display: flex; justify-content: space-between;">
                      <span style="color: var(--text-3);">Cota Nextcloud:</span>
                      <span style="color: var(--text-1); font-weight: 600;">{{ inspectingUser.ntlNextcloudQuota || '10GB' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                      <span style="color: var(--text-3);">Cota GitLab:</span>
                      <span style="color: var(--text-1);">{{ inspectingUser.ntlGitLabQuota || 'Ilimitada' }}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                      <span style="color: var(--text-3);">Git Commit Email:</span>
                      <span style="color: var(--text-1); font-family: var(--font-mono); font-size: 11px;">{{ inspectingUser.ntlGitCommitEmail || inspectingUser.mail || '—' }}</span>
                    </div>
                  </div>
                </div>

                <!-- Flags de Privacidade e UI -->
                <div class="inspector-section">
                  <h4 class="inspector-section-title"><Shield :size="13" /> Privacidade & Recursos</h4>
                  <div class="dn-box" style="line-height: 2.0; font-size: 11px;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                      <span style="color: var(--text-3);">Exibir Datas Relativas:</span>
                      <span :class="['tag', inspectingUser.ntlRelativeDateTime === '1' ? 'tag-git' : 'tag-default']" style="font-size: 10px;">
                        {{ inspectingUser.ntlRelativeDateTime === '1' ? 'ATIVO' : 'DESATIVADO' }}
                      </span>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 4px;">
                      <span style="color: var(--text-3);">Perfil Privado (OIDC):</span>
                      <span :class="['tag', inspectingUser.ntlProfilePrivate === '1' ? 'tag-fw' : 'tag-default']" style="font-size: 10px;">
                        {{ inspectingUser.ntlProfilePrivate === '1' ? 'PRIVADO' : 'PÚBLICO' }}
                      </span>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 4px;">
                      <span style="color: var(--text-3);">Ocultar Contribuições:</span>
                      <span :class="['tag', inspectingUser.ntlPrivateContributions === '1' ? 'tag-fw' : 'tag-default']" style="font-size: 10px;">
                        {{ inspectingUser.ntlPrivateContributions === '1' ? 'OCULTADO' : 'VISÍVEL' }}
                      </span>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 4px;">
                      <span style="color: var(--text-3);">Exibir Conquistas/Medalhas:</span>
                      <span :class="['tag', inspectingUser.ntlShowAchievements === '1' ? 'tag-git' : 'tag-default']" style="font-size: 10px;">
                        {{ inspectingUser.ntlShowAchievements === '1' ? 'ATIVO' : 'DESATIVADO' }}
                      </span>
                    </div>
                  </div>
                </div>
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

      <div class="watermark">ID NTL · Diretório de identidades</div>
    </main>

    <!-- ════════════ MODAL: CRIAR USUÁRIO ════════════ -->
    <transition name="modal">
      <div v-if="createModalOpen" class="modal-overlay" @click.self="closeCreateModal">
        <div role="dialog" aria-modal="true" aria-labelledby="title-create" tabindex="-1" class="modal" style="max-width: 680px;">
          <div class="modal-head">
            <div class="modal-title-group">
              <div class="modal-icon"><UserPlus :size="18" /></div>
              <div>
                <h2 id="title-create" class="modal-title">Nova pessoa</h2>
                <p class="modal-subtitle">
                  {{ createStep === 1 ? 'Cadastre e personalize a identidade do novo colaborador' : 'Revise antes de confirmar' }}
                </p>
              </div>
            </div>
            <button class="modal-close" aria-label="Fechar janela" @click="closeCreateModal" :disabled="createSubmitting">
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
          <div v-if="createStep === 1" class="modal-body" style="padding-top: 16px;">
            <!-- Abas de Cadastro -->
            <div class="form-tabs">
              <button
                v-for="tab in ['acesso', 'person', 'settings']"
                :key="tab"
                :class="['tab-btn', { active: activeCreateTab === tab }]"
                @click="activeCreateTab = tab"
              >
                {{ tab === 'acesso' ? '1. Acesso & Contato' : tab === 'person' ? '2. Ficha Pessoal (ntlPerson)' : '3. Preferências (ntlSettings)' }}
              </button>
            </div>

            <!-- TAB 1: ACESSOS BÁSICOS -->
            <div v-if="activeCreateTab === 'acesso'" class="form-grid">
              <div class="field">
                <label for="createForm-uid">Usuário (uid) <span class="req">*</span></label>
                <input id="createForm-uid" v-model="createForm.uid" type="text" placeholder="joao.silva" class="input" />
              </div>
              <div class="field">
                <label for="createForm-password">Senha inicial <span class="req">*</span></label>
                <input id="createForm-password" v-model="createForm.password" type="password" autocomplete="new-password" placeholder="Senha temporária" class="input" />
              </div>
              <div class="field">
                <label for="createForm-givenName">Primeiro Nome <span class="req">*</span></label>
                <input id="createForm-givenName" v-model="createForm.givenName" type="text" placeholder="João" class="input" />
              </div>
              <div class="field">
                <label for="createForm-sn">Sobrenome <span class="req">*</span></label>
                <input id="createForm-sn" v-model="createForm.sn" type="text" placeholder="Silva" class="input" />
              </div>
              <div class="field">
                <label for="createForm-mail">E-mail Institucional <span class="req">*</span></label>
                <input id="createForm-mail" v-model="createForm.mail" type="email" placeholder="joao.silva@ntl.com.br" class="input" />
              </div>
              <div class="field">
                <label for="createForm-title">Cargo / Função</label>
                <input id="createForm-title" v-model="createForm.title" type="text" placeholder="Desenvolvedor Full Stack" class="input" />
              </div>
              <div class="field">
                <label for="createForm-department">Departamento</label>
                <input id="createForm-department" v-model="createForm.department" type="text" placeholder="Tecnologia" class="input" />
              </div>
              <div class="field">
                <label for="createForm-phone">Telefone Comercial / Ramal</label>
                <input id="createForm-phone" v-model="createForm.phone" type="text" placeholder="+55 11 3232-0000" class="input" />
              </div>
              <div class="field">
                <label for="createForm-mobile">Telefone Celular</label>
                <input id="createForm-mobile" v-model="createForm.mobile" type="text" placeholder="+55 11 99999-0000" class="input" />
              </div>
            </div>

            <!-- TAB 2: EXTENSÕES DE PERFIL (ntlPerson.schema) -->
            <div v-else-if="activeCreateTab === 'person'" class="form-grid">
              <!-- CPF com validação -->
              <div class="field" style="grid-column: 1 / -1;">
                <label>CPF (Validação de Existência) <span class="req">*</span></label>
                <div style="position: relative; display: flex; align-items: center;">
                  <input
                    :value="createForm.brCpf"
                    @input="onCpfInput($event, 'create')"
                    type="text"
                    placeholder="000.000.000-00"
                    class="input w-full"
                    style="padding-right: 40px;"
                  />
                  <div style="position: absolute; right: 12px; display: flex; align-items: center; justify-content: center;">
                    <Loader2 v-if="cpfChecking" :size="16" class="spin-icon text-zinc-400" />
                    <CheckCircle v-else-if="createForm.brCpf && cpfValid" :size="16" class="text-emerald-400" />
                    <XCircle v-else-if="createForm.brCpf && !cpfValid" :size="16" class="text-rose-400" />
                  </div>
                </div>
                <p v-if="cpfError" class="text-[10px] text-rose-400 mt-1 font-mono" style="margin-top: 4px;">{{ cpfError }}</p>
                <p v-else-if="createForm.brCpf && cpfValid" class="text-[10px] text-emerald-400 mt-1 font-mono" style="margin-top: 4px;">✓ CPF disponível no diretório</p>
              </div>

              <div class="field">
                <label for="createForm-ntlMatricula">Matrícula Interna</label>
                <input id="createForm-ntlMatricula" v-model="createForm.ntlMatricula" type="text" placeholder="NTL-4091" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlMatriculaESocial">Matrícula eSocial</label>
                <input id="createForm-ntlMatriculaESocial" v-model="createForm.ntlMatriculaESocial" type="text" placeholder="ESOC-4091" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlDataAdmissao">Data de Admissão</label>
                <input id="createForm-ntlDataAdmissao" v-model="createForm.ntlDataAdmissao" type="date" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlDataNascimento">Data de Nascimento</label>
                <input id="createForm-ntlDataNascimento" v-model="createForm.ntlDataNascimento" type="date" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlNacionalidade">Nacionalidade</label>
                <input id="createForm-ntlNacionalidade" v-model="createForm.ntlNacionalidade" type="text" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlNaturalidade">Naturalidade / UF</label>
                <input id="createForm-ntlNaturalidade" v-model="createForm.ntlNaturalidade" type="text" placeholder="São Paulo/SP" class="input" />
              </div>
              <div class="field" style="grid-column: 1 / -1;">
                <label for="createForm-ntlEndereco">Endereço Residencial Completo</label>
                <input id="createForm-ntlEndereco" v-model="createForm.ntlEndereco" type="text" placeholder="Rua das Nogueiras, 123 - Jardins, São Paulo/SP" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlNomeMae">Nome da Mãe</label>
                <input id="createForm-ntlNomeMae" v-model="createForm.ntlNomeMae" type="text" placeholder="Maria da Silva" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlNomePai">Nome do Pai</label>
                <input id="createForm-ntlNomePai" v-model="createForm.ntlNomePai" type="text" placeholder="José da Silva" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlNomeConjuge">Nome do Cônjuge</label>
                <input id="createForm-ntlNomeConjuge" v-model="createForm.ntlNomeConjuge" type="text" placeholder="Ana Silva" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlGrauInstrucao">Grau de Instrução</label>
                <input id="createForm-ntlGrauInstrucao" v-model="createForm.ntlGrauInstrucao" type="text" placeholder="Ensino Superior Completo" class="input" />
              </div>

              <!-- Documentos -->
              <div class="field">
                <label for="createForm-ntlRg">RG / Órgão Emissor</label>
                <input id="createForm-ntlRg" v-model="createForm.ntlRg" type="text" placeholder="12.345.678-9 SSP" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlCtps">CTPS (Carteira de Trabalho)</label>
                <input id="createForm-ntlCtps" v-model="createForm.ntlCtps" type="text" placeholder="1234567 Série 001" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlPis">PIS / PASEP</label>
                <input id="createForm-ntlPis" v-model="createForm.ntlPis" type="text" placeholder="123.45678.90-1" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlCbo">CBO (Classificação Ocupacional)</label>
                <input id="createForm-ntlCbo" v-model="createForm.ntlCbo" type="text" placeholder="2124-05" class="input" />
              </div>

              <!-- Financeiro & Grade -->
              <div class="field">
                <label for="createForm-ntlCentroCusto">Centro de Custo</label>
                <input id="createForm-ntlCentroCusto" v-model="createForm.ntlCentroCusto" type="text" placeholder="CC-TEC-01" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlHorarioTrabalho">Grade Horária / Turno</label>
                <input id="createForm-ntlHorarioTrabalho" v-model="createForm.ntlHorarioTrabalho" type="text" placeholder="09:00 as 18:00 (Seg a Sex)" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlSalarioInicial">Salário Inicial (R$)</label>
                <input id="createForm-ntlSalarioInicial" v-model="createForm.ntlSalarioInicial" type="text" placeholder="8500.00" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlFgts">Opção FGTS / Banco</label>
                <input id="createForm-ntlFgts" v-model="createForm.ntlFgts" type="text" placeholder="Caixa Econômica" class="input" />
              </div>

              <!-- Identidade e Bio -->
              <div class="field">
                <label for="createForm-ntlPronouns">Pronomes de Preferência</label>
                <input id="createForm-ntlPronouns" v-model="createForm.ntlPronouns" type="text" placeholder="Ele/Dele, Ela/Dela" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlPronunciation">Pronúncia Fonética do Nome</label>
                <input id="createForm-ntlPronunciation" v-model="createForm.ntlPronunciation" type="text" placeholder="joh-OW" class="input" />
              </div>
              <div class="field" style="grid-column: 1 / -1;">
                <label for="createForm-ntlBiography">Biografia Curta / Apresentação</label>
                <textarea id="createForm-ntlBiography" v-model="createForm.ntlBiography" placeholder="Breve biografia sobre a carreira e especialidades..." class="input" style="height: 60px; resize: none;"></textarea>
              </div>

              <!-- Redes Sociais -->
              <div class="field">
                <label for="createForm-ntlLinkLinkedin">Link LinkedIn</label>
                <input id="createForm-ntlLinkLinkedin" v-model="createForm.ntlLinkLinkedin" type="text" placeholder="https://linkedin.com/in/joao" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlLinkGithub">Link GitHub</label>
                <input id="createForm-ntlLinkGithub" v-model="createForm.ntlLinkGithub" type="text" placeholder="https://github.com/joao" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlLinkDiscord">Usuário Discord</label>
                <input id="createForm-ntlLinkDiscord" v-model="createForm.ntlLinkDiscord" type="text" placeholder="joao#1234" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlLinkBluesky">Link Bluesky</label>
                <input id="createForm-ntlLinkBluesky" v-model="createForm.ntlLinkBluesky" type="text" placeholder="joao.bsky.social" class="input" />
              </div>
            </div>

            <!-- TAB 3: PREFERÊNCIAS DO SISTEMA (ntlSettings.schema) -->
            <div v-else-if="activeCreateTab === 'settings'" class="form-grid">
              <div class="field">
                <label for="createForm-ntlTimeZone">Fuso Horário (Timezone)</label>
                <input id="createForm-ntlTimeZone" v-model="createForm.ntlTimeZone" type="text" placeholder="America/Sao_Paulo" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlFirstDayOfWeek">Primeiro Dia da Semana</label>
                <select id="createForm-ntlFirstDayOfWeek" v-model="createForm.ntlFirstDayOfWeek" class="input" style="background-color: var(--bg);">
                  <option value="0">Domingo (0)</option>
                  <option value="1">Segunda-feira (1)</option>
                  <option value="6">Sábado (6)</option>
                </select>
              </div>
              <div class="field">
                <label for="createForm-ntlTimeFormat">Formato de Hora</label>
                <select id="createForm-ntlTimeFormat" v-model="createForm.ntlTimeFormat" class="input" style="background-color: var(--bg);">
                  <option value="24h">24 horas (Ex: 14:30)</option>
                  <option value="12h">12 horas (Ex: 02:30 PM)</option>
                </select>
              </div>
              <div class="field">
                <label for="createForm-ntlGitCommitEmail">E-mail Pessoal Git Commit</label>
                <input id="createForm-ntlGitCommitEmail" v-model="createForm.ntlGitCommitEmail" type="email" placeholder="dev@joaosilva.com.br" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlNextcloudQuota">Cota de Armazenamento Nextcloud</label>
                <input id="createForm-ntlNextcloudQuota" v-model="createForm.ntlNextcloudQuota" type="text" placeholder="15GB" class="input" />
              </div>
              <div class="field">
                <label for="createForm-ntlGitLabQuota">Cota do Repositório GitLab</label>
                <input id="createForm-ntlGitLabQuota" v-model="createForm.ntlGitLabQuota" type="text" placeholder="2GB" class="input" />
              </div>

              <!-- Boolean Flags (as standard OpenLDAP DirectoryString 0/1) -->
              <div class="field" style="grid-column: 1 / -1; margin-top: 12px; gap: 16px;">
                <label style="border-bottom: 1px solid var(--border); padding-bottom: 8px; display: block;">Parâmetros e Flags do Usuário</label>

                <div style="display: flex; flex-direction: column; gap: 14px;">
                  <label style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
                    <span style="font-size: 13px; color: var(--text-2);">Exibir datas relativas na interface (Ex: "Há 2 horas")</span>
                    <span class="tg">
                      <input
                        type="checkbox"
                        :checked="createForm.ntlRelativeDateTime === '1'"
                        @change="createForm.ntlRelativeDateTime = $event.target.checked ? '1' : '0'"
                      />
                      <span class="tg-knob"></span>
                    </span>
                  </label>

                  <label style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
                    <span style="font-size: 13px; color: var(--text-2);">Perfil Privado via Keycloak OIDC (Ocultar dados LDAP a terceiros)</span>
                    <span class="tg">
                      <input
                        type="checkbox"
                        :checked="createForm.ntlProfilePrivate === '1'"
                        @change="createForm.ntlProfilePrivate = $event.target.checked ? '1' : '0'"
                      />
                      <span class="tg-knob"></span>
                    </span>
                  </label>

                  <label style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
                    <span style="font-size: 13px; color: var(--text-2);">Ocultar estatísticas e contribuições privadas no dashboard</span>
                    <span class="tg">
                      <input
                        type="checkbox"
                        :checked="createForm.ntlPrivateContributions === '1'"
                        @change="createForm.ntlPrivateContributions = $event.target.checked ? '1' : '0'"
                      />
                      <span class="tg-knob"></span>
                    </span>
                  </label>

                  <label style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
                    <span style="font-size: 13px; color: var(--text-2);">Exibir medalhas e conquistas públicas no perfil</span>
                    <span class="tg">
                      <input
                        type="checkbox"
                        :checked="createForm.ntlShowAchievements === '1'"
                        @change="createForm.ntlShowAchievements = $event.target.checked ? '1' : '0'"
                      />
                      <span class="tg-knob"></span>
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <div class="modal-footer" style="margin-top: 32px;">
              <button class="btn-ghost" @click="closeCreateModal">Cancelar</button>
              <button class="btn-primary" @click="reviewCreate" :disabled="!canSubmitCreate">
                Revisar Registro <ChevronRight :size="14" />
              </button>
            </div>
          </div>

          <!-- STEP 2: CONFIRMAÇÃO E REVISÃO -->
          <div v-else class="modal-body">
            <div class="confirm-banner">
              <AlertTriangle :size="16" />
              <span>Confirme se os dados estão corretos. O usuário será provisionado com a classe estrutural e auxiliary ntlPerson e ntlSettings.</span>
            </div>

            <div class="review-grid" style="max-height: 480px; overflow-y: auto;">
              <div class="review-item">
                <span class="review-label">Usuário</span>
                <span class="review-value mono">@{{ createForm.uid }}</span>
              </div>
              <div class="review-item">
                <span class="review-label">Nome completo</span>
                <span class="review-value">{{ createForm.givenName }} {{ createForm.sn }}</span>
              </div>
              <div class="review-item" v-if="createForm.brCpf">
                <span class="review-label">CPF</span>
                <span class="review-value mono text-emerald-400">{{ createForm.brCpf }}</span>
              </div>
              <div class="review-item">
                <span class="review-label">E-mail</span>
                <span class="review-value">{{ createForm.mail }}</span>
              </div>
              <div class="review-item" v-if="createForm.title">
                <span class="review-label">Cargo</span>
                <span class="review-value">{{ createForm.title }}</span>
              </div>
              <div class="review-item" v-if="createForm.ntlMatricula">
                <span class="review-label">Matrícula</span>
                <span class="review-value mono">{{ createForm.ntlMatricula }}</span>
              </div>
              <div class="review-item" v-if="createForm.ntlTimeZone">
                <span class="review-label">Fuso Horário</span>
                <span class="review-value">{{ createForm.ntlTimeZone }}</span>
              </div>
              <div class="review-item">
                <span class="review-label">Privacidade do Perfil</span>
                <span class="review-value">{{ createForm.ntlProfilePrivate === '1' ? 'Privado' : 'Público' }}</span>
              </div>
            </div>

            <div class="modal-footer">
              <button class="btn-ghost" @click="createStep = 1" :disabled="createSubmitting">
                Voltar
              </button>
              <button class="btn-primary" @click="confirmCreate" :disabled="createSubmitting">
                <Loader2 v-if="createSubmitting" :size="14" class="spin-icon" />
                <CheckCircle v-else :size="14" />
                Confirmar e Gravar no LDAP
              </button>
            </div>
          </div>
        </div>
      </div>
    </transition>

    <!-- ════════════ MODAL: EDITAR PERFIL DO USUÁRIO ════════════ -->
    <transition name="modal">
      <div v-if="editModalOpen" class="modal-overlay" @click.self="closeEditModal">
        <div role="dialog" aria-modal="true" aria-labelledby="title-edit" tabindex="-1" class="modal" style="max-width: 680px;">
          <div class="modal-head">
            <div class="modal-title-group">
              <div class="modal-icon" style="background: rgba(99,102,241,0.06); border-color: rgba(99,102,241,0.2); color: var(--indigo);"><Edit :size="18" /></div>
              <div>
                <h2 id="title-edit" class="modal-title">Editar perfil</h2>
                <p class="modal-subtitle">@{{ editForm.uid }} — {{ editForm.cn }}</p>
              </div>
            </div>
            <button class="modal-close" aria-label="Fechar janela" @click="closeEditModal" :disabled="editSubmitting">
              <X :size="16" />
            </button>
          </div>

          <div class="modal-body" style="padding-top: 16px;">
            <!-- Abas de Edição -->
            <div class="form-tabs">
              <button
                v-for="tab in ['acesso', 'person', 'settings']"
                :key="tab"
                :class="['tab-btn', { active: activeEditTab === tab }]"
                @click="activeEditTab = tab"
              >
                {{ tab === 'acesso' ? '1. Identidade & Contato' : tab === 'person' ? '2. Ficha Pessoal (ntlPerson)' : '3. Preferências (ntlSettings)' }}
              </button>
            </div>

            <!-- TAB 1: DADOS DE IDENTIDADE & CONTATO -->
            <div v-if="activeEditTab === 'acesso'" class="form-grid">
              <div class="field">
                <label>Usuário (uid) <span style="color: var(--text-3);">(Não editável)</span></label>
                <input v-model="editForm.uid" type="text" readonly disabled class="input cursor-not-allowed opacity-65" />
              </div>
              <div class="field">
                <label for="editForm-mail">E-mail Principal <span class="req">*</span></label>
                <input id="editForm-mail" v-model="editForm.mail" type="email" class="input" />
              </div>
              <div class="field">
                <label for="editForm-givenName">Primeiro Nome <span class="req">*</span></label>
                <input id="editForm-givenName" v-model="editForm.givenName" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-sn">Sobrenome <span class="req">*</span></label>
                <input id="editForm-sn" v-model="editForm.sn" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-title">Cargo / Função</label>
                <input id="editForm-title" v-model="editForm.title" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-department">Departamento</label>
                <input id="editForm-department" v-model="editForm.department" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-phone">Telefone Comercial</label>
                <input id="editForm-phone" v-model="editForm.phone" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-mobile">Celular</label>
                <input id="editForm-mobile" v-model="editForm.mobile" type="text" class="input" />
              </div>
            </div>

            <!-- TAB 2: FICHA DE PERFIL PESSOAL (ntlPerson) -->
            <div v-else-if="activeEditTab === 'person'" class="form-grid">
              <!-- CPF com validação de edição -->
              <div class="field" style="grid-column: 1 / -1;">
                <label>CPF (Validação de Duplicidade) <span class="req">*</span></label>
                <div style="position: relative; display: flex; align-items: center;">
                  <input
                    :value="editForm.brCpf"
                    @input="onCpfInput($event, 'edit')"
                    type="text"
                    placeholder="000.000.000-00"
                    class="input w-full"
                    style="padding-right: 40px;"
                  />
                  <div style="position: absolute; right: 12px; display: flex; align-items: center; justify-content: center;">
                    <Loader2 v-if="cpfChecking" :size="16" class="spin-icon text-zinc-400" />
                    <CheckCircle v-else-if="editForm.brCpf && cpfValid" :size="16" class="text-emerald-400" />
                    <XCircle v-else-if="editForm.brCpf && !cpfValid" :size="16" class="text-rose-400" />
                  </div>
                </div>
                <p v-if="cpfError" class="text-[10px] text-rose-400 mt-1 font-mono" style="margin-top: 4px;">{{ cpfError }}</p>
                <p v-else-if="editForm.brCpf && cpfValid" class="text-[10px] text-emerald-400 mt-1 font-mono" style="margin-top: 4px;">✓ CPF disponível e sem duplicidade</p>
              </div>

              <div class="field">
                <label for="editForm-ntlMatricula">Matrícula Interna</label>
                <input id="editForm-ntlMatricula" v-model="editForm.ntlMatricula" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlMatriculaESocial">Matrícula eSocial</label>
                <input id="editForm-ntlMatriculaESocial" v-model="editForm.ntlMatriculaESocial" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlDataAdmissao">Data de Admissão</label>
                <input id="editForm-ntlDataAdmissao" v-model="editForm.ntlDataAdmissao" type="date" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlDataNascimento">Data de Nascimento</label>
                <input id="editForm-ntlDataNascimento" v-model="editForm.ntlDataNascimento" type="date" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlNacionalidade">Nacionalidade</label>
                <input id="editForm-ntlNacionalidade" v-model="editForm.ntlNacionalidade" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlNaturalidade">Naturalidade / UF</label>
                <input id="editForm-ntlNaturalidade" v-model="editForm.ntlNaturalidade" type="text" class="input" />
              </div>
              <div class="field" style="grid-column: 1 / -1;">
                <label for="editForm-ntlEndereco">Endereço Residencial Completo</label>
                <input id="editForm-ntlEndereco" v-model="editForm.ntlEndereco" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlNomeMae">Nome da Mãe</label>
                <input id="editForm-ntlNomeMae" v-model="editForm.ntlNomeMae" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlNomePai">Nome do Pai</label>
                <input id="editForm-ntlNomePai" v-model="editForm.ntlNomePai" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlNomeConjuge">Nome do Cônjuge</label>
                <input id="editForm-ntlNomeConjuge" v-model="editForm.ntlNomeConjuge" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlGrauInstrucao">Grau de Instrução</label>
                <input id="editForm-ntlGrauInstrucao" v-model="editForm.ntlGrauInstrucao" type="text" class="input" />
              </div>

              <!-- Documentos -->
              <div class="field">
                <label for="editForm-ntlRg">RG / Órgão Emissor</label>
                <input id="editForm-ntlRg" v-model="editForm.ntlRg" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlCtps">CTPS (Carteira de Trabalho)</label>
                <input id="editForm-ntlCtps" v-model="editForm.ntlCtps" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlPis">PIS / PASEP</label>
                <input id="editForm-ntlPis" v-model="editForm.ntlPis" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlCbo">CBO (Classificação Ocupacional)</label>
                <input id="editForm-ntlCbo" v-model="editForm.ntlCbo" type="text" class="input" />
              </div>

              <!-- CCusto, Salário, Horário -->
              <div class="field">
                <label for="editForm-ntlCentroCusto">Centro de Custo</label>
                <input id="editForm-ntlCentroCusto" v-model="editForm.ntlCentroCusto" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlHorarioTrabalho">Grade Horária</label>
                <input id="editForm-ntlHorarioTrabalho" v-model="editForm.ntlHorarioTrabalho" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlSalarioInicial">Salário Inicial</label>
                <input id="editForm-ntlSalarioInicial" v-model="editForm.ntlSalarioInicial" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlFgts">Opção FGTS / Banco</label>
                <input id="editForm-ntlFgts" v-model="editForm.ntlFgts" type="text" class="input" />
              </div>

              <!-- Identidade e Bio -->
              <div class="field">
                <label for="editForm-ntlPronouns">Pronomes</label>
                <input id="editForm-ntlPronouns" v-model="editForm.ntlPronouns" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlPronunciation">Pronúncia do Nome</label>
                <input id="editForm-ntlPronunciation" v-model="editForm.ntlPronunciation" type="text" class="input" />
              </div>
              <div class="field" style="grid-column: 1 / -1;">
                <label for="editForm-ntlBiography">Biografia / Apresentação</label>
                <textarea id="editForm-ntlBiography" v-model="editForm.ntlBiography" class="input" style="height: 60px; resize: none;"></textarea>
              </div>

              <!-- Redes Sociais -->
              <div class="field">
                <label for="editForm-ntlLinkLinkedin">Link LinkedIn</label>
                <input id="editForm-ntlLinkLinkedin" v-model="editForm.ntlLinkLinkedin" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlLinkGithub">Link GitHub</label>
                <input id="editForm-ntlLinkGithub" v-model="editForm.ntlLinkGithub" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlLinkDiscord">Usuário Discord</label>
                <input id="editForm-ntlLinkDiscord" v-model="editForm.ntlLinkDiscord" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlLinkBluesky">Link Bluesky</label>
                <input id="editForm-ntlLinkBluesky" v-model="editForm.ntlLinkBluesky" type="text" class="input" />
              </div>
            </div>

            <!-- TAB 3: CONFIGURAÇÕES DE PREFERÊNCIAS (ntlSettings) -->
            <div v-else-if="activeEditTab === 'settings'" class="form-grid">
              <div class="field">
                <label for="editForm-ntlTimeZone">Fuso Horário</label>
                <input id="editForm-ntlTimeZone" v-model="editForm.ntlTimeZone" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlFirstDayOfWeek">Primeiro Dia da Semana</label>
                <select id="editForm-ntlFirstDayOfWeek" v-model="editForm.ntlFirstDayOfWeek" class="input" style="background-color: var(--bg);">
                  <option value="0">Domingo (0)</option>
                  <option value="1">Segunda-feira (1)</option>
                  <option value="6">Sábado (6)</option>
                </select>
              </div>
              <div class="field">
                <label for="editForm-ntlTimeFormat">Formato de Hora</label>
                <select id="editForm-ntlTimeFormat" v-model="editForm.ntlTimeFormat" class="input" style="background-color: var(--bg);">
                  <option value="24h">24 horas</option>
                  <option value="12h">12 horas</option>
                </select>
              </div>
              <div class="field">
                <label for="editForm-ntlGitCommitEmail">E-mail Commit Git</label>
                <input id="editForm-ntlGitCommitEmail" v-model="editForm.ntlGitCommitEmail" type="email" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlNextcloudQuota">Cota Nextcloud</label>
                <input id="editForm-ntlNextcloudQuota" v-model="editForm.ntlNextcloudQuota" type="text" class="input" />
              </div>
              <div class="field">
                <label for="editForm-ntlGitLabQuota">Cota GitLab</label>
                <input id="editForm-ntlGitLabQuota" v-model="editForm.ntlGitLabQuota" type="text" class="input" />
              </div>

              <!-- Flags -->
              <div class="field" style="grid-column: 1 / -1; margin-top: 12px; gap: 16px;">
                <label style="border-bottom: 1px solid var(--border); padding-bottom: 8px; display: block;">Parâmetros e Flags do Usuário</label>

                <div style="display: flex; flex-direction: column; gap: 14px;">
                  <label style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
                    <span style="font-size: 13px; color: var(--text-2);">Exibir datas relativas na interface (Ex: "Há 2 horas")</span>
                    <span class="tg">
                      <input
                        type="checkbox"
                        :checked="editForm.ntlRelativeDateTime === '1'"
                        @change="editForm.ntlRelativeDateTime = $event.target.checked ? '1' : '0'"
                      />
                      <span class="tg-knob"></span>
                    </span>
                  </label>

                  <label style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
                    <span style="font-size: 13px; color: var(--text-2);">Perfil Privado via Keycloak OIDC (Ocultar dados LDAP a terceiros)</span>
                    <span class="tg">
                      <input
                        type="checkbox"
                        :checked="editForm.ntlProfilePrivate === '1'"
                        @change="editForm.ntlProfilePrivate = $event.target.checked ? '1' : '0'"
                      />
                      <span class="tg-knob"></span>
                    </span>
                  </label>

                  <label style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
                    <span style="font-size: 13px; color: var(--text-2);">Ocultar estatísticas e contribuições privadas no dashboard</span>
                    <span class="tg">
                      <input
                        type="checkbox"
                        :checked="editForm.ntlPrivateContributions === '1'"
                        @change="editForm.ntlPrivateContributions = $event.target.checked ? '1' : '0'"
                      />
                      <span class="tg-knob"></span>
                    </span>
                  </label>

                  <label style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
                    <span style="font-size: 13px; color: var(--text-2);">Exibir medalhas e conquistas públicas no perfil</span>
                    <span class="tg">
                      <input
                        type="checkbox"
                        :checked="editForm.ntlShowAchievements === '1'"
                        @change="editForm.ntlShowAchievements = $event.target.checked ? '1' : '0'"
                      />
                      <span class="tg-knob"></span>
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <div class="modal-footer" style="margin-top: 32px;">
              <button class="btn-ghost" @click="closeEditModal" :disabled="editSubmitting">Cancelar</button>
              <button class="btn-primary" @click="saveEdit" :disabled="editSubmitting || !canSubmitEdit">
                <Loader2 v-if="editSubmitting" :size="14" class="spin-icon" />
                <CheckCircle v-else :size="14" />
                Gravar Modificações
              </button>
            </div>
          </div>
        </div>
      </div>
    </transition>

    <!-- ════════════ MODAL: CONFIRMAR DESATIVAÇÃO ════════════ -->
    <transition name="modal">
      <div v-if="confirmModalOpen" class="modal-overlay" @click.self="cancelLockConfirm">
        <div role="dialog" aria-modal="true" aria-labelledby="title-confirm" tabindex="-1" class="modal modal-sm">
          <div class="modal-head">
            <div class="modal-title-group">
              <div class="modal-icon modal-icon-danger"><AlertTriangle :size="18" /></div>
              <div>
                <h2 id="title-confirm" class="modal-title">Desativar usuário</h2>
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
