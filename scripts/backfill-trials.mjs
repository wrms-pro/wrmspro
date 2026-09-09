#!/usr/bin/env node
/**
 * Give a trial to every organisation that has no subscription row.
 *
 *   node scripts/backfill-trials.mjs                 # dry run, prints what it would do
 *   node scripts/backfill-trials.mjs --apply         # writes
 *   node scripts/backfill-trials.mjs --apply --days 30
 *
 * Why this exists: organisations created before trials were provisioned have
 * no subscription row at all. That was harmless while WRMS_MODE was unset,
 * because self-hosted mode unlocks everything regardless. The moment cloud
 * mode is switched on, `planForSubscription(null)` reads those organisations
 * as the locked plan and every one of them is shut out -- including whoever
 * is about to switch it on.
 *
 * So this runs first, cloud mode second.
 *
 * Idempotent: an organisation that already has a subscription is skipped, so
 * running it twice cannot extend anyone's trial or overwrite a paid plan.
 */

import pg from 'pg'

const APPLY = process.argv.includes('--apply')
const daysArg = process.argv.indexOf('--days')
const DAYS = daysArg !== -1 ? parseInt(process.argv[daysArg + 1], 10) : 7

if (!Number.isFinite(DAYS) || DAYS < 1) {
  console.error('--days must be a positive integer')
  process.exit(1)
}

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}

const pool = new pg.Pool({
  connectionString: url.replace(/([&?])sslmode=[^&]*/g, ''),
  ssl: url.includes('localhost') ? false : { rejectUnauthorized: false },
  connectionTimeoutMillis: 20000,
})

const cuid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12)

async function main() {
  const { rows: orgs } = await pool.query(`
    select o.id, o.name
    from organizations o
    where not exists (select 1 from subscriptions s where s."organizationId" = o.id)
    order by o."createdAt"
  `)

  console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} - trial of ${DAYS} day(s)`)
  console.log(`${orgs.length} organisation(s) without a subscription\n`)

  if (orgs.length === 0) {
    await pool.end()
    return
  }

  for (const o of orgs) console.log(`  ${o.id}  ${o.name}`)

  if (!APPLY) {
    console.log('\nNothing written. Re-run with --apply to create these trials.')
    await pool.end()
    return
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // One Starter plan, shared with the row the Stripe webhook upserts.
    let { rows: plans } = await client.query(
      `select id from subscription_plans where name = 'Starter' limit 1`
    )
    let planId = plans[0]?.id
    if (!planId) {
      planId = cuid()
      await client.query(
        `insert into subscription_plans (id, name, price, interval, "maxMembers", "isActive", "createdAt", "updatedAt")
         values ($1, 'Starter', 85, 'month', 1, true, now(), now())`,
        [planId]
      )
      console.log(`\ncreated Starter plan ${planId}`)
    }

    for (const o of orgs) {
      await client.query(
        `insert into subscriptions
           (id, status, "currentPeriodStart", "currentPeriodEnd", "cancelAtPeriodEnd",
            "extraUsers", "organizationId", "planId", "createdAt", "updatedAt")
         values ($1, 'trialing', now(), now() + ($2 || ' days')::interval, false, 0, $3, $4, now(), now())
         on conflict ("organizationId") do nothing`,
        [cuid(), String(DAYS), o.id, planId]
      )
      console.log(`  trial created for ${o.name}`)
    }

    await client.query('COMMIT')
    console.log('\nCommitted.')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  const { rows } = await pool.query(`
    select s.status, s."currentPeriodEnd", o.name
    from subscriptions s join organizations o on o.id = s."organizationId"
    order by o."createdAt"
  `)
  console.log('\nsubscriptions now:')
  for (const r of rows) console.log(`  ${r.name}: ${r.status}, ends ${r.currentPeriodEnd.toISOString()}`)

  await pool.end()
}

main().catch(async (err) => {
  console.error(err)
  await pool.end().catch(() => {})
  process.exit(1)
})
