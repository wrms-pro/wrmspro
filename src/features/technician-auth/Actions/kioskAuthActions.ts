'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { logAudit } from '@/lib/audit'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { randomBytes } from 'crypto'
import { hashPin, generatePinSalt, isValidPinFormat, verifyHashedPin } from '../Lib/pinCrypto'

/**
 * Sets or updates a technician's 4-to-6 digit floor quick PIN.
 */
export async function setTechnicianPin(technicianId: string, pin: string) {
  return withAuth(
    async ({ organizationId, userId }) => {
      if (!isValidPinFormat(pin)) {
        throw new Error('PIN must consist of 4 to 6 numeric digits.')
      }

      return withTenant(organizationId, async (tx) => {
        const tech = await tx.technician.findFirst({
          where: { id: technicianId, organizationId },
        })

        if (!tech) {
          throw new Error('Technician not found.')
        }

        const salt = generatePinSalt()
        const hashedPin = `${salt}:${hashPin(pin, salt)}`

        await tx.technicianLoginCode.upsert({
          where: {
            organizationId_technicianId: { organizationId, technicianId },
          },
          update: { hashedPin },
          create: {
            organizationId,
            technicianId,
            hashedPin,
          },
        })

        await logAudit(
          { userId, organizationId },
          {
            action: 'technician.pin.set',
            message: `Set floor PIN for technician ${technicianId}`,
            metadata: { technicianId },
          }
        )

        return { success: true }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}

/**
 * Verifies a technician PIN for quick floor clocking or tablet kiosk authorization.
 */
export async function verifyTechnicianPin(technicianId: string, pin: string) {
  return withAuth(async ({ organizationId }) => {
    return withTenant(organizationId, async (tx) => {
      const code = await tx.technicianLoginCode.findUnique({
        where: {
          organizationId_technicianId: { organizationId, technicianId },
        },
      })

      if (!code) {
        return { success: false, error: 'No PIN configured for this technician.' }
      }

      if (!verifyHashedPin(pin, code.hashedPin)) {
        return { success: false, error: 'Incorrect PIN.' }
      }

      return { success: true, technicianId }
    })
  })
}

/**
 * Creates a kiosk pairing token for a workshop tablet.
 */
export async function createKioskSetupToken(technicianId: string) {
  return withAuth(
    async ({ organizationId, userId }) => {
      return withTenant(organizationId, async (tx) => {
        const token = randomBytes(24).toString('hex')
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours

        await tx.technicianLoginCode.upsert({
          where: {
            organizationId_technicianId: { organizationId, technicianId },
          },
          update: { kioskToken: token, expiresAt },
          create: {
            organizationId,
            technicianId,
            hashedPin: 'UNSET',
            kioskToken: token,
            expiresAt,
          },
        })

        await logAudit(
          { userId, organizationId },
          {
            action: 'technician.kiosk.create_token',
            message: `Created kiosk pairing token for technician ${technicianId}`,
            metadata: { technicianId },
          }
        )

        return { token, expiresAt }
      })
    },
    {
      requiredPermissions: [
        { action: PermissionAction.MANAGE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}
