import { useEffect, useRef, useState } from 'react'
import { Camera } from 'lucide-react'

import { prepareProfilePhoto } from '../../lib/profile-photo'

type ProfilePhotoPickerProps = {
  currentUrl: string | null
  disabled?: boolean
  displayName: string
  onChange(photo: Blob | null): void
}

function initialsFor(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return (parts.length > 1 ? `${parts[0][0]}${parts.at(-1)?.[0]}` : parts[0]?.slice(0, 2) || 'DD').toUpperCase()
}

function ProfilePhotoPicker({
  currentUrl,
  disabled = false,
  displayName,
  onChange,
}: ProfilePhotoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const generatedUrlRef = useRef<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(currentUrl)
  const [selected, setSelected] = useState(false)
  const [error, setError] = useState('')
  const [preparing, setPreparing] = useState(false)

  useEffect(() => {
    if (!selected) setPreviewUrl(currentUrl)
  }, [currentUrl, selected])

  useEffect(() => () => {
    if (generatedUrlRef.current && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(generatedUrlRef.current)
    }
  }, [])

  return (
    <div className="flex flex-col items-center gap-2 py-1">
      <button
        aria-busy={preparing}
        aria-label="Change profile photo"
        className="relative rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
        disabled={disabled || preparing}
        onClick={() => inputRef.current?.click()}
        type="button"
      >
        {previewUrl ? (
          <img
            alt={selected ? 'New profile photo preview' : displayName}
            className="size-[88px] rounded-full border border-foreground/10 object-cover shadow-sm"
            src={previewUrl}
          />
        ) : (
          <span
            aria-label={`${displayName} initials`}
            className="flex size-[88px] items-center justify-center rounded-full bg-foreground text-xl font-extrabold text-background"
            role="img"
          >
            {initialsFor(displayName)}
          </span>
        )}
        <span className="absolute -bottom-1 -right-1 flex size-8 items-center justify-center rounded-full border-2 border-background bg-foreground text-background">
          <Camera aria-hidden="true" className="size-4" />
        </span>
      </button>
      <input
        accept="image/jpeg,image/png,image/webp"
        aria-label="Profile photo"
        className="sr-only"
        disabled={disabled || preparing}
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (!file) return
          setError('')
          setPreparing(true)
          void prepareProfilePhoto(file)
            .then((photo) => {
              if (generatedUrlRef.current && typeof URL.revokeObjectURL === 'function') {
                URL.revokeObjectURL(generatedUrlRef.current)
              }
              const url = typeof URL.createObjectURL === 'function'
                ? URL.createObjectURL(photo)
                : `data:${photo.type};preview`
              generatedUrlRef.current = url
              setPreviewUrl(url)
              setSelected(true)
              onChange(photo)
            })
            .catch((photoError) => {
              setError(photoError instanceof Error ? photoError.message : 'Choose another photo.')
            })
            .finally(() => setPreparing(false))
        }}
        ref={inputRef}
        type="file"
      />
      {preparing ? <span className="text-xs font-bold text-foreground/60">Preparing…</span> : null}
      <p aria-live="polite" className="min-h-4 text-center text-xs text-destructive">
        {error}
      </p>
    </div>
  )
}

export { ProfilePhotoPicker }
export type { ProfilePhotoPickerProps }
