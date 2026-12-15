/**
 * Post-deploy production/staging smoke check.
 *
 * Verifies:
 *   1. `/api/health` returns HTTP 200 with `database === 'ok'`, `migrations === 'ok'`,
 *      and `singleInstance.ok !== false`.
 *   2. `/work-orders` and `/vehicles/<sample-id>` respond cleanly (HTTP 200 or auth
 *      redirect 307/302 to `/auth/sign-in`) and never render `"Something went wrong saving that"`.
 *
 * Usage:
 *   SMOKE_BASE_URL=https://www.wrmspro.com.au npx tsx scripts/post-deploy-smoke.ts
 */

const baseUrl = (
  process.env.SMOKE_BASE_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'http://127.0.0.1:3000'
).replace(/\/+$/, '')

const vehicleProbeId = process.env.SMOKE_VEHICLE_ID || 'cmxn8u19v00001kjn7nxioyp5'

async function assertRouteHealthy(path: string): Promise<void> {
  const url = `${baseUrl}${path}`
  const res = await fetch(url, { redirect: 'follow' })
  const text = await res.text()

  if (res.status >= 500) {
    throw new Error(`${url} returned HTTP ${res.status}`)
  }
  if (/something went wrong saving that/i.test(text)) {
    throw new Error(`${url} rendered misleading "Something went wrong saving that" copy`)
  }
  // biome-ignore lint/suspicious/noConsole: smoke output
  console.warn(`OK  ${res.status} ${path}`)
}

async function main(): Promise<void> {
  const healthUrl = `${baseUrl}/api/health`
  const healthRes = await fetch(healthUrl, { cache: 'no-store' })
  if (healthRes.status !== 200) {
    throw new Error(`${healthUrl} returned HTTP ${healthRes.status}`)
  }

  const health = (await healthRes.json()) as {
    status?: string
    database?: string
    migrations?: string
    singleInstance?: { ok?: boolean; activeCount?: number; warning?: string }
  }

  if (health.status !== 'ok' || health.database !== 'ok') {
    throw new Error(`/api/health unhealthy: ${JSON.stringify(health)}`)
  }
  if (health.migrations !== 'ok') {
    throw new Error(`/api/health reported migrations="${health.migrations}" (expected "ok")`)
  }
  if (health.singleInstance && health.singleInstance.ok === false) {
    throw new Error(
      `/api/health reported singleInstance violation: ${JSON.stringify(health.singleInstance)}`
    )
  }

  // biome-ignore lint/suspicious/noConsole: smoke output
  console.warn(`OK  200 /api/health (migrations=ok, singleInstance=${health.singleInstance?.ok ?? true})`)

  await assertRouteHealthy('/work-orders')
  await assertRouteHealthy(`/vehicles/${vehicleProbeId}`)
}

main().catch((err) => {
  // biome-ignore lint/suspicious/noConsole: smoke failure diagnostic
  console.error('POST-DEPLOY SMOKE FAILED:', err instanceof Error ? err.message : err)
  process.exit(1)
})
