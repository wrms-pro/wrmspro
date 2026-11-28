import fs from 'node:fs'
import path from 'node:path'

interface ActionAudit {
  file: string
  name: string
  type: 'Server Action' | 'API Route' | 'Cron' | 'Webhook'
  isMutation: boolean
  hasWithAuth: boolean
  hasRequireSubscription: boolean
  hasSkipSubscriptionCheck: boolean
  hasRequireActiveSubscription: boolean
  isSubscriptionRequired: boolean
  tenantAuthRequired: boolean
  exemptionReason?: string
}

function scanFiles(dir: string, filter: (f: string) => boolean): string[] {
  const results: string[] = []
  function walk(current: string) {
    if (!fs.existsSync(current)) return
    const entries = fs.readdirSync(current, { withFileTypes: true })
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (filter(full)) {
        results.push(full)
      }
    }
  }
  walk(dir)
  return results
}

const rootDir = process.cwd()

// 1. Scan Server Actions
const actionFiles = scanFiles(
  path.join(rootDir, 'src/features'),
  (f) => f.replace(/\\/g, '/').includes('/Actions/') && f.endsWith('.ts')
)

// 2. Scan API Routes
const apiFiles = scanFiles(
  path.join(rootDir, 'src/app/api'),
  (f) => f.endsWith('route.ts')
)

// 3. Scan Cron handlers
const cronFiles = scanFiles(
  path.join(rootDir, 'src/lib/cron'),
  (f) => f.endsWith('.ts')
)

const audits: ActionAudit[] = []

for (const file of actionFiles) {
  const relPath = path.relative(rootDir, file).replace(/\\/g, '/')
  const content = fs.readFileSync(file, 'utf8')

  // Find all exported async functions
  const fnMatches = content.matchAll(/export\s+async\s+function\s+([A-Za-z0-9_]+)/g)
  for (const m of fnMatches) {
    const fnName = m[1]
    const fnBodyStart = content.indexOf(m[0])
    const fnChunk = content.slice(fnBodyStart, fnBodyStart + 2500)

    const hasWithAuth = fnChunk.includes('withAuth(')
    const hasSkip = fnChunk.includes('skipSubscriptionCheck: true')
    const hasReqSub = fnChunk.includes('requireSubscription: true')
    const hasDirectGuard = fnChunk.includes('requireActiveSubscription(')

    const isMutation = /create|update|delete|insert|upsert|save|remove|store|send|advance|void|adjust|convert|record|sync|archive|restore|reset|import|export|upload|cleanup/i.test(fnName)

    let exemptionReason: string | undefined
    if (hasSkip) {
      if (relPath.includes('billing') || relPath.includes('subscription')) {
        exemptionReason = 'Billing management & plan selection / checkout'
      } else if (relPath.includes('settings/Actions/accountActions') || relPath.includes('deleteAccount') || relPath.includes('adoptBrowserTimezone')) {
        exemptionReason = 'User account profile & privacy rights'
      } else if (relPath.includes('search')) {
        exemptionReason = 'Historical record search'
      } else if (relPath.includes('notifications') || relPath.includes('featureHint') || relPath.includes('checklist')) {
        exemptionReason = 'User notification dismiss & UX guidance'
      } else if (relPath.includes('settings')) {
        exemptionReason = 'Read-only settings configuration'
      } else {
        exemptionReason = 'Non-operational utility action'
      }
    }

    const isSubRequired = (hasWithAuth && !hasSkip) || hasReqSub || hasDirectGuard

    audits.push({
      file: relPath,
      name: fnName,
      type: 'Server Action',
      isMutation,
      hasWithAuth,
      hasRequireSubscription: hasReqSub,
      hasSkipSubscriptionCheck: hasSkip,
      hasRequireActiveSubscription: hasDirectGuard,
      isSubscriptionRequired: isSubRequired,
      tenantAuthRequired: hasWithAuth,
      exemptionReason,
    })
  }
}

for (const file of apiFiles) {
  const relPath = path.relative(rootDir, file).replace(/\\/g, '/')
  const content = fs.readFileSync(file, 'utf8')

  const isProtected = relPath.startsWith('src/app/api/protected/')
  const isCron = relPath.startsWith('src/app/api/cron/')
  const isWebhook = relPath.startsWith('src/app/api/webhooks/')
  const isPublic = relPath.startsWith('src/app/api/public/')

  const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
  for (const method of methods) {
    if (content.includes(`export async function ${method}`)) {
      const isMutation = method !== 'GET'
      const hasDirectGuard = content.includes('requireActiveSubscription(')
      const hasGetAuth = content.includes('getAuthContext()') || content.includes('auth.api.getSession')

      let exemptionReason: string | undefined
      if (isProtected && !hasDirectGuard) {
        if (!isMutation) {
          exemptionReason = 'Read-only PDF / media / diagnostic export'
        } else if (relPath.includes('/subscription/')) {
          exemptionReason = 'Billing checkout / portal / upgrade'
        } else if (relPath.includes('/support')) {
          exemptionReason = 'Customer support request submission'
        } else if (relPath.includes('/upload/logo') || relPath.includes('/upload/portal-background')) {
          exemptionReason = 'Settings visual assets upload'
        } else {
          exemptionReason = 'Protected endpoint'
        }
      } else if (isPublic) {
        exemptionReason = 'Public unauthenticated route'
      } else if (isWebhook) {
        exemptionReason = 'External provider webhook'
      } else if (isCron) {
        exemptionReason = 'Scheduled background cron task'
      }

      audits.push({
        file: relPath,
        name: `${method} ${relPath}`,
        type: isCron ? 'Cron' : isWebhook ? 'Webhook' : 'API Route',
        isMutation,
        hasWithAuth: false,
        hasRequireSubscription: false,
        hasSkipSubscriptionCheck: false,
        hasRequireActiveSubscription: hasDirectGuard,
        isSubscriptionRequired: hasDirectGuard,
        tenantAuthRequired: isProtected,
        exemptionReason,
      })
    }
  }
}

console.log(`Audited ${audits.length} actions and routes across codebase.`)

const serverActions = audits.filter((a) => a.type === 'Server Action')
const apiRoutes = audits.filter((a) => a.type === 'API Route')
const cronRoutes = audits.filter((a) => a.type === 'Cron')
const webhookRoutes = audits.filter((a) => a.type === 'Webhook')

console.log(`Server Actions: ${serverActions.length}`)
console.log(`  Protected by Subscription: ${serverActions.filter((a) => a.isSubscriptionRequired).length}`)
console.log(`  Exempted (skipSubscriptionCheck): ${serverActions.filter((a) => a.hasSkipSubscriptionCheck).length}`)
console.log(`  Operational Mutations without Subscription Guard: ${serverActions.filter((a) => a.isMutation && !a.isSubscriptionRequired).length}`)

console.log(`Protected API Routes: ${apiRoutes.filter((a) => a.tenantAuthRequired).length}`)
console.log(`  API Routes with direct Subscription Guard: ${apiRoutes.filter((a) => a.hasRequireActiveSubscription).length}`)

// Write JSON artifact for detailed reporting
fs.writeFileSync(
  path.join(rootDir, 'subscription-audit-inventory.json'),
  JSON.stringify(audits, null, 2)
)
console.log('Saved subscription-audit-inventory.json')
