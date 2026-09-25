import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { Font } from '@react-pdf/renderer'

let fontsRegistered = false

// Literal paths, one per file, on purpose. File tracing follows
// `path.join(process.cwd(), '<literal>')` exactly, but a directory chosen at
// runtime from a list made it trace the whole project directory -- `src/`,
// local `data/` uploads, build caches -- and pushed the Amplify bundle past
// its 220 MB limit. src/assets/fonts is also listed in
// outputFileTracingIncludes (next.config.ts); public/fonts holds the same
// files as a fallback for a deployment that only copied public/.
const FONT_PATHS = {
  regular: [
    path.join(process.cwd(), 'src/assets/fonts/Roboto-Regular.ttf'),
    path.join(process.cwd(), 'public/fonts/Roboto-Regular.ttf'),
  ],
  bold: [
    path.join(process.cwd(), 'src/assets/fonts/Roboto-Bold.ttf'),
    path.join(process.cwd(), 'public/fonts/Roboto-Bold.ttf'),
  ],
}

function readFontDataUri(candidates: string[]): string {
  const found = candidates.find((candidate) => existsSync(candidate))
  if (!found) throw new Error(`PDF font not found at ${candidates.join(' or ')}`)
  return `data:font/truetype;base64,${readFileSync(found).toString('base64')}`
}

export function registerFonts() {
  if (fontsRegistered) return

  const regularDataUri = readFontDataUri(FONT_PATHS.regular)
  const boldDataUri = readFontDataUri(FONT_PATHS.bold)

  Font.register({
    family: 'Roboto',
    fonts: [
      { src: regularDataUri, fontWeight: 400 },
      { src: boldDataUri, fontWeight: 700 },
    ],
  })

  Font.register({
    family: 'Roboto-Bold',
    src: boldDataUri,
  })

  // Disable word hyphenation so Cyrillic text is not broken mid-word
  Font.registerHyphenationCallback((word) => [word])
  fontsRegistered = true
}

// Every PDF route, the invoice email action and the report cron import this
// module for its side effect alone (`import '.../fonts'`). When registration
// moved into registerFonts() nothing called it on those paths, so every PDF
// download and "Send invoice" failed with "Font family not registered:
// Roboto". Registering on import restores them; registerFonts() stays
// idempotent for the callers that invoke it explicitly.
registerFonts()
