import { readIdentity, safeView, preventCache } from '../../utils/id-auth'
export default defineEventHandler(async event => {
  preventCache(event)
  const u=await readIdentity(event)
  return {user:u?safeView(u):null}
})
