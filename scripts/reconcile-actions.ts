import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

interface ActionDetail {
  file: string
  name: string
  hasWithAuth: boolean
  skipSubscriptionCheck: boolean
  requireSubscription: boolean
  hasRequireActiveSub: boolean
  classification:
    | 'Guarded Operational Mutation'
    | 'Guarded Operational Read'
    | 'Exempt Non-Operational Action'
    | 'Public / Pre-Auth Action'
    | 'Platform Admin Action'
    | 'Internal Utility / Helper'
  isMutation: boolean
  mutatesWhat: string // 'database' | 'storage' | 'billing' | 'customer' | 'none'
  tenantAuthApplies: boolean
  rlsApplies: boolean
  exemptionReason: string
}

function scanFiles(dir: string): string[] {
  const results: string[] = []
  function walk(current: string) {
    if (!fs.existsSync(current)) return
    const entries = fs.readdirSync(current, { withFileTypes: true })
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (full.replace(/\\/g, '/').includes('/Actions/') && full.endsWith('.ts')) {
        results.push(full)
      }
    }
  }
  walk(dir)
  return results
}

const rootDir = process.cwd()
const files = scanFiles(path.join(rootDir, 'src/features'))

const actions: ActionDetail[] = []

for (const filePath of files) {
  const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/')
  const content = fs.readFileSync(filePath, 'utf8')
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true
  )

  ts.forEachChild(sourceFile, (node) => {
    if (ts.isFunctionDeclaration(node) && node.name) {
      const isExported = node.modifiers?.some(
        (m) => m.kind === ts.SyntaxKind.ExportKeyword
      )
      const isAsync = node.modifiers?.some(
        (m) => m.kind === ts.SyntaxKind.AsyncKeyword
      )

      if (isExported && isAsync) {
        const fnName = node.name.text
        const fnText = node.getText(sourceFile)

        const hasWithAuth = fnText.includes('withAuth(')
        const skipSubscriptionCheck = fnText.includes('skipSubscriptionCheck: true')
        const requireSubscription = fnText.includes('requireSubscription: true')
        const hasRequireActiveSub = fnText.includes('requireActiveSubscription(')

        const isMutation =
          /create|update|delete|insert|upsert|save|remove|store|send|advance|void|adjust|convert|record|sync|archive|restore|reset|import|export|upload|cleanup|toggle|reorder|assign|unassign|add|mark/i.test(
            fnName
          )

        let mutatesWhat = 'none'
        if (isMutation) {
          if (fnText.includes('tx.') || fnText.includes('db.') || fnText.includes('prisma.')) {
            if (relPath.includes('billing') || relPath.includes('subscription')) {
              mutatesWhat = 'billing & database'
            } else if (relPath.includes('customer') || fnText.includes('customer')) {
              mutatesWhat = 'customer data & database'
            } else {
              mutatesWhat = 'database'
            }
          }
          if (fnText.includes('getStorage()') || fnText.includes('storage.')) {
            mutatesWhat += ' & storage'
          }
        }

        let tenantAuthApplies = hasWithAuth || fnText.includes('withTenant(') || fnText.includes('organizationId')
        let rlsApplies = tenantAuthApplies

        let classification: ActionDetail['classification']
        let exemptionReason = 'N/A (Guarded by withAuth fail-closed subscription check)'

        if (relPath.startsWith('src/features/admin/')) {
          classification = 'Platform Admin Action'
          tenantAuthApplies = false // Super admin operates across or outside tenant context
          rlsApplies = false
          exemptionReason = 'Platform administrative oversight by super_admin (exempt from tenant subscriptions)'
        } else if (relPath.startsWith('src/features/portal/')) {
          if (!hasWithAuth) {
            classification = 'Public / Pre-Auth Action'
            tenantAuthApplies = false
            rlsApplies = false // Handled via token/turnstile
            exemptionReason = 'Public customer portal action (authenticated via token or Turnstile CAPTCHA)'
          } else if (skipSubscriptionCheck) {
            classification = 'Exempt Non-Operational Action'
            exemptionReason = 'Customer portal interaction'
          } else {
            classification = isMutation ? 'Guarded Operational Mutation' : 'Guarded Operational Read'
          }
        } else if (skipSubscriptionCheck) {
          classification = 'Exempt Non-Operational Action'
          if (relPath.includes('billing') || relPath.includes('subscription')) {
            exemptionReason = 'SaaS subscription management, checkout session creation, and invoice history'
          } else if (relPath.includes('accountActions') || relPath.includes('deleteAccount') || relPath.includes('adoptBrowserTimezone')) {
            exemptionReason = 'User profile management, personal timezone sync, and GDPR account deletion'
          } else if (relPath.includes('search')) {
            exemptionReason = 'Read-only search across historical records'
          } else if (relPath.includes('notifications') || relPath.includes('featureHint') || relPath.includes('checklist')) {
            exemptionReason = 'Personal user alerts, onboarding hints, and tutorial progress'
          } else if (relPath.includes('settings')) {
            exemptionReason = 'Read-only workshop configuration inspection'
          } else {
            exemptionReason = 'Explicit non-operational exemption'
          }
        } else if (hasWithAuth) {
          if (isMutation) {
            classification = 'Guarded Operational Mutation'
            exemptionReason = 'None: Fully guarded by withAuth fail-closed check (fails closed with AUTHORIZATION_ERROR on trial expiry)'
          } else {
            classification = 'Guarded Operational Read'
            exemptionReason = 'None: Fully guarded by withAuth fail-closed check'
          }
        } else {
          // No withAuth
          if (fnText.includes('withTenant(')) {
            classification = 'Internal Utility / Helper'
            exemptionReason = 'Tenant utility helper called within an enclosing authenticated context'
          } else if (relPath.includes('public') || fnText.includes('public') || fnName.startsWith('public') || fnName.includes('Public')) {
            classification = 'Public / Pre-Auth Action'
            exemptionReason = 'Public unauthenticated endpoint / form submission'
          } else {
            classification = 'Internal Utility / Helper'
            exemptionReason = 'Internal helper function exported for server component consumption'
          }
        }

        actions.push({
          file: relPath,
          name: fnName,
          hasWithAuth,
          skipSubscriptionCheck,
          requireSubscription,
          hasRequireActiveSub,
          classification,
          isMutation,
          mutatesWhat,
          tenantAuthApplies,
          rlsApplies,
          exemptionReason,
        })
      }
    }
  })
}

console.log(`Scanned total ${actions.length} exported async functions across action files.`)

const byClass = actions.reduce((acc, a) => {
  acc[a.classification] = (acc[a.classification] || 0) + 1
  return acc
}, {} as Record<string, number>)

console.log('Breakdown by classification:', JSON.stringify(byClass, null, 2))

fs.writeFileSync(
  path.join(rootDir, 'actions-inventory-reconciliation.json'),
  JSON.stringify(actions, null, 2)
)
console.log('Saved actions-inventory-reconciliation.json')
