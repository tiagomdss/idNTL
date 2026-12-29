import { endSession, requireOrigin, preventCache } from '../../utils/id-auth'
export default defineEventHandler(event => {
  preventCache(event); requireOrigin(event); endSession(event)
  return {user:null}
})
