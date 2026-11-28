/**
 * Every checkbox, switch and textarea says what it does.
 *
 * `Checkbox` and `Switch` are Radix controls -- a `<button role="checkbox">`
 * or `role="switch"`, not an `<input>` -- and they render no text of their
 * own. Without a name a screen reader announces "switch, on" and nothing about
 * what would change.
 *
 * There are three legitimate ways to name one, and all three are in use, so
 * the check has to understand them rather than insisting on `aria-label`:
 *
 *   1. Wrapped in a `<label>` that has text. `<button>` is a labelable
 *      element, so this genuinely names it -- verified by rendering one
 *      against dom-accessibility-api rather than assumed, because the rule is
 *      often quoted as applying only to `<input>`.
 *   2. An `id` paired with a `<Label htmlFor>`, also verified by rendering.
 *   3. `aria-label`.
 *
 * Twenty-two had none of them, nearly all the same shape: the shadcn settings
 * row, where a `<Label>` and a description sit in one div and the control sits
 * in the next, so the label is a sibling that names nothing. The select-all
 * boxes in three table headers -- each toggling every row on the page -- and
 * the only field in the notify-customer dialog were unnamed outright.
 *
 * The line-item editors were the other cluster. `FieldRow` shows each column
 * name in a `<span>` beside the control, and its own comment explains why: a
 * bare column of number boxes "gives no clue which box is the price and which
 * is the markup". That was solved for people who can see it and for nobody
 * else -- a span names nothing, and it is `display: none` from `lg` up, so
 * even wrapping it in a `<label>` would have named the control only on a
 * phone.
 *
 * ## What this deliberately does not cover
 *
 * **`placeholder` counts as a name here.** It is a weak one: it disappears as
 * soon as anyone types, and it is a poor substitute for a visible label. 71
 * inputs and 13 textareas rely on it alone. Rejecting it would be the stricter
 * rule, but the fix is a visible design change rather than a wiring change, so
 * it is recorded rather than forced.
 *
 * **`src/components/ui` is skipped.** Both controls left unnamed there --
 * `sidebar.tsx` and the hour/minute fields in `datetime-picker.tsx` -- are
 * generic primitives that spread `{...props}`, so naming them is the caller's
 * job. The time fields are now named: `DateTimePicker` takes a `timeLabels`
 * prop and both callers pass it, which `overlays-close-on-escape.test.tsx`
 * asserts per call site — "the caller can supply a name" was already true when
 * this was written, and no caller did.
 *
 * **`SelectTrigger` is not checked.** It takes its name from the placeholder
 * on the nested `SelectValue`, which a source scan cannot see, so it would
 * report 57 failures that are not real.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readOpeningTag, textOutsideTags } from '../helpers/jsx-tags'

const ROOT = join(process.cwd(), 'src')

/** Controls that render no text of their own, and whether a placeholder names one. */
const CONTROLS = [
  { tag: 'Checkbox', placeholderNames: false },
  { tag: 'Switch', placeholderNames: false },
  { tag: 'Textarea', placeholderNames: true },
  { tag: 'Input', placeholderNames: true },
] as const

/** Below this, assume the scan broke rather than that the code got better. */
const EXPECTED_AT_LEAST: Record<string, number> = {
  Checkbox: 40,
  Switch: 45,
  Textarea: 40,
  Input: 300,
}

/** Generic primitives, named by whoever uses them. See the note above. */
const SKIP = join(ROOT, 'components', 'ui')

function componentFiles(dir: string): string[] {
  const out: string[] = []
  if (dir === SKIP) return out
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

const files = componentFiles(ROOT)

function scan(tag: string, placeholderNames: boolean) {
  const unnamed: string[] = []
  let total = 0

  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    if (!source.includes(`<${tag}`)) continue

    const labelledIds = new Set<string>()
    const htmlFors = /htmlFor=(?:\{([^}]*)\}|"([^"]*)")/g
    let h: RegExpExecArray | null = htmlFors.exec(source)
    while (h !== null) {
      labelledIds.add((h[1] ?? h[2] ?? '').trim())
      h = htmlFors.exec(source)
    }

    const labels = namingLabelRanges(source)
    const tags = new RegExp(`<${tag}\\b`, 'g')
    let c: RegExpExecArray | null = tags.exec(source)
    while (c !== null) {
      total++
      const at = c.index
      const attrs = source.slice(at, readOpeningTag(source, at).end)

      const named =
        attrs.includes('aria-label') ||
        attrs.includes('aria-labelledby') ||
        (placeholderNames && attrs.includes('placeholder')) ||
        labelledIds.has(attribute(attrs, 'id') ?? '\u0000') ||
        labels.some(([start, end]) => start < at && at < end)

      if (!named) {
        const line = source.slice(0, at).split('\n').length
        const relative = file
          .slice(process.cwd().length + 1)
          .split('\\')
          .join('/')
        unnamed.push(`${relative}:${line}`)
      }
      c = tags.exec(source)
    }
  }

  return { unnamed, total }
}

describe.each(CONTROLS)('$tag has an accessible name', ({ tag, placeholderNames }) => {
  const { unnamed, total } = scan(tag, placeholderNames)

  it('found controls to check', () => {
    // Vacuity guard: a renamed component or a changed import would otherwise
    // report a clean sweep over nothing at all.
    expect(total, `almost no ${tag} was scanned`).toBeGreaterThan(EXPECTED_AT_LEAST[tag])
  })

  it('every one is named', () => {
    expect(
      unnamed,
      `a ${tag} renders no text of its own, so with no name it announces only ` +
        'its role. Wrap it in a <label> with text, give it an id and a ' +
        `<Label htmlFor>, or set aria-label:\n${unnamed.join('\n')}`
    ).toEqual([])
  })
})
