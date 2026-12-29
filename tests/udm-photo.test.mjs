import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import sharp from 'sharp'
import { createApp, createError, createRouter, defineEventHandler, toNodeListener } from 'h3'
import { PHOTO_BYTES, canonicalJpeg, limitedBytes, photoUid, udmPhotos, udmSettings } from '../server/lib/udm-photo.mjs'
import { photoRoute } from '../server/lib/photo-route.mjs'

const uid = 'conta.teste', dn = 'uid=conta.teste,ou=Equipe de Teste,dc=example,dc=invalid'
const config = { base: new URL('https://udm.invalid/univention/udm/'), auth: 'Basic synthetic' }
const json = (data, headers={}) => Response.json(data, { headers })
const shape = photo => ({ objectType:'users/user', dn, properties: { username:uid, jpegPhoto:photo, title:'unchanged' } })
const png = await sharp({ create: { width: 700, height: 350, channels: 4, background: '#336699AA' } }).png().toBuffer()

function fake({ problem = '', status, etag = '"v1"' } = {}) {
  const requests=[]
  let stored=null
  const fetcher=async function(url, options) {
    requests.push([String(url),options.method])
    assert.equal(url.origin, config.base.origin)
    assert.equal(options.headers.Authorization, config.auth)
    assert.equal(options.redirect, 'error')
    if (status) return new Response(null,{status})
    if (url.search) {
      assert.equal(url.searchParams.get('query[username]'),uid)
      return json({results:1, _embedded: {'udm:object':[shape(null)]}})
    }
    assert.equal(url.pathname, '/univention/udm/users/user/' + encodeURIComponent(dn))
    if (options.method==='PATCH') {
      assert.equal(options.headers['If-Match'],etag)
      const data=JSON.parse(options.body)
      assert.deepEqual(Object.keys(data),['properties'])
      assert.deepEqual(Object.keys(data.properties),['jpegPhoto'])
      if(problem==='conflict')return new Response(null,{status:412})
      if(problem!=='unconfirmed')stored=data.properties.jpegPhoto
      return new Response(null,{status:204})
    }
    const account=shape(stored)
    if(problem==='mismatch')account.properties.username='alguem.diferente'
    if(problem==='missing')delete account.properties.jpegPhoto
    return json(account, etag?{etag}:{})
  }
  return { api:udmPhotos(config,fetcher), requests, fetcher, stored:()=>stored }
}

test('PNG is fully decoded and normalized to JPEG with bounded geometry and no EXIF', async () => {
  const image = await canonicalJpeg(png,'image/png')
  const meta = await sharp(image).metadata()
  assert.equal(meta.format,'jpeg'); assert.equal(meta.width,512); assert.equal(meta.height,256)
  assert.equal(meta.hasAlpha,false); assert.equal(meta.exif,undefined)
})
test('rejects MIME disagreement, truncated data, non-images and oversize input', async () => {
  await assert.rejects(canonicalJpeg(png,'image/jpeg'), {statusCode:415})
  await assert.rejects(canonicalJpeg(Buffer.from([255,216,255,0]),'image/jpeg'), {statusCode:422})
  await assert.rejects(canonicalJpeg(png,'image/svg+xml'), {statusCode:415})
  await assert.rejects(canonicalJpeg(Buffer.alloc(PHOTO_BYTES+1),'image/png'),{statusCode:413})
  await assert.rejects(limitedBytes([Buffer.alloc(2),Buffer.alloc(2)],3,undefined),{statusCode:413})
})
test('config is server-only HTTPS, closed for mock and insecure TLS', () =>{
  const env={UDM_USERNAME:'fake',UDM_PASSWORD:'test',UDM_BASE_URL:config.base.href}
  assert.equal(udmSettings(env).base.href,config.base.href)
  for(const delta of [{IDNTL_DEMO:'true'},{UDM_PASSWORD:''},{UDM_BASE_URL:'http://udm.invalid/'},{UDM_BASE_URL:'https://fake:test@udm.invalid/'},{NODE_TLS_REJECT_UNAUTHORIZED:'0'}])
    assert.throws(()=>udmSettings({...env,...delta}),{statusCode:503})
  assert.throws(()=>photoUid('*'),{statusCode:400})
  assert.throws(()=>photoUid(dn),{statusCode:400})
})
test('GET without a photo; conditional PATCH only jpegPhoto then read back', async () => {
  const {api,requests,stored}=fake()
  assert.equal(await api.read(uid),null)
  assert.deepEqual(await api.write(uid,png,'image/png'),{ok:true})
  assert.deepEqual(requests.map(r=>r[1]),['GET','GET','GET','GET','PATCH','GET'])
  assert.ok(stored())
  assert.equal((await sharp(await api.read(uid)).metadata()).format,'jpeg')
})
test('UDM ACL errors, conflicts, missing or unexpected data never become a local success',async()=>{
  for(const status of [401,403]) await assert.rejects(fake({status}).api.read(uid),{statusCode:502})
  await assert.rejects(fake({status:404}).api.read(uid),{statusCode:404})
  await assert.rejects(fake({problem:'conflict'}).api.write(uid,png,'image/png'),{statusCode:409})
  for(const settings of [{problem:'mismatch'},{problem:'missing'},{etag:''},{problem:'unconfirmed'}]){
    const {api,requests}=fake(settings)
    await assert.rejects(api.write(uid,png,'image/png'),{statusCode:502})
    assert.equal(requests.filter(r=>r[1]==='PATCH').length,settings.problem==='unconfirmed'?1:0)
  }
})
test('H3 HTTP entry points authorize before UDM, enforce body type and return private JPEG', async t=>{
  const {api,requests}=fake()
  const auth = async event => {
    if(event.node.req.headers['x-synthetic-session'] !== 'owner') throw createError({statusCode:403})
  }
  const router=createRouter(), app=createApp()
  router.get('/api/users/:uid/photo',defineEventHandler(photoRoute('read',auth,()=>api)))
  router.put('/api/users/:uid/photo',defineEventHandler(photoRoute('write',auth,()=>api)))
  app.use(router)
  const server=createServer(toNodeListener(app));server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const url='http://127.0.0.1:'+server.address().port+'/api/users/'+uid+'/photo'
  const headers={'x-synthetic-session':'owner'}
  assert.equal((await fetch(url)).status,403)
  assert.equal((await fetch(url,{method:'PUT',body:png})).status,403)
  assert.equal(requests.length,0)
  assert.equal((await fetch(url,{headers})).status,204)
  assert.equal((await fetch(url,{method:'PUT',headers,body:'texto'})).status,415)
  const put=await fetch(url,{method:'PUT',headers:{...headers,'Content-Type':'image/png'},body:png})
  assert.equal(put.status,200);assert.deepEqual(await put.json(),{ok:true})
  const response=await fetch(url,{headers})
  assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/)
  assert.equal(response.headers.get('content-type'),'image/jpeg')
  assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width,512)
})
