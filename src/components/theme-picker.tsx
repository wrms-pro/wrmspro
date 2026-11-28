'use client'

import { useTranslations } from 'next-intl'
import { Check, Monitor } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTheme } from '@/components/theme-provider'
import { THEMES, type ThemePreference } from '@/lib/themes'

function ThemeSwatch({ colors }: { colors: [string, string, string] }) {
  const [background, surface, primary] = colors
  return (
    <span
      className="flex h-12 w-full items-center overflow-hidden rounded-md border"
      style={{ background }}
    >
      <span className="h-full w-1/4 shrink-0" style={{ background: surface }} />
      <span className="flex flex-1 items-center justify-center">
        <span className="h-2.5 w-8 rounded-full" style={{ background: primary }} />
      </span>
    </span>
  )
}

export function ThemePicker({
  selectedTheme,
  onSelect,
}: {
  selectedTheme?: ThemePreference
  onSelect?: (theme: ThemePreference) => void
}) {
  const t = useTranslations('settings')
  const { theme, setTheme, hydrated } = useTheme()
  const activeTheme = selectedTheme || theme

  const options: Array<{
    id: ThemePreference
    label: string
    swatch?: [string, string, string]
  }> = [
    ...THEMES.map((definition) => ({
      id: definition.id as ThemePreference,
      label: t(`appearance.themes.${definition.id}`),
      swatch: definition.swatch,
    })),
    { id: 'system', label: t('appearance.themes.system') || 'System' },
  ]

  const handleSelect = (id: ThemePreference) => {
    setTheme(id)
    onSelect?.(id)
  }

  return (
    <div
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
      role="radiogroup"
      aria-label={t('appearance.themeLabel') || 'Theme'}
    >
      {options.map((option) => {
        const selected = hydrated && activeTheme === option.id
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            data-testid={`theme-option-${option.id}`}
            onClick={() => handleSelect(option.id)}
            className={cn(
              'group relative rounded-lg border p-2 text-left transition-colors cursor-pointer',
              'hover:border-brand/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              selected ? 'border-brand ring-2 ring-brand/40 bg-brand/5' : 'border-border'
            )}
          >
            {option.swatch ? (
              <ThemeSwatch colors={option.swatch} />
            ) : (
              <span className="flex h-12 w-full items-center justify-center rounded-md border bg-muted">
                <Monitor className="h-5 w-5 text-muted-foreground" />
              </span>
            )}
            <span className="mt-2 flex items-center justify-between gap-2">
              <span className="text-sm font-medium">{option.label}</span>
              {selected && <Check className="h-4 w-4 shrink-0 text-brand-text" />}
            </span>
          </button>
        )
      })}
    </div>
  )
}
