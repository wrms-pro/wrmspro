/**
 * Every dropdown has an accessible name.
 *
 * A combobox takes its name from a label, not from the value it displays, so a
 * <SelectTrigger> with no label is announced as just "combobox" (axe
 * `button-name`). 58 of 78 were in that state. Each must now carry an
 * aria-label / aria-labelledby, or an id that a <Label htmlFor> in the same
 * file points at.
 */
import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { globSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SRC = join(process.cwd(), 'src')
const files = (globSync('**/*.tsx', { cwd: SRC }) as string[]).filter(
  (f) => !f.includes('__tests__') && !f.replaceAll('\\', '/').endsWith('components/ui/select.tsx')
)

function unnamedTriggers(): string[] {
  const out: string[] = []
  for (const f of files) {
    const s = readFileSync(join(SRC, f), 'utf8')
    for (const m of s.matchAll(/<SelectTrigger\b([^>]*)>/g)) {
      const attrs = m[1]
      if (/aria-label|aria-labelledby/.test(attrs)) continue
      const id = attrs.match(/\bid=["{]([^"}]+)/)?.[1]
      if (id && new RegExp(`htmlFor=["{]${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(s))
        continue
      out.push(`${relative(process.cwd(), join(SRC, f))}:${s.slice(0, m.index).split('\n').length}`)
    }
  }
  return out
}

describe('select triggers', () => {
  it('finds the triggers at all', () => {
    const count = files.reduce(
      (n, f) => n + (readFileSync(join(SRC, f), 'utf8').match(/<SelectTrigger\b/g)?.length ?? 0),
      0
    )
    expect(count).toBeGreaterThan(50)
  })

  it('every one has an accessible name', () => {
    expect(unnamedTriggers()).toEqual([])
  })
})

describe('popover pickers (role="combobox" buttons)', () => {
  it('every one has an accessible name', () => {
    const unnamed: string[] = []
    for (const f of files) {
      const s = readFileSync(join(SRC, f), 'utf8')
      for (const m of s.matchAll(/role="combobox"/g)) {
        const start = s.lastIndexOf('<', m.index)
        const tag = s.slice(start, s.indexOf('>', m.index))
        if (!/aria-label|aria-labelledby|\bid=/.test(tag)) {
          unnamed.push(`${f}:${s.slice(0, m.index).split('\n').length}`)
        }
      }
    }
    expect(unnamed).toEqual([])
  })
})
