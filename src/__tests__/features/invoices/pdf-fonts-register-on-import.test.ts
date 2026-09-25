/**
 * Importing the fonts module has to register the fonts.
 *
 * Every PDF route, the invoice email action and the report cron import it for
 * its side effect alone. When registration moved into registerFonts() and
 * nothing on those paths called it, every PDF download and "Send invoice"
 * failed with "Font family not registered: Roboto" (tester report, 2nd round,
 * issue 16).
 */
import { describe, expect, it, vi } from 'vitest'

const register = vi.fn()
vi.mock('@react-pdf/renderer', () => ({
  Font: { register, registerHyphenationCallback: vi.fn() },
}))

describe('invoice-pdf/fonts', () => {
  it('registers Roboto and Roboto-Bold on import', async () => {
    await import('@/features/vehicles/Components/invoice-pdf/fonts')
    const families = register.mock.calls.map(([arg]) => arg.family)
    expect(families).toContain('Roboto')
    expect(families).toContain('Roboto-Bold')
  })

  it('does not register twice when registerFonts() is also called', async () => {
    const { registerFonts } = await import('@/features/vehicles/Components/invoice-pdf/fonts')
    const before = register.mock.calls.length
    registerFonts()
    expect(register.mock.calls.length).toBe(before)
  })
})
