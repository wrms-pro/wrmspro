/**
 * Quick Add → Time entry opens the Timesheets page's own Add entry dialog.
 *
 * One form for manual time, reached from anywhere: Quick Add does not carry a
 * second copy of it, it navigates to `/timesheets?add=1`, which the page turns
 * into the open dialog.
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/dashboard',
}))
vi.mock('@/features/vehicles/Actions/vehicleActions', () => ({ getVehicles: vi.fn() }))
vi.mock('@/features/customers/Actions/customerActions', () => ({ getCustomersList: vi.fn() }))
vi.mock('@/features/inspections/Actions/templateActions', () => ({ getTemplates: vi.fn() }))
vi.mock('@/components/vehicle-picker-dialog', () => ({ VehiclePickerDialog: () => null }))
vi.mock('@/features/inspections/Components/NewInspectionDialog', () => ({
  NewInspectionDialog: () => null,
}))

import { QuickCreateMenu } from '@/components/quick-create-menu'

beforeEach(() => push.mockReset())

describe('Quick Add', () => {
  it('has a Time entry item that opens the Timesheets add dialog', async () => {
    const user = userEvent.setup()
    render(<QuickCreateMenu />)

    await user.click(screen.getByRole('button', { name: 'Quick Add' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Time entry' }))

    expect(push).toHaveBeenCalledWith('/timesheets?add=1')
  })
})
