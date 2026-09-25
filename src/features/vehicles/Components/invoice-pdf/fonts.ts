import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { Font } from '@react-pdf/renderer'

let fontsRegistered = false

// src/assets/fonts is traced into the standalone build (see
// outputFileTracingIncludes in next.config.ts); public/fonts holds the same
// files and is the fallback for a deployment that only copied public/.
const FONT_DIRS = ['src/assets/fonts', 'public/fonts']

function readFontDataUri(file: string): string {
  for (const dir of FONT_DIRS) {
    const candidate = path.join(process.cwd(), dir, file)
    if (existsSync(candidate)) {
      return `data:font/truetype;base64,${readFileSync(candidate).toString('base64')}`
    }
  }
  throw new Error(`PDF font ${file} not found in ${FONT_DIRS.join(' or ')}`)
}

export function registerFonts() {
  if (fontsRegistered) return

  const regularDataUri = readFontDataUri('Roboto-Regular.ttf')
  const boldDataUri = readFontDataUri('Roboto-Bold.ttf')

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
