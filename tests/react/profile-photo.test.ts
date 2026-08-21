import { describe, expect, it } from 'vitest'

import { prepareProfilePhoto, validateProfilePhoto } from '../../src/react/lib/profile-photo'

describe('profile photo preparation', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp'])('accepts %s up to 5 MB', (type) => {
    expect(() => validateProfilePhoto(new File(['photo'], 'profile', { type }))).not.toThrow()
  })

  it('rejects unsupported image formats', () => {
    expect(() => validateProfilePhoto(new File(['photo'], 'profile.gif', { type: 'image/gif' })))
      .toThrow('Choose a JPG, PNG, or WebP image.')
  })

  it('rejects images larger than 5 MB', () => {
    const photo = new File(
      [new Uint8Array(5 * 1024 * 1024 + 1)],
      'large.png',
      { type: 'image/png' },
    )
    expect(() => validateProfilePhoto(photo)).toThrow('Choose an image smaller than 5 MB.')
  })

  it('returns the validated original when browser image normalization is unavailable', async () => {
    const photo = new File(['photo'], 'profile.png', { type: 'image/png' })
    await expect(prepareProfilePhoto(photo)).resolves.toBe(photo)
  })
})
