import { defineEventHandler } from 'h3'
import { requirePhotoAccess } from '../../../utils/id-auth'
import { photoRoute } from '../../../lib/photo-route.mjs'

export default defineEventHandler(photoRoute('write', requirePhotoAccess))
