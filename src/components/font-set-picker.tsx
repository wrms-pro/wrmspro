'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  DEFAULT_FONT_SET,
  FONT_SET_STORAGE_KEY,
  FONT_SETS,
  type FontSetId,
  applyFontSet,
  isFontSetId,
} from '@/lib/font-sets'

const PREVIEW: Record<FontSetId, { display: string; text: string; mono: string; caps: boolean }> = {
  default: {
    display: 'var(--font-geist-sans-base)',
    text: 'var(--font-geist-sans-base)',
    mono: 'var(--font-geist-mono-base)',
    caps: false,
  },
  workshop: {
    display: 'var(--font-barlow-condensed)',
    text: 'var(--font-plex-sans)',
    mono: 'var(--font-plex-mono)',
    caps: true,
  },
  precise: {
    display: 'var(--font-inter-tight)',
    text: 'var(--font-inter)',
    mono: 'var(--font-jetbrains-mono)',
    caps: false,
  },
  legible: {
    display: 'var(--font-atkinson)',
    text: 'var(--font-atkinson)',
    mono: 'var(--font-atkinson-mono)',
    caps: false,
  },
}

export function FontSetPicker({
  selectedFont,
  onSelect,
}: {
  selectedFont?: FontSetId
  onSelect?: (id: FontSetId) => void
}) {
  const t = useTranslations('settings.appearance')
  const [active, setActive] = useState<FontSetId>(selectedFont || DEFAULT_FONT_SET)

  useEffect(() => {
    if (selectedFont) {
      setActive(selectedFont)
      return
    }
    let stored: string | null = null
    try {
      stored = localStorage.getItem(FONT_SET_STORAGE_KEY)
    } catch {
      // Storage unavailable fallback
    }
    const resolved = isFontSetId(stored) ? stored : DEFAULT_FONT_SET
    setActive(resolved)
    applyFontSet(document.documentElement, resolved)
  }, [selectedFont])

  const choose = (id: FontSetId) => {
    setActive(id)
    applyFontSet(document.documentElement, id)
    try {
      localStorage.setItem(FONT_SET_STORAGE_KEY, id)
    } catch {
      // LocalStorage fallback
    }
    onSelect?.(id)
  }

  return (
    <div
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      role="radiogroup"
      aria-label={t('fontLabel') || 'Font'}
    >
      {FONT_SETS.map((id) => {
        const preview = PREVIEW[id]
        const selected = active === id
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            data-testid={`font-set-${id}`}
            onClick={() => choose(id)}
            className={cn(
              'relative cursor-pointer rounded-lg border p-3 text-left transition-colors',
              selected
                ? 'border-brand bg-brand/5 ring-1 ring-brand/30'
                : 'hover:border-brand/40 hover:bg-muted/40'
            )}
          >
            {selected && (
              <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-brand-foreground">
                <Check className="h-3 w-3" />
              </span>
            )}
            <span
              className="block text-xl font-semibold leading-tight"
              style={{
                fontFamily: preview.display,
                textTransform: preview.caps ? 'uppercase' : undefined,
                letterSpacing: preview.caps ? '0.03em' : undefined,
              }}
            >
              {t('fontSampleHeading') || 'Work order'}
            </span>
            <span className="mt-1 block text-sm" style={{ fontFamily: preview.text }}>
              {t('fontSampleText') || 'Replace ignition coil and spark plugs'}
            </span>
            <span
              className="mt-1 block text-sm tabular-nums text-muted-foreground"
              style={{ fontFamily: preview.mono }}
            >
              2026-1067 · B8S5 O0Il1 · 1 250.00
            </span>
            <span className="mt-2 block text-xs font-medium">{t(`fonts.${id}.name`) || id}</span>
            <span className="block text-xs text-muted-foreground">
              {t(`fonts.${id}.description`) || ''}
            </span>
          </button>
        )
      })}
    </div>
  )
}
