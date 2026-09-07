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
import { codeMask, lineOf, sourceFiles, withTenantRanges } from './lib/tenant-blocks.ts'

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
  // The webhook worker's own entry point. It POSTs to whatever URL a workshop
  // configured, with a ten-second timeout, and both `sendTestWebhook` and
  // `retryWebhookDelivery` used to call it from inside their transaction —
  // invisible to this gate, because the list named `deliverWebhook` and the
  // function is called `deliverOnce`.
  { label: 'deliverOnce', pattern: /\bdeliverOnce\s*\(/g },
  { label: 'createCheckoutSession', pattern: /\bcreateCheckoutSession\s*\(/g },
  { label: 'processOneSchedule', pattern: /\bprocessOneSchedule\s*\(/g },
  { label: 'dispatchScheduledMessage', pattern: /\bdispatchScheduledMessage\s*\(/g },
]

interface Finding {
  file: string
  line: number
  text: string
  label: string
}

/**
 * Allowlist: file:line pairs where a network call inside withTenant is
 * intentional and reviewed. Add entries here rather than removing the check.
 */
const ALLOWLIST: string[] = []

const findings: Finding[] = []
let scanned = 0
let blocksSeen = 0

for (const file of sourceFiles(SRC, { readdirSync, statSync }, join)) {
  const src = readFileSync(file, 'utf8')
  if (!src.includes('withTenant')) continue
  scanned++

  const mask = codeMask(src)
  const ranges = withTenantRanges(src, mask, () => {
    console.error(`[network-in-tx] unbalanced withTenant( in ${relative(ROOT, file)}`)
  })
  blocksSeen += ranges.length
  if (ranges.length === 0) continue

  const lines = src.split('\n')

  for (const { label, pattern } of NETWORK_PATTERNS) {
    pattern.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = pattern.exec(src)) !== null) {
      const at = m.index
      if (!mask[at]) continue
      if (!ranges.some(([start, end]) => at > start && at < end)) continue
      const line = lineOf(src, at)
      if (lines[line - 1].includes('// network-in-tx: intentional')) continue
      findings.push({
        file: relative(ROOT, file),
        line,
        text: lines[line - 1].trim(),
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
