import { getRequestHeader } from 'h3'
import { directoryIdentity } from '../../utils/directory-identity'
import { limitLogin, requireOrigin, safeView, startSession, preventCache } from '../../utils/id-auth'

export default defineEventHandler(async event => {
  preventCache(event); requireOrigin(event); limitLogin(event)
  if (!/^application\/json(?:;|$)/i.test(getRequestHeader(event,'content-type')||''))
    throw createError({statusCode:415,statusMessage:'Envie JSON'})
  const chunks:Buffer[]=[]
  let length=0
  for await (const part of event.node.req) {
    const chunk=Buffer.from(part); length+=chunk.length
    if (length>4096) throw createError({statusCode:413,statusMessage:'Corpo muito grande'})
    chunks.push(chunk)
  }
  let body
  try { body=JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { throw createError({statusCode:400,statusMessage:'JSON invalido'}) }
  if (!body || typeof body.uid!=='string' || typeof body.password!=='string' || !body.password)
    throw createError({statusCode:400,statusMessage:'Informe login e senha'})
  const u=await directoryIdentity(body.uid,body.password)
  startSession(event,u)
  return {user:safeView(u)}
})
