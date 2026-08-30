/**
 * A button that is only an icon still says what it does.
 *
 * Rendered, `<Button><Pencil /></Button>` has no text, so a screen reader
 * announces "button" and nothing else: the user is told there is something to
 * press and not what pressing it does. Keyboard users get the same nothing,
 * since `title` is a hover tooltip.
 *
 * ## Why this is a scanner and not a regex
 *
 * The first version matched `<Button([\s\S]*?)>` for the attributes, which runs
 * straight past the closing `>` of the tag and swallows the body. Every
 * combobox trigger -- a button holding the selected value *and* a chevron --
 * came back as icon-only, because the chevron is the last thing before
 * `</Button>`. Tightening the attributes to `[^>]*` does not work either: an
 * `onClick={() => ...}` contains a `>`.
 *
 * So the tag end is found by scanning, tracking `{}` depth and quotes, and the
 * body is compared against "exactly one self-closing element and nothing else".
 * That makes a button with any text safe by construction.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(process.cwd(), 'src')

/**
 * Ways a button can carry an accessible name.
 *
 * `asChild` is here because it means the Button renders *as* its child rather
 * than wrapping it -- no button element of its own, and the child carries the
 * content and the name. The two alert-dialog wrappers are that shape.
 */
const NAMED = /aria-label=|aria-labelledby=|title=|sr-only|asChild/

/** A body that is one self-closing element and nothing else. */
const ONLY_AN_ELEMENT = /^\s*<(\w+)\b[^>]*\/>\s*$/

/** Buttons whose name comes from somewhere this cannot see. */
const KNOWN_UNNAMED: Record<string, string> = {}

/** Index just past the `>` that closes a JSX opening tag, or -1. */
function endOfOpeningTag(source: string, from: number): number {
  let depth = 0
  let quote: string | null = null
  for (let i = from; i < source.length; i++) {
    const c = source[i]
    if (quote) {
      if (c === quote) quote = null
      continue
    }
    if (c === '"' || c === "'" || c === '`') quote = c
    else if (c === '{') depth++
    else if (c === '}') depth--
    else if (c === '>' && depth === 0) return i + 1
    else if (c === '/' && source[i + 1] === '>' && depth === 0) return -1 // self-closing
  }
  return -1
}

function iconOnlyButtons(source: string): { icon: string; open: string; index: number }[] {
  const found: { icon: string; open: string; index: number }[] = []
  for (const match of source.matchAll(/<Button\b/g)) {
    const start = match.index
    const afterTag = endOfOpeningTag(source, start)
    if (afterTag === -1) continue
    const close = source.indexOf('</Button>', afterTag)
    if (close === -1) continue
    // A nested Button means this is not the body we think it is.
    if (source.slice(afterTag, close).includes('<Button')) continue
    const body = source.slice(afterTag, close)
    const only = body.match(ONLY_AN_ELEMENT)
    if (only) found.push({ icon: only[1], open: source.slice(start, afterTag), index: start })
  }
  return found
}

function componentFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry !== '__tests__' && entry !== 'generated') out.push(...componentFiles(full))
    } else if (entry.endsWith('.tsx')) {
      out.push(full)
    }
  }
  return out
}

const files = componentFiles(SRC)

function scan() {
  const unnamed: string[] = []
  let total = 0
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    const rel = file.slice(SRC.length + 1).split('\\').join('/')
    for (const button of iconOnlyButtons(source)) {
      total++
      if (NAMED.test(button.open)) continue
      if (rel in KNOWN_UNNAMED) continue
      unnamed.push(`${rel}:${source.slice(0, button.index).split('\n').length}  <${button.icon} />`)
    }
  }
  return { unnamed, total }
}

describe('icon-only buttons', () => {
  const { unnamed, total } = scan()

  it('found components to check', () => {
    // Vacuity guard: a moved directory would otherwise report a clean sweep.
    expect(files.length, 'almost no .tsx files found').toBeGreaterThan(300)
  })

  it('finds the pattern it is looking for', () => {
    // The other half. If the scanner stops recognising the shape, this check
    // covers nothing while still passing.
    expect(total, 'the icon-only button shape matched nothing at all').toBeGreaterThan(15)
  })

  it('all say what they do', () => {
    expect(
      unnamed,
      'a button whose only content is an icon is announced as "button" with no ' +
        'name. Add aria-label -- title alone is a hover tooltip -- or list the ' +
        `file in KNOWN_UNNAMED with the reason:\n${unnamed.join('\n')}`
    ).toEqual([])
  })

  it('the exemption list still describes files that exist', () => {
    const names = new Set(files.map((f) => f.slice(SRC.length + 1).split('\\').join('/')))
    const stale = Object.keys(KNOWN_UNNAMED).filter((f) => !names.has(f))
    expect(stale, 'KNOWN_UNNAMED names a file that is gone').toEqual([])
  })
})
