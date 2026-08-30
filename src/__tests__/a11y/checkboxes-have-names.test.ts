/**
 * Every checkbox says what it does.
 *
 * A `Checkbox` here is a Radix control -- a `<button role="checkbox">`, not an
 * `<input>` -- and it renders no text of its own. Without a name a screen
 * reader announces "checkbox, not checked" and nothing about what would
 * change.
 *
 * There are two legitimate ways to name one, and both are in use, so the check
 * has to understand both rather than insisting on `aria-label`:
 *
 *   1. Wrapped in a `<label>` that has text. `<button>` is a labelable
 *      element, so this genuinely names it -- verified by rendering one
 *      against dom-accessibility-api rather than assumed, because the rule is
 *      often quoted as applying only to `<input>`.
 *   2. An `id` paired with a `<Label htmlFor>`.
 *
 * Three had neither: the select-all boxes in the customers, inventory and
 * findings table headers, each of which toggles every row on the page. A
 * fourth, on custom fields, sat beside a `<Label>` with no `htmlFor` -- so it
 * announced as unlabelled, and clicking the text did not toggle it either.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readOpeningTag, textOutsideTags } from '../helpers/jsx-tags'

const ROOT = join(process.cwd(), 'src')

function componentFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__' || entry === 'node_modules') continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...componentFiles(full))
    else if (entry.endsWith('.tsx')) out.push(full)
  }
  return out
}

const ATTRIBUTE = (name: string) => new RegExp(`${name}=(?:\\{([^}]*)\\}|"([^"]*)")`)

/** `name={expr}` or `name="literal"`, returning the expression text. */
function attribute(text: string, name: string): string | null {
  const match = ATTRIBUTE(name).exec(text)
  if (!match) return null
  return (match[1] ?? match[2] ?? '').trim()
}

/** Ranges of `<label>...</label>` whose content is capable of naming a control. */
function namingLabelRanges(source: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  const opens = /<label\b/g
  let m: RegExpExecArray | null = opens.exec(source)
  while (m !== null) {
    const close = source.indexOf('</label>', m.index)
    if (close !== -1) {
      const text = textOutsideTags(source, readOpeningTag(source, m.index).end, close)
      if (text.includes('{') || /[A-Za-z]/.test(text)) ranges.push([m.index, close])
    }
    m = opens.exec(source)
  }
  return ranges
}

const unnamed: string[] = []
let checkboxes = 0

for (const file of componentFiles(ROOT)) {
  const source = readFileSync(file, 'utf8')
  if (!source.includes('<Checkbox')) continue

  const labelledIds = new Set<string>()
  const htmlFors = /htmlFor=(?:\{([^}]*)\}|"([^"]*)")/g
  let h: RegExpExecArray | null = htmlFors.exec(source)
  while (h !== null) {
    labelledIds.add((h[1] ?? h[2] ?? '').trim())
    h = htmlFors.exec(source)
  }

  const labels = namingLabelRanges(source)
  const tags = /<Checkbox\b/g
  let c: RegExpExecArray | null = tags.exec(source)
  while (c !== null) {
    checkboxes++
    const at = c.index
    const attrs = source.slice(at, readOpeningTag(source, at).end)

    const named =
      attrs.includes('aria-label') ||
      attrs.includes('aria-labelledby') ||
      labelledIds.has(attribute(attrs, 'id') ?? '\u0000') ||
      labels.some(([start, end]) => start < at && at < end)

    if (!named) {
      const line = source.slice(0, at).split('\n').length
      const relative = file.slice(process.cwd().length + 1).split('\\').join('/')
      unnamed.push(`${relative}:${line}`)
    }
    c = tags.exec(source)
  }
}

describe('checkboxes have accessible names', () => {
  it('found checkboxes to check', () => {
    // Vacuity guard: a renamed component or a changed import would otherwise
    // report a clean sweep over nothing at all.
    expect(checkboxes, 'almost no checkboxes were scanned').toBeGreaterThan(40)
  })

  it('every one is named', () => {
    expect(
      unnamed,
      'a Radix checkbox renders no text, so with no name it announces only ' +
        '"checkbox". Wrap it in a <label> with text, or give it an id and a ' +
        `<Label htmlFor>:\n${unnamed.join('\n')}`
    ).toEqual([])
  })
})
