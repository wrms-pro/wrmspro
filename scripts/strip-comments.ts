/**
 * Remove comments before searching source.
 *
 * Shared by the CI gates in this directory and by the test-side gates, which
 * re-export it, so there is one implementation of a thing that has already
 * been wrong twice.
 *
 * ## Why a state machine and not a regex
 *
 * The obvious version is `source.replace(/\/\*[\s\S]*?\*\//g, ' ')`. That
 * treats the `/*` in a MIME wildcard -- `'image/*'`, which the upload and
 * support code both contain -- as the start of a block comment, and blanks
 * everything up to the next `*​/` anywhere in the file. On
 * `features/support/Lib/supportRequest.ts` that removed 37% of the file
 * before the gate reading it saw a single line.
 *
 * ## Why strip at all
 *
 * A gate that greps raw source searches its own explanation along with the
 * code. Which way it fails depends on the assertion:
 *
 *   * "must be ABSENT" -- a comment mentioning the thing fails the build for
 *     no reason. Noisy, and someone looks.
 *   * "must be PRESENT" -- a comment mentioning the thing passes the build.
 *     Silent, and the gate is decorative from then on.
 *
 * The second has happened here more than once, most sharply in
 * `unpermissioned-actions`, where the comment explaining why `deleteContent`
 * needed a guard satisfied the check for the guard.
 */

/** Strip JS/TS comments, leaving string contents and line numbers intact. */
export function withoutComments(source: string): string {
  let out = ''
  let i = 0

  while (i < source.length) {
    const c = source[i]
    const next = source[i + 1]

    // Strings are copied verbatim, escapes included, so `'image/*'` survives.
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
        // Newlines kept, so a caller reporting `file:line` still points at the
        // right line.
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
