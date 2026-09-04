/**
 * Network-in-transaction gate.
 *
 * A Postgres transaction must not be held open across a network call.
 * This check detects calls to messaging/email functions appearing inside
 * a withTenant block in source files.
 *
 * Run:  npm run check:network-in-tx
 *       npm run check:network-in-tx -- --list   (print without failing)
 *
 * The canonical fix is always the same: move the network call AFTER the
 * withTenant block closes, capturing any IDs you need as return values.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = process.cwd()
const SRC = join(ROOT, 'src')
const LIST_MODE = process.argv.includes('--list')

/** Patterns that constitute a "network call" — things that reach outside the DB. */
const NETWORK_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: 'sendOrgSms / sendSms',    pattern: /sendOrgSms|sendSms\s*\(/ },
  { label: 'sendEmail',               pattern: /sendEmail\s*\(/ },
  { label: 'telegram.sendMessage',    pattern: /telegram\.sendMessage|sendTelegramMessage/ },
  { label: 'sendWhatsApp / whatsapp', pattern: /sendWhatsApp|whatsapp\.send/ },
  { label: 'sendServiceRequestAlert', pattern: /sendServiceRequestAlert\s*\(/ },
  { label: 'notify (bell+email)',     pattern: /await\s+notify\s*\(/ },
]

/**
 * Very simple bracket-depth heuristic: does the call at `callLineIdx`
 * appear to be textually inside a `withTenant(` block?
 *
 * Limitations: does not parse strings or comments. Good enough for CI — any
 * false positive has a comment // network-in-tx: intentional as the fix.
 */
function isInsideWithTenant(lines: string[], callLineIdx: number): boolean {
  let depth = 0
  let inWithTenant = false
  for (let i = 0; i <= callLineIdx; i++) {
    const line = lines[i]
    if (/withTenant\s*\(/.test(line)) inWithTenant = true
    if (inWithTenant) {
      for (const ch of line) {
        if (ch === '{') depth++
        else if (ch === '}') {
          depth--
          if (depth <= 0) { inWithTenant = false; depth = 0 }
        }
      }
    }
  }
  return inWithTenant && depth > 0
}

interface Finding { file: string; line: number; text: string; label: string }

function walk(dir: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === '.next') continue
      results.push(...walk(full))
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      results.push(full)
    }
  }
  return results
}

/**
 * Allowlist: file:line pairs where a network call inside withTenant is
 * intentional and reviewed. Add entries here rather than removing the check.
 */
const ALLOWLIST: string[] = []

const findings: Finding[] = []

for (const file of walk(SRC)) {
  const src = readFileSync(file, 'utf8')
  const lines = src.split('\n')
  for (let i = 0; i < lines.length; i++) {
    // Skip lines with the explicit opt-out comment
    if (lines[i].includes('// network-in-tx: intentional')) continue
    for (const { label, pattern } of NETWORK_PATTERNS) {
      if (pattern.test(lines[i]) && isInsideWithTenant(lines, i)) {
        findings.push({ file: relative(ROOT, file), line: i + 1, text: lines[i].trim(), label })
      }
    }
  }
}

const violations = findings.filter((f) => !ALLOWLIST.includes(f.file + ':' + f.line))

for (const v of violations) {
  console.error('[network-in-tx] ' + v.file + ':' + v.line + ' — ' + v.label)
  console.error('  > ' + v.text)
}

if (violations.length > 0 && !LIST_MODE) {
  console.error('\n' + violations.length + ' network call(s) found inside withTenant blocks.')
  console.error('Fix: move the send AFTER withTenant closes, capturing IDs as return values.')
  process.exit(1)
} else {
  const msg = violations.length === 0 ? 'no violations found.' : violations.length + ' finding(s) (list mode only).'
  console.log('check:network-in-tx: ' + msg)
}
