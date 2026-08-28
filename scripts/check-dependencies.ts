/**
 * Dependency health gate.
 *
 *   npm run check:deps
 *
 * Two checks that both answer the same question: is what we ship the thing we
 * tested?
 *
 *   1. Known vulnerabilities in the production tree, with an explicit
 *      allowlist of advisories a human has reviewed. A gate that cannot be
 *      green gets deleted, so unfixable-but-harmless advisories are recorded
 *      here with a reason instead of turning the check off.
 *
 *   2. The runtime versions the Dockerfile installs against the ranges
 *      package.json declares. CI installs from the lockfile; the image then
 *      re-installs several packages from the registry, so the two can drift
 *      apart silently and CI would never notice.
 *
 * Runs with plain node -- no tsx, no network beyond `npm audit`.
 */

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const ROOT = process.cwd()

/**
 * Advisories a human has reviewed and accepted, with the reasoning.
 *
 * Keyed by advisory URL, which is stable. Anything not listed fails the build.
 */
const ACKNOWLEDGED: Array<{ url: string; reason: string; reviewed: string }> = [
  {
    url: 'https://github.com/advisories/GHSA-ggr8-5vv4-36mx',
    reviewed: '2026-08-28',
    reason:
      'deepmerge-ts stack exhaustion on recursive object graphs, reached via @prisma/config ' +
      '<- prisma. The only remediation npm offers is prisma@6.12.0, a major downgrade from the ' +
      '7.x line this schema requires. Not reachable from user input: @prisma/config merges ' +
      'prisma.config.ts, a developer-authored file read at CLI time. Anyone able to control it ' +
      'already has code execution. Revisit when Prisma ships a 7.x with deepmerge-ts >=8.',
  },
]

/** Fail on this severity and above. */
const FAIL_AT = ['high', 'critical']

type AuditVulnerability = {
  name: string
  severity: string
  via: Array<string | { title?: string; url?: string; severity?: string }>
  fixAvailable?: boolean | { name: string; version: string; isSemVerMajor?: boolean }
}

function report(line = ''): void {
  // biome-ignore lint/suspicious/noConsole: this script's output is its product
  console.warn(line)
}

function runAudit(): Record<string, AuditVulnerability> {
  try {
    // npm audit exits non-zero when it finds anything, which is not an error here.
    const out = execFileSync('npm', ['audit', '--omit=dev', '--json'], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      shell: process.platform === 'win32',
    })
    return JSON.parse(out).vulnerabilities ?? {}
  } catch (error) {
    const stdout = (error as { stdout?: string }).stdout
    if (stdout) return JSON.parse(stdout).vulnerabilities ?? {}
    throw error
  }
}

function checkVulnerabilities(): number {
  const vulnerabilities = runAudit()
  const acknowledgedUrls = new Set(ACKNOWLEDGED.map((a) => a.url))

  const unreviewed: string[] = []
  let acknowledgedCount = 0

  for (const [name, detail] of Object.entries(vulnerabilities)) {
    if (!FAIL_AT.includes(detail.severity)) continue

    const urls = detail.via
      .filter((v): v is { url?: string } => typeof v === 'object')
      .map((v) => v.url)
      .filter((u): u is string => Boolean(u))

    // A package with no advisory of its own is vulnerable only through a
    // dependency; it is covered when that dependency's advisory is.
    if (urls.length === 0) {
      acknowledgedCount++
      continue
    }

    if (urls.every((url) => acknowledgedUrls.has(url))) {
      acknowledgedCount++
      continue
    }

    const titles = detail.via
      .filter((v): v is { title?: string; url?: string } => typeof v === 'object')
      .map((v) => `${v.title ?? 'unknown'} (${v.url ?? 'no url'})`)
    unreviewed.push(`  ${name} [${detail.severity}]\n      ${titles.join('\n      ')}`)
  }

  report(`Vulnerabilities (production tree, ${FAIL_AT.join('/')}):`)
  report(`  reviewed and accepted: ${acknowledgedCount}`)
  report(`  unreviewed: ${unreviewed.length}`)

  if (unreviewed.length > 0) {
    report()
    report('Unreviewed vulnerabilities:')
    for (const line of unreviewed) report(line)
    report()
    report('Fix them, or add the advisory URL to ACKNOWLEDGED in this script')
    report('with the reason it is acceptable.')
  }
  return unreviewed.length
}

/**
 * The Dockerfile reinstalls part of the runtime tree from the registry after
 * copying the standalone build, to work around Next.js tracing. Those pins are
 * a second, parallel declaration of what ships, and nothing keeps them honest.
 */
function checkRuntimePins(): number {
  const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'))
  const dockerfile = readFileSync(`${ROOT}/Dockerfile`, 'utf8')

  const problems: string[] = []
  let checked = 0

  for (const match of dockerfile.matchAll(/npm install ([^\n\\]*)/g)) {
    for (const spec of match[1].trim().split(/\s+/)) {
      const at = spec.lastIndexOf('@')
      if (at <= 0) continue
      const name = spec.slice(0, at)
      const version = spec.slice(at + 1)
      if (!/^\d+\.\d+\.\d+$/.test(version)) continue

      const declared = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]
      if (!declared) continue
      checked++

      if (!satisfiesCaret(version, declared)) {
        problems.push(
          `  ${name}: Dockerfile installs ${version}, package.json declares ${declared}`
        )
      }
    }
  }

  report()
  report(`Runtime pins in Dockerfile vs package.json: ${checked} checked`)
  if (problems.length > 0) {
    report()
    report('The image ships versions the project does not declare. CI installs')
    report('from the lockfile and never sees these, so what is tested is not')
    report('what runs:')
    report()
    for (const p of problems) report(p)
    report()
    report('Align the Dockerfile pins with package.json, or widen the declared')
    report('ranges deliberately.')
  }
  return problems.length
}

/** Minimal caret/tilde/exact check -- enough for pinned runtime specs. */
function satisfiesCaret(version: string, range: string): boolean {
  const v = version.split('.').map(Number)
  const cleaned = range.replace(/^[\^~>=\s]+/, '')
  const r = cleaned.split('.').map(Number)
  if (v.some(Number.isNaN) || r.some(Number.isNaN)) return true

  if (range.startsWith('^')) {
    if (v[0] !== r[0]) return false
    return v[1] > r[1] || (v[1] === r[1] && v[2] >= r[2])
  }
  if (range.startsWith('~')) {
    return v[0] === r[0] && v[1] === r[1] && v[2] >= r[2]
  }
  if (range.startsWith('>=')) {
    return v[0] > r[0] || (v[0] === r[0] && (v[1] > r[1] || (v[1] === r[1] && v[2] >= r[2])))
  }
  return version === cleaned
}

const failures = checkVulnerabilities() + checkRuntimePins()
report()
if (failures > 0) {
  report(`FAILED: ${failures} issue(s) need attention.`)
  process.exit(1)
}
report('Dependencies healthy.')
