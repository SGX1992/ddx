import { useEffect, useRef } from 'react'

type QrBadgeProps = {
  attendeeType?: string | null
  render: (canvas: HTMLCanvasElement) => Promise<void>
  version: number
}

function QrBadge({ attendeeType, render, version }: QrBadgeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawQueue = useRef(Promise.resolve())

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let active = true
    const erase = () => {
      const width = canvas.width
      const height = canvas.height
      canvas.getContext('2d')?.clearRect(0, 0, width, height)
      canvas.width = canvas.width
    }
    drawQueue.current = drawQueue.current
      .catch(() => undefined)
      .then(async () => {
        if (!active) return
        await render(canvas)
        if (!active) erase()
      })
      .catch(() => {
        if (!active) erase()
      })

    return () => {
      active = false
      erase()
    }
  }, [render, version])

  return (
    <div className="relative mx-auto w-full max-w-sm overflow-hidden rounded-[32px] bg-background px-6 py-7 text-foreground shadow-2xl">
      <span aria-hidden="true" className="absolute -left-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-night" />
      <span aria-hidden="true" className="absolute -right-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-night" />
      <div className="border-b border-dashed border-foreground/20 pb-5 text-center">
        <p className="text-xs font-extrabold uppercase tracking-[0.18em]">DDX ’26 · {attendeeType || 'Attendee'}</p>
      </div>
      <div className="flex min-h-[292px] items-center justify-center py-5">
        <canvas
          aria-label="Your DDX QR code"
          className="block size-[280px] max-h-full max-w-full"
          height={280}
          ref={canvasRef}
          role="img"
          width={280}
        />
      </div>
      <div className="border-t border-dashed border-foreground/20 pt-5 text-center">
        <p className="font-serif text-xl italic">One scan. One connection.</p>
      </div>
    </div>
  )
}

export { QrBadge }
export type { QrBadgeProps }
