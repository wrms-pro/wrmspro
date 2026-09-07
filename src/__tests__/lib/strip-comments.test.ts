/**
 * The comment stripper several gates depend on.
 *
 * It was two regexes. `replace(/\/\*[\s\S]*?\*\//g, ' ')` treats the `/*` in a
 * MIME wildcard -- `'image/*'`, which the upload and support code both contain
 * -- as a block comment opener, and blanks everything to the next `*​/`
 * anywhere in the file. Functions disappeared from the text the gates then
 * searched, which for a gate checking that something is *present* means a
 * silent pass.
 *
 * Found because a sweep reported that a test with three `expect` calls had
 * none. Two live gates were reading a truncated file:
 * `permission-vocabulary` (scans supportRequest.ts) and
 * `failure-assertions-say-why` (scans the support test).
 */
import { describe, expect, it } from 'vitest'
import { withoutComments, withoutSqlComments } from '../helpers/strip-comments'

describe('withoutComments', () => {
  it('removes a line comment', () => {
    expect(withoutComments('const a = 1 // note').trim()).toBe('const a = 1')
  })

  it('removes a block comment', () => {
    expect(withoutComments('a/* note */b')).toBe('ab')
  })

  it('leaves a MIME wildcard alone', () => {
    // The bug. Everything after this used to vanish.
    const source = ["const ACCEPT = 'image/*'", 'const after = keepMe()'].join('\n')
    const stripped = withoutComments(source)
    expect(stripped).toContain("'image/*'")
    expect(stripped, 'code after the wildcard was swallowed').toContain('keepMe()')
  })

  it.each([
    ['single quotes', "const t = 'image/*'"],
    ['double quotes', 'const t = "video/*"'],
    ['template literal', 'const t = `audio/*`'],
    ['a URL', "const u = 'https://x.test/a/*/b'"],
  ])('does not open a comment inside %s', (_label, line) => {
    const source = [line, 'const after = keepMe()'].join('\n')
    expect(withoutComments(source)).toContain('keepMe()')
  })

  it('keeps an escaped quote from ending the string early', () => {
    const source = ["const s = 'it\\'s /* not a comment */'", 'const after = keepMe()'].join('\n')
    const stripped = withoutComments(source)
    expect(stripped).toContain('keepMe()')
    expect(stripped).toContain('not a comment')
  })

  it('preserves line numbers across a multi-line block comment', () => {
    // A caller reporting "file:line" points somewhere else if these move.
    const source = ['one', '/* two', 'three', 'four */', 'five'].join('\n')
    expect(withoutComments(source).split('\n')).toHaveLength(5)
    expect(withoutComments(source).split('\n')[4]).toBe('five')
  })

  it('still removes a comment that mentions a MIME wildcard', () => {
    expect(withoutComments('a // allow image/* here\nb').replace(/\s/g, '')).toBe('ab')
  })

  it('handles a comment marker inside a string inside a comment', () => {
    expect(withoutComments("a/* he said 'image/*' */b").replace(/\s/g, '')).toBe('ab')
  })
})

describe('withoutSqlComments', () => {
  it('removes full-line -- comments and keeps statements', () => {
    const sql = ['-- a note', 'SELECT 1;', '  -- indented note', 'SELECT 2;'].join('\n')
    expect(withoutSqlComments(sql)).toBe(['SELECT 1;', 'SELECT 2;'].join('\n'))
  })
})
