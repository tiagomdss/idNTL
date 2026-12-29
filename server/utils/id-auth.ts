import { randomBytes } from 'node:crypto'
import { createError, deleteCookie, getCookie, getRequestHeader, getRequestIP, setCookie, setResponseHeader, type H3Event } from 'h3'
import { directoryIdentity, type SessionIdentity } from './directory-identity'
import { canonicalUid, publicOrigin } from './directory-policy'

const TTL = 30 * 60 * 1000
const sessions = new Map<string, {uid:string,dn:string,entryUUID:string,expires:number}>()
const MAX_SESSIONS = 5000
const attempts = new Map<string,{count:number,expires:number}>()
const cookieName = () => publicOrigin().startsWith('https:') ? '__Host-idntl.session' : 'idntl.session'
const options = () => ({httpOnly:true,secure:publicOrigin().startsWith('https:'),sameSite:'strict' as const,path:'/'})
const noSession = () => createError({statusCode:401,statusMessage:'Entre para continuar'})
export function safeView(u:SessionIdentity) { return {uid:u.uid,displayName:u.displayName,isAdmin:u.isAdmin} }
export function preventCache(event:H3Event) {
  setResponseHeader(event,'Cache-Control','private, no-store')
  setResponseHeader(event,'X-Content-Type-Options','nosniff')
  setResponseHeader(event,'Vary','Cookie')
}
export function requireOrigin(event:H3Event) {
  if (getRequestHeader(event,'origin')!==publicOrigin()) throw createError({statusCode:403,statusMessage:'Origem nao permitida'})
}
export function limitLogin(event:H3Event) {
  const now=Date.now()
  for (const [k,v] of attempts) if (v.expires<=now) attempts.delete(k)
  const keys = ['ip:'+String(getRequestIP(event,{xForwardedFor:false}) || 'local'), 'all']
  for (const key of keys) {
    const current = attempts.get(key)
    if ((current?.count ?? 0) >= (key === 'all' ? 240 : 20)) {
      setResponseHeader(event,'Retry-After',String(Math.max(1,Math.ceil((current!.expires-now)/1000))))
      throw createError({statusCode:429,statusMessage:'Aguarde antes de tentar novamente'})
    }
  }
  for (const key of keys) {
    const row=attempts.get(key)||{count:0,expires:now+60000}
    row.count++; attempts.set(key,row)
  }
}
export function startSession(event:H3Event,u:SessionIdentity) {
  const now=Date.now()
  for (const [key,s] of sessions) if (s.expires<=now) sessions.delete(key)
  if (sessions.size >= MAX_SESSIONS) throw createError({statusCode:503,statusMessage:'Limite temporario de sessoes'})
  const previous=getCookie(event,cookieName())
  if (previous) sessions.delete(previous)
  const token=randomBytes(32).toString('base64url')
  sessions.set(token,{uid:u.uid,dn:u.dn,entryUUID:u.entryUUID,expires:now+TTL})
  setCookie(event,cookieName(),token,{...options(),maxAge:TTL/1000})
}
export function endSession(event:H3Event) {
  const token=getCookie(event,cookieName())
  if (token) sessions.delete(token)
  deleteCookie(event,cookieName(),options())
}
export async function readIdentity(event:H3Event):Promise<SessionIdentity|null> {
  if (event.context.idNtlIdentity) return event.context.idNtlIdentity
  const token=getCookie(event,cookieName())
  const s=token && sessions.get(token)
  if (!s || s.expires<=Date.now()) {
    if (token) endSession(event)
    return null
  }
  try {
    const u=await directoryIdentity(s.uid)
    if (s.entryUUID!==u.entryUUID || s.dn!==u.dn) { endSession(event); return null }
    event.context.idNtlIdentity=u
    return u
  } catch (e:any) {
    if (e?.statusCode===401) { endSession(event); return null }
    throw e
  }
}
export async function requireAuthenticated(event:H3Event) { const u=await readIdentity(event); if(!u) throw noSession(); return u }
export async function requireAdmin(event:H3Event) {
  preventCache(event)
  if (!['GET','HEAD'].includes(event.method)) requireOrigin(event)
  const u=await requireAuthenticated(event)
  if (!u.isAdmin) throw createError({statusCode:403,statusMessage:'Acesso administrativo restrito'})
  return u
}
export async function requirePhotoAccess(event:H3Event, value:unknown) {
  const u=await requireAuthenticated(event)
  if (!['GET','HEAD'].includes(event.method)) requireOrigin(event)
  const target=canonicalUid(value)
  if (!u.isAdmin && u.uid!==target) throw createError({statusCode:403,statusMessage:'Foto restrita'})
  return u
}
