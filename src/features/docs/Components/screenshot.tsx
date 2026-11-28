import Image from 'next/image'

type ScreenshotProps = {
  /** Plain-language name of the screen, e.g. "Work order detail page". */
  screen: string
  /** Path under /public once a real capture exists. Omit to render the placeholder. */
  src?: string
  /** Alt text describing what the capture shows. Required when src is set. */
  alt?: string
  width?: number
  height?: number
  /** What the reader should notice. Shown as the caption. */
  caption?: string
  /** Planned device for the capture. */
  device?: 'desktop' | 'mobile'
}

/**
 * A WRMS Pro screenshot, or a clearly marked placeholder when the capture has
 * not been taken yet. Product screens are never mocked up: until a real
 * capture from the WRMS Pro application is supplied, readers see a labelled
 * placeholder that matches an entry in docs/WRMS_SCREENSHOT_PLAN.md.
 */
export function Screenshot({
  screen,
  src,
  alt,
  width = 1600,
  height = 1000,
  caption,
  device = 'desktop',
}: ScreenshotProps) {
  if (src) {
    return (
      <figure className={`not-prose my-6 ${device === 'mobile' ? 'mx-auto max-w-xs' : ''}`}>
        <Image
          src={src}
          alt={alt ?? screen}
          width={width}
          height={height}
          sizes="(max-width: 768px) 100vw, 768px"
          className="rounded-lg border border-fd-border"
        />
        {caption ? (
          <figcaption className="mt-2 text-center text-xs text-fd-muted-foreground">
            {caption}
          </figcaption>
        ) : null}
      </figure>
    )
  }

  // Readers never see a "screenshot required" box: the page reads fine without
  // the picture, and every missing capture is tracked in
  // docs/WRMS_SCREENSHOT_PLAN.md. Locally the placeholder still shows, so the
  // gaps are easy to spot while writing.
  if (process.env.NODE_ENV === 'production') return null

  return (
    <figure className="not-prose my-6">
      <div
        role="img"
        aria-label={`Screenshot required: ${screen}. Not yet captured.`}
        className={`flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-fd-border bg-fd-secondary px-4 py-8 text-center ${
          device === 'mobile' ? 'mx-auto max-w-xs' : ''
        }`}
      >
        <span className="text-xs font-semibold uppercase tracking-wide text-wrms-brand-text">
          Screenshot required
        </span>
        <span className="text-sm font-medium text-fd-foreground">{screen}</span>
        <span className="text-xs text-fd-muted-foreground">
          {device === 'mobile' ? 'Mobile capture' : 'Desktop capture'} · to be taken from the WRMS
          Pro application
        </span>
      </div>
      {caption ? (
        <figcaption className="mt-2 text-center text-xs text-fd-muted-foreground">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  )
}

/** A short screen recording. Placeholder until the client supplies one. */
export function Video({ title, src }: { title: string; src?: string }) {
  if (src) {
    return (
      <figure className="not-prose my-6">
        <video
          controls
          preload="metadata"
          className="w-full rounded-lg border border-fd-border"
          src={src}
        />
        <figcaption className="mt-2 text-center text-xs text-fd-muted-foreground">
          {title}
        </figcaption>
      </figure>
    )
  }
  return (
    <div
      role="img"
      aria-label={`Video required: ${title}. Not yet recorded.`}
      className="not-prose my-6 rounded-lg border-2 border-dashed border-fd-border bg-fd-secondary px-4 py-6 text-center text-sm"
    >
      <span className="block text-xs font-semibold uppercase tracking-wide text-wrms-brand-text">
        Video required
      </span>
      {title}
    </div>
  )
}
