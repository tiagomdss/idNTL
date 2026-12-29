// useState keeps all theme controls in sync on each Nuxt application instance.
export function useIdTheme() {
  const dark = useState('id-ntl:dark', () => false)
  function apply(value: boolean) {
    dark.value = value
    if (import.meta.client) document.documentElement.classList.toggle('dark', value)
  }
  function toggle() {
    apply(!dark.value)
    try { localStorage.setItem('dark-mode', String(dark.value)) } catch { /* Storage can be disabled. */ }
  }
  return { dark, apply, toggle }
}
