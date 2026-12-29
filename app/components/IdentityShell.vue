<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { Lock, Eye, EyeOff, LogOut, ArrowRight, ShieldCheck, Loader2 } from 'lucide-vue-next';
import '~/assets/css/main.css';
import '~/assets/css/identity-shell.css';

type Identity = { uid: string; displayName: string; isAdmin: boolean };
const user = ref<Identity | null>(null);
const checking = ref(true);
const pending = ref(false);
const signingOut = ref(false);
const uid = ref('');
const password = ref('');
const revealed = ref(false);
const errorMessage = ref('');
const accountMessage = ref('');
let generation = 0;
let interval: ReturnType<typeof setInterval>;
const status = (err: any) => Number(err?.statusCode || err?.status || err?.response?.status || 0);
const initials = computed(() => (user.value?.displayName || user.value?.uid || '?').trim().split(/\s+/).slice(0,2).map(s => s[0]?.toUpperCase()).join(''));

function sessionExpired() {
  generation++;
  user.value = null;
  errorMessage.value = 'Sua sessão terminou. Entre novamente para continuar.';
  password.value = '';
  revealed.value = false;
  checking.value = false;
}

async function checkSession(initial = false) {
  if (pending.value || signingOut.value || (!initial && !user.value)) return;
  const current = ++generation;
  try {
    const result = await $fetch<{user: Identity | null}>('/api/auth/me', {cache:'no-store'});
    if (current !== generation) return;
    if (!result.user && user.value) sessionExpired();
    else user.value = result.user || null;
  } catch (err: any) {
    if (current !== generation) return;
    if (user.value) sessionExpired();
    else if (![401,403].includes(status(err))) errorMessage.value = 'Não foi possível verificar a conexão. Tente entrar novamente.';
  } finally { if (current === generation) checking.value = false; }
}

async function login() {
  if (pending.value || !uid.value.trim() || !password.value) return;
  const current = ++generation;
  pending.value = true;
  errorMessage.value = '';
  try {
    const result = await $fetch<{user: Identity | null}>('/api/auth/login', { method:'POST', body:{uid:uid.value.trim(),password:password.value} });
    if (current !== generation) return;
    if (!result.user) { errorMessage.value = 'Não foi possível iniciar a sessão.'; return; }
    user.value = result.user;
    accountMessage.value = '';
    uid.value = '';
  } catch (err: any) {
    if (current !== generation) return;
    const code = status(err);
    errorMessage.value = code === 429 ? 'Muitas tentativas. Aguarde antes de tentar novamente.' : code >= 500 || !code ? 'O serviço de identidade está indisponível. Tente novamente mais tarde.' : 'Não foi possível entrar. Confira seu usuário e senha.';
  } finally { password.value=''; revealed.value=false; pending.value=false; }
}

async function logout() {
  if (signingOut.value) return;
  generation++;
  signingOut.value = true;
  user.value = null;
  try {
    await $fetch('/api/auth/logout',{method:'POST'});
    accountMessage.value = 'Sessão encerrada.';
    errorMessage.value = '';
  } catch { errorMessage.value='Não foi possível confirmar o encerramento. Feche a janela se estiver em um computador compartilhado.'; }
  finally { signingOut.value=false; password.value=''; }
}

function recheckVisible() { if (document.visibilityState==='visible' && user.value) void checkSession(); }
onMounted(() => {
  void checkSession(true);
  document.addEventListener('visibilitychange',recheckVisible);
  window.addEventListener('focus',recheckVisible);
  interval=setInterval(recheckVisible,60000);
});
onBeforeUnmount(() => { generation++; clearInterval(interval); document.removeEventListener('visibilitychange',recheckVisible); window.removeEventListener('focus',recheckVisible); });
</script>
<template>
  <div v-if="checking || signingOut" class="identity-stage identity-wait" role="status"><Loader2 :size="24" class="identity-spin" aria-hidden="true" />{{ signingOut ? 'Encerrando sua sessão…' : 'Verificando sua sessão…' }}</div>
  <AdminDirectory v-else-if="user?.isAdmin" :user="user" @logout="logout" @session-expired="sessionExpired" />
  <div v-else-if="user" class="identity-stage">
    <header class="identity-bar">
      <a class="identity-brand" href="/" aria-label="ID NTL, início"><img class="id-brand-light" src="/brand/id-ntl-claro.svg" alt="ID NTL" /><img class="id-brand-dark" src="/brand/id-ntl-escuro.svg" alt="ID NTL" /></a>
      <div class="identity-actions"><ThemeToggle/><button class="identity-secondary" type="button" @click="logout"><LogOut :size="16" aria-hidden="true"/> Sair</button></div>
    </header>
    <main class="identity-personal">
      <p class="identity-kicker">MINHA CONTA</p><h1>Olá, {{user.displayName || user.uid}}.</h1>
      <p class="identity-description">Gerencie sua foto de perfil. A administração do diretório é reservada às contas autorizadas.</p>
      <section class="identity-card identity-personal-card" aria-labelledby="personal-title">
        <div><h2 id="personal-title">{{user.displayName || user.uid}}</h2><p class="identity-description">@{{user.uid}}</p><p class="identity-safe"><ShieldCheck :size="16" aria-hidden="true"/> Identidade corporativa autenticada</p></div>
        <UdmUserPhoto :uid="user.uid" :initials="initials"/>
      </section>
    </main>
  </div>
  <div v-else class="identity-stage">
    <header class="identity-bar">
      <a class="identity-brand" href="/" aria-label="ID NTL, início"><img class="id-brand-light" src="/brand/id-ntl-claro.svg" alt="ID NTL" /><img class="id-brand-dark" src="/brand/id-ntl-escuro.svg" alt="ID NTL" /></a>
      <ThemeToggle/>
    </header>
    <main class="identity-login-main">
      <section class="identity-intro"><p class="identity-kicker">DIRETÓRIO CENTRAL · NOVA TECNOLOGIA</p><h1>Identidade e acesso.<br/><span>No mesmo lugar.</span></h1><p class="identity-description">Acesse com sua conta corporativa para gerenciar sua identidade e os recursos autorizados.</p><p class="identity-safe"><ShieldCheck :size="18" aria-hidden="true"/> Suas permissões definem o acesso.</p></section>
      <section class="identity-card" aria-labelledby="login-title">
        <span class="identity-card-icon"><Lock :size="24" aria-hidden="true"/></span>
        <h2 id="login-title">Entrar no ID NTL</h2><p class="identity-description">Use seu usuário e senha corporativos.</p>
        <form class="identity-form" @submit.prevent="login">
          <p v-if="errorMessage" class="identity-feedback identity-error" role="alert">{{errorMessage}}</p><p v-else-if="accountMessage" class="identity-feedback" role="status">{{accountMessage}}</p>
          <label for="identity-uid">Usuário</label><input id="identity-uid" v-model="uid" autocomplete="username" placeholder="nome.sobrenome" autocapitalize="none" spellcheck="false" required :disabled="pending"/>
          <label for="identity-password">Senha</label><div class="identity-input"><input id="identity-password" v-model="password" :type="revealed?'text':'password'" autocomplete="current-password" placeholder="Sua senha" required :disabled="pending"/><button class="identity-reveal" type="button" :aria-label="revealed?'Ocultar senha':'Mostrar senha'" :aria-pressed="revealed" @click="revealed=!revealed"><EyeOff v-if="revealed" :size="18" aria-hidden="true"/><Eye v-else :size="18" aria-hidden="true"/></button></div>
          <button class="identity-primary" :disabled="pending || !uid.trim() || !password" type="submit"><Loader2 v-if="pending" :size="18" class="identity-spin" aria-hidden="true"/>{{pending?'Entrando…':'Entrar'}}<ArrowRight v-if="!pending" :size="18" aria-hidden="true"/></button>
        </form>
      </section>
    </main>
    <footer class="identity-footer">ID NTL · Diretório de identidades</footer>
  </div>
</template>
