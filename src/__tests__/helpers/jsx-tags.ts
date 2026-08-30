/**
 * Walking JSX opening tags, for the checks that read source rather than render
 * it.
 *
 * Two accessibility gates need to know where a tag's attributes stop, and both
 * had written their own walker. The naive versions are wrong in ways that make
 * a gate quietly permissive rather than noisy:
 *
 *   - `indexOf('>')` ends the tag at the arrow in
 *     `onCheckedChange={(v) => setShown(!!v)}`, so every attribute after the
 *     first handler is invisible.
 *   - `/<[^>]*>/` has the same fault when used to strip tags, and leaves the
 *     tail of the handler behind as what looks like element text -- which made
 *     an empty `<label>` read as though it named the control inside it.
 *   - Ignoring quotes ends the tag on a `>` inside an attribute string.
 *
 * One implementation, used by both, so a fix reaches both.
 */

export interface OpeningTag {
  /** Index just past the closing `>`. */
  end: number
  /** `true` for `<Foo />`, which has no body. */
  selfClosing: boolean
}

/**
 * Read the opening tag that starts at `from`.
 *
 * Tracks quotes and brace depth, so a `>` inside a string attribute or inside
 * an expression does not end the tag.
 */
export function readOpeningTag(source: string, from: number): OpeningTag {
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
    else if (depth === 0 && c === '/' && source[i + 1] === '>') {
      return { end: i + 2, selfClosing: true }
    } else if (depth === 0 && c === '>') {
      return { end: i + 1, selfClosing: false }
    }
  }

  return { end: source.length, selfClosing: false }
}

/**
 * Everything between `from` and `to` that is not inside a tag.
 *
 * What is left is the text and the interpolated expressions -- what a reader
 * of the rendered page would see, near enough to judge whether an element has
 * a name.
 */
export function textOutsideTags(source: string, from: number, to: number): string {
  let text = ''
  let i = from

  while (i < to) {
    if (source[i] === '<') {
      i = readOpeningTag(source, i).end
      continue
    }
    text += source[i]
    i++
  }

  return text
}
