/**
 * Every documentation link resolves to a page that exists.
 *
 * The docs live in content/docs and are served at /docs. Links to them come
 * from three places -- the app's "Read more" links, the docs' own
 * cross-references, and the redirects that keep old addresses working -- and
 * a renamed or deleted page would break any of them silently. This test reads
 * the files rather than running the site, so it is fast and runs everywhere.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LEGACY_DOC_REDIRECTS } from '@/features/docs/lib/legacy-redirects.mjs'

const ROOT = process.cwd()
const CONTENT = join(ROOT, 'content', 'docs')

function walk(dir: string, ext: string[]): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : walk(path, ext)
    return ext.some((e) => name.endsWith(e)) ? [path] : []
  })
}

/** `/docs/a/b#x` → does content/docs/a/b.mdx or content/docs/a/b/index.mdx exist? */
function pageExists(url: string): boolean {
  const path = url
    .split('#')[0]
    .split('?')[0]
    .replace(/^\/docs\/?/, '')
    .replace(/\/$/, '')
  if (path === '') return existsSync(join(CONTENT, 'index.mdx'))
  return existsSync(join(CONTENT, `${path}.mdx`)) || existsSync(join(CONTENT, path, 'index.mdx'))
}

const mdxFiles = walk(CONTENT, ['.mdx'])

describe('documentation links', () => {
  it('every /docs link in the app points to an existing page', () => {
    const sources = walk(join(ROOT, 'src'), ['.ts', '.tsx']).filter(
      (f) =>
        !f.includes('__tests__') && !f.includes(join('features', 'docs', 'lib', 'legacy-redirects'))
    )
    const broken: string[] = []
    for (const file of sources) {
      const text = readFileSync(file, 'utf8')
      for (const m of text.matchAll(/['"`](\/docs(?:\/[a-z0-9-]+)*)['"`]/g)) {
        if (!pageExists(m[1])) broken.push(`${relative(ROOT, file)} → ${m[1]}`)
      }
    }
    expect(broken).toEqual([])
  })

  it('the About page guides point to existing pages', () => {
    const about = readFileSync(
      join(ROOT, 'src/app/(authenticated)/settings/about/page.tsx'),
      'utf8'
    )
    const paths = [...about.matchAll(/path: '([^']+)'/g)].map((m) => `/docs${m[1]}`)
    expect(paths.length).toBeGreaterThan(0)
    expect(paths.filter((p) => !pageExists(p))).toEqual([])
  })

  it('every link inside the docs points to an existing page', () => {
    const broken: string[] = []
    for (const file of mdxFiles) {
      const text = readFileSync(file, 'utf8')
      const links = [
        ...[...text.matchAll(/\]\((\/docs[^)\s]*)\)/g)].map((m) => m[1]),
        ...[...text.matchAll(/href="(\/docs[^"]*)"/g)].map((m) => m[1]),
        ...[...text.matchAll(/pages=\{\[([^\]]*)\]\}/g)].flatMap((m) =>
          [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])
        ),
      ]
      for (const link of links)
        if (!pageExists(link)) broken.push(`${relative(CONTENT, file)} → ${link}`)
    }
    expect(broken).toEqual([])
  })

  it('every screenshot a page uses exists in public/', () => {
    const missing: string[] = []
    for (const file of mdxFiles) {
      for (const m of readFileSync(file, 'utf8').matchAll(/src="(\/docs\/screenshots\/[^"]+)"/g)) {
        if (!existsSync(join(ROOT, 'public', m[1])))
          missing.push(`${relative(CONTENT, file)} → ${m[1]}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('every screenshot has alt text', () => {
    const noAlt: string[] = []
    for (const file of mdxFiles) {
      for (const m of readFileSync(file, 'utf8').matchAll(
        /<Screenshot[^>]*?src="[^"]+"[^>]*?\/>/gs
      )) {
        if (!/alt="[^"]{10,}"/.test(m[0])) noAlt.push(relative(CONTENT, file))
      }
    }
    expect(noAlt).toEqual([])
  })

  it('old documentation addresses redirect to existing pages', () => {
    const broken = Object.entries(LEGACY_DOC_REDIRECTS as Record<string, string>)
      .filter(([, to]) => !pageExists(to))
      .map(([from, to]) => `${from} → ${to}`)
    expect(broken).toEqual([])
  })

  it('every page is listed in its section navigation', () => {
    const unlisted: string[] = []
    for (const file of mdxFiles) {
      const rel = relative(CONTENT, file).replace(/\\/g, '/')
      const parts = rel.split('/')
      if (parts.length !== 2 || parts[1] === 'index.mdx') continue
      const meta = JSON.parse(readFileSync(join(CONTENT, parts[0], 'meta.json'), 'utf8')) as {
        pages: string[]
      }
      if (!meta.pages.includes(parts[1].replace(/\.mdx$/, ''))) unlisted.push(rel)
    }
    expect(unlisted).toEqual([])
  })
})
