// Run after npm run build: node --test tests/security.integration.mjs
// Uses only ephemeral loopback services. No corporate directory or credentials.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import ldap from 'ldapjs'

test('built ID NTL: authentication, role changes, CSRF and directory failures with a synthetic LDAPS', {timeout:30000}, async t=>{
  assert.ok(existsSync('.output/server/index.mjs'),'Run npm run build first')
  const tmp=mkdtempSync(path.join(tmpdir(),'idntl-security-'))
  t.after(()=>rmSync(tmp,{force:true,recursive:true}))
  const key=path.join(tmp,'key.pem'), cert=path.join(tmp,'cert.pem')
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'})
  const password=randomBytes(24).toString('hex')
  const svcPassword=randomBytes(24).toString('hex')
  const base='dc=example,dc=test', users='ou=people,'+base, svc='cn=reader,'+base, group='cn=allowed,'+base
  const origin='https://id.example.invalid'
  const accounts=['admin-a','admin-b','reader','locked','no-uuid'].map(uid=>({
    dn:'uid='+uid+','+users,
    attributes:{objectClass:['top','person'],cn:'Teste '+uid,uid,...uid==='no-uuid'?{}:{entryUUID:'fixture-'+uid},...uid==='locked'?{sambaAcctFlags:'[UD]'}:{}}
  }))
  let groupUids=['admin-a','reader'], available=true, writes=0
  const directory=ldap.createServer({certificate:readFileSync(cert),key:readFileSync(key)})
  directory.bind(base,(req,res,next)=>{
    if (!available) return next(new ldap.UnavailableError())
    const dn=String(req.dn).replace(/, /g,',')
    if (!(dn===svc && req.credentials===svcPassword) && !(accounts.some(a=>a.dn===dn) && req.credentials===password)) return next(new ldap.InvalidCredentialsError())
    res.end(); next()
  })
  directory.search(base,(req,res,next)=>{
    if (!available) return next(new ldap.UnavailableError())
    const dn=String(req.dn).replace(/, /g,',')
    // LDAP attribute names are case-insensitive; normalize the test server selection.
    res.attributes = res.attributes.map(a=>a.toLowerCase())
    const pool = dn===group?[{dn:group,attributes:{objectClass:'posixGroup',cn:'allowed',memberUid:groupUids}}]:accounts
    for (const entry of pool) if (req.filter.matches(entry.attributes)) res.send(entry)
    res.end();next()
  })
  directory.modify(base,(_req,_res,next)=>{writes++;next(new ldap.UnwillingToPerformError())})
  await new Promise(resolve=>directory.listen(0,'127.0.0.1',resolve))
  t.after(()=>directory.close())
  const socket=net.createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening')
  const port=socket.address().port; await new Promise(r=>socket.close(r))
  const app=spawn(process.execPath,['.output/server/index.mjs'],{env:{
    PATH:process.env.PATH,NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(port),
    IDNTL_PUBLIC_ORIGIN:origin,IDNTL_ADMIN_UIDS:'admin-a,admin-b',IDNTL_ADMIN_GROUP_DN:group,IDNTL_DEMO:'true',
    LDAP_URL:'ldaps://127.0.0.1:'+directory.address().port,LDAP_BASE_DN:base,
    LDAP_USERS_DN:users,LDAP_BIND_DN:svc,LDAP_BIND_PASSWORD:svcPassword,NODE_EXTRA_CA_CERTS:cert
  },stdio:'ignore'})
  t.after(()=>app.kill())
  const url='http://127.0.0.1:'+port
  const req=(p,method='GET',cookie='',body,requestOrigin=origin)=>fetch(url+'/api/'+p,{method,headers:{origin:requestOrigin,...cookie?{cookie}:{},...body?{'content-type':'application/json'}:{}},...body?{body:JSON.stringify(body)}:{}})
  for(let i=0;i<80;i++){try{await req('auth/me');break}catch{await delay(100)}}
  assert.equal((await req('status')).status,401)
  assert.equal((await req('users')).status,401)
  assert.equal((await req('users/toggle-lock','POST','',{uid:'reader',lock:true})).status,401)
  const login=async(uid,pw=password)=>req('auth/login','POST','',{uid,password:pw})
  assert.equal((await login('admin-a','incorrect')).status,401)
  assert.equal((await login('locked')).status,401)
  assert.equal((await login('no-uuid')).status,503,'missing immutable directory identity fails closed')
  const reader=await login('reader');assert.equal(reader.status,200)
  assert.equal((await reader.json()).user.isAdmin,false,'group alone is insufficient')
  const cReader=reader.headers.get('set-cookie').split(';')[0]
  assert.equal((await req('users','GET',cReader)).status,403)
  assert.equal((await req('users/toggle-lock','POST',cReader,{uid:'admin-a',lock:false})).status,403)
  const other=await login('admin-b');assert.equal((await other.json()).user.isAdmin,false,'allowlist alone not sufficient if group configured')
  const admin=await login('ADMIN-A');assert.equal(admin.status,200)
  assert.deepEqual((await admin.json()).user,{uid:'admin-a',displayName:'Teste admin-a',isAdmin:true})
  const rawCookie=admin.headers.get('set-cookie')
  for(const flag of ['Secure','HttpOnly','SameSite=Strict','Path=/','__Host-'])assert.ok(rawCookie.includes(flag),flag)
  const cAdmin=rawCookie.split(';')[0]
  assert.equal((await req('status','GET',cAdmin)).status,200)
  assert.equal((await req('users','GET',cAdmin)).status,200)
  assert.equal((await req('users/toggle-lock','POST',cAdmin,{uid:'reader',lock:true},'https://other.invalid')).status,403)
  groupUids=['reader'];assert.equal((await req('status','GET',cAdmin)).status,403,'revocation is enforced on current sessions')
  available=false;assert.equal((await req('auth/me','GET',cAdmin)).status,503,'no demo fallback during outage')
  available=true;assert.equal((await req('auth/logout','POST',cAdmin)).status,200)
  assert.equal((await req('users','GET',cAdmin)).status,401,'revoked token cannot be reused')
  assert.equal(writes,0)
})
