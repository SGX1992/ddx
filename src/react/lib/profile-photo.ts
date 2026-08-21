const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024
const PROFILE_PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

function validateProfilePhoto(file: Blob) {
  if (!PROFILE_PHOTO_TYPES.has(file.type)) {
    throw new TypeError('Choose a JPG, PNG, or WebP image.')
  }
  if (file.size > MAX_PROFILE_PHOTO_BYTES) {
    throw new RangeError('Choose an image smaller than 5 MB.')
  }
}

async function prepareProfilePhoto(file: File): Promise<Blob> {
  validateProfilePhoto(file)
  if (
    typeof globalThis.createImageBitmap !== 'function'
    || typeof globalThis.OffscreenCanvas !== 'function'
  ) {
    return file
  }

  const bitmap = await globalThis.createImageBitmap(file)
  try {
    const side = Math.min(bitmap.width, bitmap.height)
    const canvas = new globalThis.OffscreenCanvas(512, 512)
    const context = canvas.getContext('2d')
    if (!context) return file
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      512,
      512,
    )
    return canvas.convertToBlob({ type: 'image/webp', quality: 0.86 })
  } finally {
    bitmap.close()
  }
}

export { MAX_PROFILE_PHOTO_BYTES, prepareProfilePhoto, validateProfilePhoto }
