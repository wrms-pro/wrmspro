/**
 * WRMS Pro — Final QA Route & Health Audit
 * Automated audit of Server Health, Public Routes, and Protected Route Redirects.
 */

interface HealthResponse {
  status?: string
  database?: string
  commit?: string
  version?: string
  [key: string]: unknown
}

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000'

async function checkHealth(): Promise<boolean> {
  console.log('\n[1/3] Auditing Server Health Endpoint (/api/health)...')
  try {
    const res = await fetch(`${BASE_URL}/api/health`)
    if (res.status !== 200) {
      console.error(`  FAIL: Health check returned status ${res.status}`)
      return false
    }
    const data = (await res.json()) as HealthResponse
    console.log(`  Response: ${JSON.stringify(data)}`)

    const statusOk = data.status === 'ok'
    const dbOk = data.database === 'ok'
    const commitValid = Boolean(data.commit && data.commit.length >= 6)

    if (!statusOk) console.error("  FAIL: Expected status === 'ok'")
    if (!dbOk) console.error("  FAIL: Expected database === 'ok'")
    if (!commitValid) console.error('  FAIL: Expected valid commit hash')

    if (statusOk && dbOk && commitValid) {
      console.log('  PASS: Health check verified (status: ok, database: ok, commit hash valid)')
      return true
    }
    return false
  } catch (err) {
    console.error('  FAIL: Error connecting to health endpoint:', err)
    return false
  }
}

async function checkPublicRoutes(): Promise<boolean> {
  console.log('\n[2/3] Auditing Public Routes...')
  const publicRoutes = [
    '/',
    '/pricing',
    '/use-cases',
    '/book/org-alpha',
    '/terms',
    '/privacy',
  ]

  let allPassed = true
  for (const route of publicRoutes) {
    try {
      const res = await fetch(`${BASE_URL}${route}`, {
        redirect: 'manual',
      })
      if (res.status === 200) {
        console.log(`  PASS: ${route} -> HTTP 200 OK`)
      } else {
        console.error(`  FAIL: ${route} -> Expected HTTP 200, got ${res.status}`)
        allPassed = false
      }
    } catch (err) {
      console.error(`  FAIL: ${route} -> Request failed:`, err)
      allPassed = false
    }
  }
  return allPassed
}

async function checkProtectedRoutes(): Promise<boolean> {
  console.log('\n[3/3] Auditing Protected Routes (Unauthenticated Gate)...')
  const protectedRoutes = [
    '/dashboard',
    '/work-orders',
    '/customers',
    '/vehicles',
    '/quotes',
    '/billing',
    '/settings',
  ]

  let allPassed = true
  for (const route of protectedRoutes) {
    try {
      const res = await fetch(`${BASE_URL}${route}`, {
        redirect: 'manual',
      })
      const isRedirect = res.status === 307 || res.status === 302 || res.status === 303
      const location = res.headers.get('location') || ''
      const redirectsToSignIn = location.includes('/auth/sign-in') || location.includes('/onboarding')

      if (isRedirect && redirectsToSignIn) {
        console.log(`  PASS: ${route} -> HTTP ${res.status} Redirect to ${location}`)
      } else {
        console.error(
          `  FAIL: ${route} -> Expected redirect to /auth/sign-in, got HTTP ${res.status} location: ${location}`
        )
        allPassed = false
      }
    } catch (err) {
      console.error(`  FAIL: ${route} -> Request failed:`, err)
      allPassed = false
    }
  }
  return allPassed
}

async function main() {
  console.log('====================================================')
  console.log('   WRMS PRO — FINAL QA FULL ROUTE & HEALTH AUDIT    ')
  console.log(`   Target: ${BASE_URL}                              `)
  console.log('====================================================')

  const healthOk = await checkHealth()
  const publicOk = await checkPublicRoutes()
  const protectedOk = await checkProtectedRoutes()

  console.log('\n----------------------------------------------------')
  console.log('AUDIT SUMMARY:')
  console.log(`  Server Health (/api/health): ${healthOk ? 'PASSED' : 'FAILED'}`)
  console.log(`  Public Routes (6/6):         ${publicOk ? 'PASSED' : 'FAILED'}`)
  console.log(`  Protected Routes (7/7):      ${protectedOk ? 'PASSED' : 'FAILED'}`)
  console.log('----------------------------------------------------')

  if (healthOk && publicOk && protectedOk) {
    console.log('SUCCESS: ALL ROUTE AND HEALTH CHECKS PASSED 100%!\n')
    process.exit(0)
  } else {
    console.error('FAILURE: One or more route/health checks failed.\n')
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('Fatal error during audit:', err)
  process.exit(1)
})
