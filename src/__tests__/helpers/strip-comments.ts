/**
 * Remove comments before searching source, for gates that read files.
 *
 * A gate that greps raw source is searching its own explanation as well as the
 * code. Which way that fails depends on what the gate asserts:
 *
 *   * "this must be ABSENT" -- a comment mentioning the thing fails the build
 *     for no reason. Noisy, but someone looks.
 *   * "this must be PRESENT" -- a comment mentioning the thing passes the
 *     build. Silent, and the gate is now decorative.
 *
 * The second already happened here: `unpermissioned-actions` checked that an
 * action names a permission or a role, and the comment written *above*
 * `deleteContent`'s new guard -- explaining that it previously had no
 * `requiredPermissions` -- satisfied it. Deleting the guard left the gate green.
 *
 * ## Why this is a state machine and not two regexes
 *
 * It used to be `replace(/\/\*[\s\S]*?\*\//g, ' ')`. That treats the `/*` in a
 * MIME wildcard -- `'image/*'`, which appears in the upload and support code --
 * as the start of a block comment, and blanks everything up to the next `*​/`
 * anywhere in the file. Whole functions vanished from the text the gate then
 * searched, so a gate looking for something *present* passed because the code
 * it needed to see had been deleted on the way in.
 *
 * Found by a sweep reporting that a test with three `expect` calls had none.
 *
 * So: track quoting. Anything inside '...', "..." or `...` is left alone, and
 * only a `/*` or `//` in code position starts a comment.
 */

/** Strip JS/TS comments, leaving string contents intact. */
export function withoutComments(source: string): string {
  let out = ''
  let i = 0

  while (i < source.length) {
    const c = source[i]
    const next = source[i + 1]

    // Strings: copy verbatim, honouring escapes, so `'image/*'` survives.
    if (c === '"' || c === "'" || c === '`') {
      const quote = c
      out += c
      i++
      while (i < source.length) {
        if (source[i] === '\\') {
          out += source[i] + (source[i + 1] ?? '')
          i += 2
          continue
        }
        out += source[i]
        if (source[i] === quote) {
          i++
          break
        }
        i++
      }
      continue
    }

    if (c === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++
      continue
    }

    if (c === '/' && next === '*') {
      i += 2
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        // Newlines are kept so line numbers do not move. A caller reporting
        // "file:line" would otherwise point somewhere else entirely.
        if (source[i] === '\n') out += '\n'
        i++
      }
      i += 2
      continue
    }

    out += c
    i++
  }

  return out
}

/** Strip `--` comments, for SQL. */
export function withoutSqlComments(source: string): string {
  return source
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
}
