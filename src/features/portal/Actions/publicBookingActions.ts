'use server'

import { withTenant } from '@/lib/tenant-db'
import { notify } from '@/lib/notify'
import { sendServiceRequestAlert } from '@/features/portal/Lib/sendServiceRequestAlert'
import { isPortalOpen } from '@/features/portal/Lib/portalAccess'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'publicBooking' })

type PublicBookingInput = {
  orgId: string
  customerName: string
  contactNumber: string
  email: string
  preferredDate: string
  preferredTime: string
  services: string
  notes: string
  vehicle: {
    make: string
    model: string
    year: number
    licensePlate: string
  }
  turnstileToken?: string
}

/**
 * Discriminated on the `success` literal so that a caller's `if (result.success)`
 * narrows to the branch actually carrying `requestId` or `error`. Left to
 * inference, TypeScript widens both literals to `boolean`, the union stops
 * discriminating, and neither field is reachable from either branch.
 */
type PublicBookingResult = { success: true; requestId: string } | { success: false; error: string }

export async function createPublicBooking(input: PublicBookingInput): Promise<PublicBookingResult> {
  try {
    const {
      orgId,
      customerName,
      contactNumber,
      email,
      preferredDate,
      preferredTime,
      services,
      notes,
      vehicle,
      turnstileToken,
    } = input

    // A workshop that has switched its portal off, or whose plan does not
    // include it, is not taking bookings. Checked before Turnstile so a closed
    // workshop costs no verification call.
    if (typeof orgId !== 'string' || !orgId || !(await isPortalOpen(orgId))) {
      return { success: false, error: 'This workshop is not taking online bookings.' }
    }

    // Turnstile, when the deployment has it. The check used to run only if
    // the caller also sent a token, so a request that simply omitted the field
    // skipped it -- and this action creates customers, vehicles and service
    // requests without a session. The widget is on the page whenever the
    // site key is; a missing token is a bot, not a browser.
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    const secretKey = process.env.TURNSTILE_SECRET_KEY

    if (siteKey && secretKey) {
      if (!turnstileToken) {
        return { success: false, error: 'Security check failed. Please refresh and try again.' }
      }
      const body = new URLSearchParams({ secret: secretKey, response: turnstileToken })
      const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body,
      })

      const outcome = (await verifyRes.json()) as { success?: boolean }
      if (!outcome.success) {
        log.warn('Turnstile validation failed for public booking')
        return { success: false, error: 'Security check failed. Please try again.' }
      }
    }

    return await withTenant<PublicBookingResult>(orgId, async (tx) => {
      // Get a user to attribute these creations to (public bookings are system generated)
      const member = await tx.organizationMember.findFirst({
        where: { organizationId: orgId },
      })
      if (!member) throw new Error('No organization members found to attribute booking')
      const userId = member.userId

      // 1. Find or Create Customer
      let customer = await tx.customer.findFirst({
        where: {
          organizationId: orgId,
          OR: [
            { email: { equals: email, mode: 'insensitive' } },
            { phone: { equals: contactNumber } },
          ],
        },
      })

      if (!customer) {
        customer = await tx.customer.create({
          data: {
            organizationId: orgId,
            userId: userId,
            name: customerName.trim(),
            email: email.trim().toLowerCase() || null,
            phone: contactNumber.trim() || null,
          },
        })
      }

      // 2. Find or Create Vehicle
      let matchedVehicle = null
      if (vehicle.licensePlate.trim()) {
        matchedVehicle = await tx.vehicle.findFirst({
          where: {
            organizationId: orgId,
            customerId: customer.id,
            licensePlate: { equals: vehicle.licensePlate.trim(), mode: 'insensitive' },
          },
        })
      }

      if (!matchedVehicle) {
        matchedVehicle = await tx.vehicle.create({
          data: {
            organizationId: orgId,
            userId: userId,
            customerId: customer.id,
            make: vehicle.make.trim(),
            model: vehicle.model.trim(),
            year: vehicle.year,
            licensePlate: vehicle.licensePlate.trim() || null,
          },
        })
      }

      // 3. Construct Description
      const fullDescription = `[PUBLIC BOOKING]
Services Requested: ${services}
Time: ${preferredTime}
Notes: ${notes || 'None'}
`

      // 4. Create Service Request
      const serviceRequest = await tx.serviceRequest.create({
        data: {
          organizationId: orgId,
          customerId: customer.id,
          vehicleId: matchedVehicle.id,
          description: fullDescription,
          preferredDate: preferredDate ? new Date(preferredDate) : null,
          status: 'pending',
        },
      })

      // 5. Notify the shop
      await notify({
        title: 'New Public Booking',
        message: `${customer.name} just booked a service for their ${matchedVehicle.make} ${matchedVehicle.model}`,
        entityUrl: `/workboard/service-requests`,
        organizationId: orgId,
        type: 'booking',
        entityType: 'ServiceRequest',
        entityId: serviceRequest.id,
      })

      // Send email alert (non-blocking)
      sendServiceRequestAlert({
        organizationId: orgId,
        customerId: customer.id,
        customerName: customer.name,
        customerEmail: customer.email,
        customerPhone: customer.phone,
        vehicleLabel: `${matchedVehicle.year} ${matchedVehicle.make} ${matchedVehicle.model}`,
        description: fullDescription,
        preferredDate: serviceRequest.preferredDate,
      }).catch((e) => log.error('Failed to send service request alert email', { error: e.message }))

      return { success: true, requestId: serviceRequest.id }
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to create booking'
    log.error('Public booking failed', { error: msg })
    return { success: false, error: msg }
  }
}
