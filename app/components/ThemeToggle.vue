<script setup lang="ts">
import { Sun, Moon } from 'lucide-vue-next'
const { dark, toggle } = useIdTheme()
</script>

<template>
  <button type="button" class="theme-toggle-btn" :aria-pressed="dark" aria-label="Tema escuro"
          :title="dark ? 'Ativar tema claro' : 'Ativar tema escuro'" @click="toggle">
    <component :is="dark ? Sun : Moon" :size="18" aria-hidden="true" />
  </button>
</template>
