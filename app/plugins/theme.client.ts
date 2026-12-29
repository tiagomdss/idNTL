export default defineNuxtPlugin((nuxt) => {
  const { apply } = useIdTheme()
  const system = matchMedia('(prefers-color-scheme: dark)')
  const restore = () => {
    let value: string | null = null
    try { value = localStorage.getItem('dark-mode') } catch { /* Respect OS preference. */ }
    apply(value === 'true' || value !== 'false' && system.matches)
  }
  // Keep the first Vue render consistent with server HTML.
  nuxt.hook('app:mounted', restore)
  window.addEventListener('storage', restore)
  system.addEventListener('change', restore)
})
