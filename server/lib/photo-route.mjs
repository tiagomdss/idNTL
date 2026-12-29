import { createError, getHeader, getRouterParam, sendNoContent, setHeader } from 'h3'
import { limitedBytes, PHOTO_BYTES, photoUid, udmPhotos } from './udm-photo.mjs'

export function photoRoute(mode, authorize, service = udmPhotos) {
  return async function profilePhoto(event) {
    setHeader(event, 'Cache-Control', 'private, no-store')
    setHeader(event, 'X-Content-Type-Options', 'nosniff')
    const uid = photoUid(getRouterParam(event, 'uid'))
    await authorize(event, uid)
    const udm = service()
    if (mode === 'read') {
      const image = await udm.read(uid)
      if (!image) return sendNoContent(event, 204)
      setHeader(event, 'Content-Type', 'image/jpeg')
      return image
    }
    const type = (getHeader(event, 'content-type') || '').split(';')[0].trim().toLowerCase()
    if (!['image/png','image/jpeg'].includes(type) || (getHeader(event, 'content-encoding') || 'identity') !== 'identity')
      throw createError({ statusCode: 415, message: 'Use JPEG ou PNG sem compactação HTTP.', data: { detail: 'Use uma foto JPEG ou PNG.' } })
    const bytes = await limitedBytes(event.node.req, PHOTO_BYTES, getHeader(event, 'content-length'))
    return udm.write(uid, bytes, type)
  }
}
