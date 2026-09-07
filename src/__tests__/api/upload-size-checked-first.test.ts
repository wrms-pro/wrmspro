/**
 * The size limit has to be checked before the file is read, not after.
 *
 * Every upload route used to reach its limit through `validateUpload`, which
 * needs the bytes -- so an oversized file was fully resident in memory by the
 * time anything decided to refuse it. Measured on a 50MB upload:
 * `request.formData()` costs about 100MB of external memory, and
 * `file.arrayBuffer()` costs about 100MB again. The second half is avoidable
 * for a file that was going to be rejected; at service-files' 500MB limit that
 * is roughly a gigabyte not allocated per refused request.
 *
 * This is a source-level test on purpose. The property is an *ordering* between
 * two statements, and the cheapest way for it to regress is someone adding a
 * new upload route by copying an old one.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkUploadSize } from '@/lib/uploads'

const UPLOAD_DIR = join(process.cwd(), 'src/app/api/protected/upload')

function uploadRoutes(): { name: string; source: string }[] {
  const routes: { name: string; source: string }[] = []
  const visit = (dir: string, label: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) visit(full, entry)
      else if (entry === 'route.ts')
        routes.push({ name: label, source: readFileSync(full, 'utf8') })
    }
  }
  visit(UPLOAD_DIR, 'upload')
  return routes
}

/**
 * Three routes now delegate the whole pipeline to `receiveUpload`, so the
 * ordering lives there for them. The rule is therefore: every upload route
 * either delegates, or does the ordering itself. A route that does neither is
 * reading the body before it knows how big it is.
 */
const UPLOADS_LIB = readFileSync(join(process.cwd(), 'src/lib/uploads.ts'), 'utf8')

/**
 * Only the body of `receiveUpload`, not the whole module.
 *
 * The first version of this searched the file and passed while the statements
 * inside the function were in the wrong order -- `checkUploadSize` is *defined*
 * near the top of the same file, so `indexOf` found the declaration and
 * compared that against the read. Caught by planting the reordering; the gate
 * has to look at the function it is talking about.
 */
const SHARED_PIPELINE = (() => {
  const start = UPLOADS_LIB.indexOf('export async function receiveUpload(')
  return start === -1 ? '' : UPLOADS_LIB.slice(start)
})()

describe('the shared upload pipeline checks size before reading the body', () => {
  it('exists, and is what the delegating routes rely on', () => {
    expect(SHARED_PIPELINE, 'receiveUpload not found in lib/uploads.ts').not.toBe('')
  })

  it('checks the size before it reads the bytes', () => {
    const guard = SHARED_PIPELINE.indexOf('checkUploadSize(')
    const read = SHARED_PIPELINE.indexOf('await file.arrayBuffer()')
    expect(guard).toBeGreaterThan(-1)
    expect(read).toBeGreaterThan(-1)
    expect(guard, 'receiveUpload reads the file before checking its size').toBeLessThan(read)
  })

  it('checks the same limit it enforces', () => {
    // One `maxBytes` reaches both the guard and validateUpload, so a route
    // cannot set them apart. Pinned so that stays true.
    expect(SHARED_PIPELINE).toContain('checkUploadSize(file, options.maxBytes)')
    expect(SHARED_PIPELINE).toContain('maxBytes: options.maxBytes')
  })
})

describe('upload routes check size before reading the body', () => {
  const allRoutes = uploadRoutes()
  const routes = allRoutes.filter((r) => r.source.includes('arrayBuffer()'))

  it('found the routes to check', () => {
    // Guards the sweep itself: a rename that silently matched nothing would
    // otherwise make every assertion below pass vacuously.
    expect(allRoutes.length).toBeGreaterThanOrEqual(7)
    expect(routes.length).toBeGreaterThanOrEqual(4)
  })

  it.each(allRoutes.map((r) => [r.name, r.source]))(
    '%s either delegates or guards its own read',
    (name, source) => {
      const delegates = source.includes('receiveUpload(')
      const guards = source.includes('checkUploadSize(')
      expect(
        delegates || guards,
        `${name} neither delegates to receiveUpload nor calls checkUploadSize`
      ).toBe(true)
    }
  )

  it.each(routes.map((r) => [r.name, r.source]))('%s', (name, source) => {
    const guard = source.indexOf('checkUploadSize(')
    const read = source.indexOf('await file.arrayBuffer()')

    expect(guard, `${name} does not call checkUploadSize`).toBeGreaterThan(-1)
    expect(guard, `${name} reads the file before checking its size`).toBeLessThan(read)
  })

  it.each(
    routes.map((r) => [r.name, r.source])
  )('%s checks the same limit it enforces', (name, source) => {
    // A guard with a different threshold to the policy would reject at the
    // wrong size, which is worse than not guarding at all.
    const guard = source.match(/checkUploadSize\(file,\s*([^)]+)\)/)?.[1].trim()
    const policy = source.match(/maxBytes:\s*([^,}]+)/)?.[1].trim()
    expect(guard, `${name}`).toBe(policy)
  })
})

describe('checkUploadSize', () => {
  const LIMIT = 5 * 1024 * 1024

  it('passes a file inside the limit', () => {
    expect(checkUploadSize({ size: 1024 }, LIMIT)).toBeNull()
  })

  it('passes a file exactly on the limit', () => {
    expect(checkUploadSize({ size: LIMIT }, LIMIT)).toBeNull()
  })

  it('refuses a file one byte over', () => {
    expect(checkUploadSize({ size: LIMIT + 1 }, LIMIT)).toMatchObject({ ok: false, status: 413 })
  })

  it('reports the limit in megabytes', () => {
    expect(checkUploadSize({ size: LIMIT + 1 }, LIMIT)?.error).toBe('File must be under 5MB')
  })

  it('passes an empty file', () => {
    // Emptiness is not this function's problem; content sniffing rejects it.
    expect(checkUploadSize({ size: 0 }, LIMIT)).toBeNull()
  })
})
