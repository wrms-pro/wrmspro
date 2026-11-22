/**
 * Odometer & Hub Meter Invariants (ADR-039 / Amendment A6).
 *
 * In Australian heavy vehicle and fleet operations, mileage is recorded in kilometres.
 * A jump of > 5,000 km between consecutive service events is flagged for operator confirmation
 * to catch common data entry typos (such as 120,000 entered as 1,200,000).
 */

export const ODOMETER_JUMP_THRESHOLD_KM = 5000

export function isOdometerJump(
  previousMileage: number | null | undefined,
  currentMileage: number | null | undefined
): boolean {
  if (previousMileage == null || currentMileage == null) return false
  if (currentMileage <= previousMileage) return false
  return currentMileage - previousMileage > ODOMETER_JUMP_THRESHOLD_KM
}

export function validateMileageReading(
  previousMileage: number | null | undefined,
  newMileage: number
): { valid: boolean; requiresConfirmation: boolean; warning?: string } {
  if (newMileage < 0) {
    return { valid: false, requiresConfirmation: false, warning: 'Mileage cannot be negative.' }
  }
  if (previousMileage != null && newMileage < previousMileage) {
    return {
      valid: true,
      requiresConfirmation: true,
      warning: `New mileage (${newMileage} km) is lower than previous reading (${previousMileage} km). Please verify odometer replacement or typo.`,
    }
  }
  if (isOdometerJump(previousMileage, newMileage)) {
    return {
      valid: true,
      requiresConfirmation: true,
      warning: `Large mileage jump detected (+${newMileage - (previousMileage ?? 0)} km). Please confirm this reading.`,
    }
  }
  return { valid: true, requiresConfirmation: false }
}
