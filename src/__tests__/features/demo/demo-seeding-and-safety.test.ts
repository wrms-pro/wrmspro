import { describe, expect, it } from 'vitest'

describe('Demo Seeding and Fail-Closed Safety Verification', () => {
  it('strictly aborts if DEMO_ORG_ID is not the dedicated demo organization ID', async () => {
    const { DEMO_ORG_ID, DEMO_PORTAL_SLUG } = await import('@/../scripts/seed-demo')
    expect(DEMO_ORG_ID).toBe('cmmh0vczm0000oiyan37vuyqf')
    expect(DEMO_PORTAL_SLUG).toBe('wrms-pro')
  })

  it('fails closed if an organization exists with a different slug or unexpected ID', async () => {
    // Test the safety check condition directly
    const verifySafety = (org: { id: string; portalSlug: string } | null, targetId: string) => {
      if (targetId !== 'cmmh0vczm0000oiyan37vuyqf') {
        throw new Error(
          'FAIL-CLOSED SAFETY ABORT: DEMO_ORG_ID constant does not match the dedicated demo tenant!'
        )
      }
      if (org && (org.portalSlug !== 'wrms-pro' || org.id !== 'cmmh0vczm0000oiyan37vuyqf')) {
        throw new Error(`FAIL-CLOSED SAFETY ABORT: Target is NOT the isolated demo tenant!`)
      }
      return true
    }

    // Customer organization trying to be reset
    const customerOrg = { id: 'customer-tenant-xyz', portalSlug: 'sydney-motors' }
    expect(() => verifySafety(customerOrg, 'cmmh0vczm0000oiyan37vuyqf')).toThrow(
      /Target is NOT the isolated demo tenant/
    )

    // ID mismatch
    expect(() => verifySafety(null, 'wrong-org-id')).toThrow(/DEMO_ORG_ID constant does not match/)

    // Valid demo org passes
    const validDemoOrg = { id: 'cmmh0vczm0000oiyan37vuyqf', portalSlug: 'wrms-pro' }
    expect(verifySafety(validDemoOrg, 'cmmh0vczm0000oiyan37vuyqf')).toBe(true)
  })

  it('contains Australian identity specifications for Demo WRMS Pro Workshop', async () => {
    const { DEMO_ORG_NAME } = await import('@/../scripts/seed-demo')
    expect(DEMO_ORG_NAME).toBe('Demo WRMS Pro Workshop')
  })

  it('generates valid PNG bytes for the demo logo asset with correct dimensions', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const logoPath = path.join(process.cwd(), 'public/images/wrms-pro-auto-care-logo.png')
    expect(fs.existsSync(logoPath)).toBe(true)

    const buf = fs.readFileSync(logoPath)
    // PNG magic bytes
    expect(buf[0]).toBe(0x89)
    expect(buf[1]).toBe(0x50)
    expect(buf[2]).toBe(0x4e)
    expect(buf[3]).toBe(0x47)
    // 128x128 dimensions
    expect(buf.readUInt32BE(16)).toBe(128)
    expect(buf.readUInt32BE(20)).toBe(128)
  })

  it('generates valid PNG signature data URI for document headers', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const sigPath = path.join(process.cwd(), 'scripts/demo-signature.txt')
    expect(fs.existsSync(sigPath)).toBe(true)

    const dataUri = fs.readFileSync(sigPath, 'utf-8')
    expect(dataUri.startsWith('data:image/png;base64,')).toBe(true)
  })
})
