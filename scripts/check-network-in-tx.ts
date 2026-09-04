/**
 * Network-in-transaction gate.
 *
 * A Postgres transaction must not be held open across a network call. Six of
 * these were found in this codebase and three of them destroyed the very row
 * they existed to write: the send failed, the throw unwound the transaction,
 * and the "message failed" record it had just written went with it.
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

/**
 * Calls that leave the process.
 *
 * This list is the union of what this gate and its sibling unit test —
 * `src/__tests__/lib/no-network-inside-a-transaction.test.ts` — each used to
 * ban separately. The two had drifted apart, so a call could be forbidden by
 * the test suite and invisible to CI, or the reverse. That test now asserts
 * every name it knows about appears here, and fails the moment they diverge
 * again.
 *
 * Named rather than inferred: a helper is on this list because it reaches a
 * third party, and the point is to be able to say which one when it fires.
 */
const NETWORK_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: 'fetch', pattern: /\bfetch\s*\(/g },
  { label: 'sendOrgSms / sendSms', pattern: /\bsendOrgSms\s*\(|\bsendSms\s*\(/g },
  { label: 'sendEmail / sendOrgEmail / sendMail', pattern: /\bsend(?:Org)?(?:Email|Mail)\s*\(/g },
  { label: 'telegram.sendMessage', pattern: /telegram\.sendMessage|\bsendTelegramMessage\s*\(/g },
  {
    label: 'sendWhatsApp / sendOrgWhatsapp',
    pattern: /\bsendWhatsApp\s*\(|\bsendOrgWhatsapp\s*\(|whatsapp\.send/g,
  },
  { label: 'sendServiceRequestAlert', pattern: /\bsendServiceRequestAlert\s*\(/g },
  { label: 'notify (bell+email)', pattern: /await\s+notify\s*\(/g },
  { label: 'deliverWebhook', pattern: /\bdeliverWebhook\s*\(/g },
  { label: 'createCheckoutSession', pattern: /\bcreateCheckoutSession\s*\(/g },
  { label: 'processOneSchedule', pattern: /\bprocessOneSchedule\s*\(/g },
  { label: 'dispatchScheduledMessage', pattern: /\bdispatchScheduledMessage\s*\(/g },
]

/**
 * Which characters are real code, as opposed to string, template or comment
 * content.
 *
 * The gate needs this to match brackets. The previous version counted braces
 * line by line from the line `withTenant` appeared on, which broke on
 *
 *     const { customer, message } = await withTenant(orgId, async (tx) => {
 *
 * — the destructuring pattern's braces opened and closed before the callback's
 * did, the counter concluded the block had ended, and the depth it carried
 * forward was permanently off by one. Every subsequent line in that file then
 * read as "inside a transaction", which is how this gate came to report a
 * confirmation message sent nine lines *after* its block closed.
 *
 * Template interpolations are treated as string content rather than code. A
 * `withTenant(` inside a `${}` would therefore be missed; a stray bracket
 * inside a template — which is the thing that actually occurs, and which once
 * cost this project a destroyed file — will not throw the count off.
 */
function codeMask(src: string): boolean[] {
  const mask = new Array<boolean>(src.length).fill(true)
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    const next = src[i + 1]

    if (ch === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') mask[i++] = false
      continue
    }
    if (ch === '/' && next === '*') {
      mask[i++] = false
      mask[i++] = false
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) mask[i++] = false
      mask[i++] = false
      mask[i++] = false
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch
      mask[i++] = false
      while (i < src.length) {
        if (src[i] === '\\') {
          mask[i++] = false
          mask[i++] = false
          continue
        }
        if (src[i] === quote) {
          mask[i++] = false
          break
        }
        mask[i++] = false
      }
      continue
    }
    i++
  }
  return mask
}

/** Character ranges spanned by each `withTenant(...)` call, as [start, end). */
function withTenantRanges(src: string, mask: boolean[]): [number, number][] {
  const ranges: [number, number][] = []
  const call = /\bwithTenant\s*\(/g
  let m: RegExpExecArray | null
  while ((m = call.exec(src)) !== null) {
    if (!mask[m.index]) continue
    let depth = 0
    let i = m.index + m[0].length - 1 // the opening paren
    for (; i < src.length; i++) {
      if (!mask[i]) continue
      if (src[i] === '(') depth++
      else if (src[i] === ')') {
        depth--
        if (depth === 0) break
      }
    }
    if (depth !== 0) {
      // Unbalanced: report the file rather than guessing at a range.
      console.error('[network-in-tx] unbalanced withTenant( — cannot analyse this file')
      return ranges
    }
    ranges.push([m.index, i])
  }
  return ranges
}

interface Finding {
  file: string
  line: number
  text: string
  label: string
}

function walk(dir: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      // __tests__ is excluded: a test may construct exactly the shape this
      // gate bans in order to prove the gate sees it.
      if (entry === 'node_modules' || entry === '.next' || entry === '__tests__') continue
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
let scanned = 0
let blocksSeen = 0

for (const file of walk(SRC)) {
  const src = readFileSync(file, 'utf8')
  if (!src.includes('withTenant')) continue
  scanned++

  const mask = codeMask(src)
  const ranges = withTenantRanges(src, mask)
  blocksSeen += ranges.length
  if (ranges.length === 0) continue

  const lineStarts = [0]
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') lineStarts.push(i + 1)
  const lineOf = (offset: number) => {
    let lo = 0
    let hi = lineStarts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (lineStarts[mid] <= offset) lo = mid
      else hi = mid - 1
    }
    return lo
  }
  const lines = src.split('\n')

  for (const { label, pattern } of NETWORK_PATTERNS) {
    pattern.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = pattern.exec(src)) !== null) {
      if (!mask[m.index]) continue
      if (!ranges.some(([start, end]) => m!.index > start && m!.index < end)) continue
      const line = lineOf(m.index)
      if (lines[line].includes('// network-in-tx: intentional')) continue
      findings.push({
        file: relative(ROOT, file),
        line: line + 1,
        text: lines[line].trim(),
        label,
      })
    }
  }
}

const violations = findings.filter((f) => !ALLOWLIST.includes(`${f.file}:${f.line}`))

for (const v of violations) {
  console.error(`[network-in-tx] ${v.file}:${v.line} — ${v.label}`)
  console.error(`  > ${v.text}`)
}

// A gate that finds nothing because it looked at nothing reads exactly like a
// gate that passed. Say what was examined.
console.log(`check:network-in-tx: ${blocksSeen} withTenant block(s) in ${scanned} file(s)`)
if (blocksSeen === 0) {
  console.error('No withTenant blocks found at all — this check is not looking at anything.')
  process.exit(1)
}

if (violations.length > 0 && !LIST_MODE) {
  console.error(`\n${violations.length} network call(s) found inside withTenant blocks.`)
  console.error('Fix: move the send AFTER withTenant closes, capturing IDs as return values.')
  process.exit(1)
} else {
  console.log(
    violations.length === 0
      ? '  no violations found.'
      : `  ${violations.length} finding(s) (list mode only).`
  )
}
