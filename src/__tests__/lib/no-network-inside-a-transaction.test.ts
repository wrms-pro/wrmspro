/**
 * A transaction must not be held open across a call to someone else's server.
 *
 * A transaction holds a Postgres connection, and whatever locks its writes have
 * taken, until it commits. Put an HTTP call inside one and the third party's
 * latency decides how long we hold ours. The pool is 10 per instance
 * (`src/lib/db.ts`), so a provider having a slow morning is an outage here,
 * with a symptom — "the app is hanging" — that points nowhere near WhatsApp.
 *
 * ## Why this needs a gate rather than care
 *
 * Converting an action to `withTenant` wraps the whole body, so anything the
 * action already did comes inside the transaction with it. Nothing about the
 * diff looks like "now sends email inside a transaction". Four actions crossed
 * this line in one afternoon and none of them looked wrong.
 *
 * Two of the four were worse than slow. Both the SMS and Telegram send actions
 * write a `queued` row *first*, deliberately, so a failed send still leaves a
 * trace — then mark it `failed` in the catch and rethrow. Inside one
 * transaction the rethrow rolls back the very row the catch just wrote, so the
 * one case the design exists for is the one case that leaves no record. The
 * portal's service-request action had a comment stating the invariant outright
 * — "the request is committed and the bell has already rung" — above code that,
 * after conversion, emailed the workshop before the commit.
 *
 * The shape that works is three phases: a transaction for the database work
 * that must be atomic, the network call outside it, then a second transaction
 * to record what happened. Each is short, and none waits on anyone else.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(process.cwd(), 'src')

function sources(dir: string, out: Array<{ rel: string; source: string }> = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      if (name !== '__tests__' && name !== 'node_modules') sources(full, out)
    } else if (name.endsWith('.ts') || name.endsWith('.tsx')) {
      out.push({
        rel: full
          .slice(ROOT.length + 1)
          .split(sep)
          .join('/'),
        source: readFileSync(full, 'utf8'),
      })
    }
  }
  return out
}

/** The body of each `withTenant(...)` call, by matching parens. */
function tenantBlocks(source: string): string[] {
  const blocks: string[] = []
  const start = /withTenant\s*\(/g
  let match: RegExpExecArray | null

  while ((match = start.exec(source)) !== null) {
    let depth = 0
    let index = match.index + match[0].length - 1
    for (; index < source.length; index++) {
      if (source[index] === '(') depth++
      else if (source[index] === ')') {
        depth--
        if (depth === 0) break
      }
    }
    if (depth === 0) blocks.push(source.slice(match.index, index + 1))
  }
  return blocks
}

/**
 * Calls that leave the process.
 *
 * `fetch` plus the named senders built on it. Named rather than inferred: a
 * helper is only on this list because it reaches a third party, and the point
 * is to be able to say which one when the gate fires.
 */
const LEAVES_THE_PROCESS =
  /\b(fetch|sendOrgWhatsapp|sendOrgSms|sendSms|sendOrgEmail|sendOrgMail|sendEmail|sendTelegramMessage|sendMail|sendServiceRequestAlert|deliverWebhook|deliverOnce|createCheckoutSession|processOneSchedule|dispatchScheduledMessage)\s*\(/g

/** Every name the list above bans, for the CI-parity check below. */
const BANNED_NAMES = LEAVES_THE_PROCESS.source
  .slice(LEAVES_THE_PROCESS.source.indexOf('(') + 1, LEAVES_THE_PROCESS.source.indexOf(')'))
  .split('|')

describe('transactions and the network', () => {
  const files = sources(ROOT)
  const blocks = files.flatMap(({ rel, source }) =>
    source.includes('withTenant') ? tenantBlocks(source).map((block) => ({ rel, block })) : []
  )

  it('found tenant blocks to check', () => {
    // Vacuity guard. If the parser stops finding blocks, every assertion below
    // passes against nothing at all.
    expect(blocks.length, 'no withTenant blocks parsed').toBeGreaterThan(50)
  })

  it('recognises a send when it sees one', () => {
    // The gate is a regex, so prove it matches the shape it exists for.
    const call = 'await sendOrgWhatsapp(organizationId, { to })'
    expect(new RegExp(LEAVES_THE_PROCESS.source).test(call)).toBe(true)
    expect(new RegExp(LEAVES_THE_PROCESS.source).test('await tx.customer.findFirst({})')).toBe(
      false
    )
  })

  it('bans nothing that CI would let through', () => {
    // There are two implementations of this rule: this test, and
    // `scripts/check-network-in-tx.ts`, which is the one CI runs. They had
    // drifted — the script did not know `sendOrgMail`, which is the name four
    // of these actually used, so four sends sat inside transactions with the
    // test suite green. This asserts the script is at least as strict as this
    // file, in the direction that matters: CI must not be the lenient one.
    const script = readFileSync(join(process.cwd(), 'scripts', 'check-network-in-tx.ts'), 'utf8')
    const patterns = [...script.matchAll(/pattern: \/(.+?)\/g[,\s]/g)].map(
      ([, body]) => new RegExp(body)
    )
    expect(patterns.length, 'no patterns parsed out of check-network-in-tx.ts').toBeGreaterThan(5)

    const unknownToCi = BANNED_NAMES.filter(
      (name) => !patterns.some((p) => p.test(`await ${name}(arg)`))
    )
    expect(unknownToCi, 'banned here but invisible to the CI gate').toEqual([])
  })

  it('never calls out to another service inside a transaction', () => {
    const offenders: string[] = []
    for (const { rel, block } of blocks) {
      for (const [, name] of block.matchAll(LEAVES_THE_PROCESS)) {
        offenders.push(`${rel} — ${name}()`)
      }
    }

    expect(
      [...new Set(offenders)],
      'These hold a Postgres connection open across a call to someone else’s\n' +
        'server. Split the action into three phases: a transaction for the work\n' +
        'that must be atomic, the call outside it, then a second transaction to\n' +
        'record the outcome. See smsActions.ts for the shape.\n\n' +
        [...new Set(offenders)].map((f) => `  - ${f}`).join('\n')
    ).toEqual([])
  })
})
