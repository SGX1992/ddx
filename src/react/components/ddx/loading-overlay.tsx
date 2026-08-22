type LoadingOverlayProps = {
  label: string
}

function LoadingOverlay({ label }: LoadingOverlayProps) {
  return (
    <div
      aria-label={label}
      aria-live="polite"
      className="ddx-mobile-viewport fixed inset-y-0 z-[100] flex items-center justify-center bg-background/95 backdrop-blur-sm"
      role="status"
    >
      <div className="flex flex-col items-center gap-6">
        <img alt="" aria-hidden="true" className="h-9 w-auto" src="/assets/ddx-logo-black.png" />
        <span
          aria-hidden="true"
          className="size-9 animate-spin rounded-full border-[3px] border-foreground/15 border-t-primary motion-reduce:animate-none"
        />
        <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-foreground/65">{label}</p>
      </div>
    </div>
  )
}

export { LoadingOverlay }
export type { LoadingOverlayProps }
