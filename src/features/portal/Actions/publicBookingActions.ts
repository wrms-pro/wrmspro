'use server'

import { db } from '@/lib/db'
import { withTenant } from '@/lib/tenant-db'
import { notify } from '@/lib/notify'
import { sendServiceRequestAlert } from '@/features/portal/Lib/sendServiceRequestAlert'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'publicBooking' })

type PublicBookingInput = {
  orgId: string;
  customerName: string;
  contactNumber: string;
  email: string;
  preferredDate: string;
  preferredTime: string;
  services: string;
  notes: string;
  vehicle: {
    make: string;
    model: string;
    year: number;
    licensePlate: string;
  };
  turnstileToken?: string;
}

export async function createPublicBooking(input: PublicBookingInput) {
  try {
    const { 
      orgId, customerName, contactNumber, email, 
      preferredDate, preferredTime, services, notes, vehicle, turnstileToken 
    } = input;

    // Optional: Turnstile Verification if NEXT_PUBLIC_TURNSTILE_SITE_KEY is set
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    const secretKey = process.env.TURNSTILE_SECRET_KEY;
    
    if (siteKey && secretKey && turnstileToken) {
      const verifyRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: \`secret=\${secretKey}&response=\${turnstileToken}\`,
      });

      const outcome = await verifyRes.json();
      if (!outcome.success) {
        log.warn("Turnstile validation failed for public booking");
        return { success: false, error: "Security check failed. Please try again." };
      }
    }

    return await withTenant(orgId, async (tx) => {
      // 1. Find or Create Customer
      let customer = await tx.customer.findFirst({
        where: {
          organizationId: orgId,
          OR: [
            { email: { equals: email, mode: 'insensitive' } },
            { phone: { equals: contactNumber } }
          ]
        }
      });

      if (!customer) {
        customer = await tx.customer.create({
          data: {
            organizationId: orgId,
            name: customerName.trim(),
            email: email.trim().toLowerCase() || null,
            phone: contactNumber.trim() || null,
          }
        });
      }

      // 2. Find or Create Vehicle
      let matchedVehicle = null;
      if (vehicle.licensePlate.trim()) {
        matchedVehicle = await tx.vehicle.findFirst({
          where: {
            organizationId: orgId,
            customerId: customer.id,
            licensePlate: { equals: vehicle.licensePlate.trim(), mode: 'insensitive' }
          }
        });
      }

      if (!matchedVehicle) {
        matchedVehicle = await tx.vehicle.create({
          data: {
            organizationId: orgId,
            customerId: customer.id,
            make: vehicle.make.trim(),
            model: vehicle.model.trim(),
            year: vehicle.year,
            licensePlate: vehicle.licensePlate.trim() || null,
          }
        });
      }

      // 3. Construct Description
      const fullDescription = \`[PUBLIC BOOKING]
Services Requested: \${services}
Time: \${preferredTime}
Notes: \${notes || 'None'}
\`;

      // 4. Create Service Request
      const serviceRequest = await tx.serviceRequest.create({
        data: {
          organizationId: orgId,
          customerId: customer.id,
          vehicleId: matchedVehicle.id,
          description: fullDescription,
          preferredDate: preferredDate ? new Date(preferredDate) : null,
          status: 'pending'
        }
      });

      // 5. Notify the shop
      await notify.inApp(orgId, {
        title: "New Public Booking",
        message: \`\${customer.name} just booked a service for their \${matchedVehicle.make} \${matchedVehicle.model}\`,
        link: \`/workboard/service-requests\`
      });

      // Send email alert (non-blocking)
      sendServiceRequestAlert(orgId, {
        requestId: serviceRequest.id,
        customerName: customer.name,
        vehicleString: \`\${matchedVehicle.year} \${matchedVehicle.make} \${matchedVehicle.model}\`,
        description: fullDescription,
      }).catch((e) => log.error("Failed to send service request alert email", { error: e.message }));

      return { success: true, requestId: serviceRequest.id };
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to create booking";
    log.error("Public booking failed", { error: msg });
    return { success: false, error: msg };
  }
}
