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
  {
    url: 'https://github.com/advisories/GHSA-3f6p-5ww8-9rcr',
    reviewed: '2026-09-03',
    reason: MYSQL2_NOTE('an auth-plugin downgrade that leaks the password in plaintext'),
  },
  {
    url: 'https://github.com/advisories/GHSA-rgwj-5xj2-c3m3',
    reviewed: '2026-09-03',
    reason: MYSQL2_NOTE('a decompression bomb in the compressed-protocol handler'),
  },
  {
    url: 'https://github.com/advisories/GHSA-c83g-rgw3-j3cx',
    reviewed: '2026-09-03',
    reason: BROWSERSLIST_NOTE('unbounded cache growth across distinct queries'),
  },
  {
    url: 'https://github.com/advisories/GHSA-73wf-gq98-2v4g',
    reviewed: '2026-09-03',
    reason: BROWSERSLIST_NOTE('a crash or prototype write from a hostile browserslist-stats.json'),
  },
  {
    url: 'https://github.com/advisories/GHSA-5jgf-p345-68v8',
    reviewed: '2026-09-03',
    reason: FAST_URI_NOTE('host confusion via skipped IDN canonicalisation'),
  },
  {
    url: 'https://github.com/advisories/GHSA-f65p-4m7j-42xc',
    reviewed: '2026-09-03',
    reason: FAST_URI_NOTE('SSRF via malformed IPv6 normalisation'),
  },
  {
    url: 'https://github.com/advisories/GHSA-fph4-wmhf-6fwf',
    reviewed: '2026-09-03',
    reason: FAST_URI_NOTE('SSRF via repeated hostname percent-decoding'),
  },
  {
    url: 'https://github.com/advisories/GHSA-jqff-g426-hqxp',
    reviewed: '2026-09-03',
    reason: FAST_URI_NOTE('host confusion via percent-encoded scheme normalisation'),
  },
]

/**
 * browserslist is reached only by tooling, never by a request.
 *
 * The path is next-ws -> jscodeshift -> @babel/core ->
 * @babel/helper-compilation-targets -> browserslist. jscodeshift is the codemod
 * runner next-ws ships for `next-ws patch`, run by a developer against this
 * repository. Both advisories need attacker-influenced input -- a stream of
 * distinct queries, or a hostile browserslist-stats.json in the project -- and
 * neither is something an HTTP request can supply.
 *
 * Anyone who can put a browserslist-stats.json in the repo or choose the
 * queries already has code execution here, which is the same argument the
 * deepmerge-ts entry above rests on.
 */
function BROWSERSLIST_NOTE(what: string): string {
  return (
    `browserslist ${what}, reached via next-ws -> jscodeshift -> @babel/core. ` +
    'That is a codemod path a developer runs against this repository, not code ' +
    'the server executes, and both advisories require input an HTTP request ' +
    'cannot reach. Revisit if browserslist ever ends up on a request path.'
  )
}

/**
 * fast-uri is inside Prisma's dev server, which production never loads.
 *
 * The path is prisma -> @prisma/dev -> @prisma/streams-local -> ajv ->
 * fast-uri. `@prisma/dev` backs `prisma dev`, the local database server added
 * in Prisma 7. This deployment connects to a real Postgres through
 * `@prisma/adapter-pg`; the runtime client is `@prisma/client`, and nothing
 * imports `@prisma/dev`.
 *
 * The four advisories are all URI-parsing confusions that matter when a
 * parsed URI decides where a request goes. Nothing on this path parses a
 * user-supplied URI.
 *
 * The `prisma` CLI itself stays in dependencies deliberately: the deploy runs
 * `migrate deploy`. npm offers one remediation, prisma@6.19.3 -- a major
 * downgrade off the 7.x line this schema requires, the same wall the
 * deepmerge-ts entry hit.
 */
function FAST_URI_NOTE(what: string): string {
  return (
    `fast-uri ${what}, reached via prisma -> @prisma/dev -> ajv. @prisma/dev is ` +
    'the local dev-server tooling behind `prisma dev`; production talks to a ' +
    'real Postgres through @prisma/adapter-pg and never loads it. No ' +
    'user-supplied URI reaches this parser. The only npm remediation is ' +
    'prisma@6, a major downgrade the schema cannot take.'
  )
}

/**
 * Both mysql2 advisories are in code this deployment cannot execute.
 *
 * mysql2 arrives transitively, from better-auth and prisma, because each
 * bundles a driver for every database it can talk to. This application talks to
 * one: `schema.prisma` declares `provider = "postgresql"` and `lib/db.ts`
 * constructs a `PrismaPg` adapter over a `pg` pool. Nothing in `src/` mentions
 * MySQL.
 *
 * Both vulnerabilities live in the MySQL wire protocol -- reachable only by a
 * client that has opened a MySQL connection. Removing the package is not
 * available: it is a dependency of two packages this project requires, and npm
 * offers no remediation that keeps them.
 *
 * This acknowledgement rests on the provider staying postgresql. A move to
 * MySQL makes both advisories live, and this entry wrong.
 */
function MYSQL2_NOTE(what: string): string {
  return (
    `mysql2 ${what}, reached via better-auth and prisma, both of which bundle ` +
    'drivers for databases they support. This deployment is postgresql only -- ' +
    'schema.prisma declares the provider, lib/db.ts builds a PrismaPg adapter ' +
    'over a pg pool, and no source file references MySQL -- so the vulnerable ' +
    'protocol code is never executed. Revisit if the provider ever changes.'
  )
}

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
 * Packages the Dockerfile installs without a version, and why that is tolerated.
 *
 * Each is a real gap: the image ships whatever the registry resolves on build
 * day, so two builds of the same commit can differ. They are listed rather than
 * pinned because the `npm install` they sit in exists to work around Next.js
 * standalone tracing, and pinning them blind risks breaking that workaround
 * without a way to test it here.
 *
 * Listing them is the point. Before this, the gate skipped them in silence and
 * reported "3 checked" while four specs went unexamined -- a gate that says
 * nothing about what it could not check reads as a gate that found nothing.
 */
const UNPINNED_ACCEPTED: Record<string, string> = {
  pg: 'Postgres driver. Also NOT declared in package.json -- it reaches the ' +
    'build tree only via @prisma/adapter-pg, so an adapter release that ' +
    'dropped or moved it would break the image and nothing here would say so.',
  dotenv: 'Loads .env for the migration and seed scripts at container start.',
  tsx: 'Runs the TypeScript seed and migration scripts in the image.',
  sharp: 'Image resizing. Ships platform-specific binaries, which is part of ' +
    'why it is reinstalled in the image rather than copied from the build.',
}

/**
 * The Dockerfile reinstalls part of the runtime tree from the registry after
 * copying the standalone build, to work around Next.js tracing. Those pins are
 * a second, parallel declaration of what ships, and nothing keeps them honest.
 */
function checkRuntimePins(): number {
  const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'))
  // Read line by line. The prose above the install line contains the words
  // "npm install", so matching the whole file treated "the", "and" and
  // "replaces" as package names -- invisible while unpinned specs were
  // silently skipped, and obvious the moment they were not.
  // Comments dropped first, then shell line-continuations joined, so a
  // multi-line `npm install foo \` + `bar` is one string to match against.
  // Without the join the regex saw only the first physical line, and an
  // install whose first line is all flags left this checking *nothing* while
  // still reporting "healthy" -- see the vacuity guard at the end.
  const dockerLines = readFileSync(`${ROOT}/Dockerfile`, 'utf8')
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n')
    .replace(/\\\n\s*/g, ' ')
    .split('\n')

  const problems: string[] = []
  let checked = 0

  const unpinned: string[] = []
  const undeclared: string[] = []

  for (const line of dockerLines) {
    const install = line.match(/npm install (.*)$/)
    if (!install) continue
    for (const spec of install[1].trim().split(/\s+/)) {
      // Not everything on an install line is a package. Flags (`--omit=dev`,
      // `--no-audit`) and the shell's line-continuation backslash were being
      // reported as unpinned dependencies the moment the install grew past one
      // line -- the same class of mis-parse as the "npm install" in the prose
      // above, which is why that filter exists too.
      if (!spec || spec === '\\' || spec.startsWith('-')) continue
      const at = spec.lastIndexOf('@')
      const name = at > 0 ? spec.slice(0, at) : spec
      const version = at > 0 ? spec.slice(at + 1) : null

      if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
        // Skipped silently until now, which meant the summary said "3 checked"
        // while four specs went unexamined. An unpinned install ships whatever
        // the registry resolves on the day the image is built.
        unpinned.push(name)
        continue
      }

      const declared = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]
      if (!declared) {
        // The image installs something the project does not declare. Nothing
        // pins it, nothing audits it, and it is invisible to every tool that
        // reads package.json.
        undeclared.push(`${name}@${version}`)
        continue
      }
      checked++

      if (!satisfiesCaret(version, declared)) {
        problems.push(
          `  ${name}: Dockerfile installs ${version}, package.json declares ${declared}`
        )
      }
    }
  }

  for (const name of unpinned) {
    const reason = UNPINNED_ACCEPTED[name]
    if (reason) continue
    problems.push(
      `  ${name}: installed by the Dockerfile with no version. The image ships ` +
        'whatever the registry resolves that day. Pin it, or add it to ' +
        'UNPINNED_ACCEPTED with the reason.'
    )
  }

  for (const spec of undeclared) {
    problems.push(
      `  ${spec}: installed into the image but not declared in package.json, ` +
        'so nothing else can see or audit it.'
    )
  }

  report()
  report(`Runtime pins in Dockerfile vs package.json: ${checked} checked`)

  // Vacuity guard. This check has been defeated twice by its own parser -- once
  // reading prose as package names, once seeing only the first line of a
  // continued install and so examining nothing at all. Both times it reported
  // success. The Dockerfile does install runtime packages, so zero is not a
  // number this can legitimately produce, and saying "healthy" after checking
  // nothing is worse than failing.
  if (checked === 0) {
    problems.push(
      'No runtime pins were found in the Dockerfile. Either the install line moved ' +
        'and this parser no longer sees it, or the packages stopped being pinned. ' +
        'Both mean this check is now reporting on nothing.'
    )
  }
  if (unpinned.length > 0) {
    report(`  unpinned, accepted: ${unpinned.filter((n) => UNPINNED_ACCEPTED[n]).join(', ') || 'none'}`)
  }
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
