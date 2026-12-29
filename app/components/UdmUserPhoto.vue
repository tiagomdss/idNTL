<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ uid: string; initials?: string }>()
const imageUrl = ref('')
const chosen = ref<File | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const chooseButton = ref<HTMLButtonElement | null>(null)
const loading = ref(false)
const saving = ref(false)
const problem = ref('')
const note = ref('')
const max = 5 * 1024 * 1024
let readController: AbortController | undefined
let active = false
let version = 0

const pathFor = (uid: string) => '/api/users/' + encodeURIComponent(uid) + '/photo'
function releaseImage() {
  if (imageUrl.value) URL.revokeObjectURL(imageUrl.value)
  imageUrl.value = ''
}
async function failure(res: Response) {
  const payload = await res.json().catch(() => null)
  if (typeof payload?.data?.detail === 'string') return payload.data.detail
  if (res.status === 401) return 'Sua sessão expirou. Entre novamente.'
  if (res.status === 403) return 'Sua conta não tem permissão para esta foto.'
  if (res.status === 413) return 'A foto excede o limite de tamanho.'
  if (res.status === 503) return 'O serviço de fotos está indisponível.'
  return 'Não foi possível concluir a operação com a foto.'
}
async function refresh() {
  readController?.abort()
  const controller = new AbortController()
  readController = controller
  const current = version
  loading.value = true
  problem.value = ''
  try {
    const res = await fetch(pathFor(props.uid), { signal: controller.signal, credentials: 'same-origin', cache: 'no-store' })
    if (!res.ok) throw new Error(await failure(res))
    if (res.status !== 204 && res.headers.get('content-type')?.split(';')[0] !== 'image/jpeg') throw new Error('Resposta de foto inválida.')
    const data = res.status === 204 ? null : await res.blob()
    if (!active || current !== version || controller.signal.aborted) return
    releaseImage()
    if (data) imageUrl.value = URL.createObjectURL(data)
  } catch (err) {
    if (active && current === version && !controller.signal.aborted)
      problem.value = err instanceof Error ? err.message : 'Não foi possível carregar a foto.'
  } finally {
    if (active && current === version && !controller.signal.aborted) loading.value = false
  }
}
function resetUser() {
  version++
  chosen.value = null
  if (fileInput.value) fileInput.value.value = ''
  saving.value = false
  note.value = ''
  releaseImage()
  void refresh()
}
watch(() => props.uid, () => { if (active) resetUser() }, { flush: 'sync' })
onMounted(() => { active = true; resetUser() })
onBeforeUnmount(() => { active = false; version++; readController?.abort(); releaseImage() })

function selectFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  chosen.value = null
  problem.value = ''
  note.value = ''
  if (!['image/jpeg','image/png'].includes(file.type)) { problem.value = 'Selecione um arquivo JPEG ou PNG.'; return }
  if (!file.size || file.size > max) { problem.value = 'Selecione uma foto de até 5 MiB.'; return }
  chosen.value = file
}
async function save() {
  if (saving.value || !chosen.value) return
  const current = version
  const uid = props.uid
  const file = chosen.value
  saving.value = true
  problem.value = ''
  note.value = ''
  try {
    const response = await fetch(pathFor(uid), {
      method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': file.type }, body: file
    })
    if (!response.ok) throw new Error(await failure(response))
    if ((await response.json())?.ok !== true) throw new Error('Não foi possível confirmar a gravação.')
    if (!active || version !== current) return
    chosen.value = null
    note.value = 'Foto salva no diretório.'
    await refresh()
  } catch (err) {
    if (active && version === current) problem.value = err instanceof Error ? err.message : 'Não foi possível salvar a foto.'
  } finally {
    if (active && version === current) {
      saving.value = false
      if (!chosen.value) { await nextTick(); chooseButton.value?.focus() }
    }
  }
}
</script>

<template>
  <section class="profile-photo" aria-label="Foto de perfil">
    <div class="photo-row">
      <div class="photo-frame">
        <img v-if="imageUrl" :src="imageUrl" alt="Foto de perfil" width="72" height="72">
        <span v-else aria-hidden="true">{{ initials || uid.slice(0, 2).toUpperCase() }}</span>
      </div>
      <div class="photo-controls">
        <strong>Foto de perfil</strong>
        <small>JPEG ou PNG · até 5 MiB</small>
        <input ref="fileInput" type="file" accept="image/jpeg,image/png" hidden @change="selectFile">
        <button ref="chooseButton" class="photo-btn" type="button" :disabled="saving" @click="fileInput?.click()">Escolher foto</button>
      </div>
    </div>
    <div v-if="chosen" class="photo-confirm">
      <span class="photo-filename">{{ chosen.name }}</span>
      <button type="button" class="photo-btn primary" :disabled="saving" @click="save">{{ saving ? 'Salvando…' : 'Salvar foto' }}</button>
      <button type="button" class="photo-btn" :disabled="saving" @click="chosen = null; chooseButton?.focus()">Cancelar</button>
    </div>
    <p role="status" aria-live="polite" class="photo-note">{{ note || (loading ? 'Carregando foto…' : '') }}</p>
    <div v-if="problem" class="photo-warning">
      <p role="alert">{{ problem }}</p>
      <button v-if="!chosen" type="button" class="photo-btn" :disabled="loading || saving" @click="refresh">Tentar carregar novamente</button>
    </div>
  </section>
</template>

<style scoped>
.profile-photo { display:grid; gap:.6rem; width:100%; min-width:0; color:var(--text-1); font-family:var(--font-sans); }
.photo-row, .photo-confirm { display:flex; align-items:center; flex-wrap:wrap; gap:.625rem; }
.photo-controls { display:grid; gap:.25rem; justify-items:start; min-width:0; }
.photo-controls small, .photo-filename { color:var(--text-2); }
.photo-filename { flex-basis:100%; overflow-wrap:anywhere; }
.photo-frame { display:grid; place-items:center; inline-size:4.5rem; block-size:4.5rem; overflow:hidden; border-radius:50%; background:var(--bg-hover); color:var(--text-1); font-weight:700; }
.photo-frame img { width:100%; height:100%; object-fit:cover; }
.photo-btn { min-height:44px; padding:.4rem .75rem; border:1px solid var(--field-border,var(--border)); border-radius:.5rem; background:var(--bg-soft); color:var(--text-1); font:inherit; font-size:.875rem; cursor:pointer; }
.photo-btn:hover:not(:disabled) { background:var(--bg-hover); }
.photo-btn:focus-visible { outline:2px solid var(--indigo); outline-offset:2px; }
.photo-btn.primary { background:var(--accent-fill,var(--indigo)); color:var(--on-accent,white); }
.photo-btn.primary:hover:not(:disabled) { background:var(--accent-fill,var(--indigo)); text-decoration:underline; }
.photo-btn:disabled { opacity:.6; cursor:wait; }
.photo-warning { display:grid; gap:.4rem; justify-items:start; padding:.5rem; color:var(--red); background:var(--red-bg); overflow-wrap:anywhere; }
.photo-note { color:var(--text-2); }
.photo-note:empty { display:none; }
</style>
