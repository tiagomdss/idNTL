import { createError } from 'h3'

export function canonicalUid(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(value)) {
    throw createError({ statusCode: 400, statusMessage: 'Login invalido' })
  }
  return value.toLowerCase()
}

export function isListedAdmin(uid: string) {
  const list = (process.env.IDNTL_ADMIN_UIDS || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean)
  return list.length > 0 && list.includes(uid.toLowerCase())
}

export function escapeFilter(value: string) {
  return value.replace(/[\\*()\x00]/g, c => '\\' + c.charCodeAt(0).toString(16).padStart(2, '0'))
}

export function publicOrigin() {
  try {
    const u = new URL(process.env.IDNTL_PUBLIC_ORIGIN || '')
    if (u.origin !== process.env.IDNTL_PUBLIC_ORIGIN || !(
      u.protocol === 'https:' ||
      (process.env.NODE_ENV !== 'production' && u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
    )) throw Error()
    return u.origin
  } catch { throw createError({ statusCode: 503, statusMessage: 'Origem do ID NTL nao configurada' }) }
}
