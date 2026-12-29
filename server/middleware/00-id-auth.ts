import { getRequestURL } from 'h3'
import { preventCache, requireAdmin, requireOrigin, requirePhotoAccess } from '../utils/id-auth'

export default defineEventHandler(async event => {
  const path = getRequestURL(event).pathname
  if (!/^\/api(?:\/|$)/i.test(path)) return
  preventCache(event)
  if (!['GET','HEAD'].includes(event.method)) requireOrigin(event)
  if ((event.method === 'POST' && ['/api/auth/login','/api/auth/logout'].includes(path))
    || (event.method === 'GET' && path === '/api/auth/me')) return
  const photo = /^\/api\/users\/([a-z0-9][a-z0-9._-]{0,63})\/photo$/i.exec(path)
  if (photo && ['GET','HEAD','PUT'].includes(event.method)) { await requirePhotoAccess(event,photo[1]); return }
  await requireAdmin(event)
})
