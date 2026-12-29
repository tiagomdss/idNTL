import { createError } from 'h3'
import { createLdapClient, createUserLdapClient, ldapConfig, parseLdapEntry, isUserLocked, useMockMode, mockUsers, mockGroups } from './ldap'
import { canonicalUid, isListedAdmin, escapeFilter } from './directory-policy'

export type SessionIdentity = { uid: string, displayName: string, isAdmin: boolean, dn: string, entryUUID: string }
const invalid = () => createError({statusCode:401,statusMessage:'Credenciais invalidas ou sessao encerrada'})
const unavailable = () => createError({statusCode:503,statusMessage:'Diretorio indisponivel'})

export async function searchOne(client: any, dn: string, options: Record<string,unknown>): Promise<any | null> {
  return new Promise((resolve,reject) => client.search(dn, {...options,sizeLimit:2,timeLimit:5}, (err:any,res:any) => {
    if (err) return reject(unavailable())
    const hits:any[] = []
    res.on('searchEntry',(e:any) => { if (hits.length < 2) hits.push(e) })
    res.on('error',() => reject(unavailable()))
    res.on('end',(result:any) => {
      if (result?.status || hits.length > 1) return reject(unavailable())
      resolve(hits[0] || null)
    })
  }))
}

export async function userRecord(client:any, value: unknown) {
  const uid = canonicalUid(value)
  const entry = await searchOne(client,ldapConfig.usersDn,{
    scope:'sub',filter:'(&(objectClass=person)(uid='+escapeFilter(uid)+'))',
    attributes:['uid','cn','displayName','entryUUID','pwdAccountLockedTime','sambaAcctFlags']
  })
  if (!entry) return null
  const attrs = parseLdapEntry(entry)
  const actual = String(attrs.uid?.[0] || '').toLowerCase()
  const dn = String(entry.dn || '')
  if (actual !== uid || !dn || !attrs.entryUUID?.[0]) throw unavailable()
  return {uid, dn, entryUUID:String(attrs.entryUUID?.[0] || ''), displayName:String(attrs.displayName?.[0] || attrs.cn?.[0] || actual), locked:isUserLocked(attrs), sambaFlags:attrs.sambaAcctFlags?.[0] ?? null, hasLockAttribute:!!attrs.pwdAccountLockedTime?.[0]}
}

// Login binds as the directory user after a unique search. Later requests
// recheck the directory identity, lock state and optional group, not client claims.
export async function directoryIdentity(value:unknown, password?:string):Promise<SessionIdentity> {
  const uid = canonicalUid(value)
  if (password !== undefined && (typeof password !== 'string' || !password || Buffer.byteLength(password)>1024)) throw invalid()
  if (useMockMode) {
    const u = mockUsers.find(u=>u.uid===uid)
    const expected = uid==='demo.admin'?process.env.IDNTL_DEMO_ADMIN_PASSWORD:uid==='demo.user'?process.env.IDNTL_DEMO_USER_PASSWORD:undefined
    if (!u || u.locked || !expected || (password !== undefined && expected !== password)) throw invalid()
    const groupDn = process.env.IDNTL_ADMIN_GROUP_DN
    const isAdmin = isListedAdmin(uid) && (!groupDn || mockGroups.some(g=>g.dn===groupDn && g.memberUid.includes(uid)))
    return {uid,dn:u.dn,entryUUID:u.dn, displayName:u.cn,isAdmin}
  }
  let client:any, bound:any
  try {
    client = await createLdapClient()
    const u = await userRecord(client,uid)
    if (!u || u.locked) throw invalid()
    if (password !== undefined) bound = await createUserLdapClient(u.dn,password)
    let isAdmin = isListedAdmin(uid)
    const group = process.env.IDNTL_ADMIN_GROUP_DN
    if (isAdmin && group) {
      const filter = '(&(|(objectClass=posixGroup)(objectClass=univentionGroup)(objectClass=groupOfNames)(objectClass=groupOfUniqueNames))(|(memberUid='+escapeFilter(uid)+')(member='+escapeFilter(u.dn)+')(uniqueMember='+escapeFilter(u.dn)+')))'
      isAdmin=!!await searchOne(client,group,{scope:'base',filter,attributes:['cn']})
    }
    return {uid,dn:u.dn,entryUUID:u.entryUUID,displayName:u.displayName,isAdmin}
  } catch(e:any) {
    if (e?.statusCode===401 || e?.code===49 || e?.name==='InvalidCredentialsError') throw invalid()
    throw unavailable()
  } finally { bound?.destroy(); client?.destroy() }
}
