/**
 * No docs or blog page writes a placeholder as bare `{name}`.
 *
 * In MDX, braces outside code are a JavaScript expression, so
 * `*Invoice {invoiceNumber}*` compiles to a reference to a variable that does
 * not exist. Nothing complains at build time; the page throws when it renders
 * and the reader gets the 500 screen. That took down the Email templates
 * article. A placeholder written about in prose belongs in backticks.
 *
 * Read from the files, like docs-links.test.ts, so it runs without the site.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return walk(path)
    return name.endsWith('.mdx') ? [path] : []
  })
}

/** `{identifier}` in prose: outside frontmatter, fences, inline code and JSX attributes. */
function bareExpressions(source: string): string[] {
  const body = source.replace(/^---[\s\S]*?---/, '')
  const found: string[] = []
  let inFence = false
  for (const line of body.split('\n')) {
    if (line.trim().startsWith('```')) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const prose = line
      .replace(/`[^`]*`/g, '')
      // JSX attribute values: width={1440}, pages={['/docs/a']}
      .replace(/\w+=\{[^}]*\}\}?/g, '')
    for (const match of prose.matchAll(/\{\s*[A-Za-z_][\w.]*\s*\}/g)) {
      found.push(`${match[0]}  in: ${line.trim().slice(0, 100)}`)
    }
  }
  return found
}

describe('MDX content', () => {
  const files = [...walk(join(ROOT, 'content', 'docs')), ...walk(join(ROOT, 'content', 'blog'))]

  it('finds the content', () => {
    expect(files.length).toBeGreaterThan(20)
  })

  it.each(files.map((f) => relative(ROOT, f)))('%s has no bare {placeholder}', (file) => {
    const found = bareExpressions(readFileSync(join(ROOT, file), 'utf-8'))
    expect(found, `Put these in backticks:\n  ${found.join('\n  ')}`).toEqual([])
  })

  it('catches the case that broke the Email templates article', () => {
    expect(
      bareExpressions('for example *Invoice {invoiceNumber} from {companyName}*.')
    ).toHaveLength(2)
    expect(bareExpressions('for example `Invoice {invoiceNumber}`.')).toEqual([])
    expect(bareExpressions('<Screenshot width={1440} />')).toEqual([])
  })
})
