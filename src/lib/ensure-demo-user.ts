import { randomBytes, scryptSync } from 'node:crypto'
import { db } from './db'
import { DEMO_USER_EMAIL, DEMO_USER_PASSWORD } from './demo'
import { logger } from './logger'

export const DEMO_USER_ID = 'IqcAL6GKoedJNO8Xi6UJkCM5YZqgS9uU'
export const DEMO_ORG_ID = 'cmmh0vczm0000oiyan37vuyqf'
export const DEMO_ORG_NAME = 'AutoHauz Workshop'

/**
 * Generates a password hash byte-compatible with better-auth scrypt parameters.
 */
export function hashDemoPassword(password: string): string {
  const N = 16384
  const r = 16
  const p = 1
  const dkLen = 64
  const maxmem = 128 * N * r * 2
  const salt = randomBytes(16).toString('hex')
  const key = scryptSync(password.normalize('NFKC'), salt, dkLen, { N, r, p, maxmem })
  return `${salt}:${key.toString('hex')}`
}

/**
 * Ensures the dedicated demo user, account, and organization exist in the database.
 */
export async function ensureDemoUser(): Promise<{ userId: string; organizationId: string }> {
  try {
    let user = await db.user.findFirst({
      where: {
        OR: [{ email: DEMO_USER_EMAIL }, { id: DEMO_USER_ID }],
      },
    })

    if (!user) {
      user = await db.user.create({
        data: {
          id: DEMO_USER_ID,
          name: 'AutoHauz Admin',
          email: DEMO_USER_EMAIL,
          emailVerified: true,
          image: null,
          isSuperAdmin: false,
        },
      })
    }

    // Ensure credential account exists
    const account = await db.account.findFirst({
      where: {
        userId: user.id,
        providerId: 'credential',
      },
    })

    if (!account) {
      const hashedPassword = hashDemoPassword(DEMO_USER_PASSWORD)
      await db.account.create({
        data: {
          id: `demo-account-${user.id}`,
          userId: user.id,
          accountId: user.id,
          providerId: 'credential',
          password: hashedPassword,
        },
      })
    }

    // Ensure demo organization exists
    let org = await db.organization.findFirst({
      where: {
        OR: [{ id: DEMO_ORG_ID }, { portalSlug: 'autohauz' }],
      },
    })

    if (!org) {
      org = await db.organization.create({
        data: {
          id: DEMO_ORG_ID,
          name: DEMO_ORG_NAME,
          portalSlug: 'autohauz',
        },
      })
    }

    // Ensure user is owner of the demo organization
    const member = await db.organizationMember.findUnique({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: org.id,
        },
      },
    })

    if (!member) {
      await db.organizationMember.create({
        data: {
          userId: user.id,
          organizationId: org.id,
          role: 'owner',
        },
      })
    }

    return { userId: user.id, organizationId: org.id }
  } catch (error) {
    logger.error('Failed to ensure demo user', { error })
    return { userId: DEMO_USER_ID, organizationId: DEMO_ORG_ID }
  }
}
