// Univention UDM users/user: server-to-server only. Never expose an object, a DN,
// a password, an upstream error body or HAL navigation links to the browser.
import sharp from 'sharp'
import { createError } from 'h3'

export const PHOTO_BYTES = 5 * 1024 * 1024
const JSON_BYTES = 8 * 1024 * 1024
const MAX_PIXELS = 20_000_000
const types = { 'image/jpeg': 'jpeg', 'image/png': 'png' }
let inFlight = 0

function fail(statusCode, detail) {
  throw createError({ statusCode, message: detail, data: { detail } })
}

export function photoUid(value) {
  // An exact username: not a search pattern, DN, path or e-mail alias.
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(value))
    fail(400, 'Identificador de usuário inválido.')
  return value
}

export async function limitedBytes(stream, max, length, status = 413) {
  const over = () => fail(status, status === 413 ? 'Escolha uma foto de até 5 MiB.' : 'Resposta do diretório muito grande.')
  if (length != null && (!/^\d+$/.test(String(length)) || Number(length) > max)) over()
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    if (size > max) over()
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks, size)
}

export async function canonicalJpeg(input, mime) {
  if (!Object.hasOwn(types, mime)) fail(415, 'Use uma foto JPEG ou PNG.')
  if (!input.length || input.length > PHOTO_BYTES) fail(413, 'Escolha uma foto entre 1 byte e 5 MiB.')
  const jpeg = input[0] === 255 && input[1] === 216 && input[2] === 255
  const png = input.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
  if ((mime === 'image/jpeg' && !jpeg) || (mime === 'image/png' && !png))
    fail(415, 'O conteúdo não corresponde ao formato JPEG ou PNG informado.')
  if (inFlight >= 3) fail(429, 'Há outras fotos em processamento. Tente novamente.')
  inFlight++
  try {
    const decoder = sharp(input, { failOn: 'warning', limitInputPixels: MAX_PIXELS })
    const meta = await decoder.metadata()
    if (meta.format !== types[mime] || !meta.width || !meta.height || meta.width * meta.height > MAX_PIXELS || (meta.pages || 1) !== 1)
      throw new Error('image')
    // Fully decode, orient by EXIF, strip metadata, flatten transparency and
    // bound dimensions before the binary data enters the corporate directory.
    return await decoder.rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' }).toColorspace('srgb').jpeg({ quality: 85 }).toBuffer()
  } catch {
    fail(422, 'Foto inválida. Use JPEG ou PNG estático com até 20 megapixels.')
  } finally { inFlight-- }
}

export function udmSettings(env = process.env) {
  if (env.IDNTL_DEMO === 'true') fail(503, 'Fotos UDM desativadas no modo de demonstração.')
  let base
  try { base = new URL(env.UDM_BASE_URL) } catch { /* invalid or missing */ }
  if (!base || base.protocol !== 'https:' || base.username || base.password || base.search || base.hash ||
      !env.UDM_USERNAME || env.UDM_USERNAME.includes(':') || !env.UDM_PASSWORD ||
      env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    fail(503, 'O serviço de fotos UDM não está configurado com HTTPS e credenciais válidas.')
  }
  base.pathname = base.pathname.replace(/\/+$/, '') + '/'
  return { base, auth: 'Basic ' + Buffer.from(env.UDM_USERNAME + ':' + env.UDM_PASSWORD).toString('base64') }
}

function mappedError(status) {
  if (status === 404) fail(404, 'Usuário não encontrado no UDM.')
  if ([401,403].includes(status)) fail(502, 'O UDM recusou a conta de serviço ou sua permissão para a foto.')
  if ([409,412].includes(status)) fail(409, 'O cadastro mudou durante a gravação. Reabra o perfil e tente novamente.')
  if ([400,413,422].includes(status)) fail(422, 'O UDM não aceitou a foto ou a propriedade jpegPhoto.')
  fail(502, 'O UDM não conseguiu concluir a consulta ou gravação.')
}

// The transport can be substituted by tests, never by the client.
export function udmPhotos(config = udmSettings(), transport = fetch) {
  const collection = new URL('users/user/', config.base)
  async function request(url, method = 'GET', headers = {}, body) {
    let response
    try {
      response = await transport(url, { method, redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { Authorization: config.auth, Accept: 'application/json', ...headers }, body })
    } catch {
      fail(502, 'Falha na comunicação TLS com o serviço de fotos UDM.')
    }
    if (!response.ok) { await response.body?.cancel(); mappedError(response.status) }
    if (method !== 'GET') { await response.body?.cancel(); return {} }
    try {
      if (!response.body) throw new Error('empty')
      const bytes = await limitedBytes(response.body, JSON_BYTES, response.headers.get('content-length'), 502)
      return { data: JSON.parse(bytes.toString('utf8')), etag: response.headers.get('etag') }
    } catch { fail(502, 'O UDM retornou uma resposta inválida ou incompleta.') }
  }
  function check(obj, uid) {
    if (typeof obj?.dn !== 'string' || !obj.dn.length || obj.dn.length > 4096 ||
        obj?.properties?.username?.toLowerCase?.() !== uid.toLowerCase() ||
        (obj.objectType != null && obj.objectType !== 'users/user')) fail(502, 'Identidade inesperada na resposta do UDM.')
  }
  async function resolve(uid) {
    photoUid(uid)
    const search = new URL(collection)
    search.searchParams.set('query[username]', uid)
    const { data } = await request(search)
    const hits = data?._embedded?.['udm:object'] || []
    if (Array.isArray(hits) && hits.length === 0 && Number(data?.results || 0) === 0) fail(404, 'Usuário não encontrado no UDM.')
    if (!Array.isArray(hits) || hits.length !== 1 || (data.results != null && Number(data.results) !== 1))
      fail(502, 'O UDM não identificou um usuário único.')
    check(hits[0], uid)
    // Derive path from the trusted base, not an absolute URI from the response.
    const dn = hits[0].dn
    if (!dn.includes('=') || /[\x00-\x1f\x7f]/.test(dn)) fail(502, 'Identificador inválido retornado pelo UDM.')
    return new URL(encodeURIComponent(dn), collection)
  }
  async function snapshot(url, uid) {
    const { data, etag } = await request(url)
    check(data, uid)
    if (!Object.hasOwn(data.properties, 'jpegPhoto')) fail(502, 'O UDM não expôs a propriedade jpegPhoto.')
    const value = data.properties.jpegPhoto
    const encoded = value == null ? '' : typeof value === 'string' ? value.replace(/[\r\n]/g,'') : null
    if (encoded == null || encoded.length > Math.ceil(PHOTO_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))
      fail(502, 'Formato de foto inesperado no UDM.')
    return { encoded, etag }
  }
  return {
    async read(uid) {
      const url = await resolve(uid)
      const { encoded } = await snapshot(url, uid)
      if (!encoded) return null
      const photo = Buffer.from(encoded, 'base64')
      if (photo.toString('base64') !== encoded) fail(502, 'Foto inválida no diretório.')
      return canonicalJpeg(photo, 'image/jpeg')
    },
    async write(uid, bytes, type) {
      const photo = await canonicalJpeg(bytes, type)
      const encoded = photo.toString('base64')
      const url = await resolve(uid)
      const { etag } = await snapshot(url, uid)
      if (!etag || !/^"[^"\r\n]+"$/.test(etag)) fail(502, 'O UDM não forneceu a versão do cadastro. Nada foi alterado.')
      await request(url, 'PATCH', { 'Content-Type': 'application/json', 'If-Match': etag },
        JSON.stringify({ properties: { jpegPhoto: encoded } }))
      let persisted = false
      try { persisted = (await snapshot(url, uid)).encoded === encoded } catch { /* ambiguous result, never retry a write */ }
      if (!persisted) fail(502, 'O UDM recebeu a alteração, mas não foi possível confirmar a foto. Reabra o perfil.')
      return { ok: true }
    }
  }
}
