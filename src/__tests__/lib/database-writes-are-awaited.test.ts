/**
 * Every database write has something waiting for it.
 *
 * An unawaited write is not merely slow. The request can finish first, so the
 * write may be cut short; a rejection becomes an unhandled promise rejection
 * that reaches no `catch`, no log and no error tracker; and the caller reports
 * success either way. It is the failure mode where a customer is told their
 * invoice was saved and it was not.
 *
 * The codebase is clean today -- 568 writes, none floating -- so this exists to
 * keep it that way. `await` is easy to forget in a callback.
 *
 * ## What does not count
 *
 * A promise inside `$transaction([...])` or `Promise.all([...])` is
 * deliberately unawaited: the array is what gets awaited. So a write that is
 * an argument, an array element, or the right-hand side of an assignment is
 * fine. What is flagged is a write that begins its own statement with nothing
 * in front of it.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { withoutComments } from '../helpers/strip-comments'

const ROOT = join(process.cwd(), 'src')

const WRITE =
  /\b(?:db|tx|client|prisma)\s*\.\s*\w+\s*\.\s*(?:create|createMany|update|updateMany|upsert|delete|deleteMany)\s*\(/g

/**
 * Characters that mean the call continues an expression rather than starting a
 * statement.
 *
 * Listed this way round on purpose. The first version required `;`, `{` or `}`
 * *before* the call to count it as a statement, which assumed semicolons --
 * and most of this codebase omits them, so a write following a line ending in
 * `)` read as mid-expression. The scan reported nothing anywhere and looked
 * like good news. It was found by planting a floating write and watching it
 * come back clean.
 */
const CONTINUATION = ',([=+&|?:>'

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__' || entry === 'node_modules' || entry === 'generated') continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full))
    else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) out.push(full)
  }
  return out
}

const floating: string[] = []
let writes = 0

for (const file of sourceFiles(ROOT)) {
  // Comments are stripped so the walk back reaches the token before the call.
  // An explanatory comment between `,` and a `$transaction` element otherwise
  // looks like the preceding token, which flagged three of the first four.
  const source = withoutComments(readFileSync(file, 'utf8'))

  WRITE.lastIndex = 0
  let match: RegExpExecArray | null = WRITE.exec(source)
  while (match !== null) {
    writes++

    let i = match.index - 1
    // A carriage return is skipped too. On a CRLF checkout the walk back
    // from a write lands on it, and it is neither whitespace to this loop
    // nor a continuation character, so every concise arrow body -- `(tx) =>`
    // on one line, the write on the next -- was reported as floating. Ten
    // false positives on Windows and none on Linux, which is the worst
    // shape for a gate: noise where it runs, silence where it matters.
    while (
      i >= 0 &&
      (source[i] === ' ' || source[i] === '\t' || source[i] === '\n' || source[i] === '\r')
    )
      i--
    const previous = i >= 0 ? source[i] : ';'

    const lineStart = source.lastIndexOf('\n', match.index) + 1
    const lineEnd = source.indexOf('\n', match.index)
    const line = source.slice(lineStart, lineEnd === -1 ? source.length : lineEnd)

    const continues = CONTINUATION.includes(previous)
    const consumed = /\b(?:await|return|void|yield)\b/.test(line)

    if (!continues && !consumed) {
      const relative = file
        .slice(process.cwd().length + 1)
        .split('\\')
        .join('/')
      const lineNumber = source.slice(0, match.index).split('\n').length
      floating.push(`${relative}:${lineNumber}  ${line.trim().slice(0, 80)}`)
    }
    match = WRITE.exec(source)
  }
}

describe('database writes are awaited', () => {
  it('found writes to check', () => {
    // Vacuity guard: a changed client name or a moved directory would report a
    // clean sweep over nothing, which is what this check is most at risk of.
    expect(writes, 'almost no database writes were scanned').toBeGreaterThan(400)
  })

  it('none is left floating', () => {
    expect(
      floating,
      'a write with nothing awaiting it can be cut short when the request ends, ' +
        'and its rejection reaches no catch and no log:\n' +
        floating.join('\n')
    ).toEqual([])
  })
})
